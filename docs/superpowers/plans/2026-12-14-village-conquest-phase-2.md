# Dobytí vsi – fáze 2: Mapa pro dvě vsi (jádro, neškodné) – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Na jedné mapě smějí žít dvě vsi dvou pánů – každá se svým celým `VillageState`, se sdílenou mapou, s vlastníkem obydlí, staveb, ohrad a hromad, s kroky mapy jen u hosta a s dopočtem a zápisem ve dvojici. Do hry se druhá ves zatím nedostane, jen vývojovým seedem.

**Architecture:** Klíče stavu rozdělí tabulka `VILLAGE_KEY_SCOPE` (mapa / vlastní / dělené po podklíčích) a funkce `mapPart` / `withMapPart`. Věci na mapě nesou volitelné `villageId` (chybí = host) a výběry se ptají `ownsOnMap`. `advanceVillage(…, { mapRole })` pouští kroky mapy jen u hosta a `advanceMap` jde po dnech: host, přenos mapy, druhá ves, přenos mapy. Druhá ves má v DB druhé sídlo s odkazem `map_settlement_id`. Načtení a zápis jdou spolu (`findMap` / `saveMap`), samotné `save` vsi se sdílenou mapou adaptér odmítne.

**Tech Stack:** TypeScript 6, Vitest, Drizzle/PostgreSQL (1 migrace), Next.js 16, Babylon.js 9, Playwright (projekt `worker`).

**Spec:** `docs/design/village-conquest.md` (Pravidla – Dvě vsi na jedné mapě, Přístupy) a schválený celkový plán `docs/superpowers/plans/2026-12-13-village-conquest.md` (Rozhodnutí plánu 9–14, Mapa míst, která dnes počítají s jednou vsí na mapě, Fáze 2). Rozhodnutí 9–13 jsou závazná. Kde je kód od 13. 12. jiný, platí sekce „Otázky a rozhodnutí plánu“ níž.

## Global Constraints

**Jazyk a git**

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky. V češtině jen „–“ s mezerami, nikdy „—“.
- Commity Conventional Commits česky, zpráva v souboru (`git commit -F <soubor>`), poslední řádek `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Pracovní strom a větev určí Claude (hlavní relace). Fáze začíná od `main` se sloučenou fází 1 (`feat/village-conquest-2`). Úlohy jdou postupně.
- Žádné `git stash` ani `git push`. `git add` jen souborů úlohy.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“.

**Neškodnost (fáze 2)**

- Hra se pro hráče nemění. Druhá ves vznikne jen vývojovým seedem (`db:seed-test-world -- --co-village`) a v e2e.
- **Zlatý otisk vsi** (`village-golden.test.ts`, `village-golden-long.test.ts`, `summer-slaughter-golden.test.ts`) a **zlaté otisky krajiny, překážek a kostry světa se v žádné úloze nemění.** Žádná úloha je nepřepisuje. Když se otisk změní, je to chyba úlohy.
- Ves bez `mapShare` (každá dnešní ves) se chová bit po bitu jako dnes, i pořadí klíčů v JSON (otisk je `JSON.stringify`). Nové klíče se do stavu nepíšou, dokud nejsou potřeba (žádné `villageId: undefined` v nových objektech jediné vsi).
- Žádné nové číslo pravidel, `rules*.ts` beze změny.

**Nové části stavu**

- Jsou volitelné, chybějící znamená jedinou ves na mapě. Fáze nemá převod ve `VILLAGE_MIGRATIONS`.
- Patří sem `VillageState.mapShare?: MapShare` a `villageId?: string` na `Dwelling`, `Construction`, `Pen`, `LogStack` a `StoneStack`.

**Hexagon a determinismus**

- Doména a use-casy jsou bez I/O, bez `Date.now()`, bez `new Date()` bez argumentu a bez `Math.random()`. Herní logika je jen v `packages/game`.
- Pevné pořadí ve dvojici: každý den nejdřív host, pak druhá ves. Mapa se přenáší celá po každém průchodu.
- Vcelku = po kouscích: dvojice po 1 / 7 / 40 dnech (i s JSON mezi kousky) dá tytéž stavy obou vsí.
- `nextId` je jeden čítač pro mapu (lidé i stavby obou vsí). Id lidí a věcí jsou na mapě jedinečná.

**DB**

- Jediná migrace (Task 12) se generuje `npm run db:generate`. **Migraci do `bohemia` a `bohemia_play` pouští Claude (hlavní relace)**, implementer nikdy.
- `test:db` s `TEST_DATABASE=bohemia_test_map` (databázi založí a zmigruje `test:db` sám).

**Ověření**

- Unit testy ve workspace s `--testTimeout=30000`: `cd packages/game && npx vitest run <cesta> --testTimeout=30000` (obdobně `packages/server`, `packages/db`, `apps/web`).
- Před commitem každé úlohy `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`.
- `npm run test:slow` v každé úloze, která sahá na simulaci vsi (8, 9a, 9b, 10, 11).
- `TEST_DATABASE=bohemia_test_map npm run test:db` v úlohách 12, 13b a 15b.
- e2e jen v úlohách 15a a 15b, sériově (`pgrep -f "[p]laywright"` s cestou binárky), vždy `E2E_PORT=3019 TEST_DATABASE=bohemia_test_map`.
- Každá úloha zapíše změnu do svého `docs/code/*.md` (`check:docs` hlídá jména).

**Postup práce**

- Číst po kouscích (`grep -n`, `sed -n`). Úloha má nejvýš ≈ 120 kroků.
- Pomocné funkce v ukázkách testů, které neuvádí žádné Interfaces (`personOfHousehold`, `ripeField`, `chunked`…), jsou lokální v souboru testu.
- Odchylky zapsat pod úlohu jako „Hotovo – odchylky:“.

## Review Focus

1. **Jediná ves se nezmění.** Zlatý otisk vsi, pořadí klíčů a výsledek dnešních testů bez `mapShare`. Hlídá `village-golden.test.ts` v každé úloze a `withMapPart(s, mapPart(s))` stejné i v `JSON.stringify` (Task 8).
2. **Mapa obou vsí je po každém dni stejná a nic se neztratí.** Věc, kterou druhá ves dnes založila, je zítra v obou stavech, a to s její značkou. Testy `mapa obou vsí je po každém dni stejná` (Task 11), `nová stavba druhé vsi dostane značku na konci dne` (Task 9a) a `akce hráče ve druhé vsi se zapíše do obou` (Task 13a).
3. **Nic se nepočítá dvakrát.** Sdílené pole se sklidí jednou, zvěř, zarůstání a pohromy proběhnou jednou (jen host). Testy `sdílené dozrálé pole sklidí host napřed` (Task 11) a `druhá ves kroky mapy přeskočí` (Task 10).
4. **Zápis jen ve dvojici.** Samotné `save` vsi se sdílenou mapou spadne. Souběžná změna jedné vsi dvojice způsobí konflikt verzí a opakování, ne ztrátu. Testy `save vsi se sdílenou mapou vyhodí` a `saveMap s cizí verzí jedné vsi nic nezapíše` (Task 12) a `souběh dvou pánů nad dvojicí` (Task 13b).
5. **Druhá ves nesahá na věci hostu a naopak.** Bydlení, staveniště, chátrání, přestavby, ohrady a hromady se řídí jen vlastníkem. Jámy hostu druhá ves nezná. Testy v úlohách 9a a 9b.

## Otázky a rozhodnutí plánu

Rozhodnutí 9–13 celkového plánu platí. Kód od 13. 12. (dobývání budov, dvorec jako budova – `manorId` zůstal rolí obydlí, fáze 1) si vynutil tato upřesnění (návrh Clauda – Martin smí vetovat):

1. **Zámky dvou pánů.** Rozhodnutí 13 chce „zámky obou hráčů přes `runUnderLocks`“. Zámek ale není reentrantní a `locks.ts` zakazuje čekat na zámek uvnitř jiného. Web (`guardedAction`) i worker (`advancePlayer`) přitom už zámek držitele drží, když ves dopočítávají. Proto:
   - Web bere hned na začátku zámky všech držitelů mapy (`lockOwnersOf` → `exclusivePlayers` nad `runUnderLocks`, Task 15a).
   - Worker bere pro dvojici zámky obou bez čekání (`tryRunUnderLocks`, Task 13b).
   - Ostatní use-casy, které se vsi dvojice dotknou pod jedním zámkem (zásilky, výkupné, pošta, správa), chrání kontrola verzí obou vsí v `saveMap`. Konflikt znamená nový pokus, nic se neztratí.
2. **`holderAt` zůstává.** Vrací jen držitele sídla mapy (`map_settlement_id IS NULL`). Místo `holdersAt` přibude `SettlementRepository.coSettlementsOf(mapSettlementId)`. `landOf` / `settlementMap` složí `villageIds`, host první (Task 14).
3. **Krajina druhého sídla.** `premium_type` se podle Rozhodnutí 9 nekopíruje. `settlementLandscape` (22 volání) by ale pak druhému sídlu prémiové mapy vygeneroval jinou krajinu. Adaptér proto vyplní `Settlement.premiumType` druhého sídla typem sídla mapy. Sloupec zůstane null, takže `premiumTypeCounts` a `lastPremiumType` počítají jako dnes. Obdobně `weatherSeedOf`, `merchantStopsOf`, `discoveriesOf` a `contagionOf` pro sídlo s odkazem čtou sídlo mapy (Task 12).
4. **Indexy.** `settlement_local_idx` (místní mřížka odříznutého rodu) platí taky jen mezi sídly bez odkazu, protože druhé sídlo kopíruje i `local_x` / `local_y`. Nový unikátní `settlement_map_uq` na `map_settlement_id` (aktivní sídla) hlídá, že na mapě je nejvýš jedna druhá ves (spec: „dvě vsi“).
5. **Značka nových věcí.** Zakládání staveb je ve 32 místech. Proto značku `villageId` nedává každé z nich, ale `stampNewOnMap`: na konci dne druhé vsi a po akci hráče ve druhé vsi označí všechny nové věci podle čítačů id (`nextId`, `nextStoneStackId`). Dokončená stavba předá značku obydlí (`finishConstructions`).
6. **Kroky mapy navíc k Rozhodnutí 12** (jinak by sdílená pole a cesty dostaly změnu dvakrát): škody zvěře na polích (`damageWindowStart`, `wildlifeDamageDay`) a měsíční cesty (`roadsMonthSteps`, `roadFieldsDay`, `gateRoadCrossings`). Pohromy kraje (`localDisastersDay`, `weatherDay`) a mor dobytka (`cattlePlagueDay`) u hosta ve fázi 2 zasáhnou jen věci a stáda hostu (`ownsOnMap`). Druhou ves zasáhnou až ve fázi 3 (Task 20).
7. **Den druhého pána.** Rozhodnutí 13 neříká, odkud se den druhého pána vezme. Přidá se volitelný port `VillageRepository.ownerTodayOf?(settlementId)`. Den dvojice je `min(den volajícího, ownerTodayOf(sídlo druhé vsi))`. Bez portu (unit testy) platí den volajícího.
8. **Vývojová druhá ves vznikne z domácnosti hostu** (`carveCoVillage`). Rodina se svým obydlím odejde poštou `household-arrives` jako ve fázi 1. Noví lidé nevznikají, protože id lidí musí být na mapě jedinečná (`nextId` je společný). Vymře-li host, kroky mapy ve fázi 2 stojí. Předání mapy řeší fáze 4 (`foldMap`).
9. **Číslování úloh.** Úlohy 8–15 jsou rozdělené na 8, 9a, 9b, 10, 11, 12, 13a, 13b, 14, 15a a 15b. Fáze 3 tak dál začíná Úlohou 16.

## Soubory

| Soubor                                                                                                                  | Úloha  | Co                                                            |
| ----------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------- |
| `packages/game/src/domain/village/core/map-share.ts` (nový)                                                             | 8      | `VILLAGE_KEY_SCOPE`, `mapPart`, `withMapPart`                 |
| `packages/game/src/domain/village/core/map-owner.ts` (nový)                                                             | 9a     | `ownsOnMap`, `mapIdsOf`, `stampNewOnMap`                      |
| `packages/game/src/domain/village/people/co-village.ts` (nový)                                                          | 9a     | `carveCoVillage`                                              |
| `packages/game/src/domain/village/types/*.ts`                                                                           | 9a     | `MapShare`, `villageId?` na pěti typech                       |
| `packages/game/src/domain/village/{people,core,steward,livestock,fields}/…`                                             | 9a, 9b | výběry s `ownsOnMap`                                          |
| `packages/game/src/domain/village/core/simulate.ts`                                                                     | 9a, 10 | značka na konci dne, `AdvanceOptions.mapRole`                 |
| `packages/game/src/domain/village/core/advance-map.ts` (nový)                                                           | 11     | `advanceMap`, `advanceMapSteps`                               |
| `packages/game/src/domain/village/core/__tests__/co-village-fixtures.ts` (nový)                                         | 9a     | `pairOf` pro testy úloh 9a–11                                 |
| `packages/db/src/schema/settlement.ts`, `packages/db/drizzle/00xx_*.sql`                                                | 12     | `map_settlement_id`, indexy                                   |
| `packages/game/src/application/{settlements,villages}.ts`                                                               | 12     | porty `coSettlementsOf`, `findMap`, `saveMap`, `ownerTodayOf` |
| `packages/db/src/adapters/{settlement,village}-repository.ts`                                                           | 12     | adaptéry, pojistka `save`                                     |
| `packages/game/src/application/update-village.ts`, `save-village.ts` (nový)                                             | 13a    | dopočet a zápis dvojice                                       |
| `packages/game/src/application/{advance-world,locks}.ts`                                                                | 13b    | worker, `tryRunUnderLocks`                                    |
| `packages/server/src/campaign-cells.ts`, `domain/war/*`, `application/*`                                                | 14     | `villageIds` obou vsí, `mapHostId`, vlastník budovy           |
| `apps/web/lib/{village,game,exclusive,village-view}.ts`, scéna a výběr                                                  | 15a    | načtení, zámky, cizí obydlí                                   |
| `packages/game/src/application/co-village.ts`, `apps/web/scripts/seed-test-world.ts`, `apps/web/e2e/co-village.spec.ts` | 15b    | seed a e2e                                                    |

---

### Task 8: Rozdělení stavu – `VILLAGE_KEY_SCOPE`, `mapPart`, `withMapPart`

**Files:**

- Create: `packages/game/src/domain/village/core/map-share.ts`
- Modify: `packages/game/src/domain/village/index.ts` (export)
- Test: `packages/game/src/domain/village/core/__tests__/map-share.test.ts`
- Docs: `docs/code/village-core.md` – nová sekce „Dvě vsi na jedné mapě“ (rozdělení stavu)

**Interfaces:**

- Consumes: `VillageState` (`types/types-state.ts:284`, dnes 166 klíčů).
- Produces:

```ts
export type KeySplit<T> = { readonly map: readonly (keyof T)[] };
export type VillageKeyScope = {
  readonly [K in keyof VillageState]-?: 'map' | 'own' | KeySplit<NonNullable<VillageState[K]>>;
};
export const VILLAGE_KEY_SCOPE: VillageKeyScope;
/** Sdílená část stavu – klíče 'map' celé a u dělených klíčů jen podklíče z `map`. */
export type MapPart = Partial<VillageState>;
export function mapPart(state: VillageState): MapPart;
/** Nový stav: mapa ze `map`, vlastní část ze `state`; vstupy nemění. */
export function withMapPart(state: VillageState, map: MapPart): VillageState;
```

**Zařazení klíčů (závazné zásady, každý klíč projde jednou):**

- `'map'` patří všemu, co leží na mapě nebo je odvozené z mapy, i sdíleným čítačům:
  - `nextId`, `dwellings`, `fields`, `parts`, `constructions`, `cemeteries`, `clearedObstacles`, `felledTrees`, `orchards`, `vineyards`;
  - `logStacks`, `stoneStacks`, `nextStoneStackId`, `quarries`, `sacredOaks`, `groves`, `sacredBuildings`, `threshingFloors`, `pens`, `fortifications`, `sacredRuins`;
  - `places`, `placesKey`, `walkLayoutKey`, `routes`, `roadLandKey`, `ruins`, `orePits`, `kilnRemnants`, `campRemnants`, `woods`, `wildTrees`;
  - `churches`, `trails`, `piers`, `bridges`, `weatherSeed`, `contagion`, `locusts`.
- `'own'` patří lidem, jejich zásobám, hospodaření, kronice, rodu, správě, zprávám a vozům:
  - mimo jiné `seed`, `foundedDay`, `lastDay`, `people`, `season`, `threshingSeason`, `storesKg`, `chronicle`, `grainPits`, `grainPitWork`, `manorId`;
  - dál `dynasty`, `steward`, `lord`, `outbox`, `news`, `tidings`, `carts`, `boats`, `coins`, `arms`, `sheaves`, `hay`, `labor`, `happiness`;
  - `mapShare` (přidá Task 9a).
- Příznaky převodů (`plotsMigrated`, `shapesChecked`, `oldQuarriesMoved`, `armsCapped`, `archeryBows`, `sowingRotation`, `*Failed`) jdou za daty, která převáděly.
- Dělené klíče (`KeySplit`, ostatní podklíče jsou vlastní):
  - `wildlife.map = ['land', 'deer', 'boar', 'hares', 'foxes', 'wolves', 'bear', 'fishKg', 'damage']`
  - `disasters.map = ['protection', 'hail', 'flood', 'tornado', 'override']`
  - `roads.map = ['nextId', 'liningPlanned', 'roads', 'trees', 'settledDay', 'conditionSeeded', 'bridgesSeeded', 'trailsRestored', 'apples', 'rebuilt', 'repaired', 'tidyKey', 'cutEnds', 'cartCandidates', 'swath', 'swathChecked', 'earthworks', 'junctions']` (vlastní jsou `labor` a `visits`)
  - `livestock.map = ['land']` (stáda, mláďata a porážka jsou vlastní)
- Sporný klíč implementer zařadí podle toho, který krok ho píše: krok mapy (Rozhodnutí 12 a bod 6 výš) → `'map'`. Volbu zapíše do komentáře u klíče v `map-share.ts`.

**Algoritmus `withMapPart`** (pořadí klíčů rozhoduje o otisku):

- Klíče se procházejí v pořadí klíčů `state`.
- Klíč `'map'`: když ho `map` má, hodnota se převezme na stejném místě. Když ho nemá, klíč z výsledku zmizí. Klíče mapy, které `state` nemá, se připojí na konec v pořadí `map`.
- Dělený klíč: vlastní podklíče ze `state` v jejich pořadí, podklíče z `map` na svých místech, nové na konec. Bez jediného podklíče klíč zmizí.
- Mělká kopie, žádný `structuredClone` – stav je v simulaci klonovaný jednou (`cloneState`).

- [ ] **Step 1: Napsat padající test**

```ts
describe('rozdělení stavu vsi', () => {
  const s = advanceVillage(found(at(503, 3, 1)), at(505, 9, 1), null);

  it('withMapPart(s, mapPart(s)) vrátí týž stav i pořadí klíčů', () => {
    const back = withMapPart(s, mapPart(s));
    expect(back).toEqual(s);
    expect(JSON.stringify(back)).toBe(JSON.stringify(s));
  });
  it('mapa nese sdílené klíče a podklíče, vlastní část ne', () => {
    const m = mapPart(s);
    expect(m.fields).toEqual(s.fields);
    expect(m.nextId).toBe(s.nextId);
    expect('people' in m).toBe(false);
    expect('storesKg' in m).toBe(false);
    expect(m.wildlife === undefined || !('dogs' in m.wildlife)).toBe(true);
  });
  it('withMapPart přepíše jen mapu – lidé a zásoby cíle zůstanou', () => {
    const other: VillageState = { ...s, people: [], storesKg: 1, fields: [] };
    const merged = withMapPart(other, mapPart(s));
    expect(merged.fields).toEqual(s.fields);
    expect(merged.people).toEqual([]);
    expect(merged.storesKg).toBe(1);
  });
  it('klíč mapy, který zdroj nemá, z cíle zmizí', () => {
    const { orchards: _gone, ...rest } = { ...s, orchards: [] };
    expect('orchards' in withMapPart({ ...s, orchards: [] }, mapPart(rest as VillageState))).toBe(
      false,
    );
  });
  it('každý klíč stavu je zařazený', () => {
    // @ts-expect-error – chybí zařazení ostatních klíčů
    const partial: VillageKeyScope = { seed: 'own' };
    expect(partial).toBeDefined();
    for (const scope of Object.values(VILLAGE_KEY_SCOPE)) {
      expect(scope === 'map' || scope === 'own' || Array.isArray(scope.map)).toBe(true);
    }
  });
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/map-share.test.ts --testTimeout=30000` → FAIL (modul neexistuje).
- [ ] **Step 3:** Implementovat `map-share.ts` podle Interfaces a zásad zařazení. Exportovat z `domain/village/index.ts`.
- [ ] **Step 4:** Týž příkaz → PASS. Pak `npx vitest run src/domain/village/core/__tests__/village-golden.test.ts --testTimeout=30000` → PASS (otisk beze změny).
- [ ] **Step 5:** Sekce „Dvě vsi na jedné mapě – rozdělení stavu“ v `docs/code/village-core.md` (zásady, dělené klíče). Kontroly z Global Constraints a `npm run test:slow` → PASS.
- [ ] **Step 6:** Commit `feat(game): rozdělení stavu vsi na mapu a vlastní část`.

---

### Task 9a: Vlastník věcí – typy, `ownsOnMap`, značka, bydlení a vývojová druhá ves

**Files:**

- Create: `packages/game/src/domain/village/core/map-owner.ts`, `packages/game/src/domain/village/people/co-village.ts`
- Create: `packages/game/src/domain/village/core/__tests__/co-village-fixtures.ts`
- Modify:
  - typy: `types/types-people.ts:362` (`Dwelling`), `types/types-construction.ts:118` (`Construction`), `types/types-livestock.ts:235` (`Pen`), `types/types-state.ts:115/140` (`LogStack`, `StoneStack`) a `VillageState.mapShare`;
  - `core/map-share.ts` (`mapShare: 'own'`) a `core/simulate.ts` (`advanceVillageSteps` – značka na konci dne);
  - bydlení: `people/households.ts` (`occupyEmptyDwellings:185`, `availableSettlers:238`), `people/displaced.ts` (`freePlaces`, `housingPlaces:31`, `vacateDwelling`, `rehouseDisplaced`), `people/lodge.ts` (`hostDwellingId:103`, `settleArrival`), `people/log-house-settle.ts` (`isEmptyLogHouse:29`);
  - `trade/people-trade.ts` (`newcomerHome:277`), `people/manor.ts` (`villageManorId:50`, `withManor:102` – náhradní „nejstarší obydlí“ jen z vlastních), `people/household-move.ts` (export `takeHouseholdShare:146`).
- Test: `packages/game/src/domain/village/core/__tests__/map-owner.test.ts`, `packages/game/src/domain/village/people/__tests__/co-village.test.ts`
- Docs: `docs/code/village-core.md` (vlastník věcí), `docs/code/village-people.md` (bydlení ve dvojici)

**Interfaces:**

- Consumes: `mapPart`, `withMapPart` (Task 8); `householdOf`, `settleHousehold`, `MovingHousehold` (`people/household-move.ts`); `newSteward` (jako ve `village-golden-fixture.ts`).
- Produces:

```ts
// types/types-state.ts
export interface MapShare {
  /** Id této vsi (village.id). */
  villageId: string;
  /** true = ves drží mapu (sídlo bez odkazu) a pouští kroky mapy. */
  host: boolean;
}
// VillageState: mapShare?: MapShare;
// Dwelling, Construction, Pen, LogStack, StoneStack: villageId?: string; – chybí = host

// core/map-owner.ts
export function ownsOnMap(
  state: Pick<VillageState, 'mapShare'>,
  thing: { villageId?: string },
): boolean;
// bez mapShare → true; host → thing.villageId === undefined || === mapShare.villageId;
// druhá ves → thing.villageId === mapShare.villageId
export interface MapIds {
  nextId: number;
  nextStoneStackId: number;
}
export function mapIdsOf(state: Pick<VillageState, 'nextId' | 'nextStoneStackId'>): MapIds;
/** Druhá ves (mapShare.host === false): neoznačeným věcem s id ≥ `before` dá villageId (mutuje). Jinak nic. */
export function stampNewOnMap(state: VillageState, before: MapIds): void;

// people/co-village.ts
export interface CoVillageInput {
  hostVillageId: string;
  guestVillageId: string;
  /** Člen domácnosti hostu, která odejde i se svým obydlím (ne muž rodu ani šlechtic). */
  personId: number;
  /** Seed druhé vsi (náhoda jejích dnů). */
  seed: number;
}
/** Vývojová druhá ves (Rozhodnutí 8 této fáze); host musí být dopočítaný (den = host.lastDay). */
export function carveCoVillage(
  host: VillageState,
  input: CoVillageInput,
): { host: VillageState; guest: VillageState };

// core/__tests__/co-village-fixtures.ts
export function pairOf(state?: VillageState): { host: VillageState; guest: VillageState };
// výchozí: found(at(503, 3, 1)) dopočtený do at(505, 9, 1) bez krajiny, první domácnost bez muže rodu
```

**`carveCoVillage`:**

- Domácnost (`householdOf`) bydlí sama v jednom obydlí, jinak `Error`. To obydlí dostane `villageId = guestVillageId`.
- Díl zásob a stád jde přes `takeHouseholdShare`. Druhá ves je prázdná vlastní část (`seed`, `foundedDay = lastDay = host.lastDay`, `people: []`, `season: null`, `threshingSeason: null`, `storesKg: 0`, `hungry: false`, `commonLaborHistory: []`, `chronicle: []`, `manorId: null`, `steward: newSteward(day, true)`) s mapou hostu (`withMapPart`).
- Rodina přijde přes `settleHousehold(guest, day, { kind: 'household-arrives', key: 'co-village:<guestVillageId>', household, dwellingId, fromVillageId: hostVillageId })`.
- Obě vsi dostanou `mapShare`. Host má `{ villageId: hostVillageId, host: true }`.

- [ ] **Step 1: Napsat padající testy** (`map-owner.test.ts`, `co-village.test.ts`)

```ts
it('ownsOnMap: samotná ves vlastní vše, host neoznačené, druhá ves jen své', () => {
  expect(ownsOnMap({}, { villageId: 'g' })).toBe(true);
  expect(ownsOnMap({ mapShare: { villageId: 'h', host: true } }, {})).toBe(true);
  expect(ownsOnMap({ mapShare: { villageId: 'h', host: true } }, { villageId: 'g' })).toBe(false);
  expect(ownsOnMap({ mapShare: { villageId: 'g', host: false } }, {})).toBe(false);
  expect(ownsOnMap({ mapShare: { villageId: 'g', host: false } }, { villageId: 'g' })).toBe(true);
});
it('druhá ves dostane domácnost s jejím obydlím a mapu hostu', () => {
  const before = pairSource(); // lokální: stav před rozdělením
  const { host, guest } = pairOf(before);
  expect(host.people.length + guest.people.length).toBe(before.people.length);
  expect(JSON.stringify(mapPart(host))).toBe(JSON.stringify(mapPart(guest)));
  const home = guest.dwellings.find((d) => d.id === guest.people[0]!.dwellingId)!;
  expect(home.villageId).toBe('g');
  expect(guest.grainPits).toBeUndefined();
});
it('nová stavba druhé vsi dostane značku na konci dne', () => {
  const { guest } = pairOf();
  const next = advanceVillage(withStartedDwelling(guest), guest.lastDay + 1, null);
  for (const c of next.constructions.filter((c) => c.id >= guest.nextId))
    expect(c.villageId).toBe('g');
});
it('druhá ves se nenastěhuje do prázdného obydlí hostu', () => {
  const { guest } = pairOf(withEmptyHostDwelling());
  const next = advanceVillage(withHomelessFamily(guest), guest.lastDay + 1, null);
  expect(
    next.people.every((p) =>
      ownsOnMap(
        next,
        next.dwellings.find((d) => d.id === p.dwellingId)!,
      ),
    ),
  ).toBe(true);
});
it('ves bez dvorce bere za sídlo jen vlastní obydlí', () => {
  const { guest } = pairOf();
  const { manorId: _m, ...noManor } = guest;
  expect(
    ownsOnMap(
      guest,
      guest.dwellings.find((d) => d.id === villageManorId(noManor as VillageState))!,
    ),
  ).toBe(true);
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/map-owner.test.ts src/domain/village/people/__tests__/co-village.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Typy, `map-owner.ts`, `co-village.ts` a fixtura podle Interfaces. Do `advanceVillageSteps` přidat `const before = mapIdsOf(next)` na začátku dne a `stampNewOnMap(next, before)` po `yield* simulateDaySteps(…)`. Bez `mapShare` nic nedělá.
- [ ] **Step 4:** `ownsOnMap` do výběrů bydlení ze seznamu Files. Pravidlo: obydlí se filtruje tam, kde se ptá „kdo tu bydlí / kam se nastěhovat / kolik míst má ves“. Geometrie, překážky, pěšiny a požár mezi budovami se nefiltrují – obydlí druhé vsi tam stojí jako každé jiné.
- [ ] **Step 5:** Testy ze Step 2 → PASS. `npx vitest run src/domain/village/core/__tests__/village-golden.test.ts --testTimeout=30000` → PASS. `npm run test:slow` → PASS.
- [ ] **Step 6:** Docs, kontroly z Global Constraints, commit `feat(game): vlastník obydlí na sdílené mapě a vývojová druhá ves`.

---

### Task 9b: Vlastník věcí – staveniště, chátrání, přestavby, správce, ohrady, hromady a jámy

**Files:**

- Modify:
  - staveniště: `core/simulate-work.ts`, `core/simulate-work-apply.ts`, `core/simulate-work-people.ts` (práce na staveništi jen vlastní), `core/simulate-build.ts` (`decayEmptyDwellings:102`, `finishConstructions` – obydlí převezme `villageId` stavby, `decideRebuilds:823`);
  - `fortification/…` (`decideFortRebuilds` – jen opevnění, není vlastněné: beze změny, ověřit);
  - správce: `steward/*.ts` (výběr obydlí, staveb a míst k bydlení – `steward-log-house.ts`, `steward-manor.ts` a plán);
  - ohrady a hromady: `livestock/pens.ts:180-193` (zvířata na noc jen do vlastních ohrad), `livestock/oxen.ts`, `forest/*` a `core/*` (klády a kámen z vlastních `logStacks` / `stoneStacks`);
  - jámy: `fields/grain-pit-site.ts:324` (`moveGrainFromCoveredPits` – zrno přesune vlastníkovi jámy i pod stavbou druhé vsi).
- Test: `packages/game/src/domain/village/core/__tests__/map-owner-work.test.ts`
- Docs: `docs/code/village-buildings.md` (chátrání a přestavby ve dvojici), `docs/code/village-steward.md`, `docs/code/village-livestock.md`

**Interfaces:**

- Consumes: `ownsOnMap`, `pairOf`, `MapShare` (Task 9a).
- Produces: žádné nové jméno. Výběry staveb, obydlí k chátrání, přestaveb, ohrad a hromad jsou filtrované `ownsOnMap`.

Postup hledání míst: `grep -rln "\.constructions\b\|\.pens\b\|\.logStacks\b\|\.stoneStacks\b" packages/game/src/domain/village --include="*.ts" | grep -v __tests__` (dnes 89 / 40 / 5 / 2 souborů). Filtruje se jen tam, kde ves věc **používá** (práce, krmení, zásoba dřeva a kamene, chátrání prázdného, rozhodnutí o přestavbě, plán správce). Geometrie a kolize se nefiltrují.

- [ ] **Step 1: Napsat padající testy**

```ts
it('druhá ves nepracuje na staveništi hostu', () => {
  const { guest } = pairOf(withHostConstruction());
  const site = guest.constructions.find((c) => c.villageId === undefined)!;
  const next = advanceVillage(guest, guest.lastDay + 1, null);
  expect(next.constructions.find((c) => c.id === site.id)!.done).toBe(site.done);
});
it('prázdné obydlí hostu ve druhé vsi nechátrá', () => {
  const { guest } = pairOf(withEmptyHostDwelling());
  const empty = guest.dwellings.find(
    (d) => d.villageId === undefined && !guest.people.some((p) => p.dwellingId === d.id),
  )!;
  const next = advanceVillage(guest, guest.lastDay + 30, null);
  expect(next.dwellings.find((d) => d.id === empty.id)!.condition).toBe(empty.condition);
});
it('o přestavbě obydlí rozhoduje jen jeho ves', () => {
  const { guest } = pairOf(withWornHostDwelling());
  const next = advanceVillage(guest, guest.lastDay + 1, null);
  expect(
    next.constructions.filter(
      (c) =>
        c.id >= guest.nextId &&
        c.dwellingId !== null &&
        !ownsOnMap(guest, guest.dwellings.find((d) => d.id === c.dwellingId) ?? {}),
    ).length,
  ).toBe(0);
});
it('dokončená stavba druhé vsi předá značku obydlí', () => {
  const { guest } = pairOf();
  const next = advanceVillage(withFinishingGuestDwelling(guest), guest.lastDay + 1, null);
  expect(next.dwellings.filter((d) => d.id >= guest.nextId).every((d) => d.villageId === 'g')).toBe(
    true,
  );
});
it('stáda druhé vsi nespí v ohradě hostu', () => {
  const { guest } = pairOf(withHostPen());
  expect(
    [...penNightLoad(guest, guest.lastDay).keys()].every((id) =>
      ownsOnMap(
        guest,
        guest.pens!.find((p) => p.id === id)!,
      ),
    ),
  ).toBe(true);
});
it('stavba druhé vsi na jámě hostu: zrno dostane host', () => {
  // pár, host má jámu se zrnem; druhá ves postaví obydlí přes ni; po přenosu mapy hostu jeho den přesune zrno
});
```

`penNightLoad` je dnešní funkce u `livestock/pens.ts:180`. Implementer ověří její jméno a test podle něj upraví.

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/map-owner-work.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** `ownsOnMap` do výběrů ze seznamu Files. `finishConstructions`: `...(c.villageId === undefined ? {} : { villageId: c.villageId })` u nového obydlí (bez klíče u jediné vsi).
- [ ] **Step 4:** Test → PASS. Zlatý otisk (`village-golden.test.ts`) → PASS. `npm run test:slow` → PASS.
- [ ] **Step 5:** Docs, kontroly, commit `feat(game): staveniště, chátrání, správce a ohrady podle vlastníka na mapě`.

---

### Task 10: Kroky mapy jen u hosta – `advanceVillage(…, { mapRole })`

**Files:**

- Modify: `packages/game/src/domain/village/core/simulate.ts` (`advanceVillage:136`, `advanceVillageSteps:157`, `simulateDaySteps:266`, `morningDay:311`, `routesDaySteps:337`, `storesAndHerdsDay:360`, `seasonPlanDay:412`, `workDayStep:438`, `afterWorkDay:481`, `remnantsDay:544`, `harvestAndUpkeepDay:684`)
- Test: `packages/game/src/domain/village/core/__tests__/map-role.test.ts`
- Docs: `docs/code/village-core.md` (pořadí práce dne – kroky mapy)

**Interfaces:**

- Consumes: `pairOf`, `MapShare` (Task 9a).
- Produces:

```ts
export interface AdvanceOptions {
  /** 'host' (výchozí, i jediná ves) pouští kroky mapy; 'guest' je přeskočí. */
  mapRole?: 'host' | 'guest';
}
export function advanceVillage(state, toDay, obstacles, landscape = null, inbox = [], options: AdvanceOptions = {}): VillageState;
export function* advanceVillageSteps(state, toDay, obstacles, landscape = null, inbox = [], options: AdvanceOptions = {}): Generator<number | void, VillageState, void>;
// RangeError: mapRole 'guest' u vsi bez mapShare nebo s mapShare.host === true
```

**Kroky mapy** (jen `mapRole !== 'guest'`, pořadí dne se nemění):

- `morningDay`: `wildlifeYearDay`, `weatherDay`, `locustsDay`, `partProtectionDay`.
- `routesDaySteps`: `roadsMonthSteps`, `roadFieldsDay`, `gateRoadCrossings`.
- `storesAndHerdsDay`: `rotLogs`, `overgrowthDay`, `cattlePlagueDay`.
- `seasonPlanDay` a práce dne: `sacredOakEvents`, `damageWindowStart`, `localDisastersDay`, `wildlifeDamageDay`.
- `afterWorkDay`: `placesDay`.
- `remnantsDay` celý: `updateRuins`, `updateOrePits`, `updateKilnRemnants`, `updateCampRemnants`. Výjimka je `moveGrainFromCoveredPits` – jámy jsou vlastní, běží v obou.
- `harvestAndUpkeepDay`: `roadsDay`, `abandonmentCheck`, `abandonmentDay`.
- `refreshWalkDistancesSteps` a `wagonRoadsDay` / `roadSwathDay` / `siteRoadsDay` / `fieldRoadsDay` píšou mapu. Implementer u každého ověří, zda je výsledek jen funkcí mapy (pak běží jen u hosta) nebo práce lidí vsi (pak běží v obou). Volbu zapíše do `docs/code/village-core.md`.

- [ ] **Step 1: Napsat padající test**

```ts
it('druhá ves kroky mapy přeskočí – zvěř 1. 5. se nezmění', () => {
  const { guest } = pairOf();
  const may = dayIndexOf({ year: dateOfDayIndex(guest.lastDay).year + 1, month: 5, day: 2 });
  const next = advanceVillage(guest, may, null, null, [], { mapRole: 'guest' });
  expect(next.wildlife?.deer).toEqual(guest.wildlife?.deer);
  expect(next.ruins).toEqual(guest.ruins);
});
it('host s mapRole host je táž ves jako bez volby', () => {
  const { host } = pairOf();
  const a = advanceVillage(host, host.lastDay + 40, null);
  const b = advanceVillage(host, host.lastDay + 40, null, null, [], { mapRole: 'host' });
  expect(JSON.stringify(b)).toBe(JSON.stringify(a));
});
it('mapRole guest u vsi bez druhé vsi vyhodí', () => {
  const s = pairSource();
  expect(() => advanceVillage(s, s.lastDay + 1, null, null, [], { mapRole: 'guest' })).toThrow(
    RangeError,
  );
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/map-role.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** `options` provléct do funkcí dne jako `mapSteps: boolean` (jediný parametr navíc). Kroky ze seznamu obalit `if (mapSteps)`.
- [ ] **Step 4:** Test → PASS. Zlatý otisk → PASS. `npm run test:slow` → PASS.
- [ ] **Step 5:** Docs, kontroly, commit `feat(game): kroky mapy jen u hosta (mapRole)`.

---

### Task 11: Dopočet ve dvojici – `advanceMap`

**Files:**

- Create: `packages/game/src/domain/village/core/advance-map.ts`
- Modify: `packages/game/src/domain/village/index.ts`
- Test: `packages/game/src/domain/village/core/__tests__/advance-map.test.ts`
- Docs: `docs/code/village-core.md` (Dopočet ve dvojici)

**Interfaces:**

- Consumes: `mapPart`, `withMapPart` (Task 8); `AdvanceOptions` (Task 10); `pairOf` (Task 9a).
- Produces:

```ts
export interface MapPair { host: VillageState; guest: VillageState }
export interface MapInboxes { host: readonly VillageEvent[]; guest: readonly VillageEvent[] }
/** Po dnech: host (mapRole host), přenos mapy, druhá ves (mapRole guest), přenos mapy. Vstup nemění. */
export function* advanceMapSteps(
  pair: MapPair, toDay: number, obstacles: ObstacleLayer | null, landscape: Landscape | null, inboxes: MapInboxes,
): Generator<number | void, MapPair, void>;
export function advanceMap(
  pair: MapPair, toDay: number, obstacles: ObstacleLayer | null, landscape: Landscape | null, inboxes: MapInboxes,
): MapPair;
// RangeError: host.lastDay !== guest.lastDay, mapShare chybí nebo role nesedí
```

- Každý den volá `advanceVillageSteps` pro jeden den (`toDay = d`), mezikroky (`void`) propouští dál a po dni dvojice vrací `d`.
- Vymřelá, opuštěná nebo cestující ves se posune jen o den, jako dnes.

- [ ] **Step 1: Napsat padající test**

```ts
describe('dopočet dvou vsí na jedné mapě', () => {
  const pair = pairOf();
  const none = { host: [], guest: [] };
  const whole = advanceMap(pair, pair.host.lastDay + 60, null, null, none);

  it('po 1, 7 a 40 dnech přes JSON dá totéž co vcelku', () => {
    for (const step of [1, 7, 40]) {
      const parts = chunked(pair, 60, step); // lokální: advanceMap po kouscích s JSON.parse(JSON.stringify(…))
      expect(stateFingerprint(parts.host)).toBe(stateFingerprint(whole.host));
      expect(stateFingerprint(parts.guest)).toBe(stateFingerprint(whole.guest));
    }
  });
  it('mapa obou vsí je po každém dni stejná a lastDay obou je týž', () => {
    let p = pair;
    for (let d = pair.host.lastDay + 1; d <= pair.host.lastDay + 20; d++) {
      p = advanceMap(p, d, null, null, none);
      expect(JSON.stringify(mapPart(p.guest))).toBe(JSON.stringify(mapPart(p.host)));
      expect(p.guest.lastDay).toBe(p.host.lastDay);
    }
  });
  it('sdílené dozrálé pole sklidí host napřed', () => {
    const p = pairBeforeHarvest(); // lokální: pairOf ze stavu den před HARVEST_DAY se zralým polem
    const day = p.host.lastDay + 1;
    const out = advanceMap(p, day, null, null, none);
    expect(out.host.chronicle.some((e) => e.day === day && e.kind === 'harvest')).toBe(true);
    expect(out.guest.chronicle.some((e) => e.day === day && e.kind === 'harvest')).toBe(false);
  });
});
```

`stateFingerprint` je z `core/__tests__/village-golden-fixture.ts`.

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/advance-map.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Implementovat `advance-map.ts`.
- [ ] **Step 4:** Test → PASS. Zlatý otisk → PASS. `npm run test:slow` → PASS.
- [ ] **Step 5:** Docs, kontroly, commit `feat(game): dopočet dvou vsí na jedné mapě po dnech`.

---

### Task 12: DB – druhé sídlo, porty a adaptéry

**Files:**

- Modify:
  - `packages/db/src/schema/settlement.ts` (`mapSettlementId` a indexy);
  - `packages/game/src/application/settlements.ts` (`Settlement.mapSettlementId`, `NewCoSettlement`, `coSettlementsOf`, `createCoSettlement`);
  - `packages/game/src/application/villages.ts` (`VillageMapRecords`, `findMap`, `saveMap`, `ownerTodayOf?`);
  - adaptéry `packages/db/src/adapters/settlement-repository.ts` (`holderAt:239` jen sídla mapy, mapování řádku s typem mapy) a `village-repository.ts` (`findMap`, `saveMap` v jedné transakci, pojistka `save`, metody per sídlo přes sídlo mapy);
  - `packages/server/src/village-cache.ts` (`cachedVillages` – `findMap` / `saveMap` přes paměť, zápis zneplatní obě);
  - in-memory porty `packages/game/src/application/__tests__/in-memory-villages.ts` a `in-memory-settlements.ts`.
- Create: migrace `packages/db/drizzle/00xx_*.sql` (`npm run db:generate`)
- Test: `packages/db/src/adapters/__tests__/settlement-repository.db.test.ts`, `village-repository.db.test.ts` (nové `describe('druhá ves na mapě')`)
- Docs: `docs/code/world.md` (Druhé sídlo na mapě)

**Interfaces:**

- Consumes: `MapShare` (Task 9a); `carveCoVillage` (Task 9a) pro data testů.
- Produces:

```ts
// settlements.ts
// Settlement: mapSettlementId?: string | null;  – null/chybí = sídlo mapy
export interface NewCoSettlement { ownerId: string; mapSettlementId: string }
// SettlementRepository:
/** Druhé sídlo: kopie landscape_seed, layer_versions, skeleton, weather_seed, grid_*, local_*; premium_type null. */
createCoSettlement(input: NewCoSettlement): Promise<Settlement | null>; // null = mapa už druhou ves má / sídlo mapy není aktivní
coSettlementsOf(mapSettlementId: string): Promise<Settlement[]>;        // aktivní, v pořadí založení
// holderAt(cell) – beze změny jména, jen sídla s map_settlement_id IS NULL

// villages.ts
export interface VillageMapRecords { host: VillageRecord; guest: VillageRecord }
export interface MapWrite { state: VillageState; expectedVersion: number; yearRows?: readonly VillageYearRow[] }
// VillageRepository:
findMap(villageId: string): Promise<VillageMapRecords | null>;  // null = ves nemá druhou ves na mapě
saveMap(host: MapWrite & { id: string }, guest: MapWrite & { id: string }): Promise<VillageMapRecords | null>; // null = verze jedné nesedí, nic se nezapíše
readonly ownerTodayOf?: (settlementId: string) => Promise<number>;
// save(villageId, state, …) se state.mapShare → throw Error('Ves se sdílenou mapou se ukládá jen přes saveMap.')
```

**Schéma:**

- `mapSettlementId: uuid('map_settlement_id').references(() => settlement.id, { onDelete: 'cascade' })`.
- `settlement_grid_idx` a `settlement_local_idx` dostanou `AND map_settlement_id IS NULL`.
- Nový unikátní index `settlement_map_uq` na `mapSettlementId` s podmínkou `archived_at IS NULL AND map_settlement_id IS NOT NULL` (vzor `settlement_grid_idx`).
- Komentář tabulky doplnit (druhé sídlo na téže mapě – village-conquest.md).

- [ ] **Step 1: Napsat padající testy `test:db`**

```ts
describe('druhá ves na mapě', () => {
  it('druhé sídlo kopíruje krajinu a mřížku, ne prémiový typ – typ dostane ze sídla mapy', async () => {
    const co = await settlements.createCoSettlement({ ownerId: b, mapSettlementId: host.id });
    expect(co).toMatchObject({
      landscapeSeed: host.landscapeSeed,
      worldCell: host.worldCell,
      mapSettlementId: host.id,
      premiumType: host.premiumType,
    });
    expect(await rawPremiumType(co!.id)).toBeNull();
    expect(await settlements.holderAt(host.worldCell!)).toBe(host.ownerId);
  });
  it('druhou druhou ves mapa nedostane', async () => {
    expect(
      await settlements.createCoSettlement({ ownerId: c, mapSettlementId: host.id }),
    ).toBeNull();
  });
  it('findMap vrátí hosta i druhou ves z kterékoli z nich', async () => {
    expect((await villages.findMap(guestId))?.host.id).toBe(hostId);
    expect((await villages.findMap(hostId))?.guest.id).toBe(guestId);
  });
  it('save vsi se sdílenou mapou vyhodí', async () => {
    await expect(villages.save(guestId, guestState, 1)).rejects.toThrow(/saveMap/);
  });
  it('saveMap zapíše obě vsi s novou verzí', async () => {
    /* obě verze +1, stav obou přečtený zpět */
  });
  it('saveMap s cizí verzí jedné vsi nic nezapíše', async () => {
    expect(
      await villages.saveMap(
        { id: hostId, state: h2, expectedVersion: 1 },
        { id: guestId, state: g2, expectedVersion: 99 },
      ),
    ).toBeNull();
    expect((await villages.find(hostId))!.version).toBe(1);
  });
  it('seed počasí druhého sídla je seed sídla mapy', async () => {
    expect(await villages.weatherSeedOf(co.id)).toBe(await villages.weatherSeedOf(host.id));
  });
});
```

- [ ] **Step 2:** `TEST_DATABASE=bohemia_test_map npm run test:db -w @bohemia/db` → FAIL.
- [ ] **Step 3:** Schéma, `npm run db:generate` (zkontrolovat SQL – jen nový sloupec, tři indexy, žádné jiné změny). Porty, adaptéry, in-memory porty a cache. `saveMap` jde v jedné transakci, verze obou se kontrolují jako v `save` (`updateVillageState` – `village-state-row.ts:148`) a souhrn (`digest`) se zapíše oběma. Metody per sídlo (`weatherSeedOf`, `merchantStopsOf`, `discoveriesOf`, `contagionOf`) čtou `coalesce(map_settlement_id, id)`.
- [ ] **Step 4:** `TEST_DATABASE=bohemia_test_map npm run test:db` → PASS (db i server).
- [ ] **Step 5:** Docs `world.md`, kontroly, commit `feat(db): druhé sídlo na mapě, findMap a saveMap`. **Migraci do `bohemia` a `bohemia_play` pouští Claude (hlavní relace).**

---

### Task 13a: Aplikace – dopočet a zápis dvojice (`updateVillage`, `saveVillage`)

**Files:**

- Create: `packages/game/src/application/save-village.ts`
- Modify:
  - `packages/game/src/application/update-village.ts:153` (větev dvojice);
  - 16 přímých `villages.save(` v `application/`: `escheat.ts:346`, `village-mail.ts:655`, `break-away.ts:111`, `appoint-lord.ts:132/154/183`, `cede-village.ts:181/210`, `player-lord.ts:85`, `shipments.ts:431/824/968`, `player-villages.ts:74`, `settle-steward-departures.ts:219`, `ennoble.ts:136/172` → `saveVillage`.
- Test: `packages/game/src/application/__tests__/update-village-map.test.ts`
- Docs: `docs/code/village-core.md` (Dopočet ve dvojici – aplikace), `docs/code/world.md`

**Interfaces:**

- Consumes: `findMap`, `saveMap`, `ownerTodayOf?`, `VillageMapRecords` (Task 12); `advanceMapSteps` (Task 11); `mapPart`, `withMapPart` (Task 8); `stampNewOnMap`, `mapIdsOf` (Task 9a).
- Produces:

```ts
// save-village.ts
/** Zápis jedné vsi: bez mapShare `villages.save`; se sdílenou mapou přenese mapu do druhé vsi
 *  (withMapPart) a uloží obě přes saveMap. null = konflikt verze (volající opakuje). */
export async function saveVillage(
  villages: VillageRepository,
  record: VillageRecord,
  next: VillageState,
  yearRows?: readonly VillageYearRow[],
): Promise<VillageRecord | null>;
// updateVillage – podpis beze změny; pro ves s mapShare jde přes findMap a advanceMapSteps
```

**Větev dvojice v `updateVillage`:**

1. `findMap(villageId)`. Den = `min(den volajícího, ownerTodayOf?(sídlo druhé vsi) ?? den volajícího)` a mez bariéry `holds` pro obě vsi (`heldDay`).
2. Převody načtení (`migrateVillage` s `load`) se dělají pro každou ves zvlášť, jako dnes. Schránky obou se čtou přes `villages.inbox.pending`.
3. `advanceMapSteps` s přestávkami `pause` a řádky deníku obou vsí. `advancedWithYearLog` se zobecní na generátor: rok po roku jako dnes, řádek za každou ves.
4. `change` dostane cílovou ves. Po změně `stampNewOnMap(changed, mapIdsOf(current))`, mapa do druhé vsi, `withoutBuiltOverRuins` / `withoutBuiltOverGrainPits` obou.
5. `saveMap`. Konflikt (null) znamená nový pokus, jako dnes. `nearby.post` a `raidNotices` se volají pro každou ves zvlášť.

- [ ] **Step 1: Napsat padající testy** (in-memory porty, `pairOf` / `carveCoVillage`)

```ts
it('dopočet jedné vsi dvojice dopočte a uloží obě', async () => {
  await updateVillage(villages, guestId, today, landscape, (s) => ({ ok: true, state: s }));
  const map = (await villages.findMap(guestId))!;
  expect(map.host.state.lastDay).toBe(today);
  expect(map.guest.state.lastDay).toBe(today);
  expect(JSON.stringify(mapPart(map.host.state))).toBe(JSON.stringify(mapPart(map.guest.state)));
});
it('akce hráče ve druhé vsi se zapíše do obou', async () => {
  await updateVillage(villages, guestId, today, landscape, startConstruction); // lokální změna – nové staveniště
  const map = (await villages.findMap(guestId))!;
  const site = map.host.state.constructions.at(-1)!;
  expect(site.villageId).toBe(guestId);
  expect(map.guest.state.constructions.at(-1)).toEqual(site);
});
it('den dvojice je dřívější z dnů obou pánů', async () => {
  villages.ownerTodayOf = async () => today - 5;
  await updateVillage(villages, hostId, today, landscape, keep);
  expect((await villages.findMap(hostId))!.host.state.lastDay).toBe(today - 5);
});
it('saveVillage ves bez druhé vsi uloží přes save, ves dvojice přes saveMap', async () => {
  /* spy na obě metody InMemoryVillages */
});
it('konflikt verze druhé vsi vede k novému pokusu', async () => {
  /* InMemoryVillages zvýší verzi druhé vsi před prvním saveMap */
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/application/__tests__/update-village-map.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Implementovat `save-village.ts` a větev dvojice. Nahradit 16 přímých `save` voláním `saveVillage` (chování jediné vsi beze změny).
- [ ] **Step 4:** Test → PASS. `npx vitest run src/application --testTimeout=30000` → PASS (žádný dnešní test se nezmění).
- [ ] **Step 5:** Docs, kontroly, commit `feat(game): dopočet a zápis dvou vsí na mapě spolu`.

---

### Task 13b: Worker – dvojice pod zámky obou pánů

**Files:**

- Modify: `packages/game/src/application/locks.ts` (`tryRunUnderLocks`), `packages/game/src/application/advance-world.ts:90` (`advancePlayer`), `packages/db/src/adapters/village-repository.ts` a `in-memory-villages.ts` (`stampsOf` – `mapPartnerOwnerId`), `packages/server/src/deps.ts` (`ownerTodayOf` – den světa + posun držitele, `playerDay` z `player-time.ts:29`)
- Test: `packages/game/src/application/__tests__/advance-world-map.test.ts`, `packages/game/src/application/__tests__/in-memory-locks.test.ts` (`tryRunUnderLocks`), `packages/server/src/__tests__/web-worker-race.db.test.ts` (nový případ)
- Docs: `docs/code/worker.md` (Dvě vsi na mapě)

**Interfaces:**

- Consumes: `updateVillage` / `loadVillage` s větví dvojice (Task 13a); `findMap` (Task 12).
- Produces:

```ts
/** Jako runUnderLocks, ale nikdy nečeká: zámky po id přes tryRun; obsazený → { ran: false } (vrácené zámky uvolní). */
export function tryRunUnderLocks<T>(
  locks: Pick<PlayerLock, 'tryRun'>,
  playerIds: readonly string[],
  run: () => Promise<T>,
): Promise<{ ran: true; value: T } | { ran: false }>;
// VillageStamp: mapPartnerOwnerId?: string – vlastník druhé vsi na mapě (stampsOf ho doplní); chybí = sama
```

**`advancePlayer`:**

- Ves s `mapPartnerOwnerId` se dopočte pod `tryRunUnderLocks(deps.locks, [input.playerId, partner], …)` místo `deps.locks.tryRun(input.playerId, …)`. Obsazeno = `outcome: 'busy'`, jako dnes.
- Druhý pán pak ves najde s `lastDay ≥ cíl` a jen doručí poštu (dnešní větev). `world-queue` se nemění: vrací hráče, dvojici dopočte ten, kdo přijde první.
- `closeDynastyDay` beze změny (každý hráč své vsi).

- [ ] **Step 1: Napsat padající testy**

```ts
it('tryRunUnderLocks: obsazený druhý zámek nic nespustí a první uvolní', async () => {
  /* InMemoryLocks: drží 'b' → ran false; 'a' je zase volný */
});
it('worker dopočte dvojici jednou – druhý pán ji najde hotovou', async () => {
  const a = await advancePlayer(deps, { playerId: hostOwner, today, stepDays: 30 });
  const b = await advancePlayer(deps, { playerId: guestOwner, today, stepDays: 30 });
  expect(a.villages).toBe(1);
  expect(b.villages).toBe(0);
});
it('zámek druhého pána obsazený → busy a nic se neuloží', async () => {
  /* locks drží guestOwner */
});
```

`test:db` (`web-worker-race.db.test.ts`): `souběh dvou pánů nad dvojicí` – web uloží akci druhé vsi a worker dopočítá hosta. Výsledek má obě změny a mapa obou je stejná.

- [ ] **Step 2:** `cd packages/game && npx vitest run src/application/__tests__/advance-world-map.test.ts src/application/__tests__/in-memory-locks.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Implementovat podle Interfaces (`stampsOf` v adaptéru a in-memory doplní `mapPartnerOwnerId` z `map_settlement_id`).
- [ ] **Step 4:** Testy → PASS. `TEST_DATABASE=bohemia_test_map npm run test:db` → PASS.
- [ ] **Step 5:** Docs, kontroly, commit `feat(worker): dvě vsi na mapě pod zámky obou pánů`.

**Hotovo – odchylky:** pole `mapPartnerOwnerId` ve `stampsOf` se nepoužilo – dvojici hlídá samostatný volitelný port `mapPartnerOwnersOf(settlementIds)` (jeden dotaz po indexech sídel; `stampsOf` zůstal levný). Webové akce nad vsí dostaly `ownerTodayOf` až v závěrečné opravě (`createOwnerAwareVillages` v `packages/server/src/deps.ts`).

---

### Task 14: Svět výprav – obě vsi v `CampaignMap.villageIds`

**Files:**

- Modify:
  - `packages/server/src/campaign-cells.ts:101-175` (`settlementMap`, `landOf`, `villageMapOf` – sídlo s odkazem vezme mapu sídla mapy);
  - `packages/game/src/domain/war/war-types.ts:473` (komentář `villageIds` – host první) a nový `mapHostId`;
  - místa s `villageIds[0]` (seznam níž).
- Test: `packages/server/src/__tests__/campaign-cells.test.ts`, `packages/game/src/domain/war/__tests__/map-host.test.ts`
- Docs: `docs/code/journey.md` (Lidé z víc vsí – dvě vsi na jedné mapě)

**Interfaces:**

- Consumes: `coSettlementsOf`, `Settlement.mapSettlementId` (Task 12); `houseVillageOn` (`domain/war/journey-settle.ts:30`).
- Produces:

```ts
// domain/war/map-host.ts
/** Ves, která drží mapu (první z villageIds); undefined = mapa bez vsi. */
export function mapHostId(map: Pick<CampaignMap, 'villageIds'>): string | undefined;
/** Ves, které patří budova `dwellingId` na mapě: villageId obydlí, jinak host. */
export function buildingVillageId(
  map: Pick<CampaignMap, 'villageIds'>,
  dwelling: { villageId?: string },
): string | undefined;
```

**Místa `villageIds[0]` (13. 12. jich bylo 10, dnes 17):**

- Mřížka, cesty, terén, zvěř a zprávy mapy → `mapHostId` (mapa je v obou vsích stejná):
  - `tick-context.ts:156/181` (`gridOf`, `mapGrid`), `journey-carts.ts:224` (`cartGridOf`), `map-sight.ts:50` (`mapGrid`);
  - `neighbour-trails.ts:71/143` (`continuationsOnMap`, `foreignMapVillage`), `journey.ts:751` (`predators`), `journey.ts:974` (`discover`), `journey-tidings.ts:33`.
- Budova a její vlastník → `buildingVillageId`: `building-take.ts:62/161` (`takeSpot`, `partyTakeView`), `journey-take.ts:70` (`takeGoodsHere`), `journey-building-food.ts:55` (`eatFromBuildings`), `journey-npc-plunder.ts:171` (`npcPlunderStep`). Obydlí se hledá ve stavu hosta (mapa obsahuje všechna obydlí se značkami).
- Obchod a jídlo na cestě → `mapHostId`, chování jako dnes: `group-trade.ts:76/248`, `journey-trade.ts:86`, `journey-food.ts:154`, `neighbour-trails.ts:116`. Druhou ves jako obchodníka nebo zdroj jídla přinese fáze 3 (Task 19).

- [ ] **Step 1: Napsat padající testy**

```ts
it('mapa s druhou vsí má obě vsi, host první', async () => {
  const map = await cells.mapOf(hostCell);
  expect(map.villageIds).toEqual([hostVillageId, guestVillageId]);
});
it('mapa vsi druhého sídla je mapa sídla mapy', async () => {
  expect((await cells.villageMapOf(guestVillageId)).villageIds).toEqual([
    hostVillageId,
    guestVillageId,
  ]);
});
it('buildingVillageId: obydlí bez značky patří hostu, se značkou své vsi', () => {
  expect(buildingVillageId({ villageIds: ['h', 'g'] }, {})).toBe('h');
  expect(buildingVillageId({ villageIds: ['h', 'g'] }, { villageId: 'g' })).toBe('g');
});
```

- [ ] **Step 2:** `cd packages/server && npx vitest run src/__tests__/campaign-cells.test.ts --testTimeout=30000` a `cd packages/game && npx vitest run src/domain/war/__tests__/map-host.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Implementovat. `grep -rn "villageIds\[0\]" packages apps --include="*.ts" | grep -v __tests__` musí po úloze vrátit jen `map-host.ts`.
- [ ] **Step 4:** Testy → PASS. `cd packages/game && npx vitest run src/domain/war src/application --testTimeout=30000` → PASS.
- [ ] **Step 5:** Docs, kontroly, commit `feat(game): svět výprav zná obě vsi na mapě`.

**Hotovo – odchylky:** staveniště a obydlí na mapě patří vsi podle `villageId` značky, bez ní hostu (`buildingVillageId`, `mapHostId`); `buildingVillageId` zatím nemá volajícího mimo testy (použije ji fáze 3).

---

### Task 15a: Web – načtení vsi na sdílené mapě, zámky a cizí obydlí

**Files:**

- Modify:
  - `apps/web/lib/game.ts` (`lockOwnerOf:242` → `lockOwnersOf`, `landscapeOfSettlement:127` beze změny – typ mapy dodá adaptér);
  - `apps/web/lib/exclusive.ts` (`exclusivePlayers`), `apps/web/lib/village.ts` (`guardedAction` a dotaz na ves pod zámky všech držitelů mapy, `context:194` beze změny kontroly `settlement.ownerId`);
  - `apps/web/lib/village-view.ts` a `village-view-types.ts:495` (`VillageView.mapShare`);
  - výběr obydlí ve scéně (`components/game/hud/selection/…` – obydlí druhé vsi otevře panel cizí budovy bez akcí, jako `ForeignBuildingPanel`).
- Test: `apps/web/lib/__tests__/exclusive.test.ts` (`exclusivePlayers`), `apps/web/lib/__tests__/village-view-map.test.ts`
- Docs: `docs/code/web-ui.md` (Ves na sdílené mapě)

**Interfaces:**

- Consumes: `findMap`, `Settlement.mapSettlementId` (Task 12); `saveVillage` a větev dvojice (Task 13a); `ownsOnMap` (Task 9a).
- Produces:

```ts
// exclusive.ts
/** Fronty v procesu pro všechny hráče po id, uvnitř runUnderLocks (zámky v DB po id). */
export function exclusivePlayers<T>(locks: PlayerLock, playerIds: readonly string[], run: () => Promise<T>): Promise<T>;
// game.ts
/** [držitel vsi (lockOwnerOf), vlastník druhé vsi na mapě, je-li] */
export function lockOwnersOf(actorId: string, villageId: string): Promise<string[]>;
// village-view-types.ts – VillageView:
mapShare?: { host: boolean; otherVillageId: string; otherDwellingIds: readonly number[] };
```

- [ ] **Step 1: Napsat padající testy**

```ts
it('exclusivePlayers bere fronty a zámky všech hráčů v pořadí id', async () => { /* fake PlayerLock zapisuje pořadí → ['a', 'b'] i pro vstup ['b', 'a'] */ });
it('pohled vsi dvojice zná obydlí druhé vsi', () => {
  const view = villageViewOf(pair.guest, …); // dnešní stavitel pohledu
  expect(view.mapShare).toEqual({ host: false, otherVillageId: hostId, otherDwellingIds: hostDwellingIds });
});
it('pohled jediné vsi mapShare nemá', () => { expect(villageViewOf(single, …).mapShare).toBeUndefined(); });
```

- [ ] **Step 2:** `cd apps/web && npx vitest run lib/__tests__/exclusive.test.ts lib/__tests__/village-view-map.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Implementovat. `guardedAction` i `exclusivePlayer` dotazu na ves berou `lockOwnersOf`. Jediný držitel znamená totéž co dnes (`exclusivePlayer`).
- [ ] **Step 4:** Testy → PASS. `E2E_PORT=3019 TEST_DATABASE=bohemia_test_map npm run test:e2e -- village` → PASS (jediná ves beze změny).
- [ ] **Step 5:** Docs, kontroly, commit `feat(web): ves na sdílené mapě – načtení, zámky obou pánů a cizí obydlí`.

---

### Task 15b: Vývojový seed a e2e – dvě vsi se dopočítávají a zobrazí

**Files:**

- Create: `packages/game/src/application/co-village.ts` (`addCoVillage`), `apps/web/e2e/co-village.spec.ts`
- Modify: `apps/web/scripts/seed-test-world.ts` (přepínač `--co-village`), `apps/web/playwright.config.ts` (`co-village` do `testIgnore` projektu `chromium` i `testMatch` projektu `worker`)
- Test: `packages/game/src/application/__tests__/co-village.test.ts`
- Docs: `docs/code/accounts.md` (Testovací svět – druhá ves), `docs/code/world.md`

**Interfaces:**

- Consumes: `carveCoVillage` (Task 9a); `createCoSettlement` (Task 12); `loadVillage` (`application/load-village.ts:21`); `VillageRepository.create`, `saveVillage` (Task 13a).
- Produces:

```ts
/** Jen vývoj: druhá ves hráče `ownerId` na mapě vsi `hostVillageId` z domácnosti `personId`. */
export async function addCoVillage(
  deps: { settlements: SettlementRepository; villages: VillageRepository },
  input: {
    hostVillageId: string;
    ownerId: string;
    name: string;
    personId: number;
    seed: number;
    today: number;
    landscape: Landscape;
  },
): Promise<{ ok: true; guestVillageId: string } | { ok: false; reason: string }>;
```

Postup `addCoVillage`:

1. Dopočítat hosta do `today` (`loadVillage`).
2. `createCoSettlement` vrátí druhé sídlo.
3. `villages.create(coSettlement.id, name, placeholder)`, aby vzniklo id vsi.
4. `carveCoVillage` s tímto id.
5. Uložit obě vsi přes `saveMap`.

`seed-test-world --co-village`: druhá ves cizího rodu (první ze tří cizích rodů) na mapě Kroku, domácnost bez muže rodu. Ve výpisu tabulky se objeví řádek „druhá ves“.

- [ ] **Step 1: Napsat padající test**

```ts
it('addCoVillage založí druhé sídlo a ves, mapa obou je stejná', async () => {
  const r = await addCoVillage(deps, input);
  expect(r.ok).toBe(true);
  const map = (await deps.villages.findMap(hostVillageId))!;
  expect(map.guest.state.mapShare).toEqual({
    villageId: r.ok ? r.guestVillageId : '',
    host: false,
  });
  expect(JSON.stringify(mapPart(map.guest.state))).toBe(JSON.stringify(mapPart(map.host.state)));
});
it('druhou druhou ves addCoVillage odmítne', async () => {
  /* druhé volání → ok false */
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/application/__tests__/co-village.test.ts --testTimeout=30000` → FAIL.
- [ ] **Step 3:** Implementovat use-case a přepínač seedu.
- [ ] **Step 4:** e2e `co-village.spec.ts` (projekt `worker`, vzor `settle-in.spec.ts` – worker vedle `next start`):
  - dva hráči se zaregistrují (`registerAndEnterGame`);
  - druhá ves vznikne z domácnosti hosta: `carveCoVillage` z `@bohemia/game`, řádek sídla a vsi přes SQL helpery `village-helpers.ts`;
  - test `obě vsi se dopočítávají a zobrazí`: posun času o 3 dny, worker dopočte, `lastDay` obou vsí je týž a mapa obou stejná (`villageStateById`);
  - druhý hráč vidí svou ves v přepínači a obydlí hosta ve scéně, klik na ně otevře panel cizí budovy;
  - spustit `E2E_PORT=3019 TEST_DATABASE=bohemia_test_map npm run test:e2e:worker -- co-village` → PASS.
- [ ] **Step 5:** `TEST_DATABASE=bohemia_test_map npm run test:db` → PASS. Pak celé `E2E_PORT=3019 TEST_DATABASE=bohemia_test_map npm run test:e2e` sériově → PASS.
- [ ] **Step 6:** Docs, kontroly, commit `feat: vývojová druhá ves na mapě a e2e dvou vsí`.

**Hotovo – odchylky:** seed druhou ves nezakládá z čerstvého hosta – na dobu dopočtu zapne ve vsi Kroka správce (jinak domácnost bez muže rodu nevznikne), dopočítává ji po ročních krocích a oběma hráčům prodlouží posun času (i když se domácnost nenašla).

---

## Pokrytí

| Celkový plán (Fáze 2)            | Úlohy této fáze |
| -------------------------------- | --------------- |
| Task 8 – rozdělení stavu         | 8               |
| Task 9 – vlastník věcí           | 9a, 9b          |
| Task 10 – kroky mapy jen u hosta | 10              |
| Task 11 – dopočet ve dvojici     | 11              |
| Task 12 – DB                     | 12              |
| Task 13 – aplikace a worker      | 13a, 13b        |
| Task 14 – svět výprav            | 14              |
| Task 15 – web a vývojový seed    | 15a, 15b        |

Pořadí provádění: 8 → 9a → 9b → 10 → 11 → 12 → 13a → 13b → 14 → 15a → 15b.
