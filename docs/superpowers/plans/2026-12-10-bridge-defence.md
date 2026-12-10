# Obrana mostu správcem – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Když hráč nehraje a cizí skupina přesekává dřevěný most vsi, správce ho brání jen tehdy, má-li most hodnotu (po něm přijdou posily, nebo přes něj vede útěk do hradiště či lesa) a ozbrojení muži vsi mají aspoň 1,5× sílu sekáčů – pošle je jako skupinu hráče vsi s Útokem na sekáče; jinak most nechá padnout a postaví ho znovu.

**Architecture:** Rozhodnutí žije ve výpravě útočníka vedle varování – nové `decideBridges` (`domain/war/alarm-bridge.ts`) volá `journeyAlarmStep` hned po `decideAlarms`, stejným rozhodujícím (`deciderOf`) a stejným měřením síly (`stewardDefends`). Hodnotu mostu počítá čistá funkce nad mřížkou pochodu mapy vsi (`domain/war/bridge-value.ts` – vede trasa útěku nebo posil přes pás mostu?); odkud přijdou posily, dodá nový fakt světa `CampaignWorld.reinforcementsOf` (`application/reinforcements.ts` – Svolání do vsi, svolaní a ochrana na cestě), načtený líně jako `refugeHostsOf`. Muže správce předá hráči vsi jako novou skupinu (`UnitAdoption` jako útěk do lesa jednotkami) s Útokem na skupinu sekáčů; den po odchodu nepřítele z mapy jdou domů. Přeseknutý most postaví znovu den správce (`domain/village/steward/steward-bridge.ts`).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/groups.md` – Rozhodnutí Martina, řádky 36–38 (8. 12. 2026; commity `8d7d34b65` a `a149fd4a0`) a řádky 52–53 (správce při varování); `docs/design/bridges.md` – Pravidla, Zničení ve válce; `docs/design/lord-control.md` – Nebezpečí 1 (výpad od 1,5× síly, jen po své mapě); `docs/design/vassalage.md` – Svolání, Ochrana vojskem. Mapa kódu: `docs/code/journey.md` (Útok skupiny na most, Varování vsí před skupinou, Předání jednotek jinému hráči, Útok a boj skupin, Svolaní muži), `docs/code/war.md` (Varování, poslové a útěk do hradiště; Most ve válce), `docs/code/village-steward.md`, `docs/code/village-bridges.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita.
- **Determinismus:** rozhodnutí správce je bez losu; krok výpravy po 1 / 7 / 40 taktech = vcelku (rozhodnutí, předání i návrat ve stejném taktu); den správce po kouscích = vcelku. Mřížka mostu jen det-math (`det-math.ts`).
- **Nové části stavu jsou volitelné:** `AlarmVillage.bridges`, `JourneyParty.defends`, `JourneyMember.defence`, `AdoptedPerson.defence`, `Bridge.rebuilt` chybí = dnešní chování; převod `VILLAGE_MIGRATIONS` žádný (`Bridge.rebuilt` je volitelný příznak).
- **Žádné nové číslo pravidla:** 1,5× je `WAR.alarm.defendRatio` (řádek 38 – týž poměr jako výpad a řádek 53), návrat `returnDayAfter` (řádek 53), čekání `JOURNEY.waitDays` (bod 6), cena mostu `bridgeCosts`. Čísla jen v `rules-*.ts`.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“): hodnota mostu jsou jen posily a útěk – obchodní cesta ani mýto se nepočítají (Martin, řádek 37); žádná mez vzdálenosti mostu od vsi, žádná obrana kamenného mostu (zničit nejde – řádek 57), žádné stavění znovu po povodni nebo stržení hráčem.
- Rozhraní jako 0 A.D.: obránci jsou obyčejná skupina hráče vsi ve scéně; žádný nový text ani panel.
- Migrace DB: žádná (stav výprav a vsí je JSON; Svolání a zásilky čte application přes dnešní repozitáře). Kdyby úloha zjistila opak, jen nutná.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úloha 6 i `npm run test:slow` (den správce – zlatý otisk vsi se změnit nesmí, ves bez přeseknutého mostu staví stejně); Úloha 7 `npm run test:e2e` (sériově – paměť „Čekání na e2e port“). Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.
- Šetrně s tokeny: `grep -n`, `sed -n 'a,bp'`, ořezané výstupy; úloha ≈ 150 kroků agenta.

## Review Focus

1. **Muž na dvou místech** – obránci mostu jsou ozbrojení muži, kteří jsou ve chvíli rozhodnutí doma (`alarmChoices(...).home` – bez těch, které dnes odvedl útěk či posel); kdo mezitím odešel, padl nebo je v boji nájezdu u vsi, do síly ani do skupiny nepatří a `defence-joined` mu ve vsi nic nezmění – test v Úloze 4 a 5.
2. **Jedno rozhodnutí, jedno předání** – správce rozhoduje o mostu jednou za výpravu útočníka (`AlarmVillage.bridges`); takt po kouscích ani opakované doručení schránky nedá druhou skupinu (`adoptId` = `bridge-defence:<výprava>:<ves>:<most>`, `JourneyState.adopted`) – test v Úloze 5.
3. **Hráč u hry** – rozhoduje-li hráč (vojvoda doma a hráč u hry), správce nic nepošle; odejde-li hráč během sekání, rozhodne správce v tom taktu (jako `playerLeft`) – test v Úloze 5.
4. **Sekáči odejdou nebo most padne dřív, než obránci dojdou** – útok obránců skončí (`endAttack`), stojí a den po odchodu nepřítele z mapy jdou domů; za okraj mapy nepronásledují; stavba znovu jen pro `gone: 'cut'` – test v Úloze 4 a 6.
5. **Chybějící fakta** – posily nenačtené (`reinforcementsOf` null) = takt čeká (`MissingData`), ne „bez hodnoty“; NPC ves, ves bez hráče a neznámý vlastník most nebrání; ves bez dvorce (bez branky) hodnotu útěku nemá – test v Úloze 2 a 5.

---

## Rozhodnutí plánu (návrh Clauda)

Volby, které Martin nerozhodl a které plynou obdobou z jeho řádků 36–38, 52–53 a z výpadu obránců (lord-control.md – Nebezpečí 1) nebo jsou technika. Úloha 1 je zapíše do `groups.md` jako „návrh Clauda“.

1. **Kdy správce rozhoduje** – jakmile ves o skupině ví (varování – `warnTick`) a skupina má Útok na její dřevěný most (jako dnes `threatContext`: ves, na kterou skupina útočí, ji vidí vždy), i když muži k pilíři teprve jdou – rozhodnutí až u sekání by obránce poslalo pozdě. Jednou za výpravu útočníka a most. Rozhoduje, kdo za ves rozhoduje při varování (`deciderOf`): hráč u hry nic (pošle muže sám tlačítkem Útok), bez hráče správce; hráč odejde během sekání → správce.
2. **Hodnota – útěk** (řádek 37 „cesta do hradiště či lesa vede přes něj“): nejkratší trasa po mřížce pochodu mapy vsi (most stojí) z branky dvorce (`villageGate`) k okraji mapy ve směru hradiště, které by správce zvolil (`RefugeOptions.route[1]`), nebo ke dveřím nejbližšího hustého lesa (`nearestReachableForest`) vede přes pás mostu. Ves s vlastním útočištěm (`refugeHostOf` – nikdo neutíká) hodnotu útěku nemá.
3. **Hodnota – posily** (řádek 37 „svolaní vazalové, pomoc pána“): posily se čekají, když (a) do vsi běží Svolání, na které vazal ještě neodpověděl (nesené poslem nebo otevřené), (b) svolaní muži do vsi jsou na cestě – poslaní (zásilka mužů na cestě) i vedení (skupina se svolanými, kteří ještě nedošli), (c) muži Ochrany od pána jsou na cestě do vsi. Odkud přijdou: sídlo vazala, ves odesílatele zásilky, políčko skupiny (na mapě vsi i její místo). Po mostě přijdou, vede-li trasa od branky dvorce k okraji ve směru jejich políčka (skupina na mapě vsi: od jejího místa k brance) přes pás mostu.
4. **Riziko** (řádek 38) – `stewardDefends(sekáči, obránci)`: sekáči = živí lidé skupin výpravy s Útokem na ten most (i ti, co k němu jdou), síla jako u nepřítele při varování (`memberStrength` členů hostitele `journeyAlarmHost`); obránci = ozbrojení muži vsi, kteří jsou doma (`defenderRoster(home, den)` s `armed`, jen lidé vsi – hosté z Ochrany a služby brání ves dál), síla jako při varování.
5. **Kdo jde** – právě ti obránci, jejichž sílu správce měřil; ženy, děti a staří ne. Ves, která utíká celá (slabší než nepřítel – řádek 53), muže doma nemá – most nebrání (bez zvláštní podmínky).
6. **Jak brání** – správce je předá hráči vsi jako novou skupinu (jako útěk do lesa jednotkami – `UnitAdoption`): stojí u branky dvorce a dostane Útok na skupinu sekáčů s nejvíc živými lidmi (shoda – menší id). Boj skupin jako při ruční obraně; po boji dnešní `nextTarget`, za okraj mapy nepronásledují (cíl odejde z mapy – `endAttack`, jako výpad). Hráč je smí kdykoli převzít rozkazem – tím značka obrany zmizí.
7. **Jídlo** – obránci jsou na své mapě: nic nenesou, ves je živí doma (člen bez `foodKg`, `away` bez `fed`).
8. **Návrat** – den po odchodu nepřítele z mapy jdou domů (řádek 53 – `returnDayAfter`); dřív jen při bodu zlomu (bod 6) nebo po 3 dnech bez rozkazu jako každá skupina.
9. **NPC ves** – most nebrání (nemá vlastní skupiny na mapě – jako útěk do lesa jednotkami, kde NPC ves jde po staru); stavba znovu platí i pro ni, má-li zapnutého správce.
10. **Nechá padnout a postaví znovu** (řádek 38) – zapnutý správce postaví přeseknutý dřevěný most (`gone: 'cut'`) znovu na témže místě (tytéž konce) jako každou svou stavbu: cena předem, v den správce, až ves není na útěku (`refuge`); jednou za most (`Bridge.rebuilt`) – zruší-li hráč stavbu, správce ji neopakuje. Platí i pro most, který se uhájit nepodařilo. Most stržený povodní nebo hráčem ne (jako dnes).
11. **Tažení** (`CampaignState`) most sekat neumí (rozkaz zanikl) – rozhoduje se jen ve výpravách.

---

## Soubory

| Soubor                                                                                                            | Odpovědnost                                                                                           |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `packages/game/src/domain/war/bridge-value.ts` (nový)                                                             | `routeCrossesBridge`, `bridgeValue` – vede trasa útěku či posil přes most                             |
| `packages/game/src/domain/war/campaign-types.ts`                                                                  | `ReinforcementOrigin`, `CampaignWorld.reinforcementsOf`, `AdoptDefendBridge`, `AdoptedPerson.defence` |
| `packages/game/src/application/reinforcements.ts` (nový), `campaigns.ts`, `step-campaigns.ts`, `step-journeys.ts` | `reinforcementOrigins`, port a líné načtení do světa kroku                                            |
| `apps/worker/src/main.ts` (`alarmOwners`)                                                                         | zapojení portu posil do workeru                                                                       |
| `packages/game/src/domain/war/journey-adopt.ts`, `journey-types.ts`                                               | předání s Útokem, `JourneyParty.defends`, `JourneyMember.defence`                                     |
| `packages/game/src/domain/war/journey-defence.ts` (nový), `journey.ts`                                            | `defence-joined`, návrat obránců domů                                                                 |
| `packages/game/src/domain/village/core/inbox.ts`                                                                  | událost `defence-joined`                                                                              |
| `packages/game/src/domain/war/alarm-bridge.ts` (nový), `alarm-types.ts`, `journey-alarm.ts`                       | `decideBridges`, `bridgeCutters`, `AlarmVillage.bridges`                                              |
| `packages/game/src/domain/village/steward/steward-bridge.ts` (nový), `steward.ts`, `types/types-bridges.ts`       | `bridgeRebuildStep`, `Bridge.rebuilt`                                                                 |
| `apps/web/e2e/bridge-defence.spec.ts` (nový), `bridge-helpers.ts`                                                 | e2e (projekt `worker`)                                                                                |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/groups.md` – nová sekce „Obrana mostu – rozhodnutí plánu“ za „Zajetí, les a dobytek – rozhodnutí plánu“
- Modify: `docs/design/bridges.md` – Zničení ve válce, Otevřené otázky
- Modify: `docs/design/steward.md` – kde správce staví (stavba přeseknutého mostu znovu)

- [x] **Step 1:** Do `groups.md` zapsat Rozhodnutí plánu 1–11 jako „návrh Clauda“ s odkazem na tento plán; v tabulce Rozhodnutí Martina nic neměnit.
- [x] **Step 2:** V `bridges.md` – Zničení ve válce větu „Obránci jim v tom brání bojem jako při každém útoku (návrh Clauda)“ doplnit: bez hráče rozhodne správce podle řádků 36–38 ([skupiny](groups.md) – Obrana mostu); přeseknutý most správce postaví znovu. Otevřené otázky: „obránce strhne most jen předem“ zůstává.
- [x] **Step 3:** V `steward.md` doplnit krátký odstavec: správce postaví přeseknutý dřevěný most znovu (řádek 38, Martin 8. 12. 2026 „Ano“), jednou za most, cena předem – odkaz na `groups.md`.
- [x] **Step 4:** `npx prettier --write docs/design/groups.md docs/design/bridges.md docs/design/steward.md && npm run check:docs` – bez chyb.
- [x] **Step 5:** Commit `docs(design): obrana mostu správcem – rozhodnutí plánu`.

Hotovo (commit 5eb1138ed). Odchylky: v `groups.md` u bodů 1–11 odkazy na řádky Martina, ze kterých
plynou (9, 37, 52–53, 6, 7, 1), a citace řádků 36–38 v úvodu sekce; v `bridges.md` navíc řádek
v tabulce Rozhodnutí (řádky 36–38), Otevřené otázky beze změny; v `steward.md` odrážka
„Přeseknutý most“ v Ostatní stavby – upřesnění.

---

### Úloha 2: Vede cesta přes most – hodnota mostu

**Files:**

- Create: `packages/game/src/domain/war/bridge-value.ts`
- Modify: `packages/game/src/domain/war/campaign-types.ts` (`ReinforcementOrigin`), `packages/game/src/domain/war/index.ts` (export)
- Test: `packages/game/src/domain/war/__tests__/bridge-value.test.ts`

**Interfaces:**

- Produces:

```ts
// campaign-types.ts – odkud přijdou posily (Rozhodnutí plánu 3)
export interface ReinforcementOrigin {
  cell: GridCell;
  /** Místo skupiny, stojí-li už na mapě vsi; chybí – přijdou přes okraj od `cell`. */
  pos?: Pos;
}

// bridge-value.ts
/** Prochází některý úsek trasy pásem mostu `ends` (`bridgeCells` – osa a pás do půl šířky)? */
export function routeCrossesBridge(grid: MarchGrid, path: MarchPath, ends: Bridge['ends']): boolean;

export interface BridgeValueInput {
  /** Mřížka pochodu mapy vsi v den rozhodnutí – most v ní stojí (`gridOf`). */
  grid: MarchGrid;
  ends: Bridge['ends'];
  /** Políčko vsi a branka dvorce (`villageGate`); null – ves bez dvorce, útěk bez hodnoty. */
  cell: GridCell;
  gate: Pos | null;
  /** Další políčko trasy do hradiště (`RefugeOptions.route[1]`); null – hradiště není. */
  hillfortToward: GridCell | null;
  /** Ves má vlastní útočiště (`refugeHostOf` ≠ null) – nikdo neutíká. */
  ownRefuge: boolean;
  reinforcements: readonly ReinforcementOrigin[];
}
export interface BridgeValue {
  escape: boolean;
  reinforcements: boolean;
}
export function bridgeValue(input: BridgeValueInput): BridgeValue;
```

- [x] **Step 1: Testy `bridge-value.test.ts`** (mapa s řekou a mostem – pomocníci jako v `march-bridges.test.ts`; ves na jednom břehu)
  - `les za mostem`: jediný hustý les je za řekou, brod není → `escape` true.
  - `les na našem břehu`: hustý les na straně vsi → `escape` false.
  - `brod blíž než most`: les za řekou, nejkratší trasa vede brodem → `escape` false (doslova „vede přes něj“).
  - `hradiště za řekou`: `hillfortToward` na straně za mostem → `escape` true; `ownRefuge` true → `escape` false i s lesem za mostem.
  - `posily z políčka za řekou`: `{ cell: soused za mostem }` → `reinforcements` true; soused na straně vsi → false; prázdný seznam → false.
  - `skupina posil na mapě vsi`: `{ cell: políčko vsi, pos: bod za řekou }` → true; `pos` na straně vsi → false.
  - `ves bez dvorce`: `gate` null → obě false; nedosažitelný cíl (trasa null) → false.
  - `routeCrossesBridge`: trasa přes mostovku true, trasa podél břehu false, trasa šikmo přes roh pásu true.
- [x] **Step 2:** `npx vitest run packages/game/src/domain/war/__tests__/bridge-value.test.ts` – FAIL (modul není).
- [x] **Step 3:** `routeCrossesBridge` – úseky trasy (`path.points`) projít po buňkách (supercover jako `bridgeCells`) a hledat buňku z pásu mostu `ends`. `bridgeValue` – útěk: trasa `marchPathToEdge(grid, gate, směr)` (směr ze znamének `hillfortToward − cell` jako `leaveMapTicks`) a `marchPath(grid, gate, nearestReachableForest(grid, gate))`; posily: bez `pos` `marchPathToEdge` ve směru prvního kroku `refugeRoute(cell, origin.cell)[1]`, s `pos` `marchPath(grid, pos, gate)`; políčko vsi bez `pos` – false. Jen det-math.
- [x] **Step 4:** Test z kroku 1 – PASS; `npx vitest run packages/game/src/domain/war` – PASS.
- [x] **Step 5:** `docs/code/journey.md` – Útok skupiny na most: odrážka „Hodnota mostu“; commit `feat(game): hodnota mostu – vede přes něj útěk nebo posily`.

Hotovo (commit 6517d1577). Odchylky: `routeCrossesBridge` nehledá kteroukoli buňku pásu mostu, ale
řez uprostřed mostu (úsečka kolmá k ose přes šířku mostovky a buňku navíc na každou stranu) – konce
mostu leží na suchém břehu a pás kolem nich také: trasa podél břehu 1 m od konce mostu prošla
v mřížce krajiny 3 buňkami pásu a most by dostal hodnotu útěku, přes který nikdo nejde. Test
„šikmo přes roh pásu“ je proto „přesně rohem buňky uprostřed mostu“ (supercover) a navíc „podél
břehu kolem konce mostu“ → false (i v mřížce pochodu z krajiny). `routeCrossesBridge` bere
`Pick<MarchPath, 'points'>`; trasa k okraji téhož směru se hledá jednou (hradiště i posily).

---

### Úloha 3: Posily – odkud přijdou

**Files:**

- Create: `packages/game/src/application/reinforcements.ts`
- Modify: `packages/game/src/domain/war/campaign-types.ts` (`CampaignWorld.reinforcementsOf`), `packages/game/src/application/campaigns.ts` (`AlarmOwnerPort.reinforcementsOf`), `packages/game/src/application/step-campaigns.ts` (`alarmWorld`), `packages/game/src/application/step-journeys.ts` (svět kroku výprav), zapojení v `apps/worker/src/main.ts` (`alarmOwners: createAlarmOwners(db)`)
- Test: `packages/game/src/application/__tests__/reinforcements.test.ts`, `packages/game/src/application/__tests__/alarm-world.test.ts`

**Interfaces:**

- Consumes: `ReinforcementOrigin` (Úloha 2).
- Produces:

```ts
// campaign-types.ts – CampaignWorld
/** Odkud ves čeká posily (Rozhodnutí plánu 3); nenačtené null – takt čeká (`MissingData`). */
reinforcementsOf?(villageId: string): readonly ReinforcementOrigin[] | null;

// campaigns.ts – AlarmOwnerPort
reinforcementsOf?(villageId: string): Promise<ReinforcementOrigin[]>;

// reinforcements.ts
export interface ReinforcementDeps {
  dialogs: Pick<DialogRepository, 'openOfKind' | 'carriedOfKind' | 'listFor'>;
  shipments: Pick<ShipmentRepository, 'onTheWay'>;
  journeys: Pick<JourneyRepository, 'activeOfPlayer' | 'checkpoint'>;
  houses: Pick<HouseRepository, 'byId'>;
  settlements: SettlementRepository;
}
/** Políčka (a místa na mapě vsi), odkud do vsi `villageId` míří posily; pořadí podle políčka (x, y), pak `pos`. */
export async function reinforcementOrigins(
  deps: ReinforcementDeps,
  input: { villageId: string; today: number },
): Promise<ReinforcementOrigin[]>;
```

- [x] **Step 1: Testy `reinforcements.test.ts`** (in-memory repozitáře)
  - `Svolání nesené a otevřené`: dialog `summons` stavu `carried` a `open` s `targetVillageId` = ves → políčko sídla vazala (`vassalHouseId`); zodpovězené bez mužů, propadlé a jiný cíl → nic.
  - `poslaní muži na cestě`: `shipments.onTheWay(ves)` se zásilkou mužů služby nebo Ochrany → políčko vsi odesílatele; robota (lidé na práci) a zboží → nic; došlá zásilka → nic.
  - `vedení svolaní na cestě`: zodpovězené Svolání s `lead` – výprava vazala (i výprava hráče, který svolání drží, pro NPC vojvodu) má hlouček s lidmi se `serviceDays` bez `serviceUntil` → políčko hloučku; na mapě vsi i `pos`; došlí (`serviceUntil`) → nic.
  - `pořadí`: dvě posily z různých políček → seřazené podle (x, y).
- [x] **Step 2: Test `alarm-world.test.ts`** – `reinforcementsOf` nenačtené vrátí null a dotaz si zapamatuje, `load()` ho načte přes port (true), podruhé vrátí seznam; port bez `reinforcementsOf` → prázdný seznam (svět bez posil).
- [x] **Step 3:** `npx vitest run packages/game/src/application/__tests__/reinforcements.test.ts packages/game/src/application/__tests__/alarm-world.test.ts` – FAIL.
- [x] **Step 4:** `reinforcementOrigins` podle Rozhodnutí plánu 3 (sídlo rodu – vzor `refugeHostsOf` v `packages/db/src/adapters/alarm-owners.ts` a `journeyPlaceOf`); `alarmWorld` – třetí mapa vedle `hosts` a `domains` (`lookup` + `fill`); `step-journeys` předá `reinforcementsOf` ve světě kroku výprav. Ve workeru (`main.ts`) složit port varování `createAlarmOwners(db)` s `reinforcementsOf: (id) => reinforcementOrigins(deps, { villageId: id, today })` (`today` z hodin světa).
- [x] **Step 5:** Testy z kroků 1–2 – PASS; `npm run test` – PASS.
- [x] **Step 6:** `docs/code/journey.md` (Varování vsí před skupinou – fakt `reinforcementsOf`) a `docs/code/vassalage.md` (Svolání – kdo posily čeká); commit `feat(game): posily – odkud do vsi míří svolaní a ochrana`.

Hotovo (commit a7ab590c4). Odchylky: poslaní muži služby a Ochrany nejsou zásilky – `sendMen`
nedělá řádek `shipment`, jen událost `guests-arrive` do schránky cílové vsi; na cestě jsou proto
události `guests-arrive` po dnešku (`villages.inbox.pending`) s hosty `service` či `protection`
(robota a uprchlíci ne), port zásilek se nepoužívá. Svolání se nehledají v celém světě
(`openOfKind`, `carriedOfKind`), ale `listFor` po vazalstvích rodu držitele vsi a dál u vazalů
svolaných do téže vsi (svolání vazala vazala) – jen tak jdou najít i zodpovězená s `lead`; deps proto
`vassalages`, `stewardships` (sídlo NPC vazala – `seatOf`, nově exportované ze `summons.ts`),
`villages` a `settlements`, ne `shipments`. Hlouček vedených svolaných se počítá, jen když jde na
mapu vsi (`goal`) – vedený jinam (i druhé svolání do jiné vsi v téže výpravě) posily nepřivede.
Test světa přes `computeWithLoads` s krokem, který se na posily ptá (doména se zatím neptá). Kód
Svolání je popsaný ve `war.md` (Průchod, svolání a ochrana – Odkud ves čeká posily), ne ve
`vassalage.md`.

---

### Úloha 4: Obránci mostu jako skupina hráče vsi

**Files:**

- Create: `packages/game/src/domain/war/journey-defence.ts`
- Modify: `packages/game/src/domain/war/campaign-types.ts` (`AdoptDefendBridge`, `AdoptBody.then`, `AdoptedPerson.defence`), `packages/game/src/domain/war/journey-types.ts` (`JourneyParty.defends`, `JourneyMember.defence`), `packages/game/src/domain/war/journey-adopt.ts` (`addParty`), `packages/game/src/domain/war/journey-parties.ts` (rozkaz hráče smaže `defends`), `packages/game/src/domain/war/journey.ts` (volání kroku), `packages/game/src/domain/village/core/inbox.ts` (`defence-joined`)
- Test: `packages/game/src/domain/war/__tests__/journey-defence.test.ts`, `packages/game/src/domain/war/__tests__/journey-adopt.test.ts`, `packages/game/src/domain/village/core/__tests__/inbox.test.ts`, `packages/game/src/application/__tests__/journey-view.test.ts` (nebo test pohledu výpravy, který dnes kryje `PartyView.attack`)

**Interfaces:**

- Produces:

```ts
// campaign-types.ts
/** Správce posílá muže bránit most (Rozhodnutí plánu 6): Útok na skupinu sekáčů. */
export interface AdoptDefendBridge {
  kind: 'attack';
  target: PartyTarget;
  /** Ves a most, který brání; `threat` = rod útočníka (návrat – jako `AdoptEnterForest.threat`). */
  defends: { villageId: string; bridgeId: number; threat: string };
}
// AdoptBody.then?: { kind: 'home' } | AdoptEnterForest | AdoptDefendBridge;
// AdoptedPerson.defence?: string – klíč předání; ves dostane `defence-joined`

// journey-types.ts
// JourneyParty.defends?: { villageId: string; bridgeId: number; threat: string; threatDay: number };
// JourneyMember.defence?: string;

// journey-defence.ts – po `alarmForestStep` v taktu výpravy
export function bridgeDefenceStep(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void;

// inbox.ts – výprava `journeyId` hráče vsi převzala obránce: kdo z `personIds` je doma, je pryč
// s výpravou (`away` `journey`, bez `fed` – jí doma) a vrátí se s ní (`away-ends`); podruhé nic
| { kind: 'defence-joined'; journeyId: string; personIds: number[] }
```

- [x] **Step 1: Testy `journey-adopt.test.ts`** – `předání s Útokem`: `adoptUnits` s `then` `AdoptDefendBridge` → nová skupina na místě předání, `party.attack` = cíl, `party.defends` s `threatDay` = dnešek, čekání neběží (`arrivedTick` null); lidé mají `defence` = `adoptId`; stejné `adoptId` podruhé nic.
- [x] **Step 2: Testy `journey-defence.test.ts`**
  - `ves dostane defence-joined`: po předání jedna událost `defence-joined` s `journeyId` výpravy a lidmi jedné vsi, značka `defence` zmizí; další takt nic.
  - `útok otevře boj se sekáči`: sekáči jiné výpravy na mapě (`partiesOn`) → obránci dojdou a otevřou boj skupin (dnešní `openFight`), sekáči neseká (`engaged`).
  - `sekáči odešli z mapy`: cíl zmizí → `endAttack`, skupina stojí; den po odchodu nepřítele (`returnDayAfter`) jde domů (`turnHome`); dokud nepřítel rodu `threat` nebo rodu ve válce na mapě stojí, `threatDay` se posouvá.
  - `rozkaz hráče převezme`: příkaz Jdi nebo Útok od hráče výpravy → `defends` zmizí, domů sama nejde.
  - `vcelku = po kouscích`: týž výsledek po 1 / 7 / 40 taktech.
- [x] **Step 3: Test `inbox.test.ts`** – `defence-joined`: muž doma → `away { kind: 'journey', refId: journeyId }` bez `fed`; muž pryč (útěk, jiná výprava) – beze změny; podruhé nic.
- [x] **Step 4: Test pohledu** – výprava hráče B s předanou skupinou: `PartyView.attack.kind === 'party'` (cíl sekáči A), `controllable` true, `waitDaysLeft` null.
- [x] **Step 5:** Testy z kroků 1–4 – FAIL.
- [x] **Step 6:** `addParty` – pro `then.kind === 'attack'` nastavit útok stejně jako `attackPeople` pro cíl `party` (stopRest, `arrivedTick` null) a `defends`; `bridgeDefenceStep` – `reportJoined` obdobou `journey-hide.ts` (klíč `defence`), návrat obdobou `alarmForestStep` (sdílet `enemyOn` – vytáhnout a exportovat z `journey-hide.ts`); `orderParty` a útok hráče (`attackPeople`) smažou `defends`; `inbox.ts` – `defence-joined`.
- [x] **Step 7:** Testy – PASS; `npx vitest run packages/game/src/domain` – PASS.
- [x] **Step 8:** `docs/code/journey.md` (Předání jednotek – `AdoptDefendBridge`; nová sekce „Obrana mostu správcem“), `docs/code/village-core.md` (schránka – `defence-joined`); commit `feat(game): obránci mostu jako skupina hráče vsi`.

Hotovo (commit f2cddda79). Odchylky: `bridgeDefenceStep(s, ctx, out)` bez `tick` (návrat taktem
nepotřebuje). `defence-joined` má den předání (`s.day` – muži odcházejí dnes; `refuge-joined` má
den nato jen kvůli pořadí po `refuge-depart`) a lidi jedné vsi v jedné události (bez klíče předání –
událost ho nenese). Obranu (`defends`) smaže kromě Jdi, Přes okraj, Domů a Útoku hráče i Stráž
(`setPatrol` – nastavení hlídání je rozkaz) a každý návrat domů (`turnHome` – i po čekání či zlomu
v boji), takže skupina s `defends` je vždy venku. Nepřítel se hledá na mapách všech hloučků skupiny
(obránci mapu vsi neopouštějí – cíl mimo ni útok ukončí); napadená skupina (`engaged`) jde domů až
po propuštění. Test pohledu je v `expedition-view.test.ts` (`PartyView` tam žije). Nová sekce
`journey.md` – Obrana mostu správcem stojí za Varováním vsí před skupinou.

---

### Úloha 5: Správce rozhodne – brání, nebo nechá padnout

**Files:**

- Create: `packages/game/src/domain/war/alarm-bridge.ts`
- Modify: `packages/game/src/domain/war/alarm-types.ts` (`AlarmVillage.bridges`), `packages/game/src/domain/war/journey-alarm.ts` (`journeyAlarmStep`)
- Test: `packages/game/src/domain/war/__tests__/alarm-bridge.test.ts`, `packages/game/src/application/__tests__/step-journeys-bridge-defence.test.ts`

**Interfaces:**

- Consumes: `bridgeValue` (Úloha 2), `CampaignWorld.reinforcementsOf` (Úloha 3), `AdoptDefendBridge`, `AdoptedPerson.defence` (Úloha 4), `deciderOf`, `alarmChoices` (`alarm-steward.ts`), `stewardDefends` (`flight.ts`), `defenderRoster`, `memberStrength` (`raid-host.ts`), `recruitOf`, `deliverAdoptions` (`application/unit-adoption.ts`).
- Produces:

```ts
// alarm-types.ts – AlarmVillage
/** Rozhodnutí správce o mostech vsi v této výpravě (jednou za most); chybí – žádné. */
bridges?: { bridgeId: number; tick: number; defend: boolean }[];

// alarm-bridge.ts
/** Živí lidé hostitele ze skupin výpravy s Útokem na most `bridgeId` vsi `villageId` (i ti, co k němu jdou). */
export function bridgeCutters(
  s: JourneyState,
  host: RaidHost,
  villageId: string,
  bridgeId: number,
): CampaignMember[];
/** Po `decideAlarms`: za každou varovanou ves s mostem pod Útokem rozhodne správce (Rozhodnutí plánu 1–6). */
export function decideBridges(
  s: JourneyState,
  host: RaidHost,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void;
```

- [x] **Step 1: Testy `alarm-bridge.test.ts`** (výprava A se skupinou s Útokem na dřevěný most vsi B, B varovaná, vojvoda B pryč – rozhoduje správce; svět s `reinforcementsOf`)
  - `hodnota a síla → obrana`: les za mostem, B má 6 ozbrojených mužů proti 3 sekáčům → jedno `out.adoptions` hráči B: lidé = ozbrojení muži doma, `then` `AdoptDefendBridge` na skupinu sekáčů, místo u branky dvorce, `adoptId` `bridge-defence:<A>:<B>:<most>`; `AlarmVillage.bridges` `{ defend: true }`.
  - `bez hodnoty`: les i posily na straně vsi → žádné předání, `defend: false`.
  - `slabší`: hodnota ano, síla < 1,5× sekáčů → `defend: false`; přesně 1,5× → obrana (`stewardDefends`).
  - `posily za mostem`: bez lesa za řekou, `reinforcementsOf` vrátí políčko za mostem → obrana; `reinforcementsOf` null → `MissingData` (takt čeká).
  - `hráč u hry`: `deciderOf` = hráč → nic a nic se nezapíše; hráč odejde (přítomnost propadne) → v tom taktu rozhodne správce.
  - `NPC ves` a ves bez hráče → bez předání (`defend: false`).
  - `ves utíká celá`: správce při varování poslal lidi do hradiště → doma nikdo ozbrojený → bez předání.
  - `jednou`: další takty ani výprava po kouscích (1 / 7 / 40 taktů) nedají druhé předání; dva mosty B → dvě rozhodnutí.
  - `kamenný most`, most už přeseknutý (`bridgeCuts[].fell`) → nic.
- [x] **Step 2: Test `step-journeys-bridge-defence.test.ts`** (worker – in-memory repozitáře jako `step-journeys-fight.test.ts`): kolo s výpravou A sekající most B → hráč B má novou výpravu se skupinou s Útokem na skupinu A (`deliverAdoptions`), ves B má ve schránce `defence-joined`; druhé kolo nic nezdvojí; ves s posilami z portu (zásilka Ochrany za mostem) brání i bez lesa.
- [x] **Step 3:** Testy – FAIL.
- [x] **Step 4:** `decideBridges` podle Rozhodnutí plánu 1–6: pro každou ves `v` ve varování (`warnTick ≤ tick`, ne `alarmEnded`) a každý dřevěný stojící most s Útokem skupin `s` bez záznamu v `v.bridges`: `deciderOf` ≠ `steward` → pokračovat; NPC nebo `owner.playerId` null → záznam `defend: false`; jinak `alarmChoices` (domov, volby, krajina), mřížka `gridOf`, `bridgeValue`, `stewardDefends`; obrana → `UnitAdoption` (vzor `forestAdoption`, lidé bez `foodKg`, `AdoptedPerson.defence` = `adoptId`). Volat v `journeyAlarmStep` hned po `decideAlarms`.
- [x] **Step 5:** Testy – PASS; `npm run test` – PASS.
- [x] **Step 6:** `docs/code/journey.md` (Útok skupiny na most – „Obrana“ přepsat: bez hráče rozhodne správce; sekce „Obrana mostu správcem“), `docs/code/war.md` (Varování – správce u mostu; Most ve válce); commit `feat(game): správce brání most s hodnotou od 1,5× síly`.

Hotovo (commit d657793e9). Odchylky: záznam rozhodnutí nese u obrany i poslané muže
(`AlarmVillage.bridges[].people`) a `alarmTaken` je v den rozhodnutí počítá jako odvedené – ves
se o nich dozví až z `defence-joined` výpravy svého hráče, do té doby by je útěk, posel, nájezd nebo
rozhodnutí o druhém mostu téže vsi vzali podruhé (Review Focus 1; test „dva mosty“ – muži jen
k prvnímu). Lidé vsi v boji nájezdu výpravy na tu ves na most nejdou (`raidDefenders` – obránci
`d:<id>` boje). 'ask' z `deciderOf` zapíše dotaz na přítomnost (`askedTick`, jako `decideDomain`) –
ves, za kterou správce rozhodl dřív, by se jinak hráče nikdy nezeptala. Kamenný, stržený či výpravou
přeseknutý most a most bez živých sekáčů – nic se nezapíše. Ves bez dvorce (`villageManor` null) –
`gate` null, most bez hodnoty. Test workeru: posily z portu dává přímo `reinforcementsOf` (políčko
za mostem), ne zásilka Ochrany – `reinforcementOrigins` kryje Úloha 3; výpravu hráče vsi v testu
založí napřed útěk ženy do lesa jednotkami (správce se brání), obránci do ní přijdou záměrem
`adopt`.

---

### Úloha 6: Správce postaví přeseknutý most znovu

**Files:**

- Create: `packages/game/src/domain/village/steward/steward-bridge.ts`
- Modify: `packages/game/src/domain/village/steward/steward.ts` (`decideDay`), `packages/game/src/domain/village/types/types-bridges.ts` (`Bridge.rebuilt?: true`)
- Test: `packages/game/src/domain/village/steward/__tests__/steward-bridge.test.ts`

**Interfaces:**

- Produces:

```ts
/**
 * Den správce (řádek 38): první přeseknutý dřevěný most (`gone: 'cut'`, bez `rebuilt`) postaví
 * znovu na témže místě – `startStewardBuild` s `BridgeIntent`, jehož `bridgeSpanAt` dá tytéž konce.
 */
export function bridgeRebuildStep(state: VillageState, ctx: StewardContext): void;
```

- [x] **Step 1: Testy `steward-bridge.test.ts`**
  - `přeseknutý most znovu`: ves se zapnutým správcem, dřevěný most `gone: 'cut'`, klády na cenu → po dni správce stavba `Construction.bridge` s konci do 1 m od starých, starý most `rebuilt: true`.
  - `jednou`: hráč stavbu zruší → další den správce most nestaví.
  - `bez klád`: nestačí cena předem → nic, `rebuilt` chybí; po doplnění klád postaví.
  - `ves na útěku` (`state.refuge`) → nic; po návratu postaví.
  - `stržený povodní` (`gone: 'flood'`) nebo hráčem (`'torn'`), kamenný most, správce vypnutý → nic.
  - `místo zabrané`: na místě už stojí nebo se staví jiný most → nic, `rebuilt` true (není co stavět).
  - `po kouscích = vcelku`: dopočet po dnech i naráz dá tutéž stavbu.
- [x] **Step 2:** `npx vitest run packages/game/src/domain/village/steward/__tests__/steward-bridge.test.ts` – FAIL.
- [x] **Step 3:** `bridgeRebuildStep` – bod kliku = střed starých konců, `turnDeg` z osy starého mostu proti kolmici k toku v tom bodě (jako při stavbě – `bridgeSpanAt`; nevyjde-li místo, `rebuilt` se nezapíše a správce to zkusí znovu za `STEWARD.everyDays`). Volat v `decideDay` po `abandonStep`, před `logHouseStep` (obnova toho, co ves měla, má přednost před novou stavbou – návrh Clauda).
- [x] **Step 4:** Testy – PASS; `npx vitest run packages/game/src/domain/village` a `npm run test:slow` – PASS (zlatý otisk vsi beze změny – ves bez přeseknutého mostu staví stejně).
- [x] **Step 5:** `docs/code/village-steward.md` (Den správce – `bridgeRebuildStep`), `docs/code/village-bridges.md` (Válka a výjezd – stavba znovu); commit `feat(game): správce postaví přeseknutý most znovu`.

Hotovo (commit 90fbefbfd). Odchylky: klik a natočení, ze kterých `bridgeSpanAt` dá tytéž konce, počítá
nové `bridgeClickOf(landscape, ends)` v `placement-bridge.ts` (střed konců, úhel osy od kolmice
k toku přes `detAtan2` – proud v bodě zůstává soukromý `courseAt` vedle `bridgeSpanAt`).
`bridgeRebuildStep` bere jen `Pick<StewardContext, 'day' | 'landscape' | 'obstacles'>` (test ho volá
přímo). Místo zabrané jiným mostem (stojícím či rozestavěným – `bridgeFootprintsOf` přes půdorys
starého mostu) se pozná před cenou předem, takže `rebuilt` se zapíše i bez klád; neprojde-li první
přeseknutý most cenou nebo místem, zkusí se další (nejvýš jedna stavba za den). Test „bez klád“ běží
nad vrstvou bez překážek – jinak by ves klády nakácela (`woodSupply` počítá i stromy). Navíc věta ve
`war.md` (Most ve válce – nechá padnout a postaví znovu). Zlaté otisky vsí (`village-golden`,
`-long`) beze změny; tři pásma prémií (`skeleton-meander-spur-band`, `-river-band`,
`skeleton-trail-band`) při `test:slow` pod zátěží vypršela (900 s) a samostatně prošla.

---

### Úloha 7: e2e – správce brání most

**Files:**

- Create: `apps/web/e2e/bridge-defence.spec.ts` (projekt `worker`)
- Modify: `apps/web/e2e/bridge-helpers.ts` (`farSideCell`)

**Interfaces:**

- Consumes: celé Úlohy 2–5; vzory `bridge-attack.spec.ts` (mapa s řekou `riverMap`, místo mostu `bridgeSite`, skupina A u cizího mostu, zápis jen při zastaveném workeru) a `forest-hide.spec.ts` (ves B bez hráče u hry – rozhoduje správce).

- [x] **Step 1:** `farSideCell(bridge, gate, cell)` v `bridge-helpers.ts` – sousední políčko ve směru od branky dvorce ke vzdálenějšímu konci mostu (osa x / z podle většího rozdílu).
- [x] **Step 2:** e2e `bridge-defence.spec.ts`: ves B s dřevěným mostem a 6 muži (vojvoda B pryč zápisem `away` – rozhoduje správce hned), hodnota posilami – zápis zásilky mužů Ochrany na cestě do B z vsi hráče C na políčku `farSideCell` (vzor řádku `sendMen`, příjezd za 30 dní); skupina A (3 muži) stojí na mapě B a dostane tlačítkem Útok most. Očekávání: v DB výprava hráče B se skupinou 6 mužů s Útokem na skupinu A (`state.parties[].attack.kind === 'party'`); ve scéně A je u mostu boj (skupina B ve `ExpeditionVisitor.groups`); most B nepadne (`bridgeCuts[].fell` chybí, `bridges[].gone` chybí).
- [x] **Step 3:** `npm run test:e2e -- bridge-defence` – PASS (sériově); bez zásilky (bez hodnoty) varianta stejného testu: výprava B nevznikne a most padne jako v `bridge-attack.spec.ts` (zrychlit zápisem práce jako tam).
- [x] **Step 4:** `docs/code/journey.md` – Obrana mostu správcem: odrážka E2e; commit `test(e2e): správce brání most`.

Hotovo (commit 91371c7a6). Odchylky: posily nejsou zásilka (poslaní muži Ochrany jsou podle Úlohy 3
událost `guests-arrive` po dnešku ve schránce vsi) – test zapíše `guests-arrive` s hostem `protection`
(příjezd za 30 dní) ze vsi na políčku `farSideCell`; tu dá nové `villageOnCell` v `bridge-helpers.ts`
(sídlo na políčku, jinak kopie vsi B – `villageOnNextMap` s novou volbou `cell`), ne hráč C. Kopie
vsi nese nově i výřez kostry (`skeleton`) – sídlo s verzí vrstvy `skeleton` bez výřezu krajinu
nevygenerovalo a výprava na sousední mapě v každém kroku padala (chyba testu, ne hry). 6 mužů =
čtyři synové zakladatele a dva muži rodu zápisem, vojvoda pryč `away: craft`. Test si předem ověří
hodnotu mostu (`bridgeValue` nad `marchGrid` – bez posil nic, s posilami za mostem jen posily),
takže varianta je zároveň „bez cesty útěku přes most“. Na uložený Útok na most se čekat nedá:
správce rozhodne v témže taktu a obránci sekáče napadnou za pár taktů – napadená skupina vlastní
útok ukončí (`engage`); test proto čeká, až výprava A zpracuje záměr Útoku (takt bodu), a pak
rozhodnutí (`AlarmVillage.bridges` – `defend` a 6 lidí). Boj: až je A v boji výpravy B
(`engaged`), worker se zastaví a test čte scénu (bojovníci obou stran – `journeyScene().fighters`)
a cizí skupiny (`/api/journey?visitors=`). „Most nepadne“ = skupina A Útok na most už nemá, `fell`
ani `gone` chybí a schránka B nemá `bridge-cut`; konec boje test nečeká – muži rodu s lukem
(dovednost 0) se ostřelují na 60 m a boj trvá minuty skutečného času. Varianta bez posil: výprava B
vznikne i tak (ženy před skupinou utečou do lesa jednotkami – ves se brání, varování), test proto
hlídá, že ve výpravách B není nikdo s `defence`. Chyba hry nenalezena. Celé `npm run test:e2e`
neběželo – jen spec `bridge-defence` (projekt worker), 2× po sobě na BASE i na novém HEAD, vše PASS.

---

## Co se oproti dnešku změní

- Ves bez hráče u hry dnes nechá skupinu přesekat most bez boje; nově ozbrojení muži vyjdou most bránit, má-li hodnotu (posily, útěk) a mají-li aspoň 1,5× sílu sekáčů. Most bez hodnoty, nebo proti silnějším, padne jako dnes.
- Obránci jsou skupina hráče vsi – vidí je ve scéně a smí je kdykoli převzít rozkazem; jinak se den po odchodu nepřítele vrátí domů.
- Zapnutý správce přeseknutý dřevěný most postaví znovu (cena jako stavba hráče); dnes zůstanou zbytky pilot, dokud ho hráč nepostaví.
- Stihnou to jen včas: rozhoduje se hned, jak ves o skupině s Útokem na most ví – 10 sekáčů přeseká pilíř za 5 h a pěší ve hře ujdou za hodinu ≈ 12,6 m (`WAR.pace` 3,5 m za sekundu, 4 takty za sekundu), takže most daleko od dvorce uhájí jen ves varovaná dřív, než sekáči k pilíři dojdou.
- NPC ves most nebrání (jako dnes) – její muži nemají na mapě vlastní skupiny.

## Otázky pro Martina

Žádné – vše plyne z řádků 36–38 (hodnota, riziko 1,5×, stavba znovu), z řádků 52–53 (rozhoduje správce, návrat den po odchodu nepřítele) a z výpadu obránců (lord-control.md – jen po své mapě); drobnosti jsou výše jako Rozhodnutí plánu (návrh Clauda).
