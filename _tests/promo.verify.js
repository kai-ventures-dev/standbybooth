// Holiday Sale banner checks for assets/promo.js. Real browser, faked clock and time zone, all
// external requests blocked. Not published: Jekyll skips _-prefixed folders.
//
// Run: python3 -m http.server 8712 --bind 127.0.0.1   (repo root), then
//      node _tests/promo.verify.js http://127.0.0.1:8712
// Set CHROME to a browser executable to use it instead of Playwright's bundled Chromium
// (same convention as aeo.verify.js).
//
// The SCHEDULE table below is written from the verified facts, NOT read from promo.js. If
// promo.js and this table drift apart, these checks fail. Do not import one into the other.
//
//   VERIFIED  Apple's official date selector returns 04:00Z for the US and Canada storefronts
//             on 2026-12-26 and 2026-12-27. Earlier revisions of promo.js and of this file both
//             encoded 05:00Z (midnight Eastern), so the tests agreed with the bug.
//   VERIFIED  Current storefront prices: US $14.99, Canada CA$19.99, Mexico MX$299,
//             Uzbekistan/Kyrgyzstan/Tajikistan US$20.99. Kazakhstan is excluded.
//   VERIFIED  Flash tiers US$9.99 and CA$12.99 (owner's saved records).
//   VERIFIED  Apple's selected-date table for Jan 4: USA/CAN 2027-01-04T04:00Z,
//             KGZ/TJK/UZB 2027-01-03T19:00Z, MEX 2027-01-04T04:00Z, GBR 2027-01-04T00:00Z.
//             An earlier revision used 18:00Z for Central Asia and ended it an hour early.
//   VERIFIED  Mexico runs MX$299 from Dec 16 THROUGH Jan 6, MX$599 from Jan 7 (owner's Dec 10
//             Mexico-only extension + SKU 6769259877 schedule readback). The cutover instant is
//             verified as well: Apple's reference date selector set to 2027-01-07 returns
//             MEX = 6 Jan 2027 8:00 p.m. Pacific = 2027-01-07T04:00Z. Apple's public event card
//             still says Jan 5; it is not the purchase schedule. The in-window Jan 6 checks
//             below fail against any end-of-Jan-5 (2027-01-06T06:00Z) cutoff.
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:8712';
const SHOTS = process.env.PROMO_SHOTS;
const B = '.sb-seasonal-promo';
const APP_URL = 'https://apps.apple.com/us/app/standby-booth/id6761357439';
let fails = 0;
const check = (name, ok, detail) => {
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? '\n        got: ' + detail : ''}`);
};

const T = s => Date.parse(s);
const iso = ms => new Date(ms).toISOString().replace('.000', '');

const START    = T('2026-12-23T05:00:00Z');
const FLASH_ON = T('2026-12-26T04:00:00Z');   // verified
const FLASH_OFF= T('2026-12-27T04:00:00Z');   // verified
const NA_END   = T('2027-01-04T04:00:00Z');   // verified
const MX_END   = T('2027-01-07T04:00:00Z');   // verified: Jan 6 8:00 p.m. Pacific
const AS_END   = T('2027-01-03T19:00:00Z');   // verified

const SALE = 'Holiday Sale', FLASH = '24-hour flash sale';
const THRU3 = 'through Jan 3';
// Not "today only, Dec 26": at 04:00Z on the 26th it is still the evening of the 25th in
// every US and Canadian zone (23:00 EST, 20:00 PST), so a local-date claim is wrong there.
const FLASH_UNTIL = 'to 04:00 UTC on Dec 27';

const SCHEDULE = {
  US: { place: 'the US', was: '$29.99', zones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu', 'America/Puerto_Rico', 'America/Indiana/Indianapolis', 'America/Kentucky/Louisville', 'America/North_Dakota/Center', 'US/Eastern'], windows: [
    [SALE,  '$14.99', THRU3,       START,     FLASH_ON],
    [FLASH, '$9.99',  FLASH_UNTIL, FLASH_ON,  FLASH_OFF],
    [SALE,  '$14.99', THRU3,       FLASH_OFF, NA_END]] },
  CA: { place: 'Canada', was: 'CA$39.99', zones: ['America/Toronto', 'America/Vancouver', 'America/Halifax', 'America/St_Johns', 'America/Winnipeg', 'Canada/Eastern'], windows: [
    [SALE,  'CA$19.99', THRU3,       START,     FLASH_ON],
    [FLASH, 'CA$12.99', FLASH_UNTIL, FLASH_ON,  FLASH_OFF],
    [SALE,  'CA$19.99', THRU3,       FLASH_OFF, NA_END]] },
  MX: { place: 'Mexico', was: 'MX$599', zones: ['America/Mexico_City', 'America/Cancun', 'America/Tijuana', 'America/Chihuahua'], windows: [
    [SALE, 'MX$299', 'through Jan 6', START, MX_END]] },
  UZ: { place: 'Uzbekistan', was: 'US$29.99', zones: ['Asia/Tashkent', 'Asia/Samarkand'], windows: [[SALE, 'US$20.99', THRU3, START, AS_END]] },
  KG: { place: 'Kyrgyzstan', was: 'US$29.99', zones: ['Asia/Bishkek'],  windows: [[SALE, 'US$20.99', THRU3, START, AS_END]] },
  TJ: { place: 'Tajikistan', was: 'US$29.99', zones: ['Asia/Dushanbe'], windows: [[SALE, 'US$20.99', THRU3, START, AS_END]] }
};

// Countries that must NEVER see the banner, at any time. Kazakhstan is the pointed one: it
// borders the three sale countries and shares their UTC offsets.
const EXCLUDED = ['Asia/Almaty', 'Asia/Qyzylorda', 'Asia/Aqtau', 'Europe/London', 'Asia/Manila',
                  'Asia/Ashgabat', 'UTC', 'Europe/Berlin', 'Australia/Sydney', 'America/Sao_Paulo'];

// The expected banner copy, built here from the table above.
function expected(country, at) {
  const o = SCHEDULE[country];
  const w = o.windows.find(([, , , from, to]) => at >= from && at < to);
  if (!w) return null;
  const [label, price, until] = w;
  return { price, text: `${label}: Standby Booth Pro is ${price} (was ${o.was}) in ${o.place}, ${until}. ` +
    `One payment, no subscription. Prices and end dates are set by Apple and vary by App Store country.` };
}

// Every window edge, sampled one second before, exactly at, and one second after.
function boundaryProbes(country) {
  const edges = [...new Set(SCHEDULE[country].windows.flatMap(([, , , f, t]) => [f, t]))].sort((a, b) => a - b);
  return edges.flatMap(e => [[e - 1000, 'T-1s'], [e, 'T'], [e + 1000, 'T+1s']].map(([t, tag]) => ({ t, tag, edge: e })));
}

async function open(browser, tz, time, { width = 1280, noPromo = false } = {}) {
  const ctx = await browser.newContext({ timezoneId: tz, locale: 'en-US', viewport: { width, height: 800 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  // Real JS exceptions only. route() below deliberately aborts every external request and the
  // hero .mp4; each abort logs "Failed to load resource", which is the harness, not a defect.
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) page.errors.push('console: ' + m.text());
  });
  // install() alone lets the virtual clock tick while the page loads, which is longer than a
  // second - a T-1s probe would drift past the boundary it is meant to sit just before.
  // pauseAt freezes it exactly, and runFor() still advances it for the same-tab checks.
  await page.clock.install({ time: new Date(time) });
  await page.clock.pauseAt(new Date(time));
  await page.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.hostname !== '127.0.0.1' || /\.mp4$/.test(u.pathname) || (noPromo && /promo\.js$/.test(u.pathname))) return r.abort();
    return r.continue();
  });
  await page.goto(BASE + '/', { waitUntil: 'load' });
  return page;
}
const norm = s => (s || '').replace(/\s+/g, ' ').trim();
const banner = p => p.evaluate(b => document.querySelector(b)?.innerText || null, B);
const priceCell = p => p.evaluate(() => [...document.querySelectorAll('#pricing .price-row .p-v')].map(e => e.innerText).join(' | '));
const snapshot = p => p.evaluate(() => document.body.textContent.replace(/\s+/g, ' ') +
  [...document.querySelectorAll('script[type="application/ld+json"]')].map(s => s.textContent).join());

(async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const refs = {};
  const normalPage = tz => refs[tz] ||= (async () => {
    const p = await open(browser, tz, '2026-12-24T12:00:00Z', { noPromo: true });
    const text = await snapshot(p);
    await p.context().close();
    return text;
  })();

  const jobs = [];

  // 1. Exact boundary triplets, every country, every window edge.
  for (const country of Object.keys(SCHEDULE)) {
    const tz = SCHEDULE[country].zones[0];
    for (const { t, tag, edge } of boundaryProbes(country)) jobs.push(async () => {
      const want = expected(country, t);
      const p = await open(browser, tz, t);
      const got = norm(await banner(p));
      const cell = await priceCell(p);
      const ok = want
        ? got.includes(want.text) && cell.includes(want.price) && !p.errors.length
        : got === '' && (await snapshot(p)) === (await normalPage(tz)) && !p.errors.length;
      check(`boundary ${country} ${iso(edge)} ${tag.padEnd(4)} -> ${want ? want.price : 'normal page'}`,
        ok, `banner="${got}" cell="${cell}" errors=${p.errors}`);
      await p.context().close();
    });
  }

  // 2. Every mapped zone resolves to its country, mid-sale.
  for (const [country, o] of Object.entries(SCHEDULE)) for (const tz of o.zones) jobs.push(async () => {
    const at = T('2026-12-24T12:00:00Z');
    const want = expected(country, at);
    const p = await open(browser, tz, at);
    const got = norm(await banner(p));
    check(`zone ${tz.padEnd(30)} -> ${country} ${want.price}`, got.includes(want.text) && !p.errors.length, `banner="${got}" errors=${p.errors}`);
    await p.context().close();
  });

  // 3. Excluded countries: normal page, always. Sampled mid-sale and on the flash edge.
  for (const tz of EXCLUDED) for (const at of [T('2026-12-24T12:00:00Z'), FLASH_ON]) jobs.push(async () => {
    const p = await open(browser, tz, at);
    const got = await banner(p);
    check(`excluded ${tz.padEnd(20)} ${iso(at)} -> normal page`,
      !got && (await snapshot(p)) === (await normalPage(tz)) && !p.errors.length, `banner=${got} errors=${p.errors}`);
    await p.context().close();
  });

  // 4. Long after everything: the script must leave no trace.
  for (const tz of ['America/Los_Angeles', 'America/Mexico_City', 'Asia/Tashkent']) jobs.push(async () => {
    const p = await open(browser, tz, T('2027-03-01T12:00:00Z'));
    check(`expired ${tz.padEnd(20)} -> normal page`,
      !(await banner(p)) && (await snapshot(p)) === (await normalPage(tz)) && !p.errors.length);
    await p.context().close();
  });

  // 5. Same-tab transitions: open one second before an edge, roll the clock across it.
  const TRANSITIONS = [
    ['America/New_York',   FLASH_ON,  'US flash opens'],
    ['America/New_York',   FLASH_OFF, 'US flash closes'],
    ['America/New_York',   NA_END,    'US sale ends'],
    ['America/Toronto',    FLASH_ON,  'CA flash opens'],
    ['America/Toronto',    NA_END,    'CA sale ends'],
    ['America/Mexico_City', MX_END,   'MX sale ends'],
    ['Asia/Tashkent',      AS_END,    'UZ sale ends']
  ];
  for (const [tz, edge, name] of TRANSITIONS) jobs.push(async () => {
    const country = Object.keys(SCHEDULE).find(c => SCHEDULE[c].zones.includes(tz));
    const before = expected(country, edge - 1000), after = expected(country, edge + 1000);
    const p = await open(browser, tz, edge - 1000);
    const b0 = norm(await banner(p));
    await p.clock.runFor(2000);
    const b1 = norm(await banner(p));
    const ok = b0.includes(before.text) &&
      (after ? b1.includes(after.text) : b1 === '' && (await snapshot(p)) === (await normalPage(tz))) && !p.errors.length;
    check(`same-tab ${name.padEnd(16)} ${iso(edge)} -> ${after ? after.price : 'normal page'}`, ok, `before="${b0}" after="${b1}" errors=${p.errors}`);
    await p.context().close();
  });

  // 5b. Mexico regression: all of Jan 6 is INSIDE the confirmed window, which closes at
  //     2027-01-07T04:00Z. These are in-window probes, not boundaries. The 06:00Z one is the
  //     instant an end-of-Jan-5 schedule stopped at, so it fails against that older cutoff.
  //     The Jan 7 04:00Z transition itself is covered by the boundary triplets in section 1.
  for (const [at, label] of [[T('2027-01-06T18:00:00Z'), 'in-window Jan 6 18:00Z'],
                             [T('2027-01-06T06:00:00Z'), 'in-window Jan 6 06:00Z'],
                             [T('2027-01-06T23:59:59Z'), 'in-window Jan 6 23:59Z'],
                             [T('2027-01-05T12:00:00Z'), 'in-window Jan 5 12:00Z']]) jobs.push(async () => {
    const p = await open(browser, 'America/Mexico_City', at);
    const got = norm(await banner(p));
    const want = expected('MX', at);
    check(`mexico-through-jan6 ${label} -> MX$299`,
      !!want && got.includes(want.text) && (await priceCell(p)).includes('MX$299') && !p.errors.length,
      `banner="${got}" errors=${p.errors}`);
    await p.context().close();
  });

  // 5c. promo.js and assets/consent.js carry the same boundaries by hand. Fail on drift.
  jobs.push(async () => {
    const src = await (await fetch(BASE + '/assets/consent.js')).text();
    const block = (src.match(/var SB_HOLIDAY = \[([\s\S]*?)\];/) || [])[1] || '';
    const got = [...block.matchAll(/Date\.UTC\(([^)]*)\)\s*,\s*value:\s*([\d.]+)/g)]
      .map(m => [Date.UTC(...m[1].split(',').map(Number)), Number(m[2])]);
    const from = (src.match(/var SB_HOLIDAY_FROM = Date\.UTC\(([^)]*)\)/) || [])[1];
    const want = [[FLASH_ON, 14.99], [FLASH_OFF, 9.99], [NA_END, 14.99]];
    check('consent.js pixel boundaries match promo.js',
      from !== undefined && Date.UTC(...from.split(',').map(Number)) === START &&
      JSON.stringify(got) === JSON.stringify(want),
      `from=${from} got=${JSON.stringify(got.map(([t, v]) => [iso(t), v]))}`);
  });

  // 6. The CTA points at the real App Store page, and at the same URL the page already uses.
  jobs.push(async () => {
    const p = await open(browser, 'America/New_York', T('2026-12-24T12:00:00Z'));
    const m = await p.evaluate(({ b, url }) => ({
      href: document.querySelector(b + ' a')?.getAttribute('href') || null,
      text: document.querySelector(b + ' a')?.textContent || null,
      badges: [...document.querySelectorAll('a.appstore-badge')].map(a => a.getAttribute('href')),
      promoTag: [...document.querySelectorAll('script[src]')].map(s => s.getAttribute('src')).filter(s => /promo/.test(s))
    }), { b: B, url: APP_URL });
    check('CTA href is the real App Store URL', m.href === APP_URL, JSON.stringify(m));
    check('CTA matches the page\'s existing badge links', m.badges.length > 0 && m.badges.every(h => h === APP_URL), JSON.stringify(m.badges));
    check('promo.js is loaded from /assets/promo.js', m.promoTag.length === 1 && m.promoTag[0] === '/assets/promo.js', JSON.stringify(m.promoTag));
    await p.context().close();
  });

  // 7. Accessibility and layout, phone and desktop, in both window kinds.
  for (const width of [375, 1280]) for (const [at, kind] of [[T('2026-12-24T12:00:00Z'), 'sale'], [FLASH_ON, 'flash']]) jobs.push(async () => {
    const p = await open(browser, 'America/Los_Angeles', at, { width });
    const m = await p.evaluate(b => {
      const e = document.querySelector(b), r = e.getBoundingClientRect(), a = e.querySelector('a');
      const cs = getComputedStyle(e);
      return { n: document.querySelectorAll(b).length, top: r.top, h: r.height,
               over: document.documentElement.scrollWidth - innerWidth,
               role: e.tagName, label: e.getAttribute('aria-label'),
               storefront: !!e.querySelector('.sb-seasonal-storefront')?.offsetParent,
               linkH: a.getBoundingClientRect().height, bg: cs.backgroundColor, fg: cs.color };
    }, B);
    check(`layout ${kind} ${width}px: single banner, pinned top, no overflow`,
      m.n === 1 && m.top === 0 && m.h < 230 && m.over <= 0, JSON.stringify(m));
    check(`a11y   ${kind} ${width}px: labelled region + visible storefront note`,
      m.role === 'ASIDE' && !!m.label && m.storefront, JSON.stringify(m));
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/promo-${kind}-${width}.png` });
    await p.context().close();
  });

  for (let i = 0; i < jobs.length; i += 6) await Promise.all(jobs.slice(i, i + 6).map(j => j()));
  await browser.close();
  console.log(fails ? `\nRED: ${fails} failure(s)` : '\nGREEN: all checks passed');
  process.exit(fails ? 1 : 0);
})();
