# Ves – opevnění

Mapa kódu – podrobnosti k mechanikám. Pravidla a rozhodnutí: [fortifications.md](../design/fortifications.md)
v `docs/design/`, postup po úlohách v [plánu](../superpowers/plans/2026-11-03-multiplayer-vassalage-war.md)
(Fáze 5).

## Modul `fortification/` (Ú5.1)

`packages/game/src/domain/village/fortification/` – čistá doména, **deterministická vrstva**
(ESLint glob `fortification/**` v `eslint.config.mjs` – jen `det-math.ts`, žádné `Math.sin/cos/atan2/hypot/log`
ani `**`): tvar počítá server i prohlížeč (u kurzoru) ze stejných funkcí. Čísla v
`rules-fortifications.ts` (`FORTIFICATIONS` – celá tabulka Čísla kromě horizontů správce), typy
`FortKind` (`fence` | `palisade` | `rampart`) a `FortTop` v `types-fortifications.ts`. Stav vsi
a stavba po úsecích (Ú5.2) – níž; stěny a brány v síti cest (Ú5.3) –
[village-roads.md – Brány opevnění v síti](village-roads.md#brány-opevnění-v-síti-ú53-6-11-2026);
rozhraní opevnění (katalog, kreslení, panel, minimapa) je v
[web-ui.md – Opevnění v rozhraní](web-ui.md), modely ve scéně zatím nejsou.

## Obvod z bodů (`curve.ts`, `outline.ts`; Martin 7. 11. 2026)

Obvod nese body (`Fortification.points`), vnější okraj je **hladká uzavřená křivka** přes ně.
Dřívější obvod po čtvercích zůstal jen pro převod (`squares-outline.ts`, `squares-segments.ts` –
`fortificationArea`, `squareOutline`, `squareSegments`; testy `squares-outline.test.ts`).

- **`curve.ts`** – `normalizeFortPoints` (po směru hodin, začátek v nejsevernějším bodě – sever =
  +z, při shodě nejzápadnější; body bližší než 0,1 m se sloučí – výsledek nezávisí na začátku ani
  směru zadání), centripetální Catmull-Rom jako Hermitova kubika (uzly po odmocnině vzdáleností),
  `sampleCurve` (krok ≈ `FORTIFICATIONS.outline.sampleStepM` 1,5 m, nejméně 2 vzorky na kus),
  `curveBend` (poloměr z derivací |v|³ ÷ |x′z″ − z′x″|), `polylineLength`, `polylineArea`
  (shoelace), `steinerInnerArea` (A − L·b + π·b², ≥ 0) a `selfCrossing`.
- **`fortificationOutline(points, kind)`** → `FortOutline | null` (méně než 3 různé body null):
  `points` (v pevném pořadí), `polyline` + `stations` (navzorkovaná křivka a poloha bodů na obvodu),
  `runs` (krátké `FenceSegment`, `arc: null`), `corners` (nejmenší poloměr druhu – pro scénu),
  `lengthM`, `areaM2`, `bandM`, `innerAreaM2` (Steiner) a `segmentStarts` (hranice úseků vložené do
  lomené čáry). `outlinePointAt(outline, s)` – bod v dané vzdálenosti po obvodu.
- **`fortShapeError(outline)`** – `too-few` (< 4 body), `sharp` (ohyb ostřejší než
  `FORTIFICATIONS.minBendM`: plot 1,25, palisáda 3, val 8 m), `crossing`, `too-small` (< 900 m²);
  u ohybu a křížení `at` (místo problému). **Ohyb se měří v měřítku poloměru druhu**
  (`outlineBend` – kružnice přes body o poloměr druhu po obvodu před a za každým bodem lomené čáry;
  návrh Clauda): spline na přechodu z rovného kusu do oblouku krátce zakolísá (poloměr
  z derivací až o ~50 % menší), takže by s ním neprošel ani návrh hry; roh ostřejší než poloměr
  se pozná dál.
- **Zlaté hodnoty** (`__tests__/curve.test.ts`): kruh r = 30 m (16 bodů) 188,4219 m / 2 824,63 m²,
  ovál 40 × 25 m 206,8273 m / 3 138,97 m², promáčknutý kruh 179,4080 m / 2 223,32 m²; útočiště
  plot / palisáda / val a počty úseků (13, 14, 12) tamtéž. 4 × 4 čtverce převedené na body: plot
  237,829 m (dřív 237,854), útočiště plot 3 374,5 m² (dřív 3 363,95), val 1 615,7 m² (dřív 1 600).

## Návrh obvodu (`proposal.ts`, `fortification-proposal.ts`)

- **`hullOffsetPoints(polygons, offsetM)`** – vypouklý obal rohů jádra (`convexHull`, Andrew, po
  směru hodin) odsunutý o odstup: u rohu obalu oblouk (tečny a střed; oblouk nad 45° nebo
  s tětivou nad 15 m se dál půlí – směry půlením, bez úhlů), na rovných kusech body po nejvýš
  15 m. `circlePoints(center, r)` – kruh po nejvýš 15 m, od severu.
- **`fortificationCore(state, geo)`** – obrysy jádra: pozemky obydlí (i dvorce a dílny; dvorec
  i s dvorem – `plotCells`, dřív jen políčko domu; obydlí bez pozemku čtverec 10 m), humna
  (`threshingFloorFootprint`), obilné jámy (2 m) a čtverce ohrad.
- **`proposeFortification(state, day, landscape, obstacles, kind, at)`** – jádro bez staveb uvnitř
  jiného opevnění; odstup šířka vyhrazeného pásu dovnitř + 3 m (`reservedBand(kind).inM` – plot
  a palisáda 11 m, val 18 m; Martin 12. 12. 2026), neprojde-li `checkFortificationPlacement`
  (celým vyhrazeným pásem), po 1 m víc
  (nejvýš +20 m – `FORTIFICATIONS.proposal`); nic neprojde → návrh s výchozím odstupem a důvodem.
  Bez jádra kruh 20 m kolem `at`. `proposeFortificationIn(landscape, village, …)` – totéž nad
  `PlacementVillage` (+ obilné jámy); volá ho prohlížeč (`build-items.ts` – web-ui.md, Opevnění).
- **`stewardFortificationProposal`** – celé jádro, odstup po 5 m (nejvýš `STEWARD.fortMaxRings`
  kroků), dokud návrh neprojde kontrolou a útočiště nepojme `refugeNeedM2`.
- **Sráz** (fortifications.md – Obvod, Sráz; Martin 21. a 22. 12. 2026): `checkFortificationPlacement`
  odmítne pás na neprůchodném srázu – `FORT_TOO_STEEP` („Na srázu hradba stát nemůže.“,
  `where.footprints` = čtverce buněk srázu). `steepCellsUnder`: buňky mřížky pochodu
  (`WAR.march.cellM`, středy jako `marchTerrain`) se středem v pásu, jejichž spád
  `cellSlopeAtWorld` (`landscape/steep.ts` – středové rozdíly výšky přes buňku; tutéž funkci volá
  `markSteep` mřížky pochodu) je nad `CLIMB_SLOPE` – žádné nové číslo – a úzké mezery mezi srázy
  (`steepGapAt` – `BASE_GAP` terénu pochodu, war.md – terén krajiny; Martin 22. 12. 2026). Stěnu hor (`markMountainWall`)
  kontrola nezná, jen skutečný spád. Hlídá se tam, kde hradba zabírá novou zem: celý vyhrazený pás
  nového opevnění (obvod i čára) a kusy vedené znovu (`FortPieceRange` – úsek vedený jinudy,
  mezera stavěná znovu); vylepšení stojícího úseku, val pod hradbu a palisáda z plotu sráz
  nehlídají – stojící hradby se zpětně nekontrolují (nové opevnění má celý vyhrazený pás
  zkontrolovaný od založení). Pořadí důvodů: krajina, dotyk, voda, sráz, stavby, výchoz, posvátné
  místo. Návrhy (`proposeFortificationIn`, `stewardFortificationProposal`) se srázu vyhnou stejně
  jako vodě a výchozu – zvětšením odstupu; žádný odstup neprojde → hráč dostane návrh s důvodem,
  správce null. `openFortTerrainReason(landscape, points, kind)` – jen terénní část kontroly nové
  čáry (krajina, voda, sráz) pro návrh správce. Testy: `state/__tests__/fortifications.test.ts`
  („hradba na srázu“).

## Převod opevnění po čtvercích (`convert.ts`)

- **`withFortPoints(state, geo)`** na začátku `advanceVillage` (za `withFourWheelReach`, jen
  s krajinou) – jednou a idempotentně: `squarePoints` (tečny a středy oblouků zakulaceného okraje
  druhu, na rovných kusech po ≤ 15 m) → `points`, `grid` a `cells` zmizí. Nový úsek převezme stav
  (`builtDay`, `state`, `breachedDay`, `kind`, `topBuiltDay`) starého úseku, ve kterém leží jeho
  střed; brány podle polohy (nejvýš jedna na nový úsek). Plán rozestavěné stavby (`fortSegments`)
  se přerozdělí: práce starého úseku mezi nové úseky s jeho středem podle délky, bez nich na
  další – součet práce zůstane. Test `__tests__/convert.test.ts`.
- **`fortPointsOf` / `fortOutlineOf(geo, fort, kind?)`** – body uložené, nebo u nepřevedeného
  opevnění ze čtverců; `outlineOf` (`fortifications.ts`) a všichni konzumenti jdou přes ně.
  `areaOutline(area, kind)` – obvod z bodů staré plochy (testy).

## Úseky (`segments.ts`)

- **`fortSegments(outline)`** → `FortSegmentShape[]` – stejně dlouhé úseky ≈ 15 m (délka ÷
  zaokrouhlený počet), pořadí po směru hodin od nejsevernějšího bodu. `path` (lomená čára úseku),
  `startM`, `lengthM`, `mid` (střed na křivce), `line` = tětiva úseku a `arc: null` (kompatibilita
  se scénou, která zatím kreslí tětivy). `nearestOnSegment` / `nearestOnPath` – vzdálenost
  a poloha po čáře.

## Brány (`gates.ts`)

- **`autoGates(outline, roads, anchor)`** – průsečíky os cest s lomenou čarou úseku, nejvýš jedna
  brána na úsek (první po směru hodin); bez průsečíku jedna uprostřed úseku nejblíž `anchor`.
- `FortGate { segment, offsetM, x, z }` – střed brány na křivce (`offsetM` po obvodu od začátku
  úseku); brána se celá vejde do úseku (střed nejméně půl brány od konců). **`gateChord`** – rovná
  4 m tětiva se středem v bodě brány (konce stejně daleko po obvodu, zpřesněné na šířku brány).
- **`addGate`** (klik do max(pás, půl brány) od křivky, `off-outline` / `segment-taken`) a
  **`roadGates`** (Ú5.3) jako dřív.

## Stěny (`walls.ts`, Ú5.3)

- **`fortWalls(geo, fort, work)`** – stěny (kusy pásu blokujících úseků – `bandPieces` – bez části
  pod tětivou brány), otvory bran (tětiva × šířka pásu) a `detour` – body vně křivky po ≈ 10 m (kde úsečka mezi sousedními body řízne stěnu, vloží se bod doprostřed, půlí se až na ≈ 2,5 m; před každou bránou stojí bod vždy – `detourPoints`), 1 m
  za okrajem: hladký obvod nemá ostré rohy, kolem kterých by se lámala objížďka chůze
  (`walk-walls.ts` je přidá do grafu objížďky). `quadTouchesSquare` a `insideQuad` pro buňky mřížek
  a obrys plotu.
- **Celý obvod blokuje od zahájení** (Martin 6. 11. 2026): `segmentBlockKind(fort, seg, work)` –
  druh pásu, kterým úsek blokuje, nebo null: nehotový úsek blokuje při běžící stavbě či vylepšení
  (`work` = `fortRunningWork(state, id)` – `Construction.fortWork` stavby na opevnění), stojící
  úsek (`segmentStands`) vždy; vylepšení plotu pásem palisády; průlom, mezera na nule a nehotové
  úseky zrušené stavby ne. `fortBlockingSegments` je seznam `{ index, kind }` – z něj stěny,
  `gateRoadCrossings` i `fortLayoutKey`, takže dokončení úseku stěny ani klíče nemění.
  Podrobnosti a použití v síti pěšin a vozů:
  [village-roads.md – Brány opevnění v síti](village-roads.md#brány-opevnění-v-síti-ú53-6-11-2026).

## Cena (`cost.ts`; Hradby a obrana – Cena, Martin 8. 11. 2026 – „komplet“)

- **Ceny komplet** (`FORTIFICATIONS.costPer100M`, na 100 m úměrně délce, i s kácením a odvozem):
  plot 35 čd + 15 klád, palisáda 430 + 200 (Martin 9. 11. 2026 – 2 kmeny na 1 m; dřív 300 + 70),
  s ochozem 580 + 210, roštová 1 050 + 330 + 100 m³
  kamene, komorová 1 450 + 350 + 320 m³, val 150 čd. `walkwayAddPer100M` – ochoz na palisádu
  150 čd + 10 klád.
- **`fortificationFullCost(target, lengthM, from?)`** → `FortCost { laborManDays, logs, stoneM3 }`
  komplet. **`fortificationCost(target, lengthM, from?)`** → totéž, ale práce = komplet − 1 čd ×
  klády − 1 čd × m³ kamene (`pileSaves`) – kácení a lámání přičte stavba podle zdroje (`pushWork`).
  100 m: plot 20 čd, palisáda 230, s ochozem 370, roštová 620, komorová 780, val 150. `from`
  (`WallKind`, chybí / null = nové, hradba na valu, přestavba): vyšší stupeň za cenu cílového,
  `palisade → walkway` přístavba (140 čd + 10 klád), stejný či nižší cíl vyhodí chybu; val `from`
  nezná. Nezaokrouhluje – zaokrouhlí až rozhraní.
- **Rok** – `wallAvailable(kind, day, state)` (ves zná novinku `cribWall` / `chamberWall` –
  prostřední roky 790 a 830, accounts.md – Novinky), `wallYearReason(kind, day, state)` →
  `FORT_WALL_YEAR(kind)` („Roštová hradba – zatím neznámá.“) nebo null. Texty `FORT_WALKWAY_NEW` („Palisáda s ochozem vzniká jen vylepšením
  palisády.“) a `FORT_NO_STONE(m3)` („Chybí {m3} m³ kamene.“, celé m³ nahoru).

## Pás (`band.ts`)

- **`bandPieces(outline, band, index, fromM?, toM?)`** – pás úseku po kusech lomené čáry:
  čtyřúhelník kus × šířka pásu dovnitř s vnitřními rohy na ose ohybu (sousední kusy sdílejí hranu,
  pás nemá mezery); kde se vnitřní rohy zkříží (ohyb ostřejší, než pás dovolí), trojúhelník – vnitřní
  okraj se sejde do rohu. Kusy přesahují o 5 cm, ať úsečka po společné hraně neprojde mezi nimi.
  `fortBandPieces` / `fortBandPolygons` – celý obvod.
- **`fortificationBand(geo, fort, building, reserve = true)`** – pás, který zabírá místo jiným
  stavbám: hotové nezbořené díly a díly, na kterých běží stavba (`building` = `fortRuns` po dílech;
  `true` – celý obvod, pohled na ves bez dílů staveb). Šířka po dílech: stojící díl podle svých
  vrstev (`segmentBand`, nejméně pás druhu opevnění), díl s rozdělaným vylepšením pás cílové hradby
  (na valu `wallOnRampartBandM`), mezera stavěná znovu pás cílové hradby bez valu; s `reserve`
  nejméně vyhrazený pás dílu (i kusů dílu s branou) dovnitř i ven přes křivku – mezera (i kus
  dílu s branou) stavěná znovu vyhrazený pás cílové hradby (`reservedBand(runTarget(run))` – hradba
  bez valu i v mezeře valu, jak ji postaví `completeUpgrade`), zbořený díl bez stavby nic. Bez
  `reserve` jen stojící pás – paseka v lese (`clearedForestOf`). `checkFootprintFree`
  (`placement-land.ts`) ho bere u každé stavby s půdorysem (`PlacementVillage.fortifications`, důvod
  `OVERLAPS_FORTIFICATION` „Stojí tu opevnění.“) – obydlí a pozemky (`checkDwellingPlacement`,
  `checkPlotPlacement`), dílny, milíř a zemnice uhlíře, ohrady (`checkPenPlacement`), modla
  a svatyně, kostel, molo, most, lom a místo klešťové brány (bez vlastního opevnění). Pole, sady,
  vinice a cesty ho neberou (pole a sad vezme širší hradba až stavbou – `giveWayToBuilding`).
- **Vyhrazený pás** (`reservedBand(kind, outside?)`; fortifications.md – Obvod, Vyhrazený pás;
  Martin 12. 12. 2026: „stavba opevnění ať je rovnou tak široká, aby se tam vešly všechna
  pozdější vylepšení“) – `FortSpan { inM, outM }` nejširšího stavu, kam se díl vylepšením dostane,
  odvozený z čísel druhů: hradba bez valu i s valem vně (`outside`) dovnitř nejširší `bandM`
  (komorová 8 m, nejméně `rampartOutside.minInM`) a ven `rampartOutside.outM` (7 m); val na křivce
  dovnitř nejširší `wallOnRampartBandM` (komorová 15 m, nejméně `bandM.rampart`), ven 0. Díl ho
  čte podle `segmentKind` a `rampartOutside` (`segmentReserve`). Platí v `fortificationBand`,
  v `checkFortificationPlacement` nového opevnění (parametr `reserve`, výchozí bez `only` – celý
  obvod), v odstupu návrhu a u mezer stavěných znovu i úseku vedeného jinudy (`reserve` jako kusy
  obvodu `FortPieceRange { index, fromM, toM }` – vyhrazený pás jen v nich, jinde pás `only`;
  dotyk s jiným opevněním kusy vyhrazeného pásu proti křivkám ostatních, `touchedOther`; návrh
  Clauda podle Martinovy věty). Neplatí pro stěny a pěšiny (`segmentBlockKind`,
  `fortification-paths`), scénu, paseku ani kontrolu vylepšení stojícího dílu, nástavby, doplnění
  valu a staršího `startFortificationUpgrade` (plot → palisáda, `reserve` false) – stavby, které
  ve vyhrazeném pásu stojí u starších vsí, zůstanou a vylepšení u nich selže jako dřív. Převod
  stavu netřeba. Testy `fortification/__tests__/reserved-band.test.ts` a `reroute.test.ts`
  („úsek jinudy a mezera – vyhrazený pás“).

## Druhy hradeb a vrstvy úseku (`life.ts`, `band.ts`, `stone.ts`)

Hradby a obrana (fortifications.md, 8. 11. 2026) – Úloha 1 plánu
`docs/superpowers/plans/2026-11-08-ramparts.md`: refaktor bez změny výsledku, uložené hodnoty
platí dál, staré vsi se nepřevádějí.

- **Druhy** (`types-fortifications.ts`): `WallKind` = `fence` | `palisade` | `walkway` (palisáda
  s ochozem) | `crib` (roštová) | `chamber` (komorová), `FortKind = WallKind | 'rampart'`,
  `FortTop = WallKind`; pořadí stupňů 1–5 `WALL_ORDER` (`life.ts`). Nové druhy zatím nikde
  nevznikají – katalog (`village-input.ts`) a nabídka nástavby dál jen plot, palisáda a val; scéna
  je kreslí jako palisádu (`fortification-layout.ts`), panel s ikonou palisády,
  obrana, prolomení a správce je počítají jako palisádu, dokud je nepřepíšou další úlohy.
- **Vrstvy úseku** – `segmentWall(fort, seg): WallLayer | null` (`{ kind, builtDay, state }`; bez
  valu úsek sám, na valu nástavba `segmentTop` s `topBuiltDay`; holý val či zbořená nástavba null)
  a `segmentRampart(fort, seg): RampartLayer | null` (`{ builtDay, height, outside, water }` – výška
  `seg.rampartHeight ?? fort.rampartHeight ?? 1`, `rampartOutside`, `moatDay`). `segmentKind` (druh
  základu – val, jinak hradba) je jediné čtení `seg.kind ?? fort.kind`; `layerBuilt(layer)` – vrstva
  je a je dostavěná.
- **Otevřený díl** – `segmentBuilt(seg)` stojí aspoň jedna vrstva (`builtDay`, nebo `topBuiltDay`);
  `segmentIsOpen` = nic nestojí, průlom nebo zboření. Kombinace „hradba stojí, val pod ní se staví“
  (`kind: 'rampart'`, `builtDay: null`, `topBuiltDay: den` – doplnění valu, další úloha) tak není
  mezera: hradba brání, stárne a hnije podle svého dne (`segmentState`, `segmentIsOld`,
  `segmentStands`). **Žádné čtení `builtDay === null` mimo vrstvy** – převedené jsou
  `fortifications.ts` (vylepšení, nástavba, zboření, `segmentDone` – stavba čte základ
  `segmentRampart ?? segmentWall`), `decay.ts`, `defense.ts`, `walls.ts`, `band.ts`,
  `war/march-grid.ts`, `war/battle.ts` (`blocks` = stojí hradba), `war/raid-apply.ts`,
  `steward-extras.ts` (rozdělaná stavba = některá vrstva nedostavěná), `apps/web/lib/fort-view.ts`
  (`partBuiltDay` – den valu, jinak hradby) a scéna (`segmentBuild`). Scéna dál dostává surové
  `age` / `topAge` (`sceneFortifications`).
- **`segmentBand(fort, seg): { inM, outM }`** (`band.ts`) – pás od křivky: hradba bez valu `bandM`
  (1 / 1,5 / 5,5 / 7 / 8 m), hradba na valu `wallOnRampartBandM` (10 / 10 / 12,5 / 14 / 15), holý
  val 10; val doplněný vně (`rampartOutside`) 7 m ven a dovnitř šířka hradby, nejméně 3 m. Čtou ho
  stěny, pás pro jiné stavby, pochod a příkop – [Val pod hradbou a vodní příkop](#val-pod-hradbou-a-vodní-příkop-fortification-rampartts-moatts).
- **Nová pole stavu (volitelná)**: `FortSegment.rampartOutside?`, `rampartHeight?`, `moatDay?`,
  `extraAgeDays?`, `burnedDay?`; `FortGate.pincerDay?` / `towerDay?` (null = staví se);
  `Construction.fortTarget?: WallKind` (chybí – `upgrade` na palisádu, `top` = `fort.top`)
  a `fortGate?: { segment, level: 'pincer' | 'tower' }`; `FortBuildWork` + `rampart` | `moat` |
  `gate`. Nic z toho zatím nevzniká.
- **Čísla** (`FORTIFICATIONS`): `bandM`, `minBendM`, `cornerM`, `lifeYears` (s ochozem 20,
  roštová 30, komorová 50) a `costPer100M` (s ochozem 580 čd + 210 klád, roštová 1 050 + 330
  - 100 m³ kamene, komorová 1 450 + 350 + 320 m³ – `FortCostPer100M.stoneM3?`) pro nové druhy;
    `wallOnRampartBandM`, `rampartOutside { outM: 7, minInM: 3 }`, `wallFromYear { crib: 790,
chamber: 830 }`, `walkwayAddPer100M` (150 čd + 10 klád), `pileSaves { logManDays: 1,
stoneManDaysPerM3: 1 }`. Ceny plotu a palisády komplet – Cena.
- **Kámen** (`stone.ts`): `VillageState.stoneM3?` (zásoba m³), `stoneStacks?: StoneStack[]`
  (`{ id, x, z, m3, road? }`, podmnožina zásoby) a `nextStoneStackId?` – vlastní čítač, ne `nextId`
  (jinak by se posunula id ostatních věcí a zlaté otisky). `stoneOnHand(state)`, `takeStone(state,
m3, at)` – z hromad od nejbližší k `at` (při shodě menší id), prázdná hromada zmizí, zbytek ze
  zásoby bez hromady; `addStone(state, m3, at | null)` – hromada u cesty jako klády
  (`logPilePlace`, spojení do `LOG_PILES.joinM`, null = u cesty nejblíž dvorci – `logArrivalPoint`);
  `quarryNear(obstacles, at)` – nejbližší skalní výchoz na mapě sídla `{ x, z, distanceM }`, bez
  výchozu null. Kámen přibývá jen z lomu – Lom a kámen níž.
- **Lom a kámen** (`quarry.ts`, `quarry-area.ts`, `rules-stone.ts` – `STONE`; fortifications.md
  – Kámen, Lom jako plocha u skal – Martin 14. 11. 2026): lom je **plocha u skal**.
  `VillageState.quarries?: Quarry[]` (`{ outcropId, x, z, rotation, builtDay, rock? }`, jen
  dostavěné; id lomu = id nejbližšího výchozu, u výchozu jeden; `x, z, rotation` = střed
  a natočení plochy, `rock` = bod lámání na okraji výchozu nejblíž ploše; starší lom stál na
  středu výchozu bez `rock` – převod `quarry-area` níž). `nearestOutcrop(obstacles, at, reachM)`
  – nejbližší výchoz podle vzdálenosti od okraje (kruh `OUTCROP_RADIUS_M × velikost`, `edgeM`),
  `hasOutcrop(obstacles)`, `rockPointToward`. `checkQuarryPlacement(landscape, village, position, obstacles)` → střed do
  `STONE.quarryArea.rockReachM` (50 m) od okraje (`QUARRY_NO_ROCKS` bez výchozu na mapě,
  `QUARRY_TOO_FAR`), `QUARRY_TAKEN` (i rozestavěný – `Construction.quarryOutcrop` s polohou,
  v prohlížeči `PlacementVillage.quarries`), půdorys `quarryAreaFootprint` (8 × 8 m) na rovině
  (`checkStructureTerrain` – rozdíl výšek nejvýš 1 m, ne ve vodě), ne na výchozu
  (`QUARRY_ON_ROCK`), volný (`checkFootprintFree` bez polí a lesa vsi; plochu lomu zná
  i `checkFootprintFree` ostatních staveb – `OVERLAPS_QUARRY`); překážky na ploše zůstanou.
  `startQuarry(state, day, landscape, obstacles, position, village)` (záměr stavby `{ kind:
'quarry' }`, `BuildKind` `quarry`, stavba `quarry` za `STONE.quarryLaborManDays` = 20 čd,
  poloha = plocha, `quarryRock`), dostavění `finishQuarry` (přenese `rock`). Cesta k lomu
  (`village-roads.md` – Kostel, molo, lom a most): vchod `quarry:<id výchozu>` metr za okrajem
  plochy nejblíž dvorci (`quarryEntrance`). Bez výchozu na mapě
  je tlačítko zašedlé (`buildOptions` – `blocked`). `nearestQuarry(state, at)` – podle středu
  plochy (dovoz se měří od plochy). `quarryManDaysPerM3(d, rockM?)` = `quarryBreakManDaysPerM3
(rockM)` (lámání `STONE.quarryManDaysPerM3` = 1 + nošení bloků `blockCarryManDaysPerM3` po
  `STONE.carry.blockKg` 40 kg; `rockM` = `quarryRockM(quarry)` od plochy k `rock`, starší lom
  undefined – bloky se nenosí) + nošení z plochy v nůších `stoneCarryManDaysPerM3(d)` (Nošení
  kamene a vůz níž). Cena stavby si `rockM` pamatuje: `ChurchSite.quarryRockM`,
  `fortStone.rockM` (`fortStonePlan`), zásoba z lomu (`stockQuarryingManDays`). Zásoba:
  `orderQuarrying(state, day,
outcropId, m3)` (celé m³ v `STONE.stockOrderM3`, bez lomu `QUARRY_MISSING`) → stavba
  `quarrying` (`stoneOrderM3`) za m³ × `quarryManDaysPerM3` od lomu k `logArrivalPoint`; hotová
  složí kámen `addStone(…, null)`. Zrušení (`returnConstructionStone` v `cancelConstruction`):
  lámání složí nalámaný podíl (`done / cost`), hradba vrátí `stoneFromPile × (1 − done / cost)`.
  **Převod `quarry-area`** (`quarry-move.ts`; Martin 15. 11. 2026 „oprav stávající lom ve Vlkově“,
  `VILLAGE_MIGRATIONS` – oba, bez krajiny počká): `needsQuarryMove` (lom bez `rock` nebo stavba
  `quarry` s polohou bez `quarryRock` a bez značky) → `withQuarriesBesideRocks` (mutuje kopii):
  výchoz z vrstvy podle id (`obstacleIndex`), plocha `quarrySiteNear` s cílem bod okraje výchozu
  ke středu vsi (`rockPointToward` k `planCentre`) nad
  `placementVillageOf(state, lastDay)` bez přesouvaného lomu – napřed s `outcropId` (jen místo, kde
  je jeho výchoz nejbližší), jinak bez něj: lom pak dostane id výchozu nejbližšího ploše a zakázky
  s ním (`quarryOutcrop`, `fortStone.outcropId`, `ChurchSite.quarryId` – `retargetQuarry`).
  Přepíše `x, z, rotation` a `rock` (stavba `position`, `quarryRock`), uložené `stoneCart` staveb
  z toho lomu zahodí (spočítají se od plochy); ceny zakázek (`cost`, `fortStone.distanceM/rockM`,
  `ChurchSite.quarryDistanceM/quarryRockM`), `done` a hromady kamene zůstanou. Bez místa nebo
  výchozu ve vrstvě lom zůstane na výchozu; značka `VillageState.oldQuarriesMoved` – jednou
  (výsledek nezávisí na kouscích dopočtu). Vlkov (DB 15. 11. 2026): výchoz 54621080 nemá rovné
  místo, kde by byl nejbližší – lom jde 25 m na sever k výchozu 54623272 (bloky 9 m).
  Use-casy `placeQuarry`, `orderStoneQuarrying` (právo `build`). Web: katalog (zkratka L, ikona
  `public/icons/build/lom.png` – plocha u šedé skály s bloky, kvádry, krumpáčem a nůší,
  `icon_lom` v `tools/blender/icons.py`), umisťování `quarry` (značka plochy 8 × 8 m), scéna
  `stone-piles.ts`
  - `stone-pile-layout.ts` (díly `stone-pile-a/b` ze `siege.glb` – na ploše donesené bloky,
    přisekaný kámen a bloky v zásobě, u výchozu vylomené bloky `QUARRY_ROCK_PILE`; scene-village.md
    – Lom),
    výběr lomu (klik do 4 m) s tlačítky „nalámat 10 / 50 m³“ (`selection/quarry.tsx`), horní lišta
    `village-stone` (ikona `public/icons/resources/stone.png`).

## Stav vsi (Ú5.2)

- **Nošení kamene a vůz** (`quarry.ts`, `crafts/cart-jobs.ts`, `core/simulate-hauls.ts`;
  fortifications.md – Kámen, Nošení kamene a vůz; Martin 12. 11. 2026: „A“):
  `stoneCarryManDaysPerM3(d)` = `STONE.carry.kgPerM3 ÷ basketKg` cest × (2d ÷
  `WATER_FETCHING.speedMps` + `loadS`) ÷ `WATER_FETCHING.dayHours` h (0 m ≈ 0,14, 100 m ≈ 0,6,
  300 m ≈ 1,53 čd/m³). Lámání stavby: kostel má fázi `quarry` (`churchQuarryLeft`), ostatní přes
  `constructionStoneWork(c)` → `{ outcropId, ahead, share }` – zakázka do zásoby celá (`share` 1),
  hradba s `fortStone` podíl lámání v práci úseků (m³ × `quarryManDaysPerM3` ÷ součet úseků, týž
  pro všechny úseky), kácení dřeva napřed (`ahead`); hradba ze starší vsi (bez `fortStone`) lámání
  nerozlišuje. **Vůz** (`CART_JOBS.stone`, pátá jízda po vodě): `planStoneCarts` v `planCartJobs`
  dá stavbám v pořadí staveb po jednom volném dvoukoláku (`stoneSource` – kostel s kameníkem
  a stavbyvedoucím a se zbytkem lámání, nedokončená zásoba k `logArrivalPoint`, hradba
  k `fortStone.at`), jízda z lomu `stoneCartDrive` (`CartDrives` s `from`) se uloží
  `Construction.stoneCart` (null = nedojede), `stoneCartOffer` jen když posádka na m³
  (`cartTripManDays` ÷ 0,16 m³) < nošení na m³; `StoneCart { maxM3 (náklad × cartTripsPerDay),
crewPerM3, carryPerM3, breakPerM3, loadM3 }` → `CartJobsDay.stone` (`breakPerM3` – lámání
  a nošení bloků na plochu, které vůz nenahradí: kostel `ChurchSite.quarryRockM`, ostatní
  `constructionStoneBreak`). Ve stavbě (`build(…, stone)` →
  `constructionNeed` / `invest` s `cart`): posádka jde z práce stavby a co vůz uveze, se nenosí –
  `stoneCartProgress(práce, share, cart)` = práce + m³ vozem × (nošení − posádka), m³ vozem =
  min(`maxM3`, share × práce ÷ (`breakPerM3` + nošení − share × (nošení − posádka))) – nejvýš to, co se ten
  den nalámalo; potřeba dne obráceně (`stoneCartLabor`). `investStoneWork` / `allocate` kostela
  vrátí `StoneDay { outcropId, manDays (lámání a nošení), crew, m3, trips }` →
  `ConstructionWork.quarry` (rozdělení práce dne – `quarryShares` v `labor-report.ts`: `quarry`
  u lomu, `haul` s `job: 'stone'` a `carts: 1` u lomu, zbytek na místě stavby). Jízdy vozu
  s kamenem se zapíšou do deníku jízd dne (`buildDay` v `simulate-work-apply.ts`: `StoneDay.trips`
  na konec uložené trasy `Construction.stoneCart`, dvoukolák) a `flushCartTrips` je přičte do
  ročního provozu cest. Poptávku po vozech zná `stoneDemand` (`simulate-hauls.ts`, volá ho
  `jobsDemand`): jedna jízda na stavbu se stejnou nabídkou jako `planStoneCarts`, úspora dne =
  `maxM3` × (nošení − posádka). Robota
  hostů na hradbu vůz nemá.
- **`VillageState.fortifications?: Fortification[]`** (`fortification/types.ts`, přes
  `types-fortifications.ts` v `types/index.ts`) – volitelné, starší vsi ho nemají.
  `Fortification { id, points?, grid?, cells?, kind, top?, segments, gates, rampartHeight? }` –
  `points` od obvodu z bodů, `grid` a `cells` jen u opevnění po čtvercích do převodu
  (`withFortPoints`); tvar (křivka, úseky, pás) se z bodů vždy spočítá znovu (`outlineOf`).
- **`FortSegment { index, builtDay (null = základ nestojí), topBuiltDay?, state, breachedDay?, kind? }`** –
  `kind` jen u rozdělaného vylepšení (úsek s hotovou palisádou `'palisade'`, `segmentKind`).
  `state` plní chátrání (Ú5.4), `breachedDay` válka (další úlohy F5). Čte se jen přes vrstvy –
  [Druhy hradeb a vrstvy úseku](#druhy-hradeb-a-vrstvy-úseku-lifets-bandts-stonets). Díl s branou
  smí mít vlastní hradbu kusu před / za bránou (`beforeGate` / `afterGate`, volitelné) – [Kusy
  dílu s branou](#kusy-dílu-s-branou-fortificationgate-partsts-martin-8-11-2026-hradba-je-hradba-brána-je-brána).
- **Stavba `'fortification'`** (`ConstructionKind`, `LandTaker`) s `fortificationId`, `fortWork`
  (`FortBuildWork`: `build` | `upgrade` | `top` | `rebuild` | `restore`),
  `fortSegments` (`FortSegmentWork { index, cost }` –
  úseky v pořadí práce). `cost` = kácení vyhrazených stromů (`woodFellingCost`) + práce úseků.

## Stavba po úsecích (`fortifications.ts`)

- **`checkFortificationPlacement(landscape, village, obstacles, points, kind)`**
  (`placement-fortifications.ts`) → `FortPlacementCheck` (obvod, překážky v pásu, `clearedTrees`,
  `takenLand`). Pořadí: neplatné body (`FORT_BAD_POINTS` – konečná čísla, nejvýš 400), tvar
  (`fortShapeError` – `FORT_TOO_FEW`, `FORT_SHARP` a `FORT_CROSSING` s místem problému,
  `FORT_TOO_SMALL`), pás uvnitř krajiny (`FORT_OUTSIDE`), dotyk s jiným opevněním – překryv křivek
  nebo bližší než 5 cm (`FORT_TOUCHES`, i obvod uvnitř jiného), voda pod pásem (`FORT_OVER_WATER`),
  `checkFootprintFree` s `DWELLING_LAND` (obydlí → `FORT_OVER_BUILDING`, jinak důvod překryvu –
  hřbitov, ohrada, humno, modla, svatyně, milíř, branka souseda), skalní výchoz, posvátný háj a dub.
  Obilné jámy kontrola nezná – stejně jako u ostatních staveb (`placementVillageOf`). Val vezme
  kusy polí a sadů pod pásem (`takenLandUnder`), stejně široké hradby – s ochozem, roštová
  a komorová (pás 5,5–8 m; návrh Clauda); plot a palisáda ne – překážky dílů pod nimi patří poli
  a sadu. Nové opevnění (`reserve`, výchozí bez `only`): krajina, dotyk (o `outM` dál), voda,
  stavby, výchoz a posvátná místa v celém vyhrazeném pásu druhu (`reservedBand` – `spanPieces`
  přes křivku); překážky a díly polí jen v pásu druhu, jak se postaví.
- **`startFortification(state, day, landscape, obstacles, { points, kind }, walk?)`** – napřed
  `walkway` → `FORT_WALKWAY_NEW` a rok (`wallYearReason` podle `day` = `state.lastDay` akce), pak
  kontrola umístění; brány samy (`autoGates` s osami všech pevných cest vsi `state.roads.roads`,
  kotva dvorec, bez něj průměr poloh obydlí), val ubere pole a sady
  (`giveWayToBuilding(…, 'fortification')` – sad ustoupí valu jako obydlí), překážky pásu osadníci
  odstraní hned (`recordClearedObstacles`, dospělé stromy dají klády na hromadu). Plán
  `segmentPlan(shapes, indices, target, from?)` → `FortWorkPlan { segments, wood, stoneM3? }`
  (kámen po úsecích).
- **`pushWork(next, day, obstacles, input, walk)`** → důvod nebo null. **Cena předem jen klády
  a kámen**: klády celé stavby (součet nahoru na celé) z hromady, zbytek vyhradí mezi nejbližšími
  stromy k těžišti plochy (`planWoodFrom` s `fellManDaysPerTree: pileSaves.logManDays` – strom
  opevnění za 1 čd × `distanceFactor`, ne obecné 2 čd); chybí → `FORT_NO_WOOD`. Kámen
  `fortStonePlan(state, need, at)`: napřed z hromad (`stoneOnHand`, `takeStone` od nejbližší
  k těžišti; stavba si pamatuje `stoneFromPile`), zbytek na zakázku v nejbližším dostavěném lomu
  vsi (`nearestQuarry`) za `quarryManDaysPerM3` × m³ (lámání a nošení na vzdušnou vzdálenost;
  stavba si pamatuje `fortStone` – lom, m³, vzdálenost a těžiště); bez lomu → `FORT_NO_STONE(chybí)` („Chybí N m³ kamene. Ves nemá lom.“), stav se
  nemění – výchoz na mapě bez stavby lomu nestačí. Lámání se rozpočítá
  do práce úseků podle jejich kamene (`fortSegments[].cost` – úsek je hotový i s kamenem; pořadí
  práce ani `workFortification` se nemění). Práce se nečeká. Cena překážek pásu se k práci nepřičítá – cena je jen podle délky (návrh
  Clauda). Rozdělaná stavba drží uloženou `cost` a `fortSegments` – ceny komplet ji nepřecení.
- **Pořadí úseků** `fortWorkOrder(count, gates, anchor)` – od úseku brány nejblíž kotvě (při shodě
  menší úsek) po směru hodin, uložené v `fortSegments` stavby (pozdější dvorec pořadí nezmění).
- **Práce** – `build` (`simulate-build.ts`) rovným dílem s ostatními stavbami, `invest` jako
  u obydlí (`done`, `fellAsWorked` – stromy jako první část práce) a `workFortification`: úsek je
  hotový v den, kdy `done` přejde konec jeho práce (kácení + úseky před ním + on) – `builtDay`,
  `state` 1; vylepšení `kind: 'palisade'` (plot do té doby stojí), nástavba `topBuiltDay`. Pořadí
  kroků dne se nemění, výsledek nezávisí na kouscích dopočtu. `finishFortification` v kroku 4:
  vylepšení na všech úsecích → `kind = 'palisade'` a `segment.kind` zmizí; kronika
  `construction-finished`.
- **`startFortificationUpgrade(…, { fortificationId, work, top? })`** – `upgrade` jen u plotu
  (`FORT_NOT_FENCE`, `FORT_ALREADY_PALISADE`): kontrola umístění pásu palisády bez sebe sama,
  úseky, které palisádu ještě nemají, za cenu palisády (`fortificationCost('palisade', …, 'fence')`),
  plot nic nevrací. `top` jen na valu (`FORT_NOT_RAMPART`), celý postavený (`FORT_RAMPART_UNFINISHED`),
  úseky bez nástavby za cenu samotného plotu nebo palisády po délkách valu (ochoz `FORT_WALKWAY_NEW`,
  roštová a komorová podle roku – vstup je zatím nenabízí); rozdělanou nástavbu jen stejným druhem
  (`FORT_TOP_DONE`). `FORT_BUSY`, když na dílech, které by stavba měnila, běží jiná stavba
  (vylepšení: díly bez palisády; nástavba: celý val) – [Vylepšení po
  úsecích](#vylepšení-po-úsecích-fortification-upgradets-fortificationupgradets).
- **`addGateToFortification(state, geo, fortificationId, position)`** – `addGate` na obvod
  (`FORT_GATE_OFF`, `FORT_GATE_TAKEN`), kdykoli, nic nestojí. Use-case volá `addGateOrRebuild` –
  klik do dílu se zbořenou branou postaví bránu znovu do otvoru (Otvor po zbořené bráně, D45).
- **Zrušení** (`cancel-construction.ts`, `dropFortificationWork`): hotové úseky stojí, nehotové
  jsou mezera (`builtDay` null – pás mezery jiným stavbám nepřekáží); nové opevnění bez hotového
  úseku zmizí celé, nástavba bez hotového úseku zruší `top`. Nespotřebované dřevo se vrátí
  (`returnConstructionWood`).
- **Robota hostů** napřed do opevnění – až Ú4.5 (`VillageState.guests` zatím není; komentář
  v `labor.ts`).

## Vylepšení po úsecích (`fortification-upgrade.ts`, `fortification/upgrade.ts`)

Plán hradeb Úloha 8 (nahrazuje Úlohu 9 plánu bourání); fortifications.md – Hradby a obrana, Druhy
a postup vylepšení; demolition.md – Opevnění.

- **Víc staveb na opevnění** (Martin 8. 11. 2026 – „B“): každý úsek zvlášť, jedna stavba na díl.
  `fortRuns(constructions, id)` (`fortification/runs.ts`) → `FortRuns { byIndex, all }` – práce
  a cíl (`FortSegmentRun { work, target }`) po dílech z `fortSegments`; stavba nového opevnění
  (`build`) a stavba bez dílů na celém obvodu (`all`). `busySegments` – díly s běžící stavbou;
  `FORT_BUSY` vrací vylepšení, nástavba i zboření jen, když běží stavba na některém z jejich dílů.
  `runTarget(run)` – hradba, kterou práce staví (`fortTarget`, starší `upgrade` palisádu).
  Stavba bere práci ze společné práce rovným dílem jako ostatní stavby (`simulate-build.ts` beze
  změny). Obyvatelé dál nepřestavují ani neobnovují opevnění, na kterém běží jakákoli stavba
  (`decay.ts` – po dílech až Úloha 10).
- **Stěny** – `segmentBlockKind(fort, seg, work)` bere `FortRuns` (nebo jednu práci pro celý obvod –
  starší volání a testy): díl s rozdělaným vylepšením blokuje pásem cílové hradby (bez valu), na valu
  pásem valu; zbořený díl, který vylepšení staví znovu (`fortTarget`), blokuje pásem cílové hradby
  (staveniště). Bez nových staveb bit po bitu jako dřív (`fortification-paths` beze změny).
- **Co na dílu stojí** – `upgradeBase(fort, seg)` → `wall` (stojící hradba `{ wall, onRampart }`,
  i prolomená), `rampart` (holý val, i se zbořenou nástavbou), `gap` (zbořený nebo nedostavěný
  díl). `needsUpgrade(base, target)` – hradbu stejnou či vyšší vylepšení nechá (stupně
  `WALL_ORDER`, `wallRank`).
- **`startSectionUpgrade(state, day, landscape, obstacles, { fortificationId, segment, target },
walk?)`** – úsek s dílem `segment` (`sectionOf`), `null` = „Vylepšit vše“ (všechny díly v jedné
  stavbě, zbořené díly vynechá – demolition.md). Díly úseku mezi branami, které cíl ještě nemají:
  stojící nižší hradba za `fortificationCost(target, délka, from)` (skok o víc stupňů za cenu
  cílového, ochoz z palisády přístavba 150 čd + 10 klád na 100 m), holý val a mezera za cenu nové.
  **Kusy úseku = `sectionPieces`** – přesně hradba mezi okraji bran (Martin 8. 11. 2026: „Hradba
  je hradba, brána je brána.“): celé díly a z dílů s branou kus od okraje brány do úseku
  (`FortSegmentWork.part`, cena podle délky kusu); „Vylepšit vše“ = kusy všech úseků. Kus se čte
  přes `gatePartView` (viz Kusy dílu s branou níž), kus zbořený se sousedním úsekem je mezera –
  cílová hradba za cenu nové. Brána se nevylepšuje. Pořadí práce `fortWorkOrder`, celý díl před
  kusem (před bránou před kusem za ní).
  Kontroly v pořadí: rok (`wallYearReason` podle `day` = `state.lastDay` akce), nic k vylepšení
  (`FORT_UPGRADE_NONE` „Úsek už takovou hradbu má.“), ochoz jen na stojící palisádu
  (`FORT_WALKWAY_NEW`; Martin 8. 11. 2026: „ne – napřed palisáda, pak vylepšení v podobě ochozu“),
  `FORT_BUSY` (`pieceBusy` – kus dílu s branou se srazí jen s prací na celém dílu nebo na tomtéž
  kusu), umístění. **Umístění** – `checkFortificationPlacement(…, kind, only, bendRanges)`: `only`
  = díl → šířka pásu cílové hradby (bez valu `bandM`, na valu `wallOnRampartBandM`), jen díly, kde
  se pás rozšíří, a mezery (pás celého dílu s branou); ohyb jen v kusech obvodu úseku
  (`outlineBend(outline, reach, only, ranges)` – u dílu s branou jen kus bez brány) – ostřejší než
  nejmenší ohyb cíle `FORT_BEND_KIND` („Ohyb je na tento druh příliš ostrý.“); pás, voda, stavby,
  skalní výchoz, posvátný háj a dub jako u nového opevnění (bez sebe sama); překážky osadníci
  odstraní, široké hradby vezmou díly polí a sadů (`giveWayToBuilding`). Klády a kámen předem
  (`pushWork` – `FORT_NO_WOOD`, `FORT_NO_STONE`). Stavba `fortWork` `upgrade` (bez valu) nebo
  `top` (některý díl na valu) s **`fortTarget`**; nic se na dílech na začátku nemění – stará hradba
  stojí a brání, dokud díl není hotový.
- **`sectionUpgrades(state, day, landscape, obstacles, { fortificationId, segment }, walk?)`** →
  `FortUpgradeOption { target, laborManDays, logs, stoneM3, block }[]` – stupně, na které by se
  v úseku něco změnilo (vyšší než nejnižší stojící hradba; na mezeře a holém valu všechny), cena
  bez kácení a lámání a důvod z `startSectionUpgrade` (na klonu). Rozhraní ji volá pro každý úsek
  a pro celé opevnění (`fortificationViews` – [web-ui.md](web-ui.md), Opevnění v rozhraní).
- **Práce** – `segmentDone` / `workFortification` pro stavbu s `fortTarget`: díl (kus dílu brány
  podle `gatePartView`) je hotový, když na něm stojí cílová hradba (`upgradeDone`).
  `completeUpgrade(fort, seg, target, day, part?)` – s `part` totéž na pohledu kusu a zápis zpět
  (`storeGatePart`); mezera dostane hradbu bez valu (`builtDay`, stav
  1, `kind`, zmizí `demolishedDay`, nástavba a údaje valu); na valu nástavba (`top`, `topBuiltDay`);
  bez valu nový `kind` a `builtDay`. Ochoz je přístavba – palisáda drží `builtDay` (na valu
  `topBuiltDay`) i stav. Průlom a ohořelý průlom vylepšení zavře. Konec (`finishFortification`):
  `settleUpgrade` – mají-li všechny nezbořené díly týž druh jiný než opevnění, stane se druhem
  opevnění (plot celý palisádou je palisáda; i pro starší `upgrade`), opevnění bez valu ztratí
  nástavbu. **Zrušení** (`dropFortificationWork`): hotové díly mají cílovou hradbu, ostatní starou –
  nic se nevrací ani nemaže. Zboření, po kterém nestojí žádný díl, opevnění smaže jen bez jiné běžící
  stavby; díl brány bez obou kusů hradby se nepočítá (`fortWallStands`) – brány bez hradby zmizí
  s opevněním, starší vsi s visícími branami převádí `withoutOrphanGates` (migrace `orphan-gates`). Přestavba (`rebuild`) pozná nástavbu podle valu dílu (`segmentRampart`), ne podle druhu
  opevnění – díl bez valu v opevnění s valem se přestaví jako hradba.
- **Akce** – `upgradeFortification` (use-case) a záměr `fortification-upgrade` (`build-intent.ts`)
  s `target` (a `segment`) volají `startSectionUpgrade`, bez něj starší `startFortificationUpgrade`
  (správce, panel celého opevnění) beze změny výsledku.
- **Rozhraní** (plné v Úloze 17 – [web-ui.md](web-ui.md), Opevnění v rozhraní): `VillageFortSection` nese průběh, práci a id stavby na
  dílech úseku (`selectionDetails` je dá panelu úseku – zrušení té správné stavby);
  `SceneFortSegment.work` – práce stavby dílu, když na opevnění běží víc staveb (`segmentBuild`
  čte `look.work ?? fort.work`). Scéna nových druhů ve stavbě a vytyčení po dílech – Úloha 18.

### Kusy dílu s branou (`fortification/gate-parts.ts`; Martin 8. 11. 2026: „Hradba je hradba, brána je brána.“)

- **Stav:** díl s branou má kus před bránou (od začátku dílu po okraj brány), bránu a kus za
  branou. Kus, jehož hradba se liší od dílu, má vlastní vrstvy **`FortSegment.beforeGate` /
  `afterGate`** (`FortGatePart` = `kind`, `top`, `builtDay`, `topBuiltDay`, `state`,
  `extraAgeDays`, `rampartOutside`, `rampartHeight`, `moatDay` – týž význam jako na dílu, chybějící
  `kind` = druh opevnění). Vrstvy dílu drží bránu a kus bez vlastních vrstev; průlom a zboření
  celého dílu zůstávají dílu,
  zboření kusu dál `demolishedBeforeGate` / `demolishedAfterGate`. Volitelná pole – starší vsi
  beze změny, opevnění bez těchto akcí počítá vše jako dřív (zlaté otisky).
- **Čtení:** `gatePartView(seg, part)` – vždy kopie dílu s vrstvami kusu, zbořený kus jako zbořený
  díl (`demolishedDay`, stav 0); `gatePartAt(gateM, s)` – kus podle polohy (před středem brány
  `before`); `gatePartLengthM` – délka kusu bez brány; `gatePartPieces(seg)` – díl s vlastními
  kusy jako dva kusy, každý s druhým jako zbořeným (stěny pochodu); `wallSpotSegment` – kus u místa
  prolomení hradby v bitvě (delší kus).
- **Zápis:** `storeGatePart(fort, seg, part, view)` – vrstvy kusu (shodné s dílem se neukládají),
  postavený kus už není zbořený. Mají-li pak oba kusy stejnou hradbu (druh základu a hradby)
  a brána jinou, brána ji převezme od tohoto kusu – druhý kus si nechá vlastní vrstvy jen se
  stářím jiným než brána (návrh Clauda). `settleUpgrade` počítá i druhy kusů a `settleGateParts`
  po změně druhu opevnění kusy uklidí.
- **Kdo čte kus podle polohy:** vylepšení (`upgradePlan` – `sectionPieces`, `upgradeBase` pohledu
  kusu), doplnění valu (`rampartPieces` – val vně po okraj brány, `startRampartOn` na pohledu kusu,
  zrušení `revertRampartAddition` na kusu; napuštění příkopu i kusům s valem – `finishMoatFill`), zboření (cena a klády kusu), běžící práce (`FortRuns.byPart`, `runOn(work, index, part)`,
  `pieceBusy` – úseky po obou stranách brány se nesrazí, `busySegments` dál celý díl pro chátrání),
  stěny (`fortBlockingSegments` – `parts` s druhem pásu kusů, `fortWalls` pás každého kusu, klíč
  `fortLayoutKey`), pás (`fortificationBand` – díl podle nejširšího kusu), mezery a obrana
  (`fortGaps` – shnilý či zbořený kus jako mezera vedle brány, `fortHasWall`), pochod
  (`march-grid.ts` – `gatePartPieces`), bitva (`battle.ts` – stěna po kusech, místo prolomení
  `wallSpotSegment`; `ladders.ts`), chátrání, přestavba a údržba (`decay.ts` – kus chátrá,
  přestavuje se a udržuje po svém podle délky kusu; přestavba celého dílu bez kusů s vlastní
  hradbou), panel úseku (`partsState` po kusech `sectionPieces`, stavba úseku podle kusů)
  a scéna (`SceneFortSegment.before` / `after` – stáří a průběh kusu, `fortBuilds(fort).at(segment,
s)` v `fortification-layout.ts`).

## Val pod hradbou a vodní příkop (`fortification-rampart.ts`, `moat.ts`)

Plán hradeb Úloha 11; fortifications.md – Hradby a obrana, Druhy (dvě vrstvy, doplnění valu, vodní
příkop), Cena. Scéna valu vně, vody a ledu (Úloha 18) – `docs/code/scene-village.md`, Opevnění ve
scéně.

- **Doplnění valu** – `startRampartAddition` (stav, den, krajina, překážky, opevnění a díl úseku –
  `segment` null = celé opevnění, chůze): díly úseku s dostavěnou hradbou bez valu (ne prolomené
  ani zbořené – `canAddRampart`); díl s branou až s valem po obou stranách brány (jako
  vylepšení). Důvody `FORT_RAMPART_DONE` „Úsek už val má.“ (i rozestavěný), `FORT_RAMPART_NO_WALL`
  „Val se doplňuje jen pod stojící hradbu.“, `FORT_BUSY` a důvod z umístění –
  `checkFortificationPlacement` s druhem `rampart` a pásem přes křivku (`FortBandSpan` – 7 m ven,
  dovnitř šířka hradby), ohyb valu 8 m, dotyk s jiným opevněním i vnějším okrajem; val vezme díly
  polí a sadů (`giveWayToBuilding`). Cena valu (`fortificationCost`, 150 čd na 100 m), bez klád;
  stavba `fortWork: 'rampart'`.
- **Přepis při zahájení** (`fortification/rampart.ts` – `startRampartOn`): `kind: 'rampart'`, `top`
  = hradba, `topBuiltDay` = dřívější `builtDay`, `builtDay: null`, `rampartOutside: true` – „hradba
  stojí, val se staví“: díl není mezera, hradba brání a stárne dál, staveniště blokuje celým pásem
  od zahájení. `rampartHeight: 1` jen u opevnění se sníženým valem (návrh Clauda – jinak díl sleduje
  výšku valu opevnění a jeho údržbu). Dokončení dílu dá jen `builtDay` (stav, stárnutí a průlom
  hradby zůstanou); `settleUpgrade` opevnění s valem vně na val nepřevede.
- **Zrušení** (`dropFortificationWork` → `revertRampartAddition`): díly bez hotového valu jsou
  přesně jako před zahájením (druh, `builtDay` hradby, stav, `extraAgeDays`); hotové díly val mají.
- **Pás přes křivku** (`band.ts`): `spanPieces` – kusy pásu mezi dvěma okraji od křivky (dovnitř
  kladně, vně záporně), u vydutého ohybu, kde se boční hrany zkříží, trojúhelník u vnitřního okraje;
  `bandPieces` je `spanPieces` od křivky (beze změny). `bandLine` – rovnoběžka s křivkou podél dílu
  (osa příkopu). `fortificationBand` přidá dílům s valem vně jejich vnější pás; `bandWidthOf` u nich
  počítá dovnitř jen šířku hradby (i cílové při vylepšení – `targetBand` ve
  `fortification-upgrade.ts`).
- **Stěny** (`walls.ts`): `fortBlockingSegments` vrací u valu vně `outside` (7 m ven, dovnitř šířka
  hradby – při vylepšení cílové –, nejméně 3 m); stěny ze `spanPieces`, otvor brány přes celý pás
  (hráz), objížďka (`detourPoints`) u dílu s valem vně a u jeho sousedů o 7 m dál; `fortLayoutKey`
  přidá `:o7/3` jen u nich. Pochod (`march-grid.ts`) tím dostane buňky valu vně – se stojící
  hradbou stěna, bez ní pás valu.
- **Čára hradby** (`band.ts` – `wallLineInM`; Martin 9. 11. 2026 – hradba na koruně valu): hradba
  na valu stojí na koruně – u valu na křivce (opevnění druhu val) 7 m od křivky (příkop 4 m + půl
  paty 3 m), u valu doplněného vně na křivce (0) – hradba se nehýbe, val se nasype pod ni a před ni
  (pás výš). Pás, stěny a pochod beze změny; čáru čte bitva (`docs/code/war.md` – Hradba na koruně
  valu), scéna vsi kreslí hradbu na koruně odjakživa (`crownLift`).
- **Vodní příkop** (`fortification/moat.ts`): osa příkopu `moatAxisOffsetM` = −`outM` + 2 m (val na
  křivce 2 m uvnitř, val vně 5 m vně). `moatSource` – nejbližší vodní políčko (potok, řeka, tůň) do
  `moat.reachM` (30 m) od osy dílu (střed políčka, při shodě menší index): hladina `levelM` = výška
  terénu políčka, `distanceM`. `moatSegments` – díly úseku (i díl s branou na jeho konci)
  s hotovým nezbořeným valem; zdroj je díl nejblíž vodě s dnem (nejvyšší terén osy −
  `rampartBand.ditchDepthM` 1,5 m) pod hladinou, voda zaplní souvislé díly s dnem pod hladinou.
  `startMoatFill` – důvody `FORT_MOAT_NO_RAMPART`, `FORT_MOAT_NO_WATER` „Příkop nedosáhne k vodě.“,
  `FORT_MOAT_DONE`, `FORT_BUSY`; strouha `moat.manDaysPerM` (¼ čd) na 1 m nenapuštěných dílů,
  `fortWork: 'moat'`. Voda přijde naráz s koncem stavby (`finishMoatFill` – `moatDay`; návrh
  Clauda: strouha napustí příkop, až je hotová); zrušení nic nenapustí, srovnaný val příkop ztratí.
- **Voda v pochodu a přechodu**: `moatDitchPieces` – pás příkopu 4 m napuštěných dílů bez kusu pod
  tětivou brány; `marchGrid` z něj (mimo `moatFrozen` – měsíce 12, 1, 2) dá buňky `MARCH_WATER`
  s tempem 0, buňky brány zůstanou průchozí. `assaultSteps` – zasypat vodní příkop jen mimo bránu
  (brána má hráz či most – návrh Clauda).
- **Akce**: use-casy `addFortificationRampart`, `fillFortificationMoat`
  (`application/fortification-rampart.ts`, právo `build`), server actions
  `addFortificationRampart` a `fillFortificationMoat`, tlačítka Doplnit val a Napustit příkop
  v panelu úseku ([web-ui.md](web-ui.md)). Druhý klik na Doplnit val vrátí `FORT_RAMPART_DONE`
  (val se do dílů zapíše hned se staveništěm), druhé Napustit `FORT_BUSY`. Testy
  `fortification/__tests__/rampart-addition.test.ts`, `moat.test.ts`
  a `application/__tests__/fortification-section-actions.test.ts`.

## Klešťová brána a věž (`fortification-gate.ts`, `fortification/pincer.ts`)

Plán hradeb Úloha 13; fortifications.md – Hradby a obrana, Brány, Životnost a údržba. Bitva
s uličkou a věží (Úloha 19) – `docs/code/war.md`, scéna ramen a věže (Úloha 18) – `docs/code/scene-village.md`,
tlačítka Úloha 17.

- **Stav brány** (`FortGate`): `pincerDay` a `towerDay` – den dokončení, `null` = staví se, chybí =
  bez vylepšení; `towerExtraAgeDays` – stárnutí věže navíc za nedodělanou údržbu.
- **Geometrie** (`pincer.ts`, jen sčítání a odmocnina): osa brány = střed tětivy (`gateChord`),
  směr dovnitř jako otvor brány ve stěnách – ulička jde kolmo na tětivu, ne podél skutečné cesty
  (návrh Clauda). `pincerArms` – dva obdélníky ramen `pincerGate.alleyWidthM` (4 m) od sebe, od
  vnitřního okraje pásu `alleyLengthM` (12 m) dovnitř, každé široké jako pás palisády s ochozem
  (5,5 m); `pincerAlley` – ulička mezi nimi; `pincerSpace` – ulička i s rameny `clearM` (12 m)
  dovnitř. Vnitřní okraj pásu = pás blokujícího dílu (`fortBlockingSegments` – druh, u valu vně
  `inM`).
- **Kontrola** (`checkGateUpgrade`, pro rozhraní `gateUpgrade(state, landscape, input)` ke dni
  `state.lastDay` – cena `FortCost`, nebo `{ reason }`): brána na dílu (`FORT_UNKNOWN`), hradba dílu
  s ochozem – `pincerWallAllowed` (`pincerGate.walls`: palisáda s ochozem, roštová, komorová); plot,
  palisáda bez ochozu ani holý val ne, klešťová ani věž (`FORT_GATE_LOW` „Bránu jde vylepšit až
  u hradby s ochozem.“; Martin 9. 11. 2026). Úroveň, kterou brána už má (i rozestavěnou), tím
  neprojde – stojící klešťová brána či věž starší vsi u palisády bez ochozu zůstane a dostane
  „hotovo“ (žádný převod), novou věž na ni nepřidá nikdo; `decideTowerRebuilds` přestaví dožilou
  věž dál (návrh Clauda). Díl bez běžící stavby (`FORT_BUSY`), dostavěná a stojící hradba
  (`FORT_GATE_DOWN` „Brána nestojí.“).
  Klešťová jen jednou (`FORT_PINCER_DONE` „Brána už je klešťová.“) a s místem za branou
  (`pincerRoom` → `FORT_GATE_NO_ROOM` „Za branou není místo.“): `pincerSpace` v krajině, bez vody,
  staveb (`checkFootprintFree` – pole, sad a les vsi smí, vlastní pás opevnění se nepočítá),
  skalního výchozu a posvátného dubu či háje. Věž: `FORT_TOWER_DONE` „Brána už věž má.“ (i
  rozestavěná), jen na stojící klešťové bráně (`FORT_TOWER_NO_PINCER` „Věž stojí jen na klešťové
  bráně.“).
- **Cena**: klešťová = `fortificationCost(pincerArmKind(hradba), pincerGate.wallM)` – 24 m hradby
  druhu dílu (palisáda s ochozem: ≈ 139,2 čd komplet + 50,4 klády; roštová a komorová svůj druh
  i s kamenem; `pincerArmKind` dává ramenům ochoz i u stojících klešťových bran starších vsí
  u palisády – scéna a bitva); věž `towerCost` = 120 čd komplet − 30 čd za klády
  z hromady + 30 klád.
- **Zahájení** (`startGateUpgrade(state, day, landscape, obstacles, input, walk?)`): klešťová –
  ramena vezmou díly polí a sadů (`giveWayToBuilding`), překážky pod rameny osadníci odstraní,
  `pincerDay: null`; věž `towerDay: null`. Stavba `fortWork: 'gate'`, `fortGate: { segment, level }`,
  jeden díl – díl brány (`pushWork` s `fortGate`; klády a kámen se hledají od brány). Díl brány je
  tím zabraný (`busySegments`). Správce ani jedno nestaví.
- **Dokončení a zrušení** (`completeGateWork`, `dropGateWork` z `workFortification`
  a `dropFortificationWork`): den dokončení dostane brána, díl se nemění; zrušená nedostavěná
  klešťová brána či věž zmizí (`null` → chybí), zrušená přestavba věže nechá starou věž.
- **Stěny** (`walls.ts` – `pincerWalls` po hlavní smyčce): u brány blokujícího dílu s `pincerDay`
  (i `null` – blokuje od zahájení, `pincerBlocks`) přidá ramena do `walls` a uličku do `gates`
  (průchod až k vratům na vnitřním konci); objížďka vně se nemění. `fortLayoutKey` přidá u takové
  brány `:p` (jen u ní – klíče beze změny). Vnitřní okraj pásu dává `pincerBandInM` – prolomený (ne
  zbořený) díl jako před průlomem: ramena jsou vlastní stěny s ochozem a stojí dál, dokud se díl
  neopraví (návrh Clauda, Úloha 19). Pochod (`march-grid.ts` – `fortCells`) přidá ramena
  (`fortPincerArms`) vždy – i u zavřené brány a prolomeného dílu; ulička je průchozí jen u otevřené
  brány (v `open`). Bitva – `docs/code/war.md` (Brány v bitvě).
- **Přechod** (`assault.ts` – `crossingLayers`): `gatePincerStands` (hotová klešťová) a
  `gateTowerStands` (hotová věž, dožilá bez přestavby jen do `decayYears` – pak spadne; návrh
  Clauda).
- **Životnost a údržba věže** (`decay.ts`): `decideFortRebuilds` po přestavbách dílů zavolá
  `decideTowerRebuilds` – věž za `tower.lifeYears` (20 let, `gateTowerIsOld` i se stárnutím navíc)
  na dílu bez stavby přestaví obyvatelé plnou cenou (`fortWork: 'gate'`, úroveň `tower`), jen když je
  dřevo; stará věž stojí, dokud se nedostaví nová (pak `towerExtraAgeDays` zmizí). `fortUpkeep`
  přičte za každou hotovou věž (díl bez stavby) `tower.upkeepManDaysYear` (1 čd ročně); nedodělek
  ji postarší jako hradbu. Ramena klešťové brány nestárnou zvlášť – patří k dílu brány (návrh
  Clauda).
- **Akce**: use-case `upgradeFortificationGate` (`application/upgrade-fortification-gate.ts`, právo
  `build`), server action `upgradeFortificationGate`, tlačítka Klešťová brána a Věž v panelu brány.
  Testy `fortification/__tests__/gate-upgrade.test.ts`
  a `application/__tests__/fortification-section-actions.test.ts` (palisáda bez ochozu
  `FORT_GATE_LOW`, s ochozem projde, dvojklik `FORT_BUSY`, plot `FORT_GATE_LOW`); panel – zašedlá
  tlačítka s důvodem jádra (`lib/__tests__/scene-fortifications.test.ts`,
  `FortSection.behavior.test.tsx`, e2e `fortification.spec.ts` – panel úseku palisády).

## Úseky pro hráče a zboření (`sections.ts`, `fortifications.ts`; demolition.md – Opevnění)

- **`fortSections(fort)`** → `FortSection { segments, gateSegment }[]` – úsek pro hráče = díl
  s branou a díly po směru hodin až před další díl s branou (návrh Clauda); bez brány i s jedinou
  branou jeden úsek (bez brány od dílu 0, `gateSegment` null). Úseky se neukládají – vždy znovu
  z `gates`, takže nová brána úsek rozdělí. **`sectionOf(fort, segment)`** – úsek dílu.
- **Přesně zvýrazněná hradba** (`section-spans.ts`, sdílí server i web – `apps/web/lib/fort-sections.ts`
  jen vyvezuje): **`fortSectionSpans(lengths, gates)`** = úsek od okraje brány po okraj další brány
  (`fromM`, `lengthM`); **`sectionPieces(lengths, gates, gateSegment)`** → `SectionPiece { index,
part?, lengthM }[]` – kusy dílů téhož úseku: celé díly mezi branami a z dílu s branou kus
  od okraje brány do úseku (`part` `'after'` za bránou na začátku úseku, `'before'` před bránou na
  konci; s jedinou branou má její díl obojí; kus kratší než 5 cm se vynechá). Součet délek kusů =
  `lengthM` úseku (test na Vlkovu).
- **Díl ve stavu** (`FortSegment`): `demolishedDay` – zbořený plot či palisáda, srovnaný val;
  `demolishedBeforeGate` / `demolishedAfterGate` – den zboření kusu dílu s branou před / za bránou
  (jen díly bran; brána a zbytek dílu stojí, kus je mezera; volitelné, starší vsi beze změny);
  `top` – nástavba dílu, když se liší od `Fortification.top` (`'none'` = zbořená nástavba).
  **`segmentTop(fort, seg)`** (`life.ts`) = `seg.top ?? fort.top`, `'none'` → null – čtou ji
  `rotting` (stáří nástavby), `crossingLayers`, `fortCells` (march-grid),
  `blocks` (battle) a cena přestavby nástavby (`decay.ts`). **`segmentIsOpen(seg)`** – díl bez stěny
  (nedostavěný, prolomený, zbořený); používá ho `segmentStands` a `segmentIsGap` (defense.ts).
  Bez nových údajů bit po bitu jako dřív (`fortification-paths`, válečné testy beze změny).
- **`sectionDemolition(state, geo, { fortificationId, segment })`** → `{ work, laborManDays, logs }`
  nebo `{ reason }` (popisek tlačítka Rozebrat); **`startSectionDemolition(state, day, geo, input)`**
  založí stavbu `fortification` s `fortWork` `demolish` / `level` (bez ceny předem, jen práce ze
  společné práce). Kusy = `sectionPieces` (brány zůstávají, zboří se hradba od okraje brány po
  okraj brány), jen dostavěné a nezbořené (i prolomené a shnilé); `FortSegmentWork.part` označuje
  kus dílu brány, práce i klády podle jeho délky. Kus dílu brány na valu se srovná až při `level`
  (nástavbu valu boří jen celé díly – nástavba je údaj celého dílu). Plot a palisáda: `demolish` celého dílu; val s nástavbou: `demolish` jen
  dílů, kde nástavba stojí; val bez nástavby: `level`. Práce dílu `DEMOLITION.laborShare` × práce
  komplet podle délky (`fortificationFullCost(druh či nástavba, délka)` – „práce stavby“ je od 8. 11. cena komplet, návrh Clauda), val `rampartLaborShare` × práce valu. Klády dílu `logShare` × klády dílu × `seg.state` (necelé
  v `FortSegmentWork.logs`), celé dolů jednou za stavbu; zápis do kroniky z rozkazu `Construction.fortNote` (jméno vojvody
  v den rozkazu – `currentLord`, délka kusů v m, brány na koncích úseku `fortGateNotes` – věž,
  směr od středu obvodu jen u víc bran téhož druhu, `around` u jediné brány; `finishFortification`
  ho přenese do `fortification-demolished`, web-ui.md – Panel Kronika); místo hromady `Construction.fortLogsAt`
  (střed prostředního dílu). Důvody `FORT_BUSY` (na dílech úseku běží jiná stavba), `FORT_SECTION_GONE`
  („Úsek už je zbořený.“), `FORT_SECTION_GATE_ONLY` (úsek jen z dílu s branou), `FORT_UNKNOWN`.
- **Práce** (`workFortification`, `demolishSegment`): díl hotový, když na něj dojde práce – val
  s nástavbou `top: 'none'`, bez `topBuiltDay`, stav 1; jinak `demolishedDay`, stav 0, průlom
  zmizí; kus dílu brány jen nastaví `demolishedBeforeGate` / `demolishedAfterGate` (stav dílu
  a průlom se nemění). Mezera kusu: `fortWalls` vynechá pás před / za tětivou brány (chodci, vozy,
  stáda, pochod `march-grid` jdou mezerou; `fortBlockingSegments` nese `gone` pro `fortLayoutKey`),
  `fortGaps` přidá `gap` o délce kusu. Scéna kus nekreslí (`inGoneGatePart`), obrys výběru ho
  vynechá (`standingPieces`), rozebírání kusu bez průběhu (kus zmizí hotový). Stavba drží indexy dílů – brána přidaná během zboření práci nezmění (Review Focus 3).
- **Konec** (`finishFortification` → `settleDemolition`): klády na hromadu (`addLogs` u cesty
  nejblíž úseku), kronika **`fortification-demolished`** `{ logs, level? }` místo
  `construction-finished` (`simulate-build.ts` – `finishFortification` vrací událost). Val, na
  kterém žádná nástavba nestojí, je val bez nástavby (`top` zmizí z opevnění i dílů); opevnění bez
  jediného stojícího dílu zmizí (obvod bez brány zbořený celý – návrh Clauda). **Zrušení**
  (`dropFortificationWork`): zbořené díly zůstanou, jejich klády přijdou na hromadu (návrh Clauda).
- **Zbořený díl jinde:** mezera v obraně (`segmentIsGap`, `fortGaps` druh `gap` celou délkou dílu),
  stěny a cesty ho nevidí (`segmentBlockKind`), pás jiným stavbám uvolní (`fortificationBand`),
  obyvatelé ho nepřestaví ani neudržují (`dueSegments`, obnova a údržba valu, stav nechátrá),
  nájezd ho neprolomí (`applyFortificationBreach`), pochod jím projde (`fortCells` – srovnaný val
  není pás čtvrtinového tempa). Vylepšení celého opevnění (`startFortificationUpgrade`) zbořené
  díly vynechá, nástavba se zbořenou nástavbou dílu postaví znovu (`delete seg.top`); plot je
  palisádou, když jsou palisádou všechny nezbořené díly.
- **Rozhraní** (Úloha 12 – zatím jen Zbořit, od 12. 12. 2026 Rozebrat a Zapálit; Vylepšit po úsecích – doména hotová (plán hradeb Ú8), tlačítka Úloha 17 plánu hradeb; výběr podle
  Martina 8. 11. 2026): tři výběry ve `village-picking.ts` – `fortTargetAt` (čisté funkce
  z `lib/fort-sections.ts`, polohu kliku po obvodu dá `perimeterPosition`):
  - **brána** `{ kind: 'fortification-gate', id, segment }` (díl brány) – klik na pás nebo do
    `FORT_PICK_M` od okraje do `FORT_GATE_PICK_MARGIN_M` (0,75 m) za okrajem brány po obvodu; má
    přednost před úsekem i cestou (jako křižovatka);
  - **úsek** `{ kind: 'fortification-section', id, segment }` – `segment` je první díl úseku jádra
    (díl brány na začátku, bez brány 0); úsek se hledá **podle polohy kliku po obvodu**
    (`fortSectionSpans` + `spanAt`), ne podle dílu – brána leží uvnitř dílu (`offsetM`), takže
    začátek dílu s branou patří ještě k předchozímu úseku. Zbořený díl je mezera (`fortSegmentAt`
    – kus pásu podle `SceneFortification.bandSegments`, jinak nejbližší okraj dílu do `FORT_PICK_M`);
  - **celé opevnění** `{ kind: 'fortification', id }` – dvojklik (`wholeTarget` úseku i brány, jako
    díl pole → pole); `fortTargetId` drží režim přidávání brány u všech tří výběrů.
- **Úsek pro hráče** (`fortSectionSpans` v `lib/fort-sections.ts`): hradba od okraje brány po okraj
  další brány po obvodu (střed brány `gateCenterM` = začátek dílu + `offsetM`, ± `FORT_GATE_HALF_M`),
  `segments` = díly, kterých se dotkne (i díly bran na koncích – napůl sousední úsek), bez brány
  celý obvod od dílu 0, s jednou branou kolem dokola. Úseky + brány = celý obvod. Úsek jádra pro
  zboření (`fortSections`) se k němu přiřadí podle `gateSegment`.
- **Panel** (`fortificationViews`): `sections` – `VillageFortSection` = díly jádra a zboření
  (`sectionDemolition` → `FortDemolishOption { work, cost, blocked }`, běžící stavba „Stavba už
  běží.“) + `lengthM` hradby úseku a stav dílů úseku (`FortPartsState`: `parts`, `builtParts`,
  `weakest`, `oldParts`, `ageYears` nejstaršího; zbořené díly se nepočítají jako hotové);
  `gateViews` – `VillageFortGate { segment, state, old, ageYears }` dílu brány. `selectionDetails`
  (`fortificationDetails`): `fortification` = celé (`VillageFortification`), `fortification-section`
  = úsek + průběh stavby a id stavby (zrušení), `fortification-gate` = brána + cesta branou
  (`nearestRoad` do půl šířky brány od středu brány → `view.roads`, druh a id cesty). Panely
  (`hud/selection/fortification.tsx`): `FortificationBody` – délka obvodu, stav, brány
  (násobek zrušen 8. 11. 2026), útočiště, průběh, vylepšení celého opevnění, Přidat bránu; `FortSectionBody` – délka úseku
  (`selection-fort-section-length`), díly hotové / všechny, stav nejslabšího dílu (oranžově za
  životností), stáří nejstaršího dílu, průběh, ikona Rozebrat (`fort-demolish`; popisek „Rozebrat
  úsek“ / „Rozebrat nástavbu úseku“ / „Srovnat val úseku“, práce a klády `+N` zpět, nebo důvod
  červeně), Zapálit (`fort-burn`, níž – Zapálit úsek a bránu), Přidat bránu; `FortGateBody` –
  portrét brány (`FORT_GATE_NAMES`: „Brána plotu / palisády / valu“), stav a stáří dílu brány,
  ikona cesty branou (klik ji vybere), Opustit / Vrátit, Rozebrat a Zapálit (níž – Brána: Opustit
  a Rozebrat).
- **Zvýraznění** (`selection-highlight.ts`): `fortBandRings(fort, fromM, lengthM, margin)` – obrys
  pásu z `perimeterSamples` (tentýž pás, podle kterého scéna staví kůly, plot i val: křivka
  = vnější okraj, šířka pásu druhu, v ostrém ohybu vnitřní okraj do rohu), zbořené díly ho dělí;
  `fortSectionRings` – úsek mezi okraji bran, `fortGateRings` – brána s okrajem 0,5 m, celé
  opevnění – oba okraje pásu jako dvě uzavřené čáry. **Dřív nesedělo** (Martin 8. 11. 2026 na
  Vlkově): obrys šel po dílech úseku jádra – od začátku dílu s branou (brána Vlkova v dílu 0 stojí
  14 m od jeho začátku, v dílu 44 4 m) po konec dílu před další branou, takže přesahoval přes
  bránu do sousedního úseku a před další branou končil o kus dřív; klik před branou v jejím dílu
  vybral úsek za branou.
- **Scéna** (`segmentBuild` ve `fortification-layout.ts`): zbořený díl nekreslí nic (palisáda,
  plot, nástavba, brána dílu ne – díl s branou se nebourá; val výška 0 → bez náspu a příkopu
  v `rampart-mesh.ts` i `ditchCuts`); bouraný díl je staveniště pozpátku –
  `fortSitePhase(vrstva, 1 − průběh)` pro plot a palisádu u země i nástavbu (`demolish`), hlína
  valu `1 − průběh` (`level`). Nástavba dílu přes `segmentTop` (`top: 'none'` – val bez ní).

## Úsek od brány k bráně (`fortification/reroute.ts`, `fortification-reroute.ts`; Úloha 16 plánu hradeb, D28)

demolition.md – Rozhodnutí (Martin 8. 11. 2026: „Můžu postavit jen část té zdi od brány k bráně.
Hráč bude bourat, pokud zjistí, že potřebuje vést část hradby jinudy.“; 14. 11. 2026: „Když bude
chtít hráč úsek postavit, prostě ho standardně postaví“ – Postavit jinudy z panelu brány zmizelo).

- **Tvar** – `rerouteFortification(fort, geo, section, points, day)` (čistá doména): jen úsek, ve
  kterém nic nestojí – každý kus `sectionPieces` je nedostavěný nebo zbořený (jinak
  `FORT_SECTION_STANDS` „Úsek ještě stojí – napřed ho rozeberte.“); obvod bez brány
  `FORT_REROUTE_GATELESS`. Body obvodu uvnitř úseku (poloha bodu na staré křivce –
  `nearestOnPath`) zmizí; přibudou okraj brány na začátku a na konci úseku a u obou bran i střed
  a druhý okraj (brána tak na nové křivce zůstane – Catmull-Rom vede body), mezi okraji body hráče.
  Nový obvod: křížení `FORT_REROUTE_CROSSING`, obejití opevnění (po směru hodin od okraje brány
  napřed střed brány místo nové trasy – `normalizeFortPoints` by obvod obrátil)
  `FORT_REROUTE_AROUND`, plocha pod 900 m² `FORT_REROUTE_SMALL`.
- **Díly** se rozdělí znovu (délka se změní, díl 0 začíná na nejsevernějším bodě): brána se
  převezme podle polohy (`gateAt` – díl s jejím středem, celá v dílu; nanejvýš o půl brány),
  dvě brány v jednom dílu `FORT_REROUTE_GATES`. Díl s branou převezme stav dílu, ve kterém brána
  ležela (i kusy před bránou a za ní); díly mezi branami nového úseku jsou mezera
  (`builtDay: null`, `state: 0`, `demolishedDay: day`) a kusy dílů bran do úseku taky
  (`demolishedAfterGate` / `demolishedBeforeGate`, pahýl pod 5 cm ne); ostatní díly převezmou stav
  dílu staré křivky mimo úsek, na kterém leží jejich střed (bez kusů u brány – díl nemá bránu;
  ze starého dílu s branou hradbu kusu na straně středu – `gatePartView`); vlastní vrstvy kusu
  dílu brány do nového úseku (`afterGate` / `beforeGate`) patřily staré trase a zmizí.
  Převod podle středu je přibližný: krajní díly sousedních úseků se mohou posunout o kus dílu.
- **Stavba** – `startSectionReroute(state, day, landscape, obstacles, { fortificationId, segment,
points, target: WallKind }, walk?)`: jen když na opevnění nic neběží (`FORT_BUSY` – nový tvar
  přečísluje díly, rozdělaná stavba by držela staré indexy; návrh Clauda), pak tvar a nad klonem
  s novým tvarem `startSectionUpgrade` na úsek od nové brány – mezery dostanou cílovou hradbu za
  cenu nové (ohyb cílového druhu a pás jen na dílech úseku, rok, ochoz jen vylepšením palisády,
  klády a kámen předem, stavba `upgrade` s `fortTarget`). Zrušená stavba nechá novou trasu jako
  mezeru (zbořený úsek – jde znovu jinudy i Vylepšit). Val s příkopem se k nové trase doplní
  potom (doplnění valu). **Vyhrazený pás** (návrh Clauda podle Martinovy věty z 12. 12. 2026 –
  úsek jinudy i mezera stavěná znovu jsou stavba opevnění): kusy mezer (`base.kind === 'gap'`,
  okno `range`) jdou do `checkFortificationPlacement` jako `reserve` (`FortPieceRange`) – krajina,
  voda, stavby, výchoz, posvátná místa a dotyk s jiným opevněním celým vyhrazeným pásem cílové
  hradby (`reservedBand(target)` – 8 m dovnitř, 7 m ven) dovnitř i ven, překážky a díly polí jen
  pás cílové hradby (`only`); totéž u znovupostavení mezery přes Vylepšit. Vylepšení stojících
  dílů a nástavba měří dál jen pás cíle. Ani když se u vsi bojuje (`FORT_UNDER_ATTACK` „U hradby
  se bojuje – teď ji nejde přestavět.“): cizí vojsko dnes na mapě vsi (`raidHiding`, ve view
  `fortContested` – tlačítko zašedlé), nebo podle use-casu nedoručená událost boje ve schránce
  (`contestsFortification` – průlom s čísly dílů, `raid-day`, `raid-result`) či tažení proti vsi
  (`CampaignRepository.active` + `checkpoint`) – bitva i průlom nesou čísla dílů starého tvaru.
- `rerouteProposal(fort, geo, section)` – návrh pro editor: okraj brány, body obvodu v úseku
  (bez nich střed úseku) a okraj druhé brány; **`sectionIsGap(fort, geo, section)`** – úsek mezi
  branami, ve kterém nic nestojí (každý kus `sectionPieces` zbořený či nedostavěný) – mezera, kterou
  běžná stavba zastaví. Výchozí hradba podle brány zmizela s tlačítkem – druh
  vybere hráč v rozcestníku.
- **Akce** – use-case `rerouteFortificationSection` (`application/reroute-fortification-section.ts`,
  právo `build`), server action `rerouteFortificationSection` (vstup `{ fortificationId, segment,
points: [x, z][], target }` – body mezi konci, `parseRerouteFortificationSectionInput`).
- **Rozhraní – běžná stavba opevnění** (Martin 14. 11. 2026, D28): rozcestník opevnění (P) a druh
  spustí editor jako u nového obvodu; když první bod kurzoru leží do `FORT_GAP_REACH_M` (40 m,
  rozhraní – návrh Clauda) od mezery od brány k bráně (`fortGapNear` v `lib/fort-reroute.ts` –
  `fortSections` + `sectionIsGap`, nejbližší mezera podle čáry `rerouteProposal`), návrh je nový
  úsek s konci pevně v okrajích bran (`fixedEnds` čte editor při každém použití – getter v módu
  `fort-points` z `use-build-mode.ts`), jinak nový obvod. Editor bodů s pevnými konci
  (`FortPointsEditor`): body jsou otevřená trasa, konce v okrajích bran nejdou chytit ani ubrat,
  klik na čáru nového úseku přidá bod jen mezi konce (`insertPoint(…, open)`); náhled
  `fortReroutePreview` – čára nového úseku, důvod u kurzoru (vyhrazený pás v kusech mezer
  nového úseku – `sectionGapRanges(fort, outline, gateSegment)` v `reroute.ts`, stejné kusy jako
  server, takže úsek těsně podél obydlí ukáže „Opevnění nevede přes obydlí.“), cena hradby podle
  délky úseku; val
  mezeru nezastaví (`FORT_GAP_RAMPART` „Mezeru zastaví hradba – val se k ní doplní potom.“),
  roštová a komorová před svým rokem (`wallYearReason`). Kladivo / Enter pošle body mezi konci
  do `rerouteFortificationSection` s druhem z rozcestníku. Zbořená brána je konec úseku jako
  stojící (zůstane v `gates` – mezera šířky brány); samotný otvor po ní zastaví stavba otvoru
  (níž – Otvor po zbořené bráně). Testy `fortification/__tests__/reroute.test.ts`,
  `application/__tests__/reroute-fortification-section.test.ts`, e2e `fortification.spec.ts`
  (úsek od brány k bráně – běžná stavba plotu u mezery).

## Brána: Opustit a Rozebrat (`state/fortification-gate-use.ts`; demolition.md – Rozhodnutí, D28)

Martin 14. 11. 2026 (návrh Clauda): zbořená brána nechá mezeru, opuštěná se přestane udržovat
a rozpadne se na mezeru; „Hradba je hradba, brána je brána“ se mění jen tím, že brána má vlastní
Opustit a Zbořit (od 12. 12. 2026 Rozebrat – demolition.md, Rozebrat a Zapálit).

- **Stav** (`FortGate`, volitelné – starší vsi beze změny, bez převodu): `abandonedDay` – opuštěná;
  `demolishedDay` – brána zmizela (zbořená, nebo opuštěná shnilá). **`gateStands(gate)`**,
  **`removeGate(gate, day)`** (`gates.ts`) – `demolishedDay`, pryč `abandonedDay`, klešťová brána
  a věž. Zbořená brána zůstává v `gates`: úseky dál dělí a tětiva brány je dál otvor ve stěnách
  a cestách (`fortWalls`, scéna `gatePositions`) – mezera šířky brány; hradba dílu kolem stojí.
- **Rozebrat** – `gateDemolition(state, { fortificationId, segment })` → `{ laborManDays, logs }`
  nebo důvod (`FORT_GATE_GONE` „Brána už je zbořená.“, „Brána ještě nestojí.“, `FORT_BUSY` – na dílu
  brány běží stavba); `startGateDemolition` – stavba `fortification` s `fortWork: 'demolish'`,
  `fortGate: { segment, level: 'demolish' }`, jeden `FortSegmentWork` dílu brány, klády na hromadu
  u brány (`fortLogsAt`), kronika `fortNote.gate` → `fortification-demolished` s `gate: true`
  („Vojvoda … přikázal rozebrat bránu.“). Cena jako kus úseku šířky brány (`FORTIFICATIONS.gate.widthM`):
  `DEMOLITION.laborShare` × práce komplet, `logShare` × klády × stav dílu (holý val
  `rampartLaborShare` práce valu, bez klád); klešťová brána a věž padnou s ní – jejich práce
  a klády stejně (návrh Clauda). `workFortification` – na `level: 'demolish'` zavolá `removeGate`
  místo `demolishSegment`, `segmentDone` = brána zmizela; zrušení (`dropFortificationWork` →
  `settleDemolition`) bránu nechá. Scéna díl brány během zboření nerozebírá (`fortificationViews`
  stavbu s `level: 'demolish'` do průběhu dílů nepočítá).
- **Opustit / Vrátit** – `setGateAbandoned(state, day, input, abandoned)`: jen stojící brána
  (`FORT_GATE_GONE`, „Brána ještě nestojí.“), dvakrát totéž důvod. Opuštěnou bránu obyvatelé
  nepřestaví: `dueSegments` (`decay.ts`) vynechá dožilý díl brány (kusy s vlastní hradbou
  `beforeGate` / `afterGate` dál; průlom se přestaví), `decideTowerRebuilds` věž. Díl stárne
  a chátrá (`segmentState`); **`settleAbandonedGates(fort, day, busy)`** v `decideFortRebuilds` po
  zápisu stavů – díl shnilý na nulu (nebo celý zbořený) → `removeGate`; díl se stavbou a průlom
  čekají, holý val nehnije – bránu v něm opustit nejde (`gateAbandonBlock`, Otvor po zbořené bráně). Kusy hradby dílu bez vlastní hradby chátrají
  s branou (sdílejí vrstvy dílu) – po zmizení brány je obyvatelé přestaví jako každou hradbu
  (`pieceLength` bez šířky zbořené brány).
- **Jinde:** `fortGaps` – zbořená brána je `gap` šířky brány i při zavřených branách; bitva ji
  nezavře (`closedGatesOf` v `battle.ts` – `gateClosed` vynechá `demolishedDay`), takže tětiva je
  pořád průchod; scéna nekreslí křídla ani kůly (`fortGateInstances`), klik ji nevybere
  (`fortTargetAt`, `targetExists`), panel brán ji nemá (`gateViews`).
- **Správce** (D28 bod 4): brány ani mezery dnes nestaví ani neopravuje – přestavby dělají obyvatelé
  (`decideFortRebuilds`), takže pro správce není nic navíc.
- **Akce** – use-casy `demolishFortificationGate`, `abandonFortificationGate`
  (`application/fortification-gate-use.ts`, právo `build`), server actions stejných jmen (vstupy
  `parseDemolishFortificationSectionInput`, `parseAbandonFortificationGateInput` – `abandoned`
  true / false). Panel `FortGateBody`: `fort-gate-abandon` / `fort-gate-restore` (ikony
  `abandon-structure.png` / `restore.png` jako u staveb, popisek „Opustit bránu – přestane se
  udržovat a rozpadne se na mezeru“ / „Vrátit bránu – zase se bude udržovat“), `fort-gate-demolish`
  (`demolish.png`, popisek „Rozebrat bránu“ s prací a kládami jako u úseku – `DemolishTooltip`);
  `VillageFortGate` `abandoned`, `abandonBlocked`, `demolish` (`FortDemolishOption`); obsluha přes
  `onFortAction` (`gate-abandon`, `gate-demolish`). Testy
  `state/__tests__/fortification-gate-use.test.ts`, `hud/__tests__/FortGate.behavior.test.tsx`.

## Zapálit úsek a bránu (`fortifications.ts`, `fortification-gate-use.ts`; demolition.md – Rozebrat a Zapálit)

Martin 12. 12. 2026: „u budov které zapálit nejdou (např. mosty, hradby atd.) zničí stavbu
nejrychlejším způsobem a materiál se nevrací“ – hradby zapálit nejdou, Zapálit je **zničí** (návrh
Clauda): konec přesně jako Rozebrat, jen klády 0; nic se samo nepřestaví.

- **Vstup** `SectionDemolitionInput.destroy` / `GateUseInput.destroy` (`true` = Zapálit). Plán
  úseku `demolitionPlan` má stejné cíle jako Rozebrat (plot a palisáda – díl pryč, val
  s nástavbou – jen nástavba, holý val – srovnat, příkop pryč) a stejný konec (`workFortification`,
  `finishFortification`, `settleDemolition`); stavba nese **`Construction.fortDestroy`**, díly bez
  `logs`, bez `fortLogsAt`; kronika `fortification-demolished` s **`how: 'destroyed'`**
  („Vojvoda … přikázal strhnout … opevnění …“, bez vojvody „Vesničané strhli …“ / „Vesničané
  srovnali … valu“, brána „… strhnout bránu“).
- **Práce dílu** (`destroyCost(dismantle, layers)`): menší z práce Rozebrat dílu a nejrychlejšího
  postupu útočníka na hradbu zevnitř – **`insideBreakManHours(layers)`** (`assault.ts`): postupy
  `assaultSteps`, které hradbu zničí (sekat, vypálit, odkopat, podkopat), **bez zasypání vodního
  příkopu** (vesničané jsou uvnitř), `assaultHours(krok, 4, 0)` × 4 muži, na člověkodny
  `DEMOLITION.hoursPerManDay`. Kde žádný postup nepasuje (holý val, brána v holém valu), práce
  Rozebrat. Palisáda bez valu ≤ 4,8 čd na díl (vypálit), plot 0,2 čd, brána palisády 1,2 čd.
  Den pro stav hradby – `day` (`sectionDemolition` / `gateDemolition` bez dne `state.lastDay`).
- **Rozebrat jen tam, kde se něco vrátí:** holý val (`level`) a brána, která nic nevrátí (holý val
  bez klešťové brány a věže) mají místo Rozebrat důvod `NOTHING_TO_DISMANTLE` („Rozebrat nejde –
  nic by se nevrátilo.“) – jen Zapálit. Brána v holém valu: Opustit nejde (`FORT_GATE_NO_DECAY`
  „Brána v holém valu nechátrá – opustit ji nejde.“).
- **Nulová práce** (brána plotu – přesekat 0 čh): `addFortificationWork` stavbu nezaloží,
  `finishFortification` proběhne hned a událost jde rovnou do kroniky (jako ohrada u staveb vsi).
- **Akce** – use-casy `demolishFortificationSection` a `demolishFortificationGate` s `destroy: true`
  (právo `build`), vstup `parseFortDemolitionInput`. Pohled `VillageFortSection.burn`
  a `VillageFortGate.burn` (`FortDemolishOption` s kládami 0 – `demolishOption(…, true)`,
  `gateBurnOption`); panel `fort-burn` / `fort-gate-burn` (ikona `assault-fire.png`, popisek
  „Zapálit – zničit úsek / nástavbu úseku / bránu, nic se nevrátí“, „Zapálit – srovnat val úseku,
  nic se nevrátí“ s prací, nebo důvod – `BurnTooltip`), akce `section-burn` / `gate-burn`
  (`onFortAction`). Jádro průlomu z boje `breachFortification` je v `fortification/breach.ts`
  (Zapálit ho nepoužívá). Testy `state/__tests__/fortification-destroy.test.ts`,
  `application/__tests__/fortification-use-cases.test.ts`, `hud/__tests__/FortSection.behavior.test.tsx`.

## Brána: Zavřít a Otevřít (`state/fortification-gate-use.ts`; fortifications.md – Kdo zavírá bránu)

Martin 12. 12. 2026: „Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že příchozí mají
nepřátelské úmysly“. Implementační plán `docs/superpowers/plans/2026-12-12-gate-control.md`.

- **Stav** (`FortGate.closed?: 'player' | 'steward'`, volitelné – chybí = otevřená, starší vsi beze
  změny, bez převodu): kdo bránu zavřel – správce otevře jen své. **`gateClosed(gate)`** (`gates.ts`)
  – brána stojí a je zavřená. `removeGate` `closed` smaže – mezera po bráně stav nemá.
- **Zavřít / Otevřít** – `setGateClosed(state, { fortificationId, segment }, closed)`: zavřít
  otevřenou → `closed: 'player'`, otevřít zavřenou (i správcem) → bez `closed`; zavření nic nestojí
  a netrvá. Jen stojící postavená brána (`FORT_GATE_GONE`, „Brána ještě nestojí.“, neznámá
  `FORT_UNKNOWN`); opuštěná stojí, dokud nespadne – zavřít jde. Totéž podruhé – důvod „Brána už je
  zavřená.“ / „Brána už je otevřená.“. Kronika ani upozornění nic (návrh Clauda – drobná akce jako
  otevřít ohradu).
- **Akce** – use-case `setFortificationGateClosed` (`application/fortification-gate-use.ts`,
  `updateLivingVillage` pod zámkem vsi), právo **`war`** jako volby při varování (`ACTION_RIGHTS`;
  obrana je válka), server action `setFortificationGateClosed` (`app/game/actions/fortification.ts`,
  vstup `parseSetFortificationGateClosedInput` – `{ fortificationId, segment, closed }`),
  `setFortificationGateClosedForPlayer` přes `actOn`. Testy `state/__tests__/fortification-gate-use.test.ts`,
  `application/__tests__/fortification-gate-close.test.ts`, `village-input.test.ts`.
- **Rozhraní** (Úloha 6) – panel brány má Zavřít bránu (`house/gate.png`) a u zavřené – i správcem –
  Otevřít bránu (`house/gate-open.png`), slova jen v popisku; rozestavěná či zbořená brána zašedlé
  s důvodem `gateCloseBlock(fort, gate)` (týž jako `setGateClosed`) – web-ui.md, panel opevnění.
- **V boji** (Úloha 3) – boj začne s branami, jak je hráč nebo správce nechal, a sám je nezavírá:
  `syncGates` / `closedGatesOf` (`war/battle.ts`) každý takt vezme stojící brány se `closed` ze
  stavu bojiště (`battleFieldOf` čte ves každý krok) bez bran otevřených obránci (`openedGates` –
  útěk, probíjení); `battleWalls`, `fortPassages` (NPC velitel – otevřená brána je průchod za 0 h)
  a `shutInFort` čtou totéž, takže zavření i otevření hráčem uprostřed boje platí hned. Číslo 30 m
  zůstalo jen pro závod do útočiště (`refugeAttackerAtGateM`). Testy `war/__tests__/battle-gates.test.ts`.
- **e2e** (Úloha 7) – `fortification.spec.ts` „hráč zavře bránu“ (panel brány, stav vsi, zavřená
  křídla ve scéně i po obnovení stránky, Otevřít bránu) a `group-raid.spec.ts` „Správce zavře brány
  při varování“ (projekt worker – záznam `gates` ve varování výpravy útočníka, událost
  `steward-gates` ve schránce vsi, překryv ve scéně vsi hned, boj nájezdu začne se zavřenými
  branami a útočník jde přes hradbu, po odchodu správce brány otevře – den po odchodu test
  zkrátí zápisem `threatDay`). Scénu čtou přes háček
  `fortGates` (`lib/e2e-hooks.ts` – nastaví ho `FortificationRenderer.update`: úseky zavřených bran
  po opevněních, která scéna naposled kreslila).

## Otvor po zbořené bráně (`state/fortification-gate-gap.ts`; demolition.md – Rozhodnutí, D45)

Martin 14. 11. 2026: „mezeru hráč zastaví stejně – běžnou stavbou od brány k bráně (nebo od konce
hradby)“. Otvor je tětiva zbořené brány (4 m) uvnitř dílu – drží ho zbořená brána v `gates`, díl
po kusech jinak popsat nejde (díly jsou ≈ 15 m), proto ho nezastaví nový tvar obvodu
(`rerouteFortification` dělí díly znovu), ale stavba na dílu brány (návrh Clauda).

- **Zastavit** – **`gateGapFill(fort, geo, segment, target)`** (čistá, sdílí server i náhled) →
  `{ kind, cost }` nebo důvod: brána dílu zbořená (`FORT_GAP_NO_GATE`), díl a kusy po obou
  stranách otvoru stojí – základ i nástavba dostavěné a nezbořené (`FORT_GAP_SIDES` – zbořený kus
  je kus mezery od brány k bráně; pahýl pod `PIECE_MIN_M` se nepočítá), kusy mají tutéž hradbu
  jako díl – val (vně hradby, voda v příkopu) a druh, stáří smí být jiné (`FORT_GAP_MIXED`), druh z rozcestníku je hradba kolem
  (`FORT_GAP_KIND`; palisáda i u palisády s ochozem, holý val `rampart`; `target` null – nekontrolovat).
  Cena = nová hradba šířky brány (`fortificationCost` valu a nástavby, jinak hradby). Body
  nejdou přidat – trasa je stará křivka, jinou nese úsek od brány k bráně.
  **`startGateGapFill(state, day, landscape, obstacles, { fortificationId, segment, target }, walk?)`**
  – stavba `fortWork: 'gate'`, `fortGate.level: 'fill'`, klády a kámen předem (`pushWork` od
  otvoru), díl s jinou stavbou `FORT_BUSY`; tvar obvodu se nemění (boj u vsi nevadí). Hotová
  (`completeGateWork` → **`closeGateGap(fort, gate)`** v `gates.ts`): brána zmizí z `gates`, úseky
  kolem splynou, díl ztratí vlastní vrstvy a zboření kusů – je zase celý díl hradby, ve které
  brána stála (stáří dílu). Do konce stavby je otvor otvorem (scéna, `fortGaps`); zrušení nic nemění.
- **Postavit bránu znovu** – **`addGateOrRebuild(state, day, landscape, obstacles, { fortificationId,
position }, walk?)`** (use-case `addFortificationGate`): padne-li klik do dílu se zbořenou branou
  (`addGate` mezi stojícími branami), **`startGateRebuild`** – brána do otvoru po staré (ne na místo
  kliku), díl musí stát (`FORT_GAP_NO_WALL`), cena jako zastavení, `fortGate.level: 'rebuild'`;
  hotová smaže `demolishedDay`. Brána ve stojící hradbě dál nic nestojí (`addGateToFortification`).
- **Opustit v holém valu nejde** – **`gateAbandonBlock(fort, seg)`** → `FORT_GATE_NO_DECAY` („Brána
  v holém valu nechátrá – jde jen rozebrat.“) pro díl valu bez hradby; `setGateAbandoned` ho vrátí
  při Opustit, panel brány ho ukáže u kurzoru (`abandonBlocked`), Vrátit jde dál. Návrh Clauda:
  val nehnije, opuštěná brána by tam stála navždy; rozpad jako val by chtěl nové pravidlo.
- **Rozhraní** – `fortGapNear` (`lib/fort-reroute.ts`) najde vedle mezer od brány k bráně
  i otvor (`gateGapFill` s `target` null; i na opevnění se stavbou – tvar se nemění) –
  `FortGap.gate`, návrh = konce tětivy (`gateChord`);
  mód `fort-points` má pak `fixedRoute` (editor bod nepřidá), náhled `fortGateGapPreview` (čára
  po křivce otvoru, důvod, cena, dřevo a kámen) a Kladivo / Enter pošle server action
  `fillFortificationGateGap` (`{ fortificationId, segment, target }`,
  `parseFillFortificationGateGapInput`, právo `build`, use-case `fillFortificationGateGap`).
- Testy `state/__tests__/fortification-gate-gap.test.ts`.

## Stáří, přestavba a údržba valu (Ú5.4)

- **`fortification/life.ts`** (čistá matematika, bez stavu vsi): `segmentState(fort, seg, day)` –
  1 do konce životnosti (`FORTIFICATIONS.lifeYears`: plot 15, palisáda 20 let od `builtDay`; val
  s nástavbou od `topBuiltDay` podle `top`; holý val nehnije), potom rovnoměrně na 0 za
  `decayYears` (5). `segmentIsOld` = dožilý, `segmentStands` = hotový, neprolomený a (plot,
  palisáda) se stavem nad 0 – **mezera na nule**; používá ji `segmentBlockKind` (stěny,
  `gateRoadCrossings` i klíč `fortLayoutKey` shnilý úsek nevidí). Rok = 365 dní.
- **`fortification/decay.ts`** `decideFortRebuilds(state, day, geo, obstacles)` (krok dne za
  `decideRebuilds`): u každého opevnění **bez běžící stavby** zapíše `seg.state` ke dni; úsek, na
  který se staví, stav drží (stojí a brání). Pak založí jednu stavbu `rebuild` pro všechny dožilé
  úseky (průlom `breachedDay` v plánu první, pak v pořadí práce od brány) za cenu nového úseku
  (`fortificationCost` bez `from`, kámen roštové a komorové zůstane – plán bez kamene; klády předem
  přes `pushWork`, strom za 1 čd × vzdálenost – **bez dřeva se nezačne a úsek chátrá dál**, zkouší
  se každý den). Dokončený úsek: `builtDay` (`topBuiltDay`)
  = den, `state` 1, `breachedDay` pryč (`workFortification`). Staré kůly nic nevrátí. Hráčovo
  opevnění stejně – rozhoduje jen stáří. Bez lidí (opuštěná, vymřelá ves) ani bez krajiny nic.
- **Údržba po úsecích** `fortUpkeep(state, laborLeft, geo): { used }` (v `work()` hned za opravami
  obydlí; Hradby a obrana – Životnost a údržba): každá hotová nezbořená vrstva dílu (hradba i val)
  potřebuje `upkeepPer100MYear` čd na 100 m ročně (plot 1, palisáda 1, ochoz 2, roštová a komorová
  5, val 2), počítá se za den ze zbytku společné práce, opevnění po opevnění. Díl, na kterém běží
  stavba (`busySegments`), se neudržuje. Nedodělek se dělí rovným dílem na všechny vrstvy:
  hradba dostane `extraAgeDays += podíl` (rok bez údržby = o rok víc; `rotting` v `life.ts` ho
  odečte od `builtDay`, dokončená přestavba ho smaže), val tratí výšku tempem `rampartNeglect`
  (0,5 za 50 let, `Fortification.rampartHeight`). Víc práce výšku nevrací.
- **Přestavba po dílech:** `decideFortRebuilds` už nečeká, až na opevnění neběží nic – díly se
  stavbou (`busySegments`) drží stav a nepřestavují se, ostatní chátrají a přestavují se dál;
  obnova valu se přeskočí jen na dílech se stavbou. Cena přestavby dožilé hradby
  `fortificationRebuildCost(druh, délka)`: plot a palisáda plná cena, **ochoz** cena palisády
  (30 h na 1 m) + fošny ochozu 2 h na 1 m (20 čd a 10 klád na 100 m, `rebuild.walkwayPlanksPer100M`),
  násyp zůstane (návrh Clauda; Martin: „nevím, něco navrhni“), **roštová a komorová** ⅓ práce
  a klád bez kamene (`rebuild`). Průlom a nedostavěný díl se staví za cenu nového úseku.
- **Obnova valu** (`restore`): výška pod `renewBelowHeight` 0,75 a žádná jiná stavba na opevnění →
  stavba za `renewCostShare` (½) ceny valu přes všechny hotové úseky, bez dřeva; po dokončení
  (`finishFortification`) se `rampartHeight` smaže (plná).
- **Odchylky od plánu / zatím nehotové:** funkce berou i `geo` (délky úseků se počítají z tvaru
  plochy); přednost průlomu před _jinými stavbami vsi_ a podmínka „cizí vojsko odešlo“ patří
  k válce (Ú5.5); opuštěná ves je mimo simulaci, takže val v ní výšku neztrácí (rozdíl proti
  abandonment.md řeší až probuzení vsi).

## Obrana, útočiště a prolomení (Ú5.5)

Čistá doména pro válku (F6); soubory `fortification/{defense,refuge}.ts`, testy
`__tests__/defense.test.ts`. Funkce berou `geo` (`GridGeometry`) jako ostatní. Prolomení počítá
od 8. 11. 2026 `assault.ts` (Přechod hradby níž; boj – `docs/code/war.md`, Prolomení v boji).

- **`defense.ts`** – **násobek obrany zrušen 8. 11. 2026** (fortifications.md – Obrana bez násobku). Mezera `segmentIsGap` (nedostavěný, prolomený,
  plot / palisáda shnilé na 0). `fortsContaining(geo, forts, body)` – pro každý bod pořadí
  opevnění, uvnitř jehož obvodu (křivky) leží, jinak null; obvod každého opevnění jednou (vzdání
  za opevněním a NPC velitel – `docs/code/war.md`). `fortGaps(geo, fort, day, closedGates)` –
  otevřené brány (zavřená ve stavu vsi – `gateClosed` – nebo v `closedGates` = indexy úseků se
  zavřenou bránou), `gap` a `breach` (4 m).
- **`refuge.ts`** – `refugeCapacity(geo, fort)` = `innerAreaM2`; `refugeAdmit(capacityM2, arrivals,
gateCloseTick)` (bere plochu místo opevnění): kdo přijde, až je útočník u brány (do 30 m –
  `refugeAttackerAtGateM`; boj sám bránu nezavírá – fortifications.md,
  Kdo zavírá bránu), zůstane venku; ostatní podle
  přednosti lidé → koně a voli → skot → drobný dobytek (uvnitř skupiny podle taktu příchodu);
  `homeInside` lidé nic nenesou, zvenku 25 / 10 kg (`carriedKg`).
- **Prolomení** – dřívější soubor prolomení je pryč (plán hradeb Úloha 14) – nahradil ho `assault.ts`, testy
  prolomení se přesunuly do `assault.test.ts`; zůstává `FORTIFICATIONS.breach.widthM` (4 m – průlom
  i zasypaný kus příkopu). Práh vzdání s násobkem je od 8. 11. 2026
  pryč – za opevněním se skupina nevzdá, dokud útočník nestojí uvnitř obvodu (`war/stance.ts`).
- **Průlom po boji** – `applyFortificationBreach` (`war/raid-apply.ts`): prolomené díly stav 0
  a `breachedDay`; vypálené (`burned`) navíc `burnedDay`, vypálená brána (`gatesBurned`) smaže
  věž (`towerDay`). Přestavba a zboření dílu `breachedDay` i `burnedDay` smažou.
- **Odchylky od plánu:** funkce navíc berou `geo`; `refugeAdmit` bere kapacitu, ne opevnění;
  `closedGates` je množina indexů úseků; pozice jsou `{ x, z }`. Čísla navíc v `FORTIFICATIONS`:
  `refuge.carryKgAdult/Child` (bonus výšky valu, šance vzdání na obránce
  a znalost místa zrušeny s násobkem 8. 11. 2026; `multiplier` zrušen i v odhadu správce –
  nahradila ho ochrana druhu `protection`, viz Správce a hrozba).

## Přechod hradby (`assault.ts`)

Čistá doména (fortifications.md – Přechod hradby, Obrana bez násobku); čísla `FORTIFICATIONS.assault`,
`.defense`, `.moat`. Bitva (`war/ladders.ts`, `wall-defense.ts`) a NPC velitel z ní jen čtou.

- `crossingLayers(fort, seg, day, atGate)` – hradba (druh, stav podle stáří), val (výška, voda jen
  napuštěná a nezamrzlá) a brána (klešťová, věž); prolomený či zbořený úsek bez vrstev.
- `assaultSteps(layers)` – všechny postupy místa (`open`, `climb`, `ladder`, `cut`, `burn`, `dig`,
  `mine`); práce a hoření × stav hradby, stav 0 = `open`. Plot: přelézt, sekat; brána: sekat, pálit,
  žebřík (u plotu jen sekání za 0); palisáda i s ochozem: žebřík, sekat, odkopat, pálit; roštová
  a komorová: žebřík, podkop. Oheň u palisády na valu má `fill: 'rampart'` (80 mužohodin), vodní
  příkop `fill: 'moat'` (48) u každého postupu mimo bránu (hráz či most – Úloha 11); obojí = `moat`
  se součtem práce.
- `assaultHours(step, men, fuelDistanceM)` – nejvýš 4 muži, otepi do 100 m (dál úměrně), hoří 2
  přikládající. `mineUnderground` – po pětině podkopu jsou kopáči pod zemí.
- `climbTicks(wall)` (takty: opřít, vylézt, druhý žebřík jen u palisády bez ochozu, slézt),
  `rampartPace` = 1 ÷ (1 + 3 v), `rampartFatigue` = 1 − 0,15 v, `fatigueFactor` (zpět za 120
  taktů), `moatFrozen` (měsíce 12, 1, 2), `fortOccupancy` (1 obránce na 5 m ochozu).
- `manHours` žebříku je jeden žebřík (4); druhý u palisády bez ochozu počítá bitva.
- Bitva po fázích (zasypat, otepi, hoření, práce) – `docs/code/war.md`, Prolomení v boji.

## Akce

- Use-casy `application/place-fortification.ts` (`placeFortification`),
  `upgrade-fortification.ts` (`upgradeFortification`), `add-fortification-gate.ts`
  (`addFortificationGate`), `demolish-fortification-section.ts` (`demolishFortificationSection`
  – díl `segment`, úsek dohledá `startSectionDemolition`) – `updateLivingVillage` v den `state.lastDay`, chůze ke stromům
  `villageNetWalk` (po síti cest od lesního místa – village-roads.md, Kácení a odhady chůze po síti). Testy `application/__tests__/fortification-use-cases.test.ts`, doména
  `domain/village/fortification/state/__tests__/fortifications.test.ts`, adaptér `village-repository.db.test.ts`.
- Web: server actions `placeFortification` (vstup `{ points: [x, z][], kind }`),
  `upgradeFortification`, `addFortificationGate`, `demolishFortificationSection` (vstup
  `{ fortificationId, segment }`, díl od 0) (`apps/web/app/game/actions.ts`, vstupy
  `parse…FortificationInput` v `village-input.ts`; body posílá editor návrhu – web-ui.md),
  `…ForPlayer` přes `actOn` s právem `build` (`ACTION_RIGHTS`). Tlačítka a kreslení – Ú5.6; cena
  v katalogu (`BUILD_COSTS`) také až s ním – opevnění nemá pevnou cenu, jen `fortificationCost`.

## Správce a hrozba (Ú5.8)

- `fortification/threat.ts`: `villageThreat(signals, day)`, `threatWeight`, `pruneThreats`, `halfLifeFactor` (poločas bez `Math.pow`); `ThreatSignal` (`fortification/types.ts`) žije ve `VillageState.threats`, zapisuje ho schránka (`threat-signal`). Čísla `FORTIFICATIONS.threat` / `raidLoss` / `stewardRefugeMargin`, horizonty `STEWARD.fortPaybackYears`.
- Rozhodování a útočiště správce: `steward-fortification.ts`, krok `fortificationStep` v `steward-extras.ts` – podrobnosti `docs/code/village-steward.md` (Opevnění podle hrozby).
- **Ochrana druhu místo násobku** (fortifications.md – Hradby a obrana, Správce; Úloha 15): `FortPlan = { wall: WallKind | null; rampart; water }` (vždy celý obvod), `planProtection(plan, obsazenost)` = (ochrana hradby + valu + `protectionMoat` za vodní příkop) × obsazenost, nejvýš 1 – jen s obránci, pasivní část zrušena 9. 11. 2026 (Martin: „Hradba je prostě jen fyzická překážka“), obsazenost `fortOccupancy(fortDefenders(state, day), délka)` (muži 16–44 × 5 m ÷ délka). `fortValue(state, day, plan, threat, { lengthM, kgPerManDay, from, years, men })` → `gain = H × raidLossManDays × protectionScale × (ochrana plánu − ochrana dneška)`, `cost = stavba (planCost: fortificationCost hradby z dnešní, val, strouha ¼ čd na 1 m, kácení chybějících klád a lámání chybějícího kamene 1 čd) + přírůstek údržby (upkeepPer100MYear) × horizont`. Horizont `fortHorizonYears(plan, from, režim)` = Růst 25 / Obnova 5 let, nejvýš životnost nové hradby (val a voda nehnijí). `fortPlanOf(fort)` – nejnižší hradba dílů, val jen dostavěný všude, voda jen v celém obvodu. Čísla `FORTIFICATIONS.protection` (plot 0,04, palisáda 0,4, ochoz 0,5, roštová a komorová 0,55, val 0,1), `protectionMoat` (0,1 × obsazenost) a `protectionScale` (0,2 – srovná přínos s Martinovými cíli při hrozbě 1 a ztrátě nájezdu v tisících čd; cíle platí pro ≈ 0,17–0,24) jsou návrh Clauda, měření nájezdů NPC se nedělá (Martin 9. 11. 2026); tabulka hodnot před a po v návrhu (Správce). Testy cílů (`steward-fortification.test.ts` – typická ves 60 i 100 lidí nic, 150 lidí na 900 m palisáda a stojící palisádě se nevyplatí ochoz ani val, roštová a komorová ne; integrační ves má 2 obránce, proto stádo + 30 krav a val se zkouší na palisádě s ochozem).
- **Obvod správce** `stewardFortificationFor(state, landscape, obstacles, day, kind)` → `{ points, lengthM }` – návrh kolem celého jádra vsi (`stewardFortificationProposal`), odstup po 5 m, dokud návrh neprojde kontrolou a útočiště nepojme lidi a dobytek + 20 %; záměr `{ kind: 'fortification', points, fortKind }`.

## Otevřená hradba opřená o terén (`open`, `war/fort-enclosure.ts`)

Návrh: fortifications.md – Opevnění opřené o terén, Návrh hradby přes šíji (Martin 2. a 21. 12. 2026).
Hradba smí být otevřená čára od srázu k srázu (k řece) místo uzavřeného obvodu.

- **Stav**: `Fortification.open?: true` (volitelné – staré vsi beze změny, žádný převod). Body se
  nespojují do kruhu, **vnitřek je vpravo ve směru bodů**; pořadí určuje server při založení.
- **Geometrie** (`fortification/`): `fortificationOutline(points, kind, open)` – `openFortPoints`
  nechá pořadí bodů (nejméně 2), křivka má krajní body domyšlené zrcadlením, lomená čára obsahuje
  i poslední bod (`runs` o jeden míň než bodů čáry), `areaM2` i `innerAreaM2` jsou 0;
  `FortOutline.open`. `fortOutlineOf` čte `open` z opevnění. Díly ≈ 15 m (`fortSegments`), pás
  (`band.ts`), stěny, brány (`autoGates`, `roadGates`), cena, chátrání a vylepšení jako u obvodu, jen
  se nic neobaluje přes konec. Uzavřený obvod vychází bit po bitu jako dřív.
- **Úseky** (`sections.ts`, `section-spans.ts`): čára s branami má navíc úsek před první branou
  (`gateSegment` null – v `fortSections` i ve `fortSectionSpans`) a úsek poslední brány končí koncem
  čáry. Stojí-li první brána v dílu 0, nemá úsek před ní vlastní díl (`segments` prázdné, patří mu
  jen kus dílu 0 před bránou – `sectionPieces(…, null, true)`); ve vstupu akcí nad úsekem (zboření,
  vylepšení, val, příkop) ho označí zástupný díl `FORT_LEAD_SECTION` (−1), který zná `sectionOf`.
  `sectionKey(section)` vrací díl, kterým se úsek pozná (díl brány, jinak první díl, jinak −1).
  „Vylepšit vše“ a val pod celou hradbu berou u čáry i tento úsek. Úsek bez brány na začátku nejde
  vést jinudy (`rerouteFortification` – jako obvod bez brány).
- **Umístění** – `checkFortificationPlacement(…, reserve, open)`: poslední volitelný parametr; tvar
  přes `fortShapeError` (nejméně 2 body – `FORT_LINE_TOO_FEW`, ohyb, křížení, plocha se nehlídá),
  ostatní kontroly (krajina, voda, sráz, stavby, výchoz, posvátné místo, pás) stejné. Dotyk s jiným
  opevněním (`linesTouch` v `placement-fortifications.ts`): dva obvody jako dřív; s čárou křížení,
  blízkost bez obalení přes konec, nebo čára uvnitř cizího obvodu (návrh Clauda – obdoba „obvod
  v obvodu“). Vylepšení plotu, úseku a val pod hradbou předávají `open` opevnění.
- **Založení** – `startFortification` se vstupem `FortificationInput.open` (use-case
  `placeFortification` – `PlaceFortificationInput.open`, záměr `FortificationIntent.open`). Body
  napřed seřadí `orientOpenFort(state, day, landscape, points, kind)`
  (`state/fortification-open.ts`): uzávěra stávajících opevnění s kandidátem a `enclosedSide` –
  `'left'` body obrátí; neuzavírá-li čára nic, je vnitřek strana k sídlu vsi (`villageSeat`, podle
  nejbližší úsečky čáry), bez sídla pořadí zůstane. **Čáru, která nic neuzavírá, akce neodmítne**
  (Martin 21. 12. 2026: postavit jde, jen nechrání). `outlineCenter` čáry je bod v půli délky
  posunutý dovnitř o šířku pásu (odtud se hledají stromy ke kácení).
- **Uzávěra** (`war/fort-enclosure.ts`): `fortEnclosure(landscape, forts, passages)` vyplní mřížku
  pochodu (`marchTerrain`) od okraje mapy přes všechno kromě srázu, hluboké vody a čar hradeb;
  kam nedošlo, je uvnitř. Průchody `enclosurePassages(village, day)` – stojící mosty a osy cest.
  Konec čáry se opře o sráz či vodu do `FORTIFICATIONS.outline.openEndReachM`. `fortEnclosed`,
  `enclosureContains`, `enclosureAreaM2` (společnou plochu víc hradeb má jen první), `leakPath`
  (cesta ven pro rozhraní), `enclosedSide`; `terrainEnclosure` nad syntetickým terénem pro testy.
  `villageEnclosure(landscape, village, day)` – uzávěra vsi z paměti (`WeakMap` podle krajiny a pole
  `fortifications`, k tomu den a identita mostů a cest); **null, když ves otevřenou hradbu nemá**.
- **Co je uvnitř**: `fortsContaining(geo, forts, points, enclosure?)` – bod v ploše otevřené hradby
  `i` vrací `i` (bez uzávěry u čáry null); `refugeCapacity(geo, fort, enclosure?, index?)` – plocha
  útočiště otevřené hradby je `enclosureAreaM2` (bez uzávěry 0). Válka uzávěru předává
  (`docs/code/war.md` – Otevřená hradba v boji; `enclosureCenter`, `enclosureOutside`,
  `openEndSeals`).
- Testy: `fortification/__tests__/open-outline.test.ts`, `war/__tests__/fort-enclosure.test.ts`,
  `fortification/state/__tests__/fortification-open.test.ts`.

### Web a scéna otevřené hradby (`apps/web`)

- **Akce a vstup**: `parsePlaceFortificationInput` čte `open` (jen `true` je čára; jiné než boolean
  odmítne), `placeFortificationForPlayer` ho předá use-casu. Vstupy úseků (`parseSectionSegment`,
  `parseDemolishFortificationSectionInput`) berou i zástupný díl `FORT_LEAD_SECTION` (−1).
- **Kreslení** (`fort-points.ts`, `scene/fort-points-editor.ts`; fortifications.md – Kreslení čáry,
  Martin 21. 12. 2026): u kladiva jsou dvě ikony (`hud/FortConfirm.tsx` – `fort-mode-loop`,
  `fort-mode-line`; stav hlásí editor v `PlacementPreview.fortDraw`, `null` u úseku od brány
  k bráně – `mode.allowOpen`). **Obvod** – hra navrhne uzavřený obvod jako dřív. **Čára**
  (`usePlacement.setFortLine` → `LandscapeScene.setFortLine` → `FortPointsEditor.setLine`) –
  rozkreslené body se zahodí, hra nic nenavrhuje a **každý klik do terénu přidá bod na konec**
  (`appendPoint`); od posledního bodu vede ke kurzoru náhled další spojnice (`fort-edit-next`).
  Klik na čáru přidá bod (`insertPoint` s `open`), Ctrl + klik bod ubere (i poslední), konce se
  táhnou. **Klik na první bod** (od 3 bodů) nebo **konec přetažený na druhý konec**
  (`joinLineEnds`) čáru spojí v obvod. Rozpojení obvodu Ctrl + klikem už není. Enter / kladivo
  položí; historie (Backspace, Ctrl+Z) nese i to, zda šlo o čáru. Výsledek `PlacementResult` nese
  `open`, háčky e2e `fortOpen` a `fortLeak`.
- **Tah za spojnici** (čára i obvod): stisk na křivce mezi body (`edgeAt` – do šířky pásu, nejméně
  2 m) a tažení tam vloží bod a rovnou ho táhne (`Press.grab`); klik bez tažení bod jen přidá.
  Kurzor: `copy` nad křivkou, `grab` nad bodem, `pointer` nad prvním bodem čáry (uzavře ji).
- **Ohyb kolem terénu** (`lib/fort-bend.ts`, `mode.bend` z `use-build-mode.ts`): po přidání bodu
  a po puštění taženého bodu kreslené čáry (ne při pohybu myši, ne u obvodu) zkusí
  `fortLineBend(landscape, village, points, segment, kind)` spojnici ohnout. Samotný kus
  `[a, b]` se zkontroluje jako otevřená čára (`checkFortificationPlacement`); ohýbá se jen při
  důvodech terénu – `FORT_OVER_WATER`, `FORT_TOO_STEEP` (neprůchodný sráz), `FORT_OVER_OUTCROP`
  (skalní výchoz) a `FORT_OUTSIDE` (seznam `FORT_BEND_REASONS`). `bendPath(a, b, blocked)` hledá nejkratší cestu po mřížce (A*, krok 2,5 m, osm
  směrů bez řezání rohů, okno kolem spojnice nejméně 40 m, nejvýš 40 000 buněk – jinak hrubší
  krok); `blocked` je `fortTerrainBlocked` – voda, sráz (`steepNear` – buňky pochodu se sklonem
  nad `CLIMB_SLOPE` a úzké mezery mezi srázy `steepGapAt`, stejné měření jako kontrola jádra), výchozy a okraj krajiny s odstupem
  o vyhrazený pás druhu (`reservedBand`) + 2,5 m, pak + 5, + 10 a + 15 m (široké hradby). U konců spojnice (konec čáry se opírá o sráz nebo břeh) stačí odstup 1 m, buňky tam jsou jen dražší (`soft`, krok × 4) – cesta od konce napřed vyjde na volnou zem. Z cesty zbudou rohy (`corners` – body,
  mezi kterými je přímá spojnice volná), jinak hustší cesta (`dense`, `bendSimplified` s 1 m) a hrubší zjednodušení (2,5 a 5 m) pro
  druhy s velkým nejmenším poloměrem ohybu; neprojde-li žádná, zkusí se hrubě zjednodušené cesty se
  zaoblenými rohy (`bendRounded` – oblouk o poloměru 1,25 × nejmenší poloměr druhu z bodů po 10 m;
  komorová hradba s koncem těsně u skály);
  kus s ohybem musí projít kontrolou. Bez cesty nebo bez prošlého kusu vrací `null` – čára zůstane
  a chybu ukáže náhled. Vložené body jsou běžné body čáry. Server se nemění – dostane výsledné
  body.
- **Náhled** (`build-items.ts` – `fortPointsPlacement(…, line)`): `checkFortificationPlacement(…,
open)`, cena a brány jako u obvodu; obrys čáry jsou vnější a vnitřní okraj pásu bez uzavření
  a čela na koncích (`openBandEdges`). `fortLineEnclosure` spočítá stejnou uzávěru jako server
  (`fortEnclosure` s opevněními, mosty a cestami pohledu pro umístění) – útočiště v ceně je
  `enclosureAreaM2`; když čára neuzavírá, umístění projde s varováním `FORT_NOT_ENCLOSED`
  („Hradba ves neuzavírá – dá se obejít.“ – `check.warning`, bublina u kurzoru) a náhled nese
  `leak`, který editor kreslí žlutě (`fort-edit-leak`). Uzávěra trvá desítky ms: počítá se jen při
  změně bodů, **při tažení bodu ne** (`FortPointsPreviewOptions.quick`, dopočítá se po puštění)
  a poslední výsledek se drží podle bodů (potvrzení a kontrola znesvěcení ji nepočítají znovu).
- **Cesta ven** (`fort-leak.ts` – `fortLeakLine(enc, čára, strana)`): bod 1,5 buňky od čáry na
  vnitřní straně (od středu čáry ke koncům první, ze kterého se dá ujít), z `leakPath` kus
  ≈ `LEAK_SHOWN_M` 60 m kolem místa, kde cesta mine konec hradby; nemine-li žádný do 30 m,
  prvních 60 m. Strana: v náhledu ke kotvě vsi (`sideOfLine` – jako `orientOpenFort`), u stojící
  hradby vpravo ve směru bodů.
- **Pohled** (`fort-view.ts`): `SceneFortification.open` a neuzavřený `outline`
  (`fortOutlinePolyline`), `leak` u hradby, kterou jde obejít (`sceneFortifications` s
  `villageEnclosure`). `VillageFortification.open`, `enclosed` (obvod vždy true) a útočiště čáry
  z `enclosureAreaM2`; úseky přes `fortSectionSpans` / `sectionPieces` s `open`,
  `VillageFortSection.key` = `sectionKey` (úsek před první branou v dílu 0 má −1 a prázdné
  `segments`; úsek bez dílu i bez kusu se nezobrazí). Panel hradby, která neuzavírá, má útočiště
  červeně s varováním v popisku; výběr celé hradby zvýrazní i cestu ven (`selection-highlight.ts`).
- **Výběr** (`scene/village-picking.ts`, `fort-sections.ts` – `fortLeadKey`): klik před první
  branou čáry vybere úsek s klíčem jádra (díl 0, nebo −1), vzdálenost k bráně se přes konec
  neobaluje; `selection-details.ts` hledá úsek klíčem. `fortBandRings` / `fortSectionRings` čáru
  nezabalí přes konec.
- **Scéna** (`scene/fortification-layout.ts`, `rampart-mesh.ts`): `perimeterSamples` přidá poslední
  bod čáry (o `OPEN_END_EPS_M` před koncem, ať patří poslednímu dílu), krajní normály z jednoho
  souseda, dovnitř vpravo; `insetLine` vede od konce po konec (`LinePoint.end`, `nextOnLine`).
  Kůly, plot, ochoz, předprsně, líce, vytyčení, brány, prořez příkopu a hladina se přes konec
  nespojují (`alongDistance` místo vzdálenosti po kruhu). Val se na posledních
  `OPEN_END_TAPER_M` 2 m sveze k zemi (`rampartAt`), zemina hradby má krajní průřez na zemi – čisté
  zakončení; síť valu nespojí poslední průřez s prvním. Uzavřený obvod se počítá jako dřív.
- Testy: `scene/__tests__/fortification-layout-open.test.ts`, `__tests__/fort-points.test.ts`,
  `build-items-fortification.test.ts`, `scene-fortifications.test.ts`, `village-input.test.ts`,
  `FortificationPanel.test.tsx`; e2e „hráč postaví hradbu přes šíji“ (`e2e/fortification.spec.ts`).
- **Správce** (`fortification/state/fortification-open-proposal.ts`; návrh: Opevnění opřené
  o terén – Správce): `stewardOpenFortProposal(state, day, landscape, obstacles, kind, needM2,
maxSteps, maxLengthM, reachM?)` → `OpenFortLines` (`lines`, `lengthM`, `areaM2`) nebo null. Počítá
  nad terénem pochodu celé mapy (`marchTerrain`; Martin 22. 12. 2026: „DOlaď ty věci co zbývají“ –
  žádná mez dosahu navíc, návrh Clauda); `reachM` zúží hledání na výřez (`windowTerrain` – obal
  staveb jádra + `reachM`, okraj výřezu = venku) jen pro testy a měření. Mapa bez srázu a hluboké
  vody (`hasBarrier`) → null hned. `openFortLines(terrain, OpenFortSearch)` je čisté hledání nad
  terénem: `terrainEnclosure` se stojícími a už přijatými čarami → první stavba jádra, od které
  se dojde ven (`from`) → `chordsFrom` (paprsky v osmi směrech `DIRECTIONS` z buněk cesty ven po
  první překážku do zbývající meze délky, `closing` = oba konce na téže souvislé překážce –
  `components`) → filtr odstupu od jádra (`minDistM` = `baseOffset(kind)` + krok ×
  `stewardGrowStepM`) → `place` zkouší příčky od nejkratší, dokud některá neprojde (dřívější strop
  čtyř nejkratších je pryč) → znovu, dokud ves není uzavřená nebo délka nedosáhne `maxLengthM`
  → `withoutIdle` vypustí čáry, bez kterých se od žádné stavby ven nedojde (zátky v koutech
  srázu, které únik jen odklonily; délka a plocha se počítají ze zbylých).
  Dvě hledání (`closing` napřed / nejkratší napřed), platí kratší. **Umístění příčky**: konec
  2,5–7,5 m před překážkou – nejmenší zkrácení, při kterém pás neleží mimo krajinu, na vodě ani
  na srázu (`openFortTerrainReason` s vnitřkem na obou stranách – `terrainFits`), pak jednou celá
  kontrola `checkFortificationPlacement(…, open = true)` s body tam i zpět (stranu vnitřku určí až
  `orientOpenFort` a vyhrazený pás není souměrný); s už přijatými čarami návrhu se hlídá jen
  `openFortsClash` (dotyk křivek a překryv vyhrazených pásů na obě strany – založená čára by
  další odmítla „Stojí tu opevnění.“). Paměť procesu jen čistá: uzávěry podle terénu, buněk
  otevřených průchody (`passageKey`) a čar (`fieldOf` – jedna paměť pro všechny terény od nejdéle
  nepoužité, nejvýš `MEMO_CELLS` buněk ≈ 10 uzávěr celé mapy; drží `from`, plochu a `comp`), příčky
  podle uzávěry a buňky, terén pod čarou podle krajiny a druhu (`terrainFits`, nejvýš
  `MEMO_TERRAIN_FITS`); celé kontroly umístění se pamatují jen během jednoho volání (závisí na celé
  vsi). `terrainBarrier` je kvůli tomu exportovaný z `war/fort-enclosure.ts`, `baseOffset`
  a `centroid` z `fortification-proposal.ts`. Vodní příkop u čar: `fortificationStep` ho napouští
  jako u obvodu (`stewardMoatSection` každé čáry – jen když voda dosáhne do všech dílů všech čar,
  které ho nemají; `upgradeIntent` první takové čáry).
  **Změřeno 22. 12. 2026** (Skalní meandr, seedy 139 a 1235, mapa 128 × 128 políček, jeden
  `stewardFortificationFor` na druh; stroj při měření silně vytížený jinými běhy – load přes 80,
  čísla jsou horní odhad): studené volání 26–670 ms (uzávěra celé mapy na každou sadu čar), zahřáté
  2–15 ms u vsi o jednom domě, 13–106 ms u vsi o dvou domech 80 m od sebe (mez ≈ 270–310 m; čas
  berou celé kontroly umístění dlouhých čar, které se mezi voláními nepamatují). Výřez místo celé
  mapy zahřáté volání nezlevní řádově (mez 300 m: 21 × 55 ms, 4,5 × 9 ms), proto se hledá po celé
  mapě. Seed 139, ves o dvou domech, palisáda: 4 čáry 234,3 m (tři zátky ≈ 0,6 m v mezerách mezi
  buňkami srázu a čára 232,5 m) proti mezi 269 m; val tam čarami uzavřít nejde (široký pás). Seed
  1235: čáry plošinu neuzavřou ani s mezí 900 m – správce staví obvod.
  Testy: `steward/__tests__/steward-open-wall.test.ts`.
