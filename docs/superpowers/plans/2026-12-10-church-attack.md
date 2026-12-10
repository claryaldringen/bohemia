# Útok na kostel – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Útok na kostel cizí vsi je nájezd jako útok na dům – po vyhraném boji muži odnesou svíčky a víno na přijímání a zapálí šindelovou střechu (zápalnými šípy, nebo po žebříku); hráč smí stáhnout své lidi do kostela – útočníci pak vyrazí dveře jako bránu palisády a bojují u úzkých dveří, nebo zapálí střechu a lidé musí ven (venku boj nebo vzdání); kamenný most zničit nejde.

**Architecture:** Nový cíl Útoku `ChurchTarget` jde cestou Útoku na dům (`journey-burn.ts`): napřed nájezd na ves (`approachVillage` nad `villageTargetOf`), po vyhraném boji (`raided`) krok kostela `approachChurch` (`journey-church.ts`) – kořist (`plunderChurch` → `church-plunder`) a zapálení (`lightChurch` → `church-fire`) šípy (`arrowStep`) nebo žebříkem (`journey-church-ladder.ts`). Lidé v kostele jsou hloučky výpravy obránce uvnitř budovy (`GroupInside` druhu `church`, jako dům a les) – nikdo je nevidí, útočník je zná jen z faktů `PartyPresence.church`; dveře se vyrážejí prací jako pilíř mostu (`journey-church-door.ts`), boj u dveří je boj skupin s frontou (`JourneyFight.door`, `Fighter.waiting`), hořící střecha pošle obránci záměr `smoke-out` a útok přejde na ty, kdo vyšli. Ves vidí jen události schránky (`church-plunder`, `church-fire` – střecha se zřítí, oheň přeskočí na domy, kostel bez střechy neslouží).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/groups.md` – Rozhodnutí Martina, řádky 31–35 (zapálení je týž požár jako náhodný, lidé, kteří vyběhnou), 55–57 (kostel, obrana kostela, kamenný most – 8. 12. 2026), 58–64 (nájezd, plenění, zápalné šípy jen s lukem), „Doplnění při 31–35“ (Martin 9. 12. 2026: „Hodinové zapalování došků je píčovina, osmihodinové zapalování šindele také“), „Doplnění při 63–64“ (plenění naráz, bez hromady) a „Útok na dům – rozhodnutí plánu“; `docs/design/churches.md` – Co kostel dává (kněz a svíčky); `docs/design/fortifications.md` – Přechod hradby (brána palisády, žebřík); `docs/design/war.md` – Kořist, Souboj mužů; `docs/design/disasters.md` – Požár; `docs/design/bridges.md` – Zničení ve válce. Mapa kódu: `docs/code/journey.md` (Útok skupiny na stavbu, Útok skupiny na ves, Útok skupiny na most, Útok a boj skupin, Budova – dům a les), `docs/code/war.md` (Prolomení v boji, Brány v bitvě, Zápalné šípy na dům za hradbou), `docs/code/village-masonry.md` (Kostel ve vsi), `docs/code/village-disasters.md`, `docs/code/scene-village.md` (Kostel ve scéně), `docs/code/web-ui.md`. Vzor: `docs/superpowers/plans/2026-12-09-house-plunder.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId`.
- **Determinismus:** krok výpravy po 1 / 7 / 40 taktech = vcelku – práce na dveřích a na žebříku přičítá mužohodiny lineárně po taktech (`hoursPerTick(ctx.world.clock)`, jako sekání pilíře mostu), fronta u dveří v pevném pořadí, bez losu navíc; zásoby kostela jen ze stavu vsi a dne.
- **Nové části stavu jsou volitelné:** `ChurchTarget`, `JourneyState.churches`, `EnterTarget` / `GroupInside` druhu `church`, `PartyPresence.church`, `JourneyFight.door`, `Fighter.waiting`, `RaidLoot.waxKg` / `LootFood.waxKg`, `Church.roofBurnedDay`, události `church-plunder` a `church-fire`, záměr `smoke-out`. Chybí = dnešní chování; převod `VILLAGE_MIGRATIONS` žádný.
- **Žádné nové číslo pravidla** kromě počtu mužů u dveří (Otázka 3 – do odpovědi doporučení): dveře = brána palisády `FORTIFICATIONS.assault.manHours.cutGate.palisade` (12 mužohodin), u dveří pracuje nejvýš `FORTIFICATIONS.assault.maxMen` (4); žebřík `FORTIFICATIONS.assault.manHours.ladder` (4 h – `ladderMakeTicks`); šípy `WAR.combat.bowMinM`–`bowMaxM` (20–60 m), střelci jen muži rodu (`isArcher`); nosnost `WAR.carryKg.man` (25 kg), vozy `CARTS.loadKg`; zapálení šindele okamžité (Martin 9. 12. 2026); svíčky `CANDLES`, přijímání `WINE.communionLPerYear`, kapacita `churchCapacity`.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“): žádná doba naštípání šindele, žádné zdraví střechy, žádná doba hoření do zřícení, žádné střílení z oken kostela, žádný bonus síly obránce u dveří (výhoda úzkého vchodu je jen fronta – Otázka 3).
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice; Babylon jen z konkrétních modulů, kreslit jen při změně (`needsRender`).
- Migrace DB: žádná (stav výprav a vsí je JSON, události v `outbox`). Kdyby úloha zjistila opak – jen vygenerovat a ohlásit, nespouštět.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úloha 3 i `npm run test:slow` (víno domů – zlatý otisk vsi přepsat, jen změní-li se kvůli vínu v kostele); úlohy webu, scény a e2e i `npm run test:e2e`. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Zásady pro agenty

- **Worktree:** každá úloha ve vlastním pracovním stromu ve scratchpadu (`git worktree add <scratchpad>/church-<N> HEAD`, `node_modules` přes `cp -Rc`); hlavní strom (`/Users/martin-pracovni/Projects/Bohemia`) se nemění – ani `git add/stash/checkout`.
- **Testy:** napřed test, který selže, pak implementace (TDD); úloha končí zeleným během příkazů z Global Constraints. e2e jen sériově – čekat na volný port (`pgrep -f "[p]laywright"` s cestou binárky – paměť „Čekání na e2e port“), `E2E_PORT` a `TEST_DATABASE` vlastní pro worktree.
- **Commit jen vlastních souborů:** `git add <soubory úlohy>`, nikdy `git add -A`; zpráva česky + prázdný řádek + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Nemigrovat DB** (`npm run db:migrate` pouští koordinátor), nesahat na `bohemia` ani `bohemia_play`.
- Nejvýš ≈ 150 kroků; číst po kouscích (`grep -n`, `sed -n`), výstupy ořezávat. Odchylky od plánu zapsat pod úlohu jako „Hotovo – odchylky:“ (vzor plánu plenění).

## Review Focus

1. **Svíčky a víno nezmizí dvakrát ani nevzniknou** – vypleněný kostel shoří bez nich (`left` nulové), nevypleněný se svým podílem; podíl vína kostelů + domů = 1 (víno domů se zmenší o podíl kostelů – i pro náhodný požár) – test v Úlohách 3 a 4.
2. **Nikdo neuhoří, nikdo nezůstane uvnitř** – v taktu doručení `smoke-out` vyjdou všechny hloučky z kostela (i druhé výpravy, i uprostřed boje u dveří); do kostela bez střechy nikdo nevejde – test v Úlohách 6, 7 a 9.
3. **Vcelku = po kouscích** – dveře, žebřík, boj u dveří a vykouření po 1 / 7 / 40 taktech přes JSON dají tytéž události a týž takt zapálení – test v Úlohách 5, 7, 8 a 9.
4. **Kostel nebo ves zanikne uprostřed** (střechu zapálila jiná výprava, ves zanikla, kostel stržen) – útok skončí bez události, lidé uvnitř vyjdou – test v Úlohách 4 a 6.
5. **Starší bod a dům beze změny** – výprava bez `churches`, `BuildingTarget`, Útok na dům a boj skupin bez `door` jdou po staru; lidé v kostele nejsou cílem Útoku na skupinu, hlídky ani šelem – test v Úlohách 4, 6 a 9.

---

## Rozhodnutí plánu (návrh Clauda)

Volby, které Martin nerozhodl a které jsou technika nebo plynou z jeho řádků 31–35 a 55–64 – Úloha 1 je zapíše do `groups.md` jako „návrh Clauda“; otázky s doporučením jsou na konci plánu.

1. **Útok na kostel je nájezd na ves** (jako dům – řádek 58): Útok kliknutím na kostel cizí vsi otevře nájezd na jeho ves (v míru začne válku), kostel se plení a zapaluje až po vyhraném boji (`raided`). Lidé zavření v kostele v boji nájezdu nejsou (jsou za zavřenými dveřmi) – bojuje se s nimi jen u dveří. Dnes je klik na kostel Útok na ves.
2. **Prázdný kostel** – dveře nikdo nezavřel: první muž skupiny, který dojde ke dveřím, naráz odnese svíčky a víno (jako plenění domu – každý 25 kg u sebe, zbytek na vozy s místem, co nepoberou, shoří), pak se zapálí střecha.
3. **Jak se zapálí střecha** (řádek 55) – má-li skupina střelce (muže rodu s lukem), šípy z dostřelu na střed hlavní lodi (`arrowSpot`) hned, jak první střelec stojí v dostřelu (jako u domu); jinak jeden muž dojde k nejbližšímu dosažitelnému okraji hustého lesa, za 4 h vyrobí žebřík (jako žebřík na hradbu), donese ho ke zdi kostela a v taktu příchodu střechu zapálí (naštípání a zapálení bez doby práce – Martin 9. 12. 2026). Bez lesa na žebřík i bez střelce Útok odmítne kurzorem „Není les na žebřík a nikdo nemá luk.“.
4. **Lidé do kostela** (řádek 55) – Vejít jako do domu a lesa (pravé tlačítko s výběrem na vlastní kostel, i lidé ze vsi): jen kostel vlastní vsi se střechou; vejdou vlastní lidé, zajatci zůstanou u dveří (jako u lesa); kolik se vejde – Otázka 4. Uvnitř je nikdo nevidí ani nenapadne Útokem na skupinu (jako les – řádek 45), jedí, co nesou, nečekají (vejít je rozkaz), vyjdou rozkazem Vyjít. Správce kostel nepoužívá (volí obranu, hradiště či les – řádek 53, beze změny); NPC velitel kostely nenapadá.
5. **Dveře** (řádek 56) – kostel s lidmi uvnitř má zavřené dveře; útočníci je vyrazí prací jako bránu palisády: 12 mužohodin, nejvýš 4 muži u dveří (živí, nezranění, ne zajatci, nebojují), po taktech jako sekání pilíře mostu. Obránci za zavřenými dveřmi práci nebrání.
6. **Boj u dveří** (řádek 56) – po vyražení boj skupin s hloučky v kostele; u dveří bojuje naráz jen pár mužů (Otázka 3), ostatní čekají – nikdo na ně neútočí a oni nikoho. Padne-li, vzdá-li se či uteče muž u dveří, nastoupí další v pořadí (útočníci podle pořadí v nájezdu, obránci napřed muži rodu – jako na věž). Vzdání a zajetí jako v boji skupin (řádky 39–43). Vyhrají-li útočníci, odnesou svíčky a víno (Rozhodnutí 2) a zapálí; prohrají-li, jdou domů jako po prohraném boji skupin.
7. **Dveře, nebo rovnou střecha** – Otázka 2; do odpovědi: Útok kliknutím na střechu kostela = rovnou zapálit, na zeď či dveře = vyrazit dveře, boj u dveří, kořist a pak zapálit (`ChurchTarget.way`). Prázdný kostel vždy napřed kořist.
8. **Hořící střecha** (řádky 35 a 56) – v taktu zapálení si výprava útočníka zapíše skupiny v kostele (`JourneyChurch.defenders`) a pošle jim záměr `smoke-out`; jejich hloučky vyjdou dveřmi (jako Vyjít) v taktu doručení – nikdo neuhoří (oheň sám nikoho nezabije). Útok skupiny pak přejde na ty, kdo vyšli: ozbrojení se brání, neozbrojení se vzdají hned po dostižení (řádek 43). Svíčky a víno shoří se střechou.
9. **Požár kostela ve vsi** (řádek 34) – `church-fire` následující den: střecha se zřítí vždy (Martin: „dokud se nezřítí“; hašení chrání jen domy), svíčky a víno kostela shoří (vypleněný bez nich), oheň přeskočí na domy podle vzdálenosti od obrysu kostela jako z hořícího domu (`jumpChance`, hašení domů jako dnes). Náhodný požár kostel nebere (beze změny). Kostel bez střechy – Otázka 5.
10. **Kořist vosku** – `RaidLoot.waxKg` a `LootFood.waxKg`: váží v nosnosti, nejí se (`eatOnRoad` ho přeskočí), doma přibude do `wares.waxKg` (`campaign-return`). Víno je v kořisti už dnes (`wineL`).
11. **Kamenný most** (řádek 57) – Útok na kamenný most odmítne kurzorem „Kamenný most zničit nejde.“ (dnes „Kamenný most přesekat nejde.“); doména beze změny.
12. **Vyhořelý kostel** – Útok na kostel bez střechy odmítne „Kostel už vyhořel.“; Vejít do něj „Kostel nestojí.“ (jako u domu).

---

## Soubory

| Soubor                                                                                        | Odpovědnost                                                      |
| --------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `packages/game/src/domain/village/core/church-stores.ts` (nový)                               | `churchStock`, `churchWineShare` – svíčky a víno kostela         |
| `packages/game/src/domain/village/disasters/church-fire.ts` (nový)                            | `igniteChurch`, `applyChurchPlunder` – požár a vyplenění kostela |
| `packages/game/src/domain/village/core/house-stores.ts`, `disasters/fire.ts`                  | víno domů bez podílu kostelů, přeskok ohně z kostela             |
| `packages/game/src/domain/village/people/church-life.ts`, `wares/candles.ts`, `wine-drink.ts` | kostel bez střechy neslouží                                      |
| `packages/game/src/domain/war/journey-types.ts`                                               | `ChurchTarget`, `JourneyChurch`, `JourneyLadder`, `GroupInside`… |
| `packages/game/src/domain/war/journey-church.ts` (nový)                                       | krok Útoku na kostel: nájezd → kořist → zapálení → vykouření     |
| `packages/game/src/domain/war/journey-church-ladder.ts` (nový)                                | žebřík z lesa na střechu                                         |
| `packages/game/src/domain/war/journey-church-door.ts` (nový)                                  | vyražení dveří                                                   |
| `packages/game/src/domain/war/church-door-fight.ts` (nový), `battle.ts`, `journey-fight.ts`   | fronta u dveří v boji skupin                                     |
| `packages/game/src/domain/war/journey-inside.ts`, `journey-parties.ts`                        | Vejít do kostela, Vyjít, vykouření                               |
| `packages/game/src/application/expedition.ts`, `journey-view.ts`, `expedition-view.ts`        | příkazy a důvody, pohled                                         |
| `apps/web/lib/scene/journey-orders.ts`, `components/game/hud/selection/church.tsx`            | Útok na střechu / dveře, Vejít, panel kostela                    |
| `apps/web/lib/scene/church-renderer.ts`, `church-fire.ts` (nový), `journey-riders.ts`         | vyhořelý kostel, plameny, žebřík, muži u dveří                   |
| `apps/web/e2e/church-attack.spec.ts` (nový)                                                   | e2e (projekt `worker`)                                           |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/groups.md` – nová sekce „Útok na kostel – rozhodnutí plánu“ za „Útok na dům – rozhodnutí plánu“; řádek 33 (kamenné stavby) odkáže na 55–57
- Modify: `docs/design/churches.md` – nová sekce „Kostel ve válce“ (kořist, požár, kostel bez střechy)
- Modify: `docs/design/war.md` – Kořist (svíčky a víno z kostela); `docs/design/disasters.md` – Požár (kostel); `docs/design/bridges.md` – Zničení ve válce (text kurzoru)

- [x] **Step 1:** Do `groups.md` zapsat Rozhodnutí plánu 1–12 jako „návrh Clauda“ s odkazem na tento plán; Otázky 1, 2, 4 a 5 jako „návrh Clauda (10. 12. 2026)“ podle doporučení, Otázku 3 jako „čeká na Martina“ s doporučením.
- [x] **Step 2:** `churches.md` – Kostel ve válce (řádky 55–56, Rozhodnutí 2, 8, 9, 12; Otázky 1 a 5); `war.md` – Kořist: svíčky a víno z kostela, vosk v nosnosti; `disasters.md` – Požár: zapálený kostel (střecha se zřítí, přeskok na domy, náhodný požár kostel nebere); `bridges.md` – „Kamenný most zničit nejde.“.
- [x] **Step 3:** `npx prettier --write docs/design/groups.md docs/design/churches.md docs/design/war.md docs/design/disasters.md docs/design/bridges.md && npm run check:docs` – bez chyb.
- [x] **Step 4:** Commit `docs(design): útok na kostel – rozhodnutí plánu`.

Hotovo (commit 9001c9ea8). Odchylky: v `groups.md` navíc Doplnění při 31–35 (kamenné stavby
odkazují na body 55–57, šindel kostela se zapálí hned) a ve `war.md` i odstavec Most a povodeň
v Opevnění (kamenný most zničit nejde – řádek 57). Otázky 1, 2, 4 a 5 jsou v `groups.md` jako
druhý číslovaný seznam pod Rozhodnutími 1–12.

---

### Úloha 2: Kamenný most – důvod u kurzoru

**Files:**

- Modify: `packages/game/src/application/expedition.ts:1234-1254` (`verifyBridge` – text), komentáře `domain/war/journey-bridge.ts:28`, `apps/web/lib/village-view-chronicle.ts:514`, `docs/code/journey.md` (Útok skupiny na most)
- Test: `packages/game/src/application/__tests__/expedition-bridge.test.ts:164`, `domain/war/__tests__/journey-bridge.test.ts:188` (název)

- [x] **Step 1: Test** – `kamenný most zničit nejde`: Útok na kamenný most → `{ ok: false, reason: 'no-target', text: 'Kamenný most zničit nejde.' }`.
- [x] **Step 2:** FAIL → **Step 3:** změnit text v `verifyBridge` → **Step 4:** PASS.
- [x] **Step 5:** Commit `fix(game): kamenný most zničit nejde – text kurzoru`.

Hotovo (commit a342a2558). Odchylky: navíc `docs/code/village-bridges.md` (Útok na most) a komentář
v `journey-bridge.test.ts`; web jen komentář, e2e se nepouštělo.

---

### Úloha 3: Ves – svíčky a víno v kostele, vyplenění a požár kostela

**Files:**

- Create: `packages/game/src/domain/village/core/church-stores.ts`, `packages/game/src/domain/village/disasters/church-fire.ts`
- Modify: `village/core/house-stores.ts` (`houseShares` – víno × (1 − `churchWineShare`)), `village/types/types-masonry.ts` (`Church.roofBurnedDay?: number`), `village/people/church-life.ts` (`churchCoverage`, `priestDay`, `buryAtChurch` – jen kostel se střechou), `village/wares/candles.ts` (`hasPriest` → i střecha), `village/people/wine-drink.ts` (`communionTodayL` – jen se střechou), `village/disasters/fire.ts` (export přeskoku ze zdroje s obrysem – `spreadFrom(state, day, footprint, seed)`), `village/core/inbox.ts` + typy událostí, `war/raid-apply.ts` (`RaidLoot.waxKg?`) a příjem `campaign-return` (`waxKg` → `wares.waxKg`), kronika (`house-plundered` vzor – nové `church-plundered`, `church-burned`)
- Test: `village/core/__tests__/church-stores.test.ts`, `village/disasters/__tests__/church-fire.test.ts`

**Interfaces:**

```ts
export interface ChurchStock { waxKg: number; wineL: number }
/** Svíčky a víno kostela ke dni (Otázka 1): vosk vsi × svíčky kostela ÷ všechny svíčky vsi (`waxNeedKg`), víno vsi × přijímání kostela ÷ (přijímání + pití). Bez kněze či bez střechy – nuly. */
export function churchStock(state: VillageState, day: number, churchId: number): ChurchStock;
/** Podíl vína vsi ve všech kostelech (0–1). */
export function churchWineShare(state: VillageState, day: number): number;
export function churchRoofed(church: Church): boolean;
export function applyChurchPlunder(state: VillageState, day: number, body: ChurchPlunder): ChronicleEvent[];
/** `church-fire`: `roofBurnedDay`, svíčky a víno (s `left` jen left) ubudou, přeskok na domy. Idempotentní pro týž den a kostel. */
export function igniteChurch(state: VillageState, day: number, churchId: number, left?: ChurchStock): ChronicleEvent[];
// události schránky
| { kind: 'church-plunder'; journeyId: string; churchId: number; waxKg: number; wineL: number }
| { kind: 'church-fire'; journeyId: string; churchId: number; left?: ChurchStock }
```

- [x] **Step 1: Testy** – `svíčky podle spotřeby` (kostel s knězem 2 kg ročně, dvorec 1 kg, ves má 3 kg vosku → v kostele 2 kg; bazilika 4 kg); `víno podle přijímání` (10 l ročně proti pití rodu → podíl přijímání ÷ (přijímání + pití)); `víno domů + kostelů = víno vsi` (součet 1 pro každou ves s kostelem i bez); `kostel bez kněze – nic`; `church-plunder` – ves přijde o vosk a víno (nejvýš co má), kronika „Nepřítel vyplenil kostel.“; `church-fire` – `roofBurnedDay`, svíčky a víno kostela ubudou, s `left` jen left, dům do 6 m chytne losem jako u `spreadFire`, druhá událost téhož dne nic, kronika „Nepřítel zapálil kostel.“; `kostel bez střechy neslouží` – `churchCoverage` 0, svíčky nepálí, přijímání 0, pohřeb po staru na starém hřbitově; `vosk z kořisti doma` – `campaign-return` s `waxKg` přidá do `wares.waxKg`.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS, `npm run test:slow`.
- [x] **Step 5:** `docs/code/village-masonry.md` (Kostel ve vsi – bez střechy), `village-disasters.md` (požár kostela), commit `feat(game): ves – svíčky a víno v kostele, vyplenění a požár kostela`.

Hotovo (commit 9b49dbed9) – odchylky:

- **`churchRoofed` a nové `churchServes`** (střecha a živý kněz) jsou v `village/buildings/church-roof.ts`,
  ne v `church-stores.ts` – čtou je svíčky (`candles.ts`), přijímání a church-life a `church-stores.ts`
  svíčky a přijímání sám čte (bez kruhu importů). Přijímání bez střechy hlídá `communionChurches`
  v `trade/wine-need.ts` – `communionTodayL` i roční potřeba vína pro trh. `candles.ts` exportuje
  `churchCandleKgPerYear` (svíčky jednoho kostela).
- **`spreadFrom(state, day, footprint, seed)`** – přeskok z obrysu kostela bez zeleně na spojnici
  a bez hašení (schránka nemá vrstvu překážek); domy, které chytly, dostanou `igniteDwelling` a hoří
  týž den ve `fireDay` (další šíření, hašení a zásoby domu jako dnes) – kronika `fire` s `arson`
  („Nepřítel zapálil dům.“). Upozornění „Nepřítel zapálil kostel“ (druh `arson`) navíc.
- **`ChurchPlunder`** bez `leader`; `church-plundered` se neslučuje (plenění kostela je naráz).
- **Vosk z kořisti** – `RaidLoot.waxKg` (typ je v `types-chronicle.ts`), `sumLoot` a `addLoot`
  (`addGood('wax')`); `lootTotals` beze změny – nosnost a jedení vosku na cestě patří do Úlohy 4.
- **Kněz** – do vyhořelého kostela nový nepřijde (`priestDay`), kněz, který v něm je, zůstává.
- **NPC rod** – vyhořelý kostel nepočítá do pokrytí, takže při pokrytí pod
  `CHURCH.npc.coverageBelow` začne stavět další kostel (jako dnes po smrti kněze); opravu střechy NPC
  řeší až Úloha 13.
- Zlaté otisky vsí (`village-golden`, `-long`) beze změny (ves bez sloužícího kostela má víno domů
  × 1).

---

### Úloha 4: Útok na kostel – cíl, nájezd, kořist a zápalné šípy

**Files:**

- Create: `packages/game/src/domain/war/journey-church.ts`
- Modify: `war/journey-types.ts` (`ChurchTarget`, `FightTarget`, `JourneyChurch`, `JourneyState.churches?`, `LootFood.waxKg?`), `war/journey-fight.ts` (`fightTick` – cíl `church` → `approachChurch`), `war/journey-raid.ts` (`finishRaid` – `raided` i u `ChurchTarget`), `war/journey-plunder.ts` (`loadFood` nese i vosk), `war/journey-food.ts` (vosk se nejí), `application/expedition.ts` (`verifyChurch`; `ExpeditionCommand` `attack` s cílem `{ villageId, churchId, way }`)
- Test: `war/__tests__/journey-church.test.ts`, `application/__tests__/expedition-church.test.ts`

**Interfaces:**

```ts
export interface ChurchTarget {
  kind: 'church';
  villageId: string;
  churchId: number;
  houseId: string;
  cell: GridCell;
  /** Dveře kostela (`churchDoor`). */
  pos: Pos;
  /** Střed hlavní lodi – cíl šípů a žebříku. */
  roof: Pos;
  /** Otázka 2: `door` – napřed dveře a kořist, `roof` – rovnou zapálit. */
  way: 'door' | 'roof';
  name?: string;
  raided?: true;
}
export interface JourneyChurch {
  villageId: string;
  churchId: number;
  doorManHours?: number; // Úloha 8
  doorBroken?: true; // Úloha 8
  plundered?: true;
  ladder?: JourneyLadder; // Úloha 5
  litDay?: number;
  arrows?: true;
  defenders?: PartyTarget[]; // Úloha 7
}
export function approachChurch(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void;
/** Muži a vozy hloučků `groups` u dveří naloží svíčky a víno (`churchStock`); vrátí, co zůstalo. */
export function plunderChurch(
  s: JourneyState,
  t: ChurchTarget,
  groups: readonly number[],
  ctx: TickContext,
  out: TickOut,
): ChurchStock;
export function lightChurch(
  s: JourneyState,
  t: ChurchTarget,
  out: TickOut,
  left: ChurchStock,
  how: 'arrows' | 'ladder',
): void;
```

Pole `JourneyChurch` s poznámkou „Úloha N“ přidá až ta úloha (Úloha 4 je nezakládá).

- [x] **Step 1: Testy** – `Útok na kostel otevře nájezd na ves` (jako dům, válka prvním útokem, cíl zůstává kostel); `po vyhraném boji prázdný kostel: muž u dveří naráz odnese svíčky a víno` (25 kg u sebe, zbytek vozy, `church-plunder`, `JourneyState.lootFood` s `waxKg` a `wineL`); `pak střelec v dostřelu zapálí` (`church-fire` s `left` – po plenění nulové, bez kořisti celé zásoby kostela; `churches[].litDay`, `arrows`, útok skončí); `bez střelce útok zatím skončí` (Úloha 5 to nahradí žebříkem); `kostel vyhořel / ves zanikla / kostel nestojí → útok skončí bez události`; `vcelku = po kouscích`; `starší bod bez churches a Útok na dům beze změny`; use-case – `verifyChurch` (cizí ves – cíl s `roof` = střed lodi a `pos` = dveře; vyhořelý → `no-target` „Kostel už vyhořel.“; bez střelce zatím `no-target` „Není les na žebřík a nikdo nemá luk.“; mír jen s `force` jako ves).
- [x] **Step 2:** FAIL → **Step 3:** implementace (`approachChurch` podle `approachBuilding`; šípy přes `arrowStep` nad `t.roof`, pokud je dnes vázaný na `BuildingTarget`, zobecnit na bod) → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (nová sekce „Útok skupiny na kostel“), commit `feat(game): útok na kostel – nájezd, svíčky a víno, zápalné šípy`.

Hotovo (commit cd95dcb45) – odchylky:

- **`JourneyChurch.left`** navíc – co v kostele po plenění zůstalo (nepobrali); šípy střechu zapálí
  až v pozdějším taktu, kdy ves už plenění odečetla a `churchStock` by dal nový díl zbylého vosku
  a vína – `church-fire.left` je proto zapsaný zbytek z plenění (Review Focus 1).
- **`loadGoods`** (`journey-plunder.ts`) – `loadFood` zobecněný na libovolné druhy kořisti (svíčky
  a víno kostela – `ChurchStock`), `loadFood` ho volá; `arrowStep` bere cíl jako bod
  (`Pick<BuildingTarget, 'cell' | 'pos'>` – střed lodi `roof`).
- **Vosk se nejí** – `edibleLootKg` (`journey-raid.ts` – díl jídla ve skladbě `lootFood`) v `eatOnRoad`
  i `eatCartLoot`, `spendLoot` vosk nechá; `lootHome` pošle domů i `waxKg`; útočníci, kteří se
  v nájezdu vzdali, odejdou i s dílem vosku (`dropLoot` – celá skladba poměrně).
- **Bez střelce** útok kostel vyplení a pak zatím skončí (žebřík – Úloha 5); kostel bez kněze nic
  nedrží – zapíše se vyplenění s nulovým `left`, žádné `church-plunder`.
- `way` se zatím jen nese – dokud nikdo nesmí do kostela, je každý kostel prázdný a napřed se plení
  (Rozhodnutí plánu 7).
- Kostel jako dům i ve `threatContext` a `journeyAlarmStep` (varování – ves je napadená),
  `groupApproaching` (návrat z útočiště) a `attackPeople` (všichni vybraní jdou).
- Web až Úloha 11 (klik na kostel je dál Útok na ves); e2e se nepouštělo.

---

### Úloha 5: Žebřík na střechu

**Files:**

- Create: `packages/game/src/domain/war/journey-church-ladder.ts`
- Modify: `war/journey-church.ts` (bez střelce → `ladderStep`), `war/journey-types.ts` (`JourneyLadder`), `application/expedition.ts` (`verifyChurch` – odmítne jen bez lesa i luku)
- Test: `war/__tests__/journey-church-ladder.test.ts`, `application/__tests__/expedition-church.test.ts`

**Interfaces:**

```ts
export interface JourneyLadder {
  groupId: number;
  phase: 'fetch' | 'make' | 'carry';
  /** Okraj hustého lesa (`nearestReachableForest`). */
  forest: Pos;
  /** Zbývá taktů výroby (`ladderMakeTicks`); jen ve fázi `make`. */
  ticksLeft?: number;
}
/** `lit` – nosič stojí se žebříkem u zdi kostela (střecha chytne); `going` – jde či vyrábí; `none` – les není dosažitelný nebo nikdo schopný. */
export function ladderStep(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  grid: MarchGrid,
  hoursPerTick: number,
): 'lit' | 'going' | 'none';
```

- [x] **Step 1: Testy** – `bez střelce hlouček dojde k lesu, za 4 h vyrobí žebřík, donese ho ke kostelu a v taktu příchodu střecha chytne` (`church-fire`, `how: 'ladder'`); `se střelcem šípy, žebřík se nedělá`; `bez lesa a bez střelce útok skončí`; `kostel za řekou bez brodu – žebřík ne (jen šípy)`; `napadená skupina (engaged) nevyrábí ani nenese`; `nosič padne – žebřík nese další muž hloučku`; `vcelku = po kouscích 1 / 7 / 40`; use-case – bez lesa i luku `no-target` „Není les na žebřík a nikdo nemá luk.“, s lesem bez luku ok.
- [x] **Step 2:** FAIL → **Step 3:** implementace (výroba jako v `ladders.ts` – `ladderMakeTicks(hoursPerTick)`) → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Útok skupiny na kostel – žebřík), commit `feat(game): střechu kostela zapálí muž po žebříku z lesa`.

Hotovo (commit c632ffe35) – odchylky:

- **Kde nosič zapálí** – „u zdi kostela“ jsou dveře do `WAR.burn.reachM` (jako plenění); střecha chytne
  v taktu, kdy k nim nosič došel na dosah (ještě před zastavením – hlouček tak nesplyne s hloučky,
  které u dveří stojí). U lesa vyrábí hlouček, který došel a stojí do `WAR.burn.reachM` od okraje;
  první takt u lesa se počítá (výroba trvá právě `ladderMakeTicks` taktů).
- **Kdo jde** – hlouček na mapě cíle se schopným mužem (`plunderersIn`), který dojde ke dveřím
  i k lesu, z nich ten s lesem nejblíž. Nezbude-li v hloučku nosiče nikdo schopný (nebo zmizí
  z mapy), žebřík zůstane ležet a vybere se hlouček znovu (od lesa). Napadená skupina stojí už
  v `approachChurch`. Záznam `ladder` zůstává i po zapálení (pohled – Úloha 10).
- **Žebřík i bez místa střelby** – `ladderStep` běží, kdykoli `arrowStep` vrátí `none` (střelec bez
  místa, odkud by dostřelil).
- **Důvod u kurzoru** – bez luku a ke dveřím kostela se nedá dojít `arrowRefusal(…, 'Kostel')`
  („Kostel je za vodou a nikdo nemá luk.“, za hradbou obdobně – jako u domu; „Není les na žebřík“
  by tam neplatilo); „Není les na žebřík a nikdo nemá luk.“ jen bez dosažitelného lesa.
  `arrowRefusal` dostal parametr `what` (`'Dům'` výchozí).
- **Fixtury** – společné části testů kostela jsou v `war/__tests__/church-fixtures.ts`
  (`journey-church.test.ts` je importuje; mapa s lesem `FOREST_MAP`).

---

### Úloha 6: Lidé do kostela – Vejít a Vyjít

**Files:**

- Modify: `war/journey-types.ts` (`EnterTarget`, `GroupInside` druhu `church`), `war/journey-inside.ts` (`settleInside` – vejít do kostela, kapacita, zajatci u dveří; kostel nestojí či bez střechy → vyjdou), `war/journey-parties.ts` (`enterChurch`), `war/campaign-tick.ts` + `application/party-presence.ts` (`PartyPresence.church`; `presencesIn`, hlídky, šelmy a objevování je vynechají jako les), `application/expedition.ts` (`verifyChurchEnter`, `isChurch`)
- Test: `war/__tests__/journey-inside.test.ts`, `application/__tests__/expedition-attack.test.ts`, `application/__tests__/party-presence.test.ts`

**Interfaces:**

```ts
| { kind: 'church'; villageId: string; churchId: number } // EnterTarget
| { kind: 'church'; villageId: string; churchId: number; door: Pos; enteredTick: number } // GroupInside
// PartyPresence: hlouček v kostele – fakta jen pro Útok na kostel (dveře, boj u dveří, vykouření)
church?: { villageId: string; churchId: number };
/** Hloučky výprav v kostele `churchId` vsi `villageId` z faktů mapy. */
export function churchGroupsIn(presences: readonly PartyPresence[], villageId: string, churchId: number): PartyPresence[];
```

- [x] **Step 1: Testy** – `vejít do kostela` (členové i lidé ze vsi jdou ke dveřím – `churchDoor` – a vejdou; zajatci zůstanou u dveří); `kolik se vejde` (Otázka 4 – nad `churchCapacity` zůstanou stát u dveří; rotunda 44); `cizí kostel, staveniště, vyhořelý → no-church „Kostel nestojí.“`; `uvnitř je nikdo nevidí ani nenapadne` (Útok na skupinu, Stráž, šelmy, objevování), `fakta church pro útočníka`; `jedí, co nesou, nečekají`; `Vyjít`; `kostel zanikl či vyhořel → vyjdou na dveře`; `vcelku = po kouscích`.
- [x] **Step 2:** FAIL → **Step 3:** implementace podle domu a lesa → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Budova – dům, les a kostel), commit `feat(game): lidé se smí zavřít do kostela`.

Hotovo (commit b5438a285) – odchylky:

- **Testy** v novém `war/__tests__/journey-church-inside.test.ts` (ne v dlouhém `journey-inside.test.ts`),
  use-case v `expedition-church.test.ts` (fixtury kostela) místo `expedition-attack.test.ts`.
- **Fakta** – `presencesIn` dá hloučky v kostele zvlášť s `church` (za každý kostel jedna položka na
  dveřích). `churchGroupsIn` a `outsidePresences` jsou v doméně (`journey-inside.ts`, export z
  `domain/war` – Úloha 7 je čte z kroku výpravy); `outsidePresences` vynechá lidi v kostele v
  `presencesOn` (`journey-fight.ts` – Útok na skupinu, Stráž), v `enemyOn` (`journey-hide.ts` –
  návrat ukrytých a obránců mostu) a v ověření Útoku na skupinu (`verifyAttack`). Varování,
  objevování, šelmy a návštěvníci mapy je vynechají obecně (`inside`).
- **Kolik se vejde** (`churchOccupants`) – lidé této výpravy v kostele a lidé jiných výprav z faktů
  mapy; vejdou v pořadí výpravy. Kdo nevejde (zajatci, lidé nad kapacitu, kusy dobytka), stojí, kde
  hlouček stál, v nové stojící skupině (čekání od vejití); nevejde-li z hloučku nikdo a skupina má jiné
  hloučky, dostane hlouček vlastní skupinu – čekání venku tak nevyvede ty uvnitř. Dobytek do kostela
  nejde (návrh Clauda – „vejdou vlastní lidé“).
- **Kostel stojí** (`churchDoorOf`) – kostel ve stavu vsi se střechou, ves nezanikla; dveře
  `churchDoor`. `verifyChurchEnter` bez dosažitelnosti (jako dům), bez výpravy ves výběru.
- **Web** – jen `no-church` → „Kostel nestojí.“ (`CHURCH_GONE` v `apps/web/lib/journey-view.ts`, úplný
  switch); parsování příkazu (`expedition-input.ts`), pravé tlačítko a panel – Úloha 11.
- **Útok na kostel** lidi uvnitř zatím přehlíží (plení a zapálí jako prázdný kostel) – vyjdou, až
  kostel vyhoří (`roofBurnedDay` → `settleInside`); vykouření Úloha 7.
- `test:slow` se nepouštěl – změna nesahá na pravidla vsi, krajinu ani kostru světa (zlaté otisky
  beze změny); e2e až Úloha 14.

---

### Úloha 7: Hořící střecha vyžene lidi ven

**Files:**

- Modify: `war/journey-church.ts` (kostel s lidmi uvnitř – fakta `churchGroupsIn` – zatím rovnou zapálí, dveře podle `way` přidá Úloha 8; `lightChurch` zapíše `defenders` z `churchGroupsIn` a pošle `TickOut.fightCommands` `smoke-out`; po zapálení útok přejde na první skupinu z `defenders`, která stojí venku – `openFight`; nikdo uvnitř – `endAttack`), `war/campaign-types.ts` (`FightCommand` `{ kind: 'smoke-out'; villageId: string; churchId: number }`), aplikace záměrů výpravy obránce (`smokeOut` → `exitGroups` všech hloučků v kostele)
- Test: `war/__tests__/journey-church.test.ts`, `application/__tests__/step-journeys-church.test.ts`

**Interfaces:**

```ts
/** Obránce: všechny hloučky výpravy v kostele vyjdou dveřmi v tomto taktu (jako Vyjít). */
export function smokeOut(
  s: JourneyState,
  villageId: string,
  churchId: number,
  ctx: TickContext,
  out: TickOut,
): void;
```

- [x] **Step 1: Testy** – `střecha chytne → útočník pošle smoke-out skupinám v kostele`; `v taktu doručení všichni vyjdou dveřmi, nikdo nezemře` (i hloučky druhé výpravy); `útok přejde na ně – neozbrojení se po dostižení vzdají, ozbrojení bojují`; `svíčky a víno shoří` (`left` = celé zásoby kostela); `doručení přes worker` (dvě výpravy, `step-journeys`); `vcelku = po kouscích`; `starší bod bez záměru`.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Útok skupiny na kostel – vykouření), commit `feat(game): hořící střecha kostela vyžene lidi ven`.

Hotovo (commit 35f9b0700) – odchylky:

- **Kostel s lidmi se nevyplení** – lidé jiných výprav v kostele podle faktů (`defendersIn` nad
  `churchGroupsIn`, vlastní výprava se nepočítá) = zavřené dveře: plenění se přeskočí a střecha se
  rovnou zapálí (šípy i žebřík), `left` = celé zásoby kostela. Prázdný kostel jako dřív.
- **`smokeOut`** je v `journey-inside.ts` (vedle `exitGroups`, volá `leave` jen pro hloučky v tom
  kostele); `smoke-out` je nový druh `JourneyCommand` (jen od hráče výpravy – doručení, z webu nejde)
  a `FightCommand`. Kdo do kostela teprve jde (`entering`), dojde ke dveřím a zůstane venku (do
  hořícího kostela nikdo nevejde – Review Focus 2).
- **`lightChurch`** má 6. parametr `inside` (cíle `PartyTarget`); `smoke-out` jde každé výpravě jednou
  s taktem zapálení. Po zapálení kostela s lidmi útok neskončí – `afterFire` hledá první skupinu
  z `defenders` venku a předá ji `approach` (`journey-fight.ts` – nově exportovaný) v tomtéž taktu;
  vzdání a boj jsou beze změny z boje skupin (`yield.ts`). Ještě uvnitř – čeká; nikde – útok skončí.
- **Testy** v novém `war/__tests__/journey-church-smoke.test.ts` (ne v `journey-church.test.ts`);
  `church-fixtures.ts` – `Run.commands` (záměry jiným výpravám), `ofKind` / `bodiesOf` berou
  `Pick<Run, 'events'>`. Worker `application/__tests__/step-journeys-church.test.ts`.

---

### Úloha 8: Dveře – vyrazit jako bránu palisády

**Files:**

- Create: `packages/game/src/domain/war/journey-church-door.ts`
- Modify: `war/journey-church.ts` (kostel s lidmi: `way: 'door'` → dveře, `way: 'roof'` → rovnou zapálit), `war/journey-types.ts` (`JourneyChurch.doorManHours`, `doorBroken`)
- Test: `war/__tests__/journey-church-door.test.ts`

**Interfaces:**

```ts
/** Muži u dveří (nejvýš `FORTIFICATIONS.assault.maxMen`, živí, nezranění, ne zajatci) přidají mužohodiny; true = vyražené (`cutGate.palisade`). */
export function doorStep(
  s: JourneyState,
  own: readonly JourneyGroup[],
  t: ChurchTarget,
  job: JourneyChurch,
  hoursPerTick: number,
): boolean;
```

- [x] **Step 1: Testy** – `4 muži vyrazí dveře za 3 h` (12 mužohodin); `6 mužů také za 3 h`; `1 muž za 12 h`; `prázdný kostel – dveře se nevyrážejí`; `way roof – rovnou zapálit a vykouřit`; `napadená skupina nepracuje`; `lidé odejdou z kostela během práce – kořist a zapálení`; `vcelku = po kouscích`.
- [x] **Step 2:** FAIL → **Step 3:** implementace podle `cut` v `journey-bridge.ts` → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Útok skupiny na kostel – dveře), commit `feat(game): dveře kostela útočníci vyrazí jako bránu palisády`.

Hotovo (commit 806d55919) – odchylky:

- **Přiblížení ke dveřím** je v `breakDoor` (`journey-church.ts` – `menAtSite`, `WAR.burn.reachM` jako
  plenění); `doorStep` jen spočte muže u dveří (`plunderersIn` – živí, nezranění, ne zajatci, nejvýš
  `maxMen`) a přidá mužohodiny. Záznam `churches` vznikne, až u dveří někdo stojí; `doorManHours`
  zůstane i po vyražení (pohled – Úloha 10).
- **Po vyražení do Úlohy 9** – lidé pořád uvnitř: útočníci u vyražených dveří stojí (žádná událost,
  žádná kořist). Odejdou-li lidé z kostela (během práce i po vyražení), kostel je prázdný – plení se
  a zapálí jako prázdný, rozdělané dveře zůstanou v záznamu.
- **Dveře za vodou** – lidé uvnitř, `way: 'door'`, ale ke dveřím se nedá dojít: střecha se rovnou
  zapálí šípy a vykouří (jako u prázdného kostela za vodou).
- **Testy Úlohy 7** (`journey-church-smoke.test.ts`, `step-journeys-church.test.ts`) útočí na střechu
  (`ROOF` – `way: 'roof'`); fakta skupin v kostele (`party`, `presence`, `withFacts`, `KNEZICE`,
  `IN_CHURCH`) jsou v `church-fixtures.ts`. Navíc testy `ranění a padlí nepracují`,
  `z dálky napřed dojdou`, `dveře za vodou` a `po vyražení – kořist a zapálení`.
- `test:slow` se nepouštěl – změna nesahá na pravidla vsi, krajinu ani kostru světa (cesta jen
  s `ChurchTarget` a lidmi v kostele, zlaté otisky beze změny); e2e až Úloha 14.

---

### Úloha 9: Boj u dveří

**Files:**

- Create: `packages/game/src/domain/war/church-door-fight.ts`
- Modify: `war/battle.ts` (`Fighter.waiting?: true` – `canAttack`, pohyb a střelba ho vynechají), `war/journey-fight.ts` (`openFight` s `door` – obránci = hloučky v kostele, `battleStep` volá `doorQueue` před `battleTick`; vykouření – `door` zmizí), `war/journey-types.ts` (`JourneyFight.door?`), `war/rules-war.ts` (`WAR.churchDoor` – Otázka 3)
- Test: `war/__tests__/church-door-fight.test.ts`

**Interfaces:**

```ts
export interface DoorSeat {
  villageId: string;
  churchId: number;
  at: Pos;
  out: Pos;
}
/** Před taktem: u dveří nejvýš `WAR.churchDoor.attackers` útočníků a `.defenders` obránců na nohou (do odpovědi 1 a `FORTIFICATIONS.defense.gateMen` = 2), ostatní `waiting` v pořadí. */
export function doorQueue(b: BattleState, door: DoorSeat): void;
```

- [x] **Step 1: Testy** – `u dveří bojuje 1 útočník proti 2 obráncům, ostatní čekají a nikdo na ně neútočí`; `padlý, vzdaný či utíkající nahradí další v pořadí (obránci napřed muži rodu)`; `20 útočníků proti 4 obráncům – v žádném taktu víc než 1 a 2 u dveří`; `obránci padnou či se vzdají → kořist a zapálení`; `útočníci prohrají → domů`; `jiná skupina zapálí střechu během boje → fronta zmizí, zbytek vyjde a bojuje venku`; `vcelku = po kouscích přes JSON`; `boj skupin bez door beze změny`.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Útok a boj skupin – boj u dveří), `docs/code/war.md` (`Fighter.waiting`), commit `feat(game): boj u úzkých dveří kostela`.

Hotovo (commit dff86ecd1) – odchylky:

- **`doorQueue(b)` bez dveří** – pořadí fronty místo dveří nepotřebuje; `DoorSeat` (v
  `journey-types.ts`) je `{ villageId, churchId, at }` bez `out` – nikoho nepřesouvá, útočníci čekají,
  kde stojí, obránci na dveřích. Fronta: z bojovníků na nohou (`inFight`) u dveří první
  `WAR.churchDoor.attackers` (1) útočníci v pořadí boje a první `gateMen` (2) obránci – muži rodu
  napřed; nastoupí se v dalším taktu.
- **Čekající navíc** – kromě pohybu, úderu, střelby a `canAttack` ho nezasáhne ani šíp
  (`shotCandidates`) a nevzdá se ani k vzdání nikoho nepřiměje (`yieldsNow`) – jinak by se neozbrojení
  čekající za dveřmi vzdali útočníkovi, který u dveří bojuje.
- **Otevření** – `openDoorFight` (`journey-fight.ts`; `openFight` rozdělen na `targetDefenders`,
  `joinOwnFight`, `newFight` beze změny chování) z `fightAtDoor` (`journey-church.ts`): boj s první
  skupinou v kostele, další až po vyhraném boji (nový boj u týchž dveří); bojuje-li skupina v boji jiné
  výpravy, útočníci u dveří čekají. `p.attack` zůstává kostel.
- **Poražení u dveří** – nové volitelné `JourneyChurch.beaten` (`beatAtDoor` v `endFight`): kostel se
  pak plení a zapálí, i když podle faktů v něm někdo zůstal (ranění, fakta zatím starší) – ten dostane
  `smoke-out` a útok po zapálení počká, až vyjde (Úloha 7). Nikdo z lidí v kostele nemůže bojovat
  (ranění) – poražená bez boje; útočníci bez nikoho k boji – útok skončí.
- **Zajetí u dveří** – `seizeYielded` hledá dvorec cíle i ve faktech kostela (`allPresencesOn`),
  jinak by se vzdaní za dveřmi nezajali.
- **Vykouření uprostřed boje** – `doorHeld` podle faktů (skupina cíle už není v kostele) → `leaveDoor`;
  boj pak končí jako boj skupin (`nextTarget` / `endAttack`), kostel tahle skupina neplení.
- `test:slow` se nepouštěl celý – změna je jen v boji (`waiting` nastaví jen boj u dveří); zlatý
  otisk vsi (`village-golden-long`) beze změny. e2e až Úloha 14.

---

### Úloha 10: Pohled – kostel v útoku a lidé v kostele

**Files:**

- Modify: `application/journey-view.ts`, `application/expedition-view.ts` (`ExpeditionView.churches` – kostel s lidmi hráče: ves, kostel, dveře, počet; `PartyView.groups[].church`), `war/journey-church.ts` (`churchWorkAt(s, g)` jako `buildingBurnAt`), `apps/web/lib/church-view.ts` (`SceneChurch.roofBurned`), `apps/web/lib/village-view-chronicle.ts` (kronika kostela)
- Test: `application/__tests__/expedition-view.test.ts`, `journey-view.test.ts`, `apps/web/lib/__tests__/church-view.test.ts`

**Interfaces:**

```ts
export function churchWorkAt(
  s: JourneyState,
  g: JourneyGroup,
): { kind: 'door' | 'ladder' | 'arrows'; at: Pos; roof: Pos } | null;
```

- [x] **Step 1: Testy** – pohled vrací kostel s počtem lidí uvnitř jen hráči výpravy; cizí hráč hloučky v kostele nevidí; `churchWorkAt` pro dveře, žebřík (fáze a nosič) a šípy; `SceneChurch.roofBurned` z `roofBurnedDay`; kronika „Nepřítel vyplenil kostel.“ a „Nepřítel zapálil kostel.“.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Rozkazy a pohled), commit `feat(game): pohled na útok na kostel a lidi v kostele`.

Hotovo (commit 8fe111d8c) – odchylky:

- **`ChurchAttackWork`** (ne `ChurchWork` – to je druh práce na stavbě kostela) je unie podle druhu:
  žebřík nese i `phase` (`fetch` / `make` – `at` okraj lesa, `carry` – `at` dveře, `up` – v den
  zapálení nosič u dveří: žebřík u zdi a muž na střeše), šípy i `archers` (počet střelců jako
  `arrowsAt`). Dveře jen hlouček se schopným mužem do `WAR.burn.reachM` od dveří, dokud nejsou
  vyražené (pak boj u dveří).
- **`JourneyChurch.at`** navíc – `lightChurch` zapíše mapu, dveře a střed lodi; po zapálení prázdného
  kostela útok v témže taktu skončí (`endAttack`), takže pohled šípů a žebříku u zdi v den zapálení
  čte místo ze záznamu (jako `JourneyBurn.at` u domu). Testy Úloh 4 a 7 s celým záznamem mají `at`.
- **Pohled hráče** – `ExpeditionView.churches` (`ChurchShelterView` – mapa, ves, kostel, dveře prvního
  hloučku, počet živých; ne `ChurchView` – tak se jmenuje vnitřní typ `church-renderer.ts`),
  `PartyView.groups[].church` (ves a kostel) a `groups[].churchWork` v `expeditionViewsFor`
  i `expeditionVisitorsOn` (hostitel vidí, jak mu vyrážejí dveře či střílejí na střechu). Hlouček
  v kostele návštěvníci vynechávali už dřív (`inside`) – jen test.
- **Navíc** – `journeyWrecks` vrací i `churches` (id a den zapálení, do dne po zapálení – hostitel
  vidí hořící střechu dřív, než ves dostane `church-fire`; kreslení Úloha 12); web nekreslí vlastní
  hlouček v kostele (`sceneJourneysOf` – jako les); `VillageChurch.roofBurned` pro panel (Úlohy 11
  a 13); `churchRoofed` z `@bohemia/game`.
- **Kronika** – texty „Nepřítel vyplenil kostel.“ a „Nepřítel zapálil kostel.“ už zapsala Úloha 3, tady
  jen test (`village-view-chronicle-church.test.ts`); navíc nájezd vypíše v kořisti i víno a vosk
  (`lootItems` – „vzato 10 l vína a 2 kg vosku“; dřív je vynechal).
- `test:slow` se nepouštěl – změna je jen v pohledu a v záznamu zapálení výpravy (pravidla vsi,
  krajina ani kostra světa beze změny); e2e až Úloha 14.

---

### Úloha 11: Web – rozkazy a panel kostela

**Files:**

- Modify: `apps/web/lib/scene/journey-orders.ts` (kostel vyjmout z `VILLAGE_KINDS`: Útok na cizí kostel – zásah výš než koruna zdi části = `way: 'roof'`, jinak `door`; pravé tlačítko s výběrem na vlastní kostel = Vejít), `apps/web/components/game/hud/selection/church.tsx` (lidé uvnitř – ikona s číslem, Vyjít), server action Útoku a důvody u kurzoru
- Test: `apps/web/lib/scene/__tests__/journey-orders.test.ts`, e2e v Úloze 14

- [x] **Step 1: Testy** – klik Útoku na střechu → `{ villageId, churchId, way: 'roof' }`, na zeď → `way: 'door'`; pravé tlačítko na vlastní kostel → `enter` s `{ kind: 'church' }`; cizí kostel pravým tlačítkem v míru nic.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS, `npm run test:e2e` (beze změny dosavadních).
- [x] **Step 5:** `docs/code/web-ui.md` (Útok v rozhraní – kostel), commit `feat(web): útok na kostel a lidé v kostele`.

Hotovo (commit e09eeaa97) – odchylky:

- **Střecha, nebo zeď** – ne výška zásahu výběru (kostel se vybírá kliknutím do půdorysu na zemi),
  ale vlastní paprsek: `LandscapeScene.churchAt` → `churchAim` (nový `lib/scene/church-aim.ts`) –
  části kostela jako svislé hranoly od země po hřeben (`roofRise` podle sklonu 45° v `church-mesh.ts`),
  vstup paprsku nad korunou zdi části = `roof`, níž `door` (Cyrus–Beck – trefí i vodorovný paprsek,
  ne jen po krocích výšky jako obydlí). Jen dostavěný kostel (i vyhořelý – zdi stojí).
- **Kostel zůstává ve `VILLAGE_KINDS`** – kvůli staveništi (to je dál Útok na ves); dostavěný kostel
  bere dřív `churchAttackTarget` (za mostem, před domem). Člověk, spřežení, vůz či obydlí pod
  kurzorem (`BEFORE_CHURCH`) má před kostelem přednost – jako výběr.
- **Vejít** jen na mapě vsi scény (na cizí mapě je kostel jako dosud – Jdi sem, za války Útok) a jen
  s vlastními lidmi (samotní zajatci jdou jako dosud); vyhořelý kostel – „Kostel nestojí.“ u kurzoru,
  staveniště – Jdi sem. Kurzor `CHURCH_CURSOR` – nová ikona `war/church-cursor.png` (rotunda
  `build/kostel-rotunda.png` zmenšená na 32 px, `LICENSES.md`).
- **Panel** – `SelectionDetails` church `inside` (z `PartyView.groups[].church` a `people[].group`),
  ikona lidí `war/alarm-people.png` s počtem a Vyjít (`church-exit`); Vyjít z domu a z kostela je
  jedno tlačítko `ExitButton` (přesunuté z `dwelling.tsx` do `selection/parts.tsx`). `send` hooku
  bere vlastní výběr i s lidmi (`chosen.people` – Vyjít jde lidem v kostele, ne vybraným).
- **Navíc** – lidé v kostele vybraní přes portrét vojvody mají jako v lese jen Vyjít
  (`expeditionPersonState` – `inForest` i s `groups[].church`).
- e2e: jen `expeditions.spec.ts` a `house-plunder.spec.ts` (beze změny); kostel e2e Úloha 14.

---

### Úloha 12: Scéna – kostel v útoku

**Files:**

- Create: `apps/web/lib/scene/church-fire.ts` (plameny na střeše od zapálení po `church-fire`)
- Modify: `church-renderer.ts` (vyhořelý kostel – zdi bez střechy, ohořelé), `journey-riders.ts` (muži u dveří při vyrážení klipem sekání jako u pilíře, nosič se žebříkem, žebřík u zdi a muž na střeše), `battle-fx.ts` (šípy na `roof`), lidé vycházejí ze dveří
- Test: `apps/web/lib/scene/__tests__/church-fire.test.ts`, snímek v e2e

- [x] **Step 1: Testy** – čisté funkce plánu scény: plameny jen u zapáleného kostela, vyhořelý bez střechy, žebřík u zdi nejblíž nosiči, `needsRender` jen při změně.
- [x] **Step 2:** FAIL → **Step 3:** implementace (Babylon z konkrétních modulů, model žebříku z `army-renderer.ts`) → **Step 4:** PASS, `npm run test:e2e`.
- [x] **Step 5:** `docs/code/scene-village.md` (Kostel ve scéně – v útoku), commit `feat(web): kostel v útoku ve scéně`.

Hotovo (commit f92ac0fc8) – odchylky:

- **Plameny** – `churchFires` (`church-fire.ts`) jsou oheň tvaru požáru domu (`houseFireShape`)
  vlastním `ClearingFireRenderer` s druhem `church-fire` (`LandscapeScene.updateChurchFires` jen při
  změně `churchFireKey`); oheň nad terénem nese nové `HeapFire.lift`. Zapálení přijde z
  `journeyWrecks` (`SceneWrecks.churches` → `withWrecks` → `SceneChurch.roofFire`, den zapálení –
  jen dokud ves neví, že vyhořel; `setVillage` předává kostely až po `withWrecks`). Navíc (návrh
  Clauda, jen scéna): v den zřícení (`SceneChurch.roofBurnedDay`) střecha dohořívá mezi zdmi podle
  `houseFireState` – jako domy, na které oheň přeskočil; dým nad hořící střechou scéna nepřidává.
- **Vyhořelý kostel** – `burnedChurchMesh`: bez střech, kamenné štíty stojí, zdi ohořelé (čím výš,
  tím víc sazí); `churchBaseHeight` společné pro model i plameny.
- **Muži u kostela** – nový `scene/church-attack.ts` (`withChurchShapes` z kostelů vsi scény doplní
  `churchWork` o výšku střechy lodi a žebřík u zdi nejblíž hloučku; `churchLadders`, `roofClimber`);
  `journey-riders.ts` jen zapojení: dveře `cutFormation` s `DOOR_FRONT_MEN` (=
  `FORTIFICATIONS.assault.maxMen`), nosič žebříku `ladderMen` (u lesa `fell`, nese `carry`, na
  střeše `seed` s `RiderPose.lift`). Žebřík je díl `ladder-7` ze `siege.glb` (natažený –
  `LadderPose.stretch`), kreslí ho `writeSiege` s žebříky boje (volání přesunuto za výjezdy).
- **Šípy na střechu** – `fireArrowShots(…, aim)`: výška středu střechy lodi (`churchRoofLift`),
  rozptyl 3 m po lodi (návrh Clauda); `battle-fx.ts` jinak beze změny.
- **Lidé vycházejí ze dveří** – hlouček do 1 m od dveří hotového kostela dostane `doorOut`: stojí
  venku čelem od dveří (`doorOutCenter`), nově ukázaný vyjde ze dveří (`outOfDoor` – stopa začne se
  všemi ve dveřích).
- e2e: celé `npm run test:e2e` až s Úlohou 14 – pustil se `house-plunder.spec.ts` (zápalné šípy a
  plenění, beze změny zelený) a dočasný spec se snímkem vyhořelého kostela v den zřícení (do repa
  nepatří).

---

### Úloha 13: Oprava střechy (podle Otázky 5)

**Files:**

- Modify: `village/buildings/church-build.ts` (`ChurchSite.roofOnly?: true` – staveniště s hotovými zdmi, zbývá práce `roof` a dřevo střechy z `churchCost`; po dokončení zmizí `roofBurnedDay`), `application/place-church.ts` (příkaz opravy), `apps/web/components/game/hud/selection/church.tsx` (tlačítko s ikonou, cena v `Tooltip`)
- Test: `village/buildings/__tests__/church-build.test.ts`

- [x] **Step 1: Testy** – oprava vyhořelého kostela stojí jen práci a dřevo střechy; po dokončení kostel slouží; kostel se střechou opravu odmítne.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/village-masonry.md` (Stavba kostela – oprava střechy), commit `feat: oprava vyhořelé střechy kostela`.

Hotovo (commit 46874e4e2) – odchylky:

- **Staveniště má id kostela** – `ChurchSite.roofOnly` s id stavby = id kostela (jako výzdoba po
  střeše): panel a scéna ho spárují s kostelem bez nového pole; `finishChurchRoof` pak jen smaže
  `roofBurnedDay` (`putRoofOn`), `isChurchFinished` skončí hned po střeše a `finishChurch` výzdobu
  nezapíše. Kostel, na kterém ještě běží výzdoba, střechu nezačne („Na kostele se už staví.“ –
  stavby by měly stejné id).
- **Cena** – `churchRoofCost(type, dims)` (`church-geometry.ts`, díl `churchCost`: `work.roof`
  a dřevo krovu, nic víc) a `churchRoofLogs`; `churchJob` ji vezme místo `churchCost`, takže
  `allocate`, `churchMorning` a lámání dají práci jen střeše. Navíc pojistka `work.lime > 0` – stavba
  bez vápna nestaví pec (kostel i kamenný most mají vápno vždy, beze změny). Lom, pec a písník
  staveniště nepoužívá (`quarryId` −1, místa na kostele), cesta ke kostelu vede (`siteRoadDone`).
- **Kdy nejde** – `churchRoofProblem`: kostel nestojí, má střechu, na kostele se staví, ves bez
  stavbyvedoucího (`CHURCH_NO_LODGE` – jako stavba kostela; střechu staví stavbyvedoucí). Křest se
  nevyžaduje (kostel už stojí).
- **Příkaz** – záměr `church-roof` v `applyBuildIntent` (hráč i NPC rod stejnou cestou), use-case
  `roofChurchForVillage` v `place-church.ts`, právo `roofChurch` = `build`; web: server action
  `roofChurch`, `parseRoofChurchInput`, `roofChurchForPlayer`, `onRoofChurch` v příkazech panelu.
- **Panel** – `VillageChurch.newRoof` (čd, klády, důvod) → tlačítko `church-new-roof` (ikona krovu
  `build/tesar.png`, cena v popisku „Postavit střechu – 74 čd a 25 klád“ – čd bez kácení, to se ví až
  z plánu dřeva); stavěná střecha (`site.roofOnly`) ukáže jen postup krovu a střechy.
- **Scéna** – staveniště střechy se nekreslí (`sceneChurches` ho vynechá), kostel zůstane vyhořelý,
  dokud střecha není hotová (rostoucí krov by chtěl úpravu `church-renderer.ts` – návrh Clauda: zatím
  ne); mistr stavbyvedoucí jde ke kostelu jako u výzdoby.
- **Kronika** – `construction-finished` s `churchRoof` → „Kostel má novou střechu.“
- **NPC rod** (`roofStep` v `npc-masonry.ts`) – kdy by stavěl další kostel (pokrytí pod
  `CHURCH.npc.coverageBelow`) a vyhořelé kostely po opravě na pokrytí stačí, opraví napřed ten
  s nejnižším id; jinak staví nový kostel jako dosud. Stačí-li pokrytí i bez vyhořelého kostela,
  nestaví nic (ani střechu).
  Oprava potřebuje jen stavbyvedoucího (ne všechny mistry, lom ani `npcRetryDay`). **Hráčův správce
  střechu nestaví** – kostel nestaví vůbec (Martin 12. 11. 2026: „NPC rody ano, správce zatím ne“),
  takže ani nestaví nový místo opravy.
- Zlaté otisky vsí beze změny (`test:slow`).

---

### Úloha 14: e2e

**Files:**

- Create: `apps/web/e2e/church-attack.spec.ts` (projekt `worker`, vzor `house-plunder.spec.ts` a `forest-hide.spec.ts`)

- [x] **Step 1:** Test 1 – hráč B: výběr lidí, pravé tlačítko na vlastní kostel → vejdou, panel kostela ukáže počet, Vyjít je vyvede.
- [x] **Step 2:** Test 2 – hráč A (vojvoda s lukem, rody ve válce zápisem), v kostele B lidé zápisem stavu výpravy B: Útok kliknutím na střechu → nájezd, střecha chytne, lidé B vyjdou a vzdají se; ves B: kronika „Nepřítel zapálil kostel.“, kostel bez střechy. Snímek do `E2E_SHOTS_DIR`.
- [x] **Step 3:** `npm run test:e2e` sériově – PASS.
- [x] **Step 4:** `docs/code/web-ui.md` (e2e), commit `test(web): e2e útoku na kostel`. Dveře a boj u dveří hlídají unit testy (Úlohy 8 a 9).

Hotovo (commit d647b8292) – odchylky:

- **Chyba hry, kterou e2e odhalilo** – na cizí mapě útočníka stál zapálený kostel celý: znalost mapy
  (`SeenChurch`) neznala zapálení ani vyhořelou střechu (plameny měla jen scéna vsi hostitele přes
  `wrecks` návštěvníků – Úloha 12). Teď `SeenChurch.roofBurnedDay` (`sightingsOf`; staveniště nové
  střechy `roofOnly` kostel nezakryje – stojí vyhořelý jako ve scéně vlastní vsi) a `roofFire` ze
  zapálení v pohledu výpravy (`seenWithWrecks` nad `journeyWrecks.churches`, jako hořící obydlí);
  `seenVillageOf` z nich dá `SceneChurch.roofFire` / `roofBurned` a `roofBurnedDay`, klíč
  `seenSceneKey` s `~fire` a `~burned`. Napřed unit testy (`seen.test.ts`, `journey-burn.test.ts`,
  `journey-scene-view.test.ts`). Vyhořelý kostel útočník uvidí až další herní den (záznam stavby se
  týž den nepřepisuje – `refreshParts`); e2e to proto nehlídá.
- **Lidé v kostele B ne zápisem stavu výpravy** – oba testy je tam pošlou pravým tlačítkem
  (`enterChurch`; skutečná výprava B, žádný ručně skládaný bod). Do kostela jdou tři ženy navíc
  (zápisem do vsi) – neozbrojené se po dostižení vzdají (`yield.ts`); vesničan je ozbrojený
  a bránil by se.
- **Kostel do vsi zápisem** – rotunda 50–200 m od domu na místě z `checkChurchPlacement`, ke kterému
  se po mřížce pochodu dojde od branky vsi i od místa útočníka 30 m před dveřmi (`marchPath`).
- **Klik na střechu** – při náklonu kamery hry klik na střed lodi vejde zdí (`door`); bod nad
  korunou zdi najde nový háček `churchAt` (`LandscapeScene.churchAt` cizí mapy). Kliká se jen,
  dokud poslední záměr Útoku není Útok na střechu (poučení z `group-raid.spec.ts`).
- **Navíc** – háček `foreignVillage().churches` (hořící / vyhořelý), test 2 hlídá hořící střechu ve
  scéně A; krátká varianta Postavit střechu je na konci testu 1 (kostel vyhoří zápisem: zašedlé
  bez stavbyvedoucího huti, se zapsanou hutí a stavbyvedoucím aktivní, klik založí staveniště
  `roofOnly`). Spec patří do projektu `worker` (`playwright.config.ts`).
- **Vzdání** – e2e chce aspoň jednu zajatkyni a nikoho v kostele: žena, která na útěku nikomu
  nepadne do rány, uteče – po boji útok skončí (`army-losses` s `turnHome`) a skupina B jde domů
  (ve dvou z pěti běhů zajali dvě ze tří; boj skupin hlídají unit testy).
- **Umisťování ze založení vsi** běží dál (jako v `masonry.spec.ts`) – test ho napřed zruší
  Escapem, jinak kurzor kostela nepřijde a klik by stavěl.
- `npm run test:e2e` celé se nepouštělo (souběžní agenti) – jen `church-attack.spec.ts`, dvakrát
  po sobě zeleně; `test:slow` ne (pravidla vsi, krajina ani kostra světa beze změny – změna je ve
  znalosti mapy výpravy a ve scéně).

---

## Co se oproti dnešku změní

- **Klik Útoku na kostel** je Útok na kostel (dnes Útok na ves): nájezd, svíčky a víno, zapálení šípy nebo po žebříku.
- **Lidé se smí zavřít do kostela**; útočník je vykouří, nebo vyrazí dveře a bojuje u nich.
- **Víno** je zčásti v kostele (díl přijímání) – domům ho shoří i vyplení o ten díl méně.
- **Vyhořelý kostel** neslouží, dokud se nepostaví střecha.
- **Kamenný most** – text kurzoru „Kamenný most zničit nejde.“.

## Otázky pro Martina

Otázky 1, 2, 4 a 5 plynou obdobou z řádků 34, 55–56 a 61 (zásoby podle spotřeby, dům staví znovu hráč, kapacita kostela) – **rozhodnuto doporučením jako návrh Clauda (10. 12. 2026)**, Martin může změnit. Otázka 3 zavádí nové číslo pravidla – **Martin 10. 12. 2026: „Ok“ na doporučení** (1 útočník proti 2 obráncům).

1. **Kolik svíček a vína je v kostele?** Ve vsi je 3 kg vosku a 300 l vína. Kostel spálí ročně 2 kg vosku, dvorec 1 kg; na přijímání jde ročně 10 l, lidé vypijí 290 l. Doporučení: jako u domu podle toho, kdo co spotřebuje – v kostele jsou 2 kg svíček a 10 l vína; zbytek je ve dvorci a v domech.
2. **Lidé zavření v kostele – dveře, nebo rovnou střecha?** Vyrazit dveře znamená bojovat u úzkých dveří, ale útočníci dostanou svíčky a víno; zapálit střechu lidi rovnou vyžene ven, kořist shoří. Doporučení: rozhodne hráč kliknutím – Útok na střechu kostela = zapálit, na zeď nebo dveře = vyrazit dveře.
3. **Kolik mužů se u dveří bije naráz?** Deset útočníků proti čtyřem v kostele. Doporučení: dveřmi projde jen jeden útočník a uvnitř na něj čekají dva obránci (jako bránu palisády brání dva); další útočník nastoupí, až ten první padne nebo se vzdá – přesila se u dveří neuplatní.
4. **Kolik lidí se vejde do kostela?** Ves má 80 lidí, rotunda má místo pro 44. Doporučení: jen tolik, kolik je v kostele míst – ostatní zůstanou stát venku u dveří.
5. **Co zbude z kostela po požáru?** Zdi jsou z kamene, střecha shoří a zřítí se. Doporučení: zdi stojí, ale kostel neslouží (mše, svíčky, přijímání, pohřby na hřbitůvku), dokud hráč nedá postavit novou střechu – za práci a dřevo střechy jako při stavbě kostela; kněz zůstává ve vsi.
