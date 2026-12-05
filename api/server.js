/* TravelEssentials: inschrijvingen van de website naar Resend.
   Eén route: POST /subscribe  { email, source, lang }
   De Resend-sleutel staat alleen hier, als omgevingsvariabele, nooit in de browser.

   Variabelen:
     RESEND_API_KEY     verplicht
     RESEND_SEGMENT_ID  optioneel: de lijst waarin contacten komen (anders de eerste lijst van het account)
     RESEND_FROM        optioneel: afzender, bv. "TravelEssentials <hallo@travelessentials.shop>".
                        Alleen als dit is ingevuld (en het domein in Resend geverifieerd is) gaat er een welkomstmail uit.
     PROMO_CODE         optioneel: code in de welkomstmail (standaard WELKOM10)
     PROMO_PCT          optioneel: percentage in de welkomstmail (standaard 10)
     ALLOWED_ORIGINS    optioneel: extra toegestane sites, gescheiden door komma's */
const http = require('http');

const KEY = process.env.RESEND_API_KEY || '';
const FROM = process.env.RESEND_FROM || '';
const CODE = process.env.PROMO_CODE || 'WELKOM10';
const PCT = process.env.PROMO_PCT || '10';
const SITE = 'https://www.travelessentials.shop';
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

let segment = process.env.RESEND_SEGMENT_ID || '';
const segmentId = async () => {
  if (segment) return segment;
  const r = await resend('GET', '/audiences');
  segment = (r.data.data && r.data.data[0] && r.data.data[0].id) || '';
  return segment;
};

const MAIL = {
  nl: { s: `Je ${PCT}% korting van TravelEssentials`, h: `Je code: ${CODE}`, p: `Bedankt voor je inschrijving. Met deze code krijg je ${PCT}% korting op je bestelling. Vul hem in bij het afrekenen.`, b: 'Bekijk de kits', f: 'Je krijgt deze mail omdat je je inschreef op travelessentials.shop.' },
  en: { s: `Your ${PCT}% off from TravelEssentials`, h: `Your code: ${CODE}`, p: `Thanks for signing up. This code gives you ${PCT}% off your order. Enter it at checkout.`, b: 'See the kits', f: 'You are receiving this email because you signed up on travelessentials.shop.' },
  fr: { s: `Vos ${PCT} % de réduction chez TravelEssentials`, h: `Votre code : ${CODE}`, p: `Merci pour votre inscription. Ce code vous donne ${PCT} % de réduction sur votre commande. Saisissez-le au paiement.`, b: 'Voir les trousses', f: 'Vous recevez cet e-mail car vous vous êtes inscrit sur travelessentials.shop.' }
};
const mailHtml = t => `<div style="background:#F3ECE3;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#111">
  <div style="max-width:480px;margin:0 auto;background:#111;color:#fff;border-radius:16px;padding:36px 28px;text-align:center">
    <p style="margin:0;font-size:11px;letter-spacing:3px;text-transform:uppercase;color:#D9B36A">TravelEssentials</p>
    <h1 style="margin:14px 0 0;font-size:30px;line-height:1.1">${t.h}</h1>
    <p style="margin:16px 0 0;font-size:15px;line-height:1.6;color:#ddd">${t.p}</p>
    <a href="${SITE}/shop.html" style="display:inline-block;margin-top:24px;padding:14px 28px;border-radius:999px;background:#D9B36A;color:#111;font-size:13px;font-weight:bold;letter-spacing:1px;text-transform:uppercase;text-decoration:none">${t.b}</a>
  </div>
  <p style="max-width:480px;margin:16px auto 0;font-size:12px;color:#666;text-align:center">${t.f}</p>
</div>`;

/* eenvoudige rem: 5 inschrijvingen per IP per 10 minuten */
const hits = new Map();
const limited = ip => {
  const now = Date.now(), list = (hits.get(ip) || []).filter(t => now - t < 6e5);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 5;
};

const send = (res, code, obj, origin) => {
  const h = { 'Content-Type': 'application/json', Vary: 'Origin' };
  if (okOrigin(origin)) { h['Access-Control-Allow-Origin'] = origin; h['Access-Control-Allow-Methods'] = 'POST, OPTIONS'; h['Access-Control-Allow-Headers'] = 'Content-Type'; h['Access-Control-Max-Age'] = '86400'; }
  res.writeHead(code, h); res.end(obj ? JSON.stringify(obj) : '');
};

http.createServer(async (req, res) => {
  const origin = req.headers.origin || '';
  const path = req.url.split('?')[0];
  if (req.method === 'GET' && (path === '/' || path === '/health')) return send(res, 200, { ok: true, resend: !!KEY, mail: !!FROM }, origin);
  if (path !== '/subscribe') return send(res, 404, { error: 'not_found' }, origin);
  if (req.method === 'OPTIONS') return send(res, okOrigin(origin) ? 204 : 403, null, origin);
  if (req.method !== 'POST') return send(res, 405, { error: 'method' }, origin);
  if (!okOrigin(origin)) return send(res, 403, { error: 'origin' }, origin);
  if (!KEY) return send(res, 503, { error: 'not_configured' }, origin);
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  if (limited(ip)) return send(res, 429, { error: 'slow_down' }, origin);

  let raw = '';
  for await (const c of req) { raw += c; if (raw.length > 2000) return send(res, 413, { error: 'too_large' }, origin); }
  let b; try { b = JSON.parse(raw); } catch (e) { return send(res, 400, { error: 'json' }, origin); }
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) return send(res, 400, { error: 'email' }, origin);
  const lang = MAIL[b.lang] ? b.lang : 'nl';

  try {
    const seg = await segmentId();
    const r = await resend('POST', seg ? `/audiences/${seg}/contacts` : '/contacts', { email, unsubscribed: false });
    if (!r.ok && r.status !== 409) { console.error('resend contact', r.status, JSON.stringify(r.data)); return send(res, 502, { error: 'resend' }, origin); }
    let mailed = false;
    if (FROM && b.source === 'kras-pop-up') {
      const m = await resend('POST', '/emails', { from: FROM, to: [email], subject: MAIL[lang].s, html: mailHtml(MAIL[lang]) });
      mailed = m.ok;
      if (!m.ok) console.error('resend mail', m.status, JSON.stringify(m.data));
    }
    return send(res, 200, { ok: true, mailed }, origin);
  } catch (e) {
    console.error('subscribe', e.message);
    return send(res, 502, { error: 'resend' }, origin);
  }
}).listen(process.env.PORT || 8787, () => console.log('api op poort ' + (process.env.PORT || 8787)));
