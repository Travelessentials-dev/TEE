/* Herroepingsformulier: online indienen (via de API op Railway, of de database van de preview), per e-mail of als PDF. */
(() => {
  const TO = 'contact@travelessentials.shop';
  const L = {
    nl: { req: 'Vul de verplichte velden in.', mail: 'Ongeldig e-mailadres.', sending: 'Bezig met versturen…',
      ok: n => `Bedankt! Je herroeping is goed ontvangen (referentie ${n}). We bevestigen per e-mail.`,
      fail: 'Online versturen lukt nu niet, dus je e-mailprogramma opent met je gegevens ingevuld. Druk daar op verzenden, of mail naar ' + TO + '.',
      mailOpen: 'Je e-mailprogramma opent met je gegevens ingevuld. Vergeet niet op verzenden te drukken.',
      subject: n => `Herroeping bestelling ${n}`,
      body: d => `Aan: TravelEssentials, Oostrozebekestraat 196, 8770 Ingelmunster, België, ${TO}\n\nIk deel u hierbij mee dat ik onze overeenkomst betreffende de verkoop van de volgende producten herroep:\n${d.producten}\n\nBesteld op: ${d.besteld_op || '-'}\nOntvangen op: ${d.ontvangen_op}\nBestelnummer: ${d.bestelnummer}\nNaam: ${d.naam}\nE-mail: ${d.email}\nAdres: ${d.adres}\nDatum: ${d.datum}\n${d.reden ? '\nReden: ' + d.reden + '\n' : ''}` },
    en: { req: 'Please fill in the required fields.', mail: 'Invalid email address.', sending: 'Sending…',
      ok: n => `Thank you! We have received your withdrawal (reference ${n}). We will confirm by email.`,
      fail: 'Sending online does not work right now, so your email app opens with your details filled in. Press send there, or email ' + TO + '.',
      mailOpen: 'Your email app opens with your details filled in. Do not forget to press send.',
      subject: n => `Withdrawal order ${n}`,
      body: d => `To: TravelEssentials, Oostrozebekestraat 196, 8770 Ingelmunster, Belgium, ${TO}\n\nI hereby give notice that I withdraw from my contract of sale of the following goods:\n${d.producten}\n\nOrdered on: ${d.besteld_op || '-'}\nReceived on: ${d.ontvangen_op}\nOrder number: ${d.bestelnummer}\nName: ${d.naam}\nEmail: ${d.email}\nAddress: ${d.adres}\nDate: ${d.datum}\n${d.reden ? '\nReason: ' + d.reden + '\n' : ''}` },
    fr: { req: 'Veuillez remplir les champs obligatoires.', mail: 'Adresse e-mail non valable.', sending: 'Envoi en cours…',
      ok: n => `Merci ! Nous avons bien reçu votre rétractation (référence ${n}). Nous vous la confirmons par e-mail.`,
      fail: "L'envoi en ligne ne fonctionne pas pour le moment, votre application e-mail s'ouvre donc avec vos données remplies. Appuyez sur envoyer, ou écrivez à " + TO + '.',
      mailOpen: "Votre application e-mail s'ouvre avec vos données remplies. N'oubliez pas d'appuyer sur envoyer.",
      subject: n => `Rétractation commande ${n}`,
      body: d => `À : TravelEssentials, Oostrozebekestraat 196, 8770 Ingelmunster, Belgique, ${TO}\n\nJe vous notifie par la présente ma rétractation du contrat portant sur la vente des biens suivants :\n${d.producten}\n\nCommandé le : ${d.besteld_op || '-'}\nReçu le : ${d.ontvangen_op}\nNuméro de commande : ${d.bestelnummer}\nNom : ${d.naam}\nE-mail : ${d.email}\nAdresse : ${d.adres}\nDate : ${d.datum}\n${d.reden ? '\nMotif : ' + d.reden + '\n' : ''}` }
  };
  const today = () => new Date().toISOString().slice(0, 10);
  let dbP = null;
  const getDb = () => dbP || (dbP = (window.claude && claude.use) ? claude.use('db').catch(() => null) : Promise.resolve(null));

  document.querySelectorAll('[data-retour-form]').forEach(form => {
    const t = new Proxy({}, { get: (o, k) => (L[form.dataset.lang === 'en' && document.documentElement.lang === 'fr' ? 'fr' : form.dataset.lang] || L.nl)[k] }), msg = form.querySelector('.rf__msg');
    const viaApi = !!(window.TE_API && window.TE_post);
    const lang = form.dataset.lang === 'en' && document.documentElement.lang === 'fr' ? 'fr' : (form.dataset.lang || 'nl');
    /* de website-inzending werkt alleen met de API (of een gekoppelde database); anders is e-mail de enige (en dus hoofd)knop */
    if (!viaApi && !(window.claude && claude.use)) { const w = form.querySelector('[data-act=web]'), m = form.querySelector('[data-act=mail]'); w.hidden = true; m.classList.remove('btn--line'); m.classList.add('btn--dark'); }
    const say = (text, kind) => { msg.textContent = text; msg.className = 'rf__msg' + (kind ? ' is-' + kind : ''); };
    const data = () => { const d = Object.fromEntries(new FormData(form)); Object.keys(d).forEach(k => d[k] = String(d[k]).trim()); delete d.website; d.datum = today(); return d; };
    const check = () => {
      let ok = true;
      form.querySelectorAll('[required]').forEach(el => { const bad = !el.value.trim(); el.classList.toggle('is-bad', bad); if (bad) ok = false; });
      if (!ok) { say(t.req, 'err'); form.querySelector('.is-bad').focus(); return false; }
      const em = form.querySelector('[name=email]');
      if (!em.checkValidity()) { em.classList.add('is-bad'); say(t.mail, 'err'); em.focus(); return false; }
      return true;
    };
    form.addEventListener('input', e => e.target.classList.remove('is-bad'));

    form.querySelector('[data-act=mail]').addEventListener('click', () => {
      if (!check()) return;
      const d = data();
      location.href = `mailto:${TO}?subject=${encodeURIComponent(t.subject(d.bestelnummer))}&body=${encodeURIComponent(t.body(d))}`;
      say(t.mailOpen, 'ok');
    });

    let busy = false;
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (form.website && form.website.value) return;   // honeypot
      if (busy || !check()) return;
      busy = true; say(t.sending);
      const btn = form.querySelector('[data-act=web]'); btn.disabled = true;
      try {
        if (viaApi) {
          const j = await window.TE_post('/retour', { ...data(), lang });
          form.reset(); say(t.ok(j.ref), 'ok');
          return;
        }
        const db = await Promise.race([getDb(), new Promise(r => setTimeout(() => r(null), 10000))]);
        if (!db) throw new Error('no db');
        const d = data();
        const ref = 'R' + Date.now().toString(36).toUpperCase().slice(-6);
        await db.collection('retouren').doc(ref).set({ ...d, ref, taal: form.dataset.lang, status: 'nieuw', ingediend: new Date().toISOString() });
        form.reset(); say(t.ok(ref), 'ok');
      } catch (err) {
        console.warn('[retour]', err);
        const d = data();
        location.href = `mailto:${TO}?subject=${encodeURIComponent(t.subject(d.bestelnummer))}&body=${encodeURIComponent(t.body(d))}`;
        say(t.fail, 'err');
      } finally { busy = false; btn.disabled = false; }
    });
  });
})();
