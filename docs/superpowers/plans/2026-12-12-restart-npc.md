# Začít znovu – rod převezme NPC – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Martin 12. 12. 2026: „hráč může hru kdykoliv opustit, tj. začít znovu. Jeho roli pak převezme nějaký NPC hráč.“ Začít znovu z nabídky se živým rodem dnes pošle všechna sídla hráče do archivu (`restartGame`) a ves pod nájezdem předtím vzdá vůdci nájezdu (`surrenderRaidedVillages`, commit c603ef285; pravidlo ze 14. 11. 2026). Nově rod zůstane ve světě celý – vsi, lidé, vazalové, dohody, války – a vede ho NPC; výpravy rodu dostanou rozkaz Domů; hráč začne nový rod jako nováček. Vzdání vsi při Začít znovu zmizí. Po konci hry (vymřely vsi nebo rod po meči) zůstává dnešní archiv a odúmrť.

**Architecture:** Rod pod NPC je **dnešní NPC rod** (`house.kind = 'npc'`), který na rozdíl od povýšeného vesničana **drží vsi**: sídla potřebují držitele v tabulce `user` (`settlement.owner_id NOT NULL → user.id`), proto rod dostane **NPC účet** – řádek `user` bez přihlašovacího účtu (`account`), id `npc-<houseId>`. Všechno, co jde po hráči (worker a fronta vsí, zámek hráče, dialogy, `listActive`, `activeOf`), pak funguje beze změny; NPC pravidla (svolání, pomoc, slib míru, křest) platí sama, protože rod je `kind 'npc'`; kde NPC rod nic nedělá, odpovídá formální správce jako za hráče, který nehraje (`answerAbsentLevies`, `answerAbsentSummons`, vypršení jednání – absence.md). Předání je **jedna transakce** nového portu `HouseHandOverRepository.handOverToNpc` (rod, sídla, výpravy, dialogy, správy cizích vsí). `restartGame` se živým rodem: správce ve všech vsích → záměr `all-home` všem výpravám → předání → `enterGame`. Konec hry jde dál přes archiv a `endHouse`.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Drizzle/PostgreSQL (bez migrace DB – Rozhodnutí plánu 1), Playwright.

**Spec:** `docs/design/population.md` – Začít znovu z nabídky, Rod převezme NPC; `docs/design/vassalage.md` – Začít znovu; `docs/design/lord.md` – Konec rodu; `docs/design/war.md` – Začít znovu během nájezdu (nahrazeno); `docs/design/newcomers.md` – Tři cesty do světa, Nabídka pánů; `docs/design/absence.md` – Povinnosti vazala, když hráč nehraje, Opuštěný rod. Mapa kódu: `docs/code/war.md` (Začít znovu během nájezdu), `docs/code/journey.md` (Začít znovu, Ves se vzdala), `docs/code/vassalage.md` (Povýšení vesničana a NPC rod, `endHouse`, převzetí sídel), `docs/code/village-core.md` (Hlad a vymření – restart), `docs/code/village-people.md`, `docs/code/world.md` (křest NPC rodu), `docs/code/web-ui.md` (nabídka hry). Vzor: `docs/superpowers/plans/2026-12-11-peace-pledge.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, adaptér předání jen přepisuje řádky (žádné herní rozhodování), web a worker volají use-casy.
- **Determinismus a opakování:** Začít znovu běží pod zámkem hráče a pád mezi kroky se dá zopakovat – správce se zapíná idempotentně, záměr `all-home` se nezdvojí (čekající záměr téže výpravy), předání je jedna transakce a druhé volání nic nenajde, `enterGame` založí jediný nový rod. Zlatý otisk vsi se nesmí změnit.
- **Nové části stavu jsou volitelné**, odstraněné se převedou: `VillageState.surrender` zmizí posledním krokem `VILLAGE_MIGRATIONS` (idempotentně). `JourneyCommand` `all-home` je nový druh; `raid-yielded` zmizí (záměry žijí jen pár taktů, svět ještě neběží).
- **Žádné nové pravidlo a žádné nové číslo.** NPC dělá jen to, co dnes dělá NPC rod a správce za nepřítomného hráče (paměť „Nepřidávat pravidla navíc“): žádná mez počtu Začít znovu, žádná lhůta, žádný trest.
- Rozhraní jako 0 A.D.: jediná změna textu je potvrzení v nabídce hry.
- Migrace DB: žádná. Kdyby úloha zjistila opak – jen vygenerovat (`npm run db:generate`) a ohlásit, nespouštět.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; úlohy s adaptérem i `npm run test:db`; Úloha 4 i `npm run test:slow`; Úloha 5 e2e svého specu, Úloha 6 celé `npm run test:e2e` jednou. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Review Focus

1. **Rod opravdu zůstane** – po Začít znovu se živým rodem žádné sídlo nejde do archivu, žádná ves nemění rod, vazalství, války, půjčky, správy a zajatci trvají; ves pod nájezdem se nevzdá a nájezd běží dál – test v Úloze 4.
2. **Hráč a NPC se nepletou** – starý hráč po předání nemá žádné sídlo, rod, výpravu ani otevřený dialog starého rodu (`listActive`, `activeOf`, `activeOfPlayer`, dialogy); NPC účet má vše; nový rod hráče vznikne jednou – testy v Úlohách 1 a 4.
3. **NPC rod se vsemi** – každé místo, kde `kind === 'npc'` dnes znamená „bez vsí“, počítá i s vsemi NPC účtu (konec rodu, svolání, pomoc, křest, nabídka pánů, varování vsi) – testy v Úloze 2.
4. **Výpravy jdou domů** – každá skupina výpravy starého rodu dostane Domů bez ohledu na vůdce, výprava přejde na NPC účet a skončí doma; muži rodu v cizí výpravě zůstanou – test v Úloze 3.
5. **Vzdání je pryč celé** – žádný kód ani dokument nevzdává ves při Začít znovu; bílá vlajka vojvody (`lord-surrender`) a vzdaní v boji (`SurrenderOrder`) zůstávají beze změny.
6. **Konec hry beze změny** – po vymření vsí nebo rodu po meči archiv, odúmrť a obrazovka porážky jako dnes – dosavadní testy beze změny.

---

## Rozhodnutí plánu (návrh Clauda)

1. **NPC účet bez migrace.** Řádek `user`: id `npc-<houseId>` (čistá funkce `npcAccountId(houseId)` v `application/hand-over.ts`), jméno „NPC“, e-mail `npc-<houseId>@npc.invalid` (doména `.invalid` nikomu nepatří), `email_verified false`; řádek `account` žádný – přihlásit se nejde. Zakládá se `ON CONFLICT (id) DO NOTHING` (opakování). Poznávací znak rodu pod NPC je **rod**: `kind = 'npc'` a `player_id` není null (pomocník `holdsVillages(house)` v `houses.ts`); sloupec `user.npc` netřeba. Vzor přímého vložení uživatele: `apps/web/scripts/measure-absence.ts`.
2. **Předání = jedna transakce** `handOverToNpc({ houseId, fromPlayerId, now })` (adaptér `packages/db/src/adapters/hand-over-repository.ts`): NPC účet; `house.player_id` → NPC, `kind` → `'npc'`; nearchivovaná sídla s `owner_id` = hráč (i sídelní s `is_seat` – NPC účet tak má sídelní sídlo a hráč žádné, `enterGame` mu založí nové; sídlo, které hráč právě předává jinému, čeká dál na téhož příjemce) a sídla, která čekají na hráče (`pending_owner_id` → NPC; převezme je NPC účet `acceptHolderTransfers` ve workeru); živé výpravy (`journey.player_id`); dialogy `open` i `carried` (`dialog.player_id`); živé správy cizích vsí, kde rod je správcem a `kind = 'player'` → `'npc'`. Vrací NPC id a počty; nic k předání (rod už hráči nepatří) → `null`. `premium_owner_id` se nemění (typ krajiny patří hráči – `lastPremiumType` počítá i převedená sídla). Upozornění (`player_notice`), pozvánky, nástupnictví bez losu (`succession_credit`), posun času (`player_time`) a aktivita zůstávají hráči.
3. **Správce ve všech vsích** zapne `restartGame` **před** předáním pod zámkem hráče (`updateVillage` + `setStewardOn(state, today, true)` u každé živé vsi; zapnutá ves se nepřepisuje). Varování vsi: adaptér `alarm-owners.ts` dá `npc: true` i vsi, jejíž držitel má rod `kind 'npc'` (dnes jen správa `npc`/`breakaway`) – ves reaguje jako ves NPC rodu.
4. **Výpravy domů = záměr `all-home`** (`JourneyCommand { kind: 'all-home'; playerId: string }` – nový NPC účet): krok výpravy nastaví `s.playerId = playerId` a každé skupině ve fázi `out` zavolá `turnHome` (vzor `raidYielded` – ať vede hráč, zástupce nebo NPC velitel); kořist, dobytek a zajatci jdou se skupinou. Platí jen se `intent.byPlayer === s.playerId` (dnešní kontrola u `raid-yielded`). `restartGame` ho zapíše **před** předáním pod jménem hráče výpravy (vzor `turnRaidHome` – takt teď + `INTENT_LEAD_TICKS`, za kontrolním bodem, nejvýš 3 pokusy, čekající `all-home` se nezdvojí); pád po předání a před zápisem by výpravu už nenašel. `endJourneyAtHome` a `journeys.end` zůstávají jen pro konec hry (domov v archivu).
5. **NPC větve.** Kde dnešní kód bere `kind === 'npc'` jako „rod bez vsí“, rozhodne `holdsVillages(house)`: konec rodu (`endHouse` – rod pod NPC končí jako rod hráče: s pánem odúmrť, bez pána konec), muži rodu pro svolání a pomoc (`houseServiceMen` už jde napřed přes `playerId`; `answerNpcSummons`, `answerNpcHelp` musí brát muže z něj), držitel u pomoci (`help.ts:78`), křest (`advance-christianity.ts` – výpis NPC rodů i z rodů s NPC účtem, vsi z aktivních sídel, rod pod NPC nelosuje jako hráč), nabídka pánů (`newcomers.ts` – rod `kind 'npc'` se nenabízí), přímá změna podmínek (`setNpcTerms` – jen vazalství `origin: 'ennoble'`). Otevřený dialog `pledge`, který rod pod NPC zdědil, rozhodne úloha světa jako NPC pán (výpověď útočníkovi – `pledge.ts`, vzor `stepHelp`). Svolání a pomoc NPC splní dnešní `stepSummons` / `stepHelp` (rod je `kind 'npc'`); roční Odvody `answerAbsentLevies` po lhůtě (dialog má NPC účet, ne null); jednání vyprší po roce (absence). Ostatní dialogy (`trade-send`, `fee-send`, `judgment`, `escheat`) čekají jako u hráče, který nehraje.
6. **Vzdání při Začít znovu pryč celé:** `application/surrender-village.ts` (celý soubor, `SurrenderedMap`, `surrenderNoticeRef`), `RestartGameResult.surrendered`, `cede-village.ts` `finishSurrendered`, v `escheat.ts` dovzdání v `acceptHolderTransfers` / `adoptVillage` a `surrenderedToEnded` (archiv mapy vzdané skončenému rodu), `domain/vassalage/escheat.ts` `surrenderVillage` (ověřit `grep`, že ji nic jiného nevolá), `VillageState.surrender` + `VillageSurrender` (`types-state.ts`) a `delete next.surrender` v `appoint-lord.ts`, `JourneyCommand` `raid-yielded` + `raidYielded` + větev v `journey.ts:406`, druh upozornění `village-surrendered` (nový nevznikne; text ve `apps/web/lib/player-notices.ts` ponechat, jen pokud výpis neumí neznámý druh přeskočit – staré záznamy v dev DB), zbytek zrušených tažení – `IntentBody` `turn-back` příznaky `restart` a `surrender` (`war-types.ts:428–434`; nejdřív `grep`, že je nic nečte). Komentáře, které na ně odkazují (`protection.ts:180`, `refuge-return.ts:163`, `battle.ts:367`, `war-types.ts:394–396`, `journey-types.ts:1516–1521`, `notices.ts:117`), opravit. `sendGuardsHome` a `refugeesHome` vzory zůstávají, pokud je volá něco jiného.
7. **Konec hry beze změny** – `restartGame` po konci hry (vymřely vsi nebo rod po meči) archivuje a volá `endHouse` jako dnes. Pro skript `seed-test-world --reset` (dnes `restartGame` s `abandon` – po této změně by po sobě nechal NPC rody) přibude **`discard: true`** (jen skripty; parser webu ho nepřijme): živé vsi jdou do archivu a rod skončí jako před 12. 12.
8. **Bez upozornění** – předání nikomu nic neoznamuje ani nezapisuje do kronik (návrh Clauda – ve světě se nic nezměnilo, jen kdo rozhoduje); adresář rodů ho ukazuje jako dosud (jméno, praporec).

---

### Úloha 1: NPC účet a předání rodu (port, adaptér)

**Files:**

- Create: `packages/game/src/application/hand-over.ts` (`npcAccountId(houseId)`, port `HouseHandOverRepository { handOverToNpc(input: { houseId: string; fromPlayerId: string; now: Date }): Promise<HandOverResult | null> }`, `HandOverResult { npcPlayerId; settlements; journeys; dialogs; stewardships }`), `packages/game/src/application/__tests__/in-memory-hand-over.ts` (nad in-memory rody, sídly, výpravami, dialogy a správami testů), `packages/db/src/adapters/hand-over-repository.ts`, `packages/db/src/adapters/__tests__/hand-over-repository.db.test.ts`
- Modify: `packages/game/src/application/houses.ts` (`holdsVillages(house)`), `packages/game/src/application/index.ts`, `packages/db/src/adapters/index.ts`, `packages/server/src/deps.ts` (`handOver` v závislostech hry)
- Docs: `docs/code/village-people.md` (rod – NPC účet), `docs/code/world.md` (rod hráče – rod pod NPC)

- [x] **Step 1: Testy (db)** – rod hráče se dvěma sídly (sídelní, čekající převod), výpravou, otevřeným a neseným dialogem a správou cizí vsi: po `handOverToNpc` je rod `kind 'npc'` s `player_id` `npc-<rod>`, `listActive(hráč)` prázdné, `findSeat(hráč)` null, `listActive(npc)` obě sídla (sídelní první), čekající sídlo čeká na NPC, `activeOfPlayer(hráč)` prázdné, dialogy patří NPC, správa `kind 'npc'`, `activeOf(hráč)` null, `lastPremiumType(hráč)` beze změny; NPC účet nemá řádek `account`; druhé volání vrátí `null` a nic nezmění; souběžná dvě volání dají jeden NPC účet.
- [x] **Step 2:** FAIL → **Step 3:** adaptér v jedné transakci (`db.transaction`), in-memory obdoba → **Step 4:** PASS; `npm run test:db`, `npm run test`.
- [x] **Step 5:** docs, commit `feat(db): předání rodu NPC účtu`.

**Hotovo – odchylky:** (12. 12. 2026) `HouseRepository.activeOf` v adaptéru filtroval `kind = 'player'`, takže NPC účet by svůj rod nenašel (in-memory filtr neměl) – návrh Clauda: `activeOf` hledá bez filtru druhu (povýšený vesničan má `player_id` null, nenajde se nikdy) a test ověří i `activeOf(npc)`. Další adaptéry spojují rod se sídlem přes `player_id = owner_id` s `kind = 'player'` (`knowledge-repository`, `world-directory`, `world-report-repository`, `alarm-owners`) – řeší Úloha 2. `InMemoryJourneys.owners` hraje sloupec `journey.player_id` (stav výpravy předání nemění – záměr `all-home` z Úlohy 3 se pak ověří proti `playerId` stavu). Přibyl krátký unit test in-memory obdoby (`hand-over.test.ts`). FAIL z Kroku 2 pozorován (chyběl modul adaptéru, pak `activeOf(npc)`).

### Úloha 2: NPC rod, který drží vsi

**Files:**

- Modify: `application/escheat.ts` (`endHouse` – větev `kind 'npc'` jen bez vsí, `holdsVillages` → větev hráče), `application/help.ts` (`:78` držitel; `answerNpcHelp` muži přes `houseServiceMen`), `application/summons.ts` (`answerNpcSummons` / `npcServiceMen` pro rod s NPC účtem), `application/advance-christianity.ts` (výpis NPC rodů a jejich vsí; adaptér `playerHousesSince` nesmí vracet rod `kind 'npc'`), `application/ennoble.ts` (`setNpcTerms` jen `origin: 'ennoble'`), `application/newcomers.ts` (`:341–346` nabídka pánů bez `kind 'npc'`), `application/pledge.ts` (úloha světa: zděděný otevřený `pledge` rodu pod NPC → výpověď útočníkovi, vzor `stepHelp`; zapojit do úloh světa vedle `stepHelp`), `packages/db/src/adapters/alarm-owners.ts` (`npc` i pro držitele s rodem `kind 'npc'`)
- Projít `grep -rnE "kind === 'npc'|kind !== 'npc'|playerId === null|playerId !== null" packages/game/src` – každé místo zapsat do commitu jednou větou (beze změny / opraveno); `dev-world-map.ts` beze změny.
- Test: `escheat.test.ts`, `help.test.ts`, `summons.test.ts`, `advance-christianity.test.ts`, `ennoble.test.ts`, `newcomers.test.ts`, `pledge.test.ts`, db `alarm-owners` (nebo `world-queue`) test
- Docs: `docs/code/vassalage.md` (Povýšení vesničana a NPC rod – rod pod NPC; `endHouse`), `docs/code/world.md` (křest NPC rodu), `docs/code/war.md` (vlastník vsi ve varování)

- [x] **Step 1: Testy** – rod `kind 'npc'` s NPC účtem a dvěma vsemi: (a) vymře po meči bez pána → vsi zaniknou jako u hráče, s pánem → odúmrť (`escheat` vznikne), ne `onNpcHouseEnded`; (b) svolání pána splní hned muži z vlastních vsí; (c) žádost vazala o pomoc → pošle všechny, kdo můžou, z vlastních vsí; (d) křest po losu NPC, rod není v losu hráčů; (e) pán nemůže měnit podmínky přímo (`setNpcTerms` → `NOT_NPC_VASSAL`), povýšený vesničan dál ano; (f) nabídka pánů ho nenabídne; (g) zděděný `pledge` rozhodne úloha světa výpovědí útočníkovi, jednou; (h) roční Odvody: dialog se otevře NPC účtu a po lhůtě ho odvede `answerAbsentLevies`; (i) ves rodu pod NPC má ve varování `npc: true`.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test:db`, `test`.
- [x] **Step 5:** docs, commit `feat(game): NPC rod, který drží vsi`.

**Hotovo – odchylky:** (12. 12. 2026) Výpis rodů pod NPC pro křest: `vassalages.allActive()` nezávislý rod bez dohod nenajde – návrh Clauda: nová metoda portu `HouseRepository.npcHoldingHouses()` (`kind 'npc'` s NPC účtem); `playerHousesSince` už `kind 'player'` filtrovala. Adaptéry, které spojují rod se sídlem přes `player_id = owner_id`, hledají rod bez `kind = 'player'` (`alarm-owners` – `npc` i pro `house.kind = 'npc'`, `knowledge-repository`, `world-directory` `nearestHouses` / `entriesOf` / `isolatedEntriesOf` – adresář ukazuje rod jako dosud, `world-report-repository`); `offerCandidates`, `waitingNewcomers`, `playerHousesSince` a odříznuté sídlo (`settlement-repository`) filtr drží. Svolání NPC vazala se plní hned podle `kind 'npc'` (dřív `playerId === null`). Skupina NPC vojvody přijde do výpravy toho, kdo svolal nebo prosí (`npcLeadPlayer` – jako dřív u povýšeného vesničana, groups.md 12d), ne do výpravy NPC účtu, i když dialog drží NPC účet. Nováček: kromě `placeNewcomer` nelosuje rod pod NPC ani `expireNewcomerWaits` (nabídku hlídá už `lordOffer`, test (f) jde přes los). `stepPledges` je nová úloha světa (`WorldTaskDeps.pledges`, worker) před `lapsePledges`. Test (c): pošlou se 3 ze 4 jezdců – na čtvrtého ve vsi nezbyl doprovod (groups.md – 12l). Test (h) prošel bez změny kódu. FAIL z Kroku 2 pozorován u (a)–(g); (i) jen db. Projitý grep: 55 míst, opraveno 8 (`escheat.ts:138`, `advance-christianity.ts:132, 171, 200/204`, `help.ts:78`, `summons.ts:374`, `newcomers.ts:346`, `ennoble.ts:196`), ostatní beze změny (upozornění a zámky NPC účtu nikomu nevadí, NPC větve `kind === 'npc'` platí i pro rod pod NPC, vsi přes `playerId`).

### Úloha 3: Výpravy domů – záměr `all-home`

**Files:**

- Modify: `domain/war/journey-types.ts` (`JourneyCommand` + `{ kind: 'all-home'; playerId: string }`, − `raid-yielded`), `domain/war/journey-parties.ts` nebo `journey-raid.ts` (`allHome(s, playerId)` místo `raidYielded`), `domain/war/journey.ts` (`:406` větev `all-home` s kontrolou `intent.byPlayer === s.playerId`), `domain/war/index.ts`
- Test: `domain/war/__tests__/journey-raid.test.ts` (testy `raid-yielded` přepsat na `all-home`), nový případ v testu kroku výpravy (`journey.test.ts` nebo `journey-parties.test.ts`)
- Docs: `docs/code/journey.md` (Začít znovu `:364`, Ves se vzdala `:2072` → „Výprava rodu, který převzalo NPC“)

- [x] **Step 1: Testy** – výprava se dvěma skupinami (jedna vede nájezd, druhá stojí na cizí mapě, vůdce jedné je NPC velitel): po `all-home` obě `turnHome`, nájezd skončí ústupem jako po Domů, kořist a zajatci jdou s nimi, `s.playerId` je NPC účet, výprava doma skončí (`phase 'done'`); záměr s cizím `byPlayer` se zahodí; dvakrát týž záměr nic nezdvojí; skupina už na cestě domů beze změny.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test`.
- [x] **Step 5:** docs, commit `feat(game): výprava rodu, který převzalo NPC, jde domů`.

**Hotovo – odchylky:** (12. 12. 2026) `raid-yielded` a `raidYielded` zatím zůstávají (i s testy) – volá je `surrenderRaidedVillages`, které maže až Úloha 4; commit by jinak neprošel typecheckem. `allHome` je v `journey-parties.ts` vedle `turnHome`. Návrh Clauda: `stepJourney` filtroval cizí záměry jednou pro celý dopočet podle hráče na jeho začátku – po `all-home` uprostřed dopočtu by v témže volání prošly záměry starého hráče a záměry NPC účtu by se ztratily; filtr (`accepted`) teď běží po taktech s hráčem výpravy v tom taktu (bez `all-home` beze změny). Test: druhý `all-home` i pozdější rozkaz starého hráče výprava nepřijme. NPC velitel v testu stojí na skupině, která na cizí mapě jen stojí (kontrola: bez záměru zůstane venku). FAIL z Kroku 2 pozorován (`allHome is not a function`).

### Úloha 4: Začít znovu – rod převezme NPC, vzdání pryč

**Files:**

- Modify: `application/restart-game.ts` (živý rod s `abandon`: `setStewardOn` ve vsích → `all-home` výpravám (pomocník přesunutý z `turnRaidHome`) → `handOver.handOverToNpc` → `enterGame`; konec hry a `discard: true` jako dnes – archiv, `endJourneyAtHome`, `endHouse`; `RestartGameDeps` + `handOver`, `world` zůstává (takt záměru `all-home`); `RestartGameResult` bez `surrendered`; doc komentáře), odstranit vše z Rozhodnutí plánu 6 (`surrender-village.ts`, `escheat.ts`, `cede-village.ts`, `domain/vassalage/escheat.ts`, `types-state.ts`, `appoint-lord.ts`, `notices.ts`, `war-types.ts`, komentáře), `domain/village/core/migrations.ts` (poslední krok: smazat `surrender`, idempotentně)
- Test: `application/__tests__/restart-game.test.ts` (přepsat testy vzdání a archivu živé vsi), `application/__tests__/escheat.test.ts` (bez dovzdání), test převodu `VILLAGE_MIGRATIONS`
- Docs: `docs/code/war.md` (sekce `## Začít znovu během nájezdu` → „Začít znovu – rod převezme NPC“ s odkazem na design; `:441`, `:462`, `:2908`), `docs/code/vassalage.md` (`:487`, `:633`), `docs/code/village-core.md` (`:193–208`), `docs/code/village-people.md` (`:420–429`), `docs/code/news.md` (`:383`), `docs/code/village-contagion.md` (`:290`), `docs/code/world.md` (`:777`)

- [x] **Step 1: Testy** – (a) živý rod se dvěma vsemi, vazalem, pánem, válkou a výpravou: po Začít znovu žádné sídlo v archivu, rod `kind 'npc'` s NPC účtem, vsi se zapnutým správcem, vazalství a válka beze změny, výprava má čekající `all-home` a patří NPC, hráč má nový rod a sídelní sídlo (nováček bez pozvánky); (b) ves pod běžícím nájezdem cizí skupiny: nevzdá se, nájezd běží dál, vůdce nedostane upozornění ani ves; (c) pád po zapnutí správce / po zápisu záměru / po předání: opakované Začít znovu dá jeden NPC rod, jeden nový rod a jeden záměr; (d) konec hry (vsi vymřely, rod po meči s pánem i bez něj) beze změny – archiv, odúmrť; (e) `discard: true` archivuje živé vsi a ukončí rod; (f) ves se starou značkou `surrender` se převede bez ní a dopočet dá stejný výsledek.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test`, `test:db`, `test:slow` (zlatý otisk vsi beze změny), `check:docs`.
- [x] **Step 5:** docs, commit `feat(game): Začít znovu – rod převezme NPC`.

**Hotovo – odchylky:** (12. 12. 2026) `raid-yielded`, `raidYielded` a jejich testy smazala až tato úloha (Úloha 3 je nechala kvůli `surrenderRaidedVillages`); s nimi zmizel i `isRaidRunning` (četlo ho jen vzdání). Návrh Clauda: hráč se živou vsí, ale bez živého rodu (starší data, testy bez rodů) jde při Začít znovu do archivu jako po konci hry – není koho předat. `sendJourneyHome` (místo `turnRaidHome`, pokusy `ALL_HOME_ATTEMPTS` = 3) přeskočí i výpravu, jejíž stav už patří NPC účtu (worker záměr provedl před opakovaným restartem). Z Úlohy 5 předběhly dvě nutné změny: `restartGameForPlayer` bez `finishSurrendered` (jinak by web neprošel typecheckem) a `seed-test-world --reset` s `discard: true` (jinak by reset nechával rody pod NPC); text nabídky, e2e a docs webu zůstávají Úloze 5. Druh upozornění `village-surrendered` zůstal v `NoticeKind` jen pro starší záznamy (text a test ve `player-notices.ts` beze změny – web by jinak musel umět neznámý druh přeskočit), nový nevznikne. `AcceptTransfersDeps` přišly o `archive` a `notices` (jen pro vzdání); `acceptHolderTransfers` vrací všechna převzatá sídla. Převod `surrender-dropped` (konec `VILLAGE_MIGRATIONS`) přibyl, protože typ `VillageSurrender` zmizel a značka z pokusů s vzdáním (c603ef285) by v dev DB zůstala jako netypovaná část stavu – vzor `defense-stance-dropped`. Testy pořadí převodů (`migrations`, `migrations-contagion`, `coin-rate`, `archers`) se posunuly o jeden. `escheat.test.ts` testy dovzdání neměl (byly v `restart-game.test.ts` – smazané se vzděním); (d) pokrývají dosavadní testy konce hry, rodu a jednání beze změny; test `player-villages.test.ts` s archivem živých vsí jde přes `discard`. FAIL z Kroku 2 pozorován (6 testů).

### Úloha 5: Web a e2e

**Files:**

- Modify: `apps/web/components/game/hud/GameMenu.tsx` (`RESTART_WARNING = 'Rod převezme NPC, začneš v nové krajině.'`), `apps/web/components/game/hud/__tests__/GameMenu.test.tsx`, `apps/web/lib/game.ts` (`restartGameForPlayer` bez `finishSurrendered`, `handOver` v závislostech, doc komentář), `apps/web/lib/player-notices.ts` (+ test – viz Rozhodnutí plánu 6), `apps/web/scripts/seed-test-world.ts` (`--reset` s `discard: true`), `apps/web/e2e/village.spec.ts` (test „nabídka hry (F10) … Začít znovu se živou vsí“: staré sídlo není v archivu, `owner_id` je `npc-<rod>`, rod `kind 'npc'`, ves má zapnutého správce, hráč má nové sídlo a předvyplněné jméno), další specy, které po Začít znovu čekají archiv (`grep -rn "archived_at\|restartGame" apps/web/e2e`)
- Docs: `docs/code/web-ui.md` (nabídka hry, `restartGameForPlayer`), `docs/code/accounts.md` (`:89` – `--reset` s `discard`)

- [x] **Step 1:** testy komponenty a e2e upravit → FAIL → **Step 2:** implementace → **Step 3:** PASS; `cd apps/web && TEST_DATABASE=<DB> E2E_PORT=<PORT> npx playwright test e2e/village.spec.ts --workers=1`.
- [x] **Step 4:** docs, commit `feat(web): Začít znovu – rod převezme NPC`.

**Hotovo – odchylky:** (12. 12. 2026) `restartGameForPlayer` a `seed-test-world --reset` s `discard: true` udělala už Úloha 4; tady jen text potvrzení (s nezlomitelnou mezerou za „v“ jako dosud), test komponenty, komentář skriptu a docs. `player-notices.ts`: výpis neumí neznámý druh přeskočit (`textOf` bez větve `default`), text `village-surrendered` proto zůstal – jen komentář a název testu („starší záznam“). e2e: Začít znovu z nabídky dávalo jen `village.spec.ts` – test nabídky hry přepsán na nové pravidlo (sídlo mimo archiv, sídelní, drží ho `npc-<rod>`; rod `kind 'npc'`, nekončí; NPC účet bez řádku `account`; ves žije a má zapnutého správce; hráč má jediný nový rod `kind 'player'` a nové sídlo s předvyplněným jménem). Obrazovky porážky („když ves vymře…“, „když vymře rod po meči…“) jsou konec hry – archiv beze změny. Jiný spec restart k úklidu nepoužívá; `expedition-surrender-lead` v `group-raid.spec.ts` je bílá vlajka vojvody (beze změny). FAIL kroku 1 nebyl pozorován – implementace (Úloha 4) předběhla testy.

### Úloha 6: Dokončení

**Files:**

- Modify: `docs/design/population.md`, `docs/design/vassalage.md`, `docs/design/war.md` (poznámka „naprogramováno“ s odkazem na tento plán u Rod převezme NPC), tento plán (`- [x]`, odchylky)
- Ověřit: `grep -rn "surrenderRaidedVillages\|finishSurrendered\|raid-yielded\|village-surrendered\|VillageSurrender" packages apps docs/code` – jen záměrné zbytky (text starých upozornění).

- [x] **Step 1:** `npm run check:docs`, celé `npm run test:e2e` jednou (sériově, paměť „Čekání na e2e port“), `test:slow`.
- [x] **Step 2:** commit `docs: Začít znovu – rod převezme NPC naprogramováno`.

**Hotovo – odchylky:** (12. 12. 2026) Celé `npm run test:e2e` pustí koordinátor zvlášť (souběžné pracovní stromy); tady jen `village.spec.ts` (Úloha 5, 29/29). `test:slow` se nepouštěl – Úlohy 5 a 6 mění jen web, e2e a dokumenty (Úloha 4 ho pustila). `grep` na zbytky: jen záměrné – druh `village-surrendered` v `NoticeKind`, jeho text a test v `player-notices.ts` (starší záznamy) a věta o zrušení v `docs/code/war.md`; přeškrtnuté staré znění v `docs/design/population.md` zůstává jako historie. Poznámka „naprogramováno“ v `population.md` (Rod převezme NPC), `vassalage.md` (Začít znovu) a `war.md` (Začít znovu během nájezdu). Otázka 1 pro Martina zůstává otevřená.

---

## Co se oproti dnešku změní

- **Začít znovu se živým rodem** nechá rod ve světě celý – vsi, lidi, vazaly, pány, dohody, války i zajatce; vede ho NPC (správce ve všech vsích, NPC pravidla rodu, za ostatní odpovídá správce jako za nepřítomného hráče). Dnes šlo všechno do archivu a rod skončil.
- **Ves pod nájezdem se nevzdává** – nájezd běží dál proti vsi, kterou brání správce; vůdce nájezdu ves nedostane (dnes mu připadla celá).
- **Výpravy rodu jdou domů** rozkazem Domů a skončí doma (dnes zmizely okamžitě).
- **Hráč** začne nový rod jako nováček; nevyužité pozvánky ho dál najdou u nového rodu.
- **Beze změny:** konec hry po vymření vsí nebo rodu po meči (archiv, odúmrť, obrazovka porážky), bílá vlajka vojvody, vzdaní v boji, ochrana nového rodu, typ prémiové krajiny.

## Otázky pro Martina

**Uzavřeno Martinem 12. 12. 2026** – místo jednání: „Vesnici získám, když mi v ní stojí dvorec
vojvody. […] Vesnici tedy ovládnu tak, že buď vypálím starý dvorec vojvody a postavím nový, nebo
že zajmu ten původní.“ Rod pod NPC (i nepřítomný hráč) se tedy podrobí silou – zajetím či
vypálením dvorce; samostatný návrh a plán (dvorec vojvody jako samostatná budova). Možnosti b)
a c) níž odpadají, tento plán se nemění.

1. **Jak si hráč podrobí rod, který vede NPC?** Ctibor z Lhoty dal Začít znovu, jeho rod teď vede NPC. Bořivoj z Kněžic s Lhotskými válčí, vyplenil Lhotu a chce je za vazaly. Pošle opověď s požadavkem, ale NPC nejedná – požadavek po roce vyprší, Lhotští se nepodrobí nikdy a válka po třech letech bez boje utichne (stejně je to dnes s rodem hráče, který měsíce nehraje). Možnosti: a) nechat tak – rod pod NPC se nepodrobí nikdy; b) NPC přijme požadavek (vazalství, poplatek, tribut, postoupení vsi) od rodu, jehož skupina ho v téže válce porazila v jeho vsi – obránci utekli nebo padli; c) jako b), ale jen vazalství, ostatní požadavky odmítne. **Doporučení: b)** – Martin 2. 11. 2026: „V tom ta hra vlastně spočívá“ a počítačový rod drží feudální řád („Počítačové rody se budou chovat korektně…“, Martin 10. 12. 2026): kdo ho porazí, tomu se podřídí; jinak by se svět plnil rody, které nejde podrobit. Možnost b) i c) by byla samostatná úloha (návrh do `vassalage.md`, pak kód).
