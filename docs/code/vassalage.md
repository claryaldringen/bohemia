# Vazalství (`packages/game/src/domain/vassalage`)

Pravidla: [vassalage.md](../design/vassalage.md) – Dávky (Makrokomodity, Výhled), Doprava a cílová
ves, Lidé a robota, Čísla. Plán: `docs/superpowers/plans/2026-11-03-multiplayer-vassalage-war.md`
(Fáze 4). Čistá doména – žádná DB, web ani use-casy; strom pod rodem a zákaz vzájemného vazalství
jsou v `tree.ts` (viz `world.md`).

## Čísla (`rules-vassalage.ts`)

`VASSALAGE` – tabulka Čísla vassalage.md: roční dialog 1. 11., pojistka `reserveYears` 2, měsíc
dopravy listopad (dny cesty tempem výprav – `TRAVEL`, `shipmentDays`), robota (`corvee` – od 16 let, nejvýš
30 dní na člověka, déle jen když ves nemá dost lidí, nejvýš rok), služba a povýšení od 16 let,
rozsudek po 1 skutečném dni. Doprava jen odkazuje na obchod (`TRADE`, `CARTS`, `TRADE_GOOD_VALUES`)
– nosič 25 kg, kláda 100 kg = 2 nosiči, vůz 400 / 800 kg s 2 vozkami, honák 10 kusů dobytka, koně
po 4 na ohlávce (horses.md – Nákup a prodej). Pozvánky a mapa jsou v `INVITES` a `WORLD`, pauza
jednání v `NEGOTIATION`. Úloha 4.2 přidala `termLimits` (nejvyšší dohodnutá dávka, odměna a služba – jen
proti překlepům, skutečný strop dává výhled) a `noticeDepth` (12 pater, kam dojde upozornění na
vypovězení). Strom vazalů v panelu mez pater nemá (Strom vazalů níž).

## Makrokomodity (`macro.ts`)

`MacroGoods` – `grainKg`, `hayKg`, `cattle` (`Record<CattleGood>` – krávy, mladí a vycvičení voli
jako v obchodě), `horses`, `logs`, `stoneM3` (m³ kamene; `stoneOf` čte i uložené svazky bez řádku jako 0), `wineL` (litry vína, 1 l = 1 kg; `wineOf` čte starší svazky bez řádku jako 0), `coins` (kusy mincí), `goldG` (celé gramy zlata) a `ironBarsKg` (železné hřivny; `coinsOf`, `goldOf`, `ironBarsOf` čtou starší svazky bez řádku jako 0); `MacroSpare` přidá `people` (`TradePeople` – rodiny, muži, ženy)
a `laborDays` (robota, čd za rok). Pomocné: `noMacroGoods` (vždy nový objekt), `combineMacro`,
`addMacro`, `subtractMacro` (nejméně 0), `minMacro`, `macroGoodsOf` (bez lidí a roboty).

## Výhled vsi (`spare.ts` – `villageSpare(state, day)`)

Z dnešních zásob (nejvíc vypovídá 1. 11. po výmlatu) nad pojistku vsi (návrh Clauda):

- **Obilí** – zásoby + zrno nevymlácených snopů − 2 × (roční jídlo z pole `yearlyFieldNeed` + osivo
  na osev `min(landHa, laborHa)` ze `stewardOutlook` × `SEED_KG_PER_HA`). Ves v hladu (`hungry`) 0.
- **Obilí – součásti** – `grainOnHandKg` (zásoby + zrno snopů), `grainReserveKg` (pojistka s osivem
  z `outlook`) a `grainSpareKg` jsou vytažené a exportované (trh – `marketStance`); výsledek výhledu
  se nezměnil. `grainSpareKg` nepočítá obilí, které ves ještě sní místo masa, sýra a luštěnin
  prodaných kupcům karavany (`tripFoodOwedKg` – village-trade.md, Cizí kupci ve vsi;
  Martin 7. 12. 2026, Otázka 1 plánu kupecké ekonomiky) – to obilí není nazbyt pro trh, dávky ani výpravy.
- **Seno** – zásoba − `winterHayNeedKg` (stáda, voli, koně) ÷ `winterHayAvailable(1)` (ztráty ve stohu).
- **Dobytek** – krávy `surplusCows` (chovné + na telata do výcviku); voli nad `oxenTrainingTarget`
  – napřed mladí, pak vycvičení prodejní (`cattleForSale`).
- **Koně** – menší z koní bez jezdce k prodeji (`horsesForSale` přes druhy, hřebec zůstane) a koní
  nad `horsesWanted` (jezdecký kůň každého muže rodu, klisny, hříbata).
- **Klády** – celá hromada (`woodLogs`); pojistka na ně není, drží je doprava.
- **Lidé** – když práce v oknech setí stačí na víc pole, než ves má (`laborHa > landHa`), díl
  dospělých `1 − landHa / laborHa`; výběr jako ve výměně lidí (`emigrantGroups` – muži rodu a jejich
  ženy ne). Rodiny, dokud jejich dospělí nepřesáhnou díl; muži a ženy zvlášť. Řádky lidí se
  nesčítají (berou z týchž lidí). Ves bez pole 0.
- **Robota** – `yearlyCommonLabor` × 365 (společná práce = po potřebných úlohách, tedy i po osevu
  a žních) − zbývající práce rozestavěných staveb.

## Doprava a výhled rodu (`transport.ts`)

- `transportLimit(state, day, stages, river?)` – práce = `yearlyCommonLabor` × dny listopadu; cesta
  tam a zpět `2 × travelLegDays({ stages })` – úseky cesty tempem výprav (`routeStages`; travel.md –
  Pravidla 1; plán 2026-12-05-travel-tempo – Úloha 4), uvnitř mapy jeden úsek. Napřed vozy
  `tradeCarts` (doma, s voly; čtyřkoláky napřed) – každý `max(1, ⌊listopad ÷ cesta⌋)` jízd, dokud
  stačí práce na vozky; zbytek práce nosiči. Dobytek a koně jen honáci z celé práce. Každý řádek
  platí pro zboží samotné (celá doprava jen na něj) – řádky se nesčítají. Kámen (`stoneM3`) jen vozy:
  `⌊náklad vozů ÷ VASSALAGE.transport.stoneKgPerM3 (2 500)⌋`, nosiči ani honáci ho nevezou; výhled
  vsi (`spare.ts`) = celé m³ na hromadách kamení (`stoneOnHand`). Víno (`wineL`) jede jako obilí –
  mez = `kg` vozů a nosičů (litr = kg), po řece `kg` člunů; výhled vsi (`wineSpare`) = celé litry
  `wineL` nad roční potřebu `wineYearNeedL` (pití a přijímání), ves bez vína 0. Mince, zlato a hřivny (Martin 5. 12. 2026): výhled `coinsSpare` = všechny mince
  (`state.coins`), `goldSpare` = celé gramy zlata (`state.gold`), `ironBarsSpare` = celá kg hřiven
  nad `smithBarsTargetKg` (tutéž zásobu kováře bere nabídka hřiven na trhu). Hřivny jedou jako obilí
  (mez = `kg`), mince a zlato unese jeden nosič – `purseLimit(kg)` = `termLimits.maxKg`, když doveze
  cokoli, jinak 0; `installmentValue` je cení mincí `MARKET.grainKgPerCoin` kg, zlatem 2,4 g za
  minci a hřivnami `TRADE_GOOD_VALUES.ironBars` – pevný kurz je cena kalendáře splátek (smlouva bez trhu); odeslanou
  splátku a dávku počítají napřed mince za cenu dne na trhu vsi (Roční Odvody – Napřed mince).
- `houseSpare(villages, commitments)` – `HouseVillage { state, stages, day?, river? }` (`stages` – úseky
  cesty vsi do cílové vsi, `routeStages`; bez `day` `state.lastDay`); u každé vsi
  `min(villageSpare, transportLimit(stages))`, součet přes vsi,
  pak − závazky (`MacroCommitments` – makrokomodity, volitelně lidé a robota), nejméně 0. Závazky
  se odečtou až od dovezitelného – berou přebytek i dopravu (návrh Clauda). Vymřelé a opuštěné
  vsi nic nedají. Lidé a robota bez dopravy (jdou po svých).

Funkce nemění vstupní stav (test). Výhled se počítá jen při otevření formuláře nebo dialogu.

**Po řece (boats.md – Vozí všechno, co vůz; plán Monoxyly a molo – úloha 10b).** `transportLimit`
a `HouseVillage` mají volitelnou řeku `river` (`RiverPath` z `riverBetween`; `shipmentRiver`
v `application/shipments.ts` ji počítá ze seedu světa `ShipmentDeps.worldSeed`, `houseSpareOutlook`
a dialogy Odvody ji předávají `houseSpare`). Bez ní bit po bitu jako dosud.

- `boatShipmentDays(stages, river)` – dny cesty člunem (návrh Clauda): `boatLegDays(river.cells,
BOATS.downMps | upMps)` (`trade/travel-stages.ts` – tytéž jako výprava na trh) proti dnům po zemi
  ze `stages`; null uvnitř mapy, nebo když by člun dorazil později než nosiči, nebo se vrátil
  později než nosiči pěšky (proti proudu na dlouhou cestu) – pak jede zásilka po zemi.
- `boatTransportLimit` – čluny doma (`tradeHomeBoats`, molo v provozu) nejvýš tolik, na kolik stačí
  společná práce vsi za měsíc (veslař na člun po celou cestu tam a zpět), jednou cestou po
  `BOATS.loadKg`; jen obilí, seno, víno, klády a kámen (dobytek, koně a lidé člunem nejdou). `transportLimit`
  s řekou = větší z meze po zemi (`landTransportLimit`) a meze člunů u každého zboží.

## Změřeno (6. 11. 2026)

`villageSpare` na kopii Vlkova z vývojové DB (den 131 860, 25 lidí, 3 MB stavu): **medián 13,4 ms**
z 20 běhů (12,6–21,4 ms), `transportLimit` 0,005 ms. Výhled: obilí 0 (4 345 kg je pod dvěma
ročními potřebami), seno 699 kg, dobytek a koně 0, klády 3 653, 1 muž, robota 2 551 čd; doprava na
1 políčko 1 300 kg / 26 klád, na 5 políček 250 kg / 5 klád (bez vozů).

## Zásilky mezi vsemi hráčů (`shipment.ts`, `application/shipments.ts`, úloha 4.3)

Jediná cesta, jak zboží a lidé přejdou z vsi jednoho hráče do vsi druhého (dávky, dary, půjčky,
odměny – dialogy a jednání ji jen volají). Návrh: `docs/design/vassalage.md` – Doprava a cílová ves.

- **`dispatchShipment(state, day, { bundle, cells, stages, firstStep, … })`** (čistá, stav nemění): zkontroluje,
  že ves svazek má (`Ves tolik obilí nemá.` apod. – dobytek a koně jen co smí do prodeje, lidé
  `emigrantGroups` bez mužů rodu), a vrátí `{ ok: true, state, body, arrivesDay, legs? }`. Obilí, seno,
  víno (`wineL` – jen celé litry, ubývá ze zásoby vsi), mince (`coins`), zlato (`goldG` – celé gramy) a hřivny (`ironBarsKg`) – ubývají a v cíli přibývají přes `addGood` (mince, zásoba zlata, zásoba hřiven kovárny; kronika `shipment-received` je vypíše), klády, dobytek, koně a lidé ze vsi zmizí hned (lidé zůstanou v rodokmenu jako odešlí ve směru
  cesty); ves dostane `TradeExpedition { kind: 'shipment', destination: { cells, firstStep },
trailId: -1, give, porters, days = cesta tam a zpět, cost = porters × days, homeMilli }` – nosiči, honáci a vozkové
  jdou ze společné práce vsi zdarma (`expeditionLaborToday`), po návratu výprava bez zápisu zmizí
  (`finishExpeditions`). Do podílů práce po stezkách (`workExpeditions`) zásilka nepatří
  a vojvodův doprovod ji nevybere (`lord.ts`). Robota
  (`laborDays`) zásilkou nejde. **Mez dopravy (`transportLimit`) funkce nehlídá** – hlídá ji dialog
  a výhled (`houseSpare`), jinak by test s chudou vsí odmítal i malou zásilku.
- **Doba cesty tempem výprav** (travel.md – Pravidla 1; plán 2026-12-05-travel-tempo – Úloha 4):
  `shipmentDays(stages)` = `{ arrive: travelLegDays({ stages }), roundTrip: 2 × arrive }`. Úseky
  `stages` (`routeStages` z `application/nearby.ts` – domovská mapa ze stezky vsi odesílatele,
  mapy mezi nejrychlejší živá ves, cílová mapa podle stezky cílové vsi; délka `cells + 1`) spočte
  use-case `shipmentStages` (`application/shipments.ts`; `ShipmentDeps.caravans` – port `mapsOn`,
  odříznutý rod bez dotazu – typické mapy). K sousedovi po typické stezce 6 dní (dřív 2), uvnitř
  mapy jeden úsek – polovina přejezdu (3 dny). Po zemi `dispatchShipment` vrátí nohy `legs`
  (`TravelLeg` tam a pozpátku zpět, s objížďkami a čekáním) a výprava nese `homeMilli = stages[0]`
  (čas na domovské mapě – scéna, Úloha 9); `days` = noha tam + noha zpět.
- **Registr cest** (plán 2026-12-05-travel-tempo – Úloha 6; world.md – Registr cest): po zemi
  `dispatchShipment` vrátí i posádku nohou `party` { `there`, `back` } (`TravelParty`) – tam nosiči
  a honáci (`carriers`) s lidmi svazku, vozy s kamenem (`stoneCarts`), dobytkem a koňmi svazku, zpět
  nosiči a vozy. `sendShipmentLocked` po zápisu do schránky zapíše (`ShipmentDeps.travel`,
  `recordPlaceLegs` – odříznutý rod ne) nohu tam `ship:<refId>:there` od začátku dne odeslání
  (`outboundLegPlan`) a nosičů zpět `ship:<refId>:back` končící na začátku dne návratu
  `arrivesDay + travelLegDays(legs.back)` (`returnLegPlan`). Člun nic (Návrh Clauda 8).
- **Zprávy** (news.md – Pravidla 2; plán zpráv 2026-12-08 – Úloha 5): nosiči nesou zprávy
  odesílatele ze dne odeslání se stopami přepadení na cestě (`ShipmentBody.tidings`) a cílová ves
  jim domů dá své (`returnDays` – odchozí zpráva `tidings` odesílateli na den návratu nosičů).
  Podrobnosti [news.md](news.md) – Zásilky.
- **Za povodně** (plán mostů, mýta a karavan – Úloha 18): `sendShipment` dá do `dispatchShipment`
  vstup `fords` (`routeFloodFords` – brody řek kostry na mapách mezi vsemi bez mostu přes řeku;
  odříznutý rod a bez seedu světa žádné); po zemi zásilka počká na kraji mapy s brodem, kterou
  prochází v den povodně (`legFloodWaits` přes `tripLeg` z `trade/market-trip.ts`; zpět od dne
  příchodu): `arrivesDay` o čekání tam později, nosiči (`days`) i o čekání zpět. Člun brod
  nepřechází. Robota a muži (`sendCorvee`, `sendMen`) čekání nemají (návrh Clauda – plán je
  nejmenuje). Test `vassalage/__tests__/shipment-floods.test.ts`.
- **U hlídek** (docs/design/patrols.md – Rozhodnutí plánu 7; plán 2026-12-05-patrols – Úloha 10):
  `sendShipmentLocked` přečte registr hlídek na mapách cesty (`shipmentPatrols` → `routePatrolsOf`
  v `application/nearby.ts`, `ShipmentDeps.patrols` a `landscapes` – branky dvorců odesílatele
  a příjemce `villageGateOf`; odříznutý rod žádné) a dá je do `dispatchShipment` jako vstup
  `patrols` (`RoutePatrols`). Rozhodnutí `routeTolls` (journey.md – Hlídky, Cesta výpravy bez
  chůze) s mincemi vsi mimo svazek a dnem cesty nosičů (`tripDayCoins`): vlastní hlídka bez průchodu
  → `PATROL_BLOCKED_REASON`, mýto na domovské či cílové mapě bez mincí → `PATROL_TOLL_REASON`;
  mapu mezi nimi s mýtem dražším než přejezd mapy nosičů (`TRAVEL_MAP_MILLI_DAYS` ÷ 1000 dne)
  objede – `detourMaps` → `TravelLeg.detours` (zpět index úseku `stages.length − 1 − i`), přejezd
  mapy navíc tam (`arrivesDay`) nebo zpět (nosiči – `days`), před čekáním u brodu za ní; člunem
  `detourDays` (celé dny přejezdů objetých map). Zaplacené mýto
  (`payRouteTolls` z `trade/market-trip.ts`) ubude vsi v den odeslání a do odchozí schránky jde
  `toll-paid` vsi každé hlídky (`ref` `toll:<klíč zásilky>:<hlídka>`); use-case ji po uložení
  doručí (`deliverVillageMailSafely`), po pádu worker. Bez hlídek na cestě vstup chybí a zásilka jde
  bit po bitu jako dřív. Testy `vassalage/__tests__/shipment-patrol.test.ts`,
  `application/__tests__/market-patrol.test.ts` (zásilka).
- **`receiveShipment(state, day, body)`** (mutuje, volá ji `applyInboxDay` pro tělo
  `{ kind: 'shipment', shipment }`): zásoby, seno (`hay.kg`), klády (`addLogs`), dobytek
  (`addCattle` – do ohrad, kdo se nevejde, jde volně), koně (`addHorses`; bez ohrady koní je ves
  poráží – jako v obchodě), lidé tytéž osoby s novými místními id (`rehomePeople` – vazby uvnitř
  skupiny zůstanou, ven se přeruší) v domě podle `newcomerHome`, `origin` = směr odesílatele.
  Vrácená zásilka (`returned` – otočená domů, nebo cíl zanikl) nese vlastní lidi vsi: vrátí se tíž
  lidé s původními id a příbuzenstvím (`restorePeople` – zmizí z `emigrants` a `ancestors`, dům
  podle `newcomerHome`); id obsazené nebo cizí (nemá nastat) – jako příchozí. Kronika:
  `shipment-sent` (u odesílatele) a `shipment-received` (`returned: true` u vrácené).
- **Jídlo domény** (`ShipmentBody.domain`, `sendShipment(…, { purpose: 'domain-food', domain: true })`;
  hillfort.md – Jídlo domény, Martin 8. 11. 2026): `receiveShipment` s `domain` dá obilí do `storesKg`
  jako dnes, ale každý kus dobytka se hned poráží – `meatKg += LIVESTOCK.meatKg.cow` (130 kg), do stád
  ani ohrad nejde (žádné `addCattle`, `ensureLivestock`) – a zapíše `domainFoodDay = day` (kdy
  naposledy přišlo jídlo domény; čte správce hradiště). Vrácená zásilka (cíl zanikl) `domain`
  ztrácí – dobytek se odesílateli vrátí živý. Kronika webu (`purpose === 'domain-food'`):
  odesílatel „Jídlo pro ves {jméno}: …“, příjemce „Jídlo z vsi {jméno}: …, dobytek poražen“ (návrh Clauda).
- **Bilance** (testy `shipment.test.ts`): odesílatel + příjemce = konstanta pro obilí, seno, klády,
  krávy, voly, koně i počet lidí. Dvě odchylky podle pravidel obchodu: voli přijdou s výcvikem
  `boughtOxTrainedDay` (ne s původním), koně dostanou nová id; věk a pohlaví lidí se na druhé straně
  losují znovu (počty sedí).
- **`sendShipment(deps, { fromVillageId, toVillageId, bundle, purpose, refId, today })`** – pod
  zámkem držitele odesílatele (`PlayerLock.run`). Pořadí kroků a odolnost proti pádu:
  1. řádek `shipment` (`reserve`, `ref_id` jedinečný = idempotence odeslání),
  2. uložení odesílající vsi (verzovaně) se zásilkou na cestě – výprava nese `shipmentId`,
  3. událost `shipment` do schránky cílové vsi (`ref` = `ship:<id>`, den `arrivesDay`)
     a `posted_at`.
     Ves se dopočítá volající (stav v den `today`). Cíl, který už zanikl (`extinctDay`,
     `abandonedDay`), odeslání odmítne; cíl na cestě (`journey` – stěhuje se) taky
     (`SHIPMENT_TARGET_TRAVELLING`, i robota `sendCorvee` a muži `sendMen`; `canReceive` false) – správce
     Odvodů to zkusí znovu po příjezdu (`answerAbsentLevies`, jako souběh), neplnění nezapíše. Volající, který zámek držitele odesílatele
     (`shipmentLockOwner`) už drží, volá `sendShipmentLocked` – výkupné (`prisoners.ts`) drží zámek
     věznitele i plátce kolem platby i propuštění a zámek není reentrantní.
- **`reconcileShipments(deps, today)`** (`runWorldTasks`, worker 1× za minutu, pod `tryRun`
  zámkem držitele odesílatele; vrácená zásilka vyrazí zpět ve dni toho držitele – `offsets`,
  accounts.md – Posun času v úlohách světa): řádek bez `posted_at` – odesílající ves nese `shipmentId` → událost
  se dopíše (druhý zápis téhož `ref` se zahodí, doručí se právě jednou), jinak se ves neuložila a
  rezervace se zruší (zboží zůstalo doma); zapsané a nevyřízené řádky – událost je ve schránce cíle
  nespotřebovaná a cíl zanikl, nebo se cíl vydal na cestu dřív, než zásilka dorazila (`skipsArrival` –
  ves na cestě den příjezdu jen přeskočí) → zásilka se **vrátí odesílateli**, jinak se po spotřebování řádek
  vyřídí (`settled_at`). `ShipmentRepository.onTheWay(toVillageId)` = seznam „na cestě“ pro panel.
- **Příjezd do zaniklé vsi** (rozhodnutí návrhu Clauda): schránka spící vsi se nikdy nepoužije, takže
  zboží a lidé by beze stopy zmizeli a porušila by se bilance. Proto se vracejí odesílateli
  zpáteční událostí `ref = ship-back:<id>` v den `today + doba cesty`, v kronice odesílatele
  „Zásilka se vrátila z vsi …“ (`returned`). Je-li zaniklý i odesílatel, nemá komu a zásilka
  zanikne s ním.
- **Domů** (trade.md – Návrat výpravy; Martin 7. 12. 2026: „Ano, mají“): zásilka nese `purpose`
  a `arriveDay` (`dispatchShipment`); dá se otočit jen zásilka dávek (`'levy'`) před `arriveDay`
  (`turnHomeRefusal`). `turnShipmentHome(state, day, id)` (kopie): `turnedDay` = `day + 1`, `days`
  a `cost` do návratu nosičů – po zemi den otočení + cesta zpět se sněhem z nohy tam
  (`thereLeg`, jako výprava na trh – village-trade.md, Domů; zásilka uložená dřív dny cesty ven),
  člunem poměrem dní zpět a tam (tam = `arriveDay − startedDay`).
  Use-case `turnTripHome` (`TurnTripHomeDeps` – `shipments`, `now`,
  `dialogs`, `vassalages`) po uložení vsi `turnShipment(deps, record, { turnedDay, returnDay })`
  (`ShipmentRepository.byId`): `TravelRepository.turn` nohy `ship:<refId>:there/back`; nepoužitý
  příchod (`unconsumed`) → zpáteční událost `ship-back:<id>` na den návratu (`returned` + `turned` –
  kronika „Zásilka na cestě do vsi … se na rozkaz vrátila – …“), pak `withdraw` příchodu; řádek se
  vyřídí. Vrácená dávka = **neplnění** (`addBreach(vazalství, 'levy', dnes)` – vazalství z dialogu
  klíče `levy:<dialog>:<ves>`; jako odpověď s méně, než bylo domluveno). Pád po uložení vsi dokončí
  `reconcileShipments` (otevřený řádek s nepoužitým příchodem, výprava odesílatele s `turnedDay` –
  `turnedOf`), bez neplnění. Test `application/__tests__/turn-shipment-home.test.ts`.
- **Po konci vazalství** zásilka dojde: nezávisí na stavu vazalství, jen na řádku a události.
- **Tabulka** `shipment` (migrace `0023_shipment`): `id`, `from_village_id`, `to_village_id`,
  `bundle` (= `ShipmentBody`), `purpose`, `ref_id` (unique), `sent_day`, `arrives_day`, `posted_at`,
  `settled_at` (sloupec navíc oproti plánu – bez něj nejde poznat vyřízenou zásilku). Řádek mizí
  s kteroukoli vsí (`ON DELETE CASCADE`). `SettlementRepository.find(id)` přibyl pro polohu vsí.
- **Scéna**: `sceneExpeditions` (`apps/web/lib/caravan-view.ts`) vykreslí zásilku jako karavanu bez
  stezky po čáře od vsi ke kraji mapy ve směru `destination.firstStep` (`purchaseRoute`,
  `purchaseLine`); lidé a dobytek jdou jen tam, zpět nosiči bez nákladu, bez `trip` (jméno cílové vsi
  scéna nezná).

- **Člunem** (`dispatchShipment` – vstup `river`, `boatRoute` v `shipment.ts`; návrh Clauda): zásilka
  jede celá člunem, nebo celá po zemi. Člunem, když je zboží jen na kg (`boatKg`), ves má doma
  na něj čluny (`boatsFor`), cesta po řece nezdrží (`boatShipmentDays`), zásilka se vejde do meze
  člunů a buď ji po zemi ves nezvládne (mez po zemi), nebo člun ušetří práci (veslaři × dny cesty
  tam a zpět proti nosičům; při shodě po zemi – zlaté otisky). Výprava (`TradeExpedition.boats`)
  nese veslaře (`BOATS.crew` na člun) místo nosičů, `days` = cesta tam a zpět člunem, příchod
  zásilky do schránky podle `arrive` (po proudu dřív); čluny (`boatsAway`) se vrátí s výpravou.
  Vrácení zásilky odesílateli (táž doba cesty), robota a muži jdou dál po zemi (`shipmentDays`).

## Podmínky dohody (`terms.ts`, úloha 4.2)

`VassalTerms { tribute?; service?: { men, days }; targetVillageId?; reward? }` – uložené v
`vassalage.terms` (jsonb). `MacroBundle` (= tvar `MacroSpare`: makrokomodity, `people`, `laborDays`)
je dohodnutá dávka nebo odměna. V jednání jsou to řádky `TermItem` (`domain/negotiation/types.ts`):
`oath`, `tribute { goods }`, `service { men, days }`, `target-village { villageId }`, `reward { goods }`.
`checkBundle` / `checkTermLine` / `checkTermLines` hlídají čísla (nezáporná, celé kusy, meze
`termLimits`, dávka nesmí být prázdná, každý druh jednou), `termsOfLines` / `linesOfTerms` převádějí
řádky a podmínky. Doména jednání (`openRound`, `counterRound`) kontroluje řádky při každém kole.

- **Nová dohoda:** přísaha je povinná; přijetí založí dohodu s podmínkami celého kola
  (`EffectContext.terms`). Účinky nových druhů řádků jen kontrolují, zápis dělá přísaha.
- **Změna podmínek existující dohody:** kolo bez přísahy (`openRound({ withoutOath: true })`, v protinávrhu
  přísaha nesmí přibýt). Use-case ověří, že dohoda mezi rody trvá (`NO_AGREEMENT`). Přijetí volá
  `VassalageRepository.updateTerms(id, terms, expectedVersion)` (verze +1) **před** uzavřením jednání;
  do přijetí platí staré podmínky, odmítnutí a stažení dohodu nemění. Do kroniky obou rodů jde krok
  `terms-accepted`.
- **Cílová ves** musí patřit pánovi dohody (`checkTargetVillage` přes `WorldDirectory.entriesOf` –
  `NegotiateDeps.worldDirectory`); pán je přísaha `lord`, u změny `lordHouseId` dohody.

## Vypovězení (`application/renounce.ts`)

`renounceVassalage(deps, { playerId, vassalageId, message, now, today })` – smí kterákoli strana,
platí hned (`end(id, 'renounced', at)`; ostatní dohody obou stran trvají). Upozornění
`vassalage-renounced` dostane každý hráčský rod stromu kolem obou stran (`treeAround` nad hranami
`edgesNear` z obou konců do `noticeDepth`) právě jednou; payload je jen veřejný (id a jména rodů),
**vzkaz** má jen druhá strana. Kronika obou rodů dostane neutrální větu (`vassalage-renounced`).
Jádro `endAgreement` (vypovězení i porušený slib míru) dialogy dohody smaže, správu na ní stojící
ukončí a muže pána z ochrany vsí vazala pošle domů (`releaseProtection`, `RenounceDeps.guards` – web,
worker a doručení boje skládají z `gameDeps`) – přímo, bez registru háčků (ten se neměl kde naplnit,
smazán). Přímé ukončení dohody mimo `endAgreement` (odúmrť, konec rodu) a přerušení mezi koncem dohody
a návratem dožene pojistka při dopočtu vsi – viz war.md, Ochrana pánem.

## Neplnění

`VassalageRepository.addBreach(id, kind: 'levy' | 'repay' | 'summons' | 'judgment', day)` zvedne
`Vassalage.breaches`; neplnění dohodu **neukončí** (vassalage.md – Neformální výpověď), vidí ho pán
v panelu (zlomená pečeť s počtem). Svolání neplnění nezapisuje (groups.md, bod 29 – splnění posoudí
hráč; druh `summons` zůstává kvůli starším záznamům). Zásilka dávek otočená tlačítkem Domů je neplnění `levy`
(`turnTripHome` – Zásilky, Domů). DB zatím ukládá jen počet (druh a den drží port pro pozdější
záznamy; zapisují 4.4, 4.6, 6.13, 6.16).

## Data pro panel a výhled

`housePanel` (`application/house-panel.ts`) nově nese `agreements` (dohody hráčova rodu: podmínky,
neplnění, id pro vypovězení), `tree` (`PanelTreeNode` – celý strom vazalů pod hráčem, s hloubkou,
pánem, podmínkami, neplněním, hladem a štítem), `treeAbove` (`PanelAboveNode` – celý strom pánů nad
hráčem, jen veřejně; obojí viz Strom vazalů), `status` (hlad a
štít přímých pánů a vazalů) a `own.hunger` / `own.shield`. Hlad = nejhorší `VillageDigest.hunger`
aktivních vsí rodu, štít vlastního rodu = muži rodu od 16 let z veřejného rodokmenu (`serviceMen`;
raněné a muže ve službě odečte F6). Cizí rod (`status`, `tree`) jen odhadem `ServiceEstimate`
`{ low, high }` (groups.md – 12j; `domain/vassalage/service-estimate.ts` – `serviceEstimate(actual,
{ viewerHouseId, houseId, year })`, čísla `SERVICE_ESTIMATE`): šířka max(2, ¼ počtu), skutečnost
s pravděpodobností 0,2 o jednoho mimo, los stálý pro hráče, rod a herní rok. Základ u přímých
vazalů jsou muži schopní služby ze stavu jejich vsí (`HousePanelDeps.serviceMen` →
`houseServiceMen`, web `housePanelForPlayer`; do roku 1350 jen jezdci – groups.md, 12l), u ostatních
veřejný rodokmen. Web: `HouseView.status`
nese rozpětí (vlastní rod `low` = `high`), `WarPanel` u vazala „6–8“ (`war-vassal-shield`; do roku
1350 s koněm jako jezdci, u něj volba počtu nebo maxima a na koho se čeká – war.md, Svolání, web). Výhled pro formulář: `houseSpareOutlook` (`application/house-spare.ts`) – počítá
se **jen na vyžádání** (server action `houseSpare`), načítá stavy vsí rodu, odečítá dávky jiným
pánům. Akce serveru: `houseSpare`, `renounceVassalage` (`apps/web/app/game/actions.ts`,
`lib/house.ts`, vstupy `lib/house-input.ts`).

**Přehled domény** (záložka Doména, Martin 13. 12. 2026: „myslel jsem, že tam ty jednotlivá sídla
pod sebou necháš“, „některé vsi měly záporný přebytek“, „Ať tam je na to přepínač“):
`domainSpareOutlook(deps, { playerId, mode?, year?, today? })` (`application/house-spare.ts`, porty
`DomainSpareDeps` – i deník vsí `villageYears`) vrací `{ mode, spare, villages }`; `mode: DomainSpareMode = 'stock' | 'yearly'` (chybí = `stock`).

- **`stock` (zásoba nad pojistku):** `villages` = řádek každé živé vsi rodu (`DomainVillageSpare` – id, jméno,
  `spare`; vymřelé a opuštěné chybí; řazeno podle jména, pak id) s **bilancí** `villageBalance`
  (`domain/vassalage/spare.ts`) – stejné vzorce jako `villageSpare`, ale **bez ořezu na nulu** tam, kde záporná
  hodnota dává smysl: obilí (`grainOnHandKg` − pojistka − dluh z výprav, i ve vsi v hladu), seno (zásoba − zimní
  potřeba), víno nad roční potřebu, hřivny pod zásobu kováře a robota po odečtení rozestavěných staveb. Kusy
  dobytka a koní k prodeji, klády, kámen, mince, zlato a lidé zůstávají nejméně 0. `villageSpare` se **nemění**
  (ořezává a bere ho nabídka dávek). `spare` = součet bilancí vsí **bez dopravy** (`domainBalance` v
  `domain/vassalage/transport.ts`, schodek jedné vsi se odečte od přebytku jiné) **po odečtení dávek, které
  rod odvádí pánům** (`tributeOwed`; lidé a vazalové beze změny, nejméně 0). **Dávky pánům se odečítají jen ze
  součtu** (dávka není vázaná na ves odesílatele) – řádky sídel jsou hrubá bilance, řádek součtu čistý.
- **`yearly` (roční přírůstek, Martin 13. 12. 2026: „Dej tam select s jednotlivými roky – třeba 50 let
  zpátky. Za minulé roky hodnoty známe, za letošní rok dáme ten odhad…“ – „prostě spočítej přírůstek obce za
  rok – to nejlíp značí ekonomickou výkonnost“):** vstup `year?` (chybí nebo není v minulosti = letošek) a
  `today?` (herní den hráče – letošní rok; chybí = rok nejpozději dopočtené vsi). Výsledek nese navíc `year`
  a `currentYear`. Přírůstek vsi = **změna skutečných zásob** všech 16 položek (`villageInventory` v
  `domain/vassalage/stock.ts`, rozdíl `stockGrowth`): zásoby na konci roku − zásoby na konci předchozího roku
  z deníku vsí (`VillageYearLog.stocksOf(villageIds, year − 1, year)` – port v `application/villages.ts`,
  adaptér `createVillageYearLog` v `packages/db/src/adapters/village-repository.ts`, čte `village_year.data.stock`).
  **Letošek** („letos zatím“ – návrh Clauda) = dnešní zásoby vsi (`villageInventory(state, state.lastDay)`) −
  zásoby z konce loňska. Ves bez obou údajů má `spare: null` (pomlčky), `spare` = součet přírůstků vsí s údaji
  (`sumSpare`; `null`, když žádná nemá). Odvody, obchod ani zásilky se nepřičítají a dávky pánům se
  neodečítají (už odešly ze zásob). Zásoby (`villageInventory`, celá čísla dolů): obilí i zrno ve snopech,
  seno, krávy stáda, voli v ohradách (mladí × vycvičení), koně, klády, kámen, víno, mince, zlato, hřivny;
  lidé – dospělí muži a ženy (i starci, děti ne) a rodiny = ženatí muži se ženou ve vsi; robota = společná
  práce vsi za rok `yearlyCommonLabor × 365` bez odečtu rozestavěných staveb (návrh Clauda) – přírůstek
  roboty je tedy změna roční kapacity práce vsi.

Server action `domainSpare({ mode, year? })` (`app/game/actions/house.ts` → `domainSpareForPlayer` v
`lib/house.ts`, letošní rok z `playerToday`), jen na vyžádání při otevření záložky, při přepnutí režimu a při
výběru roku. Dřívější „Jídlo domény v panelu“
(`HousePanelData.domainFood`) zrušeno – nahradila ho záložka Doména.

Rozhraní podmínek (ikony, formulář s výhledem, Nové podmínky, Vypovědět): [web-ui.md](web-ui.md) – „Podmínky vazalství v panelu“.

## Strom vazalů (`domain/vassalage/tree.ts`, `house-panel.ts`, `house-actions.ts`, family-tree.md)

Celý strom bez meze pater i počtu (Martin 12. 12. 2026: „Celý strom“): dolů vazalové až k rodům bez
vazalů, nahoru páni až k rodům bez pána. Dřívější mez 6 pater zmizela.

- **Data:** `VassalageRepository.edgesAbove(houseId)` / `edgesBelow(houseId)` – živé hrany stromu
  po směru od rodu. Adaptér: `WITH RECURSIVE` jen po směru bez sloupce hloubky (`UNION` zahodí už
  nalezený rod, kruh dotaz zastaví), krok rekurze `CROSS JOIN LATERAL (… OFFSET 0)`, aby šel po
  indexu (`vassalage_vassal_alive_idx`, resp. `vassalage_pair_alive_uq`) – bez toho plánovač u malé
  tabulky v každém kroku prohledal celou tabulku (řetěz 1 000 rodů 200–570 ms). Hrany mimo strom
  nevrací (druhý pán rodu ve stromu dolů chybí), pořadí podle vzniku dohod (`since_at`, `id`).
  `edgesNear` zůstává pro jednání a akce (`wouldBeMutual`).
- **Doména:** `treeAbove` (zrcadlo `treeBelow`, každý rod jednou) a `vassalTree` (směr
  `'above'` / `'below'`) → `VassalTreeNode { houseId, depth, parentHouseId, repeat? }` po patrech.
  Každá dohoda je jeden výskyt: rod pod dvěma rody stromu je tam dvakrát, rozvine se jen první
  (nejblíž kořeni, při shodě podle pořadí hran), další výskyt a kořen přes kruh nesou `repeat`
  a dál nepokračují – výskytů je nejvýš tolik, kolik je hran.
- **Panel:** `tree` z `vassalTree(edgesBelow, own, 'below')` s `repeat`; podmínky a neplnění z dohody
  pána uzlu (`activeOf` jednou na pána – `recordsOf`; páruje se podle hrany pán > vazal – `edgeKey`,
  takže rod pod dvěma pány má u každého výskytu svou dohodu), hlad a štít jako dřív. `treeAbove`
  (`PanelAboveNode { house, depth, childHouseId, repeat? }`) jen `PublicHouse` – podmínky cizích
  dohod nad hráčem nenese. Rody obou stromů jdou do adresáře (`entriesOf`) a NPC jmen
  (`npcHeadNames`) jako ostatní rody panelu; `lords`, `vassals`, `agreements` beze změny.
- **Akce na klik:** `panelActionsOf(deps, own, houseIds, now)` (důvody `canOpen`, blokování, opověď
  války – `warReason`) počítá `actions` řádku Hráči; `houseActions(deps, { playerId, houseId })`
  totéž pro jeden rod stromu – null pro vlastní rod, rod s přímou dohodou (má tlačítka dohody)
  a hráče bez rodu. Panel tak akce pro celý strom při každém obnovení nepočítá.
- **Změřeno (12. 12. 2026, `vassalage.db.test.ts`, vytížený stroj, 5 běhů po zahřátí):** 1 000 rodů –
  řetěz `edgesBelow` 4–10 ms, `edgesAbove` 3–13 ms; kruh (řetěz + hrana zpět ke kořeni) `edgesBelow`
  3–10 ms, `edgesAbove` 4–7 ms; široký strom (10 vazalů na pána, 4 patra) `edgesBelow` 4–8 ms,
  `edgesAbove` z listu 1–8 ms.

## Roční Odvody (`application/annual-levies.ts`, `dialogs.ts`, `domain/vassalage/levy.ts`, úloha 4.4)

Pravidla: [vassalage.md](../design/vassalage.md) – „Roční dialog 1. 11.“.

- **Dialogy** (`dialog`, migrace `0024_dialog`): `key` jedinečný (`levy:<vazalství>:<rok>`), `ref_id` = vazalství,
  `year` (rok 1. 11., při čekání se posune), `years` (za kolik let), `status` `open` / `answered` / `dropped`.
  Port `DialogRepository` (`openOnce`, `openFor`, `bumpYears(key, toYear)`, `listOpen`, `byId`, `answer(id, expected)`,
  `dropFor(refId)`), adaptér `db/adapters/dialog-repository.ts`, in-memory `__tests__/in-memory-dialogs.ts`.
  Odchylky od plánu: sloupec `ref_id`, `bumpYears` bere cílový rok (podmíněně, opakování nic nepřičte).
- **Otevření:** `openAnnualDialogs(deps, { today })` v `runWorldTasks` (`deps.levies` ve workeru, 1× za minutu). Rok =
  poslední 1. 11. do dne vazala (dlužníka, plátce – `offsets`, posun času hráče; doběhne po výpadku); vazalství s `tribute` a `sinceDay` před tím 1. 11. Čekající dialog
  z minulého roku → `bumpYears` + `addBreach(id, 'levy', 1. 11. zmeškaného roku)` za každý zmeškaný rok, nový nevzniká.
  Vazal dostane upozornění `levy-pending`.
- **Odpověď:** `answerLevy(deps, { playerId, dialogId, lines, split, message, today })`. `split` = svazek po vsích rodu
  (cizí a spravované vsi se odmítnou – `settlements.listActive(hráč)`), `lines` = totéž po řádcích (`LEVY_GOODS`) a musí
  sedět se součtem. `sendSplit` (i splátka a obchod): napřed `prepareVillage` všech vsí (dopočet do dneška) a ověření
  všech nanečisto (`sendShipment` / `sendCorvee` s `dryRun` – chyba kterékoli vsi vrátí chybu dřív, než cokoli
  odejde), pak po vsích `sendShipment` s `refId` `levy:<dialog>:<ves>` (zámky po sobě; opakování po pádu nic
  nezdvojí). Zápis počítá z toho, co opravdu odešlo (`sentSplit` – uložené zásilky `bundleOfShipmentBody` a lidé na
  robotě), i když hráč po přerušení rozdělí jinak. Až potom `dialogs.answer(id, 'open')` – vítěz
  zapíše kroniku obou rodů (`ChronicleEvent` `levy`: „Ctibor odvedl pánu Bořivoj: 100 z 150 kg obilí.“), upozornění
  pánovi `levy-sent` (`vassalName`, `parts`, `arrivesDay`, `years`, `message?`; bez id účtů) a méně než domluveno =
  `addBreach`. Domluveno = roční dávka × `years`. Posílat víc smí. Cíl = `terms.targetVillageId`, jinak sídelní ves pána.
  Výsledek `{ ok: true, arrivesDay, boats?, dialog, parts, short }` (i u splátky a obchodu).
- **Napřed mince** (`domain/vassalage/coin-levy.ts`; vassalage.md – Makrokomodity, Napřed mince): řádky
  `VASSALAGE.coinFirst.goods` (obilí, dobytek, koně za cenu klisny, klády, kámen, víno, zlato, hřivny – ne seno, lidé,
  robota) ves platí napřed mincemi za cenu dne na trhu vsi – `levyCoinPrices(state.market)` = `coinPriceOf` (cena ×
  hladina; trh bez zápisu výchozí ceny). `payWithCoins(mince domluvené, chybějící řádky, vsi)`: mince vsí v pořadí rodu
  (`houseVillages`) nejdřív na domluvený řádek mincí, zbytek platí řádky v pořadí `LEVY_GOODS` celými díly (obilí
  po `grainStepKg` 0,1 kg, ostatní po kusu), mincí nahoru (ves nikdy nedá víc, než má). Předvyplnění
  `coinFirstSplit(agreed, vsi s cenami, suggestSplit | spareSplit)` – mince z výhledu (`spare.coins` = všechny), zbytek
  zboží rozdělí `splitOf` jako dosud; ves bez mincí odvede jako dosud. Kontrola po odeslání `settleLevy` / `levyParts`
  (chybějící zboží proti odeslaným mincím, stejný výpočet → předvyplněné je vždy splněné), `levyShort(parts)` = neplnění.
  `LevyPart` u řádku zaplaceného mincemi nese `coins` a `byCoins` (kronika „150 z 150 kg obilí (40 mincí a 30 kg
  obilí)“; řádek mincí ukáže jen mince, které nešly za zboží). Ceny pro kontrolu `coinSenders` – stav vsí po dopočtu
  a zásilce (`pricesOf`). `levyDialogs({ playerId, today? })` s `today` vsi rodu nejdřív dopočítá (web posílá den
  hráče – ceny a přebytek jako při odpovědi). Platí pro `levy` a `repay`; obchod, poplatek, tribut z míru a rozsudek ne.
- **Vypovězení:** `renounceVassalage` volá `deps.dialogs?.dropFor(vazalství)` – dialog zmizí (přímo v use-casu).
- **Data pro rozhraní:** server action `levyDialogs()` → `{ dialogs: LevyDialogView[] }` (`dialogId`, `vassalageId`,
  `lordHouseId`, `lordName`, `years`, `agreed: MacroBundle`, `villages: { villageId, name, suggested: MacroBundle,
corveeHands, coinPrices? }[]`);
  předvyplnění `coinFirstSplit` + `suggestSplit` podle přebytku (menší z přebytku a dopravy, `houseSpare`), počítá se
  jen na vyžádání. Dialog ukáže řádek mincí, i když domluvený není (`agreedSlots`), a u řádku zboží díl zaplacený
  mincemi (`coinCover` → `levyParts` jako server; `levy-<dialog>-coins-<řádek>`, popisek „Mincemi: 120 kg za 40 mincí“).
  `answerLevy({ dialogId, lines: [{ good, amount }], split: { <villageId>: MacroBundle }, message? })` →
  `{ ok: true, arrivesDay } | { error }`. Kód: `apps/web/lib/levies.ts`, vstup `lib/house-input.ts`
  (`parseAnswerLevyInput`), texty `lib/levy-labels.ts`, `lib/player-notices.ts`.
- **Rozhraní:** dialog `hud/LevyDialog.tsx`, popis v [web-ui.md](web-ui.md) – Dialog Odvody. `housePanel` nese u každé
  dohody `PanelAgreement.levyYears` (otevřený dialog Odvody k vazalství – `dialogs.openFor(vazalství, 'levy')`; null =
  nečeká), z toho přesýpací hodiny u vazala v panelu pána a pečeť u knihy v liště.

## Správce za nepřítomného hráče (absence.md – Povinnosti vazala, když hráč nehraje)

Lhůty `ABSENT_VASSAL` (`domain/vassalage/rules-absence.ts`): Odvody 60 dní od 1. 11., Svolání 30 dní
od svolání, jednání 365 dní od posledního kola. Vše jsou úlohy světa v `runWorldTasks` (worker):
`stewards: { levies: LevyDeps; summons: SummonsDeps }` (`prepareVillage` = `loadVillage` s dopočtem
a uložením) a `negotiationExpiry`. Lhůty a odpovědi jdou ve dni hráče (`offsets` – accounts.md, Posun
času v úlohách světa): Odvody ve dni vazala, lhůta Svolání ve dni pána, který svolal, odpověď ve dni
vazala, jednání ve dni strany, která má odpovědět. Pořadí: Odvody správce **před** `openAnnualDialogs` (loňský dialog
nenaroste), Svolání správce **před** `lapseSummons`, pak `expireNegotiations`.

- **Odvody** – `answerAbsentLevies(deps, { today })` (`annual-levies.ts`): otevřené dialogy
  `levy` / `repay` / `tribute-send` (`openOfKind`) od dne `levyStewardDay(dialog)` (1. 11. roku
  dialogu + lhůta). Po hráčích, nejvýš `ABSENT_LEVY_PLAYERS_PER_CALL` (10, `limit`) za volání – zbytek
  příští volání úloh světa, ať dopočet vsí nestojí smyčku workeru: dopočet všech vsí rodu do dneška, pak po dialogu znovu výhled
  (`dialogViews` se `spareSplit` – jako `suggestSplit`, ale z každého zboží nejvýš součet přebytků
  vsí, `domain/vassalage/levy.ts`) a odpověď `answerDialog(..., steward = true)` – stejná cesta
  jako `answerLevy` (zásilky, kronika, neplnění při míň). Pánovi jde `levy-sent` se `steward: true`,
  vazalovi `levy-steward` (`lordName`, `kind`, `parts`, `short`, `arrivesDay`; `short` z výsledku odpovědi – napřed
  mince, starší upozornění bez něj čte web po řádcích). Správce platí napřed mincemi stejně (`coinFirstSplit` se
  `spareSplit`). `LevyDialogView.stewardDay` →
  přesýpací hodiny v `LevyDialog` (`levy-<dialog>-wait`) s datem.
  Selže-li odeslání chybou, která se sama nespraví (vše kromě `SHIPMENT_RACE` z `shipments.ts`
  a už uzavřeného dialogu), odpoví správce prázdně – „nic neodvedl“ = neplnění; dohoda, která už
  neplatí (bez výhledu nebo `LEVY_ENDED`), dialog zahodí (`lapse`); souběh se zkusí příští kolo.
- **Svolání** – `answerAbsentSummons(deps, { today })` (`summons.ts`): otevřená svolání hráčů od
  `summonsStewardDay(dialog)` (`SummonsBody.openedDay` + lhůta – u svolání, které nesl posel, od
  doručení; starší svolání bez `openedDay` od 1. 1. roku dialogu). Válka musí trvat, vazalství také (jinak nic – propadne `lapseSummons`). Dopočet
  vsí rodu, `serviceMenOf` (muži rodu doma a zdraví, nejzdatnější první), prvních `men` →
  `dispatchSummons` se `steward` (v těle odpovědi `steward: true`, pánovi `summons-sent` se
  `steward`), vazalovi `summons-steward` (`name` = pán, `men`); do kronik obou zápis `summons-sent`
  se `steward` („Správce za Ctibora poslal na svolání 2 muže.“). NPC svolání zůstávají na
  `stepSummons`. Skončilá dohoda svolání zahodí (`lapse`); cílová ves, která nepřijímá
  (`canReceive` – zanikla, nemá sídlo), = správce nikoho nepošle; neplnění se nezapisuje
  (groups.md, bod 29). `SummonsDialogView.stewardDay` → datum v popisku rohu
  svolání.
- **Jednání** – `expireNegotiations(deps, { now, today })` (`negotiation-expiry.ts`): port
  `NegotiationRepository.allOpen()` (adaptér: `status = 'open'`, nejstarší první), herní den kola
  přes `dayOf` (`worldDayOf`). Bez žádostí nováčka (`newcomer`). V transakci `getForUpdate` – jen
  když je pořád otevřené a bez nového kola – `setStatus('expired')` (nový stav v
  `StoredNegotiationStatus`, sloupec je text – bez migrace; `domainOf` ho bere jako skončené),
  upozornění `negotiation-expired` oběma; po transakci kronika `negotiation` krok `expired`
  (`actor` = autor posledního kola). Pauza po odmítnutí se nezapisuje.
- **Testy:** `annual-levies.test.ts` a `summons.test.ts` (blok „správce za nepřítomného vazala“ –
  lhůta, přednost hráče, míň není neplnění, konec války), `negotiation-expiry.test.ts`, `levy.test.ts`
  (`spareSplit`), db `negotiation-repository.db.test.ts` (`allOpen`, `expired`).

## Lidé a robota (`domain/vassalage/guests.ts`, `application/shipments.ts` – `sendCorvee`, úloha 4.5)

Pravidla: vassalage.md – Lidé a robota; nepřítomní a hosté v simulaci: [village-core.md](village-core.md)
– Nepřítomní a hosté. **Lidé** (rodiny, muži, ženy) jdou natrvalo zásilkou (`dispatchShipment` –
`emigrantGroups`, muži rodu ne), **robota** (`laborDays`) dočasně – lidé zůstávají ve stavu domovské vsi.

- **Koho ves pošle** – `corveeWorkers(state, day)`: dospělí od `VASSALAGE.corvee.fromAge` (16), kteří
  dnes pracují (ne zranění, ne už pryč), mimo dvorec vojvody, ne muži rodu ani jejich ženy. Po kolech –
  v kole nejvýš jeden z domu, napřed domy s nejvíc pracujícími dospělými, v domě svobodní, pak nejmladší;
  dům si nechá aspoň jednoho pracujícího dospělého (návrh Clauda).
- **Kolik lidí a dní** – `corveeStints(laborDays, hands)`: tolik lidí, aby nikdo nepracoval víc než
  `maxStintDays` (30), dny rovným dílem, zbytek po dni prvním; součet přesně `laborDays`. Ves, která
  tolik lidí nemá, je pošle déle, nejvýš `maxDaysPerPerson` (365) – jinak `CORVEE_NO_HANDS`.
- **Odeslání** – `dispatchCorvee(state, day, { laborDays, travelDays, homeVillageId, hostVillageId,
hostName, refId })` (vstupní stav nemění): `sendAway` s `away = { kind: 'labor', untilDay: day +
2 × cesta + d, hostVillageId, refId }`, hosté `untilDay = day + cesta + d` – **cesta se do dní
  nepočítá**; kronika `people-away`. `corveeGuests(state, input)` pozná už odeslanou robotu podle `refId`.
- **Use-case** `sendCorvee(shipmentDeps, { fromVillageId, toVillageId, laborDays, refId, today })` pod
  zámkem držitele odesílatele: cesta = `shipmentDays(shipmentStages(…)).arrive` – tempem výprav
  jako zásilka (Martin 5. 12. 2026: „ano, zpomal i je“; totéž `sendMen` – služba a ochrana –
  a stráž domů `sendGuardsHome` z odvolání `recallProtection` i ze vzdání vsi), uloží ves
  (verzovaně, 5 pokusů) a zapíše `guests-arrive` do schránky pána v den příchodu (`ref` =
  `guests:<refId>:<domovská ves>` – ochrana jedné vsi sdílí `refId` mezi vsemi pána). Opakování (pád mezi uložením a zápisem, dvojklik) lidi znovu nepošle, jen dopíše
  událost. Bez řádku v `shipment` – když cíl zanikne, lidé se vrátí sami v den `untilDay`.
- **Jídlo na cestu** (plán 2026-12-05-travel-tempo – Úloha 13; Martin 6. 12. 2026: „Ano“ –
  vassalage.md, Svolání – Cesta a jídlo): `away.atHostFrom` (den příchodu k hostiteli) a
  `atHostUntil` (odchod od něj) – mimo tyto dny jí člověk ze zásob domova (`foodNeedPerDay` –
  `onTheRoad` v `people.ts`), u pána nejí doma. Zapíše je odeslání: `dispatchCorvee` (od
  `day + cesta` do `untilDay` hosta) a `sendMen` (od `arrivesDay`; služba do `guestUntil`, ochrana
  bez konce). Ochraně dá `atHostUntil` až propuštění – `away-ends` (`endAway(…, leftHostDay)` = den
  události; výprava a tažení bez `atHostFrom` ho nedostanou). Bez převodu: nepřítomnost uložená
  dřív (bez `atHostFrom`) na cestě nejí jako dřív.
- **Registr cest** (plán 2026-12-05-travel-tempo – Úloha 6; world.md – Registr cest):
  `peopleLegPlans(state, { refId, homeVillageId, departDay, stages })`
  (`domain/vassalage/people-legs.ts`) – z lidí s `away.refId`: noha tam `<refId>:<ves>:there`, zpět
  po skupinách podle `away.untilDay` `<refId>:<ves>:back:<den>` (robota vrací lidi ve dvou dnech –
  zbytek dní prvním), končí na začátku dne návratu; bez `untilDay` (ochrana) jen tam. Posádka
  `peopleParty` – lidé a koně, na kterých jedou (`away.horseId`). `sendCorvee` i `sendMen` je zapíší
  po zápisu `guests-arrive` (i při opakování). Ochrana a stráž zpět až s propuštěním:
  `sendGuardsHome(deps, { …, route })` (`route` { `home`, `host`, `stages` } – úseky od domova
  k chráněné vsi; null = sídlo bez mapy světa, doma hned) spočte `away-ends` ze `shipmentDays`
  a zapíše `guardsLegPlan` (`<refId>:<ves>:back:<den>`); volá ho `recallProtection` (registr
  z `ProtectionDeps.shipments.travel`), konec dohody (`releaseProtection`, `releaseEndedProtection`)
  i vzdání vsi (`SurrenderDeps.travel`).
- **Odvody** – `answerLevy` pošle u každé vsi zboží a lidi zásilkou (svazek bez `laborDays`; prázdný
  se neposílá) a robotu `sendCorvee` s `refId` `levy:<dialog>:<ves>:corvee`; `arrivesDay` = nejpozdější
  příchod. `LevyDialogView.villages[].corveeHands` = kolik lidí může ves poslat (`corveeWorkers` v den
  `lastDay`; u splátek 0) – dialog u řádku Robota ukáže u každé vsi „lidé × nejvýš dní“
  (`corveeStints`), ves bez lidí varuje v popisku.

## Přijetí jednání a schránka účinků (`negotiate.ts`, `acceptance-outbox.ts`, audit A2)

- `acceptNegotiation`: v jedné transakci ověření, zápis přijetí a účinky v transakci (vazalství,
  podmínky, správa, nováček, upozornění) a navíc **schránka účinků** (`putOutbox`, tabulka
  `negotiation_outbox`, migrace `0048_negotiation_outbox`) – co se dřív dělalo až po commitu:
  zánik ostatních žádostí nováčka, pomoc (`sendAid`), dar odúmrti, výkupné, mír (propuštění,
  postoupení vsí, dialogy poplatku), dialogy obchodu a kronika. Obsah je `Accepted` (JSON bez
  `Date`, rody jako `HouseRef`) s verzí uloženého tvaru `v` (`ACCEPTED_VERSION` = 1 – měnit jen
  zpětně kompatibilně; neznámou verzi provedení odmítne výjimkou), jedna schránka na jednání.
- **Nájem místo zámku** (audit A2, kolo 1 – I1, migrace `0049_negotiation_outbox_lease`): kdo
  schránku provádí, drží nájem (`claim`, `next_at` podle hodin databáze). Převzetí je jeden
  `UPDATE … RETURNING` (jen s prošlým `next_at`, nebo s vlastním nájmem) a spojení se hned vrátí –
  během účinků se nedrží žádné spojení hlavního poolu a výpadek spojení nájem neuvolní. Nájem
  `ACCEPTANCE_OUTBOX_LEASE_MS` (60 s) adaptér během účinků obnovuje každou třetinu
  (`renewLease`); po pádu procesu vyprší. Výjimka z účinků zvýší `attempts`, zapíše `last_error`
  a odloží `next_at` (`acceptanceOutboxRetryMs`); čísla v `docs/code/worker.md` – Úlohy světa.
- Web drží nájem už od zápisu v transakci (`putOutbox` vrací nájem, `clock_timestamp()` – lhůta
  od zápisu, ne od začátku požadavku) a po commitu schránku hned provede (`withOutbox` s nájmem):
  `deliverAcceptance`, pak `chronicleAcceptance`, po návratu smazání. Zamyká se jen řádek
  schránky, ne jednání (cizí klíče účinků by na zámku jednání čekaly).
- Spadne-li web mezi commitem a smazáním, schránku dokončí worker: `deliverPendingAcceptances`
  (úloha `runWorldTasks` s vlastní ochranou, jednou za minutu) bere jen schránky s prošlým
  nájmem i odkladem (`pendingOutboxes` – napřed s nejméně pokusy, zaseklé neblokují nové), nejvýš
  50 za krok; účinky jdou ke dni kroku, kronika ke dni přijetí (`Accepted.day`). Chyba jedné
  schránky ostatní nezastaví, vyhodí se na konci a schránka počká na odklad. Po
  `ACCEPTANCE_OUTBOX_MAX_ATTEMPTS` výjimkách se nebere – zůstane v tabulce pro ruční zásah
  (`attempts`, `last_error`) a worker to zapíše do logu.
- **Závislosti účinků** skládá `acceptanceDeps` (`packages/server`) pro web i worker:
  `AcceptanceDeps` má povinné členy `ACCEPTANCE_EFFECT_DEPS` (`aid`, `dialogs`, `escheatGift`,
  `cede`, `ransom`). Chybí-li účinku za běhu, je to výjimka (`needed`) – nic se tiše nepřeskočí.
- Výsledek pro hráče je jako dřív: selhání pomoci nebo výkupného (věcný důvod) schránku uzavře
  (smaže) bez dalších účinků a kroniky a web vrátí důvod; neopakuje se. Výjimka schránku nechá.
- **Každý účinek je idempotentní** – po pádu se schránka provede znovu celá:
  - žádosti nováčka: `closeNewcomerRequests` jde v jedné transakci, uzavřené přeskočí;
  - pomoc: zásilka s klíčem `aid:<jednání>` (`sendShipment` dokončí rozdělanou, hotovou vrátí);
  - dar odúmrti: `giveEscheatPart` – `moveVassal` nezaloží dohodu, která už stojí, a starou ukončí
    až poslední; `transferVillages` je podmíněný (`transferHolder`) a převzetí idempotentní;
  - výkupné (`ransomHooks`): odešla-li zásilka `ransom:<jednání>`, neplatí se znovu, jen se dokončí
    propuštění; `conclude` s `resume` při stejném zapsaném rozhodnutí dopíše události vsí
    (jedinečné `ref`), stejně propuštění v míru;
  - postoupení (`cedeVillages`): příchody mužů mají `ref`, vsi už u nového držitele dokončí
    `finishCeded` (převzetí a zapnutí správce);
  - dialogy poplatku a obchodu: `openOnce` s klíčem `fee:` / `trade:<jednání>:<rod>`;
  - kronika: `chronicleHouses` s klíčem `neg:<jednání>:<kola>:…` / `war-peace:<jednání>`.
- Testy: `acceptance-outbox.test.ts` (pád v prvním účinku, po něm, před smazáním, selhání pomoci,
  souběh webu a workeru, odklad a vyčerpané pokusy, zaseklá a nová schránka, chybějící závislost,
  úlohy světa), pády v `escheat.test.ts`, `prisoners.test.ts`, `peace.test.ts`; adaptér
  v `negotiation-repository.db.test.ts` (zápis v transakci a nájem od zápisu, převzetí po konci
  nájmu, odklad a pořadí, souběh s obnovou nájmu, ukončené spojení, pool o 1 spojení);
  skládání `acceptances.test.ts` (`packages/server`).

## Pomoc a půjčky (`domain/vassalage/loan.ts`, `application/loans.ts`, `negotiate.ts`, `annual-levies.ts`, úloha 4.6)

Pravidla: [vassalage.md – Pomoc na žádost](../design/vassalage.md). Vazal musí o pomoc požádat; pán dá dar, nabídne půjčku se
splátkami, nebo odmítne. Půjčka je samostatná dohoda – trvá i po vypovězení vazalství.

- **Řádky jednání** (`AidLine` v `loan.ts`, součást `TermItem`): `aid-request { bundle, villageId }` (vazal, kam),
  `gift { bundle, fromVillageId, toVillageId? }`, `loan { …, schedule: LoanInstallment[] }` (`{ year, goods: MacroGoods }`).
  `toVillageId` je **odchylka od plánu** (volitelné; bez něj ves hlavy rodu příjemce). Jednání o pomoci nemíchá jiné řádky
  (`termLinesOf` aid řádky vynechává – přijetí **nesahá** na podmínky vazalství, `updateTerms` se neruší). První kolo je
  vždy žádost vazala; žádost samu přijmout nejde (`NEGOTIATION_EFFECTS['aid-request'].check`), pán odpovídá protinávrhem
  (dar / půjčka), vazal půjčku přijme / odmítne / dá protinávrh (jiný kalendář). Dohoda mezi rody musí trvat při každém kole
  (`checkAidRound` v `negotiate.ts`: vsi z řádků patří těm, kdo je uvádějí).
- **Hodnota** (`installmentValue`): kg obilí z `TRADE_GOOD_VALUES`; seno `VASSALAGE.loan.hayValueKg` = 0,25, kůň
  `horseValueKg` = cena klisny (návrh Clauda). `dueValue(schedule, rok)` je kumulativní dluh splatný do roku, `overdueDebt`
  zbývá po zaplacení, `remainingDebt` celkově.
- **Přijetí:** v transakci jednání se jen zapíše půjčka (`tx.loans.create`, jedinečné `negotiation_id` → jedna půjčka při
  souběhu). **Po transakci** `sendAid` pošle `sendShipment` z `fromVillageId` (pod zámkem držitele té vsi; `refId` =
  `aid:<jednání>` → jediná zásilka; doveze, kdo posílá). Nepodaří-li se zásilka, půjčka se zruší
  (`cancelOfNegotiation`) a přijetí vrátí důvod. Kronika: `negotiation` kroky `aid-gift` / `aid-loan`. Bez `NegotiateDeps.aid`
  dar ani půjčku přijmout nejde (web i worker ho dostanou z `acceptanceDeps` v `packages/server`).
- **DB:** `schema/loan.ts` (`loan`: věřitel a dlužník – rody, ves věřitele a dlužníka, `principal`, `schedule`, `paid_kg`,
  `breaches`, `status`), migrace `0025_loan.sql`, adaptér `loan-repository.ts` (`pay` přičítá v jednom UPDATE a při dosažení
  celku splatí), `GameDeps.loans`.
- **Splátky v Odvodech:** `openAnnualDialogs` (s `deps.loans`) 1. 11. otevře dlužníkovi dialog `repay` (klíč
  `repay:<půjčka>:<rok>`, `refId` = id půjčky; jen půjčka starší než 1. 11., s dluhem po splatnosti); čekající dialog naroste
  a každý zmeškaný rok zapíše neplnění (`repayBreach`). `levyDialogs` vrací `LevyDialogView.kind = 'repay'` (`owedKg`,
  `loanId`), `answerLevy` odpověď předá `answerRepay`: zásilky do vsi věřitele (`purpose: 'repay'`), zaplacená hodnota
  `repaidValue(domluvené, odesílatelé)` → `loans.pay` (jiné zboží platí podle hodnoty `installmentValue`; mince napřed
  zaplatí chybějící zboží splátky za ceny trhu vsi a započtou se jeho hodnotou, mince navíc za cenu obilí na trhu vsi;
  domluvené zboží `repayAgreed` = splatné splátky, po částečné splátce dluh v obilí), míň než dluh = `repayBreach`
  (`loans.addBreach` + `addBreach(id, 'repay', den)` u vazalství, **jen pokud mezi rody trvá**). Upozornění pánu = `levy-sent`
  s `loan: true` (kronika splátky se nepíše – odchylka). Vstup hráče do dialogu je upozornění `levy-pending` (`loan: true`).
- **Vymření dlužníka** (háček pro 4.10): `onHouseEnded(deps, houseId, at)` v `loan-house-ended.ts` – rod **bez pána** →
  jeho živé půjčky se zruší a dialogy splátek zmizí; rod s pánem dluh nechává (řeší nástupnictví a odúmrť v 4.10).
- **Testy:** `domain/vassalage/__tests__/loan.test.ts`, `application/__tests__/aid-loans.test.ts` (in-memory
  `in-memory-loans.ts`), db `loan-repository.db.test.ts` (souběžné přijetí → jedna půjčka), e2e `multiplayer.spec.ts`.

## Obchod mezi hráči (`domain/negotiation/trade.ts`, `negotiate.ts`, `annual-levies.ts`, úloha 4.7)

Pravidla: [vassalage.md – Hospodářství mezi hráči](../design/vassalage.md). Obchod je samostatné jednání mezi dvěma rody
(vazalství nevyžaduje), kolo za kolem jako ostatní; po přijetí si každá strana pošle svoje, nic se nevynucuje.

- **Řádek** `TradeLine` v `types.ts` (součást `TermItem`): `trade { give, get, fromVillage }`; `give` posílá autor kola,
  `get` druhá strana, `fromVillage` = rod → jeho ves odeslání (bez záznamu ves hlavy rodu; počítá se i jako cíl příjemce).
  `checkTradeLine` / `checkTradeItems` (`trade.ts`): jen makrokomodity (obilí, seno, dobytek, koně, klády – lidé a robota
  ne, `checkAidBundle`), obě strany neprázdné, jediný řádek v kole. Mikrokomoditu (hrnce, železo…) odmítá už parser
  `parseTermItems` (neznámý klíč ve svazku). `termLinesOf` obchod vynechává.
- **`negotiate.ts`:** `openNegotiation` / `counterNegotiation` obchod nepodmiňují dohodou ani přísahou; `checkTradeRound`
  hlídá, že ves z `fromVillage` patří uvedenému rodu, a protinávrh nesmí změnit druh jednání (obchod × ostatní).
  `acceptNegotiation` otevře **dva dialogy `trade-send`** (`openTradeDialogs`, klíč `trade:<jednání>:<rod>`, tělo
  `{ fromHouseId, toHouseId, toVillageId, goods }`; potřebuje `deps.dialogs`, po transakci) a oběma pošle upozornění
  `levy-pending` s `trade: true` (v transakci). Kronika: krok `trade-accepted`.
- **Odeslání:** `answerLevy` rozpozná `trade-send` (`answerTrade`): zásilka z každé vsi rodu `purpose: 'trade'`, klíč
  `trade:<dialog>:<ves>` (doveze ten, kdo posílá); celé, míň, nebo nic; lidé a robota odmítnuti. Druhé straně jde upozornění
  `levy-sent` s `trade: true`, `parts` (odeslané řádky), `arrivesDay` a `short` (poslal míň, než bylo domluveno). Neposlaná
  část se nevymáhá ani nezapisuje jako neplnění. `levyDialogs` dává pohled `kind: 'trade-send'` (`agreed` = co poslat,
  `lordName` = druhá strana).
- **Testy:** `application/__tests__/player-trade.test.ts` (dialogy, celé / míň / nic, bilance, makrokomodity, protinávrh),
  `apps/web/lib/__tests__/house-input.test.ts`, e2e `multiplayer.spec.ts` – „obchod mezi hráči“.

## Správa cizí vsi a tři role (`application/stewardships.ts`, `rights.ts`, úloha 4.8)

Pravidla: [vassalage.md](../design/vassalage.md) – Správce a tři role ve vsi, Hráč jako správce cizí vsi.

- **Tabulka `stewardship`** (migrace `0026_stewardship`): `village_id`, `steward_house_id`, `holder_house_id`,
  `kind` (`player` / `npc` – NPC až úloha 4.9), `vassalage_id` (dohoda, na které správa stojí), `ended_at`,
  `end_reason`. Jedinečný částečný index `WHERE ended_at IS NULL` = nejvýš jedna živá správa na ves (souběh
  dvou přijetí: druhé `start` vrátí `null`). Port `StewardshipRepository` (`of`, `start`, `listByStewardHouse`,
  `listByHolderHouse`, `end`, `endByVassalage`), adaptér `db/adapters/stewardship-repository.ts`.
- **Nabídka jednáním:** řádek `TermItem` `{ kind: 'stewardship', villageId }` (`domain/negotiation/stewardship.ts`),
  smí být s přísahou (nový vazal) i bez ní (stávající dohoda) a s řádky podmínek (odměna). `negotiate.ts`
  (`checkStewardRound`): jediný řádek, ves patří pánovi (`ownsVillage`), vazal je živý hráč, ves nemá správce.
  Účinek v registru `NEGOTIATION_EFFECTS.stewardship` zavolá `tx.stewardships.start` po přísaze (řádky se
  aplikují se správou naposledy), navázané na živou dohodu; souběh = `StewardshipTaken` → přijetí se vrátí.
  Řádek správy sám stávající podmínky dohody nemění (`updateTerms` se přeskočí, když nejsou řádky podmínek).
- **Držitel** vsi = `settlement.owner_id` (`holderOf(deps, villageId)`). **Odvolání:** `dismissSteward(deps,
{ playerId, villageId })` smí jen držitel, kdykoli; vazalství trvá. Vypovězení vazalství správu ukončí:
  `renounceVassalage` volá `stewardships.endByVassalage` (přímo v `endAgreement`).
- **Práva správce** (`rights.ts`): `STEWARD_RIGHTS` = `build`, `veto`, `steward`, `trade` – ne `evacuate`,
  `sendSons`, `ennoble`, `war`, `nameSons`, `dismissSteward`. `RightsDeps.stewardships` → `villageAccess`
  najde správu (`stewardAccess`), jinak `null` = `NOT_PLAYER_VILLAGE` (odvolaný správce se o vsi nedozví nic,
  chyba je táž jako u cizí vsi). `villageRights({ stewarding })` vrací `STEWARD_ONLY` jako důvod.
- **Zámek:** akce ve vsi jede pod zámkem **držitele**, ne jednajícího – `lockOwnerOf(deps, { playerId,
villageId })` (vlastní ves → hráč sám, spravovaná cizí → `settlement.owner_id`, jinak hráč sám a práva
  akci odmítnou). Web: `apps/web/lib/game.ts` `lockOwnerOf`, `lib/village.ts` `guardedAction` zjistí držitele,
  vezme **jeden** zámek (`exclusivePlayer(…, holderId)`) a uvnitř `context()` čte právo jednajícího
  (`requireVillageRight(actorId, …)`) a den držitele. `Context.playerId` = držitel (za něj běží use-casy,
  dopočet i `dynastyOfPlayerLocked`), `Context.actorId` = jednající. Odvolání (`dismissStewardForPlayer`) bere
  zámek držitele, takže akce správce buď doběhne před ním, nebo ji po něm kontrola práv odmítne. Worker
  dopočítává ves dál podle vlastníka sídla (u držitele).
- **Pohled správce** (`viewOf`): dopočet a ves jsou držitelovy, ale přepínač (`switcherItems`) je správcův –
  jeho vlastní vsi + spravované cizí (`stewardedVillagesOf`, položka `stewarded: true`); `gameOver`, `ownMaps`,
  `mapsBlocked` a otisk se pro správce nesestavují (nic o ostatních vsích držitele); stejně panel Trh (`marketOverview` s `actorId`): správce nevidí ostatní vsi držitele ani jeho znalost mapy, jen sousední mapy a zprávy spravované vsi. `gameEntryForPlayer`
  přijme jako zapamatovanou ves i spravovanou cizí.
- **Panel:** `HousePanelData.stewardships` (ves + správce, jen pro držitele) → řádek „Správci vsí“ s tlačítkem
  Odvolat (`dismissSteward` server action).
- **Testy:** `application/__tests__/stewardships.test.ts` (práva, odvolání, zámek, nabídka jednáním, souběh,
  vypovězení), `db/adapters/__tests__/stewardship-repository.db.test.ts` (souběh `start`), e2e
  `multiplayer.spec.ts` „správa cizí vsi“.

## Povýšení vesničana a NPC rod (vassalage.md – Povýšení vesničana; úloha 4.9)

- **Kdo smí:** právo `ennoble` (akce `ennobleVillager` v `ACTION_RIGHTS`) – **držitel ve vlastní vsi**, odkud
  muž jde; senior v cizí vsi rodu ani správce cizí vsi ne (`STEWARD_RIGHTS`, `SENIOR_RIGHTS` ho nemají).
- **Pravidlo muže:** `checkEnnoble(state, personId, day)` / `ennobleBlock(person, day)`
  (`domain/vassalage/ennoble.ts`) – muž od `VASSALAGE.ennoble.fromAge` (16) let, ne muž rodu vojvody
  (`line`), ne už povýšený (`Person.noble`). Scéna dostává `ScenePerson.ennobleable` → v panelu muže klíč
  (`village-key.svg`, `selection-person-ennoble`) pro každou ves hráče bez vojvody (`VillageListItem.awaitingLord`,
  z `VillageDigest.awaitingLord` – verze souhrnu 3).
- **Use-case** `ennobleVillager(deps, { playerId, fromVillageId, personId, targetVillageId, today, at })`
  (`application/ennoble.ts`, pod zámkem hráče): cíl = vlastní ves s `awaitingLord` bez vyslance a bez správce;
  **nejvýš 1 za herní rok rodu** (`ennobleYear = floor(den / 365,25)`, sloupec `house.last_ennoble_year`,
  podmíněný `HouseRepository.claimEnnoble` – migrace `0027_ennoble.sql`). Pořadí: ověření → zápis roku →
  NPC rod (`kind: 'npc'`, `playerId` null) → `awaitingLord.appointee` s `houseId` v cílové vsi
  (appointLords další vojvodu nepošle; nepodaří-li se, rod skončí – `houses.end`) → vazalství
  `origin: 'ennoble'` s holou přísahou + správa `kind: 'npc'` (`vassalageId`) → muž s rodinou odejde
  ze své vsi a družina jde poštou cílové vsi (`sendAppointee` → `departByMail` – odchod a družina
  v jednom uložení; `noble-arrives`, `ref ennoble:<ves>:<sinceDay>`, příjezd = den odchodu +
  `APPOINT_LORD.daysPerMapStep` × vzdálenost). Přerušené povýšení (vyslanec s `houseId` dosud doma)
  dokončí `appointLords` jako `noble-arrives`, nikdy jako `lord-arrives` vesničana. Vazalství a správu
  po pádu mezi zápisem vyslance a jejich založením nikdo nedoplní (zbývá).
- **Příjezd** (`settleNoble` v `applyEvent`): `settleAppointee` (nová místní id, dvorec, jídlo, muž je vojvodou vsi)
  - `Person.noble = { houseId }` všem z družiny, `line` muži a jeho synům (cvičí jako synové vojvody –
    `trainingFamily`) + `VillageState.nobles = { houseId, headId }`. Ves s `nobles` nedává rodu hráče muže
    (`appointCandidate`, `dynastySenior`) a nepatří do `publicLineMen`; `settleAppointee` hráčova vojvody `nobles` maže.
- **NPC rod** nevede jednání: `setNpcTerms(deps, { playerId, vassalageId, terms })` mění podmínky přímo
  (`updateTerms`, NPC vždy přijme a plní přesně); roční Odvody NPC přeskočí (`playerId === null`), takže nic
  nevypovídá ani neposílá míň. `dismissSteward` ukončí jen správu – vazalství trvá (NPC rod je vazal bez vsi).
  `onNpcHouseEnded(deps, houseId, at)` (háček po vzoru `onHouseEnded`) vrátí správy držiteli a ukončí dohodu.
- **Rod pod NPC** (population.md – Rod převezme NPC; plán 2026-12-12-restart-npc – Úloha 2): rod, který
  hráč opustil, je také `kind: 'npc'`, ale drží vsi pod NPC účtem (`holdsVillages` – `world.md`, Rod).
  Kde `kind === 'npc'` dřív znamenalo „bez vsí“, rozhoduje `holdsVillages`: `endHouse` – rod pod NPC
  končí jako rod hráče (s pánem odúmrť, bez pána vsi zaniknou), `onNpcHouseEnded` jen povýšený
  vesničan; muži na svolání a pomoc (`npcVillages`, `npcServiceMen`, `npcMen` v `summons.ts`) z vlastních
  vsí jako u hráče (muži rodu vsi), svolání NPC vazala se plní hned (`npcDialogIds` podle `kind`);
  žádost o pomoc drží NPC účet (`askLordForHelp`); `setNpcTerms` jen u vazalství `origin: 'ennoble'`;
  pánem nováčka (`placeNewcomer`, los `expireNewcomerWaits`) je jen rod `kind 'player'`. Otázku slibu
  míru, kterou rod zdědil, rozhodne úloha světa `stepPledges` výpovědí útočníkovi (`answerPledge` pod NPC
  účtem; worker `pledges` v `runWorldTasks`). Roční Odvody se otevřou NPC účtu a po lhůtě je odvede
  `answerAbsentLevies` jako za hráče, který nehraje. Adaptéry hledají rod držitele sídla bez filtru
  druhu (`alarm-owners`, `knowledge-repository`, `world-directory` – mimo `offerCandidates`,
  `world-report-repository`).
- **Testy:** `domain/vassalage/__tests__/ennoble.test.ts` (pravidlo, příjezd po 1 / 3 / 10 dnech = vcelku, výcvik
  synů), `application/__tests__/ennoble.test.ts` (rok, NPC termíny, odvolání, vymření), db `claimEnnoble`, e2e
  `multiplayer.spec.ts` „povýšení vesničana“.

## Vymření rodu a odúmrť (`application/escheat.ts`, `domain/vassalage/escheat.ts`, úloha 4.10)

Pravidla: [vassalage.md](../design/vassalage.md) – Vymření rodu – odúmrť.

- **`endHouse(deps, { houseId, day, now })`** – jediné místo konce rodu (hráčova i NPC). Volá ho
  `closeDynastyDay` při konci hry (web i worker, pod zámkem hráče), `restartGame` po konci hry (a s `discard` ze skriptů; živý rod s `abandon` nekončí – převezme ho NPC) a pro NPC
  rody `endExtinctNobles` (ves s `nobles`, kde NPC rod nemá muže po meči – `extinctNobleHouse`). Závislosti
  přicházejí v `DynastyDeps.ending` (`createGameDeps`); bez nich se rod ukončí jako dřív.
- **Rozběhnuté věci** (review bod 3): otevřená jednání → `ended` (`endNegotiationsOf`), všechny otevřené
  dialogy hráče zmizí (`DialogRepository.dropOpenOf`), správy cizích vsí, které rod spravoval, skončí;
  zásilka na cestě je ve schránce cílové vsi a dojde sama (ves drží kdokoli).
- **Bez pána:** vazalství rodu jako pána skončí (`dropFor` jejich dialogů), dluhy zaniknou (`onHouseEnded`),
  vsi zaniknou jako dřív (`abandonForLineEnd` v `closeDynastyDay`).
- **NPC rod:** `onNpcHouseEnded` (správa a dohoda s pánem skončí), ves `endNobleHouse` – `nobles` zmizí,
  ženy a dcery povýšeného bez `noble` a `line`.
- **S pánem:** `closeDynastyDay` vsi **nezanechá** (`abandonForLineEnd` se přeskočí), `endHouse` založí
  `Escheat` (tabulka `escheat`, migrace `0028_escheat.sql`, jedna na rod – `dead_house_id` jedinečný):
  páni od nejstarší dohody, živé vsi, vazalové. Každá živá ves projde `escheatVillage` (ženy bez `line`,
  správce zapnutý, `dynasty.lordId` null – vojvodu dosadí `withAwaitingLord` z rodu nového držitele),
  správy hráčů ve vsích vymřelého skončí, každý pán dostane dialog `escheat` (`escheat:<id>:<pán>`).
  `houses.end` je poslední krok – pád uprostřed příští konec rodu zopakuje (vše idempotentní).
- **Převod držitele – postupně, nikdy dva zámky naráz:** sloupec `settlement.pending_owner_id`.
  1. krok pod zámkem **starého** držitele: `SettlementRepository.transferHolder(sídlo, starý, nový)` –
     podmíněný UPDATE (drží starý, nic nečeká), sídlo přestane být sídelní; `listActive` čekající sídlo
     nevrací nikomu, fronta workeru (`world-queue.ts`) ho počítá u nového (`coalesce(pending, owner)`).
  2. krok pod zámkem **nového**: `acceptHolderTransfers(nový)` (`acceptTransfers` – čekající sídla
     najde částečný index `settlement_pending_owner_idx`, dotaz běží v každé dávce workeru – + křest nového rodu
     ve vsích – `village-people.md` – Křest a víra) – na začátku `advancePlayer` (worker, `tryRun`),
     `advanceDynasty` (web) a v `transferVillages`; idempotentní.
     Pád mezi kroky: sídlo čeká, nikdo ho nepočítá, nejbližší dopočet nového držitele ho převezme. Verze vsi
     se převodem nemění – rozběhnutý dopočet vsi uloží (db test `escheat-repository.db.test.ts`).
- **Rozhodnutí:** `escheatDialogs` (pohled `EscheatView`), `proposeEscheat` (díly `EscheatPart` po celých
  vsích a vazalech, `checkEscheatPlan` – vsi jedné mapy spolu, odúmrť s jednou vsí vcelku, příjemce pán nebo
  jeho vazal), `consentEscheat` (souhlas ve verzi návrhu). S jedním pánem platí hned, jinak po souhlasu
  všech (`escheat.version` – podmíněný zápis, `decided` jednou). `applyEscheat`: vazalové přejdou od
  vymřelého na pána dílu (`moveVassal` – nová dohoda `origin: 'escheat'` se stejnými podmínkami,
  `LoanRepository.moveCredits`, stará skončí), vsi od technického držitele k pánovi dílu
  (`transferVillages` – `locks.run(starý)` pak `locks.run(nový)`), věnovaný díl = jednání s řádkem
  `village-gift` (`VillageGiftLine`, `checkVillageGiftItems`, účinek v `NEGOTIATION_EFFECTS` nic nezapisuje).
  Přijetí → `NegotiateDeps.escheatGift` (`giveEscheatPart` po transakci, bez zámku volajícího);
  odmítnutí → díl zůstane pánovi.
- **Web:** `lib/escheats.ts` (composition root), akce `escheatDialogs` / `proposeEscheat` /
  `consentEscheat` (`lib/escheat-input.ts`), `components/game/hud/EscheatDialog.tsx` – ukáže se s panelem
  rodu, jen když hráč o odúmrti rozhoduje; u vsi a vazala volba příjemce (věnování se šipkou), pečeť =
  navrhnout / rozhodnout, přísaha = souhlasit. Řádek `village-gift` v jednání: `TermsForm` (`VillageGiftRow`).
- **Známé meze:** hráč, jehož vsi přešly odúmrtí, při návratu rovnou začíná znovu (obrazovka konce rodu se
  ukáže jen v pohledu, kde rod skončil). Správa NPC ve vsi odúmrti drží `holder_house_id` vymřelého (ves
  řídí dál NPC, zámek je u držitele mapy).

## Spory a rozsudek pána (`application/judgment.ts`, `disputes.ts`, úloha 6.16)

Pravidla: vassalage.md – Mír a spory (Martin 2. 11. 2026: „Vyřeší se tím de iure stránka sporu, de facto
se bude řešit až následně“). Rozsudek nic nevynucuje, nesplnění se jen zapíše.

- **Port a tabulka:** `DisputeRepository` (`file`, `byId`, `answer`, `judge`, `listOf`, `peaceBetween`,
  `markBroken`), tabulka `dispute` (migrace `0033_dispute`). **Jediný nerozsouzený spor na dvojici rodů**
  (v obou směrech) hlídá jedinečný částečný index `dispute_running_uq` na seřazené dvojici (`pair_key`) –
  `file` vrátí `null`. `answer` a `judge` jsou podmíněné zápisy (z více souběžných uspěje jedno).
- **`fileComplaint(deps, { playerId, against, message, today })`:** žalovat smí jen rod, který má
  s obžalovaným **společného pána** (`commonLord` z živých vazalství); pán dostane `complaint-filed`.
  **`answerComplaint`** – jen obžalovaný, jednou (`complaint-answered` pánovi).
- **`judgeDispute(deps, { playerId, disputeId, verdict, today })`:** soudí jen pán sporu, oba rody musí být
  stále jeho vazalé, bez vyjádření až po `VASSALAGE.verdictAfterMs` (1 skutečný den, `canJudgeNow`).
  `Verdict`: `compensation` (zboží bez lidí – `checkAidBundle`), `return-people`, `peace`, `dismiss`.
  Obě strany dostanou `judgment-given` (`asDefendant`) a do kroniky zápis `judgment` (`lord`,
  `plaintiff`, `defendant`, `verdict` – „Bořivoj rozsoudil spor Dalibora s Ctiborem: náhrada
  zbožím.“, „Bořivoj zamítl žalobu Dalibora na Ctibora.“; `chronicleHouses`, ref
  `judgment-given:<spor>`) – upozornění je zpráva do kroniky (absence.md – Upozornění jen to, na co
  je potřeba reagovat).
- **Splnění:** náhrada a vrácení lidí otevřou obžalovanému dialog `judgment` (`openOnce` s klíčem
  `judgment:<spor>`, `refId` = vazalství obžalovaného s pánem, takže s jeho koncem dialog zmizí). Odpověď
  jde stejným `answerLevy` / `answerTrade` jako obchod (celé, míň, nic → `sendShipment` z vsí rodu do
  hlavní vsi žalobce; lidé smí). **Míň než uloženo = `addBreach(vazalství, 'judgment', den)`** a zápis do
  kronik obžalovaného a pána `disobeyed` („Ctibor neposlechl pána“, `types-chronicle.ts`). Upozornění
  příjemci je `levy-sent` s `judgment: true`.
- **Mír:** `peaceUntilDay` = den rozsudku + `VASSALAGE.judgmentPeaceYears` (5 let, návrh Clauda). Válku
  nezakáže: `declareWar` a `startWarByAttack` při **vzniku** války (ne při dalších střetech) zavolají
  `noteBrokenPeace` (jsou-li v `WarDeps` volitelné `disputes` a `vassalages`; `createGameDeps` je dává web
  i worker, tažení musí `disputes` předat samo): platí-li mezi rody rozsudek „mír“, agresorovi se zapíše
  `addBreach(…, 'judgment')` a `disobeyed`, jednou na rozsudek a rod (`markBroken`).
- **Panel:** `housePanel` dává `disputes` (`PanelDispute`: role, rody, text, vyjádření, `canJudge`,
  `canAnswer`) a `fellows` (spoluvazalé pro tlačítko Žaloba), jen při `HousePanelDeps.disputes`. Web:
  server actions `fileComplaintAction` / `answerComplaintAction` / `judgeDisputeAction`
  (`lib/house.ts`, `lib/house-input.ts`), `VassalsPanel` – řádek Spory (váhy), u vazala v dohodě tlačítko
  Rozsudek, `DisputeCard.tsx` (vyjádření, rozsudek), dialog rozsudku v `LevyDialog` (váhy).

## Jídlo domény – ves (`domain/vassalage/domain-food.ts`, hradiště – úloha 3)

Čisté funkce, vstupní stav nemění (hillfort.md – Jídlo domény). Rozdělení mezi vsi je v dalším
kroku (`domain-allocation.ts`), rozhodnutí a doprava v kroku světa.

- `domainFoodReadyYear(state, day)` – rok, když je ves po výmlatu letošní sklizně: plán u výmlatu
  (`threshingSeason`, od konce žní do 1. 10.) a snopů nejvýš `DOMAIN_FOOD.sheavesDoneKg`, nebo den
  od `DOMAIN_FOOD.readyBy` (1. 10.) do konce roku; jinak null.
- `lastSowingSeedKg` – osivo obilí minulého osevu (součet `seedKg` plodin setých z obilí v plánu
  u výmlatu); po 1. 10. osev, který ves zvládne (jako `grainSpareKg` ve `spare.ts`).
- `domainOffer` – obilí `⌊zásoby + snopy − VASSALAGE.reserveYears × (yearlyFieldNeed + osivo)⌋`
  (osivo, jídlo do žní a doplnění pojistky dohromady = pojistka vazalství, návrh Clauda k otázce 1
  plánu) a dobytek `cattleSpare` (nad chovné jádro; export ze `spare.ts`). Ves v hladu nic.
  Pravidlo „napřed obilí, dobytek jen na to, co obilí nepokryje“ (otázka 2) patří do rozdělení.
- `domainNeedKg` – `fieldStoresOutlook(…).shortKg`, týž výhled jako správce v nouzi; ves bez lidí 0.
  Mezi vsemi se bere jen potřeba od `DOMAIN_FOOD.minNeedKg` (rozdělení).
- `cattleFoodKg` – kus dobytka = `meatEnergy(LIVESTOCK.meatKg.cow)` kg obilí (72).
- `villageFoodBalance` – `{ growsKg, needsKg }` pro panel rodu: průměrná čistá sklizeň
  (`fieldCapacity`) proti potřebě z pole a obilí koní a psů dvorce; bez `stewardOutlook`, volá se
  při každém uložení vsi. Ves bez lidí nebo bez pole null.
- Čísla: `DOMAIN_FOOD` v `rules-vassalage.ts`.

## Jídlo domény – rozdělení (`domain/vassalage/domain-allocation.ts`, hradiště – úloha 4)

`allocateDomainFood(offer, recipients, headKg)` – čistá funkce (Martin 8. 11. 2026: „rovnoměrně“;
algoritmus návrh Clauda). `offer` je obilí a dobytek domény (součet `domainOffer` vsí),
`recipients` vsi s `needKg` (`domainNeedKg`, filtr `DOMAIN_FOOD.minNeedKg` dělá volající),
`headKg = cattleFoodKg` na kus.

- Příjemci s `needKg > 0` podle `villageId`; podíl `f = min(1, (obilí + kusy × headKg) ÷ Σ potřeb)`,
  cíl vsi `f × needKg` – každá dostane stejný podíl toho, co jí chybí.
- Napřed obilí úměrně cílům (celá kg dolů), pak dobytek po kusech v pořadí `CATTLE_GOODS`: kus
  jde vsi s největším nepokrytým zbytkem cíle (shoda → nižší id), jen je-li zbytek aspoň
  `headKg ÷ 2`; jinak zůstane doma.
- Výsledek: jen nenulové dodávky podle `toVillageId`, nezávislé na pořadí vstupu.
- Testy: `domain/vassalage/__tests__/domain-allocation.test.ts`.

## Jídlo domény – krok světa (`application/domain-food.ts`, hradiště – úloha 7)

`sendDomainFood(deps, { today })` – krok světa v `runWorldTasks` (člen `domainFood`, po
`reconcileShipments`), jednou za minutu ve workeru; dnešek a rok ve dni držitele (`offsets`). Vsi se dopočítávají každá zvlášť a žádná nevidí
stav jiné, proto rozdělení neběží v simulaci vsi, ale tady – jako dávky vazalů. Pevné pořadí
(determinismus):

1. Napřed plány zapsané a neprovedené (pád) – `rounds.unfinished()`, nejstarší napřed: dárce se
   dopočítá do `today` (`loadVillage`) a pošle se **uložený** plán, nový se nepočítá.
2. Rok `Y` dne `today`. Držitelé `ownersWithManyActive()` podle id; u každého otisky vsí bez
   `asleep` (méně než 2 → dál) a souhrny: dárci = vsi s `domainReadyYear === Y`, ne `travelling`,
   bez rozhodnutí roku (`rounds.decided`). Žádný dárce → dál, **nic se nenačítá** (doména jedné vsi
   ani mimo podzim stav nikdy nenačte). Ves bez souhrnu současné verze se posoudí po příštím uložení.
3. Jinak `loadVillage` všech vsí domény do `today` (podle id, jednou na držitele). Dárce (podle id)
   musí být i po dopočtu po výmlatu (`domainFoodReadyYear`), živý a ne na cestě. Příjemci = ostatní
   živé vsi s lidmi, ne na cestě; `needKg = domainNeedKg − jídlo domény na cestě` (`onTheWay` s účelem
   `domain-food` a příjezdem po dni, do kterého je ves dopočtená: obilí + `cattleFoodKg`), jen od
   `DOMAIN_FOOD.minNeedKg`. Nabídka `domainOffer` (`carriedOffer`) v mezi dopravy k příjemci, ke
   kterému je nejdéle (`longestRoute` – úseky cest jedním `crossingsOfRoutes`; odříznutý rod
   typické mapy; obilí a každý druh dobytka zvlášť) a obilí jen ze zásob – snopy se nevezou
   (`dispatchShipment` bere obilí ze `storesKg`; návrh Clauda). **Čluny** (Martin 8. 12. 2026:
   „Kromě vozů to mohou vézt také monoxyly“): `longestRoute` vezme i řeku kostry k nejvzdálenějšímu
   příjemci (`shipmentRiver` ze seedu světa `deps.shipments.worldSeed`, jako `sendShipment`) – jen
   když člun pojede ke všem příjemcům (`boatShipmentDays`), jinak `river: null` (dodávka do vsi bez
   řeky by po zemi neunesla, co jí plán dal). Nabídka je pak buď po zemi (`landTransportLimit`,
   obilí i dobytek), nebo člunem (`boatTransportLimit` – jen obilí, dobytek člunem nejde; o
   `BOATS.loadKg` méně na každého dalšího příjemce, aby každá dodávka měla své čluny) – ta s víc
   jídlem (obilí + `cattleFoodKg`), při shodě po zemi; zásilka pak celá člunem, nebo celá po zemi
   (`boatRoute` v `dispatchShipment`; návrh Clauda). `allocateDomainFood(…,
HEAD_KG = cattleFoodKg(1 kráva))`.
4. `rounds.reserve({ villageId, year: Y, day: today, deliveries })` – existuje-li plán (ves, rok),
   vrátí ho a provede se ten. Každá dodávka `sendShipment` s `purpose: 'domain-food'`, `domain: true`,
   `refId` `domain:<Y>:<dárce>:<příjemce>` (`domainFoodRef`) – opakování po pádu nic nezdvojí.
   Odmítnutí (např. `Ves tolik obilí nemá.` po pádu a dalším dni) se přeskočí a zapíše do logu
   (`deps.log`, výchozí `console.warn`). Pak `rounds.finish`. Prázdný plán se zapíše taky – ves letos
   rozhodla. Další dárce téhož kola vidí zásilky předchozího jako jídlo na cestě a potřebnou ves
   nepřekrmí; dárce po odeslání se načte znovu (pro případ, že je příjemcem dalšího).

- **Jedno kolo za rok:** `domainFoodReadyYear` vrací rok po celé období do 31. 12.; podruhé ves
  nedá díky řádku (ves, rok) v `DomainFoodRepository` (`decided`).
- **Dávky vazalů** jdou dál do cílové vsi (Doprava a cílová ves); ta je po svém výmlatu pošle
  s přebytkem dál jako každá ves domény (hillfort.md – Jídlo domény).
- **Dárce, který nevyšel** (návrh Clauda, úloha 8): ukáže-li souhrn „připravená“, ale po dopočtu už
  ne (na cestě, snopy), nebo se ves nenačte (`loadVillage` → null), krok zapíše pokus do
  `DomainFoodDeps.attempts` (ves → herní den) a dárce zkusí znovu **nejdřív další herní den**. Důvod:
  krok běží 1× za minutu a herní den trvá ≈ 86 s, ale zkouška znamená dopočet všech vsí domény (a u
  nenačtené vsi se souhrn nezmění, takže by se zkoušelo pořád). Plán se přitom **nezapisuje** –
  rozhodnutí roku (`decided`) je jen skutečný plán; nevyšlý dárce se pozná znovu, až bude připravený.
  Pokusy drží paměť workeru; po restartu se zkusí jednou navíc (nic se nezdvojí, plán chrání řádek
  ves × rok). Bez mapy `attempts` (testy) se neomezuje.
- Porty: `DomainFoodRepository` (`decided`, `reserve`, `unfinished`, `finish`),
  `SettlementRepository.ownersWithManyActive` (`GROUP BY owner_id HAVING count(*) >= 2` nad sídly
  bez archivu a bez čekajícího převodu jako `listActive`), `loadVillage` (worker: dopočet do dneška
  a uložení, `main.ts`), `ShipmentDeps`. Polohu vsi pro
  vzdálenost dává `settlementCell` (`application/shipments.ts`, sdílené se zásilkami).
- Testy: `application/__tests__/domain-food.test.ts` (in-memory `InMemoryDomainFood`,
  `InMemorySettlements.ownersWithManyActive`).
- **Databáze** (migrace `0040_domain_food`, tabulka `domain_food_round`, schéma `schema/domain-food.ts`,
  adaptér `adapters/domain-food-repository.ts`, `createGameDeps().domainFood`): `village_id` →
  `village` `ON DELETE CASCADE`, `year`, `day`, `deliveries` jsonb (`DomainDelivery[]`),
  `created_at`, `finished_at`; PK `(village_id, year)`, index na `created_at`. `reserve` =
  `INSERT … ON CONFLICT DO NOTHING` a při konfliktu přečte stávající řádek (platí první plán);
  `unfinished` = `finished_at IS NULL` podle `created_at`; `finish` jen poprvé. Testy adaptéru:
  `adapters/__tests__/domain-food-repository.db.test.ts`, `ownersWithManyActive` v
  `settlement-repository.db.test.ts`.

## Druh útoku a slib míru (`domain/vassalage/peace-pledge.ts`, `application/attack-case.ts`, plán 2026-12-11-peace-pledge – Úloha 1)

Pravidla: groups.md – Rozhodnutí 15–19 a Doplnění při Úloze B13; vassalage.md – Slib míru mezi vazaly.

- **`classifyAttack({ attackerHouseId, defenderHouseId, defenderVillageLordIsHead, commonLordId })`**
  – čistá funkce, `AttackCase` = `outside` (cizí strom), `fellows` (společný pán – slib míru),
  `inside` (týž rod, ves, jejíž vojvoda není hlava rodu) nebo `own` (týž rod, vlastní ves hráčova muže
  a lidé bez vsi). **`commonLord(edgesOfA, edgesOfB, a, b)`** – nejbližší společný pán z živých
  vazalství (dřív soukromá funkce `judgment.ts`, ten ji volá dál).
- **`attackCaseOf(deps, attack, attackerHouseId)`** (`attack-case.ts`) načte vazalství obou rodů a
  vojvodu napadené vsi (`house.lord` × `currentLord` stavu vsi `attack.defenderVillageId`) a vrátí
  `{ kind, commonLordId }`. Zápis útoku bez vsi nebo ves, která neexistuje, se bere jako vlastní ves.
- **`CampaignAttack.defenderVillageId?`** – volitelné; plní `journey-fight.ts` (dva zápisy),
  `journey-raid.ts` a `journey-bridge.ts` vsí cíle (u skupiny domovská ves napadené skupiny).
- **`deliverFightOutbox`** (`application/fight-delivery.ts`) pro každý útok zavolá `attackCaseOf`:
  `own` válku nezačne, `inside` ji začne až po odtržení (`breakAway` – Odtržení níž), `outside` a
  `fellows` volají `startWarByAttack` jako dřív; u `fellows` k tomu `pledgeBroken` (níž).
- Testy: `domain/vassalage/__tests__/peace-pledge.test.ts`, `application/__tests__/attack-case.test.ts`,
  `application/__tests__/fight-delivery.test.ts`.

### Slib míru – dialog pánovi, výpověď a NPC (`application/pledge.ts`, Úloha 2)

- **`pledgeBroken(deps, { attackerId, defenderId, lordId, warId, now, today })`** – volá ho
  `deliverFightOutbox` pro `fellows` po `startWarByAttack` (porty `FightDeliveryDeps.pledge`,
  `fightDeliveryDeps` v `packages/server/src/deps.ts`; chybí-li, válka vznikne bez slibu). Dvě
  větve: **pán hráč** – `dialogs.openOnce('pledge:<válka>')` (dialog `pledge`, `refId` = vazalství
  útočníka, tělo `PledgeBody`) a upozornění `pledge-broken` (`ref`), pán **váhá bez lhůty** (Martin 11. 12. 2026) – hra za něj nikomu nevypoví; **NPC pán** (`kind: 'npc'`) vypoví útočníkovi hned
  (`endAgreement`, `pledge-decided` oběma stranám). V obou případech (`npcVassalsDefy`, dřív než
  výpověď) **NPC vazalové téhož pána** (kromě útočníka a napadeného) útočníkovi opovědí válku
  (`wars.start` `declared`, kronika `chronicleWar`, zrušení ohlášených průchodů); kdo už s útočníkem
  válčí nebo je útočník v ochraně nováčka, nic nezakládá; upozornění `war-declared` útočníkovi
  a `pledge-defied` pánovi a napadenému. Kronika `pledge-broken` pánovi, útočníkovi a napadenému.
- **`answerPledge(deps, { playerId, dialogId, verdict, now, today })`** – jen pán dialogu, jednou
  (podmíněné `dialogs.answer`); `attacker` / `defender` ukončí vazalství přes **`endAgreement`**
  (jádro vytažené z `renounceVassalage`: konec dohody s důvodem `pledge-broken`, upozornění stromu,
  kroniky, dialogy a správa dohody, háčky), `none` jen zavře otázku; oběma stranám `pledge-decided`
  a do jejich kronik zápis `pledge-decided` (`lord`, `attacker`, `defender`, `verdict` – „Svatoslav
  vypověděl věrnost rodu Bořivoj.“; `postDecided`, i u NPC pána).
  Skončená dohoda – `Dohoda už neplatí.` Válka mezi vazaly běží dál.
- **`lapsePledges`** – úloha světa (vedle `lapseSummons` v `succession-credits.ts`): otázka propadne
  s koncem války mezi útočníkem a napadeným.
- Druhy upozornění `pledge-broken`, `pledge-decided`, `pledge-defied`, druh dialogu `pledge`, zápis
  kroniky `pledge-broken` (text zatím v `player-notices.ts` a `village-view-chronicle.ts`, dialog
  v rozhraní přidá Úloha 6). Bez migrace DB.
- Testy: `application/__tests__/pledge.test.ts`.

## Odtržení (`application/break-away.ts`, plán 2026-12-11-peace-pledge – Úloha 5)

Pravidla: groups.md – Rozhodnutí 19 a Doplnění při Úloze B13, bod 6 (Martin 6. 12. 2026: rod uvnitř
„funguje jako vazalství“, napadený vojvoda se „se svou vsí a svými vazaly“ odtrhne jako samostatný rod).

- **`breakAway(deps, { attackerHouseId, villageId, now, today })`** – volá ho `deliverFightOutbox`
  pro případ `inside` (`FightDeliveryDeps.breakAway`; bez ní zůstane boj bez války). Založí **NPC rod**
  (`houses.create({ playerId: null, kind: 'npc' })`, hlava = vojvoda vsi), ves přejde pod **správu
  `breakaway`** (`StewardKind`; držitel = rod hlavy rodu, správce = nový rod; `isNpcRun(kind)` je
  `npc` nebo `breakaway`) a do stavu vsi se zapíše `nobles` jako u povýšeného vesničana; vojvoda
  a muži rodu vsi s rodinami (manželky, svobodné děti) dostanou `noble` nového rodu
  (`markBreakawayNobles`, `domain/vassalage/ennoble.ts`) – senior rodu ji nepočítá, rod hráče je
  nepočítá (`lineFacts`), NPC rod nevymře, dokud v ní žije jeho muž (`extinctNobleHouse` –
  jinak by ho `closeDynastyDay` ukončil a ves vrátil), huť, křest a svolání řídí NPC rod. Pak `startWarByAttack` nového rodu s hlavou rodu
  (NPC rod nemá ochranu nováčka).
- **Idempotence:** ves, která už má správu `breakaway` téhož držitele, se neodtrhne znovu (vrátí se
  její rod), upozornění `breakaway` (`ref: breakaway:<ves>`) a zápis do kroniky obou stran jsou
  jedinečné; další útok po skončení války jen začne novou válku. Ves se správou jiného druhu
  (správce hráč, povýšený šlechtic), spící ves nebo ves bez vojvody se neodtrhne (boj bez války).
- **Vesničané:** povýšení vesničané (vazalství `ennoble` hlavy rodu, NPC rod s hlavou ve vsi) přejdou
  k novému rodu – **`VassalageRepository.reassignLord(id, lordHouseId)`** (jen adaptér, bez migrace);
  vazalství hlavy rodu s jinými hráči zůstanou hlavě rodu (návrh Clauda, Martin smí vetovat).
- **Práva:** `villageAccess` v odtržené vsi vrací prázdnou množinu práv a důvod `BROKEN_AWAY`
  („Ves se odtrhla.“) – držitel se jen dívá. Ves formálně zůstává na účtu hráče (návrh Clauda – rod bez
  hráče se neumí držet); `AlarmOwnerPort.ownerOf` ji hlásí jako `npc` (správa `npc` i `breakaway`).
- Podrobení válkou (`war-demand`) odtržení neruší, jen z vsi udělá vazala.
- Web: upozornění `breakaway` a zápis kroniky „Vojvoda … se odtrhl a založil vlastní rod.“, ikona
  `breakaway-key` v přepínači vsí (`VillageListItem.breakaway`).
- Testy: `application/__tests__/break-away.test.ts`, `rights.test.ts` (odtržená ves),
  `vassalage.db.test.ts` (`reassignLord`).
