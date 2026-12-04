# Ves – vinice a víno

Mapa kódu – podrobnosti k mechanikám. Pravidla a rozhodnutí: `docs/design/wine.md`, plán `docs/superpowers/plans/2026-12-03-wine.md`.

## Čísla a stav

- **Čísla** jen v `domain/village/rules/rules-wine.ts`: `VINEYARD` (rok 850, výsadba 200 čd/ha, péče 100, vinobraní 15, úroda 600 l/ha, `sunFactor` 2, `yieldByYear`, `sunSlope` – sklon od 5 % a spád do 45° od slunce), `VINEYARD_WINDOWS` (výsadba duben–květen, péče březen–srpen, vinobraní září–říjen), `WINE` (přijímání, příděly, energie, štěstí).
- **Stav vsi** (`types/types-wine.ts`, `types/types-state.ts`): `VillageState.vineyards?: Vineyard[]` (čtverce `VineyardSquare`, příznak `sunny` se uloží při založení), `vineyardWork?: VineyardWork | null` (sezónní práce – péče, vinobraní), `wineL?` (zásoba vína v litrech, nekazí se). Všechno volitelné – ves bez vinice klíče nemá a simuluje jako dřív; převod stavu netřeba. Kodek (`packages/db`) je obecný JSON, klíče jdou do části „den“.
- **Stavba:** `BuildKind` / `ConstructionKind` `'vineyard'`, `Construction.vineyardId`, `BUILD_COSTS.vineyard` (`buildings/costs.ts`, práce na ha, sazenice nic nestojí).
- **Rok 850:** `vineyardYearReason(day)` a `VINEYARD_YEAR` v `buildings/vineyard-year.ts` (vzor `dwellingYearReason`) – server, nabídka staveb i správce ptají jen této funkce.
- **Stěhování:** `wineL` je v `CARRIED_STOCKS` (`people/belongings.ts`) – osadníci si víno berou celé.

## Svah ke slunci

- **Krajina** (`domain/landscape/sun-slope.ts`, deterministická vrstva – det-math, mezi deterministickými soubory v eslint.config.mjs): `sunSlopeAt(l, x, z)` → `SunSlope` (`slope` – bit po bitu `slopeAtWorld`, `sunward` – sklon ve směru ke slunci, kladný = spád ke slunci; směr z `SUN_RAYS` týmiž operacemi jako `buildRelief`, aby seděl s osluněnými svahy flóry) v bodě mřížky sklonu nejbližším bodu světa. `maxSlopeIn(l, corners)` – největší sklon bodů mřížky sklonu uvnitř mnohoúhelníku **i na jeho hraně** (návrh Clauda – sousední čtverce sdílejí body hrany), vždy aspoň bodu nejbližšího těžišti; body mimo krajinu se nepočítají. Jen čte výšky (`SlopeGround`) – krajina, vrstvy ani zlaté otisky se nemění.
- **Čtverec vinice** (`village/placement/vineyard-slope.ts`, deterministická vrstva): `vineyardGround(landscape, grid, cell)` → `VineyardGround` – `steep` (kterýkoli bod mřížky sklonu ve čtverci, i natočeném – `squareCorners`, nad `CLIMB_SLOPE`; vinice tam nejde, červeně), `sun` (ze středu čtverce – `squareCenter`: sklon aspoň `VINEYARD.sunSlope.minSlope` a `sunward ≥ slope × minCos`, tj. spád nejvýš 45° od směru ke slunci; dvojnásobná úroda, zeleně), jinak `plain` (žlutě). Na skutečných krajinách ≈ 11–17 % políček ke slunci.
- **Umístění** (`village/placement/placement-vineyard.ts`): `vineyardPartsFromCells(landscape, village, cells, dwellingPositions, obstacles?, grid?)` → `VineyardPreview` (jako `OrchardPreview` + `sunCells` zeleně, `VineyardSquareInput.sunny`); společné `buildSquares` jako sad (`VINEYARD_KIND`), čtverec `vineyardGround === 'steep'` jde do `blockedCells` s důvodem `VINEYARD_STEEP`, žluté jsou ostatní povolené. Cena výsadby `VINEYARD.plantingPerHa` + překážky. Vinice zabírá čtverce jako sad: `SquareKind` `'vineyard'` (`squares.ts`, `villageLandSquares`), `SquareFlags.vineyard`, `PlacementVillage.vineyards`, pole / sad / hřbitov přes ni dají „… se překrývá s vinicí.“, obydlí smí do vinice (`DWELLING_LAND.vineyards`).
