# Popis světa – implementační plán

> **Stav 11. 12. 2026 (audit proti kódu):** všechny úlohy jsou ve hře; nezaškrtnutá políčka níž jen nikdo neodškrtl.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kostra světa dostane dvě podoby (Martin 4. 12. 2026): **grafickou mapu celého světa** jen pro účty ve vývojovém módu (ladění – řeky, stezky, brody, průsmyky na hranici, sídla hráčů i NPC, karavany, mýto, znalost vybraného rodu) a **slovní popis** pro hráče. Hráč mapu nevidí; v liště vedle Kroniky má druhou ikonu (svitek s větrnou růžicí) a po kliknutí čte, co jeho rod o světě ví – po směrech, ve dnech cesty a podle orientačních bodů („**Na sever:** Den cesty po stezce leží ves Hrušov, vládne jí Bořivoj. Za ní stezka přechází řeku brodem. **Proti proudu řeky:** Dva dny cesty… Dál jsme nebyli. **Na jih:** Les a kopce, nikdo z nás tam nebyl.“). Rod ví o světě z vlastních cest, z okolí svých vsí a z vyprávění kupců; co jednou zjistí, ví dál, i když to mezitím zastará. Odchod syna na novou mapu zůstává beze změny (místo se vybere samo co nejblíž).

**Architecture:**

- **Zpráva o mapě** (`CellReport`, `domain/world/description/report.ts`) – co rod ví o jednom políčku světa: den zprávy, zdroj (`travel` – vlastní cesty, `near` – okolí, `merchants` – kupci), snímek sídla v ten den (vsi – jméno, opuštěná; rod a jméno jeho hlavy) nebo „nikdo tu nebydlí“, volitelně ráz krajiny. **Kostru zpráva nenese** – řeky, stezky, brody, rozcestí a průsmyky jsou čistá funkce seedu světa a políčka (`skeletonSlice`, `trailSides`, `isBorderGate`), server je dopočítá pro každé známé políčko. Sloučení zpráv je čistá funkce (novější den vyhraje), idempotentní a nezávislá na pořadí – jako `mergeKnowledge`.
- **Úložiště** `house_world_report` (řádek na rod × políčko, port `WorldReportRepository`, adaptér jen mapuje data, sloučení v jedné transakci jako `knowledge-repository.ts`). Znalost map pro scénu (`house_knowledge`, `SeenCell`) se nemění – zprávy jsou hrubší a vedle ní.
- **Kdo zprávy píše** (jen use-casy): doručení znalosti výjezdu a tažení (`deliverOutbox`), odeslání výpravy na trh a zásilky (`sendMarketExpedition`, `sendShipment` – políčka cesty k cíli), zastávka karavany ve vsi (`stepCaravans` – všechny mapy plánu karavany) a otevření popisu (okolí – mapy živých vsí rodu a jejich 8 sousedů, dnešní den).
- **Popis** (`describeWorld`, `domain/world/description/describe.ts`) – čistá funkce: z políčka zobrazené vsi projde známá políčka po stezkách (podle strany, kudy stezka mapu opouští, na rozcestí se větví), po řece proti proudu a po proudu a zbylá známá místa rozdělí do čtyř stran; vrátí strukturu (úseky, cesty, položky se dny cesty a zdrojem), ne text. **Text skládá web** (`apps/web/lib/world-description-text.ts`) jako kroniku (`chronicleText`).
- **Rozhraní:** ikona v liště vpravo od Kroniky, panel jako Kronika (`Dialog`), data na vyžádání server action – slovní popis je výjimka z 0 A.D. (Martin ho chtěl). **Grafická mapa** je stránka `/game/world-map` jen pro účet s `devMode` (jinak 404), odkaz z Vývojářského menu; navazuje na `/dev/skeleton` (ta zůstává, v produkci neexistuje).
- **Stav vsi se nemění** – simulace o popisu světa nic neví, zlaté otisky vsí, krajiny i kostry zůstávají.

**Tech Stack:** TypeScript 6 (strict), `packages/game` (doména, use-casy, Vitest), `packages/db` (Drizzle, migrace, adaptéry), `packages/server`, `apps/worker`, `apps/web` (Next.js 16, React 19, SVG pro mapu světa), Playwright, Blender (ikona).

**Spec:**

- `docs/design/world-description.md` – závazný (Martin 4. 12. 2026): Zadání, Pravidla, Rozhodnutí.
- `docs/design/world-skeleton.md` (Řeky, Stezky – síť uzlů, Hranice světa), `docs/design/markets.md` (Mýto a cesty karavan, Dálkové karavany), `docs/design/lord-control.md` (Co vojvoda vidí, Co hráč vidí), `docs/design/newcomers.md` (odříznutá krajina), `docs/design/vision.md`.
- Mapa kódu: `docs/code/world.md` (Kostra světa – Výřez, Stezky, Zastávky stezky, Hranice a brány, Tok karavan, Místa; Rod; Adresář rodů – Co je veřejné; Ves syna), `docs/code/journey.md` (Objevování, Znalost rodu, Známá mapa), `docs/code/village-trade.md` (Karavany kupců – trasa a svět, Přehled vsí, Okolí vsi, Výprava na trh), `docs/code/vassalage.md` (zásilky), `docs/code/accounts.md` (Vývojový režim), `docs/code/web-ui.md` (Panel Kronika, Zkratky panelů), `docs/code/worker.md` (`runWorldTasks`).

## Global Constraints

- **Předpoklad a ověření jmen:** před každou úlohou ověř (`grep -rnw <jméno> packages apps --include='*.ts' --include='*.tsx'`, bez `node_modules` a `.next`): `skeletonSlice`, `createSkeletonCache`, `trailSides`, `trailPath`, `drainTarget`, `upstreamSize`, `riverWidthM`, `riverCrossings`, `seatSlot`, `borderGates`, `isBorderGate`, `insideWorld`, `caravanFlow`, `caravanPlanCells`, `caravanPointCell`, `cellDistance`, `ringCells`, `mergeKnowledge`, `deliverOutbox`, `knownCellsOf`, `sendMarketExpedition`, `sendShipment`, `stepToward`, `riverPath`, `holderAt`, `listActive`, `stampsOf`, `entriesOf`, `publicHouseOf`, `campaignCells`, `emptyCellLandscape`, `SURFACE_CODES`, `chroniclePage`, `getChronicle`, `useChronicle`, `PANEL_HOTKEYS`, `DevMenuPanel`. Chybí-li jméno, úloha se zastaví a ohlásí to (nic se nevymýšlí náhradou).
- **Souběh s karavanami a mosty** (plán `2026-12-04-bridges-toll-caravans.md` – dnes běží Úlohy 6 a 8): jejich soubory se neměnit, dokud je úloha toho plánu nesloučí – Pořadí a vlny níž. Sdílené soubory: `application/step-campaigns.ts` (mosty 17), `application/market.ts`, `application/shipments.ts`, `application/nearby.ts` (mosty 18), `tools/blender/icons.py` (mosty 15), `application/step-caravans.ts` (karavany – až po sloučení Úlohy 6), `domain/world/index.ts` (export – mosty 18), `packages/db/src/schema/index.ts` a pořadová čísla migrací (jen jedna rozdělaná migrace naráz).
- **Mimo plán:** grafická mapa pro hráče (Martin 4. 12. 2026: „Hráči mapu neuvidí, protože v té době mapy nebyly“), výběr místa pro ves syna z popisu (Martin 4. 12. 2026: „Ať se vybere místo automaticky, co nejblíž původní vsi“ – beze změny), jména rodů (rody dnes jméno nemají – popis jmenuje ves a jejího pána), jména cizích zemí za hranicí (Martin 4. 12. 2026: „Nebudeme to pojmenovávat“), sdílení znalosti mezi pánem a vazalem, zprávy z vyprávění na pivo (`news` přehledu trhu), mýto, karavany a počty lidí v popisu, popis v kronice nebo upozornění, kalibrace na víc vsích.
- **Krajina a kostra se nemění:** žádná vrstva, verze vrstvy ani zlatý otisk krajiny, překážek a kostry (`CURRENT_LAYER_VERSIONS`, `SKELETON`, `golden.test.ts` kostry). Popis i mapa kostru jen čtou.
- **Stav vsi se nemění:** žádné nové pole `VillageState`, žádný převod `VILLAGE_MIGRATIONS`, žádná událost schránky vsi. Zlaté otisky vsí, `steward-slow` a testy kupců beze změny.
- **Čísla jen v `world/description/rules-description.ts`** (`WORLD_DESCRIPTION` – meze rázu krajiny, stáří zprávy, které se v textu uvádí rokem) s odkazem na sekci `world-description.md` (Rozhodnutí plánu níž dopíše Úloha 14). Dny cesty = mapy × `MARKET.daysPerCell` (jedno místo, žádné nové číslo).
- **Determinismus:** v `packages/game` bez `Math.random`, `Date.now()`, `new Date()`. `describeWorld`, `cellFeatures` a sloučení zpráv jsou čisté funkce – výsledek nezávisí na pořadí zpráv ani dotazů (mezipaměť kostry jen zrychluje). Zprávy kupců se píší až po úspěšném `saveDay` kroku světa karavan a jsou idempotentní (souběžný krok s týmž dnem zapíše totéž). Popis počítá jen server – do `DETERMINISTIC_LAYER_FILES` nic nepřibývá.
- **Hexagon:** doména a use-casy bez infrastruktury (ESLint). Seed světa zná jen server – do prohlížeče jde jen hotový popis (a na vývojovou mapu účtu s `devMode`). Pravidlo, co popis ukáže, je v doméně a use-casu; adaptér jen mapuje řádky. Žádná herní logika ve webu ani workeru – web jen skládá věty ze struktury.
- **Soukromí** (world.md – Adresář rodů, Co je veřejné; journey.md – Známá mapa): popis nese jen to, co rod zjistil – vsi a pány **v den zprávy** (ne dnešního držitele mapy, kterou rod dlouho neviděl), kostru jen známých políček. Nikdy seed světa, počasí, zásoby, lidi, stavby, mýto ani id účtů – hlídá test (klíče odpovědi). Správce cizí vsi popis nevidí (znalost rodu je soukromá – jako přehled trhu).
- **Pasti:**
  - **Při shodě dne** vyhraje vlastní cesta, pak okolí, pak kupci (oči před doslechem); sloučení stejné zprávy podruhé nic nezmění.
  - **Ves založená po dni zprávy** se v popisu neobjeví; ves, která po dni zprávy zanikla, v něm zůstane (zastaralá zpráva – Martin 4. 12. 2026).
  - **Stezka a řeka přes hranici:** za hranicí nikdo nebyl – popis končí průsmykem („za ním cizí země“) nebo místem, kde řeka hranici opouští; políčka za hranicí se nezapisují.
  - **Rozcestí a kruhy stezek:** každé políčko se v popisu projde jednou (navštívená množina), větve v pevném pořadí stran (N, E, S, W) – jinak popis cyklí nebo se liší podle pořadí zpráv.
  - **Ves v odříznuté krajině** nemá políčko světa (`cell` null) – popis nejde (ikona zašedlá s důvodem), zprávy se nepíší.
  - **Objem zpráv kupců:** karavana projede ≈ 100–250 map; zastávka zapíše všem rodům vsí mapy všechny mapy plánu – zápis dávkou (`merge` s polem), snímky sídel jednou za krok, měřit (Úloha 7).
  - Nic drahého při každém pohledu: kostra jednou na popis (`createSkeletonCache`), výkres kostry světa jednou na seed (mezipaměť jako `caravanFlow`), ráz krajiny jen políčkům, která ho ještě nemají.
- **Rozhraní jako v 0 A.D.:** ikona s popiskem v `Tooltip` („Svět“), panel jen s textem popisu (výjimka – Martin 4. 12. 2026), zašedlá ikona s důvodem u kurzoru. Vývojová mapa smí mít popisky a legendu jako stránky `/dev/*`.
- **Kontroly na konci každé úlohy:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs` a `nice -n 19 npm run test` (Vitest vždy `--testTimeout=30000`, nikdy dva běhy souběžně – `pgrep -fl "[v]itest"`). Úlohy 4–7 a 12 navíc `npm run test:db`. E2e jen v Úlohách 13 a 14 (sériově – `pgrep -f "[p]laywright test"` předtím nic nevrací; dev server :3010 nespouštět znovu). `test:slow` jen Úloha 7 (svět karavan – `caravans-years`, je-li sloučený).
- **`docs/code/`:** úloha, která přidá nebo přejmenuje jméno, opraví v téže úloze mapu kódu (jinak padne `check:docs`): nová sekce **„Popis světa“** na konci `docs/code/world.md` (zprávy, úložiště, popis, kdo píše) a **„Mapa světa (vývojový mód)“** za ní; panel v `docs/code/web-ui.md` (za Panel Kronika). Tabulka Mapa kódu v `CLAUDE.md` se nemění (Prettier přepisuje celou tabulku – střet s mosty). Návrh `docs/design/world-description.md` až v Úloze 14.
- **Jazyk a zápis:** česky komentáře i docs, krátká pomlčka „–“. Vlastní rozhodnutí jsou „návrh Clauda“, Martinova slova s datem. Commity Conventional Commits česky, na konci `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Agenti:** žádní subagenti, žádné `sleep` v popředí, `pkill`, `rm -rf`, `git stash` ani `git branch -D`. Neslučovat, nepushovat, nemigrovat do `bohemia` (migraci pouští koordinátor). Nejvýš ≈ 150 kroků na úlohu. DB `bohemia` jen ke čtení. Měření na víc vsích se nespouští.

## Martinova rozhodnutí

Doslova, s datem (`docs/design/world-description.md`):

1. **Dvě podoby kostry:** Martin 4. 12. 2026: „Představuju si to takhle - kdokoliv v dev módu si bude moci zobrazit celou grafickou mapu kompletního světa - to se bude hodit pro ladění. Hráči mapu neuvidí, protože v té době mapy nebyly. Uvidí jen její slovní popis.“ a „Vlastně ta kostra světa, jak ji máme teď bude mít dvě reprezentace - grafickou (vidí dev) a textovou (vidí hráči)“.
2. **Odkud rod o světě ví** (návrh Clauda, Martin 4. 12. 2026: „Ano“): vlastní cesty (výjezd, výpravy, vojska, zásilky, trh), okolí (sousední mapy jeho vsí), kupci (vyprávějí o své cestě po stezce oběma směry – další ves, brod, průsmyk). Co rod jednou zjistí, ví dál – může to zastarat.
3. **Kde ho hráč čte** (návrh Clauda, Martin 4. 12. 2026: „Ano, takhle“): v liště vedle ikony Kroniky druhá ikona (svitek s větrnou růžicí), po kliknutí text o okolí po směrech; skládá se sám z toho, co rod ví.
4. **Ves syna:** Martin 4. 12. 2026: „Ať se vybere místo automaticky, co nejblíž původní vsi“ – beze změny proti dnešku.

## Rozhodnutí plánu (návrh Clauda)

1. **Zpráva o mapě** nese den, zdroj, snímek sídla (vsi v pořadí založení – id, jméno, opuštěná; id rodu a jméno hlavy rodu z adresáře – `publicHouseOf(...).lordName`) nebo null (nikdo tu nebydlí) a volitelně ráz krajiny. Kostra se dopočítá. Rody nemají jméno – popis jmenuje ves a jejího pána („ves Hrušov, vládne jí Bořivoj“); jméno pána je ze dne zprávy.
2. **Sloučení:** novější den vyhraje celou zprávu; při shodě dne `travel` > `near` > `merchants`; ráz krajiny zůstane z novější zprávy, která ho má (krajina mapy se mění jen založením sídla). `mergeCellReport(a, b)` = `mergeCellReport(b, a)` a sloučit totéž podruhé nic nezmění.
3. **Vlastní cesty:** výjezd, výpravy a tažení – zpráva za každé políčko, jehož znalost `deliverOutbox` doručuje (`CampaignOutbox.knowledge`), se dnem taktu bodu a snímkem toho dne; domovská mapa rodu taky (rod ji zná). Výprava na trh a zásilka – při odeslání (use-case) zprávy o políčkách cesty k cíli (`cellsToward` – krok po kroku jako `stepToward`; člunem po řece `riverPath`) se dnem odeslání: cíl a cestu rod zná už z přehledu trhu a správce dávky. Vesničané na trhu a sňatky se sousedy nic navíc (sousední mapy jsou okolí).
4. **Okolí:** mapa každé živé vsi rodu a 8 sousedních map (`ringCells(cell, 1)`) se zapíše při každém otevření popisu (`near`, dnešní den hráče – `playerToday`) – co rod jednou zjistil, zůstane i po zániku vsi. Mapa, kterou žádná ves rodu nesousedí, se okolím nikdy neobnoví.
5. **Kupci:** při zastávce karavany (`merchants-arrive`) dostane rod každé živé vsi mapy zprávy o všech mapách plánu karavany (`caravanPlanCells(plan)` – od posledního rozhodnutí, tedy odkud přijela, po výstupní průsmyk, kam jede – „o své cestě po stezce oběma směry“) se dnem zastávky a snímkem toho dne (kupci si zprávy předávají – Martin 4. 12. 2026: „Ano“ na „všichni kupci si ho řeknou“). Úsek za hranicí (`outside`) nic. Otočená karavana vypráví jen o cestě od otočení.
6. **Z pohledu vsi:** popis vychází z mapy vsi, kterou má hráč otevřenou, a ze znalosti celého rodu. Ves bez políčka světa (odříznutá krajina) – ikona zašedlá, důvod „Kolem je jen odříznutá krajina.“
7. **Úseky popisu** v pevném pořadí: stezky z mapy vsi podle strany, kudy mapu opouštějí (sever, východ, jih, západ), řeka proti proudu a po proudu (má-li mapa vsi řeku kostry), pak strany sever, východ, jih, západ pro ostatní známá místa (kvadrant podle |dx| ≥ |dy|, remíza na sever a jih). Strana se stezkou spojí obojí pod jeden nadpis („**Na sever:**“).
8. **Po stezce** se jde známými políčky (`trailSides` – soused na témže úseku); na rozcestí se popis větví po stranách N, E, S, W, každé políčko jednou; konec: průsmyk na hranici („za ním cizí země“), konec stezky, nebo „Dál jsme nebyli.“. **Po řece** po proudu `drainTarget`, proti proudu do souseda s řekou, který sem odtéká, s největším povodím (`upstreamSize`, remíza N, E, W); přítok jako soutok.
9. **Co popis jmenuje:** ves (jméno, pán, opuštěná), brod (stezka přes řeku kostry – `riverCrossings` výřezu ≥ 1), rozcestí, průsmyk na hranici (`isBorderGate`), soutok, místo, kde řeka nebo stezka odchází za hranici, ráz krajiny map okolí a cesty („les a kopce“, „louky a rovina“). Mapy bez ničeho z toho se nejmenují, jen se započítají do dní cesty.
10. **Dny cesty** = počet map (`MARKET.daysPerCell` = 1): po stezce a řece po políčkách cesty, krajem `cellDistance`. Text: „Den cesty“, „Dva dny cesty“ … slovy do deseti, dál číslem.
11. **Zastaralost a zdroj v textu:** zpráva starší než `WORLD_DESCRIPTION.staleDays` (365 dní) nese rok („roku 812“); zpráva kupců začíná „Kupci vyprávějí, že …“ nebo nese „prý“. Úsek bez jediné známé mapy: „Nikdo z nás tam nebyl.“
12. **Ráz krajiny** (`landscapeGist`): podíl lesa (`SURFACE_CODES.forest`) → les / háje / louky, rozpětí výšek (`heights`) → rovina / kopce / hory; meze v `WORLD_DESCRIPTION.gist` změřené na seedech (Úloha 12). Zapíše se jen, když je krajina po ruce: výjezd a tažení (krajina z `campaignCells`), okolí (krajina sousední mapy z mezipaměti krajin – jen políčka bez rázu). Kupci ráz nevyprávějí.
13. **Lišta:** svitek s větrnou růžicí (`icons/resources/world.png`) vpravo od Kroniky, popisek „Svět“, **bez klávesy** (všechna písmena jsou obsazená – stavby, kamera, J a U). Panel jako Kronika (`Dialog`, vpravo nahoře, střídá se s Kronikou, Upozorněními, panely rodu a války i s nabídkou, Esc a křížek zavřou), text jde označit a zkopírovat. Data na vyžádání (`getWorldDescription`), při každém otevření znovu.
14. **Grafická mapa:** stránka `/game/world-map` (session a `devMode`, jinak `notFound()`), z Vývojářského menu položka „Mapa světa“ (nová karta). Celý svět uvnitř hranice (≈ 201 × 201 map, SVG): hranice, brány s indexem, řeky (tloušťka podle šířky), stezky (tloušťka podle toku karavan `caravanFlow`), uzly, brody, sídla (hráč / NPC barvou, jméno vsi a pána v `title`, mýto), karavany na cestě (`caravanPointCell`), znalost rodu (`?house=` – výchozí vlastní rod; zdroj barvou, zprávy starší než rok šedě). Výřez a zvětšení parametry `?x&y&size` jako `/dev/skeleton`.

## Review Focus

1. **Soukromí:** popis nese jen zprávy rodu a kostru známých políček; ves založená po dni zprávy chybí, zaniklá zůstane; jméno pána ze dne zprávy; žádný klíč `seed`, `weather`, `stores`, `people`, `toll`. Úlohy 3, 5.
2. **Sloučení zpráv:** komutativní, idempotentní, novější den vyhraje, při shodě `travel` > `near` > `merchants`; souběžný zápis dvou zdrojů do téhož rodu a políčka. Úlohy 1, 4.
3. **Popis je čistá funkce:** stejné zprávy v jiném pořadí → týž popis; rozcestí a kruh stezek bez zacyklení; konec na průsmyku a za hranicí; řeka proti proudu i po proudu. Úlohy 2, 3.
4. **Zápisy beze změny simulace:** zlaté otisky vsí, krok světa karavan (stejné zápisy do schránek s reporty i bez nich), výjezd a tažení vcelku = po kouscích. Úlohy 6, 7.
5. **Vývojová mapa jen s `devMode`:** bez příznaku 404 (stránka i use-case), seed světa a znalost cizího rodu jen tam. Úloha 11.

## Pořadí a vlny (střety s karavanami a mosty)

| Vlna | Úlohy        | Kdy smí začít                                                                             | Sdílené soubory (proč čekat)                                                                                                                                        |
| ---- | ------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A    | 1, 2, 3      | hned – souběžně s karavanami 6 a mosty 8                                                  | jen nové soubory `domain/world/description/`; `domain/world/index.ts` (export – mosty 18 ho mění, sloučit opatrně)                                                  |
| B    | 4, 5         | po A; migrace jen, když žádná jiná rozdělaná větev migraci nepřidává                      | `packages/db/src/schema/index.ts`, pořadové číslo migrace, `packages/server/src/game-deps.ts`, `application/index.ts`                                               |
| C    | 6, 7         | 6 – jen když neběží mosty 17 ani 18 (jinak po jejich sloučení); 7 – po sloučení karavan 6 | 6: `application/step-campaigns.ts` (mosty 17), `application/market.ts`, `application/shipments.ts` (mosty 18); 7: `application/step-caravans.ts`, `apps/worker/src` |
| D    | 8, 9, 10, 11 | 9 a 11 po A a B (nové soubory); 8 – jen když neběží mosty 15; 10 po 8 a 9                 | 8: `tools/blender/icons.py`, `apps/web/public/icons/LICENSES.md`; 10: `TopBar.tsx`, `VillagePanels.tsx`, `use-history-panels.ts`; 11: `GameMenu.tsx`, `DevMenu.tsx` |
| E    | 12, 13, 14   | 12 po 6; 13 a 14 po A–D (e2e sériově s ostatními plány – celé e2e jen jedno naráz)        | 12: `application/step-campaigns.ts` (jako 6); 14: `docs/design/world-description.md`, `docs/code/world.md`, `docs/code/web-ui.md`                                   |

Úlohy jedné vlny jdou za sebou (jeden proud) v pořadí sloupce Úlohy, kromě D: 9 a 11 smějí běžet souběžně (jiné soubory). Vlny A, B a D (9, 11) smějí běžet souběžně s karavanami a mosty – soubory se nepotkají.

## Mapa souborů

Složka `packages/game/src/domain/`, není-li uvedeno jinak.

| Úloha | Soubory                                                                                                                                                                                                                                                                                                                                             | Co                                   |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| 1     | `world/description/report.ts`, `world/description/rules-description.ts`, `world/description/index.ts` (nové), `world/index.ts`                                                                                                                                                                                                                      | zprávy o mapách a sloučení           |
| 2     | `world/description/features.ts`, `world/description/routes.ts` (nové)                                                                                                                                                                                                                                                                               | rysy kostry a cesty po stezce a řece |
| 3     | `world/description/describe.ts` (nový), `world/description/index.ts`                                                                                                                                                                                                                                                                                | popis – struktura po úsecích         |
| 4     | `packages/db/src/schema/world-report.ts` (nový), `packages/db/src/schema/index.ts`, nová migrace, `packages/db/src/adapters/world-report-repository.ts` (nový), `application/world-reports.ts` (nový – port a `snapshotsOn`), `application/__tests__/in-memory-world-reports.ts` (nový), `application/index.ts`, `packages/server/src/game-deps.ts` | úložiště zpráv                       |
| 5     | `application/world-description.ts` (nový – `describeWorldFor`), `application/index.ts`                                                                                                                                                                                                                                                              | use-case popisu a okolí              |
| 6     | `application/step-campaigns.ts` (`deliverOutbox`), `application/market.ts` (`sendMarketExpedition`), `application/shipments.ts` (`sendShipment`), `world/description/report.ts` (`cellsToward`), `apps/worker/src` a `packages/server/src` (závislosti `reports`)                                                                                   | zprávy z vlastních cest              |
| 7     | `application/step-caravans.ts` (`stop`, `StepCaravansDeps.reports?`), `apps/worker/src` (závislosti kroku karavan)                                                                                                                                                                                                                                  | vyprávění kupců                      |
| 8     | `tools/blender/icons.py` (`icon_world`), `apps/web/public/icons/resources/world.png` (nový), `apps/web/public/icons/LICENSES.md`                                                                                                                                                                                                                    | ikona svitku s růžicí                |
| 9     | `apps/web/lib/world-description-text.ts` (nový), `apps/web/lib/__tests__/world-description-text.test.ts` (nový)                                                                                                                                                                                                                                     | věty popisu                          |
| 10    | `apps/web/components/game/hud/WorldPanel.tsx` (nový), `apps/web/hooks/use-world-description.ts` (nový), `apps/web/lib/world-description.ts` (nový – server), `apps/web/app/game/actions/view.ts`, `hud/TopBar.tsx`, `village-game/use-history-panels.ts`, `village-game/VillagePanels.tsx`                                                          | lišta a panel                        |
| 11    | `application/dev-world-map.ts` (nový), `apps/web/app/game/world-map/page.tsx` (nový), `apps/web/lib/world-map.ts` (nový – výkres kostry), `apps/web/components/world-map/WorldMapSvg.tsx` (nový), `hud/DevMenu.tsx`, `hud/GameMenu.tsx`                                                                                                             | grafická mapa (dev)                  |
| 12    | `landscape/gist.ts` (nový – `landscapeGist`), `application/step-campaigns.ts`, `application/world-description.ts` (okolí), `packages/server/src/landscape-cache.ts` (jen použití)                                                                                                                                                                   | ráz krajiny                          |
| 13    | `apps/web/e2e/world-description.spec.ts` (nový)                                                                                                                                                                                                                                                                                                     | e2e                                  |
| 14    | `docs/design/world-description.md`, `docs/code/world.md`, `docs/code/web-ui.md`                                                                                                                                                                                                                                                                     | návrh, celé e2e                      |

---

### Task 1: Zprávy o mapách a sloučení (Opus)

Martin 4. 12. 2026 (Rozhodnutí 2); Rozhodnutí plánu 1, 2, 4. Nic neblokuje.

**Files:**

- Create: `world/description/report.ts`, `world/description/rules-description.ts`, `world/description/index.ts`
- Modify: `world/index.ts` (export)
- Test: `world/description/__tests__/report.test.ts`

**Interfaces:**

- Consumes: `GridCell` (`village/people/world-grid.ts`), `ringCells`, `cellDistance` (`world/placement.ts`), `GRID_STEPS`.
- Produces:

```ts
// world/description/rules-description.ts – world-description.md (Rozhodnutí plánu 11, 12)
export const WORLD_DESCRIPTION = {
  staleDays: 365, // starší zpráva nese v textu rok
  gist: { forestShare: { dense: 0.5, groves: 0.15 }, reliefM: { hills: 25, mountains: 80 } }, // změří Úloha 12
} as const;
// world/description/report.ts
export type ReportSource = 'travel' | 'near' | 'merchants';
export interface ReportVillage {
  readonly id: string;
  readonly name: string;
  readonly asleep: boolean; // vymřelá nebo opuštěná ves
}
export interface CellSnapshot {
  readonly villages: readonly ReportVillage[]; // v pořadí založení
  readonly houseId: string | null;
  readonly lordName: string | null; // jméno hlavy rodu v den zprávy
}
export interface CellGist {
  readonly forest: 'dense' | 'groves' | 'open';
  readonly relief: 'flat' | 'hills' | 'mountains';
}
export interface CellReport {
  readonly cell: GridCell;
  readonly day: number;
  readonly source: ReportSource;
  /** Kdo na mapě v den zprávy bydlel; null = nikdo. */
  readonly settlement: CellSnapshot | null;
  readonly gist?: CellGist;
}
/** Novější den vyhraje, při shodě travel > near > merchants; ráz z novější zprávy, která ho má. */
export function mergeCellReport(old: CellReport | null, fresh: CellReport): CellReport;
/** Sloučí pole zpráv po políčkách; výsledek seřazený podle (x, y), zmrazený. */
export function mergeCellReports(
  old: readonly CellReport[],
  fresh: readonly CellReport[],
): CellReport[];
/** Mapy vsí a jejich 8 sousedů, bez opakování, seřazené podle (x, y) – okolí (Rozhodnutí plánu 4). */
export function surroundingCells(cells: readonly GridCell[]): GridCell[];
```

- [ ] **Step 1: Testy:** `mergeCellReport` – novější den vyhraje (i se slabším zdrojem), při shodě dne `travel` > `near` > `merchants`, ráz zůstane ze starší zprávy, když novější ho nemá, a přepíše se novějším; `merge(a, b)` = `merge(b, a)` (vč. shody dne a zdroje – remíza podle snímku serializovaného klíčem, aby výsledek nezávisel na pořadí); sloučit totéž podruhé nic nezmění; `mergeCellReports` nezávisí na pořadí vstupu; `surroundingCells` – jedna ves 9 políček, dvě sousední vsi bez opakování, pořadí pevné.
- [ ] **Step 2: Spustit** `npx vitest run packages/game/src/domain/world/description --testTimeout=30000` – FAIL.
- [ ] **Step 3: Implementovat** (čistě, bez I/O; zmrazené výsledky jako `borderGates`).
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`.
- [ ] **Step 5: Mapa kódu** (`world.md` – nová sekce „Popis světa“: Zprávy o mapách), kontroly, commit `feat(game): zprávy rodu o mapách světa`.

### Task 2: Rysy kostry a cesty po stezce a řece (Opus)

Rozhodnutí plánu 8, 9, 10. Po Úloze 1.

**Files:**

- Create: `world/description/features.ts`, `world/description/routes.ts`
- Modify: `world/description/index.ts`
- Test: `world/description/__tests__/features.test.ts`, `world/description/__tests__/routes.test.ts`

**Interfaces:**

- Consumes: `skeletonSlice`, `createSkeletonCache`, `SkeletonCache`, `trailSides`, `drainTarget`, `upstreamSize`, `riverWidthM`, `riverCrossings`, `isBorderGate`, `insideWorld`, `MapSide` (`landscape/skeleton/types.ts`), `cellKey`-styl klíč `x,y`.
- Produces:

```ts
// world/description/features.ts
export interface CellFeatures {
  readonly inside: boolean; // insideWorld
  readonly trailSides: readonly MapSide[]; // trailSides – strany, kudy stezka mapu opouští
  readonly river: { readonly widthM: number; readonly downstream: GridCell | null } | null;
  readonly ford: boolean; // stezka přechází řeku kostry (riverCrossings ≥ 1)
  readonly junction: boolean; // ≥ 3 strany stezky
  readonly gate: boolean; // průsmyk na hranici (isBorderGate)
  readonly confluence: boolean; // ≥ 2 řeky přitékají
}
export function cellFeatures(worldSeed: number, cell: GridCell, cache: SkeletonCache): CellFeatures;
// world/description/routes.ts
export type RouteVia = 'trail' | 'river-up' | 'river-down';
export interface RouteStep {
  readonly cell: GridCell;
  readonly days: number; // mapy od domova × MARKET.daysPerCell
  readonly features: CellFeatures;
}
export interface Route {
  readonly via: RouteVia;
  readonly leaves: MapSide; // strana mapy vsi, kudy cesta odchází
  readonly steps: readonly RouteStep[]; // jen známá políčka, v pořadí cesty
  /** Rozcestí – větve v pořadí stran N, E, S, W (každé políčko jen jednou v celém popisu). */
  readonly branches: readonly Route[];
  readonly end: 'unknown' | 'gate' | 'border' | 'trail-end' | 'source' | 'joined';
}
/** Cesty z mapy `home` známými políčky (`known` – klíč `x,y`); `visited` sdílí popis celé vsi. */
export function trailRoutes(
  worldSeed: number,
  home: GridCell,
  known: ReadonlySet<string>,
  visited: Set<string>,
  cache: SkeletonCache,
): Route[];
export function riverRoutes(
  worldSeed: number,
  home: GridCell,
  known: ReadonlySet<string>,
  visited: Set<string>,
  cache: SkeletonCache,
): Route[];
```

- [ ] **Step 1: Testy** (seed 20270101 a 1, políčka vybraná skenem okna jako `trail-stops.test.ts`): `cellFeatures` – brod (`seatSlot === 'ford'`) má `ford`, uzel bloku `junction`, brána `gate`, za hranicí `inside: false`; `trailRoutes` – stezka ze strany N jde po `trailPath` spojení a končí „unknown“ na prvním neznámém políčku; na uzlu se větví a žádné políčko se neopakuje; kruh stezek (dvě cesty mezi uzly) skončí `joined`; brána končí `gate` a za hranicí nic; `riverRoutes` – po proudu podle `drainTarget`, proti proudu přítok s největším `upstreamSize` (remíza N, E, W), soutok `confluence`, pramen `source`; výsledek nezávisí na pořadí `known` ani na předchozích dotazech (nová a použitá mezipaměť).
- [ ] **Step 2: Spustit** `npx vitest run packages/game/src/domain/world/description --testTimeout=30000` – FAIL.
- [ ] **Step 3: Implementovat;** jen čtení kostry (žádná nová sůl ani verze), procházení zásobníkem, pevné pořadí stran.
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`; zlatý otisk kostry beze změny. **Změřit** čas `trailRoutes` + `riverRoutes` pro 3 000 známých políček kolem vsi (seed 20270101) – do zprávy (cíl < 100 ms).
- [ ] **Step 5: Mapa kódu** (`world.md` – Popis světa: Rysy a cesty), kontroly, commit `feat(game): cesty popisu světa po stezkách a řekách`.

### Task 3: Popis – struktura po úsecích (Opus)

Rozhodnutí plánu 6–11. Po Úloze 2.

**Files:**

- Create: `world/description/describe.ts`
- Modify: `world/description/index.ts`
- Test: `world/description/__tests__/describe.test.ts`

**Interfaces:**

- Consumes: `CellReport`, `trailRoutes`, `riverRoutes`, `cellFeatures`, `cellDistance`, `MARKET.daysPerCell`, `WORLD_DESCRIPTION`.
- Produces:

```ts
export type DescriptionHeading =
  | { readonly kind: 'side'; readonly side: MapSide }
  | { readonly kind: 'river'; readonly way: 'up' | 'down' };
export type DescriptionPlace =
  | { readonly kind: 'village'; readonly village: ReportVillage; readonly lordName: string | null }
  | { readonly kind: 'ford' | 'junction' | 'gate' | 'confluence' | 'border' }
  | { readonly kind: 'gist'; readonly gist: CellGist };
export interface DescriptionItem {
  readonly place: DescriptionPlace;
  readonly days: number;
  readonly via: 'trail' | 'river' | 'land';
  readonly source: ReportSource;
  readonly reportDay: number;
  /** Zpráva starší než WORLD_DESCRIPTION.staleDays – text uvede rok. */
  readonly stale: boolean;
}
export interface DescriptionPath {
  readonly via: 'trail' | 'river' | 'land';
  readonly items: readonly DescriptionItem[];
  readonly branches: readonly DescriptionPath[];
  readonly end: Route['end'] | 'land';
}
export interface DescriptionSection {
  readonly heading: DescriptionHeading;
  readonly paths: readonly DescriptionPath[];
  /** Na téhle straně rod nezná žádnou mapu („Nikdo z nás tam nebyl.“). */
  readonly unknown: boolean;
}
export interface WorldDescription {
  readonly today: number;
  readonly sections: readonly DescriptionSection[];
}
export function describeWorld(input: {
  worldSeed: number;
  home: GridCell;
  today: number;
  reports: readonly CellReport[];
}): WorldDescription;
```

- [ ] **Step 1: Testy:** úseky v pevném pořadí (strany se stezkou, řeka nahoru, dolů, ostatní strany; strana bez známé mapy `unknown`); ves na stezce, brod za ní a průsmyk na konci dají položky v pořadí cesty se dny (příklad návrhu – „Na sever: Den cesty po stezce leží ves…, za ní brod“); ves jen ze zprávy kupců má `source: 'merchants'`; zpráva starší než rok `stale`; ves krajem (bez stezky) jde do strany podle kvadrantu se dny `cellDistance`; políčko popsané po stezce se ve straně neopakuje; ves založená po dni zprávy (snímek null) chybí, ves opuštěná po dni zprávy je dál živá ve snímku; stejné zprávy v jiném pořadí → `toEqual` týž popis; výstup nemá klíče `seed`, `weather`, `stores`, `people`, `toll`, `houseId` (popis nese jen jméno pána).
- [ ] **Step 2: Spustit** – FAIL.
- [ ] **Step 3: Implementovat** – mapy bez místa (bez vsi, brodu, rozcestí, průsmyku, soutoku a rázu) jen přičtou dny; ráz krajiny jen u map okolí (vzdálenost 1).
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`.
- [ ] **Step 5: Mapa kódu** (`world.md` – Popis světa: Úseky), kontroly, commit `feat(game): popis světa po směrech`.

### Task 4: Úložiště zpráv (Sonnet)

Rozhodnutí plánu 1, 2. Po vlně A; migrace jen bez jiné rozdělané migrace.

**Files:**

- Create: `packages/db/src/schema/world-report.ts`, migrace (`npm run db:generate`, jméno `world_report`), `packages/db/src/adapters/world-report-repository.ts`, `application/world-reports.ts`, `application/__tests__/in-memory-world-reports.ts`
- Modify: `packages/db/src/schema/index.ts`, `application/index.ts`, `packages/server/src/game-deps.ts` (`GameDeps.worldReports`)
- Test: `packages/db/src/adapters/__tests__/world-report-repository.db.test.ts`, `application/__tests__/world-reports.test.ts`

**Interfaces:**

- Consumes: `mergeCellReports` (sloučení v transakci jako `createKnowledgeRepository` – řádky `FOR UPDATE`), `WorldDirectory.entriesOf`, `publicHouseOf`, sídla na políčkách (vzor `holderAt` / `listActive`), otisky vsí (`stampsOf` – jméno, `asleep`).
- Produces:

```ts
// tabulka house_world_report: house_id (FK house, ON DELETE CASCADE), grid_x, grid_y, day int,
// source text, settlement jsonb null, gist jsonb null, PK (house_id, grid_x, grid_y)
// application/world-reports.ts
export interface CellSettlementRow {
  readonly cell: GridCell;
  readonly houseId: string | null;
  readonly villages: readonly ReportVillage[]; // v pořadí založení, bez archivovaných sídel
}
export interface WorldReportRepository {
  /** Všechny zprávy rodu (jeden dotaz), seřazené podle (x, y). */
  ofHouse(houseId: string): Promise<CellReport[]>;
  /** Sloučí zprávy (`mergeCellReport`) – jedna transakce, dotčené řádky zamčené. */
  merge(houseId: string, reports: readonly CellReport[]): Promise<void>;
  /** Kdo teď sídlí na políčkách (jeden dotaz). */
  settlementsOn(cells: readonly GridCell[]): Promise<CellSettlementRow[]>;
  /** Rod živé vsi – pro zprávy kupců a okolí; ves bez rodu chybí. */
  housesOfVillages(villageIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}
/** Snímky políček ke dni `today` – vsi z `settlementsOn`, jméno pána přes adresář rodů. */
export async function snapshotsOn(
  deps: { reports: WorldReportRepository; worldDirectory: Pick<WorldDirectory, 'entriesOf'> },
  cells: readonly GridCell[],
  today: number,
): Promise<Map<string, CellSnapshot | null>>; // klíč x,y
```

- [ ] **Step 1: Testy:** in-memory i DB (`bohemia_test`) – `merge` založí a sloučí (novější den, zdroj při shodě), `ofHouse` jen svůj rod, zánik rodu smaže zprávy, dva souběžné `merge` téhož rodu a políčka nic neztratí; `settlementsOn` – archivované sídlo ne, spící ves `asleep`; `snapshotsOn` – prázdné políčko null, jméno pána z adresáře.
- [ ] **Step 2: Spustit** `npm run test:db` a unit – FAIL.
- [ ] **Step 3: Implementovat** – schéma, `npm run db:generate` (migrace do `packages/db/drizzle/` – **nespouštět do `bohemia`**), adaptér bez herní logiky (sloučení volá doménu), dávka `merge` jedním `INSERT … ON CONFLICT DO UPDATE` po sloučení.
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`, `npm run test:db`. Změřit `merge` 250 zpráv (karavana) a `ofHouse` 3 000 řádků – do zprávy.
- [ ] **Step 5: Mapa kódu** (`world.md` – Popis světa: Úložiště), kontroly, commit `feat(db): zprávy rodu o mapách světa`.

### Task 5: Use-case popisu a okolí (Sonnet)

Rozhodnutí plánu 4, 6. Po Úlohách 3 a 4.

**Files:**

- Create: `application/world-description.ts`
- Modify: `application/index.ts`
- Test: `application/__tests__/world-description.test.ts`

**Interfaces:**

- Consumes: `describeWorld`, `surroundingCells`, `snapshotsOn`, `WorldReportRepository`, rod hráče a jeho živé vsi (vzor `knownVillagesOf` a `marketOverview` – právo vidět ves jako `chronicleForPlayer`, správce cizí vsi ne), políčko sídla vsi (`Settlement.worldCell`).
- Produces:

```ts
export interface WorldDescriptionDeps {
  readonly worldSeed: number;
  readonly reports: WorldReportRepository;
  readonly worldDirectory: Pick<WorldDirectory, 'entriesOf'>;
  // + porty rodů, vsí a sídel podle vzoru knownVillagesOf
}
export type WorldDescriptionResult =
  | { readonly ok: true; readonly description: WorldDescription }
  | { readonly ok: false; readonly reason: 'not-house' | 'isolated' };
/**
 * Zapíše okolí živých vsí rodu (`near`, dnešní den) a vrátí popis z mapy vsi `villageId`.
 * Ves není rodu hráče (i správce cizí vsi) – `not-house`; ves bez políčka světa – `isolated`.
 */
export async function describeWorldFor(
  deps: WorldDescriptionDeps,
  input: { playerId: string; villageId: string; today: number },
): Promise<WorldDescriptionResult>;
```

- [ ] **Step 1: Testy** (porty v paměti): první otevření zapíše okolí všech živých vsí rodu (9 políček na ves) a popis má strany s rázem jen tam, kde zprávy rázy mají; po zániku vsi zůstane její okolí ze dne posledního otevření; cizí rod a správce cizí vsi `not-house`, ves v odříznuté krajině `isolated`; popis nezná ves, kterou rod nikdy neviděl, i když leží na sousedním políčku další ves cizího rodu mimo okolí; dvě otevření týž den nezmění zprávy.
- [ ] **Step 2: Spustit** – FAIL.
- [ ] **Step 3: Implementovat;** jeden `ofHouse` a jeden `settlementsOn` na otevření.
- [ ] **Step 4: Spustit** – PASS; `nice -n 19 npm run test`, `npm run test:db`.
- [ ] **Step 5: Mapa kódu** (`world.md` – Popis světa: Use-case, Okolí), kontroly, commit `feat(game): popis světa pro hráče a okolí vsí`.

### Task 6: Zprávy z vlastních cest (Sonnet)

Martin 4. 12. 2026 (Rozhodnutí 2 – vlastní cesty); Rozhodnutí plánu 3. Po Úloze 4; jen když neběží mosty 17 ani 18.

**Files:** Modify `application/step-campaigns.ts` (`deliverOutbox` – po `KnowledgeRepository.merge` i `reports.merge` zpráv `travel` za každé doručené políčko se dnem bodu a snímkem `snapshotsOn`; závislost `reports?` volitelná – testy bez ní beze změny), `application/market.ts` (`sendMarketExpedition` – po odeslání zprávy o `cellsToward(domov, cíl)`; výprava člunem po proudu / proti proudu z `riverPath` s krokem `drainTarget`), `application/shipments.ts` (`sendShipment` – totéž k cílové vsi pána), `world/description/report.ts` (`cellsToward(from, to): GridCell[]` – bez výchozí mapy, s cílem, kroky jako `stepToward`), závislosti `reports` ve workeru (`apps/worker/src` – `journeyDeps`, `campaignDeps`) a ve webu (`packages/server/src/game-deps.ts`).

Test: `step-journeys.test.ts` a `step-campaigns.test.ts` (zprávy po doručení, pád mezi uložením a doručením doručí znovu – idempotentní), `world/description/__tests__/report.test.ts` (`cellsToward` = řetěz `stepToward`), test přehledu trhu a zásilek (zprávy o cestě, výprava k vlastní vsi i ke vsi na sousední mapě); výjezd a tažení vcelku = po kouscích beze změny (zprávy simulaci neovlivní).

- [ ] Testy → FAIL → implementace → PASS; `npm run test:db`. Mapa kódu (`world.md` – Popis světa: Kdo píše zprávy; `journey.md` – Znalost rodu: odkaz), kontroly, commit `feat(game): rod si pamatuje mapy ze svých cest`.

### Task 7: Vyprávění kupců (Opus)

Martin 4. 12. 2026 (Rozhodnutí 2 – kupci); Rozhodnutí plánu 5. Po Úloze 4 a po sloučení karavan 6.

**Files:** Modify `application/step-caravans.ts` (`stop()` sbírá vyprávění `{ villageId, day, cells }` z `caravanPlanCells(this.live.worldSeed, c.plan)` uvnitř hranice; po úspěšném `saveDay` use-case rozdělí vsi na rody `housesOfVillages`, snímky políček jednou za krok `snapshotsOn` a zapíše `reports.merge(houseId, …)` dávkou; `StepCaravansDeps.reports?` volitelné – bez něj krok beze změny), závislosti kroku karavan ve workeru (`apps/worker/src` – vyhledej `stepCaravans(`).

Test: `application/__tests__/step-caravans.test.ts` – zastávka ve vsi zapíše rodu zprávy `merchants` o všech mapách plánu (odkud přijela i kam jede), za hranicí nic, spící ves nic, dvě vsi téhož rodu na mapě jeden zápis; zápisy do schránek vsí a stav karavan s `reports` i bez nich bit po bitu stejné; krok, který prohraje souběh (`saveDay` false), nezapíše nic; krok po dnech = najednou (stejné zprávy).

- [ ] Testy → FAIL → implementace → PASS; `npm run test:db`; `nice -n 19 npm run test:slow` (je-li `caravans-years` sloučený). **Změřit** v testu se světem karavan na seedu 20270101 a 20 vsích na stezkách: řádky zpráv za herní rok a čas kroku s `reports` proti bez nich – do zprávy (nad + 50 % času kroku ohlásit).
- [ ] Mapa kódu (`world.md` – Popis světa: Kupci; `village-trade.md` – Karavany kupců – svět: odkaz), kontroly, commit `feat(game): kupci vyprávějí o své cestě`.

### Task 8: Ikona svitku s větrnou růžicí (Sonnet)

Martin 4. 12. 2026 (Rozhodnutí 3). Jen když neběží mosty 15.

**Files:** `tools/blender/icons.py` (`icon_world` – svinutý svitek s větrnou růžicí, styl a světlo jako `chronicle.png`), `apps/web/public/icons/resources/world.png` (nový render 64 × 64 jako ostatní ikony zdrojů), `apps/web/public/icons/LICENSES.md` (vlastní render, CC0; textury z 0 A.D. – uvést Wildfire Games).

- [ ] Render (`blender --background --python tools/blender/icons.py -- world`), kontrola náhledem (malý snímek), LICENSES, kontroly, commit `feat(web): ikona popisu světa`.

### Task 9: Věty popisu (Sonnet)

Rozhodnutí plánu 7–11. Po Úloze 3 (typy). Souběžně s 11.

**Files:**

- Create: `apps/web/lib/world-description-text.ts`, `apps/web/lib/__tests__/world-description-text.test.ts`

**Interfaces:**

```ts
export interface WorldTextSection {
  readonly heading: string; // „Na sever:“, „Proti proudu řeky:“, „Po proudu řeky:“
  readonly text: string;
}
/** Věty popisu po úsecích – kalendář světa pro rok zastaralé zprávy. */
export function worldDescriptionText(
  description: WorldDescription,
  world: WorldClock,
): WorldTextSection[];
```

- [ ] **Step 1: Testy** – příklady z návrhu doslova: „Den cesty po stezce leží ves Hrušov, vládne jí Bořivoj. Za ní stezka přechází řeku brodem.“, „Dva dny cesty je ves…“, „Dál jsme nebyli.“, „Les a kopce, nikdo z nás tam nebyl.“; čísla slovy do deseti („Tři dny cesty“, „Pět dní cesty“), nad deset číslem („14 dní cesty“); zastaralá zpráva „(roku 812)“; zpráva kupců „Kupci vyprávějí, že …“; opuštěná ves „opuštěná ves Lhota“; průsmyk „Stezka vede k průsmyku na hranici – za ním jsou cizí země.“; rozcestí „Tam se stezka dělí: …“; řeka odchází za hranici; krátká pomlčka, žádná dlouhá (U+2014 – test).
- [ ] **Step 2–4:** FAIL → implementace (jména vsí v 1. pádě – `village-name-cases.ts` netřeba) → PASS.
- [ ] **Step 5:** mapa kódu (`web-ui.md` – nová sekce „Panel Svět“: Věty), kontroly, commit `feat(web): věty popisu světa`.

### Task 10: Lišta a panel Svět (Sonnet)

Martin 4. 12. 2026 (Rozhodnutí 3); Rozhodnutí plánu 6, 13. Po Úlohách 5, 8 a 9.

**Files:** Create `apps/web/components/game/hud/WorldPanel.tsx` (standardní `Dialog` jako `ChroniclePanel` – titulek „Svět“, úseky s tučným nadpisem, text `select-text`, načítání a chyba jako kronika), `apps/web/hooks/use-world-description.ts` (vzor `use-chronicle.ts` – `othersOpen`, `closeOthers`, data při každém otevření), `apps/web/lib/world-description.ts` (`worldDescriptionForPlayer` – `describeWorldFor` s dnem `playerToday`, `worldDescriptionText`); Modify `apps/web/app/game/actions/view.ts` (server action `getWorldDescription({ villageId })`), `hud/TopBar.tsx` (ikona `world.png` vpravo od Kroniky, `world-toggle`, `Tooltip` „Svět“; ves v odříznuté krajině zašedlá s důvodem „Kolem je jen odříznutá krajina.“; bez vsi a u vymřelé vsi chybí jako kronika; správce cizí vsi ikonu nemá), `village-game/use-history-panels.ts` (střídání s Kronikou a Upozorněními), `village-game/VillagePanels.tsx`.

Test: `hud/__tests__/WorldPanel.test.tsx` (úseky, prázdný úsek, chyba), `hooks/__tests__/use-world-description.behavior.test.tsx` (otevření zavře kroniku a naopak, Esc), `TopBar` (ikona jen se vsí, zašedlá s důvodem), `lib/__tests__/world-description.test.ts` (server – cizí ves odmítne).

- [ ] Testy → FAIL → implementace → PASS. Kontrola v prohlížeči (dev účet, jeden malý snímek panelu). Mapa kódu (`web-ui.md` – Panel Svět), kontroly, commit `feat(web): panel Svět v liště vedle Kroniky`.

### Task 11: Grafická mapa světa ve vývojovém módu (Sonnet)

Martin 4. 12. 2026 (Rozhodnutí 1); Rozhodnutí plánu 14. Po Úloze 4 (znalost rodu na mapě). Souběžně s 9.

**Files:**

- Create: `application/dev-world-map.ts`, `apps/web/app/game/world-map/page.tsx`, `apps/web/lib/world-map.ts`, `apps/web/components/world-map/WorldMapSvg.tsx`
- Modify: `application/index.ts`, `hud/DevMenu.tsx` (odkaz „Mapa světa“ – `target="_blank"`), `hud/GameMenu.tsx`
- Test: `application/__tests__/dev-world-map.test.ts`, `apps/web/lib/__tests__/world-map.test.ts`

**Interfaces:**

```ts
// application/dev-world-map.ts
export interface DevWorldMap {
  readonly settlements: readonly {
    readonly cell: GridCell;
    readonly houseId: string | null;
    readonly npc: boolean; // rod NPC (House.kind – ověř grep "kind: 'npc'")
    readonly villages: readonly ReportVillage[];
    readonly lordName: string | null;
    readonly tollCoins: number;
  }[];
  readonly caravans: readonly { readonly key: string; readonly cell: GridCell | null }[];
  /** Zprávy vybraného rodu (`?house=`, výchozí vlastní rod hráče). */
  readonly knowledge: { readonly houseId: string; readonly reports: readonly CellReport[] } | null;
}
/** Bez devMode odmítne jako `skipTime` (`{ ok: false, reason: DEV_MODE_ONLY }`) – stránka pak 404. */
export async function devWorldMap(
  deps: DevWorldMapDeps,
  input: { devMode: boolean; playerId: string; houseId?: string },
): Promise<{ ok: true; map: DevWorldMap } | { ok: false; reason: string }>;
// apps/web/lib/world-map.ts – jen server, mezipaměť po seedu (strop 4)
export interface WorldMapDrawing {
  readonly radiusMaps: number;
  readonly rivers: readonly {
    readonly from: [number, number];
    readonly to: [number, number];
    readonly widthM: number;
  }[];
  readonly trails: readonly {
    readonly points: readonly [number, number][];
    readonly caravansPerYear: number;
  }[];
  readonly nodes: readonly GridCell[];
  readonly fords: readonly GridCell[];
  readonly gates: readonly { readonly cell: GridCell; readonly index: number }[];
}
export function worldMapDrawing(worldSeed: number): WorldMapDrawing;
```

- [ ] **Step 1: Testy:** `devWorldMap` bez `devMode` odmítne (`DEV_MODE_ONLY`); sídla s jménem pána a mýtem, karavany s políčkem (`caravanPointCell`), znalost cizího rodu jen s `houseId`; `worldMapDrawing` – každá brána z `borderGates`, brody `seatSlot === 'ford'`, stezky z `trailPath` spojení uvnitř hranice, tloušťka z `caravanFlow`, stejný seed → týž objekt z mezipaměti.
- [ ] **Step 2–4:** FAIL → implementace → PASS. Stránka: session, `devMode` (jinak `notFound()`), SVG (body okraje jako `portPoint` v `/dev/skeleton` – společnou funkci přesunout do `lib/world-map.ts`, `/dev/skeleton` ji jen importuje), vrstvy zaškrtávátky (hranice, řeky, stezky, tok, sídla, karavany, znalost), `title` políčka jako `/dev/skeleton`, výřez `?x&y&size`. **Změřit** čas stránky (celý svět) – do zprávy (nad 2 s výkres do mezipaměti při startu nebo menší výchozí výřez).
- [ ] **Step 5:** mapa kódu (`world.md` – Mapa světa (vývojový mód); `accounts.md` – Vývojový režim: odkaz), kontroly, jeden malý snímek, commit `feat(web): grafická mapa světa ve vývojovém módu`.

### Task 12: Ráz krajiny (Sonnet)

Rozhodnutí plánu 9, 12 (příklad návrhu „Les a kopce“). Po Úlohách 5 a 6.

**Files:** Create `landscape/gist.ts` (`landscapeGist(landscape: Landscape): CellGist` – podíl `surface === SURFACE_CODES.forest`, rozpětí `heights` bez vody); Modify `application/step-campaigns.ts` (zprávy `travel` s rázem z krajiny, kterou bod už má – `campaignCells().mapOf`, nic se negeneruje navíc), `application/world-description.ts` (okolí: ráz jen políčkům, jejichž zpráva ho nemá – krajina přes port vzoru `CellLandscapeLookup` z `application/caravans.ts`, mezipaměť krajin `packages/server/src/landscape-cache.ts`), `world/description/rules-description.ts` (meze podle měření). Test: `landscape/__tests__/gist.test.ts`, `world-description.test.ts` (ráz jednou, druhé otevření krajinu negeneruje).

- [ ] Testy → FAIL → implementace → PASS. **Změřit** na seedech 1, 2, 3, 20270101 (200 map okolí): rozdělení podílu lesa a rozpětí výšek, meze nastavit tak, aby „les“, „háje“, „louky“ a „rovina“, „kopce“, „hory“ vyšly každé aspoň na 10 % map – tabulka do zprávy; čas prvního otevření popisu s 8 novými sousedy (nad 1 s ohlásit). Mapa kódu (`world.md` – Popis světa: Ráz krajiny), kontroly, `npm run test:db`, commit `feat(game): ráz krajiny v popisu světa`.

### Task 13: E2e – popis světa a mapa (Sonnet)

**Files:** Create `apps/web/e2e/world-description.spec.ts` – dev účet: ikona `world-toggle` vpravo od Kroniky, panel se otevře a zavře Esc, Kronika ho zavře; text obsahuje nadpis strany a okolí („nikdo z nás tam nebyl“ nebo ráz); po skoku v čase a výjezdu na sousední mapu (vzor `journey*.spec.ts`) popis zná sousední mapu; `/game/world-map` s `devMode` ukáže SVG (`data-testid="world-map"`), účet bez `devMode` dostane 404.

- [ ] Spec → běh `npm run test:e2e -- world-description` (sériově) → PASS, kontroly, commit `test(e2e): popis světa a mapa světa`.

### Task 14: Návrh, celé e2e a dokumenty (Sonnet)

**Files:** `docs/design/world-description.md` (stav „ve hře“, oddíl Rozhodnutí plánu 1–14 jako návrh Clauda, Ves syna beze změny – ověřit proti `world.md` – Ves syna a `sonCellNear`), `docs/code/world.md` (Popis světa, Mapa světa – kontrola proti kódu), `docs/code/web-ui.md` (Panel Svět), kontrola `docs/code/*` (`npm run check:docs`).

- [ ] Celé e2e (`npm run test:e2e`, sériově), všechny kontroly, commit `docs: popis světa ve hře`.

## Oznámit Martinovi (návrhy Clauda, které mění pravidla)

1. **Kupci vyprávějí o celé své cestě** – od průsmyku, kterým vjeli (nebo od místa, kde se otočili), po průsmyk, kterým vyjedou; ves na hlavní stezce tak za pár let zná velký kus sítě stezek a popis je dlouhý (panel se posouvá). Stav vsí na trase vědí z doby zastávky (kupci si zprávy předávají).
2. **Rody nemají jméno** – popis jmenuje ves a jejího pána v den zprávy („ves Hrušov, vládne jí Bořivoj“) místo „ves rodu Vršovců“; jméno rodu by byla nová mechanika.
3. **Okolí = mapa vsi a 8 sousedních map** každé živé vsi rodu; zapíše se při otevření popisu, po zániku vsi zůstane, jak bylo naposled.
4. **Výprava na trh a zásilka zná cestu už při odeslání** – cíl a mapy po cestě se zapíšou dnem odeslání (cíl rod zná z přehledu trhu).
5. **Správce cizí vsi popis nevidí** – znalost rodu je soukromá (jako v přehledu trhu).
6. **Bez klávesové zkratky** – všechna písmena jsou obsazená stavbami, kamerou a panely J, U.
7. **Ves v odříznuté krajině** má ikonu zašedlou („Kolem je jen odříznutá krajina.“).
8. **Popis nejmenuje mýto, karavany, lidi ani stavby** – jen vsi, pány, brody, rozcestí, průsmyky, soutoky, hranici a ráz krajiny okolí.

## Otázky pro Martina (seřazené)

Žádné – co plán potřebuje, rozhodl Martin 4. 12. 2026 (Martinova rozhodnutí 1–4); vlastní volby jsou návrhy Clauda v Oznámit Martinovi a v Rozhodnutí plánu.

## Rizika plánu

- **Objem zpráv kupců** – zastávka zapíše rodům vsí mapy ≈ 100–250 map; karavan je ≈ 100 ročně a staví v každé vsi na trase. Zápis dávkou po kroku, měření v Úloze 7; když krok zpomalí víc než o polovinu, ohlásit (možnosti – zapisovat jen mapy s místem a domyslet mezi nimi, nebo zprávy kupců jednou za den a rod).
- **Dlouhý popis** – rod se zprávami kupců z hlavní stezky zná stovky map; popis je strukturovaný a řazený podle dní cesty, ale může být dlouhý. Nezkracuje se (žádná mez navíc) – rozhodne Martin podle hry.
- **Sdílené soubory s mosty** (`step-campaigns.ts`, `market.ts`, `shipments.ts`, `icons.py`) – Úlohy 6, 8 a 12 nesmějí běžet souběžně s mosty 15, 17 a 18; jinak střet při slučování.
- **Ráz krajiny je drahý** (generování krajiny sousední mapy ≈ desetiny sekundy) – jen políčkům bez rázu, s mezipamětí; první otevření popisu nové vsi může trvat ≈ 1–3 s (Úloha 12 měří).
- **Únik informací** – popis nesmí prozradit držitele mapy, kterou rod dlouho neviděl, ani seed světa; snímek je ze dne zprávy a test hlídá klíče (Úlohy 3, 5).
- **Vývojová mapa celého světa** (≈ 31 000 map) – výkres kostry jednou na seed s mezipamětí; SVG s ≈ 6 000 čarami; měří Úloha 11.
