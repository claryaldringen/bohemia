# Cesty ke stavbám – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cesta ve vsi vzniká jen ke stavbě se vchodem – vyšlape se už během její stavby (odbočka z nejbližší cesty sítě s křižovatkou) a zarůstá jen se zánikem stavby; vyšlapanost, měsíční vznik cest z ní, úklid souběžných cest a pěšiny dne zmizí.

**Architecture:**

- **Cesta ke stavbě** (`paths/site-roads.ts`): po prvním dni práce na stavbě se vchodem (`Construction.done > 0`) najde Dijkstra na mřížce chodců (tytéž ceny kroku jako hledání tras) nejrychlejší chůzi od vchodu staveniště k nejbližší buňce živé pevné cesty; z buněk vznikne vyšlapaná cesta `formRoad` s napojením do `ATTACH_M` (rozdělí cestu sítě) a křižovatky dopočítá `updateJunctions`. Cesta nese `Road.siteId` (id stavby), s dokončením `Road.to` (klíč stavby, např. `dwelling:42`). Stavba se zkusí jednou (`Construction.siteRoadDone`).
- **Držené cesty** (`paths/held-roads.ts`): cesta s `to` stojící stavby, se `siteId` živé stavby nebo starší cesta končící u vchodu hotové stavby je připnutá; ostatní cesty se oklešťují od volných konců (konec bez jiné živé cesty) – co zbude, je držené. Stav cest (`settleRoadCondition`) už neplyne z provozu tras: držená cesta je plná, nedržená klesá o udržovací práh druhu za den (vyšlapaná zmizí za 5, upravená za 15, vozová za 30 let – `ROAD_DECAY` beze změny).
- **Slabá stopa je jen vzhled:** pohled (`village-view-roads.ts`) dá cestě se `siteId` krytí podle postupu stavby přes existující `SceneRoad.fade` – scéna se nemění, chodí se po ní rychleji od prvního dne (je to pevná vyšlapaná cesta).
- **Měsíční kontrola** zůstane jen: sčet návštěv a stavu cest (`settleVillageRoads`), zánik kusů na nule (`cutDeadRoads`), kusy pod stavbou (`abandonBlockedStretches`) a křižovatky. Vyšlapanost (`roads.wear`), vznik cest z ní, úklid sítě (souběžné cesty, copánky, pahýly, cesty k vchodům) a pěšiny dne (pohled i scéna) se smažou. Trasy a čas chůze zůstávají.
- **Převod** `building-paths` na konci `VILLAGE_MIGRATIONS`: smaže data vyšlapanosti, cestám končícím u vchodu hotové stavby dá `to`, rozestavěným stavbám `siteRoadDone` – cesty bez stavby pak zarůstají podle druhu.

**Tech Stack:** TypeScript 6 (strict), `packages/game` (doména, deterministická vrstva `paths/`, Vitest), `apps/web` (pohled, scéna Babylon.js – jen ubírání kódu), Playwright e2e.

**Spec:** `docs/design/building-paths.md` (schváleno Martinem 5. 12. 2026). Kontext: `docs/design/paths.md` (Pravidla, Vyšlapanost a vznik cesty, Zarůstání, Síť – kotvy, pahýly a úklid, Křižovatky, Vchody, Stavba přes cestu), mapa kódu `docs/code/village-roads.md`, `docs/code/village-core.md` (Převody starších vsí, Zlatý otisk), `docs/code/web-ui.md` (Trasy a vyšlapanost se doručují jen při změně), `docs/code/scene.md`.

## Výchozí měření (5. 12. 2026)

Sedm vsí testovacího světa z `bohemia_play` (den ≈ 3 747, 15–22 lidí) – výpis jen čtením (`BEGIN READ ONLY`), načtení use-casem `updateVillage` (převody jako web a worker), dopočet jednoho roku vcelku; podíl funkcí inkluzivně z profilu V8 (`node:inspector`, vzorek 200 µs). Měřeno 5. 12. 2026 19:32–19:33 bez testů jiných agentů, zátěž 3,5 → 2,8 (10 jader). Skript a výpisy: scratchpad `paths-perf/` (`dump.ts`, `measure.mts`, `out.txt`), ne v repu.

| Ves                 |    Rok vsi | Měsíční kontrola |   Z toho zmizí¹ | `wearRoadDue` | vznik `formRoadsKept` | úklid `tidyMonth` | sčet vyšlapanosti² | Trasy a chůze³ | Pěšiny ve scéně⁴ |
| ------------------- | ---------: | ---------------: | --------------: | ------------: | --------------------: | ----------------: | -----------------: | -------------: | ---------------: |
| Cestice (239 úseků) |      9,8 s |           20,9 % |     20,5–21,5 % |         3,5 % |                 6,8 % |             9,4 % |              0,7 % |           40 % |  9,3 ms / 6,8 kB |
| Meandr              |      3,2 s |           10,3 % |      9,7–11,8 % |         5,7 % |                 0,9 % |             1,8 % |              1,8 % |           38 % |  6,1 ms / 5,3 kB |
| Niva                |      1,3 s |            7,9 % |       7,2–8,8 % |         3,8 % |                 0,0 % |             2,1 % |              1,0 % |           16 % |  2,1 ms / 2,0 kB |
| Poříčí              |      2,8 s |           13,7 % |     13,1–14,6 % |         5,5 % |                 0,8 % |             5,7 % |              1,0 % |           36 % |  4,2 ms / 3,9 kB |
| Průsmyk             |      7,6 s |           13,1 % |     12,6–16,2 % |         4,6 % |                 2,3 % |             1,5 % |              3,5 % |           54 % |  7,8 ms / 7,2 kB |
| Soutok (224 úseků)  |      4,5 s |            7,6 % |       7,2–7,9 % |         3,6 % |                 0,6 % |             2,7 % |              0,3 % |           56 % |  4,5 ms / 4,1 kB |
| Suchdol             |      4,4 s |           15,4 % |     15,2–18,7 % |         7,1 % |                 3,4 % |             1,3 % |              3,7 % |           52 % |  9,5 ms / 9,5 kB |
| **Celkem**          | **33,6 s** |       **14,5 %** | **14,1–16,1 %** |               |                       |                   |                    |       **46 %** |                  |

¹ Měsíční kontrola a denní práce do vyšlapanosti bez toho, co zůstává (zánik `cutDeadRoads`, kusy pod stavbou, křižovatky, stav cest, návštěvy); rozpětí podle toho, kolik sčtu `settleVillageWear` běží v měsíční kontrole a kolik před přepočtem tras. ² `trafficField` + `settleWear` + `trafficOnRoads`. ³ `refreshWalkDistancesSteps` – přepočet tras a vzdáleností chůze, zůstává (nepřímo se změní: síť už nebere vyšlapanost). ⁴ Za každé přestavění v prohlížeči: `routeLinesOf` + `dayPathRibbons` ×2 + `dayPathTrack` (čistý TS, bez stavby meshů v Babylonu) / velikost `wear.cells` v pohledu vsi.

Závěr: vyšlapávání a úklid sítě berou ≈ 14–16 % dopočtu roku vsi (7–22 % podle vsi; nejvíc tam, kde je hodně úseků), pěšiny dne ve scéně 2–10 ms na přestavění a 2–10 kB pohledu. Nově přibude hledání odbočky – jedna mřížka a Dijkstra na stavbu se vchodem (pár za rok). Největší zbývající část je přepočet tras a chůze (46 %).

## Otázky pro Martina

Každá úloha, kterou otázka mění, platí bez odpovědi podle sloupce „Bez odpovědi“ (doslovný návrh nebo doporučení); odpověď jen přidá podmíněnou úlohu nebo jeden krok.

| #   | Otázka                                                                                                                                                                              | Doporučení                                                                                                                                                                                                              | Bez odpovědi                                                   | Úloha          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | -------------- |
| 1   | Kostel, molo, lom a most dnes vchod nemají (vchod mají obydlí a dílny, dvorec, hřbitov, ohrada, humno, modla, svatyně) – mají dostat cestu ke stavbě? A milíř v lese a obilné jámy? | Kostel, molo a lom ano (chodí se k nim – dostanou vchod: kostel průčelím, molo koncem na břehu, lom okrajem výchozu u vsi), most cestou k bližšímu konci; milíř a jámy ne (milíř je dočasný v lese, jámy leží u obydlí) | jen dnešní vchody (návrh: „dnešní vchody staveb“)              | 8              |
| 2   | Nová ves nemá žádnou cestu – kam se napojí stavby, než nějaká vznikne?                                                                                                              | První stavba vsi cestu nemá; další se napojí na nejbližší cestu, a dokud žádná není, na vchod nejbližší stojící stavby (tak vznikne první kus sítě)                                                                     | doporučení                                                     | 3              |
| 3   | Hráč zruší rozestavěnou stavbu se slabou stopou – zaroste stopa za plných 5 let jako vyšlapaná cesta?                                                                               | Ne – za tolik, kolik jí stavba dala (stavba v pětině → stopa zaroste za rok); plynule bledne dál z té síly, jakou měla                                                                                                  | 5 let (doslovně pravidlo 3)                                    | 3 (jeden krok) |
| 4   | Stavba postavená přes cestu: kus pod ní dnes zmizí do roka a objížďku vyšlapali lidé chůzí – to teď nebude. Má vzniknout objížďka?                                                  | Ano – objížďka kolem staveniště se vyšlape během stavby jako cesta ke stavbě (od jednoho konce přerušené cesty k druhému); bez ní zůstane cesta přerušená                                                               | cesta zůstane přerušená, oba kusy drží stavby, ke kterým vedou | 9              |

Rozhodnutí bez dopadu na pravidla – **návrh Clauda** (zapsat do `building-paths.md`, sekce Implementace):

- Cesta vznikne ve večer prvního dne práce (`afterWorkDay`, před dokončením staveb), takže ji má i stavba hotová za jediný den. Rychlejší chůze po ní se do vzdáleností práce promítne s přepočtem tras jako u každé změny cest – 1. den dalšího měsíce (Martin 8. 11. 2026 – změna mapy tras počká na nový měsíc).
- Stopa: krytí = postup stavby (`done / cost`) po desetinách, nejméně 0,2; s ostatním blednutím (`fade`) se bere menší.
- Kam se odbočka napojí: k buňce kterékoli živé pevné cesty (i zemské stezky a vozové); vede-li cesta už do `ROAD_ANCHORS.entranceM` od vchodu, nic nevznikne. Kratší než `ROAD_ACCESS.minM` nevznikne. Nenajde-li se chůze (vchod za vodou bez brodu, v ohradě), cesta nevznikne a stavba se nezkouší znovu.
- Držení cesty se posuzuje při sčtu (1. den v měsíci a před přepočtem tras) za celý interval – stavba spadlá uprostřed měsíce zarůstá od jeho začátku (rozdíl ≤ 30 dní z 5 let). Okruhy mezi křižovatkami zůstávají (nemají volný konec).
- Spojování cest v uzlu (`mergeRoadChains`) nespojí cesty s různým `siteId` / `to` – jinak by stopa nebo držení přešlo na cizí kus.
- Provoz tras ani jízdy vozů už stav cesty nedrží (pravidla 2, 3 a 5 návrhu). Příznak vozové cesty z jízd (`markCartRoads`) a čísla jízd zůstávají.
- Slévání tras uvnitř jednoho hledání (`addTrip` – čerstvě vyšlapané buňky zlevní) zůstává – je to výpočet tras; uložená vyšlapanost do hledání ani do chůze nevstupuje (čáry tras mají sílu pěšiny 0).
- Kronika: vyšlapaná cesta z chůze ani cesta k vchodu už nevzniká – nové zápisy `road-formed` nebudou (typ zůstane kvůli starým zápisům); zápisy zarůstání zůstanou.
- Rozestavěné stavby při převodu cestu nedostanou (pravidlo 5: „Stavbám bez cesty ji převod nedostaví“).
- Jednorázové přestavby sítě starých vsí (`withRoadsRebuiltSteps`, `withRoadsRepairedSteps`) a úklid ve `withRoadsV2` zmizí – stojí na vyšlapanosti a úklidu; převod nastaví jejich příznaky a cesty nechá, jak jsou.

## Global Constraints

- Soubory v `packages/game/src/domain/village/paths/` jsou deterministická vrstva – jen `det-math.ts`, žádné `Math.sin/cos/atan2/hypot/log` ani `**` (hlídá ESLint); žádné `Date.now()`, `Math.random()`.
- Hexagon: doména neimportuje use-casy ani infrastrukturu; web jen zobrazuje (server je jediná autorita).
- Stav vsi: nové části volitelné (`Road.siteId?`, `Road.to?`, `VillageRoads.settledDay?`, `Construction.siteRoadDone?`); převod jen položkou **na konec** `VILLAGE_MIGRATIONS`, jednorázový, idempotentní, vstup nemění.
- Determinismus: výsledek nezávisí na kouscích dopočtu (zlatý otisk „vcelku i po 37 dnech“).
- Čísla pravidel jen v `rules*.ts` s odkazem na sekci návrhu – zarůstání `ROAD_DECAY` (5 / 15 / 30 let) se nemění; vzhledová čísla stopy patří do pohledu.
- Zlaté otisky vsi (`village-golden.test.ts` `EXPECTED_YEAR_1`, `village-golden-long.test.ts` `EXPECTED_YEAR_2/3`) se smějí přepsat jen v úlohách, které mění chování (2, 3, 4, podmíněně 8 a 9) – do 1. 1. 2027 smíme (krajina se nemění); zlaté otisky krajiny, překážek a kostry světa se měnit nesmějí; úklid (Úloha 7) otisk nemění.
- Nepřidávat pravidla, o která Martin nežádal; v dokumentech Martinova slova s datem, vlastní rozhodnutí „návrh Clauda“.
- Komentáře a dokumenty česky, identifikátory anglicky, krátká pomlčka „–“; Conventional Commits česky s `Co-Authored-By`.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; u změn simulace (Úlohy 2–5, 7–9) i `npm run test:slow`; u změn pohledu a scény (Úloha 6) i `npm run test:e2e`. Měřit a pouštět e2e / pomalé testy jen, když neběží testy jiných agentů (`pgrep -f "^node .*\.bin/[v]itest"`, `pgrep -f "^node .*\.bin/[t]urbo (test|run)"`, `pgrep -f "node_modules/.bin/[p]laywright test"`).
- Scéna: Babylon jen z konkrétních modulů, kreslí se jen při změně.
- Výstupy příkazů ořezávat (`| tail`), z `docs/code/` číst jen potřebnou sekci (`grep -n`).

## Review Focus

- **Stavba hotová v den zahájení** (malá modla, humno s dostatkem rukou) – cesta musí vzniknout a být rovnou plná s `to` (Úloha 3, test `stavba hotová za jediný den má plnou cestu`).
- **Vchod, který se později posune** – branka ohrady a hřbitova míří k nejbližšímu obydlí, nové obydlí ji otočí; cesta stojící stavby nesmí začít zarůstat (Úloha 2, test `cesta s to drží i po posunu branky`).
- **Stavba bez dosažitelné cesty** (za vodou bez brodu, uvnitř ohrady) – žádná cesta, žádné denní hledání znovu, žádná výjimka (Úloha 3, test `nedosažitelný vchod – bez cesty a jen jeden pokus`).
- **Dopočet po kouscích** – cesta ke stavbě, křižovatka i stav cest stejné vcelku i po kouscích (Úloha 3, test `cesta ke stavbě vcelku i po kouscích`; zlatý otisk po 37 dnech).
- **Zánik stavby na rameni křižovatky** – odbočka zarůstá, kmen a ostatní odbočky ne, křižovatka zůstane, dokud zarůstající rameno leží, a uzel se pak nespojí přes cizí `to` (Úloha 2, test `zbořené obydlí – zarůstá jen jeho odbočka`; Úloha 3, test `spojení v uzlu nespojí různé stavby`).

---

## Struktura souborů

| Soubor                                                                                                                                  | Co v něm bude                                                                                      |
| --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `packages/game/src/domain/village/paths/building-entrances.ts` (nový)                                                                   | vchody staveb a stavenišť ze `PathVillage`, klíče stojících staveb                                 |
| `packages/game/src/domain/village/paths/held-roads.ts` (nový)                                                                           | držené cesty – připnutí a oklešťování od volných konců                                             |
| `packages/game/src/domain/village/paths/site-roads.ts` (nový)                                                                           | hledání osy odbočky, den cest ke stavbám, dokončení a zrušení stavby                               |
| `packages/game/src/domain/village/paths/visits.ts` (nový, Úloha 7)                                                                      | `accrueVisits`, `withVisitsSeed` přesunuté z `wear.ts`                                             |
| `paths/road-condition.ts`, `paths/village.ts`, `paths/roads.ts`, `paths/roads-form.ts`                                                  | stav cest z držení, sčet bez vyšlapanosti, měsíční kontrola bez vzniku a úklidu, `mergeRoadChains` |
| `core/simulate.ts`, `core/simulate-build.ts`, `buildings/cancel-construction.ts`, `core/migrations.ts`                                  | volání dne, dokončení a zrušení stavby, převod                                                     |
| `types/types-roads.ts`, `types/types-construction.ts`                                                                                   | nová volitelná pole, smazání `RoadWear` a spol. (Úloha 7)                                          |
| `apps/web/lib/village-view-roads.ts`, `village-view-scene*.ts`, `scene-routes.ts`, `scene/path-renderer.ts`, `scene/landscape-scene.ts` | stopa v pohledu, pryč vyšlapanost a pěšiny dne                                                     |

---

### Task 1: Vchody staveb a držené cesty (čisté funkce)

**Files:**

- Create: `packages/game/src/domain/village/paths/building-entrances.ts`, `packages/game/src/domain/village/paths/held-roads.ts`
- Modify: `packages/game/src/domain/village/types/types-roads.ts` (`Road.siteId?`, `Road.to?`)
- Test: `packages/game/src/domain/village/paths/__tests__/building-entrances.test.ts`, `.../__tests__/held-roads.test.ts`

**Interfaces:**

- Produces:
  - `Road.siteId?: number` – id stavby (`Construction.id`), ke které se cesta vyšlapává; `Road.to?: string` – klíč stavby, ke které cesta vede.
  - `interface BuildingEntrance { key: string; x: number; z: number; built: boolean }` – klíče `dwelling:<id>`, `cemetery:<id>`, `pen:<id>`, `threshing-floor:<id>`, `idol:<id>`, `shrine:<id>`; rozestavěné obydlí `site:<id stavby>` (`built: false`).
  - `villageEntrances(village: PathVillage): BuildingEntrance[]` – vchody stejnými funkcemi jako cíle tras v `network-targets.ts`: obydlí `gateOf` z `villageBuildings(village)` (i rozestavěná), hřbitov `cemeteryEntrance(c, village.dwellings)`, ohrada `penSquaresEntrance(penPathSquares(p), penGateToward(…, village.dwellings))`, humno `threshingFloorEntrance(position)`, modla a svatyně `sacredEntrance(b)`; hřbitov, ohrada, humno a posvátná stavba i nehotové (`built: false`), klíč stejný jako hotové.
  - `standingBuildingKeys(state: VillageState): Set<string>` – klíče hotových stojících staveb (obydlí, hřbitovy, ohrady, humna, posvátné stavby – ty, které stav drží; spadlé a zbořené ve stavu nejsou).
  - `interface HeldContext { standing: ReadonlySet<string>; sites: ReadonlySet<number>; entrances: readonly RoadPoint[]; fixed: ReadonlySet<number> }` – `sites` = id stavebních prací ve stavu, `entrances` = vchody hotových staveb (`villageEntrances(…).filter((e) => e.built)`), `fixed` = `fixedRoadIds(…)`.
  - `heldRoadIds(roads: VillageRoads, ctx: HeldContext): Set<number>`.

- [ ] **Step 1: Napiš padající testy**

```ts
// held-roads.test.ts – síť: kmen A (dvorec→uzel U), odbočky B (U→obydlí 7, to 'dwelling:7'), C (U→ohrada 3, to 'pen:3'), D (U→volný konec, bez to)
it('drží kmen a odbočky ke stojícím stavbám, volnou odbočku ne', () => {
  expect(
    heldRoadIds(roads, {
      standing: new Set(['dwelling:1', 'dwelling:7', 'pen:3']),
      sites: new Set(),
      fixed: new Set(),
    }),
  ).toEqual(new Set([A.id, B.id, C.id]));
});
it('zbořené obydlí – zarůstá jen jeho odbočka', () => {
  expect(
    heldRoadIds(roads, {
      standing: new Set(['dwelling:1', 'pen:3']),
      sites: new Set(),
      fixed: new Set(),
    }),
  ).toEqual(new Set([A.id, C.id]));
});
it('rozestavěná stavba drží svou stopu', () => {
  /* B se siteId 9, sites {9}, bez to → drženo */
});
it('vylepšovaný úsek a zemská stezka drží, i když nikam nevedou', () => {
  /* D ve fixed */
});
it('okleštění jde řetězem – volná cesta za volnou cestou', () => {
  /* U→E→volno: E i U→E pryč */
});
it('starší cesta bez to drží, končí-li u vchodu hotové stavby', () => {
  /* D s koncem 2 m od entrances[0] */
});
// building-entrances.test.ts
it('vchod obydlí je brána gateOf, rozestavěné má klíč site:<id>', () => {
  /* PathVillage se 2 obydlími, 1 stavbou */
});
it('standingBuildingKeys – spadlá ohrada chybí', () => {
  /* stav bez ohrady 3 */
});
```

- [ ] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/held-roads.test.ts packages/game/src/domain/village/paths/__tests__/building-entrances.test.ts` – FAIL (moduly neexistují).
- [ ] **Step 3: Implementuj `villageEntrances`, `standingBuildingKeys`, `heldRoadIds`.** Algoritmus `heldRoadIds`: graf živých cest (`!abandoned`, ≥ 2 body; spojka `link` jako cesta), konce podle `endKey` (cm – jako `liveEnds` v `roads-stubs.ts`). Připnutá je cesta v `fixed`, se `siteId ∈ sites`, s `to ∈ standing`, nebo bez `to`, jejíž konec leží do `ROAD_ANCHORS.entranceM` od některého bodu `entrances` (starší cesty – jako dnešní `endsAtEntrance`). Opakuj, dokud se něco mění: nepřipnutá cesta, jejíž některý konec nesdílí žádná jiná nevyřazená cesta, se vyřadí. Vrátí nevyřazené. Bez `Math.*` mimo det-math.
- [ ] **Step 4:** testy z kroku 2 – PASS.
- [ ] **Step 5: Commit** `feat(game): vchody staveb a držené cesty` (soubory úlohy).

### Task 2: Stav cest z držení, ne z provozu

**Files:**

- Modify: `paths/road-condition.ts` (`settleRoadCondition`), `paths/village.ts` (`settleVillageRoads`, volání v `refreshWalkDistancesSteps`), `paths/roads.ts` (`roadsMonthRunSteps` – sčet), `types/types-roads.ts` (`VillageRoads.settledDay?`)
- Test: `paths/__tests__/road-condition.test.ts`, `paths/__tests__/held-village.test.ts` (nový)

**Interfaces:**

- Consumes: `heldRoadIds`, `standingBuildingKeys` (Úloha 1).
- Produces:
  - `settleRoadCondition(roads: VillageRoads, constructions: readonly Construction[], trails: readonly Trail[] | undefined, held: ReadonlySet<number>, from: number, to: number): void` – cesta v `held` má plný stav, ostatní (mimo `fixed` a `link`) přičtou `(0 − keep) × dny`; opuštěný úsek jako dřív; parametry `traffic` a `entrances` zmizí, `cartTraffic` se nepoužije.
  - `VillageRoads.settledDay?: number` – den posledního sčtu návštěv a stavu cest; chybí → `roads.wear?.day ?? day`.
  - `settleVillageRoads(state: VillageState, day: number, landscape: Landscape): void` – `accrueVisits` za `day − settledDay` (beze změny čísel) a `settleRoadCondition` s `heldRoadIds`, pak `settledDay = day`. Volá se tam, kde dnes `settleVillageWear` (1. den v měsíci v `roadsMonthRunSteps`, před přepočtem a převážením tras v `refreshWalkDistancesSteps`); `settleVillageWear` do Úlohy 4 sčítá jen vyšlapanost.

- [ ] **Step 1: Napiš padající testy**

```ts
// road-condition.test.ts (přepiš testy provozu)
it('držená cesta zůstane plná i bez provozu', () => {
  settleRoadCondition(r, [], undefined, new Set([road.id]), 0, 3000);
  expect(road.condition).toBeUndefined();
});
it.each([
  ['trodden', 5],
  ['improved', 15],
  ['wagon', 30],
])('nedržená %s zmizí za %i let', (grade, years) => {
  // po (years × 365,25 − 1) dnech stav > 0, po years × 365,25 dnech všechny kusy c = 0
});
// held-village.test.ts – ves z fixture s obydlím a cestou s to
it('cesta s to drží i po posunu branky', () => {
  /* nové obydlí blíž ohradě → branka jinde; po 400 dnech stav odbočky plný */
});
it('zbořené obydlí – zarůstá jen jeho odbočka', () => {
  /* stav bez obydlí → po roce condition odbočky < plná, kmen plný */
});
```

- [ ] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/road-condition.test.ts packages/game/src/domain/village/paths/__tests__/held-village.test.ts` – FAIL.
- [ ] **Step 3: Implementuj** podle Interfaces; `trafficOnRoads` a `pieceTraffic` zůstanou do Úlohy 7 jen pro starší testy, simulace je nevolá.
- [ ] **Step 4:** testy – PASS; `npm run test` celé (`| tail -20`).
- [ ] **Step 5: Zlaté otisky.** `npx vitest run packages/game/src/domain/village/core/__tests__/village-golden.test.ts` – nový `EXPECTED_YEAR_1` z hlášky; `npm run test:slow` – `EXPECTED_YEAR_2/3`. Do komentáře testu řádek „5. 12. 2026 – stav cest drží stavby, ne provoz (building-paths.md – Pravidlo 3); dřív <otisk>“.
- [ ] **Step 6: Docs** – `docs/code/village-roads.md`, odrážka stavu cest (`settleRoadCondition`, Zarůstání): držení stavbou, `settledDay`.
- [ ] **Step 7: Commit** `feat(game): cesty drží stavby, ne provoz` – v těle příčina změny otisků.

### Task 3: Cesta ke stavbě během stavby

**Files:**

- Create: `paths/site-roads.ts`
- Modify: `types/types-construction.ts` (`Construction.siteRoadDone?: true`), `paths/village.ts` (`villageWalkGrid`), `paths/roads.ts` (`refreshJunctions` vytažená z `tidyMonth`), `paths/roads-form.ts` (`mergeRoadChains`), `core/simulate.ts` (`afterWorkDay`), `core/simulate-build.ts` (`finishConstructions`), `buildings/cancel-construction.ts` (`dropSite`), `paths/index.ts`
- Test: `paths/__tests__/site-roads.test.ts`, `paths/__tests__/site-roads-village.test.ts`

**Interfaces:**

- Consumes: `villageEntrances` (Úloha 1), `heldRoadIds` přes `settleVillageRoads` (Úloha 2), `formRoad`, `ATTACH_M`, `roadMask`, `villageGrid`, `quantizedStep` / `NEIGHBOURS_8` (`network-search.ts` – vystav malou funkci `stepCostBetween(grid, cost, a, b)` místo kopie `stepCost`).
- Produces:
  - `SITE_ROAD_KINDS: ReadonlySet<ConstructionKind>` = `dwelling`, `rebuild`, `cemetery`, `pen`, `threshing-floor`, `idol`, `shrine` (Otázka 1 ji rozšíří).
  - `siteKeyOf(c: Construction): string | null` – klíč vchodu staveniště ve `villageEntrances`: obydlí `site:<c.id>`, `rebuild` `dwelling:<c.dwellingId>`, `cemetery:<c.cemeteryId>`, `pen:<c.penId>`, `threshing-floor:<c.id>`, `idol|shrine:<c.id>`; jiný druh `null`.
  - `siteRoadAxis(grid: Grid, from: readonly number[], goal: Uint8Array): RoadPoint[] | null` – Dijkstra z buněk vchodu (8-okolí, cena kroku jako hledání tras, shoda → nižší index buňky) k první buňce s `goal[c] = 1`; body středů buněk od vchodu k cíli, nedosažitelné `null`.
  - `villageWalkGrid(state, day, landscape, obstacles): { grid: Grid; village: PathVillage } | null` – mřížka jako pro trasy (`villageNetworkInput` + `villageGrid`), bez vyšlapanosti.
  - `siteRoadsDay(state: VillageState, day: number, landscape: Landscape | null, obstacles: ObstacleLayer | null): void` – pro každou stavbu z `SITE_ROAD_KINDS` s `done > 0` bez `siteRoadDone`: nastaví `siteRoadDone`; když u vchodu (`villageEntrances`, klíč `site:<id>` nebo klíč stavby) nekončí ani nevede živá cesta do `ROAD_ANCHORS.entranceM`, hledá `siteRoadAxis` k maskě živých cest (`roadMask`, bez opuštěných); síť bez cesty → cíl vchody stojících staveb (Otázka 2), stavba bez stojící stavby → nic. Osa → `formRoad(roads, points, false, ATTACH_M, day, () => 0, context, ROAD_ACCESS.minM)` (k síti bez cesty `joinEnd = false`), nová cesta dostane `siteId`; pak `refreshJunctions(state, day, landscape)`. Mřížka jen, když je co hledat (jednou za den).
  - `refreshJunctions(state: VillageState, day: number, landscape: Landscape): boolean` – `updateJunctions` s týmiž `JunctionRoads` jako dnes `junctions()` v `tidyMonth` (vchody z `villageEntrances` místo kotev tras).
  - `finishSiteRoad(roads: VillageRoads | undefined, constructionId: number, to: string): void` – cesta se `siteId` dostane `to`, `siteId` zmizí. Volá `finishConstructions` u každé dokončené stavby z `SITE_ROAD_KINDS` s klíčem nové stavby (obydlí `dwelling:<nové id>`, `rebuild` → přestavěné obydlí, `cemetery:<cemeteryId>`, `pen:<penId>`, `threshing-floor:<id>`, `idol|shrine:<id>`).
  - `releaseSiteRoad(roads: VillageRoads | undefined, constructionId: number, progress: number): void` – zrušení (`dropSite`): smaže `siteId`; s odpovědí „ano“ na Otázku 3 navíc stav všech kusů `roadFullCondition × max(0,2; progress)`.
  - `mergeRoadChains` nespojí dvě cesty, které se liší v `siteId` nebo `to`.
- Pořadí dne: `siteRoadsDay` v `afterWorkDay` těsně před `finishConstructions`.

- [ ] **Step 1: Napiš padající testy**

```ts
// site-roads.test.ts (mřížka 20×20, cena 1, cesta = sloupec 15)
it('siteRoadAxis vede k nejrychlejší cestě, ne k nejbližší vzdušnou čarou', () => {
  /* plot mezi vchodem a bližší cestou */
});
it('nedosažitelný vchod → null', () => {});
// site-roads-village.test.ts (ves s krajinou jako wear-village.test.ts / paths-village fixture)
it('cesta ke stavbě vznikne prvním dnem práce a napojí se křižovatkou', () => {
  // obydlí umístěné 40 m od cesty; po dni s done > 0: cesta se siteId = c.id, konec na ose staré cesty, roads.junctions má uzel s 3 rameny
});
it('stavba se zkouší jednou', () => {
  /* siteRoadDone; druhý den žádné nové id cesty */
});
it('stavba hotová za jediný den má plnou cestu', () => {
  /* modla s done ≥ cost týž den → cesta s to 'idol:<id>', bez siteId */
});
it('nedosažitelný vchod – bez cesty a jen jeden pokus', () => {});
it('zrušená stavba – stopa bez siteId začne zarůstat', () => {
  /* po sčtu condition < plná */
});
it('spojení v uzlu nespojí různé stavby', () => {
  /* uzel se 2 konci cest s to 'dwelling:1' a 'dwelling:2' zůstane uzlem */
});
it('cesta ke stavbě vcelku i po kouscích', () => {
  /* advanceVillage 60 dní vcelku × po 7 dnech – JSON roads shodný */
});
```

- [ ] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/site-roads.test.ts packages/game/src/domain/village/paths/__tests__/site-roads-village.test.ts` – FAIL.
- [ ] **Step 3: Implementuj** podle Interfaces (nový soubor v deterministické vrstvě; `refreshJunctions` jako export z `roads.ts`, `tidyMonth` ji volá místo vnitřní `junctions()`).
- [ ] **Step 4:** testy – PASS; `npm run test` (`| tail -20`).
- [ ] **Step 5: Zlaté otisky** jako Úloha 2, krok 5 – řádek „cesty ke stavbám (building-paths.md – Pravidlo 1)“.
- [ ] **Step 6: Docs** – `docs/code/village-roads.md`: nová odrážka „Cesta ke stavbě“ (`site-roads.ts`, `siteRoadsDay`, `siteId` / `to`, `refreshJunctions`); `docs/code/village-core.md` – pořadí dne (`afterWorkDay`); `docs/code/village-buildings.md` – dokončení a zrušení stavby.
- [ ] **Step 7: Commit** `feat(game): cesta ke stavbě se vyšlape během stavby`.

### Task 4: Simulace bez vyšlapanosti a úklidu sítě

**Files:**

- Modify: `paths/roads.ts` (`roadsMonthSteps` → jen sčet, zánik, kusy pod stavbou, křižovatky; `roadsDay` bez `addWearLabor`; roční kontrola bez `addCartWear`), `paths/village.ts` (bez `settleVillageWear`, `villageWear`; `villageRouteLines`, síť bez vyšlapanosti), `paths/network.ts` + `network-types.ts` (`PathNetworkInput.wear` pryč), `paths/route-paths.ts` (`routePaths(routes, cellM)` – síla 0), `core/simulate.ts`, `steward/steward.ts`, `steward/steward-son.ts` (bez `flushWear`), `apps/web/lib/scene-routes.ts` (`routeLinesOf` volá `routePaths(list, cellM)`), `packages/game/scripts/road-report.ts`
- Test: smazat nebo přepsat testy vzniku z vyšlapanosti a úklidu, které běží přes simulaci (`wear-village.test.ts`, `road-form-wear.test.ts`, části `roads.test.ts`, `road-detour.test.ts`, `road-gate.test.ts`, `road-junctions.test.ts`, `paths-network.test.ts`, `roads-year.test.ts`, `paths-cart.test.ts`, `update-village-roads.test.ts`)

**Interfaces:**

- Consumes: `settleVillageRoads` (Úloha 2), `refreshJunctions` (Úloha 3).
- Produces: `roadsMonthSteps(state, day, landscape, obstacles)` – 1. den v měsíci: `settleVillageRoads` → `cutDeadRoads` (+ `mergeRoadChains`) → `abandonBlockedStretches` → `refreshJunctions`, když se cesty změnily. `routePaths(routes: readonly StoredRoute[], cellM: number): PathLine[]`. Jednorázová přestavba (`roadsMonthRun` s `rebuild`) zůstane beze změny do Úlohy 7.

- [ ] **Step 1: Napiš padající test**

```ts
// roads.test.ts
it('měsíční kontrola nezaloží cestu z chůze', () => {
  // ves s trasou 10 cest denně mimo cesty, dopočet 2 roky → žádná nová cesta bez siteId/to, roads.wear se nemění
});
```

- [ ] **Step 2:** test – FAIL (dnes cesta vznikne).
- [ ] **Step 3: Implementuj** podle Interfaces; testy vyšlapanosti, které testují mazaný kód přes simulaci, smaž (čisté funkce `wear.ts`, `roads-tidy.ts` atd. a jejich testy maže až Úloha 7).
- [ ] **Step 4:** `npm run test`, `npm run typecheck` – PASS.
- [ ] **Step 5: Zlaté otisky** jako Úloha 2, krok 5 – řádek „bez vyšlapanosti a úklidu sítě (building-paths.md – Pravidlo 2)“.
- [ ] **Step 6: Docs** – `docs/code/village-roads.md`: odrážky vyšlapanosti, vzniku a úklidu označ „do 5. 12. 2026“ a přesuň do sekce historie v témže souboru (nebo smaž, kde je popis jen implementace); měsíční kontrola nově.
- [ ] **Step 7: Commit** `feat(game): cesty už nevznikají z chůze`.

### Task 5: Převod `building-paths`

**Files:**

- Modify: `packages/game/src/domain/village/core/migrations.ts` (položka na konec), `paths/site-roads.ts` (`withBuildingPaths`)
- Test: `core/__tests__/migrations.test.ts`, `paths/__tests__/site-roads-migration.test.ts`

**Interfaces:**

- Consumes: `villageEntrances`, `standingBuildingKeys`, `SITE_ROAD_KINDS`.
- Produces: `withBuildingPaths(state: VillageState, landscape: Landscape): VillageState` a položka `{ id: 'building-paths', since: '2026-12-05', loadOnly: true, run }` (potřebuje krajinu – `pathVillageOf`). Kopie stavu: smaže `roads.wear`, `roads.lostRuns`, `roads.tidyKey`; `settledDay = wear.day` (bez vyšlapanosti `lastDay + 1`); živá cesta bez `to`, jejíž konec leží do `ROAD_ANCHORS.entranceM` od vchodu hotové stavby, dostane `to` (víc vchodů → nejbližší, shoda → menší klíč); stavby z `SITE_ROAD_KINDS` dostanou `siteRoadDone`. Ves bez `roads` a ves už převedená (`roads.settledDay !== undefined && !roads.wear`) → týž objekt.

- [ ] **Step 1: Napiš padající testy** – `převod smaže vyšlapanost a dá cestám u vchodu klíč stavby`, `převod je idempotentní (týž objekt)`, `cesta k vodě po převodu za 5 let zaroste` (dopočet 5 × 365 dní, cesta pryč), `rozestavěná stavba po převodu cestu nedostane`; v `migrations.test.ts` poslední id `building-paths`.
- [ ] **Step 2:** testy – FAIL.
- [ ] **Step 3: Implementuj.**
- [ ] **Step 4:** testy – PASS; `npm run test` (`| tail -20`); `npm run test:slow` (otisky se nemění – zlatá ves převodem neprochází).
- [ ] **Step 5: Docs** – `docs/code/village-core.md`, tabulka převodů: řádek `building-paths – withBuildingPaths`; `wear-seed` a `wear-cells` s poznámkou „data smaže building-paths“.
- [ ] **Step 6: Commit** `feat(game): převod vsí na cesty ke stavbám`.

### Task 6: Pohled a scéna bez pěšin dne, stopa podle postupu stavby

**Files:**

- Modify: `apps/web/lib/village-view-roads.ts` (`fadeOf` se stopou stavby), `apps/web/lib/village-view-scene.ts` (bez `wear`), `apps/web/lib/village-view-scene-types.ts` (`SceneVillage.wear`, `SceneWear` pryč), `apps/web/lib/scene-routes.ts` (`KnownSceneData` bez `wearDay`, `wearCellM`; `trimKnownSceneData`, `keepSceneData`, `lostSceneData` jen trasy), `apps/web/lib/village-input.ts` a `apps/web/app/game/actions/village.ts` (známá data bez vyšlapanosti), `apps/web/components/game/village-game/use-village-sync.ts`, `apps/web/lib/scene/path-renderer.ts` (pryč `dayPathRibbons` / `dayPathTrack` / `initialTrack` / `pathTrack` / pásy pěšin; chodec po trasách a pevných cestách zůstává; síť v klientu jen pro teplotní mapu vývojové stránky), `apps/web/lib/scene/path-ribbon.ts` (pryč funkce pěšin dne, pásy cest zůstávají), `apps/web/lib/scene/landscape-scene.ts` (předání pásu pěšin polím pryč), `apps/web/app/dev/landscape/DevVillagePreview.tsx`
- Test: `apps/web/lib/__tests__/scene-routes.test.ts`, `apps/web/lib/scene/__tests__/path-ribbon.test.ts`, `apps/web/lib/__tests__/village-view.test.ts` (nový případ stopy), `apps/web/lib/__tests__/village-input.test.ts`

**Interfaces:**

- Consumes: `Road.siteId` (Úloha 3), `routePaths(routes, cellM)` (Úloha 4).
- Produces: `SceneRoad.fade` pro cestu se `siteId` rozestavěné stavby = všechny body krytí `max(SITE_TRACE_MIN, round(10 × done / cost) / 10)`, `SITE_TRACE_MIN = 0.2` (konstanta v `village-view-roads.ts`, jen vzhled), s blednutím ze stavu menší z obou; `routeLinesOf(scene, cellM)` bez vyšlapanosti (čáry tras síly 0 pro chodce).

- [ ] **Step 1: Napiš padající testy** – `stopa rozestavěné stavby má krytí podle postupu` (done/cost 0,05 → 0,2; 0,46 → 0,5; hotová → bez fade), `pohled vsi neobsahuje vyšlapanost`, `známá data dotazu bez wearDay` (scene-routes, village-input).
- [ ] **Step 2:** `npx vitest run apps/web/lib/__tests__/village-view.test.ts apps/web/lib/__tests__/scene-routes.test.ts apps/web/lib/__tests__/village-input.test.ts` – FAIL.
- [ ] **Step 3: Implementuj** podle Files; scéna nesmí přidat kreslení mimo změnu (klíč cest `road-works-layout.ts` už nese `fade`).
- [ ] **Step 4:** `npm run test`, `npm run typecheck`, `npm run lint` – PASS; `npm run test:e2e` (`| tail -30`).
- [ ] **Step 5: Ruční kontrola** – `npm run dev`, ves s rozestavěným obydlím: stopa slabá, s postupem tmavne, žádné pěšiny dne; jeden menší snímek na konci.
- [ ] **Step 6: Docs** – `docs/code/web-ui.md` (doručování jen tras), `docs/code/scene.md` (pěšiny dne a pás pod nimi pryč, stopa přes `fade`), `docs/code/village-roads.md` (scéna `VillagePaths`).
- [ ] **Step 7: Commit** `feat(web): stopa ke stavbě místo pěšin dne`.

### Task 7: Úklid mrtvého kódu (otisk se nemění)

**Files:**

- Delete / Modify: `paths/wear.ts` (smazat; `accrueVisits`, `withVisitsSeed` → nový `paths/visits.ts`), `paths/roads-form.ts` (vznik z vyšlapanosti: `WearRun`, `formWearRuns`, `formRoadsFromWear`, `wearRunKey`, `wearRoadDue`, `fieldTraffic` …), `paths/roads-tidy.ts` (souběžné cesty, copánky, `tidyRoads`, `tidyDue` – co nevolá nic živého), `paths/roads-stubs.ts`, `paths/roads-access.ts`, `paths/road-condition.ts` (`trafficOnRoads`, `withRoadConditionOf` z provozu), `paths/route-paths.ts` (`wearStrengthAt`), `paths/roads-rebuild.ts`, `paths/roads-repair.ts`, `paths/roads-v2.ts` (převod formátu zůstane, `tidyRoadsNow` pryč), `paths/roads.ts` (`formRoadsKept`, `tidyMonth`, `tidyRoadsNow`, rebuild), `application/update-village.ts` (bez `withRoadsRebuiltSteps`, `withRoadsRepairedSteps`), `types/types-roads.ts` (`RoadWear`, `wear`, `lostRuns`, `tidyKey`), `rules/rules-roads.ts` (`WEAR`, `ROAD_TRAFFIC.bandCells`, `ROAD_STUB` a další nepoužité), `core/migrations.ts` (`wear-seed`, `wear-cells` pryč), `paths/site-roads.ts` (`withBuildingPaths` nastaví i `v2`, `rebuilt = ROAD_REBUILD.version`, `repaired`, chybí-li)
- Test: smazat testy mazaných funkcí (`wear.test.ts`, `road-form-wear.test.ts`, `road-parallel.test.ts`, `road-stubs.test.ts`, `roads-rebuild.test.ts`, části `roads-v2.test.ts`, `road-under-house.test.ts`, `trail-restore.test.ts`, `fortification-walking.test.ts`, `wagon-road.test.ts` podle kompilace)

**Interfaces:**

- Consumes: vše výš. Produces: nic nového – jen méně kódu.

- [ ] **Step 1:** smaž podle Files; `npm run typecheck` vede, co ještě zbylo (`| head -40`).
- [ ] **Step 2:** `npm run test`, `npm run test:slow` – PASS a **zlaté otisky beze změny** (jinak úklid něco změnil – najdi a vrať).
- [ ] **Step 3:** `npm run lint`, `npm run format:check`, `npm run check:docs` – PASS; jména v `docs/code`, která zmizela, oprav nebo přesuň do historie.
- [ ] **Step 4: Commit** `refactor(game): pryč vyšlapanost a úklid sítě` – v těle počet smazaných řádků (`git diff --stat HEAD~1 | tail -1`).

### Task 8: Cesty ke kostelu, molu, lomu a mostu (jen podle odpovědi na Otázku 1)

**Files:**

- Modify: `paths/building-entrances.ts`, `paths/site-roads.ts` (`SITE_ROAD_KINDS`), `paths/entrances.ts` (nové vchody), `core/simulate-build.ts` (`finishSiteRoad` pro nové druhy), `docs/design/building-paths.md` (rozhodnutí s datem)
- Test: `building-entrances.test.ts`, `site-roads-village.test.ts`

**Interfaces:**

- Produces: klíče `church:<id>`, `pier:<id>`, `quarry:<id>`, `bridge:<id>` ve `villageEntrances` a `standingBuildingKeys` – jen schválené druhy; vchod: kostel před středem průčelí lodi (osa lodi z `Church`), molo konec na břehu, lom bod výchozu nejblíž dvorci, most bližší konec k dvorci (`ends`).

- [ ] **Step 1:** padající testy – `kostel dostane cestu k průčelí`, (dále jen schválené druhy) a `spadlý most cestu nedrží`.
- [ ] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS + `npm run test:slow` (otisky se mění jen, staví-li zlatá ves daný druh – pak přepsat s příčinou).
- [ ] **Step 5: Commit** `feat(game): cesty ke kostelu a dalším stavbám`.

### Task 9: Objížďka stavby přes cestu (jen podle odpovědi „ano“ na Otázku 4)

**Files:**

- Modify: `paths/site-roads.ts` (`detourAround`), `paths/roads-overgrow.ts` (`abandonBlockedStretches` vrátí přerušené konce)
- Test: `site-roads-village.test.ts`

**Interfaces:**

- Produces: `detourAround(state: VillageState, day: number, landscape: Landscape, obstacles: ObstacleLayer | null, constructionId: number): Road | null` – ve `siteRoadsDay` u stavby, jejíž plocha (`villageBlockedAt`) přeruší živou cestu ≥ `BLOCK_MIN_RUN_M`: úsek pod plochou se opustí hned (`abandonBlockedStretches`), `siteRoadAxis` z jednoho konce přerušení k druhému (cíl = buňky druhého konce, plocha stavby neprůchodná) → vyšlapaná cesta se `siteId` téže stavby (stopa tmavne s postupem jako odbočka); s dokončením `to` stavby. Druh objížďky jiný než vyšlapaná jen, když to Martin v odpovědi řekne.

- [ ] **Step 1:** padající test `stavba přes cestu – objížďka kolem staveniště se vyšlape během stavby` (cesta A–B, obydlí přes ni → po prvním dni práce souvislá síť A–B mimo plochu).
- [ ] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS + `npm run test:slow` (přepsat otisky s příčinou, pokud se změní).
- [ ] **Step 5: Commit** `feat(game): objížďka stavby přes cestu`.

### Task 10: Měření po a dokumenty

**Files:**

- Modify: `docs/design/paths.md` (pravidla 3, 4, 10, 11 a sekce Vyšlapanost a vznik cesty, Síť – kotvy, pahýly a úklid, Vchody – Cesta k vchodu, Stavba přes cestu: přesunout do `docs/design/history/` s odkazem „nahrazeno building-paths.md 5. 12. 2026“, v paths.md nechat odkaz a co platí dál – Trasy, Stálé trasy, Cena chůze, Křižovatky, Zarůstání bez provozu), `docs/design/building-paths.md` (sekce Implementace: rozhodnutí „návrh Clauda“ z tohoto plánu a odpovědi Martina; Výkon – čísla před a po), `docs/design/roads.md` (odkaz na building-paths.md tam, kde popisuje vznik cest)
- Test: žádný nový

- [ ] **Step 1: Měření po** – skript `/private/tmp/claude-503/-Users-martin-pracovni-Projects-Bohemia/fc5ddc04-bbd0-4d55-80a1-f5ea926c05e2/scratchpad/paths-perf/measure.mts` (chybí-li, napiš znovu: načtení `updateVillage` + dopočet roku vcelku bez profileru a s profilerem `node:inspector`, inkluzivní čas po jménech funkcí) na týchž výpisech vsí (`paths-perf/data/*.json` – výpis z `bohemia_play` jen čtením, `dump.ts`); v seznamu funkcí `settleVillageRoads`, `siteRoadsDay`, `roadsMonthSteps`. Jen když neběží testy jiných agentů; zapiš zátěž (`uptime`).
- [ ] **Step 2:** zapiš čísla před a po do `building-paths.md` – Výkon.
- [ ] **Step 3:** dokumenty podle Files; `npm run check:docs`, `npm run format:check`.
- [ ] **Step 4: Commit** `docs(paths): cesty ke stavbám – výsledky a nahrazená pravidla`.
- [ ] **Step 5 (koordinátor, po sloučení):** `npm run db:migrate` jen při změně schématu (žádná se nečeká); testovací svět znovu `npm run db:seed-test-world -- --reset` (Martin 5. 12. 2026 – building-paths.md, Pravidlo 5).
