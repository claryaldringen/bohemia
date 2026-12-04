# Mosty, mýto a karavany – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cizí kupci přestanou být jen tržním dnem ve vsi a stanou se karavanami, které skutečně jedou po síti stezek kostry: na mapě hráče zaplatí mýto, které si hráč určil (nejvýš cenu objížďky), jinak se otočí a jedou jinudy; za povodně stojí brody pro všechny (karavany, vojsko, výpravy, vesničany) a karavana počká, nebo objede; karavana a její zvířata jedí a kupují jídlo na trzích po cestě a přes mapu jedou stejnými rychlostmi jako lidé a vozy ve vsi – vozová cesta hráče je zrychlí. Hráč smí od roku novinky postavit dřevěný most (od 800) a kamenný most (od 1130) přes jakýkoli vodní tok; most převede lidi, vozy, karavany i vojsko i za povodně, dokud ho povodeň nestrhne, obránce nestrhne nebo útočník nezapálí.

**Architecture:**

- **Karavana je entita světa**, ne funkce vsi: tabulka `merchant_caravan` a krok světa `stepCaravans` (use-case, `runWorldTasks` ve workeru, vzor `step-journeys.ts` a `step-campaigns.ts`). Odjezdy dává dnešní jízdní řád kupců (`merchantVisits` / `merchant-plan.ts` – 4 průjezdy spojení ročně, okno 60 dní, směr losem), takže **bez mýta, povodně a vozové cesty karavana přijede do každé vsi týž den jako dnes**. Rozhoduje se jen na mapě s mýtem a u zatopeného brodu (`world/caravans/route.ts` – čistá doména, Dijkstra po spojeních stezek kostry jako `trailDetour`).
- **Ves dostane kupce schránkou** (`village_inbox`, world.md – Schránka vsi): `merchants-arrive` místo dnešního `merchantVisits(merchantStops, day, day)` v `merchantsArrive` – od dne převodu (`VillageState.merchantsFromInbox`); `toll-paid` připíše mince vsi, která mýto vybírá. Ves bez zastávek a úložiště bez portu (testy jádra, kalibrace, zlaté otisky) žije bit po bitu jako dnes.
- **Svět o mapách hráčů ví jen ze souhrnu vsi** (`VillageDigest` – nepovinné pole `caravanFacts` bez změny verze, jako `trailExits`): čas přejezdu stezky mapy z rychlostí ve vsi, stojící most přes řeku kostry, vybírající ves. Mýto je nastavení **sídla** (`settlement.toll_coins`), ne vsi – správce ho tak drží beze změny (Martin 2. 12.).
- **Povodeň mapy bez vsi** z odvozeného seedu (`cellWeatherSeed(worldSeed, cell)`), mapa se sídlem ze svého `weather_seed`; zavřený brod = dny stojící vody `FLOOD.standDays` od dne povodně (`fordsClosedOn`). Jedna funkce pro karavany, mřížku pochodu, síť pěšin a výpravy mezi mapami.
- **Most je stavba vsi** (`VillageState.bridges?: Bridge[]`, `BuildKind` / `ConstructionKind` `'bridge'`), mění jen terén chůze, vozů a pochodu jako zemní práce (`withTerrainEdits`) – krajina, vrstva překážek ani síť stezek kostry se nemění. Ves bez mostu simuluje bit po bitu jako dnes.
- Web jen ukazuje a posílá záměry (`placeBridge`, `setToll`); scéna mostu podle mola (`pier-renderer.ts`), kreslí se jen při změně.

**Tech Stack:** TypeScript 6 (strict), `packages/game` (doména, use-casy, Vitest), `packages/db` (Drizzle, migrace, adaptéry), `packages/server`, `apps/worker`, `apps/web` (Next.js 16, React 19, Babylon.js 9), Playwright, Blender (ikony).

**Spec:**

- `docs/design/bridges.md` – závazný (Martin 4. 12. 2026): Pravidla, Rozhodnutí.
- `docs/design/markets.md` – Mýto a cesty karavan (Martin 2. 12. 2026), Pravidla bod 6, Rozhodnutí plánu 4 (bod 5 – kupci), Měšec kupců bez dna.
- `docs/design/premium-landscapes.md` – Kalibrace (obchod, objížďka, „Průsmyk jen na stezce s dlouhou objížďkou“, Nejistá čísla 5 a 6); `docs/design/world-skeleton.md` (Stezky – síť uzlů, Hustota a stejné podmínky); `docs/design/disasters.md` (Kraj = mapa, Povodeň potoka); `docs/design/roads.md` (Druhy cest a rychlosti, Vozová cesta, Úprava cesty s hatí a lávkou); `docs/design/wagons.md`; `docs/design/war.md`; `docs/design/boats.md`; `docs/design/stone-masonry.md`; `docs/design/discoveries.md` (novinky se šíří po mapách – dřevěný a kamenný most).
- Mapa kódu: `docs/code/world.md` (Kostra světa – Objížďka úseku stezky, Zastávky stezky, Místa; Schránka vsi), `docs/code/village-trade.md` (Cizí kupci – plán, Cizí kupci ve vsi, Stezka kostry, Zemská stezka), `docs/code/village-disasters.md` (Počasí kraje, Povodeň P6), `docs/code/village-roads.md` (Vylepšení pevné cesty a chůze podle stupně, Vozová síť, Vozová cesta), `docs/code/war.md` (Mřížka pochodu, Průlomy), `docs/code/journey.md`, `docs/code/vassalage.md` (Po řece, zásilky), `docs/code/worker.md` (Souhrn vsi, Soubory – `runWorldTasks`), `docs/code/village-buildings.md`, `docs/code/village-masonry.md`, `docs/code/scene-village.md`, `docs/code/web-ui.md`.

## Global Constraints

- **Předpoklad:** sloučené **novinky** (`docs/design/discoveries.md`, dnes rozdělané v `world/discoveries.ts`, `world/rules-discoveries.ts`) – `Discovery` `'woodenBridge' | 'stoneBridge'`, rok novinky vsi (`VillageState.discoveries`), důvod zašednutí „Zatím neznámé“; sloučená **ruda** (mění `premium/value.ts`) a **víno** aspoň po Úlohu 9 (trh a kupci) pro Úlohy 6–7 a celé víno (Úlohy 1–16 plánu vína) pro Úlohy 8–17 – sdílejí `BuildKind`, `build-intent.ts`, `simulate-build.ts`, klíče sítě pěšin, katalog staveb, ikony a scénu (Pořadí a vlny níž). Před každou úlohou ověř (`grep -rnw <jméno> packages apps --include='*.ts' --include='*.tsx'`, bez `node_modules` a `.next`): `trailDetour`, `cellTrailDetour`, `trailStops`, `trailPath`, `TrailConnection`, `settlementMerchantStops`, `merchantVisits`, `merchantsArrive`, `withMerchantStops`, `riverCrossings`, `skeletonSlice`, `yearWeather`, `floodToday`, `floodDay`, `inDisasterProtection`, `marchGrid`, `MARCH_GRID_VERSION`, `pathTerrainOf`, `withTerrainEdits`, `roadWalkSpeed`, `cartRoadSpeed`, `startWagonRoad`, `withSkeletonRoute`, `villageDigest`, `digestsOf`, `checkPierPlacement`, `watersCenterline`, `CARAVAN_DAY_KG`, `discoveryYearAt`. Chybí-li jméno z novinek, úloha čeká.
- **Otázky** (konec plánu) – u každé je úloha, kterou blokuje, a co platí bez odpovědi (doporučení). Úlohy 1, 2, 8–11, 15 nic neblokuje.
- **Mimo plán:** dálkové karavany přes víc spojení (Otázka 1 – doporučení ne), mýto z výprav a zásilek hráčů (mýto platí jen cizí kupci – „mince za průjezd karavany jeho mapou“), most jako zboží trhu nebo zakázka, správce staví most nebo mění mýto (most a mýto si určí hráč; správce mýto drží), převoz přes řeku, nová spojení stezek kostry přes most (graf kostry se po spuštění nemění), kalibrace na víc vsích, změna generátoru krajin podle měření mýta (Úloha 20 jen měří – rozhoduje Martin).
- **Krajina se nemění:** žádná vrstva, verze vrstvy ani zlatý otisk krajiny, překážek a kostry (`CURRENT_LAYER_VERSIONS`, `SKELETON`, `golden.test.ts` kostry). Most mění jen terén chůze, vozů a pochodu vsi (jako zemní práce), ne krajinu. Jízdní řád kupců (`merchant-plan.test.ts` – zlatý otisk) zůstává – je to rozpis odjezdů.
- **Čísla jen v `rules*.ts`** s odkazem na sekci návrhu: `rules/rules-bridges.ts` (`WOODEN_BRIDGE`, `STONE_BRIDGE`, `BRIDGE_FLOOD`), `rules/rules-merchants.ts` (`CARAVANS`, `TOLL`), `war/rules-war.ts` (`WAR.bridge`). `PREMIUM_VALUE.caravan` se přestěhuje do `CARAVANS` (jedno místo pro hodnotu mapy i hru). Změna čísla = i text v návrhu.
- **Stav vsi:** nové části volitelné a chybí, dokud se nepoužijí (`bridges`, `merchantsFromInbox`, `toll` – příjem a karavany roku, `Construction.bridge`). Převody jen jako nové záznamy na konec `VILLAGE_MIGRATIONS` (`core/migrations.ts`), jednou a idempotentně; převod načtení `merchant-caravans` (vzor `merchant-stops`). Kodek je obecný JSON – ověří test kodeku.
- **Determinismus:** bez `Math.random`, `Date.now()`, `new Date()`. `placement/placement-bridge.ts` a `paths/bridge-terrain.ts` do `DETERMINISTIC_LAYER_FILES` (`eslint.config.mjs` – náhled mostu a pěšiny přes most počítá i prohlížeč). Trasa karavany počítá jen server, ale je deterministická (pevné pořadí sousedů a remíz jako `trailDetour`). Čas karavany v **tisícinách dne** (celá čísla – součet bez chyby; bez vozové cesty celé dny jako dnes). Dopočet vsi po kouscích i vcelku dá týž stav; krok světa karavan po dnech i najednou (dohánění po výpadku) dá tytéž zápisy.
- **Hexagon:** doména a use-casy bez infrastruktury (ESLint). Seed světa, políčka a souhrny vsí zná jen use-case (`stepCaravans`, `setToll`, `placeBridge`); ves dostane jen události schránky. Adaptér jen mapuje data (souhrn píše jako dnes `village.digest` ze `villageDigest`). Žádná herní logika ve webu ani ve workeru.
- **Zlaté otisky se nesmí změnit:** ves bez mostu, bez počasí (`weatherSeed` chybí – zlaté vsi, kalibrace) a bez zastávek kupců simuluje bit po bitu jako dnes (i se správcem); mřížka pochodu mapy bez mostu a bez povodně beze změny (`march.test.ts` – otisk brodů a tras); `merchant-plan.test.ts` beze změny. Měnit se smějí jen výčtové testy (`BuildKind`, katalog staveb `build-items`, výčty kroniky, `MARCH_GRID_VERSION`) a testy kupců, které dnes počítají s `merchantVisits` uvnitř vsi (`market-merchants-years`, `market-slaves-years`, `gold` – dostanou kupce z in-memory světa karavan; výsledek bez mýta a povodní musí vyjít stejně – Úloha 6).
- **Pasti:**
  - **Při shodě vždy dnešní volba:** karavana při shodě ceny zaplatí a jede dál (přímé spojení), u zatopeného brodu při shodě počká; ves při shodě času pěšky přes most a brodem jde brodem (dnešní trasy). Porovnávat s `EPSILON` / v celých tisícinách.
  - **Mince z mýta vznikají** (měšec kupců bez dna – markets.md) – součet mincí světa se mění i platbou mýta; testy mincí světa (`coinsOfWorld`) to musí počítat.
  - **Karavana na trhu nezdržuje svou cestu** (dnes stejně – pobyt kupce je tržní den vsi, ne posun jízdního řádu) – jinak by čas karavany závisel na dopočtu vsí.
  - **Vesnice pozadu:** schránka posune událost na `last_day + 1` (world.md – Schránka vsi); dny vsi před převodem `merchantsFromInbox` jedou podle jízdního řádu – jinak by kupci chyběli nebo přišli dvakrát.
  - **Mapa s víc vsemi:** mýto vybírá jedna ves (Otázka 5), most a čas přejezdu platí ze všech vsí mapy (nejlepší).
  - **Brod v kostře:** karavana zná jen brody řeky kostry (`riverCrossings` výřezu na políčku spojení), krajinu prázdných map negeneruje (Otázka 6).
  - Nic drahého při každém pohledu: graf spojení v okně jednou na krok (mezipaměť po seedech jako `trailDetour`), brody spojení jednou (`trailFords` s mezipamětí), terén mostu přes `WeakMap` jako `pathTerrainOf`.
- **Scéna:** Babylon jen z konkrétních modulů, **kreslí se jen při změně**, nové instance přes `setStaticInstances`, materiály dřeva jako molo (`WOOD`), kámen jako kostel. Žádný nový vertex buffer na postavě (limit 8 – WebGPU). Karavana kupců ve scéně jen jako dnes (návštěvník trhu); cesta karavany po mapě se nekreslí (mimo plán).
- **Rozhraní jako v 0 A.D.:** ikona mostu v mřížce staveb se zkratkou, zašedlá s důvodem u kurzoru („Zatím neznámé.“, „Most jen přes vodní tok.“); mýto jako ikona s číslem a šipkami v panelu stezky, slova jen v `Tooltip`. Žádné popisky ani průvodce.
- **Kontroly na konci každé úlohy:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs` a `nice -n 19 npm run test` (Vitest vždy `--testTimeout=30000`, nikdy dva běhy souběžně – `pgrep -fl "[v]itest"`). Úlohy 6, 10–14, 21 navíc `nice -n 19 npm run test:slow`; Úlohy 3, 4, 5, 6, 10 `npm run test:db`. E2e jen v Úlohách 19 a 22 (sériově – `pgrep -f "[p]laywright test"` předtím nic nevrací; dev server :3010 nespouštět znovu).
- **`docs/code/`:** úloha, která přidá nebo přejmenuje jméno, opraví v téže úloze mapu kódu (jinak padne `check:docs`): nový soubor **`docs/code/village-bridges.md`** (mosty – stav, umístění, stavba, síť, povodeň, válka, scéna) s řádkem v tabulce Mapa kódu v `CLAUDE.md`; karavany a mýto v `village-trade.md` (nové body „Karavany kupců – svět“ a „Mýto“ za „Cizí kupci ve vsi“) a `world.md` (Kostra – Brody stezky, Počasí prázdné mapy); krok světa ve `worker.md`. Návrhy v `docs/design/` až v Úloze 22 (kromě výsledků měření – Úloha 20, 21).
- **Jazyk a zápis:** česky komentáře i docs, krátká pomlčka „–“. Vlastní rozhodnutí jsou „návrh Clauda“, Martinova slova s datem. Commity Conventional Commits česky, na konci `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Agenti:** žádní subagenti, žádné `sleep` v popředí, `pkill`, `rm -rf`, `git stash` ani `git branch -D`. Neslučovat, nepushovat, nemigrovat do `bohemia` (migraci pouští koordinátor). Nejvýš ≈ 150 kroků na úlohu. DB `bohemia` jen ke čtení. Měření na víc vsích se nespouští (Úloha 20 měří svět karavan, ne simulaci vsí).

## Martinova rozhodnutí

Doslova, s datem:

1. **Kdy:** Martin 4. 12. 2026: „Mosty, mýto a kravany můžeme udělat klidně hned, stejně se ještě pracuje na dalších věcech“ – tedy před spuštěním světa.
2. **Mýto určí hráč:** Martin 2. 12. 2026: „Ať si ho určí hráč. Pokud ho karavana nebude chtí zaplatit, tak se otočí a odjede zpátky - zkusí třeba projet mapou jiného hráče, kde je mýto niží“.
3. **Správce:** Martin 2. 12. 2026: „mýto, které určil hráč a pak ves přenechal správci, tam mýto zůstane tak jak bylo nastavené“.
4. **Nejvýš cena objížďky, průsmyky na dlouhé objížďky:** Martin 2. 12. 2026: „Jo“ (markets.md – Mýto a cesty karavan); Martin 30. 11. 2026: „Průsmykem bude chodit víc karavan než přes brody v nivě – tím by se to mělo vyrovnat. Brodů je v česku spousta, důležitých historických průsmyků jen pár“.
5. **Povodeň zavře brody:** Martin 2. 12. 2026: „v průběhu jakýchkoliv povodní jsou brody na mapě neprůchodzí“; objížďka: „Jak přes průsmyk? Přes jiný brod, případně časem přes most až je zavedem“.
6. **Karavana jí:** Martin 2. 12. 2026: „Ještě tam přidej, že karavana a její zvířata musí něco jíst“.
7. **Stezka je vyšlapaná cesta, zrychlí ji hráč:** Martin 4. 12. 2026: „To si asi nerozumíme - není to stezka, ale spíš trasa, repsektive vyšlapaná cesta, protože tamtudy chodí karavany od nepaměti. Bude jen jen na hráči zdali ji na své mapě vylepší až na vozovou cestu, čímž karavany zrychlí“.
8. **Rychlost karavany:** Martin 4. 12. 2026 (na otázku, o kolik má vozová cesta karavanu zrychlit): „Karavana se nijak neliší od lidí a vozů ve vsi“ – žádný vlastní koeficient; přes mapu jede rychlostmi chůze a vozů ve vsi podle druhu cesty.
9. **Mosty:** Martin 4. 12. 2026: „Dřevěné mosty dejme od roku 800. Mohou překlenout jakýkoliv vodní tok. Půjdou snadno zničit (např. v případě obléhání), ale také je snadno zničí povodeň. Kamenný most pak bude od roku 1130, povodeň ho sice může zničit, ale bude to nesrovnatelně těžší než v případě dřevěného mostu“.
10. **Kdo most zničí:** Martin 4. 12. 2026 (obránce strhne, útočník zapálí?): „Obojí“.
11. **Povodeň a most:** Martin 4. 12. 2026 (1 ku 6 dřevěný, 1 ku 100 kamenný): „Ano“.
12. **Cena mostu:** Martin 4. 12. 2026 (1 kláda a 8 čd na metr, kamenný ≈ 10× práce): „Zkusme to tak, kdyžtak to později zklalibrujeme“.
13. **Novinky se šíří po mapách:** Martin 4. 12. 2026: „Udělej šíření po mapách.“ (discoveries.md – dřevěný most 800, kamenný 1130 jsou novinky).

## Rozhodnutí plánu (návrh Clauda)

1. **Karavana jede své spojení** (Otázka 1): odjezd, směr a den z jízdního řádu (`merchant-plan.ts` – průjezd `p` roku `y` spojení `key`), cíl = druhý uzel spojení. Objížďka vede přes jiná spojení v okně `TRAIL_DETOUR_WINDOW_BLOCKS` (8 bloků) – stejná síť jako `trailDetour`, takže „nejvýš cena objížďky“ je přesně veličina, ze které počítá hodnota mapy (`mapValue.trade`).
2. **Čas na mapě:** dnešní den na políčko (`MERCHANTS.daysPerCell` = 1) platí pro vyšlapanou cestu (Martin 7.). Na mapě se vsí jede karavana rychlostmi ve vsi (Martin 8.): `dny = daysPerCell × T(osa stezky se stupni úseků) ÷ T(táž osa celá vyšlapaná)`, `T` z `cartRoadSpeed` (vozy) nebo `roadWalkSpeed` (soumaři) podle Otázky 2, s mokřinou a brody z `Road.ground`. Prázdná mapa = 1 den. Na mapě s víc vsemi nejrychlejší. Bez vylepšení přesně dnešní celé dny.
3. **Cena dne karavany v mincích** = `CARAVAN_DAY_KG` ÷ `MARKET.grainKgPerCoin` (7,9 kg obilí ÷ 90 ≈ 0,088 mince – lidé obilí, zvířata seno; markets.md – Karavana jí). Mýto je celé číslo mincí ≥ 0 bez horní meze (hráč určí); výchozí 0.
4. **Volba trasy:** cena cesty = Σ dny × cena dne + Σ známá mýta map na cestě; nejlevnější vyhraje, při shodě přímé spojení (dnešní cesta), pak menší klíč spojení.
5. **Na mapě s mýtem** (vstup na políčko, které mýto vybírá): zaplatí, když `mýto + cena zbytku cesty ≤ cena nejlepší jiné cesty odsud` (otočit se a objet; při shodě platí), jinak se otočí. Obojí si kupci zapamatují (`caravan_toll` – Otázka 4: sdílí všichni kupci). Zaplacené mýto dostane vybírající ves schránkou (`toll-paid`), otočení ves taky ví (`caravan-turned` – jen pro panel a kroniku).
6. **U zatopeného brodu** (políčko spojení s brodem řeky kostry, dny `fordsClosedOn`, bez mostu přes řeku na mapě): počká do opadnutí vody, nebo objede – co je levnější (dny čekání × cena dne proti objížďce); při shodě počká. Karavana pozná povodeň až u brodu (ne předem).
7. **Kdo vybírá mýto** (Otázka 5): nejstarší živá ves majitele sídla na mapě (vymřelá a opuštěná ne); sídlo bez živé vsi a prázdná mapa – zdarma.
8. **Jídlo:** karavana má lidi a zvířata `CARAVANS.people` / `animals` (dnes 8 + 8 – přesun z `PREMIUM_VALUE.caravan`). Na každém trhu u cesty chce obilí a seno na dny do další vsi na své trase (`wants` kupce + `grain`, `hay`), platí měšcem bez dna; co nekoupí, má ze zásob z domova – hlady nezemře, cestu nemění (žádná nová mez – nepřidávat pravidla navíc).
9. **Povodeň prázdné mapy:** `cellWeatherSeed(worldSeed, cell) = deriveSeed(worldSeed, 'weather:x,y')` – jen server (seed světa klient nezná). Mapa se sídlem bere svůj `weather_seed`. Brod je zavřený v dny `[den povodně, den povodně + FLOOD.standDays)` – i ve vsi v ochraně prvních 5 let (voda je, škody ne – `inDisasterProtection` brání jen škodám).
10. **Okno světa karavan:** jezdí jen spojení do `CARAVANS.windowBlocks` (= 8) bloků od bloku s mapou sídla; ostatní nikdo neuvidí. Nové sídlo přidá spojení od jejich příštího odjezdu (ne uprostřed jízdy).
11. **Převod kupců:** svět karavan si pamatuje den prvního kroku (`caravan_world.started_day`). Převod načtení `merchant-caravans`: ves se zastávkami dostane `merchantsFromInbox = max(lastDay + 1, started_day)`; dny před ním podle jízdního řádu, od něj jen ze schránky. Bez portu (testy jádra, kalibrace) nic.
12. **Most – tvar:** jeden klik na vodu, osa kolmo k toku (osa `watersCenterline` – potok i řeky), konce na prvním suchém bodu obou břehů; délka = vzdálenost konců (m, nahoru na celé metry), šířka `WOODEN_BRIDGE.widthM` 4 m (vozová cesta 3,5 m + zábradlí). Odmítnuto: bez vody pod osou, víc toků pod osou, konec na neprůchodném svahu (`CLIMB_SLOPE` – bridges.md), přes stavbu, molo, hradbu nebo jiný most. Natočení klávesou jako u staveb jen o ±15° od kolmice (návrh Clauda – šikmý most je delší).
13. **Most – cena a stavba:** dřevěný `WOODEN_BRIDGE = { logsPerM: 1, manDaysPerM: 8 }` (Martin 12.) + překážky; kamenný `STONE_BRIDGE.masonryM3PerM` 10 (mostovka 4 m, klenby a pilíře) stavěný jako kostel – stavební huť, kámen, vápno, malta (`CHURCH`, `LIME`, `MORTAR`) a skruž `centeringLogsPerM` 1; test hlídá kamenný ≈ 8–12× práce dřevěného. Rozestavěný most nepřevede nikoho.
14. **Most v síti:** pás mostu je terén chůze jako vozová cesta (`ROAD_WALK.speed.wagon`), vozu `CART_SPEED.road.wagon`, pochodu `MARCH_ROAD` + nový `MARCH_BRIDGE` (cíl zapálení); voda pod mostem průchozí jen po ose mostu. Lodě proplují pod mostem (síť řek `riverNetwork` beze změny); molo a most se nepřekrývají.
15. **Povodeň a most:** při každé povodni mapy (i malé) se los `deriveSeed(weatherSeed, 'flood-bridge:' + den)` po mostech podle id – dřevěný padne s šancí `BRIDGE_FLOOD.wood` 1/6, kamenný `stone` 1/100 (Martin 11.); ves v ochraně prvních 5 let ne (jako ostatní škody povodně). Kronika `bridge-lost`.
16. **Ve válce:** útočník zapálí dřevěný most, když u něj stojí a v `WAR.bridge.guardM` (30 m) není obránce – fáze otepi a hoření jako průlom palisády ohněm (`BattleBreach` `method: 'burn'`, cíl most); kamenný zapálit nejde (bridges.md). Obránce most strhne příkazem vsi **Strhnout** (`demolition.ts`, `WOODEN_BRIDGE.teardownManDaysPerM` 1, klády se nevrací) – v boji ne (Otázka 10).
17. **Chátrání:** dřevěný most chátrá a opravuje se jako ostatní dřevěné stavby (`repair.ts`, životnost `WOODEN_BRIDGE.lifeYears` jako lávka a hať – `ROAD_UPGRADES`), kamenný jako kostel.
18. **Brody ve vsi za povodně:** v dny `fordsClosedOn` mapy jsou brody terénu pěšin (`FORD`), vozu (`fordCost`) a pochodu (`MARCH_FORD`) neprůchodné, lávka a hať taky (Otázka 7); cíle za brodem jsou ty dny nedosažitelné (`passableAreas`) – práce dne jde jinam. Ves bez `weatherSeed` nic.

## Review Focus

1. **Bez mýta, povodně a vozové cesty** přijede karavana do každé vsi týž den jako `merchantVisits` – test Úlohy 5 na oknech seedů 1–3; ves bez zastávek a bez mostu bit po bitu jako dnes (zlatý otisk, `steward-slow`). Úlohy 2, 5, 6, 11.
2. **Mýto ≤ cena objížďky zaplatí, o minci víc se otočí** (i při shodě zaplatí); otočená karavana jede objížďkou a další karavana téhož spojení jede objížďkou rovnou. Test Úlohy 2.
3. **Zatopený brod:** čekání proti objížďce, most přes řeku na mapě brod otevře; brod kostry jen na políčku spojení, kde stezka řeku přechází. Úlohy 1, 2, 5.
4. **Mince světa:** mýto mince přidá jen vybírající vsi, nikde jinde nic nevznikne ani nezmizí (kromě kupců). Úloha 21.
5. **Most na potoce, řece kostry a řece prémie** přijat, na suché zemi, přes dva toky, na srázu a přes molo odmítnut; pěšina, vůz i vojsko přes most přejdou, rozestavěným ne. Úlohy 9, 11, 17.
6. **Dopočet po kouscích** přes stavbu mostu, povodeň, která ho strhne, příjezd karavany a mýto = vcelku; krok světa karavan po dnech = najednou. Úlohy 5, 12, 21.

## Pořadí a vlny (střety s vínem a novinkami)

| Vlna | Úlohy          | Kdy smí začít                                                                                        | Sdílené soubory (proč čekat)                                                                                                                                                                              |
| ---- | -------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | 1, 2           | hned – jen nové soubory ve `world/` a `disasters/`                                                   | `world/index.ts` (export – novinky ho mění, sloučit opatrně)                                                                                                                                              |
| B    | 3, 3b, 4, 5    | po sloučení novinek a rudy                                                                           | `premium/value.ts` (`CARAVAN_DAY_KG`, `PREMIUM_VALUE.caravan` – mění novinky i ruda), `core/digest.ts`, migrace DB (pořadová čísla)                                                                       |
| C    | 6, 7           | po Úloze 9 vína (trh a kupci) a po 5                                                                 | `trade/merchants.ts`, `MERCHANTS.wants` (víno přidává víno kupcům), `market.ts`, `types-chronicle.ts`, `village-view-chronicle.ts`                                                                        |
| D    | 8–18           | po Úloze 16 vína (8–16 sdílí stavby, síť, web a scénu) a po novinkách (rok mostu); 17 a 18 po 1 a 12 | `BuildKind`, `costs.ts`, `build-intent.ts`, `simulate-build.ts`, `cancel-construction.ts`, `structure-use.ts`, `demolition.ts`, `network-*.ts` klíče, `build-items.ts`, `icons.py`, `village-renderer.ts` |
| E    | 19, 20, 21, 22 | po A–D                                                                                               | celé e2e sériově                                                                                                                                                                                          |

Úlohy jedné vlny jdou za sebou (jeden proud); vlny A a D smějí běžet souběžně s vínem jen tam, kde se soubory nepotkají (A ano, D ne).

## Mapa souborů

Složka `packages/game/src/domain/`, není-li uvedeno jinak.

| Úloha | Soubory                                                                                                                                                                                                                                                                                             | Co                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1     | `world/cell-weather.ts` (nový), `village/disasters/ford-closure.ts` (nový), `world/skeleton/trail-fords.ts` (nový), `world/index.ts`, `world/skeleton/index.ts`                                                                                                                                     | povodeň mapy a brody stezky          |
| 2     | `world/caravans/types.ts`, `world/caravans/graph.ts`, `world/caravans/route.ts`, `world/caravans/decide.ts` (nové), `village/trade/merchant-plan.ts` (export průjezdů)                                                                                                                              | trasa karavany – doména              |
| 3     | `village/rules/rules-merchants.ts` (`CARAVANS`, `TOLL`), `landscape/premium/value.ts`, `packages/db/src/schema/settlement.ts`, nová migrace, `packages/db/src/adapters/settlement-*.ts`, `application/set-toll.ts` (nový), `application/rights.ts`, `apps/web/app/game/actions/village.ts`          | čísla a mýto sídla                   |
| 3b    | `village/trade/premium-route.ts` (`withSkeletonRoute`) – jen po odpovědi na Otázku 3                                                                                                                                                                                                                | stezka vyšlapaná                     |
| 4     | `village/trade/trail-crossing.ts` (nový), `village/core/digest.ts` (`caravanFacts`), testy souhrnu                                                                                                                                                                                                  | fakta mapy pro karavany              |
| 5     | `packages/db/src/schema/merchant-caravan.ts` (nový), migrace, `packages/db/src/adapters/caravan-repository.ts` (nový), `application/step-caravans.ts` (nový), `application/caravans.ts` (port), `packages/server/src/game-deps.ts`, `apps/worker/src/loop.ts` (`runWorldTasks`)                     | svět karavan                         |
| 6     | `village/trade/merchants.ts`, `village/core/inbox.ts`, `village/core/migrations.ts`, `village/types/types-market.ts`, `village/types/types-state.ts`, `village/types/types-chronicle.ts`, `application/update-village.ts`, `application/__tests__/market-world.ts`                                  | ves – kupci ze schránky, mýto, jídlo |
| 7     | `apps/web/components/game/hud/selection/` (panel stezky – mýto), `apps/web/lib/village-view*.ts`, `apps/web/lib/village-view-chronicle.ts`, `apps/web/components/game/hud/MarketPanel.tsx`                                                                                                          | rozhraní mýta                        |
| 8     | `village/rules/rules-bridges.ts`, `village/types/types-bridges.ts` (nové), `types-state.ts`, `types-construction.ts`, `buildings/costs.ts`, `village/index.ts`, test kodeku                                                                                                                         | čísla a stav mostů                   |
| 9     | `village/placement/placement-bridge.ts` (nový), `placement/placement.ts`, `placement/placement-pier.ts` (překryv), `eslint.config.mjs`                                                                                                                                                              | umístění                             |
| 10    | `village/bridges/bridge.ts` (nový), `buildings/build-intent.ts`, `core/simulate-build.ts`, `core/actions.ts`, `buildings/cancel-construction.ts`, `buildings/structure-use.ts`, `buildings/demolition.ts`, `core/labor-report.ts`, `application/place-bridge.ts` (nový), `rights.ts`, server action | stavba a stržení                     |
| 11    | `village/paths/bridge-terrain.ts` (nový), `paths/terrain.ts`, `paths/network-*.ts` (`PathVillage.bridges`, klíče), `paths/cart.ts`, `paths/wagon-route.ts`, `paths/walking.ts`                                                                                                                      | síť pěšin, vozů a vozové cesty       |
| 12    | `village/disasters/flood.ts`, `paths/terrain.ts` (`fordsClosed`), `paths/network-*.ts` (klíč), `types-chronicle.ts`                                                                                                                                                                                 | povodeň ve vsi                       |
| 13    | `buildings/repair.ts`, `village/bridges/bridge.ts`                                                                                                                                                                                                                                                  | chátrání                             |
| 14    | `village/bridges/stone-bridge.ts` (nový), `masonry/*` (práce huti), `core/simulate-build.ts`                                                                                                                                                                                                        | kamenný most                         |
| 15    | `tools/blender/icons.py`, `apps/web/public/icons/build/most.png`, `most-kamenny.png`, `apps/web/public/icons/resources/myto.png` (nové), `apps/web/public/icons/LICENSES.md`                                                                                                                        | ikony                                |
| 16    | `apps/web/lib/scene/bridge-layout.ts`, `bridge-renderer.ts` (nové), `village-renderer.ts`, `apps/web/lib/build-items.ts`, `village-view-buildings.ts`, `village-view-scene*.ts`, `selection-details.ts`, `use-build-mode.ts`, `use-pending-sites.ts`                                                | web – most                           |
| 17    | `war/march-grid.ts`, `war/march-terrain.ts`, `war/campaign.ts`, `war/battle.ts` (cíl most), `war/raid-apply.ts`, `war/rules-war.ts`, `application/step-campaigns.ts`, `application/step-journeys.ts`, `apps/web/lib/scene/march-cursor.ts`                                                          | válka a výjezd                       |
| 18    | `village/trade/market-trip.ts`, `village/trade/villager-trips.ts`, `vassalage/shipment.ts`, `application/nearby.ts`, `application/market.ts`, `application/shipments.ts`, `world/route-floods.ts` (nový)                                                                                            | výpravy a zásilky za povodně         |
| 19    | `apps/web/e2e/bridges.spec.ts`, `apps/web/e2e/toll.spec.ts` (nové)                                                                                                                                                                                                                                  | e2e                                  |
| 20    | `packages/game/scripts/measure-caravans.ts` (nový)                                                                                                                                                                                                                                                  | měření a kalibrace                   |
| 21    | `application/__tests__/caravans-years.test.ts` (nový), `packages/game/slow-tests.ts`                                                                                                                                                                                                                | ověření dvou let                     |
| 22    | `docs/design/bridges.md`, `markets.md`, `premium-landscapes.md`, `roads.md`, `disasters.md`, `war.md`, `boats.md`, `docs/code/*`                                                                                                                                                                    | návrhy, celé e2e                     |

---

### Task 1: Povodeň mapy a brody stezky (Opus)

Rozhodnutí plánu 6, 9, 18. Otázka 6 nic neblokuje (karavana jen brody řeky kostry).

**Files:**

- Create: `world/cell-weather.ts`, `village/disasters/ford-closure.ts`, `world/skeleton/trail-fords.ts`
- Modify: `world/index.ts`, `world/skeleton/index.ts`, `village/index.ts`
- Test: `world/__tests__/cell-weather.test.ts`, `village/disasters/__tests__/ford-closure.test.ts`, `world/skeleton/__tests__/trail-fords.test.ts`

**Interfaces:**

- Consumes: `deriveSeed`, `yearWeather(weatherSeed, year)` (`flood` – den, stupeň), `FLOOD.standDays`, `DAYS_PER_YEAR` a rok dne (`calendar.ts`), `skeletonSlice`, `riverCrossings`, `trailPath`, `TrailConnection`.
- Produces:

```ts
// world/cell-weather.ts – jen server (seed světa)
/** Seed počasí mapy bez sídla (Rozhodnutí plánu 9); mapa se sídlem má `settlement.weather_seed`. */
export function cellWeatherSeed(worldSeed: number, cell: GridCell): number;
// village/disasters/ford-closure.ts
/** Je v den `day` na mapě se seedem počasí brod zavřený (stojí voda povodně)? */
export function fordsClosedOn(weatherSeed: number | null, day: number): boolean;
/** První den od `day`, kdy je brod zase otevřený (`day`, když zavřený není). */
export function fordsOpenFrom(weatherSeed: number | null, day: number): number;
// world/skeleton/trail-fords.ts
/** Indexy políček `trailPath(connection)`, kde stezka přechází řeku kostry (riverCrossings ≥ 1). */
export function trailFords(worldSeed: number, connection: TrailConnection): readonly number[];
```

- [ ] **Step 1: Testy:** `cellWeatherSeed` – stejné políčko stejný seed, sousedé různý, jiný seed světa jiný; `fordsClosedOn` – přesně `FLOOD.standDays` dní od dne povodně roku (`yearWeather(...).flood.day`), rok bez povodně nikdy, `null` nikdy, přes Nový rok správně; `fordsOpenFrom` – mimo povodeň vrátí `day`; `trailFords` – na spojení přes políčko `seatSlot === 'ford'` vrátí jeho index, spojení bez řeky `[]`, výsledek nezávisí na pořadí dotazů (mezipaměť).
- [ ] **Step 2: Spustit** `npx vitest run packages/game/src/domain/world packages/game/src/domain/village/disasters --testTimeout=30000` – FAIL.
- [ ] **Step 3: Implementovat;** mezipaměť `trailFords` po seedech jako `trailDetour` (strop 200 000).
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`.
- [ ] **Step 5: Mapa kódu** (`world.md` – Kostra: Brody stezky, Počasí prázdné mapy; `village-disasters.md` – Povodeň: zavřené brody), kontroly, commit `feat(game): povodeň mapy zavře brody`.

### Task 2: Trasa karavany – doména (Opus)

Rozhodnutí plánu 1–6. Čas mapy bere jako vstup (Úloha 4 ho spočítá) – Otázka 2 tu nic neblokuje.

**Files:**

- Create: `world/caravans/types.ts`, `world/caravans/graph.ts`, `world/caravans/route.ts`, `world/caravans/decide.ts`, `world/caravans/index.ts`
- Modify: `village/trade/merchant-plan.ts` (export `merchantPasses` – odjezdy a směr, beze změny výsledku `merchantVisits`), `world/index.ts`
- Test: `world/caravans/__tests__/route.test.ts`, `world/caravans/__tests__/decide.test.ts`

**Interfaces:**

- Consumes: `trailEdgeExists`, `trailPath`, `trailNode` (síť jako `edgeOf` v `trail-detour.ts`), `TRAIL_DETOUR_WINDOW_BLOCKS`, `trailFords` (Úloha 1), `merchantVisits` a losy průjezdů (`merchant-plan.ts`).
- Produces:

```ts
// world/caravans/types.ts
/** Co svět ví o mapě se sídlem (z `settlement` a souhrnu vsí – Úloha 4); prázdná mapa chybí. */
export interface CaravanMapFacts {
  tollCoins: number; // 0 bez vybírající vsi (Rozhodnutí plánu 7)
  collectorVillageId: string | null;
  milliDays: number; // čas přejezdu (1000 = den, Rozhodnutí plánu 2)
  riverBridge: boolean; // stojící most přes řeku kostry
}
export interface CaravanWorldView {
  worldSeed: number;
  facts(cell: GridCell): CaravanMapFacts | null;
  knownToll(cell: GridCell): number; // paměť kupců (Otázka 4), neznámé 0
  dayCoins: number; // Rozhodnutí plánu 3
}
export interface CaravanLeg {
  block: GridCell;
  dir: 'E' | 'N';
  forward: boolean;
}
export interface CaravanPlan {
  legs: readonly CaravanLeg[];
  milliDays: number;
  tollCoins: number;
  cost: number;
}
// world/caravans/route.ts
/** Nejlevnější cesta z bodu na spojení (blok, směr, index políčka, směr jízdy) do uzlu `to`. */
export function planCaravanRoute(
  view: CaravanWorldView,
  at: CaravanPoint,
  to: GridCell,
  avoid?: { cell: GridCell; turnBack: boolean },
): CaravanPlan | null;
export function merchantPasses(
  stop: MerchantStop,
  year: number,
): { startDay: number; forward: boolean }[];
// world/caravans/decide.ts
export function decideAtToll(
  view: CaravanWorldView,
  at: CaravanPoint,
  to: GridCell,
  toll: number,
): 'pay' | 'turn';
export function decideAtFord(
  view: CaravanWorldView,
  at: CaravanPoint,
  to: GridCell,
  openFrom: number,
  day: number,
): { wait: true } | { wait: false; plan: CaravanPlan };
```

- [ ] **Step 1: Testy** (umělý pohled bez sídel a se sídly): bez faktů je přímé spojení nejlevnější a jeho `milliDays` = 1000 × počet map (`trailPath` − 1) – stejné dny jako `merchantVisits` pro všechny zastávky spojení (seedy 1–3, 200 spojení); mýto rovné ceně objížďky z uzlu → `pay`, o minci víc → `turn`; uprostřed spojení je cena otočení i s cestou zpět (zaplatí víc než z uzlu); po otočení vede plán přes jiná spojení v okně; mýto jiného hráče na objížďce se započte; zatopený brod – krátká voda `wait`, dlouhá objížďka `wait`, krátká objížďka a dlouhá voda objede, shoda `wait`; mapa s `riverBridge` zavřená není; `milliDays` 590 (vozová cesta) zkrátí cestu a volba trasy ho použije.
- [ ] **Step 2: Spustit** `npx vitest run packages/game/src/domain/world/caravans --testTimeout=30000` – FAIL.
- [ ] **Step 3: Implementovat** – Dijkstra jako `shortestDetour` (lineární výběr minima, remízy podle klíče uzlu), cena hrany = Σ políček (`milliDays` ÷ 1000 × `dayCoins` + `knownToll`), bod na spojení jako dočasný uzel se dvěma hranami (dopředu a zpět). `merchantPasses` vytáhne dnešní losy z `merchant-plan.ts` beze změny (zlatý otisk `merchant-plan.test.ts` drží).
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`.
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – nový bod „Karavany kupců – trasa“), kontroly, commit `feat(game): trasa karavany kupců po stezkách kostry`.

### Task 3: Čísla karavan a mýto sídla (Sonnet)

Rozhodnutí plánu 3, 7; Martin 2.–3.

**Files:**

- Modify: `village/rules/rules-merchants.ts`, `landscape/premium/value.ts` (`CARAVAN_DAY_KG` z `CARAVANS`, `PREMIUM_VALUE.caravan` pryč), `packages/db/src/schema/settlement.ts` (`toll_coins integer not null default 0`), nová migrace (`npm run db:generate`), adaptér sídla (čtení a zápis mýta – vyhledej `grep -rn "weather_seed" packages/db/src/adapters`), `application/set-toll.ts` (nový), `application/rights.ts` (`setToll` – jen majitel sídla), `application/index.ts`, `apps/web/app/game/actions/village.ts` (`setToll { villageId, coins }`)
- Test: `rules/__tests__/rules-merchants.test.ts`, `application/__tests__/set-toll.test.ts`, adaptér `*.db.test.ts`

**Interfaces – Produces:**

```ts
// rules-merchants.ts
export const CARAVANS = {
  people: 8,
  animals: 8, // markets.md – Karavana jí; dřív PREMIUM_VALUE.caravan (premium-landscapes.md – Kalibrace)
  windowBlocks: 8, // Rozhodnutí plánu 10 (= TRAIL_DETOUR_WINDOW_BLOCKS)
} as const;
export const TOLL = { defaultCoins: 0 } as const; // Rozhodnutí plánu 3 – bez horní meze
// premium/value.ts – CARAVAN_DAY_KG ze CARAVANS (hodnota beze změny – test)
// application/set-toll.ts – villageId → sídlo vsi; jen celé číslo ≥ 0
export async function setToll(
  deps: SetTollDeps,
  input: { playerId: string; villageId: string; coins: number },
): Promise<void>;
```

- [ ] **Step 1: Testy:** `CARAVAN_DAY_KG` bit po bitu jako dřív (≈ 7,9) a `mapValue` zlatých map beze změny; `setToll` – cizí ves `FORBIDDEN`, záporné nebo necelé mýto odmítnuto, ves správce smí (mýto drží sídlo); adaptér – zápis a čtení `toll_coins`, výchozí 0.
- [ ] **Step 2: Spustit** – FAIL; **Step 3: Implementovat**; **Step 4: Spustit** – PASS (`test:db`).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – Mýto), kontroly, commit `feat(game): mýto sídla a čísla karavan`.

### Task 3b: Stezka kostry vyšlapaná (Sonnet) – jen po odpovědi „ano“ na Otázku 3

**Files:** Modify `village/trade/premium-route.ts` (`withSkeletonRoute` – nová ves dostane vyšlapanou cestu bez hatě a lávky; stávající vsi beze změny).

- [ ] **Step 1:** Test – nová ves na brodu má úseky stezky `trodden`, ves založená dřív se po načtení nemění; zlaté otisky vsí na stezce přepsat s doloženou příčinou (Martin – Otázka 3).
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`village-trade.md` – Stezka kostry), commit `fix(game): stezka kostry je vyšlapaná cesta`.

### Task 4: Fakta mapy pro karavany v souhrnu vsi (Sonnet)

Rozhodnutí plánu 2; Martin 7. a 8. Otázka 2 (vozy, nebo soumaři) – bez odpovědi vozy.

**Files:**

- Create: `village/trade/trail-crossing.ts`
- Modify: `village/core/digest.ts` (`VillageDigest.caravanFacts?` – nepovinné, bez změny `VILLAGE_DIGEST_VERSION`), `village/index.ts`
- Test: `village/trade/__tests__/trail-crossing.test.ts`, `village/core/__tests__/digest.test.ts`

**Interfaces:**

- Consumes: úseky stezek kostry vsi (`Trail.pieces`, `withSkeletonRoute` – směry ke krajům), `Road.grade`, `Road.ground` (mokřina, brody), `cartRoadSpeed` (`paths/cart.ts`), `roadWalkSpeed` (`paths/walk-speed.ts`), `TEAM_TRAVEL.speedMps`, `CART_ROUTES.fordCost`, `ROAD_WALK.fordExtraM`.
- Produces:

```ts
/** Čas přejezdu stezky kostry přes mapu v tisícinách dne (1000 = vyšlapaná, Rozhodnutí plánu 2);
 * ves bez stezky kostry null. Mokřina a brody na ose jako ve vsi, lávka a hať podle stupně. */
export function trailCrossingMilliDays(state: Pick<VillageState, 'trails' | 'roads'>, mode: 'cart' | 'walk'): number | null;
// digest.ts
caravanFacts?: { milliDays: number; riverBridge: boolean }; // riverBridge vždy false do Úlohy 10
```

- [ ] **Step 1: Testy:** ves s vyšlapanou stezkou kostry 1000; celá vozová cesta – vozy 1000 × 1,3 ÷ 2,2 = 591, pěší 1000 × 1,5 ÷ 1,7 = 882; půlka vozová – mezi; mokřina na ose – vozová rychlejší než upravená (hať); upravená stezka ze založení (dnešní vsi) – vozy 722; ves bez stezky null a souhrn bez pole (souhrn zlatých vsí beze změny).
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`test:db` – souhrn ukládá adaptér).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – Karavany kupců – čas přejezdu; `worker.md` – Souhrn vsi), kontroly, commit `feat(game): čas přejezdu stezky v souhrnu vsi`.

### Task 5: Svět karavan – stav, krok a schránka (Opus)

Rozhodnutí plánu 1, 4–7, 9–11. Otázka 4 (paměť mýta) – bez odpovědi sdílená paměť.

**Files:**

- Create: `packages/db/src/schema/merchant-caravan.ts` (`merchant_caravan` – `key` text PK, `body` jsonb; `caravan_world` – jeden řádek `day`, `started_day`; `caravan_toll` – políčko, `coins`, `seen_day`), migrace, `packages/db/src/adapters/caravan-repository.ts`, `application/caravans.ts` (port `CaravanRepository`), `application/step-caravans.ts`
- Modify: `application/index.ts`, `packages/server/src/game-deps.ts` (`createGameDeps`), `apps/worker/src/loop.ts` (`runWorldTasks` – krok karavan mezi koly), `village/core/inbox.ts` (typy událostí `merchants-arrive`, `toll-paid`, `caravan-turned` – jen tělo, použití Úloha 6)
- Test: `application/__tests__/step-caravans.test.ts` (in-memory port), `packages/db/src/adapters/__tests__/caravan-repository.db.test.ts`

**Interfaces:**

```ts
export interface MerchantCaravan {
  key: string; // `merchants:<zastávka>:<rok>:<průjezd>` – týž klíč jako dnešní návštěvník trhu
  to: GridCell; // cílový uzel spojení
  plan: CaravanPlan;
  at: CaravanPoint;
  milliDay: number; // poloha a čas v tisícinách dne
  waitUntil?: number; // den otevření brodu (Rozhodnutí plánu 6)
}
export interface CaravanRepository {
  world(): Promise<{ day: number; startedDay: number } | null>;
  active(): Promise<MerchantCaravan[]>;
  knownTolls(): Promise<Map<string, number>>;
  saveDay(
    day: number,
    caravans: MerchantCaravan[],
    gone: string[],
    tolls: Map<string, number>,
  ): Promise<void>; // jedna transakce
}
/** Krok světa karavan do dneška: odjezdy z jízdního řádu, pohyb po dnech, mýto a brody, zápisy do schránek. */
export async function stepCaravans(
  deps: StepCaravansDeps,
  today: number,
): Promise<StepCaravansResult>;
```

- Fakta map: sídla v okně (`settlement` – `toll_coins`, `weather_seed`, majitel), souhrny vsí map (`digestsOf` – `caravanFacts`, nejstarší živá ves = vybírající). Mapa bez sídla: `cellWeatherSeed`.
- Zápis do schránky jen vsi na mapě, kam karavana ten den vjede: `merchants-arrive` (klíč, dny do další vsi na plánu – pro jídlo), vybírající vsi `toll-paid { coins, key }` / `caravan-turned { coins, key }`; `ref` `caravan:<klíč>:<x>,<y>:<druh>` – opakovaný krok nic nezdvojí.

- [ ] **Step 1: Testy:** svět bez mýta, povodní a faktů – zápisy `merchants-arrive` mají týž den a klíč jako `merchantVisits` všech vsí okna (seedy 1–3, rok); mýto pod objížďkou – `toll-paid` jednou, karavana jede dál; nad – `caravan-turned`, paměť mýta, příští karavana téhož spojení jede objížďkou bez zápisu na mapě s mýtem; povodeň na brodu – čekání posune příjezdy dál po trase o dny vody; krok po dnech = jeden krok přes 30 dní (tytéž zápisy a stav); opakovaný krok nic nezdvojí; nové sídlo přidá spojení až od dalšího odjezdu. DB: transakce `saveDay`, souběh dvou kroků (zámek řádku `caravan_world`).
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`test:db`).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – Karavany kupců – svět; `worker.md` – Soubory, krok karavan), kontroly, commit `feat(game): svět karavan kupců`.

### Task 6: Ves – kupci ze schránky, mýto a jídlo (Opus)

Rozhodnutí plánu 5, 8, 11. Až po Úloze 9 vína.

**Files:** Modify `village/trade/merchants.ts` (`merchantsArrive` – od `merchantsFromInbox` jen ze schránky), `village/core/inbox.ts` (použití `merchants-arrive`, `toll-paid`, `caravan-turned`), `village/core/migrations.ts` (převod načtení `merchant-caravans`), `village/types/types-state.ts` (`merchantsFromInbox?`, `toll?: { year: number; coins: number; paid: number; turned: number }`), `village/types/types-market.ts` (`MarketVisitor.foodDays?`), `village/trade/market.ts` (poptávka kupce po obilí a seně), `village/types/types-chronicle.ts` (`toll-paid` první v roce, `caravan-turned` první v roce), `application/update-village.ts` (port `caravanStartDay`), `application/__tests__/market-world.ts` (in-memory svět karavan pro testy kupců).

- [ ] **Step 1: Testy:** ves bez `merchantsFromInbox` = dnes (zlatý otisk, `market-merchants-years`); ves s převodem a se schránkou z in-memory světa bez mýta = týž stav jako dnes (bit po bitu, tři roky); `toll-paid` přidá `coins` a `toll.paid`; kupec chce obilí `CARAVANS.people × FOOD_NEED_KG_PER_YEAR.adult ÷ 365 × foodDays` a seno `animals × HAY.dailyKg.ox × foodDays` (kup měšcem bez dna, mince vzniknou); převod je idempotentní a ves pozadu dostane kupce přes den převodu právě jednou; dopočet po kouscích přes příjezd = vcelku.
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`test:slow`, `test:db`).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – Cizí kupci ve vsi, Mýto), kontroly, commit `feat(game): kupci ze světa karavan, mýto a jídlo karavany`.

### Task 7: Rozhraní mýta (Sonnet)

**Files:** panel úseku zemské stezky kostry (výběr `{ kind: 'road', id }` – `apps/web/lib/selection-details.ts`, `apps/web/components/game/hud/selection/`): ikona mýta (`myto.png` z Úlohy 15, do té doby ikona mincí) s číslem, šipky ±1 (Shift ±10), `Tooltip` „Mýto za karavanu“; pod ní ikony s čísly za letošní rok – zaplatily, otočily se, vybráno mincí. Kronika `toll-paid` / `caravan-turned` (`village-view-chronicle.ts`). Mapa bez vybírající vsi – ikona zašedlá s důvodem („Mýto vybírá jen ves na mapě.“). `MarketPanel.tsx` – kupci ukážou, že kupují jídlo.

- [ ] **Step 1:** Testy pohledu (`village-view*.test.ts`) – čísla roku, zašednutí; akce `setToll` nese `villageId`.
- [ ] **Step 2:** Kontroly, mapa kódu (`web-ui.md` – Mince, kupci a zbroj v rozhraní), commit `feat(web): mýto v panelu stezky`.

### Task 8: Čísla a stav mostů (Sonnet)

Rozhodnutí plánu 12, 13, 15, 17.

**Files:** Create `village/rules/rules-bridges.ts`, `village/types/types-bridges.ts`; Modify `rules/index.ts`, `types-state.ts` (`bridges?`), `types-construction.ts` (`ConstructionKind` += `'bridge'`, `Construction.bridge?: { kind: BridgeKind; ends: [Point, Point] }`), `buildings/costs.ts` (`BuildKind` += `'bridge'`), `village/index.ts`; test kodeku `packages/db/src/adapters/__tests__/village-state-codec.test.ts`.

```ts
// rules-bridges.ts – každé číslo s odkazem na bridges.md
export const WOODEN_BRIDGE = {
  logsPerM: 1,
  manDaysPerM: 8, // Martin 4. 12. 2026 „Zkusme to tak“
  widthM: 4, // Rozhodnutí plánu 12
  teardownManDaysPerM: 1, // Rozhodnutí plánu 16
  fromDiscovery: 'woodenBridge', // novinka – Martin 4. 12. 2026 „od roku 800“
} as const;
export const STONE_BRIDGE = {
  masonryM3PerM: 10,
  centeringLogsPerM: 1,
  fromDiscovery: 'stoneBridge',
} as const;
export const BRIDGE_FLOOD = { wood: 1 / 6, stone: 1 / 100 } as const; // Martin 4. 12. 2026 „Ano“
// types-bridges.ts
export type BridgeKind = 'wood' | 'stone';
export interface Bridge {
  id: number;
  kind: BridgeKind;
  ends: [Point, Point];
  builtDay: number;
  condition?: number;
  goneDay?: number;
  gone?: 'flood' | 'burned' | 'torn';
}
```

- [ ] **Step 1–4:** testy čísel (most přes 30 m: 30 klád, 240 čd; kamenný 8–12× práce dřevěného přes `CHURCH`, `LIME`, `MORTAR`), kodek s `bridges` – FAIL → implementovat (TypeScript vynutí `Record<BuildKind, …>` – web jen typem) → PASS.
- [ ] **Step 5:** Mapa kódu (nový `docs/code/village-bridges.md` + řádek v `CLAUDE.md`), kontroly (s `test:slow`), commit `feat(game): mosty – čísla a stav`.

### Task 9: Umístění mostu (Opus)

Rozhodnutí plánu 12, 14 (molo).

**Files:** Create `village/placement/placement-bridge.ts`; Modify `placement/placement.ts` (export), `placement/placement-pier.ts` (molo nepřes most), `eslint.config.mjs` (`DETERMINISTIC_LAYER_FILES`). Test `placement/__tests__/placement-bridge.test.ts`.

```ts
export const BRIDGE_ONLY_OVER_WATER = 'Most jen přes vodní tok.';
export const BRIDGE_TWO_STREAMS = 'Most jen přes jeden tok.';
export const BRIDGE_STEEP_BANK = 'Na tento břeh se nedá dojít.';
export interface BridgeSpan {
  ends: [Point, Point];
  lengthM: number;
  over: 'stream' | 'river';
}
/** Most z bodu na vodě: osa kolmo k toku (± `turnDeg` ≤ 15°), konce na prvním suchém bodu břehů. */
export function bridgeSpanAt(
  l: Landscape,
  x: number,
  z: number,
  turnDeg: number,
): BridgeSpan | null;
export function checkBridgePlacement(
  l: Landscape,
  village: PlacementVillage,
  span: BridgeSpan | null,
): SacredPlacementCheck;
```

- [ ] **Step 1: Testy** na skutečných krajinách (`generateAcceptedLandscape` – průměrná s potokem, `ford-hill` / niva, `confluence`, řeka prémie verze 1): potok – most pár metrů; řeka kostry 25–45 m; suchá země, soutok (dva toky pod osou), sráz u konce, přes molo a stavbu odmítnuty s důvodem; stejný vstup stejný výsledek; det-math (lint).
- [ ] **Step 2–4:** FAIL → implementovat → PASS.
- [ ] **Step 5:** Mapa kódu (`village-bridges.md` – Umístění), kontroly, commit `feat(game): umístění mostu přes vodní tok`.

### Task 10: Stavba dřevěného mostu a stržení (Sonnet)

**Files:** Create `village/bridges/bridge.ts` (`villageBridges`, `standingBridges`, `bridgeCost`, `finishBridge`); Modify `buildings/build-intent.ts` (`BridgeIntent` – důvod „Zatím neznámé.“ podle roku novinky vsi), `core/actions.ts`, `core/simulate-build.ts` (práce a klády po metru), `buildings/cancel-construction.ts`, `buildings/structure-use.ts`, `buildings/demolition.ts` (Strhnout – `teardownManDaysPerM`, klády zpět ne, `gone: 'torn'`), `core/labor-report.ts` (`LaborActivity 'bridge-build'`), `core/digest.ts` (`caravanFacts.riverBridge`), `application/place-bridge.ts`, `application/rights.ts`, `application/index.ts`, server action `placeBridge` (`apps/web/app/game/actions/village.ts`, `lib/village.ts`).

- [ ] **Step 1:** Testy – ves bez novinky má tlačítko zašedlé, se znalostí `woodenBridge` staví; dokončený most v `bridges`; zrušení stavby vrátí, co vracejí ostatní; stržení; souhrn `riverBridge` jen u mostu přes řeku kostry; use-case `placeBridge` (cizí ves `FORBIDDEN`).
- [ ] **Step 2:** Kontroly (s `test:slow`, `test:db`), mapa kódu (`village-bridges.md` – Stavba), commit `feat(game): stavba a stržení dřevěného mostu`.

### Task 11: Most v síti pěšin, vozů a vozové cesty (Opus)

Rozhodnutí plánu 14. Ves bez mostu bit po bitu jako dnes.

**Files:** Create `village/paths/bridge-terrain.ts` (`withBridges(terrain, bridges)` – pás mostu průchozí jako vozová cesta, vzor `withTerrainEdits`); Modify `paths/terrain.ts`, `paths/network-types.ts` (`PathVillage.bridges?`), `paths/network-*.ts` (klíče `pathNetworkKey`, `cartGridKey`, `routeMapKey`, `walkDistanceKey` jen ve vsi s mostem), `paths/cart.ts` (`cartObstacleMask` – most), `paths/wagon-route.ts` (vozová cesta smí přes most), `paths/walking.ts`, `eslint.config.mjs`.

- [ ] **Step 1: Testy:** cíl za řekou bez brodu je bez mostu mimo souvislou oblast, s mostem dosažitelný (chůze, vůz, vozová cesta); rozestavěný a stržený most nepřevede; most vedle brodu trasy nezmění, když nic neušetří (shoda → brod); zlaté otisky vsí bez mostu (spočítané starým kódem z `git archive HEAD` jako ve víně – Úloha 6).
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`village-roads.md` – Most v síti, `village-bridges.md`), commit `feat(game): most v síti pěšin a vozů`.

### Task 12: Povodeň ve vsi – zavřené brody a stržený most (Opus)

Rozhodnutí plánu 15, 18. Otázka 7 (lávka a hať) – bez odpovědi zatopené jako brod.

**Files:** Modify `village/disasters/flood.ts` (`floodDay` – los mostů `BRIDGE_FLOOD`, `gone: 'flood'`, kronika `bridge-lost`), `paths/terrain.ts` (`fordsClosed` – brod, lávka a hať neprůchodné), `paths/network-*.ts` (klíč s `fordsClosed`), `paths/cart.ts`, `types-chronicle.ts`, `apps/web/lib/village-view-chronicle.ts`.

- [ ] **Step 1: Testy:** v dny `fordsClosedOn` vsi s `weatherSeed` není cíl za brodem dosažitelný, den po opadnutí zase ano; most přes tok drží; dřevěný most padne při povodni s četností ≈ 1/6 (10⁴ losů ± 1 %), kamenný ≈ 1/100; ves v ochraně 5 let most neztratí, brod ale zavřený; ves bez `weatherSeed` beze změny (zlaté otisky); po kouscích přes povodeň = vcelku.
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`village-disasters.md` – Povodeň, `village-bridges.md`), commit `feat(game): povodeň zavře brody a strhává mosty`.

### Task 13: Chátrání a oprava mostu (Sonnet)

**Files:** Modify `buildings/repair.ts`, `village/bridges/bridge.ts`; Test `bridges/__tests__/bridge-repair.test.ts`. Dřevěný jako ostatní dřevěné stavby (`WOODEN_BRIDGE.lifeYears` = životnost lávky a hatě), kamenný jako kostel; most se stavem 0 je zřícený (`gone`) a nepřevede.

- [ ] **Step 1:** Test – opravy za klády a práci, zřícení po létech bez oprav; kontroly (s `test:slow`), mapa kódu, commit `feat(game): chátrání a oprava mostu`.

### Task 14: Kamenný most (Opus)

Rozhodnutí plánu 13; stone-masonry.md.

**Files:** Create `village/bridges/stone-bridge.ts` (objem zdiva, práce huti po druzích jako kostel – `CHURCH_WORK_CRAFT`, vápno, malta, skruž); Modify `core/simulate-build.ts`, práce stavební huti (`masonry/` – vyhledej `grep -rn "CHURCH_WORK_CRAFT" packages/game/src`), `build-intent.ts` (bez huti zašedlé s důvodem jako kostel; „Zatím neznámé.“ bez `stoneBridge`).

- [ ] **Step 1:** Testy – kamenný most přes potok a řeku: objem, vápno, kámen, práce 8–12× dřevěného; bez huti odmítnut; stavba po kouscích = vcelku; povodeň 1/100 (Úloha 12).
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`village-masonry.md`, `village-bridges.md`), commit `feat(game): kamenný most`.

### Task 15: Ikony mostů a mýta (Sonnet)

**Files:** `tools/blender/icons.py` (`icon_most`, `icon_most_kamenny`, `icon_myto` – mince u kupeckého vozu), `apps/web/public/icons/build/most.png`, `most-kamenny.png`, `apps/web/public/icons/resources/myto.png`, `apps/web/public/icons/LICENSES.md` (vlastní render, CC0; textury z 0 A.D. – uvést Wildfire Games).

- [ ] **Step 1:** Render, kontrola velikosti jako ostatní ikony; commit `feat(web): ikony mostů a mýta`.

### Task 16: Web – most v nabídce, náhled, panel a scéna (Sonnet)

**Files:** Create `apps/web/lib/scene/bridge-layout.ts` (mostovka, piloty / klenby a pilíře podle délky, zábradlí), `apps/web/lib/scene/bridge-renderer.ts` (vzor `pier-renderer.ts`; rozestavěný, hotový, stržený – zbytky pilot, spálený – ohořelé piloty); Modify `village-renderer.ts`, `apps/web/lib/build-items.ts` (dřevěný a kamenný most se zkratkou), `village-view-buildings.ts`, `village-view-scene*.ts`, `selection-details.ts` (panel mostu – stav, Strhnout), `use-build-mode.ts` (klik na vodu, náhled `bridgeSpanAt` s důvodem u kurzoru, natočení klávesou), `use-pending-sites.ts`. Člun proplouvá pod mostem (výška mostovky nad hladinou ≥ 1,5 m – návrh Clauda, jen scéna).

- [ ] **Step 1:** Testy layoutu (délka a počet pilot z rozpětí, kamenný počet oblouků) a pohledu; vizuální kontrola jedním snímkem na konci (menší).
- [ ] **Step 2:** Kontroly (e2e odloženo do 19), mapa kódu (`scene-village.md` – Most, `web-ui.md` – Katalog staveb), commit `feat(web): most v nabídce staveb a ve scéně`.

### Task 17: Válka a výjezd – most a zatopené brody v mřížce pochodu (Opus)

Rozhodnutí plánu 16, 18. Otázky 9 (tempo podle stupně cesty) a 10 (strhnout v boji) – bez odpovědi beze změny tempa a jen ves.

**Files:** Modify `war/march-grid.ts` (`MARCH_BRIDGE`, `marchGrid(…, { day, closedGates, fordsClosed })`, `MARCH_GRID_VERSION` 3), `war/march-terrain.ts`, `war/campaign.ts` (rozkaz „Zapálit most“ – `BattleBreach` s cílem most, hlídá `WAR.bridge.guardM`), `war/battle.ts`, `war/raid-apply.ts` (`bridgesBurned` → `gone: 'burned'`), `war/rules-war.ts` (`WAR.bridge = { guardM: 30, burnHours: 8 }` – návrh Clauda jako palisáda ohněm), `application/step-campaigns.ts` a `step-journeys.ts` (povodeň mapy – `weather_seed` sídla nebo `cellWeatherSeed`), `apps/web/lib/scene/march-cursor.ts` (kurzor zákazu na zatopeném brodu).

- [ ] **Step 1: Testy:** vojsko přejde řeku bez brodu po mostě, zatopeným brodem ne (objede jiným brodem na mapě, nebo stojí – „Má zůstat stát“); útočník most bez obránců zapálí, s obráncem do 30 m ne; kamenný zapálit nejde; mapa bez mostu a bez povodně – otisky `march.test.ts` beze změny; po kouscích tažení přes zapálení = vcelku.
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`war.md` – Mřížka pochodu, Průlomy; `journey.md`; `village-bridges.md` – Válka), commit `feat(game): most a zatopené brody ve válce a na výjezdu`.

### Task 18: Výpravy a zásilky mezi mapami za povodně (Opus)

Martin 5. Otázka 8 – bez odpovědi čekají.

**Files:** Create `world/route-floods.ts` (`floodWaitDays(view, cells, departDay)` – políčka cesty, kde trasa přechází řeku kostry, zavřená v den průchodu bez mostu přes řeku → dny čekání do `fordsOpenFrom`); Modify `village/trade/market-trip.ts`, `village/trade/villager-trips.ts`, `vassalage/shipment.ts` (vstup `waitDays` tam a zpět – počítá use-case), `application/nearby.ts`, `application/market.ts`, `application/shipments.ts`.

- [ ] **Step 1:** Testy – výprava přes mapu s povodní na řece čeká a vrátí se později; s mostem ne; bez řeky beze změny (testy trhu a zásilek bit po bitu); vstup bez `waitDays` = dnes.
- [ ] **Step 2:** Kontroly (s `test:db`), mapa kódu (`village-trade.md` – Výprava na trh, `vassalage.md` – zásilky), commit `feat(game): výpravy a zásilky čekají u zatopeného brodu`.

### Task 19: E2e – most a mýto (Sonnet)

**Files:** Create `apps/web/e2e/bridges.spec.ts` (ves na brodu přes dev mód, skok v čase za rok novinky, most přes potok zkratkou, skok v čase – hotový, panel mostu; bez novinky zašedlé „Zatím neznámé.“), `apps/web/e2e/toll.spec.ts` (ves na stezce, panel stezky, mýto +/−, čísla roku).

- [ ] **Step 1:** `pgrep -f "[p]laywright test"` nic; `npm run test:e2e -- bridges.spec.ts toll.spec.ts` – PASS.
- [ ] **Step 2:** Mapa kódu (`web-ui.md` – e2e), commit `test(e2e): most a mýto`.

### Task 20: Měření a kalibrace mýta (Opus)

premium-landscapes.md – Kalibrace (Obchod, Nejistá čísla 5 a 6).

**Files:** Create `packages/game/scripts/measure-caravans.ts` (in-memory svět karavan, okno 20 × 20 bloků, seedy 1–3 a 20270101, rok s povodněmi prázdných map).

- Změřit: průjezdy na spojení za rok (průměr, 10.–90. percentil) proti `MERCHANTS.passesPerYear` 4; zpoždění povodněmi (podíl karavan, dny); **nejvyšší mýto, které karavany zaplatí** na místech průsmyku (`isPassSite`), brodu nivy a meandru, v mincích a v kg obilí (× 90) za rok – proti `mapValue.trade` téhož políčka; vliv vozové cesty (celá mapa vozová) na nejvyšší mýto sousedů.
- [ ] **Step 1:** Skript a běh (`npx tsx …`), výsledek tabulkou do `docs/design/premium-landscapes.md` – Kalibrace, nový odstavec „Změřeno – mýto karavan“ (návrh Clauda); generátor se nemění – rozdíl nad 10 % jen jako otázka pro Martina.
- [ ] **Step 2:** Commit `docs(premium): změřené mýto karavan proti hodnotě map`.

### Task 21: Ověření – dvě vsi na stezce dva roky (Opus)

**Files:** Create `application/__tests__/caravans-years.test.ts` (pomalý – `packages/game/slow-tests.ts`).

- Ves T na brodu s mýtem 3 mince a mostem (po roce), ves S na témž spojení bez mýta, in-memory svět karavan a schránky, pošta po každém dni, vynucená povodeň v prvním roce. Tvrdí: mince světa se mění jen kupci a mýtem T; karavany nad mýtem se otáčejí, pod ním platí; v povodeň stojí brod, s mostem ne; žádné `NaN`, záporná zásoba ani smrt hladem; dopočet obou vsí po 90 dnech = vcelku; krok karavan po dnech = najednou.
- [ ] **Step 1:** Test – PASS (`nice -n 19 npm run test:slow`); výsledek (příjem mýta, otočení, zpoždění) do `docs/design/markets.md` – Co se ověří; commit `test(game): dva roky karavan, mýta a mostu`.

### Task 22: Návrhy, celé e2e a dokumenty (Sonnet)

**Files:** `docs/design/bridges.md` (stav „ve hře“, Rozhodnutí plánu 12–18 jako návrh Clauda), `docs/design/markets.md` (Mýto a cesty karavan – Rozhodnutí plánu 1–11, karavany jedou své spojení; Pravidla bod 6 – kupec je karavana), `docs/design/premium-landscapes.md` (Obchod – karavana podle rychlostí ve vsi), `docs/design/roads.md` (vozová cesta zrychlí karavany – Martin 4. 12.), `docs/design/disasters.md` (zavřené brody, most), `docs/design/war.md` (most), `docs/design/boats.md` (člun pod mostem), kontrola `docs/code/*`.

- [ ] **Step 1:** Dokumenty; `grep -rnP 'koordinátor|\x{2014}' docs/design/bridges.md docs/design/markets.md` nic.
- [ ] **Step 2:** Celé e2e (`npm run test:e2e`, sériově) a všechny kontroly; commit `docs: mosty, mýto a karavany ve hře`.

## Oznámit Martinovi (návrhy Clauda, které mění pravidla)

1. Karavana zaplatí mýto i uprostřed spojení – když už k mapě dojela, je cesta zpět dražší, takže zaplatí víc než karavana, která o mýtu ví předem z uzlu (Rozhodnutí plánu 5). Další karavany už se rozhodují v uzlu.
2. Mince z mýta vznikají (kupci mají měšec bez dna) – vysoké mýto zvedne cenovou hladinu trhu vsi jako dnes mince od kupců.
3. Kupci na trhu kupují i obilí a seno na cestu do další vsi (Rozhodnutí plánu 8) – ves u stezky prodá víc obilí.
4. Brod zavřený i ve vsi v ochraně prvních 5 let (voda je, škody ne), most ale v ochraně povodeň nestrhne.
5. Most jen jedním klikem kolmo k toku (± 15°), délka podle šířky vody; obránce ho strhne prací vsi předem, ne v boji.
6. Mapa bez sídla má povodně z odvozeného seedu – brody tam stojí stejně jako na mapě hráče.

## Otázky pro Martina (seřazené)

Každá jednou zprávou, po jedné. U každé: kterou úlohu blokuje a co platí bez odpovědi.

1. **Odkud kam karavana jede?** Příklad: tvoje mapa s průsmykem leží na úseku stezky mezi dvěma křižovatkami, 25 map dlouhém. Dnes po něm projedou 4 karavany ročně z jedné křižovatky na druhou. Návrh: karavana dál jezdí jen ten svůj úsek a jinudy jede, jen když objíždí mýto nebo povodeň – hodnota map v generátoru (mýto nejvýš cena objížďky × 4 karavany) pak sedí přesně. Druhá možnost – dálkové karavany přes mnoho úseků: průsmykem by chodilo víc karavan, ale svět nemá kraj, odkud by vyjížděly, a kalibraci by bylo třeba přeměřit. **Doporučení: jen svůj úsek.** Blokuje Úlohy 2 a 5 (bez odpovědi doporučení).
2. **Jede karavana se soumary, nebo s vozy?** Příklad: hráč vylepší stezku přes mapu na vozovou cestu. Vůz po ní jede 2,2 místo 1,3 po vyšlapané – karavana s vozy přejede mapu za 0,6 dne místo 1. Pěší se soumarem jde po vozové i upravené cestě 1,7 místo 1,5 – zrychlí jen na 0,9 dne a vozová cesta mu proti upravené nepřidá nic. Jídlo stejné (8 lidí, 8 tažných zvířat jako dnes soumarů). **Doporučení: s vozy** – jinak by vozová cesta karavanu nezrychlila, jak chceš. Blokuje Úlohu 4.
3. **Má nová ves na stezce začínat s vyšlapanou cestou?** Příklad: dnes ves na brodu dostane při založení upravenou cestu s hatí a lávkou přes brod (dřívější návrh Clauda). Stezka je ale podle tebe vyšlapaná cesta, kterou teprve hráč vylepší. **Doporučení: nová ves vyšlapanou, stávajícím vsím nic nebrat** (karavany přes jejich mapy jedou o kus rychleji – vůz 1,8 proti 1,3). Blokuje jen Úlohu 3b.
4. **Zná karavana mýto předem?** Příklad: zvedneš mýto ze 2 na 10 mincí. **Doporučení: kupci znají mýto, které na té mapě naposled zaplatili nebo kvůli kterému se otočili (všichni kupci si ho řeknou); změnu pozná až první karavana na místě – ta se může otočit, další jedou objížďkou rovnou.** Blokuje Úlohu 5.
5. **Kdo mýto vybírá?** Příklad: máš na mapě dvě vsi, nebo sídlo, kde ti ves vymřela. **Doporučení: nejstarší živá ves na mapě; mapa bez živé vsi – karavana projede zdarma jako mapou bez hráče.** Blokuje Úlohu 5.
6. **Zavře povodeň karavaně i brod přes potok?** Příklad: stezka přejde na skoro každé mapě nějaký potok; svět ale o potocích prázdných map neví, dokud mapu negeneruje (≈ desetiny sekundy na mapu). **Doporučení: karavaně jen brod přes řeku; ve vsi a vojsku na mapě se zavřou všechny brody, i přes potok.** Blokuje Úlohy 1 a 5.
7. **Lávka a hať za povodně?** Příklad: upravená cesta přes potok má lávku; povodeň potok zvedne o metr. **Doporučení: lávka i hať jsou pod vodou jako brod – za povodně převede jen most.** Blokuje Úlohu 12.
8. **Čeká výprava na trh u zatopené řeky?** Příklad: výprava jde přes 3 mapy, na druhé teče řeka a ten den je povodeň. **Doporučení: počká, až voda opadne (nejvýš 3 dny), jinou cestu nehledá; přes most projde.** Blokuje Úlohu 18.
9. **Jde vojsko a vojvoda na výjezdu po lepší cestě rychleji?** Dnes jde vojsko po jakékoli cestě 1,5× rychleji než loukou, bez ohledu na to, jestli je vyšlapaná, nebo vozová. Výpravy a zásilky mezi mapami jdou po dnech na mapu a stezkou nejdou. **Doporučení: vojsko a výjezd podle druhu cesty jako lidé ve vsi (vyšlapaná 1,5, upravená a vozová 1,7); výpravy a zásilky beze změny.** Blokuje jen rozšíření Úlohy 17 (bez odpovědi tempo beze změny).
10. **Strhne obránce most i během boje?** Příklad: nepřítel stojí na druhém břehu a tvoji muži jsou u mostu. **Doporučení: zatím jen ves prací předem (příkaz Strhnout); v boji most jen brání.** Blokuje jen rozšíření Úlohy 17.

## Rizika plánu

- **Svět karavan je nový proces světa** (krok workeru, tabulky, schránka) – souběh s dopočtem vsí hlídá schránka (posun na `last_day + 1`, verze vsi); test souběhu web × worker (`web-worker-race.db.test.ts`) rozšířit o krok karavan v Úloze 5.
- **Úloha 6 přepíná zdroj kupců** – testy kupců tří let musí s in-memory světem vyjít bit po bitu jako dnes; když ne, chyba je ve světě karavan, ne v testu.
- **Zavřené brody ve vsi** mění trasy a práci vsí s počasím (Vlkov má `weatherSeed`) – zlaté otisky to nechytí (zlaté vsi počasí nemají); přepočet Vlkova se nespouští, ověří se deníkem vsí ze hry.
- **Mince z mýta** zvednou hladinu cen ve vsi s vysokým mýtem – hodnota mýta v obilí je pak nižší než nominální (Úloha 20 to změří).
- **`MARCH_GRID_VERSION` 3** – uložené mřížky a paměti tažení se přepočítají; rozběhnutá tažení přes převod ověřit testem po kouscích.
- **Okno světa karavan** roste s počtem sídel – měřit krok (Úloha 20); při 30 × 30 blocích ≈ 1 260 spojení × 4 karavany ≈ 5 000 karavan ročně, na cestě naráz ≈ 350 – posun o den je levný, Dijkstra jen při rozhodnutí (mýto, brod), ne každý den.
