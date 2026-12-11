# Slib míru, posli a odtržení – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nahradit prozatímní „útok na vlastní rod = boj bez války“ (`groups.md` – Doplnění při Úloze A3) třemi pravidly, která Martin rozhodl 6. 12. 2026 (`groups.md` – Rozhodnutí 16–19; `vassalage.md` – Slib míru mezi vazaly téhož pána; plán skupin – Task B13): (1) **slib míru** – vazal, který napadne jiného vazala téhož pána, ho poruší, pán dostane upozornění s volbou (vypovědět útočníkovi / napadenému / nic), NPC pán vypoví útočníkovi; (2) **napadený zvenku** pošle posly – svým vazalům svolání, svému pánovi žádost o pomoc, NPC přijde vždy, hráč dostane výzvu; (3) **rod uvnitř jako vazalství** – vojvodové vsí rodu jsou vůči hlavě rodu jako vazalové (slib míru platí), napadne-li hlava rodu svého vojvodu, napadený se se svou vsí odtrhne jako samostatný rod a je mezi nimi válka.

**Architecture:** Jedno místo rozhoduje o druhu útoku – doručení `deliverFightOutbox` (`application/fight-delivery.ts`) dnes pro každý zápis `attacks` zavolá `startWarByAttack` a útok na vlastní rod přeskočí. Nový krok `classifyAttack` (čistá doména, `domain/vassalage/peace-pledge.ts`) z rodů a vsí útočníka a napadeného určí případ `outside` (cizí strom), `fellows` (společný pán – slib míru) nebo `inside` (týž rod – hlava rodu × vojvoda cizí vsi rodu; vlastní ves hráčova muže zůstává boj bez války). Případ pak řeší use-casy: `pledgeBroken` (dialog `pledge` pánovi, NPC pán vypoví hned), `callForHelp` (svolání vazalům přes `summonVassals` a dialog `help` pánovi, oboje posel B15) a `breakAway` (nový NPC rod jako u povýšení vesničana, správa `kind: 'npc'`, válka). Dialogy jsou řádky tabulky `dialog` (druh je text), upozornění řádky `player_notice` (druh je text) – **bez migrace DB**.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Drizzle/PostgreSQL (bez migrace DB – viz Rozhodnutí plánu 9), Playwright (projekt `worker`).

**Spec:** `docs/design/groups.md` – Rozhodnutí Martina 15–19 a „Doplnění při Úloze A3“; `docs/design/vassalage.md` – Slib míru mezi vazaly téhož pána, Neformální výpověď, Konec vazalství; `docs/design/seniorate.md` – Hráčův muž a vlastní ves (vojvoda vsi rodu je NPC, hráč řídí jen vlastní ves); `docs/design/war.md` (Začátek války – přepadení prvním útokem). Mapa kódu: `docs/code/vassalage.md` (Vypovězení, Spory a rozsudek pána, Povýšení vesničana a NPC rod), `docs/code/war.md` (Svolání), `docs/code/journey.md` (Boj skupin, Posel), `docs/code/world.md` (adresář rodů), `docs/code/web-ui.md`. Vzor: `docs/superpowers/plans/2026-12-10-wooden-fire.md`.

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita, akce nese `villageId`.
- **Determinismus:** doručení boje (`deliverFightOutbox`) je idempotentní (pád workeru mezi událostmi a smazáním schránky doručí totéž znovu) – dialog a upozornění mají jedinečný klíč (`openOnce`, `post` s `ref`), válka `startWarByAttack` běžící válku nezdvojí, odtržení se druhým voláním nezopakuje (nový rod se hledá podle klíče ve správě, viz Úloha 5). Boj samotný (takty, ztráty) se nemění.
- **Nové části stavu jsou volitelné:** `CampaignAttack.defenderVillageId?`, `DialogKind` `'pledge'` a `'help'`, druhy upozornění `pledge-broken`, `pledge-decided`, `help-asked`, `breakaway`, `StewardKind` `'breakaway'`, `VillageMail.body` druh `help`. Chybí = dnešní chování.
- **Žádné nové číslo pravidla** – lhůty a počty z `VASSALAGE` (`verdictAfterMs`, domluvený počet mužů svolání); nové číslo jen s odkazem na `docs/design/` a značkou „návrh Clauda“.
- **Nepřidávat pravidla navíc** (paměť „Nepřidávat pravidla navíc“): žádný trest útočníkovi navíc (jen výpověď, jak řekl Martin), žádné automatické ukončení války výpovědí, žádné nové druhy dohod.
- Útok na vlastní ves hráčova muže (jeho vlastní lidé) zůstává boj bez války – Martin 6. 12. 2026 se ptá jen na vojvodu jiné vsi rodu.
- Rozhraní jako 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v dialogu (výjimka: dialogy jako Svolání už slova mají); odpověď dialogu = tlačítka.
- Migrace DB: žádná (dialogy a upozornění mají druh jako text, správa `kind` je text, stav vsí a výprav je JSON). Kdyby úloha zjistila opak – jen vygenerovat (`npm run db:generate`) a ohlásit, nespouštět.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úlohy 2, 3, 5 i `npm run test:slow` (zlatý otisk vsi se změnit nesmí); Úlohy 2–5 i `npm run test:db`, web a e2e i e2e svého specu. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Review Focus

1. **Jen správný případ** – útok cizího rodu mimo strom, útok vazala na vazala téhož pána a útok hlavy rodu na vojvodu jiné vsi rodu se rozliší přesně; útok na vlastní ves hráčova muže a na cizí rod bez společného pána se chovají jako dnes – testy v Úloze 1.
2. **Jednou** – dialog pánovi, posli i odtržení vzniknou jednou na dvojici (útočník, napadený) a válku, i když doručení proběhne po pádu workeru dvakrát nebo se útok ve stejném dni opakuje – testy v Úlohách 2–5.
3. **Výpověď platí hned a nic víc** – po výpovědi útočníkovi (nebo napadenému) trvají ostatní dohody obou stran, válka mezi nimi běží dál, pán ji může skončit podrobením (dnešní válečná výzva); nic se nevynucuje – test v Úloze 2.
4. **NPC jednají sami** – NPC pán vypoví útočníkovi bez dialogu, NPC pán a NPC vazalé na žádost o pomoc a svolání přijdou vždy (`answerNpcSummons` vzor) – testy v Úlohách 2–4.
5. **Odtržení je úplné** – po odtržení je ves napadeného vojvody ve scéně, adresáři rodů, ve válce i v právech cizí rod (hráč v ní nestaví, nevidí cizí tajné údaje), dřívější záznamy se nerozbijí; vlastní ves hráčova muže se neodtrhne nikdy – testy v Úloze 5.
6. **Beze změny** – boj skupin (takty, ztráty, kořist), Svolání pánem ve válce, roční Odvody, Spory a rozsudek, povýšení vesničana, vypovězení hráčem – testy se zlatými čísly beze změny.

---

## Rozhodnutí plánu (návrh Clauda)

Body 16–19 rozhodl Martin 6. 12. 2026 („Ano, platí“, „Ano“ – návrh Clauda). Ostatní jsou volby, které Martin nerozhodl, nebo technika. Úloha 1 je zapíše do `groups.md` („Doplnění při Úloze B13“) jako „návrh Clauda“; Otázky pro Martina jsou na konci plánu.

1. **Kdo je kdo.** Útok je záznam `attacks` boje skupiny (`journey-fight.ts` – dva zápisy: přidání k boji a nový boj; `journey-raid.ts` – nájezd na ves). Útočník = rod výpravy (`attackerHouseId`), napadený = `defenderHouseId`. Případ určuje `classifyAttack`: **`inside`** – `defenderHouseId === attackerHouseId`, napadená ves (`defenderVillageId`) není ves, kde je vojvodou hráčův muž (`house.lord` hlavy rodu), a vojvoda napadené vsi je někdo jiný než hlava (vojvoda cizí vsi rodu je NPC – seniorate.md – Hráčův muž a vlastní ves); **`fellows`** – rody se liší a mají společného pána (`commonLord` z živých vazalství – dnes soukromá funkce `judgment.ts`, Úloha 1 ji přesune do domény a použije i tam); **`outside`** – jinak. Vlastní ves hráčova muže a lidé bez vsi zůstávají boj bez války (dnešní chování).
2. **Hrana „hlava rodu – vojvoda vsi rodu“** (Martin 6. 12. 2026, bod 19: „funguje jako vazalství“) se **nezapisuje** do tabulky `vassalage` (ta je mezi rody, vojvoda vsi rodu rod nemá). Odvodí se: hlava rodu je „pán“, každý jiný vojvoda vsi rodu „vazal“ – stejný dialog `pledge`, ale volby jsou jiné (rozhoduje hlava rodu: nic / odtrhnout – viz bod 7). Pozor: vojvoda vsi rodu je NPC, takže se za něj nic nerozhoduje u dialogu – jen se spustí odtržení.
3. **Slib míru – dialog `pledge`.** Pánovi (nejbližšímu společnému pánu `commonLord`; společných pánů je víc – dostane ho jen nejbližší, stejně jako `judgment`) vznikne dialog `pledge` (`openOnce` s klíčem `pledge:<válka>:<den>` – jedna otázka na válku) s volbami **vypovědět útočníkovi**, **vypovědět napadenému**, **nic**. Upozornění `pledge-broken` (veřejné údaje – jména rodů). Odpověď volá existující formální vypovězení (`renounceVassalage`) – **Úloha 2 z něj vytáhne jádro `endAgreement`** (bez kontroly hráče a bez vzkazu), aby ho mohl volat i NPC pán. Po výpovědi: obě strany dostanou `pledge-decided`, válka mezi nimi **běží dál** (Martin 6. 12. 2026: pán ji pak „nějakým způsobem znovu vymůže“ – podrobením válkou, dnešní `war-demand.ts`).
4. **NPC pán** (rod `kind: 'npc'`, nebo pán, který ve válce nehraje – Otázka 1) **vypoví útočníkovi hned při doručení** (bez dialogu). NPC rod je dnes jen vazal (povýšení vesničana – `ennoble.ts`), pána z něj dělá až tento plán nepřímo, takže tahle větev je v praxi vzácná; test ji ověří ručně založeným NPC pánem.
5. **Posli = záměr `messenger` B15.** Zpráva je událost schránky cílové vsi (`VillageMail`), posel nese `sendMessenger` (`application/messengers.ts`): `nobody` / `unreachable` → zpráva přijde po dnech cesty jako dnes. Nový druh zprávy `help` (žádost o pomoc pánovi) a svolání vazalům, které už `summonVassals` posílá poslem (`carry`, B9). Napadený posla **posílá hra sama** (Martin 6. 12. 2026, bod 18: „pošle posly“ – hráč může být offline), ne na jeho příkaz.
6. **Svolání vazalům napadeného** = `summonVassals` po pyramidě s domluveným počtem mužů (`men` bez klíče), cílová ves = napadená ves. Dnes smí svolat jen hráč pána ve válce (`warFor`); Úloha 3 ho zobecní o volající rod `callerHouseId` (hra za napadeného) – vazal vazalů dostane svolání od pána, který ho drží (`forDialog`), jako dnes. NPC vazal přijde vždy (`answerNpcSummons`), hráč dostane dialog `summons` jako u svolání pánem.
7. **Žádost o pomoc pánovi – dialog `help`.** Pán napadeného (jeden stupeň) dostane dialog `help` (klíč `help:<válka>:<pán>`) s volbami **pošlu muže** (počet jako u Svolání – `answerSummons` vzor, nejvýš muži, kteří můžou) a **nepošlu**. NPC pán pošle vždy všechny, kdo můžou (`answerNpcSummons` – `ridersWithEscort` vzor, výpravu vede `npcLead`). Hráč, který nepošle, nic neporušil (vassalage.md – Pomoc a ochrana jsou na žádost); neplnění se nezapisuje.
8. **Odtržení** (bod 19) – napadne-li hlava rodu vojvodu **jiné vsi rodu**: `breakAway` založí nový NPC rod (`houses.create({ kind: 'npc', playerId: null })` jako `ennobleVillager`), ves napadeného vojvody přejde pod správu `kind: 'breakaway'` (nová hodnota `StewardKind`; správa `stewardships` s držitelem = rod hráče kvůli účtu vlastníka sídla – Otázka 2), nový rod je vojvodou té vsi a mezi ním a rodem hráče vznikne válka (`startWarByAttack`). Ostatní vsi rodu zůstávají. Hráč v odtržené vsi nestaví a nic neřídí (práva `rights.ts` – druh `breakaway` jen dívat se); ves bojuje a žije jako NPC ves (správce NPC). Hlava rodu ji smí znovu podrobit válkou – dnešní mechanika vynuceného vazalství (`war-demand.ts`) vytvoří vazalství `origin: 'war'`, odtržení tím nezaniká, jen je ves vazalem (Martin 6. 12. 2026: pán „znovu vymůže“).
9. **Migrace DB:** žádná – nový rod je řádek `house` (`kind: 'npc'`), správa řádek `stewardship` (druh je text), dialogy a upozornění mají druh jako text. Vazalství NPC rodů povýšených vesničanů žijících v odtržené vsi se přepíše na nového pána přes **nový port `VassalageRepository.reassignLord`** (jen adaptér Drizzle, bez změny schématu) – Otázka 3.
10. **Jazyk dialogů a upozornění** (ve hře, bez interních termínů): „Bořivoj napadl Ctibora, vašeho vazala, a porušil slib míru“ – tlačítka „Vypovědět Bořivojovi“, „Vypovědět Ctiborovi“, „Nechat být“; „Ctibor prosí o pomoc proti Bořivojovi“ – „Pošlu muže“, „Nepošlu“; kronika „Vojvoda Svatoslav se odtrhl a založil vlastní rod“.

---

### Úloha 1: Druh útoku – doména, doručení a dokumenty

**Files:**

- Create: `packages/game/src/domain/vassalage/peace-pledge.ts` (`AttackCase` `'outside' | 'fellows' | 'inside' | 'own'`, `classifyAttack({ attackerHouseId, defenderHouseId, defenderVillageLordIsHead, commonLordId })` – čistá funkce, bez I/O), `packages/game/src/domain/vassalage/__tests__/peace-pledge.test.ts`
- Modify: `domain/war/campaign-types.ts` (`CampaignAttack.defenderVillageId?` – volitelné), `domain/war/journey-fight.ts` (oba zápisy `attacks.push` – ves cíle `t.villageId`), `domain/war/journey-raid.ts` (zápis v nájezdu – ves cíle), `application/fight-delivery.ts` (`deliverFightOutbox` – místo `if (attack.defenderHouseId === attackerHouseId) continue` volá `routeAttack`), nový `application/attack-case.ts` (`attackCaseOf(deps, attack, attackerHouseId)` – načte vazalství rodů a vojvodu napadené vsi, vrátí `AttackCase` a data pro další úlohy), `application/judgment.ts` (`commonLord` přesunout do `domain/vassalage` – čistá nad seznamem pánů, `judgment.ts` ho použije)
- Modify docs: `docs/design/groups.md` (Doplnění při Úloze B13 – Rozhodnutí plánu 1–10, body 16–19 zůstávají beze změny), `docs/design/vassalage.md` (Slib míru – dialog a NPC pán), `docs/code/war.md`, `docs/code/vassalage.md`
- Test: `__tests__/peace-pledge.test.ts`, `application/__tests__/attack-case.test.ts`, `application/__tests__/fight-delivery.test.ts`

- [x] **Step 1: Testy** – `classifyAttack`: cizí rody bez společného pána `outside`; dvě rody s jedním pánem `fellows` (obě strany, i s víc společnými pány); týž rod a vojvoda jiné vsi `inside`; týž rod a vlastní ves hráčova muže `own` (boj bez války); NPC rod ve stromu. `attackCaseOf` v paměti: vazalství v `vassalages.activeOf`, vojvoda vsi z `villages.find` (`currentLord`). `fight-delivery.test.ts`: případ `own` válku nezačne (dnešní test), `outside` válku začne beze změny, `fellows` i `inside` válku začnou (zatím bez dialogu – další úlohy).
- [x] **Step 2:** FAIL → **Step 3:** implementace (`routeAttack` v `deliverFightOutbox` zatím jen válku `startWarByAttack` pro `outside` a `fellows`; `inside` jen zapíše fakt pro Úlohu 5) → **Step 4:** PASS; `npm run test`, `check:docs`.
- [x] **Step 5:** zapsat docs (viz Files), commit `feat(game): druh útoku – slib míru a odtržení (základ)`.

**Hotovo – odchylky:** (11. 12. 2026) `inside` zatím válku nezačne (jako `own` – zadání: chování dnešní hry beze změny; plán v Kroku 1 psal opak, válku `inside` přidá Úloha 5). `commonLord` je v doméně čistá nad seznamy vazalství (`commonLord(edgesA, edgesB, a, b)`), `judgment.ts` volá `lordOf` nad portem. `attackCaseOf` bere porty z `deps.war` (`houses`, `vassalages`, `villages`), proto `FightDeliveryDeps` nedostal nové pole. Zápis `defenderVillageId` i v `journey-bridge.ts` (sekání mostu). Implementace vznikla před testy, takže „FAIL“ z Kroku 2 nebyl pozorován.

### Úloha 2: Slib míru – dialog pánovi, výpověď a NPC pán

**Files:**

- Create: `packages/game/src/application/pledge.ts` (`pledgeBroken(deps, { attackerId, defenderId, lordId, warId, today })` – `openOnce` dialog `pledge`, upozornění `pledge-broken`, NPC pán `endAgreement` útočníkovi hned; `answerPledge(deps, { playerId, dialogId, verdict: 'attacker' | 'defender' | 'none', today })` – jen pán dialogu, podmíněná odpověď `dialogs.answer`, výpověď přes `endAgreement`, `pledge-decided` oběma stranám + kronika obou rodů)
- Modify: `application/renounce.ts` (jádro `endAgreement(deps, { vassalageId, reason: 'pledge-broken', at, day })` vytažené z `renounceVassalage` – konec dohody, upozornění stromu, kroniky, háček `runVassalageEnded`, správa a dialogy zmizí; `renounceVassalage` ho volá, chování beze změny), `application/dialogs.ts` (`DialogKind` + `'pledge'`), `application/notices.ts` (`pledge-broken`, `pledge-decided`), `application/fight-delivery.ts` (`routeAttack` pro `fellows` volá `pledgeBroken`; dialog jen hráči pánovi, nehraje-li nebo je pán NPC → hned útočníkovi), `application/negotiation-chronicle.ts` + `types-chronicle.ts` (zápis „Bořivoj porušil slib míru“ neutrálně), `packages/game/src/application/index.ts` (export)
- Test: `application/__tests__/pledge.test.ts`, `application/__tests__/renounce.test.ts`, `application/__tests__/fight-delivery.test.ts`

- [x] **Step 1: Testy** – (a) útok vazala A na vazala B pána P (hráč): válka vznikne, P dostane `pledge-broken` a otevřený dialog, A i B nic; (b) P odpoví `attacker` → vazalství A–P skončí `pledge-broken`, ostatní dohody beze změny, A, B i strom dostanou upozornění; `defender` – skončí B–P; `none` – nic skončí; (c) NPC pán vypoví útočníkovi hned, dialog žádný; (d) doručení dvakrát (pád workeru) dá jeden dialog a jedno upozornění; opakovaný útok téhož dne / stejné války druhý dialog neotevře; (e) odpověď cizího hráče nebo po skončení dohody `Dohoda už neplatí.`; (f) po výpovědi A smí P podrobit válkou (dnešní `war-demand` – test jen ověří, že hrana neexistuje a výzva jde); (g) dialog propadne s koncem války (`lapseSummons` vzor – `lapsePledges`, úloha světa).
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test:db` (druh dialogu a upozornění), `test:slow` (zlatý otisk beze změny).
- [x] **Step 5:** `docs/code/vassalage.md` (Slib míru – `pledge.ts`, `endAgreement`), `docs/code/war.md`, commit `feat(game): slib míru mezi vazaly téhož pána`.

**Hotovo – odchylky:** (11. 12. 2026) Podle Martinova rozhodnutí 11. 12. 2026 pán hráč, který neodpoví, **váhá bez lhůty** (otázka zůstane otevřená, hra za něj nikomu nevypoví; větev „pán, který nehraje = NPC“ z Rozhodnutí plánu 4 neplatí – NPC je jen rod `kind: 'npc'`); NPC vazalové téhož pána (kromě útočníka a napadeného) útočníkovi hned opovědí válku (`npcVassalsDefy`, upozornění `war-declared` útočníkovi a `pledge-defied` pánovi a napadenému) u pána hráče i NPC pána. `endAgreement` bere celou dohodu a `byHouseId`; klíč dialogu je `pledge:<válka>` (ne s dnem), `refId` dialogu je vazalství útočníka. Druh `help` a web (dialog, texty upozornění) přidá až Úloha 6 – texty `pledge-*` v `player-notices.ts` a kronika jsou jen základ. `lapsePledges` běží vedle `lapseSummons`. Implementace vznikla dřív než testy, „FAIL“ z Kroku 2 nebyl pozorován.

### Úloha 3: Napadený zvenku pošle posly vazalům

**Files:**

- Create: `packages/game/src/application/call-help.ts` (`callVassals(deps, { defenderId, villageId, warId, today })` – najde vazaly napadeného rodu `vassalages.activeOf`, zavolá `summonVassals` v hlavě stromu napadeného)
- Modify: `application/summons.ts` (`summonVassals` – volající pán je nově i **rod** (`callerHouseId`, `holderPlayerId` z držitele vsi) pro svolání, které vznikne hrou za napadeného; ověření `warFor` platí pro válku rodu; `answerNpcSummons` beze změny), `application/fight-delivery.ts` (`routeAttack` pro `outside` a `fellows` volá `callVassals` pro napadeného a po válce, jen je-li napadený hráč nebo NPC pán s vazaly; chráněný rod válku nevytvoří – nic nevolá), `application/messengers.ts` (beze změny rozhraní – `summonVassals` posílá `sendMessenger` už dnes)
- Test: `application/__tests__/call-help.test.ts`, `application/__tests__/summons.test.ts`, `application/__tests__/fight-delivery.test.ts`

- [x] **Step 1: Testy** – cizí rod napadne hráče H s vazaly V1 (hráč) a V2 (NPC): V1 dostane dialog `summons` poslem (`carried` do doběhu posla), V2 přijde vždy (NPC svolání se splní), vazal vazalů dostane svolání přes svého pána; cíl svolání je napadená ves; domluvený počet mužů (`men` bez klíče); hráč bez vazalů – nic; ves bez místa na mapě (`unreachable`) – svolání dojde po dnech cesty jako dnes; opakované doručení (pád workeru) nezdvojí dialogy (`openOnce`); neplnění se nezapisuje (groups.md, bod 29); svolání pánem ve válce z webu beze změny.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test:db`, `test:slow`.
- [x] **Step 5:** `docs/code/war.md` (Svolání – volá i hra za napadeného), `docs/code/journey.md` (Posel), commit `feat(game): napadený pošle posly vazalům`.

### Úloha 4: Napadený zvenku pošle žádost o pomoc pánovi

**Files:**

- Create: `packages/game/src/application/help.ts` (`askLordForHelp(deps, { defenderId, villageId, warId, today })` – pán `vassalages.activeOf` (jeden stupeň); `answerHelp(deps, { playerId, dialogId, men, today })` – pán pošle muže stejným mechanismem jako vazal na svolání (`musterMen`, `leadServiceMen` – `application/summons-muster.ts`), `answerNpcHelp` – NPC pán pošle všechny, kdo můžou, výpravu vede `npcLead`)
- Modify: `application/dialogs.ts` (`DialogKind` + `'help'`), `application/notices.ts` (`help-asked`), `domain/village/types.ts` (`VillageMail.body` druh `help` – napsat, kdo žádá a ve které vsi), `application/messengers.ts` (druh `help` v `sendMessenger` zprávě), `application/step-journeys.ts` (doručení zprávy posla otevře dialog `help` – vzor `summonsArrived`), `application/fight-delivery.ts` (`routeAttack` pro `outside` a `fellows` volá `askLordForHelp`)
- Test: `application/__tests__/help.test.ts`, `application/__tests__/step-journeys.test.ts`

- [x] **Step 1: Testy** – hráč napadený zvenku, pán hráč: dialog `help` pánovi až po doběhu posla (do té doby `carried`), odpověď „pošlu“ pošle muže do napadené vsi (stejný pohyb jako svolání: `musterMen`), „nepošlu“ nic nezapíše; pán NPC: přijde vždy, všichni muži, kdo můžou; napadený bez pána – nic; pán bez mužů – dialog s hláškou „Nemáš koho poslat.“; opakované doručení nezdvojí dialog; posel napadený cestou (B15) zprávu nedonese – dialog nevznikne (dnešní pravidlo posla); `fellows` (napadený vazal téhož pána jako útočník): žádost jde témuž pánovi, který už má dialog `pledge` – dostane oba, pořadí `pledge` první.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test:db`, `test:slow`.
- [x] **Step 5:** `docs/code/war.md`, `docs/code/journey.md`, `docs/code/news.md` (zpráva od posla), commit `feat(game): žádost o pomoc pánovi`.

**Hotovo – odchylky:** (11. 12. 2026) Tělo dialogu `help` má tvar `SummonsBody` (`lordHouseId` = žadatel, `vassalHouseId` = pán, `max`), aby odpověď šla stejnou cestou jako Svolání (`dispatchSummons` – napadený dostane `summons-sent`, ne nové upozornění; nové je jen `help-asked` pánovi). Kvůli tomu `summons.ts` exportuje `carry` (nově s `mail: 'summons' | 'help'`), `dispatchSummons`, `classifyMen` (vytažená kontrola mužů z `answerSummons`), `npcMen` (vytažené z `answerNpcSummons`), `refsByVillage`, `npcVillages`, `npcServiceMen`; místo `musterMen` a `leadServiceMen` pán hráč muže jen pošle (`sendMen` – režim `send`), NPC pán je vede (`lead`). `answerHelp` pošle vybrané muže, `declineHelp` je samostatná akce („nepošlu“). Dny služby: dny z dohody, jinak zbytek herního roku (žádné nové číslo). Posli jdou i k více pánům napadeného (každý jeden dialog). `routeAttack` posílá posly až po slibu míru (pán dostane `pledge`, pak `help`). Chycený posel (`journey-messenger.ts`) ztratí i žádost; `stepHelp` a `lapseHelps` běží v úlohách světa vedle `stepSummons` a `lapsePledges`. Web: jen text a panel upozornění `help-asked` (dialog a tlačítka Úloha 6). Implementace vznikla před testy, „FAIL“ z Kroku 2 nebyl pozorován. `docs/code/news.md` jen krátký odstavec.

### Úloha 5: Odtržení – hlava rodu napadne vojvodu jiné vsi rodu

**Files:**

- Create: `packages/game/src/application/break-away.ts` (`breakAway(deps, { attackerHouseId, villageId, day, now })` – nový NPC rod, správa `breakaway`, kronika obou stran, válka `startWarByAttack` nového rodu s rodem útočníka; idempotentní – ves, která už má živou správu `breakaway`, se znovu neodtrhne, jen se zapíše střet), `packages/game/src/application/__tests__/break-away.test.ts`
- Modify: `application/fight-delivery.ts` (`routeAttack` pro `inside` volá `breakAway` **před** `startWarByAttack`, který bez odtržení válku nezačne – `attacker.id === defender.id`), `application/stewardships.ts` + `domain` `StewardKind` (`'breakaway'`), `application/rights.ts` (`STEWARD_RIGHTS`/`ACTION_RIGHTS` – druh `breakaway`: držitel nesmí nic ve vsi, jen se dívat), `application/vassalages.ts` + `packages/db/src/adapters` (`VassalageRepository.reassignLord(id, lordHouseId)` – podle Otázky 3), `application/campaigns.ts` (`AlarmOwnerPort.ownerOf` – ves `breakaway` vrací `npc`), `application/world-directory.ts` + `docs/code/world.md` (adresář rodů – nový NPC rod s vsí, zveřejnění: jméno vojvody a ves jako u ostatních NPC rodů), `application/leave-village.ts` a `dynasty-for-village.ts` (ves `breakaway` nepatří do rodových vsí hráče – senior v ní nic nesmí, vojvoda se mezi rod nepočítá; `publicLineMen` podle `nobles` vzoru), `application/player-villages.ts` (seznam vsí hráče označí ves jako cizí – jen se dívat)
- Modify web: `apps/web/lib/village-view.ts` (`VillageListItem.breakaway`), seznam vsí a panel rodu (ikona prapor s přeškrtnutím; slova jen v `Tooltip`), kronika vsi „Vojvoda Svatoslav se odtrhl a založil vlastní rod“
- Test: `application/__tests__/break-away.test.ts`, `application/__tests__/rights.test.ts`, `packages/db/src/adapters/__tests__/vassalage.test.ts` (`reassignLord`), `application/__tests__/fight-delivery.test.ts`

- [x] **Step 1: Testy** – hráč s vsemi A (vlastní, vojvoda hráčův muž), B (NPC vojvoda Svatoslav) napadne B: vznikne NPC rod Svatoslava, B přejde pod správu `breakaway`, válka rodu hráče s novým rodem trvá, ochrana nového rodu žádná (`protectionReason` – nový NPC rod se chrání jako povýšení? test ověří, že ne), ves A beze změny; útok na vlastní ves A – dál boj bez války, nic se neodtrhne; druhé doručení téhož útoku nezdvojí rod ani správu a válku; hráč v B po odtržení nestaví (`rights`), ve scéně B je cizí rod, adresář rodů ho ukazuje; povýšený vesničan NPC rod žijící v B přejde k novému rodu (Otázka 3); hráč pak vynucenou válkou ves podrobí (`war-demand`), odtržení se neopakuje a vazalství vznikne; senior rodu a seniorát se po odtržení přepočítají bez vsi B; test po 1 / 7 / 40 dnech dopočtu vsi B = vcelku.
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `test:db`, `test:slow` (zlatý otisk beze změny – správa NPC ve vsi nesmí změnit den a zem).
- [x] **Step 5:** `docs/code/world.md`, `docs/code/vassalage.md` (Odtržení), `docs/code/village-people.md` (rod uvnitř), `docs/code/war.md`, `docs/design/seniorate.md` (odtržení vojvody ve větě „Rodové panství“), commit `feat(game): odtržení vojvody vsi rodu`.

### Úloha 6: Web – dialogy a upozornění

**Files:**

- Modify: `apps/web/lib/house.ts` + `house-input.ts` (server actions `answerPledgeAction`, `answerHelpAction` – ověří hráče, volá `answerPledge`, `answerHelp`), `apps/web/components/game/hud/LevyDialog.tsx` nebo vedle nový `PledgeDialog.tsx` (tři tlačítka: Vypovědět útočníkovi / napadenému / Nechat být; ikony jako u Rozsudku), `HelpDialog.tsx` (Pošlu muže – počet jako ve Svolání, Nepošlu), upozornění `pledge-broken`, `pledge-decided`, `help-asked`, `breakaway` v panelu Upozornění (`NoticeList`), popisek u odtržené vsi v seznamu vsí
- Test: `apps/web/lib/__tests__/house.test.ts`, komponentní testy dialogů, `apps/web/e2e/peace-pledge.spec.ts` (projekt `worker` – Úloha 7)

- [x] **Step 1: Testy** – akce odmítne cizího hráče a skončený dialog; dialogy vykreslí jména rodů; upozornění mají texty ve hře („Bořivoj napadl Ctibora, vašeho vazala. Porušil slib míru.“).
- [x] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS; `typecheck`, `lint`, `format:check`.
- [x] **Step 5:** `docs/code/web-ui.md`, commit `feat(web): dialogy slibu míru a žádosti o pomoc`.

### Úloha 7: e2e a závěrečné dokumenty

**Files:**

- Create: `apps/web/e2e/peace-pledge.spec.ts` (projekt `worker`; zdroj: `multiplayer.spec.ts` a `group-attack.spec.ts` – seed světa se třemi hráči a dvěma vazaly jednoho pána)
- Modify: `docs/design/groups.md` (tabulka bodů 16–19 – poznámka „naprogramováno“ s odkazem na tento plán), `docs/superpowers/plans/2026-12-06-groups.md` (Task B13 – odkaz na tento plán, `- [x]` po dokončení), `docs/code/accounts.md` (testovací svět – dvojice vazalů)

- [x] **Step 1: Spec** – Test 1: vazal A napadne vazala B téhož pána P – P (hráč) dostane dialog Slib míru, vypoví útočníkovi, A ztratí vazalství, válka A–B běží. Test 2: cizí rod napadne hráče s vazalem – vazal dostane svolání poslem, pán žádost o pomoc, NPC vazal přijde. Test 3: hráč napadne vlastního vojvodu cizí vsi rodu – ves se odtrhne, v seznamu vsí je cizí, válka běží.
- [x] **Step 2:** `cd apps/web && TEST_DATABASE=<DB> E2E_PORT=<PORT> npx playwright test e2e/peace-pledge.spec.ts --workers=1`, pak celé `npm run test:e2e:worker` jednou; `test:db`, `test:slow`, `check:docs`.
- [x] **Step 3:** docs, commit `test(e2e): slib míru, posli a odtržení`.

---

**Hotovo – odchylky:** (11. 12. 2026) `callVassals` nevolá `summonVassals`, ale exportované `summonFrom` (volající rod bez hráče a bez `warFor`; `summonVassals` z webu beze změny). Idempotence je podle války a vazalství (existující svolání téže války od téhož pána se nezopakuje), ne podle `openOnce` klíče. NPC vazal se po doručení hned nesplňuje ve `deliverFightOutbox` – splní ho úloha světa `stepSummons` (vzor ostatních svolání); dialog NPC vazala drží hráč napadeného (u NPC pána první hráč-vazal; bez hráče nic). Posli jdou z napadené vsi (`defenderVillageId`), starší zápis bez vsi nic nesvolá. Do `FightDeliveryDeps` přibyl volitelný port `help` (`SummonsDeps`), worker ho dává ze správcovských závislostí svolání (`apps/worker/src/main.ts`); web fight delivery nevolá. `journey.md` jen poznámka. Implementace vznikla před testy, „FAIL“ z Kroku 2 nebyl pozorován.

## Co se oproti dnešku změní

- **Útok na vazala téhož pána** je porušení slibu míru: pán dostane otázku (vypovědět útočníkovi / napadenému / nic), NPC pán vypoví útočníkovi sám. Válka mezi vazaly dál běží (dnes by vznikla bez slibu, bez upozornění).
- **Napadený zvenku** pošle posly – vazalé dostanou svolání, pán žádost o pomoc; NPC přijdou vždy, hráč rozhodne sám (dnes musel pán ve válce svolávat ručně a napadený vazal pána nezval).
- **Hlava rodu napadne vojvodu jiné vsi rodu** – jeho ves se odtrhne jako samostatný rod a vznikne válka (dnes „boj bez války“).
- **Beze změny:** útok na vlastní ves hráčova muže, boj skupin, Svolání pánem ve válce, vypovězení hráčem, roční Odvody, Spory a rozsudek, povýšení vesničana, NPC velitel.

## Otázky pro Martina

Plán počítá s doporučením (návrh Clauda), dokud Martin neodpoví.

1. ~~**Pán, který nehraje.**~~ **Rozhodnuto Martinem 11. 12. 2026** – váhání hráče (otázka zůstane otevřená, nikdo nevypoví), ostatní NPC vazalové téhož pána útočníkovi opovědí (vyhlásí válku); groups.md – Doplnění při Úloze B13, bod 4. Úloha 2 to zahrne. Dva tvoji vazalé se porvou a ty zrovna dva dny nehraješ – otázka „Komu vypovědět?“ by čekala. Má to pán, který se nepřihlásil, odložit, nebo má za něj rozhodnout správce? **Doporučení:** otázka čeká jeden skutečný den (stejně jako rozsudek) a pak pán jako NPC vypoví útočníkovi – útočník se tak nevyhne důsledku, jen proto, že pán spal. Odmítá-li to, otázka čeká, dokud pán neodpoví.
2. ~~**Komu patří odtržená ves.**~~ **Rozhodnuto (návrh Clauda 11. 12. 2026 – plyne z bodu 19 „odtrhne se jako samostatný rod“, Martin smí vetovat): podle doporučení.** Hráčův rod vlastní vsi přes účet; „rod bez hráče“ neumíme držet, takže odtržená ves formálně zůstane na účtu hráče, ale řídí ji nový NPC rod (jako povýšený vesničan) a hráč v ní nic nestaví ani nenařizuje, jen se dívá – a vojvoda (např. Svatoslav) je nezávislý, dokud ho hráč nepodrobí válkou. **Doporučení:** takhle. Jinak by hráč mohl odtrženou ves dál volně řídit, což je pravý opak odtržení.
3. ~~**Kdo odejde s odtrženým vojvodou.**~~ **Rozhodnuto (návrh Clauda 11. 12. 2026 – „se svou vsí a svými vazaly“, Martin smí vetovat): podle doporučení.** Martin řekl „se svou vsí a svými vazaly“. Vojvoda vsi rodu dnes žádné vazaly nemá (vazalství jsou mezi rody); mají je jen povýšení vesničané žijící ve vsi (NPC rody). **Doporučení:** s vojvodou odejde ves a vazalé v té vsi žijící povýšení vesničané; vazalství hlavy rodu s jinými hráči zůstanou hlavě rodu.
4. ~~**Kolik mužů svolá napadený vazalům automaticky.**~~ **Rozhodnuto (návrh Clauda 11. 12. 2026 – jako svolání pánem, Martin smí vetovat): podle doporučení.** Napadený hráč může být právě pryč, posly jde hra sama. **Doporučení:** domluvený počet z dohody (jako u svolání pánem), ne všichni – víc smí vazal poslat sám při odpovědi; NPC přijde vždy v domluveném počtu.
