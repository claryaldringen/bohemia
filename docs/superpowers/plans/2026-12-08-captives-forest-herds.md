# Zajetí, úkryt v hustém lese a dobytek jako jednotky – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Kdo se vzdá, je jednotkou toho, komu se vzdal; hustý les je budova, do které lidé (i s dobytkem) vejdou a zmizí; dobytek mimo ves jsou kusy, které jdou za pasákem.

**Architecture:** Vše žije ve výpravě hráče (`JourneyState`, `domain/war/journey*.ts`) – zajatec je člen výpravy věznitele se značkou `captive`, kusy dobytku jsou nové pole `animals` v hloučcích, dům i les jsou „budova“ (`JourneyGroup.inside`). Jediný nový společný základ je **předání jednotek výpravě jiného hráče** (`UnitAdoption` – výprava se hráči založí, když žádnou nemá), přes které jde uprchlý zajatec domů, zajatec obránce, útěk do lesa při varování i cizí stádo. Ves vidí jen události schránky (zajatec v domě = `Prisoner` s domem a host `captive`, odchod a návrat kusů).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (bez nové migrace DB), Playwright.

**Spec:** `docs/design/groups.md` – Rozhodnutí Martina, body 39–49 (8. 12. 2026); navazuje na `docs/design/war.md` (Vzdaní, zajetí a výkupné; Kořist; Varování), `docs/design/forest.md` (Hustý les), `docs/design/markets.md` (otroci). Mapa kódu: `docs/code/journey.md` (Stav a krok, Lidé z víc vsí, Útok a boj skupin, Útok skupiny na ves, Varování vsí, Přepadení karavany, Ovládání), `docs/code/war.md` (Postoje vsi a včasný útěk, Varování – Les, Výsledky nájezdu, Zajetí a výkupné), `docs/code/village-people.md` (Otroci), `docs/code/scene-village.md` (Domácí zvířata), `docs/code/web-ui.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()` (hlídá ESLint); herní logika jen v `packages/game`, web a worker volají use-casy.
- **Determinismus:** krok výpravy po 1 / 7 / 40 taktech přes JSON = vcelku; útěk, smíření a předání stáda nezávisí na tom, po jakých kouscích worker počítá.
- **Nové části stavu jsou volitelné.** Starší body výprav počítá `upgradeJourney` beze změny chování (stará `herd.livestock`, `herd.people`, `herd.prisoners` a volba `surrendered` doběhnou po staru); nové části stavu vsi volitelné s převodem na konci `VILLAGE_MIGRATIONS` (`domain/village/core/migrations.ts`), idempotentně.
- Čísla jen v `domain/war/rules-war.ts` (`CAPTIVES`, `HERDS`) s odkazem na sekci návrhu; změna čísla = i text v návrhu.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“): žádná mez lesa, žádný počet zajatců na strážného, žádné nové pohodlné rozkazy.
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`, důvod u kurzoru; Babylon jen z konkrétních modulů, kreslit jen při změně (`needsRender`).
- Server je jediná autorita – každý příkaz nese `villageId`, web jen posílá záměr.
- Migrace DB: žádná (`prisoner.decision` je `text`, stav výprav je JSON). Kdyby úloha zjistila opak, jen nutná.
- Souběžně běží úlohy **zapálení dřevěných staveb**, **zprávy – přepadení (uprchlý kupec)** a **zprávy – novinky** (`2026-12-08-news.md`): stavět na nich, nepřepisovat je; při konfliktu v `journey-caravan.ts`, `journey-parties.ts` či `expedition.ts` napřed rebase.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; úlohy se změnou simulace vsi i `npm run test:slow`; úlohy webu a scény i `npm run test:e2e` (sériově – paměť „Čekání na e2e port“). Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md` (sekce v `journey.md`, `war.md`, `village-people.md`, `web-ui.md`, `scene-village.md`).
- Šetrně s tokeny: `grep -n`, `sed -n 'a,bp'`, ořezané výstupy; úloha ≈ 150 kroků agenta.

## Review Focus

1. **Dům se zajatcem zanikne** (shoří – souběžná úloha zapálení, zbourání, rozpad): zajatci vyjdou na místo domu jako stojící jednotky věznitele, nikdo nezmizí ani nezůstane „v ničem“ – test v Úloze 7.
2. **Les se změní pod ukrytými** (klučení, paseka – hustý les v místě dveří zmizí): hlouček vyjde na svých dveřích (nebo na nejbližší průchodné buňce), nic se neztratí – test v Úloze 10.
3. **Ukrytí prosáknou jiným kanálem** – `partiesOn`, objevování (`seen.ts`, znalost rodu), varování (`sightAlarms`), `GET /api/travellers`, `ExpeditionVisitor` cizí mapy: hlouček `inside` nevidí nikdo kromě majitele – testy v Úlohách 10 a 11.
4. **Předání doručené dvakrát** (pád workeru mezi zápisem záměru a smazáním schránky): stejné `adoptId` podruhé nic – zajatec ani stádo se nezdvojí – test v Úloze 2 (aplikace) a 14 (stádo).
5. **Starý bod výpravy** se stádem počtů, odvedenými a volbou Pobít / Odvést / Nechat doběhne a doručí kořist jako dřív – test v Úlohách 5 a 13 (`journey-upgrade.test.ts`).

---

## Rozhodnutí plánu (návrh Clauda)

Volby, které Martin nerozhodl a které jsou spíš technika nebo vyplývají z jeho bodů – zapíší se do `groups.md` (Úloha 1) jako „návrh Clauda“:

1. **Zajatec drží osobu doma.** Zajatý člověk zůstává ve stavu své vsi s `away { kind: 'captive', refId: prisonerId }` (dnes tak žijí zajatí muži rodu) – manželství, nástupnictví a výkupné se nemění; ve výpravě věznitele nese snímek `Person` (portrét, víra, věk). Dosavadní „odvedení“ (`removePeople` hned po nájezdu) pro nové zajetí odpadá – každý vzdaný je zajatec (bod 39); ves ho ztratí až smířením (bod 41), prodejem nebo smrtí.
2. **„Domů“ zajatce** = do vsi věznitele (vsi skupiny, se kterou jde); do své vsi jde jen sám (3 dny bez rozkazu, útěk z domu).
3. **Zajatec, který jde domů sám, přestane být jednotkou věznitele** a přejde do výpravy svého hráče (Úloha 2 – předání) – věznitel ho smí dohnat a napadnout; neozbrojený se hned vzdá znovu. Kupec bez domova odejde ze světa (jako přeživší kupci karavany dnes).
4. **Ozbrojený** = muž rodu a muž od `WAR.defenderAges.manFrom` do stáří (dnešní síla obránce „muž“); kupci a honáci karavany bojují silou `CARAVANS.guardStrength`, jsou tedy ozbrojení. Neozbrojení: ženy, děti, staří. Pod 50 zdraví se vzdá i muž rodu – los 80 % v bezvýchodné situaci pro boj muž po muži odpadá; jezdec s volnou cestou dál uteče, poslední muž rodu doma se nevzdá nikdy (war.md – Ztráty).
5. **Zabít zajatce** = Útok na vlastního zajatce (bod 40): padne bez boje, jeho ves dostane smrt jako padlý (`journey-casualty`); muž rodu `line-man-fell`.
6. **Zajatec nesmí**: útočit, hlídat (Stráž), sedlat, hnát dobytek (není pasák) ani hlídat jiného zajatce. Smí jít, kam ho hráč pošle, vejít do domu i do lesa se skupinou.
7. **Zajatec venku jí** jako ostatní lidé hloučku (`roadFoodDay` – Jídlo skupiny); ve vsi ze zásob (bod 42).
8. **Výkupné, mír a poprava zůstávají** (Martin zrušil jen Pobít / Odvést / Nechat / Propustit): jednání o výkupném a mír zajatce propustí jako dnes (cesta výpočtem dnů – groups.md, bod 14); Popravit v panelu dvorce zůstává. Výkupné jen za zajatce v domě věznitele.
9. **Prodej pohana** (bod 41): tlačítko Prodat u zajatce-pohana v panelu dvorce – zajatec odejde s kupci za cenu otroka (`TRADE_GOOD_VALUES.slaves`), jeho ves ho ztratí jako prodaného (manžel ovdoví – village-people.md, Otroci).
10. **Smíření** počítá rok od dne zajetí; zajatec venku se smíří až v domě. Pohan se usadí jako otrok, křesťan svobodný (`settleLed` / `enslaveLed`) v domě, kde bydlí.
11. **Starší zajatci** (`VillageState.prisoners` bez výpravy, z tažení) bydlí ve dvorci (převod vsi `prisoner-dwelling`), jedí ze zásob a pracují pro ves jako každý zajatec ve vsi (řádek 42), neutíkají a nesmíří se – dožijí po staru (je jich jen pár v testovacím světě). Oprava 9. 12. 2026 (návrh Clauda): Úloha 7 je nechala bez práce – ve hře nedává smysl, aby zajatec ve dvorci jedl a nepracoval; `guestLaborToday` počítá každého hosta `captive`.
12. **Les jako budova:** les = souvislá oblast hustého lesa mapy (buňky `MARCH_FOREST` mřížky pochodu), id oblasti = nejnižší index buňky; dveře = nejbližší dveře lesa (`nearestForestDoor`) k místu kliknutí dosažitelné od hloučku. Počet uvnitř vidí jen majitel lidí (bod 45 – nikdo jiný je nevidí).
13. **Kusy dobytku nemají věk** – mimo ves jsou to dospělé kusy, ves je při návratu přičte jako dospělé (jako `refuge-back` dnes); kusy z kořisti nájezdu jdou za prvním nosičem jako dnes stádo (jeho hlouček je pasák).
14. **Stádo bez pasáka** = hlouček s kusy bez živého člověka, který není zajatec; vrací se do vsi, odkud kusy jsou (`JourneyAnimal.villageId`); zaniklá ves – stádo stojí, dokud si ho někdo nevezme.
15. **Útok na stádo** se nepřidává – stádo si cizí člověk vezme, když přijde (bod 49).

---

## Soubory

| Soubor                                                                               | Odpovědnost                                                                            |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `packages/game/src/domain/war/journey-types.ts`                                      | `MemberCaptive`, `CaptiveHome`, `GroupInside`, `EnterTarget`, `JourneyAnimal`, příkazy |
| `packages/game/src/domain/war/campaign-types.ts`                                     | `UnitAdoption`, `AdoptBody` vedle `FightCommand`; `army-losses.captured`               |
| `packages/game/src/domain/war/journey-adopt.ts` (nový)                               | příjem předaných jednotek, `adoptJourney`                                              |
| `packages/game/src/domain/war/yield.ts` (nový)                                       | kdo se v boji vzdá (bod 43)                                                            |
| `packages/game/src/domain/war/journey-captives.ts` (nový)                            | zajatec ve výpravě – zajetí, omezení, 3 dny, útěk, smrt                                |
| `packages/game/src/domain/war/journey-inside.ts` (nový)                              | budova – vejít, vyjít, dům, les, uvnitř skrytí                                         |
| `packages/game/src/domain/war/journey-house.ts` (nový)                               | zajatec v domě – hlídka, útěk, smíření                                                 |
| `packages/game/src/domain/war/forest-regions.ts` (nový)                              | oblasti hustého lesa mapy a jejich dveře                                               |
| `packages/game/src/domain/war/journey-animals.ts` (nový)                             | kusy dobytku, pasák, stádo bez pasáka, návrat                                          |
| `packages/game/src/domain/war/journey-herd-claim.ts` (nový)                          | cizí stádo – nárok a předání mezi výpravami                                            |
| `packages/game/src/domain/war/rules-war.ts`                                          | `CAPTIVES`, `HERDS`                                                                    |
| `packages/game/src/domain/war/captives.ts`                                           | nové události schránky zajetí                                                          |
| `packages/game/src/domain/village/people/people.ts`, `people/households.ts`          | práce zajatců, místo v domě                                                            |
| `packages/game/src/domain/village/core/migrations.ts`                                | `prisoner-dwelling`                                                                    |
| `packages/game/src/application/unit-adoption.ts` (nový), `fight-delivery.ts`         | doručení předání (výprava hráče, nebo nová)                                            |
| `packages/game/src/application/expedition.ts`, `journey-view.ts`, `prisoners.ts`     | příkazy, pohled, výkupné / poprava / prodej                                            |
| `apps/web/lib/scene/journey-orders.ts`, `village-selection.ts`, `journey-riders.ts`  | cíl kliknutí, výběr, postavy                                                           |
| `apps/web/components/game/hud/ExpeditionButtons.tsx`, `PrisonersPanel.tsx`           | tlačítka                                                                               |
| `apps/web/e2e/captives.spec.ts`, `forest-hide.spec.ts`, `herd-pieces.spec.ts` (nové) | e2e                                                                                    |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/war.md` – sekce „Vzdaní, zajetí a výkupné“, „Ztráty“ (Odvedení), „Varování, poslové a útěk do hradiště“ (útěk do lesa)
- Modify: `docs/design/forest.md` – „Hustý les“
- Modify: `docs/design/groups.md` – nová sekce „Zajetí, les a dobytek – rozhodnutí plánu“ za „Rozhodnutí plánu (návrh Clauda)“

- [x] **Step 1:** Do `war.md` přepsat „Vzdaní“ podle bodů 39–43 (citace z `groups.md` s datem 8. 12. 2026) – Pobít / Odvést / Nechat / Propustit škrtnout s odkazem na bod 40; „Odvedení“ nahradit zajetím a smířením (bod 41); u výkupného doplnit Rozhodnutí plánu 8–9.
- [x] **Step 2:** Do `forest.md` – Hustý les přidat body 44–46 a Rozhodnutí plánu 12.
- [x] **Step 3:** Do `groups.md` zapsat Rozhodnutí plánu 1–15 tohoto plánu jako „návrh Clauda“ a odkaz na tento plán; otevřené otázky (konec plánu) jako „čeká na Martina“.
- [x] **Step 4:** `npx prettier --write docs/design/war.md docs/design/forest.md docs/design/groups.md && npm run check:docs` – bez chyb.
- [x] **Step 5:** Commit `docs(design): zajetí, úkryt v lese a dobytek mimo ves`.

Hotovo – odchylky: v `war.md` navíc škrtnuté „Nyní dva postoje“, „Správce za hráče“ (postoj) a
„Odvedení“ v Kořisti, doplněný správce podle řádku 53 a dobytek po kusech (řádky 47–49, 54)
v Kořisti; otázky plánu zapsány v `groups.md` jako rozhodnuté Martinem (řádky 50–54), ne „čeká na
Martina“; nadpis „Otevřené otázky“ v plánu označen jako zodpovězený.

---

### Úloha 2: Předání jednotek výpravě jiného hráče (společný základ)

**Files:**

- Modify: `packages/game/src/domain/war/campaign-types.ts` (vedle `FightCommand`, `CampaignOutbox`)
- Modify: `packages/game/src/domain/war/journey-types.ts` (`JourneyCommand`, `JourneyMember`, `JourneyState`, `JourneyStep`)
- Create: `packages/game/src/domain/war/journey-adopt.ts`
- Modify: `packages/game/src/domain/war/journey.ts` (`newJourney`, `applyCommand` z `journey-parties.ts` – větev `adopt`; `finishGroup` – `escapee`)
- Create: `packages/game/src/application/unit-adoption.ts`; Modify: `application/fight-delivery.ts`, `application/step-journeys.ts`
- Test: `packages/game/src/domain/war/__tests__/journey-adopt.test.ts`, `packages/game/src/application/__tests__/unit-adoption.test.ts`

**Interfaces:**

- Produces:

```ts
// campaign-types.ts
export interface UnitAdoption {
  playerId: string;
  villageId: string; // ves, ke které výprava patří (`JourneyRepository.activeIn`)
  tick: number;
  body: AdoptBody;
}
export interface AdoptBody {
  kind: 'adopt';
  adoptId: string; // jedinečné – stejné podruhé nic
  cell: GridCell;
  pos: Pos;
  people: AdoptedPerson[];
  animals?: { species: HerdSpecies; villageId: string }[]; // Úloha 13
  then?: { kind: 'home' } | { kind: 'enter'; target: EnterTarget; byAlarm?: true }; // EnterTarget – Úloha 7
}
export interface AdoptedPerson {
  recruit: JourneyRecruit; // ref nese ves člověka
  home: CampaignVillage; // dvorec jeho vsi (`addHome`)
  foodKg?: number;
  captive?: MemberCaptive; // Úloha 4
  escapee?: string; // prisonerId – doma `captive-returns` místo `away-ends`
}
// CampaignOutbox.adoptions?: UnitAdoption[]; JourneyStep.adoptions?: UnitAdoption[]; TickOut.adoptions: UnitAdoption[]
// JourneyState.adopted?: string[]  – přijatá adoptId
// JourneyMember.escapee?: string
export function adoptUnits(s: JourneyState, body: AdoptBody, tick: number, out: TickOut): void; // journey-adopt.ts
// newJourney(input & { adopt?: AdoptBody }, clock) – výprava s jednou skupinou z předání
export async function deliverAdoptions(
  deps: UnitAdoptionDeps,
  adoptions: readonly UnitAdoption[],
): Promise<void>;
export interface UnitAdoptionDeps {
  journeys: Pick<
    JourneyRepository,
    'activeIn' | 'checkpoint' | 'intentsAfter' | 'addIntent' | 'create'
  >;
  journeyStart(
    playerId: string,
    villageId: string,
    adopt: AdoptBody,
    tick: number,
  ): Promise<JourneyState | null>; // null – rod zanikl
}
```

- [x] **Step 1: Failing testy jádra** (`journey-adopt.test.ts`):

```ts
it('předané lidi postaví v nové skupině na pos a s then home je pošle domů', …
  // expect(s.parties.at(-1)?.phase).toBe('returning'); expect(groupOf(s, id).cell).toEqual(body.cell)
it('stejné adoptId podruhé nic', … // expect(s.members.length).toBe(before)
it('escapee doma pošle captive-returns home, ne away-ends', …
  // expect(step.villageEvents).toContainEqual(expect.objectContaining({ kind: 'captive-returns', role: 'home' }))
it('vcelku = po 1 / 7 / 40 taktech přes JSON', …
```

- [x] **Step 2:** `npm test -w @bohemia/game -- journey-adopt` → FAIL (`adoptUnits` neexistuje).
- [x] **Step 3: Implementovat `adoptUnits`** – záměr `{ kind: 'adopt', … }` jako `JourneyCommand` přijatý i od cizího hráče (jako `alarm` – `stepJourney` `accepted`); nová skupina z `nextId`, hlouček na `pos` s pamětí cesty (`joinAtHome` vzor), `addHome` pro ves každého člověka, `then` přes `orderParty` (`home`) nebo `enter` (Úloha 7 – do té doby jen `home`); `adoptId` do `adopted`. `newJourney` s `adopt` udělá totéž místo `recruits`. `finishGroup` člověku s `escapee` pošle `captive-returns { role: 'home', prisonerId, personId }`.
- [x] **Step 4:** PASS.
- [x] **Step 5: Failing test aplikace** (`unit-adoption.test.ts`, repozitář v paměti): hráč s výpravou ve vsi → záměr v taktu `max(tick, bod + 1)`; bez výpravy → `create` s `newJourney({ adopt })`; skončená výprava → nová; doručení podruhé → žádný druhý záměr ani výprava (Review Focus 4).
- [x] **Step 6:** FAIL → implementovat `deliverAdoptions` (vzor `queueFightCommand` – stejné tělo už zapsané se nezapíše; souběžné založení: po neúspěšném `create` znovu `activeIn` a záměr) a zavolat ji z `deliverFightOutbox` (`outbox.adoptions`); `step-journeys.ts` dá `step.adoptions` do schránky. Port `journeyStart` složí worker (`apps/worker/src/main.ts`) z `journeyHome` v `expedition.ts`.
- [x] **Step 7:** PASS, `npm run typecheck && npm run lint && npm run test`.
- [x] **Step 8:** `docs/code/journey.md` – nová sekce „Předání jednotek jinému hráči“; commit `feat(game): předání jednotek výpravě jiného hráče`.

Hotovo – odchylky: `AdoptBody` zatím bez `animals` a `then.enter`, `AdoptedPerson` bez `captive`
(přidají Úlohy 4, 7 a 13) a bez `foodKg` (nese ho `recruit.foodKg`); `adoptUnits(s, body, tick)` bez
`out`. `accepted` se nemění – záměr `adopt` zapisuje doručení za hráče cílové výpravy (jako
`queueFightCommand`) a `journeyTick` ho přijme jen od něj (jako `muster`). `UnitAdoptionDeps` má
navíc `world` (založení nové výpravy); port `journeyStart` je `adoptionJourneyStart` v aplikaci
(z `placeOf` svolání, teď exportovaného jako `journeyPlaceOf`) a zapojuje ho `fightDeliveryDeps`
v `packages/server/src/deps.ts`, odkud ho bere worker. Navíc: `strandedIntents` vrátí nepřijaté
předání do `adoptions` (výprava skončila dřív, doručení založí novou) a `LoadedStep` sčítá
`adoptions` přes načítání map. Člověk, jehož číslo už ve výpravě má člověk jiné vsi, se při předání
přeskočí (čísla lidí jsou ve výpravě jedinečná) – musí vyřešit Úloha 4 (zajatci z cizích vsí).

---

### Úloha 3: Kdo se v boji vzdá (bod 43)

**Files:**

- Create: `packages/game/src/domain/war/yield.ts`
- Modify: `packages/game/src/domain/war/battle.ts` (`Fighter`, takt boje – místo `surrender(f)` z `rout.ts`), `rules-war.ts` (`CAPTIVES`)
- Test: `packages/game/src/domain/war/__tests__/yield.test.ts`, `battle.test.ts`

**Interfaces:**

- Produces:

```ts
export const CAPTIVES = {
  yieldHealth: 50,
  idleDays: 3,
  escapeAfterDays: 3,
  reconcileDays: 365,
  guardM: 20,
} as const; // groups.md body 40–43
export function isArmed(f: Pick<Fighter, 'armed'>): boolean;
export function yieldsNow(f: Fighter, foes: readonly Fighter[], reachM: number): boolean;
// Fighter.armed?: true  – ozbrojený (Rozhodnutí plánu 4); chybí = neozbrojený
// Fighter.yieldedTo?: BattleSide – komu se vzdal; s ním i dnešní `surrendered: true`
```

- [x] **Step 1: Failing testy** (`yield.test.ts`): žena bez zbraně, ozbrojený nepřítel v dosahu úderu → `true`; nepřítel dál → `false`; ozbrojený muž se zdravím 51 → `false`, 49 → `true`; poslední muž rodu doma (`lastLine`) → nikdy; jezdec s volnou cestou (`fleeTo`) se nevzdá, uteče.
- [x] **Step 2:** FAIL.
- [x] **Step 3:** `yieldsNow` – dosah = dosah úderu zblízka, jak ho používá `battle.ts`; `battle.ts` volá po zásazích taktu na každého bojovníka na nohou: vzdaný odejde z boje (`fled` jako dnes `surrender`) se `yieldedTo` = strana nepřítele. `armed` plní ti, kdo bojovníky staví: `partyDefenders` / `attackersOf` / `raidHostOf` / obránci vsi (`fightStrength` kategorie muž a muž rodu), karavana (všichni kupci a honáci). Los `WAR.lineSurrenderChance` v `surrenders` zůstává jen pro staré tažení (`stepCampaign`).
- [x] **Step 4:** PASS; `battle.test.ts` – boj se ženami u domu: dostižené ženy `surrendered`, ne `killed`; vcelku = po kouscích.
- [x] **Step 5:** `npm run test && npm run test:slow` (boj se týká zlatého otisku? – jen ověřit); `docs/code/war.md` – „Boj muž po muži“ doplnit „Vzdání (bod 43)“; commit `feat(game): vzdání neozbrojených a raněných v boji`.

Hotovo – odchylky: `CAPTIVES` má zatím jen `yieldHealth` (další čísla přidají úlohy, které je
použijí; `guardM` odpadá – Martin, řádek 50). `yieldsNow` platí jen bojovníkovi ve stavu `fight`
či `flee` (prolamující a lezec se nevzdávají) a jen ozbrojenému nepříteli, který bojuje. Značku
nesou i `Defender.armed`, `BattleAttacker.armed` a `FightStrength.armed`; člověk výpravy v nájezdu
nese opačnou `CampaignMember.unarmed` – muži starých tažení jsou ozbrojení bez převodu. Bojovník
bez `armed` (boj otevřený dřív) nikoho nezajme. `surrender` z `rout.ts` dává `yieldedTo` i vzdaným
při bodu zlomu za hradbou. Jezdec, který bojuje, pod 50 zdraví uteče (`startFlee`), bez cesty se
vzdá. Navíc (návrh Clauda, `groups.md` – rozhodnutí plánu 4): vzdaný je ztráta k bodu zlomu
skupiny (`breakpoints`) i opevnění (`assaultLossShare`) – jinak by ozbrojení, kteří se vzdávají pod
50 zdraví, bodu zlomu nedosáhli. Testy s očekáváním padlých upravené na padlé, raněné a vzdané
(`campaign`, `guard-campaign`, `refuge-defense`, `journey-npc`, `npc-commander`, `lord-surrender`),
otisk starého tažení v `alarm-types` nový; `journey-raid` (druhá skupina za boje) a `npc-commander`
(brána) – boj končí dřív, test drží boj zdravím 1000, resp. ověřuje dobytí útočiště místo rozkazu.

---

### Úloha 4: Zajatec jako jednotka ve výpravě (boj skupin)

**Files:**

- Create: `packages/game/src/domain/war/journey-captives.ts`
- Modify: `journey-types.ts`, `journey-fight.ts` (`syncAttackers`, `endFight`, `releaseTarget`), `journey-parties.ts` (`chosenMembers`, `attackPeople`, `setPatrol`, sedlání, `sendPartyHome`, `orderParty`), `journey.ts` (čekání), `journey-homes.ts` (`homeOf` zajatce), `captives.ts` (`captives-taken`), `domain/village/...` aplikace schránky
- Test: `packages/game/src/domain/war/__tests__/journey-captives.test.ts`

**Interfaces:**

- Consumes: `yieldsNow`, `Fighter.yieldedTo` (Úloha 3), `AdoptBody`, `TickOut.adoptions` (Úloha 2).
- Produces:

```ts
export interface CaptiveHome {
  villageId: string;
  playerId: string;
  houseId: string;
  home: CampaignVillage;
}
export interface MemberCaptive {
  prisonerId: string; // `journey:<id výpravy>:<ves>:<osoba>`; kupec `journey:<id>:caravan:<n>`
  home: CaptiveHome | null; // null – kupec
  captorVillageId: string; // ves skupiny, která ho zajala – „Domů“
  sinceDay: number;
  person: Person; // snímek ke dni zajetí
}
// JourneyMember.captive?: MemberCaptive
export function takeCaptives(
  s: JourneyState,
  taken: readonly TakenPerson[],
  tick: number,
  out: TickOut,
): void;
export interface TakenPerson {
  person: Person;
  home: CaptiveHome | null;
  cell: GridCell;
  pos: Pos;
}
export function releaseIdleCaptives(s: JourneyState, tick: number, out: TickOut): void; // 3 dny bez rozkazu
export function killCaptive(
  s: JourneyState,
  personId: number,
  villageId: string,
  out: TickOut,
): void;
// JourneyCommand army-losses: + captured?: number[]  (člověk napadené výpravy zajat – ze stavu zmizí bez journey-casualty)
// village event: { kind: 'captives-taken'; taken: { prisonerId: string; personId: number }[] } → away { kind: 'captive', refId }
```

- [x] **Step 1: Failing testy** (`journey-captives.test.ts`, svět v paměti s dvěma výpravami):

```ts
it('vzdaný obránce je člen výpravy útočníka se značkou captive v nové stojící skupině', …
  // expect(member.captive?.home?.villageId).toBe('B'); expect(party.arrivedTick).toBe(tick)
it('napadená výprava dostane army-losses s captured a ves captives-taken', …
it('vzdaný útočník přejde předáním do výpravy hráče obránce', … // step.adoptions[0].body.people[0].captive
it('zajatec nesmí útočit, hlídat, sedlat ani být pasákem – příkaz ho vynechá', …
it('Domů zajatce vede do vsi věznitele', … // cíl = captorVillageId dvorec
it('zajatec 3 dny bez rozkazu: předání své výpravě s escapee, u věznitele zmizí', …
it('kupec 3 dny bez rozkazu odejde ze světa', …
it('Útok na vlastního zajatce – padne, ves dostane journey-casualty', …
it('zajatec jí s hloučkem; vcelku = po kouscích přes JSON', …
```

- [x] **Step 2:** FAIL.
- [x] **Step 3: Zajetí z boje skupin** – `endFight` / `syncAttackers`: bojovníci napadené strany s `yieldedTo` = útočník → `takeCaptives` (snímek osoby ze stavu jeho vsi, `partyDefenders` ho čte), `army-losses.captured` výpravě napadených, `captives-taken` jejich vsi; vlastní lidé s `yieldedTo` = obránce → `out.adoptions` hráči napadené skupiny (`AdoptedPerson.captive`), u sebe zmizí, jejich vsi `captives-taken`. Zajatci stojí ve vlastní skupině na místě vzdání (`arrivedTick` = takt).
- [x] **Step 4: Omezení** – `chosenMembers` vynechá zajatce pro `attack`, `patrol`, `saddle`, `strike`; `attackersOf`, `partyDefenders` a síla skupiny je nepočítají; `homeOf` zajatce = dvorec `captorVillageId` (`sendPartyHome` ho pošle tam). `attackPeople` s cílem vlastní zajatec (`target.personId` člen výpravy s `captive`) → `killCaptive` místo boje.
- [x] **Step 5: 3 dny** – čekání skupiny (`JOURNEY.waitDays`): před `turnHome` `releaseIdleCaptives` – zajatci skupiny jdou `out.adoptions` hráči `home.playerId` s `escapee` a `then: home`; kupec (`home` null) zmizí bez událostí. Skupina, která má jen zajatce, tím zanikne.
- [x] **Step 6:** PASS; `journey-fight.test.ts` a `journey-parties.test.ts` zelené.
- [x] **Step 7:** `docs/code/journey.md` – nová sekce „Zajatec jako jednotka“; commit `feat(game): zajatec jako jednotka věznitele`.

Hotovo – odchylky: `CaptiveHome` a `MemberCaptive` jsou v `journey-types.ts` (sdílí je
`AdoptedPerson.captive`); `TakenPerson` má navíc `health`, `takeCaptives(s, taken, captorVillageId,
tick, out)` věznitele, `releaseIdleCaptives(s, party, tick, out)` skupinu (pouští je `releaseCaptives`
– i zánik domovské vsi věznitele), `killCaptive` vrací, zda zajatce našel; `captives-taken` nese
`captorVillageId` (`applyCaptivesTaken` v `captives.ts` nahradí dřívější `away`). Lidi výpravy
rozlišuje ves a číslo (`memberKey`, `isCaptive` v `journey-homes.ts`); čísla v příkazech a ztrátách
platí jen vlastním lidem, zajatce adresuje `order.captives?: PersonRef[]` (bez `people` i `captives`
všem). Zajetí přijde až na konci boje (`releaseTarget` s `ctx`; `abandonFights` nikoho) – fakta mají
`PartyPresence.home` (dvorec vsi skupiny; bez něj se vzdaní nezajmou); vzdaní obráncům jdou jedním
předáním `yield:<výprava>:<boj>` na místo prvního z nich. Zajatec má jídlo 0 – jí z kořisti a vozů
hloučku, z vesnic si nebere, hlad ho nevyžene a v čísle dnů jídla se nepočítá; zůstanou-li v hloučku
jen zajatci, vozy a stádo jdou s vlastními lidmi. Skupina jen ze zajatců ve faktech není – nejde
napadnout (otázka pro Martina). Zajatci ve skupině se Stráží stojí s ní (Stráž platí celé skupině)
a 3 dny jim neběží – otázka pro Martina. Pohled a příkazy webu (`journey-view.ts`, `expedition.ts`)
zajatce zatím neznají – Úloha 6.

---

### Úloha 5: Zajetí v nájezdu, u karavany a při dostižení

**Files:**

- Modify: `journey-raid.ts` (`takeSpoils`, `raidHostOf`, `surrenderOrder`), `raid.ts` / `raid-apply.ts` (`raid-result` – `captured` bez `led` pro výpravu), `journey-alarm.ts` (`takeBack`, chycený posel, dostižení uprchlíci), `journey-caravan.ts` (kupci), `journey-parties.ts` (příkaz `surrender`)
- Test: `journey-raid.test.ts`, `journey-alarm.test.ts`, `journey-caravan.test.ts`, `journey-upgrade.test.ts`

**Interfaces:**

- Consumes: `takeCaptives`, `TakenPerson`, `captives-taken` (Úloha 4), `UnitAdoption` (Úloha 2).
- Produces: `RaidHost.captivesAsUnits?: true` (výprava – vzdaní nejdou do `herd.people` ani `prisoners`, ale do `TakenPerson[]` v `RaidHost.taken`); příkaz `{ kind: 'surrender' }` se v novém bodu zahodí (`surrendered` čtou jen starší body).

- [x] **Step 1: Failing testy:** nájezd – vzdané ženy a děti jsou zajatci ve výpravě (ne `herd.people`), ves dostane `raid-result` s `captured` všech (ne `led`); ozbrojený obránce pod 50 zdraví zajat; útočník pod 50 zdraví → předání hráči napadené vsi; dostižení uprchlíci a chycený posel → zajatci; karavana – ranění kupci zajatci (`home` null), bez volby; starý bod s `surrendered: 'kill'` a `herd.people` dopočten jako dřív (Review Focus 5).
- [x] **Step 2:** FAIL.
- [x] **Step 3:** Implementovat – `raidHostOf` nastaví `captivesAsUnits`; `raidResultOf` / `takeSpoils` s ním vzdané nevrací jako odvedené, ale jako `taken`; `journeyRaid` je předá `takeCaptives` na místě vzdání; `raid-result.captured` označí `away captive` všem (dnešní `markCaptive` bez věznitele je smaže – pro výpravu `captives-taken` místo něj). Karavana: volba `surrendered` se nečte, ranění kupci se vzdají podle bodu 43 a jsou zajatci; uprchlý kupec souběžné úlohy zůstává.
- [x] **Step 4:** PASS; `npm run test && npm run test:slow`.
- [x] **Step 5:** `docs/code/journey.md` (Útok skupiny na ves – Kořist, Přepadení karavany) a `war.md` (Zajetí a výkupné) upravit; commit `feat(game): zajetí místo odvedení v nájezdu a u karavany`.

Hotovo – odchylky: `RaidHost.taken` nese `RaidTaken` (ves, snímek osoby, místo, zdraví, věznitel,
`reported`) – domov `CaptiveHome` skládá výprava (`seizeTaken` → `captiveHomeOf`: majitel z varování,
jinak `alarmOf`; místo = cíl nájezdu, jinak buňka vsi z varování a místo zajetí – útěk jde do
výpravy vsi zajatého, která domov zná); `captivePrisonerKey` je v `raid-host.ts`. Nový bod =
skupina bez `surrendered` (`captivesAsUnits`); příkaz `surrender` se zahodí vždy, starší bod s volbou
jde po staru. `raid-result.captured` bez `captorVillageId` = zajatci jednotkou – ves je jen nechá
a počítá do kroniky, zajetí zapíše `captives-taken`. Posel a uprchlíci: zajetí zapíše
`messenger-caught` / `refuge-caught` s klíčem jednotky a věznitelem (ves skupiny, která je chytila)
– bez `captives-taken`, ta by napřed zrušila nepřítomnost posla či uprchlíka (`takeCaptives` má
`report`); posel je zajatec i jako vesničan. V nájezdu se los 80 % u raněného muže rodu neháže
a ranění obránci zůstávají doma ranění (zajatec je jen vzdaný); u karavany jsou zajatci vzdaní
i ranění kupci (jako dřív odvedení), čísla kupců z `nextId`. Hosté z ochrany v nájezdu jsou zajatci
jednotkou se svou vsí (`guard-losses` je dál nese – `markCaptive` zapsaného nechá). Vzdaní útočníci
přejdou k hráči napadené vsi až na konci nájezdu (`yieldRaiders`, jako u boje skupin), s kořistí
(`spendLoot`); bez známého majitele zůstanou. Oprava (návrh Clauda): vzdaný útočník přejde
k obránci hned v taktu vzdání (předání `yield:<výprava>:raid:<nájezd>:<takt>`), jinak by ho hráč
do konce nájezdu odvedl rozkazem z boje. Předání zajatců hráči obránce je společné
`giveCaptives` (i boj skupin). Zajatci výpravy nejsou v hostiteli varování (nevidí, nechytají).
Testy staršího bodu jsou v `journey-raid.test.ts` (fixtury nájezdu), ne v `journey-upgrade.test.ts`.
Otroci karavany (zboží) jdou dál jako odvedení do `herd.people` – Úloha 5 je neřeší (otázka pro
Martina). Web dál posílá `surrender` a ukazuje Pobít / Odvést / Nechat a odvedené (`PartyRaidView`)
– zbytek patří úloze webu.

---

### Úloha 6: Zajatci ve scéně a rozkazy (web – venku)

**Files:**

- Modify: `packages/game/src/application/journey-view.ts` (`PartyView`, `ExpeditionView` – `captive` u člena), `application/expedition.ts` (`verifyAttack` – cíl vlastní zajatec)
- Modify: `apps/web/lib/journey-view.ts`, `lib/scene/journey-riders.ts`, `lib/scene/army-renderer.ts` (zajatec s pouty – ikona `war/captive.svg` nad hlavou jako u výběru), `lib/expedition-buttons.ts`, `components/game/hud/ExpeditionButtons.tsx` (zrušit Pobít / Odvést / Nechat – `SURRENDER_CHOICES`), `lib/expedition-input.ts` (`surrender` pryč), `components/game/village-game/use-expedition-orders.ts`
- Test: `application/__tests__/expedition-view.test.ts`, `expedition-attack.test.ts`, web `expedition-buttons.test.ts`, `ExpeditionButtons.behavior.test.tsx`, `journey-scene.test.ts`; e2e `apps/web/e2e/captives.spec.ts`, úprava `group-raid.spec.ts`

**Interfaces:**

- Consumes: `MemberCaptive` (Úloha 4).
- Produces: `PartyMemberView.captive?: { homeVillageId: string | null; sinceDay: number }`; `ExpeditionPersonState.captive?: true` (tlačítka Osedlat a Stráž skryté, Útok na něj = zabít).

- [x] **Step 1: Failing testy:** pohled nese `captive`; `expeditionButtons` se zajatcem – Domů ano, Osedlat a Stráž ne; `ExpeditionButtons` nemá `expedition-surrender-*`; `verifyAttack` na vlastního zajatce projde (jiný vlastní člověk `no-target`).
- [x] **Step 2:** FAIL → implementovat; kurzor Útoku nad vlastním zajatcem jako nad nepřítelem.
- [x] **Step 3:** e2e `captives.spec.ts` (projekt `worker`, zápis bodu při zastaveném workeru – `placeStopped` z `bridge-attack.spec.ts`): skupina hráče napadne ženy cizí skupiny → ženy stojí jako jeho lidé s pouty, výběr a „Jdi sem“ je pošle, Domů je dovede ke dvorci. `group-raid.spec.ts` – kroky Nechat a Odvést nahradit zajatci u vsi.
- [x] **Step 4:** `npm run test && npm run test:e2e` (sériově); snímek obrazovky zajatců (malý) na konec hlášení.
- [x] **Step 5:** `docs/code/web-ui.md` (Útok v rozhraní) a `journey.md` (Útok skupiny na ves – Web); commit `feat(web): zajatci jako jednotky ve scéně`.

Hotovo – odchylky: zajatci jsou v pohledu zvlášť – `PartyView.captives` (`CaptiveView` – ves
a číslo, hlouček, vzhled, `homeVillageId`, `sinceDay`), ne `captive` u člena `people`: čísla lidí se
mezi vsemi opakují a web hledá lidi skupin podle čísla na mnoha místech (tlačítka, hlídka, skupina,
vůdce). Výběr zajatců je vlastní druh `VillageTarget` `captives` (výprava a ves a číslo každého);
s vlastními lidmi se zatím nemíchá – klik na zajatce výběr lidí nahradí (otázka pro Martina). Rozkaz
zajatcům jde `ExpeditionInput.captives` s `people: []` (`commandCaptives` – jen rozkaz), Útok na
vlastního zajatce cílem `{ captive: PersonRef }` (`verifyCaptive` – zajatec na mapě vůdce výběru),
ne `journeyId` + `personId` (číslo samo zajatce neurčí). Ikona pout je `war/captive.png` (svg není).
Pobít / Odvést / Nechat zmizely z webu a vstupu server action; příkaz `surrender` v `application`
zůstává pro Úlohu 5. e2e `captives.spec.ts` zapíše zajaté ženy do bodu výpravy při zastaveném
workeru (zajetí po boji ověřují testy jádra Úlohy 4) – boj se ženami cizí skupiny v e2e není;
`group-raid.spec.ts` jen ověří, že tlačítka Pobít / Odvést / Nechat nejsou – zajatce u vsi doplní
Úloha 5 (zajetí v nájezdu).

---

### Úloha 7: Budova – vejít a vyjít; zajatec v domě

**Files:**

- Create: `packages/game/src/domain/war/journey-inside.ts`
- Modify: `journey-types.ts`, `journey.ts` (`moveGroups` – došlý hlouček s `entering`; `afterLosses`), `journey-parties.ts` (`orderParty` maže `entering`), `captives.ts` (`captive-housed`, `captive-left`)
- Modify: `packages/game/src/domain/village/types/types-people.ts` (`Prisoner.dwellingId?`, `Prisoner.journeyId?`, `Prisoner.pagan?`), `village/people/people.ts` (`guestLaborToday`), `village/people/households.ts` (`dwellingResidents`), `village/core/migrations.ts` (`prisoner-dwelling`)
- Test: `__tests__/journey-inside.test.ts`, `village/people/__tests__/captive-guests.test.ts`, `village/core/__tests__/migrations.test.ts`

**Interfaces:**

- Consumes: `MemberCaptive` (Úloha 4).
- Produces:

```ts
export type EnterTarget =
  | { kind: 'house'; villageId: string; dwellingId: number }
  | { kind: 'forest'; cell: GridCell; pos: Pos }; // Úloha 10
export type GroupInside =
  | { kind: 'house'; villageId: string; dwellingId: number; door: Pos; enteredTick: number }
  | {
      kind: 'forest';
      cell: GridCell;
      forestId: number;
      door: Pos;
      enteredTick: number;
      byAlarm?: true;
    };
// JourneyGroup.entering?: EnterTarget; JourneyGroup.inside?: GroupInside
// JourneyCommand: { kind: 'enter'; people?; recruits?; target: EnterTarget } | { kind: 'exit'; people? }
// CampaignWorld.dwellingAt?(villageId, dwellingId): { door: Pos } | null   – null = dům není
export function enterTarget(
  s: JourneyState,
  party: JourneyParty,
  target: EnterTarget,
  ctx: TickContext,
): void;
export function settleInside(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void; // po pohybu
export function exitGroups(
  s: JourneyState,
  people: readonly number[] | undefined,
  tick: number,
  out: TickOut,
): void;
export function isInside(g: JourneyGroup): boolean;
export function dwellingResidents(state: VillageState, dwellingId: number): number; // lidé + zajatci s dwellingId
// village events: { kind: 'captive-housed'; prisonerId; journeyId; dwellingId; ref: PersonRef; name?; noble?; pagan?; bornDay; sinceDay }
//                 { kind: 'captive-left'; prisonerId }
```

- [x] **Step 1: Failing testy** (`journey-inside.test.ts`): hlouček se zajatci a příkazem `enter` dům vlastní vsi dojde ke dveřím a má `inside` (z `partiesOn` zmizí); ves dostane `captive-housed` za každého zajatce; dům cizí vsi nebo cizí rod → příkaz zahozen; `exit` – vyjdou na `door`, ves `captive-left`; dům zanikne (`dwellingAt` null – shořel, zbořen) → hlouček vyjde na `door` a stojí, ves `captive-left` (Review Focus 1); vcelku = po kouscích.
- [x] **Step 2: Failing testy vsi:** `guestLaborToday` počítá dospělého hosta `captive` (bod 42 – mění dnešní „zajatci nepracují“); `dwellingResidents` přičte zajatce; obsazování obydlí (`occupyEmptyDwellings`, `settleNewDwelling`) ho bere jako obyvatele; převod `prisoner-dwelling` dá starším zajatcům dům vojvody, podruhé nic.
- [x] **Step 3:** FAIL → implementovat. Jen zajatci a lidé věznitele smí do domu vlastní vsi výpravy (`homeVillageIds`); lidé, kteří nejsou zajatci, do domu nevcházejí (příkaz pro ně = jít ke dveřím). Dny zajatce v domě: host `captive` (`untilDay` 1e9 jako dnes) – jí ze zásob; scéna ho nekreslí (není v `people`). Výprava, jejíž všichni lidé jsou uvnitř a nikdo nejde, se počítá po dnech (spánek do dalšího dne – `docs/code/worker.md`).
- [x] **Step 4:** PASS; `npm run test && npm run test:slow` (simulace vsi).
- [x] **Step 5:** `docs/code/journey.md` – „Budova – dům a les“, `village-people.md` – „Zajatec v domě“, `war.md` – Zajetí a výkupné; commit `feat(game): zajatec v domě věznitele`.

Hotovo – odchylky: `EnterTarget` a `GroupInside` mají zatím jen dům – les přidá Úloha 10. Port
`CampaignWorld.dwellingAt` nepřibyl – dveře domu (`houseDoor`) jsou místo obydlí ze stavu vsi
(`villageAt`, jako cíl útoku na stavbu); dům, který nestojí, nebo zaniklá ves = dům není. Příkazy
`enter` a `exit` vybírají jako `order` (`people`, zajatci `captives` – ves a číslo), bez `recruits`.
Zajatci vejdou v nové skupině (`settleInside` za `moveGroups`), vlastní lidé stojí u dveří; uvnitř
rozkazy neplatí (jen Vyjít) a skupině neběží čekání – zajatec v domě zůstane, dokud ho hráč nepustí
(útěk po 3 dnech a hlídka jsou Úloha 8). Uvnitř nejí z výpravy (`eatOnRoad`). `captive-housed` nese
i `journeyId` a `pagan`; `Prisoner.dwellingId`, `journeyId`, `pagan`. `guestLaborToday` počítá dospělé
zajatce z výprav (`Prisoner.journeyId`); starší zajatci z tažení dožijí po staru a nepracují
(Rozhodnutí plánu 11) – opraveno 9. 12. 2026, pracují všichni zajatci ve vsi (Rozhodnutí plánu 11).
Převod `prisoner-dwelling` dá starším zajatcům dvorec (`villageManorId`); jeho test je
v `captive-guests.test.ts`, ne v `migrations.test.ts`. Výprava se zajatci v domě se dál počítá po
taktech – spánek po dnech nepřibyl (výkon, ne pravidlo). Web `enter` / `exit` zatím neposílá
a pohled `inside` nezná (zajatci v domě stojí ve scéně na dveřích) – patří úloze webu.
Oprava 9. 12. 2026: dveře domu (`houseDoor`) byly střed domu, zajatci po Vyjít a útěku stáli ve scéně
uprostřed domu – teď brána obydlí jako síť pěšin (`dwellingGatePoint`), ke dveřím se jde i při Vejít.

---

### Úloha 8: Útěk z domu, hlídka a smíření

**Files:**

- Create: `packages/game/src/domain/war/journey-house.ts`
- Modify: `journey.ts` (denní krok `homeDay` – po kontrole lidí), `journey.ts` čekání (skupina hlídky), `captives.ts` (`captive-reconciled`, `captive-settled`), `village/war/raid-apply.ts` (`settleLed` – usazení do domu)
- Test: `__tests__/journey-house.test.ts`, `village/...` test usazení

**Interfaces:**

- Consumes: `GroupInside` (Úloha 7), `AdoptBody` (Úloha 2), `CAPTIVES` (Úloha 3).
- Produces:

```ts
export function guardsHouse(
  s: JourneyState,
  inside: Extract<GroupInside, { kind: 'house' }>,
): boolean;
// živý člověk výpravy, ne zajatec, ne uvnitř, jehož hlouček stojí do CAPTIVES.guardM od inside.door
export function houseCaptivesDay(
  s: JourneyState,
  day: number,
  ctx: TickContext,
  out: TickOut,
): void;
// village events: { kind: 'captive-reconciled'; prisonerId; personId }  (ves zajatce – removePeople jako prodaný)
//                 { kind: 'captive-settled'; prisonerId; person: Person; dwellingId }  (ves věznitele – rehomePeople + enslaveLed)
```

- [x] **Step 1: Failing testy** (`journey-house.test.ts`):

```ts
it('v domě 2 dny bez hlídky – zůstane', …
it('3. den bez hlídky – odejde: captive-left, předání své výpravě s escapee a then home', …
it('3. den s hlídkou do 20 m od dveří – zůstane; hlídka dál než 20 m – odejde', …
it('skupina, která hlídá dům se zajatcem, po 3 dnech nejde domů', … // otázka 2 – doporučení
it('rok od zajetí v domě: captive-reconciled jeho vsi a captive-settled vsi věznitele, z výpravy zmizí', …
it('pohan se usadí jako otrok, křesťan svobodný', … // Person.slave
it('ves zajatce zanikla – neutíká', …
it('vcelku = po dnech i po taktech přes JSON', …
```

- [x] **Step 2:** FAIL → implementovat. Pokus o útěk každý den od `CAPTIVES.escapeAfterDays` dne v domě (otázka 3 – doporučení), bez losu; čekání skupiny (`waitTicks`) přeskočí skupinu, jejíž stojící hlouček hlídá dům se zajatcem (`guardsHouse`). Útěk: hlouček zajatce `exitGroups`, zajatec `out.adoptions` hráči `home.playerId` (`escapee`, `then: home`, `pos` = dveře), u věznitele zmizí. Smíření: `sinceDay + CAPTIVES.reconcileDays ≤ day` jen v domě; `captive-settled` použije `rehomePeople` do `dwellingId` (bez místa – `newcomerHome` jako dnes) a `enslaveLed`.
- [x] **Step 3:** PASS; `npm run test && npm run test:slow`.
- [x] **Step 4:** `docs/code/journey.md`, `village-people.md` (Otroci – smíření), `war.md`; commit `feat(game): útěk z domu, hlídka a smíření zajatce`.

Hotovo – odchylky (podle Odpovědí Martina 8. 12. 2026): `guardsHouse` ani `CAPTIVES.guardM` nejsou –
hlídka je obyčejná Stráž (řádek 50); `houseCaptivesDay` je rozdělené na `leaveHouse` (útěk) a
`reconcileHouseCaptives` (smíření). Útěk není denní pokus: skupině v domě běží čekání
`JOURNEY.waitDays` od vejití jako každé stojící (řádek 51) – po něm zajatci vyjdou
(`exitGroups` – `captive-left`) a jdou domů předáním (`releaseCaptives`); `escapeAfterDays` nepřibylo.
Čekání skupin v `journeyTick` přeskočí skupinu v domě jen do uplynutí lhůty. Smíření běží v `homeDay`
před `afterLosses`. Test hlídky do 20 m a „skupina, která hlídá dům, nejde domů“ nahradily test „Stráž
u dveří stojí i po 3 dnech, zajatec se přesto pokusí odejít“ a test aplikace (Stráž za války
uprchlého zajatce dostihne a zajme znovu – `step-journeys-fight.test.ts`). Usazení je
`settleCaptive` v `raid-apply.ts` (sdílí `ledCopy` se `settleLed`), ne úprava `settleLed`; kronika vsi
věznitele `led-settled`, vsi zajatce žádná. Číslo `CAPTIVES.reconcileDays` 365. Test usazení je
v `journey-house.test.ts` (Smíření ve vsích). Test `journey-inside.test.ts` „uvnitř nečekají“ je teď
jen „Jdi je nevyvede“ (do 3 dnů).
Oprava 9. 12. 2026: výprava nevěděla, že zajatec mezitím zemřel ve své vsi (po roce v domě by ves
věznitele usadila vesničana, kterého jeho ves už nemá) – úmrtí zajatce ve vsi zajatce teď pošle
`captive-died` vsi věznitele a pošta výpravě věznitele záměr `captive-out` (`why: 'died'`).

---

### Úloha 9: Výkupné, poprava a prodej zajatce; panel dvorce

**Files:**

- Modify: `packages/game/src/application/prisoners.ts` (`decidePrisoner` – `sell`, bez `release`; `ransomHooks`), `domain/war/journey-house.ts` (záměry `captive-released`, `captive-executed`, `captive-sold`), `apps/web/lib/prisoners.ts`, `components/game/hud/PrisonersPanel.tsx`, `lib/manor-view.ts`
- Test: `application/__tests__/prisoners.test.ts`, `ransom-negotiation.test.ts`, web `PrisonersPanel.behavior.test.tsx`

**Interfaces:**

- Consumes: `Prisoner.journeyId`, `Prisoner.pagan` (Úloha 7).
- Produces: `decidePrisoner(deps, { playerId, prisonerId, action: 'hold' | 'execute' | 'sell', today })`; záměr výpravy věznitele `{ kind: 'captive-out'; prisonerId; why: 'released' | 'executed' | 'sold' }` (doručí `addIntent` jako `queueFightCommand`) – zajatec z výpravy zmizí, ves věznitele `captive-left`; `sell` – ves zajatce `captive-reconciled` (zmizí jako prodaný), ves věznitele mince `TRADE_GOOD_VALUES.slaves` převedené na mince stejně jako trh (`captive-sold { coins }`).

- [x] **Step 1: Failing testy:** výkupné za zajatce s `journeyId` – po zaplacení výprava dostane `captive-out released` a doma `captive-returns` za dny cesty (jako dnes); poprava – `captive-out executed` + `line-man-fell` / smrt; prodej pohana – mince vězniteli, ves zajatce ho ztratí; prodej křesťana a `release` → odmítnuto; starý zajatec bez `journeyId` – výkupné a poprava jako dřív.
- [x] **Step 2:** FAIL → implementovat; panel – tlačítko Propustit pryč, Prodat (ikona otroka z trhu) jen u pohana, slova jen v `Tooltip`.
- [x] **Step 3:** PASS; `npm run test && npm run test:db` (zámky a `prisoner` řádek).
- [x] **Step 4:** `docs/code/war.md` (Zajetí a výkupné), `web-ui.md`; commit `feat: výkupné, poprava a prodej zajatce z domu`.

Hotovo – odchylky: záměr `captive-out` zapíše `queueCaptiveOut` (`application/captive-out.ts` – jako
`queueFightCommand`, jen do výpravy `Prisoner.journeyId`, která zajatce podle bodu vede) a sdílí ho
oprava Úlohy 8 (`why: 'died'` z pošty); `PrisonerDeps.captiveOut` je volitelné, v produkci
`GameDeps.messengers` (web `decidePrisonerForPlayer`, hlásiče výkupného `acceptanceDeps`). Události
vsím posílá dál rozhodnutí (`conclude`), výprava zajatce jen odebere a z domu pošle `captive-left`.
Prodej: rozhodnutí `sold`, ves zajatce `captive-reconciled` (odejde jako prodaný, bez kroniky jako
smíření), ves věznitele `captive-sold { prisonerId, coins }` – mince `captiveSaleCoins` (cena otroka
na trhu vsi věznitele × hladina, `coinPriceOf`, celé mince dolů; bez trhu 360 ÷ 90 = 4) přibudou vždy, jednou
díky `ref`. Starý zajatec bez `pagan` (z tažení, víra neznámá) se neprodává – návrh Clauda. Testy
propuštění tlačítkem (dny cesty, mapy, mor) teď propouštějí mírem. Vstup webu `parsePrisonerInput`
klíč zajatce jednotky (`journey:<výprava>:<ves>:<osoba>`) dřív odmítal – o zajatci v domě panel
rozhodnout nešel; opraveno. `test:db` neběžel – adaptér `prisoner` se nemění (`decision` je text).

---

### Úloha 10: Hustý les jako budova (jádro)

**Files:**

- Create: `packages/game/src/domain/war/forest-regions.ts`
- Modify: `journey-inside.ts` (cíl `forest`), `journey-types.ts`, místa, která skupiny vidí: `CampaignWorld.partiesOn` (adaptér z bodů – `packages/db` / `application/journey-world.ts`), `domain/war/seen.ts` (objevování a stopa), `journey-alarm.ts` (`sightAlarms`, `catchFlights`), `journey-fight.ts` (`inSight`, `nextTarget`), `journey-patrol-pass.ts`, `journey-predators.ts`
- Test: `__tests__/forest-regions.test.ts`, `journey-inside.test.ts`, `seen.test.ts`, `journey-alarm.test.ts`

**Interfaces:**

- Consumes: `EnterTarget`, `GroupInside`, `enterTarget`, `settleInside`, `exitGroups` (Úloha 7).
- Produces:

```ts
export function forestRegionAt(grid: MarchGrid, pos: Pos): number | null; // id oblasti = nejnižší index buňky; null – není hustý les
export function forestDoorFor(
  grid: MarchGrid,
  forestId: number,
  from: Pos,
  clicked: Pos,
): Pos | null; // dveře oblasti nejblíž kliknutí, dosažitelné od from (`marchAreas`)
// JourneyView: forests?: { cell: GridCell; forestId: number; door: Pos; people: number; animals: number }[] – jen majiteli
```

- [x] **Step 1: Failing testy:** `forestRegionAt` – dvě oddělené oblasti mají různá id, buňka mimo les null, stejné id po přestavbě mřížky; `forestDoorFor` – dveře blízko kliknutí, za řekou bez brodu null; vejít do lesa (lidé i se zásobami – `foodKg` člena zůstává) – hlouček `inside`, z `partiesOn`, `seen`, `sightAlarms` a cílů Útoku zmizí (Review Focus 3); `exit` – vyjdou na svých dveřích; les zmizel (klučení – `forestRegionAt(door)` jiné, mřížka bez lesa) → vyjdou na dveřích či nejbližší průchodné buňce (Review Focus 2); šelmy ukryté nenapadnou; les nemá mez – 200 lidí vejde.
- [x] **Step 2:** FAIL → implementovat; index oblastí jednou na mřížku (vzor `nearestForestOf` v `ladders.ts`), jen deterministická matematika. Hlouček uvnitř jí, co nese (Jídlo skupiny), čekání 3 dny pro skupinu celou uvnitř neběží (vejít je rozkaz – stojí, dokud ji hráč nevyvede; návrh Clauda – jinak by „budova“ lidi po 3 dnech vyhodila).
- [x] **Step 3:** PASS; `npm run test && npm run test:db` (adaptér `partiesOn`).
- [x] **Step 4:** `docs/code/journey.md` (Budova – les), `war.md` (dveře lesa); commit `feat(game): hustý les jako úkryt pro lidi`.

Hotovo – odchylky: pohled je `ExpeditionView.forests` (`forestViews` v `expedition-view.ts` – pohled
výpravy hráče; `JourneyView` je starý pohled výjezdu) a navíc `PartyView.groups[].forest` (id lesa
hloučku – scéna ho nekreslí). Use-case (`ExpeditionCommand.enter` s lesem a lidmi ze vsi, ověření
lesa) nepřibyl – patří Úloze 11 jako u domu (`d5f3fb0d4`). Příkaz `enter` má navíc `recruits`
a `home` (jen les – do domu vchází jen zajatec); dveře se měří od vůdce výběru na mapě cíle, vůdce
jinde – dveře nejblíž kliknutí bez dosažitelnosti. Do lesa vejde celý hlouček jen s živými vlastními
lidmi (zajatci sami zůstanou u dveří); zajatci, které vlastní lidé v lese nechají (Vyjít jen jim), jsou
ponechaní – čekání od toho taktu, pak `leaveHouse` (teď pro každou budovu). Navíc `leaveWhenSent`
(hlouček v budově, který dostal cíl jinak než rozkazem – konec služby, dezerce – napřed vyjde),
`sameInside` v `mergeGroups`, `houseGroupIds` (`eatOnRoad`), `exitGroups` s `ctx`; `reachableFrom`
vytažené z `nearestReachableForest` beze změny výsledku. Objevování: hlouček v budově není mezi očima
ani pobytem na mapě s morem (návrh Clauda). `journey-fight.ts` a `journey-patrol-pass.ts` beze změny
– cíle Útoku a Stráže jsou jen z fakt `presencesIn` a hlídky na cestě potká jen hlouček, který jde.
Testy varování a objevování jsou v `journey-inside.test.ts` (ne `journey-alarm.test.ts`
a `seen.test.ts`), fakta a pohled v `party-presence.test.ts`, šelmy v `journey-predators.test.ts`.
`test:db` neběžel – adaptér se nemění (fakta počítá `presencesIn` z kontrolních bodů).

---

### Úloha 11: Hustý les ve scéně (web)

**Files:**

- Modify: `apps/web/lib/scene/journey-orders.ts` (`orderFromClick` – klik na hustý les = `enter`), `lib/scene/march-cursor.ts` (kurzor Vejít nad hustým lesem s vybranými lidmi místo zákazu), `lib/expedition-input.ts` (`enter`, `exit`), `components/game/village-game/use-expedition-orders.ts`, `lib/scene/army-renderer.ts` / nový `lib/scene/forest-garrison.ts` (ikona s číslem u dveří), `components/game/hud/ExpeditionButtons.tsx` (Vyjít), `application/journey-view.ts` (`forests`), `GET /api/travellers` (ukrytí nejdou)
- Test: web `journey-orders.test.ts`, `march-cursor.test.ts`, `expedition-input.test.ts`, `forest-garrison.test.ts`, `travellers` test; e2e `apps/web/e2e/forest-hide.spec.ts`

**Interfaces:**

- Consumes: `JourneyView.forests`, příkazy `enter` / `exit` (Úlohy 7, 10).
- Produces: `ForestGarrisonBadge` (klik vybere lidi uvnitř), tlačítko `expedition-exit` (ikona 0 A.D. „ungarrison“ – zdroj a licence do `LICENSES.md`).

- [x] **Step 1: Failing testy:** pravé tlačítko nad hustým lesem s vybranými lidmi → `{ kind: 'enter', target: { kind: 'forest', cell, pos } }`; kurzor nad hustým lesem s lidmi = Vejít, bez lidí zákaz jako dřív; `exit` z tlačítka; odznak ukazuje součet lidí lesa; `travellers` ani cizí mapa (`ExpeditionVisitor`) ukryté nevrací.
- [x] **Step 2:** FAIL → implementovat (pick terénu jen přes `terrain-pick.ts`, hustý les z `LandscapeScene.marchGrid()`).
- [x] **Step 3:** e2e `forest-hide.spec.ts` (projekt `worker`): vybrat 3 vesničany, pravé tlačítko na hustý les → dojdou a zmizí, u lesa číslo 3, klik na číslo a Vyjít → stojí u okraje, kde vešli.
- [x] **Step 4:** `npm run test && npm run test:e2e`; malý snímek odznaku.
- [x] **Step 5:** `docs/code/web-ui.md`, `journey.md` (Ovládání); commit `feat(web): vejít do hustého lesa a vyjít`.

Hotovo – odchylky: pohled je `ExpeditionView.forests` a `PartyView.groups[].forest` (ne
`JourneyView.forests`). Use-case: `ExpeditionCommand.enter` má cíl `{ kind: 'forest', cell, pos }`
(`ForestEnterTarget`), dostanou ho i lidé ze vsi (`chooseFor`, zámek `musterExpedition`; bez výpravy
nová výprava), `verifyForest` jako „Jdi sem“ s mapou – nový důvod `no-forest` („Tady není hustý
les.“), nedosažitelné dveře `unreachable`. Rozkaz z kliknutí je zvláštní `forestEnter`
(`orderFromClick` dál vrací jen `JourneyOrder`), kurzor `marchCursor` vedle `cursorBlocked`; kurzor
Vejít je `war/forest-cursor.png` (zmenšená `war/alarm-forest.png`). Odznak `ForestGarrison`
(`forest-garrison.ts` – obdélník s `DynamicTexture`, nad vším) místo `ForestGarrisonBadge`; klik ho
hledá v `ScenePointer.pickTarget` (`forestHit`) a vybere vlastní lidi lesa (les jen se zajatci odznak
nemá). Vyjít je v `ExpeditionButtons` (`expedition-exit`) s ikonou Vyjít z domu
(`house/gate-open.png`) – nová ikona 0 A.D. nepřibyla; lidem v lese zbude jen Vyjít. `GET
/api/travellers` výpravy nevrací vůbec (karavany, registr cest, uprchlí kupci) – test jen pro cizí
mapu (`journey-view.test.ts`, `visitorsOf` vynechá hloučky `inside` už od Úlohy 7). Unit test
use-casu je v `expedition-attack.test.ts` (vedle Vejít do domu), ne v novém souboru. Snímek odznaku
se nedělal (Martin si ho prohlédne ve hře).

---

### Úloha 12: Útěk do lesa při varování = vejít do nejbližšího hustého lesa

**Files:**

- Modify: `packages/game/src/domain/war/evacuation.ts` / `alarm.ts` (`departFlight` s `mode: 'forest'`), `journey-alarm.ts` (`moveFlights`, `settleFlights` – les), `domain/village/fortification/state/refugees.ts` (`refuge-depart` do lesa)
- Test: `journey-alarm.test.ts`, `evacuation.test.ts`, `refugees.test.ts`; e2e `group-raid.spec.ts` (krok „ves B uteče do lesa“)

**Interfaces:**

- Consumes: `UnitAdoption` s `then: { kind: 'enter', target: forest, byAlarm: true }` (Úlohy 2, 10).
- Produces: `AlarmFlight` pro les ve výpravě, jejíž ves má hráče, nevzniká – útěk je předání hráči vsi (lidé `recruits` se zásobami `fleeParty`, dobytek – do Úlohy 13 jako dnes `refuge.hidden.herd`, pak kusy); ves bez hráče (NPC) po staru.

- [x] **Step 1: Failing testy:** varovaná ves s postojem `flee` bez hradiště → `step.adoptions` hráči vsi s lidmi a `then enter forest` k `nearestReachableForest`; lidé jsou `recruits` – nepřítomnost a návrat (`away-ends`) mají jako při vyslání, `refuge-depart` nese jen zásoby a dobytek; útočník uprchlíky nevidí, jakmile vešli; před vstupem je smí napadnout Útokem (boj skupin, neozbrojení se vzdají – bod 43), samočinné dostižení `catchFlights` pro ně odpadá (návrh Clauda – uprchlíci jsou jednotky); NPC ves jako dřív; návrat podle otázky 4 (doporučení – den po odchodu nepřítele z mapy skupina s `byAlarm` vyjde a jde domů sama, hráč smí kdykoli dřív).
- [x] **Step 2:** FAIL → implementovat.
- [x] **Step 3:** PASS; `npm run test && npm run test:slow && npm run test:e2e`.
- [x] **Step 4:** `docs/code/war.md` (Varování – Les), `journey.md` (Varování vsí); commit `feat(game): útěk do lesa jako vstup do budovy`.
- [x] **Step 5:** Zrušení postoje vsi (groups.md, řádek 52; Odpovědi Martina – otázka 4): panel dvorce, `setDefenseStance`, `VillageState.defense` s převodem `defense-stance-dropped` na konci `VILLAGE_MIGRATIONS`, `stanceOf` v `planDefense` (`raid.ts`) nahradit `stewardDefends`, testy, které postoj nastavují (≈ 25 souborů); commit `feat(game): postoj vsi zrušen – ves řídí hráč, za nepřítomného správce`.

Hotovo – odchylky (kroky 1–4): záznam `AlarmFlight` pro les ves s hráčem vzniká dál – jen jako
`units` (hned `hidden`, nejde, `catchFlights` ho nevidí) kvůli `alarmTaken` (kdo dnes odešel, v boji
nestojí) a `decided` / `flight` vsi; lidé jsou skupina výpravy hráče přes předání (`forestAdoption`,
`then` – `AdoptEnterForest` s `threat`). Ves je má napřed `away` útěku s `fed` a teprve výprava hráče
je převezme (`refuge-joined` den nato – výprava se id dozví až po doručení předání), návrat
`away-ends`; stádo je hned v `refuge.hidden` a vrátí se, až jsou všichni lidé útěku doma (`unitsHome`)
nebo tlačítkem Vrátit se / správcem jako dřív. Návrat z lesa: `alarmForestStep` (`journey-hide.ts`) –
den po odchodu nepřítele z mapy (rod `threat` nebo rod ve válce, fakta `partiesOn`). Pravidlo
správce podle groups.md, řádek 53 už teď (postoj nečte): `stewardDefends` – 1,5× síla (síla = ozbrojení
muži, jezdec nepřítele za dva – návrh Clauda; `WAR.alarm.defendRatio`), silnější ves bez posla a do
lesa jen neozbrojení bez stáda, slabší posel a `all` → `forest` (`people` správce nevolí). Zrušení
postoje (krok 5) se do běhu nevešlo – zbývá.

Hotovo – odchylky (krok 5): `DefenseStance` zůstává v `stance.ts` jako rozhodnutí správce při
otevření boje (`planDefense` ho dál bere parametrem, `villageBattle` ho počítá `stewardDefends` –
ozbrojení obránci i hosté proti útočníkům na mapě). Rozhodnutí plánu (návrh Clauda 9. 12. 2026,
groups.md – Zajetí, les a dobytek, body 16–17): boj bez varování podle téhož pravidla 1,5×;
silná ves pošle neozbrojené do lesa i s dobytkem – při varování (`flightLoad` s `who` bere celé
stádo) i při boji (`outsideGroups`, `forestCarry`). Převod `defense-stance-dropped` nahradil
`stance-surrender`. Testy, které postoj nastavovaly, mají sílu vsi nebo útočníků nastavenou tak,
aby pravidlo dalo totéž; e2e Řízení mužů v nájezdu dává vsi B druhého muže.

---

### Úloha 13: Dobytek jako kusy ve výpravě

**Files:**

- Create: `packages/game/src/domain/war/journey-animals.ts`
- Modify: `journey-types.ts`, `journey.ts` (`afterLosses` – hlouček jen s kusy nezmizí; čekání), `journey-parties.ts` (rozkaz s kusy, dělení, spojení), `movement.ts` / `paceOf` (tempo stáda – `WAR.pace.herd`), `journey-raid.ts` (kořist dobytka = kusy), `journey-inside.ts` (kusy do lesa s hloučkem), `journey-upgrade.ts`, `rules-war.ts` (`HERDS`), `application/expedition.ts` (`musterExpedition` – kusy ze vsi), aplikace schránky vsi (`herd-out`, `herd-in`)
- Test: `__tests__/journey-animals.test.ts`, `journey-raid.test.ts`, `journey-upgrade.test.ts`, `expedition.test.ts`

**Interfaces:**

- Produces:

```ts
export const HERDS = { herderM: 10, strayHomeDays: 3 } as const; // groups.md body 47–49
export interface JourneyAnimal {
  id: number;
  species: HerdSpecies;
  villageId: string;
  group: number;
}
// JourneyState.animals?: JourneyAnimal[]; JourneyGroup.strayTick?: number
// JourneyCommand order/enter/exit: + animals?: number[] (kusy výpravy), villageAnimals?: Partial<Record<HerdSpecies, number>> (kusy ze vsi)
// village events: { kind: 'herd-out'; refId; livestock: Partial<Record<HerdSpecies, number>> } (takeHerd – dospělé napřed)
//                 { kind: 'herd-in'; refId; livestock } (přičte jako dospělé)
export function herdOf(s: JourneyState, group: number): JourneyAnimal[];
export function isStray(s: JourneyState, g: JourneyGroup): boolean; // kusy bez živého člověka, který není zajatec
export function animalsDay(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void; // bez pasáka 3 dny → domů
```

- [x] **Step 1: Failing testy** (`journey-animals.test.ts`):

```ts
it('rozkaz lidem s villageAnimals: ves dostane herd-out, kusy jdou v hloučku pasáka tempem stáda', …
it('výběr jen části kusů rozdělí stádo – zbytek zůstane v hloučku původní skupiny', …
it('kusy bez lidí ve výběru: nejbližší vlastní člověk do herderM se stane pasákem, jinak stojí', …
it('lidé odejdou bez kusů – stádo bez pasáka stojí, po 3 dnech jde do své vsi a doma herd-in', …
it('kdokoli vlastní přijde do herderM ke stádu bez pasáka – kusy jdou za ním', …
it('kořist dobytka z nájezdu jsou kusy v hloučku prvního nosiče', …
it('kusy vejdou s hloučkem do lesa a vyjdou s ním', …
it('ves původu zanikla – stádo stojí', …
it('starý bod s herd.livestock doručí stádo jako dřív (upgradeJourney)', … // Review Focus 5
it('vcelku = po kouscích přes JSON', …
```

- [x] **Step 2:** FAIL → implementovat. Cesta jednou pro hlouček (kusy nemají vlastní polohu – šik kreslí scéna); `paceOf` započte kusy jako dnes `herdHead`; hlouček doma (`finishGroup`) pošle `herd-in` vsi hloučku – kusy cizí vsi se sečtou do vsi, kam došly (bod 47 – po návratu domů se sečtou). Pasák uvnitř skupiny se nevolí – kusy jsou v hloučku člověka; mezi hloučky téže výpravy na stejném místě se stádo připojí k nejbližšímu.
- [x] **Step 3:** PASS; `npm run test && npm run test:slow` (`herd-out` / `herd-in` jsou změna simulace vsi).
- [x] **Step 4:** `docs/code/journey.md` – „Dobytek po kusech“, `village-livestock.md`; commit `feat(game): dobytek mimo ves po kusech za pasákem`.

Hotovo – odchylky: `herd-out` není událost schránky – ves kusy vydá hned v zápisu rozkazu pod zámkem
hráče (`takeAnimals` v `carryOut`, jako lidi ze vsi – `sendAway`), jinak by kusy den existovaly ve vsi
i ve výpravě a ves by mohla vydat víc, než má; záměr nese skutečné počty (`villageAnimals`), skončená
výprava je vrátí (`release`). Kusy ze vsi jdou jen s lidmi ze vsi (rozkaz a Vejít do lesa); nikdo
z výběru u dvorce do `herderM` – ves je dostane zpět `herd-in`. Příkaz bez `animals` nechá kusy v jejich
hloučcích jako dřív (web kusy pošle až v Úloze 15 – kořist nájezdu zatím jde s nosiči); `animals` na
`exit` nepřibylo – kusy vyjdou se svým hloučkem (zbytek ve vsi, když vyjde jen část). Rozkaz jen
kusům bez lidí use-case zatím odmítne (`nobody` – výběr bez lidí; doména pasáka najde – web Úloha 15).
Stádo si vezme jen vlastní hlouček, který u něj **stojí** (`arrived`) – kdo jde kolem, ne, jinak by
pasák, který právě odchází, stádo hned vzal zpět (návrh Clauda, `groups.md` – rozhodnutí plánu 15).
Stádo bez pasáka má vlastní skupinu (`standAlone` – odejde od zajatců a padlých), `herdParty` jí
vypne čekání lidí; jde domů každá ves zvlášť (`strayHome`) k místu z `villagePlaceOf` (domov, další
domovská ves, `animalHomes` – místo napadené vsi z `raid.target`); kořist z dostižených uprchlíků nese
ves výpravy (původ se v kořisti neeviduje). Hlouček jen se stádem nevidí a nevaruje (`herdOnly`
v `discover` a `journeyAlarmHost`). Starý bod s `herd.livestock` se nepřevádí – doběhne po staru
(`headsIn` započte i jeho stádo do tempa); `herdHead` zmizel. Útěk do lesa při varování (Úloha 12)
stádo na kusy **nepřevádí** – zůstává v `refuge.hidden` vsi: hra se tím nemění (ukryté stádo nikdo
nevidí ani nevezme, vrátí se s lidmi) a převod by potřeboval kusy v předání (`AdoptBody.animals`)
a nový návrat stáda z lesa – přirozeně s Úlohou 14, která předání kusů zavádí. Pohled do Úlohy 15
jen počty (`ExpeditionView.herd` – první hlouček s kusy).

---

### Úloha 14: Cizí stádo bez pasáka

**Files:**

- Create: `packages/game/src/domain/war/journey-herd-claim.ts`
- Modify: `campaign-types.ts` (`CampaignWorld.herdsOn`), `journey-types.ts` (záměry `herd-claim`, `herd-give`), `journey.ts` (pořadí v taktu – po pohybu), `application/journey-world.ts` + adaptér faktů z bodů výprav (`packages/db`), `application/fight-delivery.ts` (doručení)
- Test: `__tests__/journey-herd-claim.test.ts`, `packages/db` test faktů

**Interfaces:**

- Consumes: `JourneyAnimal`, `isStray` (Úloha 13), `UnitAdoption` (Úloha 2 – `animals`).
- Produces:

```ts
export interface StrayHerd {
  journeyId: string;
  group: number;
  cell: GridCell;
  pos: Pos;
  animals: number;
}
// CampaignWorld.herdsOn?(cell): readonly StrayHerd[] | null  (null – MissingData)
// záměr majiteli stáda: { kind: 'herd-claim'; group: number; by: { playerId: string; villageId: string; personId: number } }
// majitel stáda, je-li ještě bez pasáka: kusy pryč a předání `adopt` s `animals` a adoptId `herd:<journeyId>:<group>:<tick>`
```

- [x] **Step 1: Failing testy:** člověk výpravy B dojde do `HERDS.herderM` ke stádu bez pasáka výpravy A → A dostane `herd-claim`; A v příštím taktu kusy odebere a předá B (`adopt` s `animals` v hloučku toho člověka); dva nároky téhož taktu – vyhraje první v pořadí záměrů, druhý nic; stádo mezitím dostalo vlastního pasáka nebo šlo domů → nárok nic; předání doručené dvakrát → kusy jednou (Review Focus 4); stádo s pasákem si cizí nevezme (otázka 5 – doporučení).
- [x] **Step 2:** FAIL → implementovat; doručení `herd-claim` jako `queueFightCommand`.
- [x] **Step 3:** PASS; `npm run test && npm run test:db`.
- [x] **Step 4:** `docs/code/journey.md` – „Cizí stádo“; commit `feat(game): cizí stádo bez pasáka si vezme, kdo přijde`.

Hotovo – odchylky: záměr `herd-claim` nese `by: { playerId, villageId, person: { villageId, personId },
cell, pos }` – `villageId` je domov výpravy toho, kdo nárok poslal (`activeIn` pro předání zpět),
`person` jeho člověk (čísla lidí jsou jedinečná jen s vsí), `cell`/`pos` místo jeho hloučku: výprava
stáda nárok přijme, je-li stádo pořád bez pasáka, stojí venku, nejde domů a je do `herderM` od toho
místa (`giveHerd`). Záměr nepotřebuje výjimku v `accepted` – doručení (`queueFightCommand`) ho zapisuje
za hráče výpravy stáda, `journeyTick` ho přijme jen od něj (jako `adopt`). Nárok posílá hlouček
s pasákem, který stojí venku (`claimStrayHerds` po `animalsTick`), jednou na stádo
(`JourneyState.herdClaims`). ~~Fakta `strayHerdsIn` nesou jen stáda, která stojí – stádo na cestě
domů si cizí nevezme (poloha jdoucího stáda je v bodu jeho výpravy až `CHECKPOINT_TICKS` stará).~~
**Omezení na stojící stáda je pryč** (oprava 9. 12. 2026 – byla to berlička kódu: groups.md, řádky
47–49 a 54 – stádo bez pasáka si vezme kdokoli, kdo k němu přijde, i když jde domů). Úvaha
o zastaralé poloze neplatila: jdoucí hlouček mění polohu, takže se bod jeho výpravy ukládá každé kolo
(`playerSeesChange`) – stejně čerstvá je poloha jdoucí skupiny, kterou napadá jiná výprava
(`presencesIn`). Fakta nesou i stádo na cestě domů a takt bodu (`StrayHerd.tick`), nárok ho nese dál
(`HerdClaim.tick`) a výprava stáda ověří vzdálenost k místu nároku v tom taktu – polohu spočte ze
své cesty (`groupPosAt` v `journey.ts`, stejný výpočet jako `groupSetOut` pro scénu: zpět po úseku
o kroky skupiny). Nárok i ověření tak posuzují totéž místo a nárok na kraji `herderM` se neztratí,
i když se stádo mezitím posunulo; předání je na tom místě. Bez nových čísel; starší záměr bez `tick`
– poloha stáda teď. Adaptér faktů je
`herdsOnCell` v `application/party-presence.ts` nad `JourneyRepository.onCell` a `checkpoint`
(jako `partiesOnCell` – v `packages/db` není nový dotaz, test je v `journey-repository.db.test.ts`);
`application/journey-world.ts` neexistuje – svět skládá `computeWithLoads` (`LoadingDeps.herds`,
`herdCells` – mapy stojících hloučků se načtou předem, jinak by první takt každého kola čekal
a počítal se dvakrát). `AdoptBody` má `animals` a `herder`: kusy jdou k pasákovi, stojí-li do
`herderM` od místa předání, jinak s předanými lidmi, jinak stojí jako nové stádo bez pasáka (u nové
výpravy i u výpravy, jejíž pasák mezitím odešel); ves kusů je ves člověka, který si stádo vzal (návrh
Clauda – bez pasáka se stádo vrací k novému majiteli), ves, kterou výprava nezná, nahradí její domov.
Výprava, které po předání nezbyla skupina, končí (`settleDone`). Červené testy napřed: nový soubor
testů importoval neexistující `journey-herd-claim.ts`. **Útěk do lesa při varování stádo na kusy dál
nepřevádí**: převod by změnil hru – lidé se stádem jdou do lesa tempem stáda (`WAR.pace.herd`), útočník
je před vstupem snáz dostihne a stádo vezme jako kořist, a stádo by se vracelo až s lidmi (ne
tlačítkem Vrátit se ani `unitsHome` vsi, které dnes vrací `refuge.hidden`); to je volba pravidla pro
Martina (a změna simulace vsi s `test:slow` a e2e Útěk do lesa), ne technika – zůstává otevřené.

---

### Úloha 15: Dobytek po kusech ve scéně (web)

**Files:**

- Modify: `packages/game/src/application/journey-view.ts` (`HerdView` → kusy `animals` s id a druhem po hloučcích; cizí stáda bez pasáka na mapě), `apps/web/lib/scene/journey-riders.ts` (`journeyHerdFigures` → kus po kuse v šiku za hloučkem), `lib/scene/village-selection.ts` (`nextSelection` – kusy; dvojklik = všechna zvířata téhož druhu v záběru), `lib/scene/livestock.ts` / `livestock-placement.ts` (výběr zvířat vsi), `lib/scene/journey-orders.ts`, `lib/expedition-input.ts` (`animals`, `villageAnimals`), `components/game/hud/selection/expedition.tsx` (ikony druhů s čísly)
- Test: web `village-selection.test.ts`, `journey-riders.test.ts`, `journey-orders.test.ts`, `expedition-input.test.ts`; e2e `apps/web/e2e/herd-pieces.spec.ts`

**Interfaces:**

- Consumes: `JourneyAnimal`, příkazy s `animals` / `villageAnimals` (Úloha 13), `StrayHerd` (Úloha 14).
- Produces: `VillageTarget` `{ kind: 'animals'; ids: number[]; species?: HerdSpecies; villageId? }` a `{ kind: 'village-animals'; species: HerdSpecies; count: number }`; `herdFormation(pos, heading, count): Pos[]` (čistá funkce, šik za pasákem).

- [x] **Step 1: Failing testy:** `herdFormation` – kusy za pasákem v řadách, deterministicky; klik na kus vybere kus, Shift přidá, dvojklik vybere všechny kusy téhož druhu v záběru kamery (ve vsi i venku – rozšířit `nextClick` / `double` z web-ui.md); lidé + kusy ve výběru → pravé tlačítko pošle jeden příkaz s `people` a `animals`; kusy vsi ve výběru → `villageAnimals`.
- [x] **Step 2:** FAIL → implementovat (kus = instance meshe `livestock-*`, animace kroku z `livestock-motion.ts` jen při pohybu hloučku; kreslit jen při změně).
- [x] **Step 3:** e2e `herd-pieces.spec.ts` (projekt `worker`): vybrat vesničana a dvojklikem ovce vsi, poslat na louku → ovce jdou za ním; vesničan sám zpět ke dvorci → ovce stojí; po 3 dnech (skok v čase dev módu) ovce doma a počet ve vsi sedí.
- [x] **Step 4:** `npm run test && npm run test:e2e`; malý snímek stáda v šiku.
- [x] **Step 5:** `docs/code/scene-village.md`, `web-ui.md`, `journey.md` (Ovládání); commit `feat(web): dobytek po kusech ve scéně`.

Hotovo – odchylky: výběr kusů je `HerdPick` (kusy výpravy `journeyId` + `ids`, kusy vsi `village` –
pořadí nakresleného kusu po druzích, ne počet: Shift + klik tak kus přidá i ubere) – výběr jen kusů
`{ kind: 'herd'; herd }`, s lidmi `people.herd`; kliknuté cíle `animals { journeyId, ids, species }`
a `village-animals { species, slots }` (místo `count`). Dvojklik rozšíří scéna před výběrem
(`ScenePointer.herdOfDouble` – kusy druhu v záběru), `nextSelection` ho bere jako klik. Šik a výběr
kusů výpravy jsou v novém `lib/scene/journey-herd.ts` (`herdFormation`, `herdPieces`,
`pickHerdPiece`, `herdPiecesInView`), ne v `journey-riders.ts`; `journeyHerdFigures` kreslí už jen
stádo staršího bodu. Pohled: kusy nese hlouček (`PartyView.groups[].animals`, cizí skupina
`ExpeditionVisitor.groups[].animals` jen druhy) – `HerdView` zůstává jen pro starší bod. **Rozkaz jen
kusům** zapojený v use-casu (`commandAnimals` – `herdersOf` najde pasáky, rozkaz dostanou jako výběr
s kusy); samotné kusy vsi bez lidí nejdou („Bez pasáka.“ u kurzoru – kusy ze vsi jdou jen s lidmi ze
vsi, Úloha 13). Web posílá s lidmi vždy `animals` (i prázdné), takže kusy jdou jen vybrané – kořist
nájezdu jde s nosiči, jen když ji hráč označí s nimi (řádek 48). **Cizí stádo bez pasáka** je ve
scéně vidět (minimum: pohled návštěvníka nese druhy kusů hloučku, scéna je kreslí; vybrat nejde –
hráč k němu pošle člověka). Stádo bez lidí mezi stavy ze serveru neklouže (stojí na místě hloučku,
při cestě domů poskočí po stavech) a stojící kusy překreslení neudrží. Kroužek pod vybranými kusy
**vsi** zatím není (kusy výpravy ho mají) – výběr ukáže panel ikonou druhu s počtem. E2e: lhůtu
3 dnů zapisuje test do bodu výpravy (`strayTick`) – skok v čase dev módu výpravy neposouvá (posouvá
jen čas hráče a jeho vsi); modely dobytka test nechá načíst (stáda vsi se bez nich nerozmístí).

---

## Odpovědi Martina (8. 12. 2026)

- **Otázky 1 a 2 – hlídka:** „Hlídka funguje stejně jako jakákoliv jiná hlídka ve hře - bude prostě
  hlídat cestu od domu či domů se zajatci“ (groups.md, řádek 50). Žádná zvláštní vzdálenost ani
  zvláštní hlídka: hlídka = obyčejný rozkaz Stráž (trvá jako každá Stráž); zajatec, který se
  pokusí odejít, je na cestě obyčejný člověk cizího rodu a Stráž ho dostihne jako kohokoli
  (neozbrojený se vzdá – řádek 43). `CAPTIVES` nemá číslo dosahu hlídky.
- **Otázka 3 – kolikrát utíká:** „Ne, zkouší odejít po třech dnech - bude mít prostě stejnou mechaniku
  jako jakýkoliv jiný někde ponechaný člověk (kromě vojáků na tažení)“ (groups.md, řádek 51).
  Žádný denní pokus: zajatec v domě je „ponechaný člověk“ – po 3 dnech bez rozkazu jde domů; chycený
  hlídkou je znovu zajatec a odpočet 3 dnů začíná znovu.
- **Otázka 4 – kdy lidé vyjdou z lesa / útěk při varování:** postoj vsi se ruší (Martin: „Ves bude
  řídit hráč (správce) ten rozhodne, co se bude dít. Postoj vsi zrušíme“ – groups.md, řádek 52).
  Hráč u hry řídí ves sám (vejít do lesa, vyjít). Za nepřítomného hráče rozhoduje správce
  (groups.md, řádek 53 – „Ano“): ≥ 1,5× síla → obrana (muži proti útočníkům, ženy, děti a staří do
  hustého lesa), jinak posel k pánovi a odvod lidí, zásob a dobytka do hradiště, stihnou-li to,
  jinak do nejbližšího hustého lesa; den po odchodu nepřítele z mapy je vyvede domů. Úloha 12 plánu
  staví na tomhle místo postoje vsi; zrušení postoje (panel dvorce, `posture`) patří do úlohy 12.
- **Otázka 5 – stádo s pasákem:** „Ano“ (groups.md, řádek 54) – jako doporučení: cizí se stane
  pasákem jen u stáda bez pasáka; pasáka je třeba zahnat, zajmout nebo zabít.

Všech 5 otázek plánu je zodpovězeno.

## Otázky pro Martina (zodpovězeno 8. 12. 2026 – Odpovědi Martina výš)

Každá mění hru a v bodech 39–49 není. Plán zatím staví na doporučení (jedno číslo či podmínka v `CAPTIVES`, snadno se změní).

1. **Jak daleko od domu smí stát hlídka, aby se počítala?** Příklad: tři zajatí Kněžičtí jsou v zemnici na kraji Lhoty, Bořivoj stojí u studny 40 m od ní. Utečou? **Doporučení:** hlídka se počítá do 20 m od dveří domu; jeden člověk ohlídá všechny domy v tom dosahu (žádná mez počtu zajatců).
2. **Má hlídka u domu stát, dokud ji hráč neodvolá?** Dnes každá skupina, která 3 dny stojí bez rozkazu, jde domů – Bořivoj by u zemnice třetí den odešel a zajatci by hned utekli. **Doporučení:** skupina, která hlídá dům se zajatcem, nečeká a stojí jako hlídka s blokováním cesty.
3. **Zkouší zajatec utéct jednou, nebo každý den?** Příklad: třetí den u zemnice hlídka stála, čtvrtý den odešla na pole. **Doporučení:** každý den od třetího dne v domě, dokud se po roce nesmíří.
4. **Vyjdou lidé, kteří utekli do lesa při varování, sami?** Příklad: Martin spí, Kněžičtí utekli před nájezdem do lesa, nepřítel po dvou dnech odtáhl. Zůstanou v lese, dokud je ráno nevyvede, a do té doby jedí jen, co si nesli? **Doporučení:** lidé, které do lesa poslalo varování, vyjdou a jdou domů sami den po odchodu nepřítele z mapy (jako dnes); hráč je smí vyvést dřív. Ty, které do lesa poslal hráč rozkazem, vyvede jen hráč.
5. **Smí cizí člověk odvést stádo, které má pasáka?** Příklad: kněžický chlapec pase 12 ovcí na louce, Bořivojův muž přijde k ovcím blíž než chlapec. **Doporučení:** ne – cizí se stane pasákem jen u stáda bez pasáka (bod 49); pasáka musí napřed zahnat, zajmout nebo zabít.
