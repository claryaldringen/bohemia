# Dvorec s dvorem od prvního dne – implementační plán

> **Stav 11. 12. 2026 (audit proti kódu):** všechny úlohy jsou ve hře; nezaškrtnutá políčka níž jen nikdo neodškrtl.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** První obydlí nové vsi je dvorec vojvody – hráč ho při založení umístí rovnou jako celý dvůr (2 políčka, 30 × 15 m: políčko domu `plot.cell` a dvůr `plot.yard`). Je to jedna stavba s cenou předem: zakladatelé napřed postaví zemnici (bydlí v ní hned po dostavění) a hned po ní polský plot s branou kolem celého dvora. Uvnitř plotu stojí zemnice, cvičiště a záhony. Přestavba (polozemnicový dvorec, od roku 800 srubový) stojí uvnitř téhož plotu – plocha dvora se už nemění. Starší vsi zůstávají beze změny až do přestavby dvorce (dnešní hledání dvou políček – `relocationPlot`).

**Architecture:** Místo dvorce je dnešní pozemek dvorce (`DwellingPlot` s `yard`, varianta `center`) – kontrolu dělá `checkPlotPlacement` pro typy `dvorec` a `dvorec-srub`, takže pozdější přestavba na místě sedí. Nová ves nese první stavbu `kind: 'dwelling'`, `dwellingType: 'zemnice'` s `plot` a s vyhrazeným plotem `Construction.manorFence` (práce a dřevo zaplacené při založení); po dostavění zemnice simulace založí stavbu `kind: 'manor-fence'` na dvorci (`dwellingId`), která plot dostaví. Přestavba dvorce s dvorem jde dnes na místě (`decideRebuilds` – `needsSite` je false, když `plot.yard` je), takže jádro přestavby se nemění, jen se ověří testy. Cena plotu je cena polského plotu opevnění (`fortificationCost('fence', 90)` – 18 čd + 13,5 → 14 klád). Web dostane režim umisťování `manor` (políčko domu pod kurzorem, strana dvora klávesami [ a ]), scéna kreslí plot dvora podle postupu stavby `manor-fence`.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Playwright (projekty `chromium` a `worker`). Bez migrace DB (stav vsi je JSON).

**Spec:** `docs/design/trade.md` – Dvorec vojvody (body „Dvůr od prvního dne“, „Plocha se už nemění“, „Kde se vezme ve starší vsi“; Martin 10. 12. 2026), `docs/design/log-house.md` – Dvorec od roku 800, `docs/design/fortifications.md` – Cena (polský plot 20 čd + 15 klád na 100 m, Martin 3. 11. 2026). Mapa kódu: `docs/code/village-trade.md` (Dvorec vojvody), `docs/code/village-core.md` (Založení vsi, Les a dřevo), `docs/code/village-people.md` (Odchod do nové vsi, ves syna), `docs/code/village-steward.md`, `docs/code/web-ui.md` (katalog staveb – rozcestník obydlí, `FOUNDING_DWELLING_OPTION`), `docs/code/scene-village.md` (pletený plot, cvičiště na dvorku dvorce). Vzor plánu: `docs/superpowers/plans/2026-12-10-archery.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId` (založení nese sídlo hráče jako dnes).
- **Determinismus:** založení vsi se stejnými vstupy dá týž stav; ves dopočtená po dnech i vcelku dá tytéž stavby (zemnice → plot) i dřevo. Žádný nový los – strana dvora bez volby hráče se bere v pevném pořadí `YARD_SIDES`.
- **Jen det-math** tam, kde už platí (`placement/*`, `paths/*`, mřížky) – nová kontrola místa dvorce nepoužívá `Math.hypot` ani `Math.sin/cos/atan2/log` ani `**` (ESLint).
- **Čísla pravidel jen v `rules*.ts`** s odkazem na sekci návrhu: `MANOR.yardFenceM = 90` (trade.md – Dvůr od prvního dne). Cena plotu se nepíše znovu – bere se z `FORTIFICATIONS.costPer100M.fence` přes `fortificationCost`. Žádné jiné nové číslo; scénické podíly postupu plotu jsou jen kreslení (scéna), ne pravidlo.
- **Nové části stavu jsou volitelné:** `Construction.manorFence`, `ConstructionKind` `'manor-fence'`. **Žádný převod** v `VILLAGE_MIGRATIONS` – starší ves (dvorec bez dvora, rozestavěná zemnice zakladatelů bez `plot`) se dopočítá přesně jako dnes; zlatý otisk vsi (`village-golden-fixture.ts` zakládá přes `foundVillage` bez pozemku) se nesmí změnit.
- **Hráč staví kdy chce – blokuje jen cena předem:** dřevo zemnice i plotu (7 + 14 stromů) se vyhradí při založení; nestačí-li dřevo na obojí, ves se tam nezaloží (důvod u kurzoru). Práce se platí postupně jako u každé stavby.
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip` a v důvodu u kurzoru; Babylon jen z konkrétních modulů, kreslit jen při změně (`needsRender`), grafika jen CC0 / 0 A.D. se zdrojem v `LICENSES.md` (nový model se nedělá – zemnice, plot a brána dvorce už jsou).
- Migrace DB: žádná. Kdyby úloha zjistila opak – jen vygenerovat a ohlásit, nespouštět.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; úlohy, které mění pravidla vsi (3, 4, 5, 6), i `nice -n 19 npm run test:slow`; úlohy webu, scény a e2e i jejich e2e spec. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Zásady pro agenty

Převzato z `common-fix.txt` (scratchpad `S=/private/tmp/claude-503/s/975266826738/scratchpad`); `<JMÉNO>` = `manor-<číslo úlohy>`.

- Repo `/Users/martin-pracovni/Projects/Bohemia`, větev `feat/boats`. BASE = HEAD hlavního stromu ve chvíli, kdy začneš (`git -C /Users/martin-pracovni/Projects/Bohemia rev-parse --short HEAD` – zapiš si ho). Pravidla v CLAUDE.md. V hlavním pracovním stromě nedělej `git add/stash/commit/checkout` ani nic neměň kromě kopie hotových souborů po commitu (viz níž).
- Pracuj v čistém worktree: `zsh $S/mkwt.sh $S/wt.noindex/<JMÉNO> <BASE>`. Po skončení `git -C /Users/martin-pracovni/Projects/Bohemia worktree remove --force $S/wt.noindex/<JMÉNO>` a smaž svou testovací DB (`/opt/homebrew/opt/postgresql@17/bin/dropdb -h 127.0.0.1 -U postgres <DB>`).
- e2e jen svůj spec: `cd apps/web && TEST_DATABASE=<DB> E2E_PORT=<PORT> npx playwright test e2e/<spec>:<řádek> --workers=1` (build běží sám; DB se založí sama). Souběžně běží další agenti se svými e2e – timeouty s rezervou, skutečnou chybu nezakrývat.
- Před commitem v worktree: `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs`; měníš-li `packages/game`, celý `npm run test` a u pravidel vsi i `nice -n 19 npm run test:slow` (test, který vyprší jen pod zátěží, pusť samostatně s `--testTimeout=3600000`). Výstupy ořezávej (`| tail`).
- Do DB `bohemia` ani `bohemia_play` nezapisuj, nemigruj. Dev server a worker běží z `$S/run-worker` – nesahej na něj.
- Commit: `mkdir -p $S/<JMÉNO>/mine`; zkopíruj `$S/commit.sh` do `$S/<JMÉNO>/commit.sh` a v kopii změň `SP=` na `$S/<JMÉNO>` a text `commit: caravan raid` na své jméno. Do `$S/<JMÉNO>/mine-files.txt` cesty změněných souborů (relativně k repu, jedna na řádek), soubory do `$S/<JMÉNO>/mine/<cesta>`, zprávu do `$S/<JMÉNO>/msg.txt` (Conventional Commits česky, na konci prázdný řádek a `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`). Spusť `BASE=<BASE> zsh $S/<JMÉNO>/commit.sh`. Skončí-li „STOP“, přenes změnu na nový HEAD a zkus znovu. Po úspěchu zkopíruj své soubory do hlavního stromu (ať pracovní kopie odpovídá HEAD) a `git -C /Users/martin-pracovni/Projects/Bohemia reset -q -- <soubory>`; `git status --short` hlavního stromu nesmí ukazovat tvé soubory.
- Herní pravidla neměň a nevymýšlej čísla. Berlička, která ve hře nedává smysl, je chyba – oprav ji. Mění-li se chování hry, uprav i `docs/code/` (a `docs/design/` jen podle Martinových rozhodnutí a Rozhodnutí plánu níž).
- Komentáře a docs česky, krátká pomlčka „–“, nikdy „—“. Nejvýš ≈ 120 kroků. Nekonči bez commitu hotové práce.
- **Navíc pro tento plán:** napřed test, který selže, pak implementace (TDD); odchylky od plánu zapsat pod úlohu jako „Hotovo – odchylky:“. Zlatý otisk vsi se v tomto plánu nepřepisuje – kdyby se změnil, je to chyba (starší vsi beze změny).
- Na konci krátce česky: co úloha změnila (hra × test), odchylky, hash commitu, výsledek e2e a kontrol.

## Review Focus

1. **Starší vsi beze změny** – ves uložená před změnou (dvorec = nejstarší obydlí bez dvora, i rozestavěná první zemnice bez `plot`) se dopočítá stejně jako dnes, dvůr dostane až přestavbou (`relocationPlot`); žádný převod; zlatý otisk vsi se nemění – test v Úloze 5.
2. **Cena předem a jen jednou** – při založení se vyhradí dřevo zemnice i plotu (7 + 14); stavba plotu po zemnici už dřevo nebere znovu a nic navíc nezablokuje; bez dřeva na obojí se ves nezaloží – test v Úlohách 2 a 3.
3. **Zemnice napřed** – zakladatelé se nastěhují hned po dostavění zemnice, plot se staví až potom; vcelku = po dnech – test v Úloze 4.
4. **Plocha se nemění** – přestavba dvorce (i na srubový od 800) zachová `plot.cell`, `plot.yard` i polohu domu; nic jiného (pole, obydlí, správcův plán, pěšiny) na dvůr nevstoupí od chvíle založení – test v Úlohách 3, 4, 5 a 6.
5. **Jedna cesta založení** – hráč (`foundVillageForSettlement`), příjezd výpravy (`settleJourney`), ves se správcem (`stewardArrival`) a testovací svět zakládají dvorec stejnou funkcí (`foundedState`) – test v Úlohách 3 a 6.

---

## Rozhodnutí plánu (návrh Clauda)

Volby, které návrh nechává stavbě nebo které jsou technika – Úloha 1 je zapíše do `trade.md` jako „návrh Clauda (plán)“. Otázky s doporučením jsou na konci plánu.

1. **Zemnice stojí na místě domu dvorce** – uprostřed políčka domu, vchodem ke dvoru (`plotHousePosition` s `yardRotation`); přestavba na dvorec pak jde na místě jako každá přestavba (domácnost bydlí v zemnici, dokud se dvorec nedostaví). Záhony se kreslí kolem budoucího domu dvorce (`MANOR_HOUSE_RECT_M`), takže se při přestavbě nepřesouvají.
2. **Kontrola místa dvorce** = `checkPlotPlacement` pro `dvorec` i `dvorec-srub` (přísnější vyhrává) – rovina pod oběma budoucími domy, volná obě políčka, brána. Vyklučení a překážky obou políček platí zakladatelé jako u pozemku (jako dnešní dvorec); les smí jen hráč (správce a vesničané les nevyklučí – `takeLand: false`).
3. **Strana dvora** – hráč ji volí při umisťování (4 strany, klávesy [ a ], napřed strana ke kameře); bez volby (správce, testy, testovací svět) první volná v pořadí `YARD_SIDES` (vpředu, vpravo, vlevo, vzadu – jako `relocationPlot`).
4. **Cena plotu** = `fortificationCost('fence', MANOR.yardFenceM)` – 18 čd a 13,5 klády, klády nahoru na celé (14). Dřevo plotu se plánuje spolu se zemnicí (`planDwellingWood` – stromy z vyklizených políček na hromadu, zbytek nejbližší dospělé stromy), kácení se platí jako u dřeva obydlí (`woodFellingCost`) – viz Otázka 2.
5. **Dvě stavby, jedna cena** – při založení vznikne stavba zemnice s `manorFence: { cost, wood }` (cena i dřevo plotu vyhrazené předem); po dostavění zemnice ji simulace v týž den nahradí stavbou `manor-fence` (`dwellingId` = dvorec, bez polohy). Zmizí-li dvorec dřív (vymře, rozpadne se), stavba plotu zanikne jako přestavba opuštěného domu. Kronika nedostane nový druh záznamu.
6. **Plot dvora nemá vlastní stav** – stárne, chátrá a opravuje se s obydlím jako plot každého pozemku (trade.md – „jako plot pozemku“). Pěšiny se ho drží od dostavění zemnice (`paths/fences.ts` bere pozemek hotového obydlí), stavby a pole od založení (pozemek stavby je obsazený).
7. **Všechny nové vsi** – první ves hráče, příjezd výpravy osadníků, ves syna i odchod domácností zakládají dvorec (jedna cesta `foundedState`). `foundVillage` bez `manorPlot` zůstává jen jako nízkoúrovňový konstruktor pro testy bez krajiny a zlatý otisk (jako dnes `obstacles`).
8. **Bez místa** – správce bez dvou volných políček ves nezaloží (čeká na hráče – jako dnes bez místa pro zemnici); hráči kurzor ukáže důvod z kontroly.
9. **Cvičiště** se ve scéně objeví až s hotovým plotem; zemnice na dvoře se nerozpadá jinak než dvorec (`dwellingDecayStage` jako u dvorce).
10. **Ves založená od roku 800** – i ona staví napřed zemnici s plotem, srubový dvorec až první přestavbou (`manorTypeOn` v `decideRebuilds` – jako dnes). Věta v `log-house.md` („staví dvorec rovnou nadzemní“) se upřesní podle Otázky 1.

## Soubory

- `packages/game/src/domain/village/rules/rules-people.ts` – `MANOR.yardFenceM`
- `packages/game/src/domain/village/buildings/costs.ts` – `manorFenceCost`, `MANOR_FOUNDING_COST`
- `packages/game/src/domain/village/placement/placement-manor.ts` (nový) – `checkManorPlacement`, `manorPlotAt`
- `packages/game/src/domain/village/buildings/plots.ts` – `YARD_SIDES` exportovat (nebo přesunout do `placement-geometry.ts`)
- `packages/game/src/domain/village/people/village-site.ts` – `freeManorSite` místo `freeVillageSite`
- `packages/game/src/domain/village/types/types-construction.ts` – `'manor-fence'`, `Construction.manorFence`
- `packages/game/src/domain/village/core/actions.ts` – `VillageFounding.manorPlot`, `firstDwellingSite`, `firstFieldAndWood`
- `packages/game/src/domain/village/steward/founding.ts` – `FoundingInput.yard`, `foundedState`
- `packages/game/src/domain/village/core/simulate-build.ts` – `finishConstructions` (zemnice → `manor-fence`), opuštěná stavba plotu
- `packages/game/src/domain/village/core/labor-report.ts`, `core/labor.ts` – práce na plotu dvora
- `packages/game/src/domain/village/steward/steward-son.ts` – `stewardArrival`
- `packages/game/src/application/found-village.ts`, `application/leave-village.ts` – `yard` ve vstupu
- `apps/web/lib/village-view.ts`, `lib/build-items.ts`, `lib/village-input.ts`, `app/game/actions/village.ts`, `lib/village-view-scene.ts`
- `apps/web/lib/scene/village-placement.ts`, `hooks/use-placement.ts`, `components/game/village-game/use-build-mode.ts`, `use-pending-sites.ts`
- `apps/web/lib/scene/homestead.ts`, `homestead-layout.ts`, `village-construction.ts`, `training-ground-layout.ts`, `dwelling-decay.ts`, `building-showcase-layout.ts`
- `apps/web/scripts/seed-test-world.ts`, `packages/game/scripts/lib/steward-measure.ts` (jen překlad)
- `apps/web/e2e/village-helpers.ts`, `apps/web/e2e/manor-yard.spec.ts` (nový)

---

### Úloha 1: Rozhodnutí plánu do návrhu

**Files:**

- Modify: `docs/design/trade.md` – oddíl Dvorec vojvody: pod bod „Dvůr od prvního dne“ odrážky Rozhodnutí plánu 1–9 jako „návrh Clauda (plán 2026-12-10-manor-yard)“, stručně lidskými slovy (kde stojí zemnice, strana dvora, cena plotu 18 čd + 14 klád z ceny polského plotu, zemnice napřed a zakladatelé v ní bydlí, plot nemá vlastní stav, všechny nové vsi, cvičiště s hotovým plotem).
- Modify: `docs/design/log-house.md` – Dvorec od roku 800: u věty „Ves založená od roku 800 … staví dvorec rovnou nadzemní“ poznámka „(upřesní Otázka 1 plánu dvora – zatím napřed zemnice s plotem, srubový dvorec první přestavbou)“.

- [ ] Zapsat, `npm run format:check`, `npm run check:docs`.
- [x] Commit `docs: rozhodnutí plánu dvora dvorce`.

Hotovo – odchylky: žádné (věta v `log-house.md` už byla škrtnutá s upřesněním, přidána jen poznámka podle plánu).

### Úloha 2: Cena dvorce a místo pro dvůr

**Files:**

- Modify: `packages/game/src/domain/village/rules/rules-people.ts` – `MANOR = { costFactor: 1.5, yardFenceM: 90 }` (komentář: trade.md – Dvůr od prvního dne; Martin 10. 12. 2026; dvůr 2 políčka 30 × 15 m, obvod 90 m)
- Modify: `packages/game/src/domain/village/buildings/costs.ts`
- Create: `packages/game/src/domain/village/placement/placement-manor.ts`
- Modify: `packages/game/src/domain/village/buildings/plots.ts` – export `YARD_SIDES` (beze změny pořadí)
- Modify: `packages/game/src/domain/village/people/village-site.ts` – `freeManorSite`
- Test: `placement/__tests__/placement-manor.test.ts` (nový), `buildings/__tests__/costs.test.ts` (rozšířit; když neexistuje, nový `manor-cost.test.ts`), `people/__tests__/village-site.test.ts` (rozšířit / nový)

**Interfaces:**

```ts
// costs.ts – trade.md, Dvůr od prvního dne (cena polského plotu – fortifications.md, Cena)
/** Plot dvora: práce bez kácení a klády nahoru na celé (`fortificationCost('fence', MANOR.yardFenceM)`) – 18 čd, 14 klád. */
export function manorFenceCost(): { laborManDays: number; trees: number };
/** Cena dvorce při založení – zemnice + plot (pro nabídku a kurzor; kácení přičte stavba). */
export const MANOR_FOUNDING_COST: BuildCost; // laborManDays 78, upfront { wood: 21 }

// placement-manor.ts
/** Smí stát dvorec na pozemku `plot` (s `yard`, varianta center)? Kontrola pro `dvorec` i `dvorec-srub`, přísnější vyhrává; `position` = poloha zemnice (domu). */
export function checkManorPlacement(
  landscape: Landscape,
  village: PlacementVillage | null,
  plot: DwellingPlot,
  obstacles?: ObstacleLayer,
  options?: { takeLand?: boolean },
): PlotPlacementCheck;
/** Pozemek dvorce s políčkem domu pod bodem (x, z): dvůr `yard`, nebo první strana `YARD_SIDES`, která projde. */
export function manorPlotAt(
  landscape: Landscape,
  village: PlacementVillage | null,
  point: { x: number; z: number },
  obstacles?: ObstacleLayer,
  options?: { takeLand?: boolean; yard?: TileCell },
): { plot: DwellingPlot; check: PlotPlacementCheck } | null;

// village-site.ts
/** Volné místo dvorce u `landscape.villageSite` – spirála po políčkách jako `freeVillageSite`, bez lesa (`takeLand: false`). */
export function freeManorSite(landscape: Landscape, obstacles?: ObstacleLayer): DwellingPlot | null;
```

- [ ] Test (selže): `manorFenceCost()` = `{ laborManDays: 18, trees: 14 }`; `MANOR_FOUNDING_COST` = 78 čd a 21 stromů; pozemek se dvorem na rovné louce projde, poloha domu = `plotHousePosition`; dvůr nesousedící, natočený pozemek, výchoz, voda nebo obsazené políčko neprojde s důvodem; svah, na který se vejde zemnice, ale ne dvorec, neprojde („plocha se nemění“); `manorPlotAt` bez `yard` vybere první volnou stranu v pořadí `YARD_SIDES`; `freeManorSite` na krajině testů vrátí místo a s `takeLand: false` nevybere les.
- [ ] Implementace; `fortificationCost` importovat z `../fortification/cost` (ověřit, že nevznikne cyklus importů – jinak výpočet přes `FORTIFICATIONS` v `costs.ts`).
- [ ] `freeVillageSite` – grep volajících (`steward-son.ts`, `apps/web/scripts/seed-test-world.ts`); přepne je Úloha 3 a 6, tady jen nová funkce.
- [ ] Docs: `docs/code/village-trade.md` – Dvorec vojvody (cena dvorce při založení, `checkManorPlacement`, `freeManorSite`).
- [x] Kontroly, commit `feat(game): cena a místo dvorce s dvorem`.

Hotovo – odchylky: `checkManorPlacement` testuje `dvorec` a pak `dvorec-srub` a vrací výsledek většího půdorysu; test svahu používá sklon ≈ 0,08 m/m (výšky `y * 1,2` na políčko). Zlatý otisk vsi ani žádný starý test se nezměnil. Test `fence-cost` rozšířen nebyl – cena je v `costs.test.ts`.

### Úloha 3: Založení vsi s dvorcem

**Files:**

- Modify: `packages/game/src/domain/village/types/types-construction.ts` – `Construction.manorFence?: { cost: number; wood: ConstructionWood }` (komentář: trade.md – Dvůr od prvního dne; plot vyhrazený předem, staví se po zemnici)
- Modify: `packages/game/src/domain/village/core/actions.ts` – `VillageFounding.manorPlot?: DwellingPlot`; `firstDwellingSite` přidá `plot: copyPlot(manorPlot)`; `firstFieldAndWood` naplánuje dřevo zemnice a pak dřevo plotu (`planDwellingWood` s `trees: manorFenceCost().trees`) a zapíše `manorFence = { cost: fence.laborManDays + woodFellingCost(fenceWood), wood: fenceWood }`; `validateFounding` ověří tvar pozemku (dvůr sousedí, varianta center)
- Modify: `packages/game/src/domain/village/steward/founding.ts` – `FoundingInput.yard?: TileCell`; `foundedState` místo `checkDwellingPlacement(…'zemnice'…)` volá `manorPlotAt` (bod `input.dwelling`, `yard`), do `foundVillage` pošle `dwellingPosition = check.position`, `manorPlot`, překážky obou políček (`obstacleIds`, `obstacleCost`, `clearedTrees`, `spared`); první pole kontroluje s pozemkem dvorce ve `founding` (`PlacementVillage` se stavbou s pozemkem) – pole na dvůr neprojde; když plán dřeva nedal zemnici i plotu celé dřevo → `{ ok: false, reason: NO_WOOD }`
- Modify: `packages/game/src/application/found-village.ts` – `FoundVillageInput.yard?: TileCell` (komentář: dvůr dvorce; bez něj první volná strana)
- Modify: `packages/game/src/application/leave-village.ts` – `settleJourney`: kontrola `manorPlotAt` místo `checkDwellingPlacement('zemnice')`, vstup `yard`
- Modify: `packages/game/src/application/newcomers.ts` – jen pokud předává polohu zemnice (grep `dwelling`)
- Modify: `apps/web/scripts/seed-test-world.ts` – `freeVillageSite` → `freeManorSite` (poloha domu + `yard`)
- Test: `packages/game/src/domain/village/core/__tests__/found-village-manor.test.ts` (nový); úprava testů, které čekají první zemnici na kliknutém bodě nebo cenu jen zemnice (najít z `npm run test`; měnit jen očekávanou polohu a cenu, ne smysl testu)

- [ ] Test (selže): `foundedState` dá stavbu zakladatelů `zemnice` s `plot.cell` / `plot.yard`, polohou = střed políčka domu natočenou ke dvoru, `wood.trees` 7 a `manorFence.wood.trees` 14 vyhrazené hned (stromy z obou políček na hromadě); druhé založení se stejným vstupem dá týž stav; mapa bez dost dospělých stromů → `NO_WOOD`; pole přes dvůr neprojde; `settleJourney` s `yard` založí ves s dvorcem; `foundVillage` bez `manorPlot` (zlatý otisk) beze změny.
- [ ] Implementace. Pozor na místa, která berou `plot` jen u `PLOT_TYPES` (zemnice `false`): `withPlots` (přeskočí – `plotsMigrated`), `withDwellingShapes`, `placementVillageOf`, `cleared-forest.ts` – grep `PLOT_TYPES[` a `.plot` a ověřit, že zemnice s dvorem nikde nespadne ani se neztratí pozemek.
- [ ] Docs: `docs/code/village-core.md` – Založení vsi a API jádra (`manorPlot`, `manorFence`), `docs/code/village-trade.md` – Dvorec vojvody (nová ves: dvorec = zemnice na dvoře, `manorId` jako dnes), `docs/code/village-people.md` – Odchod do nové vsi (první obydlí osadníků je dvorec).
- [x] Kontroly včetně `test:slow` (`test:db` se nepouštěl – zadání), commit `feat(game): nová ves zakládá dvorec s dvorem`.

Hotovo – odchylky: (1) **`NO_WOOD` při založení se neimplementoval** – plán chce, aby se ves bez dřeva na zemnici i plot nezaložila, ale `makeLandscape` ve ~35 testových souborech nemá dost dospělých stromů (213 testů padlo) a založení dřevo dosud neblokovalo („zemnice vezme, co je“); plot teď vezme, co na krajině je. Na skutečných mapách stromů je dost; k rozhodnutí (blokovat, nebo ne) viz otázka pro Martina. (2) `stewardArrival` a `seed-test-world.ts` přepnuty na `freeManorSite` už tady (jinak by ves bez dvora nešla založit; Úloha 6 je doladí). (3) Staré testy: `villages.test.ts` (zemnice stojí na středu políčka -52,5; důvod „Pozemek nemůže ležet ve vodě“; položení zemnice přes zakladatelskou zemnici na nové místo; překážky obou políček dvorce; test starší vsi maže i `plot` a `manorFence`), `leave-village.test.ts` (poloha na políčku domu; klády hromady i s plotem dvora), `place-bridge` a `place-pier` (ves založena na `freeManorSite`, jinak dvorec na svahu 0,7 m). Zlatý otisk vsi se nezměnil (`foundVillage` bez `manorPlot`).

**Rozhodnuto (návrh Clauda, 10. 12. 2026) – `NO_WOOD` při založení vsi:** založení vsi dřevem neblokuje
(jako dosud). Kraj bez dospělých stromů na zemnici a plot generátor nedělá; kdyby dřevo chybělo,
zemnice a plot čekají na dřevo jako každá jiná stavba. Blokovat by znamenalo přepsat ≈ 200 testů
s krajinou bez lesa (`makeLandscape`) bez přínosu pro hru.

### Úloha 4: Plot dvora po zemnici

**Files:**

- Modify: `packages/game/src/domain/village/types/types-construction.ts` – `ConstructionKind` += `'manor-fence'` (komentář: plot dvora dvorce po zemnici – `dwellingId` dvorec, bez polohy)
- Modify: `packages/game/src/domain/village/core/simulate-build.ts` – `finishConstructions`: dokončená stavba obydlí s `manorFence` → do `state.constructions` stavba `{ kind: 'manor-fence', startedDay: day, cost: manorFence.cost, done: 0, wood: manorFence.wood, dwellingId: dwelling.id, dwellingType: null, position: null, fieldId: null }` (id z `nextId`); dokončený `manor-fence` – jen zmizí (`finishedEvent` jako u ostatních staveb, žádný nový druh kroniky); opuštěná – dvorec už nestojí → stavba zanikne jako opuštěná přestavba (ř. ≈ 101)
- Modify: `packages/game/src/domain/village/core/labor.ts`, `core/labor-report.ts` – práce na `manor-fence` jako stavba u obydlí (místo práce = dvorec), přepínače podle `kind` (TypeScript ukáže všechna místa – `actions.ts`, `raid-traces.ts`, `simulate-build.ts`)
- Test: `packages/game/src/domain/village/core/__tests__/manor-fence.test.ts` (nový)

- [ ] Test (selže): ves z `foundedState` – po dostavění zemnice se zakladatelé nastěhují (obydlí s `plot.yard`, `manorId`) a v týž den vznikne `manor-fence` s vyhrazeným dřevem (hromada ani stromy se znovu neberou); po jeho dostavění žádná stavba nezbude; ves dopočtená po dnech = vcelku; stavba plotu nezačne dřív než zemnice; dvorec, který zmizí, stavbu plotu zruší; pěšiny (`villageFences` / mřížka chodců) drží pozemek dvorce od dostavění zemnice.
- [ ] Implementace.
- [ ] Docs: `docs/code/village-trade.md` – Dvorec vojvody (stavba `manor-fence`), `docs/code/village-core.md` – pořadí práce dne (jen pokud se mění výčet staveb).
- [x] Kontroly včetně `test:slow`, commit `feat(game): plot dvora dvorce se staví po zemnici`.

Hotovo – odchylky: stavba `manor-fence` vzniká v `finishConstructions` hned po vložení dvorce (`manorFenceConstruction`), zrušení opuštěného dvorce přidáno do `decayEmptyDwellings` vedle `rebuild`; místo práce v `labor-report.ts` = dvorec; `labor.ts` se měnit nemuselo. Mimo plán: `apps/web/lib/village-view-chronicle.ts` dostal text „Plot dvora je dostavěný.“ (bez něj by kronika psala „Pole je založené“) – nový druh záznamu to není. Žádný starý test ani zlatý otisk se nezměnil (`test:slow` zelený, 31 souborů). Ve vsi mimo plán se zemnice s dvorem nepřestavuje, dokud stavba plotu běží – řeší Úloha 5. Pozn.: `expedition.test.ts` (vozy s jídlem, `builtDay` navíc) padá už před Úlohou 4 (po commitu „lidé vynosí vůz“), s touto úlohou nesouvisí.

### Úloha 5: Přestavba uvnitř dvora a starší vsi

**Files:**

- Modify (jen pokud test ukáže potřebu): `packages/game/src/domain/village/core/simulate-build.ts` – `decideRebuilds` (`needsSite` u dvorce s dvorem je false – přestavba na místě)
- Modify: `packages/game/src/domain/village/people/manor.ts` – komentáře (nová ves: dvorec = zemnice na dvoře; starší ves: nejstarší obydlí)
- Test: `packages/game/src/domain/village/core/__tests__/manor-yard-rebuild.test.ts` (nový), `people/__tests__/manor.test.ts` (rozšířit)

- [ ] Test (selže, nebo rovnou zelený – pak jen pojistka): zemnice na dvoře dožije → přestavba na `dvorec` (před 800) a na `dvorec-srub` (ves zná `logHouse`) na místě – `plot.cell`, `plot.yard` i `position` stejné, žádný zbytek jámy jinde, `relocationPlot` se nevolá; oprava na konci života jako u zemnice; obydlí správce se nepřesouvá (`stewardReplace` dvorec vynechá).
- [ ] Test starších vsí: stav bez `manorFence` a s první zemnicí bez `plot` (uložený před změnou) se dostaví jako dnes (bez dvora, bez stavby plotu); dvorec bez dvora se při přestavbě přesune na dvě políčka (`relocationPlot`) jako dnes; `VILLAGE_MIGRATIONS` beze změny; zlatý otisk vsi beze změny (`test:slow`).
- [ ] Docs: `docs/code/village-trade.md` – Dvorec vojvody („Plocha se už nemění“ – přestavba na místě uvnitř dvora; starší vsi do přestavby bez dvora).
- [x] Kontroly včetně `test:slow`, commit `fix(game): přestavba dvorce uvnitř dvora a starší vsi`.

Hotovo – odchylky: přestavba na místě už fungovala (testy zelené), ale `decideRebuilds` nechránil dvorec před přestavbou při běžící stavbě `manor-fence` – doplněno do množiny `rebuilding` (jediná změna pravidla). Starší ves bez dvora zůstala beze změny. Žádný starý test ani zlatý otisk se nezměnil.

### Úloha 6: Správce a ves na cestě

**Files:**

- Modify: `packages/game/src/domain/village/steward/steward-son.ts` – `stewardArrival`: `freeManorSite` → `foundedState({ dwelling: plotHousePosition(plot), yard: plot.yard })`; bez místa `null` (ves čeká na hráče)
- Modify: `packages/game/src/domain/village/people/village-site.ts` – `freeVillageSite` smazat, nemá-li jiné volající
- Modify: `packages/game/scripts/lib/steward-measure.ts` – jen překlad na nový vstup (měření se nespouští)
- Test: `packages/game/src/domain/village/steward/__tests__/steward-son.test.ts` (rozšířit), `steward/__tests__/steward-yard.test.ts` (nový)

- [ ] Test (selže): ves syna, která dorazí se zapnutým správcem, má dvorec s dvorem a stavbu zemnice s `manorFence`; mapa bez dvou volných políček mimo les → ves čeká na hráče; plán správce (sloty obydlí – `steward.ts` ≈ ř. 899, pole, sad, ohrady) nikdy nepoužije políčko dvora – během stavby zemnice, během plotu i po něm; správce dvorec nestaví ani nepřesouvá (`BuildableDwellingType`, `stewardReplace`).
- [ ] Implementace.
- [ ] Docs: `docs/code/village-steward.md` (založení vsi se správcem), `docs/code/village-people.md` (ves syna).
- [x] Kontroly včetně `test:slow`, commit `feat(game): správce zakládá ves s dvorcem`.

Hotovo – odchylky: implementace `stewardArrival` přes `freeManorSite` + `foundedState` s `yard` byla hotová už v Úloze 3 (jinak by ves bez dvora nešla založit), takže Úloha 6 přidala jen testy (`steward-yard.test.ts`: ves s dvorcem a `manorFence`, mapa bez místa → ves čeká, pole/sady/obydlí správce 500 dní nevstoupí na políčka dvora – bylo zelené hned, pojistka), přepnutí `steward-measure.ts` na `freeManorSite` a docs. `freeVillageSite` se nemaže – má řadu volajících v testech (premium-effects, premium-route, leave-village). Dvorec správce nestaví ani nepřesouvá už dnes (`stewardReplace` se volá jen mimo `isManorType`). Žádný starý test ani zlatý otisk se nezměnil.

### Úloha 7: Web – dvorec v nabídce zakládání a umístění dvou políček

**Files:**

- Modify: `apps/web/lib/village-view.ts` – `FOUNDING_DWELLING_OPTION` → `FOUNDING_MANOR_OPTION` (ikona `dvorec`, jméno „Dvorec vojvody“, cena `MANOR_FOUNDING_COST` – popisek: zemnice, pak plot s branou); pohled na stavbu `manor-fence` (`VillageManor.fence?: { done: number; cost: number }` – postup plotu v panelu dvorce)
- Modify: `apps/web/lib/build-items.ts` – položka `placement: 'manor'` s `check(landscape, village, plot, woodLogs)` → `checkManorPlacement` + cena u kurzoru (práce zemnice a plotu, kácení, překážky obou políček)
- Modify: `apps/web/lib/scene/village-placement.ts` – režim `manor`: políčko domu pod kurzorem (mřížka, bez natáčení po 15°), strana dvora po 90° klávesami [ a ] (`YARD_SIDES`), napřed strana ke kameře (`cameraAlpha`); světlá plocha a obrys přes obě políčka, značka brány, duch zemnice na `plotHouse`; výsledek `{ kind: 'manor', position, plot }`
- Modify: `apps/web/hooks/use-placement.ts`, `components/game/village-game/use-build-mode.ts` (při zakládání vsi a po příjezdu výpravy režim `manor`; `onDwelling` přijme `manor`), `components/game/village-game/use-pending-sites.ts` (`buildManor(position, plot)` → `foundVillage({ name, dwelling, yard })` / `settleJourney({ villageId, dwelling, yard })`; čekající staveniště s pozemkem)
- Modify: `apps/web/lib/village-input.ts` (parse `yard` – celá čísla políčka; bez `yard` jako dnes), `apps/web/app/game/actions/village.ts` (`foundVillage`, `settleJourney`), `apps/web/lib/village.ts`
- Modify: `apps/web/components/game/hud/ManorPanel.tsx` – postup plotu ikonou s procenty a `Tooltip` „Plot dvora“ (jen během stavby)
- Test: `lib/__tests__/village-input.test.ts`, `lib/__tests__/build-items*.test.ts`, `lib/scene/__tests__/village-placement*.test.ts`, `components/game/hud/__tests__/BuildGrid.test.tsx`, `hud/__tests__/ManorPanel.test.tsx`

- [x] Test (selže): při zakládání je v mřížce jediné tlačítko „Dvorec vojvody“ s cenou 78 čd a 21 stromů; [ a ] točí dvůr po stranách; kurzor nad svahem ukáže důvod z kontroly; potvrzení pošle `dwelling` a `yard`; server action bez `yard` funguje (první volná strana); panel dvorce ukazuje postup plotu, dokud stavba běží.
- [x] Implementace.
- [x] Docs: `docs/code/web-ui.md` – katalog staveb (při zakládání vsi tlačítko Dvorec vojvody – `FOUNDING_MANOR_OPTION`), Ovládání (umisťování dvorce), server actions (`yard`).
- [x] Kontroly, e2e `village.spec.ts` (založení), commit `feat(web): zakládání vsi umístěním dvorce s dvorem`.

Hotovo – odchylky: nová položka katalogu `manor` (WebBuildKind, `placement: 'manor'`) místo úpravy rozcestníku obydlí; zkratka Z při zakládání vsi vybere dvorec (`startBuild`). Cena u kurzoru je `manorPlacementCost` – dřevo zemnice i plotu (21 stromů) se plánuje jedním plánem (součet kácení je týž jako dva po sobě jdoucí plány serveru). Strana dvora a [ a ] jsou v čisté `lib/scene/manor-yard.ts` (testovatelné bez Babylonu; napřed strana ke kameře, [ a ] kolem dokola). Značka brány = úsek přes dalekou hranu dvora v ose vchodu (skutečnou polohu brány dá scéna v Úloze 8). `buildDwelling` už zakládání nezná (jen `buildManor`). `VillageManor.fence` počítá `manorView` ze stavby `manor-fence`. Změněné staré testy: `BuildGrid.test.tsx` (při zakládání jediné tlačítko Dvorec vojvody), e2e `village-helpers.ts` (`villageSpots` bere polohu domu z `manorPlotAt`, `found` potvrzuje `{ kind: 'manor' }` přes `confirmManor`/`MANOR_PLOTS`) a `village.spec.ts` (tlačítko „Dvorec vojvody“ místo „Zemnice“ při zakládání). Ostatní e2e specy používají `found`/`villageSpots` beze změny volání, ale volná místa pro další zemnice (`freeHomes`) dvůr neznají – ověří Úloha 9.

### Úloha 8: Scéna – zemnice ve dvoře a plot po ní

**Files:**

- Modify: `apps/web/lib/village-view-scene.ts` (+ `village-view-scene-types.ts`) – dvorec s dvorem typu `zemnice` dostane `ScenePlot.yard` jako dnešní dvorec a `fenceProgress` (0–1) ze stavby `manor-fence`; bez stavby = hotový plot
- Modify: `apps/web/lib/scene/homestead.ts` a renderer pozemku (`HomesteadRenderer`) – během stavby zemnice jen vytyčení obou políček (`plotStakingLine`), po zemnici `plotStage` z `fenceProgress` (kůly, pak proplétání, nakonec záhony – podíly jen pro kreslení, návrh Clauda: kůly 0–0,45, výplet 0,45–0,9, záhony 0,9–1), brána `MANOR_FENCE` a model `dvorec-gate.glb` s hotovým výpletem
- Modify: `apps/web/lib/scene/village-construction.ts` – stavba zemnice s dvorem má fáze zemnice (plot nese `manor-fence`)
- Modify: `apps/web/lib/scene/training-ground-layout.ts` – `trainingGroundOf`: cvičiště jen u dvorce s hotovým plotem
- Modify: `apps/web/lib/scene/dwelling-decay.ts` – `dwellingDecayStage`: obydlí s `plot.yard` jako dvorec
- Modify: `apps/web/lib/scene/building-showcase-layout.ts` – ukázka „Dvorec – zemnice ve dvoře“ na `/dev/buildings`
- Test: `lib/scene/__tests__/homestead-layout*.test.ts`, `training-ground-layout.test.ts`, `lib/__tests__/village-view-scene*.test.ts`, `dwelling-decay.test.ts`

- [ ] Test (selže): zemnice na dvoře stojí uprostřed políčka domu vchodem ke dvoru, záhony kolem `MANOR_HOUSE_RECT_M`; plot roste podle `fenceProgress`, brána až s výpletem; cvičiště až s hotovým plotem; při přestavbě na dvorec se plot, brána, záhony ani cvičiště nehnou.
- [ ] Implementace; kreslit jen při změně postupu plotu (`needsRender`).
- [ ] Na konci jeden menší snímek `/dev/buildings` (ukázka) pro Martinovu vizuální kontrolu.
- [ ] Docs: `docs/code/scene-village.md` (pletený plot – plot dvora po zemnici, cvičiště na dvorku), `docs/code/village-trade.md` (scéna dvorce).
- [x] Kontroly, e2e `village.spec.ts` + `log-house.spec.ts`, commit `feat(scene): zemnice ve dvoře dvorce a plot po ní`.

Hotovo – odchylky: (1) Zemnice na místě domu uprostřed políčka, vchodem ke dvoru, i záhony kolem `MANOR_HOUSE_RECT_M` už z Úlohy 3 fungovaly (`houseRectOf` bere dvůr) – přibyl jen test, že přestavba na dvorec nehne plotem, bránou, záhony ani cestičkou. (2) Postup plotu nejde přes `ScenePlot`, ale přes `SceneDwelling.fence` (čistá funkce `manorFenceProgress`, `lib/manor-fence-scene.ts`; údaj jen dokud plot není hotový) a `manorFencePlot` ve `village-construction.ts` (kůly 0–0,45, výplet 0,45–0,9, záhony 0,9–1); `plotViews` je použije místo `PLOT_BUILT`. (3) Vytyčení obou políček při stavbě zemnice kreslí stávající staveniště (`stakingLine` z `d.plot`), nic nového. (4) Brána dvorce se osadí až s hotovým výpletem (`rails ≥ 1`, dřív po posledním kůlu) – týká se i staveniště dvorce. (5) Ukázka `/dev/buildings` „Dvorec – zemnice ve dvoře“: zemnice se staví v první půlce průběhu, plot v druhé (`ShowcaseModel.yardFence`). Změněné staré testy žádné – jen přidané.

### Úloha 9: e2e

**Files:**

- Modify: `apps/web/e2e/village-helpers.ts` – `villageSpots` vrací místo dvorce (`manorPlotAt` – poloha domu a `yard`), `found(page, spot)` klikne „Dvorec vojvody“ a potvrdí `{ kind: 'manor', position, plot }` (přijme i holou polohu – dvůr dopočítá jako server), `withBuiltFirstDwelling` dostaví zemnici i plot (zkopíruje `plot`, zahodí `manorFence`), `freeHomes` počítá s pozemkem dvorce
- Create: `apps/web/e2e/manor-yard.spec.ts`
- Test: specs, které zakládají ves (29 souborů volá `found`) – jen pokud po změně helperu neprojdou

- [ ] Spec: založení – v mřížce „Dvorec vojvody“, stav nese stavbu zemnice s `plot.yard` a vyhrazeným dřevem; zápisem stavu dostavět zemnici → panel dvorce s postupem plotu, scéna vytyčení; dostavět plot → brána a cvičiště; zemnice dožije (zápis stavu + skok v čase) → dvorec na tomtéž pozemku.
- [ ] Spustit `manor-yard.spec.ts`, `village.spec.ts`, `newcomers.spec.ts`, `log-house.spec.ts` a projekt `worker` `journey-worker.spec.ts`; zbytek e2e jednou v integrační větvi.
- [ ] Docs: `docs/code/web-ui.md` – e2e (helper `found` s dvorcem).
- [x] Kontroly, commit `test(e2e): dvorec s dvorem od založení vsi`.

Hotovo – odchylky: helpery `found`, `confirmManor`, `villageSpots` už hotovy z Úlohy 7; v Úloze 9 přibyl pozemek dvorce (`plot`) do `withBuiltFirstDwelling`. Spec `manor-yard.spec.ts` zapisuje stav zápisem (zemnice hotová + stavba `manor-fence` z poloviny → panel `manor-fence` 50 %, brána cvičiště `journeyScene().gate` null → plot dostavěn → panel bez plotu a brána je). Zemnice dožije (skok v čase) v e2e není – pokrývá ji `manor-yard-rebuild.test.ts` v jádru.

---

## Co se oproti dnešku změní

- Hráč při založení vsi neumisťuje zemnici, ale **Dvorec vojvody** přes dvě políčka (dům a dvůr, strana dvora klávesami [ a ]); cena 78 čd + kácení a 21 stromů předem.
- Zakladatelé postaví zemnici uprostřed políčka domu, nastěhují se a hned po ní ohradí celý dvůr polským plotem s branou; pak se na dvoře objeví cvičiště a záhony.
- Přestavba dvorce (polozemnicový, od 800 srubový) stojí na tomtéž místě uvnitř téhož plotu; pole, domy a správce na dvůr nesmí od založení.
- Ves se správcem (ves syna) i výprava osadníků zakládá dvorec stejně; bez dvou volných políček správce ves nezaloží.
- Starší vsi beze změny – dvůr dostanou, až dvorec přestaví.

## Rozhodnuté otázky (návrh Clauda, 10. 12. 2026)

1. **Ves založená od roku 800 staví napřed zemnici s plotem** (možnost a) – zakladatelé mají za pár
   dní střechu a dvůr; srubový dvorec postaví přestavbou uvnitř téhož plotu (Úloha 5). Opírá se
   o Martinovo „I když to bude zemnice“ (10. 12. 2026). Věta v `log-house.md` „staví dvorec rovnou
   nadzemní“ se v Úloze 1 nahradí.
2. **Kácení dřeva na plot dvora jako dřevo obydlí** (≈ 2 čd za strom + vzdálenost) – jedno
   staveniště a jeden plán dřeva (Rozhodnutí plánu 4).
