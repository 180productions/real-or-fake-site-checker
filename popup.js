/* Real or Fake Site Checker — popup logic. Local only, no network calls. */
(function () {
  'use strict';

  var shield = document.getElementById('shield');
  var addressBar = document.getElementById('addressBar');
  var currentAddress = document.getElementById('currentAddress');
  var verdictPill = document.getElementById('verdictPill');
  var verdictText = document.getElementById('verdictText');
  var charsBox = document.getElementById('chars');
  var reasonsList = document.getElementById('reasons');
  var checksBox = document.getElementById('checks');
  var realLink = document.getElementById('realLink');
  var whatNext = document.getElementById('whatNext');

  var LABELS = { real: 'REAL ✓', caution: 'CAUTION !', fake: 'FAKE ✕' };
  var SHIELD = { real: '✓', caution: '!', fake: '✕' };
  var NEXT = {
    real: 'No tricks found in this address. That is not a guarantee the site is safe — still check for a padlock, and never log in from a link in a message.',
    caution: 'Something here is worth a second look. When in doubt, close the tab and type the real address yourself, or use a bookmark.',
    fake: 'Do not log in, do not enter a password or payment details, and do not download anything here. Close the tab and go to the real site yourself.'
  };

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // Render a domain with suspicious characters highlighted in red.
  function renderDomain(result) {
    var domain = result.unicodeDomain || result.domain;
    var bad = {};
    result.suspiciousChars.forEach(function (sc) { bad[sc.position] = true; });
    var out = '';
    var i = 0;
    for (var ch of domain) {
      out += bad[i]
        ? '<span class="bad-char" title="' + escapeHtml(scTitle(result, i)) + '">' + escapeHtml(ch) + '</span>'
        : escapeHtml(ch);
      i++;
    }
    return out;
  }
  function scTitle(result, pos) {
    var sc = result.suspiciousChars.filter(function (s) { return s.position === pos; })[0];
    return sc ? sc.unicodeName + ' (' + sc.codePoint + ') — looks like "' + sc.latin + '"' : '';
  }

  function renderCurrent(result, url) {
    shield.textContent = SHIELD[result.verdict];
    shield.className = 'shield ' + result.verdict;
    addressBar.className = 'address-bar ' + result.verdict;
    currentAddress.innerHTML = renderDomain(result);
    currentAddress.title = result.unicodeDomain || result.domain; // full domain fallback if truncated
    verdictPill.textContent = LABELS[result.verdict];
    verdictPill.className = 'verdict-pill ' + result.verdict;
    verdictText.textContent = result.reasons[0] || '';
    whatNext.textContent = NEXT[result.verdict];

    charsBox.innerHTML = '';
    result.suspiciousChars.forEach(function (sc) {
      var div = document.createElement('div');
      div.className = 'char-card';
      div.innerHTML = 'Suspicious character: <span class="big">' + escapeHtml(sc.char) + '</span> ' +
        'at position ' + (sc.position + 1) + ' — ' + escapeHtml(sc.unicodeName) +
        ' (' + escapeHtml(sc.codePoint) + '), ' + escapeHtml(sc.script) +
        ', pretending to be "' + escapeHtml(sc.latin) + '".';
      charsBox.appendChild(div);
    });

    reasonsList.innerHTML = '';
    result.reasons.slice(1).forEach(function (r) {
      var li = document.createElement('li');
      li.textContent = r;
      reasonsList.appendChild(li);
    });

    checksBox.innerHTML = '';
    result.checks.forEach(function (c) {
      var div = document.createElement('div');
      div.className = 'check ' + c.status;
      var mark = c.status === 'pass' ? '✓' : (c.status === 'warn' ? '!' : '✕');
      div.innerHTML = '<span class="mark">' + mark + '</span><span><strong>' +
        escapeHtml(c.name) + ':</strong> ' + escapeHtml(c.detail) + '</span>';
      checksBox.appendChild(div);
    });

    if (result.realSite && result.verdict !== 'real') {
      realLink.href = result.realSite;
      realLink.hidden = false;
    } else {
      realLink.hidden = true;
    }
  }

  function showPasteResult(result) {
    var box = document.getElementById('pasteResult');
    box.hidden = false;
    box.className = 'paste-result ' + result.verdict;
    var html = '<span class="pill">' + LABELS[result.verdict] + '</span> — ' + renderDomain(result);
    if (result.suspiciousChars.length) {
      var sc = result.suspiciousChars[0];
      html += '<br>Hidden character: "' + escapeHtml(sc.char) + '" is ' +
        escapeHtml(sc.unicodeName) + ' (' + escapeHtml(sc.codePoint) + '), not the letter "' +
        escapeHtml(sc.latin) + '".';
    }
    html += '<br>' + escapeHtml(result.reasons[0] || '');
    if (result.realSite && result.verdict !== 'real') {
      html += '<br><a href="' + escapeHtml(result.realSite) + '" target="_blank" rel="noopener">Go to the real site instead →</a>';
    }
    box.innerHTML = html;
  }

  // 1. Check the current tab when the popup opens.
  if (chrome && chrome.runtime && chrome.runtime.sendMessage) {
    chrome.runtime.sendMessage({ type: 'check-current-tab' }, function (resp) {
      if (resp && resp.ok) renderCurrent(resp.result, resp.url);
      else {
        verdictPill.textContent = 'Could not check this tab';
        verdictText.textContent = 'Open a normal website, then open the checker again.';
        currentAddress.textContent = 'No website in this tab';
      }
    });
  }

  // 2. Paste-any-link checker inside the popup.
  var input = document.getElementById('linkInput');
  var btn = document.getElementById('checkBtn');
  function checkPasted() {
    var value = input.value.trim();
    if (!value) { input.focus(); return; }
    showPasteResult(RealOrFake.analyzeUrl(value));
  }
  btn.addEventListener('click', checkPasted);
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') checkPasted(); });

  // 3. Tappable examples — the fake one uses a real Cyrillic а (U+0430).
  document.getElementById('examples').addEventListener('click', function (e) {
    var link = e.target && e.target.getAttribute && e.target.getAttribute('data-link');
    if (!link) return;
    input.value = link;
    checkPasted();
  });

  // 4. Clear local history.
  document.getElementById('clearHistory').addEventListener('click', function () {
    if (chrome && chrome.storage) {
      chrome.storage.local.remove(['history', 'lastCheck'], function () {
        whatNext.textContent = 'Check history cleared. Nothing was ever sent anywhere.';
      });
    }
  });
})();
