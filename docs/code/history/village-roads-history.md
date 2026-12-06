# Ves – cesty: historie (do 5. 12. 2026)

Popis kódu, který zmizel s plánem cest ke stavbám (building-paths.md; plán
2026-12-05-building-paths – Úloha 7: úklid mrtvého kódu). Cesty dnes vznikají se stavbami
(`docs/code/village-roads.md` – Cesta ke stavbě), z chůze ne, a síť se neuklízí. Jména
v backtickách tu odkazují na kód, který už neexistuje.

## Roční úklid sítě (bod Pevné cesty a stromy u nich)

- Roční kontrola 1. 11. dřív po vzniku cest uklízela síť:
  k pevné cestě a ta se v rozcestí rozdělí – `splitRoad`, osa se jinak nikdy nemění) → do 5. 12. 2026 roční úklid sítě `tidyRoads` (dnes ho simulace nevolá – jen převod `withRoadsV2`
  a přestavba sítě; falešná rozcestí po zarostlé odbočce spojí měsíční kontrola, bod **Měsíční
  kontrola cest**): **falešná rozcestí** (uzel jen se dvěma úseky stejného stupně, bez
  rozdílného vylepšení) se spojí (`mergeRoadChains` – i po dokončení vylepšení ve
  `finishConstructions`, starší vsi při načtení `withMergedRoads` v `updateVillage`; id a den
  vzniku staršího, roads.md – Úseky a rozcestí; dva úseky mezi stejnými uzly do okruhu ne,
  nejrovnější pokračování první) → **souběžné cesty** (do 12 m stejným směrem) se sloučí (`mergeParallelRoads` – kus
  slabší cesty souběžný aspoň 25 m se vyřízne; vozová jen se souběžnou silnější vozovou a jen když
  konec, který by zmizel, leží do `WAGON_MERGE.endM` od osy silnější vozové – `wagonCutKeepsEnds`;
  u vozové jsou silnější i partner jen úseky mimo stavby (`roadsInWork`) – rozestavěná vozová ne,
  paths.md – Zdvojená vozová cesta; zemní práce vyříznutého kusu zůstanou terénem), `removeBraids` – copánek přes 1–2 mezilehlé uzly
  (`ringBraid`, jen se stavbami vsi `SpotContext.buildings` – níž) a copánek mezi stejnými uzly do
  25 m: zmizí oklika; vše v `tidyRoads`) → **díry** (volný konec do 12 m od jiného
  úseku, který není u konce trasy roční sítě – brány, cíle) se napojí (`joinRoadGaps`, starší
  vsi jednou při načtení `withRoadsV2`) a určí se skutečné volné

## Pahýl a výkon po Úloze 15 (24. 10. 2026)

- **Po Úloze 15 – pahýl a výkon** (24. 10. 2026, Claude Opus 5.5): zbytek upravené nebo vozové
  cesty kratší než `ROAD_STUB.remnantM` (30 m) s koncem mimo kotvu zmizí v úklidu (`stubAction`
  v `paths/roads-stubs.ts`; vozové cesty pahýly řeší také, okruhy dál ne), delší zarůstá.
  Zrychlení `roadsMonth` (profil `--cpu-prof`, 2 roky Vlkova): 56 % času dělala neprůchodná
  plocha `villageBlockedAt` – mezipaměť měla klíč `state.walkLayoutKey` se stadii dílů, takže
  se přepočítávala skoro každý měsíc. Klíč jsou teď jen části rozložení, které dělají neprůchodné
  (`walkLayoutParts` – obydlí, staveniště, hřbitovy, posvátná místa, ohrady, milíře, humna)
  a zemní práce; výpočet pouští `villageGrid` bez polí, sadů, lesa a cest (jen zdražují). Druhá
  byla `wearRoadDue` – blízkost vzorků čar k cestám (`eachWearRun`) se počítá líně jen u vzorků,
  na kterých záleží, a čára bez vyšlapaného vzorku mimo cestu se přeskočí (dá totéž);
  `axisDistance` má číselné kyblíky a vzdálenost bez objektu. Mezipaměti po čarách nepomohly –
  trasy se přepočítají skoro každý měsíc. Determinismus: klíč pokrývá všechny vstupy plochy,
  dopočet po kouscích (`wear-village.test.ts`) beze změny. Vlkov 10 let: `roadsMonth` Ø 48 →
  14,4 ms (mez 5 ms – **pořád mimo**: zbytek je úklid sítě, křižovatky, provozní pole a čáry
  tras pro nové trasy), pahýly 0, konce mimo kotvu 0, cesty 28, křižovatky 13, nová id 68,
  dopočet 178,9 s proti základu `439338f8` 156,8 s (+14 %, souběžně, load 49 → 6). Podíl cest
  (profil 10 let obou verzí souběžně, kroky `simulateDay`): kroky cest (`refreshWalkDistances`
  s trasami, `roadFieldsDay`, `roadsMonth`, `roadsDay`) 124,1 s proti 115,6 s v základu, tedy
  **cesty + 8,5 s (≈ 4 % dopočtu)**: chůze a trasy + 4,9 s, `roadFieldsDay` + 2,8 s, `roadsMonth`
  - 2,2 s (v základu není), `roadsDay` − 1,5 s; celkem v tom běhu 220,8 s obě verze (load až 57),
    ostatní kroky − 8,3 s (`work` − 7,2 s – ves se v obou verzích vyvíjí jinak). Zbytek rozdílu
    mimo profil je mimo cesty (koně, rod vojvody, žně) a šum zatíženého stroje.

## Převod, přestavba a oprava sítě (23.–26. 10. 2026)

- **Převod starých vsí (Úloha 14, Martin 23. 10. 2026: jednou a idempotentně):** `withRoadsV2(state,
landscape, obstacles)` v `paths/roads-v2.ts`, `updateVillage` ho volá po `withRoutes` (kotvy z tras).
  Starší ves bez `roads.v2` dostane hned `tidyRoadsNow` (`roads.ts`, týž úklid jako měsíční
  `tidyMonth` bez ohledu na `tidyKey`: souběžné cesty, copánky, díry, spojení, pahýly, cesty k
  vchodům, křižovatky; bez tras jen `tidyRoads` bez kotev), smažou se stará pole `LegacyRoadFields`
  (`candidates`, `endsChecked`, `parallelsChecked` – typy jen pro převody)
  a nastaví se `v2` (nová ves ho má z `emptyRoads`). Upravené a vozové cesty zůstanou, nepoužívané
  bledne dál (`withRoadCondition`). `cutEnds` a `cartCandidates` zůstávají – pořád je čte a píše
  úklid a převzetí vyšlapaných cest vozy. Ves bez cest a ves s `v2` vrací týž objekt. Test
  `roads-v2.test.ts`.
- **Jednorázová přestavba sítě (Úloha R1, Martin 24. 10. 2026 – varianta A):** `withRoadsRebuilt(state,
landscape, obstacles)` v `paths/roads-rebuild.ts`; `updateVillage` volá po `withRoadsV2` jeho
  kroky `withRoadsRebuiltSteps` (port `Pause` mezi průchody a kolem přepočtu
  vozových cest, generátor `rebuildRoadsSteps`). `roads.rebuilt` je verze přestavby
  (`ROAD_REBUILD.version`, 26. 10. 2026 verze 2 – paths.md, Jednorázová přestavba podle nových
  pravidel): přestaví se ves s `roads.v2`, s trasami a s nižší nebo chybějící verzí (nová ves má
  aktuální z `emptyRoads`); po přestavbě se smaže `repaired` / `repairFailed`, takže oprava
  (`withRoadsRepaired`, volá se hned po ní) proběhne znovu. Výjimka v přestavbě → klon vstupu
  s `rebuilt` a `rebuildFailed` = verze (stará síť zůstane, příště se nezkouší). Čistá
  `rebuildRoads`: `seedWear` (vyšlapanost z `trafficField(routes).cells` × `ROAD_REBUILD.seedDays`,
  max se stávající), zahodí úseky mimo pevné (`Construction.roadIds`, úseky nehotových stezek,
  vozové úseky na ose rozestavěných zemních prací – do `BUILDING_M` 1 m, opuštěné) a `junctions`,
  pak průchody `rebuildRoadsPass` (`roads.ts` – `roadsMonthRun` s `tidyKey` smazaným) → v 1.
  průchodu `patchAxes` (nepokryté kusy starých os hotových stezek přes `formRoad`; kus vozové
  vrátí jako upravený) → `transferUpgrades` (podíl délky do `nearM` od starých
  upravených / vyježděných / průsekových os, `shareNear`) → `restoreTrails` (`trailAxisRoads`,
  záložně s `trodden = true` a úpravou vyšlapaných úseků na ose) → `relinkTrees` (stromy bez místa
  k nejbližšímu úseku do `ROAD_TREES.offsetM.to + nearM`) a `relinkApples` → `lineRoads(all)` →
  `refreshWalkDistances` (nové trasy); konec, když se `networkOf` (osy živých úseků a středy
  křižovatek bez id) nezmění, nejvýš `ROAD_REBUILD.passes`. Nové úseky opuštěné v průchodu
  (id ≥ původní `nextId`) se smažou – kromě obejitých kusů vozových cest. **Vozové cesty (R2):** po
  ustálení `patchAxes` vrátí kusy starých vozových os dál než `nearM` od sítě a aspoň
  `ROAD_REBUILD.wagonPatchM` dlouhé, pak `rebuildWagonRoads` (`village/roads/wagon-rebuild.ts`): staré
  hotové zemní práce dostanou `RoadEarthwork.abandonedDay` (terén zůstává – `terrainEditsOf`,
  `villageBlockedAt` je berou dál; `chainEarthwork` a `WagonPlanEarthwork.abandoned` je
  přeskočí), řetězy `roadChains` s podílem ≥ `share` do `nearM` od starých vozových os (bez
  vozových úseků a úseků v práci) se upraví a naplánují `planWagonRoad(wagonPlanInputOf(…))`;
  hotový plán zapíše `buildWagonRoadNow` (`wagon-road.ts` – zemní práce bez stavby, všechny
  `pieces` s `builtDay` = den přestavby, `buildPiece` – `addWagonRoad`, kácení, klády –, pak
  `absorbParallelRoads` a `abandonBypassed` jako `wagonRoadsDay`). Výsledek a počet průchodů
  v nepovinném `RebuildReport` (parametr `report` – testy a měření). Řetěz pod podílem: kusy jeho
  osy (`chainPoints`) u staré vozové osy souvisle aspoň `wagonPatchM` (`nearStretches`) se naplánují
  samy – `planWagonRoad` s `roads: [kus]` (syntetický upravený úsek id −1, řetěz je jen on),
  `buildWagonRoadNow` geometricky (`absorbParallelRoads` vyřízne starou cestu pod ním), zbytky
  napojí další ustálení. `patchAxes` napojuje konce vrácených kusů do `ROAD_JOIN.gapM` (12 m). Průchody dostanou `rebuildRoadsPass(…, RebuildHints)` → `roadsMonthRun` →
  `tidyMonth` → `rebuildJunctionHints` (`roads.ts`): úsek u staré vozové osy (`wagon`) má pro
  křižovatku šířku `ROAD_LAND.widthM.wagon` (`JunctionRoads.width`; práh živosti `asBuilt` odpadl
  1. 11. 2026 – ramenem je každý neopuštěný úsek), úseky stezek jsou `JunctionRoads.loose` (uzel při rozestupu nedrží,
     spojka se smí sloučit – stezka se znovu najde), takže křižovatky s budoucím vozovým ramenem se
     odsunou či sloučí předem. Po `patchAxes` vozových os se síť ustálí znovu (`settle(futureWagon)`
     – vrácený kus se napojí do uzlu u křižovatky, Vlkov J1130 5,9 m) a teprve pak se přepočítají
     vozové. Pak znovu průchody až do ustálení. Kronika se vrátí na původní délku, `flushWear` na
     konci.
     Pozor: vznik cesty (`commitDraft`) nahradí `state.roads` kopií – po průchodu číst znovu ze stavu.
     `trailAxisRoads` (`trail-axis.ts`) bere křižovatky jako jeden uzel (`junctions`, konce ramen
     nejblíž středu) – `restoredTrailPieces` je předává. Test
     `roads-rebuild.test.ts` (i syntetická ves s hotovou, nepoužitou a rozestavěnou vozovou cestou);
     měření Vlkova ve scratchpadu (`diag-rebuild/metrics.mts`). Scéna: `SceneEarthwork.abandonedYears`
     (`sceneEarthworks`) – svahy i lem opuštěné zemní práce zarostou za `SLOPE_LOOK.wildYears`
     (`slopeLattice`), opuštěná ustoupí živé zemní práci v dosahu svahů (`SlopeContext.live`) a živá
     na opuštěnou nenavazuje (konec se vytrácí).
- **Jednorázová oprava sítě (Martin 25. 10. 2026 – „ty cesty pořád zlobí“, hřbitov ve Vlkově):**
  `withRoadsRepaired` / `withRoadsRepairedSteps` (`paths/roads-repair.ts`) při načtení po přestavbě
  (`update-village.ts` – `withPauses`, port `Pause` mezi kroky), příznak `VillageRoads.repaired`
  (nová ves ho má z `emptyRoads`), chyba → `repairFailed` a ves beze změny (try/catch jako
  přestavba). `repairRoadsSteps`: `abandonBlockedStretches` (kusy pod stavbami, stav do roka) →
  `tidyRoadsNow` (díry i u hotových vozových cest, ohyb do branek, křižovatky) →
  `joinWagonChains` (řetěz bez vozové, oba konce na vozové cestě – `endsOf.wagonAt`: konec jiné
  vozové v témž bodě nebo rameno křižovatky s vozovým ramenem do 15 m –, podíl ≥ `share` u os
  hotových zemních prací → upravit, `planWagonRoad`, `buildWagonRoadNow`) → přepočet tras
  a úklid → `abandonLooseWagons` (vozová s volným koncem mimo kotvu, bez provozu po cestě a bez
  jízd → `abandoned`; ne do `ROAD_LOOSE_WAGON.freshDays` od dostavění – `wagonBuiltDay`, poslední
  `builtDay` živých hotových zemních prací pod úsekem, bez nich `bornDay` – a ne na hotových zemních
  pracích s aspoň jedním napojeným koncem) → přepočet tras a úklid. Diagnostika `RepairReport`. **Díry** (`firstGap`,
  `roads-tidy.ts`): vozová cesta se vynechá jen tam, kde její konec leží do 2 m od osy zemních
  prací se stavbou (`BUILDING_END_M`); opuštěné úseky nejsou cílem napojení. **Ohyb do branky**
  (`gateBend`, `roads-access.ts`): trasa ke stavbě (`accessRoutes`), žádný živý úsek nekončí do
  `ROAD_ANCHORS.entranceM` od vchodu, nejbližší úsek do té vzdálenosti není vozový ani zamčený
  (`GateGuard.fixed` = `fixedRoadIds`) → osa
  `axisSlice(0, at − bendM)` + bod `ROAD_GATE.frontM` před vchodem (po čáře trasy zpět) +
  `axisSlice(at + bendM, konec)`, jen když nová část osy po 0,5 m nikde neleží v `GateGuard.blocked`
  (`gateGuardOf` v `tidyMonth`: `villageBlockedAt` a voda bez brodu z `trailTerrain`, obojí líně);
  konce zůstanou, `ground` znovu, `lined` pryč. `accessDue` (se stejnou hlídkou) ho
  hlásí, takže úklid proběhne; podruhé nic (osa do `toleranceM` od bodu). Testy
  `road-condition.test.ts` (provoz po cestě), `road-parallel.test.ts` (vozové díry),
  `road-gate.test.ts`, `roads-loose-wagons.test.ts`, `roads-rebuild.test.ts` (oprava,
  `nearStretches`).

### Historie – vyšlapanost, vznik cest z ní a úklid sítě (do 5. 12. 2026)

Do 5. 12. 2026 vznikaly cesty z vyšlapanosti podél tras a síť se měsíčně a ročně uklízela. Od plánu
cest ke stavbám (Úloha 4 – building-paths.md, Pravidla 1–3; bod **Měsíční kontrola cest** výš)
to simulace nedělá: cesty vznikají se stavbami a měsíční kontrola jen sčítá stav cest, ukončí
zarostlé kusy a srovná křižovatky. Kód níž zůstává pro jednorázovou přestavbu sítě a převod
starších vsí (`withRoadsV2`) – zmizí s úklidem mrtvého kódu (Úloha 7). Popis je z doby, kdy
platil (sčet vyšlapanosti v simulaci dělala funkce settleVillageWear v `paths/village.ts`, při
přestavbě teď `settleRebuildWear` v `paths/roads.ts`).

- **Vznik cest z vyšlapanosti** (nový systém cest, Úloha 5; [paths.md – Vyšlapanost a vznik
  cesty](../design/paths.md#vyšlapanost-a-vznik-cesty), Síť – kotvy, Stavba přes cestu; Martin, #6):
  `roadsMonth` (`paths/roads.ts`) volá simulace **1. dne v měsíci na začátku dne** (před
  `roadFieldsDay` a přepočtem tras) – sečte návštěvy a stav cest (`settleVillageRoads`) a vyšlapanost (sčet vyšlapanosti (`settleWear`)), z čar uložených tras
  (`routeLine`, nejsilnější trasa napřed, stálé pořadí; čáry a kotvy drží `monthRoutes` v paměti
  po krajinách podle `routes.key` a vezme je z ní jen pro tentýž seznam tras a ploty –
  `monthRoutesCheck`: pořadí, odkud a kam, účel, cesty za den a buňky každé trasy, viz Čáry tras
  v paměti níž) založí cesty a po vzniku uklidí síť – **nad kopií stavu** (`formRoadsKept`:
  `formWearRuns` + `tidyRoads` nad kopií cest, `roadIds` staveb a kusů zemských stezek). Stav se
  změní, jen když každá nová cesta úklid přežije (`survivedTidy` – po jejích bodech mimo dřívější
  cesty vede po úklidu cesta aspoň `ON_ROAD_M`); kus, jehož cestu úklid smazal (objížďka souběžná se
  starší cestou), se v dalším kole (nejvýš `FORM_ROUNDS`) vynechá – smazaná cesta nerozdělí cizí
  cesty, nezmění jejich id, místa na stromy, stavby ani `nextId` (recenze Ú5, I1). **Smazané kusy**
  (oprava 31. 10. 2026 – paths.md): klíč kusu je poloha konců na 1 m (`wearRunKey`), smazané kusy
  jdou do `VillageRoads.lostRuns` (seřazeně, `rememberLostRuns`) a `formRoadsKept` je vynechá od
  prvního kola; `wearRoadDue` taky – s pamětí projde všechny kusy a zapíše, které jsou dál
  vyšlapané, ostatní ves zapomene (test `road-form-wear.test.ts`). Levná kontrola
  `wearRoadDue` napřed: bez kusu, ze kterého by cesta vznikla, se kontext míst na stromy ani kopie
  nestaví a úklid neběží. Konce tras pro úklid jsou kotvy (`anchorTermini` – dosah kotvy a kraj
  mapy jako `nearAnchor`, nebo do 6 m). `formRoad` napřed spočítá osu bez rozdělení
  (`plannedAxis`, `joinTarget`) – krátká cesta nic nerozdělí.
  Mez vzniku `WEAR.roadAt` dosáhne políčko jen s provozem tras aspoň `WEAR.formFrom` (2 cesty za
  den; `settleWear` ořízne vyšlapanost pod mezí, kde už nad ní nebylo – práce se nepočítá; Martin 17. 11. 2026). Kronika `road-formed` jen pro cesty,
  jejichž id úklid nepohltil; po úklidu a křižovatkách měsíce dostane konce cesty hráče a roky
  chůze (`noteFormedRoads`, `roadFormedNote` v `paths/road-chronicle.ts` – web-ui.md, Panel
  Kronika; křižovatka na konci stáří neurčí, rozhodnou trasy po cestě – `routeWalkedSince`,
  `ROAD_WALKED.share`, `RoadEndsNetwork.cellM`; trasy s `trips` 0 se přeskočí; roky nejvýš
  `treadDays` z posledního provozu úseku `Road.traffic` – `paths/wear.ts`, D93; cesta z vyšlapanosti – id z `roadsMonthRunSteps` do `noteFormedRoads(…, trodden)` – nejvýš jako při `WEAR.formFrom`, i s mediánem provozu pod ním). **Plocha staveb
  (D93)**: `roadsMonthRunSteps` předá `wearRoadDue` i `formRoadsKept` → `formWearRuns` plochu
  `villageBlockedAt` (líně – `lazyBuildingArea`, táž jako u `abandonBlockedStretches`); kus,
  jehož osa (`wearAxis` – `plannedAxis` s `building`) vede ≥ `BLOCK_MIN_RUN_M` plochou staveb,
  nevznikne ani se nehlásí. `joinTarget(roads, from, reach, building)`: přichycení do konce či
  křižovatky (`snapTarget` – `END_SNAP_M`, `junctionSnap`), které by vedlo plochou ≥ mez, se
  nahradí nejbližším bodem osy (`hit` – rozdělení), vede-li odtud plochou méně a leží-li aspoň
  `JOIN_AROUND_MIN_M` (`roads-geometry.ts`) od přichycení; bez `building` (cesty k vchodům, `roads-trails.ts`,
  `roads-rebuild.ts`) beze změny. Testy `road-gate.test.ts` (D93), `road-form-wear.test.ts`
  (`roadsMonth` ve dvou měsících), `road-chronicle.test.ts`. `formWearRuns` (`formRoadsFromWear` je obálka pro testy): body čáry po
  `SAMPLE_M`, vyšlapanost `wearAt`; kus od `WEAR.roadAt` dál než `ON_ROAD_M` od pevné cesty se
  prodlouží po čáře oběma směry, dokud je aspoň `WEAR.extendFrom`; vznikne jen, když je každý konec
  u kotvy (`nearAnchor`) nebo u pevné cesty (připojí se do `ATTACH_M` – `joinPoint`, rozcestí
  `splitRoad`), jinak počká na další měsíc; kratší než `MIN_ROAD_M` nic (`formRoad`). Provoz nové
  cesty z provozního pole tras (`fieldTraffic` – medián `trafficAt`). Kotvy `paths/road-anchors.ts`:
  `roadAnchors(routes, landscape)` – začátek trasy (brána domu) vchod, konec podle cíle
  (`anchorKindOf`: `edge:*` kraj mapy, voda, dřevo, pastva, pole, sad, louka… cíl, stavby se vchodem
  – `d`, `cemetery`, `pen`, `threshing-floor`, `idol`, `shrine`… – vchod), dosah `ROAD_ANCHORS`
  (vchod 3 m, cíl 7,5 m; kraj mapy = pás `EDGE_MARGIN_M` + `TRAIL.edgeBandM` + 7,5 m od okraje, `nearAnchor`, směr `edgeDirectionAt`; `RoadAnchor.place` – klíč trasy pro konce cesty v panelu; u vody `water` (potok) nebo `water:river` (řeka – `waterKindAt`, D44), `paths/road-ends.ts` – [web-ui.md – Konce cesty](web-ui.md#konce-cesty-v-panelu-cesty)). Roční kandidáti (`MATCH_M` u pěších)
  zrušeni. **Stavba přes cestu:** objížďka dál než 5 m od staré osy se po vyšlapání stane cestou
  napojenou rozcestími na zbytky staré cesty (test `road-form-wear.test.ts`); kus pod stavbou zatím
  zůstává a úklid ho bere jako starší (silnější) – objížďku souběžnou s ním (Vlkov – polozemnice)
  by pohltil, takže se nezaloží (`formRoadsKept`), dokud ho Úloha 7 nevyřadí ze sítě. `road-report.ts` vypisuje i `vzniklo` (kronika) a nová id úseků. Testy
  `road-form-wear.test.ts`, `roads.test.ts` (1. 11. nezakládá, dopočet po kouscích).

- **Úklid sítě – pahýly a cesty k vchodům** (nový systém cest, Úloha 8; [paths.md – Síť – kotvy,
  pahýly a úklid](../design/paths.md#síť--kotvy-pahýly-a-úklid-pravidlo-11) a
  [Vchody](../design/paths.md#vchody); Martin 22. 10. 2026, pravidla 10 a 11): `roadsMonth` po
  zániku kusů a vzniku z vyšlapanosti pustí `tidyMonth` – jen když se od posledního úklidu změnily
  osy úseků (`VillageRoads.tidyKey`, otisk FNV-1a `networkKey`), nebo nové kotvy a trasy dají práci
  (`tidyDue` – okruh, díra, pahýl, copánek přes křižovatku `hasRingBraid`; `accessDue` – vchod bez cesty, počítá tutéž cestu jako `accessRoads` přes `accessPlan`, takže vchod bez možné cesty úklid nespouští); jinak nic, ani kontext míst na
  stromy (čítač `TIDY_RUNS` pro testy). Ploty pro osy tras (`fencesOf`), stavby pro copánek
  (`ringBuildingsOf`), vchody (`entrancesOf`) a stavby s ploty pro ohyb ramene (`footprintOf`) bere
  měsíční kontrola i `tidyRoadsNow` z jedné vsi pro pěšiny (`monthLayoutOf` – `pathVillageOf` líně
  a jednou, dřív až čtyřikrát za měsíc); zánik, vznik a úklid cest stavby, pozemky ani ploty
  nemění, takže je jedno, kdo ji spočte první (jen zrychlení, výsledek týž). Pořadí: `tidyRoads` s kotvami a čarami tras (`StubNetwork`):
  okruh přes jeden uzel se rozdělí v nejvzdálenějším bodě (`splitLoops`, `roads-stubs.ts`) →
  souběžné → díry (`joinRoadGaps` už nespojí konec zpět do uzlu, ze kterého úsek vychází – vznikal
  okruh tam a zpět) → copánky (mezi týmiž uzly, pak **přes křižovatku** – `ringBraid`: slabší úsek
  A–B, druhá větev přes 1–2 uzly jen ze silnějších úseků, `staysNear` 25 m, okruh do 150 m a uvnitř
  žádná stavba ani pozemek (`maxInside` 0, Martin 26. 10.) – `ringBuildingPoints` z `pathVillageOf` (`RingBuilding` = body jedné stavby,
  u pozemků středy a rohy čtverců; uvnitř je, když je uvnitř kterýkoli), líně přes `ringBuildingsOf`
  v `roads.ts`, `insideRing` sudý počet průsečíků; úsek, který je jediným přístupem k vchodu
  (`soleAccess`, vchody z `entrancesOf` → `SpotContext.entrances`, do `ROAD_ANCHORS.entranceM`),
  se nezruší; `ROAD_BRAID_RING`, paths.md – Copánek přes
  křižovatku; starší ves bez převodu – `tidyDue` ho najde i v síti beze změny) → spojení → **pahýly** (`trimStubs`: konec vyšlapaného úseku mimo kotvu a mimo jinou cestu zmizí bez ohledu na délku
  – nejbližší úklid, ne až zarůstání; upravená cesta zmizí jen kratší než `MIN_ROAD_M` a jinak zarůstá
  podle `ROAD_DECAY`, vozová, rozestavěná a zemská stezka se nemění) → **cesty k vchodům** (`accessRoads`, `roads-access.ts`: stavba s trasou s provozem
  stavby – `StoredRoute.visit` – do vchodu, hotová – rozestavěný hřbitov ne; když u vchodu do 3 m
  nekončí ani nevede živá cesta, vznikne vyšlapaná cesta po nejvytíženější trase od vchodu k první
  pevné cestě do `ATTACH_M` – rozcestí –, nejméně `ROAD_ACCESS.minM`; osa včetně napojení (`joinTarget`)
  nesmí vést ≥ `BLOCK_MIN_RUN_M` plochou staveb (`GateGuard.building`, D89 – jinak by ji
  `abandonBlockedStretches` příští měsíc opustil a vznikla by znovu); kronika `road-formed`;
  drží ji vchod hotové stavby – `heldRoadIds`). `formRoad` má volitelnou nejkratší
  osu. `road-report.ts` počítá jen živé úseky (opuštěné zvlášť) a vypisuje i konce mimo kotvu,
  souběžné páry a vchody bez cesty; hlavní metrika je „konce mimo kotvu“ (s polohou), „pahýly < 30 m“ je jen vedlejší (paths.md). Testy
  `road-stubs.test.ts` (pahýl 10 m, pahýl 50 m zmizí a upravený zůstane, kraj mapy jako kotva, malý okruh, vozová pohltí souběžnou, fixtura Vlkova,
  hřbitov – cesta do branky, 12 měsíců bez změny tras bez úklidu a bez nových id); testy úklidu
  a vzniku v simulaci (objížďka – road-detour.test.ts, cesta do branky hřbitova) zmizely 5. 12. 2026.

- **Vyšlapanost** (nový systém cest, Úloha 3a – jádro, Úloha 3b – zapojení;
  [paths.md – Vyšlapanost a vznik cesty](../design/paths.md#vyšlapanost-a-vznik-cesty)):
  `VillageRoads.wear?` (`RoadWear { day, cells, labor, cellM? }`) – setiny cesty na políčko 3,75 m
  světa = buňka mřížky pěšin (`WEAR.cellM`, Stálé trasy – pravidlo 4),
  čísla `WEAR` v `rules-roads.ts` (práh cesty `roadAt` 100 000, strop `max` 150 000, tráva ubere
  `regrowPerDay` 100 denně). `paths/wear.ts`: klíč políčka `wearKey(i, j)` / `wearCellAt(x, z)` (nejbližší
  buňka – políčko i je buňka tras i),
  kódování `encodeWear` / `decodeWear` (seřazené klíče, rozdíl klíče a hodnota jako varint v base64
  – 5 bitů na znak, nuly se neukládají), `wearCellsOf(route, cellM, band?)` – buňky trasy bez
  sousedů (s `band` i ± 1), každé jednou; jízdy vozů (`addCartWear`) také jen buňky jízdy. **Provozní pole** `trafficField(routes, cellM)` se spočítá jednou pro `routes.key` (pár
  posledních sad v paměti, kontrola počtu tras a součtu cest) – `cells`: cesty za den, které se
  sčítají (trasy mimo práci celé, trasy `work` jen stálá část `StoredRoute.base`; `base` zapisuje
  `network-targets.ts` přes `TripGroup.baseWeights` u pole, sadu, ohrady a staveniště a
  `storedRoutes` ji ukládá), `targets`: pro cíl práce (`StoredRoute.to`) políčka tras k němu a kolik
  cest jimi vede, `walk`: celé `trips` všech tras v pásu ± 1 buňky (každá trasa jednou – osa cesty je
  vyhlazená čára trasy); `trafficAt(field, x, z)` čte `walk` (provoz nové cesty a roční
  `road.traffic`). Čáry tras čtou vyšlapanost přes `wearNear` (buňka bodu a sousední – vyhlazený
  bod leží až o buňku vedle trasy): `wearStrengthAt` i vznik cesty (`eachWearRun`). `wearKey` mimo ± 32 768 políček vyhodí `RangeError`. `settleWear(wear, field, fromDay, toDay)` projde jen
  sjednocení políček pole, práce a vyšlapanosti: `w = clamp(min(w + práce, max) + (provoz − 100) × dny, 0, max)`, práce intervalu `wear.labor` (klíč `wearLaborKey` = cíl trasy) se rozdělí po políčkách
  tras k cíli podle jejich cest za den (celé setiny, dolů); vynuluje `labor`, posune `day`, vrátí
  počet prošlých políček. **Pracovní políčka** drží dopočet v paměti (`WeakMap` podle objektu
  `RoadWear`, `wearMap(wear)` – i ještě nezapsaná); `settleWear` nekóduje, do `wear.cells` je zapíše
  `flushWear` na konci `advanceVillageSteps` (klon stavu začne dekódováním kódu). Syntetické
  měření ≈ 1,3 ms na interval při 4,5 tisících políček. Celá čísla, dopočet po kouscích
  = najednou (provoz v intervalu stálý).
  Ve výběru trasy: `PathNetworkInput.wear` (dekódovaná vyšlapanost) – `wearStrengths` dá buňkám
  okna sílu vyšlapanost / `roadAt` (od `visibleFrom`), `computePathNetwork` ji drží jako spodní mez
  síly jako u pevných cest, takže se trasy slévají po vyšlapaných pěšinách. Kdo ji předá (Úloha 3b),
  musí ji zahrnout do klíče sítě. Testy `wear.test.ts`, slévání ve `paths-network.test.ts`.
  `wearStrengths` prochází jen nenulová políčka (buňky okna, jejichž bod do políčka padne – týž
  `wearIndex` jako průchod oknem, test proti němu).

  **Zapojení (Úloha 3b):** `roadsDay` založí nové vsi `roads.wear` od dneška a denně přičte práci
  `addWearLabor` (člověkodny po `wearLaborKey`, bez celé vsi a vozu pro vodu – stálou část nese pole,
  nic dvakrát). Interval sečte sčet vyšlapanosti (`settleWear`) (`paths/village.ts`, provozní pole uložených tras)
  **1. dne v měsíci** (`simulateDay` před přepočtem chůze) a v `refreshWalkDistances` **před novými
  trasami** – dny určuje stav, ne kousky dopočtu (test po kouscích s prací ve `wear-village.test.ts`).
  Síť vsi (`villagePathNetwork`) dostává `wearMap` jako `PathNetworkInput.wear` a kód vyšlapanosti
  je v klíči její mezipaměti (`wearRevisionKey` – bez nového kódování: zapsaná políčka jsou sama kód `wear.cells`, nezapsaná uprostřed dopočtu číslo změny `rev`; M1 recenze 3b). Chůze (`refreshWalkDistances`,
  `walkDistancesTo`) bere čáry z **`routePaths(routes, wear, cellM)`** (`paths/route-paths.ts`):
  provoz uložených tras po hranách buněk → `extractLines` (začátky tras jsou kotvy), síla v bodě
  `wearStrengthAt` = vyšlapanost / `roadAt` (od `visibleFrom`), stáří 0 – tentýž zdroj vezme scéna
  (Úloha 4a); `pathCellM(landscape)` je strana buňky tras. Stará ves: `withWearSeed`
  (`updateVillage` před dopočtem) – chybí-li `wear`, podél loňských `LegacyRoadFields.candidates` (osa vzorkovaná po
  čtvrtině políčka, ± 1 políčko – osa je přibližná) `WEAR.seed` 50 000, den `lastDay + 1`; ves bez cest
  nechá být, druhé načtení vrátí týž stav. `withWearCells` (`updateVillage`, po `withWearSeed`) –
  vyšlapanost bez `cellM` (políčka 7,5 m) rozdělí: políčko (i, j) do buněk 2i…2i + 1 × 2j…2j + 1
  s toutéž hodnotou, značka `cellM = 3,75`; jednou a idempotentně (Vlkov 825 políček 4,4 kB →
  3 300 buněk 16,4 kB; se stálými trasami po 1 500 dnech 350 buněk 2,2 kB). `road-report.ts` vypisuje políčka a kB vyšlapanosti
  a čas `settleWear` a `encodeWear` zvlášť (`WEAR_TIMING` – hodiny dává jen měření). Vlkov
  (24. 10. 2026, stroj zatížený jinými agenty): dopočet 1 roku 23,7 s (základ
  feat/landscape týž okamžik 23,5 s), 40 let 246,4 s (základ 253,5 s) – mez + 1 s drží; `settleWear`
  za 40 let 373 intervalů celkem 36 ms, `encodeWear` jednou; vyšlapanost po roce 698 políček
  (4,6 kB), po 40 letech 326 políček (1,7 kB).
