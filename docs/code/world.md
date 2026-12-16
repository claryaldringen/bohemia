# Svět pro víc hráčů

Plán: `docs/superpowers/plans/2026-11-03-multiplayer-vassalage-war.md`. Pravidla: `docs/design/vassalage.md`,
`docs/design/war.md`.

Cizí věc (jiný hráč, svět) mění ves jen přes **schránku vsi** (`VillageInbox`, události na
začátku svého dne, zápis zvedá verzi vsi) – `docs/code/village-core.md`, Schránka vsi.

## Mřížka a umístění

- `packages/game/src/domain/world/` – `cellDistance` (Čebyšev: `max(|dx|, |dy|)`), `GridCell`,
  umístění nového hráče (`placement.ts`), seed krajiny políčka (`cell-seed.ts`), čísla v `rules-world.ts`.
- **Jen uvnitř hranice světa** (plán mostů, Úloha 2b; Rozhodnutí 24 a 25 – Martin 4. 12. 2026:
  „Zatím a“; hranice po horách – plán 2026-12-09-mountain-border, Úloha 3, Rozhodnutí plánu 13):
  `freeCellsByRing` (a tím `placeSeat`, `placeNewPlayer`) i `placeCluster` berou povinný tvar
  světa `world: WorldShape` (obdélník vnitřku `bounds` + `inside` – Maska světa níž) a vynechají
  políčka mimo vnitřek (`world.inside`; hory ani venku nikdo nedostane; shluk jen s _všemi_
  buňkami uvnitř, polohy se zachovají); strop hledání `coveringRadius` (Čebyšev od cíle
  k nejvzdálenějšímu rohu `bounds`) – pán u hranice dostane políčka dál po prstencích uvnitř,
  i na druhé straně světa; plný svět uvnitř = chyba `Nenalezeno volné políčko…` / `Nenalezeno
místo pro sídlo…`. Ve hře tvar dává `seatWorld(worldSeed)` (`placement.ts`) přes
  `SeatSkeleton.world` (`application/world-seat.ts` – `seatOnWorld`, `placeNewcomer`);
  `placeNewcomer` bez seedu světa (testy jednání bez kostry) bere kruh rámce
  `circleShape(WORLD_BORDER.frameMaps)`. Testy malého plného světa a kruhu o poloměru 100:
  `circleShape(r)`. `nearestCellAround` (ves syna,
  stěhování – `sonCellNear`) políčko za hranicí nevybere: ves ve směru za hranici vznikne na
  nejbližším políčku uvnitř do `WORLD.sonDryRings`, jinak null (tím směrem odejít nejde).
- **Okrajové mapy pod horami až nakonec** (Martin 9. 12. 2026: „Přeskočit, dokud jsou jinde
  volné“; world-skeleton.md – Otevřené otázky 5): `seatWorld` vrací `SeatWorld` – vnitřek masky
  (`bounds`, `inside`) a `lastResort(cell)` = mapa uvnitř se stranou k horám (`mountainSides`
  neprázdné), která není brána (`isBorderGate` – průsmyk beze změny). `seatPasses(world)` dá
  tvary hledání v pořadí: vnitřek bez `lastResort`, pak celý vnitřek (bez `lastResort` jen
  jeden). Průchody dělají `placeCluster` (pozvaný, svobodný, odříznutý shluk; paměť `cellOk`
  společná), `placeSeat` (`seatIn` – okno a typ v jednom tvaru; druhý průchod, jen když první
  nemá kandidáta) a `nearestCellAround` (ves syna, stěhování – všechny prstence do
  `WORLD.sonDryRings` napřed bez okrajových map). V každém průchodu pořadí hledání beze změny;
  svobodný jde co nejdál na mapu, která pod horami není. `freeCellsByRing` a `farthestOffsets`
  berou jeden tvar (`WorldShape`). Testy: `border-placement.test.ts` – okrajové mapy pod horami
  až po ostatních. Uložená
  sídla venku (vývojová DB) zůstávají. Cíl za hranicí: `sendShipment` – „Tam nedojde.“
  (`NEWCOMER_REASONS.beyondBorder`), `collect` přehledu trhu (`market.ts`) mapu za hranicí
  vynechá, tažení se zrušilo (groups.md, bod 1).
- Každé sídlo má `grid_x` / `grid_y` v tabulce `settlement`; na políčku leží nejvýš jedna aktivní
  mapa (unikátní index `settlement_grid_idx`). Seed světa: `packages/server/src/world.ts`.

- **Umístění shluku** (`domain/world/placement.ts` – `placeCluster`, `cluster-placement.ts`):
  `placeCluster(occupied, cluster, request)` hledá po prstencích od cíle první posun, kde mají
  všechny buňky shluku (místní souřadnice, první = sídlo) odstup ≥ gap od cizích; vzájemná poloha
  se zachová. `PlacementRequest` `independent` (svobodný) nese volitelný `seed` (shoda políček
  stejně daleko; `sameLanguage` zrušené 4. 12. 2026). `placeNewPlayer` je `placeCluster` s jednou
  buňkou. Čísla: `WORLD`, `NEWCOMERS` (`rules-world.ts`).
- **Svobodný co nejdál od ostatních** (Martin 4. 12. 2026, newcomers.md – Svobodný nováček):
  `independent` ve světě s aspoň jednou vsí (`searchesFarthest`) nehledá po prstencích, ale
  `farthestOffsets(occupied, local, gap, world, seed)` – posuny shluku od nejvzdálenějšího:
  `squaredDistanceField` spočte čtverec skutečné (eukleidovské) vzdálenosti každého políčka
  obdélníku `world.bounds` k nejbližší vsi (Meijster 2000 – sloupce, pak dolní obálka parabol
  v řádcích, jen celá čísla; vsi za obdélníkem přímo), odstup hlídá `ringDistanceField` (Čebyšev,
  dva průchody Rosenfeld–Pfaltz; vsi za obdélníkem přes okraj). Posun má vzdálenost = minimum přes
  buňky shluku, jen posuny se všemi buňkami uvnitř hranice a po prstencích ≥ gap; po čtvercích
  vzdálenosti dolů, shoda `farTieKey(seed, buňka)` (`cellHash`), pak x, y. Poloměr = o kolik celých
  map blíž než nejvzdálenější, nahoru (`mapsCloser(best2, d2)` – nejmenší k s √d2 + k ≥ √best2,
  ověřené celými čísly; okno `placeSeat` k ≤ 1); 0 = nejdál. `placeCluster`
  vezme první posun, který splní `cellOk`; `freeCellsByRing` pro svobodného vydá totéž pořadí (jedna
  buňka) a `placeSeat` nad ním počítá okno a typ beze změny. Prázdný svět = střed jako dřív. Cena:
  pole nad obdélníkem vnitřku (≈ 210 × 220) a třídění jen navštívených vzdáleností – pár ms; test
  proti hrubé síle `placeClusterFarthestReference` (`placement-equivalence.test.ts`, kruh i maska
  seedu 1 s nesouměrným obdélníkem, i vsi za hranicí).
  Volitelná **podmínka políčka** `placeCluster(…, cellOk)` (odříznutý shluk jen na suchá políčka
  kostry – `isDry(skeletonSlice(…))`, Úloha 13): ověří se až po odstupu všech buněk, s pamětí na
  políčko; vhodné může být až za obsazenými políčky, proto se hledá dál – nejvýš
  `WORLD.searchRings` (64) prstenců za stropem, pak výjimka. Bez `cellOk` stejná cesta kódu jako dřív.
  Test odstupu jde přes množinu obsazených políček (číselný klíč buňky), takže jedna kontrola
  buňky stojí O(gap²) místo průchodu všemi obsazenými; pořadí prstenců a cílů se nezměnilo, výsledek
  je bit po bitu stejný (`__tests__/placement-equivalence.test.ts` drží starou lineární verzi
  v `placement-reference.ts`). Zbývá lineární cena sestavení množiny a stropu hledání (O(N) na volání).
  Měření (`npx tsx packages/game/scripts/measure-placement.ts`, 100 nováčků + 20 shluků, stará → nová,
  řídký / hustý svět): 1 000 buněk 149 → 29 / 173 → 42 ms; 5 000 buněk 309 → 44 / 2 360 → 153 ms;
  20 000 buněk 799 → 173 / 35 019 → 656 ms (8. 11. 2026, vytížený stroj, jen relativně).
- **Místo a typ sídla** (`domain/world/seat-placement.ts` – `placeSeat`, world-skeleton.md –
  Hustota a stejné podmínky): `placeSeat({ occupied, request, slotOf, counts, seed, world, owned?, exclude? })`
  vrátí `{ cell, type }`. Volná políčka dává `freeCellsByRing` (`placement.ts` – pořadí prstenců
  a cílů jako `placeCluster`, každé políčko jednou s poloměrem k nejbližšímu cíli; svobodný
  `farthestOffsets` – poloměr = `mapsCloser`, o kolik celých map blíž ostatním než nejvzdálenější). R0 = první
  prstenec s volným políčkem (`exclude` R0 neposouvá); kandidáti = volná políčka R0 … R0 +
  `SKELETON.seat.slackRings` mimo `exclude`, jejichž `slotOf` není null a místo nabízí aspoň jeden
  typ (suchá mapa od 2. 12. 2026 žádný – premium-landscapes.md, Kalibrace); žádný → okno
  o prstenec dál (pak celý první prstenec s kandidátem). Typy = sjednocení `SLOT_TYPES` kandidátů
  (`'dry'` = žádný, `river` = říční niva, Skalní meandr a soutok – niva a meandr od 2. 12. 2026
  i na řece bez stezky (brod jen pro vesničany, obchodní stezka je u nich asset `trail` –
  `skeletonAssets`, docs/code/landscape.md), `bend` = soutok (řeka v ohybu – jen z `worldSeatSlot`,
  od 3. 12. 2026), `ford` = říční niva a Skalní meandr – brod po zaniklé
  vyvýšenině nad brodem nezůstal bez typu, `trail` = horský průsmyk – ve hře jen brána světa
  (hraniční průsmyk bez meze objížďky; průsmyk uvnitř světa od 4. 12. 2026 ne; za hranicí světa místo není –
  Kostra světa, Hranice a brány), `seatSkeleton.slotOf` = `worldSeatSlot`); `owned` mezi nimi → ten, jinak `choosePremiumType(seed, counts, nabízené)`
  (`allowed` omezí výběr, shoda v pořadí katalogu; bez `allowed` výsledek jako dřív). Políčko =
  první kandidát s typem. `slotOf` (výřez kostry, ≈ 15–50 µs, první v procesu dráž) se volá jen pro
  volná políčka okna; s `possibleTypes` (`seatSkeleton.possibleTypes` = `possibleSeatTypes` – průsmyk
  jen na bráně světa, `isBorderGate`) se políčko, které nic nového nabídnout nemůže, přeskočí bez
  výřezu – výsledek stejný (test v `seat-placement.test.ts`). Svobodný v hustém světě projde až
  ≈ 17 000 políček: studený proces 0,03–0,26 s (4. 12. 2026, 10 / 300 / 1 000 hráčů i těsně před
  zaplněním – world-skeleton.md, Simulace plnění světa – svobodný co nejdál).
  Nikde místo → `RangeError` po `WORLD.searchRings` prstencích za stropem. `SLOT_TYPES` se
  odvozuje ze `SKELETON_PREMIUM_SLOTS` (`landscape/premium/types.ts` – seznam míst každého ze
  4 typů), v pořadí katalogu. Simulace plnění světa (2. 12. 2026, 4 seedy × 300 hráčů): soutok,
  niva a meandr po ≈ 26 %, průsmyk ≈ 21 % (world-skeleton.md – Hustota a stejné podmínky); od 4. 12. 2026 průsmyk jen na bráně světa: po ≈ 33 % tří typů řeky a průsmyk v nabídce až po ≈ 720–820 hráčích; se svobodným co nejdál (4. 12. 2026) průsmyk od začátku, ale celkem jen ≈ 20–28 na svět (počet bran).
- **Nabídka pánů** (`domain/world/lord-offer.ts`): `lordOffer(candidates, { language, seed })` –
  jen živé rody hráčů s nejmenším počtem vsí ≥ 2; stejný jazyk první, uvnitř skupiny pořadí
  z `deriveSeed(seed, houseId)`; prázdná nabídka = `[]` (newcomers.md – Nabídka pánů).

## Identita světa

Začátek a konec světa (`WORLD_START`, `WORLD_END`, bez nich ostrý svět `OFFICIAL_WORLD`) a seed
(`WORLD_SEED`) čte každý proces z prostředí (`currentWorld`, `worldSeed` – `packages/server/src/world.ts`).
Aby web a worker nemohly po spuštění běžet s jiným světem (jiný dnešek, jiná kostra světa a krajiny
políček než u uložených sídel – arch-web-ops.md nález 3), drží databáze jejich **identitu**:

- Tabulka `world_identity` (migrace 0071) – jediný řádek (`id = 1`, kontrola): `start_at`, `end_at`,
  `seed`, `created_at`. Adaptér `claimWorldIdentity(db, identity)` (`db/adapters/world-identity.ts`)
  zapíše řádek, když chybí (`INSERT … ON CONFLICT DO NOTHING`), a vrátí uložený – dva samostatné
  příkazy, takže souběžný první start webu i workeru skončí na jednom řádku a oba ho přečtou.
- `checkWorldIdentity(db, env, warn)` (`packages/server/src/world-identity.ts`) při startu: identita
  z prostředí (`worldIdentityFromEnv`) proti uložené (`worldIdentityDifferences` – rozdíly česky po
  proměnných, seed bez hodnoty, je tajný). Režim `worldIdentityMode`: mimo ostrý běh (`NODE_ENV` ≠
  `production`, build Next.js) nic; produkční build s vývojovými nástroji (`BOHEMIA_DEV_TOOLS=1` –
  e2e s vlastním testovacím světem a opakovaně používanou databází) zapíše a rozdíl jen ohlásí;
  ostrý svět při rozdílu vyhodí chybu.
- Web: `apps/web/instrumentation.ts` (`register` při startu `next start`, jen Node runtime) →
  `lib/world-identity.ts` `checkWebWorldIdentity` – vlastní krátký pool (`lib/db.ts` je
  `server-only`), při chybě ji vypíše a proces ukončí (`process.exit(1)`). Worker: `main.ts` hned po
  připojení k databázi; chybu vypíše `main().catch` a skončí.
- Env zůstává zdrojem pravdy pro výpočty (`currentWorld` při každém požadavku); identita jen hlídá,
  že se po prvním ostrém startu nezměnil. Záměrná změna světa (nový svět) = smazat řádek ručně.
- Testy: `packages/server` `world-identity.test.ts` (režimy, rozdíly) a `world-identity.db.test.ts`
  (první a další start, souběžný první start obou procesů se stejným i různým prostředím, e2e režim).

## Kostra světa

Řeky a dálkové stezky, které navazují přes mapy sousedů (návrh `docs/design/world-skeleton.md`,
plán `docs/superpowers/plans/2026-11-08-world-skeleton.md`). Kostra je **čistá funkce seedu světa
a souřadnic políčka** – nic z databáze, výsledek nezávisí na pořadí dotazů ani na tom, kolik
světa existuje. Obě složky `skeleton/` patří do deterministické vrstvy ESLintu (počítá server
i prohlížeč). Řeky (Úloha 1), stezky a místa kostry (Úloha 2).

- **Výřez mapy** (`domain/landscape/skeleton/types.ts`): `SkeletonSlice` = `world: 1`, body řek
  (`SkeletonRiverPort` – strana `MapSide`, `at` 24–103 ze 128, `widthM`, `flow` `in`/`out`)
  a body stezek, seřazené N, E, S, W a podle `at` (`comparePorts`). Suchá mapa = `null`.
  `skeletonKey(slice)` – stabilní řetězec (`''` pro null) pro mezipaměti krajin a zlatý otisk.
- **Čísla** jen v `SKELETON` (`domain/world/skeleton/rules-skeleton.ts`) – hustotu kostry
  (Otevřené otázky 2) mění jen ona.
- **Hash** (`hash.ts`): `cellHash(base, salt, x, y)` (uint32, `Math.imul`, posuny, xor, sčítání),
  `cellUnit` v [0, 1). Základ `skeletonBase(worldSeed)` = `deriveSeed(worldSeed, 'skeleton')`,
  každá veličina má vlastní sůl (`SKELETON_SALT` – nové soli jen přidávat).
- **Odvodnění nad maskou** (`drainage.ts`; world-skeleton.md – Hranice po horách, Rozhodnutí
  plánu 4; plán hranice, Úloha 6): oblast D = vnitřek ∪ hory masky. `worldDrainage(worldSeed)` →
  `WorldDrainage` (`outlets`, `drain(cell)`, `upstream(cell)`, `height(cell)`), počítá se jednou na
  seed (`computeDrainage`, mezipaměť modulu po seedu, strop 8 jako maska). **Průlomy**:
  `1 + ⌊3u⌋` (`SKELETON.river.outlets`) směrů `start + j/k ± 1/(6k)` (podíl obvodu, sůl `outlets`);
  průlom = horské políčko se sousedem venku s nejmenší úhlovou odchylkou (`detAtan2`), remíza nižší
  index – odtéká ven do prvního souseda venku v pořadí N, E, S, W. **Výška** = rychlý pochod
  (fast marching) od průlomů nad obdélníkem `outer` (`HeightHeap` – binární halda dvojic (výška,
  index), remíza nižší index): výška políčka splní `(T − Tx)² + (T − Ty)² = cena²` z nižšího
  hotového souseda v řádku a ve sloupci, je-li jeden o celou cenu níž, `T = nižší + cena` – vzdálenost
  vzdušnou čarou, ne po řádcích a sloupcích (Dijkstra na mřížce 4 sousedů táhl řeky desítky map rovně
  po řádku či sloupci). Cena vstupu uvnitř `1 + ⌊valleyNoise · costSpread⌋` (`valleyNoise` –
  hodnotový šum s vlnou `valleyWavelength`, sůl `valley`, mřížka otočená 3-4-5 o ≈ 37°, aby údolí
  nevedla po čarách mřížky map), v horách `mountainCost`. **Odtok** uvnitř k nižšímu sousedovi
  v řádku (nejnižší z E, W), nebo ve sloupci (z N, S) – los `cellUnit` se solí `drain` s vahou podle
  spádu (`výška − výška souseda`), takže řeka v průměru teče po spádu; horské políčko k nižšímu
  sousedovi blíž vnitřku (`depth` – 4-vzdálenost od vnitřku přes hory), jinak (soutěska k průlomu)
  k nejnižšímu; remíza výšky dřívější v pořadí N, E, S, W. Odtok vede vždy níž. `Drain` má `S`,
  `E`, `W`, `N`. **Povodí** = přesně velikost podstromu (sčítá se od nejvyšších políček), bez
  stropu. Mimo D `drain` null, povodí 0, výška −1 – řeky zpoza hor nepřitékají. `drainOf`,
  `drainTargetOf` / `drainTarget` (null mimo D), `upstreamOf` / `upstreamSize` čtou z něj;
  `riverWidthM` – šířka podle `widths`, null pod `minUpstream`. Soli `calm` a `bias` se nepoužívají
  (odvodnění do 9. 12. 2026). Čísla a měření: `measure-skeleton.ts --world` (world-skeleton.md –
  Výsledky měření hranice); výpočet jednou na seed – maska 8–50 ms, odvodnění 45–170 ms (5 seedů,
  dřívější Dijkstra 13–68 ms), výřez pak ≈ 2 µs.
- **Mezipaměť** `createSkeletonCache(worldSeed)` – jen držák seedu (`worldSeed`, `base`); dotaz
  s jiným seedem světa skončí `RangeError`. Bez předané mezipaměti si dotaz udělá vlastní.
  Odvodnění drží mezipaměť modulu po seedu.
- **Jména řek** (`river-names.ts`, data `river-names-data.ts`; world-skeleton.md – Jména řek,
  Martin 9. 12. 2026): `riverNames(worldSeed)` (`WorldRiverNames`, mezipaměť po seedu, strop 8) –
  `courses` (`RiverCourse` – jméno a políčka toku od pramene po proudu, od největšího povodí na
  konci toku), `nameAt(cell)` (jméno řeky, která políčkem odtéká; bez řeky null) a `endingAt(cell)`
  (toky, které na políčku končí, od největšího). Tok jde od pramene (políčko s řekou, do kterého
  žádná řeka nepřitéká) po proudu, dokud je hlavním přítokem dalšího políčka (největší povodí,
  remíza N, E, S, W – stejně jako proti proudu v popisu světa); končí soutokem s větším tokem nebo
  výtokem z oblasti D (průlom). Jméno = kořen × přípona (`RIVER_NAME_ROOTS`, `RIVER_NAME_SUFFIXES`
  – staročeská slova, přípony -ava, -ice, -nice, -ina, -ka, -ovka, -ná; přípona na stejné písmeno,
  jakým končí kořen, se nespojí, „r“ před -ice → „ř“; bez `RIVER_NAME_EXCLUDED` –
  `riverNameCandidates()`, 316 jmen) losované `cellHash(deriveSeed(worldSeed, 'river-names'),
pokus, pramen)`, obsazené zkusí 16× znovu, pak první volné po řadě; toky od největšího, takže
  velké řeky dostanou jméno prvního losu. V jednom světě se jméno neopakuje (kdyby jména došla,
  přívlastek Horní, Dolní…). `riverNameAt(worldSeed, cell)`; `riverNameForm(name, form)` – pád
  (`nom`, `gen`, `acc`, `ins`) podle koncovky: -a (Brodava – Brodavy – Brodavu – Brodavou), -e
  (Lipice – Lipice – Lipici – Lipicí), -á (Lipná – Lipné – Lipnou – Lipnou). Seznamy jen doplňovat
  na konec – změna pořadí přejmenuje řeky. Seed 20270101: 178 toků (seedy 1, 2, 3: 171–193).
  Testy `__tests__/river-names.test.ts`.
- **Body na okraji** (`ports.ts`): `sideTowards(from, to)` (sever = +y), `riverPortAt(worldSeed, a, b)`
  – hash hrany (`edgeUnit`, symetrický v a, b, hrana ve sloupci a v řádku má vlastní sůl) →
  `portFromUnit` 24–103.
- **Cesta člunu mezi mapami** (`river-path.ts`; boats.md, plán Monoxyly a molo – Úloha 2):
  `riverPath(worldSeed, from, to, maxCells, cache?)` – `down`, když `to` leží na sledu odtoků
  `drainTargetOf` z mapy `from` s řekou (`riverWidthM` povodí), `up`, když naopak; `cells` = kroků
  (stejná mapa s řekou `down` 0). Suchá mapa, cesta dolů a nahoru jiným přítokem nebo dál než
  `maxCells` → null.
- **Výřez** (`slice.ts`): `skeletonSlice(worldSeed, cell, cache?)` – vtok od souseda s řekou, který
  sem odtéká (sever, východ, západ i jih – řeka smí téct na sever), výtok do `drainTarget`, když
  políčkem teče řeka (z průlomu ven – i mapa venku za průlomem má vtok); šířka bodu =
  šířka horního políčka hrany (obě mapy se shodnou, po proudu řeka jen sílí). Mapa uvnitř hranice
  u hor nese `mountains` (`mountainSides` – strany k horám), i suchá (`{ rivers: [], trails: [],
mountains }` místo null); ostatní mapy položku nemají (landscape.md – Strany k horám a stěna hor).
- **Stezky – syrová síť** (`trails.ts`): bloky 20 × 20, `trailNode(worldSeed, block)` = políčko
  aspoň 5 od kraje bloku (soli `trailNodeX/Y`), `trailEdgeRaw(worldSeed, block, 'E' | 'N')`
  s pravděpodobností `edgeShare` (soli `trailEdgeE/N`). Spojení (`TrailConnection` – uzel bloku
  a směr) je tři úseky (rovně k hranici bloků, ohyb, rovně do druhého uzlu); `trailPathRaw(worldSeed,
connection)` – jeho políčka od uzlu bloku v pořadí cesty, `trailSidesRaw(worldSeed, cell)` najde
  v 3 × 3 blocích úseky, které políčko obsahují, a vrátí strany, kde leží soused na tomtéž úseku
  (2 strany, v uzlu 1–4). Syrovou síť čte jen hledání bran (`border.ts`) a třídění (`trail-mask.ts`);
  hra čte tříděnou síť. `trailPortAt(worldSeed, a, b, riverAt, range?)` (`ports.ts`) – hash hrany
  jako u řeky (soli `trailPortNS/EW`); na hraně s řekou los vybírá jen z políček ≥ `trailGap` od
  bodu řeky; na hranici světa jen z užšího rozsahu `range` (`gatePortRange` – Tříděná síť níž). `skeletonSlice` plní `trails` z `trailSides` (tříděná síť) a bodu řeky na téže straně.
- **Tříděná síť stezek** (`trail-mask.ts`; world-skeleton.md – Hranice po horách, Rozhodnutí plánu
  6; Martin 9. 12. 2026: „Platí to“ na „přes hory se ani nechodí – svět se opouští jen branami“):
  `trailConnectionKind(worldSeed, connection)` – `inner` (oba uzly i celá cesta uvnitř masky),
  `gate` (právě jeden uzel uvnitř – brána), `cut` (ostatní: spojení venku, vnitřní spojení, jehož
  ohyb vede horami – návrh Clauda, Otevřené otázky 4 –, i spojení, které syrová síť nemá).
  `keptTrailPath(worldSeed, connection)` – kudy stezka vede, v pořadí syrové cesty: vnitřní celá,
  brána od vnitřního uzlu přes přechod po první horu (mezera ve stěně) a dál nic, zrušené `[]`.
  `trailEdgeExists` = syrové spojení, které není `cut`; `trailSides(worldSeed, cell)` – strany
  k předchozí a další mapě ponechané části spojení ve 3 × 3 blocích (u vnitřního spojení stejné
  jako syrová síť; přechod brány má stranu k hoře, první hora jen stranu k přechodu; venku za horami
  stezka není). Ponechaná spojení se počítají jednou na seed (bloky kolem obdélníku vnitřku a o blok
  na západ a jih – jako brány; dál žádné spojení uzel uvnitř nemá) s mezipamětí po seedu (strop
  64); výsledek nezávisí na pořadí dotazů. Zlatý otisk kostry (okno 32 × 32 u středu) se nemění.
  **Změřeno 9. 12. 2026** (seedy 1, 2, 3, 500 001, 20 270 101): vnitřních spojení 95, 99, 101, 97,
  95, bran 33, 27, 33, 29, 33; zrušené vnitřní spojení s ohybem přes hory jen seedy 1 (`4,-1,N`,
  5 map v horách) a 3 (`1,4,E`, 1 mapa) – po 19 mapách uvnitř bez stezky; stezku dál ztratí mapy
  uvnitř, kam se cesta brány za první horou vrátí (13, 11, 12, 0, 12), a mapy uvnitř na spojení
  s oběma uzly venku (seed 1: 3). Map uvnitř se stezkou 2 536, 2 607, 2 685, 2 608, 2 614;
  bez stezky zůstalo 35, 11, 31, 0, 12, jinou stranu mají jen uzly zrušeného spojení (2, 0, 2, 0, 0).
  **Bod stezky brány k horám** (hrana přechodu a první hory; plán 2026-12-09-mountain-border,
  otázka 3 – návrh Clauda, technika): `gatePortRange(worldSeed, cell, neighbour)` (`slice.ts`)
  pozná hranici světa (`insideWorld` jen na jedné straně hrany) a z políčka uvnitř – z obou stran
  stejně – dá rozsah `SKELETON.port.gateMargin` … 127 − `gateMargin` (30 =
  `MOUNTAIN_PASS.cornerGapCells`, hlídá test); v rohu kotliny (přechod má hory i na sousední
  straně, `mountainSides`) od toho rohu aspoň `MOUNTAIN_WALL.footprintCells` (50 – mimo stopu
  stěny). `trailPortAt(…, range)`: bod, který v rozsahu už leží, zůstane; jinak los z rozsahu
  stejným číslem hrany (u řeky, když v něm místo není, bod zůstane). Průlom průsmyku brány se
  tak vejde na stranu hor (docs/code/landscape.md – Brána – průsmyk na straně hor). Mění se jen
  bod u rohu na hraně brány a první hory (stezka uvnitř hor dál nevede), ostatní body bit po
  bitu; zlatý otisk kostry (i okno přes hranici) beze změny. Test `gate-port.test.ts`.
- **Objížďka úseku stezky** (`trail-detour.ts`; premium-landscapes.md – Kalibrace, Obchod;
  markets.md – Mýto a cesty karavan): `trailDetour(worldSeed, connection)` – o kolik map je cesta
  sítí stezek mezi uzly spojení delší, když se spojení zavře (Dijkstra po spojeních v okně
  ± `TRAIL_DETOUR_WINDOW_BLOCKS` = 8 bloků, délka spojení = počet map cesty), null = spojení není
  nebo objížďka v okně chybí; deterministické, s mezipamětí po seedech světa (strop 200 000
  spojení). `cellTrailDetour(worldSeed, cell, none)` – nejkratší objížďka spojení, která políčkem
  vedou (spojení bez objížďky v okně = `none`, výchozí `TRAIL_DETOUR_NONE` 200 map – 98. percentil
  nalezených objížděk), null = bez stezky.
  `withTrailDetour(slice, worldSeed, cell)` přidá výřezu sídla se stezkou `trailDetourMaps`
  a uvnitř hranice i tok dálkových karavan mapy – `caravansPerYear` a `caravanDetourMaps`
  (`cellCaravanFlow`, Tok karavan níž; za hranicí chybí) – `seatOnWorld` je ukládá se sídlem;
  generátor z toku karavan odhadne mýto v hodnotě mapy (`tradeDetourMapsPerYear` – landscape.md,
  Hodnota mapy; výřez bez toku z objížďky jako dřív – plán mostů, Rozhodnutí plánu 22, Úloha 4b).
  `skeletonKey` je připojí jen, když je výřez má
  (`;d…`, `;c<karavan>,<objížďky>`) – zlatý otisk kostry beze změny.
- **Tok karavan** (`world/caravans/flow.ts`; plán mostů 2026-12-04 – Rozhodnutí plánu 22;
  markets.md – Mýto a cesty karavan): `caravanFlow(worldSeed)` – očekávaný počet dálkových karavan
  za rok (`caravansPerYear`) a Σ jejich objížděk v mapách (`detourMaps` – nejvýš tolik dní cesty
  dají za mýto) na každém kusu grafu karavan (`caravanGraph` – village-trade.md, Karavany kupců):
  vnitřní spojení a kus spojení brány od přechodu hranice k vnitřnímu uzlu (klíč `bx,by,dir`)
  a uzel (`bx,by`), i bez karavan (tok 0). Bez mýt, povodní a vozových cest (den na mapu); každá
  dvojice `gatePairs` stejně často – váha `CARAVANS.perYear` ÷ počet dvojic (tak losuje
  `caravanDepartures`; ne n × (n − 1) – brány do odříznutých kapes), součet přes brány 2 ×
  `perYear`. Cesta dvojice je táž jako `planCaravanRoute` bez faktů (Dijkstra se stejnými
  remízami – uzly očíslované podle klíče); objížďka kusu = nejlevnější cesta dvojice, která jeho
  mapu objede (jako `avoid` trasy – zavřený kus brány či její vnitřní uzel pustí vjezd a výjezd
  sousední branou za hranicí, `mapsToNext`), minus přímá; nejméně 0 (sousední brána bývá levnější
  i bez mýta). Kus, který dvojice neobjede (`turnAway`; markets.md – Mýto a cesty karavan, Martin 5. 12. 2026), má místo objížďky cestu zpět k jiné bráně než výstupní (i vstupní) bez kusu, jako
  `decideAtToll`: z první mapy kusu na cestě (vstupní brána 0 – na přechodu je ještě za hranicí;
  vnitřní uzel vstupní brány `exitMaps`; spojení a výstupní brána mapa zpět k předchozímu uzlu +
  nejkratší cesta odtud; uzel celé předchozí spojení zpět); mapa dál v kusu přičte mapy zpět
  k první (`Anchor` – kotva a karavany za rok). Bez jakékoli cesty `TRAIL_DETOUR_NONE` (nemá
  nastat). Stromy nejkratších cest po vstupních branách
  a zavřených kusech, ≈ 30–70 ms na seed (měření 4. 12. 2026, seedy 1, 2, 3, 500 001), mezipaměť po
  seedech (strop 16). `caravanPairFlows(worldSeed)` – cesta každé dvojice (`maps`, kusy `stops`
  v pořadí jízdy s objížďkou pro tu dvojici). `cellCaravanFlow(worldSeed, cell)` – tok kusu mapy
  (uzel, vnitřek spojení, kus brány bez uzlu; bez objížďky s cestou zpět právě z této mapy –
  shodné s Σ `decideAtToll` dvojic, test `flow.test.ts`); mapa stezky uvnitř, kudy karavany nejezdí (spojení
  venku, kus brány za přechodem), tok 0; mimo stezku a za hranicí null. Objížďka dvojice není
  `trailDetour`: ta hledá i venku a v okně a u uzlu bere nejsnáz objízdné spojení – na části map
  s tokem (15–18 %) vyjde objížďka na karavanu delší.
- **Místo sídla** (`trail-detour.ts`; world-skeleton.md – Hranice světa; Martin 4. 12. 2026: „No ale
  průsmyky mají být jenom na hranici“): `worldSeatSlot(worldSeed, cell, slice)` = `seatSlot(slice)`,
  jen stezka mimo bránu světa vrátí null – sídlo hráče tam nejde (průsmyk je jediný typ stezky; dřívější
  pravidlo s mezí objížďky 100 map zrušeno); na bráně světa (`isBorderGate`)
  `'trail'`, jen když se tam průlom průsmyku vejde (`passFits` v `landscape/skeleton/pass-entry.ts`
  – bod pro průlom je, neleží naproti horám ani ve stopě stěny sousední strany; jinak null,
  průsmyk by nevznikl – plán
  2026-12-09-mountain-border, otázka 3), za hranicí (`insideWorld` ne) vždy null (Hranice a brány níž). Řeka v ohybu (`isRiverBend` v
  `sites.ts` – dva body řeky ne na protějších stranách) vrátí `'bend'` (jen soutok), brod v ohybu
  null – tvar nivy a meandru se do ohybu často nevejde a `seatOnWorld` by políčko vyřadil až po
  všech oknech seedů (world-skeleton.md – Řeka v ohybu jen soutok). Volá ji `seatSkeleton.slotOf`
  (`application/world-seat.ts`) pro `placeSeat` a měřicí skript `measure-premium-value` při výběru
  map; `seatSlot` výřezu se nemění (kontrola typu v generátoru, zlatý otisk kostry, uložená sídla).
  Hustotu míst měří `measure-skeleton` (objížďky míst stezky a místa průsmyku v prstencích 3–4).
- **Maska světa** (`world-mask.ts`; world-skeleton.md – Hranice po horách, Rozhodnutí plánu 1–3;
  plán `docs/superpowers/plans/2026-12-09-mountain-border.md`, Úloha 2) – vnitřek kotliny, pás hor
  a venku jako čistá funkce seedu světa; umístění hráčů nad ní (`seatWorld` – Mřížka a umístění),
  čte ji odvodnění (Úloha 6), hranice a brány (`insideWorld`, `borderGates` – Hranice a brány níž,
  Úloha 4).
  `worldMask(worldSeed)` → `WorldMask` (`inside`, `mountain`, `bounds` – obdélník vnitřku `CellRect`,
  `outer` – obdélník vnitřku i hor, `insideCount`); `WorldShape` (`bounds` + `inside`) je tvar
  světa pro umístění, `worldShape`, `worldBounds`, `isMountain`, `mountainSides(worldSeed, cell)` –
  strany mapy uvnitř (N, E, S, W), za kterými je hora; `borderRadiusAt(worldSeed, angle)` –
  poloměr před převodem na políčka; `circleShape(r)` – kruh `x² + y² ≤ r²` pro malé světy v testech.
  Výpočet (`computeMask`) ve čtverci ±(`radius.maxMaps` + největší šířka hor + 1): poloměr
  `r(θ) = meanMaps + swingMaps · (2n − 1)` oříznutý na `minMaps`–`maxMaps`, `n` =
  `(1 − detailShare) · n₁ + detailShare · n₂` – periodický hodnotový šum po obvodu (`ringNoise`:
  uzly `cellUnit(base, sůl, k mod K, 0)`, mezi nimi `fade`; úhel `detAtan2`), soli `borderRadius`,
  `borderDetail`; uvnitř `x² + y² ≤ r²`. Pak do ustálení (pojistka `SETTLE_ROUNDS` – nad ní chyba):
  4-souvislá složka s (0, 0) (`keepCentralComponent`), díry (`fillHoles` – BFS od kraje), zářezy
  hor jedné mapy (`fillNotches` – mimo vnitřek se 3–4 sousedy uvnitř) a výběžky jedné mapy
  (`peelSpikes` – uvnitř s venkem N i S nebo E i W). Hory (`markMountains`): mimo vnitřek ve
  4-vzdálenosti `d ≤ w(θ)` od vnitřku, `w = 2 + ⌊4m⌋` (`mountainMaps` [2, 5], `mountainKnots` 8,
  sůl `mountainWidth`). Výsledek `Uint8Array` nad `outer` (0 venku, 1 hory, 2 uvnitř), mezipaměť
  po seedu (strop 8, pak vyprázdnit). Čísla `WORLD_BORDER` (`world/rules-world.ts`; dřívější kruh
  `radiusMaps` zanikl i na mapě světa – ta kreslí obrys masky). Změřeno: seed 500 001 – 31 401 map uvnitř, hraniční mapy
  88–112 map od středu, pás hor většinou 2–3 mapy; seed 20 270 101 – 30 392 map, 89–109 map, pás
  většinou 4–5; 400 seedů: 5–95 % uvnitř 29 600–33 600 (krajní 27 900–35 700). Test
  `world-mask.test.ts`.
- **Hranice a brány** (`border.ts`, `world-mask.ts`; world-skeleton.md – Hranice světa, Martin 4. 12. 2026: „Zatím a“; Hranice po horách, Martin 9. 12. 2026 – Rozhodnutí plánu 7; plán mostů –
  Rozhodnutí plánu 19–21): `insideWorld(worldSeed, cell)` (`world-mask.ts`) = vnitřek masky světa
  (`worldMask(seed).inside`) – hory ani venku uvnitř nejsou; tam nikdo nedojde (rozkaz přejít,
  zásilka, trh, ves syna, místo sídla, popis světa, zprávy). `insideWorldOrFrame(worldSeed?, cell)`
  – bez seedu světa (testy jádra – `ShipmentDeps.worldSeed`, `MarketDeps.worldSeed` chybí) kruh rámce
  `WORLD_BORDER.frameMaps` jako `placeNewcomer`. `borderGates(worldSeed)` – brány (`BorderGate`):
  spojení stezky (bloky kolem obdélníku vnitřku `worldBounds` a o blok na západ a jih, na východ
  a sever) s právě jedním uzlem uvnitř – nad syrovou sítí (`trailEdgeRaw`); cesta (`trailPathRaw`)
  od vnitřního uzlu (`inner`) k prvnímu
  políčku mimo vnitřek – to je vždy hora (každý soused vnitřku mimo něj je v pásu hor) –, `crossing`
  = poslední políčko uvnitř (hraniční mapa pod horami), `cell` = brána – na přechodu, a když má
  přechod řeku kostry, první průchod (`seatSlot` `'trail'` – jen stezka) dovnitř po spojení; bez
  průchodu až k uzlu zůstane na přechodu (místo průsmyku tam pak není, jako na uzlu – křižovatce –
  u hranice). Obvod (`borderRing` – hraniční mapy masky: uvnitř se sousedem N, E, S, W mimo vnitřek)
  se řadí kolem středu celočíselně (polorovina a vektorový součin, bez úhlů; vnitřek je hvězdicovitý
  kolem (0, 0) – Rozhodnutí plánu 1); pořadí `index` proti směru hodin od východu podle polohy
  `crossing` na obvodu, `mapsToNext` = hraniční mapy k přechodu další brány (součet = obvod, 561–598
  map) – cesta za hranicí k sousední bráně, den na mapu (karavana, které je mýto brány drahé, vjede
  sousední branou – Martin 4. 12. 2026: „Ano“; Otázka 1 plánu mostů). Spojení s oběma uzly uvnitř,
  které vnitřek opustí jen ohybem (přes hory), bránu nemá a ruší se (Tříděná síť stezek výš).
  `isBorderGate(worldSeed, cell)` – políčko je brána. Mezipaměť po seedech
  světa (strop 64), pole i brány zmrazené; výsledek nezávisí na pořadí dotazů. Graf kostry, výřezy,
  `seatSlot` ani zlatý otisk se nemění – brána mění jen `worldSeatSlot` (Místo průsmyku výš).
  **Změřeno 9. 12. 2026** (maska; seedy 1, 2, 3, 500 001): bran 33, 27, 33, 29 (20 270 101: 33,
  4242: 34; s kruhem 4. 12. 2026 30, 28, 32, 25); `mapsToNext` medián 16–21, nejvýš 40–62, nejméně
  0–4 (0 = dvě brány na jedné mapě – seed 3, brány 3 a 4); posunuto kvůli řece 3, 1, 1, 4 (nejvýš
  o 6 map); bez místa průsmyku 0, 1, 4, 1; vnitřní spojení s ohybem přes hory 1, 0, 1, 0. Výpočet
  40–95 ms na seed včetně masky a odvodnění.
- **Zastávky stezky** (`trail-stops.ts`; markets.md – Rozhodnutí plánu 4, bod 5):
  `trailPath(worldSeed, connection)` – políčka spojení (`TrailConnection` – uzel bloku a směr `E` nebo
  `N`) od uzlu bloku k druhému uzlu v pořadí cesty, každé jednou (12–39 políček, tvar jako úseky
  v `trails.ts`) – celá syrová cesta, i u brány za první horou (karavany jedou po jejích indexech),
  null = spojení v tříděné síti není (`cut`). `trailStops(worldSeed, cell)` – zastávky políčka `MerchantStop`
  (`types-market.ts`: `key` `<blok x>,<blok y>,<E|N>`, `seed` = `deriveSeed(worldSeed, 'merchants:' + key)`,
  pořadí `index` na cestě od prvního uzlu a její délka `length`) ze spojení 3 × 3 bloků kolem, seřazené
  podle `key`: mimo uzel jedna, uzel za každé spojení, které v něm končí, bez stezky `[]`; jen
  z ponechané části spojení (`keptTrailPath` – u brány po první horu), `index` a `length` na celé
  cestě `trailPath`. Jen čte graf
  kostry – žádná nová sůl ani verze. Plán kupců ze zastávek: village-trade.md – Cizí kupci – plán.
  **Ves je dostane jen z výřezu svého sídla** (`VillageRepository.merchantStopsOf`, adaptér
  `village-repository.ts` jen načte řádek sídla a zavolá čistou funkci
  `settlementMerchantStops(worldSeed, cell, skeleton)` vedle `trailStops`): krajina se generuje
  z uloženého výřezu, ne z políčka (world-skeleton.md – Uložení), takže sídlo bez výřezu
  (`settlement.skeleton` null) nebo bez stezek v něm (`skeleton.trails` prázdné) má `[]`, i když jeho
  políčkem stezka kostry vede; `[]` má i odříznuté sídlo bez políčka světa (`cell` null). Jinak
  `trailStops(worldSeed, políčko)`; neznámé sídlo null (adaptér). Seed světa je
  proto povinný parametr `createVillageRepository(db, worldSeed)` všude, kde se úložiště zakládá.
- **Brody stezky** (`trail-fords.ts`; markets.md – Mýto a cesty karavan, plán mostů 4. 12. 2026 –
  Rozhodnutí plánu 6): `trailFords(worldSeed, connection)` – indexy políček `trailPath`, kde stezka
  mapy přechází řeku kostry (`riverCrossings` výřezu ≥ 1; brod `seatSlot === 'ford'` vždy),
  vzestupně, zmrazené; spojení, které není, a spojení bez řeky `[]`. Tam
  karavana za povodně stojí (`fordsClosedOn` – village-disasters.md, Povodeň). Brod přes potok
  zná až krajina mapy – `trailStreamFords` (`world/caravans`, village-trade.md – Karavany kupců –
  trasa; `FLOODED_FORDS.caravanStreams` true – Martin 4. 12. 2026). Mezipaměť po seedech světa
  (strop 200 000 spojení, jedna `createSkeletonCache` na spojení) – výsledek nezávisí na pořadí dotazů.
- **Počasí prázdné mapy** (`world/cell-weather.ts`; plán mostů – Rozhodnutí plánu 9):
  `cellWeatherSeed(worldSeed, cell)` = `deriveSeed(worldSeed, 'weather:x,y')` – seed počasí mapy bez
  sídla (povodeň a zavřený brod na cestě karavany); jen server, seed světa klient nezná. Mapa se
  sídlem bere svůj `settlement.weather_seed` (village-disasters.md – Počasí kraje).
- **Brody na cestě výpravy** (`world/route-floods.ts`; plán mostů – Úloha 18): `routeRiverSteps(worldSeed,
from, to)` – mapy cesty krokem k cíli (jako `cellsToward`) mezi domovem a cílem, kde vstup od
  předchozí mapy a odchod k další leží na různých obloucích obvodu mezi body řek výřezu
  (`perimeterPosition` ze `sites.ts`; střed strany pro krok rovně, roh pro šikmý). `RouteFord`
  { `step`, `weatherSeed` } dá use-case `routeFloodFords` (`application/nearby.ts` – políčko bez
  sídla `cellWeatherSeed`, mapa sídla seed počasí ze souhrnu jeho vsi, sídlo bez vsi nebo s mostem
  přes řeku – `riverBridge` v souhrnu – brod nemá). Den průchodu podle úseků map a čekání do
  `fordsOpenFrom` – `legFloodWaits` (Tempo cest mezi vsemi níž; village-trade.md – Výprava na trh,
  vassalage.md – Zásilky).
- **Místa** (`sites.ts`): `riverCrossings(slice)` – obvod 0–511 (S od západu, E od jihu, N od
  východu, W od severu), body řek ho dělí na oblouky, přechody = oblouky s bodem stezky − 1;
  `seatSlot(slice)` = `'dry'` (null), `'river'`, `'trail'`, `'ford'` (1 přechod), jinak null
  (pramen, soutok řek, křižovatka, konec stezky, víc brodů, řeka i stezka bez přechodu);
  `isDry(slice)` – bez řeky i stezky; `isTrailOnly(slice)` – stezka bez řeky, i křižovatka a konec
  stezky (pramen, soutok, brod a řeka ne).
- **Ves syna na suché mapě nebo na stezce** (Otevřené otázky 3 – Martin 8. 11. 2026: „NPC budou mít
  normální mapy. Prémiové jen lidští hráči.“; na stezce markets.md – Rozhodnutí plánu 4, bod 11 –
  Martin 22. 11. 2026: „ok“; `dry-cell.ts`, `new-village.ts`): `targetSettlement` (odchod hráče
  i schránka odchodů správce) – obsazené políčko ve směru (vlastní sídlo k použití, cizí mapa), suché
  políčko a políčko se stezkou bez řeky (`isTrailOnly`) zůstanou; volné políčko s řekou (i brod,
  pramen a soutok, i když jimi vede stezka) nahradí nejbližší bez řeky a bez cizí mapy –
  `sonCellNear(worldSeed, from, target, allowed, cache?)` nad `nearestCellAround`: `target`, pak
  prstence kolem něj do `WORLD.sonDryRings` = 2; v prstenci napřed sousedé výchozí mapy, pak blíž
  `target`, pak pořadí `ringCells`; výchozí mapa nikdy (návrh Clauda). Vlastní sídlo na náhradním
  políčku se použije jako na sousedním (opakovaný i souběžný odchod týmž směrem najde totéž)
  a vlastní sídlo bez vsí tak, jak je uložené – výřez a seed se mu nemění, ani když je bez výřezu
  a kostra tudy stezku vede. Cíl vybírá `worldTarget` bez zápisu – sdílí ho náhled v okně odchodu
  (`leaveTargets`, village-people.md – Odchod do nové vsi). Žádné v dosahu → `NO_DRY_MAP_THERE` (odchod syna po pohřbu i schránka
  správce zkusí další směr). **Nové sídlo** (`newMap` v `new-village.ts`, jedna mezipaměť kostry na
  odchod): suché je bez výřezu a bez verze `skeleton` (krajina z `cellLandscapeSeed` jako dřív), na
  stezce bez řeky a na suché mapě u hor nese výřez políčka (`skeletonSlice`), verze
  `cellSkeletonVersions` a seed `emptyCellLandscape` – tatáž krajina i překážky, jako měla prázdná
  mapa, kudy šla vojska a výpravy.
  Ves na stezce má od založení hotovou zemskou stezku do všech jejích směrů (`withSkeletonRoute`)
  a zastávky kupců z uloženého výřezu (Zastávky stezky). Odříznutý rod je suchý vždy; sídla hráčů
  (`placeSeat`, `seatSlot`) beze změny.
- **Zlatý otisk celé kostry** (`golden.test.ts`, okno 32 × 32, seed 20270101): klíč výřezu
  - `seatSlot`, hodnota 4065472257; vedle otisku samotných řek (2978999827). Po ostrém spuštění
    se nesmí změnit.
- **Hustota** (8. 11. 2026, okno 200 × 200, seedy 1, 2, 3, 20270101): stezka 7,5–8,4 % map, řeka
  10,8–12,3 %, řeka i stezka 0,8–1,0 %, suchá 80,3–82,5 %; sídlo `river` 9,9–11,2 %, `trail`
  6,6–7,3 %, `ford` 0,46–0,64 % (≈ 1 ze 170), ostatní (null) ≈ 0,6 %.
- **Kontrola vývojových sídel:** `npm run skeleton-check` (`packages/server/scripts/skeleton-check.ts`,
  jen čte; DB podle `DATABASE_URL`, seed podle `WORLD_SEED`) vypíše aktivní sídla na mřížce, jejichž
  uložený výřez (`settlement.skeleton`) se liší od `skeletonSlice(worldSeed, políčko)`.
- **Testy** (`world/skeleton/__tests__/`): sled odtoku se nevrací, povodí po proudu neklesá,
  sousedé se shodnou na každé hraně okna 64 × 64, výřez sám = výřez po 4000 jiných dotazech,
  hustota řek 8–14 % (okno 200 × 200), zlatý otisk řek (okno 32 × 32, seed 20270101 – po ostrém
  spuštění se nesmí změnit).
- **Měření** (8. 11. 2026, okno 1000 × 1000, seedy 1, 2, 3, 7, 20270101): řeka 11,7–12,1 % map
  (≈ 1 z 8,5), z toho 58 % rovně ze S na J, soutok i pramen ≈ 0,05 %. Šířky výtoku se stropem
  povodí 12 000 (8. 11. 2026, okno 1000 × 1000, seedy 1, 2, 3, 7, 20270101): 25 m 17,8 %,
  30 m 17,5 %, 35 m 18,7 %, 40 m 15,7 %, 45 m 30,3 % (dřív se stropem 2000: 14, 9, 11, 7 a 60 %).
  Okno 1000 × 1000 od severu ≈ 2,2 s, samostatný výřez bez mezipaměti nejvýš ≈ 8 ms (měřeno při
  vytíženém stroji).

## Vstup nováčka (odříznutá krajina, výběr pána)

Pravidla: `docs/design/newcomers.md`. Use-casy v `application/newcomers.ts`.

- **Odříznutý rod:** `enterGame` bez pozvánky založí sídlo jen v místní mřížce rodu
  (`settlement.local_x/local_y` = (0, 0), `grid_*` null, krajina `isolatedLandscapeSeed(worldSeed,
hráč)`) a rod s `house.placed_at` null. Pozvaný je na mapě hned (`placed_at` = založení).
  `Settlement.localCell`, `isIsolated(settlement)`; `House.placedAt`, `House.newcomerSince`.
  Migrace `0038_newcomers` (dosavadní rody `placed_at = created_at`, výchozí `now()`).
  Krajina odříznutého sídla je průměrná mapa s verzí `PREMIUM_SEAT_VERSIONS` (`premium: 2`) bez
  typu a bez výřezu – podle toho ji generátor pozná a dorovná assety na cíl (`requestedAssets`
  v `landscape/generate.ts`, Martin 2. 12. 2026; landscape.md – Dorovnání assety); vsi synů
  (`CURRENT_LAYER_VERSIONS`) zůstanou bez assetů a umístění do světa krajinu nemění.
  Sídelní sídlo pozvaného má prémiovou krajinu podle místa kostry (`Settlement.premiumType` –
  landscape.md, Přidělení typu; `seatOnWorld`); odříznuté sídlo je suché a suchá mapa od 2. 12.
  2026 typ nenabízí – `isolatedSeatType` null, průměrná krajina (návrh Clauda, otevřená otázka);
  vsi synů průměrnou, umístění shluku typ nemění.
- **Vsi syna** v odříznuté krajině: `targetSettlement` → `isolatedTarget` – soused v místní mřížce,
  seed `isolated:<rod>:x,y`, unikátní index `settlement_local_idx` (hráč + místní poloha). Zápis je
  podmíněný: `settlements.create` s `localCell` v transakci zamkne řádek rodu `FOR SHARE`
  (`placed_at IS NULL`) – umístění (`claim`) počká; rod mezitím umístěný → null a odchod pokračuje
  větví světa s čerstvým sídlem (`settlements.find`).
- **Nikdo ho nevidí:** adresář (`nearestHouses`, `entriesOf` – jen `placed_at IS NOT NULL` a sídlo
  s `grid_*`), `openNegotiation` (odříznutý jen žádá o pána – `newcomer: true`; na odříznutý cíl
  `NEWCOMER_REASONS.isolatedTarget`), `declareWar`, plán a vyslání tažení (zrušeno, groups.md, bod 1),
  `announcePassage` (oba rody), zásilky mezi hráči (`crossesIsolation` v `shipments.ts`),
  `issueInvite` (`INVITE_NEEDS_PLACEMENT`). Ochrana nováčka: dokud `placedAt` null, je rod chráněn
  vždy (`houseProtectedUntil` → `ISOLATED_PROTECTION_UNTIL`, štít v panelu se neukáže), pak běží od
  `placedAt` (`playerHousesSince`).
- **Žádosti:** `requestLords` – 1–5 rodů z `newcomerStatus().offer` (`WorldDirectory.offerCandidates`
  → `lordOffer`, bez už žádaných), jednání `negotiation.newcomer` s holou přísahou; první úspěšná
  žádost zapíše `newcomer_since` (`markNewcomerSince`). Pán jen přijme / odmítne
  (`counterNegotiation` → `onlyAccept`); odmítnutí všemi → upozornění `newcomer-rejected-all`.
- **Umístění** `placeNewcomer(deps, tx, …)` v transakci jednání (`NegotiationTx.placement`, adaptér
  `adapters/newcomer-placement.ts`): advisory zámek umisťování → podmíněné `placed_at IS NULL`
  (prohra = „Nováček už má pána.“) → `placeCluster` celého shluku (vazal u sídla pána, svobodný
  co nejdál od ostatních – `seed` žádosti = `isolatedLandscapeSeed` hráče) → `moveIsolated` jedním UPDATE → vazalství `origin` `newcomer` /
  `newcomer-lot`; `moveIsolated` bere stejná sídla jako `isolatedCells` (bez `pending_owner_id`).
  Žádost nováčka (`openNegotiation` s `newcomer`) se zapisuje pod zámkem řádku rodu
  (`PlacementTx.lockIsolated`, `FOR UPDATE`): souběžné výběry dohromady nejvýš
  `NEWCOMERS.maxChoices`, po umístění žádná; `startFree` žádosti stáhne až po úspěšném umístění
  (plný svět – `WorldFullError` – vrátí důvod `NEWCOMER_REASONS.worldFull` a žádosti zůstanou).
  Los (`drawNewcomerLot`) v transakci zamkne vylosovanou žádost (`getForUpdate`, musí být `open`,
  jinak los příští kolo) – stejné pořadí zámků jako přijetí; chyba jednoho rodu kolo nepřeruší
  (vyhodí se na konci); plný svět (`WorldFullError` z `placeSeat` / `placeCluster`) není chyba –
  nováček čeká dál a los se zkusí příští kolo. `acceptNegotiation` ho volá **před** změnou stavu jednání; ostatní žádosti zavře
  `closeNewcomerRequests` až po transakci (jiné řádky jednání se v ní nezamykají – bez uváznutí;
  zaniklé `ended` → pozdější přijetí „Nováček už má pána.“, pánům `newcomer-taken` a po transakci
  do kroniky `negotiation` `withdrawn`). Přísaha losem jde po transakci do kronik pána i nováčka jako
  přísaha z jednání (`negotiation-accepted`, ref `newcomer-lot:<rod>`); přijetí žádosti pánem zapíše
  `negotiation-accepted` už `acceptNegotiation` (žádost nese přísahu) – absence.md, zprávy do kroniky.
- **Kostra při umístění** (world-skeleton.md – Hustota a stejné podmínky, Úloha 13): odříznuté
  sídlo je suché (bez typu – `isolatedSeatType`), `placeNewcomer` přesune shluk jen na suchá políčka
  (`placeCluster(…, seatSkeleton.isDryCell)`; seed světa z `NegotiateDeps.worldSeed` – bez něj
  bez podmínky). **Svobodný bez vsi** (`startFree`, stažení žádosti, los bez pána; shluk = jen
  sídlo) se místo přesunu přesídlí (`reseatFree`): `PlacementTx.seatWithoutVillage` → `seatOnWorld`
  (co nejdál od ostatních, typ podle místa, `lastPremiumType` + `premiumTypeCounts` z transakce) →
  `PlacementTx.reseatIsolated` – v úložném bodě zamkne řádek sídla `FOR UPDATE` (zakládání vsi
  drží `FOR KEY SHARE` přes cizí klíč) a podmíněně (sídlo odříznuté a bez vsi) přepíše polohu,
  seed, verze, typ a výřez; obsazené políčko nebo mezitím založená ves → false a nové kolo
  (`PLACEMENT_ATTEMPTS`), s vsí přesun shluku. `lastPremiumType` vrací jen typ sídel s vsí nebo
  archivovaných – typ odříznutého sídla bez vsi hráči nepatří. Web: `startFreeForPlayer` a stažení
  žádosti běží pod zámkem hráče (jako založení vsi); klient po přechodu odříznutý → umístěný bez
  vsi načte stránku znovu (nová krajina).
- **Svobodný:** `startFree` stáhne žádosti (`withdrawn`) a umístí bez pána; `withdrawNegotiation`
  na otevřenou žádost odříznutého (`withdrawNewcomerRequest`) = `startFree`. **Volba cesty před
  vsí:** `newcomerFoundingReason` (`choosePath`) – `foundVillageForPlayer` odmítne založit ves
  odříznutému bez `newcomerSince`. **Týden:** `expireNewcomerWaits` v `runWorldTasks` (worker) –
  `waitingNewcomers` = všechny odříznuté rody; po `NEWCOMERS.waitDays` od první žádosti los
  `deriveSeed(accountSeed, 'lot')` mezi živými neodmítnutými (seřazenými podle id), jinak svobodný;
  rod bez žádosti týden od založení (`newcomerLotAt`) začne svobodný. **Los běží celý pod zámkem
  hráče** (`NewcomerWorldDeps.locks.run`, jako `startFreeForPlayer` a `foundVillageForPlayer` na
  webu; pořadí zámek hráče → transakce umisťování) – přesídlení sídla (Svobodný i los s pánem) se
  tak nepotká se zakládáním vsi téhož hráče; zámek drží jen los jednoho rodu, chyba rodu kolo
  nepřeruší.
- **Lov odříznutého** (hunting.md – Lov odříznutého nováčka): ves v místní mřížce (sídlo i ves syna)
  loví ve výpravě místní mřížky rodu – `JourneyState.localGrid`, domov na `Settlement.localCell`,
  mapa z krajiny vsi (`JourneyCells.villageMapOf`), lovci mapu vsi neopustí (`leavesLocalMap`),
  bez znalosti rodu a války ([journey.md](journey.md) – Lov). Během lovu ovládá výpravu jako každá ves;
  bez lovu jsou výpravy odříznutého dál `unreachable` (`musterExpedition` – `homeOf`). Scéna a pohled: `homeCellOf` (místní políčko místo
  políčka světa), pokračování stezek sousedů odříznuté sídlo nemá (`viewOf` – `mapCell` bez
  `SEAT_CELL`).
- **Panel rodu odříznutého:** adresář ho nezná, proto `WorldDirectory.isolatedEntriesOf` (sídlo
  v místní mřížce) – vlastní rod v panelu a nováček v žádosti u pána. `HousePanelData.isolated`,
  `inviteReason` (`INVITE_NEEDS_PLACEMENT`), `PanelNegotiation.newcomer`; `NewcomerRequest.lordName`.
- Web: server actions `newcomerStatusAction`, `startFreeAction`, `requestLordsAction` (`lib/house.ts`),
  rozhraní [web-ui.md](web-ui.md) – Nováček v rozhraní. e2e `e2e/newcomers.spec.ts`; ostatní e2e
  umísťují hráče bez pozvánky zápisem do `bohemia_test` (`e2e/placement.ts`).
- **Souběžný zápis do mřížky:** pozvaný (`enterGame`) a odchod ve světě (`targetSettlement`)
  zapisují bez zámku umisťování – `moveIsolated` běží v úložném bodě (savepoint) a obsazené políčko
  (unikátní index) vrátí false; `placeNewcomer` zkusí `PLACEMENT_ATTEMPTS` (3) s čerstvou mapou
  obsazení, pak výjimka (zruší i `claim`). `expireNewcomerWaits` chybu jednoho rodu nepřeruší.
- Ochrana: upozornění „ochrana končí“ (`playerHousesSince`) jen u rodů s `placed_at`, od umístění.
  `update-user` (Better Auth) jazyk nemění – `databaseHooks.user.update.before` pole `language`
  smaže přímo z dat změny (`dropLanguage` v `lib/auth-hooks.ts` – Better Auth výsledek hooku jen
  přimíchá); mění ho jen registrace a `chooseLanguage`.
- **Známé omezení – výkon `placeCluster`:** hledá po prstencích od každého cíle a u každého posunu
  kontroluje každou buňku shluku proti všem obsazeným mapám (`occupied.some` – lineárně),
  poloměr až k nejvzdálenější mapě + odstup. S tisíci map a mnoha cíli (`sameLanguage`) to roste
  zhruba kubicky a běží pod globálním zámkem umisťování uvnitř transakce jednání – umístění se
  řadí za sebe. Zatím neopraveno (index obsazení podle políček by stačil).
- Testy: `__tests__/newcomers.test.ts`, db `newcomer-placement.db.test.ts` (souběh dvou pánů,
  souběžné žádosti, úložný bod přesunu), `world-directory.db.test.ts` (odříznutý rod v adresáři
  není).

## Rod

- Tabulka `house` (`packages/db/src/schema/house.ts`), port `HouseRepository`
  (`application/houses.ts`). Hráč má nejvýš jeden živý rod (`ended_at IS NULL`); `lord` = hlava rodu
  (ves + číslo osoby). Hráčův muž a jeho převod: `application/player-lord.ts`, viz
  `village-people.md` – „Hráčův muž a vlastní ves“. Senior rodu (`house.senior`, sloupce `senior_*`)
  a práva ve vsích rodu: `village-people.md` – „Seniorát a práva ve vsích rodu“. Nástupnictví hráče po smrti jeho muže (los, kredit,
  `house.succession_day`, upozornění `'player-succession'`): `village-people.md` – „Nástupnictví hráče“.
  Konec rodu (hráčova i NPC) jde jediným místem `endHouse` (`application/escheat.ts`) – rod s pánem
  nechá vsi a vazaly pánovi jako odúmrť: `vassalage.md` – „Vymření rodu a odúmrť“.
- **Historie hlav rodu** (family-tree.md – Historie hlav rodu, kmen rodokmenu): tabulka
  `house_lord` (`houseLord` v `schema/house.ts`, migrace `0067_house_lord`) – řádek na vládu,
  primární klíč `(house_id, from_day, lord_village_id, lord_person_id)` (osoba v klíči – vláda
  kratší než den, kdy otec i syn zemřeli týž den, má `from_day = to_day` a stejný den začátku jako
  další), `to_day` null = vládne dnes, `name` jméno zemřelé hlavy (null – bez jména, nebo dnešní
  hlava – jméno živě ze stavu vsi), `lord_village_id` +
  `lord_person_id` = kdo vládl (ves a číslo osoby v den nástupu, bez cizího klíče – ves může
  zaniknout; stěhování ho nemění, totožnost napříč vsemi dá rodokmen); smazání rodu řádky smaže
  (`on delete cascade`), konec rodu (`end`) je ponechá. Port `HouseRepository`: `lordHistory`
  (od nejstarší vlády, typ `HouseLordRecord`), `fillLordHistory` (převod rodu bez historie –
  jediný `INSERT … SELECT … WHERE NOT EXISTS … ON CONFLICT DO NOTHING`, true jen když vložil)
  a `commitSuccession` s `deadName`: v jedné transakci s podmíněným zápisem nástupnictví uzavře
  otevřený řádek (`to_day` = den smrti, `name = COALESCE(name, deadName)`) a vloží nový od dne
  smrti s osobou nové hlavy (`lord`); `dead` = zemřelá hlava – stejný den smrti projde, jen když je
  hlavou rodu stále ona (otec i syn zemřeli týž den). `lordHistory` řadí `from_day`, pak uzavřené
  před otevřenou (`to_day NULLS LAST`). Souběžné volání, které nástupnictví nezapíše, historii
  nemění. `setLord` (stěhování téže osoby) historii nečte ani nepíše. V testech `InMemoryHouses.lords`. Převod a čtení:
  `ensureLordHistory` – `village-people.md` – „Rodokmen (family-tree.md)“.
- **Rod pod NPC** (population.md – Rod převezme NPC; plán 2026-12-12-restart-npc – Úloha 1): rod,
  který hráč opustil, drží dál vsi pod **NPC účtem** – řádek `user` bez řádku `account` (přihlásit
  se nejde), id `npcAccountId(houseId)` = `npc-<houseId>`, jméno „NPC“, e-mail
  `npc-<houseId>@npc.invalid`. Poznávací znak je rod: `kind 'npc'` a `holdsVillages(house)`
  (`playerId` není null; povýšený vesničan má null). Předání = port `HouseHandOverRepository`
  (`application/hand-over.ts`), adaptér `db/adapters/hand-over-repository.ts`: jedna transakce se
  zámkem řádku rodu – NPC účet (`ON CONFLICT DO NOTHING`), rod `player_id` → NPC a `kind` →
  `'npc'`, nearchivovaná sídla hráče (i sídelní; předávané jinému čeká dál na téhož příjemce)
  a sídla čekající na hráče (`pending_owner_id`), živé výpravy (`journey.player_id` – stav výpravy
  se nemění), otevřené a nesené dialogy, živé správy cizích vsí, kde rod je správcem
  (`kind 'player'` → `'npc'`). Rod hráči nepatří → `null` (opakování i souběh). Typ prémiové
  krajiny (`premium_owner_id`), upozornění, pozvánky, nástupnictví bez losu a posun času zůstávají
  hráči. `HouseRepository.activeOf` hledá bez filtru druhu – vrátí i rod pod NPC podle NPC účtu.
  V testech `InMemoryHandOver` (`InMemoryJourneys.owners` = sloupec `journey.player_id`).
- Křesťanství rodu (`christianity.md`): `house.christianity_known_year` (objev, nezmizí) a
  `house.baptized_day` (křest); `HouseRepository.markChristianityKnown` / `markBaptized` zapisují
  podmíněně (jen poprvé, křest až po objevu). Roční úloha světa `advanceChristianity`
  (`application/advance-christianity.ts`, v `runWorldTasks`): rodům bez objevu přehraje los
  `discoveryYear(houseFaithSeed(worldSeed, id), firstDiscoveryYear(den založení), letošní rok)`
  (seed rodu `deriveSeed(worldSeed, 'house:' + id)`; los roku Y padá 1. 1. Y – rod založený během
  roku losuje poprvé příští 1. 1.), zapíše rok objevu, hráči pošle upozornění `'christianity-known'`
  a do kroniky vsi vojvody schránkou `christianity-known` („Rod se dozvěděl o novém Bohu.“, `ref`
  `christianity-known:<rod>:<ves>`). NPC rod (`kind: 'npc'`, živé vazalství – povýšení) se pokřtí
  k 1. 1. roku `npcBaptismYear` (objev a k tomu 1–20 let, los `'npc-baptism'` ze seedu rodu):
  nejdřív `sendRodBaptized` (událost `{ kind: 'rod-baptized', houseId, npc?, lord? }` do schránky
  všech vsí rodu, `ref` `rod-baptized:<rod>:<ves>`), pak `markBaptized`. Vsi rodu: NPC rod –
  spravované vsi (`listByStewardHouse`, `npc`), hráč – všechny vsi aktivních sídel i ty, které řídí
  NPC rod, ves vojvody (`House.lord`) s `lord`. Co ves s událostí udělá (`baptizeVillage`) a křest
  hráčova rodu (`baptizeLord`, ves vojvody pokřtí hned): `village-people.md` – Křest a víra. Výpis rodů:
  hráčovy `playerHousesSince(new Date(0))` a `waitingNewcomers()` (jen `kind 'player'`), NPC přes
  `vassalages.allActive()` a rody pod NPC přes `HouseRepository.npcHoldingHouses()` (plán
  2026-12-12-restart-npc – Úloha 2): rod pod NPC se pokřtí po losu NPC (`npcBaptismYear`, den světa,
  bez upozornění) a událost `rod-baptized` jde do jeho vsí jako u hráče (vojvoda `lord`, bez `npc`). Rod hráče losuje do roku **svého dne**
  (`playerDay(den světa, offsets.offsetOf(hráč))` – posun času hráče, `accounts.md`), NPC rod do
  roku dne světa; upozornění i zápis do kroniky nesou den hráče. Worker drží v paměti (`done`:
  `ChristianityMemory`) po rodu rok jeho dne, za který už losoval, a rok světa, za který prošel
  NPC rody – skok času hráče přes 1. 1. tak rod znovu losuje; jinak by každou minutu přehrával los neznalých rodů (1 000 rodů od 520: první běh v roce 870 ≈ 95 ms,
  opakovaný bez paměti 8–50 ms, s pamětí ≈ 0); opakovaný běh bez paměti nic nezdvojí.
- Rod vsi pro varování před vojskem (kdo rozhoduje, hradiště pána, doména hradiště – port
  `AlarmOwnerPort`, adaptér `db/adapters/alarm-owners.ts`): `war.md` – „Varování, poslové a útěk do
  hradiště“ (Ú6).

## Adresář rodů

- Port `WorldDirectory.nearestHouses` (`application/world-directory.ts`), adaptér
  `packages/db/src/adapters/world-directory.ts`, in-memory `__tests__/in-memory-world-directory.ts`;
  v `GameDeps.worldDirectory`. Use-case `housesNear(deps, { viewerId, today, limit })` vrací
  `PublicHouse[]` podle vzdálenosti sídelních sídel od sídla diváka (vlastní rod vynechán).
  `publicHouseOf(entry, center, today)` skládá `PublicHouse` z jednoho záznamu; port má i
  `entriesOf(houseIds)` (záznamy konkrétních živých rodů – páni, vazalové, pozvaní, vlastní rod).
- **Jazyk rodu je veřejný:** `house.language` (sloupec s výchozí `cs`, migrace `0037_language`) nese
  `House.language` a `PublicHouse.language`; rod ho dostane z účtu při založení a nemění se.
  Z adresáře ho použije pořadí nabídky pánů a umístění svobodného nováčka (newcomers.md).
- **Co je veřejné** (vassalage.md – Přehled pána; Martin 2. 11. 2026: „rodokmeny šlechty jsou
  prakticky veřejné“): jméno hlavy rodu, poloha sídla, vzdálenost, počet aktivních vsí a muži rodu
  od 16 let (`PUBLIC_MAN_MIN_AGE`) s jménem, věkem a názvem vsi. **Nic dalšího** – zásoby, výzbroj,
  koně, lidé vsí ani seed počasí. `PublicHouse` se skládá pole po poli (ne kopií souhrnu) a test
  hlídá, že odpověď neobsahuje klíče `arms`, `horse`, `stores`, `people`, `weatherSeed`.
- Přehled vsí pro obchod (`marketOverview`, `application/market.ts`) čte jen jméno hlavy rodu z téhož
  souhrnu a nic dalšího nezveřejňuje (`village-trade.md` – Přehled vsí).
- Data jdou ze souhrnu vsi (`VillageDigest.publicLineMen`, verze 2) – stav vsí se nenačítá. Ves bez
  souhrnu současné verze se v adresáři nepočítá, dokud ji worker neuloží.
- **Dotaz**: jeden SQL na živé rody se sídelním sídlem (řazení
  `greatest(abs(grid_x − cx), abs(grid_y − cy))`, pak id rodu, `LIMIT`) a jeden na souhrny vsí
  vybraných rodů. **Změřeno** (5. 11. 2026, lokální Postgres, 1 000 rodů s vsí a souhrnem, limit 20):
  ≈ 2,4 ms celkem (db test `world-directory.db.test.ts` čas vypisuje).

## Upozornění mezi hráči

- **Tabulka `player_notice`** (migrace `0015_player_notice.sql`, schéma `schema/player-notice.ts`):
  `id` (bigserial – roste, stojí na něm `after`), `player_id` → `user` (cascade), `kind`,
  `payload` (jsonb, data podle druhu), `game_day`, `created_at`, `read_at` (null = nepřečtené);
  index `(player_id, id)`.
- **Port** `NoticeRepository` (`application/notices.ts`): `post` (id, čas a `read_at` doplní
  úložiště), `after(playerId, afterId, limit)` (jen upozornění hráče, rostoucí podle id),
  `markRead(playerId, upToId)` (jen jeho, do `upToId`). In-memory `__tests__/in-memory-notices.ts`,
  adaptér `db/src/adapters/notice-repository.ts`, `GameDeps.notices`.
- **Druhy** (`PlayerNoticeKind`, unie – další úlohy ji rozšiřují): `invite-accepted` (pozvaný přijal
  pozvánku, úloha 1.8), `invitee-played` (pozvaný se rozehrál, úloha 1.9). Text k druhu je v
  `apps/web/lib/player-notices.ts` (`playerNoticeLine`); nový druh = nová větev v `textOf` i
  `noticePanel` (kompilátor ohlídá úplnost).
- **K reakci, nebo do kroniky** (absence.md – Upozornění jen to, na co je potřeba reagovat; plán
  2026-12-12-actionable-notices – Rozhodnutí 1): `noticeNeedsAction(kind)` (`switch` bez `default`
  – nový druh musí autor zařadit) a `ACTION_NOTICE_KINDS`. K reakci jsou nebezpečí (opověď,
  cizí vojsko, varování, napadená skupina, přepadení karavany, hlídka nepustila), věci čekající
  na odpověď (jednání, nováček, žaloba, pomoc, ochrana, svolání, odvody, slib míru, průchod, konec
  ochrany) a nástupnictví; ostatní druhy patří do kroniky. Řádek nahoře se doručí u obou;
  záložka Upozornění knihy ukáže jen druhy k reakci (`page` s `kinds`).
- **Doručení v odpovědi dotazu na ves:** upozornění se nepushují a nemají vlastní akci (server
  actions jednoho klienta jedou ve frontě po jedné). `poll` v `useVillageSync` posílá
  `getVillageView({ …, withNotices: true })`; odpověď (`VillageView` i `VillageUnchanged`, ne
  `null`/chyba) nese `playerNotices` – výsledek `NoticeRepository.takeUnread(playerId,
NOTICE_BATCH = 20)`, tedy nepřečtená od nejstaršího, která se tím zároveň označí za přečtená (jedno
  `UPDATE … RETURNING`, souběžná volání nevrátí totéž). Doručí se jen jednou. Klient je zpracuje
  hned po návratu, ještě před kontrolou pořadí dotazu (`seq`) – zahozená odpověď by je jinak
  ztratila – a ukáže jako řádky nahoře uprostřed (`mergeNoticeLines`). Server doplňuje upozornění
  do nové kopie výsledku (mimo `withVillageCache`). Hráč je jen ze session, `playerId` ve vstupu
  se nečte (`wantsPlayerNotices`). `after` a `markRead` v portu zůstávají pro panel s historií.
- **Id řádku:** řádek hráčského upozornění má id `-id` upozornění, vesnické řádky kladné id z
  čítače – řady se nesrazí.
- **Klik:** `noticePanel(kind)` vrací panel, který řádek otevírá (rod – záložka knihy, válka,
  odvody); varování a útěk otevřou dvorec vsi (`alarmNoticeVillage`) a napřed zavřou knihu, pod
  kterou dvorec leží (`usePlayerNotices`, web-ui.md – Řádky upozornění).

## Schránka vsi

- **Tabulka `village_inbox`** (migrace `0016_village_inbox.sql`, schéma `schema/village-inbox.ts`):
  `id` (uuid), `seq` (bigserial – pořadí zápisu, v rámci dne se události použijí podle něj),
  `village_id` → `village` (cascade), `day` (herní den použití), `ref` (text, **unikátní** –
  idempotence zápisu), `body` (jsonb, `VillageEventBody`), `created_at`; index `(village_id, day)`.
- **Adaptér** `createInboxRepository` (`adapters/inbox-repository.ts`), členem
  `VillageRepository.inbox` (`createVillageRepository` ho zapojí; `GameDeps` žádnou druhou instanci
  nemá – odesílatelé volají `deps.villages.inbox`, `cachedVillages` ho předává dál).
- **`post` = jedna transakce:** `SELECT last_day FROM village WHERE id = … FOR UPDATE` (řádek vsi
  zamkne; neznámá ves = chyba, jako v paměti) → `INSERT … ON CONFLICT (ref) DO NOTHING RETURNING`
  s dnem `greatest(day, last_day + 1)` → jen když se vložilo, `UPDATE village SET version =
version + 1, digest_version = digest_version + 1`. Duplicitní `ref` = `null` a verze se nemění.
  Zámek řádku řadí zápis proti `save` vsi (ten zamyká řádek `UPDATE`), takže `last_day` je v okamžiku
  zápisu pravdivý: událost nikdy nepřistane na už spočítaném dni.
- **Proč verze:** rozběhnutý dopočet vsi (web i worker) čte stav před zápisem; jeho `save` s původní
  verzí selže na kontrole verze a `updateVillage` ho zopakuje i s novou událostí (`pending`).
  `digest_version` jde s `version`, protože zápis do schránky stav vsi nemění – souhrn zůstává
  platný (`NULL + 1` zůstane `NULL`). Zámek hráče-příjemce se nebere (jen řádek vsi).
- **Díl měšce karavany tam a zpět** (plán kupecké ekonomiky 2026-12-06 – Úloha 2b): zápis
  `merchants-arrive` nese díl měšce (`trade`), vyúčtování kupce se vrací souhrnem vsi
  (`VillageDigest.caravanLedger` → `CaravanMapVillage.ledger` v `CaravanRepository.maps()`, jen
  souhrn platné verze – village-trade.md, Karavany kupců – svět, Měšec).
- **`pending(villageId, afterDay, toDay)`:** `afterDay < day ≤ toDay`, `ORDER BY day, seq`.
- **`pruneUsed(villageId, upToDay)`:** `DELETE … WHERE village_id = … AND day ≤ upToDay AND
body ->> 'kind' IN (PRUNED_INBOX_KINDS)` (po indexu vsi a dne) – jen použité snímky okolí a zprávy
  bez nákladu (`kin-ask`, `smith-ask`, `order-ready`), verze vsi se nemění;
  smazaný `ref` jde zapsat znovu, proto jen druh, jehož dny se po použití nezapisují (village-trade.md
  – Okolí vsi, úklid schránky).
- **`settledMail(villageId, upToDay)` / `dropSettledMail(villageId, eventIds)`** (úklid vyřízené pošty
  `pruneSettledMail` – village-trade.md, Pošta mezi vsemi): `SELECT id, ref, day, body ->> 'kind',
body ->> 'from' … WHERE village_id = … AND day ≤ upToDay AND ref LIKE 'market:%' AND body ->> 'kind' IN
(SETTLED_MAIL_KINDS) ORDER BY day, seq` – po indexu `(village_id, day)` bez migrace (4 000 starých řádků
  vsi ≈ 3 ms, 100 ≈ 0,1 ms – změřeno 25. 11. 2026), tělo se rozbalí jen u zpráv výprav. Odesílatele určí
  až `senderOfMail` z načteného textu a jen platné UUID (jinak null) – poškozený `ref` nebo `from` dotaz
  neshodí. Mazání po id jen příjezdů a výsledků té vsi (id mimo UUID se přeskočí), verze vsi se nemění;
  smazaný `ref` jde zapsat znovu, proto jen řádky, které odesílatel znovu poslat nemůže.
- **`strandedResults()` / `dropStranded(eventIds)`:** výsledky trhu s lidmi nebo mincemi
  (`body ->> 'kind' = 'market-result'`, neprázdné `result.people` nebo `result.newcomers`, nebo
  `result.unsold.coins` > 0; levný filtr `ref LIKE '%:out'`; hodnota jiného typu se nepočítá –
  `jsonb_typeof` v `CASE`, poškozený řádek tak dotaz neshodí) ve schránkách zaniklých vsí – `EXISTS`
  ves s `asleep`, nebo sídlo s `archived_at` –, `ORDER BY day, seq`; `strandedResults` napřed načte
  id zaniklých vsí (malá tabulka vsí) – bez nich schránky nečte vůbec, jinak jen jejich řádky po
  indexu vsi a dne (úloha běží každou minutu, sken všech schránek by rostl se světem); mazání jen takových řádků (id mimo UUID se
  přeskočí), verze vsi se nemění. Úloha světa `returnStrandedPeople` (village-trade.md – Pošta
  mezi vsemi).
- **Testy:** `adapters/__tests__/inbox-repository.db.test.ts` (konflikt rozběhnutého `save`,
  idempotence `ref`, posun dne, pořadí, úklid okolí, vyřízená pošta, výsledky zaniklých vsí) a třetí „proces“ posílající události do vsí v
  `packages/server/src/__tests__/web-worker-race.db.test.ts` (každá událost ze dnů ≤ `lastDay`
  v kronice právě jednou, výsledek = dopočet jedním procesem se stejnými událostmi).

## Pozvánky

Pravidla: [vassalage.md](../design/vassalage.md) – Čísla. Čísla v `INVITES` (`domain/world/rules-world.ts`):
nevyužité kódy najednou 3, platnost 14 skutečných dní, „začal hrát“ = 3 různé dny (`grantSuccessionCredits`).

- **Doména** `domain/world/invite.ts`: `INVITE_ALPHABET` (31 znaků bez O, I, L, 0, 1),
  `newInviteCode(random)` (8 znaků), `formatInviteCode` (`BH7K-M2QX`), `parseInviteCode`
  (`'bh7k m2qx'` → `'BH7KM2QX'`, jinak null), `isInviteUnused` (nezrušený, nevyužitý, platný –
  počítá se do stropu) a `isInviteAvailableTo` (+ ne vlastní a nerezervovaný jiným).
- **Use-casy** `application/invites.ts`: `issueInvite` (jen hráč s živým rodem, strop 3, při kolizi
  kódu nový pokus, náhoda přes port `RandomSource` – web ho plní z `crypto` v
  `cryptoRandom()` v `packages/server`), `revokeInvite`, `checkInvite` (jen čte), `reserveInvite`.
  Vydávání a rušení zatím nemá rozhraní ve hře (přijde s úlohou 1.10). Chyby: `INVITE_INVALID`
  („Pozvánka neplatí.“), `INVITE_NEEDS_HOUSE`, `INVITE_LIMIT`.
- **Port** `InviteRepository`: `reserve` je jeden podmíněný `UPDATE … RETURNING` (souběžné
  rezervace dvou uživatelů – uspěje jedna; téhož uživatele je idempotentní); `consumeReservation`
  využije rezervaci jen jednou – volá ji `enterGame` (viz Vazalství z pozvánky); `findReservation`
  ji jen přečte (nejnovější nevyužitou); `listUsed` vrací využité kódy.
  Rezervace platí i po uplynutí `validUntil` kódu, ruší ji jen zrušení kódu.
- **DB** `invite_code` (migrace `0017_invite`), adaptér `adapters/invite-repository.ts`, v
  `GameDeps` jako `invites` a `random`. Registrace s kódem: `accounts.md`.

## Vazalství z pozvánky

Pravidla: [vassalage.md](../design/vassalage.md) – Pozvaný jako vazal. Typy a port v
`application/vassalages.ts` (`Vassalage`, `VassalTerms = {}`, `VassalEdge`, `VassalageRepository`:
`activeOf`, `create`, `end`, `edgesNear`); `breaches` je zatím vždy 0 (rozšíří úloha 4.2).

- **`enterGame`** (`application/enter-game.ts`, volitelná `deps.invitation` = `invites`, `vassalages`,
  `notices`, `gameDay`): u **nového** hráče (bez sídla) se napřed přečte rezervace
  (`findReservation`) a využije se (`consumeReservation`) až po úspěšném `createSeat` – chyba
  umístění (i plný svět – `WorldFullError`, stránka hry ukáže „Ve světě teď není volné místo.“)
  kód nechá rezervovaný a příští vstup to zkusí znovu; vazalství založí jen vstup, který kód
  využil (souběh téhož hráče). Pozvatel s živým rodem a sídlem s polohou → umístění
  `{ kind: 'invited', lordSeat }` (≥ `WORLD.invitedGap` od ostatních), po založení rodu
  `vassalages.create({ origin: 'invite', terms: {} })` a pánovi upozornění `'invite-accepted'`
  (`payload` = `houseId`, `playerId` nováčka; jméno web nezná, řádek zní „Pozvaný přijal…“)
  a do kroniky pána zápis `invite-accepted` („Pozvaný přijal pozvánku a stal se vazalem rodu.“ –
  `InvitationDeps.villages`; pozvaný ves ještě nemá, zápis jde jen pánovi).
  Pozvatel vymřel / nemá sídlo → nezávislý, kód je i tak spotřebovaný. Hráč, který už sídlo má,
  rezervaci nevyužije; opakovaný vstup nic nezdvojí.
- **DB** `vassalage` (migrace `0018_vassalage`; živé = `ended_at IS NULL`, `end_reason`), adaptér
  `adapters/vassalage-repository.ts` (`edgesNear` = rekurzivní CTE po živých hranách v obou směrech).
  V `GameDeps` jako `vassalages`.

## Aktivní dny a nástupnictví za pozvaného

- **Aktivní den** (`application/activity.ts`): `pragueDateOf(at)` (`YYYY-MM-DD` v Europe/Prague),
  `recordActiveDay`; web ho zapíše v `gameEntryForPlayer` (`apps/web/lib/game.ts`), tabulka
  `player_activity` (PK hráč + datum, `ON CONFLICT DO NOTHING`), v `GameDeps` jako `activity`.
- **Kredity** (`application/succession-credits.ts`, tabulka `succession_credit`, unikát
  `invitee_id`): `grantSuccessionCredits(deps, { now, today })` projde **využité pozvánkové kódy**
  (`InviteRepository.listUsed`) a pozvateli připíše kredit (`grantOnce`) za každého pozvaného s
  aspoň `INVITES.playedDays` různými dny, pošle upozornění `'invitee-played'` a do kroniky pozvatele
  zápis `invitee-played` („Pozvaný Ctibor se rozehrál.“, `SuccessionCreditDeps.villages`, ref
  `invitee-played:<pozvaný>`; bez hlavy rodu pozvaného bez jména). Zdroj jsou kódy, ne
  vazalství – kód přežije vypovězení, přechod pod jiného pána i vymření pána (pozvaný je pak
  nezávislý, kredit pozvateli přesto patří). `consumeOne(playerId, deathDay)` kredit použije
  (zatím nikdo nevolá – nástupnictví bez losu je fáze 2); `SKIP LOCKED` brání dvojímu použití.
- **`runWorldTasks(deps, { now, today })`** – úlohy světa (`grantSuccessionCredits`, zásilky, Odvody,
  války, Svolání, jednání, nováčci a na konci roční los křesťanství `advanceChristianity` – „Rod“).
  Worker je pouští jednou za minutu mezi koly (`worker.md`).

## Panel „Rod a vazalové“ – data a akce (úloha 1.10)

- Use-case `housePanel(deps, { playerId, today })` (`application/house-panel.ts`) vrací
  `HousePanelData`: `own` (id vlastního rodu, pečeť nástupnictví, hlad a štít – muži od 16 let), `lords` / `vassals` (`PublicHouse`
  z `VassalageRepository.activeOf` – páni jsou hrany, kde je rod vazalem, vazalové ty, kde je pánem),
  `others` (nejbližších `PANEL_OTHERS_LIMIT` = 12 cizích rodů bez pánů a vazalů), `invites`
  a `freeInviteSlots` (`INVITES.maxUnused` − nevyužité platné kódy). Hráč bez rodu dostane
  `hasHouse: false`. Cizí rody jsou jen `PublicHouse` – stejné veřejné údaje jako v adresáři, žádná
  id účtů, zásoby ani výzbroj (test to hlídá).
- `PanelInvite`: `open` (kód, `validUntil`) nebo `used` (kód, `house` pozvaného rodu nebo null,
  `played` = pozvaný byl aspoň `INVITES.playedDays` různých dnů ve hře – ikona nástupnictví);
  využitých ukáže posledních 6, zrušené a propadlé vůbec.
- Web: `lib/house.ts` (composition root: `housePanelForPlayer`, `issueInviteForPlayer`,
  `revokeInviteForPlayer`), `lib/house-view.ts` (`houseView(data, nowMs)` → `HouseView` s portréty
  podle věku, `HouseLinkView` se štítem a popiskem, `InviteView` s dny do konce platnosti),
  `lib/house-input.ts` (tvar vstupu zrušení). Server actions `housePanel`, `issueInvite`,
  `revokeInvite({ code })` v `app/game/actions.ts` – hráč jen ze session. `issueInvite` vrací kód
  bez pomlčky, nebo důvod odmítnutí (limit tří kódů, hráč bez rodu).

## Jednání a strom dohod

Čistá doména (úloha 3.1), strany jsou **rody** (`house.id`), ne hráči. Pravidla:
[vassalage.md](../design/vassalage.md) – Vznik a jednání, Meze.

- `domain/negotiation/types.ts` – `TermItem` (zatím jen `oath` { lord, vassal }), `NegotiationRound`, `Negotiation` (`open` / `accepted` / `rejected` / `withdrawn`).
- `domain/negotiation/negotiate.ts` – přechody `openRound`, `counterRound`, `acceptRound`, `rejectRound`, `withdrawRound` → `{ ok, negotiation } | { ok: false, reason }`. Strany se střídají, kol je neomezeně; přijmout, odmítnout a protinávrh smí jen adresát posledního kola, stáhnout jen jeho autor; role přísahy se v protinávrhu nemění. Dohodu z přijetí zakládá až use-case (ověří žijící rody a `wouldBeMutual`).
- `canOpen(ctx)` – důvod odmítnutí nebo `null`: vymřelý rod, zablokování, jedno otevřené jednání mezi dvojicí, pauza po odmítnutí, vzájemné vazalství („Je tvým pánem.“), už trvající dohoda. Vstup (`OpenContext`) skládá adaptér z DB; čas je jen parametr.
- `rules-negotiation.ts` – `NEGOTIATION` (`pauseAfterRejectMs` = 1 skutečný den, `messageMaxChars` = 500) a texty důvodů `NEGOTIATION_REASONS`.
- Blokování a pauza se vedou **mezi rody**; nový rod po restartu začíná s čistým štítem (návrh Clauda).
- `domain/vassalage/tree.ts` – `VassalEdge` (re-export z `application/vassalages.ts`), `wouldBeMutual` (jen **přímý** vzájemný vztah; delší kruhy A → B → C → A povolené, Martin: „udělej to, jak říkáš“), `treeBelow` (potomci po dohodách, každý jednou, kruh se zastaví; kořen je v seznamu jen při návratu kruhem), `treeAround` (souvislá síť nahoru i dolů).

### Jednání v databázi (úloha 3.2)

Port `NegotiationRepository` (`application/negotiations.ts`), adaptér `db/adapters/negotiation-repository.ts`, in-memory `application/__tests__/in-memory-negotiations.ts`; migrace `0022_negotiation`. Mezihráčské záznamy se mění **v transakci nad vlastními tabulkami bez zámku hráče** (technické rozhodnutí 5 plánu).

- Tabulky: `negotiation` (seřazená dvojice rodů `party_low` < `party_high`, `opener`, `status` `open` / `accepted` / `rejected` / `withdrawn` / `ended`, `version`, `created_at`, `closed_at`), `negotiation_round` (PK `negotiation_id` + `seq`; `author_house_id`, `items` jsonb, `message`), `player_block` (`blocker_house_id` → `blocked_house_id`, PK dvojice) a `negotiation_reject`.
- `negotiation_reject`: `proposer_house_id` (kdo návrh poslal) + `rejecter_house_id` (kdo odmítl) + `at`, PK dvojice, nové odmítnutí přepíše čas. `tx.lastReject(proposer, rejecter)` je přesně `OpenContext.rejectedByTargetAt` pro `from` = proposer, `to` = rejecter; blokování `tx.blocks(to, from)` je `blockedByTarget`.
- Unikátní částečný index `negotiation_open_pair_uq (party_low, party_high) WHERE status = 'open'`: mezi dvojicí je nejvýš jedno otevřené jednání bez ohledu na směr. `tx.open` vkládá s `ON CONFLICT DO NOTHING` a při konfliktu vrací `null` (souběžné A → B a B → A: vznikne jedno).
- `tx.getForUpdate` = `SELECT … FOR UPDATE` řádku jednání (souběžné odpovědi se seřadí); `tx.setStatus(id, status, expectedVersion, at)` mění stav podmíněně na `version` (+1) a vrací `false` při neshodě. Z dvou souběžných přijetí / přijetí a stažení projde jedno.
- `tx.vassalages` a `tx.notices` jsou stejné adaptéry (`createVassalageRepository`, `createNoticeRepository` přijímají spojení i transakci, typ `Executor`) nad toutéž transakcí – dohoda a upozornění z přijetí se potvrdí nebo vrátí společně se stavem jednání.
- Testy: `adapters/__tests__/negotiation-repository.db.test.ts`.

### Jednání v panelu (úloha 3.4)

`housePanel` (`HousePanelDeps.negotiations`) přidává `negotiations` (otevřená jednání rodu, `myTurn`
= `respondingHouse` je hráčův rod) a `actions` (u každého rodu v `others` důvody `canOpen` pro
nabídku a žádost, `blockedByMe`) – rozhodnutí zůstává v jádře. Rozhraní: [web-ui.md](web-ui.md) –
Jednání v záložce Vazalové.

### Use-casy jednání (úloha 3.3)

`application/negotiate.ts`, `negotiation-effects.ts`, `negotiation-chronicle.ts`, `blocks.ts`. Hráč jedná za svůj **živý rod** (`houses.activeOf`), `to` / `target` jsou id rodů. Každý use-case běží v jedné `negotiations.transaction`; zámek hráče se nebere.

- `openNegotiation` – `openRound` + `canOpen` se stavem z transakce (blokování, otevřené jednání, pauza, `edgesNear(from, 1)`); souběžné protisměrné otevření odmítne unikátní index (`tx.open` → `null` → „Jednáte už.“). Vzkaz nad `NEGOTIATION.messageMaxChars` odmítne doména.
- `counterNegotiation`, `rejectNegotiation` (zapíše pauzu `recordReject(autor posledního kola, odmítající)`), `withdrawNegotiation` – záznam se načte `getForUpdate`, doména ověří stranu a tah, druhá strana musí žít. Stav `ended` (rod vymřel, blokování) je pro doménu „skončilo“.
- `acceptNegotiation` – ověří živé rody, přímou vzájemnost (`wouldBeMutual` nad živými vazalstvími pána) a `check` účinků, pak `setStatus('accepted', verze)` a `apply` účinků – vše v jedné transakci (prohraný souběh = „Jednání už skončilo.“).
- `NEGOTIATION_EFFECTS: Record<TermItem['kind'], NegotiationEffect>` – `oath` zakládá vazalství `origin: 'negotiation'`, `terms: {}`; druhý pán přibude vedle stávajících, stejná dvojice už svázaná nic nepřidá (`create` vrátí živé). Nový druh řádku bez účinku se nepřeloží.
- `blockPlayer` / `unblockPlayer` – zablokování ukončí rozběhnuté jednání dvojice (`ended`), zablokovaný dostane upozornění `blocked`; stávající dohody zůstávají. Opakované zablokování nic nezapíše.
- `restartGame` (s `negotiations` v `DynastyDeps`) po ukončení rodu (konec hry, `discard`) ukončí jeho otevřená jednání (`tx.openOf`); rod, který převezme NPC, je nechá otevřená.
- Upozornění (`PlayerNoticeKind`): `negotiation-offer` / `-counter` / `-accepted` / `-rejected` / `-withdrawn` a `blocked`; payload `{ negotiationId, houseId, name }` (jen veřejné údaje, žádné id účtů); NPC rod upozornění nedostane. Texty v `apps/web/lib/player-notices.ts`, panel `house`.
- Kronika (neutrální záznamy, žádné hodnocení): `ChronicleEvent` druhy `negotiation` (`step` offer / counter / rejected / withdrawn), `negotiation-accepted` („Ctibor se stal vazalem Bořivoje.“) a `blocked` („Bořivoj zablokoval Ctibora.“); jména jsou hlavy rodů, bez jména `Rod bez jména`. Zapisuje se do **vlastní vsi obou rodů** (`house.lord.villageId`) přes schránku **až po** úspěšné transakci (jiná tabulka); `ref` = `neg:<jednání>:<počet kol>:<krok>:<ves>`, resp. `block:<blokující>:<blokovaný>:<ms>:<ves>` – opakování je bezpečné, selhání schránky akci nevrací.

## Tempo cest mezi vsemi

Návrh `docs/design/travel.md` (schválil Martin 5. 12. 2026: „zpomal je na tempo výprav“), plán
`docs/superpowers/plans/2026-12-05-travel-tempo.md`. Čisté funkce času cesty po mapách – výpravy
na trh (Úlohy 2 a 3 plánu), zásilky a lidé ve službě (Úloha 4) a stěhování (Úloha 7 –
`migrationTravel`, [village-people.md](village-people.md) – Odchod do nové vsi); karavany volají
`villageCrossingMilliDays`.

- **Dny cesty v popisu světa** – `typicalTravelDays(maps)` (`world/travel-tempo.ts`): `maps` ×
  `TRAVEL_MAP_MILLI_DAYS` nahoru na celé dny (domov a cíl polovinou), 0 map = 0; používá
  `description/routes.ts` a `describe.ts` místo zrušeného `MARKET.daysPerCell`.
- **Čísla a tempo** – `TRAVEL` (`world/rules-travel.ts`), `travelMilliDays(lengthM, pace)`
  a `TRAVEL_MAP_MILLI_DAYS` 5 167 (`world/travel-tempo.ts`; village-trade.md – Karavany kupců,
  Tempo a den ve vsi).
- **Fakta mapy** – `MapTravelFacts` { `milliDays`, `trailM?` } = `VillageDigest.caravanFacts` bez
  `fordBridges`. Domovská ves je počítá ze stavu: `villageTravelFacts(state)`
  (`village/trade/trail-crossing.ts` – `trailCrossingMilliDays(state, 'walk')`
  a `trailCrossingLengthM`; ves bez hotové stezky null); souhrn vsi je ukládá týmž voláním
  (`caravanFactsOf` v `core/digest.ts`).
- **Přejezd mapy** – `villageCrossingMilliDays(facts)`: bez faktů `TRAVEL_MAP_MILLI_DAYS`, jinak
  `travelMilliDays(trailM ?? TRAVEL.mapCrossM, roadPace.trodden × 1000 ÷ milliDays)` – jedno
  zaokrouhlení; `caravanCrossingMilliDays` (`world/caravans/route.ts`) a `caravanMapMilliDays`
  (`application/step-caravans.ts`) ji volají, karavany se nezměnily.
- **Úseky** – `travelStages(crossings)`: první (domovská) a poslední (cílová) mapa polovinou
  přejezdu (dvorec je uprostřed), mapy mezi nimi celé, cesta uvnitř mapy jednou polovinou, každý
  úsek nejméně 1 (Návrh Clauda 1). `homeTravelStages(state, crossings)`
  (`village/trade/travel-stages.ts`) – domovská mapa ze stezky vsi, `crossings` další mapy cesty.
- **Noha a dny** – `TravelLeg` { `stages`, `waitDays?` (dny čekání před úsekem), `detours?`
  (indexy úseků s objížďkou, každý + `TRAVEL_MAP_MILLI_DAYS`) }; `stageOnMapMilliDays(leg, i)` –
  pobyt na mapě úseku bez čekání (úsek + objížďka); `travelLegMilliDays(leg)`,
  `travelLegDays(leg)` – ⌈tisíciny ÷ 1000⌉, nejméně den (Návrh Clauda 3).
- **Posel a zajatec** (Úloha 12; travel.md – Pravidla 1 a 2; Martin 6. 12. 2026: „zajatec ano“,
  „předpokládejme, že posel běží“) – `messengerLegDays(leg)`: tisíciny úseků ÷
  `TRAVEL.messengerSpeedup` (2) nahoru na celé dny, nejméně den, bez čekání a objížděk – posel
  s dotazem či ohlášením (`messengerDays`, village-trade.md – Výprava na trh – Posel běží).
  Propuštěný zajatec jde domů `travelLegDays` úseků `shipmentStages` od dvorce věznitele (war.md –
  Zajetí a výkupné).
- **Okna map** – `travelWindows(startMilli, leg)` → `TravelWindow` { `enter`, `exit`,
  `waitFrom?`, `detour?` } v absolutních tisícinách dne; okna navazují, konec posledního =
  `startMilli + travelLegMilliDays(leg)`.
- **Sníh** (Úloha 14; travel.md – Pravidla 1, sníh; Martin 7. 12. 2026: „Ano“) – úsek, který na
  mapu vstoupí v zimě (`isTravelSnow(milli)` = `isMarchWinter` dne – prosinec až únor jako
  u vojska), trvá ÷ `TRAVEL.snowPace` (= `WAR.snowPace` 0,75, jedno číslo): `snowMilliDays(base)`,
  pobyt na mapě `mapMilliDaysAt(base, enterMilli)`, opak od konce `mapEnterBefore(base, exitMilli)`.
  Noha nese příznaky `TravelLeg.snow?` (indexy úseků vstoupených sněhem – i s objížďkou; čekání
  u brodu se nezdrží): `snowLeg(leg, startMilli)` od začátku (vstup po čekání), `snowLegEndingAt(leg,
endMilli)` od konce (úsek sněhem, vstoupila-li by na mapu bez sněhu v zimě – návrh Clauda; na hraně
  zimy může noha začít o čtvrtinu úseku dřív). Obojí příznaky počítá znovu – opakovaný výpočet nic
  nezdvojí. `stageOnMapMilliDays`, `travelWindows` a `travelLegMilliDays(leg)` čtou příznaky;
  `travelLegMilliDays(leg, startMilli)` / `travelLegDays(leg, startMilli)` /
  `messengerLegDays(leg, startMilli)` je spočítají z kalendáře. `legFloodWaits` počítá den průchodu
  se sněhem (týž vstup jako `snowLeg`), `tripLeg` (`market-trip.ts`) vrací nohu s čekáním i sněhem.
  Registr: `outboundLegPlan` – `snowLeg` od dne odchodu, `returnLegPlan` – `snowLegEndingAt` od dne
  návratu. Volající s dnem odchodu: výprava na trh (`checkMarketTrip`, volba dopravy
  `marketTransport` a odhad vesničanů – `landTripDays(stages, departDay, stayDays)`), přehled trhu
  (`MarketVillage.travelDays` – odjezd zítra), kovář souseda, posel (`messengerDays(state, target,
startDay)`), zásilky (`shipmentDays(stages, startDay)`, `boatShipmentDays(…, startDay)`), robota
  a služba (tam od odeslání, zpět `returnLegDays(stages, fromDay)` od konce u pána –
  `CorveeInput.returnDays`), ochrana a stráž domů od propuštění, propuštěný zajatec, stěhování
  (`migrationTravel(…, departDay)` – `milli` bez sněhu, `days` se sněhem; `stewardDirections(…, day)`).
  Karavany kupců: krok (`step-caravans.ts`) přičte přejezd mapy `mapMilliDaysAt` podle vjezdu na mapu
  (před dnem ve vsi), cestu za hranicí `caravanOutsideMilliDays(maps, startMilli)` po mapách, odhad
  jídla také; scéna (`caravanPlaceAt`) týmž výpočtem dopředu a `mapEnterBefore` /
  `caravanOutsideStart` zpět. Vlastní výprava ve scéně (`homeWindows`, `apps/web/lib/caravan-view.ts`)
  – domovská mapa ven `mapMilliDaysAt`, domů `mapEnterBefore`. **Beze sněhu (návrh Clauda):** čluny
  (plují po řece), mez dopravy dávek (`landShipmentDays(stages)` bez dne – práce listopadu), popis světa
  (`typicalTravelDays`), plán trasy karavany a nejvzdálenější příjemce dárce (`domain-food.ts`).
- **Člun** – `boatLegDays(riverCells, mps)` (`travel-stages.ts`): chůze přes mapy řeky
  (`TRAVEL_MAP_MILLI_DAYS` na mapu) v metrech `TEAM_TRAVEL.speedMps` ÷ rychlost člunu, nahoru na
  dny, nejméně 1 (Návrh Clauda 4) – jedno místo pro výpravu i zásilku.
- **Brody v den průchodu** – `legFloodWaits(fords, leg, startDay, back)` (`world/route-floods.ts`):
  čekání před každým úsekem; brod mapy `step` (index `routeMaps`) je tam na úseku `step`, zpět na
  `stages.length − 1 − step`; den průchodu = `startDay` + ⌊(úseky, objížďky a čekání před mapou +
  půlka pobytu na mapě) ÷ 1000⌋, pobyt na objeté mapě je úsek + `TRAVEL_MAP_MILLI_DAYS` (návrh
  Clauda); za vody čeká na kraji mapy do `fordsOpenFrom` (Návrh Clauda 5). Dřívější rovnoměrné
  rozdělení dnů po mapách zmizelo s Úlohou 4 plánu (zásilky).
- **Objeté mapy** – `routeTolls` (`war/patrol-route.ts`) vrací i `detourMaps` { `there`, `back` }
  – indexy `routeMaps` objetých mezimap v pořadí cesty; pro `TravelLeg.detours` cesty zpět
  přepočte volající index na `maps.length − 1 − i`.
- **Fakta map cesty** – `routeCrossings(deps, { from, to, targetVillageId? })`
  (`application/nearby.ts`, `RouteMapDeps` { `caravans?` }): přejezdy `cellDistance(from, to)` map
  za domovem, prvek `i` = mapa `routeMaps(from, to)[i + 1]` (i mapa za hranicí světa – typická).
  Cílová mapa podle faktů cílové vsi (spí-li nebo je bez faktů – typická), ostatní nejrychlejší živá
  ves se stezkou (`caravanMapMilliDays`), mapa bez sídla a bez `deps.caravans` (odříznutý rod,
  testy jádra) `TRAVEL_MAP_MILLI_DAYS` (Návrh Clauda 2). Jeden dotaz
  `CaravanRepository.mapsOn(cells)` – řádky jako `maps()`, jen aktivní sídla na zadaných mapách
  (adaptér `mapRows` s podmínkou na `grid_x`, `grid_y`). `crossingsOfRoutes(deps, routes)` – víc
  cest jedním dotazem (přehled trhu); `routeStages(deps, { …, home })` =
  `homeTravelStages(home, routeCrossings)`.

### Registr cest

travel.md – Pravidla 4 Scéna; plán Úloha 5 (Návrh Clauda 8). Každá cesta po zemi mezi vsemi
zapíše při odeslání nohy tam a zpět s okny map z téhož výpočtu jako dny cesty – scéna mapy se
ptá jen registru (a světa karavan), kdo mapou právě jde. Čluny se nezapisují (vlastní kreslí scéna
člunů; cizí čluny na řece zatím nikdo – nedodělek).

- **Doména** (`world/travel-legs.ts`) – `TravelKind` (`market`, `shipment`, `people`,
  `migration`), posádka `TravelParty` { `people`, `carts`, `cattle`, `horses` }, plán nohy
  `TravelLegPlan` { `key` (klíč cesty + `:there` / `:back`), `kind`, `back`, `startMilli`, `leg`
  (`TravelLeg` v pořadí nohy – zpět pozpátku), `party`, `expeditionId?` }. `legMaps(plan, route)`
  → `TravelLegMap` { `cell`, `enter`, `exit`, `waitFrom?`, `detour?` }: `route` = `routeMaps(domov,
cíl)`, zpět pozpátku, okna `travelWindows(plan.startMilli, plan.leg)`; nesedí-li počet map
  s úseky, `[]`. `outboundLegPlan({ …, departDay })` – noha tam od začátku dne odjezdu,
  `returnLegPlan({ …, homeDay })` – noha zpět končící na začátku dne návratu (Návrh Clauda 3).
- **Port** (`application/travel-legs.ts`) – `TravelLegRecord` { `key`, `kind`, `homeVillageId`,
  `expeditionId?`, `maps`, `party` }; `TravelRepository` { `record` (podle klíče jednou – první
  zápis platí), `onCell(cell, milliDay)`, `prune(beforeMilliDay)` (smaže nohy s koncem dřív),
  `turn({ there, back, atMilli })` – výprava otočená domů (village-trade.md – Výprava na trh, Domů):
  noha tam zkrácená a noha zpět nahrazená cestou zpět se stejnou posádkou (`turnedLegs` – doména
  `turnLegMaps`: okna tam do otočení `cutWindowsAt`, zpět `turnedBackWindows` – každá mapa pozpátku
  tolik, kolik na ní noha tam ušla, sníh podle vstupu cesty zpět na mapu (`isTravelSnow`): ušlé tam
  bez sněhu a zpět v zimě ÷ `TRAVEL.snowPace`, naopak × `TRAVEL.snowPace`; tam i zpět stejně =
  zrcadlo, konec `2 × atMilli − začátek`; noha, která ještě nezačala, zmizí) }. Dny téže cesty zpět
  pro ves `turnedBackMilliDays(leg, startMilli, atMilli)` (village-trade.md – Domů).
  `legOnCellAt(record, cell, t)` – okno mapy od `waitFrom` (čekání na kraji), jinak `enter`, do
  `exit` (konec ne); `legStartMilli`, `legEndMilli`. `recordTravelLegs(deps, { homeVillageId,
from, to, plans })` – trasa `routeMaps(from, to)` (`travelLegRecord`), bez `deps.travel` nic.
  V `GameDeps` je `travel` (`packages/server`).
- **Zápis z odchozí schránky** – simulace vsi do registru nepíše; výprava na trh po zemi
  (`departPlanned` v `village/trade/market-trip.ts`) dá do odchozí schránky zprávu `travel-leg`
  (village-trade.md – Pošta mezi vsemi) a `deliverVillageMail` ji zapíše (`recordMailLegs`): mapa
  domova = sídlo vsi schránky, cíl = sídlo `villageId` (`settlementCell`). Bez registru, k zaniklé
  vsi, k sídlu v archivu nebo s odříznutým rodem (`isIsolated` – místní mřížka) se zpráva zahodí;
  do schránky cílové vsi nejde nikdy (schránka by ji jen přeskočila – `applyEvent`).
- **Zásilky a lidé** (Úloha 6) – use-casy zapíší nohy samy (`ShipmentDeps.travel`): zásilka
  `ship:<refId>:there|back`, robota, služba a ochrana `<refId>:<ves>:there` a
  `<refId>:<ves>:back:<den návratu>`, stráž z ochrany zpět až s propuštěním (`sendGuardsHome`) –
  vassalage.md, Zásilky mezi vsemi hráčů a Lidé a robota. Odříznutý rod a čluny ne.
- **Stěhování** (Úloha 7) – `recordMigrationLeg` (`application/migration-leg.ts`) volá
  `leaveVillage` (`LeaveVillageDeps.travel`) i `settleStewardDepartures` po založení vsi syna
  (`SettleStewardDeparturesDeps.travel`; záznam schránky bez `StewardDirection.milli` z doby před
  tempem výprav ne): klíč `migration:<nová ves>:there`, domov = stará ves, plán `migrationLegPlan`
  (`village/people/departure.ts`) – trasa stará mapa → skutečná mapa nové vsi (`route` z
  `targetSettlement` = `routeMaps`; ves syna uhnutá z řeky `sonCellNear` leží i na jiném sousedovi
  nebo o políčko dál – oprava 10. 12. 2026, dřív noha vedla vždy na souseda ve směru), úseky
  `migrationLeg(milli, between)` = `[milli, …mapy mezi, 0]`: stará mapa od začátku dne odchodu za
  `migrationTravel(…).milli` směrem prvního kroku trasy, mapy mezi celé (`migrationRoute` –
  `routeCrossings` jako ostatní cesty mezi vsemi; bez `caravans` typické), mapa nové vsi s prázdným
  oknem (`enter` = `exit`) – `onCell` ji nevrátí, scéna předchozí mapy z ní zná `next` (kam lidé
  odcházejí). Příjezd `VillageJourney.arrivalDay` = den odchodu + `migrationLegDays` téže nohy
  (ves vedle = dny `migrationTravel` toho směru; schránka syna bere čas směru prvního kroku ze
  záznamu – `StewardDirection` nese všech 8), `journey.direction` = směr prvního kroku. Posádka
  `migrationParty` – osadníci, vozy, skot (krávy, telata, voli), koně. Odříznutý rod a sídlo
  v archivu ne.
- **Úklid** – `runWorldTasks` (worker, každé kolo; `WorldTaskDeps.travel`) po kroku karavan
  `travel.prune(today × 1000 − 1000)` – smaže nohy, které skončily před včerejškem; chyba úklidu
  ostatní úlohy nezastaví (vyhodí se na konci).
- **Scéna** (Úloha 8) – `travellersOnCell` (`application/travellers-on-cell.ts`) spojí karavany
  kupců s nohami `onCell` mapy; `GET /api/travellers` ([scene-village.md](scene-village.md) –
  Karavany kupců ve scéně, [web-ui.md](web-ui.md) – Kdo jde mapou vsi).
- **Tabulka** `travel_leg` (`packages/db/src/schema/travel-leg.ts`, migrace
  `0061_travel_leg.sql`, adaptér `createTravelRepository`) – `key` PK, `kind`,
  `home_village_id` → `village.id` (cascade – noha zanikne s domovskou vsí), `expedition_id`,
  `maps` a `party` jsonb, `start_md` / `end_md` (začátek a konec nohy), obdélník map `min_x` …
  `max_y`; index `travel_leg_end_idx` na `end_md`. `onCell` předvybere obdélníkem a oknem
  `start_md ≤ t < end_md`, přesné okno mapy dopočte `legOnCellAt`; `record` je
  `INSERT … ON CONFLICT DO NOTHING`.

## Popis světa

Co rod o světě ví a jak to hráč čte slovy (návrh `docs/design/world-description.md`, plán
`docs/superpowers/plans/2026-12-04-world-description.md`). Kód v `domain/world/description/`.

### Zprávy o mapách

`report.ts` – `CellReport`: co rod ví o jednom políčku světa – den (`day`), zdroj
(`ReportSource`: `travel` vlastní cesty, `near` okolí vsí, `merchants` vyprávění kupců), snímek
sídla v den zprávy (`CellSnapshot` – vsi `ReportVillage` v pořadí založení s příznakem `asleep`,
id rodu a jméno hlavy rodu toho dne) nebo `null` (nikdo tu nebydlí) a volitelně ráz krajiny
(`CellGist` – les a výšky). **Kostru zpráva nenese** – řeky, stezky, brody a průsmyky se
dopočítají ze seedu světa a políčka.

- `mergeCellReport(old, fresh)` – novější den vyhraje celou zprávu, při shodě dne `travel` >
  `near` > `merchants`, remízu zdroje rozhodne snímek jako řetězec. Ráz zůstane z nejnovější
  zprávy, která ho má; je-li starší než zpráva, nese sloučení jeho den v `gistDay` (návrh Clauda –
  bez něj by ráz závisel na pořadí, v jakém zprávy přišly). Komutativní, asociativní
  a idempotentní, výsledek zmrazená kopie; zprávy o různých mapách vyhodí chybu.
- `mergeCellReports(old, fresh)` – sloučení po políčkách, výsledek seřazený podle (x, y),
  zmrazený; nezávisí na pořadí ani na rozdělení vstupu.
- `surroundingCells(worldSeed, cells)` – okolí: mapy vsí a jejich 8 sousedů (`ringCells`) bez
  opakování, seřazené podle (x, y), bez políček za hranicí světa (`insideWorld` – hory ne).
- `cellsToward(from, to)` – mapy cesty po zemi krok za krokem, souvislá úsečka i přes horu
  v zálivu hranice (vnitřek hranice po horách není konvexní; s kruhem úsečka mezi mapami uvnitř
  ven nevedla) – mapy cesty (`routeMaps` – mýta, hlídky) se nevynechávají; zprávy o mapách za
  hranicí vynechá zápis (`recordTripReports` se seedem světa).
- Čísla v `rules-description.ts` (`WORLD_DESCRIPTION` – `staleDays`, meze rázu `gist`).
- Testy: `domain/world/description/__tests__/report.test.ts`.

### Rysy a cesty

`features.ts` – `cellFeatures(worldSeed, cell, cache)` (`CellFeatures`): co se na políčku dá
jmenovat – uvnitř hranice (`insideWorld`), strany stezky (`trailSides` – z výřezu), řeka kostry
(šířka, kam odtéká – `downstream` null = za hranici – a jméno `riverNameAt`), brod
(`riverCrossings` výřezu ≥ 1), rozcestí (≥ 3 strany stezky), průsmyk (`isBorderGate`), soutok
(≥ 2 vtoky řek) a `tributaries` – jména toků, které na mapě končí (`endingAt`). Kostru jen čte.

`routes.ts` – cesty z mapy vsi známými políčky (`known` – klíč `x,y`); `visited` sdílí celý popis
vsi, takže každé políčko se popíše jednou. `Route` – `via` (`RouteVia`), strana mapy vsi či
rozcestí (`leaves`), kroky (`RouteStep` – políčko, dny = `typicalTravelDays(mapy)`, rysy),
větve, konec (`RouteEnd`) a `reach` – dny cesty k poslední známé mapě cesty (i bez kroku; text
podle něj řekne, kde je pramen nebo kam až cestu známe). Cesta po řece nese `river` – jméno řeky
na poslední známé mapě (proti proudu se nemění, po proudu se na soutoku s větším tokem mění; bez
známé mapy jméno řeky mapy vsi).

- `worldTrailRoutes` – cesta na každou stranu stezky mapy vsi (N, E, S, W). Postupuje se po kolech
  (všechny cesty o mapu naráz – návrh Clauda: políčko dostane cesta, která k němu po stezce dojde
  nejdřív, dny cesty jsou nejkratší; remíza podle pořadí stran). Konec: `unknown` (další políčko
  rod nezná), `junction` (rozcestí – větve v pořadí N, E, S, W; návrh Clauda – plán konec rozcestí
  neměl), `joined` (políčko už popsané – kruh stezek), `gate` (průsmyk), `border` (za hranici jinudy),
  `trail-end`.
- `worldRiverRoutes` – proti proudu hlavním přítokem (`upstreamSize` největší, remíza N, E, S, W;
  konec `source` – pramen) a po proudu (`drainTarget`; konec `border`, kde řeka opouští vnitřek
  masky – do hor k průlomu; `CellFeatures.river.downstream` je tam null).
  Mapa vsi bez řeky – []; mapa vsi je pramenem – jen po proudu. Políčko už popsané stezkou (brod)
  řeka přejde bez kroku a dny počítá dál (návrh Clauda – řeka se nezacyklí, popis za brodem
  pokračuje).
- Předpona `world` u obou jmen (plán je měl bez ní) – `trailRoutes` už exportuje
  `domain/village/trade/trail.ts` (trasy pěšin na mapě vsi).
- Výkon (seed 20270101, ≈ 3 000 známých políček v kruhu kolem vsi): s novou mezipamětí kostry
  medián 35–55 ms, nejvýš ≈ 100 ms; s použitou 1–7 ms. Brány (`borderGates`) jednou na proces ≈ 40 ms.
- Testy: `domain/world/description/__tests__/features.test.ts`, `routes.test.ts`.

### Úseky

`describe.ts` – `describeWorld({ worldSeed, home, today, reports })` (`WorldDescription`): popis
z mapy vsi podle zpráv rodu jako struktura, ne text (věty skládá web). Zprávy se napřed sloučí
(`mergeCellReports` – výsledek nezávisí na pořadí), známá jsou jen políčka uvnitř hranice;
kostra jednou na popis (`createSkeletonCache`).

- Úseky (`DescriptionSection` – nadpis `DescriptionHeading`, cesty, `unknown`) v pevném pořadí:
  strany se stezkou (N, E, S, W – cesta po stezce, za ní místa krajem pod jedním nadpisem), řeka
  proti proudu a po proudu (má-li mapa vsi řeku kostry), pak ostatní strany. Každá ze čtyř stran
  je v popisu vždy; `unknown`, když v jejím kvadrantu rod nezná žádnou mapu (kvadrant podle |dx|
  a |dy|, remíza na sever a jih). Úsek řeky je `unknown`, když rod nezná první mapu proti proudu
  či po proudu.
- Cesty (`DescriptionPath`) – po stezce a po řece z `worldTrailRoutes` a `worldRiverRoutes` (napřed
  stezky, pak řeka – sdílená navštívená množina), krajem (`via` `land`, konec `land`) zbylá známá
  políčka kvadrantu podle dní cesty (`typicalTravelDays(cellDistance)`), remíza podle (x, y).
  Každé políčko se popíše jednou. Mapa vsi je pramenem – úsek proti proudu má jednu prázdnou cestu
  s koncem `source` (návrh Clauda – plán úsek pro pramen neřešil).
  Cesta nese `reach` (z `Route.reach`, krajem dny nejvzdálenějšího místa) a `toward` – stranu, kam
  z mapy vsi či z rozcestí vede (krajem null); text podle ní pojmenuje větve.
- Položky (`DescriptionItem` – místo `DescriptionPlace`, dny, `DescriptionVia`, zdroj, den zprávy,
  `stale` = zpráva starší než `WORLD_DESCRIPTION.staleDays`; místa krajem `bearing` – osm stran
  od mapy vsi, `bearingOf`: přímo na stranu do odchylky 2 : 5, jinak úhlopříčně). Místa políčka v pevném pořadí: vsi
  ze snímku zprávy (pán ze dne zprávy), brod, soutok, rozcestí, průsmyk, `border` (řeka odtud
  odtéká za hranici, nebo stezka vede ven jinudy než průsmykem – i jako krok cesty s koncem
  `border`, aby text znal dny), ráz krajiny jen u map okolí (vzdálenost 1). Mapy bez místa se jen
  započítají do dní cesty.
- Jména řek (world-skeleton.md – Jména řek): nadpis úseku řeky nese `name` (řeka na mapě vsi),
  místa bez vsi na mapě s řekou `river` (brod, soutok, rozcestí, průsmyk, hranice), soutok
  i `tributaries` (toky, které tu končí), cesta po řece `river` (z `Route.river`). Pole jsou
  volitelná – struktura bez jmen dá v textu obecné „řeka“.
- Soukromí: popis nenese seed světa, id rodu (`houseId` snímku), souřadnice ani nic ze stavu vsí –
  jen vsi (id, jméno, opuštěná) a pána ze dne zprávy; ves založená po dni zprávy chybí, zaniklá
  zůstane.
- Výkon (seed 20270101, ≈ 3 000 známých políček v kruhu r = 31, pod `nice`): 70–175 ms na popis
  (nová mezipaměť kostry a rysy každého známého políčka).
- Testy: `domain/world/description/__tests__/describe.test.ts`.

### Úložiště zpráv

Port `WorldReportRepository` (`application/world-reports.ts`), adaptér `createWorldReportRepository`
(`packages/db/src/adapters/world-report-repository.ts`), tabulka `house_world_report`
(`packages/db/src/schema/world-report.ts`, migrace `0056_world_report`), v paměti
`InMemoryWorldReports`; `GameDeps.worldReports`.

- Řádek = zpráva rodu o políčku: `day`, `source`, `settlement` (jsonb snímek, null = nikdo),
  `gist` (jsonb) a `gist_day` (odchylka úlohy 1 – den zprávy, z níž ráz je, když je starší než
  `day`; bez něj by sloučení záviselo na pořadí). Klíč (rod, x, y); zánik rodu řádky smaže (cascade).
  Zprávy jsou soukromé rodu – `ofHouse` čte jen jeho řádky.
- `merge(houseId, reports)`: jedna transakce – napřed doména sloučí zprávy téže mapy ve vstupu
  (`mergeCellReports`), řádky se založí (`ON CONFLICT DO NOTHING`), přečtou se `FOR UPDATE` v pevném
  pořadí (x, y) a zapíšou sloučené dávkově (`ON CONFLICT DO UPDATE`, po 500). Souběžné zápisy téhož
  rodu se neztratí a nezacyklí. Žádná herní logika v adaptéru.
- `settlementsOn(cells)` – aktivní (nearchivované) sídla na políčkách s vsí
  (`asleep`) a živým rodem držitele; `housesOfVillages(ids)` – rod živé vsi (pro kupce a okolí).
- `snapshotsOn(deps, cells, today)` – snímky políček: vsi z `settlementsOn`, jméno pána přes
  `entriesOf` + `publicHouseOf` (políčko bez vsi = null). Klíč `x,y`.
- Testy: `application/__tests__/world-reports.test.ts`, `packages/db/src/adapters/__tests__/world-report-repository.db.test.ts`.

### Use-case popisu a okolí

`describeWorldFor(deps, { playerId, villageId, today, actorId? })` (`application/world-description.ts`,
`WorldDescriptionDeps` – `worldSeed`, `reports`, `worldDirectory`, `houses`, `settlements`,
`villages`, volitelně `vassalages` a `wars` pro vztah; web je skládá z `gameDeps()`); test
`application/__tests__/world-description.test.ts`.

- **Vztah k rodu** (world-description.md – Vztah k rodu, Martin 11. 12. 2026): `relationsOf(deps,
houseId)` / `relationOf(deps, houseId, other)` (`application/house-relations.ts`, test
  `__tests__/house-relations.test.ts`) vrací z živých vazalství a válek **dnes** `HouseRelation`
  (`own`, `vassal` kdekoli pod rodem ve stromu, `lord` kdekoli nad ním, `enemy`; neutrální nic).
  Přednost: nepřítel (návrh Clauda), pak vlastní, pán, vazal. `describeWorldFor` ho předá
  `describeWorld({ relations })`, ves v popisu (`DescriptionPlace` `village`) nese `relation`
  (id rodu se do popisu nedostane). Bez `vassalages` a `wars` v deps vztah chybí.

- Ves není hráče, hráč nemá rod nebo jedná správce cizí vsi (`actorId` ≠ `playerId`) –
  `{ ok: false, reason: 'not-house' }`; ves bez políčka světa (odříznutá krajina) – `isolated`
  a nic se nezapíše. Jinak `{ ok: true, description }`.
- **Okolí:** při každém otevření se zapíše zpráva `near` (dnešní den hráče, snímek přes
  `snapshotsOn`) o mapě každé živé vsi rodu a jejích 8 sousedech (`surroundingCells`, jen uvnitř
  hranice; odříznutá sídla se přeskočí). Jeden `settlementsOn` a jedna dávka `merge`. Co rod
  jednou zjistil, zůstane i po zániku vsi – mapa, kterou žádná ves nesousedí, se neobnoví.
  Stejné otevření týž den nic nezmění (sloučení je idempotentní).
- Popis: `describeWorld` z mapy vsi a z jednoho `ofHouse` (všechny zprávy rodu po sloučení).

### Kdo píše zprávy z vlastních cest

Zpráva `travel` (plán 2026-12-04 – Úloha 6; `recordTravelReports`, `recordTripReports` v
`application/world-reports.ts`, volitelné závislosti `worldReports` a `worldDirectory` –
`TravelReportDeps`; bez nich se nic nezapíše, ostatní testy a měření jsou beze změny).

- **Výjezd a tažení:** schránka bodu (`CampaignOutbox.knowledge`) nese u každé znalosti i `day` –
  den taktu bodu (`dayOfTick`). `deliverOutbox` po `KnowledgeRepository.merge` zapíše rodu vůdce
  zprávy o týchž mapách (po rodu a dni jedna dávka, snímky sídel přes `snapshotsOn`). Schránka
  z doby před zprávami (bez `day`) se přeskočí. Doručení po pádu zapíše totéž (sloučení je
  idempotentní). Výjezd místní mřížky (odříznutý nováček) znalost ani zprávy nepíše.
- **Výprava na trh a zásilka:** `sendMarketExpedition` a `sendShipment` po úspěšném odeslání zapíšou
  rodu odesílatele zprávy o mapách cesty se dnem odeslání: po zemi `cellsToward(from, to)` (krok =
  znaménko rozdílu jako `stepToward`, bez výchozí mapy, s cílem; `recordTripReports` nechá jen
  mapy uvnitř hranice – `insideWorld(worldSeed, ·)`, bez seedu všechny), člunem
  `cellsAlongRiver(worldSeed, from, to, river)` (sled odtoků `drainTargetOf`). Člun se pozná podle
  člunů výpravy (`expedition.boats`). Chyba zápisu odeslání nerozbije (stav vsi už je uložený).
  Zásilky z Odvodů, výkupného a domény jdou stejnou cestou (`shipmentDepsOf`, `shipmentDeps`).
- Zpráva domácí mapy se z cest nepíše – rod ji zapisuje okolí (`near`) při otevření popisu.

### Vyprávění kupců

Zpráva `merchants` (plán 2026-12-04 – Úloha 7, Rozhodnutí plánu 5; `application/step-caravans.ts`,
volitelné závislosti `StepCaravansDeps.worldReports` a `worldDirectory` – bez nich krok světa
karavan beze změny; worker je předává z `gameDeps()`).

- **Kdo a o čem:** zastávka karavany (`merchants-arrive`) – každá živá ves mapy se stezkou kostry
  – slyší o mapách plánu, kterými karavana prošla (`caravanTraversedCells`, jen uvnitř hranice
  `insideWorld`; Martin 5. 12. 2026: „Ať vypráví o všem, čím prošli“): od posledního rozhodnutí
  (vjezd branou, otočení, objížďka brodu) po mapu zastávky včetně – kam jede, ne. Úsek za hranicí
  (`outside`) nic; otočená karavana vypráví jen o cestě od otočení. Den zprávy = den zastávky. Rozjezd prvního kroku a návrat na mapu po otočení
  (`reentry`) nezastavují, nevyprávějí tedy nic.
- **Zápis po uložení světa:** krok sbírá vyprávění v paměti (ves → mapa → poslední den) a zapíše ho
  až po úspěšném `saveDay` (`recordMerchantTales`) – krok, který prohrál souběh nebo spadl při
  uložení, nezapíše nic; pád mezi uložením a zápisem zprávy ztratí (doplní je další karavana).
  Vsi na rody jedním `housesOfVillages` (ves bez živého rodu nic), rod a mapa jednou za krok
  s posledním dnem, po rodu jedna dávka `merge` (dvě vsi téhož rodu – jedna dávka). Snímky sídel
  jednou za krok (`snapshotsOn`) jen map se sídlem podle faktů kroku (`maps()`), ostatní mapy
  „nikdo tu nebydlí“ – jako fakta karavan jsou z okamžiku kroku. Chyba zápisu jednoho rodu
  nezastaví ostatní a vyhodí se na konci (worker ji zaloguje, svět karavan je už uložený).
- **Beze změny simulace:** zápisy do schránek vsí, karavany a mýta jsou s vyprávěním i bez něj
  stejné; krok po dnech = naráz (tytéž zprávy). `StepCaravansResult.reports` = zapsané zprávy.
  Testy: `application/__tests__/step-caravans.test.ts` (vyprávění kupců).
- **Měření** (seed 20270101, rok 600, 20 vsí na hlavních stezkách, každá jiný rod, 48–72 karavan
  přes mapu za 2 roky): ≈ 142 000 zpráv za rok v 530 dávkách (≈ 270 na dávku, nejvýš 621), rod zná
  po roce 1 300–1 560 map. Krok v paměti +37–40 % (rok 0,95–1,04 s → 1,32–1,45 s, den medián
  1,9 → 2,5 ms). Proti skutečné DB (přehrání týchž uložení a dávek, stroj pod zátěží jiných běhů)
  zprávy přidají ≈ 93 s za herní rok proti ≈ 29 s kroku bez nich (den se zprávami medián 240 ms,
  nejvýš 1,9 s) – zápis řádků je dražší než krok sám. Obnova jen po 30 / 90 / 180 dnech by zápisy
  snížila o 34 / 57 / 68 % (neprovedeno – mění pravidlo).

### Ráz krajiny

Plán 2026-12-04 – Úloha 12; příklad návrhu „Les a kopce“. `landscapeGist(landscape): CellGist`
(`domain/world/description/gist.ts` – odchylka od plánu, návrh Clauda: soubor je u popisu světa,
ne v `landscape/`, aby krajina nezávisela na světě) = les (`dense` / `groves` / `open`) a výšky
(`mountains` / `hills` / `flat`); `landscapeMeasures` dává surová čísla – podíl lesních políček
a rozpětí výšek suchých políček (voda se nepočítá). Meze jsou `WORLD_DESCRIPTION.gist`.

- **Meze podle měření** (seedy 1, 2, 3, 20270101 × 200 map z kostry světa, 800 map): generátor
  drží podíl lesa v pásmu ≈ 58–66 % a rozpětí výšek ≈ 17–32 m, proto jsou meze úzké – les `dense`
  od 63,5 %, `groves` od 59,5 %, jinak `open` (louky); výšky `mountains` od 25,5 m, `hills` od
  21 m, jinak `flat`. Rozdělení: louky 19,6 %, háje 51,6 %, les 28,7 %; rovina 22,5 %, kopce
  51,7 %, hory 25,8 % (každá třída ≥ 10 %). Prémiové krajiny výšky přesahují.
- **Kdo ráz zapisuje:** (1) tažení a výjezdy – `gistsOfKnown` (`step-shared.ts`) vezme krajinu
  z `CampaignCells.mapOf` (mapa, kterou bod načetl a mezipaměť krajin drží; nic se negeneruje
  navíc), ráz jde ve schránce bodu (`CampaignOutbox.knowledge[].gist`) a `deliverOutbox` ho vloží
  do zprávy `travel` (`recordTravelReports`, parametr `gists`). Bez úložiště zpráv se krajina ani
  nečte. (2) Okolí při otevření popisu – `describeWorldFor` dohledá jen sousední políčka, jejichž
  zpráva ráz nemá (jeden `ofHouse` předem), krajinu vezme z volitelného `deps.cellLandscape`
  (`CellLandscapeLookup` – sídlo z `settlementsOn.settlementId`, prázdná mapa `emptyCellTerrain`;
  web `worldLandscapes` v `lib/world-description.ts` přes `createCaravanLandscapes`) a ráz zapíše do
  zprávy `near`; vlastní mapy vsí rodu se přeskočí. Druhé otevření krajinu nezjišťuje (zpráva ráz
  už má; v mezipaměti nic nezůstává). Výprava na trh a zásilka ráz nenesou (krajinu nečtou).
- **Čas:** první otevření popisu s 8 novými sousedy ≈ 8 × 70–105 ms generování krajiny (stroj pod
  zátěží) ≈ 0,6–0,9 s, tedy pod 1 s.
- Testy: `domain/world/description/__tests__/gist.test.ts`, `application/__tests__/world-description.test.ts`
  (ráz jednou, druhé otevření nic nezjišťuje), step-campaigns.test.ts (ráz ve zprávě z tažení).

### Mapa světa (vývojový mód)

Grafická mapa celého světa jen pro účet s `devMode` (Martin 4. 12. 2026: celý svět graficky vidí
jen dev, hráči slovní popis). Stránka `/game/world-map` (`apps/web/app/game/world-map/page.tsx`) –
bez `devMode` 404; odkaz „Mapa světa“ (`target="_blank"`) je ve Vývojářském menu (`DevMenuPanel`).
`?x&y&size` = výřez v mapách (výchozí `fullWorldView` – čtverec kolem obdélníku vnitřku i hor s okrajem
3 mapy), `?house=<id>` = znalost cizího rodu; nadpis nese rozměr obdélníku masky.

- `application/dev-world-map.ts` – `devWorldMap(deps, { devMode, playerId, houseId?, worldSeed,
today })`: sídla (`relation` – vztah k vybranému rodu přes `relationsOf`: `own`, `vassal`, `lord`,
  `enemy`, jinak `player` / `npc`; bez rodu null; deps nově `vassalages` a `wars`; web barví
  `RELATIONS` v `lib/world-map-relations.ts` (ne v klientském `WorldMapSvg.tsx` – serverová stránka by dostala prázdný odkaz) – barva a ikona vztahu; legendu kreslí `world-map/page.tsx` bez slov – kolečko v barvě sídla s ikonou, jméno vztahu v `title`, Martin 11. 12. 2026: „Mohla by ta legenda na mapě být grafická?“) (`caravans.maps()` + `snapshotsOn` + `House.kind`; mýto `tollCoins`, jak ho znají
  kupci – `caravans.knownTolls()`, plán 2026-12-05-patrols – Úloha 4), karavany
  (`caravanPointCell` + krok pohybu: `from` = `caravanPreviousCell`, null u brány a u karavany čekající
  u brodu, ta stojí na předchozí mapě; `departMilliDay` = střed pobytu na `from` = (`mapEnterBefore` +
  `milliDay`) / 2, `arriveMilliDay` = `milliDay` + `mapMilliDaysAt` / 2, pobyt na mapě =
  `caravanMapMilliDays` řádku mapy, bez faktů `CARAVAN_MAP_MILLI_DAYS` – den ve vsi a sníh na mapě
  `from` se nezapočítají), zprávy rodu (`worldReports.ofHouse`; výchozí vlastní rod). Bez `devMode`
  `WORLD_MAP_DEV_ONLY`. Odchylka od plánu (návrh Clauda): vstup nese `worldSeed` a `today`.
- Pohyb karavan (Martin 10. 12. 2026: „Mohly by ty tečky karavan se po mapě skutečně sunout?“):
  `apps/web/lib/caravan-position.ts` – `caravanPosition(karavana, nowMilliDay)` lineárně mezi středy
  `from` a `cell`; `WorldMapSvg` (`useCaravanClock`) přepočítá herní čas (`milliDayAt`, hodiny
  `currentWorld()` ze stránky) 10× za sekundu a při skryté záložce stojí, jednou za 15 s
  `router.refresh()` načte karavanám další krok.
- `apps/web/lib/world-map.ts` – `worldMapDrawing(seed)`: `bounds` = `WorldMask.outer`, hory
  (`mountains` – horská políčka po řádcích `[y, fromX, toX]`), průlomy (`outlets` –
  `worldDrainage(seed).outlets` se jménem řeky `riverNameAt`), obrys hranice (`border` –
  `borderOutline(mask)`: hrany mezi políčkem uvnitř a mimo spojené do jediné uzavřené čáry proti
  směru hodinových ručiček, rohy x ± 0,5; v úhlopříčném dotyku zahne doprava), řeky uvnitř
  i v horách (`upstreamSize` + `drainTarget` – soutěska průlomu a úsečka z průlomu ven, mimo D
  voda neteče), jména řek (`riverNames` – jedno na tok u prostřední mapy toku uvnitř hranice,
  `angle` podél toku z políček ± 3, nikdy vzhůru nohama),
  stezky uvnitř hranice po rozích s tokem `caravanFlow`, uzly, brody (`trailFords`), brány
  (`borderGates`), reliéf (`relief` – PNG v data URL a jeho obdélník v SVG); mezipaměť po seedu
  (strop 4), první výpočet ≈ 1,4 s. `portPoint` sdílí `/dev/skeleton`.
- `apps/web/lib/world-relief.ts` – reliéf (Martin 9. 12. 2026: „A nebo by stačilo jen barevné
  odlišení, prostě aby ta mapa vypadala alespoň trochu plasticky“): `worldRelief(seed)` = RGBA
  obdélníku `WorldMask.outer`, políčko = pixel, mimo vnitřek a hory průhledno. Výška vnitřku =
  `WorldDrainage.height` (nejlevnější cesta k průlomu), hory od kraje kotliny ven o
  `MOUNTAIN_RISE` na mapu (BFS); výška se vyhladí (`smooth` – okno ± 2 mapy, 2 průchody, jinak
  pruhy podél os mřížky). Barva vnitřku podle kvantilu výšky (`LOWLAND_STOPS` – zelená, žlutá,
  hnědá, ať je vidět i rozdíl v kotlině), hory `MOUNTAIN_RGB` podle vzdálenosti od kotliny
  (tmavě hnědá → šedá). Stínování od severozápadu 45° ze sklonu sousedních výšek, jemné
  (`SHADE_*`, násobek jasu 0,8–1,12). `encodePng` – PNG přes `node:zlib` (filtr Sub), jen server.
- `components/world-map/WorldMapSvg.tsx` – SVG, kolečko přibližuje ke kurzoru a tažení posouvá výřez (čáry a značky drží tloušťku na obrazovce), vrstvy zaškrtávátky (reliéf – jeden `<image>` (`data-layer="relief"`) pod všemi ostatními vrstvami, zvětšený s vyhlazením, zapnutý od začátku; čtverce herních map – vzor `world-map-grid`, hory (`data-layer="mountains"` – řádky šedě, průsvitně), hranice (obrys `world-map-border` fialově – dřív kruh 100 map, brány, průlomy `world-map-outlet` – modrý kosočtverec, `title` „Průlom – řeka …“), řeky, stezky, tok
  karavan, jména řek (`world-map-river-name`, kurzíva podél toku, písmo drží velikost na obrazovce), sídla s názvy vsí (`world-map-settlement-name`), karavany, znalost rodu, přepadení), popisky v `title`. Přepadení karavan, o kterých
  rod ví (`knownRaidsOf` – docs/code/news.md, Rozhraní), jsou ikony nad SVG (`world-map-raid`,
  ikona kupců v červeném kruhu) s popiskem `Tooltip` – den přepadení.
- Testy: `application/__tests__/dev-world-map.test.ts`, `apps/web/lib/__tests__/world-map.test.ts`,
  e2e `world-description.spec.ts` (mapa světa, ikona přepadení).

## Odtržená ves (plán 2026-12-11-peace-pledge – Úloha 5)

Odtržená ves (správa `breakaway`, docs/code/vassalage.md – Odtržení) zůstává na účtu hráče
(`settlement.owner_id`), proto ji adresář rodů a přehled hráčových vsí dál počítají k jeho sídlům;
řídí ji nový NPC rod (`AlarmOwnerPort.ownerOf` → `npc`) a hráč v ní nemá žádná práva (`BROKEN_AWAY`).
Samostatný záznam odtrženého rodu v adresáři (jméno vojvody a ves jako u ostatních NPC rodů) zatím
není – návrh Clauda, doplní se spolu s dialogy a upozorněními na webu.

## Druhé sídlo na mapě (dobytí vsi, fáze 2 – Úloha 12)

Dvě vsi dvou pánů stojí na jedné mapě (village-conquest.md). V databázi je to **druhé sídlo**
(`settlement.map_settlement_id` = sídlo mapy, hostitel; null = sídlo mapy) s vlastní vsí.

- **Schéma** (`schema/settlement.ts`, migrace `0068_material_quentin_quire.sql`): sloupec
  `map_settlement_id` (FK na `settlement`, `on delete cascade`); `settlement_grid_idx` a
  `settlement_local_idx` platí jen pro sídla s `map_settlement_id IS NULL` (druhé sídlo kopíruje
  `grid_*` i `local_*`); nový unikátní `settlement_map_uq` – nejvýš jedno aktivní druhé sídlo mapy.
- **Sídla** (`SettlementRepository`): `createCoSettlement({ ownerId, mapSettlementId })` v transakci se
  zámkem řádku sídla mapy zkopíruje `landscape_seed`, `layer_versions`, `skeleton`, `weather_seed`,
  `grid_*` a `local_*`; `premium_type` zůstane null (`premiumTypeCounts` a `lastPremiumType` počítají
  jako dnes), ale `Settlement.premiumType` druhého sídla adaptér vyplní typem sídla mapy
  (`toSettlements`) – krajina je táž (`settlementLandscape`). Null = mapa už druhou ves má, sídlo
  mapy není aktivní nebo je samo druhým sídlem. `coSettlementsOf(mapSettlementId)` = aktivní druhá
  sídla v pořadí založení. `holderAt` a `occupiedCells` vidí jen sídla mapy.
- **Vsi** (`VillageRepository`): `findMap(villageId)` vrátí dvojici `{ host, guest }` z kterékoli
  vsi (null = ves druhou ves nemá). Z vsi hosta najde druhé sídlo aktivní přednostně, jinak archivované
  (konec hry druhého pána host nezamkne; archivovaná druhá ves se dál nedopočítává pro jejího pána, jen
  dvojice se bez ní nerozpadne – sloučení map patří do fáze 4). `saveMap(host, guest)` zapíše obě vsi v jedné transakci s kontrolou
  verze každé (`updateState`, sdílené se `save`) a souhrnem k nové verzi; nesedí-li verze jedné,
  vrátí null a nic se nezapíše. `save` vsi se `state.mapShare` vyhodí výjimku – ukládá se jen přes
  `saveMap`. `weatherSeedOf`, `merchantStopsOf`, `discoveriesOf` a `contagionOf` čtou sídlo mapy
  (`map_settlement_id` ?? vlastní id) jedním dotazem (`coalesce` v podmínce, bez dotazu navíc pro
  jedinou ves). Volitelný `ownerTodayOf(settlementId)` (den druhého pána) je port, který používá
  `updateVillage`; skládá ho `createOwnerAwareVillages` (`packages/server/src/deps.ts`) pro worker i
  web. `assignWorldCell`
  vrací druhé sídlo přes `toSettlements` (typ sídla mapy a `mapSettlementId`); `ownersWithManyActive` počítá
  druhá sídla taky (ve fázi 2 mají jiného držitele než host).
- **Paměť** (`packages/server/src/village-cache.ts`): `findMap` záznamy zapamatuje, `saveMap` obě vsi
  obnoví (při konfliktu obě zahodí). **Testy:** `InMemoryVillages.pairOnMap`, `findMap`, `saveMap`;
  `InMemorySettlements.createCoSettlement`, `coSettlementsOf`.
- **Vývojová druhá ves** (Úloha 15b): `addCoVillage(deps, input)` (`application/co-village.ts`) založí druhé
  sídlo a ves z domácnosti hosta (`carveCoVillage`, `carvablePersonOf`) a obě vsi uloží přes `saveMap`;
  mapa už druhou ves má → `{ ok: false }`. Používá ji jen `db:seed-test-world -- --co-village`
  (accounts.md); e2e `co-village.spec.ts` zapisuje sídlo a stavy přes SQL pomocníky.
- `restoreSettlementIndexes` (`test-database.ts`) teď porovnává i definici indexu – test migrace 0013
  zakládá starou podobu `settlement_grid_idx`, kterou by jinak běh nechal v testovací databázi.
