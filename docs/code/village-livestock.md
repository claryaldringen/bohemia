# Ves – strava, dobytek, ohrady, voli, vozy ve scéně

Mapa kódu – podrobnosti k mechanikám (přesunuto z CLAUDE.md 21. 10. 2026). Pravidla a rozhodnutí: diet.md, oxen.md, wagons.md v `docs/design/`.

- **Stáda podle práce na seč** (oxen.md – Stáda podle práce na seč; návrh Clauda 25. 10. 2026):
  simulate-work.ts po úlohách dne zapíše `recordMowingLabor` (hay.ts) – postup nutné seče (s vozy)
  a `allocation.common`, převedené na seno podle dnešní seče, do `hay.mowFree` (1. seč / otava);
  `startMowingSeason` 25. 5., `closeMowingSeason` po 30. 9. (`isAfterMowingSeason`) →
  `hay.mowCapacityKg` (1. seč + otava nejvýš `aftermathYieldShare` 1. seče). `farmInput`
  (husbandry.ts) dá `mowKg` (`mowableHerdHayKg` – strop × `PLAN_HAY_KEEP` bez sena `hayOxen`
  a koní) a `cowsComing`; `winterTargets` dělí `mowKg` jako seno v pořadí `HERD_PRIORITY`
  a místa (`roomForWinter`) uplatní před pastvou a senem. **Seno jen na skutečné voly** (oxen.md –
  Seno, od 2. 11. 2026): `hayOxen(state, day)` = voli ohrad + `oxenComing` + `looseOxen` +
  `trainableCalves` (oxen.ts – telata, která výcvik dnes dostane: chybějící voli, místa, přírůstek
  nad `breedingCows`, bez sena a dřeva; cíl `oxenGoal` v husbandry.ts – týž jako
  `trainTeamsWhenReady`); dřív aspoň `oxenTrainingTarget`. Koupený dobytek: `hayOxen` + `oxenComing`,
  `withCowsComing` v `mowingNeed` a `winterHayNeedKg`; otava má v seči všechny posečené louky
  1. seče se stropem práce `HayMowing.wanted` (`mowingRemaining`, `mowingNeededRemaining`),
     přibude-li dobytek (`hayCattle` > `HayMowing.cattle`), `raiseAftermath` strop zvedne.
     Krávy nejvýš `min(penCapacity.cow, roomForWinter(herdRoom))`.
     Nouzová porážka `EMERGENCY_SLAUGHTER.order` prasata, kozy, ovce, krávy.
- **Dvě seče podle stád** (oxen.md – Seno, dvě seče; Martin 25. 10. 2026, návrh Clauda schválený):
  `HAY_CUTS` (rules-livestock.ts) – 1. seč 25. 5. – 30. 6. (`MOWING_DAY`, plán `planMowing`),
  otava 1. 8. – 30. 9. (`AFTERMATH_DAY`, plán `planAftermath` – jen posečené louky 1. seče,
  rozpracovaná posečenou plochou, výnos `aftermathYieldShare` 0,4, práce na ha
  `aftermathWorkShare` 0,6). `mowingNeed` (husbandry.ts): `necessaryKg` = dnešní stádo (nejvýš
  `wantedWinterHerds`), voli `hayOxen`, koně a čekající na porážku; `capKg` = `winterHayNeedKg`
  × (1 + `reserve` 0,2). Plán (`mowingPlan` v hay.ts) bere louky od nejbližší do stropu bez zásoby
  (`mowingTargets`), `needed` = práce do nutného. **Seno po loukách od nejbližší** (D107): `mow`
  připisuje seno po úsecích louky v pořadí seče (`squareSpans`, `mowingKgAtWork`), ne průměrem
  plánu (`yieldKg × práce ÷ required`) – méně práce než plán dá seno nejbližších luk; totéž
  `recordMowingLabor` (volná práce sezóny → `mowFree`, `mowingWorkAtKg` je opak `mowingKgAtWork`,
  práce nad plán dává průměr plánu). Otava nahradí `hay.mowing` (`cut: 2`,
  `firstCut` – posečené díly, plocha přirozených luk a seno 1. seče: `mownPartIds`,
  `hayPlanPartIds`, `hayPlanNaturalHa`); bez potřeby otavy zůstane 1. seč.
  Okno podle seče `isMowingSeason(day, cut)` / `mowingCut`. Práce (simulate-work.ts): úloha
  `mow` jen s nutnou prací (`mowingNeededRemaining`), `end: Infinity`, `tie: 3` – za všemi
  úlohami dne, před stavbami; **seč navíc** (`extraMow`) až po stavbách, opravách a osevu navíc,
  pěšky, v `LaborDay` přes `DayWork.extraMow` (díl `mow`, ne `idle`). Seč bez `needed` (uložená
  před 24. 10. 2026) je celá nutná. Výnos a práce otavy znají `economy.ts` (`mowingYieldPerHa`,
  `mowingWorkShare`) a `land-taken.ts`. Předtím (24. 10. 2026) se plánovaly všechny louky na
  dosah 1. 6. a seč běžela v červnu–červenci. Přednost stád `HERD_PRIORITY` (livestock.ts – krávy, ovce, kozy, prasata; voli před
  všemi) pro pastvu a seno (`winterTargets`), pasáky (`watchedShares` po druzích)
  i výrostky (`youngRoomTargets` nad `breedingFloor`). `sizeHerdsToNeed` stádo nezmenšuje – celé
  stádo v nosnosti a jen pokrytí bílkovin (`sufficient`, `coverage` – stádo, vejce a zásoba
  luštěnin; plán luštěnin padl 9. 11. 2026 s luštěninami na poli); maso
  navíc z mláďat `MEAT_ORDER` prasata, kozy, ovce, krávy. **V zimě** `hayShortSlaughter`
  (husbandryDay před `feedHay`): seno do konce března (`hayWinterDaysLeft`, `hayLeftAvailable`)
  po volech a koních v pořadí přednosti, chybí-li na celý kus, hned porazí celé kusy (kozy,
  ovce, krávy) i všechny čekající (`culling`), chovný pár zůstane, maso do uzení – kronika
  `hay-slaughter`, upozornění „Chybí seno – porazili …“. Zimní úhyn je zrušen (kronika
  `herd-starved` jen ze starších vsí). Náhrada párů k rádlům (`oxenTraining` – `pairsShort`, `pairsOxen`) platí
  i po rozpadu páru, když ves má rádlo (`villageArds`). Ves sama nekupuje ani neprodává.
- **Voli bez ohrady a seno** (migration.md – Co si vezmou; oprava 26. 11. 2026): `hayFedOxen(state)` (oxen.ts) = `villageOxen` + `looseOxen` – s ním krmí `feedHay`, počítá se rezerva sena v `hayShortSlaughter` / `horsesHaySlaughter` a pokrytí koní. 1. 3. `penDay` → `winterEndOxen` počítá pokrytí i s volnými voly: pod polovinu přídělu uhynou nejmladší (i voli bez ohrady mají `ox-died` – bez `penId`, vycvičení a telata zvlášť; `farmInput` počítá `oxen` přes `hayFedOxen`, takže plán zimních stád a pastva s nimi počítají), ostatní dostanou `weak`; ves bez ohrad ho spustí také. Test `loose-oxen-hay.test.ts`.
- **Zima bez sena – pastva, sláma a chovné jádro** (diet.md a oxen.md – Zima bez sena; Martin 10. 11. 2026, čísla návrh Clauda): seč srpem `HAY_WORK_PER_HA` 46 / 40 čd/ha (rules-livestock.ts
  – 2× `HARVEST_WORK_PER_HA`). **Sníh:** `snowDaysAhead(day, days, winter)` a `snowDaysOfYear`
  (snow.ts – tabulka `snowLies` po dnech roku a zimách, přestupný rok jako scéna);
  `SNOW_FEED_DAYS` (hay.ts – 93 dní běžné zimy), `herdsOnSnow(state, day)` (sníh se zimou roku
  z `weatherOf` – jako `dayChores`). **Krmení:** `feedHay(…, snow)` – voli, koně celou zimu;
  krávy, ovce a kozy jen `snow` (husbandryDay – `herdsOnSnow`), napřed `HayState.straw` (2 kg za
  kg sena – `STRAW.perHayKg`, `strawAsHayKg`), pak seno; `winter.herdNeedKg` / `herdEatenKg` jen
  ve sněhu, sláma v kg sena. **Seno v létě jen při dobytčím moru** (village-contagion.md – Dobytčí
  mor): `husbandryDay(…, keptPens)` – ohrady držené na seně (`keptCattlePens`) mimo zimu sní
  `feedKeptCattle` (hay.ts – voli a krávy `HAY.dailyKg`, jen seno, do `winter` se nepočítá),
  v zimě bez sněhu jen držené krávy; ves bez dobytčího moru v létě senem nekrmí. **Sláma** (`StrawState` v `HayState.straw` – volitelná, starší ves
  bez ní krmí senem a slámu založí první výmlat, převod není): `threshCrop` (threshing.ts) →
  `addStraw` (`STRAW.perGrainKg` 0,75 kg na kg vymláceného zrna, jen obilí) do `kg` a `yearKg`;
  `rotHay` ztrácí jako seno; `spoilOldHay` (25. 5.) – zbytek pryč, `lastYearKg = yearKg`.
  `strawComingKg` = zásoba + snopy obilí × 0,75 (porážka 1. 11. – `WinterInput.strawKg`,
  `hayShortSlaughter`); `expectedStrawKg` = `lastYearKg` (plán seče). **Potřeba sena:**
  `winterHayKg(herds, oxen, horsesKg, strawHayKg)` – stádo × `SNOW_FEED_DAYS` bez slámy (ne pod 0)
  - voli a koně × `HAY_WINTER_DAYS`; `herdWinterHayKg` (kus za zimu – `winterTargets`, krávy na
    cestě, `headEconomy`), `waitingHerdHayKg` (čekající na porážku × podíl dní se sněhem –
    `waitingHayKg`). `winterHayNeedKg` a `mowingNeed` (husbandry.ts) odečtou `expectedStrawHayKg`
    (loňská sláma po ztrátách ve stohu), `mowableHerdHayKg` ji přičte ke stropu stád.
    **Chovné jádro:** `winterTargets` – seno po volech, koních a kravách na cestě + sláma
    (`input.strawKg`) ÷ `herdWinterHayKg`; `winterWait(…, strawKg, reservedHayKg)` – čekající kusy
    jen na seno po stádu, koních a kravách na cestě (`slaughter` předá `horseHayKg` + seno krav na
    cestě); `hayShortSlaughter` – seno
    po volech a koních na `hayWinterDaysLeft` + sláma (`strawComingKg`) proti dávce × zbývající dny
    se sněhem (`snowDaysAhead`, odhalená dlouhá zima `'long'`, jinak běžná). Rozhraní slámu neukazuje.
    **Přednost zimního krmení** (Martin 10. 11. 2026): `oxenRenewalCows(state)` (husbandry.ts – voli
    ves nebo `oxenTrainingTarget`, co víc, ÷ `OXEN.serviceYears` ÷ (`LIVESTOCK.growth.cow` ×
    `OXEN.bullCalfShare`), aspoň chovný pár, bez volů 0) → `WinterInput.oxenCows` (`farmInput`);
    `winterTargets` – `take('cow', oxenCows)`, `take('sheep', minSheep)`, pak `HERD_PRIORITY`
    (pastva, seno, sláma i `mowKg`); `hayShortSlaughter(…, first)` – `feed` krávy k obnově volů, ovce
    na vlnu (`woolSheep`), pak `HAY_EATERS`.

- **Strava a dobytek** ([diet.md](../design/diet.md) – Strava po vrstvách a porážka celý rok,
  Martin 18. 11. 2026): jídlo dne `eatDiet` / `villageMeal` (`diet.ts`) **bez stropů** – každý
  den do potřeby energie: pevný příděl medu, napřed **tempo proti zkažení** i v hojnosti (vejce
  dnes, ovoce ÷ dny do zkažení `fruitPace`, maso ÷ dny do konce masa `meatPace` – z čerstvého
  napřed, pak ostatní uzené; nad plnou potřebu se krátí maso, ovoce, vejce naposled), pak zbytek
  v pořadí mléko, vejce, čerstvé maso (zimní porážka, ryby a zvěř), ostatní uzené, **díl zásoby
  z porážky 1. 11.** (`slaughterShare` – `slaughterMeatKg` po dnešní ztrátě ÷ dny do konce masa,
  v hladu ÷ min(dny do konce masa, dny do sklizně) – D112, poslední den zbytek; do plné potřeby i nad příděl, nad díl ne, co se nevejde, zůstane – D98 kolo
  1, Martin 18. 11. 2026: „Uzené rozlož“; co by se do konce masa jinak zkazilo – `slaughterMust` –
  se sní napřed v tempu, před mlékem – D98 kolo 2), sýr, ovoce (jablka; v rozhraní „ovoce“), luštěniny,
  obilí (nejvýš vymlácená zásoba) a v hladu med; nevypité mléko → sýr (`cheeseFromMilk`),
  nesnědené čerstvé maso se vyudí (k ostatnímu uzenému), nesnědená vejce se zkazí – ovoce ani
  maso, které jde sníst, se tak nezkazí. Snědené dne celkem `DietResult.eaten` (`Eaten`, čerstvé maso
  zvlášť v `freshMeatKg`). Maso se kazí 1. 9. (`daysUntilMeatEnd`; 1. 9. ráno zbytek – `spoilMeat`,
  kronika `meat-spoiled`, upozornění; maso ze září a října do porážky – Martin: „uzené maso určitě
  také nevydrží 3 roky“), ovoce 1. 3. **Výhled do sklizně** (`DietResult.outlook`, `grainSpareKg`,
  obrácený `grainAheadForOutlookKg` – obě ze společného `dietPlan`, souhlasí přesně): jídlo mimo
  obilí do sklizně `aheadEnergy` (dnešní mléko nejvýš potřeba dne, vejce dnes i dalších dnů, čerstvé
  maso dne i `freshAheadEnergy`, ryby od zítřka `fishAheadEnergy` – `fishAheadKg` ve
  `wildlife/small-game.ts`: letošní průměr na den rybářské sezóny × rybářské dny od zítřka do konce
  výhledu, nejvýš zbytek kvóty, jen rok kvóty od 1. 5. a sezóna do 30. 11., prosinec–březen 0;
  `villageMeal` ji dostává zvenku (`fresh.fishAheadEnergy`, small-game.ts přes zboží importuje
  diet.ts) –, mléko stád `milkAheadEnergy` – `milkEnergyBetween` za den nejvýš
  potřeba –, ostatní uzené a ovoce nejvýš potřeba za dny do zkažení, zásoba z porážky 1. 11.
  dílem (nejvýš potřeba dne) za dny výhledu do konce masa i se ztrátou uzením (`keptDays`), sýr
  a luštěniny i snopy celé; celé
  nejvýš potřeba × dny, bez medu) a obilí i snopy po ztrátách skladováním do dne, kdy se snědí
  (`grainEatenShare` – rovným dílem od dneška, v hladu se příděl během sezóny mírně kloní, protože trvanlivé jídlo mimo obilí se jí dřív, nejvýš ≈ 2 p. b.; fields.md – Přídělový systém, Martin 15. 11. 2026).
  Dnes se sní příděl × potřeba, ale aspoň tempem proti zkažení (`spoilPace` – vejce dnes, ovoce do
  zkažení, maso do konce rovným dílem; návrh Clauda) a nejvýš celá potřeba – maso, které by se
  zkazilo, se tak sní i v hladu nad příděl (díl zásoby z 1. 11. také). Šetří se jen obilí (a v hladu
  med).
  **Bílkoviny** (Martin 18. 10. 2026): 1,6 g na kg tělesné váhy (`PROTEIN`, `proteinNeedPerDay`
  – 20 / 60 / 58 kg), nasycení = energie × kvalita (`dietQuality` = 0,6 + 0,34 × bílkoviny +
  0,06 × ovoce; jen obilí ≈ 80 %). Rozpis nasycení po potravinách pro lištu
  `satiationParts(diet, eaten, meat)` (`SatiationParts` – 0,60 × podíl na energii + 0,34 × E × podíl na
  bílkovinách + 0,06 × E × ovoce, oříznutí poměrně, součet = nasycení; maso po původu `EatenMeat`
  podle kg, mléko a sýr zvlášť) – `VillageSummary.satiationParts` ze snědeného příštího dne
  (`nextDayDiet`, uzené do jídla `villageSmokedMeal`), stav vsi ho nenese. Zítřejší ryby a oka
  (chytají se až z volné práce zítřka) jsou v čerstvém mase příštího dne jako odhad – průměr
  úlovku posledních 7 dní (`smallGameOutlookKg`, village-wildlife.md – Ryby a oka vesničanů; diet.md
  – Co hráč vidí, Martin 8. 12. 2026), s původem ryby / zvěřina; jen zobrazení, simulace ani
  rozhodování vsi výhled nečtou. **Původ masa**
  (`meat-origin.ts`, `meat-stocks.ts`; diet.md – Co hráč vidí, Martin 6. 12. 2026): ryby a zvěřina
  v čerstvém mase dne (`VillageState.freshMeatOrigin` – `smallGameDay`: ryby, oka zvěřina) a v ostatním
  uzeném (`VillageState.meatOrigin` – lov `takeQuarry`, hlídky polí; `addMeatOrigin`), jen evidence –
  jídlo ji nečte. Jídlo dne (`simulate-food.ts`) přepočte `mealMeatOrigin`: snědené čerstvé poměrně,
  nesnědené se vyudí i s původem, ostatní uzené ubude jídlem i denní ztrátou poměrně (`setMeatOrigin`,
  bez ryb a zvěřiny klíč zmizí); ubrané maso (`takeVillageMeatKg`) poměrně, 1. 9. (`spoilMeat`) celé.
  Chybí = vše maso z porážky (bez převodu). Odchod se zásobami a dvorec nového vojvody nesou maso bez
  původu. **Mléko a sýr** (`dairy.ts`): dojí se samice, které letos rodily
  (`dairyDams` – Porážka v zimě) v době dojení (`dailyMilk`, `DAIRY`), nevypité mléko → sýr (`cheeseFromMilk`,
  `VillageState.cheeseKg`, ztráta 15 %/rok). **Práce se zvířaty** (`animalCareNeed`,
  `ANIMAL_CARE`) jde **bokem** (Martin 19. 10. 2026 – dojení a péče ženy, pasení výrostci;
  population.md – Práce): z práce vsi nebere, dojí se vždy celé stádo; činnosti `milking`
  a `animal-care` jsou jen v `LaborDay.aside` (`asideWork` v `simulate-work.ts`) pro postavy.
  `VillageState.diet` nese jídlo posledního dne (energie, bílkoviny, kvalita, nasycení, podíly
  obilí / maso / mléko / vejce / ovoce / luštěniny – `legumes?`, starší jídlo bez něj). **Hlad z energie:**
  `nextStarvationDays` a přirážka úmrtnosti dostávají energii, porody a štěstí nasycení
  (`populationDay(state, day, satiation, energy)`, ovoce štěstí +5 – `HappinessFactors.fruit`,
  maso až +3 – `meatHappiness`, `HappinessFactors.meat`). Stáda `VillageState.livestock` (`livestock.ts`: počty
  s podílem kusu, mláďata 1. 4., porážka v zimě – nad nosnost, staré kusy a nejvýš polovina mláďat na maso,
  chovný pár zůstane; potřeba masa z bílkovin, které chybí i po luštěninách ze zásoby
  `meatNeedPerYear` / `proteinBudget` – luštěniny za rok nejvýš celá potřeba energie
  `legumeMostPerYear`, bez stropu 25 % od D98; vejce denně; `meatKg` se uzí 20 %/rok).
  **Stáda realističtěji** (diet.md, Martin 19. 10. 2026; čísla návrh Clauda podle rešerše
  `research/2026-10-19-herds-hay-meat.md`): roční ztráty `LIVESTOCK.lossPerYear` (základ bez vlků
  ovce 9, kozy 7, prasata 10, skot 5 %; vlčí díl a medvěd viz [village-wildlife.md](village-wildlife.md) – Šelmy) po dnech (`herdLosses`, i z `young`); nosnost `winterTargets` –
  pastva a seno podle přednosti (`HERD_PRIORITY` od 24. 10. 2026: voli, krávy, ovce,
  kozy – napřed zarůstající příloh `goatBrowseHa`; dřív ovce na vlnu napřed), seno po ztrátách ve stohu
  (`winterHayAvailable`), prasata podle lesa celý rok (`pigForestCapacity` = `pigForestHa` ÷
  `forestHaPerPig` – 1 ha, v lužním lese a doubravách mapy s assetem `oak-forest`
  `OAK_FOREST_PIGS.forestHaPerPig` 0,5 ha; příznak `LivestockState.land.oakForest` dává
  `livestockLandAt`, starší vsi převod `oak-forest` – `withOakForestLand` v `migrations.ts`; totéž
  i `winterWait` a nouzová porážka `emergencyPigFloor`), nejvýš podíl uhlídaný pasáky (`herding`);
  **místa na noc** (oxen.md – Ohrady podle druhu, diet.md – Místa na noc): `WinterInput.room` =
  `herdRoom` (pens.ts – ohrady svého druhu `penCapacity` + pár kusů u domů `homesteadRoom`) – přes
  zimu nejvýš `roomForWinter` (místa ÷ (1 + mláďata na kus)), chovný pár vždy, čekající kusy
  `winterWait` jen do volných míst; **chovné stádo podle potřeby** `sizeHerdsToNeed` – pár a krávy
  `breedingCows` (husbandry.ts: kráva na 2 domácnosti a k ní s ohradou volů 3 + půl krávy na
  každého vola, kterého ves chce na rádla i vozy – `oxenCows`, cíl krav podle volů; Martin 20. 10. 2026: „Dejme možnost 1.“ – dřív víc z obojího), pak **rovnovážné hospodaření** (diet.md – Rovnovážné
  hospodaření; Martin 19. 10. 2026: „aby byla sytá, měla ± ideální kombinaci stravy, ale aby jí
  zároveň zbylo co nejvíc volného času na rozvoj“): cena jídla v práci `foodCosts` (`economy.ts` –
  čd na kg obilí z dílů v osevu a sena z plánu seče – luštěniny od 9. 11. 2026 ne, platba jimi
  v `craft-buying.ts` stojí `grainPerKg × LEGUMES.energy`; ve vsi `villageFoodCosts`
  v husbandry.ts), kus za rok `headEconomy` (maso z mláďat, mléko × 0,85, práce vsi jen na seno
  a porážku; pasáci nic nestojí a plán je nepočítá – výrostci omezí stádo jen přes nosnost
  `winterTargets` s `herdingCoverage`); hladový výběr po kusech (do 9. 11. 2026 i luštěniny) podle práce mínus
  ušetřené obilí na kg bílkovin navíc proti obilí – napřed co práci šetří, vždy, v pořadí
  ovce → kozy → krávy → prasata (Martin: ovce napřed) do nosnosti a stropů stravy (dnes maso
  a mléko dohromady nejvýš celá potřeba energie – `sizeHerdsToNeed`, 18. 11. 2026); pak do
  potřeby × 1,1 (`BALANCE.proteinReserve`) nejlevnější (přežvýkavci
  v pořadí, prasata a luštěniny cenou), nad 88 % (`minProteinCoverage`) jen bílkoviny levnější
  než z obilí (dnes jen stádo v nosnosti – výběr zůstal v historii). Týž plán `balancedPlan`
  (zásoba luštěnin stádo nezmenší) řídí seč 25. 5. a otavu 1. 8. (`wantedWinterHerds`) i porážku
  1. 11. (plán luštěnin k osevu 1. 9. zrušen 9. 11. 2026); stádo v nosnosti plán nezmenšuje, na maso
     jde, co přeroste nosnost (diet.md – Chovné stádo podle potřeby; „Na maso jen to, co ves sní“
     zrušeno 18. 11. 2026 – Strava po vrstvách a porážka celý rok); stádo pod potřebou dá na
     maso navíc mláďata v pořadí prasata, krávy, kozy, ovce (`MEAT_ORDER`).
     **Nouzová porážka** (diet.md – Nouzová porážka, Martin 19. 10. 2026; `emergency-slaughter.ts`,
     `EMERGENCY_SLAUGHTER` v `rules*.ts`): v `eat` před jídlem dne, když výhled do sklizně nevychází
     (`dayMealInput` – týž vstup `eatDiet` jako jídlo dne), ves porazí zvířata navíc – prasata, kozy,
     krávy nad `breedingCows`, ovce nad `woolSheep`, chovný pár zůstane (`emergencySpare`); nejméně
     masa, se kterým výhled vyjde i s rezervou `reserveShare` (5 % potřeby do sklizně – půlení
     v `emergencySlaughterPlan`, mléko zabitých dojnic se odečte), nejvýš kolik pomůže maso, které
     ves do zkažení sní (výhled ho počítá nejvýš plnou potřebou za dny do konce masa). Maso přes
     `butcher` (uzení, zkažení 1. 9.), práce jako jiná porážka (`slaughterWork`, úloha `slaughter`),
     ryby do sklizně (`fishAheadEnergy`) jsou ve vstupu jednou, kronika `emergency-slaughter`
     (kusy), upozornění „Vesničané porazili 12 prasat navíc“ (`formatAnimals`). Prasata jen nad chovné
     prasnice (`emergencyPigFloor` – `EMERGENCY_SLAUGHTER.pigForestShare` 0,5 nosnosti lesa pro
     prasata jako ve `winterTargets`, aspoň chovný pár; Martin 19. 10. 2026). Letošní mláďata ne,
     kromě selat od 1. 9. (`pigletsSpared`, `EMERGENCY_SLAUGHTER.pigletsFromMonth`; Martin 19. 10.
     2026: „Ano ke všem návrhům“ – hladový podzim) – ta se počítají do prasat nad prasnicemi.
     **Porážka v zimě** (diet.md – Porážka v zimě, Martin 19. 10. 2026; `HERD_BREEDING`,
     `HERD_RETIREMENT` v `rules*.ts`, rešerše `research/2026-10-19-breeding-culling.md`): rodí všechny
     chovné samice (`LIVESTOCK.growth` = podíl samic × mláďata na samici – ovce +64 %, kozy +78 %,
     prasata +144 %, krávy +40 %), dojí se jen samice, které letos rodily (`dairyDams` /
     `villageDams` – dospělé kusy bez letošních mláďat × podíl samic; `dailyMilk`, `yearlyMilk`,
     `milkEnergyBetween` berou dojné samice). Porážka 1. 11. (`slaughter`): stádo přes zimu nejvýš
     `winterKeepTargets` – `winterTargets`, místo pro jarní mláďata podle výrostků příštího léta
     (`youngRoomTargets`, `nextSummerDay` 1. 7., `herderCapacity` z věku dnešních dětí – bez
     výrostků dospělý `HERDING.adultShare`), bez
     starých kusů (`retiringHeads`; ze stáda i s kusy, které léto už vzalo – `LivestockState.summerSlaughtered`,
     porážka ho smaže a čekající práci porážky převezme), chovné minimum `breedingFloor`
     vždy; staré a nad nosnost na maso vždy, stádo v nosnosti zůstane celé. Kusy na maso čekají přes
     zimu (`winterWait` – čerstvá spotřeba zimy `freshMeatPerDayKg` – celá potřeba energie, bez
     stropu – × 151 dní, napřed prasata v lese, pak krávy, ovce, kozy; co seno neuživí – čekající se
     porážejí rozložené na celou zimu, `waitingHayKg` –, hned do uzení) v `LivestockState.culling`
     (ve `herds`), `winterSlaughterDay` (husbandryDay) je porazí po dnech v pořadí kozy, ovce,
     krávy, prasata – denně díl `winterSlaughterTodayKg` (maso čekajících ÷ zbývající dny zimy, i
     zlomky kusů; diet.md – Strava po vrstvách a porážka celý rok, V zimě) do
     `VillageState.freshMeatKg` – jí se napřed (`DietInput.freshMeatKg`,
     `DietDay.shares.freshMeat`), co se nesní, se udí; 31. 3. zbytek do uzení. Seč 1. 6. počítá se
     senem čekajících (`winterWaitHayKg` ve `winterHayNeedKg`), kronika `slaughter` s `fresh`. Vstup
     porážky 1. 11. `winterInput` (husbandry.ts – `farmInput`, seno a sláma dnes). **Porážka v
     létě** (diet.md – Strava po vrstvách a porážka celý rok, V létě; `summer-slaughter.ts`, od
     jarních mláďat do podzimní porážky – `isSummerSlaughterSeason`): `summerSlaughterDay` (v jídle
     dne `eat` po práci, před nouzovou porážkou – počítá i dnešní ryby a oka) porazí jeden celý kus,
     když rodu vojvody (`hungerSplit` – skupina 0) na dnešek nestačí dnešní čerstvé maso, ostatní
     uzené (celé) a dnešní díl zásoby z porážky 1. 11. (`lordMeatShortKg`, `villageSlaughterShareKg`
     v diet.ts – D98 kolo 1; dřív celá zásoba uzeného; díl mimo hlad – díl do sklizně v hladu
     pozná až výhled jídla dne, D112); nejmenší druh, jehož kus chybějící maso
     pokryje, jinak největší
     (`summerSlaughterPlan`), jen z kusů na maso `summerSlaughterCandidates`: staré kusy (`retiringHeads`) a dospělé kusy nad
     stádo přes zimu, obojí ze stáda i s kusy, které léto už vzalo (`summerSlaughtered` – ty se
     odečtou, odhad se letní porážkou nezmenšuje), nad `winterKeepTargets` (`summerWinterInput`: vstup jako
     k porážce, seno podle plánu seče místo dnešní zásoby), od září i selata nad stádo přes zimu;
     nejvýš co by podzimní porážka vzala, nad `breedingFloor`. Maso do `freshMeatKg` (co rod nesní,
     sní ostatní, zbytek se vyudí), kůže `noteSlaughtered`, práce `addSlaughterWork` (udělá se další
     dny; nedodělek přejde do zimní porážky, 1. 11. ho dodělá s její prací); kronika ne. Odhad zimy (`summerWinterInput`) bere seno podle toho, co ves stihne posekat (`hayKg: Infinity`, na jaře je zásoba malá). `WinterInputSource` – vstup hotový, nebo až na požádání. Výhled do sklizně
     `freshMeatAheadEnergy(state, day, daysToHarvest, input, fishAheadEnergy, freshMeatKg)` –
     všechny parametry povinné (`baseMealInput` dá `state.freshMeatKg`, panel `nextDayDiet`
     zítřejší porážku): v zimě maso čekajících kusů (`winterFreshAheadEnergy`, nejvýš potřeba vsi do
     konce zimy – nouzová porážka ho přepočte bez kusů, které porazí z čekajících), v létě
     potřeba rodu × letní dny výhledu (do konce října) bez energie uzeného v zásobě
     (`villageMeatKg`), ryb do konce výhledu (`fishAheadEnergy` – týž odhad `fishAheadKg`, který
     jde do `DietInput.fishAheadEnergy`; od 18. 11. 2026, D97 – dřív celá potřeba rodu) a dnešního
     čerstvého masa (`freshMeatKg`, D98), nejvýš maso celých kusů na maso. Práce porážky a
     uzení celý rok, dokud nějaká čeká (`slaughterRemaining`, úloha `slaughter`) – i maso z lovu a
     dosloužilých zvířat (dřív jen v zimě a v nouzi); v pořadí práce dne za žní, lnem a nutnou sečí
     i otavou (`DAY_WORK_ORDER`, od 18. 11. 2026 – maso je k jídlu hned, nedodělaná práce jídlu ani
     uzení nebrání). Podíl pasáků pro odhad zimy (`farmInput`) je `winterHerdingCoverage` – ze
     stáda i s letními kusy (níž, Pasáci).
     **Oděv – vlna** (diet.md – Oděv; Martin 19. 10. 2026: „Ovce jsou hlavně kvůli vlně, aby se lidé
     mohli vůbec oblékat.“; `wool.ts`, `WOOL` v `rules*.ts`): ovce na vlnu `woolSheep` (dospělý 1,6 kg,
     dítě 0,8 kg ÷ 0,8 kg z ovce) jsou spodní hranicí ovcí – `minSheep` ve `farmInput` →
     `winterTargets` (pastva a seno: voli, ovce na vlnu, krávy `minCows`, …; pasáci napřed ovce na
     vlnu – `watchedShares`) i `sizeHerdsToNeed`, maso navíc z mláďat je nebere; osadníci nové vsi
     `foundingLivestock` a seno na první zimu (`foundVillage` – `winterHayKg`). Vlna není
     zásoba – porážka zapíše podíl oděvu `LivestockState.wool` (`recordWool`, kronika `wool-short`,
     upozornění „Chybí vlna na oděv“ pod `WOOL.noticeBelow`), štěstí `HappinessFactors.wool` až −6 (`woolUnhappiness`); vsi
     bez zápisu (dřívější) beze změny do porážky 1. 11. Práce na vlně je v `DOMESTIC` (přerozdělení). Zimní úhyn 1. 3. (do 24. 10. 2026 – nahradila ho `hayShortSlaughter`;
     pod polovinou přídělu `herdHayCoverage`, chovný pár přežil, kronika
     `herd-starved`). **Pasáci** (`herding.ts`, `HERDING`): plný pasák 40 krav (i voli), 100 ovcí či
     koz, 50 prasat, výrostek 7–13 let `childShare` 40 %; **pasou výrostci** (`isYoungster`,
     mimo práci vsi; starší ne – Martin 19. 10. 2026: „Když bude ve vsi málo vhodných
     dětí na pasení, tak to omezí i velikost stád.“); `herdingDay` – kolik výrostků dnes pase;
     **dospělý pasák** (diet.md – Pasáci, Dospělý pasák, od 2. 11. 2026): `adultHerding(state, day,
oxen)` – jen ve vsi bez výrostků (`youngsterCount` 0), potřeba nejvýš `HERDING.adultShare` (0,4)
     plných pasáků = člověkodní; `work` (simulate-work.ts) ji dá jako úlohu dne `herding` (`end`
     Infinity, `tie` 4, `rank` 3 – za polními úlohami, nutnou sečí a hlídkou, před stavbami),
     odvedená práce jde do `recordHerding(state, herding, adult)`; `labor-report.ts` ji zapíše jako
     činnost `herding` (web: `herderCount`, `herderKinds` – dospělý u stáda). Nový stav není – platí
     od dalšího dne. Přežvýkavci duben–říjen, prasata celý rok; `recordHerding` sčítá `LivestockState.herding` od
     porážky do porážky, `herdingCoverage` jde do `pastureGrazing` a pastvy; `LaborDay.herders`
     (výrostci u stád) → `SceneLabor.herders` → `herderKinds` ve `villager-plan-cast.ts`. Kusy
     z letní porážky (`summerSlaughtered`) jako by žily: `herdingDay` vrátí `HerdingDay.summer`
     (jejich potřeba, co by uhlídali výrostci, kteří dnes nepásli, a co by navíc pásl dospělý ve vsi
     bez výrostků – do `adultShare` i s dnešním stádem), `recordHerding` je sčítá zvlášť
     (`LivestockState.herding.summer`, dospělý stejným dílem, jaký ves dala) a odhad zimy
     (`farmInput` → `winterTargets` přes `winterKeepTargets`) bere `winterHerdingCoverage` – podíl ze
     stáda i s letními kusy, stejný pohled jako `winterKeepTargets` (18. 11. 2026; dřív podíl
     dnešního stáda × stádo i s letními kusy – přes zimu o 15–25 % víc koz při podílu < 1). Porážka
     a uzení: v zimě hned za výmlatem na jídlo, v létě za žní a sečí (přes zimu po dnech).
     Louka a les do 600 m pro pastvu jsou z krajiny ve stavu
     (`LivestockState.land`) – doplní je `withLivestockLand` (založení vsi i migrace v
     `updateVillage`); bez nich výchozí `LIVESTOCK.defaultLand`. Den hospodářství `husbandryDay`
     (`husbandry.ts`) běží před plánem osevu: ztráty stád a seno ve stohu, ohrady a zimní úhyn,
     mláďata, zkažené staré seno a plán seče, zkažené maso, porážka, zimní seno.

- **Ohrada, spřežení a orba rádlem** ([oxen.md](../design/oxen.md), `oxen.ts`, `plough.ts`,
  `hay.ts`): ohrada (`BuildKind` `'pen'`, `penSquaresFromCells` / `checkPenPlacement` po
  čtvercích, `foundPen`, use-case `placePen` s `species` a `cells`) – **ohrady podle druhu**
  (oxen.md – Ohrady podle druhu; Martin 19. 10. 2026: „Zvířata je potřeba na noc zavírat do ohrad.
  Každý druh zvířete by měl mít vlastní ohradu, ať se nemíchají. … má to být ohrada, ne výběh.“;
  `pens.ts`): `Pen.species` (`PenSpecies` – `sheep`, `goat`, `pig`, `cattle`, `team`; starší
  ohrady převede `withPenSpecies` v `updateVillage` i na začátku `advanceVillage` – se spřežením
  nebo výcvikem `team`, jinak `cattle`), první čtverec `cell` / `x` / `z` (přístřešek) a další
  `Pen.extraSquares` (`PenSquare`, rozšíření ve stavbě s `constructionId` – `finishPen(…, c.id)`),
  nejvýš `PEN_SQUARES.max` (4) souvislé stranou; čtverce navazující na ohradu téhož druhu ve
  stejné mřížce ji rozšíří (`touchingPens`), na dvě navázat nejde; cena po čtvercích (40 čd
  a 6 stromů na čtverec, z toho plot polovina práce a 4 stromy jen za nové vnější strany –
  `penLaborManDays(…, squares, fenceSides)`, `penTrees`, `newFenceSides`; plot 1,5 m uvnitř čtverce,
  mezi sousedními ohradami ulička 3 m – oxen.md, Plot ohrady podle délky; vozová síť `cartGrid`
  blokuje jen buňky uvnitř plotu, `fencedCells` v `paths/network-grid.ts`). Místa `PEN_PLACES_PER_SQUARE` (ovce 130,
  kozy 100, prasata 80, krávy 45) a u domů `HOMESTEAD_HERD` v `rules*.ts`; `penCapacity` (bez opuštěných ohrad),
  `penOccupancy`, `herdRoom`; panel ohrady ukáže místa všech ohrad druhu / potřebu stáda
  (`herdPlaces` v husbandry.ts → `VillageSummary.herdPlaces` → `VillagePen.herdPlaces`, červeně
  když chybí – Martin 20. 10. 2026); **roční odklad** – místa omezí stádo až od
  `LivestockState.pensFromDay` (`pensLimitHerds`; nová ves rok po založení – `foundVillage`, starší
  ves rok od načtení – `withPenGrace(state, today)` jen v `updateVillage`, `PEN_GRACE`), upozornění
  `herdsOverRoom` platí i během odkladu; výcvik jen v ohradě spřežení (`oxPens`). Stavba se dřevem jako obydlí. **Výcvik spřežení začne sám** (Martin:
  „ve chvíli, kdy mají vesničané k dispozici cokoliv, co jim ulehčí práci – zde
  rádlo a voly – začnou to automaticky používat“ – princip pro celou hru, oxen.md – Spřežení):
  `trainTeamsWhenReady` v `husbandryDay` (po mláďatech 1. 4.) každý den, kdy `oxenTraining` vrátí
  plán, ne důvod – ohrada stojí, nic se necvičí, spřežení není nebo je v posledních 2 letech služby,
  aspoň 3 krávy, dřevo na rádlo, v zimě seno volům i telatům do
  konce března (`hayWinterDaysLeft`) – vezme 2 telata ze stáda a postaví rádlo (stavba `'ard'`
  ze společné práce); po 2 letech `Pen.team`, po 10 letech na maso; druhé spřežení = druhá ohrada.
  Hráč výcvik nezadává (akce, use-case i tlačítko zmizely). Seno `VillageState.hay` (seč 1. 6. z úhoru ve
  fázi louky a přirozených luk do 600 m od obydlí – `planMowing` s potřebou `winterHayNeedKg`
  (zimní stádo podle potřeby `wantedWinterHerds` + voli ohrad, se ztrátou do zkrmení
  `PLAN_HAY_KEEP`), práce `HAY_WORK_PER_HA` meze 15 → 10 čd/ha
  (`hayWorkPerHa`), dávky `HAY.dailyKg` kráva 5, vůl 6, ovce a koza 1 kg, stoh 10 %/rok (`rotHay`),
  zbytek loňského k 1. 6. shnije (`spoilOldHay`) – oxen.md, Seno, Martin 19. 10. 2026;
  `HayMowing.squares`,
  od nejbližší po pěšinách a pevných cestách (`partWalkDistance`, přirozené louky
  `walkDistancesTo` z `paths/village.ts` přes `walking.ts` – měří se jen louky v dosahu podle
  `FASTEST_WALK_SHARE`), jen kolik je třeba; pěšina k sečeným loukám – `PathVillage.hayMeadows`
  a práce `meadow`; sezónní úloha `mow`, vzhled políček `hayMeadowLooks`; zimní krmení `feedHay` –
  voli první, krávy, ovce a kozy poměrně; pokrytí volů `oxenHayCoverage` a stáda
  `herdHayCoverage` k 1. 3.). **Orba – jen rádlo** (oxen.md – Jen rádlo; Martin 19. 10. 2026:
  „Pokud je k dispozici rádlo, kopání motykou úplně vynech.“): plán s vycvičeným spřežením
  (`FarmSeason.ard`) orá všechny díly všech plodin (`CropWork.plough` – `partIds` = díly plodiny,
  `required.dig` 0, i prázdná plodina orbu má, ať přidané díly orá – `addToCropWork` podle
  `work.plough`; díly přibývají po dávkách čela – s dílem na řadě další díly jeho pásu
  z rozvržení dílů výběru téže plodiny a téže skupiny přílohové soustavy (`joinBands` –
  `sowingGroup`, nouzové přílohy zvlášť) v `seasonSelection` po pořadí stadia (`FallowRank`, fallow-order.ts), každý díl pásu jen s místem
  na čele (`partRoom` – díl s klučením stačí místo u lidí, jinak `frontRoom`; fields.md – Čelo práce po zdrojích), od dílu na řadě podél brázdy a zpět (`bandFrom`; D101 19. 11. 2026 – dřív celý
  pás z celého výběru plodiny a místo jen u prvního dílu, oxen.md – Díly po dávkách), nezačaté
  pásy se s dávkou rozvrhnou znovu `relayUntouchedBands` v `plough-trip.ts`; díly po pásech –
  brázda jako najednou, test `plough-blocks.test.ts`, Orba po dávkách dílů a Pás při přibírání
  jen ze stejné skupiny); drn (`hasSod` – příloh ve fázi louky, louka založená rádlem `FieldPart.sod`)
  `PLOUGH_SOD_FACTOR` (2,5×) práce a ve váze orby (`PloughWork.sodIds`), křoviny a mladý les
  vrácení ručně a pak běžná orba. Založení louky vsí se spřežením jen za překážky
  (`partFoundingCost(…, ard)`, díl dostane `sod`, bez překážek hotový hned – `foundPart` v `build`;
  u kurzoru `PlacementVillage.ploughTeam`). Co nezorají, se nezaseje (setí za `tilledShare`);
  nutné díly přibývají, jen když se vejdou do čela práce i spřežení (`workFront`). Úloha `plough`
  v oknech kopání, nejvýš `ploughCapacityPerDay` (slabí voli po zimě `team.weak` od 1. 3.; `teamDays`)
  – orba plánu se ráno převede na totéž pokrytí nástroji (`seasonPloughAtTools` – village-fields.md,
  Orba při dnešním pokrytí nástroji). Ztráta posledního spřežení:
  `finishSeasonByHoe` → `ploughToHoe` – letošní práci všech plodin dokončí motyka
  (kopání s hotovým podílem, kam došla orba); opačně `springToPlough` (core/simulate-plan.ts, den po dni v `seasonJoins`): jař se v lednu až dubnu přepne z kopání na orbu, jakmile je pár s rádlem – díly už v plánu zůstanou kopané (`PloughWork.digWeight`, smíšený plán), nové se orají (návrh Clauda 14. 12. 2026). Starší
  plán s částí kopanou motykou doběhne (`digWeight`). **Co nejdelší brázda** (oxen.md; Martin 19. 10. 2026): `plough-blocks.ts` – `ploughLayout` rozloží díly plodiny na bloky (sousední díly
  pole) a pásy podél osy bloku (`furrowAxis` – delší průměrná brázda, Martin: i sever – jih;
  ve scéně textury a koruna dílu orby podél brázdy – `DecalPiece.rows`), bloky od
  nejbližšího, pásy napříč od vsi (`sweep`), U rameno po rameni; `CropWork.partIds` ve vsi s orbou
  v pořadí orby, `PloughWork.bands` (`PloughBand` – díly, osa, směr, blok). Díly pásu mají ve
  `field-progress` úsek celého pásu (`bandSpans`, `PartSpan.share` – podíl dílu; orba i setí),
  `PartView.furrow` → `SceneFieldPart.furrow`. Výkon `furrowEfficiency` (L / (L + v·t), `FURROW`)
  a cesta k bloku `plough-trip.ts` (`ploughDayFactor` – pás na čele orby, cesta jen tam
  `travelShare`, `TEAM_TRAVEL`) násobí denní kapacitu v `fieldTasks`; plán osevu
  `plannedFurrowEfficiency`. **Spřežení zůstane na poli** (oxen.md, 24. 10. 2026):
  `PloughWork.trip` (`PloughTrip` – blok, `arrived` den a odkud, `home` den návratu) – cestu dne
  určí `ploughDayFactor` jednou (`PloughTravels`, ze stavu ráno: výjezd vozovou sítí
  `villageCartRoutes` z ohrady, přesun od konce bloku `villageCartRoutes(…, from)`, u bloku nic),
  večer `settlePloughTeams` (v `work`) zapíše příjezd, jen když plodina dnes
  orala, a návrat (zoráno potřebné a nutné díly plodiny nečekají na čelo – `waiting` ze
  `seasonDay`; okno zítra neběží; ves bez párů). `ploughTeamsAfield` ráno:
  vozy nemají páry (`cartFleetToday`) a voda ráno jen v den výjezdu.
  Postup po dílech zná úlohu `plough`
  (`field-progress.ts`), rozdělení práce posílá činnosti `plough`, `mow`, `slaughter`, `pen`.

- **Ohrada volů a kolik volů a vozů ves chce** ([oxen.md](../design/oxen.md) – Ohrada volů,
  voli po kusech a potah, Kolik volů ves chce; [wagons.md](../design/wagons.md) – Kolik vozů ves
  chce; Martin 20. 10. 2026: „Ať to funguje jako se stády - ohrada pro voly udrží určitý počet
  spřežení a když bude vesnice potřebovat víc vozů, ohrada se musí zvětšit.“): ohrada spřežení je
  ohrada volů (druh `team`, hráč „Ohrada volů“ / „Voli“), voli po kusech `Pen.oxen` (`Ox.trainedDay`
  – výcvik 2 roky, služba 10 let), 6 volů na čtverec (`PEN_PLACES_PER_SQUARE.team`, `oxPlaces`),
  rádla `VillageState.ards`, potah `DRAFT_OXEN` (rádlo 2, čtyřkolák 2, dvoukolák 1); páry s rádlem
  `ableTeams` / `ploughPairsHome`, výcvik `oxenTraining` / `trainTeamsWhenReady` k cíli `OxenGoal`
  (`oxenTrainingTarget`, páry, telata jen nad `breedingCows` – `calvesForTraining`; páry k rádlům, které ves chce, mají přednost i bez rádla – návrh Clauda 14. 12. 2026, veřejně
  `trainableCalves` pro seno; krávy navíc na telata
  `oxenCalvesWanted` v `minCows`), převod starých vsí `withOxen` (spřežení = 2 voli, výcvik = 2 telata – čtení
  přes `oxenOf` funguje i bez převodu). `draft.ts`: páry k rádlům k 1. 9. (potřeba `DraftState.ploughNeed` – kolik párů
  ves obslouží lidmi, `staffedPloughPairs` – dospělí v práci dne (`laborPerDay`) ÷
  `OXEN.crewPerPair`, nejméně 1, bez stropu; ves se správcem (`steward.on`) – díly na řadě nerozhodují, ves bez správce `ploughPairsForRotation` (`simulate-plan.ts`: nejméně párů na díly na řadě, nejvýš `staffedPloughPairs`) – D114, Martin 22. 11. 2026, oxen.md – Kolik volů ves chce, Páry k rádlům podle lidí; volá `startSeason` v `simulate-plan.ts`; páry `ploughPairs` –
  `nextPloughPairs` je zvýší hned na potřebu (Martin 27. 10. 2026), sníží jen po dvou plánech
  níž), rok vozů
  (`DraftState.demand.days` – každý den `CartDemandDay`: dnešní nošení podél pevných cest
  a jinam, úspory jízd dvoukoláku pro uhlí, rudu, hlínu a vodu, den orby; řada čtyřkoláků výprav
  `'four-wheel'` – po konci výprav k sousedům (markets.md – Pravidla 1) ji nic nepřičítá, starší rok
  ji nese dál; `addCartDemand`; 1. 11. `closeCartYear` → `lastYear`
  = tabulka úspor `CartYear` – `base[dvoukoláky][čtyřkoláky]`, ve dny orby `plough[…][…][voli]`,
  den `cartDayValue` – s cenou vola `oxYearCost`; rok uložený dřív s úsporami k-tých vozů se čte
  dál), volba `chooseCarts` (úspora mínus cena vozu na 10 let
  a volů navíc, v místech ohrad) → `draftChoice`, `cartTargets`, `missingCart`, `wantedOxen`
  (víc z párů a volů vozů – voli se sdílí), upozornění `oxenOverRoom` („Voli se nevejdou do
  ohrady“), krávy `oxenCows`. Web: `VillageView.oxen` (`VillageOxen`), panel ohrady volů (ikona
  `resources/ard.png`), `SceneVillage.ploughPairs`. **Čtyřkolák po louce a strništi kamkoli**
  (wagons.md – Co se vozí a na čem; Martin 20. 10. 2026: „Po strništích a loukách může
  libovolně“ – dřív jen po pevných cestách; `CartRoutesInput.fourWheel` z `villageCartRoutes` pro
  `four-wheel` – jako dvoukolák, širší oblouk, zakládaný díl objede; uložené dosahy čtyřkoláku
  starší vsi jednou zahodí `withFourWheelReach`, příznak `DraftState.fourWheelOffRoad`) a **levnější vůz pro
  každou práci**: flotila dne `CartFleet` (`cartFleetToday`, `fleetCarts`, `takeCart`) – svoz
  snopů, sena, jablek a klád `fleetHaulPlan` (čtyřkoláky napřed, kam dojedou – dosah `cartReach4`
  u úloh, `HaulPlan.four` / `fourWork`, `LaborShare.fourWheel`), uhlí a vodu veze levnější vůz
  (`kilnCartOffer(…, kind)`, `CharcoalKiln.cart4`, `waterCartPlan(…, kind)`,
  `VillageState.waterCart4`), ruda, hlína a osivo dvoukolák.

- **Spřežení volů s rádlem** (oxen.md – Spřežení postupuje s orbou; Martin 19. 10. 2026,
  podrobnosti návrh Clauda): ve vsi orá na čele orby – `plough-front.ts` (`ploughFront`, čisté
  funkce bez Babylonu): díl s čárou práce z fronty `SceneLaborShare.parts` podílu `plough` (bez fronty odhad
  jako u kopání – `workedParts`), na něm **pruh u čáry práce** ve stejném rámci jako obtisk
  (`workFrame`, `workSteps` – řady podél `rowDirection`, napříč od vsi; `frontStrip`: končí na
  čáře, nejvýš 4 řady zpět, aspoň 2 – `ploughedTo`, `stripRows`, řady po 2,5 m). Jen čelo dne,
  ne všechny dnešní díly (0,3 ha ≈ 13 čtverců za ≈ 86 s by voly hnalo 13× rychleji). Kolik párů
  s rádlem doma (`SceneVillage.ploughPairs`), tolik spřežení (`ploughTeamCount`; páry jen z volů,
  kteří netáhnou vůz – `draftTeamsToday`, v ohradě stojí zbytek – `penHerds(…, oxenOut)`): každé na jiném dílu fronty, kam jeho dráha i se
  souvratěmi nesahá (obdélníky `footprint`, `overlaps`), jinak dvě na jednom dílu v půlkách
  (`SHARED_STRIP_M`, stejná dráha posunutá napříč – v zákrytu), kdo se nevejde, zůstane v ohradě
  (`penHerds(village, oxenOut)`). Natočené pole v osách mřížky (`rowDirection` natočených dílů).
  Další den (nová dráha – `PloughTeams.setPaths(paths, nowMs)`) spřežení **dojde pěšky**:
  `transitTrack` (rovně ≈ 1 m/s – `TRANSIT_SPEED_M_S`, rádlo nahoře, natočení na začátku a konci,
  čas příchodu dopočítaný, ať naváže bez skoku; nad `TRANSIT_M.max` 60 m skok), póza `trackPose`;
  jen když animace běží (`liveAt`), při omezeném pohybu stálá póza na novém místě; obal pro ořez
  záběrem stálý přes celé dráhy i přechody (`updateBounds`). V kulatém rohu pole (Kulaté rohy)
  končí řady na oblouku (`PloughField.corners`, `rowExtent`) a radlice se zvedá (`outsideSquare`).
  **Orba za herní den – LADICÍ** (oxen.md; Martin 19. 10. 2026: „aby spřežení projelo opravdu
  všechna obdělávaná políčka a nechávalo za sebou brázdu“): přepínač `PLOUGH_DAY_DEBUG`
  v `plough-day.ts` (false = skutečné tempo, jen čelo dne). Jádro dává k orbě v rozdělení práce
  `progress` (ráno a večer na dílu – `partsWorked` vrací `from` / `to`) a zoraný díl rádlem nese
  `before`; `dayStints` (pruhy po pruzích obtisku; sousední díly pásu se stejným postupem jeden
  pruh přes celý pás – `bandCandidates`, `PloughField.length`, `DayStint.partIds`), `splitStints`
  (souvislé kusy fronty mezi spřežení), `startOfDayVillage` (pole na začátku dne); trasa
  `ploughRoute` (cesty dne `SceneVillage.ploughLegs` ze `scenePloughLegs` – z `PloughWork.trip`
  jádra, vozová síť: `out` výjezd z ohrady nebo přesun od konce bloku jen v den příjezdu,
  `home` návrat do ohrady jen v den návratu, `stand` – den bez orby, spřežení na poli stojí na
  čele (`ploughFrontBand`); jinak jen pruhy dne za celý den – pomaleji; řady všech pruhů
  s obraty, přesuny se zvednutým rádlem), `RouteTrack` (od příchodu plánu do konce
  herního dne – okno z hodin světa, `realTimeOf`, nebo `VillageRenderer.setPloughClock`),
  `routePose`, brázda `routeFurrows` (pásy řad, kudy radlice projela – čistá funkce času)
  → `FieldRenderer.setFurrows` (obtisk `village-field-furrow-<id>` s krytím pole po poli,
  průchodu a směru textury, v `animateOxen`); `PloughTeams.setRoutes` / `furrows`. **Orba
  rádlem křížem** (oxen.md – Orba rádlem křížem; práce orby v jádru beze změny): `dayStints` dá
  za každým pruhem i jeho druhý průchod napříč (`crossField` – pruh jako `PloughField` s řadami
  napříč po `PLOUGH_ROW_M`, přes cestu `roadPieces`; `RouteStint.cross`), `splitStints` ho nechá
  spřežení, které pruh zoralo napoprvé; řada, kterou oblouk kulatého rohu ubral celou, se
  vynechá (`stintRows`). Brázdy druhého průchodu (`FurrowBand.cross`) leží napříč přes zoranou
  zem s krytím `CROSS_FURROW_ALPHA`, textura podél `furrowRows` – stejně jako vrstva křížem na
  obtisku zorané země (village-fields.md), na konci dne splynou s polem. Smyčka u čela
  (`PLOUGH_DAY_DEBUG` = false – `ploughPath`) orá dál jedním směrem. Jen s animací (`VillageContext.animated`
  – při omezeném pohybu konec dne a čelo jako dřív). Ukázka **Orání** na `/dev/buildings`: tři
  čtverce, vlastní `VillageRenderer` (`ploughDemo`) s polem a orbou dne ukázky (40 s –
  `showcasePloughDay`, `showcasePloughWindow`, díly a `progress` jako od jádra – `showcasePlough`),
  tři čtverce jsou jeden pás (`furrow`) – orba postoupí za den napříč o 3/8 čtverce plochy. Voli a oráč z `people_from_0ad.py` s `tools/blender/plough-team.json` – vůl
  `cattle_male_c` (srst přebarvená, maska srsti), oráč = muž s klipy `plough` (předklon + ruce
  dvoukloubovou IK na rukojeti, „pose“ v JSON) a `lead` (honáček s provazem); rádlo, jho, oj
  a provaz `tools/blender/plough.py` (malý atlas vyříznutý z atlasu obydlí). Rozestavění
  a pohyb `plough-team.ts` (čisté funkce času: dráha přes čtverec nebo jeho pruh – `PloughField`
  `from` / `to` / `across…`, řady, obraty na souvrati, návrat; rádlo za jhem na tětivě oje, na
  souvrati nadzvednuté, oráč u rukojeti – `composePose`), kreslení
  `plough-team-renderer.ts` (VAT jako lidé + pevné díly v instancích). Rozměry rádla a jha musí
  sedět s `TEAM_PARTS` (hlídá test).

- **Vozy se spřežením** ([docs/design/wagons.md](../design/wagons.md) – modely fáze 3a, ve vsi
  fáze 3; ukázka **Vozy** na `/dev/buildings`): dvoukolák a čtyřkolák z 0 A.D. převádí
  `tools/blender/wagons_from_0ad.py` (vlastní parser skinovaného COLLADA, model rozdělený podle
  kostí, koňský postroj pryč, vlastní oj ke jhu – dvoukolák oplení a jednoduché jho `wagon2-yoke`
  pro jednoho vola, `composeDraft(…, 1)`, `CartPose.team` –, náklad modelovaný ve skriptu) do
  `public/models/wagons/wagons.glb` – díly `wagon2-body`, `wagon4-body`, `wagon4-front` (předek na
  čepu), `wagon4-pole`, `wagon-wheel` (levé kolo, pravé = otočené o 180°) a náklad
  `wagon{2,4}-{hay,sheaves,logs,goods,water,ore,clay,apples,stone}` (voda = stojící sudy s víkem
  a provazem; kámen = nízká vrstva hranatých kamenů na drti – 400 kg ≈ 0,16 m³, dvě šedé oblasti
  atlasu jen v dosud prázdných blocích JPEG, ostatní díly beze změny). **Kola se
  točí maticí instance podle ujeté dráhy, ne VAT**
  (animace 0 A.D. jen točí kosti kol; VAT by se s jízdou po terénu nesešla a postava s kostrou má
  ve WebGPU vyčerpaných 8 vertex bufferů). Pohyb `cart-layout.ts` (čisté funkce, testy):
  `cartRoute` (lomená čára → úseky a oblouky jako dráha rádla, rohy zaoblené `turnRadius`,
  uzavřená / otevřená), `routeAt`, `cartPose(track, t, out, ground)` – jho na trase (`composeDraft`
  v `plough-team.ts`: voli, jho a honák s provazem jako u rádla, u vozu dospělý
  `CART_PARTS.drover`), dvoukolák = náprava na tětivě oje za jhem a korba naklopená tak, aby špička
  oje ležela pod jhem, čtyřkolák = přední náprava za jhem (`yokeReach`), zadní po rozvoru, korba na
  obou (sklon a náklon podle terénu pod koly), předek natočený ke jhu, oj od špičky rozvory ke jhu;
  dráha kola = dráha osy ± polovina rozchodu × změna směru (vnější kolo v oblouku víc). Rozměry
  `CART_PARTS` musí sedět s modely (test čte obaly dílů z GLB). Kreslení `cart-renderer.ts`
  (`CartRenderer.setCarts(tracks)` / `animate` – voli a honák VAT z `plough/`, jho a provaz
  z `ard.glb`, díly vozů v instancích, měkké stíny; skrytý díl – náklad prázdného vozu, voli
  stojícího – nulová matice). Druhy vozů jako v jádru (`two-wheel`, `four-wheel`). **Ve vsi**
  (`village-carts.ts`, čisté funkce, testy): `villageCartPlans` z `SceneVillage.carts` – vůz s trasou
  dne jede tam a zpět (`CartShuttle`: `shuttleRoute` – osa tam, smyčka obratiště za cílem
  `CART_TURN_M`, zpět, smyčka u ohrady jako uzavřená trasa; `shuttleAt` – prázdný tam, u cíle
  nakládá, plný zpět, u ohrady skládá – snopy s hotovým humnem plné k humnu, tam skládá, prázdný
  k ohradě: `viaRoute`, `dropM` – scene-village.md, Humno ve scéně; všechny jízdy včetně svozu
  dokola tempem volů `CART_SPEED_M_S` ve skutečném čase, zastávky `CART_STOP_S` 20 s – za herní den
  se stihne, kolik se stihne (villagers.md – Činnosti od začátku do konce; dřív svoz v okně herního
  dne až 4 m/s); výprava naložená tam i zpět; **vůz s kamenem** (náklad `stone`, fortifications.md –
  Kámen, Nošení kamene a vůz) jede po trase od stavby k lomu – prázdný k lomu, nakládá na konci
  trasy (`shuttleRoute(…, stopAtEnd)`, odnášeč nosí k vozu – `stoneCartLoadSpot`), plný zpět a skládá
  u hromady kamene stavby, ne od ohrady – cíl a trasa scene-village.md, Lom), vůz bez jízdy stojí u ohrady (`CartParked`,
  `parkedCartSpot`, `parkedCartPose` – dvoukolák na oji, bez volů). `cartPlanPose` = póza podle
  plánu (`poseOnRoute`). `VillageRenderer.updateCarts` (klíč z vozů, okna dne a ohrad) a
  `animateOxen`; voli táhnou buď vůz, nebo rádlo – `draftTeamsToday` (orba jen se spřežením, které
  nevozí), `penHerds` bez volů na cestě; honák jde s vozem (`villager-plan.ts`, `villager-plan-folk.ts` – haul bez honáků).
  Panel cesty: vyšlapaná s vozy je **Vyježděná cesta** (Vozová síť a vyjeté cesty níž). `/dev/landscape`
  **Vozy ve svahu** – vůz stojí, pak dvoukolák a čtyřkolák vozí snopy po vyjeté cestě
  (`LandscapeScene.setWorkDayClock` – den ukázky 86 s).

- **Ohrada s přístřeškem** ([oxen.md](../design/oxen.md); ve vsi `SceneVillage.pens` –
  `ScenePen.species`, `extraSquares` (`pending` – rozšíření ve stavbě, jen vytyčené), `night`
  (kolik zvířat v noci stojí – pro den a noc), `scenePenSquares`, `scenePenSpecies`;
  `village-pens.ts` ve `VillageRenderer`: fáze podle `progress`, branka k nejbližšímu obydlí
  (vchod z jádra – `penSquaresEntrance`, `penGateToward`; paths.md – Vchody; plot po obrysu všech
  čtverců odsazený dovnitř – `penLayout(square, facing, extra)`, `PenLayout.outline` /
  `fenceRects` / `squares`, přístřešek v prvním čtverci zády a bokem k vnějšímu plotu –
  `shelterAxes`, místa pro zvířata ve všech čtvercích, `penAnimalsFor` zná i ovce, kozy
  a prasata – kreslí je den a noc, `PenAnimals` jen voly a krávy),
  zvířata `penAnimalsFor` na místa `spots` – voli spřežení (v den orby na poli), telata ve
  výcviku menší, v zimě krávy; výběr `{ kind: 'pen' }`, panel se stářím spřežení a průběhem
  výcviku (bez tlačítka – cvičí se samo);
  ukázka **Ohrada** na `/dev/buildings`): přístřešek s pultovou doškovou střechou, jesle,
  žlab a branka ze žerdí z `tools/blender/pen.py` (`models/pen/pen.glb`, díly staveniště
  `pen-construction.glb` „ohrada-…“; materiál `…-low` = jen poprašek sněhu – pod střechou
  nesněží), plot je sdílený pletený plot (`PEN_FENCE`), stoh = kupka z polí – velký podle
  zásoby sena (`PenView.hay`, village-fields.md – Odvoz sena na stoh). Rozmístění,
  fáze stavby a póza zvířat `pen-layout.ts` (čisté funkce, testy – branka na straně ke vsi,
  přístřešek v zadním rohu naproti; `SHELTER_M` musí sedět s rozměry v `pen.py`), kreslení
  `pen-renderer.ts`, voli (VAT klip `idle`) a kráva `pen-animals.ts`. Na stránce přepínač **Zima**.
  **Rozpad opuštěné ohrady** (abandonment.md): `PenView.condition` → `penDecayParts` (sešlá:
  vybledlé děravé došky s mechem, prázdné jesle, žlab bez vody; propadlá: prověšená střecha,
  spadlá branka; rozpadlá: sloupy a krokve) z `models/pen/pen-decay.glb` (`pen.py`, pátý
  argument `decay`; místo dílu `penDecayPlace`), bláto mizí (`PEN_MUD_BY_STAGE`), stoh jen
  u celé, plot `decayFence`.

- **Ohrada koní ve scéně** ([horses.md](../design/horses.md) – Ve scéně): `ScenePen.species 'horse'`,
  `ScenePen.horses` (`id`, `kind` z `horseKind`, `riderId`; plní `scenePens`). `penLayout(..., species)`:
  vyšší plot `PEN_FENCE_HORSE` (≈ 1,4 m; `PenLayout.fenceStyle`, `penFenceStage` ho bere z rozložení),
  4 místa na čtverec (`horseSpotKept`: žlab, jesle, pastva + 1; v dalších čtvercích rohy mřížky);
  přístřešek, jesle a žlab z `pen.glb` beze změny (varianta `pen-horse` v `pen.py` není).
  `PenHerd.horses` – klisny a jezdečtí koně po jednom na místo, hříbě vedle klisny bez místa
  (`horseAnimalsFor`); `penHerds` dá do ohrady jen koně, kteří se dnes nepasou.
- **Panel ohrady a slepice v UI** (issue #3): panel ukazuje jen druh ohrady (`penHerd` v
  `selection-details.ts`), `LivestockSummary.chickens` zůstává v datech (scéna, vejce), ale
  žádné rozhraní ho nezobrazuje.

- **Ohrada koní a koně po kusech** (horses.md, issue #5): `PenSpecies` + `'horse'`, `Pen.horses?:
Horse[]` (`id`, `bornDay`, `sex`, `training`, `riderId?`). `horses.ts` – `horsePens`,
  `villageHorses`, `horseKind` (hříbě do roku / klisna / jezdecký samec), `horsePlaces` (4 na hotový
  čtverec, `PEN_PLACES_PER_SQUARE.horse`), `horsesInPlaces` (hříbě do roku místo nezabírá). Cena čtverce
  50 čd a 8 stromů (`PEN_BY_SPECIES.horse`; `penBuildLabor` / `penLaborManDays` / `penTrees` berou
  druh, rozšíření bere druh cílové ohrady), plot podle délky beze změny (`PEN_FENCE`).
  `penOccupancy` počítá koně ohrady (chátrání `abandonment.ts` beze změny – prázdná ohrada chátrá).
  Číslo `HORSES` v `rules-livestock.ts`.
- **Péče a krmení koní** (horses.md – Péče, Krmení; issue #5): péče 0,1 čd na koně denně
  (`horseCareLabor`, hříbě do roka nic) jde z práce vsi hned za denním minimem (`allocateDay` –
  `horseCare`); pokrytí 0–1 v `state.horsesCaredToday` (chybí = ves bez koní). Obilí –
  `feedHorseGrain` (`horse-feed.ts`) na konci `eat()`: jezdečtí koně (samci od 3 let,
  `isGrainHorse`, `horseGrainToday`) dostanou 1,5 kg jen, když ves nešetří a obilí navíc do sklizně
  (`DietResult.grainSpareKg`) vystačí i jim; po dni bez obilí až s rezervou `grainResumeDays`
  (hystereze). `state.horsesFed` (chybí = bez koní). Seno – `horseHayDailyKg` (hříbě 3 / 5, kůň 6,
  jezdecký bez obilí 7), `feedHay(…, horsesKg)` voli → koně → stádo, `winter.horsesNeedKg` /
  `horsesEatenKg` jen ves s koňmi; `horsesHayCoverage`, `herdHayCoverage` odečte březen koní;
  včas `horsesHaySlaughter` (`horse-feed.ts`; `husbandryDay` před `hayShortSlaughter`: výhled pokrytí
  sena do 1. 4. a tytéž kusy, které by 1. 3. uhynuly, hned porazí – `HORSES.meatKg` 160 kg do
  `butcher`, kronika `horse-retired` s důvodem `hay`), 1. 3. `horsesWinterEnd` jen záloha
  (nejmladší napřed, kronika `horse-starved`). Seč 1. 6. s koňmi
  (`winterHayNeedKg`), zimní stádo po koních (`WinterInput.horsePastureHa` / `horseHayKg`) – seno
  i na koně rozestavěné ohrady koní (`comingHorsesHayDailyKg` v horse-stock.ts, `plannedHorsesHayKg`
  v husbandry.ts – zaplacení předem, přijdou v den dokončení i v zimě). Pastva
  1 ha na koně (`grazingDemandHa(…, horses)` – zarůstání, pěšiny, souhrn). Plán osevu přičte obilí
  koní za rok do potřeby do sklizně i po ní (`storesOutlook`). Nouzová porážka koně nebere.
- **Chov koní, výcvik koně a jezdci** (horses.md – Chov, Výcvik koně a jezdec; issue #5):
  `horse-breeding.ts` – `horsesDay` v `husbandryDay` (po úhynu 1. 3., před porážkou stád). Hříbata
  dne 1. 5. (`horseBirths`): klisna 4–20 let rodí, když `(rok + id) % 2 === 0` a ves má samce od
  3 let; pohlaví `deriveSeed(seed, 'foal:den:id')`, id z `nextId`, hříbě jen do míst (počítají se
  všichni koně), kronika `foal-born`. Porážka dne 1. 11. (`retireHorses`): od 20 let na maso
  (`age`), pak jezdečtí koně a klisny nad `horsesWanted` od nejstarších (`surplus`), `HORSES.meatKg` (160 kg) do
  `butcher`, hříbata zůstávají; kronika `horse-retired`. `horsesWanted` – jezdci rodiny od 10 let
  (`familyRiders`), klisny 1 + ⌊jezdci / 3⌋, hříbata = cvičící rodina − jezdečtí koně, kteří za
  3 roky ještě slouží; strop místa (jezdečtí, klisny, hříbata). `horse-riders.ts` – `assignRiders`
  (pár drží, volné koně od nejlépe vycvičeného vojvodovi a synům od nejstaršího), `trainHorsesDay`
  z `trainLordDay`: přírůstek 100 / (9 × 365,25) denně × podíl dne jezdce, bez obilí ½, stojí při
  `horsesCaredToday` < 1; plný výcvik → `horse-trained`. V dnech na poli (žně s rodinou) nejezdí
  jen cvičící na poli (`lordFieldIds` – podíl skupiny > 0; návrh Clauda 9. 11. 2026), chlapci
  a ostatní jezdí; `lordRides` ve žňový den a v okně setí s pomocí rodiny vynechá, kdo jde podle
  plánu na pole (`harvestFieldIds` – `manorLabor.help` + `manorLabor.sowing` a `lordFieldShares`;
  D102); spotřeba počítá tytéž lidi (`lordFieldSharesToday` – na celý dnešní den, D102 kolo 1).
  `lord.ts` – `lordRides(state, day)` (pro scénu, jen čte): jezdci rodiny se svým koněm a hodinami
  jízdy (vojvoda první, pak od nejstaršího), každý `HORSES.borderRideEveryDays` (7.) den hotová
  zemská stezka k hranici (`trailId`, střídají se po id), doprovod výpravy, která dnes vyráží
  (`escort` – nejstarší jezdec mimo vojvodu; jen výprava k sousedovi po stezce – bez druhu,
  zásilka ani výprava na trh stezku nemají, markets.md – Rozhodnutí plánu 2, bod 2); v dnech na
  poli null. `riderPower` = jízda × (0,4 + 0,6 × výcvik) jen pro panel. Čísla v `HORSES`
  (`birthDay`, `foalEveryYears`, `maresBase`, `ridersPerMare`, `trainingFull`, `trainedAtYears`,
  `riderPower`, `borderRideEveryDays`).

## Ohrada shoří ve válce

Útok na ohradu (plán 2026-12-10-wooden-fire – Úloha 2; podrobnosti `docs/code/village-disasters.md` – Stavba zničená útokem): událost `structure-destroyed` → `destroyStructure` ohradu smaže (`removePen` – i rozestavěné rozšíření a rádlo) a zvířata nezmizí: koně přejdou do `looseHorses`, voli do `looseOxen` (`releaseAnimals` ze `structure-use.ts`, stejně jako po opuštění) a hotová ohrada svého druhu s místem je přijme (`looseOxenDay`, `looseHorsesDay`). Stáda krav, ovcí a koz jsou počty vsi a zůstanou. Voli bez ohrady žerou seno (`hayFedOxen`).

## Koně se stavbou ohrady

Návrh: `docs/design/horses.md` – Koně se stavbou ohrady.

- `horse-stock.ts` – `horsePenValueKg()` (hodnota koní z `TRADE_GOOD_VALUES`, `HORSE_PEN_STOCK` v `rules-trade.ts`), `giveHorsePenStock` (hřebec 3 roky + 2 klisny 4 roky, kronika `horses-arrived`), `withHorsePenStock` (převod starších vsí: hotová ohrada koní s `horses === undefined`; voláno v `updateVillage` i `advanceVillageSteps`, selhání → `horsePenStockFailed`).
- `finishPen` (`oxen.ts`) volá `giveHorsePenStock` při dokončení založení ohrady koní (rozšíření ne).
- `horse-pen-payment.ts` – `horsePenPayment(state, day, coverage)` čistě poskládá platbu (hřivny → krávy nad krávy na mléko a voly – `surplusCows` z husbandry.ts, od 2. 11. 2026, dřív `cattleForSale` nad chovný pár – a koně bez jezdce → obilí a luštěniny nad pojistkou přes `paymentPool` z `craft-buying.ts`; voli nikdy), `payHorsePen`, `refundHorsePen`. `foundPen` (`actions.ts`) ji odečte a uloží do `Construction.horsePenPaid`; bez platby `RangeError(HORSE_PEN_NO_SURPLUS)` (rozšíření platbu nechce); `cancelConstruction` ji vrátí (koně do hotové ohrady koní, jinak obilím v ceně prodeje). Přeplatek: obilí z přebytku napřed, kus zvířete navíc jen na zbytek (nejlevnější, který stačí). Stavba rozestavěná před změnou (bez `horsePenPaid`) dostane koně po dokončení zdarma.
- Web: `BuildOption.variants.horse` (`village-view.ts` – `horsePenOption`) nese práci, stromy, platbu, důvod zablokování a `extendAffordable` (rozšíření vybrané ohrady koní – `isBuildAffordable`); tooltip v `BuildGrid.tsx` ukáže platbu ikonami.

## Kování jezdeckých koní

Návrh: `docs/design/horses.md` – Kování. Čísla: `HORSE_SHOEING` v `rules-livestock.ts`.

- `horse-shoeing-term.ts` – `nextShoeingDay`, `isUnshod` (lehký modul bez cyklu). `horse-shoeing.ts` – `planShoeing(state, day)` (plán dne jen s vlastním kovářem – pracující kovárna se zásobou hřiven, `ShoeingPlan { horses, manDays }`; bez něj null; převod `state.shoeing`), `finishShoeing` (po rozdělení práce: odečte hřivny, posune termín – `state.shoeing` = { `lastDay` }, čekající dotaz `asked` zmizí –, kronika `horses-shod`), `shoeingView(state, day)` (panel – `source` `own` / `none`). Bez vlastního kováře přijde kovář skutečného souseda (Kovář souseda níž); ves bez okolí ho nemá odkud vzít – kůň po termínu je nepodkutý a nic se neplatí. Záznam `horses-shod` s `own: false` ze starší kroniky (bez `villageName`) dál čte `shoeingDay`.
- **Kovář souseda** (markets.md – Rozhodnutí plánu 3, bod 9; Martin 26. 10. 2026: „kovář z jiné vsi … násobně dražší, protože musí přijít“; `livestock/smith-visit.ts`, typy `SmithAsk`, `MarketService` v `types-market.ts`):
  - **Dotaz** – `askSmithDay(state, day)` (krok dne za `work()`, tedy za `finishShoeing`; village-core.md – Pořadí práce dne): jen ves s okolím (`nearby`), po termínu (`shoeingDue`), když vlastní kovář nemůže (`planShoeing` null) a dotaz nečeká (`shoeing.asked` – `day > asked.untilDay`). Cíl `nearestWith(state, 'smith', …)` (ves okolí, o jejímž kováři ves ví ze zprávy na pivo) mimo vsi, které na dotaz ve stejném okolí kováře neposlaly (`asked.tried` + `asked.villageId`, platí jen se stejným `nearby.day` – jako rotace cílů správce `grainMisses`); vyzkoušené všechny → další dotaz až s novým okolím (nejvýš jeden dotaz na ves s kovářem za 30 dní; dřív každé ~4 dny – 84 dotazů za herní rok, plán 3, závěrečná kontrola I2). Do odchozí schránky `smith-ask` { `ask`: `SmithAsk` – klíč `smith:<ves>:<den>`, ves, `cells`, `firstStep`, koně, zpráva na pivo } s `ref` `…:ask` na den dnes + 1 + `messengerDays(state, nearbyLeg(target))` (posel běží po týchž úsecích jako kovář dvakrát rychleji – village-trade.md, Výprava na trh – Posel běží); `shoeing.asked` = { `key`, `villageId`, `name`, `untilDay` = den dotazu + 1 + dny cesty kováře tempem výprav (`travelLegDays` úseků `marketTargetStages` k té vsi – `nearbyLeg`) + `MARKET.minStayDays` – kdy by kovář dorazil, kdyby vyrazil hned, a pobyt; `nearbyDay` – den okolí dotazu; `tried` – dřív vyzkoušené vsi téhož okolí }. Kování (vlastní i cizí) `asked` smaže.
  - **Odpověď** – událost schránky `smith-ask` → `answerSmithAsk(state, day, ask)` (`core/inbox.ts`): ves bez `nearby.self` nic; zpráva o vsi, která se ptá, do `news` (`rememberNews` – posel „zašel na pivo“). Kovář = muž domácnosti pracující kovárny (`workingWorkshops` v `craft-buying.ts`), který dnes pracuje a není pryč (`smithAtHome`, od nejstaršího). Hřivny vsi musí stačit na koně (`HORSE_SHOEING.ironBarsKg` na koně) nad rezervu na vlastní kování (`shoeingBarsKg`). Pak výprava na trh k té vsi (`departMarketInPlace` – `by: 'smith'`, `alone` – bez nosičů a vozů, `give.ironBars`, `service` { `kind: 'shoeing'`, `horses` }, pobyt `MARKET.minStayDays`, `firstStep` = `OPPOSITE[ask.firstStep]`) a kovář `away` = { `kind: 'craft'`, `untilDay`: `returnDay` } – od dne dotazu do návratu. Kroniku `market-departed` zapíše `departMarketInPlace`.
  - **Kovář pryč** (`AwayKind` `'craft'`): nepracuje (`laborPerDay` 0), jí doma jako nosiči výpravy na trh (`foodNeedPerDay`, návrh Clauda) a jeho dílna ty dny nekuje – `craftHands` (`smith-supply.ts`) ho počítá mezi ruce řemesla dál, takže ho ženy domácnosti nezastoupí (bez synů práce řemesla 0). Domů ho vrátí `returnHome` v `untilDay` (bez kroniky `people-back` – `'craft'` není v `AWAY_KINDS`; návrat ohlásí `market-returned` s `by: 'smith'`).
  - **U koní** – `serveShoeing(state, day, visitor)` z `joinMarket` hned po příjezdu (`trade/market.ts`): jen návštěvník se `service`, ves s koňmi po termínu a kovář s hřivnami na všechny jezdecké koně. Termín = dnes (`asked` pryč), hřivny z `goods` do `sold` (spotřebované), poplatek `smithFeeKg(koně, travelDays)` = (`HORSE_SHOEING.manDays` × koně + 2 × dny cesty + `MARKET.minStayDays`) × den řemeslníka + hřivny × `TRADE_GOOD_VALUES.ironBars` – den řemeslníka `CRAFTSMAN_DAY_KG` = `TRADE_GOOD_VALUES.woodTools` ÷ `CARPENTRY.woodToolsManDaysPerKg` = 4 kg (jako den tesaře v ceně vozu, žádné nové číslo); dva koně u sousední mapy tempem výprav (6 dní tam i zpět) 101 kg. Platí se z `paymentPool(…, true)` – i z pojistky (dřívější návrh Clauda) – obilím, pak luštěninami, nejvýš co ves má, do `visitor.bought`. Kronika `horses-shod` { `own: false`, `direction` = `OPPOSITE[visitor.firstStep]`, `villageName`, `villageId` }. Jinak nic – hřivny zůstanou v `goods` a vrátí se výsledkem (`unsold`). Výprava se `service` do zápočtu nevstupuje (`marketDay`), hřivny ani poplatek se neprodají; domů jdou výsledkem trhu (`applyMarketResult`).
  - **Domů** (trade.md – Návrat výpravy; Martin 7. 12. 2026: „Ano, mají“): hráč smí kováře na cestě otočit jako výpravu na trh (`turnMarketTripHome` – `away.untilDay` na nový den návratu); hřivny se vrátí výsledkem `turned`, ves, která žádala, dostane kroniku `trip-turned` (village-trade.md – Výprava na trh, Domů) a její dotaz vyprší jako dosud.
  - Testy: `livestock/__tests__/smith-visit.test.ts` (dvě vsi, rotace, kovárna bez kováře, po kouscích dopočtu), `trade/__tests__/market-trip.test.ts` (`alone`).
- Pořadí ve dni: v `work()` (`simulate-work.ts`) hned po výpočtu péče o koně `planShoeing`; práce vlastního kováře (`shoeing` v `labor.ts`) se bere z práce vsi hned za péčí o koně, před výpravami; po rozdělení práce `finishShoeing` (kování se povede jen s celou prací). Výcvik (`trainLordDay` → `trainHorsesDay`) běží až po `work()`, takže kůň podkutý dnes ještě jezdí. Práce kováře je z práce vsi (ne z dílny), protože výrobu dílny škáluje jen počet dní, ne zakázky.
- Nepodkutý kůň (`isUnshod`): `trainHorsesDay` nic nepřidá a `lordRides` vrací null (scéna nevyvádí koně).
- Kovárna drží hřivny i na kování (`shoeingBarsKg` v `smithBarsTargetKg`, `crafts.ts`) a kuje nástroje jen z hřiven nad touto rezervou (`workSmith`, krok 1).
- Výcvik jezdce bez podkutého koně (návrh Clauda): `trainLordDay` bere v den po termínu (`isUnshod`) jezdce jako bez koně (`mounted` = `NO_RIDERS`), takže cvičí luk a boj jako ve dnech na poli. `lordRides` (jízdy do scény) v ten den vrací null. Práce kování je všechno nebo nic (`allocateDay`) – částečná práce se neodečte. `shoeingView` u starší vsi bez uloženého termínu ukáže termín od dneška (převod `ensureTerm` proběhne v prvním dni v `planShoeing`).
- Známá drobnost: `lordRides` se pro scénu vyhodnocuje před `work()`, takže v den termínu scéna jezdce neukáže, i když ho kovář týž den okuje (od druhého dne jezdí).
- Kování dne jen ke čtení: `shoeingDay(state, day, landscape)` (`horse-shoeing.ts`) – z kroniky `horses-shod` toho dne: vlastní / cizí (jen starší záznam), koně (ohrada, kůň) a cizímu kováři cesta ze směru v záznamu `purchaseRoute` (směr, stezka, bod na kraji mapy; záznam bez směru – starší než 14. 11. 2026 – bez cesty). Pohled: `sceneShoeing` v `village-view-scene.ts` → `SceneLabor.shoeing` (`own`, `horses`, `trailId`, nebo `line` – `purchaseLine` jako nákup u sousedů); `sceneLabor` dostává krajinu.
- Scéna (podrobně `docs/code/scene-village.md` – Kování ve scéně): s `SceneLabor.shoeing` jde kovář k brance ohrady koní (`villager-plan-shoeing.ts`) a podíl `horse-shoeing` už postavu u plotu nemá. Bez kování dne (starší rozdělení práce) kuje u plotu muž z domácnosti kovárny (`shareWorker` v `villager-plan.ts`, kovář a synové, záložně starší chlapec; `horse-shoeing` je v `CRAFT_ACTIVITIES`, `WOMEN['horse-shoeing'] = 0`).
- Web: `horse-view.ts` (`shoeing`), blok koní v `selection/fields.tsx` (nepodkutý kůň červeně); upozornění se nedává ani na nepodkutého koně (Martin 9. 11. 2026), kování samo se neohlašuje (Martin 27. 10. 2026), zůstává v kronice (`village-view-chronicle.ts`).

## Koně venku s výpravou

Návrh: `docs/design/expeditions.md` – Kůň. Kód: `livestock/horses-out.ts`.

- Kůň zůstává v `pen.horses` (jí, má místo a péči jako dřív), ale je **venku**, dokud má jezdec na výpravě `away.horseId`. `horsesOut(state, day)` vrací id těchto koní (osoby s `away.kind === 'journey'`, které jsou dnes pryč); jezdec, který ve vsi už není (padl – `applyJourneyCasualty` ho odstraní), kůň v seznamu není a je zase volný v ohradě.
- Událost schránky `journey-horse { journeyId, personId, horseId | null }` → `applyJourneyHorse`: nastaví `away.horseId` jen když je v ohradě kůň s `riderId === personId`; `null` ho smaže (sesednutí doma). Cizí `journeyId` nebo osoba bez `away` výpravy nic nezmění; událost je idempotentní.
- Chov a porážka koně venku přeskočí: `horseBirths` (1. 5.) bere za hřebce jen koně doma, `retireHorses` (1. 11.) koně venku nevybírá (ani stářím, ani jako přebytek – `kept` je bez něj).
- Krmení, péče (`horseCareLabor`) a místa v ohradě beze změny.

## Dobytek mimo ves – kusy výpravy

Návrh: `docs/design/groups.md` – řádky 47–49 (plán 2026-12-08-captives-forest-herds – Úloha 13);
kód: `domain/war/journey-animals.ts`, mapa `docs/code/journey.md` – Dobytek po kusech.

- Ve vsi dobytek zůstává počty (`livestock.herds`, `young`). S rozkazem a lidmi ze vsi ho ves vydá
  hned při vyslání (`takeAnimals` v `application/expedition.ts` – `takeHerd`, napřed dospělé, nejvýš
  co má); mimo ves jsou to kusy výpravy bez věku.
- Návrat: událost schránky `herd-in { refId, livestock }` → `herdIn`
  (`fortification/state/refugees.ts`) přičte kusy do stád jako dospělé – i cizí (kořist).

## Kusy poražené dnes (hlášení pro scénu)

`LivestockState.slaughtered?: { day, heads }` – kolik kusů kterého druhu (i zlomky) se dnes
porazilo; zapisuje `noteSlaughtered` (`livestock.ts`) při porážce 1. 11. (jen hned poražené, ne
čekající na zimu), v zimní porážce po dnech i zbytku 31. 3., v letní porážce pro rod vojvody
(`summerSlaughterDay`), při porážce pro seno a při nouzové porážce. Nový den přepíše starý. `laborDay` z něj dělá `LaborDay.slaughterHeads`, scéna
`SceneLabor.slaughter`. Simulace ho nečte (nemění stav ani determinismus).

## Kůže, kožešiny, med a vosk (`wares/`)

Návrh: `docs/design/hides-honey.md`. Stav `VillageState.wares?: WaresState` (`types/types-wares.ts`:
`hides`, `smallHides?`, `sheepFurs`, `wildFurs`, `honeyKg`, `waxKg`, kusy zlomkové jako stáda;
`need?`, `curing?` – zpracování níž) vzniká líně (`ensureWares`, `wares/wares.ts`),
chybějící hodnota je 0, převod není potřeba. Jmenuje se `wares`, ne `goods` – převod
`foreign-goods` (`withoutForeignGoods`) maže `goods`.

- Přírůstky: `addHides` (kůže skotu a jelení), `addSmallHides` (kozí, prasečí a divočákovy),
  `addWildFurs`, `addSlaughterWares(state, species, heads)` (ovce dá `sheepFurs`, kráva `hides`,
  koza a prase `smallHides`). Nulový přírůstek stav nezakládá.
- Napojení: `noteSlaughtered` (`livestock.ts`, tedy i nouzová porážka) volá `addSlaughterWares`,
  `retireOxen` (`oxen.ts`) `addHides(oxen)` – koně kůži nedávají; `patrolHuntDay`
  (`field-patrol.ts`) `addSmallHides(kills)`. Kalendářní lov rodu (dřív `addHides(deer)`
  a `addSmallHides(boar)`) je pryč – kůže z nového lovu (hunting.md – Pravidla 7) přidá plán
  2026-11-22-hunting.
- Klát: `HIVES` (`rules/rules-wares.ts`) – 6 kg medu a 0,4 kg vosku za rok na obydlí, přibývá
  1. 5.–30. 9. (`beesFlying`, `seasonDays` = 153); `hivesDay` (`wares/hives.ts`) přidá denně
     `dwellings.length × roční ÷ seasonDays`. Bez obydlí `wares` nevznikne.
- Brtě (prémiová krajina „Brtě a lesní včely“, `wares/bee-trees.ts`): `beeTreeWalksM(landscape)` –
  vzdálenosti (m, vzestupně) od středu vsi k `beeTreeSpots` přímo, ne po pěšinách; memo `WeakMap`
  podle krajiny, jiný typ dá `[]`. `beeTreesDay` (z `waresDay`, jen s krajinou) přidá do
  `wares.beeTrees` ({ honeyKg, waxKg }) každé brti denně jako klátu. `collectBeeTrees` (z
  `waresWorkDay`, napřed před zpracováním kůží) od 1. 10. (`BEE_TREE_HARVEST`) přesune celou zásobu
  do `honeyKg`/`waxKg`, když zbytek práce stačí na obchůzku všech brtí
  (`Σ 2 × walk ÷ WATER_FETCHING.speedMps ÷ 3600 ÷ dayHours`) a vrátí ji; jinak 0 a med čeká dál.
- Pořadí dne: `storesAndHerdsDay` (`core/simulate.ts`) volá `waresDay(state, day, landscape)` hned za
  `husbandryDay` (porážka 1. 11. i zimní už proběhla): `finishCuring`, `hivesDay`, `setWaresNeed`
  a nakonec `burnCandles` (Svíčky níž).
  Práce je až ve `freeLaborDay` (`core/simulate-work-apply.ts`) – `waresWorkDay`
  (`wares/wares-work.ts`) ze zbytku `freeLabor − weedMen − extraMow`, i v hladu: brtě z celého
  zbytku, zpracování kůží jen z volné práce žen (`women`, níž – Zpracování v domácnosti); ryby
  a oka (`smallGameDay`) jen z toho, co po ní zbude.

### Svíčky – spotřeba vosku (`wares/candles.ts`)

Návrh: hides-honey.md – Spotřeba vosku – svíčky (Martin 6. 12. 2026: „Vosk se bude používat na
svíčky do kostela a pro nobilitu“, „K tomu vosku ano - takhle to sedí“; čísla návrh Clauda;
Martin 7. 12. 2026 – dvorec svítí loučemi, kostel bez svící nejde provozovat, vosk se kupuje). Čísla
`CANDLES` (`rules/rules-wares.ts`): kostel 2 kg, bazilika 4 kg, dvorec 1 kg vosku ročně, zimní
váha dvorce 2 (říjen–březen). Nová část stavu není – ubývá jen `wares.waxKg`.

- `waxNeedKg(state)` / `waxYearNeedKg(state)` – roční potřeba: kostely s živým knězem (jako
  přijímání – `wine-need.ts`), bazilika (`ChurchType` `basilica`) víc; dvorec (`villageManorId`),
  jen když v něm někdo žije (návrh Clauda – prázdný dvorec ani vymřelá ves nepálí).
- `candlesTodayKg(state, day)` – dnešní díl: kostely roční ÷ dny roku (365 nebo 366), dvorec
  roční × váha dne ÷ součet vah dnů roku – rok spálí přesně roční potřebu, zimní den dvojnásob
  letního.
- `burnCandles(state, day)` (konec `waresDay`) spálí díl ze zásoby, napřed kostel, pak dvorec –
  ten jen z vosku nad roční potřebu kostelů (`splitWax` s `reserveKg` = `waxNeedKg().churchKg`;
  návrh Clauda, ať dvorec kostelu vosk nesebere); vrátí `CandleBurn` (`churchKg`, `manorKg`,
  `missing` – vosk nestačil na dnešní svíčky **kostelů**; dvorec bez vosku svítí loučemi, nechybí
  mu nic). Ves bez `wares` nic nespálí a zboží nezaloží.
- `churchCandlesLit(state, day)` – mají kostely dnes svíčky: zásoba `wares.waxKg` v tu chvíli ≥ dnešní
  díl kostelů s knězem (roční ÷ dny roku); ves bez kostela s knězem `true`. Kostel bez svíček
  neslouží (`church-life.ts` – `churchHappiness`, `conversionBase`, `buryAtChurch`;
  village-masonry.md – Kostel a kněz). Nová část stavu není.
- `churchWaxMissingKg(state)` – vosk, který kostelům chybí na rok svíček (roční potřeba kostelů nad
  zásobou); shání ho postoj trhu za celé mince (village-trade.md – Trh – co ves nabízí a shání).
- Souhrn: `VillageSummary.candles?` (`candlesSummary`) – zásoba, roční potřeba kostelů a dvorce
  a `missing` = vosk nestačí na svíčky kostelů příští den (jako víno na přijímání – `wineSummary`);
  ves bez potřeby klíč nemá. Rozhraní (červený vosk v panelu zboží) web-ui.md – Svíčky.
- Trh: postoj trhu nabízí vosk nad `waxYearNeedKg` a shání `churchWaxMissingKg` za celé mince
  (village-trade.md – Trh – co ves nabízí a shání) – vlastní potřeba svíček tak jde i do poptávky
  ceny dne (`hostPriceTotals`). Testy `wares/__tests__/candles.test.ts`.
- Měření `apps/web/scripts/measure-merchant-economy.ts` (d) počítá chybějící vosk a dny bez svíček
  jen kostelům (jako `churchCandlesLit`); dvorec zvlášť – spálený vosk nad roční potřebu kostelů
  a dny s loučemi.

### Med ve stravě (`core/diet.ts`)

Návrh: hides-honey.md – Klát u obydlí a Med v hladu, diet.md – Pojmy. Čísla `HONEY`
(`rules/rules-wares.ts`): energie 0,9 kg obilí na kg, pevný příděl 0,5 kg na člověka za rok.

- `villageHoneyRationKg(state, day)` – příděl za den: každý, kdo dnes jí ze zásob vsi (lidé
  s `foodNeedPerDay > 0` a hosté do `untilDay`), × `HONEY.kgPerPersonYear ÷ 365`. Vstup jídla
  (`baseMealInput` v `core/meal-input.ts` i `villageMeal`) předá `honeyKg` (`wares.honeyKg`, i dnešní
  med z klátů – `waresDay` je ráno) a `honeyRationKg`.
- `dietPlan`: pevný příděl `honeyEaten` = `min(zásoba, příděl)` – bez stropu, bez bílkovin a bez
  vlivu na kvalitu stravy (`dietOf` – jen energie), do sklizně `honeyUntilHarvest` – příděl jen
  na dny, kdy zásoba vydrží (med, který klády dají do žní, výhled nezná). `honeyAll` = energie celé
  zásoby. Jídlo mimo obilí do sklizně `aheadEnergy` med nezná.
- `eatDiet` (Med v hladu, Martin 15. 11. 2026; diet.md – Strava po vrstvách, med za obilím):
  stačí-li obilí do sklizně s pevným přídělem (`grainNeed` = potřeba do sklizně − `aheadEnergy`
  − `honeyUntilHarvest`), jí se pevný příděl jako první jídlo dne – i když obilí stačí (návrh
  Clauda: jinak by med nedal štěstí) – a obilí navíc (`grainSpareKg`) počítá s medem jen v něm.
  Jinak je celá zásoba jídlo jako obilí za ostatním jídlem dne: med, který obilí doplní na plný
  příděl (`honeyNeed`), stačí-li `honeyAll`, ves jí dosyta; jinak
  výhled = (`aheadEnergy` + obilí + `honeyAll`) ÷ potřeba do sklizně.
  Co z dnešní energie zbude po mase, mléčném, ovoci a luštěninách, je jeden příděl obilí a medu,
  med z něj podílem `honeyShare` = med ÷ (obilí do sklizně `aheadEaten` + med) – obilí i med tak
  vyjdou na den sklizně; nejvýš celá zásoba, zbytek obilí. `grainAheadForOutlookKg` (přežívací
  zásoba – `seedKeepKg`) je přesně obrácený výhled: pod plným přídělem odečte `honeyAll`, na plný
  příděl jen `honeyUntilHarvest` (ves pak jí dosyta bez zásoby medu).
- `eat()` (`core/simulate-food.ts`) zapíše zbytek `state.wares.honeyKg = meal.honeyKg` – jen když
  `wares` existuje, kvůli jídlu nevznikne; med se nekazí.
- Podíl `DietDay.shares.honey` jen, když se med jedl (jako `freshMeat`); `fieldShareOf`
  (`fields/field-food.ts`) ho počítá k jídlu mimo pole. Horní lišta (`TopBar`) ho neukazuje.
- Past převodu: `withoutForeignGoods` (`trade/trade.ts`, převod `foreign-goods` běží při každém
  načtení) maže podíl medu jen ve vsi bez `wares` – ves se zbožím vrátí týž objekt.

### Zpracování v domácnosti (`wares/hides.ts`)

Návrh: hides-honey.md – Zpracování v domácnosti. Čísla `HIDES` (`rules/rules-wares.ts`), hodiny na
člověkoden `SMALL_GAME.hoursPerManDay`.

- Jednotky: kůže v kůžích skotu – kozí a prasečí přepočtem plochou (`smallHideM2 / hideM2`),
  kožešiny v kusech (`HidesFurs`).
- `yearlyNeed(state, day)` – obuv `lidé ÷ 6`, řemení `householdCount ÷ 3`, postroje
  `(trainedOxen ÷ OXEN.teamSize + dospělí koně) ÷ 5` kůží skotu; kožichy 0,7 na dospělého
  a 0,35 na dítě (`ageGroup` `child`), čepice a rukavice 0,2 na člověka.
- `setWaresNeed(state, day)` – v den `SLAUGHTER_DAY` (1. 11.) přepíše `need` roční potřebou;
  nedodělek loňska propadá. Nedostatek nemá následky.
- `processHidesDay(state, day, labor)` – listopad–březen (`curingSeason`): vezme do práce nejvýš
  `openNeed` (potřeba bez várek v `curing`), zásobu a hodiny; napřed kůže skotu (10 h), pak kozí
  a prasečí (4 h), pak ovčí kožešiny (3 h) a z lovu (1,5 h) jen do zbytku potřeby. Vzaté ubyde ze
  zásoby a jde do várky `{ doneDay: day + cureDays, hides, furs }` (rámy ve scéně se kreslí z `curing`). Vrací spotřebované člověkodny.
- `finishCuring(state, day)` – várky s `doneDay ≤ day` ubere z `need` a smaže (prázdné `curing`
  zmizí); hotový výrobek domácnosti hned spotřebují, zásobu nemá.
- Kdo zpracovává – **jen ženy z volného času** (population.md – Práce, Stavby staví muži;
  Martin 14. 11. 2026: „domácí zpracování kůže měly na starosti spíš ženy“): `waresWorkDay`
  s `women` dá `processHidesDay` nejvýš `women` (po brtích nejvýš zbytek). `women` spočte
  `womenFreeLabor` v `commonWorkDay` (`core/simulate-work-apply.ts`) – díl
  společné práce, který na stavby nejde (`common − build`; ženy nesou napřed denní minimum
  a úlohy dne, `allocateDay`), po vozech s kládami a drobné zvěři hladové vsi. Opravy obydlí,
  údržba opevnění, pletí mužů, seč navíc a brtě berou napřed ze zbytku práce mužů (návrh
  Clauda), takže volná práce mužů zpracování neurychlí a ves bez žen kůže nezpracuje (várky
  čekají). Bez pohlaví (`Person.sex` u vsí před příbuzenstvím) nebo bez `build` je `women`
  undefined – zpracování bere jako dřív z celého zbytku.
- Rozdělení práce: `CommonWork.wares` → `DayWork.wares` (`labor-report.ts`, `commonShares`) –
  domácí práce `'domestic'` u vsi, ne nevyužitá.

## Dvě vsi na jedné mapě – ohrady a hromady

Ohrady používá jen ves, která je vlastní (`ownPens` v `livestock/pens.ts`): kapacita (`penCapacity`), noc ve stájích (`penOccupancy`), ohrady volů a koní (`oxPens`, `horsePens`) a z nich voli (`villageOxen`, `trainedOxen`, `hayFedOxen`), koně ohrady (`withHorsePenStock`) a „rozestavěná ohrada“ správce. `villagePens` (všechny ohrady mapy) zůstává jen pro hledání podle id v akcích (`repair`, `cancel-construction`, `abandonment`, `structure-fire`) a pro geometrii (pěšiny, plocha pastvy `livestock.ts` – plocha mapy je společná). Stáda druhé vsi tak nespí v ohradě hostu. Nová ohrada nese značku vlastníka (`ownerStamp`). Hromady klád a kamene (`forest/wood.ts`, `fortification/state/stone.ts`) se přidávají, berou, hnijí i slučují jen mezi vlastními; hromady druhé vsi zůstanou, jak jsou. Obilné jámy jsou vlastní stav vsi (`grainPits`) – stavba druhé vsi (hotové obydlí i staveniště, `structureShapes`) na jámě hostu ji zruší v den hostu (`moveGrainFromCoveredPits`) a zrno přesune do jeho jiné jámy.
