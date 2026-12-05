/* Foto's kiezen: klik op een foto van de site en kies er een uit je eigen fotobibliotheek.
   Keuzes worden bewaard (gedeelde database van de preview; anders in deze browser). */
(() => {
  const DIR = 'assets/img/fotos/';
  const DOC = 'site/fotos';
  const LS = 'te_foto_keuzes';
  let list = [], choices = {}, picking = false, target = null, db = null, saving = Promise.resolve();

  const page = () => (location.pathname.split('/').pop() || 'index.html') + (new URLSearchParams(location.search).get('kit') ? '?kit=' + new URLSearchParams(location.search).get('kit') : '');
  const skip = img => img.closest('.logo, #thumbs, .tep, .tep-btn, .menu__kits, .cart, [data-cart]');
  const imgs = () => [...document.querySelectorAll('img')].filter(i => !skip(i));

  const keyOf = img => {
    if (!img.dataset.teOrig) img.dataset.teOrig = img.getAttribute('src') || '';
    const orig = img.dataset.teOrig;
    const n = imgs().filter(i => (i.dataset.teOrig || i.getAttribute('src')) === orig).indexOf(img);
    return page() + '|' + orig + '#' + n;
  };

  const apply = () => {
    imgs().forEach(img => {
      if (!img.getAttribute('src') && !img.dataset.teOrig) return;
      const k = keyOf(img), want = choices[k] || img.dataset.teOrig;
      if (want && img.getAttribute('src') !== want) { img.setAttribute('src', want); img.removeAttribute('srcset'); }
    });
    // productpagina: miniaturen volgen de grote foto's
    const rail = document.querySelectorAll('#gRail img'), th = document.querySelectorAll('#thumbs img');
    th.forEach((t, i) => { if (rail[i] && t.getAttribute('src') !== rail[i].getAttribute('src')) t.setAttribute('src', rail[i].getAttribute('src')); });
  };

  const save = () => {
    try { localStorage.setItem(LS, JSON.stringify(choices)); } catch (e) {}
    if (!db) return;
    const items = Object.entries(choices).map(([k, v]) => ({ k, v }));
    saving = saving.then(() => db.doc(DOC).set({ items, updated: Date.now() })).catch(e => console.warn('[fotos] opslaan mislukt', e));
  };

  /* ---------- UI ---------- */
  const css = `
  .tep-btn[hidden]{display:none}
  .tep-btn{position:fixed;left:16px;bottom:16px;z-index:9998;background:#111;color:#fff;font:600 12.5px/1 var(--body,Arial);letter-spacing:.08em;text-transform:uppercase;padding:14px 18px;border:0;cursor:pointer;box-shadow:0 6px 20px rgba(0,0,0,.25)}
  .tep-btn.on{background:#C9A227;color:#111}
  body.te-pick img:not(.tep img):not(.logo img):not(#thumbs img){cursor:pointer!important;outline:3px dashed #C9A227;outline-offset:-3px}
  body.te-pick img:not(.tep img):not(.logo img):not(#thumbs img):hover{outline-style:solid;filter:brightness(.85)}
  .tep-bar{position:fixed;left:0;right:0;top:0;z-index:9997;background:#C9A227;color:#111;text-align:center;font:600 13px/1.4 var(--body,Arial);padding:10px 16px}
  .tep{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.6);display:flex;align-items:flex-end;justify-content:center}
  @media (min-width:700px){.tep{align-items:center}}
  .tep__box{background:#fff;width:min(920px,100%);max-height:88vh;display:flex;flex-direction:column}
  .tep__head{display:flex;gap:12px;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid #E6E2DD}
  .tep__head b{font:400 26px/1 var(--head,Impact);text-transform:uppercase}
  .tep__head button{font:600 12px/1 var(--body,Arial);text-transform:uppercase;letter-spacing:.06em;padding:10px 12px;border:1px solid #111;background:#fff;cursor:pointer}
  .tep__now{display:flex;gap:12px;align-items:center;padding:12px 18px;font-size:13px;color:#555}
  .tep__now img{width:56px;height:56px;object-fit:cover}
  .tep__grid{overflow:auto;padding:0 18px 18px;display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px}
  .tep__grid button{aspect-ratio:3/4;padding:0;border:0;cursor:pointer;position:relative;background:#F5F5F6}
  .tep__grid img{width:100%;height:100%;object-fit:cover}
  .tep__grid button.cur::after{content:"✓";position:absolute;top:6px;right:6px;width:24px;height:24px;border-radius:50%;background:#C9A227;color:#111;font-weight:700;display:grid;place-items:center}
  .tep__grid span{position:absolute;left:0;right:0;bottom:0;background:rgba(0,0,0,.55);color:#fff;font-size:10.5px;padding:3px 4px;text-align:left}`;

  const el = (h) => { const d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; };

  const openPicker = img => {
    target = img;
    const cur = img.getAttribute('src');
    const box = el(`<div class="tep" role="dialog" aria-label="Kies een foto"><div class="tep__box">
      <div class="tep__head"><b>Kies een foto</b><span>
        <button data-reset>Origineel</button> <button data-close>Sluiten</button></span></div>
      <div class="tep__now"><img src="${cur}" alt="">Kies hieronder welke foto hier moet komen.</div>
      <div class="tep__grid">${list.map(n => `<button data-src="${DIR + n}.webp" class="${cur === DIR + n + '.webp' ? 'cur' : ''}" aria-label="${n}"><img src="${DIR + n}-klein.webp" alt="" loading="lazy"><span>${n.replace('IMG_', '')}</span></button>`).join('')}</div>
    </div></div>`);
    box.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (e.target === box || (b && b.hasAttribute('data-close'))) return box.remove();
      if (!b) return;
      const k = keyOf(target);
      if (b.hasAttribute('data-reset')) delete choices[k];
      else if (b.dataset.src) choices[k] = b.dataset.src;
      else return;
      apply(); save(); box.remove();
    });
    document.body.appendChild(box);
  };

  const setPicking = on => {
    picking = on;
    document.body.classList.toggle('te-pick', on);
    btn.classList.toggle('on', on);
    btn.textContent = on ? 'Klaar met kiezen' : "Foto's kiezen";
    bar.hidden = !on;
  };

  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);
  const btn = el(`<button class="tep-btn" type="button">Foto's kiezen</button>`);
  const bar = el(`<div class="tep-bar" hidden>Klik op een foto om hem te vervangen. Keuzes worden meteen bewaard. <a href="fotos.html" style="text-decoration:underline">Alle foto's bekijken</a></div>`);
  btn.onclick = () => setPicking(!picking);
  document.body.append(btn, bar);
  /* De knop is een hulpmiddel voor de eigenaar, niet voor bezoekers: alleen zichtbaar op de lokale
     versie of nadat je de site één keer opende met ?fotos=1 (uitzetten met ?fotos=0). */
  const q = new URLSearchParams(location.search).get('fotos');
  try { if (q === '1') localStorage.setItem('te_foto_tool', '1'); if (q === '0') localStorage.removeItem('te_foto_tool'); } catch (e) {}
  let tool = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || !!(window.claude && claude.use);
  try { tool = tool || localStorage.getItem('te_foto_tool') === '1'; } catch (e) {}
  btn.hidden = !tool;

  document.addEventListener('click', e => {
    if (!picking || e.target.closest('.tep, .tep-btn, .tep-bar')) return;
    let img = e.target.tagName === 'IMG' ? e.target : null;
    if (!img) { const c = e.target.closest('a, button, figure, .clip'); img = c && c.querySelector('img'); }
    if (!img || skip(img)) return;
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    openPicker(img);
  }, true);

  /* ---------- laden ---------- */
  try { choices = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) {}
  fetch(DIR + 'lijst.json').then(r => r.json()).then(l => { list = l; }).catch(() => {});
  apply();
  let t; new MutationObserver(() => { clearTimeout(t); t = setTimeout(apply, 60); }).observe(document.body, { childList: true, subtree: true });

  if (window.claude && claude.use) claude.use('db').then(d => {
    if (!d) return;
    db = d;
    db.doc(DOC).onSnapshot(snap => {
      if (!snap.exists) { if (Object.keys(choices).length) save(); return; }
      const data = snap.data();
      if (!data || !Array.isArray(data.items)) return;
      choices = {}; data.items.forEach(({ k, v }) => { if (k && v) choices[k] = v; });
      try { localStorage.setItem(LS, JSON.stringify(choices)); } catch (e) {}
      apply();
    }, err => console.warn('[fotos] database niet bereikbaar', err));
  }).catch(() => {});
})();
