"""Maakt kit/<kit>.html: een kopie van product.html met titel, beschrijving, canonical en deelfoto van die kit.
De server (Caddyfile) toont product.html?kit=<kit> uit dat bestand, zodat WhatsApp, Facebook en Google
per kit de juiste titel en foto zien. Draai dit na elke aanpassing aan product.html:  python3 tools/kitpaginas.py"""
import os, re
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMES = {'her': 'Her Essentials', 'him': 'His Essentials', 'her-premium': 'Her Premium', 'his-premium': 'His Premium',
         'travel-couple': 'The Travel Couple', 'premium-couple': 'The Premium Couple', 'his-duo': 'His Essentials Duo', 'her-premium-duo': 'Her Premium Duo'}
DESC = {
 'her': 'Her Essentials: doorzichtige toilettas voor haar, al gevuld met 9 producten in reisformaat. Klaar voor je handbagage. €29,95.',
 'him': 'His Essentials: doorzichtige toilettas voor hem, al gevuld met 8 producten in reisformaat. Klaar voor je handbagage. €24,95.',
 'her-premium': 'Her Premium: onze meest complete kit voor haar, 13 producten in reisformaat in een doorzichtige toilettas. €39,95.',
 'his-premium': 'His Premium: de meest complete kit voor hem, 11 producten in reisformaat in een doorzichtige toilettas. €34,95.',
 'travel-couple': 'The Travel Couple: Her Essentials en His Essentials samen, voor jullie twee op dezelfde reis. €51,90 in plaats van €54,90.',
 'premium-couple': 'The Premium Couple: Her Premium en His Premium samen, onze meest complete set. €59,90 in plaats van €74,90.',
 'his-duo': 'His Essentials Duo: 2× His Essentials, voor twee vrienden op reis. €45,90 in plaats van €49,90.',
 'her-premium-duo': 'Her Premium Duo: 2× Her Premium, voor vriendinnen of moeder en dochter. €64,95 in plaats van €79,90.'}
def head(k):
    url = f'https://www.travelessentials.shop/product.html?kit={k}'
    n, d = NAMES[k], DESC[k]
    return f'''<!--KIT-HEAD-->
<title>{n} | TravelEssentials</title>
<meta name="description" content="{d}">
<link rel="canonical" href="{url}">
<link rel="alternate" hreflang="nl-BE" href="{url}">
<link rel="alternate" hreflang="en" href="{url}&amp;lang=en">
<link rel="alternate" hreflang="x-default" href="{url}">
<meta property="og:type" content="product">
<meta property="og:site_name" content="TravelEssentials">
<meta property="og:locale" content="nl_BE">
<meta property="og:locale:alternate" content="en_GB">
<meta property="og:title" content="{n} | TravelEssentials">
<meta property="og:description" content="{d}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="https://www.travelessentials.shop/assets/img/og/og-{k}.jpg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<!--/KIT-HEAD-->'''
src = open(os.path.join(ROOT, 'product.html'), encoding='utf-8').read()
pat = re.compile(r'<!--KIT-HEAD-->.*?<!--/KIT-HEAD-->', re.S)
assert pat.search(src), 'markering <!--KIT-HEAD--> ontbreekt in product.html'
src = pat.sub(lambda m: head('her'), src)
open(os.path.join(ROOT, 'product.html'), 'w', encoding='utf-8').write(src)
os.makedirs(os.path.join(ROOT, 'kit'), exist_ok=True)
for k in NAMES:
    open(os.path.join(ROOT, 'kit', k + '.html'), 'w', encoding='utf-8').write(pat.sub(lambda m: head(k), src))
print('kit-pagina\'s gemaakt:', ', '.join(NAMES))
