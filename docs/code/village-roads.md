# Ves – pěšiny, cesty, vozová síť

Mapa kódu – podrobnosti k mechanikám (přesunuto z CLAUDE.md 21. 10. 2026). Pravidla a rozhodnutí: paths.md, roads.md, wagons.md v `docs/design/`.

- **Vyšlapané pěšiny** ([docs/design/paths.md](../design/paths.md), Martin 18. 10. 2026 –
  i práce): síť počítá herní jádro `domain/village/paths/` stejně na serveru i v prohlížeči
  (soubory jsou v deterministické vrstvě – ESLint zakazuje Math.sin/cos/hypot/log, `**`; jen
  det-math). `terrain.ts` (cena chůze po bodech mřížky ≈ 3,75 m z krajiny: bilineární výška,
  sklon – nad `CLIMB_SLOPE` 0,30 neprůchodné, i po zemních pracích `earthworks.ts`
  (`withTerrainEdits`; paths.md – Cena chůze, Martin 2. 12. 2026), voda a brody z osy potoka, les; `pathTerrainOf` – výřez z mezipaměti podle krajiny,
  nezávisí na jejím stavu; `withObstacles` – kmeny, keře, balvany, výchozy), `network.ts` (dělí se na `network-*.ts`)
  (`computePathNetwork(PathVillage)` – cesty domácností pro vodu a dřevo každá zvlášť s napojením
  na pěšinu souseda – **pro vodu vždy k nejbližší vodě v okně, bez meze a naplno** (0,4 cesty na
  člověka – `WATER_FETCHING`; dřevo nejvýš 450 m a za 130 m řidčeji – `nearCost`; okno sítě
  `villagePathBounds` sahá k nejbližší vodě – `nearestWaterTiles`, jen k ní, ± 45 m, do 1 000 m), do cílů podle práce dne + základ zavedených míst, k sousedům – **„pole z domu“**
  (8. 11. 2026, `routeAllSteps` v `network-search.ts`): domácnosti po sobě v pořadí
  `householdOrder` (součet cest za den před prvním kolem, návštěva sousedů oběma, shoda → nižší
  index), každá **jedno Dijkstrovo hledání z brány ke všem svým cílům** (`routeHome` – konec =
  nejlevnější buňka cíle, shoda → vyšší index, rozhodne se po vyjmutí všech buněk té ceny;
  pochůzka bere i pěšinu souseda `ErrandTrail` do `GOAL_SLACK` 1,3×), pak se všechny její trasy
  vyšlapou (`addTrip` / `addErrand`) – další se přidá k čerstvě vyšlapaným pěšinám, souběžné pěšiny
  nevzniknou; cíle v jiné souvislé oblasti než brána (`passableAreas`, 4-okolí) se předem vyřadí;
  bez A*; 2 kola,
  vyšlapané buňky hned zlevní; buňky pod pevnou cestou (`PathVillage.roads`, maska `roadMask`) od
  začátku jako plná pěšina – trasy se k ní stahují – a **bez ohledu na povrch** (Martin, 19. 10.
  2026; `roadCellCost` = 1 / rychlost cesty podle stupně a mokřiny, pěšina dne ji nezrychlí –
  `Grid.plain`: díl pole v jakémkoli stadiu, sad, les vsi i krajiny,
  svah a překážky krajiny se pod cestou nepočítají; brod a neprůchodné buňky zůstávají, ploty
  hřbitova a ohrady, okrsek svatyně a stavby taky – roads.md, Cesta je cesta); ohrady (`pens` –
  plot jako hřbitov, krmení jako cíl) a stáda na pastvě (`livestock` → `pastureHerds`, cesta na
  stádo denně na úhor; ze stavu `pastureLivestock` jako `SceneVillage.livestock`); cena buňky pole
  podle nejbližšího dílu přes přihrádky políček (`nearest.ts` – bit po bitu jako průchod všemi
  díly, zlatý otisk sítě v `paths-nearest.test.ts`) – **rychlosti chůze** (Martin, 19. 10. 2026:
  „berme louku za výchozí: 1 vyšlapaná denní cesta 1.3 stálá vyšlapaná cesta 1.5. Pole, které
  zrovna neleží ladem: 0.5. Upravená cesta: 1.7“, strniště 0,8; „nejkratší cesta je ta
  nejrychlejší“ – mění dřívější „pole lidi nezdržuje“): cena buňky = 1 / rychlost z `walk-speed.ts`
  (`partWalkSpeed` podle vzhledu dílu `look` jako scéna – v osevu 0,5, strniště 0,8, úhor
  a zakládaný díl 1; mokřina 0,5 – nejpomalejší platí; `pathCostFactor` – plná pěšina 1 / 1,3,
  přes osev pěšina nezrychlí; `roadWalkSpeed`), čísla `PATH_WALK`, `FIELD_WALK`, `ROAD_WALK`;
  křoviny a mladý les dražší (`OVERGROWN_COST`); pole není zákaz – přes osev se jde, když je
  obcházení delší; vůz jede po poli stálou cenou (`CART_SPEED.field`, v každém stadiu – paths.md,
  Stálé trasy) a úrodu nepošlape;
  síla `pathStrength` (odmocnina provozu), stáří obydlí →
  `pathAgeFactor`; vyhlazené čáry se sílou a stářím v bodech, provoz po buňkách `traffic.raw`;
  `annual: true` = roční provoz; provoz ke stavbám `visits` – opuštěné stavby, abandonment.md;
  `PathVillage` splňuje `SceneVillage`), **vchody staveb** `entrances.ts` (Martin, 19. 10. 2026:
  „každá budova by měla mít nějaký vchod, od kterého cesta povede“ – paths.md, Vchody: jedna
  funkce pro síť i scénu – `cemeteryEntrance` branka hřbitova, `penEntrance` branka ohrady,
  `sacredEntrance` předek modly a svatyně; k hotové stavbě vede pěšina k vchodu, staveniště ze
  všech stran; obydlí bránou `gateOf` (pro kontrolu umístění `dwellingGatePoint`), brána v cizím
  pozemku → nejbližší volné místo do 7,5 m kolem obydlí `gateAround` (jinak by domácnost vypadla
  ze sítě); **nové obydlí brankou do cizího pozemku nesmí** (Martin 19. 10. 2026 – `gateProblem`
  v `placement.ts`: obydlí a pozemky i dvůr dvorce, modla, svatyně, hřbitov, ohrada, voda; opačně
  `blocksGate` v `checkFootprintFree` a u hřbitova – „Zatarasí sousedům branku.“; platí
  i pro `relocationPlot`, přestěhování a `freeVillageSite`); konstanty pleteného plotu `WOVEN_FENCE_CORNER_M`,
  `CEMETERY_GATE`, `PEN_GATE`, `FENCE_INSET_M` bere scéna odsud; `PathVillage.cemeteries` nese
  `built` a čtverce `pending`), `walking.ts` (`walkGraph`, `walkingDistances` – vzdálenost chůze se
  stejnými rychlostmi jako síť, rovně i přes pole – `withFieldWalk` z `PathVillage.fields`, nikdy
  víc než rovně – čistá funkce pro každého, kdo měří cestu na pole)
  a `village.ts` (`pathVillageOf` ze stavu vsi jako scéna i s pevnými cestami, `refreshWalkDistances`
  – den po dni v `simulateDay` při změně `walkLayoutKey` (i pevné cesty), jen s krajinou;
  **stadia dílů, rychlost chůze přes ně (osev, strniště) a pastva úhoru se do klíče promítají jen 1. dne v měsíci**
  (Martin, 18. 10. 2026 – osev postupuje po dílech a síť se přepočítávala každých pár dní; otisk
  stadií z posledního 1. dne je ve stavu `walkStages`), strukturální změny hned; ve stavu jen
  otisky `walkLayoutHash`; villagePathNetwork si pamatuje poslední síť po krajinách (otisk `pathVillageOf`) –
  seč luk ve stejný den po přepočtu chůze síť nepočítá znovu →
  `FieldPart.walkDistanceM`, práce přes `partWalkDistance` v `year-plan.ts` (`partWork`, `partWeight`),
  `field-progress.ts` a seči `hay.ts`).
  **Úloha 4a – čáry z tras:** routePaths(SceneVillage.routes.list, pathCellM) – síla 0 od 5. 12. 2026 (building-paths.md – Pravidlo 2); scéna je od 6. 12. 2026 nečte – postavy chodí po
  síti cest (Postavy ve scéně po síti níž), `SceneVillage.routes` zůstává do Úlohy 13 plánu cest ke
  stavbám jen pro vývojovou stránku.
  **Pěšiny dne ve scéně nejsou** (plán building-paths, Úloha 6 – 6. 12. 2026): obtisky pěšin dne,
  pás pod nimi v polích, jejich funkce v `path-ribbon.ts` i skrývání pěšiny v pevné cestě zmizely;
  `PATH_WORN_LAYER` zůstává pro stezky u prémiových míst.
  **Data jen při změně:** `lib/scene-routes.ts` – dotaz na ves nese jen `routesKey`
  (`knownSceneData`; server čte `parseKnownSceneData` z `village-input.ts`, den vyšlapanosti od
  staršího klienta nečte), server (`trimKnown` v `app/game/actions/view.ts`) při shodě pošle
  `routes.list` jako `null`, klient (`keepSceneData` v `applyVillage`) doplní z posledního
  pohledu; akce vracejí vše. Když klient trasy nemá z čeho doplnit (`lostSceneData`), uloží
  pohled bez `stamp` a další dotaz pošle plný pohled hned. `trimKnown` ořezává jen pohled vsi, na
  kterou se klient ptal (`result.id`). Vyšlapanost pohled nenese.
  Scéna `path-renderer.ts` (`VillagePaths` v `LandscapeScene`): pevné cesty z dat (`updateRoads` –
  jen při změně `roadsKey` / `roadWorksKey` / křižovatek), stromy u nich a chodec postav. Síť
  pěšin (`computePathNetwork`) jen pro teplotní mapu provozu vývojové stránky (`setHeatmap`;
  přepočet odloženě při změně `pathNetworkKey`, jen se zapnutou mapou). **Pěšina** (`PATH_WORN_LAYER`
  – Martin, 19. 10. 2026: „denní pěšina ať je nevýrazná“): slabě prošlapaná tráva 0,6–1,2 m,
  krytí 0,2–0,45, rozcestí jen jemně (`RibbonLayer.junction`); pevná cesta (`ROAD_*`) je jasně
  výraznější. Sníh přes `applySeasonGround` (`decalMaterial(kind)`, `SNOW_ROADS` 0,55, svahy
  `SNOW_SLOPE`). Křižovatka pevných cest je udusaný obrys `junctionShape` (Úloha 12 – viz
  Křižovatky níž). **Stopa ke staveništi** (building-paths.md – Pravidlo 1): cesta se `siteId`
  rozestavěné stavby má ve `SceneRoad.fade` všechny kusy (`roadPieces`) s krytím
  `max(SITE_TRACE_MIN, round(10 × done / cost) / 10)` (`SITE_TRACE_MIN` 0,2 – jen vzhled,
  `village-view-roads.ts`), s blednutím ze stavu menší z obou; hotová stavba (`siteId` zmizí)
  nebo zrušená (stavba v seznamu není) – jen bledé kusy ze stavu. Klíč obtisků
  (`roadWorksKey`) nese `fade`, takže se cesta přestaví jen se změnou o desetinu.
  Postavy ve scéně chodí po síti cest a posledním kusem (`legWalker` v `path-router.ts` – Postavy
  ve scéně po síti níž); `walkRoute` (`villager-plan-geometry.ts`): trasa po síti (`pathRouteOk`)
  → rovně kolem domů (`straightRoute`) → trasa po síti s `trafficRouteOk` → null;
  `route(points, pace)` – `shuttle` jde po cestě rychleji (tempo úseku = délka ÷ cena, oříznuté na
  0,4–`WALK_PACE_MAX` 1,3; `walkLength` = součet délka ÷ tempo – délka chůze rozvrhu, po nakreslené
  trase nikdy rychleji než 1,3×; `scheduledWalk` ve `villager-plan.ts` trasu rozvrhu delší než
  1,3 × délka chůze zahodí – rovně; délku chůze rozvrhu dává `scheduledLength` – `walkLength`, ale
  když schůdná trasa `walkRoute` je delší než 1,3 × odhad, její délka – cíl hned za domem, roh
  domu; `planVillagersWithCrew().length` v paměti dne, `Timetable.setEstimate` ve `villagers.ts`).
  Testy `path-router.test.ts`, `walk-network.test.ts`,
  `paths-walking.test.ts` (`walkingRoute`). Vývojová stránka: tlačítka
  **Pěšiny**, **Cesta** (ukázka pevné cesty se stromy v každém stadiu – `dev-road.ts`), **Provoz**
  (teplotní mapa) a **Stáří**.
  - **Zvyk a ploty** (Úloha 2 nového systému cest, `WALK_VERSION` `routes-v2`): `ROUTE_HABIT.offRoad`
    (`rules-roads.ts`) – `trodden` v `network-search.ts` zdraží nevyšlapané místo o 25 % jen pro výběr
    trasy (pod pevnou cestou a osevem 0; čas chůze zůstává skutečný). Hotová ohrada a hřbitov jsou
    v `villageGrid` neprůchodné přes `fencedCells` (stejná funkce jako u vozů, ulička 3 m zůstává),
    vstup jen buňkami branky (`gateCells` kolem `penSquaresEntrance` / `cemeteryEntrance`); hotová
    svatyně je neprůchodná celou plochou `footprintM` (30 m, ne jen příkop – uvnitř stojí modla
    a obětiny) kromě vchodu. Staveniště (rozestavěná ohrada, hřbitov i jeho rozšíření `pending`,
    svatyně) je průchodné: `PEN_COST` / `CEMETERY_COST` / `SHRINE_SITE_COST`. Branka odemyká jen
    buňky vlastního plotu.
    Martin 22. 10. 2026 (#3): „Lidi nesmí chodit přes ohrady. Vždyť jsou oplocené.“
  - **Odstup od plotu** ([paths.md – Odstup od plotu](../design/paths.md#odstup-od-plotu-26-10-2026),
    `FENCE_CLEARANCE` v `rules-roads.ts`, `WALK_VERSION` `routes-v5`): `fenceOutline(squares, inset)`
    v `entrances.ts` – plot ve světě z `outlineRuns` (úsek nese `endInner`): rovné úseky, čtvrtkruhy
    rohů (`WOVEN_FENCE_CORNER_M`), obdélník a `inside` (ostré rohy, čtverec `inset` kolem bodu ve
    sjednocení); `fenceDistance` – k úsekům a obloukům (jen v úhlu čtvrtkruhu). `paths/fences.ts`:
    `villageFences(v, plots)` – hotové hřbitovy (bez `pending`), hotové ohrady (`penPathSquares`)
    s brankou, s `plots` i pozemky hotových obydlí (ne staveniště) (`FENCE_INSET_M`, dvorec i s dvorem); `fenceClearance`.
    `villageGrid` → `fenceBand(grid, gridFences(grid, v), passable)` v `network-grid.ts` (po plotech
    a ohradách, ne pozemcích – ty jsou celé neprůchodné jako stavba; tentýž výpočet bere mřížka
    vozové cesty `wagonRoadGrid`; vrací `blocked` a `near`): střed uvnitř plotu → Infinity, do `axisM` → Infinity jen s aspoň třemi průchodnými sousedy mimo pruh (úzký průchod zůstane dražší; volá se až po stavbách na konci `villageGrid`), do `nearM` → × `nearCost` (ne pod
    pevnou cestou), buňky branky všech plotů (`entranceCells`) nic, buňka do `alleyM` od dvou plotů (ulička) jen
    dražší. Projeví se i ve `villageBlockedAt` (ohyb do branky). routeLine(route, cellM, fences)
    (`routes.ts`): když vyhlazená osa jde k plotu blíž než `axisM` (vzorky po 0,5 m, mimo `gateM` od
    konců), podrží nejbližší vnitřní střed buňky do dvou buněk a vyhladí kusy mezi podrženými zvlášť
    (smoothPinned, nejvýš 12 bodů); trasa bez plotu v dosahu dá tutéž osu bit po bitu. Ploty dodá
    `fencesOf` v `roads.ts` (obrysy líně z `pathVillageOf`) pro ohyb ramene křižovatky; dřív i čáry
    tras měsíčního vzniku a cesty k vchodům (do 5. 12. 2026). Čáry routePaths ploty nehlídají
    (postavy ve scéně chodí po síti cest a posledním kusem z mřížky chodců s ploty). Testy `fence-clearance.test.ts`.

- **Vinice v síti pěšin** ([wine.md](../design/wine.md); plán vína, Úloha 6 – návrh Clauda: vinice
  jako sad): `pathVillageOf` dá čtverce vinic do `PathVillage.vineyards` (i rozestavěné
  a opuštěné, jako sad) – ves bez vinice klíč nemá. Chůze přes vinici jako přes sad
  (`villageGrid` – `ORCHARD_COST`, `Grid.village`), vůz ani vozová cesta neprojde (`cartGrid`,
  `wagonRoadGrid` – čtverce i okraj), zavedené místo k nejbližší vinici a práce dne
  (`network-targets.ts` – `standTrips` pro sady i vinice, `BASE_TRIPS.orchard`, cíl
  `vineyard:<id>`), okno sítě (`targetPoints`), strom
  u cesty ve vinici nevyroste (`plantingBlocker`), vinice je významné místo u křižovatky
  (`junctionLandmark` – `place: 'vineyard'`).
  Vzdálenost chůze čtverců (`VineyardSquare.walkDistanceM`) měří `refreshWalkDistancesSteps`
  za sady (bez sítě se smaže). Klíče – `pathNetworkKey`, `routeMapKey`
  (`standKey`), `cartGridKey` – berou vinice jen ve vsi s vinicí, ostatní vsi bit po bitu jako
  dřív (zlaté otisky v `paths/__tests__/village-vineyard.test.ts`). Web: konec cesty „Vinice“
  (`road-end-view.ts`, zatím bez výběru) a „u vinice“ v kronice (`PLACE_INSTRUMENTAL`).
- **Pevné cesty a stromy u nich** ([docs/design/roads.md](../design/roads.md) – fáze 1; výběr,
  vylepšení a chůze podle stupně = fáze 2, jabloně = fáze 3): simulace vsi (server) – modul
  `domain/village/paths/roads.ts` + `roads-<téma>.ts` (deterministická vrstva jako pěšiny), z `simulateDay` jediné
  volání `roadsDay` na konci dne (jen s krajinou; bez ní – kalibrace – žádné cesty). Stav
  `VillageState.roads` (volitelný – starší vsi začnou sčítat při prvním dopočtu): úseky `Road`
  (id, osa na cm, den vzniku, stupeň `RoadGrade` – zatím jen `trodden`, provoz posledních 5 let,
  místa na stromy `spots` určená jednou při vzniku), stromy `RoadTree` (id od `ROAD_TREE_ID_BASE`
  nad id vrstvy překážek, místo, poloha, druh, den uchycení a smrti), příznak `v2` (ves převedená
  `withRoadsV2`) a práce roku cest
  po místech `labor` (od 1. 11., z rozdělení práce dne). Roční
  kontrola 1. 11. (`updateRoads`; roční síť pěšin se od Úlohy 6 nepočítá, terén dává `annualTerrain`):
  provoz cest z provozního pole uložených tras (fieldTraffic – medián trafficAt po ose)
  (zarůstání je od Úlohy 7 měsíční – `road-condition.ts`, `roads-overgrow.ts`, bod **Stav cest**
  níž) → (cesty pěších roční kontrola nezakládá –
  vznikají se stavbami, bod **Cesta ke stavbě** níž; do 5. 12. 2026 z vyšlapanosti – **Historie**
  na konci souboru; konec nové cesty se připojí
  k pevné cestě a ta se v rozcestí rozdělí – `splitRoad`, osa se jinak nikdy nemění) → (roční
  úklid sítě – falešná rozcestí, souběžné cesty, copánky, díry – do 5. 12. 2026,
  [historie](history/village-roads-history.md); falešná rozcestí po zarostlé odbočce spojí měsíční
  kontrola, bod **Měsíční kontrola cest**; kusy slabších cest souběžné s dostavěnou vozovou cestou
  vyřízne `absorbParallelRoads` – `mergeParallelRoads`, `wagonCutKeepsEnds`, bod **Vozová cesta**) → místa na stromy (`roadTreeSpots`, `plantingBlocker` – ne ve vsi, na
  čtvercích staveb (pole ano – Pole jako krajina), v lese, ve vodě, u překážek krajiny) → konec pařezů a stromy odstraněné stavbou →
  uchycení (10 % ročně, los ze seedu vsi, roku a místa). Čísla v `rules*.ts` (`ROADS`,
  `ROAD_TREES`). Stadium stromu jen ze dne (`road-trees.ts`: `roadTreeLook` – keř, strom
  s velikostí, souš, pařez; `roadTreeObstacleKind`). **Strom u cesty je překážka stavby:**
  `obstacleChangesAt` ho dá do `ObstacleChanges.added`, `obstacleStatus(...).addedIn` a tally
  funkce (`cellObstacles`, `polygonObstacles`, `polygonsObstacles`) ho počítají jako překážky
  vrstvy (dospělý strom od 20 let dá kládu, mladší je mladý stromek) – stejná cena u kurzoru
  v prohlížeči (`placementVillageFromScene` bere `scene.obstacles`) i na serveru; odstraněný se
  zapíše do `clearedObstacles`. Na dřevo se nekácí (nejsou ve vrstvě – `nearestMatureTrees` je
  nevidí). Kronika `road-formed`, `road-overgrown`. Web: `SceneVillage.roads` (`SceneRoad`)
  a `roadTrees` (`SceneRoadTree` – stadium a velikost po dvacetinách z `sceneRoadTrees`), typy
  odvozené z jádra. Scéna `path-renderer.ts`: pevné cesty z dat (`roadBands` v
  `road-works-layout.ts` – plně vyšlapaný pás `roads-worn` / `roads-earth`, vrstvy `ROAD_WORN_LAYER`
  / `ROAD_EARTH_LAYER` v `path-ribbon.ts` – vzhled jako dřív silná pěšina, Martin 19. 10. 2026:
  „Vyšlapanou cestu nechme jako teď“; volný konec se vytrácí, přestaví se jen při změně
  `roadsKey`), stromy z dat (`path-trees.ts`: `roadsideInstance` – keř `shrub-*`
  z dekorací, strom podle druhu z `ROAD_TREE_MODELS`, souš `snag-*` / `snag-oak`, pařez `stump`;
  meshe `pathside-<model>` – roční období a stíny jako stromy krajiny; přestaví se jen při změně
  `roadTreesKey`).

- **Měsíční kontrola cest** (building-paths.md – Pravidla 2 a 3; plán cest ke stavbám, Úloha 4):
  `roadsMonth` / `roadsMonthSteps` (`paths/roads.ts`) volá simulace **1. dne v měsíci na začátku
  dne** (před `roadFieldsDay` a přepočtem tras): `settleVillageRoads` (návštěvy a stav cest
  z držení – bod **Stav cest** níž) → zánik (`cutRoads`: `cutDeadRoads` a po něm `mergeRoadChains`,
  `abandonBlockedStretches`) → křižovatky `refreshJunctions`, jen když se otisk sítě (`networkKey` –
  osy, stupně, opuštění) liší od `VillageRoads.tidyKey` z minulé kontroly (síť mění i hráč
  vylepšením, zemská stezka, vozy a cesta ke stavbě). **Z chůze cesty nevznikají a síť se
  neuklízí** (Martin 5. 12. 2026: „Ano, cesty jen ke stavbám“) – vyšlapanost, vznik cest z ní
  a měsíční i roční úklid sítě zmizely s úklidem mrtvého kódu (Úloha 7;
  [historie](history/village-roads-history.md)). Nová ves vyšlapanost nemá – den sčtu cest drží
  `settledDay` od prvního dne (`roadsDay`); starší ves ji má (`LegacyRoadFields.wear`), dokud ji
  při načtení nesmaže převod `building-paths` (bod **Převod na cesty ke stavbám** níž) – dopočet
  s načítáním dá totéž co dopočet vcelku. Pěšiny stálých tras
  (routePaths(routes, cellM)) mají sílu 0: rychleji se jde jen
  po pevné cestě; síť pěšin (`computePathNetwork`) vyšlapanost nebere. Měření
  `ROADS_MONTH_TIMING`. Testy `roads.test.ts` (měsíční kontrola nezaloží cestu z chůze, dopočet po
  kouscích přes 1. 11. bez `road-formed`), `road-gaps.test.ts` (roční kontrola síť neuklízí).

- **Křižovatky** (nový systém cest, Úloha 9a – čisté funkce; [paths.md –
  Křižovatky](../design/paths.md#křižovatky-pravidlo-9); Martin 22. 10. 2026, pravidla 9 a 11):
  `paths/junctions.ts`, čísla `JUNCTION` (`rules-roads.ts`), data `RoadJunction` a volitelné
  `VillageRoads.junctions` (`types-roads.ts` – tvar `cross` / `y` / `star`, natočení a β v rad, ramena = id
  úseků ve vchodech v pořadí `junctionArmDirs`, znamení, den vzniku; `splitRoad` přepíše rameno u zadního konce rozdělené cesty na druhou část a `mergeRoadChains` rameno zmizelého úseku na ponechaný, D86). `fitJunction(dirs, fixed)` –
  5 cest hvězda (kříž a páté rameno `JUNCTION.starArmDeg` 45° od ramene 0 – Martin 3. 11. 2026),
  4 cesty kříž, 3 cesty Y s β 30–60°; natočení po 5° s nejmenším součtem čtverců odchylek přes
  všechna přiřazení (nejvýš 120), při shodě menší natočení a menší β; pevná cesta (stezka, vozová)
  určí natočení přesně. `junctionEntranceM` (1,5 × nejširší cesta), `junctionEntrances` (vchody
  na cm). `bendRoadEnd(points, entrance, armDir, bendM)` – posledních 12 m osy u křižovatky (bližší
  konec) nahradí kubický Bézierův oblouk do vchodu (tečna osy i ramene, body po 1 m, na cm).
  `splitCrowdedNode` – uzel s 5+ cestami na dvě skupiny sousedních ramen a dva středy 10 m od sebe.
  `drawLandmark(seed, id)` – strom 40 % / kámen 30 % / kůl 30 %, podoba, natočení, druh stromu
  (`speciesOf` z `roads-trees.ts`); `landmarkPlace` – nejširší mezera, 1,5 m za vchody. Testy
  `junctions.test.ts`.
  **Zapojení (Úloha 9b):** `updateJunctions(roads, day, seed, { fixed, … })` přes `refreshJunctions`
  (`roads.ts`) – volá ji měsíční kontrola cest (`roadsMonth`), když se otisk sítě od minulé kontroly
  změnil (`tidyKey`; do 5. 12. 2026 krok 6 měsíčního úklidu každý měsíc), a cesta ke
  stavbě (`siteRoadsDay`); beze změny nic a žádná nová id; vrací, jestli se něco změnilo. Uzel = bod, kde končí úseky (klíč na
  cm); křižovatka stojí, kde končí 3–5 ramen (`JUNCTION.maxArms`) – **rameno = `junctionArm`**: každý neopuštěný úsek
  (i zarůstající bez provozu – zanikne až s ním; spojka `link` vždy), stejná množina jako při
  spojování úseků (`chainPair` v `roads-form.ts`), takže uzel se 2 rameny se spojí a „cesta na
  cestě bez křižovatky“ (`road-ends.ts`, `kind: 'road'`) v uzlu nevzniká (Vlkov 1. 11. 2026 – dřív
  ramena jen z provozu tras a uzel se zarůstající třetí cestou zůstal bez
  křižovatky i bez spojení; paths.md – Křižovatka i se zarůstající cestou). **Osa vede přesně do vchodu a odtud rovně po rameni do středu**
  (`bendEnd`) – úseky dál sdílejí bod uzlu, takže spojení, pahýly, copánky i díry v úklidu se
  nemění; oblouk po 1 m se uloží zjednodušený (`simplifyPathLine`, `SIMPLIFY_M`) – body osy
  zdražují chůzi a vozy. Oblouk, který by vedl neprůchodnou plochou (`JunctionRoads.blocked` –
  `villageBlockedAt`) víc než neohnutá osa (`blockedRun` v `roads-overgrow.ts`, nejdelší běh vzorků
  po 1 m), se nepoužije, stejně jako oblouk, který má ve stavbě či u plotu větší podíl délky (vzorky
  po 1 m, `bentFootprintWorse`) než neohnutá osa (`JunctionRoads.footprint` – `footprintOf` v `roads.ts`: obdélníky
  `villageBuildings` přesně, `inBuilding`, a pruh `FENCE_CLEARANCE.axisM` u plotů `villageFences`;
  mřížka po buňkách kraj domu nepozná – Vlkov, rameno 1060 přes dům 2137; paths.md – Křižovatky,
  Ohyb ramene) – jinak by ho měsíční kontrola opustila a vznikal by znovu (obilná jáma ve
  Vlkově). Neohýbá se vozová cesta, stezka, cesta ve vylepšení ani úsek kratší než
  `bendM` (`isFixed` – rameno přesně v jejich směru). Beze změny (`keptJunction` – ohnuté konce
  leží přesně ve vchodech, počet ramen sedí) jen nová id úseků v `arms`; jinak `fitNode` znovu
  (id, den vzniku a znamení zůstanou; kámen a kůl se posunou do nejširší mezery, strom stojí).
  Místa na stromy a jabloně do `ROAD_CLEAR_M` (2,2 m) od ohnutých os v okolí středu zmizí (místo
  se stromem zůstane). Znamení: strom = `RoadTree` v `roads.trees` (`spot` = id křižovatky, id
  z `nextId`, roste od keře) a zůstane i po zániku; kámen a kůl jsou v `obstacleChangesAt`
  (`added`, id `junctionLandmarkId` = ROAD_TREE_ID_BASE + id křižovatky) jako balvan a keř
  a zmizí s křižovatkou. Uzel se 6+ živými konci se rozdělí (`splitCrowded` / `splitCrowdedNode`
  – skupiny 3 + 3, 3 + 4 …, 10+ se dělí dál). Plocha pod křižovatkou (`roadCapsules` v `road-land.ts`): místo kruhu
  pásy ramen (pásy cest) a spojnice sousedních ramen (mezera pod 180°) ve vzdálenosti šířky
  nejširší cesty. Scéna: `SceneVillage.junctions` (Úloha 12 níž). Měření `road-report.ts` – objekty po tvarech
  a znameních, uzly 5+, přepočty a ohyby (`JUNCTION_RUNS`). Testy `junctions-network.test.ts`.
  **Rozestup (paths.md – Křižovatky, Rozestup; Martin 24. 10. 2026):** `junctionReachM(widths)` –
  dosah plácku (kružnice opsaná obrysu ve scéně: `length2(vchod, půl šířky nejširší cesty)`),
  `junctionSpacingM(a, b)` = dosah + dosah + `JUNCTION.spacingReserveM` (1 m; vyšlapané ≈ 7 m,
  vozové ≈ 12,1 m). `spaceJunctions` v `updateJunctions` po `splitCrowded`, před tvarem: uzly s 3–5
  živými konci (`hubsOf`, pořadí podle klíče – nezávisí na pořadí úseků), nejbližší dvojice pod
  rozestupem napřed, po každé změně znovu (`guard` = počet uzlů). **Sloučení** (`mergeHubs`):
  jediný spojovací úsek, ne v `fixed` (stezka, vylepšení), živý v obou uzlech a bez něj nejvýš
  5 živých konců (kříž a Y) → konce do středu mezi uzly (na cm), spojka zmizí (`relinkApples`), zůstane
  křižovatka s menším id (znamení, vznik), druhá zanikne; `fitNode` pak dá kříž nebo hvězdu.
  **Přitažení napojení** (`pullJoin` / `pullInto`, paths.md – Napojení blízko křižovatky, Martin 3. 11. 2026) – i když mají oba uzly pevné rameno: uzel se 3 rameny, kde spojka a další rameno jsou
  kusy jedné cesty (stejný `grade`, `cart`, `unbridged`, `fixed`; nejrovnější pokračování), a cíl
  s nejvýš 4 rameny (napřed starší křižovatka) → osa napojené cesty bez posledních `bendM`
  (`axisHead`) a rovně do středu cíle; ne `isFixed`, ne kotva, ne přes `blocked` / `footprint` víc
  než dřív; `delete lined`, místa na stromy daleko od osy zmizí. Pak `net.chain` (`refreshJunctions`:
  `mergeRoadChains`) spojí kusy cesty. **Při napojení** `junctionSnap(roads, road, at, widthM)` –
  `joinTarget` (`roads-form.ts` – napojení cesty ke stavbě; dřív i díry v úklidu): bod blíž než `junctionSpacingM` od konce úseku s 3–4 rameny → střed uzlu, úsek se
  nerozdělí. Testy `junctions-snap.test.ts` (Vlkov 1131 + 1619, po kouscích = vcelku). **Odsunutí**
  (`moveHub`) jinak: oba uzly po spojnici o půl chybějícího rozestupu + 2 cm (po
  zaokrouhlení na cm nad rozestupem, podruhé nic); konce úseků i `junction.x/z` se posunou, ohnuté
  konce `fitNode` ohne znovu. Kotva `net.anchor` (`refreshJunctions`: do `ROAD_ANCHORS.entranceM` od vchodu
  – `nearEntrance` v `road-condition.ts`) se nehýbe; dvě kotvy zůstanou. Starší vsi se srovnají
  v prvním měsíci (Vlkov 114701: J563/J564 → kříž, J569/J570 6 → 12,1 m, J574/J578 11,7 → 12,1 m;
  dopočet 40 dní = 13 + 27). Testy `junctions-spacing.test.ts`.
  **Scéna (Úloha 12):** `lib/scene/junction-shape.ts` (čisté, bez Babylonu; test
  `junction-shape.test.ts`). `junctionShape(j, roads)` – ramena jen s cestou, vchody z
  `junctionEntranceM`, obrys proti směru hodin: u každého ramene dva rohy ve vchodu (± půl šířky
  nejširší cesty kolmo na rameno) a mezi sousedními rameny vnitřní roh na ose mezery, kde se
  protnou okraje pásů (nejvýš u vchodů, ± 12 % nepravidelnost podle polohy; od mezery 180° střed).
  Obrys (výběr) má mezi rameny oblouk tečný k okrajům pásů (`CORNER_ROUND` × půl šířky, tečné
  body nejvýš ve vchodech; mezera od 180° oblouk kolem středu). Obtisk plácku (oprava 24. 10. 2026 – Martin: „ty ostrý křižovatky už jsou upravený?“, „Předtím ty křižovatky byly tedy
  lepší“; šedý štěrk plácku `roads-wagon-gravel-hub` a obrys s tvrdým okrajem zmizely):
  `junctionCuts` – pásy cest končí v řezu `entranceM + JUNCTION_CUT_EXTRA_M` (1,5 m) od středu
  (`roadBands(roads, cuts)` vrací i `arms` – kus osy od řezu do středu, druh pásu, sílu),
  `junctionPatchGrid(arms, cuts, 'worn' | 'earth')` → `junction-patch.ts`: krytí = průřez pásu
  navazující cesty podle vzdálenosti k osám ramen, ramena slitá hladkým minimem (oblouk ve
  vnitřních rozích), v řezu přesně průřez pásu; obtisky `roads-junction-worn/earth` (barva
  a povrch jako cesty, bez štěrku). Koleje (`gravel`, `ruts`) přes plácek jen mezi rameny téhož
  druhu kolejí, která svírají aspoň 120° (`throughCurve`), jinak dojdou ke středu a vytratí se.
  Krátký úsek celý v dosahu řezu je celý rameno (`openM` – vytrácí se k volnému konci); úsek
  mezi dvěma křižovatkami s překrytými řezy se dělí v půli překryvu (`overlapSplit`, koleje po
  celé délce – Vlkov 1387, 2. 11. 2026). Maska
  polí (`roadTrack`) se neřeže – pásy do středu a kruh o průměrném poloměru obrysu
  (`junctionRibbons`, plácek upravené vrstvy i u vozové cesty). Znamení: `junctionLandmarkPieces` → modely `junction-stone-1…2`,
  `junction-post-1…2` (`tools/blender/roads.py`, atlas jako hať, 0 A.D. textury, vlastní tvary)
  v instancích `RoadWorks.update(…, junctions)`; strom je dál `roadTrees` (stejně jako dřív).
  Kámen a kůl se jako překážky dál počítají jádrem (`obstacleChangesAt` – balvan a keř), scéna je
  nekreslí z `obstacles`. Klíč `junctionsKey` je v klíčích `path-renderer`, `field-renderer`
  i `RoadWorks`. Výběr: `{ kind: 'junction', id }` – `nearestJunction` do `JUNCTION_PICK_M` (3 m)
  od středu, přebíjí cestu; obrys výběru `selection-highlight.ts` (obrys + 0,35 m); údaje panelu
  `junction-view.ts` (`VillageView.junctions`: tvar, počet cest, znamení, stáří), panel
  `JunctionBody` (`selection/roads.tsx` – ikony `krizovatka-kriz` / `krizovatka-y` z
  `tools/blender/icons.py`, počet cest, znamení, stáří; názvy jen v popiscích). Náhled
  `/dev/panels?panel=krizovatka`, ukázka čtyř křižovatek (i vozová hvězda) `/dev/landscape` (tlačítko Křižovatky,
  `dev-junctions.ts`).

- **Vylepšení pevné cesty a chůze podle stupně** ([roads.md](../design/roads.md) – fáze 2):
  terén pěšin má příznaky `PATH_WETLAND` (mokřina – suchá rovina do 3 buněk od vody) a `PATH_WATER`;
  úsek nese `Road.ground` (mokřina od–do a brody na ose – `roadGroundOf` při vzniku, starší při
  roční kontrole; `splitRoad` je dělí). `road-upgrades.ts`: `roadUpgradeOptions` (nabídka, cena
  `roadUpgradeCost` – `ROAD_UPGRADES` v `rules*.ts`, důvod česky), `startRoadUpgrade` → stavba
  `kind: 'road'` s `roadIds` a `roadGrade` (dřevo `planWoodFrom` k polovině úseku),
  `finishRoadUpgrade` v `finishConstructions`; úsek ve stavbě nezaroste (`roadsInWork`). Use-case
  `upgradeRoad`, server action `upgradeRoad` (`{ roadId, upgrade }`), práce `{ kind: 'road' }`
  (labor-report, postavy `roadWork` (u čela úseku, kde se pracuje) a `wagonWork` (vozová cesta ve stavbě: kopáči, nosiči s koši, dusání u čela `LaborTarget.wagon`; `villager-plan-sites.ts`), pěšina k polovině úseku). **Chůze** jen ve `walking.ts`:
  `walkGraph(lines, { roads, ground })` – pěšiny dne, pevné cesty podle `ROAD_WALK`
  (`roadPieceCost` – stupeň: vyšlapaná i vyježděná 1,5×, upravená 1,7× i přes mokřinu (hať) a brod
  bez zdržení (lávka), jen `Road.unbridged` jako vyšlapaná: mokřina 0,5×, brod + 30 m; stromy u cesty přidají – Stromy u cesty zrychlí
  chůzi níž), `groundWalkLength` (rovně: mokřina 0,5×, pole
  podle `WalkGround.fields`, vstup do vody + 30 m), `walkingDistances(graph, origins, targets,
ground)`; půda `walkGroundOf(landscape)` je pevné okno kolem místa vsi, pole do ní přidá
  `withFieldWalk` (vzdálenosti dílů, sadu, paliva a luk; kácení staveb po pevných cestách bez
  polí). `refreshWalkDistances` počítá
  `FieldPart.walkDistanceM`, `OrchardSquare.walkDistanceM` (`squareWalkDistance`) a
  `Dwelling.forestWalkM` (palivo) a `Dwelling.waterWalkM` – od 6. 12. 2026 po síti cest k lesnímu
  místu a místu pro vodu (Chůze po síti – Vzdálenosti práce; dřív k nejbližšímu břehu vzdušnou
  čarou – `waterWalkDistance(ground, walk, from)` zůstává pro jiné měření); kácení staveb přes `walk` v plánu
  dřeva (od 6. 12. 2026 `villageNetWalk` po síti cest od lesního místa – Kácení a odhady chůze po
  síti níž; u kurzoru `placementWalk` – `roadWalk` po pevných cestách s `PlacementVillage.walkRoads`). Bez krajiny (kalibrace) se nic z toho nepočítá. Web:
  `VillageView.roads` (`VillageRoad` – panel), `SceneRoad.ground` a `upgrade` (průběh pro fáze),
  výběr `{ kind: 'road' }` (`nearestRoad`, `ROAD_PICK_M`), panel `RoadBody` (ikony `cesta`,
  `cesta-upravena`, `hat`). **Upravená cesta je jen širší vyšlapaná** (Martin, 19. 10. 2026:
  „upravená cesta ať je prostě jenom širší – ta odvodňovací strouha vypadá divně, zrušíme ji“):
  tytéž obtisky, pás `ROAD_WIDTH_M.improved` 3 m místo 1,9 m (`IMPROVED_WORN_LAYER` /
  `IMPROVED_EARTH_LAYER`), žádná strouha ani kameny (zrušené i s `road-stone.glb`). Scéna:
  `road-works-layout.ts` (čisté funkce – pásy `roadBands` – rozestavěná úprava širší od začátku
  úseku –, kmeny hatě na šířku upravené cesty – `LOG_SCALE`, lávky, vytyčení po okrajích širší
  cesty – `STAKING_OFFSET_M`), `road-works.ts` (`RoadWorks` – modely `public/models/roads/`
  z `tools/blender/roads.py` v instancích, `roadRibbonMeshes` i pro `/dev/buildings` – ukázka
  **Cesty** s posuvníkem stavby); `/dev/landscape` tlačítko **Cesta: …** přepíná stupně
  a rozestavěné fáze (i cesta k nejbližšímu brodu).

  **Úloha 10 (plán cest v2) – hať a lávka jsou součást úpravy** (Martin, 24. 10. 2026): stupeň
  `causeway` zanikl (`RoadGrade` = `trodden | improved | wagon`), `Road.unbridged?: true` = upravená
  cesta přes mokřinu nebo brod bez hatě a lávky (`roadBridged` v `types-roads.ts`). Nabídka je
  jedna, „Upravit cestu“ (`RoadUpgrade` = `'improved'`): `roadUpgradeCost(road)` = úprava (vyšlapaná)
  plus `roadBridgeCost` (hať a lávka, kde úsek vede mokřinou či brodem a nemá je); rozpad pro
  popisek je `RoadUpgradeOption.parts` (`roadBridgeParts`, `chainParts`); `unbridged` úsek
  nabídne jen hať a lávku, `finishRoadUpgrade` smaže `unbridged`. Rychlost v mokřině: `roadWalkSpeed`
  a `cartRoadSpeed` mají poslední parametr `unbridged`; příznak nese `WalkRoad`, cesty v síti
  (`PathVillage.roads`), `CartRoad`, `WagonTimeRoad`, kopírují ho `splitRoad`/úklid/zarůstání
  a spojení úseků vyžaduje shodu. Druh `causeway` zůstává jen jako pohled (`roadKind`: upravená
  s mokřinou či brodem a bez `unbridged`). Převod starých vsí `withBridgedRoads`
  (`road-upgrades.ts`, volá `updateVillage`): `causeway` → `improved` (úseky, stavby i úseky
  stezky), upravená přes mokřinu bez hatě → `unbridged`; jednou a idempotentně
  (`VillageRoads.bridgesSeeded`, nové vsi ho mají od začátku). Scéna: hať a lávka podle
  `ground` a `!unbridged` (`causewayShare` v `road-works-layout.ts`), rozestavěná podle průběhu.
  Vozová cesta: `roadBridged` platí i pro `wagon` (pěší lávkou bez +30 m na brodu, vůz brodem),
  lávka je 15 čd na brod v ceně úseku (`fordArcsOf` v `wagon-road.ts`; dřevo na ni se nevyhrazuje).

- **Vozová síť a vyjeté cesty** ([wagons.md](../design/wagons.md) – fáze 2; Martin, 19. 10.
  2026: „ve svahu, kde lidé zvládnou chodit rovně, vůz bude muset vyjezdit serpentiny“; čísla
  `CART_ROUTES` a `CART_ROADS` – návrh Clauda): `paths/cart.ts` (deterministická vrstva jako
  pěšiny) – `cartGrid` na mřížce terénu pěšin (výšky `PathTerrain.heights`, les `PATH_FOREST`,
  překážky `cartObstacleMask` v `terrain.ts`; voda jen brodem, les jen po pevné cestě, pole
  v lese vymýcené, křoviny, sad, hřbitov, ohrada, les vsi a okrsek svatyně ne, pole stálou cenou (`cartPartSpeed` – `CART_SPEED.field` v každém stadiu, zarostlý díl ne; vůz úrodu nepošlape – paths.md, Stálé trasy; `flushCartTrips` v `cart-jobs.ts` – jediné místo, kam `work()` zapisuje jízdy dne – deník `CartTripLog`: svoz, voda, uhlí, ruda, klády, osivo, kámen z lomu; provoz cest), domy
  a pozemky s půl šířkou vozu; každá pevná cesta sjízdná – pás buněk do 0,75 buňky od bodů osy
  (`ROAD_BAND_CELLS`) a úhlopříčka z buňky cesty na buňku cesty i přes roh lesa či
  okraje domu (`CartGrid.road`), jinak by šikmá cesta lesem a ohyb u domu nebyly sjízdné (Vlkov 23. 10. 2026; návrh Clauda); stavba přes cestu ji přehradí i vozu (roads.md – Co platí dál); rychlost podle povrchu a druhu cesty –
  `CART_SPEED`, `cartPartSpeed`, `cartRoadSpeed`: vyšlapaná 1,3, vyježděná 1,6, upravená a hať
  1,8, strniště i připravený díl 0,8, zoraný 0,6, mokřina 0,55 – i na cestě kromě hatě, podle
  `Road.ground` jako chůze, `cartVillageOf`; návrh Clauda) a `cartRoutes` – Dijkstra po stavech
  buňka × 16 směrů (osy, úhlopříčky, skoky 2 : 1), sklon ve směru jízdy nad 10 % nejede, stoupání
  zdražuje se čtvercem (serpentiny samy), dvoukolák zatočí o 2 směry, čtyřkolák o 1 (širší
  oblouk); jedno hledání od depa (`cartDepots` – kolem ohrad se spřežením `teamPens`) ke všem
  cílům. `axisCartCheck` – sjízdnost osy (zemská stezka, `trailRoutes` beze změny). Ze stavu vsi
  `villageCartRoutes` (rozhraní pro svoz fáze 1 – `CartAccess`). Jízdy svozu sčítá
  `addRoadCartTrips` do `VillageRoads.labor.cart`; roční kontrola `annualCartNetwork` → provoz
  vozů, `Road.cartTraffic`, příznak `Road.cart` (`markCartRoads` – 2 roky nad 0,25 jízdy denně,
  5 let pod polovinou pryč); **vůz přebije vyšlapanou** (Martin, 19. 10. 2026: „pokud nějakou
  cestu vyjezdí vůz, bude to vyježděná cesta. Pokud vůz takhle vyjezdí vyšlapanou cestu, tak to
  vozová cesta přebije.“) – úklid s `cartCandidates` třídí body tras po trasách
  (`CartPoint`): po cestě, kterou vozy mají, provoz patří jí; po vyšlapané (do 5 m, stejným směrem)
  ji převezmou (`takeOverRoads` – kus od 15 m dostane `cart`, úsek se rozdělí); souběžně vedle
  (5–12 m) od 25 m nová cesta po ose vozu (souběžnou vyšlapanou pak vyřízne `mergeParallelRoads`),
  kratší převezme; jinde nová – provoz se neztratí, souběžná nevznikne. Kus s provozem vozů
  nezaroste, vozová a pěší se nespojují. Pro hráče je vyšlapaná s `cart` druh **vyježděná cesta**
  (`RoadKind`, `roadKind`, `ROAD_KIND_ORDER` v `road-chains.ts`; upravená a hať zůstanou),
  ikona `icons/build/cesta-vyjezdena.png` (`icons.py`). Scéna: `roadBands` → `cart` (širší pás) a `ruts` (dvě
  koleje ±0,65 m, `CART_RUT_LAYER` bez vlnění), `roadsKey` nese `:v`. Ves bez vozů beze změny.
  `/dev/landscape` tlačítko **Vozy ve svahu** (`dev-cart.ts`).

- **Cesta pro hráče** ([roads.md](../design/roads.md) – Cesta pro hráče; Martin 19. 10. 2026:
  „tohle by rozhodně neměly být dvě cesty, ale měly by se spojit do jedné“): řetěz úseků mezi
  rozcestími (uzel ≥ 3 konců) a volnými konci bez ohledu na druh cesty – `roadChain` /
  `roadChains` / `roadChainIds` (`paths/road-chains.ts`, začíná koncem s menším id úseku, okruh
  nejmenším id). Data zůstávají po úsecích. Vylepšení (`roadUpgradeOptions`, `startRoadUpgrade`)
  i jabloně (`roadApplesOption`, `startRoadApples`, `chainAppleSpots`) berou `roadId` kteréhokoli
  úseku a pracují s celou cestou – stavba `roadIds` v pořadí cesty, průběh po úsecích
  `roadUpgradeProgress`, čelo `roadWorkFront` / `roadApplesWorkRoad` (labor-report). Web:
  `VillageRoad` = cesta (`segments`, převládající druh `roadKind`, délka po druzích `kinds` –
  vyšlapaná, vyježděná, upravená, hať; `ROAD_KIND_NAMES`), výběr `{ kind: 'road', id }` s id
  prvního úseku (`pickVillageTarget`), zvýraznění celé cesty, `SceneRoad.upgrade.fromEnd`;
  přechod pásů různé šířky se zúží (`RibbonLine.narrowStart` / `narrowEnd`, `NARROW_M`).

- **Průsek lesem** ([roads.md](../design/roads.md) – Průsek lesem, trade.md – Zemská stezka;
  Martin 19. 10. 2026: „Tam, kde zemská stezka prochází lesem, ať se les vykácí.“): upravená
  cesta a stezka lesem (`PATH_WOODLAND`, les vsi) vykácí pruh `ROAD_SWATH.halfM` (3,5 m) od osy
  – v pásu cesty (`roadbedM` 1,5 m) i pařezy a kameny, po stranách pařezy (`road-swath.ts`:
  `swathTally`, `roadSwathTally`, `cutRoadSwath`). Cena v úseku stezky (`pieceOf`) a vylepšení
  (`roadUpgradeOptions(…, walk, landscape)`, `swathTrees`); kácí krok dne `roadSwathDay`
  s `swathRoadsInWork` (trail.ts), klády na hromadu, `Road.swath`. Pařezy průseků
  (`VillageRoads.swath`) nedorostou (`obstacleChangesAt`, `fellTrees`, `plantOnStump`,
  `isTreeStanding`), nový les vsi do pruhu nevstoupí (`keepSwathsClearOfWoods`). Posvátné duby
  a háje: trasa stezky se jim vyhne (`sacredMask` v `trailRoutes`), v pásu cesty úpravu
  nedovolí (`ROAD_SACRED`, `TRAIL_SACRED`). Starší vsi `withRoadSwaths` (bez klád, příznak
  `swathChecked`). `trailTerrain` je v `paths/terrain.ts`. Scéna: `SceneRoad.swath` →
  `swath-bands.ts` (plocha korun `setCleared(…, swaths)`, zarůstání `wildPlants`), dev ukázka
  Stezka lesem (`dev-forest-trail.ts`). Vozová cesta průsek nedostane. **Průsek je i průchodem
  vojska hustým lesem** (plán 2026-11-16-dense-forest – Rozhodnutí 2): mřížka pochodu dá pásu
  `ROAD_SWATH.halfM` kolem osy každé pevné cesty vsi a stezky krajiny (`landscapeTrailLines`
  v `trade/premium-route.ts` – i na mapě bez vsi) `MARCH_ROAD` × 1,5, hustým lesem průchodně;
  vodu, sráz a skálu ruší jen buňky osy (code/war.md – Pohyb vojska – Mřížka). **Pokračování
  a kus ke kraji** (plán 2026-11-16-dense-forest – Rozhodnutí 13; village-trade.md – Pokračování
  na sousední mapě): průsek dostanou i osy pokračování stezek sousedních vsí na mapě
  (`MarchGridOptions.trailContinuations` – i na mapě bez vsi) a kus od konce osy hotové stezky
  vsi k bodu okraje jejího výstupu (`edgePieces` v `march-grid.ts` – konec do `TRAIL_END_BAND_M`
  od bodu okraje v každé ose; stezka končí 20–30 m před krajem a hustý les v pásu u kraje by ji
  jinak zavřel). Jen mřížka pochodu – pokračování nemá stavbu, kácení, klády ani pařezy a síť cest
  vsi ho nezná. **Pokračování ve scéně a na
  minimapě** (Martin 16. 11. 2026: mapa rodu nebo vazala se kreslí celá jako vlastní, u nepřítele
  a neutrála je mlha války): `mapTrailContinuations` (application/neighbour-trails.ts) dá osy,
  `sceneTrailContinuations` (`lib/trail-view.ts`) z nich složí `SceneVillage.trailContinuations` –
  `SceneRoad` s id −1, −2 …, stupeň `improved`, `swath`. Vlastní ves je dostane z `viewOf`
  (`village.ts` → `VillageViewContext.trailContinuations`), cizí mapa tažení a výjezdu z
  `ForeignMap.trailContinuations` (`foreignMapOf` v `foreign-map.ts`; známá mapa je nemá –
  nese jen znalost rodu) přes `withTrailContinuations`, i na mapě bez staveb. Co z os cizí mapa
  dostane, rozhoduje use-case `foreignMapTrails` (application/neighbour-trails.ts – porty
  `AlarmOwnerPort.ownerOf`, `HouseRepository.activeOf`, `VassalageRepository.edgesNear`,
  `KnowledgeRepository.of`; web jen skládá adaptéry): mapa vsi rodu hráče nebo vazala (i vazala
  vazala, `treeBelow` do `VASSALAGE.noticeDepth`) má osy celé a `friendly`; jinde (nepřítel,
  neutrál, NPC, mapa bez vsi) jen části v dohledu stopy toho, co o mapě ví rod a muži hráče teď
  (`axesInSight` – znalost rodu a `ExpeditionView.seen` výjezdu či `WarSceneView.known` tažení,
  dohled jako mlha prohlížeče, vzorky po 5 m; návrh Clauda podle D62 – server cizí stavby mimo
  dohled neposílá). S novou stopou je scéna dočte (`useForeignTrails` – `?map=<x>,<y>&trails`,
  po 8 bodech stopy); scéna cizí mapy se přestaví jen při změně obsahu os (`axesKey`). Kreslí je
  `path-renderer.ts` (`roadsWithContinuations` v `swath-bands.ts`) jako hotovou cestu a minimapa
  (`drawMinimapVillage`) čarou – minimapa kreslí jen dostavěné zemské stezky vsi (`trails`) a
  jejich pokračování, ostatní cesty vsi ne (Martin si je nežádal). **Nad mlhou:** `ForeignMap.friendly`
  (`foreignMapTrails` – ves na mapě patří rodu hráče nebo jeho vazalovi) →
  `LandscapeScene.setFriendlyMap` → `litCells` (`fog-of-war.ts`) vynechá pásy pokračování ze
  závoje (`ArmyRenderer.setLitBands`; `fogAt` pak vrací `lit`); mapa nepřítele a neutrála zůstává
  pod mlhou jako ostatní krajina; `swathBands` z nich dělá pás pro plochu korun a zarůstání.
  Stromy a keře vrstvy překážek v pásu skrývá `landscape-scene.ts` (`swathObstacleIds`, id jdou do
  `hiddenIds` jako pokácené stromy vsi, bez pařezů). Pokračování nejde vybrat klikem ani
  zvýraznit (`village-picking.ts`, `selection-highlight.ts` čtou jen `roads`); stromy se kácí jen
  podél poslaných částí os. Průchodnost se mlhou nemění – server počítá pochod s celou osou.

- **Cesta přes pole** ([roads.md](../design/roads.md) – Cesta přes pole; Martin 19. 10. 2026:
  „Ano má. … pokud oráč narazí na cestu, tak spřežení otočí. Nebude pak moci vzniknout takový
  růžek…“): pás pevné cesty (šířky `ROAD_LAND.widthM` = obtisk, i `ROAD_WIDTH_M` ve scéně)
  a plácky rozcestí se neorou; kus pole oddělený cestami pod `cornerMinM2` (80 m²) nebo bez místa
  širšího než `stripMinM` (3 m) zůstane loukou. `roadLand` (`paths/road-land.ts`, buňky 0,5 m
  v mřížce pole, `fieldFrame`) → `PartRoadLand`; krok dne `roadFieldsDay` (`road-fields.ts`, jen
  s krajinou – i kalibrace `--land real`) při změně otisku `roadLandKey` (cesty + čtverce polí,
  `VillageState.roadLandKey`) zavolá `giveWayToRoads` (`land-taken.ts`, `resizeParts` –
  zmenšení i vrácení plochy s plánem, sečí a založením; pod 20 % políčka díl vypadne, kronika
  `land-taken` s `by: 'road'`). Díl nese `roadM2` (už odečtené z `areaM2`) a `roadCut` (řádky
  bitů buněk); scéna `SceneFieldPart.roadCut` → `roadCutMask` (`road-cut-mask.ts`) v krytí pole,
  dev ukázka Cesta (`withRoadCuts`). **Brázdy končí na cestě** (oxen.md): jádro – výkon orby
  s průměrnou délkou kusu pásu mezi cestami (`bandFurrowM` v `plough-trip.ts`, `roadCapsules` /
  `roadFreeRuns` v `road-land.ts`, i plán osevu `plannedFurrowEfficiency(…, state, landscape)`);
  scéna – `roadPieces` (`plough-roads.ts`): pruh dne po kusech mezi cestami (`PloughField.rowRuns`,
  `fillLo` / `fillHi` – brázda řady po celé šířce až k cestě), oddělený kousek (`roadCut`) se
  neorá, v `dayStints` i `ploughFront`; `/dev/landscape` **Orba přes cestu** (`demoRoadPlough`).

- **Jabloně podél pevné cesty** ([roads.md](../design/roads.md) – fáze 3): `VillageRoads.apples`
  (`RoadApple` – místo, úsek, `distanceM` vzdušnou čarou, `plantedDay` null = čeká na výsadbu,
  `constructionId`). `road-apples.ts`: `roadAppleSpots` (po 10 m střídavě – `roadTreeSpots`
  s rozestupy `ROAD_APPLES`, mimo stavby (pole ano – jabloň mu vezme 20 m², `treeTakenLand`),
  les, vodu, osy cest, překážky, stromy u cest a jiné jabloně; **mezery** (D8, Martin 14. 11. 2026) doplní `gapFillSpots` – řada
  vysázená v jiném rastru jinak blokuje každé místo rastru, i když mezi jabloněmi místo je), `roadApplesOption` (počet, práce, důvod česky), `startRoadApples` → stavba
  `kind: 'road-apples'` s `roadIds`; práce jen v oknech výsadby (`roadApplesNeed`, kroky
  `workRoadApples` / `finishRoadApples` se neexportují). Úroda a práce jako sad na strom
  (`roadAppleYieldKg`, `roadAppleHarvestWork`, `roadAppleCareWork`, `roadApplePlantingWork`
  v `orchard.ts`, `startWork` je přičte k sadům); stadium `roadAppleStage` (čeká, strom, souš
  10 let – pak zmizí v `updateRoads`), překážka `roadAppleObstacleKind` v `obstacleChangesAt`.
  Práce v rozdělení `{ kind: 'road' }` (`orchardAreas` – jabloně podle plochy na strom).
  Use-case `plantApplesAlongRoad`, server action `plantRoadApples` (`{ roadId }`). Web:
  `VillageRoad.apples` (panel – počet, plodící, výsadba, nabídka), `SceneVillage.roadApples`
  (`sceneRoadApples` – velikost a plody jako sad z `orchard-look.ts`), tlačítko „Vysadit jabloně“
  (ikona `jablone`), jabloně ve scéně přes `path-trees.ts` (`roadAppleInstance`, meshe
  `pathside-apple-*` s materiálem `prepareAppleMaterial` ze sadu, kůly `createTreeStakeMesh`),
  vytyčení `appleStaking` v `RoadWorks`, postavy `roadApples` ve `villager-plan.ts`;
  `/dev/landscape` tlačítko **Jabloně: …** (s **Cesta**) přepíná stadia.

- **Vozová cesta** ([roads.md](../design/roads.md) – Vozová cesta; Martin 20. 10. 2026: „tato
  cesta spojí dva body, které spojuje stará cesta pro pěší, ale co nejvíc přímo tak, aby vůz
  projel“; čísla `WAGON_ROAD` v `rules*.ts`, rešerše `research/2026-10-20-earthworks.md`): stupeň
  `wagon` (`RoadGrade`, `RoadKind`, vůz `CART_SPEED.road.wagon` 2,2, pěšky 1,7, v mokřině jako hať,
  brod zůstává; pás `ROAD_LAND.widthM.wagon` 3,5 m). **Postupně** (Martin 24. 10. 2026):
  `wagonChainStatus` vrací `WAGON_FIRST` („Napřed uprav cestu.“), dokud v řetězu některý úsek splňuje
  `roadNeedsUpgrade` (`road-upgrades.ts`, táž podmínka jako `chainTargets`) – platí v panelu, plánu
  i `startWagonRoad`; plán účtuje lávku jen u brodů, které stará osa neměla (`newFordArcs`, `WAGON_ROAD.oldFordMatchM`; brody z `Road.ground.fords`) a `WAGON_ROAD.pavingPerM` je doplatek
  0,15 čd/m; `profileHeights` počítá na mm a mez kroku zaokrouhluje dolů (sklon ≤ 6 % na každém kroku); `abandonBypassed` bere za obejitý i zbytek
  souběžný s dostavěnou částí, pokud je souběžných aspoň `WAGON_ROAD.bypassShare` (80 %) délky. **Trasa po staré ose** (Úloha 11a; Martin 22. 10. 2026, #6: „vznikne ze staré pěší cesty a vede po ní“): osa = řetěz úseků cesty hráče
  (`chainAxis` v `wagon-road.ts`, od konce blíž vsi), bez vyhledávání a bez vyhlazení. Mřížka
  `paths/wagon-route.ts` (deterministická vrstva): `wagonRoadGrid` – zákazy jako vozová síť, ohrada
  a hřbitov uvnitř plotu (`fencedCells`, ulička 3 m průjezdná – natočená ohrada jen buňky celé
  uvnitř) a po stavbách pruh u plotu jako u chodců (`fenceBand` → `blocked`, `nearFence` – v hledání
  `findWagonRoute` krok × `FENCE_CLEARANCE.nearCost`; `fences` – obrysy plotů v okně; paths.md –
  Odstup od plotu i u vozové cesty), pevná cesta pásem `roadBandCells` z `cart.ts` (díl pole ani samotný strom či keř na ní
  ji nezavřou), `barred` = zákazy bez okrajů staveb, mez úprav terénu `limit` u staveb a vody;
  `wagonAxisBlocked` – body osy po 2 m mimo 9 m u konců: `barred` (plot, voda mimo brod, svah nad `CLIMB_SLOPE`,
  balvan) nebo stavba blíž než půl šířky vozu (`inBuilding` přesně v bodě, ne po buňkách) →
  `WAGON_BLOCKED`, s `fences` (výchozí) i osa blíž plotu než `axisM` (`wagonAxisFenceAt` – vzorky po
  0,5 m, `fenceClearance`, mimo `gateM` od konců; tětivy, narovnání v `rangeAlong`, vyhlazení
  v `wagonProfile` totéž, narovnání navíc nově nevjede do pruhu `nearM`); `planAlong` vrátí osu
  u plotu jako `WAGON_BLOCKED` s místem selhání → objížďka (`detourPlan`) po mřížce s pruhem; posvátný strom přesně kácením (`wagonClearing` → `WAGON_SACRED`);
  `wagonProfile(grid, osa, asIs = true)` – profil po ose jak je, nevyjde-li sklon 6 % ani s úvozem
  a náspem 3 m → `WAGON_STEEP` „Cesta je pro vůz moc prudká.“ **Narovnání** (Úloha 11b):
  `straightenStretches` v `wagon-road.ts` (`WAGON_STRAIGHTEN` – 1,3× / 3 m / 120 m) na osu po 6 m
  najde kličkující kusy, zkusí nejvýš 8 tětiv, vlásenky napřed, pak od nejvíc ušetřené délky (`wagonAxisBlocked` +
  `wagonProfile` bez vyhlazení, cena = zemní práce + zpevnění) a přijme tětivu, je-li levnější než
  stará osa nebo stará nejde; **vlásenku** (`WAGON_HAIRPIN` – kus do 60 m víc než 2× delší než
  tětiva, tětiva ne prudší než 6 %, `isHairpin`) narovná i na rovině a bez ohledu na cenu (kus do
  120 m); `planAlong` po průjezdu odmítne osu s vlásenkou (`wagonHairpinAt` – index uprostřed
  nejostřejší ve `wagonAxisPoints`, důvod `WAGON_HAIRPIN_REASON`) a objížďka (`detourPlan`) ji
  zkusí obejít; nevyjde-li tětiva ani objížďka, `planWagonRoad` zkusí `planAlong(…, allowHairpin)` po staré ose
  (paths.md – Vozová cesta bez vlásenky); plán nese `bypassed` a `footbridgeTrees`, `startWagonRoad` je uloží
  (`RoadEarthwork.bypassed`, `Construction.wood`) a `wagonRoadsDay` po `absorbParallelRoads`
  označí obejité zbytky `Road.abandoned` (`abandonBypassed`). **Serpentiny** (Úloha B, roads.md –
  Postupná úprava a serpentiny): `planAlong` vrací i místo selhání (index ve `wagonAxisPoints` –
  profil `wagonProfileFailure`/`profileFailure`, posvátný strom `WagonClearing.sacredArc`);
  `detourPlan` kolem něj zkusí okna `WAGON_DETOUR.windowsM` (±60/120/200 m po ose, do stran stejně)
  – `detourStretch`: `findWagonRoute` (A\*, mez `WAGON_DETOUR.maxLabels`) → `straightenWagonRoute`
  → `wagonProfile` s vyhlazením (nevyjde-li s konci v terénu, narovnaná trasa) – vloží kus do osy
  a spočítá celý plán nad mřížkou nové osy; nejlevnější hotový (práce, délka, pořadí oken), jinak
  pokračuje od prvního okna, které posune selhání za objížďku (nejvýš `maxDetours`). Obejitý kus
  jde do `bypassed`. Selže-li profil do 10 m od posvátného stromu (`wagonNearSacred`), důvod je
  `WAGON_SACRED`. Plán bez selhání se nemění (stejná mřížka i osa jako dřív).
  Lávky u brodů chtějí dřevo (`planWoodFrom`/`takeWood`); `earthworkReachedM` počítá kácení před
  zemními pracemi. Ostatní: `wagonProfile` (víc stupňů vyhlazení osy pro hledanou trasu,
  `profileHeights` – DP po mm jen v pásu výšek dosažitelných od začátku i ke konci, dva řádky cen
  a rodiče Int16 ≈ 12 kB na bod osy, sklon ≤ 6 %, úvoz a násep ≤ 3 m), `wagonEarthworks` (objemy na
  rastru 1 m, `balanceEarth` – hlína z úvozu do náspu), `roadsCartMinutes` / `profileCartMinutes`.
  **Plán** `wagon-road.ts`: `planWagonRoad(WagonPlanInput)` – stejně na serveru
  (`wagonPlanInputOf`) i v prohlížeči (`LandscapeScene.previewWagonRoad`), krajina s přesností
  prohlížeče (`browserPrecision` – bit po bitu stejně), důvody česky (`WAGON_*`), kácení `wagonClearing` (průsek, pláň a zemní práce); `wagonChainStatus`
  (zemní práce k cestě – `chainEarthwork`, oba konce profilu v uzlech řetězu). **Stavba**
  `startWagonRoad` → `VillageRoads.earthworks` (`RoadEarthwork` – profil, úseky ≈ 60 m od vsi ven
  `pieces`, `constructionId`) a stavba `road` s `Construction.earthwork`; krok `wagonRoadsDay`
  (po `trailsDay`) dá dostavěné úseky hned jako pevnou cestu (`addWagonRoad` v `paths/roads-trails.ts`),
  `finishWagonRoad`; stará cesta pod hotovým úsekem (táž osa) zmizí hned (`absorbParallelRoads`)
  – souběžná nevznikne; vozová cesta
  nezarůstá, souběhem se neřeže, konce se nenapojují samy. Práce
  `{ kind: 'wagon' }` (`wagonWorkTarget`). **Výšky jako herní data** (landscape.md – Úpravy
  terénu): `paths/earthworks.ts` – `terrainEditsOf` / `terrainEditsFrom` (mezipaměť),
  `editedHeight`, `groundHeightAt`, `withTerrainEdits`; síť pěšin a vozová síť (`villageTerrain`
  v `network-grid.ts`, `cartGrid`) berou hotové úseky (`earthworkBuiltM`), scéna průběh
  (`earthworkReachedM`, `SceneEarthwork.shownM`). Use-case `buildWagonRoad`, server action
  `buildWagonRoad({ villageId, roadId })`. Web: `VillageRoad.wagon` (`wagonView`), panel – tlačítko
  „Upravit pro vozy“ (`road-wagon`, ikona `cesta-vozova`, `WagonTooltip`), náhled trasy
  `useWagonPreview` → `LandscapeScene.previewWagonRoad` (plán i vytyčení – `setWagonPreview`), průběh `selection-wagon-progress`. Scéna: `terrain-edits.ts`
  (`editSurfaceHeights`, `recomputeNormals` jako Babylon), `TerrainMesh.setTerrainEdits`,
  `applyTerrainEdits` v `landscape-scene.ts` před obnovou vsi, `terrainChanged` (pole po blocích –
  `#t` v klíči bloku, pěšiny, cesty), pás `roadBands` `wagon` + `gravel` (`WAGON_*_LAYER`), svahy
  `earthworkSlopeGrid` (`roads-slopes`, krytí podle strmosti úpravy napříč osou `SLOPE_GRADE` proti původnímu terénu, takže úvoz 0,8 m a násep 1 m jsou plně vidět i na bočním svahu 50 % a dorovnání o pár cm nic; ke koncům hotové osy, na které nenavazuje jiná zemní práce (`SLOPE_JOIN_M`), a krajům řezu se vytrácí `SLOPE_FADE_M`; plácek křižovatky vozových cest má i štěrk (`roads-wagon-gravel-hub`), kde je blíž jiná osa (sousední zemní práce, vnitřek oblouku), kreslí jen ta – `SLOPE_OVERLAP_M`, bez tmavých šmouh a rovných hran po řezech; zarůstají pomalu podle `SLOPE_LOOK` – za 15 let řídká tráva, nikdy plná; lem hrany úvozu a paty náspu `earthworkEdges` – jen vně strmého svahu, kde potká původní terén, `roads-edge-cut` světlý, `roads-edge-fill` tmavý; sníh na svazích tenčí `SNOW_SLOPE`; kameny na svazích zatím ne – později s modelem; nosiči kmenů u hatě a kůly u lávky ve scéně zatím ne – scéna nemá data o hati), vytyčení
  `wagonStakingLines`. Ukázka `/dev/landscape` **Vozová cesta** (`dev-wagon-road.ts` – svahy, které vozová cesta po
  staré ose srovná; hotové úseky nahradí starou cestu).

- **Stromy u cesty zrychlí chůzi** ([roads.md](../design/roads.md); Martin 20. 10. 2026:
  „…přidat třeba 0.03? A pokud to budou jabloně, přidalo by se 0.05.“; čísla `ROAD_TREE_SPEED`):
  přírůstek k rychlosti cesty pro chodce i vůz (+0,03 stromy, +0,05 jabloně) × olemovaný podíl
  délky po desetinách – `Road.lined` (`RoadLining`, `paths/road-lining.ts`: `roadLining` –
  místa `Road.spots` se stromem ve stadiu `tree`, živé jabloně úseku, jabloně mají přednost;
  `lineRoads` v `refreshWalkDistances` 1. dne v měsíci, chybějící hned – rozdělený či spojený úsek
  ho smaže; klíč `liningKey` v `pathNetworkKey`). Rychlost `roadTreeSpeed`
  (walk-speed.ts) bere `roadWalkSpeed` / `roadPieceCost` (walking.ts), `cartRoadSpeed` (cart.ts)
  a buňky sítě pěšin (`roadTreeSpeedMask` → `roadCellCost`) – mimo mokřinu a brod; dosah seče
  `fastestWalkShare`. Do sítě (`pathVillageOf`) a scény (`SceneRoad.lined`) jde jen nenulové –
  ves bez stromů beze změny. Panel cesty: `VillageRoad.treeSpeed` (ikona `walk`, „+0,03“).

- **Měření cest** (nový systém cest, Úloha 0): `packages/game/scripts/road-report.ts <kopie vsi.json> --years N` –
  vstup je JSON `{ state, landscapeSeed, layerVersions, name? }` (sloupce `village.state`,
  `settlement.landscape_seed`, `settlement.layer_versions`; kopie jen ve scratchpadu, necommitovat), ves
  načte `updateVillage` (stejné převody jako hra, repozitář `scripts/lib/memory-villages.ts`) a
  dopočte N let. Řádek: čas krajiny, načtení a dopočtu, velikost stavu, cesty po druzích (počet, km),
  křižovatky (body se ≥ 3 konci úseků) a pahýly (úsek < 30 m s volným koncem). Další úlohy přidávají
  řádky. Výchozí čísla Vlkova (23. 10. 2026, stav `lastDay` z DB, 1 MB stavu): dopočet 1 rok
  20,6 s, 10 let 157 s, 40 let 214 s (ves cestou zřejmě vymře, proto 40 let není 4× déle);
  načtení 0,32 s; cesty 27 (3,89 km: upravené 17 / 3,22 km, vyšlapané 8 / 0,24 km, vozové 2 /
  0,43 km), po 10 letech 29 (3,94 km), po 40 letech 18 (3,71 km); křižovatky 13 / 14 / 8; pahýly
  0 / 0 / 1. Po Úloze 1 (24. 10. 2026): dopočet 1 rok 19,9 s, stav 1 079 kB, z toho trasy 144
  (17,0 kB).

- **Závěrečné ověření na Vlkově** (nový systém cest, Úloha 15, 24. 10. 2026; kopie `diag-vlkov2`, den
  114 037; základ = commit `439338f8` před Úlohou 1 ve vedlejším worktree, měřeno současně na
  zatíženém stroji, základ je před koňmi, vojvodovou rodinou a žněmi, takže rozdíl času není jen
  z cest). `road-report.ts` navíc píše `trasy přes neprůchodné` (uložené trasy, jejichž vnitřek
  jde přes `villageBlockedAt` – stavby, ohrady) a `roadsMonth` (počet a čas měsíčních kontrol přes
  `ROADS_MONTH_TIMING` v `paths/roads.ts`, hodiny jen v měření). Po 10 letech: cesty 29 (mez 38),
  křižovatky 14 (18), pahýly 1 (0), konce mimo kotvu 1 (0), nová id 68 (100), vchody bez cesty 0,
  trasy přes neprůchodné 0, dopočet 186,8 / 201,9 s proti základu 160,5 / 174,2 s (+16 %, mez
  +5 %), `roadsMonth` Ø 48 ms (mez 5 ms). Po 40 letech: cesty 30, křižovatky 14, konce mimo kotvu 3
  (vše upravené), dopočet 261,2 s proti 241,7 s (+19,5 s, mez +1 s), `roadsMonth` Ø 37 ms, stav
  1 009 kB (základ 1 051). Pahýl a konec mimo kotvu je 25m zbytek upravené cesty 547, kterou
  zarůstání uřízlo od okraje mapy: úklid pahýlů upravené cesty záměrně nechával (zarůstají podle
  druhu), v základu byl pahýl také. Integrační test převodu: `application/__tests__/update-village-roads.test.ts`.

- **Trasy ve stavu vsi – do 6. 12. 2026** (od Úlohy 13 plánu cest ke stavbám se trasy domácností
  neukládají – Chůze po síti – Bez tras domácností níž; nový systém cest, Úloha 1; [paths.md – Kdy se trasy počítají a co se
  ukládá](../design/paths.md#kdy-se-trasy-počítají-a-co-se-ukládá)): `VillageState.routes`
  (`VillageRoutes { day, key, list }`, typy v `types-routes.ts`) – trasy posledního kola sítě pěšin,
  StoredRoute { from, to, purpose, trips, start, steps, visit? }: odkud `d:<id obydlí>`, kam klíč
  cíle skupiny (`TripGroup.to` – `field:<id>`, `water`, `wood`, `cemetery:<id>`, `pen:<id>`,
  `oak:<id>`, `pasture`, `d:<id>` u sousedů…), účel `RoutePurpose` (`TripGroup.purpose`), cest za
  den v setinách (trasy pod `MIN_TRIP` se neukládají). Síť s `keepRoutes` (`PathNetworkInput`)
  zapíše v posledním kole `routeAllSteps` buňky každé trasy (domácnost × skupina) od brány k cíli –
  u pochůzky obráceně od místa k bráně a dál po pěšině souseda (`addErrand`) – do
  `PathNetwork.routes` (`NetworkRoute`); hledání ani provoz se tím nemění (provoz po buňkách
  z tras je týž bit po bitu). Kódování `paths/routes.ts`: encodeRoute (buňka světa = index okna
  - `originX / cellM`, mřížka je vůči krajině pevná; kroky po 8 směrech, 3 bity, dva kroky na znak
    base64, lichý konec `=`), routeCells, routePoints (středy buněk), routeLine
    (`simplifyPathLine` + `smoothPathLine`), storedRoutes. Ukládá je `refreshWalkDistances` při
    přepočtu chůze (`key` = `walkLayoutKey`, síť serveru vždy s
    `keepRoutes`); stará ves bez tras nebo s jiným otiskem je dostane při načtení – withRoutes
    v `updateVillage` po dopočtu (síť dne `lastDay`, bez posunu dne, jednou a idempotentně). Testy
    `routes.test.ts`, use-case ve `villages.test.ts`. **Trasy a z nich vyšlapané čáry se aktualizují
    jen při změně rozložení** (`walkLayoutKey`), ne měsíčně se vyšlapaností: `walkLayoutKey`
    vyšlapanost neobsahuje, takže slévání tras a síla pěšin v chůzi (`walkDistanceM`) se mění jen
    tehdy – deterministické (závisí jen na dnech změny), ne chyba (M2 recenze 3b). withRoutes
    při načtení staví síť s uloženou (nesečtenou) vyšlapaností, `refreshWalkDistances` se sečtenou –
    jiný vstup, týž determinismus (M3).
- **Cesta ke stavbě** (building-paths.md – Pravidlo 1; Martin 5. 12. 2026: „když se postaví nová
  stavba, vyšlape se už během stavby k této nové stavbě cesta“, „ano, od nejbližší cesty“;
  `paths/site-roads.ts`). `siteRoadsDay` volá `afterWorkDay` těsně **před**
  `finishConstructions`, takže cestu má i stavba hotová za jediný den. Stavba se vchodem
  (`SITE_ROAD_KINDS` – obydlí, `rebuild`, hřbitov, ohrada, humno, modla, svatyně a od Úlohy 15
  `STRUCTURE_ROAD_KINDS` – kostel, molo, lom a most, bod **Kostel, molo, lom a most** níž) s prvním dnem
  práce (`done > 0`) se zkusí **jednou** (`Construction.siteRoadDone`): vchod staveniště ve
  `villageEntrances` podle `siteKeyOf` (`site:<id stavby>`, `dwelling:<id>` u přestavby na místě,
  jinak klíč stavby); přestavba na novém pozemku (`plot` a `position`) bere bránu budoucího domu
  (`builtDwellingBuilding`, `gateOf`). Vede-li do `ROAD_ANCHORS.entranceM` od vchodu živá cesta,
  nic. Jinak `siteRoadAxis` – Dijkstra z průchodných buněk do `ENTRANCE_REACH_M` od vchodu (žádná –
  nejbližší průchodná, `passableNear`) po 8-okolí s cenou kroku jako hledání tras
  (`stepCostBetween` z `network-search.ts`, ceny `grid.base` – skutečný čas chůze bez zvyku
  a vyšlapanosti; úhlopříčně jen kolem průchodných rohů; remíza předchůdce i cíle – nižší index)
  k první buňce masky živých cest (`roadMask`, bez opuštěných). Mřížka `villageWalkGrid`
  (`paths/village.ts` – `villageNetworkInput` + `villageGrid` bez vyšlapanosti) jen, když je co
  hledat. Z osy (vchod + středy buněk) vznikne `formRoad` bez napojení začátku, konec do
  `ATTACH_M` (rozdělí cestu sítě), nejméně `ROAD_ACCESS.minM`, bez provozu; nová cesta dostane
  `Road.siteId`, pak `refreshJunctions` (`roads.ts` – `updateJunctions` s kotvami u vchodů
  z `villageEntrances`, plochou vsi a ohybem ramene; volá ji i měsíční kontrola cest). Ves bez cesty (Otázka 2 plánu): cíl jsou buňky u vchodů stojících staveb a osa končí
  ve vchodu nejbližší z nich (bez napojení); první stavba vsi cestu nemá. Tuto první cestu drží
  **obě stavby** (návrh Clauda): nese i klíč sousední stavby `Road.from` (`heldRoadIds` – `pinned`
  ji drží, dokud stojí `to` nebo `from`), takže se zánikem nové stavby (stržení, rozpad, zrušení)
  sousední o cestu nepřijde; `splitRoad` dá `from` kusu s koncem osy (u sousední stavby), `to`
  zůstane kusu se začátkem. Nedosažitelný vchod (za
  vodou bez brodu) – žádná cesta a žádný další pokus. Kronika `road-formed` se nepíše. **Dokončení** (`finishConstructions`): `finishSiteRoad` – cesta dostane klíč
  stavby (`builtSiteKey`: nové obydlí `dwelling:<id nového obydlí>`, jinak jako `siteKeyOf`)
  a `siteId` zmizí; přestavba na novém pozemku (`moved`) vezme klíč dřívějším cestám ke starému
  domu (`to` i `from`) – zarůstají jako cesta ke stržené stavbě. **Zrušení** (`dropSite` v
  `cancel-construction.ts`): `releaseSiteRoad` s postupem `done / cost` – `siteId` zmizí a všechny
  kusy mají stav plný × postup, nejméně `SITE_ROAD.minShare` (0,2 – Otázka 3 plánu: stavba
  v pětině → stopa zaroste za rok). Cesty s různým `siteId` / `to` / `from` `mergeRoadChains`
  (`chainPair`) nespojí. Nová ves (`emptyRoads`) má příznaky převodů olemování a průseku (`liningPlanned`,
  `swathChecked`) – jinak by je načtení provedlo, až ves dostane první cestu, a dopočet
  s načítáním by se lišil od dopočtu vcelku. Ve scéně je cesta se `siteId` slabá stopa, která
  s postupem stavby tmavne (`SceneRoad.fade` – bod Scéna výš). Testy `site-roads.test.ts`,
  `site-roads-village.test.ts` (křižovatka, jeden pokus, hotová za den, zrušení, první cesta vsi
  drží obě stavby, přestavba na novém pozemku, vcelku i po kouscích).

- **Objížďka stavby přes cestu** (building-paths.md – Rozhodnutí Martina, 5. 12. 2026 podle
  doporučení: „objížďka stavby přes cestu se vyšlape během stavby“; plán building-paths – Otázka 4
  a Úloha 16; `detourAround` v `paths/site-roads.ts`). `siteRoadsDay` ji zkusí u každé stavby
  s prvním dnem práce **před** cestou ke stavbě (jednou – týž příznak `siteRoadDone`). Plocha stavby
  je táž jako v náhledu u kurzoru: `constructionPlanned` (`planned-blocked.ts` – obydlí i dílna,
  přestavba na novém pozemku, modla, svatyně, humno, ohrada a hřbitov s čtverci hotovými nebo
  ohrazovanými touto stavbou; přestavba na místě, kostel, molo, lom a most plochu nemají – null) →
  `plannedBlockedAt`. Kus živé cesty pod plochou se opustí hned (`abandonBlockedStretches` s plochou
  jen této stavby, konce cesty hráče pro kroniku jako v měsíční kontrole), ne až 1. dne v měsíci.
  Konce přerušení `breakEnds` = konce opuštěných kusů pod plochou (běh ≥ `BLOCK_MIN_RUN_M`), ve
  kterých končí živá cesta – najde i kus, který opustila měsíční kontrola ještě před prvním dnem
  práce (staveniště stojí na cestě od umístění). Konce se spojí po řadě: od druhého (a dalšího)
  konce `siteRoadAxis` po mřížce chodců s plochou stavby neprůchodnou (`withBlocked` – středy buněk)
  k buňkám už spojených konců (`entranceMask`; osa končí přesně v konci – uzel sítě na cm) nebo
  k ose objížďky (`roadMask`, napojení `ATTACH_M`). Z osy `formRoad` vyšlapaná cesta se `siteId`
  stavby – stopa tmavne s postupem stavby, s dokončením dostane klíč stavby (`finishSiteRoad`)
  a drží ji stojící stavba; se zrušením zarůstá jako stopa (`releaseSiteRoad`), se zánikem stavby
  jako cesta ke stržené stavbě – přerušený kus pod ní se neobnoví. Méně než dva konce (cesta
  v ploše končí) nebo nedosažitelný konec – cesta zůstane přerušená. Změněná síť (`SiteDetour.changed`)
  – ves pro pěšiny a mřížka cesty ke stavbě se spočtou znovu a křižovatky `refreshJunctions`. Příklad
  (test `stavba přes cestu – objížďka…`): polozemnice s pozemkem 15 × 15 m přes rovnou cestu –
  opuštěný kus 21 m (pod plochou s plotem 18 m, zbytek řez kousek od plochy), objížďka 40 m podél plotu
  na bližší straně, souvislá od prvního dne práce; cesta od brány na druhé straně se napojí do
  konce přerušení (křižovatka). Testy `site-roads-village.test.ts` (objížďka, kus opuštěný měsíční
  kontrolou, cesta končící v ploše).

- **Kostel, molo, lom a most** (building-paths.md – Kostel, molo, lom a most; Martin 5. 12. 2026
  podle doporučení: „cestu dostanou i kostel, molo a lom, most se napojí bližším koncem, milíř
  a obilné jámy ne“; plán building-paths – Úloha 15). Vchody `villageStructurePoints`
  (`building-entrances.ts`) jdou do `PathVillage.structures` (`pathVillageOf`; ves bez nich údaj
  nemá) a z nich do `villageEntrances` (za posvátné stavby, před místa): kostel `church:<id>` metr
  před průčelím (`churchEntrance` v `entrances.ts` – `churchDoor` z `buildings/church-geometry.ts`,
  západní stěna nejzápadnější části; scéna bere týž vchod – `churchDoorWorld`), molo `pier:<id>`
  metr za pevným koncem na břehu od vody (`pierEntrance`), lom `quarry:<id výchozu>` metr za okrajem
  plochy lomu nejblíž dvorci (`quarryEntrance` – čtverec `STONE.quarryArea.sizeM`, návrh Clauda:
  lom je od 14. 11. 2026 plocha u skal, bloky se z výchozu nosí na plochu), most `bridge:<id>`
  koncem bližším dvorci (`bridgeEntrance`; remíza první konec). Dvorec `villageManor`, bez něj
  první obydlí či staveniště (`STRUCTURE_ENTRANCE_M` = 1 m). Rozestavěné: kostel ze staveniště, dokud
  nemá střechu (`Construction.church`), molo s `builtDay` null, lom ze stavby (`quarryOutcrop`),
  most ze stavby (`Construction.bridge`) – kostel, molo i most mají id stavby. Stojí
  (`standingBuildingKeys`): kostely, hotová mola (i opuštěná), lomy a mosty bez `goneDay` – spadlý
  či stržený most cestu nedrží a zarůstá. Kostel je hotový po střeše – `finishConstructions` volá
  `finishSiteRoad` s `church:<id>` hned po `finishChurchRoof` (staveniště běží dál na výzdobě);
  molo, lom a most klíč dostanou s dokončením stavby (`builtSiteKey`). **Převod** `structure-roads`
  (`withStructureRoads`, jen při načtení, na konci `VILLAGE_MIGRATIONS`): živá cesta (ne stopa
  stavby) s koncem do `ROAD_ANCHORS.entranceM` od vchodu stojící stavby těchto druhů, ke které ještě
  žádná cesta s jejím klíčem nevede, dostane klíč do volného pole – začátek osy `to`, konec `from`
  (cesta od obydlí k molu tak drží i molo, když obydlí zanikne); stavby těchto druhů s prací
  dostanou `siteRoadDone` – převod cestu nedostaví (Pravidlo 5), bez práce ji dostanou prvním dnem
  práce. Idempotence bez příznaku (stavba s klíčovanou cestou se nepřevádí, stavba s prací má po
  každém dni `siteRoadDone`). Testy `building-entrances.test.ts` (vchody, klíče stojících staveb),
  `site-roads-village.test.ts` (cesta ke kostelu, molu, lomu a mostu, spadlý most),
  `site-roads-migration.test.ts` (`withStructureRoads`).

- **Převod na cesty ke stavbám** (building-paths.md – Pravidlo 5; Martin 5. 12. 2026: „ok“;
  `withBuildingPaths` v `paths/site-roads.ts`, převod `building-paths` jen při načtení – na konci
  `VILLAGE_MIGRATIONS`): na kopii smaže `roads.wear`, `lostRuns` a `tidyKey` (křižovatky se příští
  měsíc srovnají); `settledDay` zůstane, chybí-li – den vyšlapanosti (`wear.day`), bez ní
  `lastDay + 1` (jako `from` v `settleVillageRoads` – interval sčtu se nezmění). Živá cesta (ne
  opuštěná, bez `siteId`) bez klíče dostane `to`, začíná-li do `ROAD_ANCHORS.entranceM` od vchodu
  hotové stavby (`villageEntrances(…).filter((e) => e.built)`; víc vchodů – nejbližší, shoda – menší
  klíč), a `from`, končí-li u vchodu jiné hotové stavby (návrh Clauda: `splitRoad` nechá `to` kusu se
  začátkem a `from` kusu s koncem osy – klíč tak zůstane kusu u stavby; cesta mezi dvěma stavbami
  drží, dokud stojí aspoň jedna). Drží ji tak stavba, i když se branka později posune (`heldRoadIds`
  – `pinned`). Stavby z `SITE_ROAD_KINDS` s prvním dnem práce (`done > 0`) dostanou `siteRoadDone` –
  cestu jim převod nedostaví; stavba bez práce ji dostane prvním dnem práce. Ves bez cest a ves už
  převedená (`settledDay` bez `wear`) – týž objekt. Cesty, které nevedou k žádné stavbě, pak
  zarůstají podle druhu (`settleVillageRoads`). Testy `site-roads-migration.test.ts` (klíče u vchodů,
  idempotence i přes celý seznam převodů, slepá cesta za 5 let pryč, rozestavěná stavba bez cesty).

- **Stav cest a zarůstání podle druhů** (plán cest v2, Úloha 7; paths.md – Zarůstání, Stavba přes
  cestu; Martin 23. 10. 2026: „Cesta, po které se nechodí, postupně zaroste a zmizí. Platí to pro
  každou cestu, i upravenou a vozovou, jen pro ty pomaleji.“). `Road.condition` – stav kusů osy ≈ 25 m
  (`roadPieces`: střed, `c`; jen kusy pod plným stavem, chybí = plný), plný stav
  `roadFullCondition` = `ROAD_DECAY[druh].keep × years × 365,25` (vyšlapaná 5 let, upravená i hať 15,
  vozová 30; čísla v `rules-roads.ts`). **Stav drží stavby, ne provoz** (building-paths.md –
  Pravidlo 3, Martin 5. 12. 2026: „ano“ – „Cesta zůstává, dokud stojí stavba, ke které vede.“):
  `settleVillageRoads` (`paths/village.ts`) sečte od posledního sčtu `VillageRoads.settledDay`
  (chybí – starší ves – den vyšlapanosti `wear.day`) návštěvy staveb (`accrueVisits`) a stav cest
  `settleRoadCondition(roads, constructions, trails, held, from, to)` (`road-condition.ts`): držená
  cesta (`heldRoadIds` v `held-roads.ts` – kontext `standingBuildingKeys`, id stavebních prací,
  vchody hotových staveb z `villageEntrances(pathVillageOf(…))`, `fixedRoadIds`) je plná (i když
  předtím zarůstala), ostatní kus po kusu `c = max(0, c − keep × dny)` – vyšlapaná zmizí za 5,
  upravená za 15, vozová za 30 let. Držení se posuzuje v den sčtu za celý interval (stavba spadlá
  uprostřed měsíce zarůstá od jeho začátku). Volá se 1. dne v měsíci (`roadsMonth`) a před
  převážením a přepočtem tras (`refreshWalkDistances`), takže dopočet po kouscích = najednou (test
  `held-village.test.ts`).
  Provoz tras ani jízdy vozů stav nedrží (roční provoz `Road.traffic` z provozního pole tras –
  traffic-field.ts, políčka `ROAD_TRAFFIC.cellM` – stav nemění). **Opuštěný úsek** se nedrží nikdy – bledne podle druhu. Kus pod hotovou stavbou: `capUnderBuilding` z `abandonBlockedStretches` (každý měsíc
  pro všechny opuštěné; kus osy s během ≥ `BLOCK_MIN_RUN_M` v neprůchodné ploše; u stavby přes
  cestu už prvním dnem práce – `detourAround`, bod **Objížďka stavby přes cestu** výš) – stav nejvýš
  `keep × ROAD_TRAFFIC.underBuildingDays` (330), zmizí do roka. **Náhled zásahu u kurzoru**
  (paths.md – Stavba přes cestu, Náhled u kurzoru; D96 – Martin 18. 11. 2026): `underBuilding`
  v `roads-overgrow.ts` (vzorky po 1 m a běhy pod `BLOCK_MIN_RUN_M` pryč) sdílí pravidlo
  `abandonBlockedStretches` i `stretchesUnderBuilding` (kusy živých cest pod stavbou, bez
  opuštěných a cest ve vylepšení – `frozen`); plochu jedné plánované stavby dává `plannedBlockedAt`
  (`planned-blocked.ts` – `PlannedBuilding`: obydlí s pozemkem i volné a dílna jako hotová stavba
  i staveniště, modla, svatyně, humno, ohrada, hřbitov) přes `gridBlockedAt` (`paths/village.ts`,
  táž mřížka jako `villageBlockedAt` v okně na mřížce krajiny); mřížka se staví líně až pro první
  bod osy v okně stavby (cesty daleko od kurzoru terén nepočítají – první terén krajiny 128 ×
  128 ≈ 160 ms, další pohyb kurzoru pod 1 ms i se 40 cestami po 600 m). Prohlížeč:
  `roadsUnderPlanned` v `apps/web/lib/scene/placement-hints.ts` (cesty `SceneVillage.roads`,
  vylepšení = `SceneRoad.upgrade`, minulý výsledek pro stejný vstup), `PlacementController`
  kreslí kusy žlutým pásem (`ROAD_HINT_WIDTH_M`) a k varování u kurzoru připojí
  `ROAD_CUT_WARNING` (`road-cut.ts` – „Cesta povede kolem stavby“), e2e háček `roadHints`; ohrada
  a hřbitov totéž ve `FieldPainter` (`PlacementMode.blocks`). Nemění se zemská stezka a cesta ve
  vylepšení (`fixedRoadIds`); starší cesta bez `Road.to` je připnutá, končí-li do
  `ROAD_ANCHORS.entranceM` od vchodu hotové stavby. **Zánik v `roadsMonth`**
  (1. dne v měsíci, po `settleVillageRoads` – `cutRoads`): `cutDeadRoads`
  (`roads-overgrow.ts`) – kus na nule pryč, celá cesta pryč, jinak `reshapeRoad` rozřízne úsek
  (první živý zbytek si nechá id, místa na stromy a jabloně jdou k nejbližšímu živému, `cutEnds`;
  klíč stavby `to` a stopa `siteId` přejdou na živý zbytek se začátkem osy, `from` na živý zbytek
  s koncem – zbytek odříznutý od stavby je nemá, test `road-condition.test.ts`),
  kronika `road-overgrown` (s konci cesty hráče zjištěnými napřed – `noteOf` z `roadsMonth`,
  `overgrownRoadNote` v `road-chronicle.ts`; `part`, když se úsek rozřízl nebo cesta má úsek, který
  nezanikl celý – D67), pak `mergeRoadChains`; `abandonBlockedStretches` – kus osy v
  neprůchodné ploše hotových staveb (`villageBlockedAt` v `village.ts`: mřížka sítě pěšin, buňky
  `Infinity` mimo brány; pozemek, ohrada, hřbitov, okrsek svatyně, dům) se vyřízne jako
  `Road.abandoned` (řez o vzorek od stavby, zbytek < `MIN_ROAD_M` se přidá), celá cesta pod stavbou
  zůstane jedním opuštěným úsekem; opuštěný kus si nese konce cesty hráče z řezu
  (`Road.formerEnds` – `noteOf`, D67), kronika pak „Část nepoužívané cesty mezi … zarostla.“ Drží jen práce na cestě (`Construction.roadIds` – vylepšení,
  stezka ve stavbě), **úsek hotové zemské stezky ne** (Vlkov 24. 10. 2026: upravená cesta 4, úsek
  stezky 2178, vedla přes dvorec 1985 a polozemnici 2008 postavené po ní – `fixedRoadIds` ji
  vyňalo navždy); `retrailPieces` pak vede stezku po živých zbytcích v jejím pořadí od vsi ven
  (`againstAxis`), opuštěné ze stezky vypadnou a zarostou. Stará ves se srovná sama první měsíc.
  Test `road-under-house.test.ts` (stezka pod dvorcem, vozová cesta pod polozemnicí). **Opuštěný úsek není v síti:** `roadChains`/`roadChain`,
  `nearestOnRoads` (napojení), `chainPair`, `mergeParallelRoads` ho přeskakují; jen bledne podle
  druhu a zmizí. `withRoadCondition` (`update-village.ts`, jednou, příznak
  `VillageRoads.conditionSeeded`, nová ves ho má z `emptyRoads`): kus s provozem loni nad `keep`
  plný, jinak plný × (1 − tiché roky / roky druhu), nejvýš `years − 1` tichých let – nic nezmizí
  hned. Starý `Road.quiet` a roční zarůstání zanikly (jabloně
  cestu nedrží, péče a sklizeň jsou trasy). Web: `SceneRoad.fade` (bledé kusy – krytí od poloviny
  stavu úměrně, `fadeOf` ve `village-view-roads.ts`) → `roadBands` je dá do `strength`;
  `SceneRoad.abandoned` – `nearestRoad` ho nevybere.
- **Převod starých vsí (paths.md – Převod starých vsí; Martin 23. 10. 2026: jednou a idempotentně):**
  `withRoadsV2(state)` v `paths/roads-v2.ts`, `updateVillage` ho volá po withRoutes – smažou se
  stará pole `LegacyRoadFields` (`dropLegacyRoadFields`: `candidates`, `endsChecked`,
  `parallelsChecked`) a nastaví se `v2` (nová ves ho má z `emptyRoads`). Převod `building-paths`
  (`withBuildingPaths`) dá starší vsi bez nich i příznaky `v2`, `rebuilt` (`ROAD_REBUILD.version`)
  a `repaired` – jednorázový úklid, přestavba a oprava sítě (do 5. 12. 2026) už neběží; jejich
  popis je v [history/village-roads-history.md](history/village-roads-history.md). Test
  `roads-v2.test.ts`, `site-roads-migration.test.ts`.
- **Úseky z jediného bodu (oprava 8. 12. 2026, building-paths.md – Doplnění):** starší vsi nesly
  stovky úseků s méně než dvěma body (Soutok 199 – id 207–405, vše v jednom bodě; Cestice 200 –
  id 1–269), pozůstatek dřívější úpravy sítě (nová id už takové nejsou). Délku nemají, ale
  `settleRoadCondition`, `cutDeadRoads` i `heldRoadIds` je přeskakují, takže by ve stavu zůstaly
  navždy (a ve výpisech vypadaly jako „stovky starých úseků, které nezarůstají“). Převod
  `point-roads` (`withoutPointRoads` v `roads-overgrow.ts`, konec `VILLAGE_MIGRATIONS`, načtení
  i dopočet) je smaže – ostatní cesty, křižovatky a `nextId` beze změny; ves bez nich vrací týž
  objekt. Žádná křižovatka ani jabloň na ně neodkazuje (ověřeno na Soutoku). Soutok po převodu:
  36 úseků místo 235, živé cesty beze změny. Test `site-roads-migration.test.ts` (`withoutPointRoads`;
  i upravená slepá cesta staré sítě zaroste za 15 let, cesty ke stavbám zůstanou).

## Stálé trasy – cena pole a remízy

Návrh `docs/design/paths.md` – Stálé trasy (25. 10. 2026), Úloha A1.

- **Cena pole bez stadia:** `FIELD_WALK.field` 0,875 (cena 1,14 – průměr osevního postupu, Martin 26. 10. 2026 „A“; dřív 0,6) a `CART_SPEED.field` 0,25 (cena 4)
  v `rules-roads.ts`. `partWalkSpeed` / `isCropPart` (`paths/walk-speed.ts`) i `cartPartSpeed`
  (`paths/cart.ts`) znají jen zarostlý díl (křoviny, mladý les – chůze jako louka × `OVERGROWN_COST`,
  vůz neprojede); jinak stálá cena a pěšina dne přes pole nezrychlí. Dvoukolák i čtyřkolák stejně
  (`CartRoutesInput.fourWheel` zmizel). `pathVillageOf` už nenese
  vzhled dílů (`look`, `work`, `before`, `partId`).
- **Trasa na pole jako celek:** cíl `field:<id>` jsou všechny buňky dílů (`network-targets.ts`) –
  s jednou cenou končí trasa na téže buňce v každém stadiu (stable-routes.test.ts).
- **Remízy vozu:** `cartRoutes` sčítá ceny kroků po kvantech 1/1024 m (`quantizedStep`,
  `STEP_QUANTUM` v `paths/network-search.ts` – součty ve Float64 přesné); při stejné ceně vyhraje
  předchůdce s nižším indexem stavu (buňka × směr), po posledním cíli se dobírají stavy se stejnou
  cenou a z koncových stavů cíle vyhraje nižší index (`PathHeap.peekKey`).
- **Remízy chodců** (A2a): `search` (Dijkstra z brány) v `network-search.ts` sčítá ceny kroků po
  `quantizedStep`, `trodden` bere sílu pěšiny po setinách; ze stejně drahých předchůdců vyhraje
  **vyšší** index (návrh Clauda – s nižším se v „jedna pěšina“ trasy sousedů nesejdou; každé pevné
  pravidlo dá přednost jednomu směru, slévání v zrcadleném rozložení není zaručené ani dřív).
- **Pošlapání zmizelo:** `FieldPart.trampledM2`,
  `CartRoute.sown`, `RoadCartTrips.sown/spare`; `flushCartTrips(state, log)` jen sečte provoz cest.
  Starší ves převede `withoutTrampledParts` (`cart-jobs.ts`, v `updateVillage`) jednou
  a idempotentně.
- **Mapa tras a klíč** (A2b, [paths.md – Stálé trasy, pravidlo 5](../design/paths.md#stálé-trasy-25-10-2026)):
  `refreshWalkDistances` (`paths/village.ts`) drží v `VillageState.walkLayoutKey` = `routes.key`
  otisk `walkKeyOf` = `routeMapKey | místa bez stavění | WALK_VERSION` (`routes-v17` – jeden otisk
  pro trasy i vzdálenosti, Chůze po síti – Vzdálenosti práce níž; v15 – oprava 6. 12. 2026: díly
  označené nedosažitelné se přeměří a místa se posoudí znovu; v16 – návštěvy staveb ze sítě, bez
  tras domácností – Bez tras domácností níž; v17 – oprava 7. 12. 2026: díl u vody a za okrajem
  okna se přeměří – Vzdálenosti práce níž). Převážení stálých tras níž platí do 6. 12. 2026 – od
  Úlohy 13 obsazenost a 1. den v měsíci přepočtou jen návštěvy staveb (`villageVisits`).
  - **Přepočet hned** (Otázka 9 plánu cest ke stavbám – Martin 6. 12. 2026: „ano, hned“; do 6. 12. 2026 přepočet 1. dne měsíce – Martin 8. 11. 2026 „a“): otisk `walkKeyOf` se počítá
    denně a jiný otisk přepočítá trasy i vzdálenosti chůze týž den (větev platných tras staré mapy
    a parametr `now` zmizely). Obsazenost dál jen převáží (mřížka převážení podle dnešního otisku –
    reweighedList(…, mapKey)), 1. dne měsíce převážení podle lidí, stád a stáří spojení. Scéna
    trasy jen čte (`SceneVillage.routes`).
  - **Denní kontrola mapy bez skládání klíče** (31. 10. 2026): `routeMapKey` vrací rovnou otisk
    (dvě FNV-1a jako `walkLayoutHash`, části klíče se míchají po řetězcích
    s oddělovači, celý JSON se neskládá). Zemní práce v klíči bez celého profilu – id, počet bodů
    a konce osy (`earthworksKey`; profil se určí se založením, nové zemní práce = nové id – u
    Vlkova byl profil 83 % klíče). Vlkov: klíč 303 kB → 64 kB, 2,8 → ≈ 0,7 ms za den.
    Počítadlo ve stavu zvyšované při postavení / zániku stavby (návrh na 31. 10.) zavedené není –
    změn mapy je přes 140 míst ve 45 souborech a zapomenuté místo by se neprojevilo (trasy by se
    tiše nepřepočítaly); otisk se den po dni shoduje se starým klíčem (`keycheck.mts` mimo repo –
    Vlkov 20 let a nová ves se správcem 15 let: každá změna starého klíče = změna otisku a naopak).
  - `routeMapKey` – obydlí a staveniště (poloha, natočení, druh, pozemek – bez obyvatel a stáří),
    díly polí (políčka, bez stadia), sady, vinice (jen ves s vinicí – proud ostatních beze změny),
    hřbitovy, posvátná místa, ohrady (políčka, hotová),
    les vsi, milíře, humna, pevné cesty
    (`roadsKey` – olemování je součást cesty, v klíči zvlášť není), zemní práce a překážky
    k poslednímu 1. 11. bez stromů u cest (`routeTreesDay`, `routeTreesKey`; síť i `pathVillageOf`
    berou pařezy a mladé stromy přes `routeObstacleChanges` k témuž dni). Paseka rozestavěného
    pole v lese je les, dokud pole nedohoří (Klučení a mapa tras níž). Opuštění cesty síť nezná
    (`pathVillageOf` ho nepředává), stav kusů a provoz také ne.
  - **Obilné jámy mimo otisk** (Martin 9. 11. 2026 – [paths.md – Obilné jámy a vzdálenosti
    chůze](../design/paths.md#obilné-jámy-a-vzdálenosti-chůze-9-11-2026)): síť je bere jako cíle
    (`pathVillageOf` → `grainPits`, `network-targets.ts` – `grain-pit:<id>`), ale vykopání ani
    zánik jámy přepočet nespustí – trasa k nové jámě vznikne s nejbližším přepočtem z jiného
    důvodu. Mřížka převážení (WEIGHT_GRIDS, klíč `routeMapKey`) jámy nenese (`cellsAround` jen
    čte průchodnost), proto klíč bez jam stačí. Trasa k zaniklé jámě dostane převážením 0 cest
    (skupina `grain-pit:<id>` chybí); práce u jámy bez trasy do vyšlapanosti nic nepřidá
    (`laborCells` cíl nenajde) – nic nepředpokládá, že k jámě trasa vede (scéna `grain-pit` nezná).
  - **Jeden otisk** (6. 12. 2026, návrh Clauda – plán cest ke stavbám, Úloha 11): dřívější otisk
    vzdáleností chůze bez pěšin (`VillageState.walkDistanceKey`, Martin 9. 11. 2026) zmizel –
    vzdálenosti se měří po síti cest (pěšiny do chůze nevstupují) a závisejí na témž co mapa tras
    a místa bez stavění; přepočet ho ze stavu smaže. **Zarostlý díl** (cena buňky mřížky
    `OVERGROWN_COST`) v otisku dál není (Martin 9. 11. 2026: „Ano, vynech je“): zarůstání ani
    vyčištění dílu vzdálenosti nepřepočítá, promítne se s další změnou otisku.
  - **Jen stavba nebo zánik** (Martin 31. 10. 2026 – [paths.md, pravidlo 5](../design/paths.md#stálé-trasy-25-10-2026)):
    stálé trasy se hledají nad `establishedVillage` (`network.ts`) – každé hotové obydlí jako
    obydlené (lidé vsi rozdělení na všechna), každá hotová ohrada se zvířaty, každá obilná jáma
    otevřená (`PathVillage.grainPits[].open`). Hned po hledání je `routesOf` převáží podle skutečné
    vsi (reweighedList) – trasa z prázdného obydlí, k prázdné ohradě či zavřené jámě má 0 cest.
    Cache sítě (villagePathNetwork) je klíčovaná toutéž vsí, obsazenost ji nezmění.
  - `routePlacesKey` – obydlené domácnosti, ohrady se zvířaty, otevřené jámy. V otisku mapy není:
    změna (`VillageRoutes.placesKey`) v `refreshWalkDistances` hned převáží stálé trasy
    (reweighRoutes, značka `WEIGHED` i s obsazeností), nic nehledá. Vzdálenosti
    chůze se měří od nejbližších dveří obydlí i prázdného a rozestavěného (`walkDoors`) –
    obsazenost je nemění.
  - **Olemování** (`paths/road-lining.ts`, Martin 31. 10. 2026 „Stromy jsou součást cesty“):
    `roadLining(road, apples)` z míst na stromy (`Road.spots`) a jabloní úseku (i čekajících
    a souší), bez dne. `lineRoads(state)` určí jen chybějící (nový či přestavěný úsek);
    vylepšení smaže olemování (`relineRoad` – `finishRoadUpgrade`, `upgradePieces` v `trail.ts`,
    dřív i úprava před vozovou cestou v přestavbě sítě), další přepočet chůze ho určí znovu.
    Převod `withPlannedLining` (v `updateVillage`) jednou – značka `VillageRoads.liningPlanned`.
  - Změna otisku = stálé trasy znovu (computeStableNetwork – síť bez práce dne, `stableVillage`)
    - vzdálenosti chůze po síti cest (od 6. 12. 2026 – Chůze po síti, Vzdálenosti práce). **Trasy k práci dne a na pastvu se nehledají**
      (Martin 31. 10. 2026 – `routes-v9`; dřívější `StoredRoute.daily` a
      `routes.workKey` zmizely, vsi uložené s nimi je zahodí přepočtem).
      Práce k cílům bez stálé trasy (kácení, seč, úprava cesty, opravy, humno, kovář…) do
      vyšlapanosti nic nepřidá (`laborCells` cíl nenajde).
  - 1. dne v měsíci beze změny otisku: reweighRoutes převáží stálé trasy (stableRouteWeights –
       skupiny bez hledání, váha domácnosti × `StoredRoute.scale` u dřeva; trasa bez skupiny 0
       cest). Opakované volání týž den (oprava a přestavba cest) převážení nepočítá znovu
       (`WEIGHED`, jen zrychlení). **Po trasách, ne po buňkách** (31. 10. 2026): váhy berou
       z mřížky jen průchodnost (brány domácností, buňky cílů), která se mění jen s mapou tras –
       reweighedList drží mřížku a terén okna posledního převážení po krajinách (WEIGHT_GRIDS,
       otisk `walkLayoutKey` + vrstva překážek) a stableRouteWeights(input, grid) ji jen
       použije; vyšlapanost po buňkách sčítala dál (do 5. 12. 2026) až sčet vyšlapanosti. Výsledek
       bit po bitu stejný (Vlkov 100 dní týž otisk; test „mřížka z dřívějšího dne“).
  - Váhy: pole má stálou část `BASE_TRIPS.field` bez ohledu na stadia (dřívější `fallow` a poloviční
    stáří zakládaného pole zmizely). Práci dne k cílům se stálou částí nese stálá trasa: do
    vyšlapanosti `wear.labor` (stav cest provoz nebere – building-paths.md, Pravidlo 3).
  - Převod: `withoutWalkStages` (v `updateVillage`) smaže `walkStages`; uložené trasy mají otisk
    starší verze → první den dopočtu je spočítá znovu i se vzdálenostmi chůze, podruhé otisk sedí.
  - Scéna: klíč tras sceneRoutesKey (otisk + počet a součet cest), aby klient dostal
    i převážení; známá vyšlapanost nese i `wearCellM` (převod 7,5 → 3,75 m týž
    den se pošle znovu).
  - Testy `routes.test.ts` – „trasy jen při změně mapy“ (i nastěhování / vystěhování a zapečetěná
    / otevřená jáma jen převáží), `road-tree-speed.test.ts` – olemování ve stavu vsi (zasazení
    jabloně ani uschnutí stromu přepočet nespustí, vylepšení a převod). Vlkov (kopie `vlkov.json`, rok po dnech
    od 7. 5. 816): stálé trasy se hledaly 11× → 7× (z toho 1× převod; 4× 1. dne v měsíci jiná síť
    cest, olemování nebo pařezy k 1. 11., 2× v půli měsíce jiné stavby či domácnosti), navíc 3× jen
    trasy k práci dne a na pastvu; 1× jen převážení. Stadia dílů žádný přepočet nevyvolala.
  - **Naměřeno 31. 10. 2026** (Vlkov, den 117895, 46 lidí, rok po dnech; skripty a logy mimo repo
    v `scratchpad/routes/`): stálé trasy 8× → 3× (před: 5× otevřená či zavřená obilná jáma, 1×
    nastěhování, 2× pařezy a stromy u cest; po: 1× převod `routes-v7`, 2× pařezy k 1. 11.), trasy
    k práci dne 10× → 10× (1. dne v měsíci), převážení 1× → 7× (6× obsazenost – jáma,
    nastěhování). Rok střídavě před / po při zátěži 13–24: 29,8–30,8 s → 26,3–26,8 s (−12 %);
    profil `refreshWalkDistances` 9,8 s → 7,8 s (computeStableNetwork 1,5 → 0,8 s,
    `walkingDistances` 3,3 → 1,7 s, z toho `groundWalkLength` 1,8 → 1,1 s; převážení 0,9 → 1,7 s).
    Vozy beze změny (`villageCartRoutes` 2,4 → 2,0 s, `villageCartCost` 4,0 → 3,5 s,
    `cartRoutesOn` 2,4 → 2,2 s, `cartGrid` 0,9 → 0,8 s – mřížka se staví 15–19× za rok, většinou
    kvůli kácení dne; klíč mřížky bere i `inhabited` obydlí).

## Odhad vzdáleností – simulace bez trasy vozu (31. 10. 2026)

Návrh [paths.md – Odhad vzdáleností](../design/paths.md#odhad-vzdáleností-31-10-2026) (Martin 31. 10. 2026: „simulace bude počítat jen s odhadem vzdáleností a přesné trasy zůstanou
prohlížeči – udělej to rovnou“).

- **Chůze** (`paths/walking.ts`): `groundWalkLength` = `straightWalkCost` (po půlbuňkách – mokřina,
  les `1 / PATH_FOREST_COST`, pole; pole v lese je vymýcené) a přes potok mimo brod (`WALK_DEEP` –
  `PATH_WATER` bez `PATH_FORD`) objížďka `fordDetour` – buňka brodu s nejmenším |a F| + |F b|
  (`WalkGround.fords` – brody celé mapy z `landscapeFordSpots`, u ručně vyrobené půdy
  `groundSpots(ground, PATH_FORD)`), druhý úsek začíná ve vodě (brodí se jednou). **Jen brodem**
  (14. 11. 2026, paths.md – Odhad vzdáleností): bez brodu na mapě Infinity (i `memoDetour`; vůz
  stejně – `CartGround.fords`), úseky objížďky jdou rovně jako dřív. `refreshWalkDistances` Infinity
  do stavu nezapíše (JSON by z něj udělal null): díl dostane `FieldPart.unreachable` (bez
  `walkDistanceM`) a `turnSelection` (`rotation.ts`) ho do práce nebere – zaroste jako každý
  příloh; čtverec sadu či vinice a `forestWalkM` / `waterWalkM` obydlí se smažou. Okno sítě
  (`villagePathBounds` – `crossingFords` v `network-keys.ts`): cíl na jiném břehu než všechna
  obydlí (`landscapeLandAreas(l, false)` – oblasti souše mezi vodou, brod dělí; `landAreaAt`)
  přidá brod s nejmenším součtem vzdáleností od středu obydlí a k cíli – okno k němu sáhne jako
  k vodě a pěšina vede přes brod. Území správce (`villageTerritory`) jen v oblasti středu vsi
  přes brody (`landscapeLandAreas(l, true)`). `WALK_VERSION` `routes-v13`. Paměť chůze (`memoWalkLength`) drží jen úsečky bez objížďky; úsečka
  přes potok má zápornou hodnotu a objížďka se skládá z úseček (`memoDetour`) – výsledek týž jako
  bez paměti. Graf pěšin a pevných cest (`walkGraph`) beze změny; **napojení jen v nejbližším
  bodě** (31. 10. 2026, `routes-v10`): `WalkGraph.chains` – uzly každé pěšiny a cesty v pořadí;
  `walkingDistances` seje Dijkstru jen z nejbližšího uzlu (vzdušnou čarou, `nearestNode`) každého
  řetězu ke každému obydlí a cíl bere z nejbližšího uzlu každého řetězu (ořez dolní mezí jako
  dřív) – jako `cartEstimates`. Vlkov: den s přepočtem chůze 2,3 → 1,8 s; vzdálenosti dílů
  medián +1,5 %, p90 +8 %, max +22 % (test „průchod všemi napojeními“ v `paths-walking.test.ts`).
- **Vůz** (`paths/cart-estimate.ts`): `villageCartEstimates(state, day, landscape, kind, targets,
from)` – výjezd z hotových ohrad se spřežením (`teamPens`) nebo z `from`; `CartEstimate`
  (`reached`, `cost` m po louce, `lengthM`, `end` – `reachM` před cílem na poslední úsečce).
  Půda vozu `cartGroundOf` po buňkách půdy chůze (`baseCost` – louka 1, mokřina `1 / CART_SPEED.wet`,
  les a neprůchodné Infinity, brod `CART_ROUTES.fordCost`, voda mimo brod `DEEP`; díly polí
  `1 / cartPartSpeed` – zarostlý Infinity, pole v lese vymýcené) – v paměti podle polí (jen
  zrychlení). Rovně `straightCartCost` po půlbuňkách, svah po kusech 4 kroků (`slopeCost` – do
  poloviny meze × (1 + gradeCost g² / max²), nad ní nejvýš serpentiny), potok `fordDetour`.
  Síť `cartRoadGraph` z `state.roads.roads` (`roadPieceCartCost` – `cartRoadSpeed`, mokřina na
  ose, brod `fordCost × widthM`; svah mimo vozovou cestu); výjezd a cíl se k ní připojí v nejbližším
  bodě každé cesty, Dijkstra (`PathHeap`). Nad `CART_ROUTES.maxCost` nedojede.
- **Kdo ho volá:** `villageCartDrives` (`cart-jobs.ts` – svoz, voda, uhlí, ruda, osivo; `nearest`
  už nic nemění), `networkCartAccess` (`carts.ts` – dosah svozu, `lengthM`), `tripCost`
  a `moveCost` (`plough-trip.ts` – spřežení k bloku a mezi bloky). `villageCartRoutes`
  a `villageCartCost` (mřížka vozu, `cart-memo.ts`) volá jen pohled na ves – `scenePloughLegs`,
  `cartRouteToday` (`apps/web/lib/village-view-crafts.ts`) – a roční síť vozů 1. 11.
  (`annualCartNetwork` – `cartRoutes`, jízdy roku do vyšlapanosti a příznak vozová).
- **Testy:** `walk-estimate.test.ts` – objížďka přes nejbližší brod (chůze i vůz), les, cesta
  zrychlí a lesem jen po ní, bez brodu vůz nedojede, simulace dne nestaví mřížku ani nehledá trasy
  vozu (obal `cartGrid` / `cartRoutesOn` / `cartCostOn` přes `vi.mock`), dopočet najednou = po
  dnech, odhad nezávisí na paměti půdy. `road-upgrades.test.ts` – objížďka mimo brod;
  `carpentry.test.ts` – díl na pasece za nevymýceným lesem vůz odhadem nedosáhne (pás pole 2
  mimo les).
- **Naměřeno 31. 10. 2026** (Vlkov, den 117895, 46 lidí, rok po dnech, střídavě, zátěž 6–14;
  skripty a logy mimo repo v `scratchpad/estimate/`): rok 25,8–26,2 s → 22,4–22,8 s (−13 %),
  `work` 5,9 → 1,9 s (`villageCartRoutes` 1,9 s a `villageCartCost` 3,4 s → `villageCartEstimates`
  1,2 s), `annualCartNetwork` 0,4–0,5 s (1. 11.), `walkingDistances` 1,6 → 2,1 s. Vlkov za 20 let:
  lidé 63 / 63, úroda +10,8 % (196,7 → 218,0 t), hladové dny 385 → 394, úmrtí hladem 0 / 0, dny
  orby 2 171 → 2 113, práce orby 7 170 → 7 804 čd. Nová ves zakladatelů (krajina 1, 15 let po
  10 dnech): bez správce beze změny, se správcem lidé 7/9/12 → 7/9/12, úroda 22,0 → 21,9 t,
  hladové kroky 99 → 104, cest 19 → 21.

## Trasy v paměti – vozy a chůze (výkon)

Plán `docs/superpowers/plans/2026-10-25-stable-routes.md`, Úloha B1. Jen zrychlení – výsledek je
bit po bitu týž jako bez paměti (Vlkov, rok vcelku: otisk stavu `75dad0432a58` před i po, i se
studeným startem každý den; `cart-memo.test.ts`).

- **Mřížka vozu** (`paths/cart-memo.ts`): `villageCartRoutes` staví `cartGrid` jen pro nový klíč
  `cartGridKey` – okno terénu (podle cílů), změny překážek dne (`obstacleChangesAt`) a z vsi
  přesně to, co mřížka čte: díly (políčko, poloha, velikost, natočení a ze stadia jen „zarostlý“
  – jinak stálá cena), les vsi, pevné cesty (osa, druh, stupeň, mokřina, olemování), sady,
  vinice (jen ves s vinicí), hřbitovy, ohrady, svatyně a modly, obydlí, milíře, humna, zemní práce. Stadia, lidé, práce dne
  ani den v klíči nejsou – táž mapa jiný den mřížku najde. „Zarostlý“ po dílech je v klíči zvlášť
  na konci (za `#`): mřížku, která se od mřížky v paměti liší jen jím (orba – díl po zoraném bloku
  přestane být zarostlý), `withPartStages` z ní odvodí – položí znovu jen vrstvu dílů (C3 níž).
  `routeMapKey` klíčem být nemůže (návrh Clauda): mřížka vozu bere pokácené stromy dne (ne
  k 1. 11.), zarostlé díly a olemování přesně (ne po desetinách) – s ním by výsledek nebyl týž.
- **Trasy po cílech:** `cartRoutesOn(grid, …)` – trasa k cíli nezávisí na ostatních cílech
  (hledání je do posledního cíle totéž, remízy podle indexu – A1), proto se známé cíle nehledají
  a neznámé dohledá jedno hledání. Hledání = vůz a místa výjezdu (ohrady se spřežením, nebo díl,
  odkud spřežení přejíždí – `plough-trip.ts`).
- **Meze paměti:** `WeakMap` podle krajiny, nejvýš 2 mřížky (nejdéle nepoužitá vypadne), na
  mřížku 64 hledání (nejstarší vypadne) po nejvýš 1 024 trasách (nad mez se hledání zapomene).
  K tomu mez buněk: součet `cells.length` pamatovaných tras na mřížku nejvýš
  `MAX_CELLS_PER_GRID` (200 tis.) – nad ni vypadnou nejstarší hledání (použité hledání se řadí na
  konec fronty), aby paměť při dlouhém dopočtu nerostla do stovek MB. `dist` / `parent` hledání se
  k mřížce nepamatují – všechna hledání sdílí jednu sadu polí (B2a níž).
  `forgetCartRoutes(landscape)` – studený start v testech.
- **Chůze** (`walkingDistances`, `paths/walking.ts`): horní mez napřed – rovně z obydlí ke každému
  cíli se spočítá první; uzel sítě, ke kterému je rovně aspoň tak daleko jako nejdelší z nich, do
  hledání nevstupuje (cestu k žádnému cíli nezkrátí). `cheapest` spočítá přesně napřed kandidáta
  s nejmenší dolní mezí a řadí jen kandidáty pod ním (dřív řadil všechny uzly sítě pro každý cíl);
  cesta přes síť se hledá rovnou s mezí „rovně z obydlí“. Vzdálenosti chůze se počítají jen se
  změnou otisku `walkLayoutKey` (mapa tras a místa – A2b).
- **Naměřeno** (Vlkov rok vcelku, `diag-b1/cpu.mts`, střídavě před / po při zátěži 3–10): stěna
  48,5–49,4 s → 38,4–40,6 s, CPU 54–55 s → 46–49 s. Zbývá: hledání tras vozu (`cartRoutesOn`)
  38 % – přejezdy spřežení mezi díly (každý z jiného dílu, v paměti se netrefí), voda vozem, dosah
  svozu; mřížka vozu z paměti v ≈ polovině volání (jinak nový díl nebo zarostlý díl). Přepočet
  chůze 31 % (`walkingDistances` 14 % – skoro celé `groundWalkLength`, síť pěšin 5 %). Další krok
  B2 (rychlejší `cartRoutes`).
- **Rychlejší hledání vozu** (B2a, `cartRoutesOn` v `paths/cart.ts`): stavy (buňka × směr) jen
  v typovaných polích, cíle po buňkách v řetězech indexů místo `Map`, pole `dist` / `parent` /
  ceny kroků jedna sada pro všechna hledání (roste podle největší mřížky – u Vlkova ≈ 45 MB)
  s razítkem běhu po buňkách místo nulování. Cena kroku z buňky bez zatočení se spočítá jednou za
  hledání pro všech 16 směrů (dřív v každém ze 16 stavů buňky znovu); zatočení se přičte zvlášť
  ve stejném pořadí sčítání. Cíl mimo souvislý kus mřížky depa (`cartParts` – kroky vozu bez
  ohledu na směr jízdy, krok platí oběma směry; po mřížce ve `WeakMap`) se nečeká – hledání
  skončí po posledním dosažitelném cíli místo prohledání celé mřížky do `maxCost`. Halda
  (`PathHeap`), pořadí kroků a pravidla remíz zůstaly, výsledek bit po bitu týž:
  `cart-routes-fast.test.ts` porovná s původní implementací (`fixtures/cart-routes-reference.ts`)
  50 náhodných map (rovné se samými remízami, pestré, drahé nad `maxCost`, zdi a nedosažitelné
  cíle). Otisk roku Vlkova `75dad0432a58` na stavu B1 před i po;
  na `feat/landscape` s ohradou koní `a92138125afb` před i po, vcelku i po dnech se studeným
  startem.
- **Naměřeno B2a** (Vlkov rok vcelku, `diag-b2/cpu.mts`, střídavě před / po, 2×, zátěž 7–27):
  stěna 38,2–39,1 s → 30,4–30,7 s, CPU 44,4–45,4 s → 34,7–34,8 s. `cartRoutesOn` 16,4 s (39 %) →
  8,4 s (27 %); 37 hledání z prvních 120 dní samostatně ≈ 6,9 s → 3,1–3,5 s CPU. Zbývá: hledání
  do konce mřížky, když cíl leží ve stejném kusu, ale vůz k němu nedojede (zatáčení) nebo je dál
  než `maxCost` – ≈ 35 % vytažených stavů; přepočet chůze (`walkingDistances` 20 %, z toho
  `groundWalkLength` 16 %), mřížka vozu (`cartGrid` 8 %).
- **Naměřeno B3 – souhrn** (Vlkov, den 115545, 32 lidí, rok dopočtu vcelku na jednom jádru;
  stroje bývají vytížené, proto rozsahy; skripty a logy mimo repo v `scratchpad/diag-b3/`):

  | stav                                  | rok, stěna  | rok, CPU    | poznámka                                                                               |
  | ------------------------------------- | ----------- | ----------- | -------------------------------------------------------------------------------------- |
  | před A (výchozí měření)               | 47–53 s     | –           | 130–145 ms/den; přes `updateVillage` při zátěži 26: 73 s                               |
  | po A (A1–A3, před B1)                 | 48,5–49,4 s | 54–55 s     | zátěž 3–10                                                                             |
  | po B1 (mřížky a trasy v paměti)       | 38,4–40,6 s | 46–49 s     |                                                                                        |
  | po B2a (rychlejší hledání vozu)       | 30,4–30,7 s | 34,7–34,8 s | otisk `a92138125afb`                                                                   |
  | po B2b, s kováním koní, 26. 10.       | 31,5–33,0 s | 36,0–37,9 s | zátěž 6,5; otisk `08dd07c6c8fe`; 31 dní 5,7 s, 1 095 dní 91 s (≈ 83 ms/den)            |
  | po C1 (cena A*, voda, chůze), 26. 10. | 26,1–27,6 s | 30,5–32,0 s | zátěž 11–58, střídavě s B3 (tam 36,4–39,5 s, CPU 40,5–40,6 s); otisky beze změny       |
  | po C2 (paměť chůze rovně), 27. 10.    | 22,0 s      | 27,1–27,2 s | se zvěří a klučením, zátěž 8–23, střídavě s C1 (29,0–29,4 s, CPU 33,9–34,4 s)          |
  | po C3 (orba vrstvou dílů), 27. 10.    | 18,9–19,0 s | 24,0–24,1 s | zátěž 2–3, střídavě s hlavou před C3 (27,0–27,2 s, CPU 32,4–32,8 s); otisky beze změny |

  Otisk stavu po 31 / 365 dnech vcelku i po dnech se studeným startem (`forgetCartRoutes` před
  každým dnem) je shodný (`66553dbed171` / `08dd07c6c8fe`); po 1 095 dnech vcelku `d765fb2240fd`.
  Otisk se od B2a změnil jen kvůli sloučenému kování koní (`f58780ee`) – na stavu B2a
  (`9cad0af4`) vychází stejný skript `a92138125afb`. Mezi B2a a „teď“ rozdíl v čase není
  měřitelný nad šumem (B2b a okrajové testy jádro nemění; kování přidalo trochu práce).
  Podíly kroků (profil roku, self / inkluzivně): `refreshWalkDistances` 39,5 % (z toho
  `walkingDistances` 19 %, `groundWalkLength` self 15 %), `work` 38,7 % (z toho
  `villageCartRoutes` 36,8 % napříč kroky – `cartRoutesOn` 27 %, self 25,5 %; `cartGrid` 7,5 %),
  zbytek dne ≈ 20 % (sezóna, pěšiny, hospodářství). Souběh dotazu a skoku: žádný skript z měření
  neumí souběžný dotaz proti skoku; pokrývají ho testy `exclusive.test.ts` (jeden dopočet, žádný
  konflikt verze, skok během dopočtu) a `village-action-day.test.ts` (den akce až ve frontě).
  Zbývá brzdit: `cartRoutesOn` (přejezdy spřežení mezi díly při orbě – `moveCost` 16 %,
  voda vozem 12 %) a `groundWalkLength`; cíl 20–25 s na rok tím není splněn (návrh Clauda).

- _*Jen cena trasy – A* s odhadem od cíle_* (C1, `cartCostOn` v `paths/cart.ts`): orba chce od
  trasy jen cenu – cesta spřežení z ohrady k dílu (`tripCost`) a přesun mezi bloky (`moveCost`
  v `plough-trip.ts`) volají `villageCartCost` (táž mřížka a paměť mřížek jako
  `villageCartRoutes`). Rozbor roku Vlkova (`scratchpad/diag-c1/`): 49 takových hledání, každé
  s jiným výjezdem i cílem (paměť tras proto netrefuje – opakování žádné), cena 2–4× vzdušné
  čáry (objíždění polí), 0–260 ms. Napřed hledání od cíle po buňkách bez směru jízdy (tytéž kroky
  a ceny kroků, jen bez zatočení), dokud nedojde k první buňce výjezdu (z jiných buněk výjezdu
  může být cesta zavřená); to je odhad zbytku pro A* se směrem jízdy (buňky dál = cena, kam
  hledání od cíle došlo). Odhad nikdy nepřecení (zatočení jen přidá, `quantizedStep` roste
  s cenou) a kroky jsou po kvantech – nejlevnější cena bit po bitu táž jako z `cartRoutesOn`
  (i „nedojede“ nad `maxCost`); trasa se nevrací, při remízách by mohla vést jinudy. 49 hledání
  roku 3,45 s → 0,93 s (`cart-routes-fast.test.ts` – 80 náhodných map, `cart-memo.test.ts`).
- **Voda vozem jen k nejlevnějšímu břehu** (`waterCartDrive` volá `CartDrives` s `nearest`,
  `cartRoutesOn(…, nearestM)`): ze 40 břehů se bere nejlevnější (po centimetrech, při remíze
  první v pořadí) – hledání skončí 1 m za prvním dosaženým břehem místo za
  posledním. Trasy do té ceny jsou bit po bitu tytéž (všechny stavy do ní jsou vytažené,
  předchůdci i remízy rozhodnuté), dražší břehy vrátí „nedojede“ a do paměti tras se nezapíšou.
  Rozbor: 22 hledání za rok (dvoukolák i čtyřkolák po změně rozložení vsi), dřív 3,4 s.
- **Chůze rovně po kusech stejné půdy** (`groundWalkLength`, `walkCellsOf` v `paths/walking.ts`):
  půda po buňkách jednou za objekt půdy (rychlost, voda, osev) a součty švů (buňka jiná než
  soused vpravo / dole) po obdélnících. Kus 8 kroků úsečky, jehož obdélník mezi krajními kroky
  (s buňkou rezervy) leží celý v mřížce a bez švu, sečte tentýž člen 8× bez čtení buněk – ve
  stejném pořadí, bit po bitu týž (`ground-walk-fast.test.ts` proti původní funkci). U Vlkova
  84 % kusů. Rozbor: 2,2 mil. volání za rok, 418 mil. kroků; táž úsečka se mezi 13 půdami roku
  opakuje ≈ 8×, jenže pole se mezi nimi mění – paměť výsledků by musela hlídat změněné buňky
  (další možný krok, návrh Clauda).
- **Naměřeno C1** (Vlkov rok vcelku, `diag-b3/cpu.mts`, střídavě před / po 2× při zátěži 16–58):
  stěna 36,4–39,5 s → 26,1–27,1 s, CPU 40,5–40,6 s → 30,5–31,3 s (≈ −25 % CPU); při zátěži ≈ 6
  jako u B3 odhadem ≈ 23–24 s. Otisk po 31 / 365 / 1 095 dnech vcelku `66553dbed171` /
  `08dd07c6c8fe` / `d765fb2240fd`, po dnech se studeným startem po 365 dnech `08dd07c6c8fe` –
  beze změny. Zbývá (profil roku): přepočet chůze 46 % (`walkingDistances` 21 %, z toho
  `groundWalkLength` 16 %; síť pěšin 8 %), mřížka vozu 9 % (při orbě nový klíč s každým zoraným
  blokem – díl přestane být zarostlý), hledání tras vozu 11 % (dosah svozu – stovky cílů).
- **Paměť chůze rovně po úsečkách** (C2, `WalkMemo` v `paths/walking.ts`): přepočet chůze vsi
  (`refreshWalkDistances` – díly a sady, palivo, voda) volá `walkingDistances` s pamětí krajiny
  (`walkMemoOf`). Chůze rovně bez pěšiny se pamatuje podle krajních bodů úsečky (přesná čísla
  v otevřené tabulce, ne řetězce). Délka závisí jen na buňkách půdy v obdélníku kolem úsečky
  (krajní buňky ± 2 – kroky i obdélníky kusů leží uvnitř), proto záznam platí, dokud se tam žádná
  buňka nezmění. Paměť drží buňky půdy poslední generace: nová půda se stejným obsahem (nový objekt
  každým přepočtem) generaci nemění; jiné buňky (díl přibyl, zmizel, zarostl, zoral se) založí
  další generaci se součty změněných buněk po obdélnících (jako švy) – záznam předchozí generace
  se ověří jedním součtem obdélníku, jinak se spočítá znovu, starší záznamy vypadnou. Meze:
  tabulka nejvýš 2¹⁸ míst (≈ 11,5 MB, zaplní se nejvýš ze ¾ – nad mez se nezapisuje), paměť nejvýš
  pro 2 krajiny (`WeakRef`, nejstarší vypadne – server drží v mezipaměti až 32 krajin);
  `forgetWalkMemo(landscape)` – studený start. Jen zrychlení, bit po bitu tytéž délky:
  `walk-memo.test.ts` (30 náhodných map se sledem půd – stejná, málo a hodně změněná, bez polí;
  přepočet vsi s přidanými a odebranými díly teplou pamětí = studený start před každým
  přepočtem; test selže, když se změny buněk neověřují). Rozbor roku Vlkova
  (`scratchpad/diag-c2/`): 11 přepočtů mapy tras za rok (≈ 3 570 cílů, 1 218 uzlů sítě,
  10 obydlí), 2,13 mil. délek rovně přes paměť (258 tis. různých úseček); z paměti 81,5 % (46 %
  tatáž generace, 35,6 % ověřeno proti změnám), 7 % změněno, 11,5 % nových; půda se změnila jen
  v 5 z 10 přepnutí. `groundWalkLength` 4,1 s → 0,75 s, `walkingDistances` 4,9 s → 2,3 s.
- **Paměť chůze ve workeru** (měření 10. 11. 2026, `scratchpad/walkmemo/worker.mts`, zátěž 25–40
  na 10 jádrech): worker dopočítává vsi na střídačku (`WORKER_STEP_DAYS` 10, v reálném čase po
  dni), takže paměť pro 2 krajiny (`MEMO_LANDSCAPES`) se při víc než 2 vsích dalšího přepočtu téže
  vsi nedočká – a při vsích procházených dokola nepomůže ani mez C krajin, dokud je C menší než
  počet vsí v kole. Napodobení: K kopií Vlkova, každá s vlastním objektem krajiny ze stejného seedu
  (oddělená paměť), po 10 dnech na střídačku, `MEMO_LANDSCAPES` 2 proti K (přepínané jen pro
  měření). Otisk všech stavů je v obou nastaveních stejný – paměť výsledek nemění.
  - Vzdálenosti chůze se přepočítají jen se změnou walkDistanceKey (obydlí, díly, sady, pevné
    cesty, opevnění – 9. 11.). Rok ze stavu po převodu (`vlkov1.json`) žádnou nemá: paměť chůze
    tam použije jen seč luk (`walkDistancesTo`, jednou za rok, 9,7 tis. úseček, studeně v obou
    nastaveních) – obě nastavení spočítají stejně úseček i stejně dlouho.
  - První rok ze stavu z DB (převod a 2 změny cest = 3 přepočty na ves), K = 4, 2 běhy střídavě:
    2 krajiny 25,25 / 25,70 s, K krajin 24,89 / 24,02 s; kroky s přepočtem 11,25 / 11,67 →
    10,98 / 10,37 s; spočtených úseček 795 → 539 tis. Zisk ≈ 0,2 s na ves a rok (≈ 3 % roku vsi
    6,0–6,4 s).
  - Horní mez – přepočet vynucený každých 60 dní (smazané `walkLayoutKey` i walkDistanceKey,
    půda beze změny, takže v teplé paměti jsou všechny úsečky): krok s přepočtem tras studeně
    ≈ 0,84 s, teple ≈ 0,69 s – paměť ušetří ≈ 0,16 s na přepočet. K = 4: 32,38 / 31,71 → 28,04 /
    27,89 s (−12 %), K = 8: 60,34 → 52,98 s (−12 %), K = 16 (180 dní, 2 přepočty, první studený
    v obou): 47,16 → 44,25 s (−6 %). Se skutečnou změnou půdy je z paměti ≈ 80 % úseček (rozbor
    C2 výš), zisk je tedy menší.
  - Paměť: tabulka a buňky půdy ≈ 8–9 MB na krajinu (`arrayBuffers` po gc: K = 4 +17–18 MB za
    2 krajiny navíc, K = 8 +55 MB za 6, K = 16 +109 MB za 14; `rss` v šumu – 945 / 949 MB,
    1 352 / 1 361 MB). Paměť pro všechny vsi kola ≈ 9 MB na ves: 50 vsí (`WORKER_LIMIT`)
    ≈ 450 MB, 128 krajin (`WORKER_LANDSCAPES`) ≈ 1,1 GB.
  - **Návrh Clauda: beze změny.** Teplá paměť ušetří ≈ 0,16 s CPU na přepočet vzdáleností (stavba
    hráče nebo správce), v přirozeném roce ≈ 3 % roku vsi – pod 10 %; přes 10 % by to bylo až
    s ≥ 6 změnami za herní rok v každé vsi. Mez v MB (např. 128 MB ≈ 14 krajin) by při stovkách
    vsí procházených dokola neušetřila nic a paměť pro všechny vsi je řádově GB. Worker v reálném
    čase má rezervu (rok vsi ≈ 6 s CPU za 8 h 46 min).
- **Naměřeno C2** (Vlkov `diag-stable/vlkov.json`, den 116 771, rok vcelku, `diag-b3/cpu.mts`,
  střídavě před / po 2× při zátěži 8–23; od C1 přibyla divoká zvěř a klučení lesa – otisk proto
  jiný než u C1): stěna 29,0–29,4 s → 22,0 s, CPU 33,9–34,4 s → 27,1–27,2 s (≈ −20 % CPU). Otisk
  po 31 / 365 dnech vcelku `3ed8a413850e` / `ebd291dad162`, po dnech se studeným startem
  (`forgetCartRoutes` i `forgetWalkMemo` před každým dnem) po 365 dnech `ebd291dad162` – před
  i po stejný. Zbývá (profil roku, 22,6 s): přepočet chůze 38,5 % – síť pěšin
  (villagePathNetwork) 9,3 %, `walkingDistances` 9,3 % (dolní meze přes všechny uzly sítě pro
  každý cíl; omezení na uzly blíž než rovně z obydlí ušetřilo jen 0,2 s – nezařazeno), trasy
  k práci (`routesOf`) 6 %, klíč mapy tras každý den (`routeMapKey`) 2,8 %; `work` 30 % – mřížka
  vozu ≈ 10 % (při orbě nový klíč s každým zoraným blokem – inkrementální mřížka by musela
  hlídat překryvy polí a přepsání pozdějšími vrstvami), ceny přesunů spřežení 11 %.
- **Klučení a mapa tras** (rozbor C2; [forest.md – Klučení – trasy](../design/forest.md), Martin 27. 10. 2026): klíč mapy tras bral počet `clearedObstacles` bez dne (`routeTreesKey`), proto se
  mapa tras přepočítala každý den, kdy dohořel díl klučení. Teď je paseka rozestavěného pole v lese
  pro trasy les, dokud pole celé nedohoří (`paths/clearing-routes.ts`):
  - `clearingRouteObstacles(state)` – překážky dílů stavby pole (`Construction.kind === 'field'`):
    dohořelé díly (`Construction.burntObstacles` – `foundPart` do něj při dohoření dílu s `clearing`
    připíše `obstacles` a stromy `clearing.fell`) a zakládané díly s `clearing` (`obstacles`
    a `clearing.fell`). Bez rozestavěného pole v lese null.
  - `withoutHiddenChanges` z `clearedObstacles` a `felledTrees` tyto překážky vynechá – volá ho
    `treesAtCut` (`routeObstacleChanges` – síť pěšin, `pathVillageOf`), `routeTreesKey` (počty
    v klíči) a `cartGridOf` (`roads-carts.ts` – změny dne pro mřížku vozu a `cartGridKey`).
    Klíč mapy se tak za kácení, schnutí ani pálení nezmění; se skončením stavby pole zmizí
    `burntObstacles` i zakládané díly a klíč se změní jednou.
  - Scéna a ostatní jádro (`obstacleChangesAt` – stavby, palivo, cesty) vidí paseku hned.
    `burntObstacles` je volitelné; rozestavěné pole uložené dřív nemá dohořelé díly v seznamu –
    ty jsou v trasách už vyklučené, zbytek pole čeká na dohoření (převod netřeba).
  - Pole na lese vsi (`clearWoodAt` mění `woods` v klíči) se dál projeví s každým dílem.
  - Test `forest-clearing-routes.test.ts` (pole v lese s 5 čtverci – klíč se změní jen v den
    dohoření pole, scéna vs. trasy, vcelku = po dnech = po 7 dnech). Vlkov (`feb.json`, březen 822
    po dnech): přepočtů mapy tras 8 → 2 (první den dopočtu a den po dohoření pole), březen po dnech
    8,6 s → 5,4 s, dopočet vcelku = po dnech; rok s polem v lese (po 30 dnech) 26,1 s → 23,7 s
    (březen 5,3 s → 2,3 s); osetí dílů beze změny.
- **Mřížka vozu při orbě jen vrstvou dílů** (C3, `withPartStages` v `paths/cart.ts`): `cartGrid`
  si k mřížce pamatuje vrstvu dílů polí (`CartFieldCells` – buňky po polích v pořadí, v jakém je
  vrstva položila, nejbližší díl a cenu buňky před vrstvou), jen buňky, které pozdější vrstvy (les
  vsi, pevná cesta, sad, hřbitov, ohrada, svatyně, stavby) nepřepíšou. Liší-li se nový klíč mřížky
  od mřížky v paměti jen „zarostlý“ dílů (`cartGridKey` je má zvlášť na konci), `memoGrid` ji
  předá `makeGrid` a ta položí vrstvu dílů znovu s novými stadii – ve stejném pořadí na tytéž ceny
  před vrstvou, bit po bitu jako celá mřížka (i pole přes sebe – nejpomalejší platí, zarostlý
  neprůjezdný). Rok Vlkova: 41 staveb mřížky → 28 celých a 13 odvozených (zlomek ms místo
  ≈ 85 ms). Rozbor (`scratchpad/diag-c3/`): z 28 celých 14 kvůli jinému oknu terénu (cíle mimo
  ves – svoz, voda; víc mřížek v paměti by ušetřilo jen 4 stavby za cenu paměti), zbytek nové
  cesty, obydlí a pokácené stromy. Test `cart-grid-stages.test.ts`: 60 náhodných vsí s poli přes
  sebe, cestou, sadem, ohradou, svatyní a stavbami přes pole – odvozená (i z odvozené) = celá
  mřížka bitově; selže, když se přepsané buňky nevynechají.
- **Buňky polí v paměti** (C3, `fieldCellsOf` v `paths/network-grid.ts`): buňky pole
  (`squareCells`) a nejbližší díl každé buňky (`nearestPartFinder`) počítala mřížka vozu, mřížka
  pěšin (`villageGrid` – síť i trasy k práci) a půda chůze (`withFieldWalk`) pro tatáž pole znovu
  a znovu (dřív ≈ 10 % roku). Teď z paměti podle okna mřížky a čtverců dílů (políčko, poloha, velikost,
  natočení – nic jiného obojí nečte), nejvýš 256 polí (nejdéle nepoužité vypadne),
  `forgetFieldCells()` – studený start. Tytéž buňky ve stejném pořadí a tentýž díl
  (`cart-grid-stages.test.ts` – 80 náhodných polí, i natočená a v menším okně, teplá i studená
  paměť, díl posunutý na místě).
- **Orba v plánu osevu jednou** (C3, `lordHelpDay` v `simulate-plan.ts`): `sowingCapacity` se
  volá dvakrát (bez rodiny a s ní) a orba spřežení (`plannedFurrowEfficiency` – brázdy po pásech
  přes pevné cesty) na rodině nezávisí – podruhé se převezme (`ploughCapacity`). Dřív ≈ 5 % roku, polovina zbytečně.
- **Naměřeno C3** (Vlkov `diag-stable/vlkov.json`, rok vcelku, `diag-b3/cpu.mts`, střídavě před /
  po 2× při zátěži 2–3; hlava před C3 je pomalejší než C2 – přibyla scéna humna, rekvizity
  a další mechaniky): stěna 27,0–27,2 s → 18,9–19,0 s, CPU 32,4–32,8 s → 24,0–24,1 s (≈ −26 %
  CPU). Otisk po 31 / 365 dnech vcelku `c5f5010daa4f` / `d3f7d44c5d6a`, po dnech se studeným
  startem (`forgetCartRoutes`, `forgetWalkMemo` i `forgetFieldCells` před každým dnem) po 365
  dnech `d3f7d44c5d6a` – před i po stejný. Zbývá (profil roku, 19,7 s): přepočet chůze 42 % –
  `walkingDistances` 15 %, síť pěšin 11 %, trasy k práci 6 %, `routeMapKey` 3 %; `work` 26 % –
  hledání tras vozu (`cartRoutesOn`, svoz a voda) 13 %, ceny přesunů spřežení 4 %, mřížka vozu
  4,5 %; plán sezóny 7 % (výběr nutných dílů 3 %).
- **Ceny kroků sítě pěšin v paměti** (13. 11. 2026, `StepCosts` v `paths/network-search.ts`):
  hledání domácností téhož kola (`search`) procházejí tytéž buňky a cenu osmi kroků z buňky
  (`quantizedStep`) počítalo každé znovu při každém vyjmutí. Teď se spočítá jednou za buňku a kolo
  a uloží k cenám kola (`PassCosts.steps`); hledání ji čte ve stejném pořadí směrů, halda tak
  dostane tytéž záznamy v témž pořadí – výsledek bit po bitu týž. Platnost: buňce se změněnou
  cenou a jejím osmi sousedům paměť smaže `treadCell` (krok z buňky i do ní stojí jinak), nové
  ceny celé mřížky mezi koly hlásí `forgetStepCosts`. **Cenu `PassCosts.cost` proto měnit jen
  těmito dvěma cestami.** Vynechané zneplatnění chytí testy sítě (`paths-network.test.ts` – jedna
  pěšina dvou sousedů, `paths-nearest.test.ts` – zlatý otisk sítě; ověřeno vypnutím každého
  zvlášť – po 3 padajících testech). Profil vsi po 60 letech (50 lidí, 8 obydlí, 2 roky dopočtu):
  `search` vlastní čas 3 146 → 2 472 ms, `computePathNetworkSteps` 4 078 → 3 435 ms.
- **Plocha pod cestami bez řetězcových klíčů** (13. 11. 2026, `roadLand` v `paths/road-land.ts`):
  rejstřík kusů cest (`RoadBands`) i čtverce pole se hledaly podle řetězce `i,j` složeného při
  každém dotazu – rastr čtverce má 30 × 30 buněk a na každou se ptá. Klíč je teď číslo
  (`pairKey`), rastr čtverce nepočítá bod buňky přes dvojici a buňka uvnitř čtverce se na sousedy
  u cesty ptá přímo ve svém rastru. Pořadí vkládání do map, pořadí průchodu i výrazy souřadnic
  zůstaly – výsledek bit po bitu týž. Profil téže vsi: `roadLand` 1 081 → 623 ms,
  `roadFieldsDay` 1 256 → 792 ms.
- **Naměřeno 13. 11.** (obě změny dohromady; zlatá ves vyrostlá se správcem, stav po 20 / 40 / 60
  letech + 2 roky dopočtu vcelku, střídavě před / po 3×, medián stěny, zátěž stroje 4–9;
  `scratchpad/audit-2026-11-13/compare.sh`): 6 058 → 5 538 ms (−8,6 %), 12 467 → 11 209 ms
  (−10,1 %), 11 489 → 10 088 ms (−12,2 %). Otisky stavu před i po `05b68ebfd49c250f` /
  `8e3a25d63b8044ed` / `19a111c55c010805`. Zbývá (profil vsi po 60 letech): cesty 68 % roku –
  síť pěšin 24 % (`search` 17 %, skoro celé halda), měsíční cesty 18 %, `roadFieldsDay` 6 %;
  `work` 9 %. Zkoušeno a zamítnuto: osm sousedů v `search` rozepsaných bez kontroly okraje
  (≈ −4 % roku za 70 řádků opakovaného kódu, paměť cen kroků dá víc) a pole haldy v lokálních
  proměnných (bez měřitelného zisku).
- **Čáry tras v paměti** (30. 11. 2026, oprava determinismu; čáry tras měsíce v `paths/roads.ts` – do 5. 12. 2026):
  čáry tras (nejsilnější napřed) a kotvy pro měsíční vznik cest se braly z paměti podle
  `routes.key` a kontroly „počet tras / součet cest za den / součet délek kroků / ploty“. Převážení
  ale přesouvá cesty mezi trasami beze změny součtu (otevřená obilná jáma: 30 cest denně z jámy
  299 na jámu 610 – táž mapa tras, tytéž součty), takže paměť vrátila čáry v pořadí minulých vah –
  výsledek závisel na tom, co se v procesu spočítalo dřív. Projevilo se to ve
  `market-merchants-years` (dvě vsi v téže krajině, po dnech střídavě × každá zvlášť po kouscích):
  po 127 dnech (1. den měsíce) jiný konec smazaného kusu (`lostRuns`), pak jiné trasy, cesty
  a vzdálenosti chůze dílů a obydlí (`forestWalkM` 188,9 × 190,9 m). Ves skalní stěny nečte –
  jen změnily krajinu, a tím rozložení vsi, ve kterém se součty poprvé shodly. Paměť
  pak ověřovala celý seznam tras a ploty a byla po krajinách (kotvy čtou vodu krajiny –
  `roadAnchors`); s měsíčním vznikem cest zmizela (5. 12. 2026).

## Zemská stezka v nabídce dvorce (výkon, 5. 12. 2026)

Martin 5. 12. 2026: „kliknu tedy na tlačítko zemská stezka a otevře se pouze velmi malý a prázdný
panýlek“. Kompas stezek (`getPanelOptions({ panel: 'trails' })` → `panelOptionsOf` →
`trailOptions`) trval u Soutoku (prémiová krajina Soutok dvou toků, rok ≈ 500) 17 s. Jen zrychlení
– výsledek je bit po bitu týž (plné `TrailPlan` i se stavem, `startTrail` a `trailOptions` všech
8 směrů u Soutoku a Suchdolu před i po; otisk `trail-owner-runs.test.ts`).

- **Co bylo drahé:** ne hledání trasy (`trailRoutes` – jedna Dijkstra pro všech 8 směrů, v paměti
  podle krajiny), ale `addTrailRoads` v `planTrail` každého směru: dělení cest, po kterých trasa
  jde jen kus (`splitPartlyFollowed`), volá po každém řezu znovu `ownerRuns` – každý bod trasy
  (po 2 m, u 1,9 km stezky ≈ 960 bodů) × každá cesta sítě × každá úsečka osy (`projectOnRoad`
  i s `lengthsAlong` pro každý bod). Smyčka dělení navíc běží až do pojistky `TRAIL_SPLIT_LIMIT`
  (viz níž), takže síť naroste na ≈ 230 cest a `ownerRuns` proběhne 201× na směr – u Soutoku
  25–125 mil. výpočtů vzdálenosti bodu od úsečky na směr.
- **Jak:** `ownerRuns` bere blízké body trasy každé cesty z paměti (`nearPointsOf` – `WeakMap`
  podle pole bodů osy, jedna na volání `addTrailRoads`; `splitRoad` dává rozdělené cestě i novému
  dílu nová pole, ostatní cesty se mezi průchody nemění) a skládá z nich majitele bodů v pořadí
  sítě – stejné pořadí, stejné remízy i držení dosavadního majitele. Vzdálenost bodu od osy
  (`matchDistance`) počítá jen úsečky v rámečku `MATCH_BOX_M` (`TRAIL_MATCH_M` + 1 m rezerva na
  zaokrouhlení) – vzdálenost do `TRAIL_MATCH_M` vyjde stejné číslo jako přes všechny úsečky
  (`segmentDistance` = výpočet `toSegment`). `splitPartlyFollowed` počítá `lengthsAlong` jednou
  na cestu.
- **Změřeno** (skript mimo repo, stav a krajina z `bohemia_play`, `panelOptionsOf` s teplou pamětí
  krajiny, překážek a tras; stroj se zátěží 7–26 od souběžných testů): Soutok 25–27 s → 0,10–0,14 s
  (směr W 8,1 s → 31 ms), Suchdol 3,4–4,8 s → 80–95 ms (SW a W 1,5 s → 10–15 ms). Studený první dotaz
  přidá `trailTerrain` (≈ 0,2 s) a `trailRoutes` (≈ 0,2 s), krajinu a překážky drží server
  v paměti.
- **Dělení v konci cesty (chyba, opraveno 5. 12. 2026):** když první bod trasy (za branou dvorce)
  padl k vzdálenějšímu konci krátké cesty (Soutok: cesta 20,4 m, bod v 19,14 m), dělení ji
  rozdělilo v bodě 19,14 m, ale bod dál patřil první části (stejná vzdálenost, dřív v síti) – a ta
  se pak „dělila“ v samém konci: `splitRoad` přidal jednobodovou cestu, cesta zůstala stejná a totéž
  se opakovalo až do pojistky `TRAIL_SPLIT_LIMIT`. `planTrail` pak nesl ≈ 199 jednobodových cest
  (Soutok všech 8 směrů, Suchdol SW a W), `startTrail` je uložil do stavu vsi (Cestice v `bohemia`
  i `bohemia_play` jich má 200) a další cesty, po kterých trasa jde jen kus, se nerozdělily vůbec
  – stezka platila jejich celou délku (trade.md – Osa a úseky: stezce patří jen kus, po kterém
  trasa jde). Teď `splitPartlyFollowed` v konci cesty (`TRAIL_SPLIT_END_M` = 1 m) nedělí
  a pokračuje dalším během. Nabídka Soutoku a Suchdolu (práce, průsek, délka) zůstala stejná – jen
  bez jednobodových cest; otisk `trail-owner-runs.test.ts` se změnil, testy
  `road-trail-series.test.ts` a `trail.test.ts` (síť jako u Soutoku). Uložené jednobodové cesty
  starších vsí převod zatím neuklízí.
- **Web:** dokud směry nepřijdou, `TrailCompass` s `trails` null kreslí dvorec a 8 zašedlých
  šipek bez popisku (dřív prázdný panel).

## Brány opevnění v síti (Ú5.3, 6. 11. 2026)

Pravidla: [fortifications.md](../design/fortifications.md) – Brány, Pro implementaci (Chůze
a cesty); opevnění samo: [village-fortifications.md](village-fortifications.md).

- **Stěny** – `fortWalls(geo, fort, work)` (`fortification/walls.ts`, deterministická vrstva):
  pás každého **blokujícího** úseku (`segmentBlockKind` – Martin 6. 11. 2026: celý obvod blokuje
  od zahájení stavby) jako čtyřúhelníky z `fortBandPieces` se šířkou druhu, jak bude postaven
  (vylepšení plotu od zahájení pásem palisády); brána z pásu strany vyřízne obdélník 4 m kolem
  středu (`offsetM` od začátku rovné části = `endRadius` předchozí strany + `offsetM`) – otvor
  přes celou šířku pásu. Blokuje stojící úsek i staveniště běžící stavby (`work` =
  `fortRunningWork`); mezera po zrušené stavbě, mezera po chátrání (stav 0) a průlom stěnu
  nemají – jsou průchozí.
- **Ves pro pěšiny** – `PathVillage.fortifications` (`PathFortification { id, walls, gates }`)
  skládá `pathFortificationsOf(state, geo)` v `pathVillageOf`; opevnění bez blokujícího úseku
  vynechá a **ves bez blokujícího opevnění údaj nemá** – JSON vsi, klíče a mřížky beze změny.
- **Ploty** – `villageFences` vrací i opevnění: `outline` je obrys stěn (`wallOutline` – hrany
  čtyřúhelníků, uvnitř = uvnitř stěny) pro odstup osy trasy (routeLine, `fenceClearance`,
  `wagonFenceAt`), `wall` nese stěny a brány. `gridFences` z nich udělá buňky (`fortWallCells`):
  buňka, které se stěna **dotkne čtvercem buňky** (`quadTouchesSquare` – oddělující osy), je stěna,
  buňka, které se dotkne otvor brány, je brána. Stěna užší než buňka (plot 1 m, buňka 3,75 m)
  tak síť nepropustí ani úhlopříčným krokem, brána vede přes celý pás aspoň sloupcem buněk.
- **`fenceBand`** – stěny opevnění pruh ani uličku plotů nemají (v počítání plotů u buňky se
  vynechají – hřbitov a ohrada se chovají jako dřív), jejich buňky jdou rovnou do `blocked`;
  buňky bran patří mezi branky (pruh jiného plotu je nezavře). Tímtéž `fenceBand` jde mřížka
  chodců (`villageGrid` – pěšiny, **stádo na pastvu** – cíl `pasture`, práce, voda, dřevo)
  i mřížka vozové cesty (`wagonRoadGrid` – plánuje se jen branou).
- **Vůz** – `cartGrid` (`cart.ts`) zablokuje buňky stěn (`fortWallCells`) jako plot hřbitova:
  vůz pro seno, dříví či hnůj projede jen branou (4 m – vůz se spřežením), i po pevné nebo vozové
  cestě. Prohlížeč počítá trasy vozů z `CartWorld` (`cartWorldOf` → `pathVillageOf`) a náhled
  vozové cesty z `SceneVillage.fortifications` (`pathFortificationsOf`) – tytéž funkce.
- **Cesta přes opevnění dostane bránu** – `gateRoadCrossings(state, geo)` (`fortifications.ts`)
  každý den před přepočtem tras (`simulate.ts`, po `roadFieldsDay`): blokující úsek bez brány,
  který protne osa pevné cesty (i vozové a zemské stezky – `roadAxes`), dostane bránu u prvního
  průsečíku (`roadGates` v `gates.ts`, jako `autoGates`). Tak bránu dostane nová cesta
  z vyšlapanosti, dostavěný úsek vozové cesty a stezky i staveniště opevnění přes starou cestu
  (hned se zahájením – blokuje od něj). Ves bez opevnění nebo bez cest beze změny.
- **Klíče a `WALK_VERSION`** – `fortLayoutKey(state)` (plocha, druh, blokující úseky s druhem
  pásu – `fortBlockingSegments`, brány; bez opevnění null; ne den dokončení, průběh ani stav
  úseků, který blokování nemění) se připojí na konec proudu `routeMapKey`, do fenceLayoutKey
  a klíče `villageBlockedAt`; `cartGridKey` bere `village.fortifications`. Vše jen když opevnění
  je, takže **ves bez opevnění má klíče, mřížky, trasy i vozovou síť bit po bitu stejné**
  (zlatý otisk v `paths/__tests__/fortification-paths.test.ts`; Vlkov ověřen 6. 11. 2026 –
  klíč mapy, mřížky chodců, vozové cesty i vozu a stálé trasy beze změny). Ves s opevněním
  dostane nový klíč mapy sama (opevnění je v něm), proto **`WALK_VERSION` zůstává `routes-v11`**
  – nová verze by jen jednou přepočítala trasy všech vsí se stejným výsledkem.
- **Měření 6. 11. 2026** (blokování od zahájení): dřív každý dokončený, přestavěný či chátrající
  úsek změnil `fortLayoutKey` → `routeMapKey` → plný přepočet sítě pěšin (≈ 1,3 s), při stavbě
  plotu 35–57× za rok. Rok Vlkova s plotem (60 úseků, položen 30. 4. 862): **50,6 s → 14,8 s**
  (dnů nad 500 ms 33 → 5); bez plotu 11,0 s → 10,5 s, rok Vlkova bez opevnění (simulace) 12,1 s
  → 12,1 s a stav po roce bez opevnění bit po bitu stejný.
- **Chůze a stěny** (6. 11. 2026, Martin: „někteří lidi procházejí palisádou“) – odhad chůze
  simulace (`walkGraph`, `walkingDistances`) i trasy postav ve scéně (`walkingRoute`,
  `path-router.ts`) jdou stěnou jen branou. Dřív stěny znala jen mřížka sítě pěšin: Vlkov
  (palisáda, 60 úseků, 7 bran) – z 38 048 tras obydlí → díl pole, les, voda šlo stěnou 11 446
  (úseky rovně k cíli 2 545, rovně celé 1 077, po pevné cestě 7 882 – vozová cesta 1264 protne
  úsek s branou 1–2 m vedle otvoru, upravená cesta 1495 roh bez brány), ve scéně 81 z 569
  uložených tras s odbočkou rovně. Teď: `withFortWalk(ground, village.fortifications)`
  (`walk-walls.ts` – `walkWallsOf`, `cutsWall`, `wallDetour`) dá půdě chůze stěny. Úsečka rovně
  (k síti, od ní k cíli, celá) i úsek osy pěšiny či pevné cesty přes stěnu mimo bránu jde
  **objížďkou** (`wallDetour`): nejkratší lomená čára přes graf objížďky (`detourGraphOf` – středy
  otvorů bran a vypouklé rohy pásu stěn odsazené o 1 m, úsečky bez stěny, nejkratší cesty mezi
  všemi body; v paměti podle stěn, dosah bodu do grafu také – `reachOf`) – rovně k bráně, branou,
  kolem rohů k cíli. Cena objížďky = chůze rovně po půdě po jejích kusech; body objížďky jsou
  v trase postavy (`walkingRoute` – `gateLegs`) i v řetězu grafu chůze (`walkGraph`). Přirážka
  `WALL_CLIMB_M` (1000 m) jen jako poslední záchrana, kam se bez stěny dojít nedá (opevnění bez
  brány, kout mezi stěnami). Volající předá mez (`straight(…, limit)` – dosavadní nejlepší): objížďka
  s dolní mezí (vzdušnou čarou po lomené čáře) aspoň mez se nedopočítá – výsledek týž. Osa stálé
  trasy jde středy buněk brány (`fortWallCells` – buňka, které se otvor dotkne), proto smí zasáhnout
  do stěny nejvýš `GATE_SLACK_M` (1 m) od otvoru; úsečky rovně a osy pevných cest bez rezervy.
  Scéna: postavy po síti cest (`walkGraph` s půdou se stěnami) a posledním kusem z mřížky chodců
  (stěny v ní jsou), bez sítě po cestách a rovně (`walkingRoute` – stěnou jen branou); záložní
  `straightRoute` jde objížďkou (`VillagerPaths.gates`);
  půdu se stěnami staví `path-renderer.ts` (`walkGround` – `SceneVillage.fortifications`). Vlkov
  po opravě: 0 z 38 048 tras jde stěnou mimo bránu (jen osy pěšin do 1 m u otvoru), ve scéně 0
  z 532 uložených tras; graf objížďky 64 bodů, `walkingDistances` všech dílů 0,32 → 0,47 s.
  Opevnění z bodů má stovky kusů pásu – stěny hledá mřížka obalů (`wall-grid.ts`: `cutsWall`,
  obrys stěn `wallOutline` s `FenceOutline.near`), stejné stěny jsou tentýž objekt (`walkWallsOf`)
  a graf objížďky si pamatuje i viditelnost cíle (village-core.md – Kolo 2 výkonu dopočtu).
  Ves bez opevnění: `withFortWalk` vrátí tutéž půdu,
  graf i ceny bit po bitu stejné – `WALK_VERSION` zůstává (scéna počítá trasy za běhu, uložené
  vzdálenosti dílů vsi s opevněním se srovnají při dalším přepočtu tras).

## Most v síti (Úloha 11 plánu mostů, 4. 12. 2026)

Rozhodnutí plánu 14 (`docs/superpowers/plans/2026-12-04-bridges-toll-caravans.md`; bridges.md –
„Přes hotový most chodí vesničané a jezdí vozy, karavany i vojsko“). Stav a stavba mostu:
`village-bridges.md`.

- **Ves:** `PathVillage.bridges?` (`PathBridge { ends }` – konce na březích) nese jen stojící mosty
  (`villagePathBridges` v `pathVillageOf`); ves bez mostu údaj nemá.
- **Terén** (`bridge-terrain.ts` – `withBridges(terrain, bridges)`, vzor `withTerrainEdits`;
  deterministická vrstva): buňky se středem do půl šířky od osy (nejméně `WOODEN_BRIDGE.widthM / 2`,
  u šikmé osy půl kroku mřížky × (|cos| + |sin|), aby byl pás souvislý ve 4-okolí) dostanou cenu
  `BRIDGE_WALK_COST` a jen příznak `PATH_BRIDGE` (voda, brod, mokřina, les, břeh pro vodu se
  smažou); mezi konci celý pás, za konci ještě krok mřížky (opěra – placement-bridge.ts,
  `reachableEnd`) jen voda a neprůchodný sráz. Výška mostovky rovně mezi buňkami opěr (krok za
  konci). Bez mostů týž objekt. `villageTerrain` (síť pěšin `villageGrid`, vozová síť `cartGrid`)
  ho volá po zemních pracích.
- **Síť pěšin** (`network-grid.ts`): most jako pevná cesta – pěšina dne ho nezrychlí (`Grid.plain`),
  cesta přes most ho nezpomalí (`roadCellCost` se na buňku mostu nepoužije). Okno sítě sáhne
  i k mostu (`crossingFords` – k cíli za vodou nejbližší brod i nejbližší střed mostu,
  `bridgeMiddle`). Klíč `pathNetworkKey` (`bridges:` – `bridgesKey`), `routeMapKey`
  a walkDistanceKey jen ve vsi s mostem.
- **Vůz** (`cart.ts` – `cartGrid`): buňka mostu `1 / CART_SPEED.road.wagon` i přes vodu, sráz
  opěry a překážky, v `CartGrid.road` (úhlopříčka po mostu jako po cestě); klíč `cartGridKey`.
- **Chůze rovně** (`walking.ts` – `withBridgeWalk`): půda s mosty (`withBridges`, rychlost buňky
  `ROAD_WALK.speed.wagon`) a střed mostu jako brod pro objížďku (`fordDetour`); terén s mosty
  v paměti podle terénu půdy a klíče mostů (paměť chůze rovně drží terén). `walkDistancesTo`
  a `refreshWalkDistances` ji skládají před poli a opevněním.
- **Vozová cesta** (`roads/wagon-road.ts` – `planGrid`, `wagon-route.ts`): terén plánu s mosty
  (`input.village.bridges`); buňka mostu je zdroj meze úprav jako voda (`limit`), bod osy na mostě
  je jako brod (`axisPoint` – výška mostovky buňky, mez `LIMIT_MIN_M`, v `profile.fords` – zemní
  práce se tam nepočítají).
- **Mimo:** území správce (`villageTerritory` – `landscapeLandAreas`), odhad vozu bez trasy
  (`cart-estimate.ts`), pochod a výjezd (Úloha 17) most zatím nevidí; scéna a pohled vsi
  (`SceneVillage` v prohlížeči – vozy ve workeru, náhled vozové cesty) potřebují `bridges` z pohledu
  (Úloha 16).
- **Testy:** `paths/__tests__/bridge-network.test.ts`.

## Chůze po síti (building-paths.md – pravidla 6, 7)

Plán cest ke stavbám, Úloha 8 (6. 12. 2026) – čisté funkce; vzdálenosti práce z nich počítá
Úloha 11 (Vzdálenosti práce níž), postavy ve scéně Úloha 12 (Postavy ve scéně po síti níž). Chodí se od dveří po cestě a po síti
cest k místu nejbližšímu cíli, mimo cestu jen poslední kus k cíli bez cesty (pole, les, voda,
louka, kraj mapy).

- **Mapa posledních kusů** (`paths/last-legs.ts` – `lastLegMap(grid, network)`): jedna Dijkstra po
  mřížce chodců (`villageWalkGrid` – táž jako hledání tras: voda bez brodu, svah nad `CLIMB_SLOPE`,
  ploty, domy neprůchodné, překážky dražší; skutečné rychlosti, bez zvyku) ze všech průchodných
  buněk sítě (`network` – maska `roadMask` živých cest, bez opuštěných) najednou, 8-okolí, cena
  kroku `stepCostBetween` (úhlopříčně jen kolem průchodných rohů). Cena kroku je souměrná, takže
  hledání od sítě ven je hledání od každého cíle k síti. `LastLegMap`: `cost[c]` m chůze k síti
  (součet `quantizedStep` – přesné součty, opravdové remízy), `toward[c]` index směru
  v `NEIGHBOURS_8` k další buňce k síti (`LEG_NETWORK` −1 buňka sítě, `LEG_UNREACHABLE` −2
  nedosažitelná), `attach[c]` buňka sítě, kam kus dojde (napojení se určí při vybrání buňky z haldy –
  kroky jsou kladné, předchůdce už je hotový). Remíza: ze stejně drahých předchůdců nižší index.
  Bez sítě všechno −2. **Paměť podle obsahu mřížky** (`legMemos`, 7. 12. 2026): mapa je funkce
  rozměrů, cen buněk `base`, velikosti buňky a sítě – pamatují se poslední 2 mřížky podle obsahu
  (kopie cen, `LEG_MEMO_GRIDS`), u každé až 8 sítí (`LEG_MEMO_MAPS` – síť chůze, části sítě,
  místa); pro tutéž mřížku a síť týž objekt, pro jinou mřížku se stejným obsahem (síť chůze
  spočítaná znovu jiný den nebo večer `placesDay`) mapa se stejnými poli. Podle obsahu, ne podle
  vsi – stejný obsah dá stejnou mapu. **Hledání po přihrádkách** (`LegBuckets`): místo haldy
  přihrádky podle ceny o šířce nejlevnějšího kroku mřížky (průměr dvou cen je aspoň nejnižší cena –
  krok vede vždy do pozdější přihrádky, záznamy jedné přihrádky jsou hotové v libovolném pořadí);
  cena kroku jako `stepCostBetween` rozepsaná ve smyčce. Výsledek týž jako s haldou: součty po
  kvantech přesné, předchůdce ze stejně drahých s nižším indexem, napojení od předchůdce
  z dřívější přihrádky.
- **Poslední kus a napojení** (`lastLegOf(map, roads, cells, attachAt?)`): cíl z víc buněk (pole, sad a vinice
  jako celek – paths.md, Stálé trasy, pravidlo 2) bere buňku s nejmenší cenou (remíza nižší
  index); `LastLeg.cells` od ní po `toward` k síti, `costM` = `cost[from]`. Napojení
  `RoadAttach { roadId, along, x, z }` = nejbližší bod osy živé cesty (`NetworkRoad` – `Road` vsi:
  `WalkRoad` s `id`, opuštěné se přeskočí) ke středu buňky sítě (`nearestRoadAttach`; remíza nižší
  `id` cesty, v cestě první úsek); `along` m od začátku osy po úsečkách `length2` jako
  `walkGraph`. Nedosažitelný cíl nebo žádná živá cesta → null. Výsledek nezávisí na pořadí cest.
  `attachAt` – paměť napojení po buňkách sítě (jen zrychlení): `measureWalkDistances` ji drží po
  dobu jednoho měření (cesty se během něj nemění) a předává přes `unitWalk(net, cells, attachAt)` –
  Cestice (238 cest) jinak hledala nejbližší bod osy pro každý díl přes všechny úseky.
- **Síť od dveří** (`paths/network-walk.ts`): `networkFrom(graph, starts, roads)` – Dijkstra po
  grafu os živých cest (`walkGraph([], { roads, ground })` – stupeň, mokřina, brody, stromy, stěny
  opevnění) z jednoho nebo víc napojení dveří najednou (vzdálenost od nejbližších): z napojení po
  ose k oběma uzlům jeho úseku (`roadPieceCost`), dál po úsecích grafu; všechny ceny po kvantech
  (`quantizedStep`, nulový kus 0). Vrací `NetworkWalk { dist, starts }` (plán: jen `dist` –
  napojení dveří jsou potřeba pro chůzi v témž úseku). `walkAt(graph, from, attach, roads)` –
  vzdálenost do bodu napojení uprostřed úseku: z uzlu na kraji úseku po ose, nebo rovnou po ose
  od dveří v témž úseku; přes stěnu opevnění uvnitř úseku kus po ose bez objížďky. `roads` musí
  být tytéž cesty v témž pořadí jako graf (řetěz cesty `roadId` = řetěz s jejím indexem; uzly bodů
  osy se v řetězu najdou podle souřadnic – body objížďky stěn se přeskočí). Chůze celkem = `walkAt`
  - `LastLeg.costM` (+ po poli ke středu dílu – Úloha 11).
- **Výkon** (6. 12. 2026, vsi testovacího světa z výpisů 5. 12. – Cestice, Meandr, Niva, Průsmyk;
  mřížka chodců 102–130 tisíc buněk; měřeno při souběžné zátěži jiných běhů): `lastLegMap`
  35–56 ms, z paměti ≈ 1 ms (porovnání masky), `lastLegOf` + `walkAt` 0,01–0,03 ms na cíl,
  `networkFrom` 0,1–0,6 ms, `walkGraph` do 1,3 ms (`villageWalkGrid` sama 220–370 ms).
  Po zrychlení 7. 12. 2026 (přihrádky, rozepsaná cena kroku) `lastLegMap` 2,4–2,9× rychlejší
  (Cestice 53 → 20 ms, Suchdol 61 → 25 ms) a 36 z 80 map Cestic za rok z paměti (dřív 3)
  (building-paths.md – Výkon, Zrychlení chůze).
- **Nesouvislá síť:** cesty vsi nemusí tvořit jednu souvislou síť (Cestice 3 části grafu os,
  Průsmyk 2) – napojení na část bez dveří dá `walkAt` Infinity; řeší Vzdálenosti práce níž.
- **Testy:** `paths/__tests__/last-legs.test.ts` (plot a voda, svah nad 0,30 na mřížce
  `villageGrid`, pole jako celek, remízy, nedosažitelný cíl, pořadí cest),
  `paths/__tests__/network-walk.test.ts` (dvoje dveře, napojení uprostřed úseku, upravená cesta).

### Vzdálenosti práce po síti (Úloha 11, 6. 12. 2026)

Pravidlo 7 (building-paths.md – Chůze po síti): vzdálenosti práce se počítají ze sítě cest
a posledních kusů, ne z tras domácností (ty se do Úlohy 13 hledají dál – scéna a návštěvy je čtou).

- **Síť chůze vsi** (`villageWalkNet(state, day, landscape, obstacles, closed)` v `paths/village.ts`
  – vstupy; `walkNetOf` v `paths/walk-net.ts` – čistá): mřížka chodců (`villageWalkGrid`; za
  povodně z `withFloodedFords` – brody zavřené), mapa posledních kusů ze živých cest, graf os
  (`walkGraph([], { roads: withFloodedRoads(…), ground })`), dveře obydlí a rozestavěných obydlí
  (`walkDoors` – vchody `dwelling:` a `site:` z `villageEntrances`) a `fromDoors = networkFrom(…)`
  od všech dveří najednou. **Dům bez cesty** (Otázka 8 plánu): dveře se napojí posledním kusem
  z buněk do `ENTRANCE_REACH_M` od dveří (`lastLegOf`) a jeho cena se přičte k začátku chůze
  (`WalkStart.costM` v `networkFrom` i v chůzi po ose v témž úseku – `walkAt`); dveře u konce své
  cesty mají kus 0. **Ves bez cesty:** mapa posledních kusů ke dveřím – od dveří rovnou k cíli.
  Paměť podle stavu vsi (objektu – v dopočtu týž po celý kousek): otisk `walkKeyOf`, povodeň, den,
  krajina a vrstva překážek (`walkNets` – jedna síť na ves). Ne po krajinách: otisk nenese
  všechno, z čeho síť vzniká (opuštěné kusy cest, stadia dílů, pařezy jen počtem), a dvě vsi
  v jedné krajině (testy trhu a karavan) se stejným otiskem by v týž den dostaly síť té, která se
  počítala dřív – dopočet po dnech střídavě dával jiný stav než po kouscích (do 6. 12. 2026;
  test `dvě vsi v téže krajině…` v `network-walk-village.test.ts`).
- **Díl pole, čtverec sadu a vinice** (`measureWalkDistances`): celek (pole, sad, vinice) jako
  jeden cíl – buňky `squareCellsOf` (uvnitř i na hraně), `unitWalk` = `walkAt(fromDoors, napojení)`
  - poslední kus k vstupní buňce; díl = to + `groundWalkLength` od středu vstupní buňky ke středu
    dílu (`squareCenter`, půda s poli a za povodně bez brodů). Pole s cestou k okraji (Úloha 10)
    má vstup u konce té cesty (kus ≈ 0). Nejkratší z toho a dvou cest k dílu samému: `unitWalk`
    na buňky čtverce dílu + rovně ke středu, a `unitWalk` na buňku středu dílu
    (`cellsAround(grid, střed, 0)`) + zbytek rovně (oprava 7. 12. 2026 – building-paths.md, Výkon:
    vstup čtverce nejblíž síti u vody – úsečka z něj ke středu zavadí o vodu – `groundWalkLength`
    jde oklikou brodem, i když se k dílu dojde suchou nohou; Cestice díl 292 568 → 206 m). Díl,
    jehož střed nemá buňku v okně mřížky (`cellsAround` prázdné), = kratší z `beyondWalk` a cesty
    přes vstup celku v okně (oprava 7. 12. 2026 – dřív vyhrála cesta přes vstup celku, která
    uvnitř okna může vést oklikou: Soutok díl 1092 1 885 → 741 m). **Díl, kam mřížka chodců nedojde** (oprava 6. 12. 2026,
    návrh Clauda – building-paths.md, Díl za okrajem okna): okno mřížky sahá nejvýš
    `MAX_WINDOW_HALF_M` (650 m) od středu vsi – díl dál za ním nebo díl, ke kterému chůze vede
    mimo okno (kolem skal, přes brod za okrajem), dával Infinity (vsi testovacího světa 13–38 dílů,
    dřív dosažitelných). `beyondWalk(net, bod)` (`walk-net.ts`): od dveří po síti (`fromDoors.dist`)
    k bodu každé cesty nejbližšímu cíli vzdušnou čarou a odtud rovně (`straightWalkLength`
    v `walking.ts` – `groundWalkLength` s objížďkou přes brod z celé mapy, stěnou opevnění branou),
    nejkratší z cest (jako `walkingDistances`; dolní mez délka úsečky – přes všechny uzly sítě to
    bylo ≈ 270 přesných úseček na díl a 2,9 s roku Průsmyku, takhle ≈ 30 a 0,3 s); ves bez cesty
    rovně od dveří. Nedosažitelný jen díl za vodou
    bez brodu (za povodně bez mostu) → `FieldPart.unreachable`, čtverec bez vzdálenosti.
- **Voda, palivo, rudiště a hliniště** (`doorsTo(net, cells)`): jedna `networkFrom` od místa
  (poslední kus od místa k síti) pro všechny dveře + poslední kus ke dveřím. `Dwelling.waterWalkM`
  k místu pro vodu, `forestWalkM` k lesnímu místu (bez místa se smaže), `OreSite.walkM` (rudiště
  i hliniště) od dveří dílny – při výběru místa (`chooseDugSite`) dál po pevných cestách a rovně,
  s nejbližším přepočtem (nové rudiště mění otisk – týž den k němu vznikne cesta) po síti.
- **Seč luk** (`walkDistancesTo`): `unitWalk` z buňky bodu (`cellsAround(grid, bod, 0)`), mimo
  mřížku `beyondWalk`.
- **Nesouvislá síť** (návrh Clauda): cíl napojený na část sítě bez dveří (`walkAt` → Infinity) se
  dojde jako z domu bez cesty – od dveří posledním kusem k nejbližší buňce té části (mapa
  posledních kusů jen nad cestami části – `PartNet`, v síti chůze podle části) a dál po ní
  k napojení cíle; vzdálenost od nejbližších dveří (`networkFrom` ze všech dveří s jejich kusy
  k části). Části = souvislé uzly grafu po úsecích s konečnou cenou (`graphParts`; za povodně
  zavřený brod část rozdělí). U míst totéž pro dveře u jiné části než místo. Nedosažitelné i tak →
  `unreachable`.
- **Kdy:** otisk `walkKeyOf` denně, jiný otisk přepočítá trasy i vzdálenosti týž den (Otázka 9 –
  „ano, hned“); povodeň – přeměření v den, kdy voda přijde a opadne.
- **Testy:** `paths/__tests__/network-walk-village.test.ts` (díl = síť + kus + přes pole, nejbližší
  dveře a stadia, voda k místu pro vodu, palivo k lesnímu místu, nová cesta hned, nastěhování,
  seč luk, část sítě bez dveří, vcelku i po kouscích, díl mimo okno mřížky – po síti a rovně);
  povodeň `flood-fords.test.ts`.

### Místa bez stavění – stavby s cestou (Úloha 9, 6. 12. 2026)

Martin 5. 12. 2026 (building-paths.md – Rozhodnutí): rudiště u vody a místo, kde se nabírá voda
na pití, jsou stavby (místo pro vodu neviditelné), lesní místo u okraje lesa nejblíž vsi je
neviditelná stavba a posouvá se s okrajem lesa; ves má jedno místo pro vodu, nehýbe se (Otázka
6); hliniště je stavba s cestou jako rudiště (Otázka 7). Kód `paths/village-places.ts`.

- **Stav:** `VillageState.places?: VillagePlace[]` (`{ id, kind: 'water' | 'forest', x, z, day }`,
  id = nejvyšší + 1) a `placesKey?` – otisk posledního posouzení (`walkLayoutKey` + klíče rudišť
  a hlinišť). Rudiště a hliniště bez nového stavu – z `Workshop.oreSite` / `claySite`.
- **Klíče** (`villagePlacePoints` v `building-entrances.ts`): `water:<id>`, `forest:<id>`,
  `ore:<id obydlí>@<den výběru>`, `clay:<id obydlí>@<den výběru>` – ve `standingBuildingKeys`
  (držení cest) a přes `PathVillage.places` (`pathVillageOf`) ve `villageEntrances` jako hotový
  vchod (uzel u místa se při rozestupu křižovatek nehýbe, starší cesta končící u místa je
  připnutá).
- **Den** (`placesDay`, `afterWorkDay` hned po `finishConstructions`): posoudí se, jakmile ves má
  stojící stavbu, a pak jen s jiným `placesKey` – jinak nic nehledá. Mřížka `villageWalkGrid`,
  mapa posledních kusů (`lastLegMap`) ze živých cest; ves bez cesty z buněk kolem vchodů stojících
  staveb (`entranceMask`, Otázka 2 plánu). Chybí-li místo pro vodu / lesní místo, `placeSpot` –
  buňka s `PATH_WATER_SPOT` / `PATH_FOREST_EDGE` mimo stavby vsi (`Grid.village`) nejblíž vsi:
  nejkratší chůze od nejbližších dveří po síti a posledním kusem (`doorWalkOf(villageWalkNet(…))`
  v `walk-net.ts` – chůze po síti jednou pro každou buňku napojení), při shodě nejmenší cena mapy
  (poslední kus), pak nižší index; místo je střed buňky. Do opravy 6. 12. 2026 jen nejmenší cena
  mapy – kus od kterékoli buňky sítě, i od dlouhé zemské stezky, takže místo padlo daleko od domů.
  Místo pro vodu se pak nehýbe. Lesní
  místo: `movedForestSpot` – nové místo jen, když je nejbližší okraj dál než `FOREST_PLACE.moveM`
  (50 m, `rules-roads.ts`, návrh Clauda) a do `moveM` od místa není žádný stejně blízký okraj
  (nehoupe se mezi rovnocennými); posun = nové id, starý záznam pryč. S chůzí od dveří se lesní
  místo posune i tehdy, když nová cesta přiblíží domům jiný okraj lesa dál než `moveM` (např.
  cesta k vodě kolem domů ve vsi bez cest u domů) – odbočka k novému místu ho pak drží (kus od
  sítě ≈ 0), stará zarůstá; zpět se nehoupe. K místu, rudišti
  a hliništi bez živé cesty do `ROAD_ANCHORS.entranceM`: poslední kus od buněk kolem bodu
  (`cellsAround`) po `toward` k síti → `formRoad` vyšlapaná od bodu místa s napojením do
  `ATTACH_M`, `to` = klíč místa (nic se nestaví – plná od prvního dne); ves bez cesty – k vchodu
  nejbližší stojící stavby s `from`. Po každé nové cestě se mapa přepočítá (další místo se
  napojí i na ni), nakonec `refreshJunctions`. Nedosažitelné místo – bez cesty, zkusí se znovu
  s jiným otiskem.
- **Zánik:** posunuté lesní místo a vyčerpané ložisko (`oreSitesUsed`, další rudiště má jiný
  den) klíč ztratí – odbočka zarůstá jako cesta ke stržené stavbě (`heldRoadIds`).
- **Převod** `village-places` (`withVillagePlaces`, jen při načtení): napřed cesta končící do
  `ROAD_ANCHORS.goalM` od rudiště / hliniště dostane jeho klíč; pak místo pro vodu a lesní místo
  na konci živé cesty (ne stopy stavby) do `goalM` od suchého břehu / okraje lesa – víc takových
  → nejkratší chůze od dveří k nejbližší buňce místa (`doorWalkOf`), pak nejmenší cena mapy,
  remíza nižší id cesty; místo v bodě konce, klíč do
  volného pole – začátek osy `to`, konec osy `from` (kus u místa si ho nechá i po rozdělení).
  Bez takové cesty místo podle `placeSpot` bez cesty (pravidlo 5 – převod cestu nedostaví; dostane
  ji `placesDay` až s jiným otiskem mapy – převod nastaví `placesKey`). Ves bez stojící stavby
  a ves s `places` – týž objekt. **Vsi převedené před opravou 6. 12. 2026** (lesní místo na konci
  vzdálené cesty, 500–1000 m od středu vsi): nový převod není – s dalším posouzením míst (jiný
  `placesKey`) `movedForestSpot` najde okraj nejblíž domům dál než `moveM` a lesní místo posune
  (výpisy 5. 12. převedené starým převodem – totéž místo jako s novým převodem po prvním dni)
  (nové id, odbočka k novému místu), stará cesta ztratí klíč a zarůstá jako cesta ke stržené
  stavbě. Posouzení přijde hned další den – `WALK_VERSION` `routes-v15` změní otisk mapy a tím
  `placesKey`. Totéž hned po převodu: převod vybírá jen z konců dnešních cest, a když je okraj
  nejblíž domům jinde (dál než `moveM`), první den se lesní místo posune (vsi testovacího světa
  Cestice, Meandr, Poříčí, Průsmyk, Suchdol). Místo pro vodu se nehýbe – na vsích testovacího
  světa leží 119–186 m od středu vsi.
- **Výkon:** posouzení = `villageWalkGrid` + `lastLegMap` (≈ 0,3–0,4 s na vsích testovacího
  světa) jen se změnou otisku mapy (nejvýš jednou za měsíc) nebo nového rudiště.
- **Testy:** `paths/__tests__/village-places.test.ts` (`placeSpot` – chůzí, ne vzdušnou čarou,
  remíza, stavby vsi, s chůzí od dveří; `movedForestSpot` – malé a velké ustoupení, rovnocenné
  okraje), `paths/__tests__/village-places-village.test.ts` (založení s cestou u vody nejbližší
  vsi, nehýbe se, lesní místo u okraje nejblíž domům – ne u konce cesty podél lesa, lesní místo
  30 a 80 m, rudiště a hliniště, převod – i konec cesty nejblíž domům, idempotence, vcelku
  i po kouscích).
- **Sdílené s cestami k polím** (`field-roads.ts`): `legOf` (poslední kus z buněk cíle), `legRoad`
  (vyšlapaná cesta po posledním kusu s klíčem `to`, ves bez cesty k vchodu nejbližší stavby
  s `from`), `liveRoads`, `networkOf`, `isPlaceKey`.

### Cesta k okraji vzdáleného pole, sadu a vinice (Úloha 10, 6. 12. 2026)

Martin 5. 12. 2026 (building-paths.md – Rozhodnutí): „Pokud bude pole, sad či vinice dál od vsi,
ať vede cesta k nejbližšímu okraji takového pole“; „ano, 50 m“ – celek je „dál od vsi“, když je
poslední kus chůze od sítě k jeho nejbližšímu okraji delší než `FIELD_ROAD.minM` (50 m,
`rules-roads.ts`). Kód `paths/field-roads.ts`.

- **Stav:** `Field.roadDone?`, `Orchard.roadDone?`, `Vineyard.roadDone?` (`true`) – celek už se
  posoudil (jednou). Klíče `field:<id>`, `orchard:<id>`, `vineyard:<id>` (`fieldRoadKeys`
  v `building-entrances.ts`) jsou ve `standingBuildingKeys` jen u celků s `roadDone`, pole jen
  s aspoň jedním dílem – zrušené založení (`dropSite` smaže díly `founding`), pole, ze kterého díly
  vypadly, a zbouraný či vrácený sad nebo vinice klíč nemají a cesta k nim zarůstá (Pravidlo 3).
  Místa (`hasStandingBuilding`) celky nepočítají.
- **Den** (`fieldRoadsDay`, `afterWorkDay` hned po `siteRoadsDay`, před `finishConstructions` –
  cestu má i pole založené za den): celek bez `roadDone`, jehož stavba (`field` – `fieldId`,
  `orchard` – `orchardId`, `vineyard` – `vineyardId`) má `done > 0`, dostane `roadDone`. Mapa
  posledních kusů (`lastLegMap`) ze živých cest, ves bez cesty z vchodů stojících staveb (jako
  místa); buňky celku `squareCellsOf` (uvnitř i na hraně) → `legOf` – buňka s nejmenší cenou je
  nejbližší okraj. `costM > FIELD_ROAD.minM` → `legRoad` od okraje po buňkách kusu k síti
  (napojení do `ATTACH_M`), `to` = klíč celku, rovnou plná. Bližší a nedosažitelný celek ani ves
  bez cesty a stojící stavby cestu nedostane. Po každé nové cestě se mapa přepočítá, nakonec
  `refreshJunctions`.
- **Sloučení polí** (`mergeFields`): `roadDone` sloučeného pole a klíč jeho cesty přejdou na pole
  `into` – cesta vede dál k témuž poli.
- **Převod** `field-roads` (`withFieldRoads`, jen při načtení): celky, na kterých se už pracovalo
  (díl ne `founding` nebo s `foundingDone`, čtverec vysazený nebo sázený), dostanou `roadDone` –
  cestu převod nedostaví (pravidlo 5); celek bez práce ji dostane prvním dnem zakládání. Živá
  cesta (ne stopa stavby) končící do `ROAD_ANCHORS.goalM` od buňky celku dostane jeho klíč
  (nejbližší konec, remíza nižší id; začátek osy `to`, konec `from`, jen do volného pole), když je
  celek i bez té cesty dál než `FIELD_ROAD.minM` od sítě (návrh Clauda – k poli za humny nová
  pravidla cestu nevedou, stará cesta k němu zarůstá). Ves bez celku s prací bez `roadDone` – týž
  objekt.
- **Na vsích testovacího světa** (výpisy 5. 12. 2026, 7 vsí): převod dal klíč 13 stávajícím cestám
  k polím (0–4 na ves), za rok dopočtu 2 nové cesty k nově zakládaným polím (189 a 231 m).
- **Testy:** `paths/__tests__/field-roads.test.ts` (vzdálené pole prvním dnem zakládání, pole za
  humny, zrušené pole zarůstá, sad prvním dnem výsadby, sloučení polí, převod s klíčem a bez,
  vcelku i po kouscích).

### Bez tras domácností (Úloha 13, 6. 12. 2026)

Pravidlo 7 (building-paths.md – „Poslední kus se spočítá jednou pro každý cíl, ne pro každou
domácnost“): hledání tras pro každou domácnost (síť pěšin se sléváním, pořadím domácností a dvěma
koly) se v simulaci nevolá a trasy se neukládají. `VillageRoutes` = `{ day, key, placesKey?,
reach?, visits? }` (`types/types-routes.ts`) – den přepočtu, otisk mapy chůze, otisk obsazenosti,
dosah a návštěvy staveb.

- **Návštěvy staveb** (`villageVisits` a `villageReach` v `paths/village.ts`, čisté `visitReach`
  a `visitTrips` v `paths/network-visits.ts`; abandonment.md – Opuštěné stavby): skupiny cest stálé
  části (`stableTrips` – `households`, `tripGroups` nad mřížkou chodců, bez práce dne a pastvy) –
  cesty za den ke stavbě (`TripGroup.visit` – hřbitov, modla, svatyně, ohrada) = součet vah
  domácností (první skupina k témuž cíli, na setiny) v dosahu; stavba s někým v dosahu je
  v seznamu i s nulou. **Dosah** (`VillageRoutes.reach` – klíč stavby → obydlí, jejichž dveře
  k vchodu stavby dojdou po síti a posledním kusem, `doorsTo`, i k části sítě bez dveří, a váha
  je aspoň `MIN_TRIP`) se počítá jen se změnou otisku mapy nad vsí, kde je každé hotové obydlí
  obydlené a ohrada se zvířaty (`establishedVillage`), za povodně jako bez ní, a ukládá se – jako
  dřív existence uložených tras (dosah jen v paměti závisel na tom, kdy se spočítal, a dopočet po
  kouscích dával jiný stav). Obsazenost (`routePlacesKey`) a 1. den v měsíci návštěvy jen převáží
  (mřížka z paměti po krajinách `visitGrids`, bez ní nová – váhy berou jen průchodnost).
  Obsazenost (`routePlacesKey`) a 1. den v měsíci návštěvy jen převáží (skupiny nad mřížkou z paměti
  nebo novou – týž výsledek). Sčet cest (`settleVillageRoads`) je přičítá × dny (`accrueVisits`).
- **Provoz cest pěších** (`Road.traffic` – roční kontrola 1. 11., `updateRoads`): bez uložených tras
  se provoz z provozního pole nedá číst – provoz ze sítě (návrh Clauda; do 6. 12. 2026 nezapojený,
  dopočet po kouscích s ním dával jiný stav – příčina byla paměť sítě chůze po krajinách, viz Síť
  chůze vsi): stálé cesty
  domácností s pochůzkami (voda k místu pro vodu, dřevo k lesnímu místu; bez místa k nejbližší
  vodě či okraji lesa) po síti (`villageRoadTraffic` → `networkRoadTraffic`): Dijkstra po grafu os
  od napojení cíle s předchůdci, každá domácnost od napojení dveří po předchůdcích; provoz cesty =
  metry chůze cest za den po její ose ÷ délka osy (na setiny). Dřevo daleko úměrně méně (`nearCost`
  ÷ chůze, jako dřív `TripGroup.scale`). Čte ho správce (vylepšení a vozová cesta –
  `roadUpgradeSavedPerYear`, `trafficOf`).
- **Výstupy vsi** (`villageExits` v `war/patrol-steward.ts` – hlídky správce při moru): hotové
  zemské stezky, pak živé cesty vsi končící u kraje mapy (`edgeDirectionAt`), jeden výstup na
  směr (návrh Clauda – k sousedům vede jen zemská stezka, building-paths.md – Pravidlo 2; dřív kotvy
  `edge:*` uložených tras, které od tras bez práce dne nevznikaly).
- **Kotvy cest** (`roadAnchors(state, landscape)` – konce cesty v panelu a kronice): vchody staveb
  a místa bez stavění (`villageEntrances` – voda `water` / `water:river`, lesní místo `wood`,
  rudiště `ore`, hliniště `clay`), volné konce cest k okraji pole, sadu a vinice (`Road.to`), kraj
  mapy – ne konce uložených tras.
- **Převod `walk-network`** (`withoutStoredRoutes`, konec `VILLAGE_MIGRATIONS`): ves s trasami
  dostane návštěvy z uložených tras (součet `trips` tras s `visit` – jako je dosud sčítal sčet cest,
  žádná mezera v návštěvách), trasy a starý otisk `walkDistanceKey` se smažou; další den
  (`WALK_VERSION` `routes-v16`) přepočet spočítá návštěvy ze sítě. Idempotentní bez příznaku.
- **Scéna a pohled**: `SceneVillage.routes`, klíč tras v dotazu (`routesKey`) a jeho doplňování
  zmizely – klient drží jen síť chůze (`walkNetKey`, `keepSceneData`).
- **Pryč**: paths/routes.ts (kódování tras), paths/route-paths.ts, paths/traffic-field.ts,
  stálá síť (computeStableNetwork, stableRouteWeights), převážení (reweighRoutes, mřížka
  WEIGHT_GRIDS), withRoutes v `updateVillage`, villagePathNetwork a jeho paměť, fenceLayoutKey. **Zůstává** síť pěšin `computePathNetwork` (hledání tras domácností, `PathNetwork`
  s trasami a návštěvami) jen pro vývojovou teplotní mapu a testy průchodnosti – smazání i s testy
  je další krok (plán, Úloha 13 – Zbývá).
- Testy: `paths/__tests__/network-visits.test.ts` (návštěvy, výstupy, provoz cest),
  `walk-key.test.ts` (otisk mapy chůze, převod).

### Postavy ve scéně po síti (Úloha 12, 6. 12. 2026)

Pravidlo 7 (building-paths.md – trasy postav ve scéně se počítají ze sítě cest a posledního kusu)
a paths.md – Jedno rozhodnutí: mapu posledních kusů počítá server, prohlížeč z ní jen skládá trasu.

- **Server** (`paths/walk-net-scene.ts` – `walkNetFieldOf(state, day, landscape, obstacles)`): z sítě
  chůze vsi (`villageWalkNet` – táž mřížka chodců, mapa posledních kusů a cesty jako vzdálenosti
  práce) `WalkNetField { key, window, field, entries, places? }` – `field` = směry posledních kusů
  po buňkách okna (`encodeLegField` v `last-legs.ts`: 4 bity na buňku – směr 0–7 v `NEIGHBOURS_8`,
  síť 8, nedosažitelná 9; po řádcích, opakování zkrácená, vlastní base64 – deterministická vrstva),
  buňky dál od sítě než `SCENE_LEG_MAX_M` (100 m) jako nedosažitelné (návrh Clauda – velikost dat;
  na díl velkého pole přes vstup celku, k poli dál než `FIELD_ROAD.minM` vede cesta); `entries` =
  vstupní buňka pole, sadu a vinice (`lastLegOf` z buněk `squareCellsOf` – jako vzdálenosti práce);
  `places` = místo pro vodu a lesní místo. Klíč `walkNetFieldKey` = `walkLayoutKey` (jinak
  `walkKeyOf`) + povodeň. Ves bez obydlí nebo bez živé cesty null. Web: `sceneWalkNet`
  (`lib/scene-routes.ts`, v paměti podle krajiny a klíče – mřížka se nestaví každý den) do
  `SceneVillage.walkNet` jen v pohledu hráče (`VillageViewContext.walkNet` z `lib/village.ts`).
- **Prohlížeč** (`legWalker(net, roads, ground, unitAt)` v `path-router.ts`): `decodeLegField` až při
  prvním dotazu; `route(a, b)`: buňka bodu (nebo nejbližší dosažitelná do 2 buněk – dveře u stěny
  domu), poslední kus po směrech `legCells` (body jen v ohybech) k buňce sítě, napojení
  `nearestRoadAttach` (živé cesty, za povodně `withFloodedRoads`), po grafu os `networkRoute`
  (`network-walk.ts` – Dijkstra s předchůdci po `walkGraph([], { roads, ground })`, cena jako
  `walkAt`; napojení v témž úseku rovnou po ose) a posledním kusem cíle obráceně. Bod v celku
  (`unitAt` – čtverce polí, sadů a vinic ze `SceneVillage`, `sceneUnits` v `path-renderer.ts`)
  zkusí i vstupní buňku celku a dál rovně přes celek – kratší z obou (jako díl v simulaci). Kusy
  mimo síť tempem 1, po síti tempo z ceny (`sceneWalk`), `walkLength` z téže trasy. **Krátký pohyb**
  (návrh Clauda): rovně nejvýš tak daleko jako oba kusy mimo síť → `route` null, jde se rovně
  (`straightRoute`). **Bod, odkud mřížka k síti nedojde** (mimo okno, kus nad `SCENE_LEG_MAX_M`;
  building-paths.md – Díl za okrajem okna): po síti k bodu každé cesty nejbližšímu bodu
  (`nearestRoadAttach` po cestách) a rovně, nejkratší z cest (dolní mez – délky kusů mimo síť);
  oba body mimo mapu, jiná část sítě nebo bez sítě chůze (ves bez cesty, data ještě nedošla): po
  pevných cestách a rovně (`walkingRoute` nad `walkGraph` jen z cest – odhad jako před chůzí po
  síti).
  `errand(id, kind)` = místo pro vodu / lesní místo (dřív konec pěšiny domácnosti). Uložené trasy
  (`SceneVillage.routes`) scéna nečte – výběr uložené trasy domácnosti i čáry tras pro chodce pryč.
  `VillagePaths.updateWalker` staví chodce jen se změnou klíče sítě, `roadsKey`, povodně nebo
  čtverců celků – scéna mimo změnu nekreslí.
- **Doručení** (web-ui.md): `walkNetKey` v dotazu (`knownSceneData`, `parseKnownSceneData` – nejvýš
  200 znaků), server při shodě pošle `{ key, field: null }`, klient drží poslední (`keepSceneData`,
  zahozená data `lostSceneData`).
- **Měření** (vsi testovacího světa z výpisů 5. 12., 400 dotazů ode dveří k dílům a vodě, zátěž
  jiných běhů 22–34 – čísla hrubá): data pro postavy před (`routes`) 12,7–29,2 kB → po (`walkNet`)
  4,4–21,3 kB (Cestice 26,3 → 21,2, Meandr 19,6 → 13,4, Niva 12,7 → 4,4, Poříčí 17,9 → 11,8,
  Průsmyk 25,3 → 21,3, Soutok 18,2 → 11,6, Suchdol 29,2 → 5,6 kB; bez meze kusu 52–97 kB);
  skládání tras v prohlížeči (nový chodec + 400 dotazů `route` a `walkLength`) před 39–103 ms →
  po 10–21 ms (0,03–0,05 ms na dotaz; dekódování pole a graf v tom); server `walkNetFieldOf` 47–78 ms
  se sítí chůze v paměti (bez ní + mřížka chodců 220–370 ms – jen se změnou otisku).
- **Testy:** `last-legs.test.ts` (kódování – dekódování, `legCells`), `network-walk.test.ts`
  (`networkRoute`), `path-router.test.ts` (dveře → síť → poslední kus kolem plotu, vstup pole,
  bod mimo okno, krátký pohyb, pochůzka k místům), `scene-routes.test.ts` (walkNet jen se změnou
  otisku), `village-input.test.ts` (`walkNetKey`).

### Kácení a odhady chůze po síti (Úloha 14, 6. 12. 2026)

Pravidlo 6 (building-paths.md – kácení je poslední kus) a lesní místo i pro klády (Martin 5. 12.
2026: lesní místo u okraje lesa nejblíž vsi „dříví na topení i klády pro stavbu“).

- **Odhad chůze** `villageNetWalk(state, day, landscape, obstacles): Walk` (`paths/village.ts`,
  dřív jen po pevných cestách): síť chůze vsi (`villageWalkNet` bez
  povodně – odhad jako dřív bez ní) až při první chůzi, z ní `pointWalk(net, from, targets)`
  (`walk-net.ts`) – z bodu posledním kusem k síti (buňky do `ENTRANCE_REACH_M`; bod na síti –
  dveře, staveniště s cestou – kus ≈ 0, bod mimo síť – cena u kurzoru před umístěním – jako dům
  bez cesty, Otázka 8), `networkFrom` od napojení a k cíli `walkAt` + jeho poslední kus (buňka cíle
  `cellsAround(grid, bod, 0)`). Cíl, kam mřížka nedojde nebo jehož napojení leží na části sítě, kam
  se z bodu nedojde, po síti a rovně (`beyondWalk` – společné `beyondFrom`); bod mimo mřížku a ves
  bez cesty rovně (`straightWalkLength`); ves bez obydlí `roadWalk` jako dřív. Podpis `Walk` beze
  změny, navíc volitelné `Walk.forest` (`ForestSpot` – bod lesního místa a chůze od něj).
- **Kdo ho volá:** plány dřeva staveb (`build-intent.ts` – obydlí, dílny, ohrady, humna, molo,
  mosty, cesty, stezka, kostel; `simulate-build.ts` – stavby vsi bez hráče), use-casy opevnění
  (`application/*fortification*.ts`), rudiště a hliniště (`smith-supply.ts` – výběr místa a uhlí
  ke kováři `charcoalDeliveries`), milíř (`crafts.ts` – `kiln.walkM`), náplav (`pannerWalk`),
  rádla a výcvik volů (`husbandry.ts`), pohled na ves (`village-view-roads.ts`, `fort-view.ts`,
  `panel-options.ts` – cena vylepšení cest, opevnění a stezky jako na serveru) přes `viewNetWalk`
  (`apps/web/lib/scene-routes.ts` – síť chůze v paměti procesu podle krajiny a otisku mapy
  `walkKeyOf`, volitelný zdroj sítě `villageNetWalk`; mřížka chodců 220–370 ms se nestaví
  s každým pohledem). Prohlížeč u kurzoru
  dál `placementWalk` (`roadWalk` po pevných cestách – odhad, síť chůze v prohlížeči není).
- **Klády od lesního místa** (`planWoodFrom` v `forest/wood.ts`): klády, které hromada nedá (ani
  stromy z vyklízené plochy – ty jdou na hromadu beze změny), se kácí z nejbližších dospělých
  stromů k lesnímu místu (`nearestMatureTrees(…, walk.forest.at, …)`), vzdálenost stromu = chůze od
  staveniště po síti k lesnímu místu + od místa do lesa ke stromu (`forestFellings`). Chůze od
  místa: `placeWalk(net, místo, stromy)` – mapa posledních kusů od buněk místa (jedno hledání po
  mřížce chodců pro místo, v síti chůze `VillageWalkNet.placeMaps` podle bodu místa – síť je
  v paměti podle otisku a dne), strom mimo mřížku rovně. Ves bez lesního místa, staveniště, odkud
  se k místu nedojde, nebo strom, ke kterému se od místa nedojde – nejbližší stromy ke staveništi
  jako dřív (chůze po síti). Duby modly a svatyně (`planSacredWood`) dál nejbližší ke staveništi
  (rostou jen v lese krajiny), chůze po síti.
- **Testy:** `forest/__tests__/wood.test.ts` (klády od lesního místa – stromy nejblíž místu,
  vzdálenost síť + od místa; ves bez místa jako dřív; kácení na pozemku stavby beze změny),
  `paths/__tests__/network-walk-village.test.ts` (cena u kurzoru – kus k síti, síť a poslední kus;
  bod mimo okno), `application/__tests__/villages.test.ts` (nové obydlí – stromy od lesního místa),
  `crafts/__tests__/panning.test.ts` (náplav podle chůze po síti v den výběru).
