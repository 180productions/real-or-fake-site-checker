/* Real or Fake Site Checker — content script
 * Scans links on the page and warns before a click, without breaking
 * the page. All detection runs locally; no link is sent anywhere.
 * Only links that look fake get a visible mark. Real links are untouched.
 */
(function () {
  'use strict';
  if (!window.RealOrFake) return;

  var BADGE_CLASS = 'rof-link-badge';

  function isVisible(el) {
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function markLink(a, result) {
    if (a.dataset.rofChecked) return;
    a.dataset.rofChecked = result.verdict;
    if (result.verdict === 'real') return;

    // Small shield next to the link text — no layout break, no click block.
    var badge = document.createElement('span');
    badge.className = BADGE_CLASS + ' rof-' + result.verdict;
    badge.textContent = result.verdict === 'fake' ? '⚠ Fake site?' : '⚠ Check this link';
    badge.title = 'Real or Fake Site Checker: ' + result.reasons[0];
    badge.setAttribute('aria-label', badge.title);
    try { a.appendChild(badge); } catch (e) { return; }

    // Hover / focus: show a plain-language tip. Click still works —
    // the user decides. We never block or redirect.
    a.addEventListener('mouseenter', function () { showTip(a, result); });
    a.addEventListener('focus', function () { showTip(a, result); });
    a.addEventListener('mouseleave', hideTip);
    a.addEventListener('click', function (ev) {
      if (result.verdict !== 'fake') return;
      // One confirm, only for red/fake links, so a mistaken click is caught.
      var go = 'This link looks fake:\n\n' + result.domain + '\n\n' +
        result.reasons[0] + '\n\n' +
        'Click OK only if you are sure you want to go there. Cancel is the safe choice.';
      if (!window.confirm(go)) { ev.preventDefault(); ev.stopPropagation(); }
    }, true);
  }

  var tipEl = null;
  function showTip(a, result) {
    hideTip();
    tipEl = document.createElement('div');
    tipEl.className = 'rof-tip rof-' + result.verdict;
    tipEl.textContent = (result.verdict === 'fake' ? 'Fake site — do not log in here. ' : 'Worth a second look. ') +
      result.reasons[0];
    document.body.appendChild(tipEl);
    var r = a.getBoundingClientRect();
    tipEl.style.top = (window.scrollY + r.bottom + 6) + 'px';
    tipEl.style.left = Math.max(8, window.scrollX + r.left) + 'px';
  }
  function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; } }

  function scanLinks() {
    var links = document.querySelectorAll('a[href]');
    links.forEach(function (a) {
      try {
        var href = a.getAttribute('href');
        if (!href || href.indexOf('http') !== 0 || !isVisible(a)) return;
        var result = window.RealOrFake.analyzeUrl(href);
        if (result.verdict !== 'real') markLink(a, result);
        else a.dataset.rofChecked = 'real';
      } catch (e) { /* one bad link must not break the page */ }
    });
  }

  // Scan on load, and again when the page adds links (infinite scroll, etc.),
  // throttled so it stays light.
  var scheduled = false;
  function scheduleScan() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () { scheduled = false; scanLinks(); }, 800);
  }
  scanLinks();
  if (window.MutationObserver) {
    var observer = new MutationObserver(scheduleScan);
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true });
  }

  // Inject the small badge/tip styles. No external CSS, no fonts.
  var style = document.createElement('style');
  style.textContent =
    '.rof-link-badge{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;' +
    'font:600 11px/1.6 system-ui,sans-serif;vertical-align:middle;white-space:nowrap;}' +
    '.rof-link-badge.rof-fake{background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;}' +
    '.rof-link-badge.rof-caution{background:#fef3c7;color:#92400e;border:1px solid #fcd34d;}' +
    '.rof-tip{position:absolute;z-index:2147483647;max-width:340px;padding:10px 12px;border-radius:10px;' +
    'font:400 13px/1.5 system-ui,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.25);}' +
    '.rof-tip.rof-fake{background:#fef2f2;color:#7f1d1d;border:1px solid #fca5a5;}' +
    '.rof-tip.rof-caution{background:#fffbeb;color:#78350f;border:1px solid #fcd34d;}';
  document.head.appendChild(style);
})();
