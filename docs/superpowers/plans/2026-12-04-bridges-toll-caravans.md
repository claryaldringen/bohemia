# Mosty, mýto a karavany – implementační plán

> **Stav 11. 12. 2026 (audit proti kódu):** všechny úlohy jsou ve hře; nezaškrtnutá políčka níž jen nikdo neodškrtl.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cizí kupci přestanou být jen tržním dnem ve vsi a stanou se dálkovými karavanami z cizích zemí za hranicí světa: ≈ 100 ročně jich vjede do světa hraničním průsmykem, po síti stezek kostry jede napříč světem k jinému hraničnímu průsmyku a ven a zastaví v každé vsi na trase (Martin 4. 12. 2026, rozhodnutí 14–19). Svět je zatím ohraničený – hráči bydlí uvnitř kruhu ≈ 100 map od středu. Na mapě hráče zaplatí mýto, které si hráč určil (nejvýš cenu objížďky), jinak se otočí a jedou jinudy; za povodně stojí brody pro všechny (karavany, vojsko, výpravy, vesničany) a karavana počká, nebo objede; karavana a její zvířata jedí a kupují jídlo na trzích po cestě a přes mapu jedou stejnými rychlostmi jako lidé a vozy ve vsi – vozová cesta hráče je zrychlí. Hráč smí od roku novinky postavit dřevěný most (od 800) a kamenný most (od 1130) přes jakýkoli vodní tok; most převede lidi, vozy, karavany i vojsko i za povodně, dokud ho povodeň nestrhne, obránce nestrhne nebo útočník nezapálí.

**Architecture:**

- **Hranice světa** (Martin 4. 12. 2026: „Zatím a“): čistá funkce souřadnic – políčko je uvnitř, když `x² + y² ≤ WORLD_BORDER.radiusMaps²` (100 map od středu, celočíselně). **Hraniční průsmyk (brána)** je políčko, kde spojení stezky kostry s jedním uzlem uvnitř a druhým venku hranici přechází (≈ 30 míst) – čistá funkce seedu světa a souřadnic (`world/skeleton/border.ts`), graf kostry ani `SKELETON` se nemění. Na bráně smí stát sídlo s typem průsmyk jako na jiném prémiovém průsmyku; průsmyky uvnitř (stezka s dlouhou objížďkou) zůstávají. Sídla, vsi synů i shluky odříznutých jen uvnitř; za hranici nikdo nedojde.
- **Karavana je entita světa**, ne funkce vsi: tabulka `merchant_caravan` a krok světa `stepCaravans` (use-case, `runWorldTasks` ve workeru, vzor `step-journeys.ts` a `step-campaigns.ts`). **Odjezdy losuje seed světa:** `CARAVANS.perYear` (100) karavan ročně, každá den vjezdu, náhodnou vstupní a jinou výstupní bránu (`caravanDepartures`). Jede nejlevnější cestou po spojeních stezek kostry uvnitř hranice (Dijkstra jako `trailDetour`, cena = dny × jídlo + známá mýta) a rozhoduje se na mapě s mýtem a u zatopeného brodu (`world/caravans/route.ts` – čistá doména). Jízdní řád spojení (`merchantVisits` / `merchant-plan.ts` – 4 průjezdy spojení ročně) přestává být zdrojem kupců – platí jen pro dny vsi před převodem.
- **Tok karavan** (`world/caravans/flow.ts`): bez mýta, povodně a vozových cest je cesta každé karavany čistá funkce seedu světa – kolik karavan ročně projede kterou mapou a jakou objížďku by každá měla. Počítá se jednou na seed světa (mezipaměť), čte ho hodnota mapy v generátoru (`premium/value.ts` – Úloha 4b) a měření.
- **Ves dostane kupce schránkou** (`village_inbox`, world.md – Schránka vsi): `merchants-arrive` místo dnešního `merchantVisits(merchantStops, day, day)` v `merchantsArrive` – od dne převodu (`VillageState.merchantsFromInbox`); `toll-paid` připíše mince vsi, která mýto vybírá. **Kupci jsou jen z karavan, které mapou vsi projedou** – ves na vedlejší stezce, kudy žádná nejlevnější cesta nevede, kupce skoro neuvidí. Ves bez zastávek a úložiště bez portu (testy jádra, kalibrace, zlaté otisky) žije bit po bitu jako dnes.
- **Svět o mapách hráčů ví jen ze souhrnu vsi** (`VillageDigest` – nepovinné pole `caravanFacts` bez změny verze, jako `trailExits`): čas přejezdu stezky mapy z rychlostí ve vsi, stojící most přes řeku kostry, vybírající ves. Mýto je nastavení **sídla** (`settlement.toll_coins`), ne vsi – správce ho tak drží beze změny (Martin 2. 12.).
- **Povodeň mapy bez vsi** z odvozeného seedu (`cellWeatherSeed(worldSeed, cell)`), mapa se sídlem ze svého `weather_seed`; zavřený brod = dny stojící vody `FLOOD.standDays` od dne povodně (`fordsClosedOn`). Jedna funkce pro karavany, mřížku pochodu, síť pěšin a výpravy mezi mapami.
- **Most je stavba vsi** (`VillageState.bridges?: Bridge[]`, `BuildKind` / `ConstructionKind` `'bridge'`), mění jen terén chůze, vozů a pochodu jako zemní práce (`withTerrainEdits`) – krajina, vrstva překážek ani síť stezek kostry se nemění. Ves bez mostu simuluje bit po bitu jako dnes.
- Web jen ukazuje a posílá záměry (`placeBridge`, `setToll`); scéna mostu podle mola (`pier-renderer.ts`), kreslí se jen při změně.

**Tech Stack:** TypeScript 6 (strict), `packages/game` (doména, use-casy, Vitest), `packages/db` (Drizzle, migrace, adaptéry), `packages/server`, `apps/worker`, `apps/web` (Next.js 16, React 19, Babylon.js 9), Playwright, Blender (ikony).

**Spec:**

- `docs/design/bridges.md` – závazný (Martin 4. 12. 2026): Pravidla, Rozhodnutí.
- `docs/design/markets.md` – Mýto a cesty karavan (Martin 2. 12. 2026), Pravidla bod 6, Rozhodnutí plánu 4 (bod 5 – kupci), Měšec kupců bez dna.
- `docs/design/premium-landscapes.md` – Kalibrace (obchod, objížďka, „Průsmyk jen na stezce s dlouhou objížďkou“, Nejistá čísla 5 a 6); `docs/design/world-skeleton.md` (Hranice světa – Martin 4. 12. 2026, Stezky – síť uzlů, Hustota a stejné podmínky); `docs/design/newcomers.md` (Umístění jen uvnitř hranice); `docs/design/disasters.md` (Kraj = mapa, Povodeň potoka); `docs/design/roads.md` (Druhy cest a rychlosti, Vozová cesta, Úprava cesty s hatí a lávkou); `docs/design/wagons.md`; `docs/design/war.md`; `docs/design/boats.md`; `docs/design/stone-masonry.md`; `docs/design/discoveries.md` (novinky se šíří po mapách – dřevěný a kamenný most).
- Mapa kódu: `docs/code/world.md` (Kostra světa – Objížďka úseku stezky, Zastávky stezky, Místa; Mřížka a umístění; Schránka vsi), `docs/code/village-trade.md` (Cizí kupci – plán, Cizí kupci ve vsi, Stezka kostry, Zemská stezka), `docs/code/village-disasters.md` (Počasí kraje, Povodeň P6), `docs/code/village-roads.md` (Vylepšení pevné cesty a chůze podle stupně, Vozová síť, Vozová cesta), `docs/code/war.md` (Mřížka pochodu, Průlomy), `docs/code/journey.md`, `docs/code/vassalage.md` (Po řece, zásilky), `docs/code/worker.md` (Souhrn vsi, Soubory – `runWorldTasks`), `docs/code/village-buildings.md`, `docs/code/village-masonry.md`, `docs/code/scene-village.md`, `docs/code/web-ui.md`.

## Global Constraints

- **Předpoklad:** sloučené **novinky** (`docs/design/discoveries.md`, dnes rozdělané v `world/discoveries.ts`, `world/rules-discoveries.ts`) – `Discovery` `'woodenBridge' | 'stoneBridge'`, rok novinky vsi (`VillageState.discoveries`), důvod zašednutí „Zatím neznámé“; sloučená **ruda** (mění `premium/value.ts`) a **víno** aspoň po Úlohu 9 (trh a kupci) pro Úlohy 6–7 a celé víno (Úlohy 1–16 plánu vína) pro Úlohy 8–17 – sdílejí `BuildKind`, `build-intent.ts`, `simulate-build.ts`, klíče sítě pěšin, katalog staveb, ikony a scénu (Pořadí a vlny níž). Před každou úlohou ověř (`grep -rnw <jméno> packages apps --include='*.ts' --include='*.tsx'`, bez `node_modules` a `.next`): `trailDetour`, `cellTrailDetour`, `trailStops`, `trailPath`, `TrailConnection`, `settlementMerchantStops`, `merchantVisits`, `merchantsArrive`, `withMerchantStops`, `riverCrossings`, `skeletonSlice`, `yearWeather`, `floodToday`, `floodDay`, `inDisasterProtection`, `marchGrid`, `MARCH_GRID_VERSION`, `pathTerrainOf`, `withTerrainEdits`, `roadWalkSpeed`, `cartRoadSpeed`, `startWagonRoad`, `withSkeletonRoute`, `villageDigest`, `digestsOf`, `checkPierPlacement`, `watersCenterline`, `CARAVAN_DAY_KG`, `discoveryYearAt`, `isPassSite`, `worldSeatSlot`, `withTrailDetour`, `TRAIL_DETOUR_NONE`, `placeSeat`, `placeCluster`, `placeNewPlayer`, `sonCellNear`, `nearestCellAround`, `mapValue`. Chybí-li jméno z novinek, úloha čeká.
- **Otázky** (konec plánu) – u každé je úloha, kterou blokuje, a co platí bez odpovědi (doporučení). Otázky blokují jen Úlohy 2 a 2c (Otázka 1), 18 (Otázka 2) a rozšíření Úlohy 17 (Otázky 3 a 4); Otázka 5 nic – ptát se až nad měřením Úlohy 4b; původní Otázky 1–7 (odkud kam karavana jede, soumaři nebo vozy, s jakou cestou začíná nová ves, zná karavana mýto předem, kdo mýto vybírá, brod přes potok za povodně, lávka a hať za povodně) Martin rozhodl 4. 12. 2026 (Martinova rozhodnutí 14–25); zbylé otázky jsou přečíslované od 1.
- **Mimo plán:** jména cizích zemí a měst za hranicí (Martin 4. 12. 2026: „Nebudeme to pojmenovávat“), mapa a krajina za hranicí pro hráče, posun hranice (nové rozhodnutí – Martin „Zatím a“), vyrovnání hodnoty hraničního průsmyku (Úloha 4b jen měří – Otázka 5), mýto z výprav a zásilek hráčů (mýto platí jen cizí kupci – „mince za průjezd karavany jeho mapou“), most jako zboží trhu nebo zakázka, správce staví most nebo mění mýto (most a mýto si určí hráč; správce mýto drží), převoz přes řeku, nová spojení stezek kostry přes most (graf kostry se po spuštění nemění), kalibrace na víc vsích, změna generátoru krajin podle měření mýta (Úloha 20 jen měří – rozhoduje Martin).
- **Krajina se nemění:** žádná vrstva, verze vrstvy ani zlatý otisk krajiny, překážek a kostry (`CURRENT_LAYER_VERSIONS`, `SKELETON`, `golden.test.ts` kostry). Most mění jen terén chůze, vozů a pochodu vsi (jako zemní práce), ne krajinu. Hranice a brány jsou nové funkce nad grafem kostry – graf, výřez políčka ani `seatSlot` se nemění, jen výběr místa nového sídla (`worldSeatSlot`). **Výjimka – Úloha 4b:** hodnota obchodu v generátoru (`mapValue.trade`, dorovnání assety) se mění podle toku karavan – před spuštěním smí (opravy generátoru do 1. 1. 2027 přímo v současné vrstvě), zlaté otisky prémiových krajin se stezkou se přepíšou s doloženou příčinou (Martin 4. 12. 2026 – rozhodnutí 14–19). Jízdní řád kupců (`merchant-plan.test.ts` – zlatý otisk) zůstává – platí pro dny vsi před převodem.
- **Čísla jen v `rules*.ts`** s odkazem na sekci návrhu: `rules/rules-bridges.ts` (`WOODEN_BRIDGE`, `STONE_BRIDGE`, `BRIDGE_FLOOD`), `rules/rules-merchants.ts` (`CARAVANS` – i `perYear` 100, `TOLL`), `world/rules-world.ts` (`WORLD_BORDER.radiusMaps` 100), `war/rules-war.ts` (`WAR.bridge`). `PREMIUM_VALUE.caravan` se přestěhuje do `CARAVANS` (jedno místo pro hodnotu mapy i hru). Změna čísla = i text v návrhu.
- **Stav vsi:** nové části volitelné a chybí, dokud se nepoužijí (`bridges`, `merchantsFromInbox`, `toll` – příjem a karavany roku, `Construction.bridge`). Převody jen jako nové záznamy na konec `VILLAGE_MIGRATIONS` (`core/migrations.ts`), jednou a idempotentně; převod načtení `merchant-caravans` (vzor `merchant-stops`). Kodek je obecný JSON – ověří test kodeku.
- **Determinismus:** bez `Math.random`, `Date.now()`, `new Date()`. `placement/placement-bridge.ts` a `paths/bridge-terrain.ts` do `DETERMINISTIC_LAYER_FILES` (`eslint.config.mjs` – náhled mostu a pěšiny přes most počítá i prohlížeč). Trasa karavany počítá jen server, ale je deterministická (pevné pořadí sousedů a remíz jako `trailDetour`); odjezdy karavan z `deriveSeed(worldSeed, 'caravans:' + rok)`, hranice jen celočíselně (`x² + y²`, bez odmocniny). Čas karavany v **tisícinách dne** (celá čísla – součet bez chyby; bez vozové cesty celé dny jako dnes). Dopočet vsi po kouscích i vcelku dá týž stav; krok světa karavan po dnech i najednou (dohánění po výpadku) dá tytéž zápisy.
- **Hexagon:** doména a use-casy bez infrastruktury (ESLint). Seed světa, políčka a souhrny vsí zná jen use-case (`stepCaravans`, `setToll`, `placeBridge`); ves dostane jen události schránky. Adaptér jen mapuje data (souhrn píše jako dnes `village.digest` ze `villageDigest`). Žádná herní logika ve webu ani ve workeru.
- **Zlaté otisky se nesmí změnit:** ves bez mostu, bez počasí (`weatherSeed` chybí – zlaté vsi, kalibrace) a bez zastávek kupců simuluje bit po bitu jako dnes (i se správcem); mřížka pochodu mapy bez mostu a bez povodně beze změny (`march.test.ts` – otisk brodů a tras); `merchant-plan.test.ts` beze změny. Měnit se smějí jen výčtové testy (`BuildKind`, katalog staveb `build-items`, výčty kroniky, `MARCH_GRID_VERSION`) a testy kupců, které dnes počítají s `merchantVisits` uvnitř vsi (`market-merchants-years`, `market-slaves-years`, `gold` – dostanou kupce z in-memory světa karavan; kupci přijedou v jiné dny a jinak často než podle jízdního řádu, nová očekávaná čísla s doloženou příčinou – Úloha 6). Ves bez převodu `merchantsFromInbox` dál bit po bitu jako dnes.
- **Pasti:**
  - **Při shodě vždy dnešní volba:** karavana při shodě ceny zaplatí a jede dál (přímé spojení), u zatopeného brodu při shodě počká; ves při shodě času pěšky přes most a brodem jde brodem (dnešní trasy). Porovnávat s `EPSILON` / v celých tisícinách.
  - **Mince z mýta vznikají** (měšec kupců bez dna – markets.md) – součet mincí světa se mění i platbou mýta; testy mincí světa (`coinsOfWorld`) to musí počítat.
  - **Karavana přes Nový rok:** cesta napříč světem trvá ≈ 100–250 dní, karavana vyjetá v prosinci dojede v dalším roce – klíč a los podle roku vjezdu, ne roku dne.
  - **Brána na spojení, které hranici přechází dvakrát** (ohyb spojení venku, oba uzly uvnitř): spojení je vnitřní, žádná brána; mapy venku na něm karavana projede bez zastávky (nikdo tam nebydlí) – změřit, jak často (Úloha 2a).
  - **Karavana na trhu nezdržuje svou cestu** (dnes stejně – pobyt kupce je tržní den vsi, ne posun jízdního řádu) – jinak by čas karavany závisel na dopočtu vsí.
  - **Vesnice pozadu:** schránka posune událost na `last_day + 1` (world.md – Schránka vsi); dny vsi před převodem `merchantsFromInbox` jedou podle jízdního řádu – jinak by kupci chyběli nebo přišli dvakrát.
  - **Mapa s víc vsemi:** mýto vybírá jedna ves (Martin 24.), most a čas přejezdu platí ze všech vsí mapy (nejlepší).
  - **Brody stezky:** brody řeky kostry zná karavana z výřezu (`trailFords`), brody přes potok jen z vygenerované krajiny mapy (Martin 22.) – prázdnou mapu generovat líně, jen když na ni karavana vjede v den stojící vody (≈ desetiny sekundy na mapu – Úloha 5 měří), výsledek do mezipaměti; nikdy celý svět předem.
  - Nic drahého při každém pohledu: graf spojení uvnitř hranice jednou na seed světa (≈ 100 uzlů – mezipaměť po seedech jako `trailDetour`), tok karavan jednou na seed světa, brody spojení jednou (`trailFords` s mezipamětí), terén mostu přes `WeakMap` jako `pathTerrainOf`.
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
14. **Karavany dálkově** (dřív Otázka 1 plánu – rozhodnuto jinak než doporučení): Martin 4. 12. 2026 na „jezdí karavana jen svůj úsek mezi dvěma rozcestími, nebo dálkově přes mnoho úseků?“: „Dálkově přes mnoho úseků“.
15. **Odkud a kam:** Martin 4. 12. 2026 na „z rozcestí k náhodným cílům, nebo mezi pevnými velkými tržišti (cizí země na okrajích osídlení)?“: „Druhá - dává to i větší smysl ať už z historického hlediska nebo kvůli průsmykům“; upřesnění: „Představuju si to tak, že karavany budou vyjíždět z nějakých míst mimo kostru světa (jako byly v minulosti třeba Řezno, Norimberk, Salzburk, Vídeň, Prešpurk, jantarová stezka apod.), projedou některým z průsmyků a budou se zastavovat v každé vsi na trase“; na shrnutí (cizí místa za hranicí světa, průsmyk jako brána do světa, karavana jede napříč světem po stezkách k jinému průsmyku a ven, zastaví v každé vsi na trase): „Ano“.
16. **Bez jmen:** Martin 4. 12. 2026: „Nebudeme to pojmenovávat. Zbytečně by nám to zkomplikovalo mapu světa. Karavana prostě do světa některým z průsmyků vejde a jiným ho upustí“.
17. **Hranice světa:** Martin 4. 12. 2026 na „a) brány jsou hranice světa (hráči uvnitř kruhu, ≈ 100 map od středu, za průsmyky cizí země), nebo b) svět pokračuje i za branami?“: „Zatím a“ – mění „svět bez hranic“ (Martin 8. 11. 2026, world-skeleton.md) a umisťování nováčků (newcomers.md).
18. **Brány jsou prémiové průsmyky:** Martin 4. 12. 2026: „ale prémiová krajina průsmyk je přesně o tomhle. Proto byla navržena“.
19. **Kolik bran a karavan:** Martin 4. 12. 2026 na „průsmyk na hranici všude, kde stezka kostry hranici přechází (≈ 30 míst při hranici 100 map od středu); ≈ 100 karavan ročně vjede náhodným průsmykem a vyjede jiným“: „Ano“.
20. **Karavana s vozy** (dřív Otázka 2 plánu): Martin 4. 12. 2026 na „jede karavana se soumary, nebo s vozy?“ (doporučení vozy): „Vozy“.
21. **Nová ves na stezce s vyšlapanou cestou** (dřív Otázka 3 plánu): Martin 4. 12. 2026 na „s jakou cestou začíná nová ves na stezce – vyšlapanou?“: „Žádné stávající vsi neexistují. Karavana projíždí krajinou bez ohledu na to, jestli na ní něco je. Vodní toky logicky překonává na brodech, pokud nemá možnost mostu.“ – nová ves začíná vyšlapanou cestou, bez výjimky pro stávající vsi (svět začíná prázdný).
22. **Za povodně zavřené všechny brody karavany, i přes potok** (dřív Otázka 6 plánu): plyne z téže věty („Vodní toky logicky překonává na brodech, pokud nemá možnost mostu“) a z Martina 2. 12. 2026: „v průběhu jakýchkoliv povodní jsou brody na mapě neprůchodzí“ – `FLOODED_FORDS.caravanStreams: true`; potoky prázdných map z vygenerované krajiny s mezipamětí.
23. **Kupci znají mýto z doslechu** (dřív Otázka 4 plánu): Martin 4. 12. 2026 na doporučení „kupci znají mýto, které na té mapě naposled zaplatili nebo kvůli kterému se otočili (všichni kupci si ho řeknou); změnu pozná až první karavana na místě – ta se může otočit, další jedou objížďkou rovnou“: „Ano“.
24. **Kdo mýto vybírá** (dřív Otázka 5 plánu): Martin 4. 12. 2026 na doporučení „nejstarší živá ves na mapě; mapa bez živé vsi – karavana projede zdarma jako mapou bez hráče“: „Ano“.
25. **Lávka a hať za povodně pod vodou** (dřív Otázka 7 plánu): Martin 4. 12. 2026 na doporučení „lávka i hať jsou pod vodou jako brod – za povodně převede jen most“: „Ano“.

## Rozhodnutí plánu (návrh Clauda)

1. **Karavana jede dálkově z brány do brány** (Martin 14.–19.): odjezdy `caravanDepartures(worldSeed, year)` – `CARAVANS.perYear` karavan, každá den vjezdu (rovnoměrně v roce), vstupní bránu a jinou výstupní bránu losem (`deriveSeed(worldSeed, 'caravans:' + rok)`, klíč `caravan:<rok>:<i>`). Jede po spojeních stezek kostry uvnitř hranice nejlevnější cestou a zastaví v každé vsi na trase (tržní den jako dnes). Objížďka vede kudykoli uvnitř hranice (celý graf, ne okno ± 8 bloků), takže „nejvýš cena objížďky“ karavany je cena její nejlepší jiné cesty k výstupní bráně – stejná veličina, ze které počítá hodnota mapy (Rozhodnutí 22).
2. **Čas na mapě:** dnešní den na políčko (`MERCHANTS.daysPerCell` = 1) platí pro vyšlapanou cestu (Martin 7.). Na mapě se vsí jede karavana rychlostmi ve vsi (Martin 8.): `dny = daysPerCell × T(osa stezky se stupni úseků) ÷ T(táž osa celá vyšlapaná)`, `T` z `cartRoadSpeed` – karavana jede s vozy (Martin 20.), s mokřinou a brody z `Road.ground`. Prázdná mapa = 1 den. Na mapě s víc vsemi nejrychlejší. Bez vylepšení přesně dnešní celé dny.
3. **Cena dne karavany v mincích** = `CARAVAN_DAY_KG` ÷ `MARKET.grainKgPerCoin` (7,9 kg obilí ÷ 90 ≈ 0,088 mince – lidé obilí, zvířata seno; markets.md – Karavana jí). Mýto je celé číslo mincí ≥ 0 bez horní meze (hráč určí); výchozí 0.
4. **Volba trasy:** cena cesty = Σ dny × cena dne + Σ známá mýta map na cestě; nejlevnější vyhraje, při shodě dosavadní plán (karavana bez důvodu trasu nemění), pak menší klíče spojení po pořadí.
5. **Na mapě s mýtem** (vstup na políčko, které mýto vybírá): zaplatí, když `mýto + cena zbytku cesty ≤ cena nejlepší jiné cesty odsud` (otočit se a objet; při shodě platí), jinak se otočí. Obojí si kupci zapamatují (`caravan_toll` – sdílí všichni kupci, Martin 23.). Zaplacené mýto dostane vybírající ves schránkou (`toll-paid`), otočení ves taky ví (`caravan-turned` – jen pro panel a kroniku).
6. **U zatopeného brodu** (políčko spojení s brodem řeky kostry nebo potoka – Martin 22., dny `fordsClosedOn`, bez stojícího mostu přes ten tok na mapě): počká do opadnutí vody, nebo objede – co je levnější (dny čekání × cena dne proti objížďce); při shodě počká. Karavana pozná povodeň až u brodu (ne předem).
7. **Kdo vybírá mýto** (Martin 24.): nejstarší živá ves majitele sídla na mapě (vymřelá a opuštěná ne); sídlo bez živé vsi a prázdná mapa – zdarma.
8. **Jídlo:** karavana má lidi a zvířata `CARAVANS.people` / `animals` (dnes 8 + 8 – přesun z `PREMIUM_VALUE.caravan`). Na každém trhu u cesty chce obilí a seno na dny do další vsi na své trase (`wants` kupce + `grain`, `hay`), platí měšcem bez dna; co nekoupí, má ze zásob z domova – hlady nezemře, cestu nemění (žádná nová mez – nepřidávat pravidla navíc).
9. **Povodeň prázdné mapy:** `cellWeatherSeed(worldSeed, cell) = deriveSeed(worldSeed, 'weather:x,y')` – jen server (seed světa klient nezná). Mapa se sídlem bere svůj `weather_seed`. Brod je zavřený v dny `[den povodně, den povodně + FLOOD.standDays)` – i ve vsi v ochraně prvních 5 let (voda je, škody ne – `inDisasterProtection` brání jen škodám).
10. **Svět karavan = celý svět uvnitř hranice:** karavany jezdí po celém grafu stezek uvnitř hranice bez ohledu na to, kde jsou sídla (≈ 10 × 10 bloků, ≈ 100 uzlů, ≈ 30 bran – odhad, změří Úloha 2a); zápisy do schránek jen vsím na trase. Okno `CARAVANS.windowBlocks` odpadá.
11. **Převod kupců:** svět karavan si pamatuje den prvního kroku (`caravan_world.started_day`). Převod načtení `merchant-caravans`: ves se zastávkami dostane `merchantsFromInbox = max(lastDay + 1, started_day)`; dny před ním podle jízdního řádu, od něj jen ze schránky. Bez portu (testy jádra, kalibrace) nic.
12. **Most – tvar:** jeden klik na vodu, osa kolmo k toku (osa `watersCenterline` – potok i řeky), konce na prvním suchém bodu obou břehů; délka = vzdálenost konců (m, nahoru na celé metry), šířka `WOODEN_BRIDGE.widthM` 4 m (vozová cesta 3,5 m + zábradlí). Odmítnuto: bez vody pod osou, víc toků pod osou, konec na neprůchodném svahu (`CLIMB_SLOPE` – bridges.md), přes stavbu, molo, hradbu nebo jiný most. Natočení klávesou jako u staveb jen o ±15° od kolmice (návrh Clauda – šikmý most je delší).
13. **Most – cena a stavba:** dřevěný `WOODEN_BRIDGE = { logsPerM: 1, manDaysPerM: 8 }` (Martin 12.) + překážky; kamenný `STONE_BRIDGE.masonryM3PerM` 10 (mostovka 4 m, klenby a pilíře) stavěný jako kostel – stavební huť, kámen, vápno, malta (`CHURCH`, `LIME`, `MORTAR`) a skruž `centeringLogsPerM` 1; test hlídá kamenný ≈ 8–12× práce dřevěného. Rozestavěný most nepřevede nikoho.
14. **Most v síti:** pás mostu je terén chůze jako vozová cesta (`ROAD_WALK.speed.wagon`), vozu `CART_SPEED.road.wagon`, pochodu `MARCH_ROAD` + nový `MARCH_BRIDGE` (cíl zapálení); voda pod mostem průchozí jen po ose mostu. Lodě proplují pod mostem (síť řek `riverNetwork` beze změny); molo a most se nepřekrývají.
15. **Povodeň a most:** při každé povodni mapy (i malé) se los `deriveSeed(weatherSeed, 'flood-bridge:' + den)` po mostech podle id – dřevěný padne s šancí `BRIDGE_FLOOD.wood` 1/6, kamenný `stone` 1/100 (Martin 11.); ves v ochraně prvních 5 let ne (jako ostatní škody povodně). Kronika `bridge-lost`.
16. **Ve válce:** útočník zapálí dřevěný most, když u něj stojí a v `WAR.bridge.guardM` (30 m) není obránce – fáze otepi a hoření jako průlom palisády ohněm (`BattleBreach` `method: 'burn'`, cíl most); kamenný zapálit nejde (bridges.md). Obránce most strhne příkazem vsi **Strhnout** (`demolition.ts`, `WOODEN_BRIDGE.teardownManDaysPerM` 1, klády se nevrací) – v boji ne (Otázka 4).
17. **Chátrání:** dřevěný most chátrá a opravuje se jako ostatní dřevěné stavby (`repair.ts`, životnost `WOODEN_BRIDGE.lifeYears` jako lávka a hať – `ROAD_UPGRADES`), kamenný jako kostel.
18. **Brody ve vsi za povodně:** v dny `fordsClosedOn` mapy jsou brody terénu pěšin (`FORD`), vozu (`fordCost`) a pochodu (`MARCH_FORD`) neprůchodné, lávka a hať taky (Martin 25.); cíle za brodem jsou ty dny nedosažitelné (`passableAreas`) – práce dne jde jinam. Ves bez `weatherSeed` nic.
19. **Hranice světa** (Martin 17.): políčko je uvnitř, když `x² + y² ≤ WORLD_BORDER.radiusMaps²` (100; střed = políčko 0,0, odkud `placeSeat` hledá bez pána a jazykové skupiny) – kruh jako v otázce Martinovi, celočíselně (`det-math`). Vlastnost světa nad grafem kostry – graf, výřezy, `seatSlot` a zlatý otisk kostry beze změny. „Zatím“: posun hranice je nové rozhodnutí.
20. **Brány** (Martin 18., 19.): spojení stezky kostry s jedním uzlem uvnitř a druhým venku má bránu – poslední políčko spojení uvnitř hranice, počítáno od vnitřního uzlu (`borderGates(worldSeed)` – seznam s mezipamětí, pořadí podle úhlu kolem středu; `isBorderGate(worldSeed, cell)`). Na bráně `worldSeatSlot` vrátí `'trail'` – sídlo hráče tam dostane průsmyk jako na jiném prémiovém průsmyku, bez meze objížďky (`isPassSite` dál jen pro vnitřní místa stezky); výřez a krajina průsmyku jako dnes. Vnitřní spojení, které hranici přejde jen ohybem, bránu nemá.
21. **Objížďka brány** (Otázka 1): karavana, které je mýto brány drahé, se vrátí ven a vjede (vyjede) sousední branou po jedné či druhé straně – cesta za hranicí se počítá jako vyšlapaná cesta po mapách (vzdálenost sousedních bran po hranici, 1 den na mapu), bez mýta a zastávek. Za hranicí jen ke sousední bráně a jen na začátku a na konci cesty – napříč světem jede karavana vždy uvnitř.
22. **Tok karavan a hodnota mapy:** `caravanFlow(worldSeed)` – bez mýt, povodní a vozových cest, všech `n × (n − 1)` dvojic bran se stejnou vahou `CARAVANS.perYear ÷ (n × (n − 1))` (očekávaný počet karavan za rok, ne konkrétní los roku); pro každé spojení (a bránu) na nejlevnější cestě dvojice součet karavan za rok a součet jejich objížděk (cena nejlepší cesty dvojice bez toho spojení − cena přímé, v mapách; bez jiné cesty `TRAIL_DETOUR_NONE`). Výřez sídla nese `caravansPerYear` a `caravanDetourMaps` (Σ objížděk karavan za rok) vedle `trailDetourMaps` (`withTrailDetour`); `mapValue.trade = caravanDetourMaps × daysPerCell × CARAVAN_DAY_KG × (1 − fordClosedShare)` (dnes `passesPerYear 4 × trailDetourMaps × …`). Uložená sídla mají hodnotu z uloženého výřezu.
23. **Kupci jen z karavan** (Martin 15.): od převodu (Rozhodnutí 11) ves dostane kupce jen ze schránky – karavana zastaví v každé vsi na své trase, tržní den a pobyt jako dnes (`MERCHANTS` – měšec bez dna, zboží, `wants`, `maxStayDays`). Jízdní řád spojení (`merchantVisits`, 4× ročně) platí jen pro dny před převodem. **Dopad:** vsi na hlavních trasách napříč světem uvidí kupce častěji než dnes, ves na vedlejší stezce (konec stezky, spojení, kudy žádná nejlevnější cesta nevede) skoro nikdy – med, vosk, kožešiny, zlato, víno a otroky tam kupcům neprodá. Nic se nevyrovnává (pravidlo navíc) – Oznámit Martinovi 7.
24. **Za hranicí** (Martin 17.): nikdo tam nebydlí ani se tam neumístí; pochod, výjezd, výprava, zásilka, odchod syna ani stěhování na mapu za hranicí nejde (důvod „Tam nedojde.“ jako dnes u nedosažitelného cíle). Kostra za hranicí dál existuje jako funkce (řeky přitékají zvenku, výřez hraničních map ji čte); karavany za hranicí jen ke sousední bráně (Rozhodnutí 21).
25. **Umístění uvnitř** (Martin 17.): `placeSeat`, `placeCluster`, `placeNewPlayer`, `sonCellNear` / `nearestCellAround` (ves syna, stěhování) berou jen políčka uvnitř hranice; u pána blízko hranice se hledá dál po prstencích jen uvnitř. Uložená sídla venku (vývojová DB) zůstávají. Plný svět uvnitř (≈ 31 000 políček) – umístění skončí chybou a hlášením Martinovi (hranice je „zatím“).

## Review Focus

1. **Bez mýta, povodně a vozové cesty** jede karavana přesně cestou z toku karavan (`caravanFlow`) a přijede do každé vsi na ní v den vjezdu + součet dní map – test Úlohy 5 na seedech 1–3; ves bez převodu, bez zastávek a bez mostu bit po bitu jako dnes (zlatý otisk, `steward-slow`). Úlohy 2, 2c, 5, 6, 11.
2. **Hranice a brány:** brána jen na spojení s jedním uzlem venku, sídlo, shluk, ves syna ani pochod za hranici nejde; graf a zlatý otisk kostry beze změny. Úlohy 2a, 2b.
3. **Mýto ≤ cena objížďky zaplatí, o minci víc se otočí** (i při shodě zaplatí); otočená karavana jede objížďkou a další karavana, jejíž cesta mapou vede, jede objížďkou rovnou; na bráně objížďka sousední branou. Test Úlohy 2.
4. **Zatopený brod:** čekání proti objížďce, most přes tok na mapě brod otevře; brod řeky kostry jen na políčku spojení, kde stezka řeku přechází, brod přes potok z krajiny mapy (líně, s mezipamětí). Úlohy 1, 2, 5.
5. **Mince světa:** mýto mince přidá jen vybírající vsi, nikde jinde nic nevznikne ani nezmizí (kromě kupců). Úloha 21.
6. **Most na potoce, řece kostry a řece prémie** přijat, na suché zemi, přes dva toky, na srázu a přes molo odmítnut; pěšina, vůz i vojsko přes most přejdou, rozestavěným ne. Úlohy 9, 11, 17.
7. **Dopočet po kouscích** přes stavbu mostu, povodeň, která ho strhne, příjezd karavany a mýto = vcelku; krok světa karavan po dnech = najednou. Úlohy 5, 12, 21.

## Pořadí a vlny (střety s vínem a novinkami)

| Vlna | Úlohy                     | Kdy smí začít                                                                                        | Sdílené soubory (proč čekat)                                                                                                                                                                                           |
| ---- | ------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | 1 (hotová), 2a, 2b, 2, 2c | hned – 2a, 2 a 2c nové soubory ve `world/`; 2b mění umístění                                         | `world/index.ts`, `world/skeleton/index.ts` (export – novinky je mění, sloučit opatrně), `world/skeleton/trail-detour.ts` (`worldSeatSlot`), `world/seat-placement.ts`, `world/placement.ts`, `world/dry-cell.ts` (2b) |
| B    | 3, 3b, 4, 4b, 5           | po sloučení novinek a rudy; 4b po 2c a 3                                                             | `premium/value.ts` (`CARAVAN_DAY_KG`, `PREMIUM_VALUE.caravan` – mění novinky i ruda), `core/digest.ts`, migrace DB (pořadová čísla); 4b přepisuje zlaté otisky prémiových krajin se stezkou                            |
| C    | 6, 7                      | po Úloze 9 vína (trh a kupci) a po 5                                                                 | `trade/merchants.ts`, `MERCHANTS.wants` (víno přidává víno kupcům), `market.ts`, `types-chronicle.ts`, `village-view-chronicle.ts`                                                                                     |
| D    | 8–18                      | po Úloze 16 vína (8–16 sdílí stavby, síť, web a scénu) a po novinkách (rok mostu); 17 a 18 po 1 a 12 | `BuildKind`, `costs.ts`, `build-intent.ts`, `simulate-build.ts`, `cancel-construction.ts`, `structure-use.ts`, `demolition.ts`, `network-*.ts` klíče, `build-items.ts`, `icons.py`, `village-renderer.ts`              |
| E    | 19, 20, 21, 22            | po A–D                                                                                               | celé e2e sériově                                                                                                                                                                                                       |

Úlohy jedné vlny jdou za sebou (jeden proud) v pořadí sloupce Úlohy – 2a (hranice a brány) → 2b (umístění) → 2 (trasa) → 2c (tok), 4b (kalibrace obchodu) až po 2c a 3. Vlny A a D smějí běžet souběžně s vínem jen tam, kde se soubory nepotkají (A ano, D ne).

## Mapa souborů

Složka `packages/game/src/domain/`, není-li uvedeno jinak.

| Úloha | Soubory                                                                                                                                                                                                                                                                                                                                                               | Co                                     |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| 1     | `world/cell-weather.ts` (nový), `village/disasters/ford-closure.ts` (nový), `world/skeleton/trail-fords.ts` (nový), `world/index.ts`, `world/skeleton/index.ts`                                                                                                                                                                                                       | povodeň mapy a brody stezky            |
| 2a    | `world/skeleton/border.ts` (nový), `world/rules-world.ts` (`WORLD_BORDER`), `world/skeleton/trail-detour.ts` (`worldSeatSlot`), `world/skeleton/index.ts`, `world/index.ts`                                                                                                                                                                                           | hranice světa a brány                  |
| 2b    | `world/seat-placement.ts` (`placeSeat`), `world/placement.ts` (`placeCluster`, `placeNewPlayer`), `world/dry-cell.ts` (`nearestCellAround`, `sonCellNear`), use-casy cílů pochodu, výjezdu, výprav a zásilek (`grep -rn "Tam nedojde" packages apps`)                                                                                                                 | umístění a pohyb jen uvnitř            |
| 2     | `world/caravans/types.ts`, `world/caravans/graph.ts`, `world/caravans/route.ts`, `world/caravans/decide.ts`, `world/caravans/departures.ts`, `world/caravans/stream-fords.ts` (nové), `village/rules/rules-disasters.ts` (`FLOODED_FORDS.caravanStreams: true`)                                                                                                       | trasa karavany – doména                |
| 2c    | `world/caravans/flow.ts` (nový), `world/skeleton/trail-detour.ts` (`withTrailDetour` – `caravansPerYear`, `caravanDetourMaps` ve výřezu), `landscape/skeleton/types.ts` (`SkeletonSlice`)                                                                                                                                                                             | tok karavan                            |
| 3     | `village/rules/rules-merchants.ts` (`CARAVANS`, `TOLL`), `landscape/premium/value.ts`, `packages/db/src/schema/settlement.ts`, nová migrace, `packages/db/src/adapters/settlement-*.ts`, `application/set-toll.ts` (nový), `application/rights.ts`, `apps/web/app/game/actions/village.ts`                                                                            | čísla a mýto sídla                     |
| 3b    | `village/trade/premium-route.ts` (`withSkeletonRoute`) – Martin 21. (svět začíná prázdný)                                                                                                                                                                                                                                                                             | stezka vyšlapaná                       |
| 4     | `village/trade/trail-crossing.ts` (nový), `village/core/digest.ts` (`caravanFacts`), testy souhrnu                                                                                                                                                                                                                                                                    | fakta mapy pro karavany                |
| 4b    | `landscape/premium/value.ts` (`mapValue.trade`, `ASSET_VALUE.trail`), `packages/game/scripts/measure-premium-value.ts`, zlaté otisky prémiových krajin se stezkou, `docs/design/premium-landscapes.md` (Kalibrace)                                                                                                                                                    | kalibrace obchodu – tok karavan        |
| 5     | `packages/db/src/schema/merchant-caravan.ts` (nový), migrace, `packages/db/src/adapters/caravan-repository.ts` (nový), `application/step-caravans.ts` (nový), `application/caravans.ts` (port), `packages/server/src/game-deps.ts`, `apps/worker/src/loop.ts` (`runWorldTasks`), `packages/server/src/landscape-cache.ts` (krajina prázdné mapy pro brody přes potok) | svět karavan                           |
| 6     | `village/trade/merchants.ts`, `village/core/inbox.ts`, `village/core/migrations.ts`, `village/types/types-market.ts`, `village/types/types-state.ts`, `village/types/types-chronicle.ts`, `application/update-village.ts`, `application/__tests__/market-world.ts`                                                                                                    | ves – kupci jen z karavan, mýto, jídlo |
| 7     | `apps/web/components/game/hud/selection/` (panel stezky – mýto), `apps/web/lib/village-view*.ts`, `apps/web/lib/village-view-chronicle.ts`, `apps/web/components/game/hud/MarketPanel.tsx`                                                                                                                                                                            | rozhraní mýta                          |
| 8     | `village/rules/rules-bridges.ts`, `village/types/types-bridges.ts` (nové), `types-state.ts`, `types-construction.ts`, `buildings/costs.ts`, `village/index.ts`, test kodeku                                                                                                                                                                                           | čísla a stav mostů                     |
| 9     | `village/placement/placement-bridge.ts` (nový), `placement/placement.ts`, `placement/placement-pier.ts` (překryv), `eslint.config.mjs`                                                                                                                                                                                                                                | umístění                               |
| 10    | `village/bridges/bridge.ts` (nový), `buildings/build-intent.ts`, `core/simulate-build.ts`, `core/actions.ts`, `buildings/cancel-construction.ts`, `buildings/structure-use.ts`, `buildings/demolition.ts`, `core/labor-report.ts`, `application/place-bridge.ts` (nový), `rights.ts`, server action                                                                   | stavba a stržení                       |
| 11    | `village/paths/bridge-terrain.ts` (nový), `paths/terrain.ts`, `paths/network-*.ts` (`PathVillage.bridges`, klíče), `paths/cart.ts`, `paths/wagon-route.ts`, `paths/walking.ts`                                                                                                                                                                                        | síť pěšin, vozů a vozové cesty         |
| 12    | `village/disasters/flood.ts`, `paths/terrain.ts` (`fordsClosed`), `paths/network-*.ts` (klíč), `types-chronicle.ts`                                                                                                                                                                                                                                                   | povodeň ve vsi                         |
| 13    | `buildings/repair.ts`, `village/bridges/bridge.ts`                                                                                                                                                                                                                                                                                                                    | chátrání                               |
| 14    | `village/bridges/stone-bridge.ts` (nový), `masonry/*` (práce huti), `core/simulate-build.ts`                                                                                                                                                                                                                                                                          | kamenný most                           |
| 15    | `tools/blender/icons.py`, `apps/web/public/icons/build/most.png`, `most-kamenny.png`, `apps/web/public/icons/resources/myto.png` (nové), `apps/web/public/icons/LICENSES.md`                                                                                                                                                                                          | ikony                                  |
| 16    | `apps/web/lib/scene/bridge-layout.ts`, `bridge-renderer.ts` (nové), `village-renderer.ts`, `apps/web/lib/build-items.ts`, `village-view-buildings.ts`, `village-view-scene*.ts`, `selection-details.ts`, `use-build-mode.ts`, `use-pending-sites.ts`                                                                                                                  | web – most                             |
| 17    | `war/march-grid.ts`, `war/march-terrain.ts`, `war/campaign.ts`, `war/battle.ts` (cíl most), `war/raid-apply.ts`, `war/rules-war.ts`, `application/step-campaigns.ts`, `application/step-journeys.ts`, `apps/web/lib/scene/march-cursor.ts`                                                                                                                            | válka a výjezd                         |
| 18    | `village/trade/market-trip.ts`, `village/trade/villager-trips.ts`, `vassalage/shipment.ts`, `application/nearby.ts`, `application/market.ts`, `application/shipments.ts`, `world/route-floods.ts` (nový)                                                                                                                                                              | výpravy a zásilky za povodně           |
| 19    | `apps/web/e2e/bridges.spec.ts`, `apps/web/e2e/toll.spec.ts` (nové)                                                                                                                                                                                                                                                                                                    | e2e                                    |
| 20    | `packages/game/scripts/measure-caravans.ts` (nový)                                                                                                                                                                                                                                                                                                                    | měření a kalibrace                     |
| 21    | `application/__tests__/caravans-years.test.ts` (nový), `packages/game/slow-tests.ts`                                                                                                                                                                                                                                                                                  | ověření dvou let                       |
| 22    | `docs/design/bridges.md`, `markets.md`, `premium-landscapes.md`, `roads.md`, `disasters.md`, `war.md`, `boats.md`, `docs/code/*`                                                                                                                                                                                                                                      | návrhy, celé e2e                       |

---

### Task 1: Povodeň mapy a brody stezky (Opus)

Rozhodnutí plánu 6, 9, 18. **Hotová** (commit 8bed16e1 – `FLOODED_FORDS = { caravanStreams: false, footbridges: true }` podle tehdejšího doporučení). Martin 22. mění `caravanStreams` na `true` – přepnutí a brody přes potok pro karavany dělají Úlohy 2 a 5.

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

### Task 2a: Hranice světa a brány (Opus)

Martin 17.–19.; Rozhodnutí plánu 19, 20. Nic neblokuje.

**Files:**

- Create: `world/skeleton/border.ts`
- Modify: `world/rules-world.ts` (`WORLD_BORDER` – world-skeleton.md, Hranice světa), `world/skeleton/trail-detour.ts` (`worldSeatSlot` – brána je průsmyk bez meze objížďky, za hranicí `null`), `world/skeleton/index.ts`, `world/index.ts`
- Test: `world/skeleton/__tests__/border.test.ts`, `world/skeleton/__tests__/trail-detour.test.ts`

**Interfaces:**

- Consumes: `trailNode`, `trailEdgeExists`, `trailPath`, `TrailConnection` (`trails.ts`), blok stezek 20 × 20 map (`SKELETON`), `seatSlot`, `isPassSite`, `worldSeatSlot`.
- Produces:

```ts
// world/rules-world.ts
export const WORLD_BORDER = { radiusMaps: 100 } as const; // Martin 4. 12. 2026: „Zatím a“
// world/skeleton/border.ts
/** Je políčko uvnitř hranice světa (x² + y² ≤ R², celočíselně – Rozhodnutí plánu 19)? */
export function insideWorld(cell: GridCell, radiusMaps?: number): boolean;
export interface BorderGate {
  cell: GridCell; // brána – poslední políčko spojení uvnitř hranice (od vnitřního uzlu)
  connection: TrailConnection;
  inner: GridCell; // uzel uvnitř
  index: number; // pořadí kolem hranice; sousední brány index ± 1 (mod n)
  mapsToNext: number; // mapy po hranici k bráně index + 1 (objížďka brány – Rozhodnutí plánu 21)
}
/** Brány světa – s mezipamětí po seedu světa. */
export function borderGates(worldSeed: number): readonly BorderGate[];
export function isBorderGate(worldSeed: number, cell: GridCell): boolean;
```

- [ ] **Step 1: Testy:** `insideWorld` – (0, 0), (100, 0), (0, −100), (70, 70) uvnitř, (100, 1), (71, 71) venku; každá brána leží na `trailPath` svého spojení, je uvnitř a další políčko spojení směrem ven je venku; vnitřní spojení, jehož ohyb jde za hranici, bránu nemá; brána, která by padla na políčko s řekou (brod), se posune po spojení dovnitř na první políčko bez řeky (průsmyk má jen stezku – návrh Clauda); `mapsToNext` = počet hraničních políček (uvnitř se sousedem venku) mezi branami, součet = obvod; `worldSeatSlot` na bráně `'trail'` i s krátkou objížďkou, za hranicí `null`, jinde beze změny; výsledek nezávisí na pořadí dotazů; zlatý otisk kostry (`golden.test.ts`) beze změny.
- [ ] **Step 2: Spustit** `npx vitest run packages/game/src/domain/world/skeleton --testTimeout=30000` – FAIL.
- [ ] **Step 3: Implementovat** – jen celá čísla (`det-math`, bez `Math.atan2` a odmocniny): bloky do `⌈R ÷ 20⌉ + 1` od středu, spojení na východ a sever s právě jedním uzlem uvnitř; pořadí kolem hranice obchůzkou hraničních políček.
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`. **Změřit** na seedech 1, 2, 3, 500 001: počet bran (Martin čekal ≈ 30), `mapsToNext` (medián, nejvýš), kolik bran se posunulo kvůli řece, kolik vnitřních spojení jde ohybem za hranici – do STATE a zprávy. Odchylka od ≈ 30 víc než o třetinu – hranici neměnit, ohlásit (rozhoduje Martin).
- [ ] **Step 5: Mapa kódu** (`world.md` – Kostra světa: Hranice a brány; Mřížka a umístění: brána jako průsmyk), kontroly, commit `feat(game): hranice světa a hraniční průsmyky`.

### Task 2b: Umístění a pohyb jen uvnitř hranice (Sonnet)

Martin 17.; Rozhodnutí plánu 24, 25. Po 2a.

**Files:** Modify `world/seat-placement.ts` (`placeSeat` – kandidáti jen `insideWorld`), `world/placement.ts` (`placeCluster`, `placeNewPlayer`), `world/dry-cell.ts` (`nearestCellAround`, `sonCellNear` – ves syna a stěhování), use-casy cílů výjezdu, tažení, výprav a zásilek – cíl za hranicí je nedosažitelný jako dnes cíl, kam se nedojde (`grep -rn "Tam nedojde" packages apps`; jen podmínka cíle – mřížka pochodu je Úloha 17). Test: `world/__tests__/placement*.test.ts`, `seat-placement.test.ts`, testy use-casů rozkazů.

- [ ] **Step 1: Testy:** pozvaný k pánovi u hranice dostane políčko uvnitř; svobodný bez jazykové skupiny u středu bit po bitu jako dnes (`placement-reference`); shluk odříznutého se přesune jen dovnitř se zachovanými polohami; ves syna ve směru za hranici – nejbližší políčko uvnitř do `WORLD.sonDryRings`, jinak tím směrem odejít nejde; výjezd, tažení, výprava a zásilka na mapu za hranicí odmítnuty; plný svět (malý poloměr v testu) – umístění skončí chybou; umístění daleko od hranice beze změny.
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`nice -n 19 npm run test`; `test:db`, mění-li se adaptér umístění).
- [ ] **Step 5: Mapa kódu** (`world.md` – Mřížka a umístění, Vstup nováčka; `journey.md` – cíl za hranicí), kontroly, commit `feat(game): sídla a pohyb jen uvnitř hranice světa`.

### Task 2: Trasa karavany – doména (Opus)

Rozhodnutí plánu 1–6, 21; Martin 14.–22. Po 2a. Čas mapy bere jako vstup (Úloha 4 ho spočítá). Otázka 1 (objížďka brány) – bez odpovědi doporučení (sousední brána).

**Files:**

- Create: `world/caravans/types.ts`, `world/caravans/graph.ts` (spojení uvnitř hranice, brány a hrany za hranicí ke sousední bráně – jednou na seed, mezipaměť), `world/caravans/route.ts`, `world/caravans/decide.ts`, `world/caravans/departures.ts`, `world/caravans/stream-fords.ts`, `world/caravans/index.ts`
- Modify: `village/rules/rules-merchants.ts` (nový export na konec – `CARAVANS = { perYear: 100 }`, markets.md – Mýto a cesty karavan; zbytek `CARAVANS` Úloha 3), `village/rules/rules-disasters.ts` (`FLOODED_FORDS.caravanStreams: true` – Martin 22.), `world/index.ts`
- Test: `world/caravans/__tests__/route.test.ts`, `decide.test.ts`, `departures.test.ts`, `stream-fords.test.ts`

**Interfaces:**

- Consumes: `borderGates`, `insideWorld` (2a), `trailEdgeExists`, `trailPath`, `trailNode` (síť jako `edgeOf` v `trail-detour.ts`), `trailFords` (Úloha 1), `deriveSeed`, `DAYS_PER_YEAR`, krajina mapy (výsledek `generateLandscape` – potoky a osa stezky).
- Produces:

```ts
// world/caravans/types.ts
/** Co svět ví o mapě se sídlem (z `settlement` a souhrnu vsí – Úloha 4); prázdná mapa chybí. */
export interface CaravanMapFacts {
  tollCoins: number; // 0 bez vybírající vsi (Rozhodnutí plánu 7)
  collectorVillageId: string | null;
  milliDays: number; // čas přejezdu (1000 = den, Rozhodnutí plánu 2)
  fordBridges: boolean; // všechny brody stezky na mapě (řeka i potok) mají stojící most
}
export interface CaravanWorldView {
  worldSeed: number;
  facts(cell: GridCell): CaravanMapFacts | null;
  knownToll(cell: GridCell): number; // paměť kupců (Martin 23.), neznámé 0
  dayCoins: number; // Rozhodnutí plánu 3
}
export interface CaravanDeparture {
  key: string; // `caravan:<rok>:<i>`
  day: number; // den vjezdu
  fromGate: number; // index `borderGates`
  toGate: number; // jiný než fromGate
}
export type CaravanLeg =
  | { kind: 'trail'; block: GridCell; dir: 'E' | 'N'; forward: boolean }
  | { kind: 'outside'; fromGate: number; toGate: number }; // ke sousední bráně (Rozhodnutí plánu 21)
export interface CaravanPlan {
  legs: readonly CaravanLeg[];
  milliDays: number;
  tollCoins: number;
  cost: number;
}
// world/caravans/departures.ts – Rozhodnutí plánu 1
export function caravanDepartures(worldSeed: number, year: number): readonly CaravanDeparture[];
// world/caravans/route.ts
/** Nejlevnější cesta z bodu (brána, nebo políčko na spojení se směrem jízdy) k výstupní bráně. */
export function planCaravanRoute(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  avoid?: { cell: GridCell; turnBack: boolean },
): CaravanPlan | null;
// world/caravans/decide.ts
export function decideAtToll(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  toll: number,
): 'pay' | 'turn';
export function decideAtFord(
  view: CaravanWorldView,
  at: CaravanPoint,
  toGate: number,
  openFrom: number,
  day: number,
): { wait: true } | { wait: false; plan: CaravanPlan };
// world/caravans/stream-fords.ts – Martin 22.
/** Body osy stezky kostry na mapě, kde přechází potok (z vygenerované krajiny mapy). */
export function trailStreamFords(landscape: Landscape, slice: SkeletonSlice): readonly number[];
```

- [ ] **Step 1: Testy** (umělý pohled bez sídel a se sídly, seedy 1–3): `caravanDepartures` – `CARAVANS.perYear` karavan, den 0–364, vstup ≠ výstup, týž seed a rok stejně, jiný rok jinak, každá brána za 10 let aspoň jednou vstupem; bez faktů vede cesta z brány do brány jen uvnitř hranice a `milliDays` = 1000 × počet map cesty; mýto rovné ceně objížďky → `pay`, o minci víc → `turn`; uprostřed spojení je cena otočení i s cestou zpět; mýto jiného hráče na objížďce se započte; mýto na vstupní nebo výstupní bráně → objížďka sousední branou (`outside`, `mapsToNext` dní), nikdy dál za hranicí; zatopený brod řeky i potoka – krátká voda `wait`, dlouhá objížďka `wait`, krátká objížďka a dlouhá voda objede, shoda `wait`; mapa s `fordBridges` zavřená není; `milliDays` 590 (vozová cesta) zkrátí cestu a volba trasy ho použije; `trailStreamFords` – mapa se stezkou přes potok vrátí bod, bez potoka `[]`; `FLOODED_FORDS.caravanStreams` je `true`.
- [ ] **Step 2: Spustit** `npx vitest run packages/game/src/domain/world/caravans --testTimeout=30000` – FAIL.
- [ ] **Step 3: Implementovat** – Dijkstra jako `shortestDetour` (lineární výběr minima, remízy podle klíče uzlu), uzly = uzly stezek uvnitř hranice + brány, cena hrany = Σ políček (`milliDays` ÷ 1000 × `dayCoins` + `knownToll`), bod na spojení jako dočasný uzel se dvěma hranami (dopředu a zpět), hrany `outside` jen z výchozí brány a do výstupní. Graf jednou na seed (mezipaměť jako `trailDetour`).
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`. Změřit čas `trailStreamFords` s generováním krajiny prázdné mapy (10 map se stezkou) – do STATE (vstup pro Úlohu 5).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – nový bod „Karavany kupců – trasa“; `village-disasters.md` – zavřené brody karavany i přes potok), kontroly, commit `feat(game): dálková trasa karavany mezi hraničními průsmyky`.

### Task 2c: Tok karavan (Opus)

Rozhodnutí plánu 22. Po 2. Vstup pro Úlohy 4b, 5 a 20.

**Files:**

- Create: `world/caravans/flow.ts`
- Modify: `world/skeleton/trail-detour.ts` (`withTrailDetour` – výřez sídla nese i `caravansPerYear` a `caravanDetourMaps`), `landscape/skeleton/types.ts` (`SkeletonSlice` – nepovinná pole), `world/caravans/index.ts`
- Test: `world/caravans/__tests__/flow.test.ts`, `world/skeleton/__tests__/trail-detour.test.ts`

**Interfaces – Produces:**

```ts
export interface CaravanFlowAt {
  caravansPerYear: number; // očekávaný počet karavan za rok
  detourMaps: number; // Σ objížděk těch karavan za rok v mapách (jejich mýto nejvýš)
}
/** Tok karavan bez mýt, povodní a vozových cest (Rozhodnutí plánu 22) – jednou na seed světa. */
export function caravanFlow(worldSeed: number): ReadonlyMap<string, CaravanFlowAt>; // klíč spojení
/** Tok mapy na spojení nebo brány; mapa mimo stezku nebo za hranicí null. */
export function cellCaravanFlow(worldSeed: number, cell: GridCell): CaravanFlowAt | null;
```

- [ ] **Step 1: Testy:** součet karavan přes brány = 2 × `CARAVANS.perYear`; tok vnitřní mapy = součet dvojic bran, jejichž nejlevnější cesta jí vede (proti pomalé referenční implementaci na malém poloměru); objížďka dvojice ≤ objížďka úseku (`trailDetour`) pro vnitřní spojení; konec stezky a spojení mimo nejlevnější cesty tok 0; objížďka brány přes sousední bránu; výsledek nezávisí na pořadí dotazů; výřez sídla s novými poli, výřez bez stezky beze změny, zlatý otisk kostry beze změny.
- [ ] **Step 2–4:** FAIL → implementovat (pro každou dvojici bran Dijkstra a pro každé spojení na její cestě Dijkstra bez něj – ≈ 435 dvojic × ≈ 10 spojení na grafu ≈ 100 uzlů) → PASS (`nice -n 19 npm run test`). **Změřit** na seedech 1, 2, 3, 500 001: čas výpočtu (cíl pod 2 s, jinak ohlásit), rozložení toku a objížďky na mapu – medián, 90. percentil, podíl map stezky s tokem 0, brány proti vnitřním průsmykům (`isPassSite`) proti brodům – do STATE a zprávy (do návrhu až Úloha 4b).
- [ ] **Step 5: Mapa kódu** (`world.md` – Kostra světa: Tok karavan; Objížďka úseku stezky – nová pole výřezu), kontroly, commit `feat(game): tok dálkových karavan přes mapy`.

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
  animals: 8, // tažná zvířata vozů (Martin 20.); markets.md – Karavana jí; dřív PREMIUM_VALUE.caravan
  perYear: 100, // z Úlohy 2 (Martin 19.; markets.md – Mýto a cesty karavan)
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

### Task 3b: Stezka kostry vyšlapaná (Sonnet)

Martin 21. (dřív Otázka 3 – „Žádné stávající vsi neexistují“): platí bez výjimky – svět začíná prázdný.

**Files:** Modify `village/trade/premium-route.ts` (`withSkeletonRoute` – nová ves dostane stezku kostry jako vyšlapanou cestu bez hatě a lávky; hráč ji smí vylepšit až na vozovou – Martin 7.). Převod stávajících vsí žádný – ostrý svět začíná prázdný, vývojové vsi zůstávají, jak jsou.

- [ ] **Step 1:** Test – nová ves na brodu i na stezce bez řeky má úseky stezky `trodden` (bez hatě a lávky); zlaté otisky vsí na stezce přepsat s doloženou příčinou (Martin 21.).
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`village-trade.md` – Stezka kostry), commit `fix(game): stezka kostry je vyšlapaná cesta`.

### Task 4: Fakta mapy pro karavany v souhrnu vsi (Sonnet)

Rozhodnutí plánu 2; Martin 7., 8. a 20. (karavana s vozy – `cartRoadSpeed`).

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
caravanFacts?: { milliDays: number; fordBridges: boolean }; // fordBridges vždy false do Úlohy 10 – pak všechny brody osy stezky (řeka i potok) se stojícím mostem
```

- [ ] **Step 1: Testy:** ves s vyšlapanou stezkou kostry 1000; celá vozová cesta – vozy 1000 × 1,3 ÷ 2,2 = 591, pěší 1000 × 1,5 ÷ 1,7 = 882; půlka vozová – mezi; mokřina na ose – vozová rychlejší než upravená (hať); upravená stezka ze založení (dnešní vsi) – vozy 722; ves bez stezky null a souhrn bez pole (souhrn zlatých vsí beze změny).
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`test:db` – souhrn ukládá adaptér).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – Karavany kupců – čas přejezdu; `worker.md` – Souhrn vsi), kontroly, commit `feat(game): čas přejezdu stezky v souhrnu vsi`.

### Task 4b: Kalibrace obchodu – tok karavan (Opus)

premium-landscapes.md – Kalibrace (Obchod, Dálkové karavany – 4. 12. 2026, Nejistá čísla 5 a 6); Rozhodnutí plánu 22. Po 2c a 3, po sloučení rudy (`premium/value.ts`). Otázka 5 nic neblokuje – úloha jen měří.

**Files:** Modify `landscape/premium/value.ts` (`mapValue.trade` z `caravanDetourMaps` výřezu; `ASSET_VALUE.trail` – obchodní stezka nivy a meandru z toku jejího místa), `packages/game/scripts/measure-premium-value.ts` (místa jako hra – `worldSeatSlot` uvnitř hranice, brány zvlášť), zlaté otisky prémiových krajin se stezkou (přepsat s doloženou příčinou – Martin 14.–19.), `docs/design/premium-landscapes.md` (Kalibrace – odstavec „Změřeno – obchod z toku karavan“, návrh Clauda).

- [ ] **Step 1: Testy:** `mapValue.trade` = `caravanDetourMaps × daysPerCell × CARAVAN_DAY_KG × (1 − fordClosedShare)`; výřez bez `caravanDetourMaps` (uložená vývojová sídla s jen `trailDetourMaps`) počítá jako dřív (`passesPerYear × trailDetourMaps`) – krajina uložených sídel beze změny; mapa bez stezky 0.
- [ ] **Step 2: Implementovat** – FAIL → PASS; zlaté otisky prémiových krajin se stezkou přepsat jen s doloženou příčinou (jiný obchod → jiné dorovnání assety), ostatní otisky beze změny.
- [ ] **Step 3: Přeměřit 48 map na typ** (`measure-premium-value.ts 48`, seed světa 500 001 – místa uvnitř hranice): obchod a celkem před dorovnáním, assety, co chybí do cíle – průsmyk uvnitř, **průsmyk na bráně** (všechny brány seedu, ≈ 30), niva a Skalní meandr se stezkou, soutok; cíl (medián nivy bez assetů – 25 700) přepočítat, starý i nový do tabulky. Tabulka do premium-landscapes.md – Kalibrace (staré tabulky přeškrtnout, ne mazat).
- [ ] **Step 4: Hraniční průsmyk jen změřit** – nic nevyrovnávat ani nepřidávat pravidlo; vyjde-li nad cíl (bez assetů a ještě víc), zapsat o kolik jako Otázku 5 pro Martina. Generátor jinak beze změny.
- [ ] **Step 5:** Kontroly (s `test:slow` – pásma prémií), mapa kódu (`landscape.md` – prémiové krajiny, hodnota mapy), commit `feat(landscape): obchod v hodnotě mapy z toku dálkových karavan`.

### Task 5: Svět karavan – stav, krok a schránka (Opus)

Rozhodnutí plánu 1, 4–7, 9–11, 21–23; Martin 22.–24. (brody přes potok, paměť mýta sdílejí všichni kupci, vybírá nejstarší živá ves). Po 2c a 4.

**Files:**

- Create: `packages/db/src/schema/merchant-caravan.ts` (`merchant_caravan` – `key` text PK, `body` jsonb; `caravan_world` – jeden řádek `day`, `started_day`; `caravan_toll` – políčko, `coins`, `seen_day`), migrace, `packages/db/src/adapters/caravan-repository.ts`, `application/caravans.ts` (port `CaravanRepository`), `application/step-caravans.ts`
- Modify: `application/index.ts`, `packages/server/src/game-deps.ts` (`createGameDeps`), `packages/server/src/landscape-cache.ts` / `campaign-cells.ts` (krajina mapy pro brody přes potok – port), `apps/worker/src/loop.ts` (`runWorldTasks` – krok karavan mezi koly), `village/core/inbox.ts` (typy událostí `merchants-arrive`, `toll-paid`, `caravan-turned` – jen tělo, použití Úloha 6)
- Test: `application/__tests__/step-caravans.test.ts` (in-memory port), `packages/db/src/adapters/__tests__/caravan-repository.db.test.ts`

**Interfaces:**

```ts
export interface MerchantCaravan {
  key: string; // `caravan:<rok vjezdu>:<i>` (Rozhodnutí plánu 1) – klíč návštěvníka trhu
  fromGate: number;
  toGate: number; // výstupní brána (index `borderGates`)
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
/** Krajina mapy pro brody přes potok (Martin 22.): sídlo – seed a výřez sídla, prázdná mapa –
 * krajina políčka světa (`cachedLandscapes`); volá se jen pro mapu na trase v den stojící vody. */
export type CellLandscapeLookup = (
  cell: GridCell,
) => Promise<{ landscape: Landscape; slice: SkeletonSlice }>;
/** Krok světa karavan do dneška: odjezdy z `caravanDepartures`, pohyb po dnech, mýto a brody, zápisy do schránek. */
export async function stepCaravans(
  deps: StepCaravansDeps,
  today: number,
): Promise<StepCaravansResult>;
```

- Fakta map: všechna sídla uvnitř hranice na stezce (`settlement` – `toll_coins`, `weather_seed`, majitel), souhrny vsí map (`digestsOf` – `caravanFacts`, nejstarší živá ves = vybírající). Mapa bez sídla: `cellWeatherSeed`.
- Brody: řeka z `trailFords`, potok z `trailStreamFords` přes `CellLandscapeLookup` – jen když na mapě ten den stojí voda (`fordsClosedOn`), výsledek v mezipaměti po políčku (sídlo s mostem podle `fordBridges`).
- Zápis do schránky jen vsi na mapě, kam karavana ten den vjede: `merchants-arrive` (klíč, dny do další vsi na plánu – pro jídlo), vybírající vsi `toll-paid { coins, key }` / `caravan-turned { coins, key }`; `ref` `caravan:<klíč>:<x>,<y>:<druh>` – opakovaný krok nic nezdvojí. Výjezd výstupní branou = `gone`.

- [ ] **Step 1: Testy:** svět bez mýta, povodní a faktů – každá karavana roku jede cestou své dvojice bran z `caravanFlow` a zápisy `merchants-arrive` dostanou právě vsi na ní v den vjezdu + součet dní map (seedy 1–3, rok); karavana přes Nový rok dojede s klíčem roku vjezdu; mýto pod objížďkou – `toll-paid` jednou, karavana jede dál; nad – `caravan-turned`, paměť mýta, příští karavana, jejíž cesta mapou vede, jede objížďkou bez zápisu na mapě s mýtem; mýto na bráně – sousední brána; povodeň na brodu řeky i potoka – čekání posune příjezdy dál po trase o dny vody; krajina prázdné mapy se generuje jen v den vody na trase a pro políčko jen jednou (počítadlo portu); krok po dnech = jeden krok přes 30 dní (tytéž zápisy a stav); opakovaný krok nic nezdvojí; nové sídlo dostane kupce od první karavany, která po jeho založení mapou projede. DB: transakce `saveDay`, souběh dvou kroků (zámek řádku `caravan_world`).
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`test:db`).
- [ ] **Step 5: Změřit čas** (seed 500 001, rok): krok dne bez povodně (cíl pod 1 s), den s povodní na trase – generování krajiny prázdné mapy (≈ desetiny sekundy na mapu?), počet generovaných map za rok a karavan na cestě naráz – do STATE a zprávy; nad 5 s na den ohlásit (návrh: mezipaměť brodů potoka v DB).
- [ ] **Step 6: Mapa kódu** (`village-trade.md` – Karavany kupců – svět; `worker.md` – Soubory, krok karavan), kontroly, commit `feat(game): svět dálkových karavan kupců`.

### Task 6: Ves – kupci jen z karavan, mýto a jídlo (Opus)

Rozhodnutí plánu 5, 8, 11, 23. Až po Úloze 9 vína a po 5. Tady se mění zdroj kupců ve vsích – **kupci jen z karavan, které vsí projedou** (Martin 15. – „budou se zastavovat v každé vsi na trase“).

**Files:** Modify `village/trade/merchants.ts` (`merchantsArrive` – od `merchantsFromInbox` jen ze schránky, jízdní řád spojení `merchantVisits` jen pro dny před převodem), `village/core/inbox.ts` (použití `merchants-arrive`, `toll-paid`, `caravan-turned`), `village/core/migrations.ts` (převod načtení `merchant-caravans`), `village/types/types-state.ts` (`merchantsFromInbox?`, `toll?: { year: number; coins: number; paid: number; turned: number }`), `village/types/types-market.ts` (`MarketVisitor.foodDays?`), `village/trade/market.ts` (poptávka kupce po obilí a seně), `village/types/types-chronicle.ts` (`toll-paid` první v roce, `caravan-turned` první v roce), `application/update-village.ts` (port `caravanStartDay`), `application/__tests__/market-world.ts` (in-memory svět karavan pro testy kupců).

- **Dopad na vsi** (Rozhodnutí plánu 23 – zapsat do `village-trade.md` a markets.md v Úloze 22): dnes stojí kupci v každé vsi u stezky 4× ročně; nově jen tolikrát, kolik karavan mapou projede (tok z Úlohy 2c) – vsi na hlavních trasách častěji, **ves na vedlejší stezce (konec stezky, spojení, kudy žádná nejlevnější cesta mezi branami nevede) skoro nikdy**: med, vosk, kožešiny, zlato, víno, otroky ani objednanou zbroj tam kupcům neprodá a nekoupí. Nic se nevyrovnává.

- [ ] **Step 1: Testy:** ves bez `merchantsFromInbox` = dnes (zlatý otisk, `market-merchants-years`); ves s převodem dostane kupce jen v dny zápisů schránky – testy kupců tří let (`market-merchants-years`, `market-slaves-years`, `gold`) s in-memory světem karavan dostanou nová očekávaná čísla s doloženou příčinou (kolik karavan vsí projelo proti 12 průjezdům jízdního řádu); ves na spojení mimo nejlevnější cesty kupce nemá; `toll-paid` přidá `coins` a `toll.paid`; kupec chce obilí `CARAVANS.people × FOOD_NEED_KG_PER_YEAR.adult ÷ 365 × foodDays` a seno `animals × HAY.dailyKg.ox × foodDays` (kup měšcem bez dna, mince vzniknou); převod je idempotentní a ves pozadu dostane kupce přes den převodu právě jednou; dopočet po kouscích přes příjezd = vcelku.
- [ ] **Step 2–4:** FAIL → implementovat → PASS (`test:slow`, `test:db`).
- [ ] **Step 5: Mapa kódu** (`village-trade.md` – Cizí kupci ve vsi – kupci jen z karavan, dopad; Mýto), kontroly, commit `feat(game): kupci jen z dálkových karavan, mýto a jídlo karavany`.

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

**Files:** Create `village/bridges/bridge.ts` (`villageBridges`, `standingBridges`, `bridgeCost`, `finishBridge`); Modify `buildings/build-intent.ts` (`BridgeIntent` – důvod „Zatím neznámé.“ podle roku novinky vsi), `core/actions.ts`, `core/simulate-build.ts` (práce a klády po metru), `buildings/cancel-construction.ts`, `buildings/structure-use.ts`, `buildings/demolition.ts` (Strhnout – `teardownManDaysPerM`, klády zpět ne, `gone: 'torn'`), `core/labor-report.ts` (`LaborActivity 'bridge-build'`), `core/digest.ts` (`caravanFacts.fordBridges`), `application/place-bridge.ts`, `application/rights.ts`, `application/index.ts`, server action `placeBridge` (`apps/web/app/game/actions/village.ts`, `lib/village.ts`).

- [ ] **Step 1:** Testy – ves bez novinky má tlačítko zašedlé, se znalostí `woodenBridge` staví; dokončený most v `bridges`; zrušení stavby vrátí, co vracejí ostatní; stržení; souhrn `fordBridges` jen když mají most všechny brody osy stezky kostry na mapě (řeka i potok – Martin 22.); use-case `placeBridge` (cizí ves `FORBIDDEN`).
- [ ] **Step 2:** Kontroly (s `test:slow`, `test:db`), mapa kódu (`village-bridges.md` – Stavba), commit `feat(game): stavba a stržení dřevěného mostu`.

### Task 11: Most v síti pěšin, vozů a vozové cesty (Opus)

Rozhodnutí plánu 14. Ves bez mostu bit po bitu jako dnes.

**Files:** Create `village/paths/bridge-terrain.ts` (`withBridges(terrain, bridges)` – pás mostu průchozí jako vozová cesta, vzor `withTerrainEdits`); Modify `paths/terrain.ts`, `paths/network-types.ts` (`PathVillage.bridges?`), `paths/network-*.ts` (klíče `pathNetworkKey`, `cartGridKey`, `routeMapKey`, `walkDistanceKey` jen ve vsi s mostem), `paths/cart.ts` (`cartObstacleMask` – most), `paths/wagon-route.ts` (vozová cesta smí přes most), `paths/walking.ts`, `eslint.config.mjs`.

- [ ] **Step 1: Testy:** cíl za řekou bez brodu je bez mostu mimo souvislou oblast, s mostem dosažitelný (chůze, vůz, vozová cesta); rozestavěný a stržený most nepřevede; most vedle brodu trasy nezmění, když nic neušetří (shoda → brod); zlaté otisky vsí bez mostu (spočítané starým kódem z `git archive HEAD` jako ve víně – Úloha 6).
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`village-roads.md` – Most v síti, `village-bridges.md`), commit `feat(game): most v síti pěšin a vozů`.

### Task 12: Povodeň ve vsi – zavřené brody a stržený most (Opus)

Rozhodnutí plánu 15, 18. Martin 25. – lávka a hať za povodně pod vodou jako brod (`FLOODED_FORDS.footbridges: true` už z Úlohy 1).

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

Rozhodnutí plánu 16, 18. Otázky 3 (tempo podle stupně cesty) a 4 (strhnout v boji) – bez odpovědi beze změny tempa a jen ves.

**Files:** Modify `war/march-grid.ts` (`MARCH_BRIDGE`, `marchGrid(…, { day, closedGates, fordsClosed })`, `MARCH_GRID_VERSION` 3), `war/march-terrain.ts`, `war/campaign.ts` (rozkaz „Zapálit most“ – `BattleBreach` s cílem most, hlídá `WAR.bridge.guardM`), `war/battle.ts`, `war/raid-apply.ts` (`bridgesBurned` → `gone: 'burned'`), `war/rules-war.ts` (`WAR.bridge = { guardM: 30, burnHours: 8 }` – návrh Clauda jako palisáda ohněm), `application/step-campaigns.ts` a `step-journeys.ts` (povodeň mapy – `weather_seed` sídla nebo `cellWeatherSeed`), `apps/web/lib/scene/march-cursor.ts` (kurzor zákazu na zatopeném brodu).

- [ ] **Step 1: Testy:** vojsko přejde řeku bez brodu po mostě, zatopeným brodem ne (objede jiným brodem na mapě, nebo stojí – „Má zůstat stát“); útočník most bez obránců zapálí, s obráncem do 30 m ne; kamenný zapálit nejde; mapa bez mostu a bez povodně – otisky `march.test.ts` beze změny; po kouscích tažení přes zapálení = vcelku.
- [ ] **Step 2:** Kontroly (s `test:slow`), mapa kódu (`war.md` – Mřížka pochodu, Průlomy; `journey.md`; `village-bridges.md` – Válka), commit `feat(game): most a zatopené brody ve válce a na výjezdu`.

### Task 18: Výpravy a zásilky mezi mapami za povodně (Opus)

Martin 5. Otázka 2 – bez odpovědi čekají.

**Files:** Create `world/route-floods.ts` (`floodWaitDays(view, cells, departDay)` – políčka cesty, kde trasa přechází řeku kostry, zavřená v den průchodu bez mostu přes řeku → dny čekání do `fordsOpenFrom`); Modify `village/trade/market-trip.ts`, `village/trade/villager-trips.ts`, `vassalage/shipment.ts` (vstup `waitDays` tam a zpět – počítá use-case), `application/nearby.ts`, `application/market.ts`, `application/shipments.ts`.

- [ ] **Step 1:** Testy – výprava přes mapu s povodní na řece čeká a vrátí se později; s mostem ne; bez řeky beze změny (testy trhu a zásilek bit po bitu); vstup bez `waitDays` = dnes.
- [ ] **Step 2:** Kontroly (s `test:db`), mapa kódu (`village-trade.md` – Výprava na trh, `vassalage.md` – zásilky), commit `feat(game): výpravy a zásilky čekají u zatopeného brodu`.

### Task 19: E2e – most a mýto (Sonnet)

**Files:** Create `apps/web/e2e/bridges.spec.ts` (ves na brodu přes dev mód, skok v čase za rok novinky, most přes potok zkratkou, skok v čase – hotový, panel mostu; bez novinky zašedlé „Zatím neznámé.“), `apps/web/e2e/toll.spec.ts` (ves na stezce, panel stezky, mýto +/−, čísla roku).

- [ ] **Step 1:** `pgrep -f "[p]laywright test"` nic; `npm run test:e2e -- bridges.spec.ts toll.spec.ts` – PASS.
- [ ] **Step 2:** Mapa kódu (`web-ui.md` – e2e), commit `test(e2e): most a mýto`.

### Task 20: Měření a kalibrace mýta (Opus)

premium-landscapes.md – Kalibrace (Obchod, Nejistá čísla 5 a 6).

**Files:** Create `packages/game/scripts/measure-caravans.ts` (in-memory svět karavan, celý svět uvnitř hranice, seedy 1–3 a 20270101, dva roky s povodněmi prázdných map).

- Změřit: karavany na spojení a na ves za rok (průměr, 10.–90. percentil, podíl vsí na stezce bez kupců) proti dřívějším `MERCHANTS.passesPerYear` 4; zpoždění povodněmi na brodech řeky i potoka (podíl karavan, dny); **nejvyšší mýto, které karavany zaplatí** na branách, průsmycích uvnitř (`isPassSite`), brodech nivy a meandru, v mincích a v kg obilí (× 90) za rok – proti `mapValue.trade` téhož políčka; vliv vozové cesty (celá mapa vozová) na nejvyšší mýto sousedů.
- [ ] **Step 1:** Skript a běh (`npx tsx …`), výsledek tabulkou do `docs/design/premium-landscapes.md` – Kalibrace, nový odstavec „Změřeno – mýto karavan“ (návrh Clauda); generátor se nemění – rozdíl nad 10 % jen jako otázka pro Martina.
- [ ] **Step 2:** Commit `docs(premium): změřené mýto karavan proti hodnotě map`.

### Task 21: Ověření – dvě vsi na stezce dva roky (Opus)

**Files:** Create `application/__tests__/caravans-years.test.ts` (pomalý – `packages/game/slow-tests.ts`).

- Ves T na brodu s mýtem 3 mince a mostem (po roce), ves S na téže trase karavan (spojení, kudy vede cesta aspoň jedné dvojice bran) bez mýta, ves V na vedlejší stezce, in-memory svět karavan a schránky, pošta po každém dni, vynucená povodeň v prvním roce. Tvrdí: mince světa se mění jen kupci a mýtem T; ves V kupce skoro nemá (tolik, kolik jí dá tok); karavany nad mýtem se otáčejí, pod ním platí; v povodeň stojí brod, s mostem ne; žádné `NaN`, záporná zásoba ani smrt hladem; dopočet obou vsí po 90 dnech = vcelku; krok karavan po dnech = najednou.
- [ ] **Step 1:** Test – PASS (`nice -n 19 npm run test:slow`); výsledek (příjem mýta, otočení, zpoždění) do `docs/design/markets.md` – Co se ověří; commit `test(game): dva roky karavan, mýta a mostu`.

### Task 22: Návrhy, celé e2e a dokumenty (Sonnet)

**Files:** `docs/design/bridges.md` (stav „ve hře“, Rozhodnutí plánu 12–18 jako návrh Clauda), `docs/design/markets.md` (Mýto a cesty karavan – Rozhodnutí plánu 1–11 a 19–25, dálkové karavany z brány do brány a kupci jen z karavan; Pravidla bod 6 – kupec je karavana), `docs/design/world-skeleton.md` a `newcomers.md` (hranice a umístění – kontrola proti hotovému kódu), `docs/design/premium-landscapes.md` (Obchod – karavana podle rychlostí ve vsi), `docs/design/roads.md` (vozová cesta zrychlí karavany – Martin 4. 12.), `docs/design/disasters.md` (zavřené brody, most), `docs/design/war.md` (most), `docs/design/boats.md` (člun pod mostem), kontrola `docs/code/*`.

- [ ] **Step 1:** Dokumenty; `grep -rnP 'koordinátor|\x{2014}' docs/design/bridges.md docs/design/markets.md` nic.
- [ ] **Step 2:** Celé e2e (`npm run test:e2e`, sériově) a všechny kontroly; commit `docs: mosty, mýto a karavany ve hře`.

## Oznámit Martinovi (návrhy Clauda, které mění pravidla)

1. Karavana zaplatí mýto i uprostřed spojení – když už k mapě dojela, je cesta zpět dražší, takže zaplatí víc než karavana, která o mýtu ví předem z uzlu (Rozhodnutí plánu 5). Další karavany už se rozhodují v uzlu.
2. Mince z mýta vznikají (kupci mají měšec bez dna) – vysoké mýto zvedne cenovou hladinu trhu vsi jako dnes mince od kupců.
3. Kupci na trhu kupují i obilí a seno na cestu do další vsi (Rozhodnutí plánu 8) – ves u stezky prodá víc obilí.
4. Brod zavřený i ve vsi v ochraně prvních 5 let (voda je, škody ne), most ale v ochraně povodeň nestrhne.
5. Most jen jedním klikem kolmo k toku (± 15°), délka podle šířky vody; obránce ho strhne prací vsi předem, ne v boji.
6. Mapa bez sídla má povodně z odvozeného seedu – brody tam stojí stejně jako na mapě hráče.
7. **Kupci jen z karavan** (Rozhodnutí plánu 23): ves na vedlejší stezce, kudy žádná nejlevnější cesta mezi branami nevede, kupce skoro neuvidí – med, vosk, kožešiny, zlato, víno a otroky jim neprodá; vsi na hlavních trasách je uvidí častěji než dnešních 4× ročně. Nic se nevyrovnává.
8. **Hranice je kruh** `x² + y² ≤ 100²` kolem políčka 0,0 (Rozhodnutí plánu 19); spojení, které hranici přejde jen ohybem, bránu nemá; brána, která by padla na brod, se posune dovnitř na políčko bez řeky (průsmyk má jen stezku).
9. **Na bráně smí sídlo s průsmykem bez meze objížďky** – průsmyky uvnitř dál jen na stezce s objížďkou aspoň 100 map (Rozhodnutí plánu 20).
10. **Za hranici nikdo nedojde** – pochod, výjezd, výprava, zásilka, odchod syna ani stěhování (Rozhodnutí plánu 24); kostra za hranicí existuje jen kvůli navázání řek a stezek; plný svět uvnitř ohlásíme.
11. **Obchod v hodnotě mapy z toku karavan** (Rozhodnutí plánu 22, Úloha 4b): průsmyky a brody na hlavních trasách dostanou méně assetů, na vedlejších víc; uložená vývojová sídla beze změny.

## Otázky pro Martina (seřazené)

Každá jednou zprávou, po jedné. U každé: kterou úlohu blokuje a co platí bez odpovědi.

**Rozhodnuté 4. 12. 2026** (dřívější číslování, Martinova rozhodnutí 14–25): 1 – karavany dálkově z cizích zemí branami na hranici světa (14.–19.; „Dálkově přes mnoho úseků“, „Zatím a“); 2 – s vozy (20.; „Vozy“); 3 – nová ves vyšlapanou cestou, bez výjimky (21.; „Žádné stávající vsi neexistují“); 4 – kupci si mýto předávají, změnu pozná první karavana na místě (23.; „Ano“); 5 – mýto vybírá nejstarší živá ves, mapa bez živé vsi zdarma (24.; „Ano“); 6 – za povodně se karavaně zavřou všechny brody, i přes potok (22.); 7 – lávka a hať za povodně pod vodou jako brod (25.; „Ano“). Zbylé otázky jsou přečíslované od 1.

1. ~~**Co udělá karavana, které je mýto na hraničním průsmyku drahé?**~~ **Rozhodnuto** (Martin 4. 12. 2026 „Ano“ – vjede sousedním hraničním průsmykem; 11. 12. 2026 vjezd jen obydleným průsmykem – markets.md). Příklad: tvoje ves stojí na průsmyku na hranici, kudy karavany vjíždějí do světa, a nastavíš mýto 50 mincí. Uvnitř světa by karavana mýto objela jinou stezkou, za tímhle průsmykem je ale cizí země. **Doporučení: vrátí se a vjede (vyjede) sousedním hraničním průsmykem – cesta za hranicí podél ní se počítá jako vyšlapaná cesta, den na mapu (sousední průsmyky bývají ≈ 20 map od sebe – změří Úloha 2a); mýto průsmyku pak smí být nejvýš cena téhle cesty.** Druhá možnost: objížďka žádná – karavana zaplatí cokoli a mýto na bráně nemá mez. Blokuje Úlohy 2 a 2c (bez odpovědi doporučení).
2. ~~**Čeká výprava na trh u zatopené řeky?**~~ **Naprogramováno podle doporučení** (počká, přes most projde – village-bridges.md, Výpravy a zásilky mezi mapami). Příklad: výprava jde přes 3 mapy, na druhé teče řeka a ten den je povodeň. **Doporučení: počká, až voda opadne (nejvýš 3 dny), jinou cestu nehledá; přes most projde.** Blokuje Úlohu 18.
3. ~~**Jde vojsko a vojvoda na výjezdu po lepší cestě rychleji?**~~ **Naprogramováno podle doporučení** (po cestě podle mřížky × 1,5–1,7 – journey.md, Tempo). Dnes jde vojsko po jakékoli cestě 1,5× rychleji než loukou, bez ohledu na to, jestli je vyšlapaná, nebo vozová. Výpravy a zásilky mezi mapami jdou po dnech na mapu a stezkou nejdou. **Doporučení: vojsko a výjezd podle druhu cesty jako lidé ve vsi (vyšlapaná 1,5, upravená a vozová 1,7); výpravy a zásilky beze změny.** Blokuje jen rozšíření Úlohy 17 (bez odpovědi tempo beze změny).
4. ~~**Strhne obránce most i během boje?**~~ **Rozhodnuto** (Martin 11. 12. 2026: „obránce může zadat útok na most kdykoli, stejně jako útočník“ – bridges.md, Rozhodnutí 16). Příklad: nepřítel stojí na druhém břehu a tvoji muži jsou u mostu. **Doporučení: zatím jen ves prací předem (příkaz Strhnout); v boji most jen brání.** Blokuje jen rozšíření Úlohy 17.
5. ~~**Má hraniční průsmyk vyjít cennější než ostatní mapy?**~~ **Rozhodnuto** (Martin 11. 12. 2026: všechny 4 typy prémiových krajin rovnocenné). Zeptat se až nad změřenou tabulkou Úlohy 4b. Příklad: hraničním průsmykem projede každá karavana, která tou branou vjíždí nebo vyjíždí; když vyjde výrazně nad cíl (bez assetů a ještě o tuny obilí ročně víc), je to nejcennější místo světa. **Doporučení: rozhodnout nad čísly; do té doby nic nevyrovnávat** – dorovnání assety dá mapě s velkým obchodem méně assetů, nad cílem žádné, ubrat nic neumí. Neblokuje nic.

## Rizika plánu

- **Svět karavan je nový proces světa** (krok workeru, tabulky, schránka) – souběh s dopočtem vsí hlídá schránka (posun na `last_day + 1`, verze vsi); test souběhu web × worker (`web-worker-race.db.test.ts`) rozšířit o krok karavan v Úloze 5.
- **Úloha 6 přepíná zdroj kupců** – kupci přijedou jinak často a v jiné dny než podle jízdního řádu; testy kupců tří let dostanou nová čísla, každý rozdíl doložit tokem karavan (kolik jich vsí projelo). Bez převodu ves bit po bitu jako dnes – když ne, chyba je v převodu.
- **Hranice je „zatím“** (Martin 4. 12. 2026) – posune-li se později, brány uvnitř přestanou být branou (sídlo si typ i krajinu nechá, obchod přes ni klesne) a uložené výřezy nesou starý tok; to je nové rozhodnutí, ne převod.
- **Úloha 4b mění generátor** (hodnota obchodu, cíl dorovnání) – přepíše zlaté otisky prémiových krajin se stezkou; jen před spuštěním a s doloženou příčinou.
- **Zavřené brody ve vsi** mění trasy a práci vsí s počasím (Vlkov má `weatherSeed`) – zlaté otisky to nechytí (zlaté vsi počasí nemají); přepočet Vlkova se nespouští, ověří se deníkem vsí ze hry.
- **Mince z mýta** zvednou hladinu cen ve vsi s vysokým mýtem – hodnota mýta v obilí je pak nižší než nominální (Úloha 20 to změří).
- **`MARCH_GRID_VERSION` 3** – uložené mřížky a paměti tažení se přepočítají; rozběhnutá tažení přes převod ověřit testem po kouscích.
- **Svět karavan** je celý svět uvnitř hranice (≈ 100 uzlů, ≈ 30 bran): ≈ 100 karavan ročně, cesta ≈ 100–250 dní – na cestě naráz ≈ 30–70; posun o den je levný, Dijkstra jen při rozhodnutí (mýto, brod), tok jednou na seed světa. Drahé je jen generování krajiny prázdné mapy pro brod přes potok (≈ desetiny sekundy) – líně, jen v den stojící vody na trase, s mezipamětí (Úloha 5 měří).
