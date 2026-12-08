/* =====================================================================
   TRUSTPILOT
   ---------------------------------------------------------------------
   Klanten schrijven hun review op Trustpilot via de knop "Schrijf een
   review" (homepage en productpagina's). Die knop werkt meteen.

   Vul hieronder je Business Unit ID in om de echte Trustpilot-sterren,
   -score en -reviews op de site te tonen
   (Trustpilot Business > Integraties > TrustBox, of in de TrustBox-code
   bij data-businessunit-id). Klopt je domein op Trustpilot niet, pas het
   dan ook aan.
   ===================================================================== */
window.TE_TRUSTPILOT = {
  id: '',
  domain: 'travelessentials.shop'
};

/* =====================================================================
   REVIEWS: hier zet je echte reviews van klanten.
   ---------------------------------------------------------------------
   Kopieer per review dit blokje en vul het in tussen de [ ] hieronder:

     { naam: 'Sarah V.', sterren: 5, titel: 'Korte titel', tekst: 'Wat de klant schreef.' },

   - naam:    voornaam + eerste letter van de achternaam (met toestemming)
   - sterren: 1 tot 5
   - titel:   mag leeg blijven: titel: ''
   - tekst:   de review zelf. Gebruik je een ' in de tekst? Schrijf dan \'
   - geverifieerd: true  (optioneel, alleen als de klant echt bij jou kocht)
   - foto:    optioneel, een foto van de klant met de kit. Zet het bestand in
              de map assets/img/reviews/ en schrijf de naam erbij, bv.
              foto: 'assets/img/reviews/sarah.jpg'
              Vraag altijd toestemming voor je een foto van een klant gebruikt.
              Liefst liggend of vierkant, jpg of webp, max. ±300 KB.

   Voorbeeld met foto:
     { naam: 'Sarah V.', sterren: 5, titel: 'Mee naar Barcelona', tekst: 'Wat de klant schreef.', foto: 'assets/img/reviews/sarah.jpg' },

   De score, de sterren en het aantal reviews bovenaan de homepage en de
   productpagina worden automatisch uit deze lijst berekend.
   Is de lijst leeg, dan verschijnt er nergens een score.
   Zet alleen echte reviews hier: verzonnen reviews zijn in de EU verboden.
   Staat Trustpilot aan (id hierboven ingevuld), dan komen de sterren en de
   score van Trustpilot, en verschijnen de reviews uit deze lijst (met hun
   foto's) onder de Trustpilot-reviews.
   ===================================================================== */
window.TE_REVIEWS = [

];

/* ---------- vanaf hier niets aanpassen ---------- */
(() => {
  const TP = window.TE_TRUSTPILOT || {};
  let lang = 'nl';
  try { lang = new URLSearchParams(location.search).get('lang') || localStorage.getItem('te_lang') || 'nl'; } catch (e) {}
  const tpHost = lang === 'fr' ? 'fr' : lang === 'en' ? 'www' : 'nl';
  const tpPage = `https://${tpHost}.trustpilot.com/review/${TP.domain}`;
  const tpWrite = `https://${tpHost}.trustpilot.com/evaluate/${TP.domain}`;
  const writeBtn = `<p style="text-align:center;margin-top:26px"><a class="btn btn--line" href="${tpWrite}" target="_blank" rel="noopener">Schrijf een review</a></p>`;

  const list = (window.TE_REVIEWS || []).filter(r => r && r.tekst && r.sterren >= 1 && r.sterren <= 5);
  const n = list.length;
  const avg = n ? list.reduce((s, r) => s + Number(r.sterren), 0) / n : 0;
  const nl = v => v.toFixed(1).replace('.', ',');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const stars = (v, cls) => {
    const full = Math.round(v);
    return `<span class="stars${cls ? ' ' + cls : ''}" role="img" aria-label="${full} van 5 sterren">` +
      [1, 2, 3, 4, 5].map(i => i <= full ? '<i></i>' : '<i style="background:#dcdce6"></i>').join('') + '</span>';
  };
  const card = r =>
    `<article class="review" data-reveal>` +
    (r.foto ? `<img src="${esc(r.foto)}" alt="Foto van ${esc(r.naam || 'een klant')} met de kit" loading="lazy" style="display:block;width:calc(100% + 40px);max-width:none;margin:-20px -20px 4px;aspect-ratio:4/3;object-fit:cover">` : '') +
    stars(r.sterren, 'stars--sm') +
    (r.titel ? `<h3 data-noi18n>${esc(r.titel)}</h3>` : '') +
    `<p data-noi18n>${esc(r.tekst)}</p><footer><b data-noi18n>${esc(r.naam || 'Klant')}</b>` +
    (r.geverifieerd ? '<span class="verified">✓ Geverifieerd</span>' : '') + '</footer></article>';

  /* Trustpilot aan: site.js zet de TrustBoxen op de plekken met data-tp */
  if (TP.id) {
    document.querySelectorAll('[data-rating]').forEach(a => { a.dataset.tp = 'micro'; });
    document.querySelectorAll('[data-reviews] .wrap').forEach(w => {
      w.querySelector('.trust__top').remove();
      const rail = w.querySelector('.reviews');
      rail.insertAdjacentHTML('beforebegin', '<div data-tp="list"></div>');
      if (n) rail.innerHTML = list.map(card).join('');   // eigen reviews (met foto's) onder Trustpilot
      else { rail.remove(); const dots = w.querySelector('.dots'); if (dots) dots.remove(); }
      w.insertAdjacentHTML('beforeend', writeBtn);
    });
    return;
  }

  const word = avg >= 4.5 ? 'Uitstekend' : avg >= 4 ? 'Zeer goed' : avg >= 3 ? 'Goed' : '';

  /* kleine score-badges (homepage hero, productpagina koopblok) */
  document.querySelectorAll('[data-rating]').forEach(a => {
    if (!n) {   // nog geen reviews: geen cijfers, wel de weg naar Trustpilot
      a.querySelector('.stars').outerHTML = '<span class="tp-logo">Trustpilot</span>';
      a.querySelector('[data-rating-text]').innerHTML = a.dataset.rating === 'hero' ? 'Lees onze reviews' : '<u>Schrijf een review</u>';
      return;
    }
    a.querySelector('.stars').outerHTML = stars(avg, 'stars--sm');
    a.querySelector('[data-rating-text]').innerHTML = a.dataset.rating === 'hero'
      ? `<b>${nl(avg)}/5</b> uit ${n} ${n === 1 ? 'review' : 'reviews'}`
      : `<b>${nl(avg)}</b> <u>${n} ${n === 1 ? 'review' : 'reviews'}</u>`;
  });

  /* de reviewsectie */
  document.querySelectorAll('[data-reviews]').forEach(sec => {
    const top = sec.querySelector('.trust__top'), rail = sec.querySelector('.reviews');
    if (!n) {
      top.innerHTML = `<span class="trust__meta">Nog geen reviews. Heb je een kit gekocht? Laat het weten op</span><a class="tp-logo" href="${tpPage}" target="_blank" rel="noopener">Trustpilot</a>`;
      rail.remove();
      const dots = sec.querySelector('.dots'); if (dots) dots.remove();
    } else {
      top.innerHTML = (word ? `<span class="trust__score">${word}</span>` : '') + stars(avg) +
        `<span class="trust__meta">${nl(avg)} op basis van ${n} ${n === 1 ? 'review' : 'reviews'}</span>`;
      rail.innerHTML = list.map(card).join('');
    }
    sec.querySelector('.wrap').insertAdjacentHTML('beforeend', writeBtn);
  });
})();
