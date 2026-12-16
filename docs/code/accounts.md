# Kalendář a účty hráčů

Mapa kódu (přesunuto z CLAUDE.md 21. 10. 2026).

## Herní kalendář

Pravidla v [docs/design/calendar.md](../design/calendar.md). Hlavní API z `@bohemia/game`:

- `getWorldState(nowMs, world)` – stav světa (`not-started` / `running` s herním datem / `ended`)
- `realTimeOf(date, world)` – skutečný okamžik, kdy herní den začíná (pro plánování událostí)
- `resolveWorldClock(env)` – ostrý svět, nebo testovací svět z `WORLD_START` a `WORLD_END`

Testovací svět: zkopíruj `apps/web/.env.example` do `apps/web/.env.local` a nastav obě
proměnné – příklady (svět od dneška, zrychlený svět) jsou přímo v souboru.

## Novinky – roky ciziny a odhad mapy

Pravidla v [docs/design/discoveries.md](../design/discoveries.md) a
[news.md](../design/news.md) – Objevy z ciziny. Věci, které dřív šly od pevného roku (vypletený
dům, srub a dvorec, roštová a komorová hradba, vinice, mincovna, trojpolí, hlubinné zlato, mosty),
jsou novinky. Cizina zná novinku od roku vzniku; **ves ve světě ji zná jen ze zprávy** – přinesou
ji lidé (karavany, osadníci a další nositelé – [news.md](news.md)). Šíření po mapách zůstalo jen
jako odhad pro kalibraci krajin.

- **Doména světa** (`domain/world/discoveries.ts`, čísla `rules-discoveries.ts` – `DISCOVERY_YEARS`
  prostřední roky, `DISCOVERY`): `discoveryOrigin(worldSeed, novinka)` místo a rok vzniku (los
  `'discovery:' + jméno`, rok po roku `'year:' + t`, `discoveryChance` s `detExp` – soubor je
  v deterministické vrstvě ESLintu), `discoveryYearAt(origin, cell)` (Čebyševova vzdálenost; `null`
  = rok vzniku – rok ciziny), `discoveryYearsAt(worldSeed, cell)` všechny novinky s návazností
  (`DISCOVERY_PREREQUISITE`: srub po vypleteném domě, komorová hradba po roštové, kamenný most po
  dřevěném – rok je nejméně rok její předchůdkyně). Roky ciziny (`cell` null) bere i
  `abroadTidings` (news.md – Karavany).
- **Ves** (`village/core/discoveries.ts`): `knowsDiscovery(state, novinka, day)` = den ≥
  `discoveryDayOf` – dřívější z 1. 1. roku `discoveryYearOf` a dne zprávy v `tidings`. Ves se
  zprávami a bez roků (`knowsFromTidingsOnly` – ves ve světě) rok nemá (`discoveryYearOf` → null),
  zná jen ze zprávy; odříznutý nováček má roky ciziny v `VillageState.discoveries`; ves bez obou
  zná prostřední rok (testy, kalibrace, zlaté otisky). Brány – `dwellingYearReason`,
  `bestHouseTypeOn`, `manorTypeOn` (log-house.ts), `vineyardYearReason`, `workshopBlocked`
  a `startWorkshop` (mincovna), `wallAvailable` / `wallYearReason` (fortification/cost.ts),
  `threeFieldAllowed` (faith.ts); důvod `NOT_YET_KNOWN` („Zatím neznámé“).
- **Port** `VillageRepository.discoveriesOf(settlementId)` – adaptér: sídlo s políčkem světa
  `'in-world'`, odříznutý nováček (sídlo bez políčka) `discoveryYearsAt(worldSeed, null)` (roky
  ciziny), neznámé sídlo null. Založení (`withFoundingKnowledge`) a převod při načtení: news.md
  (Převod, Založení).
- **Rozhraní:** zašedlé varianty opevnění počítá server do `VillageView.blockedFortVariants`
  (`fortVariantsBlocked`) – roky novinek klient nedostává; náhled přestavby úseku je bere
  z `FortRerouteContext.blocked`.
- **Kalibrace krajiny:** `withSeatDiscoveries` (world-seat.ts – `seatOnWorld`) dá výřezu sídla
  `SkeletonSlice.discoveryYears` (hlubinné zlato a roštová hradba, v `skeletonKey`); `assetValue`
  a `drawAssets` podle nich cení hlubinné zlato a lom (`AssetYears`, premium/value.ts).

## Účty hráčů

Pravidla v [docs/design/accounts.md](../design/accounts.md). Na serveru `getSession()`
(`apps/web/lib/session.ts`), v prohlížeči `authClient` (`lib/auth-client.ts`). Instance Better
Auth vzniká líně přes `getAuth()` – `next build` stránky jen importuje a databázi nepotřebuje.

- **Registrace s pozvánkou:** volitelné pole „Pozvánka“ (`?pozvanka=` ho předvyplní). Server
  action `checkInviteAction` (`app/register/actions.ts`) kód zkontroluje: platný uloží do cookie
  `bohemia_invite` (httpOnly, 14 dní, `lib/invite-cookie.ts` – přežije i přesměrování přes
  Google), neplatný dá „Pozvánka neplatí.“ a registrace jde dál bez něj. Po vytvoření uživatele
  (`databaseHooks.user.create.after` v `lib/auth.ts`) se kód z cookie jen **zarezervuje**
  (`reserveInvite`); vazalem se pozvaný stane až při vstupu do hry. Podrobnosti: `world.md`.
- **Jazyková skupina** (návrh: `docs/design/newcomers.md` – Jazyková skupina): `cs`, `en`, `de`,
  `pl`, `it`, `fr`, `es` (`domain/world/languages.ts` – `LANGUAGE_GROUPS`, `isLanguageGroup`).
  Registrační formulář má nativní `select` „Jazyk“ (výchozí čeština, názvy v
  `lib/language-names.ts`); `language` je vstupní pole uživatele v Better Auth (`input: true`),
  `databaseHooks.user.create.before` neznámou hodnotu odmítne („Neznámý jazyk.“), klient pole zná
  přes `inferAdditionalFields` (`lib/auth-client.ts`). Dosavadní účty mají `cs`. `enterGame`
  čte jazyk účtu přes volitelný `EnterGameDeps.accountLanguage` (adaptér
  `createAccountLanguages` nad `user.language`; v `GameDeps` je povinný, aby i rod po restartu hry
  zdědil jazyk účtu) a předá ho `houses.create`. Účty přes Google volí jazyk use-casem
  `chooseLanguage` (`application/languages.ts`, server action `chooseLanguageAction`) – jen dokud
  hráč nemá sídlo, jinak „Jazyk se volí jen na začátku.“; uloží jazyk účtu i živého rodu
  (`HouseRepository.setLanguage`). Rozhraní zůstává česky, jazyk je zatím jen příznak.
- **E-maily** se zatím jen vypisují do terminálu dev serveru (ověřovací odkaz se zkopíruje
  odtamtud). V produkci bez nastaveného odesílání `sendMail` záměrně spadne.
- **Vývojový účet** bez registrace: `npm run db:seed-dev` založí (nebo obnoví) ověřený účet
  v lokální DB `bohemia` (`ensureDevAccount` v `apps/web/scripts/dev-account.ts`, tam je i heslo
  vývojových účtů). Ve vývoji jde přihlásit i samotným jménem (`lib/dev-login.ts` doplní
  `@bohemia.test`).
- **Testovací svět:** `npm run db:seed-test-world` (`apps/web/scripts/seed-test-world.ts`) založí
  vývojové účty Krok, Lumír, Záboj a Slavoj s rody na mapě světa: Krok drží u brány světa všechny
  čtyři prémiové krajiny (každou na jiné mapě, nesousedí spolu) a mezi nimi průměrné mapy (suchá,
  s řekou bez typu, se stezkou) – na každé ves, ostatní vsi se správcem (`ensurePlayerLord`); Lumír
  sídlí hned vedle panství, Záboj a Slavoj o 2–4 mapy dál, cizí vsi mají zapnutého správce a všichni
  aktivní den (worker – Uspání nečinných). Rody a vsi zakládají porty a use-casy hry, prémiovou mapu
  `seatAt` (`world-seat.ts`), průměrnou `emptyCellTerrain`; opakované spuštění nic nezdvojí,
  `-- --reset` rody zruší přes `restartGame` s `discard: true` (jen skripty – živé vsi do archivu,
  rod skončí, rody pod NPC po resetu nezůstanou) a založí znovu, `-- --dry-run` jen vypíše výběr.
- **Testovací svět – druhá ves (`-- --co-village`):** navíc zkusí druhou ves prvního cizího rodu
  (Lumír) na mapě sídelní vsi Kroka – `addCoVillage` (`application/co-village.ts`): dopočte hosta
  (`loadVillage`), `createCoSettlement`, `VillageRepository.create` (zástupný stav kvůli id vsi),
  `carveCoVillage` a `saveMap` obou vsí; druhá ves, která na mapě už je, nebo host bez domácnosti
  k odchodu (`carvablePersonOf` – bydlí sama v obydlí, bez muže rodu a šlechtice) se odmítne. **Čerstvě založená ves takovou domácnost nemá** (zakladatelé jsou muži rodu a jejich ženy), proto seed na dobu dopočtu zapne ve vsi Kroka správce (jinak nikdo druhé obydlí nepostaví), dopočítává ji po ročních krocích, dokud `carvablePersonOf` domácnost nenajde (nejvýš 20 let, nikdo nový nevzniká), správce zase vypne a oběma hráčům posune čas o dopočtené dny (`TimeOffsetRepository.extend`), aby jejich den seděl na den hosta a druhá ves začínala tamtéž. Na čerstvém seedu `bohemia_test_map` to vyšlo na 2 roky. Správce se vypíná v `finally` (i po chybě dopočtu). Nenajde-li se domácnost, skript to vypíše a druhou ves nezaloží, ale posun času obou hráčů se prodlouží i tak – ves Kroka je už uložená ke dni dopočtu a jinak by stála v budoucnosti. Druhou ves ověří i e2e `co-village.spec.ts` (si hosta s mladým párem připraví sám). Hra druhou ves nezakládá.
- **Dvojice vazalů pro e2e slibu míru:** `apps/web/e2e/peace-pledge.spec.ts` si čtyři hráče a jejich vazalství zapisuje sám (pán P s vazaly A a B, pán C nad P) – testovací svět (`db:seed-test-world`) je nepotřebuje.
- **Mapa světa v dev módu:** `/game/world-map`, odkaz ve Vývojářském menu – `docs/code/world.md` – Mapa světa (vývojový mód).
- **Vývojové nástroje v produkci vypnuté:** web bere `devMode` jen přes `sessionDevMode`
  (`apps/web/lib/dev-tools.ts`): příznak účtu **a** `devToolsEnabled()` (`packages/server/src/world.ts`
  – s `NODE_ENV=production` false bez ohledu na příznak; výslovná výjimka `BOHEMIA_DEV_TOOLS=1`, kterou
  nastavuje jen e2e – `E2E_ENV` v `playwright.config.ts`). Platí pro `skipTime`, `forceDevDisaster`,
  `/game/world-map`, `/api/dev/skip-progress` i Vývojářské menu. Seed skripty (`refuseInProduction`
  v `scripts/dev-account.ts`, volá se po načtení `.env.local`) odmítnou produkci i svět s vlastním
  `WORLD_SEED` (ostrý svět). Ostrý proces (`NODE_ENV=production`, mimo `next build`) bez
  `WORLD_SEED` nepoběží – `worldSeed()` vyhodí chybu místo veřejného výchozího `500001`.
- **Vývojový režim (dev mód):** příznak účtu `devMode` (`user.dev_mode`, Better Auth pole
  s `input: false` – klient ho nenastaví; zapíná ho jen `db:seed-dev` a `db:seed-test-world`). Vedle
  data v liště jsou tři šipky – ▶ +1 měsíc (30 dní), ⏩ +1 rok (365 dní), ⏭ +10 let (3 650 dní). Server action
  `skipTime` → use-case `skipTime` (bez `devMode` odmítne) zvětší **posun času hráče**
  (tabulka `player_time_offset`, port `TimeOffsetRepository`) a dopočítá jeho vsi. Dnešní den
  hráče je vždy `playerToday` z `lib/game.ts` (den světa + posun, nejvýš 31. 12. 1499) – nikdy
  `gameDayIndex` přímo; prohlížeč dostane posun se stránkou a hodiny posune `shiftWorldClock`
  (datum v liště, roční období a dým ve scéně). Posun jen roste, platí i bez `devMode`. (Tlačítko
  **Druhá ves na téže mapě** je od 1. 11. 2026 pryč: jedna ves, jedna mapa;
  e2e přepínače vsí zapíše druhou ves na mapu vedle rovnou do databáze – `villageOnNextMap`.)
  V nabídce hry pod **Vývojářské menu** je jedno **Vynutit pohromu** (`DevMenuPanel` v `hud/DevMenu.tsx` –
  druhy zlých roků i pohrom v jedné mřížce): server action `forceDevDisaster` (`{ villageId, kind: 'year' | 'disaster',
value }`, `parseDevDisasterInput`) → use-cases `forceBadYear` / `forceDisaster`
  (`application/dev-disasters.ts`, bez `devMode` odmítnou). Zlý rok zapíše letošní léto nebo zimu
  do `disasters.override.weather[rok]` (ukáže se, až bude vidět – sucho od 1. 5.), pohroma zítřejší
  kroupy, smršť F2 (pruh a stopa přes střed vsi), stoletou vodu nebo požár prvního obydlí
  (`override.hail`, `.tornado`, `.weather[rok].flood`, `.fire`) – přebijí los i ochranu nové vsi.
  **Nákazy** (`'cattle-plague' | 'plague' | 'locusts'`, plán nákaz úloha 13): zítřejší vlna dobytčího
  moru na mapě vsi, mor v domácnosti, kde je zítra někdo doma (`plagueHostDwelling`), a sedící roj
  (`override.cattlePlague`, `.plague`, `.locusts`) – fungují i ve vsi bez `contagion`.
- **Posun času v úlohách světa** (Martin, 15. 11. 2026: „Oprav to“): worker pouští úlohy světa
  (`runWorldTasks`) se dnem světa; co patří hráči, počítá úloha v jeho dni – port `offsets`
  (`PlayerTimeDeps`, `Pick<TimeOffsetRepository, 'offsetOf'>`) v závislostech úlohy a `playerDays(deps, today)`
  z `application/player-time.ts` (posun hráče se načte jednou za běh; bez `offsets` vše ve dni světa –
  testy). Ostrý svět má posun 0 – výsledek se nemění. Pravidla (návrh Clauda):
  co patří jednomu hráči (jeho ves, rod, dialog, lhůta, upozornění) → den toho hráče; **ves** jede ve
  dni držitele sídla (`settlement.ownerId` – worker ji tak i dopočítává), rod bez hráče (NPC) ve dni
  světa; **lhůta** se měří ve dni toho, v jehož dni začala (uložený den je v jeho čase – jinak by se
  srovnávaly dny dvou posunů a lhůta by uběhla hned, nebo nikdy); **okamžik ve skutečném čase** (kolo
  jednání, přijetí míru) se převede dnešním posunem hráče, který má odpovědět – lhůta tak běží
  skutečným časem a přeskok ji nezkrátí (den kola se neukládá, uložit ho = migrace); co se týká dvou
  hráčů a nejde rozhodnout, den světa + větší z obou posunů (zatím žádná úloha – každá má jasného
  hráče). Úlohy:

  | Úloha                                         | Čí den                                                                                     |
  | --------------------------------------------- | ------------------------------------------------------------------------------------------ |
  | `openAnnualDialogs` – Odvody, splátka, tribut | vazala, dlužníka, plátce (rok, 1. 11., upozornění); přijetí míru převedené posunem plátce  |
  | `answerAbsentLevies`                          | hráče, jemuž dialog patří – lhůta, dopočet vsí, odpověď správce, upozornění                |
  | `answerAbsentSummons`                         | lhůta ve dni pána, který svolal (`openedDay` je v jeho dni), odpověď správce ve dni vazala |
  | `expireNegotiations`                          | lhůta ve dni strany, která má odpovědět; upozornění a kronika ve dni každé strany          |
  | `reconcileShipments`                          | vrácená zásilka vyrazí zpět ve dni držitele odesílatele                                    |
  | `returnStewardRefugees`                       | den držitele domovské vsi (jako návrat, který pošle hráč sám)                              |
  | `sendDomainFood`                              | den a rok držitele domény                                                                  |
  | `grantSuccessionCredits`                      | upozornění pozvatele v jeho dni                                                            |
  | `advanceChristianity`                         | rod hráče v jeho dni, NPC rod ve dni světa                                                 |

  Ve dni světa zůstávají `quietWars`, `notifyProtectionEnding`, `lapseSummons`, `expireNewcomerWaits`
  a `deliverPendingAcceptances` (D75 – zpráva).

- **Průběh přeskoku** (Martin, 1. 11. 2026: „Když hru posunu o rok, pořád to dost trvá. Můžeš
  udělat nějaký progressbar, abych viděl průběh přepočtu?“): skutečné dopočítané dny, ne odhad
  podle času. Port `ProgressReport` (`onProgress` v `DynastyDeps`, `application/villages.ts`):
  `dynastyStatus` spočte celek z otisků vsí (`stampsOf` – dny do dneška, spící ves 0) a hlásí
  `{ doneDays, totalDays }` po každém odsimulovaném dni – den se dozví z přestávky (`Pause`
  dostává index dne z `advanceVillageSteps`; s hlášením má počítaná ves přestávky vždy, výsledek
  je týž). Hotovo jen roste a nepřeleze celek (opakovaný pokus po souběhu). Smyčku mezi dny uvolňuje
  dál `computePause` (≈ 50 ms v kuse, `setImmediate`). Přestávky jsou i **uvnitř dne**: den vsi
  je generátor (`simulateDaySteps`) a drahé kroky se zastavují (`yield` bez hodnoty → `pause()` bez
  indexu dne) – měsíční kontrola cest (`roadsMonthSteps`: vyšlapanost, zánik, vznik, úklid), přepočet
  tras a chůze (`refreshWalkDistancesSteps` → villagePathNetworkSteps → `computePathNetworkSteps`
  po domácnostech v kole, `walkingDistancesSteps` po osmi cílech, obydlí po jednom) a mezi velkými
  kroky dne (chov, plán osevu, práce, správce, jídlo). Synchronní verze (`roadsMonth`,
  `refreshWalkDistances`, `computePathNetwork`, `routeAllSteps`, `walkingDistances`) jsou jen výčet
  generátoru, výsledek je týž. Nejdelší kus bez přestávky u Vlkova (skok o rok, `measure-pauses.ts`):
  teplý ≈ 0,1 s (dřív ≈ 1,0 s), studený ≈ 0,45 s. Nedělitelné zůstává `obstaclesOf` při prvním
  načtení krajiny (≈ 0,3 s studený) a jedno volání měsíčního úklidu cest (≈ 60–90 ms; do 5. 12. 2026). Web: `skipTimeForPlayer`
  zapisuje průběh do paměti procesu (`lib/skip-progress.ts`, `globalThis`) a po konci ho smaže –
  obojí uvnitř fronty hráče. Čte ho **Route Handler** `GET /api/dev/skip-progress` (jen přihlášený
  s `devMode`, jen vlastní průběh, `no-store`) – server action to být nemůže, Next řadí server
  actions jednoho klienta za sebe a dotaz by čekal za přeskokem. `DevTimeButtons` během skoku
  dostává průběh jako událost serveru `skip` (`useSkipProgress` – jeden dotaz při zapnutí a po
  obnovení spojení, jinak jen události; server-events.md – Přeskok času) a pod šipkami běží tenký ukazatel
  (`dev-skip-progress`, `role="progressbar"`) bez textu; popisek šipek je i během skoku jen „+1 měsíc“ atd. (Martin 5. 12. 2026: „jen zruš ten popisek o těch dnech, je matoucí. Necháme jenom progressbar“).
  Skok o rok Vlkova (paměťové repozitáře, `computePause`): ≈ 4,1 s s hlášením i bez něj (rozdíl
  v šumu, studený start ≈ 6,2 s).
- **Hlášky Better Auth** se překládají v `lib/auth-errors.ts` – nové chybové kódy doplnit tam.
- **Změna polí uživatele** (`user.additionalFields` v `lib/auth.ts`) → upravit i
  `packages/db/src/schema/auth.ts` a vygenerovat migraci.
- **Google:** přihlašovací údaje z Google Cloud Console do `apps/web/.env.local`
  (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`); bez nich se tlačítko Google nezobrazí.
