# Ves – dvorec, stezka, sousedé a obchod

Mapa kódu – podrobnosti k mechanikám (přesunuto z CLAUDE.md 21. 10. 2026). Pravidla a rozhodnutí: trade.md v `docs/design/`.

- **Dvorec vojvody** ([trade.md](../design/trade.md) – Dvorec vojvody, Jak je postavené;
  `manor.ts`): `VillageState.manorId` = obydlí (domácnost), odkud jdou vylepšení vsi – nová ves
  první zemnice zakladatelů (`foundVillage`), starší nejstarší obydlí (`withManor` v
  `updateVillage`, `keepManor` krok dne, `villageManorId` / `villageManor`). Typ obydlí `dvorec`
  (`DwellingType`; hráč ho nestaví – `BuildableDwellingType` = zemnice a polozemnice v nabídce,
  stěhování a vstupu server actions): kapacita 10, cena a dřevo polozemnice × 1,5 (`DWELLINGS`,
  `DWELLING_TREES`, `MANOR`), dožilý dvorec `decideRebuilds` přestaví vždy na `dvorec`.
  **Role nepřeskakuje** ([manor.md](../design/manor.md) – Jeden dvorec, pevná budova): zanikne-li
  dvorec, `keepManor` zapíše `manorId: null` (ves bez dvorce) a `villageManorId` / `villageManor`
  vrací null; `manorId` bez údaje (starší ves, ručně skládané stavy) dál znamená nejstarší obydlí a
  `keepManor` ho jednou zapíše. Převod `manor-building` (`withManorBuilding`, konec
  `VILLAGE_MIGRATIONS`) neplatné číselné `manorId` převede na `null`, stojící dvorec vrací týž
  objekt. **Prázdný dvorec** nechátrá a opravují ho muži vsi (`repairedDwellings` v
  `simulate-plan.ts` = obydlená obydlí a dvorec, `DayPeople.repaired`), dožilý se přestaví i prázdný
  (`decideRebuilds`). **Sídlo vsi** (`people/seat.ts` – `villageSeatId`, `villageSeat`): dvorec,
  bez něj dům vojvody (`currentLord`), bez vojvody null.
  **Postavit dvorec** ([manor.md](../design/manor.md) – Ves bez dvorce; `buildings/build-manor.ts`):
  záměr `{ kind: 'manor', position, plot }` (`ManorIntent`) ve vsi bez dvorce (`manorBuildProblem` –
  `MANOR_STANDS`, `MANOR_BUILDING`); druh `manorTypeOn` (`ManorDwellingType`, od roubení srubový),
  cena `manorBuildCost` = dům + plot dvora (dvorec 348 čd a 41 stromů, srubový 468 čd a 54),
  pozemek dvou políček `checkManorPlacement`, staveniště `kind: 'dwelling'` bez `dwellingId`
  s `manorFence` jako při založení. `finishConstructions` (`isNewManor`) po dostavění zapíše
  `manorId` a vojvodu nastěhuje `moveLordIntoManor` (`people/succession.ts`, tentýž krok jako
  nástupnictví); bez vojvody dvorec stojí prázdný a nechátrá; kronika „Dvorec je dostavěný.“
  (`construction-finished` s `manor`). Use-case `placeManorForVillage` (`application/place-manor.ts`),
  právo `placeManor` = `build`. **Správce** (`steward/steward-manor.ts` – `manorStep`, krok dne před
  obydlím): ves bez dvorce a bez jeho staveniště založí dvorec na nejbližší louce od středu vsi
  (`meadowTilesNearCentre`, `STEWARD.slotTries` pokusů, veto hráče); přestavbu na kámen nikdy.
  **Kdo čte sídlo, kdo budovu:** kotvy vsi na mapě (`villageGate`, `villageCentre`, `manorArea`,
  `journeyHome`, stezka `planTrail` / `restoredTrailPieces` / `continuationsOf`, `decideBridges`,
  vůz `wagonHome`, vchody `manorPoint`, hromady `logArrivalPoint`, jáma na obilí, `villageCenter`,
  `villageAnchor`, web `sceneTrails`) čtou `villageSeat`; domácnost vojvody a přesuny
  (`lordFamily`, `manorLabor`, `settlingFamilies`, `estateOf`, `graveRank`, `isTrackedManor`,
  `hostDwellingId`, `moveIn`, `hosts`, `sonShare`, `settleStrangers`, `huntPool`, `corveeWorkers`,
  `newcomerHome`, `givingDwellings`, web `wedding-view`, `person-view`) čtou `villageSeatId`;
  `holdsManor` (`dynasty.ts` neimportuje `seat.ts` – cyklus) bere `villageManorId ?? lord.dwellingId`.
  Budova zůstává u `villageManor(Id)`: `decideRebuilds`, `isManorTarget` (`structure-use.ts` –
  opustit, rozebrat, zapálit dvorec), `waxNeedKg`, `moveIntoManor`, `founderOf`,
  `settleAppointee`, `moveLordIntoManor`, `withPrisonerDwellings`, `manor-view.ts`.
  **Pozemek dvou políček:** `DwellingPlot.yard` (dvůr stranou vedle políčka domu, varianta
  `center`, dům vchodem ke dvoru – `yardRotation`, `plotCells` v `plot-cells.ts`, `copyPlot`),
  `checkPlotPlacement` u dvorce dvůr vyžaduje, `relocationPlot(…, 'dvorec')` hledá dvojici volných
  políček (`YARD_SIDES`). Model `tools/blender/dwellings.py` pátým argumentem `dvorec` (jen
  `dvorec.glb`, brána `dvorec-gate.glb`, díly staveniště `dvorec-construction.glb` – uzly
  `dvorec-…`, řezby `carving` ve fázi `carve`; srub 4,6 × 8,4 m, zubořez na štítech, koňské hlavy
  na kozách – `DVOREC_*`, musí sedět s `PIT_SHAPES.dvorec`, `SHAPES` a `SMOKE_VENT` v
  `dwelling-decor.ts`, `MANOR_HOUSE_RECT_M` v `homestead-layout.ts`). Scéna: model a díly
  staveniště se načtou až s prvním dvorcem (`loadLazyDwelling`, `LAZY_DWELLING_TYPES` – i nadzemní dům a srubový dvorec, log-house.md), `ScenePlot.yard` /
  `PlotSquare.yard` – plot přes obě políčka (`plotFenceRect`), brána `MANOR_FENCE` a model brány
  (`HomesteadLayout.gate`, `HomesteadRenderer`), výběr a zvýraznění celého pozemku; dvorec se
  zatím nerozpadá (`dwellingDecayStage` – i zemnice na dvoře, `plot.yard`), zbytek jámy jako po
  polozemnici (`decayModelType`). Zemnice ve dvoře a plot po ní ve scéně: `docs/code/scene-village.md`
  (Zemnice ve dvoře a plot po ní).
  **Plocha se už nemění (přestavba):** zemnice na dvoře se po dožití přestaví na `dvorec` (od roku
  800 `dvorec-srub`, `manorTypeOn`) na místě – `needsSite` je u dvorce s `plot.yard` false, stavba
  `rebuild` nenese `plot` ani polohu, `plot.cell`, `plot.yard` i poloha domu zůstanou. Dokud běží
  stavba `manor-fence`, `decideRebuilds` dvorec nepřestavuje (stejně jako při rozestavěné
  přestavbě). Starší ves bez dvora (dvorec bez `plot.yard`, první zemnice bez `plot`) se přestaví
  jako dřív na dvou políčkách (`relocationPlot`), plot dvora se nestaví (test
  `manor-yard-rebuild.test.ts`).
  Panel: portrét a jméno sídla (`VillageManor.look` – dvorec, Rychta, Kamenný dvorec, Dům vojvody), vylepšení vsi a Přestavět na kámen (`hud/ManorPanel.tsx`, data `lib/manor-view.ts`; web-ui.md – Panel dvorce na sídle vsi).
  Ikona `icons/build/dvorec.png`, ukázka **Dvorec vojvody** na `/dev/buildings`.
  **Druh a rychta:** `manorLook(state, day)` (`people/manor-look.ts`) dá `{ type, stone, rychta }`
  (ves bez dvorce null); `rychta` = ves zná novinku `rychta` (rok 1200) – jméno „Rychta“ u každého
  druhu, model rychty jen srubový dvorec (`type === 'dvorec-srub' && !stone`; `rychta.glb` z
  `LOG_HOUSES['rychta']` v `tools/blender/dwellings.py` – stejný obrys 7 × 11 m, kamenná podezdívka,
  podsíň se sloupy, polovalbová střecha; ikony `rychta.png`, `dvorec-kamen.png` z `icons.py`), kamenný dvorec
  (`Dwelling.stone`, [village-masonry.md](village-masonry.md) – Kamenný dvorec) si nechá kámen.

- **Dvorec od prvního dne – cena a místo** (trade.md – Dvůr od prvního dne; plán
  `docs/superpowers/plans/2026-12-10-manor-yard.md`, úlohy 2 a 3): `MANOR.yardFenceM` = 90 m obvodu dvora (`rules-people.ts`);
  `manorFenceCost()` (`buildings/costs.ts`) = cena polského plotu 90 m z `fortificationCost` – 18 čd
  a 14 klád (13,5 nahoru); `MANOR_FOUNDING_COST` = zemnice + plot (78 čd, 21 stromů předem).
  `checkManorPlacement` a `manorPlotAt` (`placement/placement-manor.ts`): pozemek se dvorem musí
  projít pro `dvorec` i `dvorec-srub` (přísnější vyhrává – plocha se už nemění), `manorPlotAt`
  bez zvolené strany bere první volnou z `YARD_SIDES` (vpředu, vpravo, vlevo, vzadu).
  `freeManorSite` (`people/village-site.ts`) = spirála po políčkách od `villageSite` bez lesa
  (`takeLand: false`); `freeVillageSite` zůstává jako nízkoúrovňový nález pro starší testy.
  **Nová ves = dvorec:** `foundedState` (`steward/founding.ts`) bere bod `dwelling` jako políčko
  domu a `yard` (jinak první strana `YARD_SIDES`), pozemek ověří `manorPlotAt` a do `foundVillage`
  pošle `dwellingPosition` = poloha domu na pozemku a `manorPlot`. První stavba zakladatelů je
  zemnice s `plot` (políčko domu + dvůr) a s `Construction.manorFence = { cost, wood }` – plot dvora
  se platí předem (práce `manorFenceCost` + kácení, dřevo z hromady a nejbližších stromů hned při
  založení, po dřevu zemnice). Nestačí-li stromy na krajině, plot vezme, co je (založení dřevo neblokuje jako dřív –
  odchylka od plánu, viz plán Úloha 3). Pole na dvůr dvorce neprojde (pozemek je ve `founding` jako stavba s pozemkem).
  Stejná cesta: hráč (`foundVillageForSettlement`, `yard` ve vstupu), příjezd osadníků
  (`settleJourney`, `yard`), ves se správcem (`stewardArrival` přes `freeManorSite`), testovací svět.
  **Plot dvora:** po dostavění zemnice (`finishConstructions`, `simulate-build.ts`) vznikne v týž den
  stavba `manor-fence` (`manorFenceConstruction`: `dwellingId` = dvorec, bez polohy, cena a dřevo z
  `manorFence`, dřevo se znovu neplatí). Pracuje se na ní u dvorce (`labor-report.ts`), po dostavění
  zmizí (kronika „Plot dvora je dostavěný.“, žádný stav) – plot patří k pozemku dvorce jako plot
  každého obydlí (`villageFences`). Dvorec, který zmizí dřív (neobydlený), stavbu plotu zruší
  (`decayEmptyDwellings`, klády z hromady se vrátí). Starší ves bez `manorFence` se dopočítá jako dnes.
- **Zemská stezka** (trade.md – Zemská stezka; `trail.ts`): `trailRoutes` – jedna Dijkstra po
  terénu pěšin celé krajiny (`trailTerrain` s překážkami, po pevné cestě × 0,5 – `TRAIL`) z místa
  za branou dvorce (`trailStart`) do všech 8 směrů (`DIRECTIONS`, `Direction8` = `NeighborDirection`
  z příbuzenství, sever +z), v mezipaměti podle krajiny, bodu a sítě cest (první dotaz ≈ 0,7 s,
  pak ≈ 10–30 ms). `planTrail` uloží osu jako pevné cesty na kopii stavu (`addTrailRoads` v
  `paths/roads-trails.ts` (`addTrailRoads`, D86) – nové úseky po 150 m přes `formRoad` (kde trasa
  není do `ON_ROAD_M` od neopuštěné pevné cesty; opuštěná se nepočítá), cesta, po které trasa jde
  jen kus, se rozdělí v místě, kde ji opouští (`splitPartlyFollowed`, `splitRoad`; rozdělení
  úseku přidá kus stezky – `splitTrailPieces`), úseky stezky jsou spojitá řada po síti od začátku
  ke konci trasy (`trailChain` – nejkratší cesta jen po úsecích v koridoru trasy `TRAIL_CORRIDOR_M`,
  úseky trasy za čtvrtinu; `avoid` = cesta s posvátným stromem v pásu se do řady nebere jako opuštěná a trasu podél ní kryje nová cesta; `TRAIL_SACRED` až když strom stojí v pásu nové cesty po trase; kde řada v koridoru nejde složit, mezeru kryje nová cesta po trase). Řada bývá o desítky metrů delší než `Trail.lengthM` (cesty vlní kolem osy trasy; dny nosičů jdou dál z `lengthM`; Vlkov E +79 m). Hotové stezky se zpětně nepřestavují. Úseky `Trail.pieces` se stupněm a prací
  (`roadUpgradeCost`, hať a lávka přes mokřinu a brod, dřevo `planWoodFrom`), důvody česky
  (`TRAIL_BLOCKED`, `TRAIL_NO_WOOD`…). `startTrail` → stavba `road` s `Construction.trail`
  a `roadIds` od vsi ven; `trailsDay` (krok po práci) dá dostavěným úsekům stupeň hned,
  `finishTrail` (ve `finishConstructions`) hotovou stezku, kronika `trail-built`. Práce na úseku
  u čela (`trailWorkFront`, `trailWorkRoad` v `labor-report.ts`). `trailOptions` – nabídka 8 směrů
  (stav, průběh, délka, cena, dny cesty `trailTripDays`). Use-case `buildTrail`, server action
  `buildTrail` (`{ villageId, direction }`). Web: růžice šipek `TrailCompass`, scéna
  `lib/trail-view.ts` (`sceneTrails` – osa stezky, `trailRoadWork` – vytyčení a průběh po úsecích
  v `sceneRoads`), `SceneVillage.trails`. Ikona `icons/build/stezka.png`.
- **Převod stezky bez úseků** (`withMergedRoads` s krajinou v `updateVillage`): spojení úseků
  přepisuje id ve stezkách (`joinTrailPieces`), starší vsi ale mohou odkazovat na zmizelé úseky.
  Hotová stezka bez úseků nebo se zmizelým id dostane osu znovu (`restoredTrailPieces` /
  `trailAxisRoads` v `trail-axis.ts`): nejkratší cesta po pevných cestách (upravené, vozové, ne
  opuštěné; uzly = konce úseků) z uzlu do 30 m od `trailStart` (přístup vzdušnou čarou × 4) do
  konce úseku v pásu kraje mapy ve směru nejblíž paprsku (±`TRAIL.wideConeDeg`), stupeň z cesty,
  práce 0. Bez spojení zmizelá id jen vypadnou (`dropGoneTrailPieces`). Vlkov: stezka na sever
  412 → 619 → 370 → 372 → 631 → 547; jih a východ spojení nemají (mezera u kraje, opuštěný kus).
- **Stezka kostry – každá mapa se stezkou: sídlo hráče, jeho nová ves i ves syna** (premium-landscapes.md
  – Kostra světa; brod, průsmyk, Úloha 14 plánu kostry; vsi synů a nové vsi hráče markets.md –
  Rozhodnutí plánu 4, bod 11): `withSkeletonRoute` (`premium-route.ts`, volá ho `foundedState`) – osa prvku `route` od místa
  nejblíž vsi k oběma krajům mapy jako **vyšlapané** pevné cesty (`addTrailRoads`; Martin 4. 12. 2026: „není to
  stezka, ale spíš trasa, respektive vyšlapaná cesta, protože tamtudy chodí karavany od nepaměti“ a „Žádné
  stávající vsi neexistují“ – Úloha 3b plánu mostů, mýta a karavan) – bez `upgradePieces` (žádná úprava, hať a
  lávka, brod zůstává brodem) a bez průseku lesem (`cutRoadSwath` vyšlapanou cestu přeskakuje) – a hotová stezka
  (`Trail.builtDay` = den založení, obchod se sousedy oběma směry hned) ve směru každého konce
  (`DIRECTION_VECTORS` – nejbližší paprsek). Cílový stupeň úseku (`TrailPiece.grade`) zůstává upravená cesta;
  hráč ji smí vylepšit, až na vozovou, a karavany tím zrychlí (Martin 4. 12. 2026). Stávající (vývojové) vsi
  se nepřevádějí.
  Zdroj větví: prvek `route` prémiové krajiny (brod, průsmyk), jinak úseky `skeletonFeaturesOf(l).route`
  mapy se stezkou kostry (od okraje k bodu obejití vsi, obrácené od vsi ven; směr = strana mapy,
  kde úsek končí: průchod 2 směry, křižovatka 3–4, konec stezky 1). Stezku nemá jen ves na
  mapě, kterou žádná nevede (suchá mapa) – její stav je bit po bitu jako bez kostry.
- **Pokračování na sousední mapě** (trade.md – Zemská stezka; Martin 16. 11. 2026: „ano“; plán
  2026-11-16-dense-forest – Rozhodnutí 13, podrobnosti návrh Clauda): hotová stezka nekončí na
  kraji mapy. Nic se neukládá – stav vsi ani DB se nemění.
  - **Výstup** (`trade/trail-exits.ts`, det-math): `trailExitsOf(stav)` – `TrailExit` { `direction`
    (krok k sousednímu políčku přes stranu – N, E, S, W, `GRID_STEPS`), `end` (konec osy), `edge`
    (bod okraje ±960 m), `builtDay` } jen hotových stezek v pořadí `trails`. Konec = nejdále
    položený bod cest všech úseků ve směru stezky (úseky mohou být mimo pořadí); strana s menší
    mezerou a kolmý průmět. Výstup je jen tehdy, když konec leží v pásu `TRAIL_END_BAND_M` (+ 1 m –
    táž konstanta `EDGE_SLACK_M` jako v `trailAxisRoads`) u strany, kterou stezka opouští – rozbitá
    stezka (mezera) se na okraj nepromítá; týž predikát je díl u okraje v mřížce pochodu.
    **Úhlopříčná stezka s koncem u rohu** (obě mezery do `TRAIL_END_BAND_M` = 30 m + 1 m) rohem
    nevede (návrh Clauda 17. 11. 2026 – závěrečná revize B-M4): svět pochodu je čtyřsousedný, na
    úhlopříčnou mapu se jde přes kolmou mapu, kde by u rohu pokračování ani průsek nebyl; výstup
    proto vede stranou s menší mezerou, při rovnosti v pevném pořadí stran N, E, S, W (NE → N,
    SE → E, SW → S, NW → N).
  - **Souhrn vsi** nese výstupy (`VillageDigest.trailExits`, `villageDigest`); chybí = souhrn uložený
    dřív, `VILLAGE_DIGEST_VERSION` zůstává 4.
  - **Vstupy na mapě** (`war/trail-continuation.ts` – `trailEntriesOf`): výstupy vsí 8 sousedních
    políček, jejichž krok vede na mapu, bod `edgeCrossing` a den dostavění (`TrailEntry`). Čte je
    `createCampaignCells` při každém `mapOf` (`CampaignMap.trailEntries`) přes port
    `TrailExitSource` (`application/neighbour-trails.ts`; adaptér `createTrailExitSource` v
    `packages/db/src/adapters/trail-exits.ts` – jeden dotaz `settlement` ⋈ `village`, ze souhrnu jen
    `v` a `trailExits`); souhrn bez výstupů (`exits` null – starší, jiné verze tvaru nebo stavu) →
    `find` + `trailExitsOf` v paměti podle `id@verze` (`CAMPAIGN_CELL_CACHE_SIZE`).
  - **Osa** (`trailContinuations`, jen server – trasa není det-math): každý vstup zvlášť – konec
    stezky krajiny (`landscapeTrailLines`) do 30 m od vstupu → bez osy; jinak `walkAll` po
    `trailTerrain` s `sacredMask`, bez pevných cest a humen, ze schůdné buňky nejbližší vstupu
    (`nearestTrailCell`) k buňce nejbližší brance dvorce, bez branky k nejbližší (po síti, remíza
    nižší index) buňce největší souvislé oblasti mřížky mapy bez vsi (`largestRegion`, jednou na
    krajinu a vrstvu); vstup v oblasti nebo nedosažitelný cíl → bez osy; osa `traceRoute` od vstupu.
    Pro tentýž vstup tentýž objekt (mezipaměť podle krajiny jako `trailRoutes`, 16 klíčů), žádná osa
    `NO_CONTINUATIONS`.
  - **Den** (`continuationsOf(mapa, ves, den)`): jen vstupy s `builtDay < den` (Review Focus 6 –
    takt přepočtený z bodu nevidí pokračování dřív, než stezka stála), branka `trailStart` první vsi
    mapy. Mřížku pochodu skládá `gridOf` / `mapGrid` / `gridOn` (war.md – Mřížka) a pro pohledy
    `mapTrailContinuations` (scéna a minimapa – osy jako data).
  - **Vlkov (16. 11. 2026, DB jen čtením):** výstup S (konec 30 m od kraje) zůstává. Úseky N a E
    končí uvnitř mapy (z = −129, x = 321) – síť cest Vlkova ke kraji N ani E nevede (viz převod
    stezky výš), konec leží mimo pás kraje, takže jejich výstup (rozbitá stezka) po opravě
    „jen u stezky, která končí u okraje“ nevzniká. Dosah ze vstupu měřený před opravou: N (48; 1)
    23,1 % mapy (bez něj 3,0 %), E (49; 0) 22,2 % (2,1 %), S (48; −1) 26,6 % (0 %) – vždy celá
    největší oblast. První `continuationsOf` mapy ≈ 0,5 s, další z paměti ≈ 0,02 ms.

- **Konec smyšlených sousedů** (markets.md – Pravidla 1 a 10; 23. 11. 2026): sousedé za krajem
  mapy – povaha, roční zásoby a poptávka, výměna lidí – skončili; ves neobchoduje, nekupuje, nikoho
  nedá ani nepřijme. Z obchodu zůstává zboží ve vsi (`goods.ts` – `TRADE_GOODS`, druhy dobytka
  a koní; `villageGoodStock`, `addGood` v `trade.ts`) a jeho hodnota v kg obilí
  `TRADE_GOOD_VALUES` (rešerše `research/2026-10-18-trade-values.md`) – `sellPrice` a `goodWorth`
  (zdražení zboží po zlém roce kraje, rok obchodu `tradeSeason` od 1. 11.) platí koně nové ohrady
  (`horsePenPayment`). Uložené zbytky roku sousedů (`neighbours`) smaže převod
  `fictional-neighbours` (`withoutFictionalNeighbours` v `trade/legacy-neighbours.ts`, poslední
  v `VILLAGE_MIGRATIONS` – village-core.md, Převody starších vsí); `VillageTrade` = `expeditions`
  a `nextId` (zásilka z vsi bez obchodu ho založí – `dispatchShipment`).
- **Výprava na cestě** (`TradeExpedition`; markets.md – Pravidla 10): výprava k dřívějšímu
  sousedovi uložená před koncem smyšlených sousedů doběhne – nová nevyrazí; přinese zboží,
  dobytek, koně i lidi. **Lidé na výpravě mají vlastní podíl práce** (Martin 19. 10. 2026):
  jediné pravidlo pro každou výpravu ve `state.trade.expeditions` (i zásilku a výpravu na trh) –
  `expeditionLaborToday` = `expeditionLaborNeed(state, day)` (každá výprava kolik s ní jde lidí –
  nosiči, honáci, posádky vozů –, nejvýš co jí zbývá; výprava na trh jen v okně dní – Výprava na
  trh níž), nejvýš kolik je dospělých mimo dílny; jde do `allocateDay` jako `away` hned po denním
  minimu domácností (to má přednost), před úlohami dne – výprava trvá přesně své dny cesty, zdrží
  se jen ves bez dost dospělých (výprava na trh ne – má pevný termín);
  `workExpeditions(state, allocation.away, day)` ho rozdělí mezi výpravy (v rozdělení práce dne
  nejde ze společné práce – `idle` nezmenší); `finishExpeditions` (po práci – zboží do zásob,
  kronika `trade-returned`; staré `trade-departed` v kronice zůstávají; výpravu na trh nechá – tu
  uzavře výsledek trhu). Rozdělení práce: činnost `trade`, cíl `{ kind: 'trail' }`
  – ve scéně jde výprava jako **karavana** (`scene/caravan.ts`, data `SceneVillage.expeditions`
  z `lib/caravan-view.ts`): jedna skupina po zemské stezce ve skutečném čase v oknech cesty na
  domovské mapě z výpočtu (`SceneExpedition.out` / `back`, `expeditionTimeline` – tempem pochodu
  výprav, [scene-village.md](scene-village.md) – Vlastní výprava ve scéně; `caravanHead`; po
  návratu `CARAVAN_LINGER_S` v hloučku), ne podle práce dne ani postupu v jádru – jádro výpravu
  ukončí na začátku dne návratu a scéna si karavanu i s vozy pamatuje do jejího konce
  (`ActivityMemory` v `scene/activity-memory.ts`, klíč výprava + `out.fromMilli` – `caravanKey`; naráz jich
  může jít víc, starší napřed – vůz dojede rozjetou cestu; `withoutArriving` – koupené krávy a voli
  dohrávané karavany ubudou z ohrad a `livestock.cow`, lidé přibylí po posledních datech s ní
  (`SeenCaravan.known`, nejvýš `coming.length`, ne novorozenci) z `labor.persons`, dokud nedojde); tam
  nosiči s nákladem a lidé, kteří odcházejí (`givePeople.members`), zpátky nosiči a lidé od
  souseda (`newcomerProfiles`); postavy `caravanFigures` ve `villager-plan.ts` (podíl `trade`
  se pak nekreslí; `VillagerPose.hidden` za krajem mapy; člověk vsi, který jde tam i zpátky –
  nosič, pomocník u vozu, tesař pro kování –, je jedna postava s oběma cestami `CaravanStep`:
  rozvrh dne dá člověku jedinou úlohu – `personTasks` – a s postavou jen cesty tam by se na cestě
  domů nekreslil), vůz v čele `caravanCartPlan`
  (`CartCaravan` v `cart-layout.ts`, `CartPose.hidden`); obal postav zahrne celé stezky
  s karavanou (`caravanExtent`). **Karavana nákupu u sousedů** (`purchaseCaravan` – crafts.md,
  Nákup u sousedů): `porters` = skupina nákupu (i posádky vozů), jede-li vozem, `carts` z
  `CraftPurchase.carts` a `cartCrew` `CARTS.tradeCrew` jako u výprav (Vozy, D117). Ukázka `/dev/landscape` – **Karavana**. Panel obchodu se sousedy, use-case
  `sendExpedition` ani server action zmizely (markets.md – Pravidla 1; 23. 11. 2026): tlačítko Obchod
  ve dvorci není, `VillageManor` nenese sousedy. Výprava na cestě dál doběhne v `finishExpeditions`
  a karavana a kronika ji jmenují jménem dřívějšího souseda (`legacyNeighbourName` v
  `trade/legacy-neighbours.ts` – týž los jako dřív).
  – **zásilka do vsi jiného hráče** (`TradeExpedition.kind = 'shipment'`, bez stezky, bez návratu
  zboží) je táž výprava s jinou událostí na konci: `docs/code/vassalage.md` – Zásilky mezi vsemi hráčů.
  – **výprava na trh** (`TradeExpedition.kind = 'market'`, bez stezky, zboží přijde s výsledkem
  trhu) – Výprava na trh níž.

- **Trh – ceny a zápočet** (markets.md – Pravidla 4 a 5, Rozhodnutí plánu 2, body 3 a 4; čisté
  funkce `trade/market-prices.ts` a `trade/market-clearing.ts`, typy `types-market.ts`, čísla
  `MARKET` v `rules-market.ts`). **Ceny** `MarketPrices` (mince za kg, kus nebo m³; chybí =
  výchozí): `initialPrice` = hodnota v kg obilí (`TRADE_GOOD_VALUES`) ÷ `MARKET.grainKgPerCoin`
  (90 kg obilí za minci – Martin 27. 11. 2026: „1 mince = 2.4g zlata = 90 kg obilí“; kráva 6⅔
  mince, meč 20), `priceOf` zapamatovaná nebo výchozí; `nextPrices` ze
  součtů nabídek S a seznamů D tržního dne P × (1 + `MARKET.priceStep` × (D − S) / (D + S)) – za
  den nejvýš ±10 %, **nejméně `initialPrice`** – cena práce, pod kterou nikdo neprodá (markets.md – Ves neprodá pod cenou práce, Martin 16. 12. 2026; nahoru volně; uložená nižší cena se při dalším tržním dni zvedne na ni; výchozí cena nezávisí na počasí kraje, takže žádné zdražení; zápočet se nemění), nahoře jen technická mez 1e9 × výchozí (`MAX_PRICE_RATIO` – bez ní by cena po tisících tržních dnů přerostla do `Infinity`, v JSON `null`, a dopočet po kouscích by se rozešel), zboží bez nabídky i poptávky beze změny (nový objekt). **Kurz cen** (gold.md – Mince 2,4 g zlata za 90 kg obilí, bod 3; `trade/coin-rate.ts`): trh vsi, zpráva o trhu a výsledek výpravy nesou u cen kurz `coinKg` (kg obilí za minci) – trh ho má od založení (`newMarket` – `merchantsArrive`, `joinMarket`), výsledek ho dostane s cenami (`marketResult`), zpráva ho nese s cenami a hladinou (`rememberNews`). Převod `coin-rate` (`withCoinRate`, v `VILLAGE_MIGRATIONS` za `merchant-stops`) ceny bez dnešního kurzu jednou přepočte z `MARKET.legacyGrainKgPerCoin` (15 kg) – ÷ 6 – a značku doplní; hladina a počty mincí zůstanou, ves bez trhu a bez zpráv s cenami vrátí týž objekt (zlatý otisk vsi se nemění). Výsledek výpravy ze starší schránky bez kurzu přepočte `newsPricesOf` při návratu (`applyMarketResult`). Testy `coin-rate.test.ts`. **Zápočet**
  `clearMarket(parties, prices)`: strany `MarketParty` (`key`, nabídka `offer`, seznam `wants`)
  v pořadí hostitel, pak výpravy podle příjezdu; každá prodá přesně za tolik, za kolik koupí, kus
  jen celý (`PIECE_GOODS` / `isPieceGood` v `goods.ts` – dobytek, koně, klády, vozy, kámen, kůže,
  kožešiny, lidé), kg libovolně. Kola se stropem V = min(hodnota nabídky, hodnota seznamu): strana prodá
  nejvýš za V a koupí nejvýš za V, kupci v pořadí stran a zboží seznamu v pořadí `TRADE_GOODS`, od
  prodávajících v pořadí stran; kupující koupí jen od strany svého kruhu (`tradeCircles` – silně
  souvislé komponenty grafu „kupuje od“, jinak by se prodávajícímu hodnota nevrátila). Nevyrovnaná
  strana (|utrženo − utraceno| > `TOLERANCE` = 10⁻⁷ většího z obou, relativně – výsledek nezávisí na měřítku cen) → V = min(V, utrženo, utraceno) u všech a nové
  kolo; po `CLEARING_ROUNDS` (32, technická mez, ne pravidlo) se poslední nevyrovnaná strana vyřadí
  a počítá se bez ní. Výsledek `MarketClearing`: `trades` (`MarketTrade` – kdo komu, co, kolik)
  v pořadí přidělení, `offered` / `wanted` součty celých nabídek a seznamů všech stran pro
  `nextPrices`; `partyTotals` – co strana prodala a koupila. Proti zadání plánu tři změny (návrh
  Clauda): strop omezuje, za kolik strana prodá, ne které zboží (nabídka oříznutá předem v pořadí
  `TRADE_GOODS` – obilí hostitele by vytlačilo jeho klády a dobytek), kruhy, a krok 5 vyřadí
  z nevyrovnaných poslední v pořadí stran.
  - **Vlastní potřeba vsi v ceně dne** (markets.md – Kupecká karavana, bod 6 – Martin 6. 12. 2026:
    „Ano, počítej vlastní potřebu vsi u všeho zboží“; plán kupecké ekonomiky, rozhodnutí 1 – návrh
    Clauda; `trade/price-stance.ts`): `hostPriceTotals(state, day, stance)` dává do S hostitele celou
    zásobu (`villageGoodStock`, nejméně nabídku) a do D vlastní potřebu = zásoba − nabídka + seznam
    (`marketStance`, nejméně 0) u všeho zboží kromě lidí (`PEOPLE_GOODS` i s otroky), mincí a zlata –
    ty zůstávají na nabídce a seznamu (zásoba lidí není zboží). D − S je tedy totéž co seznam −
    nabídka, jen se dělí větším D + S: ves s velkou zásobou vůči potřebě hýbe cenou méně, ves, které
    zboží chybí, ho zdraží. Maso, sýr a luštěniny pro kupce karavany (`CARAVANS.hostTripFoods`,
    `isTripFood` – Cizí kupci ve vsi níž) jsou dál celé vlastní potřebou: D = zásoba + seznam (nabídka
    se neodečte – návrh Clauda k Otázce 1), takže co kupci chtějí, cenu zvedne, tím víc, čím méně
    ho ves má. `priceTotals` přičte vlastní potřebu jen u zboží, se kterým ten den někdo
    obchoduje (`dealt` – hostitel ho nabízí nebo shání, strana ho veze nebo shání; návrh Clauda):
    zboží, které ves jen má (maso, seno pro vlastní stáda), by cenou nehnulo (D = S), jen by zapsalo
    výchozí cenu do zprávy o trhu (`PricesLine`). Rovnováha ceny v den kupců zůstává (kupci chtějí
    tolik, kolik ves nabízí), jen se k ní cena blíží pomaleji – obilí s pojistkou 3 440 kg a 90 kg
    nabídky po 120 průjezdech ≈ 5 × výchozí místo 32,9 × (`market-merchants.test.ts`). Co ves prodá
    a koupí, se nemění –
    zápočty, mincovní fáze, `othersWant` a `sellable` v `priceTotals` dál berou nabídku a seznam
    `marketStance`. Testy `price-stance.test.ts`. Vosk (hides-honey.md – Spotřeba vosku): nabídka je
    zásoba nad roční potřebou svíček, do D tak jde potřeba svíček kostelů a dvorce (`waxYearNeedKg`)
    – ves, které vosk na svíčky chybí, ho zdraží, ves bez kostela hýbe cenou jen dvorcem
    (`candles.test.ts`).
  - **Cena v mincích a hladina** (Rozhodnutí plánu 4, bod 3): za mince se platí `coinPriceOf` =
    `priceOf` × hladina trhu `VillageMarket.level` (kolik mincí proti zboží na trhu je; chybí = 1,
    pod 1 mince zdražily), nejméně `initialPrice` – za míň by prodávající prodělal. Po mincovní fázi ji posune `nextLevel(level, C, W)` = level ×
    (1 + `MARKET.priceStep` × (C − W) / (C + W)); W = 0 (na trhu není nic z toho, co
    kupující shánějí) ji nemění. Při nedostatku mincí počítá `levelBalance` (`trade/market-coins.ts`)
    jen zboží dražší než cena práce – ostatní už levnější být nemůže, takže hladinu nesnižuje. Zápočet a `nextPrices` na hladině nezávisí; mince cenu nemají
    (`nextPrices` je přeskočí) a v zápočtu nejsou (`withoutCoins`).
  - **Mincovní fáze** `coinClearing(parties, prices, level)` (`trade/market-coins.ts`, čistá funkce;
    Rozhodnutí plánu 4, body 2 a 3): strany `CoinParty` (`key`, celé mince `coins`, prodej `stock`
    a seznam `wants` bez mincí, `merchant` – cizí kupec, `fromMerchants` – seznam se kupuje jen od
    kupců: zbroj, kterou si hostitel objednal, `exchangesGold` – hostitel mění zlato za mince,
    `jewelleryG` – kapacita šperkaře, `goldPurse` – zlato z nabídky, kterým hostitel zbroj doplatí
    po mincích, 2,4 g za minci; obojí Zlato – Šperkař v mincovní fázi níž)
    v pořadí hostitel, pak přespolní podle
    příjezdu – v něm prodávají. Kupují napřed kupci, pak ostatní, v témže pořadí; u dvojice po zboží
    v pořadí `TRADE_GOODS` min(chce, má, zbývající měšec ÷ cena), kus jen celý, zlomek v kg do 1 mg
    (`NOISE_KG`) se přeskočí. Strana s `exchangesGold` po svém seznamu ještě vymění zlato nekupců
    (`exchangeOf` – od výprav v pořadí stran jen zlato, po celých mincích za cenu zlata, nejvýš za měšec;
    seznam se tím nezmenší), než přijdou na řadu výpravy (Zlato níž). Součet hodnot dvojice pod
    1 minci se zruší celý, jinak platba
    `CoinPayment` { `buyer`, `seller`, `coins` } = součet nahoru na celé mince (prodávající neprodá
    pod cenou, kupující přeplatí nejvýš minci). **Zboží v kg za celé mince dolů** (gold.md – Mince
    2,4 g zlata za 90 kg obilí, bod 9; `wholeCoinsDown`): kupující, který není kupec (výprava,
    správce, hostitel), zaplatí z platby za košík celé mince dolů a zboží v kg se mu ubere od konce
    košíku, ať je ty mince pokryjí – 100 kg obilí (1,11 mince) je 90 kg za 1 minci, 50 kg nic. Kusy
    a zlato se nedělí: stojí-li samy přes celé mince, platí se za ně nahoru a kg se vejdou do
    přeplatku celé (kráva 6,67 + 20 kg obilí = 7 mincí). Šperkař kupujícího platí i tady
    `jewelledPayment` (kg, které mince pokryjí, `jewelledWorth`); cizí kupec platí dál nahoru – ve
    prospěch vsi. Mince na seznam nahoru (`moneyFor` správce v `steward-market.ts`) tak stačí i na
    dalšího prodávajícího – za kg nikdo nepřeplatí. Utržené mince smí prodávající týž den utratit, je-li
    mezi kupujícími za ním. Měšec nikdy neklesne pod 0 a součet plateb je nula. Výsledek
    `CoinClearing`: `trades` (`MarketTrade`), `payments`, `available` (C = Σ min(mince, hodnota
    seznamu) kupujících, kteří mají mince i seznam) a `sought` (W = Σ přes zboží (O + min(součet
    ostatních seznamů kupujících, součet nabídek všech stran − O)) × cena, O = min(seznamy
    `fromMerchants`, nabídky kupců) – objednávka zbroje jen proti zbroji kupců) – obojí ze začátku
    fáze a bez zlata (`LEVEL_GOODS` – kov za kov není poptávka po zboží; strana jen se zlatem na
    seznamu kupující hladiny není), a `jewelleryUsed` (kolik kapacity šperkaře která strana
    spotřebovala, jen kladné; nikdo – chybí, takže trh bez šperkaře vrací totéž co dřív). Prahy
    zaokrouhlení jsou
    technické meze, ne pravidla. V mincovní fázi je „kupec“ jen cizí kupec, kdo nakupuje, je
    „kupující“.

- **Trh – co ves nabízí a shání, zpráva na pivo** (markets.md – Pravidla 3 a 8, Rozhodnutí plánu 2,
  body 5 a 7; Rozhodnutí plánu 3, bod 5). `marketStance(state, day)` (`trade/market-stance.ts`)
  vrátí `MarketStance` (`offer`, `wants`) hostitelské vsi – makrokomodity výhledu dávek a výrobky
  dílen, `stewardOutlook` se počítá jednou a `villageSpare` celý se nevolá. Obilí: nabídka
  `grainSpareKg`, shání `grainReserveKg − grainOnHandKg` (`vassalage/spare.ts`); krávy a voli:
  nabídka `cattleSpare`, shání krav `breedingCows + oxenCalvesWanted − krávy` (celé nahoru)
  a vycvičených volů `oxenTrainingTarget − villageOxen − oxenComing`; koně po druzích: nabídka
  `min(horsesForSale, horsesOf − chce)`, shání `chce − horsesOf` (`chce` = `horsesWanted`);
  klády a kámen jen nabízí celou hromadu. Výrobky dílen (plán 3): nabídka nad vlastní potřebu –
  nástroje `toolEquipmentKg − toolNeedKg`, keramika a dřevěné nářadí zásoba (`craftStocks`) nad
  `craftTargets`, hřivny `ironBarsKg − smithBarsTargetKg`; shání jen bez vlastního pracujícího
  řemeslníka (`ownCraftsmanWorks` – kovář, hrnčíř, tesař) do potřeby – nástroje
  `toolNeedKg − toolEquipmentKg`, keramika a dřevěné nářadí `craftTargets − zásoba`; hřivny ne –
  jsou polotovar kováře (Martin 4. 12. 2026), kování vozu ves bez kováře shání výpravou vesničanů
  (Vesničané na trhu). Vozy po druzích: nabídka volné vozy
  (`idleCartsOf`) nad vozy, které ves chce (`cartsWanted` = `cartTargets[druh]`, `draft.ts`), bez
  vlastního pracujícího tesaře shání jeden vůz druhu `missingCart`. Nabídku výrobků dílen a vozů
  počítá `craftOffer(state, day)` – bez výhledu správce, levně; volá ji i `fillOrders`. Med, vosk a kožešiny (plán 4, Rozhodnutí 6 –
  jen `state.wares`, nabídka vždy celé dolů): vosk zásoba `waxKg` nad roční potřebu svíček
  `waxYearNeedKg` (`wares/candles.ts` – village-livestock.md, Svíčky; hides-honey.md – Spotřeba
  vosku); vosk, který kostelům s knězem chybí na rok svíček (`churchWaxMissingKg`), ves shání za
  celé mince jako víno na přijímání – `wholeCoinsPurchase(chybí, coinPriceOf(…, 'wax'))`
  (`wine-need.ts`; za výchozí cenu chybí 2 kg → 3 kg za 1 minci; Martin 7. 12. 2026: „Vosk se dá
  normálně nakupovat i prodávat“, celá mince návrh Clauda – nákup pod minci mincovní fáze ruší);
  dvorec vosk neshání. Med a kožešiny nikdy ve wants. Kožešiny
  `sheepFurs + wildFurs − yearlyNeed(…).furs` (`wares/hides.ts`), med `honeyKg − HONEY.kgPerPersonYear ×
lidé` a jen s obilím nad pojistkou (`grainSpareKg > 0`; výhled `outlook` už ve `marketStance` je).
  Seno (Seno na trhu níž): nabídka `haySpareKg` (`vassalage/spare.ts` – zásoba nad zimní potřebu
  stád, volů a koní se slámou letošní zimy `strawComingKg` jako porážka 1. 11., táž jako výhled
  dávek), nikdy ve wants.
  Nabídku berou i cizí kupci (`trade/merchants.ts`) a vozí ji roční výprava správce, drahé napřed
  (`fitToCrew` – village-steward.md, Správce na trhu). Jídlo (maso, sýr, luštěniny), kůže
  a uhlí hostitel nenabízí ani neshání. Lidi nabízí, bez kterých ves pole udrží
  (`peopleSpare` z `vassalage/spare.ts` – po druzích, které jde vybrat celé najednou:
  `emigrantGroups` přes všechny druhy), a shání rodiny, když je půdy víc než práce (`peopleWanted`
  – Lidé na trhu níž). Nabídka je nejvýš `villageGoodStock`,
  nulové položky se nezapisují, stav se nemění. `horsesOf(state, druh, day)`
  (`trade/horse-trade.ts`) počítá koně druhu v ohradách i pod jezdcem (prodat jde jen
  `horsesForSale`). `villageReport(state, day)`
  (`trade/village-report.ts`) složí `VillageReport`: lidé a hotová obydlí `roughCount` (násobek
  `MARKET.report.round`, nejméně 5), řemesla s pracujícím řemeslníkem (`ownCraftsmanWorks`) v pořadí
  potter, smith, burner, carpenter a obchodníci z `state.market.arrivals` (`VillageMarket`) od
  nejnovějšího, nejvýš `MARKET.report.traders` – technický strop paměti vsi, ne pravidlo hry (návrh
  Clauda; příjezd kupců je v nich bez jména a vsi se značkou `merchants`). Ves se zastávkami stezky
  (`state.merchantStops`) ví den příštích kupců – `VillageReport.merchants` =
  `nextMerchantVisit(stops, day).day` (≥ den zprávy; chybí bez zastávek nebo bez příjezdu do konce
  světa).
- **Trh ve vsi** (markets.md – Pravidla 2, 3, 5 a 8, Rozhodnutí plánu 2, body 4–7; `trade/market.ts`,
  typy `types-market.ts`). Trh drží stav hostitelské vsi (`VillageState.market` – `VillageMarket`:
  ceny `prices`, hladina `level?`, výpravy a cizí kupci na trhu `visitors` (Cizí kupci ve vsi níž),
  `nextOrder`, paměť příjezdů `arrivals`) a počítá jen ze stavu hostitele a událostí schránky dne,
  takže výsledek nezávisí na kouscích dopočtu.
  - **Příjezd:** událost schránky `market-arrive` s `MarketArrival` (klíč `market:<domovská
ves>:<id výpravy>`, `stayDays`, `travelDays`, zboží `goods` – koně i tady jako počty po
    druzích, koně po kusech `MarketHorse` { `good`, `horse` }, seznam `wants`, zpráva na pivo
    `report`). `joinMarket(state, day, arrival)` založí trh, chybí-li, přidá návštěvníka
    `MarketVisitor` s `order` = `nextOrder` a `lastDay` = den + `stayDays` − 1 (kopie, kladné
    položky; počty koní ve zboží jsou počty kusů v `horses` po druzích – kůň, který nepřišel, se
    neprodá), poznámku do `arrivals` (posledních `MARKET.report.traders`), zprávu o domovské vsi
    (`rememberNews` → `VillageState.news`, `VillageNews` – jedna na ves, novější `report.day`
    vyhrává, při stejném dni pozdější zpráva; zpráva bez cen – hosté, kovář, sňatek – známé
    `prices` a `level` nepřepíše a starší zpráva s cenami je doplní, jen když ves žádné nezná –
    preflight plánu 4, M15) a kroniku `market-arrived` s vsí výpravy
    (`villageId` – Rozhodnutí plánu 3, bod 15); směr od domovské vsi `MarketArrival.firstStep`
    si návštěvník nese (`MarketVisitor.firstStep`, chybí u starších příjezdů). Týž klíč podruhé
    (výprava na trhu nebo její výsledek v odchozí schránce) nic neudělá. Kovář souseda
    (`MarketArrival.service` → `MarketVisitor.service`, Rozhodnutí plánu 3, bod 9) kuje hned po
    příjezdu (`serveShoeing` – village-livestock.md, Kovář souseda; kronika `horses-shod` za
    `market-arrived`). Partner za hledajícím (`MarketArrival.kin` → `MarketVisitor.kin`,
    Rozhodnutí plánu 3, bod 11) zbožím není (lidé příjezdu se do `goods` nepočítají) – usadí se hned
    po příjezdu (`receiveKin` – village-people.md, Sňatky – se sousedy; kronika svatby nebo
    `newcomer` za `market-arrived`).
  - **Tržní den:** `marketDay(state, day)` – krok dne hned po událostech schránky a příjezdu kupců
    (village-core.md – Pořadí práce dne). Bez návštěvníků nic (stav beze změny, klíč `market`
    nevznikne). Výprava se `service` (kovář souseda) ani doprovod partnera (`kin`) neobchodují –
    jen v poslední den odjedou; jsou-li na trhu jen ony, tržní den není (ceny stojí). Jinak dva
    zápočty (`clearMarket` za ceny `market.prices`, nabídky a seznamy `withoutCoins`) a mincovní
    fáze, vše se stranami hostitel (`'host'`) a návštěvníci podle `order`: napřed zápočet
    řemeslníků – výrobky dílen jen za obilí a luštěniny (`craftStance`, `craftParties` – Obilí za
    výrobky níž; bez nich se přeskočí), pak dnešní zápočet se zbytkem zboží – hostitel
    `marketStance` bez toho, co prodal v prvním (`goodsLeft`), návštěvníci, co jim zbylo, a nakonec
    mincovní fáze (níž). Vyrovnání po každé fázi (`settleTrades`):
    hostitel prodané ubere (`addGood` záporně, koně `takeHorses` v pořadí prodeje) a koupené přidá
    (`addGood`, koně `addHorses`); návštěvníkovi ubude z `goods` a `wants` a přibude do `sold`
    a `bought`, koupení koně po kusech do `boughtHorses` – od hostitele z `takeHorses`, od výpravy
    její první kusy druhu; lidé po skupinách – hostitel vybere prodané najednou (`leavingGroups`),
    odejdou ve směru kupující výpravy do jejích `boughtPeople` (`sendPeople`), od výpravy první
    skupiny druhu (`takeVisitorPeople`) – k jiné výpravě do `boughtPeople`, hostitel je hned usadí
    (`settlePeople`, kronika `newcomer` za `market-held`); zbytky do šumu plovoucí čárky se smažou; prodej zakázkového zboží vsi se
    zakázkou ji zmenší, hotovou uzavře (`reduceOrder` – Zakázky níž). Pak
    `market.prices = nextPrices(…)` z nabídky S a poptávky D dne (`priceTotals` – součty
    `totalGoods` původních nabídek a seznamů bez mincí, hostitel celou zásobou a vlastní potřebou
    – `hostPriceTotals`, Trh – ceny a zápočet výš –, i s obilím za výrobky, jako v jednom
    zápočtu; cizí kupci: Cizí kupci ve vsi níž – Ceny dne) a kronika `market-held` (co ves prodala
    a koupila ve všech fázích, i mince – jen když něco).
  - **Mincovní fáze** `coinPhase` (Rozhodnutí plánu 4, body 2–4 a 15; mutuje): spustí se, jen když
    nějaký návštěvník veze mince (`goods.coins`) a něco mu na seznamu zbylo, nebo má ves mince
    a objednanou zbroj v den kupců (`armsBuyer` – Cizí kupci ve vsi níž, Objednávka zbroje), nebo
    má ves mince a přespolní výprava (ne kupec) nabízí zlato aspoň za minci (výměna – Zlato níž) – mince
    v zásobě vsi ji samy nespustí a trh bez mincí je bit po bitu jako dřív. Cizí kupec (měšec bez dna,
    poptávka po zlatě skoro vždy) ji spustí, jen když je na trhu něco z jeho poptávky – v nabídce
    hostitele (lidé nejvýš z nabídky), ve zlatě vsi (`hostGold`) nebo v nákladu ostatních stran; den
    kupců bez toho vrátí prázdný výsledek jako dřívější fáze naprázdno (výkon – součty dne
    v `marketDay` i stav bit po bitu stejně, testy `market-merchants-purse.test.ts`). Strany `coinClearing`:
    hostitel (bez objednávky 0 mincí a prázdný seznam – jen prodává, s objednávkou mince vsi, zlato
    k doplacení `goldPurse` a objednaná zbroj, nic jiného za mince nekoupí; s výměnou mince vsi
    a `exchangesGold`; kapacita šperkaře vsi `jewelleryOf`; `stock` =
    nabídka bez prodaného v obou zápočtech a zlato vsi i se zlomkem `hostGold`, lidí nejvýš tolik
    skupin, kolik jich po zápočtech doopravdy odejde –
    `leavingGroups`) a návštěvníci (`goods` a `wants` bez mincí, `merchant` – cizí kupec, kupuje
    první, `jewelleryG` – kapacita šperkaře výpravy `MarketVisitor.jewelleryG`). Objednanou zbroj
    spustí fázi i samo zlato vsi (mince + `goldPurse` > 0). Spotřebovanou kapacitu (`jewelleryUsed`)
    po fázi ubere `useJewellery` vsi i výpravě (bez šumu plovoucí čárky – `withoutNoise`, nula pole
    smaže); spotřebu kupujícího (mince × 2,4 g) i kov výpravy (`tripJewelleryG`) zaokrouhlí `roundGold`.
    Obchody vyrovná `settleTrades` (koně, vozy a lidé po kusech jako v zápočtu, zakázky
    `reduceOrder`), mince přesune `payCoins` – u návštěvníka jen `goods.coins` (ne `sold` / `bought`,
    domů jdou v `unsold`; součty zaplacených a přijatých `MarketVisitor.coinsPaid` a `coinsGot` jsou
    jen do kroniky návratu – Rozhodnutí plánu 4, bod 9, cizí kupec je nemá), u hostitele `VillageState.coins`; v kronice
    `market-held` jsou mince hostitele v `bought.coins` (získané) a `sold.coins` (zaplacené). Hladinu
    `market.level` posune
    `nextLevel`, hladina 1 ze stavu zmizí. Výprava vesničanů (`MarketArrival.by` = `villagers`,
    přes `departMarketInPlace` až do `MarketVisitor.by`) v mincovní fázi jen prodává – má
    `wants: {}`, mince jdou domů (Martin 25. 11. 2026: „Mince utrácí jen vojvoda/správce“). Dokud
    má na seznamu výrobek dílny, na který hostitel zakázku vezme (pracuje řemeslník, výprava ho tu
    nevyzvedla hotový), obilí a luštěniny za mince neprodá (`coinPhaseStock`, návrh Clauda) – nechá si
    je na zakázku, kterou při odjezdu zapíše `recordOrders` (mincemi vesničané platit nesmějí);
    ostatní zbytky (krávy, hřivny…) za mince prodá. Výprava hráče `by` nemá, správcova nese
    `steward` – obě kupují i prodávají za mince jako dosud.
  - **Odjezd:** návštěvník s `lastDay ≤ day` odjede (`departVisitors`) – do odchozí schránky
    `VillageState.outbox` (`VillageMail` { `villageId`, `day`, `ref`, `body` } – tvar nové události
    schránky; cizí kupec domov nemá a nic neposílá – Cizí kupci ve vsi níž) jde
    `market-result` k domovské vsi na den `day + 1 + travelDays` (`ref` `marketResultRef` =
    `…:out`; příjezd má `marketArrivalRef` = `…:in`) se zprávou o hostiteli (`villageReport`), cenami
    trhu, hladinou (`level`, jen ≠ 1) a zakázkami, které hostitel zapsal (`recordOrders` – Zakázky
    níž). `marketResult` je jediné
    místo, kde vzniká `MarketResult` (`sold`, `bought`, `unsold` – co zbylo, i mince, koně domů
    `horses` – neprodaní i koupení, lidé – neprodaní vlastní `people?` a koupení `newcomers?`,
    zaplacené a přijaté mince `coinsPaid?` a `coinsGot?` (jen kladné; v `sold` a `bought` mince
    nejsou, připsaly by se podruhé), `report?`, `prices?`, `level?`, `returned?`, `ordered?`);
    nepoužitý příjezd nic neprodal ani nekoupil a domů jde vše, co vezl, i lidé. Výsledek použije domovská
    ves (`applyMarketResult` – Výprava na trh níž); odchozí schránku doručí `deliverVillageMail`
    (Pošta mezi vsemi níž).
  - **Koně:** `takeHorses(state, druh, n, day)` (`horse-trade.ts`) – koně z `horsesToSell`
    odejdou z ohrad a vrátí se jako `TradedHorse` (den narození, pohlaví, výcvik); používá ho
    i `dispatchShipment` (zásilky beze změny výsledku), `removeHorses` je `takeHorses` bez výsledku.
  - **Stav:** `market`, `outbox` a `news` jsou volitelné a zapíšou se až při prvním použití –
    ves bez návštěv simuluje stejně (zlaté otisky beze změny), převod se nepřidává. Zaniklá ves se
    nesimuluje a schránku nepoužije.
- **Odvoz z vsi ve válce** – výprava pro věci z vlastní vsi místo trhu (`sendFetchParty`, přehled
  nese `MarketVillage.fetch`): `journey.md` – Výprava pro věci.
- **Výprava na trh** (markets.md – Pravidla 2 a 3, Rozhodnutí plánu 2, body 1, 2 a 6;
  `trade/market-trip.ts`, typy `MarketOrder`, `MarketTarget`, `MarketTrip` v `types-market.ts`,
  čísla `MARKET.minStayDays`, tempo `TRAVEL`). Výprava domovské vsi je druh karavany
  (`TradeExpedition.kind = 'market'`, `trailId` −1, `destination` { `cells`, `firstStep` },
  `market` – `MarketTrip`: klíč, hostitel, seznam, pobyt, dny cesty, `arriveDay`, `returnDay`
  a `oxen?` – voli pro koupené vozy; `homeMilli?` – tisíciny dne na domovské mapě jedním směrem
  v den odjezdu, pro scénu – chybí u výprav uložených před tempem výprav).
  - **Dny** (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo – Úloha 2; „ráno tam, večer
    zpět“ k sousedovi skončilo – Martin 5. 12. 2026: „ano“): tempem výprav po úsecích map –
    `marketTargetStages(state, target)` = `homeTravelStages` (world.md – Tempo cest mezi vsemi):
    domovská mapa ze stezky vsi, `target.cells` dalších map z `MarketTarget.crossings` (index 0 =
    první mapa za domovem, poslední hostitel; chybí = typická mapa `TRAVEL_MAP_MILLI_DAYS`);
    vstup kontroly `MarketTripCheck.stages`. Dny cesty = `travelLegDays` nohy (nahoru na celé dny,
    nejméně 1) – k sousedovi přes typické mapy 2 × 2,584 dne → 6 dní tam a 6 zpět, o mapu dál 11. Výsledek kontroly nese `homeMilli` (`stages[0]`) a po zemi `legs` { `there`, `back` }
    (`TravelLeg` s objížďkami a čekáním; zpět úseky pozpátku). Výprava vyrazí ráno dne po odeslání
    (`departDay` = dnešek + 1 – dnešek vsi je spočtený), `arriveDay` = `departDay` + cesta, tržní
    dny `arriveDay` … `arriveDay` + pobyt − 1, `returnDay` = `arriveDay` + pobyt + cesta zpět je
    první den doma. Cíle z okolí (`nearbyTarget`) nesou `crossings` z `NearbyVillage.crossing`
    (`nearbyLeg`). **Fakta map** (plán 2026-12-05-travel-tempo – Úloha 3): přehled trhu
    (`MarketVillage.stages`, `travelDays`) i `sendMarketExpedition` (`MarketTarget.crossings`) berou
    přejezdy map cesty z `crossingsOfRoutes` (world.md – Tempo cest mezi vsemi – `routeCrossings`;
    jeden dotaz `mapsOn` přes mapy všech cest přehledu, `MarketDeps.caravans`); odříznutý rod bez
    dotazu (typické mapy). Náhled ve webu předá `stages` kontrole jádra.
  - **Posel běží** (travel.md – Pravidla 1; Martin 6. 12. 2026: „předpokládejme, že posel běží“;
    plán 2026-12-05-travel-tempo – Úloha 12): dotaz na kováře (`smith-ask`), dotaz na partnera
    (`kin-ask`) a zpráva o hotové zakázce (`order-ready`) jdou na den dnešek + 1 +
    `messengerDays(state, target)` – úseky výpravy k té vsi (`marketTargetStages`, cíl z okolí
    přes `nearbyLeg`; kupující zakázky mimo okolí jako sousední mapa), dny `messengerLegDays`
    (world.md – Tempo cest mezi vsemi): tisíciny ÷ `TRAVEL.messengerSpeedup` (2) nahoru na celé
    dny, nejméně 1 – k sousedovi přes typické mapy 3 dny, o mapu dál 6.
  - **Za povodně** (plán mostů, mýta a karavan – Úloha 18; Martin 4. 12. 2026 na „výprava na trh
    (i zásilka) u zatopené řeky počká, až voda opadne (nejvýš 3 dny), jinou cestu nehledá, přes most
    projde“: „Ano“): `MarketTarget.fords` – brody řek kostry na mapách mezi domovem a hostitelem
    (`routeFloodFords` v `application/nearby.ts` při odeslání hráčem, `world/route-floods.ts` –
    `routeRiverSteps`); kontrola (`checkMarketTrip`, vstup `fords`) po zemi přičte čekání
    `legFloodWaits` v den průchodu mapou s brodem (výprava dojde doprostřed té mapy – po úsecích,
    objížďkách a čekání před ní; za povodně čeká na kraji mapy) – tam od `departDay`, zpět od konce
    pobytu – do `travelDays`, zpět do `backDays` (na výpravě po zemi jen, když se
    liší od cesty tam; hostitel výsledek pošle za `travelDays` příjezdu = `backDays`). Člun brod
    nepřechází. Domovská mapa a mapa hostitele se nepočítají (brody ve vsi zavírá ves sama), takže
    výpravy vesničanů, správce a kováře na sousední mapy nečekají nikdy (návrh Clauda). Přehled
    trhu (`MarketVillage.travelDays`) a náhled ve webu čekání neukazují – den určí server při
    odeslání. Testy `trade/__tests__/market-trip-floods.test.ts`, `application/__tests__/market.test.ts`
    (výprava přes mapu s povodní).
  - **U hlídek** (docs/design/patrols.md – Rozhodnutí plánu 7; plán 2026-12-05-patrols – Úloha 10):
    `sendMarketExpedition` vedle brodů přečte registr hlídek na mapách cesty (`routePatrolsOf`
    v `application/nearby.ts`, `MarketDeps.patrols`; branky dvorců domova a hostitele
    `villageGateOf` jen pro mapu s hlídkou; odříznutý rod žádné) → `MarketTarget.patrols`
    (`RoutePatrols` – výroky na cestě tam i zpět, journey.md – Hlídky, Cesta výpravy bez chůze).
    Kontrola (`checkMarketTrip`, vstupy `patrols` a `coins` – `planMarketTrip` dá mince vsi) po
    nosičích rozhodne `routeTolls`: vlastní hlídka bez průchodu → „Hlídka na cestě výpravu
    nepustí.“ (`PATROL_BLOCKED_REASON`); mýto na domovské či cílové mapě nad mince mimo `give` →
    „Na mýto na cestě ves nemá.“ (`PATROL_TOLL_REASON`); mapu mezi nimi s mýtem dražším než
    přejezd mapy lidí výpravy (`tripDayCoins` – kovář sám jeden – × `TRAVEL_MAP_MILLI_DAYS` ÷ 1000)
    objede – přejezd mapy navíc (`RouteTolls.detourMaps` → `TravelLeg.detours`, zpět index
    `stages.length − 1 − i`) v `travelDays` / `backDays`; brod za objetou mapou se přechází až po
    objížďce. Člunem objetá mapa přidá ⌈přejezdy ÷ 1000⌉ dní. Výsledek `tollCoins` a `tollPaid` (komu
    kolik, tam i zpět jednou); `departPlanned` je zaplatí (`payRouteTolls`): mince ubudou vsi
    a do odchozí schránky jde `toll-paid` vsi každé hlídky na `departDay` (`ref`
    `toll:<klíč výpravy>:<hlídka>`), use-case ji hned doručí. Výpravy vesničanů, správce, kováře
    a partnera (`departMarketInPlace`) berou cíle ze snímku okolí (`nearbyTarget`) bez hlídek –
    simulace vsi registr nečte (jako brody). Přehled trhu a náhled ve webu hlídky neukazují; důvod
    odmítnutí vrátí server. Testy `trade/__tests__/market-trip-patrol.test.ts`,
    `application/__tests__/market-patrol.test.ts`.
  - **Lidé:** `marketCrew(give, wants, carts)` – jedna jízda: vozy (`tradeCarts`, v jeho pořadí)
    vezou kg zboží a celé klády, s každým `CARTS.tradeCrew` lidí; co se nevejde, nesou nosiči
    (`TRADE.porterKg`), klády po `TRADE.logCarriers`, dobytek a koně ženou honáci; kámen se
    nakládá jako u zásilky vazala (`shipment.ts`) – na každý započatý náklad čtyřkoláku
    `CARTS.tradeCrew` lidí, vůz netřeba; nosiči = víc z cesty tam (`give`) a zpět (`wants`),
    aspoň 1; zvolí počet vozů s nejméně lidmi (při shodě méně vozů).
  - **Člunem** (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo – Úloha 10a, Rozhodnutí
    plánu, body 4 a 6): `marketTransport(give, wants, carts, trip)` – jediná volba dopravy (kontrola
    výpravy i vesničané; `TransportTrip.stages`). Po zemi = `marketCrew` a `travelLegDays` úseků tam
    i zpět. Člunem jede **celá
    výprava** (návrh Clauda): `boatCrew` – kg zboží, klády i kámen po kg na čluny po
    `BOATS.loadKg`, nejméně člunů pro cestu tam i zpět, aspoň jeden, `BOATS.crew` lidí na člun;
    dobytek, koně, lidé na prodej a vozy (táhnou je voli) do člunu nejdou – výprava s nimi jde po
    zemi. Člun jen s čluny doma (`tradeHomeBoats` – ves s molem v provozu, bez člunů na jiné
    výpravě), s cílem na řece (`MarketTarget.river` – `riverPath` po proudu / proti proudu), posádkou
    nejvýš volní dospělí, návratem nejpozději jako po zemi a menší prací (lidé × dny cesty
    a pobytu; při shodě po zemi). Dny: `boatTravelDays(river)` – každým směrem `boatLegDays`
    (`trade/travel-stages.ts`; plán 2026-12-05-travel-tempo – Návrh Clauda 4): ⌈mapy řeky ×
    `TRAVEL_MAP_MILLI_DAYS` × `TEAM_TRAVEL.speedMps` ÷ rychlost ÷ 1000⌉, nejméně 1 – člun drží
    poměr k chůzi (k sousedovi po proudu 3 dny, proti proudu 7; k cíli po proudu tam
    `BOATS.downMps`, zpět `upMps`). Výsledek
    kontroly má navíc `boats` a `backDays` (jen člunem), plán `boatIds`, výprava
    `TradeExpedition.boats` (pryč do `returnDay` – `boatsAway`, `marketTripsDay` je smaže),
    `MarketTrip.boats` a `backDays`, `days` = tam + pobyt + zpět, příjezd `travelDays` = dny domů.
    Bez člunů, mola nebo řeky bit po bitu jako dřív.
  - **Kontroly:** `checkMarketTrip(order, input)` – jediné místo (server i náhled ve webu, vstup
    `MarketTripCheck` bez stavu – `stock`, `homeCarts` (`tradeHomeCarts`, bez ohledu na voly),
    `oxenHome`, `adults`, `cells`, `day`, čluny `homeBoats`, `hasPier` a řeka `river`): tvar objednávky (`orderShapeOk` – konečná nezáporná čísla,
    kusové zboží celé, mince ne v seznamu `wants`; jinak `MARKET_BAD_ORDER`), pobyt celé dny ≥
    `minStayDays` (`MARKET_STAY`), zboží nejvýš `villageGoodStock` (`MARKET_OVER_STOCK`), prodaný vůz
    nejede jako dopravní
    (`withoutSoldCarts` – z `homeCarts` odejde posledních `give[g]` vozů druhu, v pořadí
    `tradeHomeCarts` nejmladší volné, tytéž, které prodá `removeIdleCart`; odjede bez spřežení jako
    prodaní voli), vozy jen s voly, které po prodeji zbudou (`cartsWithOxen` nad zbylými vozy
    s `oxenHome − give.trainedOxen` – sdílí ho `tradeCarts`), nosiči nejvýš volní dospělí
    (`MARKET_NO_PEOPLE`; lidé na prodej nosiči nejsou – `planMarketTrip` počítá volné dospělé nad
    mělkou kopií vsi bez nich, `withoutGroups`, a jejich zásobu jako počet skupin, které s celým
    `give` odejdou – `leavingGroups`; stejně počítá roční výprava správce), koupené vozy jen s voly, kteří zbudou po prodeji i dopravních vozech
    (`oxenForCarts(wants)` = Σ `cartOxen(druh)` × kusy – `MARKET_NO_OXEN`; Rozhodnutí plánu 3,
    bod 4), návrat před koncem světa (`MARKET_WORLD_END`). Výsledek nese `oxen` – hráč voly
    nezadává, spočítá je server i náhled touž funkcí. Prázdné `give` i `wants` jsou dovolené
    (výprava na pivo). Kovář souseda jde sám (`MarketTripCheck.alone` – Rozhodnutí plánu 3, bod 9):
    `porters` 0, `carts` 0, volní dospělí se nekontrolují. `planMarketTrip(…, { alone? })` vstup
    složí ze stavu a přidá `cartIds` (jen ze zbylých
    vozů); `marketFreeAdults(state, day)` = dospělí mimo lidi pryč (`awayFromWork`)
    − `expeditionLaborNeed(day + 1)` − `purchaseTravelers` − `ironTripHelpers` (jeden pomocník
    pro server i náhled).
  - **Odchod:** `departMarket(state, day, order, target)` = kopie stavu + `departMarketInPlace(state,
day, order, target, { by?, seedKg?, alone?, service?, kin?, people? })` (mutuje – i krok dne bez klonu celé vsi; den
    jde parametrem, `lastDay` se nemění; odmítnutí `planMarketTrip` stav nezmění): zboží `give` odejde
    (`addGood` záporně – prodané vozy `removeIdleCart`, koně po kusech `takeHorses`), výprava s
    `porters`, `carts`, `days` = 2 × cesta + pobyt a `cost` = nosiči × dny, voli pro koupené vozy
    `market.oxen`, kdo ji poslal `TradeExpedition.by` (`TripBy` – `villagers`, `steward`, `smith`,
    `kin`; chybí = hráč), klíč `market:<domovská ves>:<id>`; do odchozí schránky příjezd
    (`market-arrive`, `marketArrivalRef`) k hostiteli na `arriveDay` se zprávou na pivo o domovské
    vsi (`villageReport` – před odchodem zboží) a směrem `firstStep` a kronika `market-departed`
    s hostitelem `villageId` a `by` (Úloha 11 podle `villageId` maskuje jména pro cizího správce).
    **Výprava kováře** (Rozhodnutí plánu 3, bod 9; `answerSmithAsk` – village-livestock.md, Kovář
    souseda): `by: 'smith'`, `alone` – kovář jde sám, `porters` 0, bez vozů, `cost` 0 (pryč je jako
    `Person.away` `'craft'`); `give` = hřivny na koně, `wants` prázdné, příjezd nese `service`
    { `kind: 'shoeing'`, `horses` }. U hostitele do zápočtu nevstupuje (Trh ve vsi výš); výsledek
    s poplatkem v `bought` a nespotřebovanými hřivnami v `unsold` jde domů jako u každé výpravy.
    **Výprava partnera** (Rozhodnutí plánu 3, bod 11; `answerKinAsk` – village-people.md, Sňatky –
    se sousedy): `by: 'kin'`, `kin` (`MarketKin` – id hledajícího, `extraWife`) a `people` – partner,
    který už odešel ze vsi (`sendPeople`); v příjezdu je v `people` za lidmi z `give`, ve zboží ani
    v `give` výpravy není. `give` / `wants` prázdné, doprovod aspoň 1 nosič.
    `marketCarryKg(adults, carts)` – obráceně k `marketCrew`: kolik kg nošeného zboží unese jedna
    cesta s nejvýš `adults` lidmi a vozy `carts` (vesničané podle toho nakoupí jen to, co unesou).
  - **Mince** (Rozhodnutí plánu 4, body 1 a 4; Martin 25. 11. 2026: „Mince utrácí jen
    vojvoda/správce“): hráč je dává do „Dáš“ (`give.coins` – celé kusy, nejvýš zásoba; kontroly jako
    u ostatního zboží; správce svým výpravám – village-steward.md, Správce na trhu), na seznam
    „Dostaneš“ se nedávají (`MARKET_BAD_ORDER` – prodávající je bere za cokoli, co nabízí) a nic jiného
    se nevolí. Mince výpravy jsou jen ty v nákladu (`goods.coins`): při odjezdu ubydou vsi (`addGood`
    záporně), v mincovní fázi (`coinPhase` – Trh ve vsi výš) za ně výprava koupí, co jí po zápočtech na
    seznamu zbylo, a co neutratí, přijde domů v `unsold` – ze zásoby vsi se za výpravu podruhé neplatí.
    **Měšec má jediný zdroj pravdy** (Rozhodnutí plánu 4, bod 9): `goods.coins` výpravy – příjmy
    mincovní fáze ho zvýší, výdaje sníží a jeho stav při odjezdu je `unsold.coins` výsledku. Kudy jdou
    mince, když domov nebo hostitel zanikne: Pošta mezi vsemi níž.
    **Cesta domů:** nosiče počítá `marketCrew` z celého seznamu `wants` a mince nic neváží
    (`carryKg` 0), takže nákup za mince drží nosnost cesty domů stejně jako zápočet – koupí se nejvýš
    seznam a ten, který volní lidé neunesou, odmítne kontrola (`MARKET_NO_PEOPLE`) i náhled; plná
    posádka s mincemi vyjede. Neprodané zboží se do cesty zpět nepočítá jako dosud (Rozhodnutí
    plánu 2, bod 2).
  - **Zlato a kapacita šperkaře** (gold.md – Pravidla 4; Rozhodnutí plánu 6, body 6 a 9; Martin 22. 11. 2026: „I mezi vesnicemi“): zlato jede v nákladu jako mince (`give.gold` – celé gramy,
    ubude vsi, co zbude, je v `unsold`). Výprava hráče a správce si veze kapacitu šperkaře
    `tripJewelleryG(state, give, by)` = min(`jewelleryOf`, mince × `GOLD.coinGrams` + gramy zlata
    v nákladu na setiny – `roundGold`, ne 7,199999999999999 g za 3 mince), výprava vesničanů nic (mince neutrácí). `departPlanned` ji spočítá ze vsi **před**
    odchodem nákladu (po něm by `jewelleryOf` vyšla 0), ve vsi ji ubere (`useJewellery` – uložená
    kapacita tak smí kov vsi přerůst, dokud se výprava nevrátí; použitelná je dál nejvýš kov)
    a zapíše `MarketArrival.jewelleryG` (jen kladnou). `joinMarket` ji předá do
    `MarketVisitor.jewelleryG`, mincovní fáze ji použije a ubere (Zlato – Šperkař v mincovní fázi
    níž), `marketResult` vrátí zbytek v `MarketResult.jewelleryG` (jen kladný; i výsledek `returned`
    nepoužitého příjezdu nebo výpravy, která stála na trhu zaniklého hostitele) a `applyMarketResult`
    ho přičte `addJewellery` až po vráceném a koupeném zboží – uloženou kapacitu ořízne na kov, který
    ves po návratu má (výprava, která koupila zlato od šperkaře, si kapacitu nechá celou, i když jí
    kovu ubylo – ořízne se až doma). Výsledek bez kapacity uloženou kapacitu nemění. Zaniklá domovská
    ves kapacitu nedostane – zboží to není. Výsledek se zlatem (neprodaným i koupeným) nese `origin`
    jako výsledek s mincemi (`departVisitors`). Testy `market-gold-trips.test.ts`.
  - **Pryč v pevné dny** (Rozhodnutí 2 – termín trhu je pevný): `expeditionLaborNeed` /
    `workExpeditions` berou nosiče výpravy na trh jen ve dnech `startedDay` … `returnDay` − 1,
    mimo ně nic, i když vsi chyběli dospělí; výprava nemá podíl po stezce. Voli pro koupené vozy
    jsou pryč jako voli vozů výpravy (`oxenAway` přičte `market.oxen`, takže je `oxenHome` nevidí).
    `marketTripsDay` (krok dne hned za `returnHome`) od `returnDay` vrátí vozy se spřežením i voly
    pro koupené vozy (výpravě zmizí `carts` a `market.oxen`, i bez výsledku trhu).
    `finishExpeditions` výpravu na trh nechá a jezdec vojvody ji nedoprovází (`lordRides` – jen
    výprava po stezce).
  - **Návrat:** událost schránky `market-result` → `applyMarketResult`: koupené a neprodané zboží
    do vsi (`addGood`, koně po kusech `addHorses`, vozy po kusech se stářím `addMarketCarts` – neprodaný
    vůz se vrátí stejně starý; neprodaní vlastní lidé `restorePeople`, koupení `settlePeople` ze
    směru výpravy, kronika `newcomer` za `market-returned`) – i bez záznamu
    výpravy, nic nezmizí (lidé se pak usadí bez směru a kroniky) –, koupené obilí do `MarketTrip.seedKg` jde do rezervy osiva
    (`reservedSeedKg` – ves ho nesní, village-fields.md – Osivo – nákup na trhu), výprava
    s klíčem výsledku se smaže, zpráva na pivo s cenami a hladinou trhu (`VillageNews.prices`,
    `level` – chybí = 1) do `news` (`rememberNews`, jen se
    záznamem výpravy), zakázky vsi (`rememberOrders`, jen se záznamem výpravy – Zakázky níž)
    a kronika `market-returned` s hostitelem `villageId` a `by` výpravy (`returned` – hostitel
    zanikl; bez záznamu výpravy s prázdným jménem vsi, bez `villageId` a `by`). Mince v kronice jsou
    jako v `market-held`: zaplacené (`coinsPaid`) v `sold.coins`, přijaté (`coinsGot`)
    v `bought.coins`, vrácené mezi neprodaným zbožím (`unsold`) nejsou (`withoutCoins`) – zásoba vsi
    dostane celé `unsold` i s nimi. Výsledek přijde nejdřív v `returnDay`.
  - **Domů** (trade.md – Jak je postavené, Návrat výpravy – tlačítko Domů; Martin 6. 12. 2026: „U
    výpravy tvé vsi bude navíc tlačítko Domů.“ – „Ano“; `trade/market-turn.ts`, use-case
    `application/turn-trip-home.ts`; Martin 7. 12. 2026: „Ano, mají“ – i kovář, partner a zásilka
    dávek). `turnHomeRefusal(e, day)` – výprava na trh i kovář a partner, neotočená (`TURN_HOMEWARD`),
    otočení ráno `day + 1` před `arriveDay` (`TURN_AT_MARKET`); zásilka jen s `purpose` `'levy'`,
    `arriveDay` a `shipmentId`, před `arriveDay` (`TURN_AT_TARGET`) – ostatní zásilky a výprava
    k dřívějšímu sousedovi `TURN_NOT_TRIP`. `turnExpeditionHome` rozhodne podle druhu: zásilka
    `turnShipmentHome` (vassalage.md – Zásilky, Domů), jinak `turnMarketTripHome(state,
day, id)` (kopie): `MarketTrip.turnedDay` = `day + 1`, `returnDay` = `turnedReturnDay` (po zemi
    den otočení + dny cesty zpět z nohy tam `TradeExpedition.thereLeg` – uloží ji `departPlanned`
    i `dispatchShipment` – stejnou cestou pozpátku se sněhem podle dne vstupu cesty zpět na mapu,
    `turnedBackMilliDays` – world.md, Registr cest; bez `thereLeg` – výprava uložená dřív – dny cesty
    ven; člunem ⌈dny ven × `backDays` ÷ `travelDays`⌉, beze sněhu), `days` a `cost` do
    návratu a do odchozí schránky `market-turn` { `key`, `returnDay` } na hostitele (den otočení,
    `ref` `<klíč>:turn`). Vozy, čluny a voli doma v nový `returnDay` (`marketTripsDay`), nosiči jen do
    něj (`expeditionLaborNeed`); kovář (`by` `'smith'`) – `away` `'craft'` se starým `returnDay`
    (první v pořadí lidí) je pryč do nového. Pošta (`turnTrip` ve `village-mail.ts`): noha tam v registru končí
    ráno dne otočení, zpět stejnou cestou se sněhem (`TravelRepository.turn` – world.md, Registr
    cest); nepoužitý
    příjezd ze schránky hostitele (den po jeho `lastDay`) → domů `marketResult(příjezd, { turned })`
    na `returnDay` (`returnedMail`, týž `ref` jako výsledek trhu); kovář (`service`) a partner (`kin`,
    `groom` – skupina `men`) ještě zprávu `trip-turned` do schránky hostitele (`turnedErrand`, `ref`
    `<klíč>:turned`, den otočení, nejdřív den po jeho `lastDay`) → kronika `trip-turned` { `by`,
    `groom`, `villageName`, `villageId` } („Kovář ze vsi … se na cestě vrátil domů – koně neokuje.“,
    upozornění „Kovář / Ženich / Nevěsta z … nepřijde“); dotaz na kováře vyprší jako dosud. Pak
    `inbox.withdraw` příjezd smaže (pád mezi tím příště zapíše týž `ref` a smaže). Příjezd ještě v odchozí schránce je před
    `market-turn` – hostiteli ho zapíše dřív. `applyMarketResult` s `turned`: vše zpět jako
    nepoužitý příjezd (partner zpět s původním id – `restorePeople`), kronika `market-returned.turned`
    („Výprava na cestě do vsi … se na rozkaz vrátila se vším, co nesla.“, kovář „… – koně neokoval.“,
    partner „Výprava na svatbu … – svatba nebude.“), zakázky (`rememberOrders`) ani rotace cílů správce beze změny.
    Mýto zaplacené při odjezdu zůstane zaplacené. Scéna: `SceneExpedition.home` (`ready` / `turned`),
    otočená nese zpátky `give`, okna `homeWindows` do nového `returnDay` jsou zrcadlem cesty ven;
    člun otočené výpravy od rána dne otočení pluje proti proudu k molu (`SceneBoat.job.home` –
    scene-village.md, Molo a čluny).
    Testy `trade/__tests__/market-turn.test.ts`, `application/__tests__/turn-trip-home.test.ts`.
  - **Mor** (plán nákaz 2026-12-04 – Úloha 9; village-contagion.md – Nositelé moru): výprava z vsi
    s morem, která dojde do `PLAGUE.carryDays` od odchodu, má příjezd s `plague` a nakazí hostitele
    (`arrivalBringsPlague` z `joinMarket`); výprava na trhu vsi s morem se nakazí
    (`MarketVisitor.plagueUntil` – `plagueExposureDay`) a výsledek, který dojde dřív, má `plague` –
    `applyMarketResult` nakazí domácnosti nosičů (`returningPorters`), vrácených a koupených, u kováře
    domácnost kovárny (`tripBringsPlagueHome`). Zavřená domovská ves lidi nechá za vsí a mor nechytí.
- **Pošta mezi vsemi** (markets.md – Rozhodnutí plánu 2, bod 6; `application/village-mail.ts`,
  odchozí schránka obecně: village-core.md – Schránka vsi). Příjezd i výsledek jdou odchozí
  schránkou (`outbox`) a `deliverVillageMail` je zapíše do schránek cílových vsí – po odeslání
  výpravy a po dopočtu za odchody správce (`advancePlayer`, `dynastyForVillage`,
  `advanceDynasty`). Worker doručí i ves, kterou už dopočítal web a kterou proto nedopočítává
  (`stamp.lastDay ≥ cíl` – worker.md, Pošta mezi vsemi), takže pád webu mezi uložením vsi
  a doručením dožene příští kolo. Každá zpráva výpravy má pevný `ref` (`…:in`, `…:out`) – domů
  přijde nejvýš jeden výsledek, i když ho zapíše hostitel i domovská ves.
  - **Posel** (groups.md – bod 27; plán 2026-12-06-groups – Úloha B15): dotaz na kováře, dotaz na
    partnera a ohlášení hotové zakázky (`isQuery`) pošta nezapíše hned – nese je posel ve výpravě
    vsi (`sendMessenger`, `VillageMailDeps.messengers`) a do schránky cíle přijdou, až dojde; nemá-li
    ves koho poslat, zpráva nejde; ves bez místa na mapě světa jako dřív po dnech cesty. Podrobnosti
    journey.md – Posel.
  - **Zprávy** (news.md – Pravidla 1–2; plán zpráv 2026-12-08 – Úloha 5): příjezd, výsledek trhu,
    dotazy a ohlášení nesou zprávy vsi ze dne odchodu (`VillageMail.tidings`) – pošta je příjemci
    doručí událostí `tidings` (`<ref>:tidings`) se stopami přepadení na cestě, posel je nese s sebou.
    Podrobnosti [news.md](news.md) – Pošta, Posel.
  - **Nohy do registru cest** (`travel-leg` – plán 2026-12-05-travel-tempo, Úloha 5;
    world.md – Registr cest): výprava po zemi (ne člunem) dá při odjezdu do odchozí schránky zprávu
    na hostitele s `day` = den odjezdu, `ref` `<klíč výpravy>:travel` a dvěma plány nohou
    (`marketLegPlans`): tam od `departDay × 1000`, zpět tak, aby skončila na začátku `returnDay`
    (`returnDay × 1000 − travelLegMilliDays(back)`); `expeditionId` = id výpravy. Posádka tam –
    nosiči (kovář, který jde sám, jeden), lidé ze zboží a partner, dopravní i prodané vozy, dobytek
    ze zboží s voly pro koupené vozy, koně ze zboží; zpět nosiči se seznamem `wants` (Návrh Clauda
    9 – výsledek trhu při odjezdu známý není). Pošta zprávu zapíše do registru a do schránky
    hostitele ji nedá (do počtu zapsaných zpráv se nepočítá); schránka by ji přeskočila
    (`applyEvent`). V testech jádra `asEvents` nohy vynechá, `withoutLegs` je odfiltruje
    (`market-fixtures.ts`).
  - **Zpráva o moru** (news.md – Mor; village-contagion.md – Zpráva o moru): nese ji, kdo jde
    ze vsi do vsi – zprávy nositelů (`carriedFacts` – `resolveTidings` doplní mor odesílatele
    a vzdálenost pro příjemce). Pošta do 3 map skončila (plán zpráv – Úloha 6); zpráva bez cíle
    z doby před převodem se zahodí.
  - **Zaniklé vsi a zprávy plánu 3** (markets.md – Rozhodnutí plánu 3, bod 13; krok 1
    `deliverVillageMail`): ves je zaniklá, když chybí, spí (`asleep` v otisku – vymřela, opuštěná)
    nebo má sídlo v archivu (Začít znovu – `archivedOf`; jako zaniklý hostitel výpravy po termínu,
    návrh Clauda – archivovanou ves nikdo nedopočítá). Zjistí to `goneTargets` jen pro zprávy, na
    kterých záleží (dotazy a výsledky s lidmi nebo mincemi – `mustReturn`), jedním dotazem
    `archivedOf`.
    - Dotaz a ohlášení bez nákladu (`kin-ask`, `smith-ask`, `order-ready` – `isQuery`) do zaniklé
      vsi se zahodí a zmizí z `outbox` – nikdo nikam nejde (hledající se zeptá znovu, ves s koňmi
      jiné vsi s kovářem, zakázka u hostitele vyprší).
    - Výsledek s lidmi (`people`, `newcomers`) pro zaniklou domovskou ves: lidé jdou zprávou
      `stranded-people` (`strandedMail` – `ref` `<ref výsledku>:back`, den výsledku; `own` =
      skupiny, které prodal sám hostitel – `MarketPerson.fromHost` z `settleTrades`, `people` =
      ostatní – vlastní lidé výpravy a koupení od jiné výpravy; `from` = `MarketResult.origin`)
      rovnou do schránky vsi, jejíž `outbox` se doručuje (hostitel); zboží výsledku se zahodí jako
      v plánu 2. Spí-li i hostitel (`sleeps`), zahodí se celý – obě vsi jsou pryč; hostitele
      v archivu krok nezkoumá (`sleeps` ho nepozná): zpráva padne do jeho schránky, kterou nikdo
      nepoužije – ztráta je táž. Výsledek, který domovská ves už použila (výprava není v jejím
      stavu – `awaitedTrip`; opakované doručení po pádu mezi zápisem a smazáním z `outbox`), se
      zahodí – lidé by se zdvojili. Výsledek bez lidí a mincí beze změny (zmizelé vsi se zahodí,
      spící zapíše).
    - **Mince** (Rozhodnutí plánu 4, bod 9): výsledek s `unsold.coins` > 0 (`carriesMoney`) jde pro
      zaniklou domovskou ves zpět hostiteli stejně jako lidé a s nimi v jedné zprávě –
      `stranded-people` s `coins` (celé mince, měšec výpravy při odjezdu; chybí = žádné), i bez lidí
      (`from` = `origin` výsledku – nese ho i výsledek jen s mincemi). Hostitel je dostane do zásoby
      (`receiveStranded` → `addGood`) se zápisem kroniky (`newcomer.coins`, bez lidí `stranded-coins`).
      Zboží výsledku, i koupená zbroj, se zahodí. Použitý výsledek, zaniklý hostitel, domov zaniklý
      s výsledkem ve schránce a souběh řeší totéž pravidlo jako u lidí – mince nevzniknou ani se
      neztratí, kromě jediné přijaté ztráty (oba konce mrtvé).
    - **Zlato** (plán 6, bod 9; návrh Clauda: koupené zlato by se jinak ze světa ztratilo – peníze
      nemizí): výsledek se zlatem jde stejnou cestou jako mince – `stranded-people.gold` =
      `unsold.gold + bought.gold` (`goldOf`, gramy na setiny – i zlomek pod minci; i výsledek jen
      s koupeným zlatem, `strandedResults` ho vrátí v paměti i v SQL). `receiveStranded` ho přičte
      (`addGood`) a zapíše (`newcomer.gold`, bez lidí `stranded-coins` s `coins` 0 a `gold` –
      „Ze zaniklé vsi Lhota se vrátilo 40 g zlata.“, bez „0 mincí“; cizímu správci „Ze sousední vsi“).
      Ostatní koupené zboží se zahazuje jako dosud.
    - **Domov zanikl, když už výsledek ležel v jeho schránce** (hostitel doručuje hned po dávce, takže
      výsledek je ve schránce domova většinou dávno před svým dnem): úloha světa
      `returnStrandedPeople` (worker, `runWorldTasks` 1× za minutu; návrh Clauda: nikdo nesmí
      zmizet) vezme výsledky s lidmi, mincemi nebo zlatem ve schránkách zaniklých vsí (`inbox.strandedResults`
      – ves spí nebo má sídlo v archivu) a nepoužité (výprava je ještě ve stavu vsi – `awaitedTrip`,
      hostitel je její cíl) pošle hostiteli jako `stranded-people` – tentýž `strandedMail` i `ref`
      jako krok 1, takže se zpráva nezdvojí ani při souběhu webu a workeru. Zanikl-li i hostitel
      (spí, chybí, sídlo v archivu), lidé a mince se ztratí – **jediná přijatá ztráta**, oba konce
      jsou mrtvé. Vyřízené výsledky (vrácené, použité před zánikem, ztracené) úloha smaže ze schránky
      zaniklé vsi (`inbox.dropStranded`, až po zápisu zpráv – pád mezi tím znamená příště týž
      `ref`), takže je příště nečte znovu; zaniklou ves načte jednou na všechny její výsledky. Nepoužitý výsledek pozná podle stavu vsi, ne podle dne:
      vymřelá ves posune `lastDay` přes den vymření až na konec dávky, dny po vymření ale
      nesimuluje.
    - **Zboží výsledku pro zaniklý domov se zahodí** (návrh Clauda, Opravné kolo 1 úlohy 10): jako
      v plánu 2 a v kroku 1 – zboží s vsí zanikne (zásoby vymřelé vsi také zůstanou ležet), lidé
      a mince ne.
      Vrátit ho hostiteli by mu dalo zaplacené zboží podruhé (platbu ze zápočtu už má).
    - `stranded-people` ve schránce hostitele, který zanikne dřív, než ji použije: domov je už pryč
      (zpráva vzniká jen po zániku domova) – oba konce mrtvé, táž přijatá ztráta.
    - Příjezd (`market-arrive`) jako v plánu 2 – do zmizelé vsi se vrátí jako `returned`, do spící
      nebo archivované se zapíše a vrátí ho výprava po termínu. Lidé na cestě (rodina na prodej,
      nevěsta či ženich výpravy `kin`) se tak po zániku cílové vsi vrátí domů s původními id
      (`applyMarketResult` → `restorePeople`).
    - Den `stranded-people` u hostitele závisí na tom, kdy se jeho odchozí schránka doručí (po
      dávce dopočtu – nejbližší nespočtený den) – mezivesnická výjimka jako všechna pošta
      (worker.md – Výjimky a omezení).
  - **Výprava po termínu** (`lastDay ≥ returnDay`, výsledek nepřišel – `hasVillageMail`): domovská
    ves načte hostitele. Výsledek v jeho odchozí schránce zapíše sama (hostitel ho pak zapíše
    znovu – zahodí se). Jinak, je-li hostitel pryč (`sleeps` – vymřel, opuštěn, ves chybí;
    `placeOf` null – sídlo v archivu): nepoužitý příjezd (ve schránce hostitele od `arriveDay − 1` –
    `inbox.pending` do `TOTAL_GAME_DAYS`; ne od jeho `lastDay`, spící ves se dopočtem přes den příjezdu
    posune dál; napřed se hledá návštěvník) se vrátí jako `marketResult(příjezd, { returned: true })`
    se vším, co výprava vezla; výprava, která už na trhu stojí (`market.visitors`), s tím, co drží
    (`unsold`, `bought`, koně). Výsledek jde do vlastní schránky s `ref` `marketResultRef` na den
    `lastDay + 1`. Archivované vsi nikdo nedopočítává – snímek, ze kterého se výsledek vezme, je konečný.
    **Živý hostitel** (Opravné kolo 1 úlohy 11 plánu 4, návrh Clauda): výprava na jeho trhu čeká; příjezd
    ve schránce hostitele na den, který hostitel už spočítal (`inbox.pending` od `arriveDay − 1` jen do
    jeho `lastDay`), bez návštěvníka na trhu a bez výsledku v jeho `outbox` je **přeskočený příjezd** –
    ves na cestě dny cesty nesimuluje (`simulate.ts`, `isVillageDormant`) – a výprava se vrátí se vším
    (`returned`) jako od zaniklého hostitele; dřív by čekala navždy (`hasVillageMail` navždy true,
    `seedOnTheWay` by zablokovalo další osivo a `wholeVillageBlock` odchod celé vsi). Příjezd na
    pozdější den (hostitel pozadu) znamená čekat – lidé jsou doma v plánovaný den, zboží přijde se
    zprávou v nejbližší nespočtený den. Použitý příjezd se nevrátí: jeho výsledek leží v `outbox`
    hostitele (má přednost) nebo už ve schránce domova – návrat má týž `ref` (`marketResultRef`), druhý
    zápis se zahodí (test „hostitel pomalejší než domov“). Spící domovská ves výpravy po termínu nemá
    (`overdueTrips`, tedy ani `hasVillageMail` – na hostitele se nedívá a kvůli nim se nenačítá): nic by
    nepoužila a z příjezdu, který zaniklý hostitel dávno použil, by se jí výprava složila znovu –
    výsledek od živého hostitele vrátí krok 1. Příjezd v odchozí schránce vsi se za nepoužitý
    bere jen u hostitele, jehož ves chybí (návrh Clauda, upřesnění zadání): u existujícího ho
    doručení právě zapsalo do jeho schránky a zpráva, kterou minule nešlo smazat, nedokazuje, že ji
    hostitel nepoužil – vrácení se vším by zdvojilo zboží (test „příjezd, který minule nešlo
    smazat“).
  - **Úklid vyřízené pošty** (Rozhodnutí plánu 4, bod 10; dluh plánu 3 – 2 řádky na výpravu):
    `pruneSettledMail(deps, villageId, afterDay)` smaže ze schránky vsi použité příjezdy a výsledky
    výprav (`market-arrive`, `market-result`), které odesílatel už nemůže poslat znovu. Volá ho jen
    `nearbyRefresh.post` po zápisu snímku okolí (1× za `NEARBY_REFRESH_DAYS`, ve stejném `try` za
    `pruneUsed` – chyba jde jen do logu) s `afterDay` = den, do kterého je ves dopočtená: řádky do něj
    použila (kromě dnů, kdy byla na cestě – podmínka 3 níž). Spící ves snímek nedostane, její schránka se proto neuklízí – výsledky s lidmi a mincemi
    z ní čte `returnStrandedPeople`.
    - **Odesílatel:** `deliverVillageMail` doplní příjezdu a výsledku při zápisu do schránky `from` – ves,
      která zprávu vydala: v kroku 1 ves, jejíž `outbox` se doručuje (`withSender`), u výsledku
      z `outbox` hostitele, který v kroku 3 zapíše domov, hostitel (zapíše ho i on, dokud ho nesmaže),
      u vrácené výpravy domovská ves, která si ji vrací (`returnedMail`). Starší řádky: příjezd má
      odesílatele v `ref` (`market:<domov>:…`), výsledek ho nezná a zůstane.
    - **Bezpečný řádek** má aspoň `MAIL_KEEP_DAYS` = 365 dní (technická mez, ne pravidlo – rok jako
      úklid snímků okolí) a jeho odesílatel (1) je známý, existuje a nespí (`stampsOfVillages`), (2) je
      dopočtený aspoň `MAIL_KEEP_DAYS` za den řádku – jeho odchozí schránka se od té doby doručila
      a vyčistila – a (3) výpravu už neřeší: její klíč není v `openTrips` jeho souhrnu
      (`VillageDigest.openTrips` = `openTripKeys` – výpravy bez výsledku v `trade.expeditions`
      a výpravy, jejichž zpráva leží v `outbox`; čte se `digestsOf`, stav se nenačítá; ves bez souhrnu
      nebo se souhrnem uloženým dřív – neví se, řádek zůstane). Podmínka 3 je návrh Clauda nad rámec
      plánu: samotný den nestačí – ves po pádu mezi zápisem a smazáním z `outbox` může rok přeskočit
      v jednom dopočtu (dlouhá nepřítomnost) a zprávu poslat znovu až po něm, a výprava, která ještě
      nedostala výsledek (pobyt přes rok, hostitel pomalejší než domov, příjezd do vsi na cestě,
      který nikdo nepoužil), smí ještě potřebovat nepoužitý příjezd (výprava po termínu). Řádek příjezdu
      tak zmizí, až když je výprava vyřízená, a krok 3 ji po něm nehledá.
    - **Kolik:** nejvýš `MAIL_PRUNE_ROWS` = 500 nejstarších bezpečných řádků na jedno volání (technická
      mez, ne pravidlo); mez se bere až po filtru, takže nevyřiditelné řádky na začátku úklid nezastaví.
    - **Vědomý zbytek:** řádky od zaniklého odesílatele (vymřel, opuštěný, ves chybí) zůstanou – nejvýš
      jeden svazek na zaniklou ves (poslední rok její pošty), stejně starší výsledky bez `from`
      a schránka zaniklé vsi; řádky nečinného hráče (worker jeho vsi neposouvá) počkají, než se dopočtou.
      `stranded-people` (`ref` `…:back`) se nemaže nikdy – je to jediná ochrana proti druhému vrácení.
    - **Souběh:** mažou se jen řádky dnů, které uložený stav vsi už použil – dopočet se starším stavem,
      který je mezitím četl, narazí při uložení na verzi; dva úklidy smažou řádek jednou; verze vsi se
      nemění.
  - **Pomocníci zásilek** (`application/shipments.ts`, exportované beze změny chování pro poštu
    a výpravu na trh): `sleeps`, `placeOf` (`ShipmentPlace` – políčko, držitel, odříznutí),
    `stepToward`, `crossesIsolation`.
  - **Testy:** `application/__tests__/village-mail.test.ts` (kolo tam a zpět, hostitel pozadu,
    vymřelý a archivovaný hostitel, zmizelá ves, chyba a souběh, web po dopočtu; plán 3 – dotazy
    do spící, zmizelé a archivované vsi, rodina zpět domů po zániku hostitele, `stranded-people`
    po zániku kupce, použitý výsledek se nevrací; oběh mincí – součet světa `coinsOfWorld` po každém
    kole, mince zpět hostiteli, zánik obou vsí, souběh; úloha světa `returnStrandedPeople` – domov
    vymřel nebo je v archivu s výsledkem ve schránce, zaniklý i hostitel, použitý výsledek, živá
    ves; nevěsta zpět po archivu vsi ženicha; úklid vyřízené pošty – bezpečné řádky, mez až po filtru,
    pád mezi zápisem a vyčištěním, rok přeskočený v jednom dopočtu, výprava po termínu po úklidu
    příjezdu, souhrn bez `openTrips`, souběh; přeskočený příjezd živého hostitele na cestě, výprava pro
    osivo do vsi na cestě; napojení v `nearby.test.ts`, kde je i ves na cestě mimo okolí) a `advance-world.test.ts` – Pošta mezi vsemi
    ve workeru (ves dopočtená webem, zámek, kola workeru = ruční postup) a Pošta plánu 3 a svět
    (nevěsta přes kola obou hráčů, lidí je po každém kole stejně – `peopleOfWorld`,
    `bornMinusDied`); dva hráči na sousedních mapách v `__tests__/market-world.ts` (`marketWorld`
    s jinou domovskou či hostitelskou vsí, `kinWorld` – syn a dcera z přípravků sňatků,
    `neighbours` – okolí obou vsí, `askBride` – dotaz do schránky M, `thirdVillage` – třetí ves na
    východ od M, `coinsOfWorld` – mince světa: zásoby vsí, náklad každé výpravy tam, kam došel
    nejdál, osadníci ve schránkách odchodů správce a kupci na trzích vsí mimo archiv (ze vsi, která
    zanikla, kupec odjede – `endVillage`); `trade.expeditions[].give` ne – je to jen záznam výpravy;
    `goldOfWorld` – zlato světa týmž výpočtem `metalOfWorld`, u výprav a kupců i koupené zlato,
    test světa `market-gold-years.test.ts`). Mince a zbroj při odchodu celé vsi,
    části lidí a syna: `leave-village.test.ts`. `receiveStranded` v jádru:
    `trade/__tests__/market-people.test.ts` (i sonda kontroly – cizí skupina se shodou emigranta
    a kolizním id); `fromHost`: `market-people-budget.test.ts`; `origin` výsledku:
    `market-two-villages.test.ts`; `openTripKeys`: `digest.test.ts`; adaptér `strandedResults` /
    `dropStranded` a `settledMail` / `dropSettledMail`: `inbox-repository.db.test.ts`.
- **Jen společné suroviny** (trade.md – Jen společné suroviny; Martin 19. 10. 2026: „Nech jen
  společné suroviny, nezaváděj nové.“): obchod zná jen zboží, které má i ves (`TradeGood`,
  `TRADE_GOODS`). Zboží zvenku (sůl, železo, med, kožešiny – dřívější soubor zboží) ve hře není.
  Starší vsi převede `withoutForeignGoods` (`trade.ts`; v `updateVillage` i na začátku
  `advanceVillage`, bez příznaku, idempotentně): zahodí `goods` a podíl medu v jídle a výpravu na
  cestě pro zboží zvenku zruší – nosiči přinesou zpět, co nesli (`get` = `give`); z kroniky výprav
  zboží zvenku zmizí. Hřivny místo nástrojů ve výpravách k sousedovi po stezce (bez `kind`)
  a v kronice převede `withIronBarsTrade` – výprava na trh a zásilka nesou skutečné nástroje
  (plán 3) a zůstanou.

- **Kůže, kožešiny, med a vosk** (hides-honey.md – Obchod): `TradeGood` += `honey` / `hides` /
  `furs` / `wax` (`TRADE_GOODS` za kamenem), hodnoty v `TRADE_GOOD_VALUES`. Zásoba ve vsi
  `villageGoodStock` (`trade.ts`): `floor` z `hides` + `smallHides × smallHideRatio()`
  (`HIDES.smallHideM2 / hideM2`), ze `sheepFurs + wildFurs`, z `honeyKg` a `waxKg`; `addGood`
  ubírá napřed velké kůže a kožešiny z lovu, přidané kůže jdou do `hides`, kožešiny do `wildFurs`
  (`ensureWares`). Názvy a ikony: `TRADE_GOOD_NAMES` (`trade-names.ts`); kronika je bere
  z `goodsText`.

- **Víno** (wine.md – Obchod; plán vína – Rozhodnutí plánu, bod 8; Martin 3. 12. 2026: „Obojí. S křesťanstvím je nezbytné alespoň malé množství vína kvůli přijímání“): `TradeGood` += `'wine'` (`TRADE_GOODS` za medem, ne `PIECE_GOODS` – litry jsou dělitelné), cena `TRADE_GOOD_VALUES.wine` (0,5 kg obilí za litr, nosí se po kg jako obilí – výprava i člun). Zásoba ve vsi = `wineL` (`villageGoodStock` čte `floor`, `addGood` přičítá a odečítá; ves bez vína klíč `wineL` nezíská). Postoj trhu (`market-stance.ts`): nabízí víno nad roční potřebu (`wineYearNeedL` v `trade/wine-need.ts` – příděly dnešních dospělých a starších podle skupin `WINE.ration` × 365,25 + `communionNeedL` = `WINE.communionLPerYear` na kostel s knězem), shání jen chybějící víno na rok přijímání v kostele s knězem; ves bez vína a bez kostela nic z toho nemá. Cizí kupec víno **vozí** (`MERCHANTS.goods.wine` 180 l – celá mince za výchozí cenu) i **shání** (`MERCHANTS.wants.wine` 300 l) – první zboží, které obojí. Sám sobě ani jinému kupci ho neprodá (`MarketParty.merchant` – `tradeCircles`, `coinClearing`); v ceně dne (`priceTotals`) jeho víno nabízí jen tehdy, když ho někdo jiný shání, a jeho poptávka se počítá jen proti nabídce hostitele a výprav – průjezd kupce ves bez vína a kostela cenu vína nezapíše. **Víno na přijímání za celou minci** (Martin 4. 12. 2026: „První. Ale zároveň cena musí být daná tržně“): nákup pod jednu minci se ruší (`basketOf`, `settle`), takže ves s kostelem bez vína shání tolik litrů, kolik dají celé mince za cenu vína na trhu (`communionPurchaseL` – za výchozí cenu 180 l), a co zápočty nesehnaly, koupí za své mince v mincovní fázi (`coinPhase` – `hostWants` přes `hostCoinWants`, `HOST_COIN_GOODS` = víno a vosk na svíčky kostela – jediné nákupy hostitele za mince mimo objednanou zbroj; fázi spustí, má-li zboží na trhu jiná strana a ves aspoň minci). Výpočet celých mincí `wholeCoinsPurchase` (`wine-need.ts`) sdílí vosk na svíčky (Trh – co ves nabízí a shání). Podrobně `docs/code/village-wine.md` – Trh a cizí kupci.

- **Seno na trhu** (markets.md – Rozhodnutí plánu mostů, bod 6, Seno je zboží trhu; Martin 5. 12. 2026:
  „pokud karavana zůstává stát v nějakém sídle, tak si chce nakoupit seno pro zvířata“; podrobnosti
  návrh Clauda): `TradeGood` += `'hay'` (`TRADE_GOODS` za sýrem – jídlo, seno, dobytek; v kg, ne
  `PIECE_GOODS`), cena `TRADE_GOOD_VALUES.hay` 0,25 kg obilí za kg (hodnota sena mezi vsemi jako
  splátky půjčky `VASSALAGE.loan.hayValueKg`; 360 kg za minci), nosí se kg za kg. Zásoba ve vsi =
  `hay.kg` (`villageGoodStock` čte `floor`, `addGood` přičítá do stohu – ves bez sena dostane
  `{ kg, mowing: null }` – a ubírá). Hostitel nabízí `haySpareKg` (Trh – co ves nabízí a shání),
  nikdy neshání. Kupec karavany shání `caravanHayWants(dny)` = `CARAVANS.animals` ×
  `CARAVANS.hayKgPerAnimalDay` (6 kg jako kůň doma – `HORSES.hayKg.horse`) – den příjezdu
  v `addMerchant` (i v kronice `merchants-arrived.buys`), každý další den pobytu `extendMerchants`;
  na cestě se zvířata pasou, jídlo na cestu (`caravanFoodPlan`) je jen pro lidi. Kupec z jízdního řádu seno
  neshání. Výpravy jiných vsí ho koupí, mají-li ho na seznamu (panel Trh – seznam ze `TRADE_GOODS`);
  hráč ho smí vézt i na cizí trh, roční výprava správce ho nenakládá
  (`stewardMarketStep` vyřadí seno z nabídky – na cizím trhu ho shánějí jen kupci karavan). **Mincovní fáze:** seno na den (48 kg ≈
  0,13 mince) je samo pod minci (`settle` – nákup pod minci se ruší), kupec ho tedy koupí jen v košíku
  s jiným nákupem od téže strany (den příjezdu obilí na cestu, med, víno…); nekoupené mu zůstane na
  seznamu. Testy `trade/__tests__/market-caravans.test.ts` (seno je zboží trhu).

- **Mince a zbroj** (markets.md – Rozhodnutí plánu 4, body 1 a 7): `TradeGood` += `ArmsGood`
  (`swords`, `mailShirts`, `helmets`; `ARMS_GOODS`) a `coins` (`COIN_GOOD`), obojí
  v `TRADE_GOODS` a `PIECE_GOODS` za voskem před lidmi – celé kusy. Stav vsi: `VillageState.coins`
  a `arms` (chybí = nic). `villageGoodStock` je čte po celých kusech, `addGood` je nikdy nedá pod 0
  a nulu ze stavu smaže (i prázdné `arms`). Hodnoty v `TRADE_GOOD_VALUES`: mince
  `MARKET.grainKgPerCoin` a `carryKg` 0 (nosiče nepřidají), meč 1 800, kroužková košile 7 200,
  helma 3 600 kg obilí (20, 80 a 40 mincí; nosnost 1,5, 12 a 1,5 kg). `withoutCoins` vrátí zboží bez mincí – v zápočtu
  nejsou, platí se jimi v mincovní fázi (Trh – ceny a zápočet, Trh ve vsi výš); `MarketPanel` je do
  „Dostaneš“ nenabízí a kontrola výpravy je tam odmítne (Výprava na trh výš – Mince). Mince a zbroj
  bere odchod celé vsi jako ostatní zásoby (`CARRIED_STOCKS` v `belongings.ts`). Zbroj je zatím jen
  zboží, účinek v boji bude až vlastní mechanikou (war.md – Výzbroj).
  **Luky a svazky šípů** (archery.md – Pravidla 6.22 a 6.23; plán luku – Úloha 11): `ArcheryGood`
  (`bows`, `arrowBundles`, `ARCHERY_GOODS`) je v `TradeGood`, `PIECE_GOODS` a `ORDER_GOODS` (řemeslo
  `bowyer` v `ORDER_CRAFT`). Zásoba ve vsi je `arms.bows` a `arms.arrows`; svazek je 24 šípů
  (`ARROWS_PER_BUNDLE`, `armsStockOf`, `addGood` ubírá a přičítá po 24). Ceny `TRADE_GOOD_VALUES`: luk
  135 kg obilí (1,5 mince) a 1 kg, svazek 120 kg (1⅓ mince) a 1,5 kg (Doplňky plánu luku, bod 1 a 2).
  Kupci vezou `MERCHANTS.goods.bows` 4 a `arrowBundles` 8 jako zbroj (jen prodávají, neshánějí;
  neprodané s odjezdem zanikají) a objednávka u kupců (`ARMS_ORDER_GOODS` = zbroj + luky a svazky,
  `setArmsOrder`, `armsBuyer`, `reduceArmsOrder`) je bere stejně. Ves s pracujícím lukařem nabízí
  luky a svazky nad `bowyerNeeds` (`craftOffer`) a lukař dělá na živé zakázky (`bowyerTargets` je
  přičítá – luky a svazky × 24 šípů); ves bez lukaře je shání výpravou (`bowyerTrip`, Vesničané
  na trhu). Zbroj v panelu vsi (`WaresView.arms`) je ukáže jako ostatní. Se šperkařem platí mince za
  zboží víc a objednanou zbroj ves doplatí zlatem (Zlato – Šperkař v mincovní fázi níž).

- **Zlato** (plán 6, issue #13; rešerše `research/2026-11-26-gold.md`; čísla v `rules/rules-gold.ts`
  – `GOLD`, `PANNING`, `JEWELLER`, `MINT`): `TradeGood` += `gold` (`GOLD_GOOD`) v `TRADE_GOODS`
  za kamenem a v `PIECE_GOODS` – hráč a správce ho na výpravu dávají v celých gramech
  (`goodsShapeOk`, `fitToCrew`), za mince se ale mění po celých mincích (níž). **Mince = 2,4 g zlata
  = 90 kg obilí** (gold.md – Mince 2,4 g zlata za 90 kg obilí; `GOLD.coinGrams` = 2,4,
  `MARKET.grainKgPerCoin` = 90, gram = 37,5 kg obilí). Stav: `VillageState.gold` (gramy na setiny –
  zlomky z rýžování a zbytky pod minci), `jewelleryG` (kapacita výhody šperkaře, ne zboží)
  a `goldPanned` (vyrýžováno z náplavů), chybí = nic. Gramy zaokrouhluje na setiny jediná funkce
  `roundGold` (`market-prices.ts`) – `addGood`, `villageGoodStock`, rýžování, obchody, `goldOf` pošty;
  šum plovoucí čárky se nehromadí. `goldCoins(g)` = celé mince, které zlato stojí, `coinsGold(k)` =
  gramy za k mincí. `villageGoodStock` čte `gold` i se zlomkem, `addGood` přičte i zlomek a zbytek pod
  `EPSILON` (i záporný šum) pole smaže. Cena gramu je pevná, `goldCoinPrice()` (1 ÷ `GOLD.coinGrams`);
  `coinPriceOf(…, 'gold')` ji vrací bez ohledu na trh a hladinu, `nextPrices` zlato přeskočí jako
  mince. `TRADE_GOOD_VALUES.gold` má `carryKg` 0 (nosiče nepřidá). `withoutMoney` (bez mincí i zlata)
  platí v ceně dne a zápočtu (`priceTotals`, `clearMarket`); mincovní fáze a `coinPhaseStock` dál
  `withoutCoins` – zlato v nich je. `WaresView.goldG` (setiny – `roundGold`, jen kladné; rozhraní ukáže desetiny – `formatGrams` – a zlato až od 0,05 g, Mince, kupci a zbroj v rozhraní ve `web-ui.md`). Odchod celé vsi nese
  `gold` a `jewelleryG` (`CARRIED_STOCKS`), odchod syna ne.
  - **Zlato za mince v mincovní fázi** (gold.md – Pravidla 2; Rozhodnutí plánu 6, body 2, 3 a 8;
    Martin 22. 11. 2026: „Zlato lze měnt za mince s kýmkoliv, kdo ty mince má“): zlato se mění jen
    za mince, **po celých mincích** (Mince 2,4 g, bod 4: za k mincí 2,4·k g, od šperkaře
    prodávajícího 1,6·k g; `basketOf` spočte celé mince `floor(min(měšec, goldWorth(zlato)))`, gramy
    `goldForCoins` na setiny – účet za zlato je celé číslo, zaokrouhlení nahoru u ostatního zboží minci
    za zlato nepřidá; zbytek pod minci zůstane prodávajícímu), a jen v mincovní fázi – zápočet ho
    nevidí, takže kde nikdo nemá mince,
    nic nekoupí. Kupují ho cizí kupci (`MERCHANTS.wants.gold` – Cizí kupci ve vsi níž), výpravy, které
    ho mají na seznamu, a **hostitel výměnou** (`coinPhase` výš): nabízí-li přespolní výprava (ne
    kupec) zlato aspoň za minci (`goldCoins` ≥ 1), má hostitel mince vsi a `exchangesGold`
    a v `coinClearing` po svém seznamu (objednaná zbroj od kupců) vymění zlato výprav v pořadí stran za
    mince, co mu zbyly – celé mince po 2,4 g (`exchangeOf`), nejvýš za měšec; zbytek zlata jde s výpravou domů a utržené mince výprava týž den utratí, je-li
    kupující (výpravy kupují po hostiteli). Výměna je kov za kov, ne útrata (Martin 25. 11. 2026:
    „Mince utrácí jen vojvoda/správce“ platí pro zboží). Hostitel sám nabízí všechno své zlato
    (`hostGold`), zbytek pod minci zůstane ve vsi. Do C a W hladiny zlato nepatří (`LEVEL_GOODS`), takže
    den jen se zlatem hladinu nehne. Mince ani zlato nevzniknou ani nezmizí – jen přejdou, 2,4 g za
    minci (nikdo nedostane méně zlata, než zaplatil: mince × 2,4, se šperkařem × 1,6);
    ze světa odejde jen zlato, které odvezou kupci. Testy `market-gold.test.ts`, `coin-weight.test.ts`.
  - **Šperkař v mincovní fázi** (gold.md – Pravidla 4; Rozhodnutí plánu 6, body 3 a 5; Martin 22. 11.
    2026: „Na obě strany stejně“; `trade/market-coins.ts`): strana s kapacitou `jewelleryG` (g)
    prodá prvních tolik gramů zlata za `JEWELLER.factor` × `goldCoinPrice()` (1,6 g za minci), zbytek za
    cenu zlata – kupuje-li strana s `exchangesGold` (výměna u hostitele), vždy za cenu zlata.
    Zboží kromě zlata platí kupující s kapacitou `jewelledPayment(bill, j)`: mince do kapacity počítá
    po `GOLD.coinGrams` (2,4 g; Mince 2,4 g, bod 6 – kapacita 1,5 g = 0,625 mince), účet do 1,5 × j ÷ 2,4
    stojí účet ÷ 1,5 mincí, nad ním účet − 0,5 × j ÷ 2,4; spotřebuje min(mince × 2,4, j) g. Zlato v košíku platí
    bez výhody. Rozpočet košíku nezávisí na pořadí zboží: zboží mimo zlato se vejde do
    `jewelledWorth(měšec − účet za zlato)`, zlato do mincí, které zbudou po platbě
    `jewelledPayment(ostatní zboží)` – platba za košík tak měšec nikdy nepřeroste a pojistka
    `Math.min` v `settle` jen tlumí šum. Platba dvojice je nahoru na celou minci (kdo není kupec, platí za
    zboží v kg celé mince dolů – `wholeCoinsDown` výš), prodávající dostane,
    co kupující zaplatil. Kapacitu prodávajícího ubere zlato prodané dráž, kupujícího kov, který za
    zboží mimo zlato opravdu odešel ((platba − účet za zlato) × 2,4 g, i s přeplatkem do celé mince, nejvýš
    kapacita) – uložená kapacita vsi tak placením kov nepřeroste. Kapacita strany je jedna pro celou
    fázi: hostitel ji napřed použije na zlato, které mu koupí kupci, zbytek na zbroj. Dvě strany se
    šperkaři, které si zlato prodávají dokola, nevydělají obě – mince i zlato se jen přesouvají (co
    jedna získá, druhá ztratí) a výhoda každé končí s její kapacitou. Kapacitu výpravy přiveze
    příjezd a zbytek jde domů ve výsledku (Výprava na trh – Zlato a kapacita šperkaře výš).
  - **Zbroj zlatem** (Rozhodnutí plánu 6, bod 3; `armsBuyer`): hostitel s objednávkou dostane
    `goldPurse` = zlato vsi (i se zlomkem) a kapacitu `jewelleryOf`; zbroj kupcům platí
    `jewelledPayment(účet, j)` kovu – napřed mince, zbytek zlatem z nabídky po celých mincích, 2,4 g
    za minci (`meansOf` – `goldCoins`, `settle` – `coinsGold`; co už prodal kupcům, tím neplatí). Zlato jde do obchodů jako prodej hostitele kupci
    (`market-held` – `sold.gold`) a kupec ho odveze jako koupené. Výměna zlata výprav jde až potom se
    zbylými mincemi. C a W hladiny počítají dál jen mince. Testy `market-jeweller.test.ts`.

- **Cizí kupci – plán** (markets.md – Rozhodnutí plánu 4, bod 5; `trade/merchant-plan.ts`, čísla
  `MERCHANTS` v `rules-merchants.ts`): kupec je tržní den ve vsi u stezky, ne karavana posouvaná
  světem – příjezdy jsou čistá funkce zastávek vsi (`MerchantStop` – seed světa a spojení, místo na
  cestě; `trailStops`, world.md – Zastávky stezky – jen po ponechaných stezkách tříděné sítě: mapa
  na zrušeném spojení i mapa uvnitř, kam se cesta brány za první horou vrátí, zastávku nemá) a roku,
  nic se neukládá a výsledek nezávisí na
  kouscích dopočtu. `merchantVisits(stops, fromDay, toDay)` vrátí příjezdy dnů včetně
  (`MerchantVisit`: `key` `merchants:<zastávka>:<rok>:<průjezd>`, `day` – první tržní den kupců)
  seřazené podle dne, pak `key`. Spojení má `passesPerYear` = 4 průjezdy za rok; průjezd 0–3
  začíná v den 1. 1. + průjezd × `passSpacingDays` (91) + los 0–59 (`passWindowDays` 60) a jede od
  prvního uzlu, nebo zpátky (oba losy `createRandom(deriveSeed(seed, 'pass:<rok>:<průjezd>'))`), den
  ve vsi = začátek + políčka od začátku jízdy × `daysPerCell`. Prochází jen roky, odkud průjezd mohl
  dojet (od `fromDay` − délka cesty – poslední průjezd roku smí dojet až po Novém roce), v mezích
  světa (dny 0 … `TOTAL_GAME_DAYS` − 1, roky 500–1499). `nextMerchantVisit(stops, fromDay)` –
  nejbližší příjezd, bez zastávek a u konce světa null. Po ostrém spuštění se plán nemění (zlatý
  otisk v `merchant-plan.test.ts`). Dotaz na den stojí ≈ 2 µs na zastávku.

- **Cizí kupci ve vsi** (markets.md – Rozhodnutí plánu 4, body 3 a 5; `trade/merchants.ts`). Zastávky
  vsi nese `VillageState.merchantStops` (chybí = ještě nezjištěno, `[]` = mapa bez stezky; nese seed,
  klientovi se neposílá) – ves bez nich žije bit po bitu jako bez kupců.
  - **Načtení zastávek:** `updateVillage` se úložiště zeptá (`villages.merchantStopsOf` – jen z výřezu
    sídla, world.md – Zastávky stezky), jen když je ves ještě nemá, jednou za volání (i při konfliktu
    verze), a zapíše je převod načtení `merchant-stops` (`withMerchantStops`, village-core.md –
    Převody starších vsí) před dopočtem, takže kupci chodí už v něm. Zapíše i `[]` (mapa bez stezky)
    – ves se pak znovu neptá; po nasazení se tak každá ves jednou uloží, i spící. Neznámé sídlo (null)
    ani úložiště bez portu (testy jádra, kalibrace) ves nemění. Ves na cestě dostane zastávky nové
    mapy už cestou a do založené vsi je přenese příjezd se správcem (`stewardArrival`) i založení
    hráčem (`settleJourney`) – dopočet přes příjezd po kouscích dá totéž co vcelku. Paměť vsí
    (`cachedVillages`) port předá z úložiště.
  - **Kupci jen z karavan** (plán mostů 2026-12-04 – Úloha 6, Rozhodnutí plánu 8, 11 a 23; Martin 4. 12. 2026: „budou se zastavovat v každé vsi na trase“): od dne `VillageState.merchantsFromInbox`
    přijede kupec jen se zápisem schránky `merchants-arrive` (`caravanMerchantsArrive` – klíč karavany,
    `MarketVisitor.foodDays`), jízdní řád (`merchantVisits` v `merchantsArrive`) platí jen pro dny před
    ním; ves bez převodu zápis přeskočí (kupce má z jízdního řádu), ves bez `merchantsFromInbox` žije
    bit po bitu jako dřív. Převod načtení `merchant-caravans` (`withMerchantCaravans`, konec
    `VILLAGE_MIGRATIONS`): ves se zastávkami (`merchantStops` neprázdné) dostane
    `merchantsFromInbox = max(lastDay + 1, startDay)`, kde `startDay` je den prvního kroku světa
    karavan (`caravan_world.started_day`, port `VillageRepository.caravanStartDay` – `updateVillage`
    se ptá jen vsi se zastávkami bez převodu, jednou za volání; null = svět ještě nejede, jízdní řád
    dál). Ves pozadu tak dostane kupce přes den převodu právě jednou; ves, která dny od `startDay`
    spočítala ještě podle jízdního řádu, má převod den po svém posledním dni (zápis karavany pro
    takový den připadne na nespočítaný den – kupec ten den může přijet dvakrát, jen jednou při
    převodu). Den příštích kupců (zpráva o vsi, panel dvorce – `nextScheduledMerchants`) zná ves jen
    z jízdního řádu před převodem – kdy přijede karavana, předem neví.
    **Jídlo karavany** (markets.md – Karavana jí, Jídlo na cestu; Martin 6. 12. 2026): kupec karavany
    shání k `MERCHANTS.wants` (`sumWants` – víno a med se sčítají) jídlo pro jedlíky karavany na
    `foodDays` dní, nejvýš `CARAVANS.foodDaysMax` (30): potřeba `caravanFoodNeedKg(dny, jedlíci)` =
    jedlíci × `FOOD_NEED_KG_PER_YEAR.adult` ÷ 365 × dny se v `addMerchant` plní
    `caravanFoodPlan(foodDays, caravanFoodStock(stav, den, návštěvníci), caravanAppleDays(den), ceny, jedlíci)`
    v pořadí `CARAVAN_FOOD_ORDER` (víno ≤ `WINE.ration.noble` na člověka karavany a den, med ≤
    `HONEY.kgPerPersonYear` ÷ 365 – oba jen pro `CARAVANS.people` –, jablka ≤ `DIET.fruitShare`
    energie všech jedlíků na dny do zkažení – `daysUntilAppleRot` bez nádob, od 1. 3.
    nula – uzené maso, sýr, luštěniny, obilí; energie `wineEnergy`, `honeyEnergy`, `fruitEnergy`,
    `meatEnergy`, `DAIRY.cheeseEnergy`, `legumeEnergy`). **Náhrada levnějším jídlem** (plán kupecké
    ekonomiky 2026-12-06 – Rozhodnutí plánu 3; markets.md – Kupecká karavana, bod 6): potravina se
    plánuje jako za výchozí ceny, ale energie se jí započte jen × min(1, `initialPrice` ÷ `priceOf`)
    – jablka cenou obilí – a zbytek přejde na další potravinu, nakonec obilí; kolik kupec opravdu
    koupí, krátí `merchantDemand` týmž poměrem (maso za dvojnásobek: plán celé, energie polovina,
    koupí polovinu). **Jídlo jako ostatní zboží** – `caravanFoodStock`: co ves nabízí na trhu
    (`marketStance` – víno a med), zboží výprav na trhu (návštěvníci bez kupců, kovářů souseda
    a doprovodu) a jablka vsi jen s obilím nad pojistkou (`offer.grain > 0`), obilí bez meze (zbytek
    potřeby vždy na seznamu – kolik ho kupec dostane, rozhodne trh). Uzené maso, sýr a luštěniny vsi
    `CARAVANS.hostTripFoods` (`['meat', 'cheese', 'legumes']`) – **ves je prodá, když vyžije
    z obilí** (Martin 7. 12. 2026 – Otázka 1: „To si musí vyhodnotit vesnice - vyžije i z obilí
    a kupci mohou za maso nabídnout zajímavou cenu“; podoba návrh Clauda): `hostTripFoodOffer(stav,
den, obilí nad pojistkou, seznam?)` dá v pořadí pravidla nejvýš tolik, kolik energie
    (`tripFoodEnergyPerKg`) nahradí obilí nad pojistkou (`offer.grain` – `grainSpareKg`), nejvýš zásobu
    a seznam kupců; bez obilí nad pojistkou nic. Na tržní den `withTripFood` přidá k nabídce
    hostitele obilí za jablka a `hostTripFoodOffer` ze seznamů kupců karavany a obilí, které je
    nahradí (`tripFoodEnergy`), z nabídky ubere – ves ho sní sama (`marketStance` je nemá, takže je
    správce nenakládá). **Paměť náhrady** (`trade/trip-food-owed.ts` – návrh Clauda): `marketDay`
    zapíše energii prodaného masa, sýra a luštěnin (`addTripFoodOwed` → `VillageState.tripFoodOwed`
    `{ day, grainKg }`, k dosavadnímu zbytku); `tripFoodOwedKg(stav, den)` ubývá rovnoměrně do konce
    masa (`daysUntilMeatEnd` dne prodeje – uzené ves rozkládá do té doby, sýr a luštěniny stejně)
    a `grainSpareKg` (`vassalage/spare.ts`) ho od obilí nad pojistkou odečte – dalším kupcům, výpravám
    ani na dávky ho ves neprodá podruhé (60 kg obilí nad pojistkou: první kupci koupí 100 kg uzeného,
    druzí týž den nic). Cenu hlídá cena dne: vlastní potřebou zůstává celá zásoba (`hostPriceTotals`
    – Trh – ceny a zápočet výš), takže maso s každým prodejem zdraží a kupci ho pak koupí méně
    (`merchantDemand`) a za víc.
    Jablka zbožím trhu nejsou: kupec je má v seznamu obilí (`fruitEnergy`) a
    `MarketVisitor.appleGrainKg`; po mincovní fázi `sellCaravanApples` z obilí, které kupec ten den
    koupil, napřed dá jablka (vsi se obilí vrátí, `applesKg` ubude, kronika `market-held` prodané
    obilí bez nich – `lessGrain`). Seno zvířat na den příjezdu (`caravanHayWants(1)`, další dny pobytu
    `extendMerchants` – Seno na trhu); co kupec nekoupí, má ze zásob z domova (Rozhodnutí plánu 8).
    **Otroci karavany jedí** (plán kupecké ekonomiky 2026-12-06 – Úloha 4, Rozhodnutí plánu 11;
    markets.md – Kupecká karavana, bod 2): jedlíci = `CaravanHandout.eaters` ze zápisu
    `merchants-arrive` (lidé karavany a otroci – Karavany kupců – svět), chybí = `CARAVANS.people`;
    jídlo na cestu se plánuje jen při příjezdu (kupec jedlíky nedrží). 8 lidí a 10 otroků na 30 dní
    chce 18 ÷ 8 energie, víno a med jako 8 lidí.
    Mincovní fáze obchoduje po celých mincích, takže jídlo na krátkou cestu (3 dny ≈ 12 kg obilí – pod
    minci) kupec nekoupí, na dlouhou (30 dní ≈ 118 kg) ano. Testy
    `trade/__tests__/caravan-food.test.ts`. **Dopad:** kupci stojí ve vsi tolikrát, kolik
    karavan mapou projede (tok karavan) – ves na hlavní trase (světa 1 políčko −10,0: 14–16 ročně)
    častěji než dřív 4×, ves na vedlejší stezce (7,−1: 0) vůbec; nic se nevyrovnává.
    Zápisy světa karavan (`merchants-arrive`, `toll-paid`, `caravan-turned`) maže po použití úklid
    schránky (`PRUNED_INBOX_KINDS`, `inbox.pruneUsed` po `NEARBY_KEEP_DAYS`) – svět karavan uložený
    den znovu nekrokuje, `ref` se tedy znovu nezapíše. Testy `trade/__tests__/market-caravans.test.ts`,
    `application/__tests__/update-village-merchants.test.ts`; tříleté testy kupců
    (`market-merchants-years`, `market-slaves-years`, `market-gold-years`) mají kupce ze světa karavan
    v paměti (`caravanMerchantEvents` v `application/__tests__/market-world.ts`).
  - **Příjezd:** `merchantsArrive(state, day)` – krok dne po událostech schránky a před `marketDay`
    (village-core.md – Pořadí práce dne), takže kupec obchoduje už v den příjezdu. Za každý příjezd
    `merchantVisits(merchantStops, day, day)` založí návštěvníka trhu (trh vznikne, chybí-li):
    `MarketVisitor` s `merchant: true`, klíčem průjezdu, pořadím příjezdu za výpravami dne, pobytem na
    den, bez domovské vsi (`fromVillageId` a `fromName` prázdné), nákladem `MERCHANTS.goods` bez mincí
    a seznamem `MERCHANTS.wants` (kopie – zlato, med, víno, vosk, kožešiny a otroci). Dva průjezdy téhož dne
    (křižovatka) jsou dva kupci, každý se svým seznamem; klíč, který na trhu už stojí, se znovu
    nezaloží. Poznámka v `market.arrivals` bez jména a vsi se značkou `merchants` a druhy zbroje
    (posledních `MARKET.report.traders` jako u výprav) a kronika `merchants-arrived` (`sells`, `buys`;
    zápisy před 27. 11. 2026 mají navíc `coins`, které nic nečte) – jen první příjezd v herním roce (návrh Clauda: na křižovatce by 16 příjezdů do roka
    kroniku zaplnilo). Rok posledního zápisu drží `VillageMarket.merchantsYear` (chybí = žádný);
    kroniku simulace nečte, takže zápis nezávisí na kouscích dopočtu ani na jejím zkrácení. Upozornění
    „Kupci přijeli“ chodí ve webu za každý příjezd – z `market.arrivals`, ne z kroniky (web-ui.md –
    Mince, kupci a zbroj v rozhraní).
  - **Obchod:** kupec je strana zápočtu (zbroj za med, vosk, kožešiny a otroky) i mincovní fáze – v ní
    kupuje první, podle své poptávky za ceny dne (Poptávka kupce níž). **Měšec bez dna** (markets.md –
    Měšec kupců bez dna; Martin 27. 11. 2026: „Kupcům neomezuj měšec.“): kupec mince nedrží – v `coinPhase`
    má strana kupce `coins: Infinity` jen v paměti fáze, takže koupí všechno, co je na trhu, až do své
    poptávky (mezí je poptávka a nabídka, ne mince). `payCoins` kupci nic nepřipíše ani neubere:
    jeho platbou mince vznikají, platbou jemu (objednaná zbroj, meč výpravě) zanikají. Kupec ze
    starého stavu s `goods.coins` je nepoužije a zaniknou s jeho odjezdem (převod stavu žádný).
    Platí pro kupce z jízdního řádu a kupce karavany bez dílu (zápis `merchants-arrive` bez `trade`,
    kupec, který stojí na trhu z doby před dílem).
  - **Díl měšce karavany** (plán kupecké ekonomiky 2026-12-06 – Úloha 2a, Rozhodnutí plánu 5, 6
    a 12; markets.md – Kupecká karavana, body 3 a 4; Martin 6. 12. 2026: „Ano, rozděl měšec na
    zastávky“; `trade/caravan-demand.ts`): zápis `merchants-arrive` s `trade: CaravanHandout`
    (`{ coins }`) dá kupci díl do ruky – `MarketVisitor.caravanCoins` a mince v `goods.coins`
    (`handOut` v `caravanMerchantsArrive`); kupci, který s klíčem na trhu už stojí, se díl přičte.
    **Poptávka** `caravanDemand(visitor, prices, level)` (přes `merchantWants` ve všech fázích
    i v ceně dne): jídlo na cestu a seno jako u kupce bez dna (`merchantDemand` ze zbytku seznamu nad
    `MERCHANTS.wants` – co kupec ze zboží koupí, připadne napřed na jídlo), zboží ze seznamu
    rozpočet ÷ cena dne v mincích (`coinPriceOf` – i s hladinou, zlato pevnou cenou): za
    dvojnásobnou cenu polovinu. **Rozpočet** `caravanBudget(visitor, reserve)` = (díl − zaplacené za
    jídlo mimo seznam − `reserve`) × váha − zaplacené za zboží, nejvýš mince v ruce bez `reserve`;
    váha = seznam × výchozí cena ÷ hodnota seznamu (zlato ≈ 87 %, otroci 8,4 %, vosk 1,7 %, med
    1,4 %, kožešiny 1,1 %, víno 0,35 %). `reserve` je dnešní jídlo mimo seznam (obilí, seno…) za cenu
    dne – jídlo platí kupec napřed (návrh Clauda). Víno a med na cestu platí z dílu vína a medu
    a chce jich aspoň tolik, kolik na cestu potřebuje (návrh Clauda). **Placení:** v `coinPhase`
    má strana kupce mince v ruce (ne `Infinity`), `payCoins` mu je ubere a utržené za zbroj a víno
    přidá; zaplacené po zboží zapíše `MarketVisitor.paid` (`caravanPayments` – platba dvojice se
    dělí mezi zboží poměrem množství × cena, i s mincí nahoru). Co kupec koupí v zápočtech (zbrojí
    nebo vínem), zaplatí zbožím – hodnota za cenu dne v mincích jde do `paid` taky
    (`caravanBarter`, návrh Clauda), ať ji mincovní fáze z dílu neutratí podruhé. Kupci do C a W
    hladiny dál nepatří (Rozhodnutí plánu 6). **Vyúčtování:** při odjezdu (`departVisitors` →
    `settleCaravans`, i ze zavřené vsi) zapíše kupec s dílem do `VillageState.caravanLedger`
    `CaravanLedgerEntry` – klíč, den odjezdu, mince v ruce, `bought` (i otroci), `paid`, `cargo` (vrácený náklad – níž);
    zápisy starší než `CARAVANS.ledgerDays` (365 – technická mez paměti) ves s dalším odjezdem
    zapomene. Souhrn vsi je nese (`VillageDigest.caravanLedger`, verze tvaru beze změny) – svět
    karavan si je přečte (Karavany kupců – svět, Měšec níž). Zanikne-li ves s kupcem na trhu (`merchantsLeave`), díl
    propadne. Ves s 50 kg medu a 5 kg vosku na prodej, kupec s dílem 336 mincí (měšec 3 360 ÷ 10
    zastávek): koupí med i vosk celé a obilí na 10 dní za 6 mincí (jako kupec bez dna), 330 mincí
    vrátí vyúčtováním; cena medu za den × 1,015 místo × 1,031 (díl chce za výchozí cenu ≈ 70 kg medu
    místo 100). S dílem 50 mincí koupí ≈ 10 kg medu a 2,5 kg vosku a cena stojí. Testy
    `trade/__tests__/caravan-demand.test.ts`, `market-caravans.test.ts` (kupec karavany s dílem
    měšce), `core/__tests__/digest.test.ts`.
  - **Náklad a nosnost kupce karavany** (plán kupecké ekonomiky 2026-12-06 – Úloha 3a, Rozhodnutí
    plánu 9 a 10; markets.md – Kupecká karavana, body 1 a 5; Martin 6. 12. 2026: „Kupec může víno
    nakupovat i prodávat…“, „snaží se tedy naložit to nejdražší vůči objemu či hmotnosti“): díl
    zastávky `CaravanHandout` nese i `cargo` (náklad karavany), `costs` (nákupní ceny v mincích za
    jednotku, chybí = 0) a `capacityKg` (díl nosnosti). **Náklad** (`handOut` v `merchants.ts`): zboží,
    jehož cena dne v mincích při příjezdu (`coinPriceOf` za ceny a hladinu trhu) je vyšší než nákupní,
    dá kupec na prodej do `goods` vedle dovozu `MERCHANTS.goods` (`MarketVisitor.cargoForSale`,
    paměť příjezdů a kronika `merchants-arrived` ho uvedou); ostatní drží (`MarketVisitor.cargo`).
    Zlato (pevná cena), lidé, dobytek, koně a vozy drží vždy. Kupci, který s klíčem na trhu stojí,
    se náklad i nosnost přičtou. Při odjezdu vrátí vyúčtováním `cargo` = držený + neprodaný
    z nabídnutého (`unsoldCargo` v `market.ts`); prodané připadne napřed na náklad, dovoz až po
    něm (návrh Clauda – za náklad karavana zaplatila, dovoz s odjezdem zanikne). Mince z prodeje
    jsou v mincích v ruce (`coins` vyúčtování). **Nosnost** (`withinCapacity` v
    `caravan-demand.ts`, volá ji `caravanDemand`): volno = `capacityKg` − váha naloženého (`loaded`); zboží ze
    seznamu, které něco váží (med, víno, vosk, kožešiny – `carryKg` > 0), dostane volno v pořadí
    cena dne v mincích ÷ `carryKg` sestupně (za výchozí ceny vosk 30 kg obilí/kg, kožešiny 8, med 6,
    víno 0,5), z volna ubere nejvýš to, co je na trhu ke koupi (`merchantSupply` – hostitel
    a výpravy, ne kupci; návrh Clauda: čeho je na trhu málo, nezablokuje nosnost). Jídlo na cestu
    (víno a med na příděl, obilí, seno…) nosnost neubírá; zlato a otroci nic neváží. Co kupec
    koupí, připadne napřed na jídlo na cestu a zbytek zboží ze seznamu (i zlato a otroci) přičte
    `loadBought` (volá `settleTrades`) do `MarketVisitor.loaded` – další fáze a další dny pobytu
    nosnost nepřekročí; vyúčtování ho nese jako `loaded` (Úloha 3b – do nákladu karavany jde jen
    naložené, jídlo na cestu kupci snědí; `loaded` počítá každý kupec s dílem měšce, i bez
    `capacityKg`). Bez `capacityKg` (zápis bez nosnosti, stav z doby před ní) nosnost neomezená, bez
    `cargo` beze změny. Příklad: kostel s knězem bez vína, 50 mincí, kupec s 200 l vína koupeného
    za výchozí cenu – při ceně vína ve vsi rovné výchozí víno nenabídne (není dráž), ves koupí na
    přijímání 180 l dovozu za 1 minci a vyúčtování vrátí 200 l; při ceně 1,5 × výchozí ho nabídne,
    ves koupí 120 l (celá mince) z nákladu a vyúčtování vrátí 1 minci a 80 l. Ves s 5 kg vosku
    a medem, díl 336 mincí a nosnost 10 kg: kupec koupí 5 kg vosku, 5 kg medu do nákladu
    (a 0,1 kg medu na cestu) a obilí na cestu – za 3 mince. Testy `caravan-demand.test.ts`
    (nosnost kupce karavany), `market-caravans.test.ts` (náklad a nosnost kupce karavany).
  - **Přeprodej skladného zboží** (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16; Martin 7. 12. 2026 k otázce 3: „Ať ho klidně nakoupí. Zrovna železo je skaldné“; podrobnosti návrh
    Clauda): zboží `CARAVANS.resaleGoods` (keramika, nástroje, dřevěné nářadí, hřivny, kůže – mimo
    seznam, nekazí se, na kg dražší než obilí). **Co kupec ví:** `CaravanHandout.resalePrices` – nejvyšší
    známá cena v mincích ve vsích dál na trase (Karavany kupců – svět, Přeprodej níž); `handOut` ji
    zapíše do `MarketVisitor.resalePrices` (ze dvou dílů téhož klíče vyšší). **Co kupec vidí:**
    `settleCaravans` dá do vyúčtování `CaravanLedgerEntry.prices` (`resalePricesSeen`) – cenu dne
    × hladina zboží `resaleGoods`, na které má trh cenu (`market.prices`). **Poptávka**
    (`caravanDemand` → `resaleCoins`, `resaleDemand` v `caravan-demand.ts`): zboží s cenou dne
    v mincích nižší než známá cena, které kupec ve vsi sám neprodává (`cargoForSale`), v pořadí
    rozdílu cen na kg; mince = nevyčerpaný díl (díl − vše zaplacené − dnešní jídlo, nejvýš mince
    v ruce) bez rozpočtu zboží seznamu nejvýš za jeho nabídku na trhu (`supply`) – zlato celým
    rozpočtem (jeho nabídku zná až mincovní fáze); nosnost = volno, které zboží seznamu na trhu
    nezabere (`withinCapacity` vrací i `freeKg`). Z mincí a nosnosti ubere jen to, co je na trhu;
    bez dílu nosnosti nebo bez známých cen nic. Koupené `loadBought` naloží celé (`loaded`, váha
    ubírá nosnost – `LOADED_GOODS`); zaplacené za ně není jídlo na cestu (`isTripFood`), díl zboží
    seznamu nezmenší. **Prodej** beze změny – `handOut` nabídne náklad, kde je cena dne vyšší než
    nákupní. Příklad: ves A s 30 kg hřiven nad zásobu kováře za 0,5 mince/kg, kupec s dílem 336
    a nosností 340 kg, známá cena 0,75 – koupí 30 kg za ≈ 15,5 mince, cena v A 0,521; ve vsi C
    s cenou 0,75 je nabídne a výprava koupí 20 kg za 15 mincí (cena 0,735), 10 kg se vrátí.
    Testy `caravan-demand.test.ts`, `market-caravans.test.ts` (přeprodej skladného zboží).
  - **Poptávka kupce** (markets.md – Měšec kupců bez dna, bod 6; Martin 27. 11. 2026: „Tam musí přece
    fungovat zákon nabídky a poptávky“): `merchantDemand(wants, bought, prices)` v `trade/merchants.ts`
    – u zboží s cenou trhu P (`priceOf`, bez hladiny) a výchozí cenou P0 (`initialPrice`) chce kupec
    nejvýš seznam × P0 ÷ P bez toho, co za průjezd už koupil (`bought`), a nejvýš zbytek seznamu
    (`wants`); seznam průjezdu je `wants` + `bought` (z příjezdu `MERCHANTS.wants`, stav nic nového
    nenese). Za výchozí cenu celý seznam, za dvojnásobnou polovinu, za pětinásobnou pětinu – hodnota
    poptávky v cenách trhu je u každého zboží stálá (seznam × P0). Zlato (pevná cena) chce celý zbytek
    seznamu, až 1 000 g za průjezd. Poptávku za ceny dne (ceny ráno, `nextPrices` je posune až po všech
    fázích) dává `merchantWants` v `market.ts` všem fázím – ceně dne (`priceTotals`), stropu V zápočtu
    (`clearMarket`) i seznamu strany kupce v `coinPhase` –, takže kupec za den nekoupí víc, než za cenu
    dne chce, a co koupil v zápočtu nebo v dřívějším dni průjezdu, poptávce ubere.
  - **Zlato** (gold.md – Rozhodnutí plánu 6, bod 8; `MERCHANTS.wants.gold` = 1 000 g za průjezd):
    kupec kupuje zlato jen za mince, 2,4 g za minci po celých mincích (cena pevná – Zlato výš), od prodávajících
    v pořadí stran a u každého v pořadí `TRADE_GOODS` (zlato před medem) – za průjezd nejvýš 1 000 g.
    Koupené zlato odjede s ním ze světa. V den bez zlata na trhu je trh bit po bitu jako po plánu 5:
    zlato není v zápočtu (`withoutMoney`), v ceně dne (`nextPrices` ho nehýbe) ani v C a W
    hladiny (`LEVEL_GOODS`) – seznam se zlatem změní jen uložené `wants` a větu příjezdu kupců
    (srovnání dvou klonů v `market-gold.test.ts`).
  - **Otroci** (markets.md – Rozhodnutí plánu 5, bod 7; `MERCHANTS.wants.slaves` = 10 za průjezd):
    kupec kupuje otroky za mince i zápočtem (zbroj za otroky; po 4 mincích). Pořadí
    nákupu se nemění: v mincovní fázi jde kupec od prodávajících v pořadí stran (hostitel, pak výpravy
    podle příjezdu) a u každého v pořadí `TRADE_GOODS` (med, vosk a kožešiny před otroky) – otroky
    dřívější výpravy tedy koupí dřív než med pozdější. Koupení otroci jdou do `boughtPeople` kupce
    a odjedou s ním ze světa (`departVisitors`, i z trhu zaniklé vsi – `merchantsLeave`) – jediný
    odchod lidí ze světa kromě smrti; neprodaný otrok se vrátí s výpravou domů (poštou jako lidé
    plánu 3). **V den, kdy na trhu nikdo otroky nenabízí** (`slavesOnMarket` v `marketDay` – hostitel
    podle `stance.offer.slaves`, výpravy z nákladu), seznam kupce otroky nemá (`merchantWants`)
    v ceně dne (`priceTotals` – poptávka kupce i zboží dne jen s kupci), ve stropu V zápočtu
    (`clearMarket`) ani v mincovní fázi (`coinPhase` – seznamy stran, C a W hladiny), takže trh je bit
    po bitu jako po plánu 4 (srovnání dvou klonů v `market-merchants-slaves.test.ts`).
  - **Ceny dne** (`priceTotals` v `market.ts` – S a D pro `nextPrices`; návrh Clauda): poptávka kupce
    se počítá jen u zboží, které je ten den na trhu ke koupi (S > 0, každý den, i s výpravami) – bez
    nabídky cenou nehne –, a to poptávka ráno za ceny dne (`merchantWants` – Poptávka kupce výš;
    Měšec kupců bez dna, body 3 a 6). Je-li zboží na trhu míň, než kupci za cenu dne chtějí, cena
    v den kupců roste o `priceStep` podle (D − S) / (D + S) každý průjezd, až se zastaví, kde D = S:
    ves s 20 kg medu na průjezd proti seznamu 100 kg má med za pětinásobek výchozí ceny (po 30 letech
    4,98 ×; s celým seznamem by rostl o 6,7 % každý průjezd, za 30 let ≈ 2 300 ×), ves, která nabízí
    aspoň celý seznam, za výchozí cenu. Hostitel je v S a D celou zásobou a vlastní potřebou
    (`hostPriceTotals` – Trh – ceny a zápočet výš), takže rovnováha je táž, jen ves s velkou zásobou
    pro sebe se k ní blíží pomaleji. **V den, kdy na trhu kromě
    hostitele není žádná výprava** (jen kupci; kovář souseda a doprovod partnera výprava nejsou), se
    hýbou jen ceny zboží, které kupci vezou nebo shánějí: poptávka hostitele nic nezdraží (nástroje by
    jinak za 10 let čtyř průjezdů do roka zdražily 45×) a jeho nabídka, o kterou kupci nestojí, nic
    nezlevní. S aspoň jednou výpravou se hýbou všechny ceny (Martin 23. 11. 2026: „Nechat bez stropu“).
  - **Objednávka zbroje** (Rozhodnutí plánu 4, bod 15; Martin 25. 11. 2026: „Hráč zadá počet“;
    `trade/arms-order.ts`): `VillageState.armsOrder` – kolik mečů, kroužkových košil a helem má ves
    ještě koupit od kupců (celé kusy, chybí = nic). `setArmsOrder(state, good, amount)` ji zapíše (0
    položku smaže, prázdná ze stavu zmizí) – jen ve vsi se zastávkou (`merchantStops` neprázdné, jinak
    `ARMS_NO_MERCHANTS`) a jen celý nezáporný počet (`ARMS_BAD_ORDER`). V mincovní fázi dne kupců je
    hostitel kupující `armsBuyer(state, day, visitors)`: mince vsi (i nula – mince, které týž den od
    kupců utržil, utratit smí, kupci kupují před ním), zlato k doplacení `goldPurse` (2,4 g za minci)
    a kapacita šperkaře `jewelleryG` (jen kladné – Zlato – Zbroj zlatem výš) a objednaná zbroj
    s `fromMerchants` – od výprav ji nekoupí; bez objednávky nebo bez kupce na trhu null.
    Kupuje za cenu dne × hladinu, od kupců
    v pořadí příjezdu, u každého v pořadí `ARMS_GOODS` po kusech, dokud na ně má a kupec je veze;
    koupené přibude do `VillageState.arms`, platba u kupce zanikne (měšec bez dna), v kronice
    `market-held` je `bought.swords` a `sold.coins`. Po fázi `reduceArmsOrder(state, bought)`
    objednávku o koupené zmenší, zbytek čeká na další kupce. Přání zbroje nepatří do zápočtů,
    `marketStance`, `nextPrices`, zakázek ani výhledů správce – jen do C a W hladiny (kupci sami do
    C ani W nepatří – jejich měšec bez dna a seznam by hladinu hnaly nahoru bez konce, Měšec kupců bez
    dna, bod 4; jejich zbroj v nabídce zůstává); v C se
    seznam kupujícího s `fromMerchants` počítá nejvýš do zboží, které kupci na trhu dnes mají (po
    druzích min(objednáno, u kupců) × cena), takže objednat 50 mečů při 2 u kupců hladinu nezvedne
    víc než objednat 2, a ve W jen proti zbroji kupců – meče, které na trhu prodává výprava (hostitel
    je od ní koupit nesmí), hladinu kvůli objednávce nesníží; ostatní seznamy se počítají proti tomu,
    co z nabídek zbude, takže kus kupce se nepočítá dvakrát (`coinsAgainstGoods`). Akce hráče: use-case `orderArms` (`application/arms-order.ts`,
    `updateLivingVillage` – neživá ves dostane dosavadní důvod), právo `trade` (`ACTION_RIGHTS`, má ho
    i správce cizí vsi), web `orderArmsForPlayer` (`lib/village.ts`) a server action `orderArms`
    (`actions/market.ts`, vstup `{ villageId, good, amount }` ověří `parseArmsOrderInput`). Zadává se
    v panelu Trh vlastní vsi u stezky (`ArmsOrder` – cena dne v mincích, objednaný počet a den příštích
    kupců), koupená zbroj a mince jsou mezi zásobami dvorce (`WaresStock`) – web-ui.md – Mince, kupci
    a zbroj v rozhraní.
  - **Pobyt:** `extendMerchants(market, day)` v `marketDay` před odjezdy – kupec, kterému pobyt dnes
    končí, zůstane další den, když je na trhu aspoň `MERCHANTS.busyVisitors` výprav (bez kupců, kováře
    souseda a doprovodu partnera), nejvýš `MERCHANTS.maxStayDays` dní. Kupec karavany (`foodDays`)
    přidá na seznam seno na další den (`caravanHayWants(1)` – Seno na trhu); nekoupené seno z dřívějších
    dní na seznamu zůstane.
  - **Odjezd:** `departVisitors` kupce odebere bez zakázek (`recordOrders`) a bez zprávy do odchozí
    schránky – neprodaná zbroj a koupené zboží odejdou ze světa (mince kupec nemá; kupec karavany
    s dílem zapíše vyúčtování – mince, koupené zboží a vrácený náklad jdou do karavany). Zbroj vzniká jen
    příjezdem kupců a zaniká jejich odjezdem; mince vznikají jen platbou kupce a zanikají jen platbou
    kupci. Do spící vsi (`isVillageDormant`) nepřijedou.
  - **Zaniklá ves** (Rozhodnutí plánu 4, bod 9; návrh Clauda): vymře-li, odejdou-li z ní všichni, nebo
    vymře-li rod, když na trhu stojí kupci, odjedou se vším jako při obvyklém odjezdu
    (`merchantsLeave`) – ve `visitors` nezůstanou a osadníci si z nich nic nevezmou. Dělá to
    `endVillage(state, 'extinctDay' | 'abandonedDay', day)` (`core/extinction.ts`), jediné místo, kde
    ves končí (`simulate.ts` – poslední úmrtí, `departLeavers` – odešli všichni, `abandonForLineEnd`).
    Výpravy na trhu zůstanou – vrátí je jejich domovské vsi (Pošta mezi vsemi výš). Vsi se sídlem
    v archivu (Začít znovu) se stav nemění a nikdo ji nenačte; `coinsOfWorld` její kupce nepočítá.

- **Karavany kupců – čas přejezdu mapy** (plán mostů 2026-12-04 – Úloha 4, Rozhodnutí plánu 2;
  Martin 7., 8. a 20. 12. 2026 – karavana s vozy jede na mapě se vsí rychlostmi ve vsi):
  `trailCrossingMilliDays(state, 'cart' | 'walk')` (`trade/trail-crossing.ts`) – součet času hotových
  úseků stezek vsi (`Road.grade`, mokřina a brody z `Road.ground`, hať podle stupně, stromy u cesty;
  vůz brodí vždy za `CART_ROUTES.fordCost` × šířka vozu, pěšky lávka brod ušetří) děleno časem téže
  osy celé vyšlapané, v tisícinách dne (1000 = vyšlapaná, vozová cesta vozy 591, pěšky 882, upravená
  ze založení vozy 722); ves bez stezky null. Souhrn vsi ho nese jako `VillageDigest.caravanFacts`
  (vozy; `fordBridges` je do Úlohy 10 vždy false), čte ho svět karavan (Úloha 5). Nová ves má stezku
  kostry vyšlapanou, takže 1000 – dnešní celé dny.

- **Karavany kupců – trasa** (markets.md – Mýto a cesty karavan, Dálkové karavany; plán mostů
  2026-12-04 – Rozhodnutí plánu 1–6, 21; `world/caravans/`, čistá doména – svět karavan, který je
  posouvá a píše vsím do schránky, je Úloha 5 plánu). Karavana vjede do světa hraniční branou
  (`borderGates` – world.md, Hranice a brány – nad maskou světa: přechod je hraniční mapa pod
  horami) a jede po spojeních stezek kostry uvnitř hranice k jiné bráně a ven.
  - **Graf** (`graph.ts`): `caravanGraph(worldSeed)` – uzly stezek uvnitř hranice (vnitřek masky
    `worldMask(seed).inside`; bloky kolem obdélníku vnitřku `bounds`), jen tříděná síť stezek
    (`trailEdgeExists`, world.md – Tříděná síť stezek): vnitřní spojení (s ohybem přes hory se ruší –
    v grafu není) a pro každou bránu kus jejího spojení od přechodu hranice
    k vnitřnímu uzlu (`CaravanGateEdge` – `crossingIndex`, `outsideIndex`, `innerIndex`); `gatePairs`
    – dvojice bran ve stejné souvislé části sítě (brána do odříznuté kapsy dvojici s ostatními
    nemá). Jednou na seed světa (mezipaměť, strop 16 seedů).
  - **Odjezdy** (`departures.ts`): `caravanDepartures(worldSeed, rok)` – `CARAVANS.perYear` (100,
    `rules-merchants.ts`) karavan, karavana `i` v náhodný den své setiny roku, dvojice bran náhodně
    stejně často z `gatePairs` (návrh Clauda – karavana nevjede branou, odkud nevede cesta k jiné);
    klíč `caravan:<rok>:<i>`, los `deriveSeed(worldSeed, 'caravans:' + rok)`.
    **Vjezd jen obydleným průsmykem** (markets.md – Martin 11. 12. 2026): `entryGateOf(worldSeed,
odjezd, settledGates)` – stojí-li sídlo na mapě některé brány (`maps()` v `step-caravans.ts`,
    `settledGates()` v den odjezdu) a vylosovaná vstupní brána mezi nimi není, vstup se
    deterministicky (`deriveSeed(worldSeed, 'caravan-entry:' + klíč)`) přesune na dvojici z `gatePairs`
    se vstupem se sídlem, přednostně se stejnou výstupní branou; výstup je libovolný. Žádná brána se
    sídlem dvojici nemá (odříznutá kapsa) – odjezd zůstane (návrh Clauda). Los `caravanDepartures`
    se nemění, bez sídel na branách jede vše jako dosud; zánik sídla vrací všechny brány.
  - **Trasa** (`route.ts`): `planCaravanRoute(view, at, toGate, avoid?)` – Dijkstra jako
    `trailDetour` (lineární výběr minima, remízy podle klíče uzlu); cena = Σ tisícin dne map
    (`CaravanMapFacts.milliDays`, prázdná mapa `CARAVAN_MAP_MILLI_DAYS` ≈ 5,2 dne – Tempo níž) ×
    `dayCoins` ÷ 1000 +
    Σ známá mýta (`knownToll`) – čas i mýta v celých číslech, cena z nich, remíza do
    `CARAVAN_COST_EPSILON`. Zisk zastávek (`CaravanWorldView.gain`, markets.md – Mýto a cesty
    karavan, Zisk karavany; Martin 7. 12. 2026): plán nese `gainCoins` (Σ zisk map cesty; bez zisku
    chybí) a cesty se porovnávají čistou cenou `caravanPlanNet` = `cost` − `gainCoins` (`cheaper` –
    výstup a vjezd branou); Dijkstra záporné hrany neumí – hledá podle `searchOf`: zisk úseku
    (`spanCost` – kus spojení) odečte nejvýš do ceny úseku (`Cost.off`), cena hledání neklesne
    pod 0. Zisk každé mapy na cestě nejvýš jednou – v `gainCoins` i ve slevě hledání (`extend`
    – cesta si nese mapy se ziskem, které už má, `seen`): vrátí-li se karavana po stejném spojení
    (dojede k uzlu a jede zpět) nebo projede mapou podruhé, tam už nakoupila (oprava 10. 12. 2026
    – dřív se zisk takové vsi započetl dvakrát). Bez zisku přesně dřívější čísla. Bod `CaravanPoint`: před branou (`gate`), nebo vjezd na mapu
    `trailPath(spojení)[index]` ve směru `forward` (i ta mapa je v ceně). Úsek `CaravanLeg`: kus
    spojení `from` (bez něj) … `to`, nebo `outside` – za hranicí ke sousední bráně (`mapsToNext` map
    po `CARAVAN_MAP_MILLI_DAYS`), jen na začátku a na konci cesty a jen když na kusu vlastní brány (od přechodu po
    vnitřní uzel) stojí známé mýto nebo zakázaná mapa (bez mýta jede vylosovanou branou). Brána,
    kterou vjela, výstupem není. `avoid` – mapu objede; s `turnBack` se otočí a jede zpět (i mapa,
    na které stojí, a cesta k uzlu jsou v ceně); otočení na kusu vstupní brány smí ven a jinou
    branou. `caravanPointCell`, `caravanGatePoint` (vjezd branou jako bod spojení),
    `caravanLegCells`, `caravanPlanCells` – mapy cesty v pořadí jízdy.
  - **Rozhodnutí** (`decide.ts`): `decideAtToll(view, at, toGate, mýto)` – zaplatí, když cesta dál
    s mýtem ≤ otočení a objížďka (při shodě zaplatí); mýto 0 projede vždy. Na kusu brány bývá cesta
    sousední branou levnější i bez mýta (měření 4. 12. 2026: ≈ 30–40 % karavan roku na vstupní i
    výstupní bráně) – tam karavana před každým mýtem objede. Vrací `CaravanTollChoice` – zaplatí
    (`pay: true`), nebo se otočí (`pay: false`, `toGate`, `plan` od otočení). Bez objížďky k cílové bráně
    (Martin 5. 12. 2026: „Ano, ať se otočí a vyjede jinou branou“) zaplatí nejvýš cenu cesty zpět
    k jiné bráně (`turnAway` – nejlevnější `planCaravanRoute` s `turnBack` ke každé bráně kromě
    cílové, i ke vstupní; při shodě menší index); za dražší mýto se otočí a cíl je ta brána. Otočená
    na kusu vstupní brány s cílem tou branou z ní rovnou vyjede (`fromTrail`). Se ziskem zastávek
    porovnává čistou cenou (`caravanPlanNet`) – objížďka, která vynechá ves s nákupy, ten zisk
    ztratí; bez objížďky zaplatí, když mýto − `gainCoins` cesty dál ≤ čistá cena `turnAway`
    (`turnAway` vybírá čistou cenou); `decideAtFord` taky čistou cenou. Brod
    (`decideAtFord`) beze změny – bez objížďky počká, voda opadne. `decideAtFord(view, at, toGate,
openFrom, den)` – čekání (dny do `openFrom` × `dayCoins` + cesta dál) proti objížďce, při shodě
    počká. `caravanFordOpenFrom(view, mapa, hasFord, weatherSeed, den)` – první průjezdný den:
    `fordsOpenFrom` (village-disasters.md – Zavřené brody), most přes brody (`fordBridges`) a mapa
    bez brodu hned. Karavana pozná povodeň až u brodu, plán ji nezná.
  - **Brody přes potok** (`stream-fords.ts`; Martin 4. 12. 2026 – plán mostů, rozhodnutí 22):
    `trailStreamFords(krajina)` – políčka (`y × size + x`), kde osa stezky (`landscapeTrailLines`)
    přechází potok nebo přítok mapy (průsečík os); řeka kostry ne (`trailFords`). Jen server, líně
    pro mapu, kam karavana vjede v den stojící vody. Měření 4. 12. 2026 (seed 500 001, 10 map
    spojení): přechod potoka na všech 10, krajina jedním pokusem ≈ 80 ms + hledání ≈ 60 ms (trasa
    stezky mapy).
  - **Tok** (`flow.ts`): `caravanFlow`, `caravanPairFlows`, `cellCaravanFlow` – očekávaný počet
    karavan za rok a Σ jejich objížděk na mapě bez mýt a povodní – bez objížďky cesta zpět k jiné
    bráně jako `decideAtToll` (world.md – Kostra světa, Tok karavan); výřez sídla je nese
    (`withTrailDetour`).
  - Testy `world/caravans/__tests__/` (`route`, `decide`, `departures`, `stream-fords`, `flow`).

- **Karavany kupců – svět** (plán mostů 2026-12-04 – Úloha 5, Rozhodnutí plánu 1, 4–7, 9–11,
  21–23; `application/step-caravans.ts`, port `application/caravans.ts`). Ves zápisy použije od
  převodu `merchantsFromInbox` (Cizí kupci ve vsi – Kupci jen z karavan).
  - **Krok** `stepCaravans(deps, dnes)` – úloha světa workeru (`runWorldTasks`, vlastní ochrana
    proti chybě jako schránky účinků, jednou za minutu): den po dni od `caravan_world.day + 1` do
    dneška včetně – odjezdy dne (`caravanDepartures`, plán od brány podle toho, co kupci vědí),
    pak vjezdy na mapy v pořadí času (tisíciny dne, `MerchantCaravan.milliDay`) a klíče. Výsledek
    nezávisí na tom, po kolika dnech se krok pustí (test „po dnech = 30 dní naráz“). Fakta map jsou
    z okamžiku kroku. Cena dne `CARAVAN_DAY_COINS` = `CARAVAN_DAY_KG` ÷ `MARKET.grainKgPerCoin`.
  - **Vjezd na mapu**: napřed brod – stojí-li v ten den voda (`fordsClosedOn`; sídlo svým
    `weather_seed`, prázdná mapa `cellWeatherSeed`) a karavana na mapě brodí řeku kostry
    (`trailFords` – index spojení) nebo potok (`trailStreamFords` z krajiny přes port
    `CellLandscapeLookup`, jen v den vody, výsledek v paměti po sídle či políčku –
    `StepCaravansDeps.streamFords`, worker ji drží mezi koly) bez mostu (`fordBridges`), rozhodne
    `decideAtFord`: čeká u kraje mapy do opadnutí vody (`waitUntil`), nebo se otočí a objede. Pak
    mýto – vybírají ho **hlídky** (Mýto níž): mýto mapy je součet poplatků hlídek, které karavanu
    zastaví; `decideAtToll` zaplatí (`toll-paid` vsi každé hlídky s jejím poplatkem), nebo se otočí
    (`caravan-turned` vsi každé hlídky; nový plán s `avoid` a `turnBack`; bez objížďky k cílové
    bráně nový cíl `MerchantCaravan.toGate` – jiná brána, uloží se s karavanou); obojí si kupci
    zapamatují (`caravan_toll` = součet, mapa zdarma záznam smaže).
    Stopy přepadení a karavana, která se mapě přepadení vyhne (`avoidKnownRaids`,
    `CaravanWorldView.avoidCells`) – docs/code/news.md – Přepadení.
    Nakonec zastávka – `merchants-arrive` (klíč karavany, `foodDays` – celé dny cesty do vjezdu na
    `CARAVANS.foodStops`. (druhou) další mapu se zastávkou na plánu – první projede bez dne ve vsi –,
    bez ní do výstupní brány, nejméně 1, nejvýš `CARAVANS.foodDaysMax`) každé živé vsi mapy, jejíž
    souhrn nese `caravanFacts` (ves se stezkou kostry), kromě vsi, o jejímž moru kupci vědí (Mor
    níž). Udělá-li karavana tržní den aspoň v jedné vsi mapy, zdrží se tam den – další vjezd
    o `CARAVAN_STOP_MILLI_DAYS` později (Tempo níž); `foodDays` ten den počítá. Čas mapy
    `facts.milliDays` (`caravanMapMilliDays` – nejrychlejší ves se stezkou, jinak
    `CARAVAN_MAP_MILLI_DAYS`).
  - **Přepadení** (plán 2026-12-06-groups – Úloha B14; journey.md – Přepadení karavany):
    `StepCaravansDeps.holds` (`journeyCaravanHolds`) – karavana v běžícím boji skupiny v kroku stojí,
    po boji vjede na další mapy o dobu boje později (`applyHolds`, `MerchantCaravan.holds`), přepadená
    svět opustí (`gone`). Zápisy, které krok poslal dopředu v rámci dne před bojem (zastávka na další
    mapě), zůstanou (návrh Clauda – krok je napřed nejvýš den).
  - **Zprávy** (plán zpráv 2026-12-08 – Úloha 2): karavana vjede s novinkami ciziny roku vjezdu
    (`MerchantCaravan.tidings`), na zastávce dá vsi zprávy v zápisu `merchants-arrive` (`tidings`)
    a vezme zprávy vsi ze souhrnu (`CaravanMapVillage.tidings`) – podrobnosti
    [news.md](news.md) – Karavany.
  - **Tempo a den ve vsi** (markets.md – Dálkové karavany, Tempo výprav a Den ve vsi; Martin 5. 12. 2026: „zpomal je na tempo výprav“, „ve vsi se den zdržet“): čas mapy
    `caravanCrossingMilliDays(trailM, poměr)` (`world/caravans/route.ts`) = přejezd mapy všech cest
    mezi vsemi `villageCrossingMilliDays(facts)` (world.md – Tempo cest mezi vsemi; `caravanMapMilliDays`
    ji volá s `caravanFacts`) = sdílené tempo cest mezi
    vsemi (travel.md – Pravidla 1) `travelMilliDays(lengthM, pace)` (`world/travel-tempo.ts` – délka
    ÷ (`TRAVEL.marchMetersPerSecond` 3,5 m/s × `pace`) ÷ `SECONDS_PER_GAME_DAY` ≈ 86,3 s ostrého
    světa; čísla `TRAVEL` v `world/rules-travel.ts`) s `pace` = `TRAVEL.roadPace.trodden` 1,5 ×
    1000 ÷ poměr – výprava po vyšlapané cestě, vozy krokem pěších.
    Ves se stezkou: souhrn `caravanFacts` – `trailM` (`trailCrossingLengthM` – 2 × průměr
    `Trail.lengthM` hotových stezek) a `milliDays` (`trailCrossingMilliDays` **pěšky** – poměr
    k vyšlapané, vozová cesta bez mokřin a brodů 882, souhrn starší než 5. 12. 2026 bez `trailM` → typická délka).
    Mapa bez vsi i za hranicí: `TRAVEL.mapCrossM` = 1 920 m × 1,22 (průměrná osa stezky
    `caravanMapPath` na 200 mapách spojení světa 1, medián 1,18 – návrh Clauda) = 2 342 m →
    `CARAVAN_MAP_MILLI_DAYS` = `TRAVEL_MAP_MILLI_DAYS` 5 167. Den ve vsi `CARAVANS.stopDays` (1) jen tam, kde karavana
    udělala tržní den (`stop` → true); trasa (`planCaravanRoute`) zastávky nepočítá. Hodnota map
    generátoru krajiny dál počítá den na mapu (`MERCHANTS.daysPerCell` – krajina se nemění).
    Měření 5. 12. 2026 (svět 1, ves na nejrušnější mapě −52,6 s tokem 46/rok, hlídka na −12,6;
    skript mimo repo): cesta světem medián 265 → 1 369 dní, nejdelší 373 → 1 927; karavan naráz
    69 → 338; příjezdů na mapu 46/rok beze změny; jediná ves na trase prodá kupcům ≈ 20 t → 145 t
    obilí ročně (`foodDays` medián 143 → 818 – do výstupní brány); hlídka 30 mincí (≈ 340 dní ×
    `CARAVAN_DAY_COINS` 0,088) dřív jen otáčela (0 zaplaceno / 14 otočeno za 2 roky), teď 56 / 7,
    100 mincí 0 / 14 → 6 / 56 (karavany na cestě mají plán z vjezdu, mýto poznají až na místě);
    mor karavany (`PLAGUE.carryDays` 30 dní) nese ≈ 6 map místo 30; krok světa 3 → 10 ms na den.
  - **Měšec** (plán kupecké ekonomiky 2026-12-06 – Úloha 2b, Rozhodnutí plánu 4, 5, 7, 12 a 13;
    markets.md – Kupecká karavana, body 2–4 – Martin 6. 12. 2026: „Ano takhle to zní dobře“, „Ano,
    rozděl měšec na zastávky“; `application/caravan-trade.ts`): karavana vjede s
    `MerchantCaravan.purse` = `caravanPurse()` (`trade/caravan-purse.ts` – ⌊Σ `MERCHANTS.wants` ×
    výchozí cena × `CARAVANS.loadKg` ÷ Σ seznam × `carryKg`⌋; nosnost 4 čtyřkoláky × 800 kg + 8 lidí
    × 25 kg = 3 400 kg, seznam 484 kg → **3 360 mincí**) a prázdným nákladem `cargo`. **Díl
    zastávky:** zastávka = ves s tržním dnem (mapa se dvěma vsemi jsou dvě); `stop` dá každé
    `stopShare(purse, před karavanou)` = ⌊mince v ruce ÷ zastávky před karavanou včetně této⌋ – vsi
    mapy s tržním dnem a `stopsAfter` (vsi se stezkou na zbytku plánu po výstupní bránu bez vsí
    s morem, o kterém kupci vědí – `stopsOn`; součty od každé mapy jednou na plán a stav paměti
    moru, `planCellsOf`) – do zápisu `merchants-arrive` jako `trade: { coins }`, odečte ho z ruky
    a zapíše do `handed` (ves, den, mince). **Díl je jen mez** (oprava 7. 12. 2026 – Martin 7. 12.
    2026 k otočení na mýtě s mincemi u kupců: „tohle je hrozná píčovina“): kolik smí kupci ve vsi
    nejvýš utratit – mince dílu zůstávají v měšci zavázané. Měšec = `wholePurse(c)` = ruka
    (`purse`) + díly v `handed`; další díly jsou jen z ruky (měšec bez zavázaných). Poslední
    zastávka dostane celý zbytek ruky, prázdná ruka díl 0 (kupci přijedou, zbroj a víno prodají,
    nic nekoupí). Měšec 3 360 a 10 zastávek: dvě vsi první mapy po 336, v ruce 2 688, měšec dál
    3 360. **Vyúčtování** na začátku kroku (`stepCaravans` před během dní –
    fakta z okamžiku kroku, `CaravanMapVillage.ledger` ze souhrnu): `settleHanded` pokryje
    nevyúčtované díly vsi nejstarším zápisem `caravanLedger` téhož klíče s dnem odjezdu ≥ dni
    předání (všechny díly vsi do toho dne) – díly přestanou být zavázané, vrácené mince jdou do ruky
    (měšec ubude jen o utracené – díl − vrácené), vrácený náklad (`cargo`) a naložené
    (`loaded` – Náklad níž) do nákladu; `MerchantCaravan.settled` (den posledního použitého zápisu po vsích) brání, aby týž
    zápis pokryl díl předaný týž den, který ves zpracuje pozdě (návrh Clauda). Ves bez zápisu
    (spí, souhrn neplatné verze) díl drží – mince zůstávají zavázané, další díly jsou z menší
    ruky, mýto z nich zaplatit smí; vyúčtování po výjezdu karavany se zahodí (s karavanou odjede i měšec a náklad). Karavana
    z doby před měšcem dostane při prvním kroku plný měšec (`withPurse`, idempotentní); karavany
    jedoucí z doby před opravou převod nepotřebují (`purse` byla ruka i dřív). **Mýto z celého
    měšce** (`atToll` – `wholePurse`, i mince u kupců): má-li celý měšec méně mincí než mýto, otočí se
    jako za mýto dražší než objížďka (`decideAtToll` s mýtem `Infinity`); nemůže-li se otočit (bez
    jiné cesty, vyčerpaná otočení dne), zaplatí, co má – hlídkám v pořadí cesty (`tollShares`),
    hlídka bez mince zápis nedostane (návrh Clauda). Mýto ubere z ruky; sáhne-li na zavázané mince,
    je ruka záporná (dluh) – další díly 0, dokud dluh nesplatí vyúčtování (kterékoli vsi). Příklad:
    měšec 3 360, poslední ves dostane díl 3 360, hlídka hned za ní chce 15 – dřív se karavana
    s rukou 0 otočila, teď zaplatí (ruka −15, měšec 3 345); kupci utratí 6 – vyúčtování vrátí 3 354,
    ruka 3 339. Kupci, kteří utratí i mince, ze kterých se mýto zaplatilo (celý díl), nechají dluh –
    splatí ho vyúčtování další vsi, jinak odjede se karavanou (ves dílu neví, že mýto sáhlo na jeho
    mince – návrh Clauda).
  - **Náklad** (plán kupecké ekonomiky 2026-12-06 – Úloha 3b, Rozhodnutí plánu 9 a 10; markets.md –
    Kupecká karavana, body 2 a 5; `application/caravan-trade.ts`): `MerchantCaravan.cargo` – zboží
    seznamu v ruce karavany, `costs` – nákupní ceny v mincích za kg či kus. **Do nákladu** jde
    z vyúčtování jen naložené (`CaravanLedgerEntry.loaded` – zboží seznamu nad jídlo na cestu, i zlato
    a otroci) a vrácený náklad (`cargo`); obilí, seno, maso a víno a med na příděl kupci snědí (návrh
    Clauda – vyúčtování nese naložené zvlášť). Zápis bez `loaded` (z doby před Úlohou 3b) – zboží
    seznamu z `bought`; náklad z té doby (i s obilím) `withPurse` jednou zúží na zboží seznamu.
    **Nákupní cena** (`addLoaded`): průměr dosavadní ceny (náklad v ruce i u vsí, které nevyúčtovaly)
    a zaplaceného za naložené – `paid[g]` × naložené ÷ koupené (zbytek platby je jídlo na cestu);
    vrácený náklad cenu nemění. **Nosnost:** `caravanLoadKg(karavana)` = `CARAVANS.loadKg` +
    `CARAVANS.slaveCarryKg` (25 kg – `TRADE.porterKg`) za každého otroka v nákladu (Úloha 4,
    Rozhodnutí plánu 11), `freeLoadKg` = nosnost − váha nákladu v ruce − váha předaného nákladu − díly nosnosti
    předané vsím, které ještě nevyúčtovaly (návrh Clauda: díl spící vsi zůstává zabraný jako mince);
    `stop` dá každé vsi s tržním dnem díl `freeLoadKg ÷ zastávky před karavanou` (jako mince – 3 400 kg
    a 10 zastávek: 340 kg každé vsi první mapy). **Dělení nákladu:** na mapě s tržním dnem karavana
    předá celý náklad k prodeji vsím mapy (`splitCargo` – rovným dílem, kusové zboží po celých kusech,
    zbytek první vsi; otroci a zlato zůstanou karavaně – `isSellableCargo`, kupec je ve vsi nikdy
    nenabídne) s nákupními cenami (`handOutCargo`) – zápis `trade: { coins, cargo, costs, capacityKg }`,
    `CaravanHanded.cargo` a `capacityKg`; co ves neprodá, vrátí vyúčtováním. **Otroci karavany**
    (Úloha 4; markets.md – Kupecká karavana, bod 2): přibývají vyúčtováním (`loaded.slaves`), vsím
    se nepředávají a karavana je odveze ze světa; každý přidá nosnost (výš) a jí – má-li karavana
    otroky, zápis nese `trade.eaters` = `caravanEaters` (`CARAVANS.people` + otroci; bez otroků
    chybí). Karavana s 10 otroky: nosnost 3 650 kg, jedlíci 18. **Panel:**
    `CaravanOnCell.cargo` (náklad v ruce karavany, kladné položky; měšec ne) → `TravellerOnCell.cargo`
    → ikony zboží v panelu karavany (web-ui.md – Panel karavany). Testy `caravan-trade.test.ts`
    (nosnost, dělení nákladu, naložené a nákupní ceny), `step-caravans.test.ts` (náklad a díl
    nosnosti zastávky, součet dílů nosnosti), `caravans-on-cell.test.ts`, adaptér
    `caravan-repository.db.test.ts` (`loaded` ze souhrnu).
  - **Přeprodej** (markets.md – Rozhodnutí plánu kupecké ekonomiky, bod 16; Martin 7. 12. 2026:
    „Ať ho klidně nakoupí. Zrovna železo je skaldné“): náklad nese i zboží `CARAVANS.resaleGoods`
    (`withPurse` – `isCargoGood`), do nákladu přijde vyúčtováním (`loaded`) s nákupní cenou jako
    zboží seznamu a vsím se dělí `splitCargo`; co ve světě neprodá, odjede s karavanou. **Známé
    ceny:** `MapInfo.prices` (`knownPrices` – u živých vsí se stezkou ceny posledního zápisu
    vyúčtování s `prices`, i od jiné karavany), `CaravanRun.resaleAhead(c)` – nejvyšší cena po zboží
    ve vsích `stops` na mapách plánu za mapou karavany (`planPosition` + 1 po výstup) bez vsí, o jejichž
    moru kupci vědí; `stop` ji dá do zápisu jako `trade.resalePrices` (nic neznámo – chybí).
    Adaptér čte `prices` ze souhrnu (`ledgerOf`). Testy `caravan-trade.test.ts`,
    `step-caravans.test.ts` (přeprodej skladného zboží), `caravan-repository.db.test.ts`.
  - **Návrhy Clauda:** karavana čeká u brodu na kraji mapy (mýto a zastávka až po opadnutí vody);
    po otočení vjede zpět na mapu, kterou před chvílí projela, bez kontrol (mýto, brod, zastávka);
    nejvýš 8 otočení za den (pojistka proti přelévání tam a zpět – pak zaplatí či počká); první krok
    dopočte `CARAVAN_WARMUP_DAYS` (6 × 365 – nejdelší cesta prázdným světem 1 ≈ 5,3 roku) dní
    rozjezdu bez zápisů, mýt, povodní a dnů ve vsi (karavany, které by byly na cestě; svět spuštěný
    1. 1. 500 začíná dnem 0; rozjezd ≈ 0,4 s).
  - **Zápisy** (`caravanPostRef`): `ref` = `<klíč karavany>:<x,y>:<id vsi>:<druh>:<den>` – zastávka
    karavany na mapě; platba či otočení `<klíč karavany>:<x,y>:<klíč hlídky>:<druh>:<den>` (víc hlídek
    jedné vsi na mapě; den – otočená karavana projede mapu podruhé a platí znovu, stejný `ref` by
    platbu zahodil a mince z měšce by zmizely – CR 16. 12. 2026); zápisy jdou do schránek před uložením světa (pád mezi nimi den zopakuje se
    stejnými `ref`). Den zápisu = den vjezdu (schránka ho posune na nespočítaný den vsi). Těla
    `merchants-arrive`, `toll-paid`, `caravan-turned` v `core/inbox.ts` (`caravanMerchantsArrive`,
    `tollPaid`, `caravanTurned` v `trade/merchants.ts`).
  - **Úložiště** (`packages/db/src/schema/merchant-caravan.ts`, migrace 0055, adaptér
    `createCaravanRepository`): `merchant_caravan` (klíč, celý stav jako jsonb), `caravan_world`
    (jeden řádek – `day`, `started_day` = den prvního kroku, od něj vsi kupce ze schránky –
    Rozhodnutí plánu 11), `caravan_toll` (políčko, `coins`, `seen_day`); `caravan_plague` (společná
    paměť kupců o moru, migrace 0057) zrušila migrace 0065 – o moru ví každá karavana ve svých
    zprávách (news.md – Mor, bod 4). `saveDay`
    v jedné transakci
    se zamčeným řádkem `caravan_world` – krok, který načetl jiný den (souběh dvou workerů), nic
    nezapíše (`raced`). Fakta map `maps()` jedním dotazem `settlement` ⋈ `village` (aktivní sídla
    s políčkem; ze souhrnu jen `caravanFacts`, `plague` a `caravanLedger` uložené verze – vyúčtování
    jen pole a v něm zápisy platného tvaru, `ledgerOf`). Karavana (jsonb) nese i `purse`, `cargo`,
    `handed` a `settled` – migrace není potřeba.
  - **Krajina pro potok a hlídky** (`packages/server/src/caravan-landscapes.ts` – `createCaravanLandscapes`):
    sídlo ze sdílené mezipaměti krajin, prázdná mapa `emptyCellTerrain` (krajina bez vrstvy
    překážek, `application/cell-landscape.ts`).
  - **Vyprávění kupců** – zastávka zapíše rodům vsí zprávy o mapách cesty karavany až po uložení
    světa (`recordMerchantTales`; world.md – Popis světa, Vyprávění kupců).
  - **Zisk zastávek** (markets.md – Mýto a cesty karavan, Zisk karavany; Martin 7. 12. 2026:
    „karavana by měla počítat svoje náklady a zisky“): `caravanStopGain(ledger)`
    (`application/caravan-trade.ts`) – průměr za návštěvu (zápis vyúčtování) mincí zaplacených za
    naložené zboží seznamu (`loadedOf`, `loadedPaid` – jako nákupní cena nákladu `addLoaded`; zboží
    na přeprodej ne – vydělá na rozdílu cen ve světě, návrh Clauda) ze
    souhrnu vsi (`CaravanMapVillage.ledger`, ves drží `CARAVANS.ledgerDays`); bez vyúčtování 0.
    `MapInfo.gains` (`stopGains` – živé vsi se stezkou), `CaravanRun.gainOn` – Σ přes vsi
    `stops`, o jejichž moru kupci nevědí; pohled `live` ho nese pro plán při vjezdu, `viewOf(c)`
    pro mýto a brod bez vsí, kde karavana na této cestě už nakoupila (`handed`, `settled` – návrh
    Clauda). Bez vyúčtování přesně dřívější trasy a rozhodnutí; adaptér ani migrace beze změny.
  - **Mor** (plán nákaz 2026-12-04 – Rozhodnutí plánu 3 a 9, Úloha 6; village-contagion.md –
    Nositelé moru): v roce vlny nese čtvrtina karavan mor 30 dní od vjezdu
    (`MerchantCaravan.plagueUntil`, zápis `merchants-arrive` s `plague`); ve vsi s morem (souhrn
    `VillageDigest.plague`, `CaravanMapVillage.plague`) se karavana nakazí. O moru ví každá karavana
    jen sama (news.md – Mor, bod 4; plán zpráv – Úloha 6): vidí ho ve vsích mapy, kde zastavuje
    (`caravanSeesPlague` – i konec moru, o kterém věděla), a říká ho v dalších vsích s tržním dnem
    (`caravanAtStop` – zprávy karavany); ve vsi, o jejímž moru ví, tržní den nedělá (ani
    nevypráví), mýto platí dál; po konci moru tam zastaví (village-contagion.md – Nositelé moru).
  - **Měření** 4. 12. 2026 (seed 500 001, rok po rozjezdu, prázdný svět, skript ve scratchpadu):
    rozjezd 70 ms; den bez krajiny medián 1,8 ms (p90 2,4, max 7,8); den s krajinou kvůli potoku
    60 dní v roce, medián 194 ms, max 703 ms (6 map); 111 krajin prázdných map za rok, ≈ 117 ms na
    mapu; naráz na cestě 66–69 karavan. **S hlídkami** 5. 12. 2026 (týž svět, rok po dnech, stará
    a nová verze střídavě): den bez krajiny bez hlídek 2,0–2,1 ms jako dřív (p90 ≈ 2,7);
    s jednou hlídkou (poplatek 1) na nejrušnější mapě uprostřed spojení (30 karavan za rok) den
    bez krajiny 2,0 ms, navíc 22 dní s krajinou prázdné mapy hlídky (medián ≈ 130 ms – krajina
    a osa stezky jednou za krok), 28 zaplacených mýt. Registr v DB (`onCells` ≈ 3 000 map grafu,
    prázdná tabulka) ≈ 2 ms (řetěz `or` byl ≈ 60 ms – proto `unnest`).
  - Testy `application/__tests__/step-caravans.test.ts` (i měšec – díly, vyúčtování, spící ves,
    prázdný měšec, karavana bez měšce, mýto z měšce, mýto hned za poslední zastávkou z mincí u kupců,
    otočení jen bez mýta z celého měšce, vyúčtování po mýtu, menší další díl a vcelku = po
    kouscích, součet dílů a mýta po pádu kroku),
    `caravan-trade.test.ts`, `trade/__tests__/caravan-purse.test.ts` a `step-caravans-plague.test.ts` (svět
    v paměti `in-memory-caravans.ts`, mýto hlídkou přes celou mapu – `testPatrol` v
    `in-memory-patrols.ts`), `step-caravans-patrol.test.ts` (osa stezky `caravanMapPath`, hlídka
    na stezce vybere poplatek, drahá hlídka – otočení, mimo dohled nic, dvě hlídky – každá svůj
    poplatek a rozhoduje součet, poplatek 0 nic, paměť součtu a zapomenutí po odchodu hlídek),
    `packages/db/src/adapters/__tests__/caravan-repository.db.test.ts`; pomalý
    `caravans-years.test.ts` – tři vsi zlatého otisku po dva roky se světem karavan a poštou po
    každém dni (mýto hlídky vsi T, otočení, povodeň u brodu a most, mince světa – i díly měšců
    a vyúčtování ze stavu vsí, po kouscích – markets.md, Co se ověří). Testy trhu s kupci z karavan
    (`market-merchants-years`, `-slaves-years`, `-gold-years` – `caravanMerchantEvents`) dostávají
    zápisy bez dílu – hlídají kupce s měšcem bez dna (návrh Clauda).
  - **Ve scéně** – kde karavana teď je (`caravansOnCell`, `application/caravans-on-cell.ts`) a jak
    jde po mapě vsi: [scene-village.md](scene-village.md) – Karavany kupců ve scéně.

- **Mýto** (markets.md – Mýto a cesty karavan; plán mostů 2026-12-04 – Úloha 3, rozhodnutí 3 a 7;
  patrols.md – Rozhodnutí plánu 6, plán 2026-12-05-patrols – Úlohy 4 a 5). **Vybírají ho jen
  hlídky** (journey.md – Hlídky): krok světa karavan (`stepCaravans`,
  `StepCaravansDeps.patrols`) přečte jednou za krok registr na mapách spojení grafu karavan
  (`onCells` – `caravanRoadCells`, jednou na seed) a nechá jen hlídky s poplatkem v blokovaném směru
  (`tollPatrols`). Na mapě s nimi karavana jede po ose stezky od strany předchozí mapy ke straně
  další (`caravanMapPath` v `domain/war/patrol-path.ts`; předchozí a další mapa podle plánu –
  `CaravanRun.neighbours`; krajina přes `cellLandscape` jen pro mapu s hlídkou, jednou za krok –
  počítá se do `landscapes`), hlídky v dohledu najde `patrolPasses` a poplatek dá
  `patrolVerdict(pass, null)` (karavana je cizí všem). Fakta map (`CaravanMapFacts`, `CaravanMapRow`,
  `maps()`) mýto ani vybírající ves nenesou; trasa zná mýto jen z paměti kupců (`knownToll`).
  Mapa světa pro dev (`devWorldMap`) ukazuje mýto, jak ho znají kupci (`knownTolls`). Mýto sídla
  (sloupec settlement.toll_coins, které hráč nastavoval šipkami v panelu úseku stezky) zrušila
  Úloha 5 – migrace `0059_drop_settlement_toll.sql`; mýto už určuje jen poplatek hlídky.
  `CARAVANS` (`people` 8, `animals` 8, `perYear` 100) v `rules/rules-merchants.ts`;
  `PREMIUM_VALUE.caravan` je pryč, `CARAVAN_DAY_KG` (`landscape/premium/value.ts`) bere lidi
  a zvířata z `CARAVANS` (hodnota beze změny ≈ 7,9 kg).
  Zaplacené mýto přijde vsi hlídky zápisem schránky `toll-paid`
  (`tollPaid` v `trade/merchants.ts`): mince přibudou vsi (vznikají – měšec kupců bez dna) a mýtu
  roku `VillageState.toll` (`{ year, coins, paid, turned }`, nový rok od nuly); otočení
  `caravan-turned` (`caravanTurned`) jen zvýší `turned`. Kronika `toll-paid` / `caravan-turned`
  (`coins`) jen za první v herním roce. Týž zápis `toll-paid` (tělo pošty `MarketMailBody`) posílá
  z odchozí schránky výprava na trh a zásilka, které hlídce zaplatily (Výprava na trh – U hlídek;
  vassalage.md – Zásilky, U hlídek), a výprava pěšky (journey.md – Hlídky, Chůze) – ta domovské
  vsi mince ubere zápisem `toll-spent` (`tollSpent`, nejvýš na 0) a `toll-paid` s tím, co ubylo,
  pak pošle domovská ves (`to`).
  Testy `rules/__tests__/rules-merchants.test.ts`, `caravans-years.test.ts`.
- **Mýto u cesty** (patrols.md – Rozhraní hlídky; Martin 6. 12. 2026: „Ty mýtné statistiky patří
  k cestě, ne k hlídce.“): zápisy `toll-paid` a `caravan-turned` nesou místo hlídky `at`
  (`TollPlace` – mapa `cell` a bod `x`, `z`; `tollPlaceOf(point)` v `war/patrol-types.ts`) – posílá
  ho svět karavan (`atToll` ve `step-caravans.ts`), výprava pěšky (`payTolls` v
  `war/journey-patrol-pass.ts`) i výprava na trh a zásilka (`RoutePatrol.at` → `RouteTollPaid.at`
  v `war/patrol-route.ts` → `payRouteTolls`). `tollPaid` / `caravanTurned` ho přičtou i místu v mýtu
  roku – `VillageToll.places` (`TollPlaceYear` – `coins`, `paid`, `turned`; `withTollPlace`): víc
  hlídek na témž místě jde do jednoho souhrnu, konec hlídky ho nesmaže, nový rok začne bez míst.
  Volitelné – zápisy bez `at` (uložené před 6. 12. 2026, plán výpravy bez `at`) jdou jen do čísel
  vsi; převod ani migrace DB nejsou potřeba. Panel cesty: `roadTolls(state, day, cell)`
  (`lib/village-view-roads.ts`) přičte místa na mapě vsi (`VillageViewContext.cell` = `mapCell`
  z `lib/village.ts`) nejbližšímu živému úseku pevné cesty do 12 m od osy (`TOLL_ROAD_REACH_M`),
  `roadViews` sečte úseky cesty hráče do `VillageRoad.toll` (bez mýta chybí; místo mimo pevné cesty
  – pěšina, stezka bez cesty, cizí mapa – se v panelu cesty neukáže). Rozhraní: web-ui.md – Panel
  hlídky, Mýto u cesty. Testy `trade/__tests__/toll-places.test.ts`, `lib/__tests__/road-toll.test.ts`.

- **Nástroje a dřevěné nářadí** (markets.md – Rozhodnutí plánu 3, bod 4): `TradeGood` += `tools` /
  `woodTools` (`TRADE_GOODS` za keramikou – i pořadí zápočtu), hodnoty v `TRADE_GOOD_VALUES` 60
  a 2 kg obilí za kg, nesou se kg za kg (obnovená `CRAFT_BUYING.toolsValueKg` a
  `woodToolsValueKg`). Zásoba `villageGoodStock`: celé kg vybavení domácností
  (`toolEquipmentKg`) a zásoby tesaře (`crafts.woodToolsKg`); `addGood` koupené nástroje přidá
  rovnou do vybavení a prodané z něj ubere, dřevěné nářadí do `crafts.woodToolsKg` – obojí nikdy
  pod 0. Názvy a ikony `tools` a `wood-tools` jako v panelu dílny (`TRADE_GOOD_NAMES`).

- **Vozy na trhu** (markets.md – Rozhodnutí plánu 3, bod 4): `TradeGood` += `twoWheelCarts` /
  `fourWheelCarts` (`CartGood`, `CART_GOODS` za dřevěným nářadím – i pořadí zápočtu, kusové
  `PIECE_GOODS`; `cartGoodKind` – druh vozu), hodnoty v `TRADE_GOOD_VALUES` 288 a 576 kg obilí za
  kus (obnovená cena vozu u tesaře souseda `cartValueKg` @ b4f8dadc – práce tesaře, klády
  a kování), nese se 0 – vůz táhnou voli. Zásoba `villageGoodStock` = volné vozy druhu
  (`idleCartsOf` – mimo `cartsAway`: výpravy, nákupy i vůz na cestě pro kování, v pořadí id);
  `addGood` po celých vozech (bez záznamu stáří nový `addCart`); na trhu jdou vozy po kusech
  `MarketCart` se `builtDay` (`takeCarts` → `MarketArrival.carts` → `MarketVisitor.carts`,
  `boughtCarts` → `MarketResult.carts` → `addMarketCarts`): kupující dostane stáří prodejce, neprodaný
  vůz se vrátí stejně starý. Prodá se nejmladší volný vůz druhu (`removeIdleCart` – nejvyšší id;
  poslední vůz vsi smaže `carts`) a jeho id se znovu nepoužije (`VillageState.nextCartId`). Co
  ves nabízí a shání: Trh – co ves nabízí a shání výš; voli pro koupený vůz a prodaný vůz ve
  výpravě: Výprava na trh výš. Názvy Dvoukoláky / Čtyřkoláky s ikonou `cart`
  (`TRADE_GOOD_NAMES`).

- **Obilí za výrobky** (markets.md – Rozhodnutí plánu 3, bod 5; Martin 24. 11. 2026: „Ano,
  řemeslník bere obilí vždy“; `trade/craft-orders.ts`): zápočet řemeslníků – první ze dvou
  zápočtů `marketDay`, ve kterém řemeslníci hostitele prodávají výrobky jen za obilí a luštěniny.
  `craftStance(state, stance, visitors, prices)` – co v něm hostitel nabízí: výrobky dílen
  `ORDER_GOODS` (`goods.ts` – keramika, nástroje, dřevěné nářadí, vozy, hřivny) ze `stance.offer`,
  jejichž řemeslník ve vsi pracuje (`ownCraftsmanWorks(state, ORDER_CRAFT[g])` – `ORDER_CRAFT`
  je jediná mapa řemesel výrobků, `PRODUCT_CRAFT` je z ní); a co shání: hodnota V = Σ min(nabídka,
  Σ co výpravy shánějí) × cena trhu (`priceOf`), obilí za min(V, obilí výprav), pak luštěniny za
  zbytek V nejvýš do luštěnin výprav (kg přes cenu trhu). Null – řemeslníci nemají co prodat nebo
  výpravy čím zaplatit – a zápočet se přeskočí. `stance` se nemění. `craftParties(hostKey, craft,
visitors)` – strany: hostitel a výpravy podle příjezdu, každá nabízí jen obilí a luštěniny, které
  veze, a shání jen výrobky z nabídky řemeslníků. Zápočet je vyrovnaný, takže hostitel obilí koupí
  nejvýš za hodnotu výrobků, které ten den prodá, a nic jiného za ně neprodá (dobytek, koně,
  klády); dnešní zápočet potom beze změny se zbytkem zboží – obilí v něm hostitel shání jen podle
  výpočtu potřeby, výrobky, které mu zbyly, smí prodat i za to, co sám shání. Výprava, která chce
  krávu, ji tak za obilí nekoupí, i když jiná výprava kupuje nástroje.

- **Zakázky** (markets.md – Rozhodnutí plánu 3, bod 6; Martin 22. 11. 2026: „Řemeslníkovi je
  jedno, kdo mu platí za výrobky“; `trade/craft-orders.ts`, typy `CraftOrder`, `PlacedOrder`,
  `OrderReady`, `OrderGood` v `types-market.ts`). Zakázka se zapíše při odjezdu výpravy a platí se
  až při vyzvednutí – zápočet bez mincí nezná dluh ani platbu předem (odchylka od neighbours.md –
  Pravidla 6). Žádný převod stavu – chybějící seznamy jsou prázdné.
  - **Hostitel** (`VillageMarket.orders?`): `recordOrders(state, day, visitor, hostWants)`
    v `departVisitors` – seznam výpravy nahradí zakázky její vsi (novější zakázka téže vsi a zboží
    starou nahradí): výrobek `ORDER_GOODS`, který má výprava ještě na seznamu, s pracujícím
    řemeslníkem, když výprava pořád veze obilí nebo luštěniny, mince (Rozhodnutí plánu 4, bod 4 –
    řemeslník je bere v mincovní fázi, až po zápočtech) nebo něco, co hostitel po dnešním
    zápočtu shání (`goodsLeft`), zapíše `CraftOrder` { `villageId` kupujícího, `name`, `good`,
    `amount`, `day` } a zapsané jdou do `MarketResult.ordered`; výrobek ze seznamu, který se
    nezapíše (koupený, bez řemeslníka, bez platby, vyzvednutý), starou zakázku smaže – zakázku tak
    obě vsi vedou stejně (návrh Clauda; Kupující níž). `reduceOrder(state, visitor, good, amount)`
    v `settleTrades` zakázku o prodané zmenší, na nule smaže; vyzvednutí hotové zakázky
    (`readyDay`) ji uzavře celou – i se zbytkem z opotřebení od ohlášení – a zboží jde do
    `MarketVisitor.pickedUp`, takže ho `recordOrders` té výpravě znovu nezapíše (ani při pobytu přes
    víc dní) a zakázka na gramy nevznikne. `liveOrders` – bez vypršelých (`day − order.day > MARKET.orderDays`, 365 – technická mez, ne
    pravidlo: stav hostitele nesmí růst donekonečna), `orderTargets` – součty živých zakázek po
    zboží (i ohlášených, dokud je kupující nevyzvedne), podle nich řemeslníci vyrábějí navíc
    (village-crafts.md – Výroba na zakázku).
  - **Ohlášení:** `fillOrders(state, day)` – krok dne po práci, před opotřebením
    (`wearCraftStocks` zásobu nad potřebou ubírá; village-core.md – Pořadí práce dne); ves bez
    zakázek nic. Vypršelé zakázky smaže; nabídka výrobků dílen `craftOffer` (vlastní potřeba bez
    zakázek, táž jako v `marketStance`, jen bez výhledu správce) se rozdělí postupně podle `day`,
    pak `villageId` – ohlášená zakázka si svůj díl drží. Pokrytá
    zakázka dostane `readyDay` a do `outbox` jde zpráva bez nákladu `order-ready` (`OrderReady` –
    hostitel, zboží, množství) na den `day + 1 + messengerDays(state, target)` (posel běží – Výprava
    na trh – Posel běží; cíl z okolí `nearbyLeg`, kupující mimo okolí jako sousední mapa), `ref` `order:<hostitel>:<kupec>:<zboží>:<den zakázky>`. Bez
    okolí (`nearby.self`) se neohlašuje. Hotové kusy jsou na prodej komukoli.
  - **Kupující** (`VillageState.orders?`, `PlacedOrder` se `status`): `rememberOrders` v
    `applyMarketResult` – objednané (`ordered`) → `open` s množstvím hostitele, i když výprava část
    koupila (má přednost); koupené bez `ordered` zakázku u té vsi smaže (koupila, co chtěla, nebo
    vyzvedla hotovou zakázku – hostitel ji uzavřel taky); ze seznamu výpravy nekoupené
    a neobjednané → `refused`. Výsledek zaniklého hostitele (`returned`) nic neodmítne a zakázky
    u něj smaže (zanikly s ním – nežijí rok); vypršelé zmizí. `markOrderReady` – událost
    schránky `order-ready`: otevřená zakázka → `ready` a kronika `order-ready` { `villageName`,
    `villageId`, `good` } (web zatím „Zakázka ve vsi … je hotová.“); bez otevřené zakázky nic.
    `placedOrder(state, day, good)` – živá otevřená nebo hotová zakázka na zboží, jinak null;
    `readyOrders(state, day)` – živé hotové zakázky; `orderRefused(state, day, villageId, good)` –
    ves zakázku na zboží nevzala (živé `refused` – vesničané tam to zboží rok nehledají).

- **Vesničané na trhu** (markets.md – Pravidla 9, Rozhodnutí plánu 3, bod 7; Martin 22. 11. 2026
  – vesničané na trh pro nástroje, keramiku a osivo: „Ano“; Martin 24. 11. 2026 – řemeslník bere
  obilí vždy; `trade/villager-trips.ts`). Krok dne `villagerTripsDay(state, day, coverage)` hned za
  `seedReserveDay` (village-core.md – Pořadí práce dne) – **bez okolí (`nearby`) nic**, cíle jen
  z okolí (`nearestWith` – ves, o jejímž řemeslníkovi ves ví ze zprávy na pivo; `nearestNearby`;
  `nearbyTarget`). Rozhoduje jen ze stavu vsi a dne – po kouscích dopočtu stejně. V pořadí:
  - **Hotová zakázka** (`readyOrders` – `order-ready` přišla ráno): výprava pro ni týž den
    (vyrazí zítra, `departDay`), `wants` = zakázka, platba z přebytku; po odjezdu je zakázka zase
    `open` do výsledku (`rememberOrders`).
  - **15. 11.** (`CRAFT_BUYING.day`): `planVillagerPurchases(state, day, coverage)` – port
    `planPurchases` @ b4f8dadc (stav nemění; `VillagerPurchase` { `good`, `villageId`, `amount`,
    `pay`, `savedManDays`, `costManDays`, `worthIt` }): nástroje, keramika, dřevěné nářadí (bez
    vlastního pracujícího řemeslníka `ORDER_CRAFT[g]`, bez živé zakázky `placedOrder`, chybí do
    `craftTargets` aspoň `CRAFT_BUYING.minKg`) a vůz (`missingCart`, bez tesaře, s volnými
    vycvičenými voly `cartOxen`, žádná výprava ho už neveze), cíl nejbližší ves s řemeslníkem
    kromě té, která zakázku nevzala (`nearestWith(state, craft, skip)` se `skip` =
    `orderRefused` – rok ji vynechá a jede k další, Rozhodnutí plánu 3, bod 6).
    Cena v kg obilí = cena trhu cíle ze zprávy × `MARKET.grainKgPerCoin`, bez ní
    `TRADE_GOOD_VALUES`; platba obilím a luštěninami z `paymentPool` (`pay` – ceny cíle);
    náklad = práce platby + nosiči `marketCrew` × dny výpravy (2 × cesta tempem výprav – úseky
    `marketTargetStages` k vsi okolí, na den v paměti `TripDay.stages` – + pobyt). Koupí se
    nejvýš, co výprava unese (`marketCarryKg` volných dospělých a dopravních vozů – dřívější
    `carryKg`, víc ves koupí příště), a jen co ušetří víc práce, než stojí; z jednoho přebytku
    napřed nejlepší poměr ušetřené práce k ceně.
  - **1. 9. a 1. 3.** (`SEED_RESERVE.days`): osivo `seedShortKg` od `SEED_RESERVE.minKg` u
    nejbližší vsi okolí za hřivny a krávy; seznam je obilí v hodnotě platby, osivem je z něj
    chybějící osivo (`MarketTrip.seedKg` – výsledek ho zapíše do rezervy osiva;
    village-fields.md – Osivo – nákup na trhu).
  - **15. 11. hřivny kováře** (`smithBarsTrip`; Martin 4. 12. 2026: kovář „se může rozhodnout, že
    je pro něj výhodnější nakoupit hřivny od jiného kováře nebo od kupce“): ve vsi pracuje kovář,
    chybí mu `smithBarsTargetKg − ironBarsKg` od `CRAFT_BUYING.minKg`, hřivny neveze výprava
    vesničanů a nečeká se na zakázku hřiven u vsi okolí → `wants.ironBars` u nejbližší vsi
    s kovářem kromě té, která zakázku nevzala, a té, která u vsi sama hřivny objednala
    (`liveOrders` – dvě kovárny by si tavily navzájem). Koupí se, co zaplatí přebytek a unese
    výprava, jen když ušetřená práce `kg × barsSavedManDaysPerKg(smithOreFactor(state))`
    (iron-rates.ts – tavba, překování, uhlí `CRAFT_PRODUCTION.charcoalKgPerManDay`, ruda
    `SMITH_SUPPLY.oreKgPerManDay`; bahenní ruda ≈ 11,2 čd na kg, krevel ≈ 6,1 čd – kovář na
    krevelu tak hřivny nekupuje) je víc než práce platby a nosičů. Bez opakování (`villagersRetry` ne).
  - **Kdykoli kování vozu** (`cartIronTrip`; Martin 4. 12. 2026: „Hřivna je polotovar. Kování na
    vůz vyrábí kovář“): vozy čekají na kování (`cartIronShortKg` v cart-iron.ts – kování vozů bez
    `ironTrip` minus hotové kování doma `crafts.cartIronKg` a na cestě `MarketTrip.cartIronKg`),
    ves nemá pracujícího kováře, žádná výprava vesničanů nástroje neveze a nečeká se na zakázku
    nástrojů → `wants.tools` = chybějící kování u nejbližší vsi s kovářem (kromě té, která zakázku
    nevzala), platba z přebytku. Kování je železný výrobek kováře – na trhu jako nástroje (cena
    nástrojů, zakázka u kováře, který ho vyrobí ze svých hřiven); hřivny se na kování nekupují.
    Při odjezdu nese každá výprava dne s nástroji napřed chybějící kování (`cartIronKg` v
    `departMarketInPlace` – jen bez pracujícího kováře, i výprava 15. 11. a vyzvednutí zakázky);
    výsledek (`applyMarketResult`) dá `min(koupené nástroje, cartIronKg)` do `crafts.cartIronKg`
    místo do vybavení a vůz dokončí `cartIronDay`.
  - **Hroty pro lukaře** (`arrowheadTrip`; [archery.md](../design/archery.md) – Hroty, plán luku –
    Úloha 9): jako kování vozu – `arrowheadsShort` (crafts/arrowheads.ts: hroty, které lukař
    potřebuje na šípy do potřeby, bez hrotů v dílně `crafts.arrowheads` a na cestě
    `MarketTrip.arrowheads`), ves bez pracujícího kováře, žádná výprava s nástroji ani zakázka →
    `wants.tools` = `arrowheadKg` (8 g železa na hrot) u nejbližší vsi s kovářem, platba z
    přebytku. `villagerTripsDay` nese hroty po kování vozů (`arrowheads` v `departMarketInPlace`),
    `applyMarketResult` dá celé kusy (`arrowheadsInKg`) do `crafts.arrowheads` místo do vybavení.
    Bez kováře v okolí se nekupuje nic – lukař dělá jen luky (`no-heads`).
  - **Luky a svazky od lukaře souseda** (`bowyerTrip`; [archery.md](../design/archery.md) – Pravidla
    6.22, plán luku – Úloha 11): 15. 11. (`CRAFT_BUYING.day`), ves bez pracujícího lukaře, chybí-li jí
    luky nebo šípy do potřeby (`bowyerNeeds` mínus `arms`; svazek = `ARROWS_PER_BUNDLE` = 24 šípů,
    nahoru) → `wants.bows` a `wants.arrowBundles` u nejbližší vsi s lukařem ze zprávy (kromě té, která
    zakázku nevzala – `craftsmanFor`), platba z přebytku (`buyWith`) obilím; nic se nekupuje, veze-li
    totéž výprava vesničanů nebo čeká zakázka (`nearbyOrder`). Podle potřeby, ne podle ušetřené práce
    (luk práci neušetří). Soused je prodá z nabídky `craftOffer`, jinak jde zakázka (Zakázky řemeslníků).
  - **Mince neutrácejí** (Rozhodnutí plánu 4, bod 4; Martin 25. 11. 2026: „Mince utrácí jen
    vojvoda/správce“): `PaymentPool`, `payValues`, `pay`, `buyWith` ani `seedTrip` mince neznají –
    platí se obilím a luštěninami, osivo hřivnami a krávami, i když má ves mincí dost.
    `priceKg(state, villageId, 'coins')` (`MARKET.grainKgPerCoin` ÷ hladina cíle `VillageNews.level`,
    chybí = 1) čte jen správce (village-steward.md – Správce na trhu).
  - **Lidé a vozy dne se dělí:** výprava dne (`Haul`) vznikne až s prvním nákupem a pamatuje si
    nosiče a dopravní vozy (`shareCrews` – v pořadí výprav každá vezme `marketCrew` ze zbytku
    vozů). Kolik další nákup unese, počítá `spaceFor` z volných dospělých a dopravních vozů bez
    nosičů a vozů ostatních výprav dne (`marketCarryKg` − co výprava už nese).
  - **Odjezd:** co jde do jedné vsi, jede jednou výpravou (`departMarketInPlace`, pobyt
    `MARKET.minStayDays`, `by: 'villagers'`, osivo `seedKg`), výpravy v pořadí přijetí nákupů
    (zakázky, výrobky od nejlepšího, hřivny kováře, osivo, kování) – každá další počítá s lidmi a vozy, které
    zbyly. Odmítne-li výpravu `planMarketTrip` (lidé, voli, konec světa), ten den nejede.
  - **Nezbudou-li lidé, vozy ani místo:** nákup s pevným dnem (výrobek a vůz 15. 11., osivo), na
    který nezbylo na nejmenší nákup, protože lidi a vozy mají jiné výpravy dne, výpravy na cestě
    nebo místo zabral dřívější nákup téže výpravy (`Space.held` – i `taken`), nebo jehož výprava
    neprošla kontrolou, a výrobek, který výprava koupí jen zčásti, protože víc neunese (`limited`),
    vesničané zkusí znovu (`VillageTrade.villagersRetry` { `day`, `goods`: `VillagerRetry`[] } –
    `tools`, `pottery`, `woodTools`, `cart`, `seed`; `takeRetry` ho ráno smaže, nesplněná paměť se
    sloučí) – nepropadne na rok, víc ves koupí příští cestou. Den pokusu (`retryDay`): den před
    návratem první výpravy na trh, jejíž lidé jsou zítra pryč (výprava vyrazí v den jejich návratu),
    jinak zítra – opakování neodvede zbylé jednoho dva dospělé. Výrobek a osivo, které veze výprava
    vesničanů na cestě, čekají na její výsledek (`'blocked'`, `seedOnTheWay`) – znovu se nekupují.
    Zbytek osiva jede další cestou, jen když místo vzaly dnešní nákupy (`taken`) – výprava, kterou
    omezila jen nosnost vsi, se neopakuje (hostitel ji mohl odmítnout). Zakázka (zůstane `ready`)
    a hřivny se zkoušejí každý den samy. Rozhodují jen zakázky u vsí okolí (`nearbyOrder`) – zakázka
    u vsi mimo okolí (zaniklý hostitel, výprava hráče či správce do vzdálené vsi) nákup neblokuje
    (plán 3, závěrečná kontrola I1 a Minor 1).
  - **Vozy a voli** výpravy vesničanů, odeslané v kroku dne před prací, ten den ještě pracují doma
    a pryč jsou ode dne odjezdu (`startedDay`) – jako u výpravy hráče: `cartsAway` / `oxenAway`
    s dnem práce (`workDay`) počítají jen výpravy, které už vyrazily (`departedBy`), práce dne
    bere `cartFleetToday` a `ploughPairsHome` (`oxenAtWork`); bez dne (plán další výpravy,
    `tradeHomeCarts`, `oxenHome`) jsou pryč všechny.
  - **Po řece** (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo – Úloha 10a): výpravy dne
    dělí lidi, vozy i čluny (`shareCrews` – `marketTransport` v pořadí výprav jako při odjezdu).
    Nákup, který do člunu jde (`spaceFor(…, boatable)` – výrobky a hřivny, ne vůz ani osivo
    s krávami), unese i čluny, které zbyly (po `BOATS.loadKg` s `BOATS.crew` lidmi), jen do vsi
    okolí na řece, kam se člun nevrátí později než pěšky (`boatReaches`), a když výprava do ní veze
    jen zboží do člunu – s tolika nákladem pak odjede člunem. Cena nákupu počítá posádku a dny
    z `marketTransport` – nákup u řemeslníka po řece je levnější. Bez člunů beze změny.

- **Dobytek ve třech druzích** (trade.md – Dobytek ve třech druzích; Martin 20. 10. 2026: „s
  dobytkem by také mělo jít obchodovat. Představuju si tři kategorie - krávy, mladé voly (musí se
  vycvičit) a vycvičené voly“; `cattle-trade.ts`): `CattleGood` = `cows` / `youngOxen` /
  `trainedOxen` (`CATTLE_GOODS`, `isCattleGood`) místo `cattle`; hodnoty 600 / 350 / 1 200 kg obilí
  (rešerše `research/2026-10-20-cattle-trade.md`). Dobytek z výpravy na cestě přijde
  v `finishExpeditions` – `addCattle` (krávy do stáda skotu, mladý vůl `oxTrainedDay` od příchodu,
  vycvičený se `CATTLE_TRADE.servedYears` 3 roky služby – `boughtOxTrainedDay`; kdo se do ohrad
  volů nevejde, do `looseOxen`). Co ves dá (zásilky vazalů – vassalage.md): `cattleForSale` /
  `removeCattle` (krávy bez chovného páru, mladí voli z výcviku – nejdelší výcvik napřed, vycvičení
  doma mimo posledních 2 let služby – nejstarší napřed); `villageGoodStock(state, good, day)`.
  Krávy a voli na cestě (`cowsComing`, `oxenComing`) jsou v `lastingOxen`, místech výcviku a seči;
  pár bez rádla dostane rádlo bez výcviku (`ardsWithoutTraining` v `trainTeamsWhenReady`). Dobytek
  jde po svých s honákem (`carriers`). Převod `withCattleKinds` (před `withoutForeignGoods`,
  v `updateVillage` i `advanceVillage`) přejmenuje `cattle` výprav a kroniky na krávy. Ikony
  `cow`, `young-ox` (menší světlejší vůl – `icons.py`) a `ox`; karavana – `SceneExpedition.cattle`,
  `CaravanColumn.animals` po dvou za vozy, kreslí `VillageLivestock` modelem krávy
  (`caravan-cattle.ts`).

- **Koně ve třech druzích** (horses.md – Nákup a prodej; Martin 23. 10. 2026: koně jako ostatní
  zvířata; čísla návrh Clauda; `horse-trade.ts`): `HorseGood` = `foals` | `mares` |
  `ridingHorses` (kusy, `HORSE_GOODS`, `isHorseGood`, `isLivestockGood` = dobytek nebo koně).
  Hodnoty `TRADE_GOOD_VALUES` 800 / 1 600 / 2 400 – jezdecký kůň má cenu **za kus** podle výcviku
  (`horseValueKg` = 2 400 + 1 200 × výcvik/100; platba koní nové ohrady, půjčky vazalů). Ves dá
  (`horsesForSale`, `horsesToSell`) jen koně bez jezdce: hříbata do 3 let (napřed nejstarší),
  klisny nad chovné (`horsesWanted.mares` nejmladších zůstane) a jezdecké koně – napřed nejméně
  vycvičené; bez koně s jezdcem zůstane nejlépe vycvičený hřebec (i bez klisny). Koně výpravy na
  cestě mají věk a výcvik uložené od odchodu (`TradeExpedition.horses?`, chybí = žádní);
  `finishExpeditions` je přidá (`addHorses` – do volných míst, přebytek do první ohrady koní, bez
  ohrady na maso). Doprava zásilek: honák na 4 koně (`TRADE.horsesPerDrover`). Web: názvy a ikony
  `foal`, `mare`, `horse` v `TRADE_GOOD_NAMES`; karavana koně nenese (`carries`).

- **Nákup osiva** (trade.md – Nákup osiva, fields.md – Osivo pro ves bez zásob): u smyšlených
  sousedů zrušen 23. 11. 2026 (markets.md – Pravidla 1) – 1. 9. a 1. 3. ves zapíše do kroniky,
  kolik chybí (`seedReserveDay` v `seed-reserve.ts`), a s okolím pro ně vesničané jedou na trh
  (Vesničané na trhu výš); podrobnosti village-fields.md – Osivo pro ves bez zásob.
- **Lidé – koho ves dá a kdo přijde** (trade.md – Výměna lidí; Martin 19. 10. 2026;
  `people-trade.ts`): výměna lidí se smyšlenými sousedy skončila s obchodní výpravou (markets.md –
  Pravidla 1); lidé jdou na trh (Lidé na trhu níž). Koho ves smí dát (trh, zásilky vazalů –
  vassalage.md), vybere `emigrantGroups` (`Emigrants` – rodiny
  podle `familiesOf`, pak svobodní muži, pak ženy 16–44 – `nextSingle`, z nejvíc přeplněného domu,
  ne dvorec, ne dědic – `unmarriedHeir` v `households.ts` –, ne rozpad domácnosti, ve vsi s rodem
  ne muž rodu ani manželka muže rodu – `keptByLine`, lord.md – Manželky; postupně, prefix stálý).
  **Muži a ženy zvlášť** (Martin 19. 10. 2026): `TradePeople` = `families`, `men`, `women`.
  Lidé z výpravy na cestě (`TradeExpedition.getPeople`, `ComingPeople`) přijdou
  v `finishExpeditions` – `settleNewcomers` podle `newcomerProfiles` (pohlaví a věk z losu ze seedu
  a id výpravy, věky `PEOPLE_TRADE` – stejně pro postavy ve scéně; výprava s `getPeople.adults`
  uložená dřív losuje pohlaví jako dřív; rodina do prázdného obydlí, jinak do domu s nejvíc místy
  mimo dvorec, svobodný do obydleného domu s nejvíc místy; kronika `newcomer`). Kdo s výpravou
  odešel, nese `TradeExpedition.givePeople` i s `members` (pohlaví a den narození pro postavy
  karavany). Ikony `resources/family.png`, `man.png`, `woman.png` zůstaly.
- **Lidé na trhu** (markets.md – Rozhodnutí plánu 3, bod 10; `trade/market-people.ts`): lidé jsou
  kusové zboží s cenou jako ostatní – `TradeGood` += `families`, `men`, `women` (`PeopleGood`,
  `PEOPLE_GOODS` na konci `TRADE_GOODS`, kusové `PIECE_GOODS`, `isPeopleGood`, skupina kroniky
  `PEOPLE_GROUP`), hodnoty `TRADE_GOOD_VALUES` rodina 720, muž a žena 360 kg obilí za kus, nese se
  0 – jdou po svých (`marketCrew` je nepočítá, posádka aspoň 1). Cestují ale jako skuteční lidé
  (`MarketPerson` { `good`, `people` – celé záznamy osob s id vsi }) a **nikdo nevznikne ani
  nezmizí**: člověk je vždy ve vsi, v nákladu výpravy (`MarketArrival.people` – odchozí schránka,
  schránka cíle; `MarketVisitor.people` a `boughtPeople` na trhu) nebo ve výsledku na cestě domů
  (`MarketResult.people` – neprodaní vlastní, `newcomers` – koupení). Zásoba `villageGoodStock`
  = počet skupin druhu z `emigrantGroups` jen s tím druhem (druhy berou z týchž lidí, nesčítají se);
  `addGood` lidi nebere a vyhodí chybu – smyčky přes `TRADE_GOODS` (`departMarketInPlace`,
  `settleTrades`, `applyMarketResult`) je přeskočí jako koně. Odchod `takePeople(state, day, good,
n, direction)` – n skupin podle `emigrantGroups`, `sendPeople` → `removePeople` se směrem
  (`emigrants`, dokud ve vsi žije rodič, sourozenec nebo dítě; bez směru se nezapíšou). Příchod do
  jiné vsi `settlePeople(state, day, groups, from)` – `rehomePeople` (nová místní id, vazby uvnitř
  skupiny přepsané, ven přerušené), dům `newcomerHome`, `origin` = směr, kronika `newcomer`
  s `villageName` a `villageId`. Návrat domů `restorePeople(state, groups)` – původní id a vazby,
  dům `newcomerHome`, z `emigrants` i `ancestors` pryč, `nextId` beze změny, kdo už ve vsi je, se
  nezdvojí. Hostitel shání `peopleWanted(state, day, outlook)`: půdy víc než práce (`landHa >
laborHa`) → chybí ceil(dospělí × (landHa ÷ laborHa − 1)) dospělých, rodiny po
  `MARKET.familyAdults` (2) nahoru; nabízí `peopleSpare` (export z `vassalage/spare.ts`).
  `peopleOf(goods)` – lidé ze zboží (celé kladné počty). Vesničané lidi nevozí – jen hráč a správce
  (roční výprava správce bere lidi z nabídky vsi). Výsledek s lidmi pro zaniklou domovskou ves
  `deliverVillageMail` ani úloha světa nezahodí – lidé jdou zpět k hostiteli (`stranded-people`,
  Pošta mezi vsemi výš). Skupiny, které prodal sám hostitel, nesou `fromHost` (`settleTrades`,
  větev `seller === HOST`) – jen u nich je jisté, že jde o jeho lidi s jeho id.
  `receiveStranded(state, day, back)` (větev schránky `stranded-people`): skupiny `own` se vrátí
  celé s původními id (`restorePeople` – i děti, které v `emigrants` nejsou, protože ve vsi nemají příbuzné) a kronikou
  `newcomer` s `returned` („Ze západu se vrátila prodaná rodina“); obsazené id (nemá nastat –
  `nextId` jen roste) skupinu usadí jako ostatní. `people` (vlastní lidé výpravy, koupení od jiné
  výpravy – id jiné vsi) se usadí s novými id (`settlePeople` s `from` = `MarketResult.origin`,
  kronika `newcomer`). Dřívější párování podle `emigrants` (týž id a `bornDay`) je pryč: osadníci
  si nesou id mateřské vsi a nová ves čísluje hned za nimi, takže cizí skupina mohla převzít id
  emigranta nebo předka hostitele a v řetězu člověk zmizel (kontrola úlohy 10, Important 1). Bez
  `from` bez směru a kroniky. Výsledek s lidmi, s mincemi v měšci nebo se zlatem (neprodaným
  i koupeným – plán 6) nese `origin` (domovská ves, jméno a směr od hostitele k ní –
  `departVisitors`), bez nich ho nemá. Mince zprávy (`coins` –
  Rozhodnutí plánu 4, bod 9) `receiveStranded` přičte do zásoby vsi (`addGood`) a s `from` je
  zapíše (preflight plánu 4, M14): do prvního zápisu `newcomer` (`coins` – „Do vsi se vrátila
  prodaná rodina z Lhoty a 17 mincí.“), bez lidí zápis `stranded-coins` („Do vsi přišlo 17 mincí
  z Lhoty.“; cizímu správci bez jména – `maskVillageNames`). Starší zpráva bez `from` mince přičte
  bez kroniky.
- **Otroci na trhu** (markets.md – Rozhodnutí plánu 5, bod 6; Martin 26. 11. 2026: „Moc to
  řešíš. Otroci nejsou rodina, ale zboží“; `trade/slaves.ts`): `PeopleGood` += `slaves` – kus je
  jeden otrok, manžel ani děti s ním neodcházejí a i malé dítě-otrok jde samo za cenu dospělého
  (`TRADE_GOOD_VALUES.slaves` 360 kg obilí = 4 mince, nese 0). `PEOPLE_GOODS` = otroci, rodiny,
  muži, ženy (otroci napřed, tedy i v `TRADE_GOODS` a `PIECE_GOODS`); skupina `NewcomerGroup`
  `slave` (`PEOPLE_GROUP.slaves`, `GROUP_GOOD.slave`). Prodat jde `sellableSlaves(state, day)` –
  jeden průchod lidmi bez simulace: `canBeSold` (otrok-pohan, ne `line` ani `noble`), doma (ne
  `isAway`), ne `keptByLine`, od nejnižšího id. Odvedený pohan z cizího rodu nebo šlechtic je po
  usazení obyčejný otrok na prodej (nenastává – muže rodu a šlechtice válka zajímá, `Prisoner`) – `settleLed` mu `line` i `noble` smaže (village-people.md),
  takže ho `canBeSold` ani `keptByLine` nedrží; jeho žena také ne (manžel už není muž rodu).
  `emigrantGroups` bere napřed `want.slaves` otroků jedním řezem (každý jako skupina `slave` sám,
  i z dvorce a i když se domácnost rozpadne – rozpad řeší `dissolveHouseholds` jako po smrti), pak rodiny, muže
  a ženy z vsi bez nich; `Emigrants.slaves`, `emigrantList` v pořadí otroci, rodiny, muži, ženy.
  Bez `want.slaves` se prodejní otroci nehledají a kopie vsi nevzniká – výběr je bit po bitu jako
  před plánem 5. Volitelné `TradePeople.slaves` (chybí = 0): `tradePeopleCount` ho sčítá,
  `peopleOf` i `MarketTripPeople.stock` (`marketTripPeople`) ho píší jen při kladném počtu (bez něj
  by kontrola výpravy dala otrokům zásobu 0). Bez otroků zůstávají `NO_PEOPLE`, lidé zásilek
  (`ShipmentManifest.people`) a `comingCounts`; hostitel otroky nabízí jen podle nabídky hráče
  (Prodej ve vlastní vsi níž) a nikdy je neshání (`marketStance`). Zásoba, odchod, prodej a návrat jdou přes `PEOPLE_GOODS` a `emigrantGroups`
  samy (`villageGoodStock`, `takePeople`, `settleTrades`, `departMarketInPlace`,
  `applyMarketResult`, `checkMarketTrip`). Příchod a návrat otrokyně nese v zápisu `newcomer`
  `female` (`settlePeople`, `receiveStranded`). Web: `TRADE_GOOD_NAMES.slaves` (ikona
  `resources/slave.png`), `NEWCOMER_TEXTS.slave`, upozornění `newcomer-slave` a
  `newcomer-back-slave`; náhled výpravy s otroky ve webu zatím ne.
  - **Manželství, pošta a zaniklé vsi** (Rozhodnutí plánu 5, body 6 a 9): prodej rozvede
    manželství jako smrt – `sendPeople` u skupin `slave` smaže v kopii záznamu `spouseId`, jehož
    manžel ve skupině není (vzor `departLeavers`), a manžel ve vsi ovdoví týmž `removePeople`;
    rodiny a svobodní beze změny (trh bez otroků bit po bitu). Neprodaný se vrátí bez manžela
    (`restorePeople` v `applyMarketResult`, otrok hostitele ze zaniklé vsi kupujícího
    `receiveStranded` → `restorePeople`), prodaný se usadí bez manžela (`rehomePeople`). Obnovit
    sňatek po návratu se nebere – oba se smějí oženit a vdát znovu (vzájemně, krokem sňatků).
    Jednostranné `spouseId` by `populationDay` (`fatherOf`) vzalo jako vedlejší manželku – rodila
    by s bývalým mužem i v jiném domě – a `isSingle` by ji ke sňatku nepustilo. Jinak nic nového:
    otroci jdou cestami lidí plánu 3 celí – výprava, nákup výpravou za mince od jiné výpravy, pošta,
    návrat a `stranded-people` (koupený od výpravy se u hostitele usadí s novým id, vlastní
    s `fromHost` s původním) – a s osadníky odchodu celé vsi i vsi syna (`departLeavers`, manžel
    mezi osadníky zůstane). Testy: `market-slaves.test.ts` (vsi A, B a C, pošta po každém dni,
    denní invariant `oneSidedSpouses` v `market-fixtures.ts` – vedlejší manželky mužů rodu
    vynechá), `departure.test.ts`, `son-departure.test.ts` a kodek `village-state-codec.test.ts`.
  - **Prodej ve vlastní vsi – nabídka a rezervace** (Rozhodnutí plánu 5, bod 8 – návrh Clauda podle
    Martinova „Hráč zadá počet“ u zbroje, 25. 11. 2026; `trade/slaves.ts`, vzor Objednávka zbroje):
    `VillageState.slavesForSale` (celé, chybí = žádní) zapíše `setSlavesForSale` (0 pole smaže,
    necelé nebo záporné odmítne – `SLAVES_BAD_COUNT`; na počet otroků se neomezuje). Ves nabízí
    min(nabídka, `sellableSlaves`) – pokřtěný mezi zadáním a trhem se nepočítá,
    nabídka vyšší než zásoba čeká. **Rezervace** `offeredSlaveIds` = id prvních `slavesForSale`
    ze `sellableSlaves` (bez nabídky prázdná `NO_RESERVED`, prodejní otroci se nehledají) se počítá
    **jednou z celé vsi** a předává dál beze změny: `emigrantGroups(…, reserved)` bere otroky dál
    napřed ze `sellableSlaves` (rezervovaní jsou mezi nimi první), rodiny, muže a ženy z vsi bez
    otroků výběru i bez rezervovaných – manžel rezervovaného otroka přitom svobodný není
    (`nextSingle` – ženatý bez manžela neodchází), ani když se otrok týmž výběrem prodává; manžel
    jiného otroka prodaného výběrem svobodný je (postupné `takePeople` z něj napřed udělá vdovce).
    Vdané dítě rezervovaného otroka s rodinou neodejde (`familiesOf` s `reserved` – zůstane doma
    jako každé vdané dítě, rodina odejde bez něj); totéž `leavingGroups`, `takePeople`, `marketTripPeople`
    a `planMarketTrip` s volitelným `reserved` (chybí = výběr beze změny). Přepočet ze vsi zmenšené
    o odešlé (postupné `takePeople`, `settleTrades` mincovní fáze po zápočtu) by rezervoval jiné lidi.
    Nabídka hostitele (`marketStance(state, day, reserved = offeredSlaveIds(…))`): volní lidé
    `peopleOffer(…, reserved)` – rozpočet se zmenší o dospělé rezervované (jako v rozpočtu, nejvýš
    na 0; i zraněné – práci nemají, ale v rozpočtu jsou), rodiny, muži a ženy se vybírají bez nich
    a `keepLabor` kontroluje práci vsi bez odcházejících i bez rezervovaných (ubírá jen volné lidi –
    kolik otroků prodat, rozhodl hráč); `offer.slaves` = počet rezervovaných, jen > 0, ve `wants`
    nikdy. Tržní den (`marketDay`) spočte rezervaci jednou na začátku a dá ji `marketStance`,
    všem `settleTrades` (zápočet řemeslníků, zápočet, mincovní fáze) i `coinPhase`; s nabídkou
    otroků je `slavesOnMarket` pravda, takže kupci otroky shánějí (`merchantWants`). Po všech fázích
    `reduceSlavesForSale(state, host.sold.slaves)` – o prodané menší, nula ze stavu zmizí, zbytek
    čeká na další trh. Ves bez nabídky je bit po bitu jako dřív. Výprava hráče (`departMarket`),
    `villageGoodStock` a zásilky rezervaci neberou – hráč smí otroka z nabídky poslat i výpravou
    (vybere se od nejnižšího id jako ostatní otroci) a nabídka se pak spočte ze zbylých. Výprava
    správce otroky nebere (village-steward.md – Správce na trhu). Nabídka se odchodem celé vsi
    nepřenáší (jako `armsOrder`). Testy: `slaves-sale.test.ts` (kupci, rezervace v zápočtu,
    mincovní fázi a celý den), `market-stance.test.ts`, `vassalage/__tests__/spare.test.ts`
    (`peopleOffer`, `keepLabor`), `steward-market.test.ts`. Akce hráče: use-case `offerSlaves`
    (`application/slaves.ts`, `updateLivingVillage`, bez podmínky na správce – nabídku správce nemění),
    právo `trade` (`ACTION_RIGHTS.offerSlaves`), web `offerSlavesForPlayer` (`lib/village.ts`) a server
    action `offerSlaves` (`actions/market.ts`, vstup `{ villageId, count }` ověří `parseSlaveOfferInput`).

Počasí kraje mění hodnotu zboží od 1. 11. – [village-disasters.md](village-disasters.md#kraj-kolem-vsi-hodnota-zboží-a-zvěř-p4).

- **Přehled vsí a odeslání výpravy** (markets.md – Pravidla 2, 3 a 8; Rozhodnutí plánu 2, bod 7;
  `application/market.ts`, `MarketDeps`). `marketOverview(deps, { playerId, villageId })` vrací
  `MarketVillage[]` (`null` – ves není hráče): vlastní vsi, vsi na 8 sousedních mapách
  (`holderAt` → `listActive` → ves sídla), vsi z map ze znalosti rodu (`knownCellsOf`, jen ves,
  jejíž stavbu rod viděl; `seen` = domy a řemesla z `knowledge.of`) a vsi ze zpráv na pivo (`news`
  domovské vsi). Bez domovské vsi a archivovaných sídel; odříznutý rod vidí jen své vsi
  (`crossesIsolation`). **Správce cizí vsi** (`actorId` ≠ `playerId`) nevidí ostatní vsi držitele ani jeho znalost mapy a nesmí je zvolit (`MARKET_UNKNOWN`): zůstávají vsi na sousedních mapách (bez vsí držitele) a vsi ze zpráv spravované vsi. Zaniklá ves (`sleeps`) je v přehledu s `blocked: MARKET_GONE`, ves na cestě
  s `VILLAGE_TRAVELLING`; válka obchod nezakazuje. Řazeno podle `cells`, pak jména.
  `sendMarketExpedition` vezme cíl jen z přehledu a bez `blocked` (jinak `MARKET_UNKNOWN` nebo
  důvod blokace), ves pozadu napřed dopočte do `today` (`updateLivingVillage`), zavolá `departMarket`
  a doručí odchozí schránku (`deliverVillageMailSafely`). Právo `trade` a zámek hráče přidá akce
  ve webu (Úloha 7). Se seedem světa (`MarketDeps.worldSeed`) nese ves přehledu řeku kostry
  (`MarketVillage.river` – `riverBetween`; odříznutý rod ne) a cíl výpravy `MarketTarget.river`
  (výprava člunem – Výprava na trh); bez seedu (testy) jen po zemi.
- **Okolí vsi** (markets.md – Rozhodnutí plánu 3, bod 1; jádro `trade/nearby.ts`, server
  `application/nearby.ts`). Simulace nezná ostatní vsi ani své id, a vesničané se přitom musí
  rozhodovat uvnitř dne – proto ves dostává snímek okolí do stavu: `VillageState.nearby`
  (`VillageNearby` – `day`, `self` { `villageId`, `name` }, `villages`: `NearbyVillage` {
  `villageId`, `name`, `cells`, `firstStep`, `crossing?` }), řazený podle `cells`, pak `villageId`.
  `NearbyVillage.crossing` – přejezd mapy souseda `villageCrossingMilliDays(digest.caravanFacts)`
  ze souhrnu (bez souhrnu nebo stezky typická mapa; chybí u okolí zapsaného dřív) – výpravy
  vesničanů, správce, kováře a partnera z něj berou dny (`nearbyLeg`). Chybí = ves
  okolí nezná; převod ani kodek se nemění. `NearbyVillage.singles` (`NearbySingle` – pohlaví a věk po
  5 letech) – svobodní, kteří by šli za partnerem odjinud (Rozhodnutí plánu 3, bod 11; village-people.md
  – Sňatky – se sousedy); chybí = nikdo.
  - **Obsah** (`nearbyVillages(deps, home)` – `NearbyDeps`: otisky vsí a sídla; záznam domovské
    vsi přichází parametrem): sídla na 8 sousedních políčkách (`holderAt`, `listActive` – i vsi
    téhož hráče, ne vsi téže mapy ani dál; archivované sídlo ani sídlo s čekajícím převodem mezi
    nimi není), jejich otisky (`stampsOf` – jméno, spící ves vynechá) a souhrny (`digestsOf` –
    svobodní `VillageDigest.singles` = `kinSingles` ve dni souseda; souhrn bez nich nebo ves bez
    souhrnu současné verze = nikdo) – **žádný stav se nenačte**. **Ves na cestě** (`VillageDigest.travelling`
    – lidé jdou na novou mapu a ves dny cesty nesimuluje, `isVillageDormant`) v okolí není (návrh
    Clauda, Opravné kolo 1 úlohy 11 plánu 4): vesničané, správce, kovář i sňatky berou cíle jen
    z okolí a výprava k ní by uvázla – příjezd na den cesty nikdo nepoužije; po příjezdu (`journey`
    zmizí) ji má další snímek. Ves bez souhrnu současné verze se bere, jako by na cestě nebyla – výpravu
    ze staršího snímku vrátí krok 3 pošty (přeskočený příjezd). **Řeka** (`NearbyVillage.river`,
    boats.md – Vozí všechno, co vůz): se seedem světa (`NearbyDeps.worldSeed`, úložiště v DB ho
    dává) `riverBetween` – `riverPath` po proudu nebo proti němu, nejvýš 2 × `cells` kroků řeky
    (technická mez – po delší řece by se člun vrátil později než pěšky); `nearbyTarget` ji předá
    do `MarketTarget.river`. `cells` (`cellDistance`) a `firstStep` (`stepToward`) jako přehled trhu a výprava,
    `self` = id a jméno záznamu vsi. Sídla na prstenci mají políčko mapy světa, odříznutý nováček
    mezi nimi není (proto bez `crossesIsolation`); odříznutá nebo archivovaná ves sama (newcomers.md
    – místní mřížka není mapa světa) má okolí prázdné. Válka nevadí. Snímek je stav ostatních vsí
    **v okamžiku zápisu** – mezivesnická výjimka jako pošta (worker.md – Výjimky a omezení); den je
    pevný.
  - **Kdy – pevné dny** (`nearbyDays(afterDay, toDay)`): dny kalendáře dělitelné
    `NEARBY_REFRESH_DAYS` (30 dní; technická mez, ne pravidlo – snímek se celý nahradí, stav vsi
    neroste a sousedé se nečtou každý den, mez určí jen, jak rychle se ves dozví o nové vsi za
    kopcem). Den nezávisí na vsi, dávkách workeru ani chvíli pohledu – ves dopočtená vcelku i po
    kouscích dostane snímek týchž dnů.
  - **Zápis** – podport úložiště vsí `villages.nearby` (`NearbyRefresh`, jako bariéra `holds`;
    `nearbyRefresh(deps)` – úložiště v DB ho má vždy, `createVillageRepository`; testy ho zapnou
    `InMemoryVillages.withNearby`, bez něj se okolí nezapisuje – kalibrace a zlaté otisky beze
    změny). `updateVillage` po načtení událostí schránky dopočítávaných dnů zavolá jeho `post` se
    záznamem vsi, dny dopočtu a čekajícími událostmi: na každý den obnovy v `(lastDay, day]`, na
    který událost `nearby` ve schránce ještě není, zapíše snímek s `ref` `nearby:<ves>:<K>` (jeden
    sken na všechny dny obnovy dopočtu), a když se něco zapsalo, pokus zopakuje (zápis zvedl verzi
    vsi – nové načtení, pak dopočet se snímkem). Čekající událost (odmítnutá akce) je čerstvé okolí
    – sken se neopakuje. Prázdné okolí se zapíše také (ves bez sousedů i odříznutá ves se dál neptají).
    Spící ves nic. Chyba skenu nebo zápisu dopočet zastaví jako chyba načtení – bez snímku se přes
    den obnovy nepočítá. Cena jednou za 30 dní na ves: dotazy na sídla prstence, jeden na otisky
    a jedno načtení vsi navíc (nový pokus); dopočet bez dne obnovy nic navíc.
  - **Úklid schránky** (Úloha 10 plánu 3): když `post` snímek zapsal, smaže použité snímky vsi se
    dnem ≤ `afterDay − NEARBY_KEEP_DAYS` a se snímky i použité zprávy bez nákladu (`inbox.pruneUsed`
    – jen druhy `PRUNED_INBOX_KINDS`: `nearby`, `kin-ask`, `smith-ask`, `order-ready`, `trip-turned`, zápisy světa
    karavan, zpráva o moru `plague-news`, uzavření vsi hlídkami `patrol-closure` a mýto výpravy
    pěšky `toll-spent`; jejich `ref`
    je ze dne a po dni použití se znovu nezapisuje; verzi vsi nemění – plán 3, závěrečná kontrola
    I2). `NEARBY_KEEP_DAYS` = 365 – technická mez, ne pravidlo: použitý snímek už nic nečte, ale
    řádek drží `ref` proti dalšímu zápisu téhož dne (dopočet se starším stavem vsi při souběhu webu
    a workeru by ho po smazání zapsal znovu na nejbližší nespočtený den); rok je daleko za každou
    dávkou. Schránka tak drží nejvýš ~12 snímků na ves místo ~12 za každý herní rok. Hned po něm
    uklidí `pruneSettledMail` vyřízené příjezdy a výsledky výprav (Úloha 11 plánu 4; Pošta mezi vsemi
    – Úklid vyřízené pošty). Ostatní události schránky se nemažou – jejich `ref` brání dvojímu zápisu.
  - **Jádro** (`trade/nearby.ts`): `applyNearby` (větev schránky – village-core.md, Schránka vsi),
    `nearbyTarget(state, villageId)` – `MarketTarget` do vsi okolí s domovskou vsí ze `self` (mimo
    okolí null), `nearestNearby(state)` – první ves okolí, `nearestWith(state, craft, skip?)` –
    první ves okolí, o jejímž řemeslníkovi ves ví ze zprávy na pivo (`news`, `report.crafts`;
    Rozhodnutí plánu 3, bod 2), kromě vsí, které `skip` vynechá (vesničané – ves, která zakázku
    nevzala).
  - **Správce cizí vsi:** okolí nese i ostatní vsi držitele na sousedních mapách (vesničané k nim
    jezdí) – stav vsi se klientovi neposílá a web je cizímu správci nesmí ukázat jménem
    (Rozhodnutí plánu 3, bod 14 – Úloha 11).
  - **Testy:** `trade/__tests__/nearby.test.ts` (zápis a náhrada snímku, nejbližší ves, cíl),
    `application/__tests__/nearby.test.ts` (`nearbyDays`, obsah bez načtení stavů, svobodní souseda
    ze souhrnu, odříznutí,
    vymřelý a archivovaný soused, čekající událost bez nového skenu, cena dopočtu přes den obnovy,
    víc dnů obnovy, spící ves, úložiště bez podportu) a `advance-world.test.ts` – Okolí vsi v pevné
    dny (ves sama na mapě po 1, 3 a 10 dnech i se zbytkem ve webu = jeden `loadVillage`; dvě vsi na
    sousedních mapách totéž; dávka končí den před dnem obnovy, na něm a den po něm; ves dopočtená
    webem – worker nic nečte navíc; kola workeru přes dva dny obnovy – snímek jen v nich) a úklid
    (`nearby.test.ts` – nový snímek smaže použité starší než mez, bez nového nic; adaptér DB
    `inbox-repository.db.test.ts`).

- **Obchod skupiny – ceny** ([groups.md](../design/groups.md) – Obchod skupiny ve vsi;
  `trade/group-trade.ts`): čisté funkce bez skupiny a bez schránky. `groupTradeGoods()` – zboží,
  které skupina unese (`carryKg` > 0 v pořadí `TRADE_GOODS`, bez lidí, dobytka, koní, vozů, zlata,
  mincí a sena); `groupTradeOffer(host, day)` – `prices` (`coinPriceOf` z trhu hostitele, bez
  trhu výchozí cena a hladina 1), `sells` (`marketStance.offer`), `buys` (`marketStance.wants`)
  a `coins` hostitele; `quoteGroupTrade(host, day, { give, wants }, carried)` – rozdíl v mincích
  jedné ceny dne: platí-li rod, `payCoins` nahoru na celé mince, platí-li ves, `receiveCoins`
  dolů a nejvýš do jejích mincí. Odmítnutí `GroupTradeRefusal`: `bad-order` (cizí zboží, záporné,
  necelé kusy, prázdná objednávka, totéž zboží na obou stranách, víc než skupina nese, prodej pod
  minci bez nákupu), `nothing-offered`, `not-sold`, `not-bought`, `host-no-coins`. Skupina smí
  prodat i jídlo na cestu (`carried` je to, co předá volající). Znovu používá `marketStance`,
  `coinPriceOf` a zaokrouhlení mincovní fáze (`market-coins.ts`), stav vsi nemění; tržní den
  a zápočty beze změny. Testy `trade/__tests__/group-trade.test.ts`, `group-trade-empty.test.ts`.
