# Dvorec jako samostatná budova – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Dvorec je jedna pevná budova vsi – sídlo vojvody. Když shoří nebo se rozpadne, role nepřeskočí na jiné obydlí: ves je bez dvorce, panel vsi a výjezdy přejdou na dům vojvody a hráč smí z nabídky staveb postavit nový dvorec. Prázdný dvorec se nerozpadá. Po novince kamenný dvorec (prostřední rok 950) ho hráč tlačítkem Přestavět na kámen přestaví stavební hutí jako kostel. Od novinky rychta (1200) se dvorec jmenuje rychta a srubový dvorec má jiný vzhled. Dveře dvorce vyrážejí útočníci 4 mužohodiny (kamenný 12) a pak bojují u dveří.

**Architecture:**

- Dvorec zůstává obydlím s rolí `VillageState.manorId` – lidé, kapacita, požár i boj u dveří jdou dál přes obydlí. „Samostatná budova“ = role patří jedné stavbě: `manorId: null` je ves bez dvorce a role se už nikdy sama nepřesune.
- **Sídlo vsi** `villageSeatId` (`people/seat.ts`) = dvorec, jinak obydlí vojvody, jinak nic. Volající, kteří myslí domácnost vojvody nebo kotvu vsi na mapě, přejdou na sídlo (tabulka v Tasku 2). Volající, kteří myslí budovu, zůstanou u `villageManorId`.
- Postavit dvorec = záměr `manor` (stavba obydlí druhu podle doby na pozemku se dvorem, plot dvora jako při založení). Po dostavění se do něj vojvoda nastěhuje jako při nástupnictví.
- Kamenný dvorec = příznak `Dwelling.stone` na `dvorec-srub` a třetí zděná stavba huti vedle kostela a kamenného mostu (`Construction.stoneManor: MasonrySite`, druh `stone-manor`, `masonryJobOf`). Cena se počítá stejným vzorcem jako kostel z jedné lodi na obrysu srubového dvorce.
- Rychta je jen odvozená z novinky v den pohledu (`manorLook`), stav nemá.
- Dveře dvorce (Task 10) se napojí na boj u dveří z plánu dobývání budov. Všechny ostatní úlohy jsou na něm nezávislé.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Blender (procedurální `tools/blender/dwellings.py`, `icons.py`), Playwright. Bez migrace DB – stav vsi je JSON.

**Spec:** `docs/design/manor.md` (celý, schválený – Martin 13. 12. 2026: „ano“), **kromě** části Dvorec ve válce – „Dvě vsi na mapě“ (nastěhovaný dobyvatel ve dvorci nepřátelské vsi) – ta patří do plánu dobytí vsi (`2026-12-13-village-conquest.md`).

- Navazuje: `docs/design/trade.md` (Dvorec vojvody), `lord.md` (Nástupnictví – Kdo se stěhuje), `stone-masonry.md` a `churches.md` (stavba huti), `bridges.md` (kamenný most – vzor druhé zděné stavby), `discoveries.md` (novinky), `building-capture.md` (boj u dveří).
- Mapa kódu: `docs/code/village-trade.md` (Dvorec vojvody), `village-masonry.md` (Geometrie a cena kostela, Stavba kostela), `village-bridges.md` (Kamenný most), `village-buildings.md` (rozpad a chátrání), `village-people.md` (Dosazení vojvody, Nástupnictví), `journey.md` (Útok skupiny na stavbu), `scene-village.md`, `web-ui.md` (katalog staveb).
- Task 10 stojí na plánu dobývání budov `docs/superpowers/plans/2026-12-13-building-capture.md` (větev `feat/building-capture-v2`) – rozhraní se citují jako „z plánu dobývání budov, Task N“.

## Global Constraints

> **Předletová oprava (F2):** věta, že správce dvorec nestaví, neplatí – správce (i NPC rodu) staví nový dvorec ve vsi bez dvorce; přestavbu na kámen ne (Otázky pro Martina, bod 2).

**Jazyk a commity**

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky. V češtině jen „–“ s mezerami, nikdy „—“.
- Commity Conventional Commits česky, zpráva v souboru ve scratchpadu a `git commit -F <soubor>`, poslední řádek `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Pracovní strom a git**

- Pracovní strom a větev určí koordinátor. Tasky 1–9 začínají od `feat/boats` (8f0df14dd) a na dobývání budov nečekají. Task 10 až po sloučení dobývání budov (jeho Tasky 2, 3 a 5).
- Úlohy jdou postupně (každá stojí na předchozích). Výjimka: Task 7 (Blender) smí běžet souběžně s Tasky 1–6.
- Žádné `git stash`, `git push`, migrace `bohemia` ani `bohemia_play`. `git add` jen souborů úlohy.

**Hexagon a determinismus**

- Doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`. Herní logika jen v `packages/game`, web a worker volají use-casy. Server je jediná autorita, každý příkaz nese `villageId`.
- Ves po dnech = vcelku (testy po kouscích 1 / 7 / 40 dní). Pořadí obydlí vždy podle `state.dwellings` (jako `occupiedDwellings`).

**Stav a převod**

- Nové části stavu jsou volitelné, chybí = dnešní chování: `VillageState.manorId: null` (ves bez dvorce), `Dwelling.stone`, `Construction.stoneManor`, `ConstructionKind` `'stone-manor'`, záměry `manor` a `stone-manor`, novinky `stoneManor` a `rychta`, v Tasku 10 `JourneyDoor.doorManHours` a `.doorBroken`.
- Jediný nový převod: `manor-building` na konec `VILLAGE_MIGRATIONS` (Task 1). Dnešní dvorec zůstane dvorcem. Migrace DB žádná.
- **Zlatý otisk vsi se nesmí změnit** (`village-golden.test.ts`, `village-golden-long.test.ts` – `EXPECTED_YEAR_*` beze změny). Každá změna chování smí zasáhnout jen ves, která dvorec nemá, má ho prázdný, staví nový nebo kamenný, nebo zná novinku z roku ≥ 950. Změní-li se otisk, úloha se zastaví (BLOCKED) a do zprávy napíše, který den zlatá ves dvorec ztratila nebo měla prázdný. Otisk nepřepisovat.

**Čísla**

- Jediné nové číslo: `MANOR.doorManHours` = 4 (`rules/rules-people.ts`, manor.md – Druhy dvorce, Dveře; Task 10).
- `STONE_MANOR` v `rules/rules-masonry.ts` jen pojmenuje existující čísla: obrys `DWELLING_FOOTPRINT_M['dvorec-srub']` (7 × 11 m) a výšku zdi `CHURCH.limits.height.min` (4 m).
- Beze změny: `DWELLINGS` (zemnice 6, dvorec 10, `dvorec-srub` 12 míst), `DWELLING_TREES`, `MANOR.costFactor`, `MANOR.yardFenceM`, `manorFenceCost`, `MANOR_FOUNDING_COST`, dveře kamenného dvorce `FORTIFICATIONS.assault.manHours.cutGate.palisade` (12 mužohodin – jako kostel), nejvýš `FORTIFICATIONS.assault.maxMen` (4) mužů u dveří, boj u dveří `WAR.churchDoor.attackers` (1) proti `FORTIFICATIONS.defense.gateMen` (2), všechna čísla `CHURCH`, `LIME`, `MORTAR`, `STONE`.

**Nepřidávat pravidla navíc**

- Žádné opevnění dvora, žádný druhý dvorec, žádný bonus obráncům, žádná platba předem za kamenný dvorec (jako kostel).
- Správce ani NPC rod dvorec nestaví ani nepřestavují (Otázka 2).
- Rychta nic nemění kromě jména a vzhledu.

**Rozhraní a scéna**

- Jako v 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice.
- Babylon jen z konkrétních modulů (`@babylonjs/core/Meshes/mesh`…), kreslit jen při změně (`needsRender`).
- Grafika jen CC0 nebo z 0 A.D. se zápisem do `LICENSES.md` vedle souboru.

**Kontroly**

- Před commitem: `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`.
- Tasky 1, 2, 3 a 5 navíc `npm run test:slow` (zlatý otisk vsi).
- e2e jen v Tasku 9, sériově (`pgrep -f "[p]laywright"` s cestou binárky), `E2E_PORT=3019 TEST_DATABASE=bohemia_test_dvorec` (databázi založí globalSetup).
- Každá úloha zapíše svou změnu do příslušného `docs/code/*.md` (`check:docs` hlídá jména). Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“.
- Unit testy ve workspace: `cd packages/game && npx vitest run <cesta>`, `cd apps/web && npx vitest run <cesta>`. Číst po kouscích (`grep -n`, `sed -n`). Úloha nejvýš ≈ 150 kroků. Odchylky zapsat pod úlohu jako „Hotovo – odchylky:“.
- Pomocné funkce v ukázkách testů, které neuvádí žádné Interfaces (`village`, `addDwelling`, `withoutManor`, `withLodgeAndQuarry`, `untilDoorBroken`…), jsou lokální v souboru testu. Vzor fixtur: `people/__tests__/manor.test.ts`, `buildings/__tests__/church-build.test.ts`, `bridges/__tests__/stone-bridge.test.ts`.

## Review Focus

1. **Stojící dvorec – nic se nemění.** Sídlo = dvorec, kdykoli dvorec stojí. Obydlený dvorec má `repairedDwellings` = `occupiedDwellings`. Zlatý otisk beze změny. Testy: `dokud dvorec stojí, sídlem je dvorec` a `obydlený dvorec – opravy beze změny` (Task 1), `npm run test:slow` v Tascích 1, 2, 3 a 5.
2. **Role nepřeskočí ani při načtení.** Zaniklý dvorec → `manorId: null`. `withManor` ani `manor-building` z null nic neudělají a převod je idempotentní. Starší ves bez `manorId` dostane dnešní dvorec. Testy v Tasku 1.
3. **Ves bez dvorce žije dál od domu vojvody.** Rodina cvičí u svého domu, výprava vyjíždí od jeho branky, přišlí se k vojvodovi nenastěhují. Bez vojvody se vychází od středu vsi a nic nespadne. Testy v Tasku 2, panel na domě vojvody v Tasku 6.
4. **Kamenný dvorec je stavba huti.** Cena = `partsCost` jedné lodi (≈ 119 m³ zdiva) a cena kostela se nezmění. Stavba po kouscích = vcelku. Hotový kamenný dvorec nechátrá. Zrušení i požár vrátí nezazděný kámen. Testy v Tascích 4 a 5, `church-geometry.test.ts` beze změny.
5. **Jeden dvorec, pevné dveře.** Postavit dvorec jde jen ve vsi bez dvorce a bez jeho staveniště a vojvoda se nastěhuje po dostavění (Task 3). Dveře se vyrážejí jen u dvorce s lidmi uvnitř – 4 mužohodiny dřevěný, 12 kamenný, nejvýš 4 muži. Obyčejné obydlí beze změny (Task 10).

---

## Rozhodnutí plánu (návrh Clauda)

Technika a volby, které plynou ze specu. Task 9 je zapíše do `manor.md` jako „návrh Clauda“. Otázky na konci zůstávají otevřené – plán jede s výchozí volbou a změna je jedno místo v kódu.

1. **Dvorec zůstává obydlím s rolí** `manorId`. Lidé, kapacita, požár, rozpad i boj u dveří jdou beze změny přes obydlí. Nový druh entity by zdvojil půl simulace a otisk by nevydržel. „Samostatná budova“ znamená, že role patří jedné stavbě: nepřeskakuje, staví se jako dvorec a přestavuje se na kámen.
2. **Ves bez dvorce je `manorId: null`** (explicitně). Proto otisk vydrží:
   - `keepManor` (krok dne) zapíše `null`, jen když uložený dvorec nestojí a nestaví se jako první zemnice zakladatelů.
   - `manorId` chybí (ves uložená před dvorcem, ručně skládané testovací stavy): `villageManorId` dál vrací nejstarší obydlí a `keepManor` / `withManor` ho jednou zapíšou jako dnes. Proto nespadnou stovky testů, které `manorId` nemají.
   - Převod `manor-building` (konec `VILLAGE_MIGRATIONS`, běží i při dopočtu) převede neplatné číselné `manorId` na `null` a nic jiného nedělá – ves se stojícím dvorcem vrátí jako týž objekt.
   - Ve zlaté vsi dvorec stojí → stav i výsledek jsou stejné.
3. **Sídlo vsi** `villageSeatId` = dvorec (i staveniště první zemnice zakladatelů), jinak obydlí, kde bydlí vojvoda (`currentLord` ve vsi s rodem), jinak `null`. Volající podle tabulky v Tasku 2:
   - domácnost vojvody a kotvy vsi na mapě → sídlo,
   - budova (přestavba dvorce, Opustit / Rozebrat / Zapálit, svíčky dvorce, stěhování do dvorce, starší převody) → `villageManorId`.
   - Dokud dvorec stojí, je sídlo totéž. Ves bez dvorce se chová jako dnes po přeskočení role, jen kotvou je dům vojvody místo nejstaršího obydlí. Bez vojvody se vychází od středu vsi (`villageCentre`) – manor.md: „bez něj od středu vsi“.
4. **Prázdný dvorec** (manor.md – Jeden dvorec):
   - `repairedDwellings` = obydlená obydlí + dvorec, v pořadí `state.dwellings`. Opravy jdou jako dnes ze společné práce, takže „opravují ho muži vsi“ (Martin 24. 10. 2026).
   - `decayEmptyDwellings` dvorec vynechá.
   - `decideRebuilds` dožilý dvorec přestaví i prázdný.
   - Obydlený dvorec – vše beze změny.
5. **Postavit dvorec:**
   - Záměr `{ kind: 'manor', position, plot }`.
   - Druh `manorTypeOn(day, state)` – dvorec, od novinky roubení (prostřední rok 800) srubový.
   - Pozemek dvou políček `checkManorPlacement`.
   - Cena `manorBuildCost(type)` = dům + plot dvora jako při založení (`DWELLINGS[type].cost` + `manorFenceCost`, dřevo `DWELLING_TREES[type]` + plot) – dnes dvorec 348 čd a 41 stromů, srubový 468 čd a 54 stromů. Plot dvora se postaví po domě (`Construction.manorFence` jako při založení).
   - Odmítne ves, kde dvorec stojí (`MANOR_STANDS`) nebo kde už běží stavba obydlí druhu dvorce (`MANOR_BUILDING`).
   - Po dostavění `manorId` = nové obydlí a vojvoda se nastěhuje jako při nástupnictví (`moveLordIntoManor` = dnešní `moveSuccessor` – nezletilý s matkou, dospělý s manželkami a dětmi, kolik se vejde). Ves bez vojvody má dvorec prázdný – nechátrá a osídlí se jako dnes každé prázdné obydlí.
6. **Kamenný dvorec je příznak `Dwelling.stone` na `dvorec-srub`**, ne nový `DwellingType`:
   - Kapacita 12, půdorys, dřevo, stáda a vzorky terénu zůstanou srubového dvorce – „zdivo na obrysu srubového dvorce“.
   - Nový typ by znamenal přes 12 tabulek `Record<DwellingType, …>` s čísly, která návrh nemá.
   - Po dostavění dostane obydlí `type: 'dvorec-srub'`, `stone: true`, `builtDay` = den dokončení a `condition` 1. Id, lidé i pozemek zůstanou – rodina bydlela celou stavbu ve starém dvorci.
7. **Cena kamenného dvorce** – `partsCost(stoneManorParts())`, stejné vzorce jako `churchCost`:
   - jedna loď `rect` s vnějšími mírami 7 × 11 m (vnitřní 5,56 × 9,56 m),
   - zeď 4 m, tloušťka `wallThickness(4)` = 0,72 m, základy `CHURCH.wall.foundationDepthM`, sedlová střecha 45°, bez výzdoby (dvorec není kostel).
   - Vyjde 119,2 m³ zdiva, zdi 429 čd, základy 119 čd, střecha 91 čd, plus lámání, vápno a písek.
   - `churchCost` se přepíše na `partsCost(churchParts(…))` beze změny výsledku.
8. **Stavba huti jako kamenný most** (`bridges/stone-bridge.ts` je vzor):
   - Staveniště `stone-manor` s `dwellingId` dvorce a polohou dvorce. Pec ve dvoře (střed políčka dvora, `plotCells`), písník u nejbližší vody.
   - Kámen z hromad, zbytek a vápenec z nejbližšího lomu, klády z hromady, zbytek ke kácení. Bez ceny předem.
   - Důvody, proč nejde, v tomto pořadí: novinka (`NOT_YET_KNOWN` – tlačítko se pak vůbec neukáže), ves bez dvorce, už kamenný, přestavba dvorce běží (`rebuild` nebo `stone-manor`), dvorec bez dvora, huť, lom.
   - Dvorec bez dvora je jen technická pojistka – ve světě má dvůr každý dvorec od založení (trade.md – Dvůr od prvního dne) a starší dvorce ho dostaly přestavbou dávno před rokem 950.
   - Konec po střeše (zdi, základy a střecha hotové – výzdoba je 0).
   - Během stavby se dožilý dvorec nepřestavuje. Zrušení stavby a požár dvorce vrátí nezazděný kámen (`returnChurchStone`).
9. **Kamenný dvorec nechátrá** jako kamenný most (`wornBridge` jen dřevěný) a kostel: `wantsRebuild` false a `repairNeedPerDay` 0. Shoří jako obydlí (Otázka 1).
10. **Rychta** – `manorLook(state, day)` v den pohledu, stav nemá:
    - Jméno „Rychta“ u každého druhu, jakmile ves zná novinku `rychta`.
    - Vzhled `rychta.glb` jen u srubového dvorce (stejný půdorys 7 × 11 m).
    - Kamenný si nechá kámen, zemnice ve dvoře a starý `dvorec` svůj vzhled (po roce 800 se staví už jen srubové).
11. **Novinky** `stoneManor` (950, v `DISCOVERIES` hned za `mint`) a `rychta` (1200, na konci) bez návaznosti – návrh ji neuvádí. Seed novinky vzniká z jejího jména (`discoverySeed`), takže roky ostatních novinek se nezmění.
12. **Vzhled:**
    - **Kamenný dvorec procedurálně** stejnými meshemi jako kostel (`church-mesh.ts` – kámen, střecha, lešení a fáze staveniště podle `masonryWorkProgress`) z týchž `stoneManorParts`. Model v Blenderu by zdvojil geometrii ceny a neuměl by stavbu po fázích.
    - **Rychta jako model v Blenderu** (`dwellings.py`, varianta srubového dvorce) a ikony dvou nových druhů – samostatná úloha (Task 7). Model se ladí na náhledech a nesmí brzdit jádro; scéna jen mapuje klíč (Task 8).
13. **Dveře** (Task 10):
    - Vyrážejí se jen u dvorce s lidmi jiného rodu uvnitř – jako kostel: „kostel s lidmi uvnitř má zavřené dveře“.
    - Dřevěný dvorec (i zemnice ve dvoře – manor.md) `MANOR.doorManHours` 4, kamenný `cutGate.palisade` 12, nejvýš `assault.maxMen` 4 muži. Rozdělaná práce se drží v `JourneyDoor` a pak následuje boj u dveří obydlí z plánu dobývání budov.
    - Prázdný dvorec, obyčejné obydlí a dílna beze změny (bez vyrážení). Útok s Ctrl dvorec rovnou zapálí jako každé obydlí. NPC velitel jde týmž `approachBuilding`, dveře tedy vyráží také.
14. **Panel na domě vojvody** (ves bez dvorce): `VillageManor.dwellingId` = sídlo, portrét typu domu a v `Tooltip` „Dům vojvody“. Lov, zajatci, trh i výcvik zůstanou. Přestavět na kámen má jen dvorec.
15. **Kronika:** nový dvorec z nabídky „Dvorec je dostavěný.“ (zápis `construction-finished` stavby obydlí, jehož id je dvorec), kamenný „Dvorec je kamenný.“ (`constructionKind: 'stone-manor'`). Ztráta dvorce vlastní zápis nemá – požár a rozpad se do kroniky píší už dnes.

---

### Task 1: Jádro – dvorec nepřeskakuje, prázdný se nerozpadá, sídlo vsi

**Files:**

- Modify: `packages/game/src/domain/village/types/types-state.ts` (`manorId?: number | null`)
- Modify: `packages/game/src/domain/village/people/manor.ts` (`villageManorId`, `keepManor`, nový `withManorBuilding`)
- Create: `packages/game/src/domain/village/people/seat.ts` (`villageSeatId`, `villageSeat`)
- Modify: `packages/game/src/domain/village/core/migrations.ts` (záznam `manor-building` na konec `VILLAGE_MIGRATIONS`)
- Modify: `packages/game/src/domain/village/core/simulate-plan.ts` (`repairedDwellings` vedle `occupiedDwellings`)
- Modify: `packages/game/src/domain/village/core/simulate-work-people.ts` a `simulate-work-context.ts` (`DayPeople.repaired`), `core/simulate-work-apply.ts` (opravy a `decayEmptyDwellings` přes `repaired`), `core/simulate-build.ts` (`decideRebuilds` přes `repairedDwellings`)
- Modify: `packages/game/src/domain/village/index.ts` (export `villageSeatId`, `villageSeat`, `withManorBuilding`, pokud se tak exportuje i `villageManorId` – ověř `grep -n villageManorId src/domain/village/index.ts src/index.ts`)
- Test: `packages/game/src/domain/village/people/__tests__/manor.test.ts` (přepsat test `po zániku dvorce se dvorcem stane nejstarší obydlí (keepManor)`), nový `people/__tests__/manor-seat.test.ts`
- Docs: `docs/code/village-trade.md` (Dvorec vojvody – role nepřeskakuje, `manorId: null`, převod, prázdný dvorec, sídlo vsi), `docs/code/village-buildings.md` (rozpad – prázdný dvorec)

**Interfaces:**

- Consumes: `currentLord`, `isDynastyTracked` (`people/dynasty.ts`), `occupiedDwellings`, `decayEmptyDwellings`, `decideRebuilds`.
- Produces:
  - `VillageState.manorId?: number | null` – `null` = ves bez dvorce (dvorec zanikl), chybí = ves uložená před dvorcem.
  - `villageManorId(state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>): number | null` – `null` → null; číslo → to číslo, když obydlí stojí nebo se staví první zemnice zakladatelů s tím id, jinak null; chybí → nejstarší obydlí jako dnes.
  - `keepManor(state: VillageState): void` – chybí → zapíše `villageManorId` (bez obydlí nic); neplatné číslo → `null`.
  - `withManorBuilding(state: VillageState): VillageState` – neplatné číslo → kopie s `manorId: null`, jinak týž objekt.
  - Záznam `{ id: 'manor-building', since: '2026-12-13', run: withManorBuilding }` (ne `loadOnly`).
  - `repairedDwellings(state: VillageState): Dwelling[]` – obydlená obydlí a dvorec (`villageManor`) v pořadí `state.dwellings`.
  - `villageSeatId(state: SeatView): number | null`, `villageSeat(state: SeatView): Dwelling | null`, `type SeatView = Pick<VillageState, 'manorId' | 'dwellings' | 'constructions' | 'people' | 'dynasty'>`.
  - `DayPeople.repaired: Dwelling[]`.

- [ ] **Step 1: Testy** (FAIL) – v `manor.test.ts` nahradit test přeskakování a přidat (`village()` = `withBuiltFirstDwelling(foundVillage({ seed: 3, day: DAY, dwellingPosition: HOME, lord: {} }))`):

```ts
describe('dvorec nepřeskakuje (manor.md – Jeden dvorec, pevná budova)', () => {
  it('po zániku dvorce je ves bez dvorce – keepManor zapíše null, role nepřeskočí', () => {
    const s = village();
    addDwelling(s, DAY - 50);
    s.dwellings = s.dwellings.filter((d) => d.id !== 1);
    keepManor(s);
    expect(s.manorId).toBeNull();
    expect(villageManorId(s)).toBeNull();
    expect(villageManor(s)).toBeNull();
    keepManor(s);
    expect(s.manorId).toBeNull();
  });
  it('ves bez manorId dostane dnešní dvorec – nejstarší obydlí (beze změny)', () => {
    const s = village();
    delete s.manorId;
    const older = addDwelling(s, DAY - 400);
    keepManor(s);
    expect(s.manorId).toBe(older);
  });
  it('převod manor-building: zaniklý → null; stojící, null i chybějící týž objekt; poslední v seznamu', () => {
    const standing = village();
    expect(withManorBuilding(standing)).toBe(standing);
    const lost = village();
    lost.dwellings = lost.dwellings.filter((d) => d.id !== 1);
    const once = withManorBuilding(lost);
    expect(once.manorId).toBeNull();
    expect(withManorBuilding(once)).toBe(once);
    expect(withManor(once)).toBe(once);
    const legacy = village();
    delete legacy.manorId;
    expect(withManorBuilding(legacy)).toBe(legacy);
    expect(VILLAGE_MIGRATIONS.at(-1)?.id).toBe('manor-building');
  });
});

describe('prázdný dvorec (manor.md – opravují ho muži vsi)', () => {
  it('nechátrá, prázdný dům ano; opravy počítají s dvorcem', () => {
    const s = village();
    const house = addDwelling(s, DAY - 400);
    const empty = addDwelling(s, DAY - 400);
    for (const p of s.people) p.dwellingId = house;
    expect(repairedDwellings(s).map((d) => d.id)).toEqual([1, house]);
    decayEmptyDwellings(s, DAY + 400, new Set(repairedDwellings(s).map((d) => d.id)));
    expect(s.dwellings.find((d) => d.id === 1)?.condition).toBe(1);
    expect(s.dwellings.find((d) => d.id === empty)!.condition).toBeLessThan(1);
  });
  it('dožilý prázdný dvorec se přestaví na dvorec', () => {
    const s = village();
    const house = addDwelling(s, DAY);
    for (const p of s.people) p.dwellingId = house;
    const day = DAY + Math.ceil(DWELLINGS.zemnice.lifespanYears * 365) + 1;
    decideRebuilds(s, day, null, null);
    expect(s.constructions).toContainEqual(
      expect.objectContaining({ kind: 'rebuild', dwellingId: 1, dwellingType: 'dvorec' }),
    );
  });
  it('obydlený dvorec – opravy beze změny (repairedDwellings = occupiedDwellings)', () => {
    const s = village();
    addDwelling(s, DAY - 10, {});
    s.people[0]!.dwellingId = s.dwellings.at(-1)!.id;
    expect(repairedDwellings(s)).toEqual(occupiedDwellings(s));
  });
});
```

`manor-seat.test.ts`:

```ts
it('dokud dvorec stojí, sídlem je dvorec', () => {
  const s = village();
  expect(villageSeatId(s)).toBe(villageManorId(s));
  expect(villageSeat(s)).toBe(villageManor(s));
});
it('ves bez dvorce – sídlem je dům vojvody; bez vojvody null', () => {
  const s = village();
  const house = addDwelling(s, DAY - 10);
  for (const p of s.people) p.dwellingId = house;
  s.dwellings = s.dwellings.filter((d) => d.id !== 1);
  keepManor(s);
  expect(villageSeatId(s)).toBe(house);
  expect(villageSeat(s)?.id).toBe(house);
  s.dynasty = { ...s.dynasty!, lordId: null };
  expect(villageSeatId(s)).toBeNull();
});
it('ves bez rodu bez dvorce – null', () => {
  const s = withBuiltFirstDwelling(foundVillage({ seed: 3, day: DAY, dwellingPosition: HOME }));
  s.dwellings = s.dwellings.filter((d) => d.id !== 1);
  keepManor(s);
  expect(villageSeatId(s)).toBeNull();
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/people/__tests__/manor.test.ts src/domain/village/people/__tests__/manor-seat.test.ts` → FAIL.
- [ ] **Step 3: Implementace.**
  - `villageManorId`: větev `stored === null → null`; `stored !== undefined` → stojí / staveniště zakladatelů ? stored : null; jinak dnešní `oldestDwelling(state)?.id ?? foundersSite(state)`.
  - `keepManor` podle Interfaces, `withManorBuilding`, záznam na konec `VILLAGE_MIGRATIONS` s komentářem (manor.md – Jeden dvorec, pevná budova).
  - `repairedDwellings` – `occupied.has(d.id) || d.id === villageManor(state)?.id`.
  - `dayPeople`: `repaired = repairedDwellings(state)`, `repairNeeds` z `repaired`, `DayPeople.repaired`. `households` zůstane pro ostatní (denní minimum).
  - Apply: `repairs` a `decayEmptyDwellings(…, new Set(repaired.map(…)))`.
  - `decideRebuilds`: `for (const d of repairedDwellings(state))`.
  - Komentář u `keepManor` v `simulate.ts` přepsat (role nepřeskakuje).
- [ ] **Step 4:** Testy z kroku 2 PASS. Pak celý `npm run test`. Testy, které počítaly s přeskočením role (`grep -rn "keepManor\|po zániku dvorce\|nejstarší obydlí" --include=*.test.ts`, testy požáru dvorce), upravit na nové pravidlo a vypsat je do zprávy commitu.
- [ ] **Step 5:** `npm run test:slow` – zlatý otisk beze změny (jinak BLOCKED podle Global Constraints). Kontroly.
- [ ] **Step 6:** Docs. Commit `feat(game): dvorec nepřeskakuje, prázdný dvorec se nerozpadá`.

---

### Task 2: Volající přejdou na sídlo vsi

> **Předletové rozhodnutí:** (F5) do tabulky volajících patří i `structure-use.ts` (`villageManor(Id)`).

**Files:**

- Modify (volba podle tabulky): `application/expedition.ts`, `domain/village/people/departure.ts`, `domain/war/expedition-people.ts`, `domain/war/alarm-bridge.ts`, `domain/war/trail-continuation.ts`, `domain/village/trade/trail.ts`, `trade/trail-axis.ts`, `roads/wagon-road.ts`, `paths/building-entrances.ts`, `forest/log-piles.ts`, `fields/grain-pit-site.ts`, `crafts/craft-buying.ts`, `fortification/state/fortifications.ts`, `people/lord.ts`, `people/dynasty.ts`, `people/dynasty-housing.ts`, `people/estate.ts`, `people/burials.ts`, `people/families.ts`, `people/lodge.ts`, `people/move-in.ts`, `people/displaced.ts`, `people/son-departure.ts`, `people/appoint-lord.ts`, `wildlife/hunt-party.ts`, `domain/vassalage/guests.ts`, `trade/people-trade.ts`
- Modify (web pohledy, které zrcadlí doménu): `apps/web/lib/trail-view.ts`, `apps/web/lib/person-view.ts`, `apps/web/lib/wedding-view.ts`
- Test: `packages/game/src/domain/village/people/__tests__/seat-callers.test.ts`
- Docs: `docs/code/village-trade.md` (Dvorec vojvody – tabulka sídla), `docs/code/village-people.md` (Kdo je vojvodova rodina – ves bez dvorce), `docs/code/journey.md` (odjezd od branky sídla)

**Tabulka (ověř u každé funkce doc komentář – budova, nebo domácnost vojvody / kotva vsi):**

| Funkce                                                                                                                                                                                            | Soubor                                                                                        | Nově                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `journeyHome`                                                                                                                                                                                     | `application/expedition.ts`                                                                   | `villageSeat` (branka); staveniště zakladatelů a místo vsi beze změny                           |
| `villageGate`, `villageCentre`                                                                                                                                                                    | `people/departure.ts`                                                                         | `villageSeat`                                                                                   |
| `manorArea`                                                                                                                                                                                       | `war/expedition-people.ts`                                                                    | `villageSeat`                                                                                   |
| `decideBridges`                                                                                                                                                                                   | `war/alarm-bridge.ts`                                                                         | `villageSeat`                                                                                   |
| `continuationsOf`                                                                                                                                                                                 | `war/trail-continuation.ts`                                                                   | `villageSeat`                                                                                   |
| `planTrail`, `restoredTrailPieces`                                                                                                                                                                | `trade/trail.ts`, `trade/trail-axis.ts`                                                       | `villageSeat`                                                                                   |
| `wagonHome`, `manorPoint`, `logArrivalPoint`                                                                                                                                                      | `roads/wagon-road.ts`, `paths/building-entrances.ts`, `forest/log-piles.ts`                   | `villageSeat`                                                                                   |
| `grainPitCenter`, `villageCenter`, `villageAnchor`                                                                                                                                                | `fields/grain-pit-site.ts`, `crafts/craft-buying.ts`, `fortification/state/fortifications.ts` | `villageSeat`                                                                                   |
| `lordFamily`, `manorLabor`                                                                                                                                                                        | `people/lord.ts`                                                                              | `villageSeatId`                                                                                 |
| `holdsManor`                                                                                                                                                                                      | `people/dynasty.ts`                                                                           | na místě `villageManorId(state) ?? lord.dwellingId` (dynasty.ts neimportuje `seat.ts` – cyklus) |
| `settlingFamilies`, `estateOf`, `graveRank`, `isTrackedManor`                                                                                                                                     | `people/dynasty-housing.ts`, `estate.ts`, `burials.ts`, `families.ts`                         | `villageSeatId`                                                                                 |
| `hostDwellingId`, `moveIn`, `hosts`                                                                                                                                                               | `people/lodge.ts`, `move-in.ts`, `displaced.ts`                                               | `villageSeatId`                                                                                 |
| `sonDeparturePreview`, `sonShare`                                                                                                                                                                 | `people/son-departure.ts`                                                                     | `villageSeatId`                                                                                 |
| `settleStrangers`                                                                                                                                                                                 | `people/appoint-lord.ts`                                                                      | `villageSeatId`                                                                                 |
| `huntPool`, `corveeWorkers`                                                                                                                                                                       | `wildlife/hunt-party.ts`, `vassalage/guests.ts`                                               | `villageSeatId`                                                                                 |
| `newcomerHome`, `givingDwellings`                                                                                                                                                                 | `trade/people-trade.ts`                                                                       | `villageSeatId`                                                                                 |
| web `trail-view`, `person-view`, `wedding-view`                                                                                                                                                   | `apps/web/lib/…`                                                                              | `villageSeat` / `villageSeatId`                                                                 |
| **zůstává budova:** `decideRebuilds`, `isManorTarget`, `waxNeedKg`, `moveIntoManor`, `founderOf`, `settleAppointee`, `moveSuccessor`, `withPrisonerDwellings`, `manor-view.ts` (přejde v Tasku 6) |                                                                                               | `villageManorId` / `villageManor`                                                               |

**Interfaces:**

- Consumes: `villageSeatId`, `villageSeat` (Task 1).
- Produces: žádné nové jméno. Volající z tabulky čtou sídlo.

- [ ] **Step 1: Testy** (FAIL) – `withoutManor()` = ves s rodem, vojvodova domácnost přestěhovaná do polozemnice s pozemkem (`addDwelling` + `dwellingPlot`), dvorec odebraný, `keepManor`:

```ts
it('rodina vojvody cvičí u svého domu', () => {
  const { s, house } = withoutManor();
  const family = lordFamily(s, DAY);
  expect(family.lord?.id).toBe(currentLord(s)!.id);
  expect(family.trainees.map((p) => p.id)).toContain(currentLord(s)!.id);
  expect(family.trainees.every((p) => p.dwellingId === house)).toBe(true);
});
it('výprava vyjíždí od branky domu vojvody; bez vojvody od středu vsi', () => {
  const { s, house } = withoutManor();
  const d = s.dwellings.find((x) => x.id === house)!;
  const gate = dwellingGatePoint(landscape, { type: d.type, position: d.position, plot: d.plot! });
  expect(villageGate(s, landscape)).toEqual({ x: gate.x, z: gate.z });
  expect(journeyHome(s, CELL, landscape)).toEqual(villageGate(s, landscape));
  s.dynasty = { ...s.dynasty!, lordId: null };
  expect(villageGate(s, landscape)).toEqual(villageCentre(s));
});
it('vojvoda drží svůj dům (svatba se přistěhuje k němu)', () => {
  const { s } = withoutManor();
  expect(holdsManor(s, currentLord(s)!, DAY)).toBe(true);
});
it('přišlá rodina do domu vojvody jen, když jinam nemůže', () => {
  const { s } = withoutManor();
  const other = addDwelling(s, DAY - 5);
  expect(newcomerHome(s, true)).toBe(other);
});
it('stojící dvorec – sídlo a výsledky jako dřív', () => {
  const s = village();
  expect(villageGate(s, landscape)).toEqual(gateOfManor(s));
  expect(lordFamily(s, DAY).lord?.dwellingId).toBe(villageManorId(s));
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/people/__tests__/seat-callers.test.ts` → FAIL.
- [ ] **Step 3:** Implementace podle tabulky – jen záměna funkce a importu, logika volajících se nemění. `holdsManor` podle tabulky. U `journeyHome` zůstane větev staveniště zakladatelů přes `villageManorId`.
- [ ] **Step 4:** PASS. `npm run test` (web i hra) a `npm run test:slow` – zlatý otisk beze změny. Kontroly.
- [ ] **Step 5:** Docs. Commit `refactor(game): ves bez dvorce žije od domu vojvody (sídlo vsi)`.

---

### Task 3: Postavit dvorec z nabídky staveb

> **Předletová rozhodnutí:** (F2) přidej správce: ve vsi bez dvorce (ani rozestavěného) založí stavbu dvorce jako ostatní obydlí za nepřítomného hráče (vzor `steward/npc-masonry.ts` / zakládání obydlí správcem), přestavbu na kámen nikdy; test `správce ve vsi bez dvorce založí dvorec, kámen ne`. (F6) `buildings/log-house.ts` (`manorTypeOn`) patří do Files.

**Files:**

- Modify: `packages/game/src/domain/village/types/types-people.ts` (`type ManorDwellingType = Extract<DwellingType, 'dvorec' | 'dvorec-srub'>`; `manorTypeOn` ho vrací)
- Modify: `packages/game/src/domain/village/buildings/costs.ts` (`manorBuildCost`)
- Create: `packages/game/src/domain/village/buildings/build-manor.ts` (`manorBuildProblem`, `MANOR_STANDS`, `MANOR_BUILDING`, `buildManor`)
- Modify: `packages/game/src/domain/village/buildings/build-intent.ts` (`ManorIntent` v `BuildIntent`, `case 'manor'`)
- Modify: `packages/game/src/domain/village/core/simulate-build.ts` (`finishConstructions` – hotová stavba obydlí druhu dvorce bez `dwellingId` → `manorId` a `moveLordIntoManor`)
- Modify: `packages/game/src/domain/village/people/succession.ts` (`moveSuccessor` → exportovaný `moveLordIntoManor(state, lord, day)`, volání v nástupnictví beze změny chování)
- Create: `packages/game/src/application/place-manor.ts` (`placeManorForVillage`, `PlaceManorInput`)
- Modify (web): `apps/web/lib/village-view.ts` (`buildOptions` – volba `manor` jen ve vsi bez dvorce, `dwellingType`), `apps/web/lib/build-items.ts` (`manorPlacementCost(…, type = 'zemnice')`), `apps/web/components/game/village-game/use-build-mode.ts` (cena u kurzoru podle `dwellingType`), `apps/web/components/game/village-game/use-pending-sites.ts` (`buildManor` – ve vsi bez cesty volá `placeManor`), `apps/web/app/game/actions/village.ts` (server action `placeManor`), `apps/web/lib/village.ts` (`placeManorForPlayer`, právo `build`), `apps/web/lib/village-input.ts` (`parsePlaceManorInput`), `apps/web/lib/village-view-chronicle.ts` („Dvorec je dostavěný.“)
- Test: `packages/game/src/domain/village/buildings/__tests__/build-manor.test.ts`, `packages/game/src/application/__tests__/place-manor.test.ts`, `apps/web/lib/__tests__/village-input.test.ts` (doplnit), `apps/web/lib/__tests__/village-view-build.test.ts` (nebo soubor, kde se dnes testuje `buildOptions` – `grep -rln "buildOptions\|FOUNDING_MANOR_OPTION" apps/web/lib/__tests__`)
- Docs: `docs/code/village-trade.md` (Dvorec vojvody – Postavit dvorec), `docs/code/web-ui.md` (katalog staveb – Dvorec vojvody ve vsi bez dvorce)

**Interfaces:**

- Consumes: `villageManor`, `checkManorPlacement`, `manorTypeOn`, `manorFenceCost`, `currentLord`.
- Produces:
  - `manorBuildCost(type: ManorDwellingType): BuildCost` – `{ laborManDays: DWELLINGS[type].cost + manorFenceCost().laborManDays, perHa: false, upfront: { wood: DWELLING_TREES[type] + manorFenceCost().trees } }`.
  - `MANOR_STANDS = 'Dvorec už stojí.'`, `MANOR_BUILDING = 'Dvorec se už staví.'`.
  - `manorBuildProblem(state: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>): string | null`.
  - `interface ManorIntent { kind: 'manor'; position: Position; plot: DwellingPlot }`.
  - `moveLordIntoManor(state: VillageState, lord: Person, day: number): void`.
  - `placeManorForVillage(deps: { villages: VillageRepository }, input: PlaceManorInput): Promise<VillageResult>`, `PlaceManorInput = { villageId: string; today: number; landscape: Landscape; position: Position; plot: DwellingPlot }`.
  - Web: `BuildOption` pro `manor` s `dwellingType: ManorDwellingType`, server action `placeManor(input: unknown)`, `parsePlaceManorInput(value: unknown): { villageId: string; position: Position; plot: DwellingPlot } | null`.

- [ ] **Step 1: Testy** (FAIL) – `build-manor.test.ts`. `withoutManor(day = DAY)` jako v Tasku 2, navíc s kládami na hromadě pro dvorec i plot (`addLogs`), ať cena předem projde. `manorSite(s)` = `manorPlotAt(landscape, placementVillageOf(s, s.lastDay), POINT, EMPTY)` → `{ position, plot }`:

```ts
it('cena: dům podle doby a plot dvora (jako při založení)', () => {
  expect(manorBuildCost('dvorec')).toEqual({
    laborManDays: 348,
    perHa: false,
    upfront: { wood: 41 },
  });
  expect(manorBuildCost('dvorec-srub')).toEqual({
    laborManDays: 468,
    perHa: false,
    upfront: { wood: 54 },
  });
});
it('jen ve vsi bez dvorce a bez jeho staveniště', () => {
  expect(manorBuildProblem(village())).toBe(MANOR_STANDS);
  const { s } = withoutManor();
  expect(manorBuildProblem(s)).toBeNull();
  const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  expect(manorBuildProblem(r.state)).toBe(MANOR_BUILDING);
  const again = applyBuildIntent(r.state, r.state.lastDay, landscape, EMPTY, {
    kind: 'manor',
    ...manorSite(r.state),
  });
  expect(again).toEqual({ ok: false, reason: MANOR_BUILDING });
});
it('stavba: obydlí druhu podle doby na pozemku se dvorem, plot vyhrazený; staveniště není dvorec', () => {
  const { s } = withoutManor();
  const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
  if (!r.ok) throw new Error(r.reason);
  const site = r.state.constructions.find(
    (c) => c.kind === 'dwelling' && c.dwellingType === 'dvorec',
  )!;
  expect(site.dwellingId).toBeNull();
  expect(site.plot?.yard).toBeDefined();
  expect(site.manorFence).toBeDefined();
  expect(villageManorId(r.state)).toBeNull();
});
it('od novinky roubení srubový dvorec', () => {
  const { s } = withoutManor(dayIndexOf({ year: 850, month: 5, day: 1 }));
  const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
  if (!r.ok) throw new Error(r.reason);
  expect(r.state.constructions.some((c) => c.dwellingType === 'dvorec-srub')).toBe(true);
});
it('po dostavění: dvorec vsi, vojvoda s domácností se nastěhuje, pak plot dvora', () => {
  const { s, house } = withoutManor();
  const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
  if (!r.ok) throw new Error(r.reason);
  const site = r.state.constructions.find((c) => c.dwellingType === 'dvorec')!;
  site.done = site.cost;
  const next = advanceVillage(r.state, r.state.lastDay + 1, EMPTY, landscape);
  const manor = villageManor(next)!;
  expect(manor.type).toBe('dvorec');
  expect(currentLord(next)!.dwellingId).toBe(manor.id);
  expect(manor.id).not.toBe(house);
  expect(
    next.constructions.some((c) => c.kind === 'manor-fence' && c.dwellingId === manor.id),
  ).toBe(true);
});
it('ves bez vojvody – dvorec stojí a nechátrá', () => {
  const { s } = withoutManor();
  s.dynasty = { ...s.dynasty!, lordId: null };
  const r = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'manor', ...manorSite(s) });
  if (!r.ok) throw new Error(r.reason);
  const site = r.state.constructions.find((c) => c.dwellingType === 'dvorec')!;
  site.done = site.cost;
  const next = advanceVillage(r.state, r.state.lastDay + 1, EMPTY, landscape);
  const later = advanceVillage(next, next.lastDay + 365, EMPTY, landscape);
  expect(villageManorId(later)).toBe(villageManorId(next));
  expect(villageManor(later)?.condition).toBe(1);
});
```

`place-manor.test.ts` – in-memory `VillageRepository` (vzor `place-church.test.ts`): úspěch uloží stavbu a ves se stojícím dvorcem dostane `{ ok: false, reason: MANOR_STANDS }`. Web: `parsePlaceManorInput` přijme polohu a pozemek se dvorem a odmítne pozemek bez `yard`. `buildOptions` ve vsi bez dvorce obsahuje `manor` s `dwellingType: 'dvorec'` a cenou `manorBuildCost('dvorec')`, ve vsi s dvorcem ani během stavby dvorce ne.

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/buildings/__tests__/build-manor.test.ts src/application/__tests__/place-manor.test.ts` a `cd apps/web && npx vitest run lib/__tests__/village-input.test.ts` → FAIL.
- [ ] **Step 3: Implementace.**
  - `buildManor`: `manorBuildProblem` → placement `checkManorPlacement(landscape, place(), plot, obstacles)` → cena a dřevo stejnou cestou jako `buildDwelling` (`CANNOT_AFFORD`, `NO_WOOD`).
  - Stavba `kind: 'dwelling'`, `dwellingType: manorTypeOn(day, state)`, `plot`, `dwellingId: null`, `manorFence: { cost, wood }` jako při založení (`foundVillage`, `manorFenceCost`).
  - `finishConstructions`: u `c.dwellingId === null && isManorType(c.dwellingType)` místo `settleNewDwelling` zapsat `state.manorId = dwelling.id` a `moveLordIntoManor(state, lord, day)`, když `currentLord(state)` je ve vsi.
  - Web: server action vzorem `placeChurch`. `use-pending-sites.buildManor`: `villageId === null` → `foundVillage`, `view.journey` → `settleJourney`, jinak `placeManor`.
- [ ] **Step 4:** PASS. `npm run test:slow` (zlatý otisk beze změny). Kontroly.
- [ ] **Step 5:** Docs. Commit `feat: postavit dvorec ve vsi bez dvorce`.

---

### Task 4: Novinky, druh dvorce a kamenný dvorec – cena a zahájení

> **Předletové rozhodnutí:** (F10) nové novinky přidej na konec `DISCOVERIES` (ne za `mint`), aby se nehnul zlatý otisk vsi; uprav podle toho test pořadí a pusť i `npm run test:slow`.

**Files:**

- Modify: `packages/game/src/domain/world/rules-discoveries.ts` (`Discovery` + `'stoneManor' | 'rychta'`, `DISCOVERY_YEARS` 950 a 1200 s odkazem na manor.md – Druhy dvorce, `DISCOVERIES`)
- Modify: `apps/web/lib/village-view-chronicle.ts` (jména novinek `stoneManor: 'kamenný dvorec'`, `rychta: 'rychta'`) a každá další mapa `Record<Discovery, …>`, na kterou upozorní `typecheck`
- Modify: `packages/game/src/domain/village/types/types-people.ts` (`Dwelling.stone?: true`), `types/types-construction.ts` (`ConstructionKind` `'stone-manor'`, `Construction.stoneManor?: MasonrySite`)
- Modify: `packages/game/src/domain/village/rules/rules-masonry.ts` (`STONE_MANOR`)
- Modify: `packages/game/src/domain/village/buildings/church-geometry.ts` (vytáhnout `partsCost`, `churchCost` přes něj beze změny výsledku)
- Create: `packages/game/src/domain/village/buildings/stone-manor.ts` (`stoneManorParts`, `stoneManorCost`, důvody, `stoneManorStartProblem`, `stoneManorBlocked`, `startStoneManor`)
- Create: `packages/game/src/domain/village/people/manor-look.ts` (`manorLook`)
- Modify: `packages/game/src/domain/village/buildings/build-intent.ts` (`StoneManorIntent`, `case 'stone-manor'`)
- Modify: `packages/game/src/application/place-manor.ts` (`stoneManorForVillage`, `StoneManorInput`)
- Test: `packages/game/src/domain/village/buildings/__tests__/stone-manor.test.ts`, `people/__tests__/manor-look.test.ts`, `application/__tests__/place-manor.test.ts` (doplnit); `world/__tests__/*discover*.test.ts` a `buildings/__tests__/church-geometry.test.ts` beze změny
- Docs: `docs/code/village-masonry.md` (nová sekce Kamenný dvorec – cena a zahájení), `docs/code/village-trade.md` (Dvorec vojvody – druh a rychta, `manorLook`)

**Interfaces:**

- Consumes: `villageManor` (Task 1), `MasonrySite`, `nearestQuarry`, `quarryRockM`, `planWoodFrom`, `takeWood`, `takeStone`, `stoneOnHand`, `nearestWater`, `mastersPresent`, `villageQuarries`, `CHURCH_NO_QUARRY`, `NOT_YET_KNOWN`, `knowsDiscovery`, `plotCells`.
- Produces:
  - `STONE_MANOR = { footprint: DWELLING_FOOTPRINT_M['dvorec-srub'], wallHeightM: CHURCH.limits.height.min } as const`.
  - `partsCost(parts: readonly ChurchPart[], options?: { decor?: boolean }): ChurchCost` (výchozí `decor: true`).
  - `stoneManorParts(): ChurchPart[]` – jedna `nave`, `rect` `cx: 0, cz: 0`, `length` = 11 − 2t, `width` = 7 − 2t, `height` 4, `roof: 'gable'`. Místní osa x = osa hřebene (vchod v −x jako u kostela).
  - `stoneManorCost(): ChurchCost` = `partsCost(stoneManorParts(), { decor: false })`.
  - `MANOR_MISSING = 'Ves nemá dvorec.'`, `MANOR_IS_STONE = 'Dvorec už je kamenný.'`, `MANOR_REBUILDING = 'Dvorec se právě přestavuje.'`, `MANOR_NO_YARD = 'Dvorec nemá dvůr – kamenný stojí na pozemku se dvorem.'`, `STONE_MANOR_NO_LODGE = 'Bez stavbyvedoucího huti se kamenný dvorec stavět nedá.'`.
  - `stoneManorStartProblem(state: VillageState): string | null` – v pořadí z Rozhodnutí plánu 8 bez novinky.
  - `stoneManorBlocked(state: VillageState, day: number): string | null` – `knowsDiscovery(state, 'stoneManor', day) ? stoneManorStartProblem(state) : NOT_YET_KNOWN`.
  - `startStoneManor(state: VillageState, day: number, landscape: Landscape | null, obstacles: ObstacleLayer | null): BuildResult`.
  - `interface StoneManorIntent { kind: 'stone-manor' }`.
  - `stoneManorForVillage(deps: { villages: VillageRepository }, input: StoneManorInput): Promise<VillageResult>`, `StoneManorInput = { villageId: string; today: number; landscape: Landscape }`.
  - `interface ManorLook { type: DwellingType; stone: boolean; rychta: boolean }`, `manorLook(state: VillageState, day: number): ManorLook | null` (bez dvorce null).

- [ ] **Step 1: Testy** (FAIL) – `stone-manor.test.ts` (`withLodgeAndQuarry(year)` = ves s dvorcem na pozemku se dvorem, hutí se stavbyvedoucím a lomem – vzor `stone-bridge.test.ts`):

```ts
it('novinky: kamenný dvorec 950 za mincovnou, rychta 1200 na konci', () => {
  expect(DISCOVERY_YEARS.stoneManor).toBe(950);
  expect(DISCOVERY_YEARS.rychta).toBe(1200);
  expect(DISCOVERIES.indexOf('stoneManor')).toBe(DISCOVERIES.indexOf('mint') + 1);
  expect(DISCOVERIES.at(-1)).toBe('rychta');
});
it('cena jako kostel: loď 7 × 11 m, zeď 4 m, bez výzdoby', () => {
  const c = stoneManorCost();
  expect(c.masonryM3).toBeCloseTo(119.23, 1);
  expect(c.work.walls).toBeCloseTo(429.2, 0);
  expect(c.work.foundation).toBeCloseTo(119.2, 0);
  expect(c.work.roof).toBeCloseTo(91.3, 0);
  expect(c.work.decor).toBe(0);
  expect(stoneManorParts()).toEqual([
    expect.objectContaining({
      kind: 'nave',
      height: 4,
      roof: 'gable',
      shape: expect.objectContaining({
        kind: 'rect',
        length: expect.closeTo(9.56, 9),
        width: expect.closeTo(5.56, 9),
      }),
    }),
  ]);
});
it('důvody v pořadí: novinka, dvorec, kamenný, přestavba, dvůr, huť, lom', () => {
  expect(stoneManorBlocked(withLodgeAndQuarry(900), DAY_900)).toBe(NOT_YET_KNOWN);
  const s = withLodgeAndQuarry(1000);
  expect(stoneManorBlocked(s, s.lastDay)).toBeNull();
  expect(stoneManorStartProblem(withoutTheManor(s))).toBe(MANOR_MISSING);
  expect(stoneManorStartProblem(withManorPatch(s, { stone: true }))).toBe(MANOR_IS_STONE);
  expect(
    stoneManorStartProblem(withManorPatch(s, { plot: { ...manorOf(s).plot!, yard: undefined } })),
  ).toBe(MANOR_NO_YARD);
  expect(stoneManorStartProblem({ ...s, lodge: undefined })).toBe(STONE_MANOR_NO_LODGE);
  expect(stoneManorStartProblem({ ...s, quarries: [] })).toBe(CHURCH_NO_QUARRY);
});
it('zahájení: staveniště stone-manor na místě dvorce, pec ve dvoře, nejbližší lom, bez ceny předem', () => {
  const s = withLodgeAndQuarry(1000);
  const r = startStoneManor(s, s.lastDay, landscape, EMPTY);
  if (!r.ok) throw new Error(r.reason);
  const site = r.state.constructions.find((c) => c.kind === 'stone-manor')!;
  expect(site.dwellingId).toBe(villageManorId(s));
  expect(site.position).toEqual(manorOf(s).position);
  expect(site.stoneManor?.kiln).toEqual(yardCentreOf(manorOf(s)));
  expect(site.stoneManor?.quarryId).toBe(nearestQuarryId(s));
  expect(site.cost).toBeCloseTo(
    sum(Object.values(stoneManorCost().work)) + site.stoneManor!.prepManDays,
    6,
  );
  expect(stoneManorStartProblem(r.state)).toBe(MANOR_REBUILDING);
});
it('záměr stone-manor jde přes applyBuildIntent; use-case odmítne s důvodem', async () => {
  const s = withLodgeAndQuarry(1000);
  const viaIntent = applyBuildIntent(s, s.lastDay, landscape, EMPTY, { kind: 'stone-manor' });
  if (!viaIntent.ok) throw new Error(viaIntent.reason);
  expect(viaIntent.state.constructions.filter((c) => c.kind === 'stone-manor')).toHaveLength(1);
  const villages = memoryVillages({ ...s, lodge: undefined });
  expect(
    await stoneManorForVillage(
      { villages },
      { villageId: VILLAGE_ID, today: s.lastDay, landscape },
    ),
  ).toEqual({ ok: false, reason: STONE_MANOR_NO_LODGE });
});
```

`manor-look.test.ts`:

```ts
it('druh a rychta', () => {
  const s = village();
  expect(manorLook(s, DAY)).toEqual({ type: 'zemnice', stone: false, rychta: false });
  const late = withManorPatch(villageIn(1250), { type: 'dvorec-srub' });
  expect(manorLook(late, late.lastDay)).toEqual({
    type: 'dvorec-srub',
    stone: false,
    rychta: true,
  });
  expect(manorLook(withManorPatch(late, { stone: true }), late.lastDay)?.stone).toBe(true);
  expect(manorLook(withoutTheManor(s), DAY)).toBeNull();
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/buildings/__tests__/stone-manor.test.ts src/domain/village/people/__tests__/manor-look.test.ts` → FAIL.
- [ ] **Step 3: Implementace.**
  - `partsCost` = dnešní tělo `churchCost` nad `parts`, výzdoba jen s `decor`. `churchCost(type, dims)` = `partsCost(churchParts(type, dims))`.
  - `startStoneManor` vzorem `startStoneBridge`: bez překážek (pozemek patří dvorci), `prepManDays` = kácení. Pec = střed políčka dvora (`plotCells(manor.plot).yard`), písník `nearestWater`.
  - Stavba `kind: 'stone-manor'`, `cost` = součet `work`, `dwellingId` dvorce, `position` dvorce, `dwellingType: null`, `stoneManor: MasonrySite`.
  - Komentáře s odkazem na manor.md – Druhy dvorce (Kamenný dvorec).
- [ ] **Step 4:** PASS. `church-geometry.test.ts`, `church-build.test.ts`, `stone-bridge.test.ts` a testy novinek zelené beze změny. Kontroly.
- [ ] **Step 5:** Docs. Commit `feat(game): novinky kamenný dvorec a rychta, cena a zahájení kamenného dvorce`.

---

### Task 5: Kamenný dvorec – stavba v simulaci, dokončení, nechátrá

> **Předletové rozhodnutí:** (F1 – rozhodnutá otázka 1) shořelý kamenný dvorec nezmizí: zdi stojí, dvorec dostane příznak shořelé střechy jako kostel (`roofBurnedDay` – vzor `buildings/church-roof.ts`, `disasters/church-fire.ts`), nikdo v něm nebydlí (rodina k příbuzným jako po požáru domu), sídlo vsi přejde na dům vojvody, a hráč smí dát postavit novou střechu za práci a dřevo střechy (obdoba střechy kostela); po dostavění je zase dvorcem a vojvoda se vrátí. Testy: `shořelý kamenný dvorec – zdi stojí, sídlo na domě vojvody`, `nová střecha – dvorec zase slouží`. (F4) test zrušení stavby nejdřív nanosí kámen (`stoneFromPileM3` > 0), jinak by nic neověřil.

**Files:**

- Modify: `packages/game/src/domain/village/buildings/church-build.ts` (`masonryJobOf` – větev `c.stoneManor` → `{ site, cost: stoneManorCost() }`; `Pick` i se `stoneManor`)
- Modify: každé místo, které čte `c.stoneBridge` (`grep -rn "stoneBridge" packages/game/src --include=*.ts | grep -v __tests__` – `core/simulate-build.ts`, `core/simulate-work-apply.ts`, `buildings/cancel-construction.ts`, `fortification/state/quarry-move.ts`, `core/simulate-hauls.ts`), dostane i `c.stoneManor`
- Modify: `packages/game/src/domain/village/buildings/stone-manor.ts` (`isStoneManorFinished`, `finishStoneManor`)
- Modify: `packages/game/src/domain/village/core/simulate-build.ts` (`isFinished` → `finishStoneManor`; `decideRebuilds` – dvorec se staveništěm `stone-manor` do `rebuilding`)
- Modify: `packages/game/src/domain/village/buildings/dwellings.ts` (`wantsRebuild` false a `repairNeedPerDay` 0 pro `stone`)
- Modify: `packages/game/src/domain/village/disasters/fire.ts` (`collapseDwellings` – stavba se `stoneManor` vázaná na zřícený dvorec vrátí nezazděný kámen `returnChurchStone`)
- Test: `packages/game/src/domain/village/buildings/__tests__/stone-manor-build.test.ts`
- Docs: `docs/code/village-masonry.md` (Kamenný dvorec – stavba, dokončení, chátrání, požár), `docs/code/village-buildings.md` (kamenný dvorec nechátrá)

**Interfaces:**

- Consumes: `stoneManorCost`, `startStoneManor` (Task 4), `masonryWorkProgress`, `masonryWalled`, `returnChurchStone`.
- Produces:
  - `isStoneManorFinished(c: Construction): boolean` – zdi, základy a střecha hotové.
  - `finishStoneManor(state: VillageState, day: number, c: Construction): void` – dvorec `type: 'dvorec-srub'`, `stone: true`, `builtDay: day`, `condition: 1`; kronika `construction-finished` s `constructionKind: 'stone-manor'` a `dwellingId`.

- [ ] **Step 1: Testy** (FAIL) – `withLodgeAndQuarry(1000)` jako v Tasku 4:

```ts
it('stavba v simulaci: po střeše je dvorec kamenný, lidé zůstanou, kronika', () => {
  const s = started();
  const people = s.people.filter((p) => p.dwellingId === villageManorId(s)).map((p) => p.id);
  const end = advanceVillage(s, s.lastDay + 6 * 365, EMPTY, landscape);
  const m = villageManor(end)!;
  expect(m).toMatchObject({ type: 'dvorec-srub', stone: true, condition: 1 });
  expect(end.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
  expect(end.people.filter((p) => people.includes(p.id)).every((p) => p.dwellingId === m.id)).toBe(
    true,
  );
  expect(end.chronicle).toContainEqual(
    expect.objectContaining({
      kind: 'construction-finished',
      constructionKind: 'stone-manor',
      dwellingId: m.id,
    }),
  );
  // výsledek měření do docs: den dokončení (orientačně 2–4 roky jako rotunda)
});
it('vcelku = po kouscích 1 / 7 / 40 dní', () => {
  const s = started();
  const whole = advanceVillage(s, s.lastDay + 400, EMPTY, landscape);
  for (const step of [1, 7, 40]) {
    expect(stateFingerprint(advanceChunked(s, 400, step, EMPTY, landscape))).toBe(
      stateFingerprint(whole),
    );
  }
});
it('kamenný dvorec nechátrá – ani po 200 letech se nepřestaví, oprava 0', () => {
  const m = { ...villageManor(village())!, type: 'dvorec-srub' as const, stone: true as const };
  expect(wantsRebuild(m, m.builtDay + 200 * 365)).toBe(false);
  expect(repairNeedPerDay(m, m.builtDay + 200 * 365)).toBe(0);
});
it('během přestavby na kámen se dožilý dvorec nepřestavuje', () => {
  const s = started();
  const late = s.lastDay + Math.ceil(DWELLINGS[villageManor(s)!.type].lifespanYears * 365) + 1;
  decideRebuilds(s, late, null, null);
  expect(
    s.constructions.some((c) => c.kind === 'rebuild' && c.dwellingId === villageManorId(s)),
  ).toBe(false);
});
it('zrušení vrátí nezazděný kámen; shoří-li dvorec, staveniště zanikne a kámen se vrátí', () => {
  const s = started();
  const site = s.constructions.find((c) => c.kind === 'stone-manor')!;
  const back = stoneOnHand(s) + site.stoneManor!.stoneFromPileM3;
  const cancelled = cancelConstruction(s, s.lastDay, site.id);
  expect(stoneOnHand(cancelled)).toBeCloseTo(back, 6);
  const burnt = structuredClone(s);
  collapseDwellings(burnt, burnt.lastDay, [villageManor(burnt)!]);
  expect(burnt.constructions.some((c) => c.kind === 'stone-manor')).toBe(false);
  expect(stoneOnHand(burnt)).toBeCloseTo(back, 6);
});
```

- `stateFingerprint` a `advanceChunked` jsou z `core/__tests__/village-golden-fixture.ts`. Když `advanceChunked` ani `cancelConstruction` nemají tvar z ukázky, použij jejich skutečnou signaturu.
- Běží-li test stavby déle než ≈ 5 s, patří do `slow-tests.ts` (s komentářem jako ostatní).

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/buildings/__tests__/stone-manor-build.test.ts` → FAIL.
- [ ] **Step 3:** Implementace podle Files. Pořadí práce dne, pec, vůz s kamenem, zkušenost pomocníků a přesun lomu jdou beze změny přes `masonryJobOf`. Štukatér se nepotřebuje (výzdoba 0).
- [ ] **Step 4:** PASS. `npm run test` a `npm run test:slow` (zlatý otisk beze změny). Kontroly.
- [ ] **Step 5:** Docs (i naměřený den dokončení). Commit `feat(game): kamenný dvorec – stavba huti, dokončení, nechátrá`.

---

### Task 6: Web – panel na sídle, jméno a vzhled, Přestavět na kámen

> **Předletová rozhodnutí:** (F1) panel shořelého kamenného dvorce má tlačítko Postavit střechu (cena předem, důvod u kurzoru) místo Přestavět; (F7) po novince rychta se každý dvorec (i kamenný) jmenuje Rychta a má ikonu rychty.

**Files:**

- Modify: `apps/web/lib/manor-view.ts` (`manorView` a `manorFamily` přes `villageSeat`, `VillageManor.look`, `VillageManor.stone`)
- Modify: `apps/web/lib/village-view-types.ts` (typy `ManorLookView`, `StoneManorView`)
- Modify: `apps/web/components/game/hud/ManorPanel.tsx` (portrét a název z `look`, tlačítko Přestavět na kámen)
- Modify: `apps/web/app/game/actions/village.ts` (server action `rebuildManorInStone`), `apps/web/lib/village.ts` (`stoneManorForPlayer`, právo `build`), `apps/web/lib/village-input.ts` (`parseVillageIdInput` – nebo existující parser vstupu jen s `villageId`)
- Modify: `apps/web/lib/village-view-chronicle.ts` („Dvorec je kamenný.“), panel staveniště – každé místo ve webu, které čte `stoneBridge` (`grep -rn "stoneBridge" apps/web/lib apps/web/components`), dostane i staveniště `stone-manor` (postup huti, důvod `masonryBlocked`)
- Test: `apps/web/lib/__tests__/manor-view.test.ts` (doplnit), `apps/web/components/game/hud/__tests__/ManorPanel.test.tsx` (doplnit nebo založit)
- Docs: `docs/code/web-ui.md` (panel dvorce – sídlo, rychta, Přestavět na kámen), `docs/code/village-trade.md` (Panel)

**Interfaces:**

- Consumes: `villageSeat`, `villageManor`, `manorLook`, `stoneManorBlocked`, `stoneManorCost`, `knowsDiscovery`, `stoneManorForVillage`.
- Produces:
  - `interface ManorLookView { name: string; icon: string }`. Jména: `'Rychta'` (rychta), `'Kamenný dvorec'` (stone), `'Dvorec vojvody'` (jinak), `'Dům vojvody'` (sídlo bez dvorce). Ikony: `'rychta'` (rychta a srubový), `'dvorec-kamen'` (stone), `'dvorec'` / `'dvorec-srub'` / `'zemnice'` podle typu, u domu vojvody ikona jeho typu.
  - `VillageManor.look: ManorLookView`.
  - `interface StoneManorView { blocked: string | null; laborManDays: number; limeT: number; stoneM3: number; logs: number }`:
    - `laborManDays` = součet `stoneManorCost().work`; příprava staveniště se nepočítá, závisí na místě,
    - `limeT` a `stoneM3` z `stoneManorCost()`,
    - `logs` = `woodKg` ÷ `CHURCH.woodKgPerLog` nahoru,
    - `blocked` = `stoneManorBlocked`.
  - `VillageManor.stone?: StoneManorView` chybí, když ves novinku nezná, dvorec je kamenný nebo panel stojí na domě vojvody.
  - Server action `rebuildManorInStone(input: unknown)`.

- [ ] **Step 1: Testy** (FAIL):

```ts
it('ves bez dvorce – panel na domě vojvody', () => {
  const { s, house } = withoutManor();
  const v = manorView(s, DAY)!;
  expect(v.dwellingId).toBe(house);
  expect(v.look).toEqual({ name: 'Dům vojvody', icon: 'polozemnice' });
  expect(v.stone).toBeUndefined();
  expect(v.family?.length).toBeGreaterThan(0);
});
it('rychta – jméno a ikona', () => {
  const s = villageWithManor(1250, 'dvorec-srub');
  expect(manorView(s, s.lastDay)!.look).toEqual({ name: 'Rychta', icon: 'rychta' });
});
it('Přestavět na kámen: bez novinky chybí, bez huti důvod, s hutí a lomem cena', () => {
  expect(manorView(villageWithManor(900, 'dvorec-srub'), DAY_900)!.stone).toBeUndefined();
  const noLodge = villageWithManor(1000, 'dvorec-srub');
  expect(manorView(noLodge, noLodge.lastDay)!.stone?.blocked).toBe(STONE_MANOR_NO_LODGE);
  const ready = withLodgeAndQuarry(1000);
  const stone = manorView(ready, ready.lastDay)!.stone!;
  expect(stone.blocked).toBeNull();
  expect(stone.laborManDays).toBeCloseTo(sum(Object.values(stoneManorCost().work)), 6);
  expect(stone.limeT).toBeCloseTo(stoneManorCost().limeT, 6);
});
```

`ManorPanel.test.tsx`: tlačítko `data-testid="manor-stone"` s ikonou `dvorec-kamen`. Se `blocked` je zašedlé a `Tooltip` ukáže důvod, bez `blocked` ukáže cenu (čd, t vápna, m³ kamene). Klik zavolá `rebuildManorInStone({ villageId })`. Bez `stone` se tlačítko neukáže.

- [ ] **Step 2:** `cd apps/web && npx vitest run lib/__tests__/manor-view.test.ts components/game/hud/__tests__/ManorPanel.test.tsx` → FAIL.
- [ ] **Step 3:** Implementace. Cenu ukazuje Tooltip jako u kostela a mostu (bez slov v panelu). Server action vzorem `roofChurch`.
- [ ] **Step 4:** PASS. Kontroly.
- [ ] **Step 5:** Docs. Commit `feat(web): panel dvorce na sídle vsi, rychta a Přestavět na kámen`.

---

### Task 7: Blender – model rychty a ikony nových druhů

**Files:**

- Modify: `tools/blender/dwellings.py` (`LOG_HOUSES['rychta']` – varianta `dvorec-srub` se stejnými vnějšími půlrozměry `o=(3.2, 5.2)`; jiný vzhled: podsíň se sloupy před předním štítem, polovalbová střecha, vyšší kamenná podezdívka; výstup `rychta.glb`, náhledy `rychta_front.png` / `rychta_back.png`)
- Modify: `tools/blender/icons.py` (ikony `rychta` z `rychta.glb` a `dvorec-kamen` – jednoduchý kamenný dům z kvádrů s atlasu kamene a sedlovou střechou, stejný úhel jako `dvorec-srub`)
- Create: `apps/web/public/models/dwellings/rychta.glb`, `apps/web/public/icons/build/rychta.png`, `apps/web/public/icons/build/dvorec-kamen.png`
- Modify: `apps/web/public/models/dwellings/LICENSES.md`, `LICENSE.md` / `LICENSES.md` u ikon (vlastní práce CC0, textury z 0 A.D. CC BY-SA 3.0 – Wildfire Games, jako `dvorec-srub`)
- Test: `apps/web/lib/scene/__tests__/dwelling-models.test.ts` (nový nebo doplněný)
- Docs: `docs/code/village-trade.md` (Dvorec vojvody – model rychty, `dwellings.py`), `docs/code/scene-village.md` (modely obydlí)

**Interfaces:**

- Consumes: postup z hlavičky `dwellings.py` (atlas, props, výstupní složka) a `icons.py`.
- Produces: soubor `rychta.glb` s kořenovým uzlem `rychta` (počátek = střed půdorysu, vchod do +Z, půdorys 7 × 11 m jako `DWELLING_FOOTPRINT_M['dvorec-srub']`). Ikony 1:1 jako ostatní v `icons/build/`.

- [ ] **Step 1: Test** (FAIL):

```ts
it('rychta.glb – glTF s uzlem rychta a půdorysem srubového dvorce', () => {
  const glb = readFileSync(join(MODELS, 'rychta.glb'));
  expect(glb.subarray(0, 4).toString('ascii')).toBe('glTF');
  const json = JSON.parse(chunkJson(glb));
  expect(json.nodes.map((n: { name?: string }) => n.name)).toContain('rychta');
  const [w, , d] = sizeOf(json);
  expect(w).toBeLessThanOrEqual(DWELLING_FOOTPRINT_M['dvorec-srub'].width + 2 * 0.9);
  expect(d).toBeLessThanOrEqual(DWELLING_FOOTPRINT_M['dvorec-srub'].depth + 2 * 0.9);
});
it('ikony rychta a dvorec-kamen existují', () => {
  for (const icon of ['rychta', 'dvorec-kamen'])
    expect(existsSync(join(ICONS, `${icon}.png`))).toBe(true);
});
```

(`sizeOf` = rozsah `accessors[*].min/max` pozic. Přesah 0,9 m = přesah střechy `overhang` srubového dvorce.)

- [ ] **Step 2:** `cd apps/web && npx vitest run lib/scene/__tests__/dwelling-models.test.ts` → FAIL.
- [ ] **Step 3:** Model a ikony podle hlavičky skriptů (`blender -b --factory-startup --python tools/blender/dwellings.py -- …`). Náhledy zkontrolovat okem (malé snímky). `LICENSES.md`.
- [ ] **Step 4:** PASS. Kontroly (velikost `rychta.glb` srovnatelná s `dvorec-srub.glb`).
- [ ] **Step 5:** Docs. Commit `feat(assets): model rychty a ikony kamenného dvorce a rychty`.

---

### Task 8: Scéna – kamenný dvorec, jeho staveniště a rychta

> **Předletové rozhodnutí:** (F1) kamenný dvorec se shořelou střechou se kreslí bez střechy (jako vyhořelý kostel); (F7) po novince rychta model rychty pro každý druh dvorce.

**Files:**

- Modify: `apps/web/lib/village-view-scene.ts` (scéna obydlí nese `look?: 'stone' | 'rychta'` z `manorLook`; staveniště `stone-manor` jako scénní staveniště huti s `progress` a `scaffold`)
- Create: `apps/web/lib/scene/stone-manor.ts` (čisté – `stoneManorWorldParts(position)`: `stoneManorParts()` posunuté a natočené tak, aby osa x lodi šla podél hřebene dvorce a vchod seděl s vchodem srubového dvorce; `dwellingModelKey(d)`)
- Create: `apps/web/lib/scene/stone-manor-renderer.ts` (Babylon z konkrétních modulů; meshe `churchMeshData` + `churchScaffoldData` z `church-mesh.ts`, materiály kostela; kreslí jen při změně)
- Modify: `apps/web/lib/scene/village-renderer-shared.ts` (`LAZY_DWELLING_TYPES` / klíč modelu + `'rychta'`), `apps/web/lib/scene/village-renderer.ts` (obydlí se `stone` kreslí renderer kamenného dvorce místo `dvorec-srub.glb`, s `rychta` model `rychta.glb`; staveniště `stone-manor` jako zdivo s lešením kolem stojícího srubu)
- Test: `apps/web/lib/scene/__tests__/stone-manor.test.ts`
- Docs: `docs/code/scene-village.md` (kamenný dvorec a rychta ve scéně)

**Interfaces:**

- Consumes: `stoneManorParts` (Task 4), `manorLook` (Task 4), `churchMeshData`, `churchScaffoldData`, `churchLocalToWorld`, `DWELLING_FOOTPRINT_M`, `rychta.glb` (Task 7).
- Produces:
  - `type DwellingModelKey = DwellingType | 'rychta' | 'stone'`, `dwellingModelKey(d: { type: DwellingType; look?: 'stone' | 'rychta' }): DwellingModelKey`.
  - `stoneManorWorldParts(position: Position): { parts: ChurchPart[]; position: Position }` – poloha pro `churchLocalToWorld`.

- [ ] **Step 1: Testy** (FAIL):

```ts
it('klíč modelu: kámen, rychta jen u srubového dvorce, jinak typ', () => {
  expect(dwellingModelKey({ type: 'dvorec-srub', look: 'stone' })).toBe('stone');
  expect(dwellingModelKey({ type: 'dvorec-srub', look: 'rychta' })).toBe('rychta');
  expect(dwellingModelKey({ type: 'dvorec', look: 'rychta' })).toBe('dvorec');
  expect(dwellingModelKey({ type: 'zemnice' })).toBe('zemnice');
});
it('obrys kamenného dvorce sedí na obrysu srubového dvorce ve světě (i natočený)', () => {
  for (const rotation of [0, Math.PI / 2, 1]) {
    const pos = { x: 10, z: -5, rotation };
    const outline = outerCornersWorld(stoneManorWorldParts(pos));
    const expected = footprintCornersWorld(DWELLING_FOOTPRINT_M['dvorec-srub'], pos);
    expect(sortPts(outline)).toEqual(sortPts(expected).map(closeTo(1e-6)));
  }
});
```

- [ ] **Step 2:** `cd apps/web && npx vitest run lib/scene/__tests__/stone-manor.test.ts` → FAIL.
- [ ] **Step 3:** Implementace. Žádný import `@babylonjs/core` jako celku – hlídá e2e. Na konci jeden menší snímek dev scény (`/dev/buildings` nebo ves s kamenným dvorcem) pro kontrolu.
- [ ] **Step 4:** PASS. Kontroly.
- [ ] **Step 5:** Docs. Commit `feat(web): kamenný dvorec a rychta ve scéně`.

---

### Task 9: e2e a dokumentace

**Files:**

- Create: `apps/web/e2e/manor-building.spec.ts`
- Modify: `docs/design/manor.md` (Stav: implementováno bez dveří – Task 10 a „Dvě vsi na mapě“ v plánu dobytí vsi; Rozhodnutí plánu 1–15 jako „návrh Clauda“; Otázky)
- Modify: `docs/design/trade.md` (Dvorec vojvody – role nepřeskakuje, odkaz na manor.md), `docs/design/discoveries.md` (řádky tabulky kamenný dvorec 950 a rychta 1200, odkaz na manor.md; Rozhodnutí – Martin 12. 12. 2026), `docs/design/stone-masonry.md` (třetí zděná stavba huti – kamenný dvorec)
- Modify: `CLAUDE.md` (mapa kódu – řádek `village-masonry.md` + „kamenný dvorec“, řádek `village-trade.md` + „dvorec jako budova a sídlo vsi“)
- Docs: kontrola, že `docs/code/village-trade.md`, `village-masonry.md`, `village-buildings.md`, `village-people.md`, `journey.md`, `scene-village.md` a `web-ui.md` popisují stav po Tascích 1–8 (`npm run check:docs`)

**Interfaces:**

- Consumes: helpery `apps/web/e2e/village-helpers.ts` (`newPlayer`, `found`, `changeVillageState`, `villageState`, `pollVillage`, `openManor`, `withBuiltFirstDwelling`), vše z Tasků 1–8.
- Produces: e2e spec (projekt `chromium`).

- [ ] **Step 1: Spec** (FAIL, dokud něco chybí):
  1. „Ves bez dvorce“: založit ves, `changeVillageState` – vojvodova domácnost do nové polozemnice, dvorec pryč, `manorId: null`. Panel vsi se otevře na domě vojvody (`openManor`, portrét s Tooltip „Dům vojvody“). V nabídce staveb je Dvorec vojvody. Umístit ho, `pollVillage` až je ve stavu stavba obydlí druhu `dvorec` a nabídka Dvorec zmizí.
  2. „Kamenný dvorec“: ves v roce 1000 se srubovým dvorcem bez huti. V panelu dvorce je `manor-stone` zašedlé a Tooltip má `STONE_MANOR_NO_LODGE`.
  3. „Rychta“: ves v roce 1250 se srubovým dvorcem – Tooltip portrétu „Rychta“.
- [ ] **Step 2:** `E2E_PORT=3019 TEST_DATABASE=bohemia_test_dvorec npm run test:e2e -- manor-building` (sériově, `pgrep -f "[p]laywright"`) → PASS. Pak celý `npm run test:e2e` jednou na konci.
- [ ] **Step 3:** Dokumentace podle Files. Rozhodnutí: Martinova slova s datem, vlastní jako „návrh Clauda“. `grep -rn "koordinátor" docs/design/manor.md` prázdné.
- [ ] **Step 4:** Kontroly včetně `npm run check:docs`.
- [ ] **Step 5:** Commit `test(e2e): dvorec jako budova; docs: dvorec, kamenný dvorec, rychta`.

---

### Task 10: Dveře dvorce v boji u dveří

> **Předletové rozhodnutí:** (F3) v testu přejmenuj lokální konstantu, ať nezastiňuje `MANOR` z rules; (F8) úloha počká na sloučení dobývání budov.

> Stojí na plánu dobývání budov – začíná až po jeho sloučení (Tasky 2, 3 a 5). Ostatní úlohy tohoto plánu na něm nezávisí.

**Files:**

- Modify: `packages/game/src/domain/village/rules/rules-people.ts` (`MANOR.doorManHours: 4` s odkazem na manor.md – Druhy dvorce, Dveře, Martin 13. 12. 2026)
- Modify: `packages/game/src/domain/village/people/manor.ts` (`manorDoorManHours`)
- Modify: `packages/game/src/domain/war/journey-types.ts` (`JourneyDoor.doorManHours?: number`, `JourneyDoor.doorBroken?: true`)
- Modify: `packages/game/src/domain/war/journey-church-door.ts` (`doorStep` zobecnit na `doorWork` nad místem dveří a záznamem práce; kostel volá s `cutGate.palisade`, chování beze změny)
- Modify: `packages/game/src/domain/war/journey-burn.ts` (`approachBuilding` `enter`: dvorec s lidmi jiného rodu uvnitř bez `doors.beaten` → hloučky ke dveřím, `doorWork` do `doorBroken`, teprve pak `openDoorFight`; obyčejné obydlí, dílna a prázdný dvorec beze změny)
- Test: `packages/game/src/domain/war/__tests__/journey-manor-door.test.ts`; `journey-church-door.test.ts`, `church-door-fight.test.ts`, `journey-house-door.test.ts` zelené beze změny
- Docs: `docs/code/journey.md` (Útok skupiny na stavbu – dveře dvorce), `docs/design/building-capture.md` (bod 3 Lidé uvnitř a řádek „Dveře dvorce a dílny jako u obydlí“ – dvorec má dveře podle manor.md, Martin 13. 12. 2026), `docs/design/manor.md` (Stav: implementováno celé kromě „Dvě vsi na mapě“)

**Interfaces:**

- Consumes:
  - z plánu dobývání budov, Task 2: `JourneyDoor` (`{ villageId; dwellingId; beaten }`), `JourneyState.doors`, `houseGroupsIn`;
  - z plánu dobývání budov, Task 3: `BuildingTarget.mode`;
  - z plánu dobývání budov, Task 5: `approachBuilding` `enter` s bojem u dveří obydlí, `DoorSeat` s `dwellingId`, `openDoorFight`, `beatAtDoor`;
  - z tohoto plánu: `Dwelling.stone` (Task 4), `villageManorId` (Task 1);
  - existující `FORTIFICATIONS.assault.manHours.cutGate.palisade`, `FORTIFICATIONS.assault.maxMen`, `plunderersIn`, `atSite`, `hoursPerTick`.
- Produces:
  - `MANOR.doorManHours` = 4.
  - `manorDoorManHours(village: Pick<VillageState, 'manorId' | 'dwellings' | 'constructions'>, dwellingId: number): number` – dvorec: `stone` ? `cutGate.palisade` : `MANOR.doorManHours`; jiné obydlí 0.
  - `doorWork(s: JourneyState, own: readonly JourneyGroup[], at: { pos: Pos }, job: { doorManHours?: number; doorBroken?: true }, needManHours: number, hoursPerTick: number): boolean`.

- [ ] **Step 1: Testy** (FAIL) – fixtury `capture-fixtures.ts` z plánu dobývání budov (`worldOf`, `enemyVillage`, `presenceIn`, `party`, `buildingTarget`, `run`, `chunksAgree`, `NEAR`); `HPT = hoursPerTick(clock)`, `ticksFor(h, men) = Math.ceil(h / (men * HPT) - 1e-9)`:

```ts
const MANOR = villageManorId(enemyVillage())!;
const inManor = presenceIn({ kind: 'dwelling', dwellingId: MANOR }, 'h-knezice', 3);
const enter = { attack: buildingTarget(MANOR, { mode: 'enter', raided: true }) };

it('dřevěný dvorec s lidmi – 4 muži vyrazí dveře za 1 h, do té doby žádný boj, pak boj u dveří', () => {
  const world = worldOf(enemyVillage(), { facts: [inManor] });
  const d = untilDoorBroken(world, party(4, NEAR, enter), 400);
  expect(d.workTicks).toBe(ticksFor(MANOR.doorManHours, 4));
  expect(d.fightsBefore).toEqual([]);
  expect(d.state.doors?.[0]).toMatchObject({
    villageId: 'knezice',
    dwellingId: MANOR,
    doorManHours: expect.closeTo(4, 9),
    doorBroken: true,
  });
  const r = run(world, d.state, 1);
  expect(r.state.fights?.[0]?.door).toMatchObject({ villageId: 'knezice', dwellingId: MANOR });
});
it('kamenný dvorec – 12 mužohodin (4 muži 3 h); 6 mužů jako 4', () => {
  const world = worldOf(withStone(enemyVillage(), MANOR), { facts: [inManor] });
  expect(untilDoorBroken(world, party(4, NEAR, enter), 800).workTicks).toBe(ticksFor(12, 4));
  expect(untilDoorBroken(world, party(6, NEAR, enter), 800).workTicks).toBe(ticksFor(12, 4));
});
it('prázdný dvorec – dveře se nevyrážejí, útok skončí u dveří', () => {
  const r = run(worldOf(enemyVillage()), party(4, NEAR, enter), 80);
  expect(r.state.doors ?? []).toEqual([]);
  expect(r.state.parties[0]!.attack).toBeUndefined();
});
it('obyčejné obydlí s lidmi – rovnou boj u dveří (beze změny)', () => {
  const house = otherDwellingId(enemyVillage());
  const inHouse = presenceIn({ kind: 'dwelling', dwellingId: house }, 'h-knezice', 3);
  const fights = fightsEachTick(
    worldOf(enemyVillage(), { facts: [inHouse] }),
    party(6, NEAR, { attack: buildingTarget(house, { mode: 'enter', raided: true }) }),
    5,
  );
  expect(fights.length).toBeGreaterThan(0);
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
  expect(
    chunksAgree(() => worldOf(enemyVillage(), { facts: [inManor] }), party(4, NEAR, enter), 200),
  ).toBe(true);
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-manor-door.test.ts` → FAIL.
- [ ] **Step 3:** Implementace. Stav cílové vsi ber z téhož místa, odkud `approachBuilding` bere obydlí cíle. Rozdělaná práce zůstává v `JourneyDoor` (po kouscích = vcelku), záznam vzniká s první prací a `beaten` doplní boj jako dnes.
- [ ] **Step 4:** PASS. Testy dveří kostela a domu beze změny. Kontroly.
- [ ] **Step 5:** Docs. Commit `feat(game): dveře dvorce – 4 mužohodiny, kamenný 12, pak boj u dveří`.

---

## Co se oproti dnešku změní

- Shořelý nebo rozpadlý dvorec už nepředá roli nejstaršímu obydlí. Ves je bez dvorce, panel vsi stojí na domě vojvody a v nabídce staveb je Dvorec vojvody.
- Prázdný dvorec nechátrá a dožilý se přestaví.
- Od novinky kamenný dvorec je v panelu dvorce tlačítko Přestavět na kámen (stavba huti jako kostel). Od novinky rychta se dvorec jmenuje Rychta a srubový dvorec vypadá jinak.
- Útočníci vyrážejí dveře dvorce s lidmi uvnitř 4 mužohodiny (kamenného 12), teprve pak bojují u dveří (Task 10).

## Otázky pro Martina

Rozhodnuto koordinátorem (návrh Clauda, 13. 12. 2026 – Martin smí vetovat):

1. ~~**Shořelý kamenný dvorec**~~ – zdi zůstanou stát jako u kostela; dvorec neslouží (nikdo v něm nebydlí, panel vsi přejde na dům vojvody), dokud hráč nedá postavit novou střechu za práci a dřevo střechy (obdoba kostela – [kostely](../../design/churches.md), Útok na kostel otázka 5). Kamenné zdi, které by po požáru zmizely, by ve hře nedávaly smysl. Úloha 5 podle toho.
2. ~~**Správce a nový dvorec**~~ – správce (i NPC rodu) postaví nový dvorec ve vsi bez dvorce jako ostatní obydlí, která staví za nepřítomného hráče; přestavbu na kámen ne – je to drahá volba hráče. Úloha 3 podle toho.
