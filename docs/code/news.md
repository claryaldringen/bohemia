# Zprávy se šíří s lidmi

Mapa kódu – podrobnosti k mechanice. Pravidla a rozhodnutí: [news.md](../design/news.md), postup
po úlohách v [plánu](../superpowers/plans/2026-12-08-news.md). Sekce přibývají s úlohami plánu:
stav a sloučení, příjem, kronika a souhrn (Úloha 1); karavany a novinky z ciziny (Úloha 2);
převod a osadníci, přepadení, výpravy a pošta, mor jako zpráva, skupiny a rozhraní.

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

## Karavany

- **Novinky z ciziny** (`domain/world/tidings-abroad.ts`; news.md – Objevy z ciziny): cizina zná
  novinku od roku vzniku (`discoveryOrigin(...).year`) s návazností – `abroadDiscoveryYear` = týž
  rok jako mapa odříznutého nováčka (`discoveryYearsAt(seed, null)`, v paměti jednou na seed).
  `abroadTidings(seed, den)` – novinky s rokem ciziny ≤ rok dne, v pořadí `DISCOVERIES`.
  Šíření po mapách (`discoveryYearsAt` s políčkem) zůstává jen pro odříznutou ves a kalibraci
  krajin (Rozhodnutí plánu 4 a 5).
- **Karavana nese zprávy** (`application/caravan-tidings.ts`, `MerchantCaravan.tidings`):
  - Vjezd (`CaravanRun.depart`): `caravanEntryTidings` – novinky ciziny dne vjezdu se dnem poznání
    = den vjezdu. Karavana uložená před zprávami (bez `tidings`) dostane na začátku kroku
    (`withCaravanTidings`, vedle `withPurse`) novinky ciziny roku z klíče `caravan:<rok>:<i>` se
    dnem poznání 1. 1. toho roku; karavana se zprávami (i prázdnými) se nemění.
  - Zastávka (`CaravanRun.stop`): pro každou ves s tržním dnem v pořadí vsí mapy (`maps()`)
    `caravanAtStop` – vsi dá `carriedTidings` karavany v den zastávky (před výměnou – vsi její
    zprávy nevrací), od vsi vezme `carriedTidings` jejích zpráv ze souhrnu (`since ≤ den` – ves
    napřed proti kroku karavan nedá, co se dozví později) a sloučí je (`mergeTidings`, nové ode dne
    zastávky; zastaralé zmizí). Druhá ves téže mapy dostane i zprávy první. Spící ves ani ves bez
    souhrnu platné verze zastávka není – nic nedá ani nedostane.
  - Do zápisu jde jen to, co ves podle souhrnu ještě nezná nebo zná starší (mor) –
    `mergeTidings(zprávy vsi, nesené, den).learned` (návrh Clauda): zprávy ze souhrnu ves zná i v den
    zápisu (novinky nezapomíná, zastarání je dané faktem), opakování by ji nezměnilo. Zápis tak
    nese novinky ciziny jen poprvé – v ustáleném stavu má velikost jako dřív.
  - Zápis `merchants-arrive` nese `tidings` (jen když karavana něco nese); ves je slyší v den
    tržního dne (`caravanMerchantsArrive` → `hearTidings`, zdroj `merchants` – kronika „přinesli
    kupci“), i když kupec s klíčem na trhu už stojí. Ves, která zápis přeskočí (před převodem
    `merchantsFromInbox`, zavřená ves), zprávy neslyší.
  - Port: `CaravanMapVillage.tidings` – adaptér (`caravan-repository.ts`, `maps()` i `mapsOn()`)
    čte `digest->'tidings'` jen ze souhrnu platné verze a jen zprávy platného tvaru (`tidingsOf` –
    novinka z `DISCOVERIES`, políčko celými čísly); prázdné = chybí. Migrace DB není (karavana
    i souhrn jsou jsonb).
- **Determinismus:** fakta vsí (souhrny) jsou z okamžiku kroku, karavana bere jen zprávy se dnem
  poznání do dne zastávky – krok po dnech = 30 dní naráz (test v `step-caravans.test.ts` –
  zprávy). Ves se zprávu dozví jen zápisem schránky.
- **Měření 8. 12. 2026** (skript mimo repo, krok karavan v paměti den po dni rok 900, svět 2,
  ves na každé třetí mapě tras – 1 584 map, 191 karavan, 14 198 zápisů ročně; stroj sdílený,
  zatížení 40–70, čísla orientační): vsi zatím nic neznají (souhrny se v paměti nemění – každá
  zastávka dá všechny novinky) – medián dne 25 → 43 ms, zápis `merchants-arrive` 214 → 537 B;
  vsi novinky znají (ustálený stav) – medián 18 → 26 ms, zápis 214 B beze změny. Karavana
  o 0,5–0,7 kB větší (≈ 7 kB). Přírůstek času je skoro celý kopírování větších karavan a zápisů
  v paměťovém úložišti testu (`structuredClone` ≈ 70 % profilu); výměna zpráv (`mergeTidings`,
  `caravanAtStop`) ≈ 2 %.
- Testy: `domain/world/__tests__/tidings-abroad.test.ts`, `application/__tests__/step-caravans.test.ts`
  (zprávy), `domain/village/trade/__tests__/market-caravans.test.ts` (kupci přinesou zprávy),
  `packages/db/src/adapters/__tests__/caravan-repository.db.test.ts` (zprávy vsi).
