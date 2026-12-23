// App Store campaign token checks for assets/consent.js (pt / ct / mt on App Store links).
// Not published: Jekyll skips _-prefixed folders. Every external request is blocked.
// Run: python3 -m http.server 8712 --bind 127.0.0.1  (repo root), then
//      node _tests/attribution.verify.js http://127.0.0.1:8712
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8712';
const SOURCE = fs.readFileSync(path.resolve(__dirname, '../assets/consent.js'), 'utf8');
const TOKEN_LINE = /var APPLE_PROVIDER_TOKEN = '(\d*)';/;
const LIVE_TOKEN = (SOURCE.match(TOKEN_LINE) || [])[1];
const PT = LIVE_TOKEN || '999999';   // stand-in until the real token is filled in
const PLAIN = 'https://apps.apple.com/us/app/standby-booth/id6761357439';
let fails = 0;
const check = (name, ok, detail) => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
};

async function open(browser, { path: p = '/', tz = 'America/Los_Angeles', locale = 'en-US', referer, token = PT } = {}) {
  const ctx = await browser.newContext({ timezoneId: tz, locale });
  const page = await ctx.newPage();
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== '127.0.0.1' && u.hostname !== 'localhost') return r.abort();
    if (u.pathname === '/assets/consent.js') {
      return r.fulfill({ contentType: 'text/javascript', body: SOURCE.replace(TOKEN_LINE, `var APPLE_PROVIDER_TOKEN = '${token}';`) });
    }
    return r.continue();
  });
  // Stop only the App Store navigation, after the site's own handlers ran.
  await page.addInitScript(() => window.addEventListener('click', e => {
    if (e.target.closest && e.target.closest('a[href*="apps.apple.com"]')) e.preventDefault();
  }));
  await page.goto(BASE + p, { waitUntil: 'load', referer });
  return { ctx, page };
}
const clickBadge = async (page, i = 0) => {
  const a = page.locator('a[href*="apps.apple.com"]').nth(i);
  await a.click();
  return a.getAttribute('href');
};
const tagged = ct => `${PLAIN}?pt=${PT}&ct=${ct}&mt=8`;
const saved = page => page.evaluate(() => sessionStorage.getItem('sb-ct'));

(async () => {
  check('0 token line present exactly once', SOURCE.split('var APPLE_PROVIDER_TOKEN').length === 2 && LIVE_TOKEN !== undefined, LIVE_TOKEN ? 'token set' : 'token empty');
  const browser = await chromium.launch();

  const cases = [
    ['1 paid Meta ad with ct', { path: '/?utm_source=facebook&utm_medium=paid_social&ct=s1-en&fbclid=x' }, 'meta'],
    ['1b fbclid only', { path: '/?fbclid=x' }, 'meta'],
    ['2 Google ad (gclid)', { path: '/?gclid=x', referer: 'https://www.google.com/' }, 'google'],
    ['3 organic Facebook, even with fbclid', { path: '/?utm_source=facebook&utm_medium=organic_social&fbclid=x' }, 'fb-organic'],
    ['4 ChatGPT referrer', { referer: 'https://chatgpt.com/' }, 'ai'],
    ['4b ChatGPT utm_source, no referrer', { path: '/?utm_source=chatgpt.com' }, 'ai'],
    ['4c Gemini is AI, not Google search', { referer: 'https://gemini.google.com/' }, 'ai'],
    ['4d Google search', { referer: 'https://www.google.co.uk/' }, 'organic-search'],
    ['4e look-alike host is not a search engine', { referer: 'https://notbing.com/' }, 'direct'],
    ['5 no parameters, no referrer', {}, 'direct'],
    ['5b ct in the URL never reaches the link', { path: '/?ct=' + encodeURIComponent('A&b="<x>') }, 'direct'],
  ];
  await Promise.all(cases.map(async ([name, opts, want]) => {
    const { ctx, page } = await open(browser, opts);
    const href = await clickBadge(page);
    check(name, href === tagged(want), href.split('?')[1]);
    await ctx.close();
  }));

  {
    const { ctx, page } = await open(browser, { path: '/?gclid=x', tz: 'Europe/Berlin', locale: 'de-DE' });
    check('6 EEA, no choice: link and storage untouched', await clickBadge(page) === PLAIN && await saved(page) === null);
    await page.getByRole('button', { name: /accept/i }).click();
    check('6b EEA after Accept: tagged', await clickBadge(page) === tagged('google'));
    await page.evaluate(() => window.sbConsent.reset());
    await page.getByRole('button', { name: /decline/i }).click();
    check('7 Decline clears sb-ct', await saved(page) === null);
    check('7b Decline: other links stay plain', await clickBadge(page, 1) === PLAIN);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, { path: '/?gclid=x' });
    await page.goto(BASE + '/privacy/', { referer: BASE + '/' });
    await page.goto(BASE + '/', { referer: BASE + '/privacy/' });
    check('8 source survives moving between pages', await clickBadge(page) === tagged('google'));
    check('9 second click does not duplicate', await clickBadge(page) === tagged('google'));
    const vc = await page.evaluate(() => window.fbq.queue.filter(a => a[1] === 'ViewContent').length);
    check('10 Meta ViewContent still once per click', vc === 2, `${vc} for 2 clicks`);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, { path: '/?gclid=x', token: '' });
    check('11 empty token: links stay plain', await clickBadge(page) === PLAIN);
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  process.exit(fails ? 1 : 0);
})();
