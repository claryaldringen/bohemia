# Dobývání budov – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Útok na obydlí (i dílnu a dvorec) nebo kostel budovu obsadí – po vyhraném boji o ves se útočníci probijí dovnitř (prázdná budova hned, lidé uvnitř boj u dveří 1 : 2, kostel napřed vyrazí dveře), naráz ji vyplení a budova je rodu útočníka, dokud má na mapě vsi aspoň jednoho svého člověka; ves ji mezitím nepoužívá a o její zásoby přijde, po návratu je zase má. Zapálit jde Útokem s Ctrl jako dnes. Zbytek zásob se odveze obchodem bez placení (skupinou ve vsi, nebo výpravou z blízké vlastní vsi); NPC velitel plení napřed dílny, pak dvorec, pak obydlí.

**Architecture:** Přístup 1 specu – obsazení zapíše ves i výprava. **Ves je autorita** obsazení a toho, co v budově zůstalo: nové volitelné `Dwelling.captured` / `Church.captured` (`BuildingCapture` – rod, výprava, den, `held`), která nastaví schránka (`building-captured`, `building-returned`, `building-hauled` – vzor `captive-housed` / `captive-left`); ves ze `held` nejí a budovu nepoužívá (`outOfUse`, `evictCaptured`, `churchServes`, `villageManorId`). **Výprava** si pamatuje své obsazené budovy (`JourneyState.captures` – kvůli návratu, Vejít a pohledu v týž den) a krokem výpravy rozhoduje: obsazení (`captureBuilding` z `approachBuilding` / `approachChurch`), boj u dveří obydlí (`openDoorFight` s `DoorSeat` druhu obydlí), lidé uvnitř (`GroupInside` druhu `house` i pro vlastní lidi, fakta `PartyPresence.house`), návrat (`captureHoldStep`), odvoz (`haulFromCaptures`), NPC plenění (`npcPlunderStep`). Zásoby budovy počítá jedna čistá funkce `buildingStock` nad stavem vsi; zboží řemesel je tabulka `CAPTURE` v `rules-capture.ts`. Výprava na trh dostane variantu `haul` – hostitel ji nepustí na trh a vydá ze `held` (vzor `turnAway`).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/building-capture.md` (celý; Martinova rozhodnutí a body „návrh Clauda“ jsou schválené – Martin 13. 12. 2026: „Ano, schvaluji“). Navazuje: `docs/design/groups.md` – Útok na dům (body 1–11), Útok na kostel – rozhodnutí plánu (body 1–8), Obchod skupiny ve vsi; `docs/design/war.md` – Kořist; `docs/design/churches.md` – Kostel ve válce; `docs/design/demolition.md` – Obydlí. Mapa kódu: `docs/code/journey.md` (Útok skupiny na stavbu, Útok skupiny na kostel, Budova – dům, les a kostel, Obchod skupiny ve vsi, Skupina s NPC velitelem, Útok skupiny na ves), `docs/code/village-trade.md` (Výprava na trh), `docs/code/village-people.md` (Zajatec v domě), `docs/code/village-core.md` (schránka, migrace), `docs/code/web-ui.md` (Útok v rozhraní, Zajatci v domě, Obchod skupiny, e2e), `docs/code/news.md`. Vzor: `docs/superpowers/plans/2026-12-10-church-attack.md`, `2026-12-09-house-plunder.md`, `2026-12-11-group-trade.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“; commity Conventional Commits česky.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`; web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId`.
- **Determinismus:** žádný los navíc; krok výpravy po 1 / 7 / 40 taktech přes JSON = vcelku; ves vcelku = po dnech; pořadí pevné (budovy podle id, hloučky v pořadí `groups`, zboží v pořadí `TRADE_GOODS`).
- **Nové části stavu jsou volitelné:** `Dwelling.captured`, `Church.captured`, `BuildingTarget.capture`, `ChurchTarget.capture`, `JourneyState.captures`, `JourneyState.doors`, `JourneyParty.npcRaided`, `PartyPresence.house`, `DoorSeat` druhu obydlí, `smoke-out` s `dwellingId`, příkaz `haul`, `MarketTrip.haul`, `MarketArrival.haul`, těla schránky `building-captured` / `building-returned` / `building-hauled`, zápisy kroniky `building-captured` / `building-returned`, upozornění `group-hauled`. Chybí = dnešní chování; převod `VILLAGE_MIGRATIONS` žádný; migrace DB žádná (kdyby úloha zjistila opak – jen vygenerovat a ohlásit, nespouštět).
- **Starší body a Ctrl = dnešek:** `BuildingTarget` / `ChurchTarget` bez `capture` jde po staru (vyplenit a zapálit, kostel `way` střecha / dveře); Útok na ohradu, modlu, most a opevnění beze změny.
- **Čísla pravidel beze změny:** boj u dveří `WAR.churchDoor.attackers` (1) proti `FORTIFICATIONS.defense.gateMen` (2); dveře kostela `FORTIFICATIONS.assault.manHours.cutGate.palisade` (12 mužohodin), nejvýš `FORTIFICATIONS.assault.maxMen` (4); nosnost `WAR.carryKg.man` (25 kg) a `CARTS.loadKg`; dosah ke dveřím `WAR.burn.reachM` (10 m); kapacita obydlí i dílny `DWELLINGS[type].capacity` (zemnice 6, polozemnice / vypletený / srub 8, dvorec 10, srubový dvorec 12), kostela `churchCapacity`. Jediná nová pravidla jsou tabulky `CAPTURE` (`rules-capture.ts` s odkazem na building-capture.md – Co se vyplení, NPC velitel), žádné nové číslo.
- **Nepřidávat pravidla navíc** (paměť): žádná doba plenění ani obsazení, žádná posádka, žádné jídlo posádky, žádné ukládání do obsazené budovy (strana Dáš prázdná), žádná mez počtu obsazených budov, chátrání obsazeného obydlí beze změny.
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice (výjimka hlavičky „Dáš“ / „Dostaneš“); Babylon jen z konkrétních modulů, kreslit jen při změně (`needsRender`); grafika jen CC0 nebo z 0 A.D. se zápisem do `LICENSES.md`.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; úlohy 1–3 a 10 i `npm run test:slow` (zlatý otisk vsi se bez obsazení změnit nesmí); úlohy webu, scény a e2e i e2e svého specu.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“; každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Zásady pro agenty

- **Worktree:** každá úloha ve vlastním pracovním stromu ve scratchpadu (`git worktree add <scratchpad>/capture-<N> HEAD`, `node_modules` přes `cp -Rc`); hlavní strom se nemění (ani `git add/stash/checkout`).
- **TDD:** napřed test, který selže, pak implementace; úloha končí zeleným během příkazů z Global Constraints. Unit testy v workspace (`cd packages/game && npx vitest run <cesta>`, `cd apps/web && npx vitest run <cesta>`). e2e jen sériově (`pgrep -f "[p]laywright"` s cestou binárky – paměť „Čekání na e2e port“) s vlastním `E2E_PORT` a `TEST_DATABASE`.
- **Commit jen vlastních souborů:** `git add <soubory úlohy>`, zpráva do souboru a `git commit -F <soubor>`; česky + prázdný řádek + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Nemigrovat DB, nesahat na `bohemia` ani `bohemia_play`. Nejvýš ≈ 150 kroků; číst po kouscích (`grep -n`, `sed -n`). Odchylky zapsat pod úlohu jako „Hotovo – odchylky:“.

## Review Focus

1. **Zásoby nevzniknou ani nezmizí** – obsazení vezme vsi celé zásoby budovy, odnesené + `held` = zásoby před obsazením; odvoz, třetí rod i výprava `haul` berou ze `held` nejvýš, co tam je; návrat vrátí `held` vsi; požár obsazené budovy nebere zásoby vsi podruhé – test `zásoby nevzniknou ani nezmizí` v Úloze 2, `požár obsazené budovy nebere vsi nic` v Úloze 3, worker test se součtem v Úloze 7.
2. **Budova se vrátí, jakmile rod z mapy odejde, a nikdy dřív** – poslední živý člověk, který není zajatec, odejde přes okraj, domů, padne, výprava skončí; lidé uvnitř budov drží; zastaralý návrat po dobytí zpět ves ignoruje – testy v Úloze 7 a `návrat od jiné výpravy než držitele – nic` v Úloze 2.
3. **Vcelku = po kouscích** – obsazení, boj u dveří, návrat, odvoz a NPC plenění po 1 / 7 / 40 taktech přes JSON dají tytéž události a týž stav – testy v Úlohách 4, 6, 7, 8 a 10.
4. **Ves obsazenou budovu nepoužívá ani oklikou** – člověk vrácený z výpravy či zajetí v ní nebydlí, nikdo se nenastěhuje, dílna nevyrábí a nedělí s ní díl zásob, kostel neslouží, dvorec je jinde – testy v Úloze 3.
5. **Útok s Ctrl, starší body a ostatní stavby beze změny** – výprava bez `capture` plení a zapaluje po staru (i kostel `way`), web s Ctrl pošle `burn: true` – test `Útok s Ctrl a starší bod beze změny` v Úloze 4, `Ctrl na kostel a dům pošle burn` v Úloze 12 a upravené e2e `house-plunder`, `building-burn`, `church-attack` v Úloze 15.

---

## Rozhodnutí plánu (návrh Clauda)

Technika a volby, které plynou ze specu. Úloha 15 je zapíše do `building-capture.md` jako „návrh Clauda“; Otázky na konci zůstávají otevřené (plán jede s výchozí volbou, kterou jde změnit jedním místem).

1. **Kde je obsazení zapsané** – ves drží pravdu (`Dwelling.captured`, `Church.captured` – `held`), výprava seznam svých budov (`JourneyState.captures`). Ves se o obsazení dozví schránkou následující herní den (≈ 86 s, jako požár a plenění); do té doby vidí útočník svou budovu ze záznamu výpravy, odvoz čte `held` ze stavu vsi (`villageAt`).
2. **Útočník = výprava** (výprava je jedna na hráče – journey.md, Lidé z víc vsí): budova se vrátí, když výprava nemá na mapě vsi živého člověka, který není zajatec (i uvnitř budov). Návrat platí jen od držitele (`building-returned.journeyId` = `captured.journeyId`).
3. **Dobytí zpět** – Útok vlastní vsi na budovu, kterou drží cizí rod, jde bez nájezdu rovnou k budově (`raided` hned); prázdnou vezme hned, s lidmi uvnitř boj u dveří; pak `building-returned` s `retaken` – nic se nenosí.
4. **Zásoby budovy** (`buildingStock`) – obydlí a dílna: jídlo domu jako dnes (`houseStock` i s osivem – plenění osivo nebere, zůstane v `held`; dílna je dům řemeslníka); dílna navíc zboží řemesla `CAPTURE.craftGoods` – sdílená zásoba vsi stejným dílem mezi neobsazené dílny se stejným zbožím (zlato dělí rýžovník, šperkař a mincíř dohromady), uhlíř uhlí svých milířů, kovář uhlí u kovárny (`crafts.charcoalKg`); tesař (spec ho nejmenuje) dřevěné nářadí podle obecného pravidla „výrobky řemesla“; šperky = zpracované zlato – odnáší se zlato, výhodu šperkaře omezí kov vsi (`jewelleryOf`). Dvorec: jídlo + `CAPTURE.manorGoods` (mince, meče, košile, přilby) + zboží řemesel, jejichž neobsazenou dílnu ves nemá. Kostel: `churchStock` jako dnes. Suroviny, které nejsou zboží – Otázka 1, nástroje – Otázka 2.
5. **Plenění naráz od nejcennějšího** (`loadSpoils`) – nosnost `roomForPurchase` (lidé, vozy, minus náklad stáda); mince a zlato nic neváží – vezmou všechny; ostatní druhy od nejvyšší ceny za kg na trhu vsi budovy (`coinPriceOf` ÷ kg, remíza pořadí `TRADE_GOODS`), každý celý, dokud se vejde, poslední díl do zbytku nosnosti; kusové zboží celé (návrh Clauda 13. 12. 2026 – Martin: „v dílnách obvykle bývají ty nejcennější věci“, plenitel bere napřed cenné). Ctrl (dnešní vyplenit a zapálit) beze změny. Jídlo, víno a vosk do kořisti (`loadGoods` – `lootFood`), ostatní do nákladu stáda (`JourneyHerd.goods`) jako kořist karavany; domů `campaign-return` beze změny.
6. **Ves nepoužívá** – kdo ze vsi (ne pryč) bydlí v obsazeném obydlí, jde k příbuzným (`evacuationTarget` jako po požáru) v den obsazení i kdykoli později (návrat z výpravy či zajetí – `evictCaptured` každý den); obsazená obydlí a dílny se nepočítají do míst ani výběru domu (`outOfUse` místo `isDisused`); rozestavěná přestavba padá (dřevo na hromadu jako `beginDisuse`); kostel `churchServes` false; dvorec `villageManorId` přeskočí obsazená obydlí, vrácený dvorec je zase dvorcem (Otázky – bod 3, rozhodnuto).
7. **Dveře obydlí** – boj u dveří bez vyrážení (`DoorSeat` s `dwellingId`), fronta `doorQueue` beze změny, poražení v `JourneyState.doors`. Kostel: vyrážení `doorStep` jako dnes, po boji obsazení místo zapálení. Kdo po vyhraném boji v budově zůstal (ranění), dostane `smoke-out` a vyjde; útok skončí.
8. **Ctrl** – příkaz `attack` nese `burn?: true`; bez něj `BuildingTarget.capture` / `ChurchTarget.capture` + `way: 'door'`, s ním cíl bez `capture` (kostel `way: 'roof'` – dnešní zapálení). Rozlišení střecha × dveře z webu zmizí. Obsadit z dálky nejde (spec – Dostupná budova): budova, ke které vůdce výběru nedojde (`houseReachable`), bez Ctrl `no-target` „Ke dveřím se nedá dojít.“; zjistí-li to až krok (dveře mezitím zavřené), útok skončí bez události. Za zavřenou hradbou se budova obsadí, až jsou útočníci uvnitř (beze změny – nájezd).
9. **Hořící střecha vyžene ven** – v taktu zapálení obydlí útokem (Ctrl, šípy) dostanou skupiny jiných výprav v obydlí `smoke-out` jako u kostela; náhodný požár – hlouček vyjde, až dům zanikne (`settleInside`, beze změny).
10. **Vejít** – vlastní lidé (i lidé ze vsi) do obydlí a dílny vsi výpravy, které nedrží cizí rod, a do budovy, kterou drží výprava (i kostel); kapacita minus lidé výprav uvnitř (obyvatelé vsi se nepočítají – jako `churchOccupants`); zajatci bez meze jako dnes; zajatci v obsazené budově cizí vsi bez `captive-housed` (ves není věznitel) a jedí z výpravy. Uvnitř je nikdo nevidí (`outsidePresences`), nečekají (`partyHidden`), jedí, co nesou.
11. **Vlastní budova** – Útok bez Ctrl na budovu vlastní vsi, kterou nikdo cizí nedrží, nebo na budovu, kterou drží výprava: „Budova už je naše.“; s Ctrl vyplenit a zapálit jako dnes (ze `held`). Vejít do budovy, kterou drží cizí rod: „Budovu drží nepřítel.“.
12. **Odvoz** – skupina: nový příkaz `haul` (obchod `trade` s vsí ve válce odmítá), dialog Obchodu v režimu odvozu (Dáš prázdná), co se nevejde, zůstane; výprava z vlastní vsi: výprava na trh s `haul` – hostitel ji na trh nepustí, v den příjezdu vydá ze `held` budov rodu, kolik unese (`marketCarryKg`), a pošle výsledek domů jako `turnAway`; rod v den příjezdu nic nedrží – vrátí se prázdná.
13. **NPC velitel** – po vyhraném nájezdu (`npcRaided`) vybírá neobsazené prázdné budovy podle `CAPTURE.npcOrder` (dílny, dvorec, obydlí), v každé skupině nejbližší dveřmi k hloučku velitele (remíza nižší id), cíl `BuildingTarget` s `capture` a `raided`; dokud `roomForPurchase` > 0, pak `turnHome`. Kostel nikdy, nezapaluje.
14. **Prapor** – barva z id rodu (pevná paleta, `houseBannerColor`), jméno rodu jen v `Tooltip` panelu.

## Soubory

| Soubor                                                                                                                                | Odpovědnost                                       |
| ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `packages/game/src/domain/village/types/types-capture.ts`, `rules/rules-capture.ts`, `core/building-stores.ts` (nové)                 | typy obsazení, tabulky `CAPTURE`, `buildingStock` |
| `packages/game/src/domain/village/core/building-capture.ts` (nový), `core/inbox.ts`                                                   | obsazení, návrat a odvoz ve vsi                   |
| `village/people/captured-homes.ts` (nový), `buildings/disused.ts`, `people/manor.ts`, `buildings/church-roof.ts`, `disasters/fire.ts` | ves obsazenou budovu nepoužívá                    |
| `packages/game/src/domain/war/journey-capture.ts`, `journey-hold.ts`, `journey-haul.ts`, `journey-npc-plunder.ts` (nové)              | obsazení, návrat, odvoz, NPC plenění ve výpravě   |
| `war/journey-burn.ts`, `journey-church.ts`, `journey-inside.ts`, `journey-fight.ts`, `church-door-fight.ts`, `journey-plunder.ts`     | Útok, lidé v budově, boj u dveří, nakládka        |
| `village/trade/market.ts`, `market-trip.ts`, `application/market.ts`                                                                  | výprava na trh `haul`                             |
| `application/expedition.ts`, `building-haul.ts` (nový), `expedition-view.ts`, `journey-view.ts`, `party-presence.ts`                  | příkazy, ověření, pohled, fakta                   |
| `apps/web/lib/scene/journey-orders.ts`, `scene-pointer.ts`, `use-expedition-orders.ts`, `selection/*.tsx`, `GroupTrade.tsx`           | Útok s Ctrl, Vejít, panely, odvoz                 |
| `apps/web/lib/scene/capture-banners.ts` (nový), `village-view-scene.ts`, `church-view.ts`, `journey-scene-view.ts`                    | prapor rodu ve scéně                              |
| `apps/web/e2e/building-capture.spec.ts` (nový)                                                                                        | e2e (projekt `worker`)                            |

---

### Úloha 1: Ves – zásoby budovy

**Files:**

- Create: `packages/game/src/domain/village/types/types-capture.ts`, `packages/game/src/domain/village/rules/rules-capture.ts`, `packages/game/src/domain/village/core/building-stores.ts`
- Modify: `village/types/index.ts` (export), `types/types-people.ts` (`Dwelling.captured?: BuildingCapture`), `types/types-masonry.ts` (`Church.captured?: BuildingCapture`), `rules/index.ts` (export `CAPTURE`), `buildings/disused.ts` (`isCaptured`, `outOfUse`)
- Test: `packages/game/src/domain/village/core/__tests__/building-stores.test.ts`

**Interfaces:**

```ts
export type CaptureRef =
  { kind: 'dwelling'; dwellingId: number } | { kind: 'church'; churchId: number };
/** Suroviny dílny, které nejsou zboží (Otázka 1): hlína a ruda dílny, houba a hroty vsi dílem, klády tesaře. */
export interface CraftRaw {
  clayKg?: number;
  oreKg?: number;
  bloomKg?: number;
  arrowheads?: number;
  timber?: number;
}
export interface BuildingGoods {
  goods: TradeGoods;
  raw?: CraftRaw;
}
/** Budovu drží rod `houseId` výprava `journeyId` ode dne `day`; `held` – co v ní zůstalo (ves z toho nejí). */
export interface BuildingCapture {
  houseId: string;
  journeyId: string;
  day: number;
  held: BuildingGoods;
}
export const CAPTURE: {
  craftGoods: Readonly<Record<Craft, readonly TradeGood[]>>; // potter pottery; smith ironBars, charcoal, tools; burner charcoal; bowyer bows, arrowBundles; jeweller/panner/minter gold; carpenter woodTools
  craftRaw: Readonly<Partial<Record<Craft, readonly (keyof CraftRaw)[]>>>; // potter clayKg; smith oreKg, bloomKg; bowyer arrowheads; carpenter timber
  manorGoods: readonly TradeGood[]; // coins, swords, mailShirts, helmets
  npcOrder: readonly ('workshop' | 'manor' | 'dwelling')[];
};
/** Zásoby budovy ke dni (Rozhodnutí plánu 4); obsazená budova – kopie `captured.held`; nestojí – prázdné. */
export function buildingStock(state: VillageState, day: number, ref: CaptureRef): BuildingGoods;
export function isCaptured(s: { readonly captured?: BuildingCapture } | undefined): boolean;
/** Nikdo ze vsi ji nepoužívá – opuštěná (`isDisused`) nebo obsazená. */
export function outOfUse(
  s: { readonly disusedDay?: number; readonly captured?: BuildingCapture } | undefined,
): boolean;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('obydlí – jídlo jako dnes', () => {
  const g = buildingStock(s, day, { kind: 'dwelling', dwellingId: 3 }).goods;
  expect(g.grain).toBeCloseTo(houseStock(s, day, 3).grainKg);
  expect(g.coins).toBeUndefined();
});
it('dvě kovárny – každá polovinu hřiven a uhlí u kovárny, rudu svou', () => {
  // crafts.ironBarsKg 40, crafts.charcoalKg 20; kovárna 5 oreKg 30, kovárna 6 oreKg 10
  expect(buildingStock(s, day, smithy5)).toMatchObject({
    goods: { ironBars: 20, charcoal: 10 },
    raw: { oreKg: 30 },
  });
});
it('uhlíř – uhlí svých milířů', () =>
  expect(buildingStock(s, day, burner).goods.charcoal).toBe(120));
it('zlato – rýžovník a šperkař stejným dílem', () =>
  expect(buildingStock(s, day, panner).goods.gold).toBe(5)); // gold 10
it('ves bez lukaře – luky a šípy ve dvorci', () =>
  expect(buildingStock(s, day, manor).goods).toMatchObject({ bows: 3, arrowBundles: 2 }));
it('dvorec – mince a zbroj', () =>
  expect(buildingStock(s, day, manor).goods).toMatchObject({ coins: 12, swords: 2 }));
it('kostel – svíčky a víno jako dnes', () =>
  expect(buildingStock(s, day, church).goods).toEqual({ wax: stock.waxKg, wine: stock.wineL }));
it('obsazená kovárna se do dílu nepočítá', () =>
  expect(buildingStock(s1, day, smithy5).goods.ironBars).toBe(40));
it('obsazená budova – co v ní zůstalo', () =>
  expect(buildingStock(s2, day, smithy6)).toEqual(s2held));
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/building-stores.test.ts` → FAIL (modul neexistuje).
- [ ] **Step 3:** Implementace – zdroje zboží: `villageGoodStock` (keramika, hřivny, nástroje, dřevěné nářadí, zlato, mince, zbroj – `armsStockOf`), uhlí kovárny `crafts.charcoalKg`, uhlí uhlíře `kilnCharcoalKg` přes `workshopKilns(d.workshop)`, jídlo `houseStock`, kostel `churchStock`. Díl = 1 ÷ počet stojících dílen, které nejsou `outOfUse` a mají to zboží v `CAPTURE.craftGoods`.
- [ ] **Step 4:** PASS; `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run test:slow`.
- [ ] **Step 5:** `docs/code/village-buildings.md` (nová sekce „Obsazená budova – zásoby“), `npm run check:docs`, commit `feat(game): ves – zásoby budovy pro dobývání`.

---

### Úloha 2: Ves – obsazení, návrat a odvoz ve schránce

**Files:**

- Create: `packages/game/src/domain/village/core/building-capture.ts`
- Modify: `village/core/inbox.ts` (těla a `case` – `default: unknownBody` zůstane úplné), `types/types-chronicle.ts` (`ChronicleEvent` – `{ kind: 'building-captured'; building: CaptureRef; taken: TradeGoods }`, `{ kind: 'building-returned'; building: CaptureRef; retaken?: true }`), `apps/web/lib/village-view-chronicle.ts` (texty)
- Test: `village/core/__tests__/building-capture.test.ts`, `apps/web/lib/__tests__/village-view-chronicle-capture.test.ts`

**Interfaces:**

```ts
export interface BuildingCaptured {
  journeyId: string;
  houseId: string;
  building: CaptureRef;
  taken: TradeGoods;
  leader?: string;
}
export interface BuildingReturned {
  journeyId: string;
  building: CaptureRef;
  retaken?: true;
}
export interface BuildingHauled {
  journeyId: string;
  houseId: string;
  building: CaptureRef;
  goods: TradeGoods;
}
// inbox: ({ kind: 'building-captured' } & BuildingCaptured) | ({ kind: 'building-returned' } & BuildingReturned) | ({ kind: 'building-hauled' } & BuildingHauled)
/** Neobsazená: ves ztratí celé `buildingStock` (jídlo jako `applyHousePlunder`, zboží `addGood` záporně, suroviny z dílny), `held` = zásoby − `taken`; obsazená jiným rodem: `held` −= `taken`, držitel nový; táž výprava znovu – nic. */
export function applyBuildingCaptured(
  state: VillageState,
  day: number,
  body: BuildingCaptured,
): ChronicleEvent[];
/** Jen od držitele (nebo `retaken`): `held` zpět do vsi (zboží `addGood`, suroviny do dílny), `captured` zmizí. */
export function applyBuildingReturned(
  state: VillageState,
  day: number,
  body: BuildingReturned,
): ChronicleEvent[];
/** Jen držitel `houseId`: `held` ubude nejvýš o `goods`. */
export function applyBuildingHauled(
  state: VillageState,
  day: number,
  body: BuildingHauled,
): ChronicleEvent[];
/** Ubere z `capture.held.goods` nejvýš `want` (mutuje), vrátí ubrané (Úloha 9 ho volá z trhu). */
export function takeHeld(capture: BuildingCapture, want: TradeGoods): TradeGoods;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('obsazení dvorce – ves přijde o celé zásoby, v budově zůstane zbytek', () => {
  applyBuildingCaptured(s, day, { journeyId: 'j', houseId: 'h2', building: manor, taken: { coins: 12, grain: 25 } });
  const c = manorOf(s).captured!;
  expect(s.coins ?? 0).toBe(0);
  expect(c).toMatchObject({ houseId: 'h2', journeyId: 'j', day });
  expect(c.held.goods.coins ?? 0).toBe(0);
  expect(c.held.goods.grain).toBeCloseTo(75); // dům měl 100 kg obilí
});
it('zásoby nevzniknou ani nezmizí', () => {
  // pro každé zboží: ves před = ves po + held + taken; po haul / třetím rodu / návratu ves + held + odvezené = ves před
});
it('návrat od jiné výpravy než držitele – nic', () => {
  applyBuildingReturned(s, day + 1, { journeyId: 'jiná', building: manor });
  expect(manorOf(s).captured).toBeDefined();
});
it('návrat držitele – held zpět, captured zmizí', ...);
it('dobytí zpět (retaken) – held zpět bez ohledu na držitele', ...);
it('třetí rod – held minus odnesené, držitel nový', ...);
it('odvoz – nejvýš co je; cizí rod nic', ...);
it('suroviny dílny – hlína do held a po návratu zpět do dílny', ...);
it('budova mezitím zanikla – nic, bez kroniky', ...);
// web: chronicleText – „Nepřítel obsadil dům.“ / „dílnu.“ / „dvorec.“ / „kostel.“, „Dům se vrátil vsi.“, „Ves dobyla dům zpět.“
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/building-capture.test.ts` → FAIL.
- [ ] **Step 3:** Implementace; `applyBuildingCaptured` hned zavolá `evictCaptured` (Úloha 3 – do té doby přesun obyvatel `evacuationTarget` přímo zde, Úloha 3 ho vytáhne).
- [ ] **Step 4:** PASS (`cd apps/web && npx vitest run lib/__tests__/village-view-chronicle-capture.test.ts` též); kontroly z Global Constraints vč. `npm run test:slow`.
- [ ] **Step 5:** `docs/code/village-core.md` (schránka – nová těla), `docs/code/news.md` (kronika), commit `feat(game): schránka vsi – obsazení, návrat a odvoz budovy`.

---

### Úloha 3: Ves obsazenou budovu nepoužívá

**Files:**

- Create: `packages/game/src/domain/village/people/captured-homes.ts`
- Modify: `village/core/simulate.ts` (`evictCaptured` hned před `keepManor`), `people/manor.ts` (`oldestDwelling` / `villageManorId` přeskočí `isCaptured`), `buildings/church-roof.ts` (`churchServes` – i `church.captured === undefined`), `isDisused` → `outOfUse` v `people/households.ts`, `people/lodge.ts`, `people/displaced.ts`, `people/log-house-settle.ts`, `trade/people-trade.ts`, `fields/garden.ts`; `disasters/fire.ts` (`igniteDwelling` obsazeného obydlí bez úbytku zásob vsi, `burnWorkshopStocks` počítá jen neobsazené dílny), `disasters/church-fire.ts` (`igniteChurch` obsazeného kostela bez úbytku vosku a vína vsi), `core/building-capture.ts` (volá `evictCaptured`)
- Test: `packages/game/src/domain/village/core/__tests__/captured-use.test.ts`

**Interfaces:**

```ts
/** Každý den (mutuje): kdo ze vsi není pryč a bydlí v obsazeném obydlí, jde k příbuzným (`evacuationTarget` nad obydlími, která nejsou `outOfUse`); rozestavěná přestavba obsazeného obydlí padá (dřevo na hromadu). Idempotentní. */
export function evictCaptured(state: VillageState, day: number): void;
```

- [ ] **Step 1: Testy** (FAIL): `domácnost obsazeného obydlí bydlí u příbuzných a 30 dní se nikdo nenastěhuje` (`state.people.every((p) => p.dwellingId !== 3)`); `vrácený z výpravy v obsazeném obydlí nebydlí` (`away` skončí → druhý den jinde); `obsazená dílna nevyrábí` (`crafts.potteryKg` po 10 dnech beze změny); `obsazený kostel neslouží` (`churchServes` false, vosk se nepálí); `obsazený dvorec – role na nejstarší neobsazené obydlí` (`villageManorId(s) === 7`, `s.manorId` zůstane id dvorce – `keepManor` obsazený dvorec nepřepíše); `vrácený dvorec je zase dvorcem a domácnost vojvody se do něj vrátí` (`villageManorId(s) === <id dvorce>`, vojvoda bydlí ve dvorci – `moveIntoManor` při `building-returned`); `po návratu je obydlí volné a dílna s obyvateli vyrábí`; `požár obsazené budovy nebere vsi nic` (`building-fire` s `left` a `church-fire` na obsazené – `storesKg`, `wares.waxKg`, `wineL` beze změny; `crafts.ironBarsKg` beze změny při požáru obsazené kovárny); `vcelku = po kouscích` (`advanceVillage` 1 × 30 dní = 30 × 1 den přes JSON).
- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/core/__tests__/captured-use.test.ts` → FAIL.
- [ ] **Step 3:** Implementace; dílna bez obyvatel nevyrábí už dnes (`crafts.ts` – `count > 0`) – jen ověřit testem.
- [ ] **Step 4:** PASS; kontroly vč. `npm run test:slow` (zlatý otisk vsi beze změny).
- [ ] **Step 5:** `docs/code/village-people.md` (nová sekce „Obsazená budova“), `village-masonry.md` (kostel), commit `feat(game): ves obsazenou budovu nepoužívá`.

---

### Úloha 4: Útok obsadí prázdnou budovu, Ctrl zapálí

**Files:**

- Create: `packages/game/src/domain/war/journey-capture.ts`
- Modify: `war/journey-types.ts` (`BuildingTarget.capture?: true`, `ChurchTarget.capture?: true`, `JourneyCapture`, `JourneyState.captures?`), `war/journey-plunder.ts` (`loadSpoils`), `war/journey-burn.ts` (`approachBuilding` – s `capture` po nájezdu `captureBuilding` místo `plunderHouse` + `light`), `war/journey-church.ts` (`approachChurch` – prázdný kostel s `capture` obsadí místo šípů a žebříku), `application/expedition.ts` (`attack` cíl `{ villageId, dwellingId, burn?: true }` a `{ villageId, churchId, burn?: true }` místo `way`; `verifyBuilding` / `verifyChurch` – `capture` bez `burn`, kostel `way` = `burn ? 'roof' : 'door'`; „Budova už je naše.“)
- Test: `war/__tests__/journey-capture.test.ts`, `application/__tests__/expedition-capture.test.ts`

**Interfaces:**

```ts
export interface JourneyCapture {
  villageId: string;
  building: CaptureRef;
  cell: GridCell;
  door: Pos;
  tick: number;
}
/** Naloží od nejcennějšího za kg, kolik unesou (Rozhodnutí plánu 5); vrátí naložené. Mutuje stav, ne `goods`. */
export function loadSpoils(
  s: JourneyState,
  goods: TradeGoods,
  groups: readonly number[],
  pricePerKg: (good: keyof TradeGoods) => number,
): TradeGoods;
/** Hloučky `groups` u dveří vyplení (`buildingStock`, jídlo bez osiva a zrna z útěku – `houseFood(…, true)`) a budovu obsadí: záznam `captures`, `building-captured` na `s.day + 1` (ref `journey:<id>:<takt>:<n>`). */
export function captureBuilding(
  s: JourneyState,
  t: BuildingTarget | ChurchTarget,
  groups: readonly number[],
  ctx: TickContext,
  out: TickOut,
): void;
export function captureOf(
  s: JourneyState,
  villageId: string,
  building: CaptureRef,
): JourneyCapture | undefined;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('Útok bez Ctrl: po nájezdu první muž u dveří vyplení naráz a obsadí, nezapálí', () => {
  const ev = run(state, 40).events.map((e) => e.body.kind);
  expect(ev).toContain('building-captured');
  expect(ev).not.toContain('building-fire');
  expect(state.captures).toEqual([expect.objectContaining({ villageId: 'v2', building: { kind: 'dwelling', dwellingId: 5 } })]);
});
it('dílna – 2 muži, 80 kg keramiky a 20 kg obilí: polovina všeho', () => {
  expect(taken).toEqual({ grain: 10, pottery: 40 }); // keramika do herd.goods, obilí do lootFood
});
it('dvorec – mince všechny', () => expect(taken).toMatchObject({ coins: 12, grain: 25 })); // 1 muž
it('prázdný kostel – svíčky a víno, obsadí, nezapálí', ...);
it('Útok s Ctrl a starší bod beze změny', () => {
  // cíl bez capture: house-plunder + building-fire jako dnes; kostel way 'roof' zapálí; starší bod z JSON beze změny
});
it('budova nestojí / ves zanikla – útok skončí bez události', ...);
it('dům za vodou bez Ctrl – útok skončí, nic se nezapálí ani neobsadí', ...);
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', ...);
// use-case
it('dům za vodou bez burn → no-target „Ke dveřím se nedá dojít.“; s burn bez luku → dnešní arrowRefusal', ...);
it('attack bez burn → BuildingTarget.capture; s burn → bez capture', ...);
it('kostel bez burn → way door + capture; s burn → way roof', ...);
it('budova, kterou drží výprava hráče, bez burn → no-target „Budova už je naše.“', ...);
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-capture.test.ts src/application/__tests__/expedition-capture.test.ts` → FAIL.
- [ ] **Step 3:** Implementace; stávající testy `journey-burn`, `journey-plunder`, `journey-church*`, `expedition-church` zůstanou zelené (stavějí cíle bez `capture`; `way` do testů use-case nahradí `burn`).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** `docs/code/journey.md` (nová sekce „Obsazení budovy“, odkazy z Útok skupiny na stavbu a na kostel), commit `feat(game): útok obsadí budovu, s Ctrl zapálí`.

---

### Úloha 5: Lidé v budově – Vejít, Vyjít, kapacita, hořící střecha

**Files:**

- Modify: `war/journey-types.ts` (`PartyPresence.house?: { villageId: string; dwellingId: number }`; `JourneyCommand` `smoke-out` i s `dwellingId`), `war/journey-inside.ts` (`enterHouse` po dojití – vlastní lidé vejdou do kapacity, zajatci jako dnes, v obsazené budově cizí vsi bez `captive-housed`; nové `houseGroupsIn`; `outsidePresences` vynechá i `house`; `partyHidden` i dům s vlastními lidmi; `smokeOut(s, villageId, building: CaptureRef, ctx, out)`; `enterChurch` i do kostela, který drží výprava), `war/journey-parties.ts` (`enterHouse` příkazu – dům vsi výpravy, který nedrží cizí rod, nebo budova z `captures`), `war/journey.ts` (dispatch `smoke-out`), `war/journey-food.ts` (`eatOnRoad` vynechá jen zajatce v domě vsi výpravy), `war/journey-burn.ts` (`light` – `smoke-out` skupinám z `houseGroupsIn`), `application/party-presence.ts` (`presencesIn` – položka s `house` jako s `church`), `application/expedition.ts` (`verifyHouse` – vlastní lidé i lidé ze vsi jako u kostela; budova z `captures`; cizí držitel → `no-house` s textem „Budovu drží nepřítel.“)
- Test: `war/__tests__/journey-house-inside.test.ts`, `application/__tests__/party-presence.test.ts`, `application/__tests__/expedition-attack.test.ts`

**Interfaces:**

```ts
/** Hloučky v obydlí `dwellingId` vsi `villageId` podle faktů mapy (jako `churchGroupsIn`). */
export function houseGroupsIn(
  facts: readonly PartyPresence[],
  villageId: string,
  dwellingId: number,
): PartyPresence[];
export function smokeOut(
  s: JourneyState,
  villageId: string,
  building: CaptureRef,
  ctx: TickContext,
  out: TickOut,
): void;
// JourneyCommand: | { kind: 'smoke-out'; villageId: string; churchId: number } | { kind: 'smoke-out'; villageId: string; dwellingId: number }
```

- [ ] **Step 1: Testy** (FAIL): `do zemnice vejde 6 vlastních lidí, sedmý stojí venku` (`DWELLINGS.zemnice.capacity`); `dílna na polozemnici pojme 8`; `zajatci vejdou bez meze a dostanou captive-housed jako dnes`; `do obsazené budovy cizí vsi vejdou lidé i zajatci, bez captive-housed`; `do budovy, kterou drží cizí rod, se nevejde`; `uvnitř je Útok na skupinu ani Stráž nenajdou, nečekají, jedí, co nesou`; `zapálení obydlí s lidmi uvnitř pošle smoke-out, v taktu doručení vyjdou, nikdo nezemře`; `Vyjít jen vybraní`; `správce lidi do domu neposílá` (varování `journeyAlarmStep` s napadenou vsí nedá záměr `enter` s domem ani kostelem – pojistka beze změny kódu); `vcelku = po kouscích`; fakta – `presencesIn` dá hloučky v domě s `house`; use-case – Vejít vlastních lidí do vlastního domu je záměr `enter`, do domu cizího držitele `no-house`.
- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-house-inside.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (stávající `journey-inside.test.ts` – test „vlastní lidé stojí u dveří“ přepsat na nové pravidlo, ostatní beze změny).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** `docs/code/journey.md` (Budova – dům, les a kostel: Dům s vlastními lidmi), commit `feat(game): lidé smějí do domu a dílny, hořící střecha je vyžene`.

---

### Úloha 6: Boj u dveří obydlí, dobytí zpět a třetí rod

**Files:**

- Modify: `war/journey-types.ts` (`DoorSeat` = `{ villageId; churchId; at }` | `{ villageId; dwellingId; at }`; `JourneyDoor { villageId: string; dwellingId: number; beaten?: PartyTarget[] }`, `JourneyState.doors?`), `war/journey-fight.ts` (`openDoorFight` zkopíruje seat obou druhů; `endFight` – útok na obydlí po výhře pokračuje jako u kostela), `war/church-door-fight.ts` (`doorHeld` i `house`, `beatAtDoor` u obydlí do `doors`), `war/journey-burn.ts` (`approachBuilding` s `capture`: lidé uvnitř (`houseGroupsIn`, bez poražených) → hloučky ke dveřím a `openDoorFight` bez vyrážení; po výhře `captureBuilding`, kdo zůstal, `smoke-out`), `war/journey-church.ts` (`approachChurch` s `capture` po boji u dveří `captureBuilding` místo `lightChurch`), `war/journey-capture.ts` (`retakeBuilding`), `application/expedition.ts` (vlastní ves a budova s `captured` cizího rodu → cíl s `capture` a `raided`; třetí rod jako ostatní cizí)
- Test: `war/__tests__/journey-capture-door.test.ts`

**Interfaces:**

```ts
/** Vlastní ves výpravy: prázdnou budovu, kterou drží cizí rod, vezme zpět – `building-returned` s `retaken`, bez kořisti; záznam držitele zmizí, až ho ves zapíše. */
export function retakeBuilding(
  s: JourneyState,
  t: BuildingTarget | ChurchTarget,
  out: TickOut,
): void;
```

- [ ] **Step 1: Testy** (FAIL):

```ts
it('lidé v obydlí – bez vyrážení rovnou boj u dveří 1 : 2', () => {
  for (const f of fightsEachTick) {
    expect(f.door).toMatchObject({ villageId: 'v2', dwellingId: 5 });
    expect(active(f, 'attackers')).toBeLessThanOrEqual(1);
    expect(active(f, 'defenders')).toBeLessThanOrEqual(2);
  }
});
it('vyhrají – vyplení a obsadí; ranění uvnitř dostanou smoke-out', ...);
it('prohrají – domů, budova zůstane', ...);
it('kostel s lidmi – 4 muži vyrazí dveře za 3 h, boj, obsadí, nezapálí', ...);
it('ves vezme zpět prázdnou budovu bez nájezdu – building-returned retaken, žádná kořist', ...);
it('ves s útočníky uvnitř – boj u dveří, pak retaken', ...);
it('třetí rod – plení z held, building-captured s novým rodem', ...);
it('vcelku = po kouscích 1 / 7 / 40 přes JSON', ...);
```

- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-capture-door.test.ts` → FAIL.
- [ ] **Step 3:** Implementace; `church-door-fight.test.ts` a `journey-church-door.test.ts` zelené beze změny.
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** `docs/code/journey.md` (Obsazení budovy – boj u dveří, dobytí zpět, třetí rod; Útok skupiny na kostel – obsazení), commit `feat(game): boj u dveří domu, dobytí budovy zpět`.

---

### Úloha 7: Držení a návrat budov

**Files:**

- Create: `packages/game/src/domain/war/journey-hold.ts`
- Modify: `war/journey.ts` (`captureHoldStep` na konci `journeyTick`, i v taktu, kdy výprava skončí)
- Test: `war/__tests__/journey-hold.test.ts`, `application/__tests__/step-journeys-capture.test.ts`

**Interfaces:**

```ts
/**
 * Za každou ves ze `captures`: nemá-li výprava na její mapě živého člověka, který není zajatec (`isCaptive`; i uvnitř budov),
 * pošle `building-returned` za všechny své budovy té vsi a záznamy smaže. Záznam zmizí i bez události, ukazuje-li stav vsi
 * (`villageAt`, den > den obsazení + 1) budovu nestojící, neobsazenou, nebo s jiným `captured.journeyId`.
 */
export function captureHoldStep(s: JourneyState, ctx: TickContext, out: TickOut): void;
```

- [ ] **Step 1: Testy** (FAIL): `poslední člověk přejde okraj mapy – building-returned za obě budovy vsi`; `skupina jde Domů – návrat, až opustí mapu, ne dřív`; `poslední padne`; `zůstali jen zajatci výpravy – návrat`; `člověk uvnitř obsazené budovy drží všechny budovy vsi`; `výprava skončí – návrat`; `budovu mezitím vzala ves zpět – záznam zmizí bez návratu`; `vcelku = po kouscích 1 / 7 / 40`; worker – skutečné schránky: obsazení, ves ho zapíše další den (`captured`), výprava odejde, ves má budovu zpět i s `held`; součet zásob vsi + `held` + kořist výpravy je po celou dobu stejný (Review Focus 1).
- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-hold.test.ts src/application/__tests__/step-journeys-capture.test.ts` → FAIL.
- [ ] **Step 3:** Implementace.
- [ ] **Step 4:** PASS; kontroly; `npm run test:db` (adaptéry se nemění – ověřit).
- [ ] **Step 5:** `docs/code/journey.md` (Obsazení budovy – držení a návrat), commit `feat(game): obsazená budova se vrátí, když útočník odejde`.

---

### Úloha 8: Odvoz zbytku skupinou

**Files:**

- Create: `packages/game/src/domain/war/journey-haul.ts`, `packages/game/src/application/building-haul.ts`
- Modify: `war/journey-types.ts` (`JourneyCommand` `{ kind: 'haul'; people?: number[]; villageId: string; wants: TradeGoods }`), `war/war-types.ts` (`CampaignNoticeKind` – `'group-hauled'`), `war/journey-parties.ts` (`applyCommand` – `case 'haul'`), `application/expedition.ts` (`ExpeditionCommand` `{ kind: 'haul'; villageId: string; wants: TradeGoods }`, `verifyHaul`, odmítnutí `'haul-none'`), `application/expedition-view.ts` (`PartyView.haul?: PartyHaulView`), `apps/web/lib/player-notices.ts` (věta `group-hauled`)
- Test: `war/__tests__/journey-haul.test.ts`, `application/__tests__/expedition-haul.test.ts`

**Interfaces:**

```ts
/** Stojící hlouček (`standingForTrade`) na mapě vsi `villageId` naloží (`loadSpoils`) nejvýš `wants` ze `held` budov, které ve vsi drží rod výpravy (`villageAt`, budovy podle id); každé budově `building-hauled` s tím, co z ní vzal; upozornění `group-hauled`. */
export function haulFromCaptures(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'haul' }>,
  chosen: readonly JourneyMember[],
  ctx: TickContext,
  out: TickOut,
): void;
export interface PartyHaulView {
  villageId: string;
  held: TradeGoods;
  carried: TradeGoods;
  room: number;
}
/** Porty pohledu a ověření odvozu – podmnožina `TradeSpotDeps` (`villages`, `cells`). */
export type HaulSpotDeps = Pick<TradeSpotDeps, 'villages' | 'cells'>;
/** Pohled skupiny `partyId` (vzor `partyTradeView`): stojí na mapě vsi, kde rod drží budovu – `held` (součet budov rodu), nesené a volné místo; jinak undefined. Jen čtení. */
export async function partyHaulView(
  deps: HaulSpotDeps,
  journey: JourneyState,
  partyId: number,
): Promise<PartyHaulView | undefined>;
```

- [ ] **Step 1: Testy** (FAIL): `stojící hlouček odveze vybrané – náklad ve skupině, building-hauled`; `chce víc, než v budovách je – jen co je`; `nevejde se – zbytek zůstane v budově`; `podvržené zboží, které v budovách není – nic` (server autorita); `rod ve vsi nic nedrží – nic, use-case haul-none`; `hlouček v pohybu, v boji, uvnitř – nic`; `vcelku = po kouscích`; pohled – `PartyView.haul` jen u stojící skupiny ve vsi, kde rod drží budovu.
- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-haul.test.ts src/application/__tests__/expedition-haul.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (vzor `tradeAtVillage` a `tradeSpot`, bez cen a mincí).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** `docs/code/journey.md` (nová sekce „Odvoz z obsazených budov“), commit `feat(game): odvoz zbytku z obsazených budov skupinou`.

---

### Úloha 9: Odvoz zbytku výpravou z vlastní vsi

**Files:**

- Modify: `village/types/types-market.ts` (`MarketTrip.haul?: true`, `MarketArrival.haul?: { houseId: string }`), `village/trade/market.ts` (`joinMarket` – s `haul` volá nové `haulAway` místo vstupu na trh), `village/trade/market-trip.ts` (`checkMarketTrip` – `haul`: `give` prázdné, `wants` nejvýš `held` z kontroly), `application/market.ts` (`sendMarketExpedition` – vstup `haul: true`: cíl je ves z okolí, kde rod hráče drží budovu – stav cíle; `marketOverview` – u takové vsi `held`)
- Test: `village/trade/__tests__/market-haul.test.ts`, `application/__tests__/market-haul.test.ts`

**Interfaces:**

```ts
/** Hostitel (mutuje – odchozí schránka): výprava s `haul` nevstoupí na trh; ze `held` budov rodu `haul.houseId` (podle id) vydá nejvýš `wants` a nosnost (`marketCarryKg` lidí a vozů výpravy) – `takeHeld`; výsledek `market-result` domů na den + 1 + dny cesty jako `turnAway`. Rod nic nedrží – výsledek prázdný. */
function haulAway(state: VillageState, day: number, arrival: MarketArrival): ChronicleEvent[];
```

- [ ] **Step 1: Testy** (FAIL): `hostitel vydá ze held nejvýš nosnost, výsledek domů za dny cesty`; `rod v den příjezdu nic nedrží – vrátí se prázdná`; `výprava na trh nevstoupí` (`market.visitors` beze změny); `doma přibude, co přivezla` (`applyMarketResult`); součet held + domov konstantní; use-case – `odeslání do vsi, kde rod drží budovu`, `ves bez budov rodu – odmítnuto`, `give neprázdné – odmítnuto`.
- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/village/trade/__tests__/market-haul.test.ts src/application/__tests__/market-haul.test.ts` → FAIL.
- [ ] **Step 3:** Implementace.
- [ ] **Step 4:** PASS; kontroly vč. `npm run test:slow`.
- [ ] **Step 5:** `docs/code/village-trade.md` (Výprava na trh – odvoz z obsazené vsi), commit `feat(game): výprava z vlastní vsi odveze zbytek z obsazených budov`.

---

### Úloha 10: NPC velitel plení dílny, dvorec, obydlí

**Files:**

- Create: `packages/game/src/domain/war/journey-npc-plunder.ts`
- Modify: `war/journey-types.ts` (`JourneyParty.npcRaided?: string` – ves vyhraného nájezdu), `war/journey-raid.ts` (`finishRaid` – vyhraný nájezd NPC skupiny zapíše `npcRaided`), `war/journey.ts` (`npcPlunderStep` hned za `npcStep`)
- Test: `war/__tests__/journey-npc-plunder.test.ts`

**Interfaces:**

```ts
/** NPC skupina se živým velitelem, `npcRaided` a bez útoku: další budova podle Rozhodnutí plánu 13 → `p.attack` = `BuildingTarget` s `capture` a `raided`; plno (`roomForPurchase` ≤ 0) nebo nic dalšího → `turnHome`, `npcRaided` zmizí. */
export function npcPlunderStep(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): void;
```

- [ ] **Step 1: Testy** (FAIL): `po vyhraném nájezdu napřed dílna, pak dvorec, pak obydlí – nejbližší první`; `do nosnosti, pak domů`; `nezapaluje, kostel nenapadá`; `budova s lidmi uvnitř nebo obsazená se přeskočí`; `po odchodu se budovy vrátí vsi` (s `captureHoldStep`); `skupina hráče po nájezdu beze změny`; `vcelku = po kouscích`.
- [ ] **Step 2:** `cd packages/game && npx vitest run src/domain/war/__tests__/journey-npc-plunder.test.ts` → FAIL.
- [ ] **Step 3:** Implementace; `journey-npc.test.ts` zelené.
- [ ] **Step 4:** PASS; kontroly vč. `npm run test:slow`.
- [ ] **Step 5:** `docs/code/journey.md` (Skupina s NPC velitelem – Po nájezdu), commit `feat(game): NPC velitel plení dílny, dvorec a obydlí`.

---

### Úloha 11: Pohled – obsazené budovy, lidé v domě, prapor ve znalosti

**Files:**

- Modify: `application/expedition-view.ts` (`PartyView.groups[].house?: { villageId: string; dwellingId: number }`, `ExpeditionView.captures?: { villageId: string; building: CaptureRef; cell: GridCell; door: Pos }[]`), `application/journey-view.ts`, `war/journey-site.ts` (`JourneyWrecks.captures?: { building: CaptureRef; houseId: string }[]`, `journeyWrecks`, `seenWithWrecks`), `war/seen.ts` (`SeenDwelling.capturedBy?: string`, `SeenChurch.capturedBy?: string` – ze stavu vsi při spatření), `apps/web/lib/village-view-scene-types.ts` + `village-view-scene.ts` (`dwellings[].captured?: { houseId: string }`), `apps/web/lib/church-view.ts` (`SceneChurch.captured?: { houseId: string }`), `apps/web/lib/journey-scene-view.ts` (znalost → scéna)
- Test: `application/__tests__/expedition-view-capture.test.ts`, `war/__tests__/journey-site-capture.test.ts`, `apps/web/lib/__tests__/village-view-scene-capture.test.ts`

- [ ] **Step 1: Testy** (FAIL): `útočník vidí svou budovu hned (captures, wrecks)`; `ves vidí captured od dne po obsazení`; `hlouček v domě má house a mezi návštěvníky mapy není`; `znalost cizí mapy nese capturedBy, seenWithWrecks ji přepíše`; `starší bod a stav bez polí – beze změny`.
- [ ] **Step 2:** `cd packages/game && npx vitest run src/application/__tests__/expedition-view-capture.test.ts` → FAIL.
- [ ] **Step 3:** Implementace.
- [ ] **Step 4:** PASS (i `cd apps/web && npx vitest run lib/__tests__/village-view-scene-capture.test.ts`); kontroly.
- [ ] **Step 5:** `docs/code/journey.md` (Rozkazy a pohled, Okamžitá viditelnost), commit `feat(game): pohled – obsazené budovy a lidé v domě`.

---

### Úloha 12: Web – Útok s Ctrl, kurzory a Vejít

**Files:**

- Create: `apps/web/public/icons/war/capture-cursor.png` (`house/banner.png` zmenšený `sips -z 32 32`), `war/burn-cursor.png` (`resources/assault-fire.png` zmenšený), zápis do `apps/web/public/icons/LICENSES.md`
- Modify: `apps/web/lib/scene/scene-pointer.ts` (`OrderMode.order`, `primary`, `hover` dostanou `mods: { ctrl: boolean }` z události ukazatele), `apps/web/lib/scene/journey-orders.ts` (`buildingAttackTarget(hit, village, force, burn)` – i vlastní ves s `captured` cizího rodu; `churchAttackTarget` bez `way`, s `burn`; `houseClick` – vlastní lidé, dílna, budova z `captures`, cizí držitel „Budovu drží nepřítel.“; `churchClick` – i kostel z `captures`), `components/game/village-game/use-expedition-orders.ts` (`CAPTURE_CURSOR` nad budovou, s Ctrl `BURN_CURSOR`; Vejít pravým tlačítkem), `apps/web/lib/expedition-input.ts` (`parseAttack` – `burn: true`, bez `way`)
- Test: `apps/web/lib/scene/__tests__/journey-orders.test.ts`, `apps/web/lib/__tests__/expedition-input.test.ts`, `components/game/village-game/__tests__/use-expedition-orders.behavior.test.tsx`

- [ ] **Step 1: Testy** (FAIL): `Ctrl na kostel a dům pošle burn` (`churchAttackTarget(null, aim, v, true, true)` → `{ villageId, churchId, burn: true }`, bez Ctrl bez `burn` a bez `way`); `kurzor nad budovou obsadit, s Ctrl zapálit, nad mostem s Ctrl beze změny`; `pravé tlačítko vlastních lidí na vlastní dům – Vejít`; `na budovu, kterou drží cizí rod – „Budovu drží nepřítel.“`; `parseAttack přijme burn: true, odmítne way`.
- [ ] **Step 2:** `cd apps/web && npx vitest run lib/scene/__tests__/journey-orders.test.ts lib/__tests__/expedition-input.test.ts` → FAIL.
- [ ] **Step 3:** Implementace.
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** `docs/code/web-ui.md` (Útok v rozhraní – Ctrl, Vejít do domu), commit `feat(web): Útok obsadí, s Ctrl zapálí; Vejít do domu`.

---

### Úloha 13: Web – panely obsazené budovy a odvoz

**Files:**

- Modify: `apps/web/components/game/hud/selection/dwelling.tsx`, `crafts.tsx`, `church.tsx` (obsazená budova: prapor `house/banner.png` s jménem rodu v `Tooltip`; útočník Vyjít pro své lidi uvnitř – `houseExits` / `churchExits` rozšířené o `PartyView.groups[].house`; ves bez tlačítek správy), `apps/web/lib/scene/journey-orders.ts` (`houseExits` i vlastní lidé), `apps/web/components/game/hud/GroupTrade.tsx` + `ExpeditionButtons.tsx` (režim odvozu z `PartyView.haul`: Dáš prázdná, Dostaneš `held`, potvrzení pošle `haul`), `components/game/village-game/use-expedition-orders.ts` (`inputOf` – `haul`), `apps/web/lib/expedition-input.ts` (`parseCommand` – `haul`), `apps/web/components/game/hud/MarketPanel.tsx` (cíl s `held` – Odvoz: Dáš prázdná, Dostaneš `held`, odeslání `haul: true`)
- Test: `components/game/hud/__tests__/GroupTrade.test.tsx`, `ExpeditionButtons.behavior.test.tsx`, `MarketPanel.test.tsx`, `ChurchPanel.behavior.test.tsx`, nový `components/game/hud/__tests__/CapturedBuilding.behavior.test.tsx` (panel obydlí a dílny), `apps/web/lib/__tests__/expedition-input.test.ts`

- [ ] **Step 1: Testy** (FAIL): `panel obsazeného domu – ves: prapor bez tlačítek správy; útočník: prapor a Vyjít, bez Rozebrat a přestavby`; `Obchod u stojící skupiny s haul – Dáš prázdná, Dostaneš held, pošle haul`; `trh – cíl s held nabídne Odvoz a pošle haul: true`; `parseCommand haul – jen známé zboží, kladná čísla, bez dalších klíčů`.
- [ ] **Step 2:** `cd apps/web && npx vitest run components/game/hud/__tests__/GroupTrade.test.tsx` → FAIL.
- [ ] **Step 3:** Implementace (slova jen v `Tooltip`, hlavičky Dáš / Dostaneš).
- [ ] **Step 4:** PASS; kontroly.
- [ ] **Step 5:** `docs/code/web-ui.md` (Obsazená budova v panelu, Odvoz), commit `feat(web): panel obsazené budovy a odvoz zbytku`.

---

### Úloha 14: Scéna – prapor rodu nad obsazenou budovou

**Files:**

- Create: `apps/web/lib/scene/capture-banners.ts` (`CaptureBanners` – žerď a prapor jako `JourneyMarker`, instance podle budov; `houseBannerColor(houseId: string): Color3` – pevná paleta, index z hashe id)
- Modify: `apps/web/lib/scene/landscape-scene.ts` (`setVillage` / `setJourneys` – prapory z `SceneVillage.dwellings[].captured`, `SceneChurch.captured` a z `wrecks`), `apps/web/lib/scene/village-renderer.ts` (výška střechy pro žerď)
- Test: `apps/web/lib/scene/__tests__/capture-banners.test.ts`

- [ ] **Step 1: Testy** (FAIL): `houseBannerColor je pro totéž id stejná a pro různá id z palety`; `prapor nad každou obsazenou budovou, bez obsazení žádný`; `set beze změny nepřekreslí` (`needsRender` false).
- [ ] **Step 2:** `cd apps/web && npx vitest run lib/scene/__tests__/capture-banners.test.ts` → FAIL.
- [ ] **Step 3:** Implementace (Babylon z konkrétních modulů, bez animace).
- [ ] **Step 4:** PASS; kontroly; `npx tsx apps/web/scripts/measure-scenery-culling.ts` – draw cally bez obsazení beze změny.
- [ ] **Step 5:** `docs/code/scene-village.md` (Prapor obsazené budovy), commit `feat(web): prapor rodu nad obsazenou budovou`.

---

### Úloha 15: e2e, návrh a dokumentace

**Files:**

- Create: `apps/web/e2e/building-capture.spec.ts` (vzor `house-plunder.spec.ts`, `church-attack.spec.ts`, `group-trade.spec.ts`)
- Modify: `apps/web/playwright.config.ts` (spec do obou seznamů projektu `worker`), `apps/web/e2e/house-plunder.spec.ts`, `building-burn.spec.ts`, `church-attack.spec.ts` (Útok s Ctrl / `burn: true`), `docs/design/building-capture.md` (Rozhodnutí plánu 1–14 jako „návrh Clauda“, Otázky jako „čeká na Martina“), `docs/design/groups.md` (Útok na dům body 6 a 10 a Útok na kostel body 2, 3, 7 přeškrtnout s odkazem na building-capture.md), `docs/design/war.md` (Kořist – dílna, dvorec, co zůstane v budově), `docs/design/churches.md` (Kostel ve válce – obsazení), `docs/code/web-ui.md` (e2e)

- [ ] **Step 1:** Test 1 – skupina hráče A po vyhraném nájezdu na ves B: Útok na dílnu → obsazená (prapor ve scéně, kořist ve skupině, kronika B „Nepřítel obsadil dílnu.“), Obchod v režimu odvozu odveze zbytek; skupina odejde přes okraj → schránka B má `building-returned`. Snímek do `E2E_SHOTS_DIR`.
- [ ] **Step 2:** Test 2 – lidé B vejdou do svého domu (Vejít pravým tlačítkem), útok A bojuje u dveří (`fight.door` s `dwellingId`); Útok s Ctrl na jiný dům zapálí jako dnes.
- [ ] **Step 3:** `cd apps/web && E2E_PORT=3041 TEST_DATABASE=bohemia_test_capture npx playwright test e2e/building-capture.spec.ts e2e/house-plunder.spec.ts e2e/building-burn.spec.ts e2e/church-attack.spec.ts --workers=1` – PASS dvakrát po sobě; pak celé `E2E_PORT=3041 TEST_DATABASE=bohemia_test_capture npm run test:e2e`.
- [ ] **Step 4:** `npx prettier --write docs/design/*.md && npm run check:docs && npm run typecheck && npm run lint && npm run test && npm run format:check && npm run test:slow`.
- [ ] **Step 5:** Commit `test(web): e2e dobývání budov` a `docs(design): dobývání budov – rozhodnutí plánu`.

---

## Co se oproti dnešku změní

- **Útok na dům, dílnu, dvorec a kostel** budovu obsadí – vyplení naráz a nezapálí; budova je rodu útočníka s praporem, dokud má na mapě vsi svého člověka. Zapálit = Útok s Ctrl (u kostela místo střecha × dveře).
- **Lidé** smějí vejít do svého domu, dílny i do obsazené budovy; útočníci se s nimi bijí u dveří jeden na dva, kostel napřed vyrazí.
- **Ves** obsazenou budovu nepoužívá a o její zásoby přijde, dokud se nevrátí; vezme si ji zpět Útokem.
- **Odvoz zbytku** – Obchod skupiny bez placení, nebo výprava z vlastní vsi.
- **NPC velitel** po vyhraném nájezdu plení napřed dílny, pak dvorec, pak obydlí.
- **Beze změny:** boj o ves, Útok na ostatní stavby, zapálení s Ctrl, šípy, kamenný most, starší rozběhnuté útoky.

## Otázky pro Martina

Spec k nim mlčí a odpověď mění pravidla hry. Plán do odpovědi jede s výchozí volbou (jedno místo v kódu).

1. **Hlína, ruda a klády v dílně** – hlína hrnčíře, ruda a železná houba kováře, hroty šípů lukaře a klády tesaře nejsou zboží: nikdo je neprodává a ves útočníka je neumí uložit, nemá-li stejnou dílnu. Příklad: Bořivoj obsadí hrnčířství, kde leží 200 kg hlíny. **Výchozí:** hlína zůstane v obsazené dílně (patří Bořivojovi, ale neodnese ji) a vrátí se s dílnou. Jinak: odnesou ji a doma ji dostane jejich hrnčíř; bez hrnčíře propadne. (`CAPTURE.craftRaw`)
2. ~~**Nástroje z kovárny**~~ – rozhodnuto podle specu (Martin 13. 12. 2026 – možnost a: „z kovárny železo, uhlí a nástroje“): kovárna drží nástroje vsi (víc kováren stejný díl, ves bez kováře ve dvorci); kdo ji vyplení, odnese je a ves pracuje hůř, dokud si nové neukove či nekoupí. (`CAPTURE.craftGoods.smith`)
3. ~~**Vrácený dvorec**~~ – rozhodnuto (návrh Clauda 13. 12. 2026 – dvorec stojí, jen byl obsazený): vrácený dvorec je zase dvorcem a domácnost vojvody se do něj vrátí; `keepManor` během obsazení `manorId` nepřepíše, `villageManorId` obsazený dvorec jen přeskočí (Úloha 3).
