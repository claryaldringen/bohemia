# Tempo cest mezi vsemi – implementační plán

> **Stav 11. 12. 2026 (audit proti kódu):** všechny úlohy jsou ve hře; nezaškrtnutá políčka níž jen nikdo neodškrtl.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Všechny cesty mezi vsemi – výpravy na trh (hráč, vesničané, správce, kovář, partner; příjezd cizí výpravy k hostiteli), zásilky dávek a darů, lidé na robotě, ve službě, na ochraně a na pomoc a stěhování – trvají tolik dní, kolik vyjde z délky cesty po mapách a tempa pochodu výpravy (jako karavany kupců), a ve scéně mapy hráče je vidět každá, která mapou právě jde, v čase podle téhož výpočtu.

**Architecture:**

- **Jedno místo tempa** (Úloha 0 hotová jinde + Úloha 1): čísla `TRAVEL` (`domain/world/rules-travel.ts`), čas `travelMilliDays` (`domain/world/travel-tempo.ts`). Přejezd mapy se vsí z faktů jejího souhrnu (`villageCrossingMilliDays` – týž výpočet jako karavana), mapa bez faktů `TRAVEL_MAP_MILLI_DAYS` (≈ 5,2 dne). Cesta = úseky map (`travelStages`): domovská a cílová mapa polovinou přejezdu (od dvorce ke kraji), mapy mezi nimi celé; dny `travelLegDays` (nahoru na celé dny), okna map `travelWindows`. Brod se zkouší v den průchodu jeho mapou (`legFloodWaits`), objížďka mapy s mýtem přidá přejezd mapy.
- **Fakta map** čtou use-casy (`routeCrossings` přes port `CaravanRepository.mapsOn`), simulace vsi z okolí (`NearbyVillage.crossing`), domovskou mapu ze stavu vsi (`villageTravelFacts`). Výprava při odjezdu uloží `homeMilli` (čas na domovské mapě) a nohy cesty – výsledek nezávisí na kouscích dopočtu.
- **Registr cest** (`travel_leg`): každá cesta po zemi zapíše při odeslání nohy tam a zpět s okny map. API scény `travellersOnCell` = karavany kupců + nohy registru („kdo právě jde mapou“). Scéna kreslí cizí cesty po stezce mapy (`travelMapPath`), vlastní výpravy dál s podrobnostmi ze stavu, ale v oknech z téhož výpočtu – `caravanTimeline` (1,2 / 0,85 m/s) zmizí.

**Tech Stack:** TypeScript 6, Vitest, Drizzle + PostgreSQL, Next.js 16 route handler, Babylon.js (scéna).

**Spec:** [docs/design/travel.md](../../design/travel.md) (schváleno Martinem 5. 12. 2026) a návaznosti: [markets.md](../../design/markets.md) – Dálkové karavany (Den ve vsi, Tempo výprav), Rozhodnutí plánu 2, bod 2; [vassalage.md](../../design/vassalage.md) – Doprava a cílová ves, Lidé a robota, Svolání; [migration.md](../../design/migration.md) – Cesta na novou mapu; [lord-control.md](../../design/lord-control.md) – Pohyb; [patrols.md](../../design/patrols.md) – Rozhodnutí plánu 7.

---

## Úloha 0 – hotovo jinde (karavany tempem výprav)

Jiný agent zpomaluje karavany kupců (markets.md – Dálkové karavany, Tempo výprav a Den ve vsi). Tento plán na jeho práci staví; Úloha 1 začne až po jeho commitu a v kroku 1 ověří podpisy (`grep -n` – liší-li se, uprav Interfaces dalších úloh, ne jeho kód). Stav pracovního stromu 5. 12. 2026:

- `domain/world/rules-travel.ts` – `TRAVEL = { marchMetersPerSecond (WAR.pace 3,5), roadPace (ROAD_WALK.speed: trodden 1,5, improved 1,7, wagon 1,7), mapCrossM (1 920 m × 1,22) }`.
- `domain/world/travel-tempo.ts` – `SECONDS_PER_GAME_DAY`, `travelMilliDays(lengthM: number, pace: number): number`, `TRAVEL_MAP_MILLI_DAYS` (≈ 5 160).
- `domain/world/caravans/route.ts` – `caravanCrossingMilliDays(trailM: number, trodden = 1000): number`, `CARAVAN_MAP_MILLI_DAYS`, `CARAVAN_STOP_MILLI_DAYS`; `application/step-caravans.ts` – `caravanMapMilliDays(row: CaravanMapRow): number`.
- `domain/village/trade/trail-crossing.ts` – `trailCrossingLengthM(state)`; souhrn vsi `VillageDigest.caravanFacts = { milliDays, fordBridges, trailM? }` (pěšky).
- `application/caravans-on-cell.ts` – `caravansOnCell`, `caravansOnPlayerVillage` (`CaravanOnCell` se `stayMs`), web `GET /api/caravans`, `lib/scene/merchant-caravans.ts`.

## Návrh Clauda – technické volby

1. **Úseky map:** domovská a cílová mapa polovinou přejezdu té mapy (dvorec je uprostřed – od něj ke kraji), mapy mezi nimi celým přejezdem; cesta uvnitř jedné mapy (zásilka na `cells` 0) jednou polovinou. Šikmý krok je jedna mapa jako rovný (jako `cellDistance` a karavany).
2. **Mapa bez faktů** (bez sídla, ves bez stezky kostry, odříznutý rod, souhrn starší verze) = `TRAVEL_MAP_MILLI_DAYS` – vyšlapaná stezka typické délky, jako karavana na mapě bez vsi. Mapa se sídlem: nejrychlejší přejezd z jeho živých vsí (`caravanMapMilliDays`), cílová mapa podle cílové vsi, domovská podle vlastní vsi.
3. **Dny nahoru na celé:** výprava vyráží na začátku `departDay`, dny cesty = ⌈součet úseků, čekání a objížděk ÷ 1000⌉, nejméně 1. Zpáteční cesta končí na začátku `returnDay` (okna se počítají od konce) – lidé jsou doma od `returnDay` jako dnes.
4. **Čluny drží poměr k chůzi** (boats.md – Čísla; Martin 28. 11. 2026: „Realistická čísla“ – po proudu ≈ 2× vůz): dny člunem = ⌈mapy řeky × `TRAVEL_MAP_MILLI_DAYS` × `TEAM_TRAVEL.speedMps` ÷ rychlost člunu ÷ 1000⌉, nejméně 1 – jedno místo (`boatLegDays`) pro výpravu i zásilku (dnes dva různé vzorce).
5. **Brod:** den průchodu = den, kdy výprava dojde doprostřed mapy s brodem; za povodně čeká na kraji mapy, než na ni vstoupí (jako karavana). **Objížďka** mapy s mýtem = + `TRAVEL_MAP_MILLI_DAYS` na té mapě (dnes 1 nebo 2 dny). Hlídky dál rozhodují **při odeslání** pro cestu tam i zpět (patrols.md – Rozhodnutí plánu 7) – časy průchodu jen posouvají brody a scénu.
6. **Stěhování** jen od dvorce ke kraji staré mapy (jako dnes): po hotové stezce tím směrem její délka tempem vyšlapané cesty, jinak vzdálenost ke kraji tempem louky (× 1). Na nové mapě zemnici hráč umístí, kde chce – bez dní navíc. „Ves na cestě nejí“ (migration.md) zůstává.
7. **Starší výpravy a zásilky** dojedou podle uložených dnů – žádný převod stavu; scéna jim okno dopočte z dnešní stezky vsi, do registru se nezapíšou (cizí scéna je neukáže).
8. **Registr místo odvozování ze schránek:** nohy zapíše odeslání (use-case nebo odchozí schránka simulace); scéna se ptá jen registru a světa karavan. **Čluny se do registru nezapisují** – vlastní čluny kreslí dál scéna člunů (`sceneBoats`), cizí čluny na řece jsou mimo rozsah (zapsat do docs/code jako nedodělek).
9. **Zpáteční noha výpravy na trh** se kreslí se seznamem (`wants`), ne s výsledkem trhu – ten při odeslání není známý.
10. **Posel** (dotaz na kováře a na partnera, zpráva o hotové zakázce) zůstává do odpovědi na Otázku 2 na dnešních dnech – `marketTravelDays` se přejmenuje na `messengerDays`.

**Dopady, které plán jen změří a ohlásí (ne pravidla navíc):** výprava k sousedovi dnes ráno tam a večer zpět, nově ≈ 5–6 dní tam a tolik zpět – vesničané (koupí jen, co ušetří víc práce, než stojí) budou jezdit méně; kovář souseda zdraží (poplatek počítá dny cesty – markets.md, Rozhodnutí plánu 3, bod 4: dnes 28,5 kg obilí za koně u sousední mapy); mez dopravy dávek (listopadová práce ÷ dny cesty tam a zpět) klesne ≈ 3×; lidé na robotě jsou pryč déle (cesta se do dní nepočítá).

## Otázky pro Martina

Každá úloha platí bez odpovědi podle sloupce „Bez odpovědi“; odpověď „ano“ jen pustí podmíněnou úlohu. Otevřený bod travel.md „lidé na robotu, ve službě, na ochranu a pomoc“ rozhodl Martin 5. 12. 2026 („ano, zpomal i je“) – Úloha 4.

| #   | Otázka                                                                                                                                                                                                                                                                                      | Doporučení                                                                                                                                                                                                | Bez odpovědi                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| 1   | ~~Hodnota prémiové krajiny v generátoru počítá obchod karavan dnem na mapu (travel.md – Otevřené). Přepočítat ji na tempo výprav?~~ **Uzavřeno 11. 12. 2026** – prémiové krajiny jsou rovnocenné (Martin), generátor je dorovnává; den na mapu zůstává.                                     | Rozhodnout podle měření plánu karavan (pořadí map podle hodnoty); tento plán krajinu nemění. Dokud se pořadí prémiových krajin nemění, nechat den na mapu – přepočet by přepsal zlaté otisky bez přínosu. | Den na mapu, žádná úloha                    |
| 2   | Posel jde dnes dny výpravy na trh – dotaz na kováře jiné vsi, dotaz na partnera, zpráva o hotové zakázce (k sousedovi týž den). Propuštěný zajatec jde domů 2 dny na mapu. Mají jít tempem výprav? (Ves u souseda se o kováři dozví za ≈ 6 dní místo dne.)                                  | Ano – jsou to cesty mezi vsemi („Tempo všech cest mezi vsemi“), jinak by zpráva předběhla lidi o týdny.                                                                                                   | Dnešní dny (`messengerDays`, 2 dny na mapu) |
| 3   | Lidé na robotě, ve službě a na ochraně dnes na cestě nejedí nikde – doma jsou pryč a pán je živí až u sebe; vassalage.md (Svolání – Cesta a jídlo) přitom říká „jídlo na cestu nesou z domova“. S tempem výprav je cesta ≈ 5 dní na mapu místo 2. Mají ve dnech cesty jíst ze zásob domova? | Ano – jak říká návrh vazalství; nosiči výpravy na trh a zásilky jedí doma už dnes.                                                                                                                        | Jako dnes (na cestě nejedí)                 |
| 4   | Výjezd vojvody v zimě zpomalí sníh (× 0,75 – lord-control.md, Pohyb). Mají v zimě zpomalit i cesty mezi vsemi?                                                                                                                                                                              | Ne – travel.md (Pravidla 1) sníh neuvádí a karavany ho nemají; dny cesty by se lišily podle ročního období.                                                                                               | Bez sněhu                                   |

**Otázka 2 – odpověď** (Martin 6. 12. 2026): „zajatec ano, poslové můžou být o nco rychlejší, předpokládejme, že posel běží“ – Úloha 12 s úpravou: propuštěný zajatec jde domů tempem výprav, posel po týchž úsecích dvakrát rychleji (`TRAVEL.messengerSpeedup` = 2, návrh Clauda – běh ≈ dvojnásobek svižné chůze).

**Otázka 3 – odpověď** (Martin 6. 12. 2026 k otázce „Lidé na robotě nebo ve službě dnes cestou nejedí nic… Mají si jídlo na cestu nést ze zásob domova, jak říká návrh vazalství?“): „Ano“ – Úloha 13.

**Otázka 4 – odpověď** (Martin 7. 12. 2026 k otázce „Mají v zimě zpomalit všechny cesty – výpravy na trh, karavany kupců, poslové, propuštění zajatci – na tři čtvrtiny jako skupiny a vojvoda?“, doporučení ano): „Ano“ – Úloha 14.

## Global Constraints

- **Pořadí:** Úloha 1 až po commitu Úlohy 0 (karavany tempem výprav). Úlohy, které mohou změnit zlaté otisky vsi – **2 a 7** (po odpovědi i 12 a 13) – poběží až po **Úloze 4 plánu cest ke stavbám** ([2026-12-05-building-paths.md](2026-12-05-building-paths.md)). Úlohy 8–10 až po 5–7; jinak v pořadí čísel.
- **Jedno místo tempa:** žádné číslo tempa mimo `TRAVEL` (`rules-travel.ts`); vozy a dobytek jdou stejným tempem (Martin 5. 12. 2026: „stejným tempem“ – žádné `WAR.pace.herd`). `MARKET.daysPerCell` a `dayTripCells` zůstanou jen pro `messengerDays` a popis světa (zmizí v Úloze 11, resp. 12), `VASSALAGE.travelDaysPerCell`, `WORLD.travelDaysPerCell`, `VASSALAGE.transport.sameCellTripDays` (Úloha 4) a `LEAVING.travelDays` (Úloha 7) zmizí s posledním uživatelem.
- **Hexagon:** doména neimportuje use-casy ani infrastrukturu; web jen zobrazuje – dny a okna počítá server (náhled výpravy ve webu volá `checkMarketTrip` jádra se `stages` ze serveru).
- **Determinismus:** dny, `homeMilli` a nohy výpravy vyslané v simulaci (vesničané, správce, kovář, partner, syn správce) se počítají jen ze stavu vsi a jejího okolí v den odjezdu a uloží se – výsledek nezávisí na kouscích dopočtu. V `packages/game` žádné `Date.now()` ani `Math.random()`.
- **Stav vsi:** nové části volitelné (`TradeExpedition.homeMilli?`, `NearbyVillage.crossing?`, `MarketTarget.crossings?`, `PersonAway.atHostFrom?` / `atHostUntil?` jen po Otázce 3); bez převodu (`VILLAGE_MIGRATIONS` se nemění) – starší výpravy dojedou podle uložených dnů.
- **Zlaté otisky vsi** (`village-golden.test.ts` `EXPECTED_YEAR_1`, `village-golden-long.test.ts`) se smějí přepsat jen v Úlohách 2, 7, 12 a 13 – s příčinou v komentáři testu a v těle commitu. Fixture nemá okolí (`nearby`), výpravy vesničanů ho tedy nejspíš nezmění; nezmění-li se, napiš to do těla commitu. Zlaté otisky krajiny, překážek, kostry světa a karavan (`caravans-years.test.ts`) se nesmějí změnit.
- **Kontroly na konci každé úlohy:** `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs` a `nice -n 19 npm run test` (nikdy dva běhy souběžně – předtím `pgrep -f "^node .*\.bin/[v]itest"` a `pgrep -f "^node .*\.bin/[t]urbo (test|run)"` nic nevrací; ručně jen `npx vitest run <soubor> --testTimeout=30000`). Úlohy 3, 5, 6 navíc `npm run test:db`; Úlohy 2, 7, 12, 13 `nice -n 19 npm run test:slow`; Úlohy 9 a 10 `npm run test:e2e` sériově (předtím `pgrep -f "node_modules/.bin/[p]laywright test"` nic nevrací), dev server :3010 znovu nespouštět.
- **Migrace DB** jen `npm run db:generate` (Úloha 5); do DB `bohemia` ji pouští koordinátor, ne agent.
- **Měření** jen na vsích testovacího světa `bohemia_play`, čtením (kopie DB, nikdy zápis do `bohemia_play`); skripty ve scratchpadu, ne v repu. Žádná kalibrace `measure-village`.
- **Scéna:** Babylon jen z konkrétních modulů, kreslí se jen při změně (pohyb postav nastaví `needsRender` jako karavany kupců), bez popisků.
- **Pravidla a dokumenty:** nepřidávat pravidla, o která Martin nežádal; změna čísla = i text v návrhu (`docs/design/`); Martinova slova citovat s datem, vlastní volby „návrh Clauda“. Komentáře a dokumenty česky, identifikátory anglicky, krátká pomlčka „–“; z `docs/code/` číst jen potřebnou sekci (`grep -n`). Commity Conventional Commits česky s `Co-Authored-By`.

## Review Focus

- **Výprava vesničanů vyslaná uvnitř dne** – dny cesty a `homeMilli` stejné vcelku i po kouscích dopočtu (Úloha 2, test `výprava vesničanů – dny vcelku i po kouscích`).
- **Výprava uložená před nasazením** (bez `homeMilli`, bez nohou v registru) – dojede podle uložených dnů, ve vlastní scéně má okno z dnešní stezky, v cizí scéně chybí (Úloha 9, test `výprava bez homeMilli – okno z dnešní stezky`).
- **Stezka vsi se vylepší během cesty** – okno na domovské mapě z uloženého `homeMilli`, ne ze stavu (Úloha 9, test `stezka vylepšená během cesty – okno se nehne`).
- **Brod a objížďka na téže cestě** – čekání i objížďka posunou další mapy, okna navazují a konec poslední mapy sedí s `travelLegDays` (Úloha 1, test `okna s čekáním a objížďkou navazují`; Úloha 2, test `brod za objížďkou – den průchodu až po objížďce`).
- **Cesta bez faktů** – zásilka uvnitř mapy (`cells` 0), ves bez stezky, mapa bez sídla, odříznutý rod: polovina nebo typická mapa, nikdy 0 dní ani NaN (Úloha 1, test `travelStages – nejméně tisícina`; Úloha 3, test `routeCrossings – odříznutý rod a mapa bez sídla`; Úloha 4, test `zásilka uvnitř mapy – polovina přejezdu`).

## Struktura souborů

| Soubor                                                                                                                                       | Co v něm bude                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `packages/game/src/domain/world/travel-tempo.ts`                                                                                             | + fakta mapy, úseky, nohy, dny, okna (Úloha 1)                         |
| `packages/game/src/domain/village/trade/travel-stages.ts` (nový)                                                                             | úseky od domovské vsi (`homeTravelStages`), dny člunem (`boatLegDays`) |
| `packages/game/src/domain/world/route-floods.ts`, `domain/war/patrol-route.ts`                                                               | brody v den průchodu (`legFloodWaits`), objeté mapy (`detourMaps`)     |
| `packages/game/src/domain/village/trade/market-trip.ts` (+ `villager-trips.ts`, `nearby.ts`, …)                                              | výpravy na trh z úseků, `homeMilli`, nohy do odchozí schránky          |
| `packages/game/src/domain/vassalage/shipment.ts`, `transport.ts`                                                                             | zásilky, lidé a mez dopravy z úseků                                    |
| `packages/game/src/domain/village/people/departure.ts`, `steward/steward-son.ts`                                                             | stěhování tempem výprav (`migrationTravel`)                            |
| `packages/game/src/domain/world/travel-legs.ts` (nový)                                                                                       | typy nohou (`TravelLegPlan`, `TravelParty`), mapy nohy (`legMaps`)     |
| `packages/game/src/application/nearby.ts`, `caravans.ts`, `travel-legs.ts` (nový), `travellers-on-cell.ts` (nový)                            | fakta map cesty, registr cest (port, zápis), API scény                 |
| `packages/db/src/schema/travel-leg.ts`, `adapters/travel-repository.ts` (nové), `adapters/caravan-repository.ts`                             | tabulka a adaptér registru, `mapsOn`                                   |
| `apps/web/lib/caravan-view.ts`, `lib/scene/caravan.ts` a volající                                                                            | vlastní výpravy v oknech výpočtu                                       |
| `apps/web/lib/scene/travellers.ts` (z `merchant-caravans.ts`), `lib/travellers.ts`, `app/api/travellers/route.ts`, `hooks/use-travellers.ts` | cizí cesty a karavany ve scéně, jedno API                              |

---

### Task 1: Čas cesty po mapách (čisté funkce)

**Files:**

- Modify: `packages/game/src/domain/world/travel-tempo.ts`, `packages/game/src/domain/village/trade/trail-crossing.ts`, `packages/game/src/domain/village/core/digest.ts` (`caravanFactsOf` volá `villageTravelFacts`), `packages/game/src/domain/world/caravans/route.ts` (`caravanCrossingMilliDays` deleguje), `packages/game/src/application/step-caravans.ts` (`caravanMapMilliDays` volá `villageCrossingMilliDays`), `packages/game/src/domain/world/route-floods.ts`, `packages/game/src/domain/war/patrol-route.ts`, exporty `domain/world/index.ts`, `domain/village/index.ts`
- Create: `packages/game/src/domain/village/trade/travel-stages.ts`
- Test: `packages/game/src/domain/world/__tests__/travel-tempo.test.ts`, `domain/village/trade/__tests__/travel-stages.test.ts`, `domain/world/__tests__/route-floods.test.ts`, `domain/war/__tests__/patrol-route.test.ts`

**Interfaces:**

- Consumes: Úloha 0 – `TRAVEL`, `travelMilliDays`, `TRAVEL_MAP_MILLI_DAYS`, `caravanCrossingMilliDays`, `trailCrossingMilliDays(state, 'walk')`, `trailCrossingLengthM(state)`.
- Produces (`travel-tempo.ts`):
  - `interface MapTravelFacts { readonly milliDays: number; readonly trailM?: number }` – tvar `VillageDigest.caravanFacts` bez `fordBridges`.
  - `villageCrossingMilliDays(facts: MapTravelFacts | null | undefined): number` – přejezd mapy (tisíciny dne); bez faktů `TRAVEL_MAP_MILLI_DAYS`, jinak **týž výpočet a jedno zaokrouhlení** jako `caravanCrossingMilliDays(facts.trailM ?? TRAVEL.mapCrossM, facts.milliDays)` (ta pak volá tuto funkci).
  - `travelStages(crossings: readonly number[]): number[]` – úseky (Návrh Clauda 1): první a poslední `Math.round(c / 2)`, ostatní celé, jediný prvek polovinou; každý nejméně 1; prázdné → `[]`.
  - `interface TravelLeg { readonly stages: readonly number[]; readonly waitDays?: readonly number[]; readonly detours?: readonly number[] }` – `waitDays[i]` dny čekání před úsekem `i`, `detours` indexy úseků v pořadí cesty, každý + `TRAVEL_MAP_MILLI_DAYS`.
  - `travelLegMilliDays(leg: TravelLeg): number`, `travelLegDays(leg: TravelLeg): number` – ⌈milli ÷ 1000⌉ (s tolerancí 1e-9), nejméně 1.
  - `interface TravelWindow { readonly enter: number; readonly exit: number; readonly waitFrom?: number; readonly detour?: true }`, `travelWindows(startMilli: number, leg: TravelLeg): TravelWindow[]` – absolutní tisíciny dne; `waitFrom` jen při čekání.
- Produces (`trail-crossing.ts`): `villageTravelFacts(state: Pick<VillageState, 'trails' | 'roads'>): MapTravelFacts | null` – `trailCrossingMilliDays(state, 'walk')` a `trailCrossingLengthM(state)`.
- Produces (`travel-stages.ts`): `homeTravelStages(state: Pick<VillageState, 'trails' | 'roads'>, crossings: readonly number[]): number[]` = `travelStages([villageCrossingMilliDays(villageTravelFacts(state)), ...crossings])`; `boatLegDays(riverCells: number, mps: number): number` (Návrh Clauda 4).
- Produces (`route-floods.ts`): `legFloodWaits(fords: readonly RouteFord[] | undefined, leg: Pick<TravelLeg, 'stages' | 'detours'>, startDay: number, back = false): number[]` – čekání před každým úsekem v pořadí cesty (délka = `stages.length`); brod `step` (index `routeMaps`) je zpět na úseku `stages.length − 1 − step`. Staré `floodWaitDays` / `tripFloodWaits` zůstanou do Úlohy 4.
- Produces (`patrol-route.ts`): `RouteTolls` (ok) += `detourMaps: { there: number[]; back: number[] }` – indexy `routeMaps` objetých map (0 = domov); pro `TravelLeg.detours` cesty zpět přepočet `maps.length − 1 − i` dělá volající.

- [ ] **Step 1: Ověř Úlohu 0** – `grep -n "export function travelMilliDays\|export const TRAVEL_MAP_MILLI_DAYS\|export function caravanCrossingMilliDays\|export function caravanMapMilliDays\|export function trailCrossingLengthM" -r packages/game/src`; liší-li se podpis, oprav Interfaces této a dalších úloh v plánu (jeden commit s úlohou).

- [ ] **Step 2: Napiš padající testy**

```ts
// travel-tempo.test.ts
it('travelStages – domov a cíl polovinou, mapy mezi celé', () => {
  expect(travelStages([5000, 4000, 6000])).toEqual([2500, 4000, 3000]);
  expect(travelStages([5000, 3001])).toEqual([2500, 1501]);
  expect(travelStages([5000])).toEqual([2500]);
  expect(travelStages([])).toEqual([]);
});
it('travelStages – nejméně tisícina', () => expect(travelStages([1, 1])).toEqual([1, 1]));
it('travelLegDays – nahoru na celé dny, čekání a objížďka', () => {
  expect(travelLegDays({ stages: [2500, 1500] })).toBe(4);
  expect(travelLegDays({ stages: [2500, 1501] })).toBe(5);
  expect(travelLegDays({ stages: [1] })).toBe(1);
  expect(travelLegDays({ stages: [2500, 1500], waitDays: [0, 2] })).toBe(6);
  expect(travelLegDays({ stages: [2500, 4000, 2500], detours: [1] })).toBe(
    Math.ceil((9000 + TRAVEL_MAP_MILLI_DAYS) / 1000),
  );
});
it('okna s čekáním a objížďkou navazují', () => {
  const leg = { stages: [2500, 4000, 1500], waitDays: [0, 0, 2], detours: [1] };
  const w = travelWindows(7000, leg);
  expect(w[0]).toEqual({ enter: 7000, exit: 9500 });
  expect(w[1]).toEqual({ enter: 9500, exit: 13500 + TRAVEL_MAP_MILLI_DAYS, detour: true });
  expect(w[2]).toEqual({ waitFrom: w[1]!.exit, enter: w[1]!.exit + 2000, exit: w[1]!.exit + 3500 });
  expect(w[2]!.exit).toBe(7000 + travelLegMilliDays(leg));
});
it('villageCrossingMilliDays – bez faktů typická mapa, jinak jako karavana', () => {
  expect(villageCrossingMilliDays(null)).toBe(TRAVEL_MAP_MILLI_DAYS);
  expect(villageCrossingMilliDays({ milliDays: 1000 })).toBe(TRAVEL_MAP_MILLI_DAYS);
  for (const f of [
    { milliDays: 800, trailM: 2000 },
    { milliDays: 1300, trailM: 3100 },
  ]) {
    expect(villageCrossingMilliDays(f)).toBe(caravanCrossingMilliDays(f.trailM, f.milliDays));
  }
});
// travel-stages.test.ts – stav se stezkou z fixture testů trail-crossing (`grep -n "trails" trade/__tests__/trail-crossing*.test.ts`)
it('homeTravelStages – domov ze stezky vsi, cíl z faktů', () => {
  const home = villageCrossingMilliDays(villageTravelFacts(state));
  expect(homeTravelStages(state, [6000])).toEqual([Math.round(home / 2), 3000]);
  expect(homeTravelStages({ trails: [], roads: undefined }, [])).toEqual([
    Math.round(TRAVEL_MAP_MILLI_DAYS / 2),
  ]);
});
it('boatLegDays – poměr k chůzi, nejméně den', () => {
  const walk = 2 * TRAVEL_MAP_MILLI_DAYS * TEAM_TRAVEL.speedMps;
  expect(boatLegDays(2, BOATS.downMps)).toBe(Math.ceil(walk / BOATS.downMps / 1000 - 1e-9));
  expect(boatLegDays(2, BOATS.upMps)).toBe(Math.ceil(walk / BOATS.upMps / 1000 - 1e-9));
});
// route-floods.test.ts – seed a den povodně jako dosavadní testy `floodWaitDays` (fordsClosedOn)
it('legFloodWaits – brod v den průchodu svou mapou, zpět pozpátku', () => {
  const stages = [2500, 5000, 5000, 2500]; // brod na mapě 1 (routeMaps)
  // tam: střed mapy 1 = D + ⌊(2500 + 2500) / 1000⌋ = D + 5; zpět: úsek 2 → D + ⌊(2500 + 5000 + 2500) / 1000⌋ = D + 10
  expect(legFloodWaits([{ step: 1, weatherSeed: S }], { stages }, flooded - 5)).toEqual([
    0,
    fordsOpenFrom(S, flooded) - flooded,
    0,
    0,
  ]);
  expect(legFloodWaits([{ step: 1, weatherSeed: S }], { stages }, flooded - 10, true)).toEqual([
    0,
    0,
    fordsOpenFrom(S, flooded) - flooded,
    0,
  ]);
  expect(legFloodWaits(undefined, { stages }, 0)).toEqual([0, 0, 0, 0]);
});
// patrol-route.test.ts – k dosavadnímu testu objížďky mezimapy
expect(result.detourMaps).toEqual({ there: [1], back: [1] });
```

- [ ] **Step 3:** `npx vitest run packages/game/src/domain/world/__tests__/travel-tempo.test.ts --testTimeout=30000` (a ostatní tři soubory) → FAIL (funkce neexistují).
- [ ] **Step 4: Implementuj** podle Interfaces. `caravanCrossingMilliDays` a `caravanMapMilliDays` volají `villageCrossingMilliDays`, `caravanFactsOf` v souhrnu `villageTravelFacts` – karavany se nezmění.
- [ ] **Step 5:** nové testy PASS a beze změny projdou testy karavan (`npx vitest run packages/game/src/domain/world/caravans packages/game/src/application/__tests__/step-caravans.test.ts --testTimeout=30000`), pak kontroly z Global Constraints.
- [ ] **Step 6: Docs** – `docs/code/world.md` nová sekce „Tempo cest mezi vsemi“ (fakta mapy, úseky, nohy, okna, brody v den průchodu, objeté mapy; odkaz na travel.md); `docs/code/village-trade.md` – Karavany kupců, čas přejezdu mapy: odkaz na `villageCrossingMilliDays`.
- [ ] **Step 7: Commit** `feat(game): čas cesty po mapách – úseky, nohy a brody v den průchodu`.

### Task 2: Výpravy na trh tempem výprav (jádro, vesničané, přehled)

Až po Úloze 4 plánu cest ke stavbám (může změnit zlaté otisky).

**Files:**

- Modify: `packages/game/src/domain/village/trade/market-trip.ts` (`marketTravelDays` → `messengerDays`, `boatTravelDays`, `TransportTrip`, `marketTransport`, `checkMarketTrip`, `planMarketTrip`, `departMarket`, `departMarketInPlace`), `types/types-market.ts` (`MarketTarget.crossings?`, `NearbyVillage.crossing?`), `types/types-trade.ts` (`TradeExpedition.homeMilli?`), `trade/nearby.ts` (`nearbyTarget`), `trade/villager-trips.ts` (cena cesty ř. ≈ 171, člun ř. ≈ 195), `livestock/smith-visit.ts`, `people/kin-match.ts`, `trade/craft-orders.ts` (`messengerDays`), `domain/village/index.ts`
- Modify: `packages/game/src/application/market.ts` (`MarketVillage.stages`, `travelDays`), `apps/web/lib/market-view.ts`, `apps/web/components/game/hud/MarketPanel.tsx` (předá `stages`)
- Test: `trade/__tests__/market-trip.test.ts`, `market-trip-floods.test.ts`, `market-trip-patrol.test.ts`, `villager-trips*.test.ts`, testy kováře souseda a sňatků (`grep -ln "marketTravelDays\|travelDays" packages/game/src/domain/village/**/__tests__`), `application/__tests__/market.test.ts`, `apps/web/lib/__tests__/market-view.test.ts`

**Interfaces:**

- Consumes: Úloha 1 – `homeTravelStages`, `travelLegDays`, `travelLegMilliDays`, `legFloodWaits`, `boatLegDays`, `RouteTolls.detourMaps`, `TravelLeg`, `TRAVEL_MAP_MILLI_DAYS`.
- Produces:
  - `marketTargetStages(state: VillageState, target: Pick<MarketTarget, 'cells' | 'crossings'>): number[]` – `homeTravelStages(state, c)`, kde `c` má délku `target.cells` a chybějící prvky `TRAVEL_MAP_MILLI_DAYS`.
  - `MarketTarget.crossings?: number[]` – přejezdy map za domovem (index 0 = první mapa za domovem, poslední = hostitel); `NearbyVillage.crossing?: number` (přejezd mapy souseda); `nearbyTarget` z něj dá `crossings: [crossing]`.
  - `MarketTripCheck.stages: readonly number[]` (povinné); `checkMarketTrip` – cesta tam `TravelLeg` se `stages`, `detours` z `detourMaps.there` a `waitDays` z `legFloodWaits` od `departDay` (objížďky před brody); `detourDays: TRAVEL_MAP_MILLI_DAYS / 1000`; zpět totéž pozpátku od `arriveDay + stayDays`. `MarketCheck` (ok) += `homeMilli: number` (= `stages[0]`) a po zemi `legs: { there: TravelLeg; back: TravelLeg }`.
  - `TransportTrip.stages: readonly number[]` místo `TransportTrip.cells` (dny po zemi `travelLegDays({ stages })`); veřejná `boatTravelDays(river)` počítá z `boatLegDays(river.cells, BOATS.downMps | upMps)` Úlohy 1, soukromá `boatLegDays` v `market-trip.ts` zmizí.
  - `TradeExpedition.homeMilli?: number` – tisíciny dne na domovské mapě jedním směrem; zapíší `departMarket` a `departMarketInPlace`.
  - `messengerDays(cells: number): number` – dosavadní vzorec `marketTravelDays` (posel – Otázka 2).
  - `MarketVillage.stages: number[]` (přehled trhu; zatím `marketTargetStages` bez `crossings` – fakta map dodá Úloha 3).

- [ ] **Step 1: Výchozí měření (před změnou).** Ve scratchpadu `travel-tempo/measure.mts`: kopie `bohemia_play` → `bohemia_measure` (`createdb -T`, jen když nikdo nepíše do `bohemia_play`), dopočet světa o 1 herní rok use-casem `advanceWorldStep` (jako `apps/web/scripts/measure-absence.ts`); za každou ves: výpravy na trh podle `by` (hráč, vesničané, správce, kovář, partner), člověkodny pryč na výpravách (Σ nosiči × dny), koupené kg podle zboží, návštěvy kováře souseda, sňatky se sousedy; za každou ves a 1–3 mapy mez dopravy `transportLimit` (obilí kg, klády). Výpis `out-before.txt`.

- [ ] **Step 2: Napiš padající testy**

```ts
// market-trip.test.ts
it('výprava k sousedovi jde tempem výprav – ne ráno tam a večer zpět', () => {
  const check = checkMarketTrip(order, { ...input, cells: 1, stages: [2582, 2582], day: 100 });
  expect(check).toMatchObject({
    ok: true,
    departDay: 101,
    travelDays: 6,
    arriveDay: 107,
    homeMilli: 2582,
  });
  expect(check.ok && check.returnDay).toBe(107 + order.stayDays + 6);
});
it('marketTargetStages – chybějící fakta mapy = typická mapa', () => {
  expect(marketTargetStages(state, { cells: 2 })).toEqual(
    homeTravelStages(state, [TRAVEL_MAP_MILLI_DAYS, TRAVEL_MAP_MILLI_DAYS]),
  );
  expect(marketTargetStages(state, { cells: 2, crossings: [4000, 6000] })).toEqual(
    homeTravelStages(state, [4000, 6000]),
  );
});
it('objížďka mapy s mýtem přidá přejezd mapy', () => {
  // mezimapa s mýtem dražším než den lidí výpravy (jako dosavadní test objížďky)
  expect(check.travelDays).toBe(travelLegDays({ stages, detours: [1] }));
});
it('brod za objížďkou – den průchodu až po objížďce', () => {
  // brod na mapě 2, objížďka mapy 1: čekání podle legFloodWaits(fords, { stages, detours: [1] }, departDay)
});
it('člunem po proudu dřív než po zemi – poměr k chůzi', () => {
  expect(
    marketTransport(give, wants, [], {
      stages,
      stayDays: 1,
      boats: 2,
      river: { direction: 'down', cells: 2 },
      adults: 9,
    }),
  ).toMatchObject({
    travelDays: boatLegDays(2, BOATS.downMps),
    backDays: boatLegDays(2, BOATS.upMps),
  });
});
it('výprava odejde s homeMilli a nohama', () => {
  const sent = departMarket(state, day, order, target);
  expect(sent.ok && sent.state.trade!.expeditions.at(-1)!.homeMilli).toBe(
    marketTargetStages(state, target)[0],
  );
});
// villager-trips.test.ts
it('výprava vesničanů – práce cesty tempem výprav', () => {
  // cena cesty = 2 × travelLegDays({ stages: marketTargetStages(state, soused) }) + MARKET.minStayDays
});
it('výprava vesničanů – dny vcelku i po kouscích', () => {
  // ves s okolím (soused crossing 5000) dopočtená vcelku a po 37 dnech: stejné arriveDay, returnDay a homeMilli výprav
});
```

- [ ] **Step 3:** testy → FAIL (`stages`, `homeMilli`, `marketTargetStages` neexistují; soused má 0 dní).
- [ ] **Step 4: Implementuj** podle Interfaces. Volající dnů výpravy (vesničané, správce, kovář, partner) jdou přes `planMarketTrip` → `marketTargetStages`; `nearbyTarget` předá `crossings`. Dotazy a zprávy (`smith-ask`, `kin-ask`, `order-ready`) přes `messengerDays`.
- [ ] **Step 5:** Přepiš očekávané dny v dotčených testech (`grep -rn "marketTravelDays\|travelDays\|arriveDay\|returnDay" packages/game/src/domain/village/*/__tests__ packages/game/src/application/__tests__/market*.test.ts apps/web/lib/__tests__/market-view.test.ts`) – jen dny, ne jiné chování; testy PASS, typecheck.
- [ ] **Step 6: Zlaté otisky:** `nice -n 19 npm run test:slow`. Změní-li se, přepiš s řádkem „výpravy na trh tempem výprav (travel.md – Pravidla 1)“ v komentáři a v těle commitu; jinak do těla commitu „zlaté otisky beze změny (fixture bez okolí)“.
- [ ] **Step 7: Docs** – `docs/design/markets.md`: Rozhodnutí plánu 2, bod 2 – „ráno tam, večer zpět“ přeškrtnout s datem a odkazem na Tempo výprav (Martin 5. 12. 2026: „ano“), nový text dnů; Rozhodnutí plánu 3, bod 4 – čísla poplatku kováře souseda přepočítat tempem výprav (příklad koně u sousední mapy); `docs/design/boats.md` – dny člunem (Návrh Clauda 4). `docs/code/village-trade.md` – Výprava na trh: Dny, Za povodně, U hlídek, Člunem, Vesničané na trhu (`messengerDays`).
- [ ] **Step 8: Commit** `feat(game): výpravy na trh tempem výprav`.

### Task 3: Fakta map cesty (adaptér, okolí, výprava hráče)

**Files:**

- Modify: `packages/game/src/application/caravans.ts` (port `mapsOn`), `packages/db/src/adapters/caravan-repository.ts`, `packages/game/src/application/nearby.ts` (`routeCrossings`, `routeStages`, `nearbyVillages` → `crossing`), `packages/game/src/application/market.ts` (`MarketDeps.caravans?`, přehled a `sendMarketExpedition`), composition root (`grep -rn "MarketDeps\|marketOverview(" apps/web/lib apps/web/app --include='*.ts'`), in-memory porty karavan v testech use-casů (`grep -rln "maps: async\|async maps()" packages/game/src/application/__tests__`)
- Test: `packages/db/src/adapters/__tests__/caravan-repository.db.test.ts`, `application/__tests__/nearby.test.ts`, `application/__tests__/market.test.ts`

**Interfaces:**

- Consumes: Úloha 1 – `villageCrossingMilliDays`, `homeTravelStages`; Úloha 2 – `MarketTarget.crossings`, `NearbyVillage.crossing`, `MarketVillage.stages`; `caravanMapMilliDays(row)`, `routeMaps(from, to)`.
- Produces:
  - `CaravanRepository.mapsOn(cells: readonly GridCell[]): Promise<CaravanMapRow[]>` – řádky jako `maps()`, jen aktivní sídla na zadaných mapách.
  - `interface RouteMapDeps { caravans?: Pick<CaravanRepository, 'mapsOn'> }`.
  - `routeCrossings(deps: RouteMapDeps, route: { from: GridCell; to: GridCell; targetVillageId?: string }): Promise<number[]>` – délka `cellDistance(from, to)`; prvek `i` = mapa `routeMaps(from, to)[i + 1]`; cílová mapa podle faktů cílové vsi (spí-li nebo bez faktů – typická), ostatní `caravanMapMilliDays(row)`, bez řádku nebo bez `deps.caravans` `TRAVEL_MAP_MILLI_DAYS`; jeden dotaz `mapsOn`.
  - `routeStages(deps: RouteMapDeps, route: { from: GridCell; to: GridCell; targetVillageId?: string; home: Pick<VillageState, 'trails' | 'roads'> }): Promise<number[]>` = `homeTravelStages(home, await routeCrossings(deps, route))`.
  - `nearbyVillages` – `NearbyVillage.crossing = villageCrossingMilliDays(digest?.caravanFacts ?? null)`.
  - přehled trhu a `sendMarketExpedition`: `MarketTarget.crossings` / `MarketVillage.stages` z `routeCrossings` (přehled jedním `mapsOn` přes mapy všech cest); odříznutý rod bez dotazu (typické mapy).

- [x] **Step 1: Napiš padající testy**

```ts
// nearby.test.ts
it('routeCrossings – mapa mezi se vsí, cíl z cílové vsi, prázdná mapa typická', async () => {
  // A (1,0): ves se stezkou; (2,0) bez sídla; cíl T na (3,0) s vlastními fakty, na téže mapě i rychlejší ves U
  expect(
    await routeCrossings(deps, { from: { x: 0, y: 0 }, to: { x: 3, y: 0 }, targetVillageId: 'T' }),
  ).toEqual([caravanMapMilliDays(rowA), TRAVEL_MAP_MILLI_DAYS, villageCrossingMilliDays(factsT)]);
});
it('routeCrossings – odříznutý rod a mapa bez sídla', async () => {
  expect(await routeCrossings({}, { from: { x: 0, y: 0 }, to: { x: 2, y: 1 } })).toEqual([
    TRAVEL_MAP_MILLI_DAYS,
    TRAVEL_MAP_MILLI_DAYS,
  ]);
});
it('nearbyVillages – crossing ze souhrnu souseda', async () => {
  expect(villages[0]!.crossing).toBe(villageCrossingMilliDays(digest.caravanFacts));
});
// market.test.ts
it('sendMarketExpedition – dny cesty z map cesty', async () => {
  const stages = await routeStages(deps, { from, to, targetVillageId, home: home.state });
  expect(result).toMatchObject({ ok: true, arriveDay: today + 1 + travelLegDays({ stages }) });
});
// caravan-repository.db.test.ts
it('mapsOn – jen sídla na zadaných mapách, archivované ne', async () => {
  /* tvar jako maps() */
});
```

- [x] **Step 2:** testy → FAIL.
- [x] **Step 3: Implementuj** podle Interfaces; web předá `caravans` do `MarketDeps` (composition root).
- [x] **Step 4:** testy PASS, `npm run test:db`, kontroly.
- [x] **Step 5: Docs** – `docs/code/village-trade.md` (Výprava na trh – Dny: fakta map; Okolí vsi – `crossing`), `docs/code/world.md` (Tempo cest – `routeCrossings`, `mapsOn`).
- [x] **Step 6: Commit** `feat(game): dny výprav na trh z map cesty`.

### Task 4: Zásilky dávek a darů a lidé ve službě tempem výprav

**Files:**

- Modify: `packages/game/src/domain/vassalage/shipment.ts` (`shipmentDays`, `dispatchShipment`), `transport.ts` (`roundTripDays`, `boatShipmentDays`, `landTransportLimit`, `boatTransportLimit`, `transportLimit`, `HouseVillage`, `houseSpare`), `rules-vassalage.ts`, `domain/world/rules-world.ts`, `domain/world/route-floods.ts` (smazat `floodWaitDays`, `tripFloodWaits`)
- Modify: `packages/game/src/application/shipments.ts` (`sendShipmentLocked`, `sendCorvee`, `sendMen`), `protection.ts` (≈ ř. 236), `surrender-village.ts` (≈ ř. 284), `domain-food.ts` (≈ ř. 248), `house-spare.ts`, `annual-levies.ts` (kde vzniká `HouseVillage` – `grep -n "HouseVillage\|houseSpare(" packages/game/src/application/*.ts`)
- Test: `domain/vassalage/__tests__/shipment*.test.ts`, `transport*.test.ts`, `application/__tests__/shipments*.test.ts`, `protection*.test.ts`, `annual-levies*.test.ts`, `domain-food*.test.ts`

**Interfaces:**

- Consumes: Úloha 1 (`TravelLeg`, `travelLegDays`, `legFloodWaits`, `boatLegDays`, `detourMaps`), Úloha 3 (`routeStages`).
- Produces:
  - `shipmentDays(stages: readonly number[]): { arrive: number; roundTrip: number }` – `arrive = travelLegDays({ stages })`, `roundTrip = 2 × arrive` (lidé na robotě, ve službě, na ochraně, stráž domů i pomoc – vše přes `arrive`).
  - `dispatchShipment(state, day, input)` – input += `stages: readonly number[]`; brody `legFloodWaits`, objížďka `TRAVEL_MAP_MILLI_DAYS / 1000` a `detourMaps`; `TradeExpedition.homeMilli = stages[0]`; výsledek (ok, po zemi) += `legs: { there: TravelLeg; back: TravelLeg }`.
  - `transportLimit(state, day, stages: readonly number[], river?)`, `landTransportLimit(state, day, stages)`, `boatTransportLimit(state, day, stages, river)`, `boatShipmentDays(stages, river)` (člun `boatLegDays(river.cells, …)` proti dnům po zemi ze `stages`); `HouseVillage.stages: readonly number[]` místo vzdálenosti `cellDistance` v `houseSpare`.
  - Pryč: `VASSALAGE.travelDaysPerCell`, `WORLD.travelDaysPerCell`, `VASSALAGE.transport.sameCellTripDays` (ověř `grep`, že nikdo jiný nečte), `floodWaitDays`, `tripFloodWaits`, `RouteTolls.detourThere/detourBack`, nečte-li je nikdo.

- [x] **Step 1: Napiš padající testy**

```ts
// shipment.test.ts
it('zásilka k sousedovi dojde za dny tempa výprav', () =>
  expect(shipmentDays([2582, 2582])).toEqual({ arrive: 6, roundTrip: 12 }));
it('zásilka uvnitř mapy – polovina přejezdu', () =>
  expect(shipmentDays([2582])).toEqual({ arrive: 3, roundTrip: 6 }));
it('objížďka zásilky – přejezd mapy', () => {
  // mezimapa s mýtem nad den nosičů: body.day = day + travelLegDays({ stages, detours: [1] })
});
// transport.test.ts
it('mez dopravy – dny tam a zpět z úseků', () => {
  // ves s prací L/den v listopadu, bez vozů: nosiči = ⌊L × dny listopadu ÷ 12⌋ (roundTrip 12 pro [2582, 2582])
  expect(landTransportLimit(state, day, [2582, 2582]).grainKg).toBe(
    Math.floor(labor / 12 + 1e-9) * VASSALAGE.transport.porterKg,
  );
});
// shipments.test.ts (use-case)
it('lidé na robotu – u pána za dny tempa výprav', async () => {
  const stages = await routeStages(deps, { from, to, targetVillageId, home: home.state });
  expect(result.arrivesDay).toBe(today + travelLegDays({ stages }));
});
```

- [x] **Step 2:** testy → FAIL.
- [x] **Step 3: Implementuj** podle Interfaces; use-casy berou `stages` z `routeStages` (vesnice odesílatele je načtená – `home: record.state`), `cells` zůstává pro `firstStep`, hlídky a řeku.
- [x] **Step 4:** přepiš očekávané dny v testech zásilek, roboty, služby, ochrany a výhledu; testy PASS, kontroly.
- [x] **Step 5: Měření po** – týž skript jako Úloha 2, krok 1 → `out-after.txt`. Do `docs/design/travel.md` sekce „Dopad (měření)“: tabulka za ves před/po (výpravy podle `by`, člověkodny na cestách, koupené kg, kovář souseda, sňatky, mez dopravy na 1–3 mapy); pod ní, které úlohy plánu cest ke stavbám mezi měřeními přibyly.
- [x] **Step 6: Docs** – `docs/design/vassalage.md`: Doprava a cílová ves – „2 herní dny na políčko“ přeškrtnout, nově tempo výprav (Martin 5. 12. 2026: „ano, zpomal i zásilky a stěhování“, „ano, zpomal i je“); Svolání – Cesta a jídlo (2 dny na políčko); tabulka Čísla. `docs/code/vassalage.md` – Zásilky, Doprava, Robota, Svolání, U hlídek.
- [x] **Step 7: Commit** `feat(game): zásilky a lidé ve službě tempem výprav`.

### Task 5: Registr cest a výpravy na trh v něm

**Files:**

- Create: `packages/game/src/domain/world/travel-legs.ts`, `packages/game/src/application/travel-legs.ts`, `packages/db/src/schema/travel-leg.ts`, `packages/db/src/adapters/travel-repository.ts`, migrace `packages/db/drizzle/00NN_travel_leg.sql` (`npm run db:generate`)
- Modify: `domain/village/types/types-market.ts` (`MarketMailBody` += `travel-leg`), `trade/market-trip.ts` (`departMarket`, `departMarketInPlace` – nohy do odchozí schránky), `application/village-mail.ts` (`deliverVillageMail`, `VillageMailDeps.travel?`), exporty `schema/index.ts`, `adapters/index.ts`, `domain/world/index.ts`, `application/index.ts`, `packages/server` (`createGameDeps` – `travel`)
- Test: `domain/world/__tests__/travel-legs.test.ts`, `trade/__tests__/market-trip-travel-leg.test.ts`, `application/__tests__/village-mail.test.ts`, `application/__tests__/travel-legs.test.ts`, `packages/db/src/adapters/__tests__/travel-repository.db.test.ts`

**Interfaces:**

- Consumes: Úloha 1 (`TravelLeg`, `travelWindows`, `travelLegMilliDays`), Úloha 2 (`MarketCheck.legs`, `homeMilli`), `routeMaps`.
- Produces (doména):
  - `type TravelKind = 'market' | 'shipment' | 'people' | 'migration'`; `interface TravelParty { people: number; carts: number; cattle: number; horses: number }`.
  - `interface TravelLegPlan { key: string; kind: TravelKind; back: boolean; startMilli: number; leg: TravelLeg; party: TravelParty; expeditionId?: number }` – `key` výpravy + `:there` / `:back`.
  - `interface TravelLegMap { cell: GridCell; enter: number; exit: number; waitFrom?: number; detour?: true }`; `legMaps(plan: TravelLegPlan, route: readonly GridCell[]): TravelLegMap[]` – `route` = `routeMaps(domov, cíl)`, zpět pozpátku, okna `travelWindows(plan.startMilli, plan.leg)`; nesedí-li délky, `[]`.
  - `MarketMailBody` += `{ kind: 'travel-leg'; plans: TravelLegPlan[] }` – v odchozí schránce na cílovou ves, `day` = `departDay`, `ref` `<klíč výpravy>:travel`.
  - Výprava na trh po zemi: tam `startMilli = departDay × 1000`; zpět `startMilli = returnDay × 1000 − travelLegMilliDays(back)` (Návrh Clauda 3); posádka tam = nosiči + odcházející lidé, vozy, krávy a voli (i voli pro vozy), koně z `give`; zpět z `wants` (Návrh Clauda 9).
- Produces (aplikace):
  - `interface TravelLegRecord { key: string; kind: TravelKind; homeVillageId: string; expeditionId?: number; maps: TravelLegMap[]; party: TravelParty }`.
  - `interface TravelRepository { record(legs: readonly TravelLegRecord[]): Promise<void>; onCell(cell: GridCell, milliDay: number): Promise<TravelLegRecord[]>; prune(beforeMilliDay: number): Promise<number> }` – `record` idempotentní podle `key`; `onCell` nohy, jejichž okno na mapě `cell` obsahuje `milliDay` (od `waitFrom`, je-li).
  - `recordTravelLegs(deps: { travel?: Pick<TravelRepository, 'record'> }, input: { homeVillageId: string; from: GridCell; to: GridCell; plans: readonly TravelLegPlan[] }): Promise<void>` – bez `deps.travel` nic.
  - `deliverVillageMail`: zprávu `travel-leg` zapíše přes `recordTravelLegs` (mapa domova = sídlo vsi schránky, cíl = sídlo `villageId`; odříznutý rod nebo chybějící sídlo – zahodit) a ze schránky ji odebere; do schránky cílové vsi nejde.
- Produces (DB): tabulka `travel_leg` – `key` text PK, `kind` text, `home_village_id` uuid → `village.id` on delete cascade, `expedition_id` integer null, `maps` jsonb, `party` jsonb, `start_md`, `end_md`, `min_x`, `max_x`, `min_y`, `max_y` integer; index na `end_md`. `onCell` filtruje obdélníkem a oknem `start_md ≤ t < end_md`, přesné okno mapy v kódu.

- [x] **Step 1: Napiš padající testy**

```ts
// travel-legs.test.ts
it('legMaps – tam po mapách, zpět pozpátku', () => {
  const route = [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 2, y: 0 },
  ];
  const plan = {
    key: 'k:there',
    kind: 'market',
    back: false,
    startMilli: 10_000,
    leg: { stages: [2500, 5000, 2500] },
    party,
  };
  expect(legMaps(plan, route)).toEqual([
    { cell: { x: 0, y: 0 }, enter: 10_000, exit: 12_500 },
    { cell: { x: 1, y: 0 }, enter: 12_500, exit: 17_500 },
    { cell: { x: 2, y: 0 }, enter: 17_500, exit: 20_000 },
  ]);
  expect(legMaps({ ...plan, back: true }, route).map((m) => m.cell.x)).toEqual([2, 1, 0]);
  expect(legMaps(plan, route.slice(0, 2))).toEqual([]);
});
// market-trip-travel-leg.test.ts
it('departMarket – odchozí schránka nese nohy tam a zpět', () => {
  const mail = sent.state.outbox!.find((m) => m.body.kind === 'travel-leg')!;
  // tam od departDay × 1000; zpět končí na začátku returnDay; expeditionId = id výpravy
});
it('výprava člunem nohy nepíše', () => {
  /* boats → žádná zpráva travel-leg */
});
// village-mail.test.ts
it('travel-leg jde do registru, ne do schránky', async () => {
  /* in-memory TravelRepository dostal 2 nohy s mapami */
});
// travel-repository.db.test.ts
it('onCell vrací nohu jen v jejím okně, record je idempotentní, prune maže skončené', async () => {});
```

- [x] **Step 2:** testy → FAIL.
- [x] **Step 3: Implementuj** podle Interfaces, `npm run db:generate` (migraci do `bohemia` nepouštět).
- [x] **Step 4:** testy PASS, `npm run test:db`, kontroly.
- [x] **Step 5: Docs** – `docs/code/world.md` (Tempo cest – registr cest: tabulka, port, zápis z odchozí schránky), `docs/code/village-trade.md` (Pošta mezi vsemi – `travel-leg`).
- [x] **Step 6: Commit** `feat(game): registr cest mezi vsemi`.

### Task 6: Zásilky a lidé v registru, úklid registru

**Files:**

- Modify: `packages/game/src/application/shipments.ts` (`sendShipmentLocked` – noha zásilky tam a nosičů zpět; `sendCorvee`, `sendMen` – noha lidí tam a se známými dny i zpět), `protection.ts` (`sendGuardsHome` – noha zpět), `surrender-village.ts` (stráž domů), další místa návratu lidí (`grep -rn "kind: 'away-ends'" packages/game/src/application`), `succession-credits.ts` (vedle `stepCaravans` denně `travel.prune(today × 1000 − 1000)`), deps (`ShipmentDeps`, `ProtectionDeps`, krok světa – `travel?`)
- Test: `application/__tests__/shipments*.test.ts`, `protection*.test.ts`, `succession-credits*.test.ts`

**Interfaces:**

- Consumes: Úloha 4 (`dispatchShipment` → `legs`, `homeMilli`, `routeStages`), Úloha 5 (`TravelLegPlan`, `recordTravelLegs`, `TravelRepository.prune`).
- Produces: nohy `kind: 'shipment'` (klíč `ship:<refId>:there|back`; posádka tam = nosiči + honáci, vozy, dobytek a koně svazku, zpět jen nosiči a vozy) a `kind: 'people'` (klíč `<refId>:<ves>:there|back`; lidé, koně, na kterých jedou). Zpět se zapíše, až je den návratu známý (robota hned, služba se dny hned, ochrana a stráž při propuštění). Čluny nic (Návrh Clauda 8).
- Při provedení (návrh Clauda): klíč nohy lidí zpět nese den návratu – `<refId>:<ves>:back:<den>` – robota vrací lidi ve dvou dnech (zbytek dní prvním) a ochranu téže dohody smí pán poslat znovu; posádka zásilky tam i s lidmi svazku; `sendGuardsHome` bere místo `travelDays` trasu (`route` – mapy a úseky).

- [x] **Step 1: Napiš padající testy** (in-memory `TravelRepository`):
  - `sendShipment – registr dostane nohu tam i zpět nosičů`: klíče `ship:<refId>:there|back`, `maps` = `legMaps` po `routeMaps(odesílatel, cíl)`, konec nohy tam = začátek dne `arrivesDay` nebo dřív, noha zpět končí na začátku dne návratu nosičů, `party.people` zpět = nosiči;
  - `sendCorvee – noha lidí tam a zpět k homeUntil`: noha zpět končí `homeUntil × 1000`;
  - `sendGuardsHome – noha zpět končí v away-ends`: konec = `untilDay × 1000` zprávy `away-ends`;
  - `krok světa – prune smaže skončené nohy`: po kroku dne `today` zůstanou jen nohy s koncem ≥ `today × 1000 − 1000`.
- [x] **Step 2:** → FAIL. **Step 3:** implementuj. **Step 4:** PASS, `npm run test:db`, kontroly.
- [x] **Step 5: Docs** – `docs/code/vassalage.md` (Zásilky, Robota, Ochrana – registr cest), `docs/code/world.md` (úklid registru).
- [x] **Step 6: Commit** `feat(game): zásilky a lidé ve službě v registru cest`.

### Task 7: Stěhování tempem výprav

Až po Úloze 4 plánu cest ke stavbám (syn správce může změnit zlaté otisky).

**Files:**

- Modify: `packages/game/src/domain/village/people/departure.ts` (`travelDays` → `migrationTravel`), `rules/rules-buildings.ts` (pryč `LEAVING.travelDays`), `steward/steward-son.ts` (`stewardDirections`), `application/leave-village.ts` (dny + noha `migration`), `application/settle-steward-departures.ts` (noha syna)
- Test: `people/__tests__/departure*.test.ts`, `steward/__tests__/steward-son*.test.ts`, `application/__tests__/leave-village*.test.ts`

**Interfaces:**

- Consumes: Úloha 0 (`travelMilliDays`, `TRAVEL`), Úloha 5 (`TravelLegPlan`, `recordTravelLegs`), `builtTrail`, `edgeDistanceM`, `villageCentre`.
- Produces: `migrationTravel(state: VillageState, landscape: Landscape, direction: Direction8): { days: number; milli: number }` – hotová stezka tím směrem (`builtTrail`) → `travelMilliDays(trail.lengthM, TRAVEL.roadPace.trodden)`, jinak `travelMilliDays(edgeDistanceM(landscape, villageCentre(state), direction), 1)`; `days = max(1, ⌈milli ÷ 1000⌉)`. `StewardDirection.travelDays` z ní, pořadí směrů beze změny (stezka, pak kratší cesta ke kraji). Noha `kind: 'migration'` – jediná mapa (stará), `startMilli = departedDay × 1000`, úsek `milli`, `next` = mapa ve směru; posádka = osadníci, vozy, dobytek, koně.

- [x] **Step 1: Napiš padající testy**

```ts
it('stěhování po hotové stezce – její délka tempem vyšlapané', () => {
  const milli = travelMilliDays(trail.lengthM, TRAVEL.roadPace.trodden);
  expect(migrationTravel(state, landscape, 'E')).toEqual({
    milli,
    days: Math.max(1, Math.ceil(milli / 1000)),
  });
});
it('stěhování bez stezky – vzdálenost ke kraji tempem louky', () => {
  const milli = travelMilliDays(edgeDistanceM(landscape, villageCentre(state), 'W'), 1);
  expect(migrationTravel(state, landscape, 'W').milli).toBe(milli);
});
it('správce – směry v pořadí jako dřív', () => {
  /* stezka napřed, pak kratší cesta ke kraji */
});
it('leaveVillage – příjezd za dny migrationTravel a noha v registru', async () => {});
```

- [x] **Step 2:** → FAIL. **Step 3:** implementuj. **Step 4:** PASS, kontroly.
- [x] **Step 5: Zlaté otisky** – `nice -n 19 npm run test:slow`; změna jen s řádkem „stěhování tempem výprav (travel.md – Pravidla 2)“, jinak „beze změny“ v těle commitu.
- [x] **Step 6: Docs** – `docs/design/migration.md`: Cesta na novou mapu („1–3 herní dny… každých 400 m den, po stezce 1 den“ přeškrtnout, nově tempo výprav – Martin 5. 12. 2026: „ano, zpomal i zásilky a stěhování“; Návrh Clauda 6), řádky tabulky rozhodnutí (cesta 1–3 dny); věta „Lidé při odchodu ve scéně neodcházejí ke kraji mapy“ upravit až Úloha 10. `docs/code/village-people.md` (stěhování – dny cesty).
- [x] **Step 7: Commit** `feat(game): stěhování tempem výprav`.
- Hotovo (návrh Clauda při provedení): noha `migration` nese v `maps` **dvě mapy** – starou s oknem od začátku dne odchodu za `migrationTravel(…).milli` a sousední mapu ve směru (`neighbourCell`, i když ves syna vznikne na vzdálenějším políčku `sonCellNear`) s prázdným oknem (`enter` = `exit`; úseky `[milli, 0]`) – `onCell` ji nevrátí, `travellersOnCell` z ní dá scéně staré mapy `next` (kam lidé odcházejí). Plán nohy `migrationLegPlan` a posádka `migrationParty` (osadníci, vozy, skot – celé krávy, telata a voli –, koně; stáda jsou poměrná, proto dolů na celé kusy) v `departure.ts`; zápis `recordMigrationLeg` (nový `application/migration-leg.ts` – sídlo domova se načte znovu, sídelní sídlo mohlo právě dostat polohu; odříznutý rod a sídlo v archivu ne), klíč `migration:<nová ves>:there`, domov = stará ves. `StewardDirection` dostal volitelné `milli` – záznam schránky správce bez něj (z doby před tempem výprav) dojede podle dnů a do registru se nezapíše (Návrh Clauda 7); noha syna se zapíše jen při založení vsi (`createVillage`), ne při nalezení podle klíče založení. Web: náhled dnů odchodu `leaveOptions` (`apps/web/lib/departure-view.ts`) volá `migrationTravel` (`travelDays` zmizelo). Docs navíc `docs/design/steward.md` (Kam – „cesta 1 den“ přeškrtnuto) a `docs/code/village-steward.md`, `world.md` (Registr cest – Stěhování). Příklad: dvorec 900 m od kraje 3 dny (dřív 3), po stezce 1 100 m 3 dny (dřív 1), 560 m 2 dny (dřív 2). Zlaté otisky vsí beze změny (`test:slow` v čistém stromě HEAD + úloha: 29 souborů, 75 testů).

### Task 8: API scény – kdo právě jde mapou

**Files:**

- Create: `packages/game/src/application/travellers-on-cell.ts`, `apps/web/lib/travellers.ts` (místo `lib/merchant-caravans.ts`), `apps/web/lib/travellers-view.ts` (místo `merchant-caravans-view.ts`), `apps/web/app/api/travellers/route.ts` (místo `app/api/caravans/route.ts`), `apps/web/hooks/use-travellers.ts` (místo `use-merchant-caravans.ts`)
- Modify: `apps/web/components/game/village-game/use-journey-scene.ts`, `packages/game/src/application/index.ts`
- Test: `application/__tests__/travellers-on-cell.test.ts` (dosavadní `caravans-on-cell.test.ts` zůstává), testy routy a hooku (přejmenovat dosavadní, je-li jaké – `grep -rln "api/caravans\|useMerchantCaravans" apps/web`)

**Interfaces:**

- Consumes: `caravansOnCell` (Úloha 0), `TravelRepository.onCell` (Úloha 5), `TravelParty`, `realTimeOfMilliDay`, `milliDayAt`.
- Produces:

```ts
export interface TravellerOnCell {
  key: string;
  kind: 'caravan' | TravelKind;
  /** Mapa, odkud přichází; null – vychází ze vsi na této mapě (od branky). */
  prev: GridCell | null;
  /** Mapa, kam jde; null – končí ve vsi na této mapě (u branky). */
  next: GridCell | null;
  enterMs: number;
  exitMs: number;
  /** Čeká na kraji mapy (brod) a vstoupí v `enterMs`. */
  waiting: boolean;
  /** Karavana – den ve vsi (`CaravanOnCell.stayMs`). */
  stayMs?: number;
  /** Kdo jde (karavana chybí – kreslí se jako dnes). */
  party?: TravelParty;
  homeVillageId?: string;
  expeditionId?: number;
}
export function travellersOnCell(
  deps: TravellersOnCellDeps,
  cell: GridCell,
  nowMs: number,
): Promise<TravellerOnCell[]>;
export function travellersOnPlayerVillage(
  deps: TravellersOnVillageDeps,
  input: { playerId: string; villageId: string; nowMs: number },
): Promise<TravellerOnCell[]>;
```

`prev` / `next` nohy registru = sousední mapy v `maps`; okno s `detour` se vynechá (obchází mapu); hodiny světa jako karavany (ne posun času hráče). `GET /api/travellers?village=<id>` → `{ travellers }`, jen vlastní ves (jako dnes karavany).

- [x] **Step 1: Napiš padající testy** – `karavana i výprava registru na téže mapě`, `noha mimo okno ani objetá mapa nejsou`, `čeká u brodu – waiting do enterMs`, `výprava končící u nás – next null`, `cizí ves a odříznutý rod – prázdno`.
- [x] **Step 2:** → FAIL. **Step 3:** implementuj; web přepne hook a scénu karavan na `travellers` (kreslí zatím jen `kind: 'caravan'`, ostatní přidá Úloha 10); `/api/caravans` a staré soubory smaž.
- [x] **Step 4:** PASS, kontroly.
- [x] **Step 5: Docs** – `docs/code/web-ui.md` (Route `/api/travellers`), `docs/code/scene-village.md` (Karavany kupců ve scéně → zdroj `travellersOnCell`).
- [x] **Step 6: Commit** `feat(web): kdo právě jde mapou – jedno API pro karavany a cesty mezi vsemi`.
- Hotovo (návrh Clauda při provedení): `caravansOnPlayerVillage` a `CaravansOnVillageDeps` zmizely – nahradil je `travellersOnPlayerVillage` (`caravansOnCell` zůstává); nohy registru jdou za karavanami podle klíče; `prev` / `next` jsou sousední mapy nohy i vedle objeté mapy (objetá mapa je pak `prev` / `next`). Scéna zatím dostane jen karavany přes `sceneCaravansOf` (`lib/travellers-view.ts`) – `LandscapeScene.setMerchantCaravans` a `scene/merchant-caravans.ts` beze změny (přepne Úloha 10). Testy routy ani hooku dřív nebyly – nové `lib/__tests__/travellers-view.test.ts` a `hooks/__tests__/use-travellers.behavior.test.tsx`; pomocník testů karavan `__tests__/caravan-on-map.ts` (`caravanOnMiddleMap`) vytažený z `caravans-on-cell.test.ts`. Pro Úlohu 7: `next` nohy bere `travellersOnCell` ze sousední mapy v `maps` – noha stěhování s jedinou mapou by měla `next` null, mapu ve směru tedy musí nést `maps` (nebo doplnit API).

### Task 9: Vlastní výpravy ve scéně v čase výpočtu

**Files:**

- Modify: `apps/web/lib/caravan-view.ts` (`sceneExpeditions`), `apps/web/lib/village-view-scene-types.ts` (`SceneExpedition`), `apps/web/lib/scene/caravan.ts` (`caravanTimeline` → `expeditionTimeline`; pryč `CARAVAN_SPEED_M_S`, `caravanSpeed`), volající `lib/scene/villager-plan-events.ts`, `activity-memory.ts`, `village-carts.ts`, `caravan-cattle.ts`, `villager-roster.ts` (čte-li `progress` / `onMap`)
- Test: `apps/web/lib/__tests__/caravan-view.test.ts`, `apps/web/lib/scene/__tests__/caravan*.test.ts`, `village-carts*.test.ts`

**Interfaces:**

- Consumes: `TradeExpedition.homeMilli` (Úlohy 2, 4), `villageCrossingMilliDays`, `villageTravelFacts` (Úloha 1).
- Produces:
  - `SceneExpedition.out: { fromMilli: number; toMilli: number }`, `SceneExpedition.back: { fromMilli: number; toMilli: number }` – okna na domovské mapě v tisícinách herního dne: ven od začátku dne odchodu po `homeMilli`, domů `homeMilli` před začátkem `returnDay` (zásilka: `startedDay + days`); bez `homeMilli` polovina `villageCrossingMilliDays(villageTravelFacts(state))`. `progress`, `rate`, `startDay`, `onMap` zmizí, nečte-li je nikdo jiný. Výprava člunem okna nemá (kreslí `sceneBoats`). Zbytky starých cest (nákup u souseda `purchase`, kování `iron`, obchod bez `kind`) – vyrábí-li je jádro ještě (`grep -rn "purchaseTravelers\|ironTrip" packages/game/src/domain`), dostanou okna týmž výpočtem ze svých dnů.
  - `expeditionTimeline(e: Pick<SceneExpedition, 'out' | 'back'>, msOf: (milliDay: number) => number, trailM: number, columns: { out: number; back: number }): CaravanTimeline` – rychlost každé cesty = (stezka + zástup) ÷ délka okna; `msOf` = převod herního času na skutečný s hodinami vsi (týž, ze kterého dnes vzniká `DayWindow`).

- [x] **Step 1: Napiš padající testy**

```ts
it('expeditionTimeline – čelo vyjde ze dvorce na začátku dne odchodu, za krajem je v čase homeMilli', () => {
  const t = expeditionTimeline(
    {
      out: { fromMilli: 101_000, toMilli: 103_582 },
      back: { fromMilli: 110_418, toMilli: 113_000 },
    },
    msOf,
    900,
    { out: 20, back: 20 },
  );
  expect([t.startMs, t.outEndMs, t.endMs]).toEqual([msOf(101_000), msOf(103_582), msOf(113_000)]);
});
it('výprava bez homeMilli – okno z dnešní stezky', () => {
  expect(sceneExpeditions(state)[0]!.out.toMilli - sceneExpeditions(state)[0]!.out.fromMilli).toBe(
    Math.round(villageCrossingMilliDays(villageTravelFacts(state)) / 2),
  );
});
it('stezka vylepšená během cesty – okno se nehne', () => {
  /* homeMilli uložené, stav s vozovou stezkou → stejné okno */
});
```

- [x] **Step 2:** → FAIL. **Step 3:** implementuj, volající přepni. **Step 4:** PASS, kontroly, `npm run test:e2e`.
- [x] **Step 5: Docs** – `docs/code/scene-village.md` (karavana vlastní výpravy – okna z výpočtu místo 1,2 / 0,85 m/s), `docs/design/markets.md` jen pokud popisuje scénu výpravy.
- [x] **Step 6: Commit** `feat(web): vlastní výprava ve scéně v čase výpočtu`.
- Hotovo (návrh Clauda při provedení): `SceneExpedition.out` / `back` jsou `ExpeditionWindow { fromMilli, toMilli }`; `progress`, `rate`, `startDay`, `onMap` i `day` zmizely (nečetl je nikdo jiný), `caravanTimeline`, `caravanSpeed` a `CARAVAN_SPEED_M_S` také. `CaravanTimeline.speed` je `{ out, back }`. Volající nemají `msOf` – berou okno dne odchodu (`expeditionStartDay`) jako dřív a `expeditionTimelineIn(e, window, …)` z něj udělá `milliDayClock` (herní den má stálou délku – funguje i s pevným oknem ukázek a testů); klíč karavany `caravanKey` (id + `out.fromMilli`) přesunut z `activity-memory.ts` do `caravan.ts`. **Výprava člunem okna má** (týž výpočet) – karavana je prázdná (nosiči 0, bez vozů, dobytek do člunu nejde – boats.md 6), volající tak okna nemusí hlídat. Zbytky starých cest (obchod bez `kind`, nákup `purchase`, kování `iron` – jádro je už nevysílá) dostanou okna ze svých dní s polovinou dnešního přejezdu mapy, nejvýš polovinou cesty; běžící jízda se u hotové skupiny nepřehoupne za konec (`round` omezený). Ukázka `/dev/landscape` – Karavana: okna 0–0,45 a 0,55–1 dne ukázky. Testy plánu v `lib/__tests__/caravan-view.test.ts` (nový) a `scene/__tests__/caravan.test.ts`; `no-sprint.test.ts` – karavana výpravy už nejde chůzí 1,2 m/s, ale tempem z oken (klip chůze dál nejvýš 1,3 – test v `caravan.test.ts` s oknem ≈ 7 m/s). Docs: `scene-village.md` (nová sekce Vlastní výprava ve scéně – okna z výpočtu), `village-trade.md` (karavana), `trade.md` (Ve scéně – karavana, změna 6. 12.); markets.md scénu výpravy nepopisuje.

### Task 10: Cizí cesty ve scéně

**Files:**

- Create: `apps/web/lib/scene/travellers.ts` (z `merchant-caravans.ts` – karavany beze změny vzhledu, ostatní druhy nově)
- Modify: `packages/game/src/domain/war/patrol-path.ts` (`travelMapPath`, `caravanMapPath` ho volá), `apps/web/lib/scene/army-renderer.ts`, `scene-war.ts`, `landscape-scene.ts`, `caravan-cattle.ts` (vstup stáda z počtů, ne jen ze `SceneExpedition`)
- Test: `packages/game/src/domain/war/__tests__/patrol-path.test.ts`, `apps/web/lib/scene/__tests__/travellers.test.ts` (z `merchant-caravans.test.ts`)

**Interfaces:**

- Consumes: `TravellerOnCell` (Úloha 8), `SceneExpedition` (Úloha 9).
- Produces:
  - `travelMapPath(landscape: Landscape | null, cell: GridCell, from: Pos | GridCell, to: Pos | GridCell): Pos[]` – konec `Pos` (branka vsi na mapě) = úsek stezky od strany k obejití vsi a odtud k brance; dva `GridCell` = `caravanMapPath`; bez krajiny nebo stezky `straightMapPath`.
  - `sceneTravellers(list: readonly TravellerOnCell[], landscape: Landscape | null, cell: GridCell, gate: Pos, own: ReadonlySet<number>): SceneTraveller[]` – cesta po mapě `travelMapPath` (`prev`/`next` null → `gate`); vynechá nohy vlastní vsi, jejichž `expeditionId` kreslí karavana vlastní výpravy (`own` = id `SceneExpedition`); čelo na podílu (teď − `enterMs`) ÷ (`exitMs` − `enterMs`) délky osy, čekající stojí na kraji. Postavy: lidé (`party.people`, figury jako pomocníci karavany), vozy (`party.carts`, CartRenderer), dobytek (`party.cattle`, stádo jako `caravan-cattle.ts`); vedené koně kreslí, jen umí-li to vlastní karavana – jinak zapsat do docs/code jako nedodělek.

- [x] **Step 1: Napiš padající testy** – `travelMapPath – od branky po stezce ke straně`, `cizí výprava k nám – čelo na podílu okna od kraje k brance`, `naše výprava v seznamu – nekreslí se dvakrát`, `čeká u brodu – stojí na kraji`, `karavana – vzhled jako dřív` (dosavadní testy karavan beze změny).
- [x] **Step 2:** → FAIL. **Step 3:** implementuj (kreslí se jen při změně – pohyb nastaví `needsRender` jako karavany). **Step 4:** PASS, kontroly, `npm run test:e2e`.
- [x] **Step 5: Docs** – `docs/code/scene-village.md` (Cesty mezi vsemi ve scéně), `docs/design/migration.md` (lidé při odchodu odcházejí ve scéně ke kraji mapy), `docs/design/travel.md` Pravidla 4 – odkaz na sekci kódu.
- [x] **Step 6: Commit** `feat(web): cesty mezi vsemi ve scéně`.
- Hotovo (návrh Clauda při provedení): `travelMapPath` je obecná funkce a `caravanMapPath` ji volá (dvě mapy – výsledek beze změny); konec u branky = osa stezky, která začíná na straně k sousední mapě, do vrcholu nejblíž branky a odtud rovně k brance (u stezky kostry to je místo obejití vsi, u prémiové osy bod osy u vsi). `merchant-caravans.ts` → `scene/travellers.ts` (`sceneTravellers`, `travellerHead`, `travellerCartPlans`, `travellerFigures`, `TravellerColumn`; `merchantStopS`, `MERCHANT_*` zůstávají), `setMerchantCaravans` → `setTravellers` (LandscapeScene, SceneWarView, ArmyRenderer), `sceneCaravansOf` zmizelo. **Odchylky:** `own` je `OwnTravels { villageId, expeditions }` – id výpravy samo nestačí (cizí ves může mít výpravu s týmž číslem), proto i ves scény; vlastní **zásilka** nemá v noze `expeditionId` (klíč `ship:<refId>`), kreslí ji ale karavana vsi (výprava `shipment` v `trade.expeditions`) – vynechá se podle druhu. `gate` je `Pos | null` (branka `ExpeditionYard.gate` z plánu postav; dokud není, střed mapy) a `LandscapeScene.applyTravellers` přepočte cesty i při jiné brance (`onCrew`) a jiných výpravách vsi (`setVillage`). **Dobytek cest kreslí army-renderer krávou** (`ArmyAnimal`, jako odehnané stádo války) – `caravan-cattle.ts` se nemění (stádo vsi v livestock.ts je vázané na `SceneExpedition` a okna dne vsi). Vozy cest jsou dvoukoláky (noha druh vozu nenese). Vedené koně se nekreslí (neumí to ani vlastní karavana) – nedodělek v `scene-village.md` (Cesty mezi vsemi ve scéně). Testy: `patrol-path.test.ts` (2 nové), `scene/__tests__/travellers.test.ts` (z `merchant-caravans.test.ts`, 5 nových: k nám, od nás ke kraji, naše výprava a zásilka, brod, bez posádky); `travellers-view.test.ts` bez testu `sceneCaravansOf`. Docs navíc `web-ui.md` (Kdo jde mapou vsi).

### Task 11: Popis světa, dokumenty a úklid

**Files:**

- Modify: `packages/game/src/domain/world/travel-tempo.ts` (`typicalTravelDays`), `domain/world/description/routes.ts`, `describe.ts`, `rules-description.ts`, `docs/design/travel.md`, `docs/design/world-description.md` (zmínka o dnech cesty), `docs/code/world.md`
- Test: `domain/world/description/__tests__/*.test.ts`, `domain/world/__tests__/travel-tempo.test.ts`

**Interfaces:**

- Produces: `typicalTravelDays(maps: number): number` = `travelLegDays({ stages: travelStages(Array(maps + 1).fill(TRAVEL_MAP_MILLI_DAYS)) })`, pro 0 map 0 – dny cesty v popisu světa místo `mapy × MARKET.daysPerCell`.

- [ ] **Step 1: Napiš padající test** – `typicalTravelDays(1)` = ⌈`TRAVEL_MAP_MILLI_DAYS` ÷ 1000⌉, `typicalTravelDays(3)` = ⌈3 × `TRAVEL_MAP_MILLI_DAYS` ÷ 1000⌉ (± zaokrouhlení polovin – spočti z `travelStages`); popis „… dní cesty“ z ní.
- [ ] **Step 2:** → FAIL. **Step 3:** implementuj, přepiš texty popisu v testech. **Step 4:** PASS, kontroly.
- [ ] **Step 5: Úklid** – `grep -rn "daysPerCell\|dayTripCells\|travelDaysPerCell\|sameCellTripDays\|LEAVING.travelDays\|caravanTimeline\|CARAVAN_SPEED_M_S" packages apps docs --include='*.ts' --include='*.tsx' --include='*.md'`: kromě `messengerDays` (Otázka 2) nic; v `docs/code` jen historie.
- [ ] **Step 6: Docs** – `docs/design/travel.md`: Stav „implementováno (plán 2026-12-05-travel-tempo)“, sekce „Rozhodnutí plánu (návrh Clauda)“ s body Návrhu Clauda 1–10 tohoto plánu a odpověďmi na Otázky (s datem), odkaz na „Dopad (měření)“; `docs/code/world.md` – Tempo cest kompletně. `npm run check:docs`.
- [x] **Step 7: Commit** `docs(travel): tempo cest mezi vsemi – rozhodnutí plánu a popis světa`.
- Hotovo: `typicalTravelDays` (`travel-tempo.ts`), `routes.ts` a `describe.ts` z ní, `MARKET.daysPerCell` pryč (zůstává `MERCHANTS.daysPerCell` pro generátor krajiny – Otázka 1); docs `travel.md`, `world-description.md`, `docs/code/world.md`.

### Task 12 (jen po Otázce 2 „ano“): Poslové a propuštěný zajatec tempem výprav

**Files:** `trade/craft-orders.ts`, `livestock/smith-visit.ts`, `people/kin-match.ts` (`messengerDays` → `travelLegDays({ stages: marketTargetStages(state, cíl) })`), `trade/market-trip.ts` + `rules/rules-market.ts` (pryč `messengerDays`, `MARKET.daysPerCell`, `dayTripCells`), `application/prisoners.ts` (`travelDays` → `travelLegDays({ stages: await routeStages(deps, { from: věznitel, to: domov, targetVillageId: domov, home: věznitel.state }) })`), testy a `docs/design/markets.md` (Rozhodnutí plánu 3 – dotazy), `docs/design/war.md` nebo kde je „2 dny na mapu“ zajatce (`grep -rn "zajat" docs/design | grep -i "dn"`).

- [x] **Step 1:** padající testy `dotaz na kováře dojde za dny tempa výprav ÷ 2 (posel běží)`, `propuštěný zajatec domů za dny tempa výprav`. **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS, kontroly, `nice -n 19 npm run test:slow` (zlaté otisky jako Úloha 2, krok 6). **Step 5:** docs. **Step 6:** commit `feat(game): posel běží, zajatec domů tempem výprav`.
- Hotovo (s úpravou podle Otázky 2 – posel běží): `TRAVEL.messengerSpeedup` = 2 (`rules-travel.ts`), `messengerLegDays(leg)` (`travel-tempo.ts` – tisíciny úseků ÷ 2 nahoru na celé dny, nejméně 1, bez čekání u brodu a objížděk – posel jde jen po úsecích jako dřív); `messengerDays(state, target)` (`market-trip.ts`) = `messengerLegDays` úseků `marketTargetStages` – kovář a partner přes `nearbyLeg`, zakázka k vsi z okolí přes `nearbyLeg`, kupující mimo okolí jako sousední mapa. `MARKET.dayTripCells` pryč, `MARKET.daysPerCell` zůstává jen pro popis světa (Úloha 11). Zajatec: `travelDays` v `application/prisoners.ts` = `travelLegDays` úseků `shipmentStages` (`placeOf` – místní mřížka odříznutého rodu bez dotazu, zaniklé sídlo počátek mřížky), `PrisonerDeps extends RouteMapDeps` – `caravans` předá web (`lib/prisoners.ts`) i `acceptanceDeps` (výkupné, mír). Nohy posla ani zajatce se do registru cest nezapisují (scéna je neukáže – mimo plán). Dny přes typické mapy: posel k sousedovi 0 → 3, přes 3 mapy 2 → 8; zajatec k sousedovi 2 → 6, přes 3 mapy 6 → 16. Zlaté otisky vsi beze změny (fixture bez okolí – posla nepošle; `test:slow` 29 souborů prošlo).

### Task 13 (jen po Otázce 3 „ano“): Jídlo na cestu lidí ve službě

**Files:** `types/types-people.ts` (`PersonAway.atHostFrom?: number`, `atHostUntil?: number`), `people/people.ts` (`foodNeedPerDay` – `labor`, `service`, `protection`: jí doma mimo dny `atHostFrom` … `atHostUntil` − 1), `domain/vassalage/guests.ts` (`sendAway` zapíše oba dny), místa propuštění (`grep -rn "kind: 'away-ends'" packages/game/src/application` – `atHostUntil` = den propuštění), testy, `docs/design/vassalage.md` (Svolání – Cesta a jídlo: implementováno), `docs/code/vassalage.md`.

- [x] **Step 1:** padající test `člověk na robotě jí doma ve dnech cesty, u pána ne` (foodNeedPerDay před `atHostFrom` > 0, mezi 0, po `atHostUntil` > 0). **Step 2:** FAIL. **Step 3:** implementuj (bez převodu – nepřítomnost uložená dřív nejí jako dnes). **Step 4:** PASS, kontroly, `nice -n 19 npm run test:slow`. **Step 5:** docs. **Step 6:** commit `feat(game): lidé ve službě jedí na cestě z domova`.
- Hotovo (návrh Clauda při provedení): `onTheRoad` (`people.ts`, soukromá) – jí doma, je-li den před `atHostFrom` nebo od `atHostUntil`; bez `atHostFrom` jako dřív. Oba dny zapíše volající do `away` pro `sendAway`: `dispatchCorvee` (`day + travelDays`, `untilDay` hosta) a `sendMenLocked` (`arrivesDay`; služba `guestUntil`, ochrana bez konce). Ochraně dá konec `endAway(…, leftHostDay)` z `away-ends` (`awayEnds` v `inbox.ts` předá den události = den propuštění; je-li ves domova už dopočítaná dál, připadne událost na první nespočítaný den – dřívější dny už jedly jako u pána); výprava a tažení bez `atHostFrom` nic nedostanou. Kdo je propuštěn dřív, než k pánovi došel, jí doma celou cestu (`atHostUntil` < `atHostFrom`). Docs: `travel.md` (Rozhodnutí, Pravidla 2), `vassalage.md` (Svolání – Cesta a jídlo, Lidé a robota), `docs/code/vassalage.md` (Lidé a robota – Jídlo na cestu), `village-core.md` (Nepřítomní a hosté – Doma). Příklad: robota k pánovi na sousední mapě (typické úseky 2 × 2 582 tisícin – 6 dní tam, 6 zpět), 70 člověkodní = 3 lidé × 12 dní cesty × 180 kg ÷ 365 ≈ 17,8 kg jídla z domova (dřív 0); ochrana tamtéž 6 dní tam a po propuštění 6 dní zpět.

### Task 14 (jen po Otázce 4 „ano“): Sníh na cestách mezi vsemi

**Odpověď na Otázku 4** (Martin 7. 12. 2026): „Ano“ – všechny cesty mezi vsemi včetně karavan kupců, poslů a propuštěných zajatců.

**Files:** `domain/world/rules-travel.ts` (`TRAVEL.snowPace = WAR.snowPace` – 0,75, jedno číslo), `travel-tempo.ts` (`travelWindows` a `travelLegMilliDays` dostanou volitelný kalendář: úsek, který na mapu vstoupí v zimě – zima jako u vojska, `grep -n "snowPace" packages/game/src/domain/war` – trvá ÷ `TRAVEL.snowPace`), volající z Úloh 2, 4, 7, testy, `docs/design/travel.md`.

- [x] **Step 1:** padající test `úsek vstupující na mapu v zimě trvá ÷ 0,75` (`travelWindows` úseku 4000 se vstupem v lednu → `exit − enter` = `Math.round(4000 / 0.75)`). **Step 2–4:** FAIL → implementuj → PASS, kontroly, `test:slow`. **Step 5:** commit `feat(game): sníh zpomalí cesty mezi vsemi`.
- [x] **Step 2–5:** hotovo – commit `feat(game): sníh zpomalí cesty mezi vsemi`.
- Hotovo (návrh Clauda při provedení): `TRAVEL.snowPace = WAR.snowPace`; zima = `isMarchWinter` dne vstupu na mapu (`isTravelSnow`). Noha nese příznaky `TravelLeg.snow?` (indexy úseků vstoupených sněhem): `snowLeg(leg, startMilli)` od začátku (vstup po čekání u brodu, objetá mapa celá sněhem), `snowLegEndingAt(leg, endMilli)` od konce pro nohy zpět v registru (`returnLegPlan`; úsek sněhem, vstoupila-li by bez sněhu v zimě – na hraně zimy začne nejvýš o čtvrtinu úseku dřív); `outboundLegPlan` počítá `snowLeg` od dne odchodu – obojí příznaky přepočítá, nic se nezdvojí. `travelLegMilliDays` / `travelLegDays` / `messengerLegDays` dostaly volitelný `startMilli` (kalendář), `travelWindows` čte příznaky, `legFloodWaits` počítá den průchodu se sněhem a `tripLeg` vrací nohu s čekáním i sněhem. Volající: výprava na trh (`landTripDays` – volba dopravy `TransportTrip.departDay`, odhad vesničanů, `checkMarketTrip`), přehled trhu (odjezd zítra), kovář souseda, posel (`messengerDays(…, startDay)`), zásilky (`shipmentDays(stages, startDay)`, `boatShipmentDays(…, startDay)`), robota (`CorveeInput.returnDays` – zpět od konce u pána; `corveeGuests` bere `atHostUntil`), služba (zpět `returnLegDays` od konce služby), ochrana a stráž (domů `returnLegDays` od propuštění), propuštěný zajatec, stěhování (`migrationTravel(…, departDay)` – `milli` bez sněhu, `days` se sněhem; `stewardDirections(…, day)`, web `leaveOptions`). Karavany kupců: krok přičte přejezd mapy podle vjezdu (`mapMilliDaysAt`), cestu za hranicí mapu po mapě (`caravanOutsideMilliDays`), odhad jídla také; scéna (`caravanPlaceAt`) dopředu týmž výpočtem, zpět `mapEnterBefore` / `caravanOutsideStart`. Vlastní výprava ve scéně – domovská mapa ven `mapMilliDaysAt`, domů `mapEnterBefore` (`homeWindows`). Beze sněhu: čluny, mez dopravy dávek (práce listopadu), popis světa, plán trasy karavany. Příklad: výprava k sousedovi (typické úseky) v červenci 6 dní tam a 6 zpět, v lednu 7 a 7; zásilka z 25. 11. tam 6 dní, zpět od 1. 12. sněhem 7; karavana přes typickou mapu ≈ 5,2 dne, v zimě ≈ 6,9. Testy: `travel-tempo.test.ts` (sníh – 8), `route.test.ts` (cesta za hranicí sněhem), `shipment.test.ts`, `departure.test.ts`; `step-caravans.test.ts` – model příjezdů, jídla a `busyWorld` se sněhem (svět testů začíná 1. 1.). Ostatní testy ve světě od 1. 1. (zima) mají nová čísla dnů, nebo den testu v létě (zásilky, zajatci, dávky a robota, karavany na mapě, mor karavan, čluny a hlídky zásilek, vesničané – keramika z 29. 11. se sněhem nevyplatí). Otisky: `caravans-years` – sníh posunul karavany a u brodu T za povodně seedu 245 už žádná nečekala; seed počasí T 192 (povodeň 9.–11. 7. 523 zdrží jednu karavanu o 2 dny, 18.–20. 7. 524 ji pustí most); příjezdy kupců T 29 → 31, S 37 → 38, mýta 16 + 12 + 1 → 17 + 14 zaplacených, mince na konci T 535 → 580, S 112 → 116, svět 647 → 696 (T i s jiným počasím). `market-merchants-years` – model výprav S se sněhem (`landTripDays` podle dne odjezdu; v zimě 7 dní tam i zpět, jinak 6), výprav 9 → 10 (v roce 526 karavana 8. 1., výprava z 31. 12. 525 ji stihne). Zlaté otisky vsí beze změny (`village-golden-long`, `summer-slaughter-golden`, `simulate-slow`, `market-neighbours/slaves/gold-years`, `boats-years`, vinice, sarančata, nákazy). Kontroly: typecheck, lint, format:check, check:docs, `npm run test` (timeouty pod zátěží samostatně prošly), `test:slow` (29 souborů – `steward-slow` a pásma kostry pod zátěží samostatně), e2e `market.spec.ts` a `caravan-panel.spec.ts` (5 testů).
