# Ves – stavby, rozpad, hřbitov, sad, umístění

Mapa kódu – podrobnosti k mechanikám (přesunuto z CLAUDE.md 21. 10. 2026). Pravidla a rozhodnutí: population.md, cemetery.md, orchard.md, abandonment.md, fields.md v `docs/design/`.

- **Rozpad obydlí a zbytek jámy** (population.md – Co hráč vidí, Chátrání a přestavba – Po
  zániku; Martin 18. 10. 2026): jádro – `ruins.ts`: obydlí, které zchátrá na nulu
  (`decayEmptyDwellings`), nebo jehož přestavba ho přestěhuje na nový pozemek, zapíše
  `recordRuins` do `VillageState.ruins` (`DwellingRuin` – id, typ, poloha, pozemek, řemeslo, den
  zániku); `updateRuins` (krok dne v `simulateDay`) zbytky po `RUIN_YEARS` (10) odebere a zbytky
  pod stavbou (i rozestavěnou, s krajinou i pod čtverci a pozemky) taky; po akci hráče totéž
  `withoutBuiltOverRuins` v `updateVillage`. Jen vzhled – simulace ani kontrola umístění
  zříceniny neznají, na jejich místo jde stavět. Web: `SceneVillage.dwellings[].condition`
  (jen < 1) a `SceneVillage.ruins` (`overgrowth` 0–1 – `ruinOvergrowth`). Scéna:
  `dwelling-decay.ts` (čisté funkce, testy) – stupeň podle stavu `decayStage` (≥ 70 % celý, ≥ 45
  sešlý, ≥ 20 propadá se, pod 20 zřícený); rozpadá se jen prázdné obydlí (`dwellingDecayStage` –
  obydlené je vždy celé, i znovu osídlený zchátralý dům); **prázdný dvorec se nerozpadá** (`repairedDwellings` – opravují ho muži vsi, `decayEmptyDwellings` ho vynechá), `DECAY_LOOKS` (kryt jámy střechou, hlína
  u vchodu, plot a záhony pozemku, kopřivy),
  `ruinLook` (hloubka prohlubně, trámy `ruin` / `ruin-late`, kopřivy – po krocích 5 %),
  `ruinHollowData` / `ruinHollowY` (zarostlá prohlubeň – síť přes obdélník jámy s úzkým lemem za
  řezem terénu `ruinPitShape` bez šíje – jinak na okraji prosvítá obloha –, uvnitř nízký zarostlý
  val po okraji, který se s časem srovná; přední strana nahoru jako terén – hlídá test),
  `decayNettles`. Díly v `models/dwellings/decay.glb` z
  `tools/blender/dwellings.py` (pátý argument `decay` – ostatní GLB se nepřepíšou; uzly
  `<typ>-<1|2|3>` konstrukce, `-thatch` vybledlé došky – materiál `decay-faded`, `-moss` zarostlé
  došky – `decay-moss`, `<typ>-ruin`, `-ruin-late` trámy na dně (počátek = dno), `nettle` –
  `decay-nettle`, v zimě
  suché jako trsy trávy); barvy jsou glTF baseColorFactor, atlas obydlí v GLB jednou. Kreslí
  `VillageRenderer` (`updateDecay`, `updateRuins`, jámy obydlí i zbytků v `updatePitCuts`):
  rozpadlé obydlí díly místo hotového modelu (do načtení decay.glb hotový model), mění se jen
  při změně stupně (`dwellingKey`). Pozemek: `plotStage(…, decay)` – `decayFence` v
  `woven-fence.ts` (větve vypadávají, kůly nakřivo `lean`, pahýly `sink`, pevně podle seedu)
  a plevel na záhonech (`PlotWeed`, trs trávy v `HomesteadRenderer`). **Řemeslné dílny se zatím
  nerozpadají** (`dwellingDecay` jim dává stupeň 0). Náhled: /dev/buildings – tlačítka **Rozpad**
  (opuštěná zemnice a polozemnice na pozemku, posuvník ▶ Rozpad: stav 100 → 0 %, pak zbytek
  jámy 10 let) a **Stupně rozpadu** (řada stupňů 0–3 a zbytek jámy) – `showcaseDecay`.

- **Opuštěné stavby chátrají** ([abandonment.md](../design/abandonment.md), Martin 18. 10. 2026:
  „Jo ty stavby, kam nikdo nechodí, budou postupně chátrat a rozpadnou se“; čísla podle rešerše
  `research/2026-10-18-abandonment.md`): `abandonment.ts`. **Opuštěná** = stavba, ke které podle
  provozu z uložených tras (1. 11.) za rok nevedla žádná cesta – trasy s `StoredRoute.visit` se
  po intervalech jako vyšlapanost sčítají do `VillageRoads.visits` (cesto-dny, `accrueVisits` ve
  `settleVillageRoads`; starší ves ho dostane od dne načtení – `withVisitsSeed` – a rozhodne až
  po roce dat, `yearVisits` vrátí do té doby null; hřbitov s úmrtím za rok se navštívil) (klíč `visitKey` – `idol:<id>`,
  `shrine:<id>`, `cemetery:<id>`, `pen:<id>`; jen domácnosti, ke kterým se trasa našla; k modle,
  svatyni a hřbitovu chodí každá domácnost jen k nejbližšímu). `roadsDay` ho vrátí v den roční
  kontroly (jinak a bez krajiny null – kalibrace nic neopouští) a `simulateDay` zavolá
  `abandonmentCheck` (začne / přestane chátrat; dokončená za poslední rok – `graceDays` – ne;
  ohrada se zvířaty svého druhu – `stockedPenIds` z `penOccupancy`: stádo druhu do ohrad podle
  id a míst, u spřežení spřežení a výcvik – nikdy) a každý den `abandonmentDay` (pád, zbytky). Do ohrady bez zvířat se nechodí
  krmit (`PathVillage.pens[].stocked: false` – `pathVillageOf`, `ScenePen.stocked`, i v klíčích
  sítě). Stav `StructureWear` (`condition` ke dni `abandonedDay`; bez dne zastavené chátrání –
  sám se nezvedá, jen prací opravy) na `SacredBuilding.wear`, `Cemetery.fenceWear`, `Pen.wear`;
  stav dne `structureCondition`, den pádu `structureFallDay`. Spadne za `ABANDONMENT.fallYears` (modla
  20, svatyně 30, plot hřbitova 10, ohrada 10 let) → kronika `structure-fell` (`structure`,
  `id`; upozornění „Modla padla“ / „Svatyně se rozpadla“ / „Plot hřbitova se rozpadl“ / „Ohrada se
  rozpadla“): modla a svatyně zmizí ze `sacredBuildings` (štěstí jen ze stojících, svatyni jde
  postavit znovu) a zůstane `VillageState.sacredRuins` (`sacredRuinOvergrowth`, modla 10,
  příkop 20 let – `remnantYears`, pod stavbou zmizí), u hřbitova jen plot (`fenceWear`
  `{ condition: 0 }`, pohřbívá se dál, ve scéně plot zmizí úplně), ohrada zmizí; ohrada, do
  které se vrátila zvířata, chátrat přestane hned (nejméně 1 %). Web: `VillageSacred.buildings`,
  `VillagePen` a `VillageCemetery` nesou `condition` / `fenceCondition` a `abandoned` (panel –
  `Wear`: ikona `resources/condition` s %, ikona `resources/abandoned`), scéna
  `SceneSacred.buildings[].condition` / `abandoned`, `SceneSacred.ruins`, `ScenePen.condition`,
  `SceneVillage.cemeteries[].fence` (jen pod 1, po setinách).
  **Oprava** (abandonment.md – Oprava; Martin 19. 10. 2026: plot hřbitova vesničané opraví sami,
  jakmile se ke hřbitovu zase chodí, postupně z práce vsi, spadlý postaví znovu – a „ano“ i pro
  modlu, svatyni a ohradu): `repair.ts` (nezávisí na `abandonment.ts`). Roční kontrola
  (`keepRepaired` v `abandonmentCheck`) navštěvované stojící stavbě pod plným stavem založí stavbu
  `kind: 'repair'` (`Construction.repair` – `StructureRepair`: druh, id a stav při zahájení
  `from`; `startRepair`, ohrada i v `abandonmentDay` po návratu zvířat), opuštěné ji zruší
  (`cancelRepair` – spravené zůstane ve stavu). Spadlá modla, svatyně a ohrada se neopravují
  (zmizely), spadlý plot hřbitova ano (od 0). Cena `fullRepairManDays` = `STRUCTURE_REPAIR.share`
  (plot 0,3 z 10 čd na hotový čtverec, modla a svatyně 0,25 z `sacredBuildLabor`, ohrada 0,5
  z `penBuildLabor`) × (1 − stav), bez dřeva, ze společné práce kdykoli v roce (`build` –
  `repairNeed`; `workRepair` zvedá `wear.condition` na `repairedCondition`); hotová
  (`isRepairFinished`, `finishRepair`) záznam chátrání smaže, kronika `structure-repaired`
  (řádky „Modla opravena“, „Svatyně opravena“, „Plot hřbitova opraven“, „Ohrada opravena“,
  obecné `construction-finished` ne). Rozdělení práce: plot `cemetery` (po obvodu jako
  ohrazení), ohrada `pen`, modla a svatyně `repair` u cíle `{ kind: 'sacred', id }` – v síti
  pěšin i to provoz ke stavbě (`work('sacred:<id>')` s `visit`). Web: `ConstructionSummary.repair`,
  `VillageCemetery.repair`, `VillagePen.repair`, `VillageSacred.buildings[].repair` (průběh 0–1 –
  panel `RepairBar` „Oprava“ / „Oprava plotu“), scéna jen podle rostoucího stavu (stupně
  rozpadu a `decayFence` jdou opačně).

- **Plot podle délky** (`fence-cost.ts`: `newFenceSides`, `outerFenceSides`, `fencedSquareEquivalents`;
  oxen.md i cemetery.md – Plot podle délky; Martin 22. 10. 2026, issue #3): cena hřbitova
  (`cemeteryFoundingCost(squares, fenceSides)`, `CEMETERY.fenceShare` 0,3) i ohrady
  (`penLaborManDays(…, squares, fenceSides)`, `penTrees`, `PEN_FENCE.share` 0,5, `PEN_FENCE.trees` 4)
  platí plot jen za nové vnější strany, rozšíření tak ušetří; `fullRepairManDays` počítá s vnějším
  obrysem. Plot stojí `PEN_FENCE_INSET_M` / `CEMETERY_FENCE_INSET_M` = 1,5 m uvnitř čtverce
  (`rules-buildings.ts`, `rules-people.ts`; `GRAVE_PLACES.marginM` 2 m) – vchod `cemeteryEntrance`,
  `penEntrance`, `penSquaresEntrance` v `paths/entrances.ts`. Vrstva překážek a zlaté otisky krajiny
  se nemění.
- **Návštěva hřbitova z pohřbů** (`buriedWithinYear` v `paths/roads.ts`): 0,01 dostane jen hřbitov
  s mohylou s dnem pohřbu v posledních 365 dnech, ne všechny (starý hřbitov chátrá dál).
- **Hřbitov** (`cemetery.ts`, cemetery.md): čtverce s 56 místy na hroby, zemřelý se pohřbí do
  hotového hřbitova s místem nejblíž k obydlím (`bury(state, day, person)` v `populationDay` – za
  života, před `removePeople`), kronika `cemetery-full` (žádné volné místo). **Mohyly podle
  významu** (cemetery.md; Martin 19. 10. 2026: „Významnější lidé budou mít větší mohyly a na
  prominentnějších místech… Největší mohyly bude mít vojvodova rodina.“, velikosti schválil):
  `burials.ts` – `graveRank` (domácnost dvorce odstupňovaná – Martin 19. 10. 2026: „I ve
  vojvodově rodině jsou významnější a méně významní členové.“: vojvoda – hlava domácnosti dvorce
  i ovdovělý – a jeho žena `voivode`, ostatní dospělí z dvorce `manor-adult`, děti z dvorce
  `manor-child`; jinak dítě do 14 let `child`, hlava domácnosti od 35 let s dítětem `head` –
  nejstarší muž a jeho žena, bez muže nejstarší žena –, jinak `adult`; `manor` = celá vojvodova
  rodina podle prvního pravidla, jen staré mohyly), velikosti po druzích `GRAVE_RANK_MOUNDS`
  (vojvoda 2 × 2, dospělí z dvorce a hlava 2, dítě z dvorce a dospělý 1, dítě 1 malá – i menší
  náhrady), `placeMound` (místo v mřížce 7 × 8 čtverce – `GRAVE_PLACES`; mohyla zabere
  `MOUND_SIZES` míst: `great` 2 × 2, `large` 2 za sebou, `normal` a `small` 1; prominence =
  hloubka od branky `cemeteryEntrance` + 2 × od osy – `GRAVE_RANKS`; vojvodova rodina
  nejprominentněji, hlavy rodin hned za ní – začátek osy do `manorFrontM` od branky jim nechávají,
  dospělí a děti z dvorce u branky mimo pruh osy, ostatní děti vzadu; velká se zmenší, když se
  nevejde)
  → `Cemetery.mounds` (`GraveMound`: čtverec, sloupec, řada, velikost, druh, den). `graves` =
  pohřbení celkem; staré hroby (`oldGraves` = `graves` − mohyly) leží po jednom místě na prvních
  místech po řadách jako dřív – hřbitov uložený dřív se načte a vypadá stejně. Kapacita
  v místech: `cemeteryCapacity`, `usedPlaces`, `freePlaces` (i `acceptsBurials`, hygiena,
  `CemeterySummary.usedPlaces` / `freePlaces`, `yearsLeft` s průměrnou velikostí mohyl).
  **Kostrové pohřby křesťanů** (christianity.md – Pohřby, K7): `bury` dá zemřelému s
  `faith: 'christian'` (`isChristian`) do `placeMound` obřad `rite: 'inhumation'` – hrob je
  záznam v `mounds` (místo podle významu, jako dřív) s `rite` a velikostí `small` (jedno místo),
  kreslí se bez mohyly (scéna K9); chybí `rite` = žárový pohřeb pod mohylou. Plnost se počítá
  jako u jednoho hrobu (`usedPlaces`). Pohan a staré hroby beze změny.
  Čtverce navazující stranou na hřbitov ho **rozšíří** (`foundCemetery`: stejné id, čtverce na
  konec s `constructionId`, dokud se ohrazují, a nepočítají se); na dva hřbitovy navázat nejde.
  Hráči se říká vždy **Hřbitov** (texty), v kódu zůstává `cemetery`.
- **Hřbitov a posvátná místa po křtu** (`desecration.ts`, christianity.md – Co křest rodu umožní):
  `cemeteryMayGo(state, cemetery, day)` – pokřtěný rod (`rodBaptized`), hotový hřbitov bez
  rozšíření ve stavbě, plný (`freePlaces` 0) nebo poslední pohřeb (`lastBurialDay` – nejpozdější
  mohyla, bez mohyl den dokončení) před ≥ `FAITH.cemeteryUnusedYears` lety. Takový hřbitov jde
  zbourat (Bourání níž) a v `playerPlacementVillage` chybí – stavba nebo pole hráče přes něj projde
  a `applyBuildIntent` (hráč) ho zaorá: hřbitov, bez kterého by záměr neprošel (druhý běh s ním),
  zmizí i s hroby. Jinak „Hřbitov ještě slouží.“ (`CEMETERY_IN_USE`) a dnešní důvody překryvu.
  Posvátná místa: `sacredSitesFor(village, layer)` / `protectedTreesFor` – ves s `sacredFree`
  (jen `playerPlacementVillage` pokřtěného rodu; prohlížeč `SceneVillage.sacredFree`) dostane
  prázdná místa, takže háj, dub ani koruna dubu stavbám a polím nebrání a jejich stromy se odstraní
  jako ostatní. Volají je jen `placement-*.ts`; `wood.ts`, `crafts.ts`, `charcoal.ts`, `trail.ts`,
  `road-swath.ts`, `wagon-road.ts`, milíř (`checkKilnSite`), převody a správce (`placementVillageOf`,
  `applyBuildIntent(…, 'steward')`) zůstávají na `sacredSitesOf`. Zápis `recordDesecration`
  (`faith.desecrated` +1, kronika `sacred-felled` s `site` / `cemetery-ploughed`):
  `recordFelledSacredSince` po akci hráče (stavby odstraní překážky hned), `recordFelledSacredOn`
  po každém dni simulace (díly polí, sady a hřbitovy je odstraní až při zakládání) – dub jednou za
  strom, háj jednou (dřív odstraněný strom háje = už zapsaný), `finishDemolition` hřbitova a zaorání
  v `applyBuildIntent`.
  **Hygiena** (`villageHygiene`, 0 bez hřbitova s místem, jinak podle vzdálenosti od hotových
  obydlí a vody – vzdálenost od vody se ukládá u čtverce při založení, simulace krajinu nemá)
  násobí úmrtnost, hájení chrání. Je jen vnitřní – **nikdy ji neukazovat hráči** (Martin), panel
  ukáže jen místa na hroby (obsazená / všechna, v bublině pohřbení) a na kolik let
  (`CemeterySummary.yearsLeft` z úmrtí v kronice).
  **Pohřeb ve scéně** (cemetery.md – Pohřeb ve scéně; Martin 20. 10. 2026: „Když je pohřeb, chtěl
  bych vidět průvod lidí na hřbitov a pak na hřbitově hranici.“ – jen zobrazení): mohyla nese
  domácnost zemřelého `GraveMound.from` (zapíše `bury`); `lib/funeral-view.ts` →
  `SceneVillage.funerals` (posledních 7 dnů, lidé za márami `funeralMourners`); scéna
  `funeral-plan.ts` (čisté funkce času z okna dne pohřbu – průvod skutečnou chůzí po pěšinách
  k brance, hranice hoří do konce dne, herní den doutná, mohyla až po vychladnutí –
  `withoutHiddenMounds`), plány `planFunerals` ve `villager-plan-events.ts` → `onFunerals` →
  `funeral-renderer.ts` (máry, hranice a zbytky z `tools/blender/funeral.py`, oheň `pyre-fire.ts`,
  dým `PYRE_PLUME`). Ukázka **Pohřeb** na `/dev/landscape`.

- **Sad** (`orchard.ts`, orchard.md): staví se po čtvercích jako pole (`orchardPartsFromCells`,
  sad a hřbitov se nepřekrývají, na pole sad smí – Pole jako krajina, obydlí do sadu smí –
  Obydlí na poli a v sadu). Výsadba je
  stavba ze společné práce jen v oknech
  jara a podzimu (`orchardPlantingNeed` mimo okna 0), čtverec dostane `plantedDay`. Rok sadu
  začíná 1. 3. (`orchardYear`), úroda `orchardYieldShare`. Sezónní práce celé vsi
  (`VillageState.orchardWork` – sklizeň září–říjen, péče v zimě; `orchardSeasonDay` na začátku
  dne) jde do `allocateDay` mezi polní úlohy podle konce okna. Sklizeň 1. 9. nasbírá nejvýš
  jablka, která ves od dneška do zkažení sní, bez zásoby jablek (`startWork` s `harvestCapKg`;
  úroda i práce poměrně – orchard.md, Práce; D115), a každý další den sklizně znovu – `capHarvest`
  zkrátí zbytek úrody i práce stejným dílem (nasbírané i úroda na člověkoden zůstanou): `simulate.ts`
  předá `orchardSeasonDay` funkci `fruitEatenUntilRotKg` (`fruit-target.ts` – Σ `DIET.fruitShare`
  × `villageFoodNeed` dne přes dny do zkažení bez nádob `daysUntilAppleRot(from)` – i u vsi s nádobami, rezerva na úmrtí a ubývání nádob, D115 kolo 3 – ÷ `APPLE_FOOD_VALUE`, s dnešními
  lidmi; přebytek bílkovin nepočítá – D115 kola 1 a 2); cíl ovoce pro správce `fruitTargetKg` je
  totéž od 1. 9. roku dne. Bez funkce (testy) se sklízí vše. Zkrácená sklizeň si pamatuje díl
  úrody `OrchardWork.share` (nasbírané ÷ plná úroda) – zábor čtverce (`shrinkOrchardWork` v land-taken.ts) ubere úrodu i práci jen
  tímto dílem. Jablka `applesKg` se jí před
  obilím (`eatMeal` ve `food.ts`, bez jablek přesně `eatDay`) a ráno 1. 3. shnijí; osev se jimi
  neřídí. Hlad (`hungry`) se řídí výhledem `outlook` – hlásí se hned, když obilí po zkažení
  jablek nevystačí. Překážky čtverce zmizí s první prací na něm a dospělé stromy (nevyhrazené
  stavbou) dají klády jako u pole; nevyklizené čtverce sadu jsou v `claimedObstacles`. Kroky
  simulace sadů (`plantOrchard`, `workOrchards`, `orchardSeasonDay`) se z `@bohemia/game`
  neexportují. **Obnova sadu** (orchard.md – Obnova sadu, Martin 18. 10. 2026 – vesničané
  obnovují sami jako přestavbu obydlí): `renewOrchards` (v `orchardSeasonDay`, každý den v oknech
  výsadby) zařadí čtverce od 50. roku sadu (`squareDueForRenewal`) – nejstarší první, nejvýš
  `renewalQuota` (desetina, nahoru, aspoň 1 – `ORCHARD.renewalShareYear`), jednou za rok sadu
  (`Orchard.renewedSeason`) a jen bez rozestavěné výsadby či obnovy sadu – do stavby sadu
  s `Construction.renewal` (čtverce nesou `OrchardSquare.renewal` = id stavby, kronika
  `orchard-renewal-started`). Práce jako výsadba (`plantingPerHa`, okna výsadby, společná práce);
  staré stromy čtverce se skácí s první prací (`plantedDay` null, nová cena výsadby bez překážek),
  během běžící sklizně jablek ne; po výsadbě nový `plantedDay` a značka zmizí. Dokončená obnova
  `construction-finished` nepíše. Čtverec, na který obnova do 60. roku nedojde, zaroste 1. 3. jako
  dřív (`retireOrchards`, `orchard-gone`). Scéna: velikost stromů a jablka po čtvercích,
  obnovovaný čtverec nese `renewal` a vytyčuje se jen on (`stakedSquares` v `orchard-layout.ts`).

- **Sklon pod stavbou s přesností prohlížeče** (návrh Clauda 11. 12. 2026): `checkFootprintTerrain`
  i `checkStructureTerrain` čtou výšky z `browserPrecision(landscape)` (`landscape/quantize.ts` –
  `transferPrecision` s mezipamětí podle objektu krajiny, jako vozová cesta). Prohlížeč dostane
  výšky na cm, server je má v plné přesnosti – bez toho by místo do 1 cm kolem meze náhled ukázal
  jako dobré a server ho odmítl. Hláška o nerovné zemi zaokrouhlí rozdíl nahoru (`formatExcess` –
  „0,6 m, nejvýš 0,5 m“, ne „0,5 m, nejvýš 0,5 m“). Test `placement-terrain-precision.test.ts`.

- **Stavba v lese** (population.md – Stavba v lese; Martin 19. 10. 2026: „Oprav – obydlí může jít
  postavit i v lese – les se prostě vyklučí.“ a „pokud jsem pole založil v lese, tak na něm nemohu
  postavit kovárnu“; podrobnosti návrh Clauda): `placement.ts` les krajiny ani les vsi nezakazuje
  žádné stavbě (`checkFootprintTerrain(…, clearForest)`, `LandUse.woods`, pozemek
  `plotGroundProblem`, ohrada, sad a hřbitov v `buildSquares` / `cemeteryPartsFromCells`, modla
  a svatyně); výchoz, voda a prudký svah dál ano. **Cena = sazba lesa jako
  díl pole** (`forestClearingCost` – `foundingCostPerHa('forest', toolCoverage)` × plocha lesa):
  volně stojící stavba (obydlí, dílna, modla, svatyně) vyklučí vyklízenou plochu a v lese i pruh
  `FOREST_CROWN_MARGIN_M` (4 m) pod korunami (`freeForestClearing` – mnohoúhelníky
  `dwellingClearing(…, margin)`, `freeDwellingClearings(…, margin)`,
  v pruhu jen les – `ClearingOptions.only`); plocha lesa `forestAreaUnder` (políčko lesa bez staveb
  přesně, se čtverci staveb a lesa vsi body po 0,5 m – `forestLandAt`: políčko lesa krajiny nebo
  čtverec lesa vsi mimo půdu polí, sadů, hřbitovů, ohrad a hájů); druhy v sazbě
  (`SURFACE_INCLUDED_OBSTACLES.forest`) se po kusech neplatí – `RatedLand` v `polygonObstacles` /
  `polygonsObstacles` (`ClearingOptions.rated`), kameny a balvany ano. Čtverce (pozemek, ohrada,
  sad, hřbitov) v lese jako díl pole: `squareInForest`, `squareObstacleCost` za plochu čtverce bez
  půdy pole a sadu (`squareFreeArea`). Na poli v lese (i natočeném) stavba za les neplatí – půda
  patří poli (`owned`). Obyvatelé les nevyklučí (`clearForest: false` – `relocationPlot`
  přes `takeLand: false`, `existingPlotSquare`, `freeVillageSite`). Dospělé stromy dají klády
  jako dřív (`clearedTrees`), les vsi bez stromů zmizí. Scéna: paseka podle tvaru
  (`cleared-forest.ts` – `areas`), podrost a zarůstání pod stavbou neroste (`wildPlants`
  s `buildingClearings`), `/dev/landscape` odstraní překážky postavené stavby jako hra.

- **Varianty rozměrů** (population.md – Varianty rozměrů; Martin, GitHub #1: plocha, poměr stěn
  a výška „jiný max o 10%“, i dílny): `dwelling-shape.ts` (deterministická vrstva) – varianta je
  čistá funkce polohy na cm (`dwellingShapeAt`, `dwellingShape(d)` – dvorec a `plainShape` bez
  varianty, dům v rohu pozemku nejvýš `DWELLING_SHAPE.plotCornerMaxWidth` širší), zobrazení
  souřadnic modelu `shapeFrame` / `shapeX` / `shapeY` / `shapeZ` / `shapeRect`: pás dveří
  `doorHalfM` zůstává, šíje od `frontM` (= `PIT_SHAPES.halfZ`) se jen posune, pod terénem beze
  změny; bez varianty přesně identita. Půdorys (`dwellingFootprint(type, position, shape)`,
  `workshopFootprints`, `shapedFootprint`), vyklízená plocha (`dwellingClearing(…, shape)`),
  kontroly umístění a obdélníky domů pro pěšiny jdou podle něj. Starší vsi `withDwellingShapes`
  (příznak `shapesChecked`; srážka s jinou stavbou → `plainShape` na obydlí, stavbě i zbytku
  jámy; nově zabrané překážky zmizí – `dwellingShapeFits`). Scéna: model domu, díly staveniště
  a rozpadu mají kosti 12 oblastí (`shape-bones.ts`) a VAT se snímkem na variantu
  (`shaped-model.ts` – `makeShapeable` při načtení, `ModelInstance.shape`, `setShapeFrames`
  v `setInstances`; duch u kurzoru `shapeGhost` do vrcholů); jáma `pitShapeOf` / `shapedPit`,
  `sceneFrame(d)` a `shapedToWorld` pro hlínu, trsy, dým (`smokeVent`), rekvizity, místa
  řemeslníků, `footprintRect` / `clearanceRect` pro výběr, minimapu, slepice a postavy (`houseBox`
  / `siteBox(type, frame)` – vchod `trafficDoor` i průvody pohřbu a svatby z jejich `maxZ`). Ukázka
  `/dev/buildings` **Varianty** (`showcaseVariants`).

- **Obydlí na poli a v sadu** (population.md – Obydlí na poli a v sadu; Martin 18. 10. 2026:
  „Pole a sad se prostě zmenší o plochu domu“): `checkDwellingPlacement`, `checkPlotPlacement`
  a `checkWorkshopPlacement` pole a sad nezakazují (`checkFootprintFree(…, DWELLING_LAND)`,
  hřbitov dál ano) a vrací `takenLand` (`TakenLand` – políčko, zabraná plocha, plocha políčka): pozemek
  celé políčko, obydlí bez pozemku průnik vyklízené plochy (`freeDwellingClearings`, `coveredArea`
  v `polygon.ts`) s každým čtvercem; u kurzoru `check.warning` „Pole se zmenší“ / „Pole zanikne“
  (u sadu „Sad …“). Překážky na čtvercích polí a sadů obydlí neplatí (patří jim). Use-case předá
  `takenLand` do `startNewDwelling` / `startWorkshop` (`site.takenLand`) a ty po plánu dřeva
  zavolají `giveWayToBuilding` (`land-taken.ts`): díl / čtverec se zmenší, pod
  `TAKEN_LAND_MIN_SHARE` (20 %) políčka zmizí (`landLeftM2`); plán osevu i orba rádlem
  (`CropWork.plough` – váhy oraných a kopaných dílů) ubere jeho podíl práce podle `taskSpans`
  (ostatním dílům zůstane hotová práce, sklizená plodina beze změny), seč sena (`hay.mowing`)
  podíl práce podle `mowingSpans` a seno podle plochy, založení
  pole a výsadba úměrně, `orchardWork` úměrně (sklizený podíl zůstane); zmizelý zakládaný díl či
  nevysazený čtverec předá překážky a klády; pole / sad bez čtverců zanikne i se stavbou; kronika
  `land-taken`. Scéna: `building-clearings.ts` – pod vyklízenou plochou obydlí `FieldRenderer`
  nekreslí obtisk ani trsy (`clearingMask` násobí krytí) a `orchardTreeSpots` vynechá jabloně.

- **Pole jako krajina** (fields.md – Pole jako krajina; Martin 18. 10. 2026: „Pole by se mělo
  chovat jako normální krajina. Takže by na něm mělo jít postavit cokoliv kromě jiného pole.“):
  pole ustoupí každé stavbě kromě pole – `giveWayToBuilding(state, day, takenLand, by)`
  (`LandTaker`; sad ustupuje jen obydlí, kronika `land-taken` s `by`). Sad a hřbitov
  (`buildSquares` / `cemeteryPartsFromCells` – příznak `field` neblokuje, čtverec na poli
  `onField`), ohrada (`checkPenPlacement`) a modla se svatyní (`checkSacredBuildingPlacement`,
  `checkFootprintFree(…, FIELD_LAND)`) vrací `takenLand` (čtverce celé, modla průnik půdorysu)
  a varování; překážky vrstvy na čtvercích polí patří poli (`cellObstacles(…, { layerOwned })`,
  `skipTiles` v `polygonObstacles` přeskakuje jen vrstvu – stromy u cest a jabloně se platí
  vždy). Akce `foundOrchard`, `foundCemetery` (`takenLand` ve vstupu), `foundPen`
  (`PenInput.takenLand`, ústup až ve `foundPen` – oxen.ts nesmí importovat land-taken, cyklus
  přes `costs.ts`), `startSacredBuilding` (`site.takenLand`). Jabloně a stromy u cest smí na pole
  (`plantingBlocker` díly polí nezná): `treeTakenLand` – TAKEN_LAND_TREE_M2 (20 m²) za strom na
  čtverci pole; jabloně při `startRoadApples`, strom u cesty při uchycení (`rootTrees`, jen
  nové cesty mají místa i na polích – místa se určují jednou). `RoadApplesOption.warning`
  (`landTakenWarning`) – v popisku „Vysadit jabloně“ oranžově. Scéna: `fieldClearings` (obydlí,
  modly, svatyně a kruh 20 m² pod stromy na poli) maskuje pole, `build-items` dá čtverce polí
  pod sadem, hřbitovem a ohradou do `warningCells`.

- **Natočené stavby** ([fields.md](../design/fields.md) – Natočené stavby; Martin 18. 10. 2026:
  „Je to 3D, takže všechny stavby by měly jít natáčet po 15 stupních“): `square-grid.ts`
  (deterministická vrstva – přesné cos/sin násobků 15° z odmocnin, `rotationTurn`,
  `rotationCosSin`, `squareCenter` / `squareCorners` / `gridCellAt` v mřížce, `normalizeGrid`,
  `rotatedSquareCorners`, `squareKey`, `sameGrid`) – pole a sad mají volitelnou mřížku
  `Field.grid` / `Orchard.grid` (`SquareGrid` – střed čtverce 0, 0 a natočení 15–75°, čtverce
  dílů v ní), pozemek `DwellingPlot.square` (i bez natočení se středem mimo střed políčka – D96
  z 18. 11. 2026: `rotatedPlot` ho uloží s natočením 0, `plotSquareTile` pak null – kontroly
  i paseka v lese – `plotClearing` – jako u natočeného), les vsi z natočeného pole
  `VillageWood.grid` (id
  stromů `woodIdCell` – buňka 7,5 m pod středem), zabraný kus `TakenLand.grid`. Bez mřížky =
  mřížka krajiny, všechno bit po bitu jako dřív. `squares.ts`: čtverce staveb ve světě
  (`villageLandSquares`, `fieldGrids`, `fieldGridOf`) a rejstřík `PolygonIndex` po políčkách (dva
  čtverce v mřížce krajiny podle rovnosti políček, jinak `polygonsOverlap`; `containing` pro
  paty překážek), `tilesUnder`. Kontroly v `placement.ts` (tvary `Shape` – `plotShapes`
  v `plot-cells.ts`): krajina pod natočeným čtvercem 5 × 5 body (`sampledGround` – voda
  kterýkoli bod, les většina, úrodnost průměr), překážky s patou v mnohoúhelníku
  (`squareObstacles`, vlastník překážek test bodu – `OwnedLand`), zabraná půda průnikem
  (`takenSquareLand`, `takenLandUnder`), navazování jen ve stejné mřížce (`fieldsTouching`
  s mřížkou, `withMergedFields` po mřížkách), les vsi jen přesným čtvercem (`woodEdge`).
  `fieldPartsFromCells` / `orchardPartsFromCells` a use-casy `placeField` / `placeOrchard` berou
  `grid`, akce `foundField` / `foundOrchard` mřížku uloží. Hospodaření, síť pěšin (`PathSquare.rotation`,
  `squareCells` v mřížce), louky na seno, stromy u cest, zbytky jam a vzdálenosti vsí znají
  mřížku. **Hřbitov** (Martin 19. 10. 2026) má mřížku `Cemetery.grid` jako pole
  (`cemeteryPartsFromCells(…, grid)`, `touchingCemeteries` jen ve stejné mřížce, vzdálenost od
  obydlí v osách čtverce – `distanceToSquare(…, rotation)`, od vody `squareWaterDistanceM`
  – nejkratší vzdálenost natočeného čtverce od políčka vody), **ohrada** je čtverec natočené
  mřížky `Pen.grid` (`checkPenPlacement(…, grid)`, střed z mřížky – volný střed jako pozemek
  zatím ne, rozhodnutí Clauda), use-casy `placeCemetery` / `placePen` a server actions berou
  `grid`. Scéna: čtverce nesou `rotation`
  (`SceneFieldPart`, čtverce sadu a hřbitova, `ScenePen`, `SceneWood`, `ScenePlot`), plot
  a hroby hřbitova v rovném prostoru jeho mřížky (`cemetery-layout.ts`), ohrada celá v osách
  čtverce (`penLayout` – `turnedLayout`, `penToFlat`, `PenLayout.rotation`), `field-cells.ts` počítá v „rovném
  prostoru“ mřížky (`gridFrame` – `toSpace` / `toWorld`, `inFrame`, `squaresContain`,
  `structureGridAt`, `squareContains`), pole se kreslí v rovném prostoru a otočí do světa
  (`field-space.ts`), jabloně v řadách os sadu, výběr, minimapa, stáda, postavy, vymýcený les
  a plochy pod polem (`fieldClearings`) natočené čtverce znají. `/dev/landscape` tlačítko
  **Natočené stavby** (pozemek 15°, pole 30°, sad 45°, hřbitov 60° s hroby, ohrada 15°; hřbitov
  jde malovat natočeně).

- **Stavby po čtvercích** (pole, hřbitov; políčka krajiny 15 × 15 m, díl = políčko – pole, sad,
  hřbitov i ohrada i v natočené mřížce, viz Natočené stavby):
  `fieldPartsFromCells` a `cemeteryPartsFromCells` v `placement.ts` (společné kontroly čtverců;
  u hřbitova navíc `check.warning` a `warningCells`, které neblokují – oranžově). Pole smí na
  louku, do křovin i do lesa – povrch dílu `fieldSquareSurface` (les z krajiny, křoviny = louka
  s keři za aspoň rozdíl sazeb); sad, vinice (`vineyardPartsFromCells` – navíc svah ke slunci a neprůchodný svah, `village-wine.md` – Umístění) a hřbitov na louku i do lesa (sazba lesa – Stavba v lese). Obrys výběru při malování
  prosvítá přes stromy. Server
  actions dostávají `cells` / `fieldCells` (`{ x, y }[]`). Malování ve scéně
  `lib/scene/field-painting.ts` (`FieldPainter`, režim `squares`, logika výběru ve
  `field-cells.ts`) – ovládání v tabulce výše. Obrys pole (`Field.outline`) zůstal jen u starých
  vsí.

- **Zrušení rozestavěné stavby** (population.md – Zrušení rozestavěné stavby; Martin 23. 10.
  2026): jádro – `cancel-construction.ts`: `cancelBlock(c)` (důvod, proč nejde; null = jde),
  `isCancellable`, `cancelConstruction(state, day, constructionId)` (vrací nový stav; RangeError,
  když stavba není nebo nejde). Zrušitelné: `dwelling` (i dílna a stěhování; ne první zemnice
  zakladatelů s `dwellingId`), `field`, `cemetery`, `orchard` (ne obnova – `renewal`), `idol`,
  `shrine`, `pen`, `threshing-floor`, `road` (rozdělaná úprava cesty i vozová cesta, ne zemská
  stezka s `trail` – hotové úseky zůstanou: `dropRoadUpgrade` dá stupeň úsekům, na které podle
  `roadUpgradeProgress` práce došla; `dropWagonRoad` zkrátí zemní práce na hotové úseky, bez nich je
  smaže; panel cesty: `VillageRoad.cancelId`); ostatní druhy (`rebuild`, `repair`, `ard`,
  `road-apples`) ne. `dropSite` odstraní vytýčení: nehotové díly pole (`state: 'founding'`),
  nevysázené čtverce sadu (prázdný sad zmizí), čtverce rozšíření hřbitova či ohrady podle
  `constructionId` (základ nehotového hřbitova či ohrady, `builtDay` null, zmizí celý i
  s navazujícími rozšířeními, `dropLinked`; hotový hřbitov či ohrada se nikdy nemaže), rozestavěné humno. Dřevo: `returnConstructionWood`
  (`relocation.ts`) vrací `fromPile + felled − floor(trees × done / cost)` klád. Stopa cesty ke
  stavbě (`Road.siteId`) zaroste poměrně k postupu stavby (`releaseSiteRoad` – village-roads.md,
  Cesta ke stavbě); dokončená stavba dá své cestě klíč (`finishSiteRoad` ve `finishConstructions`).
  Kronika:
  `construction-cancelled` (stěhování dál `relocation-cancelled`). Use-case:
  `application/cancel-construction.ts`.

## Opuštění a vrácení stavby

[demolition.md](../design/demolition.md) – Opuštění (Martin 8. 11. 2026). Stavba má volitelný
`disusedDay` (`Dwelling`, `Pen`, `SacredBuilding`; `Cemetery` jen při bourání – nepohřbívá se
na něj, `acceptsBurials`): od něj stojí, ale nepoužívá se. Čte ho
`isDisused` (`disused.ts`, bez závislostí kvůli cyklům). Akce v `structure-use.ts`:
`disuseBlock(state, ref)` (důvod odmítnutí česky), `beginDisuse` (mutuje klon), `abandonStructure`,
`restoreStructure` (vstup nemění, kronika `structure-abandoned` / `structure-restored`).
`DEMOLITION` (čísla bourání, využije Ú3) je v `rules-buildings.ts`.

- **Opuštění nic nestojí.** Obydlí zruší svou rozestavěnou přestavbu (dřevo na hromadu); modla,
  svatyně a ohrada zruší opravu a dostanou `wear = { condition, abandonedDay: den pokynu }` –
  chátrají a padnou jako opuštěná stavba (abandonment.md).
- **Filtry užívání:** `penOccupancy`, `oxPens`, `horsePens` (a tím místa a `looseOxenDay` /
  `looseHorsesDay`) opuštěnou ohradu nevidí; `sacredHappiness` nepočítá opuštěnou modlu ani svatyni
  (`hasShrine` dál počítá, stojí); `occupyEmptyDwellings`, `availableSettlers` a `newcomerHome`
  opuštěné obydlí neosídlí ani nepočítají mezi prázdná (prázdné obydlí chátrá dál podle dnešního
  pravidla a zanikne se zříceninou). Kreslení, kolize a umístění berou všechny stavby.
- **Roční kontrola** (`abandonmentCheck`): nepoužívaná stavba nemá provoz (`on = false`), nikdy se
  neopraví sama – vrátí ji jen hráč.
- **Návrh Clauda:** zvířata z opuštěné ohrady zůstanou ve vsi bez ohrady – koně v `looseHorses`,
  voli v `looseOxen` (přejdou do jiné ohrady, až bude); stádo bez ohrady jako dnes. Obydlí
  s obyvateli jde dočasně opustit jen prázdné, volná místa v jiných obydlích
  přidá Ú2.
- **Obydlí se neopouští** (demolition.md – Obydlí; Martin 12. 12. 2026): `abandonStructure` obydlí
  odmítne (`DWELLING_NOT_ABANDONED`), panel (`StructureUseButtons`) u obydlí v provozu ukáže jen
  Zbourat; bourání obydlí dál opustí (`startDemolition` → `beginDisuse`) a vystěhuje obyvatele.
- **Vrátit** (`restoreStructure`): smaže `disusedDay`; modla, svatyně, ohrada přestanou chátrat
  (`wear = { condition }`) a stavba `repair` je opraví ze zchátralého stavu; obydlí stav nezvedá
  a znovu se osídlí.

## Bourání

[demolition.md](../design/demolition.md) – Bourání (Martin 8. 11. 2026). Modul `demolition.ts`:
bourání je stavba `demolition` (`Construction.demolition = { structure, id }`) ze společné práce
vsi jako `repair`. API: `demolitionCost(state, ref, day)` (`{ laborManDays, logs }`),
`demolitionBlock`, `demolishStructure` (hráč; vstup nemění), `startDemolition` (bez kontrol, pro
správce Ú6), `demolitionOf` (v `disused.ts`, kvůli cyklům), `demolitionNeed`, `isDemolitionFinished`,
`finishDemolition(next, day, c)` (vrací událost `structure-demolished` s `logs`). Texty
`ALREADY_DEMOLISHING`, `DEMOLISHING` (Vrátit při bourání, `structure-use.ts`).

- **Založení:** ještě neopuštěná stavba se napřed opustí (`disuseBlock` – obydlí s lidmi musí mít
  volná místa, Ú2); opuštěná se rovnou boří. Dvorec nejde; hřbitov jen při `cemeteryMayGo`
  (jinak „Hřbitov ještě slouží.“), opustit ho nejde (`CEMETERY_STAYS`), práce = cena založení hotových
  čtverců × `laborShare`, klády žádné; dobouraný zmizí i s hroby a zapíše se `recordDesecration`
  (kronika „Zaorali starý hřbitov.“ místo „Stavba zbourána.“). Práce =
  `DEMOLITION.laborShare` × `BUILD_COSTS` (obydlí podle typu, dílna podle řemesla, ohrada
  `PEN.laborManDays`, modla a svatyně `SACRED_BUILDINGS`); stavba má `position` stavby (místo
  práce, `labor-report` ji počítá jako stavbu na staveništi).
- **Dokončení** (`finishConstructions` → `finishDemolition`): stavba zmizí bez zříceniny (obydlí
  z `dwellings`, ohrada z `pens` včetně rozestavěných rozšíření a rádla, modla a svatyně bez
  `sacredRuins`); klády `floor(logShare × stromy × stav v den dokončení)` na hromadu u cesty
  (`addLogs`). Stavba, která mezitím zanikla (prázdné obydlí zchátralo, ohrada spadla): `need` 0,
  bourání skončí bez klád, bez kroniky a bez chyby.
- **Zrušení** (`cancelConstruction`): stavba zůstane opuštěná, práce propadne, kronika
  `construction-cancelled` s `constructionKind: 'demolition'` (návrh Clauda).
- **Návrh Clauda:** klády ohrady se počítají z `PEN.trees` bez ohledu na počet čtverců; obydlí,
  kde by při dokončení ještě někdo bydlel (nemělo by nastat), se znovu vystěhuje, a nejde-li to,
  zůstane stát. Web zatím jen jméno „Bourání“ a text kroniky, panely a scéna dál Ú10 a Ú11.

## Rozebrat a Zapálit

[demolition.md](../design/demolition.md) – Rozebrat a Zapálit (Martin 12. 12. 2026); plán
`docs/superpowers/plans/2026-12-12-dismantle-burn.md`. Rozebrat = dnešní bourání (`demolishStructure`),
jen u `DISMANTLED` (obydlí i dílna, ohrada, modla, svatyně); ostatní `demolitionBlock` odmítne
`NOTHING_TO_DISMANTLE`, rozdělané bourání starších vsí doběhne. Modul `burn.ts`:

- `burnMode(state, target)` – `fire` (obydlí, ohrada), `destroy` (ostatní), null (dvorec, kamenný
  most); `burnCost` (`{ fire: true }` nebo `{ fire: false, laborManDays }`), `burnBlock` (dvorec,
  kamenný most, už se bourá, hřbitov `cemeteryMayGo`, rozestavěná ohrada, humno a molo, běžící
  výsadba sadu a vinice, obydlí zapálené na zítřek `ALREADY_BURNING`), `burnStructure` (hráč; vstup
  nemění; správce ho nevolá).
- **Obydlí** – `igniteDwelling(next, day + 1, id, undefined, true)`: požár následující den jako
  dům zapálený nepřítelem (`fireDay`, kronika `fire` s `own`), bez podmínky místa pro obyvatele.
- **Ohrada** – shoří hned (`releaseAnimals`, `removePen`), oheň z obrysu (`penOutline`) přeskočí na
  domy (`spreadFrom` na den `day + 1`, `igniteDwelling` s `own`); kronika `structure-demolished`
  s `how: 'burned'`.
- **Nehořlavá** – `startDemolition(next, day, ref, true)`: stavba `demolition` s
  `DemolitionTarget.destroy`; `demolitionCost(…, destroy)` – most `WOODEN_BRIDGE.cutManHours`,
  modla a svatyně `FORTIFICATIONS.assault.manHours.cutFence` (÷ `DEMOLITION.hoursPerManDay`),
  ostatní `laborShare` × cena; klády 0. `finishDemolition`: most `gone: 'cut'`, modla a svatyně
  `fallSacred` (zbytek), ostatní jako bourání; kronika `structure-demolished` s `how: 'destroyed'`.

## Kamenný dvorec nechátrá

`Dwelling.stone` (typ `dvorec-srub`, [manor.md](../design/manor.md) – Druhy dvorce): `wantsRebuild`
false, `repairNeedPerDay` 0 a `decayEmptyDwelling` nic (`buildings/dwellings.ts`) – ani prázdný
nechátrá, shořelá střecha čeká na novou (`roofBurnedDay`). Postup stavby, požár a nová střecha:
[village-masonry.md](village-masonry.md) – Kamenný dvorec.

## Humno, obilná jáma a sad – opuštění, bourání a chátrání

[demolition.md](../design/demolition.md) – Rozhodnutí (Martin 8. 11. 2026). `ThreshingFloor`,
`GrainPit` a `Orchard` mají volitelný `disusedDay`; `UsableStructure` jim přidal druhy
`'threshing-floor' | 'grain-pit' | 'orchard'`. `structure-use.ts` je zná v `targetOf`,
`disuseBlock`, `beginDisuse` (`beginFarmDisuse`) a `restoreStructure`; `demolition.ts` v ceně,
umístění a dokončení.

- **Humno.** Opuštěné ani bourané humno se nepočítá do kapacity výmlatu ani do bodů svozu snopů
  (`builtThreshingFloors`, `builtThreshingFloorCount` – oboje bez `disusedDay`); vesnice, která
  nemá žádné humno v provozu, mlátí nouzově na udusané zemi jako dřív. **Zarůstání trávou:**
  `ABANDONMENT.overgrowYears['threshing-floor']` = 10. Rok bez výmlatu = rok chátrání, výmlat
  chátrání vynuluje (návrh Clauda – jako louka a pastva u zarůstání). Evidence: `threshed`
  (výmlat označí `markThreshed` na konci práce dne – jedno humno zvládne
  `THRESHING.floorManDaysPerDay`, mlátí se na prvních humnech, nadbytečné humno zůstane bez výmlatu
  a chátrá), `idleSince` (den, od kterého se nemlátí). Roční kontrola 1. 11. (`abandonmentCheck`)
  `threshed` smaže a podle něj `idleSince` vynuluje, nebo ho nastaví (`max(builtDay, den − rok)`);
  humno dostavěné za poslední rok nechátrá. Opuštění nastaví `idleSince` na den pokynu (pokud už
  dřív nechátralo), takže opuštěné humno zaroste do 10 let od pokynu. Denní krok
  (`abandonmentDay`) humno po 10 letech odstraní bez zříceniny a zapíše `structure-overgrown`.
  Vrátit humno smaže `disusedDay` i `idleSince` (návrh Clauda: bez opravy, tráva ustoupí
  s prvním výmlatem). Bourání: `HUMNO.laborManDays` × `DEMOLITION.laborShare`, klády 0.
- **Obilná jáma.** Opustit jámu **vyprázdní** (`grainKg = 0`, `state: 'empty'`, bez `filledDay`):
  zrno je pak zásoba mimo jámy (`looseGrainKg` roste), `storesKg` se nemění. Opuštěná jáma se
  neplní (`usableEmptyPits` bere jen prázdné jámy bez `disusedDay`) a po
  `ABANDONMENT.overgrowYears['grain-pit']` = 5 letech od pokynu se zasype (`settleGrainPits`,
  `pitOvergrown`, `structure-overgrown`). Bourání: `GRAIN_PITS.digManDays` × `laborShare`, klády 0,
  po dokončení jáma zmizí. Návrh Clauda: zavřená jáma ve scéně a v pohledu není vidět (Martin 20. 10. 2026), opuštěná jáma je ale vidět a jde vrátit nebo zbourat (`grain-pit-view.ts`,
  `visiblePits`).
- **Sad.** Opuštěný sad se neošetřuje ani nesklízí (`startWork` jeho čtverce vynechá,
  `orchardExpectedYieldKg` = 0, správce ho do výhledu ovoce nezapočítá) a neobnovuje
  (`renewOrchards`); stromy dožijí stářím (`retireOrchards` v 60. roce sadu čtverec vrátí v louku)
  a louka zarůstá lesem podle fields.md. Opustit i zbourat jde sad jen bez rozestavěné výsadby
  nebo obnovy (`STRUCTURE_BUSY` – návrh Clauda; obnovu zakládá ves sama, hráč počká nebo ji zruší).
  **Zbourat = vykácet bez klád** (Martin: „C“): cena `ORCHARD.plantingPerHa × ha × laborShare`,
  sad s celou plochou zmizí. Vrátit smaže jen `disusedDay` – ošetřování a sklizeň jedou dál,
  stromy se nevysazují znovu.
- **Zdivočelý sad** (orchard.md – Zdivočelý sad; `wild-orchard.ts`, `ORCHARD_WILD`): `orchardSeasonDay`
  1. 3. před `retireOrchards` volá `growWildOrchards` – na vysazeném čtverci opuštěného sadu
     s pravděpodobností `saplingChance` přibude `WildTree` (`VillageState.wildTrees`, id nad
     `WILD_TREE_ID_BASE` = `WOOD_TREE_ID_BASE` + 2^30, `OrchardSquare.wild` = počet na čtverci, strop
     `maxPerSquare`); náhoda `deriveSeed(seed, 'wild-orchard:den:sad:čtverec')`, souřadnice rovnou
     ve světě (rotace sadu se respektuje). Nálet přežije zánik čtverce. `obstacleChangesAt` ho
     přidá mezi `added` (mladý do `matureYears`, pak strom; pokácený jako strom lesa vsi), takže ho
     stavby, dřevo a cesty berou jako strom lesa vsi (`isWoodTreeId`). `restoreStructure` a bourání
     sadu volají `clearWildTrees`.

## Molo – stavba ([boats.md](../design/boats.md) – Molo jen u vsi)

Stavba jako humno (`boats/pier.ts`, `placement/placement-pier.ts`): cena `BUILD_COSTS.pier`
(`PIER.laborManDays`, `PIER.trees` stromů předem), rozestavěné molo vznikne hned
(`VillageState.piers`, `Pier.builtDay` null) a zabírá půdorys (`pierFootprint`, `PlacementVillage.piers`
– ostatní stavby ho nepřekryjí), po dostavění (`finishPier` v `finishConstructions`) dostane den
a je v provozu (`builtPiers` – bez `disusedDay`). Cesta k molu (`village-roads.md` – Kostel, molo,
lom a most): vchod `pier:<id>` metr za koncem na břehu (`pierEntrance`), drží ji i opuštěné molo.

- **Místo** (`checkPierPlacement`, natočení `pierOrientation`): bod na břehu řeky mapy
  (`riverNetwork` – řeka kostry nebo prémie, **ne potok**) do `PIER.lengthM` od vody; natočení
  k vodě dopočítá doména (`rotation` ze vstupu se přepíše), pevná část paluby stojí na souši
  (`checkStructureTerrain`), místo u vody musí být průchozí (`riverSpotNear` s `landing` –
  `slopeAtWorld` ≤ `CLIMB_SLOPE`, jinak `PIER_NO_LANDING`). Důvody: `PIER_ONLY_AT_RIVER` (mapa
  bez řeky, potok, daleko od vody), `PIER_NOT_IN_RIVER` (bod ve vodě řeky), ostatní jako humno
  (jiné stavby, skalní výchoz, posvátná místa); překážky, les a díly polí pod pevnou částí se
  řeší jako u humna (`obstacleCost`, `takenLand`, `LandTaker` `'pier'`).
- **Přesnost prohlížeče** (návrh Clauda 12. 12. 2026): `pierOrientation` i síť řek v
  `checkPierPlacement` počítají z `browserPrecision(landscape)` (`landscape/quantize.ts` – osy řek
  ve Float32, výšky na cm, i sklon místa přistání), takže server uloží přesně to natočení, které
  hráč viděl v náhledu. Na osách plné přesnosti se natočení u ≈ 80 % bodů lišilo o ≈ 10⁻⁵ rad a
  místo přistání těsně u `CLIMB_SLOPE` mohlo vyjít jinak.
- **Zahájení:** `PierIntent` → `buildPier` v `applyBuildIntent` → `startPier` (dřevo
  `planPierWood`, práce `pierLaborManDays`); use-case `placePier` (`application/place-pier.ts`),
  právo `placePier: 'build'`.
- **Zrušení, opuštění, zbourání:** `cancelConstruction` molo smaže; `UsableStructure` má druh
  `'pier'` – opustit jde jen hotové molo (`disuseBlock`), opuštěné molo přestane sloužit
  (`builtPiers`) a nechátrá (návrh Clauda: bez `wear` a opravy), vrátit smaže `disusedDay`;
  bourání stojí `PIER.laborManDays` × `DEMOLITION.laborShare`, klády 0 (návrh Clauda – jako
  humno).

## Nadzemní dům

[log-house.md](../design/log-house.md) – Dům, Dvorec od roku 800 (Martin 12. 11. 2026). Dva nové
typy obydlí v `DwellingType` (`types-people.ts`): `srub` (nadzemní dům, `BuildableDwellingType` –
staví hráč, později správce) a `dvorec-srub` (dvorec od roku 800 – hráč ho nestaví, jako `dvorec`).
Nové typy vznikají jen novou stavbou nebo přestavbou, převod starších vsí netřeba.

- **Čísla** v `rules-people.ts` (`DWELLINGS.srub`, `DWELLINGS['dvorec-srub']`, `LOG_HOUSE.fromYear`
  = 800), `rules-buildings.ts` (`DWELLING_FOOTPRINT_M` – srub 5 m napříč × 6 m podél hřebene,
  dvorec od 800 7 × 11; `DWELLING_TREES` 28 a 40; `PLOT_TYPES` – srub stojí na pozemku s plotem
  jako polozemnice, dvorec od 800 na pozemku se dvorem; `DWELLING_CLEARING_M`,
  `DWELLING_SHAPE.frontM` – bez šíje, práh u přední stěny), `rules-crafts.ts`
  (`CARPENTRY.dwellingWoodShare`), `DWELLING_PATH_BOX_M` (`network-grid.ts`) a
  `BUILD_COSTS.srub` (`costs.ts`). Opravy na konci životnosti jako polozemnice (17) a dvorec
  (25,5) – návrh Clauda.
- **Rok:** `buildings/log-house.ts` – `dwellingYearReason(type, day, state)` vrací `NOT_YET_KNOWN`
  („Zatím neznámé“) pro srub, dokud ho ves nezná (novinka `logHouse` – accounts.md, Novinky), jinak
  null. Kontroluje ho server v `applyBuildIntent`
  (`buildDwelling` i `buildReplacement` v `build-intent.ts`) – obejití zašedlého tlačítka stavbu
  neprojde.
- **Přestavba:** `BETTER_DWELLING` – vesničané na srub nepřestavují (polozemnice zůstane
  polozemnicí), dosloužilý srub se přestaví zase na srub, `dvorec-srub` na `dvorec-srub`.
- **Dvorec od 800:** `manorTypeOn(day)` – dvorec přestavěný od 1. 1. 800 je `dvorec-srub`
  (`decideRebuilds` v `simulate-build.ts`), dnešní dvorce stojí, dokud nedoslouží. Ves založená
  od roku 800 tak dostane nadzemní dvorec první přestavbou zemnice zakladatelů. Dvorec se dvorem
  se přestaví na místě (větší půdorys se do políčka 15 m vejde), dvorec bez dvora hledá nový
  pozemek jako dřív (`relocationPlot`). Všechna místa, která poznávala dvorec podle typu, volají
  `isManorType(type)` (`dvorec` i `dvorec-srub`) – `dwellingShape` (bez varianty rozměrů),
  `relocationPlot`, `checkPlotPlacement` (pozemek se dvorem), `isManorTarget`, `demolishReplaced`.
- **Kdo bydlí:** prázdný srub obsadí jen lidé z pořadí (`settleLogHouse`, `logHouseFamilies` –
  [village-people.md](village-people.md) – Domácnosti – nadzemní dům).
- **Web:** tlačítko „Srub“ (klávesa 1) a scéna s vlastními modely – `docs/code/web-ui.md`
  (zkratky staveb) a `docs/code/scene-village.md` – Nadzemní dům ve scéně.

## Vypletený dům od roku 750 ([log-house.md](../design/log-house.md) – Dům s vypletenými stěnami)

- **Typ** `vypleteny` (`DwellingType`, `BuildableDwellingType`; v rozhraní „Vypletený dům“) –
  druhý nadzemní dům vedle srubu. `HouseType` = `vypleteny` | `srub`, `isHouseType(type)`,
  `HOUSE_TYPES_BEST_FIRST` (srub, vypletený – pořadí osídlování) v `buildings/log-house.ts`.
- **Čísla** v `rules-people.ts` (`DWELLINGS.vypleteny` – 8 lidí, 260 čd, 25 let, dětská úmrtnost
  × 0,75, prázdný zchátrá za 10 let; `WATTLE_HOUSE.fromYear` = 750; `DWELLING_QUALITY` – pořadí
  kvality srub > vypletený > polozemnice > zemnice, dvorec 0), `rules-buildings.ts` (5 × 6 m jako
  srub, `DWELLING_TREES` 14, `PLOT_TYPES` – na pozemku s plotem, `DWELLING_CLEARING_M` a `frontM`
  jako srub), `rules-crafts.ts` (`dwellingWoodShare` 0,5); `BUILD_COSTS.vypleteny` – předem jen
  dřevo, hlína na mazanici je jen práce.
- **Od roku 750:** `dwellingYearReason` – „Zatím neznámé“ (`NOT_YET_KNOWN`), dokud ves nezná
  novinku `wattleHouse` – server v `applyBuildIntent`, zašedlé tlačítko z `buildVillageView`.
  `bestHouseTypeOn(day, state)` – nejlepší nadzemní dům, který už jde (srub, pak vypletený) – pro
  správce.
- **Přestavba:** `BETTER_DWELLING.vypleteny` = `vypleteny` – vesničané na něj nepřestavují.
- **Kdo bydlí:** jako srub jen lidé z pořadí, elita do nejlepšího volného domu – [village-people.md](village-people.md)
  – Domácnosti – nadzemní dům. Správce – [village-steward.md](village-steward.md).
- **Web a scéna:** klávesa 2, model `vypleteny.glb` – `docs/code/scene-village.md` – Vypletený dům
  ve scéně. Testy `buildings/__tests__/wattle-house.test.ts`.

## Nadzemní dílny (workshops.md)

- **Dílna je obydlí typu domu:** `Dwelling` typu `vypleteny` / `srub` s `workshop.craft`; nový
  `DwellingType` ani `BuildKind` nevznikl. `WorkshopIntent.type?: HouseType`,
  `PlaceWorkshopInput.type?` a `startWorkshop(…, site, type?)` (typ, který není `HouseType`,
  hodí RangeError). Bez typu se staví dnešní dílna na `CRAFT_BASE`. Rok hlídá `buildWorkshop`
  v `applyBuildIntent` přes `dwellingYearReason` („Od roku 750“ / „Od roku 800“), neplatný typ
  `UNKNOWN_HOUSE_TYPE`.
- **Ceny** (`rules-crafts.ts`): `workshopShelter(craft)` = dnešní cena dílny minus základní obydlí
  (66 čd a 5 stromů; uhlíř 0). `workshopCost`, `workshopTrees` a `workshopBuildLabor` mají
  parametr `type`; nadzemní typ = `DWELLINGS[type].cost + manDays`, `DWELLING_TREES[type] + trees`
  (326 čd / 19 stromů vypletená, 366 čd / 33 stromů roubená; uhlíř 260 / 14 a 300 / 28).
  `workshopBuildCost(craft, type?)` a `workshopCosts(craft, type)` (`BUILD_COSTS` s cenou dílny
  daného typu pro `buildAffordability` a `payUpfront`) jsou v `buildings/costs.ts`.
  `rules-crafts.ts`: `WORKSHOP_SIDE_M` (3,2 m, uhlíř 2 m).
- **Půdorys:** `workshopFootprints(craft, position, shape, type)` – u nadzemního typu jeden
  obdélník: dům (i s variantou rozměrů) rozšířený o `WORKSHOP_SIDE_M` na +x domu;
  `workshopSideM(craft, type)` (0 u dnešní dílny). Vyklízená plocha: `dwellingClearing` a
  `freeDwellingClearings` mají `sideM` (`maxX + sideM`); `checkWorkshopPlacement(…, obstacles,
type?)` ji používá i pro vzorky terénu.
- **Přestavba** (`decideRebuilds`, `demolition.ts`): týž typ za `workshopBuildLabor(craft, type)`
  a `workshopTrees(craft, type)`.
- **Obsazení:** `isLogHouse` platí jen bez dílny, takže nadzemní dílna se osídluje jako dnešní
  dílna (rodina ženatého syna, dočasně ubytovaní napřed – `occupyEmptyDwellings`); `availableSettlers`
  počítá rozestavěnou dílnu (`craft`) vždy, správcův `buildingLogHouses` ji nepočítá, `hosts`
  (`displaced.ts`) ji hostí jako obydlí. Správce – [village-steward.md](village-steward.md).
- Testy `crafts/__tests__/workshop-house.test.ts`, `people/__tests__/workshop-house-settle.test.ts`,
  `steward/__tests__/steward-workshop-house.test.ts`.

## Hřbitov po křtu rodu (cemetery.md – Po křtu rodu)

`PlacementVillage.churchyardOnly` (`placementVillageOf` z `rodBaptized`, prohlížeč z `scene.sacredFree`
v `placementVillageFromScene`) zapne v `cemeteryPartsFromCells` (`placement-fields.ts`, `squaresAtChurch`)
kontrolu „Hřbitov jen u kostela.“ (`CEMETERY_AT_CHURCH_ONLY`): každý čtverec je od obdélníku
hřbitůvku nějakého kostela (i staveniště, `churchyardWorld`) blíž než jeden čtverec; bez kostela nikdy.
Platí pro nový hřbitov i rozšíření, tedy pro hráče i správce (`cemeteryStep` bez dostavěného kostela
po křtu rovnou končí). Nabídka staveb: `buildOptions` dá po křtu hřbitovu `look` s ikonou
`hrbitov-kriz` a bez kostela i bez staveniště `blocked`.

## Vybavení budovy

Dobývání budov ([building-capture.md](../design/building-capture.md) – Vybavení budovy). Budova
nemá žádný stav „obsazená“ – výprava z ní zásoby odveze nebo je sní a ves se o tom dozví schránkou.

- **Typy** (`village/types/types-capture.ts`): `CaptureRef` (budova, do které se dá vejít – obydlí
  nebo kostel), `BuildingGoods` (`goods` – zboží trhu, `raw` – `CraftRaw`: hlína, ruda, houba,
  hroty, klády). Žádné nové pole `Dwelling` ani `Church`.
- **Tabulky** `CAPTURE` (`rules/rules-capture.ts`, jen přiřazení, žádné nové číslo): `craftGoods`
  (zboží dílny podle řemesla), `craftRaw` (suroviny dílny, které nejsou zboží – odvážejí se obchodem,
  Martin 13. 12. 2026), `manorGoods` (mince, meče, košile, přilby) a `npcOrder` (kostel, dvorec,
  dílny, obydlí – pro NPC velitele a pořadí `enterableBuildings`).
- **`buildingStock(state, day, ref, { keptGrainKg?, withoutSeed? })`** (`core/building-stores.ts`):
  obydlí jídlo domu (`houseStock`; `withoutSeed` bez osiva jako plenění), dílna navíc výrobky
  řemesla – sdílená zásoba vsi (hrnce, hřivny, uhlí kováře, nástroje, zlato, luky a šípy) stejným
  dílem mezi stojící dílny, které s ní zacházejí a nejsou opuštěné (`isDisused`; zlato dělí
  rýžovník, šperkař a mincíř dohromady), uhlíř uhlí svých milířů, vlastní suroviny dílny (ruda,
  hlína, klády) celé, houbu a hroty vsi dílem; dvorec jídlo, mince, zbroj a zboží řemesel, jejichž
  stojící dílnu ves nemá. Kostel `churchStock`; budova, která nestojí, nic. `keptGrainKg` (zrno
  odnesené při útěku, `JourneyState.keptGrain`) se odečte z obilí obydlí.
- **`buildingKind`, `enterableBuildings`** (`core/building-stores.ts`): druh budovy (`church`,
  `manor`, `workshop`, `dwelling`) a stojící budovy, do kterých se dá vejít (kostel jen se střechou),
  v pořadí `CAPTURE.npcOrder`, v každém druhu podle id.
- **Suroviny** (`crafts/craft-raw.ts`): `takeCraftRaw` ubere hlínu, rudu a klády z dílny budovy
  a houbu a hroty ze zásob řemesel; `addCraftRaw` je přičte doma (houba a hroty do `crafts`, ostatní
  do první stojící dílny řemesla podle id). Ves bez dílny toho řemesla je uloží do
  `VillageState.rawStore` (návrh Clauda – ztrátu bez důvodu nenabízet) a nově postavená dílna si je
  vezme (`claimStoredRaw` v `simulate-build.ts`).
- **`isDisused`** (`buildings/disused.ts`) je jediné měřítko nepoužívané budovy (stav „obsazená“
  neexistuje).

## Dvě vsi na jedné mapě – staveniště, chátrání a přestavby

Na sdílené mapě (`mapShare`, village-core.md – Dvě vsi na jedné mapě) se věc řídí jen svým vlastníkem (`ownsOnMap`):

- Práci na staveništi rozdělují `build`, `woodworkToday` a `fruitPlantingNeed` jen mezi stavby vlastní vsi; `finishConstructions` cizí staveniště přeskočí (dokončí ho den druhé vsi); dokončené obydlí si bere `villageId` ze stavby (zdrojová značka z úlohy 9a), `stampNewOnMap` na konci dne je jen záloha. Ranní práce zděných staveb (`churchMorning`, `churchSitesBefore`) běží jen na vlastních staveništích.
- `decayEmptyDwellings` nechátrá prázdná obydlí druhé vsi (její lidé nejsou v `people` této vsi) a neopouští její přestavby.
- `decideRebuilds` bere obydlí z `repairedDwellings` (jen vlastní); `rehouseDisplaced` nové obydlí druhé vsi vystěhovanou domácností neosídlí.
- Geometrie (kolize, pozemky, cesty) vlastníka nefiltruje – stavby obou vsí si na mapě překáží. `decideFortRebuilds` opevnění nefiltruje (opevnění nemá vlastníka).
- Test `core/__tests__/map-owner-work.test.ts`.
