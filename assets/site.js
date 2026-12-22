/* TravelEssentials: shared behaviour for every page */

/* ---------- API: de kleine server (map api/) die formulieren en inschrijvingen naar Resend stuurt ----------
   Vul hieronder het adres van de API-dienst op Railway in (Settings > Networking > domein), zonder / op het einde,
   bv. 'https://api-production-1234.up.railway.app'. Leeg = de formulieren openen het e-mailprogramma.
   De Resend-sleutel zelf staat nooit in dit bestand, alleen in Railway. */
/* Livechat (Crisp): vul hier de Website ID in uit Crisp > Settings > Website settings > Setup instructions. Leeg = uit. */
window.TE_CRISP_ID = '3a653783-ce26-422c-8220-ae97974ef7dc';
window.TE_API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? 'http://localhost:8787' : 'https://api-production-45cd3a7e.up.railway.app';
/* verstuurt een formulier naar de API; gooit een fout als dat niet lukt (dan valt het formulier terug op e-mail) */
window.TE_post = async (path, data) => {
  if (!window.TE_API) throw new Error('geen api');
  const lang = (document.documentElement.lang || 'nl').slice(0, 2);
  const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const r = await fetch(window.TE_API + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang, ...data }), signal: ctrl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.ok) throw new Error('api ' + r.status);
    return j;
  } finally { clearTimeout(timer); }
};

(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const euro = c => '€' + (c / 100).toFixed(2).replace('.', ',');
  const FREE_SHIP = 5000, SHIP_COST = 500;

  /* ---------- announcement ---------- */
  const annMsg = $('#annMsg');
  if (annMsg) {
    const msgs = [
      'Besteld voor 22:00 uur? Volgende dag verzonden',
      'Gratis verzending vanaf €50',
      "Duo's nu in de aanbieding"
    ];
    let ai = 0;
    const show = d => { ai = (ai + d + msgs.length) % msgs.length; annMsg.textContent = msgs[ai]; };
    $('#annPrev').onclick = () => show(-1);
    $('#annNext').onclick = () => show(1);
    const timer = setInterval(() => show(1), 5000);
    $('.announce').addEventListener('pointerenter', () => clearInterval(timer));
  }

  /* ---------- overlays (menu + cart) ---------- */
  const scrim = $('#scrim');
  let openPanel = null, lastFocus = null;
  const open = panel => {
    if (openPanel) close();
    lastFocus = document.activeElement;
    openPanel = panel;
    panel.classList.add('open'); scrim.classList.add('open');
    panel.setAttribute('aria-hidden', 'false');
    document.documentElement.classList.add('locked');
    window.__lenis && window.__lenis.stop();
    setTimeout(() => (panel.querySelector('[data-close]') || panel).focus(), 50);
  };
  const close = () => {
    if (!openPanel) return;
    openPanel.classList.remove('open'); scrim.classList.remove('open');
    openPanel.setAttribute('aria-hidden', 'true');
    openPanel = null;
    document.documentElement.classList.remove('locked');
    window.__lenis && window.__lenis.start();
    lastFocus && lastFocus.focus();
  };
  scrim && scrim.addEventListener('click', close);
  addEventListener('keydown', e => { if (e.key === 'Escape') { close(); closeModal(); } });
  $$('[data-close]').forEach(b => b.addEventListener('click', close));
  const menu = $('#menu');
  $$('.burger').forEach(b => b.addEventListener('click', () => open(menu)));
  menu && $$('a', menu).forEach(a => a.addEventListener('click', close));

  /* ---------- Shopify (Storefront API, Headless-kanaal) ----------
     Prijzen, voorraad en afrekenen komen uit de Shopify-winkel.
     Het token hieronder is het OPENBARE storefront-token: dat mag in de browser staan.
     Elke kit op de site hoort bij één Shopify-product: h = handle, v = variant-ID. */
  const SHOP = { domain: 'nhvfea-wu.myshopify.com', token: '48edc8a2110fd48d7c5723a20dee1291', api: '2026-10' };
  const KITS = {
    'her': { h: 'her-essentials', v: '58779616084316' },
    'him': { h: 'his-essentials', v: '58780056846684' },
    'her-premium': { h: 'her-essentials-premium', v: '58779302199644' },
    'his-premium': { h: 'his-premium', v: '58779920761180' },
    'travel-couple': { h: 'travel-couple', v: '59023508799836' },
    'premium-couple': { h: 'premium-couple', v: '59026048975196' },
    'his-duo': { h: 'his-essentials-duo', v: '59026684772700' },
    'her-premium-duo': { h: 'her-premium-duo', v: '59026439274844' }
  };
  /* uit welke losse kits een duo bestaat */
  const DUO_OF = { 'travel-couple': ['her', 'him'], 'premium-couple': ['her-premium', 'his-premium'], 'his-duo': ['him', 'him'], 'her-premium-duo': ['her-premium', 'her-premium'] };
  /* 2 losse kits die in Shopify als één duo-product (met korting) bestaan */
  const PACK_AS = { 'her-premium': { 2: 'her-premium-duo' } };
  const gql = (query, variables) => fetch(`https://${SHOP.domain}/api/${SHOP.api}/graphql.json`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Shopify-Storefront-Access-Token': SHOP.token },
    body: JSON.stringify({ query, variables })
  }).then(r => { if (!r.ok) throw new Error('Shopify ' + r.status); return r.json(); })
    .then(j => { if (j.errors) throw new Error(j.errors[0].message); return j.data; });
  const cents = m => m ? Math.round(parseFloat(m.amount) * 100) : 0;
  /* live = { kit: { id, price, was, ok } }, 1 minuut bewaard per tabblad */
  const LIVE_KEY = 'te_live_v1';
  let live = null, livePromise = null;
  const loadLive = fresh => {
    if (!fresh) {
      try { const c = JSON.parse(sessionStorage.getItem(LIVE_KEY)); if (c && Date.now() - c.t < 6e4) return Promise.resolve(live = c.d); } catch (e) {}
      if (livePromise) return livePromise;
    }
    return livePromise = gql(`{ products(first: 50) { nodes { handle availableForSale
        variants(first: 1) { nodes { id availableForSale price { amount } compareAtPrice { amount } } } } } }`)
      .then(d => {
        const out = {};
        d.products.nodes.forEach(p => {
          const kit = Object.keys(KITS).find(k => KITS[k].h === p.handle), v = p.variants.nodes[0];
          if (!kit || !v) return;
          const price = cents(v.price), was = cents(v.compareAtPrice);
          out[kit] = { id: v.id, price, was: was > price ? was : 0, ok: p.availableForSale && v.availableForSale };
        });
        /* van-prijs van een duo = de losse kits samen (zo klopt de korting altijd met de huidige prijzen) */
        Object.entries(DUO_OF).forEach(([duo, parts]) => {
          const sum = parts.reduce((t, k) => t + (out[k] ? out[k].price : 0), 0);
          if (out[duo] && parts.every(k => out[k] && out[k].price)) out[duo].was = sum > out[duo].price ? sum : 0;
        });
        /* een kit die niet (meer) in het Headless-kanaal staat, is niet te koop */
        Object.keys(KITS).forEach(k => { if (!out[k]) out[k] = { id: '', price: 0, was: 0, ok: false }; });
        try { sessionStorage.setItem(LIVE_KEY, JSON.stringify({ t: Date.now(), d: out })); } catch (e) {}
        return live = out;
      });
  };
  /* winkelmandregel -> kit + aantal stuks per regel ('her-2' = pakket van 2) */
  const packOf = i => {
    const kit = i.kit || String(i.id).replace(/-\d+$/, '');
    const m = String(i.id).match(/-(\d+)$/);
    return { kit, n: KITS[kit] && m && String(i.id) === kit + '-' + m[1] ? +m[1] : 1 };
  };
  /* winkelmandregel -> Shopify-variant + aantal */
  const lineOf = i => {
    const { kit, n } = packOf(i), as = (PACK_AS[kit] || {})[n];
    return as ? { kit: as, qty: i.qty } : { kit, qty: i.qty * n };
  };
  /* prijs van een regel volgens Shopify */
  const priceOf = i => {
    if (!live) return null;
    const { kit, n } = packOf(i), as = (PACK_AS[kit] || {})[n], L = live[kit];
    if (!L || !L.price) return null;
    if (as && live[as] && live[as].price) return { price: live[as].price, was: L.price * n > live[as].price ? L.price * n : 0 };
    return { price: L.price * n, was: L.was * n };
  };

  /* ---------- cart ---------- */
  /* hoofdfoto per kit in de winkelmand (ook voor manden die eerder bewaard werden) */
  const KIT_IMG = { 'her': 'IMG_8708', 'him': 'IMG_7633', 'her-premium': 'IMG_8805', 'his-premium': 'IMG_8815', 'travel-couple': 'IMG_7643',
    'premium-couple': 'IMG_8825', 'his-duo': 'IMG_7657', 'her-premium-duo': 'IMG_7637' };
  Object.keys(KIT_IMG).forEach(k => { KIT_IMG[k] = 'assets/img/fotos/' + KIT_IMG[k] + '-klein.webp'; });
  const KEY = 'te_cart_v1';
  let cart = [];
  try { cart = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { cart = []; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} };
  const drawer = $('#cart');
  /* duo's in de aanbieding: gebruikt als suggestie in de winkelmand */
  const CDN = 'https://cdn.shopify.com/s/files/1/1043/1964/8092/files/';
  const DEALS = [
    { id: 'premium-couple', kit: 'premium-couple', name: 'The Premium Couple', variant: 'Duo-deal · 2 kits', price: 5990, was: 7490, img: 'assets/img/fotos/IMG_8825-klein.webp' },
    { id: 'her-premium-duo', kit: 'her-premium-duo', name: 'Her Premium Duo', variant: 'Duo-deal · 2 kits', price: 6495, was: 7990, img: 'assets/img/fotos/IMG_7637-klein.webp' }
  ];

  const render = () => {
    const count = cart.reduce((n, i) => n + i.qty, 0);
    const total = cart.reduce((n, i) => n + i.qty * i.price, 0);
    $$('.bag__n').forEach(b => { b.textContent = count; b.classList.toggle('empty', !count); });
    if (!drawer) return;
    $('#cartCount').textContent = count ? '(' + count + ')' : '';
    const left = FREE_SHIP - total;
    $('#shipMsg').innerHTML = !total ? 'Gratis verzending vanaf €50'
      : left > 0 ? 'Nog <b>' + euro(left) + '</b> tot gratis verzending' : '<b>Je verzending is gratis</b>';
    $('#shipBar').style.setProperty('--w', Math.min(1, total / FREE_SHIP));
    $('.ship').classList.toggle('ship--free', total >= FREE_SHIP);
    $('#cartItems').innerHTML = cart.length ? cart.map((i, idx) => `
      <li class="ci">
        <a class="ci__img" href="${i.kit ? 'product.html?kit=' + i.kit : 'index.html#aanbod'}"><img src="${KIT_IMG[i.kit] || i.img}" alt=""></a>
        <div class="ci__info">
          <p class="ci__name">${i.name}</p>
          ${i.variant ? `<p class="ci__var">${i.variant}</p>` : ''}
          <div class="ci__row">
            <div class="qty" role="group" aria-label="Aantal">
              <button data-q="-1" data-i="${idx}" aria-label="Eén minder">−</button>
              <span>${i.qty}</span>
              <button data-q="1" data-i="${idx}" aria-label="Eén meer">+</button>
            </div>
            <b>${i.was ? `<s>${euro(i.qty * i.was)}</s>` : ''}${euro(i.qty * i.price)}</b>
          </div>
        </div>
        <button class="ci__rm" data-rm="${idx}" aria-label="Verwijder ${i.name}">×</button>
      </li>`).join('')
      : '<li class="cart__empty"><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M10 16h28l-2 24H12l-2-24Z"/><path d="M17 16v-3a7 7 0 0 1 14 0v3"/></svg><b>Je winkelmand is nog leeg</b><p>Kies een kit of een duo en vertrek zonder gedoe.</p><a href="index.html#aanbod" class="btn btn--dark">Bekijk het assortiment</a></li>';
    /* verzending: €5 onder €50, gratis vanaf €50 */
    const shipCost = cart.length && total < FREE_SHIP ? SHIP_COST : 0;
    const L2 = (window.TE_LANG || document.documentElement.lang || 'nl').slice(0, 2);
    $('#cartTotal').textContent = euro(total + shipCost);
    if ($('#cartSub')) $('#cartSub').textContent = euro(total);
    if ($('#cartShip')) $('#cartShip').innerHTML = !shipCost ? `<b class="free">${L2 === 'fr' ? 'Gratuite' : L2 === 'en' ? 'Free' : 'Gratis'}</b>`
      : `${euro(shipCost)} · <small>${L2 === 'fr' ? `encore ${euro(FREE_SHIP - total)} pour la livraison gratuite` : L2 === 'en' ? `${euro(FREE_SHIP - total)} more for free shipping` : `nog ${euro(FREE_SHIP - total)} tot gratis verzending`}</small>`;
    $('#cartFoot').hidden = !cart.length;
    const up = DEALS.find(d => !d.off && !cart.some(i => i.id === d.id || i.kit === d.kit));
    const upEl = $('#cartUpsell');
    upEl.hidden = !cart.length || !up;
    if (up) upEl.innerHTML = `<img src="${up.img}" alt=""><div><small>Samen op reis?</small><b>${up.name}</b><span>${euro(up.price)} <s>${euro(up.was)}</s></span></div><button class="btn btn--line" data-upsell="${up.id}">+ Voeg toe</button>`;
  };

  const add = item => {
    const hit = cart.find(i => i.id === item.id && i.variant === item.variant);
    hit ? hit.qty += item.qty || 1 : cart.push({ ...item, qty: item.qty || 1 });
    save(); render();
    $$('.bag__n').forEach(b => { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); });
    drawer ? open(drawer) : null;
  };

  /* afrekenen: de winkelmand wordt een Shopify-cart en de klant gaat naar de echte Shopify-checkout */
  const CART_ID = 'te_shopify_cart';
  let busy = false;
  const checkout = async replace => {
    if (busy || !cart.length) return false;
    busy = true;
    const lines = {};
    cart.forEach(i => { const l = lineOf(i); if (KITS[l.kit]) lines[l.kit] = (lines[l.kit] || 0) + l.qty; });
    const lang = (window.TE_LANG || document.documentElement.lang || 'nl').slice(0, 2);
    let url, promo = null;
    try { promo = localStorage.getItem('te_code'); } catch (e) {}
    try {
      await loadLive(true);
      const d = await gql(`mutation ($input: CartInput!) { cartCreate(input: $input) { cart { id checkoutUrl } userErrors { message } } }`,
        { input: Object.assign({ lines: Object.keys(lines).filter(k => live[k].id).map(k => ({ merchandiseId: live[k].id, quantity: lines[k] })) }, promo ? { discountCodes: [promo] } : {}) });
      const c = d.cartCreate.cart;
      if (!c) throw new Error((d.cartCreate.userErrors[0] || {}).message || 'cartCreate');
      try { localStorage.setItem(CART_ID, c.id); } catch (e) {}
      url = c.checkoutUrl + (c.checkoutUrl.includes('?') ? '&' : '?') + 'locale=' + lang;
    } catch (e) {
      /* noodweg zonder API: rechtstreekse checkout-link van Shopify */
      url = `https://${SHOP.domain}/cart/` + Object.keys(lines).map(k => KITS[k].v + ':' + lines[k]).join(',') + '?locale=' + lang;
    }
    replace ? location.replace(url) : location.href = url;
    return true;
  };
  /* is de Shopify-cart weg, dan is de bestelling geplaatst: winkelmand leegmaken */
  const settle = () => {
    let id; try { id = localStorage.getItem(CART_ID); } catch (e) {}
    if (!id) return;
    gql(`query ($id: ID!) { cart(id: $id) { id } }`, { id }).then(d => {
      if (d.cart) return;
      try { localStorage.removeItem(CART_ID); } catch (e) {}
      cart = []; save(); render();
      document.dispatchEvent(new CustomEvent('te:ordered'));
    }).catch(() => {});
  };

  /* live prijzen en voorraad uit Shopify op de pagina zetten */
  const short = c => '€' + (c % 100 ? (c / 100).toFixed(2).replace('.', ',') : c / 100);
  const applyLive = () => {
    if (!live) return;
    DEALS.forEach(d => { const L = live[d.kit]; if (L && L.price) { d.price = L.price; d.was = L.was; d.off = !L.ok; } });
    $$('[data-add]').forEach(b => {
      const kit = b.dataset.add.replace(/-1$/, ''), L = live[kit]; if (!L) return;
      if (L.price) b.dataset.price = L.price;
      b.disabled = !L.ok; b.classList.toggle('is-out', !L.ok);
      const t = b.querySelector('.btn__t');
      if (t && !L.ok) t.textContent = 'Uitverkocht';
      if (!L.ok) b.setAttribute('aria-label', 'Uitverkocht');
      const card = b.closest('article'); if (!card || !L.price) return;
      if (card.dataset.price) card.dataset.price = L.price;
      const pr = $('.pc__price, .shopc__price', card);
      if (pr) {
        const bEl = $('b', pr); let sEl = $('s', pr);
        if (bEl) bEl.textContent = euro(L.price);
        if (L.was) { if (!sEl && bEl) { sEl = document.createElement('s'); bEl.after(sEl); } if (sEl) sEl.textContent = euro(L.was); }
        else if (sEl) sEl.remove();
      }
      const sv = $('.pc__save', card), sv2 = $('.shopc__save', card);
      if (sv) { sv.hidden = !L.was; if (L.was) sv.textContent = 'Bespaar ' + short(L.was - L.price); }
      if (sv2) { sv2.hidden = !L.was; if (L.was) sv2.textContent = '−' + short(L.was - L.price); }
    });
    $$('[data-kit-price]').forEach(el => { const L = live[el.dataset.kitPrice]; if (L && L.price) el.textContent = euro(L.price); });
    /* "Vanaf €..": de laagste prijs van de losse kits of van de duo's die te koop zijn */
    $$('[data-from-price]').forEach(el => {
      const duo = el.dataset.fromPrice === 'duo';
      const ps = Object.keys(KITS).filter(k => /couple|duo/.test(k) === duo && live[k].ok && live[k].price).map(k => live[k].price);
      if (ps.length) el.textContent = el.textContent.replace(/€\s?\d+(?:[.,]\d\d)?/, euro(Math.min(...ps)));
    });
    let changed = false;
    cart.forEach(i => { const p = priceOf(i); if (p && (i.price !== p.price || (i.was || 0) !== p.was)) { i.price = p.price; i.was = p.was; changed = true; } });
    if (changed) save();
    render();
    document.dispatchEvent(new CustomEvent('te:live', { detail: live }));
  };
  window.TE = { add, euro, open, close, checkout, get live() { return live; }, get cart() { return cart; } };
  loadLive().then(applyLive).catch(() => {});
  settle();

  if (drawer) {
    drawer.addEventListener('click', e => {
      const q = e.target.closest('[data-q]'), rm = e.target.closest('[data-rm]');
      if (q) { const it = cart[+q.dataset.i]; it.qty += +q.dataset.q; if (it.qty < 1) cart.splice(+q.dataset.i, 1); }
      if (rm) cart.splice(+rm.dataset.rm, 1);
      if (q || rm) { save(); render(); }
    });
    $('#cartUpsell').addEventListener('click', e => {
      const b = e.target.closest('[data-upsell]'); if (!b) return;
      const d = DEALS.find(x => x.id === b.dataset.upsell); if (d) add({ ...d, qty: 1 });
    });
  }
  const go = $('#checkout');
  if (go && drawer) go.addEventListener('click', e => {
    if (!cart.length) return;
    e.preventDefault();
    go.classList.add('is-busy'); go.setAttribute('aria-busy', 'true');
    const last = [...go.childNodes].reverse().find(n => n.nodeType === 3 && n.textContent.trim());
    if (last) last.textContent = 'Doorsturen naar afrekenen…';
    checkout();
  });
  /* terug uit de checkout (pagina uit het geheugen): opnieuw laden zodat knop en mand kloppen */
  addEventListener('pageshow', e => { if (e.persisted) location.reload(); });
  $$('.js-cart').forEach(b => b.addEventListener('click', e => { e.preventDefault(); open(drawer); }));
  $$('[data-add]').forEach(b => b.addEventListener('click', () => {
    const d = DEALS.find(x => x.id === b.dataset.add);
    add({ id: b.dataset.add, kit: b.dataset.add.replace(/-1$/, ''), name: b.dataset.name, variant: b.dataset.variant || '',
      price: +b.dataset.price, was: (d || { was: 0 }).was, img: b.dataset.img });
    const t = b.querySelector('.btn__t');
    if (t) {
      const txt = t.textContent;
      b.classList.add('is-added'); t.textContent = /^(en|fr)$/.test(document.documentElement.lang) ? 'Added ✓' : 'Toegevoegd ✓';
      clearTimeout(b._t); b._t = setTimeout(() => { b.classList.remove('is-added'); t.textContent = txt; }, 1800);
    }
  }));
  render();

  /* ---------- rails with arrow buttons ---------- */
  $$('[data-rail]').forEach(rail => {
    const id = rail.id, gap = 12;
    const step = () => (rail.firstElementChild.offsetWidth + gap);
    $$(`[data-rail-prev="${id}"]`).forEach(b => b.onclick = () => rail.scrollBy({ left: -step(), behavior: 'smooth' }));
    $$(`[data-rail-next="${id}"]`).forEach(b => b.onclick = () => rail.scrollBy({ left: step(), behavior: 'smooth' }));
    const dots = $(`[data-dots="${id}"]`);
    if (dots) {
      const n = rail.children.length;
      dots.innerHTML = Array.from({ length: n }, (_, i) => `<button aria-label="Ga naar ${i + 1}" data-i="${i}"></button>`).join('');
      dots.onclick = e => { const b = e.target.closest('button'); if (b) rail.scrollTo({ left: +b.dataset.i * rail.clientWidth, behavior: 'smooth' }); };
      const sync = () => {
        const i = Math.round(rail.scrollLeft / Math.max(1, (rail.scrollWidth - rail.clientWidth)) * (n - 1));
        $$('button', dots).forEach((d, k) => d.classList.toggle('on', k === i));
      };
      rail.addEventListener('scroll', sync, { passive: true }); sync();
    }
  });

  /* ---------- video modal ---------- */
  const modal = $('#modal');
  function closeModal() { modal && modal.classList.remove('open'); }
  if (modal) {
    $$('[data-video]').forEach(c => c.onclick = () => { modal.classList.add('open'); $('#modalClose').focus(); });
    $('#modalClose').onclick = closeModal;
    modal.onclick = e => { if (e.target === modal) closeModal(); };
  }

  /* ---------- sticky buy bar ---------- */
  const buybar = $('#buybar');
  if (buybar) {
    const after = $('[data-buybar-after]'), hides = $$('[data-buybar-hide]');
    const vis = new Map();
    const upd = () => {
      const pastStart = after && vis.get(after) === false && after.getBoundingClientRect().top < 0;
      const hidden = hides.some(h => vis.get(h));
      buybar.classList.toggle('show', !!pastStart && !hidden);
    };
    const bo = new IntersectionObserver(es => { es.forEach(e => vis.set(e.target, e.isIntersecting)); upd(); });
    after && bo.observe(after); hides.forEach(h => bo.observe(h));
    addEventListener('scroll', upd, { passive: true });
  }

  /* ---------- newsletter ---------- */
  /* Een inschrijving wordt een Shopify-klant met marketingtoestemming (Klanten > E-mailabonnees).
     Meta krijgt een Lead-event. Staat het adres er al in, dan telt dat ook als gelukt. */
  /* auto: false = de pop-up opent niet vanzelf (alleen met ?pop=1). De code moet in Shopify bestaan (Kortingen). */
  const POP = { code: 'WELKOM10', pct: 10, key: 'te_pop_v1', img: 'assets/img/fotos/IMG_7642', auto: true };
  const isMail = v => /^\S+@\S+\.\S+$/.test(v);
  const track = (ev, data, custom) => { try { window.fbq && window.fbq(custom ? 'trackCustom' : 'track', ev, data || {}); } catch (e) {} };
  const SUB_API = window.TE_API;
  const toShopify = async email => {
    const pw = Array.from(crypto.getRandomValues(new Uint8Array(18)), b => b.toString(36)).join('');
    const d = await gql(`mutation ($i: CustomerCreateInput!) { customerCreate(input: $i) { customer { id } customerUserErrors { code } } }`,
      { i: { email, password: pw, acceptsMarketing: true } });
    const er = d.customerCreate.customerUserErrors[0];
    if (er && er.code !== 'TAKEN' && er.code !== 'CUSTOMER_DISABLED') throw new Error(er.code);
  };
  const toResend = async (email, source) => {
    if (!SUB_API) throw new Error('geen api');
    const lang = (window.TE_LANG || document.documentElement.lang || 'nl').slice(0, 2);
    const r = await fetch(SUB_API + '/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, source, lang }) });
    if (!r.ok) throw new Error('api ' + r.status);
  };
  /* gelukt zodra het adres op minstens één plek bewaard is */
  const subscribe = async (email, source) => {
    const res = await Promise.allSettled([toShopify(email), toResend(email, source)]);
    if (res.every(r => r.status === 'rejected')) throw res[0].reason;
    track('Lead', { content_name: source });
  };
  const sub = $('#subForm');
  sub && sub.addEventListener('submit', async e => {
    e.preventDefault();
    const v = $('#email').value.trim(), msg = $('#subMsg');
    if (!isMail(v)) { msg.textContent = 'Vul een geldig e-mailadres in, bijvoorbeeld naam@email.be.'; return; }
    try { await subscribe(v, 'footer'); msg.textContent = 'Bedankt, je bent ingeschreven.'; sub.reset(); }
    catch (err) { msg.textContent = 'Dat lukte even niet. Probeer het zo opnieuw.'; }
  });

  /* ---------- cookiekeuze: de Meta Pixel laadt pas na "Akkoord" ---------- */
  const ccShow = () => {
    if ($('#cc')) return;
    const cc = document.createElement('div');
    cc.className = 'cc'; cc.id = 'cc'; cc.setAttribute('role', 'region'); cc.setAttribute('aria-label', 'Cookies');
    cc.innerHTML = `<b>Cookies</b><p><span>We meten met cookies hoe onze advertenties werken. Dat doen we alleen als jij dat goed vindt.</span> <a href="cookies.html">Cookiebeleid</a></p>
      <div class="cc__btns"><button type="button" data-cc="no">Alleen noodzakelijk</button><button type="button" data-cc="yes">Akkoord</button></div>`;
    document.body.appendChild(cc);
    document.documentElement.classList.add('cc-open');
    requestAnimationFrame(() => cc.classList.add('open'));
    cc.addEventListener('click', e => {
      const b = e.target.closest('[data-cc]'); if (!b) return;
      try { localStorage.setItem('te_consent', b.dataset.cc); } catch (x) {}
      if (b.dataset.cc === 'yes' && window.tePixel) window.tePixel();
      cc.remove(); document.documentElement.classList.remove('cc-open');
    });
  };
  let ccSet = null; try { ccSet = localStorage.getItem('te_consent'); } catch (e) {}
  if (!ccSet && !/fotos\.html/.test(location.pathname)) ccShow();
  document.addEventListener('click', e => { if (e.target.closest('[data-cc-open]')) { e.preventDefault(); ccShow(); } });

  /* ---------- kras-pop-up: kras de kaart, laat je e-mailadres achter, krijg je code ---------- */
  const popGet = () => { try { return JSON.parse(localStorage.getItem(POP.key)) || {}; } catch (e) { return {}; } };
  const popSet = o => { try { localStorage.setItem(POP.key, JSON.stringify(Object.assign(popGet(), o))); } catch (e) {} };
  const L3 = (nl, en, fr) => ({ en, fr }[(window.TE_LANG || document.documentElement.lang || 'nl').slice(0, 2)] || nl);
  let pop = null, popFocus = null, popPaint = null;
  const popClose = () => {
    if (!pop || pop.hidden) return;
    pop.classList.remove('open');
    setTimeout(() => { pop.hidden = true; }, 300);
    document.documentElement.classList.remove('locked');
    window.__lenis && window.__lenis.start();
    popFocus && popFocus.focus && popFocus.focus();
  };
  const popBuild = () => {
    pop = document.createElement('div');
    pop.className = 'pop'; pop.id = 'pop'; pop.hidden = true;
    pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-modal', 'true'); pop.setAttribute('aria-labelledby', 'popT');
    pop.innerHTML = `
      <div class="pop__box">
        <button type="button" class="pop__x" aria-label="Sluiten"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
        <div class="pop__main">
          <p class="pop__eye">Welkomstcadeau</p>
          <h2 id="popT">Kras en ontdek je korting</h2>
          <p class="pop__sub" id="popSub">Veeg met je vinger of muis over de kaart.</p>
          <div class="pop__card">
            <div class="pop__prize"><small>Je korting</small><b>${POP.pct}%</b><span>op je bestelling</span></div>
            <canvas aria-hidden="true"></canvas>
          </div>
          <div class="pop__act">
            <button type="button" class="pop__hint" id="popHint">Kras de kaart</button>
            <form class="pop__form" id="popForm" novalidate hidden>
              <label for="popMail" class="sr">E-mailadres</label>
              <input id="popMail" type="email" placeholder="E-mailadres" autocomplete="email" inputmode="email">
              <button type="submit">Toon mijn code</button>
              <p class="pop__msg" id="popMsg" aria-live="polite"></p>
              <p class="pop__fine">Je schrijft je in voor onze nieuwsbrief. Uitschrijven kan altijd.</p>
            </form>
            <div class="pop__done" id="popDone" hidden>
              <p class="pop__code"><b>${POP.code}</b><button type="button" id="popCopy">Kopieer</button></p>
              <p class="pop__fine">We vullen de code automatisch in bij het afrekenen.</p>
              <a class="pop__go" href="shop.html">Shop nu</a>
            </div>
          </div>
        </div>
        <div class="pop__photo"><img src="${POP.img}-m.webp" srcset="${POP.img}-m.webp 720w, ${POP.img}.webp 1200w" sizes="470px" alt="" loading="lazy"></div>
      </div>`;
    document.body.appendChild(pop);
    const card = $('.pop__card', pop), cv = $('canvas', pop), ctx = cv.getContext('2d');
    const hint = $('#popHint'), form = $('#popForm'), done = $('#popDone'), title = $('#popT'), subT = $('#popSub');
    let won = false, last = null, moves = 0;
    /* de kraslaag: goudfolie met het merk erop */
    popPaint = () => {
      if (won) return;
      const r = card.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2);
      if (!r.width) return;
      cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0);
      const g = ctx.createLinearGradient(0, 0, r.width, r.height);
      g.addColorStop(0, '#EBD3A0'); g.addColorStop(.5, '#D9B36A'); g.addColorStop(1, '#B58C45');
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = g; ctx.fillRect(0, 0, r.width, r.height);
      ctx.globalAlpha = .14; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1;
      for (let x = -r.height; x < r.width; x += 9) { ctx.beginPath(); ctx.moveTo(x, r.height); ctx.lineTo(x + r.height, 0); ctx.stroke(); }
      ctx.globalAlpha = 1; ctx.fillStyle = '#111'; ctx.textAlign = 'center';
      ctx.font = `400 ${Math.min(42, r.width / 7.6)}px "Bebas Neue", sans-serif`;
      ctx.fillText('TRAVELESSENTIALS', r.width / 2, r.height / 2 + 4);
      ctx.font = '700 11px Figtree, sans-serif';
      try { ctx.letterSpacing = '3px'; } catch (e) {}
      ctx.fillText(L3('KRAS HIER', 'SCRATCH HERE', 'GRATTEZ ICI'), r.width / 2, r.height / 2 + 30);
      try { ctx.letterSpacing = '0px'; } catch (e) {}
    };
    const reveal = () => {
      if (won) return; won = true;
      cv.classList.add('is-gone'); pop.classList.add('is-won');
      title.textContent = `Je hebt ${POP.pct}% korting`;
      subT.textContent = 'Vul je e-mailadres in en je ziet je code meteen.';
      hint.hidden = true; form.hidden = false;
      track('ScratchReveal', {}, true);
      setTimeout(() => $('#popMail').focus({ preventScroll: true }), 350);
    };
    const check = () => {
      const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
      let c = 0, n = 0;
      for (let i = 3; i < data.length; i += 68) { n++; if (!data[i]) c++; }
      if (c / n > .4) reveal();
    };
    const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const line = (a, b) => {
      ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = 40; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    };
    cv.addEventListener('pointerdown', e => { if (won) return; try { cv.setPointerCapture(e.pointerId); } catch (x) {} last = pt(e); line(last, [last[0] + .1, last[1]]); });
    cv.addEventListener('pointermove', e => { if (!last || won) return; const q = pt(e); line(last, q); last = q; if (++moves % 6 === 0) check(); });
    const end = () => { if (last) { last = null; if (!won) check(); } };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    hint.addEventListener('click', reveal);
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const v = $('#popMail').value.trim(), msg = $('#popMsg'), btn = $('button', form);
      if (!isMail(v)) { msg.textContent = 'Vul een geldig e-mailadres in, bijvoorbeeld naam@email.be.'; return; }
      msg.textContent = ''; btn.disabled = true; btn.textContent = 'Even geduld…';
      try {
        await subscribe(v, 'kras-pop-up');
        popSet({ done: 1 });
        try { localStorage.setItem('te_code', POP.code); } catch (x) {}
        form.hidden = true; done.hidden = false;
        title.textContent = 'Je code staat klaar';
        subT.textContent = `${POP.pct}% korting op je bestelling.`;
        setTimeout(() => $('#popCopy').focus({ preventScroll: true }), 50);
      } catch (err) { msg.textContent = 'Dat lukte even niet. Probeer het zo opnieuw.'; }
      btn.disabled = false; btn.textContent = 'Toon mijn code';
    });
    $('#popCopy').addEventListener('click', async e => {
      try { await navigator.clipboard.writeText(POP.code); e.currentTarget.textContent = 'Gekopieerd ✓'; } catch (x) {}
    });
    $('.pop__x', pop).addEventListener('click', popClose);
    pop.addEventListener('click', e => { if (e.target === pop) popClose(); });
    pop.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.stopPropagation(); popClose(); return; }
      if (e.key !== 'Tab') return;
      const f = $$('button, input, a[href]', pop).filter(el => el.offsetParent !== null && !el.disabled);
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    });
    addEventListener('resize', () => { if (!pop.hidden) popPaint(); });
  };
  const popOpen = () => {
    if (!pop) popBuild();
    if (!pop.hidden) return;
    popFocus = document.activeElement;
    pop.hidden = false;
    document.documentElement.classList.add('locked');
    window.__lenis && window.__lenis.stop();
    requestAnimationFrame(() => { pop.classList.add('open'); popPaint(); });
    document.fonts && document.fonts.load('42px "Bebas Neue"').then(popPaint).catch(() => {});
    popSet({ seen: Date.now() });
    track('ScratchPopupView', {}, true);
    setTimeout(() => $('.pop__x', pop).focus({ preventScroll: true }), 80);
  };
  /* één keer per bezoeker: na 9 seconden of na een derde van de pagina; na wegklikken een week rust */
  if (!/(checkout|account|fotos)\.html/.test(location.pathname)) {
    const st = popGet(), busyUi = () => /\b(locked|srch-open|cc-open)\b/.test(document.documentElement.className);
    if (/[?&]pop=1\b/.test(location.search)) setTimeout(popOpen, 400);
    else if (POP.auto && !st.done && (!st.seen || Date.now() - st.seen > 7 * 864e5)) {
      let fired = false;
      const onS = () => { if (scrollY > (document.documentElement.scrollHeight - innerHeight) * .33) fire(); };
      const fire = () => {
        if (fired) return;
        if (busyUi()) { setTimeout(fire, 4000); return; }
        fired = true; removeEventListener('scroll', onS); popOpen();
      };
      setTimeout(fire, 9000);
      addEventListener('scroll', onS, { passive: true });
    }
  }

  /* ---------- motion ---------- */
  requestAnimationFrame(() => document.body.classList.add('is-loaded'));
  $$('[data-stagger]').forEach(g => {
    $$(':scope > [data-reveal]', g).forEach((el, i) => {
      if (!el.style.getPropertyValue('--d')) el.style.setProperty('--d', (i * 0.09 + (+g.dataset.stagger || 0)) + 's');
    });
  });
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    (e.target._clip || e.target).classList.add('is-in'); io.unobserve(e.target);
  }), { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
  $$('[data-reveal]').forEach(el => io.observe(el));
  // a clipped element has no visible area, so watch a stand-in on its parent
  $$('[data-clip]').forEach(el => {
    const w = document.createElement('div'); w.style.cssText = 'position:absolute;inset:0;pointer-events:none';
    const host = el.parentElement; if (getComputedStyle(host).position === 'static') host.style.position = 'relative';
    w._clip = el; host.appendChild(w); io.observe(w);
  });

  let lenis = null;
  // smooth wheel scrolling on desktop only; phones keep native touch scrolling
  if (!reduce && window.Lenis && matchMedia('(pointer: fine)').matches) {
    lenis = new Lenis({ duration: 1.15, easing: t => Math.min(1, 1.001 - Math.pow(2, -10 * t)), smoothWheel: true });
    window.__lenis = lenis;
    const raf = t => { lenis.raf(t); requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
  }
  $$('a[href^="#"]').forEach(a => a.addEventListener('click', e => {
    const id = a.getAttribute('href');
    if (id.length < 2 || !$(id)) return;
    e.preventDefault();
    lenis ? lenis.scrollTo(id, { offset: -70 }) : $(id).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' });
  }));

  const prog = $('.progress');
  const par = $$('[data-parallax]');
  const tl = $('#timeline');
  const tsteps = tl ? $$('.tstep', tl) : [];
  let ticking = false;
  const onScroll = () => {
    ticking = false;
    const h = document.documentElement.scrollHeight - innerHeight;
    prog && prog.style.setProperty('--sp', h > 0 ? scrollY / h : 0);
    $('.nav') && $('.nav').classList.toggle('scrolled', scrollY > 10);
    if (reduce) { tl && tl.style.setProperty('--p', 1); tsteps.forEach(s => s.classList.add('is-active')); return; }
    par.forEach(img => {
      const r = img.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const c = (r.top + r.height / 2 - innerHeight / 2) / innerHeight;
      img.style.translate = '0 ' + (c * -100 * parseFloat(img.dataset.parallax) - 6) + '%';
    });
    if (tl) {
      const r = tl.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (innerHeight * 0.75 - r.top) / (r.height * 0.9)));
      tl.style.setProperty('--p', p);
      tsteps.forEach((s, i) => s.classList.toggle('is-active', p >= i / (tsteps.length - 1) - 0.02));
    }
  };
  const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } };
  lenis ? lenis.on('scroll', req) : addEventListener('scroll', req, { passive: true });
  addEventListener('resize', req); onScroll();
})();

/* ---------- Trustpilot ----------
   De Business Unit ID vul je in bovenaan assets/reviews.js (window.TE_TRUSTPILOT).
   Leeg = de site toont de eigen reviewlijst en een knop naar Trustpilot.
   De template-ID's kan je vervangen door de TrustBox die je in Trustpilot kiest. */
(() => {
  const C = window.TE_TRUSTPILOT || {};
  const TP = { id: C.id || '', domain: C.domain || 'travelessentials.shop', micro: '5419b6ffb0d04a076446a9af', list: '53aa8912dec7e10d38f59f36' };
  if (!TP.id) return;
  const L = document.documentElement.lang, en = /^(en|fr)$/.test(L);
  document.querySelectorAll('[data-tp]').forEach(el => {
    const t = el.dataset.tp, w = document.createElement('div');
    w.className = 'trustpilot-widget';
    Object.assign(w.dataset, { locale: L === 'fr' ? 'fr-BE' : en ? 'en-GB' : 'nl-NL', templateId: TP[t], businessunitId: TP.id, styleHeight: t === 'micro' ? '24px' : '240px', styleWidth: '100%', theme: 'light' });
    w.innerHTML = `<a href="https://nl.trustpilot.com/review/${TP.domain}" target="_blank" rel="noopener">Trustpilot</a>`;
    if (el.tagName === 'A') {   // geen widget binnen een link: vervang het badge-linkje door een blok met dezelfde opmaak
      const box = document.createElement('div');
      box.className = el.className + ' tp-live'; box.style.cssText = el.getAttribute('style') || '';
      box.append(w); el.replaceWith(box);
    } else { el.replaceChildren(w); el.classList.add('tp-live'); }
  });
  const s = document.createElement('script');
  s.src = 'https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js'; s.async = true;
  document.head.appendChild(s);
})();

/* fotokiezer */


/* stappen met een balk die vult tijdens het scrollen (homepage + retour) */
(() => {
  document.querySelectorAll('[data-progress]').forEach(flow => {
    const steps = [...flow.querySelectorAll(':scope > ol > li')];
    const bar = flow.querySelector('.how__bar'); if (!bar || !steps.length) return;
    const n = steps.length;
    flow.style.setProperty('--n', n);
    const dots = steps.map((_, i) => { const d = document.createElement('i'); d.textContent = i + 1; d.style.setProperty('--x', ((i + .5) / n * 100) + '%'); bar.appendChild(d); return d; });
    flow.classList.add('js');
    const vertical = () => matchMedia('(max-width:960px)').matches;
    const offIn = el => { let y = 0; while (el && el !== flow) { y += el.offsetTop; el = el.offsetParent; if (el && !flow.contains(el) && el !== flow) { return null; } } return y; };
    if (getComputedStyle(flow).position === 'static') flow.style.position = 'relative';
    const place = () => {
      dots.forEach((d, i) => {
        if (!vertical()) return d.style.removeProperty('--y');
        const m = steps[i].querySelector('.how__icon, .steps__n') || steps[i], y = offIn(m);
        if (y != null) d.style.setProperty('--y', (y + m.offsetHeight / 2 - 17) + 'px');
      });
    };
    const tick = () => {
      const r = flow.getBoundingClientRect(), vh = innerHeight;
      const p = Math.min(1, Math.max(0, (vh * 0.8 - r.top) / (r.height + vh * 0.15)));
      flow.style.setProperty('--p', p.toFixed(3));
      const H = r.height - 34;
      steps.forEach((s, i) => {
        const f = vertical() ? Math.max(0.02, (parseFloat(dots[i].style.getPropertyValue('--y')) || 0) / H) : (n > 1 ? Math.max(0.02, i / (n - 1) - 0.02) : 0.02);
        const on = p >= f; s.classList.toggle('on', on); dots[i].classList.toggle('on', on);
      });
    };
    let raf = 0; const on = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; tick(); }); };
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', () => { place(); on(); });
    place(); tick();
  });
})();

/* ---------- Zoeken: overlay met gericht zoeken, filters en afbeeldingen ---------- */
(() => {
  const F = 'assets/img/fotos/';
  /* prijs in de zoekresultaten: live uit Shopify zodra die geladen is */
  const livePrice = i => { const k = (i[4].match(/kit=([\w-]+)/) || [])[1], L = window.TE && window.TE.live && window.TE.live[k]; return L && L.price ? window.TE.euro(L.price) : i[3]; };
  /* [type, titel, subtitel, prijs, link, afbeelding, zoekwoorden (merken, producten, synoniemen)] */
  const IDX = [
    ['kit', 'Her Essentials', 'Losse kit voor haar', '€29,95', 'product.html?kit=her', F + 'IMG_8708-klein.webp', 'her haar vrouw dames essentials body wash douchegel shampoo conditioner make-up remover micellair tandenborstel tandpasta deodorant deo scheermes palmolive schauma today garnier colgate'],
    ['kit', 'His Essentials', 'Losse kit voor hem', '€24,95', 'product.html?kit=him', F + 'IMG_7633-klein.webp', 'his hem man mannen heren essentials 3in1 3-in-1 shampoo body wash douchegel scheergel scheren gillette schauma goedkoopste'],
    ['kit', 'Her Premium', 'Uitgebreide kit voor haar', '€39,95', 'product.html?kit=her-premium', F + 'IMG_8805-klein.webp', 'her premium haar vrouw dames ogx marula bonding plex shampoo conditioner body wash douchegel body lotion marvita palmolive make-up remover garnier micellair'],
    ['kit', 'His Premium', 'Uitgebreide kit voor hem', '€34,95', 'product.html?kit=his-premium', F + 'IMG_8815-klein.webp', 'his premium hem man mannen heren schauma men shampoo axe douchegel body wash scheergel scheren gillette'],
    ['duo', 'The Travel Couple', 'Her + His Essentials', '€51,90', 'product.html?kit=travel-couple', F + 'IMG_7643-klein.webp', 'duo koppel couple samen partner her his essentials cadeau'],
    ['duo', 'The Premium Couple', 'Her + His Premium · Duo-deal', '€59,90', 'product.html?kit=premium-couple', F + 'IMG_8825-klein.webp', 'duo koppel couple samen partner premium deal aanbieding korting promo cadeau'],
    ['duo', 'His Essentials Duo', '2× His Essentials', '€45,90', 'product.html?kit=his-duo', F + 'IMG_7657-klein.webp', 'duo vrienden mannen his essentials 2x twee'],
    ['duo', 'Her Premium Duo', '2× Her Premium · Duo-deal', '€64,95', 'product.html?kit=her-premium-duo', F + 'IMG_7637-klein.webp', 'duo vriendinnen moeder dochter her premium deal aanbieding korting promo 2x twee'],
    ['info', 'Veelgestelde vragen', 'Antwoord op je vragen', '', 'faq.html', '?', 'faq vragen hulp vloeistoffen 100 ml handbagage houdbaarheid ingredienten allergie'],
    ['info', 'Verzending & track and trace', 'Levering in de Benelux · €5, gratis vanaf €50', '', 'verzending.html', 'truck', 'verzending verzenden levering leveren bezorging track trace volgen bpost postnl dhl pakket gratis wanneer'],
    ['info', 'Retourneren', '14 dagen bedenktijd', '', 'retour.html', 'return', 'retour retourneren terugsturen herroeping ruilen geld terug terugbetaling'],
    ['info', 'Zakelijk (B2B)', 'Offerte voor bedrijven', '', 'b2b.html', 'mail', 'b2b zakelijk bedrijf bedrijven groothandel offerte hotel reisbureau relatiegeschenk event groot aantal'],
    ['info', 'Contact', 'contact@travelessentials.shop', '', 'contact.html', 'mail', 'contact mail email vraag hulp klantenservice bereiken'],
    ['info', 'Over ons', 'Wajdi & Fauve', '', 'over-ons.html', 'heart', 'over ons wajdi fauve verhaal wie'],
    ['info', 'Mijn account', 'Bestellingen en gegevens', '', 'account.html', 'user', 'account inloggen aanmelden registreren bestellingen profiel'],
    ['blog', 'Vloeistoffen in je handbagage: de regels', 'Reisblog', '', 'blog-handbagage-vloeistoffen.html', 'book', 'vloeistoffen regels 100 ml liter zakje security luchthaven'],
    ['blog', 'Paklijst toilettas', 'Reisblog', '', 'blog-paklijst-toilettas.html', F + 'IMG_7678-klein.webp', 'paklijst checklist lijst toilettas wat meenemen'],
    ['blog', 'Sneller door de security', 'Reisblog', '', 'blog-sneller-door-security.html', 'book', 'security controle luchthaven tips sneller'],
    ['blog', 'Reizen met alleen handbagage', 'Reisblog', '', 'blog-reizen-met-alleen-handbagage.html', 'book', 'handbagage inpakken licht reizen'],
    ['blog', 'Citytrip inpakken', 'Reisblog', '', 'blog-citytrip-inpakken.html', F + 'IMG_7633-klein.webp', 'citytrip weekend stedentrip inpakken'],
    ['blog', 'Huidverzorging tijdens het vliegen', 'Reisblog', '', 'blog-huidverzorging-tijdens-het-vliegen.html', F + 'IMG_7642-klein.webp', 'huid verzorging vliegen droog creme lotion'],
    ['blog', 'Samen op reis inpakken', 'Reisblog', '', 'blog-samen-op-reis-inpakken.html', F + 'IMG_7643-klein.webp', 'samen koppel vrienden moeder dochter inpakken'],
    ['blog', 'Winterzon: je toilettas inpakken', 'Reisblog', '', 'blog-winterzon-toilettas-inpakken.html', F + 'IMG_7661-klein.webp', 'winterzon zon vakantie zonnecreme winter'],
    ['blog', 'Alle blogartikelen', 'Reisblog', '', 'blog.html', 'book', 'blog tips artikelen reisblog']
  ];
  /* een duo bevat alles uit zijn kits: neem hun zoekwoorden over */
  const DUO = { 'travel-couple': ['her', 'him'], 'premium-couple': ['her-premium', 'his-premium'], 'his-duo': ['him'], 'her-premium-duo': ['her-premium'] };
  const byKey = k => IDX.find(i => i[4] === 'product.html?kit=' + k);
  Object.entries(DUO).forEach(([d, ks]) => { const it = byKey(d); if (it) it[6] += ' ' + ks.map(k => byKey(k)[6]).join(' '); });
  const ICO = {
    '?': '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>',
    truck: '<path d="M3 6h11v10H3zM14 9h4l3 3v4h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    return: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="m3 7 9 6 9-6"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>'
  };
  const SUGG = ['shampoo', 'scheergel', 'duo', 'handbagage', 'verzending', 'retour'];
  const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const en = () => /^(en|fr)$/.test(document.documentElement.lang);
  const t = (nl, eng) => en() ? eng : nl;
  let box, sel = -1;

  /* woorden uit de zoekterm terugvinden in de titel en markeren */
  function mark(text, words) {
    let out = esc(text);
    words.forEach(w => {
      if (w.length < 2) return;
      const n = norm(text), i = n.indexOf(w);
      if (i > -1) {
        const raw = text.slice(i, i + w.length);
        out = out.replace(esc(raw), '<mark>' + esc(raw) + '</mark>');
      }
    });
    return out;
  }
  /* welk zoekwoord zit in de inhoud (niet in de titel)? dat tonen we als "Bevat: …" */
  function hint(item, words) {
    const title = norm(item[1] + ' ' + item[2]);
    const extra = words.filter(w => w.length > 2 && !title.includes(w) && norm(item[6]).includes(w));
    return extra.length ? extra[0] : '';
  }
  function score(item, words) {
    const title = norm(item[1]), sub = norm(item[2]), keys = norm(item[6]);
    let s = 0;
    for (const w of words) {
      if (title.startsWith(w)) s += 6; else if (title.includes(w)) s += 4;
      else if (sub.includes(w)) s += 3; else if (keys.split(' ').some(k => k.startsWith(w))) s += 2;
      else if (keys.includes(w)) s += 1; else return 0;
    }
    return s + (item[0] === 'kit' || item[0] === 'duo' ? .5 : 0);
  }
  function thumb(img) {
    return img.includes('/') ? `<img src="${img}" alt="" loading="lazy" width="44" height="44">`
      : `<span class="srch__ico"><svg viewBox="0 0 24 24" aria-hidden="true">${ICO[img] || ICO.book}</svg></span>`;
  }
  function build() {
    box = document.createElement('div');
    box.className = 'srch'; box.hidden = true;
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Zoeken');
    box.innerHTML = `<div class="srch__panel">
      <div class="srch__bar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" id="srchQ" autocomplete="off" spellcheck="false" aria-label="Zoekterm" aria-controls="srchList">
        <button type="button" class="srch__clear" aria-label="Wissen" hidden>${t('Wissen', 'Clear')}</button>
        <button type="button" class="srch__x" aria-label="Sluiten">${t('Sluiten', 'Close')}</button>
      </div>
      <div class="srch__body" id="srchList"></div>
    </div>`;
    document.body.appendChild(box);
    const q = box.querySelector('#srchQ');
    box.addEventListener('click', e => {
      if (e.target === box || e.target.closest('.srch__x')) return close();
      const sg = e.target.closest('[data-sugg]'); if (sg) { q.value = sg.dataset.sugg; render(); q.focus(); return; }
      if (e.target.closest('.srch__clear')) { q.value = ''; render(); q.focus(); }
    });
    q.addEventListener('input', () => { sel = -1; render(); });
    q.addEventListener('keydown', e => {
      const links = [...box.querySelectorAll('.srch__res')];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (!links.length) return;
        sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length;
        links.forEach((a, i) => a.classList.toggle('is-sel', i === sel));
        links[sel].scrollIntoView({ block: 'nearest' });
      }
      if (e.key === 'Enter') { const a = links[sel > -1 ? sel : 0]; if (a) location.href = a.href; }
    });
  }
  function render() {
    const q = box.querySelector('#srchQ');
    const words = norm(q.value.trim()).split(/\s+/).filter(Boolean);
    box.querySelector('.srch__clear').hidden = !words.length;
    const list = box.querySelector('#srchList');
    if (!words.length) {
      list.innerHTML = `<div class="srch__sugg"><p>${t('Populaire zoektermen', 'Popular searches')}</p><div>${SUGG.map(x => `<button type="button" data-sugg="${x}">${x}</button>`).join('')}</div></div>
        <section class="srch__grp"><h3>${t('Onze kits', 'Our kits')}</h3>${IDX.filter(i => i[0] === 'kit').map(i => row(i, [])).join('')}</section>`;
      return;
    }
    const hits = IDX.map(i => [score(i, words), i]).filter(([x]) => x > 0).sort((a, b) => b[0] - a[0]).map(([, i]) => i).slice(0, 10);
    if (!hits.length) {
      list.innerHTML = `<div class="srch__none"><b>${t('Niets gevonden voor', 'Nothing found for')} “${esc(q.value.trim())}”</b><p>${t('Probeer bijvoorbeeld:', 'Try for example:')}</p>
        <div class="srch__sugg"><div>${SUGG.map(x => `<button type="button" data-sugg="${x}">${x}</button>`).join('')}</div></div></div>`;
      return;
    }
    const groups = [['prod', t('Producten', 'Products'), i => i[0] === 'kit' || i[0] === 'duo'], ['info', t('Info & service', 'Info & service'), i => i[0] === 'info'], ['blog', t('Reisblog', 'Travel blog'), i => i[0] === 'blog']];
    list.innerHTML = groups.map(([, title, f]) => { const it = hits.filter(f); return it.length ? `<section class="srch__grp"><h3>${title}</h3>${it.map(i => row(i, words)).join('')}</section>` : ''; }).join('');
  }
  function row(i, words) {
    const h = words.length ? hint(i, words) : '';
    const sub = h ? `${esc(i[2])} · <em>${t('bevat', 'contains')} ${esc(h)}</em>` : esc(i[2]);
    return `<a class="srch__res srch__row" href="${i[4]}">${thumb(i[5])}<span class="srch__txt"><b>${mark(i[1], words)}</b><small>${sub}</small></span>${i[3] ? `<span class="srch__price">${livePrice(i)}</span>` : '<svg class="srch__go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'}</a>`;
  }
  function open(e) {
    if (e) e.preventDefault();
    if (!box) build();
    const q = box.querySelector('#srchQ');
    const small = innerWidth < 640;
    q.placeholder = small ? t('Zoek een kit of vraag…', 'Search a kit or question…') : t('Zoek een kit, product, merk of vraag…', 'Search a kit, product, brand or question…');
    sel = -1;
    box.hidden = false; document.documentElement.classList.add('srch-open');
    render(); setTimeout(() => q.focus(), 30);
  }
  function close() { box.hidden = true; document.documentElement.classList.remove('srch-open'); }
  document.addEventListener('click', e => { const a = e.target.closest('a[aria-label="Zoeken"], a[aria-label="Search"], [data-search]'); if (a) open(e); }, true);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && box && !box.hidden) close();
    if ((e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName)) || ((e.metaKey || e.ctrlKey) && e.key === 'k')) open(e);
  });
})();

/* ---------- chatbot: beantwoordt vragen automatisch via de API (route /chat, met Claude) ----------
   Wat de bot weet, staat in api/kennis.js. Lukt de chat niet, dan verwijst hij naar het contactformulier. */
(() => {
  if (!window.TE_API || document.querySelector('.tchat')) return;
  const T = {
    nl: { open: 'Stel je vraag', title: 'Vragen? We helpen je meteen', sub: 'Automatische assistent · antwoordt direct', hi: 'Hoi! Ik help je graag met vragen over onze kits, de inhoud, verzending, retour of wat er mee mag in je handbagage. Wat wil je weten?', ph: 'Typ je vraag…', send: 'Verstuur', close: 'Sluiten', busy: 'Even denken…', err: 'Sorry, dat lukt nu even niet. Stuur je vraag via het contactformulier: https://www.travelessentials.shop/contact.html', note: 'De assistent antwoordt automatisch. Liever een mens? Klik hierboven.', human: 'Chat met een medewerker', humanOn: 'Je gesprek gaat naar ons team. We antwoorden hier in de chat, en je krijgt ook een melding als je het venster sluit.', q: ['Wat zit er in Her Premium?', 'Mag de kit mee in de handbagage?', 'Wanneer wordt mijn bestelling verzonden?'] },
    en: { open: 'Ask a question', title: 'Questions? We help right away', sub: 'Automatic assistant · answers instantly', hi: 'Hi! I am happy to help with questions about our kits, what is inside, shipping, returns or what you can take in your hand luggage. What would you like to know?', ph: 'Type your question…', send: 'Send', close: 'Close', busy: 'Thinking…', err: 'Sorry, that does not work right now. Please send your question through the contact form: https://www.travelessentials.shop/contact.html', note: 'The assistant answers automatically. Prefer a person? Click above.', human: 'Chat with our team', humanOn: 'Your conversation goes to our team. We reply here in the chat.', q: ['What is in Her Premium?', 'Can the kit go in hand luggage?', 'When will my order ship?'] },
    fr: { open: 'Posez votre question', title: 'Des questions ? On vous aide tout de suite', sub: 'Assistant automatique · répond immédiatement', hi: 'Bonjour ! Je réponds volontiers à vos questions sur nos trousses, leur contenu, la livraison, les retours ou ce que vous pouvez emporter en cabine. Que souhaitez-vous savoir ?', ph: 'Tapez votre question…', send: 'Envoyer', close: 'Fermer', busy: 'Un instant…', err: 'Désolé, cela ne fonctionne pas pour le moment. Envoyez votre question via le formulaire de contact : https://www.travelessentials.shop/contact.html', note: 'L’assistant répond automatiquement. Vous préférez une personne ? Cliquez ci-dessus.', human: 'Parler à notre équipe', humanOn: 'Votre conversation est transmise à notre équipe. Nous répondons ici dans le chat.', q: ['Que contient Her Premium ?', 'La trousse est-elle autorisée en cabine ?', 'Quand ma commande sera-t-elle expédiée ?'] }
  };
  const lang = () => { const l = (document.documentElement.lang || 'nl').slice(0, 2); return T[l] ? l : 'nl'; };
  const KEY = 'te_chat';
  let msgs = [];
  try { msgs = JSON.parse(sessionStorage.getItem(KEY) || '[]'); } catch (e) { msgs = []; }
  const save = () => { try { sessionStorage.setItem(KEY, JSON.stringify(msgs.slice(-20))); } catch (e) {} };

  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  /* een link toont een leesbare naam in plaats van het adres met .html */
  const NAMES = {
    nl: { '': 'onze website', index: 'onze website', shop: 'de shop', contact: 'het contactformulier', verzending: 'verzending en track & trace', retour: 'het retourformulier', faq: 'de veelgestelde vragen', b2b: 'de pagina voor bedrijven', verkooppunten: 'onze verkooppunten', 'hoe-het-werkt': 'hoe het werkt', 'over-ons': 'over ons', blog: 'onze blog', product: 'de productpagina' },
    en: { '': 'our website', index: 'our website', shop: 'the shop', contact: 'the contact form', verzending: 'shipping and tracking', retour: 'the returns form', faq: 'the FAQ', b2b: 'the business page', verkooppunten: 'our stores', 'hoe-het-werkt': 'how it works', 'over-ons': 'about us', blog: 'our blog', product: 'the product page' },
    fr: { '': 'notre site', index: 'notre site', shop: 'la boutique', contact: 'le formulaire de contact', verzending: 'la livraison et le suivi', retour: 'le formulaire de retour', faq: 'la FAQ', b2b: 'la page entreprises', verkooppunten: 'nos points de vente', 'hoe-het-werkt': 'comment ça marche', 'over-ons': 'à propos', blog: 'notre blog', product: 'la page produit' }
  };
  const label = url => {
    const m = url.match(/^https?:\/\/(?:www\.)?travelessentials\.shop\/?([^?#]*)/i);
    if (!m) return url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
    const page = m[1].replace(/\.html$/i, '').replace(/\/$/, '');
    const n = NAMES[lang()] || NAMES.nl;
    if (n[page] != null) return n[page];
    if (/^blog-/.test(page)) return n.blog;
    return 'travelessentials.shop' + (page ? '/' + page : '');
  };
  /* tekst veilig tonen, met klikbare links */
  const fill = (node, text) => {
    node.textContent = '';
    String(text).split(/(https?:\/\/[^\s<>()]+[^\s<>().,!?;:])/g).forEach((part, i) => {
      if (i % 2) { const a = el('a', null, label(part)); a.href = part; if (!/travelessentials\.shop/.test(part)) { a.target = '_blank'; a.rel = 'noopener'; } node.appendChild(a); }
      else node.appendChild(document.createTextNode(part));
    });
  };

  const root = el('div', 'tchat');
  const btn = el('button', 'tchat__btn'); btn.type = 'button';
  btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A2.5 2.5 0 0 1 3 13.5"/></svg><span></span>';
  const box = el('div', 'tchat__box'); box.hidden = true; box.setAttribute('role', 'dialog');
  const head = el('div', 'tchat__head');
  const ht = el('div'); const h = el('b'); const s = el('small'); ht.append(h, s);
  const x = el('button', 'tchat__x', '×'); x.type = 'button';
  head.append(ht, x);
  const log = el('div', 'tchat__log'); log.setAttribute('aria-live', 'polite');
  const chips = el('div', 'tchat__chips');
  const form = el('form', 'tchat__form');
  const input = el('textarea'); input.rows = 1; input.maxLength = 1000;
  const go = el('button', 'tchat__go'); go.type = 'submit';
  go.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';
  form.append(input, go);
  const note = el('p', 'tchat__note');
  const live = el('button', 'tchat__live'); live.type = 'button'; live.hidden = !window.TE_CRISP_ID;
  box.append(head, log, chips, form, live, note);
  root.append(box, btn);
  document.body.appendChild(root);

  const bubble = (role, text) => { const b = el('div', 'tchat__msg tchat__msg--' + (role === 'user' ? 'me' : 'bot')); fill(b, text); log.appendChild(b); log.scrollTop = log.scrollHeight; return b; };
  const render = () => {
    const t = T[lang()];
    btn.querySelector('span').textContent = t.open; btn.setAttribute('aria-label', t.open);
    h.textContent = t.title; s.textContent = t.sub; x.setAttribute('aria-label', t.close);
    input.placeholder = t.ph; go.setAttribute('aria-label', t.send); box.setAttribute('aria-label', t.title);
    note.textContent = t.note;
    live.textContent = t.human;
    log.textContent = '';
    bubble('assistant', t.hi);
    msgs.forEach(m => bubble(m.role, m.content));
    chips.textContent = '';
    if (!msgs.length) t.q.forEach(q => { const c = el('button', null, q); c.type = 'button'; c.addEventListener('click', () => ask(q)); chips.appendChild(c); });
  };

  let busy = false;
  const ask = async q => {
    q = String(q || '').trim(); if (!q || busy) return;
    busy = true; chips.textContent = ''; input.value = ''; input.style.height = '';
    msgs.push({ role: 'user', content: q.slice(0, 1000) }); save(); bubble('user', q);
    const wait = bubble('assistant', T[lang()].busy); wait.classList.add('is-busy');
    let reply = '';
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 30000);
    try {
      const r = await fetch(window.TE_API + '/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lang: lang(), messages: msgs.slice(-12) }), signal: ctrl.signal });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.reply) reply = j.reply;
    } catch (e) { /* valt terug op de foutmelding */ } finally { clearTimeout(timer); }
    wait.remove();
    if (reply) { msgs.push({ role: 'assistant', content: reply }); save(); bubble('assistant', reply); }
    else { msgs.pop(); save(); bubble('assistant', T[lang()].err); }
    busy = false; input.focus();
  };

  /* ---- overdracht naar een medewerker via Crisp (inbox + app, ook WhatsApp/Instagram) ---- */
  let crispReady = null;
  const loadCrisp = () => crispReady || (crispReady = new Promise(res => {
    window.$crisp = window.$crisp || []; window.CRISP_WEBSITE_ID = window.TE_CRISP_ID;
    window.CRISP_RUNTIME_CONFIG = { locale: lang() };
    window.$crisp.push(['config', 'color:theme', ['black']]);
    /* het Crisp-bolletje blijft verborgen (css) tot de klant een medewerker vraagt of een antwoord krijgt */
    window.$crisp.push(['on', 'chat:closed', () => { document.body.classList.remove('te-live'); root.hidden = false; }]);
    window.$crisp.push(['on', 'message:received', () => { document.body.classList.add('te-live'); }]);
    const sc = document.createElement('script'); sc.src = 'https://client.crisp.chat/l.js'; sc.async = true; document.head.appendChild(sc);
    res();
  }));
  const toHuman = async () => {
    try { localStorage.setItem('te_live', '1'); } catch (e) {}
    bubble('assistant', T[lang()].humanOn);
    await loadCrisp();
    const $c = window.$crisp;
    const page = document.title.replace(/\s*\|.*$/, '');
    const gesprek = msgs.map(m => (m.role === 'user' ? 'Klant: ' : 'Bot: ') + m.content).join('\n').slice(-3500);
    $c.push(['set', 'session:data', [[['pagina', location.pathname + location.search], ['taal', lang()]]]]);
    $c.push(['set', 'session:segments', [['chatbot']]]);
    const laatste = [...msgs].reverse().find(m => m.role === 'user');
    $c.push(['do', 'message:send', ['text', (laatste ? laatste.content : 'Ik wil graag een medewerker spreken.') + (gesprek ? '\n\n— Gesprek met de chatbot (' + page + ') —\n' + gesprek : '')]]);
    box.hidden = true; root.classList.remove('is-open'); root.hidden = true;
    document.body.classList.add('te-live'); $c.push(['do', 'chat:show']); $c.push(['do', 'chat:open']);
    const welkom = { nl: 'TravelEssentials · Bedankt voor je bericht! We antwoorden zo snel mogelijk, meestal binnen het uur.', en: 'TravelEssentials · Thanks for your message! We reply as soon as we can, usually within the hour.', fr: 'TravelEssentials · Merci pour votre message ! Nous répondons au plus vite, généralement dans l’heure.' };
    setTimeout(() => $c.push(['do', 'message:show', ['text', welkom[lang()] || welkom.nl]]), 1200);
  };
  live.addEventListener('click', toHuman);
  /* loopt er al een gesprek met een medewerker, laad Crisp dan stil zodat antwoorden binnenkomen */
  if (window.TE_CRISP_ID) { let l = null; try { l = localStorage.getItem('te_live'); } catch (e) {} if (l === '1') loadCrisp(); }

  const open = () => { render(); box.hidden = false; root.classList.add('is-open'); btn.setAttribute('aria-expanded', 'true'); setTimeout(() => input.focus(), 50); };
  const close = () => { box.hidden = true; root.classList.remove('is-open'); btn.setAttribute('aria-expanded', 'false'); btn.focus(); };
  btn.addEventListener('click', () => (box.hidden ? open() : close()));
  x.addEventListener('click', close);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !box.hidden) close(); });
  form.addEventListener('submit', e => { e.preventDefault(); ask(input.value); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(input.value); } });
  input.addEventListener('input', () => { input.style.height = ''; input.style.height = Math.min(input.scrollHeight, 110) + 'px'; });
  render();
  /* pas tonen als de chat op de server aan staat (ANTHROPIC_API_KEY ingevuld in Railway) */
  root.hidden = true;
  let on = null; try { on = sessionStorage.getItem('te_chat_on'); } catch (e) {}
  if (on === '1') root.hidden = false;
  else if (on !== '0') fetch(window.TE_API + '/health').then(r => r.json()).then(j => {
    try { sessionStorage.setItem('te_chat_on', j && j.chat ? '1' : '0'); } catch (e) {}
    if (j && j.chat) root.hidden = false;
  }).catch(() => {});
  /* boven de koopbalk op de productpagina blijven */
  const bar = document.getElementById('buybar');
  if (bar) new MutationObserver(() => root.classList.toggle('is-up', bar.classList.contains('show'))).observe(bar, { attributes: true, attributeFilter: ['class'] });
})();
