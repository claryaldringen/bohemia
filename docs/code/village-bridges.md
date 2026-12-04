# Ves – mosty

Mapa kódu – podrobnosti k mechanice. Pravidla a rozhodnutí: `docs/design/bridges.md`, plán `docs/superpowers/plans/2026-12-04-bridges-toll-caravans.md` (úlohy 8–12; zatím hotová jen úloha 8 – čísla a stav).

## Čísla a stav

- **Čísla** jen v `domain/village/rules/rules-bridges.ts`: `WOODEN_BRIDGE` (1 kláda a 8 čd na metr, šířka 4 m, rozebrání 1 čd/m), `STONE_BRIDGE` (10 m³ zdiva 1 kláda a 4 čd skruže na metr), `BRIDGE_FLOOD` (povodeň strhne dřevěný 1/6, kamenný 1/100), `BRIDGE_DISCOVERY` (druh mostu → novinka `woodenBridge` / `stoneBridge`, rok řídí `knowsDiscovery`), `bridgeLengthM`, `bridgeCost(kind, lengthM)`, `stoneBridgeManDaysPerM()` (zdění, opracování, základy a malta jako kostel – `CHURCH.work`, `LIME`, `MORTAR`; test hlídá 8–12× práce dřevěného).
- **Stav vsi** (`types/types-bridges.ts`, `types/types-state.ts`): `VillageState.bridges?: Bridge[]` (`kind`, `ends`, `builtDay`, `condition?`, `goneDay?`, `gone?` – zaniklý most zůstává se `goneDay`). Volitelné, převod stavu netřeba; kodek (`packages/db`) je obecný JSON.
- **Stavba:** `ConstructionKind` / `BuildKind` `'bridge'`, `Construction.bridge?: BridgeSite` (druh a konce). `BUILD_COSTS.bridge` nese jen jeden metr dřevěného mostu – skutečnou cenu podle délky a druhu počítá `bridgeCost`.
