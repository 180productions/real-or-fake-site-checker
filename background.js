/* Real or Fake Site Checker — background service worker (Manifest V3)
 * Checks the active tab on navigation, sets the toolbar badge colour,
 * and stores the last checks locally. No network calls. Nothing leaves
 * the device.
 */
importScripts('detection.js');

const BADGE = {
  real: { text: '✓', color: '#15803d' },     // green
  caution: { text: '!', color: '#b45309' },  // amber
  fake: { text: '✕', color: '#b91c1c' }      // red
};

async function checkTab(tabId, url) {
  if (!url || !/^https?:\/\//i.test(url)) {
    try { await chrome.action.setBadgeText({ tabId, text: '' }); } catch (e) {}
    return null;
  }
  const result = RealOrFake.analyzeUrl(url);
  const badge = BADGE[result.verdict] || BADGE.caution;
  try {
    await chrome.action.setBadgeText({ tabId, text: badge.text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: badge.color });
    await chrome.action.setTitle({
      tabId,
      title: 'Real or Fake Site Checker — ' + result.verdict.toUpperCase() +
        ': ' + result.domain
    });
  } catch (e) { /* tab may have closed */ }

  // Keep the last 20 checks, locally only.
  try {
    const stored = await chrome.storage.local.get('history');
    const history = Array.isArray(stored.history) ? stored.history : [];
    // Privacy Phase 2: domain + verdict only. No full URL/path/query stored.
    const entry = { domain: result.domain, verdict: result.verdict,
      score: result.score, checkedAt: new Date().toISOString() };
    if (!history.length || history[0].domain !== entry.domain || history[0].verdict !== entry.verdict) {
      history.unshift(entry);
    }
    await chrome.storage.local.set({ history: history.slice(0, 20), lastCheck: entry });
  } catch (e) { /* storage unavailable — checking still works */ }
  return result;
}

// Check a tab when it finishes loading, and when the user switches tabs.
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) checkTab(tabId, tab.url);
});
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    if (tab.url) checkTab(tab.id, tab.url);
  } catch (e) {}
});

// The popup asks for the current tab's result through this message.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'check-url' && message.url) {
    const result = RealOrFake.analyzeUrl(message.url);
    sendResponse({ ok: true, result });
    return true;
  }
  if (message && message.type === 'check-current-tab') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || !tab.url) { sendResponse({ ok: false, error: 'No active tab.' }); return; }
      sendResponse({ ok: true, url: tab.url, result: RealOrFake.analyzeUrl(tab.url) });
    });
    return true; // keep the channel open for the async reply
  }
  return false;
});
