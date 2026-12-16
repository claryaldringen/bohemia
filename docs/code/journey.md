# Výjezd vojvody a výpravy (`packages/game/src/domain/war` – `journey*.ts`)

Pravidla: [lord-control.md](../design/lord-control.md) – Rozkazy, Na místě a návrat, Pohyb, Zásoby
a zima, Co vojvoda vidí. Plán: `docs/superpowers/plans/2026-11-13-lord-control.md`. Výjezd stojí vedle tažení
(`war.md` – Tažení po taktech) – nemá válku ani cílovou ves – a sdílí s ním takty, pohyb po mapách,
tempo a svět `CampaignWorld`.

## Stav a krok (Úloha 1; výpravy – plán 2026-11-14, Úloha 1)

Výjezd vojvody je od výprav (`docs/design/expeditions.md`) jedna výprava hráče (od Úlohy B9 plánu
2026-12-06-groups – lidé z víc jeho vsí; Lidé z víc vsí níž) s libovolně skupinami hráče (`parties`)
a jejich hloučky (`groups`).

- **Stav** – `journey-types.ts`: `JourneyState` je JSON (kontrolní bod): `kind: 'journey'`, `seed`,
  `tick` a `day` posledního spočteného taktu, `throughDay` (jako u tažení – mez bariéry vsí),
  `phase: 'out' | 'done'` (výprava bez skupin a bez lovu = `done`), hráč, rod (`houseId`), domovská ves `home`
  (`CampaignVillage`), lidé `members`, hloučky `groups`, `marchGridVersion` (verze mřížky pochodu
  úseků hloučků – Převod níž), skupiny `parties` a `nextId` (další volné id skupiny i hloučku – jedna
  řada). `leaderName` zůstává jen v převedených bodech.
  - `JourneyMember`: `ref` osoby, která zůstává ve stavu domovské vsi, `lord` (vojvoda), `mounted`,
    `strength` a `fight` při vyslání, `health`, `wounded`, `status: 'active' | 'fallen'`, hlouček
    `group`, volitelně `name`, `female`, `bornDay` a kůň jezdce `horseId`, `horse`,
    `strengthMounted` (Koně výpravy níž).
  - `JourneyGroup` (hlouček) = `CampaignGroup` (tvar tažení, bariéra a `onCell` čtou `groups[].cell`)
    s polem `party`. Hlouček jsou lidé jedné skupiny na jednom místě.
  - `JourneyParty` (skupina hráče – výběr s jedním rozkazem): `id`, `phase: 'out' | 'returning'`,
    `arrivedTick` (takt, od kterého stojí všechny její hloučky – od něj běží čekání; null = některý
    jde), `crossing` (rozkaz „Přes okraj“), `horseWork` (práce s koňmi doma – Koně výpravy níž),
    `attack` a `engaged` (útočí, je napadená – Útok a boj skupin níž).
  - `JourneyPhase` (`out` → `returning` → `done`) je fáze pohledu a starších bodů.
- **Rozkazy a příkazy** – `JourneyOrder`: `go` (místo `pos` na mapě `cell`; chybí = mapa vůdce
  výběru), `cross` (sousední políčko hloučku vůdce v 8 směrech; jiné se zahodí – cíl do pohledu je
  místo naproti na okraji sousední mapy, `edgeCrossing` od vůdce; na úhlopříčnou mapu vede trasa
  `worldRoute` dvěma kolmými kroky přes sousední mapu – war.md, Mapu po mapě), `home`. Záměr
  `JourneyIntent { tick, seq, byPlayer, body }` platí přesně ve svém taktu v pořadí `seq`, záměr
  v minulosti a cizí hráč se zahodí. Tělo `JourneyIntentBody` = `JourneyCommand` nebo starý
  `JourneyOrder`; `commandOf` (`journey-upgrade.ts`) z něj udělá příkaz:
  - `{ kind: 'order', order, people?, recruits? }` – rozkaz lidem (id osob; chybí = všem, koho hráč
    řídí) a noví lidé ze vsi `JourneyRecruit` (`ref`, `lord`, `strength`, `fight`, `name`, `female`,
    `bornDay`). Starý záměr = rozkaz všem.
  - `{ kind: 'recall', cells }` – odvolání domů: skupiny s hloučkem na některém z políček, nebo
    s cílem tam, jdou domů (`returning`); skupina, která se už vrací, jde dál. Válka ho od Úlohy A3
    plánu 2026-12-06-groups nezapisuje (skupina smí na mapu rodu ve válce – groups.md, bod 8);
    zůstává pro starší záměry a hlídky.
  - `{ kind: 'saddle', people?, recruits? }` a `{ kind: 'dismount', people? }` – Osedlat a Sesednout
    (Koně výpravy níž).
- **Skupiny** – `journey-parties.ts`, `applyCommand(s, command, ctx, out)` (krok ho volá pro každý
  záměr): rozkazy hráče platí jen pro skupiny bez `engaged`, `recall` pro všechny. Rozkaz lidem:
  - vybraní = živí lidé ve výpravě z `people` (skupina bez `engaged`), nováčci `recruits` (id, která
    ve výpravě nejsou) přibudou v novém hloučku na `home.pos`;
  - ověření předem: „Přes okraj“ na políčko nesousedící s hloučkem vůdce výběru se zahodí; nováčci
    ze vsi už odešli, proto stojí doma v nové skupině bez rozkazu (`standAtHome`, `arrivedTick` =
    takt příkazu – jako u Osedlat);
  - dělení: skupina, z níž je vybraná jen část, si nechá zbytek – jeho hloučky zastaví (`goal` null,
    `route` [], `leg` null, `arrived`), fáze `out`, `arrivedTick` = takt příkazu (zastavení je dojetí –
    znalost mapy hloučku, který šel, jde rodu); smíšený hlouček se rozdělí (vybraní v novém hloučku
    na stejném místě, padlí zůstanou zbytku);
  - spojení: vybraní tvoří jednu skupinu – výběr právě celé jedné skupiny (nováčci navíc) si nechá
    její id, jinak nové z `nextId`; hloučky výběru, které stojí na stejném místě (políčko i poloha),
    splynou (`mergeGroups` – do prvního v pořadí `groups`), takže nováčci přejdou do hloučku skupiny,
    která stojí celá doma;
  - rozkaz dostanou všechny hloučky skupiny (`orderParty`): `go` → cíl `pos` na mapě `order.cell`
    (chybí = mapa vůdce), `cross` → cíl na okraji sousední mapy a `crossing`, `home` → `sendGroup`
    domů a fáze `returning`; jinak fáze `out`; vždy `arrivedTick` null. Nový rozkaz nahradí
    starý, `go` a `cross` vrátí i skupinu, která se vrací.
  - `partyLeader(members)` – vůdce: vojvoda, jinak nejstarší muž, jinak nejstarší člen (`bornDay`,
    chybí = nejmladší), shoda nižší id osoby (expeditions.md – Koně mimo ves).
- **Krok** – `journey.ts`: `newJourney(input, clock)` – nováčci `recruits` tvoří skupinu 0 s hloučkem 0
  na `home` (`nextId` 1), takt vyslání z `startMs` (`tickOfMs`); s `order` ho použije, bez něj
  skupina stojí (`arrivedTick` = takt vyslání). `journeyFinished`; `stepJourney(state, toTick,
intents, world)` → `JourneyStep { state, villageEvents, notices, knowledge?, waiting }` – čistá,
  vstup nemění, starší bod převede `upgradeJourney`, takt na kopii (`cloneData`) jako stepCampaign.
  Takt: na začátku nového dne denní krok `homeDay` a šelmy, konec práce s koňmi (`finishHorseWork`),
  příkazy taktu (`commandOf`, `applyCommand`), konec čekání skupin, pohyb `moveGroups`. Chybí-li mapa nebo ves (`MissingData`;
  mapy potřebné hned hlídá `missingMaps`), výsledek je stav na konci posledního celého taktu
  a `waiting`.
- **Denní krok** – `homeDay` kontroluje lidi doma a krmí je na cestě (mráz ani dezerce z mrazu ne).
  Domovská ves `world.villageAt(home, den)`: člověk, který v jejím stavu není
  (zemřel – stáří, hlad), je `fallen`; pak jídlo na cestě `roadFoodDay` (Jídlo skupiny níž). Ztráty (`afterLosses`): hlouček bez živých zmizí i s padlými
  (bez událostí; znalost jeho mapy jde rodu), skupina bez hloučků zmizí, skupina s padlým vojvodou
  stojí či jde dál a hráč ji řídí (groups.md – bod 7, Rozhodnutí plánu 12), výprava bez skupin `done`
  (boje skupin, které ještě běží, skončí – `abandonFights`).
  Ves bez spočteného dne → krok čeká jako tažení; ves, která zanikla (volitelný
  `CampaignWorld.villageGone`), výpravu ukončí bez událostí. Den vyslání se nekontroluje.
- **Čekání** – skupina, jejíž hloučky všechny stojí, dostane `arrivedTick` (jen když je null); po
  `JOURNEY.waitDays` (3) herních dnech bez rozkazu (`waitTicks` – takty jako `absentTicks` tažení)
  jde domů celá. Každý rozkaz lhůtu ruší, dojetí ji počítá znovu. Hlídka s blokováním (`patrol`) nečeká
  – Hlídky níž.
- **Pohyb** – `moveGroups` jako vojsko: každý hlouček `settleGoal` (cíl v neprůchodné buňce –
  hustý les, voda bez brodu, svah nad `CLIMB_SLOPE` 0,30, skála, stavba; mřížka pochodu
  code/war.md – Mřížka – na nejbližší dosažitelné místo) a `stepMover` tempem `marchSpeed` ze všech živých své skupiny na
  začátku pohybu (jen jezdci × 1,5, pěší raněný × 0,75, sníh × 0,75). Brány jsou v míru otevřené.
  Zastavení po přechodu okraje jen u skupiny s `crossing`, když hlouček vstoupil na `goal.cell`
  (cíl = místo vstupu); jinak se jde dál. Hlouček, který nemá kudy, stojí. Hlouček skupiny
  `returning` cíl domů neposouvá (`settleGoal` jen venku); nemá-li kudy domů, vrátí se po paměti
  cesty, kudy přišel (`crossings`, `retraceCrossings` – Martin 17. 11. 2026, „Vrátit se, kudy
  přišla“; docs/code/war.md – Pohyb vojska, Paměť cesty); nejde-li ani to, stojí (`arrived` false,
  výprava běží), další den to zkusí znovu (`stuckDay`) a nový rozkaz („Domů“, „Jdi sem“) ho pošle
  hned. Domů se nikdy nepřenese. Paměť cesty má skupina 0 z `newJourney`, nový hlouček doma
  (`joinAtHome`) a rozdělený hlouček (kopie); bod bez ní (převedený `upgradeJourney`) uvízne
  a stojí. Po pohybu splynou hloučky téže skupiny, které stojí na stejném místě se shodným cílem.
  Vsím na cestě se nic neohlašuje – žádné `army-seen`, `raid-day`, varování ani upozornění.
- **Návrat** – hlouček skupiny `returning`, který doma dojde, skončí (`finishGroup`): domovská ves
  dostane `away-ends` s `personIds` jeho živých (`refId` = id výpravy, `untilDay` den nato –
  schránka na následující den jako výsledky tažení; `ref` = `journey:<id>:<takt>:<n>`; ves
  `personIds` čte od Úlohy 2). Konec výpravy (`settleDone` – bez skupin a bez lovu; poslední
  hlouček doma, nebo už nikdo nežije – `afterLosses`, nebo konec lovu – Lov níž) pošle `away-ends`
  bez `personIds` (`everyoneHome`; běží-li lov, poslední hlouček dostane `personIds` jako každý jiný
  a konec ohlásí až lov): domů jde každý, kdo
  je s výpravou pryč, i člověk přidaný záměrem, na který krok před koncem už nedošel (plán
  2026-11-14 – Review Focus 2, Úloha 5; návrh Clauda). Hráč dostane upozornění `journey-returned` `{ journeyId, leader?, female?, … }`
  s vůdcem hloučku (`partyLeader`; bez jména `leader` chybí) – text „Bořivoj se vrátil.“
  (`player-notices.ts` ve webu); od 11. 12. 2026 (Martin: „upozornění jsou úplně debilní, neříkají
  vůbec nic“) nese i volitelná pole z `returnPayload` (`journey-return.ts`): `sent` / `back` (kolik
  lidí hloučku vyšlo a došlo), `fallen`, `wounded`, `captives` (zajatci a odvedení), `days`
  (`JourneyState.startDay`), `errands` (co skupina dělala – `noteErrand` při otevření nájezdu,
  přepadení karavany, obchodu a zastavení hlídkou; `JourneyState.errands`, nejvýš `ERRANDS_KEPT`),
  `loot` (`RaidLoot` z `lootHome` – kořist i koupené jídlo a zboží), `animals` (kusy dobytka po
  druzích), `carts` (odvedené vozy); text skládá `journeyReturnedText` (`lib/journey-return-text.ts`):
  „Krok se vrátil z nájezdu v Lhotě – 6 z 8 lidí, 2 padli. Přinesli 120 kg obilí a 3 krávy.“
  Starší upozornění bez polí mají dnešní text. `patrol-stopped` nese navíc `reason` (`blocked` /
  `toll`), `campaign-returned` (tažení, campaignReturnDetail v campaign.ts) `target`, `sent`,
  `back`, `fallen`, `wounded`, `captives`, `loot` – text `campaignReturnedText` – vůdce ze živých, padlý vojvoda mezi nimi není. Hlouček i jeho lidé
  ze stavu zmizí, skupina bez hloučků taky.
- **Převod** – `upgradeJourney(state)` (`journey-upgrade.ts`; plán 2026-11-14 – Rozhodnutí 4): bod
  nového tvaru se současnou verzí mřížky vrátí beze změny (týž objekt), bod před výpravami převede
  (`fromLegacy`) – skupina 0 s hloučkem 0, `arrivedTick` a fáze `returning` přejdou do skupiny,
  vojvoda dostane `leaderName` jako `name`, hlouček venku na cestě přes okraj `crossing`. Značku
  `leaderless` (skupina bez vojvody do Úlohy A2 plánu 2026-12-06-groups) převod smaže
  (`withoutLeaderless` – kopie jen, když ji některá skupina má). Bod bez `marchGridVersion` (verze mřížky pochodu, podle které vznikly
  úseky – `MARCH_GRID_VERSION`; plán 2026-11-16-dense-forest, Rozhodnutí 9) dostane kopii hloučků
  bez úseků a verzi (`replanLegs` – war.md, Pohyb vojska, Rozjeté úseky); krok úseky spočte
  z uložené polohy. `newJourney` verzi nese od začátku. Idempotentní, vstup nemění; volá ho krok
  i aplikace (pohled, rozkaz, worker, válka), do úložiště se zvlášť nezapisuje (uloží ho další bod).
  Tvar starého bodu: `LegacyJourneyState`.
- **Čísla** – `JOURNEY` v `rules-war.ts`: `waitDays` 3, `predatorGroupMax` 2 (šelmy – Úloha 13),
  `trailStepM` 20 (stopa odkrytého – Úloha 6), `mountWaitS` 10 (nasednutí – Koně výpravy). Tempo a věk mužů bere výjezd z `WAR`.
- **Sdílené s tažením** – `movement.ts`: `sendGroup`, `settleGoal` a `missingMaps` (přešly
  z campaign.ts beze změny chování) vedle `stepMover`.
- **Testy** – `domain/war/__tests__/journey.test.ts` (svět v paměti): rozkazy, čekání, návrat, tempo,
  zima bez mrazu, brána, bez vedlejších účinků, vcelku = po 7 taktech přes JSON, chybějící mapa,
  člen zemře doma, domovská ves zanikne. `journey-parties.test.ts`: dvě skupiny, dělení, spojení,
  nový člověk, Domů části skupiny, vůdce, upozornění, šelmy po hloučcích, `recall`, vcelku = po
  kouscích. `journey-upgrade.test.ts`: převod starého bodu, idempotence, starý bod a staré záměry
  dopočtené stejně jako nový stav (Review Focus 1), `commandOf`. `journey-horses.test.ts`: Koně
  výpravy.

## Koně výpravy (výpravy – plán 2026-11-14, Úloha 3 – `journey-horses.ts`)

Osedlat a Sesednout (`docs/design/expeditions.md` – Koně, Koně mimo ves; plán – Rozhodnutí 6 a 7).
Příkazy jsou v `journey-parties.ts`, co čte ves, trvání, konec práce a ztráta koně
v `journey-horses.ts`.

- **Stav** – jezdec je člen s `horseId` (kůň vsi s `Horse.riderId` – vyplní vyslání z rekruta
  `JourneyRecruit.horseId`; chybí = není jezdec, nebo starší bod a ves o koni neví). `horse:
MemberHorse` – `ridden` (sedí, vždy s `mounted`), `led` (sesedl venku a vede koně za uzdu – jde
  pěšky); chybí = kůň v ohradě. `strengthMounted` – síla na koni z rekruta (krok ji jen nese).
  `JourneyParty.horseWork: HorseWork` – `{ kind: 'saddle' | 'unsaddle', groomId, riders, fromTick,
untilTick, pen }`: vesničan `groomId` (null = nikdo doma), jezdci (id osob), takt příkazu, konec
  a ohrada koně prvního jezdce (`{ x, z }` prvního čtverce).
- **Ves** – `riderHorse(village, personId, horseId, day)`: kůň `horseId` v ohradě koní
  (`horsePens`) s `riderId === personId`, jezdecký (`isGrainHorse`), s ohradou; bez `horseId` nebo
  kůň pryč – null. `pickGroom(village, day, near, skip)`: dospělý (`ageGroup`), doma (`isAway`),
  nezraněný (`isInjured`), mimo `skip` (všichni lidé výpravy), nejmenší `length2` od jeho obydlí
  (`Dwelling.position`) k `near`, shoda nižší id; vrací i polohu obydlí `from`. Ves dne čte
  `homeVillage` (chybí den → `MissingData`, zaniklá → null) jen tehdy, když jezdec stojí doma.
- **Trvání** – `horseWorkTicks({ kind, groom, pen, riders, day })` (návrh Clauda – Rozhodnutí 7):
  přímé vzdálenosti tempem jednoho pěšího (`marchSpeed` – i sníh) + `JOURNEY.mountWaitS`, krát
  `TICKS_PER_SECOND`, nahoru. Osedlání: vesničan → ohrada → jezdci; bez vesničana jezdci → ohrada
  → jezdci. Sesednutí: vesničan → jezdci (koně pak odvede sám).
- **Osedlat** – vybraní `chosenMembers` (živí, skupina bez `engaged`); noví lidé `recruits`
  stojí doma v nové skupině bez rozkazu (`joinAtHome`, `arrivedTick` = takt), ostatní zůstanou ve
  svých skupinách. Po skupinách, skupina s `horseWork` příkaz nevidí: jezdec s `led` nasedne hned
  (i venku); jezdci bez koně u sebe, jejichž hlouček je na `home.cell` a kůň v ohradě
  (`riderHorse`), dostanou jednu práci `saddle` – `near` je hlouček vůdce těchto jezdců
  (`partyLeader`), vesničan `pickGroom`, ohrada koně prvního z nich, `untilTick` = takt +
  `horseWorkTicks` – a ves hned dostane `journey-horse { horseId }` za každého (`sendHorse`). Jezdec
  venku s koněm v ohradě nic („Kůň je doma.“ ukáže web).
- **Sesednout** – jezdcům s `ridden` z výběru, po skupinách (skupina s `horseWork` příkaz nevidí):
  doma (hlouček na `home.cell`, kůň ve vsi – `riderHorse`) s vesničanem jedna práce `unsaddle`,
  jezdci sedí do `untilTick`; ostatní hned `mounted` false a `led` – venku, doma bez nikoho (kůň
  zůstane u jezdce do návratu) i kůň, o kterém ves neví (starší bod).
- **Konec práce** – `finishHorseWork` v každém taktu před příkazy: v `untilTick` jezdci práce, kteří
  jsou ve skupině živí, u `saddle` nasednou (`mounted`, `ridden`), u `unsaddle` sesednou (`horse`
  zmizí, ves dostane `journey-horse { horseId: null }`). Práce zmizí; stojí-li všechny hloučky
  skupiny, `arrivedTick` = `untilTick` (lhůta „od osedlání“).
- **Pohyb a lhůta** – `moveGroups` hloučky skupiny s `horseWork` přeskočí: rozkaz cíl zapíše
  (`orderParty`), skupina vyrazí po práci tempem jezdců. Konec čekání se pro skupinu s prací
  nepočítá – po ní běží znovu.
- **Rozdělení a spojení** – rozkaz lidem (`orderPeople`) s novou skupinou výběru volá
  `carryHorseWork`: jezdci výběru si práci vezmou s sebou (nová skupina čeká na tu, která skončí
  nejpozději, jezdci prací téhož druhu se sejdou v ní), zbytku zbudou jeho jezdci, bez nich nečeká.
  Jezdec z práce jiného druhu (osedlání i sesednutí v jednom výběru) ji opustí – sesedaný zůstane na
  koni, sedlaný bez koně a ves dostane `journey-horse` null (kůň je zase v ohradě – Úloha 5).
- **Kůň zmizel** – `homeDay` po ztrátách volá `loseHorses`: jezdec s `horseId`, jehož kůň ve vsi
  dne už není (`riderHorse` null – uhynul, prodán, jiný jezdec), ztratí `mounted` i `horse`
  a práce s koňmi, na kterou čeká, ho vynechá. Věděla-li ves o koni venku (kůň u jezdce, nebo ho
  vesničan teprve vede), dostane `journey-horse` null – kůň, který ve vsi zůstal (jiný jezdec), je
  zase volný pro chov a porážku. Práce, které nezbyl živý jezdec (ztráta koně, smrt doma), skončí
  hned a lhůta běží od tohoto taktu – skupina nečeká na nikoho (Úloha 5). Bez `horseId` beze změny.
- **Ves a události** – `journey-horse` (`sendHorse` – den taktu, `ref` jako ostatní události
  výpravy): osedlání (kůň s `riderId` jezdce je v ohradě, takže ho `applyJourneyHorse` vezme), nový
  člověk ze starého adaptéru na koni s `horseId` (`joinAtHome`) a konec sesednutí doma (null). Kůň
  s jezdcem se vrátí s `away-ends`; padlý jezdec – kůň je volný (`horsesOut` ho nevidí).
- **Starý stav** – `upgradeJourney` dá jezdci s `mounted` `horse: 'ridden'` bez `horseId`;
  `recruitMember` – `mounted` (starý adaptér) = `ridden`. `newJourney` události nevydává – jezdec
  s `horseId` na koni přes něj ves o koni nepoučí (Úloha 5: přidat ho příkazem s `recruits`).
- **Doma mezitím** – `trainLordDay`: kdo je pryč (`isAway`), necvičí a zapomíná (`decayArms`);
  pár jezdec–kůň (`assignRiders`) drží dál, `lordRides` jezdce pryč nevyvede.
- **Testy** – `journey-horses.test.ts` (ves v paměti s ohradou koní a obydlími): `pickGroom`,
  `horseWorkTicks`, `riderHorse`, Osedlat doma (stojí i s rozkazem, tempo jezdců, události v taktu
  příkazu, doručení do vsi, druhý příkaz během práce), nikdo doma, lhůta od osedlání, lhůta během
  sedlání, kůň zmizel, rozdělení a spojení během sedlání, noví lidé, starý adaptér, mimo ves,
  Sesednout venku a doma, vcelku = po kouscích přes JSON. `lord-day.test.ts`: kdo je pryč,
  necvičí.

## Vyslání (Úloha 2 – `application/expedition.ts`, `journeys.ts`)

- **Port** `JourneyRepository` (`application/journeys.ts`) – stejná sémantika kontrolního bodu a
  záměrů jako `CampaignRepository` (`create`, `active`, `checkpoint`, `intentsAfter`, `saveCheckpoint`,
  `clearOutbox`, `addIntent`) plus `activeIn` / `activeOfPlayer` (výprava za domovskou ves – Úložiště)
  a `onCell(cell)`. Paměťové úložiště: `application/__tests__/in-memory-journeys.ts`.
- **Rozkaz vybraným lidem** (výpravy – plán 2026-11-14, Úloha 5 – `application/expedition.ts`,
  `domain/war/expedition-people.ts`):
  - **Kdo smí jít** – `expeditionRecruit(state, person, day, villageId?)`: pod `JOURNEY.minAge` (12 let,
    i vojvoda) `young`, `isInjured` `wounded`, pryč na tažení `campaign`, jinak pryč `away`
    (`ExpeditionPersonRefusal`); jinak rekrut z `recruitOf` – `lord` (`currentLord`), `fight` =
    `arms.combat`, jméno, žena, `bornDay`, jezdec `horseId` (`ridingHorseOf` – `riderId`, jezdecký
    kůň jako `riderHorse`) a síla: muž rodu od 14 (`HUNT.minAge` – jako obránce `defenderRoster`;
    plán 2026-11-22-hunting, Úloha 8) `lineManStrength` (na svém koni `strengthMounted`), vesničan
    taky od 14 `villagerStrength` se štěstím vsi (sílu čte jen lov; vojsko bere lidi přes `muster.ts`
    od 16), ženy a mladší 0. Stav vsi
    své id nezná – `ref.villageId` doplní volající.
  - **Rozdělení výběru** (`people` – celá čísla bez duplicit, 1–200, jinak `nobody`): člen = osoba
    s `away: journey` výpravy `activeIn` (domovská ves výběru), živá v jejím bodu (`upgradeJourney`)
    ve skupině, která hráče poslouchá; ostatní přes `expeditionRecruit` – nezpůsobilí vypadnou,
    nezbude-li nikdo, důvod prvního (jinak `nobody`). Kdo z hloučku právě došel domů (v bodu už
    není), je `away`; id mimo ves se přeskočí.
  - **Komu příkaz** – rozkaz všem; Osedlat členům skupin bez `horseWork` a ze vsi jen jezdcům
    (návrh Clauda – ostatní pracují dál); Sesednout jen členům skupin bez `horseWork`.
  - **Ověření** – cizí vojsko na vsi se nekontroluje (důvod `village-attacked` od zrušení tažení
    nevzniká – plán 2026-12-06-groups, Úloha B12); rozkaz
    `orderAim` od vůdce výběru (`partyLeader`, rekrut stojí doma – jako krok výpravy), `go.cell`
    musí být políčko někoho z výběru a měří se od vůdce těch na něm; nedojde nebo špatný vstup
    `unreachable`; na mapu rodu ve válce smí (groups.md, bod 8 – `war-there` zanikl v Úloze A3
    plánu 2026-12-06-groups). Útok `verifyAttack` (Útok a boj skupin – Příkaz Útok). Člen skupiny
    v cizím boji (`engaged`) dostane rozkaz a Útok na člověka jako rozkaz v boji (`defendInFight` –
    Útok a boj skupin, Obránce řídí své lidi), s jiným příkazem vypadne s důvodem `engaged` („V boji.“). Osedlat: rekrut jezdec, jezdec s koněm `led`,
    nebo jezdec bez koně doma s koněm v ohradě (`riderHorse`); jinak jezdci venku s koněm v ohradě
    `horse-home`, jinak `nobody`. Sesednout: někdo `ridden`, jinak `nobody`.
  - **`commandParty`** – jen členové: záměr `{ ...příkaz, people }` na takt teď + `INTENT_LEAD_TICKS`
    (nejdřív za bodem) bez zámku; s rekrutem `{ ok: false, reason: 'recruits' }` bez zápisu.
  - **`musterExpedition`** (zámek hráče) – rekruti odejdou ze vsi (`editVillage`, `sendAway`
    s `refId` výpravy, bez výpravy `newId()`; na čerstvém stavu se ověří znovu – kdo mezitím
    nesmí, odmítne celý příkaz; zápis se nepovede ani po opakování – `busy`); bez výpravy `create(newJourney({ recruits, order }))` (Osedlat
    jako první příkaz: založí bez rozkazu a hned záměr `saddle` s jejich id); s výpravou záměr
    `{ ...příkaz, people, recruits }`. `addIntent` null (výprava mezitím skončila) – rekruti zpět
    (`release` – jen jim `away` zmizí) a jednou znovu od začátku, s novou výpravou; podruhé `nobody`.
    Pád `create` – rekruti zpět, chyba jde dál. Záměr přijatý těsně před koncem výpravy kryje
    poslední `away-ends` bez `personIds` (Stav a krok – Návrat).
  - Starý výjezd vojvody s družinou (výběr družiny mužů rodu, jezdci vyjížděli rovnou na koni) zanikl v Úloze 12 výprav: vojvoda je člověk jako ostatní a na koni
    sedí až po Osedlat.
- **Domov výjezdu** (`journeyHome`) – `home.pos`, odkud skupina vyjede a kam ji Domů a návrat po
  čekání vedou, je **branka pozemku dvorce** (`dwellingGatePoint` – odkud z něj vychází síť pěšin;
  dvorec bez pozemku: před vchodem domu; dokud zakladatelé první zemnici staví, její staveniště;
  ves bez obydlí – `villagePlace`; ves bez dvorce vyjíždí od branky sídla `villageSeat` – domu vojvody, bez vojvody od středu vsi `villageCentre`). Dřív střed dvorce: mřížka pochodu blokuje celý pozemek i
  s brankou, trasa proto vedla ze středu domu rovně zdí k nejbližší volné buňce a kolem pozemku –
  Vlkov k místu 42 m za dvorem 102 m obloukem, z branky 18,8 m rovně (D49, Martin 15. 11. 2026:
  „vyběhl boční stěnou domu a velkým obloukem…“; výprava založená dřív má domov uložený ve stavu). Hráč staví ves, kde chce – místo vsi krajiny
  (`villageSite`) od ní může ležet daleko (Martinův Vlkov ≈ 430 m): skupina pak vyjížděla odtamtud,
  pobíhala po mapě a Domů jela „někam do prdele“ (Martin 14. 11. 2026). Odtud ověřuje dosažitelnost
  i první rozkaz. Pohled ho nese jako `JourneyView.homePos` (scéna od něj měří odjezd a příjezd).
- **`houseAtWarOn(deps, playerId, cell)`** (`application/journey-war.ts`) – je rod hráče ve válce
  s rodem, kterému patří mapa na políčku (`SettlementRepository.holderAt` – držitel aktivní mapy na
  jednom políčku, v DB přes unikátní index `settlement_grid_idx` – → `activeOf` → `activeBetween`; `activeOf` rodů, ne výprav)?
  Ve vstupních bodech `GameDeps.atWar`; od Úlohy A3 plánu 2026-12-06-groups jen pro pohled – rozkaz
  ani worker se na válku mapy neptají.
- **Muži pryč a stěhování** – tažení ani výjezd muže se `away` ze stavu vsi nikdy nezvedají:
  sňatky (`marriage.ts`) a odchody (`departure.ts`, `son-departure.ts`) `away` nečtou, stejně jako
  u mužů na tažení. Krok výjezdu proto hledá člena jen ve vsi `home`; stěhování nechráněno ani u tažení.

## Lidé z víc vsí (plán 2026-12-06-groups – Úloha B9 – `domain/war/journey-homes.ts`)

groups.md – bod 12b (Martin 6. 12. 2026: „jedna skupina smí mít lidi z víc vsí rodu – sejdou se, kam
je hráč pošle“). Výprava je jedna na hráče; ves člověka je `ref.villageId`, místo (dvorec) jeho vsi
`home`, nebo `JourneyState.homes[id vsi]` (chybí – všichni z `home`, i starší body).

- **Pomocníci** – `homeOf(s, villageId)` (neznámá ves → `home`), `memberHomeId`, `villageOfPerson`
  (ves člověka podle čísla – čísla lidí jsou ve výpravě jedinečná), `homeVillageIds` (`home` napřed),
  `addHome` (příkaz s nováčky jiné vsi, posel, lov), `groupHome` / `groupAtHome` (ves prvního živého
  člověka hloučku), `splitByVillage` (lidé jiné vsi v novém hloučku na stejném místě, vozy a stádo
  zůstanou), `sendPartyHome` (rozdělí a každý hlouček pošle ke dvorci své vsi).
- **Příkazy** – `order`, `saddle`, `strike`, `attack` s nováčky jiné vsi nesou `home` (místo jejich vsi
  – `addHome`); nováčci stojí v hloučku za každou ves u jejího dvorce (`joinAtHome`). Posel jiné vsi
  (`messenger.home`) vyjde od svého dvorce. Lov jiné vsi (`hunt.home`) – `JourneyHunt.villageId`,
  `huntHome(s)` (honci, mapa lovu, `hunt-result`, `hunt-leave`); lov je jeden na výpravu, tedy na
  hráče (lov je věc rodu vojvody).
- **Domů a návrat** – Domů, čekání, odvolání i konec lovu (`orderParty` `home`, `turnHome`) jdou přes
  `sendPartyHome`: skupina zůstane jedna (`returning`), její hloučky jdou každý do své vsi. Došlý
  hlouček (`finishGroup`) vrací lidi, jídlo, vozy i kořist (`bringFoodHome`, `lootHome` s `villageId`)
  do vsi hloučku; konec výpravy (`everyoneHome`) dá `away-ends` každé domovské vsi.
- **Toulec domů** (archery.md – Pravidla 6.19; plán luku – Úloha 5a) – ves toulec člověka po dobu pryč
  nemění; `away-ends.quivers` (`quiversHome` – jen neplné, po vsích lidí) ho vrátí a ves ho zapíše
  (`bringQuivers` v `inbox.ts` – návrat z výpravy i z tažení: kdo s lukem v mapě není, má plný – `Person.quiver` zmizí). Lidé
  posledního hloučku jdou do `everyoneHome` (`settleDone(…, back)`), nesvolaní ze záměru, na který
  výprava nedošla (`strandedIntents`), vrací toulec, se kterým odešli. Šípy a luky z bojišť
  (`lootArms`) jdou s hloučky podle počtu živých lidí (`takeLootArms` – poslední vezme zbytek) do
  `campaign-return` (`RaidLoot.arrows`, `bows`) a doma do `VillageState.arms` (`addLoot`).
- **Denní krok** (`homeDay`) – čte všechny domovské vsi: člověk je padlý, není-li ve stavu své vsi;
  jídlo doma bere každý ze své vsi (`refillAtHome` po vsích), na mapě jiné vsi rodu jako host
  (`refillOnRoad`); koně kontroluje jejich ves (`loseHorses(…, villageId)`). Zanikne-li `home`, výprava
  skončí jako dřív a ostatní vsi dostanou `away-ends`; zaniklá další ves jen ztratí své lidi
  (`goneHome` – bez událostí, návrh Clauda).
- **Ztráty a boj** – `journey-casualty` (šelmy, boj skupin, nájezd, `army-losses`) a `journey-horse`
  dostane ves člověka; síla útočníka v boji skupin a v nájezdu ze stavu jeho vsi (`attackersOf`
  a `raidHostOf` s `villageOf`). Osedlat a Sesednout doma – za skupinu jezdci jedné vsi (koně vede
  jeden vesničan). Zatím ne: síla obránců napadené skupiny z víc vsí (`PartyFacts.villageId` je ves
  výpravy – návrh Clauda, doplní další úloha).
- **Vyslání** (`musterExpedition`) – lidé vsi výběru jdou do výpravy hráče (`activeIn`); jiná ves než
  domov výpravy – `Plan.own` (dvorec vsi – `journeyHome`) a záměr s `home`. Člověk jiné vsi ve výpravě
  přijde s vsí domova výpravy (scéna lidi výpravy posílá s `view.villageId`) – číslo z výpravy pak
  má přednost před člověkem té vsi. Člověk vsi, jehož
  číslo má ve výpravě člověk jiné vsi, nejde (`clash` – „Rozkaz nelze dát.“; vzácné – návrh Clauda,
  čísla lidí jsou jedinečná jen ve vsi). Posel (`pickMessenger(…, taken)`) taková čísla přeskočí.
- **Pohled a web** – `ExpeditionView.villages` (další vsi z `homes`) a `huntVillageId`; web bere
  výpravu za výpravu vsi scény, je-li ves jejím domovem nebo v `villages` (`viewOfVillage` –
  `apps/web/lib/journey-view.ts`).
- **Bariéra** – `village-holds.ts` drží i vsi z `homes` (`$.homes.*.villageId`).
- **Převod tažení** – tažení s muži z víc vsí se převede s `homes` (war.md – Převod tažení na výpravu).
- **Testy** – `journey-villages.test.ts` (sraz dvou vsí, Domů podle vsí, ztráty a smrt doma podle
  vsí), `expedition.test.ts` (druhá ves – záměr s `home`, `clash`), `journey-repository.db.test.ts`,
  `village-holds.db.test.ts`, e2e `group-muster.spec.ts`.

### Dvě vsi na jedné mapě (plán Dobytí vsi, fáze 2 – Úloha 14)

- `CampaignMap.villageIds` nese obě vsi, **host (ves sídla mapy) první**, druhá ves za ním
  (`campaign-cells.ts` – `settlementMap` pro sídlo s `mapSettlementId` vezme krajinu a vsi sídla mapy,
  vsi seřadí podle `coSettlementsOf`; `landOf` i `villageMapOf` dávají totéž). Mapa s jednou vsí
  se nemění.
- `domain/war/map-host.ts`: `mapHostId(map)` – ves, která drží mapu (mřížka, cesty, terén, zvěř,
  zprávy mapy, trh a jídlo na cestě, výběr zboží z budov hosta); `buildingVillageId(map, dwelling)` –
  ves obydlí podle `villageId` značky, bez ní host (zatím bez volajícího mimo testy – použije ji fáze 3). Všechna dřívější místa `villageIds[0]` volají
  `mapHostId`; druhou ves jako obchodníka nebo zdroj jídla přinese fáze 3.

## Úložiště (Úloha 3 – `packages/db`)

- **Výprava jedna na hráče** (Úloha B9 plánu 2026-12-06-groups, migrace `0062_journey_per_player`):
  částečný unikátní index `journey_player_active_idx` (`player_id WHERE status = 'active' AND NOT
per_village`) místo dvojice hráč × ves níž. Sloupec `per_village` – starší výprava z doby výpravy
  za každou ves: migrace ho nastaví všem běžícím výpravám hráče kromě nejstarší; doběhnou jako dřív
  (po čekání jdou domů), index je nepočítá (návrh Clauda – sloučit dva body v SQL nejde a dnes žádný
  hráč dvě běžící nemá). `activeIn(hráč, ves)` vrací starší výpravu té vsi, jinak výpravu hráče;
  `create` druhé výpravy hráče vyhodí chybu databáze; převod tažení (campaign-conversion.ts) vrátí
  `taken`, má-li hráč výpravu (ne `per_village`). Text níž o výpravě za ves platí pro starší výpravy.
- **Tabulky** (`schema/journey.ts`, migrace `0045_journey_storage`, `0052_journey_home_village`):
  `journey` (`id`, `player_id`, `home_village_id`, `status` `active` / `done`, `created_at`),
  `journey_checkpoint` (`journey_id` = PK a FK, `tick`, `state`, `outbox`, `updated_at`) a
  `journey_intent` (`seq`, `journey_id`, `tick`, `by_player`, `body`). **Výprava za každou domovskou
  ves** (návrh Clauda, plán výprav – rozhodnutí 1): `create` zapíše `home_village_id` ze
  `state.home.villageId` a částečný unikátní index `journey_player_home_active_idx`
  (`player_id, home_village_id WHERE status = 'active'`) zaručí nejvýš jednu běžící výpravu na
  dvojici hráč × ves i při souběhu – druhé `create` vyhodí chybu databáze (`musterExpedition` vrátí
  lidi domů). Hráč s víc vsemi má víc běžících výprav. Migrace `0052` doplní sloupec z bodu
  (`state->'home'->>'villageId'`), řádky bez bodu uzavře (`done`, prázdná ves), nastaví `NOT NULL`
  a vymění starý index `journey_player_active_idx`. `journey_status_idx` a částečný
  `journey_checkpoint_outbox_idx` (`WHERE outbox IS NOT NULL`) slouží bariéře vsí.
- **Adaptér** `createJourneyRepository` (`adapters/journey-repository.ts`) – stejná sémantika zápisu
  jako createCampaignRepository: `saveCheckpoint` zamkne bod (`FOR UPDATE`) a vrátí `stale`, když se
  bod posunul nebo přibyl záměr do spočtených taktů, `addIntent` sdílí řádek bodu (`FOR SHARE`) a
  nezapíše záměr s taktem nejvýš bodem ani u skončeného výjezdu, verze bodu je `xmin`.
  `activeIn(hráč, ves)` vrací nejvýš jedno id (výprava z té vsi), `activeOfPlayer(hráč)` všechna id
  běžících výprav podle `created_at`, `id`; `onCell` čte políčko hloučku z `state->'groups'` (`@>`),
  výprava se dvěma hloučky se najde přes kterékoli z jejich políček. Skončený výjezd
  (`phase: 'done'`) přepne `status` na `done`; s nedoručenými událostmi ho `active()` vrací dál.
- **Začít znovu** – se živým rodem dostane každá výprava hráče záměr `all-home` a s rodem přejde
  na NPC účet (war.md – Začít znovu – rod převezme NPC; Výprava rodu, který převzalo NPC níž). Po
  konci hry (a s `discard`) `restartGame` ukončí všechny běžící výpravy hráče (`activeOfPlayer` →
  `JourneyRepository.end`, každá domovská ves mimo archiv dostane vlastní `away-ends`; pohled a rozkaz webu zatím berou první výpravu
  hráče, `musterExpedition` kontroluje `activeIn` pro vysílající ves). `end` (návrh Clauda):
  bod dostane `phase: 'done'` a prázdnou schránku, výjezd `status: 'done'` – bez událostí do vsí
  a bez znalosti. Domovská ves je v archivu a dál se nedopočítá, výjezd by na ni jinak čekal
  navždy, držel bariéru a nová hra by nesměla vyslat (`journey-active`). `end` zamkne řádek bodu
  jako `saveCheckpoint`; `saveCheckpoint` skončeného výjezdu s neskončeným stavem vrátí `stale`,
  takže souběžný worker výjezd neoživí. Výjezd ukončí i opakovaný restart bez vsí (pád mezi
  archivem a koncem výjezdu).
- **Bariéra** (`adapters/village-holds.ts`, tabulky `journey_hold_*` – war.md, Bariéra dopočtu) –
  mez vsi je `throughDay` bodu a drží ji ves na mapě skupiny nebo políčko od ní a **domovská ves
  běžícího výjezdu** (`state.home.villageId` – v `journey_hold_village` jako `alarmed` vedle vsí
  varování – i přednostní vsi). Výjezd čte domov
  každý den (`homeDay` – smrt člena doma); bez meze by ves mohla být napřed a na pořadí smyček
  workeru by záleželo, kdy výjezd smrt pozná (závěrečná recenze, návrh Clauda). Skončený výjezd
  domov nedrží. Testy: `village-holds.db.test.ts`, campaign-race.db.test.ts (worker vsí domovskou
  ves nedopočte za `throughDay` výjezdu). `GameDeps.journeys` (`packages/server/src/deps.ts`).

## Worker (Úloha 4 – `application/step-journeys.ts`)

- **Kolo** – `stepJourneys(deps, { nowMs })` → `JourneyResult[]` (`journeyId`, `outcome` jako
  `CampaignOutcome` tažení, `error`): každý aktivní výjezd (`JourneyRepository.active` – běžící,
  nebo s nedoručenými událostmi) pod zámkem tažení (`CampaignLock`, klíč = id výjezdu) do taktu
  `tickOfMs(nowMs)`; chyba jednoho výjezdu ostatní nezastaví (`failed`), cizí zámek = `busy`.
  Cyklus jako `stepOne` tažení: bod → doručit schránku bodu → záměry → dopočet → uložit →
  doručit. Stojící skupina se uloží nejvýš po `CHECKPOINT_TICKS` (40) taktech; hned se uloží s událostmi,
  na konci výjezdu, když výjezd čeká na ves (bariéra – mez vsi povyroste) a když se od uloženého
  bodu změnilo, co hráč vidí (`playerSeesChange`: poloha, cíl nebo dojetí hloučku podle id, fáze,
  `arrivedTick`, `horseWork` a `hunting` skupin, `mounted`/`horse`/hlouček členů, lov – Lov, Pohled,
  uplatněný záměr; bod se
  napřed převede `upgradeJourney`) – jedoucí skupina se tak ukládá každé kolo (≈ 1 s) a vojvoda na klik reaguje do vteřiny
  (Martin 14. 11. 2026: „kliknu do mapy… strašně dlouho mu trvá, než se rozjede“).
- **Dopočet s načítáním** – `computeWithLoads(deps, state, step)` v `step-shared.ts` je
  zobecněný dopočet tažení (`computeCampaign` ho volá nad stepCampaign, výjezd nad `stepJourney`):
  chybí-li taktu mapa nebo ves (bariéra Ú6.7), načtou se a výpočet pokračuje od zastaveného taktu.
  Spící ves na mapě skupiny (vymřelá nebo opuštěná – worker ji nedopočítá, její `lastDay` stojí) se
  bere jako hotová: `villageAt` jí pro jakýkoli den vrátí uložený stav, skupina na ni nečeká (Ruling 40).
  Svět dodá `villageGone` (ves se zkusila načíst a není, nebo je její sídlo v archivu) – výjezd,
  jehož domovská ves zanikla, skončí bez událostí a nečeká na ni navždy. Archiv
  (`VillageRepository.archivedOf`) se zjišťuje líně jako varování tažení: až když se takt ptá na
  zánik načtené vsi, která den ještě nemá – pojistka pro výjezd, který přežil restart jinou cestou.
  Tažení se na zánik neptá, archiv pro něj nečte.
- **Doručení právě jednou** – návrat do vsi (`away-ends`) a upozornění `journey-returned` se uloží
  se stavem do schránky bodu (`outbox`), pak je doručí `deliverOutbox` (sdílené s tažením – ves,
  která zanikla, se přeskočí, týž `ref` schránka vsi podruhé zahodí) a `clearOutbox` schránku smaže.
  Pád mezi uložením bodu a doručením: další kolo najde `outbox` v bodu a doručí ho (výjezd
  s nedoručenými událostmi je aktivní i po `done`). **Upozornění mají klíč** (audit A5): krok po
  každém taktu je označí `ref` `journey:<id>:<takt>:n<pořadí>` (tažení `camp:…`, `stampNotices` v
  `tick-context.ts`), `NoticeRepository.post` s už existujícím `ref` téhož hráče nic nezapíše
  (`player_notice.ref` + částečný unikátní index) – pád po doručení a před smazáním schránky tak
  upozornění nezdvojí. Ostatní volání `post` jsou bez `ref` a zapisují vždy.
- **Útok a boj skupin** (plán 2026-12-06-groups – Úloha A3) – výprava mimo místní mřížku dostane do
  světa dopočtu skupiny jiných výprav na mapách, kam se takt ptá (`LoadingDeps.parties` =
  `partiesOnCell` bez sebe sama – `CampaignWorld.partiesOn`, načtené jednou za kolo a mapu jako
  hlídky), a rody ve válce s jejím rodem (`StepJourneysDeps.wars` – `activeOf` jednou za kolo →
  `enemyHouses`). Záměry z boje (`JourneyStep.journeyCommands`) a útoky (`attacks`) jdou do schránky
  bodu (bod se uloží hned) a po `deliverOutbox` je doručí `deliverFightOutbox`
  (`StepJourneysDeps.fightDelivery`; rod útočníka `state.houseId`, čas taktu bodu) – i při doručení
  po pádu. Válka skupinu z mapy rodu ve válce nevrací – odvolání při vjezdu na mapu rodu ve
  válce i při začátku války zaniklo (groups.md – Rozhodnutí plánu 11).
- **Jídlo po cestě** (plán 2026-12-06-groups – Úloha B1b) – výprava mimo místní mřížku, jejíž lidé
  nesou jídlo (`carriesFood`), dostane do světa dopočtu rody, v jejichž vsích si ho doplní
  (`StepJourneysDeps.vassalages` – `activeOf` jednou za kolo → `foodHousesOf`: vlastní rod a druhá
  strana každého živého vazalství → `LoadingDeps.foodHouses` → `CampaignWorld.foodHouses`); rod vsi
  na mapě hloučku čte krok z portu varování (`alarmOwners` – `alarmOf`). Worker obojí zapojí
  (`apps/worker/src/main.ts`).
- **Paměť workeru** – vlastní instance `newCampaignMemory<JourneyState>()` (`CampaignMemory` má
  typ stavu jako parametr; poslední spočtený stav, mapy a vsi minulého kola, mřížky pochodu): konec
  kola (`forgetEnded`) zapomene záznamy, jejichž id mezi aktivními není, takže sdílená paměť
  s taženími by každé kolo zahodila záznamy druhé smyčky. Bod výjezdu se čte celý v každém kole –
  úložiště výjezdů verzi bodu zvlášť nehlásí (`CampaignMemory.points` jen u tažení).
- **Smyčka** – `apps/worker/src/journey-loop.ts`: po `stepCampaigns` pustí kolo v témže okamžiku
  `stepJourneys` (`JourneyLoopDeps.journeys`; `main.ts` – úložiště `gameDeps.journeys`, zámek,
  mapy a vsi jako tažení, války `gameDeps.wars`, doručení boje `fightDeliveryDeps(gameDeps)`). Chyby výjezdů se hlásí zvlášť od tažení
  („chyba výjezdu …“, „kolo výjezdů selhalo: …“ – stejná nejvýš jednou za minutu).
- **Testy** – `application/__tests__/step-journeys.test.ts` (porty v paměti, rody, sídla a války
  v paměti): kola s restartem = vcelku (dojetí, čekání, sám domů; `away-ends`
  i upozornění jednou), s pamětí tytéž body jako bez ní, druhé kolo od zapamatovaného stavu, pád mezi
  uložením a doručením (schránka vsi, upozornění), vjezd na mapu rodu ve válce skupinu domů nepošle,
  chyba jednoho výjezdu, zaniklá domovská ves,
  domovská ves archivovaného sídla (záznam zůstal, den stojí) a ves, která jen čeká na dopočet;
  `restart-game.test.ts` – restart ukončí výjezd (bez schránky, `activeOf` null, souběžné uložení
  `stale`); `journey-repository.db.test.ts` – `end`, `village-holds.db.test.ts` – ukončený
  výjezd nedrží, `village-repository.db.test.ts` – `archivedOf`;
  `war.test.ts` – opověď ani přepadení výjezd domů nepošlou; `settlement-repository.db.test.ts` – `holderAt`;
  `apps/worker/src/__tests__/journey-loop.test.ts` – výjezdy v kole.

## Mor (plán nákaz 2026-12-04 – Úloha 11)

disasters.md – Mor: výjezd vojvody je skupina, která se nakazí ve vsi s morem a nese ho 30 dní.
`discover` (po pohybu, ves na mapě se čte stejně jako dřív): stojí-li na cizí mapě vsi s morem
(`villageHasPlague`) hlouček skupiny, která je venku (`arrived`, fáze `out` – pobyt; za pochodu
ne), výjezd dostane `JourneyState.plagueUntil` (`plagueCarriedUntil`). Návrh Clauda: pobyt = stát na
mapě vsi (jedna ves, jedna mapa), ne u obydlí. `away-ends` domů (`finishGroup`, `everyoneHome`)
nese `plague`, je-li den návratu před `plagueUntil` (`carriesPlague`); ves nakazí domácnosti těch, kdo
se vracejí (`awayEnds` v `core/inbox.ts` → `bringPlagueHome`, zdroj `journey`), zavřená ves je nechá
čekat za vsí. Dluhy (návrh Clauda): hlouček, který v taktu opustil domovskou mapu vsi s morem
(`leaveHome` v `journeyTick` – hloučky na domovské mapě před pohybem; lov na ní ani návrat nic), mor
vynese (`plagueUntil` od toho dne – jako vojsko při vyslání). Výjezd s morem, jehož hlouček stojí
(pobyt) na mapě cizí vsi bez moru, jí ho přinese: `discover` → `bringPlague` – událost
`journey-plague` (`ref` `journey:<id>:plague:<ves>`, `fromName` domovské vsi) jednou za výjezd
(`JourneyState.plagueTo`); ves ji vyřídí `journeyBringsPlague` (`plague-carriers.ts` – domácnost ze
seedu vsi a dne, zavřená ves nic; kronika „přinesla ho družina vojvody z …“). Test
`war/__tests__/journey-plague.test.ts`.

## Hlídky (plán 2026-12-05-patrols – Úloha 1 – `domain/war/patrol-types.ts`)

docs/design/patrols.md: hlídka je stojící skupina výpravy s nastavením hlídání – vyslání, jídlo
ze zásob vsi, návrat i scéna jsou výprava beze změny.

- **Typy** – `patrol-types.ts`: `PatrolSettings { inward, outward }` (dovnitř = ke dvorci vsi
  mapy, ven opačně), směr `PatrolDirection { blocked, feeCoins, ownPass }`, `PatrolWay`
  (`'inward' | 'outward'`), `OPEN_DIRECTION` (nic neblokuje). `patrolBlocks(s)` – některý směr
  blokuje; `validPatrolSettings(s)` – oba směry, přepínače boolean, `feeCoins` celé nezáporné
  bezpečné číslo; `cleanPatrolSettings(s)` – kopie jen s poli tvaru (do záměru i bodu).
- **Stav** – `JourneyParty.patrol?` (vždy s blokováním; bez něj skupina jen stojí nebo jde)
  a `JourneyParty.bySteward?` (hlídku poslal správce – Úloha 7; jen s `patrol`).
- **Příkaz** `{ kind: 'patrol', people?, settings, bySteward? }` (`applyCommand` → `setPatrol`;
  `bySteward` posílá jen úloha správce `stepStewardGuards` – nastavení bez něj značku smaže): platí celým
  skupinám vybraných lidí (`chosenMembers` – bez dělení, bez `engaged`) ve fázi `out`; neplatné
  nastavení se zahodí, `null` i nastavení bez blokování pole smaže. Stojící skupině lhůta začne znovu
  od taktu příkazu, jedoucí platí nastavení až od zastavení (návrh Clauda). Rozkaz (`orderParty` –
  `go`, `cross`, `home`) i `turnHome` (čekání, `recall`, ztráta vojvody, konec lovu) pole i `bySteward` smažou;
  zbytek skupiny po rozdělení (`stopRest`) hlídá dál.
- **Čekání** – `journeyTick` přeskočí skupinu s `patrolBlocks(p.patrol)`: stojí, dokud ji hráč
  neodvolá; `waitDaysLeft` (`journey-view.ts`) je pro ni null.
- **Use-case** – `ExpeditionCommand` `{ kind: 'patrol', settings }` (`application/expedition.ts`):
  jen členům výpravy – `commandParty` s lidmi ze vsi vrátí `recruits` a `musterExpedition` pak
  `nobody` (`verify`; i neplatné nastavení); záměr `{ kind: 'patrol', people, settings }` nese
  nastavení přes `cleanPatrolSettings`. Pohled `PartyView.patrol`.
- **Rozhraní** (Úloha 8; Martin 6. 12. 2026) – rozcestník Stráž vedle tlačítka Domů otevře
  nastavení hlídky stojící skupiny (`ExpeditionButtons` `patrol`, `PatrolRows`, `patrolPanelState`,
  `useExpeditionOrders` `patrol`); letošní mýto hlídek ukazuje panel cesty (`VillageRoad.toll`) –
  web-ui.md, Panel hlídky.
- **Scéna** (Úloha 9) – stojící hlouček hlídky nese v pohledu bod registru (`PatrolSpotView` –
  `PartyView.groups[].patrol`, `ExpeditionVisitor.groups[].patrol`) a scéna u něj kreslí závory –
  scene-village.md, Závora hlídky ve scéně.
- **Čísla** – `ROAD_PATROL` v `rules-war.ts`: `sampleM` 10 (body cesty před a za bodem nejblíž hlídce – směr; Setkání),
  `stewardGuardM` 150 (správce staví hlídače od branky dvorce); dohled z `WAR.sight`.
- **Testy** – `war/__tests__/journey-patrol.test.ts` (typy, s blokováním nečeká, bez blokování se
  vrací, `go`, `recall` a `null` nastavení smažou, nastavení na jedoucí skupině, celá skupina bez
  dělení, neplatné se zahodí, pole navíc), `application/__tests__/expedition-patrol.test.ts`
  (záměr s `people`, čištění a neplatné nastavení, s rekrutem odmítne, `PartyView.patrol`
  a `waitDaysLeft`).

### Registr hlídek (Úloha 2 – `domain/war/journey-patrol.ts`, `application/patrols.ts`)

Karavany, výpravy na trh a poutníci (Úlohy 3–11) hledají hlídky podle políček v registru, ne
v bodech všech výprav.

- **Body v kroku** – `journeyPatrolSpots(s, ctx)`: každý stojící hlouček (`arrived`, s živým
  členem) skupiny s `patrolBlocks(p.patrol)`, fází `out` a `arrivedTick` ≠ null je jeden
  `JourneyPatrolSpot` (`partyId`, `groupId`, `cell`, `pos`, `sightM`, `target`, `settings`,
  `bySteward?`, `members` – id živých lidí hloučku pro boj s vojskem, Úloha 12; bod uložený dřív
  je nemá – v JSONB `road_patrol.point` bez migrace). `sightM` = `WAR.sight.openM`, stojí-li hlouček v buňce `MARCH_FOREST` mřížky
  `gridOf(cell, day, ctx)`, `WAR.sight.forestM`. `target` (cíl směru dovnitř) = `villageGate`
  nejstarší živé vsi mapy (`villageIds` jsou podle založení; spící – `isVillageAsleep` – a zaniklá
  se přeskočí), na mapě bez ní střed mapy `{ x: 0, z: 0 }`. Skončená výprava a výprava místní
  mřížky (`localGrid`) body nemají. Ves bez hotového dvorce: `villageCentre` (`journeyHome` bere
  staveniště – rozdíl jen u právě zakládané vsi, návrh Clauda).
- **`JourneyStep.patrols`** – `stepJourney` je spočte pro vrácený stav (`withPatrols`); chybí-li
  k nim mapa nebo ves (hlídka stojí na mapě, o kterou se takt neptal), krok vrátí `patrols: null`
  a v `waiting` to, co chybí – `computeWithLoads` je načte a krok bez taktů body spočte znovu.
- **Bod registru** – `PatrolPoint` (`patrol-types.ts`; port ho re-exportuje) = spot + `key`
  (`patrolKey` – `${journeyId}:${groupId}`), `journeyId`, `homeVillageId`, `houseId`, `playerId`;
  `patrolPoints(s, spots)`.
- **Port** `PatrolRepository` (`application/patrols.ts`): `syncJourney(journeyId, points)` nahradí
  body výpravy, `onCells(cells)` a `ofVillage(villageId)` čtou body podle klíče, `byKey(key)` jeden
  bod (cíl tažení – war.md – Vojsko proti hlídce). Kolo výjezdů
  (`stepJourneys`, `StepJourneysDeps.patrols`) po úspěšném `saveCheckpoint` zavolá `syncJourney`
  s body uloženého stavu – i prázdnými (rozkaz, odvolání, konec výpravy, zánik domovské vsi);
  s `patrols: null` registr nechá do dalšího uložení. Chyba registru = výsledek `failed`, bod je
  uložený a jeho schránka se doručí v dalším kole. Bez uložení (`stale`, nic se nezměnilo) se
  registr nesrovnává – nastavení i dojetí hlídky jsou změny, které hráč vidí, a bod se uloží hned.
- **Zavřená ves** (Úloha 6) – `syncPatrols` v `stepJourneys`: před `syncJourney` porovná úplné
  uzavření domovské vsi (`villageClosure` bodů `ofVillage` na její mapě) před srovnáním a po něm
  a změnu zapíše do schránky vsi (`patrol-closure`); ptá se jen výprava, jejíž skupina v bodě před
  uložením nebo po něm úplně uzavírá (`fullClosure`). Podrobnosti: village-contagion.md – Zavřená ves.
- **Úložiště** – tabulka `road_patrol` (`schema/road-patrol.ts`, migrace `0058_road_patrol`):
  `key` PK, `journey_id` FK `journey` (kaskáda), `home_village_id`, `cell_x`, `cell_y`, `point`
  (`PatrolPointBody` – zbytek bodu), `updated_at`; indexy podle políčka, výpravy a vsi. Adaptér
  `createPatrolRepository` (`adapters/patrol-repository.ts`; `onCells` políčka jako dvě pole přes
  `unnest` – svět karavan se ptá na ≈ 3 000 map naráz): `syncJourney` v transakci zamkne řádek
  výpravy (`no key update` – záměry s cizím klíčem neblokuje), smaže její body a vloží nové jen
  u výpravy `active`. `createJourneyRepository` – `end` (Začít znovu) body výpravy smaže v téže
  transakci – kolo výjezdů skončenou výpravu už nepočítá. Ve workeru `GameDeps.patrols`
  (`packages/server/src/deps.ts`) → `journeyDeps` (`apps/worker/src/main.ts`).
- **Testy** – `war/__tests__/journey-patrol.test.ts` (bod s cílem u branky dvorce nejstarší živé
  vsi, mapa bez vsi – střed, hustý les – `sightM` 50, jedoucí skupina bod nedá, chybějící ves –
  null a `waiting`), `application/__tests__/step-journeys-patrol.test.ts` (uložený bod srovná
  registr, rozkaz smaže body, konec výpravy smaže body, chyba registru – `failed`; paměťový port
  `in-memory-patrols.ts`), `patrol-repository.db.test.ts` (srovnání nahradí, `onCells`, `ofVillage`,
  `byKey`, `end` smaže a skončená výprava body nedostane, kaskáda při smazání výpravy).

### Setkání (Úloha 3 – `domain/war/patrol-encounter.ts`, `patrol-path.ts`)

Čisté funkce bez krajiny – karavany (Úloha 4), výpravy bez chůze (Úloha 10) a chůze výprav
(Úloha 11) je volají se svou cestou po jedné mapě (lomená čára `Pos[]` v metrech mapy).

- **Kdo potká** – `patrolPasses(points, cell, path)`: body registru na mapě `cell`, od kterých má
  cesta nejbližší bod (přesný průmět na úsečky, ne vzorky) nejvýš `sightM` (včetně). Každá hlídka
  nejvýš jednou (bod nejblíž, při shodě první po cestě); výsledek `PatrolPass { point, way, at }`
  seřazený podle `at` (délka cesty k bodu nejblíž, m; při shodě podle `key`).
- **Směr** (Rozhodnutí plánu 4) – vzdálenost k `target` v bodech cesty `ROAD_PATROL.sampleM` před
  a za bodem nejblíž (na koncích cesty konec sám): klesá nebo je stejná (rozdíl do `TIE_M`) →
  `inward`, jinak `outward`. Hlídka přesně na cíli směru: míjí-li ji cesta, vzdálenost před a za je
  stejná → dovnitř v kterémkoli místě; cesta do branky dovnitř, z branky ven. Přesný bod místo
  vzorků po 10 m – u vzorků by výrok u hlídky na cíli závisel na tom, kam padne vzorek (návrh
  Clauda).
- **Výrok** (Rozhodnutí plánu 5) – `patrolVerdict(pass, travellerVillageId)` →
  `PatrolVerdict`: neblokovaný směr `free`; vlastní lidé (`travellerVillageId` =
  `homeVillageId` bodu) `free` s `ownPass`, jinak `blocked`; cizí (i karavana – `null`)
  `{ kind: 'fee', coins }`, poplatek 0 `free`.
- **Úsečky výprav bez chůze** (Rozhodnutí plánu 7) – `mapEdgePoint(cell, toward)`: bod okraje mapy
  ve směru znaménka rozdílu políček (krok jako `cellsToward`) – střed strany pro krok rovně, roh
  pro šikmo (jako `routeRiverSteps`), strany na ±960 m (`LANDSCAPE_SIZE` × `CELL_SIZE_M` / 2),
  sever = +y = +z; táž mapa střed `{ x: 0, z: 0 }`. `straightMapPath(cell, from, to)` – dva body:
  `Pos` (branka dvorce) zůstane, `GridCell` (předchozí či další mapa) → `mapEdgePoint`.
- **Cesta karavany** (Rozhodnutí plánu 6, Úloha 4) – `caravanMapPath(landscape, cell, prev, next)`:
  osa stezky `landscapeTrailLines` od strany k `prev` ke straně k `next` – osa od kraje ke kraji
  (prémiová krajina) otočená podle stran, nebo úsek stezky kostry od strany `prev` k bodu obejití
  vsi a úsek od něj ke straně `next` (strana konce osy = bod do 0,5 m od okraje). Bez krajiny, bez
  stezky k některé straně, krok šikmo nebo táž strana → `straightMapPath`, s krajinou přes vodu
  brodem (`fordedSegment` – scene-village.md – Cesty mezi vsemi ve scéně, Brodem). Volá ji svět karavan
  (village-trade.md – Mýto).
- **Testy** – `war/__tests__/patrol-encounter.test.ts` (100 m potká a 200 m ne, `sightM` 50 – 80 m
  nepotká, jiná mapa, lomená cesta, dvě hlídky v pořadí cesty, ke dvorci a od dvorce, hlídka na
  cíli = dovnitř po půl metru posunu, mapa bez vsi, cizí platí, poplatek 0 je volno, vlastní
  s `ownPass` a bez, neblokovaný směr), `patrol-path.test.ts` (8 směrů, vzdálená a táž mapa, od
  branky k okraji, přes mapu, k brance hostitele); `caravanMapPath` v
  `application/__tests__/step-caravans-patrol.test.ts` (krajina prázdné mapy z `emptyCellTerrain`).

### Cesta výpravy bez chůze (Úloha 10 – `domain/war/patrol-route.ts`)

Výprava na trh a zásilka (village-trade.md – Výprava na trh, U hlídek; vassalage.md – Zásilky,
U hlídek) rozhodují u hlídek při odeslání pro cestu tam i zpět podle registru v tu chvíli
(Rozhodnutí plánu 7).

- **Mapy a úsečky** – `routeMaps(from, to)`: výchozí mapa a `cellsToward` (index 0 = domov,
  poslední = cíl). `routePatrols(points, maps, gates, traveller)`: na každé mapě `straightMapPath`
  – doma od branky `gates.from`, u cíle k brance `gates.to` (null – střed mapy), jinak mezi body
  obvodu k sousedním mapám cesty; cesta zpět táž úsečka pozpátku. Pro každé `patrolPasses` výrok
  `patrolVerdict` → `RoutePatrol { key, villageId, leg, mapIndex, verdict }` v pořadí cesty (tam
  od domova, zpět od cíle); `RoutePatrols { lastMap, met }`.
- **Rozhodnutí** – `routeTolls(route, { coins, dayCoins, detourDays })`: některý výrok `blocked`
  → `PATROL_BLOCKED_REASON`; poplatky sečtené po mapách a cestách; domovská a cílová mapa se platí
  vždy – nemá-li na ně ves mince, `PATROL_TOLL_REASON`; mapu mezi nimi (v pořadí cesty) zaplatí,
  je-li součet nejvýš `detourDays` × `dayCoins` (při shodě zaplatí jako karavana – návrh Clauda)
  a zbývají mince, jinak objede (`detourMaps` – indexy `routeMaps` tam a zpět). `tollPaid` – táž
  hlídka tam i zpět jednou se součtem. Cena dne `tripDayCoins(lidé)` = lidé ×
  `FOOD_NEED_KG_PER_YEAR.adult` ÷ 365 ÷ `MARKET.grainKgPerCoin` (≈ 0,005 mince na člověka – mapu
  mezi domovem a cílem s mýtem aspoň 1 mince tak výprava skoro vždy objede).
- **Use-case** – `routePatrolsOf(deps, { from, to, travellerVillageId }, gateOf)`
  (`application/nearby.ts`): jeden dotaz `onCells` na mapy cesty, branku dvorce (`villageGateOf`
  – `villageGate` v krajině sídla) zjistí jen pro konec, na jehož mapě hlídka stojí; bez registru
  nebo bez potkané hlídky undefined – výprava jede jako dřív.
- **Testy** – `war/__tests__/patrol-route.test.ts` (mapy cesty, mezimapa tam i zpět a mimo dohled,
  doma od branky ven a zpět dovnitř s vlastní hlídkou bez průchodu, pořadí cesty zpět; cena dne,
  zastavení, platba na koncích se součtem za hlídku, bez mincí, objížďka, levná mezimapa a došlé
  mince, dvě hlídky na mapě, volno).

### Chůze (Úloha 11 – `domain/war/journey-patrol-pass.ts`)

Výjezd vojvody a skupiny výprav pěšky rozhodují u hlídek za chůze, krok po kroku (Rozhodnutí
plánu 8); vojsko hlídky nevidí (Rozhodnutí plánu 9).

- **Svět** – `CampaignWorld.patrolsOn(cell)`: body registru na mapě; null = nenačtené – takt čeká
  (`MissingData` s políčkem). V kole workeru `computeWithLoads` (`patrolWorld`): mapu, na kterou se
  takt ptá poprvé, si zapamatuje a `load` načte všechny jedním `onCells` – jen mapy, kde jde
  hlouček. Registr dostane jen výjezd (`LoadingDeps.patrols` ← `StepJourneysDeps.patrols`; výprava
  místní mřížky bez něj), tažení ne.
- **Krok** – `moveGroups` před krokem uloží místo (`stepStart`), po kroku (kromě `stuck`)
  `patrolStep`: cesta kroku je úsečka od místa před krokem k místu po něm (krok za takt je pod 2 m);
  po přechodu okrajem úsečka k okraji staré mapy (`edgeCrossing` zpět) a táž úsečka končící v místě
  vstupu na nové. `patrolPasses` s body mapy bez hlídek vlastní výpravy (`journeyId`), výrok
  `patrolVerdict` za domovskou ves.
- **Placení** – hlídky, kterým hlouček ještě nezaplatil (`JourneyGroup.paidPatrols`), s poplatkem:
  součet z mincí domovské vsi (`villageAt` dne, celé kusy, bez dnešního `JourneyState.tollSpent` –
  stav vsi ho zná až od zápisu). Stačí-li, zaplatí všem najednou: domovu `toll-spent` (mince −,
  nejvýš na 0 – `tollSpent` v `trade/merchants.ts`) s `to` – vsi hlídky pošle `toll-paid` (`key`
  `journey:<id>`) až domovská ves z odchozí schránky, a jen s mincemi, které jí skutečně ubyly
  (dvě výpravy téže vsi tak týž den nezaplatí víc, než ves má – CR 16. 12. 2026; starší zápisy bez
  `to` poslal krok výpravy); `ref` `journey:<id>:<takt>:spent|paid:<hlouček>:<klíč hlídky>` (víc
  hloučků v taktu, `ref` schránky je jedinečný napříč vsemi). `paidPatrols` drží hlídky, které cesta kroku
  ještě potkala, a nově zaplacené – kdo z dohledu odejde a vrátí se, platí znovu.
- **Zastavení** – výrok `blocked` (vlastní lidé bez průchodu), nebo mince nestačí: krok se vrátí
  (`start`, úsek se spočte znovu) – hlouček stojí na posledním místě mimo dohled. Venku bez mincí
  stojí jako po dojetí (`arrived`, po `waitDays` domů); jinak (vlastní lidé, návrat domů)
  `JourneyGroup.patrolHeld` = den: `moveGroups` ho do konce dne přeskočí a další den zkusí krok
  znovu; skupina venku s ním čeká (`arrivedTick` – po `waitDays` domů), vracející se nečeká. Průchod
  `patrolHeld` smaže (skupina venku zase jde – `arrivedTick` null), rozkaz taky (`orderParty`,
  `turnHome`, `stopRest`). Při prvním zastavení upozornění `patrol-stopped` – `journeyId`, vůdce
  hloučku `leader` a `female` (`partyLeader`; bez vojvody skupiny bez jména); web „Bořivoj neprošel
  přes hlídku.“ (4. pád jmen nejde odvodit – návrh Clauda).
- **Testy** – `war/__tests__/journey-patrol-pass.test.ts` (zaplatí jednou, bez mincí zastaví mimo
  dohled, po `waitDays` domů, vlastní lidé stojí a zkoušejí to další den, návrat nečeká a po
  otevření dojde, hlídka téže výpravy, bez hlídek beze změny, po kouscích = vcelku),
  `application/__tests__/step-journeys-patrol.test.ts` (hlídka z registru – zápisy obou vsí),
  `apps/web/lib/__tests__/player-notices.test.ts`.

### Vojsko proti hlídce (Úloha 12a – `journey-parties.ts`)

Boj počítá tažení (`docs/code/war.md` – Vojsko proti hlídce); výprava jen převezme ztráty.

- **Příkaz** – `JourneyCommand` `{ kind: 'army-losses', party, fallen, wounded, turnHome }` posílá
  jen tažení (CampaignStep.journeyCommands; hráč ho poslat nemůže – `bodyOf` v `expedition.ts`
  ho nestaví). `applyCommand` → `armyLosses`: živý člen z `fallen` je `fallen`, z `wounded`
  `wounded` a `woundedDay`; domovská ves dostane za každého `journey-casualty` s `by: 'army'` (den
  taktu, `ref` jako u šelem). S `turnHome` jde skupina `party` (je-li venku) domů – `turnHome`
  smaže hlídání. Po záměrech taktu `journeyTick` zavolá `afterLosses` (hlouček bez živých zmizí,
  výprava bez skupin skončí). Ztráty z boje skupin nesou `by` – Útok a boj skupin níž.
- **Ves** – `inbox.ts`: `journey-casualty` s `by: 'army'` → `applyArmyCasualty`
  (`war/raid-apply.ts`): padlý jako `applyLineManFell` (kronika `death` s `cause: 'war'`, bez
  pohřbu, nástupnictví týž den), raněný `wound` (`WAR.wounded.days`, los smrti na rány).
- **Testy** – `war/__tests__/journey-patrol.test.ts` (ztráty a návrat, poražené vojsko – hlídka
  stojí, padli všichni – výprava skončí), war/**tests**/patrol-campaign.test.ts
  (`applyArmyCasualty`).

## Rozkazy a pohled (Úloha 5 – `application/journey-view.ts`, `journey-order.ts`)

- **`orderAim`** (`journey-order.ts`) – jediné ověření rozkazu, společné pro první rozkaz
  (`musterExpedition` – vůči domovské vsi) a pozdější (`commandParty` – vůči políčku a poloze, kde
  skupina je). Vrací políčko, kam rozkaz
  míří (pro dotaz na válku; `home` = null), nebo `invalid` (neznámý druh rozkazu za běhu, bod mimo mapu, nekonečné číslo,
  `cross` na nesousední políčko) / `unreachable` (`reachableGoal` – skupina tam nedojde). Vyslání
  obojí hlásí jako `unreachable`, pozdější rozkaz `invalid` jako `refused`.
- **Za hranicí světa** (plán mostů, Úloha 2b; Rozhodnutí 24; world-skeleton.md – Hranice po horách,
  Martin 9. 12. 2026): `cross` na políčko mimo `insideWorld(worldSeed, ·)` – horskou mapu i venku
  za horami (maska světa – world.md, Hranice a brány) – je `unreachable` (ne `invalid`; nesousední
  políčko zůstává `invalid`); za hory nikdo nedojde. Na okrajové mapě stěna hor v mřížce pochodu
  (war.md – Pohyb vojska – Mřížka): na straně k horám hlouček k okraji nedojde, jen mezerou
  u bodu řeky či stezky. Seed světa dostane `orderAim` posledním
  parametrem z `ExpeditionDeps.worldSeed` (povinné – web `apps/web/lib/journey.ts`, worker
  `stewardGuardDeps` v `apps/worker/src/main.ts`). Tažení se plánem a živým vedením zrušilo
  (groups.md, bod 1), cíl za hranicí tak řeší výprava (`unreachable`).
- **Most a povodeň** (plán mostů – Úloha 17) – výjezd jde stejnou mřížkou jako vojsko (`gridOf`,
  `gridOn` v `expedition.ts`, `declare-hunt.ts`): po mostě přes řeku × 1,7, za povodně mapy
  (`mapFordsClosed`) brodem ne – objede jiným brodem nebo mostem, jinak hlouček stojí; po cestě
  tempem podle jejího druhu (code/war.md – Mřížka).
- **Cesta jako zkratka** (Martin 5. 12. 2026) – hlouček jde po síti cest (stezka, cesty vsi,
  mosty), když tam dojde dřív než přímou trasou; při shodě přímo (code/war.md – Trasa – Cesta jako
  zkratka).
- **Do dvorce = Domů** (Martin 18. 11. 2026; lord-control.md – Rozkazy) – `homeByManor`
  (`expedition.ts`, v `commandParty` i `musterExpedition` hned po `select`): „Jdi sem“ s bodem
  v dvorci domovské vsi (`manorArea` v `expedition-people.ts` – `dwellingBox` hotového dvorce
  i s pozemkem a dvorem, týž obdélník jako v mřížce pochodu; `inManorArea`) na její mapě (bez
  `cell` mapa vůdce výběru) je pro členy výpravy rozkaz `home`; rekruti z výběru vypadnou – zůstanou
  doma, takže rozkaz jde bez zámku vsi (návrh Clauda). Výběr bez členů beze změny.
- **`expeditionViewsFor(deps, { playerId })`** (`expedition-view.ts`) – pohledy hráče na **všechny**
  jeho běžící výpravy (`activeOfPlayer`, jedna za domovskou ves; bod převede `upgradeJourney`,
  skončená a cizí výprava prázdno). `ExpeditionView` nese `villageId`, takt, den, domov a `homePos`,
  `parties[]` (`PartyView`: fáze, `controllable`, `leaderId` = `partyLeader` živých, `waitDaysLeft`
  – hlídka s blokováním null –, `horseWork`, nastavení hlídky `patrol` – Hlídky –, hloučky `groups[]` – u jdoucího hloučku i `setOut` (`groupSetOut` v `journey.ts`: začátek
  současného úseku `leg.points[0]` a poslední takt, kdy tam stál – takt bodu bez taktů chůze, ušlé
  metry louky ÷ krok skupiny `partyStepM`; scéna podle něj ví, kdy se stojící hlouček rozjel –
  Scéna vsi) – a lidé `people[]` s hloučkem, jezdcem, koněm, `strength` – na koni
  `strengthMounted ?? strength` –, raněním, ženou a dítětem podle `bornDay` ve dni bodu) a `seen`
  (klíč `x,y` – znalost rodu sloučená s `seen` výpravy pro každé cizí políčko hloučku, jeden dotaz
  na políčko; domovská mapa nic).
- **`expeditionVisitorsOn(deps, { playerId, villageId })`** (`journey-view.ts`) – skupiny výprav
  na mapě vsi hráče. Hostitel vidí skupinu, když vidí aspoň jeden její hlouček na této mapě
  (`inSight`); vlastní skupiny vždy. Výsledek `ExpeditionVisitor`: id výpravy a skupiny, `own`,
  `villageId` (domovská ves vlastní skupiny, cizí null), jméno vůdce (`partyLeader`) a rodu, takt,
  hloučky na této mapě (cíl jen u vlastní skupiny) a jejich lidé (vojvoda, kůň, vedený kůň, žena,
  dítě; `personId` jen u vlastní skupiny, cizí null).
- **Kostel v pohledu** (plán 2026-12-10-church-attack – Úloha 10): lidé v kostele vlastní vsi jsou
  jen v pohledu jejich hráče – `ExpeditionView.churches` (`churchViews`: mapa, ves, kostel, dveře
  prvního hloučku a počet živých lidí všech hloučků v témže kostele) a `PartyView.groups[].church`
  (ves a kostel; web je ve scéně nekreslí – `sceneJourneysOf`, jako hlouček v lese). Hlouček
  v kostele nevidí nikdo (`expeditionVisitorsOn` vynechá každý hlouček s `inside`). Práce u
  napadeného kostela – `groups[].churchWork` v obou pohledech (`churchWorkAt` v `journey-church.ts`,
  jako `buildingBurnAt`): `door` – hlouček se schopným mužem u zavřených dveří, na kterých se pracuje
  (`doorManHours`, ještě ne `doorBroken`); `ladder` – nosič žebříku (`ladder.groupId`) s fází
  `fetch` / `make` (`at` okraj lesa), `carry` (`at` dveře) a v den zapálení `up` (nosič stojí
  u dveří do `WAR.burn.reachM` – žebřík u zdi a muž na střeše); `arrows` – v den zapálení hlouček
  se střelci v dostřelu od středu lodi (`archers`). Vždy i `roof` (střed lodi). Den zapálení čte
  pohled ze záznamu `JourneyChurch` (`litDay` a místo kostela `at` – `lightChurch` ho zapíše), takže
  šípy a žebřík jsou vidět i po konci útoku. `journeyWrecks` vrací i `churches` (id a den zapálení,
  do dne po zapálení) – hostitel uvidí hořící střechu dřív, než ves dostane `church-fire`.

## Objevování (Úloha 6 – `domain/war/seen.ts`)

- **Stav** – `JourneyState.seen` (volitelné): pro každé cizí políčko `x,y`, kde muži byli,
  `SeenCell` – `villageId` vsi na mapě, stopa `trail` (body `[x, z]` po `JOURNEY.trailStepM` 20 m,
  seřazené podle x, pak z, bez opakování; mlhu z ní odkryje prohlížeč stejným dohledem) a naposled
  viděné stavby `parts` seřazené podle klíče (`SeenPart`: `key` = druh a id – `dwelling:12`,
  `site:40`, `pen:3`, `sacred:7`, `church:55`, `fortification:2` –, místo `pos`, den `day` a data
  pro scénu `data`) a `since` – první den, kdy se záznam do mapy díval (Znalost rodu – pokrytí).
  Domovská mapa tu není – hráč ji zná celou.
- **Takt** – po pohybu `discover` (`journey.ts`): na každé cizí mapě `lookOnMap` s očima všech
  hloučků na ní (`eyes` = jejich polohy), mřížkou `gridOf` a stavem vsi `villageAt` pro den taktu. Ves bez spočteného
  dne krok zastaví (`MissingData`) – i když skupina stojí; mapu sousedního políčka proto krok čte už
  v taktu přechodu okraje. Jiná ves na mapě než dřív (stará zanikla) – stavby staré vsi se zahodí,
  stopa i `since` zůstanou (`lookOnMap` – totéž bere pohled tažení).
- **Zprávy** – za `discover` výprava vymění zprávy s vsí na každé mapě, kde stojí hlouček, a zná
  přepadení ze stop, kolem kterých prošla (`journeyTidings` – [zprávy](news.md), Skupiny).
- **`lookAround(prev, { village, eyes, grid, day })`** – stavby v dohledu (`inSight`: 150 m, z lesa
  a do lesa 50 m – hustým lesem vede jen stezka, její buňka nese `MARCH_FOREST`, takže dohled na ní je 50 m, v okrajovém pruhu bez `MARCH_FOREST` 150 m; `forest-doors.test.ts`) zapíše s dnešním stavem a dnem; známou stavbu, která ve vsi už není a její místo
  je v dohledu, zapomene; co je mimo dohled, zůstane („stará zpráva“). Co muži dnes už viděli, se
  týž den znovu nepřepisuje – stav vsi pro den je jeden; výjimka je most, který mezitím padl
  (`seenToday` – jiné `gone`: dosekaný Útokem skupiny, jinak by ho rod do dalšího dne viděl stát;
  den záznamu zůstává a klíč scény `seenSceneKey` proto nese i `gone`). `prev` nemění a beze změny vrátí týž
  objekt, takže takt znalost map nekopíruje (`journeyTick` kopíruje stav bez `seen`). Stavbu, která
  v dohledu zmizela, zapíše do `SeenCell.gone` (`{ key, day }`, seřazené podle klíče; bez zániku
  pole chybí) – bez toho by ji sloučení se starou znalostí rodu vrátilo (Znalost rodu). První
  pohled do mapy zapíše `since`; záznam se stopou bez `since` (z doby před ním) ho nedostane.
- **`sightingsOf(village, day)`** – co je ve vsi vidět: obydlí včetně dvorce, staveniště obydlí
  a přestavby, modly a svatyně (i rozestavěné), ohrady, kostel i jeho staveniště a opevnění. Ne
  pole, sady, hřbitovy, lomy, stohy, jámy, cesty, lidé, zvířata ani zásoby; stavební huť nemá ve
  stavu vsi místo (mistři jsou lidé). Opevnění má body `eyesAt` = navzorkovanou křivku obvodu
  (`fortificationOutline`) – odkryje se celé, jakmile muž dohlédne na kterýkoli bod. Opevnění bez
  bodů (starší po čtvercích) převede už načtení vsi (`fort-points`).
- **Data** – `SeenData` nese jen to, co čte scéna: `SeenDwelling` (typ, poloha a natočení, stav,
  pozemek, řemeslo dílny, `plainShape`, průběh bourání), `SeenSite` (typ, poloha, průběh
  `buildProgress`, pozemek, řemeslo), `SeenPen` (druh, čtverce a mřížka, hotová, průběh, stav
  opuštěné ohrady, bourání), `SeenSacred`, `SeenChurch` (typ, rozměry, poloha, střecha, výzdoba,
  průběh `churchProgress`, vyhořelá střecha `roofBurnedDay` – staveniště nové střechy `roofOnly`
  kostel nezakryje, stojí vyhořelý jako ve scéně vlastní vsi) a `SeenFortification` (celé opevnění a stavby na něm `SeenFortWork` –
  `done` bez kácení dřeva, takže `fortSegmentProgress` vyjde jako ze stavby). Nikdy lidi,
  domácnosti, zvířata, kněze, hroby ani zásoby (`storesKg`, dříví dílny, zahrada) – hlídá test.
  Od Úlohy 9a i `SeenThreshing` (humno hotové či rozestavěné, bourání – klíč `threshing:id`),
  `SeenKiln` (milíř: fáze, průběh, uhlí – `kiln:id`), `SeenKilnRemnant` (milířiště),
  `SeenRuin` (rozvalina obydlí vč. ohořelé, pozemek, řemeslo – `ruin:id`) a `SeenSacredRuin`
  (padlá modla či svatyně). U rozvalin a milířiště je `overgrowth` z dne pohledu (stará zpráva).
  Od Útoku na most (8. 12. 2026) i `SeenBridge` (hotový most: druh, konce, zaniklý s `gone` –
  klíč `bridge:id`, `eyesAt` = oba konce) – cíl Útoku na cizí mapě; rozestavěné mosty ne.
  Dům, který shořel, tak po pohledu na jeho místo ve znalosti zůstane jako rozvalina (zmizí
  `dwelling:id`, přibude `ruin:id`). Test úniku pokrývá všechny druhy včetně opevnění se stavbou.
- **Výkon** – seznam viditelného se pro týž objekt stavu vsi a den počítá jednou (`WeakMap`, nejvýš
  4 dny na ves jako `MarchGridMemo`; seznam je zmražený a data jsou kopie – výsledek na paměti
  nezávisí); obdélník bodů každé stavby je předběžné síto dohledu (obvod opevnění má stovky bodů).
  Měřeno 13. 11. 2026 – ves se 40 domy, palisádou a 2 staveništi, herní den = 344 taktů po kolech
  4 taktů jako ve workeru, medián ze 3 běhů, bez objevování → s ním: stojí ve vsi 0,8 → 9,4 ms za
  den s novým stavem vsi (mřížka cizí mapy 5,7 ms, seznam viditelného 0,2 ms), s plnou pamětí
  0,6 → 1,8 ms; jede kolem vsi 16,9 → 16,7 ms (nový stav vsi), 9,0 → 9,5 ms (s pamětí); stojí na
  mapě mimo dohled všeho 1,0 ms (bez síta 15,4 ms).
- **Pohled** – `JourneyView.seen`: `SeenCell` mapy, na které skupina je (od Úlohy 11 sloučený se
  znalostí rodu – Znalost rodu: Další výjezd); na domovské mapě null.
- **Testy** – `domain/war/__tests__/seen.test.ts`: dohled a les, dnešní stav, zmizelé, stará
  zpráva, opevnění celé prvním dohledem, stopa, bez lidí a zásob, mapa bez vsi, paměť;
  `journey.test.ts` – objevování za jízdy, vcelku = po kouscích i restart ze zmraženého bodu při
  průjezdu kolem vsi; `journey-view.test.ts` – `seen`.

## Cizí ves pro scénu (Úloha 9a – `apps/web/lib/journey-scene-view.ts`)

- **`seenVillageOf(seen, landscape)`** – `SceneVillage` cizí vsi jen ze znalosti `SeenCell`; `null` =
  nic známého. Tytéž tvary scény jako `sceneVillage` (pozemky `scenePlot`, opevnění
  `sceneFortifications` se stářím k dni pohledu, `demolitionSiteProgress`); kreslicí logika se
  nepíše znovu. Dostane krajinu cizí mapy (nad rámec zadání – pozemky a obvod opevnění ji
  potřebují).
- **Vynechává** (není z čeho kreslit): lidi a jejich činnosti (obydlí má `inhabited: false`, takže
  bez dýmu; kouř dílen se odvozuje z lidí), pole, zvířata a koně (ohrada je prázdná, `stocked:
false`, bez stohu sena), zásoby a stohy, cesty a pěšiny (`since`), průběh rozšiřování ohrady
  (čtverec `pending` bez `extension`), pec a jámy staveniště kostela (`site`), kněze a hroby,
  hřbitovy, sady, duby a háje, jámy, lomy, počasí; milíř a humno bez slámy, zrna a mlácení.
- **`journeyCellOf(view, home)`** – políčko, na které se scéna přepne za vojvodou; `null` = vojvoda
  je na vlastní mapě, nebo výjezd neběží.
- **Testy** – `lib/__tests__/journey-scene-view.test.ts` (totéž co vlastní ves, nic z lidí a polí,
  tvary jednotlivých druhů, `journeyCellOf`).

## Web (Úloha 7 – `apps/web`; výpravy – plán 2026-11-14, Úloha 7)

- **Composition root** `lib/journey.ts` – `journeyActionForPlayer` v `lib/village.ts` (=
  `guardedAction` s akcí `launchExpedition`, právo `war`, zámek hráče, jen vlastní ves; bere ho
  `commandExpeditionForPlayer`;
  starý panel družiny a jeho akce zanikly v Úloze 9; starý rozkaz vojvodovi zanikl v Úloze 12),
  **`commandExpeditionForPlayer`** (příkaz vybraným lidem: napřed `commandParty` bez zámku, při
  `recruits` pod `journeyActionForPlayer` `musterExpedition`), **`expeditionViewsForPlayer`**,
  **`expeditionVisitorsOnVillage`**, `journeyMapForPlayer` (políčka všech vlastních hloučků a jejich
  sousedé). Závislosti z `gameDeps()`, mapy z `campaignCells()`, mřížky dohledu v LRU.
- **Vstup** `lib/journey-input.ts` – `parseJourneyOrder` (vojvoda);
  **`lib/expedition-input.ts`** – `parseExpeditionInput` → `{ villageId, people, command }`:
  `people` 1–200 nezáporných celých čísel bez duplicit, `command` = rozkaz (`go` smí mít navíc
  `cell` s celými čísly, `cross`, `home`), `saddle` / `dismount` / `strike`, nebo nastavení
  hlídky `patrol` (`settings` platné jen s poli tvaru, nebo null – web-ui.md, Panel hlídky); vrací
  `ExpeditionCommand` (rozkaz zabalený do `{ kind: 'order', order }`). Význam ověřují use-casy.
- **Server actions** `app/game/actions/journey.ts` – **`commandExpedition(input)`** → `{ ok: true }` nebo `{ error }`
  s textem `expeditionReason`. Rozkaz lidem, kteří už jsou ve výpravě, zámek vsi nebere (jen záměr).
- **Cesta API** `GET /api/journey` (session povinná, `no-store`): bez parametru
  **`{ views: ExpeditionView[] }`** (jedna výprava za domovskou ves, prázdné = žádnou nemá);
  `?map=x,y` → `{ map }` pro políčka všech vlastních hloučků a jejich sousedy, jinak 404
  „Tu mapu rod nezná.“; `?visitors=<villageId>` → `{ visitors: ExpeditionVisitor[] }`
  (`people[].group` = hlouček); `?known=` beze změny.
- **Texty a pohled** `lib/journey-view.ts` – **`expeditionReason(reason,
female?)`** („Od 12 let.“, „Je raněný.“ / „Je raněná.“, „Je na tažení.“, „Je pryč.“, „Tam
  nedojde.“, „Tam je válka.“, „Kůň je doma.“, `busy` – zápis vsi se při souběhu nepovedl – „Zkus
  to znovu.“, `nobody` / `refused` „Rozkaz nelze dát.“),
  **`interpolateExpeditions`** (poloha hloučků na téže mapě), **`lordJourneyViewOf`** (pohled na
  výjezd vojvody pro jeho panel z hloučku s vojvodou), **`sceneJourneysOf`** (jeden `SceneJourney`
  na hlouček, klíč `journeyId` = `${výprava}:${hlouček}`, `partyId` skupiny, muži z lidí hloučku
  s klíčem `sceneManKey` = `${výprava}:${osoba}` – id osoby je jedinečné jen ve vsi; vlastní skupina
  jiné vsi než `villageId` vstupu (ves scény) nese `SceneJourney.villageId`, `home` – odjezd
  a příjezd s postavami vsi – má jen skupina vsi scény na své domovské mapě; vlastní návštěvník bez
  vsi se vybrat nedá), **`partyMembersOf(views, villageId, personId)`** (skupina člověka jen ve
  výpravě jeho vsi), **`partiesOf`**, `JOURNEY_PUSH_MS` (1000 – kolo workeru, které ukládá jedoucí skupinu; rozpětí
  interpolace), `expeditionsKey` a `visitorsKey` (klíče stavu pro události serveru).
- **Hook** `hooks/use-journey.ts` – **`useExpeditions(running, onPartyEnded)`**: stav nese událost
  serveru `journeys` (server-events.md – Výpravy), použitá vždy (server ji posílá jen vlastníkovi);
  na `running` (ves má `expeditionsAway`, nebo právě vyslal) čeká jen dotaz – jeden `GET /api/journey`, když `running` začne platit, na obnovu po mezeře (`sync`)
  a na `refresh()`. Stejné takty pohled nepřepíšou; rozpětí interpolace = `clamp(now − received,
FRAME_MS, 4 × JOURNEY_PUSH_MS)`; `views` (interpolované, překreslení po 100 ms je místní),
  `latest`, `sample(nowMs)`. Zmizí-li skupina nebo hlouček, `onPartyEnded` (jednou za stav) obnoví
  ves; události platí, dokud ves neřekne, že nikdo pryč není.
- **Ves a osoby** – `VillageView.expeditionsAway` (někdo má `away: journey` a v den pohledu je
  pryč – `isAway`, od `untilDay` už ne, i když záznam ves smaže až další den; `dynasty.journeyAway`
  totéž jen pro vojvodu; odznak v liště má navíc stráž konce v `useExpeditionOrders` – skupina
  vojvody z pohledů zmizela, ves to potvrdí až další den); `ScenePerson.expedition` (`lib/person-view.ts`,
  jen s plným stavem vsi 5. parametrem `scenePersons`): `refusal` (`young` / `wounded` /
  `campaign` / `away` z `expeditionRecruit`), `rider`, `inParty`, `strength` (na koni
  `strengthMounted`; ženy a děti 0).
- **Činnosti a upozornění** – `journeyActivity(party)` v `lib/person-activity.ts` podle skupiny
  osoby (`selectionDetails` bere `PartyView[]`): „je na cestě“, „čeká (2 dny)“, „vrací se domů“;
  upozornění `journey-returned` → „Bořivoj se vrátil.“ / „Dobrava se vrátila.“ / bez jména „Výprava
  se vrátila.“ (`lib/player-notices.ts`).
- **Vojvoda** – rozkazy jako ostatní lidé (`use-expedition-orders.ts`, Ovládání); pohled na skupinu
  bere z `useExpeditions` přes `lordJourneyViewOf` a `partyJourneyViewOf`.
- **Testy** – `lib/__tests__/expedition-input.test.ts`, `journey-input.test.ts`,
  `journey-view.test.ts`, `journey-scene.test.ts`, `person-view.test.ts`, `person-activity.test.ts`,
  `player-notices.test.ts`, `dynasty-view.test.ts`, `hooks/__tests__/use-journey.behavior.test.tsx`.

## Ovládání (Úloha 8 výprav – `apps/web`)

- **Výběr lidí** – `VillageTarget` `{ kind: 'people'; ids; villageId? }` (`village-picking.ts`);
  id osoby je jedinečné jen ve vsi, proto `person` i `people` nesou `villageId` člověka jiné vsi
  hráče (klik na jezdce skupiny jiné vsi – `RiderPose.villageId`); chybí – ves scény.
  `peopleTarget(ids, villageId?)` (0 → null, 1 → `person`, víc → `people`), `selectedPeopleIds`
  a `selectedPeopleVillage(target)` (`village-selection.ts`). `nextSelection(current, clicked,
additive, double, partyOf?)`: klik na člena skupiny venku vybere celou skupinu (`partyOf(id,
villageId)` – jen ve výpravě jeho vsi), Shift / Ctrl + klik člověka přidá nebo ubere (člena
  skupiny celou skupinu), člověk jiné vsi výběr nahradí, obydlí a lidé se nemíchají (člověk
  k obydlím výběr nahradí, jiný cíl s Shiftem lidi nezruší). Lidé jiné vsi: `presentTarget` je
  nechá, panel výběru nic neukáže (`selectionDetails` null), postavy vsi kroužek nedostanou.
  Kroužek má každý vybraný: `VillageVillagers.select` (první) + `selectMore` (ostatní), muži
  výpravy `SceneWarView.selectJourneyMen(ids, villageId)` → `ArmyRenderer` (kroužek jede
  s jezdcem, `selectedRider` i `selectedPartyKeys` – praporek – podle vsi). Rozkaz, skupina za
  níž jde scéna (`followed`), tlačítka a důvod odmítnutí berou jen výpravu vsi výběru
  (`useExpeditionOrders`); tlačítka posílají místo kliknutí – důvod je u kurzoru.
  Panel výběru `people` (`SelectionDetails.kind: 'people'`): řada portrétů, síla a Osedlat / Sesednout / Domů (viz Rozhraní, Úloha 9).
- **Kusy dobytka ve výběru** (Úloha 15 plánu 2026-12-08-captives-forest-herds): `HerdPick`
  (`village-picking.ts`) – kusy výpravy (`journeyId` bez hloučku, `ids`) a kusy vsi scény
  (`village` – pořadí kusů po druzích). Výběr `{ kind: 'herd'; herd }` (jen kusy), nebo
  `people.herd` (lidé s kusy, i jeden člověk); klik na kus (`animals`, `village-animals`) –
  `nextSelection`: bez Shiftu jen kus, se Shiftem přidá / ubere a lidé zůstanou, Shift + klik
  na člověka ke kusům lidi přidá, jiný cíl s Shiftem kusy nezruší. Se zajatci bez lidí se kusy
  nemíchají (klik je nahradí). Dvojklik doplní scéna (`ScenePointer.herdOfDouble` – všechny vlastní
  kusy druhu v záběru), na cizí mapě jen kusy výpravy (`foreignJourneySelection`). `presentTarget`
  ubere kusy vsi nad počet stáda. Rozkaz: `herdInput` (kusy výpravy `animals`, kusy vsi počtem
  `villageAnimals`) – `useExpeditionOrders.send` (`herdOfCommand`): s lidmi rozkaz a Vejít nesou
  `animals` vždy, `villageAnimals` jen jdou-li lidé ze vsi scény; samotné kusy výpravy jdou vsi jejich
  výpravy (pasáka najde server), samotné kusy vsi – „Bez pasáka.“ u kurzoru. Jen kusy – pravé
  tlačítko je Jdi (ne Útok ani lov, jako u samotných zajatců). Vstup `parseExpeditionInput`:
  `animals` 0–2000 čísel bez duplicit (bez lidí jen neprázdné), `villageAnimals` druh → 1–2000, jen
  s lidmi. Panel: `SelectionDetails` `herd` (počty po druzích – `herdCounts`) a `people.herd`,
  ikony druhů s čísly (`HerdIcons`, `HerdBody` v `hud/selection/expedition.tsx`).
- **Rozkaz z kliknutí** – `lib/scene/journey-orders.ts`: `orderFromClick({ selected, point,
mapSizeM, cell })` (čistá funkce) – bez vybraných lidí nebo mimo terén null; v okrajovém pásu
  `EDGE_BAND_M` (20 m) `cross` na souseda políčka (8 směrů, v rohu úhlopříčně), jinak `go` na bod
  s `cell` = mapa, kterou scéna ukazuje. `edgeDirection` dává směr okraje i kurzoru. Mapa je
  vystředěná v počátku, sever = +z = +y mřížky.
- **Scéna** – `ScenePointer.setOrderMode(mode)` (`LandscapeScene.setOrderMode`, typ `OrderMode`):
  dokud je nastavený, pravé tlačítko ohlásí bod terénu (`pickGround`) a pixel plátna místo zrušení
  výběru a pohyb kurzoru volá `hover` (vrací CSS kurzor – šipka u okraje).
- **Kurzor „sem se nedá dojít“** (Martin 16. 11. 2026: „Ideální by bylo, kdyby kurzor na místech,
  kam se nedá dojít, podle toho vypadal“; `lib/scene/march-cursor.ts`): nad hustým lesem, vodou
  bez brodu, svahem nad `CLIMB_SLOPE` (i zalesněným – Martin 2. 12. 2026), místem bez spojení
  s polohou skupiny a okrajem bez průchodu je kurzor zákazu
  (`FORBIDDEN_CURSOR` = CSS `not-allowed`), bez popisku. `LandscapeScene.marchGrid()` staví líně
  `browserMarchGrid` – `marchGrid` bez vsi (prohlížeč nemá stav vsi) s pevnými cestami,
  pokračováním stezek a kusy hotových stezek ke kraji (`cursorRoads`; kusy `SceneVillage.trailEdgePieces`
  posílá server – `sceneTrailEdgePieces` v `lib/trail-view.ts`, jako `edgePieces` mřížky jádra)
  jako průseky a hustým lesem bez vymýceného lesa vsi (`ClearedForest` scény); znovu se staví jen
  se změnou krajiny, vrstvy, vymýceného lesa nebo obsahu os (`roadsKey`), ne s každou aktualizací vsi;
  stavby a opevnění v ní nejsou (server cíl ve stavbě přesouvá na volnou buňku, tak nápovědu
  nemění). Dosažitelnost `cursorBlocked`: bod mapy `marchReachable`, okrajový pás `edgeReachable`
  (kus okraje ve směru v téže oblasti `marchAreas`; v rohu okraj prvního kroku trasy
  `firstRouteStep` – úhlopříčný soused dvěma kolmými kroky; sousední mapu prohlížeč nezná, průchod
  na druhé straně ověří server). Odkud skupina vyráží: vybraná skupina na mapě scény (`group.pos`),
  jinak obydlí prvního z vybraných doma (`dwellingPoint`); jinde nápověda není. Jen vizuální
  nápověda – rozkaz dál ověřuje server.
- **Hustý les – Vejít** (Úloha 11 plánu 2026-12-08-captives-forest-herds): s vybranými lidmi (ne
  samotnými zajatci) je nad hustým lesem mřížky kurzoru mimo okrajový pás kurzor Vejít
  (`marchCursor` → `enter`, `FOREST_CURSOR` – `war/forest-cursor.png`, 32 px), vedou-li k lesu dveře
  dosažitelné z místa výběru (`forestDoorFor`), jinak zákaz; bez lidí zákaz jako dřív (`blocked` –
  `cursorBlocked`). Pravé tlačítko tam pošle `enter` s lesem (`forestEnter` v `journey-orders.ts`
  – `forestRegionAt` na `LandscapeScene.marchGrid()`); důvod lidí (`refusal`) u kurzoru jako
  u rozkazu. Odznak lesa a Vyjít – `web-ui.md` – Hustý les ve scéně.
- **Kurzor Domů** – nad dvorcem vsi scény (`SceneVillage.manorArea` z `manorArea`,
  `LandscapeScene.manorArea()`) s někým z vybraných ve výpravě jejich vsi je kurzor `HOME_CURSOR`
  (ikona Domů `war/alarm-return-cursor.png`, 32 px) – jen ve scéně vsi, ne na cizí mapě; přednost
  před kurzorem zákazu. Jen nápověda – rozkaz převede server (`homeByManor`).
- **Hook** `components/game/village-game/use-expedition-orders.ts` – `useExpeditionOrders`: režim
  rozkazu je zapnutý, když výběr obsahuje lidi (s vybranou stavbou nebo polem pravé tlačítko výběr
  ruší jako dřív). Pravé tlačítko → `commandExpedition({ villageId, people, command })`, kde
  `villageId` = domovská ves vybraných (`ExpeditionView.villageId`; lidé doma = ves scény). Nemůže-li
  nikdo z vybraných (`ScenePerson.expedition.refusal` u všech), ukáže `orderClick` důvod
  (`expeditionReason`) u kurzoru bez dotazu na server; odpověď `{ error }` také u kurzoru a výběr
  zůstane. Dvojité pravé kliknutí nevyšle dvakrát (běžící rozkaz v ref). Vrací `note`, `watching`,
  `followed`, `back`, `bindForeign`, `away` (portrét vojvody v liště), `buttons` (`ExpeditionPersonState`
  vybraných lidí pro tlačítka na cizí mapě) a `command(c)`. Dotazování na výpravy: `useExpeditionPolling` (běží,
  dokud ves ví o lidech venku nebo právě vyjeli); zmizí-li hlouček, ves se obnoví. „Na sousední
  mapu“ a důvod ukáže `JourneyCursorNote` u kurzoru.
  Režim rozkazu se zapíná jen se změnou scény rozkazu nebo výběru (prázdný / neprázdný) – mapu,
  okraj, `send` a `showError` čte přes ref (`modeRef`): `setOrderMode` vrátí kurzor na výchozí,
  a popisek „Na sousední mapu“ (nový stav hooku při každém snímku nad okrajovým pásem) ho dřív
  zapínal snímek co snímek – kurzor blikal a důvod odmítnutí kliku hned přepsal (Martin 6. 12. 2026).
- **Rozhraní (Úloha 9)** – tlačítka `ExpeditionButtons` (`hud/ExpeditionButtons.tsx`): Osedlat
  (`expedition/saddle.png`), Sesednout (`expedition/dismount.png`), Domů (`war/alarm-return.png`);
  jen ikony, název a důvod zašedlí v `Tooltip`. Co se ukáže, určuje `expeditionButtons(people)`
  v `lib/expedition-buttons.ts` (`ExpeditionPersonState` = `{ personId, rider, mounted, horse,
inParty, atHomeMap, horseWork }`, `ButtonState` = `'hidden' | 'enabled' | { disabled }`): Osedlat
  – je-li vybraný jezdec, který nesedí; zašedlé „Kůň je doma.“, když všichni takoví jsou mimo
  domovskou mapu a kůň je v ohradě, nebo „Skupina právě sedlá.“; Sesednout – sedí-li někdo na koni;
  Domů – je-li někdo ve skupině. Stav člověka skládá `expeditionPersonState` z `PartyView` (člen
  skupiny; doma = hlouček na mapě `homeCell`) nebo z `ScenePerson.expedition`. Jeden vybraný:
  `PersonBody` a pod ním tlačítka (`SelectionDetails.person.expedition`); víc vybraných:
  `GroupBody` (`hud/selection/expedition.tsx`) – řada portrétů (`resident-select-<id>` vybere jen
  toho člověka), meč (`house/sword.png`) se součtem síly a tlačítka (`SelectionDetails` `people` =
  `{ people: { id, portrait, role }[], strength, states }`). Příkaz jde přes `useExpeditionOrders`
  `command`; test id `expedition-saddle` / `expedition-dismount` / `expedition-home`.
  **Odzbrojit** (plán Dobytí vsi, fáze 1): za Sesednout, ikona `expedition/disarm.png` (meč a luk
  na zemi), test id `expedition-disarm`, příkaz `{ kind: 'disarm' }`. Stav v `expeditionButtons`:
  `disarm` je `'enabled'`, je-li mezi vybranými venku někdo s `ExpeditionPersonState.disarmable`
  (z `PartyView.people[].disarmable`), jinak `'hidden'` – lidé v lese a v kostele mají jen Vyjít.
  Odzbrojit jde všude (návrh Clauda); dům a místo v něm řeší až Vejít – důvod `house-full`
  v `expeditionReason` / `HOUSE_FULL`: „V domě není místo.“.
  `LordAwayBadge` v horní liště:
  portrét vojvody s podkovou, klik vybere jeho skupinu. Panel muže na cestě ukazuje `journeyActivity`
  (`selectionDetails(…, journey)`). Pohled vsi nese `dynasty.journeyAway` (`dynasty-view.ts`).
- **Testy** – `lib/scene/__tests__/journey-orders.test.ts`, `village-selection.test.ts`,
  `components/game/village-game/__tests__/use-expedition-orders.behavior.test.tsx`, `hooks/__tests__/use-journey.behavior.test.tsx`,
  `lib/__tests__/dynasty-view.test.ts`, `person-activity.test.ts`, e2e `e2e/expeditions.spec.ts` (projekt
  `worker` – spec pouští worker jako `worker.spec.ts`).
- **Útok** (plán 2026-12-06-groups – Úloha A4) – pravé tlačítko na člověka skupiny rodu ve válce
  a tlačítko Útok se zaměřováním (`OrderMode.primary`) – web-ui.md, Útok v rozhraní; scéna boje
  Útok a boj skupin – Scéna boje.

## Scéna vsi (Úloha 8b – `apps/web`)

- **Jezdci** – `lib/scene/journey-riders.ts` (čisté): `SceneJourney` (z `JourneyView` a
  `JourneyVisitor`: výjezd, vlastní, jméno vojvody a rod, takt, poloha, cíl na mapě, muži, `arrived`,
  `phase`, `waitDaysLeft`). `journeyFormation` – hlouček kolem `group.pos` jako pochod vojska
  (`huddleSlots`: jezdci vpředu, vojvoda uprostřed, pěší za nimi, ranění vzadu). `ridersAt` – každý
  muž jde mezi stavy rovně ze své nakreslené polohy na nové místo a hledí, kam jde (hlouček se
  v zatáčce neotočí skokem); nový muž a skok přes mapu stojí rovnou. `JourneyGlide` – stavy po
  výjezdech se **přehrávají podle taktů se zpožděním** `PLAY_LAG_TICKS` (8 taktů = 2 s; D49, Martin 15. 11. 2026: „cestou měnil rychlost“): muž jde mezi stavy tempem jádra, i když worker ukládá
  v nepravidelných kolech (≈ 1 s, déle s prací vsí) a server stav pošle při každém uložení; přehrávání drží
  zásobu zrychlením či zpomalením nejvýš o `PLAY_SLACK` (6 %). Dřív každý nový stav spustil nový
  posun z nakreslené polohy za `glideMs` – muž střídavě stál a dobíhal (měření: 0–10,5 m/s při
  jádru 5,25 m/s). Hlouček, který stál (poslední dva stavy na místě – Martin 18. 11. 2026: „když ho
  někam pošlu, tak zezačátku jde hrozně pomalu než se rozejde normální rychlostí“): stojící stav po
  stojícím (worker stojící skupinu ukládá po `CHECKPOINT_TICKS` – 40 taktech) jen posune přehrávání
  na `PLAY_LAG_TICKS` za nový stav – dřív ho scéna hrála jako 40 taktů dlouhý posun na místě, stojící
  hlouček kreslila až 10 s pozadu a první krok roztáhla od posledního stojícího bodu (měření: rozkaz
  10–30 taktů po stojícím bodu → 2–7 s stál, pak 2,5–7,5 s 0,17–0,7 m/s, tempo jádra 3,5–5,25 m/s až
  po ≈ 10 s). První stav v pohybu nese `setOut` (kde a v kterém taktu hlouček naposledy stál –
  `SceneJourney.setOut` z `PartyView`): stopa dostane stojící stav v tom taktu, hlouček stojí do
  `setOut.tick` a pak jde tempem jádra, nejvýš `PLAY_LAG_TICKS` za stavem (návrh Clauda). Totéž
  platí po dojetí: stav dojetí se posunul (`moved`), stojící bod po něm worker uloží až za 40 taktů
  a rozkaz přijde dřív – zásobu omezí i stojící stav (`still`) a `setOut` (kontrola D94: rozkaz
  2,5–20 s po dojetí se dřív rozjel 4–9,6 s po serveru). Bez
  údaje (návštěvník) se rozjede s prvním stavem v pohybu (pohyb k němu jako dřív `glideMs`) o tolik
  později, aby měl zásobu; zásoba nad 40 taktů se zahodí. Stejný takt pohyb nepřeruší, omezený pohyb stojí na novém místě. Tempo jádra se mění
  jen s terénem (cesta × 1,5, les – war.md – Pohyb vojska). `headingOf` – směr z posunu, jinak k cíli.
  `SceneJourney.men[]` nese `look` (`line` muž rodu, `man` / `woman` vesničan a vesničanka, `child`;
  `lookOf` v `journey-view.ts`) a `led` (jezdec vede koně). `journeyFigures` – jezdci
  (`ARMY_LOOKS.line`, `ride` / `ride-trot` / `ride-idle`) a pěší jako postavy vsi
  (`ARMY_LOOKS.folk`, `side 'folk'`, `walk` / `idle` bez oštěpu, žena `woman.glb`, dítě `scale` =
  `CHILD_FIGURE_SCALE` z `refugee-march.ts`); jezdec s `led` jde pěšky a vedený kůň je zvíře vojska
  `LED_HORSE_SIDE_M` (1,2 m) vpravo od něj, ve stejném směru a kroku – stejnými instancemi jako
  vojsko (`ArmyRenderer.setJourneys` – žádný mesh ani vertex buffer navíc). `pickRider` – klik od
  země po hlavu (dítě nižší). `journeyHorseIds` – koně jezdců i vedení koně vlastní vsi
  (`Horse.riderId`) ohrada nekreslí (`setRidingHorses`).
- **Praporek** – `lib/scene/journey-marker.ts`: `journeyMarks(journeys, selected)` (návrh Clauda) –
  praporek jen na cíli hloučku **vybrané skupiny** (`selected` = klíče `${journeyId}:${partyId}`,
  `partyKeyOf`; `selectedPartyKeys` je odvodí z vybraných lidí – `SceneWarView.selectJourneyMen`),
  dokud skupina jede ven nebo čeká (`phase: 'out'`, cíl na této mapě – jádro cíl ve vodě posune na
  nejbližší dosažitelné místo, praporek stojí tam); nevybraná skupina, cizí výjezd ani návrat domů
  praporek nemají. Změna výběru praporek přepíše a vyžádá překreslení. `JourneyMarker` – tyč a cíp z vlastní geometrie; přepíše se jen při změně
  (žádné kreslení navíc). Použije i scéna cizí mapy (Úloha 9). Přesýpací hodiny s počtem dní nad
  čekající skupinou Martin 14. 11. 2026 zrušil („je to k ničemu“); dny čekání zůstávají v panelu
  osoby (`waitDaysLeft`).
- **Napojení** – `SceneWarView.setJourneys` (drží výjezdy i přes novou krajinu) ←
  `LandscapeScene.setJourneys` ← `components/game/village-game/use-journey-scene.ts`:
  `sceneJourneysOf` (`lib/journey-view.ts`) – vlastní hloučky z `useExpeditions(...).latest` (poslední
  pohled bez interpolace – muže posouvá scéna), je-li skupina na mapě vsi; ostatní z
  `useJourneyVisitors` (`hooks/use-journey-visitors.ts` – seznam nese událost serveru `visitors`
  své vsi; jeden `GET /api/journey?visitors=` při zapnutí, změně vsi a na obnovu po mezeře, stav ves dostane i při připojení; výpadek
  sítě ani chyba serveru nic nerozbije, událost jiné vsi se zahodí, stejný `visitorsKey` scénu
  nepřekreslí). Událost platí vždy, když sedí ves; `MapWatch.riders` (D62) je pryč (server-events.md – Výpravy). Jméno a rod vlastního vojvody dodá jeho záznam mezi návštěvníky.
- **Výběr** – klik na vlastního muže vybere člověka vsi (`person` – panel z Úlohy 8a), na cizího
  `VillageTarget` `visitor` (`journeyId`): panel ukáže portrét koně se jménem vojvody, rod (ikona
  praporu) a počet jezdců a pěších (`selectionDetails(…, visitors)`, `visitor-panel`). Vybraný muž
  vlastního výjezdu (i vojvoda, který z vsi právě odjel – postava vsi už není) má žlutý kroužek,
  který jede s jeho jezdcem jako jednotka v 0 A.D. (Martin 14. 11. 2026: „zmizelo kolem něj
  označení“): `LandscapeScene.setSelection` → `SceneWarView.selectJourneyMan` →
  `ArmyRenderer` (`selectedRider` v `journey-riders.ts`, `SelectionRing` `journey-ring`, jezdec
  elipsa podél koně) – při odjezdu, jízdě i příjezdu; na cizí mapě totéž (`useExpeditionOrders` předá
  výběr scéně cizí mapy). E2e háček `journeyScene().selected`.
- **Den rodiny** – muž na výjezdu (`away: journey`) není v `SceneLord.trainees` (`sceneLord`
  v `village-view-scene.ts`), takže ho scéna nekreslí na dvorku ani na cvičišti; kreslí ho jako
  jezdce výjezdu. Ostatní nepřítomní (tažení…) zůstávají jako dosud.
- **Sedlání, připojení a návrat** – viz níž (Úloha 11).
- **e2e** – háček `journeyScene` (`lib/e2e-hooks.ts`: muži, jak jsou nakreslení, praporek);
  `e2e/expeditions.spec.ts` „výpravy ve scéně“ – dva hráči, dvě skupiny naráz, praporek u cíle vybrané skupiny (zůstává při čekání), cizí výprava u vsi (bod checkpointu přepsaný v DB)
  a klik na něj. `JOURNEY_SHOT=<cesta>` uloží snímek. E2e běží s omezeným pohybem (`reducedMotion`)
  – muži tam skáčou na nový stav, plynulý posun kryje `journey-riders.test.ts`. Cíl ve vodě
  (praporek na souši) závisel na náhodné krajině a byl nestabilní – kryje ho unit test
  `journey.test.ts` (posunutý `group.goal` leží na souši) a `journey-marker.test.ts` (praporek na
  `group.goal`).
- **Testy** – `lib/scene/__tests__/journey-riders.test.ts` (i rozjezd dlouho stojícího hloučku tempem
  jádra, rozkaz 5–10 s po dojetí a stojící body bez zpoždění, stálé tempo při nepravidelných
  stavech – D49), `journey-marker.test.ts`,
  `lib/__tests__/journey-scene.test.ts`, `hooks/__tests__/use-journey-visitors.behavior.test.tsx`.

## Sedlání, připojení a návrat (výpravy – plán 2026-11-14, Úloha 11 – `apps/web`)

Jen podívaná ve scéně vsi (expeditions.md – Ve scéně) – server o ničem z toho neví, jádro počítá
s časem `untilTick`. Nic se „neodjíždí z dvorce“: výprava vyjíždí odkudkoli, kde stojí její
hlouček. Nahradilo dřívější odjezd a příjezd výjezdu vojvody z dvorce.

- **Logika** `lib/scene/expedition-choreo.ts` (čistá, výkonový čas v ms jako `JourneyGlide`;
  `ChoreoContext` dává `yard`, `nowMs`, `figureAt`, `riderAt`, `adultNear`):
  - `horseWorkScript(work, ctx, tickMs)` – **sedlání:** vesničan `groomId` od své postavy
    (`figureAt`, jinak vchod jeho obydlí `entryOf`) k brance ohrady prvního koně, koně vyjdou a jdou
    za ním po `leadPath` k jezdcům (jak jsou nakreslení – `riderAt`), jezdci nasednou v `untilTick`
    (`Seat`). Bez vesničana (`groomId` null) jde každý jezdec pro koně sám (`Actor.replaces`).
    **Sesednutí:** vesničan k jezdcům do `untilTick`, ti sesednou, pak vede koně do ohrady
    (`LedScript.back`) a vrátí se, odkud přišel. **Tempo:** trasa se natáhne nebo stáhne
    (`tickMs(untilTick) − nowMs`, nejméně 1 s), příchod ke koním a k jezdcům padne na `untilTick`.
  - `joinScripts(people, ctx)` + `chasePose` – nový člověk jde od místa, kde je jeho postava vsi
    nakreslená (jinak od vchodu obydlí), **po cestě postav** (`Chase.via` – `yard.leg`, z domu
    dveřmi a brankou pozemku; D49 – dřív rovně zdí) tam, kde ho hlouček nakreslil (u domova branka
    dvorce), pak stahuje odstup od svého místa (`Chase.tail` – zapíše první snímek po cestě);
    tempem `CATCH_M_S` (pěší 3 m/s, jezdec 4,5 m/s – návrh Clauda), na konci přesně ve stavu
    `JourneyGlide`.
  - `arrivalScript(group, ctx)` – hlouček, který zmizí u domova: jezdci (i pěšáci s vedeným koněm)
    dojdou ke kůlu dvorce a sesednou, koně odvede nejbližší dospělý doma (`adultNear`), jinak
    jezdec sám, k brance ohrady; ostatní jdou ke vchodu svého obydlí (`entryOf`, jinak vchod
    dvorce) a vejdou. Vedený kůň se tak doma odevzdá.
- **Kdy** (`ExpeditionLeave.observe` – po hloučcích, klíč `${journeyId}:${groupId}`, ze stavů
  ze serveru): **nové `horseWork`** (`SceneJourney.horseWork` z `PartyView.horseWork`) → scénář, jen
  když příkaz padl nejvýš 3 s před pohledem a hlouček stojí do `HOME_REACH_M` (150 m) od domova;
  **noví lidé** (osoba, kterou scéna ještě v žádném hloučku neviděla) u domova → připojení, jakmile
  je hlouček nakreslí (lhůta 3 s); **hlouček, který u domova zmizel** (poslední fáze `returning`,
  nebo nejvýš `HOME_REACH_M` od domova), a vracející se hlouček u domova (`ARRIVE_M`, 30 m) →
  příjezd. První pohled jen zaznamená, co je – načtení stránky uprostřed sedlání nebo výpravy nic
  nepřehraje. Omezený pohyb scénáře přeskočí (lidé stojí, kde je ukáže server). Cizí hloučky
  nic nehrají.
- **Místa** – `expeditionYard(ctx)` (`villager-plan-lord.ts`, v plánu postav → `DraftCrew.yard` →
  `VillageVillagers.yard()` → `onCrew` → `SceneWarView.setExpeditionYard`): vchod a brána dvorce,
  koně jezdců u kůlu (`hitchSpot`) s cestou z branky ohrady (`leadGate` + `leadPath`), `gateOf`
  (branka ohrady koně), `horseOf` (kůň jezdce), `entryOf` (vchod obydlí podle `persons[].home`)
  a `leg` (pěšiny). Bez cvičiště (zemnice) se nic nepřehrává. Postavy vsi dodává
  `VillageVillagers.choreoPeople()` (`figureAt` ze `spotOf`, `adultNear` podle měřítka postavy)
  přes `SceneWarView.setChoreoPeople` → `ArmyRenderer`.
- **Kreslení** – `ArmyRenderer`: `ExpeditionLeave.at` upraví stavy `JourneyGlide` (jezdci nasedají
  a sesedají, noví lidé dohánějí, hlouček u domova se rozchází, vesničan vede koně); kůň bez
  jezdce je zvíře vojska (`journeyFigures(poses, led)`) – žádný mesh ani vertex buffer navíc.
  `LandscapeScene` – koně ve scénáři ohrada nekreslí (`journeyAway().horses` do `setRidingHorses`),
  lidi ve scénáři nekreslí postava vsi (`VillageVillagers.setScripted(journeyAway().hidden)` –
  hned, bez přestavby plánu), muže z příjezdu den rodiny (`withoutMen`), dokud příjezd neskončí.
- **e2e** – háček `journeyScene` hlásí `phase` (`saddling` / `unsaddling` / `joining` / `riding` /
  `arriving`), `led` (koně bez jezdce), `groom` (vesničan, který vede koně), bránu (`gate`)
  a koně mimo ohradu (`awayHorses`). E2e: `e2e/expeditions.spec.ts` – „dva vesničané“ (Shift + klik, výběr jede se skupinou, Domů), „vojvoda a syn“ (Osedlat, přes okraj, Sesednout, Domů – kůň v ohradě).
- **Testy** – `lib/scene/__tests__/expedition-choreo.test.ts` (sedlání s vesničanem i bez, tempo,
  sesednutí, připojení bez skoku, z domu dveřmi a brankou, příjezd s dospělým i bez, vedený kůň, načtení uprostřed, omezený
  pohyb).
- **Známé omezení** – vesničan vedoucí koně je vždy `man` (pohlaví scéna nezná) a po scénáři se
  objeví tam, kde ho má plán dne; rozkaz ven během příjezdu příjezd nepřeruší.

## Scéna cizí mapy (Úloha 9b – `apps/web`)

lord-control.md – Co vojvoda vidí, Co hráč vidí (Na cestě), Ve scéně. Scéna jde za vojvodou z mapy
na mapu jako za vojskem (web-ui.md – Cizí mapa ve scéně, zrušeno pro tažení).

- **Přepnutí** – `watchedJourneyCell(following, view)` (`lib/journey-scene-view.ts`, čistá): sleduje-li
  hráč vojvodu, políčko cizí mapy, na které skupina je; null – scéna vsi (nesleduje, výjezd skončil,
  nebo je skupina zpět na domovské mapě – po 3 dnech čekání či po Domů). Klik na `LordAwayBadge`
  (`away.onSelect` v `useExpeditionOrders`) vojvodu vybere a je-li na cizí mapě, zapne sledování; skupina
  na domovské mapě sledování vypne (návrat scény nečeká na konec výjezdu – upozornění „… se vrátil.“
  přijde, až dojede). `useExpeditionOrders` vrací `watching`, `back` (⌂ – výjezd běží dál) a
  `bindForeign`. `VillageGame` při `watching` vrátí jen `ForeignJourneyScene` (klíč = políčko) –
  jedna scéna Babylonu naráz jako u tažení; nové políčko = nová scéna a krajina.
- **`ForeignJourneyScene`** (`foreign-scene`, `data-cell`, `data-journey`): krajina z
  `GET /api/journey?map=x,y` (404 nebo chyba = zpět na ves) do `GameView`, jezdci vlastního výjezdu
  z `journey.latest` (`sceneJourneysOf` bez návštěvníků) s praporkem
  (`journey-marker.ts`), stavby `seenVillageOf(seen, krajina)` → `setVillage` – přestaví se jen při
  změně znalosti (`seenSceneKey`: ves, klíč a den každé stavby). Odjezd ani příjezd se tu nekreslí
  (scéna nemá dvorec – `setExpeditionYard` se nevolá). Kamera poprvé na skupinu (R se k ní vrací).
  Rozhraní vlevo nahoře: ⌂ (`foreign-back`), portrét vojvody (`LordAwayBadge`, výběr) a tlačítka Osedlat / Sesednout / Domů
  (`ExpeditionButtons`); důvod a „Na sousední mapu“ u kurzoru (`JourneyCursorNote`).
- **Rozkazy** – `bindForeign({ scene, mapSizeM })` předá `useExpeditionOrders` scénu cizí mapy; režim
  rozkazu (`setOrderMode`) pak běží na ní s políčkem `watching` – `go` po mapě, okrajový pás → `cross`
  na souseda cizí mapy, důvod u kurzoru jako doma.
- **Výběr klikem** – `useExpeditionOrders` poslouchá `onSelect` scény cizí mapy a výběr drží jako ve vsi
  (`foreignJourneySelection` – `nextSelection` jen s muži vlastního výjezdu): klik na vojvodu ho
  vybere celou jeho skupinu (Shift přidá), do prázdna výběr zruší (s Ctrl / Shift
  nechá); stavby cizí vsi a zvěř jsou klik do prázdna – jejich id patří cizí vsi. Scéna má vždy
  aspoň prázdnou ves – bez ní `pickTarget` muže výjezdu nehledá.
- **Mlha** – `LandscapeScene.setJourneyFog(trail)` → `SceneWarView` (drží stopu i přes novou krajinu)
  → `ArmyRenderer`: závoj `fog-veil` jako při tažení; body stopy `SeenCell.trail` odkryje
  `exploreTrail` (`fog-of-war.ts` – stejným dohledem jako muže, jen do objeveného, každý bod jednou),
  v dohledu (jasno) je okolí vlastních jezdců (`SceneJourney.pos` – oko skupiny jako v jádru) z
  posledního stavu; s mlhou války (scéna tažení, Úloha 12b) stopa jen přidá odkryté a dohled dává
  vojsko (`updateFog` – jedna mlha). Bez jezdců závoj zůstává.
- **e2e** – háčky `journeyFog` (stav mlhy v bodě), `foreignVillage` (obydlí, mosty a kostely – hořící
  střecha `fire`, vyhořelý `burned` –, která scéna kreslí),
  `churchAt` (kostel pod bodem obrazovky a kam míří Útok – `roof` / `door`), `journeyScene`, `projectToScreen`, `moveCameraTo` a `armyStats` míří na scénu cizí mapy;
  `e2e/journey-worker.spec.ts` (projekt `worker`): ves B na políčku vedle A, skupina A přesunutá
  v kontrolním bodu na mapu B, klik na portrét → `foreign-scene` s políčkem B, jasno u jezdců,
  vzdálený dům B neobjevený a nenakreslený, dům u skupiny ano, klik do prázdna zruší výběr
  (panel výjezdu zmizí) a klik na vojvodu ve scéně ho vybere zpět, pravé tlačítko → praporek
  v cíli, místo odjezdu šeré, po Domů (skupina přesunutá na domovskou mapu ≈ 180 m od vsi) zpět na
  ves, ještě než výjezd skončí, a „Bořivoj se vrátil.“ (v liště jen 6 s – hlídá se od návratu
  scény). `JOURNEY_FOREIGN_SHOT=<cesta>` uloží snímek (kamera oddálená háčkem `moveCameraTo` s
  vzdáleností). Sdílené kroky e2e výjezdu jsou v `e2e/journey-helpers.ts`.
- **Upozornění** – řádky upozornění (`NoticeLines`) jsou i na cizí mapě; klik na řádek, který vede
  na panel vsi, napřed vrátí scénu domů jako ⌂, pak panel otevře (návrh Clauda – web-ui.md –
  Řádky upozornění).
- **Testy** – `lib/__tests__/journey-scene-view.test.ts` (`watchedJourneyCell`, `seenSceneKey`,
  `foreignJourneySelection`),
  `lib/scene/__tests__/fog-of-war.test.ts` (`exploreTrail`).
- **Cizí skupiny a boj** (plán 2026-12-06-groups – Úloha A4) – cizí skupiny v dohledu hloučků hráče
  (`useCellVisitors` – `GET /api/journey?visitors=<x>,<y>`) a boj skupin na mapě
  (`setJourneyFight`) – Útok a boj skupin, Skupiny na mapě a Scéna boje.

## Znalost rodu (Úloha 10 – `application/knowledge.ts`, `packages/db`)

Znalost mapy z výjezdu a tažení je i zpráva rodu o mapě světa (`travel`, den bodu) – `world.md`,
Popis světa: Kdo píše zprávy z vlastních cest.

Co muži za jízdy viděli, se po návratu neztratí: rod si pamatuje znalost po políčkách světa
(soukromě – čte ji jen rod). Používá ji další výjezd, tažení i známá mapa z domova (další úlohy).

- **Sloučení `mergeKnowledge(old, fresh)`** (`domain/war/seen.ts`, čistá funkce): stopy sjednotí
  (seřazené, bez opakování); ze dvou záznamů téže stavby platí z novějšího dne; stavba, která má
  v `gone` (staré i nové znalosti) záznam se stejným nebo pozdějším dnem, se odstraní – shořelý dům
  se nevrátí, rozvalina (`ruin:`, jiný klíč) zůstane; stavba, která ve `fresh` není a zánik nemá,
  zůstane („stará zpráva“). Záznamy `gone` mají u každého klíče nejnovější den a zánik, který
  přebila novější stavba téhož klíče, se zahodí. Jiná ves na mapě (`villageId`) – staré stavby i
  zánik se zahodí, stopa zůstane. Výsledek nezávisí na pořadí `parts` a sloučit totéž podruhé nic
  nezmění.
- **Pokrytí** (kola oprav Úlohy 11, návrh Clauda): záznam je od svého `since` v dohledu stopy
  úplný – co tam stálo, `lookAround` zapsal. Sloučení proto odstraní stavbu druhé strany, kterou
  záznam nemá, viděnou před jeho `since` a jistě v dohledu stopy (`surelySeen`), a zanechá `gone`
  s dnem `since` toho, kdo zánik zjistil. Platí oběma směry a sloučené `gone` se uplatní na části
  z obou stran (část s `day` nejvýš ke dni zániku téhož klíče se zahodí, novější zůstane a záznam
  zániku se zahodí) – `merge(a, b)` = `merge(b, a)`, starší zpráva doručená po novější zaniklou
  stavbu nevrátí (tažení vidí dům den 5 a doručí až den 40, výjezd doručil prázdné místo den 20).
  Sloučení nemá mřížku, bere lesní dohled 50 m (`WAR.sight.forestM`) odkudkoli z okolí bodu stopy,
  kde muž mohl stát (body jsou zaokrouhlené po 20 m – nejvzdálenější roh čtverce ± 10 m; místo
  50 m od bodu by mohlo smazat dům v lese, na který muž nedohlédl). Dál od stopy zůstane stará
  zpráva, stavba viděná jiným záznamem až po `since` zůstane. `since` výsledku je nejmenší z obou
  (jediné bezpečné číslo pro sjednocenou stopu), proto je asociativita jen přibližná: sloučí-li se
  nejdřív záznamy s různým `since`, pokrytí pozdějšího se zeslabí (stavby se kvůli tomu nevrací,
  jen může zůstat starší stará zpráva nebo jiný den v `gone`).
- **Vydání z kroku** – `JourneyStep.knowledge?: { cell, seen }[]` (`journeyTick`, `shareKnowledge`):
  celý `SeenCell` mapy při přechodu okrajem (mapa, kterou skupina opouští), při dojetí (mapa, na
  které stojí) a při konci výjezdu venku (poslední živý člen zemřel doma). Domovská mapa a mapa bez
  záznamu nic nevydají. Takt, který se kvůli chybějícím datům zahodí, nic nevydá.
- **Doručení** – `CampaignOutbox.knowledge?: { houseId, cell, seen }[]`: `stepOne` ji vloží do
  schránky bodu (i bod jen se znalostí se hned uloží) a `deliverOutbox` (společný s tažením, jehož
  chování se nemění) ji po uložení doručí `KnowledgeRepository.merge`. Pád mezi uložením a
  doručením doručí další kolo znovu – bezpečné, sloučení je idempotentní.
- **Port `KnowledgeRepository`** (`of(houseId, cell)`, `cellsOf(houseId)`, `merge(houseId, cell,
seen)`) a adaptér `createKnowledgeRepository` (`adapters/knowledge-repository.ts`): `merge` je
  jedna transakce – řádek založí (`ON CONFLICT DO NOTHING`), přečte `FOR UPDATE`, sloučí
  `mergeKnowledge` a zapíše; výjezd a tažení tedy smí psát do téhož rodu a políčka současně.
  Adaptér herní logiku nemá. V `GameDeps.knowledge`, v `journeyDeps` i `campaignDeps` workeru.
- **Další výjezd (Úloha 11)** – `expeditionViewsFor` (`seenOnMaps`) přečte znalost rodu o mapě skupiny
  (`JourneyReadDeps.knowledge` – `KnowledgeRepository.of`, jeden dotaz na pohled) a sloučí ji
  s čerstvým `seen` výjezdu (`mergeKnowledge`): `JourneyView.seen` má od prvního taktu na známé
  mapě stopu i stavby z dřívějších výjezdů a tažení. Domovská mapa null (úložiště se neptá). Stav
  výjezdu znalost rodu nenese (kontrolní body nerostou) a v taktu workeru se nečte. Web ji dává
  v `apps/web/lib/journey.ts`.
- **Tažení (Úloha 11 – domain/war/campaign-knowledge.ts)** – tažení objevuje jako výjezd
  (CampaignState.seen, `lookOnMap` na cizích mapách, kde takt stav vsi čte i bez toho – stavby
  všech druhů včetně opevnění), na konci nájezdu vydá mapu cíle, na konci tažení všechny cizí mapy;
  znalost dostane jen rod vůdce (CampaignState.houseId, u starších bodů podle hráče objevená
  obydlí) a útočník na mapě cíle vidí, co rod zná – podrobně `docs/code/war.md` (Živé vedení
  a pohled na tažení – Znalost rodu).
- **Tažení ve scéně (Úloha 12b)** – zrušeno (groups.md, bod 1; Martin 6. 12. 2026): cizí mapa
  ze sledování tažení zmizela, útok na ves je rozkaz Útok
  skupiny ve scéně (sekce „Útok skupiny na ves“).
- **Tabulka `house_knowledge`** (migrace `0046_house_knowledge`): `house_id` (FK `house`, při zániku
  rodu se smaže), `grid_x`, `grid_y`, `state` jsonb (`SeenCell`), `updated_at`; primární klíč všech
  tří sloupců.
- **Testy** – `seen.test.ts` (zánik v `lookAround`, `since`, `mergeKnowledge`: novější den, zánik,
  rozvalina, jiná ves, idempotence, pořadí; pokrytí – shořelý dům po průjezdu, stará zpráva dál
  od stopy, viděné po `since`, okolí bodu stopy, idempotence s `since`), `journey.test.ts` (vydání při přechodu, dojetí i konci, vcelku =
  po kouscích), `step-journeys.test.ts` (úložiště po kolech, pád před doručením znalosti),
  `knowledge-repository.db.test.ts` (po políčkách, cizí rod, sloučení, souběh, zánik rodu);
  Úloha 11 – `journey-view.test.ts` (druhý výjezd na známou mapu, cizí rod, sloučení s čerstvým).

## Známá mapa (Úloha 12a – `application/known-map.ts`, `apps/web`)

Co rod ví o cizích mapách, si hráč prohlédne z domova (lord-control.md – Co vojvoda vidí, Co hráč
vidí). Znalost ve scéně tažení – Znalost rodu (Tažení ve scéně, Úloha 12b).

- **Use-casy** (`application/known-map.ts`): `knownMapFor(deps, { playerId, cell })` – znalost
  **vlastního živého rodu** hráče o mapě (`{ seen }`), `null` = rod mapu nezná (cizí rod, rod bez
  záznamu i hráč bez rodu dostanou totéž, nic se neprozradí); `knownVillagesOf(deps, { playerId })`
  – políčka, o kterých rod něco ví, a rod, který na nich sídlí. `houseId` dostane políčko jen
  když rod viděl **aspoň jednu stavbu** vsi současného držitele (`seen.parts` neprázdné
  a `seen.villageId` je id vsi sídla na políčku; id vsi a sídla jsou různá – návrh Clauda po
  závěrečné recenzi): stopa přes roh mapy zapíše id vsi i bez jediné viděné stavby
  (`lookOnMap`), držitel se tím nesmí prozradit, stejně jako ves po změně držitele (world.md – Co
  je veřejné); jinak `houseId: null` a políčko zůstává ve znalosti (otevře se přes `?known=x,y`).
  Seznam je **jeden dotaz** úložiště – `KnowledgeRepository.knownCellsOf(houseId)` → `KnownCell`
  (`seenVillageId`, `seenParts`, `villageIds` sídla na políčku bez archivu, `holderHouseId` živého
  rodu držitele): adaptér spojí `house_knowledge` (`state->>'villageId'`,
  `jsonb_array_length(state->'parts')` – celý JSON znalosti do Node nejde) se `settlement` podle
  `grid_x`, `grid_y`, `village` podle `settlement_id` a `house`; paměťová verze nad sídly, vsemi
  a rody v paměti (`InMemoryKnowledge.world`). Pravidlo, co se ukáže, je v use-casu. Do
  `index.ts` exportováno.
- **Server** (`apps/web/lib/journey.ts` – `knownMapForPlayer`, `knownVillagesForPlayer`; route
  `GET /api/journey`): `?known=x,y` → `{ map, seen }` (krajina políčka z `campaignCells().mapOf`,
  jinak 404 „Tu mapu rod nezná.“), `?known=villages` → `{ known: [{ cell, houseId }] }`.
- **Scéna** – tatáž `ForeignJourneyScene` s prop `known` (žádný pohled na výjezd, `lord: null`):
  krajina i `seen` z `?known=`, mlha ze stopy (`setJourneyFog` – odkryté šeré, nikde není nikdo
  v dohledu), stavby z `seenVillageOf` (naposled viděné), žádní jezdci ani rozkazy; kořen má
  `data-testid="known-scene"` a `data-cell`, ⌂ (`foreign-back`) vrátí ves. Kamera jde na první
  stavbu, bez ní na první bod stopy. Jedna scéna Babylonu naráz – `VillageGame` ji vykreslí místo
  vsi (po scéně tažení a výjezdu v pořadí).
- **Ovládání** – oko `KnownMapEye` (`hud/KnownMapEye.tsx`, maska `public/icons/war/eye.svg` jako v `CampaignMap`): u rodu v panelu Rod
  a vazalové (Páni, Vazalové přes `AgreementEntry`, Hráči) a u cíle tažení v panelu Vojsko
  (`ArmyTargetView.houseId`, `army-known-map`). Bez vybraného cíle tažení se oko nezobrazí.
  Stav seznamu (`KnownStatus`: `loading` / `error` / `ready`, `knownEyeState` v `journey-view.ts`):
  dokud se seznam nenačte nebo když dotaz selže, je oko zašedlé bez popisku; rod bez známé mapy
  v načteném seznamu má oko zašedlé (`data-known=no`) s popiskem `UNKNOWN_MAP` „Tu mapu rod
  nezná.“. Má-li rod víc známých map, každý další klik
  otevře další (`nextKnownCell` v `journey-view.ts` – podle souřadnic dokola); naposled otevřenou
  mapu každého rodu drží hra (`useKnownMap` – panel se při otevření mapy zruší). Seznam map
  (`?known=villages`) se čte **jen pro otevřený panel s oky** (Vazalové, Vojsko –
  `useKnownMapList` se při otevření panelu přihlásí, `KnownMapActions.register`): při otevření
  panelu a po návratu ze známé mapy, na známé mapě ani na pozadí ne (dřív každý hráč každých 20 s
  – závěrečná recenze, Important 5). Dva souběžné požadavky se nesčítají (běžící dotaz další
  nepustí). Test: `village-game/__tests__/use-known-map.behavior.test.tsx`.

## Šelmy (Úloha 13 – `domain/war/journey-predators.ts`)

- **Kdy:** v denním kroku (`stepJourney` → `journeyTick`, smyčka `s.day++`) po `homeDay` – jednou za
  herní den pro každý hlouček, který stojí na začátku dne v hustém lese (`MARCH_FOREST` pod jeho polohou
  v mřížce pochodu, `gridOf`) – hustým lesem vede jen stezka (plán 2026-11-16-dense-forest), šelmy tedy čekají na stezce (hlouček 1 muže: los proběhne; v okrajovém pruhu bez `MARCH_FOREST` ne; test `journey-predators.test.ts`). Mimo hustý les, nad `JOURNEY.predatorGroupMax` živých mužů (tři
  nikdy) ani na mapě bez šelmy se nelosuje.
- **Los** `predatorDay({ members, inForest, wildlife, seed, day })`: čistá funkce, proud
  `createRandom(deriveSeed(seed, 'predators:' + day))` u hloučku 0 (staré výjezdy beze změny), jinak
  `predators:<den>:<id hloučku>` (`predatorDay` – `group`; plán 2026-11-14 – Rozhodnutí 9); každý
  člověk hloučku v pořadí `members` dostane vždy
  oba losy (zranění, smrt), padlí losy spotřebují, ale nezasáhnou – vcelku = po kouscích. Čísla
  jsou `PREDATOR_RISK` (`rules-wildlife.ts`; čísla bývalého kalendářního lovu beze změny –
  hunting.md, Pravidla 10): medvěd zranění 5 % × (1 − boj ÷ 200) a smrt 0,3 % × (2 − boj ÷ 100),
  vlci čísla prasat (0,5 %, 0,02 %); pěšky smrt × 2; boj je `JourneyMember.fight`. Je-li medvěd
  i vlci, útočí medvěd. Žádné nové číslo.
- **Zvěř mapy** `wildlifeOfMap(map, village)`: mapa se vsí bere `VillageState.wildlife` té vsi
  (`villageIds[0]` přes `villageAt` – stejná ves, kterou čte `discover`, žádná navíc; ulovený
  medvěd = bezpečno, dokud se nevrátí); prázdná mapa nebo ves bez `wildlife` zvěř na stropu podle
  krajiny kolem středu mapy (`wildlifeOfEmptyMap`), v paměti podle krajiny (`WeakMap`).
- **Následek ve výjezdu:** zraněný `wounded` + `woundedDay`, zabitý `status: 'fallen'`; po smrti
  vojvody se zbytek vrací sám (`afterLosses`), padnou-li všichni, výjezd končí bez událostí.
  Domů jde `journey-casualty` (`journeyId`, `personId`, `outcome`, `by`) ve schránce bodu, `ref`
  `journey:<id>:<takt>:<pořadí>`, `day` = den losu.
- **Ves** (`applyJourneyCasualty`, `village/wildlife/beast-casualty.ts`, větev v `applyEvent`):
  zranění `injuredUntilDay = day + 1 + 60` bez zápisu do kroniky; smrt odebere osobu a zapíše
  `death { cause: 'beast', by }`, nástupnictví řeší `dynastyDay` běžnou cestou. Osoba, která ve vsi
  už není, nic nezmění (idempotence). Kronika ve webu: „Bořivoje zabil na cestě medvěd.“ /
  „Bořivoje zabili na cestě vlci.“ (`village-view-chronicle.ts`).
- **Testy:** `journey-predators.test.ts` (četnost přes 20 000 seedů v toleranci, zvěř mapy, výjezd
  v lese, vcelku = po kouscích, schránka vsi).

## Lov (plán 2026-11-22-hunting, Úlohy 6–7, 9)

Lov vsi je součást výpravy domovské vsi (`docs/design/hunting.md`; plán – Rozhodnutí 1, 3, 4, 6):
`JourneyState.hunt` (`JourneyHunt`), nejvýš jeden na výpravu. Moduly `domain/war/hunt-beaters.ts`
(honci) a `journey-hunt.ts` (lov v taktu výpravy); souboj se zvířetem je `hunt-fight.ts`
(`docs/code/war.md` – Souboj se zvěří).

- **Stav** – `JourneyHunt`: `id` z `nextId` výpravy (řada skupin a hloučků), `day` vyhlášení,
  `dogs` (psi dvorce – jen scéna), `out` (kam zvíře vyběhne), `beaters` (`HuntBeaters`), `fight`
  (`HuntFight`), `reported` (výsledek už vydán), `strikers` (`HuntStriker` – jméno a jezdecký kůň
  útočníka z `joinHunt`, každý jednou). Skupina, která útočí, má `JourneyParty.hunting`; člověk
  výpravy nese pro souboj `bow`, `riding` a `line` (boj je `fight`) a `huntId` – ves ho počítá jako
  útočníka (níž). Starší body nic z toho nemají.
- **Vyhlášení** – bez běžící výpravy `newJourney` s `hunt` a bez lidí: výprava nemá skupinu ani
  hlouček (`nextId` 1, lov dostane id 1); jinak příkaz `{ kind: 'hunt', start }` (`applyCommand` →
  `startHunt(s, start, s.tick)` – honci vyjdou v taktu příkazu; běží-li lov, příkaz se zahodí).
  `HuntStart` (`quarry`, `day`, `door`, `out`, `dogs`) spočte `huntStartOf(grid, manor, …)`:
  dveře hustého lesa nejbližší ke dvorci (`nearestForestDoor`) a výběh `HUNT_FIGHT.emergeM` (40 m)
  od nich po přímce ke dvorci; mapa bez hustého lesa → null.
- **Honci** – `beatersPlan(home.pos, door, takt)`: ze dvorce ke dveřím tempem pochodu
  (`WAR.pace.metersPerSecond` ÷ 4 m za takt), `arriveTick` = start + ⌈vzdálenost ÷ krok⌉. Konec lovu
  `endBeaters(b, takt, at, carry)` – honci se otočí, kde jsou; s úlovkem honci 0 a 1 dojdou ke
  zvířeti (`at`) a nesou ho na tyči do dvorce tempem × `HUNT_FIGHT.carryPaceShare` (0,7 – návrh
  Clauda), ostatní jdou rovnou domů; bez úlovku všichni domů; `homeTick` – doma je poslední; druhý
  konec nic nezmění. `beatersAt(b, takt, index)` – poloha pro scénu: přímky mezi body, řada napříč
  směrem dvorec → dveře po 1,5 m (honci 0 a 1 po obou stranách osy – zvíře na tyči visí na ní; tam
  i zpět jde každý po své stopě), `carrying`; před vyhlášením, po vlastním návratu a po `homeTick`
  null. Honci jsou kulisa bez vlivu na souboj – jejich práci platí ves (`reserveBeaters`).
- **Útok** (`strike`, Úloha 7; hunting.md – Pravidla 4) – příkaz `strike` s `people` a `recruits`
  (`applyCommand` → `strike`): bez zvířete venku (`quarryOut` – ne `hidden`, `dead`, `escape`,
  `gone`) se zahodí – noví lidé ze vsi (use-case je už poslal pryč) jdou hned domů (`goHome` – nová
  skupina doma a `turnHome`, `away-ends` s nimi). Z výběru vypadnou a zůstanou, kde jsou, ti, kdo
  nejdou (`strikeRefusal`): žena `woman`, mladší `HUNT.minAge` (14) let z `bornDay` `young` (chybí –
  smí), raněný `wounded` (plán – Rozhodnutí 2, Review Focus 1), mimo domovskou mapu (souboj běží na
  ní) nebo jezdec, kterému se sedlá či sesedá (`horseWork`), `away` – poslední dva návrh Clauda.
  Ostatní tvoří skupinu jako rozkaz (`gatherParty` – společné s `orderPeople`: celá jedna skupina si
  nechá id, jinak nová; zbytek stojí, `stopRest`), skupina zastaví (`stopRest`), loví (`hunting` –
  lhůta `waitDays` neběží), každý živý stojí ve vlastním hloučku na místě toho svého (`standApart` –
  padlí zůstanou s prvním) a `joinHunt` je přidá do souboje (`addHunters`): jezdec = `mounted`
  a `horse: 'ridden'` se `strengthMounted ?? strength`, pěšky `strength`, dovednosti luk
  (`bow ?? 0`), boj (`fight`) a jízda (`riding ?? 0`), `lineMan` = `line`, zdraví `health`. Takt
  povelu je už taktem souboje – útočníci udělají první krok (jako rozkaz). Lidé ze vsi:
  `huntRecruit` (`expedition-people.ts`) – žena `woman`, mladší 14 let `young`, jinak
  `expeditionRecruit`; `recruitOf` dává muži rodu (`isLineMan`, jako `defenderRoster`) `line` a luk
  (`bowSkillOf`), jízdu z `arms` a sílu už od 14 let (útočník 14–15 let tak na lovu bije); vesničan dostane `villagerStrength` taky
  od 14 – stejně jako u správce (`npcHunters`).
- **Útočník a práce vsi** (plán – Rozhodnutí 3; Martin 22. 11. 2026: „práce těch lidí se odečte
  pouze za 1 den“): nový člověk ze vsi, který přišel povelem, dostane `huntId` = id lovu – use-case
  (Úloha 9) ho ve vsi pošle pryč s `away.huntId` téhož lovu a `reserveBeaters(state, lastDay, n)`;
  kdo byl ve výpravě už předtím, je pryč jako dosud (bez značky). Člen se značkou jiného lovu (přišel
  na předchozí lov a ještě je venku) dostane v `strike` značku tohoto lovu a ves za něj zaplatí další
  den (`moveHuntAway` – jeden den na každý lov, návrh Clauda). Rozkaz ven („Jdi sem“, „Přes
  okraj“ – ne „Domů“) člověku se značkou z něj dělá běžnou výpravu (`releaseStrikers`): ves dostane
  `hunt-leave` (`journeyId`, `huntId`, `personIds`) na den po rozkazu a značka zmizí (village-wildlife.md
  – `endHuntAway`). Domů jde se značkou – návrat ji vezme (`away-ends`).
- **Opuštění lovu** – `leaveHunt(s, party)`: v běžícím souboji lidé skupiny dál nejednají
  (`dropHunters` – výcvik a rány jim zůstanou pro výsledek), `hunting` zmizí; dál platí nový rozkaz.
  Rozkaz (`orderPeople` → `quitHunt`): celá lovící skupina → `leaveHunt`, část → `dropHunters` jen
  vybraným a zbytek loví dál. `turnHome` (odvolání `recall`, skupina bez vojvody v `afterLosses`,
  konec lovu) lov opustí sám. Osedlat a Sesednout útočníka v souboji nezmění (`offHunt` – kůň
  bojovníka je stav souboje; návrh Clauda) – po jiném rozkazu jde obojí. Bojovník, jehož člověk
  v lovící skupině není (zemřel doma), v souboji dál nejedná (`dropStrays` před taktem souboje).
- **Takt** – `journeyTick` volá `huntTick` (přes `huntStep`) za příkazy a čekáním, před pohybem
  hloučků: honci u dveří (`arriveTick`) → skryté zvíře vyběhne (`releaseQuarry`); souboj taktu
  `huntFightTick` na mřížce pochodu domovské mapy pro den taktu (`gridOf` jako pohyb hloučků;
  skryté zvíře ji nepotřebuje), náhoda `tickRandom(seed, takt, 'hunt:<id>')`; souboj se počítá jen
  za takty po svém vzniku (`HuntFight.tick`). Konec souboje (zabití, nebo útěk po `idleS` bez
  činnosti) → `endBeaters` (s úlovkem přes místo, kde zvíře padlo) a jednou `hunt-result`
  (`fightResult`; jména a koně jezdců ze `strikers`, jinak z `members`) do domovské vsi na den
  taktu, `ref` `journey:<id>:hunt:<id lovu>` – opakovaný krok vydá týž `ref` a druhé doručení
  zahodí schránka. Po taktu souboje dostanou útočníci stav svého bojovníka (`syncStrikers`): hlouček
  polohu, člověk `health`; padlý kůň (`horseLost`) → `mounted` false, `horse` i `horseId` pryč (ves
  koně ztratí výsledkem); `down` a `killed` → `fallen`, jinak `wounded` a `woundedDay` – nová ztráta
  dá `HuntTickOut.losses` a `huntStep` zavolá `afterLosses` (padlý zmizí i se svým hloučkem, jméno
  a kůň zůstanou ve `strikers`; padlý vojvoda – skupina loví dál). Konec souboje dá
  `HuntTickOut.ended`: lovící skupiny jdou domů s honci (`turnHome` – cíl `home.pos` je dvorec, odkud
  honci vyšli; plán – Otázky vyřešeno 2), pozdější rozkaz hráče návrat nahradí. V taktu `homeTick`
  lov ze stavu zmizí.
- **Konec výpravy** – `settleDone` (všechna místa, kde výprava končila – `afterLosses`,
  `finishGroup`, konec lovu): `done` a `everyoneHome` až bez skupin a bez lovu. Lov výpravu drží,
  dokud honci nedojdou domů, i když lidé jsou doma nebo padli; výprava jen s lovem skončí s ním.
  Útočníci, kteří šli domů s honci, mají `away-ends` po hloučcích (`finishGroup`); výprava skončí,
  až jsou doma oni i honci.
  Skupiny venku (i na sousední mapě) lov nezmění. Zaniklá domovská ves (`homeDay`) ukončí výpravu
  i s lovem hned a bez výsledku – hloučky ve stavu zůstávají, proto ne přes `settleDone`.
- **Mapa** – běží-li lov, úvodní kontrola `stepJourney` chce i mapu domovského políčka (bez ní
  `waiting`), i když na ní žádný hlouček nestojí.
- **Výprava místní mřížky rodu – lov odříznutého nováčka** (hunting.md – Lov odříznutého nováčka):
  příznak `JourneyState.localGrid` (nová volitelná část stavu, `NewJourney.localGrid`; starší body ho
  nemají – `upgradeJourney` ho jen nese) a `home.cell` = `Settlement.localCell`. Vznikne jen
  vyhlášením lovu ve vsi, jejíž sídlo leží v místní mřížce (`newHome` – `isIsolated`). **Mapa:** port
  `JourneyCells` (`CampaignCells` + `villageMapOf(villageId)` – krajina sídla vsi z uloženého seedu,
  jeho vsi, bez vstupů stezek; adaptér `packages/server/src/campaign-cells.ts`, sídlo podle otisku
  vsi, ne podle políčka, takže platí i po umístění rodu uprostřed lovu; neznámá ves a sídlo v archivu
  chyba). `journeyCells(cells, výprava)` dá výpravě místní mřížky jen domovskou mapu z `villageMapOf`
  – nikdy políčko světa se stejnými čísly, jiné políčko je chyba; používá ho `declareHuntInVillage`,
  `stepJourneys` (`computeWithLoads` s těmito mapami) a výprava (`mapOn` v `expedition.ts`).
  **Okraj:** doména zahodí rozkaz, který vede z mapy vsi (`leavesLocalMap` – „Přes okraj“ vždy, „Jdi
  sem“ na jiné políčko; v `orderPeople` jako „Přes okraj“ na nesousední políčko – noví lidé stojí
  doma v nové skupině – a v `orderParty`); use-case ho odmítne `unreachable` (`verifyOrder`), Útok
  `no-target` (`verifyAttack`). `homeOf` (`musterExpedition`) k běžící výpravě místní mřížky bere lidi ze vsi jako
  u každé výpravy (Osedlat, „Jdi sem“ po mapě vsi, útok); bez lovu je výprava odříznutého
  `unreachable` jako dřív.
  **Znalost a válka:** `stepJourneys` výpravě místní mřížky znalost rodu nezapíše, cizí skupiny ani
  války jí nedá (`parties`, `enemyHouses`), `onCell` (návštěvníci mapy) ji nevrací (adaptér
  `state->'localGrid' IS NULL`). Pohled `ExpeditionView.localGrid`; web podle něj nedá cizí mapu
  (`journeyMapForPlayer`) a scéna vsi kreslí útočníky na místním políčku (`homeCellOf` – web-ui.md).
- **Vyhlášení – use-case** (Úloha 9 – `application/declare-hunt.ts`): `declareHuntInVillage` se
  vstupem `playerId`, `villageId` a `now` → `DeclareHuntResult` (`{ ok: true, journeyId }`, nebo
  `reason` `HuntDenied` | `no-village` | `unreachable` | `busy` | `VILLAGE_EXTINCT` / `VILLAGE_ABANDONED` /
  `VILLAGE_TRAVELLING` – ves nežije); `DeclareHuntDeps` jako u výpravy (vsi, výpravy,
  rod, mapy `cells`, hodiny světa, seedy, `newId`). Ves hráče (`findPlayerVillage`) → běžící výprava
  vsi a lov v ní (`villageJourneyHunt` – lov v bodu výpravy, `huntRunning`, nebo nevyřízený záměr `hunt`
  za bodem, `intentsAfter`; jinak by druhé vyhlášení před uplatněním záměru ves zaplatilo znovu
  a výprava by druhý lov zahodila) → ves žije (vymřelá, opuštěná, na cestě se odmítnou)
  a důvody `huntDenied` na den honců (`lastDay + 1`; `running` je jen lov běžící ve výpravě – víc
  lovů za den smí, každý zaplatí své honce, `reserveBeaters` je sčítá; selže-li zápis výpravy,
  `unreserveBeaters` rezervaci a pořadí vrátí) napřed na uloženém stavu bez mapy → domov výpravy
  (`newHome`: bez rodu `no-village`; ves v místní mřížce rodu – `isIsolated(sídlo)`, sídlo i ves
  syna odříznutého nováčka – výprava místní mřížky, viz níž; jinak jako `musterExpedition` –
  `homeOf`: rod bez místa na mapě světa nebo sídlo bez políčka světa `unreachable`, web text výprav
  „Tam nedojde.“) → mapa domovského políčka (`journeyCells`) → zápis vsi (`editVillage`, souběh
  `busy`): důvody znovu
  na čerstvém stavu, `countDeclaredHunt`, zvíře `pickQuarry(zvěř, seed vsi, lastDay, declared)`
  (pořadí po přičtení – jako lov správce), dvorec výpravy (běžící `home`, jinak `journeyHome`),
  `huntStartOf` z mřížky pochodu (`marchGrid` se stezkami sousedů) – bez hustého lesa `no-game`
  bez uložení; jinak `reserveBeaters`. Pak výprava běží → záměr `{ kind: 'hunt', start }` na takt
  teď + `INTENT_LEAD_TICKS` (nejdřív za bodem); jinak – i když mezitím skončila – `create`
  (`newJourney` s `hunt`, `recruits` prázdné, domov a rod skončené výpravy). Ves platí napřed:
  pozdější chyba zápisu výpravy honce nevrátí (záměr ani výpravu nejde vzít zpět).
- **Povel `strike` – use-case** (Úloha 9 – `application/expedition.ts`): `ExpeditionCommand`
  `{ kind: 'strike' }`, cestou `commandParty` / `musterExpedition` jako rozkaz. Bez lovu se zvířetem
  venku (`quarryOut` v přečteném bodu) `no-quarry` – nic se nezapíše. Členové výpravy jdou přes
  `strikeRefusal` (první důvod, nemůže-li nikdo – `woman`, `young`, `wounded`, `away`), lidé ze vsi
  přes `huntRecruit` (`woman`, `young`, jinak jako výprava). Jen členové bez značky jiného lovu →
  záměr `{ kind: 'strike', people }` bez zámku vsi; rekruti nebo člen se značkou jiného lovu
  (`rejoining`) → `recruits` a `musterExpedition` pod zámkem: rekruti odejdou s `away.huntId` lovu
  z bodu, členům se značka změní (`moveHuntAway`) a ves zaplatí den práce každého z nich
  (`reserveBeaters(state, lastDay, n)`); záměr `{ kind: 'strike', people, recruits }`.
  `ExpeditionRefusal` má navíc `woman` a `no-quarry` (texty `expeditionReason` ve webu).
- **Pohled** (Úloha 9 – `application/expedition-view.ts`): `ExpeditionView.hunt` – `HuntView`, nebo
  null bez lovu: `quarry` (druh, poloha, směr, stav, rány; null, je-li zvíře v lese – `hidden` –,
  nebo zmizelé – `gone`; padlé ano), `beaters` (`HuntBeaters` – polohu honců spočte scéna z taktu,
  `beatersAt`), `dogs`, `strikers` (osoby bojovníků, kteří v souboji jednají – ne `left` ani `down`),
  `outcome` a `tick` (takt souboje – `HuntFight.tick`). `huntRunning(stav)` – běžící výprava má lov;
  `huntRunningIn(deps, hráč, ves)` – lov vsi běží v bodu výpravy, nebo čeká jeho záměr (`villageJourneyHunt`;
  tlačítko lovu `already` – web `viewOf`, vyhlášení `declareHuntInVillage`). Worker uloží bod hned (`playerSeesChange` → `huntSeesChange`), když lov
  začal nebo zmizel, zvíře se pohnulo, změnilo stav nebo dostalo ránu, souboj skončil, honci zvedli
  úlovek (`beaters.end`), útočník změnil stav nebo dostal ránu, nebo skupina začala či přestala lovit
  (`hunting`) – utíkající zvíře se tak ukládá každé kolo, honci kvůli své chůzi ne.
- **Testy** – `hunt-beaters.test.ts` (dveře a výběh, bez lesa null, honci v půli cesty, stání
  u dveří, odnos přes `at` pomaleji, ostatní rovnou, po `homeTick` null, JSON), `journey-hunt.test.ts`
  (výprava jen s lovem: vyběhnutí v `arriveTick`, útěk po `idleS`, výsledek jednou, `done` v taktu
  `homeTick`; skupina na sousední mapě beze změny; druhé „hunt“ se zahodí; `ref` a různá id lovů; po
  1 / 7 / 40 taktech přes JSON = vcelku; chybějící domovská mapa; zaniklá ves; útok – vlastní
  hlouček s polohou bojovníka, žena, chlapec 13 let a raněný vypadnou, zahozený útok (bez lovu,
  skryté a mrtvé zvíře; noví lidé hned domů), jezdec na koni se `strengthMounted`, zabitý jelen
  (`names[0]` kdo složil, jízda ve výcviku, tyč honců 0 a 1, konec výpravy s posledním honcem), kanec
  srazí nováčka, padlý vojvoda a padlý kůň ve výsledku, „Jdi sem“ během lovu, `hunt-leave` jen
  rozkazem ven, odvolání a Osedlat / Sesednout, se strike po 1 / 7 / 40 taktech = vcelku),
  `expedition-people.test.ts` (`huntRecruit`, `line`, luk a jízda rekruta),
  `application/__tests__/village-inbox.test.ts` (výsledek lovu doručený dvakrát ves použije jednou),
  `village/core/__tests__/inbox.test.ts` (`hunt-leave`); Úloha 9 – `journey-hunt.test.ts` (člen se
  značkou předchozího lovu dostane značku dalšího), `wildlife/__tests__/hunt.test.ts`
  (`moveHuntAway`), `application/__tests__/declare-hunt.test.ts` (nová výprava jen s lovem, záměr
  `hunt` výpravě venku se skupinami beze změny, `already` – lov ve výpravě i čekající záměr prvního
  lovu (ves zaplatí honce jednou), honci zítra, lov správce –,
  `closed-season`, `no-beaters`, `no-game` – mapa bez lesa i ves bez zvěře –, `no-village`,
  `unreachable` – rod bez místa se sídlem na políčku světa, `busy`; odříznutý nováček – sídlo i ves
  syna – lov ve výpravě místní mřížky s mapou z `villageMapOf`, `musterExpedition` bez lovu
  `unreachable`, během lovu Osedlat i „Jdi sem“ po mapě vsi projdou a jiná mapa je `unreachable`;
  nic se neuloží), `expedition.test.ts` (strike: vojvoda ze vsi se značkou a dnem práce, žena
  `woman`, chlapec 13 let `young`, `no-quarry` bez výpravy, bez lovu i se zvířetem v lese, člen bez
  zámku vsi, člen se značkou předchozího lovu přes `musterExpedition`), `expedition-view.test.ts`
  (`hunt` null, skryté zvíře, zvíře venku, `strikers`, zmizelé, `huntRunning`, `huntRunningIn` –
  i čekající záměr `hunt`), `step-journeys.test.ts`
  (`playerSeesChange` u lovu; utíkající zvíře uloží bod každé kolo, skryté až po `CHECKPOINT_TICKS`).
  Lov odříznutého nováčka: `journey-parties.test.ts` (výprava místní mřížky – „Přes okraj“ i „Jdi
  sem“ na jinou mapu se zahodí, nový člověk stojí doma, „Jdi sem“ na mapě vsi jde),
  `step-journeys.test.ts` (mapa jen `villageMapOf`, přes okraj nepřejde, bez znalosti a války), db `journey-repository.db.test.ts` (`onCell` ji nevrací)
  a `packages/server/src/__tests__/campaign-cells.db.test.ts` (`villageMapOf` – krajina vsi, ne
  políčko světa (0, 0), ves syna, po umístění rodu, neznámá ves a archiv), web
  `lib/__tests__/journey-scene.test.ts` (`homeCellOf`, útočníci a lov ve scéně odříznuté vsi).

## Útok a boj skupin (plán 2026-12-06-groups – Úloha A1 – `domain/war/journey-fight.ts`)

Pravidla: `docs/design/groups.md` (body 2, 6–8, Rozhodnutí plánu 1–12). Skupina výpravy útočí na
skupinu jiné výpravy – boj muž po muži z `battle.ts` (tentýž jako tažení a hlídka) počítá výprava
útočníka; napadená výprava dostane záměry (Úloha A2), doručí je worker a válku začne první boj
(Úloha A3 – Příkaz Útok, Doručení níž).

- **Stav** – `JourneyParty.attack` (`FightTarget` – výprava, skupina, hráč, rod a domovská ves
  cíle, `personId` z kliku na člověka), `JourneyState.fights` (`JourneyFight` – id z `nextId`, cíl,
  políčko, `battle`, skupiny v boji `parties`, `openedTick`). Obojí volitelné, starší body beze změny.
- **Svět** – `CampaignWorld.partiesOn(cell)` dává skupiny výprav na mapě (`PartyPresence` –
  hloučky s id lidí, boj a strana `fight` – `FightSeat`, boj, ke kterému se chce přidat, `joining`)
  z jejich kontrolních bodů; null → `MissingData` s políčkem.
  `CampaignWorld.enemyHouses` – rody ve válce s rodem výpravy (další cíl po vyhraném boji).
- **Příkaz** – `JourneyCommand` `{ kind: 'attack', people?, recruits?, target }` →
  `attackPeople` (`journey-parties.ts`): výběr jako rozkaz (`gatherParty`), lov opustí
  (`quitHunt`), jiný boj opustí (`leaveFights`), skupina zastaví (`stopRest`) a dostane `attack`
  s `arrivedTick` null. Lidé skupiny, která s týmž cílem (`sameTarget`) už bojuje, se nedělí – klik
  na člověka jim dá jeho za cíl (`chooseFoe` – `controlled` a `commandFighter`). Útok na vlastní
  výpravu se zahodí (noví lidé stojí doma – `standAtHome`).
- **Rozkaz a návrat** – `orderParty` i `turnHome` útok smažou a skupinu z boje vyvedou
  (`leaveFights`: pryč z `parties`, bojovníci jejích lidí na nohou `fled`); `strike` také. Čekání
  (`JOURNEY.waitDays`) skupina s `attack` nemá (`journeyTick`).
- **Takt** – `fightTick` v `journeyTick` po příkazech, čekání a lovu, před pohybem; ztráty →
  `afterLosses`. Napřed skupiny s útokem mimo boj (`approach`): cíl na mapách jejích hloučků
  (`partiesOn`, hloučky s lidmi); není – `endAttack` (stojí, lhůta běží); v dohledu (`inSight`
  od kteréhokoli hloučku) – `openFight`; jinak `sendGroup` k hloučku cíle nejbližšímu prvnímu
  hloučku, znovu jen u stojícího hloučku s jiným cílem.
- **Otevření** – `openFight`: útočníci `attackersOf` (živí nezranění na mapě cíle, osoba ve stavu
  domovské vsi, `fightStrength` – jezdec s koněm `riderHorse`; šik `rankSpot`), skupina boje =
  skupina výpravy s `attack-all`, bez velitele; obránci `partyDefenders` nad hloučky cíle ze stavu
  jeho domovské vsi (`MissingData`) – v šiku kolem místa svého hloučku stejně jako útočníci
  (`rankSpot` na mřížce bojiště, `WAR.formation` – pět v řadě po 2 m; návrh Clauda 7. 12. 2026:
  dřív stáli všichni v bodě hloučku a ve scéně se kreslili jako jedna postava). Střelci Stráže
  (`guardAt`) dostanou `standAt` = své místo v šiku a kvůli cíli z něj neodejdou; střelci napadené
  skupiny stojí v šiku jako obránci (`defenderPlan` – `bowHold`; war.md – Střelec a rozkaz,
  archery.md – Pravidla 3). Nikdo k boji –
  `endAttack`. Boj výpravy s týmž cílem na téže mapě – skupina se přidá (bojovníci z `openBattle`
  bez obránců); jinak nový `JourneyFight`,
  `TickOut.attacks` (`{ defenderHouseId, day }` → `JourneyStep.attacks`) a cíli `engaged`
  (`TickOut.fightCommands` → `JourneyStep.journeyCommands`). Pak `stopRest`, `standApart` (každý
  ve vlastním hloučku), `chooseFoe` s `personId`. Cíl v boji jiné výpravy – přidání k boji
  (`joinFight`, Víc útočníků níž); cíl, který je ve vlastním boji hostem mezi útočníky, útok zahodí
  (`endAttack`).
- **Takt boje** – `battleStep`: boj bez skupin výpravy (`parties` prázdné – všechny odešly rozkazem
  či napadením) skončí `withdrawn` bez taktu; jinak `dropStrays` (bojovník, jehož člověk ve skupině boje není, je
  `fled`), `releaseChosen` (padlý nebo utíkající cíl kliku – zase „útočit na vše“), `battleTick`
  na `fieldOf` (mřížka pochodu, `forts` prázdné) s `tickRandom(seed, takt, 'fight:<id>')`,
  `syncAttackers` (poloha hloučku, zdraví, ležící zabitý `fallen`, raněný `wounded` – ves
  `journey-casualty` s `by: 'army'` jednou), konec `endFight`: `defenders` → `turnHome`, jinak
  `nextTarget` (skupina z `enemyHouses` v dohledu, nejbližší – ani cíl, ani host skončeného boje;
  bojuje-li jinde, přidá se k tomu boji), nebo `endAttack`. Boj u dveří kostela (`JourneyFight.door`
  – Útok skupiny na kostel, Boj u dveří): před `battleTick` fronta `doorQueue`, nebo `leaveDoor`,
  vyšli-li obránci z kostela; vyhraný boj u dveří útok na kostel nechá (`beatAtDoor`).
- **Obránce** (Úloha A2; Rozhodnutí plánu 7, 9, 10) – boj patří útočníkovi, napadená výprava dostane
  záměry `FightCommand` (`war-types.ts`; `journeyId`, `tick`, `body`; aplikace je zařadí
  v pořadí pole – doručí A3; `computeWithLoads` je nese v `LoadedStep<S, C>` jako ztráty hlídky
  u tažení `CampaignJourneyCommand`):
  - otevření – `{ kind: 'engaged', party, by }` (`FightRef` – výprava a id boje) v taktu otevření;
  - konec (`endFight` → `releaseTarget`, oba v taktu konce) – `army-losses` (ležící obránci zabití
    `fallen`, ostatní ležící `wounded`, `turnHome` = vyhráli útočníci, `by`) a `released` s `at` –
    místo živého obránce nejbližšího průměru jejich poloh (`standingPlace`), nikdo živý – null;
  - výprava útočníka skončí uprostřed boje (`settleDone`, zaniklá domovská ves v `homeDay`) –
    `abandonFights`: boje `withdrawn` a táž dvojice záměrů, ať napadená skupina nestojí navždy.
- **Napadená skupina** (`journey-parties.ts`) – `engage`: `JourneyParty.engaged` (`FightRef`; první
  boj zůstane, další `engaged` nic – souběh, návrh Clauda), `leaveHunt`, útok smazán, `leaveFights`
  (vlastní boj bez skupin pak skončí `withdrawn` – i proti tomu, kdo ji napadl, Rozhodnutí plánu 10),
  `stopRest`. Rozkazy hráče jejím lidem zahodí `chosenMembers` (v boji je hráč dává záměrem `defend`
  výpravě boje – Obránce řídí své lidi níž), čekání (`waitDays`) neběží, pohled
  ji ukáže neřiditelnou (`controllable`). `armyLosses` s `by` – `ref`
  `journey:<id>:fight:<výprava útočníka>:<boj>:<osoba>` (doručení podruhé ves zahodí), `turnHome` jen
  skupině, kterou boj `by` drží. `release` – jen se shodným `by`: `engaged` zmizí, hloučky skupiny
  na mapě `at` stojí na `at.pos` (`leg` null, stojící splynou – `mergeGroups`), skupina venku čeká od
  tohoto taktu; zlomení obránci jdou domů odtud.
- **Bez vojvody** (Rozhodnutí plánu 12) – `leaderless` zanikl: skupina s padlým vojvodou stojí či
  jde dál a poslouchá, upozornění o návratu nese vůdce ze živých; starší body převede `upgradeJourney`.
- **Síla** – `fight-strength.ts` `fightStrength(home, person, day, horse)`: muž rodu
  `lineManStrength` (s koněm), muž `WAR.defenderAges.manFrom` let do stáří `villagerStrength`
  × štěstí vsi, ostatní `WAR.strength.defenderOther`;
  `partyDefenders(home, spots, day, grid, riders)` (`patrol-fight.ts`, `PartySpot` – místo a lidé
  hloučku, šik `rankSpot` na mřížce `grid`) volá totéž pro hlídku napadenou tažením i skupinu
  napadenou výpravou. Jezdec napadené skupiny (`riders` – `PartyRider` z fakt hloučku,
  `presencesIn` bere členy s `mounted` a jejich `horseId`) bojuje na koni jako útočník výpravy:
  síla s koněm `riderHorse` a obránce `Defender.mounted` (v `battle.ts` rychlost jezdce
  `WAR.pace.riders`, scéna ho kreslí na koni). Hlídka napadená tažením `riders` nemá – bojuje
  pěšky. Groups.md, bod 25; Martin 6. 12. 2026: „Kdo se přidá do cizího boje, bojuje pěšky - to je
  blbost, když je to jezdec ne?“
- **Luk a toulec** (archery.md – Pravidla 1, 4, 5; plán luku – Úloha 5a – `journey-quiver.ts`) –
  toulec nese člověk výpravy (`JourneyMember.hasBow`, `quiver`; chybí – luk má muž rodu, toulec plný;
  `memberHasBow`, `memberQuiver`; jezdec z luku nestřílí – `canShoot`, war.md – Jezdec nestřílí). `attackersOf` dá útočníkovi `bow` a `quiver` (`attackerBow` – jen
  co se liší od výchozího), `syncAttackers` propisuje toulec po taktu zpět. Obránci a hosté boje
  berou luk a toulec z fakt skupiny (`PartyPresence.groups[].archers` – `archersOfMembers`, jen
  liší-li se hlouček od výchozího; `partyDefenders` – bez nich z domovské vsi). **Po boji**
  (`releaseTarget` → `sweepOwn` – `sweepField`): strana, která bojiště drží, doplní toulce svých
  střelců na nohou; drží-li ho útok, zbytek šípů a luky padlých nese výprava (`JourneyState.lootArms`
  – `addLootArms`), drží-li ho obrana, dostane je cíl v `army-losses.field`. `army-losses.quivers` nese
  toulce živých lidí s lukem cíle i hostů (`quiversOf`); napadená výprava je zapíše a kořist přičte
  jen z boje, který skupinu drží (`applyQuivers`, `addLootArms` – podruhé nic). Luk bere vítěz
  padlému (zabitému) a vzdanému – raněný si ho nechá (Úloha 5b; `sweepOwn(…, yielded)` – výprava, která
  končí a nikoho nezajme, vzdané neobírá). Přepadení karavany (`finishCaravanRaid`) a hlídka proti
  vojsku (`patrolFightEnd` – `quivers`, `field`) totéž. Nájezd na ves: `raidHostOf` nese luk a toulec
  člověka (`hostBow`), kořist bojiště (`CampaignLoot.arms`) `raidStep` přičte do `lootArms` (war.md –
  Nájezd a obrana vsi – luk a toulec).
- **Testy luku** – `war/__tests__/journey-archery.test.ts` (vyslání, toulec v boji, vyhraný boj –
  doplnění, kořist a zásoba vsi, opuštěný boj – zachování šípů, `army-losses` jednou, vcelku = po
  kouscích, `away-ends.quivers`, zápalný šíp stojí šíp).
- **Testy** – `war/__tests__/journey-fight.test.ts` (přiblížení, otevření v dohledu, cíl odešel,
  cíl bez lidí, zlom útočníků, vyhraný boj a další cíl, rozkaz v boji, klik na člověka, ztráty
  jednou, jezdec, napadený jezdec na koni, hlídka bez fakt o koních pěšky, po kouscích = vcelku;
  obránce – `engaged`, `released`, `army-losses` a zlom,
  ztráty doručené dvakrát, záměry cíli při otevření a konci, souběh `withdrawn`, cíl v jiném boji,
  konec výpravy v boji), `fight-strength.test.ts`; bez vojvody `journey-parties.test.ts`,
  `journey-upgrade.test.ts`, `journey-hunt.test.ts`.
- **Příkaz Útok** (Úloha A3 – `application/expedition.ts`) – `ExpeditionCommand`
  `{ kind: 'attack', target: { journeyId, partyId, personId? }, force }` (web `parseAttack`
  v `expedition-input.ts`) jde touž cestou jako rozkaz (`commandParty`, s lidmi ze vsi
  `musterExpedition` – rekruti vyjdou jako u „Jdi sem“). `verifyAttack`: mapa = políčko vůdce výběru
  (`partyLeader`; rekrut stojí doma), cíl z `partiesOnCell` (`application/party-presence.ts` –
  `onCell` + `checkpoint`, skupiny s živými lidmi na mapě, `presencesIn`; `fight` = `fightSeat` –
  `engaged` skupiny se stranou, jinak vlastní boj výpravy útočníkem; `joining`) a v dohledu někoho
  z výběru na té mapě (`inSight` na mřížce `gridOn`), jinak – i na místní mřížce – `no-target`; cíl,
  který už bojuje, odmítnutý není (Úloha A6 – groups.md, bod 30); vlastní rod jen s `force` (boj bez války – groups.md, bod 15; jinak `not-at-war`);
  cizí rod ve válce vždy, jinak bez `force` `not-at-war` („Nejste ve válce.“), s ním zaniklý rod
  `no-target` a chráněný `protected` s textem `protectionReason` (`declare-war.ts`) v
  `ExpeditionRefused.text` (web ho ukáže místo `expeditionReason`). Záměr
  `{ kind: 'attack', people, recruits?, target }` – `FightTarget` z fakt bodu cíle, `personId`, jen
  je-li v cíli na té mapě. Válka se rozkazem nezakládá – začne až otevření boje.
- **Doručení** (Úloha A3 – `application/fight-delivery.ts`) – `deliverFightOutbox(deps, outbox,
attackerHouseId, nowMs)` (`FightDeliveryDeps` – `journeys`, `war`), sdílené s tažením u hlídky
  (`StepCampaignsDeps.patrolFight`): `journeyCommands` (`FightCommand`) za hráče cílové výpravy na
  takt boje, nejdřív první za jejím bodem a ne dřív než předchozí záměr téže výpravě z pole
  (`engaged` vždy před `released`); záměr se stejným tělem od taktu boje se podruhé nezapíše
  (`queueFightCommand`), skončená výprava nic. `attacks` → `startWarByAttack` (přepadení; běžící
  válka jen střet); boj uvnitř rodu (`defenderHouseId` = rod útočníka) válku nezačne – prozatímně, nahradí
  ji Úloha B13 (groups.md, body 16–19 – slib míru, odtržení napadeného vojvody s válkou). Ve workeru `fightDeliveryDeps(gameDeps)`
  (`packages/server`).
- **Testy A3** – `application/__tests__/expedition-attack.test.ts` (záměr, klik na člověka,
  `no-target`, `not-at-war`, přepadení bez války, `protected` s textem, cíl v boji jiné výpravy
  projde, vlastní rod,
  `engaged`, rekrut ze vsi), `fight-delivery.test.ts` (pořadí pole, doručení podruhé, skončená
  výprava, válka jednou, vlastní rod, ztráty hlídky), `step-journeys-fight.test.ts` (fakta z bodu
  jiné výpravy, válka a `engaged` jednou i po pádu, `army-losses` a `released` po boji); web
  `expedition-input.test.ts` (`attack`).
- **Pohled** (Úloha A4 – `application/expedition-view.ts`) – `ExpeditionView.fights` (`FightView` –
  `id`, `cell`, `target`, `parties`, `battle`): běžící boje výpravy, boj pro scénu
  `warSceneBattleOf(battle, day, side)` (`domain/war/scene-view.ts` – boj bez hradeb, obě strany celé,
  zdraví a domov jen vlastní straně; rozhodnutý boj výprava zahodí – null). `PartyView.attack`
  a `engaged` (napadená skupina, `controllable` false).
- **Skupiny na mapě** (Úloha A4 – `application/journey-view.ts`) – `ExpeditionVisitor.atWar` (rod
  skupiny ve válce s rodem hráče – `wars.activeOf` rodu hráče, `VisitorsDeps.wars`; vlastní rod a bez
  `wars` false) a `fight` (boj, ve kterém skupina útočí na lidi hráče na té mapě – strana obránce;
  taková skupina je vidět celá i mimo dohled). `expeditionVisitorsOnCell(deps, { playerId, cell })`
  – cizí mapa za skupinou: vlastní skupiny vždy, cizí v dohledu hloučků hráče (`inSight` na mřížce
  `mapGrid` dne první vlastní výpravy; očima jsou jen hloučky s živými lidmi – návrh Clauda: domy
  cizí mapy hráči nepatří, mapa vlastní jiné vsi má cizí skupiny také jen v dohledu hloučků); hráč
  bez hloučku na mapě – prázdno. Společné `statesOnCell` a `visitorsOf` s `expeditionVisitorsOn`.
  Web `GET /api/journey?visitors=<x>,<y>` (`expeditionVisitorsOnMap` v `lib/journey.ts`).
- **Scéna boje** (Úloha A4 – `apps/web`) – `sceneFightOf({ own, visitors, cell })` (`lib/journey-view.ts`):
  vlastní boj na mapě, jinak `ExpeditionVisitor.fight`; `fightWarOf(battle)` (`lib/war-scene-view.ts`)
  z něj udělá `SceneWar` bez pochodu a hradeb a `LandscapeScene.setJourneyFight` ho předá
  `SceneWarView.setFight` – kreslí ho vojsko jako boj tažení, jen bez tažení na mapě (`set` tažení má
  přednost, `show`). Lidi v boji kreslí boj, ne hloučky: `sceneJourneysOf` vynechá napadené vlastní
  skupiny (`engaged`), vlastní skupiny v boji na té mapě (`FightView.parties`), jejich cíle a cizí
  skupiny s `fight` (návrh Clauda – plán chtěl vynechat jen napadenou skupinu v `journey-riders.ts`;
  útočníci boje by se kreslili dvakrát). Hlouček rodu ve válce nese `SceneJourney.atWar`;
  `SceneWarView.journeyHit` → `JourneyHit` (výprava z klíče hloučku `journeyOfKey`, skupina, ves,
  osoba, válka). Ve vsi `useJourneyScene`, na cizí mapě `ForeignJourneyScene` (`useCellVisitors` –
  dotaz s každou změnou taktů vlastních výprav `expeditionsKey`; známý režim bez skupin). Ovládání
  web-ui.md – Útok v rozhraní.
- **Testy A4** – `application/__tests__/expedition-view.test.ts` (fights, attack, engaged),
  `journey-view.test.ts` (`expeditionVisitorsOnCell` – dohled, `atWar`, `fight`); web
  `lib/__tests__/journey-scene.test.ts` (`atWar`, lidé v boji se nekreslí, `sceneFightOf`).
- **Ves reaguje** (Úloha A5 – groups.md, bod 9, Rozhodnutí plánu 13) – `openFight` při novém boji
  pošle hráči cíle `party-attacked` (`CampaignNoticeKind`; payload `{ villageId, houseId }` – ves
  cíle a rod útočníka); worker před uložením bodu doplní `name` – hlavu rodu útočníka
  (`namedNotices` v `step-journeys.ts`, `houseName`; `StepJourneysDeps.houses`), web „Bořivoj napadl
  naše lidi!“ (`player-notices.ts`, panel války). Za války ves rodu ve válce, která skupinu spatří,
  varuje řetězem jako před tažením (`journeyAlarmStep` – Varování vsí před skupinou níž; dřívější
  `foreign-army` z dohledu nahradila Úloha B5). Worker dá výpravě port varování
  (`StepJourneysDeps.alarmOwners` – `createAlarmOwners`) a rody ve válce čte i výpravě s hloučkem
  mimo domovskou mapu nebo s hlídkou (`needsWars`); výprava, která stojí doma, války nečte.
- **Stráž za války** (Úloha A5 – groups.md, bod 20) – `fightTick` napřed `guard` pro skupinu
  s `patrol` venku bez útoku a bez `engaged`: s `enemyHouses` hledá na mapách jejích hloučků
  (`partiesOn`) skupinu rodu ve válce (i v boji jiné výpravy – přidá se k němu, Úloha A6) s hloučkem do
  `WAR.holdPlaceM` od některého hloučku Stráže – nejbližší dostane `attack` a skupina
  `JourneyParty.guardAt` (místo prvního hloučku, jde-li – cíl jeho cesty). Útok pak běží jako každý
  (`approach`, `openFight`); po boji Stráž další cíl nehledá (`nextTarget` jen bez `guardAt`)
  a `endAttack` ji s `patrol` pošle zpět na `guardAt` (`sendGroup`, čekání `arrivedTick` null);
  zlomená jde domů (`turnHome` smaže `patrol` i `guardAt`). `guardAt` mažou všechna místa, která
  mažou `attack` (`orderParty`, `turnHome`, `engage`, útok rozkazem, `strike`).
- **Testy A5** – `war/__tests__/journey-fight.test.ts` (`party-attacked` jednou i s přidanou
  skupinou; Stráž – 25 m útok, 40 m, mír, bez Stráže, cíl v jiném boji, návrat na místo, zlomená
  domů), `journey.test.ts` (cizí vojsko u vsi – jednou i po kouscích, mír, jiný rod, ves bez rodu,
  vlastník nenačtený), `application/__tests__/step-journeys-fight.test.ts` (jméno rodu
  v `party-attacked`, Stráž čte války ve workeru, `foreign-army` přes port varování); web
  `player-notices.test.ts`; e2e `group-attack.spec.ts` (projekt worker – tlačítko Útok na skupinu
  jiného rodu u vsi: válka, „… napadl naše lidi!“ a „Cizí vojsko u vsi …!“).
- **Víc útočníků v jednom boji** (Úloha A6 – groups.md, bod 30; Martin 6. 12. 2026: „Ano, každý může
  zaútočit na toho na oho chce. Nevím, proč by měl někdo dostat hlášku už bojují“) – boj dál patří
  výpravě, která ho otevřela; skupiny jiných výprav se k němu přidávají jako **hosté**
  (`JourneyFight.guests` – `FightGuest`: výprava, skupina, hráč, rod, ves, strana `side`, skupina boje
  `group` se záporným id):
  - útočník – `approach` vidí cíl v boji jiné výpravy (`PartyPresence.fight`) → `joinFight`: skupina
    zastaví a čeká (`JourneyParty.joining` – `FightSeat` na opačnou stranu, než stojí cíl; útok na
    útočníka = strana napadených), `attacks` vůči rodu cíle (válka jako otevření boje) a cíli
    `party-attacked`, není-li na té straně už někdo z jejího rodu (fakta i vlastní skupiny); čekání
    na týž boj nic neopakuje. `joining` mažou všechna místa, která mažou `attack`;
  - výprava boje – `admitGuests` v `battleStep` před taktem: skupina na mapě boje s `joining` na
    tento boj, která v něm ještě není, vstoupí na svou stranu – lidé hloučků z fakt silou
    `partyDefenders` ze stavu své domovské vsi (`MissingData`; zaniklá ves, nikdo zdravý – nic;
    jezdec na koni silou jezdce – `riders` z fakt, `riderHorse`, `mounted` na obou stranách; bod 25,
    Martin 6. 12. 2026: „Kdo se přidá do cizího boje, bojuje pěšky - to je blbost, když je to jezdec
    ne?“), bojovníci `j:<výprava>:<id osoby>`, útočníci s „útočit na vše“; padlý či raněný jezdec
    dostane ztráty `army-losses` jako pěšák – kůň v boji zvlášť nepadá, ani u útočníků výpravy; její
    výprava dostane `engaged` (`side: 'attack'` u útočníků) v tomto taktu. `dropStrays`
    hosty nevyhazuje (jen `a:`);
  - host – `engage` (`JourneyParty.engaged` se `side`) – stojí jako napadená skupina, útok
    a `joining` zmizí; konec boje (`releaseTarget` → `releaseParty`): cíl i každý host dostane
    `army-losses` za své bojovníky (`turnHome`, prohrála-li jeho strana) a `released` s místem jeho
    živého bojovníka nejblíž průměru; propuštěný host stojí a čeká (další cíl nehledá);
  - Stráž (`guard`) i `nextTarget` berou i skupiny, které už bojují; pohled – `presencesIn`
    (`fightSeat`, `joining`), `FightView.guests`, `ExpeditionVisitor.fight` i hráči, jehož lidé
    jsou v cizím boji hostem (strana hosta), a všem skupinám toho boje (`fightSides` v
    `journey-view.ts`) – scéna je nekreslí jako hloučky (`sceneJourneysOf`). Odmítnutí
    `in-battle` („Už bojují.“) zaniklo.
- **Testy A6** – `war/__tests__/journey-fight.test.ts` (přidání k útočníkům s válkou a upozorněním
  za nový rod, útok na útočníka – strana napadených, host s `engaged` a `released`, dva útočníci
  z různých výprav i host napadených přidaný uprostřed boje – ztráty a propuštění každému, host
  s jezdcem na koni na obou stranách, Stráž na skupinu v boji),
  `application/__tests__/party-presence.test.ts` (jezdci ve faktech hloučku),
  `application/__tests__/step-journeys-fight.test.ts` (druhý útočník jiného rodu
  ve workeru – válka, `engaged` se stranou, ztráty), `expedition-attack.test.ts` (cíl v boji
  projde); web `journey-scene.test.ts` (host vlastního boje se nekreslí).
- **Obránce řídí své lidi** (Úloha B6 – groups.md, bod 7; Martin 7. 12. 2026: „Obránce by měl řídit
  svoje lidi v boji stejně jako útočník a stejně jako je tomu v klasických realtimových strategiích,
  třeba v 0AD.“) – hráč napadené skupiny i hosta (obě strany) dává svým lidem v cizím boji rozkazy
  záměrem do výpravy, které boj patří:
  - aplikace – `commandParty` / `musterExpedition` (`expedition.ts`): člen skupiny s `engaged` je
    v `Picked.defenders` (ne v `chosen`), platí-li příkaz v boji (`defendOrderOf` – Jdi, Domů, Přes
    okraj; Útok na člověka `personId` skupiny jiné výpravy); `defendInFight` – po bojích `engaged`
    záměr `{ kind: 'defend', fightId, journeyId, people, order }` (`DefendOrder`) do výpravy boje
    za hráče, takt teď + `INTENT_LEAD_TICKS` za jejím bodem; zbytek výběru jde dál jako dřív
    (s lidmi ze vsi jednou v `musterExpedition`). Útok jde jako útočníkovi – cíl ověří `verifyAttack`
    z místa obránců (`defendOrderOf`; dohled, válka, ochrana – odmítnutí vrátí) a záměr nese ověřený
    cíl `{ kind: 'assault', target }` (`DefendLeave` – skupina s člověkem či bez, ves). Stráž, Osedlat,
    Sesednout a Pobít / Odvést / Nechat jdou jako ostatním členům do vlastní výpravy (boj neopouštějí);
    `engaged` („V boji.“) zůstal jen u útoku na zvíře lovu. Pohled ukáže napadenou skupinu řiditelnou
    (`controllable` – jen bez dezerce);
  - boj skončil dřív, než rozkaz přijal – Jdi, Domů, Přes okraj a Útok na jiný cíl než skupinu
    zapíše `defendInFight` i vlastní výpravě lidí (`order`, `attack` s `fight`): `orderAfterFight` ho zapojeným podrží v `engaged.then` a
    `release` provede po konci boje, ostatním platí hned. Bez toho lidé zůstali stát, ač hráč dostal
    potvrzení (16. 12. 2026); vyvede-li je z boje `released.left`, podržený rozkaz už neplatí;
  - krok – `stepJourney` cizí záměry dál zahodí, kromě `defend`; `applyCommand(…, byPlayer)` →
    `defendPeople` (`journey-parties.ts`): jen lidem výpravy `journeyId` v boji (`fighterPrefix` –
    cíl `d:`, host `j:<výprava>:`), jejíž hráč (`fightPlayer`) je hráč záměru; cizí lidé, neznámý či
    skončený boj, ležící – nic. Útok na člověka (`foeId` – útočník `a:`, cíl `d:`, host) na druhé
    straně – `commandFighter` `chosen` jako klik útočníka (`chooseFoe`; po jeho pádu `releaseChosen`
    – i obránce a host); `assault` na skupinu druhé strany téhož boje (`seatSide`) – na člověka ho
    napadne (`strikeFoe`), bez člověka bojují dál, na vlastní výpravu nic – jako `attackPeople`
    útočníka; Jdi, Domů, Přes okraj a Útok na jiný cíl – z boje odejdou hned jako útočníci
    (`leaveFights`): bojovníci `fled` a jejich výprava dostane v tomto taktu `released` s `left` (lidé
    a rozkaz, `at` – místo prvního z nich);
  - napadená výprava – `release` s `left` → `leaveFight`: ti lidé tvoří vlastní skupinu
    (`gatherParty`, bez `engaged`), stojí na `at` a dostanou rozkaz (`orderParty`), nebo cíl Útoku
    (`aimAt` – týž konec jako `attackPeople`); ostatní jsou v boji dál a pustí je až konec boje;
  - Stráž, Osedlat, Sesednout, Pobít / Odvést / Nechat – `chosenMembers(…, engagedToo)` vezme
    i napadenou skupinu (útočník je v boji dostane také – návrh Clauda: boj neopouštějí, platí jako
    útočníkovi; kůň bojovníka je stav boje);
  - útočník klikem napadne i hosta na straně obrany (`chooseFoe` s `foeId` – `j:<výprava>:<id>`;
    dřív jen cíl `d:`), aby pravé tlačítko na kohokoli z druhé strany platilo stejně oběma stranám;
  - web – výběr a rozkazy bojovníků ve scéně boje níž (Scéna boje – výběr bojovníků).
- **Testy B6** – `war/__tests__/journey-fight.test.ts` (Útok – `chosen`, vlastní strana a neznámý
  nic; Jdi sem – `fled` a `released.left`, konec boje pustí zbytek; propuštění jen některých – Domů
  hned domů, Jdi jinam, poslední – `engaged` zmizí; cizí `defend` zahozen – jiný hráč, majitel boje,
  výprava mimo boj, lidé útočníka, neznámý boj, cizí `order`; host na obou stranách; po kouscích =
  vcelku), `application/__tests__/expedition-attack.test.ts` (Jdi, Domů, Útok na člověka →
  `defend` do výpravy boje; Stráž, Sesednout a Útok bez člověka „V boji.“; s člověkem ze vsi); e2e
  `group-attack.spec.ts` (napadený vojvoda B Domů – rozkaz projde, nezůstane stát). Doplnění web
  (B6): `journey-fight.test.ts` (`assault` – člověk druhé strany, skupina bez člověka, vlastní
  výprava; Útok na ves – `released.left`; propuštění s Útokem; Stráž a Pobít napadené skupině;
  útočník na hosta obrany), `expedition-attack.test.ts` (`assault` s ověřeným cílem, bez války
  `not-at-war`, Stráž a Pobít do vlastní výpravy), `fight-roster.test.ts`.
- **Scéna boje – výběr bojovníků** (Úloha B6, web) – `fightRoster(owner, fight, playerId)`
  (`application/fight-roster.ts`): id bojovníka → `FighterSeat` (výprava, skupina, osoba; `villageId`
  jen u lidí hráče) – `FightView.roster`, `ExpeditionVisitor.fightRoster`. Web `sceneFightSeatsOf`
  (`lib/journey-view.ts`, `SceneFighterSeat` – `own`, ves mimo ves scény) → `setJourneyFight(war,
seats)` → `SceneWarView.setFight` → `ArmyRenderer.setFightSeats` (jen když scéna kreslí ten boj –
  tažení má přednost). `ArmyRenderer` drží stojící bojovníky z `battleFigures` (`FighterSpot`;
  `fight-pick.ts` – `pickFighter`, `fightersInRect`), kroužek výběru dostanou vybraní vlastní
  bojovníci (`selectJourneyMen`, žádný vertex buffer navíc). Klik: `SceneWarView.peopleHit` – vlastní
  bojovník jen sám (`VillageTarget.person.alone`, `nextSelection` bez `partyOf`), Shift / Ctrl přidá;
  Shift / Ctrl / Cmd + levé tažení (`LandscapeScene.boxSelects` – jen s vlastními bojovníky, lidmi
  výjezdů nebo zajatci ve scéně – `ArmyRenderer.hasOwnRiders`;
  kamera pak neposouvá – `leftDragPans(event)`) kreslí rámeček `fight-select-box` (DOM, `ScenePointer`)
  a přidá vlastní bojovníky v něm (`fightersIn` – lidé vsi prvního z nich; `people` v `nextSelection`,
  na cizí mapě i `foreignJourneySelection`). Obránci jednoho hloučku začnou boj v šiku kolem místa
  hloučku jako útočníci (`partyDefenders` – `rankSpot`), klik vybere konkrétního člověka.
  Pravé tlačítko a klik v režimu Útok: `journeyHit` vrátí bojovníka (`JourneyHit` s osobou, `atWar` –
  cizí na druhé straně než lidé hráče) → `attackTarget` → Útok jako na hlouček. Tytéž kroky útočník
  i obránce – žádná zvláštní obranná větev. Testy `fight-pick.test.ts`, `village-selection.test.ts`,
  `journey-scene.test.ts` (`sceneFightSeatsOf`); e2e `group-attack.spec.ts` (obránce klikne na svého
  muže v boji, kroužek, pravé tlačítko na útočníka – `defend` s `assault`, pak Domů).

## Jídlo skupiny (plán 2026-12-06-groups – Úloha B1 – `domain/war/journey-food.ts`)

Pravidla: groups.md – body 4, 10, 21–23 a Rozhodnutí plánu 16. Čísla `GROUP.foodDays` (10)
v `rules-war.ts`, denní potřeba `foodNeedOf` (`people.ts` – `FOOD_NEED_KG_PER_YEAR` podle věku, bez
dne narození dospělý), nosnost `WAR.carryKg.man`, dezerce `WAR.hungerDesertPerDay`.

- **Odchod** – `musterExpedition` (`carryOut`) pod zámkem vsi: `takeTravelFood(state, ids, den)`
  (mutuje) dá každému rekrutovi `travelFoodKg(bornDay, den)` z volného obilí (`freeGrainKg` –
  `refugees.ts`, bez osiva a zapečetěných jam; nestačí-li, každému stejný díl); rekrut nese
  `JourneyRecruit.foodKg` → `JourneyMember.foodKg` (`recruitMember`), ve vsi má `away.fed` –
  `foodNeedPerDay` ho doma nepočítá. Nepovede-li se výpravu založit (`release`), jídlo jde zpět.
- **Den na cestě** – `roadFoodDay(s, village, world, out)` z `homeDay`: `refillAtHome` (hloučky na
  mapě domovské vsi si doplní na `travelFoodKg` z volného obilí vsi téhož dne, ves dostane
  `journey-food` s kladným `kg` na další den), `refillOnRoad` (doplnění po cestě – níž), `eatOnRoad` (každý živý se zásobou sní denní
  potřebu; komu nestačila, je hladový), `hungerDeserters` (hladoví kromě vojvody; ne v dezertérské
  skupině, v boji – `fights[].parties`, `engaged`, `joining` – ani na lovu; los
  `deriveSeed(seed, 'hunger:<den>:<id osoby>')`) a `desert` (dezertéři hloučku v novém hloučku
  a nové skupině `deserter`, `turnHome`). Člen bez `foodKg` (výprava vyslaná dřív) jí doma.
- **Dezertéři** – `JourneyParty.deserter`: `chosenMembers` je pro příkazy hráče vynechá,
  `controllable` (`journey-view.ts`) je false; domů dojdou jako každý hlouček (`finishGroup`).
- **Návrat** – `finishGroup` volá `bringFoodHome`: zbytek jídla živých jde do vsi jako
  `journey-food` se záporným `kg` (`inbox.ts` – kladné `takeGrain`, záporné do `storesKg`).
- **Pohled** – `foodDaysLeft(members, den)` → `PartyView.foodDays` (celé dny, nejméně ze živých se
  zásobou; chybí – nikdo nenese); web `peopleDetails` → `foodDays` panelu skupiny (obilí s číslem
  v `GroupBody`).
- **Doplnění po cestě** (Úloha B1b – groups.md, bod 22 a Rozhodnutí plánu 16) – `refillOnRoad`:
  hloučky mimo domovskou mapu podle vsi na své mapě (`landscapeOf(cell).villageIds[0]`, domovská ves
  ne); jen u vsi, kde někomu jídlo chybí (`shortOf`), se čte rod vsi (`alarmOf`; null –
  `MissingData` s vsí) a smí-li výprava brát (`CampaignWorld.foodHouses` – vlastní rod, páni nahoru
  a vazalové dolů po stromu živých dohod – `foodHousesOf`; bez faktu nic), stav vsi téhož dne (`villageAt`; null – `MissingData`, zaniklá
  ves nic). Ves dá obilí nad pojistku `grainForTravelKg` (`vassalage/spare.ts` – `grainSpareKg`
  s `stewardOutlook` jako trh a dávky, nejvýš `freeGrainKg`); lidé všech hloučků výpravy u téže vsi
  se dělí společně (`refill` – nestačí-li, každému stejný díl). Ves dostane `journey-food` se
  `spare: true` na další den; `inbox.ts` vezme nejvýš `grainForTravelKg` v den použití – dvě výpravy
  v jedné vsi v jednom dni dohromady nevezmou víc, než ves má nad pojistkou (každá počítá ze stavu
  vsi ke konci předchozího dne; co by druhé ves nedala, lidé už nesou – rozdíl nejvýš jednoho
  doplnění). Cizí ves nic – jen rabováním (Úloha B4).
- **Testy** – `journey-food.test.ts` (odběr, den cesty, dezerce, doplnění doma, návrat, doplnění ve
  vsi rodu, pána a vazala, cizí ves, pojistka, vcelku = po kouscích), `journey-away.test.ts`
  (`fed`), `inbox.test.ts` (`journey-food`, dvě výpravy nad pojistku), `expedition.test.ts` (odběr
  plná a poloprázdná sýpka, pád `create`), `step-journeys-food.test.ts` (worker – ves pána s živou
  dohodou, ukončená dohoda).

## Obchod skupiny ve vsi (plán 2026-12-11-group-trade – Úloha 3 – `domain/war/journey-trade.ts`, `journey-trade-load.ts`)

Pravidla: groups.md – Obchod skupiny ve vsi (body 1–5) a Rozhodnutí plánu 1–12; ceny a nabídku dává
`quoteGroupTrade` (`village-trade.md` – Obchod skupiny – ceny). Jídlo zdarma po cestě (`refillOnRoad`)
zůstává beze změny, Obchod je nabídka navíc.

- **Příkaz** – `JourneyCommand` `{ kind: 'trade'; people?; hostId; give; wants; maxCoins }`
  (`give` – co skupina dává, `wants` – co chce dostat, `maxCoins` – nejvíc mincí rodu, které hráč
  viděl v ceně). `applyCommand` (`journey-parties.ts`) ho předá `tradeAtVillage(s, command,
chosenMembers(s, people), ctx, out)`; záměr se zapíše a provede nejbližší takt jako ostatní rozkazy,
  takže sdílí zámek výpravy a vcelku = po kouscích.
- **Kdo obchoduje** – stojící hlouček (`goal` null, ne uvnitř budovy ani na cestě dovnitř, skupina
  `out` bez `attack`, `engaged`, `joining`, lovu, práce s koňmi, `deserter`, `serviceOver`,
  `messenger`); zajatce a dezertéry `chosenMembers` vynechá, skupina s NPC velitelem (`npcLedRefusal`
  s druhem `trade`) neobchoduje. Vybraných lidí se ujmou všechny stojící hloučky na mapě prvního z nich
  (společná nosnost). Domovská ves je ves prvního člověka (`memberHomeId`). Nikdo nestojí – `busy`.
- **Ves a válka** – hostitel je `landscapeOf(cell).villageIds[0]` a musí být `command.hostId`
  (`no-host`); rod z `alarmOf` (null – `MissingData`), v `enemyHouses` je `war`. Stav hostitele
  `villageAt(hostId, s.day)` (zaniklá ves – `no-host`, ještě bez dne – `MissingData`).
- **Ověření a mince** – `quoteGroupTradeOffer(offerAfterTrades(s, hostId, host, s.day), { give, wants },
carriedForTrade)`; jeho důvody
  (`bad-order`, `nothing-offered`, `not-sold`, `not-bought`, `host-no-coins`) jdou do upozornění, dál
  `price` (`payCoins` > `maxCoins`), `no-room` (`purchaseFits`) a `no-coins`. Platí-li rod (`payCoins`),
  čerpá se z mincí vsí rodu (`CampaignWorld.houseVillagesOf(homeId)` – `null` čeká, chybí-li metoda,
  rod zná jen domovskou ves): napřed domovská ves, pak ostatní podle id, nejvýš `coinsAfterTrades`
  každá. Hostitel, je-li vsí rodu, sám sobě neplatí (jeho díl se z `group-trade-paid` vynechá a z mincí
  `group-trade` odečte). Platí-li ves (`receiveCoins`), dostane je domovská ves (`group-trade-earned`);
  je-li hostitelem, mince jen zůstanou (0).
- **Víc obchodů týž den** (CR 16. 12. 2026) – účinky jdou do vsí až další den, proto výprava vede
  `JourneyState.traded` (`JourneyTraded` `{ villageId, day, take, give, coins }`, den zápisu
  `max(s.day, lastDay) + 1` jako `taken` u Odvézt). `pendingTrade(s, villageId, village)` sečte
  zápisy, které ves ještě nemá (`day > lastDay`), spolu s `taken` (vzaté z budov a mince);
  `offerAfterTrades` ubere koupené z `sells`, prodané z `buys` a posune mince hostitele,
  `coinsAfterTrades` mince platící vsi. Další obchod výpravy (i jiné její skupiny) tak nekoupí tytéž
  zásoby ani neutratí tytéž mince; `forgetTraded` (krok dne vedle `forgetTaken`) zapomene staré
  zápisy. Náhled `groupTradeQuote` počítá týmiž funkcemi. Ořez při zápisu (`group-trade-apply.ts`)
  zbývá pro to, co ves mezitím spotřebovala sama.
- **Dvě výpravy u téže vsi týž den** – obchody cizí výpravy na téže mapě nesou její fakta
  (`PartyPresence.traded`, `presencesIn`); krok i náhled je přičtou přes `tradedByOthers`. Výprava,
  která mezitím z mapy odešla, ve faktech není – zbude ořez při zápisu.
- **Události** (`day` = `s.day + 1`, `ref` `journey:<id>:<takt>:<n>`; účinky na ves doplní Úloha 4):
  hostiteli `group-trade` `{ give, take, coins }`, vsím rodu `group-trade-paid` `{ coins }`, domovské
  vsi `group-trade-earned` `{ coins }`; hráči upozornění `group-traded` (`journeyId`, `hostId`, `give`,
  `wants`, `payCoins`, `receiveCoins`) nebo `group-trade-refused` (`journeyId`, `hostId`, `reason`).
  Odmítnutí nic nezmění.
- **Nosnost** (`journey-trade-load.ts`) – `carriedForTrade(s, groups)`: kořist (`lootFood` v podílu,
  který nesou hloučky – `lootKg` lidí a vozů děleno součtem skladby), náklad stáda (`JourneyHerd.goods`,
  jen zboží z `groupTradeGoods`, bez mincí a zlata) a jídlo na cestu (`foodKg` jako obilí).
  `roomForPurchase` = volné místo lidí (`roomOf`) a vozů (`CARTS.loadKg` bez jídla a kořisti) minus
  hmotnost zboží v `JourneyHerd.goods` (do `lootKg` se nezapisuje, jinak by ho hladoví snědli).
  `purchaseFits(s, groups, bought, sold)` – prodané uvolní tolik, kolik váží; zboží mimo kořist smí
  založit náklad jen hlouček, kterému stádo patří. `loadPurchase`: obilí napřed do `foodKg` lidí, zbytek
  obilí, jídlo, víno a vosk jako kořist (`loadGoods`), ostatní zboží do `JourneyHerd.goods`; nic napůl.
  `unloadGoods`: kořist (skladba a nosiči od vozů a posledního člověka), pak náklad, obilí naposled
  z `foodKg` (poslední člověk první).
- **Beze změny** – skupina bez příkazu `trade` se chová jako dřív; nová pole stavu žádná.

### Příkaz a náhled (plán 2026-12-11-group-trade – Úloha 5 – `application/expedition.ts`, `group-trade.ts`, `step-journeys.ts`)

- **Příkaz hráče** – `ExpeditionCommand` `{ kind: 'trade'; hostId; give; wants; maxCoins }` jde `commandParty`
  (jen lidem výpravy, noví lidé ze vsi neobchodují – `chooseFor`). `verifyTrade` ověří jen místo a tvar:
  `validTradeOrder` (`trade-bad` – jen zboží z `groupTradeGoods`, kladná konečná množství, aspoň jedna
  strana neprázdná, `maxCoins` ≥ 0) a `tradeSpot` (`group-trade.ts`): skupina v boji – `engaged`, nestojí
  (v pohybu, ve výpravě místní mřížky) nebo `hostId` není ves její mapy – `trade-not-here`, rod vsi ve válce
  s rodem výpravy – `at-war`; ves bez hráče (NPC rod) obchoduje. Cenu, mince rodu a nosnost rozhodne až
  krok výpravy (stav vsí jde ke dni); výsledek přijde upozorněním `group-traded` / `group-trade-refused`.
  Záměr nese očištěné tvary (`bodyOf`).
- **Náhled ceny** – `groupTradeQuote(deps, { playerId, villageId, people, hostId })` jen čte (žádný zápis ani
  zámek): ceny, nabídka a poptávka (`groupTradeOffer` – táž funkce jako krok, nad uloženým stavem hostitele ke dni
  `lastDay + 1`), `carried` (`carriedForTrade`), `coins` (součet mincí vsí hráče), `hostCoins`, `room`
  (`roomForPurchase`); odmítnutí `{ refused }` stejnými důvody jako `tradeSpot`.
- **Načtení vsí rodu** – `stepOne` čte sídla hráče (`StepJourneysDeps.settlements.listActive` + `listBySettlement`)
  **jen když kolo nese záměr `trade`** (`needsTrade`), a dá je kroku jako `CampaignWorld.houseVillagesOf`
  (`LoadingDeps.houseVillages` – každá ves hráče zná celý rod, neznámá jen sebe). Samotné vsi načte
  `computeWithLoads` na požádání (`MissingData`) jako ostatní. Bez portu `settlements` rod zná jen domovskou
  ves skupiny. Výprava bez příkazu Obchod nečte nic navíc. Worker ho předává v `apps/worker/src/main.ts`.

### Pohled skupiny (plán 2026-12-11-group-trade – Úloha 6 – `application/group-trade.ts`, `expedition-view.ts`, `journey-view.ts`)

- **`PartyView.trade`** – ves, kde smí skupina obchodovat: `{ home, villageId, name, houseId, carried, room }`
  (`PartyTradeView`; `home` = domovská ves výpravy, kam se web ptá na náhled; `carried` = `carriedForTrade`, `room` = `roomForPurchase` – web z nich pozná, co lze prodat a
  kolik se vejde). Chybí, když skupina nestojí (v pohybu, v budově či lese, s rozkazem, v boji – `standingForTrade`; hlouček, který došel na cíl, stojí i s ponechaným `goal`, když má `arrived`),
  nestojí na mapě vsi nebo pohled nedostal porty obchodu (`JourneyReadDeps.trade?: TradeSpotDeps`; bez nich je
  pohled beze změny). `PartyView.tradeWhy: 'at-war'` – skupina u vsi stojí, ale rod vsi je ve válce s rodem výpravy
  (tooltip tlačítka Obchod); jiné důvody (nestojí, boj) se neukazují – tlačítko se neukáže.
- **Táž kontrola jako příkaz** – `partyTradeView` vybere ves z mapy prvního stojícího hloučku skupiny a zeptá se
  `tradeSpot` (táž funkce jako `verifyTrade` a `groupTradeQuote`), takže tlačítko a příkaz nikdy nerozhodnou jinak.
  Pohled je jen čtení; `expeditionViewsFor` ho volá za každou skupinu výpravy.

### Web – Obchod skupiny (plán 2026-12-11-group-trade – Úloha 7 – `apps/web`)

- **Náhled ceny** – `groupTradeQuote` (server action `groupTradeQuoteAction` v `app/game/actions/journey.ts`,
  `lib/journey.ts` – `groupTradeQuoteForPlayer`; vstup `parseTradeQuoteInput`: `{ villageId, people, hostId }`
  bez dalších klíčů). Odmítnutí `refused` se převede na větu (`lib/group-trade-text.ts` – `tradeRefusalText`).
  Rozdíl v mincích v dialogu počítá `previewGroupTrade(view, order)` – táž funkce `quoteGroupTradeOffer` jako
  `quoteGroupTrade` kroku výpravy nad nabídkou, kterou server poslal, plus `no-coins` (rod má `view.coins`)
  a `no-room` (váha nákupu proti `room` a váze prodaného jako `purchaseFits`); komponenta nic nepočítá sama.
- **Pohled** – `expeditionViewsForPlayer` (`lib/journey.ts`) předává `JourneyReadDeps.trade` (`tradeDeps()` z portů
  výprav), takže `PartyView.trade` / `tradeWhy` chodí s pohledem.
- **Příkaz** – `parseCommand` v `lib/expedition-input.ts` přijme `{ kind: 'trade', hostId, give, wants, maxCoins }`
  přesně o pěti klíčích, zboží jen z `groupTradeGoods`, bez téhož zboží na obou stranách (`validTradeOrder`).
- **Upozornění a kronika** – `player-notices.ts` (`group-traded`: „Skupina obchodovala – prodala …, koupila …;
  rod zaplatil / dostal N mincí.“; `group-trade-refused`: „Skupina neobchodovala – <důvod>“), kronika
  (`groupTradeText`, hostitel „Skupina obchodovala – … ; ves dostala / zaplatila N mincí.“, domovská ves „Rod platil
  / dostal za obchod skupiny N mincí.“). Událost `group-trade` nenese jméno protistrany, kronika ho proto
  neukazuje.

## Vozy s jídlem (plán 2026-12-06-groups – Úloha B2 – `domain/war/journey-carts.ts`)

Pravidla: groups.md – body 4, 10, 26 a Rozhodnutí plánu 16 (Vozy). Čísla `CARTS.loadKg` (nosnost),
`DRAFT_OXEN` (voli vozu), `WAR.pace.herd` (tempo spřežení – voli jako stádo).

- **Stav** – `JourneyState.carts` (`JourneyCart` – `cartId` vozu domovské vsi, `kind`, hlouček
  `group`, obilí `foodKg`; chybí – žádný). Voli id nemají – vůz jich táhne `DRAFT_OXEN[kind]`. Ves
  má vůz pryč s `Cart.journeyId`: `cartsAway` ho vynechá z práce, prodeje, stěhování i útěku,
  `oxenAway` jeho voly (`oxenHome`, `oxenAtWork`, orba). Scéna vsi ho tak u ohrady nekreslí.
- **Vyslání** – `ExpeditionInput.carts` (id vozů vsi, `cartIds` – celá čísla bez duplicit, nejvýš
  50); `musterExpedition` (`carryOut`) je pod zámkem vsi pošle jen s rozkazem (`order`) a s lidmi ze
  vsi, po jejich jídle: `takeTravelCarts(state, ids, journeyId, den)` (mutuje) – vůz vsi, který není
  pryč, se spřežením doma (`oxenHome` ≥ `DRAFT_OXEN`), naloží obilí do `CARTS.loadKg` z volného obilí
  (`freeGrainKg` – ves dá, co má) a dostane `journeyId`; ostatní vypadnou. Naložené vozy
  (`JourneyCartLoad`) jdou do `newJourney` (`NewJourney.carts` – hlouček 0), nebo v záměru `order`
  (`carts` vedle `recruits`) – `joinAtHome` je přidá k hloučku nových lidí (`joinCarts`, vůz už ve
  výpravě se přeskočí). Výprava se nezaloží nebo mezitím skončila – `release` vrátí vozy
  i s obilím. Bez lidí ze vsi (jen členové výpravy) vůz nejede.
- **Jídlo** – `eatOnRoad`: každý napřed ze svého, co chybí, z vozů svého hloučku (`eatFromCarts`,
  v pořadí vozů); hladový je, komu nestačí ani vůz. Vůz se po cestě nedoplňuje. `foodDaysLeft(members,
den, carts)` počítá s vozy hloučků den po dni → `PartyView.foodDays`; `PartyView.carts` – vozy
  skupiny.
- **Tempo** – `paceOf` přidá voly vozů skupiny do `herd` (`cartOxen`) – skupina s vozem jde tempem
  stáda (`marchSpeed`, × `WAR.pace.herd`); po cestě rychleji podle mřížky (průsek × 1,5–1,7).
- **Kudy** – `moveGroups` dá hloučku s vozem mřížku `cartGridOf` (`gridForGroup`; `settleGoal`,
  `stepMover` a `planMoverLeg` berou `GridFn`, výchozí `gridOf`): mřížka mapy, v níž je neprůchodný
  i řidší okraj lesa – `forestInterior(…, 0)` (celý les; mez `limitM`, paměť po buňce a mezi) bez pasek
  vsi (`withoutClearings(…, 0)` – jen buňky paseky) – kromě průseků cest a mostů (`MARCH_ROAD`,
  `MARCH_BRIDGE`); paměť v `ctx.grids` (`cart:` + políčko a den). Cíl v lese se posune na nejbližší
  místo, kam vůz dojede (`settleGoal`). Paseky nejsou det-math – jen server; kurzor v prohlížeči
  ukazuje průchodnost pěších (návrh Clauda, Úloha B2b – mřížka vozu v prohlížeči by potřebovala
  paseky vsi v det-math; cíl, kam vůz nedojede, server posune a hlouček dojde na nejbližší místo).
- **Hloučky** – spojení (`mergeGroups`) vezme vozy s sebou (`moveCarts`); z hloučku, ze kterého odejde
  jen část, vůz zůstane zbytku (`gatherParty` – celý hlouček si nechá id i vůz); dezertuje-li celý
  hlouček, vůz jde s dezertéry domů (`desert`). Hlouček bez živých (`afterLosses`) – vozy výprava
  dál nevede (`dropLostCarts`), obilí propadne a ves je dostane zpět s koncem výpravy.
- **Návrat** – `finishGroup`: `cartsHome` vozy hloučku z výpravy odebere, obilí na nich jde s jídlem
  lidí do vsi (`bringFoodHome` – `cartKg`) a `away-ends` nese `cartIds`; ves (`returnCarts` v `inbox.ts`)
  smaže `journeyId` vozům `cartIds`, `away-ends` bez `personIds` (konec výpravy) všem vozům výpravy.
- **Web – výběr a rozkaz** (Úloha B2b) – `VillageTarget` `people` nese `carts` (vozy vsi scény):
  Shift / Ctrl + klik na vůz k vybraným lidem vsi scény vůz přidá, znovu ho ubere; Shift + klik na
  člověka k vybranému vozu udělá výběr lidí s vozem (`nextSelection` → `nextCartSelection`,
  `nextPeopleSelection`; `peopleTarget(ids, villageId, carts)` – s vozy je i jeden člověk `people`,
  bez lidí zbude vůz; `selectedPeopleCarts`). Lidé jiné vsi vůz nevezmou. Kroužek dostane první
  vybraný vůz (`draftSelectionFor` – celý vůz se spřežením). `presentTarget` vyřadí vůz,
  který ves doma nemá – `sceneCarts` (`village-view-crafts.ts`) vůz s `journeyId` vynechá (ohrada
  ho nekreslí) a vozu doma bez volů (`oxenHome` < `DRAFT_OXEN`) dá `SceneCart.unhitched`.
  `useExpeditionOrders` pošle `carts` výběru s každým příkazem (`commandExpedition({ villageId,
people, carts?, command })`); `parseExpeditionInput` – `carts` volitelné, 1–50 celých nezáporných
  čísel bez duplicit; use-case je použije jen s rozkazem a lidmi ze vsi.
- **Panel** – `SelectionDetails` `people.carts` (`peopleCarts` v `selection-details.ts`): vybrané
  vozy doma (`foodKg` null, `unhitched`) a vozy hloučků vybraných lidí (`PartyView.carts`, obilí
  zaokrouhlené na kg). `GroupBody` – `CartIcon` (`resources/cart.png`): venku s číslem obilí na voze,
  doma bez čísla, bez volů zašedlý; název vozu a důvod jen v `Tooltip` (test id
  `selection-people-cart-<id>`, `selection-people-cart-food-<id>`). Vůz bez spřežení server tiše
  vynechá – důvod je v popisku zašedlé ikony, ne u kurzoru (návrh Clauda).
- **Scéna** – `SceneJourney.carts` (`SceneJourneyCart` – `cartId`, `kind`, `foodKg`;
  `sceneJourneysOf` – vozy hloučku). `lib/scene/journey-carts.ts` – `JourneyCartTrails.plans(journeys,
riders)` (čisté): vůz jede po stopě středu nakreslených mužů hloučku (`riders` – `ArmyRenderer.journeyRiders`),
  jho `gap` za středem (poslední muž rozestavení + `CART_BEHIND_M` + `TEAM_AHEAD_M`, další vůz za zádí
  předchozího), korba za jhem po téže stopě (`cartRoute` s obloukem `CART_TURN_M`). Bod stopy po
  `TRAIL_STEP_M`, skok nad `TRAIL_JUMP_M` (jiná mapa) stopu založí znovu rovně za hloučkem, stopa se
  zkrátí po `TRAIL_MAX_POINTS`. Plány jsou `CartCaravan` (trasu `at` přepíše) bez id – klik vůz
  nevybere. `SceneWarView` je kreslí týmž `CartRenderer` jako vozy cest (`mapCartPlans`);
  `animateTravellerCarts` je zapisuje bez kamery (obal trasy pro ně neplatí) jen, když vůz jede,
  a jednou po zastavení. Náklad `goods` (prázdný vůz `empty`). E2e háček `journeyScene().carts` (jha).
- **Testy** – `journey-carts.test.ts` (naložení, spřežení, ves a `away-ends`, jídlo z vozu, prázdný
  vůz a dezerce, `foodDaysLeft`, tempo, návrat s obilím, rozdělení, vcelku = po kouscích, `cartGridOf`
  a hlouček s vozem u lesa), `expedition.test.ts` (vůz s lidmi ze vsi, záměr s vozem, pád `create`);
  web – `lib/scene/__tests__/journey-carts.test.ts` (vůz za hloučkem, stopa v zatáčce, skrytí a skok,
  dva vozy), `village-selection.test.ts`, `expedition-input.test.ts`, `selection-details.test.ts`,
  `journey-scene.test.ts`, `use-expedition-orders.behavior.test.tsx`; e2e `expeditions.spec.ts`
  „vůz s jídlem“.

## Útok skupiny na ves (plán 2026-12-06-groups – Úloha B4 – `domain/war/journey-raid.ts`)

- **Cíl** – `FightTarget` je `PartyTarget` (skupina jiné výpravy – fáze A) nebo `VillageTarget`
  (`kind: 'village'`, ves `villageId` na mapě `cell`, místo `pos` = branka dvorce jako cíl tažení –
  `villageStandingPlace`, rod `houseId`). Boje skupin (`JourneyFight.target`, `FightView.target`,
  `sameTarget`, `nextTarget`) mají jen `PartyTarget`.
- **Příkaz** (`application/expedition.ts` – `verifyRaid`) – `ExpeditionCommand` `attack` s cílem
  `{ villageId }`: ves stojí na mapě vůdce výběru (`mapOn` – `villageIds`), není to domovská ves
  výběru a její rod žije (`villages.find` → `settlements.find` → `houses.activeOf`), jinak
  `no-target`; rod ve válce vždy (pravé tlačítko), jinak jen s `force` (přepadení, chráněný rod
  `protected`); vlastní rod jen s `force` (groups.md, bod 15). Pobít / Odvést / Nechat byl příkaz
  `surrender` (`order` – `kill` / `lead` / `leave`) → `JourneyParty.surrendered`; od Úlohy 5 plánu
  2026-12-08-captives-forest-herds (groups.md, řádek 40) ho `applyCommand` zahodí – volbu mají jen
  starší body, které ji už nesou (Zajetí v nájezdu níž).
- **Přiblížení** (`approachVillage` – z `fightTick` pro skupinu s cílem ves mimo nájezd) – ves na
  mapě cíle už není – útok skončí (`stopRest`). Jinak hloučky jdou na `pos` (`sendGroup`); hlouček
  poslaný ke vsi, který na mapě cíle stojí (`arrived` – došel, nebo dál nemůže), začne nájezd
  (`openRaidAt`): `JourneyRaid` (`JourneyState.raids`) s lidmi skupiny (`people` – pořadí = číslo
  útočníka v boji), `plunder` (jídlo jen z domů – Kořist níž), útok rodu vsi (`attacks` – válka
  prvním útokem; vlastní rod válku nezačne). Útok na dům volá `approachVillage` s cílem
  `villageTargetOf` (ves a rod domu, místo = střed domu, jméno vsi `BuildingTarget.name`) – cíl
  skupiny zůstává dům (Útok skupiny na stavbu níž). Dům za hradbou bez průchodu: skupina zastaví
  u stěny (dál nemůže) a nájezd začne tam – šik boje stěnu nepřekročí (`rankSpot`, war.md – Tažení),
  útočník jde přes hradbu nejrychlejším postupem (žebřík z lesa, prolomení – war.md, Přechod hradby
  v boji); střelec s šípem dům napřed zapálí (war.md – Zápalné šípy na dům za hradbou). Test
  `journey-house-wall.test.ts` (sám u palisády s ochozem i bez něj – žebřík, čtyři – prolomení či
  žebřík, nikdo za hradbou bez přechodu; `rankSpot` u hradby), e2e `group-raid.spec.ts` („Útok na
  dům za palisádou s ochozem“ – vojvoda s jediným šípem dům zapálí a jde přes hradbu, výroba
  žebříku a práce průlomu se zkrátí).
- **Druhá skupina** (Úloha B4b – groups.md, bod 30) – jede-li už výprava nájezd na tutéž ves,
  skupina, která k ní dojde, se přidá (`joinRaid`): `raid.parties` + její živí lidé za dosavadní
  (`raid.people` – čísla v boji zůstanou), stojí bez čekání; válku už začal první útok. Do běžícího
  boje vstoupí v příštím taktu nájezdu (`admitAttackers` – war.md, Nájezd nad `RaidHost`); boj ještě
  neotevřený je vezme rovnou. Útočníci všech skupin jsou na jedné straně, konec nájezdu platí pro
  všechny (`finishRaid`). Skupiny jiných výprav se k nájezdu zatím nepřidávají (útok jiné výpravy na
  tutéž ves je její vlastní nájezd).
- **Hostitel** (`raidHostOf(s, raid, home)`) – `RaidHost` z výpravy: útočníci `raid.people` silou
  podle člověka (`fightStrength`, jezdec s koněm – `riderHorse`), `vigor` 1 (bez mrazu – bod 5),
  `forced` false; kdo nájezd nevede, je `deserted` (jiná skupina) či `fallen` (padl, ves ho nezná).
  Bez volby `surrendered` (nový bod) `captivesAsUnits` – zajetí jednotkami (Zajetí v nájezdu níž).
  Hloučky = hloučky skupin nájezdu (tytéž objekty), `assembly` = domov výpravy, velitel žádný
  (`NO_COMMANDER` – boj bez řízeného muže jako boj skupin), `liveCommand` true (volba ke vzdaným platí
  i pro muže rodu), `seed` = `deriveSeed(seed, 'raid:<id>')`.
- **Takt** (`raidStep`) – nikdo nájezd nevede (rozkaz skupiny vyvedl – `leaveFights` ji vyškrtne
  z `raid.parties`) → boj skončí ústupem (`leaveBattle`); jinak bojovníci, kteří už nevedou, odejdou
  (`dropStrays`) a `raidTick` (`raid.ts`, tentýž boj u vsi jako tažení – opevnění, brány,
  prolomení, vzdání). Ves dostane `raid-day` na každý den boje (`raidDays`), konec boje
  `reportRaid` s nosností skupiny (`capacityOf`). Ztráty útočníků jdou domů jako `journey-casualty`
  (`by: 'army'`; padlý muž rodu dostal `line-man-fell` od nájezdu). Konec (`finishRaid`):
  `takeSpoils`, skupiny bez útoku – zlomené domů (`turnHome`), jinak stojí a čekají; skupina s cílem
  dům po vyhraném boji (`outcome` `attackers`) cíl nechá s `BuildingTarget.raided` (útočníci drží
  ves – dům se plení a zapaluje).
- **Výprava rodu, který převzalo NPC** (population.md – Rod převezme NPC; plán
  2026-12-12-restart-npc, Úloha 3) – záměr `all-home` `{ playerId }` (z webu nejde, zapíše ho jen
  Začít znovu pod jménem hráče výpravy): `allHome` (`journey-parties.ts`) přepne `s.playerId` na NPC
  účet a každé skupině ve fázi `out` dá `turnHome` – ať ji vede hráč, zástupce, nebo NPC velitel;
  nájezd bez vedení příští takt skončí ústupem jako po rozkazu Domů, kořist, dobytek a zajatci jdou
  se skupinou, výprava doma skončí (`phase: 'done'`). Skupina už na cestě domů beze změny. Záměr platí
  jen od hráče výpravy (`intent.byPlayer === s.playerId`), druhý týž záměr už výprava nepřijme (patří
  NPC účtu). `stepJourney` bere hráče výpravy podle taktu (`accepted` s `current.playerId`) – po
  `all-home` platí v témže dopočtu jen záměry NPC účtu.
- **Jídlo jen z domů** (plán 2026-12-09-house-plunder – Úloha 4; groups.md, řádky 58–64) – nájezd
  `plunder` dá hostiteli `housesOnly` (`raidHostOf`): `raidLoot` bere ze zásob vsi jen zrno
  zapečetěných jam, které útočník našel (do nosnosti – jako dřív), luštěniny, maso a sýr ne; dobytek
  a zajatci jako dřív. Ostatní jídlo je v domech a bere se plením (Úloha 5). Na konci vyhraného boje
  `reportRaid` spočte zrno odnesené při útěku (`keptGrainKg` – les a nedobyté útočiště) a `raidStep`
  ho zapíše do `JourneyState.keptGrain[ves]` – zásoby domů se počítají bez něj. Starší nájezd bez
  `plunder` (bod uložený dřív) bere jídlo ze zásob vsi naráz jako dřív; tažení také.
- **Kořist** (`takeSpoils`) – jídlo lidem nájezdu v jeho pořadí do `WAR.carryKg.man` spolu s jejich
  jídlem (`JourneyMember.lootKg`), pak vozům hloučků nájezdu do `CARTS.loadKg` (`JourneyCart.lootKg`);
  skladba po druzích v `JourneyState.lootFood`. Dobytek (bez nosnosti) jsou kusy v hloučku prvního
  nosiče (`addAnimals`, ves kusů napadená ves – `animalHomes`; viz Dobytek po kusech), u staršího
  bodu odvedení a zajatci a zboží karavany (`JourneyState.herd` – `JourneyHerd`) jdou za hloučkem
  prvního nosiče; stádo zpomalí skupinu jako stádo tažení (`paceOf` – `headsIn`), jde s hloučkem při
  spojení a dezerci (`moveCarts`), hlouček bez živých ho předá prvnímu hloučku výpravy (`keepHerd`).
- **Jídlo z kořisti** (`eatOnRoad`) – napřed vlastní jídlo, pak vlastní kořist, pak vůz hloučku
  (obilí, pak kořist – `eatCartLoot`); snědená kořist zmenší `lootFood` poměrně (`spendLoot`). Vosk
  ze svíček vypleněného kostela (`LootFood.waxKg`; plán 2026-12-10-church-attack – Rozhodnutí plánu 10) váží v nosnosti, ale nejí se: člověk či vůz sní z kořisti jen díl jídla ve skladbě
  (`edibleLootKg`) a `spendLoot` vosk nechá.
- **Domů** (`lootHome` z `finishGroup`) – hlouček doma odevzdá kořist svých lidí a vozů (podíl
  `lootFood` podle kg, i vosk – `RaidLoot.waxKg`) a stádo staršího bodu, je-li s ním:
  `campaign-return` bez lidí (`back: []` – lidi vrací `away-ends`), s `loot`, `people`, `prisoners`
  a morem výpravy; kusy dobytka hloučku `herd-in` (`animalsHome`). Zajatci jsou pak ve vsi jako po
  tažení – výkupné beze změny (`application/prisoners.ts`, `negotiation/ransom.ts`).
- **Zajetí v nájezdu** (plán 2026-12-08-captives-forest-herds – Úloha 5; groups.md, řádky 39, 40
  a 43) – hostitel s `captivesAsUnits` (`RaidUnits` v `raid-host.ts`): vyhraje-li útočník,
  `raidResultOf` dá každého vzdaného (`yieldedOf` – vzdaní doma, za hradbou, v dobytém útočišti,
  i hosté z ochrany a muži uprchlíků) do `captured` – bez volby a bez losu 80 % u raněného muže
  rodu; `raid-result` nese `captured` bez `captorVillageId` (ves je jen nechá a počítá do kroniky –
  `captureMen`), `led` prázdné, kořist bez lidí. `reportRaid` (`takeUnits`) je zapíše do
  `RaidHost.taken` (`RaidTaken` – snímek osoby, místo a zdraví bojovníka, kdo nebojoval, stojí na
  `target.pos`); `raidStep` je předá `seizeTaken` (`journey-captives.ts`): `takeCaptives` ve vlastní
  stojící skupině, věznitel ves prvního hloučku nájezdu (`captorOf`), domov `captiveHomeOf` (majitel
  z varování, jinak `alarmOf`; místo = cíl nájezdu), ves dostane `captives-taken` (klíč
  `captivePrisonerKey` – `journey:<výprava>:<ves>:<osoba>`). Hosté z ochrany dostanou dál
  `guard-losses` s `captured` – `markCaptive` tam zajatce, kterého už zapsala `captives-taken`,
  nechá. Útočníci, kteří se vzdali obráncům (`yieldedTo` `defend`), přejdou k hráči napadené vsi
  hned v taktu vzdání, ne až na konci nájezdu – jinak by je hráč mezitím odvedl rozkazem z boje
  (návrh Clauda; `yieldRaiders` – `raidOwner`, nikdo – zůstanou; jen kdo nájezd na začátku taktu
  vedl, takže předaný podruhé nepřejde): předání `yield:<výprava>:raid:<nájezd>:<takt>`
  (`giveCaptives` – společné s bojem skupin, věznitel napadená ves, vlastní jídlo s sebou), jejich
  vsi `captives-taken`; u sebe zmizí i s kořistí (`dropLoot` – celá skladba `lootFood` poměrně,
  i vosk).
  Starší bod s volbou `surrendered` jde po staru (odvedení a zajatci do `herd`, domů
  v `campaign-return`).
- **Bariéra vsí** – adaptér `village-holds` drží cílové vsi nájezdů (`state->'raids'`) jako domov
  výpravy; `abandonFights` nájezdy výpravy bez domova zahodí.
- **Web** (Úloha B4b) – cíl: na cizí mapě (scéna `ForeignJourneyScene`) klik na stavbu, člověka nebo
  dobytek vsi mapy (`villageAttackTarget` v `lib/scene/journey-orders.ts` nad
  `LandscapeScene.villageTargetAt` – co by vybral levý klik; druhy `VILLAGE_KINDS`) – pravé tlačítko
  jen za války s jejím rodem, tlačítko Útok na kteroukoli (`useExpeditionOrders` – `targetAt`,
  kurzor Útoku nad ní jako nad skupinou ve válce). Ves mapy a válku nese odpověď
  `GET /api/journey?map=` (i `&trails`) – `ForeignMap.village` z use-casu `foreignMapVillage`
  (`application/neighbour-trails.ts`: rod vsi `alarmOwners.ownerOf`, války rodu hráče) →
  `bindForeign({ …, village })`. Vstup server action (`lib/expedition-input.ts` – `parseAttack`)
  bere cíl `{ villageId }`; příkaz `surrender` už nebere (Pobít / Odvést / Nechat zrušeno – groups.md,
  řádek 39; Úloha 6 plánu 2026-12-08-captives-forest-herds – vzdaný je zajatec, jednotka věznitele;
  use-case ho dál přijme, jádro ho od Úlohy 5 v novém bodu zahodí). Důvod odmítnutí serveru
  u kurzoru jako u Útoku na skupinu. Panel: `PartyView.raid` (`PartyRaidView` – cíl `target`, volba
  `surrendered` starších bodů, kořist `foodKg` lidí a vozů, `livestock` a `led` ze stáda za hloučkem
  skupiny) → `ExpeditionPersonState.raid` → `expeditionButtons` `loot` (součet za skupiny);
  `ExpeditionButtons` – kořist ikonami s čísly (`expedition-loot-food` / `-livestock` / `-led`, slova
  jen v popisku) – v panelu skupiny ve vsi i v rohu cizí mapy. Zajatce nájezdu ukazuje scéna jako
  jednotky (Zajatec jako jednotka – Web).
- **Nájezd ve scéně** (Úloha B4c) – pohled `ExpeditionView.raids` (`RaidView` – `id`, `cell`,
  `villageId`, `parties`, `battle`): běžící boje nájezdů výpravy, boj pro scénu
  `warSceneBattleOf(battle, day, 'attack', forts)` s opevněním napadené vsi (`raidForts` –
  `JourneyReadDeps.villages` a `cells`, `battleForts` jako `defenderOf` boje tažení; bez nich boj
  bez hradeb), rozhodnutý boj a nájezd bez boje nic. Web: `sceneFightOf` vrátí i boj nájezdu na mapě
  (`fightWarOf` – hradby z `battle.walls`) a `sceneJourneysOf` vynechá skupiny nájezdu (kreslí je
  boj, obránce také). Stádo: `ExpeditionView.herd` (`HerdView` – hlouček `group`, kusy `livestock`,
  odvedení se zajatci `led`) → `SceneJourney.herd` hloučku → `journeyHerdFigures`
  (`journey-riders.ts`, `ArmyRenderer`): odvedení těsně za hloučkem (střídavě žena a muž – návrh
  Clauda, pohled nese jen počet), dobytek za nimi jako stádo tažení (`drivenHerd`, krávy), nejvýš 24
  a 24; jdou a stojí s hloučkem. Dohled boje nájezdu je celý (`seesAll` jako boj skupin – návrh
  Clauda); obránce boj nájezdu ve své vsi vidí z `warSceneFor` (Úloha B5 – war.md, Varování před skupinou
  výpravy). Útočníci nájezdu na ves hráče se obránci nekreslí dvakrát: dokud boj nájezdu běží,
  `fightSides` (`journey-view.ts`) vrátí i nájezd na jeho ves na mapě (klíč `<výprava>:raid:<nájezd>`,
  strana obránce) a hosté těch skupin nesou `fight` – web je jako u boje skupin skrývá a kreslí je jen
  boj nájezdu (`campaignWar ?? fightWar` ve scéně je jeden); po konci boje a po odchodu jako dosud.
- **Řízení mužů v nájezdu** (groups.md – Doplnění při Úloze B6; Martin 7. 12. 2026: „Obránce by
  měl řídit svoje lidi v boji stejně jako útočník…“) – útočník: `attackPeople` (`journey-parties.ts`)
  s cílem ves – lidé, jejichž skupina vede nájezd na tu ves (`raid.parties`), z něj neodejdou;
  s `VillageTarget.personId` je jejich bojovníci `a:<pořadí v raid.people>` napadnou (`strikeFoe` na
  `d:<id>`), bez něj nic. Obránce: příkaz `{ kind: 'defend-raid', raidId, villageId, people, order }`
  (`RaidDefendOrder`) jde z `journey.ts` (jako `alarm`, mimo `applyCommand`) do `defendRaid`
  (`journey-raid.ts`): majitel vsi (`raidOwner` – varování výpravy, jinak `alarmOf`, nenačtený –
  `MissingData`), ne hráč výpravy, jen bojovníci `d:<id>` na nohou; `attack` – `strikeFoe` na
  `a:<pořadí>`, `go` – `controlled` a `commandFighter` `goal` (z boje neodchází, po dojití stojí
  řízený – `controlledPlan`), `home` – řízení zmizí (postoj vsi). `raidStep` bez NPC velitele volá
  před `raidTick` `releaseStruck` (řízený s padlým či uteklým cílem bojuje zase sám; `goal` bez
  cíle zůstane). Aplikace: `raid-defense.ts` – `raidDefenders` (výpravy `activeAlarming` vsi
  hráče, běžící boj nájezdu na ni, vybraní s bojovníkem `d:<id>` na nohou; ExpeditionDeps
  `journeys.activeAlarming` volitelné – správce bez něj) a `defendRaid` (Jdi na mapě nájezdu,
  do dvorce – `manorArea` – Domů, Domů, Útok na člověka výpravy nájezdu; jinak `engaged`) –
  `commandParty` a `musterExpedition` je volají před výběrem (se zbytkem ze vsi zapíše jen
  `musterExpedition`); `verifyAttack` předá `personId` cíli ves. Pohled: `raidRoster`
  (`fight-roster.ts` – `a:` osoba a skupina, `d:` `raidVillageId`) v `RaidView.roster` (útočník)
  a `WarSceneView.roster` (obránce – `warSceneFor`, jen s bojem). Web: `fightSeatsOf`
  (`lib/journey-view.ts`) → `setJourneyFight` (útočník, cizí mapa) či `setWar(war, seats)`
  (obránce – `use-war-watch.ts`, `SceneWarView.set`; `shownSeats` – bojovníci války vsi, jinak boje
  skupin); `JourneyHit.raidVillageId` → `attackTarget` `{ villageId, personId }`; vstup
  `parseAttack` bere `personId` u vsi; lidé vsi v boji nájezdu na ni (`WarWatch.raidFighters`) –
  Jdi bez důvodu výjezdu ze vsi (`useExpeditionOrders` – žena, dítě; rozhodne server). Testy
  `journey-raid-control.test.ts`,
  `expedition-attack.test.ts` (Útok na vesničana, obránce `defend-raid`, dvorec = Domů),
  `fight-roster.test.ts` (`raidRoster`), web `journey-scene.test.ts`, `journey-orders.test.ts`,
  `expedition-input.test.ts`; e2e `group-raid.spec.ts` („Řízení mužů v nájezdu“).
- **Testy** – `domain/war/__tests__/journey-raid.test.ts` (nájezd – vzdaní zajatci výpravy
  a `captives-taken`, příkaz Pobít zahozen, starší bod s Pobít / Nechat / Odvést po staru, vzdaný
  útočník předáním hráči napadené vsi, kořist lidí a vozu, raid-day, jídlo z kořisti, návrat kořisti, vcelku = po kouscích, `raidHostOf`, druhá
  skupina naráz i za boje), `application/__tests__/expedition-view.test.ts` (`PartyView.raid`),
  `foreign-map-village.test.ts`, web `journey-orders.test.ts` (`villageAttackTarget`),
  `expedition-input.test.ts` (Útok na ves, `surrender` neplatný),
  `ExpeditionButtons.behavior.test.tsx` (kořist, tlačítka Pobít / Odvést / Nechat nejsou),
  `expedition-view.test.ts`
  (`raids` s hradbami, `herd`), `journey-scene.test.ts` (boj nájezdu, stádo u hloučku),
  `journey-riders.test.ts` (`journeyHerdFigures`), e2e
  `e2e/group-raid.spec.ts` (projekt `worker`: Útok a klik na dům cizí vsi, tlačítka Pobít / Odvést
  / Nechat nejsou, válka, kořist z plenění domu v panelu, Domů a návrat; na dům se kliká jen, dokud
  záměr Útoku na dům neodešel – další klik před otevřením nájezdu může trefit vesničana na útěku
  a Útok na ves dům neplení, kořist jídla pak není (9. 12. 2026 v celkové kontrole); `placeJourney`
  a `placeReturning` zapisují bod za běhu workeru jen podmíněně – `tick` řádku stejný jako při
  čtení; uložil-li worker bod mezi čtením a zápisem testu, zápis se vzdá a poll zkusí znovu – jinak by takt stavu nesouhlasil s taktem řádku a každé další
  uložení by bylo `stale` (8. 12. 2026 jednou z dvou běhů, pod zátěží i Řízení mužů v nájezdu);
  zápis při zastaveném workeru s taktem o jeden dál – `placeStopped` v `bridge-attack.spec.ts`),
  `application/__tests__/expedition-attack.test.ts` (Útok na ves, Pobít / Odvést / Nechat),
  `packages/db` `village-holds.db.test.ts` (cílová ves nájezdu).

## Útok skupiny na most (bridges.md – Zničení ve válce – `domain/war/journey-bridge.ts`)

Martin 8. 12. 2026: „U mostu ať přesekají pilíře - i řeka se svažuje do hloubky a proudu
postupně“ – nahrazuje dřívější rozkaz tažení „Zapálit most“. Čísla v bridges.md – Čísla.

- **Cíl** – `FightTarget` je i `BridgeTarget` (`kind: 'bridge'`, ves `villageId`, most `bridgeId`,
  rod `houseId`, mapa `cell`, místo u pilíře `pos`).
- **Příkaz** (`application/expedition.ts` – `verifyBridge`) – `ExpeditionCommand` `attack` s cílem
  `{ villageId, bridgeId }`: most stojí v den výběru (`marchBridgesOf` ve stavu vsi), jinak
  `no-target`; kamenný – `no-target` s textem „Kamenný most zničit nejde.“ (`ExpeditionRefused.text`;
  groups.md, řádek 57);
  ves a rod podle Útoku na ves (`verifyRaid` – na mapě vůdce výběru, ne domovská ves výběru, rod ve
  válce vždy, jinak jen tlačítkem Útok – přepadení, chráněný `protected`; vlastní rod jen tlačítkem).
  Místo `pos` = konec mostu bližší k vůdci výběru (`bridgeCutSpot` – konec je první suchý bod břehu
  z `bridgeSpanAt`, pilíř stojí hned vedle v mělké vodě; návrh Clauda). Válku rozkaz nezakládá.
  `attackPeople` (`journey-parties.ts`) – všichni vybraní jdou sekat.
- **Vlastní most** (Martin 11. 12. 2026: „Obránce může zadat útok na most kdykoli, stejně jako
  útočník“; bridges.md – Rozhodnutí 16) – ves rodu výpravy na mapě vůdce (i domovská, `ownBridgeHouse`
  v `verifyBridge`) jde bez války a bez tlačítka Útok; `houseId` cíle je vlastní rod, `cutManHours`,
  průběh, `bridge-cut` a „Kamenný most zničit nejde.“ stejné; válku nezaloží. Ves vlastního mostu
  nevaruje (`threatContext` v `journey-alarm.ts`) a správce ho nebrání proti vlastním sekáčům
  (`decideBridge` – ves hráče výpravy). Klient: scéna vlastní vsi nabízí most jako cíl Útoku
  (`bridgeVillageId` v `use-expedition-orders.ts`).
- **Přiblížení a sekání** (`approachBridge` z `fightTick` pro skupinu s cílem most mimo boj) – ves
  z mapy zmizela, most nestojí (`marchBridgesOf` ze stavu vsi v den výpravy, nenačtená ves –
  `MissingData`), je kamenný, nebo ho výprava už přesekala (`fell`) – `endAttack`. Hloučky mimo
  `WAR.bridge.reachM` od místa jdou k němu (`sendGroup`); stojí-li všechny v cíli mimo dosah
  (k pilíři se nedá dojít) – `endAttack`. Muži hloučků v dosahu (živí, nezranění) odvedou za takt
  muži × `hoursPerTick`; práce celkem `WOODEN_BRIDGE.cutManHours`.
- **Stav** – `JourneyState.bridgeCuts` (`JourneyBridgeCut` – ves, most, odvedené člověkohodiny
  `done`, `fell`): rozdělaná práce zůstane, když skupina odejde rozkazem nebo ji napadnou; jiná
  skupina výpravy na ni naváže. První sekání = útok na rod vsi (`TickOut.attacks` – válka prvním
  útokem přes `deliverFightOutbox` jako nájezd; vlastní rod válku nezačne).
- **Kdo je v boji, neseká** – napadená skupina útok ztratí (`engage`), skupina v boji výpravy
  (`inBattle`, nájezd, přepadení karavany) přiblížení nedostane.
- **Pád** – hotovo → `fell`, ves mostu dostane `bridge-cut` (`journeyId`, `bridgeId`) na následující
  den (jako výsledek nájezdu), útok skončí (skupina stojí u pilíře). Ves (`inbox.ts` → `cutBridge`
  v `village/bridges/bridge.ts`): stojící dřevěný most dostane `goneDay` a `gone: 'cut'`,
  rozestavěné stržení zmizí, kronika `bridge-lost` s `cause: 'cut'`; kamenný, zaniklý či neznámý
  most nic (doručení podruhé nic). Mřížka pochodu mapy pak most nemá – přes vodu jen brodem.
- **Varování** – ves, jejíž most skupina seká, ji spatří vždy jako napadenou ves (`threatContext`
  v `journey-alarm.ts` – i bez války; postoj, posel, útěk).
- **Obrana** – hráč u hry brání most vlastní skupinou (Útok na skupinu u pilíře – boj skupin); bez
  hráče rozhodne správce (`decideBridges` – groups.md, řádky 36–38): most s hodnotou brání, mají-li
  ozbrojení muži vsi doma aspoň 1,5× sílu sekáčů – pošle je jako skupinu hráče vsi; jinak most nechá
  padnout. Obrana mostu správcem.
- **Hodnota mostu** (`domain/war/bridge-value.ts`; groups.md, řádek 37 a Obrana mostu – rozhodnutí
  plánu 2 a 3) – `bridgeValue` nad mřížkou pochodu mapy vsi, v níž most stojí. `escape`: trasa od
  branky dvorce (`gate`) k okraji mapy ve směru hradiště (`marchPathToEdge`, směr ze znamének
  `hillfortToward − cell` jako `leaveMapTicks`) nebo k nejbližšímu dosažitelnému hustému lesu
  (`nearestReachableForest`, `marchPath`) vede přes most; ves s vlastním útočištěm (`ownRefuge`)
  false. `reinforcements`: aspoň jedny posily (`ReinforcementOrigin` v `war-types.ts`) – bez
  `pos` trasa od branky k okraji ve směru prvního kroku `refugeRoute(cell, origin.cell)`, s `pos`
  (skupina už na mapě vsi) trasa od jejího místa k brance; políčko vsi bez `pos` false. Trasa
  k okraji téhož směru se hledá jednou. Ves bez dvorce (`gate` null) – obojí false; nedosažitelný
  cíl (trasa null) false. `routeCrossesBridge` – úseky trasy po buňkách (`supercover`) narazí na
  řez uprostřed mostu (`bridgeCut` – úsečka kolmá k ose přes šířku mostovky a buňku navíc na každou
  stranu): trasa z břehu na břeh po pásu mostovky řezem projít musí, cesta podél břehu kolem konce
  mostu (buňky pásu na suchém břehu) ho mine – jinak by most dostal hodnotu, přes který nikdo nejde
  (návrh Clauda; plán chtěl kteroukoli buňku pásu). Volá ji rozhodnutí správce (`decideBridges` –
  Obrana mostu správcem). Testy `bridge-value.test.ts`.
- **Testy** – `domain/war/__tests__/journey-bridge.test.ts` (místo u pilíře, sekání a pád jednou,
  válka jednou, délka práce v taktech, kamenný a zaniklý most, napadená skupina neseká, po kouscích
  = vcelku, `cutBridge`, pohled `bridgeCutAt`), `application/__tests__/expedition-bridge.test.ts`
  (záměr s místem u bližšího konce, válka / tlačítko Útok, kamenný most s textem, zaniklý, neznámý
  a domovský most); web `expedition-input.test.ts`, `journey-orders.test.ts`, `journey-riders.test.ts`
  (sekání), `journey-scene.test.ts`, `journey-scene-view.test.ts`, `village-notices.test.ts`,
  `village-view-chronicle-raid.test.ts`.
- **Web** – tlačítko Útok a klik na mostovku (`bridgeAttackTarget` v `scene/journey-orders.ts` –
  pick `villageTargetAt` → `{ kind: 'bridge' }`; jen tlačítkem Útok, pravé tlačítko na most zůstává
  „Jdi sem“ – přes most se chodí, návrh Clauda): na cizí mapě most vsi mapy, na mapě vsi scény jen
  lidem jiné vsi (`use-expedition-orders.ts`, `targetAt`). Vstup `parseAttack`
  (`lib/expedition-input.ts`) – `{ villageId, bridgeId }`, nic navíc. Odmítnutí serveru u kurzoru
  (`ExpeditionRefused.text` – „Kamenný most zničit nejde.“).
- **Most na cizí mapě** – znalost rodu nese mosty (`SeenBridge` v `domain/war/seen.ts`, klíč
  `bridge:<id>`, v dohledu kteréhokoli konce; zaniklý s `gone` – zbytky pilot); `seenVillageOf`
  (`lib/journey-scene-view.ts`) je dá do `SceneVillage.bridges` jako `sceneBridges` vlastní vsi.
- **Sekání ve scéně** – pohled hloučku `cutting` (`bridgeCutAt` v `journey-bridge.ts`: cíl most,
  hlouček do `WAR.bridge.reachM` od pilíře, most nepadl) v `PartyView.groups` i
  `ExpeditionVisitor.groups` (obránce vidí, jak mu sekají most) → `SceneJourney.cutting`
  (`sceneJourneysOf`); směr mostu doplní `withCutAxes` z mostů vsi scény (`LandscapeScene.setJourneys`).
  `journeyFormation` → `cutFormation` (`scene/journey-riders.ts`): první řada `CUT_FRONT_MEN` na
  břehu za koncem mostu čelem přes vodu seká (`RiderPose.work` – klip `fell`, cestou `walk-axe`;
  jezdec sesedl, kůň vedle), ostatní a ranění čekají v řadách za nimi. Přeseknutý most kreslí scéna
  jako zbytky pilot (`bridgeRemains`).
- **Upozornění vsi mostu** – kronika `bridge-lost` s `cause: 'cut'` (`VillageView.chronicle[].cause`)
  → upozornění `bridge-cut` „Nepřítel přesekal most“ (`village-notices.ts`), text kroniky
  „Nepřítel přesekal pilíře dřevěného mostu.“ (`bridgeLostText`).
- **E2e** – `apps/web/e2e/bridge-attack.spec.ts` (projekt worker): skupina u cizího dřevěného mostu,
  Útok klikem na most, sekáč s klipem sekery, práce zrychlená zápisem do bodu jen při zastaveném
  workeru; most padne – událost `bridge-cut` ve schránce vsi B (na další herní den, v e2e za hodiny)
  test při zastaveném workeru přesune na mez vsi (`throughDay` výpravy) a ten den ves dopočte znovu
  (ves B `gone: 'cut'`,
  kronika `bridge-lost`, válka; upozornění jen unit test – den události je po přesunu týž jako
  předchozí pohled hry), A ho vidí jako zbytky. Pomocníci mapy s řekou a místa mostu
  `e2e/bridge-helpers.ts`.

## Útok skupiny na stavbu (groups.md – Rozhodnutí Martina 31–35 – `domain/war/journey-burn.ts`)

Martin 8. 12. 2026: útok jde na každou stavbu; doškovou střechu muži zapálí, nic nenosí; zapálení
je týž požár jako náhodný. Martin 9. 12. 2026: všechna obydlí mají zatím došky, i srub a roubený
dvorec (šindel přijde později), a muž je zapálí hned, jak k nim dojde – žádná doba práce. Zatím
dřevěná obydlí – i dílna a dvorec (`Dwelling`); ohrady, ploty, palisáda a kamenné stavby ne
(groups.md – Doplnění při 31–35).

- **Cíl** – `FightTarget` je i `BuildingTarget` (`kind: 'building'`, ves `villageId` a její jméno
  `name`, obydlí `dwellingId`, rod `houseId`, mapa `cell`, střed stavby `pos`; `raided` – nájezd na
  ves domu skupina vyhrála).
- **Co Útok dělá – `mode`** (plán Dobývání budov – Úloha 3; building-capture.md – Útok = probít se
  dovnitř): `BuildingTarget.mode` – `enter` (Útok bez Ctrl): po vyhraném nájezdu muži dojdou ke
  dveřím (`WAR.burn.reachM`), nic nenaloží ani nezapálí a útok skončí; dům, ke kterému se nedá dojít
  (`houseReachable`), útok skončí bez události; `burn` (Útok s Ctrl): muž u domu ho zapálí bez
  plenění (`building-fire.left` = `burnLeft` – zásoby domu s osivem minus už vzaté,
  `goneFromBuilding` v `building-access.ts`), dům za vodou zapálí střelci zápalnými šípy jako dřív;
  chybí (starší bod) – vyplení a zapálí jako dřív (odstavec Krok níž). Jsou-li v obydlí lidé jiné
  výpravy, viz Boj u dveří obydlí níž. Cíl s `enter` nestřílí ani
  v boji o ves (`fireInBattle`) a pohled (`buildingBurnAt`) mu pochodeň nekreslí. `building-fire.left` nese jídlo domu
  (`HouseStock`), nové volitelné `burned` (`BuildingGoods`, `burnedEquipment` →
  `equipmentAtHand`) ostatní vybavení bez už vzatého – výrobky a suroviny dílny, mince a zbroj
  dvorce; ves o ně při požáru přijde stejnou cestou jako u `building-taken`
  (`igniteWithEquipment` v `inbox.ts`). Starší zpráva bez `burned` – shoří jen jídlo.
- **Příkaz** (`application/expedition.ts` – `verifyBuilding`) – `ExpeditionCommand` `attack`
  s cílem `{ villageId, dwellingId, burn? }`: obydlí stojí ve stavu vsi, jinak `no-target`; ves a rod
  podle Útoku na ves (`verifyRaid` – za války i pravým tlačítkem, v míru tlačítkem Útok; groups.md,
  řádek 58). Válku začne nájezd. Bez `burn` je cíl `mode: 'enter'` a dům, ke kterému vůdce nedojde,
  se odmítne důvodem `DOOR_UNREACHABLE` („Ke dveřím se nedá dojít.“); s `burn` je `mode: 'burn'`
  a platí dřívější pravidla šípů („Dům je za vodou a nikdo nemá luk.“).
- **Krok** (`approachBuilding` z `fightTick`, jen skupina mimo boj a mimo nájezd) – **napřed
  nájezd** (groups.md, řádek 58 – nájezd na ves a útok na dům je totéž; plán 2026-12-09-house-plunder
  – Úloha 4): dokud cíl nemá `raided`, jde skupina nájezdem na ves domu (`approachVillage` nad
  `villageTargetOf` – přiblížení k domu, nový nájezd `openRaidAt`, nebo přidání k běžícímu
  `joinRaid`); v nájezdu bojuje, po vyhraném boji cíl dům zůstane s `raided` (`finishRaid`), po
  prohraném jde domů. Pak společné přiblížení s mostem (`journey-site.ts` – `menAtSite`, `atSite`):
  hloučky jdou ke stavbě; je-li do `WAR.burn.reachM` od středu aspoň jeden muž živý a nezraněný
  (po nájezdu ne zajatec a skupina nebojuje – `engaged`), v tomtéž taktu dům vyplení (Plenění domu
  níž) a zapálí (`light`) – žádná doba práce. Hlouček, který došel pohybem taktu, plení a zapálí
  v příštím taktu (útoky jdou před pohybem). Zapálení =
  záznam v `JourneyState.burns` (`JourneyBurn` – `litDay`) a `building-fire` vsi na následující den
  s `left` – co v domě zůstalo (útok rodu vsi už nepočítá – válku začal nájezd); útok skončí. Stavba, která nestojí, nebo už
  zapálená – útok skončí. Starší bod může nést rozdělanou práci zapálení (bez `litDay`, s prací
  a slámou ze stohu z doby do 9. 12. 2026): první muž u stavby ji zapálí bez nájezdu a bez plenění
  (`building-fire` bez `left` – požár podle obyvatel), práce a sláma se nepoužijí, válka se znovu
  nepočítá.
- **Plenění domu** (plán 2026-12-09-house-plunder – Úloha 5 – `journey-plunder.ts`; groups.md,
  řádky 61–64; Martin 9. 12. 2026: „Podle mě se tím vynášením z domu moc zabýváš a zbytečně za tím
  hledáš nějakou složitou logiku“ a „Ať nedělají hromadu před domem, ale pokud mají vozy s místem, ať
  to nosí rovnou na vozy a 25kg ať si každý nechá u sebe. Co nepoberou, nechají v domě.“) – žádné
  nošení po cestách, hromada ani doba práce; chození dovnitř a ven bude jen animace scény.
  `plunderHouse` v taktu, kdy muž po nájezdu stojí u domu: zásoby domu `houseStock` (ke dni
  výpravy, bez zrna odneseného při útěku – `JourneyState.keptGrain`; k naložení i bez osiva
  `withoutSeed`; bez toho, co výprava z domu týž den vzala Odvézt a ves to ještě nezapsala –
  `goneFromBuilding`, jako `burnLeft`) naloží lidé hloučků u domu (`plunderersIn` – živí, nezranění, ne zajatci) a vozy
  těch hloučků – `loadFood` jako kořist nájezdu (`takeSpoils`): každý do `roomOf` (`WAR.carryKg.man`
  bez jídla a kořisti, kterou nese) u sebe, zbytek na vozy do `CARTS.loadKg` bez jídla a kořisti,
  všechny potraviny poměrně, skladba do `lootFood` (domů jde jako kořist – `lootHome`). Ves dostane
  `house-plunder` s odneseným na následující den (nic – žádná událost; `plunder-apply.ts` – war.md,
  Výsledky nájezdu) a odnesené se zapíše do `JourneyState.taken` (`noteTaken`) – další Odvézt ani
  zapálení ho znovu nepočítá; `building-fire.left` = zásoby domu i s osivem − odnesené – požár spálí přesně
  to, ne podíl podle obyvatel znovu (`igniteDwelling`, `village-disasters.md`). Prázdný dům (nikdo
  v něm nebydlí, ves bez zásob) – nic se nenaloží, `left` nulové. Dům, ke kterému muži nedojdou,
  zapalují zápalné šípy (níž).
- **Zápalné šípy – dům za vodou** (plán 2026-12-09-house-plunder – Úloha 7 – `journey-arrows.ts`;
  groups.md, řádky 59, 60, 62 a Útok na dům – rozhodnutí plánu 9) – po vyhraném nájezdu
  `approachBuilding` napřed zjistí, zda k domu dojdou (`reachable`: `houseReachable` –
  `marchReachable` po mřížce mapy `gridOf` k středu domu – brody, mosty; z místa některého hloučku
  skupiny na mapě cíle). Nedojdou (za řekou bez brodu a mostu) a skupina nebojuje (`engaged`) –
  `arrowStep`: střelci jsou muži rodu (`isArcher` – `line`, živí, nezranění, ne zajatci; luk mají
  jen oni). Stojí-li hlouček se střelcem v dostřelu (`inBowRange` – dnešní luk
  `WAR.combat.bowMinM`–`bowMaxM` od středu domu), dům hned chytne (`light` s `arrows` –
  `JourneyBurn.arrows`); jinak hloučky se střelcem jdou na místo střelby `arrowSpot` (střed
  průchodné buňky v dostřelu ve stejné souvislé oblasti mřížky, kam hlouček dojde, nejblíž
  hloučku; remíza – nižší index buňky), hloučky bez střelce stojí. Bez střelce, bez místa, nebo
  všichni střelci stojí v cíli mimo dostřel – útok skončí. Žádná doba ani nové číslo (Martin 9. 12. 2026: „Hodinové zapalování došků je píčovina“). Šípy nic nevynesou – `building-fire.left`
  = celé zásoby domu i s osivem (`houseFood` – bez zrna odneseného při útěku), žádné
  `house-plunder`. Příkaz: `verifyBuilding` – vůdce výběru k domu nedojde (`houseReachable` na
  `gridOn`) a nikdo z výběru není střelec (`isArcher`) – `no-target` s textem „Dům je za vodou
  a nikdo nemá luk.“ (kurzor – Úloha 11).
- **Zápalné šípy – dům za hradbou v boji** (plán 2026-12-09-house-plunder – Úloha 8) – dokud boj
  nájezdu běží, dům uvnitř opevnění bez otvoru zapalují střelci skupiny už v boji (`fireInBattle`
  v `raidStep`, `Fighter.fireAt` – `docs/code/war.md`, Zápalné šípy na dům za hradbou); zapálený dům
  po boji útok jen ukončí (`litDay`).
- **Okamžitá viditelnost** (`journey-site.ts` – `journeyWrecks`, `seenWithWrecks`) – přeseknutý
  most (`bridgeCuts` `fell`) a zapálené obydlí (`burns` `litDay`, do dne po zapálení) se ve vsi
  projeví až událostí další den; pohled je bere hned: znalost mapy výpravy (`seenOnMaps`
  v `expedition-view.ts`) má most `gone: 'cut'`, obydlí `burning` a dostavěný kostel se zapálenou
  střechou `roofFire` (den zapálení; vyhořelý, o kterém ves už ví, ne – plán
  2026-12-10-church-attack, e2e Úlohy 14: útočník dřív hořící střechu neviděl) – den záznamu = den
  zapálení,
  návštěvníci vsi vlastníka (`expeditionVisitorsOn`) nesou `wrecks` – i výprava mimo dohled (pak
  bez hloučků a lidí). Uložená znalost se nemění. Plán 2026-12-10-wooden-fire (Úloha 6): ohrada
  zapálená útokem (`structureFires`, `JourneyWrecks.structures`) má ve znalosti `burning`
  (`SeenPen`; den záznamu = den zapálení), podetnutá modla či svatyně (`JourneyState.felled`,
  `JourneyFelled`, `JourneyWrecks.felled`; Úloha 10 – nehoří) leží hned jako zbytek
  (`seenWithWrecks` ji nahradí `sacredRuin` s `overgrowth` 0, klíč scény `~ruin`) a prolomený úsek či brána vyjde hned
  jako průlom – boj po konci nájezdu už v pohledu není (`raidViews` bere jen běžící), proto
  `raidStep` si průlomy z `fortification-breach` výsledku pamatuje (`JourneyState.breaches`,
  `JourneyBreach`) a `seenWithWrecks` je použije na kopii opevnění (`breachFortification`, jádro
  `applyFortificationBreach`). Vše jen do dne po konci boje či zapálení – pak o tom ví ves.
  Brány zavřené správcem při varování (plán 2026-12-12-gate-control – Úloha 5;
  fortifications.md – Kdo zavírá bránu): `JourneyWrecks.gatesShut` platí, dokud platí překryv
  výpravy (`stewardGatesShut` – do dne po rozhodnutí, ne po otevření); `seenWithWrecks` dá na kopii
  viděného opevnění použitelným otevřeným branám `closed: 'steward'` (útočník na cizí mapě), vlastník
  je vidí zavřené přes návštěvníky (`wrecks` – web `withWrecks`). Cizí mapa jinak ukazuje bránu, jak
  ji skupina viděla (`SeenFortification.fort` – `closed` ze stavu vsi).
- **Pohled** – `buildingBurnAt` (`PartyView.groups[].lighting`, `ExpeditionVisitor.groups[].lighting`):
  hlouček u stavby po vyhraném nájezdu (`raided`, nebo rozdělaná práce staršího bodu), kterou výprava
  ještě nezapálila (došel v tomto taktu, nebo bojuje); před nájezdem nic.
- **Pohled – plenění a šípy** (plán 2026-12-09-house-plunder – Úloha 9) – záznam `burns` si při
  zapálení pamatuje, kde dům stojí (`JourneyBurn.at` – mapa, střed, u vypleněného domu i dveře
  `houseDoor` s mapou cíle); starší záznam bez `at` nic neukazuje. `plunderingAt`
  (`journey-plunder.ts` → `groups[].plundering` – dveře a střed): záznam z dneška bez šípů, hlouček
  do `WAR.burn.reachM` od domu a má nosiče (`plunderersIn`); `arrowsAt` (`journey-arrows.ts` →
  `groups[].arrows` – střed domu a počet střelců): záznam z dneška s `arrows`, hlouček v dostřelu
  (`inBowRange`) se střelcem (`archersOf`). Oboje do konce dne zapálení – ves dostane
  `building-fire` druhý den a dům pak hoří ve scéně vsi; hra cesty dovnitř a ven ani výstřely
  nepočítá, jsou jen animace. V obou pohledech (`expedition-view.ts`, `journey-view.ts` – i cizí
  skupina u domu hráče). Šípy v boji nájezdu (dům za hradbou) scéna nekreslí – boj kreslí bojovníky,
  ne hloučky.
- **Web** – Útok na dům (`buildingAttackTarget` v `journey-orders.ts`): obydlí cizí vsi tlačítkem
  Útok kdykoli (v míru nájezd začne válku), pravým tlačítkem za války (plán 2026-12-09-house-plunder
  – Rozhodnutí plánu 11); vstup `parseAttack` s `dwellingId`.
  Scéna: podpalovači v kruhu kolem stavby (`lightFormation` v `journey-riders.ts`, klip `seed`,
  `LIGHT_FRONT_MEN`); u vypleněného domu (`SceneJourney.plundering`, `plunderOf` v
  `lib/journey-view.ts`) hlouček stojí čelem k domu a nejvýš `PLUNDER_RUNNERS` pěších nezraněných
  mužů chodí ke dveřím, chvíli stojí ve dveřích a vrátí se s nákladem (`plunderRun` – klip `carry`,
  každý v jiné fázi, poloha jen z času); střelci (`SceneJourney.arrows` – muži rodu `look: 'line'`,
  doplnění dalšími muži do počtu z pohledu) natahují a pouští luk (`shootFireArrows` – `bow-draw`,
  `bow-release`) a zápalné šípy letí obloukem na střechu (`fireArrowShots` v `battle-fx.ts`, druh
  `fire-arrow`, `ROOF_LIFT_M`; army-renderer – dřík a svítící plamen na hrotu `FLAME_AHEAD_M`).
  `JourneyGlide.at` vrací i `shots`; obojí bez stavu; při omezeném pohybu jeden snímek (nosiči
  střídavě ve dveřích a s nákladem v půli cesty – `plunderRun` `still`, střelci s nataženým lukem,
  šípy nelétají). Důvod u kurzoru bez
  střelce: `verifyBuilding` – `arrowRefusal` (`battle-fire.ts`): dům uvnitř opevnění vsi a vůdce
  venku „Dům je za hradbou a nikdo nemá luk.“, jinak „Dům je za vodou a nikdo nemá luk.“ (chyba
  rozkazu u kurzoru – `showError`). Cizí mapa kreslí obydlí s `burning` jako požár (`seenVillageOf` –
  `SceneVillage.fire`, klíč `seenSceneKey` s `~burning`), kostel s `roofFire` s plameny na střeše
  a s `roofBurnedDay` vyhořelý (`SceneChurch.roofFire`, `roofBurned` a `roofBurnedDay`; klíč s `~fire`
  a `~burned`); ves vlastníka bere `wrecks` návštěvníků
  (`wrecksOf`, `withWrecks` v `lib/journey-wrecks.ts`, `LandscapeScene.setJourneyWrecks`) – most
  zbytky pilot, obydlí hoří ode dne zapálení (požár z kroniky vsi má přednost), hořící ohrada
  (`structures` → `ScenePen.burning`, plameny `structure-fire.ts`) a prolomený úsek opevnění (`breaches`
  → `breachFortification` na kopii dílů; cizí mapa: `SeenPen.burning` a průlom ve znalosti, klíč
  `~wood`) – podrobně scene-village.md (Hořící ohrada a prolomený úsek ve scéně). Kronika
  „Nepřítel zapálil dům. Požár – …“ a upozornění `arson` „Nepřítel zapálil dům“.
- **Testy** – `journey-burn.test.ts` (došky, stoh, bez paliva, nestojící stavba, střechy, palivo
  podle lesa, okamžitá viditelnost), `journey-plunder.test.ts` (naložit kolik unesou – muži, vůz,
  osivo a odnesené při útěku zůstanou, prázdný dům, ranění, zajatci a napadená skupina, vcelku = po
  kouscích, zaniklý dům), `journey-arrows.test.ts` (místo střelby, dům za řekou zapálí první
  střelec v dostřelu se zásobami, srub i dvorec, bez střelce a raněný, vcelku = po kouscích),
  `expedition-bridge.test.ts` (Útok na stavbu, dům za vodou bez luku), `fire.test.ts`
  (zapálení nepřítelem), web `journey-wrecks.test.ts`, `journey-riders.test.ts`,
  `journey-orders.test.ts`, `expedition-input.test.ts`, `village-notices.test.ts`; e2e
  `building-burn.spec.ts` (práci zrychlí zápisem `burns[].done` jako `bridge-attack.spec.ts` –
  v e2e by vojvoda sám došky zapaloval 12 minut); pohled a scéna plenění a šípů –
  `journey-plunder.test.ts` a `journey-arrows.test.ts` (`plunderingAt`, `arrowsAt`, `at`),
  `battle-fire.test.ts` (`arrowRefusal`), `journey-view.test.ts` (hostitel vidí plenění i střelce),
  web `journey-riders.test.ts` (nosiči, střelci), `battle-fx.test.ts` (`fireArrowShots`); e2e
  `house-plunder.spec.ts` (projekt `worker` – po vyhraném nájezdu dům vypleněn a zapálen, kořist ve
  výpravě, muži s nákladem ve scéně, kronika vsi „Nepřítel vyplenil dům.“ a požár).

### Boj u dveří obydlí (plán Dobývání budov – Úloha 5; building-capture.md – Útok = probít se dovnitř, bod 3)

Domy a dílny mají dveře otevřené – nic se nevyráží; dvorec s lidmi uvnitř ne (Dveře dvorce níž). `approachBuilding` (`journey-burn.ts`)
v režimu `enter` zjistí lidi uvnitř (`unbeatenInside` – fakta `houseGroupsIn` jiných výprav bez
poražených u dveří, `JourneyState.doors[].beaten`) a dveře dostupné (`houseReachable`) a jde rovnou
na boj u dveří: sdílený `fightAtDoor` (`journey-door-fight.ts`, týž jako u kostela) – hloučky jdou ke
dveřím (`menAtSite`), `openDoorFight` otevře boj s `JourneyFight.door` = `{ villageId, dwellingId,
at }` (dveře z `houseDoor`), fronta `doorQueue` (1 útočník proti 2 obráncům – `WAR.churchDoor.attackers`
a `FORTIFICATIONS.defense.gateMen`; `doorHeld` pozná obydlí podle `house` ve faktech). `p.attack`
zůstává stavba. Neozbrojení uvnitř se vzdají, jakmile je dostihne ozbrojený (zajetí jako v boji
skupin). Konec (`endFight`): útočníci prohráli – domů; vyhráli – skupina je poražená (`markBeaten`
do `JourneyState.doors`), `buildingsAtHand` budovu uvolní, útok skončí (`endAttack`), nic se
nenaloží ani nezapálí. Nikdo z lidí uvnitř nemůže bojovat (ranění) – skupina je poražená bez boje.
`burn` (Útok s Ctrl) s lidmi uvnitř: dům se zapálí (`light`), do `JourneyBurn.defenders` se zapíšou
skupiny z faktů, `smokeOutHouse` je vyžene a útok pokračuje (`afterFire`, sdílený s kostelem) první
skupinou, která stojí venku; do té doby počká, kdo je ještě uvnitř, a bez lidí venku skončí.

**Dveře dvorce** (plán Dvorec jako samostatná budova – Úloha 10; manor.md – Druhy dvorce, Dveře;
Martin 13. 12. 2026): dvorec vsi (`villageManorId`) s lidmi jiného rodu uvnitř má dveře zavřené.
V režimu `enter` před `fightAtDoor` volá `approachBuilding` `manorDoorOpen` (`journey-burn.ts`):
`manorDoorManHours` (`people/manor.ts`) dá dřevěnému dvorci `MANOR.doorManHours` (4), kamennému
(`Dwelling.stone`) `FORTIFICATIONS.assault.manHours.cutGate.palisade` (12), obyčejnému obydlí
a dílně 0 – ty jdou rovnou do boje jako dřív. Hloučky jdou ke dveřím (`menAtSite`), výprava si
zapíše `JourneyDoor` (`doorManHours`, `doorBroken`; záznam dostane i `beaten`) a `doorWork`
(`journey-church-door.ts` – společné s kostelem, kostel volá s `cutGate.palisade`) přidá za takt
`hoursPerTick` za každého z nejvýš `FORTIFICATIONS.assault.maxMen` (4) mužů u dveří. Rozdělaná
práce zůstává ve stavu (vcelku = po kouscích). Vyražené dveře (`doorBroken`) → boj u dveří beze
změny; prázdný dvorec se nevyráží a útok skončí u dveří. Útok s Ctrl dvorec zapálí rovnou jako
každé obydlí, NPC velitel jde týmž `approachBuilding`. Testy: `war/__tests__/journey-manor-door.test.ts`.

## Útok skupiny na kostel (groups.md – řádky 55–56 – `domain/war/journey-church.ts`)

Martin 8. 12. 2026: kostel má šindelovou střechu, lze ji zapálit po žebříku nebo zápalnými šípy;
hráč smí stáhnout lidi do kostela a bránit ho (řádky 55–56). Jak to jde do hry – groups.md, Útok na
kostel – rozhodnutí plánu (plán 2026-12-10-church-attack). Úloha 4: cíl, nájezd, kořist a zápalné
šípy; Úloha 5: žebřík z lesa (`journey-church-ladder.ts`); Úloha 6: lidé smí do kostela vejít
(Budova – Kostel); Úloha 7: hořící střecha je vyžene ven (Vykouření); Úloha 8: dveře útočníci vyrazí
jako bránu palisády (`journey-church-door.ts` – Dveře); Úloha 9: boj u dveří (`church-door-fight.ts`
– Boj u dveří).

- **Cíl** – `FightTarget` je i `ChurchTarget` (`kind: 'church'`, ves `villageId` a její jméno
  `name`, kostel `churchId`, rod `houseId`, mapa `cell`, dveře `pos` – `churchDoor`, střed hlavní
  lodi `roof` – cíl šípů, kudy `way` – `door` / `roof` podle kliku, Otázka 2; `raided` – nájezd na ves
  kostela skupina vyhrála). `way` rozhoduje jen u kostela s lidmi uvnitř: `roof` – rovnou zapálit
  (Vykouření), `door` – napřed vyrazit dveře (Dveře); prázdný kostel se vždy napřed vyplení
  (Rozhodnutí plánu 7).
- **Co Útok dělá – `mode`** (plán Dobývání budov – Úloha 3): `ChurchTarget.mode` – `enter` (Útok bez
  Ctrl, `way: 'door'`): lidé uvnitř – dveře se vyrazí a u nich se bojuje jako dřív (`enterChurch`),
  po výhře nebo v prázdném kostele muži dojdou ke dveřím a útok skončí bez kořisti a bez ohně; ke
  dveřím se nedá dojít – útok skončí bez události; `burn` (Ctrl, `way: 'roof'`): bez plenění šípy
  nebo žebřík jako dřív, `church-fire.left` = `burnLeft` (svíčky a víno minus už vzaté); chybí
  (starší bod) – podle `way` jako dřív. Příkaz `{ villageId, churchId, burn? }` – bez `burn` stačí
  dojít ke dveřím (`DOOR_UNREACHABLE`), luk ani les nejsou třeba; s `burn` platí dřívější důvody.

- **Příkaz** (`application/expedition.ts` – `verifyChurch`) – `ExpeditionCommand` `attack` s cílem
  `{ villageId, churchId, way }`: kostel stojí ve stavu vsi (`VillageState.churches`), jinak
  `no-target`; vyhořelý (`churchRoofed`) `no-target` „Kostel už vyhořel.“. Ves a rod podle Útoku na
  ves (`verifyRaid` – za války i pravým tlačítkem, v míru tlačítkem Útok; válku začne nájezd).
  Nemá-li nikdo z výběru luk (`isArcher`), zapálí jen žebřík z lesa: ke dveřím kostela vůdce
  z `from` nedojde (`houseReachable`) – `no-target` s `arrowRefusal(…, 'Kostel')` („Kostel je za
  vodou a nikdo nemá luk.“, za hradbou obdobně); hustý les z místa vůdce nedosažitelný
  (`nearestReachableForest`) – „Není les na žebřík a nikdo nemá luk.“.
- **Krok** (`approachChurch` z `fightTick`, jen skupina mimo boj a mimo nájezd) – výprava kostel už
  zapálila (`JourneyChurch.litDay`) – útok na ty, kdo v něm byli (`afterFire` – Vykouření); ves z mapy
  zmizela, kostel nestojí nebo vyhořel – útok skončí bez události. Dokud cíl nemá `raided`, jde skupina nájezdem na ves kostela
  (`approachVillage` nad `villageTargetOf` – místo nájezdu jsou dveře); po vyhraném boji cíl
  zůstane s `raided` (`finishRaid`), po prohraném jde domů. Napadená skupina (`engaged`) stojí.
- **Dveře** (`doorWork` – `journey-church-door.ts`; groups.md – řádek 56; Rozhodnutí plánu 5,
  Úloha 8) – v kostele jsou lidé jiných výprav (`defendersIn`), útok jde na zeď či dveře
  (`way: 'door'`) a ke dveřím se dá dojít (`houseReachable`): dveře jsou zavřené a útočníci je
  vyrazí prací jako bránu palisády (fortifications.md – Přechod hradby). Hloučky jdou ke dveřím
  (`breakDoor` – `menAtSite`, `WAR.burn.reachM` jako plenění); stojí-li tam někdo, výprava si
  kostel zapíše (`JourneyChurch.doorManHours`) a muži u dveří – nejvýš
  `FORTIFICATIONS.assault.maxMen` (4), živí, nezranění, ne zajatci (`plunderersIn`) – přidají za
  takt `hoursPerTick` mužohodin za muže, jako sekání pilíře mostu (rozdělaná práce zůstává ve stavu – vcelku = po kouscích). Dosáhne-li práce
  `FORTIFICATIONS.assault.manHours.cutGate.palisade` (12 mužohodin – 4 muži 3 h, 1 muž 12 h), jsou
  dveře vyražené (`doorBroken`). Obránci za zavřenými dveřmi práci nebrání. Lidé pořád uvnitř –
  v dalším taktu boj u dveří (Boj u dveří); odejdou-li lidé z kostela (během práce i po vyražení),
  kostel je prázdný – plení se a zapálí jako prázdný (rozdělané dveře zůstanou v záznamu).
  Nedojdou-li muži ke dveřím (kostel za vodou), střecha se rovnou zapálí (Vykouření).
- **Boj u dveří** (`churchDoorFight` → `fightAtDoor` v `journey-door-fight.ts` → `openDoorFight` v
  `journey-fight.ts`, fronta `doorQueue`
  v `church-door-fight.ts`; groups.md – řádek 56; Rozhodnutí plánu 6, Úloha 9) – dveře vyražené
  a v kostele pořád lidé jiné výpravy (`defendersIn` bez skupin poražených u dveří –
  `JourneyChurch.beaten`): hloučky jdou ke dveřím (`menAtSite`) a s první skupinou z kostela (fakta
  `churchGroupsIn`) se otevře boj skupin (`newFight` – `engaged`, `attacks`, `party-attacked` jako
  Útok na skupinu; obránci `spotDefenders` z hloučků na dveřích) s `JourneyFight.door`
  (`DoorSeat` – ves, kostel či obydlí `dwellingId`, dveře `at`). `p.attack` zůstává kostel. Bojuje-li ta skupina v boji
  jiné výpravy, útočníci u dveří čekají; běží-li boj výpravy u týchž dveří, skupina se přidá. Před
  každým taktem boje fronta (`doorQueue` – u dveří 1 útočník proti 2 obráncům,
  `WAR.churchDoor.attackers` a `FORTIFICATIONS.defense.gateMen`; Otázka 3 čeká na Martina – do
  odpovědi doporučení), ostatní čekají (`Fighter.waiting` – war.md, Fronta u dveří kostela): nikdo
  na ně neútočí a oni nikoho; padne-li, vzdá-li se či uteče muž u dveří, nastoupí další v pořadí
  (útočníci v pořadí boje, obránci napřed muži rodu). Žádný bonus síly. Vzdání a zajetí jako v boji
  skupin (groups.md, řádky 39–43 – `seizeYielded` hledá dvorec cíle i ve faktech kostela). Konec
  (`endFight`): útočníci prohráli – domů (`turnHome`, kostel se neplení ani nezapálí); vyhráli –
  skupina z kostela je poražená (`beatAtDoor` → `markBeaten` – `JourneyChurch.beaten`), útok na kostel jde dál:
  v dalším taktu kořist a zapálení jako u prázdného kostela; kdo podle faktů v kostele zůstal
  (ranění, či fakta zatím starší), dostane `smoke-out` a útok po zapálení počká, až vyjdou
  (Vykouření). Nikdo z lidí v kostele nemůže bojovat (ranění – `openDoorFight` vrátí
  `no-defenders`) – skupina je poražená bez boje; útočníci nemají nikoho k boji – útok skončí.
  Vyjdou-li obránci z kostela uprostřed boje (střechu zapálila jiná výprava – `smoke-out`; fakta
  skupiny bez `church` – `doorHeld`), fronta zmizí (`leaveDoor`) a boj jde dál venku jako boj
  skupin (konec – `nextTarget` nebo `endAttack`).
- **Plenění** (`plunderChurch`; Rozhodnutí plánu 2) – kostel prázdný (nikdo z jiné výpravy v něm
  není – `defendersIn`), nevypleněný a ke dveřím se dá dojít
  (`houseReachable` z některého hloučku na mapě cíle): hloučky jdou ke dveřím (`menAtSite`,
  `WAR.burn.reachM`); v taktu, kdy u nich stojí muž, který plení (`plunderersIn`), lidé a vozy hloučků
  u dveří naloží svíčky a víno kostela (`churchStock` ke dni výpravy) – `loadGoods` jako plenění domu
  (každý do `roomOf`, zbytek vozy do `CARTS.loadKg`, poměrně, skladba do `lootFood` s `waxKg`
  a `wineL`). Ves dostane `church-plunder` s odneseným na následující den (nic – žádná událost);
  výprava si zapíše `JourneyState.churches` (`JourneyChurch` – `plundered`, `left` = co nepobrali).
  Kostel bez kněze nedrží nic – zapíše se jen vyplenění s nulovým `left`.
- **Zápalné šípy** (Rozhodnutí plánu 3) – po plenění (a hned, nedojdou-li ke dveřím – kostel za
  vodou) `arrowStep` nad středem lodi (`{ cell, pos: roof }`): hloučky se střelcem jdou na místo
  střelby (`arrowSpot`), první střelec v dostřelu (`inBowRange` – `WAR.combat.bowMinM`–`bowMaxM`)
  střechu hned zapálí (`lightChurch` – `litDay`, `arrows`, místo kostela `at` pro pohled – Rozkazy
  a pohled); šindel bez doby práce (Martin 9. 12.
  2026). Ves dostane `church-fire` na následující den s `left` – po plenění to, co nepobrali
  (obvykle nic), nevypleněný kostel celé zásoby `churchStock` dne zapálení; útok skončí.
- **Žebřík z lesa** (`ladderStep` – `journey-church-ladder.ts`; Rozhodnutí plánu 3, Úloha 5) – bez
  střelce (nebo bez místa střelby – `arrowStep` vrátí `none`): hlouček na mapě cíle se schopným
  mužem (`plunderersIn` – živý, nezraněný, ne zajatec), který dojde ke dveřím (`houseReachable`)
  i k hustému lesu (`nearestReachableForest`) – z takových ten s lesem nejblíž (remíza – pořadí
  hloučků) – si zapíše `JourneyChurch.ladder` (`JourneyLadder` – `groupId`, `phase`, `forest`)
  a jde k okraji lesa (`fetch`). Došel a stojí do `WAR.burn.reachM` od okraje – vyrábí (`make`,
  `ticksLeft` z `ladderMakeTicks(hoursPerTick)` – 4 mužohodiny jako žebřík na hradbu; první takt
  u lesa se počítá, odpočet po taktech – vcelku = po kouscích). Hotový žebřík nese ke dveřím
  (`carry`); v taktu, kdy nosič stojí do `WAR.burn.reachM` od dveří, střecha chytne (`lightChurch`
  s `how: 'ladder'` – naštípání a zapálení bez doby práce, Martin 9. 12. 2026) a útok skončí; záznam
  `ladder` zůstane (zapálil muž po žebříku). Žebřík nese hlouček – padne-li nosič, nese ho další muž
  hloučku; nezbude-li v hloučku nikdo schopný (nebo hlouček zmizí z mapy), žebřík zůstane ležet
  a vybere se hlouček znovu. Napadená skupina (`engaged`) nevyrábí ani nenese (`approachChurch`
  stojí). Kostel za řekou bez brodu (dveře nedosažitelné), les nedosažitelný, nikdo schopný, nebo
  hlouček stojí v cíli mimo místo – `none`, útok skončí.
- **Vykouření** (Rozhodnutí plánu 8, Úloha 7; groups.md – řádky 35 a 56) – lidé jiných výprav
  v kostele podle faktů mapy (`defendersIn` nad `churchGroupsIn` – cíle `PartyTarget`, každá skupina
  jednou, vlastní výprava se nepočítá) a útok jde na střechu (`way: 'roof'`), nebo ke dveřím se nedá
  dojít: dveře jsou zavřené, kostel se nevyplení a střecha se rovnou zapálí šípy či žebříkem –
  svíčky a víno shoří celé (`left` = `churchStock` dne zapálení). V taktu zapálení `lightChurch`
  zapíše skupiny do `JourneyChurch.defenders` a každé jejich výpravě jednou pošle záměr `smoke-out`
  (`TickOut.fightCommands` – `FightCommand` s taktem zapálení; doručí ho `deliverFightOutbox` pod
  jménem hráče cílové výpravy). Výprava obránce v taktu doručení
  (`journey.ts` – jen od svého hráče) zavolá `smokeOut` (`journey-inside.ts`): všechny její hloučky
  v tom kostele vyjdou na dveře jako Vyjít (`leave` – stojí, čekání běží od teď), nikdo neuhoří
  (oheň sám nikoho nezabije); kdo do kostela teprve jde (`entering`), zůstane venku. Útočník po
  zapálení (`afterFire`): první skupina z `defenders`, která podle faktů stojí venku s lidmi na mapě
  kostela, je nový cíl – `p.attack` = její `PartyTarget` a hned `approach` (`journey-fight.ts` –
  v dohledu boj skupin, `engaged`, jinak k ní jdou); ozbrojení se brání, neozbrojení se po dostižení
  vzdají (`yield.ts` – groups.md, řádek 43), po boji `nextTarget` jako u Útoku na skupinu. Je-li
  některá ještě v kostele (kouř k ní nedošel), útok čeká; nikdo uvnitř ani venku (výprava skončila,
  odešli z mapy) – útok skončí. Kostel bez lidí – po zapálení útok skončí jako dřív; starší bod bez
  `defenders` taky. Žádná doba hoření ani nové číslo.
- **Kořist vosku** – vosk váží v nosnosti (`lootKg`), nejí se (`edibleLootKg`, `spendLoot`) a doma
  jde do `campaign-return` (`lootHome` – `RaidLoot.waxKg` → `addGood('wax')`).
- **Ves napadená** – kostel zapalující skupina dělá ves napadenou pro varování (`threatContext`,
  `journeyAlarmStep`) a pro návrat z útočiště (`groupApproaching`) jako Útok na dům.
- **Scéna** (Úloha 12; [scene-village.md – Kostel ve scéně](scene-village.md)) – `churchWork`
  z pohledu (`SceneJourney.churchWork` – `lib/journey-view.ts`) doplní `withChurchShapes`
  (`scene/church-attack.ts`, `LandscapeScene.setJourneys`) z kostelů vsi scény o výšku střechy lodi
  (`churchRoofLift`) a žebřík u zdi nejblíž hloučku (`ladderAgainstWall`); hlouček do 1 m od dveří
  hotového kostela dostane `doorOut`. `journeyFormation`: dveře – sekáči jako u pilíře
  (`cutFormation` s `DOOR_FRONT_MEN` = `FORTIFICATIONS.assault.maxMen`, čelem do kostela, klip
  `fell`); žebřík (`ladderMen`, nosič `ladderCarrier` – první schopný muž) – u lesa tesá (`fell`),
  nese (`carry`), v den zapálení stojí na střeše za korunou zdi (`roofClimber`, `RiderPose.lift`,
  klip `seed`); šípy – hlouček čelem ke střeše, `shootFireArrows` míří na `roof` výš
  (`fireArrowShots` s `aim` – `roofLift`, rozptyl 3 m); `doorOut` – hlouček venku čelem od dveří
  (`doorOutCenter`), nově ukázaný vyjde ze dveří (`outOfDoor` – stopa začne se všemi ve dveřích).
  Žebříky (`churchLadders` – nesený na rameni, rozdělaný na zemi, opřený – díl `ladder-7`
  natažený `LadderPose.stretch`) vrací `JourneyGlide.at` a kreslí `writeSiege` s žebříky boje.
- **Testy** – `journey-church.test.ts` (nájezd s cílem kostel a válka jednou, plenění – kolik unesou,
  vůz, co zůstane, bez kněze, ranění a zajatci, napadená skupina; šípy po plenění a kostel za vodou
  se všemi zásobami; bez lesa a bez střelce; vyhořelý, nestojící kostel a zaniklá ves; vcelku = po
  kouscích 1 / 7 / 40; vosk se nejí a jde domů; Útok na dům beze změny),
  `journey-church-ladder.test.ts` (hlouček k lesu, výroba `ladderMakeTicks` taktů, nesení a zapálení
  v taktu příchodu; se střelcem šípy bez žebříku; bez lesa; kostel za řekou; napadená skupina; nosič
  padne, nikdo schopný; vcelku = po kouscích 1 / 7 / 40), `journey-church-door.test.ts` (dveře:
  4 muži za 3 h, 6 mužů také, 1 muž za 12 h, ranění a padlí nepracují, z dálky napřed dojdou, pak
  boj u dveří; prázdný kostel, útok na střechu a dveře za vodou se nevyrážejí; napadená
  skupina nepracuje; lidé odejdou během práce i po vyražení – kořist a zapálení; vcelku = po kouscích
  1 / 7 / 40 přes JSON), `church-door-fight.test.ts` (fronta: 1 útočník proti 2 obráncům, čekající
  nikdo nezasáhne, nepohnou se; padlý, vzdaný, utíkající – nastoupí další, muži rodu napřed;
  20 proti 4 v žádném taktu víc u dveří; ve výpravě: po vyražení boj s `engaged`, obránci padnou či
  se vzdají – zajetí, kořist, zapálení, kouř; útočníci prohrají – domů; vykouření uprostřed boje –
  fronta zmizí; boj skupin bez dveří beze změny; vcelku = po kouscích 1 / 7 / 40 přes JSON),
  `journey-church-smoke.test.ts` (vykouření při útoku na střechu: šípy
  a žebřík bez plenění se `smoke-out` dvěma výpravám, vlastní výprava se nepočítá; obránce v taktu
  doručení vyjde, nikdo nezemře, kdo jde dovnitř, zůstane venku, jiný kostel a cizí hráč nic; útok
  čeká, skončí, přejde na první venku – žena se vzdá hned, muž bojuje; vcelku = po
  kouscích 1 / 7 / 40), společné fixtury `church-fixtures.ts`,
  `expedition-church.test.ts` (`verifyChurch` – cíl, mír a tlačítko Útok, vyhořelý, bez luku a bez
  lesa, s lesem bez luku, kostel za vodou bez luku), `step-journeys-church.test.ts` (worker –
  zapálení, `smoke-out` doručený výpravě v kostele, vyšli, `engaged`, požár bez plenění); scéna –
  web `journey-riders.test.ts` (dveře, žebřík, šípy na střechu, vyjití ze dveří), `church-fire.test.ts`,
  `journey-wrecks.test.ts`, `battle-fx.test.ts`.

## Útok skupiny na dřevěnou stavbu (groups.md – Útok na dřevěné stavby – plán 2026-12-10-wooden-fire)

Martin 10. 12. 2026: „Když dá hráč útok na palisádu, tak to znamená jen útok na určitý úsek.“
Pravidla – groups.md, Útok na dřevěné stavby – rozhodnutí plánu (návrh Clauda); boj s cílem –
`war.md` (Cíl hloučku). Úloha 4: cíl a příkaz.

- **Cíl** – `StructureTarget` (`journey-types.ts`, člen `FightTarget`): `kind: 'structure'`, ves
  `villageId` a její rod `houseId`, `cell`, `ref` (`AttackedStructureRef` – úsek `section`, brána
  `gate`, ohrada `pen`, modla či svatyně `idol` / `shrine`), místo `pos` a jméno vsi pro kroniku
  nájezdu. Příkaz je `ExpeditionCommand` `attack` s cílem `{ villageId, structure }`.
- **Ověření** – `verifyStructure` (`application/expedition.ts`) vedle `verifyBuilding`: ves a rod
  podle `verifyRaid` (ve válce i pravým tlačítkem, v míru tlačítkem Útok – válku začne nájezd na
  ves stavby; chráněný rod `protected`; vlastní ves a neznámá stavba či opevnění `no-target`).
  Stav stavby je `structureStands` (village/disasters/structure-fire.ts), místo `structureSpotOf`,
  za hradbou `shutInWalls`, dojde-li vůdce výběru `houseReachable` po mřížce mapy.
- **Místo** (`domain/war/structure-spots.ts` – `structureSpotOf`; `forts` je `battleForts` vsi) –
  úsek: venku (3 m před čárou hradby, jako `opening.out`) u středu stojícího dílu (`sectionSegments`)
  nejblíž vůdci; brána: před vraty (`offsetM`); ohrada: přístřešek (první čtverec); modla a svatyně:
  `position`. Stavba, která nestojí, nemá místo (null). Muži k místu dojdou pěšky, luk nepomůže.
- **Důvody u kurzoru** (`structureRefusal`, `reason: 'no-target'` s `text`) – „Val se prolomit nedá.“
  (úsek jen val), „Stavba nestojí.“, „Úsek už je prolomený.“ / „Brána už je prolomená.“ (žádný stojící
  díl), „Ohrada je za hradbou.“ (též „Modla …“, „Svatyně …“; hradba bez jediné mezery či průlomu –
  `shutInWalls` – stěnou je jen zavřená brána (`gateClosed`; fortifications.md – Kdo zavírá bránu:
  sama se nezavře), otevřená či zbořená je otvor a dostupnost řeší `houseReachable`; napřed Útok na
  úsek nebo bránu), „Ke stavbě se nedá
  dojít.“ (za vodou bez brodu). Roštová a komorová hradba se zničit dá (podkopem – návrh Clauda,
  Otázka 5), žádný důvod pro ni není.
- Testy cíle a příkazu: `structure-spots.test.ts` (`domain/war/__tests__`), `expedition-structure.test.ts`
  (`application/__tests__`).

**Krok výpravy** (Úloha 5; `domain/war/journey-structure.ts`, test `journey-structure.test.ts`):

- **Přiblížení** – `fightTick` volá pro skupinu s cílem `structure` mimo boj `approachStructure`:
  ves zmizela z mapy nebo stavba nestojí (`objectiveOf` vrátí null) – `endAttack` a hloučky bez cíle.
  Jinak každý živý hlouček dostane `CampaignGroup.objective` (`objectiveOf`: úsek `wall` se stojícími
  díly `sectionSegments`, brána `gate`, ohrada `light` na místě přístřešku, modla a svatyně `chop` na místě
  modly – Úloha 10) a skupina jede nájezd na ves stavby jako u domu (`approachVillage` nad
  `villageTargetOf`): dojde k `pos`, boj otevře `openRaidAt` (válku začne první útok), běží-li už nájezd
  výpravy na tutéž ves, přidá se `joinRaid`. `raidHostOf` předává hloučky (tytéž objekty), `battleGroups`
  (`raid.ts`) z nich bere `objective` do `BattleGroup` při otevření i při přijetí nových mužů.
- **Konec** – `raidStep` volá po `raidTick` vedle `fireInBattle` také `structureInBattle`: každá skupina
  nájezdu se `StructureTarget` vsi nájezdu, jejíž `BattleGroup` má splněný cíl (`objectiveDone` –
  úsek má každý díl prolomený, brána vrata, ohrada `lit`), pošle vsi `structure-destroyed` na následující
  den (`burned` – ohrada vždy, úsek a brána podle průlomu hořením) a u ohrady zapíše
  `JourneyState.structureFires` (okamžitá viditelnost – Úloha 6). Skupina odejde z boje (`leaveFights`,
  její muži `fled`, stojí, kde stojí), `attack` zmizí, `stopRest`. Nezbyla-li v nájezdu žádná skupina,
  boj skončí ústupem (`leaveBattle` – i když by v témže taktu vyhráli útočníci) a `reportRaid` pošle
  jako dnes `raid-result` a `fortification-breach`; kořist ani odvádění nejsou. Zanikla-li stavba jinak
  (`structureStands` už není `ok`), skupina odejde bez události. Druhá skupina s Útokem na ves v témže
  boji pokračuje.
- **Úklid cíle** – `leaveFights` a `finishRaid` smažou `objective` hloučků skupiny, aby další nájezd
  bez cíle nezdědil starý.
- **Ostatní větvení podle `attack.kind`** – `threatContext` (`journey-alarm.ts`) a `groupApproaching`
  (`refuge-return.ts`) berou ves stavby jako napadenou; `attackPeople` (`journey-parties.ts`) pošle
  všechny vybrané; `finishRaid` cíl stavby po boji nenechá (jako ves, ne jako dům).
- **Web** (plán 2026-12-10-wooden-fire – Úloha 7; ovládání: web-ui.md – Útok na dřevěnou stavbu) –
  `structureAttackTarget` (`journey-orders.ts`) z klíče pod kurzorem: `fortification-section` →
  `{ structure: 'section', fortificationId, segment }` (první díl úseku), `fortification-gate` →
  `gate`, `pen` → `{ structure: 'pen', id }`; `parseAttack` (`expedition-input.ts`) ověří tvar
  (`structure` s `villageId`, nic navíc). Kronika `structure-destroyed` (`structureDestroyedText` –
  „Nepřítel prolomil palisádu / polský plot / hradbu / bránu“, „vypálil bránu“, „zapálil ohradu“,
  „podťal modlu / svatyni“) a upozornění vlastníka stejnou větou bez tečky (druh `arson`;
  `VillageView.chronicle[].destroyed`, `burned`). Modla a svatyně (`idol` / `shrine`; Úloha 10 – Martin 10. 12. 2026:
  „Podetnout“): cíl `chop` (`objectiveOf`), muži modlu podetnou (`battle-objective.ts` – Sekání),
  po pádu `structureInBattle` pošle `structure-destroyed` (bez `burned`) a zapíše `JourneyState.felled`
  (ne `structureFires` – nehoří); ves modlu odstraní až s událostí (`destroyStructure` – `fallSacred`).

## Varování vsí před skupinou (plán 2026-12-06-groups – Úloha B5 – `domain/war/journey-alarm.ts`)

- **Proč** (groups.md – body 9 a 14, Rozhodnutí plánu 14) – ves reaguje na skupinu jako na tažení:
  vesničan ji spatří a doběhne domů, ves pošle posla, uteče do lesa či hradiště nebo se brání
  podle postoje. Varování žije ve výpravě útočníka (`JourneyState.alarm` – `CampaignAlarm` jako
  CampaignState.alarm), do vsí jdou jen události schránky. Podrobnosti varování: war.md –
  Varování, poslové a útěk do hradiště; zapojení: war.md – Varování před skupinou výpravy.
- **Hostitel** (`journeyAlarmHost(s, villageId?)`) – `RaidHost` z celé výpravy: hloučky (tytéž
  objekty) a lidé (`status` aktivní / padlý, `mounted`) – oči a ti, kdo chytají posly a uprchlíky;
  cíl, boj, `raidDay` a objevené stavby z nájezdu na ves `villageId` (jinak z prvního; bez nájezdu
  cíl bez vsi); fáze `raiding` (nájezd), `marching` (skupina venku), jinak `returning`; kořist
  prázdná, `captives` = zajatci nájezdů, volba ke vzdaným z první skupiny, která ji má.
- **Kdo skupinu spatří** (`threatContext` – svět kroku s vlastním `harmless`): ves, na kterou
  skupina útočí (`attack` ves nebo nájezd), vždy; jinak jen ves rodu v `enemyHouses` (rod vsi
  z `alarmOf`, nenačtený – `MissingData`). Domovská ves, mír a ves bez rodu ne – návštěva v míru se
  neohlašuje. Totéž platí pro vsi, které cestou varuje posel.
- **Takt** (`journeyAlarmStep` po `moveGroups`, jako campaignTick): `sightAlarms` →
  `moveMessengers` → `catchMessengers` → `decideAlarms` → `decideBridges` (správce o mostu – Obrana
  mostu správcem) → `moveFlights` → `catchFlights`; denně
  `journeyAlarmDay` (`flightFoodDay`), konec výpravy `journeyAlarmEnd` (`recallMessengers`,
  `settleFlights`, `stewardGatesEnd`). Konec bez dopočtu (Začít znovu po konci hry – `restartGame`,
  `endJourneyAtHome`) pošle vsím totéž přes `journeyAlarmLeft`: běžící posel `messenger-back`
  (`messengerBack`), skupina na cestě `refuge-hidden` / `refuge-arrive` (`flightSettled` – sdílené
  se `settle`; jméno vsi skupiny ze `stampsOfVillages`), brány `steward-gates` (`gatesLeftShut`) –
  vše na den po Začít znovu (`refuge-arrive` den nato), ref `journey:<id>:restart-messenger:<ref>`,
  `restart-flight:<ref>`, `restart-gates:<ves>`; bez upozornění (návrh Clauda). Upozornění `army-warned` (`campaignId` = id výpravy) jde přes
  `CampaignWorld.watcherOf` – worker dá výpravě `watchers` jako tažení. Kořist z chycených poslů
  a dostižených uprchlíků převezme výprava (`takeBack` → `takeSpoils` z `journey-raid.ts` – jídlo
  lidem v pořadí výpravy a vozům do nosnosti, dobytek, u staršího bodu odvedení a zajatci do stáda).
- **Zajetí** (plán 2026-12-08-captives-forest-herds – Úloha 5) – hostitel bez volby ke vzdaným má
  `captivesAsUnits`: chycený posel (`catchMessengers` – i vesničan, `fate: 'captured'`) a všichni
  dostižení uprchlíci (`surrender` v `evacuation.ts` – kromě posledního muže rodu) jsou zajatci
  jednotky – `RaidHost.taken` s místem chycení a věznitelem = ves prvního živého člověka skupiny,
  která je chytila (`catcherOf`, `catcherVillage`), `reported`. Ves je zapíše z `messenger-caught`
  / `refuge-caught` s klíčem `captivePrisonerKey` a tímto věznitelem – bez `captives-taken` (ta by
  zrušila nepřítomnost posla či uprchlíka dřív, než ji jejich událost najde). `takeBack` je předá
  `seizeTaken` (domov z varování výpravy). Zajatci výpravy v hostiteli varování nejsou – nevidí,
  nechytají a nenesou.
- **Útěk do lesa jednotkami** (plán 2026-12-08-captives-forest-herds – Úloha 12; groups.md, řádky
  44 a 53) – hostitel výpravy má `forestUnits` (rod výpravy): ves s hráčem (`forestAsUnits` – ne NPC)
  jde do lesa předáním hráči vsi (`alarm-forest.ts` – `forestAdoption`, `out.adoptions`): lidé jsou
  `recruits` s dílem zásob (`fleeParty` – dospělý 25 kg, dítě 10 kg), nová skupina stojí u branky
  dvorce s rozkazem `then` „Vejít do lesa“ (`AdoptEnterForest` – dveře `nearestReachableForest`,
  `byAlarm`, `threat` = rod nepřítele) a uprchlík nese klíč útěku (`AdoptedPerson.refuge`). Záznam
  `AlarmFlight` vzniká jen pro `alarmTaken` (`units`, hned `hidden` – nejde, `catchFlights` ho
  nedostihne; před vstupem je nepřítel smí napadnout Útokem jako každou skupinu – návrh Clauda); domů
  `refuge-depart` s `units` (stádo hned ukryté v `refuge.hidden`, lidé `away` útěku s `fed`).
  Výprava hráče vsi (`journey-hide.ts` – `alarmForestStep` po `settleInside`) pošle vsi
  `refuge-joined` den nato (lidé pak `away` výpravy s `fed`, vrátí se `away-ends`; ves vrátí stádo,
  až jsou všichni lidé útěku doma – `unitsHome`) a skupinu v lese s `byAlarm` vyvede den po odchodu
  nepřítele z mapy (`returnDayAfter`; nepřítel = skupina rodu `threat` či rodu ve válce –
  `partiesOn`, `enemyHouses`) a pošle domů (Odpovědi Martina 8. 12. 2026 – otázka 4; hráč smí
  dřív – Vyjít). NPC ves a tažení po staru (skupina uprchlíků).
- **Nájezd** – `raidHostOf` nese `alarm` výpravy: boj u vsi ví o varování (`warned`), kdo dnes
  odešel (posel, uprchlíci), v boji nestojí (`alarmTaken`).
- **Posily** (plán 2026-12-10-bridge-defence – Úloha 3, Rozhodnutí plánu 3) – fakt světa
  `CampaignWorld.reinforcementsOf(ves)`: odkud ves čeká posily (`ReinforcementOrigin` – políčko,
  skupina na mapě vsi i bod) pro hodnotu mostu (`bridgeValue`). Načte se líně jako
  `refugeHostsOf`: `alarmWorld` (`step-shared.ts`) vrátí nenačtené null (takt čeká –
  `MissingData`) a `load` je přečte přes `AlarmOwnerPort.reinforcementsOf`; port bez posil – prázdný
  seznam. Worker skládá port varování `createAlarmOwners(db)` s `reinforcementOrigins`
  (`application/reinforcements.ts` – war.md, Průchod, svolání a ochrana – Odkud ves čeká posily)
  ke dni hodin světa. Testy alarm-world.test.ts (posily ve světě varování).
- **Záměry obránce** – příkaz `{ kind: 'alarm', alarm: JourneyAlarmBody }` (`alarm-messenger`,
  `alarm-flee`, `alarm-domain`, `alarm-presence`); `stepJourney` ho jako jediný přijme od cizího
  hráče (`accepted`), `journeyAlarmIntent` → `applyDefenderAlarm` (`alarm-steward.ts` – společné
  s tažením; platí jen od majitele varované vsi). Vzdání vojvody před skupinou není.
- **Přítomnost hráče** – `answerJourneyPresence` (`application/defender-presence.ts`) po kole
  výprav: odpověď `alarm-presence` jako záměr `alarm` (port `StepJourneysDeps.presence`); výprava
  se kvůli dotazu nezastavuje (tažení `pauseOnAsk`).
- **Testy** – `domain/war/__tests__/journey-alarm.test.ts` (za války spatření a `army-warned`
  jednou, v míru nic, napadená ves i bez války, Ukrýt v lese vcelku = po kouscích, cizí rozkaz
  a záměr ne-majitele zahozen, NPC ves – posel a les, `raidHostOf` s varováním, chycený posel
  zajatcem vcelku = po kouscích), `messenger.test.ts` a `evacuation.test.ts` (`captivesAsUnits` –
  `taken`, klíč jednotky),
  `journey.test.ts` (řetěz místo `foreign-army`), `journey-alarm.test.ts` (útěk jednotkami – předání,
  vstup do hájku, `refuge-joined`, návrat po odchodu nepřítele), `alarm-forest.test.ts` (síla
  a neozbrojení), village `refugees.test.ts` (`units`, `refuge-joined`, stádo zpět), `application/__tests__/alarm-view.test.ts`
  (pohled a příkaz do výpravy), `packages/db` `village-holds.db.test.ts` (varování výpravy drží
  ves, `activeAlarming`), web `routing.test.ts`, e2e `group-raid.spec.ts` (ves B za války uteče do
  lesa).

## Obrana mostu správcem (plán 2026-12-10-bridge-defence – `domain/war/journey-defence.ts`)

groups.md, řádky 36–38 a 53; Rozhodnutí plánu 1–9. Správce pošle ozbrojené muže vsi bránit dřevěný
most jako skupinu hráče vsi (rozhodnutí – `domain/war/alarm-bridge.ts`; skupina, předání a návrat –
`journey-defence.ts`).

- **Průchod branou** – obránci jsou lidé rodu vsi: zavřenou branou vlastní vsi projdou oba směry
  (`gridForGroup` → `journeyOwnGates`; war.md – Zavřená brána a lidé rodu vsi; plán
  2026-12-12-gate-control – Rozhodnutí plánu 5).
- **Kdy** (`decideBridges` v `journeyAlarmStep` hned po `decideAlarms`) – ves ve varování výpravy
  útočníka (`warnTick` ≤ takt, ne `alarmEnded`), jejíž stojící dřevěný most (`marchBridgesOf`,
  `kind: 'wood'`, výprava ho nepřesekala – `bridgeCuts[].fell`) má některá skupina výpravy pod
  Útokem – i když k pilíři teprve jde. Jednou za výpravu a most: `AlarmVillage.bridges`
  (`{ bridgeId, tick, defend, people? }`, podle `bridgeId`). Bez živých sekáčů nic.
- **Kdo rozhoduje** – `deciderOf` jako při varování: hráč – nic se nezapíše (pošle muže sám
  tlačítkem Útok; až přítomnost propadne nebo vojvoda odejde, rozhodne správce v tom taktu);
  'ask' – ves se zeptá (`askedTick`, jako `decideDomain`); správce – NPC ves a ves bez hráče
  (`owner.playerId` null) most nebrání (`defend: false` – nemají skupiny na mapě).
- **Hodnota** – `bridgeValue` (Útok skupiny na most – Hodnota mostu) nad mřížkou mapy vsi
  (`gridOf`) a stavem `alarmChoices(...).home`: branka dvorce (`villageGate`; ves bez dvorce –
  `villageManor` null – bez hodnoty), směr do hradiště `options.route[1]`, vlastní útočiště
  (`refugeHostOf`) a posily (`CampaignWorld.reinforcementsOf` – nenačtené `MissingData`, svět bez
  portu prázdný seznam). Bez hodnoty – `defend: false` (most nechá padnout).
- **Síla** – `stewardDefends` (`WAR.alarm.defendRatio` – 1,5×): sekáči = `bridgeCutters` (živí lidé
  hostitele `journeyAlarmHost` ze skupin s Útokem na ten most, síla `memberStrength`); obránci =
  ozbrojení lidé vsi doma (`defenderRoster(home, den)` s `armed`, bez hostů; bez těch, které dnes
  odvedl útěk, posel či jiná obrana mostu – `alarmTaken`, a bez obránců v boji nájezdu výpravy na
  tu ves – `raidDefenders`). Slabší, nebo doma nikdo ozbrojený (ves utíká celá) – `defend: false`.
- **Předání** (`defenceAdoption`) – obrana: `out.adoptions` hráči vsi, právě ti obránci, jejichž
  sílu správce měřil (`recruitOf`, bez `foodKg`), stojí u branky dvorce s Útokem na skupinu sekáčů
  s nejvíc živými lidmi (shoda – menší id; `PartyTarget` výpravy útočníka, `villageId` = její
  domov); záznam `defend: true` s `people`. V den rozhodnutí je `alarmTaken` počítá jako odvedené
  (útěk, posel, nájezd ani druhý most je nevezmou podruhé), ode dne nato je ves zná z
  `defence-joined`.
- **Předání** – `UnitAdoption` hráči vsi s `then` `AdoptDefendBridge` (`war-types.ts`):
  `kind: 'attack'`, `target` – skupina sekáčů (`PartyTarget`), `defends` – ves, most a `threat`
  (rod útočníka); lidé nesou klíč předání `AdoptedPerson.defence` (`adoptId` –
  `bridge-defence:<výprava>:<ves>:<most>`, totéž předání podruhé nic – `adopted`). `adoptUnits`
  postaví skupinu u místa předání s útokem na sekáče a `JourneyParty.defends` (`threatDay` = den
  předání); člen nese `JourneyMember.defence`.
- **Ves** – `bridgeDefenceStep` (po `alarmForestStep` v taktu výpravy) pošle za lidi s `defence`
  událost `defence-joined` (`journeyId`, `personIds` – lidé jedné vsi, den předání) a značku smaže.
  Ves (`inbox.ts` – `sendAway`): kdo je doma, je pryč s výpravou bez `fed` (obránci jsou na své
  mapě – ves je živí doma, Rozhodnutí plánu 7) a vrátí se s ní (`away-ends`); kdo je pryč jinde
  (útěk, jiná výprava), zůstane – podruhé nic.
- **Boj** – jako ruční obrana (Útok a boj skupin – `approach`, `openFight`, `nextTarget`); cíl,
  který z mapy obránců odejde, útok ukončí (`endAttack`) – za okraj mapy nepronásledují.
- **Návrat** – dokud na mapě některého hloučku skupiny stojí nepřítel (`enemyOn` z `journey-hide.ts`
  – rod `threat` nebo rod ve válce, fakta `partiesOn`; nenačtená – `MissingData`), `threatDay` se
  posouvá na dnešek; v den `returnDayAfter(threatDay)` jde skupina domů (`turnHome`). Napadená
  skupina (`engaged`) až po propuštění. Dřív jen jako každá skupina – zlom v boji, čekání bez
  rozkazu (`JOURNEY.waitDays`).
- **Hráč převezme** – Jdi, Přes okraj, Domů (`orderParty`), Útok (`aimAt`) i Stráž (`setPatrol`)
  smažou `defends`; návrat domů (`turnHome`) taky. Skupina je obyčejná skupina hráče (pohled
  `PartyView.attack`, `controllable`, čekání neběží).
- **Testy rozhodnutí** – `domain/war/__tests__/alarm-bridge.test.ts` (les za mostem → předání,
  obránci v `alarmTaken` jen ten den, bez hodnoty, posily za mostem a z našeho břehu, posily
  nenačtené – takt čeká, slabší a přesně 1,5×, ves utíká celá, NPC ves a ves bez hráče, kamenný
  a přeseknutý most, hráč u hry a odchod hráče, jednou – vcelku = po 1 / 7 / 40 taktech, dva mosty
  – muži jen k prvnímu, `bridgeCutters`, `raidDefenders`), `application/__tests__/
step-journeys-bridge-defence.test.ts` (worker: nová výprava hráče vsi s obránci, `defence-joined`,
  další kola nic nezdvojí, posily z portu).
- **Testy** – `domain/war/__tests__/journey-defence.test.ts` (`defence-joined` jednou, boj se sekáči,
  odchod sekáčů a návrat druhý den, nepřítel na mapě posouvá den, rozkaz hráče převezme, záměr
  do běžící výpravy, vcelku = po 1 / 7 / 40 taktech), `journey-adopt.test.ts` (předání s Útokem),
  village `core/__tests__/inbox.test.ts` (`defence-joined`), `application/__tests__/expedition-view.test.ts`
  (obránci v pohledu).
- **E2e** – `apps/web/e2e/bridge-defence.spec.ts` (projekt worker): ves B na mapě s řekou
  (`riverMap`), dřevěný most, 6 ozbrojených mužů doma a vojvoda pryč zápisem `away` (rozhoduje
  správce hned); skupina A (3 muži) dostane tlačítkem Útok most. **S posilami** – událost
  `guests-arrive` s Ochranou (příjezd za 30 dní) ze vsi na políčku za mostem (`farSideCell`,
  `villageOnCell` v `e2e/bridge-helpers.ts`): rozhodnutí `defend` s 6 muži, výprava B se skupinou
  6 mužů s Útokem na skupinu A, A v boji výpravy B (`engaged` – worker se pak zastaví): ve scéně A
  bojovníci obou stran a skupina B mezi cizími (`?visitors=`); napadená skupina Útok na most ztratí
  (`engage`), most nepadne (`fell` ani `gone`, žádné `bridge-cut`). **Bez posil** (útěk přes most
  nevede – test hodnotu ověří `bridgeValue` nad `marchGrid`): rozhodnutí `defend: false`, sekání
  zrychlené zápisem jako v `bridge-attack.spec.ts`, most padne, obránci mostu žádní (výprava B
  vznikne i tak – ženy utečou do lesa jednotkami). Rozhodnutí a napadení přijdou v témže taktu jako
  Útok (pár taktů po něm) – test čeká na zpracování záměru (takt bodu), ne na uložený Útok na most.

## Brány správcem (plán 2026-12-12-gate-control – `domain/war/alarm-gates.ts`)

Martin 12. 12. 2026: „Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že příchozí mají
nepřátelské úmysly“ (fortifications.md – Kdo zavírá bránu).

- **Zavře** – `decideVillage` (`alarm-steward.ts`), když za ves při varování rozhoduje správce, po
  poslovi a útěku zavolá `stewardShutGates`: ves s bránou, o které správce rozhoduje
  (`stewardHasGate` – použitelná brána nezavřená hráčem; `gateUsable` – stojí na postaveném dílu),
  dostane `steward-gates { closed: true }` na dnešek a varování záznam
  `AlarmVillage.gates = { day, tick, threatDay }` (volitelné). Rozhoduje jednou – záznam už je,
  hráč u hry nebo 'ask' → nic.
- **Překryv** – ves událost použije nejpozději další den; do té doby platí zavření ve výpravě
  útočníka hned: `journeyTick` nastaví `ctx.gatesShut` = `stewardGatesShut(s.alarm, ves, den)`
  (záznam bez `opened` a `den ≤ gates.day + 1`), `gridOf` / `mapGrid` pak berou ves z
  `withGatesShut` (paměť klíčem `:shut`) a `battleFieldOf` opevnění z ní (`ctx.forts` klíčem
  `:shut`) – boj začne se zavřenými branami. Lidé vsi (posel, průvod útěku – `alarmOwnGates`,
  obránci mostu – `journeyOwnGates`) jdou i přes překryv s branami své vsi otevřenými (`gridOf`
  bere překryv jako zavřenou bránu).
- **Otevře** – `stewardGatesStep` v `journeyAlarmStep` po `decideBridges`: dokud na mapě vsi stojí
  nepřítel (`enemyStays` – hlouček výpravy s živým mužem, nebo `othersStay`: skupina jiné výpravy
  z `partiesOn` téhož rodu, nebo výpravy, kvůli které správce brány té vsi také zavřel – fakta
  `PartyPresence.shutGates` z jejího bodu, záznamy `gates` bez `opened`; nenačtená – `MissingData`),
  `threatDay = s.day`; v den `returnDayAfter(threatDay)` pošle `steward-gates { closed: false }`
  a zapíše `opened`. Výprava skončila dřív (`journeyAlarmEnd` → `stewardGatesEnd`) – otevření na
  `max(dnes, returnDayAfter(threatDay))`, nestojí-li na mapě vsi taková jiná výprava (`othersStay`
  – tu nechá jejímu varování; výprava se `shutGates` má vlastní záznam, otevře tedy ona). Dva
  nepřátelé na mapě: brány otevře až den po odchodu posledního; skupina, kvůli které správce
  nezavřel (ves o ní neví), otevření nezdrží (návrh Clauda). Všechny konce výpravy (Domů, konec nájezdu, dezerce,
  smrt či zajetí posledních lidí, `all-home` po Začít znovu) vedou přes `settleDone` / zánik domova
  do `stepJourney` → `journeyAlarmEnd`; takt platí, až doběhne i ten – čeká-li konec na data
  (`partiesOn` v `stewardGatesEnd` se v kole workeru ptá na mapu vsi poprvé – `MissingData`), takt se
  po dočtení spočte znovu (dřív zůstal stav `done` bez událostí taktu – otevření i `away-ends` se
  ztratily a brány zůstaly zavřené napořád). Začít znovu po konci hry výpravu ukončí bez dopočtu
  (`restartGame` – `endJourneyAtHome`): otevření pošle sám (`journeyAlarmLeft` → `gatesLeftShut`,
  ref `journey:<id>:restart-gates:<ves>`, den `max(dnes + 1, returnDayAfter(threatDay))`) spolu
  s návratem poslů a příchodem uprchlíků (Varování vsí před skupinou – Takt).
- **Ves** – `steward-gates` (`inbox.ts` → `stewardGates` v `fortification/gate-state.ts`): zavře
  použitelné otevřené brány (`closed: 'steward'`), otevře jen zavřené správcem; brána hráče
  zůstane. Idempotentní.
- Testy `war/__tests__/alarm-gates.test.ts` (zavření, překryv v mřížce a boji, posel vyjde, lidé vsi
  projdou, hráč u hry nic, po kouscích, otevření po odchodu a na konci výpravy, použití ve vsi;
  `workerRounds` – kola jako ve workeru s dočítáním `partiesOn`: přechod na jinou mapu, Domů,
  `all-home`, smrt na mapě vsi, `gatesLeftShut`; jiná výprava se `shutGates` na mapě vsi zdrží
  otevření, cizí bez něj ne), `party-presence.test.ts` (`shutGates` ve faktech) a
  `restart-game.test.ts` (discard otevře brány cizí vsi; poslové a uprchlíci cizích vsí dojdou).

## Převedené tažení (plán 2026-12-06-groups – Úloha B10 – domain/war/campaign-to-journey.ts)

Běžící tažení mimo boj a nájezd převede worker na výpravu se stejným id (`docs/code/war.md` – Převod
tažení na výpravu): každá skupina tažení je skupina výpravy, domovská ves je shromaždiště, lidé nesou
jídlo tažení rovným dílem (`foodKg`) a kořist (`lootKg`, `lootFood`, `herd`). Ve vsi mají lidé dál
`away: campaign` s `refId` = id výpravy – `isJourneyAway` je počítá jako výpravu (příkazy, koně, lov,
`onExpedition`), `away-ends` je vrací podle `refId`. Lidé bez narození jedí jako dospělí.

## Skupina s NPC velitelem (plán 2026-12-06-groups – Úloha B7 – `domain/war/journey-npc.ts`)

groups.md – body 12d a 13, Doplnění při Úloze B7. Skupinu s `JourneyParty.npcLead` (`personId` –
člověk výpravy) vede NPC velitel: na ves útočí jako tažení vedené NPC, hráč mu dává rozkazy jen celé
skupině. Zakládá ji svolaný NPC vojvoda, který přijde s muži sám (12d, 12e – příkaz `muster`
s `npcLead`, Svolaní muži níž).

- **Rozkazy hráče** – `npcLedRefusal(s, kind, people)`: výběr zasáhne skupinu s NPC velitelem jen
  zčásti, nebo jí dává jiný příkaz než `order` (Jdi, Přes okraj, Domů), `attack` a `patrol` (Stráž) →
  jméno velitele (`leadMember` – i padlého), jinak null. `journeyTick` pouští záměry hráče výpravy
  přes `npcCommands`: odmítnutý se zahodí; Jdi, Útok a Stráž výběru s celou NPC skupinou i dalšími
  lidmi se rozdělí – každá NPC skupina dostane týž příkaz zvlášť (výběr celé jedné skupiny si nechá
  její id – `gatherParty`, takže `npcLead` zůstane), ostatní lidé a rekruti s vozy zbytek. Cizí
  záměry (`defend`, `alarm`) i příkazy kroku beze změny. Use-case `select` (`expedition.ts`) odmítne
  dřív, než se cokoli zapíše: `npc-led` s textem „Vede je {jméno}.“ (`ExpeditionRefused.text`; web
  `expeditionReason` bez textu „Vede je jiný.“).
- **Nájezd** – `npcRaidLead(s, raid)`: první skupina nájezdu se živým velitelem mezi útočníky
  (`raid.people`). `raidHostOf` mu dá velení (`commander` = velitel, `liveCommand` false – vzdané
  šlechtice zajme vždy, obyčejné podle Pobít / Odvést / Nechat skupiny, jako tažení vedené NPC).
  `raidStep` před `raidTick` volá `npcRaidOrders(s, raid, host, ctx, capacityKg)` (nosnost
  `capacityOf`): důvod obratu → `turnBack` (ústup – `leaveBattle`), konec nájezdu a NPC skupina
  `turnHome`; jinak v běžícím boji `npcControl` (řízený je jen `npcLeader` – jako `syncControl`
  tažení, i jako `RaidHooks.syncControl`) a záměry `npcRaidIntents` (`npc-commander.ts`): `strike`
  a `march` velitelovu bojovníkovi (`commandFighter`), `plunder` (boj `attackers` + `plundered`),
  `set-order` (`setGroupOrder` – dovnitř průchodem), `turn-back`. Velitel, který přišel do běžícího
  boje s další skupinou (`joinRaid`), se stane velitelem boje (`BattleState.commander`). Skupiny hráče
  v témže nájezdu se drží velitele (`follow-leader`).
- **Obrat** – `npcTurnReason(s, p, world, raid)` (tytéž meze jako tažení – `WAR.npc`): bod zlomu
  skupiny velitele v boji nebo padlá či v boji prchající polovina lidí skupiny (`routed`), kořist
  jídla dosáhla nosnosti nájezdu (`arrived`), jídla zbývá jen na cestu domů (`supplies` –
  `foodDaysLeft` skupiny proti dnům chůze domů vzdušnou čarou, `walkDays` od hloučku velitele).
- **Padne-li velitel** (groups.md – Padne-li velitel; Martin 11. 12. 2026) – `npcSuccession(s, world)`
  v `journeyTick` před čekáním skupin: skupina, jejíž velitel padl nebo z ní odešel (`npcLeaderOf`
  null), hledá dědice – `successorOf` ve stavu domovské vsi velitele (`world.villageAt`, bez velitele
  samotného). Je-li dědic živý člověk v jejích hloučcích, `npcLead` = dědic a skupina plní hráčovy
  rozkazy jako dřív (platí i v nájezdu – `npcRaidLead` ho najde další takt). Jinak se nastaví
  `JourneyParty.npcLeaderless` (volitelné – starší výpravy ho nemají): hloučky se zastaví (`goal`
  null, mimo nájezd a boj) a `arrivedTick` = takt pádu, takže po `JOURNEY.waitDays` (3) bez rozkazu
  jde skupina domů obyčejným čekáním; rozkazy hráče `npcLeaderlessRefusal` odmítne dřív než
  `npcLedRefusal` (`select`: `npc-led`, text „Nemají velitele.“), bránit se smí jako každý. Ves bez
  spočteného dne počká na další takt.
- **Mimo nájezd** – `npcStep(s, world)` v taktu po čekání skupin: skupina se živým velitelem se obrátí
  ze stejných důvodů jako tažení bez boje (půlka lidí, jídlo jen na cestu domů); skupina bez velitele
  (`npcLeaderless`), na cestě domů, v nájezdu a napadená se nepočítá. V boji skupin (útok na skupinu,
  obrana) bojuje každý sám jako u skupiny hráče.
- **Po nájezdu** – zlomená skupina jde domů; skupina hráče po výhře stojí a čeká na rozkaz (Rozhodnutí
  plánu 7). Skupina se živým NPC velitelem, která ves vyhrála (i `plunder`), dostane od `finishRaid`
  `JourneyParty.npcRaided` (`villageId`, `done`, `at`) a bere budovy vsi (plán Dobývání budov –
  Úloha 9; building-capture.md – NPC velitel; Rozhodnutí plánu 14, `domain/war/journey-npc-plunder.ts`):
  `npcPlunderStep` (v `journeyTick` hned za `npcStep`) vybere budovu v pořadí `CAPTURE.npcOrder`
  (kostel, dvorec, dílny, obydlí; `enterableBuildings`), v druhu tu s nejbližšími dveřmi k hloučku
  velitele (`houseDoor`, `churchDoorOf`; remíza nižší id), i s lidmi uvnitř, a pošle ji Útokem `enter`
  (`BuildingTarget` / `ChurchTarget` s `mode: 'enter'` a `raided` – boj u dveří jako u hráče).
  Skončí-li útok, naloží u budovy `at` (do `WAR.burn.reachM` od místa útoku) její vybavení –
  `takeGoodsHere` s `only: [at]` a zbožím v pořadí `npcGoodsOrder` (mince a zlato napřed, pak cena
  `groupTradeOffer` ÷ `carryKg`, remíza `TRADE_GOODS`; suroviny ne) – a zapíše ji do `done`; budova,
  ke které nedošli, nebo prohraný boj – do `done` bez nakládky. Plno (`roomForPurchase`), nic dalšího,
  ztráty (`routed`), ves zanikla – `turnHome` a `npcRaided` zmizí. `npcStep` skupinu s `npcRaided`
  nevrací pro jídlo na cestu (jí z budov vsi). Nezapaluje. `takeGoodsHere` s `only` odečítá už vzaté
  od všech budov k dispozici a teprve pak vybírá (jinak by se vzaté z jiné budovy odečetlo ze zvolené).
- Testy: `war/__tests__/journey-npc-plunder.test.ts` (pořadí budov, odvoz od nejcennějšího za kg, bez
  zapalování, boj u dveří, skupina hráče stojí, po kouscích), `war/__tests__/journey-npc.test.ts` (slabší ves napadne a vyhraje, velitel boje řízený
  NPC, po kouscích; slabší skupina se obrátí bez boje, skupina hráče bojuje; silná ves za palisádou –
  jen, co je venku; silnější skupina u palisády – brána proseknutá, dovnitř, výhra; jídlo jen na cestu
  domů, padlý velitel; rozkaz části, Osedlat, výběr s dalšími lidmi),
  `application/__tests__/expedition-npc.test.ts` (`npc-led` s textem, nic se nezapíše; Jdi celé
  skupině projde).

## Svolaní muži (plán 2026-12-06-groups – Úloha B8 – `domain/war/journey-muster.ts`, `application/summons-muster.ts`)

groups.md – body 12, 12d a 12e, Doplnění při Úloze B8 (Martin 6. 12. 2026: „Tam záleží, jestl ivazal
jen pošle muže a nebo je sám vede“). Svolaní muži jdou jako nová skupina výpravy – příkaz `muster`
(`JourneyCommand`; přijme ho jen výprava od svého hráče, z webu nejde).

- **Příkaz** – `musterParty(s, command, out)` (`journey-parties.ts`): `homes` přidá do `homes`
  výpravy (`addHome`), noví lidé `recruits` (kdo ve výpravě už je, se přeskočí) tvoří novou skupinu
  – stojí u dvorců svých vsí (`joinAtHome`), nebo všichni na místě `at`; `npcLead` mezi nimi dá
  skupině `JourneyParty.npcLead`. Rozkaz `order` jde od místa velitele (jinak prvního); rozkaz, který
  neplatí, se zahodí a skupina stojí. `newMusterJourney(input, command, clock)` – nová výprava jen
  se svolanými (`newJourney` bez lidí, prázdná skupina 0 se zahodí).
- **Vede je sám** – `musterMen(deps, { playerId, men, targetVillageId, npcLead?, home?, serviceDays? })`
  (`MessengerDeps`): místo vsi srazu a vsí mužů (`journeyPlaceOf` – sídlo s místem na mapě světa, dvorec
  `journeyHome`); muži doma a zdraví (`away` žádné, ne `isInjured`, číslo, které ve výpravě má
  člověk jiné vsi, ne) odejdou s výpravou (`away` `journey`), rozkaz Jdi k dvorci vsi srazu. Běží-li
  výprava hráče (`activeIn` s vsí `home`), záměr `muster` (takt jako posel – den po `lastDay` vsí
  - `INTENT_LEAD_TICKS`), jinak `newMusterJourney` s domovem `home` (chybí – ves prvního muže).
    Vrací, kdo vyrazil; null – skupina jít nemůže (ves nebo sraz bez místa, souběh výpravy) a lidé
    mají zpět dřívější `away` (`comeBack`). Hráč-vazal – jeho výprava; NPC vojvoda – výprava hráče,
    který svolání drží (`Dialog.playerId`), domov nové výpravy ves srazu. Skončí-li výprava dřív, než
    se záměr `muster` provede, muži jsou hned doma bez dalšího (`strandedIntents` – Posel, Výprava
    skončí dřív).
- **Koně doprovodu** (groups.md – 12l) – `musterMen(…, escort)`: při odchodu (v zápisu vsi `join`)
  dostanou muži doprovodu, kteří opravdu jdou, volné jezdecké koně vsi (`mountEscort` – v pořadí
  `escort`), takže jsou ve výpravě jezdci jako muži rodu (`recruitOf` – `horseId`; osedlání jako
  každý jezdec). `assignRiders` pár koně s člověkem mimo rodinu nechá, dokud je ten člověk
  s výpravou (`isJourneyAway`); po návratu se kůň uvolní a ves ho přidělí jako dřív.
- **Muži ze služby** – `leadServiceMen(deps, { playerId, villageId, men, order })`: pán vezme hosty
  své vsi druhu `service` (jen majitel sídla vsi; kdo hostem není, se přeskočí) do své výpravy –
  stojí u dvorce jeho vsi (`at`), jdou podle rozkazu; doma `away` `journey` místo `service`, pánova ves
  je přestane živit (`dismissGuests`). Ztráty, smrt i Domů jdou do vsi vazala (Lidé z víc vsí). Web
  ho volá z panelu války – sedlo `war-service-lead` vezme všechny hosty `service` zobrazené vsi,
  rozkaz Jdi k dvorci (war.md – Svolání, web); scéna hosty ve výběru dál neukazuje.
- **Doba služby** (groups.md – 12k; Martin 8. 12. 2026: „Ano“ na návrh Clauda; `journey-service.ts`) –
  `musterMen(…, serviceDays)` (odpověď na svolání – dny svolání) dá příkazu `muster` `serviceDays`
  a `musterParty` novým lidem `JourneyMember.serviceDays`; `leadServiceMen` dá každému `JourneyRecruit`
  `serviceUntil` = `Guest.untilDay` hosta (služba skončí, kdy by skončila u hosta) a `musterParty`
  ho přenese na člověka. `serviceStep(s)` (v taktu po příkazech, před čekáním): člověk se
  `serviceDays`, jehož hlouček poprvé stojí (`arrived`), dostane `serviceUntil` = dnes + dny; komu
  služba skončila (`s.day ≥ serviceUntil`), jde domů – skupina jen ze svolaných `turnHome`, jinak
  z každého hloučku nová skupina (celý hlouček, odcházejí-li všichni jeho živí, jinak nový hlouček
  na stejném místě), vždy `JourneyParty.serviceOver` (rozkazy neplatí – `chosenMembers`); zbytku
  skupiny začne čekání znovu (`arrivedTick`). Skupinu v boji (`engaged`, `joining`, běžící boj
  skupin `fights`, nájezd `raids`) služba nepřeruší – domů jde po boji; útok, který boj ještě
  nezačal, skončí (`turnHome`). `waitsForService(s, p)` – skupina se svolaným, kterému služba
  běží (nebo ještě nezačala), nečeká `JOURNEY.waitDays` – pohled `waitDaysLeft` je u ní null
  a `PartyView.serviceUntil` nese nejdřívější konec služby členů; výběr lidí ve scéně ho ukáže
  přesýpacími hodinami s datem (`SelectionDetails.serviceUntil`, `selection-people-service`).
- **Testy** – `war/__tests__/journey-muster.test.ts` (NPC vojvoda od svého dvorce do vsi srazu,
  záměr do běžící výpravy a rozkaz části zahozen, muži ze služby u pána a Domů do své vsi; služba –
  skupina nečeká 3 dny, s koncem služby domů a rozkazy neplatí, muž ze služby odejde ze skupiny
  pána), `application/__tests__/summons.test.ts` (vede je sám, NPC vojvoda vede, pán vezme muže ze
  služby; `serviceDays` a `serviceUntil` v příkazu).

## Posel (plán 2026-12-06-groups – Úloha B15 – `domain/war/journey-messenger.ts`, `application/messengers.ts`)

- **Proč** (groups.md – bod 27; Martin 6. 12. 2026: „Posel je vždy skutečný člověk se zprávou“, „A musí
  být vidět ve scéně“) – dotaz na kováře (`smith-ask`), dotaz na partnera (`kin-ask`) a ohlášení
  hotové zakázky (`order-ready`) nese člověk vsi po mapách; zpráva přijde, až dojde.
  Totéž nese i svolání vazalů napadeného (`callVassals` – docs/code/war.md – Druh útoku při doručení boje).
  Událost `help` (žádost o pomoc pánovi, `askLordForHelp`) doručí krok výpravy jako `summons` (`helpArrived`,
  `helpByPost`); chycený posel ji ztratí.
- **Stav** – `JourneyParty.messenger` (`JourneyMessenger`): cílová ves `to` (`CampaignVillage` – dvorec
  na její mapě), zpráva `mail` (`JourneyMail` = událost schránky bez dne), `caught` (napadený),
  zprávy vsi `tidings` (news.md – Pravidla 2; doručí je `messengerTidings` se zprávou – news.md
  v docs/code – Posel). Příkaz `{ kind: 'messenger', recruit, to, mail, tidings? }` – jen od majitele
  výpravy (pošta), hráč ho poslat nemůže (`bodyOf` v `expedition.ts` ho nestaví).
- **Vznik** – `newMessengerJourney(input, start, clock)`: výprava se skupinou 0 o jednom člověku
  a rozkazem Jdi k dvorci cílové vsi; `addMessenger(s, command)` (krok – příkaz `messenger`): nová
  skupina a hlouček doma (id z `nextId`), týž rozkaz; člověk, který už ve výpravě je, nic.
- **Krok** (`journeyTick`): před pohybem `messengerTick` – jezdec s `horseId` nasedne (`journey-horse`
  domů), napadený (`engaged`) dostane `caught`, po boji nebo při návratu bez zprávy přestane být
  poslem (napadený jde domů hned – `turnHome`). Tempo `partyStepM` × `messengerPace` –
  `TRAVEL.messengerSpeedup` (2) pro posla se zprávou; sníh jako u každé skupiny (`marchSpeed` –
  `WAR.snowPace`). Po pohybu `deliverMessages`: všechny hloučky
  skupiny stojí na mapě cíle (`arrived`) → zpráva do `out.events` na den taktu (`ref` zprávy –
  opakované doručení nic nezdvojí), `messenger` zmizí a skupina jde domů krokem (`turnHome`).
  Rozkazy hráče posla neodkloní (`chosenMembers` – skupina s `messenger` neposlouchá; pohled
  `controllable` false). Za války ho vidí vsi nepřítele jako každou skupinu (varování – bod 9).
- **Svolání** (Úloha B9 – war.md, Svolání) – zpráva `{ kind: 'summons', vassalageId, key }`
  (`MarketMailBody`; `applyInboxDay` ji jako `travel-leg` přeskočí): `deliverAll` v `step-journeys.ts`
  ji do schránky vsi nedá, ale předá `summonsArrived` (`StepJourneysDeps.summons`, worker
  `stewards.summons`; bez něj se zahodí). Chycený posel se svoláním (`messengerTick` – první takt
  s `engaged`) pošle jednou událost `summons` s `caught` (ref `<ref>:caught`) – pán se to dozví.
  Totéž (i u `help`) při návratu nedoručeného posla bez boje (`phase` `returning` s poslem – hlídka
  ho vrátila, cesta neprošla, dezerce) a když skupina posla zmizí (všichni padli nebo dezertovali –
  `afterLosses` → `messengersGone`): jinak by svolání zůstalo `carried` do konce války.
- **Kdo jde** – `pickMessenger(state, day, villageId)` (návrh Clauda): nejmladší vesničan 16–44 let
  pěšky (bez koně), jinak nejmladší muž rodu (s koněm, má-li ho – `expeditionRecruit`), jinak
  nejmladší, kdo smí na výpravu (od `JOURNEY.minAge`); vojvoda (`currentLord`) ne; nikdo – null.
- **Pošta** – `deliverVillageMail` (village-trade.md – Pošta mezi vsemi) s `VillageMailDeps.messengers`:
  zprávu `isQuery` do živé vsi pošle `sendMessenger(deps, odesílatel, zpráva)` → `sent` (zpráva
  z `outbox` zmizí, do schránky cíle ji zapíše krok výpravy), `nobody` (nikdo – zpráva se zahodí),
  `unreachable` (ves či cíl bez místa na mapě světa, odříznutá nebo spící ves, rod hráče chybí,
  souběh zápisu výpravy) → jako dřív po dnech cesty (`VillageMail.day`). Bez `messengers` (testy) vše
  jako dřív.
- **Use-case** `sendMessenger` (`messengers.ts`): výprava držitele vsi (`settlement.ownerId`);
  běží-li z vsi výprava a nese-li už tutéž zprávu, `sent`; domov z běžící výpravy, jinak dvorec vsi
  (`journeyHome` z krajiny `cells.mapOf`), cíl = dvorec cílové vsi. Ves (`editVillage`) vybere posla
  a pošle ho pryč (`away` `journey` s id výpravy – domů s `away-ends`). Vyrazí ráno dne
  `lastDay + 1` vsi (`realTimeOfMilliDay`) – ne podle hodin workeru: běžící výprava dostane záměr
  `messenger` (nejdřív za svým bodem + `INTENT_LEAD_TICKS`), jinak vznikne nová (`create`); nevyjde-li
  zápis, posel je zase doma (`comeBack`) a `unreachable`. Záměr nese `postDay` = `mail.day` (den,
  kdy by zprávu donesla pošta); svolání (`carry` v `summons.ts`) dává do `mail.day` den pošty
  (`postDay`) předem.
- **Výprava skončí dřív** (návrh Clauda) – `strandedIntents(s, intents, tick, out)`
  (`journey-stranded.ts`), volá ho `stepJourney` v taktu konce výpravy: záměry `messenger`
  a `muster` hráče výpravy z taktu konce a pozdější (krok dostává i budoucí záměry – `intentsAfter`)
  se už neprovedou – vsi jejich lidí dostanou `away-ends` s `personIds` na den po konci (ref
  `journey:<id>:stranded:<seq>:<ves>`) a zpráva posla jde poštou v den `max(postDay, den po konci)`
  (událost se `ref` zprávy). Svolání s dnem za dnem bodu (`deliverAll` v `step-journeys.ts`) se
  neotevře hned, ale dostane `arrivesDay` (`summonsByPost` → `DialogRepository.patchCarried`)
  a otevře ho `stepSummons` po dnech cesty. Souběh – záměr zapsaný během dopočtu konce za taktem
  konce: konec výpravy ukládá s `seenIntents` = všechny záměry za bodem (`saveCheckpoint` je u
  `phase: 'done'` počítá bez horní meze) → `stale` a další kolo záměr vidí; po uloženém konci
  `addIntent` vrátí null (`comeBack`).
- **Složení** – `createGameDeps` (`packages/server`) dává `GameDeps.messengers` (vsi, sídla, rody,
  výpravy, mapy `createCampaignCells` bez stezek – stačí krajina pro dvorec, `currentWorld`, seedy,
  `randomUUID`); worker i web ho předávají poště beze změny (`advanceWorldStep` a další).
- **Testy** – `domain/war/__tests__/journey-messenger.test.ts` (běží k cíli, zpráva až s ním a domů,
  dvakrát rychleji, rozkaz hráče ho neodkloní, napadený zprávu nedonese, příkaz do běžící výpravy,
  vcelku = po kouscích, výprava skončí dřív než záměr), `journey-muster.test.ts` (totéž pro
  `muster`), `application/__tests__/messengers.test.ts` (pošta: posel místo zprávy, záměr do běžící
  výpravy s `postDay`, nikdo – zpráva nejde, ves bez políčka světa po dnech cesty),
  `step-journeys.test.ts` (záměr zapsaný během dopočtu konce – `stale`, pak posel doma a pošta),
  `summons.test.ts` (`summonsByPost`).

## Přepadení karavany (plán 2026-12-06-groups – Úloha B14 – `domain/war/journey-caravan.ts`, `application/caravan-presence.ts`)

groups.md – bod 24 (Martin 6. 12. 2026: „Ano smí“) a Doplnění při Úloze B14 (návrhy Clauda).

- **Cíl** `CaravanTarget` (`{ kind: 'caravan', key, cell }` – část `FightTarget`). Use-case
  (`verifyCaravan` v `expedition.ts`, vstup `{ caravanKey }`): karavana právě projíždí mapu vůdce
  výběru (`caravanPresencesOn` v okamžiku příkazu) a nedrží ji boj jiné výpravy, jinak `no-target`;
  jen tlačítkem Útok (bez něj `not-at-war` – karavana není rod). Válka ani `attacks` nevzniknou.
  `ExpeditionDeps.caravanWorld` a `StepJourneysDeps.caravanWorld` (`caravans`, `worldSeed`) – bez nich
  karavana cílem není.
- **Fakta kroku** `CampaignWorld.caravansOn` (`LoadingDeps.caravans` – `caravanPresencesOn` v čase
  `toTick` kola, mapy jako `partiesOn`): `CaravanPresence` – osa (`prev`, `next` → `caravanMapPath`),
  podíl osy `along` (den ve vsi v půli osy – `caravanAlong`), náklad a mince v ruce, `held` (boj jiné
  výpravy). Poloha `caravanPos(krajina, fakta)`.
- **Boj** (`fightTick` → `approachCaravan`, `caravanRaidStep`): skupina jde za místem karavany,
  v dohledu (`inSight`) otevře `JourneyCaravanRaid` (`JourneyState.caravanRaids`) – útočníci
  `attackersOf` jako boj skupin, kupci `caravanGuards` (`CARAVANS.people` × `CARAVANS.guardStrength`
  0,6, šik `rankSpot` u karavany, `d:1…8`), náhoda `caravan:<id>`, propis `syncAttackers`. Další
  skupina výpravy se k běžícímu přepadení přidá (`joinCaravanRaid`). Jdi / Domů / jiný Útok z boje
  vyvedou (`leaveFights`); konec výpravy uprostřed boje (`abandonFights`) boj ukončí bez kořisti.
- **Konec** (`finishCaravanRaid`): `to` (herní tisíciny dne). Vyhráli útočníci – `robbed`, kořist
  `takeCaravanSpoils` do stáda výpravy (`JourneyHerd.goods`): vozy `CARAVANS.carts` (čtyřkoláky)
  a voli `CARAVANS.animals` (`trainedOxen`), mince v ruce a zlato celé, zboží nákladu do nosnosti vozů
  karavany, lidí a vozů skupin po druzích v pořadí `TRADE_GOODS` (zbytek odjede s kupci); otroci
  karavany jako odvedení (`herd.people`, pohané – `ledSlave`, doma dál otroci). Kupci, kteří se
  vzdali (pod 50 zdraví), a ranění na bojišti jsou zajatci skupiny (`captureMerchants` – plán
  2026-12-08-captives-forest-herds, Úloha 5): `takeCaptives` bez domova (`home` null – 3 dny bez
  rozkazu odejdou ze světa), snímek `ledMerchant` (křesťan – Martin 8. 12. 2026: „Kupci jsou vždycky
  křesťané“) s číslem z `nextId` (ves `caravan`), věznitel ves prvního hloučku přepadení; vzdaný
  kupec mezi uprchlými (`fled`) není. Starší bod s volbou (`surrendered`) po staru: ranění kupci při
  Odvést jako odvedení (`herd.people`, doma svobodní – `enslaveLed`), Pobít a Nechat nikoho
  nevezmou. Skupiny stojí. Vyhráli kupci – zlomení jdou domů
  (`turnHome`), karavana jede dál. Domů jde kořist v `campaign-return` (`RaidLoot.goods` → `addGood`
  v `applyCampaignReturn` – vozy nové, voli do ohrad, mince do měšce vsi).
- **Svět karavan** (village-trade.md – Karavany kupců – svět, Přepadení): záznam zůstává ve stavu
  i po boji (bez `battle`); `stepCaravans` čte zdržení `journeyCaravanHolds` (běžící výpravy) –
  karavana v boji stojí (`frozen`), po boji další vjezd o `to − from` později (`MerchantCaravan.holds`
  – idempotentně), přepadená svět opustí. Pohled `caravansOnCell` (s `journeys`) a fakta
  (`cellCaravanHolds` – výpravy na mapě) posunou čas karavany `caravanClock`; v boji `held`,
  přepadená chybí.
- **Web** (`apps/web`): hráč vybere své lidi, tlačítkem Útok a klikem na karavanu (vůz, pomocník –
  `LandscapeScene.caravanAt` → `SceneWarView.caravanHit`, jen `kind: 'caravan'` z `pickTraveller`)
  pošle `{ kind: 'attack', target: { caravanKey }, force: true }` (`caravanAttackTarget`
  v `scene/journey-orders.ts`, vstup `parseExpeditionInput` – klíč 1–64 znaků, nic navíc); kurzor
  zaměřování jako u jiných cílů (`ATTACK_CURSOR`), důvod odmítnutí serverem u kurzoru. Pravé
  tlačítko na karavanu zůstává „Jdi sem“ (`useExpeditionOrders` – `targetAt` bez `force` karavanu
  nevrací). **Pohled boje** `ExpeditionView.caravanRaids` (`CaravanRaidView` – `caravanRaidViews`
  v `application/expedition-view.ts`: běžící boj strany útočníka, `caravanRoster` ve
  `fight-roster.ts` – útočníci `a:` se skupinou a vsí, kupci `d:` s `caravanKey`, `FighterSeat.caravanKey`);
  `sceneFightOf` / `sceneFightSeatsOf` ho kreslí jako boj skupin (`setJourneyFight`), skupiny
  přepadení kreslí boj, ne hloučky (`sceneJourneysOf`). Kupec v boji je cíl Útoku na karavanu
  (`attackTarget` – `JourneyHit.caravanKey`, jen tlačítkem Útok). **Karavana ve scéně** – `heldMs`
  (`TravellerOnCell`, `travellersOnCell` z `CaravanOnCell.held` – okamžik pohledu): scéna ji kreslí
  stát, kde v tu chvíli byla (`travellerHead`), s vozy a spřežením bez pomocníků (kupce kreslí
  boj); přepadená v pohledu chybí. Web předá pohledu `journeys` (`lib/travellers.ts`), začátek
  a konec přepadení na mapě (`caravanRaidsKey`) seznam načte hned (`useTravellers` / `useMapCaravans`
  – `refresh`). **Cizí mapa** – `GET /api/travellers?map=x,y` (`caravansOnJourneyMap`: jen hlouček
  hráče přímo na mapě – `partyOnCell`, jen karavany kupců), `ForeignJourneyScene` je předá scéně.
  Testy `lib/__tests__/expedition-input.test.ts`, `scene/__tests__/journey-orders.test.ts`,
  `lib/__tests__/journey-scene.test.ts`, `journey-view.test.ts`, `travellers-view.test.ts`,
  `scene/__tests__/travellers.test.ts`, `use-expedition-orders.behavior.test.tsx`, jádro
  `application/__tests__/caravan-raid.test.ts` (`heldMs`, pohled boje) a `fight-roster.test.ts`;
  e2e `e2e/caravan-raid.spec.ts` (karavana zapsaná do `merchant_caravan` na cizí mapě, skupina u ní,
  Útok ve scéně, boj, kupci sražení zápisem do bodu – jen při zastaveném workeru a s taktem o jeden
  dál –, kořist ve stádu, karavana zmizí z pohledu – záznam světa smaže až další krok karavan –, Domů
  – kořist ve schránce vsi; výprava běží dál (sražení kupci jsou zajatci a stojí na místě boje),
  takže ves drží její mez – při zastaveném workeru se schránka přesune na mez (`throughDay`) a ves
  ten den dopočte znovu: vozy a mince ve vsi).
- **Uprchlí kupci** (news.md – Přepadení karavany, bod 1; plán zpráv 2026-12-08 – Úloha 4;
  docs/code/news.md – Přepadení): `finishCaravanRaid` zapíše `JourneyCaravanRaid.fled` (útěk z boje
  a ranění, které skupina nechala); uprchlík jde po mapách do nejbližší vsi jako karavana s klíčem
  `refugee:<klíč>` a `CaravanPresence.people` (`caravanGuards` s počtem) – Útok na něj je přepadení
  karavany; vyhraný bez útěku ho chytí. Místo boje `JourneyCaravanRaid.at` (kde karavana stála při
  přepadení – `caravanPos`; `openCaravanRaid`) jde se zdržením (`CaravanHold.at`) do stop přepadení
  – stopy vidí jen ten, kdo projde do 150 m (docs/code/news.md – Přepadení, Do 150 m).
- **Testy** – `domain/war/__tests__/journey-caravan.test.ts` (přiblížení a boj v dohledu, kupci
  a síla, bez války, vítězství s kořistí, vzdaní a ranění kupci zajatci, starší bod – odvedení
  kupci svobodní křesťané, porážka, karavana mimo mapu či držená, vcelku = po kouscích,
  nosnost), `application/__tests__/caravan-raid.test.ts` (zdržení ve světě, čas karavany, fakta
  a pohled).

## Předání jednotek jinému hráči (plán 2026-12-08-captives-forest-herds – Úloha 2 – `domain/war/journey-adopt.ts`, `application/unit-adoption.ts`)

groups.md – Zajetí, les a dobytek – rozhodnutí plánu 3. Společný základ pro lidi, kteří přestanou
patřit jedné výpravě a přejdou k jinému hráči (uprchlý zajatec domů; později útěk do lesa
a cizí stádo). Kdo předání vytvoří, pošle i událost do vsi – tady se jen postaví nová skupina.

- **Tvar** (`war-types.ts`) – `UnitAdoption { playerId, villageId, tick, body }`: komu, ke
  které vsi výprava patří (`JourneyRepository.activeIn`; domov nové výpravy) a takt výpravy, která
  lidi předala. `AdoptBody { kind: 'adopt', adoptId, cell, pos, people, then?, animals?, herder? }`
  (kusy dobytka – Cizí stádo) je zároveň příkaz
  `JourneyCommand`; `AdoptedPerson { recruit, home, escapee?, captive?, health?, refuge?, defence? }`
  – `home` je dvorec vsi člověka (zajatci se domov výpravě nepřidá – Zajatec jako jednotka).
  `then` je „Domů“, „Vejít do lesa“ (`AdoptEnterForest` – útěk při varování) nebo Útok na skupinu
  (`AdoptDefendBridge` – Obrana mostu správcem).
  Výstup: `TickOut.adoptions`, `JourneyStep.adoptions`, `LoadedStep.adoptions`,
  `CampaignOutbox.adoptions`.
- **Příjem** – `adoptUnits(s, body, tick)`: `adoptId` v `JourneyState.adopted` – nic (doručení po
  pádu); jinak domov každého (`addHome`), nová skupina s jedním hloučkem na `pos` mapy `cell`
  (paměť cesty prázdná), `then` „Domů“ přes `orderParty`, `then` Útok nastaví útok jako `aimAt`
  (`attack`, `arrivedTick` null – čekání neběží) a `defends` s `threatDay` = dnešek, bez `then`
  skupina stojí od `tick` (`JOURNEY.waitDays`). Kdo ve výpravě už je (ves a číslo – `memberKey`), se přeskočí. Záměr `adopt` přijme `journeyTick` jen od
  hráče výpravy (doručení ho zapisuje za něj), z webu nejde. `newJourney` s `adopt` založí výpravu,
  jejíž jedinou skupinou jsou předaní (`recruits` se nečtou).
- **Uprchlý zajatec** – `JourneyMember.escapee` (klíč zajetí): ves ho má pryč v zajetí, ne
  s výpravou – `finishGroup` mu po dojetí pošle `captive-returns` (`role: 'home'`) a do `away-ends`
  ho nedá.
- **Výprava skončí dřív** – záměr `adopt`, na který skončená výprava nedošla (a `adopted` ho nemá),
  dá `strandedIntents` zpět do `adoptions` (hráč výpravy, ves `home`) – doručení založí novou.
- **Doručení** – `deliverAdoptions(deps, adoptions)` z `deliverFightOutbox` (po záměrech z boje;
  `FightDeliveryDeps.adoption`, ve workeru `fightDeliveryDeps` z `messengers`): běží-li výprava hráče
  ve vsi, záměr `adopt` v taktu `max(tick, bod + 1)` za hráče výpravy – ne, má-li ho už v `adopted`
  nebo v záměrech od taktu předání; jinak `journeyStart` (`adoptionJourneyStart` – rod hráče a dvorec
  vsi `journeyPlaceOf`, null – předání se zahodí) a `create`. Výprava mezitím skončila nebo ji založil
  souběžný zápis (jedna běžící na hráče) – znovu, nejvýš `TRIES`, pak chyba a schránka zůstane.
- **Testy** – `war/__tests__/journey-adopt.test.ts` (nová skupina na místě, Domů, čekání, stejné
  `adoptId`, cizí hráč, `escapee`, nová výprava, skončená výprava, vcelku = po 1 / 7 / 40 taktech),
  `application/__tests__/unit-adoption.test.ts` (záměr, bod za taktem, nová výprava, skončená,
  doručení podruhé, souběh, zaniklý rod), `step-journeys-fight.test.ts` (schránka bodu doručená
  dvakrát – jeden záměr).

## Zajatec jako jednotka (plán 2026-12-08-captives-forest-herds – Úloha 4 – `domain/war/journey-captives.ts`)

groups.md – řádky 39–40, 43, 51; Zajetí, les a dobytek – rozhodnutí plánu 1–7. Kdo se v boji skupin
vzdá (`Fighter.surrendered` a `yieldedTo` – `war.md`, Vzdání), je člen výpravy toho, komu se vzdal,
se značkou `JourneyMember.captive` (`MemberCaptive { prisonerId, home, captorVillageId, sinceDay,
person }`; `CaptiveHome { villageId, playerId, houseId, home }`, `home` null – kupec bez domova).

- **Ves a číslo** – čísla lidí se mezi vsemi opakují a zajatec z cizí vsi může mít číslo vlastního
  člověka: člověka výpravy určuje `memberKey` (`journey-homes.ts`; `adoptUnits`, `freshMembers`,
  `gatherParty`, `quitHunt`, `addMessenger`, `takeCaptives`, `killCaptive`). Kde se hledá podle
  čísla (`villageOfPerson`, `armyLosses`, nájezd – `ownByPerson`, `leadMember`, koně, hlad, příkazy
  webu – `commandable` v `expedition.ts`), se zajatci přeskočí – čísla v příkazech a ztrátách platí
  jen vlastním lidem.
- **Zajetí na konci boje** – `endFight` → `releaseTarget(…, ctx)`: vzdaní obránci (cíl i hosté
  obránců) jsou zajatci této výpravy (`seizeYielded` → `takeCaptives` – osoba ze stavu jejich vsi,
  dvorec z fakt `PartyPresence.home`; věznitel je ves prvního hloučku skupin boje; boj bez skupin
  výpravy a fakt bez `home` nikoho nezajme), jejich výprava dostane `army-losses` s `captured`
  (zmizí bez `journey-casualty`) a `released` bez nich. Vlastní lidé `a:` a hosté útočníků, kteří se
  vzdali obráncům, přejdou k hráči cíle (`yieldOwn`, `giveToTarget` – jedno předání `yield:<výprava>:<boj>`
  s `AdoptedPerson.captive`, věznitel ves cíle, stojí na místě prvního z nich); u sebe zmizí. Ves
  každého zajatého dostane od výpravy, která boj vedla, `captives-taken { captorVillageId, taken }`
  (`applyCaptivesTaken` v `captives.ts` – `away` zajetí s klíčem `journey:<výprava>:<ves>:<osoba>`
  nahradí dřívější nepřítomnost; vojvoda – správce). `abandonFights` (konec výpravy) nezajme nikoho.
- **Stojí na místě vzdání** – `takeCaptives` postaví zajaté v nové skupině (`arrivedTick` = takt)
  v hloučcích podle místa; síla 0, jídlo 0 (zajatý útočník předáním nese své – `recruit.foodKg`);
  jí z kořisti a vozů hloučku (`eatOnRoad`), z vesnic si nebere, hlad ho nevyžene, v čísle dnů jídla
  se nepočítá.
- **Nesmí** – `chosenMembers` zajatce vynechá vždy (Útok, Stráž, Osedlat, Sesednout, útok na zvíře,
  Pobít / Odvést / Nechat); `attackersOf`, `fightingPeople`, `syncAttackers` ho do boje nedají;
  fakta skupin (`presencesIn`) ho nemají v `members` – skupina jen ze zajatců na mapě není a nejde
  napadnout. Hlídka (`journeyPatrolSpots`) ho nepočítá.
- **Jdi a Domů** – rozkaz `order` s `captives?: PersonRef[]` (`chosenCaptives`): bez `people`
  i `captives` všem zajatcům, jinak jen vybraným. „Domů“ zajatce vede do vsi věznitele –
  `memberHomeId` zajatce je `captorVillageId` (`groupHome`, `splitByVillage`, `sendPartyHome`).
  Došel-li hlouček do vsi věznitele, zajatci zůstanou stát v nové skupině (`standCaptives`
  ve `finishGroup`; dům pro zajatce přidá Úloha 7). Odejdou-li vlastní lidé z hloučku se zajatci,
  vozy a stádo jdou s nimi.
- **3 dny bez rozkazu** – čekání skupin v `journeyTick`: před `turnHome` `releaseIdleCaptives` –
  zajatci jdou domů sami předáním výpravě hráče své vsi (`releaseCaptives` – `escapee`, `then`
  Domů, zdraví; lidé jedné vsi z jednoho hloučku v jednom předání `escape:<výprava>:<takt>:<ves>:<hlouček>`),
  kupec bez domova odejde ze světa; skupina jen ze zajatců zmizí. Zánik domovské vsi věznitele
  (`homeDay`) je pustí stejně.
- **Zajetí mimo boj skupin** (Úloha 5) – nájezd na ves (vzdaní obránci, vzdaní útočníci
  předáním – Útok skupiny na ves, Zajetí v nájezdu), chycený posel a dostižení uprchlíci (Varování
  vsí před skupinou, Zajetí) a přepadení karavany (kupci bez domova – Přepadení karavany) jdou přes
  `takeCaptives` (`seizeTaken` s domovem `captiveHomeOf`; `report` false, když zajetí zapíše jiná
  událost) a `giveCaptives` (předání hráči obránce).
- **Útok na vlastního zajatce** – `attackPeople` s cílem vlastní výpravy a `personId` (ves cíle =
  ves zajatce): `killCaptive` – padne bez boje, jeho ves dostane `journey-casualty` (`dead`,
  `by: 'army'`).
- **Události o osobě** – smrt a rány zajatce (šelmy) jdou jeho vsi (`personVillageId`), ne vsi
  věznitele; kontrola „není ve stavu vsi“ v `homeDay` ho přeskočí.
- **Testy** – `war/__tests__/journey-captives.test.ts` (vzdaný obránce zajatcem, `captured`
  a `captives-taken`, vzdaný útočník předáním hráči cíle, ves zajatého, omezení příkazů, Jdi se
  zajatci, Domů do vsi věznitele, 3 dny – útěk a kupec, Útok na zajatce, jídlo z vozu, vcelku = po
  1 / 7 / 40 taktech).
- **Web** (Úloha 6 plánu 2026-12-08-captives-forest-herds) – pohled `PartyView.captives`
  (`CaptiveView` – ves a číslo, hlouček, žena, dítě, raněný, `homeVillageId`, `sinceDay`; v `people`
  zajatci nejsou – čísla by se pletla s vlastními lidmi, vůdce `leaderId` jen z vlastních);
  návštěvníci (`ExpeditionVisitor.people`) nesou `captive: true` bez čísla. Scéna: `sceneJourneysOf`
  přidá zajatce k mužům hloučku (`captiveMen`, klíč `sceneCaptiveKey` – výprava, ves a číslo,
  `SceneJourneyMan.captive`), postava (`RiderPose`) nese `captive` a ves zajatce (`identityOf`);
  `ArmyRenderer.writeCaptiveIcons` kreslí pouta `war/captive.png` nad hlavou (natočená ke kameře
  jako ikony rozkazů), `selectJourneyCaptives` kroužky vybraných (`selectedCaptive`; `selectedRider`
  zajatce nevezme); scénáře výprav (`expedition-choreo.ts`) zajatce nepřipojují od postav vsi
  a u domova je vedou k brance dvorce (jejich číslo patří cizí vsi). Výběr: klik na zajatce vlastní výpravy → `VillageTarget` `captives`
  (`journeyId`, `refs` – ves a číslo; `scene-pointer.ts`), `nextSelection` s `captivesOf` vybere
  zajatce jeho skupiny, Shift přidá či ubere. Panel `CaptivesBody`
  (`selection-captives`, pouta s počtem, tlačítko Domů – `captivesDetails`, `ExpeditionPersonState.captive`:
  Osedlat, Stráž a Útok ne). Rozkaz: `useExpeditionOrders` pošle `commandExpedition` s vsí výpravy,
  `people: []` a `captives` (pravé tlačítko jen „Jdi sem“ – zvíře ani nepřítel; Domů) →
  `commandCaptives` v `expedition.ts` (jen rozkaz, živí zajatci mimo cizí boj, ověření jako rozkaz
  členům, „Jdi sem“ do dvorce = Domů; záměr `order` s `people: []` a `captives`). Útok na vlastního
  zajatce: tlačítko Útok a klik na něj (`attackTarget` – `JourneyHit.captive`) → cíl `{ captive }` →
  `verifyCaptive` (zajatec na mapě vůdce výběru, jinak `no-target`) → `PartyTarget` vlastní výpravy
  s jeho vsí a číslem (`killCaptive`). Testy: `expedition-view.test.ts`, `expedition-attack.test.ts`
  (zajatci – rozkaz a Útok), web `expedition-input.test.ts`, `ExpeditionButtons.behavior.test.tsx`,
  `use-expedition-orders.behavior.test.tsx`, `journey-scene.test.ts`, `journey-orders.test.ts`,
  `village-selection.test.ts`, e2e `captives.spec.ts` (projekt `worker` – zajaté ženy zapsané do bodu,
  pouta, výběr, Jdi sem, s vlastními lidmi, Domů ke dvorci).
- **Vlastní lidé a zajatci v jednom výběru** (jako v 0 A.D.) – výběr `people` nese i zajatce
  (`VillageTarget` `people.captives` – `CaptivesPick`: výprava a ves a číslo každého). `nextSelection`:
  Shift + klik na zajatce přidá či ubere zajatce jeho skupiny k vybraným lidem, Shift + klik na
  člověka přidá či ubere lidi k vybraným zajatcům (`withCaptives` – bez lidí zbude výběr `captives`,
  bez zajatců lidé; s obojím i jeden člověk je `people`; klik bez Shiftu výběr nahradí). Rámeček
  (`ScenePointer.fightersAt` → `SceneWarView.fightersIn`: bojovníci, lidé výjezdů a zajatci výpravy
  prvního z nich – `ArmyRenderer.ridersIn`, `standingInRect`) přidá obojí. Kroužky zajatců
  `selectJourneyCaptives(selectedCaptives(target))`. Panel `GroupBody` ukáže za silou pouta s počtem
  zajatců (`selection-people-captives` – `SelectionDetails.people.captives`, jen ti, kdo ve skupině
  ještě jsou) a stavy tlačítek zajatců za lidmi (Útok jen s vlastními lidmi). Rozkaz:
  `useExpeditionOrders` (`chosenCaptives`) pošle Jdi sem a Domů jedním záměrem – ves lidí, `people`
  i `captives`; Útok (i pravé tlačítko na nepřítele), Stráž, Osedlat a ostatní jen lidem – zajatci
  stojí. Use-case: `commandParty` vede samotné zajatce `commandCaptives`, s lidmi jde `select` –
  `Chosen.captives` (`heldCaptives` – živí zajatci výpravy mimo cizí boj, jen s rozkazem `order`;
  špatný vstup zajatců – `nobody`), vůdce výběru pro ověření a „Jdi sem“ do dvorce včetně zajatců
  (`placesOf`, `homeByManor`), záměr `order` s `people` a `captives` (`captiveRefs`; i s novými lidmi
  ze vsi – `carryOut`). Krok výpravy je vezme do jedné skupiny (`gatherParty` – celá skupina si nechá
  id), skupina se nerozdělí. Testy: `expedition-attack.test.ts` (záměr a krok, Útok a Stráž bez
  zajatců, s novými lidmi), web `village-selection.test.ts`, `use-expedition-orders.behavior.test.tsx`,
  `selection-details.test.ts`, e2e `captives.spec.ts` (Shift + klik, Jdi sem – jedna skupina).

## Budova – dům, les a kostel (plán 2026-12-08-captives-forest-herds – Úlohy 7 a 10; plán 2026-12-10-church-attack – Úloha 6 – `domain/war/journey-inside.ts`)

Spec: [groups.md](../design/groups.md) – Rozhodnutí Martina, řádky 40, 42 a 44–46; Zajetí, les
a dobytek – rozhodnutí plánu 12; [forest.md](../design/forest.md) – Hustý les.

- **Stav** – `JourneyGroup.entering` (`EnterTarget` – dům `dwellingId` vsi `villageId`, nebo les –
  místo kliknutí `pos` na mapě `cell`; hlouček jde ke dveřím) a `JourneyGroup.inside` (`GroupInside`
  – dům, nebo les `forestId` na mapě `cell`; dveře `door`, `enteredTick`, u lesa `byAlarm` pro
  Úlohu 12). Obojí volitelné, starší body beze změny.
- **Vejít** – příkaz `enter { people?, captives?, target }` (`enterHouse` v `journey-parties.ts`):
  dům vsi výpravy (`homeVillageIds`; cizí ves jen k dispozici – Ozbrojení v domě níž), který stojí (`houseDoor`
  – brána obydlí ze stavu vsi `villageAt` a krajiny mapy vsi, `dwellingGatePoint` jako síť pěšin:
  kus před koncem šíje, na pozemku před brankou – ne střed domu; ves či mapa nenačtená – `MissingData`). Vybraní jako u `order`
  (`orderPeople` teď vrací skupinu) jdou Jdi ke dveřím, hloučky skupiny nesou `entering`; nový
  rozkaz ho smaže (`orderParty`).
- **Po pohybu** (`settleInside` za `moveGroups`): došlý hlouček s `entering` na mapě vsi domu –
  jeho živí zajatci vejdou v nové skupině (stojí na dveřích, `inside`; celý hlouček ze zajatců vejde
  sám), neozbrojení lidé stojí u dveří (ozbrojení vejdou od Úlohy 4 plánu Dobývání budov); ves domu dostane
  `captive-housed` za každého (klíč zajetí, výprava, dům, ves a číslo, jméno, `noble` – muž rodu,
  `pagan` – bez křtu, den narození, den zajetí). Hlouček uvnitř, jehož dům zanikl (shořel, zbořen,
  ves zanikla), vyjde (Review Focus 1).
- **Uvnitř** – rozkazy neplatí (`chosenMembers`, `chosenCaptives` vynechají hloučky `inside`), čekání
  běží jako každé stojící skupině (od vejití) – po něm útěk (níž), z výpravy nejí (`eatOnRoad`) – jí
  ve vsi jako host. Skupina jen ze zajatců není ve faktech skupin (`presencesIn`).
- **Vyjít** – příkaz `exit { people?, captives? }` (`exitGroups`; výběr jako u `order`, bez výběru
  všichni): vybraní vyjdou na dveře v nové stojící skupině (celý hlouček ve své), čekání jim běží od
  tohoto taktu; ves domu dostane `captive-left` (`releasePrisoner`).
- **Use-case a pohled** – `ExpeditionCommand` `enter { target: { villageId, dwellingId } }`
  a `exit` (`expedition.ts`): poslouchají je i zajatci (`CAPTIVE_COMMANDS` – `commandCaptives`,
  `select`), lidé ze vsi ve výběru zůstanou doma (`chooseFor`); Vejít ověří `verifyHouse` (dům ve
  vsi výpravy – `homeVillageIds` – a ve stavu vsi, jinak `no-house` – „Dům nestojí.“), záměr
  `enter` s `target: { kind: 'house', … }`, `exit` s vybranými. Pohled: `CaptiveView.inside`
  (ves a dům z `JourneyGroup.inside` hloučku); hlouček v domě mezi návštěvníky mapy není
  (`expeditionVisitorsOn` – nevidí ho nikdo, ani hráč).
- **Web** (`web-ui.md` – Útok v rozhraní, Zajatci v domě): pravé tlačítko se zajatci na vlastní dům
  – Vejít, zajatci v domě ve scéně nejsou, panel domu ukáže pouta a Vyjít.
- **Testy** – `war/__tests__/journey-inside.test.ts` (vejít, vlastní lidé u dveří, Jdi je
  nevyvede, cizí dům a dům, který nestojí, vcelku = po kouscích, Vyjít jen jednoho, zánik domu),
  `village/people/__tests__/captive-guests.test.ts`, `expedition-attack.test.ts` (Vejít a Vyjít –
  záměr, cizí a chybějící dům), `expedition-view.test.ts` (`inside`), `journey-view.test.ts`
  (hlouček v domě nikdo nevidí).

### Hustý les (Úloha 10 – `domain/war/forest-regions.ts`, `journey-inside.ts`)

- **Les a dveře** (`forest-regions.ts`, jen det-math): les je souvislá oblast buněk hustého lesa
  mřížky pochodu (`MARCH_FOREST` s tempem 0 – pevná cesta lesem je průsek a les dělí), sousedé
  v 8 směrech (dotyk rohem = týž les, návrh Clauda); id = nejnižší index buňky oblasti
  (`forestRegionAt`; oblasti jednou na mřížku – WeakMap, zaplavení vzestupně). `forestDoorFor`
  – dveře lesa (průchodná buňka u něj, `nearestForestOf`) nejblíž kliknutí, dosažitelné z místa
  vůdce (`reachableFrom` z `forest-doors.ts` – vytaženo z `nearestReachableForest` beze změny
  výsledku). `doorForest` – do kterého lesa vedou dveře (přednost žádanému), `forestExit` – kam
  se z lesa vyjde (dveře, nejsou-li průchodné, nejbližší průchodná buňka).
- **Vejít** – `enter { people?, captives?, recruits?, home?, target: { kind: 'forest', cell, pos } }`
  (`enterForest` v `journey-parties.ts`): klik mimo hustý les se zahodí; dveře se měří od vůdce
  výběru na mapě cíle (jinde – bez dosažitelnosti), nedosažitelný les se zahodí. Vybraní (i lidé
  ze vsi `recruits`) jdou Jdi ke dveřím s `entering`. Po dojití (`settleInside` – `enterForest`)
  vejde celý hlouček, stojí-li u lesa (`doorForest`, přednost les pod kliknutím) a jsou v něm živí
  vlastní lidé – zajatci sami u dveří zůstanou; vejde i stádo, které jde za hloučkem (`herd.group`).
  Les nemá mez.
- **Vozy u lesa** (groups.md – doplnění 10. 12. 2026 – `journey-cart-stand.ts`) – hlouček s vozy
  (`cartGridOf` je k hustému lesu nepustí – dojde na nejbližší místo mimo les) po dojití do
  `enterForest` nejdřív zavolá `leaveCartsAtForest`: vozy přejdou do nové skupiny bez lidí (vlastní
  skupina `JourneyParty`, `cartDoor` = dveře lesa, `haul`), spřežení se vypřáhne (`JourneyCart.unyoked`
  – ne kusy dobytka, ves o voly ví přes vůz, takže se nezdvojí), lidé (a stádo) jdou po svých
  k nejbližším dveřím (`forestDoorFor`, `entering` znovu). U dveří `enterForest` zavolá `haulAtDoor`:
  lidé vůz vynášejí – každý nezraněný člověk 25 kg (`WAR.carryKg.man`, jídlo pak kořist) na cestu,
  první donesli cestou ke dveřím, každá další trvá chůzi od dveří k vozu a zpět (`marchSpeed` pěšky,
  `haul.nextTick`), cest tolik, než je vůz prázdný; vynesené patří lidem (`foodKg`, `lootKg`, jedí
  z něj). Dokud se nosí, hlouček stojí venku u dveří (`entering` se nastaví znovu v každém taktu,
  `arrivedTick` null – nečeká, nejde domů) – vidět a napadnutelný; boj (`engaged`, `attack`) nebo
  rozkaz (smaže `entering` – `claimStandingCarts` pak smaže `haul`) vynášení přeruší, zbytek zůstane
  na voze. **Scéna vynášení je zjednodušená:** hlouček celou dobu stojí u dveří, chůzi mezi vozem
  a dveřmi nekreslí. Vypřažený vůz cizí výprava neodvede (`unyoked` v `strayOutside`); vlastní lidé
  ho po výstupu z lesa zapřáhnou (`claimStandingCarts` smaže `unyoked`). Po výstupu z lesa (`leave`,
  `leaveWhenSent`) `unloadOnExit` zjistí, kdo nese nad 25 kg (`WAR.carryKg.man`), a nakládání zpět
  na vlastní vůz u dveří (`cartDoor`) jde po cestách jako vynášení, jen opačně (návrh Clauda 11. 12. 2026): vůz dostane `haul` s `load` (`goal` = klíč cíle hloučku při začátku) a `nextTick`
  (`tripTicks`, chůze tam i zpět), `loadStep` (před `moveGroups`) každou cestu naloží každému nezraněnému
  nejvýš 25 kg z toho, co nese nad nosnost (do `CARTS.loadKg`, kořist napřed). Dokud se nakládá, hlouček
  stojí venku u dveří (`loadingAtDoor` – `moveGroups` ho nepohne, `arrivedTick` null). Skončí, když
  nikdo nic nepřebývá nebo je vůz plný; přeruší ho boj (`engaged`, `attack`), nový rozkaz (změní se
  `goalKey`) nebo zánik hloučku – co se nenaložilo (`trimOver`), zůstane v lese (ztráta; stejně bez
  vozu). Vůz je po dobu nakládání vypřažený, `claimStandingCarts` ho (smaže `unyoked`) vezme až po
  skončení (nakládající vůz přeskočí).
  Vůz bez vozky (`cartOnly`) je `herdOnly` – nevidí, nevaruje, nepobývá, skupina nečeká
  (`herdParty`), `afterLosses` ho nezahodí; domů nejde. `claimStandingCarts` (po `claimStrayHerds`)
  ho dá nejbližšímu vlastnímu hloučku, který stojí venku s živým člověkem (ne zajatcem) do
  `HERDS.herderM` od vozu nebo od `cartDoor` (lidé vycházející z lesa); skupina vozu zmizí. Cizí
  výprava vůz odvede stejnou cestou jako cizí stádo (sekce Cizí stádo – vozy bez vozky). Scéna:
  `JourneyCartTrails.plans` kreslí vůz hloučku bez mužů na jeho místě (stojí, `speed` 0).
- **Uvnitř nikdo nevidí ani nenapadne** (řádek 45; Review Focus 3): hloučky `inside` nejsou ve
  faktech `presencesIn` (cizí Útok, Stráž, tažení), v hostiteli varování (`journeyAlarmHost` –
  spatření vsí, chytání poslů a uprchlíků), mezi očima objevování a pobytu na mapě s morem
  (`discover` – z budovy ven nevidí, návrh Clauda), šelmy je nenapadnou (`predators`); návštěvníci
  mapy je nemají (`expeditionVisitorsOn`). Hloučky splynou jen v téže budově (`mergeGroups` –
  `sameInside`).
- **Jídlo a čekání** – v lese jedí, co nesou (`eatOnRoad` vynechá jen dům – `houseGroupIds`);
  skupina celá v lese s živými vlastními lidmi nečeká (`partyHidden` – vejít je rozkaz, stojí,
  dokud ji hráč nevyvede; návrh Clauda). Zajatci, kteří v lese zůstali bez svých lidí (Vyjít jen
  vlastním lidem), jsou ponechaní – čekání jim běží od toho taktu a po něm vyjdou a jdou domů
  (`leaveHouse` pro každou budovu).
- **Vyjít** – `exit` jako u domu (`exitGroups` s `ctx`): z lesa na dveře (`forestExit`). Les zmizí
  pod ukrytými (klučení – dveře už do lesa nevedou, `doorForest` null) – vyjdou na dveře, či
  nejbližší průchodnou buňku (Review Focus 2); změní-li se jen id lesa (vykácena část), zůstanou
  uvnitř pod novým id. Hlouček v budově, který dostal cíl jinak než rozkazem (konec služby,
  dezerce, rozdělení podle vsí), napřed vyjde (`leaveWhenSent` před `moveGroups`; návrh Clauda –
  nikdo nechodí po mapě skrytý).
- **Útěk při varování** (Úloha 12) – `entering` lesa s `byAlarm` (`EnterTarget` – z webu nejde)
  dá hloučku `inside.byAlarm` (`threat`, `threatDay`); `alarmForestStep` ho vyvede (`leaveBuilding`)
  a pošle domů den po odchodu nepřítele – Varování vsí před skupinou.
- **Pohled** – `ExpeditionView.forests` (`forestViews`; jen hráči výpravy): mapa, les, dveře
  prvního hloučku, živí lidé uvnitř (i zajatci) a kusy stáda; `PartyView.groups[].forest` – id
  lesa hloučku (scéna ho nekreslí).
- **Use-case** (Úloha 11) – `ExpeditionCommand` `enter { target: { kind: 'forest', cell, pos } }`
  (`ForestEnterTarget`, `isForest` v `expedition.ts`): dostanou ho členové výpravy i lidé ze vsi
  (`chooseFor` – s nimi přes zámek `musterExpedition`, bez výpravy nová výprava a záměr jejím lidem;
  zajatci jako u domu). `verifyForest` – jako „Jdi sem“ s mapou: někdo z výběru stojí na mapě
  lesa (rekruti doma; jinak `unreachable`), místní mřížku neopustí (`leavesLocalMap`), pod kliknutím
  je hustý les mřížky dne vsi (`gridOn` – `forestRegionAt`; jinak `no-forest` – „Tady není hustý
  les.“), dveře nejblíž kliknutí dosažitelné od vůdce těch na mapě (`forestDoorFor`; jinak
  `unreachable`); špatný vstup `no-forest`. Záměr `enter` s `recruits` (a `home` lidí jiné vsi)
  a `target: { kind: 'forest', cell, pos }`; dveře spočte znovu krok výpravy. `exit` vybraným lidem
  beze změny. Web – `web-ui.md` – Hustý les ve scéně.
- **Testy** – `war/__tests__/forest-regions.test.ts` (oblasti, dveře, řeka, výstup),
  `journey-inside.test.ts` (Vejít do lesa a Vyjít – i se zásobami, nečekají, 200 lidí, klik mimo
  les, nevidí ven, vcelku = po kouscích, vykácený les, cíl odjinud, zajatci bez svých lidí),
  `journey-predators.test.ts` (ukryté šelmy nenapadnou), `application/__tests__/party-presence.test.ts`
  (fakta a `forestViews`); fixtury `war/__tests__/forest-fixtures.ts`; use-case
  `expedition-attack.test.ts` (hustý les – členové, lidé ze vsi, nová výprava, klik mimo les, mapa
  bez lidí výběru, Vyjít), `journey-view.test.ts` (ukrytou skupinu cizí mapa nevrací).

### Kostel (plán 2026-12-10-church-attack – Úloha 6 – `domain/war/journey-inside.ts`)

Spec: [groups.md](../design/groups.md) – řádek 55, Útok na kostel – rozhodnutí plánu 4 a 12,
Otázka 4 (návrh Clauda 10. 12. 2026 – jen tolik lidí, kolik má kostel míst).

- **Stav** – `EnterTarget` a `GroupInside` druhu `church` (`villageId`, `churchId`; uvnitř `door`
  a `enteredTick`), fakta `PartyPresence.church`. Vše volitelné, starší body beze změny.
- **Vejít** – `enter` s cílem `{ kind: 'church', villageId, churchId }` (výběr `people`, `captives`,
  lidé ze vsi `recruits` a `home`; `enterChurch` v `journey-parties.ts`): jen kostel vsi výpravy
  (`homeVillageIds`), který stojí se střechou (`churchDoorOf` – kostel ve stavu vsi, `churchRoofed`,
  ves nezanikla; dveře `churchDoor` jako scéna a cesta ke kostelu); jinak se příkaz zahodí. Vybraní
  (i lidé ze vsi) jdou Jdi ke dveřím s `entering`.
- **Po dojití** (`settleInside` – `enterChurch`): na mapě vsi kostela vejdou živí vlastní lidé
  hloučku v pořadí výpravy, kolik se vejde – `churchCapacity` bez těch, kdo už uvnitř jsou
  (`churchOccupants`: lidé této výpravy v kostele a lidé jiných výprav z faktů `churchGroupsIn`);
  stojí na dveřích. Zajatci, lidé nad kapacitu a kusy dobytka zůstanou venku, kde hlouček stál, v nové
  stojící skupině (čekání jim běží od teď – zajatci bez svých lidí po něm jdou domů, ostatní se obrátí
  domů); nevejde-li nikdo, hlouček z části skupiny, která už v kostele je, stojí venku ve své skupině
  (aby čekání venku nevyvedlo ty uvnitř).
- **Uvnitř** jako v lese: nikdo je nevidí ani nenapadne – generické `inside` (varování, objevování,
  šelmy, návštěvníci mapy) a fakta: `presencesIn` dá hloučky v kostele zvlášť s `church` (za každý
  kostel jedna položka, na dveřích) a Útok na skupinu, Stráž (`presencesOn` v `journey-fight.ts`),
  `enemyOn` a ověření Útoku (`verifyAttack`) je vynechají (`outsidePresences`); najde je jen Útok na
  kostel (`churchGroupsIn` – Úloha 7: kostel s lidmi zapálí a pošle jim `smoke-out`). Jedí, co nesou (`eatOnRoad` vynechá jen dům), skupina celá
  v kostele nečeká (`partyHidden`), rozkazy uvnitř neplatí, hloučky splynou jen v témže kostele
  (`sameInside`).
- **Vyjít** – `exit` jako u domu a lesa (`exitGroups`): na dveře kostela. Kostel zanikne, vyhoří
  (`roofBurnedDay`) či ves zanikne – hloučky vyjdou na dveře (`settleInside`); střecha hoří (záměr
  `smoke-out` od útočníka – Úloha 7) – vyjdou v taktu doručení (`smokeOut`); cíl odjinud (návrat
  domů, dezerce) – napřed vyjdou (`leaveWhenSent`).
- **Use-case** – `ExpeditionCommand` `enter { target: { kind: 'church', villageId, churchId } }`
  (`ChurchEnterTarget`, `isChurch` v `expedition.ts`): členové výpravy i lidé ze vsi (`chooseFor` – jako
  les, s lidmi ze vsi přes `musterExpedition`), zajatci jako u domu. `verifyChurchEnter` – kostel ve
  vsi výpravy (bez výpravy ves výběru) se střechou, jinak `no-church` (web „Kostel nestojí.“ –
  `CHURCH_GONE`). Pohled a rozhraní – Úlohy 10 a 11 plánu.
- **Testy** – `war/__tests__/journey-church-inside.test.ts` (členové i lidé ze vsi vejdou, zajatci
  u dveří, rotunda 44 z 50, cizí, neznámý a vyhořelý kostel, jedí a nečekají, Stráž ani Útok na
  skupinu je nenajde, `churchGroupsIn`, varování a objevování, Vyjít, vyhořelý kostel a zaniklá ves,
  vcelku = po kouscích), `application/__tests__/party-presence.test.ts` (fakta s `church`),
  `expedition-church.test.ts` (Vejít – záměr, lidé ze vsi, `no-church`).

### Ozbrojení v domě (plán Dobývání budov – Úloha 4 – `domain/war/journey-inside.ts`)

Spec: [building-capture.md](../design/building-capture.md) – Lidé v budově, Rozhodnutí plánu 7–9.

- **Kdo vejde** – `isArmedMember(s, m, ctx)`: osoba ze stavu vsi člověka v den výpravy s
  `fightStrength(…).armed` (muž rodu, muž v letech obránce); žena, dítě, stařec a zajatec ne (ves
  nenačtená – `MissingData`). Dům vlastní vsi výpravy: zajatci vejdou jako dřív bez meze
  (`captive-housed`), k nim ozbrojení, kolik se vejde – `DWELLINGS[typ].capacity` (zemnice 6,
  polozemnice, srub a vypletený 8, dvorec 10, `dvorec-srub` 12; dílna je obydlí řemeslníka, bere
  kapacitu obydlí) minus živí lidé výprav v domě (`houseOccupants` – vlastní hloučky a fakta
  `houseGroupsIn`; zajatci a obyvatelé se nepočítají). Neozbrojení, ozbrojení nad kapacitu a dobytek
  (i vozy) stojí venku u dveří ve své skupině, vcházející hlouček je v nové skupině `inside` na dveřích.
- **Cizí budova** – `houseAtHand(s, villageId, dwellingId, cell, ctx)`: vlastní ves vždy, jinak ves je
  na mapě, její rod je ve válce s rodem výpravy (`atWarWith`) a uvnitř nejsou lidé jiného rodu
  (`buildingsAtHand` z faktů `partiesOn`). Příkaz `enter` (`enterHouse` v `journey-parties.ts`) ji
  ověří při vydání (mapa prvního z vybraných – `cellOfChosen`; lidé ze vsi ve výběru jen do domu
  vlastní vsi), `settleInside` znovu při dojití; zajatci v cizí vsi venku. Skupina, jejíž hloučky
  jsou všechny uvnitř (`partyHidden` teď i dům s vlastními lidmi, ne jen se zajatci), nečeká.
  Uvnitř dům nikdo nevidí ani nenapadne (`outsidePresences` – fakta s `house`); `eatOnRoad` vynechá
  jen zajatce v domě, ozbrojení jedí, co nesou. Hlouček uvnitř cizího domu, který zanikl, vyjde
  (`houseDoor` s mapou hloučku).
- **Cizí kostel** – `buildingAtHand` (zobecněné `houseAtHand`) platí i pro kostel: `enterChurch` v jádru i `verifyChurchEnter` (`no-church`) pustí do cizího kostela k dispozici jen ozbrojené (`isArmedMember`); lidé ze vsi do cizí budovy nejdou. Do domu vlastní vsi se ve výběru berou jen ozbrojení lidé ze vsi (`chooseFor` – `fightStrength(…).armed`).
- **Hořící střecha** – `smokeOut(s, villageId, building: CaptureRef, ctx, out)` zobecnil kostelní
  `smokeOut`: hloučky výpravy v kostele či obydlí vyjdou v tomto taktu dveřmi, kdo teprve jde, zůstane
  venku, nikdo neuhoří. `light` v `journey-burn.ts` (každé zapálení obydlí – Útok s Ctrl, zápalné
  šípy, požár v bitvě) ho zavolá pro vlastní hloučky a jiným výpravám s hloučky v obydlí (`houseGroupsIn`)
  pošle záměr `smoke-out { villageId, dwellingId }` (`JourneyCommand` má variantu `churchId` i
  `dwellingId`; `journey.ts` ho zařadí podle klíče).
- **Use-case a pohled** – `verifyHouse` (`expedition.ts`): dům ve vsi výpravy (bez běžící výpravy ve vsi
  výběru – `ownHouseVillages`; ozbrojení lidé ze vsi pak vyjdou nově, `chooseFor`), nebo v cizí vsi na mapě
  vůdce výběru s válkou rodu a bez lidí jiného rodu uvnitř (`buildingAtHandOn` – `wars.activeBetween`,
  `partiesOnCell`, `buildingsAtHand`); jinak `no-house`. `PartyView.groups[].house` – hlouček je
  v obydlí (scéna ho nekreslí). Správce lidi do domu neposílá (`alarm-forest.ts` jen les).

### Nastěhovat se (plán Dobytí vsi, fáze 1 – Úloha 3 – `domain/war/journey-settle.ts`)

Martin 13. 12. 2026: neozbrojený člověk poslaný do domu se tam nastěhuje, „jediný požadavek je, aby
v domě bylo místo“; „Manželky neřešíme“. V `enterHouse` (`journey-inside.ts`) napřed `settleMembers`,
pak ozbrojení jako v Ozbrojení v domě; příkaz Vejít (`journey-parties.ts`) přijme i obydlí vsi rodu,
která není domovská, na mapě, kde stojí vybraní (`houseVillageOn`).

- **Kdo** (`mayMoveIn` = `maySettleIn` + neozbrojený): živý člen hloučku, ne zajatec ani uprchlý
  zajatec (`escapee` – jde napřed domů, `captive-returns`), ne muž rodu (`line`), neozbrojený
  (`isArmedMember` false – žena, chlapec, stařec, odzbrojený), jeho domovská ves je rodu výpravy
  (`alarmOf(ref.villageId).houseId === s.houseId` – svolaný muž vazala se nenastěhuje, jeho rodina
  a díl zásob vazalovy vsi by přešly k pánovi; odzbrojit ho pán smí) a nebydlí ve sídle své vsi
  (`villageSeatId` – dvorec, jinak dům vojvody; návrh Clauda: rodina vojvody zůstane, jinak by šel
  i vojvoda). Pořadí `s.members`. `maySettleIn` (bez otázky na zbraň) používá i ověření příkazu.
- **Kam**: stojící, neopuštěné obydlí (`dwellingStands` – jako ves; i dvorec a dílna, jen ne kostel)
  vsi rodu výpravy na mapě hloučku (`houseVillageOn`: `CampaignMap.villageIds` a
  `alarmOf(v).houseId === s.houseId`). Obydlí cizího rodu až fáze 3.
- **Místo** (`dwellingRoom`): `DWELLINGS[type].capacity − dwellingResidents − JourneyState.movedIn`
  s vsí, která den `untilDay` ještě nezapsala (`lastDay < untilDay`); každý nastěhovaný bere jedno místo,
  rodina za ním jde bez ověření. Kdo se nevejde, stojí u dveří.
- **Události** na den výpravy + 1 (`out.events`, pořadí): táž ves `away-ends` (`personIds`, `quivers` z
  `quiversHome`) a `moved-in`; jiná ves rodu `move-out` do vsi `toVillageId` s
  `arrivesDay = den + APPOINT_LORD.daysPerMapStep × cellDistance(domov člověka, mapa hloučku)`
  a epochou držitele cílové vsi (`holderStamp` – village-people.md, Nastěhování do jiné vsi rodu).
  Zbylé jídlo člověka jde do vsi odkud (`bringFoodHome`). Člen z výpravy zmizí hned (díl šípů
  z bojišť dalšího se počítá ze zbylých), hlouček bez lidí, dobytka a vozů také.
- **Náklad nastěhovaného** (Martin 25. 11. 2026: „Pokud se lidé někam stěhují, berou si úplně vše“):
  `takeMembersLoot` (`journey-raid.ts` – jádro `lootHome`) mu vyjme kořist (`lootKg` – díl `lootFood`)
  a díl `lootArms`; v téže vsi jde `campaign-return` bez lidí (`sendLoot`), do jiné vsi v těle
  `move-out.loot` s rodinou (`MovingHousehold.loot`). Zmizí-li hlouček se stádem (`s.herd` – dobytek,
  zboží, odvedení, zajatci), převezme stádo jiný hlouček (`keepHerd`); žádný není – stádo dojde do vsi
  obydlí (`lootHome` s prázdným hloučkem). Nic se tak nedoručí dvakrát: nastěhovaný už ve výpravě
  není a `lootFood` / `lootArms` se zmenší.
- **`JourneyState.movedIn`** (`JourneyMoveIn` – ves, obydlí, `untilDay`, počet): v téže vsi
  `untilDay` = den + 1, v jiné `arrivesDay` (ves o nich ví až od příjezdu rodiny; návrh Clauda).
  `forgetMovedIn` (`journey.ts`, denní krok vedle `forgetTaken`) zápis zapomene, jakmile ves
  `untilDay` zapsala nebo zanikla.
- **Jedno počítání míst:** nastěhovaní (`dwellingRoom` minus lidé výprav uvnitř, `houseOccupants`)
  i ozbrojení uvnitř (kapacita minus `houseOccupants` minus `pendingMovedIn`) berou z téže kapacity.
  Pořadí u dveří: zajatci (`captive-housed`), nastěhovaní, ozbrojení.
- Místo drží `movedIn` jen po dobu výpravy: skončí-li dřív, než ves den zapíše (v jiné vsi rodu dřív
  než `arrivesDay`), zápis zmizí s ní a místo se přestane držet.
- Zajatci vcházejí jako dnes (`captive-housed`), nastěhování se jich netýká.
- **Kapacita a obyvatelé:** `dwellingRoom` čte obyvatele ze stavu vsi (`dwellingResidents`) a přičítá
  jen nastěhované, které ves ještě nezapsala (`pendingMovedIn`); ozbrojení uvnitř stálé obyvatele
  nepočítají (pravidlo dobývání budov), takže kolik ozbrojených se vejde, závisí na tom, zda ves
  nastěhované už zapsala.
- **Dva nastěhovaní z jedné domácnosti v témž dni:** do jiné vsi jdou dvěma poštami (vazby mezi nimi,
  např. matka–dcera, `rehomePeople` přeruší), v téže vsi druhý přetáhne celou domácnost i s prvním do
  svého obydlí; místo se ověřilo po jednom (plyne z pravidla „rodina jde za nastěhovaným“).
- **Vůz bez vozky** po posledním nastěhovaném drží výpravu živou (hlouček s vozem nezmizí), stejně jako
  po ztrátách – vůz stojí, dokud si ho nevezme vlastní člověk (`claimStandingCarts`).

Testy: `domain/war/__tests__/journey-settle.test.ts` s fixturami `settle-fixtures.ts` (vlastní ves,
plné obydlí, `movedIn` do zápisu vsi, jiná ves rodu, muž rodu a žena ze dvorce, dvorec, mír, zajatci,
odzbrojený, příkaz Vejít, 1 / 7 / 40 taktů přes JSON; uprchlý zajatec, opuštěné obydlí, žena
vazala, kořist a stádo právě jednou, kořist s rodinou v `move-out`, stádo převezme jiný hlouček).

### Útěk z domu, hlídka a smíření (Úloha 8 – `domain/war/journey-house.ts`)

Spec: [groups.md](../design/groups.md) – Rozhodnutí Martina, řádky 40, 41, 50 a 51; Zajetí, les
a dobytek – rozhodnutí plánu 10.

- **Útěk** – zajatec v domě je ponechaný člověk (řádek 51): skupině v domě běží čekání
  `JOURNEY.waitDays` od vejití jako každé stojící skupině; po něm (`journeyTick` – čekání skupin,
  `partyInside` → `leaveHouse`) její zajatci vyjdou na dveře (`exitGroups` – `captive-left`) a jdou
  domů sami (`releaseCaptives` – předání výpravě hráče své vsi s `escapee` a rozkazem Domů ze dveří;
  kupec bez domova odejde ze světa). Zajatec ze zaniklé vsi (`villageGone`) zůstane uvnitř. Žádný
  denní pokus ani los.
- **Hlídka** (řádek 50) je obyčejná Stráž – bez zvláštního dosahu a čekání: blokující hlídka stojí,
  dokud ji hráč neodvolá, a uprchlý zajatec je na cestě člověk cizího rodu jako každý – Stráž ho za
  války sama napadne (`guard` v `journey-fight.ts`, `WAR.holdPlaceM`), neozbrojený se vzdá a je zase
  zajatcem venku (3 dny běží znovu); blokující hlídka ho zastaví jako každého, kdo jde kolem.
- **Smíření** (`reconcileHouseCaptives` v `homeDay` před `afterLosses`): zajatec v domě, od jehož
  zajetí uplynulo `CAPTIVES.reconcileDays` (365) dní, z výpravy zmizí (`dropEmpty`); jeho živá ves
  dostane `captive-reconciled` (`applyCaptiveReconciled` – odejde jako prodaný), ves domu
  `captive-settled` se snímkem osoby a domem (`applyCaptiveSettled` – village-people.md, Zajatec
  v domě). Zajatec venku se smíří až první den v domě.
- **Smrt ve své vsi** (oprava 9. 12. 2026): osoba zajatce žije ve vsi zajatce a jen tam stárne
  a umírá (village-people.md – Zajatec v domě, Smrt ve své vsi). Výprava cizí vsi nečte – o smrti se
  dozví záměrem `{ kind: 'captive-out', prisonerId, why: 'died' }` (`CaptiveOutWhy`), který zapíše
  pošta (`deliverVillageMail` – `captive-died` → `queueCaptiveOut` v `application/captive-out.ts`:
  výprava hráče vsi věznitele `activeIn`, jen vede-li zajatce podle bodu, takt rána dne smrti nejdřív
  za bodem) pod jménem hráče výpravy; z webu nejde a od cizího hráče se zahodí (`stepJourney` jako
  `adopt`). `captiveOut` (`journey-house.ts`) zajatce odebere (`dropEmpty`), v domě ves domu dostane
  `captive-left`; neznámý klíč (utekl, smířil se) nic.
- **Testy** – `war/__tests__/journey-house.test.ts` (méně než 3 dny zůstane, po 3 dnech captive-left
  a předání ze dveří, Stráž u dveří stojí, zaniklá ves neutíká, vcelku = po taktech přes JSON,
  smíření v domě a ne venku, usazení pohana a křesťana, ves zajatce ho ztratí),
  `application/__tests__/step-journeys-fight.test.ts` (Stráž u domu za války uprchlého zajatce
  dostihne a zajme znovu), `application/__tests__/captive-death.test.ts` (pošta – schránka vsi
  věznitele a záměr výpravě; zajatce nevede – záměr nejde); smrt zajatce v domě i venku a záměr
  cizího hráče v `journey-house.test.ts`.

## Dobytek po kusech (plán 2026-12-08-captives-forest-herds – Úloha 13 – `domain/war/journey-animals.ts`)

Pravidla: `docs/design/groups.md` – řádky 47–49 a 54, Zajetí, les a dobytek – rozhodnutí plánu 13–15.
Čísla `HERDS` v `rules-war.ts` (`herderM` 10 m, `strayHomeDays` 3).

- **Stav** – `JourneyState.animals?: JourneyAnimal[]` (`id` z `nextId`, `species`, `villageId` – ves,
  odkud kus je, `group` – hlouček). Kus nemá věk ani vlastní polohu, jde v hloučku za jeho lidmi
  (šik kreslí scéna – Úloha 15). `JourneyState.animalHomes?` – místa vsí kusů, které nejsou domovem
  výpravy (kořist nájezdu – `takeSpoils(s, loot, raid, raid.target)`); `villagePlaceOf`
  (`journey-homes.ts`) hledá domov, další domovskou ves a `animalHomes`. Kořist z dostižených uprchlíků
  (`journey-alarm.ts`) nese ves výpravy (původ se v kořisti neeviduje – návrh Clauda).
- **Pasák** – každý živý člověk hloučku, který není zajatec (rozhodnutí plánu 6 a 14). Tempo:
  `paceOf` počítá kusy hloučků skupiny jako stádo (`headsIn` – i `herd.livestock` staršího bodu).
  Kusy jdou s hloučkem při spojení, dezerci a rozdělení, kde zůstali jen zajatci (`moveCarts`), do
  budovy a z ní (`inside` hloučku); `afterLosses` a `dropEmpty` hlouček s kusy nesmažou.
- **Rozkaz s kusy** (`order`, Vejít do lesa – `animals`, `villageAnimals`; `orderPeople` v
  `journey-parties.ts`): `animalDrive` vezme z `animals` jen kusy hloučků, které rozkaz poslouchají
  (`leadGroups` – venku, skupina hráče poslouchá); příkaz bez `animals` nechá kusy v jejich hloučcích
  jako dřív (web do Úlohy 15 kusy neposílá – kořist jde s nosiči). `addHerders` – u hloučku
  s vybranými kusy, u kterého do `HERDS.herderM` nestojí nikdo z výběru (ani nový člověk u dvorce),
  přibude do výběru nejbližší vlastní člověk (kdo rozkaz poslouchá; shodná vzdálenost – pořadí
  `members`); nikdo – kusy toho hloučku stojí. Po `gatherParty` `driveAnimals`: kusy mimo výběr
  v hloučcích skupiny výběru zůstanou stát (`strayGroup` – nová skupina na místě hloučku,
  `strayTick`), vybrané kusy přejdou k nejbližšímu hloučku skupiny do `herderM`, kusy ze vsi
  (`villageAnimals`, ves `home` příkazu) k nejbližšímu hloučku u dvorce své vsi (`addAnimals`) –
  nikdo tam není (nebo příkaz neplatí), ves je dostane zpět (`herd-in`). Hlouček, kterému nic
  nezbylo, zmizí (`dropHerdless`).
- **Kusy ze vsi** (`application/expedition.ts`) – `ExpeditionInput.animals`, `villageAnimals`; ves
  je vydá v zápisu `carryOut` spolu s lidmi ze vsi (jen s nimi, jen rozkaz a Vejít do lesa –
  `drivesHerd`): `takeAnimals` nejvýš co má, napřed dospělé (`takeHerd`), záměr nese skutečné počty;
  nová výprava je má v hloučku 0 (`NewJourney.animals`), skončená výprava je vrátí (`release` –
  `herdIn`). `animals` jen celá čísla bez duplicit (nejvýš `MAX_ANIMALS` – ochrana vstupu).
- **Stádo bez pasáka** (`animalsTick` po `settleInside`): `isStray` – hlouček s kusy bez živého
  člověka, který není zajatec. Stádo dostane vlastní skupinu, která stojí (`standAlone` – zajatci
  a padlí zůstanou v původním hloučku; hlouček jen s kusy, který šel, zastaví); `herdParty` – skupině
  jen se stádem neběží čekání ani `turnHome` lidí. Vlastní hlouček s pasákem, který venku stojí
  (`arrived`) do `herderM` na téže mapě, si ho vezme (`claim` – nejbližší; kdo jde kolem, ne – jinak
  by pasák, který právě odchází, stádo hned vzal zpět; návrh Clauda). Po `HERDS.strayHomeDays`
  (`strayTick`) `strayHome` – kusy každé vsi v nové skupině `returning` k místu vsi kusů; zaniklá ves
  (`villageGone`) či ves neznámého místa – stojí dál. Stádo na cestě domů si vlastní taky vezme.
  Hlouček jen se stádem (`herdOnly`) nemá oči – `discover` ho přeskočí a varování vsí ho nevidí
  (`journeyAlarmHost`); fakta `presencesIn` ho nenesou (bez lidí) – cizí stádo je Úloha 14.
- **Domů** (`finishGroup` → `animalsHome`) – hlouček, který došel domů, pošle vsi, kam došel
  (`groupHome` – ves lidí, hlouček jen se stádem ves prvního kusu), `herd-in { refId, livestock }`
  na další den; i cizí kusy se sečtou (řádek 47). Ves (`herdIn` v `refugees.ts`) je přičte jako
  dospělé. Starší bod s `herd.livestock` doručí stádo v `campaign-return` jako dřív.
- **Pohled** (Úloha 15) – kusy nese hlouček: `PartyView.groups[].animals` (id a druh),
  cizí skupina `ExpeditionVisitor.groups[].animals` (jen druhy – i cizí stádo bez pasáka v dohledu,
  ať k němu hráč pošle člověka); `ExpeditionView.herd` už jen stádo staršího bodu (`state.herd` –
  počty a odvedení). `forestViews` a pohled nájezdu počítají kusy hloučků (`headsIn`).
- **Rozkaz jen kusům** (Úloha 15 – `commandAnimals` v `application/expedition.ts`): výběr bez lidí
  s `animals` – `herdersOf` (`journey-parties.ts` – `addHerders` nad všemi lidmi, kteří rozkaz
  poslouchají) najde pasáky; rozkaz dostanou pasáci jedné vsi (`commandParty` s jejich čísly
  a kusy), kusy ze vsi bez lidí se nepoužijí; bez pasáka, jiný příkaz než rozkaz či Vejít do lesa –
  `nobody`. Web posílá s lidmi vždy `animals` (i prázdné – kusy, které lidé opustí, zůstanou stát;
  kořist nájezdu tedy jde s nosiči, jen když ji hráč vybere s nimi – řádek 48).
- **Útěk do lesa při varování** (Úloha 12) nechává stádo dál v `refuge.hidden` vsi – kusy z něj
  nevznikají (předání kusy už nese – Cizí stádo –, převod útěku ale mění hru; plán, odchylky Úlohy 14).
- **Testy** – `war/__tests__/journey-animals.test.ts` (kusy ze vsi tempem stáda, kusy ze vsi bez
  pasáka zpět, výběr části stáda, pasák do 10 m, nikdo – stojí, stádo bez pasáka 3 dny a domů
  `herd-in`, vlastní člověk si stádo vezme, kořist z nájezdu, zaniklá ves – stojí, vcelku = po
  kouscích přes JSON, kusy v lese), `journey-raid.test.ts` (kořist kusy, domů `herd-in`),
  `journey-upgrade.test.ts` (starší bod se stádem počtů), `application/__tests__/expedition.test.ts`
  (ves vydá kusy s lidmi ze vsi, napřed dospělé).

## Cizí stádo (plán 2026-12-08-captives-forest-herds – Úloha 14 – `domain/war/journey-herd-claim.ts`)

Pravidla: `docs/design/groups.md` – řádky 49 a 54, Zajetí, les a dobytek – rozhodnutí plánu 15 a 19.
Stádo bez pasáka si vezme i člověk jiné výpravy, který u něj stojí – i stádo, které po 3 dnech jde
samo domů; stádo s pasákem ne (pasáka je třeba zahnat, zajmout nebo zabít).

- **Fakta** – `strayHerdsIn(s, cell)`: hloučky výpravy na mapě, které jsou stádo bez pasáka
  (`isStray`) venku (ne `inside`) – stojí, nebo jdou domů (`strayHome`). `StrayHerd { journeyId,
group, cell, pos, animals, tick }` – `pos` je poloha na konci taktu bodu `tick`, stejně jako
  u skupin (`presencesIn`): jdoucí stádo mění polohu, takže se jeho bod ukládá každé kolo
  (`playerSeesChange`), stojící až po `CHECKPOINT_TICKS`. Ve workeru
  `CampaignWorld.herdsOn` z `herdsOnCell` (`application/party-presence.ts` – body výprav na políčku
  `onCell`, bez výpravy, která se počítá); `LoadingDeps.herds` přes `partyWorld`, mapy stojících
  hloučků (`herdClaimCells`) se načtou předem (`herdCells`) – jinak by první takt kola čekal
  a počítal se dvakrát. Výprava místní mřížky ani skončená výprava nic.
- **Nárok** – `claimStrayHerds` v `journeyTick` po `animalsTick`: hloučky s pasákem, které stojí
  venku (`arrived`, ne `inside`), se ptají `herdsOn` svých map (nenačtené – `MissingData`). U každého
  cizího stáda do `HERDS.herderM` od nejbližšího takového hloučku jde do `TickOut.fightCommands`
  záměr `HerdClaim { kind: 'herd-claim', group, tick, by: { playerId, villageId, person, cell, pos } }`
  výpravě stáda – `tick` takt fakt (`StrayHerd.tick` – kde stádo bylo, když ho člověk viděl),
  `person` první pasák hloučku (pořadí `members`), `villageId` domov výpravy (`activeIn` pro předání
  zpět), `cell`/`pos` místo hloučku. Jednou na stádo
  (`JourneyState.herdClaims` – `<journeyId>:<hlouček>`), doručení `queueFightCommand` jako záměry
  z boje (za hráče výpravy stáda, takt `max(tick, bod + 1)`).
- **Předání** – `giveHerd(s, claim, tick, out)` (záměr `herd-claim` jen od hráče výpravy – zapisuje ho
  doručení): hlouček `group` je pořád stádo bez pasáka venku a v taktu fakt `claim.tick` byl do
  `herderM` od místa nároku. Kde byl, spočte výprava stáda ze své cesty – `groupPosAt(s, g, tick - 1,
claim.tick)` v `journey.ts`, stejně jako `groupSetOut` pro scénu: zpět po současném úseku
  (`leg.walkedM`) o kroky skupiny (`partyStepM`) za takty od fakt; stojící stádo, hlouček bez úseku
  a starší záměr bez `tick` – kde je teď; v taktu fakt ještě před úsekem (přešel okraj) – začátek
  úseku. Nárok a ověření tak posuzují totéž místo, jdoucí stádo se mezi nimi posune a nárok na kraji
  `herderM` se neztratí. Pak kusy pryč (`takeHerd`, hlouček a prázdná skupina zmizí; výprava bez
  skupin končí – `settleDone`) a `TickOut.adoptions` dostane předání hráči `by.playerId` / vsi
  `by.villageId` na tom místě: `adopt` s `people: []`, `animals` (druh a ves – ves člověka, který si
  stádo vzal, návrh Clauda) a `herder` (ten člověk), `adoptId` `herd:<výprava>:<hlouček>:<takt>`.
  Dva nároky téhož taktu – první v pořadí záměrů stádo vezme, druhý najde hlouček pryč. Stádo
  mezitím dostalo vlastního pasáka, došlo domů, vyrazilo domů po nároku na stojící hlouček
  (`strayHome` – nový hlouček; nárok na něj pošle člověk znovu z nových fakt) nebo nárok přišel
  z místa dál než `herderM` – nic.
- **Příjem kusů** – `adoptUnits` s `animals` (`receiveAnimals`, `herderNear` v `journey-animals.ts`):
  kusy jdou do hloučku pasáka `herder`, je-li živý, není zajatec a jeho hlouček stojí venku do
  `herderM` od místa předání; jinak s předanými lidmi; jinak stojí na místě jako nové stádo bez
  pasáka (`strayTick` = takt předání) – po 3 dnech jde do vsi kusů. Ves kusu, jejíž místo výprava
  nezná (`villagePlaceOf` – nová výprava jen s předáním), nahradí domov výpravy. Stejné `adoptId`
  podruhé nic (`adopted`), doručení podruhé záměr nezapíše (`deliverAdoptions`) – kusy jednou.
- **Vozy bez vozky** (groups.md – Doplnění 10. 12. 2026, vozy u hustého lesa; `journey-cart-stand.ts`)
  – tentýž mechanismus, žádný druhý: hlouček bez lidí s vozy (`cartOnly`) je ve faktech
  `strayHerdsIn` (`strayOutside` = `isStray` nebo `cartOnly`) s `StrayHerd.carts` (počet vozů,
  `animals` 0) a kdo k němu dojde, pošle týž `herd-claim`. `giveHerd` vozy odebere (`takeCarts` v
  `journey-carts.ts`), pošle vlastní vsi výpravy událost `cart-lost { refId, cartIds }` (ves vůz i se
  spřežením ztratí – `cartIds` jen vlastní vozy, ne dřív odvedené) a předání nese `AdoptBody.carts`
  (druh, jídlo, kořist); výprava bez skupin končí jako u stáda (`settleDone`). `adoptUnits`
  (`receiveCarts`) vozy dá do hloučku pasáka, jinak s předanými lidmi, jinak vzniknou v nové skupině
  bez lidí (`standGroup` – vůz bez vozky na místě předání). Odvedený vůz je `JourneyCart.won` se
  záporným číslem ve výpravě (patří žádné vsi): jídlo a kořist domů jako u vlastních vozů
  (`bringFoodHome`, `lootHome`), vůz samotný doma ohlásí událost `cart-won { kinds }` – ves ho dostane
  (`addCart` se stářím `builtDays` z `JourneyCart.builtDay` – vůz se odvedením neomladí, oprava 10. 12. 2026; starší událost bez `builtDays` – jako nový) a vůz do `away-ends.cartIds` nejde.
  Odvedený vůz lze odvést znovu (druhá výprava dostane `cart-won`, ves `cart-lost` nedostane).
  Test `war/__tests__/journey-cart-claim.test.ts`.
- **Testy** – `war/__tests__/journey-herd-claim.test.ts` (fakta, nárok → předání → kusy v hloučku
  pasáka a doma `herd-in` do jeho vsi, předání dvakrát – kusy jednou, dva nároky téhož taktu, vlastní
  pasák mezitím, stádo na cestě domů – fakta, nárok podle polohy v taktu fakt i odmítnutí, došlo
  domů, po kolech kolem člověka jiné výpravy, nárok zdaleka, stádo s pasákem si cizí nevezme, pasák
  odešel – stádo stojí a jde do vsi nového majitele, vcelku = po 1 / 7 / 40 taktech přes JSON
  u nároku i předání jdoucího stáda),
  `application/__tests__/unit-adoption.test.ts` (předání kusů do běžící výpravy a nové výpravy,
  podruhé nic), `step-journeys-fight.test.ts` (nárok a předání přes worker jednou – stojící stádo
  i stádo, které jde domů kolem cizích lidí),
  `packages/db` `journey-repository.db.test.ts` (`herdsOnCell` z bodů výprav).

## Odzbrojit (village-conquest.md – Odzbrojit a nastěhovat se – `domain/war/journey-disarm.ts`)

Příkaz `{ kind: 'disarm'; people? }` (`journey-parties.ts`, `case 'disarm'`) – vybraní lidé (`chosenMembers`:
aktivní, ne zajatci, ne uvnitř budovy) odloží zbraně. **Jde všude** (předletové rozhodnutí N3, návrh
Clauda – žádná podmínka domu, žádná událost do vsi, žádné `arms-laid`). `disarm(s, chosen)` nastaví
`JourneyMember.disarmed = true` každému, kdo se dá odzbrojit – `isDisarmable(m, day)`, jediný predikát pro
krok, ověření příkazu i pohled: má zbraň (`memberArmed` – muž v letech obránce `isDefenderMan` – nebo luk)
a není muž rodu, zajatec ani už odzbrojený (i chlapec či stařec s lukem; návrh Clauda); ostatní beze zbraně
a muž rodu zůstanou beze změny, opakovaný příkaz nic nemění.
Luk a toulec si člen **nechá u sebe** (`hasBow`, `quiver` zůstávají – návrat domů je vrátí `away-ends.quivers`
jako dnes); do `arms` vsi je odevzdá až nastěhovaný (`moved-in` s `quivers` ze skutečného toulce, `household-arrives` – village-people.md, Luk
a toulec u člověka). NPC velitel `disarm` nedává (`npcCommands` ho nechá projít beze změny).

Odzbrojený je do konce výpravy neozbrojený: `memberFightStrength` (`fight-strength.ts`) mu dá sílu
`WAR.strength.defenderOther` bez `armed` a bez luku, v boji, na lovu (`newHunterOf`) ani zápalnými šípy (`isBowman`) nestřílí (`attackerBow` vrací {}, `archersOfMembers`
ho vynechá a fakta hloučku nesou `PartyPresence.groups[].disarmed` → `PartySpot.disarmed` v `partyDefenders`).
Vzdá se, jakmile ho dostihne ozbrojený (jako každý neozbrojený). `isArmedMember` (`journey-inside.ts`) pro odzbrojeného vrací false – vejde
do obydlí jako neozbrojený a nastěhuje se (Nastěhovat se, Budova).
Testy: `domain/war/__tests__/journey-disarm.test.ts`.

### Use-case a pohled: Odzbrojit a Vejít neozbrojených (plán Dobytí vsi, fáze 1 – Úloha 5 – `application/expedition.ts`, `expedition-view.ts`, `house-here.ts`)

- **`ExpeditionCommand` `{ kind: 'disarm' }`** – `chooseFor` pošle dál jen členy výpravy (lidé ze vsi nemají co
  odložit), `verifyDisarm` chce někoho, kdo se dá odzbrojit (`isDisarmable`) a stojí venku (ne v domě, lese
  ani kostele – `group.inside`), jinak `nobody`; jsou-li všichni takoví v boji (`engagedGroups`), `engaged`. **Žádné `no-house-here`** (předletové rozhodnutí N3 –
  Odzbrojit jde všude). `bodyOf` zapíše `{ kind: 'disarm', people }`.
- **Vejít neozbrojených** (`verifyHouse`) – `settlingOnly(plan)`: ve výběru je někdo a nikdo není ozbrojený
  (`memberArmed` členů, `recruitArmed` lidí ze vsi); pak se do obydlí vsi výpravy nebo jiné vsi rodu na mapě
  hloučku (`houseVillageHere`) napřed ověří, že se někdo smí nastěhovat (`anySettler` – `maySettleIn` jádra
  s rodem domovské vsi z `villageHouseId`; zajatci a lidé ze vsi vejdou), jinak `nobody`; obydlí musí stát
  (`dwellingStands`), jinak `no-house`; a místo (`houseRoomRefusal` na mapě obydlí – vlastní ves, domov
  výpravy, nebo mapa vůdce výběru `leaderCell` u jiné vsi rodu), jinak `house-full`. Místo je **totéž počítání jako
  krok** (`settleMembers`): `dwellingRoom` jádra (kapacita − obyvatelé − `JourneyState.movedIn`, které ves
  nezapsala) minus lidé výprav uvnitř – vlastní (`GroupInside`) i cizí z faktů mapy (`houseGroupsIn`,
  `partiesOnCell`). Bez výpravy kapacita − `dwellingResidents`. S ozbrojenými ve výběru zůstává dosavadní
  pravidlo (vejde se, kolik se vejde, bez `house-full`). Dvorec a dílna jsou obydlí jako ostatní (N1), kostel
  ne. Neozbrojený člen i s plným domem u dveří dál stojí, rodinu ze sídla vsi krok nenastěhuje (`mayMoveIn`).
- **Lidé ze vsi** (`chooseFor`) jdou s `enter` do obydlí **své vsi** ozbrojení i neozbrojení, kteří se smí
  nastěhovat (`recruitMaySettle` – ne muž rodu ani rodina ze sídla; ta by jen stála u dveří) (Rozhodnutí
  plánu 8, Martin 13. 12. 2026); s člověkem výpravy ve výběru zůstávají doma (jeden záměr bez zámku vsi).
- **Pohled:** `PartyView.people[].disarmable` (`personView` – `isDisarmable`). Žádné `groups[].houseHere`
  (předletové rozhodnutí N3). Web: důvod u kurzoru `house-full` – „V domě není místo.“ (`HOUSE_FULL`);
  tlačítko Odzbrojit jen u lidí venku a mimo boj (`expeditionButtons` – `inHouse`, `engaged`).
- Testy: `application/__tests__/expedition-settle.test.ts`, `expedition-view-disarm.test.ts` (svět
  `expedition-settle-world.ts`), upravené `expedition-church.test.ts` (neozbrojení ze vsi s Vejít).
- **Konec výpravy po nastěhování** – nastěhoval-li se poslední hlouček, `journey.ts` po `settleInside` zavolá `settleDone` (výprava bez skupin a bez lovu končí, ves dostane `away-ends` bez lidí); bez toho by prázdná výprava zůstala aktivní a držela ves na svém dni. Web: `parseCommand` (`lib/expedition-input.ts`) přijímá `{ kind: 'disarm' }`.
- **E2e** – `apps/web/e2e/settle-in.spec.ts` (projekt `worker`): žena z výpravy vejde pravým tlačítkem do prázdného
  obydlí vsi a bydlí v něm i s dítětem (panel domu ukáže obyvatele); vesničan s lukem – Odzbrojit (tlačítko
  zmizí, luk má u sebe), pak vejde do obydlí a luk přibude do zásob vsi (panel dvorce, `wares-bows`).

## Vybavení budov k dispozici (plán Dobývání budov – Úloha 2 – `domain/war/building-access.ts`)

Pravidla: `docs/design/building-capture.md` – Vybavení budovy; technika (návrh Clauda): Rozhodnutí
plánu 1–5. Čisté funkce nad stavem výpravy a vsi, bez I/O.

- **`atWarWith(villageId, world)`** – rod vsi ve válce s rodem výpravy (`alarmOf` + `enemyHouses`);
  ves bez rodu válku nemá, nenačtený rod – `MissingData`. Jediný predikát války: používá ho i
  `tradeAtVillage` (`journey-trade.ts`, odmítnutí `war`).
- **`buildingsAtHand`** – `enterableBuildings` vsi bez budov, ve kterých stojí hloučky jiného rodu
  (fakta `PartyPresence.house` / `church`, `p.houseId !== s.houseId`); poražení u dveří (`JourneyState.doors`,
  `JourneyChurch.beaten`) budovu neblokují. Válku ověřuje volající. Spící (vymřelá, opuštěná) ves
  nevydává nic (`isVillageAsleep` → prázdný seznam, návrh Clauda): nepřijímá schránku, takže by
  `building-taken` nikdy neubylo a po `forgetTaken` by zásoby vznikly znovu; stejně `fetchGoodsOf`
  (přehled trhu) u ní fetch nenese. **`wholeGoods`** – vybavení k nabídnutí hráči (`atHand` pohledu
  odvozu, `MarketVillage.fetch`) dolů na celé kusy u kusového zboží (zlato, luky, klády…) a kusových
  surovin (hroty, klády): klient i server (`cleanTake`) se shodnou, zlomek zůstane v budově.
- **`stockAtHand`** – `buildingStock` (`withoutSeed`, `keptGrain` vsi) minus `JourneyState.taken`
  té vsi se dnem > `village.lastDay` (ves to ještě nezapsala; i ves dopočtená přesně ke dni výpravy
  vzaté ještě nezná), odečtené v pořadí budov. `sumGoods` vybavení sečte.
- **`takeFromBuildings`** – ubere z budov v pořadí, nejvýš co v nich je; každé budově jedno
  `building-taken` na `max(s.day, lastDay) + 1` (`lastDay` = `village.lastDay`; `ref`
  `journey:<id>:<takt>:<n>`, `leader` z `s.leaderName`) a zápis do `taken` (jeden záznam na ves a den).
  `eaten` – snědli to. Den zápisu musí být tentýž, na který schránka zprávu posune: zpráva pro už
  spočtený den připadne na `lastDay + 1`, a ves dopočtená dál než výprava by jinak (`taken.day` ≤
  `lastDay`) ukazovala vzaté jako nevzaté a výprava by vzala totéž podruhé (Úloha 7 – opraveno).
- **`loadTaken`** – nakládá po druzích v zadaném pořadí do `roomForPurchase`: obilí napřed do jídla
  lidí (`foodKg`), jídlo, víno a vosk do kořisti (`loadGoods`), ostatní zboží, mince, zlato a suroviny
  do nákladu stáda (`JourneyHerd.goods`, `.raw`; smí ho nést jen hlouček stáda – jinak se druh
  přeskočí). Mince a zlato neváží (vždy celé), kusové zboží a suroviny (hroty, klády) jdou celými kusy.
- **`forgetTaken`** – na začátku dne výpravy (`journey.ts`, před `roadFoodDay`) zapomene `taken` se
  dnem < `s.day`.
- **Suroviny v nosnosti** (`journey-trade-load.ts`): `RAW_UNIT_KG` (hlína, ruda, houba kg, hrot
  `ARROWHEAD.ironG` / 1000, kláda `TRADE_GOOD_VALUES.logs.carryKg`), `rawWeightKg`;
  `roomForPurchase` a `goodsWeightKg` počítají i `JourneyHerd.raw`. Domů jdou v `campaign-return`
  (`lootHome` – `JourneyHerd.raw` do `RaidLoot.raw`).
- **Hloučky v obydlí ve faktech** (`application/party-presence.ts` – `presencesIn`): za každé obydlí
  jedna položka s `house`; `outsidePresences` je vynechá (nikdo je nevidí ani nenapadne), `houseGroupsIn`
  (`journey-inside.ts`) je najde.
- Fixtury testů: `domain/war/__tests__/capture-fixtures.ts` (cizí ves Kněžice, výprava Lhoty, běh po kouscích).

## Na místě – jídlo z budov a Zapálit (plán Dobývání budov – Úloha 6 – `domain/war/journey-building-food.ts`, `journey-set-fire.ts`)

Pravidla: `docs/design/building-capture.md` – Vybavení budovy, Zapálit; technika (návrh Clauda):
Rozhodnutí plánu 9 a 10, Rozhodnutí 13. 12. 2026 (návrh Clauda) („věc, která ve hře nedává smysl, je
chyba“ – Zapálit nepůsobí z dálky).

- **Jídlo z budov** (`eatFromBuildings(s, world, out)`, volá `roadFoodDay` před `eatOnRoad`): na každé
  mapě hloučků výpravy, kde stojí cizí ves ve válce (`atWarWith`; vlastní vsi výpravy ne), jedí lidé
  se zásobou `foodKg` (ne zajatci) v pořadí `members` napřed z budovy, ve které jsou (`inside`), pak
  z ostatních budov `buildingsAtHand` (zásoby `stockAtHand`, tedy bez už vzatého), z každé poměrně
  ze všech jedlých druhů (`FOOD_GOODS`; víno v litrech jako kg – `edibleLootKg`). Každé budově,
  ze které se jedlo, jedno `building-taken` s `eaten` (`takeFromBuildings`). Vrací snědené kg po
  číslech lidí; `eatOnRoad(s, day, fed)` jim odečte potřebu a ze svého jedí jen zbytek. Ves v míru,
  budova s cizími lidmi, nebo nic jedlého – jedí, co nesou.
- **Zapálit** (`JourneyCommand` `set-fire { villageId, building }`; `applyCommand` → `setFire`):
  budova musí být k dispozici (`buildingAtHand` – ves je na mapě výpravy, válka, nikdo cizí uvnitř;
  vlastní ves se nezapaluje) a stát (obydlí; kostel se střechou). Muže vybírá `torchBearer(s, cell,
at, grid)` – živý, nezraněný, ne zajatec, ne uvnitř budovy, skupina nebojuje (`engaged`, boje
  `fights`), hlouček na mapě vsi, který k budově dojde (`houseReachable`); nejbližší, při shodě první
  v `members`. Sdílí ho `application/expedition.ts` (`commandSetFire`), takže hráč vidí důvod
  předem. Výběr po vzoru `chosenMembers` (rozkazy neslyší dezertér, posel, napadená skupina); není
  to `pickMessenger` – ten vybírá z lidí vsi, ne z výpravy na mapě.
- **Chůze, ne zázrak:** `setFire` zadá vybranému muži obyčejný Útok (`applyCommand` `attack`) na
  budovu s `mode: 'burn'` a `raided: true` (válka už je). Muž dojde do `WAR.burn.reachM` a budova
  chytne v taktu příchodu – obydlí cestou Útoku s Ctrl (`approachBuilding`: `building-fire` s tím,
  co v budově je, `burned` = vybavení bez jídla, lidé výpravy uvnitř vyjdou), kostel `hand: true`
  (`ChurchTarget.hand`, `torchChurch` v `journey-church.ts`: dveře, `church-fire` se svíčkami
  a vínem, bez šípů a žebříku; `lightChurch` s `how: 'hand'`). Nikdo schopný – příkaz nic neudělá.
- **Use-case** (`commandSetFire` v `application/expedition.ts`; `ExpeditionCommand` `set-fire`): bez
  výběru lidí (`input.people` prázdné), vyřízený před `select`. Odmítnutí: `not-at-war` (rod vsi
  není ve válce – `buildingsAtHandOn`), `no-target` (výprava mimo mapu vsi, budova mimo dosah
  či nestojí, ke kostelu / domu nikdo nedojde, nebo „Nikdo nemůže zapálit.“, když nikdo schopný
  není). Záměr `set-fire` nese ves a budovu, muže vybere krok výpravy.
- **Budovy k dispozici** (`application/building-hand.ts` – `buildingsAtHandOn`): jedno místo pro
  Vejít (`buildingAtHandOn`), Zapálit a pohled. `ExpeditionView.atHand?: { villageId; buildings }[]`
  – vsi ve válce na mapách hloučků výpravy s aspoň jednou budovou k dispozici (čte se z portů
  `JourneyReadDeps.trade` a `journeys.onCell`; bez nich chybí). UI zašedne Zapálit u budovy mimo ně.
- Testy: `domain/war/__tests__/journey-building-food.test.ts`, `journey-set-fire.test.ts`,
  `application/__tests__/expedition-set-fire.test.ts`.

## Odvoz z budov skupinou (plán Dobývání budov – Úloha 7 – `domain/war/journey-take.ts`, `application/building-take.ts`)

Pravidla: `docs/design/building-capture.md` – Vybavení budovy (Odvézt); Martin 13. 12. 2026: suroviny
dílen se odvážejí taky, co se nevejde, zůstane v budově.

- **Příkaz** `take-goods { people?, villageId, wants: TradeGoods, raw?: CraftRaw }` (`applyCommand` →
  `takeAtVillage`): z vybraných lidí odvážejí stojící hloučky (`standingForTrade`) na mapě prvního
  z nich; ves mapy musí být `villageId`. Bez placení a bez mincí rodu – jen náklad skupiny.
  Upozornění `group-took` (`{ journeyId, villageId, goods, raw? }`) nebo `group-take-refused`
  (`{ journeyId, villageId, reason }`, `TakeReason`: `busy`, `npc-led`, `no-host`, `peace`,
  `nothing`, `no-room`).
- **`takeGoodsHere(s, groupIds, villageId, wants, order, ctx, out, only?)`** – společné jádro (odvoz
  skupinou, výprava pro věci, NPC): válka (`atWarWith`), ves ke dni výpravy (`villageAt(…, s.day)`),
  `buildingsAtHand` (volitelně jen budovy `only`) → `stockAtHand` → `wants` oříznuté na to, co je
  v budovách → `loadTaken` (co se vejde, v pořadí `order`) → `takeFromBuildings` jen to, co se
  naložilo (se `village.lastDay`). Nic v budovách – `nothing`, nic se nevešlo – `no-room`.
- **Souběh s dopočtem vsi:** zpráva `building-taken` jde na `max(s.day, lastDay) + 1`, tedy přesně na
  den, na který ji schránka zapíše; `stockAtHand` odečítá `taken` se dnem > `lastDay` a `forgetTaken`
  zápis zapomene až po dni výpravy za ním. Součet vsi a nákladu se při opakovaném odvozu nemění
  (testy `journey-take.test.ts` – ves spočtená do dne odvozu i dál než výprava;
  `step-journeys-take.test.ts` – skutečná schránka).
- **Use-case** (`commandParty` → `verifyTake`; `ExpeditionCommand` `take-goods`): `takeSpot`
  (`application/building-take.ts`) – skupina stojí na mapě vsi (`trade-not-here`), rod vsi je ve
  válce (`not-at-war`, přes `buildingsAtHandOn`); tvar objednávky `cleanTake` (zboží z `TRADE_GOODS`
  bez lidí, mince a zlato smí, kusové zboží a hroty a klády jen celé; jinak `trade-bad`). Záměr nese
  očištěné `wants` a `raw`. Výběr lidí jako Obchod (jen lidé výpravy, ne noví ze vsi).
- **Pohled:** `PartyView.take?: PartyTakeView { home, villageId, name, atHand, carried, room }`
  (`partyTakeView` – táž `takeSpot` jako příkaz; `atHand` = `sumGoods(stockAtHand)` budov k
  dispozici). Web ho začne číst v Úloze 11. Věty upozornění: `apps/web/lib/player-notices.ts`.
- Testy: `domain/war/__tests__/journey-take.test.ts`, `application/__tests__/expedition-take.test.ts`,
  `step-journeys-take.test.ts`.

## Výprava pro věci (plán Dobývání budov – Úloha 8 – `domain/war/journey-fetch.ts`, `application/fetch-party.ts`)

Pravidla: `docs/design/building-capture.md` – Vybavení budovy (Odvézt, cesta 2); Rozhodnutí plánu 11
(návrh Clauda). Hráč z blízké vlastní vsi vyšle lidi a vozy pro vybavení budov vsi ve válce – co
vzít, vybere doma předem (zboží z `TRADE_GOODS` i suroviny dílen). Výprava je skupina na mapě jako
posel, cestou ji jde napadnout.

- **Stav:** `JourneyParty.fetch?: JourneyFetch { to, wants, raw?, loaded? }` (`journey-types.ts`; nové
  volitelné pole, převod stavu žádný). `loaded` = hotovo (naložila, nic neměla k dispozici, nebo ji
  napadli). Hráč ji neřídí – `chosenMembers`, `chosenCaptives` i `leadGroups` ji vynechávají jako
  posla (`p.fetch`); značka zůstává celý život skupiny.
- **Příkaz** `fetch { recruits, carts, to, wants, raw?, home? }` (`journey.ts` – jen záměr pod
  jménem hráče výpravy, z webu nejde): `addFetch` založí novou skupinu doma (lidé s vozy, `joinCarts`)
  a rozkaz Jdi k `to.pos` pochodem (bez tempa posla). `newFetchJourney` – nová výprava jen s ní
  (`newJourney` se skupinou 0 a rozkazem Jdi, `parties[0].fetch`).
- **Krok** (`fetchTick`, v taktu hned za `messengerTick`): napadená (`engaged`) – `loaded`, nic
  nenaloží; po boji (`loaded`, bez `engaged`, `phase` `out`) `turnHome`. Všechny hloučky došly na mapu
  cíle (`arrived`, `sameCell`) – `takeGoodsHere(s, hloučky, to.villageId, wants, TRADE_GOODS, ctx,
out)` (válka, budovy k dispozici bez cizích lidí uvnitř, co unese; co se nevejde, zůstane v budově),
  pak vždy `loaded` a `turnHome` – ať se naložilo cokoli (mír nebo nic k dispozici = domů prázdná).
  Doma se náklad stane kořistí (`campaign-return`), jako u každé výpravy.
- **Lidé** (`pickFetchCrew(state, day, villageId, n, taken)`): `n` volných lidí v pořadí
  `pickMessenger` (opakovaně, s přibývajícími čísly `taken`), vždy pěšky (`onFoot`); nestačí – null.
- **Odeslání** (`sendFetchParty`, `FetchSent`: `sent`, `nobody`, `not-at-war`, `bad`, `unreachable`):
  `cleanTake` (jinak `bad`), cíl z `marketOverview` (nevlastní, nezablokovaný, jinak `unreachable`),
  válka mezi rody (`wars.activeBetween`, jinak `not-at-war`); posádka `marketCrew({}, wants,
vozy, rawLoad(raw))` – vozy `tradeCarts` (se spřežením, čtyřkoláky napřed), lidé `pickFetchCrew`, jídlo na cestu
  `takeTravelFood`, `sendAway` (`journey`, `fed`), `takeTravelCarts`; vše v jednom zápisu vsi
  (`editVillage`). Suroviny posádku určují (návrh Clauda, bez nového čísla): `rawLoad` je převede na kg (`RAW_UNIT_KG`, bez klád) a klády kusově do nákladu zpět (`marketCrew` – čtvrtý parametr), takže objednaná ruda nebo klády jdou unést.
  Běžící výprava vsi – záměr `fetch` (nejdřív za jejím bodem), jinak `newFetchJourney`; nevyjde-li
  zápis, lidé a vozy jsou doma (`release`). Skončí-li výprava dřív, než skupina vyjde,
  `strandedIntents` vrátí lidi i vozy (`away-ends` s `personIds` a `cartIds`).
- **Přehled trhu:** `MarketDeps.fetch?: FetchViewDeps { wars }`; `MarketVillage.fetch?: BuildingGoods`
  u vsi ve válce s rodem hráče (součet `buildingStock` všech `enterableBuildings` bez osiva) –
  kolik bude opravdu k dispozici, ukáže až mapa vsi (lidé uvnitř budov). Bez portu a u správce
  chybí.
- Testy: `domain/war/__tests__/journey-fetch.test.ts`, `application/__tests__/fetch-party.test.ts`.
