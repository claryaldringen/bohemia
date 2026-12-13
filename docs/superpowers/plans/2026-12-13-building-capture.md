# Dobývání budov – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Útok na obydlí, dvorec, dílnu a kostel znamená po boji o ves probít se dovnitř (lidé uvnitř – boj u dveří 1 : 2, kostel napřed vyrazí dveře) a nic víc; na mapě vsi, se kterou je rod ve válce, má hráč k dispozici vybavení všech budov bez cizích lidí – odveze ho Obchodem bez placení (skupinou ve vsi nebo výpravou pro věci z vlastní vsi), jeho lidé z něj jedí a budovu může zapálit tlačítkem; Útok s Ctrl budovu rovnou zapálí; NPC velitel se probíjí do kostela, dvorce, dílen a obydlí a odváží od nejcennějšího.

**Architecture:** Přístup 1 specu – dům nemá žádný stav. **Vybavení budovy** počítá čistá funkce `buildingStock` nad stavem vsi (už ve větvi). **K dispozici** rozhoduje krok výpravy z faktů mapy (`buildingsAtHand` v `war/building-access.ts` – válka, budova bez lidí jiného rodu podle `PartyPresence.house` / `.church`, poražení u dveří se nepočítají). Co výprava vezme (odvoz, jídlo), pošle vsi schránkou `building-taken` na další den a do té doby si to pamatuje (`JourneyState.taken`), aby nevzala dvakrát. Útok nese na cíli `mode` (`enter` / `burn`; bez něj starší bod po staru). Výprava pro věci je skupina výpravy, kterou hráč neřídí (vzor posel), protože jen krok výpravy vidí, kdo je v budovách.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/building-capture.md` (celý, schválený – Martin 13. 12. 2026: „Ano, schvaluji“). Navazuje: `docs/design/groups.md` – Útok na dům, Útok na kostel, Obchod skupiny ve vsi; `docs/design/demolition.md` – Rozebrat a Zapálit; `docs/design/war.md` – Kořist. Mapa kódu: `docs/code/journey.md` (Útok skupiny na stavbu, Útok skupiny na kostel, Budova – dům, les a kostel, Obchod skupiny ve vsi, Skupina s NPC velitelem, Posel), `docs/code/village-buildings.md` (Obsazená budova – zásoby), `docs/code/village-core.md` (schránka), `docs/code/news.md`, `docs/code/web-ui.md`. Vzory: `docs/superpowers/plans/2026-12-10-church-attack.md`, `2026-12-11-group-trade.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“; commity Conventional Commits česky, zpráva v souboru (`git commit -F`), poslední řádek `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Pracovní strom `/private/tmp/claude-503/s/975266826738/scratchpad/wt-manor`, větev `feat/building-capture-v2`, úlohy postupně; žádné `git stash`, `git push`, migrace `bohemia` ani `bohemia_play`; `git add` jen souborů úlohy.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`; web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId`.
- Determinismus: krok výpravy po 1 / 7 / 40 taktech přes JSON = vcelku, ves po dnech = vcelku; pevné pořadí – budovy `enterableBuildings` (kostel, dvorec, dílny, obydlí, v každém druhu podle id), zboží `TRADE_GOODS`, hloučky v pořadí `groups`; žádný los navíc.
- Nové části stavu jsou volitelné, chybí = dnešní chování, převod `VILLAGE_MIGRATIONS` ani migrace DB žádná: `BuildingTarget.mode`, `ChurchTarget.mode`, `JourneyState.taken`, `JourneyState.doors`, `JourneyBurn.defenders`, `JourneyHerd.raw`, `JourneyParty.fetch`, `JourneyParty.npcRaided`, `PartyPresence.house`, `RaidLoot.raw`, `DoorSeat` s `dwellingId`, `smoke-out` s `dwellingId`, příkazy `take-goods`, `set-fire`, `fetch`, tělo schránky `building-taken`, zápis kroniky `building-taken`, upozornění `group-took`, `group-take-refused`.
- `Dwelling.captured`, `Church.captured` a `BuildingCapture` nikdy nebyly v main ani v DB – smazat bez převodu.
- Starší rozběhnuté útoky: `BuildingTarget` / `ChurchTarget` bez `mode` jdou po staru (vyplenit naráz a zapálit; kostel podle `way`); Útok na ohradu, modlu, svatyni, most a opevnění beze změny.
- Čísla beze změny: boj u dveří `WAR.churchDoor.attackers` (1) proti `FORTIFICATIONS.defense.gateMen` (2); dveře kostela `FORTIFICATIONS.assault.manHours.cutGate.palisade` (12 mužohodin), nejvýš `FORTIFICATIONS.assault.maxMen` (4); dosah `WAR.burn.reachM` (10 m); nosnost `WAR.carryKg.man` (25 kg) a `CARTS.loadKg`; kapacita obydlí i dílny `DWELLINGS[type].capacity` (zemnice 6, polozemnice / srub / vypletený 8, dvorec 10, `dvorec-srub` 12), kostela `churchCapacity`; žádné nové číslo – jediné pravidlo navíc je tabulka `CAPTURE` (`rules-capture.ts`).
- Nepřidávat pravidla navíc: žádná doba probíjení ani nakládání, žádná posádka, žádná mez počtu budov, žádné ukládání do cizí budovy (Dáš prázdná), žádný prapor ani stav domu, správce lidi do budov neposílá (beze změny).
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice (výjimka hlavičky „Dáš“ / „Dostaneš“); Babylon jen z konkrétních modulů, kreslit jen při změně; grafika jen CC0 nebo z 0 A.D. se zápisem do `LICENSES.md`.
- Před commitem `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`; Úloha 1 i `npm run test:slow` (zlatý otisk vsi beze změny); e2e jen v Úloze 12, sériově (`pgrep -f "[p]laywright"` s cestou binárky), `E2E_PORT=3017 TEST_DATABASE=bohemia_test_manor`.
- Každá úloha zapíše změnu do svého `docs/code/*.md` (`check:docs` hlídá jména); rozhodnutí v dokumentech – Martinova slova s datem, vlastní jako „návrh Clauda“.
- Pomocné funkce v ukázkách testů, které neuvádí žádné Interfaces (`fightsEachTick`, `takenOf`, `enterRun`, `command`, …), jsou lokální v souboru testu nad fixturami `capture-fixtures.ts` (Úloha 2).
- Unit testy ve workspace: `cd packages/game && npx vitest run <cesta>`, `cd apps/web && npx vitest run <cesta>`; číst po kouscích (`grep -n`, `sed -n`), úloha nejvýš ≈ 150 kroků; odchylky zapsat pod úlohu jako „Hotovo – odchylky:“.

## Review Focus

1. **Zásoby nevzniknou ani nezmizí za lhůty schránky** – odvoz, jídlo a Zapálit téže výpravy v týž den a den poté nevezmou víc, než v budovách je, a ves přijde o vzaté právě jednou – test `dvakrát týž den – podruhé jen zbytek` (Úloha 2), worker test `součet vsi a nákladu se nemění` (Úloha 7).
2. **Budova s lidmi jiného rodu uvnitř není k dispozici**, dokud se do ní útočníci neprobijí – ani pro odvoz, jídlo, Zapálit, Vejít či NPC; lidé téhož rodu a poražení u dveří ji neblokují – testy v Úlohách 2, 5, 6 a 7.
3. **Starší útoky a Ctrl** – cíl bez `mode` vyplení a zapálí jako dnes (i kostel `way`), s Ctrl se nic nevyplení (žádné `house-plunder` ani `church-plunder`), bez Ctrl se nic nenaloží ani nezapálí – testy v Úloze 3.
4. **Mír** – v míru (nebo po uzavření míru) se z budov nic nebere, nejí ani nezapaluje a výprava pro věci se vrátí prázdná – testy `ves v míru` v Úlohách 6, 7 a 8.
5. **Vcelku = po kouscích** – boj u dveří obydlí, jídlo přes hranici dne, odvoz, výprava pro věci a NPC po 1 / 7 / 40 taktech přes JSON dají tytéž události a stav – testy v Úlohách 3, 5, 6, 7, 8 a 9.

---

## Rozhodnutí plánu (návrh Clauda)

Technika a volby, které plynou ze specu. Úloha 12 je zapíše do `building-capture.md` jako „návrh Clauda“; Otázky na konci zůstávají otevřené (plán jede s výchozí volbou, změna je jedno místo v kódu).

1. **K dispozici** (`buildingsAtHand`) – válka jako u obchodu skupiny (`alarmOf` + `enemyHouses`; ves bez rodu ve válce není); budova stojí (obydlí, dílna, dvorec, kostel se střechou); uvnitř nejsou hloučky jiného rodu (`PartyPresence.houseId` ≠ rod výpravy). „Jeho lidé“ = celý rod. Obyvatelé vsi (simulace) se nepočítají – jako dnes u kostela (`churchOccupants`). Poražení u dveří (`JourneyState.doors`, `JourneyChurch.beaten`) se nepočítají; zranění obránci, kteří po prohraném boji zůstali uvnitř, uvnitř zůstanou a budovu neblokují.
2. **Lhůta schránky** – ves se o vzatém dozví `building-taken` na den výpravy + 1; výprava zapíše vzaté do `JourneyState.taken` (po vsích a dnech) a odečítá ho, dokud ves den nezapsala (`village.lastDay`); zápisy se dnem < den výpravy zapomene (bariéra `villageAt`). Dvě různé výpravy v týž den – ves vydá nejvýš, co má (jako dnes obchod skupiny).
3. **Vybavení** = `buildingStock` bez osiva a bez zrna z útěku (`keptGrain`) – jako dnešní plenění; podíl budovy se počítá ze zásob vsi v den výpravy (co ves vyrobí nebo jinde ztratí, mění i podíl – jako dnes u plenění domu). Zapálit a Ctrl – budova shoří i s osivem (jako dnes šípy).
4. **Odvoz** bere po budovách v pořadí `enterableBuildings`, každé budově jedno `building-taken`; co se nevejde, zůstane v budově (Martin 9. 12. 2026: „Co nepoberou, nechají v domě.“) – po druzích v pořadí `TRADE_GOODS`, poslední díl do zbytku nosnosti, kusové zboží celými kusy; mince a zlato neváží (vždy celé). Obilí napřed do jídla lidí, jídlo, víno a vosk do kořisti, ostatní zboží, mince, zlato a suroviny do nákladu stáda (smí ho nést jen hlouček stáda – jako `purchaseFits`).
5. **Suroviny** (`CraftRaw` – Martin 13. 12. 2026: „to se přece teď řeší tím obchodem“) – na straně Dostaneš; hmotnost: hlína, ruda, houba v kg, hrot `ARROWHEAD.ironG` / 1000 kg, kláda `TRADE_GOOD_VALUES.logs.carryKg`; doma houba a hroty do zásob řemesel (`crafts`), hlína, ruda a klády do první stojící dílny řemesla podle `CAPTURE.craftRaw` (podle id) – bez ní Otázka 1.
6. **Útok** – cíl nese `mode`: bez Ctrl `enter`, s Ctrl `burn`, bez `mode` starší bod. Boj o ves i s Ctrl jako dnes (spec, bod 1). `enter`: prázdná budova – dojdou ke dveřím, útok skončí; lidé uvnitř – boj u dveří (kostel napřed vyrazí), po výhře útok skončí; dveře nedostupné (zjistí až krok) – útok skončí bez události. `burn`: obydlí zapálí muž do 10 m, za vodou šípy; kostel šípy nebo žebřík; nic se nevyplení.
7. **Ctrl na obydlí s lidmi uvnitř** – jako kostel (groups.md – Útok na kostel, bod 8): lidé vyjdou (`smoke-out`), útok přejde na první jejich skupinu, která stojí venku.
8. **Vejít** – ozbrojení (`fightStrength(…).armed` – muž rodu, muž v letech obránce) do obydlí, dílny a dvorce vlastní vsi výpravy a do budovy cizí vsi, která je k dispozici; do vlastního kostela jako dnes (vlastní lidé, kolik se vejde). Lidé ze vsi ve výběru jdou jen ozbrojení. Neozbrojení do obydlí nevejdou (stojí u dveří) – nastěhování je v plánu dobytí vsi. Zajatci jen do obydlí vlastní vsi jako dnes (bez meze). Kapacita minus lidé výprav uvnitř; zajatci a obyvatelé se nepočítají.
9. **Jídlo** – v budově vlastní vsi jedí jako dnes na mapě vlastní vsi (jídlo budovy = zásoby vsi, `refillAtHome`); na mapě vsi ve válce jedí lidé (ne zajatci, jen se zásobou `foodKg` – jako dnes) napřed z budovy, ve které jsou, pak z ostatních budov k dispozici v jejich pořadí, poměrně ze všech jedlých druhů (bez vosku – jako `edibleLootKg`), teprve pak, co nesou.
10. **Zapálit tlačítkem** – budova k dispozici a na mapě její vsi stojí živý člověk výpravy (ne zajatec); chytne hned, bez chůze (jako u vlastních staveb jeden vesničan); shoří s tím, co v ní je; lidé výpravy uvnitř vyjdou.
11. **Výprava pro věci** – skupina výpravy (`JourneyParty.fetch`), kterou hráč neřídí (jako posel – je vidět a dá se napadnout): lidé a vozy z vlastní vsi (posádka jako výprava na trh – `marketCrew`, lidé v pořadí `pickMessenger`), dojde k dvorci cílové vsi, naloží vybrané, kolik je k dispozici a unese, a jde domů; mezitím mír nebo nic k dispozici – domů prázdná; napadená – po boji domů. Cíl: ves z přehledu trhu, se kterou je rod ve válce (Otázka 2).
12. **Odvoz skupinou** – nový příkaz `take-goods` (obchod `trade` s vsí ve válce dál odmítá `at-war`); v panelu je místo zašedlého Obchodu (`tradeWhy`) Obchod v režimu odvozu (`PartyView.take`).
13. **Pravé tlačítko** na cizí budovu: k dispozici → Vejít; jinak za války Útok (jako dnes). Tlačítko Útok je vždy Útok. **Ctrl** = `ctrlKey || metaKey` (na macOS je Ctrl + klik pravé tlačítko).
14. **NPC velitel** – po vyhraném nájezdu (`npcRaided`) bere budovy v pořadí `CAPTURE.npcOrder` (kostel, dvorec, dílny, obydlí), v každém druhu nejbližší dveřmi k hloučku velitele (remíza nižší id), i s lidmi uvnitř (boj u dveří); u budovy naloží její vybavení od nejcennějšího za kg (cena `groupTradeOffer` ÷ `TRADE_GOOD_VALUES[good].carryKg`, mince a zlato napřed, suroviny ne – nemají cenu) do `roomForPurchase`; plno nebo nic dalšího → `turnHome`. Nezapaluje.
15. **Kronika vsi** – „Nepřítel odvezl zásoby z domu.“ (dílny / dvorce / kostela), snědené „Nepřítel snědl jídlo z domu.“ (…); za den a budovu jeden řádek.

---

### Task 1: Ves – vybavení budovy bez obsazení a schránka vzatého vybavení

> **Předletová rozhodnutí:** (F1) suroviny bez dílny se ukládají do nového volitelného `VillageState.rawStore?: Partial<CraftRaw>`; nově postavená dílna řemesla si z něj vezme. Sjednoť test (`… bez hrnčíře se hlína uloží` – `rawStore.clayKg`), Interfaces i Rozhodnutí plánu 5 – „propadne“ nikde nezůstane.

> **Rozhodnutí koordinátora (návrh Clauda – ztrátu bez důvodu nenabízet):** suroviny odvezené domů se uloží vždy, i když ves dílnu toho řemesla nemá (hlína počká na hrnčíře) – test `kořist doma – … bez hrnčíře hlína propadne` se mění na `… bez hrnčíře se hlína uloží` (`crafts.clayKg` přibude).

**Files:**

- Modify: `packages/game/src/domain/village/types/types-capture.ts` (smazat `BuildingCapture`; `CaptureRef` = „budova, do které se dá vejít“), `types/types-people.ts` (smazat `Dwelling.captured`), `types/types-masonry.ts` (smazat `Church.captured`), `buildings/disused.ts` (smazat `isCaptured`, `outOfUse`), `core/building-stores.ts` (bez větve `captured`, `isDisused` místo `outOfUse`, volba `withoutSeed`, `buildingKind`, `enterableBuildings`), `rules/rules-capture.ts` (`npcOrder` = `['church', 'manor', 'workshop', 'dwelling']`, typ i s `'church'`; komentář `craftRaw` – suroviny se odvážejí obchodem, Martin 13. 12. 2026), `core/inbox.ts` (tělo `building-taken`, `case`; `mergeBuildingTaken` tam, kde se volá `mergeHousePlunders`), `types/types-chronicle.ts` (zápis `building-taken`, `RaidLoot.raw?: CraftRaw`), `war/raid-apply.ts` (`addLoot` – `raw` přes `addCraftRaw`), `apps/web/lib/village-view-chronicle.ts` (`chronicleText`)
- Create: `packages/game/src/domain/village/core/building-taken.ts`, `packages/game/src/domain/village/crafts/craft-raw.ts`
- Test: `village/core/__tests__/building-stores.test.ts` (úprava; fixtura `manorVillage()` a `ref` přesunout do nového `village/core/__tests__/building-fixtures.ts`), `village/core/__tests__/building-taken.test.ts`, `apps/web/lib/__tests__/village-view-chronicle-taken.test.ts`
- Docs: `docs/code/village-buildings.md` (sekce „Obsazená budova – zásoby“ → „Vybavení budovy“), `docs/code/village-core.md` (schránka), `docs/code/news.md` (kronika)

**Interfaces:**

- Consumes: `buildingStock`, `CAPTURE`, `CaptureRef`, `BuildingGoods`, `CraftRaw` (ve větvi), `applyHousePlunder`, `applyChurchPlunder`, `addGood`, `villageGoodStock`, `villageManorId`.
- Produces:

```ts
export type BuildingKind = 'church' | 'manor' | 'workshop' | 'dwelling';
export function buildingKind(state: VillageState, ref: CaptureRef): BuildingKind;
/** Stojící budovy, do kterých se dá vejít (obydlí, dílny, dvorec; kostel se střechou), v pořadí `CAPTURE.npcOrder`, v každém druhu podle id. */
export function enterableBuildings(state: VillageState): CaptureRef[];
export function buildingStock(
  state: VillageState,
  day: number,
  ref: CaptureRef,
  opts?: { keptGrainKg?: number; withoutSeed?: true },
): BuildingGoods;
export interface BuildingTaken {
  journeyId: string;
  building: CaptureRef;
  goods: TradeGoods;
  raw?: CraftRaw;
  eaten?: true;
  leader?: string;
}
// VillageEventBody: | ({ kind: 'building-taken' } & BuildingTaken)
// ChronicleEvent: | { day: number; kind: 'building-taken'; building: CaptureRef; what: BuildingKind; goods: TradeGoods; raw?: CraftRaw; eaten?: true }
export function applyBuildingTaken(
  state: VillageState,
  day: number,
  body: BuildingTaken,
): ChronicleEvent[];
export function mergeBuildingTaken(events: readonly ChronicleEvent[]): ChronicleEvent[];
/** Ubere suroviny dílny budovy `dwellingId` (hlína, ruda, klády z dílny; houba a hroty z `crafts`), nejvýš co je; vrátí ubrané. */
export function takeCraftRaw(state: VillageState, dwellingId: number, raw: CraftRaw): CraftRaw;
/** Kořist doma: houba a hroty do `crafts`, hlína, ruda a klády do první stojící dílny řemesla z `CAPTURE.craftRaw` (podle id); vrátí přidané (bez dílny se nepřidá – Otázka 1). */
export function addCraftRaw(state: VillageState, raw: CraftRaw): CraftRaw;
```

- [ ] **Step 1: Testy** (FAIL) – fixtura `manorVillage()` souboru `building-stores.test.ts` (dvorec 1, obydlí 2–4, kovárny 5 a 6, uhlíř 7, rýžovník 8, šperkař 9, kostel 50; `coins` 12, `arms.swords` 2, `storesKg` 5000, `crafts.ironBarsKg` 40, `crafts.bloomKg` 6, `crafts.charcoalKg` 20, kovárna 5 `oreKg` 30, `wares.waxKg` 3, `wineL` 300). Testy „obsazená …“ a `describe('isCaptured a outOfUse')` smazat.

```ts
it('pořadí budov – kostel, dvorec, dílny, obydlí, v každém druhu podle id', () => {
  expect(enterableBuildings(manorVillage())).toEqual([
    { kind: 'church', churchId: 50 },
    ref(1),
    ref(5),
    ref(6),
    ref(7),
    ref(8),
    ref(9),
    ref(2),
    ref(3),
    ref(4),
  ]);
  expect(buildingKind(manorVillage(), ref(1))).toBe('manor');
  expect(buildingKind(manorVillage(), ref(5))).toBe('workshop');
});
it('bez osiva – jako plenění domu', () => {
  const s = manorVillage();
  s.reservedSeedKg = 400;
  expect(buildingStock(s, DAY, ref(2), { withoutSeed: true }).goods.grain).toBeCloseTo(
    houseStock(s, DAY, 2, { withoutSeed: true }).grainKg,
  );
});
it('CAPTURE.npcOrder – kostel, dvorec, dílny, obydlí', () =>
  expect(CAPTURE.npcOrder).toEqual(['church', 'manor', 'workshop', 'dwelling']));
// building-taken.test.ts
it('dvorec – mince, meče a obilí ubudou, zbytek je dál vsi', () => {
  const s = manorVillage();
  const ev = applyBuildingTaken(s, DAY, {
    journeyId: 'j',
    building: ref(1),
    goods: { coins: 5, swords: 2, grain: 20 },
  });
  expect(s.coins).toBe(7);
  expect(villageGoodStock(s, 'swords', DAY)).toBe(0);
  expect(s.storesKg).toBeCloseTo(4980);
  expect(ev).toEqual([
    {
      day: DAY,
      kind: 'building-taken',
      building: ref(1),
      what: 'manor',
      goods: { coins: 5, swords: 2, grain: 20 },
    },
  ]);
});
it('chce víc, než ves má – ubude a do kroniky jde jen to, co měla', () => {
  const s = manorVillage();
  const ev = applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(1), goods: { coins: 50 } });
  expect(s.coins).toBe(0);
  expect(ev[0]).toMatchObject({ goods: { coins: 12 } });
});
it('kovárna – hřivny ze zásoby vsi, ruda z dílny, houba ze zásob řemesel', () => {
  const s = manorVillage();
  applyBuildingTaken(s, DAY, {
    journeyId: 'j',
    building: ref(5),
    goods: { ironBars: 20 },
    raw: { oreKg: 30, bloomKg: 3 },
  });
  expect(s.crafts?.ironBarsKg).toBe(20);
  expect(s.dwellings.find((d) => d.id === 5)!.workshop!.oreKg).toBe(0);
  expect(s.crafts?.bloomKg).toBe(3);
});
it('uhlíř – uhlí z jeho milířů, uhlí kováře beze změny', () => {
  const s = manorVillage();
  const kg = buildingStock(s, DAY, ref(7)).goods.charcoal ?? 0;
  applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(7), goods: { charcoal: kg } });
  expect(buildingStock(s, DAY, ref(7)).goods.charcoal ?? 0).toBe(0);
  expect(s.crafts?.charcoalKg).toBe(20);
});
it('kostel – svíčky a víno', () => {
  const s = manorVillage();
  applyBuildingTaken(s, DAY, {
    journeyId: 'j',
    building: { kind: 'church', churchId: 50 },
    goods: { wax: 2, wine: 10 },
  });
  expect(s.wares?.waxKg).toBe(1);
  expect(s.wineL).toBe(290);
});
it('zrno ze zapečetěných jam nebere', () => {
  const s = withSealedPit(manorVillage(), 1000); // jáma zapečetěná, 1000 kg
  const loose = looseGrainKg(s);
  applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(1), goods: { grain: 99999 } });
  expect(s.storesKg).toBeCloseTo(5000 - loose);
});
it('budova nestojí – nic, bez kroniky', () => {
  const s = manorVillage();
  expect(
    applyBuildingTaken(s, DAY, { journeyId: 'j', building: ref(99), goods: { coins: 5 } }),
  ).toEqual([]);
  expect(s.coins).toBe(12);
});
it('snědené – zápis s eaten; dva zápisy téhož dne a budovy – jeden řádek', () => {
  const s = manorVillage();
  const a = applyBuildingTaken(s, DAY, {
    journeyId: 'j',
    building: ref(2),
    goods: { grain: 5 },
    eaten: true,
  });
  const b = applyBuildingTaken(s, DAY, {
    journeyId: 'j',
    building: ref(2),
    goods: { grain: 3 },
    eaten: true,
  });
  expect(mergeBuildingTaken([...a, ...b])).toEqual([
    {
      day: DAY,
      kind: 'building-taken',
      building: ref(2),
      what: 'dwelling',
      goods: { grain: 8 },
      eaten: true,
    },
  ]);
});
it('kořist doma – houba a hroty do zásob řemesel, ruda do první kovárny, bez hrnčíře hlína propadne', () => {
  const s = manorVillage();
  expect(addCraftRaw(s, { bloomKg: 2, arrowheads: 10, oreKg: 5, clayKg: 40 })).toEqual({
    bloomKg: 2,
    arrowheads: 10,
    oreKg: 5,
  });
  expect(s.crafts?.bloomKg).toBe(8);
  expect(s.crafts?.arrowheads).toBe(10);
  expect(s.dwellings.find((d) => d.id === 5)!.workshop!.oreKg).toBe(35);
});
// web
it('kronika – odvezené a snědené podle druhu budovy', () => {
  const e = {
    day: 1,
    kind: 'building-taken',
    building: { kind: 'dwelling', dwellingId: 5 },
    goods: { ironBars: 20 },
  } as const;
  expect(chronicleText({ ...e, what: 'workshop' }, 'Kněžice')).toBe(
    'Nepřítel odvezl zásoby z dílny.',
  );
  expect(chronicleText({ ...e, what: 'manor' }, 'Kněžice')).toBe(
    'Nepřítel odvezl zásoby z dvorce.',
  );
  expect(chronicleText({ ...e, what: 'dwelling', eaten: true }, 'Kněžice')).toBe(
    'Nepřítel snědl jídlo z domu.',
  );
  expect(
    chronicleText({ ...e, building: { kind: 'church', churchId: 1 }, what: 'church' }, 'Kněžice'),
  ).toBe('Nepřítel odvezl zásoby z kostela.');
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/building-stores.test.ts src/domain/village/core/__tests__/building-taken.test.ts` → FAIL (`enterableBuildings`, `applyBuildingTaken` neexistují).
- [ ] **Step 3:** Úklid a `buildingStock` (Interfaces; `withoutSeed` se předá `houseStock`; doc komentář `keptGrainKg` odkáže na `JourneyState.keptGrain`).
- [ ] **Step 4:** `applyBuildingTaken` v `core/building-taken.ts` – ubere jen ze zdrojů, ze kterých `buildingStock` budovu počítá, nejvýš co tam je: jídlo a víno obydlí přes `applyHousePlunder` (zrno mimo jámy; jeho zápis kroniky se zahodí), vosk a víno kostela přes `applyChurchPlunder` (totéž), uhlí uhlíře z jeho milířů (pole, která čte `kilnCharcoalKg`), ostatní zboží `addGood(state, good, -Math.min(x, villageGoodStock(state, good, day)), day)`, suroviny `takeCraftRaw`; zápis kroniky s tím, co opravdu ubylo (nic – žádný). `takeCraftRaw` / `addCraftRaw` v `crafts/craft-raw.ts`; `addLoot` volá `addCraftRaw(state, loot.raw)`.
- [ ] **Step 5:** Kronika ve webu (`chronicleText` – texty z testu).
- [ ] **Step 6:** Testy z kroku 1 PASS (i `cd apps/web && npx vitest run lib/__tests__/village-view-chronicle-taken.test.ts`); kontroly z Global Constraints vč. `npm run test:slow`.
- [ ] **Step 7:** Docs (Files), commit `feat(game): ves – vybavení budovy bez obsazení a schránka vzatého vybavení`.

---

### Task 2: Výprava – vybavení k dispozici

> **Předletová rozhodnutí:** (F2) test volá `lootHome` se všemi povinnými argumenty; (F3) `roomForPurchase` a `goodsWeightKg` počítají i hmotnost `JourneyHerd.raw` – `war/journey-trade-load.ts` patří do Files a má test „po odvozu surovin skupina neunese víc než nosnost“; (F4) podmínka, kdy ves vzaté už přijala, musí sedět i pro ves dopočtenou přesně ke dni výpravy – test `ves dopočtená k témuž dni – výprava nevezme dvakrát`; (F14) kontrolu války vytkni do jednoho predikátu sdíleného s `tradeAtVillage` (žádná kopie).

**Files:**

- Create: `packages/game/src/domain/war/building-access.ts`, `packages/game/src/domain/war/__tests__/capture-fixtures.ts`
- Modify: `war/journey-types.ts` (`JourneyState.taken?`, `JourneyState.doors?`, `PartyPresence.house?`, `JourneyHerd.raw?`), `war/journey-inside.ts` (`outsidePresences` vynechá i `house`; `houseGroupsIn`), `application/party-presence.ts` (`presencesIn` – hloučky v obydlí zvlášť s `house`, jako s `church`), `war/journey-raid.ts` (`lootHome` – `herd.raw` do `RaidLoot.raw`), `war/journey.ts` (`forgetTaken` na začátku dne, kde `roadFoodDay`)
- Test: `war/__tests__/building-access.test.ts`, `application/__tests__/party-presence-house.test.ts`
- Docs: `docs/code/journey.md` (nová sekce „Vybavení budov k dispozici“)

**Interfaces:**

- Consumes: `enterableBuildings`, `buildingStock` (Úloha 1), `roomForPurchase`, `loadGoods`, `roomOf`, `plunderersIn`, `TRADE_GOOD_VALUES`, `ARROWHEAD`.
- Produces:

```ts
export interface JourneyTaken {
  villageId: string;
  day: number;
  goods: TradeGoods;
  raw?: CraftRaw;
}
export interface JourneyDoor {
  villageId: string;
  dwellingId: number;
  beaten: PartyTarget[];
}
// PartyPresence.house?: { villageId: string; dwellingId: number }; JourneyHerd.raw?: CraftRaw
export function houseGroupsIn(
  presences: readonly PartyPresence[],
  villageId: string,
  dwellingId: number,
): PartyPresence[];
/** Rod vsi ve válce s rodem výpravy (`alarmOf` + `enemyHouses`, jako `tradeAtVillage`); ves bez rodu – false; nenačtené – `MissingData`. */
export function atWarWith(villageId: string, world: CampaignWorld): boolean;
/** `enterableBuildings` bez budov s hloučky jiného rodu (fakta `house` / `church`), poražení (`doors`, `churches[].beaten`) se nepočítají; válku ověří volající. */
export function buildingsAtHand(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  facts: readonly PartyPresence[],
): CaptureRef[];
/** Vybavení budov `refs` (`buildingStock` s `withoutSeed` a `keptGrain`) minus `taken` té vsi se dnem > `village.lastDay`, odečtené v pořadí `refs`. */
export function stockAtHand(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  refs: readonly CaptureRef[],
): { ref: CaptureRef; goods: BuildingGoods }[];
export function sumGoods(list: readonly { goods: BuildingGoods }[]): BuildingGoods;
/** Ubere `want` z budov `stock` v jejich pořadí, nejvýš co v nich je; každé budově `building-taken` na `s.day + 1` (ref `journey:<id>:<takt>:<n>`, `leader` z `s.leaderName`), zápis do `taken`. Vrátí vzaté. */
export function takeFromBuildings(
  s: JourneyState,
  villageId: string,
  stock: readonly { ref: CaptureRef; goods: BuildingGoods }[],
  want: BuildingGoods,
  out: TickOut,
  eaten?: true,
): BuildingGoods;
/** Naloží hloučkům `groupIds` nejvýš `wants` (Rozhodnutí plánu 4 a 5) po druzích v pořadí `order`, pak suroviny; vrátí naložené. Mutuje stav. */
export function loadTaken(
  s: JourneyState,
  groupIds: readonly number[],
  wants: BuildingGoods,
  order: readonly TradeGood[],
): BuildingGoods;
/** Zapomene `taken` se dnem < `s.day`. */
export function forgetTaken(s: JourneyState): void;
// capture-fixtures.ts
export const CELL: GridCell; // { x: 1, y: 0 }, mapa vsi 'knezice' (rod 'h-knezice')
export const NEAR: Pos;
export const FAR: Pos;
export const ACROSS: Pos; // u dveří dvorce, na mapě daleko, za potokem
export function enemyVillage(): VillageState; // dvorec 1 (coins 12, arms.swords 2), obydlí 2, kovárna 5 (crafts.ironBarsKg 40, oreKg 30), kostel 50 (wares.waxKg 3, wineL 300), storesKg 2000
export function worldOf(
  v: VillageState,
  opts?: { facts?: PartyPresence[]; peace?: true; river?: true },
): CampaignWorld;
export function party(
  men: number,
  at: Pos,
  opts?: { carts?: number; foodKg?: number; attack?: FightTarget; npc?: true },
): JourneyState; // rod 'h-lhota'
export function buildingTarget(dwellingId: number, extra?: Partial<BuildingTarget>): BuildingTarget;
export function churchTarget(extra?: Partial<ChurchTarget>): ChurchTarget;
export function presenceIn(building: CaptureRef, houseId: string, men?: number): PartyPresence;
export function targetOf(p: PartyPresence): PartyTarget;
export const DAY_TICKS: number; // taktů za herní den
export function emptyOut(): TickOut;
export function ctxOf(world: CampaignWorld): TickContext;
export function run(
  world: CampaignWorld,
  from: JourneyState,
  ticks: number,
  chunk?: number,
): {
  state: JourneyState;
  events: NewVillageEvent[];
  notices: CampaignNotice[];
  fightCommands: FightCommand[];
};
/** Totéž po 1, 7 a 40 taktech přes JSON jako vcelku (stav, události, upozornění, záměry). */
export function chunksAgree(world: () => CampaignWorld, from: JourneyState, ticks: number): boolean;
/** Ves zapíše schránku `events` za den `day` (`applyInboxDay`). */
export function after(
  v: VillageState,
  events: readonly NewVillageEvent[],
  day: number,
): VillageState;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
const manor = { kind: 'dwelling', dwellingId: 1 } as const;
const church = { kind: 'church', churchId: 50 } as const;
it('za války jsou k dispozici všechny budovy bez cizích lidí; kostel s cizí skupinou ne, s lidmi rodu ano', () => {
  const v = enemyVillage();
  const s = party(4, NEAR);
  expect(buildingsAtHand(s, 'knezice', v, [])).toEqual(enterableBuildings(v));
  expect(buildingsAtHand(s, 'knezice', v, [presenceIn(church, 'h-knezice')])).not.toContainEqual(
    church,
  );
  expect(buildingsAtHand(s, 'knezice', v, [presenceIn(church, 'h-lhota')])).toContainEqual(church);
  expect(buildingsAtHand(s, 'knezice', v, [presenceIn(manor, 'h-knezice')])).not.toContainEqual(
    manor,
  );
});
it('poražení u dveří budovu neblokují', () => {
  const s = party(4, NEAR);
  const x = presenceIn(manor, 'h-knezice');
  s.doors = [{ villageId: 'knezice', dwellingId: 1, beaten: [targetOf(x)] }];
  expect(buildingsAtHand(s, 'knezice', enemyVillage(), [x])).toContainEqual(manor);
});
it('atWarWith – válka ano, mír a ves bez rodu ne', () => {
  expect(atWarWith('knezice', worldOf(enemyVillage()))).toBe(true);
  expect(atWarWith('knezice', worldOf(enemyVillage(), { peace: true }))).toBe(false);
});
it('dvakrát týž den – podruhé jen zbytek; po zápisu vsi zase ze stavu vsi', () => {
  const v = enemyVillage();
  const s = party(4, NEAR);
  const out = emptyOut();
  takeFromBuildings(
    s,
    'knezice',
    stockAtHand(s, 'knezice', v, [manor]),
    { goods: { coins: 12 } },
    out,
  );
  expect(out.events.map((e) => e.body)).toEqual([
    { kind: 'building-taken', journeyId: s.id, building: manor, goods: { coins: 12 } },
  ]);
  expect(sumGoods(stockAtHand(s, 'knezice', v, [manor])).goods.coins ?? 0).toBe(0);
  const next = after(v, out.events, s.day + 1);
  s.day += 2;
  forgetTaken(s);
  expect(s.taken).toBeUndefined();
  expect(sumGoods(stockAtHand(s, 'knezice', next, [manor])).goods.coins ?? 0).toBe(0);
});
it('loadTaken – mince celé, zboží do nosnosti, co se nevejde, zůstane', () => {
  const s = party(1, NEAR, { foodKg: 0 });
  const got = loadTaken(s, [s.groups[0]!.id], { goods: { coins: 12, ironBars: 40 } }, TRADE_GOODS);
  expect(got).toEqual({ goods: { coins: 12, ironBars: 25 } });
  expect(s.herd?.goods).toEqual({ coins: 12, ironBars: 25 });
});
it('loadTaken – obilí do jídla, ruda do nákladu stáda, domů v kořisti', () => {
  const s = party(2, NEAR, { foodKg: 0 });
  const got = loadTaken(
    s,
    [s.groups[0]!.id],
    { goods: { grain: 10 }, raw: { oreKg: 30 } },
    TRADE_GOODS,
  );
  expect(got).toEqual({ goods: { grain: 10 }, raw: { oreKg: 30 } });
  expect(s.herd?.raw).toEqual({ oreKg: 30 });
  expect(lootHome(s, s.groups[0]!, s.members, 0, false)?.raw).toEqual({ oreKg: 30 });
});
// party-presence-house.test.ts
it('hlouček v obydlí je ve faktech s house a mezi venkovními není', () => {
  const facts = presencesIn(journeyWithGroupInHouse('knezice', 1), CELL);
  expect(facts.filter((x) => x.house !== undefined)).toHaveLength(1);
  expect(outsidePresences(facts).some((x) => x.house !== undefined)).toBe(false);
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/building-access.test.ts src/application/__tests__/party-presence-house.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (Interfaces; `loadTaken` – obilí přes jídlo lidí jako `loadPurchase`, jídlo, víno a vosk `loadGoods`, ostatní do `JourneyHerd.goods` / `.raw`; zboží mimo kořist jen s hloučkem stáda – jinak se ten druh přeskočí).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(game): výprava – vybavení budov k dispozici`.

---

### Task 3: Útok – probít se, s Ctrl zapálit

> **Předletové rozhodnutí:** (F5) zapálení Útokem s Ctrl odečte už vzaté (`taken`) stejně jako `setFire` a v požáru shoří celé vybavení budovy – jídlo, výrobky a suroviny dílny, mince a zbroj dvorce, svíčky a víno kostela (spec: „co je uvnitř, shoří“); test `Ctrl – shoří i výrobky dílny a mince dvorce, bez už vzatého`.

**Files:**

- Modify: `war/journey-types.ts` (`BuildingTarget.mode?: 'enter' | 'burn'`, `ChurchTarget.mode?: 'enter' | 'burn'`), `war/journey-burn.ts` (`approachBuilding`, `buildingBurnAt` jen bez `enter`), `war/journey-church.ts` (`approachChurch`), `war/battle-fire.ts` (`fireInBattle` – cíl s `mode: 'enter'` nestřílí), `application/expedition.ts` (vstup Útoku `{ villageId; dwellingId; burn?: true }` a `{ villageId; churchId; burn?: true }` – `way` ze vstupu pryč; `verifyBuilding`, `verifyChurch`), `apps/web/lib/expedition-input.ts` (`parseExpeditionInput` – `burn: true`, vstup s `way` odmítne), `apps/web/lib/scene/journey-orders.ts` (`churchAttackTarget` bez `way`)
- Test: `war/__tests__/journey-capture.test.ts`, `application/__tests__/expedition-capture.test.ts`; úprava `application/__tests__/expedition-church.test.ts` (`way` → `burn`), `apps/web/lib/scene/__tests__/journey-orders.test.ts`, `apps/web/lib/__tests__/expedition-input.test.ts`
- Docs: `docs/code/journey.md` (Útok skupiny na stavbu, Útok skupiny na kostel – `mode`)

**Interfaces:**

- Consumes: fixtury `capture-fixtures.ts` (Úloha 2).
- Produces: `BuildingTarget.mode`, `ChurchTarget.mode`; `ExpeditionCommand` attack cíl `{ villageId: string; dwellingId: number; burn?: true }` | `{ villageId: string; churchId: number; burn?: true }`; text `DOOR_UNREACHABLE = 'Ke dveřím se nedá dojít.'` (exportovaný z `application/expedition.ts`).

- [ ] **Step 1: Testy** (FAIL):

```ts
it('Útok na dům: po nájezdu dojdou ke dveřím, nic nenaloží ani nezapálí, útok skončí', () => {
  const r = run(
    worldOf(enemyVillage()),
    party(4, FAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
    80,
  );
  expect(r.events.map((e) => e.body.kind)).toEqual([]);
  expect(r.state.parties[0]!.attack).toBeUndefined();
  expect(Math.sqrt(dist2(r.state.groups[0]!.pos, buildingTarget(2).pos))).toBeLessThanOrEqual(
    WAR.burn.reachM,
  );
});
it('Útok s Ctrl: muž u domu ho zapálí bez plenění – shoří i s osivem', () => {
  const v = enemyVillage();
  const r = run(
    worldOf(v),
    party(4, NEAR, { attack: buildingTarget(2, { mode: 'burn', raided: true }) }),
    5,
  );
  expect(r.events.map((e) => e.body.kind)).toEqual(['building-fire']);
  expect(r.events[0]!.body).toMatchObject({ dwellingId: 2, left: houseStock(v, r.state.day, 2) });
});
it('starší bod bez mode – vyplení a zapálí jako dnes', () => {
  const r = run(
    worldOf(enemyVillage()),
    party(4, NEAR, { attack: buildingTarget(2, { raided: true }) }),
    5,
  );
  expect(r.events.map((e) => e.body.kind)).toEqual(['house-plunder', 'building-fire']);
});
it('dům za potokem: bez Ctrl útok skončí bez události, s Ctrl zápalné šípy', () => {
  const w = worldOf(enemyVillage(), { river: true });
  expect(
    run(w, party(4, ACROSS, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }), 40)
      .events,
  ).toEqual([]);
  const lit = run(
    w,
    party(4, ACROSS, { attack: buildingTarget(2, { mode: 'burn', raided: true }) }),
    40,
  );
  expect(lit.state.burns?.[0]).toMatchObject({ dwellingId: 2, arrows: true });
});
it('prázdný kostel: Útok dojde ke dveřím a skončí; s Ctrl zapálí bez church-plunder', () => {
  const w = worldOf(enemyVillage());
  expect(
    run(
      w,
      party(4, FAR, { attack: churchTarget({ mode: 'enter', way: 'door', raided: true }) }),
      80,
    ).events,
  ).toEqual([]);
  const lit = run(
    w,
    party(4, FAR, { attack: churchTarget({ mode: 'burn', way: 'roof', raided: true }) }),
    200,
  );
  expect(lit.events.map((e) => e.body.kind)).toEqual(['church-fire']);
});
it('kostel s lidmi: vyrazí dveře, boj u dveří, po výhře útok skončí bez kořisti a ohně', () => {
  const w = worldOf(enemyVillage(), {
    facts: [presenceIn({ kind: 'church', churchId: 50 }, 'h-knezice', 1)],
  });
  const r = run(
    w,
    party(4, NEAR, { attack: churchTarget({ mode: 'enter', way: 'door', raided: true }) }),
    400,
  );
  expect(r.state.churches?.[0]).toMatchObject({ doorBroken: true });
  expect(
    r.events.map((e) => e.body.kind).filter((k) => k === 'church-plunder' || k === 'church-fire'),
  ).toEqual([]);
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
  const start = party(4, FAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) });
  expect(chunksAgree(() => worldOf(enemyVillage()), start, 280)).toBe(true);
  const burn = party(4, FAR, { attack: buildingTarget(2, { mode: 'burn', raided: true }) });
  expect(chunksAgree(() => worldOf(enemyVillage()), burn, 280)).toBe(true);
});
// use-case
it('attack bez burn → mode enter; s burn → mode burn', async () => {
  expect(await target({ villageId: 'knezice', dwellingId: 2 })).toMatchObject({
    kind: 'building',
    mode: 'enter',
  });
  expect(await target({ villageId: 'knezice', dwellingId: 2, burn: true })).toMatchObject({
    kind: 'building',
    mode: 'burn',
  });
});
it('kostel bez burn → way door, mode enter; s burn → way roof, mode burn', async () => {
  expect(await target({ villageId: 'knezice', churchId: 50 })).toMatchObject({
    way: 'door',
    mode: 'enter',
  });
  expect(await target({ villageId: 'knezice', churchId: 50, burn: true })).toMatchObject({
    way: 'roof',
    mode: 'burn',
  });
});
it('dům za vodou bez burn → no-target „Ke dveřím se nedá dojít.“; s burn bez luku → dnešní důvod', async () => {
  expect(await refusal({ villageId: 'knezice', dwellingId: 2 })).toEqual({
    ok: false,
    reason: 'no-target',
    text: 'Ke dveřím se nedá dojít.',
  });
  expect(await refusal({ villageId: 'knezice', dwellingId: 2, burn: true })).toMatchObject({
    text: 'Dům je za vodou a nikdo nemá luk.',
  });
});
// web
it('parseExpeditionInput – attack s burn projde, s way odmítne', () => {
  expect(
    parseExpeditionInput(attackInput({ villageId: 'v', churchId: 1, burn: true })).command,
  ).toMatchObject({ target: { burn: true } });
  expect(() =>
    parseExpeditionInput(attackInput({ villageId: 'v', churchId: 1, way: 'roof' })),
  ).toThrow();
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-capture.test.ts src/application/__tests__/expedition-capture.test.ts` → FAIL.
- [ ] **Step 3:** `approachBuilding` – Rozhodnutí plánu 6 (`burn` – `light` s `left` = `houseFood(s, t, ctx)` bez plenění a bez `at.door`, aby scéna neukazovala vynášení – `plunderingAt`; lidé uvnitř obydlí řeší Úlohy 4–5). `approachChurch` – `enter`: lidé uvnitř → vyrážení a boj jako dnes, po výhře (`beaten`) nebo prázdný → `menAtSite`, pak `endAttack`; `burn`: přeskočí plenění, šípy a žebřík jako dnes. Bez `mode` beze změny.
- [ ] **Step 4:** Use-case a web podle Interfaces (stávající testy `journey-burn`, `journey-plunder`, `journey-church*` staví cíle bez `mode` – zůstanou zelené).
- [ ] **Step 5:** PASS (i `cd apps/web && npx vitest run lib/scene/__tests__/journey-orders.test.ts lib/__tests__/expedition-input.test.ts`); kontroly.
- [ ] **Step 6:** Docs, commit `feat(game): Útok se probije dovnitř, s Ctrl zapálí`.

---

### Task 4: Lidé v budově – Vejít, kapacita, hořící střecha

> **Předletové rozhodnutí:** (F6) použij existující `smokeOut` (zobecni na `CaptureRef`, ne nová `applySmokeOut`); (F7) test „správce lidi do domu neposílá“ je pojistka proti regresi (nemusí být RED) – označ ho tak v komentáři.

**Files:**

- Modify: `war/journey-inside.ts` (`enterHouse` – Rozhodnutí plánu 8, i budova cizí vsi k dispozici; `enterChurch` i cizí kostel k dispozici – jen ozbrojení; `isArmedMember`; `houseOccupants`; `smokeOut(s, villageId, building: CaptureRef, ctx, out)`; `partyHidden` i obydlí s vlastními lidmi; `houseGroupIds` jen hloučky zajatců), `war/journey-food.ts` (`eatOnRoad` vynechá jen zajatce v domě), `war/journey-types.ts` (`JourneyCommand` `smoke-out` i `{ kind: 'smoke-out'; villageId: string; dwellingId: number }`), `war/journey.ts` (dispatch `smoke-out` s `dwellingId`), `war/journey-burn.ts` (`light` – `smoke-out` výpravám s hloučky v obydlí podle `houseGroupsIn`, vlastní hloučky vyjdou hned), `war/journey-parties.ts` (příkaz `enter` – dům vsi výpravy nebo budova k dispozici), `application/expedition.ts` (`verifyHouse`, `verifyChurchEnter` – i budova cizí vsi k dispozici; lidé ze vsi do domu jen ozbrojení), `application/expedition-view.ts` (`PartyView.groups[].house?: { villageId: string; dwellingId: number }`)
- Test: `war/__tests__/journey-house-inside.test.ts`, `application/__tests__/expedition-house-enter.test.ts`; úprava `war/__tests__/journey-inside.test.ts` (test „vlastní lidé stojí u dveří“ – jen neozbrojení)
- Docs: `docs/code/journey.md` (Budova – dům, les a kostel – Ozbrojení v domě)

**Interfaces:**

- Consumes: `buildingsAtHand`, `atWarWith`, `houseGroupsIn`, `PartyPresence.house` (Úloha 2); `DWELLINGS`, `churchCapacity`, `fightStrength`.
- Produces:

```ts
/** Ozbrojený člen (osoba ze stavu jeho vsi v den výpravy – `fightStrength(…).armed`: muž rodu, muž v letech obránce); zajatec nikdy. */
export function isArmedMember(s: JourneyState, m: JourneyMember, ctx: TickContext): boolean;
export function smokeOut(
  s: JourneyState,
  villageId: string,
  building: CaptureRef,
  ctx: TickContext,
  out: TickOut,
): void;
// PartyView.groups[].house?: { villageId: string; dwellingId: number }
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('do zemnice vejde 6 ozbrojených, sedmý a neozbrojení stojí venku', () => {
  const r = enterRun(
    homeVillageWithZemnice(3),
    { armed: 7, unarmed: 2 },
    { villageId: 'lhota', dwellingId: 3 },
  );
  expect(inside(r.state, 'house')).toHaveLength(DWELLINGS.zemnice.capacity); // 6
  expect(outside(r.state)).toHaveLength(3);
});
it('dílna na polozemnici pojme 8', () => {
  const r = enterRun(
    homeVillageWithWorkshop('polozemnice', 4),
    { armed: 10, unarmed: 0 },
    { villageId: 'lhota', dwellingId: 4 },
  );
  expect(inside(r.state, 'house')).toHaveLength(8);
});
it('zajatci vejdou bez meze a dostanou captive-housed jako dnes', () => {
  const r = enterRun(
    homeVillageWithZemnice(3),
    { armed: 0, unarmed: 0, captives: 9 },
    { villageId: 'lhota', dwellingId: 3 },
  );
  expect(r.events.filter((e) => e.body.kind === 'captive-housed')).toHaveLength(9);
});
it('do cizí budovy k dispozici vejdou ozbrojení; do budovy s lidmi jiného rodu ne', () => {
  const free = run(
    worldOf(enemyVillage()),
    enterParty(4, { villageId: 'knezice', dwellingId: 2 }),
    80,
  );
  expect(inside(free.state, 'house')).toHaveLength(4);
  const held = run(
    worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice')],
    }),
    enterParty(4, { villageId: 'knezice', dwellingId: 2 }),
    80,
  );
  expect(inside(held.state, 'house')).toHaveLength(0);
});
it('uvnitř je Útok na skupinu ani Stráž nenajdou a skupina nečeká', () => {
  const s = run(
    worldOf(enemyVillage()),
    enterParty(4, { villageId: 'knezice', dwellingId: 2 }),
    80,
  ).state;
  expect(outsidePresences(presencesIn(s, CELL))).toEqual([]);
  expect(partyHidden(s, s.parties[0]!)).toBe(true);
});
it('Útok s Ctrl zapálí obydlí s lidmi uvnitř – smoke-out, v taktu doručení vyjdou, nikdo nezemře', () => {
  const r = run(
    worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 3)],
    }),
    party(4, NEAR, { attack: buildingTarget(2, { mode: 'burn', raided: true }) }),
    5,
  );
  expect(r.fightCommands.map((c) => c.body)).toContainEqual({
    kind: 'smoke-out',
    villageId: 'knezice',
    dwellingId: 2,
  });
  const defender = applySmokeOut(groupInHouseJourney('knezice', 2, 3), {
    villageId: 'knezice',
    dwellingId: 2,
  });
  expect(defender.groups.every((g) => g.inside === undefined)).toBe(true);
  expect(defender.members.filter((m) => m.status === 'active')).toHaveLength(3);
});
it('správce lidi do domu neposílá', () => {
  const intents = alarmIntentsFor(attackedHomeVillage());
  expect(intents.some((i) => i.kind === 'enter' && i.target.kind === 'house')).toBe(false);
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () =>
  expect(
    chunksAgree(
      () => worldOf(enemyVillage()),
      enterParty(4, { villageId: 'knezice', dwellingId: 2 }),
      120,
    ),
  ).toBe(true));
// use-case
it('Vejít do cizí budovy k dispozici je záměr enter, do budovy s cizími lidmi no-house', async () => {
  expect(await enterVerdict({ villageId: 'knezice', dwellingId: 2 })).toMatchObject({ ok: true });
  expect(
    await enterVerdict(
      { villageId: 'knezice', dwellingId: 2 },
      { facts: [presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice')] },
    ),
  ).toEqual({ ok: false, reason: 'no-house' });
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-house-inside.test.ts src/application/__tests__/expedition-house-enter.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (Interfaces, Rozhodnutí plánu 8; volné místo = `DWELLINGS[d.type].capacity` − živí lidé výprav v obydlí – vlastní hloučky a `houseGroupsIn`; ozbrojení nad kapacitu, neozbrojení, zajatci v cizí vsi a dobytek stojí venku v nové stojící skupině jako u `enterChurch`).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(game): ozbrojení smějí do domu, dílny a dvorce, hořící střecha je vyžene`.

---

### Task 5: Boj u dveří obydlí

> **Předletové rozhodnutí:** (F11) test `neozbrojení uvnitř se vzdají, jakmile útočníci projdou dveřmi` (ženy a děti zavřené v obydlí bez ozbrojených → zajatci, budova k dispozici).

**Files:**

- Modify: `war/journey-types.ts` (`DoorSeat` = `{ villageId; churchId; at }` | `{ villageId; dwellingId; at }`; `JourneyBurn.defenders?: PartyTarget[]`), `war/journey-fight.ts` (`openDoorFight` zkopíruje seat obou druhů; konec boje u dveří obydlí nechá útok běžet jako u kostela), `war/church-door-fight.ts` (`doorHeld` i `house`; `beatAtDoor` u obydlí do `JourneyState.doors`), `war/journey-burn.ts` (`approachBuilding` `enter`: lidé uvnitř – `houseGroupsIn` jiného rodu bez `doors.beaten` – a dveře dostupné → hloučky ke dveřím (`menAtSite`) a `openDoorFight` bez vyrážení; po výhře útok skončí; `burn` s lidmi uvnitř – zapsat `defenders` a po zapálení útok na první skupinu venku jako `afterFire` kostela), `application/expedition-view.ts` (boj nese `door` obou druhů)
- Test: `war/__tests__/journey-house-door.test.ts`
- Docs: `docs/code/journey.md` (Útok skupiny na stavbu – boj u dveří obydlí)

**Interfaces:**

- Consumes: `houseGroupsIn`, `JourneyDoor`, `JourneyState.doors` (Úloha 2), `smokeOut` (Úloha 4).
- Produces: `DoorSeat` s `dwellingId`; `JourneyState.doors[].beaten` plněné bojem.

- [ ] **Step 1: Testy** (FAIL):

```ts
const inHouse = presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 3);
it('lidé v obydlí – bez vyrážení rovnou boj u dveří 1 : 2', () => {
  const fights = fightsEachTick(
    worldOf(enemyVillage(), { facts: [inHouse] }),
    party(6, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
    60,
  );
  expect(fights.length).toBeGreaterThan(0);
  for (const f of fights) {
    expect(f.door).toMatchObject({ villageId: 'knezice', dwellingId: 2 });
    expect(activeAtDoor(f, 'attack')).toBeLessThanOrEqual(WAR.churchDoor.attackers);
    expect(activeAtDoor(f, 'defense')).toBeLessThanOrEqual(FORTIFICATIONS.defense.gateMen);
  }
});
it('vyhrají – poražení v doors, budova je k dispozici, útok skončí bez kořisti a ohně', () => {
  const r = run(
    worldOf(enemyVillage(), { facts: [inHouse] }),
    party(8, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
    400,
  );
  expect(r.state.doors?.[0]).toMatchObject({ villageId: 'knezice', dwellingId: 2 });
  expect(buildingsAtHand(r.state, 'knezice', enemyVillage(), [inHouse])).toContainEqual({
    kind: 'dwelling',
    dwellingId: 2,
  });
  expect(
    r.events.map((e) => e.body.kind).filter((k) => k === 'house-plunder' || k === 'building-fire'),
  ).toEqual([]);
  expect(r.state.parties[0]!.attack).toBeUndefined();
});
it('prohrají – jdou domů, budova k dispozici není', () => {
  const strong = presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 8);
  const r = run(
    worldOf(enemyVillage(), { facts: [strong] }),
    party(1, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
    400,
  );
  expect(r.state.parties.every((p) => p.phase === 'home' || p.phase === 'done')).toBe(true);
  expect(buildingsAtHand(r.state, 'knezice', enemyVillage(), [strong])).not.toContainEqual({
    kind: 'dwelling',
    dwellingId: 2,
  });
});
it('Útok s Ctrl na obydlí s lidmi – zapálí, útok přejde na první skupinu, která vyšla', () => {
  const r = run(
    worldOf(enemyVillage(), { facts: [inHouse] }),
    party(4, NEAR, { attack: buildingTarget(2, { mode: 'burn', raided: true }) }),
    5,
  );
  expect(r.state.burns?.[0]?.defenders).toEqual([targetOf(inHouse)]);
  const out = run(
    worldOf(enemyVillage(), { facts: [{ ...inHouse, house: undefined }] }),
    r.state,
    2,
  );
  expect(out.state.parties[0]!.attack).toMatchObject({ kind: 'party', partyId: inHouse.partyId });
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
  const start = party(6, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) });
  expect(chunksAgree(() => worldOf(enemyVillage(), { facts: [inHouse] }), start, 280)).toBe(true);
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-house-door.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (`church-door-fight.test.ts` a `journey-church-door.test.ts` zelené beze změny).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(game): boj u dveří domu, dílny a dvorce`.

---

### Task 6: Na místě – jídlo z budov a Zapálit tlačítkem

> **Předletové rozhodnutí:** (F8) platí poznámka koordinátora výš – chůze nejbližšího schopného muže, budova chytne v taktu příchodu; testy úlohy uprav na tuto chůzi (spec se opraví v Úloze 12: „nejbližší schopný muž dojde a zapálí“). Rozhodnutí plánu 10 o zapálení bez chůze tím padá. (F14) výběr muže sdílej s `pickMessenger` (žádná kopie).

> **Rozhodnutí koordinátora (návrh Clauda – věc, která ve hře nedává smysl, je chyba):** Zapálit tlačítkem pošle k budově nejbližšího schopného muže výpravy na mapě (živý, nezraněný, ne zajatec, nebojuje); budova chytne, až dojde do `WAR.burn.reachM` (10 m) – jako zapálení Útokem s Ctrl. Nikdo schopný na mapě → `no-target` „Nikdo nemůže zapálit.“. Test: `set-fire – nejbližší muž dojde a zapálí, budova chytne až v taktu příchodu`.

**Files:**

- Create: `packages/game/src/domain/war/journey-building-food.ts`, `packages/game/src/domain/war/journey-set-fire.ts`
- Modify: `war/journey-food.ts` (`roadFoodDay` – napřed `eatFromBuildings`, `eatOnRoad` sní jen zbytek potřeby), `war/journey-types.ts` (`JourneyCommand` `{ kind: 'set-fire'; villageId: string; building: CaptureRef }`), `war/journey-parties.ts` (`applyCommand` – `set-fire`), `war/journey-burn.ts` a `journey-church.ts` (export zapálení pro `setFire`), `application/expedition.ts` (`ExpeditionCommand` `{ kind: 'set-fire'; villageId: string; building: CaptureRef }` bez výběru lidí, `verifySetFire` – `not-at-war`, `no-target`), `application/expedition-view.ts` (`ExpeditionView.atHand?: { villageId: string; buildings: CaptureRef[] }[]` – vsi ve válce, na jejichž mapě výprava stojí)
- Test: `war/__tests__/journey-building-food.test.ts`, `war/__tests__/journey-set-fire.test.ts`, `application/__tests__/expedition-set-fire.test.ts`
- Docs: `docs/code/journey.md` (nová sekce „Na místě – jídlo z budov a Zapálit“)

**Interfaces:**

- Consumes: `atWarWith`, `buildingsAtHand`, `stockAtHand`, `takeFromBuildings` (Úloha 2), `smokeOut` (Úloha 4), `foodNeedOf`, `edibleLootKg`.
- Produces:

```ts
/** Začátek dne: lidé na mapách vsí ve válce sní z budov k dispozici (Rozhodnutí plánu 9); `building-taken` s `eaten`; vrátí snědené kg po číslech lidí. */
export function eatFromBuildings(
  s: JourneyState,
  world: CampaignWorld,
  out: TickOut,
): Map<number, number>;
/** Zapálit (Rozhodnutí plánu 10): obydlí `building-fire`, kostel `church-fire` na den + 1 s tím, co v budově je; jinak nic. */
export function setFire(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'set-fire' }>,
  ctx: TickContext,
  out: TickOut,
): void;
// ExpeditionView.atHand?: { villageId: string; buildings: CaptureRef[] }[]
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('na mapě vsi ve válce jedí napřed z budov k dispozici, pak co nesou', () => {
  const s = party(2, NEAR, { foodKg: 5 });
  const r = runAcrossDay(worldOf(enemyVillage()), s);
  expect(r.state.members.map((m) => m.foodKg)).toEqual([5, 5]);
  expect(r.events.map((e) => e.body)).toContainEqual(
    expect.objectContaining({ kind: 'building-taken', eaten: true }),
  );
});
it('v budově jedí napřed z ní', () => {
  const r = runAcrossDay(
    worldOf(enemyVillage()),
    partyInHouse(2, { villageId: 'knezice', dwellingId: 2 }, { foodKg: 5 }),
  );
  expect(takenOf(r)[0]).toMatchObject({
    building: { kind: 'dwelling', dwellingId: 2 },
    eaten: true,
  });
});
it('budova s cizími lidmi – z ní nejí', () => {
  const r = runAcrossDay(
    worldOf(enemyVillage(), { facts: [presenceIn({ kind: 'church', churchId: 50 }, 'h-knezice')] }),
    party(2, NEAR, { foodKg: 5 }),
  );
  expect(takenOf(r).some((b) => b.building.kind === 'church')).toBe(false);
});
it('ves v míru – jedí, co nesou', () => {
  const r = runAcrossDay(worldOf(enemyVillage(), { peace: true }), party(2, NEAR, { foodKg: 5 }));
  expect(takenOf(r)).toEqual([]);
  expect(r.state.members.every((m) => (m.foodKg ?? 0) < 5)).toBe(true);
});
it('zajatci z budov nejí – snědené = potřeba jednoho vlastního člověka', () => {
  const s = partyWithCaptives(1, 3, NEAR, { foodKg: 5 });
  const own = s.members.find((m) => m.captive === undefined)!;
  const r = runAcrossDay(worldOf(enemyVillage()), s);
  const eaten = takenOf(r).reduce(
    (kg, b) => kg + Object.values(b.goods).reduce((a, x) => a + (x ?? 0), 0),
    0,
  );
  expect(eaten).toBeCloseTo(foodNeedOf(own.bornDay, r.state.day));
});
it('vcelku = po kouscích přes hranici dne', () =>
  expect(
    chunksAgree(() => worldOf(enemyVillage()), party(2, NEAR, { foodKg: 5 }), 3 * DAY_TICKS),
  ).toBe(true));
it('Zapálit budovu k dispozici – building-fire na další den s tím, co v ní je', () => {
  const v = enemyVillage();
  const s = party(1, FAR);
  const out = emptyOut();
  setFire(
    s,
    { kind: 'set-fire', villageId: 'knezice', building: { kind: 'dwelling', dwellingId: 2 } },
    ctxOf(worldOf(v)),
    out,
  );
  expect(out.events.map((e) => e.body)).toEqual([
    { kind: 'building-fire', journeyId: s.id, dwellingId: 2, left: houseStock(v, s.day, 2) },
  ]);
});
it('Zapálit – budova s cizími lidmi, ves v míru nebo nikdo na mapě – nic', () => {
  const cmd = {
    kind: 'set-fire',
    villageId: 'knezice',
    building: { kind: 'dwelling', dwellingId: 2 },
  } as const;
  expect(
    fired(
      party(1, FAR),
      cmd,
      worldOf(enemyVillage(), { facts: [presenceIn(cmd.building, 'h-knezice')] }),
    ),
  ).toEqual([]);
  expect(fired(party(1, FAR), cmd, worldOf(enemyVillage(), { peace: true }))).toEqual([]);
  expect(fired(partyElsewhere(1), cmd, worldOf(enemyVillage()))).toEqual([]);
});
it('Zapálit budovu s našimi lidmi uvnitř – vyjdou', () => {
  const s = partyInHouse(2, { villageId: 'knezice', dwellingId: 2 });
  fired(
    s,
    { kind: 'set-fire', villageId: 'knezice', building: { kind: 'dwelling', dwellingId: 2 } },
    worldOf(enemyVillage()),
  );
  expect(s.groups.every((g) => g.inside === undefined)).toBe(true);
});
// use-case
it('set-fire v míru → not-at-war; budova mimo atHand → no-target; pohled atHand jen ves ve válce s výpravou na mapě', async () => {
  expect(await setFireVerdict({ peace: true })).toEqual({ ok: false, reason: 'not-at-war' });
  expect(
    await setFireVerdict({ facts: [presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice')] }),
  ).toEqual({ ok: false, reason: 'no-target' });
  expect((await viewOf()).atHand).toEqual([
    { villageId: 'knezice', buildings: enterableBuildings(enemyVillage()) },
  ]);
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-building-food.test.ts src/domain/war/__tests__/journey-set-fire.test.ts src/application/__tests__/expedition-set-fire.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (Interfaces; jedlé druhy obilí, luštěniny, maso, sýr, víno; každý člen v pořadí `members` bere svou potřebu poměrně ze všech jedlých druhů budovy; `setFire` – `left` obydlí = `buildingStock` s osivem minus `taken`, kostel `ChurchStock` téhož; cíl kostela z `churchDoorOf`).
- [ ] **Step 4:** PASS; kontroly (`journey-food.test.ts` zelené).
- [ ] **Step 5:** Docs, commit `feat(game): lidé jedí z budov k dispozici, Zapálit cizí budovu`.

---

### Task 7: Odvoz skupinou

**Files:**

- Create: `packages/game/src/domain/war/journey-take.ts`, `packages/game/src/application/building-take.ts`
- Modify: `war/journey-types.ts` (`JourneyCommand` `{ kind: 'take-goods'; people?: number[]; villageId: string; wants: TradeGoods; raw?: CraftRaw }`), `war/war-types.ts` (`CampaignNoticeKind` – `'group-took'`, `'group-take-refused'`), `war/journey-parties.ts` (`applyCommand` – `take-goods`), `application/expedition.ts` (`ExpeditionCommand` `{ kind: 'take-goods'; villageId: string; wants: TradeGoods; raw?: CraftRaw }`, `verifyTake` – tvar jako `cleaned` v `group-trade.ts` (kusové zboží celé, mince a zlato smí) a místo: `trade-bad`, `trade-not-here`, `not-at-war`), `application/expedition-view.ts` (`PartyView.take?: PartyTakeView` vedle `tradeWhy: 'at-war'` – web ho začne číst v Úloze 11), `apps/web/lib/player-notices.ts` (věty `group-took`, `group-take-refused`)
- Test: `war/__tests__/journey-take.test.ts`, `application/__tests__/expedition-take.test.ts`, `application/__tests__/step-journeys-take.test.ts`
- Docs: `docs/code/journey.md` (nová sekce „Odvoz z budov skupinou“)

**Interfaces:**

- Consumes: `atWarWith`, `buildingsAtHand`, `stockAtHand`, `sumGoods`, `takeFromBuildings`, `loadTaken` (Úloha 2); `standingForTrade`, `npcLedRefusal`.
- Produces:

```ts
export type TakeReason = 'busy' | 'npc-led' | 'no-host' | 'peace' | 'nothing' | 'no-room';
/** Naloží hloučkům `groupIds` na mapě vsi `villageId` nejvýš `wants` z budov k dispozici (`loadTaken` v pořadí `order`) a vsi pošle `building-taken`; vrátí naložené, nebo důvod. Sdílí odvoz skupinou (Úloha 7), výprava pro věci (Úloha 8) a NPC (Úloha 9). */
export function takeGoodsHere(
  s: JourneyState,
  groupIds: readonly number[],
  villageId: string,
  wants: BuildingGoods,
  order: readonly TradeGood[],
  ctx: TickContext,
  out: TickOut,
  only?: readonly CaptureRef[],
): BuildingGoods | TakeReason;
/** Příkaz `take-goods`: stojící hloučky vybraných (`standingForTrade`) na mapě prvního z nich, ves mapy = `villageId`; upozornění `group-took` (payload `{ journeyId, villageId, goods, raw? }`) nebo `group-take-refused` (`{ journeyId, villageId, reason }`). */
export function takeAtVillage(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'take-goods' }>,
  chosen: readonly JourneyMember[],
  ctx: TickContext,
  out: TickOut,
): void;
export interface PartyTakeView {
  home: string;
  villageId: string;
  name: string;
  atHand: BuildingGoods;
  carried: TradeGoods;
  room: number;
}
/** Pohled skupiny (vzor `partyTradeView`): stojí na mapě vsi ve válce – vybavení k dispozici (fakta `partiesOnCell`, `taken`), nesené, volné místo; jinak undefined. */
export async function partyTakeView(
  deps: TradeSpotDeps & { journeys: Pick<JourneyRepository, 'activeIn' | 'checkpoint'> },
  journey: JourneyState,
  partyId: number,
): Promise<PartyTakeView | undefined>;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
const take = (wants: TradeGoods, raw?: CraftRaw) =>
  ({ kind: 'take-goods', villageId: 'knezice', wants, ...(raw ? { raw } : {}) }) as const;
it('stojící hlouček odveze vybrané – náklad ve skupině, building-taken po budovách', () => {
  const r = command(
    worldOf(enemyVillage()),
    party(2, NEAR, { carts: 1 }),
    take({ coins: 12, ironBars: 40 }),
  );
  expect(r.state.herd?.goods).toEqual({ coins: 12, ironBars: 40 });
  expect(r.events.map((e) => e.body)).toEqual([
    {
      kind: 'building-taken',
      journeyId: r.state.id,
      building: { kind: 'dwelling', dwellingId: 1 },
      goods: { coins: 12 },
    },
    {
      kind: 'building-taken',
      journeyId: r.state.id,
      building: { kind: 'dwelling', dwellingId: 5 },
      goods: { ironBars: 40 },
    },
  ]);
  expect(r.notices[0]).toMatchObject({
    kind: 'group-took',
    payload: { goods: { coins: 12, ironBars: 40 } },
  });
});
it('chce víc, než je k dispozici – jen co je; nevejde se – zbytek zůstane', () => {
  expect(
    command(worldOf(enemyVillage()), party(2, NEAR, { carts: 1 }), take({ coins: 99 })).state.herd
      ?.goods,
  ).toEqual({ coins: 12 });
  expect(
    command(worldOf(enemyVillage()), party(1, NEAR, { foodKg: 0 }), take({ ironBars: 40 })).state
      .herd?.goods,
  ).toEqual({ ironBars: 25 });
});
it('podvržené zboží, které v budovách není – group-take-refused nothing', () => {
  expect(
    command(worldOf(enemyVillage()), party(2, NEAR), take({ furs: 5 })).notices[0],
  ).toMatchObject({ kind: 'group-take-refused', payload: { reason: 'nothing' } });
});
it('budova s cizími lidmi se nepočítá', () => {
  const w = worldOf(enemyVillage(), {
    facts: [presenceIn({ kind: 'dwelling', dwellingId: 1 }, 'h-knezice')],
  });
  expect(command(w, party(2, NEAR), take({ coins: 12 })).notices[0]).toMatchObject({
    payload: { reason: 'nothing' },
  });
});
it('ves v míru – peace; hlouček v pohybu, v boji či uvnitř – busy', () => {
  expect(
    command(worldOf(enemyVillage(), { peace: true }), party(2, NEAR), take({ coins: 1 }))
      .notices[0],
  ).toMatchObject({ payload: { reason: 'peace' } });
  expect(
    command(worldOf(enemyVillage()), walkingParty(2), take({ coins: 1 })).notices[0],
  ).toMatchObject({ payload: { reason: 'busy' } });
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () =>
  expect(
    chunksAgree(
      () => worldOf(enemyVillage()),
      withIntent(party(2, NEAR, { carts: 1 }), take({ coins: 12 })),
      80,
    ),
  ).toBe(true));
// step-journeys-take.test.ts – skutečné schránky
it('součet vsi a nákladu se nemění – dvakrát týž den, jídlo a další den', async () => {
  const total = (): number => coinsOfVillage() + coinsCarried();
  const before = total();
  await takeTwiceSameDay({ coins: 12 });
  await advanceDays(2);
  expect(total()).toBe(before);
  expect(coinsOfVillage()).toBe(0);
});
// pohled
it('PartyView.take jen u stojící skupiny na mapě vsi ve válce', async () => {
  expect((await partyView(party(2, NEAR))).take?.atHand.goods.coins).toBe(12);
  expect((await partyView(walkingParty(2))).take).toBeUndefined();
  expect((await partyView(party(2, NEAR), { peace: true })).take).toBeUndefined();
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-take.test.ts src/application/__tests__/expedition-take.test.ts src/application/__tests__/step-journeys-take.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (vzor `tradeAtVillage` a `tradeSpot`, bez cen a mincí; `only` – jen tyto budovy, pro NPC).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(game): odvoz vybavení budov skupinou`.

---

### Task 8: Výprava pro věci z vlastní vsi

**Files:**

- Create: `packages/game/src/domain/war/journey-fetch.ts`, `packages/game/src/application/fetch-party.ts`
- Modify: `war/journey-types.ts` (`JourneyFetch`, `JourneyParty.fetch?`, `JourneyCommand` `fetch`), `war/journey.ts` (dispatch a `fetchTick` za `messengerTick`), `war/journey-parties.ts` (`chosenMembers` vynechá skupiny s `fetch` jako posla), `application/market.ts` (`MarketVillage.fetch?: BuildingGoods` u vsi z okolí ve válce; volitelné porty `fetch?: FetchViewDeps` v `MarketDeps`)
- Test: `war/__tests__/journey-fetch.test.ts`, `application/__tests__/fetch-party.test.ts`
- Docs: `docs/code/journey.md` (nová sekce „Výprava pro věci“), `docs/code/village-trade.md` (Výprava na trh – odkaz na odvoz)

**Interfaces:**

- Consumes: `takeGoodsHere` (Úloha 7), `atWarWith` (Úloha 2), `marketCrew`, `pickMessenger`, `sendAway`, vzor `sendMessenger` / `addMessenger` / `messengerTick`.
- Produces:

```ts
export interface JourneyFetch {
  to: CampaignVillage;
  wants: TradeGoods;
  raw?: CraftRaw;
  loaded?: true;
}
// JourneyCommand: | { kind: 'fetch'; recruits: JourneyRecruit[]; carts: JourneyCartLoad[]; to: CampaignVillage; wants: TradeGoods; raw?: CraftRaw; home?: CampaignVillage }
/** Lidé výpravy pro věci – `n` volných lidí vsi v pořadí `pickMessenger` (bez čísel `taken`); nestačí – null. */
export function pickFetchCrew(
  state: VillageState,
  day: number,
  villageId: string,
  n: number,
  taken: ReadonlySet<number>,
): JourneyRecruit[] | null;
/** Nová skupina s `fetch` jde pochodem k `to.pos` na `to.cell`. */
export function addFetch(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'fetch' }>,
  tick: number,
): void;
/** Skupina s `fetch` došla na mapu cíle – `takeGoodsHere` (pořadí `TRADE_GOODS`), `loaded`, `turnHome`; napadená – po boji domů. */
export function fetchTick(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void;
export type FetchSent = 'sent' | 'nobody' | 'not-at-war' | 'bad' | 'unreachable';
/** Ze vsi `villageId` hráče do vsi `targetId` z přehledu trhu ve válce s rodem; posádka `marketCrew({}, wants, vozy doma)`; vzor `sendMessenger` (běžící výprava – záměr `fetch`, jinak nová výprava). */
export async function sendFetchParty(
  deps: FetchDeps,
  input: {
    playerId: string;
    villageId: string;
    targetId: string;
    wants: TradeGoods;
    raw?: CraftRaw;
  },
): Promise<FetchSent>;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('dojde na mapu, naloží vybrané, kolik je k dispozici a unese, a jde domů', () => {
  const r = run(
    worldOf(enemyVillage()),
    fetchJourney({ wants: { coins: 12, ironBars: 40 }, carts: 1, men: 2 }),
    2000,
  );
  expect(r.events.map((e) => e.body.kind)).toEqual(['building-taken', 'building-taken']);
  expect(r.state.parties[0]!.phase).toBe('home');
  expect(r.state.herd?.goods).toEqual({ coins: 12, ironBars: 40 });
});
it('ves mezitím v míru – vrátí se prázdná', () => {
  const r = run(
    worldOf(enemyVillage(), { peace: true }),
    fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 }),
    2000,
  );
  expect(r.events.filter((e) => e.body.kind === 'building-taken')).toEqual([]);
  expect(r.state.parties[0]!.phase).toBe('home');
});
it('budovy s cizími lidmi se nepočítají', () => {
  const w = worldOf(enemyVillage(), {
    facts: [presenceIn({ kind: 'dwelling', dwellingId: 1 }, 'h-knezice')],
  });
  expect(
    run(w, fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 }), 2000).state.herd?.goods
      ?.coins ?? 0,
  ).toBe(0);
});
it('hráč ji neřídí – rozkaz Jdi se na ni nevztahuje', () => {
  const s = fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 });
  const goal = s.groups[0]!.goal;
  applyOrder(s, { kind: 'order', order: { kind: 'go', pos: { x: 0, z: 0 } } });
  expect(s.groups[0]!.goal).toEqual(goal);
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () =>
  expect(
    chunksAgree(
      () => worldOf(enemyVillage()),
      fetchJourney({ wants: { coins: 12 }, carts: 0, men: 1 }),
      600,
    ),
  ).toBe(true));
// use-case
it('odeslání do vsi ve válce v okolí – lidé a vozy pryč s výpravou', async () => {
  expect(
    await sendFetchParty(deps, {
      playerId: 'p',
      villageId: 'lhota',
      targetId: 'knezice',
      wants: { ironBars: 40 },
    }),
  ).toBe('sent');
  expect(awayPeople('lhota')).toHaveLength(
    marketCrew({}, { ironBars: 40 }, cartKindsAtHome('lhota')).porters,
  );
});
it('ves v míru – not-at-war; nikdo volný – nobody; zboží mimo seznam obchodu – bad', async () => {
  expect(await sendFetchParty(peaceDeps, input)).toBe('not-at-war');
  expect(await sendFetchParty(emptyVillageDeps, input)).toBe('nobody');
  expect(await sendFetchParty(deps, { ...input, wants: { sheep: 2 } })).toBe('bad');
});
it('přehled trhu – ves ve válce nese fetch s vybavením k dispozici', async () => {
  expect(
    (await marketOverview(depsWithFetch, query)).find((v) => v.villageId === 'knezice')?.fetch
      ?.goods.coins,
  ).toBe(12);
});
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-fetch.test.ts src/application/__tests__/fetch-party.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (Rozhodnutí plánu 11; cíl `to` = `journeyHome` cílové vsi jako u posla; vozy ze vsi s `Cart.journeyId` jako u rozkazu s vozy).
- [ ] **Step 4:** PASS; kontroly (`journey-messenger.test.ts`, `messengers.test.ts` zelené).
- [ ] **Step 5:** Docs, commit `feat(game): výprava pro věci z vlastní vsi`.

---

### Task 9: NPC velitel se probíjí do budov a odváží

**Files:**

- Create: `packages/game/src/domain/war/journey-npc-plunder.ts`
- Modify: `war/journey-types.ts` (`JourneyParty.npcRaided?: { villageId: string; done: CaptureRef[]; at?: CaptureRef }`), `war/journey-raid.ts` (`finishRaid` – vyhraný nájezd skupiny se živým NPC velitelem zapíše `npcRaided`), `war/journey.ts` (`npcPlunderStep` hned za `npcStep`), `war/journey-npc.ts` (komentář – kostely napadá)
- Test: `war/__tests__/journey-npc-plunder.test.ts`
- Docs: `docs/code/journey.md` (Skupina s NPC velitelem – Po nájezdu)

**Interfaces:**

- Consumes: `takeGoodsHere` s `only` (Úloha 7), `enterableBuildings`, `buildingKind` (Úloha 1), cíle s `mode: 'enter'` (Úloha 3) a boj u dveří obydlí (Úloha 5), `groupTradeOffer`, `TRADE_GOOD_VALUES`, `roomForPurchase`, `turnHome`, `churchDoorOf`.
- Produces:

```ts
/** Pořadí zboží od nejcennějšího za kg (Rozhodnutí plánu 14): mince a zlato napřed, pak cena `groupTradeOffer(village, day)` ÷ `carryKg`, remíza `TRADE_GOODS`. */
export function npcGoodsOrder(village: VillageState, day: number): TradeGood[];
/** NPC skupina se živým velitelem, `npcRaided` a bez útoku: u budovy `at` (do `WAR.burn.reachM`) naloží její vybavení (`takeGoodsHere` s `only: [at]`), pak další budova (`BuildingTarget` / `ChurchTarget` s `mode: 'enter'` a `raided`); plno nebo nic dalšího → `turnHome`, `npcRaided` zmizí. */
export function npcPlunderStep(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('po vyhraném nájezdu napřed kostel, pak dvorec, pak dílny, pak obydlí – v každém druhu nejbližší', () => {
  const v = enemyVillage();
  v.storesKg = 200; // vše se vejde – projdou všechny budovy
  const r = run(worldOf(v), npcAfterRaid(8, { carts: 4 }), 4000);
  expect(takenOf(r).map((b) => b.building)).toEqual([
    { kind: 'church', churchId: 50 },
    { kind: 'dwelling', dwellingId: 1 },
    { kind: 'dwelling', dwellingId: 5 },
    { kind: 'dwelling', dwellingId: 2 },
  ]);
});
it('odváží od nejcennějšího za kg – mince a meče napřed, obilí do zbytku nosnosti, pak domů', () => {
  const v = enemyVillage();
  v.churches = []; // první budova je dvorec
  const r = run(worldOf(v), npcAfterRaid(1, { carts: 0, foodKg: 0 }), 4000);
  expect(r.state.herd?.goods).toMatchObject({ coins: 12, swords: 2 });
  expect(
    roomForPurchase(
      r.state,
      r.state.groups.map((g) => g.id),
    ),
  ).toBeCloseTo(0);
  expect(takenOf(r).map((b) => b.building)).toEqual([{ kind: 'dwelling', dwellingId: 1 }]);
  expect(r.state.parties[0]!.phase).toBe('home');
});
it('nezapaluje', () => {
  const kinds = run(worldOf(enemyVillage()), npcAfterRaid(8, { carts: 4 }), 4000).events.map(
    (e) => e.body.kind,
  );
  expect(kinds.filter((k) => k === 'building-fire' || k === 'church-fire')).toEqual([]);
});
it('budova s lidmi – probije se dveřmi, pak odveze', () => {
  const w = worldOf(enemyVillage(), {
    facts: [presenceIn({ kind: 'dwelling', dwellingId: 1 }, 'h-knezice', 1)],
  });
  const r = run(w, npcAfterRaid(8, { carts: 4 }), 4000);
  expect(r.state.doors?.[0]).toMatchObject({ dwellingId: 1 });
  expect(
    takenOf(r).some((b) => b.building.kind === 'dwelling' && b.building.dwellingId === 1),
  ).toBe(true);
});
it('skupina hráče po nájezdu beze změny – stojí', () => {
  const r = run(worldOf(enemyVillage()), playerAfterRaid(4), 200);
  expect(takenOf(r)).toEqual([]);
  expect(r.state.parties[0]!.attack).toBeUndefined();
});
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () =>
  expect(chunksAgree(() => worldOf(enemyVillage()), npcAfterRaid(8, { carts: 4 }), 1200)).toBe(
    true,
  ));
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-npc-plunder.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (Rozhodnutí plánu 14; budova, ke které nedojdou nebo prohraný boj – do `done` bez nakládky; `journey-npc.test.ts` zelené).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(game): NPC velitel se probíjí do kostela, dvorce, dílen a obydlí`.

---

### Task 10: Web – Útok s Ctrl, kurzory, Vejít a Zapálit

> **Předletové rozhodnutí:** (F9) test „… s cizími lidmi – Útok“ musí ověřit, že pravé tlačítko na budovu se zavřenými cizími lidmi pošle Útok (ne jen `null`).

**Files:**

- Create: `apps/web/public/icons/war/burn-cursor.png` (`resources/assault-fire.png` zmenšený `sips -z 32 32`), zápis do `apps/web/public/icons/LICENSES.md`
- Modify: `apps/web/lib/scene/scene-pointer.ts` (`OrderMode.order`, `primary`, `hover` dostanou `mods: { ctrl: boolean }` – `ctrlKey || metaKey`), `apps/web/lib/scene/journey-orders.ts` (`buildingAttackTarget(hit, village, force, burn)`, `churchAttackTarget(hit, aim, village, force, burn)`, `houseClick(hit, own, atHand)`, `churchClick(hit, aim, own, atHand)`, `houseExits` i lidé z `PartyView.groups[].house`), `components/game/village-game/use-expedition-orders.ts` (nad budovou `ATTACK_CURSOR`, s Ctrl `BURN_CURSOR`; pravé tlačítko – Rozhodnutí plánu 13), `apps/web/lib/expedition-input.ts` (`set-fire`), `components/game/hud/selection/dwelling.tsx`, `crafts.tsx`, `church.tsx` (cizí budova v `ExpeditionView.atHand` – tlačítko Zapálit s ikonou a popiskem jako `StructureUseButtons` „Zapálit – shoří, oheň může přeskočit na domy“, pošle `set-fire`; Vyjít pro vlastní ozbrojené uvnitř)
- Test: `apps/web/lib/scene/__tests__/journey-orders.test.ts`, `apps/web/lib/__tests__/expedition-input.test.ts`, `components/game/village-game/__tests__/use-expedition-orders.behavior.test.tsx`, nový `components/game/hud/__tests__/ForeignBuilding.behavior.test.tsx`
- Docs: `docs/code/web-ui.md` (Útok v rozhraní – Ctrl, Vejít do domu, Zapálit cizí budovu)

**Interfaces:**

- Consumes: `ExpeditionView.atHand` (Úloha 6), `PartyView.groups[].house` (Úloha 4), vstup Útoku s `burn` (Úloha 3), `ExpeditionCommand` `set-fire` (Úloha 6).
- Produces: `BURN_CURSOR = "url('/icons/war/burn-cursor.png') 16 16, pointer"`.

- [ ] **Step 1: Testy** (FAIL):

```ts
it('Ctrl na dům a kostel pošle burn, bez Ctrl bez burn a bez way', () => {
  const v = { villageId: 'v', atWar: true };
  expect(buildingAttackTarget({ kind: 'dwelling', id: 5 }, v, true, true)).toEqual({
    villageId: 'v',
    dwellingId: 5,
    burn: true,
  });
  expect(buildingAttackTarget({ kind: 'dwelling', id: 5 }, v, true, false)).toEqual({
    villageId: 'v',
    dwellingId: 5,
  });
  expect(churchAttackTarget(null, { id: 1, way: 'roof' }, v, true, false)).toEqual({
    villageId: 'v',
    churchId: 1,
  });
  expect(churchAttackTarget(null, { id: 1, way: 'door' }, v, true, true)).toEqual({
    villageId: 'v',
    churchId: 1,
    burn: true,
  });
});
it('pravé tlačítko na cizí budovu k dispozici – Vejít, s cizími lidmi – Útok', () => {
  const atHand = [{ villageId: 'v', buildings: [{ kind: 'dwelling', dwellingId: 5 }] }];
  expect(houseClick({ kind: 'dwelling', id: 5 }, null, atHand)).toEqual({
    kind: 'enter',
    command: { kind: 'enter', target: { villageId: 'v', dwellingId: 5 } },
  });
  expect(houseClick({ kind: 'dwelling', id: 6 }, null, atHand)).toBeNull();
});
it('kurzor nad cizí budovou – Útok, s Ctrl zapálení, nad mostem s Ctrl beze změny', () => {
  expect(hoverCursor({ kind: 'dwelling', id: 5 }, { ctrl: false })).toBe(ATTACK_CURSOR);
  expect(hoverCursor({ kind: 'dwelling', id: 5 }, { ctrl: true })).toBe(BURN_CURSOR);
  expect(hoverCursor({ kind: 'bridge', id: 1 }, { ctrl: true })).toBe(ATTACK_CURSOR);
});
it('panel cizí budovy k dispozici – Zapálit pošle set-fire; mimo atHand tlačítko není', async () => {
  const sent = await clickBurn(renderForeignDwelling({ atHand: true }));
  expect(sent).toEqual({
    kind: 'set-fire',
    villageId: 'v',
    building: { kind: 'dwelling', dwellingId: 5 },
  });
  expect(
    renderForeignDwelling({ atHand: false }).queryByRole('button', { name: /Zapálit/ }),
  ).toBeNull();
});
it('parseExpeditionInput – set-fire jen s budovou', () => {
  expect(
    parseExpeditionInput(
      input({ kind: 'set-fire', villageId: 'v', building: { kind: 'church', churchId: 1 } }),
    ).command.kind,
  ).toBe('set-fire');
  expect(() => parseExpeditionInput(input({ kind: 'set-fire', villageId: 'v' }))).toThrow();
});
```

- [ ] **Step 2:** `cd apps/web && npx vitest run lib/scene/__tests__/journey-orders.test.ts lib/__tests__/expedition-input.test.ts components/game/hud/__tests__/ForeignBuilding.behavior.test.tsx` → FAIL.
- [ ] **Step 3:** Implementace (slova jen v `Tooltip` a kurzoru; kurzor se překreslí i při stisku Ctrl bez pohybu myši – `keydown` / `keyup` zavolá `hover` s posledním místem).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(web): Útok s Ctrl zapálí, Vejít do domu, Zapálit cizí budovu`.

---

### Task 11: Web – odvoz Obchodem a výprava pro věci

**Files:**

- Modify: `apps/web/components/game/hud/GroupTrade.tsx` + `ExpeditionButtons.tsx` (režim odvozu z `PartyView.take`: Dáš prázdná, Dostaneš `atHand` i suroviny, volné místo; potvrzení pošle `take-goods`), `components/game/village-game/use-expedition-orders.ts` (`inputOf` – `take-goods`), `apps/web/lib/expedition-input.ts` (`take-goods` – jen zboží obchodu, mince, zlato a klíče `CraftRaw`, kladná konečná čísla, kusové celé), `apps/web/components/game/hud/MarketPanel.tsx` (cíl s `fetch` – Odvoz: Dáš prázdná, Dostaneš `fetch`), `apps/web/app/game/actions/market.ts` (`sendFetchPartyAction` → `sendFetchParty`), `apps/web/lib/village.ts` (porty `fetch` do `marketOverview`)
- Test: `components/game/hud/__tests__/GroupTrade.test.tsx`, `ExpeditionButtons.behavior.test.tsx`, `MarketPanel.test.tsx`, `apps/web/lib/__tests__/expedition-input.test.ts`
- Docs: `docs/code/web-ui.md` (Obchod skupiny – odvoz, Výprava pro věci)

**Interfaces:**

- Consumes: `PartyView.take`, `PartyTakeView` (Úloha 7), `MarketVillage.fetch`, `sendFetchParty`, `FetchSent` (Úloha 8).
- Produces: `sendFetchPartyAction(input: { villageId: string; targetId: string; wants: TradeGoods; raw?: CraftRaw }): Promise<FetchSent>`.

- [ ] **Step 1: Testy** (FAIL):

```ts
it('Obchod u skupiny ve vsi ve válce – Dáš prázdná, Dostaneš vybavení, pošle take-goods', async () => {
  const view = {
    home: 'lhota',
    villageId: 'knezice',
    name: 'Kněžice',
    atHand: { goods: { coins: 12, ironBars: 40 }, raw: { oreKg: 30 } },
    carried: {},
    room: 75,
  };
  const sent = await pickAndConfirm(renderGroupTrade({ take: view }), { coins: 12, oreKg: 30 });
  expect(sent).toEqual({
    kind: 'take-goods',
    villageId: 'knezice',
    wants: { coins: 12 },
    raw: { oreKg: 30 },
  });
  expect(giveSide(renderGroupTrade({ take: view }))).toEqual([]);
});
it('ExpeditionButtons – za války je Obchod aktivní s režimem odvozu', () => {
  expect(renderButtons({ take: takeView }).getByRole('button', { name: /Obchod/ })).toBeEnabled();
});
it('trh – cíl s fetch nabídne Odvoz a pošle sendFetchPartyAction', async () => {
  const action = vi.fn().mockResolvedValue('sent');
  await sendFetch(renderMarket({ fetch: { goods: { ironBars: 40 } }, action }), { ironBars: 40 });
  expect(action).toHaveBeenCalledWith({
    villageId: 'lhota',
    targetId: 'knezice',
    wants: { ironBars: 40 },
  });
});
it('parseExpeditionInput take-goods – cizí klíč a záporné číslo odmítne', () => {
  expect(
    parseExpeditionInput(
      input({ kind: 'take-goods', villageId: 'v', wants: { coins: 3 }, raw: { clayKg: 4 } }),
    ).command.kind,
  ).toBe('take-goods');
  expect(() =>
    parseExpeditionInput(input({ kind: 'take-goods', villageId: 'v', wants: { coins: -1 } })),
  ).toThrow();
  expect(() =>
    parseExpeditionInput(input({ kind: 'take-goods', villageId: 'v', wants: {}, raw: { mud: 1 } })),
  ).toThrow();
});
```

- [ ] **Step 2:** `cd apps/web && npx vitest run components/game/hud/__tests__/GroupTrade.test.tsx components/game/hud/__tests__/MarketPanel.test.tsx` → FAIL.
- [ ] **Step 3:** Implementace (ikony surovin z existujících ikon řemesel; slova jen v `Tooltip`, hlavičky Dáš / Dostaneš).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** Docs, commit `feat(web): odvoz vybavení Obchodem a výprava pro věci`.

---

### Task 12: e2e, návrh a dokumentace

> **Předletové rozhodnutí:** (F10) ve specu oprav bod 2 sekce Útok: na nedostupnou budovu Útok bez Ctrl odmítne, s Ctrl zapálí šípy; (F8) Zapálit tlačítkem – nejbližší schopný muž dojde a zapálí.

**Files:**

- Create: `apps/web/e2e/building-capture.spec.ts` (vzor `house-plunder.spec.ts`, `church-attack.spec.ts`, `group-trade.spec.ts`)
- Modify: `apps/web/playwright.config.ts` (spec do obou seznamů projektu `worker`), `apps/web/e2e/house-plunder.spec.ts` (Útok → skupina stojí u domu, kořist Obchodem), `building-burn.spec.ts` (Útok s Ctrl – `page.keyboard.down('Control')`), `church-attack.spec.ts` (Útok na střechu → Útok s Ctrl), `docs/design/building-capture.md` (stav, Rozhodnutí plánu 1–15 jako „návrh Clauda“, Otázky „čeká na Martina“), `docs/design/groups.md` (Útok na dům – body 6, 7, 10 a 11 přeškrtnout s odkazem na building-capture.md; Útok na kostel – body 2, 3 a 7 a věta bodu 4 „NPC velitel kostely nenapadá“), `docs/design/war.md` (Kořist – dílna, dvorec, odvoz obchodem, NPC od nejcennějšího), `docs/design/churches.md` (Kostel ve válce – probít se, Ctrl, NPC), `docs/code/web-ui.md` (e2e)

- [ ] **Step 1:** Test 1 – skupina hráče A po vyhraném nájezdu na ves B: Útok na kovárnu → útok skončí u dílny, žádný požár; Obchod v panelu skupiny (odvoz) – Dáš prázdná, Dostaneš s hřivnami, potvrdit → skupina nese (`group-took`); druhý den kronika B „Nepřítel odvezl zásoby z dílny.“; Zapálit v panelu jiného domu → `building-fire` ve schránce B. Snímek do `E2E_SHOTS_DIR`.
- [ ] **Step 2:** Test 2 – ozbrojení B vejdou do svého domu (pravé tlačítko), Útok A bojuje u dveří (`fight.door.dwellingId`); Útok s Ctrl na kostel B zapálí bez `church-plunder`.
- [ ] **Step 3:** Úprava `house-plunder`, `building-burn`, `church-attack` podle nového chování (Files).
- [ ] **Step 4:** Počkat na volný e2e (`pgrep -f "[p]laywright"` s cestou binárky), pak `cd apps/web && E2E_PORT=3017 TEST_DATABASE=bohemia_test_manor npx playwright test e2e/building-capture.spec.ts e2e/house-plunder.spec.ts e2e/building-burn.spec.ts e2e/church-attack.spec.ts e2e/group-trade.spec.ts --workers=1` – PASS dvakrát po sobě; pak `E2E_PORT=3017 TEST_DATABASE=bohemia_test_manor npm run test:e2e` – PASS.
- [ ] **Step 5:** Docs (Files); `npx prettier --write docs/design/*.md && npm run check:docs && npm run typecheck && npm run lint && npm run test && npm run format:check && npm run test:slow` – PASS.
- [ ] **Step 6:** Commity `test(web): e2e dobývání budov` a `docs(design): dobývání budov – rozhodnutí plánu`.

---

## Co se oproti dnešku změní

- **Útok na dům, dílnu, dvorec a kostel** – po boji o ves se útočníci probijí dovnitř (obydlí bez vyrážení, kostel jako dnes), nic se samo nenaloží ani nezapálí. Kostel: klik kamkoli = dveře, střechu zapálí Ctrl.
- **Útok s Ctrl** budovu rovnou zapálí – co je uvnitř, shoří; nedostupnou budovu bez Ctrl Útok odmítne „Ke dveřím se nedá dojít.“.
- **Za války** má hráč na mapě vsi k dispozici vybavení budov bez cizích lidí: odveze ho Obchodem (Dáš prázdná) nebo výpravou pro věci z vlastní vsi, jeho lidé z něj jedí, budovu zapálí tlačítkem.
- **Lidé** se smějí zavřít v domě, dílně a dvorci (ozbrojení); útočníci se s nimi bijí u dveří jeden na dva; hořící střecha je vyžene.
- **NPC velitel** po vyhraném nájezdu vybírá kostel, dvorec, dílny a obydlí a odváží od nejcennějšího.
- **Beze změny:** boj o ves, Útok na ostatní stavby, starší rozběhnuté útoky, šípy, žebřík, správce.

## Otázky pro Martina

Rozhodnuto koordinátorem (návrh Clauda, 13. 12. 2026 – Martin smí vetovat):

1. ~~**Suroviny doma bez dílny**~~ – uloží se vždy (hlína počká, až si ves hrnčířství postaví); ztráta bez důvodu by ve hře nedávala smysl.
2. ~~**Výprava pro věci je vidět na mapě**~~ – ano, je to skupina s vozy na cestě; cestou ji jde napadnout a do budovy, kde se zavřeli obránci, se musí probít jako každá skupina.
