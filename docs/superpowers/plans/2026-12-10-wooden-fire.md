# Útok na dřevěné stavby – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Útok na dřevěnou stavbu cizí vsi – úsek hradby (polský plot, palisáda, palisáda s ochozem, i na valu), bránu, ohradu, modlu a svatyni – je boj u vsi s cílem té stavby (Martin 10. 12. 2026: „Když dá hráč útok na palisádu, tak to znamená jen útok na určitý úsek. A pak to je tak, že nestřelci se snaží palisádu různými způsoby (podsekání, zapálení, rozebrání) zničit a střelci jen ostřelují lidi na palisádě“). Nestřelci stavbu ničí nejrychlejším způsobem z dnešní tabulky Přechodu hradby (úsek a brána – prosekat, vypálit, odkopat; nejvýš 4 muži na místo, víc mužů víc dílů najednou; ohradu s doškovým přístřeškem zapálí muž hned), střelci jen ostřelují lidi na hradbě. Když stavba padne, skupina z boje odejde, stojí a čeká na další rozkaz. Ves dostane průlomy jako dnes po boji (`fortification-breach` – průlom, ohořelý průlom, vypálená brána i s věží); ohrada a modla zmizí následující den (voli a koně bez ohrady, oheň z ohrady přeskočí na blízké domy). Obránci brání bojem nájezdu; v míru útok začne válku.

**Architecture:** Nový cíl Útoku `StructureTarget` (`kind: 'structure'`, stavba `StructureRef`) jde cestou nájezdu (`approachVillage` → `openRaidAt`, běží-li už nájezd výpravy na tutéž ves, `joinRaid`), ale hloučky skupiny dostanou v boji cíl `BattleGroup.objective` (`BattleObjective` – nový `war/battle-objective.ts`): s cílem úseku či brány prolamují jen místa prolomení jeho dílů (`chooseSpot` s omezením míst, bez žebříků a přelézání) a nepřestanou, když má opevnění jinde otvor (dnes `breachStepOf` vrací prolamující do boje); s cílem ohrady jdou jen průchodem k přístřešku a zapálí ho; střelci stojí v dostřelu a střílí. Boj nekončí vítězstvím útočníka, dokud cíl stojí. Hák výpravy `structureInBattle` (`war/journey-structure.ts`, vzor `fireInBattle` v `battle-fire.ts`) po pádu cíle skupinu z boje vyvede (`leaveFights`), zapíše `JourneyState.structureFires` (ohrada, modla – okamžitá viditelnost) a pošle vsi `structure-destroyed`; boj bez skupin skončí ústupem (`withdrawn`) a `reportRaid` pošle jako dnes `raid-result` a `fortification-breach` (`breachesOf` → `applyFortificationBreach`). Ves vyřídí `structure-destroyed` v `destroyStructure` (`village/disasters/structure-fire.ts`) – ohrada a modla zmizí jako po pádu, přeskok na obydlí `spreadFrom`, kronika. Prolamování scéna boje už kreslí (`apps/web/lib/scene/army.ts` – otepi, oheň, sekery, motyky); nové jsou jen plameny ohrady a modly (`scene/structure-fire.ts`).

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Babylon.js 9, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/groups.md` – Rozhodnutí Martina, řádky 31–32 (Martin 8. 12. 2026: „zaútočit by mělo jít (teoreticky) na každou stavbu“, „Když má stavba doškovou střechu, stačí ji jednoduše zapálit, nic se nosit nemusí“ a „U dřevených staveb platí“), 34–35 (týž požár jako náhodný; lidé a dobytek), 58 (nájezd a útok na dům), „Doplnění při 31–35“ (Martin 9. 12. 2026: „Hodinové zapalování došků je píčovina, osmihodinové zapalování šindele také“; „Ohrady, ploty, palisáda a ostatní dřevěné stavby přijdou zvlášť“); odpověď na Otázku 1 tohoto plánu (Martin 10. 12. 2026 – citát v Goal); `docs/design/fortifications.md` – Přechod hradby (tabulka postupů, Oheň, S valem, Postup volí hráč) a Prolomení (nejvýš 4 muži na místo, víc mužů víc míst); `docs/design/archery.md` – Pohyb (Martin 10. 12. 2026: „o pohybu lukostřelce rozhoduje jeho velitel“) a Kdy vystřelí – pravidla střelby přijdou s plánem `docs/superpowers/plans/2026-12-10-archery.md` (vzniká souběžně); `docs/design/disasters.md` – Požár (přeskok); `docs/design/oxen.md` – Ohrada s přístřeškem (doškový přístřešek, pletený plot); `docs/design/happiness.md` – Dřevěná modla, Svatyně; `docs/design/abandonment.md` (pád ohrady a modly). Mapa kódu: `docs/code/journey.md` (Útok skupiny na ves, Útok skupiny na stavbu, Okamžitá viditelnost), `docs/code/war.md` (Prolomení v boji, Výsledky nájezdu), `docs/code/village-fortifications.md`, `docs/code/village-disasters.md`, `docs/code/village-livestock.md` (ohrady), `docs/code/scene-village.md`, `docs/code/web-ui.md`. Vzor: `docs/superpowers/plans/2026-12-10-church-attack.md`, `docs/superpowers/plans/2026-12-09-house-plunder.md` (Úloha 8 – zápalné šípy v boji, `fireInBattle`).

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId`.
- **Determinismus:** boj po taktech beze změny (los jen z `rng` boje); volba místa prolomení v pevném pořadí jako dnes (`chooseSpot` – hodiny, vzdálenost, klíč místa); krok výpravy po 1 / 7 / 40 taktech = vcelku (přes JSON); přeskok ohně z ohrady jen ze seedu vsi a dne (`spreadFrom`). Jen det-math (`dist2`, žádné `Math.hypot`).
- **Nové části stavu jsou volitelné:** `StructureTarget`, `StructureRef`, `BattleGroup.objective`, `BattleGroup.lit`, `JourneyState.structureFires`, `JourneyStructureFire`, událost `structure-destroyed`, zápis kroniky `structure-destroyed`, `SeenPen.burning`, `SeenSacred.burning`. Chybí = dnešní chování; převod `VILLAGE_MIGRATIONS` žádný.
- **Žádné nové číslo pravidla:** postupy a mužohodiny z `FORTIFICATIONS.assault` (Přechod hradby – prosekat, vypálit s otepi z lesa či hromad klád do 100 m, odkopat, podkopat, zasypat val či příkop; nejvýš 4 muži na místo), dosah zapálení `WAR.burn.reachM` (10 m), dostřel `WAR.combat.bowMaxM` (60 m), přeskok `jumpChance`, průlom `applyFortificationBreach`; modla a svatyně podle Otázky 7.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“): žádné nošení slámy a sena, žádné zdraví stavby, žádné šíření ohně po hradbě, žádné zápalné šípy na hradbu, bránu ani ohradu (střelci jen ostřelují lidi – Martin 10. 12. 2026), žádné plenění ani odvádění při útoku na stavbu, žádné znesvěcení za vypálenou modlu, žádná obrana dřevěných staveb správcem (to je jen most – řádky 36–38). Prolomení v boji nájezdu (nejrychlejší průchod, žebříky – `fastestApproach`, `startCrossing`) zůstává beze změny pro skupiny bez cíle.
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice; Babylon jen z konkrétních modulů, kreslit jen při změně (`needsRender`).
- Migrace DB: žádná (stav výprav, boje a vsí je JSON, události v `outbox`). Kdyby úloha zjistila opak – jen vygenerovat a ohlásit, nespouštět.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úlohy 2, 3 a 10 i `npm run test:slow` (pravidla vsi a boje – zlatý otisk vsi se změnit nesmí); úlohy webu, scény a e2e i e2e svého specu. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Zásady pro agenty

Závazné postupy (převzato ze společných zásad oprav; `S=/private/tmp/claude-503/s/975266826738/scratchpad`, `<N>` = číslo úlohy):

- Repo `/Users/martin-pracovni/Projects/Bohemia`, větev `feat/boats`. BASE = HEAD hlavního stromu ve chvíli, kdy úloha začne (`git -C /Users/martin-pracovni/Projects/Bohemia rev-parse --short HEAD` – zapsat si ho). Pravidla v CLAUDE.md. V hlavním pracovním stromě žádné `git add/stash/commit/checkout` a nic neměnit kromě kopie hotových souborů po commitu (níž).
- **Čistý worktree:** `zsh $S/mkwt.sh $S/wt.noindex/wood-<N> <BASE>`. Po skončení `git -C /Users/martin-pracovni/Projects/Bohemia worktree remove --force $S/wt.noindex/wood-<N>` a smazat svou testovací DB (`/opt/homebrew/opt/postgresql@17/bin/dropdb -h 127.0.0.1 -U postgres <DB>`).
- **e2e jen svůj spec:** `cd apps/web && TEST_DATABASE=<DB> E2E_PORT=<PORT> npx playwright test e2e/<spec>:<řádek> --workers=1` (build běží sám, DB se založí sama). Souběžně běží další agenti se svými e2e – timeouty s rezervou, ale nezakrývat skutečnou chybu.
- **Před commitem** ve worktree `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run check:docs`; mění-li úloha `packages/game`, celý `npm run test` a u pravidel světa a vsi i `nice -n 19 npm run test:slow` (test, který vyprší jen pod zátěží, pustit samostatně s `--testTimeout=3600000`). Výstupy ořezávat (`| tail`).
- **TDD:** napřed test, který selže, pak implementace; úloha končí zeleným během kontrol.
- Do DB `bohemia` ani `bohemia_play` nezapisovat, nemigrovat. Dev server a worker běží z `$S/run-worker` – nesahat na ně.
- **Commit:** `mkdir -p $S/wood-<N>/mine`; zkopírovat `$S/commit.sh` do `$S/wood-<N>/commit.sh` a v kopii změnit `SP=` na `$S/wood-<N>` a text `commit: caravan raid` na `commit: wood fire <N>`. Do `$S/wood-<N>/mine-files.txt` cesty změněných souborů (relativně k repu, jedna na řádek), soubory do `$S/wood-<N>/mine/<cesta>`, zprávu do `$S/wood-<N>/msg.txt` (Conventional Commits česky, na konci prázdný řádek a `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`). Spustit `BASE=<BASE> zsh $S/wood-<N>/commit.sh`. Skončí-li „STOP“, přenést změnu na nový HEAD a zkusit znovu. Po úspěchu zkopírovat své soubory do hlavního stromu (ať pracovní kopie odpovídá HEAD) a `git -C /Users/martin-pracovni/Projects/Bohemia reset -q -- <soubory>`; `git status --short` hlavního stromu nesmí ukazovat tvé soubory.
- Herní pravidla neměnit a nevymýšlet čísla. Berlička, která ve hře nedává smysl, je chyba – opravit ji. Mění-li se chování hry, upravit i `docs/code/` (a `docs/design/` jen podle Martinových rozhodnutí a Úlohy 1).
- Komentáře a docs česky, krátká pomlčka „–“, nikdy „—“. Nejvýš ≈ 150 kroků; číst po kouscích (`grep -n`, `sed -n`). Nekončit bez commitu hotové práce. Odchylky od plánu zapsat pod úlohu jako „Hotovo – odchylky:“.
- Na konci krátce česky: co úloha změnila, hash commitu, výsledek e2e a kontrol.

## Review Focus

1. **Jen cíl** – hlouček s cílem úseku prolamuje jen díly úseku (ne bránu vedle, ne jiný úsek), nepřelézá, průlomem dovnitř nejde, nic neplení; skupiny bez cíle v témže boji se chovají jako dnes – test v Úloze 3.
2. **Úsek celý** – prolamující s cílem nepřestanou, když má opevnění jinde otvor (dnešní `breachStepOf`), a muži navíc nastoupí za padlé; díl prolomený předem se nepočítá – test v Úloze 3.
3. **Jeden konec** – úsek padl: skupina z boje odejde jednou a stojí, ves dostane `fortification-breach` (díly, vypálené, vypálená brána s věží) a `structure-destroyed` jednou, i když tentýž den útočí dvě výpravy (`destroyStructure` idempotentní pro den a stavbu) – test v Úlohách 2 a 5.
4. **Boj se nevyhraje dřív** – obránci utekli nebo se vzdali a cíl stojí: boj nekončí `attackers` (žádné plenění), muži dál prolamují – test v Úloze 3.
5. **Vcelku = po kouscích** – boj s cílem po 1 / 7 / 40 taktech přes JSON dá tytéž průlomy, týž takt pádu a tytéž události – test v Úloze 5.
6. **Zvířata nezmizí** – voli a koně z hořící ohrady jsou bez ohrady (`looseOxen`, `looseHorses`), stáda (počty) beze změny; nikdo nezahyne ohněm – test v Úloze 2.
7. **Beze změny** – Útok na ves, dům, kostel a most, prolomení v boji nájezdu, NPC velitel, tažení, náhodný požár, starší bod a boj bez `objective` – test v Úlohách 3 a 5.

---

## Rozhodnutí plánu (návrh Clauda)

Martin 10. 12. 2026 odpověděl na Otázku 1 (citát v Goal); z ní plynou body 2–7, Otázky 2–4 odpadly (platí dnešní tabulka Přechodu hradby). Ostatní jsou volby, které Martin nerozhodl, nebo technika. Úloha 1 je zapíše do `groups.md` jako „návrh Clauda“; otázky s doporučením jsou na konci plánu (plán počítá s doporučením, dokud Martin neodpoví).

1. **Na co** (Otázky 5 a 7): úsek hradby z polského plotu, palisády a palisády s ochozem (i na koruně valu), brána každé hradby, ohrada; modla a svatyně (Úloha 10 – Otázka 7); úsek roštové a komorové hradby podle Otázky 5 (doporučení – podkop z tabulky). Úsek valu bez hradby nejde (val se neprolamuje – Prolomení) – kurzor „Val se prolomit nedá.“. Humno je mlat bez přístřešku – klik na něj zůstává Útokem na ves; plot hřbitova a molo útočník na cizí mapě nevidí (`seen.ts`) – mimo plán. Dvojklik na celé opevnění zůstává Útokem na ves. Obydlí, kostel a most beze změny.
2. **Boj u vsi s cílem** (Martin 10. 12. 2026): Útok na stavbu otevře boj u její vsi jako nájezd (`openRaidAt` – v míru začne válku prvním útokem; běží-li nájezd výpravy na tutéž ves, skupina se přidá – `joinRaid` – se svým cílem). Obránci brání jako v nájezdu (na hradbě, výpad – beze změny). Hloučky skupiny mají v boji cíl (`BattleGroup.objective`); nic neplení, nikoho neodvádějí, dovnitř nejdou.
3. **Úsek** = díly úseku mezi branami, na který hráč klikl (`fortSections`; ve scéně `fortification-section`), bez dílu s branou – brána je vlastní cíl; obvod bez brány – všechny díly. Díl už prolomený nebo zbořený se nepočítá; nestojí-li žádný, „Úsek už je prolomený.“. **Úsek padne**, až má každý jeho díl hotový průlom – dnes průlom 4 m udělá z dílu po boji mezeru (`applyFortificationBreach` – stav 0, `breachedDay`; vypálený díl `burnedDay` – ohořelý průlom), obyvatelé ho přestaví přednostně (`decideFortRebuilds`).
4. **Nestřelci ničí** (Martin 10. 12. 2026 – „podsekání, zapálení, rozebrání“): na každém dílu úseku jedno místo prolomení (místo zdi – `battleWalls`, `wallSpotSegment`), nejvýš 4 muži na místo – víc mužů prolamuje víc dílů najednou (Prolomení). Postup místa nejrychlejší z ničících postupů tabulky – prosekat, vypálit (otepi z hustého lesa či hromad klád vsi do 100 m, dál úměrně déle – `fuelDistanceM`), odkopat (= rozebrání: podkopat a vyvrátit kůly), u roštové a komorové podkopat; s valem a vodním příkopem napřed zasypat jako dnes (`assaultSteps` – S valem); žebřík a přelezení nic neničí – nepoužijí je. Volba hráče (`GroupAssault`) platí, nabízí-li ji místo (Postup volí hráč). Kdo místo nemá, stojí u úseku a nastoupí za padlého; bojuje jen s tím, kdo na něj nebo na prolamující zaútočí. Prolamují dál, i když má opevnění jinde otvor.
5. **Brána**: místo vrat (`spot: 'gate'`; u klešťové brány vrata na konci uličky, `pincerGate.maxMen`) – prosekat nebo vypálit podle tabulky (brána plotu a závora valu hned); vypálená brána zapálí věž (`gatesBurned` – beze změny). Brána padne s hotovým průlomem vrat.
6. **Střelci jen ostřelují lidi na hradbě** (Martin 10. 12. 2026): neprolamují a dovnitř nejdou; dojdou do dostřelu úseku či brány (`WAR.combat.bowMaxM` od nejbližšího místa cíle, venku) a tam stojí; střílí na obránce na hradbě a na ty, kdo napadnou prolamující – dnešní volba cíle a střelba (`aim.ts`). Kdy vystřelí (mez, šetření šípů, toulec) a jak se pohnou, přijde s plánem `2026-12-10-archery.md` (`archery.md` – Pohyb, Kdy vystřelí); tento plán pravidla střelby nemění. U ohrady a modly kryjí nosiče ohně stejně.
7. **Konec**: stavba padla → skupina z boje odejde (jako by ji rozkaz vyvedl – `leaveFights`), stojí, kde stojí její muži, a čeká na další rozkaz (Martin 10. 12. 2026 – „o pohybu lukostřelce rozhoduje jeho velitel“; platí pro celou skupinu – sama nikam nejde). Boj bez dalších skupin skončí ústupem (`withdrawn`) – ves dostane ztráty (`raid-result`) a průlomy (`fortification-breach`) jako dnes. Dokud cíl stojí, boj nekončí vítězstvím útočníka (`attackers`) – utečou-li obránci, muži prolamují dál. Prohrají-li útočníci, nebo skupinu hráč odvolá, jako dnes; rozdělaný průlom se do vsi nepíše (jako dnes – jen hotový).
8. **Ohrada** (Otázka 6): doškový přístřešek zapálí muž hned, jak k němu dojde (řádek 32; Martin 9. 12. 2026 – bez doby práce) – nestřelec do `WAR.burn.reachM` od přístřešku, živý, nezraněný, který zrovna nebojuje (`BattleGroup.lit` – takt). K ohradě jdou jen pěšky průchodem (brod, most, otevřená či prolomená brána, průlom); hradbu kvůli ní nepřelézají ani neprolamují. Za zavřenou hradbou „Ohrada je za hradbou.“ (napřed Útok na bránu nebo úsek), za vodou „Ke stavbě se nedá dojít.“; zavře-li se brána v boji (`shutInFort`), muži stojí před hradbou a útok skončí bez zapálení. Ohrada shoří celá i s pleteným plotem: následující den zmizí jako po pádu (`abandonment.ts`), voli a koně čekají bez ohrady (`looseOxen`, `looseHorses` – hotová ohrada s místem je přijme), stáda krav, ovcí a koz zůstanou (počty vsi), rozestavěné rozšíření a rádlo zmizí s ní; oheň přeskočí na obydlí jako z hořícího domu (`spreadFrom` nad obrysem ohrady – řádek 34). Dobytek odhání jen nájezd (beze změny).
9. **Modla a svatyně** (Otázka 7 – Martin 10. 12. 2026: „Podetnout“ – Úloha 10): muži modlu podetnou sekerou jako `prosekat plot` – 2 mužohodiny, nejvýš 4 muži (návrh Clauda); svatyně = její modla uprostřed okrsku, příkop zůstane. Zmizí jako po pádu (`sacredRuins` – padlá modla leží jako zbytek, ze svatyně příkop), štěstí přestanou dávat; znesvěcení (`desecrated`) se nepočítá – to je o tom, co zbourá vlastní rod.
10. **Kronika a upozornění** (`structure-destroyed`): „Nepřítel prolomil palisádu.“ / „… polský plot.“ / „… hradbu.“ (roštová, komorová), „Nepřítel prolomil bránu.“ / „Nepřítel vypálil bránu.“, „Nepřítel zapálil ohradu.“, „Nepřítel podťal modlu.“ / „… svatyni.“; upozornění vlastníka bez tečky (vzor `arson`). Přeskok na domy jako dnešní požár (kronika `fire` s `arson`). Zápis nájezdu (`raid`) beze změny.
11. **Kořist a zajatci** – žádná kořist (dřevěné stavby nic nedrží); boj končí ústupem, vzdaní obránci jako dnes při ústupu útočníka.
12. **Tažení, NPC a správce** – tažení (`CampaignState`) ani NPC velitel cíl stavby nemají; správce dřevěné stavby zvlášť nebrání (jen boj vsi); obrana mostu správcem (řádky 36–38) se na ně nevztahuje.

---

## Soubory

| Soubor                                                                                                                           | Odpovědnost                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `packages/game/src/domain/village/disasters/structure-fire.ts` (nový)                                                            | `destroyStructure`, `structureStands`, `sectionSegments` – ves a stavba            |
| `packages/game/src/domain/village/types/types-disasters.ts`, `types-chronicle.ts`, `core/inbox.ts`, `buildings/abandonment.ts`   | `StructureRef`, kronika a událost `structure-destroyed`, `removePen`, `fallSacred` |
| `packages/game/src/domain/war/battle-objective.ts` (nový), `battle.ts`, `raid.ts`                                                | cíl hloučku v boji – prolamování jen cíle, oheň ohrady, střelci, konec             |
| `packages/game/src/domain/war/structure-spots.ts` (nový)                                                                         | `structureSpotOf`, `structureRefusal` – kam jít a důvod u kurzoru                  |
| `packages/game/src/domain/war/journey-types.ts`                                                                                  | `StructureTarget`, `JourneyStructureFire`, `FightTarget`                           |
| `packages/game/src/domain/war/journey-structure.ts` (nový)                                                                       | `approachStructure`, `structureInBattle`, `objectiveOf`                            |
| `packages/game/src/domain/war/journey-fight.ts`, `journey-raid.ts`, `journey-alarm.ts`, `refuge-return.ts`, `journey-parties.ts` | zapojení cíle `structure` (krok, `raidHostOf`, ves napadená)                       |
| `packages/game/src/domain/war/journey-site.ts`, `seen.ts`                                                                        | okamžitá viditelnost a znalost mapy                                                |
| `packages/game/src/application/expedition.ts`, `journey-view.ts`, `expedition-view.ts`                                           | příkaz a důvody, pohled                                                            |
| `apps/web/lib/scene/journey-orders.ts`, `lib/expedition-input.ts`, `components/game/village-game/use-expedition-orders.ts`       | Útok na úsek, bránu, ohradu, modlu                                                 |
| `apps/web/lib/village-view-chronicle.ts`, `lib/village-notices.ts`                                                               | kronika a upozornění                                                               |
| `apps/web/lib/scene/structure-fire.ts` (nový), `lib/journey-wrecks.ts`, `lib/journey-scene-view.ts`                              | plameny ohrady a modly, cizí mapa                                                  |
| `apps/web/e2e/wooden-fire.spec.ts` (nový)                                                                                        | e2e (projekt `worker`)                                                             |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/groups.md` – nová sekce „Útok na dřevěné stavby – rozhodnutí plánu“ za „Útok na kostel – rozhodnutí plánu“ s Martinovou odpovědí z 10. 12. 2026 (doslovně); v „Doplnění při 31–35“ (Na co zatím) odkaz na ni
- Modify: `docs/design/fortifications.md` – Přechod hradby: odstavec „Útok na úsek a bránu“ (Martin 10. 12. 2026 – citát; nestřelci prolamují díly úseku postupy z tabulky, střelci ostřelují lidi na hradbě, po pádu muži stojí) – bez nových čísel
- Modify: `docs/design/disasters.md` – Požár (zapálená ohrada, přeskok na domy); `docs/design/oxen.md` – Ohrada s přístřeškem (shoří ve válce, voli a koně bez ohrady); `docs/design/happiness.md` – Dřevěná modla, Svatyně (až po odpovědi na Otázku 7)

- [x] **Step 1:** Do `groups.md` zapsat Rozhodnutí plánu 1–12 jako „návrh Clauda“ (body 2–7 s Martinovou odpovědí na Otázku 1) s odkazem na tento plán; Otázky 5–7 jako „čeká na Martina“ s doporučením (nebo s Martinovou odpovědí, přijde-li dřív – pak Rozhodnutí upravit).
- [x] **Step 2:** `fortifications.md`, `disasters.md`, `oxen.md`, `happiness.md` – jen věty, které plynou z Rozhodnutí (bez nových čísel).
- [x] **Step 3:** `npx prettier --write docs/design/groups.md docs/design/fortifications.md docs/design/disasters.md docs/design/oxen.md docs/design/happiness.md && npm run check:docs` – bez chyb.
- [x] **Step 4:** Commit `docs(design): útok na dřevěné stavby – rozhodnutí plánu`.

**Hotovo** (10. 12. 2026): Rozhodnutí plánu 1–12 a Otázky 5–7 jsou v `docs/design/groups.md` (Útok na dřevěné stavby – rozhodnutí plánu; Otázky 5 a 6 jako návrh Clauda s doporučením, Otázka 7 rozhodnutá Martinem – „Podetnout“); věty z Rozhodnutí v `fortifications.md` (Útok na úsek a bránu), `disasters.md`, `oxen.md`, `happiness.md`. Odchylka: bod 9 Rozhodnutí v `groups.md` už počítá s podetnutím (sekerou, 2 mužohodiny) místo vypálení a kronika „Nepřítel podťal modlu.“ podle Úlohy 10.

---

### Úloha 2: Ves – stavba zničená útokem

**Files:**

- Create: `packages/game/src/domain/village/disasters/structure-fire.ts`
- Modify: `village/types/types-disasters.ts` (`StructureRef`, re-export z `types/index.ts`), `village/types/types-chronicle.ts` (`structure-destroyed`), `village/core/inbox.ts` (`structure-destroyed` → `destroyStructure`), `village/buildings/abandonment.ts` (vytáhnout `removePen` a `fallSacred` z `abandonmentDay` – pád beze změny), `village/disasters/fire.ts` (jen export, je-li třeba – `spreadFrom`, `igniteDwelling` pro zasažené domy)
- Test: `village/disasters/__tests__/structure-fire.test.ts`, `village/core/__tests__/inbox.test.ts` (doručení)

**Interfaces:**

```ts
/** Stavba vsi, na kterou míří Útok (plán 2026-12-10-wooden-fire – Rozhodnutí 1). */
export type StructureRef =
  | { structure: 'section'; fortificationId: number; segment: number } // segment – první díl úseku (`fortSections`)
  | { structure: 'gate'; fortificationId: number; segment: number }
  | { structure: 'pen'; id: number }
  | { structure: 'idol' | 'shrine'; id: number };

/** Stojí stavba? `ok`; `gone` (nestojí, staví se); `breached` (úsek bez stojícího dílu, brána v prolomeném či zbořeném dílu); `rampart` (úsek jen val). */
export function structureStands(
  state: VillageState,
  day: number,
  ref: StructureRef,
): 'ok' | 'gone' | 'breached' | 'rampart';
/** Stojící díly úseku k prolomení – `fortSections` bez dílu s branou (obvod bez brány všechny) – Rozhodnutí 3. */
export function sectionSegments(state: VillageState, day: number, ref: StructureRef): number[];
/** Událost `structure-destroyed` na začátku dne `day`; idempotentní pro den a stavbu. Mutuje stav. */
export function destroyStructure(
  state: VillageState,
  day: number,
  ref: StructureRef,
  burned: boolean,
  seed: number,
): ChronicleEvent[];
```

Událost: `{ kind: 'structure-destroyed'; journeyId: string; ref: StructureRef; burned?: true }`; zápis kroniky `{ kind: 'structure-destroyed'; structure: WallKind | 'gate' | 'pen' | 'idol' | 'shrine'; id: number; burned?: true }` (druh hradby z `segmentWall` v den události). Úsek a brána: jen zápis kroniky – stav mění `fortification-breach` z konce boje (beze změny).

- [x] **Step 1: Testy** – `ohrada s voly a koňmi zmizí, zvířata jsou bez ohrady` (`looseOxen`, `looseHorses`, stáda beze změny); `rozestavěné rozšíření a rádlo zmizí s ohradou`; `oheň z ohrady přeskočí na dům do 6 m, na vzdálený ne` (seed, zasažené domy hoří týž den jako zapálené nepřítelem); `úsek a brána – jen kronika s druhem hradby a burned, stav hradby beze změny`; `dvakrát týž den = jednou`; `zbořená ohrada – nic`; `structureStands` po větvích (úsek jen val – `rampart`, úsek bez stojícího dílu – `breached`); `sectionSegments` – bez dílu s branou, obvod bez brány všechny, prolomené ne. Modla a svatyně až v Úloze 10.
- [x] **Step 2:** FAIL → **Step 3:** implementace (ohrada přes `removePen` – zvířata do `looseOxen` / `looseHorses`; úseky přes `fortSections` a `segmentWall`) → **Step 4:** PASS; `npm run test:slow` – zlatý otisk beze změny.
- [x] **Step 5:** `docs/code/village-disasters.md` (nová sekce „Stavba zničená útokem“), `docs/code/village-livestock.md` (ohrada shoří), commit `feat(game): ves – ohrada a hradba zničené útokem`.

**Hotovo – odchylky:** (11. 12. 2026) Typ se jmenuje `AttackedStructureRef` (ne `StructureRef` – to už je oprava staveb v `buildings/repair.ts`, explicitní export z `village/index.ts` by nový typ zastínil); další úlohy ho tak mají importovat. Zápis kroniky nese navíc volitelné `fortificationId` a `id` = první díl úseku (id opevnění samo by u dvou úseků téhož druhu splynulo). `destroyStructure` pro úsek a bránu je idempotentní přes `state.chronicle` a v jedné dávce schránky přes `mergeStructureDestroyed` (nový stav se nezavádí). `releaseAnimals` (`structure-use.ts`) a `fallSacred` / `removePen` (`abandonment.ts`) jsou exportované; `removePen` maže všechny stavby s `penId`, takže rádlo padlé chátrající ohrady už nezůstane sirotkem (dřív se mazalo jen rozšíření). Modla a svatyně v `destroyStructure` zatím nic (Úloha 10). Aby šel typecheck webu, přibyl v `village-view-chronicle.ts` text `structure-destroyed` podle Rozhodnutí 10 (zbytek webu – Úloha 7). `npm run test:slow` jen zlatý otisk vsi a simulace vsi (`village-golden-long`, `simulate-slow`) – beze změny.

---

### Úloha 3: Boj – cíl hloučku

**Files:**

- Create: `packages/game/src/domain/war/battle-objective.ts`
- Modify: `war/battle.ts` (`BattleGroup.objective?`, `BattleGroup.lit?`, `NewBattle.groups[].objective?` → `openBattle`; `fightStep` – útočník hloučku s cílem → `objectiveStep` hned po větvi `fireAt`, před `enterRefuge` a `attackerPlan`; `chooseSpot` dostane volitelné omezení míst `only?: ReadonlySet<string>` a bez `ladder`; `breachStepOf` – průlom cíle se kvůli otvoru jinde nevrací do boje; výsledek `attackers` jen bez nesplněného cíle; export typů, které `battle-objective.ts` potřebuje – `TickWorld`, `Spot`), `war/raid.ts` (skupiny boje – `objective` vedle `assault`, `battleAttackers` / `admitAttackers`)
- Test: `war/__tests__/battle-objective.test.ts`

**Interfaces:**

```ts
/** Cíl hloučku v boji u vsi (plán 2026-12-10-wooden-fire – Rozhodnutí 3–8). */
export type BattleObjective =
  | { kind: 'wall'; fortificationId: number; segments: number[] }
  | { kind: 'gate'; fortificationId: number; segment: number }
  | { kind: 'light'; pos: Pos };
/** Klíče míst prolomení cíle v tomto taktu (`Walls.spots` – místa zdi dílů, vrata brány), jen díly, které ještě stojí. */
export function objectiveSpots(walls: Walls, field: BattleField, o: BattleObjective): Set<string>;
/** Padl cíl? wall – každý díl cíle má hotový průlom nebo už nestojí; gate – vrata prolomená; light – `lit`. */
export function objectiveDone(
  b: BattleState,
  field: BattleField,
  walls: Walls,
  g: BattleGroup,
): boolean;
/**
 * Krok muže hloučku s cílem: nestřelec – místo prolomení cíle (`chooseSpot` s `only`), bez místa
 * čeká u úseku; u ohrady chůze jen průchodem k `pos` a zapálení (`lit`); střelec – místo
 * v dostřelu cíle venku, tam stojí a střílí (dnešní `aim.ts`).
 */
export function objectiveStep(f: Fighter, g: BattleGroup, w: TickWorld): void;
```

- [x] **Step 1: Testy** – `hlouček s cílem úseku prolamuje jen díly úseku – i když je brána otevřená`; `12 nestřelců, úsek 3 díly – tři místa po 4 mužích, 13. čeká u úseku a nastoupí za padlého`; `postup nejrychlejší z ničících – palisáda bez valu s lesem do 100 m oheň, bez otepí odkopat; volba hráče platí`; `žebřík ani přelezení nikdy`; `prolamující nepřestanou, když má opevnění otvor jinde`; `díl prolomený předem se nepočítá`; `brána – vrata, vypálená brána v breachesOf s gatesBurned`; `objectiveDone` po větvích; `střelec neprolamuje, stojí venku do bowMaxM od cíle a střílí na obránce na hradbě`; `ohrada – nestřelec dojde otevřenou branou a zapálí v taktu příchodu (lit), nebojující`; `ohrada za zavřenou hradbou – nepřeleze, stojí`; `obránci utekli – boj neskončí attackers, dokud cíl stojí`; `hlouček bez cíle v témže boji jako dnes` (dnešní testy boje zelené).
- [x] **Step 2:** FAIL → **Step 3:** implementace (jen det-math; nové chování jen pod `objective` – bez něj se boj nemění) → **Step 4:** PASS; `npm run test:slow`.
- [x] **Step 5:** `docs/code/war.md` (Prolomení v boji – Cíl hloučku), commit `feat(game): boj – hlouček s cílem stavby`.

**Hotovo – odchylky:** (11. 12. 2026) `objectiveStep(f, g, w, ctx)` nebere `TickWorld`, ale `ObjectiveWorld` (rozhraní v `battle-objective.ts`: `startBreach`, `walkTo`, `passTo`, `strike`; staví ho `battle.ts` – `objectiveWorld`), aby modul nezávisel na těle boje (žádný kruhový import); `TickWorld` ani `Spot` se tedy neexportují. Navíc: `approach(…, passOnly)` (ohrada – jen průchodem), `beginBreach` vytažené z `approach`, `aroundWalls` (obchůzka opevnění venku – bez ní muži s cílem na protější straně stáli kolmo u stěny nebo zašli otevřenou branou dovnitř), `CampaignGroup.objective` + `battleGroups` v `raid.ts` (Úloha 5 ho nastaví), `objectivePending` pro konec boje. Střelec (`canShoot`) jde k místu cíle, dokud nedosáhne na obránce na ochozu či na ně nemá šanci na svou mez (`aimsWell` – jako Útok); jinak stojí do `bowMaxM`. Střelci cílí jen na obránce s `onWall` (ne na ty se stanovištěm za plotem) a na ty, kdo napadli muže hloučku. Boj s cílem a otevřenou branou vyžaduje `openedGates` (jinak se brána zavře, `closeGates`) – test to nastavuje. Hlouček bez cíle je beze změny (celá složka `war` zelená).

---

### Úloha 4: Cíl Útoku a příkaz

**Files:**

- Create: `packages/game/src/domain/war/structure-spots.ts`
- Modify: `war/journey-types.ts` (`StructureTarget`, `FightTarget`), `application/expedition.ts` (`ExpeditionCommand` `attack` s cílem `{ villageId: string; structure: StructureRef }`, `verifyStructure` vedle `verifyBuilding`)
- Test: `war/__tests__/structure-spots.test.ts`, `application/__tests__/expedition-structure.test.ts`

**Interfaces:**

```ts
export interface StructureTarget {
  kind: 'structure';
  villageId: string;
  houseId: string;
  cell: GridCell;
  ref: StructureRef;
  /** Kam skupina jde (`structureSpotOf`) – boj začne, až tam hlouček stojí. */
  pos: Pos;
  /** Jméno vsi – kronika nájezdu (`villageTargetOf`). */
  name?: string;
}
/** Kam jít: úsek – venku u místa zdi stojícího dílu nejblíž vůdci, brána – před vraty, ohrada – přístřešek (první čtverec `penSquares`), modla – `position`; null – nestojí. */
export function structureSpotOf(
  village: VillageState,
  day: number,
  ref: StructureRef,
  from: Pos,
): Pos | null;
/** Důvod u kurzoru (Rozhodnutí 1, 3, 8) nebo null. */
export function structureRefusal(input: {
  stands: ReturnType<typeof structureStands>;
  reachable: boolean;
  shutIn: boolean;
}): string | null;
```

Texty: „Úsek už je prolomený.“, „Stavba nestojí.“, „Val se prolomit nedá.“, „Ohrada je za hradbou.“, „Ke stavbě se nedá dojít.“ (u roštové a komorové hradby „Tahle hradba se zničit nedá.“ jen, odpoví-li Martin na Otázku 5 ne).

- [x] **Step 1: Testy** – `structure-spots`: úsek (venku u nejbližšího stojícího dílu), brána, ohrada, modla; `structureRefusal` po větvích. Use-case: `Útok na úsek palisády cizí vsi – cíl s ref a pos`; `brána, ohrada`; `úsek jen valu – „Val se prolomit nedá.“`; `prolomený úsek – „Úsek už je prolomený.“`; `ohrada za zavřenou hradbou – „Ohrada je za hradbou.“`; `za řekou bez brodu – „Ke stavbě se nedá dojít.“`; `mír jen tlačítkem Útok jako ves` (`verifyRaid`); `vlastní ves nejde`.
- [x] **Step 2:** FAIL → **Step 3:** implementace (`verifyStructure` podle `verifyBuilding`: ves a rod `verifyRaid`, mřížka `gridOn`, dostupnost `houseReachable` od vůdce výběru, za hradbou `battleForts` jako `arrowRefusal`) → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (nová sekce „Útok skupiny na dřevěnou stavbu“ – Cíl a příkaz), commit `feat(game): útok na dřevěnou stavbu – cíl a příkaz`.

**Hotovo – odchylky:** (11. 12. 2026) `structureSpotOf` bere navíc `forts` (`battleForts` mapy vsi – tvar opevnění nejde z `VillageState` samotného) a `structureRefusal` navíc `structure` (druh stavby – text brány a modly); texty navíc „Brána už je prolomená.“, „Modla / Svatyně je za hradbou.“. „Tahle hradba se zničit nedá.“ se nepoužívá (Otázka 5 – návrh Clauda: roštová a komorová hradba se podkopává). `shutInWalls` (nová funkce v `structure-spots.ts`): za hradbou je stavba v obvodu opevnění bez jediného prolomeného, zbořeného či chybějícího dílu (brány jsou při útoku zavřené). Aby šel typecheck, `journey-parties.ts` čte `personId` jen u cíle `village`; krok výpravy se `structure` cílem (nájezd, dojití, předání boji) je Úloha 5.

---

### Úloha 5: Krok výpravy – boj s cílem a konec

**Files:**

- Create: `packages/game/src/domain/war/journey-structure.ts`
- Modify: `war/journey-types.ts` (`JourneyStructureFire`, `JourneyState.structureFires?`), `war/journey-fight.ts` (`fightTick` – cíl `structure` → `approachStructure`), `war/journey-raid.ts` (`raidHostOf` – hloučky stran se `StructureTarget` dostanou `objective` z `objectiveOf`; `raidStep` – `structureInBattle` po `raidTick` vedle `fireInBattle`; `finishRaid` – cíl stavby po boji zmizí; `villageTargetOf` přijme `StructureTarget`), `war/journey-alarm.ts` (`threatContext`, `journeyAlarmStep` – ves napadená), `war/refuge-return.ts` (`groupApproaching`), `war/journey-parties.ts` (`attackPeople`)
- Test: `war/__tests__/journey-structure.test.ts`

**Interfaces:**

```ts
export interface JourneyStructureFire {
  villageId: string;
  ref: StructureRef;
  /** Den výpravy, kdy stavba chytla (ves dostane `structure-destroyed` následující den). */
  litDay: number;
  /** Kde stavba stojí – pohled a scéna do konce dne po zapálení. */
  at: { cell: GridCell; pos: Pos };
}
/** Skupina s cílem stavby mimo boj: jde na `t.pos`, hlouček na místě otevře boj (`openRaidAt`) nebo se přidá (`joinRaid`). */
export function approachStructure(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void;
/** Cíl hloučku v boji ze stavu vsi dne výpravy (`ctx.world.villageAt`); null – stavba nestojí. */
export function objectiveOf(
  t: StructureTarget,
  village: VillageState,
  day: number,
): BattleObjective | null;
/** Po taktu boje: cíl padl → `structure-destroyed`, ohrada a modla do `structureFires`, skupina z boje (`leaveFights`) a útok skončí (`stopRest`). */
export function structureInBattle(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  ctx: TickContext,
  out: TickOut,
): void;
```

- [x] **Step 1: Testy** – `Útok na úsek otevře boj u vsi` (válka prvním útokem jednou, hloučky mají v boji cíl); `úsek padne → skupina odejde z boje a stojí, útok skončí; boj bez skupin skončí ústupem; ves dostane fortification-breach (díly, burned) a structure-destroyed jednou`; `druhá skupina s Útokem na ves v témže boji pokračuje`; `ohrada – lit → structureFires a structure-destroyed s burned`; `stavba zanikla dřív (díl prolomila jiná výprava, ohradu zbořili, ves zanikla) – útok skončí bez události`; `vcelku = po kouscích 1 / 7 / 40`; `starší bod a boj bez objective, Útok na dům, kostel a most beze změny`.
- [x] **Step 2:** FAIL → **Step 3:** implementace (`approachStructure` podle `approachBuilding` bez fáze `raided`; `structureInBattle` podle `fireInBattle`) → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Útok skupiny na dřevěnou stavbu – Krok), commit `feat(game): útok na dřevěnou stavbu – boj s cílem a konec`.

**Hotovo – odchylky:** (11. 12. 2026) Cíl hloučků nastavuje `approachStructure` (ne `raidHostOf`, který nezná stav vsi): hloučky skupiny nesou `objective` od přiblížení, `leaveFights` a `finishRaid` ho mažou (`battleGroups` ho dál kopíruje do boje). Modla a svatyně: `objectiveOf` vrací null (cíl přijde s Úlohou 10), útok na ně zatím hned skončí bez události. Ohrada: skupina jde na `StructureTarget.pos` (přístřešek – Úloha 4) a boj se otevře až tam, takže muž zapálí v prvním taktu boje, aniž by ves bojem procházel (sporné – viz zpráva). Zbylá místa větvení podle `attack.kind` ošetřena: `threatContext` (`journey-alarm.ts`), `groupApproaching` (`refuge-return.ts`), `attackPeople` (`journey-parties.ts`), `villageTargetOf`; `finishRaid` cíl stavby po boji nenechá. Žádný starý test se nezměnil.

---

### Úloha 6: Pohled a okamžitá viditelnost

**Files:**

- Modify: `war/journey-site.ts` (`JourneyWrecks.structures` – ohrada a modla hoří ze `structureFires` do dne po zapálení; `seenWithWrecks`), `war/seen.ts` (`SeenPen.burning?: true`, `SeenSacred.burning?: true`), `application/journey-view.ts` a `application/expedition-view.ts` (cíl `structure` v pohledu skupiny), návštěvníci vsi vlastníka (`expeditionVisitorsOn` – `wrecks`)
- Test: `war/__tests__/journey-structure.test.ts` (pohled), `war/__tests__/seen.test.ts`, `application/__tests__/journey-view.test.ts`

- [x] **Step 1: Testy** – `zapálená ohrada a modla hoří ve znalosti mapy výpravy hned`; `ves, která už ví, nic navíc` (ohrada zmizela); `úsek, který padl, vidí útočník jako průlom hned` – napřed ověřit, zda ho dnes nedává pohled boje (`warSceneBattleOf` – `breaches`) i po konci boje do doručení `fortification-breach`; chybí-li, `JourneyWrecks.breaches` z hotových průlomů boje výpravy do dne po konci boje; hostitel vidí cizí skupinu u své palisády a hořící ohradu.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/journey.md` (Okamžitá viditelnost, Pohled), commit `feat(game): pohled – hořící ohrada a prolomený úsek hned`.

**Hotovo – odchylky:** (11. 12. 2026) Prolomený úsek dnes útočník po konci boje neviděl (`raidViews` bere jen běžící boj, nájezd po `finishRaid` zmizí), proto nové `JourneyState.breaches` (`JourneyBreach` – z `fortification-breach` výsledku v `raidStep`, `rememberBreaches`) a `JourneyWrecks.breaches`; jádro `applyFortificationBreach` vytažené do `breachFortification` (raid-apply.ts) a použité na kopii opevnění ze znalosti. `JourneyWrecks.structures` (`{ ref, day }`) hoří pen i sacred (modla a svatyně se do `structureFires` zapíšou až v Úloze 10; test jen jednotkově). Web (`wrecksOf`, scéna) tyhle nové položky zatím nečte – Úloha 8.

---

### Úloha 7: Web – rozkazy, kurzor, kronika

**Files:**

- Modify: `apps/web/lib/scene/journey-orders.ts` (`structureAttackTarget(hit, ground, village, force)` – úsek opevnění `fortification-section` (celý úsek – `segment` = první díl úseku), brána `fortification-gate`, ohrada `pen`, modla a svatyně `sacred` (druh ze scény); `VILLAGE_KINDS` bez `fortification-section`, `fortification-gate` a `pen`; přednost má člověk, spřežení, vůz a obydlí jako u kostela – `BEFORE_CHURCH`), `lib/expedition-input.ts` (`parseAttack` – `structure`), `components/game/village-game/use-expedition-orders.ts` (zapojení vedle `buildingAttackTarget`), `lib/village-view-chronicle.ts` (`structure-destroyed` – Rozhodnutí 10), `lib/village-notices.ts` (upozornění „Nepřítel prolomil palisádu“ …)
- Test: `apps/web/lib/scene/__tests__/journey-orders.test.ts`, `lib/__tests__/expedition-input.test.ts`, `lib/__tests__/village-notices.test.ts`, test kroniky vedle `village-view-chronicle.ts`

- [x] **Step 1: Testy** – tlačítko Útok na úsek palisády v míru → cíl `{ villageId, structure: { structure: 'section', fortificationId, segment } }`; pravé tlačítko jen za války; brána, ohrada (modla a svatyně až Úloha 10 – do té doby Útok na ves); dvojklik na celé opevnění (`fortification`) zůstává Útokem na ves; humno zůstává Útokem na ves; člověk před palisádou má přednost; `parseAttack` ověří tvar; kronika a upozornění pro každý druh.
- [x] **Step 2:** FAIL → **Step 3:** implementace (chyba rozkazu u kurzoru – `showError` jako u domu a kostela) → **Step 4:** PASS; e2e se pouští v Úloze 9.
- [x] **Step 5:** `docs/code/web-ui.md` (Ovládání – Útok na dřevěnou stavbu), `docs/code/journey.md` (Web), commit `feat(web): útok na úsek hradby, bránu a ohradu`.

**Hotovo – odchylky:** (11. 12. 2026) Bez `segment` odchylky – `structureAttackTarget(hit, village, force)` bere jen `hit` (přednost člověka, spřežení, vozu a obydlí zajišťuje scéna, `hit` je jeden cíl, `BEFORE_CHURCH` tu netřeba). `VILLAGE_KINDS` bez `pen`, `fortification-section`, `fortification-gate`; starý test `villageAttackTarget` s `pen` upraven (ohrada už není Útok na ves). Zápis kroniky se do pohledu dostává přes nová pole `VillageView.chronicle[].destroyed` a `burned` (`village-view.ts`); `structureDestroyedText` je exportovaná. Modla a svatyně zůstávají Útokem na ves (Úloha 10).

---

### Úloha 8: Scéna – hořící ohrada

**Files:**

- Create: `apps/web/lib/scene/structure-fire.ts` (`structureFires` – `HeapFire[]` na přístřešku a po plotu ohrady (modla v Úloze 10) od zapálení do dne doručení; `structureFireKey`; vzor `house-fire.ts` a `church-fire.ts` – rozvrh podle herního dne)
- Modify: `apps/web/lib/journey-wrecks.ts` (`structures` – `withWrecks` ve vsi vlastníka), `lib/journey-scene-view.ts` (`seenVillageOf` – hořící ohrada na cizí mapě; klíč `seenSceneKey` s `~wood`), napojení plamenů v `LandscapeScene` vedle plamenů kostela
- Test: `apps/web/lib/scene/__tests__/structure-fire.test.ts`, `lib/__tests__/journey-wrecks.test.ts`, `lib/__tests__/journey-scene-view.test.ts`, `lib/scene/__tests__/army.test.ts` (hlouček s cílem úseku – prolamující s animací sekery či otepí jako dnes)

- [x] **Step 1: Testy** – plameny na přístřešku a plotu ohrady jen od zapálení do dne doručení, pak ohrada ze stavu vsi chybí; cizí mapa hořící ohrada; klíč se mění jen se změnou; prolamování úseku a stojící střelci kreslí scéna boje beze změny (`army.ts`).
- [x] **Step 2:** FAIL → **Step 3:** implementace (žádné nové modely; kreslit jen při změně, plameny v `animate()` v taktu `WATER_FPS`) → **Step 4:** PASS.
- [x] **Step 5:** `docs/code/scene-village.md` (Hořící ohrada), `docs/code/journey.md` (Scéna), commit `feat(web): hořící ohrada ve scéně`.

**Hotovo – odchylky:** (11. 12. 2026) `structureFires(pens)` bere hotové ohrady s rozmístěním (`BurningPen` – `PenLayout` z `VillageRenderer.builtPens()`), bez funkce výšky terénu (`lift` je nad terénem v místě ohně); nové `ScenePen.burning` (den zapálení). Prolomený úsek ve vsi vlastníka jde `withWrecks` → `breachFortification` (jádro: signatura zúžena na `Pick<Fortification, 'segments' | 'gates'>`) na kopii dílů a bran, scéna hradby ho kreslí beze změny; `army.ts` a jeho test beze změny (prolamování s animací a střelci už pokrývá dnešní test). Modla a svatyně se nekreslí (Úloha 10). Klíč `seenSceneKey`: `~wood` u hořící ohrady a u opevnění s prolomenými díly.

---

### Úloha 9: e2e

**Files:**

- Create: `apps/web/e2e/wooden-fire.spec.ts` (projekt `worker` v `playwright.config.ts`; vzor `church-attack.spec.ts`, `house-plunder.spec.ts`, palisáda zápisem jako `fortification.spec.ts`)

- [x] **Step 1:** Test 1 – ves B s hotovou palisádou zápisem (úsek o 2 dílech), bez mužů doma; hráč A (rody ve válce zápisem) dá skupině Útok na úsek → boj, muži prolamují oba díly (scéna boje), úsek padne, skupina stojí; ves B další herní den: kronika „Nepřítel prolomil palisádu.“, průlom na obou dílech. Snímek do `E2E_SHOTS_DIR`.
- [x] **Step 2:** Test 2 – ohrada s voly v B bez hradby: Útok na ohradu → muž ji zapálí hned, plameny ve scéně A (háček plamenů); B: kronika „Nepřítel zapálil ohradu.“, voli bez ohrady (panel vsi).
- [x] **Step 3:** Jen svůj spec sériově (Zásady pro agenty) – PASS dvakrát po sobě.
- [x] **Step 4:** `docs/code/web-ui.md` (e2e), commit `test(web): e2e útoku na úsek palisády a ohradu`. Kurzor na valu, muž navíc za padlého a vcelku = po kouscích hlídají unit testy (Úlohy 3–5).

**Hotovo – odchylky:** (11. 12. 2026) Spec má navíc Test 3 – modla (Úloha 10): muži ji podetnou, ve scéně A leží zbytek hned, kronika vsi B „podťal“, žádný oheň. Ves B v Testu 1 je bez dospělých mužů kromě vojvody a vojvoda je raněný – muž rodu brání v každém věku a jeho boj s vojvodou A je los (v jednom běhu vojvodu A zajal a skupina odešla domů). Práce v boji je v e2e ≈ 200× pomalejší, proto stojící díly úseku jsou „na dožití“ (stav ≈ 0,03). Vůl v ohradě je vycvičený nedávno (starý by po ztrátě ohrady hned šel na maso). Události `structure-destroyed` a `fortification-breach` posouvá spec na poslední den, do kterého ves B smí (jako `house-plunder.spec.ts`); upozornění v rohu se proto v e2e neukáže – text hlídá `structureDestroyedText` a unit testy. Háček `foreignVillage` nese navíc díly s průlomem, ohrady s ohněm, modly a jejich zbytky; nový háček `targetAt`. Prošlo dvakrát po sobě (3 z 3).

---

### Úloha 10: Modla a svatyně

Martin 10. 12. 2026 (Otázka 7): „Podetnout“ – muži modlu podetnou sekerou, nevypalují. Postup jako `prosekat plot` (`FORTIFICATIONS.assault.manHours.cutFence` – **2 mužohodiny**, ověřeno; nejvýš `assault.maxMen` = 4 muži); u svatyně jen modla uprostřed, příkop zůstane; žádné otepi ani hoření, žádné plameny ve scéně (scéna boje sekání kreslí); kronika „Nepřítel podťal modlu.“ / „… svatyni.“; štěstí zmizí přes `fallSacred`, bez `desecrated`.

**Files:**

- Modify: `village/disasters/structure-fire.ts` (`destroyStructure` – modla a svatyně přes `fallSacred`, bez `desecrated`), `war/battle-objective.ts` (`BattleObjective` `{ kind: 'chop'; id; structure; pos }` – podetnutí jako `BattleBreach` s `fort: -1`, `method: 'cut'`, práce `cutFence`, nejvýš 4 muži, `advanceBreach`), `war/battle.ts` (`ObjectiveWorld.chop`), `war/journey-structure.ts` (`objectiveOf`), pohled útočníka hned (`JourneyState.felled`, `JourneyWrecks.felled`, `seenWithWrecks` – padlá modla jako zbytek, jako průlom), `apps/web/lib/scene/journey-orders.ts` (`sacred` – cíl stavby), `lib/expedition-input.ts` (`parseAttack`)
- Test: `structure-fire.test.ts`, `battle-objective.test.ts`, `journey-structure.test.ts`, `journey-orders.test.ts`, `expedition-input.test.ts`

- [x] **Step 1: Testy** – `modla a svatyně zmizí jako po pádu` (`sacredRuins`, bez `desecrated`, štěstí přestane); `modla padne po 2 mužohodinách sekání` (nejvýš 4 muži, žádné otepi); Útok na modlu a svatyni ve scéně a ve vstupu.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `npm run test:slow` (zlatý otisk beze změny); e2e Test 3 dělá Úloha 9.
- [x] **Step 5:** `docs/design/happiness.md` (Dřevěná modla, Svatyně – podetnutá ve válce), `docs/code/village-disasters.md`, `docs/code/war.md`, `docs/code/journey.md`, `docs/code/web-ui.md`, commit `feat(game): útok na modlu a svatyni`.

**Hotovo – odchylky:** (11. 12. 2026) Mužohodiny: plán měl pravdu, `FORTIFICATIONS.assault.manHours.cutFence` = 2 (nové číslo žádné), nejvýš `assault.maxMen` = 4. Podetnutí jde stejnou cestou jako prolomení dílu (`BattleBreach`, `breachWorkStep`, `advanceBreach`), jen s `fort: -1`, `spot: 'sacred'`, klíčem `sacred:<id>` (`chopSacred` v `battle.ts`, `ObjectiveWorld.chop`); `BreachSpot` má třetí hodnotu `sacred`. `BattleObjective` `chop` nese `id`, `structure`, `pos`. Pohled útočníka: nové `JourneyState.felled` (`JourneyFelled`) a `JourneyWrecks.felled` – podetnutá modla leží hned jako zbytek (`seenWithWrecks` ji nahradí `sacredRuin`, `withWrecks` ve scéně vsi přidá zbytek), ne jako oheň; `structureFires` modlu nezapisuje. Zrušeno `SeenSacred.burning` a větev modly v `seenWithWrecks` (modla nehoří; starší test o hořící modle upraven). Web: `pickVillageTarget` doplňuje k `sacred` volitelné `type` (modla × svatyně – jinak by scéna druh neznala), `structureAttackTarget` bez `type` vrací null; starý test „modla není cíl stavby“ upraven. `happiness.md` a `groups.md` už podetnutí obsahovaly, beze změny. Testy se ve vitestu napoprvé zelené (implementace předcházela spuštění). e2e Test 3 – Úloha 9.

---

## Co se oproti dnešku změní

- **Klik Útoku na úsek hradby, bránu, ohradu, modlu či svatyni** je Útok na stavbu (dnes Útok na ves): boj u vsi, nestřelci stavbu ničí (úsek a brána postupy z tabulky Přechodu hradby, ohradu zapálí hned), střelci ostřelují lidi na hradbě; po pádu skupina stojí a čeká na rozkaz.
- **Ves ztratí** díly úseku jako průlom (vypálené jako ohořelý průlom – přestaví je přednostně), bránu (vypálenou i s věží), ohradu (voli a koně čekají bez ohrady; oheň přeskočí na blízké domy), modlu či svatyni (štěstí, které dávaly).
- **Kronika a upozornění** „Nepřítel prolomil palisádu“, „Nepřítel zapálil ohradu“ a další.
- **Úsek valu bez hradby** – kurzor „Val se prolomit nedá.“.
- **Beze změny:** Útok na ves, dům, kostel a most; prolomení v boji nájezdu (nejrychlejší průchod, žebříky); dvojklik na celé opevnění; náhodný požár; humno, plot hřbitova a molo; NPC velitel, tažení a správce; pravidla střelby (přijdou s plánem archery).

## Otázky pro Martina

Plán počítá s doporučením (návrh Clauda), dokud Martin neodpoví.

1. ~~**Musí útočníci napřed vyhrát nájezd na ves?**~~ – **Martin 10. 12. 2026:** „Když dá hráč útok na palisádu, tak to znamená jen útok na určitý úsek. A pak to je tak, že nestřelci se snaží palisádu různými způsoby (podsekání, zapálení, rozebrání) zničit a střelci jen ostřelují lidi na palisádě“ → Rozhodnutí 2–7.
2. ~~**Kde vezmou slámu, seno nebo otepi?**~~ – odpadá: platí dnešní tabulka Přechodu hradby – otepi z hustého lesa nebo hromad klád vsi do 100 m, dál úměrně déle (Martin 10. 12. 2026 k Otázce 1).
3. ~~**Jak dlouho to trvá?**~~ – odpadá: platí dnešní tabulka – vypálit palisádu otepi 16 mužohodin + 8 h hoření, prosekat 96, odkopat 80 (Martin 10. 12. 2026 k Otázce 1).
4. ~~**Kolik palisády shoří?**~~ – odpadá: úsek, na který hráč klikl (Martin 10. 12. 2026: „útok na určitý úsek“) – padne, až má každý jeho díl průlom (Rozhodnutí 3).
5. **Roštová a komorová hradba – dá se její úsek zničit?** (návrh Clauda podle doporučení – Martinovi oznámeno 10. 12. 2026) Hráč dá Útok na úsek roštové hradby. Hoří jen její brána; tabulka pro zeď nabízí jen podkop – 480 mužohodin na místo (se 4 muži 5 dní, komorová 7,5 dne), žebřík nic nezničí. Doporučení (návrh Clauda): ano, podkopem podle tabulky – stejné pravidlo jako u palisády, jen pomalejší; úsek valu bez hradby nejde („Val se prolomit nedá.“), humno ne, plot hřbitova a molo, až je útočník na cizí mapě uvidí.
6. **Ohrada s voly – co se stane?** (návrh Clauda podle doporučení – Martinovi oznámeno 10. 12. 2026) Přístřešek s doškovou střechou muž zapálí hned (řádek 32). Doporučení (návrh Clauda): shoří celá i s pleteným plotem; voli a koně utečou do vsi a čekají bez ohrady, dokud je nepřijme jiná ohrada (jako voli osadníků); oheň je nezabije. Ohradu za vodou nebo za zavřenou hradbou zápalnými šípy nezapalují (střelci jen ostřelují lidi) – muži k ní musí dojít, takže hráč napřed dá Útok na bránu nebo úsek.
7. ~~**Modla a svatyně – jak je muži zničí?**~~ – rozhodnuto 10. 12. 2026 (Martin: „Podetnout“): sekerou, 2 mužohodiny jako prosekat plot (návrh Clauda); u svatyně jen modlu, příkop zůstane; štěstí, které dávala, zmizí, znesvěcení se nepočítá.
