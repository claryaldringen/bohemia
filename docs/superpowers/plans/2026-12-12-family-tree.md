# Rodokmen a strom vazalů – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Martin 12. 12. 2026: „Prosím tě, rod udělej jako rodový strom. A vazaly udělej zvlášť
také jako strom“; na návrh rozsahu rodokmenu „Zatím jenom tak jak navrhuješ“ (kmen hlav rodu se
jmény a roky vlády, dnešní generace – hlava, manželka, děti, sourozenci – s portrétem, věkem
a vsí; zemřelí, kteří nevládli, ve stromu nejsou); na strom vazalů „Celý strom – časem se to
v politických jednáních bude hodit“ (nahoru až k rodům bez pána, dolů až k rodům bez vazalů).
Záložka knihy „Rod a vazalové“ se rozdělí na **Rod** (rodokmen, nástupnictví bez losu, Jídlo
domény) a **Vazalové** (strom vazalů nahoře, pod ním dnešní řádky).

**Změna rozsahu (Martin 12. 12. 2026, po Úloze 2):** na „ve stromu jsou všichni žijící členové
rodu, každý na svém místě pod svým otcem; zemřelí, kteří nevládli, ve stromu nejsou, kromě
případů, kdy přes ně vede cesta k někomu živému“ – „Ano.“; „A sídla můžeš vynechat“ – strom
neukazuje ves. Místo dnešní generace je ve stromu celý rod po otcích (strýcové, bratranci, vnuci,
tety…), zemřelí nevládnoucí jen jako zašedlá spojka; manželky u každého žijícího muže rodu (návrh
Clauda). Úlohy 3, 5 a 8 jsou podle toho upravené (Rozhodnutí plánu 8–10, 16).

**Architecture:** Historie hlav rodu je nová tabulka `house_lord` (řádek = jedna vláda: jméno,
den začátku a konce) za portem `HouseRepository` – zapisuje ji `commitSuccession` v téže
transakci jako nástupnictví; hrající rody dostanou historii jednou a idempotentně
(`ensureLordHistory` – z `dynasty.lords` vsi dnešní hlavy a mateřské vsi). Strom rodu
(po změně rozsahu) počítá čistá doménová funkce `familyTreeOf` nad stavy vsí rodu podle
`fatherId`, předků vsí a pojmenovaných zemřelých mužů rodu; příbuzné v jiných vsích pozná podle dvou nových volitelných částí stavu – `VillageState.foundedFrom`
(mateřská ves a první vlastní id) a `LineMove.fatherId`/`motherId` (rodiče dosazeného muže).
Nový use-case `familyTree` načte jen vsi, kde může žít člen rodu (výběr podle
souhrnů vsí – nová pole `VillageDigest.foundedFrom`, `lineFrom`). Strom vazalů: dva nové
rekurzivní dotazy `VassalageRepository.edgesAbove`/`edgesBelow` (jen hrany stromu), doménové
`treeAbove` (zrcadlo `treeBelow`) a `vassalTree` (patra, opakovaný výskyt se nerozvine), rozšíření
`housePanel`; akce nad rody stromu na klik novým use-casem `houseActions` (táž pravidla jako řádek
Hráči).

**Tech Stack:** TypeScript 6, Vitest, Drizzle + PostgreSQL (nová tabulka a migrace), Next.js 16,
Playwright.

**Spec:** `docs/design/family-tree.md` (celý). Mapa kódu: `docs/code/village-people.md`
(Příbuzenství a pohlaví, Nástupnictví hráče, Dosazení vojvody do vsi bez muže rodu),
`docs/code/vassalage.md`, `docs/code/world.md` (Adresář rodů, Rod), `docs/code/web-ui.md`
(Panel „Rod a vazalové“, Kniha). Vzory: `application/player-lord.ts` (`ensurePlayerLord` – převod
jednou a idempotentně), `domain/vassalage/tree.ts` (`treeBelow`, `treeBelowDepths`),
`application/house-panel.ts` (`domainFoodOf` – souhrny vsí přes `stampsOf` + `digestsOf`),
`packages/db/src/adapters/vassalage-repository.ts` (`edgesNear` – rekurzivní SQL),
`world-directory.db.test.ts` (měření dotazu).

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami.
- Hexagon: doména a use-casy bez I/O; herní logika jen v `packages/game`. Web jen zobrazuje
  (roky a věky počítá use-case, pohled je jen skládá do popisků).
- **Nové části stavu vsi jsou volitelné** (`foundedFrom`, `LineMove.fatherId`/`motherId`, pole
  souhrnu `foundedFrom`/`lineFrom`): chybí = ves vznikla jinak / rodiče neznámí. Žádný převod
  ve `VILLAGE_MIGRATIONS` – dřívější vsi se nedohledávají (návrh – Co strom nepozná).
- **Simulace vsi se nemění** – nové části stavu simulace nečte; zlatý otisk vsi (`test:slow`)
  beze změny.
- **Migrace DB:** implementátor jen `npm run db:generate -w @bohemia/db -- --name house_lord`
  a SQL v `packages/db/drizzle/`; do lokálních databází (`bohemia`, `bohemia_play`) migraci pouští
  koordinátor. Testy DB: `TEST_DATABASE=bohemia_test_book npm run test:db -w @bohemia/db`.
- **Žádné nové pravidlo** (paměť „Nepřidávat pravidla navíc“): žádné meze počtu ani pater, žádné
  filtry; mez `VASSALAGE.panelTreeDepth` (6 pater) zmizí (Martin: „Celý strom“). Strom rodu
  jen po otcích, děti pod otcem od nejstaršího, manželky u muže (hlavní první); ves se neukazuje.
- Rozhraní jako 0 A.D.: portréty, ikony, čísla; slova jen v `Tooltip`.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs`,
  dotčené testy (`npx vitest run <soubory>` ve workspace); změna stavu vsi i
  `npm run test:slow -w @bohemia/game`; e2e
  `cd apps/web && TEST_DATABASE=bohemia_test_book E2E_PORT=3020 npx playwright test e2e/<spec> --workers=1`.

## Review Focus

1. **Historie se zapíše přesně jednou** – souběžná nástupnictví (`commitSuccession` vrací false)
   nepřidají řádek; `fillLordHistory` z víc volání vloží jen jednou (test adaptéru i in-memory).
2. **Stěhování hlavy kmen nemění** – `followPlayerLord`, `followLineMoves` a `setLord` historii
   nečtou ani nepíšou (grep).
3. **Cizí id se nepletou** – stejné číslo osoby v jiné vsi není příbuzný, pokud ves nevzešla
   z vsi hlavy (`foundedFrom.firstId`) nebo nejde o přesun s rodiči (test se shodnými id).
4. **Strom vazalů je konečný i s kruhem** A → B → C → A a s rodem pod dvěma pány (test domény
   i adaptéru); SQL nenačte hrany mimo strom.
5. **Veřejné údaje** – uzly stromu nad hráčem nesou jen `PublicHouse` (žádné podmínky cizích
   dohod); test, že `treeAbove` uzly nemají `terms`.

---

## Rozhodnutí plánu (návrh Clauda)

1. **Tabulka `house_lord`:** `house_id uuid not null references house(id) on delete cascade`,
   `from_day integer not null`, `to_day integer` (null = vládne), `name text` (null = bez jména,
   nebo dnešní hlava – jméno se čte živě ze stavu vsi), `lord_village_id uuid not null`,
   `lord_person_id integer not null` (kdo vládl – ves a číslo osoby v den nástupu, bez cizího
   klíče; totožnost napříč vsemi dá `canonicalRef` – návrh Clauda po Úloze 3, migrace
   0067 přegenerovaná), primární klíč `(house_id, from_day, lord_village_id, lord_person_id)` –
   vláda kratší než den (otec i syn zemřeli týž den) má `from_day = to_day` (oprava po Úloze 5).
   Samostatná tabulka, ne sloupec rodu: `activeOf` se volá u každé akce a historie (≈ 40 vlád za
   rok) by se s ním zbytečně načítala.
2. **Port `HouseRepository`** (`application/houses.ts`): typ `HouseLordRecord { fromDay: number;
toDay: number | null; name: string | null; lord: PersonRef }`; `lordHistory(houseId): Promise<HouseLordRecord[]>`
   (od nejstaršího); `fillLordHistory(houseId, records): Promise<boolean>` – vloží jen když rod
   nemá žádný řádek (jeden příkaz `INSERT … SELECT … WHERE NOT EXISTS`, `ON CONFLICT DO NOTHING`),
   true jen když vložil; `commitSuccession` dostane `deadName: string | null` a když zapíše, ve
   stejné transakci uzavře otevřený řádek (`to_day = deathDay`, `name = COALESCE(name, deadName)`)
   a vloží nový `(deathDay, null, null, lord)` s osobou nové hlavy; `commitSuccession.dead` – stejný
   den smrti projde, jen když je hlavou rodu stále zemřelý (oprava po Úloze 5); `lordHistory` řadí
   `from_day`, pak `to_day NULLS LAST`. `setLord` historii nemění
   (stěhování téže osoby).
3. **Kde se mění hlava rodu (ověřeno):** jiná osoba jen v `commitSuccession`
   (`playerSuccession` – i cestou `restart-game.ts`); první hlava v `ensurePlayerLord` (null →
   muž) a NPC rod v `break-away.ts` (`create` + `setLord`). Stejná osoba v nové vsi:
   `followPlayerLord`, `followLineMoves`, `settle-steward-departures.ts`, `leave-village.ts`.
   Historie se vede jen pro rod hráče (rodokmen je jen v jeho knize); první řádek dostane rod
   převodem (bod 4), ne v `ensurePlayerLord` – ten běží při každém pohledu a dotaz navíc by ho
   zpomalil.
4. **Převod `ensureLordHistory(deps, house, today)`** (`application/family-tree.ts`): má-li rod
   řádky, nic. Jinak doménová `lordHistoryFromStates({ headVillage, motherVillage, head,
successionDay })`: V = ves `house.lord`; M = `V.foundedFrom?.villageId ??
stewardDepartureMother(V.origin)` (nový rozklad klíče `steward-son:<ves>:<id>`
   v `steward/steward-son.ts`). Řádky: zemřelí vojvodové M (`dynasty.lords` s `toDay` ≤
   `V.foundedDay`), pak zemřelí vojvodové V s `toDay` ≤ začátek dnešní hlavy; dnešní hlava
   otevřeným řádkem od `house.successionDay ?? její LordRecord.fromDay ?? V.foundedDay`, jméno
   null. Duplicitní `fromDay` se vynechá. Volá ho `familyTree` a `playerSuccession` těsně před
   `commitSuccession` (aby nástupnictví uzavřelo existující otevřený řádek) – obojí pod
   idempotencí `fillLordHistory`.
5. **Jméno zemřelé hlavy** do `commitSuccession.deadName`: `record?.name` z `dynasty.lords` – totéž,
   co `playerSuccession` už posílá v upozornění `player-succession` (`deadName`); jinak null.
6. **Odkud vsi vzešly** – `VillageState.foundedFrom?: { villageId: string; firstId: number }`:
   ves vzniklá z osadníků jiné vsi rodu; id menší než `firstId` patří číslování mateřské vsi
   (osadníci si nesou id – `foundVillage`: „nová ves čísluje za nimi“, `firstId =
settlersMaxId(settlers) + 1`). Zapíše ho `travellingVillage(…, from)` (nový volitelný
   parametr) z `leave-village.ts` a `settle-steward-departures.ts` (`createVillage`) a přenese se
   při založení z osadníků všude, kde se dnes přenáší `origin` (`grep -n "state.origin"`).
7. **Rodiče dosazeného muže** – `LineMove.fatherId?`, `motherId?` (id ve vsi `fromVillageId`):
   zapíše `settleAppointee` (`people/appoint-lord.ts`) z `party.people` před `rehomePeople`
   (rodiče se pak zapomenou jako dnes).
8. **Kdo je kdo napříč vsemi** (doména, `people/family-tree.ts`):
   `canonicalRef(villageId, id, links)` – dokud má ves `foundedFrom` a `id < firstId`, přejde se
   na mateřskou ves; `personKeys(p, W)` = `{ canonicalRef(W, p.id) }` ∪ `{ canonicalRef(m.fromVillageId,
m.fromPersonId) }` pro přesuny `m` ve `W.lineMoves` s `m.personId === p.id`; otec a matka
   z člověka (`canonicalRef(W, p.fatherId)`), nemá-li je, z posledního přesunu, který je nese.
   **Strom rodu** `familyTreeOf(villages, links)` (po změně rozsahu): uzly = žijící lidé, předkové
   (`VillageState.ancestors` – zemřelí a odešlí rodiče žijících), pojmenovaní zemřelí muži rodu
   (`dynasty.deceased` – jméno a otec) a otcové, na které se jen odkazuje; přesunutý muž je jeden
   uzel (klíč z vsi, odkud přišel, ukazuje na jeho dnešní klíč). **Muži rodu** = žijící `line`
   (bez `noble`), zemřelí z `deceased` a vojvodové vsí (`dynasty.lords`), jejich otcové nahoru
   a zemřelí synové mužů rodu dolů. **Členové** = žijící muži rodu a žijící děti mužů rodu (synové
   i dcery); **spojky** = zemřelí na cestě od člena k vrcholu po otcích (jméno z `deceased`
   / `lords`, jinak null); **manželky** = ženy ve vsi muže se `spouseId` = muž (hlavní první),
   jen u žijících mužů rodu. Výstup v pořadí stromu (do hloubky, kořeny a děti od nejstaršího –
   oba žijící podle `bornDay`, jinak podle id v číslování vsi narození) s `depth` a `fatherIndex`.
   Osoba se počítá jednou (ves + id). `links` = mapa ves → `foundedFrom` ze souhrnů všech vsí rodu
   (i nenačtených).
9. **Načtení** (`familyTree`, návrh Clauda po Úloze 3): `settlements.listActive` →
   `villages.listBySettlement` – celé stavy **všech** vsí rodu, jen při otevření záložky Rod (ne při
   každé události); pokryje i dcery zemřelých mužů rodu ve vsi bez muže rodu. `links` ze stavů
   (`foundedFrom`). Souhrn (`core/digest.ts`) nese `foundedFrom` / `lineFrom` z Úlohy 2 dál, rodokmen
   ho nepotřebuje. Měření v Úloze 5: doménový výpočet na 30 vsích po 150 lidech ≈ 14 ms
   (in-memory); načtení celého stavu velké vsi ≈ 13 ms (village-core.md – Uložení stavu vsi), tj.
   30 velkých vsí odhadem ≈ 0,4 s jen při otevření záložky.
10. **Nový use-case `familyTree`, ne rozšíření `housePanel`:** `housePanel` se obnovuje při každé
    události rodu (jednání, války) a celé stavy vsí by ho zbytečně zatížily; rodokmen se načte jen
    při otevření záložky Rod. Výstup (kmen je osou stromu – Martin 12. 12. 2026 schválil náčrt, podrobnosti návrh Clauda po Úloze 3):
    `FamilyTreeData { unknownHeads: { name: string | null; reign: FamilyReign }[]; tree:
FamilyMember[] }` (prázdný – hlava na cestě nebo rod bez vsí), `FamilyReign { fromYear: number;
toYear: number | null }`, `FamilyMember { depth; fatherIndex: number | null; living: FamilyPerson
| null; name: string | null; reign: FamilyReign | null; senior: boolean; wives: FamilyPerson[] }`,
    `FamilyPerson { name: string | null; sex: Sex | null; age: number }`. Hlavy z historie nese strom
    (`familyTreeOf(villages, links, heads)` – `FamilyTreeNode.reign` = index v historii; hlava je ve
    stromu i bez živých potomků); hlava, kterou stav vsí nezná, jde do `unknownHeads` (řada nad
    stromem). **Žádné id vsi ani osoby** – klik na portrét nikam nepřepíná (Martin: „sídla můžeš
    vynechat“); stolec seniora nese `senior` (`House.senior`). **Vztah k dnešní hlavě (`kin`) se
    nepočítá** – Martin o něj nežádal. Roky `dateOfDayIndex(day).year` (`domain/calendar.ts`), věk
    `ageYears(bornDay, today)` (`people/people.ts`). Jméno dnešní hlavy živě ze stavu.
11. **Strom vazalů – data:** `VassalageRepository.edgesAbove(houseId)` a `edgesBelow(houseId)`
    (`application/vassalages.ts`) – živé hrany po směru od rodu bez meze hloubky:
    `WITH RECURSIVE up(house_id) AS (SELECT $1 UNION SELECT v.lord_house_id FROM up JOIN vassalage v
ON v.vassal_house_id = up.house_id AND v.ended_at IS NULL) SELECT … FROM vassalage v JOIN up
ON v.vassal_house_id = up.house_id WHERE v.ended_at IS NULL` (dolů zrcadlově); `UNION` bez
    sloupce hloubky zastaví kruh. Indexy `vassalage_lord_alive_idx` / `vassalage_vassal_alive_idx`
    už jsou. Db test změří čas na 1 000 rodech (strom i kruh) a vypíše ho jako
    `world-directory.db.test.ts`. `edgesNear` zůstává (jednání – `wouldBeMutual`, akce).
12. **Strom vazalů – doména** (`domain/vassalage/tree.ts`): `treeAbove(edges, houseId)` – zrcadlo
    `treeBelow`; `vassalTree(edges, houseId, direction: 'above' | 'below'): VassalTreeNode[]` –
    po patrech jako `treeBelowDepths`, ale bez meze a každý výskyt: `{ houseId, depth,
parentHouseId, repeat?: true }`; rod už rozvinutý (nebo kořen přes kruh) dostane `repeat`
    a nerozvine se. `treeBelowDepths` a `VASSALAGE.panelTreeDepth` se smažou (jediné použití je
    `housePanel`).
13. **Strom vazalů – `housePanel`:** `tree` (dolů) z `vassalTree(edgesBelow, own, 'below')`,
    `PanelTreeNode.repeat?`; podmínky a neplnění uzlů dolů jako dnes (`activeOf` pána uzlu, jednou
    na pána – `recordsOf`); nové `treeAbove: PanelAboveNode[]` (`house: PublicHouse`, `depth`,
    `childHouseId`, `repeat?`) – bez podmínek cizích dohod. Rody stromu do `wanted` (adresář
    `entriesOf` + `npcHeadNames` jako dnes). `lords`, `vassals`, `agreements` beze změny.
14. **Akce nad rody stromu na klik:** výpočet akcí z `housePanel` (`canOpen`, `blocks`,
    `openBetween`, `lastReject`, `warReason`) se vytáhne do `panelActionsOf(deps, own, houseIds,
now)`; `housePanel` ho volá pro řádek Hráči jako dnes, nový use-case `houseActions(deps, {
playerId, houseId })` pro jeden rod stromu bez přímé dohody (strom bez meze by jinak při každém
    obnovení stál 5 dotazů na rod).
15. **Záložky:** `BookTab` = `'notices' | 'chronicle' | 'world' | 'house' | 'vassals' | 'war'`;
    `house` = **Rod** (`/icons/house/banner.png`), `vassals` = **Vazalové**
    (`/icons/house/shield.png` – štít řádku Vazalové), barva jazýčku `vassals` `#4a5a86`.
    Počet vazalů (`house-vassal-count`) a pečeť čekajících věcí (`book-tab-waiting`) na jazýček
    Vazalové; `bookTabOnOpen` s `waiting > 0` → `vassals`; `NoticePanel 'house'` → `'vassals'`.
    `usePanels`: `openHouse` (Rod – `refreshHouse` + `refreshFamily`) a nové `openVassals`
    (`refreshHouse` + `refreshEscheats`, dnešní chování). Komponenta `HousePanel.tsx` se přejmenuje
    na `VassalsPanel.tsx` (`git mv`, i testy), řádky Rod a Jídlo domény přejdou do nové
    `FamilyPanel.tsx`. Testid zůstávají (`house-panel`, `house-lord`, `house-vassal`, …), Rod má
    `family-panel`.
16. **Rodokmen v rozhraní** (`hud/house/FamilyTree.tsx`): strom rodu, jehož osou je kmen –
    `family-member` odsazený podle `depth` pod otcem, portrét `personPortrait({ age, sex })`
    a věk, manželky vedle muže; hlava rodu (`reign`) s roky „531–558“ / „558–“ (dnešní hlava
    s praporcem), popisek „Bořivoj, vládl 531–558“ / „Vratislav, vládne od 558“ / bez jména
    „Vládl 531–558“; ostatní popisek jen jméno. Spojka `family-connector` zašedlá (jméno v popisku,
    bez jména bez popisku); `unknownHeads` jako řada malých portrétů (`man`) s roky nad stromem
    (`family-unknown-head`). **Bez vsi a bez vztahu k hlavě**, klik nikam nepřepíná (návrh Clauda
    po Úloze 3); stolec seniora u člena se `senior`.
17. **Strom vazalů v rozhraní:** řádek Páni – `treeAbove` odsazený podle patra (`AgreementEntry`
    s `depth`); patro 1 = dnešní `house-lord` s dohodou a `AgreementActions`, vyšší patra
    `house-overlord` (jen `HouseLink`); bez pánů dnešní `house-independent`. Řádek Vazalové – dnešní
    `orderTree` bez meze, `repeat` uzly se značkou `/icons/house/copy.png` a popiskem „Jeho
    vazalové jsou výš ve stromu“ (nahoře „Jeho páni jsou výš ve stromu“). Klik na rod stromu bez
    přímé dohody → `houseActions` → tentýž blok `house-actions` jako v řádku Hráči.

---

### Úloha 1: Návrh a plán

**Files:** Create: `docs/design/family-tree.md`, tento plán.

- [x] **Step 1:** Zjistit dnešní stav (záložka Rod a vazalové, `House.lord`, `dynasty.lords`,
      příbuzenství, `lineMoves`, strom vazalů, `edgesNear`).
- [x] **Step 2:** Návrh, plán, commit `docs: rodokmen – návrh a plán`.

### Úloha 2: Stav vsi – mateřská ves a rodiče dosazeného muže

**Files:**

- Modify: `packages/game/src/domain/village/types/types-state.ts` (`VillageState.foundedFrom?`,
  `LineMove.fatherId?`, `motherId?`), `people/departure.ts` (`travellingVillage(…, from?)`),
  místa přenosu `origin` při založení z osadníků (`application/leave-village.ts`,
  `steward/steward-son.ts` – grep `state.origin`), `application/leave-village.ts`
  a `application/settle-steward-departures.ts` (`createVillage` → `from: { villageId, firstId:
settlersMaxId(settlers) + 1 }`), `people/appoint-lord.ts` (`settleAppointee` – rodiče do
  `LineMove`), `steward/steward-son.ts` (`stewardDepartureMother(origin): string | null`),
  `core/digest.ts` (`VillageDigest.foundedFrom?`, `lineFrom?` ve `villageDigest`),
  `domain/village/index.ts` (exporty)
- Test: `people/__tests__/appoint-lord*.test.ts` (rodiče v `LineMove`), test `travellingVillage`
  / založení z osadníků (`foundedFrom` přežije založení), `core/__tests__/digest*.test.ts`,
  `steward/__tests__/steward-son*.test.ts` (`stewardDepartureMother`), use-case
  `application/__tests__/leave-village*.test.ts` (nová ves nese `foundedFrom`)
- Docs: `docs/code/village-people.md` – Příbuzenství (odkud ves vzešla, rodiče přesunutého muže)

- [x] **Step 1: Testy** – ves syna (správce i odchod hráče) má `foundedFrom` (mateřská ves
      a `firstId`) a přežije příjezd a založení; `firstId` > id všech osadníků i předků; dosazený muž
      má v `lineMoves` `fatherId`/`motherId` z původní vsi (bez nich, když je neměl);
      `stewardDepartureMother('steward-son:abc:3') === 'abc'`, jiný klíč null; souhrn nese
      `foundedFrom` a `lineFrom` (unikátní, v pořadí přesunů), bez nich pole chybí.
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 6, 7, 9) → **Step 4:** PASS.
- [x] **Step 5:** `npm run test:slow -w @bohemia/game` (zlaté otisky beze změny), docs, commit
      `feat(game): ves si pamatuje mateřskou ves a rodiče dosazeného muže`.
- Stav: `travellingVillage` dostane jen `fromVillageId` (6. parametr) a `firstId` si spočte sama
  (`settlersMaxId` + 1 – týž `householdId`, od kterého nová ves čísluje).

### Úloha 3: Doména rodokmenu

**Files:**

- Create: `packages/game/src/domain/village/people/family-tree.ts` (`canonicalRef`,
  `personKeys`, `familyTreeOf`, `lordHistoryFromStates`, typy `FamilyLinks`, `FamilyVillage`,
  `FamilyRelative`, `FamilyTreeNode`, `LordHistoryEntry`)
- Modify: `domain/village/index.ts` (exporty)
- Test: `people/__tests__/family-tree.test.ts`

- [x] **Step 1: Testy** (po změně rozsahu) – `familyTreeOf`: hlava se dvěma manželkami (hlavní
      první), syn a dcera, vnuk (syn syna), sestra a nevlastní bratr pod zemřelým otcem (spojka),
      teta pod dědem, bratranec a sestřenice pod zemřelým strýcem (spojka se jménem z `deceased`,
      bez něj bez jména); děti dcery rodu, vesničané a povýšení (`noble`) ve stromu nejsou; zemřelý
      bez živých potomků není; syn ve vsi syna (`foundedFrom`, id < `firstId`) pod hlavou; stejné
      číslo otce ve vsi bez `foundedFrom` nikam nepřipojí; narozený ve vsi syna s otcem ≥ `firstId`
      je dítě svého otce; bratr dosazený jinam (`LineMove.fatherId`) pod společným otcem a jeho
      předek ve vsi, odkud přišel, je týž uzel; děti pod otcem od nejstaršího. `lordHistoryFromStates`
      beze změny (testy z první verze).
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 4, 8) → **Step 4:** PASS.
- [x] **Step 5:** commit `feat(game): rodokmen – strom rodu a historie hlav z vsí`.
- Stav: hotovo po změně rozsahu – `familyTreeOf(villages: FamilyVillage[], links)` vrací
  `FamilyTreeNode[]` (`depth`, `fatherIndex`, `living: FamilyRelative | null`, `name` spojky,
  `wives`); `familyGeneration` z první verze zrušená. `lordHistoryFromStates({ headVillage,
motherVillage, head, successionDay })` – `head` je číslo hlavy ve vsi hlavy, `headVillage` nese
  i `foundedFrom`. Navíc oproti Rozhodnutí plánu 4 (návrh Clauda podle family-tree.md – Kmen:
  „Hlava, která se jen přestěhovala do jiné vsi rodu, vládne dál“): vojvoda mateřské vsi, který se
  do vsi hlavy jen přestěhoval (osadník se stejným id pod `foundedFrom.firstId` – i zakladatel,
  který odešel s celou vsí), má v kmeni jeden řádek od začátku vlády v mateřské vsi; bez
  `foundedFrom` se neslučuje. Docs: oddíl „Rodokmen (family-tree.md)“ v
  `docs/code/village-people.md` – Úloha 5 ho doplní. Pro Úlohu 5: výběr vsí k načtení musí zahrnout
  i vsi bez mužů rodu, kde žijí dcery zemřelých mužů rodu (vyřešeno – načtou se všechny vsi rodu,
  Rozhodnutí plánu 9); `kin` (vztah k hlavě) zrušený (Rozhodnutí plánu 10).

### Úloha 4: Historie hlav rodu – port, tabulka a migrace

**Files:**

- Modify: `packages/game/src/application/houses.ts` (`HouseLordRecord`, `lordHistory`,
  `fillLordHistory`, `commitSuccession.deadName`), `application/__tests__/in-memory-houses.ts`,
  `packages/db/src/schema/house.ts` (tabulka `houseLord`), `packages/db/src/schema/index.ts`,
  `packages/db/src/adapters/house-repository.ts` (`commitSuccession` v transakci,
  `lordHistory`, `fillLordHistory`)
- Create: migrace `npm run db:generate -w @bohemia/db -- --name house_lord`
  (`packages/db/drizzle/0067_house_lord.sql` + `meta/`)
- Test: `packages/db/src/adapters/__tests__/house-repository.db.test.ts`
- Docs: `docs/code/world.md` – Rod (historie hlav)

- [x] **Step 1: Testy (db + in-memory)** – `fillLordHistory` vloží a podruhé (i souběžně
      `Promise.all`) vrátí false a nic nepřidá; `commitSuccession` uzavře otevřený řádek
      (`toDay`, `name` z `deadName`, existující jméno nepřepíše) a přidá nový; souběžná dvě
      volání pro tutéž smrt – jeden nový řádek; neúspěšný `commitSuccession` (starší smrt) historii
      nezmění; `setLord` historii nemění; konec rodu (`end`) řádky ponechá, smazání rodu je smaže.
- [x] **Step 2:** FAIL → **Step 3:** schéma, `db:generate`, adaptér a in-memory (Rozhodnutí
      plánu 1, 2) → **Step 4:** PASS – `test:db` s `TEST_DATABASE=bohemia_test_book` (Global
      Constraints). Migraci do `bohemia`/`bohemia_play` **nepouštět** – hlásit koordinátorovi.
- [x] **Step 5:** docs, commit `feat(db): historie hlav rodu`.

### Úloha 5: Use-casy – převod historie, nástupnictví a `familyTree`

**Files:**

- Create: `packages/game/src/application/family-tree.ts` (`ensureLordHistory`, `familyTree`,
  `FamilyTreeDeps`, `FamilyTreeData`, `FamilyMember`)
- Modify: `application/player-succession.ts` (`ensureLordHistory` před `commitSuccession`,
  `deadName`; `PlayerSuccessionDeps.houses` + `lordHistory`, `fillLordHistory`), Pick typy
  v `restart-game.ts`, `dynasty-for-village.ts` a dalších, které deps nástupnictví skládají
  (řídí `npm run typecheck`), `application/index.ts`
- Test: `application/__tests__/family-tree.test.ts`, `application/__tests__/player-succession.test.ts`
- Docs: `docs/code/village-people.md` – nový oddíl „Rodokmen (family-tree.md)“

- [x] **Step 1: Testy** (po rozhodnutích k Úloze 3) – `familyTree`: rod bez vsi → prázdná
      historie i strom; nový rod → hlava s vládou od nástupu (`toYear` null, živé jméno), manželky
      (hlavní první) a děti s věkem; stolec seniora (`senior`); převod historie jednou (druhé
      otevření `fillLordHistory` nevolá); po smrti hlavy (`resolvePlayerSuccession`) zemřelý se
      jménem a roky vlády a nástupce vládne dnes; načtou se všechny vsi rodu (dcera zemřelého syna
      ve vsi bez mužů rodu je ve stromu); hlava z historie, kterou strom nezná → `unknownHeads`;
      hlava na cestě → prázdný strom; měření 30 vsí po 150 lidech (vypíše čas).
      `resolvePlayerSuccession` u rodu bez historie napřed převede, pak uzavře (s osobami).
      Doména: `familyTreeOf(…, heads)` – hlavy s `reign` (i bezdětná, jméno spojky z historie,
      neznámá osoba ne), hlava přestěhovaná dosazením nese vládu ve vsi, kde žije;
      `lordHistoryFromStates` s osobami (`headVillage` / `motherVillage` jako `{ villageId, state }`)
      a hlava, která právě zemřela, má otevřený řádek od svého záznamu.
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 1–5, 9, 10; tabulka
      `house_lord` s osobou, migrace 0067 přegenerovaná) → **Step 4:** PASS + `npx vitest run`
      dotčených testů nástupnictví a restartu, `test:db`.
- [x] **Step 5:** docs, commit `feat(game): rodokmen rodu hráče`.
- Stav: hotovo. `familyTree` vrací `FamilyTreeData { unknownHeads, tree }` (Rozhodnutí plánu 10);
  `ensureLordHistory(deps, house, loaded?)` – stavy, které volající už má, předá v `loaded`.
  Měření: doména 30 vsí po 150 lidech ≈ 14 ms in-memory (načtení z DB změřené není – odhad
  ≈ 13 ms na velkou ves podle village-core.md).

### Úloha 6: Strom vazalů – doména, dotazy a `housePanel`

**Files:**

- Modify: `packages/game/src/domain/vassalage/tree.ts` (`treeAbove`, `vassalTree`,
  `VassalTreeNode`; smazat `treeBelowDepths`, `TreeNode`), `domain/vassalage/rules-vassalage.ts`
  (smazat `panelTreeDepth`), `application/vassalages.ts` (`edgesAbove`, `edgesBelow`),
  `application/__tests__/in-memory-vassalages.ts`, `packages/db/src/adapters/vassalage-repository.ts`,
  `application/house-panel.ts` (`tree` bez meze s `repeat`, `treeAbove`, `PanelAboveNode`,
  `panelActionsOf`), nový `application/house-actions.ts` (`houseActions`), `application/index.ts`
- Test: `domain/vassalage/__tests__/tree.test.ts`, `application/__tests__/house-panel.test.ts`,
  `application/__tests__/house-actions.test.ts`,
  `packages/db/src/adapters/__tests__/vassalage.db.test.ts` (dotazy + měření)
- Docs: `docs/code/vassalage.md` (strom vazalů), `docs/design/vassalage.md` – Přehled pána (odkaz
  na family-tree.md, mez 6 pater zmizela)

- [x] **Step 1: Testy** – `treeAbove` zrcadlí `treeBelow`; `vassalTree`: rod pod dvěma pány
      dvakrát, podruhé `repeat` bez potomků; kruh A → B → C → A se zastaví (A jako `repeat`);
      12 pater bez meze; adaptér: `edgesAbove`/`edgesBelow` vrátí jen hrany stromu (hrana mimo
      strom chybí), ukončené dohody ne, kruh skončí; měření 1 000 rodů (řetěz, široký strom,
      kruh) vypsat; `housePanel`: `treeAbove` s pány pánů, uzly bez `terms`; strom dolů hlubší než
      6 pater; `houseActions` dává totéž co `actions` řádku Hráči pro týž rod; rod s přímou dohodou
      nebo vlastní rod → null.
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 11–14) → **Step 4:** PASS
      (`npx vitest run`, `TEST_DATABASE=bohemia_test_book npm run test:db -w @bohemia/db`).
- [x] **Step 5:** docs (změřené časy do `vassalage.md`), commit
      `feat(game): celý strom vazalů nahoru i dolů`.

### Úloha 7: Web – záložky Rod a Vazalové

**Files:**

- Modify: `apps/web/lib/book.ts` (`BookTab`, `BOOK_TABS`, `BOOK_TAB_NAMES`, `bookTabOnOpen`),
  `components/game/hud/BookPanel.tsx` (`TAB_ICONS`, `TAB_COLORS`, odznaky na `vassals`),
  `hooks/use-book.ts` (komentáře), `components/game/village-game/use-panels.ts` (`openVassals`,
  `vassalsOpen`, `closeVassals`, `closeAll`), `components/game/VillageGame.tsx` (stránka
  `vassals`), `village-game/VillagePanels.tsx` (`book.tab === 'vassals'` → `VassalsPanel`,
  `book.tab === 'house'` → `FamilyPanel`), `lib/player-notices.ts` + `use-player-notices.ts`
  (`'vassals'`, `openVassals`), `git mv hud/HousePanel.tsx hud/VassalsPanel.tsx` (+ test
  `HousePanel.behavior.test.tsx` → `VassalsPanel.behavior.test.tsx`; bez řádků Rod a Jídlo
  domény), nový `hud/FamilyPanel.tsx` (pečeť `house-succession-credits`, `house-food`; místo pro
  strom z Úlohy 8)
- Test: `lib/__tests__/book.test.ts`, `hud/__tests__/BookPanel.behavior.test.tsx`,
  `hooks/__tests__/use-book.behavior.test.tsx`, `lib/__tests__/player-notices.test.ts`,
  `hud/__tests__/VassalsPanel.behavior.test.tsx`, nový `hud/__tests__/FamilyPanel.behavior.test.tsx`;
  e2e helper `apps/web/e2e/helpers.ts` (`openBook` s `'vassals'`; `openHousePanel` →
  `openVassalsPanel`, `reopenHousePanel` → `reopenVassalsPanel` – přejmenovat ve všech specech
  `sed`; nový `openFamilyPanel` – dialog „Rod“)
- Docs: `docs/code/web-ui.md` – Kniha, Panel „Rod a vazalové“ → „Rod“ a „Vazalové“

- [x] **Step 1: Testy** – šest záložek v pořadí, názvy „Rod“ a „Vazalové“, ikony; odznaky na
      Vazalové; čekající věci otevřou Vazalové; upozornění jednání → `vassals`; FamilyPanel ukáže
      pečeť s počtem a Jídlo domény, VassalsPanel je nemá.
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 15) → **Step 4:** PASS;
      e2e, které čtou `house-food` (`multiplayer.spec.ts`) a `house-own-man` (`newcomers.spec.ts`),
      přepnout na `openFamilyPanel` (`house-own-man` nahradí v Úloze 8 `family-member`).
- [x] **Step 5:** docs, commit `feat(web): kniha – záložky Rod a Vazalové`.

### Úloha 8: Web – rodokmen v záložce Rod

**Files:**

- Create: `apps/web/lib/family-view.ts` (`FamilyView`, `familyView(data)` – popisky,
  `personPortrait`), `components/game/hud/house/FamilyTree.tsx`
- Modify: `apps/web/lib/house.ts` (`familyTreeForPlayer`), `app/game/actions/house.ts` (server
  action `familyTree`), `use-panels.ts` (`refreshFamily`, `family` stav), `hud/FamilyPanel.tsx`
  (strom nahoře místo řady mužů), `VillagePanels.tsx`
- Test: `lib/__tests__/family-view.test.ts`, `hud/__tests__/FamilyPanel.behavior.test.tsx`
- Docs: `docs/code/web-ui.md` – Rod

- [x] **Step 1: Testy** – pohled: roky „531–558“ / „558–“, popisky hlav (se jménem, bez jména,
      dnešní hlava), popisky ostatních jen jméno (bez vsi, bez vztahu k hlavě), portrét podle věku
      a pohlaví; komponenta: `family-member` odsazený pod otcem, hlavy s roky (dnešní s praporcem),
      `family-unknown-head` nad stromem, zašedlá `family-connector`, stolec u seniora, klik nikam
      nepřepíná, popisky jen v `Tooltip` (žádný viditelný text kromě čísel, žádný název vsi).
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 10, 16) → **Step 4:** PASS.
- [x] **Step 5:** docs, commit `feat(web): rodokmen v záložce Rod`.

### Úloha 9: Web – strom vazalů v záložce Vazalové

**Files:**

- Modify: `apps/web/lib/house-view.ts` (`HouseView.treeAbove`, `orderTree` bez meze, `repeat`),
  `components/game/hud/VassalsPanel.tsx` (řádek Páni – strom nahoru; řádek Vazalové – `repeat`;
  klik na rod stromu → akce), `apps/web/lib/house.ts` (`houseActionsForPlayer`),
  `app/game/actions/house.ts` (server action `houseActions`)
- Test: `lib/__tests__/house-view.test.ts`, `hud/__tests__/VassalsPanel.behavior.test.tsx`
- Docs: `docs/code/web-ui.md` – Vazalové

- [x] **Step 1: Testy** – pán pána jako `house-overlord` odsazený o patro; bez pánů
      `house-independent`; opakovaný rod se značkou a popiskem, bez potomků; klik na rod stromu
      bez dohody načte akce a ukáže `house-actions` (Nabídnout, Požádat, Blokovat, Válka s důvody);
      přímý pán a vazal mají dál `AgreementActions`.
- [x] **Step 2:** FAIL → **Step 3:** implementace (Rozhodnutí plánu 17) → **Step 4:** PASS.
- [x] **Step 5:** docs, commit `feat(web): strom vazalů v záložce Vazalové`.

### Úloha 10: E2E

**Files:**

- Create: `apps/web/e2e/family-tree.spec.ts`
- Modify: `apps/web/e2e/multiplayer.spec.ts` (strom vazalů – řetěz A → B → C: C vidí B jako
  `house-lord` a A jako `house-overlord`, A vidí C jako `house-subvassal`), specy s přejmenovaným
  helperem (Úloha 7)

- [x] **Step 1:** `family-tree.spec.ts` – nový hráč založí ves, otevře Rod: hlava rodu
      (`family-member` s rokem založení a praporcem) s manželkami a pod ní synové (zakladatelé –
      vojvoda s manželkami a syny), žádná `family-unknown-head`; Vazalové: `house-independent`.
- [x] **Step 2:** e2e podle Global Constraints pro `family-tree.spec.ts`, `multiplayer.spec.ts`
      a `newcomers.spec.ts` PASS;
      pak celé `npx playwright test --workers=1` (ostatní specy s helperem Vazalové).
      Hotovo: `family-tree.spec.ts`, `newcomers.spec.ts` a nové / upravené testy
      `multiplayer.spec.ts` PASS; celé e2e 146 PASS, 4 pády pod zátěží (odhlášení, návrat
      z hradiště, most, nájezd) samostatně PASS (9 testů s celým `group-raid.spec.ts`).
- [x] **Step 3:** commit `test(e2e): rodokmen a strom vazalů`.

### Úloha 11: Závěr

- [x] `docs/design/family-tree.md` – stav „implementováno“ s odkazy na `docs/code`;
      `docs/code/village-people.md`, `vassalage.md`, `world.md`, `web-ui.md` projít;
      `npm run check:docs`.
- [x] Hlásit koordinátorovi: migrace `0067_house_lord` čeká na `npm run db:migrate` do `bohemia`
      a `bohemia_play`; otevřené otázky návrhu 1–3.
- [x] Commit `docs: rodokmen a strom vazalů – stav po implementaci`.
