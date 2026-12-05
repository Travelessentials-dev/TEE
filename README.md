# TravelEssentials website

Statische site (HTML, CSS, JS) met een kleine Node-server (`server.js`) zodat Railway hem kan serveren.

## Lokaal bekijken

```bash
npm start
# open http://localhost:3000
```

## Railway

Railway bouwt automatisch na elke push naar `main`:
- start-commando: `npm start` (uit `package.json`)
- poort: Railway geeft `PORT` mee, de server gebruikt die

## Nieuwsbrief-API

`api/` is een aparte service (inschrijvingen naar Resend). Die draai je als tweede Railway-service met **Root Directory** `api` en de variabele `RESEND_API_KEY`.
