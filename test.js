/* Real or Fake Site Checker — reproducible tests. Run: node test.js */
'use strict';
const { analyzeUrl, BRANDS } = require('./detection.js');
let pass = 0, fail = 0;
function check(label, input, expected) {
  const r = analyzeUrl(input);
  const ok = Array.isArray(expected) ? expected.includes(r.verdict) : r.verdict === expected;
  if (ok) { pass++; console.log('PASS', label, '=>', r.verdict, '(score ' + r.score + ')'); }
  else { fail++; console.log('FAIL', label, '=>', r.verdict, '(score ' + r.score + ') expected', expected, '|', r.reasons[0] || ''); }
}
// Core real / fake
check('paypal.com real', 'paypal.com', 'real');
check('www.paypal.com real', 'https://www.paypal.com/login', 'real');
check('Cyrillic paypal fake', 'p\u0430ypal.com', 'fake');
check('punycode paypal fake', 'xn--pypal-4ve.com', 'fake');
check('arnazon fake', 'arnazon.com', 'fake');
check('paypal-secure-login fake', 'paypal-secure-login.com', 'fake');
check('paypall typo fake', 'paypall.com', 'fake');
check('buried paypal fake', 'paypal.com.evil-site.com', 'fake');
check('amazon.co.uk not fake', 'amazon.co.uk', ['real', 'caution']);
check('google.co.uk not fake', 'google.co.uk', ['real', 'caution']);
check('clean unknown real', 'charlotte-library.org', 'real');
check('mozilla.org real', 'mozilla.org', 'real');
// Short / common-word false positives must not be FAKE
check('a.com not fake', 'a.com', ['real', 'caution']);
check('city.com not fake', 'city.com', ['real', 'caution']);
check('phase.com not fake', 'phase.com', ['real', 'caution']);
check('boom.com not fake', 'boom.com', ['real', 'caution']);
check('iris.com not fake', 'iris.com', ['real', 'caution']);
check('apples.com not fake', 'apples.com', ['real', 'caution']);
check('gps.com not fake', 'gps.com', ['real', 'caution']);
// Legitimate IDN: punycode for münchen.de / bücher.de style, not a brand skeleton
check('legit punycode IDN not fake', 'xn--mnchen-3ya.de', ['real', 'caution']);
check('legit punycode IDN 2 not fake', 'xn--bcher-kva.example', ['real', 'caution']);
// Widening
check('login.paypal.evil fake/caution', 'login.paypal.evil-site.com', ['fake', 'caution']);
check('brand in path caution/fake', 'https://evil-site.com/paypal.com/login', ['fake', 'caution']);
check('shortener bit.ly caution', 'bit.ly/abc123', 'caution');
check('shortener t.co caution not fake', 't.co/abc123', 'caution');
// Risky TLD alone caution, mainstream endings not caution alone
check('risky .tk caution', 'some-shop.tk', 'caution');
check('mainstream .shop not fake', 'local-bakery.shop', ['real', 'caution']);
check('trailing dot paypal real', 'paypal.com.', 'real');
// Second-audit phishing shapes: @ userinfo decoration, brand-with-prefix
check('@ userinfo paypal fake', 'https://paypal.com@evil.com', 'fake');
check('@ userinfo www paypal fake', 'https://www.paypal.com@evil.com/login', 'fake');
check('@ in path checks evil not exact', 'https://evil.com/@paypal.com', ['fake', 'caution']);
check('@ in fragment checks evil not exact', 'https://evil.com#@paypal.com', ['fake', 'caution']);
check('secure-paypal fake', 'secure-paypal.com', 'fake');
check('login-paypal fake', 'login-paypal.com', 'fake');
check('my-paypal-login fake', 'my-paypal-login.com', 'fake');
check('paypalaccount fake', 'paypalaccount.com', 'fake');
check('securepaypal fake', 'securepaypal.com', 'fake');
check('IP address not fake', '192.168.1.1', ['real', 'caution']);
// Exact brand headline must not contradict: usps/ups
function checkExact(label, input) {
  const r = analyzeUrl(input);
  const ok = r.verdict === 'real' && /matches the real/i.test(r.reasons[0] || '') &&
    !r.reasons.some(x => /typo trick/i.test(x));
  if (ok) { pass++; console.log('PASS', label, '=>', r.verdict, '|', r.reasons[0]); }
  else { fail++; console.log('FAIL', label, '=>', r.verdict, '|', r.reasons[0] || ''); }
}
checkExact('usps.com exact headline', 'usps.com');
checkExact('ups.com exact headline', 'ups.com');
// Popup contrast: darker AA shades, no failing pill colors
const fs = require('fs');
const css = fs.readFileSync(__dirname + '/popup.css', 'utf8');
if (css.includes('#15803d') && css.includes('#b45309') && !css.includes('#16a34a') && !css.includes('#d97706')) {
  pass++; console.log('PASS popup contrast AA shades');
} else { fail++; console.log('FAIL popup contrast AA shades'); }
// Brand count claim
if (BRANDS.length === 31) { pass++; console.log('PASS brand count => 31'); }
else { fail++; console.log('FAIL brand count =>', BRANDS.length); }
console.log('\n' + pass + ' passed, ' + fail + ' failed, ' + (pass + fail) + ' total');
process.exit(fail ? 1 : 0);
