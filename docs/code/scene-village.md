# Scéna vsi – obydlí, zvířata, posvátná místa, dílny

Mapa kódu – podrobnosti k mechanikám (přesunuto z CLAUDE.md 21. 10. 2026). Pravidla a rozhodnutí: population.md, happiness.md, crafts.md, diet.md v `docs/design/`.

- **Domácí zvířata** (skutečná stáda – diet.md, od 18. 10. 2026): počty ovcí, koz, prasat
  a krav bere scéna ze `SceneVillage.livestock` (`herdCounts`; krávy v zimě v ohradě nejsou
  na pastvě, stádo ovcí a koz nejvýš 20 kusů); bez nich se odvodí z domácností jako dřív:
  slepice u hotových obydlí (zemnice 2, polozemnice 3 – `chickensFor`), na obývané obydlí
  3 ovce, koza a 2 prasata, kráva na dvě domácnosti; ohrady jsou pro stáda překážka; u stád jsou pasáčci z postav
  (Postavy níž – `herdViews`).
  `livestock-placement.ts` je odvodí z dat vsi pro scénu (`SceneVillage`, i nepovinné
  `cemeteries`) a krajiny: slepice obcházejí dům mimo obdélník domu se šíjí (`chickenBox`),
  ovce s kozami (stádo na 5 domácností) a krávy se pasou **přednostně na úhoru vsi, kam je jádro
  posílá** (`SceneFieldPart.grazed`; louka na seno jen po seči na otavě, srpen až listopad:
  `grazeablePart`, `grazingDay` z rozdělení práce; strniště po sklizni ano), jinak na louce do
  300 m (ne osetý díl, louka letošní seče před sečí – `hayMeadows`, `grazedMeadow` –, sad,
  záhony pozemků, hřbitov, obydlí, voda, skála, prudký svah). **Vždy s pasákem** (Martin:
  „Stáda domácího zvířectva se nesmí potulovat sama. Vždycky s nimi musí být nějaký
  člověk. Ten je bude primárně vodit na louky, určené ke spásání. Domácí zvířata by neměla spásat
  jídlo pro lidi ani ho pošlapat a na čerstvém úhoru toho k pastvě také asi moc není.“ – mění
  dřívější „mladý úhor vždy“): na pastvu jde jen tolik stád, kolik je dnes pasáků
  (`herderCount` – výrostci z `SceneLabor.herders`, ve starších datech i starší a dospělí po
  člověkodnech `herding`; bez údaje neomezeně), málo pasáků → pasák vede víc zvířat (`tendedHerds`); stádo bez pasáka
  (`Herd.tended` false) stojí u domů s trasou o jedné pastvině; v zimě ovce, kozy a krávy u domů,
  s pasákem jen prasata. Stáda s pasákem jsou v plánu napřed – pasák `k` patří ke stádu `k`
  (`herderKinds` dostane jen jejich počet). Prasata na okraji lesa (−7 až +5 m od hranice, hlouběji je
  zakryjí koruny) do 150 m (jinak do 260 m), nejbližší vhodný okraj první – za lesem po otočení
  kamery zmizí, to nevadí (Martin). Dotazy „bod na čtverci“ jdou přes přihrádky (`squareLookup`)
  a sousední pastviny trasy z přihrádek – u pole s tisíci díly by průchod všemi trval sekundy;
  rozmístění je stejné (zlatý otisk v `livestock-golden.test.ts`). **Pohyb běží ve skutečném čase, ne v herním** – ve
  zrychleném světě zvířata „běhala jak na koksu“ (Martin); scéna dosadí epoch ms
  (`livestockClock`), stejný okamžik = stejná póza. Stádo je na pastvině své trasy (sousední
  pastviny) 3–9 minut a pak se za pevnou dobu krokem přesune na další, tam a zpět
  (`livestock-motion.ts`); během přesunu má každé zvíře vlastní čas zastavený (`pausedS`),
  chůze se nesčítá. Po přepočtu vsi zůstane stádo na své pastvině, když ji nová trasa má
  (`keepRouteSpot`). Zvíře se desítky sekund pase / zobe / ryje nebo stojí a popojde pár metrů
  krokem (≈ 0,6–1 m/s) – čisté funkce času, deterministicky. `livestock.ts` (`VillageLivestock`, háček v
  `landscape-scene.ts`) je kreslí jako fauna: mesh `livestock-*` na druh, krok (parabola přes
  dvě pózy) a hlava dolů (třetí morph target) ve vertex shaderu, výška a náklon podle terénu.
  Textury z GLB (dobytek, ryby i ptáci – `loadGeometry` ve `fauna.ts`) se čtou v barvách
  obrazovky (glTF bez sRGB bufferů) a StandardMaterial je kreslí bez převodu jako 0 A.D. – se
  sRGB čtením by GPU barvy převedlo do lineárních a zvířata by ztmavla (WebGPU i WebGL 2).
  Modely v `fauna.json` (ovce, koza, kráva, prase, slepice) jsou ve
  skutečné velikosti, ve scéně stylizovaně větší (`SCALE`). Terén pro zvířata je rastr 4 m
  kolem vsi (`livestockGround`) – přepočet jen při změně obydlí, polí nebo hřbitovů.
  **Výběr kusů stáda vsi** (groups.md, řádek 47; plán 2026-12-08-captives-forest-herds – Úloha
  15): `VillageLivestock.herdAnimals(nowMs)` – kusy ovcí, koz, prasat a krav stád vsi (ne slepice,
  koně, psi ani dobytek karavan) s druhem, pořadím kusu druhu mezi stády (`slot`) a polohou v čase
  (`herdAnimalPose` jako při kreslení) – jen kusy, které scéna kreslí (druh bez načteného modelu
  chybí, jinak by klik vybral neviditelné zvíře místo stavby pod kurzorem). Klik na kus
  (`LandscapeScene.herdHit` – `pickHerdPiece` v `journey-herd.ts`) dá cíl
  `village-animals { species, slots }`, dvojklik všechny kusy druhu v záběru (`herdPiecesInView`).
  Stáda vsi zůstávají počty (řádek 47) – výběr nese pořadí kusů jen kvůli Shift + klik (přidá / ubere) a jejich počet. **Kroužek pod vybranými kusy vsi** (Martin 9. 12. 2026: „Když označím dobytek, také pod ním chci vidět žluté kolečko jako u lidí“):
  `LandscapeScene.setSelection` předá `HerdPick.village` do `VillageLivestock.select`, ta položí
  žlutý kroužek (`SelectionRing`, velikost jako pod kusem výpravy – pod krávou elipsa podél těla,
  `LONG_RING_LENGTH`) pod každý vybraný kus – kde je, říká čistá funkce `selectedVillageAnimals`
  (`village-selection.ts`) nad `herdAnimals` (poloha i směr kusu). Kroužky se přepíšou v `animate`,
  jen když se stáda pohnula (překreslení spouští pohyb zvířat), a při změně výběru; kus nad počet
  stáda kroužek nemá. Panel ukáže ikonu druhu s počtem a jménem v popisku, portrét jediného druhu
  jeho jméno (`Ovce (3)`), víc druhů `Dobytek`.

- **Ves** (`village-renderer.ts`): obydlí stojí nad skutečnou jámou – terén a obtisky se v ní
  prořezávají (`pit-cut.ts`, discard ve fragment shaderu podle pole uniform, ne textury – terén
  už má 15 samplerů), stěny, dno a schody šíje kreslí `dwelling-pit.ts` (ornice, podloží a stín
  okraje ve vrcholech). Rozměry jam a šíje musí sedět s `tools/blender/dwellings.py`.
  Staveniště jde po fázích (`village-construction.ts`, ≥ 8 fází, průběh 0–1) z dílů
  `construction.glb` v instancích. U obydlí **není hráň polen** (Martin: tak vyskládané dřevo
  tehdy neměli, navíc na dešti) ani samostatný kus pleteného plotu vedle polozemnice (Martin).
  **Pozemek polozemnice** (Martin, 18. 10. 2026): celé políčko krajiny (15 × 15 m, v mřížce
  jako čtverec pole) obehnané polským plotem, dům uprostřed nebo v jednom ze 4 rohů (5 variant,
  vchod vždy k brance na přední straně −z, natočení π), ve zbytku záhony a cestička od branky
  ke dveřím. Jádro: `DwellingPlot` (`cell`, `variant`) na obydlí i stavbě (nepovinné – starší
  polozemnice dostanou pozemek při načtení vsi: `withPlots` v `plots.ts`, jednou – `plotsMigrated`,
  políčko pod středem domu, když je volné, varianta `nearestPlotVariant`, dům se posune jen do 2 m;
  na obsazeném políčku až přestavbou na nejbližším volném do 50 m – `relocationPlot` (bez polí
  a sadů – `takeLand: false`), proto `advanceVillage` dostává krajinu), `PLOT_TYPES`,
  `PLOT_VARIANTS`, `PLOT_HOUSE_OFFSET_M`, `plotHousePosition` a `checkPlotPlacement`
  v `placement.ts` (louka nebo les – les se vyklučí, viz Ves – Stavba v lese –, bez výchozu, bez posvátného dubu a čtverce háje, dům ne pod korunou
  dubu, nezabrané hřbitovem ani jiným obydlím či pozemkem – čtverec pole či sadu smí, viz Ves –
  Obydlí na poli a v sadu –, rovno jen pod domem, `spared` vždy prázdné; překážky celého
  políčka jako u čtverce pole, stromy dají klády); `dwellingPlot` zabírá celé políčko
  a `placeDwelling` u polozemnice pozemek vyžaduje (`NO_PLOT`). **Pletený plot** je jeden pro
  celou hru – polský plot pozemku i proutěný plot hřbitova (Martin): `woven-fence.ts` bez
  Babylonu (`wovenFence` podél čar s ohrazením vlevo – **všechny rohy zakulacené**, vnější
  poloměr 1,25 m, vnitřní roh tvaru L 0,5 m, kůly nejvýš po kroku i po oblouku, branka na rovném
  úseku nejblíž k cíli; `fenceStage` – kůly, pak větve zdola, střídavě vně a uvnitř kůlu), hustota
  je `FenceStyle` (`PLOT_FENCE` 7 větví, `CEMETERY_FENCE` 11 větví a širší branka). Kreslí ho
  jeden `WovenFenceRenderer` (`woven-fence-renderer.ts`, vlastníci `set` + `commit`) v instancích
  z `models/dwellings/woven-fence.glb` (kůl, kůl branky, kus větve 1 m natažený od kůlu ke kůlu –
  `woven_fence_parts` v `dwellings.py`, poloviční atlas). Pozemek: rozmístění bez Babylonu
  `homestead-layout.ts` (záhony, rostliny, cestička, `plotStage` podle stavby), kreslí
  `homestead.ts` v instancích z dílů `models/dwellings/homestead.glb` (záhon 1 × 0,8 m natažený
  na délku, zelí, řepa, cibule, kopr – `homestead_parts`, oblasti atlasu `veg` a `soil`); každý
  díl stojí na terénu sám. Fáze polozemnice po hřebeni: `fence` (kůly, pak větve zdola)
  a `beds` (`ConstructionState.plot`). Umisťování: režim `plot` (střed pod kurzorem, [ a ]
  otáčejí celým pozemkem, Tab přepíná variantu), vytyčení při 0 % kolíky a provázkem kolem pozemku
  (`plotStakingLine`), výběr i kliknutí kamkoli na pozemek označí celé políčko, rekvizity
  staveniště rohového domu se zrcadlí dovnitř (`sitePropPlace`), slepice zůstávají uvnitř
  plotu, cizí ani lidé do pozemku nechodí, hromada klád leží za plotem. **Natočený pozemek**
  (Martin 18. 10. 2026, varianta a – viz Ves – Natočené stavby): `DwellingPlot.square` (střed
  na cm, natočení po 15°; `cell` = políčko pod středem), [ a ] otáčejí celým pozemkem, **Tab**
  (Shift + Tab zpět) přepíná variantu; střed pod kurzorem i bez natočení a po 90° (D96 – Martin
  dne 18. 11. 2026, dřív se přichytil na políčko): `plotUnderCursor` v `placement-hints.ts` přes
  `rotatedPlot` / `canonicalPlot` – ukládaná podoba stejně v prohlížeči i na serveru; jen přesně ve
  středu políčka bez natočení je to políčko. Čtverec, který nezabírá přesně své políčko
  (`ScenePlot.free` z `scenePlot` – `plotSquareTile`), bere polím a sadům jen průnik a scéna pod
  ním pole nekreslí (`buildingClearings` – `freePlot`, dřív jen podle natočení).
  `homesteadLayout` natočený pozemek rozmístí v jeho osách a otočí do světa (`HomesteadLayout.rotation`
  – záhony v instancích natočené), `insidePlot`, `plotStakingLine`, `plotFenceCorners` v osách
  pozemku, `ScenePlot.rotation`. Dílny z polozemnice
  (hrnčíř, kovář) pozemek nemají – stojí volně jako dřív. **Hřbitov** (`cemetery-renderer.ts`,
  geometrie bez Babylonu v `cemetery-layout.ts`): nízký pletený plot po obrysu čtverců **odsazený
  1,5 m dovnitř** (`CEMETERY_FENCE_INSET_M`; `outlinePaths(…, inset)` + `insetPoints`, rozšíření ve
  stavbě zasahuje zpět na přímý úsek starého plotu; sdílený pletený plot, zakulacené rohy; vytyčení
  `stakingSegments` stejným obrysem; hroby mají okraj 2 m a `GRAVE_SCALE` zmenší mohyly; obrys se
  neukládá, odvozuje se z čtverců, starší vsi netřeba převádět) s brankou k nejbližšímu hotovému obydlí (při rozšíření jinam
  zůstane; místo branky = vchod z jádra `cemeteryEntrance`, paths.md – Vchody), uvnitř mohyly
  podle významu (`SceneVillage.cemeteries[].mounds` – místo, velikost, `fresh` první rok –
  `FRESH_MOUND_DAYS`; `moundPlacements` se středem z jádra `gravePlaceCenter`, tvary
  `MOUND_SHAPES`: malá dítěte, běžná, podlouhlá hlavy rodiny po řadách, největší vojvody
  a jeho ženy s dřevěným kůlem; sítě po vzhledu a velikosti; kostrový hrob křesťana
  – `rite: 'inhumation'`, christianity.md – Pohřby – je plochý hrob `FLAT_GRAVE` v ose čtverce s malým
  dřevěným křížem v čele `graveCross`, síť `flat` a kříže v instancích; pohřeb bez hranice –
  `funeralTimeline(…, rite)`: máry položí k hrobu a spustí do země, `FUNERAL_TIMING.graveS` u hrobu,
  `pyreState` nic nezapálí) a staré hroby (`graves` – pohřbení před
  mohylami, mřížka 7 × 8 po řadách jako dřív, `gravePlacements`, čerstvé jen bez mohyl);
  založení vytyčení (kolíky a provázek po ostrém obrysu) → kůly → pletení; rozšíření ve stavbě
  má vlastní kus plotu bez branky jen tam, kde plot ještě není (na starý jen navazuje), po
  dokončení plot obepne celý hřbitov.
  **Sad** (`orchard-renderer.ts`, bez Babylonu `orchard-layout.ts`): jabloně z 0 A.D.
  (`models/trees/apple-1…4.glb`, s plody `apple-fruit-1…4.glb` – převod
  `tools/blender/orchard.json`, textura bez plodů `apple_leaves.py`, zralá `apple_ripe.py`)
  v pravidelných řadách (mřížka 7,5 m, 4 na čtverec, řady přes celý sad – Martin); výsadba čáry
  vytyčení po obrysu a podél řad → kůly → sazenice po řadách, mladé stromky u kůlu
  rostou 12 let, na skalním výchozu z vrstvy překážek strom chybí. Velikost (`growth`) a jablka
  (`fruit`, srpen až sklizeň) počítá server (`lib/orchard-look.ts`) v `SceneVillage.orchards` –
  háček pro podzim; květ, podzimní listí a holé koruny dodají roční období (`applySeasonModel`
  podle jména `apple*`, meshe `orchard-*` jsou v zimě mezi holými vrhači stínu). Modely se
  načtou až s prvním sadem. **Nálet opuštěného sadu** (`SceneVillage.wildTrees` z
  `village-view-wild.ts`: místo z jádra, jabloň/jiná dřevina, stáří v letech) kreslí `wild-growth.ts`
  (`wildTreePlants`): jabloně modely `apple-1…4` ve velikosti `treeGrowth(věk)`, jiné dřeviny
  bříza/topol/dub/buk; rozmístění je nepravidelné, mimo řady.
  **Vinice** (`vineyard-renderer.ts`, bez Babylonu `vineyard-layout.ts`; wine.md – Co hráč vidí):
  řady keřů révy na kůlech po vrstevnici čtverce (`rowAngle` – kolmo ke spádu z `groundHeight`,
  na rovině podél osy mřížky; rozestup 3 m × 2,4 m, tj. čtvrtina skutečné hustoty), výsadba
  kůly → sazenice (`vineyardProgress`), 1. a 2. rok mladé keře (0,45 velikosti), dospělé keře
  a od 1. 9. do sklizně keře s hrozny. Vzhled (`stage`) a svah (`sunny`) počítá server
  (`village-view-scene-vineyards.ts`, `lib/vineyard-look.ts` – `vineStage`) do
  `SceneVillage.vineyards`; hrozny zmizí, když práce vinobraní `vineyardWork` doběhla, a
  u opuštěné vinice nejsou. Geometrie (kůl, keř, keř s hrozny) je generovaná v kódu, tři
  nízkopolygonové meshe `decor-vineyard-*` (ořez po čtvercích) v instancích s barvami vrcholů,
  PBR s `applyGammaFog`; mění se jen při změně klíče čtverců (`update` vrací true jen tehdy).
  Vesničané: vinobraní a péče u keřů vysazených čtverců (`vineyardBushes`, klip `fruit`),
  výsadba okopáváním v řadách (`vineyardPlanting`). Ukázka: `/dev/buildings` – Vinice
  (`VINEYARD_SHOWCASE_PHASES`).
  Dým z dýmníku (`village-smoke.ts`, sprity) podle rozvrhu ohně za herní den (`smoke-schedule.ts`, deterministicky) – hýbe se jen v záběru, ve stejném
  taktu `WATER_FPS` jako voda, při omezeném pohybu stojí.

- **Posvátná místa** (happiness.md, `SceneVillage.sacred`; modely `tools/blender/sacred.py`,
  licence v `public/models/sacred/LICENSES.md`): `sacred-renderer.ts` (`SacredRenderer`
  ve `VillageRenderer`, inkrementálně) kreslí obětiny u kmene ušetřeného posvátného dubu
  (`models/sacred/oak-offerings.glb`, počátek v ose kmene; živý dub se nikdy neskrývá – není
  v `obstacles.removed`; dub i obětiny se postupně zvětší – `SceneSacred.oaks[].growth`
  z `lib/sacred-look.ts`, jen vzhled, po herních letech, strom zvětší `InstanceHider` přes
  `scales`; uschlý dub `SceneSacredOak.snag` – strom skryje `applyVillage` podle id a místo něj
  stojí souš `models/decor/snag-oak.glb` s obětinami, padlá souš `SceneSacred.fallenOaks` –
  padlý kmen `fallen-1.glb` bez obětin, rozměry `sacredSnagInstance` / `fallenOakInstance`
  v `sacred-layout.ts`), hraniční kameny a oltář na okraji čtverců háje (`grove-stones.glb`,
  uzly `stone-a`, `stone-b`, `altar`), hotovou modlu a svatyni (`idol.glb`, `shrine.glb`, počátek
  uprostřed půdorysu, předek +Z) a staveniště z dílů `idol-construction.glb` /
  `shrine-construction.glb` (uzly `modla-…` / `svatyne-…`). Fáze a díly staveniště jsou jen
  v `village-construction.ts` (druhy `modla`, `svatyne` – `constructionState`; kružnice
  vytyčení a ušlapaná tráva podle `ROUND_SITE_M`, u svatyně jen uvnitř příkopu do 9,8 m).
  **Vytyčení kolíky a provázkem je vidět hned od průběhu 0** (Martin: „Když někde zadám stavbu,
  ať se hned vytyčí provázkem a kolíky“). Sítě modly a svatyně se kladou na terén po vrcholech
  (terén + 3 cm) – příkop svatyně tak na svahu nezapadne a terén se neprořezává. Dým stoupá
  z prázdných uzlů `fire-1…8` hotové svatyně (`loadMergedModelWithNodes`) jako z obydlí
  (`VillageSmoke`). **GLB s víc meshi načítat po dílech** (`loadModelParts`) – `loadMergedModel`
  spojením pokazí ořez stěn; oba načítače nastavují i `mesh.sideOrientation` (loader glTF
  materiálu dílů stranu po načtení vrátí na výchozí a jednostranné plochy by zmizely).
  Nenačtený GLB nahradí tvary z `sacred-fallback.ts` (jedno varování na soubor). Duch při
  umisťování (`PlacementMode` `sacred`), výběr (`village-picking.ts`: obydlí → modla/svatyně →
  posvátný dub → čtverce), zvýraznění, značky na minimapě (`sacredMinimapMarks`), stavitelé
  u staveniště (`villager-plan.ts`) a jabloně sadu se vyhnou koruně posvátného dubu. Vývojový
  náhled má tlačítka Modla, Svatyně, Ukázka svatyní a „Mýtit les s posvátným dubem / hájem“;
  náhled staveb (/dev/buildings) kreslí modlu a svatyni po fázích svým potrubím.
  **Rozpad opuštěné modly a svatyně** (abandonment.md, `structure-decay.ts` – čisté funkce,
  testy): stupeň `structureDecayStage` jako u obydlí (≥ 70 / 45 / 20 %), díly `sacredDecayParts`
  – celá navštěvovaná = hotový model, opuštěné svatyni vyhasnou ohniště hned (díly staveniště
  a `shrine-fires-cold`, bez dýmu), sešlá zšedlá modla s mechem bez obětin, nakloněná a rozpadlá
  se kloní (`sacredLean` – ≈ 12° a 28°, směr podle id; `leanPoint` posune vrcholy před položením
  na terén) a zarůstá; zbytek `sacredRuinParts` (padlá modla u pahýlu zapadá do trávy, příkop
  svatyně se srovná – `heightScale`). Díly `models/sacred/sacred-decay.glb` z `sacred.py` (čtvrtý
  argument `decay`; načtou se až s první chátrající stavbou, do té doby nejbližší díly
  staveniště – `DECAY_SUBSTITUTES`); zarostlá plocha a příkop svatyně dostanou ve scéně trávu
  terénu po světových souřadnicích (`overgrow`). Plot opuštěného hřbitova a ohrady `decayFence`
  podle `fenceDecayAmount` (po dvacetinách), mohylky zarůstají a slehnou se s ním; spadlý plot
  hřbitova (stav 0 – `cemeteryFenceGone`) zmizí úplně, zůstanou
  jen mohyly (Martin, 19. 10. 2026). Náhled:
  /dev/buildings tlačítko **Rozpad staveb** (modla, svatyně, hřbitov, ohrada – stejný posuvník
  ▶ Rozpad jako obydlí, `showcaseAbandoned`), přepínač **Oprava staveb** (posuvník = průběh
  opravy – `showcaseRepair`). Opravovaná svatyně (`SceneSacred.buildings[].repairing`) má ohniště
  studená až do konce opravy (`sacredDecayParts(…, cold)`, bez dýmu).

- **Zemnice ve dvoře a plot po ní** (trade.md – Dvůr od prvního dne): nová ves začíná zemnicí
  uprostřed políčka domu vchodem ke dvoru (`plotHouse` s dvorem; záhony kolem `MANOR_HOUSE_RECT_M`,
  takže se při přestavbě na dvorec nehnou plot, brána, záhony ani cvičiště). Během stavby zemnice
  je jen vytyčení obou políček (`plotStakingLine`, plot ve fázích zemnice není). Po jejím dostavění
  plot roste podle stavby `manor-fence`: `manorFenceProgress` (`manor-fence-scene.ts`, práce ku
  ceně) → `SceneDwelling.fence` (jen dokud plot není hotový) → `manorFencePlot` (kůly 0–0,45,
  výplet 0,45–0,9, záhony 0,9–1 – podíly jsou jen kreslení, návrh Clauda) → `plotViews`; brána
  s modelem `dvorec-gate.glb` se osadí, až je výplet hotový (`rails ≥ 1`). Cvičiště na dvorku
  (`trainingGroundOf`) stojí až s hotovým plotem (`fence` chybí / 1); zemnice na dvoře se nerozpadá
  jako volná (`dwellingDecayStage`, `plot.yard`). Ukázka „Dvorec – zemnice ve dvoře“ na
  `/dev/buildings` (`ShowcaseModel.yardFence` – první půlka průběhu zemnice, druhá plot).
- **Cvičiště na dvorku dvorce** (lord.md – Terče a cvičiště na dvorku; Martin 22. 10. 2026: „Na
  dvorku vojvodova dvorce tak musí být terče na lukostřelbu.“; podoba návrh Clauda): jen scéna –
  není stavba ani překážka, nemá stav, síť pěšin ani vrstvu překážek nemění.
  `training-ground-layout.ts` (čisté funkce, testy): `trainingGroundOf` – dvorec s dvorem má
  cvičiště vždy (`manorTrainingGround`): střelnice `RANGE_M` = 20 m podél delší osy pruhem vedle
  domu (≈ 0,35 strany políčka od osy), 2 terče 1,8 m před koncem dvora (bez zástěny – Martin 24. 10. 2026: „To cvičiště by takhle nemělo předsahovat plot. Stačí, když odebereš tu zástěnu za terči“);
  brána je uprostřed konce dvora, pruh ji míjí. Na druhé straně dvorku cvičný kůl u plotu, stojan
  se zbraněmi, dvě místa pro dvojice a u brány kůl na koně. Záhony dvorce pruh střelnice vynechají
  (`rangeStrip` v `homestead-layout.ts`). Bez dvorce (`hutTrainingGround` – jen když rodina dnes
  cvičí, `labor.lord.home`): 1 terč ≈ 10 m od obydlí na straně odvrácené od ostatních obydlí
  (osamělé obydlí – před vchodem) a kůl stranou. Modely `training.glb` (`tools/blender/training_ground.py`,
  vlastní CC0, paleta 8 × 1 px, jeden materiál) – `training-ground.ts` v nehybných instancích
  (měřítko jako postavy – `FIGURE_SCALE`), instance jen při změně cvičiště.

- **Řemeslné dílny** (ve hře od 18. 10. 2026, pravidla v [docs/design/crafts.md](../design/crafts.md),
  jádro a rozhraní viz Ves – Řemesla): `public/models/crafts/`
  hrnčíř, kovář a tesař (polozemnice s přístřeškem o `PORCH` 3,6 m vpředu, pod ním pec / výheň
  s kovadlinou, u tesaře kozlíky s otesávaným trámem, špalek se sekerou, kola a zásoba trámů –
  wagons.md), uhlíř (zemnice s mechovou střechou a koši uhlí – bez hráně polen a lopaty u domu)
  a samostatný milíř (`milir.glb` – ve hře samostatná stavba u skácených buků, crafts.md – Milíř
  u skácených buků; `MILIR_OFFSET` v `crafts.py` = `MILIR.offset` jen pro ukázky a převod starých
  vsí). Tvary bere `crafts.py` z `dwellings.py` (ten má proto
  `if __name__ == "__main__"`), sedí do jam obydlí (hrnčíř, kovář, tesař = polozemnice, uhlíř =
  zemnice).
  Atlas: `tools/blender/craft_atlas.py` (atlas obydlí + pec, kámen, zem milíře, uhlí…; varianta
  `atlas-moss.jpg` s mechem místo slámy). Postup v hlavičce `crafts.py`, ikony
  `icons.py hrncir,kovar,tesar,uhlir,milir`.
  **Fáze stavby** řemesel: `village-construction.ts` má tabulku fází pro každý druh
  (`ConstructionKind` = obydlí + `CraftKind`; dílny na fázích svého obydlí + přístřešek, pec /
  výheň / tesařské pracoviště `carpentry`, dílna, uhlíř mech místo došků, milíř zvlášť), díly
  v `public/models/crafts/construction.glb` a `construction-moss.glb` (předpona druhu). Obydlí se
  tím nezměnila. **Tesař** (`tesar`, díly `tesar-trestles` / `-beam` / `-block` / `-beams` /
  `-wheels` / `-chips`) je ve scéně hotový – model, staveniště, místa řemeslníků (`modelSpots`),
  bez dýmu (`modelVents`), ušlapaná tráva i pod přístřeškem (`hasPorch`, `PORCH_WORKSHOPS`);
  řemeslo `carpenter` (Ves – Tesař a vozy) má `CRAFT_MODEL.carpenter = 'tesar'`.
  Dílny bez hráně polen: hrnčíř a kovář mají místo dílu `wood` díl `yard` (koše), uhlíř jen koše
  uhlí (fáze `workshop` – díl `coal`).
  **Náhled všech staveb** bez databáze: http://localhost:3010/dev/buildings (`building-showcase.ts`,
  staveniště `showcase-sites.ts`, posuvník a přehrání stavby; v produkci 404). Za řadou staveb
  pole, hřbitov a sad po čtvercích – kreslí je herní `VillageRenderer` (bez obydlí) podle
  `showcaseGrounds` v `building-showcase-layout.ts`: pole zakládání → brázdy → osev, pak jen
  jako náhled zelené a zralé obilí a strniště (`FieldLook` / `crop` dílu v `SceneVillage`, server
  ho zatím neposílá), hřbitov vytyčení → kůly → plot → přibývající mohyly podle významu
  (`showcaseMounds` – místo vybírá jádro), sad vytyčení → kůly
  → sazenice → rostoucí stromky → jablka. Vpravo vzadu dílna tesaře a pahorek s vozy (**Vozy**,
  **Další vůz zblízka**, **Sledovat vůz** – Vozy se spřežením níž).
- **Spřežení na poli** (oxen.md – Spřežení zůstane na poli, 24. 10. 2026): orba za herní den
  (`PLOUGH_DAY_DEBUG`) jede po pruzích dne celý den bez ranní cesty a večerního návratu; cesty
  dne jsou v `SceneVillage.ploughLegs` (`out` – výjezd / přesun, `home` – návrat, spočítá je
  prohlížeč z cílů `outGoals` / `homeGoals` – `withCartRoutes`, web-ui.md; `stand` – den bez orby,
  stojí na čele) a `ploughRoute` je přidá jen ve dny, kdy k nim
  došlo (podrobně village-livestock.md – Orba za herní den).

- **Seno mimo stavby a cesty** (issue #3, Martin 22. 10. 2026: „nesmí tyto snopy být na cestě, na
  budovách (včetně zahrádek), v ohradách (sežrala by je zvířata), ani na humně“):
  `FieldRenderer.updateFields` po složení kupek a stohů (`hayOf`) vyřadí ty, které leží na pásu
  cesty či pěšiny (`TrackMask.at < 0,5`) nebo do `HAY_CLEAR_M` (1,2 m) od plochy z `hayBlockers`
  (`building-clearings.ts`): obydlí a dílny (půdorys i pozemek s dvorkem), ruiny, celé čtverce
  ohrad (plot je odsazený dovnitř), hřbitovů a sadů, humna, obilné jámy, milíře, rudiště, jámy
  po rudě, posvátná místa. Rozmístění v `hayOnSquares` zůstává deterministické, vyřazuje se až
  po něm; klíč sena (`hayKey`) nese i podpis ploch a cest, takže nová stavba seno přestaví.
- **Dno obilné jámy** (issue #3): hrdlo `grain-pit-layout.ts` je vždy zakryté – zrno (hladina
  stoupá s plností o `GRAIN_RISE_M`), u prázdné jámy hliněné dno `FLOOR`; materiál má `zOffset`,
  aby louka neprosvítala. Bez nové textury, jen barvy vrcholů.

## Dobytek výpravy po kusech ve scéně (groups.md, řádky 47–49; plán 2026-12-08-captives-forest-herds – Úloha 15, `lib/scene/journey-herd.ts`)

- **Šik** – kusy nemají polohu (cesta je jedna pro hlouček – journey.md, Dobytek po kusech);
  `herdFormation(pos, heading, count)` (čistá funkce) je staví v řadách nejméně po třech (√ kusů)
  za pasákem: první řada `HERD_PIECE_M.behind` 3 m, rozestup 1,8 m (návrh Clauda). `herdPieces` – za
  lidmi hloučku, jak jsou nakreslení (střed lidí posunutý o poloměr hloučku dozadu,
  směr prvního člověka); krok jen, když hlouček jde (`speed` lidí nad `STAND_M_S`). Stádo bez lidí
  (bez pasáka, i cizí) stojí na místě hloučku a hledí k cíli – mezi stavy ze serveru neklouže.
- **Kreslení** – `ArmyRenderer` kus kreslí jako instanci meshe dobytka (`army-sheep`, `army-goat`,
  `army-pig`, `army-cow` – modely `/models/fauna/*.glb`, `createAnimalMesh` z `livestock.ts`), krok
  nohou podle délky kroku druhu (`strideOf` z `livestock-motion.ts`); `ArmyAnimal.species` umí i ovci,
  kozu a prase. Stojící kusy překreslení neudrží (`write` – kreslí se jen při změně).
- **Výběr** – `ArmyRenderer.herdHit` (vlastní kus s id – `pickHerdPiece`, 14 px od průmětu kopyt až
  hřbetu), `herdInView` (dvojklik), kroužek pod vybranými kusy jako pod lidmi (`selectJourneyHerd`
  ← `SceneWarView` ← `LandscapeScene.setSelection` – `selectedHerd`). Cizí kusy se nevybírají.
  E2e háček `herdPieces` (kusy výprav a stád vsi).

## Nadzemní dům ve scéně (log-house.md – Scéna; plán 2026-11-12-log-house – Úloha 5)

- **Modely:** každý typ obydlí má vlastní model – `ConstructionKind` i `ModelKey` jsou přímo
  `DwellingType` (bez mapování na polozemnici a dvorec). `srub.glb` / `srub-construction.glb`
  a `dvorec-srub.glb` / `dvorec-srub-construction.glb` (`build_log_house` v `dwellings.py`, pátý
  argument `srub`; týmž během vzniká i `rychta.glb` – `LOG_HOUSES['rychta']`, `model_only`, bez dílů staveniště) se načtou jako dvorec až s prvním takovým obydlím ve vsi nebo s duchem při
  umisťování (`LAZY_DWELLING_TYPES`, `lazyDwellingUrls`, `loadLazyDwelling`, `ghostModel`). Díly
  srubu mají kosti variant rozměrů (`shapeableAs` – předpona `srub`), srubový dvorec ne (předpona
  `dvorec`). Střecha srubu přečnívá vpředu 0,8 m, vzadu jen 0,45 m (`back_overhang`, `ShiftedParts`
  v `dwellings.py`) – v zadních rohových variantách pozemku nesmí přes plot.
- **Bez jámy, šíje a valů:** `PIT_SHAPES.srub` / `['dvorec-srub']` mají hloubku 0 (obdélník je
  vnější líc stěn pro drn, vyšlapanou hlínu, kopřivy a slepice), `hasPit` – terén se pod srubem
  neprořízne (`updateDwellings`, `updateRuins`), `dwellingGround` jámu nekreslí.
- **Stadia** (`CONSTRUCTION_PHASES.srub` / `['dvorec-srub']`, `logHouseSchedule` – návrh Clauda):
  vytyčení, drn, základové kameny (fáze `stones` místo kopání), věnce kmenů (9, zůstanou – srub se
  neomazává) a ostění dveří, krov (vaznice, sloupy, hřebenová vaznice, krokve 5 / 9), latě
  a prkenné štíty s dýmníkem (fáze `boards` místo výpletu a mazanice), došky (9 / 12 řad), hřeben,
  u dvorce řezby (`carve`), pak plot pozemku a záhony. Bez hromady hlíny a proutí; rekvizity mimo
  střechu (`SITE_PROP_PLACES`).
- **Rozpad a zbytek** (`logHouseRemains` v `dwelling-decay.ts` – návrh Clauda): díly rozpadu
  v `decay.glb` má jen obydlí s jámou. Sešlý a propadající se srub stojí celý (plot a záhony se
  rozpadají, kopřivy rostou jako jinde), zřícený jsou jen základové kameny a tři věnce kmenů
  ležící na nich, zbytek po zániku kameny s jedním věncem, od poloviny zarůstání jen kameny –
  díly staveniště srubu v instancích (`logHouseRemainViews` v `updateConstruction`, hotový model
  zmizí – `remainsShown`); žádná prohlubeň ani trámy na dně. Srubový dvorec se zatím nerozpadá
  (`dwellingDecayStage`, jako dvorec), zbytek po něm stejně jako po srubu.
- **Ostatní:** okap a dýmník (`SHAPES`, `SMOKE_VENT` v `dwelling-decor.ts`), kopřivy
  (`HOUSE_NETTLES_M`), oheň (`HOUSE_HALF_M`, `HOUSE_CLEAR_M`), slepice srubu jako u polozemnice
  (`chickensFor`). Ukázka staveb (`/dev/buildings`): nadzemní dům na pozemku v zadním rohu
  (`LOG_HOUSE_AT`) a srubový dvorec vedle dvorce (`LOG_MANOR_AT`).

## Klát a rám s kůží (hides-honey.md – Ve scéně; plán 2026-11-14-hides-honey – Úloha 9)

- **Data:** `SceneVillage.wares?: { beesOut, frames, day }` (`sceneWares` ve `village-view-scene.ts`).
  `beesOut` = `beesFlying(day)` (květen–září), `frames` = `ceil` součtu kůží a kožešin ve všech
  várkách `wares.curing` – kůže tedy visí na rámu po celou dobu zpracování, ne jen v den, kdy se
  vzala do práce (návrh Clauda). `day` slouží jen k rotaci obydlí s rámem.
- **Umístění** (`wares-placement.ts`, čisté funkce, tvar okapů je `DWELLING_EAVES` z
  `dwelling-decor.ts`): `hivePlacement` – klát u boční stěny `eaveX + 0,8 m` za okapem, `0,6 m`
  před zadním koncem střechy, česnem ven (−x modelu); kdyby stál v pásu slepic (`chickenBox`, u
  dvorce), odsune se za jeho zadní okraj. `hideFramePlacement` – rám `1,5 m` před přední stěnou
  (`frontY`), `eaveX − 0,6`, nejméně za předním okrajem pásu slepic. `hideFrameDwellings` – z
  obývaných obydlí podle id od indexu `day mod n`, `min(n, frames)` obydlí.
- **Kreslení** (`wares-renderer.ts`, vzor `ThreshingFloorRenderer`): modely
  `models/wares/hive.glb`, `hive-bees.glb`, `hide-frame.glb` načtené líně jako sloučené meshe v
  instancích (`thinInstanceSetBuffer`); klát u každého hotového obydlí (při `beesOut` model se
  včelami), rám u vybraných. Přestaví se jen při změně klíče `waresKey` (domy, tvar, včely, počet
  rámů, den při rámech) a vrátí `true` do `needsRender`.

## Vypletený dům ve scéně (log-house.md – Dům s vypletenými stěnami)

- **Model** `vypleteny.glb` / `vypleteny-construction.glb` (`build_wattle_house` v `dwellings.py`,
  pátý argument `vypleteny`; `WATTLE_HOUSE` – stěny 4,6 × 5,6 m, kůly po ≈ 1,15 m vystupující
  z mazanice, střecha jako srub – vpředu 0,8 m, vzadu 0,45 m): líně jako srub
  (`LAZY_DWELLING_TYPES`), kosti variant rozměrů (`shapeableAs` – předpona `vypleteny`).
- **Bez jámy** (`PIT_SHAPES.vypleteny` hloubka 0), okap a dýmník (`SHAPES`, `SMOKE_VENT`),
  kopřivy, oheň a slepice jako srub; dům na pozemku `LOG_HOUSE_RECT_M` (`houseRectOf`).
- **Stadia** (`CONSTRUCTION_PHASES.vypleteny`, `wattleHouseSchedule` – návrh Clauda): vytyčení,
  drn, kůly (`piles`, fáze `posts`), krov, latě a výplet po řadách (`wattle-1` … `wattle-3` –
  dvě řady stěn a štíty), omazání (`daub-k` nahradí `wattle-k`), došky (9 řad), hřeben, plot
  a záhony. Proutí (`rods`) leží na staveništi, dokud se plete.
- **Rozpad** (`wattleHouseRemains` v `dwelling-decay.ts` – návrh Clauda): sešlý a propadající se
  stojí celý, zřícený jsou kůly a spodní řada mazanice sesutá níž, zbytek po zániku do poloviny
  zarůstání jen hrouda mazanice. `remainsShown` čeká, až jsou díly zbytků načtené.

## Nadzemní dílny ve scéně (workshops.md – Ve scéně; plán 2026-11-15-workshops – Úloha 5)

- **Model:** dílna řemesla na obydlí `vypleteny` / `srub` je dům toho typu a vedle
  `pristresek-<model>.glb` (`workshopModelKeys(craft, type)` ve `workshop-layout.ts` →
  `{ house, side }`; dnešní dílna `{ house: CRAFT_MODEL[craft], side: null }`). Přístřešky jsou
  v `CRAFT_MODEL_KEYS` (`crafts/`), `ModelKey` obsahuje `ShedModel`. Stahují se jen modely
  dílen, které ves kreslí (`craftModelsShown` – dílna, u nadzemní dílny přístřešek, milíř
  a zemnice u něj; `loadCraftModel` po jednom, dílna postavená později se dočte v `updateModels`
  a dokreslí), a duch umisťované dílny (`loadWorkshopModels`, `ghostModel`).
  `loadLazyDwellings` načítá dům i u dílny (`houseModelOf`). Předpona `pristresek` nemá
  `CONSTRUCTION_BASE`, takže `shapeableAs` přístřešek variantě rozměrů neprotahuje.
- **Poloha přístřešku:** počátek na ose pravé boční stěny v polovině její délky (`shedOrigin(type,
frame)` – `maxX` domu po variantě rozměrů, střed `minZ`…`maxZ`), `shedToWorld(position, frame, type,
dx, dz)`: `dx` od stěny ven, `dz` podél ní. S variantou rozměrů se přístřešek nenatahuje, jen se
  posune se stěnou (jádro `workshopFootprints`). Vyklízená plocha je o `workshopSideM` širší na +x
  (`clearanceRect`, `houseArea`, `dwellingArea`, `dwellingHideShape` berou `craft`; ušlapaná tráva
  `trampledArea` u nadzemní dílny nepřidává přístřešek vpředu).
- **Místa řemeslníků** (`craftSpots(craft, position, frame, type)`, tabulka `SHED_SPOTS`): obsluha
  stojí z vnější strany obsahu pod přístřeškem čelem ke stěně (kruh a pec hrnčíře, kovadlina a
  měchy kováře, kozlíky a kolo tesaře, hromada dřeva uhlíře). `House.type` nese typ obydlí
  dílny do plánu postav (`craftsmen`). Dým: `workshopVents(…, type)` (`SHED_FIRE`).
- **Dvůr** (`craft-yard-layout.ts`): `CraftYardView.type` – u nadzemní dílny se souřadnice dvora před
  přístřeškem dnešní dílny otočí o 90° a posunou za boční přístřešek (`at` a `direction`), takže
  pec, houba, jáma s hlínou i rozdělaný vůz leží u přístřešku ve vyklízené ploše.
- **Staveniště** (`workshopSiteParts` ve `village-construction.ts`): dům se staví v podílu práce
  `workshopHouseShare = DWELLINGS[type].cost ÷ workshopCost(craft, type)` (nejvýš 0,9 – uhlíř
  nemá přirážku), jako `constructionState(type, houseProgress)`; potom přibudou sloupky
  (`pristresek-<model>-posts`), krokve, došky a obsah v pořadí `SHED_STEPS` (díly v
  `crafts/construction.glb`). `siteKind` vrací typ domu, `houseProgress(d)` podíl domu; dílny se dál
  nerozpadají po dílech.
- **Umisťování:** duch je dům typu (`PlacementMode.type`) a vedle duch přístřešku
  (`VillagePlacement.shed`); `PlacementResult` dílny nese `type`.
- **Ukázka staveb** (`/dev/buildings`): osm dílen (4 řemesla × vypletená a roubená, `overgroundWorkshop`)
  – `ShowcaseModel.shed` je hotový přístřešek vedle domu, staveniště ukazuje jen dům.

## Zemnice u milíře a nosiči na tyči (workshops.md – Uhlíř; plán 2026-11-15-workshops – Úloha 6)

- **Data:** `SceneVillage.burnerCamps` (`SceneBurnerCamp` – střed, natočení, `built` po 5 %,
  `occupied` = hotová zemnice a milíř pálí, `overgrowth` opuštěné). Čisté funkce
  `lib/scene/burner-camp-layout.ts`: `campLook` (rozestavěná = jen díl `milir-zemnice-logs` z
  `construction-moss.glb`, hotová model `milir-zemnice`; opuštěná sesedá o `0,6 × overgrowth` m
  a střecha se nakloní o `12° × overgrowth` – `campUp` dává svislou osu napříč vchodem),
  `campsKey` (klíč překreslení – `occupied` ho nemění), `campEntrance` (před vchodem, osa +z
  modelu – `CAMP_ENTRANCE_M`), `POLE_SPACING_M` (2,4 m).
- **Kreslení** (`village-renderer.ts`): hotové a opuštěné zemnice jsou instance `milir-zemnice`
  (`ModelKey`, `CRAFT_MODEL_KEYS`) v `updateModels`, rozestavěné klády instance dílu
  `milir-zemnice-logs` v `updateConstruction`; obojí se přepočítá jen při změně `campsKey`.
  Pata `campBaseHeight` = nižší z výšky středu a průměru rohů půdorysu.
- **Postavy** (`villager-plan-crafts.ts`): `poleCarriers` (volá je `smithFetchFigures`; podíly
  s `pole`) – dvě postavy po téže trase kovárna ↔ milíř (`walkRoute`), obě stejnou rychlostí
  (pomalejší z nich); zadní jde o `POLE_SPACING_M` později po téže trase (`polePoses`).
  K milíři `walk`, zpět `carry-pole` (přední) a `carry-pole-back` (zadní), v kovárně zmizí. S `pole`
  `smith` / `smith-son` jde uhlíř nejdřív sám od milíře ke kovárně (`walk`), partner je do té
  doby doma. `campSitters`: jeden muž domácnosti uhlíře, který po práci dne zbyl, sedí (`sit`)
  u vchodu zemnice čelem k milíři, jen s hotovou zemnicí a pálícím milířem.
- **Provoz** (`trafficRoutes` ve `villager-plan-traffic.ts`): s hotovou zemnicí a pálícím milířem
  vychází proud uhlíře od vchodu zemnice (bez minimální vzdálenosti `KILN_COMMUTE_MIN_M`), jinak
  od dílny ve vsi.
- **Panel milíře** (`kiln-view.ts`, `KilnBody`): `KilnFetcher { age, role }` – dnešní dvojice
  u tyče: uhlíř se synem, uhlíř s kovářem, uhlíř se synem kováře (věky z `LaborShare.ages`, role
  z `pole`); vůz se sedlákem dál zvlášť.
- **Zatím ne:** výběr zemnice kliknutím, zemnice v cizí mapě a při nájezdu, noc (uhlíř spí
  v zemnici), keře a kameny pod zemnicí se neskrývají.

## Molo ve scéně (boats.md – Molo; plán Monoxyly a molo – Úloha 5)

- `SceneVillage.piers` (`ScenePier` – id = id stavby, `position` = pevný konec na břehu s natočením
  k vodě, `built`, `progress`, `demolition`; sestavuje `scenePiers` ve `village-view-scene.ts`,
  bourané molo je staveniště pozpátku jako humno). Kontrola umístění v prohlížeči podle nich zná
  půdorys (`PlacementVillage.piers`).
- `scene/pier-layout.ts` – `pierGeometry` (čistá funkce bez Babylonu: paluba `PIER.lengthM ×
PIER.widthM` 0,45 m nad hladinou, kůly sahají pod hladinu, paluba začíná tam, kde břeh klesne k její
  úrovni), `pierStage` (fáze podle průběhu stavby: kůly → nosníky od 1/3 → paluba od 2/3), `piersKey`,
  `riverWaterY` (hladina řeky u bodu z `riverNetwork` krát `HEIGHT_SCALE`; bez řeky výška terénu).
  `scene/pier-renderer.ts` (`PierRenderer`) kreslí všechna mola jednou sítí s barvami vrcholů, přestaví
  se jen při změně `piersKey`; `VillageRenderer.update` ho volá s `village.piers`.
- `scene/dugout-geometry.ts` – `addDugout` (vydlabaný člun jako síť s barvami vrcholů, přesunutý
  z ozdobného přístaviště; kreslí ho `BoatRenderer` a dílna tesaře – Molo a čluny níž).
- Výběr: klik na půdorys `pierFootprint` (`village-picking.ts`, cíl `{ kind: 'pier', id }`),
  obrys v `selection-highlight.ts`, panel `PierBody` (`selection/pier.tsx` – průběh stavby; Opustit /
  Zapálit jako u humna).
- Ukázka `/dev/buildings` – čtverec Molo (`showcasePier`).

### Molo a čluny (boats.md – Monoxyly; plán Monoxyly a molo – Úloha 11)

- `SceneVillage.boats` (`SceneBoat` – `id`, `condition`, `moor` = kotviště, `job` = dnešní jízda,
  `route` + `down`) sestavuje `sceneBoats` ve `village-view-crafts.ts` (jen ves s hotovým molem a
  čluny): čluny doma v pořadí id střídavě u mol v provozu (`boatSlot`), podíl práce `haul` s `boat`
  vezme jeden volný člun, cíl jízdy dává `cartGoalToday` jako u vozu, trasa je `boatRoute` po síti
  řek (`riverNetwork`) od kotviště k okraji vody u cíle (`down[i]` = úsek `i → i + 1` jede po
  proudu podle hladiny osy); člun na výpravě (`boatsAway`) pluje po proudu k okraji osy řeky,
  člun výpravy na trh otočené tlačítkem Domů (trade.md – Návrat výpravy) od rána dne otočení
  (`MarketTrip.turnedDay` ≤ den scény – `homewardBoats`) tutéž trasu zpět s `job.home`.
- `scene/boat-layout.ts` – `boatSlot` (kotviště `k`-tého člunu u mola: bokem k palubě před špicí,
  strany střídavě, další vedle prvních), `boatAt(boat, nowS)` (čistá funkce času: po proudu
  `BOATS.downMps`, proti `BOATS.upMps` ve skutečném čase; na konci trasy stání `BOAT_DWELL_S`,
  oběh tam–stání–zpět–stání s posunem podle `id`; člun výpravy po doplutí mimo mapu – null;
  otočený domů – `job.home` – je `BOAT_AWAY_S` za okrajem a pak pluje proti proudu od konce trasy
  k molu, oběh `BOAT_AWAY_S` + zpět),
  `boatsMove`, `boatsKey`. `scene/boat-renderer.ts` (`BoatRenderer`) – jedna šablona sítě z
  `addDugout` a kopie se sdílenou geometrií pro každý člun; `animate` (volá ho `animateOxen`) člun
  jen posune a natočí na hladinu (`riverWaterY`) a vrací true jen dokud se některý hýbe
  (`needsRender`); při omezeném pohybu čluny stojí u mola. Síť se přestaví jen při změně `boatsKey`.
- Rozdělaný člun u tesaře: `SceneCraftYard.boat` (`boatBuildStage` ve `village-view-crafts.ts`: 1
  kmen na špalcích, od `BOAT_BUILD_STAGES.hollowed` vydlabaný žlab, 3 hotový člun), kreslí ho
  `craft-yard-layout.ts` (`CARPENTER_BOAT` za rozdělaným vozem, `carpenterBoat`; dvůr tesaře s
  člunem má `hasCraftYard`).
- Výprava člunem (`caravan-view.ts`, `SceneExpedition.boats`): karavana nemá nosiče ani vozy a nenese
  zboží – lidé jedou na člunu, který kreslí `BoatRenderer`.

## Most ve scéně (bridges.md – Rozhraní; plán Mosty, mýto a karavany – Úloha 16)

- `SceneVillage.bridges` (`SceneBridge` – id = id stavby, `kind`, `ends` = `Bridge.ends`, `built`, `progress`,
  `gone` (`BridgeLoss`) u zaniklého, `demolition`; sestavuje `sceneBridges` ve `village-view-scene.ts` –
  hotové a zaniklé z `VillageState.bridges`, rozestavěné z `Construction.bridge`, bourané dřevěné je
  staveniště pozpátku jako molo). Kontrola umístění v prohlížeči podle nich zná pás mostu
  (`placementVillageFromScene` – stojící a zaniklé v `PlacementVillage.bridges`, rozestavěné jako
  `constructions[].bridge`); `ends` je tentýž údaj, který čte `PathVillage.bridges`.
  Vozové cesty a spřežení v prohlížeči (`cart-routes.ts`) dostanou mosty ze serveru ve `cartWorld.village`
  (`cartWorldOf` → `pathVillageOf`), jinak je scéna nepočítá.
- `scene/bridge-layout.ts` – `bridgeGeometry` (čistá funkce bez Babylonu): `bridgeProfile` – vrch mostovky
  na koncích v terénu, uprostřed nejméně `BRIDGE_CLEARANCE_M` (1,5 m, návrh Clauda – jen scéna, člun
  pod ním proplouvá) nad hladinou (parabola; hladina = větší z hladiny řeky u středu a dna koryta pod osou).
  Dřevěný: dvojice pilot po ≈ 4 m (`bridgePileRows`), příčné a podélné nosníky, prkna 4 m široká
  a zábradlí s kůly. Kamenný: pilíře a opěry, jedna klenba na ≈ 8 m (`bridgeArchCount` – výplň po
  0,6 m plátcích nad obloukem), mostovka 0,6 m a parapet. `bridgeStage` – fáze podle průběhu stavby
  (piloty či pilíře → nosníky či klenby od 1/3 → mostovka od 2/3 → zábradlí od 0,9). Zaniklý most
  zůstane jako pahýly pilot (spálený ohořelé, `gone: 'burned'`) a nízké pilíře kamenného; `bridgesKey`.
  `scene/bridge-renderer.ts` (`BridgeRenderer`) kreslí všechny mosty jednou sítí s barvami vrcholů
  (materiál jako molo), přestaví se jen při změně `bridgesKey`; `buildMesh` dává i ducha.
- Umisťování: `scene/bridge-placer.ts` (`BridgePlacer`, `PlacementMode` `bridge`) – klik na vodu, [ a ]
  natočí osu po 5° (`BRIDGE_TURN_STEP_DEG`, nejvýš `BRIDGE_TURN_MAX_DEG` 15°), duch je hotový most
  (`VillageRenderer.bridgeGhost`), obrys pásu (`bridgeFootprint`) zeleně či červeně, důvod a cena v bublině
  u kurzoru (`mode.check` = `bridgeSpanAt` + `checkBridgePlacement`, stejně jako server). Shift staví dál.
  Čekající stavba (`PendingSite` `bridge`) je hned staveniště ve scéně.
- Výběr: klik na pás `bridgeFootprint` (`village-picking.ts`, cíl `{ kind: 'bridge', id }`), obrys
  v `selection-highlight.ts`, panel `BridgeBody` (`selection/bridge.tsx` – průběh stavby, délka, stav dřeva
  `Wear`, oprava `RepairBar`); tlačítko jen **Zapálit** (`StructureUseButtons` – most se neopouští; kamenný
  odmítne server `STONE_BRIDGE_STAYS`, důvod u kurzoru).

## Humno ve scéně (production-chains.md – Humno, Obilné jámy; úloha 5 výrobních řetězů)

Humno je jen mlat bez přístřešku (Martin 21. 10. 2026), mlátí se **holemi** – cepy se tehdy
nepoužívaly (Martin 21. 10. 2026: „ať do něj mlátí holemi“). Místa jsou v osách humna
(`threshing-floor-layout.ts` – `floorPoint`, x napříč 8 m, z podél 10 m, vstup před předkem +z jako
`threshingFloorEntrance`), stejná pro scénu i postavy.

- **Data** (`sceneThreshingFloors` ve `village-view-scene.ts`): `SceneThreshingFloor.straw` (stoh
  0–1 – `threshingFloorStraw` ve `village-view-buildings.ts`, návrh Clauda: roste v srpnu a září
  `STRAW_RISE_DAYS` od loňského zbytku `STRAW_LEFT` 0,3 do plného, přes zimu se zkrmí a podestele
  zpět na zbytek; humno postavené po výmlatu ho má až od příští žně; po dvacetinách),
  `threshing` (dnes podíl `thresh` s cílem humna) a `grainKg` (vymlácené zrno čekající na jámy –
  `grainPitWork.queueKg` rovným dílem na hotová humna, na desítky kg).
- **Kreslení** (`ThreshingFloorRenderer` v `threshing-floor-renderer.ts`, vedle obtisku mlatu ve
  `VillageRenderer`): staveniště po fázích `FLOOR_PHASES` (vytyčení 0–5 %, sejmutí drnu do 35 %,
  hlína do 60 %, kropení a dusání do 90 %, vymazání) – `floorSiteLook`: kolíky a provázek
  (`StakingPegs`, `createStringMesh` jako ohrada) do 35 %, krytí obtisku mlatu, hromada drnů
  (`TURF_HEAP`) a hlíny na mazanici (`CLAY_HEAP`), které přibývají a při dusání a mazání ubývají.
  Hotové humno: rozprostřené klasy (`SHEAF_BED`, nerovná vrstva 16–26 cm – `SHEAF_BED_HEIGHT_M`;
  obtisk mlatu leží o `LIFT.turf` výš se `THRESHING_FLOOR_Z_OFFSET`, nižší vrstva z něj koukala
  jen hrbolky) jen ve dny výmlatu,
  hromádka zrna (`GRAIN_HEAP`, `grainHeapScale` podle kg) – hromady a klasy jsou jedna síť
  s barvami vrcholů (`threshingFloorGeometry`, bez textury); stoh slámy (`STRAW_STACK` v zadním
  rohu) je kupka `models/fields/haystack.glb` (0 A.D., licence v `models/fields/LICENSES.md`)
  do zlata (`STRAW_TINT` násobí texturu silně, `STRAW_GLOW` je vlastní světlo, jinak ji okolní zeleň a opar táhnou do olivy), v instancích, nižší a užší, když ubývá. Přestaví se jen při změně, kterou je vidět
  (`threshingFloorsKey`). Dobytek a slepice mlat obcházejí jako ohradu (`threshingSquaresOf` v
  `livestock-placement.ts`, součást `obstacles` a `villageKey`).
- **Postavy** (`villager-plan-fields.ts`): klipy `thresh` (mlatcí hůl `procedural_stick` ≈ 1,2 m,
  animace `gather_mine` z 0 A.D. – úder oběma rukama shora) a `winnow` (dřevěná lopata
  `procedural_shovel`, animace `farming`) v `man.glb` i `woman.glb` (`tools/blender/people.json`,
  modely CC0, licence v `models/people/LICENSES.md`; bez nového vertex atributu – test ve
  `fauna.test.ts`). `threshingOnFloor`: páry mlatců naproti sobě přes klasy (`thresherSpot`, nejvýš
  `THRESHER_PAIRS` 4, jen v párech – lichý nosí slámu, jediný člověk mlátí sám), každý třetí
  prohazuje u hromádky zrna čelem proti větru (`WINNOW_FACING`, nejvýš 3), další nosí slámu
  z klasů na stoh (shuttle po humně), zbytek obrací klasy za mlatci. Ve hře to hlídá test nad
  simulací (`threshing-floors-view.test.ts` – humno, snopy, srpen → klasy a mlatci na humně).
  Nouzový výmlat (`threshing`): na volném místě u vsi dva páry mlatců a dva prohazovači; porážka
  má dřívější kruh s paličkou (`groundWork`). Stavba humna (`threshingFloorSite`, podíl `build`
  s cílem staveniště humna): paličkou u kolíků, motykou v řadách (drn), u hromady hlíny motykou
  a na mlatu roztírání, dusání holí přes mlat, mazání v podřepu.
- **Nošení**: pěší nosiči snopů (`carriers` – podíl `carry`) nesou snopy obilí a luštěnin z pole na
  nejbližší hotové humno (`sheafFloor` – vstup před mlatem, len domů); bez humna domů jako dřív.
  **Vůz se snopy jede k humnu** (villagers.md – Fáze činností; návrh Clauda): cíl svozu snopů
  s hotovým humnem nese `CartGoal.via` (`sheafFloor` ve `village-view-crafts.ts`, dosah
  `FLOOR_CART_REACH_M` 9 m od středu mlatu); prohlížeč dopočítá `SceneCart.viaRoute` (pole →
  humno → ohrada vozovou sítí – `cartViaRoute` v `cart-routes.ts`, i ve Web Workeru), vůz jede
  prázdný k poli, nakládá, plný k humnu, skládá (`ShuttleRoute.dropM`) a prázdný k ohradě
  (úsek `return` – panel „vrací se k ohradě“, „veze snopy na humno“, „skládá snopy na humně“).
  Zrno z humna do jam (`grainPitWorkers` ve `villager-plan-crafts.ts`): první dva u hrdla
  s motykou, další nosí v koši od vstupu humna, kde zrno čeká (`grainKg`), k jámě po pěšinách.
- **Ukázky**: `/dev/buildings` – Humno mezi plochami (`showcaseThreshingFloor`: posuvník do
  poloviny stavba po fázích, pak výmlat s klasy a rostoucím stohem, na konci plný stoh; bez
  postav), `/dev/landscape` – tlačítko Humno (`dev-threshing.ts`: žně a nosiči snopů na humno →
  výmlat a prohazování → zrno do jam). Vývojová ves začíná bez domů a polí – bez obydlí nejsou
  postavy (`planVillagersWithCrew`), proto ukázka v prázdné vsi přinese šest domů na místě vsi
  a zralé pole vedle humna (`withThreshingDemo`; další krok počítá z vsi bez nich –
  `withoutThreshingDemo`) a lidi práce dne podle domů (víc práce než lidí by nechalo mlatce bez
  prohazovačů).

## Kovárna a hrnčíř ve scéně (production-chains.md – Kovář; crafts.md – Hlína hrnčíře; úloha 6 výrobních řetězů)

Dvůr dílny je jedna síť s barvami vrcholů bez textury (`craft-yard-layout.ts` – čisté funkce,
`CraftYardRenderer` v `craft-yard-renderer.ts`, volá ho `VillageRenderer`), přestaví se jen při
změně, kterou je vidět (`craftYardsKey`), a nevrhá stín (jako hromady humna). Místa jsou v osách
modelu dílny (x napříč, z k vchodu – jako `PORCH_SPOTS`), s variantou rozměrů domu se posunou
(`shapedToWorld`), a leží ve vyklízené ploše dílny (`DWELLING_CLEARING_M` – před vchodem do 7,5 m;
hlídá test). Klíč zná z práce dne jen tavbu (pec se mění jen při ní), žár pece sedí nad
`decalHeight` jako síť.

Hrnčíř u kruhu sedí na špalku (vlastní klip `wheel` – předklon, ruce na hrnci 0,45 m před patou,
pravá noha roztáčí kruh; místo `PORCH_SPOTS.hrncir[0]` 0,6 m od středu kruhu, pánev na přední
hraně špalku). Ženy u dojných zvířat (`milkers`) dojí na špalku (`milk`), starší u domů sedí
(`sit`) a chodí se modlit před hotovou modlu či svatyni (`pray` – klip 0 A.D. s rukama k nebi,
role fází `elder-home`). Špalek je prop postavy (`stump`), ne objekt scény – úloha 10 scény.

### Rekvizity fází činností (úloha 9 scény)

Rekvizity jsou **propy postav** v `man.glb` / `woman.glb` (`tools/blender/people.json`,
`people_from_0ad.py`), ne objekty scény: každá má vlastní kloub kostry a v klipu, kde není, má
měřítko 0 (kanály posunu a natočení skrytého propu skript vynechá). Postava tak zůstává jeden mesh
s jedním atlasem a materiálem – žádný další draw call ani vertex buffer (WebGPU: postava má právě
8); cena je ve vrcholech (≈ 7,9–8,1 tisíce na postavu místo ≈ 6) a ve VAT (klouby × snímky).
Klip = animace 0 A.D. + rekvizita (jiný název téže animace): `bind` (povříslo – snop na zemi),
`rake` (hrábě), `pitch` (vidle 0 A.D.), `forge` (kladivo a kleště 0 A.D.), `split` (úder
krumpáče se sekerou a štípací špalek 0,8 m před patou), `sieve` (síto), `pots` (nádoby na zemi),
`carry-tools` / `carry-pots` / `carry-fish` (nůše s nástroji, nádobami, rybami – rychlost chůze
jako `carry`), `snare` (oko – zatím nezapojeno: oka se ve scéně nekreslí, wildlife.md), `cook`
(vařečka a hrnec na ohništi – ženy u dveří `COOK_SHARE` za přadlenami, `villager-plan-folk.ts`).
**Mistři huti** (jen `man.glb`, `MAN_ONLY_CLIPS`; zapojení do plánu postav je zvlášť): `measure` (stojí a drží ≈ 3 m dlouhou lať svisle jako hůl, spodek u chodidla –
`idle_minister_01`, prop natočený a posunutý v `people.json`), `break-stone` (palice a kámen s úlomky 1,05 m před patou –
`gather_mine`), `carry-stone` (nůše s kamením, rychlost jako `carry`), `stoke` (ožeh) a `slake`
(míchadlo) na `farming`, `quarry` (krumpáč bez špalku – `gather_mine`), `dress` (kladivo, dláto,
kvádr před kolenou – `build`), `lay` (kámen 0,35 × 0,25 × 0,2 m v ruce u země – `gather_berries`), `mortar` (motyka a koryto
na zemi – `farming`), `plaster` (lžíce a hladítko, ruce vzhůru proti zdi – klíčový klip nad `idle_relax_m_a`). VAT muže je 412 × 3823 px.
Vlastní klipy mají rekvizitu přímo: `milk` džber, `spin` přeslici, `weave` stav (stojí před
tkající, jen když tká – zapojí úloha 12), `pipe` píšťalu, `drum` buben.
**Volné propy** (bod `seat` – snop, špalek, síto, nádoby, oko, hrnec, džber, přeslice, stav,
píšťala, buben) stojí v prostoru postavy (natáčí se s ní) i v klipu 0 A.D.; nástroje drží ruka
(`prop-weapon_R/L`), náklad sedí na nůši (`prop-back`). Test `villager-motion.test.ts` hlídá,
že klip v GLB svou rekvizitu ukazuje.

- **Pěšiny**: obdélník hotové kovárny a hrnčíře pro pěšiny zahrne dvůr (`WORKSHOP_YARD_PATH_BOX_M`
  v `network-grid.ts` – `dwellingBox`, test v `craft-yard-layout.test.ts`), brána leží před dvorem
  a od vchodu se k ní chodí osou mezi pecí a jámou; pěšina tak nevede přes pec ani jámu ani po
  zjednodušení čáry (dřív ji `SIMPLIFY_M` uřízl přes roh jámy). Kontrola umístění se ptá stejné
  brány (`GateOwner.craft`), `WALK_VERSION` `routes-v6`.

- **Data** (`SceneVillage.dwellings[].yard` – `SceneCraftYard`, village-crafts.md – Kovář):
  `task` (`smelt` tavba / `refine` překování / `forge` kování nástrojů), `bellows` (měchař u tavby),
  `bloom` a `bars` (stupně 0–3), u hrnčíře `clay` (0–3) a `treading`. Stupně jsou návrh Clauda
  („pár stupňů“): houba od 0,05 / 3 / 8 kg, hřivny od 0,05 / 5 / 20 kg na kovárnu, hlína od
  0,5 / 30 / 120 kg (`CRAFT_YARD_STEPS`).
- **Kovárna**: **redukční pec** (návrh Clauda – nízká hliněná šachta ⌀ 0,85 m, výška 1,1 m, jako
  raně středověké kusové pece) stojí vždy před levým rohem přístřešku (`BLOOMERY`), u paty ruční
  klínový měch s hubicí (`BLOOMERY_BELLOWS`); při tavbě žhne uhlí v hrdle, z hrdla šlehá žár
  a jiskry (sprity `fireSprites` z `pyre-fire.ts`, `FIRE_SCALE` 0,2 – `animate` jen v záběru, při
  omezeném pohybu stojí) a stoupá dým z pece místo z výhně (`smeltVents`). **Houba** – 2 / 4 / 6 rezavých
  hrud se struskou vedle pece (`BLOOM_PILE`, `LUMP_SPOTS` – poslední navrchu), **hřivny** –
  hromádka světlých plochých prutů křížem (2 / 4 / 7 vrstev po třech, `BAR`) pod přístřeškem
  u levé stěny (`BAR_PILE`). Obojí je větší a světlejší než skutečnost, aby šlo z herní výšky
  rozeznat (noční ověření 27. 10. 2026), a nižší než polovina pece; dosah hromádek (`reach`)
  hlídá vyklízená plocha dílny a obdélník dvora pro pěšiny. Při překování a kování
  kouří výheň (`workshopSmokes`).
- **Postavy** (`craftsmen` ve `villager-plan-crafts.ts`): při tavbě kovář sype rudu a uhlí z koše
  do hrdla (`smeltSpots` – klip `seed`, šikmo zpředu od houby čelem k peci, uvnitř vyklízené
  plochy), měchař klečí u měchu (`weed`) – dospělý
  z podílu dílny, syn 10–13 z vlastního podílu `craft` s věkem (bere ho z rosteru podle věku);
  kovář sám jen u pece. Při překování a kování kovář u kovadliny s kladivem (klip `build` –
  palička z 0 A.D. `build.dae`), další u měchů výhně a u koryta. Postavy bez nového klipu ani
  vertex bufferu. **Fáze** (villager-phases.ts – village-people.md, Fáze činností): při tavbě
  napřed praní rudy v sítu (`sieve`) a pražení (`winnow` s lopatou), překování s kladivem
  a kleštěmi (`forge`) tempem 0,7, kování nástrojů `forge` 1,3 a odnos nástrojů do cizí
  domácnosti v nůši s nástroji (`carry-tools`); hrnčíř po kruhu či šlapání suší a vsazuje do pece
  (`pots` – sehnutí nad třemi nádobami na zemi), hlídá oheň a nese nádoby v nůši (`carry-pots`);
  uhlíř podle stavu milíře štípe na špalku (`split`), zahrnuje (`hoe`), hlídá (`idle`), vytahuje
  uhlí hráběmi (`rake`) a sype do koše (`fruit`). Rekvizity jsou propy postav – viz Rekvizity
  fází činností.
- **Dílny zlata** (plán 6, gold.md – Pravidla 2, 4, 5; vlastní modely až později – Oznámit 7):
  `CRAFT_MODEL` dává rýžovníku model uhlíře, šperkaři a mincíři model kováře (nadzemní varianty
  mají přístřešek `pristresek-uhlir` / `pristresek-kovar`). **Rýžovník** jde za dne k náplavu,
  kde rýžoval (`WorkshopDay.pan`) – `laborReport` mu dá podíl `ore` s cílem `{ kind: 'ore',
id: dílna, x, z }` na místě náplavu (jako kovář rudu, jen místo `craft` v dílně), postava stojí
  u něj s motykou (`oreDiggers` – bez jámy kolem místa) a panel říká „rýžuje zlato“
  (`personActivity` rozliší rýžovníka podle řemesla dílny z id v cíli). **Šperkař a mincíř** při
  výrobě (`producing`) dostanou z `craftYard` úkol `forge` bez zásob houby a hřiven a ve fázích
  (`planPhases` ve `villager-plan-phases.ts`) mají roli `forge` jako kovář při kování; kouří
  `workshopSmokes`.
- **Hrnčíř**: mělká **jáma s hlínou** před přístřeškem vpravo (`CLAY_PIT`) – val vykopané země
  a hladina hlíny podle stupně (prázdná jáma tmavé dno; kreslí se jen s hlínou nebo šlapáním).
  Když hrnčíř vyrábí, jeden šlape hlínu – pomalu tam a zpět napříč jámou (`treadingLine`, klip
  `walk`, `TREADING`); jeden hrnčíř každý druhý den, s pomocníkem vždy jeden z nich.
- **Ukázka**: `/dev/buildings` – **Kovárna a hrnčíř** (`showcaseCraftYards`, kreslí renderer
  variant): tavba s žárem a dýmem, překování (hodně houby), kování nástrojů (plná hromádka
  hřiven), hrnčíř s plnou jámou a se skoro prázdnou. Bez postav (ty ukazuje ves).
- **Tesař – vznikající vůz** (villagers.md – Fáze činností, Tesař; úloha 11 scény): rozdělaný
  vůz (`SceneCraftYard.cart` – druh a fáze 1–3 z `cartBuildStage` ve village-view-crafts.ts:
  průběh dřevěné práce `Workshop.cart.done` ÷ `CARPENTRY.cartManDays`, od `CART_BUILD_STAGES.wheels`
  0,45 kola, s hotovou dřevěnou prací celý) stojí před dílnou (`CARPENTER_CART` –
  `carpenterCartSpot`, oj podél vchodu). Kreslí ho **cart-renderer.ts z dílů `wagons.glb`** jako
  stojící vůz bez id (`buildingCartPlans` ve village-carts.ts, `CartParked.build`): fáze 1 korba
  rovně spodkem na zemi bez kol (`buildingCartPose`, `CART_BODY_LOW_M`), 2 korba
  s koly (čtyřkolák i s předkem), 3 celý s ojí (`buildingCartParts`) – žádný nový model ani draw
  call. Tesař s pomocníkem stojí u korby (`carpenterCartSpots` – po bocích a u zadku, klip
  `build`), role fází `cart`: otesává díly (`split` – sekera a špalek), staví vůz (póza úlohy);
  vůz čekající na kování už jen stojí (tesař dělá nářadí u přístřešku).

## Divoká zvěř, pes a prut (modely – wildlife Úloha W8; ve scéně W10–W11)

`apps/web/public/models/fauna/wild-{boar,stag,hind,wolf,bear,fox,hare}.glb` a `dog.glb` (pes
z mastifa; vše ≤ 200 kB, 0 A.D., licence v `LICENSES.md` vedle). Stejná pipeline jako dobytek
(`tools/blender/fauna_from_0ad.py` + `fauna.json`): statický mesh a **tři morph targety**
`stride_a`, `stride_b`, `graze` (pes `lie` – mastif ležení nemá, je to póza s hlavou u země),
tedy 3 atributy + 3 targety + „stav“ instance = 7 vertex bufferů pod limitem WebGPU (8).
Skutečné délky: prase 1,5 m, jelen 2,1 m (srnec/samice `wild-hind` 1,9 m), vlk 1,3 m, medvěd
2 m, liška 1 m, zajíc 0,6 m, pes 1,1 m. Zajíc má v základní póze „sloupek“ (sedí), kroky jsou
skok. Pozn.: `wild-hind` je ta samice bez paroží (`animal_deer_01`).

- **Paroží jelena** (`wild-stag`): nové pole `props` ve `fauna.json` – `{"dae", "bone", "anchor"}`;
  statický mesh se přilepí k bodu `prop-antler-node` kostry (v animaci není, dopočte se z klidové
  matice a rodiče) a v každé póze, i klíčové, se hýbe s hlavou; mesh i textura se sloučí do
  jednoho meshe. Klíč `smooth` místo normál 0 A.D. (po rozích, ztrojnásobí vrcholy) nechá Blender
  spočítat normály (medvěd).
- **Prut**: `tools/blender/people_from_0ad.py` – `procedural_rod` (kužel ≈ 3 m, CC0), prop
  `fishing-rod` v `man.glb` a `woman.glb` u bodu `prop-weapon_R`, klip `fish` (klidová póza +
  prut). Bod ruky má v klidové póze ženy jiné osy – ženě prut natáčí `rotate_deg` [−6, 15, 0]
  (muži [−60, 0, 0]), spočtený klíčem `report_tip` s `aim` (směr prutu muže). Vlasec a splávek
  až ve scéně.
- **Řehtačka a oštěp na cestě**: `procedural_rattle` (držadlo, ozubené kolečko, rámeček; CC0),
  prop `rattle` v obou souborech, klipy `walk-rattle` a `idle-rattle` (chůze / klidová póza
  s pravou rukou zvednutou `pose.reach` a řehtačkou nahoru, natočení z `report_tip`); `walk-spear`
  jen v `man.glb` (chůze kopiníka 0 A.D. `infantry/spearman/walk_relax.dae` s propem `spear`,
  rychlost 0,97 – `CLIP_SPEED_M_S`). Bez nového vertex atributu – jen klouby a klipy.
- **Ikony** (`tools/blender/icons.py`): `resources/{boar,deer,wolf,bear,hare,fox,fish,dog}.png`
  z modelů, `spear` (oštěp) a `watch-fire` (pochodeň hlídky) procedurálně.
- Test `apps/web/lib/scene/__tests__/fauna.test.ts` hlídá buffery, morph targety a velikost GLB.

## Divoká zvěř ve scéně (wildlife Úloha W10)

Zvěř je v jádru jen počty – scéna ukáže **pár kusů podle stupně stavu**, ne jedince simulace.
Data: `SceneVillage.wildlife` (`SceneWildlife` – `sceneWildlife` ve `lib/wildlife-view.ts`, volá ho
`sceneVillage`): `shown` (kusy podle stupně 0–3 z `wildlifeView`: jelení 0/4/8/12 rozdělení
v poměru jeleni / laně / kolouši – jelen aspoň jeden, prasata 0/4/7/10 s podílem selat, zajíci
0/1/2/4, liška 1, vlci 0/2/3/5, medvěd 1, když je – `SCENE_WILD_SHOWN`, `sceneWildShown`),
měsíc herního dne, `topPartId` (díl s největší škodou, jen v okně škod), `crowFlocks` (jádro –
podle osetých ha dílů `sown`) a `fishShare` (biomasa ÷ strop).

- **Rozmístění** (`lib/scene/wildlife-placement.ts`, čisté, `planWildlife`): deterministicky ze
  seedu krajiny vsi a dat vsi, na rastru terénu dobytka (`LivestockGround` – sdílí ho
  `VillageLivestock.groundFor`). Stanoviště po 8 m do 320 m od středu vsi: **okraj lesa**
  (`forestEdge`, −7 až +5 m jako prasata vsi, vlci a medvěd, ≥ 45 m od obydlí), **louka před
  lesem** (`verge`, 8–20 m před hranicí lesa na louce – `ForestField` je v lese kladné, ≥ 45 m od obydlí – jelení zvěř; z kamery ji
  nezakryjí koruny, bez `verge` se bere `pasture`; návrh Clauda), **louka** (`pasture`, ≥ 55 m od
  obydlí, i strniště – díl `look: 'stubble'`), **kraj vsi** (22–60 m od obydlí – liška) a **díl se
  škodou** (`topPartId`, červen–srpen; na sousední díly smí). Nikdy ve stavbě, na poli (mimo díl
  se škodou), na hřbitově, v sadu, ohradě ani ve vodě (`free` – schůdná zem a kruhy staveb přes
  přihrádky). Skupiny (`wantedGroups`): rota prasat (v létě na dílu se škodou, jinak okraj lesa),
  laně s kolouchy (na dílu se škodou, když tam nejsou prasata) a jeleni zvlášť – v říji
  (září–říjen) spolu, zajíci každý zvlášť, liška, vlci jen v zimě (prosinec–únor), medvěd
  duben–listopad. Skupina je `Herd` dobytka s trasou ≤ 3 stanovišť 14–34 m od sebe, skupiny
  ≥ 40 m od sebe; kusy v kruhu 2,5 + 0,55 m na kus (osamělé zvíře se toulá do 3 m). Když se
  skupina na díl se škodou nevejde, zůstane na okraji lesa (jelení zvěř na louce před lesem). Bod trasy se přijme jen tehdy, když
  je volná i úsečka z předchozího bodu (vzorky po 4 m, `segmentFree`) a okruh toulání kolem něj.
- **Hra zatím nemá noc** (den a noc jen `/dev/landscape`) – zóny „za soumraku a v noci louky“
  se řídí jen měsícem; noční louky a liška za soumraku až s denní dobou ve hře (návrh Clauda).
- **Pohyb** (`wildlife-motion.ts`): pastva a stěhování po trase jako stádo (`herdState`,
  `herdAnimalPose`, skutečný čas `livestockClock`) s chůzí nejbližšího dobytka (prase → prase,
  jelen a laň → kůň, kolouch → hříbě, vlk a liška → koza, medvěd → kráva, zajíc → slepice).
  Vzácní jsou vidět jen v podílu 20minutových úseků skutečného času (`wildPresent` – vlci 35 %,
  medvěd 30 %, liška 60 %); jinak se zapíšou s nulovým měřítkem. **Příchod a odchod**
  (`presenceWalk`, `APPROACH`): skupina se neobjeví ani nezmizí naráz – na začátku úseku, kdy je
  vidět a v předchozím nebyla, vyjde krokem 40 m z lesa na trasu (45 s), před úsekem, kdy nebude,
  stejně odejde do lesa; posun se přičte k útěku a cestou se nový útěk nespouští. Směr do lesa
  (`WildGroup.retreat`) určí `planWildlife` z 16 směrů od prvního stanoviště – kde je les 40 m
  daleko nejhlubší (`LivestockGround.forestDepth`) a cesta schůdná, jinak pryč od středu vsi.
  Čistá funkce skutečného času (deterministicky ze seedu skupiny). **Útěk** (jen scéna): člověk
  (i jezdec) blíž než 30 m ke středu skupiny (`nearestThreat` nad `VillageVillagers.figureSpots`)
  → skupina uteče 45 m od něj (`startFlight`, odklon nejvýš 1,4 rad, když je přímo voda nebo
  stavba; celá dráha se vzorkuje po 5 m; kam utéct není – zůstane), rychlostí druhu (jelen 7 m/s … medvěd 4 m/s), 75 s stojí
  a krokem 0,9 m/s se vrátí na trasu (`flightAt`). Běh = rychlejší krok ze stejných morph
  targetů (délka kroku `RUN_STRIDE_M`), hlava nahoře – žádný nový vertex atribut.
- **Kreslení** (`wildlife.ts`, `VillageWildlife`, háček v `landscape-scene.ts` vedle dobytka):
  mesh `wild-<model>` na model (`createAnimalMesh` z `livestock.ts` – klíčové pózy jako vertex
  atributy + `LivestockPlugin`, 7 bufferů + matice, `fauna.test.ts` hlídá i `WILD_MODELS`),
  výška a náklon podle terénu (`writeAnimalPose`). Modely se stahují líně – jen ty, které plán
  potřebuje. Přepočet jen při změně `wildlifeKey` (zvěř z jádra, obydlí s pozemky, díly, hřbitovy,
  sady, ohrady, počty pokácených stromů); rozběhlý útěk přežije přestavbu (podle seedu skupiny); `animate()` v taktu scény pohne jen skupinami v záběru do 900 m (pevný obal dosahu skupiny se testuje dřív než útěk a obal), při omezeném pohybu
  stojí. Ořez: obal skupiny (kontrola záběru) a obal modelu přes trasy a dosah útěku – ořez po
  čtvercích (`scenery-chunks`) je jen pro nehybné instance, zvěře je pár desítek kusů.
- **Ryby a vrány z jádra** (`Fauna.setAbundance`, `landscape-scene.ts` – `applyFaunaAbundance`):
  hejn ryb je dosavadní počet × `fishShare` (aspoň jedno, když ryby jsou – `shownSchools`
  ve `fauna-placement.ts`), hejn vran `crowFlocks` (nejvýš kolik jich krajina má); skrytá hejna
  mají nulové měřítko a nehýbou se. Bez zvěře všechna jako dřív.
- **Výběr:** klik na zvíře (`VillageWildlife.pickHit` – průmět od nohou po hřbet do 14 px, bližší
  než postava a spřežení vyhraje) → cíl `{ kind: 'wildlife', species }` → panel druhu (W9).

## Lovci, psi, hlídky a rybáři ve scéně (wildlife Úloha W11)

Data: `SceneWildlife` (`sceneDefense` ve `lib/wildlife-view.ts`) – `dogs` (celé kusy
smečky, nejvýš 8), `patrol` (jezdecká hlídka dne se silou > 0), `watchParts` (díly noční hlídky)
a `pools` (loviště dnešních rybářů – jádro `fishingPools`: tůně do 1 km jako `land.pools`, od
nejbližší, bod osy u nejhlubšího místa se směrem toku a šířkou vody; bez tůně, kde jádro rybaří
na `waterHa`, bod osy potoka nejblíž vsi – `streamSpot`; bez potoka nic). Nová pole zvěř
nepřeplánují (`wildlifeKey` bere jen pole W10).

- **Lov:** starý kalendářní lov (přehrávka `hunt.today` – jezdci i pěší lovci) ze scény zmizel; nový lov jde s výpravou vsi – Lov ve scéně níž. Rodina jede jen objížďku (`ridePlans`).
- **Psi** (`dogs.ts`, kreslí `VillageLivestock.setDogs` – druh `dog` z `dog.glb`, velikost 1,1):
  na kruhu 4,5 m kolem kůlu u brány chodí po oblouku sem a tam (46 s) a na krajích čichají
  (morph `lie` – hlava u země); v bloku vůdce běží vedle něj (2,2 m před, 1,5 m stranou, krok podle
  tempa, kde pěší stojí, čichají); prvních a posledních `DOG_JOIN_S` (3 s) bloku dobíhají od
  svého místa u dvorce k vůdci a zpět (lerp – neskočí). Model psa se načte líně, až má ves psy
  (`loadDog`). V den hlídky nejvýš 3 s jezdci objížďky. Plány psů jdou s postavami (`DraftCrew.dogs`, `onCrew`).
- **Hlídka:** jezdecká = dosavadní objížďka (`fieldRing`) se psy. Noční hlídku scéna nekreslí – hra
  nemá noc a oheň by ve dne vypadal jako požár na poli; ve dne na každém hlídaném dílu nejvýš jedno
  dítě s řehtačkou (`watchChildren`, nejvýš 4; klipy `walk-rattle` / `idle-rattle` – řehtačka
  zvednutá v pravé ruce) chodí po okraji dílu blíž ke vsi (návrh Clauda) –
  vždy dítě, ať v jádru hlídá kdokoli; bere se z výrostků až po pasácích (`herderPeople`).
- **Rybáři** (`anglers` / `anglerSpot` ve `villager-plan-folk.ts`): podíl práce `fish` s cílem
  `pool` – postava stojí na břehu tůně (`stand`, klip `fish` s prutem), střídavě na obou březích,
  po 3,2 m podél toku, na prvním schůdném místě od vody, čelem k vodě, nejvýš 3 na tůň. Vlasec:
  `fishing-lines.ts` – jedna čára od špičky prutu (`ROD_TIP` spočtený z kostry klipu `fish`: muž
  2,15 m vpřed, 0,8 m vlevo, 1,6 m vzhůru; žena stejně šikmo nad vodu – 2,15 m vpřed, 0,8 m
  vlevo, 1,5 m vzhůru) 2 m dál k vodě; konec leží 0,3 m pod terénem, takže za strmým břehem končí viditelná čára
  na hladině. Všechny vlasce jeden LinesMesh, přestaví se jen se změnou postav. Oka se nekreslí.

## Lov ve scéně (hunting.md – Pravidla 3 a 7; plán 2026-11-22-hunting – Úloha 10)

Data: `SceneHunt` (`lib/journey-view.ts`) – pohled na lov (`HuntView`) z výpravy vsi scény
(`sceneHuntOf` – jen výprava vsi `villageId`) s `journeyId`; `tick` je takt výpravy (po konci
souboje takt souboje stojí, honci jdou dál). Scéna ho dostane `setHunt` (null – žádný), kreslí
`HuntRenderer` (`hunt-renderer.ts`) vedle vojska a výprav v `SceneWarView`; pózy jsou čisté
funkce v `hunt-scene.ts`.

- **Zvíře** – `QuarryGlide`: pohledy se přehrávají jako `JourneyGlide` (D49) podle taktů
  (`TICK_MS`) se zpožděním `PLAY_LAG_TICKS`, tempo nejvýš ± `PLAY_SLACK`, zásoba nad
  `PLAY_BEHIND_MAX_TICKS` se zahodí – zvíře a útočníci (hloučky výpravy) mají stejné zpoždění.
  Takt se odvozuje od přijetí pohledu, ne od hodin světa (`msOfTick`): scéna má ve vývojovém skoku
  v čase hodiny posunuté o celé dny, výprava běží v taktech světa (návrh Clauda). Mezi dvěma
  pohledy se zvíře posune rovnoměrně, stav a rány platí od taktu pohledu; utíkající do lesa
  (`escape`) jde ke dveřím lesa a zmizí s pohledem, kde je pryč; v lese a zmizelé se nekreslí.
  Modely `wild-*` jako zvěř u vsi (`quarryModel` – bachyně je kanec v měřítku 0,85, ostatní 1),
  krok podle ušlé dráhy. Zabité leží na boku (`LYING_LIFT_M` – bok nad terénem).
- **Honci** – `beaterFigures` podle `beatersAt` v taktu přehrávání (`tickAt` jde dál i za poslední
  pohled – cesta honců je čistá funkce taktu): kdo ještě nevyšel, nebo je už doma, chybí (nosiči
  jdou pomaleji, ostatní jsou doma dřív). Směr podle chůze (příští takt), u lesa stojí čelem k lesu.
  Postava `man.glb` jako lidé výprav (`ensureFigures` a `writeFigure` z `army-renderer.ts`, oděv
  `ARMY_LOOKS`), klip `walk` / `idle`, nosiči `carry-pole-back` (ruka na rameni bez rekvizity –
  `carry-pole` nese košatinu s uhlím).
- **Odnos na tyči** – nesou-li honci 0 a 1 úlovek (`carrying`), visí zvíře hřbetem dolů uprostřed
  tyče mezi nimi (`poleBetween` – střed, směr a vzdálenost nosičů), trupem napříč tyčí (mezi
  nosiči, kteří jdou vedle sebe); tyč je válec 3 m (`CreateCylinder`, ⌀ 7 cm) na ramenou 1,7 m nad
  terénem. Od `homeTick` se nekreslí nic.
- **Psi** – `huntDogFigures`: `dogs` psů (nejvýš `HUNT_DOGS_MAX` = 8 jako smečka u dvorce), pes `k`
  jde 1,8 m za honcem `k mod 6` a 0,9 m stranou, stojící čichá. Dokud lov trvá, smečka u dvorce je
  nekreslí (`withoutHuntDogs` v `setVillage`).
- **Zásah** – nové rány (`hitsAt`) zvednou prach u zvířete (`dustAt` z `battle-fx.ts` jako srážka
  v boji); nový lov ani nové načtení stránky prach nezvedne.
- **Útočníci** jsou lidé výpravy s vlastním hloučkem – kreslí je `ArmyRenderer` stávající cestou
  (`sceneJourneysOf`), `HuntRenderer` ne.
- **Výběr** – `quarryAt` (`quarryHit`): průmět od nohou po hřbet živého zvířete do `PICK_PX` od
  kurzoru (`PICK_HEIGHT_M` z `wildlife.ts`); padlé cílem povelu není.
- **Kreslení** – jen při změně: `animate` porovná nakreslené (`HuntStats`) a vrátí true i za chůze
  honců (klipy VAT) a prachu; omezený pohyb kreslí poslední pohled (`lastTick`). Modely se stahují
  až s prvním lovem, zvíře až vyběhne (v lese druh pohled nemá). `huntStats` – stav pro e2e.

## Kůň a hříbě (modely – Úloha 8; ve scéně Úloha 10)

`apps/web/public/models/fauna/horse.glb` (≈ 175 kB, 2,2 m dlouhý) a `foal.glb` (≈ 165 kB, 1,3 m,
≈ 0,6×) z `tools/blender/fauna_from_0ad.py` + `fauna.json` (`horse_breed.dae`, `horse_brown.png`).
Stejná stavba jako kráva: statický mesh s třemi morph targety `stride_a`, `stride_b`, `graze` –
tedy stejné vertex buffery jako kráva (POSITION, NORMAL, TEXCOORD_0 + 3 klíče + stav instance = 7,
limit WebGPU je 8; hlídá `lib/scene/__tests__/fauna.test.ts`). Pastva: 0 A.D. u `horse_breed`
žádnou nemá, klíč `graze` je proto vytvořený skriptem (`"bend"` – krk a hlava základní pózy se
skloní o 85°, nos skončí ≈ 0,6 m nad zemí). Sedlo a čabraka v modelu nejsou. Velikost ve scéně
(`SCALE` v `livestock-placement.ts`: kůň 1,0–1,12, hříbě 1,0–1,15; v ohradě `HORSE_SCALE` / `FOAL_SCALE`
v `pen-animals.ts`).

**Koně na pastvě (Úloha 10):** `LivestockSpecies` má `horse` a `foal` (modely `horse.glb`, `foal.glb`
jako kráva, pózy `GAIT`). `grazingHorses(village)` v `livestock-placement.ts`: v létě (mimo
`HAY_WINTER_MONTHS`), je-li pasák navíc (`herderCount` ≥ stáda ovcí s kozami, krav a prasat + 1; stádo nikdy samo, koně jdou na pastvu poslední), se pasou koně ohrad koní **bez jezdce**
(`riderId`); v zimě, bez pasáka a bez herního dne stojí v ohradě. Pasou se jako vlastní stádo
(`kind 'cattle'`, index `HORSE_HERD_INDEX`) spočítané **až po** ostatních stádech, takže jejich
rozmístění (`livestock-golden`) zůstává. Klíč plánu v `livestock.ts` nese i koně na pastvě.
Jedno rozhodnutí `grazingHorses` sdílí `planLivestock`, `penHerds` (kůň na pastvě není v ohradě)
a `villageKey`. Koňák: `labor-report.ts` dává podíl `horse-care` (hodina denně na koně, poměrně
po ohradách koní) a `villager-plan.ts` ho pošle k plotu ohrady (`penFence`); zimní `animal-care`
bere jen ohradu, která není koňská. Kůň jezdce je mimo ohradu jen v bloku jízdy (`penHerds(…, ridingNow)` – id koní z `ridingHorseIds`, `VillageRenderer.setRidingHorses` z `LandscapeScene.animate`), jinak v ohradě i v noci a v zimě; vedení koňákem se nekreslí. Koně nad
kapacitu míst se nevykreslí (`horseAnimalsFor`, 4 na čtverec – jádro tolik nepustí). Modely krávy,
koně a hříběte se stahují po druzích (`PenAnimals.load`, `morphKindsToLoad`), takže kůň, který
přijde později, se vykreslí. Koně se v noci do ohrady nezahánějí – sdílený nedodělek se dnem a nocí.

## Mršiny pro porážku (modely – kreslí `slaughter-renderer`, níž)

`apps/web/public/models/fauna/carcass-{cow,pig,sheep,goat}.glb` (`fauna.json`, `fauna_from_0ad.py`):
základ = **leží** (poslední snímek smrti z 0 A.D.), morph targety **`stands`** (první, p = +1) a
**`hangs`** (druhý, p = −1; vzniklo natočením stojící pózy kolem kyčle o −90° hlavou dolů, zadní
nohy o −180° vzhůru – klíč `hang` ve specifikaci; původní +90° věšelo zvíře hlavou nahoru, klíč
byl 26. 10. přepočten ze stojící pózy). Visí břichem k místní −Z (plán ho natočí k řezníkovi). `loadGeometry` je načte jako `keyA/keyB`: pád = p 1 → 0,
zvednutí na kozlinu p 0 → −1. Měřítko podle stojícího zvířete (`size_from`), takže sedí na živý
model. Buffery: pozice, normála, uv, keyA, keyB, stav instance, matice = **7** (hlídá `fauna.test.ts`).
**Mizení po čtvrtinách** bez dalšího bufferu: stojící souřadnice vrcholu = `position + keyA + keyB`
(strana x, podél těla z); vertex shader z nich pošle varying a fragment `discard` podle bitů ve
`stavu` (přední/zadní × levá/pravá čtvrť). Řez je rovný, vnitřnosti se nekreslí.
Pózy v GLB nejsou na stejném místě (ležící má střed obalu v počátku, stojící je posunutá stranou
a pod zemí, visící kotva háku jinde) – srovná je až `alignCarcass` při načtení (níž).

### Rekvizity porážky

`apps/web/public/models/slaughter/slaughter.glb` (`tools/blender/slaughter.py`, ≈ 40 kB, jeden atlas
256 px, licence v `LICENSES.md`). Uzly, počátek každého na zemi pod středem, rozměry v metrech
(Blender Z nahoru, −Y vpředu = ve scéně +Z):

- `trestle-large` – kozlina na krávu: tři kůly (základna r 1,25 m, vrchol 2,97 m), bidlo podél X
  ve výšce 2,83 m, provaz, rozpěrák ±0,22 m a dva háky; **hroty háků ve výšce 2,45 m** (kráva visí
  za hlezna, kopyta 0,18 m nad háky, celá 2,33 m – hlava ≈ 30 cm nad zemí, nad okrajem neckí). Otevřená strana mezi
  kůly je vpředu (−Y Blenderu). Střed háků je v ose (x = 0, y = 0).
- `trestle-small` – totéž na prase, ovci a kozu (visí 1,34–1,42 m, kopyta 0,1 m nad háky): vrchol
  2,0 m, základna r 0,85 m, **hroty háků ve výšce 1,50 m** – hlava 0,18–0,26 m nad zemí, v neckách.
  Dvě velikosti proto, aby zvíře viselo hlavou nízko nad zemí.
- `trough` – necky 1,4 × 0,5 m, výška 0,28 m, bez krve (Martin 26. 10. 2026: krev jen tmavá
  hladina v misce); pod hlavou visícího zvířete.
- `block` – špalek r 0,3 m, výška 0,55 m, nahoře prkno 0,7 × 0,34 m (vršek 0,59 m) pro kýty.
- `bowl` – miska na zemi (r 0,19 m, výška 0,13 m, tmavá kůra a tmavá hnědočervená hladina, aby okraj
  i hladina byly z výšky vidět) s krví; stojí vedle necek za jejich koncem (`BOWL_LOCAL`), řezník při
  vyvržení stojí z boku (`gutLocal`), ne před zvířetem. Miska v ruce ženy v klipu `bleed` je prop
  `bowl` v `people.json`.

Výška počátku visícího zvířete = hroty háků − `CARCASS.hangTop` (výška háku nad počátkem visícího
modelu, slaughter-plan.ts – s kopyty nad háky). Rekvizity kreslí `slaughter-renderer` (níž).

### Data porážky ze simulace

Scéna dostává z jádra **kusy poražené dnes** jako `SceneLabor.slaughter` (`Partial<Record<HerdSpecies,
number>>`, i zlomky kusů; bez údaje se neporáželo) – z `LaborDay.slaughterHeads`
(`labor-report.ts`; nouzovou porážku, která běží až v `eat()` po `work()`, doplní `simulateDay` do dnešního rozvrhu), ten z `LivestockState.slaughtered` (`{ day, heads }`, plní `noteSlaughtered`
v `livestock.ts`: `slaughter()` – jen hned poražené, `winterSlaughterDay`, `hayShortSlaughter`,
`emergencySlaughter`). Jen hlášení – simulace ho nečte. Dev náhled: `demoLabor` v listopadu
(`app/dev/landscape/dev-labor.ts`) přidá `slaughter` s ukázkovými kusy. Převod zlomků na
stanoviště je v plánu porážky (níž).

### Plán porážky

`apps/web/lib/scene/slaughter-plan.ts` – čistá funkce bez Babylonu (vzor `funeral-plan.ts`):

- **Stanoviště** (`slaughterSites`): počet `stationCount` = zaokrouhlený součet dnešních kusů,
  1 až `min(3, postavy / 2)`; zimní den s méně než jedním kusem má stanoviště jen s pravděpodobností rovnou součtu (`slaughterRoll(seed, den, 0)`), takže průměr přes zimu odpovídá kusům; 1. 11., nouzová a porážka pro seno víc.
  Druh losem váženým kusy (zlomky jsou podíly, každé další stanoviště bez už vylosovaného kusu),
  domácnost losem ze seedu a dne (`slaughterRoll`, každá nejvýš jednou). Kozlina 2–3 m před
  vchodem (`STATION_FROM_DOOR_M`, stranou až 3 m), otevřenou stranou k vchodu; všechny body
  `footprint` (nohy kozliny, ležící zvíře, špalek, místo řezníka) schůdné; kráva na velké kozlině
  u branky hotové ohrady skotu (bez ní ohrady spřežení, bez ohrady u domu), ostatní na malé.
- **Parta** (`SLAUGHTER_CREW`: ovce a koza 2, prase 3, kráva 4; role `butcher`, `bowl`, `holder`,
  `helper`): postavy napřed po jednom řezníkovi na stanoviště, pak doplnit party; s jednou
  postavou dělá řezník vše (bez misky). Jen dospělí 16+ (`SLAUGHTER_MIN_AGE`).
- **Osa dne** (`SLAUGHTER_PHASES`, podíly okna herního dne, den se opakuje jako u jízd):
  přivedení 0–6 %, omráčení 6–14 % (prase a kráva: 2–3 údery klipem `build` s palicí, pád ve 12 %
  za 0,6 s; ovce a koza `hold` – jen přidržení, řezník podřízne vestoje `gut` a zvíře padne až
  ve 14 %), vykrvení 14–35 % (řezník `butcher` u krku, žena `bleed` s miskou, pomocníci `weed`),
  zavěšení 35–40 % (v 37,5 % se zvíře za 1,2 s – `liftS` – zvedne z místa, kde leží, pod háky,
  otočí se a morph přejde leží → visí; lidé jdou kolem přední strany kozliny), vyvržení 40–62 %
  (`gut` u visícího, pod ním necky), rozčtvrcení 62–85 % (4 kroky: půl kroku `fell` se sekerou,
  v půlce čtvrtina zmizí, čtvrt kroku ji nosič nese `carry-meat` na prkno), odnos 85–100 %
  (kýta j – nosič j % parta, stálou rychlostí `carryMS` ke vchodu domácnosti, uvnitř `insideS`,
  zpět pro další; nakonec zůstanou doma – `hidden`).
- **Výstup pro kreslení**: `SlaughterStation` – kozlina (`x`, `z`, natočení, `trestle`
  large/small), `animal` (kde stojí a leží, hlavou k vchodu), `hang` (pod háky, natočení
  `−heading`, výška počátku `lift` = háky − `CARCASS.hangTop`), `trough` (pod háky), `block`
  (místa kýt `BLOCK.legSlots`, výška `boardY`), `bowl` (miska na zemi od střihu, jen se ženou
  s miskou). Okamžik: `slaughterState` – fáze, `carcass` (`pose` 1 stojí / 0 leží / −1 visí,
  poloha, `lift`, `quarters` a `cutMask` po `QUARTER_BITS`), `legsOnBoard`, `bowlOnGround`.
  Lidé: `slaughterPose` – poloha, natočení, klip a tempo podle scénáře kroků (rekvizitu v ruce
  dává klip).
- **Postavy** (`villager-plan-slaughter.ts`, `slaughterFigures`): v `planVillagersWithCrew` hned
  po řemeslnících; bez `labor.slaughter`, hodin světa nebo podílu `slaughter` nic. Postav je
  tolik, kolik má podíl porážky (aspoň 2, nejvýš dospělých; nadbytek nad podílem se ubere z domácích prací a nečinných, ať nikomu nechybí postava); řezník muž a žena s miskou
  přednostně z domácnosti stanoviště (`roster.take`), klíč `slaughter-crew:`. Lidé party
  nedělají nic jiného – o ně se zmenší podíl porážky, jeho zbytek stojí jako dřív u výmlatu.
  Plán vrací `planVillagersWithCrew` jako `slaughter` (pro `slaughter-renderer`). Nosič s masem
  (`carry-meat`) jde jako s dřevem (`CLIP_SPEED_M_S`: žena 1,05, muž 1,0 m/s – stejná kadence).

### Kreslení porážky

`apps/web/lib/scene/slaughter-renderer.ts` (`SlaughterRenderer`, vzor `funeral-renderer.ts`):

- **Háček:** `villagers.ts` po `planVillagersWithCrew` ohlásí plán `onSlaughter` (jen při změně,
  klíč den + okno + stanoviště + parta; bez modelů postav null) → `landscape-scene.ts` →
  `VillageRenderer.setSlaughter` → `set`. Animace: `animate()` scény volá
  `VillageRenderer.animateSlaughter` (skutečný čas jako lidé); dispose s vsí.
- **Modely líně**, až je porážka: `slaughter.glb` (`loadModelParts`, PBR s `applyGammaFog`)
  a `carcass-<druh>.glb` jen pro druhy v plánu (`loadGeometry`).
- **Rekvizity** – díl = mesh v instancích (instance = stanoviště, skrytá = nulová matice):
  kozlina velká/malá, necky (pod háky, podél bidla), špalek; nehybné – matice jen
  v `set` a po načtení. Miska na zemi od zavěšení (`bowlOnGround`). Nevrhají stín (jen den porážky).
- **Mršina** – mesh `slaughter-carcass-<druh>`, instance = stanoviště tohoto druhu. `alignCarcass`
  při načtení přepočítá základ a klíče: ležící a stojící střed obalu na počátek a spodek na zem,
  visící kotva háku (kopyta – vrcholy do 8 cm pod vrcholem) nad počátek (výška beze změny –
  `CARCASS.hangTop`). Matice: místo a natočení z `slaughterState` (při zvednutí plynule od ležícího
  k hákům), výška terénu + `lift`. **`CarcassPlugin`** (GLSL i WGSL nad StandardMaterialem):
  stav instance `carcassState` = (póza p, `cutMask`); vertex `position + A·p + B·p²` a varying
  stojících souřadnic, fragment `discard` čtvrtiny podle bitu (přední z > 0, pravá x > 0; bit 1
  přední pravá, 2 přední levá, 4 zadní pravá, 8 zadní levá – přední, dolní, se sekají první).
  Buffery: pozice, normála, uv, `carcassKeyA/B`, `carcassState`, matice = **7**
  (`slaughter-renderer.test.ts`, `fauna.test.ts`).
- **Kýty na prkně** – komolý kužel (0,3 m, `LEG`) v instancích, 4 na stanoviště v místech
  `BLOCK.legSlots` napříč prknem; měřítko podle druhu (`LEG_SCALE`); kolik, říká `legsOnBoard`.
- **Kdy se kreslí:** `write` porovná stav každého stanoviště (viditelnost, póza, místo, výška,
  natočení, `cutMask`, kýty, miska) se zapsaným a přepíše buffery jen při změně – `animate` pak
  vrátí true a scéna nastaví `needsRender`. Plynule se mění jen pád (0,6 s) a zvednutí na háky
  (1,2 s), jinak skokově (čtvrtiny, kýty, miska). Mimo záběr (obal stanovišť) a dál než 1,5 km
  se nepřepisuje; při omezeném pohybu se `animate` nevolá – zůstane stav ze `set`.

## Jezdci (lord-horses Úloha 11)

Kdo, kdy a na kterém koni jede, určuje jádro (`lordRides` → `SceneLord.riders`, `borderTrailId`,
`escort` v `village-view-scene.ts`; jen cvičící, ne na poli). Scéna jen kreslí:

- **Trasa** `lib/scene/rider-route.ts` (čisté funkce): okruh `fieldRing` = konvexní obal rohů všech
  dílů polí a obydlí rozšířený o `RING_MARGIN_M` (5 m – po mezi a louce); pole, které by okruh
  protnul, se přidá do obalu, takže **nikdy nevede přes čtverec pole**. V zimě (`WINTER_MONTHS`)
  kratší okruh kolem obydlí (`WINTER_RING_M` 14 m) se stejnou pojistkou. `loopRoute` – od kůlu na
  koně u brány (`training-ground-layout` `hitch`) k nejbližšímu vrcholu okruhu, kam vede cesta mimo
  pole (`walkRoute` po pěšinách a kolem domů), dokola a zpět; `trailRoute` – po zemské stezce ke
  kraji mapy a zpět (jízda k hranici, doprovod výpravy). Tempo `RIDE_PACE` krok 1,5 m/s, nejdelší
  úsek okruhu klusem 3 m/s; `rideDistance` – ujetá vzdálenost jako čistá funkce skutečného času
  (po celé jízdě znovu od kůlu), `rideSpot` – poloha a směr. Skupiny po 4 (`rideGroups`).
- **Plán dne** `lib/scene/riders.ts`: `ridePlans` (v `lordFigures`, `villager-plan-lord.ts`) – trasa,
  místo ve skupině (po dvou, 3,6 m za sebou, 0,9 m stranou), víc skupin rozestoupeně po trase,
  koně u kůlu vedle sebe. `rideSpan` – výcviková jízda ve skutečném čase v každém cyklu dne rodiny
  (`span` od `LORD_CYCLE.ride`, `period` = `LORD_CYCLE_S`; lord-day.ts), skupina tak dlouho, kolik
  dá nejdelší jízda ve skupině (hodina jádra 2 minuty, nejvýš 4); `except` – opakovaná jízda, která
  zasáhne do lovu jezdce, se nejede. `rideBlockAt` počítá i opakování. `rideState` – jede jen
  v bloku (`isRiding`): od kůlu po trase a v půlce bloku zpět (odsazení do strany podle směru
  tam i zpět – na obratu žádný skok), takže blok začíná i končí u kůlu; mimo blok jezdec cvičí na
  dvorku (`lordFigures`) a kůň je v ohradě, mezi bloky ho `livestock.ts` skrývá (`Group.hidden`).
  Kdo jede a kudy, scéna drží po celou jízdu, jak byla na začátku (`ActivityMemory` – `rideAt`).
  Kůň z ohrady ke kůlu: `withLead(plan, gate, leg)` (`RidePlan.lead` – od branky ohrady koně
  `horseGate` + 1 m tam, kde jízda začne; `lordFigures` pro výcvikové jízdy i lov), `leadAt` /
  `isLed` – před jízdou krokem `LEAD_M_S` 1,2 m/s a `LEAD_WAIT_S` 10 s u kůlu, po jízdě zpět;
  `isAway` je zahrnuje (ohrada koně nekreslí), `rideHorsePose` kreslí cestu (`leadPose`), `livestock.ts` – `still`.
  Časy vedení v opakování jízdy `leadTimes` (`out`, `at`, `mount`, `dismount`, `back`; `leadRepeat`).
  **Podkoní** (D69 – horses.md, Koně vede podkoní; `ride-grooms.ts`): kůň jde jen s člověkem u hlavy
  (`leaderSpot` – po pravé straně koně, směr z části cesty). `groomCandidates` – dospělí muži mimo
  rodinu vojvody a mimo domácnost dílny (`dwellings` s řemeslem); `groomedHorses` – prvních tolik
  koní, kolik je rolníků, vede podkoní, ostatní jezdec sám (`selfLead` ve villager-plan-lord.ts –
  `SELF_LEAD_BRIDGE_S` k brance a od ní, jinak den rodiny). Podkoní jde z rozvrhu jako úloha navíc
  (`RideGrooms` → `Timetable.setDuties`, rozhraní `Duties`; `ScheduleInput.castOf(t, personId)` –
  obsazení s úlohou navíc a hranicemi oken). Opakování jízdy: podkoního vybere obsazení v chvíli
  `GROOM_MAX_CALL_S` před vyvedením koně (`pickRideGroom`: péče o koně u ohrady koně, jinde, volný,
  úloha u objektu, událost; spřežení a vůz ne; nejbližší dveře ke kůlu, nižší id; podkoní jiných
  jízd v témž čase vybraní dřív jsou zabraní). Panel podkoního (D82): úloha nese `groom: true` (`PersonJob` share / `horse-care`) a `groomPose` nastavuje úsek – `rest` „chystá koně“, `out` „vede koně ke dvorci“, `wait` „čeká u kůlu“ (i během jízdy), `back` „vede koně do ohrady“ (`GROOM_TEXTS` v `person-activity.ts`). Kdy ho zavolat, dá `callTime` – po krocích od
  nejdřívější chvíle, zavolá se, když by po dalším kroku z některého místa, kde podle rozvrhu může
  být (`reach`: dveře, místa úloh obsazení za 10 minut zpět, branky a kůly jízd; odhad chůze jako
  `Timetable`), nedošel `GROOM_RESERVE_S` před vyvedením koně (u branky), resp. před sesednutím
  (u kůlu). Rozhoduje jen obsazení do té chvíle – proběhlé zavolání nový den nezmění. Okna: od
  zavolání do nasednutí a od zavolání ke kůlu do návratu koně k brance; vyjde-li zavolání ke kůlu
  dřív než `GROOM_GAP_S` po nasednutí, jedno okno (čeká u kůlu). Úloha péče o koně (`hold`,
  `interrupt` `all`, `placeAt`) s pózou `groomPose` přeruší, co dělá, a dojde z místa, kde je; po
  okně jde domů a dál podle obsazení. Napojení: `VillageVillagers.scheduleDay` (odhad chůze
  `plan.length`).
  Týž stroj (`leadPath`, `leadPose`, `leadGate`) vede koně z ohrady ke kůlu i při odjezdu a příjezdu
  výjezdu vojvody (journey.md – Sedlání, připojení a návrat; `expeditionYard`).
  Jízda k hranici a doprovod se
  do bloku nevejdou – jen vyjedou a vrátí se, neprojedou celou trasu (známé omezení, doprovod
  není sladěný s karavanou; horses.md – Kdy jsou jezdci venku). Plány jdou přes `DraftCrew.rides` → `VillageVillagers.rides()`
  → `onCrew` → `VillageLivestock.setRides`.
- **Kreslení a buffery:** jezdec = instance `villagers-man` s klipem `ride` / `ride-trot`
  (`riderPose`; jezdec za čelem skupiny, který v bloku jízdy čeká na začátku trasy, sedí na
  stojícím koni klipem `ride-idle` – kůň bez kroku, `waiting`), zvednutá o výšku sedu `RIDER_SEAT_M` × `RIDE_HORSE_SCALE` přes `VillagerPose.lift`
  – jen posun matice, **žádný vertex atribut** (8 bufferů jako dosud). Kůň = skupina `horse`
  v `livestock.ts` (`rideHorsePose` – krok a klus morph targety jako kráva, 7 bufferů). Stojící kůň
  (`Group.still`) se zapíše jednou a překreslení nenastavuje, jedoucí ano. Bez sedla (horses.md).
- **Výběr:** klik na jezdce nebo koně vybere člověka (`pickPersonHit` od země – průmět kryje koně
  i jezdce), kroužek ho sleduje.

## Kování ve scéně (horses.md – Kování, Ve scéně)

Kdo a kdy kuje, určuje jádro (`shoeingDay` → `SceneLabor.shoeing`); scéna jen kreslí.

- **Plán** `lib/scene/shoeing-plan.ts` (čisté funkce času): `shoeingSpots` – u branky ohrady
  (`penSquaresEntrance` jako porážka) kůl 2 m stranou podél plotu, kůň vně ohrady podél plotu hlavou
  ke kůlu (`hitch`), kovář u předního kopyta čelem k ohradě. `shoeingSchedule` – kování kolem
  ve skutečném čase (villagers.md – Činnosti od začátku do konce): kovář vyjde se začátkem dne
  kování (`SceneShoeing.day`; server posílá poslední kování za `SHOEING_VIEW_DAYS` 40 dní –
  `sceneShoeing` ve `village-view-scene.ts`), jde běžnou chůzí (`walkSpeed`, klip 1×), u branky
  `SHOE_HORSE_S` 120 s na koně a zpět chůzí – i přes víc herních dní. `tiedSpans` – kůň po koni
  (ms; `RidePlan.tied` je skutečný čas). Po návratu kováře ho plán nemá (`VillagerPlanOptions.nowMs`;
  konec se odhaduje s pomalou chůzí, ať postava nezmizí cestou). Kování nové, než staré doběhne,
  staré nahradí (vzácné). `smithShoeingPose` – mimo výpravu skrytý
  (v kovárně, u souseda), cestou `walk` po `way` (stage `out` / `back`), u koně klip `build`
  (předklon s kladívkem), na začátku každého koně chvíli `idle`. Bez hodin světa se nekuje.
- **Postava** `lib/scene/villager-plan-shoeing.ts` – `shoeingFigures` (volá `planVillagersWithCrew`
  hned po vojvodově rodině, mezi lidmi s pevným místem dne): vlastní kovář je muž z domácnosti
  kovárny (`ctx.roster`, záložně starší chlapec), cesta od dveří kovárny po pěšinách (`walkRoute`);
  cizí kovář je `STRANGER`, cesta po zemské stezce (`trailId`), jinak po čáře `line` od kraje mapy –
  konec bližší ohradě je u vsi – a od ní po pěšinách. Klíč postavy `SHOEING_KEY`. Podíly
  `horse-shoeing` pak postavu nemají.
- **Kůň u kůlu:** plány koní jsou `RidePlan` bez trasy s hodinami `tied` (`shodHorsePlans`) –
  jdou do `DraftCrew.rides` za jezdce. `isTied` / `isAway` (`riders.ts`): kůň mimo ohradu jede, nebo
  stojí uvázaný; `ridingHorseIds` (ohrada ho skryje) i `livestock.ts` (skupina koně je vidět jen mimo
  ohradu) berou `isAway`. Stojící kůň se zapíše jednou a znovu jen při příchodu ke kůlu a odchodu
  (`written` v `livestock.ts`). **Buffery:** kovář je instance `villagers-man` s klipem `build`, kůň
  skupina `horse` – žádný nový vertex atribut (hlídá `fauna.test.ts`).
- **Ukázka** `/dev/landscape` – tlačítko „Kování“ (`dev-shoeing.ts`): vypnuto → vlastní kovář →
  cizí kovář (krajinou z kraje mapy na východě); bez ohrady koní si ji ukázka přinese i s kovárnou.

## Požár a řetěz s vědry (disasters.md – Požár, Hašení – řetěz s vědry; P13)

Data `SceneVillage.fire` jen v den požáru – [village-disasters.md – Scéna – požár](village-disasters.md).
Dům zapálený nepřítelem hoří ve vsi až den po zapálení (událost `building-fire`); do té doby u něj
útočníci nosí kořist ke dveřím a zpět nebo na něj střílí zápalné šípy – jen scéna výpravy
([journey.md – Útok skupiny na stavbu](journey.md), `plunderRun`, `shootFireArrows`).

- **Plameny** – oheň pálení paseky (`clearing-fire-renderer.ts`) s jiným druhem ohně (`FireKind`
  – rozvrh, tvar, kapacita, jméno správce, den světa): `houseFireKind` v `house-fire.ts`, druhá
  instance `ClearingFireRenderer` v `landscape-scene.ts` (`houseFire`, `updateHouseFires` podle
  `houseFireKey`). Na stavbu dva ohně podél hřebene (`houseFires`, 14 plamenů a 6 jisker, tvar
  `houseFireShape` – plameny nad střechou), nejvýš `MAX_BURNING_HOUSES` (12) staveb. Rozvrh
  `houseFireState` (`smoke-schedule.ts`, `HOUSE_FIRE`): požár je událost celého herního dne –
  chytne hned po půlnoci (sousední stavby o kus později podle pořadí v šíření), hoří naplno, od
  0,55 dne slábne, od 0,8 jen žhavé uhlíky a dým doutnání do konce dne.
- **Hustý dým** – dým vsi (`village-smoke.ts`) druhu `house-fire` (`HOUSE_FIRE_PLUME` – 34
  obláčků, 40 m vysoko, tmavší na polovinu), zdroj 2,5 m nad středem každé hořící stavby
  (`houseFirePlumes`, `HOUSE_FIRE_SMOKE_SEED`), síla z `houseFireState` přes `ClearingBurn`
  (`burnedDay` = den požáru, `order`). Vývojově vynucený den světa (`setDisasterDay`) platí
  i pro plameny a dým.
- **Řetěz s vědry** (`villager-plan-fire.ts`; Martin 27. 10. 2026: „Chci, aby všichni dospělí
  hasili. Ať udělají řetěz s vědry od nejbližší vody“, „Lidé musí být rozložení ve stejných
  vzdálenostech“) – `fireChainLayout`: úsečka od bodu vody k hořící stavbě, poslední člověk
  kousek před stěnou (`HOUSE_CLEAR_M`), rovně (i přes sad nebo pole – jako jádro). Rozestup
  jádra ≤ 2,5 m (`FIRE.firefighting.handoverM`) – **podávají**: stojí rovnoměrně, střídavě
  0,45 m vlevo a vpravo od osy čelem k ní (`idle`), vědra jdou po ose od vody k ohni po jednom
  předání za 1,1 s (chvíli je člověk drží, mezi lidmi se zhoupnou), vědro na dva lidi; u ohně se
  vylije, u vody se nabere. Větší rozestup – **chodí**: každý tam a zpět po svém úseku (od souseda
  k sousedovi, 1,15 m/s, tempo klipu `walk` podle velikosti postavy), sousedé v protifázi – na
  konci úseku se potkají a 0,8 s stojí proti sobě (předají si vědro), k ohni nese plné, zpět
  prázdné. Postavy `fireChainFigures` před karavanami, pohřby a svatbami (dospělí z `DayRoster`, jádro jim ten den
  jinou práci nedává), klíč `fire:<i>`, činnost v panelu „hasí požár“ (`PersonJob` `fire`);
  nejvýš `MAX_FIRE_FIGURES` (80) – víc dospělých: řada od ohně s rozestupem jádra. Při změně
  plánu nepřecházejí pěšky (`walkThen`), modely postav se načtou i při prázdné práci vsi.
- **Vědra** (`fire-buckets.ts`) – samostatný mesh, ne rekvizita postavy (postava má právě 8
  vertex bufferů, limit WebGPU): procedurální dřevěný válec (vlastní práce, CC0) v tenkých
  instancích, polohy `fireBuckets` ze stejného rozvrhu a času jako postavy (při chůzi v pravé
  ruce u boku, při podávání na ose řady ve výšce rukou). Jen v den požáru; při omezeném pohybu
  stojí. Draw cally: požár +2 (sprity plamenů, vědra), normální den beze změny.
- **Ohořelé trosky** – zbytek jámy (`ruinHollowData`, `charred`) má uvnitř jámy popel
  a ohořelé dřevo (`CHARRED_TINT`), na lemu slabě; jak zbytek zarůstá, vrací se k trávě. Zmizí
  jako každý zbytek – zarostením nebo novou stavbou hráče na místě (`withoutBuiltOverRuins`).
- Testy `fire-chain.test.ts` (rovnoměrné rozestupy, střídání stran, chodci se potkají na konci
  úseku, vědra, rozvrh ohně).

## Smršť – stopa ve vsi (disasters.md – Smršť, Ve scéně; P13)

Data `SceneVillage.tornado` (den, síla, stopa, prvních pár dní vývraty) –
[village-disasters.md – Scéna – smršť](village-disasters.md); trychtýř a ztmavení –
[scene.md – Smršť](scene.md). Pásmo stopy počítá scéna stejnou funkcí jako jádro
(`inTornadoTrack`), podíly škod podle síly z `TORNADO.strengths` (`strengthRule`).

- **Vývraty** – jádro je zapíše jako kácení (`felledTrees`), scéna je tak kreslí jako každý
  pokácený strom: strom zmizí (InstanceHider) a na jeho místě je pařez (`felled-trees.ts`,
  `obstacles.stumps`); klády leží na hromadách u lesa (`logStacks`, `log-pile.ts`). Navíc
  `TORNADO_TRUNK_DAYS` (10) dní po smršti leží vyvrácené stromy vrstvy překážek **na boku se
  zelenou korunou** – plný model stromu podle podoby (`lyingTreeModel`; vrba z dekorací, vzácné
  varianty jilmu, topolu a velkého dubu jedním modelem rodu), pata na místě stromu zvednutá
  o 0,8 m, osa skloněná o 80° od svislice (`up` v `ModelInstance` – koruna nepropadá terénem)
  ve směru pádu po stopě ± 0,45 rad (`fallenTrunk`). U paty **kořenový talíř** – hrouda
  (`stone-2`, 14 trojúhelníků, obarvená do hlíny) postavená na hranu kolmo na kmen, místo
  pařezu (ten se ukáže, až ves kmen rozřeže). Nikdy impostor (atlas je pro stojící strom) –
  meshe `felled-fallen-<model>` a `felled-root-plate`, ořez po čtvercích. Souš bez modelu
  stromu leží jako holý padlý kmen (`fallen-2`, `fallen-3`, střed 5 m od pařezu, 0,85 ×
  strom); mladé stromky ne. Pak je ves rozřeže na klády (návrh Clauda). Výkon (F3 ukázka,
  3391 vývratů): výchozí pohled draw cally i trojúhelníky jako normální den (stromy stopy jsou
  skryté), trojnásobné oddálení +10 draw callů a +0,33 mil. trojúhelníků (1,58 → 1,91 mil.). Kmeny jdou přes `FelledTrees.update` (`tornadoTrunks`) – změna nastaví
  `felled`, takže se **stínová mapa překreslí jednou** (`castersChanged`).
- **Polehlá pole** – `withTornado` ve `field-look.ts` (po krupobití): osetý díl se středem ve
  stopě nižší a řidší podle ztráty úrody síly (F0 0,2 … F3 1 – `crop`), polehlý (i luštěniny
  a len) a do hněda – do žní jako kroupy (sklizený díl už osetý není).
- **Rozmetané stohy** – `scatterStacks` (`tornado-track.ts`) v `FieldRenderer.updatePlants`:
  stoh louky nebo pole ve stopě (podíl `hay` – F0 polovina, jinak všechny; `stackScattered`)
  rozfouká vítr na 5 nízkých kupek po směru stopy do 14 m; jen stohy, které v den smrště stály
  (`hayPhase` dne smrště – `stacks`), nové stohy po ní stojí celé. Změna smrště přestaví seno
  i bez nového dne (náhled). Stoh u ohrady (`pen-renderer.ts`, `PenView.tornado`) ve stopě
  leží jako nízká široká hromada (× 1,3 šířka, × 0,25 výška).
- **Poškozené a zřícené stavby** – jádro ubere stav (`condition`) a na nule obydlí zboří
  (`collapseDwellings` – zbytek jámy v `ruins`); scéna je kreslí jako rozpad
  (`dwelling-decay.ts`, `structure-decay.ts`) a zbytek po zániku – bez vlastní cesty. Změna
  staveb nastaví `village` → stínová mapa se překreslí jednou.

## Opevnění ve scéně (fortifications.md – Ve scéně; Ú5.7)

- **Data:** `sceneFortifications(state, landscape, day)` (`lib/fort-view.ts`) dává ke každému
  opevnění i tvar úseků z jádra (`shapes` – lomená čára křivky `path` a délka, `fortSegments`;
  obvod z bodů – fortifications.md, Obvod), body obvodu (`points`), vzhled
  úseků (`looks` – stáří v letech, stáří nástavby, podíl práce úseku ve stavbě podle
  `fortSegmentProgress` – práce jde napřed do kácení, pak úsek po úseku), co se staví (`work`),
  výšku valu a úseky zavřených bran `closedGates` (plán 2026-12-12-gate-control – Úloha 5;
  fortifications.md – Kdo zavírá bránu): ze stavu vsi (`gateClosed` – hráč i správce), zavřené
  správcem dřív, než to ves ví (`journey-wrecks.ts` – `withWrecks` s `gatesShut`, stojící brány na
  postaveném dílu – `gateUsable`), v boji u hradeb brány boje (`withBattleGates` v `setVillage` –
  boj tažení `setWar` má přednost před bojem skupin `setJourneyFight`; boj bez hradeb `walls` brány
  nemění, klíč `battleGatesKey`); cizí mapa z viděného opevnění. Vše, co scéna kreslí, se
  z toho odvozuje pevně podle id opevnění a pořadí kůlu (`hash01`), bez náhody.
- **Rozmístění** (`lib/scene/fortification-layout.ts`, bez Babylonu, testy
  `fortification-layout.test.ts`): `perimeterSamples` vzorkuje vnější okraj po lomené čáře
  křivky (`shape.path`, nejvýš po kroku) s normálou dovnitř (kolmo na tečnu z obou sousedů)
  a protějším bodem vnitřního okraje pásu (`ix`, `iz`) o šířku pásu po normále. **Ostrý ohyb**
  (val: ohyb 8 m, pás 10 m): posun se přehne do smyčky – `trimLoops` body smyčky sejde do jejího
  průsečíku, vnitřní okraj se sejde do rohu (fortifications.md – Obvod), průřez se nepřehne
  (Martin 7. 11. 2026 – obvod z bodů; dřív rohy valu na oblouku se středem po ose rohu).
  `insetPoint(p, d, fortBand(fort))`: příkop (prvních 4 m, u plotu a palisády celý pás) drží
  vzdálenost od vnějšího okraje, násep vede poměrně mezi koncem příkopu a vnitřním okrajem –
  výška podle poměrné polohy, nic se nepřehne. Dřív se pás u vnějšího oblouku stlačoval do jeho poloměru a násep se v rohu smrštil do
  „věže“ (Martin 6. 11. 2026). `insetLine` dá čáru uvnitř pásu po stejných krocích – palisáda
  0,75 m (polovina pásu 1,5 m), plot 0,5 m, koruna valu 7 m.
  Brány: mezera 4 m kolem `offsetM` úseku – rovná tětiva, křídla a závora podél tečny obvodu
  u brány (`tangentAt`); zavřené brány, prolamování a průlom (scéna války) jdou po týchž úsecích.
  Křídla, závora valu i vrata klešťové brány jsou zavřená po bráně (`gateOpen` – úsek brány
  v `closedGates`), ne po celém opevnění.
  - **Palisáda** (`palisadeLayout`): kůl po 0,25 m (4 na metr) i po obloucích, varianta (3),
    výška 0,95–1,03 × 3,5 m, natočení a drobný náklon pevně z id a pořadí; stáří – dřevo šedne
    (`woodTint` – barva instance), posledních 30 % životnosti se kůly naklánějí, za životností
    řídnou podle stavu úseku (mezery); průlom – 4 m uprostřed úseku vyvrácené kůly ven.
  - **Plot** (`fortFenceStage`): `FenceStage` pro sdílený `WovenFenceRenderer` (tentýž pletený
    plot jako u pozemků – vlastník `fort-<id>`), kůly po 1 m, 7 výšek větví, kůly u brány vyšší;
    stáří – kůly nakřivo, pahýly, vypadané větve; na valu kůl zvednutý (`sink` záporný).
  - **Brány** (`fortGateInstances`): palisáda – dvě křídla z prken, kůly brány a trám; plot –
    dvě proutěná křídla; val bez nástavby – závora. Otevřené křídlo míří dovnitř, zavřené
    napříč; průlom brány – křídla vyvrácená. Brána valu stojí v průchodu bez náspu a příkopu.
  - **Staveniště po úsecích** (`fortSitePhase` v `village-construction.ts`): plot – kůly
    (první polovina práce úseku), pak větve; palisáda – žlab (30 %), pak kůly; obojí od začátku
    úseku po směru hodin, tedy od brány (`fortWorkOrder`); val – příkop a násep rostou spolu.
    Vylepšení plotu staví palisádu vedle stojícího plotu, nástavba valu staví na koruně.
  - **Vytyčení od 0 %** (`fortStakingLines`; Martin 6. 11. 2026): při stavbě a vylepšení
    kolíky a provázek (`staking.ts` – tentýž jako u obydlí, hřbitova a sadu) po čáře plotu či
    palisády nehotových úseků (vylepšení – čára palisády), u valu po vnějším okraji příkopu
    a patě valu; body po `PEG_SPACING_M` (3 m), mezery bran volné, kde práce úseku začala (kůly,
    žlab, hlína), vytyčení ustoupí. Renderer z čar udělá provázek (síť opevnění), pod ním světlou čáru na zemi 0,2 m (vyšlapaná
    tráva jako u hřbitova – obvod je vidět i z dálky) a kolíky do vlastního `StakingPegs`. Klik na pás vybere opevnění i na 0 % (`pickVillageTarget` průběh
    nezná – výběr šel i dřív, jen nebylo vidět kam kliknout).
- **Val** (`lib/scene/rampart-mesh.ts`): průřez po 1,5 m obvodu – okraj o 0,3 m přes terén,
  příkop 0–4 m (dno 1,5 m pod terénem), násep 4–10 m (koruna 2 m, `rampartProfile`); úseky na
  sebe plynule navazují (přechod 3 m), v bráně průchod. Starý val (`rampartHeight` pod 1) je
  nižší a zaoblený. Hlína a tráva jsou dvě sítě (hlína – materiál jam obydlí, tráva – textura
  trávy terénu se sezónou): čtverec sítě je tráva podle podílu zarostení úseku – od 0,3 do 2,7
  roku po dokončení (`RAMPART_GRASS_YEARS`), dno příkopu zaroste poslední.
- **Prořez příkopu** (`pit-cut.ts`, `ditchCuts`, `packDitchCuts`): terén a obtisky na něm se
  v příkopu zahodí ve fragment shaderu podle **vzdálenosti od úseček osy příkopu** (pole
  uniform – vec4 na úsečku, nejvýš `MAX_DITCH_CUTS` = 48; víc – ty nejblíž středu obvodu).
  Maska by byla 16. sampler terénu (má jich 15, WebGL 2 zaručuje jen 16) a musela by se
  překreslovat se stavbou; úseček je málo – změřeno: čtvercový val 350 m 20 úseček, s branou 21,
  se dvěma 22; obvod z bodů – osa příkopu zjednodušená Douglas–Peuckerem na 0,1 m
  (`simplifyLine`), mimo obdélník všech úseček stojí
  test jedno porovnání. Úsečky
  jen tam, kde je příkop hlubší než 8 cm, konce souvislého kusu zkrácené o půl šířky (prořez
  kolem úsečky je zakulacený a nesmí do průchodu brány).
- **Renderer** (`lib/scene/fortification-renderer.ts`): díly
  `models/fortifications/fortifications.glb` (`tools/blender/fortifications.py`, CC0 –
  3 varianty kůlu, kůl a trám brány, křídla z prken a z proutí, závora; bez UV, jen barva
  materiálu – pozice, normála, 4 sloupce matice a barva instance = 7 vertex bufferů) jako
  nehybné instance `fort-…` (`CULLED_MESHES` – ořez po čtvercích, stínová mapa kreslí všechny).
  Změna se pozná podle otisku opevnění (`JSON.stringify`) – jen tehdy se přestaví instance,
  plot, sítě valu a prořez; `VillageRenderer.update` pak vrátí true (kreslí se jen při změně).
- **Ukázka:** `/dev/buildings` – tlačítko **Opevnění** (`fortification-showcase.ts`): plot,
  palisáda, val (zarostlý), val s palisádou, staveniště palisády (žlab a kůly od brány),
  stará palisáda (šedá, nakřivo, mezery), průlom (zavřená rozsekaná brána) a rozestavěný val.
- **Hradby – ochoz, roštová, komorová** (fortifications.md – Hradby a obrana, Rozhraní
  a scéna; plán hradeb Ú7): druh dílu z jádra (`segmentWall` → `SegmentBuild.ground/top.layer`
  = `WallKind`), na valu stojí hradba od koruny (7 m) a vše se zvedne o korunu (`crownLift`).
  Rozměry jsou čísla scény (`WALKWAY`, `CRIB`, `CHAMBER` ve `fortification-layout.ts`), díly
  z `fortifications.glb` (Ú3). Instance mají navíc vodorovné měřítko `scaleX` / `scaleZ`
  (`fortInstanceMatrix`) – fošny a komory se roztáhnou napříč.
  - **Palisáda s ochozem** (`walkwayLayout`): kůly kreslí `palisadeLayout` na čáře palisády
    (0,75 m – ochoz je přístavba, kůly se nehnou); za nimi fošny po 2 m roztažené na 0,9 m, vrch
    `WALKWAY.deckM` = 2 m (1,5 m pod špičkami), sloupek na spoji fošen od zeminy k fošně, schůdky
    jednou v úseku (čtvrtina délky – mimo bránu) od paty za ochozem ke kůlům (výška
    `scaleY`). Násyp zevnitř (síť): koruna 1,2 m za kůly do 1,75 m, svah k vnitřnímu okraji
    pásu 5,5 m; zarůstá trávou jako val. Na valu násyp není (je jím val), sloupky a schůdky stojí
    na skutečné výšce valu (`rampartProfile`).
  - **Roštová** (`cribLayout`, pás 7 m, výška 3 m): kamenná plenta po 1 m na vnější hraně
    (`facing-stone-a/-b` podle `hash01`, svislé měřítko na 3 m), na koruně dvě příčné klády
    roštu po 2 m napůl v hlíně, stupňovitý týl – podélná kláda po 4 m v každém z 6 pater, patro
    o 0,2 m dovnitř, předprseň po 2 m za plentou. Hliněné jádro (síť) od plenty, koruna do 5,6 m,
    týl k zemi na 7 m.
  - **Komorová** (`chamberLayout`, pás 8 m, výška 4 m): srubové komory po 5 m roztažené přes pás
    (`scaleZ` 2,4), čelní kamenná zeď po 1 m vně, předprseň po 2 m; výplň komor (síť) mezi
    vnitřními líci srubů ve výšce 3,85 m.
  - **Staveniště** (`fortSitePhase`): ochoz – žlab (20 %), kůly (do 60 %), pak násyp a fošny od
    začátku úseku; roštová roste po patrech (výška jádra, plenty i týlu); komorová – komory od
    začátku úseku (první polovina), pak výplň a čelní zeď (výška). Předprseň až na hotovém
    dílu. Vytyčení ustoupí, jakmile práce dílu začala. Brány vyšších stupňů jako u palisády,
    klešťová brána a věž – níž (Ú18).
  - **Stáří a průlom:** dřevo šedne podle `woodTint(stáří, druh)` (životnost druhu), plenta
    a čelní zeď nestárnou; za životností díly řídnou podle stavu úseku, v průlomu chybí.
  - **Zemina hradeb** (`wallCoreMeshData` v `rampart-mesh.ts`, `wallCoreAt`, `wallCoreProfile`):
    průřezy po 1,5 m obvodu se stejným počtem sloupců pro všechny druhy
    (`WALL_CORE_COLUMNS`), v bráně a ve zbořené části nic; kus bez zeminy se nekreslí. Hlína
    a tráva jako val – sítě `village-fort-core-<id>` a `…-grass-<id>`.
  - **Ukázka:** `/dev/buildings` – tlačítko **Hradby** (`SHOWCASE_WALLS`): ochoz, roštová,
    komorová (12 let), ochoz na valu, staveniště roštové a komorové.
- **Val vně, vodní příkop, klešťová brána a věž** (fortifications.md – Hradby a obrana, Druhy
  a Brány; plán hradeb Ú18):
  - **Val vně hradby** (`rampartOutside` – vrstvy dílu z jádra, `segmentRampart` →
    `SegmentBuild.rampart.outside` / `water`): týž průřez valu posunutý o `rampartOutside.outM`
    (7 m) ven – příkop 7–3 m vně křivky (osa 5 m vně), koruna na křivce (`RampartLook.offset`).
    Hradba stojí na místě (čára kůlů, plenta) a zvedne se o korunu po dílech (`crownLift` – kde val
    není, 0); pod širší hradbou se koruna rozšíří (`RampartLook.wide` = `segmentBand.inM` − 3 m,
    vnitřní svah se posune dovnitř), násyp ochozu na valu není – sloupky a schůdky stojí na valu
    (`rampartGround`). Síť valu, prořez příkopu (`ditchCuts`) a vytyčení běží po dílech, ne podle
    druhu opevnění. Doplňovaný val (`fortWork: 'rampart'`) roste s prací dílu a hradba na něm stojí
    dál (staveniště valu vně – vytyčení okrajů jeho pásu). Návrh Clauda: jádro hradeb pod širokou
    korunou se zvedá vcelku jako na valu na křivce.
  - **Voda v příkopu** (`moatWaterRuns`, `moatWaterLine`, `moatWaterMeshData`): hladina po
    souvislých kusech dílů s napuštěným příkopem (`moatDay`) a hotovým valem, jen kde je příkop
    hlubší než 0,6 m (průchod brány – hráz); rovná napříč, 0,5 m pod okrajem plného příkopu
    (u nižšího valu nejvýš 0,35 m), okraje zasunuté do stěn příkopu. Síť `village-fort-moat-<id>`
    s PBR materiálem s oparem (`applyGammaFog`), nevrhá stín.
  - **Led** (`moatIceOn(dayOfYear)` – měsíce `moat.frozenMonths` jako `moatFrozen` v jádru; Martin 8. 11. 2026: „Má zamrznout“): `VillageRenderer.setSeason` → `FortificationRenderer.setSeason`
    vymění materiál hladiny za led jen při změně (vrátí true → `needsRender`).
  - **Klešťová brána** (`SceneFortification.gateLooks` z `sceneFortGates` ve `fort-view.ts` –
    ulička z jádra `pincerAlley` od vnitřního okraje pásu blokujícího dílu, druh `pincerArmKind`,
    stáří a průběh stavby brány; `pincerGateInstances`): ramena od čáry hradby po vnitřní konec
    uličky – u palisády palisáda s ochozem (kůly k uličce, fošny na sloupcích, schůdky u konce),
    u roštové a komorové kamenné čelo s ochozem a předprsní na koruně. Rozestavěná ramena rostou od
    ústí; vrata (kůly, křídla, trám) na vnitřním konci až na hotové bráně – pak v pásu zůstanou
    jen kůly a trám (`fortGateInstances`).
  - **Věž nad branou** (`towerInstances`, díl `tower`): stojící věž (`gateTowerStands`) nad vraty
    – střed na vnitřním konci uličky, natočená podél tětivy, dřevo šedne podle `tower.lifeYears`;
    rozestavěná se nekreslí (návrh Clauda).
  - **Ukázka:** `/dev/buildings` – tlačítko **Brány** (`SHOWCASE_GATES`): palisáda s valem vně
    a vodou v polovině příkopu (tlačítko Zima – led), ochoz s valem vně, klešťovou bránou a věží,
    palisáda s klešťovou bránou (vrata zavřená), roštová s klešťovou bránou a věží a palisáda,
    ke které se val vně dosypává. Ukázka prořízne příkopy nejblíž cíli kamery (`setView`).
  - **Hradba na koruně valu** (Martin 9. 11. 2026: „Pokud se jedná o palisádu nebo polský plot,
    má stát na koruně valu“): scéna vsi ji tak kreslí – na valu na křivce kůly na koruně 7 m od
    křivky, na valu vně na místě zvednuté o korunu (`crownLift`, ověřeno snímkem 9. 11.: kůly
    stojí na koruně, průchod valem v bráně). Scéna boje (`army.ts`) bere čáru hradby z bojiště
    (`battleWallsOf` – u valu na křivce koruna, dřív vnější okraj příkopu, kde lezci a žebříky
    zvednutí o val viseli nad příkopem).
  - Testy `__tests__/rampart-mesh.test.ts` a `fortification-layout.test.ts` (klešťová brána).
- **Výkon** (`measure-scenery-culling.ts`, Vlkov 1138310652): palisáda 355 m (6 × 6 čtverců,
  2 brány) = 1376 instancí v 6 dílech, 39,9 k trojúhelníků a 6 draw callů kamery (+ 6 do stínové
  mapy); s ořezem 16 × 16 je opevnění kolem vsi v záběru celé (odstup 60, 120 i 400 m – 100 %),
  ořez pomůže, až je ves mimo záběr. Val stejného obvodu 8,3 k trojúhelníků ve 2 sítích, plot
  nepřidá žádný draw call (sdílené instance pleteného plotu). Les a dekorace krajiny pro
  srovnání: 0,1–1,5 M trojúhelníků a 41–86 draw callů podle odstupu.

## Rozebírání a opuštěné stavby ve scéně (demolition.md – Rozhraní; Ú11)

Scéna nemá nové modely – **rozebírání = fáze staveniště pozpátku** (návrh Clauda). Pomocné čisté
funkce jsou v `apps/web/lib/demolition-view.ts` (`demolitionLooks`, `demolitionSiteProgress`).

- **Zdroj:** stavba `Construction` druhu `demolition` (`demolition.structure/id`); průběh je
  `buildProgress` z `summary.constructions` (po setinách – scéna se přestaví jen při změně).
- **Obydlí a modla/svatyně:** bouraná stavba se ve scéně nahradí **záznamem staveniště** s
  `built: false`, `progress = 1 − průběh`, `demolition` (průběh) a **`id` = id stavby bourání** (ne
  stavby). Kreslí ji tedy existující cesta staveniště (`constructionState(kind, progress)`,
  `dwellingKey` po 2 %, `sacredBuildingKey`) a práce vesničanů (`LaborTarget { kind: 'site', id }`
  z `labor-report.ts`) najde dům v `ctx.houses` bez změny `villager-plan-sites.ts`.
  `sceneVillage` (obydlí) a `sceneSacred` (modla, svatyně) v `village-view-scene.ts` a
  `village-view-buildings.ts`.
- **Ohrada:** `ScenePen` zůstává (`built: true`, zvířata a stoh pryč), nese `demolition` a
  `demolitionSite`. `scenePenViews` dá `PenView.progress = 1 − demolition` (max 0,999) – `penStage`
  ubírá plot po fázích stavby; v `villager-plan-cast.ts` je ohrada `House` s `id = demolitionSite`
  a `built: false`, takže bouračka stojí kolem plotu jako na staveništi.
- **Kreslí se jen při změně:** klíče (`dwellingKey`, `sacredBuildingKey`, klíč ohrady) nesou
  průběh po 2 % (ohrada po 0,25 %); bez změny klíče se nic nepřestaví a `needsRender` se nesáhne.
- **Opuštěné stavby** (`disusedDay`, `wear.abandonedDay`) nepotřebují nic nového: modla a
  svatyně i ohrada nesou `condition` z `structureCondition(wear, …)` (a `abandoned` u modly a
  svatyně) a scéna volí stupeň rozpadu z `structure-decay.ts`; vyklizené obydlí chátrá přes
  `condition` a `inhabited: false` (`dwelling-decay.ts`). Hranice stupňů jsou beze změny.
- **Humno (Ú7):** bourané humno je záznam `SceneThreshingFloor` s `built: false`, `progress = 1 − průběh`,
  `demolition` a `id` = id stavby bourání (stejný trik jako obydlí); renderer humna i `floorPhase`
  fáze staveniště bez změny, práce vesničanů jde na `threshingFloorSite`. Pohled
  (`threshingFloorsOf`) pak nese stejné id a `use.demolishing`, takže jde bourání zrušit. Opuštěné
  humno nemlátí a nemá hromadu zrna. **Jáma a sad:** pro bourání bez vlastní animace (sad zmizí
  po dokončení, jáma také); opuštěná jáma se kreslí jako prázdná (`fill` 0, `visiblePits`).
- **Chování na začátku:** při průběhu 0 (práce ještě nezačala) je stavba hned celé staveniště
  (`progress` 1) – rozdíl proti hotovému modelu je jen v dílech staveniště, ne v tvaru.
- Test: `apps/web/lib/__tests__/demolition-view.test.ts`.

## Kostel ve scéně (churches.md – Scéna; úloha M6)

Model se skládá **jen z `churchParts`** jádra (`church-geometry.ts`, viz `docs/code/village-masonry.md`) – ve scéně se rozměry nikde neopakují.

- `lib/scene/church-mesh.ts` – čistá funkce `churchMeshData(parts, progress, thickness)` → `{ walls, roofs, openings }` (`ChurchMeshArrays`: polohy, normály, barvy RGBA, UV, indexy) a `churchScaffoldData(parts, walls, thickness)` (lešení). `thickness` je číslo, nebo funkce výšky části (`wallThickness`). Místní souřadnice jako v jádře, y = 0 je terén; zdi sahají 1,5 m pod terén a `FOUNDATION_LIFT_M` (0,3 m) nad něj. Zdi jsou tlusté stěny (`rect` 4 stěny, `circle` 24 a `half` 12 úseků), výška = 0,3 + výška části × `walls`; střechy až od `roof > 0` a jen u hotových zdí – sedlová a pultová rostou po délce, kuželová a koncha po úsecích; štíty jsou ve `walls`. Okna (půlkruhově zaklenutá, po ≈ 3 m, horní třetina zdi lodi) a vchod na západě (nejzápadnější část kromě bočních lodí) jsou tmavé obdélníky těsně před zdí a ukážou se, až zeď dosáhne jejich horní hrany. Omítka (`decor`) roste od paty barvou vrcholů, holý kámen je tmavší šedohnědý.
- `lib/church-view.ts` – `SceneChurch` (id, typ, rozměry, poloha, `progress`, `decorated`), `sceneChurchOf(church)` pro dostavěný kostel.
- `lib/scene/church-renderer.ts` – `ChurchRenderer(scene, { decalHeight, addShadowCaster })`: `setChurches(list)` (vrací true při změně; klíč = JSON kostela), `count()`, `dispose()`. Jeden PBR materiál s `applyGammaFog` a barvami ve vrcholech; pata na nejvyšším bodě půdorysu (`churchFootprintWorld`), `rotation.y = churchModelRotationY(rotation)` (= `rotation`, konvence budov – sedí s `churchFootprintWorld`, test `church-renderer.test.ts`); lešení jen při `0 < walls < 1`. Vytváří ho `VillageRenderer` (`setChurches`), z Reactu `LandscapeScene.setChurches(list)` (pamatuje si seznam i pro ves vytvořenou později). Data: `SceneVillage.churches` (`sceneChurches` v `lib/church-view.ts` – dostavěné kostely a staveniště podle `churchProgress`, kostel ve výzdobě jednou podle staveniště) předá `LandscapeScene.setVillage` do `setChurches`; ves bez kostela nic nevolá.
- **Staveniště, hřbitůvek a svatby (úloha M8):** `SceneChurch` nese i `built`, `priest`, `graves` (počet obsazených hrobů) a u staveniště `site` (`SceneChurchSite`: `kiln`, `sandPit`, `limeT`, `burning` = `burnUntilDay` je zapsán, `kilnBuilt`, `stone` a `sand` = podíl hotové práce); po střeše `site` chybí – pec, jámy a hromady zmizí, písník nezůstává (návrh Clauda: zarostlou jámu nekreslíme). `lib/scene/church-site-layout.ts` (čisté funkce, vzor `ore-site-layout.ts`): `churchSitePits` (pec s kamenným věncem a tmavým dnem – do dostavění pece jen hliněný výkop, vápenná jáma `limePitCenter`, žlutý písník), `churchSiteHeaps` (šedá hromada kamene a žlutá písku, poloměr `heapRadius` podle práce), `churchSiteGlow` (bílá hladina vápna při `limeT > 0`, žhavý oheň při pálení – materiál bez osvětlení), `churchGravePlaces` (mřížka 2 × 1,25 m v `churchyardRect`, mimo zdi kostela, od kněžiště k západu; hrob č. i je vždy na místě č. i; nejvýš `churchyardGraves`) a `churchGraveGeometry` (nízký pahorek s dřevěným křížem v čele, poslední tři čerstvé), `churchDoorWorld` (vchod a směr ven – stejné pravidlo jako okno a vchod v `church-mesh.ts`). `lib/scene/church-site-renderer.ts` (`ChurchSiteRenderer`, klíč `churchSiteKey`) vytváří `VillageRenderer` a volá ho ze `setChurches`; stejně tam `updateSmokeSources` přidá při pálení dým pece (`kind: 'milir'`, seed `CHURCH_KILN_SMOKE_SEED + id`).
- **Svatby křesťanů u kostela:** `SceneWedding.christian` (oba z páru `faith === 'christian'`, `wedding-view.ts`); `weddingSiteCandidates(village, from, christian)` pro křesťany vrátí jen dostavěné kostely s knězem do `WEDDING_SITE_RADIUS_M` (druh `church`, od nejbližšího; bez nich beze změny), `weddingSiteOf` postaví pár `CHURCH_SITE.coupleM` před vchod (`churchDoorWorld`), průvod přichází zepředu, bez ohně. Pohani beze změny.
- **Kněz před vchodem:** `SceneChurch.priestId` (id kněze, `church-view.ts`). `priestFigures` (`villager-plan-priest.ts`) ho v `planVillagersWithCrew` bere z rozpisu lidí úplně napřed (`takeId` před `draftStaff`), ať ho plán nepošle orat: postava stojí `PRIEST_DOOR_M` (2,5 m) před vchodem (`churchDoorWorld`) čelem ven, úloha `PersonJob { kind: 'priest', church }`, role fází `priest` (`villager-phases.ts` – postávání, modlitba `pray`), v panelu „jde ke kostelu“ / „stojí před kostelem“. Oděv `PRIEST_CLOTH` (tmavá kutna, `villager-plan-types.ts`) dávají `figure` i `personFigure` každé postavě s `ScenePerson.priest`, v každé činnosti stejný.
- **Mistři huti při práci:** `masterFigures` (`villager-plan-masons.ts`, churches.md – Mistři huti při práci) bere lidi s `ScenePerson.mason` z rozpisu hned po knězi (`takeId` před `draftStaff`) – do práce vsi ani k spřežení nejdou. Práci dne určuje `masterWork` podle prvního kostela s podílem `build` (`LaborShare.churchWork`): stavbyvedoucí při každé práci u zdí (`site`; jen písek – u písníku `sand`), vápeník při `lime` nebo hořící peci u pece (`kiln`), kameník při `quarry` v lomu (`SceneVillage.quarries`, jinak při zdění u hromady kamene – `dress`), zedník při `walls`/`foundation` a štukatér při `decor` u zdi (body vně obrysu `churchWallSpots`, losem podle člověka), jinak `home` u dveří domu. Úloha `PersonJob { kind: 'master', craft, church, work }`; nevyjde-li místo, postává doma, a když ani tam, postavu nemá, ale zůstane obsazený. Role fází `master-*` (`villager-phases.ts`; `masterPhases` dává kroky jinde – `wall` obchůzka, `haul` kámen k peci či zdi, `pit` hašení v jámě jen s vápnem): měření latí `measure`, tlučení `break-stone`, nůše `carry-stone`, ožeh `stoke`, míchadlo `slake`, tesání `dress`, kladení `lay`, malta `mortar`, omítání `plaster`; věty v `PHASE_TEXTS` a `MASTER_TEXTS` / `MASTER_LEGS` (`person-activity.ts`). **Stavbyvedoucí** (Martin 12. 11. 2026): bez práce stavby (příprava, kácení) `layout` / role `master-layout` – vyměřuje půdorys (`lay-out`, `measure`, krok `wall` kolem obrysu); při stavbě `master-site` přeměřuje a kontroluje zdi (`remeasure`, `inspect`) a obchůzkami (`roundPlaces`) chodí k lomu (jen s `quarry` a lomem ve scéně), k peci (`lime` nebo hoří), k písníku (`sand`) a k dveřím dvorce vojvody (`SceneLabor.lord.home`, `manorDoor`; hlášení `report`). Kroky mají `far: true` – `TRANSIT_SHARE_FAR` 0,8 místo 0,6 (ostatní role beze změny), cesty `to-*` a zpět `back-to-site`. Pomocníci vsi na podílu stavby kostela zůstávají u stavby (klip `build`).
- **Lom – poddaní lámou u skal, kameník přisekává na ploše** (churches.md – Mistři huti při práci, Lom; Martin 12. 11. 2026: „ať kameník neláme krumpáčem kámen v lomu – to dělají poddaní“; fortifications.md – Lom jako plocha u skal, Martin 14. 11. 2026): lom je plocha u skal – `SceneQuarry` nese střed a natočení plochy a `rock` (bod lámání na okraji výchozu, směr do skály `hx, hz` a poloměr výchozu `r`; `quarryRockOf` ve `village-view-scene.ts` z `Quarry.rock` a vrstvy překážek, starší lom na výchozu láme na okraji výchozu za plochou – −z v osách lomu). Ve scéně (`stone-pile-layout.ts`) bez vylomené stěny: na ploše donesené bloky (`QUARRY_PILES.broken`, díl a), hromada přisekaného kamene (`heap`, díl b) a bloky v zásobě (`spare`), u výchozu hromádka vylomených bloků za lamači (`QUARRY_ROCK_PILE`, `quarryRockPileAt`, osy u bodu lámání `rockToWorld`); rozestavěný lom jen `broken`. Postavy podílu lámání (`activity: 'quarry'`, cíl lom, `construction` id stavby – kostel, hradba i zásoba) dává `quarryFigures` (`villager-plan-quarry.ts`) hned po řemeslnících; podíl pak má počet postav 0 a `placer` ho přeskočí. Lámou muži (`onlySex: 'male'`, ves bez mužů kdokoli dospělý): první postava láme krumpáčem `quarry` u výchozu (role `quarry-break` s přestávkou `pause`) – místa `quarryFaceSpots` po obvodu skály (poloměr `r` + 0,75 m, rozestup 1,1 m po obvodu, nejvýš 3,1 m na každou stranu od bodu lámání, mimo hromádku bloků, čelem do skály, napřed u místa kameníka); další (≈ pětina, aspoň jeden – `BLOCK_CARRY`, jen když je hromádka u skály od bloků na ploše dál než 4 m) **nosí bloky** v nůších jako pochůzku `shuttle` s `errand` od bloků na ploše (`rest` – skládá) k hromádce u skály (nakládá) a zpět s `carry-stone`, úloha `{ kind: 'fetch', goods: 'block' }` („jde ke skále pro bloky“, „nakládá vylomený blok do nůše“, „nosí blok do lomu“, „skládá bloky u kameníka“); další je **odnášeč** na ploše (`PersonJob.stacker`, role `quarry-stack` – u donesených bloků zvedne kámen `lay`, v nůši `carry-stone` ho odnese na okraj hromady přisekaného kamene – krok jinde `heap` – a vrátí se; fáze `take-stone` / `stack-stone`), ostatní lámou; kdo se ke skále nevejde, postavu nemá. **Nosiči bez vozu:** když dnes z lomu nejede vůz s kamenem téže stavby (podíl `haul`, `job` `stone`) a místo stavby (`stoneDestination` – hromada kamene u kostela `stoneHeapAt`, nejbližší bod obvodu hradby podle `SceneFortification.constructions`, jinak nejbližší hromada kamení u dvorce, bez ní dvorec) je od plochy lomu dál než `STONE_CARRY.overM` 40 m, nosí poslední ≈ třetina postav (až od tří postav, aspoň jedna, nejvýš všechny kromě lámajících, nosičů bloků a odnášeče; jediná postava jen láme) kámen v nůších jako pochůzku `shuttle` s `errand`: od hromady u stavby (`rest` – skládá `lay`) k hromadě přisekaného kamene na ploše bez nákladu, tam nakládá (`lay`) a zpět s `carry-stone`; úloha `{ kind: 'fetch', goods: 'stone' }`. **Vůz s kamenem** (Martin 12. 11. 2026: „Další poddaný si od něj přisekané kameny odebírá a nakládá je na vůz, nebo na hromadu, pokud vůz není poblíž. Vůz vozí kameny na staveniště.“): podíl `haul` s `job` `stone` dostane dvoukolák s nákladem `stone` (`SceneCart.job.construction` – stavba). Cíl jízdy (`cartGoalToday` ve `village-view-crafts.ts`) je z lomu (`from` – střed lomu jako jádro) ke konci uložené jízdy stavby (`Construction.stoneCart`), obráceně (`reverse` – trasa vede od stavby k lomu); `withStoneCartHeaps` (`village-view-scene.ts`) ho posune k hromadě, kam nosí i nosiči (`stoneDestination` ve `stone-destination.ts` – společné pro nosiče i vůz), a kam k ní vůz nedojede, jede ke konci uložené jízdy (`anyOf`). Trasu počítá prohlížeč vozovou sítí jako u ostatních jízd (`withCartRoutes`). Ve scéně (`villageCartPlans`) jede vůz od stavby prázdný k lomu, nakládá na konci trasy ještě před obratištěm (`shuttleRoute(…, stopAtEnd)`), plný zpět a u stavby skládá – ne od ohrady; vozka je dospělý člověk vsi jako u ostatních vozů (`draftStaff` – první člověk podílu `haul`). Odnášeč u lomu s takovým vozem (`stoneCartLoadSpot` – kus za zadkem vozu na konci trasy) nosí kameny k vozu místo na hromadu (role `quarry-load`, fáze `load-stone` – kroky delší a dál smějí, `far`; rozhoduje vůz dne, ne okamžik, kdy u lomu stojí). Věty: vůz a vozka „vrací se k lomu“, „nakládá kámen“, „veze kámen na stavbu“, „skládá kámen na hromadu“, odnášeč „nakládá kámen na vůz“. **Kameník v lomu** (`masterWork` `quarry`): stojí na ploše u donesených bloků (`quarryDressSpot`) a přisekává je (`dress`, fáze `trim-stone`), mezi tím chodí ukazovat k výchozu za řadu lámajících (`quarryShowSpot` – 1,1 m za řadou, 2,2 m stranou od bodu lámání; krok jinde `face`; fáze `show-quarry` – stání `REST_CLIPS` nebo `measure`); krumpáč nebere. Stavbyvedoucí při obchůzce lomu stojí stranou od lámajících (`quarryVisitSpot`). Věty: „láme kámen“, „odnáší kameny na hromadu“, „odebírá přisekané kameny“, „nosí kámen na stavbu“, kameník „přisekává kámen“ a „ukazuje, jak lámat kámen“; cesta „jde do lomu“.
- **Vyhořelý kostel** (plán 2026-12-10-church-attack – Úloha 10): `SceneChurch.roofBurned` a
  `VillageChurch.roofBurned` (`churchRoofed` z jádra – `Church.roofBurnedDay`; i kostel ve výzdobě
  podle staveniště) – stojí zdi, kostel neslouží; se střechou chybí. Scéna (Úloha 12):
  `burnedChurchMesh` (`church-fire.ts`) – bez střech, zdi i kamenné štíty stojí, ohořelé (barvy
  vrcholů × 0,62, od 30 % výšky nahoru čím dál víc sazí – u koruny × 0,22).
- **Kostel v útoku** (plán 2026-12-10-church-attack – Úloha 12; groups.md, řádky 55–56):
  zapálenou střechu (`journeyWrecks` → `SceneWrecks.churches` – `wrecksOf`, `withWrecks` v
  `lib/journey-wrecks.ts`) dostane kostel jako `SceneChurch.roofFire` (den zapálení – jen dokud ves
  neví, že vyhořel; `LandscapeScene.setVillage` pak předá kostely s ním do `setChurches`). Na cizí
  mapě útočníka přijde zapálení ze znalosti výpravy (`SeenChurch.roofFire` – `seenWithWrecks`,
  `seenVillageOf`; journey.md – Okamžitá viditelnost) a vyhořelý kostel z `SeenChurch.roofBurnedDay`.
  `churchFires` (`church-fire.ts`) – plameny tvaru požáru domu (`houseFireShape`) na střechách
  částí: sedlová po ose v polovině výšky střechy (jeden oheň na 4 m, nejvýš 4 na část), kuželová
  a koncha u vrcholu; `HeapFire.lift` – výška nad terénem (pata kostela `churchBaseHeight` jako
  model). Druh `church-fire` (`churchFireKind`, vlastní `ClearingFireRenderer` v `LandscapeScene`
  – `updateChurchFires` jen při změně `churchFireKey`, `animate()` jako požár domů): fáze `roof`
  hoří naplno od dne zapálení, dokud ves nedostane `church-fire`; v den zřícení
  (`SceneChurch.roofBurnedDay`) fáze `ruin` – dohořívá mezi zdmi níž (35 % výšky zdi) podle
  `houseFireState` (s domy, na které oheň přeskočil). Muži u kostela, žebřík a šípy – journey.md
  (Útok skupiny na kostel – Scéna).
- **Panel:** `VillageChurch.coverage` (`churchCoverage` z jádra, celá ves) – ikona lidí s % u dostavěného kostela (`selection-church-coverage`); hroby `obsazené / celkem` s volnými v popisku.

## Kamenný dvorec a rychta ve scéně (manor.md – Druhy dvorce; plán 2026-12-13-manor-building – Úloha 8)

- **Vzhled obydlí:** `SceneDwelling.look` (`'stone' | 'rychta'`, `village-view-scene.ts` z `manorLook`): dvorec vsi s `Dwelling.stone` je `stone`, srubový dvorec po novince `rychta` je `rychta` (kamenný si nechá kámen, zemnice ve dvoře a starý `dvorec` svůj vzhled). Přestavba na kámen (`stone-manor`) dá obydlí `look: 'stone'` ve chvíli, kdy zdi začnou růst (`walls > 0`) – zdivo stojí na obrysu srubu a ten se přestane kreslit; v základech srub ještě stojí. `dwellingKey` nese `look`.
- **Klíč modelu:** `lib/scene/stone-manor.ts` (čisté) – `dwellingModelKey(d)` = `'stone'` (bez GLB), `'rychta'` (jen srubový dvorec) nebo typ obydlí; `houseModelOf` ho používá, `ModelKey` má navíc `'rychta'`. `LAZY_DWELLING_TYPES` obsahuje `rychta` (jen `rychta.glb`, `lazyDwellingUrls('rychta').site` je `null` – bez staveniště, stavěl se jako dvorec); `updateModels` instance `'stone'` nekreslí.
- **Zdivo:** `stoneManorWorldParts(position)` – `stoneManorParts()` a poloha otočená o +90° (`rotation + π/2`): osa lodi (místní +x) jde podél hřebene dvorce (místní z obydlí) a západní vchod lodi padne na vchod srubového dvorce (+z). Obrys zdí = obrys `DWELLING_FOOTPRINT_M['dvorec-srub']` (test `stone-manor.test.ts`).
- **Data:** `SceneVillage.stoneManors` (`sceneStoneManors` v `lib/stone-manor-view.ts`): hotové kamenné dvorce (`built`, `progress` celý, `roofBurned` při `Dwelling.roofBurnedDay`) a staveniště přestavby (`progress` z `masonryWorkProgress`, po tisícinách). Nová střecha vyhořelého dvorce (`roofOnly`) se jako u kostela kreslí vyhořelý, dokud není hotová. Id = id obydlí dvorce.
- **Kreslení:** `lib/scene/stone-manor-renderer.ts` – `StoneManorRenderer.update(list)` (vrací true při změně, klíč = JSON dvorce), `count()`, `dispose()`; meshe `churchMeshData` + `churchScaffoldData` z `church-mesh.ts` a jeden PBR materiál s `applyGammaFog` jako kostel (holý kámen, `decor` 0, lešení při `0 < walls < 1`); vyhořelý přes `burnedChurchMesh` – bez střechy, ohořelé zdi jako vyhořelý kostel (Otázka 1 plánu). Pata na nejvyšším rohu obrysu (`stoneManorBaseHeight`). Vytváří ho `VillageRenderer`, volá ho z `update` vsi.
- **Rychta:** model `rychta.glb` (Úloha 7) místo `dvorec-srub.glb`; rychta kamenného dvorce je jeho kamenné zdivo (jméno „Rychta“ v panelu, vzhled kámen – návrh Clauda: rychta je jen jméno, kámen má přednost před modelem). Staveniště pec, jáma a písník kamenného dvorce se zatím nekreslí (zdivo, lešení a fáze ano).

## Hořící ohrada a prolomený úsek ve scéně (plán 2026-12-10-wooden-fire – Úloha 8; `lib/scene/structure-fire.ts`)

- **Data:** `ScenePen.burning` – den zapálení útokem. Ves vlastníka ho dostane z `wrecksOf` →
  `withWrecks` (`lib/journey-wrecks.ts`, `SceneWrecks.structures` z `ExpeditionVisitor.wrecks`; jen
  `structure: 'pen'`, modla a svatyně až Úloha 10 – ohrada, kterou ves už nemá, se přeskočí), cizí
  mapa ze `SeenPen.burning` (`seenVillageOf` – den záznamu; klíč `seenSceneKey` s `~wood`).
- **Plameny:** `structureFires(BurningPen[])` – `HeapFire` tvaru požáru domu (`houseFireShape`): jeden
  oheň na přístřešku (`PenLayout.shelter`, výš) a nejvýš 3 rovnoměrně po kůlech plotu (bez kůlů
  branky), `lift` nad terénem v místě ohně, nejvýš `MAX_STRUCTURE_FIRES` (16). Druh `structure-fire`
  (`structureFireKind`, vlastní `ClearingFireRenderer` v `LandscapeScene` vedle plamenů kostela –
  `updateStructureFires` jen při změně `structureFireKey`, `animate()` v taktu `WATER_FPS`): hoří
  naplno od dne zapálení (`structureFireState`), a až ves dostane událost `structure-destroyed`,
  ohrada ze stavu zmizí a oheň s ní. Rozmístění hotových ohrad dává `VillageRenderer.builtPens()`.
- **Prolomený úsek:** `SceneWrecks.breaches` (`JourneyWrecks.breaches`) – `withWrecks` projede
  `breachFortification` (jádro, `raid-apply.ts`) na kopii `segments` a `gates` v `SceneVillage.forts`
  (`breachedDay`, ohořelý `burnedDay`, `state` 0; věž spálené brány zmizí i z `gateLooks`) – scéna
  hradby (`fortification-layout.ts` – `breached`, `burned`) ho kreslí stejně jako po
  `fortification-breach`. Na cizí mapě je průlom už v `SeenFortification.fort` (`seenWithWrecks`),
  klíč `seenSceneKey` ho nese (`~wood` + indexy prolomených dílů).
- **Boj beze změny:** prolamování úseku a stojící střelci kreslí scéna boje (`army.ts`) jako dnes.

## Mor a dobytčí mor ve scéně

Jen zobrazení stavu dne (`disasters.md` – Mor, Dobytčí mor, Ve scéně); nic se nehýbe, takže scéna
nic nepřekresluje a nemá `animate()`. Barvy a tvary jsou vlastní jednoduché meshe (válce, koule,
kvádry) bez cizích modelů.

- **Pohled** (`apps/web/lib/plague-view.ts`): `scenePlague` – nemocné domy (od dne onemocnění
  `until − sickDays` do uzdravení) a tábor (lidé s `away` druhu `quarantine`, nejvýš 12 postav,
  klíč `seed` = id prvního); `sceneCattleDead` – za ohradu kusy z posledních dvou dní **leží**,
  starší jsou **zahrabané** (mohyly; `cattleDeadBy` = rovnoměrně `deathShare` kusů po `deathDays`),
  skot bez ohrady (záporné id) ve scéně ohradu nemá. `SceneVillage.plague`, `.cattleDead`.
- **Rozvržení** (`scene/plague-layout.ts`): `campSite` (za nejvzdálenějším domem, směr ze seedu,
  dál podle pořadí, dokud je kolem ohně souš), `campTents`, `campFolk`, `flagSite`, `carcassesOf`
  (ležící kusy na posledních místech ohrady `PenLayout.spots`, mohyly před nimi), klíče
  `plagueKey` a `carcassKey` – scéna se přestaví jen při jejich změně.
- **Renderer** (`scene/plague-camp-renderer.ts`, v `village-renderer.ts`): žlutý prapor u
  nemocného domu, tábor (stany, kameny, polena, žhavé uhlíky), ležící kusy a mohyly; jeden
  sloučený mesh na druh dílu. Kusy se předávají z `applyPenHerds` (zná rozložení ohrad).
- **Lidé** (`scene/villager-plan-plague.ts`): anonymní postavy u ohně tábora (sedí / stojí čelem
  k ohni). Nemocní doma nevycházejí sami – nemocný je „zraněný“ a roster mu postavu nedá; lidé
  v karanténě jsou `away`.
- **Mrtví** nesou na Hřbitov nosiči pohřbu jako jindy (`funeral-view.ts`), od začátku moru bez
  průvodu (`mourners` prázdné). **Čerstvé hroby** už kreslí `cemetery-renderer.ts` (světlá hlína,
  dokud mohyla nezaroste).

## Sarančata ve scéně (disasters.md – Sarančata, Ve scéně; plán nákaz Úloha 17)

- **Co je vidět:** v den sednutí roje tmavý mrak nad středem vsi (kroužící kusy ve výšce 32–78 m, jen ten den); od 2. dne po sednutí do konce roku holé hnědé díly (osetý díl do žní, louka, pastvina a mladý úhor do seče) a od 1. 7. po nevybitých líhních totéž podle zbytku; v květnu a červnu při vybíjení líhní lidé s holemi na dílech nejblíž vsi, příkopy s ohni po okraji těchto dílů a slepice na dílech do 100 m od obydlí.
- **Stav dne:** `locust-view.ts` – `sceneLocusts(state, day)` → `SceneLocusts` v `SceneVillage.locusts` (`swarm` jen v `landedDay`, `eaten` 0–1 = 1 − (1 − `loss.grain` × `share`) × (1 − `hatch.loss` × `left`), `hatching` v okně líhní, dokud zbývá práce); nikdy budoucí rozpis. Nasazení v `village-view-scene.ts`.
- **Díly:** `field-look.ts` – `withLocusts` za `withTornado` (`LookContext.locusts`, klíč mezipaměti): `stage === 'sown'` nebo vzhled `meadow` / `pasture` / `young-fallow` dostane nižší a řidší porost, `bare` a hnědý odstín podle `eaten`; sklizený a posečený díl se nemění.
- **Rozmístění:** `scene/locust-layout.ts` (čisté) – `hatchParts` (osetá, připravená a lučinatá pole nejblíž středu vsi, nejvýš 6), `trenchesOf` (strana dílu ze seedu dílu, ohně po 3,2 m), `hensOf` (po dvou na díl do `LOCUSTS.hatch.chickenM`, nejvýš 14), `cloudPieces(seed)` (360 kusů).
- **Kreslení:** `scene/locust-renderer.ts` (`LocustRenderer` ve `village-renderer.ts`) – sloučené meshe (mrak, příkopy, žhavé kužele, slepice), vlastní primitiva bez cizích modelů, přestavba jen při změně (`update` → `false` při stejném vstupu). Hýbe se jen mrak: `animate` ve `VillageRenderer.animateSmoke` (krouží a jemně se zdvihá, po dni mesh zmizí a `animate` vrací `false`).
- **Lidé:** `scene/villager-plan-locusts.ts` – `locustBeaters` (úloha `locust-hatch` ve `villager-plan.ts`, klip `hoe`, až 3 na díl); postavy jsou jen s podílem práce `locust-hatch`, tedy jen ve dnech vybíjení.
- **Testy:** `lib/__tests__/locust-view.test.ts`, `scene/__tests__/locusts-scene.test.ts`.

## Karavany kupců ve scéně

Martin 5. 12. 2026: „čekal bych, že v průsmyku uvidím chodit karavany“ a „Chci, aby se karavany
reálně zobrazovaly“. Dálková karavana světa karavan ([village-trade.md](village-trade.md) –
Karavany kupců – svět) jde po zemské stezce přes mapu vsi, i když ve vsi nezastaví.

- **Kde je teď** (`application/caravans-on-cell.ts`): `caravansOnCell(deps, cell, nowMs)` – čistě
  z uloženého stavu (`CaravanRepository.active()`, fakta map `maps()` jen když přes mapu vede plán
  některé karavany), hodiny světa jako worker (`milliDayAt` / `realTimeOfMilliDay` v
  `domain/calendar.ts`). Plán (`plan.legs`) se rozloží na řadu map s předchozí a další mapou
  (na uzlu další spojení, na kraji spojení rovně dál) a časem přejezdu (`caravanMapMilliDays` –
  totéž jako krok) a dnem ve vsi (`CARAVAN_STOP_MILLI_DAYS` na mapě, kde je ves se zastávkou,
  o jejímž moru karavana neví – `caravanMapStops`, `caravanKnownSick` ze zpráv karavany; po otočení na mapu vjede bez
  zastávky). Krok zpracuje vjezdy celého dne naráz, takže uložený `milliDay` bývá až zítra –
  `caravanPlaceAt` jde od `at` po plánu **zpět**, dokud vjezd není ≤ teď; zaostává-li krok (worker
  stál), **dopředu** bez rozhodnutí na mapách. Čeká-li u brodu (`waitUntil`), stojí na kraji mapy
  brodu až do opadnutí vody (dřívější příjezd stav nenese – návrh Clauda); těsně po otočení
  (`reentry`) jela před vjezdem po téže mapě opačně. Za hranicí a před začátkem známého plánu nic.
  Výsledek `CaravanOnCell` – klíč, `prev` / `next`, `enterMs` / `exitMs`, `waiting` a `stayMs`
  (kolik z doby na mapě stojí ve vsi; chybí – projede).
  Test `caravans-on-cell.test.ts` (zpět, rychlá mapa, dopředu, brod, otočení, shoda se stavem po
  dnech kroku).
- **Kdo jde mapou** (`application/travellers-on-cell.ts`; travel.md – Pravidla 4 Scéna, plán
  2026-12-05-travel-tempo – Úloha 8): `travellersOnCell(deps, cell, nowMs)` – jedno API scény,
  karavany (`caravansOnCell`, `kind: 'caravan'`) a za nimi podle klíče nohy registru cest
  (`TravelRepository.onCell` – [world.md](world.md) – Registr cest). `TravellerOnCell` – klíč,
  `kind`, `prev` / `next` (sousední mapy nohy; null – vychází ze vsi, resp. končí ve vsi na této
  mapě), `enterMs` / `exitMs`, `waiting` (čeká na kraji u brodu do `enterMs`), u karavany
  `stayMs`, u nohy `party`, `homeVillageId`, `expeditionId?`. Mapu, kterou noha objíždí
  (`detour`), vynechá. `travellersOnPlayerVillage` – jen vlastní ves s políčkem světa. Test
  `travellers-on-cell.test.ts`.
- **Web** – `GET /api/travellers?village=` a `useTravellers` ([web-ui.md](web-ui.md) – Kdo jde
  mapou vsi); `useJourneyScene` předá celý seznam scéně (`LandscapeScene.setTravellers` – seznam,
  mapa a ves) – karavany i cesty mezi vsemi (níž).
- **Scéna** (`scene/travellers.ts`, bez Babylonu): `sceneTravellers` – osa stezky
  `travelMapPath(landscape, cell, prev, next)` (mezi dvěma mapami `caravanMapPath` – stejná
  funkce jako server; `LandscapeScene` ji přepočte s novou krajinou) a místo zastávky `stopS` – s dnem ve vsi (`stayMs`) a brankou dvorce `merchantVisitPath`
  (markets.md – Dálkové karavany, Den ve vsi; Martin 6. 12. 2026: „Asi ano“): osa
  `travelMapPath(…, prev, gate)` + `travelMapPath(…, gate, next)` (jako noha cesty mezi vsemi, která
  ve vsi končí a pak z ní vychází), `stopS` = délka cesty k brance – čelo stojí u branky, vozy za
  ním; čas na mapě beze změny (server – fakta vsi, ne osa scény), delší osa se rozloží do téhož
  okna (návrh Clauda); jinak (`merchantStopS` – ves bez dvorce: vrchol osy nejblíž bodu
  obejití vsi, kde se potkávají úseky stezky kostry `landscapeTrailLines`; prémiová stezka a mapa
  bez krajiny v půli osy – návrh Clauda). Karavana jede **s vozy** (markets.md – Dálkové karavany, Martin 4. 12. 2026: „Vozy“): zvířata `CARAVANS.animals` jsou spřežení volů, jeden vůz na spřežení
  (`OXEN.teamSize` – `MERCHANT_CARTS` = 4 čtyřkoláky), u každého vozka (kreslí ho vůz) a vlevo
  vedle korby pomocník (`MERCHANT_HELPERS` – zbytek `CARAVANS.people`, `CARTS.tradeCrew`). Čelo na
  podílu (teď − vjezd) / (výjezd − vjezd − `stayMs`) délky osy (`travellerHead`) – den ve vsi
  (markets.md – Dálkové karavany, Den ve vsi) stojí čelem v `stopS`, vozy a pomocníci stojí, vozy za ním po
  `CARAVAN_GAP_M.cart` jako karavana výpravy (`travellerCartPlans` → `CartCaravan`). Kdo je ještě
  nebo už za krajem mapy, se nekreslí; u brodu stojí celá karavana u kraje. Mapu přejede tempem
  výprav (≈ 5,2 herního dne, ≈ 7,5 min – village-trade.md, Tempo a den ve vsi) ≈ 5 m/s – kola
  a nohy volů se nad `MAX_STEP_M_S` (pochod po vozové cestě `TRAVEL.marchMetersPerSecond` × `TRAVEL.roadPace.wagon`
  ≈ 6 m/s) nezrychlují, klip chůze pomocníků nejvýš × 2 jako u výpravy (journey-riders.ts). Bez popisků; klik
  vybere celou karavanu (Klik na karavanu níž).
- **Klik na karavanu** (markets.md – Dálkové karavany, Panel karavany): `pickTraveller(list, nowMs,
x, y, project, groundHeight)` (travellers.ts) – pomocníci, lidé a dobytek z `travellerFigures`
  a vozy po ose (jho, střed a konec korby `k × CARAVAN_GAP_M.cart` za čelem) jako úsečka od země
  nahoru; bližší průmět do `TRAVELLER_PICK_PX` vyhraje → `SceneWarView.travellerHit` →
  `ScenePointer` (`caravanTarget`: blíž než člověk vsi a spřežení či vůz) → výběr
  `{ kind: 'caravan', key }` (klíč z `/api/travellers`). Karavana výpravy vsi: postava karavany
  (`VillageVillagers.pickCaravanFigure` – klíč `caravan:<caravanKey>:…`, i lidé, kteří se stěhují)
  a vůz výpravy (`SceneExpedition.carts`) → `expeditionOfFigure` (caravan.ts) →
  `ownCaravanKey(e.id)` (caravan-panel.ts). Kroužky pod lidmi a dobytkem vybrané karavany kupců
  a cest jedou s nimi (`ArmyRenderer.selectTraveller` – figury `mc:<klíč>:…`); pod lidmi karavany
  výpravy vsi (nosiči, pomocníci u vozů, lidé, kteří se stěhují) je kreslí ves
  (`VillageVillagers.selectCaravan` s předponou `ownCaravanFigures(key)` = `caravan:<id>:` – každá
  jízda výpravy; nosiče a pomocníky vsi kreslí rozvrh jako `person:<id>`, klíč karavany postavy
  proto dává `caravanFigureKey` (caravan.ts – postava dne svůj klíč, člověk vsi klíč své úlohy
  karavany z obsazení dne `PersonTask`), týž i pro klik `pickCaravanFigure`; činnost karavany, která
  začne, když je karavana za krajem mapy (póza úlohy skrytá – `activityPose` ve
  `villager-schedule.ts`), nejde ode dveří k začátku stezky – nosič je pryč celý den, a vrací-li
  se, ukáže ho póza karavany až na kraji mapy; kroužky se posunou
  při každém zápisu postav, skrytá postava kroužek nemá; modely postav se načtou i ve vsi bez práce
  dne, má-li výpravu – `VillageVillagers.update`; dobytek
  výpravy a voli vozů kroužky nemají – návrh Clauda). Kamera se za karavanou nedrží (výběr klikem
  ve scéně ji nedrží ani jinde). E2E háček `travellerSpots` (lidé karavan a klíč – kupci a cesty
  z `/api/travellers`, výpravy vsi `own:<id>` z `VillageVillagers.caravanSpots` přes
  `expeditionOfFigure`). Testy `scene/__tests__/travellers.test.ts` (klik na karavanu),
  `lib/__tests__/caravan-panel.test.ts` (`ownCaravanFigures`), `scene/__tests__/caravan.test.ts`
  (karavana lidí vsi – jedna postava tam i zpátky, svatba ani pohřeb nebere nosiče,
  `caravanFigureKey`), `scene/__tests__/villager-events.test.ts` (nosič za krajem mapy), e2e
  Domů (`e2e/caravan-panel.spec.ts`).
- **Kreslení** – `SceneWarView.setTravellers`: vozy se spřežením a vozkou vlastní
  `CartRenderer` (cart-renderer.ts, modely vozů a volů vsi), pomocníky (a lidi a dobytek cest
  mezi vsemi) `ArmyRenderer.setTravellers` (postavy a krávy vojska; 8 vertex bufferů beze změny).
  Pohyb v `animate()` v taktu animací, `needsRender` jen když je některý vůz na mapě (a jednou po
  odjezdu posledního); při omezeném pohybu stojí.
- **Testy:** `scene/__tests__/travellers.test.ts` (karavany – vzhled jako dřív).

## Cesty mezi vsemi ve scéně

travel.md – Pravidla 4 (Martin 5. 12. 2026: „2, stejné tempo a vidět je ve scéně“); plán
2026-12-05-travel-tempo – Úloha 10. Nohy registru cest, které mapou vsi právě jdou
(`TravellerOnCell` s `kind` `market`, `shipment`, `people`, `migration` – Karavany kupců ve scéně
výš), kreslí scéna týmž kódem jako karavany kupců (`scene/travellers.ts`, `sceneTravellers`).

- **Kudy** (`travelMapPath` v `domain/war/patrol-path.ts`, det-math): přes mapu (obě sousední
  mapy) jako karavana po ose stezky od strany ke straně; noha, která na mapě začíná nebo končí
  (`prev` / `next` null – ves na této mapě), jde od **branky dvorce** (`ExpeditionYard.gate`
  z plánu postav; dokud není, střed mapy) po ose stezky, která začíná na straně k sousední mapě
  (úsek stezky kostry od kraje k místu vsi, prémiová osa), do jejího vrcholu nejblíž branky
  a odtud rovně k brance – a opačně. Bez krajiny, bez stezky k té straně nebo s krokem šikmo
  úsečka `straightMapPath` (od branky ke středu strany, resp. k rohu).
- **Brodem** (design travel.md – Pravidla 4 Scéna, Brodem; návrh Clauda 7. 12. 2026):
  úsečka mimo stezku (`straightMapPath` i kus od vrcholu stezky k brance) jde přes
  `fordedSegment` (`domain/war/travel-fords.ts`, det-math): vede-li vodou mimo brod
  (`lineClear` po buňkách `BASE_WATER` terénu pochodu `marchTerrain` – 2,5 m, voda do půl
  úhlopříčky, brod = mělčina od `WAR.march.fordShallow`), nahradí ji nejkratší trasa po mřížce,
  kde je neprůchodná jen voda mimo brod (`gridSearch`, vyhlazení `smoothCells` jako pochod;
  mřížka jednou na krajinu, `WeakMap`; hledání přes mapu 10–190 ms, proto paměť úseků na krajinu
  podle konců). Konec ve vodě (okraj mapy v řece) – hledání z nejbližší
  suché buňky do 40 buněk (`dryCellNear`); cíl nedosažitelný (jiná oblast `marchArea`) – úsečka.
  Osy stezky se nemění (brodem vedou samy – landscape.md – Brod stezky). Bez vody stejné body
  jako dřív. Meandr (seed 42, výřez s řekou a stezkou přes brod): přes mapu od jihu k severu dřív
  113 m korytem řeky (2,1 m), teď 51 m mělčinou a o 100 m delší; od branky k jihu dřív 180 m
  korytem, teď 42 m mělčinou a o 680 m delší.
- **Kdy** – čelo na podílu (teď − `enterMs`) ÷ (`exitMs` − `enterMs`) délky osy (`travellerHead`),
  okna z registru cest (výpočet cesty v jádru – tempo výprav). Kdo je za krajem mapy nebo v brance
  (před čelem ještě nevyšel, za koncem už vešel), se nekreslí; čeká-li noha u brodu (`waiting`),
  stojí celý zástup na kraji mapy.
- **Kdo** – zástup z posádky nohy (`TravelParty`, `TravellerColumn`): vozy v čele po
  `CARAVAN_GAP_M.cart` (`party.carts` – **dvoukoláky**, druh vozu noha nenese – návrh Clauda),
  vozka na každém voze (z lidí), vedle vozu pomocník (nejvýš `CARTS.tradeCrew − 1` na vůz), za
  vozy dobytek po dvou (`party.cattle`, krávy vojska `ArmyAnimal` – `caravan-cattle.ts` se nemění),
  za ním zbytek lidí pěšky po `CARAVAN_GAP_M.person` (postavy jako pomocníci karavan). Noha bez
  lidí, vozů i dobytka se nekreslí.
- **Co kreslí vlastní scéna** (`OwnTravels` – ves scény a id jejích `SceneExpedition`): noha vsi
  scény (`homeVillageId`) s `expeditionId` výpravy, kterou kreslí karavana vsi (výprava na trh –
  Vlastní výprava ve scéně níž), a každá zásilka vsi (`shipment` – je i výpravou v
  `trade.expeditions`) se vynechají. Lidé vsi na robotě, ve službě, na ochraně a stěhování
  (`migration` – noha nese sousední mapu ve směru odchodu, [world.md](world.md) – Registr cest)
  odcházejí od branky ke kraji a vracejí se k ní.
- **Kdy se přepočte** (`LandscapeScene.applyTravellers`) – nový seznam ze serveru, nová krajina,
  jiná branka dvorce (`onCrew`) nebo jiné výpravy vsi (`setVillage`).
- **Nedodělky:** vedené koně (`party.horses`) se nekreslí – neumí to ani karavana vlastní výpravy;
  cizí čluny na řece registr nemá ([world.md](world.md) – Registr cest); bez popisků; klik vybere
  celou karavanu (Karavany kupců ve scéně – Klik na karavanu).
- **Testy:** `domain/war/__tests__/patrol-path.test.ts` (`travelMapPath`, bez stezky ke straně
  přes potok brodem), `scene/__tests__/travel-ford-water.test.ts` (Meandr – na ose cest ke
  stranám bez stezky voda jen na mělčině, ne hlubší než brod),
  `scene/__tests__/travellers.test.ts` (cizí výprava k nám, od nás ke kraji, naše výprava a
  zásilka se nekreslí dvakrát, brod, bez posádky).

## Vlastní výprava ve scéně – okna z výpočtu

travel.md – Pravidla 4 (Martin 5. 12. 2026: „2, stejné tempo a vidět je ve scéně“); plán
2026-12-05-travel-tempo – Úloha 9. Karavana výpravy vsi (výprava na trh, zásilka, zbytky starých
cest – [village-trade.md](village-trade.md) – karavana) jde po domovské mapě v čase, který sedí
s dny cesty v jádru – místo dřívější chůze 1,2 m/s (s vozy a dobytkem 0,85 m/s) a dne za krajem
mapy.

- **Okna** (`lib/caravan-view.ts`, `homeWindows`): `SceneExpedition.out` a `back` jsou
  `ExpeditionWindow { fromMilli, toMilli }` v tisícinách herního dne – ven od začátku dne odchodu
  (`startedDay`) po čas na domovské mapě, domů týž čas před začátkem dne návratu (výprava na trh
  `market.returnDay`, ostatní `startedDay + days`, jízdy vozu po `days ÷ trips`). Čas na mapě je
  `TradeExpedition.homeMilli` uložený při odjezdu (stezka vylepšená během cesty okno nehne);
  výprava uložená dřív a zbytky starých cest (nákup u souseda, kování – jádro je už nevysílá)
  polovina dnešního přejezdu mapy vsi `villageCrossingMilliDays(villageTravelFacts(state))`
  (`homeMilliOf`), nejvýš polovina cesty. Výprava člunem má okna také, karavana je ale prázdná
  (čluny kreslí `sceneBoats`). Pole `progress`, `rate`, `day`, `startDay` a `onMap` zmizela.
- **Rozvrh** (`scene/caravan.ts`): `expeditionTimeline(e, msOf, trailM, columns)` – čelo vyjde ze
  začátku stezky na začátku okna ven, poslední člen je za krajem mapy na jeho konci; zpátky se čelo
  objeví na kraji na začátku okna domů a poslední člen dojde na konci. Rychlost každé cesty
  (`CaravanTimeline.speed.out` / `back`) = (stezka + zástup) ÷ délka okna – tempo pochodu výprav
  (po vyšlapané stezce ≈ 5 m/s), bez ohledu na vozy a dobytek. `msOf` = `milliDayClock(window,
day)` – herní čas na skutečný z okna dne odchodu (`expeditionStartDay`; herní den má stálou
  délku); volající (`caravanFigures`, `caravanCartPlan`, `caravanAnimalPose`, `caravanEndMs`) berou
  `expeditionTimelineIn(e, window, …)`. Klip chůze postav dál nejvýš `MAX_CLIP_PACE` (1,3 –
  villager-plan-events.ts), kola a nohy volů podle rychlosti čela.
- **Klíč karavany** `caravanKey` = id výpravy a `out.fromMilli` (postavy, dobytek, paměť
  `ActivityMemory`) – další jízda vozu je další karavana.
- Ukázka `/dev/landscape` – **Karavana** (`dev-caravan.ts`): okna 0–0,45 a 0,55–1 „dne“ ukázky.
- **Testy:** `lib/__tests__/caravan-view.test.ts` (okna výpravy na trh a zásilky, bez `homeMilli`,
  vylepšená stezka, člun), `scene/__tests__/caravan.test.ts` (`expeditionTimeline`, postavy, vůz,
  dobytek), `no-sprint.test.ts`.

## Závora hlídky ve scéně (patrols.md – Co hráč vidí; plán 2026-12-05-patrols – Úloha 9)

Hlídka stojí ve scéně jako hlouček výpravy; u každého blokovaného směru má závoru – dva kůly
a břevno napříč směrem k cíli `target` bodu registru (branka dvorce vsi mapy, journey.md –
Registr hlídek). Vlastní i cizí hlídka v dohledu, hlouček bez blokování ani jedoucí skupina ji
nemá.

- **Data** – pohled nese bod registru u hloučku: `PartyView.groups[].patrol` (`expeditionViewsFor`
  – `JourneyReadDeps.patrols`, `ofVillage` domovské vsi) a `ExpeditionVisitor.groups[].patrol`
  (`expeditionVisitorsOn` – `VisitorsDeps.patrols`, `onCells` mapy vsi); obojí `PatrolSpotView`
  (`target`, `inward`, `outward` – jen blokování, ne poplatky) z `patrolSpotViews`. Registr se čte
  jen, hlídá-li některá skupina (`patrolBlocks`). Web předá `patrols` v `lib/journey.ts`,
  `sceneJourneysOf` kopii do `SceneJourney.patrol`.
- **Rozmístění** (`scene/patrol-barrier.ts`, bez Babylonu): `patrolBarriers(j, spot)` – za každý
  blokovaný směr jedna `PatrolBarrier { pos, facing }`: proti cestě dovnitř na straně od cíle,
  proti cestě ven na straně k cíli (hlouček mezi nimi), krajní muž hloučku (`journeyFormation`,
  jezdec + `horseM`) + `clearM` od středu; `facing` – osa +Z k cíli, břevno podél místní X.
  `barrierInstances` – kůly po `postGapM` (pata na zemi, `scaleY` do výšky nad břevnem) a břevno
  vodorovně `beamM` nad patou vyššího kůlu; rozměry `PATROL_BARRIER` (jen vzhled, návrh Clauda).
- **Kreslení** – `ArmyRenderer.setJourneys` → `setBarriers`: nehybné instance
  (`setStaticInstances`) dvou válců `patrol-barrier-post` a `patrol-barrier-beam`, dřevo jako molo
  (`PIER_WOOD`, StandardMaterial se sněhem `applySeasonRelief`); přestaví se jen při změně
  `barriersKey`, jinak nic nekreslí. Postavy beze změny (8 vertex bufferů). Po načtení modelů
  vojska (`load`) se zapíšou i výjezdy – stojící hlouček (hlídka) dřív zůstal neviditelný až do
  dalšího stavu ze serveru.
- **Testy:** `scene/__tests__/patrol-barrier.test.ts`, `lib/__tests__/journey-scene.test.ts`
  (bod hlídky vlastní i cizí), `application/__tests__/expedition-patrol.test.ts` a
  `journey-view.test.ts` (bod z registru, bez hlídání se registr nečte).

## Dílna lukaře a lukař u terče (archery.md – Rozhodnutí 16; plán 2026-12-10-archery – Úloha 14)

- **Model** (`tools/blender/crafts.py` – `build_lukar`, `build_pristresek_lukar`, `public/models/crafts/lukar.glb`
  a `pristresek-lukar.glb`, `CRAFT_MODEL.bowyer = 'lukar'`): polozemnice s přístřeškem jako tesař
  (`build_porch_house`), pod ním dva kozlíky (`trestles`) s lukem ještě bez tětivy a štípaným polenem
  (`bow`), sušící se polena pod pravým okapem (`staves`), svazky šípů opřené o stěnu (`bundles`)
  a **terč** na trojnožce 12 m před dílnou (`target` – slaměný kotouč s okrovým kruhem, tvar podle
  `training_ground.py`; `LUKAR_TARGET` v `crafts.py`). Nadzemní dílna (vypletený dům, srub) má totéž
  v přístřešku a terč 5,6 m za ním (`LUKAR_SHED_TARGET`). Dílna nekouří (`workshopSmokes`).
- **Staveniště:** fáze `archery` (kozlíky, luk, polena) a `workshop` (svazky šípů, terč) po společných
  fázích dílny s přístřeškem (`village-construction.ts`); díly jsou v **samostatném**
  `construction-lukar.glb` (`CRAFT_SITE_FILES`) – lukař se dá přegenerovat bez celé sady řemesel.
  Pro přegenerování jen lukaře stačí atlas řemesel (`craft_atlas.py`); bez textur 0 A.D. jde rozložení
  atlasu (`atlas.json`) obnovit ze zástupných vstupů a skutečný `atlas.jpg` vzít z vloženého obrázku
  v `tesar.glb` – tesař se tak přegeneruje bajt po bajtu stejný.
- **Střelnice** (`bowyerRange` ve `workshop-layout.ts`): bod terče a dvě místa střelců 5–6 m od něj
  čelem k terči (`RANGE_TARGET` a `RANGE_SHOOTERS` polozemnice, `SHED_RANGE_TARGET` a `SHED_RANGE_SHOOTERS` nadzemní dílna; souřadnice scény – x se oproti
  Blenderu převrací, z = −y). Terč je součástí modelu, ve scéně se nekreslí zvlášť.
- **Lukař u terče:** `SceneCraftYard.training` (`craftYard` ve `village-view-crafts.ts`: dílna s
  `activity === 'training'` – archery.md, bod 11). `craftsmen` (`villager-plan-crafts.ts`) pak postaví
  lukaře a jeho syny na místa střelnice a střídá jim `bow-draw` (míření 2,2 s) a `bow-release` do
  `BOWYER_SHOT.periodS` 3,2 s, posun podle střelce. Jindy pracují pod přístřeškem (`PORCH_SPOTS.lukar`,
  `SHED_SPOTS.lukar`). **Šíp k terči se nekreslí** (jako u výcviku vojvody) – let šípu `battle-fx` je jen
  v boji; ležící a zabodnuté šípy jsou samostatná pozdější úloha (archery.md – Pravidla 5.6).
- **Boj:** `SceneFighter.quiver` (jen vlastní strana – `WarSceneFighter.quiver`): střelec s prázdným
  toulcem nemíří (`fighterClip` nedá `bow-draw`, ani když luk má); cizí toulec scéna nezná, míří. Střelec
  pod mezí míří (`bow-draw`), ale `strikesOf` šíp nevypustí – rána je dána až taktem jádra
  (`cooldown`); poslední šíp z toulce ještě letí (toulec je po výstřelu 0).
- **Ikony:** `icons.py lukar-model,lukar-model-vypleteny,lukar-model-srub` (základ bez odznaku, terč mimo
  záběr), pak `gold_badges.py` dodá odznak luku → `build/lukar*.png`.
- **Testy:** `workshop-layout.test.ts` (model, místa, střelnice), `craft-construction.test.ts`,
  `village-construction.test.ts` (přístřešek), `villager-plan.test.ts` (lukař u terče), `army.test.ts`
  a `battle-fx.test.ts` (toulec, pod mezí).
