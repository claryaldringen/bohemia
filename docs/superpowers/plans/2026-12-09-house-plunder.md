# Útok na dům – plenění a zapálení – implementační plán

> **Stav 11. 12. 2026 (audit proti kódu):** všechny úlohy jsou ve hře; nezaškrtnutá políčka níž jen nikdo neodškrtl.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nájezd na ves a útok na dům je totéž – Útok na dům otevře nájezd, po vyhraném boji muži dům vyplení (nosí po 25 kg před dům) a zapálí; dům, ke kterému nedojdou, zapálí muži rodu zápalnými šípy; co neunesou, leží před domem, ves si to po odchodu útočníků vezme zpět.

**Architecture:** Útok na dům zůstává `BuildingTarget`, ale `approachBuilding` napřed otevře (nebo přidá ke) nájezd na ves domu (`openRaid` / `joinRaid`). Nový nájezd (`JourneyRaid.plunder`) nebere jídlo „z vsi“ naráz – jídlo je v domech: zásoby domu počítá nová čistá funkce vsi `houseStock` (podíl spotřeby obyvatel po vrstvách stravy), stejná i pro náhodný požár. Po vyhraném boji jde skupina na dům: dostupný (dojdou po mapě – `marchReachable`) plení (`journey-plunder.ts` – `JourneyPlunder`, hromada `JourneyPile` ve stavu výpravy), pak zapálí dnešním `burn`; nedostupný zapálí střelci (`journey-arrows.ts`, v boji `battle-fire.ts`). Ves vidí jen události schránky: `house-plunder` (zásoby ubudou), `building-fire` (s `plundered`), `pile-back` (hromada zpět).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/groups.md` – řádky 58–64 (8. 12. 2026), „Doplnění při 31–35“ a „Doplnění při 63–64 – jak dlouho plenění trvá“ (9. 12. 2026); `docs/design/disasters.md` – Požár, Co shoří (zásoby podle obyvatel, řádek 61); `docs/design/fields.md` – Obilné jámy, Změna 8. 12. 2026; `docs/design/war.md` – Kořist, Souboj mužů (luk 20–60 m, luk mají jen muži rodu). Mapa kódu: `docs/code/journey.md` (Útok skupiny na ves, Útok skupiny na stavbu, Vozy s jídlem), `docs/code/war.md` (Výsledky nájezdu), `docs/code/village-disasters.md` (požár), `docs/code/web-ui.md`, `docs/code/scene-village.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId`.
- **Determinismus:** krok výpravy po 1 / 7 / 40 taktech = vcelku (plenění i šípy přičítají práci lineárně po taktech, bez losu); zásoby domu jen ze stavu vsi a dne.
- **Nové části stavu jsou volitelné:** `JourneyRaid.plunder`, `JourneyState.plunders`, `piles`, `keptGrain`, `JourneyBurn.arrows`, `building-fire.plundered` chybí = dnešní chování. Starší bod doběhne po staru (nájezd bez `plunder` bere jídlo naráz jako dnes). Stav vsi přibude jen volitelné `disasters.arson.plundered` – převod `VILLAGE_MIGRATIONS` žádný.
- Čísla jen v `domain/war/rules-war.ts`; **žádné nové číslo pravidla** – nosnost `WAR.carryKg.man` (25 kg), dostřel `WAR.combat.bowMinM`–`bowMaxM` (20–60 m), zapálení hned po příchodu muže do `WAR.burn.reachM` (10 m), chůze tempem skupiny (`marchSpeed`). Co Martin neschválil, je v Otázkách.
- **Zapálení je okamžité** (groups.md – Doplnění při 31–35, Martin 9. 12. 2026: srub i dvorec mají zatím došky, „Hodinové zapalování došků je píčovina“): doškovou střechu muž zapálí hned, jak k ní dojde; doba práce a palivo (`JourneyBurn.need` / `done`, `burnNeed`, `WAR.burn.thatchManHours`, `fuelManHours`, `fuelM`, `stackKg`) odebere souběžná malá úloha – stavět na jejím stavu, nepřidávat dobu práce zpět.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“): žádná doba hledání v domě, žádná mez počtu plenících, žádné „zdraví domu“ (řádek 63 – Martin: „Ne“).
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip` a v důvodu u kurzoru; Babylon jen z konkrétních modulů, kreslit jen při změně (`needsRender`).
- Migrace DB: žádná (stav výprav je JSON; vsi drží hloučky na políčku a události v `outbox` – `village-holds.ts` beze změny). Kdyby úloha zjistila opak, jen nutná.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úloha 2 i `npm run test:slow` (pravidlo požáru – zlatý otisk vsi přepsat, jen pokud se změní kvůli požáru); úlohy webu a scény i `npm run test:e2e` (sériově – paměť „Čekání na e2e port“). Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.
- Šetrně s tokeny: `grep -n`, `sed -n 'a,bp'`, ořezané výstupy; úloha ≈ 150 kroků agenta.

## Review Focus

1. **Dvojí ztráta zásob domu** – vypleněný dům druhý den shoří (`building-fire`): požár nesmí znovu odečíst „podíl domu“ ze zbylých zásob vsi (`plundered` – zásoby toho domu 0), soused, na kterého oheň přeskočí, shoří se svým podílem normálně – test v Úloze 2 a 5.
2. **Hromada nezmizí ani se nezdvojí** – výprava odejde z mapy, padne celá, skončí, nebo ves zanikne uprostřed plenění: hromada jde vsi jednou (`pile-back`, klíč `ref` jednoznačný), ves zaniklá – nic; vůz naložený z hromady ji zmenší přesně o naložené – test v Úloze 6.
3. **Vcelku = po kouscích** – plenění, nakládání a šípy po 1 / 7 / 40 taktech dají tutéž hromadu, tytéž události a týž den zapálení – test v Úlohách 5 a 7.
4. **Prázdný dům a krajní vsi** – dům, kde nikdo nebydlí, ves bez zásob nebo se zrnem jen v jamách: plenění hned skončí a muži zapalují; součet podílů všech domů je pro každou potravinu 1 (nic nevznikne, nic se neztratí) – test v Úloze 2 a 5.
5. **Starší bod** – běžící nájezd bez `plunder`, rozdělané `burns` bez plenění a `BuildingTarget` z dřívějška doběhnou po staru (kořist naráz, zapálení bez plenění) – test v Úloze 4 (`journey-raid.test.ts`, `journey-burn.test.ts`).

---

## Rozhodnutí plánu (návrh Clauda)

Volby, které Martin nerozhodl a které jsou technika nebo plynou z jeho řádků 58–64 – Úloha 1 je zapíše do `groups.md` jako „návrh Clauda“; otázky s doporučením jsou na konci plánu.

1. **Napřed boj, pak dům** – Útok na dům otevře nájezd na jeho ves (`openRaid`, běží-li – `joinRaid`). Dokud boj nájezdu běží, muži bojují (obránci „brání bojem“ – boj nájezdu jako dnes); dům plení a zapalují, až útočníci drží ves (boj rozhodnutý pro útok – `raidDay`, nebo ves bez obránců). Výjimka: dům za zavřenou hradbou zapalují střelci i během boje (rozhodnutí 9). Kdo potom přijde bránit (skupina jiné výpravy), útočí na plenící skupinu bojem skupin; kdo je v boji, nenosí ani nezapaluje (jako dnes při zapalování). Otázka 3.
2. **Žádná kořist jídla „z vsi“** – nový nájezd (`JourneyRaid.plunder`) bere po boji jen dobytek a zajatce jako dnes; jídlo je jen v domech a bere se plením. Nalezené zapečetěné jámy se zatím berou jako dnes (zrno do nosnosti na konci boje) – Otázka 1. Útok na jinou věc vsi než dům (člověk, ohrada, pole – `VillageTarget`) je nájezd bez plenění (Otázka 4). Nájezd tažení (`CampaignState`) a starší nájezd bez `plunder` beze změny.
3. **Zásoby domu** (řádek 61, disasters.md – Co shoří) – `houseStock`: potraviny domu = zrno mimo jámy (`looseGrainKg`; při plenění bez osiva `reservedSeedKg` – war.md, Kořist: osivo zůstane), luštěniny, maso, sýr a víno (`wineL`, litry = kg) vsi × podíl domu; podíl domu u potraviny = co z ní dnes snědí obyvatelé domu ÷ co snědí všichni obyvatelé domů, po vrstvách stravy (`tierMeal` – vrstva sní své, člověk vrstvy podíl podle počtu lidí vrstvy). Potravina, kterou dnes nikdo nejí (sýr šetřený, víno), podle potřeby jídla obyvatel (`foodNeedPerDay`). Hosté bez domu se nepočítají (součet podílů domů = 1). Jámy, stohy, dílny a dobytek nejsou zásoby domu.
4. **Co odnesli při útěku, v domě není** – zrno, které lidé odnesli do lesa či do nedobytého útočiště (`keptKg` dnešní `raidLoot`), si výprava zapíše na konci boje (`JourneyState.keptGrain[villageId]`) a zásoby domů se počítají bez něj.
5. **Dostupný dům** (řádek 62) – z místa hloučku ke dveřím domu (`houseDoor`) vede cesta po mřížce pochodu mapy (`marchReachable` nad `gridOf` – brody, mosty, otevřené a prolomené brány už mřížka zná); v běžícím boji nájezdu je dům za hradbou, leží-li uvnitř obvodu opevnění bez otvoru (zavřené brány, žádný průlom – `walls.openings`).
6. **Plenění po cestách** (Doplnění při 63–64) – nosí muži skupiny (živí, nezranění, ne zajatci – jako zapalování) u dveří do `WAR.burn.reachM`; každý muž za takt vynese `WAR.carryKg.man × krok ÷ (2 × cesta)` kg, kde krok = metry taktu tempem skupiny a cesta = od hromady ke středu domu. Bez losu a bez doby hledání. Vynáší se po potravinách v poměru zásob domu.
7. **Hromada** (řádek 64) – leží u dveří domu (`houseDoor`); je ve stavu výpravy, která ji vynesla (`JourneyState.piles`), ves o vynesené přijde hned (`house-plunder` – zásoby ubudou, kronika „Nepřítel vyplenil dům.“). Až je dům prázdný, muži u něj si z hromady vezmou, kolik unesou (`roomOf`), vozy hloučků u domu naloží do `CARTS.loadKg`; zbytek leží. Hromada nehoří. Jiná výprava hromadu nevidí ani nebere.
8. **Ves si hromadu vezme zpět** – den po tom, co na mapě vsi nestojí žádný hlouček výpravy, která hromadu vynesla (odešli, padli, výprava skončila): `pile-back` do zásob vsi (Otázka 5). Útočníci, kteří na mapě zůstali, smí hromadu naložit později: pravé tlačítko vybraných na hromadu = Naložit (hlouček dojde, muži a vozy naloží do nosnosti).
9. **Zápalné šípy** (řádky 59, 60, 62) – střelci jsou muži rodu (`JourneyMember.line`), živí a nezranění, ne zajatci; střílí z místa, ze kterého na střed domu dostřelí (`WAR.combat.bowMinM`–`bowMaxM` – dnešní luk) a kam dojdou (`arrowSpot`); doškový dům chytne hned, jak první střelec stojí na místě v dostřelu (jako muž u došků – Otázka 2). Dům za vodou mimo boj – hloučky se střelci jdou na místo střelby (`journey-arrows.ts`); dům za hradbou v boji – bojovníci-střelci skupiny dostanou cíl `fireAt` a místo střelby (`battle-fire.ts`), na lidi mezitím nestřílí. Bez střelce kurzor „Dům je za vodou a nikdo nemá luk.“ (za hradbou „Dům je za hradbou a nikdo nemá luk.“). Šípy nic nevynesou – dům shoří i se zásobami. Šindel zatím není (Martin 9. 12. 2026).
10. **Zapálení** – po plenění (dům prázdný) i šípy jdou do dnešního `JourneyBurn` (`burn`, `building-fire` následující den); `building-fire.plundered` = ves nepočítá zásoby toho domu. Zapálení je okamžité (muž do 10 m, střelec v dostřelu) – útok skončí, skupina stojí (dnešní `endAttack`).
11. **Útok na dům v míru** (řádek 58) – tlačítko Útok na obydlí je Útok na dům i v míru (nájezd začne válku jako dnes), pravé tlačítko na obydlí za války také; „zvláštní zapálení obydlí za války“ se ruší.

---

## Soubory

| Soubor                                                                                              | Odpovědnost                                                           |
| --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `packages/game/src/domain/village/core/tier-meal-on.ts` (nový)                                      | jídlo vrstev ke dni (vytažené z `nextDayDiet` v `summary.ts`)         |
| `packages/game/src/domain/village/core/house-stores.ts` (nový)                                      | `houseShares`, `houseStock` – zásoby domu podle obyvatel              |
| `packages/game/src/domain/village/disasters/fire.ts`                                                | požár podle zásob domu, `plundered`                                   |
| `packages/game/src/domain/war/plunder-apply.ts` (nový)                                              | `house-plunder`, `pile-back` ve vsi                                   |
| `packages/game/src/domain/village/core/inbox.ts`, `types/types-*.ts`                                | nové události schránky a kronika `house-plundered`                    |
| `packages/game/src/domain/war/raid-apply.ts`                                                        | `RaidLoot.wineL`, `raidLoot` bez jídla (`housesOnly`), `keptGrainKg`  |
| `packages/game/src/domain/war/journey-types.ts`                                                     | `JourneyPlunder`, `JourneyPile`, `JourneyRaid.plunder`, příkaz `load` |
| `packages/game/src/domain/war/journey-raid.ts`, `raid.ts`, `raid-host.ts`                           | nájezd z Útoku na dům, konec boje bez kořisti jídla                   |
| `packages/game/src/domain/war/journey-burn.ts`                                                      | krok Útoku na dům: nájezd → plenění / šípy → zapálení                 |
| `packages/game/src/domain/war/journey-plunder.ts` (nový)                                            | plenění, hromada, nakládání, návrat hromady                           |
| `packages/game/src/domain/war/journey-arrows.ts` (nový)                                             | střelci, místo střelby, šípy mimo boj                                 |
| `packages/game/src/domain/war/battle-fire.ts` (nový), `battle.ts`                                   | šípy v boji nájezdu (dům za hradbou)                                  |
| `packages/game/src/application/expedition.ts`, `journey-view.ts`, `expedition-view.ts`              | příkazy a důvody, pohled (hromady, plenění, šípy)                     |
| `apps/web/lib/scene/journey-orders.ts`, `journey-riders.ts`, `loot-piles.ts` (nový), `battle-fx.ts` | cíl kliknutí, nosiči, hromada, zápalné šípy                           |
| `apps/web/e2e/house-plunder.spec.ts` (nový)                                                         | e2e (projekt `worker`)                                                |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/groups.md` – nová sekce „Útok na dům – rozhodnutí plánu“ za „Doplnění při 63–64“
- Modify: `docs/design/war.md` – „Kořist“ (jídlo z domů, hromada, šípy)
- Modify: `docs/design/disasters.md` – Co shoří (odkaz na `houseStock`, vypleněný dům)

- [x] **Step 1:** Do `groups.md` zapsat Rozhodnutí plánu 1–11 jako „návrh Clauda“ s odkazem na tento plán; Otázky 1–5 jako „čeká na Martina“ s doporučením.
- [x] **Step 2:** V `war.md` – Kořist: „Jídlo ze zásob… kolik unesou“ přeškrtnout s odkazem na řádky 58–64 (jídlo jen z domů, hromada před domem, ves ji vezme zpět); „domy… se zatím nepálí“ přeškrtnout.
- [x] **Step 3:** V `disasters.md` – Co shoří doplnit: vypleněný dům shoří bez zásob. V `groups.md` – Doplnění při 31–35, „Jak hráč zaútočí“ přepsat na nový stav (Útok na dům = nájezd i v míru, Rozhodnutí plánu 11).
- [x] **Step 4:** `npx prettier --write docs/design/groups.md docs/design/war.md docs/design/disasters.md && npm run check:docs` – bez chyb.
- [x] **Step 5:** Commit `docs(design): útok na dům – plenění, hromada a zápalné šípy`.

Hotovo – odchylky: Otázky 1–5 jsou v `groups.md` zapsané jako návrh Clauda (ne „čeká na Martina“) –
podle sekce Otázky pro Martina (Martin 9. 12. 2026: „Omg, proč je tohle důležité?“); sekce se jmenuje
„Útok na dům – rozhodnutí plánu“ a stojí za „Doplnění při 63–64“. V `disasters.md` navíc: zásoby
domu jsou tytéž, které se vyplení, od 9. 12. 2026 i luštěniny a víno (Úloha 2). Bod 9 cituje
Martina 9. 12. 2026 („Hodinové zapalování došků je píčovina“) – zapálení bez doby práce podle
commitu `1e30ed685`.

---

### Úloha 2: Zásoby domu podle obyvatel a požár podle nich

**Files:**

- Create: `packages/game/src/domain/village/core/tier-meal-on.ts`, `packages/game/src/domain/village/core/house-stores.ts`
- Modify: `packages/game/src/domain/village/core/summary.ts` (`nextDayDiet` volá `tierMealOn`), `packages/game/src/domain/village/disasters/fire.ts` (`burnDown`, `igniteDwelling`), `packages/game/src/domain/village/core/inbox.ts` (`building-fire` – `plundered`)
- Test: `packages/game/src/domain/village/core/__tests__/house-stores.test.ts`, `packages/game/src/domain/village/disasters/__tests__/fire.test.ts`

**Interfaces:**

- Produces:

```ts
// tier-meal-on.ts – totéž jídlo, které ukazuje panel jídla (`nextDayDiet`), ke dni `day`
export function tierMealOn(
  state: VillageState,
  day: number,
): { split: HungerSplit; tiers: TierMeal };

// house-stores.ts
export type HouseFood = 'grainKg' | 'legumesKg' | 'meatKg' | 'cheeseKg' | 'wineL';
export type HouseStock = Record<HouseFood, number>;
/** Podíl každého obydlí na každé potravině (0–1, součet přes obydlí 1; nikdo nebydlí – prázdná mapa). */
export function houseShares(state: VillageState, day: number): Map<number, HouseStock>;
/** Zásoby obydlí `dwellingId` (kg, víno l): zásoby vsi × podíl; `withoutSeed` – zrno bez `reservedSeedKg`, `keptGrainKg` – zrno odnesené při útěku. */
export function houseStock(
  state: VillageState,
  day: number,
  dwellingId: number,
  opts?: { withoutSeed?: true; keptGrainKg?: number },
): HouseStock;
```

- inbox: `{ kind: 'building-fire'; journeyId; dwellingId; stackKg?; plundered?: true }`; `igniteDwelling(state, day, dwellingId, stackKg, plundered?: boolean)`.

- [x] **Step 1: Testy `house-stores.test.ts`**
  - `dvorec s rodem pána má většinu masa`: ves s rodem pána ve dvorci (vrstva 0) a 3 chalupami (vrstva 3), maso jen na příděl rodu → `houseShares(...).get(dvorec).meatKg > 0.5`, chalupy obilí víc než dvorec poměrem počtu lidí.
  - `součet podílů je 1`: pro každou `HouseFood` součet přes obydlí `toBeCloseTo(1)`; prázdné obydlí 0.
  - `potravina, kterou dnes nikdo nejí, podle potřeby jídla`: sýr 0 snědený, `cheeseKg` 100 → podíly podle `foodNeedPerDay` obyvatel.
  - `houseStock bez osiva a bez odneseného`: `storesKg` 1000, `reservedSeedKg` 200, jáma zapečetěná 300, `keptGrainKg` 100 → zrno domu = (1000 − 300 − 200 − 100) × podíl.
  - `ves bez obyvatel v domech` → `houseShares` prázdná mapa, `houseStock` nuly.
- [x] **Step 2:** `npx vitest run packages/game/src/domain/village/core/__tests__/house-stores.test.ts` – FAIL (modul není).
- [x] **Step 3:** `tierMealOn` vytáhnout z `nextDayDiet` (bez změny výsledku panelu – stávající testy summary projdou); `houseShares` a `houseStock` podle Rozhodnutí plánu 3 (obyvatelé = `Person.dwellingId`, vrstva = `split.groupOf`, podíl člověka ve vrstvě = 1 ÷ počet obyvatel domů ve vrstvě).
- [x] **Step 4: Testy `fire.test.ts`** – `požár bere zásoby domu podle obyvatel`: hořící dvorec ubere maso podle `houseShares` (ne ÷ počet obydlí); `vypleněný dům shoří bez zásob`: `igniteDwelling(..., plundered true)` → `lostGrainKg` / `lostMeatKg` 0 z toho domu, přeskok na souseda ubere jeho podíl; `poškozený hašením` – podíl × `damage` jako dnes. Upravit dosavadní testy, které počítají s ÷ počet obydlí.
- [x] **Step 5:** `burnDown` – ztráta potraviny = Σ přes hořící obydlí (bez `plundered`) `houseShares × zásoba × min(1, damage)`; víno nově také (`wineL`); seno a dílny jako dnes. `plundered` z `building-fire` doručit přes `igniteDwelling` do nového volitelného `disasters.arson.plundered?: number[]` (vedle `dwellingIds`; `arsonToday` ho čte s nimi).
- [x] **Step 6:** `npx vitest run packages/game/src/domain/village` a `npm run test:slow` – PASS (zlatý otisk vsi přepsat, jen když ho změnil požár – v commitu uvést).
- [x] **Step 7:** `docs/code/village-disasters.md` (požár – zásoby domu), `docs/code/village-core.md` (`tierMealOn`, `houseStock`); commit `feat(game): zásoby domu podle obyvatel – požár i plenění`.

Hotovo – odchylky:

- **Zapálení podle `1e30ed685`** – `igniteDwelling(state, day, dwellingId, plundered = false)` bez
  `stackKg` a `building-fire` je `{ kind, journeyId, dwellingId, plundered?: true }` (obkládání
  palivem odebral commit `1e30ed685`; starší událost se slámou a senem dál nic nepoužije).
- **`tier-meal-on.ts`** exportuje vedle `tierMealOn` i `mealOn` (`split`, `drink`, `meal`,
  `minimum`, `freshKg`, `caught`) – `nextDayDiet` z něj staví i rozpis nasycení a štěstí, výsledek
  panelu beze změny.
- **Požár pálí i luštěniny** (zásoby domu jsou `HouseFood` včetně `legumesKg`; řádek 61 „každá
  potravina“) – plán zmiňoval jen víno. Kronika `fire` má volitelné `lostLegumesKg` a `lostWineL`
  (jen nad 0). Seno dál ubývá o podíl shořelých staveb (stohy stojí u staveb).
- **Nikdo v domech nebydlí** (zakladatelé na staveništi) – požár nebere žádné potraviny (dřív
  ÷ počet obydlí).
- **Testy** – „potravina, kterou dnes nikdo nejí“ ověřuje víno vsi bez vína (sýr se jí podle ročního
  období); vsi v testech jsou bez stád a zásoby z porážky 1. 11. a s 2 kg uzeného (uzené se jí do
  konce masa – víc by dostali i ostatní). Navíc test události `building-fire` s `plundered`
  a požáru chalupy (hlavně obilí).

---

### Úloha 3: Ves – vyplenění domu a hromada zpět

**Files:**

- Create: `packages/game/src/domain/war/plunder-apply.ts`
- Modify: `packages/game/src/domain/village/core/inbox.ts` (nové události), `packages/game/src/domain/village/types/types-chronicle.ts` (`RaidLoot.wineL?`, kronika `house-plundered`), `packages/game/src/domain/war/raid-apply.ts` (`lootTotals`, `sumLoot`, `noLoot`, `applyCampaignReturn` – víno), `packages/game/src/domain/war/journey-types.ts` (`LootFood` + `wineL?`), `packages/game/src/domain/war/journey-raid.ts` (`FOOD_KINDS`, `mixKg`, `lootHome` – víno)
- Test: `packages/game/src/domain/war/__tests__/plunder-apply.test.ts`

**Interfaces:**

- Produces:

```ts
// inbox.ts – VillageEventBody
| { kind: 'house-plunder'; journeyId: string; dwellingId: number; food: HouseStock; leader?: string }
| { kind: 'pile-back'; journeyId: string; dwellingId: number; food: HouseStock }
// plunder-apply.ts
export function applyHousePlunder(state: VillageState, day: number, body: HousePlunderBody): ChronicleEvent[];
export function applyPileBack(state: VillageState, day: number, body: PileBackBody): ChronicleEvent[];
// types-chronicle.ts
{ kind: 'house-plundered'; day: number; dwellingId: number; food: HouseStock }
```

- [x] **Step 1: Testy** – `vynesené ubude ze zásob`: 120 kg zrna, 10 kg masa, 5 l vína → `storesKg`, `meatKg` (přes `takeVillageMeatKg`), `wineL` menší přesně o ně; `zrno nesáhne do jam`: odečte nejvýš `looseGrainKg`; `nic pod nulu`; `kronika house-plundered jednou za den a dům` (víc událostí téhož dne a domu se sečte do jedné); `pile-back přičte` (i víno); `campaign-return s vínem přičte wineL`; `lootTotals počítá víno do kg`.
- [x] **Step 2:** `npx vitest run packages/game/src/domain/war/__tests__/plunder-apply.test.ts` – FAIL.
- [x] **Step 3:** Implementace; `RaidLoot.wineL` a `LootFood.wineL` volitelné (starší body bez nich).
- [x] **Step 4:** Testy war a village – PASS.
- [x] **Step 5:** `docs/code/war.md` (Výsledky nájezdu – vyplenění domu), commit `feat(game): ves přijde o vynesené z domu a hromadu dostane zpět`.

Hotovo – odchylky:

- **Těla událostí** jsou rozhraní `HousePlunder` a `PileBack` v `plunder-apply.ts` (inbox:
  `({ kind: 'house-plunder' } & HousePlunder)` jako u zajatců); `applyPileBack` kroniku nepíše
  (plán nic neříkal – ves si hromadu prostě vezme).
- **Kronika za den a dům** – události téhož dne se v `applyInboxDay` skládají do jednoho seznamu,
  než jdou do `state.chronicle`; sečte je `mergeHousePlunders` (z `plunder-apply.ts`) na konci
  `applyInboxDay`. Kronika nese, co opravdu ubylo; nic neubylo – bez zápisu.
- **Text kroniky** „Nepřítel vyplenil dům.“ v `apps/web/lib/village-view-chronicle.ts`
  (`chronicleText` je vyčerpávající – bez větve by web neprošel typecheckem).
- **Zrno** – odečte se nejvýš `looseGrainKg` a `drawGrainPits` jen srovná rozdělané ukládání do
  jam se zbylým zrnem (jámy plenění nesáhne).
- **`sumLoot`** dá `wineL` jen, když je víno v některé kořisti (součet dvou kořistí bez vína zůstane
  bez něj – starší výsledky a testy beze změny).

---

### Úloha 4: Útok na dům otevře nájezd; nájezd bez kořisti jídla

**Files:**

- Modify: `packages/game/src/domain/war/journey-types.ts` (`JourneyRaid.plunder?: true`, `JourneyState.keptGrain?: Record<string, number>`), `journey-raid.ts` (`openRaid`, `joinRaid` z `BuildingTarget`; `finishRaid`; `raidHostOf`), `raid-host.ts` (`RaidUnits.housesOnly?`), `raid.ts` (`raidResultOf` předá `housesOnly`), `raid-apply.ts` (`raidLoot` – `housesOnly`, nová `keptGrainKg`), `journey-burn.ts` (`approachBuilding`), `journey-fight.ts` (beze změny pořadí – jen ověřit, že skupina v nájezdu s cílem dům jde přes `raidStep`)
- Modify: `packages/game/src/application/expedition.ts` (`verifyBuilding` – i v míru s `force`, pravé tlačítko za války), `apps/web/lib/scene/journey-orders.ts` (`buildingAttackTarget` bez `atWar` pro `force`, pravé tlačítko za války)
- Test: `packages/game/src/domain/war/__tests__/journey-raid.test.ts`, `journey-burn.test.ts`, `packages/game/src/application/__tests__/expedition-bridge.test.ts`, `apps/web/lib/scene/__tests__/journey-orders.test.ts`

**Interfaces:**

- Produces:

```ts
// raid-apply.ts
export function keptGrainKg(
  input: Pick<RaidLootInput, 'village' | 'day' | 'shelter' | 'refugeTaken'>,
): number;
// RaidLootInput.housesOnly?: true – jídlo jen z nalezených jam (Otázka 1), dobytek jako dnes
// journey-raid.ts
export function openRaidAt(
  s: JourneyState,
  p: JourneyParty,
  t: VillageTarget,
  tick: number,
  out: TickOut,
): void; // dnešní openRaid, exportovaný; nastaví plunder: true
export function villageTargetOf(t: BuildingTarget, name?: string): VillageTarget; // pos = střed domu
```

- [x] **Step 1: Testy** – `Útok na dům otevře nájezd`: skupina s `BuildingTarget` dojde na mapu → `s.raids[0].plunder === true`, `attacks` jednou, `burns` prázdné; `druhý Útok na dům téže vsi se přidá k nájezdu` (`joinRaid`); `nový nájezd nebere jídlo`: vyhraný boj → `raid-result.loot` zrno jen z nalezených jam, luštěniny / maso / sýr 0, dobytek jako dnes; `keptGrain` zapsán ze `shelter`; `po vyhraném boji zůstane cíl dům` (`p.attack.kind === 'building'`), po prohraném domů (`turnHome`); `Útok na ves bez domu` – nájezd `plunder`, po boji cíl smazán (dnešní `stopRest`); **starší bod**: nájezd bez `plunder` dá kořist jídla naráz jako dnes; rozdělaný `burns[]` bez nájezdu dál zapaluje (bod uložený před změnou – `upgradeJourney` beze změny).
- [x] **Step 2:** `npx vitest run packages/game/src/domain/war/__tests__/journey-raid.test.ts packages/game/src/domain/war/__tests__/journey-burn.test.ts` – FAIL.
- [x] **Step 3:** `approachBuilding`: nájezd na ves cíle běží – skupina se přidá (`joinRaid`); jinak bez rozdělané práce (`burns`) a bez rozhodnutého nájezdu `approachVillage` nad `villageTargetOf(t)`; po rozhodnutém boji pokračuje Úlohou 5 (zatím rovnou zapalování jako dnes – Úloha 5 sem vloží plenění). `finishRaid`: vyhraný a cíl `building` – cíl nechá, zapíše `keptGrain`.
- [x] **Step 4:** `verifyBuilding` – v míru s `force` (Útok) i bez války; ves a rod jako `verifyRaid`; `buildingAttackTarget(hit, village, force)` – `force` kdykoli, pravé tlačítko jen za války (`villageAttackTarget` na obydlí už nevolat).
- [x] **Step 5:** Testy game a web – PASS; `docs/code/journey.md` (Útok skupiny na ves – Kořist; Útok skupiny na stavbu – Cíl a Krok); commit `feat(game): útok na dům je nájezd, jídlo jen z domů`.

Hotovo – odchylky:

- **Zapálení je okamžité** (`1e30ed685`) – „rozdělaná práce (`burns`)“ je dnes jen `JourneyBurn`
  bez `litDay` ze staršího bodu; ta jde po staru bez nájezdu (`approachBuilding`). Zapálení (`light`)
  už útok na rod nepočítá – válku začne nájezd (`openRaidAt`) nebo začátek staré práce.
- **Cíl po boji** – vyhraný nájezd nechá skupině cíl dům s novým volitelným
  `BuildingTarget.raided` (útočníci drží ves); bez něj `approachBuilding` jde nájezdem
  (`approachVillage` dostal volitelný cíl `t` – cíl skupiny zůstává dům). Nový Útok na dům téže vsi
  bez `raided` jede nový nájezd (ves bez obránců ho prohraje hned).
- **`plunder` má každý nový nájezd výpravy** (i Útok na ves bez domu – Rozhodnutí plánu 2: jídlo jen
  z domů); `openRaid` je přejmenovaný na exportovaný `openRaidAt`.
- **`keptGrain`** – spočte `reportRaid` (stav vsi má jen on) do `RaidUnits.keptGrainKg`, `raidStep`
  ho zapíše do `JourneyState.keptGrain` (plán: `finishRaid`); `refugeTakenOf` sdílí výpočet
  dobytého útočiště s kořistí. Kořist `housesOnly` = zrno nalezených jam, nejvýš co dřív (bez osiva
  a odneseného).
- **`BuildingTarget.name`** (volitelné, z `verifyBuilding`) – jméno vsi pro kroniku nájezdu
  (`villageTargetOf(t, t.name)`).
- **`verifyBuilding`** už v míru s `force` prošel (`verifyRaid`) – změněn jen popis a test; web
  `buildingAttackTarget` – Útok kdykoli, pravé tlačítko za války.
- **Útočiště** – `groupApproaching` (`refuge-return.ts`) počítá i Útok na dům: uprchlíci se
  nevrací, dokud na jejich ves jde skupina s cílem dům (jako s cílem ves).
- **Testy** – dosavadní testy kořisti jídla ve `journey-raid.test.ts` běží nad starším nájezdem
  (`legacyRaid` – `openRaidAt` a smazaný `plunder`); `journey-burn.test.ts` má Kněžice s mužem
  a ženou (nájezd vyhraný) a zapálení v jednom taktu od cíle s `raided`. Prohraný nájezd s cílem dům
  (`turnHome`) samostatný test nemá – větev `finishRaid` je beze změny.

---

### Úloha 5: Plenění domu po cestách a zapálení

**Files:**

- Create: `packages/game/src/domain/war/journey-plunder.ts`
- Modify: `journey-types.ts` (`JourneyPlunder`, `JourneyPile`, `JourneyState.plunders?`, `piles?`), `journey-burn.ts` (`approachBuilding` – po boji: dostupný → `plunderStep`, prázdný → zapalovat; `burn` – `plundered` v `building-fire`), `journey-raid.ts` (export `carriers`, `roomOf`), `journey.ts` (export `partyStepM` – při kruhovém importu přesunout do nového `journey-pace.ts`)
- Test: `packages/game/src/domain/war/__tests__/journey-plunder.test.ts`

**Interfaces:**

- Consumes: `houseStock` (Úloha 2), `house-plunder` (Úloha 3), `keptGrain` a cíl dům po boji (Úloha 4).
- Produces:

```ts
export interface JourneyPlunder {
  villageId: string;
  dwellingId: number;
  stock: HouseStock; // co v domě zbývá (snímek z `houseStock` při začátku)
  out: HouseStock; // vyneseno celkem
  reported: HouseStock; // už oznámeno vsi (`house-plunder`)
  done?: true; // dům prázdný
}
export interface JourneyPile {
  id: number; // z `nextId`
  villageId: string;
  dwellingId: number;
  cell: GridCell;
  pos: Pos; // `houseDoor`
  food: HouseStock;
}
/** Dojdou muži hloučku `g` ke dveřím `door` (mřížka mapy – `marchReachable`)? */
export function houseReachable(grid: MarchGrid, from: Pos, door: Pos): boolean;
/** Takt plenění skupiny `p` u domu cíle; vrátí true, když je dům prázdný (pak se zapaluje). */
export function plunderStep(
  s: JourneyState,
  p: JourneyParty,
  ctx: TickContext,
  out: TickOut,
): boolean;
/** Muži a vozy hloučků `groups` u hromady si vezmou do nosnosti; vrátí naložené. */
export function loadPile(s: JourneyState, pile: JourneyPile, groups: readonly number[]): HouseStock;
/** Oznámí vsi vynesené od posledního oznámení (`house-plunder` na následující den). */
export function reportPlunder(s: JourneyState, job: JourneyPlunder, out: TickOut): void;
```

- [x] **Step 1: Testy `journey-plunder.test.ts`**
  - `muži nosí po cestách`: 4 muži u dveří, dům 400 kg zrna, cesta 10 m, krok 0,35 m/takt → za takt vynesou `4 × 25 × 0,35 ÷ 20` kg; `stock` ubývá, `pile.food` roste.
  - `vcelku = po kouscích`: 1 × 40 taktů = 40 × 1 = 8 × 5 – stejné `out`, `piles`, události.
  - `ranění, zajatci a muži v boji nenosí`; `ženy nenosí` (jen `line` nebo muž vesničan – `female` ne).
  - `prázdný dům`: `stock` nulový → hned `done`, muži naloží z hromady (`roomOf`), vůz hloučku u domu do `CARTS.loadKg`, zbytek leží; pak `burns` přibude, `building-fire` má `plundered: true`.
  - `house-plunder jednou za den` (při změně dne a při `done`), `ref` jednoznačný.
  - `dům mezitím shořel / zbořen`: plenění skončí, hromada zůstane, útok skončí (`endAttack`).
  - `nedostupný dům` (řeka bez brodu mezi hloučkem a dveřmi): `plunderStep` se nevolá – Úloha 7 (zatím útok skončí).
  - `keptGrain` sníží zrno domu.
- [x] **Step 2:** `npx vitest run packages/game/src/domain/war/__tests__/journey-plunder.test.ts` – FAIL.
- [x] **Step 3:** Implementace podle Rozhodnutí plánu 6–7; podíl potravin ve vynášeném = poměr `stock`; kg taktu omezit zbytkem.
- [x] **Step 4:** Testy `domain/war` – PASS (i `journey-burn.test.ts` – dosavadní zapálení bez plenění v testech postavit s prázdným domem nebo starým bodem).
- [x] **Step 5:** `docs/code/journey.md` – nová sekce „Plenění domu (plán 2026-12-09-house-plunder – Úloha 5 – `journey-plunder.ts`)“; commit `feat(game): muži vyplení dům a pak ho zapálí`.

Hotovo – odchylky:

- **Bez nošení po cestách** – Martin 9. 12. 2026: „Podle mě se tím vynášením z domu moc zabýváš
  a zbytečně za tím hledáš nějakou složitou logiku“. Rozhodnutí plánu 6 v té podobě neplatí: žádné
  kg za takt ani doba chůze, chození dovnitř a ven bude jen animace scény (Úloha 10). Vypleněno je
  v taktu, kdy u domu stojí první muž skupiny (do `WAR.burn.reachM` od středu, živý, nezraněný, ne
  zajatec, skupina nebojuje – ani napadená `engaged`).
- **Bez hromady** – Martin 9. 12. 2026: „Ať nedělají hromadu před domem, ale pokud mají vozy
  s místem, ať to nosí rovnou na vozy a 25kg ať si každý nechá u sebe. Co nepoberou, nechají
  v domě.“ `JourneyPlunder`, `JourneyPile`, `JourneyState.plunders` / `piles`, `reportPlunder`
  ani `loadPile` nejsou; událost `pile-back` a `applyPileBack` (Úloha 3) smazané. `plunderHouse`
  (`journey-plunder.ts`): lidé hloučků u domu (`plunderersIn`) a jejich vozy naloží ze zásob domu
  (`houseStock` bez osiva a bez `keptGrain`) jako kořist nájezdu (`loadFood` – `roomOf`, pak
  `CARTS.loadKg`, skladba do `lootFood`); `house-plunder` nese jen odnesené (nic – bez události).
- **Požár se zbytkem místo `plundered`** – `building-fire.left` (co v domě zůstalo: zásoby domu
  i s osivem − odnesené) místo `plundered: true`; `igniteDwelling(state, day, dwellingId, left?)`,
  stav `disasters.arson.left?: { dwellingId, food }[]` místo `arson.plundered`; `burnDown` spálí
  u vypleněného domu přesně zbytek × min(1, poškození) (`leftLoss`), nejvýš co ves má, a podíl
  podle obyvatel u něj nepočítá. Prázdný dům má `left` nulové. Starší zapalování bez nájezdu dál
  bez `left` (podíl podle obyvatel). `plundered` ani `arson.plundered` nikdo dřív neposílal –
  převod netřeba.
- **`partyStepM` / `journey-pace.ts`, export `carriers`** – nepotřeba (bez cest); z `journey-raid.ts`
  je exportovaný jen `roomOf`. `houseReachable` (`marchReachable`) je připravený pro Úlohy 7–8,
  zatím ho nic nevolá – nedostupný dům dnes ukončí útok (`menAtSite`).
- **Testy** – `journey-plunder.test.ts` podle nového pravidla (naložit, kolik unesou – muži, vůz,
  osivo a odnesené při útěku zůstanou a shoří, prázdný dům, ranění, zajatci a napadená skupina,
  dojití k domu a vcelku = po kouscích 1 × 80 = 80 × 1 = 16 × 5, zaniklý dům); `journey-burn.test.ts`
  (prázdný dům – `left` nulové), `journey-raid.test.ts` (dům vyplení a zapálí se zbytkem),
  `fire.test.ts` (zbytek shoří přesně, nejvýš co ves má; událost s `left` idempotentní),
  `plunder-apply.test.ts` bez hromady. Design `disasters.md` (Co shoří)
  upravený na nové pravidlo; `war.md` a `groups.md` upravené zvlášť.

---

### Úloha 6: Hromada – naložit později a návrat vsi

**Odpadá – Martin 9. 12. 2026 (bez hromady).**

**Files:**

- Modify: `journey-types.ts` (`JourneyCommand` `{ kind: 'load'; partyId: number; pileId: number }`), `journey-parties.ts` (`applyCommand` – větev `load`: cíl hlouček k hromadě, `JourneyParty.loading?: number`), `journey-plunder.ts` (`loadStep`, `returnPiles`), `journey.ts` (`returnPiles` po pohybu a při konci výpravy)
- Modify: `packages/game/src/application/expedition.ts` (`ExpeditionCommand` `load` – hromada výpravy výběru na mapě vůdce, jinak `no-target`)
- Test: `journey-plunder.test.ts`, `packages/game/src/application/__tests__/expedition-load.test.ts` (nový)

**Interfaces:**

```ts
export function loadStep(s: JourneyState, p: JourneyParty, ctx: TickContext): void; // hlouček u hromady naloží (`loadPile`), hromada prázdná – smaže ji, `loading` zmizí
/** Hromady vsí, na jejichž mapě nestojí žádný hlouček výpravy (nebo výprava končí): `pile-back` vsi na následující den, hromada zmizí; zaniklá ves – jen zmizí. */
export function returnPiles(
  s: JourneyState,
  ctx: TickContext,
  out: TickOut,
  ending?: boolean,
): void;
```

- [ ] **Step 1: Testy** – `Naložit`: hlouček s vozem dojde k hromadě, naloží `min(hromada, nosnost)`, `lootFood` po potravinách; `hromada s mužem na mapě zůstane`; `všichni odešli z mapy` → `pile-back` přesně se zbytkem, hromada pryč; `výprava skončila / padli všichni` → `pile-back`; `ves zanikla` (`villageGone`) → žádná událost; `pile-back podruhé nic` (hromada už není); `load` cizí hromady → `no-target`.
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS (`npx vitest run packages/game/src/domain/war packages/game/src/application`).
- [ ] **Step 5:** `docs/code/journey.md` (Plenění domu – hromada), commit `feat(game): hromadu kořisti naloží vůz, jinak ji ves vezme zpět`.

---

### Úloha 7: Zápalné šípy – dům za vodou

**Files:**

- Create: `packages/game/src/domain/war/journey-arrows.ts`
- Modify: `journey-types.ts` (`JourneyBurn.arrows?: true`), `journey-burn.ts` (nedostupný dům → `arrowStep`), `application/expedition.ts` (`verifyBuilding` – důvod bez střelce)
- Test: `packages/game/src/domain/war/__tests__/journey-arrows.test.ts`, `application/__tests__/expedition-bridge.test.ts`

**Interfaces:**

```ts
/** Střelci hloučku: živí nezranění muži rodu (`line`), ne zajatci. */
export function archersOf(s: JourneyState, groups: ReadonlySet<number>): JourneyMember[];
/** Nejbližší místo dosažitelné z `from`, odkud je střed domu `house` v dostřelu (`WAR.combat.bowMinM`–`bowMaxM`); žádné – null. */
export function arrowSpot(grid: MarchGrid, from: Pos, house: Pos): Pos | null;
export function arrowStep(s: JourneyState, p: JourneyParty, ctx: TickContext, out: TickOut): void;
```

- [x] **Step 1: Testy** – `dům za řekou bez brodu`: hloučky se střelcem jdou na `arrowSpot`, v taktu, kdy první střelec stojí v dostřelu, dům chytne → `building-fire` bez `plundered`, `burns[].arrows`; `bez střelce útok skončí`; `srub i dvorec (došky) zapálí šípy stejně`; `vcelku = po kouscích` (týž takt zapálení); `arrowSpot` v pásmu 20–60 m a dosažitelný; `verifyBuilding` – nedostupný dům bez muže rodu → `no-target` s textem „Dům je za vodou a nikdo nemá luk.“.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Útok skupiny na stavbu – zápalné šípy), commit `feat(game): dům za vodou zapálí muži rodu zápalnými šípy`.

Hotovo – odchylky:

- **`arrowStep` jen rozhodne, zapálí volající** – `arrowStep(s, own, t, grid): 'lit' | 'going' | 'none'`
  (bez `ctx` a `out`): `lit` – hlouček se střelcem stojí v dostřelu (`inBowRange`); `going` – hloučky
  se střelcem jdou na své `arrowSpot`; `none` – střelec ani místo není, nebo střelci stojí v cíli mimo
  dostřel. Zapálení (`light` s `arrows`) a konec útoku (`endAttack`) dělá `approachBuilding` – jedno
  místo zapálení, bez kruhového importu. Napadená skupina (`engaged`) nestřílí (jako u plenění).
- **Požár se zásobami přes `left`** – místo „`building-fire` bez `plundered`“ nese událost `left` =
  celé zásoby domu i s osivem (`houseFood` v `journey-plunder.ts` – `houseStock` bez zrna odneseného
  při útěku; sdílí ho i `plunderHouse`), takže dům shoří přesně s tím, co v něm je, ne s podílem
  podle obyvatel spočteným až další den.
- **Dostupnost k středu domu** – `houseReachable(grid, from, house)` k středu domu (cíl ve stavbě
  posune `marchReachable` vedle ní – tam jde i `menAtSite`), ne ke dveřím; dům je dostupný, dojde-li
  k němu některý hlouček skupiny na mapě cíle (`reachable` v `journey-burn.ts`). Skupina mimo mapu
  cíle jde po staru (`menAtSite`).
- **Místo střelby** – `arrowSpot`: střed průchodné buňky v dostřelu ve stejné souvislé oblasti
  mřížky, nejblíž hloučku (ne domu) – střelci ujdou co nejméně; remíza nižší index. Stojí-li
  hlouček už v dostřelu, střílí hned odtud. Nová pomocná `isArcher`, `inBowRange`.
- **Příkaz** – `verifyBuilding`: vůdce výběru k domu nedojde (`houseReachable` na `gridOn`) a nikdo
  z výběru (lidé, rekruti, zajatci – `placesOf`) není střelec → `no-target` s textem. Test
  v `expedition-bridge.test.ts` (řeka kostry mezi brankou a domem).
- **Testy** – `journey-arrows.test.ts`: místo střelby (pásmo, dosažitelné, z dostřelu zůstane, dům
  daleko za řekou – null), dům za řekou zapálí první střelec v dostřelu (`left` = zásoby i s osivem,
  bez `house-plunder` a kořisti, `burns[].arrows`), srub a dvorec, bez střelce (vesničan, raněný muž
  rodu) útok skončí, vcelku = po kouscích 1 × 400 = 400 × 1 = 80 × 5.

---

### Úloha 8: Zápalné šípy v boji nájezdu – dům za hradbou

**Files:**

- Create: `packages/game/src/domain/war/battle-fire.ts`
- Modify: `battle.ts` (`Fighter.fireAt?: { dwellingId: number; pos: Pos }` – střelec nestřílí na lidi, jde na místo střelby přes `commandFighter`), `journey-raid.ts` (`raidStep` – po `raidTick` `fireInBattle`), `journey-burn.ts` (sdílená práce `JourneyBurn` s `arrows`)
- Test: `packages/game/src/domain/war/__tests__/battle-fire.test.ts`

**Interfaces:**

```ts
/** Leží `pos` uvnitř obvodu opevnění boje, které nemá otvor (zavřené brány, bez průlomu – `walls.openings`)? */
export function shutInFort(field: BattleField, b: BattleState, pos: Pos): boolean;
/** Takt šípů v boji: střelci skupin s cílem dům za hradbou dostanou `fireAt` a místo; první střelec v dostřelu dům hned zapálí (`JourneyBurn` s `arrows`, `building-fire`), `fireAt` zmizí. */
export function fireInBattle(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  ctx: TickContext,
  out: TickOut,
): void;
```

- [x] **Step 1: Testy** – `zavřená palisáda`: dům uvnitř, brány zavřené → `shutInFort` true; po prolomení false (pak se dům plení až po boji); `střelec s fireAt nestřílí na obránce` (žádná rána od něj); `první střelec v dostřelu zapálí` → `building-fire` následující den; `střelec padl cestou` – jde další střelec skupiny; `boj skončil` – `fireAt` zmizí; `vcelku = po kouscích`.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS (`npx vitest run packages/game/src/domain/war`).
- [x] **Step 5:** `docs/code/war.md` (boj – šípy na dům), `docs/code/journey.md`; commit `feat(game): dům za hradbou zapálí střelci i během boje`.

Hotovo – odchylky:

- **Střelci v boji** – útočníci s lukem (`Fighter.bow` – v boji ho mají muži rodu podle vsi),
  stav `fight`, z hloučků skupiny s cílem dům. Všichni dostanou `fireAt` naráz (ne jeden po
  druhém) – padne-li jeden cestou, ostatní jdou dál; dům chytne, jak první stojí v dostřelu
  (`inBowRange`). Zapálení přes `lightBuilding` (`journey-burn.ts` – `burns[].arrows`,
  `building-fire.left` = zásoby domu `houseFood`), sdílená práce `JourneyBurn` jako mimo boj.
- **Místo střelby** – `arrowSpot` dostal `accept` (v boji jen buňky mimo `withinWalls` všech
  opevnění bojiště); mřížka bojiště `field.grid`. Chůzi řeší `fightStep` (`approach` s klíčem `fire`),
  `commandFighter` se nemění.
- **`battleWalls`** – nový export `battle.ts` (stěny taktu: `breachedForts`, `closedGates`,
  `moatFills`) pro `shutInFort`.
- **Bez střelce v boji** se nic neděje (útok nekončí) – dům po vyhraném boji vyplení, nebo
  nedojdou-li, zápalné šípy mimo boj (Úloha 7). Důvod „Dům je za hradbou a nikdo nemá luk.“
  use-case zatím nevrací (`verifyBuilding` by potřeboval stav boje nájezdu) – patří ke kurzoru
  (Úloha 11).
- **Testy** – `battle-fire.test.ts`: `shutInFort` (brána otevřená a zavřená, venku, bez hradby –
  průlom pokrývá `battleWalls` jako takt boje), střelec s `fireAt` nestřílí a jde na místo (bez
  něj týž střelec obránce zasáhne), dům za palisádou bez brány zapálí střelec ještě v boji
  se zásobami a `fireAt` pak zmizí, bez muže rodu nikdo nestřílí, vcelku = po kouscích (po 1 a po 7
  taktech).

---

### Úloha 9: Pohled – plenění, hromady, šípy

**Files:**

- Modify: `packages/game/src/application/journey-view.ts` (`PartyView.groups[].plundering?: { door: Pos; house: Pos }`, `.arrows?: Pos`; `ExpeditionVisitor.piles`, `.groups[].plundering` / `.arrows`), `packages/game/src/application/expedition-view.ts` (`ExpeditionView.piles: PileView[]`), `journey-plunder.ts` (`plunderingAt(s, g)`, `journeyPiles(s, villageId)`), `journey-arrows.ts` (`arrowsAt(s, g)`)
- Test: `packages/game/src/application/__tests__/expedition-view.test.ts`, `journey-view.test.ts`

**Interfaces:**

```ts
export interface PileView {
  id: number;
  villageId: string;
  pos: Pos;
  kg: number;
}
export function plunderingAt(s: JourneyState, g: JourneyGroup): { door: Pos; house: Pos } | null;
export function arrowsAt(s: JourneyState, g: JourneyGroup): Pos | null;
export function journeyPiles(s: JourneyState, villageId: string): PileView[];
```

- [x] **Step 1: Testy** – vlastní výprava vidí `piles` a `plundering`; vlastník vsi (`expeditionVisitorsOn`) vidí hromady u svých domů i bez dohledu (jako `wrecks`); cizí výprava hromady nevidí; střelci `arrows`.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Rozkazy a pohled), commit `feat(game): pohled na plenění, hromady a šípy`.

Hotovo – odchylky (jeden commit s Úlohami 10–11 – `feat(web): plenění a zápalné šípy ve scéně`):

- **Bez hromad** (Úloha 6 odpadla – Martin 9. 12. 2026): `PileView`, `journeyPiles` ani
  `ExpeditionView.piles` nejsou. Plenění i zapálení je v jednom taktu a útok hned skončí – pohled
  proto nečte cíl útoku, ale záznam `burns`: `JourneyBurn.at` (nová volitelná část – mapa, střed domu,
  u vypleněného domu i dveře `houseDoor`, který dostal volitelnou mapu `cell`) zapíše zapálení.
- **`plunderingAt(s, g)`** (`journey-plunder.ts`) – `{ door, house }`, když hlouček stojí do
  `WAR.burn.reachM` od domu, který výprava dnes vyplenila a zapálila (bez `arrows`), a má nosiče;
  **`arrowsAt(s, g)`** (`journey-arrows.ts`) – `{ house, archers }` (počet střelců hloučku), stojí-li
  hlouček v dostřelu domu, který dnes zapálily šípy. Obojí jen do konce dne zapálení (pak dům hoří ve
  vsi). Pohled `PartyView.groups[]` i `ExpeditionVisitor.groups[]` (`plundering`, `arrows`).
- **Testy** – `journey-plunder.test.ts`, `journey-arrows.test.ts` (pohled), `journey-view.test.ts`
  (hostitel vidí muže u dveří i střelce); dosavadní testy `burns` porovnávají s `at` (nebo
  `toMatchObject`).

---

### Úloha 10: Scéna – nosiči, hromada, Naložit

**Files:**

- Create: `apps/web/lib/scene/loot-piles.ts` (`LootPileRenderer` – pytle a sudy, velikost podle kg; model z 0 A.D. nebo CC0 se zdrojem v `LICENSES.md`)
- Modify: `apps/web/lib/scene/journey-riders.ts` (`plunderFormation` – muži chodí mezi hromadou a dveřmi, tam s prázdnou rukou, zpět s pytlem; vedle `lightFormation`), `apps/web/lib/journey-wrecks.ts` (hromady návštěvníků do scény vlastníka), `apps/web/lib/scene/landscape-scene.ts`, `apps/web/lib/scene/journey-orders.ts` (`pileClick` – pravé tlačítko vybraných na hromadu = `load`), `apps/web/lib/expedition-input.ts` (`parseLoad`), `apps/web/lib/village-view-chronicle.ts` („Nepřítel vyplenil dům.“), `apps/web/lib/village-notices.ts`
- Create: `apps/web/e2e/house-plunder.spec.ts` (projekt `worker`)
- Test: `apps/web/lib/scene/__tests__/journey-riders.test.ts`, `journey-orders.test.ts`, `apps/web/lib/__tests__/expedition-input.test.ts`, `village-notices.test.ts`

- [x] **Step 1: Unit testy** – `plunderFormation`: polovina mužů jde ke dveřím, polovina zpět s nákladem, poloha podle času taktu (deterministicky ze `seed`); `pileClick` → `{ kind: 'load', pileId }`; `parseLoad`; kronika a upozornění.
- [x] **Step 2:** FAIL → **Step 3:** implementace (kreslit jen při změně – hromada se mění s pohledem, chůze nosičů v `animate()` taktem `WATER_FPS`).
- [x] **Step 4:** e2e `house-plunder.spec.ts` – Útok na dům cizí vsi bez obránců → muži nosí (hromada roste – zrychlit zápisem `plunders[].stock` jako `building-burn.spec.ts` zapisuje `burns[].done`), dům hoří, hromada leží; Naložit vozem – hromada menší; Domů – ves má hromadu zpět v zásobách. `npm run test:e2e` – PASS.
- [x] **Step 5:** `docs/code/journey.md` (Web, Scéna cizí mapy), `docs/code/scene-village.md`, `docs/code/web-ui.md`; snímek na konci menší; commit `feat(web): plenění domu ve scéně – nosiči a hromada`.

Hotovo – odchylky:

- **Bez hromady a Naložit** (Martin 9. 12. 2026) – `loot-piles.ts`, `pileClick`, `parseLoad` ani
  hromady návštěvníků nejsou; kronika „Nepřítel vyplenil dům.“ už byla z Úlohy 3.
- **Nosiči jen jako animace** (Martin 9. 12. 2026: chození dovnitř a ven je jen animace) –
  `plunderRun` (`journey-riders.ts`): hlouček u vypleněného domu stojí čelem k domu, nejvýš
  `PLUNDER_RUNNERS` (3, návrh Clauda – „pár mužů“) pěších nezraněných mužů jde ke dveřím, chvíli
  stojí ve dveřích, vrátí se s nákladem (klip `carry`) a chvíli stojí; každý v jiné fázi, poloha jen
  z výkonového času (bez stavu, žádný `seed`). Hraje do vzplanutí domu (konec dne zapálení). Volá ho
  `JourneyGlide.at` (scéna kreslí v taktu animací, dokud stojí postavy); při omezeném pohybu jeden
  snímek – nosiči střídavě ve dveřích a s nákladem v půli cesty (`still`), střelci s nataženým lukem.
- **e2e** `house-plunder.spec.ts` – Útok tlačítkem na dům B ve válce (zápisem, jako
  `building-burn.spec.ts`), po vyhraném nájezdu `house-plunder` i `building-fire`; worker se zastaví
  v den zapálení – výprava nese kořist (`lootKg`, `lootFood`), `burns[].at` s dveřmi, ve scéně muž
  s nákladem (`journeyScene` – `work: 'carry'`); události se přesunou na poslední den vsi a ves B
  má v kronice vyplenění i požár od nepřítele. Ves B má zrno nad osivo (`storesKg` zápisem – osivo
  nové vsi je přes tunu a plenění ho nebere).
- **`building-burn.spec.ts` opravený** – od Úlohy 4 je Útok na dům nájezd a vojvoda sám ho proti vsi
  B (vojvoda a čtyři synové) prohrál (zajetí), útok na stavbu tak nikdy nezačal. Obě e2e teď vyšlou
  vojvodu s muži a dvěma vesničany jako `group-raid.spec.ts` – ves B uteče, nájezd je vyhraný.

---

### Úloha 11: Scéna – zápalné šípy a důvod u kurzoru

**Files:**

- Modify: `apps/web/lib/scene/battle-fx.ts` (`MissileKind` + `'fire-arrow'` – šíp s plamenem), `apps/web/lib/scene/journey-riders.ts` (střelci na místě střelby – `arrowShots` po `WAR.combat.bowSeconds`), `apps/web/components/game/village-game/use-expedition-orders.ts` (důvod serveru u kurzoru – „Dům je za vodou a nikdo nemá luk.“, „Dům je za hradbou a nikdo nemá luk.“)
- Modify: `apps/web/e2e/house-plunder.spec.ts` (dům za řekou – šípy)
- Test: `apps/web/lib/scene/__tests__/battle-fx.test.ts`, `journey-riders.test.ts`

- [x] **Step 1:** Unit testy – `fire-arrow` let jako `arrow`, s plamenem; střelci bez `arrows` nestřílí.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** unit + e2e (dům za řekou: Útok s mužem rodu → šípy a požár; bez něj důvod u kurzoru) – PASS.
- [x] **Step 5:** `docs/code/journey.md`, `docs/code/web-ui.md`; commit `feat(web): zápalné šípy ve scéně`.

Hotovo – odchylky:

- **Šípy bez stavu** – `fireArrowShots` (`battle-fx.ts`): každý střelec po `WAR.combat.bowSeconds`
  (posun podle klíče), let rychlostí `ARROW_M_S` obloukem jako šíp na střechu (`ROOF_LIFT_M` 2,5 m,
  rozptyl 1,5 m – návrh Clauda); `fireArrowReleased` – klip `bow-release` 0,6 s po výstřelu, jinak
  `bow-draw`. `shootFireArrows` (`journey-riders.ts`) vybere střelce hloučku (muži rodu `look: 'line'`,
  doplnění dalšími muži do počtu z pohledu – vzhled `line` je u cizích jen přibližný). army-renderer
  kreslí dřík jako šíp a na hrotu svítící plamen (`FLAME_AHEAD_M`, bez světla scény).
- **Šípy v boji nájezdu** (dům za hradbou, Úloha 8) scéna nekreslí – boj kreslí bojovníky, ne
  hloučky; dům chytne podle hry.
- **Důvod u kurzoru** – server (`verifyBuilding` – `arrowRefusal` v `battle-fire.ts`): dům uvnitř
  opevnění vsi (`battleForts`, `withinWalls`) a vůdce venku – „Dům je za hradbou a nikdo nemá luk.“,
  jinak „Dům je za vodou a nikdo nemá luk.“; chybu rozkazu ukáže kurzor (`showError`) – v
  `use-expedition-orders.ts` změna netřeba.
- **e2e bez šípů** – krajina e2e řeku bez brodu u vsi nemá (šípy a důvody hlídají unit testy:
  `journey-arrows.test.ts`, `battle-fire.test.ts`, `expedition-bridge.test.ts`).

---

## Co se oproti dnešku změní

- Nájezd po vyhraném boji **nebere jídlo „z vsi“** (dnes `raidLoot` – zásoby do nosnosti naráz); jídlo je jen v domech, na které hráč klikne. Dobytek, zajatci a nalezené jámy jako dnes (jámy – Otázka 1).
- **Útok na dům je nájezd i v míru** (dnes v míru Útok na ves, za války jen zapálení bez boje); dům se napřed vyplení, pak zapálí; za vodou či hradbou ho zapálí muži rodu šípy.
- **Požár** (i náhodný) bere zásoby domu podle obyvatel (dnes ÷ počet obydlí) a pálí i víno; vypleněný dům shoří bez zásob.
- **Kořist nese i víno** (`wineL`).
- Ve scéně nové hromady před domy, nosiči a zápalné šípy; pravé tlačítko na hromadu = Naložit.

## Otázky pro Martina – rozhodnuto jako návrh Clauda (9. 12. 2026)

Martin 9. 12. 2026 k otázce o době plenění: „Omg, proč je tohle důležité?“ – drobnosti, které plynou
z jeho řádků, Martinovi nepokládat. Všech pět bodů platí podle doporučení jako návrh Clauda (Úloha 1 je
zapíše do `groups.md`); bod 1 zatím po staru (jámy jako dnes), jáma jako dům je pozdější rozšíření.

1. **Obilné jámy při nájezdu** (většina zrna vsi je v jamách – fields.md, Změna 8. 12. 2026). Dnes útočník jámu, kterou najde (30 % za den ve vsi), vybere celou do nosnosti na konci boje. Doporučení: **jáma jako dům** – nalezenou jámu muži vyplení po cestách (25 kg, hromada u jámy, ves si ji vezme zpět), nezapaluje se. Do odpovědi plán nechává jámy jako dnes.
2. **Zápalné šípy – dostřel a kdy dům chytne.** Návrh Clauda: střelec střílí z dostřelu dnešního luku (20–60 m – war.md, Souboj mužů) a doškový dům chytne hned, jak první střelec stojí na místě v dostřelu – stejně jako muž u došků (Martin 9. 12. 2026: zapálení bez doby práce). Doporučení: ano (žádné nové číslo). Šindel se rozhodne se šindelovou střechou.
3. **Plení se až po boji?** Návrh Clauda: dokud obránci bojují, muži bojují; plenit začnou, až drží ves (jako dnešní kořist po boji); jen dům za zavřenou hradbou zapalují střelci i během boje. Doporučení: ano – plenění uprostřed boje by znamenalo vytahovat muže z boje muž po muži.
4. **Útok na jinou věc vsi než dům** (člověk, ohrada, pole) – návrh Clauda: nájezd bez plenění (boj, zajatci, dobytek); jídlo jen z domů, na které hráč klikne. Doporučení: ano.
5. **Kdy si ves hromadu vezme zpět** – návrh Clauda: den po tom, co z mapy vsi odejde poslední hlouček výpravy, která hromadu vynesla; dokud tam útočníci stojí, je jejich (Naložit). Doporučení: ano.
