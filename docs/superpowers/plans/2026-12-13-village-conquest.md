# Dobytí vsi – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ves jsou lidé na mapě. Dobyvatel odzbrojí vojáky, nastěhuje je do domů nepřátelské vsi a založí si tam svou ves. Na jedné mapě pak žijí dvě vsi dvou pánů. Každá má své lidi, zásoby, kroniku a správce, pole a stavby sdílejí. Mapa zůstane té vsi, která vydrží. Mír při dvou vsích určí, čí mapa bude a za jakou protihodnotu. Neozbrojený člověk poslaný do obydlí se v něm nastěhuje, a to v celé hře.

**Architecture:** Práce má 5 fází, každá jde ověřit a sloučit samostatně.

- **Fáze 1** (podrobně níž) přidá Nastěhovat se a Odzbrojit v rámci rodu:
  - Krok výpravy pošle vsi člověka `moved-in` (táž ves), nebo `move-out` (jiná ves rodu).
  - Ves odkud pošle rodinu poštou `household-arrives` (`VillageMail`) do vsi, kam jde.
  - Odzbrojený člen výpravy nese `JourneyMember.disarmed`. Jeho síla jde přes `memberFightStrength`. Luk a šípy jdou do zásob vsi rodu na mapě (`arms-laid`).
- **Dvě vsi na mapě (fáze 2–5):**
  - Druhá ves dostane druhé sídlo (`settlement`) na stejném políčku. Má stejné vstupy krajiny a odkaz `map_settlement_id` na sídlo mapy. Vlastníkem vsi tak zůstává `settlement.owner_id` a přepínač vsí, převody i adresář rodů fungují beze změny.
  - Obě vsi mají celý `VillageState`. Sdílenou část (mapu) drží obě stejnou. Klíče stavu rozdělí jedna tabulka `VILLAGE_KEY_SCOPE` (mapa / vlastní / dělené).
  - Obydlí, staveniště, ohrady a hromady nesou vlastníka `villageId`. Jámy jsou vlastní část, druhá ves o nich neví.
  - Vsi se dopočítávají spolu po dnech: host, přenos mapy, druhá ves. Kroky mapy (zvěř, zarůstání, počasí kraje, chátrání…) spouští jen host. Jedna ves je vždy host, takže zlatý otisk se nemění.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (ve fázi 1 bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/village-conquest.md` (celý, schválený – Martin 13. 12. 2026: „ano“).

- Navazuje na `docs/design/building-capture.md` (Vejít, vybavení k dispozici, odvoz) a jeho plán `docs/superpowers/plans/2026-12-13-building-capture.md` (větev `feat/building-capture-v2`). Tento plán se provádí **až po něm** a staví na jeho rozhraních, citovaných jako „z plánu dobývání budov, Task N“.
- Dál `docs/design/groups.md` (les, zajetí, dezerce, Jídlo skupiny), `migration.md`, `seniorate.md` (Ves bez muže rodu), `vassalage.md` (postoupení vsí) a `archery.md` (luk a toulec).
- Mapa kódu: `docs/code/journey.md` (Lidé z víc vsí, Budova – dům, les a kostel), `docs/code/village-people.md` (Dosazení vojvody, Víc vsí jednoho hráče, Luk a toulec u člověka), `docs/code/village-core.md` (schránka a pošta), `docs/code/world.md`, `docs/code/web-ui.md`.
- Vzory: `appoint-lord.ts` (`departAppointee` / `settleAppointee`), `village-mail.ts` (pošta mezi vsemi), plán dobývání budov (Task 2 – `JourneyState.taken` a jeho zapomínání).

## Fáze

| Fáze                            | Co přinese                                                                                                            | Úlohy          | Po sloučení                                                 |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------- | ----------------------------------------------------------- |
| 1 – Nastěhovat se a Odzbrojit   | neozbrojený se nastěhuje do obydlí vsi rodu (rodina přijde za ním); Odzbrojit v panelu skupiny                        | 1–7 (podrobně) | hratelné                                                    |
| 2 – Mapa pro dvě vsi            | rozdělení stavu, vlastník věcí, kroky mapy jednou, dopočet ve dvojici, DB a worker                                    | 8–15           | neškodné (do hry se druhá ves nedostane, jen vývojový seed) |
| 3 – Ves dobyvatele              | nastěhování do nepřátelského obydlí založí ves rodu; dům jen jedné vsi; válka na mapě; dvě vsi ve scéně               | 16–21          | hratelné                                                    |
| 4 – Konec vsi a rodu            | ves = lidé (zajatci se nepočítají); mapa vítězi; zajatci vesničany; lidé v lese bez vůdce; konec rodu; správa a dávky | 22–27          | hratelné                                                    |
| 5 – Mír pro mapu se dvěma vsemi | podmínka míru „čí bude mapa“, odchod lidí odcházející vsi                                                             | 28–30          | hratelné                                                    |

Každá další fáze dostane před začátkem vlastní podrobný plán. Napíše se z tohoto seznamu a z kódu po sloučení předchozí fáze.

## Global Constraints

**Jazyk a commity**

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky.
- V češtině jen „–“ s mezerami, nikdy „—“.
- Commity Conventional Commits česky. Zpráva v souboru (`git commit -F`), poslední řádek `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

**Pracovní strom a git**

- Pracovní strom a větev určí Claude (hlavní relace). Začíná se od sloučeného dobývání budov (Tasky 1–12 jeho plánu). Úlohy jdou postupně.
- Žádné `git stash`, `git push` ani migrace `bohemia` či `bohemia_play`.
- `git add` jen souborů úlohy.

**Hexagon a determinismus**

- Doména a use-casy jsou bez I/O, bez `Date.now()`, bez `new Date()` bez argumentu a bez `Math.random()`.
- Herní logika je jen v `packages/game`. Web a worker volají use-casy.
- Server je jediná autorita a příkaz nese `villageId`.
- Vcelku = po kouscích:
  - Krok výpravy po 1 / 7 / 40 taktech přes JSON dá totéž co vcelku.
  - Ves po 1 / 7 dnech dá totéž co vcelku.
- Pevné pořadí:
  - lidé u dveří v pořadí `s.members`;
  - domácnost v pořadí id osob;
  - události v pořadí `out.events`.
- Žádný los navíc.

**Nové části stavu (fáze 1)**

Jsou volitelné, chybějící znamená dnešní chování. Fáze 1 nemá převod ve `VILLAGE_MIGRATIONS` ani migraci DB. Patří sem:

- `JourneyMember.disarmed`, `JourneyState.movedIn`;
- příkaz výpravy `disarm`;
- těla schránky `moved-in`, `move-out` a `arms-laid`;
- pošta `household-arrives`;
- zápis kroniky `moved-in`;
- `PartyView.people[].disarmable`, `PartyView.groups[].houseHere`;
- `ExpeditionCommand` `disarm`;
- důvody `no-house-here` a `house-full`.

**Čísla beze změny**

Fáze 1 nezavádí žádné nové číslo. Používá:

- kapacitu obydlí `DWELLINGS[type].capacity` (zemnice 6, polozemnice / srub / vypletený 8);
- cestu rodiny mezi vsemi rodu `APPOINT_LORD.daysPerMapStep` (2 dny na mapu, `rules-lord.ts`);
- jídlo na cestu `leavingFood` (`LEAVING` – 25 kg na člověka od 7 let);
- sílu neozbrojeného `WAR.strength.defenderOther` (0,1);
- toulec `WAR.archery.quiver` (24).

**Nepřidávat pravidla navíc**

- Stěhování v téže vsi nemá žádnou dobu.
- Žádné Vyzbrojit.
- Správce nikoho nestěhuje.
- Odzbrojený muž je po návratu domů obyčejný vesničan podle dnešních pravidel.
- Žádná mez počtu nastěhovaných, jen volné místo.

**Rozhraní**

- Jako v 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice.
- Babylon jen z konkrétních modulů.
- Ikona z `tools/blender/icons.py` se zápisem do `apps/web/public/icons/LICENSES.md`.

**Ověření a dokumentace**

- Před commitem `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`.
- Úlohy 1, 2 a 4 i `npm run test:slow` (zlatý otisk vsi beze změny).
- e2e jen v Úloze 7, sériově (`pgrep -f "[p]laywright"` s cestou binárky). `E2E_PORT` a `TEST_DATABASE` určí Claude (hlavní relace).
- Každá úloha zapíše změnu do svého `docs/code/*.md` (`check:docs` hlídá jména).
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“.

**Testy a postup práce**

- Pomocné funkce v ukázkách testů, které neuvádí žádné Interfaces (`man`, `woman`, `child`, `villageWith`, `textOf`, `movedIn`, `outside`, `runTicks`, `eventsOf`, …), jsou lokální v souboru testu. Stojí nad fixturami `building-fixtures.ts` a `capture-fixtures.ts` (z plánu dobývání budov, Tasky 1 a 2) a nad `settle-fixtures.ts` (Úloha 3).
- Unit testy ve workspace: `cd packages/game && npx vitest run <cesta>`, `cd apps/web && npx vitest run <cesta>`.
- Číst po kouscích (`grep -n`, `sed -n`). Úloha má nejvýš ≈ 150 kroků.
- Odchylky zapsat pod úlohu jako „Hotovo – odchylky:“.

## Review Focus

1. **Lidé nevzniknou ani nezmizí:**
   - Rodina, která se stěhuje do jiné vsi rodu, je právě v jedné vsi. Lidé vsi odkud před stěhováním = lidé po něm + příchozí v cílové vsi.
   - Druhé doručení téže pošty nic nezmění.
   - Pošta do zaniklé vsi vrátí rodinu zpět.
   - Testy `součet lidí se nemění`, `týž ref dvakrát – rodina jednou` a `zaniklá cílová ves – rodina zpět` (Úloha 2).
2. **Volné místo:**
   - Nastěhovaných nikdy nebude víc, než je v obydlí volných míst. Platí i pro víc lidí v jednom taktu a přes dny, dokud ves nastěhování nezapsala (`JourneyState.movedIn`).
   - Testy `ze tří neozbrojených se nastěhuje jen jeden` a `druhý den nikdo navíc` (Úloha 3).
3. **Kdo se nenastěhuje:**
   - Nenastěhuje se ozbrojený (zavře se – dobývání budov), muž rodu ani člověk ze dvorce (rodina vojvody).
   - Do dílny, dvorce a obydlí cizího rodu nikdo. Zajatci jako dnes (`captive-housed`).
   - Testy v Úlohách 3 a 5.
4. **Odzbrojený je neozbrojený všude a luk je jen na jednom místě:**
   - `memberFightStrength` platí v boji skupin, v nájezdu, v hlídce i při Vejít.
   - Luk a šípy přibudou zásobám vsi rodu na mapě právě jednou, člověk v domovské vsi luk ztratí. Návrat domů luk nevrátí.
   - Testy v Úloze 4.
5. **Vcelku = po kouscích:**
   - Ves po 1 / 7 dnech s `moved-in`, `move-out`, `household-arrives` a `arms-laid` dá totéž co vcelku.
   - Výprava s Nastěhovat se a Odzbrojit po 1 / 7 / 40 taktech přes JSON dá tytéž události.
   - Zlatý otisk vsi se nemění.
   - Testy v Úlohách 1–4, `npm run test:slow`.

---

## Rozhodnutí plánu (návrh Clauda)

Technika a volby, které plynou ze specu. Úloha 7 zapíše rozhodnutí fáze 1 do `village-conquest.md` jako „návrh Clauda“. Body označené **Otevřené** jsou otázky na Martina (na konci). Plán jede s výchozí volbou a změna je vždy jedno místo v kódu.

### Fáze 1 – Nastěhovat se a Odzbrojit

1. **Kdo se nastěhuje.** Musí platit všechno z tohoto:
   - živý člen výpravy, ne zajatec;
   - neozbrojený – `isArmedMember` (z plánu dobývání budov, Task 4) je false: žena, chlapec, stařec, odzbrojený;
   - ne muž rodu (`line` – spec: „Muž rodu se nenastěhuje jako vesničan (návrh Clauda)“);
   - ne člověk, který ve své vsi bydlí ve dvorci (`villageManorId`). Tím je rodina vojvody: za ženou vojvody by se jinak přestěhoval i vojvoda.
2. **Kam.**
   - Do obydlí (`buildingKind === 'dwelling'` – z plánu dobývání budov, Task 1) vsi rodu výpravy. Ves rodu je ta na mapě, kde hlouček stojí, s `alarmOf(v).houseId === s.houseId` (`houseVillageOn`).
   - Obydlí musí stát a nesmí být opuštěné.
   - Volné místo = `DWELLINGS[type].capacity − dwellingResidents − nastěhovaní, které ves ještě nezapsala (JourneyState.movedIn)`.
   - Do dílny a dvorce se nenastěhuje nikdo (**Otevřené 2**).
   - Obydlí cizího rodu přijde až ve fázi 3. V míru tam nejde ani Vejít (z plánu dobývání budov, Rozhodnutí 8).
3. **Pořadí u dveří.**
   - Napřed zajatci jako dnes (`captive-housed`).
   - Pak neozbrojení v pořadí výpravy, kolik je volných míst.
   - Pak ozbrojení podle dobývání budov (Vejít, kapacita bez obyvatel).
   - Kdo zbyde, stojí u dveří.
4. **Rodina.**
   - Domácnost jsou lidé se stejným `dwellingId` (kinship.md – Domácnosti; jako Odejít s obydlími – migration.md).
   - **V téže vsi** se přestěhují všichni, i ti, kdo jsou pryč (id se nemění).
   - **Do jiné vsi rodu** jde nastěhovaný a ti, kdo jsou doma. Kdo je pryč (výprava, robota, služba), zůstane ve vsi odkud. Jeho `away` by v nové vsi nikdo neukončil (jako `familyAway` u dosazení vojvody).
   - Místo se ověřuje jen pro nastěhovaného (Martin 13. 12. 2026: „jediný požadavek je, aby v domě bylo místo“). Rodina jde i do plného domu, jako dnes manželka za mužem.
5. **Co si rodina vezme do jiné vsi.**
   - Jídlo `leavingFood` jako dosazený vojvoda: 25 kg na člověka od 7 let, nejvýš poměrný díl (**Otevřené 3**).
   - Cesta trvá `APPOINT_LORD.daysPerMapStep × cellDistance` dní, jako dnešní cesta rodiny mezi vsemi rodu.
   - Kůň jezdce zůstane v ohradě vsi, odkud odešel. `away-ends` / `move-out` ho tam vrátí jako při návratu domů.
6. **Doručení.**
   - Člen výpravy z ní zmizí v taktu, kdy se nastěhuje.
   - Do vsi člověka jde na den výpravy + 1:
     - táž ves: `away-ends` (s toulcem – `quiversHome`) a `moved-in`;
     - jiná ves rodu: `move-out` s `arrivesDay`.
   - Ves odkud pošle poštu `household-arrives` (`ref` `move:<výprava>:<člověk>`) na den příjezdu.
   - Zanikla-li cílová ves, pošta vrátí rodinu zpět (`back: true`, jako `stranded-people`).
   - Nestojí-li cílové obydlí, rodina jde do `newcomerHome`, jinak do `hostDwellingId`.
7. **Odzbrojit.**
   - Příkaz `disarm` platí pro lidi stojící venku (ne v budově ani v lese), kteří jsou ozbrojení a nejsou muži rodu ani zajatci.
   - Jen na mapě, kde má rod ves (`houseVillageOn`). Jinak „Rod tu nemá dům.“ (spec – Rozhraní; **Otevřené 1**).
   - Jediné osobní zbraně ve hře jsou luk a šípy (archery.md). Jdou do `arms` vsi rodu na mapě (`arms-laid` s `bows`, `arrows`) a domovská ves zapíše člověku `hasBow: false` (`arms-laid` s `personIds`).
   - Meč, zbroj a přilba jsou dnes zásoba vsi (war.md – Výzbroj, „Zatím jen koeficient“), u muže nejsou.
   - Odzbrojený je do konce výpravy neozbrojený: síla `WAR.strength.defenderOther`, bez luku. Vzdá se, jakmile ho dostihne ozbrojený (spec, bod 4).
8. **Lidé ze vsi s Vejít.** Neozbrojení vesničané ve výběru jdou s příkazem `enter`, je-li cílem obydlí jejich vsi (Martin 13. 12. 2026: „To platí napříč celou hrou“). Ozbrojení vesničané dál podle dobývání budov.

### Dvě vsi na jedné mapě (fáze 2–5)

9. **Druhé sídlo na stejném políčku.**
   - Nový sloupec `settlement.map_settlement_id` (odkaz na sídlo mapy).
   - Index `settlement_grid_idx` platí jen mezi sídly bez odkazu.
   - Druhé sídlo kopíruje `landscape_seed`, `layer_versions`, `skeleton`, `weather_seed` a `grid_*`. `premium_type` nekopíruje, patří hostu.
   - Vlastník vsi zůstává `settlement.owner_id`. Beze změny tak fungují `findPlayerVillage`, `listActive`, přepínač vsí, `transferHolder` / `acceptTransfers` (postoupení, odúmrť), `world-directory` a `alarm-owners`.
   - `village_settlement_uq` zůstává: jedno sídlo = jedna ves.
   - Druhé sídlo místo `village.owner_id` volím, protože vlastníka ze sídla čte přes 20 míst (Mapa míst níž).
10. **Celý stav v obou vsích.**
    - Každá ves má celý `VillageState`, takže scéna, pohled, souhrn i správce čtou ves jako dnes.
    - Sdílená část (mapa) je v obou řádcích stejná.
    - `VILLAGE_KEY_SCOPE: Record<keyof VillageState, 'map' | 'own' | KeySplit>` zařadí každý klíč. TypeScript tak vynutí zařazení každého nového klíče.
    - Smíšené klíče se dělí po podklíčích: `wildlife` (stáda mapy × psi, lov, drobná zvěř vsi), `disasters`, `roads` (síť × `labor` / `visits`) a `livestock` (`land` se odvozuje).
11. **Vlastník věcí na sdílené mapě.**
    - Volitelné `villageId` dostanou `Dwelling` (i s dílnou), `Construction`, `Pen` (se zvířaty), `LogStack` a `StoneStack`. Chybí = ves, která mapu drží.
    - Všechny výběry obydlí a staveb se ptají `ownsOnMap`: `occupyEmptyDwellings`, `availableSettlers`, `housingPlaces`, `hosts`, lodge, `newcomerHome`, `decayEmptyDwellings`, `decideRebuilds`, `isEmptyLogHouse`, správce, práce na staveništi a ohrady.
    - **Jámy** (`grainPits`, `grainPitWork`) jsou vlastní část. Druhá ves o nich neví a smí na nich stavět (`moveGrainFromCoveredPits` je vlastníkovi přesune – spec bod 3).
    - Pole, díly, sady, vinice, cesty, mosty, opevnění, humna, hřbitov a kostel se sdílí bez vlastníka. Dozrálé pole sklidí, kdo k němu přijde, v pořadí host, pak druhá ves (spec bod 3).
12. **Kroky mapy jednou.**
    - `advanceVillage(…, { mapRole })` – kroky mapy spouští jen `mapRole: 'host'`:
      - zvěř 1. 5., sarančata, ochrana dílů;
      - zarůstání, hniloba klád;
      - počasí kraje (vichřice, povodeň, krupobití, požár – se seedem hostu), vlna moru dobytka;
      - posvátné duby, zbytky (`updateRuins` …), roční kontrola cest, opuštění a chátrání (`abandonmentCheck` / `abandonmentDay`), `placesDay`.
    - Jedna ves je vždy host, proto zlatý otisk vsi zůstane.
13. **Dopočet ve dvojici.**
    - `advanceMap(pair, toDay, inboxes)` jde po dnech: host, přenos mapy, druhá ves, přenos mapy.
    - Obě vsi mají vždy týž `lastDay`.
    - Den dvojice je dřívější ze dnů obou pánů. Liší se jen ve vývojovém skoku v čase, v ostrém světě je den všech stejný.
    - Zápis jde jen obou vsí spolu (`saveMap`, verze obou). Adaptér odmítne `save` jedné vsi se sdílenou mapou (pojistka).
14. **Konec jedné ze dvou vsí.**
    - Vítěz převezme mapu: značky `villageId` zmizí a vlastní část zaniklé vsi (lidé, zásoby, jámy) se zahodí. Jámy tak zůstanou skryté (spec bod 5).
    - Sídlo zaniklé vsi se archivuje.
    - Byla-li zaniklá ves hostem, v téže transakci se sídlo vítěze stane sídlem mapy (`map_settlement_id` = null).
    - `restartGame` archivuje jen sídla vlastních vsí, ne mapu druhé vsi.

## Mapa míst, která dnes počítají s jednou vsí na mapě

Mapa pro plán fází 2–5, zjištěno 13. 12. 2026 na `feat/boats`.

- **DB:**
  - `village_settlement_uq` (`packages/db/src/schema/village.ts`), `settlement_grid_idx` (`settlement.ts`);
  - `VillageRepository.create` / `addOnce` odmítnou sídlo s vsí, `listBySettlement` vrací nejvýš jednu (`application/villages.ts`).
- **Vlastník ze sídla** (zůstane – Rozhodnutí 9):
  - `findPlayerVillage`, `firstPlayerVillage` (`player-villages.ts`);
  - `holderOf`, `lockOwnerOf` (`stewardships.ts`), `placeOf` (`shipments.ts`), `villageWatchers` (`step-shared.ts`);
  - `alarm-owners.ts`, `world-directory.ts`, `world-report-repository.ts` (`housesOfVillages`, `settlementsOn` – jeden rod na políčko).
- **Políčko → mapa:**
  - `SettlementRepository.holderAt(cell)` (jeden držitel, `limit(1)`);
  - `campaign-cells.ts` (`landOf`, `settlementMap`);
  - `journey-war.ts` (`houseOfCell`, `houseAtWarOn`), `market.ts` (`villagesAt`), `nearby.ts` (`mapWeatherSeed`), `known-map.ts`, `new-village.ts` (`OWN_MAP_THERE`, `FOREIGN_MAP_THERE`).
- **`map.villageIds[0]` jako „ves mapy“:**
  - v doméně `tick-context.ts` (`gridOf`, `mapGrid`), `journey.ts` (šelmy, mor), `journey-food.ts`, `journey-trade.ts`, `journey-carts.ts`, `journey-tidings.ts`;
  - v use-casech `map-sight.ts`, `neighbour-trails.ts`, `group-trade.ts`, `war-scene.ts`.
  - Víc vsí už umí `messenger.ts`, `journey-patrol.ts`, `alarm.ts`, `raid.ts`, `journey-raid.ts`, `journey-burn.ts`, `journey-bridge.ts`, `journey-church.ts` a `journey-structure.ts`.
- **Worker:**
  - `world-queue.ts` skupinuje vsi podle vlastníka sídla, den je den vlastníka;
  - `advancePlayer` dopočítává každou ves zvlášť (`updateVillage`) pod zámkem hráče;
  - dvě vsi v jedné transakci dnes nikde nejsou (jen dva zámky v `runUnderLocks` – výkupné).
- **Web:**
  - `gameEntryForPlayer`, `context()` (`apps/web/lib/village.ts`, kontrola `settlement.ownerId`);
  - `use-village-switch.ts` (ves na témže sídle přepíná na místě), `server-events/scope.ts`;
  - `/api/war-scene/[settlementId]` (první ves sídla).
- **Simulace** (`core/simulate.ts`):
  - smíšené kroky jsou `work()` (pole, staveniště, `decayEmptyDwellings`), `startSeason` / `seasonDay`, `husbandryDay`, `harvest*`, `finishConstructions`, `stewardDay`, `occupyEmptyDwellings`;
  - jen mapa jsou `wildlifeYearDay`, `locustsDay`, `overgrowthDay`, `rotLogs`, `localDisastersDay` (krupobití a požár dnes ze `state.seed`), `abandonment*`, `roadsDay`, `remnantsDay` a `placesDay`.
  - Jeden čítač `nextId` je pro lidi i stavby, proto patří do části mapy (jinak by se id staveb srazila).
- **Konec:**
  - zánik vsi dnes počítá i zajaté (`state.people.length === 0` v `simulate.ts`);
  - `restartGame` archivuje všechna sídla hráče;
  - `endHouse` / `openEscheat` jdou po sídlech.
- **Mír:** `PeaceLine` (`domain/negotiation/types.ts` – `fee`, `vassalage`, `tribute`, `cede`, `releasePrisoners`), účinky v `negotiation-effects.ts` a `applyPeaceLater` (`negotiate.ts`).

---

## Fáze 1 – Nastěhovat se a Odzbrojit (podrobně)

### Task 1: Ves – nastěhování domácnosti v téže vsi

> **Předletová rozhodnutí:** (N7) fixtury si úloha založí lokálně (nečeká na `building-fixtures.ts` z dobývání budov); (N5) žádné testy s `/* … */` – konkrétní aserce, chybějící pomocné funkce (`runInChunks` apod.) úloha založí.

**Files:**

- Create: `packages/game/src/domain/village/people/household-move.ts`
- Modify:
  - `packages/game/src/domain/village/core/inbox.ts` – tělo `moved-in`, `case` v `applyEvent`;
  - `packages/game/src/domain/village/types/types-chronicle.ts` – zápis `moved-in`;
  - `apps/web/lib/village-view-chronicle.ts` – `chronicleText`.
- Test: `packages/game/src/domain/village/people/__tests__/household-move.test.ts`, `apps/web/lib/__tests__/village-view-chronicle-moved.test.ts`
- Docs:
  - `docs/code/village-people.md` – nová sekce „Nastěhování (village-conquest.md – Odzbrojit a nastěhovat se)“;
  - `docs/code/news.md` – kronika.

**Interfaces:**

- Consumes: `dwellingResidents`, `occupants` (`people/people.ts`), `isDisused` (`buildings/disused.ts`), `applyInboxDay`, `advanceVillage`, `chronicleText`.
- Produces:

```ts
// VillageEventBody:
//   | { kind: 'moved-in'; journeyId: string; personId: number; dwellingId: number }
// ChronicleEvent:
//   | { day: number; kind: 'moved-in'; people: number; name?: string; female?: true;
//       toVillage?: string; fromVillage?: string }

/** Domácnost člověka – lidé se stejným `dwellingId` (i on), v pořadí id; člověk není – []. */
export function householdOf(state: Pick<VillageState, 'people'>, personId: number): Person[];

/** Stojí obydlí `dwellingId` a není opuštěné (`isDisused`)? */
export function dwellingStands(state: Pick<VillageState, 'dwellings'>, dwellingId: number): boolean;

/**
 * Nastěhování v téže vsi (mutuje): celá domácnost člověka `personId` do obydlí `dwellingId`.
 * Obydlí nestojí, člověk není, nebo už v něm bydlí – nic, []. Vrací zápisy kroniky.
 */
export function moveHouseholdInto(
  state: VillageState,
  day: number,
  personId: number,
  dwellingId: number,
): ChronicleEvent[];
```

- [ ] **Step 1: Testy** (FAIL)

```ts
// household-move.test.ts – villageWith, zemnice, man, woman, child jsou lokální nad building-fixtures.ts
it('domácnost se přestěhuje celá – i člověk, který je pryč s výpravou', () => {
  const s = villageWith(
    [zemnice(3), zemnice(5)],
    [
      man(10, 3, { name: 'Bořivoj', away: { kind: 'journey', refId: 'j1' } }),
      woman(11, 3, { spouseId: 10 }),
      child(12, 3),
    ],
  );
  const chronicle = moveHouseholdInto(s, 100, 10, 5);
  expect(s.people.map((p) => [p.id, p.dwellingId])).toEqual([
    [10, 5],
    [11, 5],
    [12, 5],
  ]);
  expect(chronicle).toEqual([{ day: 100, kind: 'moved-in', people: 3, name: 'Bořivoj' }]);
});
it('do plného domu jde rodina i tak – místo ověřila výprava v den vstupu', () => {
  const s = villageWith([zemnice(3), zemnice(5)], [man(10, 3), woman(11, 3), ...five(5)]);
  moveHouseholdInto(s, 100, 10, 5);
  expect(dwellingResidents(s, 5)).toBe(7); // zemnice pojme 6 – rodina přijde i nad kapacitu
});
it('obydlí mezitím nestojí nebo je opuštěné – nic se nezmění a kronika mlčí', () => {
  const gone = villageWith([zemnice(3)], [man(10, 3)]);
  expect(moveHouseholdInto(gone, 100, 10, 5)).toEqual([]);
  const disused = villageWith([zemnice(3), { ...zemnice(5), disusedDay: 90 }], [man(10, 3)]);
  expect(moveHouseholdInto(disused, 100, 10, 5)).toEqual([]);
  expect(disused.people[0]!.dwellingId).toBe(3);
});
it('člověk mezitím zemřel – nic', () => {
  const s = villageWith([zemnice(3), zemnice(5)], [woman(11, 3)]);
  expect(moveHouseholdInto(s, 100, 10, 5)).toEqual([]);
  expect(s.people[0]!.dwellingId).toBe(3);
});
it('schránka moved-in – vcelku = po kouscích (1 a 7 dní)', () => {
  const start = villageWith([zemnice(3), zemnice(5)], [man(10, 3), woman(11, 3)]);
  const inbox = [
    eventOf(start.lastDay + 2, { kind: 'moved-in', journeyId: 'j1', personId: 10, dwellingId: 5 }),
  ];
  const whole = advanceVillage(start, start.lastDay + 7, null, null, inbox);
  const daily = byDays(start, 7, inbox); // advanceVillage po jednom dni
  expect(daily).toEqual(whole);
  expect(whole.people.every((p) => p.dwellingId === 5)).toBe(true);
});
```

```ts
// village-view-chronicle-moved.test.ts
it('kronika nastěhování', () => {
  expect(textOf({ day: 1, kind: 'moved-in', people: 3, name: 'Bořivoj' })).toBe(
    'Bořivoj se s rodinou přestěhoval do jiného domu.',
  );
  expect(textOf({ day: 1, kind: 'moved-in', people: 1, name: 'Dobrava', female: true })).toBe(
    'Dobrava se přestěhovala do jiného domu.',
  );
  expect(textOf({ day: 1, kind: 'moved-in', people: 4, name: 'Bořivoj', toVillage: 'Brod' })).toBe(
    'Bořivoj odešel s rodinou do vsi Brod.',
  );
  expect(
    textOf({ day: 1, kind: 'moved-in', people: 4, name: 'Bořivoj', fromVillage: 'Lhota' }),
  ).toBe('Ze vsi Lhota přišel Bořivoj s rodinou.');
  expect(textOf({ day: 1, kind: 'moved-in', people: 2 })).toBe(
    'Domácnost se přestěhovala do jiného domu.',
  );
});
```

- [ ] **Step 2:** Spustit `cd packages/game && npx vitest run src/domain/village/people/__tests__/household-move.test.ts` a `cd apps/web && npx vitest run lib/__tests__/village-view-chronicle-moved.test.ts`. Čekané selhání: FAIL (`householdOf` / `moveHouseholdInto` neexistují, text kroniky chybí).
- [ ] **Step 3: Implementace**
  - `household-move.ts`:
    - `householdOf` – `occupants(state, person.dwellingId)` seřazené podle id; člověk s `ARRIVAL_HOME` → jen on.
    - `moveHouseholdInto` – kontrola `dwellingStands` a „už tam bydlí“, pak všem `dwellingId = dwellingId`. Kronika `moved-in` s `people` = počet, `name` / `female` nastěhovaného (jen má-li jméno; žena `female: true`).
    - Nepoužívat `moveIn` z `people/move-in.ts` – ten píše `household-founded` (zakládá domácnost).
  - `inbox.ts` – `case 'moved-in': return moveHouseholdInto(state, day, body.personId, body.dwellingId);`.
  - `chronicleText` – texty podle testu, ženský tvar podle `female`, bez jména „Domácnost …“ / „… přišla domácnost.“.
- [ ] **Step 4:** Testy z kroku 2 projdou (PASS), pak `npm run test:slow` (zlatý otisk vsi beze změny).
- [ ] **Step 5:** Docs – `village-people.md` (Nastěhování – v téže vsi: `householdOf`, `moveHouseholdInto`, schránka `moved-in`; rodina i do plného domu – Rozhodnutí plánu 4), `news.md` (zápis `moved-in`).
- [ ] **Step 6: Commit**

```bash
git add packages/game/src/domain/village/people/household-move.ts \
  packages/game/src/domain/village/people/__tests__/household-move.test.ts \
  packages/game/src/domain/village/core/inbox.ts packages/game/src/domain/village/types/types-chronicle.ts \
  apps/web/lib/village-view-chronicle.ts apps/web/lib/__tests__/village-view-chronicle-moved.test.ts \
  docs/code/village-people.md docs/code/news.md
git commit -F <soubor se zprávou>
```

Zpráva: `feat(game): nastěhování domácnosti v téže vsi` + prázdný řádek + `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

### Task 2: Ves – stěhování rodiny do jiné vsi rodu

> **Předletová rozhodnutí:** (N2 – Martin 25. 11. 2026: „Pokud se lidé někam stěhují, berou si úplně vše“) rodina si nebere jen jídlo na cestu: odnese poměrný díl všech zásob a zvířat jako dnes při stěhování ([migration.md](../../design/migration.md)), `leavingFood` 25 kg se tu nepoužije; (N4) `move-out` vrací i koně a toulec, jak slibuje Rozhodnutí plánu 5; (N6) pro `move-out` je `JourneyState.movedIn.untilDay = arrivesDay` (rezerva místa do příchodu rodiny); (N7) fixtury lokálně; (N5) konkrétní aserce.

**Files:**

- Modify:
  - `packages/game/src/domain/village/people/household-move.ts` – `MovingHousehold`, `applyMoveOut`, `settleHousehold`;
  - `people/appoint-lord.ts` – export `addFood` jako `addLeavingFood`, volání v souboru přejmenovat;
  - `people/lodge.ts` – export `hostDwellingId`;
  - `core/inbox.ts` – tělo `move-out`; `case 'move-out'` a `case 'household-arrives'`;
  - `types/types-market.ts` – `MarketMailBody` `household-arrives`;
  - `packages/game/src/application/village-mail.ts` – `carriesPeople` zná `household-arrives`; pošta do zaniklé cílové vsi vrátí rodinu odesílateli.
- Test: `packages/game/src/domain/village/people/__tests__/household-move-away.test.ts`, `packages/game/src/application/__tests__/village-mail-household.test.ts`
- Docs:
  - `docs/code/village-people.md` – Nastěhování – do jiné vsi rodu;
  - `docs/code/village-core.md` – Schránka vsi a pošta: `household-arrives`.

**Interfaces:**

- Consumes:
  - `householdOf`, `dwellingStands` (Úloha 1);
  - `leavingFood`, `LeavingFood` (`departure.ts`), `removePeople` (`kinship.ts`), `rehomePeople` (`transfer-people.ts`);
  - `newcomerHome` (`trade/people-trade.ts`), `movingTidings` / `withMoverTidings` (jako `lord-arrives`);
  - `deliverVillageMail`, `goneTargets`, `post` (`village-mail.ts`).
- Produces:

```ts
// VillageEventBody:
//   | { kind: 'move-out'; journeyId: string; personId: number; toVillageId: string; toName?: string;
//       dwellingId: number; arrivesDay: number }
// MarketMailBody:
//   | { kind: 'household-arrives'; key: string; household: MovingHousehold; dwellingId: number;
//       fromVillageId: string; fromName?: string; back?: true; tidings?: TidingFact[] }

export interface MovingHousehold {
  /** Číslo nastěhovaného ve vsi, odkud odešel (v `people`). */
  moverId: number;
  people: Person[];
  food: LeavingFood;
}

/**
 * Rodina nastěhovaného odejde do jiné vsi rodu (mutuje): nastěhovaný a jeho domácnost, kdo je doma
 * (Rozhodnutí plánu 4), jídlo `leavingFood`, `removePeople`; do `outbox` pošta
 * `household-arrives` (`key` a `ref` `move:<journeyId>:<personId>`, den `arrivesDay`). Člověk není – nic, [].
 */
export function applyMoveOut(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'move-out' }>,
): ChronicleEvent[];

/**
 * Rodina přišla (mutuje): nová id (`rehomePeople`), obydlí `dwellingId`, stojí-li (`dwellingStands`),
 * jinak `newcomerHome(state, true)`, jinak `hostDwellingId`; jídlo do zásob (`addLeavingFood`).
 * `back` – vrácená rodina (cíl zanikl) jde rovnou do `newcomerHome`.
 */
export function settleHousehold(
  state: VillageState,
  day: number,
  body: Extract<VillageEventBody, { kind: 'household-arrives' }>,
): ChronicleEvent[];
```

- [ ] **Step 1: Testy** (FAIL)

```ts
// household-move-away.test.ts
const moveOut = {
  kind: 'move-out',
  journeyId: 'j1',
  personId: 10,
  toVillageId: 'brod',
  toName: 'Brod',
  dwellingId: 4,
  arrivesDay: 105,
} as const;
it('move-out – domácnost odejde i s jídlem a ves pošle household-arrives na den příjezdu', () => {
  const a = villageWith(
    [zemnice(3), zemnice(7)],
    [
      man(10, 3, { name: 'Bořivoj', away: { kind: 'journey', refId: 'j1' } }),
      woman(11, 3),
      child(12, 3),
      man(20, 7),
    ],
    { storesKg: 1000 },
  );
  const chronicle = applyMoveOut(a, 100, moveOut);
  expect(a.people.map((p) => p.id)).toEqual([20]);
  expect(a.outbox).toHaveLength(1);
  expect(a.outbox![0]).toMatchObject({
    villageId: 'brod',
    day: 105,
    ref: 'move:j1:10',
    body: { kind: 'household-arrives', dwellingId: 4, household: { moverId: 10 } },
  });
  expect(a.outbox![0]!.body.household.people.map((p) => p.id)).toEqual([10, 11, 12]);
  expect(a.storesKg).toBeLessThan(1000);
  expect(chronicle).toEqual([
    { day: 100, kind: 'moved-in', people: 3, name: 'Bořivoj', toVillage: 'Brod' },
  ]);
});
it('člen domácnosti pryč s jinou výpravou zůstane ve vsi', () => {
  const a = villageWith(
    [zemnice(3)],
    [
      man(10, 3, { away: { kind: 'journey', refId: 'j1' } }),
      man(13, 3, { away: { kind: 'labor', refId: 'r1' } }),
      woman(11, 3),
    ],
  );
  applyMoveOut(a, 100, moveOut);
  expect(a.people.map((p) => p.id)).toEqual([13]);
});
it('household-arrives – nová id, obydlí 4, jídlo do zásob, kronika s fromVillage', () => {
  const b = villageWith([zemnice(4)], [man(1, 4)], { storesKg: 0, nextId: 50 });
  const chronicle = settleHousehold(b, 105, arrivesBody({ ids: [10, 11, 12], grainKg: 75 }));
  expect(b.people.filter((p) => p.dwellingId === 4).map((p) => p.id)).toEqual([1, 50, 51, 52]);
  expect(b.storesKg).toBe(75);
  expect(chronicle[0]).toMatchObject({ kind: 'moved-in', people: 3, fromVillage: 'Lhota' });
});
it('obydlí 4 mezitím nestojí – rodina do newcomerHome', () => {
  const b = villageWith([zemnice(8)], [man(1, 8)]);
  settleHousehold(b, 105, arrivesBody({ ids: [10, 11] }));
  expect(b.people.filter((p) => p.id >= 50).map((p) => p.dwellingId)).toEqual([8, 8]);
});
it('součet lidí se nemění – A před = A po + příchozí v B', () => {
  const a = villageWith([zemnice(3), zemnice(7)], [man(10, 3), woman(11, 3), man(20, 7)]);
  const b = villageWith([zemnice(4)], [man(1, 4)]);
  const before = a.people.length + b.people.length;
  applyMoveOut(a, 100, moveOut);
  settleHousehold(b, 105, { ...a.outbox![0]!.body });
  expect(a.people.length + b.people.length).toBe(before);
});
it('vcelku = po kouscích – A s move-out i B s household-arrives po 1 a 7 dnech', () => {
  /* jako v Úloze 1: advanceVillage vcelku = po dnech pro obě vsi */
});
```

```ts
// village-mail-household.test.ts – in-memory porty jako v dnešních testech village-mail
it('týž ref dvakrát – rodina jednou', async () => {
  const { deps, inboxOf } = mailWorld({ outbox: [householdMail('brod', 'move:j1:10')] });
  await deliverVillageMail(deps, { villageId: 'lhota' });
  await deliverVillageMail(deps, { villageId: 'lhota' });
  expect(inboxOf('brod').filter((e) => e.body.kind === 'household-arrives')).toHaveLength(1);
});
it('zaniklá cílová ves – rodina zpět do vsi odkud (back)', async () => {
  const { deps, inboxOf } = mailWorld({
    outbox: [householdMail('brod', 'move:j1:10')],
    asleep: ['brod'],
  });
  await deliverVillageMail(deps, { villageId: 'lhota' });
  expect(inboxOf('lhota')).toEqual([
    expect.objectContaining({
      ref: 'move:j1:10:back',
      body: expect.objectContaining({ kind: 'household-arrives', back: true }),
    }),
  ]);
});
```

- [ ] **Step 2:** Spustit oba testy. Čekané selhání: FAIL (`applyMoveOut`, `settleHousehold` ani tělo pošty neexistují).
- [ ] **Step 3: Implementace**
  - `applyMoveOut`:
    1. `householdOf`, z ní nastěhovaný a lidé bez `away`.
    2. `leavingFood(state, leavers, day)` a ubrat ze zásob jako `departAppointee` (nikdy víc, než je).
    3. `removePeople(state, ids)` – manžel mimo domácnost ovdoví jako dnes.
    4. Do `outbox` (`state.outbox = [...(state.outbox ?? []), mail]`) zprávu se zprávami vsi `movingTidings`.
    5. Kronika `moved-in` s `toVillage: body.toName`.
  - `settleHousehold`:
    1. `rehomePeople`.
    2. Obydlí podle Rozhodnutí plánu 6.
    3. `delete p.line` / `p.noble` jako `settleStrangers`.
    4. Jídlo do zásob, kronika s `fromVillage`.
  - Obojí volat z `applyEvent`. `household-arrives` se zprávami přes `withMoverTidings`.
  - `village-mail.ts`: `carriesPeople` vrátí true i pro `household-arrives`. Ve větvi doručení přidat: `household-arrives` do zaniklé vsi (`gone`) → `post` odesílateli s `ref` `<ref>:back`, `back: true`, den `max(mail.day, dnes)`. Vzor je větev `market-result` → `strandedMail`.
- [ ] **Step 4:** Testy projdou (PASS), pak `npm run test:slow`.
- [ ] **Step 5:** Docs – `village-people.md` (do jiné vsi rodu: kdo jde, jídlo, cesta, obydlí; Rozhodnutí plánu 4–6), `village-core.md` (pošta `household-arrives`, vrácení `back`).
- [ ] **Step 6: Commit** – `git add` souborů úlohy, `git commit -F`, zpráva `feat(game): stěhování rodiny do jiné vsi rodu` + Co-Authored-By.

### Task 3: Výprava – Nastěhovat se

> **Předletové rozhodnutí:** (N1 – rozhodnutá otázka 2) nastěhovat se jde do každého obydlí včetně dvorce a dílny (dílna je obydlí řemeslníka) – podmínka `buildingKind !== 'church'`, testy, které dílnu a dvorec vylučují, se převrátí. Úloha stojí na dobývání budov (Vejít, `capture-fixtures.ts`) – spustí se až po jeho sloučení.

**Files:**

- Create: `packages/game/src/domain/war/journey-settle.ts`, `packages/game/src/domain/war/__tests__/settle-fixtures.ts`
- Modify:
  - `war/journey-types.ts` – `JourneyMoveIn`, `JourneyState.movedIn?`;
  - `war/journey-inside.ts` – v `enterHouse` po zajatcích `settleMembers`, pak ozbrojení podle dobývání budov;
  - `war/journey.ts` – `forgetMovedIn` na začátku dne vedle `forgetTaken`.
- Test: `packages/game/src/domain/war/__tests__/journey-settle.test.ts`
- Docs: `docs/code/journey.md` – Budova – dům, les a kostel – nová podsekce „Nastěhovat se“.

**Interfaces:**

- Consumes:
  - z plánu dobývání budov: `buildingKind` (Task 1), `capture-fixtures.ts` a vzor `JourneyState.taken` / `forgetTaken` (Task 2), `isArmedMember` a upravený `enterHouse` (Task 4);
  - z této fáze těla `moved-in` (Úloha 1) a `move-out` (Úloha 2);
  - `DWELLINGS`, `dwellingResidents`, `villageManorId`, `APPOINT_LORD`, `cellDistance`, `quiversHome`, `homeOf`, `isCaptive`, `ctx.world.alarmOf`, `ctx.world.villageNameOf`, `ctx.world.villageAt`, `ctx.world.villageGone`, `MissingData`.
- Produces:

```ts
export interface JourneyMoveIn {
  villageId: string;
  dwellingId: number;
  /** Den, od kterého ves nastěhované zná (`moved-in` / příjezd `household-arrives`). */
  untilDay: number;
  people: number;
}
// JourneyState.movedIn?: JourneyMoveIn[]

/** Ves rodu výpravy na mapě `cell` (`CampaignMap.villageIds`, `alarmOf(v).houseId === s.houseId`); žádná – null; nenačtené – `MissingData`. */
export function houseVillageOn(s: JourneyState, cell: GridCell, ctx: TickContext): string | null;

/** Volná místa obydlí: `DWELLINGS[type].capacity − dwellingResidents − movedIn`, kde ves `lastDay < untilDay`; nejméně 0. */
export function dwellingRoom(
  s: JourneyState,
  villageId: string,
  village: VillageState,
  dwellingId: number,
): number;

/**
 * Neozbrojení hloučku `g` u dveří obydlí `t` vsi rodu se nastěhují (Rozhodnutí plánu 1–3, 6):
 * z výpravy zmizí, vsi člověka jdou události; vrací nastěhované.
 */
export function settleMembers(
  s: JourneyState,
  g: JourneyGroup,
  t: Extract<EnterTarget, { kind: 'house' }>,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): JourneyMember[];

/** Zapomene `movedIn`, které ves už zná (`villageAt(v, s.day).lastDay ≥ untilDay`) nebo ves zanikla. */
export function forgetMovedIn(s: JourneyState, ctx: TickContext): void;
```

`settle-fixtures.ts` drží dvě vsi rodu `h1`: `lhota` na políčku (0, 0) se zemnicemi 3 a 5 a dvorcem 1 a `brod` na (2, 0) se zemnicí 4. Dál výpravu `settleParty({ women, boys, armed, line, manorWife }, target)` a svět `houseWorld({ residents })` nad `capture-fixtures.ts`.

- [ ] **Step 1: Testy** (FAIL)

```ts
it('neozbrojená žena vejde do obydlí vlastní vsi a nastěhuje se – ves dostane away-ends a moved-in', () => {
  const r = runTicks(
    houseWorld({ residents: { 5: 2 } }),
    settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 }),
    80,
  );
  expect(r.state.members).toHaveLength(0);
  expect(eventsOf(r, 'lhota').map((e) => e.body.kind)).toEqual(['away-ends', 'moved-in']);
  expect(eventsOf(r, 'lhota')[1]).toMatchObject({
    day: r.enteredDay + 1,
    body: { kind: 'moved-in', personId: WOMAN, dwellingId: 5 },
  });
});
it('ze tří neozbrojených se do zemnice s 5 obyvateli nastěhuje jen jeden, ostatní stojí u dveří', () => {
  const r = runTicks(
    houseWorld({ residents: { 5: 5 } }),
    settleParty({ women: 2, boys: 1 }, { villageId: 'lhota', dwellingId: 5 }),
    80,
  );
  expect(movedIn(r)).toHaveLength(1); // DWELLINGS.zemnice.capacity 6 − 5
  expect(outside(r.state)).toHaveLength(2);
  expect(r.state.movedIn).toEqual([
    { villageId: 'lhota', dwellingId: 5, untilDay: r.enteredDay + 1, people: 1 },
  ]);
});
it('druhý den nikdo navíc, dokud ves den nezapsala; pak movedIn zmizí', () => {
  const world = houseWorld({ residents: { 5: 5 }, villageLagsOneDay: true });
  const r = runTicks(world, settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 5 }), 80);
  const again = runTicks(world, withSecondEnter(r.state, { women: 1 }), 80); // ves ještě bez dne vstupu + 1
  expect(movedIn(again)).toHaveLength(0);
  const later = runTicks(world.advanced(r.enteredDay + 1), again.state, 1);
  expect(later.state.movedIn ?? []).toEqual([]);
});
it('obydlí jiné vsi rodu – move-out domovské vsi s arrivesDay podle vzdálenosti map', () => {
  const r = runTicks(
    houseWorld({}),
    settleParty(
      { women: 1, from: 'lhota', at: { x: 2, y: 0 } },
      { villageId: 'brod', dwellingId: 4 },
    ),
    80,
  );
  expect(eventsOf(r, 'lhota')).toEqual([
    expect.objectContaining({
      day: r.enteredDay + 1,
      body: {
        kind: 'move-out',
        journeyId: r.state.id,
        personId: WOMAN,
        toVillageId: 'brod',
        toName: 'Brod',
        dwellingId: 4,
        arrivesDay: r.enteredDay + 1 + APPOINT_LORD.daysPerMapStep * 2,
      },
    }),
  ]);
  expect(eventsOf(r, 'brod')).toEqual([]);
});
it('ozbrojený, muž rodu a žena ze dvorce se nenastěhují', () => {
  const r = runTicks(
    houseWorld({}),
    settleParty({ armed: 1, line: 1, manorWife: 1 }, { villageId: 'lhota', dwellingId: 5 }),
    80,
  );
  expect(movedIn(r)).toHaveLength(0);
  expect(inside(r.state, 'house')).toHaveLength(2); // ozbrojení (i muž rodu) se zavřou – dobývání budov
  expect(outside(r.state)).toHaveLength(1); // žena vojvody stojí u dveří
});
it('do dvorce a do dílny se nikdo nenastěhuje (Rozhodnutí plánu 2)', () => {
  const manor = runTicks(
    houseWorld({}),
    settleParty({ women: 1 }, { villageId: 'lhota', dwellingId: 1 }),
    80,
  );
  expect(movedIn(manor)).toHaveLength(0);
});
it('obydlí cizího rodu v míru – nikdo se nenastěhuje', () => {
  const r = runTicks(
    worldOf(enemyVillage(), { peace: true }),
    settleParty({ women: 1 }, { villageId: 'knezice', dwellingId: 2 }),
    80,
  );
  expect(movedIn(r)).toHaveLength(0);
});
it('zajatci jako dnes – captive-housed, nastěhování ne', () => {
  const r = runTicks(
    houseWorld({}),
    settleParty({ captives: 2 }, { villageId: 'lhota', dwellingId: 5 }),
    80,
  );
  expect(eventsOf(r, 'lhota').filter((e) => e.body.kind === 'captive-housed')).toHaveLength(2);
  expect(movedIn(r)).toHaveLength(0);
});
it('vcelku = po kouscích – 1 / 7 / 40 taktů přes JSON dají tytéž události a stav', () => {
  const whole = runTicks(
    houseWorld({}),
    settleParty({ women: 2 }, { villageId: 'brod', dwellingId: 4 }),
    120,
  );
  for (const chunk of [1, 7, 40]) expect(runInChunks(chunk, 120)).toEqual(whole);
});
```

- [ ] **Step 2:** Spustit `cd packages/game && npx vitest run src/domain/war/__tests__/journey-settle.test.ts`. Čekané selhání: FAIL (`settleMembers` neexistuje, neozbrojení stojí u dveří).
- [ ] **Step 3: Implementace** (`journey-settle.ts`)
  - `houseVillageOn` čte `ctx.world.landscapeOf(cell)?.villageIds` a `alarmOf`. Mapa nebo vlastník nenačtený → `MissingData`.
  - `settleMembers`:
    1. Ves `t.villageId` musí být `houseVillageOn(s, g.cell, ctx)`, jinak [].
    2. Obydlí musí stát a mít `buildingKind === 'dwelling'`.
    3. Kandidáti jsou podle Rozhodnutí plánu 1 v pořadí `s.members`. Domovskou ves kandidáta čte přes `villageAt(m.ref.villageId, s.day)`, aby našel dvorec.
    4. Každý vezme jedno místo `dwellingRoom`.
    5. Táž ves → `away-ends` (`personIds: [id]`, `quivers: quiversHome([m])` je-li) a `moved-in`. Jiná ves rodu → `move-out` do `m.ref.villageId` s `arrivesDay = s.day + 1 + APPOINT_LORD.daysPerMapStep × cellDistance(homeOf(s, m.ref.villageId).cell, g.cell)`.
    6. Na den `s.day + 1` zápis do `movedIn` (sloučit stejné `villageId` / `dwellingId` / `untilDay`).
    7. Člen zmizí z `s.members` jako při `finishGroup`. Prázdný hlouček a skupina zmizí (`settleInside` už filtruje `s.parties`).
  - `enterHouse`: zajatci → `settleMembers` → ozbrojení (dobývání budov). `forgetMovedIn` volat tam, kde `forgetTaken`.
- [ ] **Step 4:** Test projde (PASS). Spustit i `npx vitest run src/domain/war` (žádný dnešní test Vejít se nerozbije).
- [ ] **Step 5:** Docs – `journey.md` (Nastěhovat se: kdo, kam, místo a `movedIn`, události; Rozhodnutí plánu 1–3, 6).
- [ ] **Step 6: Commit** – zpráva `feat(game): výprava – neozbrojený se nastěhuje do obydlí vsi rodu` + Co-Authored-By.

### Task 4: Výprava a ves – Odzbrojit

> **Předletové rozhodnutí:** (N3 – rozhodnutá otázka 1) Odzbrojit jde všude: `disarmed` bez `houseVillageOn`, luk a toulec si člen nechá u sebe a do `arms` vsi přejdou až při nastěhování (`moved-in` / `household-arrives`); `arms-laid`, `no-house-here` a `houseHere` odpadají. Úprava `isArmedMember` v `journey-inside.ts` (dobývání budov) počká, je-li soubor ještě nesloučený. (N5) konkrétní aserce.

**Files:**

- Create: `packages/game/src/domain/war/journey-disarm.ts`
- Modify:
  - `war/journey-types.ts` – `JourneyMember.disarmed?`, příkaz `{ kind: 'disarm'; people?: number[] }`;
  - `war/journey-parties.ts` – `case 'disarm'`;
  - `war/fight-strength.ts` – vytknout muže v letech obránce do `isDefenderMan`; `memberFightStrength`, `memberArmed`;
  - `war/journey-raid.ts`, `war/journey-fight.ts`, `war/patrol-fight.ts` – síla člena přes `memberFightStrength`;
  - `war/journey-inside.ts` – `isArmedMember` vrátí false pro `disarmed`;
  - `war/journey-npc.ts` – NPC velitel `disarm` nedává; přidat do výčtu příkazů hráče, je-li tam;
  - `village/core/inbox.ts` – tělo `arms-laid`, `applyArmsLaid`.
- Test: `packages/game/src/domain/war/__tests__/journey-disarm.test.ts`, `packages/game/src/domain/village/core/__tests__/arms-laid.test.ts`
- Docs:
  - `docs/code/journey.md` – nová sekce „Odzbrojit“;
  - `docs/code/war.md` – síla odzbrojeného;
  - `docs/code/village-people.md` – Luk a toulec u člověka – odložený luk.

**Interfaces:**

- Consumes:
  - `fightStrength`, `FightStrength`, `WAR.strength.defenderOther`, `WAR.archery.quiver`, `memberHasBow`, `memberQuiver`, `chosenMembers`, `isCaptive`;
  - `houseVillageOn` (Úloha 3), `isArmedMember` (z plánu dobývání budov, Task 4).
- Produces:

```ts
// JourneyMember.disarmed?: true
// JourneyCommand: | { kind: 'disarm'; people?: number[] }
// VillageEventBody:
//   | { kind: 'arms-laid'; journeyId: string; bows?: number; arrows?: number; personIds?: number[] }

/** Muž v letech obránce (`WAR.defenderAges.manFrom` až pod `AGE.elder`) – jedno místo pro `fightStrength` i výpravu. */
export function isDefenderMan(person: Pick<Person, 'sex' | 'bornDay'>, day: number): boolean;

/** Síla člena výpravy: odzbrojený – `WAR.strength.defenderOther`, bez `armed` a bez luku; jinak `fightStrength`. */
export function memberFightStrength(
  m: Pick<JourneyMember, 'disarmed'>,
  home: Parameters<typeof fightStrength>[0],
  person: Person,
  day: number,
  horse: Horse | null,
): FightStrength;

/** Ozbrojený člen podle údajů výpravy (pohled): ne zajatec, ne odzbrojený, muž rodu nebo `isDefenderMan`. */
export function memberArmed(
  m: Pick<JourneyMember, 'line' | 'female' | 'bornDay' | 'disarmed' | 'captive'>,
  day: number,
): boolean;

/** Odzbrojit (Rozhodnutí plánu 7): mutuje členy, události `arms-laid` na den výpravy + 1. */
export function disarm(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'disarm' }>,
  ctx: TickContext,
  out: TickOut,
): void;

/** Ves: luky a šípy do `arms` (`bows`, `arrows`), lidem `personIds` `hasBow: false` a bez toulce (mutuje). */
export function applyArmsLaid(
  state: VillageState,
  body: Extract<VillageEventBody, { kind: 'arms-laid' }>,
): void;
```

- [ ] **Step 1: Testy** (FAIL)

```ts
// journey-disarm.test.ts – nad settle-fixtures.ts
it('na mapě jiné vsi rodu: luk a 24 šípů do zásob vsi mapy, domovská ves člověku luk vezme', () => {
  const r = disarmRun(houseWorld({}), { archers: 1, from: 'lhota', at: { x: 2, y: 0 } });
  expect(r.state.members[0]).toMatchObject({ disarmed: true, hasBow: false });
  expect(r.state.members[0]!.quiver).toBeUndefined();
  expect(r.events.map((e) => [e.villageId, e.body])).toEqual([
    ['brod', { kind: 'arms-laid', journeyId: r.state.id, bows: 1, arrows: WAR.archery.quiver }],
    ['lhota', { kind: 'arms-laid', journeyId: r.state.id, personIds: [ARCHER] }],
  ]);
});
it('na mapě vlastní vsi jedno arms-laid s lukem i lidmi; muž bez luku jen disarmed bez události', () => {
  const r = disarmRun(houseWorld({}), { archers: 1, men: 1, from: 'lhota' });
  expect(r.events).toEqual([
    expect.objectContaining({
      villageId: 'lhota',
      body: { kind: 'arms-laid', journeyId: r.state.id, bows: 1, arrows: 24, personIds: [ARCHER] },
    }),
  ]);
  expect(r.state.members.every((m) => m.disarmed === true)).toBe(true);
});
it('na mapě bez vsi rodu, v budově a v lese se nic nestane', () => {
  expect(disarmRun(worldOf(enemyVillage()), { men: 2 }).state.members.some((m) => m.disarmed)).toBe(
    false,
  );
});
it('muž rodu, zajatec a žena se neodzbrojí', () => {
  const r = disarmRun(houseWorld({}), { line: 1, captives: 1, women: 1 });
  expect(r.state.members.some((m) => m.disarmed)).toBe(false);
  expect(r.events).toEqual([]);
});
it('memberFightStrength – odzbrojený má sílu WAR.strength.defenderOther, není ozbrojený a nemá luk', () => {
  const f = memberFightStrength({ disarmed: true }, home, adultMan, DAY, null);
  expect(f).toEqual({ strength: WAR.strength.defenderOther, line: false });
});
it('odzbrojený se v boji skupin vzdá, jakmile ho dostihne ozbrojený', () => {
  const r = fightRun({ attackers: 1, defenders: [{ disarmed: true }] });
  expect(r.captured).toEqual([DEFENDER]);
});
it('návrat domů luk nevrátí – away-ends bez toulce odzbrojeného', () => {
  const r = disarmThenHome(houseWorld({}), { archers: 1 });
  const back = r.events.find((e) => e.body.kind === 'away-ends')!;
  expect((back.body as { quivers?: unknown }).quivers).toBeUndefined();
});
it('vcelku = po kouscích – 1 / 7 / 40 taktů', () => {
  /* jako v Úloze 3 */
});
```

```ts
// arms-laid.test.ts
it('applyArmsLaid – luk a šípy do zásob, člověk bez luku a bez toulce', () => {
  const s = villageWith([zemnice(3)], [man(7, 3, { hasBow: true, quiver: 10 })], {
    arms: { bows: 2, arrows: 5 },
  });
  applyArmsLaid(s, { kind: 'arms-laid', journeyId: 'j1', bows: 1, arrows: 24, personIds: [7] });
  expect(s.arms).toEqual({ bows: 3, arrows: 29 });
  expect(s.people[0]).toMatchObject({ hasBow: false });
  expect(s.people[0]!.quiver).toBeUndefined();
});
it('dvakrát týž den jako dvě události – sčítá se (ref hlídá schránka)', () => {
  /* … */
});
it('vcelku = po kouscích – ves s arms-laid po 1 a 7 dnech', () => {
  /* … */
});
```

- [ ] **Step 2:** Spustit oba testy. Čekané selhání: FAIL (`disarm`, `memberFightStrength`, `applyArmsLaid` neexistují).
- [ ] **Step 3: Implementace**
  - `isDefenderMan` vytknout z `fightStrength`. Chování `fightStrength` se nemění, zlatý otisk to hlídá.
  - `memberFightStrength` nahradí `fightStrength` v `journey-raid.ts:96`, `journey-fight.ts:577` a `patrol-fight.ts:101`.
  - `disarm`:
    1. Vybraní: `chosenMembers(s, command.people)`, aktivní, ne zajatec, ne `line`, ne `disarmed`, `isArmedMember`.
    2. Hlouček stojí (`arrived`) venku (bez `inside`) na mapě s `houseVillageOn` ≠ null.
    3. Každému `disarmed = true`. S lukem (`memberHasBow`) navíc `bows += 1`, `arrows += memberQuiver(m)`, `m.hasBow = false`, `delete m.quiver`, `delete m.bowStrength`.
    4. Události: ves mapy s `bows` / `arrows` > 0; každá domovská ves lučištníků s `personIds` (stejná ves → jedna událost).
  - `applyArmsLaid` – `state.arms = { ...state.arms, bows: …, arrows: … }`; lidem `hasBow = false`, `delete quiver`. Volat z `applyEvent` (`case 'arms-laid'`, bez kroniky).
- [ ] **Step 4:** Testy projdou (PASS), `npx vitest run src/domain/war` a `npm run test:slow`.
- [ ] **Step 5:** Docs – `journey.md` (Odzbrojit), `war.md` (síla odzbrojeného – `memberFightStrength`), `village-people.md` (odložený luk – `arms-laid`).
- [ ] **Step 6: Commit** – zpráva `feat(game): Odzbrojit – odzbrojený je neozbrojený, luk do zásob vsi rodu` + Co-Authored-By.

### Task 5: Use-case a pohled – Vejít neozbrojených a Odzbrojit

> **Předletové rozhodnutí:** (N1) Vejít neozbrojených do každého obydlí vč. dvorce a dílny; (N3) bez `no-house-here`. Stojí na dobývání budov (`verifyHouse`).

**Files:**

- Modify:
  - `packages/game/src/application/expedition.ts`:
    - `ExpeditionCommand` `{ kind: 'disarm' }`;
    - `ExpeditionRefusal` `'no-house-here'` a `'house-full'`;
    - `chooseFor` – `disarm` jen členové; `enter` do obydlí – neozbrojení lidé ze vsi s cílem v jejich vsi (Rozhodnutí plánu 8);
    - `verifyOther` – `disarm` → `verifyDisarm`;
    - `verifyHouse` – neozbrojení do obydlí vsi rodu s volným místem;
    - `bodyOf` – `disarm`;
  - `packages/game/src/application/expedition-view.ts` – `PartyView.people[].disarmable?`, `PartyView.groups[].houseHere?`.
- Test: `packages/game/src/application/__tests__/expedition-settle.test.ts`, `packages/game/src/application/__tests__/expedition-view-disarm.test.ts`
- Docs: `docs/code/journey.md` – Rozkazy a pohled: Odzbrojit, Vejít neozbrojených.

**Interfaces:**

- Consumes:
  - `memberArmed`, příkaz výpravy `disarm` (Úloha 4), `houseVillageOn` (Úloha 3);
  - `verifyHouse` (upravený v plánu dobývání budov, Task 4), `findPlayerVillage`, `DWELLINGS`, `dwellingResidents`, `buildingKind`.
- Produces:

```ts
// ExpeditionCommand: | { kind: 'disarm' }
// ExpeditionRefusal: | 'no-house-here' /** Odzbrojit: na mapě nemá rod ves. */
//                    | 'house-full'    /** Vejít: jen neozbrojení a v obydlí není volné místo. */
// PartyView.people[].disarmable?: true   // memberArmed && !line
// PartyView.groups[].houseHere?: true    // na políčku hloučku je ves rodu výpravy
```

- [ ] **Step 1: Testy** (FAIL)

```ts
it('Odzbrojit na mapě bez vsi rodu – no-house-here', async () => {
  const r = await expedition(deps({ partyOn: ENEMY_CELL, men: 2 }), { kind: 'disarm' });
  expect(r).toEqual({ ok: false, reason: 'no-house-here' });
});
it('Odzbrojit bez ozbrojených – nobody; s ozbrojenými na mapě vsi rodu – záměr disarm s lidmi', async () => {
  expect(await expedition(deps({ women: 2 }), { kind: 'disarm' })).toEqual({
    ok: false,
    reason: 'nobody',
  });
  const ok = await expedition(deps({ men: 2 }), { kind: 'disarm' });
  expect(intentOf(ok)).toEqual({ kind: 'disarm', people: [MAN_1, MAN_2] });
});
it('Vejít – neozbrojená vesničanka ze vsi jde s výběrem do obydlí své vsi; plný dům – house-full', async () => {
  const ok = await expedition(deps({ villagers: [WOMAN_AT_HOME] }), enterHouse('lhota', 5));
  expect(intentOf(ok)).toMatchObject({
    kind: 'order',
    recruits: [expect.objectContaining({ personId: WOMAN_AT_HOME })],
  });
  const full = await expedition(
    deps({ villagers: [WOMAN_AT_HOME], residents: { 5: 6 } }),
    enterHouse('lhota', 5),
  );
  expect(full).toEqual({ ok: false, reason: 'house-full' });
});
it('Vejít neozbrojených do dvorce, dílny nebo obydlí cizího rodu v míru – no-house', async () => {
  expect(await expedition(deps({ women: 1 }), enterHouse('lhota', 1))).toEqual({
    ok: false,
    reason: 'no-house',
  });
});
it('pohled – disarmable u ozbrojeného vesničana, ne u muže rodu a ženy; houseHere na mapě vsi rodu', () => {
  const v = viewOf(journeyWith({ men: 1, line: 1, women: 1 }));
  expect(v.parties[0]!.people.map((p) => p.disarmable ?? false)).toEqual([true, false, false]);
  expect(v.parties[0]!.groups[0]!.houseHere).toBe(true);
});
```

- [ ] **Step 2:** Spustit oba testy. Čekané selhání: FAIL.
- [ ] **Step 3: Implementace**
  - `verifyDisarm`: někdo z `chosen.members` je `memberArmed` a není `line` → jinak `nobody`. Jeho hlouček stojí na políčku s vsí rodu → jinak `no-house-here`. Vsi políčka a vlastníky čte jako `houseAtWarOn` / `campaign-cells`.
  - `verifyHouse`: výběr bez ozbrojených → obydlí (`buildingKind === 'dwelling'`) vsi hráče (`findPlayerVillage`), stojí → jinak `no-house`. Volné místo `capacity − dwellingResidents` > 0 → jinak `house-full`. S ozbrojenými dál podle dobývání budov.
  - `chooseFor`: `enter` do obydlí – rekruti `split.recruits` neozbrojení (`isDefenderMan` false, ne muž rodu), je-li obydlí v jejich vsi. Ozbrojení podle dobývání budov.
  - `bodyOf`: `case 'disarm': return { kind: 'disarm', people };`.
  - Pohled: `personView(m, day)` → `disarmable` (`memberArmed(m, day) && m.line !== true`); hlouček → `houseHere`. Vsi políčka bere z dat, která pohled už čte pro `atHand` (z plánu dobývání budov, Task 6), jinak z `world.landscapeOf`.
- [ ] **Step 4:** Testy projdou (PASS), `npx vitest run src/application`.
- [ ] **Step 5:** Docs – `journey.md` (Rozkazy a pohled).
- [ ] **Step 6: Commit** – zpráva `feat(game): use-case – Odzbrojit a Vejít neozbrojených do obydlí vsi rodu` + Co-Authored-By.

### Task 6: Web – tlačítko Odzbrojit a důvody

> **Předletové rozhodnutí:** (N3) tlačítko Odzbrojit všude, kde je ve výběru ozbrojený; důvod jen „ve výběru není nikdo ozbrojený“.

**Files:**

- Create: `apps/web/public/icons/expedition/disarm.png` – render `icon_expedition_disarm` v `tools/blender/icons.py`: meč a luk položené na zemi, styl jako `expedition/dismount`; zápis do `apps/web/public/icons/LICENSES.md`.
- Modify:
  - `tools/blender/icons.py` – funkce a registr `"expedition/disarm"`;
  - `apps/web/lib/expedition-buttons.ts` – `ExpeditionPersonState.disarmable?`, `houseHere?`; stav `disarm`;
  - `apps/web/components/game/hud/ExpeditionButtons.tsx` – `ICONS.disarm`, `LABELS.disarm = 'Odzbrojit'`, `COMMANDS.disarm`;
  - `apps/web/lib/journey-view.ts` – `expeditionReason`: `no-house-here` → „Rod tu nemá dům.“, `house-full` → „V domě není místo.“.
- Test: `apps/web/components/game/hud/__tests__/ExpeditionButtons.behavior.test.tsx` (úprava), `apps/web/lib/__tests__/expedition-buttons-disarm.test.ts`, `apps/web/lib/__tests__/journey-view-reasons.test.ts` (úprava, je-li, jinak nový)
- Docs: `docs/code/web-ui.md` – Ovládání: Odzbrojit.

**Interfaces:**

- Consumes: `PartyView.people[].disarmable`, `PartyView.groups[].houseHere`, `ExpeditionCommand` `disarm`, důvody `no-house-here` a `house-full` (Úloha 5).
- Produces: `ExpeditionButtonStates.disarm: ButtonState`.

- [ ] **Step 1: Testy** (FAIL)

```ts
it('Odzbrojit – skryté bez ozbrojených, zašedlé mimo mapu vsi rodu, jinak povolené', () => {
  expect(expeditionButtons([person({ inParty: true })]).disarm).toBe('hidden');
  expect(expeditionButtons([person({ inParty: true, disarmable: true })]).disarm).toEqual({
    disabled: 'Rod tu nemá dům.',
  });
  expect(
    expeditionButtons([person({ inParty: true, disarmable: true, houseHere: true })]).disarm,
  ).toBe('enabled');
});
it('lidé v lese a v kostele mají jen Vyjít – Odzbrojit skryté', () => {
  expect(
    expeditionButtons([
      person({ inParty: true, disarmable: true, houseHere: true, inForest: true }),
    ]).disarm,
  ).toBe('hidden');
});
it('klik na Odzbrojit pošle { kind: "disarm" }; popisek jen v Tooltip', async () => {
  const sent = await clickButton('expedition-disarm', [
    person({ inParty: true, disarmable: true, houseHere: true }),
  ]);
  expect(sent).toEqual({ kind: 'disarm' });
  expect(screen.queryByText('Odzbrojit')).toBeNull(); // jen v Tooltip po najetí
});
it('důvody u kurzoru', () => {
  expect(expeditionReason('no-house-here')).toBe('Rod tu nemá dům.');
  expect(expeditionReason('house-full')).toBe('V domě není místo.');
});
```

- [ ] **Step 2:** Spustit testy (`cd apps/web && npx vitest run …`). Čekané selhání: FAIL.
- [ ] **Step 3: Implementace**
  - `expeditionPersonState` přenese `disarmable` (z `party.people`) a `houseHere` (z hloučku).
  - `expeditionButtons`:
    - `disarm` je hidden bez `disarmable` mezi lidmi venku;
    - `{ disabled: 'Rod tu nemá dům.' }`, není-li nikdo z nich `houseHere`;
    - jinak `enabled`.
  - Tlačítko v pořadí za Sesednout (`kinds`).
  - Ikonu vyrenderovat přes `tools/blender/icons.py` (postup v souboru: Blender MCP, nebo `blender -b -P`) a zapsat licenci (vlastní render, CC0).
- [ ] **Step 4:** Testy projdou (PASS).
- [ ] **Step 5:** Docs – `web-ui.md` (Odzbrojit – stav tlačítka, ikona, důvody).
- [ ] **Step 6: Commit** – zpráva `feat(web): tlačítko Odzbrojit a důvody nastěhování` + Co-Authored-By.

### Task 7: e2e, návrh a dokumentace fáze 1

> **Předletové rozhodnutí:** (N1, N3) e2e podle rozhodnutí výš (dvorec a dílna, Odzbrojit všude). Stojí na dobývání budov.

**Files:**

- Create: `apps/web/e2e/settle-in.spec.ts` (projekt `worker`)
- Modify:
  - `docs/design/village-conquest.md` – sekce „Plán – fáze 1 (návrh Clauda)“: Rozhodnutí plánu 1–8;
  - `docs/code/journey.md` a `docs/code/village-people.md` – odkazy na e2e.

- [ ] **Step 1: e2e**
  1. Testovací svět: hráč s výpravou, ve které je žena a ozbrojený vesničan s lukem, stojí na mapě své vsi.
  2. Výběr ženy → pravé tlačítko na jiné obydlí vsi → po dni (worker) bydlí v něm i její rodina. Ověřit pohled vsi: lidé obydlí v panelu domu.
  3. Výběr vesničana → Odzbrojit → tlačítko zmizí a zásoby luků vsi stoupnou o 1 (panel zásob).
  4. Vzor `group-muster.spec.ts`. Čekání na port s `pgrep -f "[p]laywright"` a cestou binárky.
- [ ] **Step 2:** `E2E_PORT=<od Clauda (hlavní relace)> TEST_DATABASE=<od Clauda (hlavní relace)> npm run test:e2e:worker -- settle-in` → PASS. Pak celé `npm run test:e2e` sériově.
- [ ] **Step 3:** Návrh – rozhodnutí fáze 1 do `village-conquest.md` jako „návrh Clauda“, otevřené otázky jako Otázky (bez změny pravidel).
- [ ] **Step 4:** `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`.
- [ ] **Step 5: Commit** – zpráva `test(web): e2e nastěhování a Odzbrojit; docs: plán dobytí vsi – fáze 1` + Co-Authored-By.

---

## Fáze 2 – Mapa pro dvě vsi (jádro, neškodné)

Podrobný plán: `docs/superpowers/plans/2026-12-14-village-conquest-phase-2.md` (úlohy 8–15 rozdělené na 8, 9a, 9b, 10, 11, 12, 13a, 13b, 14, 15a, 15b). Rozhodnutí plánu 9–13 platí. Do hry se druhá ves dostane až ve fázi 3, do té doby jen vývojovým seedem.

- **Task 8:** Rozdělení stavu.
  - `VILLAGE_KEY_SCOPE` zařadí všech 167 klíčů `VillageState` a smíšené klíče rozdělí po podklíčích.
  - Funkce `mapPart(state)` a `withMapPart(state, map)`.
  - Test: pro jednu ves `withMapPart(s, mapPart(s))` je hluboce rovno `s` a TypeScript odmítne nezařazený klíč.
- **Task 9:** Vlastník věcí.
  - Volitelné `villageId` na `Dwelling`, `Construction`, `Pen`, `LogStack`, `StoneStack` a `VillageState.mapShare?: { villageId: string; host: boolean }`.
  - `ownsOnMap` ve všech výběrech obydlí, staveb, ohrad a hromad (seznam v Rozhodnutí plánu 11).
  - Jámy jsou vlastní část.
  - Zlatý otisk vsi se nemění.
- **Task 10:** Kroky mapy jen u hosta – `advanceVillage(…, { mapRole })` podle Rozhodnutí plánu 12. Druhá ves je přeskočí, host je spouští se svým seedem jako dnes. Zlatý otisk se nemění.
- **Task 11:** Dopočet ve dvojici – `advanceMap(pair, toDay, inboxes)`. Testy: vcelku = po kouscích (1 / 7 / 40 dní), mapa obou stejná po každém dni, sdílené pole sklidí host napřed.
- **Task 12:** DB.
  - `settlement.map_settlement_id`, `settlement_grid_idx` jen bez odkazu, vygenerovat migraci (do `bohemia` a `bohemia_play` ji pouští Claude – hlavní relace).
  - Porty `SettlementRepository.coSettlementOf`, `VillageRepository.findMap` / `saveMap` (obě vsi v jedné transakci, verze obou). `save` vsi se sdílenou mapou samotné odmítne.
  - Testy `test:db`.
- **Task 13:** Aplikace a worker.
  - `updateVillage` a `advancePlayer` dopočítají dvojici spolu (den = dřívější z obou pánů, zámky obou hráčů přes `runUnderLocks`).
  - `world-queue` vrací dvojici jednou.
  - Všechny zápisy vsi se sdílenou mapou jdou přes `saveMap`.
- **Task 14:** Svět výprav.
  - `CampaignMap.villageIds` dá obě vsi (`settlementMap`, `landOf`; `holderAt` → `holdersAt` se seznamem).
  - Místa, která berou `villageIds[0]` (Mapa míst), dostanou ves podle rodu (`houseVillageOn`) nebo hosta (mřížka a cesty jsou v obou stejné).
- **Task 15:** Web a vývojový seed.
  - Načtení vsi na sdílené mapě (krajina ze sídla mapy, `context()` podle sídla vsi).
  - Scéna kreslí obydlí druhé vsi jako cizí.
  - `db:seed-test-world` umí založit druhou ves na mapě cizího rodu (jen vývoj).
  - e2e: obě vsi se dopočítávají a zobrazí.

## Fáze 3 – Ves dobyvatele

- **Task 16:** Nastěhovat se do nepřátelského obydlí.
  - Obydlí musí být k dispozici (`buildingsAtHand`, z plánu dobývání budov, Task 2).
  - První neozbrojený založí ves rodu na mapě – use-case `foundCoVillage`:
    - druhé sídlo;
    - stav = mapa hostu + jeho domácnost (pošta `household-arrives`);
    - správce zapnutý, `awaitingLord` → `appointLords` dosadí vojvodu podle seniorátu.
  - Další se přidávají do ní. Odzbrojit jde i na mapě s vsí dobyvatele.
- **Task 17:** Dům jen jedné vsi.
  - Nastěhování do obydlí, kde bydlí lidé nepřátelské vsi, kteří tam nejsou (les, výprava), přepíše `Dwelling.villageId`.
  - Jejich ves je vyhostí (`vacateDwelling` → `displaced`). Po návratu se o dům můžou pobít (Útok na dům).
- **Task 18:** Válka na mapě.
  - Za války obě vsi reagují na lidi druhé jako na nepřítele v dohledu: varování a posel, útěk, obrana podle postoje a správce podle síly (`journey-alarm`, `alarm-steward`, `defenderRoster` po vsích).
  - Útok na dům a na ves míří na ves vlastníka domu.
  - Neozbrojení se vzdají ozbrojenému.
- **Task 19:** Jídlo ozbrojených – skupina na mapě vsi svého rodu jí z jejích zásob (`refillAtHome` pro ves rodu na mapě). Bez ní jí, co nese. Dezerce beze změny.
- **Task 20:** Pole a jámy.
  - Ověřit sdílená pole v obou průchodech dne: dozrálé pole sklidí, kdo k němu přijde, bez klíče dělení.
  - Jámy jen vlastní.
  - Nájezd na ves najde jámu jako dnes (30 % po dni ve skupině domů).
- **Task 21:** Web – dvě vsi na mapě.
  - Barva a prapor rodu u lidí a budov obou vsí.
  - Nová ves se objeví v přepínači svého pána (každý pán vidí svou ves – spec bod 2), zaniklá zmizí. Kronika a upozornění jako dnes.
  - e2e dobytí: odzbrojit, nastěhovat, vznik vsi.

## Fáze 4 – Konec vsi a rodu

- **Task 22:** Ves = lidé – zánik, když nežije nikdo mimo zajetí. `extinct` nepočítá `away.kind === 'captive'`. Platí pro každou ves (spec bod 1).
- **Task 23:** Konec jedné ze dvou vsí.
  - Mapu a vše převezme druhá ves (Rozhodnutí plánu 14; `foldMap`).
  - Kronika obou vsí a upozornění obou hráčů.
- **Task 24:** Zajatci zaniklé vsi.
  - V moci vítěze na mapě se stanou jeho vesničany: návrat do svého obydlí nebo do volného (`captive-settled`).
  - Muži poraženého rodu zůstanou zajatci (výkupné, poprava). Odvedení jinam jako dnes.
- **Task 25:** Lidé v lese bez vůdce (rod skončil nebo NPC; Martin 12. 12. 2026 „c“).
  - Jsou-li silnější (síla jako dnes – `war.md`, Síla) než ozbrojení lidé druhé vsi na mapě, zaútočí.
  - Slabší vydrží, dokud mají jídlo, pak se podrobí a stanou se vesničany druhé vsi.
  - NPC rod sám nikoho nenapadá.
- **Task 26:** Konec rodu.
  - Poslední ves zanikla → obrazovka porážky a Začne znovu. NPC rod zanikne.
  - Muži rodu mimo zajetí jsou vesničany vítěze. Vazalové a pohledávky jako při vymření (`endHouse`, odúmrť).
  - `restartGame` archivuje jen sídla vlastních vsí.
- **Task 27:** Vazalství a správa.
  - Dávky do zaniklé cílové vsi jdou do jiné vsi pána.
  - Správa zaniklé vsi skončí: hráč – správce ji přestane spravovat, povýšený vesničan zůstane vazalem bez vsi.
  - Válka zánikem vsi nekončí.

## Fáze 5 – Mír pro mapu se dvěma vsemi

- **Task 28:** Podmínka míru.
  - `PeaceLine.map?: { settlementId: string; holderHouseId: string }` – čí bude mapa. Protihodnota jsou dnešní podmínky (`fee`, `tribute`).
  - Mír mezi rody, které spolu žijí na mapě, bez této podmínky jednání odmítne. „Mírová mapa smí mít jen jednoho pána“ – Martin 13. 12. 2026.
- **Task 29:** Účinek míru.
  - Lidé odcházející vsi se přestěhují do jiné vsi svého rodu (`household-arrives` po domácnostech – Úloha 2). Bez jiné vsi se stanou vesničany pána mapy.
  - Ves zanikne a mapa zůstane druhé vsi (fáze 4).
- **Task 30:** Web.
  - Podmínka v jednání (ikony, hlavičky „Dáš“ / „Dostaneš“).
  - e2e míru se dvěma vsemi, dokumenty a návrh.

---

## Otázky pro Martina

Rozhodnuto jako návrh Clauda (13. 12. 2026 – Martin smí vetovat):

1. ~~**Odzbrojit jen tam, kde má rod dům**~~ – Odzbrojit jde všude (návrh Clauda – důvod „Rod tu nemá dům.“ byl zbytek zrušeného stavu obsazení); luk a šípy odzbrojený nese u sebe a po nastěhování přejdou do zásob jeho nové vsi (Martin 13. 12. 2026 k nákladu zbraní: „asi zbytečné“ řešit zvlášť). Úlohy 4–6 podle toho.
2. ~~**Nastěhovat se do dílny a do dvorce**~~ – ano, do obou: dvorec je obydlí a dílna je obydlí řemeslníka (`Dwelling.workshop`) – Martin: „pošle neozbrojeného člověka do nějakého domu, ten dům se stane obydlím toho člověka“, jediný požadavek je volné místo. Úlohy 1 a 3 podle toho (dvorec v nepřátelské vsi se nastěhováním stane dvorcem vsi dobyvatele – fáze 3).
3. ~~**Co si rodina bere při stěhování**~~ – všechno, co je její (Martin 25. 11. 2026: „Pokud se lidé někam stěhují, berou si úplně vše“): díl zásob domácnosti a jejich zvířata, ne jen jídlo na cestu. Úloha 2 podle toho.
