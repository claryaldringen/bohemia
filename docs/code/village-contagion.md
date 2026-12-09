# Ves – nákazy a sarančata

Mapa kódu – podrobnosti k mechanikám. Pravidla a rozhodnutí: [disasters.md](../design/disasters.md)
– Nákazy a sarančata, postup po úlohách v [plánu](../superpowers/plans/2026-12-04-plagues.md).
Sekce přibývají s úlohami plánu: čísla a vlny (Úloha 1), stav a seed nákaz (Úloha 2), dobytčí mor
ve vsi, mor ve vsi, nositelé moru, zpráva o moru, zavřená ves, sarančata, rozhraní a scéna.

## Čísla

- **`rules-contagion.ts`** – jediné místo čísel nákaz, každé s odkazem na disasters.md, Martinovu
  odpověď nebo Rozhodnutí plánu (bod 1):
  - `CATTLE_PLAGUE` – mapa jednou za `mapYears` = 40 let, vlna `mapsPerDay` = 1 mapu za den,
    zamoření `infestedDays` = 60 dní, nákaza ohrady v prvních `infectWithinDays` = 30 dnech,
    přes plot do `penSpreadM` = 50 m, úhyn `deathShare` = 80 % za `deathDays` = 21 dní, skot na
    seně `warnDays` = 1 den předem. **Doladěno testem četnosti** (návrh Clauda): poloměr vlny
    `radiusMaps` 20–220 map, `radiusSkew` = 2 (poloměr = min + (max − min) × los², malé vlny
    častěji – jinak by okraj světa zažil mor řidčeji než střed), `wavesPerYear` = 0,0868 (≈ vlna
    za 11,5 roku, průměrná zamoří ≈ 29 % map uvnitř hranice; do 9. 12. 2026 0,0711 při vstupu
    z kruhu 100 map – rámec 115 map viz Vlny).
  - `PLAGUE` – vlna do světa `waveChance` = 1/100 ročně, nakažená `caravanShare` = čtvrtina
    karavan roku vlny, nositel nese mor `carryDays` = 30 dní; ve vsi `nearM` = 30 m s šancí
    `nearChance` = 0,5, jinak `farChance` = 0,1 (knoflík kalibrace – Úloha 4), úmrtí
    `deathChance` = 0,35, nemoc `sickDays` = 14 dní (karanténa zavřené vsi trvá do otevření – plán
    hlídek, Úloha 6), zpráva do `newsMaps` = 3 map, správce otevře po `reopenDays` = 30 dnech.
  - `LOCUSTS` – nálet do světa `worldChance` = 1/50 ročně, na mapu sedne s `landChance` = 1/3,
    táhne `mapsPerDay` = 10 map za den, přílet v okně `arrival` 15. 7. – 15. 9., sežere za
    `eatDays` = 2 dny (`loss` obilí, louky a pastva 80 %, ovoce a hrozny 50 %; pastva do
    `pastureUntil` = 31. 10. – Úloha 5); líhně `hatch`
    1. 5. – 30. 6. (škoda 60 %, vybití 1 čd/ha, slepice do 100 m ×0,5, zbytek sedne znovu
       v okně `relaunch` 1. – 31. 7. – Úloha 12), nejvýš `maxYears` = 3.
  - Okna dnů jsou `DayWindow` (`from` / `to` jako `MonthDay`, obě včetně) – ne `WindowSegment`
    (ten je v měsících).
- **`types-contagion.ts`** – `ContagionMap` (seed nákaz a políčko mapy – kopie ve vsi, stav vsi
  přidá Úloha 2), `CattlePlagueWave` (`start`, `entry`, `radius`), `LocustSwarm` (`year`, `side`,
  `start`), `LocustSide`. Zatím se neexportují z `index.ts` (přidá Úloha 2).

## Vlny

`contagion-waves.ts` – čisté funkce seedu nákaz světa a políčka mapy, vzor `yearWeather`
a `yearTornadoes`. Seed nákaz zná jen server (vzor `cellWeatherSeed`), takže vlny se počítají jen
tam. **Rámec hranice** (plán 2026-12-09-mountain-border, Úloha 5; world-skeleton.md – Hranice po
horách, Rozhodnutí plánu 12): ves nese jen seed nákaz (`ContagionMap`), ne seed světa, takže tvar
hranice po horách nezná – vlny běží v kruhu `WORLD_BORDER.frameMaps` = 115 map (největší poloměr
vnitřku; `insideFrame` – x² + y² ≤ 115²), který vnitřek každého světa obsahuje. Políčko za rámcem
nikdy nic nedostane; vsi leží jen uvnitř hranice, tedy v rámci. Stav vsi se nemění, bez převodu. Mimo roky běhu světa (500–1499) vlny nejsou. Náhoda `createRandom` ze
`deriveSeed(seed, štítek + rok)` (štítky cattle, plague, plague-caravan, locusts, locust-land),
pevné pořadí losů; paměť v modulu (nejvýš 4096 položek, jen zmrazené výsledky) pro vlny dobytčího moru a nálety.

- **Dobytčí mor** – `cattlePlagueWaves(seed, year)`: počet vln (celá část `wavesPerYear` jistě,
  zbytek losem), pak každá vlna den roku, úhel vstupu a poloměr. Vstup = políčko kružnice rámce
  pod úhlem (`borderCell` – `detCos`, `detSin`, oříznuté k nule – vždy v rámci; na hranici po
  horách nebo za ní). `cattleWaveWindow(wave, cell)`
  – mapa ve vzdálenosti `dx² + dy² ≤ r²` je zamořená od `start + ⌊isqrt(dx² + dy²) ÷ mapsPerDay⌋`
  na `infestedDays` (`InfestedWindow { from, until }`, `until` je první den bez zamoření).
  `cattlePlagueAt(seed, cell, day)` projde vlny letošní a loňské (vlna přejde rámec nejvýš za 230
  dní + 60 dní zamoření) a vrátí okno, které obsahuje den (při souběhu dřívější).
  `cattlePlagueNear(seed, cell, day)` – reakce vesničanů: zamoří-li vlna vlastní mapu, okno od
  `warnDays` před příchodem do konce zamoření vlastní mapy; dosáhne-li jen na sousední mapu
  (okraj vlny, 8 sousedů `GRID_STEPS`), po dobu zamoření sousedních map. Hledá i ve vlnách
  příštího roku (vlna 1. 1. – varování 31. 12.).
- **Mor** – `plagueWaveYear(seed, year)` – rok vlny s šancí `waveChance` (mezery se liší);
  `isPlagueCaravan(seed, key, year)` – v roce vlny karavana s klíčem `caravan:<rok>:<i>` s šancí
  `caravanShare` (los podle klíče), jindy nikdy.
- **Sarančata** – `locustSwarm(seed, year)`: tři losy vždy (nálet, strana, den); `start` tak, aby
  čelo přeletělo rámec (230 map ÷ 10 = 23 dní) uvnitř okna `arrival`.
  `locustLanding(seed, cell, year)` – přílet `start + ⌊vzdálenost od strany rámce ÷ mapsPerDay⌋`
  (`sideDistance` – ves 112 map od středu doletí po startu, ne před ním), sedne s šancí
  `landChance` (los podle roku a políčka), jinak null.
- **Test** (`contagion-waves.test.ts`, < 1 s): svět běží 1000 let, proto víc seedů po 1000 letech
  – dobytčí mor přes 4 · 10⁴ let průměr 1 : 40 ± 10 % přes vnitřek hranice po horách tří světů
  (`maskCoverage` – průnik kruhu vlny s maskou po sloupcích; vychází 1 : 40,0–40,2),
  9 vzorových políček (střed, polovina a okraj rámce ve 4 směrech) 1 : 27 – 1 : 60 (vychází
  střed ≈ 1 : 38, hranice 100 map od středu ≈ 1 : 41, okraj rámce ≈ 1 : 44); vlna mapu za den,
  zamoření 60 dní, varování den předem, okraj vlny přes souseda; mor 1 : 100 ± 10 % (10⁶ let),
  čtvrtina karavan ± 2 %; sarančata do světa 1 : 50 ± 10 %, na mapu 1 : 150 ± 15 %, přílet
  v okně, ves 112 map od středu; stejný seed = stejné vlny i po vyprázdnění paměti; políčko za
  rámcem nic.

## Stav

Všechny části jsou volitelné a chybí, dokud se nepoužijí (klíč jen s hodnotou, po konci `delete`) –
ves bez nich simuluje bit po bitu jako dřív. Typy v `types/types-contagion.ts`, rozcestník
`types/index.ts`.

- **`VillageState.contagion`** (`ContagionMap { seed, x, y }`) – kopie seedu nákaz a políčka mapy
  (Seed nákaz níž). Klientovi se nikdy neposílá (`buildVillageView` ho nepředává – test
  `village-view.test.ts`).
- **`cattlePlague`** (`CattlePlagueState`) – vlna dobytčího moru na mapě: `from`/`until` (den
  příchodu, první den bez zamoření), `infectDay` (ohrada → den nákazy z pastvy, los při příchodu;
  klientovi se neposílá), `sick` (nakažené ohrady – den nákazy, krávy a voli na začátku), `dead`
  (uhynulo za vlnu).
- **`plague`** (`PlagueState`) – mor ve vsi: `since`, `source` (`PlagueSource` – karavana, trh,
  kovář, hosté, vojsko, výjezd, osadníci, zajatci, vynucený), `fromName`, `sick` (obydlí → den
  konce nemoci), `done` (obydlí, která mor prodělala), `dead`.
- **`plagueNews`** (`PlagueNews[]`) – zprávy o moru z doby pošty do 3 map, jen ve vsi uložené před 9. 12. 2026 (převod `plague-news-tidings` je přesune do `tidings` – Zpráva o moru); **`closed`**
  (`VillageClosed { since, by }`) – zavřená ves; **`locusts`** (`LocustState`) – sarančata na mapě
  (`firstYear`, `landedDay`, `share`, `hatch`).
- **Člověk** – `Person.plagueUntil` (nemocný do dne bez něj), `Person.plagueDeathDay` (den úmrtí ze
  seedu); `AwayKind` `'quarantine'` (vlastní lidé za zavřenou vsí).
- **Kronika** – `death.cause` `'plague'`; druhy `cattle-plague` (`from`, `cows`, `oxen` – jeden
  zápis za vlnu), `plague` (`source`, `fromName`), `plague-ended` (`dead`), `locusts` (`partIds`,
  `meadowShare`, `fruitShare`), `locust-hatch` (`done`, `loss`), `village-closed` / `village-opened`
  (`by`). Texty ve webu zatím stručné (`chronicleText`), podle disasters.md je doplní Úloha 15.
- **Pohromy** – `PartDisasterLosses.locusts` (díl → podíl sežrané úrody), vynucení
  `DisasterState.override.cattlePlague` (den → vlna na mapě), `.plague` (den → id obydlí),
  `.locusts` (den → roj sedne) – i bez `contagion`.
- **Kodek** je obecný JSON – zpáteční cestu všech částí hlídá `village-state-codec.test.ts`.

## Seed nákaz

- **`contagionSeed(worldSeed)`** = `deriveSeed(worldSeed, 'contagion')` (`contagion-waves.ts`,
  Rozhodnutí plánu, bod 2) – ze seedu světa jako `cellWeatherSeed`, bez nové tabulky; jen server.
  **`contagionMapAt(worldSeed, cell)`** – kopie pro ves; sídlo bez políčka světa (odříznutý
  nováček) null.
- **Port** `VillageRepository.contagionOf?(settlementId)` (`application/villages.ts`) – adaptér DB
  (`village-repository.ts`) z políčka sídla (`gridX`, `gridY`); neznámé sídlo, ne-UUID
  a odříznutý nováček null. Paměť vsí (`village-cache.ts`) ho předává bez paměti. In-memory
  úložiště testů: `InMemoryVillages.withContagion(mapy)`; bez něj (testy jádra, kalibrace) port
  chybí a ves nákazy nemá.
- **Načtení** – `updateVillage` se zeptá jednou za načtení (ne za pokus) a převod `contagion` (konec
  `VILLAGE_MIGRATIONS`, jen načtení) zapíše **`withContagion(state, map)`** (`core/migrations.ts`):
  idempotentní, ves se řídí mapou (jiné políčko nebo seed přepíše), null nemění nic.
- **Založení** – `foundVillageForSettlement` se zeptá portu a `foundedVillageState(…, contagion)`
  dá kopii před dopočtem dne založení (jako `weatherSeed`); první zemnice po cestě
  (`settleJourney`) si nechá kopii vsi na cestě. Ves synů a osadníků (`settleStewardDepartures`,
  odchod) ji dostane při prvním načtení.

## Dobytčí mor

`disasters/cattle-plague.ts` (disasters.md – Dobytčí mor; Rozhodnutí plánu, body 5 a 6). Ves bez
`contagion` a bez vynucení (`disasters.override.cattlePlague`) nic nepočítá a stav nemění.

- **Vlna na mapě** – `cattlePlagueAt` ze seedu nákaz, nebo vynucená (den příchodu → zamoření
  `infestedDays`). **`cattlePlagueNearby(state, day)`** – okno reakce vesničanů: vlastní mapa od
  `warnDays` před příchodem, jen sousední mapa po dobu jejího zamoření (`cattlePlagueNear`), spojené
  s vynucením.
- **Skot na seně** – **`keptCattlePens(state, day)`**: v okně `cattlePlagueNearby` napřed ohrady
  spřežení, pak ohrady skotu (podle id), dokud seno vsi (`villageHayKg`) pokryje jejich kusy
  (`HAY.dailyKg`) na dny do konce okna; první ohrada, na kterou seno nestačí, a všechny za ní se
  pasou. Počítá se jednou za den v `storesAndHerdsDay` před `husbandryDay` (krmení – `feedKeptCattle`,
  `keptCattleHeads`; village-livestock.md – Zima bez sena) a týž seznam dostane `cattlePlagueDay`.
- **Skot bez ohrady** má ve vlně vlastní id: voli bez ohrady `LOOSE_OXEN_PEN` (−1), krávy, které se
  do ohrad nevejdou (`penOccupancy` – zůstanou u domů), `HOMESTEAD_COWS_PEN` (−2). Pasou se vždy,
  nemají místo – sousední ohrady nenakazí ani se od nich nenakazí (návrh Clauda).
- **`cattlePlagueDay(state, day, kept)`** (hned za `husbandryDay`): příchod vlny – `cattlePlague`
  a každé ohradě skotu a spřežení (i −1 a −2) den nákazy z pastvy `from + ⌊los × infectWithinDays⌋`
  (`deriveSeed(seed, 'cattle-plague:' + from + ':' + id)`); ohrada postavená za vlny ho nemá. Pak
  nákaza od ohrad nakažených včera do `penSpreadM` (středy prvních čtverců – `pen.x`, `pen.z`, i na
  seně), nákaza z pastvy v den nákazy – jen ohrada, která se dnes pase (ne držená; v zimě voli
  nikdy, krávy jen bez sněhu – `herdsOnSnow`); ohrada bez kusů se nenakazí. **Úhyn** od dne po
  nákaze `deathDays` dní: krávy `cows × deathShare ÷ deathDays` denně ze stáda (mláďata a kusy na
  porážku poměrně); co ze stáda ubude nebo přibude jinak než morem (telata do výcviku volů,
  porážka, dospělá mláďata), změní nakažené krávy ohrad stejným podílem – `followHerd` podle
  `CattlePlagueState.herd` (krávy po včerejším kroku), takže uhyne 80 % toho, co ze stáda zbylo
  (Úloha 19 – Vlkov), voli po kusech – celkem `round(oxen × deathShare)` rovnoměrně, který ze seedu
  dne (`'cattle-plague-ox:' + den + ':' + id`); kus se zahrabe (bez masa a kůže – Otázka 8).
  **Konec** na konci posledního dne zamoření (`until − 1`), až dohyne poslední nakažená ohrada –
  klíč `delete`.
- **Kronika** – jeden zápis `cattle-plague` za vlnu (`from`), až uhyne první kus; další dny se
  vymění za nový se sečtenými kusy (krávy zaokrouhleně). Vlna bez úhynu zápis nemá.
- **Trh** – `marketStance` s dobytčím morem nablízku (`cattlePlagueNearby`) skot (krávy, mladí
  i vycvičení voli) nenabízí ani neshání.
- **Test** (`cattle-plague.test.ts`): Vlkov-like 40 krav a 8 volů v květnu bez sena → 8 krav
  a 2 voli, nákaza do 30 dní, úhyn krav rovnoměrně 21 dní, úhyn podílem stáda (20 krav do
  výcviku 5. den – zbude 20 % zbytku, mláďata 20 %), jeden zápis kroniky; po seči se senem nic;
  seno jen na voly; ohrada 40 m od nakažené se nakazí i na seně, 120 m ne; den před příchodem
  drží; voli bez ohrady; vlna ze seedu; trh; v simulaci seno ubývá i v létě, dopočet po kouscích
  = vcelku, ves s mapou bez vlny rok bit po bitu jako ves bez nákaz.

## Mor ve vsi

`disasters/plague.ts` (disasters.md – Mor; Rozhodnutí plánu, body 7 a 8). Ves bez `plague` a bez
vynucení (`disasters.override.plague`) nic nepočítá a stav nemění.

- **Domácnost = obydlí** (`dwellingId`), ve kterém je dnes aspoň jeden člověk doma; kdo je pryč
  (`isAway`), mor nechytí ani neroznese (návrh Clauda).
- **`catchPlague(state, day, dwellingIds, source, fromName?)`** – nákaza skupinou lidí: domácnosti
  onemocní zítra (`plague.sick[obydlí] = den + 1 + sickDays` – den onemocnění je `until − sickDays`);
  nemocná ani uzdravená (`plague.done`) v tomtéž moru znovu ne. Ves bez moru dostane `plague`
  a kroniku `plague` (odkud přišel); **zavřená ves** (`closed`) nic. Volají ji nositelé moru (Úlohy
  6–11).
- **`plagueHostDwelling(state, day)`** – hostitel tržního dne: domácnost ze seedu vsi a dne
  (`'plague-host:' + den`), null bez lidí doma.
- **`plagueDay(state, day)`** (ráno za `woundDeathsDay` – village-core.md, Pořadí práce dne):
  vynucený mor dnes (onemocní hned, i v zavřené vsi; bez moru začne se `source: 'forced'`),
  **uzdravení** (`until` ≤ den → `done`, lidem se smažou `plagueUntil` a `plagueDeathDay`),
  **onemocnění** domácností s dnešním dnem onemocnění – obyvatelé doma `plagueUntil = until`
  (nepracují, ale jedí – `isInjured`; village-people.md), každý zemře s šancí `deathChance` (hájení:
  dospělí a starší 0, děti × `LUCKY_CHILD_DEATH_FACTOR`) v den ze seedu od zítřka do konce nemoci
  (`plagueDeathDay`; proud `'plague:' + den + ':' + obydlí`, dva losy na člověka podle id), a
  **šíření** – jeden los na každou zdravou domácnost (vlastní proud každé dvojice
  `'plague-spread:' + den + ':' + z + ':' + na` – nezávisí na pořadí): středy obydlí do `nearM`
  `nearChance`, jinak `farChance` (obydlí, které ještě nestojí, je daleko); nakažená onemocní zítra. Pak **úmrtí dne** – kronika `death`
  s `cause: 'plague'`, pohřeb přes `bury` (kdo je pryč, ne), `plague.dead`; nástupnictví týž den
  (`dynastyDay`), štěstí přes `morningDeaths`. **Konec**, když žádná domácnost není nemocná ani
  nečeká na onemocnění – kronika `plague-ended` s mrtvými, zpráva o konci (Zpráva o moru níž), klíč
  `delete`.
- **Kalibrace** (`plague-calibration.test.ts`, Otázka 3): 9 domácností po 5 lidech (45), 200 seedů,
  nákaza v hostiteli – mřížka obydlí po 15 m ≈ 15,1 mrtvých, po 60 m ≈ 4,9; `farChance` 0,1 zůstává.
- **Test** (`plague.test.ts`): onemocnění zítra na 14 dní (nepracuje, jí, výrostek nepase), úmrtí
  35 % uvnitř nemoci, přeskok do 30 m 50 % a dál 10 %, soused onemocní den po nákaze, uzdravená se
  znovu nenakazí, konec s mrtvými, zavřená ves a vynucení, hájení, lidé pryč, dopočet po kouscích
  = vcelku, ves bez moru beze změny.

## Nositelé moru

Skupina lidí nese mor `PLAGUE.carryDays` (30) dní od nákazy (Rozhodnutí plánu, body 3 a 9).

- **Výprava na trh, kovář souseda, partner a hosté** (Úloha 9; `disasters/plague-trips.ts` nad
  společnými funkcemi `plague-carriers.ts`):
  - **tam:** výprava z vsi s morem, která dojde dřív než za `carryDays` od odchodu
    (`departsWithPlague` v `departPlanned`), má příjezd s `MarketArrival.plague`; `joinMarket` nakazí
    domácnost, která ji hostí (`arrivalBringsPlague` – partner domácnost hledajícího, jinak
    `plagueHostDwelling`; kovář souseda zdroj `smith`, ostatní `market`). Zavřená ves výpravu
    nepustí (`turnAway`) a nenakazí se.
  - **u hostitele:** ráno po schránce a kupcích, před tržním dnem (`plagueExposureDay` v
    `simulate.ts`), se ve vsi s morem (`villageHasPlague`) nakazí výpravy na trhu (ne kupci – ty vede
    svět karavan) a hosté z roboty, služby a ochrany: `MarketVisitor.plagueUntil`,
    `Guest.plagueUntil` (`plagueCarriedUntil`).
  - **domů:** výsledek, který dojde před `plagueUntil` (`carriesPlague` v `departVisitors`), má
    `MarketResult.plague`; `applyMarketResult` nakazí domácnosti lidí výpravy
    (`tripBringsPlagueHome` – nosiči losem `returningPorters`, vrácení a koupení; výprava kováře
    nosiče nemá a osobu kováře nevede – domácnost kovárny s mužem, `occupiedWorkshops`; návrh
    Clauda). Zavřená domovská ves je nechá za vsí (Zavřená ves – Karanténa) a mor nechytí.
  - **hosté:** `guests-arrive` s `plague` (`postGuests` v `application/shipments.ts` –
    `departsWithPlague` v den odeslání) nakazí domácnost, která je hostí (`guestsBringPlague`, zdroj
    `guests`). Odchází-li host s morem (`returnHome`, odvolaná ochrana – `dismissGuests` s dnem),
    hostitel pošle domovské vsi zprávu `guests-plague` (`guestsLeavePlague`, `ref`
    `guests-plague:<den>:<id lidí>`); domov ji zapíše k nepřítomnosti (`receiveGuestsPlague` –
    `PersonAway.plagueUntil`; kdo už je doma, nakazí domácnost hned) a návrat ji přinese domů
    (`bringPlagueHome` v `returnHome`, zdroj `guests`). Útočiště a nájezd – Úloha 11.
  - Koupení lidé a nevěsty jdou s výsledkem a příjezdem bez zvláštního příznaku.
  - Testy `trade/__tests__/market-plague.test.ts`.
- **Karavana** (Úloha 6; `application/step-caravans.ts`, village-trade.md – Karavany kupců – svět,
  Mor): v roce vlny (`plagueWaveYear`) nese mor karavana, které padne `isPlagueCaravan` (seed nákaz
  světa – `contagionSeed` ze seedu světa kroku), od vjezdu – `MerchantCaravan.plagueUntil` je den
  vjezdu a `carryDays` (i v rozjezdu prvního kroku). Na zastávce, dokud je den před `plagueUntil`,
  má zápis `merchants-arrive` příznak `plague`. Ves s morem (souhrn `VillageDigest.plague` – nemocná nebo
  nakažená domácnost, verze souhrnu se nemění; adaptér čte jen souhrn uložené verze) karavanu nakazí
  (`plagueUntil` = nejvýš z dosavadního a den + `carryDays`). O moru ví **každá karavana jen sama**
  (news.md – Mor, bod 4; plán zpráv – Úloha 6) ve svých zprávách (`MerchantCaravan.tidings`):
  `caravanSeesPlague` na každé zastávce zapíše mor vsi mapy (pozorování k dnešku), a když mor, o kterém
  věděla, přešel, i to; `caravanKnownSick` – vsi, o jejichž moru ví. Ves, o jejímž moru karavana ví
  a mor v ní trvá, tržní den nemá (žádný zápis ani vyprávění kupců), mýto platí dál; po konci moru tam
  zastaví. Jídlo na cestu (`foodDays`), zisk mapy, zastávky dál a ceny na přeprodej počítá každá
  karavana se svými vsemi s morem (návrh Clauda). Karavana z ciziny o moru ve světě neví; zprávu
  o moru říká v dalších vsích s tržním dnem (Zpráva o moru). Společná paměť kupců (`caravan_plague`)
  skončila – migrace `0065_drop_caravan_plague`.
- **Ve vsi** (`trade/merchants.ts` – `caravanMerchantsArrive`): zápis s `plague` nakazí domácnost,
  která tržní den hostila (`plagueHostDwelling`, `catchPlague` se zdrojem `caravan`) – jen když kupci
  na trh opravdu přijeli (ves po převodu `merchantsFromInbox`, klíč ještě na trhu nestojí); zavřená
  ves zápis přeskočí – bez tržního dne mor nechytí (Zavřená ves; `catchPlague` zavřenou ves taky
  vynechá).
- Testy `application/__tests__/step-caravans-plague.test.ts` (rok vlny, každá karavana zná mor sama, kroky po dnech
  = naráz, svět bez vlny), `trade/__tests__/merchants-plague.test.ts`, `core/__tests__/digest.test.ts`,
  db `caravan-repository.db.test.ts`.
- **Vojsko, výjezd, zajatci a osadníci** (Úloha 11; `disasters/plague-carriers.ts`): skupina si
  pamatuje první den bez moru (`plagueCarriedUntil` – den styku + `carryDays`, delší zůstane;
  `carriesPlague`), ves s morem = `villageHasPlague` (jako souhrn vsi). Domů ji přinese
  `bringPlagueHome` (domácnosti jejích lidí – `dwellingsOfPeople`, `catchPlague`). Podrobnosti
  war.md – Mor s vojskem a zajatci, journey.md – Mor.
  - **vojsko** (`CampaignState.plagueUntil`): nakazí se při vyslání z vsi s morem a při nájezdu na
    ves s morem; vyplenenou ves nakazí i zavřenou (`armyBringsPlague` – `catchPlagueEvenClosed`),
    domů přinese mor mužům a odvedeným (`CampaignReturn.plague`);
  - **výjezd** (`JourneyState.plagueUntil`): pobyt na mapě vsi s morem nebo odchod z domovské mapy
    vsi s morem (`leaveHome`), domů `away-ends` s `plague`; cizí ves bez moru, na jejíž mapě stojí,
    nakazí událostí `journey-plague` jednou za výjezd (`plagueTo`, `journeyBringsPlague` – zavřená
    ves ne);
  - **zajatci**: propuštěný z vsi věznitele s morem (`CaptiveReturns.plague`);
  - **osadníci** (`VillageJourney.plagueUntil`, u odchodu syna se správcem
    `StewardDeparture.plague`): odešli z vsi s morem; založí-li ves (`settleJourney`,
    `stewardArrival`) před `plagueUntil`, nakazí se všechny domácnosti (`settlersBringPlague`,
    zdroj `settlers`).
  - Testy `war/__tests__/raid-plague.test.ts`, `journey-plague.test.ts`,
    `application/__tests__/leave-village-plague.test.ts`,
    `prisoners.test.ts`.

## Zpráva o moru

`disasters/plague-news.ts` (news.md – Mor, body 1–5; plán zpráv 2026-12-08 – Úloha 6; dřív plán nákaz,
Rozhodnutí plánu 10 – pošta do 3 map). Zpráva o moru je zpráva jako ostatní (`VillageState.tidings`,
fakt `plague` – docs/code/news.md – Mor): nese ji, kdo jde ze vsi do vsi. Ves bez zpráv o moru –
cesty bit po bitu jako dřív.

- **Ves o sobě** (`hearOwnPlague`): nový mor (`startPlague` v `plague.ts` – nákaza i vynucení)
  a jeho konec (`plagueDay`) si ves zapíše sama o sobě – mor s prázdným `villageId` (`ownPlague`)
  a zdrojem `self`. Ves mimo zprávy (bez `tidings` – testy, kalibrace) nic. Nositel dostane mor vsi
  k dni odchodu (`tidingsToCarry` – dokud ves `plague` má, pozorování ke dni odchodu, takže dlouhý mor
  nezastará); odesílatele, jméno, políčko a vzdálenost od příjemce doplní doručovatel
  (`resolveTidings`). Osadníci mor staré vsi o sobě nenesou (nová ves by ho měla za svůj). Konec vsi
  ani sídlo v archivu (Začít znovu, mapa vzdaná skončenému rodu) nic nerozesílají – sousedé zprávu
  bez novější po `TIDINGS.plagueDays` zapomenou.
- **Nositelé** – výprava na trh tam i zpět, posel, zásilka, svolání (docs/code/news.md – Pošta,
  Posel, Zásilky), karavana (Karavany, Nositelé moru – Karavana). Pošta do 3 map skončila
  (rozeslání po prstencích a konec před archivem pryč); zpráva bez cíle z doby před převodem se
  při doručení zahodí.
- **Příjem** – událost `tidings` (`hearTidings`); o téže vsi platí novější pozorování, „mor přešel“
  ves pustí. Kronika nic. Zastaralé zprávy zmizí na začátku dne (`forgetStaleTidings`). Starší
  událost `plague-news` ve schránce (`applyPlagueNews`) se slyší jako zpráva: začátek = mor od začátku
  moru, konec = přešel v den události.
- **Převod** `plague-news-tidings` (konec `VILLAGE_MIGRATIONS`): `plagueNews` → zprávy (`seen` =
  `since` = začátek moru, `sick: true`, `cells` zůstává; novější zpráva o téže vsi vyhraje), odchozí
  `plague-news` pryč; idempotentní.
- **Kam lidé sami nejdou** (`trade/nearby.ts` – `travelNearby`, `plagueKnownIn` – poslední zpráva
  o vsi říká „mor je“): okolí bez těch vsí – nejbližší ves (`nearestNearby` – osivo vesničanů) a ves
  s řemeslníkem (`nearestWith` – výrobky a hřivny vesničanů, dotaz na kováře), hotová zakázka
  (`readyTrips` – počká), dotaz na sňatek (`askKinDay`), cíl správce (`stewardGrainTarget`,
  `stewardMarketStep`). Kovář a partner na dotaz do vsi s morem nejdou (`answerSmithAsk`,
  `answerKinAsk` – posel jen „zašel na pivo“). Pojistka: výprava s `by` (vesničané, správce, kovář,
  partner) do vsi ze zpráv neodjede (`departMarketInPlace` – `PLAGUE_NEWS_REASON`); výprava hráče jede.
- **Správce** zavírá podle zprávy o moru do `PLAGUE.newsMaps` map (`plagueNewsNear` – fakt se
  vzdáleností `cells`; bez vzdálenosti ne) – `plagueThreat` (village-steward.md).
- **Dobytčí mor a osivo** (návrh Clauda – Rozhodnutí plánu, bod 6): s dobytčím morem nablízku
  (`cattlePlagueNearby`) platí vesničané osivo bez krav (`villager-trips.ts` – `seedTrip`).
- **Rozhraní** – `VillageView.plagueNews` ze zpráv (vsi s morem se známou vzdáleností, nejbližší
  první – web-ui.md).
- Testy `disasters/__tests__/plague-news.test.ts` (mor vsi o sobě, nositel, příjem, zapomenutí po
  roce, správce do 3 map, starší událost, převod, `travelNearby`, vesničané, osivo bez krav, správce,
  pojistka, kovář, sňatky), `application/__tests__/plague-news.test.ts` (výprava donese mor i nákazu,
  soused bez styků nic, konec od dalšího nositele, o sobě ves nic), `world/__tests__/tidings.test.ts`
  (`resolveTidings`), `step-caravans-plague.test.ts` (každá karavana sama), `restart-game.test.ts`
  (archiv nic nerozesílá).

## Zavřená ves

`disasters/village-closed.ts` (disasters.md – Mor, Zavřená ves; Rozhodnutí plánu, bod 11;
Martin 4. 12. 2026 – Otázka 2: „ok“; ves zavírají hlídky – patrols.md, Rozhodnutí plánu 10, plán
2026-12-05-patrols – Úloha 6). Stav `VillageState.closed = { since, by, patrol? }` (`by` vojvoda
`lord`, nebo správce `steward`; `patrol` – zavřely ji hlídky) – chybí = otevřená; ves nezavřená
simuluje bit po bitu jako dřív.

- **Zavřít a otevřít:** `isVillageClosed`, `closeVillage` (kronika `village-closed`; zavřenou ves
  nic nepřepíše), `openVillage` (klíč `delete`, kronika `village-opened`; lidé za vsí vejdou den po
  otevření – `untilDay` = den + 1). Správce zavírá hlídkami (`plagueGateStep` → `stewardGuards`,
  `stepStewardGuards` – village-steward.md, Hlídky při moru); ves zavřenou správcem bez hlídek
  (před Úlohou 7) otevře sám po odvolání hlídek.
- **Hlídky** (Úloha 6): úplné uzavření = na mapě vsi stojí její hlídka s blokovaným směrem dovnitř
  i ven a vypnutým průchodem vlastních lidí v obou (`fullClosure`, `villageClosure` v
  `war/patrol-types.ts` – `by` správce, poslal-li všechny takové hlídky správce). Kolo výjezdů
  (`stepJourneys` → `syncPatrols`, journey.md – Hlídky) po uložení bodu výpravy, jejíž skupina
  v bodě před ním nebo po něm úplně uzavírá, porovná uzavření domovské vsi z registru
  (`PatrolRepository.ofVillage`) před srovnáním a po něm a změnu zapíše do schránky vsi ještě před
  `syncJourney`: `{ kind: 'patrol-closure', closed, by }`, `ref` `patrol-closure:<id vsi>:<takt>`,
  den = den taktu bodu. Ves zápis použije `patrolClosure`: zavření otevřené vsi s kronikou
  (`patrol: true`), ves zavřenou správcem bez hlídek hlídky převezmou bez kroniky (`by`, `patrol`),
  otevření jen vsi zavřené hlídkami; stejný stav nic nemění. Ves se tak otevře, ať hlídka odejde
  jakkoli (odvolání, rozkaz, válka – `recall`, smrt hlídačů, konec výpravy). Tlačítko Zavřít ves na
  dvorci zaniklo; převod `button-closure` (`withoutButtonClosure`, `VILLAGE_MIGRATIONS`) otevře ves
  zavřenou vojvodou bez hlídek (bez kroniky) a lidé za vsí vejdou den po posledním dopočítaném dni.
- **Kupci** (`trade/merchants.ts`): `merchantsArrive` i `caravanMerchantsArrive` v zavřené vsi nic –
  kupci projedou bez tržního dne, zboží ani mince se nehnou; mýto (`tollPaid`) platí dál.
- **Trh** (`trade/market.ts`): cizí výprava u zavřené vsi nevstoupí (`joinMarket` → `turnAway`) –
  výsledek bez obchodu se vším, co vezla (`marketResult` příjezdu, příznak `MarketResult.closed`,
  `origin` s lidmi a mincemi), jde domů jako po dni pobytu (den + 1 + dny cesty), u hostitele bez
  zápisu a zprávy na pivo; doma kronika `market-returned` s `closed` („ves byla zavřená“). Kdo na
  trhu stojí, když ves zavře, odjede příští tržní den s tím, co drží (`marketDay` – výsledek
  `departVisitors` bez zakázek, kupci bez pošty).
- **Výpravy ven nejedou** (`trade/market-trip.ts`): `planMarketTrip` předá kontrole `closed` a
  `checkMarketTrip` odmítne napřed (`VILLAGE_CLOSED_REASON` „Ves je zavřená.“) – hráč, vesničané,
  správce, kovář i partner (všichni přes `departMarketInPlace` / `departMarket`). Náhled ve webu
  `closed` zatím nepředává (Úloha 15). Nákupy s pevným dnem vesničané zkusí znovu (`villagersRetry`).
- **Kovář a sňatek „ne“:** zavřená ves se neptá (`askSmithDay`, `askKinDay`) a posla s dotazem
  nepustí – bez odpovědi i bez zprávy na pivo (`answerSmithAsk`, `answerKinAsk`).
- **Hosté a lidé zaniklé vsi** (Úloha 9; návrh Clauda): hosty z roboty, služby a ochrany zavřená ves
  nepřijme (`admitsGuests` v `arriveGuests` – čekají za vsí do návratu, nejedí z jejích zásob
  a nepracují jí; útočiště a zajetí z války beze změny). Lidé zaniklé vsi (`stranded-people` –
  `receiveStranded`) nemají kam jít – usadí se, ale čekají za vsí (`quarantineReturn`).
- **Karanténa** (`quarantineReturn`, `away` druhu `quarantine` bez dne návratu – čeká do otevření,
  otevření dá `untilDay` den po něm; jí doma `foodNeedPerDay`, nepracuje `awayFromWork`; konec
  v `returnHome` s kronikou `people-back`; vsi zavřené před Úlohou 6 mají `untilDay` + 30 dní):
  - výsledek trhu doma v zavřené vsi (`applyMarketResult`): nosiči (`returningPorters` – nosiče ves
    jako osoby neeviduje, `porters` dospělých doma losem `'porters:' + klíč` ze seedu vsi; návrh
    Clauda), vrácení vlastní lidé (`restorePeople`) i koupení (`settlePeople`);
  - návrat v pevný den (`returnHome` – `QUARANTINE_ON_RETURN`; návrh Clauda): kovář od koní jiné vsi
    (`craft`), robota, služba a ochrana;
  - návrat událostí (Úloha 11): tažení (`applyCampaignReturn` – muži i odvedení), zajetí
    (`applyCaptiveReturns`), výjezd a dezertéři (`awayEnds` – `QUARANTINE_AT_AWAY_END`), útočiště
    a posel (`outsideIfClosed`).
  - Otevření karanténu ukončí den po něm. Mor lidé za vsí nepřinesou (nákaza výsledkem – Úloha 9).
- Osadníci do stojící vsi nepřicházejí (jedna ves, jedna mapa – zakládají vždy novou).
- Testy `disasters/__tests__/village-closed.test.ts` (zavřít a otevřít, hlídky – zápis
  `patrol-closure`, převzetí od správce, převod, kupci, výprava hráče, cizí výprava od brány i z trhu,
  karanténa do otevření a návratů, los nosičů), `application/__tests__/step-journeys-patrol.test.ts`
  (úplné uzavření na mapě vsi zavře, na cizí mapě ne, odvolání a válka otevřou, druhá hlídka drží),
  kovář a sňatek v `smith-visit.test.ts` a `kin-match.test.ts`, `merchants-plague.test.ts`.

## Sarančata – nálet

`disasters/locusts.ts` (disasters.md – Sarančata; Rozhodnutí plánu, bod 13; Úloha 5) a čisté čtení
`disasters/locust-effects.ts` (zvlášť – seno, stáda, sady a vinice ho čtou a `locusts.ts` je volá;
cyklus importů). Ves bez `contagion` a bez vynucení (`disasters.override.locusts`) nic nepočítá.

- **`locustsDay(state, day)`** (ráno hned za `weatherDay` – village-core.md, Pořadí dne – pohromy):
  napřed rok sarančat (`locustYearDay` – Líhně níž); **sednutí** – vynucené,
  nebo `locustLanding(seed, mapa, rok) === den` (los jen v měsících okna příletu; dvě vsi mapy týž
  den), `locusts = { firstYear, landedDay, share: 1 }` (letošní `hatch` zůstane), letos už sedl →
  podruhé ne; v červenci roku líhní sedne zbytek (`share` = `hatch.left`); za `eatDays`
  **škody** a kronika `locusts` (`partIds`, `meadowShare`, `fruitShare` – i s prázdnými díly).
- **Díly** (`eatCrops`) – nesklizené plodiny `state.season` (`harvestedKg` null) do
  `disasters.losses.locusts` za rok sklizně, sloučí je `dayPartLosses` při žni. Žeň jde po dílech
  rovnoměrně a škoda se násobí až při svázání do snopů, proto ztráta je obilí × roj × (1 − sklizeno)
  ÷ (1 − ve snopech) (`workedShare`, `sheavedShare` – `year-plan.ts`): co se sklidilo před náletem,
  zůstane celé. **Od 1. 9.** (nový hospodářský rok) díly nežere – ozim ještě nevzešel, jař dožínaná
  v září se nepočítá (návrh Clauda). `locustPartLoss(state, partId, harvestYear)` – podíl dílu pro
  panel.
- **Louky** – rozběhnutá otava: `eatUnmownMeadows` (`hay.ts`) – `damageUnmownMeadows` a strop
  (`wanted`) i nutná práce (`needed`) zbytku otavy ÷ (1 − ubylo), nejvýš celá otava (ves poseče víc
  luk jako v suchém roce – návrh Clauda). Nálet před otavou (do 31. 7., 1. seč posečená):
  `planAftermath` dostane `meadowAfterLocusts` – `hailFactor` otavy a cíle ÷ podíl (víc luk).
- **Pastva** – `pastureHa` × `pastureAfterLocusts` (1 − 0,8 × share) do `pastureUntil` (31. 10.) roku
  náletu; méně pastvy = menší stádo přes zimu a víc letní porážky (`winterKeepTargets`).
- **Jablka a hrozny** – `fruitAfterLocusts` (1 − 0,5 × share) při začátku sklizně sadu (sady
  i jabloně u cest – roj pokryje celou mapu, návrh Clauda; jako kroupy jen úroda, práce stejná)
  a vinobraní (`yieldL`); nálet během sklizně (září) zkrátí zbytek úrody i práce stejným dílem
  (`locustsOnApples` – `capHarvest`, `locustsOnGrapes`), nasbírané a vylisované zůstane.
- **Testy** – `locusts.test.ts`: sednutí a žraní za 2 dny, jař −80 %, sklizený ozim i úroda sklizená
  a svázaná před náletem celé, září bez dílů, otava rozběhnutá i před plánem, pastva do 31. 10.,
  jablka a hrozny při začátku i během sklizně, přílet jen v okně (20 seedů × 1000 let), dvě vsi
  mapy týž den, ves s mapou bez náletu rok bit po bitu, po kouscích = vcelku. Pomalý
  `locusts-years.test.ts` (`npm run test:slow`): ves zlatého otisku s rojem 15. 7. přežije rok bez
  úmrtí hladem (cíl – Otázka 6, doporučení).

## Sarančata – líhně

`disasters/locusts.ts` a `disasters/locust-effects.ts` (disasters.md – Sarančata, Líhně a Kolik let
– **návrh Clauda, čeká na Martina**, Otázka 6; Rozhodnutí plánu, bod 14; Úloha 12). Bez
`state.locusts` nic – `DAY_WORK_ORDER` i rok vsi beze změny.

- **`locustYearDay(state, day)`** (v `locustsDay` před sednutím): **nový rok** (`locustNewYear`) –
  roj, který loni sedl, po létě bez deště (`weatherOf` – ne `wet` ani `wetHarvest`) nechá vajíčka:
  `locusts = { firstYear, landedDay: null, share }` (`share` roje, který je nakladl), jen dokud rok −
  `firstYear` < `maxYears` (nejvýš 3 roky za sebou); jinak `delete`. **1. 5.** (`hatchStarts`) –
  `hatch = { year, need, done: 0 }`, `need` = `workPerHa` × ha osetých a připravených dílů a luk
  přílohu (`isHayMeadow`; přirozené louky mimo pole ne – návrh Clauda). **Vybito** (`hatchCleared`)
  – ráno po dni, kdy `done` ≥ `need`: kronika `locust-hatch { done: 1, loss: 0 }` a `delete`
  (konec). **1. 7.** (`hatchDamage`, po práci 30. 6.) – `left` = `share` × (1 − `done` ÷ `need`),
  škoda `hatch.loss` × `left`: nesklizené díly (`eatCrops` – díly do `chickenM` od obydlí
  domácnosti × `chickenFactor`, `chickenPartIds` – střed čtverce dílu `partCenter`), neposečené louky
  dnešní seče (`eatUnmownMeadows`), kronika `locust-hatch { done, loss }`.
- **Červen → červenec** – zbytek vzlétne a sedne znovu v den `relaunchDay` (okno `hatch.relaunch`,
  los `'locust-relaunch:' + rok` ze seedu vsi – každá ves mapy svou cestou) podílem `left`; dál jako
  nálet (za `eatDays` díly, louky, ovoce × `left`) a po létě bez deště další vajíčka.
- **Pastva a otava** – `hatchEatenShare` (`left` od 1. 7. roku líhní): `pastureAfterLocusts`
  a `meadowAfterLocusts` navíc × (1 − `hatch.loss` × `left`) – mladá sarančata žerou i louky po
  1. seči (otava 1. 8.); pastva do `pastureUntil`.
- **Vybíjení – práce dne:** `locustHatchWanted(state, day)` (zbývá `need` − `done` v okně líhní)
  → úloha `locust-hatch` ve `villageDayTasks` (simulate-work.ts), skupina **`locusts` první
  v `DAY_WORK_ORDER`**; `allocateDay` (labor.ts) jí dá práci vsi napřed – po denním minimu,
  koních, kování, výpravách a vozech pro kováře, před pletím žen, lnem i ostatními úlohami
  (všichni dospělí vsi jako u hašení; řemeslníci v dílnách a žňové ruce ne – návrh Clauda);
  `applyDayTasks` (simulate-work-apply.ts) → `workLocustHatch`. Postavy: `LaborActivity`
  `'locust-hatch'` na `{ kind: 'village' }` (`orchardAndVillageShares` v labor-report.ts; scéna je
  dokreslí v Úloze 17 – zatím `none`, popis „vybíjí sarančata“).
- **Příklad** (simulace, 4 dospělí): ves s 1,7 ha vybije líhně 1. 5. za den; potřeba 34 čd (≈ ves
  s 34 ha polí a luk) do 10. 5., 150 čd do 5. 6.; teprve 300 čd nestihne – vybije 91 %, škoda 5 %.
  Líhně tak ves stojí hlavně práci v květnu, škoda přijde jen tam, kde je na plochu málo lidí.
- **Testy** – `locust-hatch.test.ts`: vajíčka po suchém létě, potřeba 1. 5., deštivé léto a mokré
  žně konec, nejvýš 3 roky, vybití všeho konec, škoda 1. 7. a slepice, pastva a otava, sednutí
  zbytku v červenci (různé dny vsí), rozdělení práce napřed, simulace po kouscích = vcelku;
  `day-work-order.test.ts` (skupina `locusts` první).

## Ověření na Vlkově

- **Přepočet Vlkova** (Úloha 19, 5. 12. 2026) – kopie stavu z vývojové DB jen čtením, dopočet
  v paměti dnešním kódem (skripty mimo repo); výsledky a postřehy v disasters.md – Nákazy
  a sarančata – Ověření na Vlkově.
- **Test** `disasters/__tests__/contagion-years.test.ts` (`npm run test:slow`): ves zlatého otisku
  s vynuceným morem (15. 6.), dobytčím morem v květnu a v červenci a rojem 15. 7. s normálními léty
  (líhně) – bez úmrtí hladem, bez `null`, `NaN` a záporných zásob a stád, dopočet po kouscích
  (náhodné kousky, samostatně klíčové dny – nákaza, úmrtí, nálet, 1. 5., 30. 6., 1. 7.) = vcelku;
  ves s mapou nákaz bez vlny (`contagionMapAt(500001, 48, 0)` – mapa Vlkova) = zlatý stav.
