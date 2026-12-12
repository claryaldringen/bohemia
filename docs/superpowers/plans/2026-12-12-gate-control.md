# Brány zavírá hráč nebo správce – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Martin 12. 12. 2026: „Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že příchozí mají nepřátelské úmysly“. Dnes brána mimo boj stav nemá – je vždy otevřená, skupina s Útokem na dům projde otevřenou branou až k domu – a v boji se sama zavře, když je útočník do 30 m (`closeGates` v `domain/war/battle.ts`). Nově má každá stojící brána trvalý stav otevřená / zavřená: hráč ji zavře a otevře tlačítkem v panelu brány, správce zavře brány vsi při varování a den po odchodu nepřítele je otevře. Zavřená brána nepropustí žádnou skupinu; boj začne s branami, jak je kdo nechal, a sám je nezavírá.

**Architecture:** Stav brány je **ve stavu vsi** (`FortGate.closed?: 'player' | 'steward'`, chybí = otevřená – starší vsi beze změny, bez převodu). Hráč ho mění use-casem pod zámkem vsi; mřížka pochodu (`marchGrid`), boj (`battleFieldOf` → `BattleFort.fort.gates`) a scéna ho čtou ze stavu. Správce rozhoduje v taktu výpravy útočníka (`decideVillage` v `alarm-steward.ts`, vedle posla a útěku): vsi pošle událost `steward-gates` do schránky (stav vsi mění jen ves) a do té doby, než ji ves použije (nejpozději další herní den), platí zavření ve výpravě útočníka hned jako **překryv** – vzor `journeyWrecks` (přeseknutý most, zapálená stavba). Otevření správcem je druhá událost téže výpravy, vzor návratu obránců mostu (`threatDay`, `enemyOn`, `returnDayAfter`).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Playwright. Bez migrace DB (stav vsi je JSON, událost schránky je `jsonb`).

**Spec:** `docs/design/fortifications.md` – Kdo zavírá bránu (Martin 12. 12. 2026), Obrana, Ve scéně, Rozhodnutí; `docs/design/war.md` – Opevnění; `docs/design/groups.md` – řádky 9, 36–38, 52–53, 65. Mapa kódu: `docs/code/village-fortifications.md` (Brány, Brána: Opustit a Zbořit, Obrana, útočiště a prolomení, Akce), `docs/code/war.md` (mřížka pochodu, stav boje, bod zlomu, útočiště), `docs/code/journey.md` (Obrana mostu správcem, Útok na dřevěné stavby – `shutInWalls`, cizí mapa), `docs/code/web-ui.md` (panel opevnění), `docs/code/scene-village.md` (opevnění ve scéně). Vzory: `docs/superpowers/plans/2026-12-10-bridge-defence.md` (rozhodnutí správce při varování), `state/fortification-gate-use.ts` (Opustit / Vrátit bránu).

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy. Server je jediná autorita – akce nese `villageId`, server ověří bránu i právo.
- **Nové části stavu jsou volitelné:** `FortGate.closed`, `AlarmVillage.gates` – chybí = otevřená / správce o branách nerozhodl. Žádný `VILLAGE_MIGRATIONS`.
- **Simulace vsi brány nezná** – denní práce, pole, vozy a zlatý otisk vsi se nemění (`test:slow` jen jako kontrola v Úloze 3).
- **Žádné nové pravidlo a žádné nové číslo** (paměť „Nepřidávat pravidla navíc“): zavření nic nestojí a netrvá, žádná lhůta. Číslo 30 m zůstává jen pro závod do útočiště (Rozhodnutí plánu 6).
- **Determinismus:** výsledek výpravy nezávisí na tom, po jakých kouscích se počítá; překryv i události mají `ref` podle výpravy, vsi a taktu – opakování nic nezdvojí.
- Rozhraní jako 0 A.D.: jen ikona a popisek v `Tooltip`.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úloha 3 i `npm run test:slow`; Úloha 7 svůj spec a jednou celé `npm run test:e2e`. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Review Focus

1. **Brána se sama nezavře** – v kódu nezbude zavírání podle vzdálenosti útočníka (`closeGates`, `gatesCloseWithinM` mimo útočiště); boj začne se stavem ze vsi a překryvu správce – test v Úloze 3.
2. **Zavřená brána platí všude stejně** – pochod skupin (i vlastních), boj, NPC velitel, kurzor Útoku („… je za hradbou.“), dostupnost domu – a nikde jinde (simulace vsi, útočiště) – testy v Úlohách 2 a 3.
3. **Správce rozhoduje jednou** – zavře při varování jen za ves, za kterou rozhoduje (`deciderOf`), otevře jen brány, které zavřel sám, a jen když na mapě nestojí nepřítel; opakovaný takt ani konec výpravy nic nezdvojí – test v Úloze 4.
4. **Vlastní lidé nezůstanou zavření** – skupiny hráče-držitele, posel, průvod útěku a obránci mostu projdou branou vlastní vsi, cizí ne (Rozhodnutí plánu 5) – test v Úloze 2.
5. **Co hráč vidí, je pravda** – scéna vlastní vsi ukáže zavření správcem hned (překryv), cizí mapa bránu jak ji skupina viděla, boj zavřené brány boje – testy v Úloze 5.

---

## Rozhodnutí plánu (návrh Clauda)

1. **Stav:** `FortGate.closed?: 'player' | 'steward'` (`fortification/gates.ts`). Kdo zavřel, je potřeba kvůli otevření správcem (otevře jen své). Zbořená brána (`demolishedDay`) se zavřít nedá a `removeGate` `closed` smaže; rozestavěná brána (díl brány ještě nestojí) také ne – důvod „Brána ještě nestojí.“ (jako `setGateAbandoned`). Opuštěná brána zavřít jde (stojí, dokud nespadne).
2. **Akce hráče:** `setGateClosed(state, input: { fortificationId; segment }, closed: boolean)` v `state/fortification-gate-use.ts` – zavřít otevřenou (`'player'`), otevřít zavřenou (i správcem zavřenou – smaže `closed`); totéž podruhé = důvod („Brána už je zavřená.“ / „Brána už je otevřená.“), zbořená `FORT_GATE_GONE`. Use-case `setFortificationGateClosed(deps, { playerId, villageId, fortificationId, segment, closed })` v `application/fortification-gate-use.ts` pod zámkem vsi (`updateVillage`), právo **`war`** jako volby při varování (`ACTION_RIGHTS.commandAlarm`). Kronika ani upozornění nic (návrh Clauda – drobná akce jako otevřít ohradu).
3. **Mřížka pochodu** čte `closed` ze stavu (`fortCells` / `fortGaps` – zavřená brána je stěna); volba `closedGates` zůstává a sčítá se se stavem (testy, bitva). Mřížka je v paměti podle identity stavu vsi, takže nový stav po akci hráče = nová mřížka bez dalšího klíče.
4. **Překryv správce:** kopie stavu vsi se všemi stojícími branami zavřenými `withGatesShut(state)` (paměť `WeakMap` podle identity stavu) – `gridOf` a `battleFieldOf` výpravy ji použijí místo stavu, dokud `AlarmVillage.gates` platí a ves událost ještě nepoužila (`s.day ≤ gates.day + 1`, vzor `journeyWrecks`). Paměť mřížek pak dál klíčuje podle identity stavu. Známá mez: otevře-li hráč bránu ještě týž den, kdy ji správce zavřel, než ves událost použije, událost ji druhý den zavře znovu – správce rozhoduje jen za nepřítomného hráče, takže to nastane výjimečně a hráč bránu otevře znovu.
5. **Kdo projde zavřenou branou vlastní vsi** (návrh Clauda – fortifications.md, Kdo zavírá bránu: brána se zavírá proti nepříteli, ne proti vlastním): lidé rodu, kterému ves patří – skupiny výpravy hráče-držitele, posel (`messenger.ts`), průvod útěku (`evacuation.ts`) a skupina obránců mostu (`JourneyParty.defends`, oba směry) – jdou po mřížce s branami vlastní vsi otevřenými – `withGatesOpen(state)` (paměť jako 4), volba `gridOf(cell, day, ctx, { ownGatesOpen: villageId })`. Cizí skupiny (i spojenci – pán, vazalové) zavřenou branou neprojdou; uvízlý návrat čeká jako dnes (`stuckDay`).
6. **Útočiště beze změny:** `refugeAdmit` a `gateCloseTick` (`stance.ts`) zůstávají – varovaná ves `Infinity`, nevarovaná první útočník do 30 m od brány; mění se jen výklad (útočník je u brány dřív než uprchlík) a jméno čísla `FORTIFICATIONS.gatesCloseWithinM` → `refugeAttackerAtGateM` (číslo beze změny; text v návrhu už je).
7. **Boj:** `BattleState.closedGates` zůstává (scéna), ale každý takt ho místo `closeGates` přepočte `syncGates(b, forts, shut)` = stojící brány se `closed` ve stavu bojiště, nebo všechny stojící, je-li `shut` (překryv správce výpravy), bez `openedGates` (útěk a probíjení – beze změny, už se nezavřou). Hráč tak bránu v boji zavře i otevře tlačítkem jako jindy (stav vsi, `battleFieldOf` ho čte každý krok). Kdo stojí v tětivě brány, když se zavře, vyjde na bližší stranu – jako dnes při zavření do 30 m (ověřit testem, jinak únik jako `march` z buňky stěny).
8. **NPC velitel a průchody:** `fortPassages` (`battle.ts`) bere brány podle `syncGates`, ne vždy zavřené – otevřená brána je průchod `open` za 0 h. NPC velitel volí postup znovu, když se jeho průchod zavře (dnes to nepotřeboval – počítal s branami vždy zavřenými); ověřit v `journey-npc.ts`, jinak doplnit.
9. **Kurzor Útoku mimo boj:** `shutInWalls(forts, day, pos)` (`structure-spots.ts`) počítá jako stěnu jen zavřené brány ze stavu; otevřená brána je otvor a dostupnost řeší `houseReachable` po mřížce. V boji `shutInFort` čte `battleWalls` (beze změny).
10. **Správce zavře:** `decideVillage` při `by === 'steward'` (po poslovi a útěku) zapíše `AlarmVillage.gates = { day: s.day, tick, threatDay: s.day }` a pošle vsi `steward-gates { closed: true }` na dnešek; ves (`inbox.ts`) dá všem stojícím otevřeným branám `closed: 'steward'`. Ves bez opevnění nebo bez stojící brány – nic. Správce rozhoduje jednou (záznam `gates` existuje → nic).
11. **Správce otevře:** krok `stewardGatesStep` (v `journeyAlarmStep` po `decideBridges`): dokud na mapě vsi stojí nepřítel (`enemyOn` z `journey-hide.ts` – rod výpravy nebo rod ve válce; nenačtená fakta `MissingData`), `threatDay = s.day`; v den `returnDayAfter(threatDay)` (`flight.ts`) pošle `steward-gates { closed: false }` a zapíše `gates.opened = true`; ves smaže `closed` jen u `'steward'`. Končí-li výprava dřív (všechny skupiny doma), dopíše otevření na `returnDayAfter(threatDay)`, nestojí-li na mapě jiný nepřítel – jinak ho nechá výpravě toho nepřítele (ta má vlastní varování a vlastní záznam).
12. **Scéna:** zavřená křídla po branách, ne po opevnění – `SceneFortification.gatesClosed?: true` nahradí `closedGates?: number[]` (úseky); vlastní ves ze stavu + překryv (`JourneyWrecks.gatesShut`), cizí mapa ze `SeenFortification.fort` (kopie stavu – brána, jak ji skupina viděla) + překryv vlastní výpravy (`seenWithWrecks`), boj z `battle.closedGates` (`battleFortifications` – dnes jen v ukázce `dev-battle.ts`, napojit i na scénu boje nájezdu – `raidForts`, `warSceneBattleOf`).
13. **Rozhraní:** panel brány (`FortGateBody`) – `fort-gate-close` s ikonou `/icons/house/gate.png` (zavřená brána, už ji má Blokovat v panelu rodu) a popiskem „Zavřít bránu“, `fort-gate-open` s `/icons/house/gate-open.png` a „Otevřít bránu“; zašedlé s důvodem u kurzoru. Bez nové grafiky.

---

### Úloha 1: Stav brány a akce hráče

**Files:**

- Modify: `packages/game/src/domain/village/fortification/gates.ts` (`FortGate.closed`, `removeGate` smaže `closed`, `gateClosed(gate)`), `packages/game/src/domain/village/fortification/state/fortification-gate-use.ts` (`setGateClosed`, důvody), `packages/game/src/application/fortification-gate-use.ts` (`setFortificationGateClosed`), `packages/game/src/application/rights.ts` (`setFortificationGateClosed: 'war'`), `packages/game/src/application/index.ts`, `apps/web/lib/village-input.ts` (`parseSetFortificationGateClosedInput` – `villageId`, `fortificationId`, `segment`, `closed` boolean), `apps/web/app/game/actions/fortification.ts` (server action `setFortificationGateClosed`)
- Test: `state/__tests__/fortification-gate-use.test.ts`, `application/__tests__/fortification-gate-use.test.ts` (nebo nový `fortification-gate-close.test.ts`), `apps/web/lib/__tests__/village-input*.test.ts`
- Docs: `docs/code/village-fortifications.md` – nový oddíl „Brána: Zavřít a Otevřít (`state/fortification-gate-use.ts`; fortifications.md – Kdo zavírá bránu)“

- [x] **Step 1: Testy** – zavřít otevřenou → `closed: 'player'`, vstupní stav beze změny; otevřít zavřenou hráčem i správcem → bez `closed`; podruhé totéž → důvod; zbořená → `FORT_GATE_GONE`; rozestavěná → „Brána ještě nestojí.“; neznámé opevnění / úsek → důvod jako `setGateAbandoned`; zboření brány (`removeGate`) `closed` smaže. Use-case: cizí hráč bez práva `war` odmítnut, `villageId` cizí vsi odmítnut, uloží se pod zámkem vsi. Parser: chybějící / špatné pole → null.
- [x] **Step 2:** FAIL → **Step 3:** implementace podle Rozhodnutí plánu 1–2 → **Step 4:** PASS (`npm run test`).
- [x] **Step 5:** docs, commit `feat(game): hráč zavře a otevře bránu`.

**Hotovo – odchylky:** (12. 12. 2026) Use-case `setFortificationGateClosed` nebere `playerId` –
právo `war` ověřuje vstupní bod (`actOn` s `ACTION_RIGHTS.setFortificationGateClosed`) jako u všech
akcí nad vsí; hráče bez práva odmítne obecný test `rights.test.ts` (prochází všechny klíče),
test use-casu hlídá právo `war` a ves akce (návrh Clauda – vzor `abandonFortificationGate`).
Parser `parseSetFortificationGateClosedInput` nemá `villageId` – ten čte `villageAction` jako
u ostatních vstupů. Tlačítka v `village-commands.ts` až s rozhraním (Úloha 6).

### Úloha 2: Mřížka pochodu a kdo projde

**Files:**

- Modify: `packages/game/src/domain/village/fortification/defense.ts` (`fortGaps` – zavřená brána ze stavu ∪ `closedGates`), `packages/game/src/domain/war/march-grid.ts` (`fortCells`, popis volby `closedGates`), `packages/game/src/domain/war/tick-context.ts` (`gridOf` – volba `{ ownGatesOpen }`, `withGatesOpen` / `withGatesShut` s pamětí podle identity – nový soubor `domain/war/gate-overlay.ts`), `packages/game/src/domain/war/messenger.ts`, `packages/game/src/domain/war/evacuation.ts`, `packages/game/src/domain/war/journey-parties.ts` (skupina s `defends` jde po mřížce s otevřenými branami své vsi), `packages/game/src/domain/war/structure-spots.ts` (`shutInWalls` – jen zavřené brány; komentář o `closeGates` pryč), `packages/game/src/application/expedition.ts` (`structureSpotOf` / `shutInWalls` – beze změny volání, ověřit), `packages/game/src/application/declare-hunt.ts`, `application/map-sight.ts`, `application/expedition.ts:1699` (volání `marchGrid` – stav nese brány samo, ověřit)
- Test: `domain/war/__tests__/march.test.ts` (nový: brána zavřená ve stavu – dovnitř se nedojde; otevřená – dojde; volba `closedGates` dál funguje – dnešní test ř. 530 beze změny), `gate-overlay.test.ts` (paměť podle identity, kopie nemění vstup), `structure-spots.test.ts` (ř. 114–116: `palisade(true)` s otevřenou branou **není** za hradbou, se zavřenou je – upravit dnešní očekávání), `application/__tests__/expedition-structure.test.ts` (ř. 191, 213 „za zavřenou hradbou“ – ověřit, že opevnění v testu má zavřenou bránu nebo žádnou; jinak fixtura `closed: 'player'`), testy posla a útěku (`messenger*.test.ts`, `evacuation*.test.ts` – ves se zavřenou branou: posel i průvod vyjdou), `journey-defence*.test.ts` (obránci mostu vyjdou i se vrátí), `journey-caravan` test (karavana kupců na mapě se zavřenou branou neuvízne natrvalo – jde kolem, nebo čeká jako uvízlý návrat; jen ověřit, chování neměnit)
- Docs: `docs/code/war.md` (mřížka pochodu – ř. 113, 196), `docs/code/village-fortifications.md` (Obrana – `fortGaps`), `docs/code/journey.md` (Útok na dřevěné stavby – `shutInWalls` ř. 2613, 2621; Obrana mostu správcem – průchod branou)

- [x] **Step 1: Testy** podle seznamu výš.
- [x] **Step 2:** FAIL → **Step 3:** mřížka a `fortGaps` ze stavu (Rozhodnutí plánu 3), `shutInWalls` (9).
- [x] **Step 4:** PASS.
- [x] **Step 5:** průchod lidí rodu vsi (Rozhodnutí plánu 5) – `withGatesOpen`, volba `gridOf`, skupiny hráče-držitele, posel, útěk, obránci mostu; cizí skupina neprojde; testy PASS.
- [x] **Step 6:** docs, commit `feat(game): zavřená brána nepropustí skupinu`.

**Hotovo – odchylky:** (12. 12. 2026) Kdo projde (návrh Clauda – nejjednodušší podle kódu): volba
`gridOf(cell, day, ctx, own?: OwnGates)` s `OwnGates { houseId, villageIds }` místo `{ ownGatesOpen:
villageId }` – skupina výpravy jde i přes jiné vsi svého rodu; rod vsi se ptá (`alarmOf`) jen, má-li
ves na mapě zavřenou bránu, takže bez zavřených bran se nic nemění a nic se nenačítá navíc. Výprava:
rod výpravy a domovská ves (`journeyOwnGates`; obránci mostu jsou výprava rodu vsi – projdou oba
směry), posel a průvod útěku: rod ze záznamu varování a jejich ves (`alarmOwnGates`); `routeLeg`
a `refugeLeg` berou mřížku lidí, volby varování nesou `AlarmChoices.own`. `withGatesShut` je hotové
v `gate-overlay.ts` už teď (použije ho Úloha 4). Testy: průchod lidí rodu a cizích jedním testem
mřížky `gridOf` (`march.test.ts`) – posel, útěk, obránci i vůz jdou přes tutéž funkci; samostatné
testy posla, útěku a obránců se zavřenou branou nepřibyly (rozpočet úlohy). Karavana kupců mřížku
pochodu nepoužívá (poloha po stezce – `caravanPos`), zavřená brána ji neovlivní – chování beze
změny (ověřeno čtením `journey-caravan.ts`).

### Úloha 3: Boj bez zavírání do 30 m

**Files:**

- Modify: `packages/game/src/domain/war/battle.ts` (`closeGates` pryč → `syncGates(b, forts, shut)`; `battleTick(b, field, rng)` dostane `shut` přes `BattleField.gatesShut?: true`; `fortPassages` podle `syncGates`; komentář `BattleState.closedGates`), `packages/game/src/domain/war/raid.ts` (`battleFieldOf` – `gatesShut` z překryvu výpravy připraví Úloha 4, tady jen pole), `packages/game/src/domain/war/journey-npc.ts` (NPC velitel přeplánuje při zavřeném průchodu – Rozhodnutí plánu 8), `packages/game/src/domain/war/stance.ts` (komentář `gateCloseTick` – závod k bráně), `packages/game/src/domain/village/rules/rules-fortifications.ts` (`gatesCloseWithinM` → `refugeAttackerAtGateM`, odkaz na fortifications.md – Kdo zavírá bránu), `packages/game/src/domain/village/fortification/refuge.ts` (komentář)
- Test – **dnešní testy, které počítají se zavřením do 30 m** (`grep -rn "closedGates\|closeGates\|gatesCloseWithinM" packages apps --include=*.ts`):
  - `domain/war/__tests__/ladders.test.ts` ř. 118 a 168 (`expect(b.closedGates).toHaveLength(1)` po příchodu útočníků) – fixtura `palisade(true)` s bránou `closed: 'player'`, očekávání beze změny;
  - `battle.test.ts` ř. 410 „brána se 4 muži ≈ 3 herní hodiny – brána se před nimi zavře“ – fixtura se zavřenou branou, název „zavřená brána se 4 muži ≈ 3 herní hodiny“; nový test „otevřená brána – útočníci projdou bez prolomení, `closedGates` prázdné“;
  - `battle-objective.test.ts` ř. 282 (ruční `b.openedGates` s komentářem „jinak se při příchodu útočníků zavře – `closeGates`“) – řádek a komentář smazat (brána je otevřená sama), výsledek testu beze změny;
  - `gate-battle.test.ts` ř. 100 a `battle-fire.test.ts` ř. 26 (ruční `b.closedGates.push`) – `syncGates` by ruční zápis přepsal: bránu zavřít ve fixtuře opevnění (`closed: 'player'`);
  - `gate-battle.test.ts` ř. 186–191 a `march.test.ts` ř. 530 (volba `closedGates` mřížky) – beze změny;
  - nový test: brána zavřená hráčem uprostřed boje (změna stavu bojiště) – od dalšího taktu v `closedGates`, kdo stál v tětivě, je na bližší straně; otevřená uprostřed boje – z `closedGates` zmizí; `openedGates` (útěk) přebije stav; `gatesShut` zavře všechny stojící brány, zbořenou ne;
  - `refuge` / `stance` testy – beze změny (Rozhodnutí plánu 6);
  - web `war-scene-view.test.ts`, `army.test.ts`, `battle-fx.test.ts`, `siege-scene.test.ts`, `journey-scene.test.ts` – jen předávají `closedGates` boje, beze změny.
- Docs: `docs/code/war.md` (stav boje ř. 600, stěny taktu ř. 908, `closeGates` ř. 1068, útočiště ř. 1524), `docs/code/village-fortifications.md` (Brána: Opustit a Zbořit – „bitva ji nezavře (`closeGates` …)“ ř. 839; Obrana, útočiště a prolomení ř. 943–957)

- [x] **Step 1: Testy** – upravit dnešní podle seznamu, nové napsat.
- [x] **Step 2:** FAIL → **Step 3:** `syncGates`, `fortPassages`, NPC velitel, přejmenování čísla.
- [x] **Step 4:** PASS; `npm run test`, `npm run test:slow` (zlatý otisk vsi beze změny).
- [x] **Step 5:** `grep -rn "closeGates\|gatesCloseWithinM\|zavře se, než" packages apps docs/code` – nic; docs, commit `feat(game): boj začne s branami, jak je hráč nebo správce nechal`.

**Hotovo – odchylky:** (12. 12. 2026) Bez pole `BattleField.gatesShut` (návrh Clauda – nejjednodušší
podle kódu): boj čte brány jen ze stavu opevnění bojiště (`closedGatesOf` – `gateClosed` bez
`openedGates`), překryv správce dá Úloha 4 rovnou do opevnění bojiště (`withGatesShut` v
`battleFieldOf`), takže `syncGates(b, forts)` nemá parametr `shut`. Totéž čtou `battleWalls`
(`shutInFort`, `journey-structure.ts`) a `fortPassages` – zavření hráčem platí hned, i před prvním
taktem; test `battle-fire.test.ts` proto bránu zavírá ve fixtuře místo ručního `b.closedGates`.
NPC velitel změnu nepotřeboval: `fastestApproach` se počítá při každém rozhodnutí znovu
(`npc-commander.ts`), zavřený průchod tak sám vypadne a otevřená brána je průchod `open` za 0 h
(i pro `passageOpen`). Kdo stál v bráně, když se zavřela, zůstane na své straně čáry (test
v `battle-gates.test.ts`; únik z buňky stěny netřeba). Dnešní testy, které počítaly se zavřením do
30 m, mají bránu zavřenou hráčem ve fixtuře (`palisade(gate, closed)`, `pincerFort(tower, closed)`,
`hradek(closed)`) – navíc proti seznamu `breach.test.ts` (vypálení brány), `npc-assault.test.ts`
(klešťová brána), `journey-npc.test.ts` (prosekne bránu) a ukázka Bitva ve webu
(`app/dev/landscape/dev-battle.ts` – bránu zavřel hráč, jinak by útočníci prošli otevřenou branou).

### Úloha 4: Správce zavře brány při varování a otevře je po odchodu nepřítele

**Files:**

- Modify: `packages/game/src/domain/war/alarm-types.ts` (`AlarmVillage.gates?: { day: number; tick: number; threatDay: number; opened?: true }`), `packages/game/src/domain/war/alarm-steward.ts` (`decideVillage` – Rozhodnutí plánu 10), nový `packages/game/src/domain/war/alarm-gates.ts` (`stewardGatesStep`, `stewardGatesShut(s, villageId)` – platí překryv?, konec výpravy – Rozhodnutí plánu 11), `packages/game/src/domain/war/journey-alarm.ts` (`journeyAlarmStep` – zařadit krok po `decideBridges`), `packages/game/src/domain/war/journey.ts` (konec výpravy dopíše otevření), `packages/game/src/domain/war/tick-context.ts` (`gridOf` výpravy s překryvem `withGatesShut` – volba podle `stewardGatesShut`), `packages/game/src/domain/war/raid.ts` (`battleFieldOf` – `gatesShut` a opevnění z překryvu), `packages/game/src/domain/village/core/inbox.ts` (`VillageEventBody` `{ kind: 'steward-gates'; closed: boolean }` a jeho použití – zavřít stojící otevřené `'steward'`, otevřít jen `'steward'`)
- Test: `domain/war/__tests__/alarm-gates.test.ts` – správce (ves bez hráče, NPC rod, hráč pryč déle než `absentTicks`) při varování zavře: záznam `gates`, událost `steward-gates` s `ref` podle výpravy a vsi, mřížka výpravy hned bez průchodu branou, boj začne se zavřenými; hráč u hry (`deciderOf` = player) – nic; 'ask' – nic, dokud nerozhodne správce; takt dvakrát / po kouscích = jedna událost; ves bez stojící brány – žádná událost; nepřítel na mapě – `threatDay` se posouvá; den `returnDayAfter(threatDay)` po odchodu – `steward-gates { closed: false }` jednou; konec výpravy s nepřítelem na mapě – nic, bez něj – otevření dopsané; překryv po dni `day + 1` už neplatí (stav vsi rozhoduje). `domain/village/core/__tests__/inbox*.test.ts` – `steward-gates` zavře jen stojící otevřené, otevře jen `'steward'` (brána hráče zůstane), zbořená beze změny; idempotentní.
- Docs: `docs/code/journey.md` (nový oddíl „Brány správcem (plán 2026-12-12-gate-control – `domain/war/alarm-gates.ts`)“ za Obranou mostu správcem), `docs/code/war.md` (Varování – rozhodnutí správce), `docs/code/news.md` nebo `docs/code/world.md` (Schránka vsi – nový druh události, je-li tam výčet)

- [x] **Step 1: Testy** podle seznamu.
- [x] **Step 2:** FAIL → **Step 3:** záznam a událost v `decideVillage`, použití ve vsi, překryv v `gridOf` a `battleFieldOf`.
- [x] **Step 4:** otevření (`stewardGatesStep`, konec výpravy) → PASS; `npm run test`.
- [x] **Step 5:** docs, commit `feat(game): správce zavře brány při varování`.

**Hotovo – odchylky:** (12. 12. 2026) Překryv nese `TickContext.gatesShut` (nastaví ho `journeyTick`
na `stewardGatesShut(s.alarm, …)` – záznam bez `opened`, nejdéle do dne po rozhodnutí); `mapGrid`
a `battleFieldOf` z něj berou `withGatesShut` (paměti s klíčem `:shut`), bez pole
`BattleField.gatesShut` (viz Úloha 3). `gridOf` s lidmi vsi bere překryv jako zavřenou bránu – jinak
by posel správce z vsi nevyšel (test „posel správce vyjde zavřenou branou vlastní vsi“ to hlídá).
Správce zavírá a ves zavře jen **použitelné** brány (stojí na postaveném dílu – `gateUsable`
v novém `fortification/gate-state.ts`, jako akce hráče); záznam a událost dostane ves, má-li bránu
nezavřenou hráčem (`stewardHasGate`) – i když už ji zavřel správce jiné výpravy, aby ji ta výprava
po odchodu svého nepřítele otevřela. Nepřítel na mapě vsi (`enemyStays`, návrh Clauda – nejjednodušší
podle kódu): hlouček výpravy útočníka s živým mužem, nebo skupina jiné výpravy téhož rodu
(`partiesOn`); `enemyOn` z `journey-hide.ts` se nehodí – je psaný pro výpravu obránce (vynechává
rod výpravy, `enemyHouses` jsou nepřátelé útočníka). Jiné rody mají vlastní výpravu s vlastním
varováním a záznamem. Známá mez navíc ke 4: stojí-li na mapě zároveň nepřítel jiného rodu, otevře
správce první výpravy brány už po odchodu svého nepřítele. Hradiště varované poslem rozhoduje
o svých branách samo (jeho mapa nepřítele nemá – otevře den po rozhodnutí). Testy jsou v jednom
souboru `alarm-gates.test.ts` (i použití `steward-gates` ve vsi – ne v `inbox.test.ts`, chybí tam
fixtura opevnění) a doplňují testy, které Úloha 2 nedala: posel správce vyjde zavřenou branou,
průvod útěku (`alarmOwnGates`) a obránci mostu (`journeyOwnGates` rodu vsi) projdou oba směry
mřížkou s překryvem i s branou zavřenou správcem ve stavu vsi, cizí výprava ne. Výčet druhů událostí
schránky v `docs/code` není, proto bez zápisu do `news.md` / `world.md`.

### Úloha 5: Pohled a scéna

**Files:**

- Modify: `apps/web/lib/fort-view.ts` (`VillageFortGate.closed?: 'player' | 'steward'` pro panel, `SceneFortification.closedGates?: number[]` místo `gatesClosed`), `apps/web/lib/scene/fortification-layout.ts` (ř. ≈ 1358 a 1994 – `open` po bráně: křídla, závora valu, vrata klešťové brány), `apps/web/lib/scene/army.ts` (`battleFortifications` → `closedGates` po úsecích), `apps/web/lib/scene/fortification-showcase.ts` a `apps/web/app/dev/landscape/dev-battle.ts` (ukázka – všechny brány zavřené jako dnes), `packages/game/src/domain/war/journey-site.ts` (`JourneyWrecks.gatesShut` z `stewardGatesShut`; `seenWithWrecks` zavře brány kopie opevnění), `packages/game/src/application/journey-view.ts` (překryv do scény vlastní vsi), scéna boje nájezdu (`raidForts`, `warSceneBattleOf` – zjistit, kudy jde opevnění do scény při boji, a použít `battleFortifications`)
- Test: `apps/web/lib/__tests__/scene-fortifications.test.ts` (zavřená jen jedna brána ze dvou – křídla jen u ní; klešťová brána – vrata; val – závora), `lib/__tests__/journey-view*.test.ts` / `village-view*.test.ts` (zavření správcem vidí majitel hned, ještě než ves událost použije), `journey-scene-view.test.ts` (cizí mapa: brána, jak ji skupina viděla), `war-scene-view.test.ts` (boj – `closedGates` do scény), `fortification-showcase` beze změny vzhledu
- Docs: `docs/code/scene-village.md` (opevnění – zavřené brány po bráně), `docs/code/journey.md` (cizí mapa, `journeyWrecks`)

- [x] **Step 1: Testy** → **Step 2:** FAIL → **Step 3:** pohled, překryv, scéna → **Step 4:** PASS (`npm run test`).
- [x] **Step 5:** `npm run test:e2e -- e2e/fortification.spec.ts` (scéna opevnění se nerozbila); docs, commit `feat(web): zavřená brána ve scéně`.

**Hotovo – odchylky:** (12. 12. 2026) `VillageFortGate.closed` pro panel až s rozhraním (Úloha 6).
Ukázky (`DemoFort.gatesClosed`) si nechaly příznak popisu a převádějí ho na `closedGates` všech bran.
Boj ve scéně (návrh Clauda – nejjednodušší podle kódu): opevnění do scény boje nejde přes `raidForts`
ani `warSceneBattleOf` (ty dávají jen hradby `walls` a `closedGates` boje), ale přes ves scény –
`LandscapeScene.setWar` / `setJourneyFight` si pamatují brány boje a `setVillage` je použije
(`withBattleGates` → `battleFortifications` bez průlomů – ty nese stav vsi a `withWrecks`); boj bez
hradeb (`walls` prázdné – boj v poli) brány vsi nemění, boj tažení má přednost před bojem skupin.
Opevnění se s bojem páruje podle pořadí jako dosud (`BattleBreach.fort`). Zavření správcem vidí
vlastník přes návštěvníky (`JourneyWrecks.gatesShut` → web `withWrecks` – stojící brány na postaveném
dílu, `gateUsable`), útočník přes `seenWithWrecks` – testy v `alarm-gates.test.ts`
a `journey-wrecks.test.ts` místo `journey-view` / `village-view`.

### Úloha 6: Rozhraní – Zavřít a Otevřít bránu

**Files:**

- Modify: `apps/web/components/game/hud/selection/fortification.tsx` (`FortGateBody` – Rozhodnutí plánu 13; tlačítko jen u stojící brány, rozestavěná zašedlá s důvodem ze serveru), `apps/web/components/game/hud/SelectionPanel.tsx` / `villageCommands` (`onFortAction` – `gate-close`, `gate-open` → server action `setFortificationGateClosed`), `apps/web/lib/fort-view.ts` (`VillageFortGate.closed`, `closeBlocked`)
- Test: `components/game/hud/__tests__/FortGate.behavior.test.tsx` (otevřená – „Zavřít bránu“, zavřená hráčem i správcem – „Otevřít bránu“, klik zavolá `onFortAction` s `gate-close` / `gate-open`, zašedlé s důvodem), `FortSection.behavior.test.tsx` beze změny
- Docs: `docs/code/web-ui.md` (panel opevnění – brána ř. ≈ 1245, ikony ř. ≈ 2549), `docs/code/village-fortifications.md` (Akce)

- [x] **Step 1: Testy** → **Step 2:** FAIL → **Step 3:** panel a obsluha → **Step 4:** PASS.
- [x] **Step 5:** docs, commit `feat(web): tlačítko Zavřít a Otevřít bránu`.

**Hotovo – odchylky:** (12. 12. 2026) Obsluha je ve `village-commands.ts` (`onFortAction`), ne
v `SelectionPanel.tsx` – tam jen prochází. Důvod zašedlého tlačítka nepočítá web sám: nová funkce
jádra `gateCloseBlock(fort, gate)` (`state/fortification-gate-use.ts` – tytéž důvody jako
`setGateClosed`, bez kopie stavu), `VillageFortGate.closeBlocked` z ní. Tlačítko je v panelu první
(návrh Clauda – nejčastější volba při varování) a hlídá ho právo `war`, ostatní tlačítka brány dál
`build`. Bez nové grafiky.

### Úloha 7: e2e a závěrečná kontrola

**Files:**

- Create: `apps/web/e2e/gate-control.spec.ts`
- Docs: `docs/design/fortifications.md` (Kdo zavírá bránu – „implementováno“ s odchylkami), `docs/design/groups.md` (řádek 65 – odkaz na plán a e2e)

- [x] **Step 1: Test „hráč zavře bránu“** (projekt chromium, vzor `fortification.spec.ts` – brána, úsek a celé opevnění): ves s hotovou palisádou a branou na cestě (`changeVillageState`), klik na bránu → `fort-gate-close` s popiskem „Zavřít bránu“ → po kliknutí `fort-gate-open`; po obnovení stránky zůstane zavřená; vlastní skupina vybraná uvnitř a poslaná ven (Jdi za hradbu) neprojde – stojí u brány; po Otevřít bránu vyjde.
- [x] **Step 2: Test „správce zavře brány při varování“** (projekt worker, vzor `bridge-defence.spec.ts` a `group-raid.spec.ts` – Nájezd skupiny na ves s palisádou): ves B se zapnutým správcem a hráčem pryč, palisáda s branou na cestě; skupina A ve válce s Útokem na dům B → ves B varovaná, brána B zavřená (stav vsi i scéna B), muži A bránu prosekají (`breaches` se `spot: 'gate'`) nebo palisádu přelezou, neprojdou otevřenou branou; po odchodu A z mapy a dni navíc je brána zase otevřená.
- [x] **Step 3:** `npm run test:e2e -- e2e/gate-control.spec.ts` PASS; pak jednou celé `npm run test:e2e` (žádný dnešní e2e na zavírání do 30 m nespoléhá – `grep` 12. 12. 2026: `group-raid.spec.ts` má palisády bez bran, `wooden-fire.spec.ts` prolamuje úsek; přesto celé, kvůli mřížce pochodu).
- [x] **Step 4:** `npm run check:docs`; `grep -rn "do 30 m" docs/design/fortifications.md docs/design/war.md` – jen přeškrtnuté věty a útočiště; docs, commit `test(e2e): brány zavírá hráč nebo správce`.

**Hotovo – odchylky:** (12. 12. 2026) Bez nového souboru `gate-control.spec.ts` – projekty Playwrightu
se dělí podle jména souboru (chromium bez workeru, worker s ním), proto „hráč zavře bránu“ je
ve `fortification.spec.ts` (jeho pomocníci – ves s cestou, přiblížení) a „Správce zavře brány při
varování“ v `group-raid.spec.ts` (worker, pomocníci nájezdu). Hráčův test skupinu neposílá: vlastní
lidé zavřenou branou vlastní vsi projdou (Rozhodnutí plánu 5, unit test mřížky `gridOf`), výprava
navíc běží jen s workerem. Test správce nečeká na zavření ve stavu vsi – ves událost použije až
další herní den (`village_inbox` – `max(day, lastDay + 1)`), v pomalém světě e2e za hodiny; ověřuje
záznam `gates` ve varování výpravy A, událost `steward-gates` ve schránce B, zavřené brány ve scéně
B hned (překryv), boj nájezdu se zavřenými branami (`closedGates`) a vojvodu A přes hradbu (žebřík
či průlom, dovnitř nevklouzne); otevření po Domů a zápisu skupiny na domovskou mapu A (událost
`steward-gates { closed: false }`, scéna B brány otevřené) – den po odchodu je v pomalém světě
za hodiny, proto ho dopíše konec výpravy, nebo zápis posune `threatDay` o den zpět. **Vyřešeno (chyba
hry):** otevírací fáze testu správce v 2 ze 6 běhů nedostala `steward-gates { closed: false }` – výprava
A skončila doma (Domů) dřív, než zápis posunul `threatDay`, a v taktu konce se `stewardGatesEnd` ptal
na skupiny jiných výprav na mapě B (`partiesOn`) v kole workeru poprvé; `MissingData` z
`journeyAlarmEnd` vrátil z `stepJourney` už skončený stav (`current` přiřazený před koncem), takt
se po dočtení nespočetl znovu a jeho události (otevření bran i `away-ends`) se ztratily – brány by
zůstaly zavřené napořád. Oprava: takt platí, až doběhne i konec výpravy. Druhá díra: Začít znovu po
konci hry ukončí výpravy bez dopočtu – otevření teď pošle `endJourneyAtHome` (`gatesLeftShut`).
Unit testy `alarm-gates.test.ts` (`workerRounds` – kola jako ve workeru: přechod na jinou mapu,
Domů, `all-home`, smrt na mapě vsi) a `restart-game.test.ts`. K tomu chyba testu: zápis skupiny na
mapu A (`placeReturning`) přepíše worker, který bod uloží ze stejného taktu (`saveCheckpoint` hlídá
jen takt) – skupina pak šla domů přes mapu B hodiny a test `threatDay` neposunul; test teď čeká, až
další čtení bodu najde skupinu na mapě A. Scénu oba testy čtou přes nový háček
`fortGates` (`FortificationRenderer.update`). Celé `npm run test:e2e` běží zvlášť po sloučení.
