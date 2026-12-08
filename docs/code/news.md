# Zprávy se šíří s lidmi

Mapa kódu – podrobnosti k mechanice. Pravidla a rozhodnutí: [news.md](../design/news.md), postup
po úlohách v [plánu](../superpowers/plans/2026-12-08-news.md). Sekce přibývají s úlohami plánu:
stav a sloučení, příjem, kronika a souhrn (Úloha 1); karavana a novinky z ciziny, převod
a osadníci, přepadení, výpravy a pošta, mor jako zpráva, skupiny a rozhraní.

## Stav a sloučení

- **`rules-tidings.ts`** (`domain/world/`) – jediné místo čísel zpráv (news.md – Čísla): `TIDINGS`
  – přepadení platí `raidDays` = 365 dní, zpráva o moru `plagueDays` = 365 dní od pozorování,
  ves na mapě přepadení se ho dozví za `sameMapDays` = 1 den, ves drží nejvýš `maxRaids` = 50
  nejnovějších přepadení (technický strop).
- **`tidings.ts`** (`domain/world/`) – čisté funkce zpráv:
  - `TidingFact` – fakt zprávy: novinka (`discovery`), přepadení karavany (`raid` – políčko a den,
    rod útočníka ne), mor ve vsi (`plague` – `villageId`, jméno, políčko, den pozorování `seen`,
    `sick`; `cells` – vzdálenost od příjemce, doplní doručovatel a dál se nenese). `Tiding` = fakt
    a den poznání `since`. `TidingSource` – kdo zprávu přinesl (jen slovo v kronice).
  - `tidingKey` – o téže věci platí jedna zpráva: `discovery:<jméno>`, `raid:<x>,<y>:<den>`,
    `plague:<id vsi>`.
  - `mergeTidings` – sloučí známé se slyšenými v den: nová zpráva platí od toho dne, novinka přinese
    i předchůdkyně (`DISCOVERY_PREREQUISITE`), o moru vyhraje novější pozorování (při shodě dne
    nemoc), zastaralé zmizí (přepadení `day + raidDays < den`, mor `seen + plagueDays < den`),
    přepadení nejvýš `maxRaids` nejnovějších. Výsledek `next` seřazený podle klíče a `learned`
    (co se dnes naučila); nezávisí na pořadí slyšených, vstup nemění.
  - `carriedTidings` – co nositel dostane: `since ≤ den`, nezastaralé, bez `cells`, podle klíče.
- **Stav vsi** – `VillageState.tidings` (volitelné, chybí = žádné; převod starších vsí není
  potřeba). Novinku ze zprávy ves zná ode dne zprávy, i když rok mapy (`VillageState.discoveries`)
  je pozdější: `discoveryDayOf` (`village/core/discoveries.ts`) = dřívější z 1. 1. roku
  `discoveryYearOf` a `since` zprávy; `knowsDiscovery` = den ≥ `discoveryDayOf`. Ves bez zpráv
  i roků zná novinku od prostředního roku (`DISCOVERY_YEARS`) – zlatý otisk vsi se nemění.

## Příjem

- Ves se zprávu dozví **jen událostí schránky** `tidings` (`VillageEventBody` – `tidings`,
  `source`) na den příchodu nositele; `ref` odvozený od nositele, opakované doručení nic nezdvojí.
  `applyInboxDay` volá `hearTidings` (`village/core/tidings.ts`) – sloučí zprávy do stavu
  (`mergeTidings`). Dopočet po kouscích i s uložením JSON po každém dni = vcelku.
- `tidingsToCarry` – zprávy, které ves dá nositeli v den odchodu (`carriedTidings`). Nositele
  připojují další úlohy plánu.

## Kronika

- `hearTidings` zapíše zápis `tiding` (`fact`, `source`) pro novinku, kterou ves ještě neznala ani
  z roku mapy (novinky v pořadí `DISCOVERIES`), a pro nové přepadení karavany; zpráva o moru do
  kroniky nejde (jako dosud).
- `discoveriesDay` 1. 1. roku poznání z mapy nezapíše novinku, kterou ves zná dřív ze zprávy
  (`discoveryDayOf` < den).
- Text (`apps/web/lib/village-view-chronicle.ts` – `tidingText`, `TIDING_SOURCES`): „Ves poznala
  ražbu mincí – přinesli kupci.“, přepadení „Kupci vyprávějí o přepadení karavany.“ (podle zdroje;
  místo doplní úloha rozhraní).

## Souhrn

- `VillageDigest.tidings` – zprávy se `since ≤ lastDay` (svět karavan a nositelé je čtou bez celého
  stavu); chybí = žádné nebo souhrn uložený dřív, `VILLAGE_DIGEST_VERSION` se nemění.
