/* TravelEssentials: kleine server die de website met Resend verbindt.
   Routes:
     POST /subscribe  { email, source, lang }            nieuwsbrief-inschrijving
     POST /contact    { name, email, order, subject, message, lang }
     POST /b2b        { company, name, email, phone, kit, qty, message, lang }
     POST /retour     { bestelnummer, producten, besteld_op, ontvangen_op, naam, email, adres, reden, lang }
     POST /chat       { messages: [{ role: 'user'|'assistant', content }], lang }   de chatbot op de website
     GET  /health     controle: staat de server aan en zijn de variabelen ingevuld?
   De Resend-sleutel staat alleen hier, als omgevingsvariabele, nooit in de browser.

   Variabelen (in Railway, bij deze dienst):
     RESEND_API_KEY     verplicht
     RESEND_FROM        verplicht voor de formulieren: afzender op je geverifieerde domein,
                        bv. "TravelEssentials <noreply@travelessentials.shop>"
     CONTACT_TO         optioneel: waar de formulieren naartoe gaan (standaard contact@travelessentials.shop)
     RESEND_SEGMENT_ID  optioneel: de lijst waarin nieuwsbriefcontacten komen (anders de eerste lijst)
     PROMO_CODE         optioneel: code in de welkomstmail (standaard WELKOM10)
     PROMO_PCT          optioneel: percentage in de welkomstmail (standaard 10)
     ALLOWED_ORIGINS    optioneel: extra toegestane sites, gescheiden door komma's
     ANTHROPIC_API_KEY  verplicht voor de chatbot (console.anthropic.com); zonder sleutel verwijst de chat naar e-mail
     CHAT_MODEL         optioneel: het Claude-model voor de chatbot (standaard claude-haiku-5-5)
   Wat de chatbot weet, staat in kennis.js. */
const http = require('http');
const KENNIS = require('./kennis');

const KEY = process.env.RESEND_API_KEY || '';
const FROM = process.env.RESEND_FROM || '';
const TO = process.env.CONTACT_TO || 'contact@travelessentials.shop';
const CODE = process.env.PROMO_CODE || 'WELKOM10';
const PCT = process.env.PROMO_PCT || '10';
const SITE = 'https://www.travelessentials.shop';
/* sleutel opschonen: spaties, enters en aanhalingstekens die bij het plakken meekomen */
const AI_KEY = String(process.env.ANTHROPIC_API_KEY || '').replace(/^[\s"'`]+|[\s"'`]+$/g, '');
/* alleen de vorm controleren, nooit de sleutel zelf tonen */
const AI_KEY_SHAPE = !AI_KEY ? 'leeg' : AI_KEY.startsWith('${{') ? 'verwijzing niet opgelost' : AI_KEY.startsWith('sk-ant-api') ? 'ok' : AI_KEY.startsWith('sk-ant-') ? 'geen API-sleutel (sk-ant-api... verwacht)' : 'onbekend formaat';
const AI_MODEL = process.env.CHAT_MODEL || 'claude-haiku-5-5';
const ORIGINS = new Set([SITE, 'https://travelessentials.shop', 'https://travel-essentials-production.up.railway.app']
  .concat((process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean)));
const okOrigin = o => ORIGINS.has(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '');

const resend = async (method, path, body) => {
  const r = await fetch('https://api.resend.com' + path, {
    method, headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined
  });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data: j };
};
const mail = async msg => {
  const m = await resend('POST', '/emails', { from: FROM, ...msg });
  if (!m.ok) console.error('resend mail', m.status, JSON.stringify(m.data));
  return m.ok;
};

let segment = process.env.RESEND_SEGMENT_ID || '';
const segmentId = async () => {
  if (segment) return segment;
  const r = await resend('GET', '/audiences');
  segment = (r.data.data && r.data.data[0] && r.data.data[0].id) || '';
  return segment;
};

const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isMail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 254;
const clean = (v, max) => String(v == null ? '' : v).replace(/\r/g, '').trim().slice(0, max);
const oneLine = v => v.replace(/\s+/g, ' ');

/* huisstijl voor alle mails */
const shell = (title, inner, foot) => `<div style="background:#F3ECE3;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:560px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden">
    <div style="background:#111;padding:20px 28px"><p style="margin:0;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#D9B36A">TravelEssentials</p>
    <h1 style="margin:8px 0 0;font-size:22px;line-height:1.2;color:#fff">${esc(title)}</h1></div>
    <div style="padding:24px 28px;font-size:14px;line-height:1.6">${inner}</div>
  </div>
  ${foot ? `<p style="max-width:560px;margin:16px auto 0;font-size:12px;color:#666;text-align:center">${foot}</p>` : ''}
</div>`;
const table = rows => '<table style="width:100%;border-collapse:collapse">' + rows.filter(([, v]) => v).map(([k, v]) =>
  `<tr><td style="padding:8px 12px 8px 0;border-bottom:1px solid #E6E2DD;color:#555;vertical-align:top;white-space:nowrap">${esc(k)}</td>` +
  `<td style="padding:8px 0;border-bottom:1px solid #E6E2DD;white-space:pre-wrap">${esc(v)}</td></tr>`).join('') + '</table>';
const text = rows => rows.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n');

const WELCOME = {
  nl: { s: `Je ${PCT}% korting van TravelEssentials`, h: `Je code: ${CODE}`, p: `Bedankt voor je inschrijving. Met deze code krijg je ${PCT}% korting op je bestelling. Vul hem in bij het afrekenen.`, b: 'Bekijk de kits', f: 'Je krijgt deze mail omdat je je inschreef op travelessentials.shop.' },
  en: { s: `Your ${PCT}% off from TravelEssentials`, h: `Your code: ${CODE}`, p: `Thanks for signing up. This code gives you ${PCT}% off your order. Enter it at checkout.`, b: 'See the kits', f: 'You are receiving this email because you signed up on travelessentials.shop.' },
  fr: { s: `Vos ${PCT} % de réduction chez TravelEssentials`, h: `Votre code : ${CODE}`, p: `Merci pour votre inscription. Ce code vous donne ${PCT} % de réduction sur votre commande. Saisissez-le au paiement.`, b: 'Voir les trousses', f: 'Vous recevez cet e-mail car vous vous êtes inscrit sur travelessentials.shop.' }
};
const welcomeHtml = t => `<div style="background:#F3ECE3;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:480px;margin:0 auto;background:#111;color:#fff;border-radius:16px;padding:36px 28px;text-align:center">
    <p style="margin:0;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#D9B36A">TravelEssentials</p>
    <h1 style="margin:14px 0 0;font-size:30px;line-height:1.1">${t.h}</h1>
    <p style="margin:16px 0 0;font-size:15px;line-height:1.6;color:#ddd">${t.p}</p>
    <a href="${SITE}/shop.html" style="display:inline-block;margin-top:24px;padding:14px 28px;border-radius:999px;background:#D9B36A;color:#111;font-size:13px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;text-decoration:none">${t.b}</a>
  </div>
  <p style="max-width:480px;margin:16px auto 0;font-size:12px;color:#666;text-align:center">${t.f}</p>
</div>`;

/* ontvangstbevestiging van een herroeping, in de taal van de klant (wettelijk: bevestigen op een duurzame drager) */
const RETOUR_OK = {
  nl: { s: r => `We hebben je herroeping ontvangen (${r})`, h: 'Je herroeping is ontvangen', p: r => `Bedankt. We hebben je herroeping goed ontvangen, met referentie <b>${r}</b>. We sturen je het retouradres. Stuur de ongeopende kit(s), met alle verzegelingen intact, uiterlijk 14 dagen na je melding terug en bewaar je verzendbewijs. Je krijgt je geld terug binnen 14 dagen na je melding, via dezelfde betaalmethode; we mogen wachten tot we de kit(s) terug hebben of je verzendbewijs gezien hebben.`, k: 'Je gegevens', f: 'Vragen? Antwoord gewoon op deze mail.' },
  en: { s: r => `We have received your withdrawal (${r})`, h: 'Your withdrawal has been received', p: r => `Thank you. We have received your withdrawal, reference <b>${r}</b>. We will send you the return address. Send the unopened kit(s), with all seals intact, back no later than 14 days after notifying us and keep your proof of shipment. You get your money back within 14 days of notifying us, using the same payment method; we may wait until we have the kit(s) back or have seen your proof of shipment.`, k: 'Your details', f: 'Questions? Just reply to this email.' },
  fr: { s: r => `Nous avons reçu votre rétractation (${r})`, h: 'Votre rétractation a été reçue', p: r => `Merci. Nous avons bien reçu votre rétractation, référence <b>${r}</b>. Nous vous enverrons l'adresse de retour. Renvoyez le(s) kit(s) non ouvert(s), avec tous les scellés intacts, au plus tard 14 jours après votre notification et conservez votre preuve d'envoi. Vous êtes remboursé dans les 14 jours suivant votre notification, par le même moyen de paiement ; nous pouvons attendre d'avoir récupéré le(s) kit(s) ou d'avoir vu votre preuve d'envoi.`, k: 'Vos données', f: 'Des questions ? Répondez simplement à cet e-mail.' }
};

/* rem: per IP en per route maximaal 5 verzoeken per 10 minuten */
const hits = new Map();
const limited = key => {
  const now = Date.now(), list = (hits.get(key) || []).filter(t => now - t < 6e5);
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
};

/* de chat mag vaker: maximaal 30 berichten per 10 minuten per IP */
const chatHits = new Map();
const chatLimited = key => {
  const now = Date.now(), list = (chatHits.get(key) || []).filter(t => now - t < 6e5);
  list.push(now); chatHits.set(key, list);
  if (chatHits.size > 5000) chatHits.clear();
  return list.length > 30;
};

const SYSTEM = `Je bent de klantenservice-assistent van TravelEssentials, op de website travelessentials.shop.
Je helpt bezoekers met vragen over de kits, de inhoud, prijzen, bestellen, verzending, retourneren en de regels voor handbagage.

Regels:
- Antwoord in de taal waarin de bezoeker schrijft (Nederlands, Engels, Frans of een andere taal).
- Antwoord kort en vriendelijk: meestal 1 tot 4 zinnen, of een korte opsomming als iemand naar de inhoud vraagt. Spreek de bezoeker aan met "je" (Engels: "you", Frans: "vous").
- Gebruik alleen de informatie hieronder. Verzin nooit prijzen, producten, kortingscodes, levertijden of voorwaarden die er niet staan.
- Je kan geen bestellingen opzoeken, wijzigen of annuleren en hebt geen toegang tot klantgegevens. Bij vragen over een specifieke bestelling, een probleem met een pakket of iets wat je niet weet: verwijs naar het contactformulier https://www.travelessentials.shop/contact.html of contact@travelessentials.shop, en vraag hen hun bestelnummer te vermelden.
- Help de bezoeker kiezen: vraag desnoods kort voor wie de kit is en hoe lang ze weg zijn, en raad dan een kit of duo aan met een link naar https://www.travelessentials.shop/shop.html.
- Geef geen medisch advies (bv. over huidproblemen of allergieën): verwijs voor ingrediënten naar contact@travelessentials.shop en voor medische vragen naar een arts of apotheker.
- Over regels op luchthavens: geef de algemene regel en zeg erbij dat de bezoeker de regels van zijn luchthaven of luchtvaartmaatschappij best nakijkt.
- Vragen die niets met TravelEssentials of reizen te maken hebben, beantwoord je niet: zeg vriendelijk dat je alleen helpt met vragen over TravelEssentials.
- Vraag nooit naar betaalgegevens, wachtwoorden of andere gevoelige gegevens.
- Schrijf platte tekst. Gebruik geen markdown-koppen of vette tekst; een opsomming met "- " mag. Zet een link voluit als volledig adres, op de plaats van de naam van de pagina in je zin. De website vervangt het adres vanzelf door een nette naam: https://www.travelessentials.shop/contact.html wordt "het contactformulier", /shop.html "de shop", /verzending.html "verzending en track & trace", /retour.html "het retourformulier", /verkooppunten.html "onze verkooppunten", /b2b.html "de pagina voor bedrijven", /faq.html "de veelgestelde vragen". Schrijf dus bv. "Stuur ons een bericht via https://www.travelessentials.shop/contact.html." en niet "via ons contactformulier: https://...". Schrijf nooit zelf bestandsnamen zoals contact.html.

Informatie over TravelEssentials:
${KENNIS}`;

const chat = async b => {
  const list = Array.isArray(b.messages) ? b.messages.slice(-12) : [];
  const messages = list
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map(m => ({ role: m.role, content: m.content.trim().slice(0, 1500) }));
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== 'user') return [400, { error: 'messages' }];
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': AI_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: AI_MODEL, max_tokens: 600, system: SYSTEM, messages })
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.error('anthropic', r.status, JSON.stringify(j).slice(0, 500)); return [502, { error: 'ai' }]; }
  const reply = (j.content || []).filter(c => c.type === 'text').map(c => c.text).join('\n').trim();
  return reply ? [200, { ok: true, reply }] : [502, { error: 'ai' }];
};

const send = (res, code, obj, origin) => {
  const h = { 'Content-Type': 'application/json', Vary: 'Origin' };
  if (okOrigin(origin)) { h['Access-Control-Allow-Origin'] = origin; h['Access-Control-Allow-Methods'] = 'POST, OPTIONS'; h['Access-Control-Allow-Headers'] = 'Content-Type'; h['Access-Control-Max-Age'] = '86400'; }
  res.writeHead(code, h); res.end(obj ? JSON.stringify(obj) : '');
};

/* ---------- de routes: elk geeft { status, body } terug ---------- */
const ROUTES = {
  async '/subscribe'(b) {
    const email = String(b.email || '').trim().toLowerCase();
    if (!isMail(email)) return [400, { error: 'email' }];
    const lang = WELCOME[b.lang] ? b.lang : 'nl';
    const seg = await segmentId();
    const r = await resend('POST', seg ? `/audiences/${seg}/contacts` : '/contacts', { email, unsubscribed: false });
    if (!r.ok && r.status !== 409) { console.error('resend contact', r.status, JSON.stringify(r.data)); return [502, { error: 'resend' }]; }
    let mailed = false;
    if (FROM && b.source === 'kras-pop-up') mailed = await mail({ to: [email], subject: WELCOME[lang].s, html: welcomeHtml(WELCOME[lang]) });
    return [200, { ok: true, mailed }];
  },

  async '/contact'(b) {
    const d = { name: clean(b.name, 120), email: clean(b.email, 254).toLowerCase(), order: clean(b.order, 40), subject: clean(b.subject, 120) || 'Bericht', message: clean(b.message, 5000) };
    if (!d.name || !isMail(d.email) || !d.message) return [400, { error: 'fields' }];
    const rows = [['Naam', d.name], ['E-mail', d.email], ['Bestelnummer', d.order], ['Onderwerp', d.subject], ['Taal', b.lang], ['Bericht', d.message]];
    const ok = await mail({ to: [TO], reply_to: d.email, subject: oneLine(`Contact: ${d.subject} – ${d.name}`),
      html: shell('Nieuw bericht via de website', table(rows), 'Antwoord op deze mail om de klant rechtstreeks te antwoorden.'), text: text(rows) });
    return ok ? [200, { ok: true }] : [502, { error: 'resend' }];
  },

  async '/b2b'(b) {
    const d = { company: clean(b.company, 160), name: clean(b.name, 120), email: clean(b.email, 254).toLowerCase(), phone: clean(b.phone, 40), kit: clean(b.kit, 80), qty: clean(b.qty, 80), message: clean(b.message, 5000) };
    if (!d.company || !d.name || !isMail(d.email) || !d.message) return [400, { error: 'fields' }];
    const rows = [['Bedrijf', d.company], ['Naam', d.name], ['E-mail', d.email], ['Telefoon', d.phone], ['Kit', d.kit], ['Aantal', d.qty], ['Taal', b.lang], ['Aanvraag', d.message]];
    const ok = await mail({ to: [TO], reply_to: d.email, subject: oneLine(`B2B-aanvraag: ${d.company} (${d.qty || '?'})`),
      html: shell('Nieuwe B2B-aanvraag', table(rows), 'Antwoord op deze mail om de aanvrager rechtstreeks te antwoorden.'), text: text(rows) });
    return ok ? [200, { ok: true }] : [502, { error: 'resend' }];
  },

  async '/retour'(b) {
    const d = { bestelnummer: clean(b.bestelnummer, 40), producten: clean(b.producten, 500), besteld_op: clean(b.besteld_op, 20), ontvangen_op: clean(b.ontvangen_op, 20), naam: clean(b.naam, 120), email: clean(b.email, 254).toLowerCase(), adres: clean(b.adres, 500), reden: clean(b.reden, 3000) };
    if (!d.bestelnummer || !d.producten || !d.ontvangen_op || !d.naam || !isMail(d.email) || !d.adres) return [400, { error: 'fields' }];
    const lang = RETOUR_OK[b.lang] ? b.lang : 'nl', t = RETOUR_OK[lang];
    const ref = 'R' + Date.now().toString(36).toUpperCase().slice(-6);
    const datum = new Date().toISOString().slice(0, 10);
    const rows = [['Referentie', ref], ['Bestelnummer', d.bestelnummer], ['Producten', d.producten], ['Besteld op', d.besteld_op], ['Ontvangen op', d.ontvangen_op], ['Naam', d.naam], ['E-mail', d.email], ['Adres', d.adres], ['Reden', d.reden], ['Ingediend op', datum], ['Taal', lang]];
    const ok = await mail({ to: [TO], reply_to: d.email, subject: oneLine(`Herroeping ${ref}: bestelling ${d.bestelnummer} – ${d.naam}`),
      html: shell('Nieuwe herroeping via de website', '<p style="margin:0 0 14px">De klant herroept de overeenkomst voor de volgende producten.</p>' + table(rows)), text: text(rows) });
    if (!ok) return [502, { error: 'resend' }];
    const customerRows = rows.filter(([k]) => k !== 'Taal');
    const confirmed = await mail({ to: [d.email], reply_to: TO, subject: t.s(ref),
      html: shell(t.h, `<p style="margin:0 0 16px">${t.p(esc(ref))}</p><p style="margin:0 0 6px;font-weight:bold">${t.k}</p>` + table(customerRows), t.f) });
    return [200, { ok: true, ref, confirmed }];
  }
};

http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const path = req.url.split('?')[0];
  if (req.method === 'GET' && (path === '/' || path === '/health')) return send(res, 200, { ok: true, resend: !!KEY, from: !!FROM, to: TO, chat: !!AI_KEY, chatKey: AI_KEY_SHAPE, chatKeyLength: AI_KEY.length }, origin);
  if (path === '/chat') {
    if (req.method === 'OPTIONS') return send(res, okOrigin(origin) ? 204 : 403, null, origin);
    if (req.method !== 'POST') return send(res, 405, { error: 'method' }, origin);
    if (!okOrigin(origin)) return send(res, 403, { error: 'origin' }, origin);
    if (!AI_KEY) return send(res, 503, { error: 'not_configured' }, origin);
    const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
    if (chatLimited(ip)) return send(res, 429, { error: 'slow_down' }, origin);
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 30000) return send(res, 413, { error: 'too_large' }, origin); }
    let b; try { b = JSON.parse(raw); } catch (e) { return send(res, 400, { error: 'json' }, origin); }
    if (!b || typeof b !== 'object') return send(res, 400, { error: 'json' }, origin);
    try { const [code, body] = await chat(b); return send(res, code, body, origin); }
    catch (e) { console.error('/chat', e.message); return send(res, 502, { error: 'ai' }, origin); }
  }
  const route = Object.prototype.hasOwnProperty.call(ROUTES, path) && ROUTES[path];
  if (!route) return send(res, 404, { error: 'not_found' }, origin);
  if (req.method === 'OPTIONS') return send(res, okOrigin(origin) ? 204 : 403, null, origin);
  if (req.method !== 'POST') return send(res, 405, { error: 'method' }, origin);
  if (!okOrigin(origin)) return send(res, 403, { error: 'origin' }, origin);
  if (!KEY || (path !== '/subscribe' && !FROM)) return send(res, 503, { error: 'not_configured' }, origin);
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip + path)) return send(res, 429, { error: 'slow_down' }, origin);

  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 20000) return send(res, 413, { error: 'too_large' }, origin); }
  let b; try { b = JSON.parse(raw); } catch (e) { return send(res, 400, { error: 'json' }, origin); }
  if (!b || typeof b !== 'object') return send(res, 400, { error: 'json' }, origin);
  /* honeypot: een verborgen veld dat alleen spambots invullen. Doe alsof het lukte. */
  if (b.website) return send(res, 200, { ok: true }, origin);

  try {
    const [code, body] = await route(b);
    return send(res, code, body, origin);
  } catch (e) {
    console.error(path, e.message);
    return send(res, 502, { error: 'resend' }, origin);
  }
}).listen(process.env.PORT || 8787, () => console.log('api op poort ' + (process.env.PORT || 8787) + ' · chatsleutel: ' + AI_KEY_SHAPE));
