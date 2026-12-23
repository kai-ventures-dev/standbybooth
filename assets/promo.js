/* Holiday Sale 2026: shows the sale price in each sale country, then puts the page back.
   US + Canada to Jan 3 (24-hour flash from 04:00Z on Dec 26), Mexico through Jan 6,
   Uzbekistan, Kyrgyzstan and Tajikistan to Jan 3. Every other country, Kazakhstan included,
   always sees the normal page.
   Does nothing after 2027-01-07T04:00Z, the last window to close; safe to remove then,
   together with its script tag in index.html. */
(function () {
  "use strict";

  const APP_URL = "https://apps.apple.com/us/app/standby-booth/id6761357439";

  // Visitor country, guessed from the browser's time zone. No IP lookup, nothing stored or sent.
  const ZONES = {
    US: "America/New_York America/Detroit America/Chicago America/Denver America/Boise America/Phoenix America/Los_Angeles America/Anchorage America/Juneau America/Sitka America/Metlakatla America/Yakutat America/Nome America/Adak Pacific/Honolulu America/Puerto_Rico America/Menominee America/Indianapolis America/Fort_Wayne America/Louisville US/Eastern US/Central US/Mountain US/Pacific US/Alaska US/Hawaii US/Arizona US/Michigan",
    CA: "America/Toronto America/Montreal America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/St_Johns America/Regina America/Moncton America/Glace_Bay America/Goose_Bay America/Iqaluit America/Rankin_Inlet America/Resolute America/Cambridge_Bay America/Inuvik America/Yellowknife America/Whitehorse America/Dawson America/Dawson_Creek America/Fort_Nelson America/Creston America/Swift_Current America/Thunder_Bay America/Nipigon America/Rainy_River America/Pangnirtung America/Atikokan America/Blanc-Sablon",
    MX: "America/Mexico_City America/Cancun America/Merida America/Monterrey America/Matamoros America/Chihuahua America/Ciudad_Juarez America/Ojinaga America/Hermosillo America/Mazatlan America/Bahia_Banderas America/Tijuana America/Ensenada America/Santa_Isabel",
    UZ: "Asia/Tashkent Asia/Samarkand",
    KG: "Asia/Bishkek",
    TJ: "Asia/Dushanbe"
  };
  function countryOf(zone) {
    // US states with their own zones: America/Indiana/*, America/Kentucky/*, America/North_Dakota/*.
    if (/^America\/(Indiana|Kentucky|North_Dakota)\//.test(zone)) return "US";
    if (/^Canada\//.test(zone)) return "CA";
    return Object.keys(ZONES).find(code => ZONES[code].split(" ").includes(zone)) || null;
  }

  const at = Date.parse;
  const START = at("2026-12-23T05:00:00Z");

  /* Boundary times, from the owner's signed-in schedule readback on SKU 6769259877 and from
     Apple's selected-date table. The earlier 05:00Z values (midnight Eastern) were a guess and
     were wrong.
     VERIFIED  flash opens 2026-12-26T04:00Z and closes 2026-12-27T04:00Z (US + Canada).
     VERIFIED  US + Canada return to the regular price at 2027-01-04T04:00Z.
     VERIFIED  Flash tiers US$9.99 and CA$12.99.
     VERIFIED  Mexico returns to MX$599 at 2027-01-07T04:00Z - see the MX entry below. */
  const FLASH_FROM = at("2026-12-26T04:00:00Z");   // verified
  const FLASH_TO   = at("2026-12-27T04:00:00Z");   // verified
  const NA_END     = at("2027-01-04T04:00:00Z");   // verified
  const NA = (sale, flash) => [
    { kind: "sale",  price: sale,  from: START,      to: FLASH_FROM, until: "through Jan 3" },
    { kind: "flash", price: flash, from: FLASH_FROM, to: FLASH_TO,   until: "to 04:00 UTC on Dec 27" },
    { kind: "sale",  price: sale,  from: FLASH_TO,   to: NA_END,     until: "through Jan 3" }
  ];
  /* VERIFIED: Apple's selected-date table puts the Jan 4 regular-price return for KGZ, TJK and
     UZB at 2027-01-03T19:00Z. This file previously used 18:00Z, which ended the sale an hour
     early in all three. */
  const ASIA = place => ({ place, was: "US$29.99", windows: [
    { kind: "sale", price: "US$20.99", from: START, to: at("2027-01-03T19:00:00Z"), until: "through Jan 3" }
  ] });
  const OFFERS = {
    US: { place: "the US", was: "$29.99", windows: NA("$14.99", "$9.99") },
    CA: { place: "Canada", was: "CA$39.99", windows: NA("CA$19.99", "CA$12.99") },
    /* Mexico runs longer than the rest. VERIFIED: MX$299 from Dec 16 THROUGH Jan 6, MX$599
       from Jan 7 (owner's Dec 10 Mexico-only extension plus the SKU 6769259877 schedule
       readback). The cutover instant is VERIFIED too: Apple's reference date selector set to
       2027-01-07 returns MEX = 6 Jan 2027 8:00 p.m. Pacific = 2027-01-07T04:00Z.
       Apple's public event card still says Jan 5. That card is not the purchase schedule and
       is not what we follow - an end-of-Jan-5 cutoff would drop the whole of Jan 6, which the
       Jan 6 regression checks in _tests/promo.verify.js exist to catch. */
    MX: { place: "Mexico", was: "MX$599", windows: [
      { kind: "sale", price: "MX$299", from: START, to: at("2027-01-07T04:00:00Z"), until: "through Jan 6" }
    ] },
    UZ: ASIA("Uzbekistan"), KG: ASIA("Kyrgyzstan"), TJ: ASIA("Tajikistan")
  };

  function selectPromo(country, now) {
    // Plain lookup: countryOf() only ever returns a key of OFFERS, or null. Object.hasOwn
    // is Safari 15.4+, and on anything older it threw and took the banner with it.
    const offer = (country && OFFERS[country]) || null;
    return (offer && offer.windows.find(w => now >= w.from && now < w.to)) || null;
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { countryOf, selectPromo };
    return;
  }

  function start() {
    let country = null;
    try { country = countryOf(Intl.DateTimeFormat().resolvedOptions().timeZone); } catch (e) { /* no zone, no banner */ }
    const offer = country && OFFERS[country];
    if (!offer || Date.now() >= offer.windows[offer.windows.length - 1].to) return;

    const header = document.querySelector("header.masthead");
    const hero = [...document.querySelectorAll(".cover-meta span")]
      .find(el => el.textContent.trim() === "Free · Pro $29.99 once");
    const pro = [...document.querySelectorAll("#pricing .price-row .p-v")]
      .find(el => el.textContent.trim() === "$29.99 once");
    if (!header || !hero || !pro || !document.querySelector('a[href="' + APP_URL + '"]')) return;

    let active = null;
    let reset = null;
    let timer;

    function make(tag, text, className) {
      const element = document.createElement(tag);
      if (text) element.textContent = text;
      if (className) element.className = className;
      return element;
    }

    function mount(promo) {
      const label = promo.kind === "flash" ? "24-hour flash sale" : "Holiday Sale";
      const notice = make("aside", "", "sb-seasonal-promo");
      notice.setAttribute("aria-label", label);
      const copy = make("p");
      copy.append(
        make("strong", label + ": Standby Booth Pro is " + promo.price + " (was " + offer.was + ")"),
        " in " + offer.place + ", " + promo.until + ". One payment, no subscription. ",
        make("span", "Prices and end dates are set by Apple and vary by App Store country.", "sb-seasonal-storefront")
      );
      const cta = make("a", "Get it on the App Store");
      cta.href = APP_URL;
      notice.append(copy, cta);

      const style = make("style");
      style.textContent = [
        ".sb-seasonal-promo{display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:.5rem 1.25rem;padding:.75rem clamp(1rem,4vw,2rem);border-bottom:1px solid var(--ink);color:var(--paper);background:var(--ink);font:400 .93rem/1.5 var(--sans);text-align:center}",
        ".sb-seasonal-promo p{margin:0;max-width:65ch}.sb-seasonal-promo .sb-seasonal-storefront{font-size:.86em}",
        ".sb-seasonal-promo a{color:inherit;text-decoration:underline;text-underline-offset:.18em;font-weight:700;padding:.2rem 0}",
        ".sb-seasonal-promo a:focus-visible{outline:2px solid currentColor;outline-offset:.25rem}",
        ".sb-seasonal-old{opacity:.73;font-size:.72em;white-space:nowrap}.sb-seasonal-terms{font:400 .875rem/1.4 var(--sans);color:var(--ink-2);margin:0 0 .7rem}",
        "@media(max-width:550px){.sb-seasonal-promo{gap:.2rem;padding:.65rem 1rem}.sb-seasonal-promo a{padding:.35rem 0}}",
        "@media(max-height:450px){.sb-seasonal-promo{padding:.3rem 1rem;gap:0 1rem;font-size:.8rem;line-height:1.35}.sb-seasonal-promo a{padding:0}}"
      ].join("\n");

      const terms = make("p", label + " price in " + offer.place + ", " + promo.until + ". Prices and end dates are set by Apple and vary by App Store country.", "sb-seasonal-terms");
      const heroWas = Array.from(hero.childNodes);
      const proWas = Array.from(pro.childNodes);
      const oldHero = make("del", offer.was, "sb-seasonal-old");
      oldHero.setAttribute("aria-label", "Regular price " + offer.was);
      const oldPro = oldHero.cloneNode(true);
      const regularLabels = [
        [".cover-define", "costs a one-time $29.99", "normally costs a one-time $29.99"],
        [".hooks .h-d", "Pro is one $29.99 purchase.", "Pro is normally one $29.99 purchase."],
        [".sec-note", "($29.99 once)", "(regular U.S. price $29.99 once)"],
        ["#pricing .sec-deck", "Pro is a one-time $29.99 purchase.", "The regular U.S. price for Pro is $29.99 once."],
        ["#pricing .tiers thead th", "Pro · $29.99 once", "Pro · regular U.S. price $29.99 once"],
        ["#compare .compare td", "Free; Pro $29.99 once", "Free; regular U.S. Pro price $29.99 once"]
      ];
      const originals = [];
      for (const [selector, old, replacement] of regularLabels) {
        for (const el of document.querySelectorAll(selector)) {
          for (const node of el.childNodes) {
            if (node.nodeType !== 3 || !node.data.includes(old)) continue;
            originals.push([node, node.data]);
            node.data = node.data.replace(old, () => replacement);
          }
        }
      }
      const faq = document.querySelector("#faq h2");
      const faqNote = faq ? make("p", "The FAQ lists the regular U.S. price. See the pricing section for the current offer.", "sb-seasonal-terms") : null;
      document.head.append(style);
      document.body.prepend(notice);
      hero.replaceChildren("Free · Pro ", oldHero, " ", make("strong", promo.price), " once");
      pro.replaceChildren(oldPro, " ", make("em", promo.price), " once");
      pro.after(terms);
      if (faqNote) faq.after(faqNote);
      return function restore() {
        hero.replaceChildren(...heroWas);
        pro.replaceChildren(...proWas);
        originals.forEach(([node, data]) => { node.data = data; });
        [notice, terms, style, faqNote].forEach(el => { if (el) el.remove(); });
      };
    }

    // Also switches a page that is already open when a window starts or ends.
    function update() {
      window.clearTimeout(timer);
      const now = Date.now();
      const next = selectPromo(country, now);
      if (next !== active) {
        if (reset) reset();
        reset = next ? mount(next) : null;
        active = next;
      }
      const boundary = offer.windows.flatMap(w => [w.from, w.to]).filter(t => t > now).sort((a, b) => a - b)[0];
      if (boundary) timer = window.setTimeout(update, Math.min(boundary - now, 2147483647));
    }

    document.addEventListener("visibilitychange", update);
    window.addEventListener("pageshow", update);
    update();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
