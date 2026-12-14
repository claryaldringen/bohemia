# Zprávy se šíří s lidmi

Mapa kódu – podrobnosti k mechanice. Pravidla a rozhodnutí: [news.md](../design/news.md), postup
po úlohách v [plánu](../superpowers/plans/2026-12-08-news.md). Sekce přibývají s úlohami plánu:
stav a sloučení, příjem, kronika a souhrn (Úloha 1); karavany a novinky z ciziny (Úloha 2);
převod a osadníci (Úloha 3), přepadení (Úloha 4), pošta, posel a zásilky (Úloha 5); mor jako zpráva
(Úloha 6); skupiny, hosté a stěhování (Úloha 7); rozhraní (Úloha 8).

## Stav a sloučení

- **`rules-tidings.ts`** (`domain/world/`) – jediné místo čísel zpráv (news.md – Čísla): `TIDINGS`
  – přepadení platí `raidDays` = 365 dní, zpráva o moru `plagueDays` = 365 dní od pozorování,
  stopy přepadení vidí, kdo projde do `traceReachM` = 150 m od místa boje (Martin 8. 12. 2026),
  ves drží nejvýš `maxRaids` = 50 nejnovějších přepadení (technický strop).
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
- **Stav vsi** – `VillageState.tidings` (volitelné; ves ve světě je má vždy, aspoň `[]` – Převod,
  Založení). Novinku ze zprávy ves zná ode dne zprávy, i když rok (`VillageState.discoveries`)
  je pozdější: `discoveryDayOf` (`village/core/discoveries.ts`) = dřívější z 1. 1. roku
  `discoveryYearOf` a `since` zprávy; `knowsDiscovery` = den ≥ `discoveryDayOf`. Ves se zprávami
  a bez roků (`knowsFromTidingsOnly`) zná novinku **jen ze zprávy** (`discoveryYearOf` → null);
  ves bez zpráv i roků (testy, kalibrace) od prostředního roku (`DISCOVERY_YEARS`) – zlatý otisk
  vsi se nemění. `hearTidings` drží zprávy vsi i prázdné, když všechny zastarají – jinak by ves
  znala novinky od prostředního roku.

## Příjem

- Ves se zprávu dozví **jen událostí schránky** `tidings` (`VillageEventBody` – `tidings`,
  `source`) na den příchodu nositele; `ref` odvozený od nositele, opakované doručení nic nezdvojí.
  `applyInboxDay` volá `hearTidings` (`village/core/tidings.ts`) – sloučí zprávy do stavu
  (`mergeTidings`). Dopočet po kouscích i s uložením JSON po každém dni = vcelku.
- `tidingsToCarry` – zprávy, které ves dá nositeli v den odchodu (`carriedTidings`); odchozí
  zpráva vsi je nese v `VillageMail.tidings` (`carriedMail` – Pošta).

## Kronika

- `hearTidings` zapíše zápis `tiding` (`fact`, `source`) pro novinku, kterou ves ještě neznala ani
  z roku mapy (novinky v pořadí `DISCOVERIES`), a pro nové přepadení karavany; zpráva o moru do
  kroniky nejde (jako dosud).
- `discoveriesDay` 1. 1. roku poznání z mapy nezapíše novinku, kterou ves zná dřív ze zprávy
  (`discoveryDayOf` < den).
- Text (`apps/web/lib/village-view-chronicle.ts` – `tidingText`, `TIDING_SOURCES`): „Ves poznala
  ražbu mincí – přinesli kupci.“, přepadení „Kupci vyprávějí o přepadení karavany – 3 mapy na
  západ.“ (vypravěč podle zdroje, místo od vsi – Rozhraní).

- Obchod skupiny ve vsi (plán 2026-12-11-group-trade, Úloha 4): zápis `group-trade`
  (`sold`, `bought`, `coins` z pohledu vsi) vyrábí `applyGroupTrade` / `payGroupTrade` /
  `earnGroupTrade` (`trade/group-trade-apply.ts`) hostiteli a domovské vsi; u domovské vsi jsou
  `sold` a `bought` prázdné („Rod platil za obchod skupiny … mincí.“, „Rod dostal …“). Text
  `groupTradeText` v `village-view-chronicle.ts`.

- Nastěhování (village-conquest.md, plán dobytí vsi – Úloha 1): zápis `moved-in` (`people` =
  počet přestěhovaných, `name` / `female` nastěhovaný, volitelně `toVillage` / `fromVillage` pro
  stěhování mezi vsemi rodu a `otherVillage` – `'left'` / `'came'`, i když jméno vsi chybí) píše
  `moveHouseholdInto` (`people/household-move.ts`, tělo schránky `moved-in`), mezi vsemi `applyMoveOut`
  a `settleHousehold`. Text `movedInText` v `village-view-chronicle.ts`: „Bořivoj se s rodinou
  přestěhoval do jiného domu.“ („s rodinou“ jen při `people > 1`, i u ženy), „Dobrava odešla do vsi
  Brod.“, bez jména vsi „… do jiné vsi.“ / „Z jiné vsi přišel …“, bez jména člověka „Domácnost se
  přestěhovala do jiného domu.“.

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

## Převod

- **`tidingsFromDiscoveries`** (`village/core/discoveries.ts`; news.md – Objevy z ciziny, bod 6):
  ves ve světě zná, co už prožila – novinka s rokem (`discoveryYearOf`: rok mapy, bez údaje
  prostřední rok) ≤ rok `lastDay` je zpráva ode dne 1. 1. toho roku, nebo dřívější, kterou ves už
  slyšela (kupci z úlohy 2); předchůdkyně nejpozději od téhož dne. Budoucí roky zmizí – novinky
  přinesou lidé. `discoveries` pryč, `tidings` aspoň `[]`, bez kroniky; ves už převedená – týž
  objekt.
- **Převod při načtení** `tidings-from-discoveries` (konec `VILLAGE_MIGRATIONS`, `loadOnly`,
  2026-12-08) – jen když port vrátí `'in-world'`; starší převod `discoveries` (`withDiscoveries`)
  pak nic nedělá a běží dál jen pro odříznutého nováčka (roky ciziny; ves už převedenou nemění).
- **Port** `discoveriesOf` (`application/villages.ts`, adaptér `village-repository.ts`): sídlo
  s políčkem světa `'in-world'`, bez políčka roky ciziny (`discoveryYearsAt(seed, null)`),
  neznámé null. `updateVillage` se ptá jen vsi ještě nepřevedené (`needsDiscoveries` = ne
  `knowsFromTidingsOnly`) – odříznutý nováček tedy při každém načtení (pozná umístění do světa),
  ves se zprávami nikdy.
- **Dopad na uložené vsi:** ves ve světě zapomene novinky, které by jí teprve přišly po mapách
  (rok mapy po roce `lastDay`); co prožila, zná dál. Vsi mimo kupecké stezky se je dozvědí od
  lidí. Zlaté otisky vsí se nemění (ves bez portu se nepřevádí).

## Založení

- **`withFoundingKnowledge`** (`application/found-village.ts`) – co ví nová ves (news.md – Objevy
  z ciziny, body 4 a 8): port `'in-world'` + osadníci (zprávy nebo roky) → `tidingsFromDiscoveries`;
  bez osadníků (první ves nového rodu – hráč s pozvánkou; Martin 8. 12. 2026: „Ano, souhlasím“)
  `abroadTidings(worldSeed, den založení)` ode dne založení, bez kroniky; odříznutý nováček roky
  ciziny (`foundedWithDiscoveries`); port null nebo chybí seed světa u první vsi – týž stav. Volá ji
  `foundVillageForSettlement` (deps `worldSeed` – web `foundVillage`, `seed-test-world`),
  `leaveVillage` a `settleStewardDepartures`.
- **Osadníci** (`people/departure.ts`): `Settlers.tidings` = `tidingsToCarry` staré vsi v den
  odchodu (`departLeavers`; ves na cestě při založení `settlersOf` v den `lastDay`), vedle
  `Settlers.discoveries` (roky – jen ves, která je ještě nese). `knowledgeOfSettlers(settlers, den)`
  – nová ves (ves na cestě `travellingVillage`, založení `foundVillage`) je zná ode dne založení
  (`mergeTidings`), bez kroniky. Cizinu osadníci nepřidají – nová mapa sama nic nezná.
- Testy: `domain/village/core/__tests__/discoveries.test.ts` (převod),
  `application/__tests__/update-village-discoveries.test.ts` (načtení, odříznutý nováček),
  `application/__tests__/found-village.test.ts` (první ves rodu, syn nese zprávy otce),
  `packages/db/src/adapters/__tests__/village-repository.db.test.ts` (`discoveriesOf`).

## Přepadení

news.md – Přepadení karavany (Martin 8. 12. 2026; uprchlý kupec je skutečný člověk na mapě – „Ano.
Karavana je normální skupina lidí a vozů“). Pravidla v `application/caravan-raids.ts`, krok
v `application/step-caravans.ts`, úložiště `caravan_raid` (migrace `0063_caravan_raid`, místo boje
`0064_caravan_raid_place`), ves `domain/village/core/raid-traces.ts`.

- **Boj** (`domain/war/journey-caravan.ts` – `finishCaravanRaid`): vyhrané přepadení zapíše do
  `JourneyCaravanRaid.fled`, kolik kupců z boje uteklo (`flee` / `fled`) a kolik raněných skupina
  nechala (Nechat); odvedení (Odvést) ne. U uprchlíka (klíč `refugee:…`) se počítá jen útěk z boje –
  koho dohonili a nechali, je chycený. Místo boje `JourneyCaravanRaid.at` (m na mapě – kde karavana
  stála, když ji skupina přepadla, `caravanPos`; zapíše `openCaravanRaid`). Zdržení (`CaravanHold` –
  `holdsOf`) nese `fled`, mapu boje `cell` a místo `at`.
- **Stopa** (`CaravanRaidTrace` – klíč karavany, mapa, den konce boje, místo boje `at` v celých m –
  sloupce `at_x`, `at_z`): krok světa karavan ji zapíše u přepadené karavany (`recordRaid`, zdržení
  s `robbed`). Stopa platí rok (`raidTracesOn`, `raidValid` – `TIDINGS.raidDays`); úložiště starší
  maže v `saveDay`.
- **Do 150 m** (news.md – Přepadení karavany, bod 2; Martin 8. 12. 2026): stopy vidí jen ten, kdo
  projde do `TIDINGS.traceReachM` od místa boje – `raidTracesOn(traces, cell, day, path)` s cestou
  nositele po mapě (`distanceToPath` – vzdálenost od lomené čáry). Stopa bez místa (z doby před 8. 12. 2026) a nositel bez cesty po mapě (`path` null) – celá mapa jako dřív. Karavana, která na
  mapu se stopami vjede (`seeTraces` – po brodu a mýtu, ne při opětovném vjezdu), zprávu zná ode dne
  vjezdu a nese ji dál (`mergeTidings`), vede-li její cesta po mapě kolem: osa stezky
  `caravanMapPath` od strany předchozí mapy ke straně další (`neighbours`, krajina `patrolLandscape`
  – jako mýto a scéna; krajina se načte jen pro stopy s místem). Ostatní nositelé (výpravy na trh,
  posli, zásilky, hosté, stěhování) jdou mezi vsemi bez cesty po mapě – stopy na mapách cesty vidí
  celé (Pošta, `withRouteRaids`); skupiny – úloha 7.
- **Ves na mapě přepadení** (Martin 8. 12. 2026: „ves se to dozví až když kolem místa přepadení
  někdo projde“): stopa s místem – vsi na mapě dostanou zápis `raid-traces` (zpráva a místo) na den
  přepadení (nejdřív první den kroku), ref `raid:<klíč>:<ves>`; stopa bez místa – `tidings` se
  zdrojem `traces` druhý den jako dřív. Ves si stopy poznamená (`noteRaidTraces` →
  `VillageState.raidTraces`; o přepadení, které už zná, ne) a na konci každého dne (`raidTracesDay`
  v `advanceVillageSteps` po práci dne) zprávu slyší se zdrojem `traces`, byl-li dnes někdo z jejích
  lidí do 150 m od místa (`peopleSpotsOf`, návrh Clauda): **doma** – obydlí, kde někdo bydlí;
  **při práci** – cíle rozdělení práce dne (`VillageState.labor` téhož dne): díly pole, přes které
  práce dnes postoupila (bez nich celé pole), sad, vinice, hřbitov, ohrada, louka v seči, kácené
  stromy (vrstva překážek), obydlí a staveniště, svatyně, humno, lom, milíř, rudiště, hliniště,
  obilná jáma, voda pro vůz, tůň na ryby (`fishingPools`), čelo vozové cesty, kraj mapy, pevná cesta
  a zemská stezka (její úseky, bez nich stezky krajiny); čtverce jako kruh opsaný; **cestou** – cesty
  vsi, po kterých se chodí (ne opuštěné, s provozem v poslední roční kontrole `Road.traffic`, nebo
  nové bez ní). Bez krajiny (testy) jen domy, body a cesty. Stopy starší než rok a přepadení, které
  ves mezitím slyšela jinak, zmizí. Výsledek závisí jen na stavu na konci dne – dopočet po kouscích
  dává totéž.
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
  kroniky `tiding` s přepadením a zdrojem (`refugee`, `traces`, `merchants`…); trvalé upozornění
  hráče (jednou za přepadení na hráče, z první jeho vsi – návrh Clauda) a značka na mapě – Rozhraní.
- Testy: `application/__tests__/caravan-raids.test.ts` (nejbližší ves a los, cesta uprchlíka, stopy
  a jejich rok, stopy a příchod uprchlíka v kroku, přepadení na mapě vsi, Odvést – jen stopy,
  chycený uprchlík, krok po dnech = naráz a opakovaný krok, karavana se vyhne a po roce ne,
  karavana přes stopy zprávu nese, karavana ve vsi změní plán, uprchlík ve faktech výpravy; do
  150 m – stopy s místem a bez, karavana kolem a daleko, ves dostane `raid-traces` v den přepadení,
  starší přepadení bez místa druhý den), `domain/village/core/__tests__/raid-traces.test.ts` (práce
  dne na dílu do 150 m – zpráva ten den, pole 500 m a dům 600 m nic, rozdělení práce z jiného dne,
  rok, cesta a opuštěná cesta, dopočet po dnech = vcelku), `domain/war/__tests__/journey-caravan.test.ts`
  (`fled`, místo boje `at`, boj s uprchlíkem), `route.test.ts` (`avoidCells`),
  `apps/web/lib/scene/__tests__/travellers.test.ts` (uprchlí kupci pěšky),
  `caravan-repository.db.test.ts` (stopy s místem i bez).

## Rozhraní

news.md – Co hráč vidí (plán zpráv – Úloha 8). Jádro: `heardRaids` (`domain/world/tidings.ts`),
use-casy `knownRaidsOf` (`application/known-map.ts`) a `announceHeardRaids`
(`application/raid-notices.ts`), web `apps/web/lib/raid-news.ts` a `lib/player-notices.ts`.

- **Kde to bylo** (`raidWhere`, `cellDirection`): od políčka vsi ve světě k políčku přepadení –
  osm stran (sever +y; šikmo, když je kratší složka aspoň tan 22,5° delší) a mapy Čebyševovou
  vzdáleností jako cesta uprchlého kupce: „ – 3 mapy na západ“ (1 mapa / 2–4 mapy / 5 map), na mapě
  vsi „ – na mapě vsi“, ves bez polohy ve světě (odříznutá) bez místa. Políčko vsi jako pohled
  (`worldCellOf` v `lib/village.ts` – `Settlement.worldCell`, sídlo bez mřížky střed světa).
- **Kronika** – `chronicleText(event, jméno, seed, cell)`: přepadení „Kupci vyprávějí o přepadení
  karavany – 3 mapy na západ.“ (vypravěč podle zdroje `TIDING_SOURCES`); `cell` předá pohled
  (`chronicle(state, name, cell)` – `VillageViewContext.cell`) i panel Kronika (`chroniclePage(…,
cell)` v `chronicleForPlayer`). Bez `cell` bez místa jako dřív.
- **Přepadení, o kterých hráč ví** (`heardRaids(villages, den)`): ze zpráv všech vsí hráče každé
  jednou, s vsí, kam zpráva došla první (nejmenší `since`, při shodě dřívější ves v pořadí přepínače
  – návrh Clauda); jen platná (`TIDINGS.raidDays`) a se `since ≤ den`.
- **Upozornění** (Martin 8. 12. 2026: „Chci upozornění - to že někdo přepadl karavanu je důležitá
  věc, která se musí řešit“) – trvalé v panelu Upozornění (`player_notice`), ne mizející řádek vsi:
  dopočet vsi (`updateVillage`) před uložením porovná zprávy uloženého a nového stavu
  (`newlyHeardRaids` – přepadení, o kterých ves dřív nevěděla) a pošle držiteli sídla
  (`Settlement.ownerId`) upozornění `caravan-raid` (`announceHeardRaids`) – payload `{ villageId,
name, cell, day, home? }` (ves, políčko a den přepadení, políčko vsi jako `worldCellOf`; odříznutá
  ves bez `home`), herní den = `since` (kdy zprávu ves poznala). `ref`
  `caravan-raid:<x>,<y>:<den přepadení>` – jednou za přepadení na hráče: další ves téhož hráče,
  další den ani pokus po konfliktu verze nic nezdvojí; ves, kam zpráva došla první, je ta, jejíž
  dopočet ji první zapsal (návrh Clauda – s workerem den po dni totéž). Port
  `VillageRepository.raidNotices` (`RaidNotices` – `settlements.find`, `notices.post`) zakládá DB
  adaptér (`createVillageRepository`), paměť vsí (`cachedVillages`) ho předá – píše ho web i worker,
  takže na hráče, který nebyl ve hře, upozornění čeká nepřečtené. Bez portu (testy jádra,
  kalibrace) nic. Správce cizí vsi upozornění nedostane (jen držitel).
- **Text upozornění** (`playerNoticeText` / `playerNoticeLine` v `lib/player-notices.ts`): „Lipnice:
  přepadení karavany – 3 mapy na západ.“ (`raidWhere` z `home` a `cell`; bez `home` bez místa) –
  jméno vsi vždy, upozornění rodu neví, na kterou ves se hráč dívá (návrh Clauda); řádek nahoře má
  tón varování (`warn`), panel žádný (`noticePanel` null).
- **Mapa světa** (jen vývojový režim – world-description.md, Rozhodnutí plánu 14; docs/code/world.md
  – Mapa světa): `knownRaidsOf(deps, { houseId, day })` – platná přepadení ze zpráv vsí hráče rodu
  (souhrny `digestsOf`, ves bez souhrnu celá; rod bez hráče nic); stránka `/game/world-map` je
  předá `WorldMapSvg` (`raids`) – vrstva „Přepadení“, ikona kupců (`icons/resources/merchants.png`)
  v červeném kruhu nad políčkem s popiskem `Tooltip` „Přepadení karavany – <den>“.
- Testy: `domain/world/__tests__/tidings.test.ts` (`heardRaids` – první ves, shoda dne, zastaralé),
  `application/__tests__/known-map.test.ts` (`knownRaidsOf`), `application/__tests__/raid-notices.test.ts`
  (první slyšení jedno upozornění, další den a jiná ves téhož hráče nic, dva hráči každý jedno, bez
  portu nic, hráč offline – krok workeru `advanceWorldStep`), `apps/web/lib/__tests__/raid-news.test.ts`
  (směr, místo, text kroniky), `player-notices.test.ts` (text upozornění, tón, panel), e2e
  `world-description.spec.ts` (kronika se směrem, ikona na mapě světa s popiskem, vrstva).

## Pošta

news.md – Pravidla 1–2 (Martin 8. 12. 2026: „Ano“ – nositelé: výpravy na trh tam i zpět, posli,
zásilky). Zprávy jen s lidmi – nese je jen ten, kdo jde ze vsi do vsi.

- **Odchozí zpráva nese zprávy vsi** (`VillageMail.tidings`, `departDay`; `carriedMail` ve
  `village/core/tidings.ts`): příjezd výpravy na trh (`market-arrive` – den odjezdu
  `plan.departDay`), výsledek trhu domů (`market-result` – hostitel v den odjezdu výpravy, i od brány
  zavřené vsi), dotaz na kováře (`smith-ask`), dotaz na partnera (`kin-ask`) a ohlášení hotové
  zakázky (`order-ready`) – `tidingsToCarry` v den odchodu a ten den. Ves bez `tidings` (testy,
  kalibrace, zlaté otisky) nic nepřidá – zpráva je jako před změnou.
- **Doručení** (`deliverVillageMail` – `application/village-mail.ts`): k doručené zprávě zapíše
  pošta tomuž příjemci událost `tidings` na týž den, `ref` `<ref zprávy>:tidings` (opakované
  doručení nic nezdvojí), zdroj `trip` (výprava; lidé výsledku zpět k hostiteli – `stranded-people`
  `<ref>:back:tidings`) nebo `messenger` (dotazy a ohlášení). Výsledek z odchozí schránky hostitele,
  který doručí domovská ves výpravy po termínu (`overdueResult`), nese týž `ref`. Vrácená výprava
  (zaniklý hostitel, otočení domů) zprávy nenese – nikoho nepotkala. Událost zpráv se do počtu
  zapsaných zpráv nepočítá; do schránky jde zpráva bez `tidings` (`post`).
- **Stopy na cestě** (news.md – Přepadení karavany, bod 2; `withRouteRaids` v `caravan-raids.ts`):
  přepadení ze stop (`VillageMailDeps.caravans.raids` – jednou za doručení, `routeLookup`) na mapách
  `cellsToward(odesílatel, příjemce)` (bez výchozí mapy, s cílovou) platná v den odchodu
  (`departDay`), bez cesty po mapě – `raidTracesOn` s `path` null (celá mapa – Úloha 4). Přepadení,
  které nositel už zná, se nepřidá. Ves bez políčka světa (odříznutý nováček, sídlo bez políčka) –
  zprávy jdou, stopy ne. Bez portu (testy) zprávy bez stop.

## Posel

- Posel pošty (groups.md – bod 27; `sendMessenger` – `application/messengers.ts`) nese zprávy své
  zprávy se stopami na cestě (`carriedFacts`): `JourneyMessenger.tidings` (nová výprava
  `newMessengerJourney` – `MessengerStart.tidings`, běžící výprava záměrem `messenger` s `tidings`).
  Až dojde, doručí je se zprávou (`deliverMessages` → `messengerTidings` – událost `tidings` se
  zdrojem `messenger`, `<ref zprávy>:tidings`, týž den); výprava, která skončí dřív, než posel vyjde,
  je pošle poštou se zprávou v `postDay` (`strandedIntents`). Chycený posel zprávy nedonese.
  Posel jít nemůže (`unreachable`) – zpráva i zprávy jdou poštou po dnech cesty; nemá-li ves koho
  poslat, nejde nic.
- **Svolání** (`carry` v `application/summons.ts`): posel pána nese `tidingsToCarry` vsi pána v den
  svolání s morem vsi pána a vzdáleností od vazala (`resolveTidings` – políčka z `postDay`; bez stop –
  svolání nemá port stop); posel jít nemůže – zprávy jdou do schránky vazalovy
  vsi v den, kdy svolání dorazí (`<klíč>:tidings`).
- Zpět posel nese zprávy výpravy (Skupiny níž): je skupinou výpravy, takže na mapě cílové vsi s ní
  zprávy vymění a domů přinese, co znala.

- **Žádost o pomoc pánovi** (`askLordForHelp` – `application/help.ts`) jde stejným `carry` (zpráva
  `help`, stopy a pošta jako u svolání); chycený posel žádost nedonese a napadený dostane
  `messenger-caught` (`helpArrived` s `caught`).

## Zásilky

- **Tam** (`dispatchShipment` – `domain/vassalage/shipment.ts`): odesílatel se zprávami dá nosičům
  `ShipmentBody.tidings` = `tidingsToCarry` v den odeslání a `returnDays` = dny cesty zpět
  (`roundTrip − arrive`); `sendShipmentLocked` doplní mor odesílatele a vzdálenost od příjemce
  (`resolveTidings`) a přidá přepadení ze stop na mapách cesty v den odeslání (`withShipmentTidings`
  – `ShipmentDeps.caravans.raids`; odříznutý rod bez políčka a bez stop). Odesílatel bez zpráv –
  tělo zásilky beze změny.
- **Příchod** (`receiveShipment` → `shipmentTidings`): ves slyší zprávy nosičů (zdroj `shipment`)
  a nosičům domů dá, co sama zná v den příchodu – do odchozí schránky odesílateli zprávu `tidings`
  (`MarketMailBody`) na den příchodu + `returnDays`, `ref` `<klíč zásilky>:tidings`, `departDay` =
  den příchodu; pošta k ní přidá stopy na cestě zpět a zapíše ji pod jejím `ref`. Vrácená zásilka
  (`returned`) ani zásilka bez `returnDays` (z doby před změnou) nic zpět; ves bez zpráv nic nedá.
- Testy: `application/__tests__/mail-tidings.test.ts` (výprava tam a zpět, den odjezdu, stopy na
  cestě, ves bez políčka, opakované doručení, ves mimo zprávy), `messengers.test.ts` (posel nese
  zprávy a stopy, posel jít nemůže), `domain/war/__tests__/journey-messenger.test.ts` (doručení se
  zprávou, záměr po konci výpravy), `shipments.test.ts` (tam i zpět se stopami, odesílatel mimo
  zprávy).

## Mor

Plán zpráv – Úloha 6 (news.md – Mor, body 1–5). Zpráva o moru je fakt `plague` (`villageId`, `name`,
`cell`, `seen`, `sick`, `cells` jen u příjemce); podrobnosti mechaniky village-contagion.md – Zpráva
o moru.

- **Ves o sobě** – `hearOwnPlague` (`disasters/plague-news.ts`): začátek a konec moru = mor
  s prázdným `villageId` (`ownPlague`, zdroj `self`); ves mimo zprávy nic. `tidingsToCarry` dává
  nositeli mor vsi o sobě k dni odchodu, dokud ves `plague` má. Osadníci ho nenesou
  (`settlersKnowledge`).
- **Doručovatelé** – `resolveTidings(facts, sender, here)` (`world/tidings.ts`): mor s prázdným
  `villageId` dostane odesílatele (`TidingPlace` – id, jméno, políčko; bez odesílatele zmizí), zpráva
  o moru příjemce samotného zmizí, `cells` = Čebyševova vzdálenost políčka příjemce od vsi s morem
  (chybí, je-li jedno neznámé). Volají ho pošta (`carriedFacts` – `RouteLookup.placeOf`, i pro
  posla; lidé zpět k hostiteli bez moru hostitele), zásilka (`withShipmentTidings`), svolání
  (`carry`) a karavana (`caravanAtStop` – vezme s vsí jako odesílatelem, dá bez zpráv o vsi samotné).
- **Karavana** (`caravan-tidings.ts`) – každá zná mor jen sama: `caravanSeesPlague` (mor ve vsi mapy
  zastávky, i konec moru, o kterém věděla), `caravanKnownSick` (vsi s morem ze zpráv karavany, jednou
  na pole zpráv); krok (`CaravanRun.stop`, `tradesAt`, `gainOn`, `stopsOn`, `stopsAfter`,
  `resaleAhead`, `viewOf`) i poloha karavany (`caravansOnCell`, `caravanPresencesOn`) počítají
  s vsemi s morem té karavany; vjíždějící karavana (`live`) o moru neví. `CaravanMapVillage.name`
  (adaptér `village.name`) – jméno do zprávy. Úložiště `caravan_plague`, jeho port a paměť moru
  v zápisu kroku zrušené (migrace `0065_drop_caravan_plague`).
- **Čtení** – `plagueKnownIn` (poslední zpráva o vsi říká „mor je“), `plagueNewsNear` (správce – mor
  do `PLAGUE.newsMaps` map se známou vzdáleností), web `contagionField`.
- **Zapomínání** – `forgetStaleTidings` na začátku dne (`simulate.ts`, před událostmi schránky):
  zastaralé zprávy (`TIDINGS.plagueDays`, `raidDays`) zmizí i bez nové zprávy.
- **Převod** – `plague-news-tidings` (`withPlagueNewsTidings`, konec `VILLAGE_MIGRATIONS`) a starší
  událost `plague-news` ve schránce (`applyPlagueNews` se dnem události).
- Pošta do 3 map (rozeslání po prstencích, konec moru před archivem, konec vymřelé vsi) skončila;
  `restartGame` (archiv po konci hry, předání rodu NPC) a `acceptHolderTransfers` nic nerozesílají.

## Skupiny

Plán zpráv – Úloha 7 (news.md – Pravidla 1–2: skupiny, Přepadení karavany, bod 2; Rozhodnutí plánu
3). `domain/war/journey-tidings.ts`.

- **Stav** – `JourneyState.tidings` (`Tiding[]`): zprávy drží celá výprava, ne každá skupina zvlášť;
  `talked` – vsi, se kterými už v den `day` zprávy vyměnila. Nová výprava (`newJourney`) začíná
  s `tidings: []`; výprava bez `tidings` (bod z doby před změnou) nic nenese ani stopy nečte.
- **Výměna** (`journeyTidings` – takt po pohybu, za `discover`): na každé mapě, kde stojí hlouček
  s lidmi (ne v budově, ne stádo bez lidí), výprava s vsí na mapě (`landscapeOf(cell).villageIds[0]`)
  vymění zprávy nejvýš jednou za den a ves: vezme `tidingsToCarry` vsi v den taktu (mor vsi o sobě
  s vsí jako odesílatelem – `resolveTidings`, jméno z `home`/`homes`, jinak `villageNameOf`) a vsi
  pošle událost `tidings` (zdroj `group`, `ref` `journey:<id>:<ves>:<den>`) jen s tím, co ves do
  toho dne nezná nebo zná starší (`mergeTidings(...).learned`, bez zprávy o moru vsi samotné).
  Domovská mapa není výjimka – výprava tak v prvním taktu vezme zprávy domova a nováčci jiné vsi
  zprávy svého domova (stojí u svého dvorce). Ves mimo zprávy (bez `tidings` – testy, kalibrace) nic
  nedá ani neslyší; ves bez spočteného dne krok zastaví (`MissingData`), zaniklá se přeskočí.
- **Návrat** (`tidingsHome` z `finishGroup`): hlouček s živými, který došel domů, přinese své vsi
  všechny zprávy výpravy (bez moru vsi samotné, se vzdáleností) – událost `tidings` na den návratu
  lidí (den po dojetí jako `away-ends`), `ref` `journey:<id>:<takt>:<pořadí>`; ves je sloučí.
- **Stopy přepadení** (`learnTraces`): hlouček do `TIDINGS.traceReachM` od místa boje (stopa bez
  místa – kdekoli na mapě), platné v den taktu, přepadení zná – fakta kroku
  `CampaignWorld.raidTracesOn` (`RaidTraceSpot`); nenačtené – `MissingData` s mapou. Worker
  (`stepJourneys`) je čte z `caravanWorld.caravans.raids` jednou za kolo (od dne bodu −
  `raidDays`) a jen výpravě se zprávami (`LoadingDeps.raidTraces` – `computeWithLoads`); výprava
  místní mřížky ne.
- **Posel** je skupina výpravy (`newMessengerJourney`) – zprávy vymění i s cílovou vsí a domů je
  přinese; zprávy, které nese se zprávou (`JourneyMessenger.tidings`), doručí dál `messengerTidings`.
- Testy: `domain/war/__tests__/journey-tidings.test.ts` (výměna jednou za den, ves mimo zprávy,
  výprava bez zpráv, stopy do 150 m a platné, nenačtené stopy, po kouscích = vcelku, posel zpět se
  zprávami cílové vsi), `application/__tests__/step-journeys-tidings.test.ts` (worker – stopy
  z úložiště karavan, starší výprava stopy nečte).

## Hosté

news.md – Pravidla 2 (hosté na robotě či službě).

- **Příchod** – `guests-arrive` nese `tidings` domova hostů v den odeslání (`postGuests` v
  `application/shipments.ts` – `tidingsToCarry` odesílatele, `routeTidings`: mor odesílatele
  a vzdálenost od hostitele, stopy přepadení na mapách cesty – sdílené se zásilkou); hostitel je
  slyší se zdrojem `guests` (`arriveGuests` v `core/inbox.ts`), i když hosty nepřijme (zavřená ves –
  u brány jako výprava na trh). Domov mimo zprávy – bez `tidings`.
- **Odchod** – `Guest.returnDays` (dny cesty domů od odchodu od hostitele): robota
  (`dispatchCorvee`, `corveeGuests`) a služba (`menGuests`); ochrana do odvolání a hosté z doby před
  změnou ho nemají. Hosté, kteří odcházejí (`returnHome`, odvolaná ochrana `dismissGuests` se dnem),
  odnesou zprávy hostitele (`guestsLeaveTidings` v `vassalage/guests.ts`): do odchozí schránky
  domovské vsi zpráva `tidings` (zdroj `guests`) na den odchodu + `returnDays`, `departDay` = den
  odchodu, `ref` `guests-tidings:<den>:<ves>:<id lidí>`; pošta k ní přidá mor hostitele a stopy na
  cestě (Pošta). Host bez `returnDays` ani hostitel mimo zprávy nic.
- **Sňatek se sousedem** – partner se stěhuje výpravou na trh (`departMarketInPlace`, `by: 'kin'`),
  takže zprávy nese příjezd výpravy (Pošta); stěhování do nové vsi jsou osadníci (Založení),
  do jiné vsi rodu Stěhování.
- Testy: `domain/vassalage/__tests__/guests.test.ts` (odchod se zprávami, hostitel mimo zprávy, dny
  cesty domů z roboty), `application/__tests__/shipments.test.ts` (robota nese zprávy se stopami,
  domov mimo zprávy).

## Stěhování

news.md – Pravidla 2 (lidé, kteří se stěhují). Kdo se stěhuje mezi vsemi rodu, nese zprávy vsi,
odkud odchází, ke dni odchodu – jako ostatní nositelé.

- **Vojvoda nebo povýšený s rodinou do jiné vsi rodu** – `lord-arrives` (dosazení vojvody –
  `appointLords`; postoupení vsi – muži rodu odejdou do jiné vsi, `sendMenAway` v
  `application/cede-village.ts`) a `noble-arrives` (povýšení – `ennobleVillager`) nesou `tidings`:
  `movingTidings` (`application/moving-tidings.ts`) – `tidingsToCarry` vsi v den odchodu (její
  `lastDay`), `resolveTidings`: mor odesílatele o sobě se jménem, vzdálenost zpráv o moru od cílové
  vsi (`worldCell` sídel; odříznuté sídlo – bez vzdálenosti).
- **Stopy na cestě** (news.md – Přepadení karavany, bod 2): přepadení ze stop na mapách
  `cellsToward(odkud, kam)` (bez výchozí mapy, s cílovou) platná v den odchodu – `withRouteRaids`
  jako Pošta a zásilky (družina jde mezi vsemi bez cesty po mapě – stopy vidí na celé mapě). Port
  `caravans.raids` (`MovingRaids`) v deps use-casů: `AppointLordDeps` (z `DynastyDeps.caravans` –
  `settleSuccessionOf`, web i worker z `createGameDeps`), `CedeDeps` (`cedeDeps` v `createGameDeps`)
  a `EnnobleDeps` (`ennobleVillagerForPlayer` ve webu). Odříznuté sídlo, stejná mapa nebo bez portu
  (testy) – bez stop.
- **Příjem** – `withMoverTidings` (`core/inbox.ts`): cílová ves zprávy slyší v den příjezdu se
  zdrojem `movers` (kronika „– přinesli přistěhovalí“), i když družina přijde jako obyčejní lidé
  (rod ves už nedrží). Ves odesílatele mimo zprávy a příjezd z doby před změnou – bez `tidings`, nic.
- **Ostatní přesuny lidí** – osadníci nové vsi (syn, správce, stěhování vsi – Založení; mor staré
  vsi o sobě nenesou), sňatek se sousedem a lidé z trhu (Pošta), lidé v zásilce (Zásilky), hosté
  (Hosté).
- Testy: `domain/village/people/__tests__/appoint-lord.test.ts` (příjezd vojvody a povýšeného se
  zprávami, starší příjezd bez zpráv), `application/__tests__/appoint-lord.test.ts` (zprávy a mor
  domova se vzdáleností, ves mimo zprávy, stopy na cestě – ves je slyší v den příjezdu, výchozí
  mapa, mimo cestu, po odchodu a starší než rok nic, předání přes `settleSuccessionOf`),
  `application/__tests__/ennoble.test.ts`, `application/__tests__/peace.test.ts` (postoupení; obojí
  i se stopami na cestě).

## Kronika – odvoz zásob z budov

Zápis `building-taken` (`building`, `what` = `church` / `manor` / `workshop` / `dwelling`, `goods`,
`raw?`, `eaten?`; schránka – village-core.md) vykreslí `chronicleText` (`apps/web/lib/village-view-chronicle.ts`):
„Nepřítel odvezl zásoby z dílny / dvorce / domu / kostela.“, při `eaten` „Nepřítel snědl jídlo z …“.
Za den, budovu a druh jeden řádek (`mergeBuildingTaken`).
