# Ves – vinice a víno

Mapa kódu – podrobnosti k mechanikám. Pravidla a rozhodnutí: `docs/design/wine.md`, plán `docs/superpowers/plans/2026-12-03-wine.md`.

## Čísla a stav

- **Čísla** jen v `domain/village/rules/rules-wine.ts`: `VINEYARD` (rok 850, výsadba 200 čd/ha, péče 100, vinobraní 15, úroda 600 l/ha, `sunFactor` 2, `yieldByYear`, `sunSlope` – sklon od 5 % a spád do 45° od slunce), `VINEYARD_WINDOWS` (výsadba duben–květen, péče březen–srpen, vinobraní září–říjen), `WINE` (přijímání, příděly, energie, štěstí).
- **Stav vsi** (`types/types-wine.ts`, `types/types-state.ts`): `VillageState.vineyards?: Vineyard[]` (čtverce `VineyardSquare`, příznak `sunny` se uloží při založení), `vineyardWork?: VineyardWork | null` (sezónní práce – péče, vinobraní), `wineL?` (zásoba vína v litrech, nekazí se). Všechno volitelné – ves bez vinice klíče nemá a simuluje jako dřív; převod stavu netřeba. Kodek (`packages/db`) je obecný JSON, klíče jdou do části „den“.
- **Stavba:** `BuildKind` / `ConstructionKind` `'vineyard'`, `Construction.vineyardId`, `BUILD_COSTS.vineyard` (`buildings/costs.ts`, práce na ha, sazenice nic nestojí).
- **Rok 850:** `vineyardYearReason(day)` a `VINEYARD_YEAR` v `buildings/vineyard-year.ts` (vzor `dwellingYearReason`) – server, nabídka staveb i správce ptají jen této funkce.
- **Stěhování:** `wineL` je v `CARRIED_STOCKS` (`people/belongings.ts`) – osadníci si víno berou celé.
