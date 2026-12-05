# Real or Fake Site Checker — Chrome / Chromium Extension

A browser extension that sits next to the web address and shows a green shield
for real sites, a red shield for fake ones, and amber for caution — before you
log in or pay.

It catches the trick in the demo: a link that looks like `paypal.com`, but one
letter is actually a Cyrillic "a" (U+0430), not the American alphabet "a".
Your eyes cannot tell. The code can, because the characters have different
Unicode values.

Built as the live demo for the Mozilla Foundation 2027 Fellowship
(Letter of Intent deadline: December 17, 2026).

## What it checks (all on your device)

- **Homograph / hidden characters** — Cyrillic, Greek, Armenian, fullwidth and
  Latin Extended lookalikes, with the exact character, its position, script,
  Unicode name and code point shown (e.g. `а` = CYRILLIC SMALL LETTER A, U+0430).
- **Punycode** — `xn--` domains are decoded back to the characters they hide.
- **Typosquatting** — one or two letters off a known brand (`paypall.com`).
- **Multi-character tricks** — `rn` → `m` (`arnazon.com`), `vv` → `w`,
  `cl` → `d`, `0`/`O`, `1`/`l`/`I` swaps.
- **Buried brand** — `paypal.com.evil-site.com` or `paypal.evil-site.com`.
  The site you would land on is the last part of the address, not the brand.
- **Brand + extra words** — `paypal-secure-login.com`.
- **Risky endings** — `.tk`, `.ml`, `.xyz`, `.top`, `.buzz` and others
  frequently used by scam sites.
- **Brand watchlist (31 brands)** — PayPal, Apple, Google, Amazon, Mozilla,
  Chase, Bank of America, Wells Fargo, Microsoft, Netflix, Instagram,
  Facebook, YouTube, LinkedIn, eBay, Walmart, Target, American Express,
  Capital One, Citibank, USPS, FedEx, UPS, IRS, X, TikTok, WhatsApp, Zoom,
  Dropbox, GitHub, Spotify.

Legitimate regional domains (`amazon.co.uk`, `google.co.uk`) are **not**
flagged as buried-brand fakes.

## Files

| File | What it does |
|---|---|
| `manifest.json` | Manifest V3. Permissions: `tabs`, `activeTab`, `storage` only. No host permissions that send data anywhere. |
| `detection.js` | Shared detection engine, used by the background worker, popup and content script. Pure JS, no network calls. |
| `background.js` | Service worker. Checks the active tab on navigation, sets the green / amber / red toolbar badge, stores the last 20 checks in `chrome.storage.local`. |
| `content.js` | Scans links on each page. Adds a small shield next to suspicious links, a hover tip in plain language, and a confirm dialog before a click on a red/fake link. Never blocks or redirects on its own. |
| `popup.html` / `popup.css` / `popup.js` | Polished popup: shield next to the current address, verdict, the exact suspicious character highlighted, a plain-language explanation, what to do next, a link to the real site, and a paste-any-link checker with tappable examples. |
| `test-page.html` | Safe test links, real and fake. Fake ones point at domains that do not exist, so they are safe to click. |
| `icons/` | Shield icons (16 / 48 / 128 px). |

## How to install (load unpacked)

1. Open Chrome, Edge, or Brave and go to `chrome://extensions`
   (Edge: `edge://extensions`, Brave: `brave://extensions`).
2. Turn on **Developer mode** (toggle, top right).
3. Click **Load unpacked**.
4. Select the `extension/` folder in this package.
5. The shield icon appears in your toolbar — pin it to keep it visible.

No account, no sign-up, no server.

## How to test

1. Open `test-page.html` in the browser (or drag it into a tab).
2. Real links (paypal.com, amazon.com, mozilla.org) should stay green, with no shield.
3. Fake links should get a red "Fake site?" shield next to them. Hover for the
   plain-language reason. Clicking a fake link asks you to confirm first.
4. Click the toolbar shield on any site: the popup shows the current address
   with the shield next to it, the verdict, and the exact fake character.
5. In the popup, paste any link — for example `pаypal.com` (Cyrillic а),
   `xn--pypal-4ve.com`, or `arnazon.com` — and press **Check it**.

The detection engine was tested headlessly with Node: 26 test cases pass,
including all real brands, all fake variants above, legitimate `amazon.co.uk`,
and a clean unknown domain.

## Privacy

All detection runs locally in your browser, using the lists bundled in
`detection.js`. **Nothing you visit or paste is sent anywhere.** There are
no analytics, no accounts, and no external network calls for detection.
Check history is stored only in `chrome.storage.local` on your device, and
can be cleared from the popup footer.

## Limitations — read this before trusting a result

- **A clean result is not a guarantee a site is safe.** It only means none
  of the tricks above were found in the domain name. A brand-new scam can
  use a clean-looking name.
- **Domain age cannot be verified locally.** This extension does not look up
  when a domain was registered, because that needs a WHOIS / reputation
  lookup, and that would send the domain somewhere. No registration dates
  are shown, and none are invented.
- **No reputation data.** It does not check blocklists (Google Safe Browsing,
  PhishTank, VirusTotal). A known phishing site with a clean-looking name
  will not be flagged by this extension alone. Use it as one layer, with
  your browser's built-in protection kept on.
- **Brand list is finite.** A lookalike of a brand that is not in the
  watchlist will only be caught if it uses hidden characters or punycode.
- **Whole-script lookalikes and visual tricks in page content** (a fake
  login page that looks like PayPal) are not checked — only the address.
- When in doubt, type the real address yourself or use a bookmark. Never
  log in from a link in a text, email, or social post.
