# Ves – mosty

Mapa kódu – podrobnosti k mechanice. Pravidla a rozhodnutí: `docs/design/bridges.md`, plán `docs/superpowers/plans/2026-12-04-bridges-toll-caravans.md` (úlohy 8–17; hotové úlohy 8 – čísla a stav, 9 – umístění, 10 – stavba, 11 – most v síti a 12 – povodeň).

## Čísla a stav

- **Čísla** jen v `domain/village/rules/rules-bridges.ts`: `WOODEN_BRIDGE` (1 kláda a 8 čd na metr, šířka 4 m, rozebrání 1 čd/m, `lifeYears` 15 a `repairShare` 0,5 – čísla drží `ABANDONMENT.fallYears.bridge` a `STRUCTURE_REPAIR.share.bridge`), `STONE_BRIDGE` (10 m³ zdiva 1 kláda a 4 čd skruže na metr), `BRIDGE_FLOOD` (povodeň strhne dřevěný 1/6, kamenný 1/100), `BRIDGE_DISCOVERY` (druh mostu → novinka `woodenBridge` / `stoneBridge`, rok řídí `knowsDiscovery`), `bridgeLengthM`, `bridgeCost(kind, lengthM)`, `stoneBridgeManDaysPerM()` (zdění, opracování, základy a malta jako kostel – `CHURCH.work`, `LIME`, `MORTAR`; test hlídá 8–12× práce dřevěného).
- **Stav vsi** (`types/types-bridges.ts`, `types/types-state.ts`): `VillageState.bridges?: Bridge[]` (`kind`, `ends`, `builtDay`, `wear?`, `goneDay?`, `gone?` – zaniklý most zůstává se `goneDay`). Volitelné, převod stavu netřeba; kodek (`packages/db`) je obecný JSON.
- **Stavba:** `ConstructionKind` / `BuildKind` `'bridge'`, `Construction.bridge?: BridgeSite` (druh a konce). `BUILD_COSTS.bridge` nese jen jeden metr dřevěného mostu – skutečnou cenu podle délky a druhu počítá `bridgeCost`.

## Umístění

- **Osa a konce** (`domain/village/placement/placement-bridge.ts`, Rozhodnutí plánu 12): `bridgeSpanAt(landscape, x, z, turnDeg)` – klik na vodu, osa kolmo k toku v místě kliku (směr proudu nejbližšího toku), natočená o `turnDeg` (nejvýš ± `BRIDGE_TURN_MAX_DEG` 15°, víc se ořízne), konce na prvním suchém bodu obou břehů (vzorky po 0,5 m, u břehu půlením, na cm), první konec na levém břehu. Vrací `BridgeSpan` (`ends`, `lengthM` = `bridgeLengthM`, `over` `'stream' | 'river'`); klik mimo vodní tok, neplatný vstup nebo osa, která vyjde z mapy dřív než na břeh → null.
- **Toky zvlášť:** `watercourses(landscape)` (`landscape/stream-geometry.ts`) – potok, přítok potoka a každá řeka (kostry, prémie, ramena nivy) jako samostatná osa v pořadí `watersCenterline` (voda = nejbližší okraj vody ze všech, stejně jako pěšiny). Podle indexu toku se pozná soutok.
- **Kontrola** `checkBridgePlacement(landscape, village, span)` → `SacredPlacementCheck` (cena překážek jako u mola): null – `BRIDGE_ONLY_OVER_WATER`; pod osou (vzorky od konce ke konci) žádná voda – totéž; víc souvislých úseků vody nebo víc toků (soutok, tok dvakrát) – `BRIDGE_TWO_STREAMS`; za koncem mostu do kroku mřížky svahu (≈ 3,75 m, opěra – návrh Clauda) žádný bod se sklonem do `CLIMB_SLOPE` mimo vodu a tůňky mokřadu – `BRIDGE_STEEP_BANK` (místo problému = konec). Pak pás mostu (`bridgeFootprint`) přes `checkFootprintFree` s `FIELD_LAND` (stavby, molo, opevnění, jiný most), skalní výchoz a posvátné místo, vyklízení stromů a dílů polí jako u mola.
- **Půdorys** `bridges/bridge-footprint.ts`: `bridgeFootprint(ends)` – obdélník od konce ke konci široký `WOODEN_BRIDGE.widthM`; `bridgeFootprintsOf(village)` – stojící mosty (bez `goneDay`) a rozestavěné (`constructions[].bridge`). `PlacementVillage.bridges?` a `constructions[].bridge?` – `checkFootprintFree` odmítne každou stavbu přes most (`OVERLAPS_BRIDGE` „Překrývá se s mostem.“), i molo. Ves bez mostu beze změny.
- **Determinismus:** `placement-bridge.ts` a `bridge-footprint.ts` jsou v deterministické vrstvě `eslint.config.mjs` (náhled u kurzoru počítá i prohlížeč, konce se ukládají do stavu); `bridgeLengthM` počítá přes `length2`.
- **Délky** (test `placement/__tests__/placement-bridge.test.ts` na skutečných krajinách): potok průměrné krajiny ≈ 15–28 m (voda ≈ 13–60 m široká, tůně), přítok potoka i pod 10 m, řeka kostry a prémie 32–46 m.

## Stavba

- **Zahájení** (`buildings/build-intent.ts` – `BridgeIntent { bridge, x, z, turnDeg }`, `buildBridge`): napřed novinka (`bridgeYearReason` – „Zatím neznámé“), pak klády předem (`buildAffordability` s `bridgeCosts(site)` – cena podle délky; bez klád důvod jako u mola), `bridgeSpanAt` z kliku a natočení (klient konce neposílá), `checkBridgePlacement`, nakonec `startBridge` (`core/actions.ts`). Kamenný most zatím odmítne `STONE_BRIDGE_NOT_BUILDABLE` (Úloha 14).
- **Cena a práce** (`bridges/bridge.ts`): `bridgeCosts`, `bridgeBuildLabor` (8 čd na metr bez kácení klád – kácení z plánu dřeva se přičte jako u mola, `bridgeLaborManDays`), `planBridgeWood` / `planBridgeWoodFrom` (klády z hromady, zbytek nejbližší dospělé stromy ke středu mostu). Práce vsi jde na staveniště (`LaborTarget` `site` – jako molo, zvláštní `LaborActivity` není).
- **Stav:** rozestavěný most je jen `Construction.bridge` (`BridgeSite`, nikoho nepřevede, `bridgeFootprintsOf` ho počítá do půdorysů); `finishBridge` při dostavění přidá `Bridge` do `VillageState.bridges` (id = id stavby), kronika `construction-finished` s `bridge`. `villageBridges` (všechny včetně zaniklých), `standingBridges` (bez `goneDay`).
- **Zrušení** (`cancel-construction.ts`): `bridge` je rušitelná stavba; nespotřebované klády se vrátí na hromadu jako u ostatních staveb, odvedená práce propadá.
- **Strhnout** (`buildings/demolition.ts`, `UsableRef` `'bridge'`): hotový most se strhne rovnou, bez opuštění (opustit nejde – `BRIDGE_STAYS`); bourání stojí `WOODEN_BRIDGE.teardownManDaysPerM` na metr, klády se nevrací; po dokončení zůstane `Bridge` se `goneDay` a `gone: 'torn'`, kronika `structure-demolished` bez klád. Do dokončení stojí a slouží.
- **Souhrn vsi** (`core/digest.ts`, `trade/trail-crossing.ts` – `trailFordsBridged`): `caravanFacts.fordBridges` je true, když každý brod osy hotové stezky (`Road.ground.fords`) leží v půdorysu stojícího mostu (řeka i potok – Martin 22. 12. 2026); bez brodů, bez mostu nebo se zaniklým mostem false. Most se po ose stezky objeví až s Úlohou 11 (síť přes most).
- **Vstupní bod:** use-case `application/place-bridge.ts` (`placeBridge`, právo `placeBridge: 'build'`), server action `placeBridge` (`apps/web/app/game/actions/village.ts`, `placeBridgeForPlayer` v `lib/village.ts`, vstup `parsePlaceBridgeInput`); Strhnout jde přes `demolishStructure` se strukturou `'bridge'`.
- **Testy:** `bridges/__tests__/bridge-build.test.ts` (novinka, cena, překryv, dokončení, zrušení, stržení, `trailFordsBridged`), `application/__tests__/place-bridge.test.ts`.

## Most v síti

Rozhodnutí plánu 14 – podrobnosti v `village-roads.md` – Most v síti.

- **Stojící mosty** (`paths/village.ts` – `villagePathBridges`: `VillageState.bridges` bez `goneDay`, jen konce) jdou do `PathVillage.bridges` (`pathVillageOf`); rozestavěný most (`Construction.bridge`) ani stržený nepřevede. Ves bez mostu údaj nemá – síť, klíče a zlaté otisky beze změny.
- **Pás mostu** (`paths/bridge-terrain.ts` – `withBridges`, příznak `PATH_BRIDGE` v `terrain.ts`): chůze jako vozová cesta (`BRIDGE_WALK_COST` = 1 / `ROAD_WALK.speed.wagon`), vůz `CART_SPEED.road.wagon` (`cartGrid`), vozová cesta přes most bez zemních prací (`wagon-route.ts` – bod mostu jako brod); voda vedle pásu zůstává neprůchodná.
- **Testy:** `paths/__tests__/bridge-network.test.ts` (řeka kostry bez brodu – chůze, chůze rovně, vůz, vozová cesta; jen stojící most; ves bez mostu beze změny).

## Povodeň

Rozhodnutí plánu 15 a 18 (bridges.md – Povodeň; Martin 4. 12. 2026 na „dřevěný 1 ku 6, kamenný 1 ku 100“: „Ano“). Zavřené brody ve vsi podrobně v `village-disasters.md` – Povodeň (Zavřené brody ve vsi).

- **Most strhne povodeň** (`disasters/flood.ts` – `floodBridges`, volá ho `floodDay`): při každé povodni kraje (i malé) jeden los na stojící most podle id z proudu `'flood-bridge:' + den` ze seedu počasí vsi (ves jen s vynucenou vodou ze seedu vsi) – dřevěný padne s šancí `BRIDGE_FLOOD.wood`, kamenný `BRIDGE_FLOOD.stone`. Stržený zůstane v `VillageState.bridges` se `goneDay` a `gone: 'flood'`, kronika `bridge-lost` (`bridgeId`, `bridge` – druh, `cause`; text „Povodeň strhla dřevěný most.“ v `village-view-chronicle.ts` – `bridgeLostText`). Rozestavěné stržení spadlého mostu zmizí s ním (návrh Clauda – není co strhnout). Ves v ochraně prvních 5 let most neztratí (vynucená voda ochranu přebije jako u ostatních škod), bez krajiny nic.
- **Most převede i za povodně** – terén za povodně (`withFordsClosed`) se skládá před mosty (`villageTerrain`, `withClosedFordsWalk` před `withBridgeWalk`), takže pás mostu zůstane průchozí a střed mostu je jediný přechod pro objížďku chůze rovně.
- **Testy:** `disasters/__tests__/flood-bridges.test.ts` (četnost 1/6 a 1/100 z 10 000 povodní, stav a kronika spadlého mostu, ochrana nové vsi, ves bez počasí, po kouscích = vcelku), `paths/__tests__/flood-fords.test.ts` (most drží za povodně).

## Chátrání a oprava

Bridges.md – Dál návrh Clauda (dřevěný chátrá a opravuje se jako ostatní dřevěné stavby); čísla návrh Clauda.

- **Chátrání** (`buildings/abandonment.ts`): `AbandonedStructure` má `'bridge'`; dřevěný most nese `Bridge.wear` (`StructureWear` – `abandonedDay` je zde den, od kterého dřevo hnije, ne opuštění; most se neopouští). `finishBridge` zapíše `{ condition: 1, abandonedDay: den dostavění }`, starší most bez záznamu ho dostane při roční kontrole. Stav ubývá rovnoměrně za `WOODEN_BRIDGE.lifeYears` (15 let jako hať a lávka upravené cesty), `structureCondition(wear, 'bridge', day)`. Kamenný most nechátrá (Úloha 14).
- **Oprava** (`buildings/repair.ts`, `bridges/bridge.ts` – `wornBridge`, `bridgeRepairLogs`, `bridgeRepairLaborFull`): roční kontrola (1. 11., `abandonmentCheck`) založí každému dřevěnému mostu pod plným stavem opravu jako stavbu ze společné práce – práce = `repairShare` (0,5) z práce stavby bez kácení × chybějící stav, **klády** (podíl z klád stavby × chybějící stav, nejméně jedna) vezme z hromady předem (`takeLogs`); není-li jich dost, oprava se nezačne a most chátrá dál (zkusí se příští rok). Dokončená oprava vrátí stav na 1 a hnití začne znovu od dne opravy; práce jde jako `build` na staveniště s id mostu, kronika `structure-repaired` (`structure: 'bridge'`).
- **Zřícení:** den, kdy stav dojde na nulu, `abandonmentDay` nastaví `goneDay` a `gone: 'decayed'` (`BridgeLoss`), zruší rozestavěné stržení i opravu a zapíše `bridge-lost` s `cause: 'decayed'` („Zchátralý dřevěný most se zřítil.“). Zřícený most se neopravuje.
- **Testy:** `bridges/__tests__/bridge-repair.test.ts`.
