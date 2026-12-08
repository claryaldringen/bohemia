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

## Přepadení

news.md – Přepadení karavany (Martin 8. 12. 2026; uprchlý kupec je skutečný člověk na mapě – „Ano.
Karavana je normální skupina lidí a vozů“). Pravidla v `application/caravan-raids.ts`, krok
v `application/step-caravans.ts`, úložiště `caravan_raid` (migrace `0063_caravan_raid`).

- **Boj** (`domain/war/journey-caravan.ts` – `finishCaravanRaid`): vyhrané přepadení zapíše do
  `JourneyCaravanRaid.fled`, kolik kupců z boje uteklo (`flee` / `fled`) a kolik raněných skupina
  nechala (Nechat); odvedení (Odvést) ne. U uprchlíka (klíč `refugee:…`) se počítá jen útěk z boje –
  koho dohonili a nechali, je chycený. Zdržení (`CaravanHold` – `holdsOf`) nese `fled` a mapu boje
  `cell`.
- **Stopa** (`CaravanRaidTrace` – klíč karavany, mapa, den konce boje): krok světa karavan ji zapíše
  u přepadené karavany (`recordRaid`, zdržení s `robbed`); vsi na mapě přepadení dostanou
  `tidings` se zdrojem `traces` druhý den (nejdřív první den kroku), ref `raid:<klíč>:<ves>`. Stopa
  platí rok (`raidTracesOn`, `raidValid` – `TIDINGS.raidDays`); úložiště starší maže v `saveDay`.
  Karavana, která na mapu se stopami vjede (`seeTraces` – po brodu a mýtu, ne při opětovném vjezdu),
  zprávu zná ode dne vjezdu a nese ji dál (`mergeTidings`). Ostatní nositelé (výpravy, posli…) –
  úlohy 5 a 7.
- **Uprchlý kupec** (`CaravanRefugee` v `caravan_raid.refugee`): je-li `fled` > 0, jde do nejbližší
  živé vsi (`refugeeTarget` – nejméně map Čebyševovy vzdálenosti, při shodě los
  `deriveSeed(seed, 'refugee:' + klíč)`; žádná živá ves – jen stopy) po mapách `cells` (krok
  mřížkou v 8 směrech, napřed šikmo). Jde pěšky tempem cest mezi vsemi (`TRAVEL_MAP_MILLI_DAYS` na
  mapu – návrh Clauda): na mapě přepadení půl mapy (od místa boje – středu – k okraji), mapy mezi
  celé, na mapě vsi půl mapy (k vsi); dojde za (mapy − 1) × `TRAVEL_MAP_MILLI_DAYS`
  (`refugeeArrival`); přepadení na mapě vsi – doběhne hned (bez cesty, nejde chytit). Kolik jich
  uteklo (`people`), tolik jde spolu. V den příchodu (`refugeesArrive` na začátku dne kroku, nejdřív
  první den kroku) dostane ves `tidings` se zdrojem `refugee` (ref `raid:<klíč>:refugee`)
  a `delivered`.
- **Chycení** – uprchlík je ve světě karavan jako karavana s klíčem `refugeeKey` (`refugee:<klíč>`):
  fakta výpravy a ověření Útoku (`caravanPresencesOn` → `refugeePresencesOn`) ho dávají jako
  `CaravanPresence` s `people` (kupci se zbraní – brání se do `WAR.rout.fleeMinHealth` zdraví,
  groups.md – bod 43), bez nákladu, na ose mapy (`along` – mapa přepadení od půlky, mapa vsi do
  půlky; `prev` / `next` za krajem mapy `beyond`). Přepadení uprchlíka jde jako přepadení karavany
  (`caravanGuards` s `people`). Krok: `applyRefugeeHolds` – běžící boj ho zastaví (v kroku
  nedojde), vyhraný bez útěku (`caughtBy`) – `caught` (zprávu nedonese, zůstanou stopy), jinak dojde
  o dobu boje později (`delay`, idempotentně `holds`). Čas uprchlíka pro pohled `refugeeClock`.
- **Pohled pro web** (`refugeesOnCell`, `travellersOnCell`): uprchlík je `TravellerOnCell` druhu
  `caravan` s posádkou (`party` – `people` lidí, bez vozů); na mapě přepadení `prev` null (vychází
  od branky či středu), na mapě vsi `next` null (jde k brance); okno mapy `enterMs`–`exitMs`
  z `RefugeePlace`; v boji `heldMs`. Scéna (`apps/web/lib/scene/travellers.ts` – `columnOf`) kreslí
  karavanu s posádkou jako pěší; v boji ho kreslí boj. Klik tlačítkem Útok na něj pošle Útok na
  karavanu s jeho klíčem (beze změny webu).
- **Karavana se vyhne** (`avoidKnownRaids`; `CaravanWorldView.avoidCells` – `spanCost` v `route.ts`
  mapy z množiny přeskočí, mapa, na které karavana stojí, v kusu není): po stopách a zastávce
  (`enter`, ne při rozjezdu ani opětovném vjezdu, nejvýš `MAX_TURNS_PER_DAY`) – zná-li karavana
  platné přepadení na mapách plánu za svou mapou (`aheadOf`), nový plán z bodu karavany mimo ně (mapa
  karavany se dojede a jede se dál podle nového plánu); bez cesty se otočí a vyjede jinou branou
  (`turnAway` – jako před mýtem; `replan`). Zpráva starší než rok se neobjíždí.
- **Upozornění** (otázka 2 – Martin 8. 12. 2026: ano): příjem zprávy (`hearTidings`) zapíše do
  kroniky `tiding` s přepadením a zdrojem (`refugee`, `traces`, `merchants`…); upozornění hráče
  (jednou za přepadení na hráče, v první jeho vsi – návrh Clauda) a značka na mapě – úloha 8.
- Testy: `application/__tests__/caravan-raids.test.ts` (nejbližší ves a los, cesta uprchlíka, stopy
  a jejich rok, stopy a příchod uprchlíka v kroku, přepadení na mapě vsi, Odvést – jen stopy,
  chycený uprchlík, krok po dnech = naráz a opakovaný krok, karavana se vyhne a po roce ne,
  karavana přes stopy zprávu nese, karavana ve vsi změní plán, uprchlík ve faktech výpravy),
  `domain/war/__tests__/journey-caravan.test.ts` (`fled`, boj s uprchlíkem), `route.test.ts`
  (`avoidCells`), `apps/web/lib/scene/__tests__/travellers.test.ts` (uprchlí kupci pěšky),
  `caravan-repository.db.test.ts` (stopy).
