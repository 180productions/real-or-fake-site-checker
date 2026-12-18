/* Real or Fake Site Checker — shared detection engine
 * Pure JavaScript, no network calls, no external dependencies.
 * Runs locally in the browser: background worker, popup, and content script
 * all share this file. Nothing is sent anywhere.
 *
 * What it checks, in order:
 *  1. Homograph / confusable characters (Cyrillic, Greek, Armenian, fullwidth…)
 *  2. Punycode (xn--) decoding
 *  3. Typosquatting (1–2 edits from a known brand)
 *  4. Multi-character lookalikes: rn -> m, vv -> w, cl -> d, 0/O, 1/l/I
 *  5. Brand buried in a subdomain, or brand + extra words (paypal-secure-login.com)
 *  6. Risky TLDs (.tk, .ml, .xyz, .top, .buzz …)
 *
 * A clean result is NOT a guarantee a site is safe. It only means none of
 * the tricks above were found in the domain name.
 */

(function (root) {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Brand watchlist                                                     */
  /* ------------------------------------------------------------------ */
  var BRANDS = [
    { name: 'PayPal', domain: 'paypal.com', site: 'https://www.paypal.com' },
    { name: 'Apple', domain: 'apple.com', site: 'https://www.apple.com' },
    { name: 'Google', domain: 'google.com', site: 'https://www.google.com' },
    { name: 'Amazon', domain: 'amazon.com', site: 'https://www.amazon.com' },
    { name: 'Mozilla', domain: 'mozilla.org', site: 'https://www.mozilla.org' },
    { name: 'Chase', domain: 'chase.com', site: 'https://www.chase.com' },
    { name: 'Bank of America', domain: 'bankofamerica.com', site: 'https://www.bankofamerica.com' },
    { name: 'Wells Fargo', domain: 'wellsfargo.com', site: 'https://www.wellsfargo.com' },
    { name: 'Microsoft', domain: 'microsoft.com', site: 'https://www.microsoft.com' },
    { name: 'Netflix', domain: 'netflix.com', site: 'https://www.netflix.com' },
    { name: 'Instagram', domain: 'instagram.com', site: 'https://www.instagram.com' },
    { name: 'Facebook', domain: 'facebook.com', site: 'https://www.facebook.com' },
    { name: 'YouTube', domain: 'youtube.com', site: 'https://www.youtube.com' },
    { name: 'LinkedIn', domain: 'linkedin.com', site: 'https://www.linkedin.com' },
    { name: 'eBay', domain: 'ebay.com', site: 'https://www.ebay.com' },
    { name: 'Walmart', domain: 'walmart.com', site: 'https://www.walmart.com' },
    { name: 'Target', domain: 'target.com', site: 'https://www.target.com' },
    { name: 'American Express', domain: 'americanexpress.com', site: 'https://www.americanexpress.com' },
    { name: 'Capital One', domain: 'capitalone.com', site: 'https://www.capitalone.com' },
    { name: 'Citibank', domain: 'citi.com', site: 'https://www.citi.com' },
    { name: 'USPS', domain: 'usps.com', site: 'https://www.usps.com' },
    { name: 'FedEx', domain: 'fedex.com', site: 'https://www.fedex.com' },
    { name: 'UPS', domain: 'ups.com', site: 'https://www.ups.com' },
    { name: 'IRS', domain: 'irs.gov', site: 'https://www.irs.gov' },
    { name: 'X (Twitter)', domain: 'x.com', site: 'https://www.x.com' },
    { name: 'TikTok', domain: 'tiktok.com', site: 'https://www.tiktok.com' },
    { name: 'WhatsApp', domain: 'whatsapp.com', site: 'https://www.whatsapp.com' },
    { name: 'Zoom', domain: 'zoom.us', site: 'https://www.zoom.us' },
    { name: 'Dropbox', domain: 'dropbox.com', site: 'https://www.dropbox.com' },
    { name: 'GitHub', domain: 'github.com', site: 'https://www.github.com' },
    { name: 'Spotify', domain: 'spotify.com', site: 'https://www.spotify.com' }
  ];

  // Trimmed Phase 2: mainstream endings (.live/.online/.site/.shop/.work/
  // .fun/.date/.bar/.rest/.fit) removed to cut amber noise for legit sites.
  var RISKY_TLDS = ['tk', 'ml', 'ga', 'cf', 'gq', 'xyz', 'top', 'buzz',
    'click', 'icu', 'sbs', 'quest', 'cam', 'party', 'loan', 'men'];
  var SHORTENERS = ['bit.ly','t.co','tinyurl.com','goo.gl','ow.ly','buff.ly','rb.gy','is.gd','cutt.ly'];
  var COMMON_WORD_BRANDS = ['apple','chase','target','zoom','citi','x','ups','irs','usps','ebay'];

  /* ------------------------------------------------------------------ */
  /* Confusable characters: [character, latin twin, script, unicode name] */
  /* ------------------------------------------------------------------ */
  // Cyrillic lookalikes (U+0400–U+04FF), Greek, Armenian, fullwidth, etc.
  var CONFUSABLES = {
    // Cyrillic lowercase
    '\u0430': ['a', 'Cyrillic', 'CYRILLIC SMALL LETTER A'],
    '\u0435': ['e', 'Cyrillic', 'CYRILLIC SMALL LETTER IE'],
    '\u043E': ['o', 'Cyrillic', 'CYRILLIC SMALL LETTER O'],
    '\u0440': ['p', 'Cyrillic', 'CYRILLIC SMALL LETTER ER'],
    '\u0441': ['c', 'Cyrillic', 'CYRILLIC SMALL LETTER ES'],
    '\u0445': ['x', 'Cyrillic', 'CYRILLIC SMALL LETTER KHA'],
    '\u0443': ['y', 'Cyrillic', 'CYRILLIC SMALL LETTER U'],
    '\u0456': ['i', 'Cyrillic', 'CYRILLIC SMALL LETTER BYELORUSSIAN-UKRAINIAN I'],
    '\u0458': ['j', 'Cyrillic', 'CYRILLIC SMALL LETTER JE'],
    '\u0455': ['s', 'Cyrillic', 'CYRILLIC SMALL LETTER DZE'],
    '\u043A': ['k', 'Cyrillic', 'CYRILLIC SMALL LETTER KA'],
    '\u043C': ['m', 'Cyrillic', 'CYRILLIC SMALL LETTER EM'],
    '\u043D': ['h', 'Cyrillic', 'CYRILLIC SMALL LETTER EN'],
    '\u0442': ['t', 'Cyrillic', 'CYRILLIC SMALL LETTER TE'],
    '\u0432': ['b', 'Cyrillic', 'CYRILLIC SMALL LETTER VE'],
    '\u0437': ['3', 'Cyrillic', 'CYRILLIC SMALL LETTER ZE'],
    '\u0434': ['g', 'Cyrillic', 'CYRILLIC SMALL LETTER GHE (looks like reversed g)'],
    // Cyrillic uppercase
    '\u0410': ['A', 'Cyrillic', 'CYRILLIC CAPITAL LETTER A'],
    '\u0415': ['E', 'Cyrillic', 'CYRILLIC CAPITAL LETTER IE'],
    '\u041E': ['O', 'Cyrillic', 'CYRILLIC CAPITAL LETTER O'],
    '\u0420': ['P', 'Cyrillic', 'CYRILLIC CAPITAL LETTER ER'],
    '\u0421': ['C', 'Cyrillic', 'CYRILLIC CAPITAL LETTER ES'],
    '\u0425': ['X', 'Cyrillic', 'CYRILLIC CAPITAL LETTER KHA'],
    '\u041A': ['K', 'Cyrillic', 'CYRILLIC CAPITAL LETTER KA'],
    '\u041C': ['M', 'Cyrillic', 'CYRILLIC CAPITAL LETTER EM'],
    '\u041D': ['H', 'Cyrillic', 'CYRILLIC CAPITAL LETTER EN'],
    '\u0422': ['T', 'Cyrillic', 'CYRILLIC CAPITAL LETTER TE'],
    '\u0412': ['B', 'Cyrillic', 'CYRILLIC CAPITAL LETTER VE'],
    // Greek
    '\u03B1': ['a', 'Greek', 'GREEK SMALL LETTER ALPHA'],
    '\u03B5': ['e', 'Greek', 'GREEK SMALL LETTER EPSILON'],
    '\u03BF': ['o', 'Greek', 'GREEK SMALL LETTER OMICRON'],
    '\u03C1': ['p', 'Greek', 'GREEK SMALL LETTER RHO'],
    '\u03C4': ['t', 'Greek', 'GREEK SMALL LETTER TAU'],
    '\u03C5': ['u', 'Greek', 'GREEK SMALL LETTER UPSILON'],
    '\u03BD': ['v', 'Greek', 'GREEK SMALL LETTER NU'],
    '\u03B9': ['i', 'Greek', 'GREEK SMALL LETTER IOTA'],
    '\u03BA': ['K', 'Greek', 'GREEK CAPITAL LETTER KAPPA'],
    '\u039F': ['O', 'Greek', 'GREEK CAPITAL LETTER OMICRON'],
    '\u03A1': ['P', 'Greek', 'GREEK CAPITAL LETTER RHO'],
    '\u03A4': ['T', 'Greek', 'GREEK CAPITAL LETTER TAU'],
    '\u0391': ['A', 'Greek', 'GREEK CAPITAL LETTER ALPHA'],
    '\u0395': ['E', 'Greek', 'GREEK CAPITAL LETTER EPSILON'],
    // Armenian
    '\u0578': ['n', 'Armenian', 'ARMENIAN SMALL LETTER VO'],
    '\u057A': ['u', 'Armenian', 'ARMENIAN SMALL LETTER U'],
    '\u057F': ['p', 'Armenian', 'ARMENIAN SMALL LETTER FE'],
    '\u057C': ['s', 'Armenian', 'ARMENIAN SMALL LETTER SE'],
    // Fullwidth Latin (common in phishing)
    '\uFF41': ['a', 'Fullwidth', 'FULLWIDTH LATIN SMALL LETTER A'],
    '\uFF45': ['e', 'Fullwidth', 'FULLWIDTH LATIN SMALL LETTER E'],
    '\uFF4F': ['o', 'Fullwidth', 'FULLWIDTH LATIN SMALL LETTER O'],
    '\uFF50': ['p', 'Fullwidth', 'FULLWIDTH LATIN SMALL LETTER P'],
    '\uFF59': ['y', 'Fullwidth', 'FULLWIDTH LATIN SMALL LETTER Y'],
    // Latin Extended lookalikes
    '\u0131': ['i', 'Latin Extended', 'LATIN SMALL LETTER DOTLESS I'],
    '\u0261': ['g', 'Latin Extended', 'LATIN SMALL LETTER SCRIPT G'],
    '\u026A': ['I', 'Latin Extended', 'LATIN LETTER SMALL CAPITAL I'],
    '\u026B': ['l', 'Latin Extended', 'LATIN SMALL LETTER L WITH MIDDLE TILDE'],
    '\u0279': ['r', 'Latin Extended', 'LATIN SMALL LETTER TURNED R'],
    '\u028F': ['Y', 'Latin Extended', 'LATIN LETTER SMALL CAPITAL Y'],
    '\u1D0F': ['o', 'Latin Extended', 'LATIN LETTER SMALL CAPITAL O'],
    '\u1D0D': ['c', 'Latin Extended', 'LATIN LETTER SMALL CAPITAL C'],
    '\u1D18': ['p', 'Latin Extended', 'LATIN LETTER SMALL CAPITAL P'],
    '\u0280': ['R', 'Latin Extended', 'LATIN LETTER SMALL CAPITAL R']
  };

  /* Multi-character lookalikes: sequence -> single Latin letter */
  var MULTI_CHAR = [
    ['rn', 'm'], ['vv', 'w'], ['cl', 'd'], ['vv', 'w'],
    ['ii', 'll'], ['ij', 'y'], ['0o', 'oo']
  ];

  /* Single-character digit / letter swaps */
  function swapDigitsAndLetters(s) {
    return s
      .replace(/0/g, 'o')
      .replace(/1/g, 'l')
      .replace(/\|/g, 'l');
  }

  /* ------------------------------------------------------------------ */
  /* Punycode decoding (RFC 3492) — no network, pure JS                 */
  /* ------------------------------------------------------------------ */
  var PUNY_BASE = 36, PUNY_TMIN = 1, PUNY_TMAX = 26, PUNY_SKEW = 38,
      PUNY_DAMP = 700, PUNY_INITIAL_BIAS = 72, PUNY_INITIAL_N = 128;

  function punycodeDigit(cp) {
    if (cp >= 48 && cp <= 57) return cp - 48 + 26; // 0-9
    if (cp >= 97 && cp <= 122) return cp - 97;     // a-z
    if (cp >= 65 && cp <= 90) return cp - 65;      // A-Z
    return -1;
  }
  function adapt(delta, numpoints, firstTime) {
    var k = 0;
    delta = firstTime ? Math.floor(delta / PUNY_DAMP) : delta >> 1;
    delta += Math.floor(delta / numpoints);
    while (delta > ((PUNY_BASE - PUNY_TMIN) * PUNY_TMAX) / 2) {
      delta = Math.floor(delta / (PUNY_BASE - PUNY_TMIN));
      k += PUNY_BASE;
    }
    return Math.floor(k + (PUNY_BASE - PUNY_TMIN + 1) * delta / (delta + PUNY_SKEW));
  }
  function decodePunycodeLabel(input) {
    // input is the part after "xn--", e.g. "pypal-4ve" -> "pаypal"
    var output = [];
    var d = input.lastIndexOf('-');
    var b = 0;
    if (d > 0) {
      for (var i = 0; i < d; i++) output.push(input.charCodeAt(i));
      b = d + 1;
    }
    var n = PUNY_INITIAL_N, i = 0, bias = PUNY_INITIAL_BIAS;
    var index = b;
    while (index < input.length) {
      var oldi = i, w = 1, k = PUNY_BASE;
      while (true) {
        if (index >= input.length) return null;
        var digit = punycodeDigit(input.charCodeAt(index++));
        if (digit < 0) return null;
        i += digit * w;
        var t = k <= bias ? PUNY_TMIN : (k >= bias + PUNY_TMAX ? PUNY_TMAX : k - bias);
        if (digit < t) break;
        w *= (PUNY_BASE - t);
        k += PUNY_BASE;
      }
      var outLen = output.length + 1;
      bias = adapt(i - oldi, outLen, oldi === 0);
      n += Math.floor(i / outLen);
      i %= outLen;
      output.splice(i, 0, n);
      i++;
    }
    // Convert code points to a string (handles > U+FFFF)
    var out = '';
    for (var j = 0; j < output.length; j++) {
      var cp = output[j];
      if (cp > 0xFFFF) {
        cp -= 0x10000;
        out += String.fromCharCode(0xD800 + (cp >> 10), 0xDC00 + (cp & 0x3FF));
      } else {
        out += String.fromCharCode(cp);
      }
    }
    return out;
  }
  function decodeDomainPunycode(domain) {
    var changed = false;
    var parts = domain.split('.').map(function (label) {
      if (label.toLowerCase().indexOf('xn--') === 0) {
        var decoded = decodePunycodeLabel(label.slice(4));
        if (decoded !== null) { changed = true; return decoded; }
      }
      return label;
    });
    return { domain: parts.join('.'), changed: changed };
  }

  /* ------------------------------------------------------------------ */
  /* Helpers                                                             */
  /* ------------------------------------------------------------------ */
  function codePointHex(ch) {
    var cp = ch.codePointAt(0);
    return 'U+' + cp.toString(16).toUpperCase().padStart(4, '0');
  }
  function levenshtein(a, b) {
    var m = a.length, n = b.length;
    if (m === 0) return n;
    if (n === 0) return m;
    var row = [];
    for (var j = 0; j <= n; j++) row[j] = j;
    for (var i = 1; i <= m; i++) {
      var prev = row[0];
      row[0] = i;
      for (var j2 = 1; j2 <= n; j2++) {
        var tmp = row[j2];
        row[j2] = Math.min(row[j2] + 1, row[j2 - 1] + 1,
          prev + (a[i - 1] === b[j2 - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return row[n];
  }
  function apexOf(domain) {
    var parts = domain.split('.').filter(Boolean);
    if (parts.length <= 2) return parts.join('.');
    var generic = ['co','com','org','net','ac','gov','edu'];
    if (generic.indexOf(parts[parts.length-2]) >= 0 && parts[parts.length-1].length === 2)
      return parts.slice(-3).join('.');
    return parts.slice(-2).join('.');
  }
  function registrableName(domain) {
    // name without TLD, e.g. paypal from paypal.com
    var apex = apexOf(domain);
    return apex.split('.')[0];
  }
  function extractDomain(input) {
    var s = String(input || '').trim();
    if (!s) return '';
    // Strip a leading scheme, userinfo, port, path, query, fragment.
    s = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
    s = s.replace(/^\/\//, '');
    s = s.split(/[\/?#]/)[0]; // authority only; @ in path cannot slice domain
    var at = s.lastIndexOf('@');
    if (at >= 0) s = s.slice(at + 1);
    s = s.split(':')[0];
    return s.toLowerCase().replace(/\.+$/, '');
  }
  function parseAuthority(input) {
    var s = String(input || '').trim();
    s = s.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
    s = s.replace(/^\/\//, '');
    var authority = s.split(/[\/?#]/)[0];
    var at = authority.lastIndexOf('@');
    return {
      authority: authority,
      userinfo: at >= 0 ? authority.slice(0, at) : '',
      host: at >= 0 ? authority.slice(at + 1) : authority,
      rest: s.slice(authority.length) // path/query/fragment, may contain @ safely
    };
  }
  function skeletonOf(domain) {
    // Replace every confusable with its Latin twin.
    var out = '';
    for (var ch of domain) {
      var c = CONFUSABLES[ch];
      out += c ? c[0] : ch;
    }
    return out;
  }
  function multiCharSkeleton(name) {
    // Apply multi-character lookalikes, then digit/letter swaps.
    var s = name;
    MULTI_CHAR.forEach(function (pair) {
      s = s.split(pair[0]).join(pair[1]);
    });
    return swapDigitsAndLetters(s);
  }

  /* ------------------------------------------------------------------ */
  /* Main analysis                                                       */
  /* ------------------------------------------------------------------ */
  function analyzeUrl(input) {
    var rawDomain = extractDomain(input);
    var result = {
      input: String(input || ''),
      domain: rawDomain,
      unicodeDomain: rawDomain,
      punycode: false,
      verdict: 'real',           // 'real' | 'caution' | 'fake'
      score: 0,                  // higher = more suspicious
      reasons: [],               // plain-language strings
      checks: [],                // {name, status: 'pass'|'warn'|'fail', detail}
      suspiciousChars: [],       // {char, position, latin, script, unicodeName, codePoint}
      skeleton: '',
      matchedBrand: null,
      realSite: null,
      tld: ''
    };
    if (!rawDomain || rawDomain.indexOf('.') < 0) {
      result.verdict = 'caution';
      result.reasons.push('That does not look like a complete web address. Type or paste a full link, like paypal.com.');
      result.checks.push({ name: 'Address', status: 'warn', detail: 'No domain found to check.' });
      return result;
    }
    result.tld = rawDomain.split('.').pop();

    // 0. Userinfo @ trick: paypal.com@evil.com lands on evil.com. The brand
    // before the @ is decoration. @ in path/fragment is NOT userinfo.
    var parsedAuth = parseAuthority(input);
    if (parsedAuth.userinfo) {
      var ui = skeletonOf(decodeDomainPunycode(parsedAuth.userinfo.toLowerCase()).domain);
      var uiBrand = null;
      BRANDS.forEach(function (b) {
        var bName = b.domain.split('.')[0];
        if (ui === b.domain || ui === 'www.' + b.domain ||
            ui.split('.').indexOf(bName) >= 0) uiBrand = uiBrand || b;
      });
      if (uiBrand && apexOf(rawDomain) !== uiBrand.domain) {
        result.matchedBrand = uiBrand;
        result.realSite = uiBrand.site;
        result.score += 4;
        result.reasons.push('The @ trick: everything before the @ is decoration. This link shows ' +
          uiBrand.domain + ' before the @, but you would actually land on ' + rawDomain +
          ', not ' + uiBrand.domain + '. Do not log in here.');
        result.checks.push({ name: 'Userinfo @ trick', status: 'fail', detail: uiBrand.domain + ' before @, real host is ' + rawDomain });
      } else {
        result.score += 1;
        result.reasons.push('This link has text before an @ sign. Browsers ignore that part and go to ' +
          rawDomain + '. Check that is really where you meant to go.');
        result.checks.push({ name: 'Userinfo @', status: 'warn', detail: 'Real host is ' + rawDomain });
      }
    }
    var isIp = /^\d{1,3}(\.\d{1,3}){3}$/.test(rawDomain);
    if (isIp) {
      result.score += 1;
      result.reasons.push('This is a raw IP address (' + rawDomain + '), not a named site. Real companies send you to their named address, so be careful before logging in or paying.');
      result.checks.push({ name: 'IP address', status: 'warn', detail: rawDomain });
    }

    // 1. Punycode — decode first, then inspect the decoded form.
    var decoded = decodeDomainPunycode(rawDomain);
    if (decoded.changed) {
      result.punycode = true;
      result.unicodeDomain = decoded.domain;
      result.reasons.push('This address uses punycode (xn--), the code browsers use for international characters. That alone does not make it fake. Decoded, it reads ' + decoded.domain + '.');
      result.checks.push({ name: 'Punycode', status: 'warn', detail: 'xn-- decoded to ' + decoded.domain });
    }
    var domainToInspect = result.unicodeDomain;

    // 2. Confusable / homograph characters, with exact positions.
    var skeleton = '';
    var pos = 0;
    for (var ch of domainToInspect) {
      var conf = CONFUSABLES[ch];
      if (conf) {
        result.suspiciousChars.push({
          char: ch, position: pos, latin: conf[0],
          script: conf[1], unicodeName: conf[2], codePoint: codePointHex(ch)
        });
        skeleton += conf[0];
      } else {
        skeleton += ch;
      }
      pos++;
    }
    result.skeleton = skeleton;
    if (result.suspiciousChars.length) {
      var first = result.suspiciousChars[0];
      result.reasons.push('Hidden character found: the "' + first.char + '" at position ' +
        (first.position + 1) + ' is not English. It is ' + first.script + ' (' +
        first.unicodeName + ', ' + first.codePoint + ') pretending to be the letter "' +
        first.latin + '". Your eyes cannot tell, but the code can.');
      result.checks.push({
        name: 'Hidden characters', status: 'warn',
        detail: result.suspiciousChars.length + ' foreign lookalike character(s) — e.g. ' +
          first.char + ' is ' + first.unicodeName + ' (' + first.codePoint + ')'
      });
    } else {
      result.checks.push({ name: 'Hidden characters', status: 'pass', detail: 'Every letter is ordinary Latin / ASCII.' });
    }

    // 3. What brand is this trying to be? Compare skeletons, not raw spelling.
    var apexSkeleton = apexOf(skeleton);
    var matched = null;
    BRANDS.forEach(function (b) {
      if (apexSkeleton === b.domain) matched = b;
    });
    if (matched) {
      result.matchedBrand = matched;
      result.realSite = matched.site;
      if (result.suspiciousChars.length || result.punycode) {
        result.score += 7; // punycode/confusable escalates only when skeleton is a brand
        result.reasons.push('Once the fake letters are swapped back, this reads as ' +
          matched.domain + ' — the real ' + matched.name + ' site. That is the trick: it looks like ' +
          matched.name + ', but it is not ' + matched.name + '.');
        result.checks.push({ name: 'Brand match', status: 'fail', detail: 'Disguised as ' + matched.domain });
      }
    }

    if (!matched && (result.suspiciousChars.length || result.punycode)) {
      result.score += 1;
      result.reasons.push('International characters alone are not proof of a fake. Many real sites use them. Check the name carefully, and go to the site yourself if you expected a known brand.');
    }
    // 4. Typosquatting + multi-character tricks, on the de-disguised name.
    var name = registrableName(skeleton);
    var cleanName = multiCharSkeleton(name);
    var typoBrand = null, typoKind = '';
    var nameIsExactBrand = BRANDS.some(function (b) { return name === b.domain.split('.')[0] && apexSkeleton === b.domain; });
    if (!isIp && !nameIsExactBrand) BRANDS.forEach(function (b) {
      var bName = b.domain.split('.')[0];
      if (name === bName) return; // exact match, handled above
      var d1 = levenshtein(name, bName);
      var d2 = levenshtein(cleanName, bName);
      if (cleanName === bName) { typoBrand = b; typoKind = 'lookalike spelling'; }
      else if (d2 < d1 && d2 <= 1) { typoBrand = b; typoKind = 'lookalike spelling'; }
      else if (d1 === 1) { typoBrand = b; typoKind = 'typo'; }
      else if (d1 === 2 && bName.length >= 6 && name.length >= 6) { typoBrand = b; typoKind = 'typo'; }
    });
    if (typoBrand) {
      // Only call it fake if the de-disguised form is close to a brand.
      result.matchedBrand = result.matchedBrand || typoBrand;
      result.realSite = result.realSite || typoBrand.site;
      var typoBName = typoBrand.domain.split('.')[0];
      var shortOrCommon = typoBName.length <= 5 || COMMON_WORD_BRANDS.indexOf(typoBName) >= 0;
      var strongTypo = cleanName === typoBName && typoBName.length >= 6;
      result.score += (shortOrCommon && !strongTypo) ? 1 : 3;
      if (cleanName !== name) {
        result.reasons.push('Lookalike spelling: "' + name + '" uses a trick like "rn" for "m" or "vv" for "w" to look like ' +
          typoBrand.domain + '. Read it slowly, letter by letter, and the difference shows.');
      } else {
        result.reasons.push('Typo trick: "' + name + '" is one letter off the real ' + typoBrand.domain +
          '. A single changed letter is easy to miss at a glance.');
      }
      result.checks.push({ name: 'Typosquatting', status: (shortOrCommon && !strongTypo) ? 'warn' : 'fail', detail: 'Close to ' + typoBrand.domain + ' (' + typoKind + ')' + ((shortOrCommon && !strongTypo) ? '; short/common brand name, so this alone is caution, not proof of fake' : '') });
    } else {
      result.checks.push({ name: 'Typosquatting', status: 'pass', detail: 'Not one or two letters off a known brand.' });
    }

    // Digit / letter swaps on the raw name (paypa1, arnazon with 0, etc.)
    var swapped = swapDigitsAndLetters(name);
    if (swapped !== name) {
      var swapBrand = null;
      BRANDS.forEach(function (b) {
        if (swapped === b.domain.split('.')[0]) swapBrand = b;
      });
      if (swapBrand && !typoBrand) {
        result.matchedBrand = result.matchedBrand || swapBrand;
        result.realSite = result.realSite || swapBrand.site;
        result.score += 3;
        result.reasons.push('Number trick: "' + name + '" uses a number or lookalike letter where ' +
          swapBrand.domain + ' has a real letter — for example "1" for "l" or "0" for "o".');
        result.checks.push({ name: 'Number / letter swap', status: 'fail', detail: '"' + name + '" reads as ' + swapBrand.domain });
      }
    }

    // 5. Brand buried in a subdomain: paypal.com.evil-site.com / paypal.evil.com
    // Legitimate regional domains (amazon.co.uk, google.co.jp) are NOT flagged:
    // a brand name followed by a generic second-level label (co, com, org…)
    // is a normal country domain, not a buried-brand trick.
    var labels = domainToInspect.split('.');
    var registrable = apexOf(domainToInspect);
    var regLabels = registrable.split('.').length;
    var subLabels = labels.slice(0, Math.max(0, labels.length - regLabels));
    if (subLabels.length) {
      var buried = null;
      BRANDS.forEach(function (b) {
        var bName = b.domain.split('.')[0];
        if (registrable === b.domain) return;
        if (subLabels.indexOf(bName) >= 0) buried = buried || b;
        if (subLabels.join('.').indexOf(b.domain) >= 0) buried = buried || b;
      });
      if (buried) {
        result.matchedBrand = result.matchedBrand || buried;
        result.realSite = result.realSite || buried.site;
        result.score += 4;
        result.reasons.push('The real brand name is buried inside a longer address. The site you would actually land on is ' +
          registrable + ', not ' + buried.domain + '. Always read the last part of the address.');
        result.checks.push({ name: 'Buried brand', status: 'fail', detail: buried.domain + ' appears inside ' + registrable });
      }
    }

    // 6. Brand + extra words, brand anywhere in registrable label:
    // paypal-secure-login.com, secure-paypal.com, my-paypal-login.com,
    // paypalaccount.com, securepaypal.com
    var firstLabel = registrableName(skeleton);
    var extraDone = false;
    BRANDS.forEach(function (b) {
      if (extraDone) return;
      var bName = b.domain.split('.')[0];
      if (firstLabel === bName || apexSkeleton === b.domain) return;
      var segments = firstLabel.split('-');
      var risky = /secure|login|verify|support|account|update|signin|billing|help|online|my/.test(firstLabel);
      var hit = false;
      if (segments.indexOf(bName) >= 0 && segments.length > 1) hit = true;
      else if (bName.length >= 5 && firstLabel.indexOf(bName) === 0 && risky) hit = true;
      else if (bName.length >= 5 && firstLabel.slice(-bName.length) === bName && risky) hit = true;
      else if (bName.length >= 6 && firstLabel.indexOf(bName) > 0 && risky) hit = true;
      if (!hit) return;
      extraDone = true;
      result.matchedBrand = result.matchedBrand || b;
      result.realSite = result.realSite || b.site;
      var commonBrand = bName.length <= 5 || COMMON_WORD_BRANDS.indexOf(bName) >= 0;
      result.score += (commonBrand && !risky) ? 1 : 3;
      result.reasons.push('Extra words added to a brand name: "' + firstLabel + '" uses ' + bName +
        ' with extra words like "secure", "login", or "account". The real ' + b.name +
        ' address is ' + b.domain + ', not this.');
      result.checks.push({ name: 'Extra words', status: 'fail', detail: '"' + firstLabel + '" is not ' + b.domain });
    });

    // 6b. Brand in path + shorteners: caution, destination is hidden/borrowed.
    var pathPart = parsedAuth.rest.toLowerCase(); // path/query/fragment only
    if (pathPart) {
      BRANDS.forEach(function (b) {
        if (apexOf(domainToInspect) !== b.domain && (pathPart.indexOf(b.domain) >= 0 || pathPart.indexOf('/' + b.domain.split('.')[0] + '/') >= 0)) {
          result.matchedBrand = result.matchedBrand || b; result.realSite = result.realSite || b.site;
          result.score += 2;
          result.reasons.push('A known brand name appears in the page path, but the site itself is ' + apexOf(domainToInspect) + ', not ' + b.domain + '. That can be used to borrow trust.');
          result.checks.push({ name: 'Brand in path', status: 'warn', detail: b.domain + ' in path of ' + apexOf(domainToInspect) });
        }
      });
    }
    if (SHORTENERS.indexOf(apexOf(domainToInspect)) >= 0) {
      result.score += 1;
      result.reasons.push('This is a link shortener. It hides where you will actually land, so check the destination before you log in or pay.');
      result.checks.push({ name: 'Link shortener', status: 'warn', detail: apexOf(domainToInspect) + ' hides the final destination.' });
    }
    // 7. Risky TLD.
    if (RISKY_TLDS.indexOf(result.tld) >= 0) {
      result.score += 1;
      result.reasons.push('Risky ending: .' + result.tld + ' is used far more often by scam sites than by real companies. On its own it does not prove a fake, but it is a warning sign.');
      result.checks.push({ name: 'Domain ending', status: 'warn', detail: '.' + result.tld + ' is a frequently abused ending.' });
    } else {
      result.checks.push({ name: 'Domain ending', status: 'pass', detail: '.' + result.tld + ' is a normal ending.' });
    }

    // 8. Exact brand match, no tricks: green.
    if (matched && !result.suspiciousChars.length && !result.punycode) {
      result.score = 0;
      result.reasons = result.reasons.filter(function (r) { return !/typo trick|lookalike spelling/i.test(r); });
      result.reasons.unshift('This matches the real ' + matched.name + ' address exactly, with no hidden characters, typos, or extra words.');
      result.checks.push({ name: 'Exact brand match', status: 'pass', detail: 'Matches ' + matched.domain });
    }

    // Verdict. A single strong trick (typosquat, extra words, digit swap,
    // buried brand, homograph) is enough for FAKE; a lone weak signal
    // (risky TLD on its own) is CAUTION.
    if (result.score >= 3) result.verdict = 'fake';
    else if (result.score >= 1) result.verdict = 'caution';
    else result.verdict = 'real';

    if (result.verdict === 'real') {
      result.reasons.push('No tricks found in this address. That is not a guarantee the site is safe — a brand-new scam can use a clean-looking name — so still check for a padlock, and never log in from a link in a message.');
    } else if (result.verdict === 'caution') {
      result.reasons.push('Something here is worth a second look before you log in or pay. When in doubt, type the real address yourself or use a bookmark.');
    } else {
      result.reasons.push('Do not log in, do not enter a password or payment details, and do not download anything from this address.');
    }
    return result;
  }

  var api = {
    analyzeUrl: analyzeUrl,
    decodePunycodeLabel: decodePunycodeLabel,
    decodeDomainPunycode: decodeDomainPunycode,
    skeletonOf: skeletonOf,
    extractDomain: extractDomain,
    BRANDS: BRANDS,
    RISKY_TLDS: RISKY_TLDS,
    CONFUSABLES: CONFUSABLES
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.RealOrFake = api;
  if (typeof self !== 'undefined') self.RealOrFake = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
