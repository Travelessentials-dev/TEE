# TravelEssentials: ontwerpspec shop en duo-pagina's

Richting: **de inhoud is het ontwerp**. Een doorzichtige tas verkoopt zich doordat je alles in één blik ziet. De shop en de duo-pagina's doen hetzelfde.

## Onderwerp
Een gevulde, doorzichtige toilettas voor de handbagage. Bezoekers willen weten: wat zit erin, voor wie is het, wat kost het. De foto's van het merk zijn buiten genomen, aan zee bij schemering; daar komt de extra kleur vandaan.

## Palet
| Naam | Hex | Rol |
|---|---|---|
| Zand | `#F3ECE3` | header, zachte vlakken (bestaand) |
| Papier | `#FFFFFF` | hoofdvlak (bestaand) |
| Inkt | `#111111` | tekst, knoppen (bestaand) |
| Zee | `#15293B` | alles wat een duo is: duo-kaarten en de paklijst |
| Goud | `#D9B36A` | kleine labels op Zee (uit het logo) |
| Groen | `#2F6B3F` | alleen besparing (bestaand) |

Zee is de enige nieuwe kleur en betekent altijd "twee kits".

## Typografie
- Titels: Bebas Neue, hoofdletters (zoals op de rest van de site, nu ook op de shop).
- Tekst en productnamen: Figtree 400 tot 700.

## Pagina-architectuur
Shop: het eerste scherm toont meteen de vier losse kits met prijs en inhoud. Daaronder een eigen blok voor de duo's. De vergelijking is bovenaan bereikbaar via één knop.
Duo-pagina: koopblok met de samenstelling van de duo, daaronder de paklijst als hoofdmoment.

## Layoutprimitief
**De paklijst in twee kolommen.** Links de ene kit, rechts de andere, een naad met een plus ertussen. Klein op de duo-kaart in de shop, groot op de duo-pagina. Bij een 2×-duo één lijst naast een grote "2×".

## Signatuur
De duo-paklijst op Zee: twee lijsten naast elkaar waarin je per persoon elk product met merk en inhoud leest.

## Motion
Eén moment: de twee kolommen van de paklijst schuiven in wanneer het blok in beeld komt. Het schaaleffect op de shopkaarten is weg. `prefers-reduced-motion` zet het inschuiven uit.

## Bewuste keuzes tegenover de slop-catalogus
- Zand en hoofdletters blijven: het is het bestaande merk, niet nieuw gekozen.
- Geen icoonkaarten meer op duo-pagina's: de 24 tijdelijke icoontjes zijn vervangen door tekst met merk en inhoud.
- Geen nagemaakte productfoto's. Zodra er echte foto's van de inhoud zijn, komen die naast de lijst.
