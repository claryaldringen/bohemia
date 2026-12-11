# Obchod skupiny ve vsi – implementační plán

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Skupina (nebo hlouček), která stojí na mapě vsi, s jejímž rodem není ve válce, může ve vsi hned obchodovat (Martin 11. 12. 2026: „Ano, ale můžu si jídlo od bořivoje koupit“; k návrhu „tlačítko Obchod v panelu skupiny jako výprava na trh, platí tím, co nese“: „Ano. Ale skupinka sebou žádné mince mít nemusí, obchod mincemi se bude brát jako bezhotovostní a příslušná částka za nákup se akorát dečte z majetku mého rodu“). Panel skupiny dostane tlačítko Obchod se sloupci Dáš / Dostaneš jako výprava na trh, za ceny vsi toho dne; obchod proběhne hned po potvrzení, bez čekání na tržní den. Ves prodá jen to, co na trhu nabízí (nad vlastní potřebu), a koupí jen to, co na trhu shání. Skupina platí zbožím, které nese (kořist, jídlo, náklad vozu), a mincemi bez hotovosti – částka se odečte z mincí rodu (napřed domovská ves skupiny, nestačí-li, další vsi rodu), prodávající ves dostane mince do svých a mince za prodej skupiny jdou do domovské vsi. Koupené jídlo jde do jídla lidí skupiny, ostatní zboží do toho, co nesou (nosnost jako kořist), a na vůz; co se nevejde, koupit nejde. Hra za skupinu sama nenakupuje.

**Architecture:** Nový příkaz skupiny `trade` (`ExpeditionCommand` → `JourneyCommand`, záměr výpravy v taktu) – server ho ověří (`verifyTrade`, vzor `verifyAttack`), zapíše se jako záměr a provede ho **krok výpravy** (`applyCommand` → nové `tradeAtVillage` v `domain/war/journey-trade.ts`, vzor `refillOnRoad` v `journey-food.ts`) nad stavem vsi `world.villageAt(hostId, s.day)` (ke konci předchozího dne) – tedy deterministicky a bez I/O. Ceny a nabídku počítá nová čistá doménová funkce `quoteGroupTrade` (`domain/village/trade/group-trade.ts`) z těch samých podkladů jako trh ve vsi (`marketStance` – nabídka a poptávka vsi, `coinPriceOf` – cena × hladina trhu), jen bez tržního dne a bez zápočtu stran: jedna dvojice (hostitel × skupina), každé zboží za cenu dne, rozdíl v mincích. Co skupina nese, nakládá a skládá `domain/war/journey-trade-load.ts` (jídlo lidí `foodKg`, kořist `lootKg` + `lootFood`, náklad `JourneyHerd.goods`, vozy `JourneyCart.lootKg`). Účinky na vsi jdou do schránek vsí (jako `journey-food` se `spare` a `toll-spent`): hostitel dostane `group-trade` (zboží a mince, ubírá nejvýš, co má), vsi rodu `group-trade-paid` (mince ubudou, nejvýš na 0) a domovská ves `group-trade-earned` (mince přibudou). Server je jediná autorita – prohlížeč posílá jen seznam Dáš / Dostaneš a cenu, kterou viděl (`maxCoins`); cenu, zásoby, mince rodu a nosnost ověří server při příkazu i krok výpravy při provedení.

**Tech Stack:** TypeScript 6, Vitest, Next.js 16, Drizzle/PostgreSQL (bez migrace DB), Playwright (projekt `worker`).

**Spec:** `docs/design/groups.md` – „Obchod skupiny ve vsi (Martin 11. 12. 2026)“ (body 1–5), bod 22 a „Doplnění po cestě“ (jídlo zdarma po celém stromu vazalství; ves jiného vazala téhož pána nedá nic zdarma, smí se koupit), bod 10 (nosnost kořisti 25 kg na člověka, `WAR.carryKg.man`); `docs/design/markets.md` (Pravidla 2, 3, 5, 8; Rozhodnutí plánu 2 a 4 – ceny, hladina, mince, „Mince utrácí jen vojvoda/správce“); `docs/design/vassalage.md` (jídlo po stromu). Mapa kódu: `docs/code/journey.md` (Jídlo skupiny – Doplnění po cestě `refillOnRoad`, `foodHousesOf` v `step-journeys.ts`; Rozkazy a pohled; Web; Ovládání; Útok skupiny na ves – `takeSpoils`, `loadGoods`; Přepadení karavany – `takeCaravanSpoils`), `docs/code/village-trade.md` (Trh ve vsi, Výprava na trh, Mince, Odjezd; `marketStance` v `trade/market-stance.ts`, ceny `trade/market-prices.ts` – `coinPriceOf`, mincovní fáze `trade/market-coins.ts` – `CoinParty`, pravidla zaokrouhlení), `docs/code/world.md` (schránka vsi), `docs/code/news.md` (zprávy, kronika), `docs/code/web-ui.md`. Vzor: `docs/superpowers/plans/2026-12-10-wooden-fire.md`, `docs/superpowers/plans/2026-12-06-groups.md` (Úloha B1b – doplnění po cestě).

## Global Constraints

- Česky v UI, dokumentaci a komentářích, identifikátory anglicky; v češtině jen „–“ s mezerami, nikdy „—“.
- Hexagon: doména a use-casy bez I/O, bez `Date.now()`, `new Date()` bez argumentu a `Math.random()`; herní logika jen v `packages/game`, web a worker volají use-casy; server je jediná autorita, příkaz nese `villageId`. Žádná herní logika v server action ani v komponentě – náhled ceny počítá use-case `groupTradeQuote` toutéž funkcí `quoteGroupTrade` jako krok výpravy.
- **Determinismus:** žádná náhoda; výsledek obchodu závisí jen na stavu skupiny v taktu a na `villageAt(hostId, s.day)` / `villageAt(vsi rodu, s.day)`; pořadí mincí z vsí rodu pevné (domovská ves, pak ostatní podle id); zboží v pořadí `TRADE_GOODS`. Krok výpravy po 1 / 7 / 40 taktech = vcelku (přes JSON).
- **Nové části stavu jsou volitelné:** příkaz `trade` (`JourneyCommand`), těla schránky `group-trade`, `group-trade-paid`, `group-trade-earned`, zápis kroniky `group-trade`, druhy upozornění `group-traded` a `group-trade-refused`. Chybí = dnešní chování; převod `VILLAGE_MIGRATIONS` žádný, migrace DB žádná (stav výprav a vsí je JSON, události v `outbox` / schránce).
- **Žádné nové číslo pravidla:** ceny z `coinPriceOf` (cena × hladina trhu hostitele), nabídka a poptávka z `marketStance`, nosnost `WAR.carryKg.man` a `CARTS.loadKg`, zaokrouhlení mincí jako mincovní fáze (`market-coins.ts` – platba je celé číslo mincí, nikdo neprodá pod cenou). Žádný „poplatek za obchod“, žádný strop obchodů za den, žádná sleva pro pány a vazaly (Nepřidávat pravidla navíc).
- **Nepřidávat pravidla navíc** (paměť): žádné nákupy hrou za skupinu (bod 5), žádné obchodování mimo stojící skupinu, žádné nové zboží (lidé, dobytek, koně, vozy a zlato se v Obchodu skupiny neprodávají ani nekupují – nejdou do nosnosti kořisti; Rozhodnutí plánu 2), žádný „obchod jako výprava na trh“ s dny cesty. Rozhodnutí, která pravidla v `groups.md` nechávají otevřená, jsou níž v „Rozhodnutí plánu“; Otázky jen pro to, co mění pravidla hry.
- Rozhraní jako v 0 A.D.: ikony s čísly, slova jen v `Tooltip`, v důvodu u kurzoru a v kronice; výjimka nabídky obchodu – hlavičky „Dáš“ / „Dostaneš“ (jako `MarketPanel`). Babylon se nemění (obchod nemá scénu).
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; Úlohy 2–5 i `npm run test:slow` (zlatý otisk vsi se změnit nesmí – obchod do simulace vsi nezasahuje, jen do schránky); úlohy webu a e2e i e2e svého specu. Commity Conventional Commits česky.
- Rozhodnutí v dokumentech: Martinova slova s datem, vlastní jako „návrh Clauda“. Každá úloha zapíše změnu do příslušného `docs/code/*.md`.

## Review Focus

1. **Server je autorita** – cena, zásoby hostitele, mince rodu, nosnost a „stojí na mapě vsi, nejsme ve válce“ se ověří na serveru při příkazu (`verifyTrade`) **a znovu v kroku výpravy** nad stavem vsi toho dne; prohlížeč posílá jen `give` / `wants` a `maxCoins` – test: podvržená cena a podvržené zboží nic nezmění.
2. **Žádné mince z ničeho** – součet mincí všech stran je nula: co rod zaplatí, dostane prodávající ves; co ves zaplatí za zboží skupiny, jde do domovské vsi. Ubývá-li vsi rodu (utratila mezitím), `group-trade-paid` ubere nejvýš co má a ztráta se **nepřičte nikomu** (Rozhodnutí plánu 3) – test v Úloze 4.
3. **Nosnost drží** – koupené jídlo do `foodKg` lidí, ostatní do `lootFood` / `JourneyHerd.goods` nejvýš do nosnosti (`WAR.carryKg.man` bez toho, co člověk už nese, a vozy do `CARTS.loadKg`); co se nevejde, koupit nejde s důvodem u kurzoru – test v Úloze 3, žádné kusy zboží „do vzduchu“.
4. **Jídlo zdarma má přednost** – ves vlastního rodu, pána či vazala dál dává jídlo zdarma (`refillOnRoad`, beze změny); Obchod je nabídka navíc (i do téže vsi), nic z doplnění po cestě nenahrazuje – test v Úloze 5.
5. **Vcelku = po kouscích** – krok s příkazem `trade` po 1 / 7 / 40 taktech přes JSON dá tytéž zásoby skupiny, tytéž události a tytéž upozornění – test v Úloze 3.
6. **Beze změny** – tržní den a výprava na trh (`marketDay`, `coinPhase`, `clearMarket`), mincovní fáze, doplnění po cestě, kořist nájezdu, Útok skupiny, dávky vazalů; skupina bez příkazu `trade` se chová bit po bitu jako dřív; starší body výprav bez nových polí – test v Úlohách 2, 3 a 4 (zlaté otisky).
7. **Důvod u kurzoru** – každé odmítnutí má větu pro hráče (válka, ves nic nenabízí, ves nekupuje, rod nemá mince, nevejde se, cena se změnila) a nic se při odmítnutí nezmění – test v Úloze 5 a 7.

---

## Rozhodnutí plánu (návrh Clauda)

Martinova rozhodnutí jsou v Goal a v `groups.md` (Obchod skupiny ve vsi, body 1–5). Ostatní jsou volby, které Martin nerozhodl, nebo technika; Úloha 1 je zapíše do `groups.md` jako „návrh Clauda“. Otázky s doporučením jsou na konci.

1. **Příkaz a čas** (návrh Clauda – bod 2 „hned po potvrzení“): obchod je příkaz `trade` stojící skupině (hloučku bez rozkazu, bez boje, mimo dům a les), který se zapíše jako záměr výpravy a provede v nejbližším taktu (`applyCommand`) – stejná dráha jako ostatní rozkazy, takže sdílí zámek výpravy, zápis záměru a vcelku = po kouscích. Hráč tak nečeká na tržní den ani na cestu, ale nedostane odpověď v téže HTTP odpovědi – výsledek přijde jako upozornění `group-traded` / `group-trade-refused` a zboží ve skupině se objeví v pohledu po taktu (podle frekvence workeru jako ostatní rozkazy). Synchronní use-case se zámkem obou vsí jsme zavrhli (druhý stroj stavu vedle kroku výpravy, jinak by se zboží skupiny měnilo mimo krok a rozbilo by vcelku = po kouscích).
2. **Co se obchoduje:** zboží, které skupina umí nést – kg a litry z `TRADE_GOOD_VALUES` (`carryKg` > 0) kromě lidí, dobytka, koní, vozů, zlata a mincí (mince neváží, skupina je nenese – bod 3). Seno zatím ne (skupiny píci nepotřebují – bod 5 Doplnění po cestě). Prodat smí skupina **kořist** (`lootFood`, `lootKg`), **náklad** (`JourneyHerd.goods` z karavan, `JourneyCart.lootKg`) **i jídlo na cestu (`foodKg`)** – rozhodnuto (Otázka 1, návrh Clauda 11. 12. 2026, Martin smí vetovat): je to volba hráče, hra nepřidává mez navíc, hlad je její důsledek; koupit jídlo smí (jde do `foodKg`, nosnost `WAR.carryKg.man`). Cizí kořist z karavany v `JourneyHerd.goods` se obchoduje po druzích v kg; kusové zboží po celých kusech.
3. **Mince bez hotovosti – domovská ves mezitím mince utratí:** částku počítá krok výpravy ze stavu vsí rodu ke konci předchozího dne (`villageAt`), pořadí domovská ves, pak ostatní vsi rodu podle id; nestačí-li **součet** mincí rodu, obchod se neprovede (`group-trade-refused`, „Rod na to nemá mince.“). Ves mezitím mince utratila → `group-trade-paid` ubere nejvýš, co ves má (`tollSpent` – nejvýš na 0), zbytek částky se **nepřičte nikomu** (ztráta ves nese ves, ne hráč ani prodávající; prodávající dostane celou částku). Stejně dopadá rozdíl nejvýš jednoho obchodu za den (dvě skupiny téhož rodu v jednom dni vidí tentýž stav vsi – jako dvě výpravy u doplnění po cestě, `journey.md` – Doplnění po cestě). Rezervace mincí (druhý zápis) se nezavádí – nepřidáváme pravidlo.
4. **Mince hostitele:** hostitel obvykle mince neutrácí (na trhu jen prodává – `coinPhase`, „hostitel bez objednávky 0 mincí“). V Obchodu skupiny platí ves za zboží skupiny **z vlastních mincí** (`VillageState.coins`) nejvýš tolik, kolik jich má ke konci předchozího dne; nemá-li na zaplacení celého prodeje, obchod se odmítne s důvodem „Ves nemá čím zaplatit.“ – hráč si zvolí méně zboží nebo vezme zboží za zboží (`wants`). Platí jedna cena dne, vyrovnání rozdílu v mincích: prodej skupiny se započítá proti nákupu (zboží za zboží bez mincí je dovolené), nákup nad prodej zaplatí rod, prodej nad nákup zaplatí ves.
5. **Cena a zaokrouhlení:** cena zboží = `coinPriceOf(market.prices, market.level, good)` hostitele (ves bez `market` – `initialPrice`), stejná pro prodej i nákup (ves neobchoduje se ziskem – jedna cena dne jako zápočet na trhu); celkový rozdíl `Σ nákup − Σ prodej` v mincích: platí-li rod, **zaokrouhlí se nahoru na celé mince** (ve prospěch vsi, jako cizí kupec v mincovní fázi), platí-li ves, **dolů** (nikdo neprodá pod cenou, součet pod minci se neobchoduje); zboží v kg se dělí, kus je celý. Tytéž helpery jako `market-coins.ts` (`wholeCoinsDown` apod.) – Úloha 2 je zjistí a znovu použije, nevymýšlí.
6. **Co ves prodá a koupí:** `marketStance(host, den)` – `offer` (nabídka nad vlastní potřebu, pojistka obilí) a `wants` (co shání); ves prodá nejvýš `offer[good]` a koupí nejvýš `wants[good]`. Obilí je v nabídce jen nad pojistku (`grainSpareKg`) – stejné pojistky jako trh a dávky; ves v hladu tak nic neprodá. Bez nabídky a poptávky Obchod ukáže prázdnou nabídku „Ves nic nenabízí.“. Hráč ve vsi cizího rodu vidí jen to, co ukazuje trh (`offer`, `wants`, ceny) – zásoby vsi nad to ne.
7. **S kým:** ves, na jejíž mapě hlouček stojí (`landscapeOf(cell).villageIds[0]`, jako `refillOnRoad`), jejíž rod (`alarmOf`) není ve válce s rodem výpravy (`enemyHouses`); ves bez hráče (NPC rod) obchoduje jako ostatní (`alarmOf` ≠ null); vlastní ves rodu a vsi pánů a vazalů také (bod 1) – napřed ale doplnění zdarma (`refillOnRoad`), Obchod je navíc. **S vlastní vsí rodu:** platí-li rod a hostitelem je ves rodu, ves neplatí sama sobě – mince z této vsi se z `group-trade-paid` vynechají a `group-trade` hostiteli je připíše jen, když je platí jiná ves rodu (neutrální přesun mincí uvnitř rodu); součet mincí rodu zůstane nula.
8. **Omezení skupiny:** příkaz platí stojícímu hloučku bez `engaged`, bez útoku, bez vstupu do domu či lesa (`busy`); zajatci, dezertéři a skupiny s NPC velitelem neobchodují (`npcLedRefusal`, `deserter`, `isCaptive` – jako Stráž); dva hloučky téže skupiny na téže mapě obchodují každý zvlášť (každý má vlastní zásobu a vozy). Skupina jiné vsi než domovské (lidé z víc vsí – `journey-homes.ts`): „domovská ves skupiny“ je ves **hloučku** (`memberHomeId` prvního člena), mince za prodej jdou do ní; mince rodu čerpá z vsí téhož hráče (`houseVillagesOf`).
9. **Nosnost a vozy:** `loadPurchase(s, groups, bought)` – jídlo (`grain`) napřed do `foodKg` lidí hloučku (nejvýš jejich volné místo `roomOf`), zbytek jídla a ostatní zboží jako kořist do `lootKg` lidí a vozů hloučku (`loadGoods` z `journey-plunder.ts`), kusové a cizí druhy do `JourneyHerd.goods`; nevejde-li se celý nákup (součet volných kg), příkaz se odmítne **celý** (`trade-no-room`, „Skupina to neunese.“) – nekupuje se napůl. Prodané se skládá z nosičů v opačném pořadí (poslední naložený první – `unloadGoods`), poměrně ze skladby `lootFood` jako `spendLoot`; prodané obilí ubere napřed z kořisti a nákladu, teprve pak z `foodKg` lidí (jídlo na cestu se prodá naposled).
10. **Kronika a upozornění obou vsí:** hostitel i domovská ves dostanou zápis `group-trade` (kronika vsi – `ChronicleEvent`): prodané a koupené po druzích (z pohledu skupiny), mince a protistrana (`villageId` druhé vsi a jméno vsi – jména cizích vsí maskuje stávající pravidlo Úlohy 11 u cizího správce, jinak ukazuje jméno); hostitel nedostane jméno hráče skupiny, jen ves a rod, jak je zvykem u `market-arrived`. Domovské vsi, které jen zaplatily mince (`group-trade-paid`), zapíšou jednu větu „Rod platil za obchod skupiny … mincí.“. Hráči přijde upozornění `group-traded` (souhrn – co skupina koupila a prodala, kolik mincí rod zaplatil) nebo `group-trade-refused` (věta důvodu); nic z toho není stav, jen zprávy.
11. **Rozhodnutí hráče:** hra za skupinu nikdy nenakupuje a nic nenabízí; správce vsi (`steward`) skupiny neovládá (`npc-led`/správce – jako dnes). Obchod nespotřebuje herní čas skupiny (žádný pobyt, žádné dny) – skupina po obchodu stojí a čeká na rozkaz jako po každém rozkazu (Rozhodnutí plánu 1).
12. **Mince nesené z kořisti:** mince v `JourneyHerd.goods.coins` (z přepadené karavany) jsou kořist, ne mince rodu – obchod je nepoužívá jako platbu ani nepřičítá (domů jdou s kořistí jako dosud, `campaign-return`); skupina „nemá mince“ ani po loupeži (Martin: „skupinka sebou žádné mince mít nemusí“). Návrh Clauda – jinak by nákup zdvojoval účty dvou zdrojů mincí.

## Soubory

| Soubor                                                                                                                                                                                                                          | Odpovědnost                                                                                              |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `docs/design/groups.md`, `docs/design/markets.md`                                                                                                                                                                               | Rozhodnutí plánu (Úloha 1)                                                                               |
| `packages/game/src/domain/village/trade/group-trade.ts` (nový), `trade/index` export                                                                                                                                            | `groupTradeGoods`, `groupTradeOffer`, `quoteGroupTrade` – ceny dne, nabídka, poptávka, rozdíl v mincích  |
| `packages/game/src/domain/war/journey-trade-load.ts` (nový)                                                                                                                                                                     | `carriedForTrade`, `loadPurchase`, `unloadGoods` – co skupina nese, nosnost, nakládka                    |
| `packages/game/src/domain/war/journey-trade.ts` (nový), `journey-parties.ts`, `journey-types.ts`, `campaign-types.ts`                                                                                                           | `tradeAtVillage` v `applyCommand`, `JourneyCommand` `trade`, `CampaignWorld.houseVillagesOf`, upozornění |
| `packages/game/src/domain/village/core/inbox.ts`, `types/types-chronicle.ts`, `types/types-inbox.ts` (podle toho, kde jsou těla), `trade/group-trade-apply.ts` (nový)                                                           | těla `group-trade`, `group-trade-paid`, `group-trade-earned`, kronika `group-trade`, `applyGroupTrade`   |
| `packages/game/src/application/expedition.ts` (+ nový `group-trade.ts` pro náhled), `step-journeys.ts`, `journey-view.ts`, `expedition-view.ts`                                                                                 | `verifyTrade`, `groupTradeQuote`, načtení vsí rodu do světa kroku, pohled skupiny                        |
| `apps/web/lib/expedition-input.ts`, `apps/web/app/game/actions/journey.ts`, `apps/web/app/game/actions.ts`                                                                                                                      | `trade` v příkazu, server action náhledu                                                                 |
| `apps/web/components/game/hud/GroupTrade.tsx` (nový), `hud/ExpeditionButtons.tsx`, `hud/selection/expedition.tsx`, `lib/expedition-buttons.ts`, `lib/village-view-chronicle.ts`, `lib/village-notices.ts`, `lib/trade-names.ts` | dialog Obchod, tlačítko, kronika, upozornění                                                             |
| `apps/web/e2e/group-trade.spec.ts` (nový)                                                                                                                                                                                       | e2e (projekt `worker`)                                                                                   |

---

### Úloha 1: Pravidla do návrhu

**Files:**

- Modify: `docs/design/groups.md` – v sekci „Obchod skupiny ve vsi (Martin 11. 12. 2026)“ nový pododdíl „Rozhodnutí plánu (návrh Clauda)“ s body 1–12 tohoto plánu (Martinovy citáty doslova), v „Body k rozhodnutí“ odkaz; v „Doplnění po cestě“ (řádek „jak, viz Otázky“) odkaz na tuto sekci
- Modify: `docs/design/markets.md` – věta u Mince („Mince utrácí jen vojvoda/správce“): Obchod skupiny platí mincemi rodu bez hotovosti (Martin 11. 12. 2026), hostitel platí z vlastních mincí nejvýš, co má (návrh Clauda)

- [x] **Step 1:** Zapsat Rozhodnutí plánu 1–12 jako „návrh Clauda“; Otázky 1–2 jako rozhodnuté (návrh Clauda, Martin smí vetovat).
- [x] **Step 2:** `npx prettier --write docs/design/groups.md docs/design/markets.md && npm run check:docs` – bez chyb.
- [x] **Step 3:** Commit `docs(design): obchod skupiny ve vsi – rozhodnutí plánu`.

**Hotovo – odchylky:** (11. 12. 2026) Rozhodnutí plánu 1–12 jsou v `groups.md` jako pododdíl „Rozhodnutí plánu (návrh Clauda)“ s odkazy z „Doplnění po cestě“ a „Body k rozhodnutí“, věta v `markets.md` u bodu 4 Mince. Otázky 1–2 jsou rozhodnuté (jídlo na cestu se smí prodat, ves platí ze svých mincí do jejich zásoby); plán opraven v Rozhodnutí 2 a 9 a v Úloze 3 (`carriedForTrade` i `unloadGoods` počítají s `foodKg`). Úlohy 1 a 2 jsou v jednom commitu `feat(game): obchod skupiny ve vsi – pravidla a nabídka`.

---

### Úloha 2: Doména – ceny, nabídka a rozdíl v mincích

Čistá funkce bez skupiny a bez schránky; znovu používá podklady trhu ve vsi.

**Files:**

- Create: `packages/game/src/domain/village/trade/group-trade.ts` – `groupTradeGoods(): readonly TradeGood[]` (zboží z Rozhodnutí plánu 2 v pořadí `TRADE_GOODS`), `groupTradeOffer(host: VillageState, day: number): { prices: TradeGoods; sells: TradeGoods; buys: TradeGoods; coins: number }` (`marketStance` – `offer` → `sells`, `wants` → `buys`; `prices` = `coinPriceOf(host.market?.prices, host.market?.level ?? 1, good)` pro každé zboží, hostitelovy `coins` k výplatě), `quoteGroupTrade(host, day, order: { give: TradeGoods; wants: TradeGoods }, carried: TradeGoods) → { ok: true; payCoins: number; receiveCoins: number } | { ok: false; reason: GroupTradeRefusal }` (`GroupTradeRefusal` = `'bad-order' | 'nothing-offered' | 'not-sold' | 'not-bought' | 'host-no-coins'`), vše ze stavu `host` bez mutace
- Modify: export z `packages/game/src/domain/village/trade/index.ts` (nebo kde jsou ostatní exporty trhu) a `packages/game/src/index.ts`
- Test: `packages/game/src/domain/village/trade/__tests__/group-trade.test.ts`

- [x] **Step 1: Zjistit podklady** (`grep -n`, krátké `sed -n`): `marketStance` (`trade/market-stance.ts`), `coinPriceOf` / `initialPrice` (`market-prices.ts`), zaokrouhlení mincí v `market-coins.ts` (`wholeCoinsDown`, platba dvojice – cizí kupec nahoru, ostatní dolů; `NOISE_KG`) a `TRADE_GOOD_VALUES[good].carryKg`; zapsat do hlavičky souboru, které helpery se znovu použily.
- [x] **Step 2: Testy** (FAIL) – `ves nabízí obilí nad pojistku za cenu dne × hladinu`; `ves bez market stavu – výchozí cena`; `nákup nad nabídku odmítnut (not-sold)`; `prodej, co ves neshání (not-bought)`; `zboží za zboží bez mincí (rovná hodnota) – payCoins 0 a receiveCoins 0`; `rozdíl platí rod – nahoru na celé mince`; `rozdíl platí ves – dolů, nejvýš její mince (host-no-coins)`; `prázdná nabídka (nothing-offered)`; `lidé, dobytek, koně, vozy, zlato, mince a seno v objednávce – bad-order`; `záporná, nekonečná a necelá množství (kusové zboží) – bad-order`; `ves v hladu (obilí pod pojistkou) neprodá`; `výsledek se vstupem nemění stav`.
- [x] **Step 3:** FAIL → **Step 4:** implementace → **Step 5:** PASS.
- [x] **Step 6:** `docs/code/village-trade.md` (nová sekce „Obchod skupiny – ceny“, odkaz na `groups.md`), `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs && npm run test:slow` – zlatý otisk vsi beze změny. Commit `feat(game): ceny a nabídka obchodu skupiny ve vsi`.

**Hotovo – odchylky:** (11. 12. 2026) Jeden commit s Úlohou 1. `groupTradeGoods` vynechává i seno a zlato; kromě plánovaných důvodů přibyl u `bad-order` i prázdná objednávka, totéž zboží na obou stranách, víc než skupina nese a prodej pod jednu minci bez nákupu (ves by dala nulu). `carried` obsahuje i jídlo na cestu (rozhodnutí Otázky 1). Zaokrouhlení nenese helper z `market-coins.ts` (ten je vázaný na košíky stran), znovu použito jen pravidlo (nahoru platí rod, dolů ves) a šum `1e-9`. Test `nothing-offered` je v samostatném `group-trade-empty.test.ts` (mock `marketStance`), protože fixtury vsi vždy něco shánějí. `test:slow` nespuštěn (doména nemění simulaci vsi).

---

### Úloha 3: Skupina – nosnost a příkaz `trade` v kroku výpravy

**Files:**

- Create: `packages/game/src/domain/war/journey-trade-load.ts` – `carriedForTrade(s, groups): TradeGoods` (kořist `lootFood` + `lootKg` po druzích, `JourneyHerd.goods` bez lidí, dobytka, vozů, mincí a zlata **a jídlo na cestu `foodKg` jako obilí** – Otázka 1), `roomForPurchase(s, groups): number` (volné kg lidí hloučků – `roomOf` – a vozů – `CARTS.loadKg − foodKg − lootKg`), `loadPurchase(s, groups, bought): boolean` (jídlo do `foodKg`, zbytek `loadGoods`, ostatní kg do `JourneyHerd.goods`; vrací false a nic nemění, nevejde-li se), `unloadGoods(s, groups, sold): void` (z nosičů v opačném pořadí, `lootFood` poměrně jako `spendLoot`, `herd.goods`)
- Create: `packages/game/src/domain/war/journey-trade.ts` – `tradeAtVillage(s, command, ctx, out)`: najde hlouček, ověří stojí / neangažovaný / ne zajatec / ne dezertér (`busy`), ves z `ctx.world.landscapeOf(cell).villageIds[0]` (jako `refillOnRoad`), rod z `alarmOf` (null – `MissingData` s vsí), válka z `ctx.world.enemyHouses`, stav vsi `villageAt(hostId, s.day)` (null → `MissingData`; `villageGone` → odmítnout), mince rodu z `houseVillagesOf` + `villageAt` (domovská ves hloučku první, pak podle id), `quoteGroupTrade` (Úloha 2), kontrola `maxCoins` (cena přesáhla viděnou → odmítnout), `loadPurchase` / `unloadGoods`, události do schránek (Úloha 4: `group-trade`, `group-trade-paid`, `group-trade-earned` s `ref` `journey:<id>:<takt>:<n>`) a upozornění `group-traded` / `group-trade-refused` (`CampaignNotice`)
- Modify: `war/journey-types.ts` (`JourneyCommand` – `{ kind: 'trade'; people?: number[]; hostId: string; give: TradeGoods; wants: TradeGoods; maxCoins: number }`; `CampaignNoticeKind` v `campaign-types.ts` – `'group-traded' | 'group-trade-refused'`), `war/journey-parties.ts` (`applyCommand` – `case 'trade'`), `war/campaign-types.ts` (`CampaignWorld.houseVillagesOf?(villageId): readonly string[] | null` – vsi rodu vsi `villageId` včetně jí; null – svět je nenačetl, krok čeká jako u `alarmOf`)
- Test: `packages/game/src/domain/war/__tests__/journey-trade.test.ts`, `journey-trade-load.test.ts`

- [ ] **Step 1: Testy** (FAIL) – nosnost: `koupené jídlo jde do foodKg nejvýš do volného místa`, `koupený vosk a železo jdou jako kořist (lootFood / herd.goods)`, `nevejde se – nic se nenaloží a příkaz je odmítnut celý`, `prodej kořisti ubere nosiče od posledního, lootFood poměrně`, `prodej jídla na cestu ubere foodKg až po kořisti a nákladu`, `mince z herd.goods se neprodávají ani nepřičítají`; příkaz: `stojící hlouček u cizí vsi koupí jídlo – zboží ve skupině, mince z domovské vsi`, `nestačí domovská ves – další vsi rodu`, `rod nemá mince – refused`, `ves ve válce s rodem výpravy – refused`, `hlouček v pohybu / v boji / zajatec / dezertér – refused`, `cena se změnila nad maxCoins – refused`, `ves zanikla – refused`, `obchod s vlastní vsí rodu – ves neplatí sama sobě`, `ves jiného vazala téhož pána – obchod ano, jídlo zdarma dál ne`, `prázdná objednávka nic`; `vcelku = po kouscích (1 / 7 / 40 taktů, JSON)`; starý bod bez příkazu – beze změny (zlatý otisk výpravy).
- [ ] **Step 2:** FAIL → **Step 3:** implementace (mutuje jen stav výpravy a `out`; žádné I/O, žádné `Date.now()`) → **Step 4:** PASS.
- [ ] **Step 5:** `docs/code/journey.md` (nová sekce „Obchod skupiny ve vsi“ – příkaz, nosnost, mince; odkaz z Jídlo skupiny), `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs && npm run test:slow`. Commit `feat(game): obchod skupiny ve vsi – příkaz a nosnost`.

---

### Úloha 4: Schránka vsí – odečet mincí, zboží a kronika

**Files:**

- Modify: `packages/game/src/domain/village/core/inbox.ts` (těla `{ kind: 'group-trade'; journeyId; give: TradeGoods; take: TradeGoods; coins: number }` – hostitel: ubere `take` nejvýš z toho, co má (`addGood` záporně po `villageGoodStock`), přidá `give`, mince `coins` (kladné přibudou, záporné ubudou nejvýš na 0); `{ kind: 'group-trade-paid'; journeyId; coins: number }` – mince ubudou nejvýš na 0 (`tollSpent` jako vzor); `{ kind: 'group-trade-earned'; journeyId; coins: number }` – přibudou; zápis kroniky `group-trade` pro obě strany; `default: unknownBody` musí zůstat kompletní), `types/types-chronicle.ts` (`ChronicleEvent` – `group-trade` { `villageId`, `sold`, `bought`, `coins` }), tělo schránky v `types-*` podle místa `VillageEventBody`
- Create: `packages/game/src/domain/village/trade/group-trade-apply.ts` – `applyGroupTrade(state, day, body): ChronicleEvent[]` (hostitel), `payGroupTrade`, `earnGroupTrade`
- Test: `packages/game/src/domain/village/core/__tests__/inbox.test.ts`, `trade/__tests__/group-trade-apply.test.ts`

- [ ] **Step 1: Testy** (FAIL) – `hostitel dostane zboží a mince, ubere prodané`; `hostitel už zboží nemá (jiná skupina týž den) – ubere nejvýš, co má`; `rod zaplatí – mince ubudou nejvýš na 0, zbytek nikomu`; `domovská ves dostane mince za prodej`; `týž ref podruhé nic (idempotence schránky)`; `kronika hostitele i domovské vsi`; `ves bez market / coins – bez pádu`; součet mincí všech vsí nikdy nevzroste (invariant); `zaniklá ves nic`; stará těla beze změny.
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS (`unknownBody` exhaustivní, `npm run typecheck`).
- [ ] **Step 5:** `docs/code/world.md` (schránka vsi – nová těla), `docs/code/news.md` (kronika), `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs && npm run test:slow`. Commit `feat(game): schránka vsi – mince a zboží z obchodu skupiny`.

---

### Úloha 5: Use-case – příkaz, ověření a načtení vsí do kroku

**Files:**

- Modify: `packages/game/src/application/expedition.ts` (`ExpeditionCommand` – `{ kind: 'trade'; hostId: string; give: TradeGoods; wants: TradeGoods; maxCoins: number }`; `verifyTrade` vedle `verifyAttack` – hlouček stojí a patří hráči (`commandable`), neangažovaný, ne zajatec / dezertér / NPC (`npcLedRefusal`), stojí na mapě vsi `hostId` (`mapOn`), rod vsi není ve válce s rodem hráče (`wars.activeBetween`), tvar objednávky; nové odmítnutí `ExpeditionRefusal` – `'trade-bad'`, `'trade-not-here'`; ostatní důvody (cena, mince, nosnost) rozhodne až krok výpravy, protože stav vsí jde ke dni), `carryOut`/`bodyOf` – záměr `trade` pro hlouček `chosenMembers`)
- Create: `packages/game/src/application/group-trade.ts` – `groupTradeQuote(deps, input: { playerId; villageId; people: number[]; hostId }) → { prices, sells, buys, carried, coins (rod celkem), room } | { refused }` (jen čtení; použije `groupTradeOffer`, `carriedForTrade`, `roomForPurchase` a vsi rodu hráče – `PlayerVillagesDeps`)
- Modify: `packages/game/src/application/step-journeys.ts` (`loading.houseVillagesOf` jako `foodHousesOf` – vsi rodu výpravy z `VillageRepository` / `HouseRepository`, jen když výprava nese příkaz `trade` v záměrech – `needsTrade(current, intents)` jako `needsWars`; `loading.enemyHouses` už se načítá pro války)
- Test: `packages/game/src/application/__tests__/expedition-trade.test.ts` (příkaz, odmítnutí), `step-journeys-trade.test.ts` (worker – skutečné schránky: ves rodu, ves pána, ves vazala, ves ve válce, doplnění zdarma vedle obchodu)

- [ ] **Step 1: Testy** (FAIL) – `hráč dá Obchod stojící skupině – záměr trade`; `cizí hlouček, hlouček v pohybu, ve válce, zajatec – odmítnuto`; `podvržené hostId (ne ves na mapě skupiny) – trade-not-here`; `ves ve válce – not-at-war`-ekvivalent `at-war` bez změny stavu; `náhled: ceny, nabídka, co skupina nese, mince rodu, volné místo`; worker: `obchod provedený krokem – mince ubudou domovské vsi, ves hostitele dostane mince a zboží, skupina nese koupené`, `dvě skupiny téhož rodu u téže vsi v jednom dni – hostitel ubere nejvýš, co má`, `jídlo zdarma ve vsi pána + obchod v téže vsi`, `ves jiného vazala téhož pána – zdarma nic, obchod ano`, `ves vlastního rodu – ves neplatí sama sobě`.
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [ ] **Step 5:** `docs/code/journey.md` (Vyslání / Rozkazy – příkaz `trade`, náhled), `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`; `npm run test:db` (adaptér schránky se nemění – ověřit). Commit `feat(game): příkaz Obchod skupiny a náhled ceny`.

---

### Úloha 6: Pohled skupiny

**Files:**

- Modify: `packages/game/src/application/expedition-view.ts` (`PartyView.trade?: { villageId: string; name?: string; houseId: string | null } | undefined` – ves na mapě skupiny, se kterou smí obchodovat; chybí – skupina nestojí, není u vsi, ve válce, zajatec; důvod odmítnutí `tradeWhy?` pro tooltip), `application/journey-view.ts` (`carriedKg` – kolik skupina nese a kolik se vejde, ukáže web u ikony; `foodDays` už je)
- Test: `packages/game/src/application/__tests__/expedition-view.test.ts`, `journey-view.test.ts`

- [ ] **Step 1: Testy** (FAIL) – `stojící skupina u vsi vlastního rodu má trade`; `u vsi ve válce – tradeWhy`; `v pohybu / bez vsi na mapě / zajatec – bez trade`; `nesená kořist a volné místo v pohledu`; `starší bod bez polí – beze změny`.
- [ ] **Step 2:** FAIL → **Step 3:** implementace → **Step 4:** PASS.
- [ ] **Step 5:** `docs/code/journey.md` (Rozkazy a pohled), kontroly, commit `feat(game): pohled skupiny – ves, kde smí obchodovat`.

---

### Úloha 7: Web – tlačítko Obchod, dialog Dáš / Dostaneš, kronika

**Files:**

- Create: `apps/web/components/game/hud/GroupTrade.tsx` – dialog (`Dialog`, `Stepper`, `Tooltip`, `GoodIcon` – vzor `MarketPanel.tsx` sloupce Dáš / Dostaneš; ceny dne ikonou vah jako `PricesLine`; Dáš = co skupina nese (kořist, náklad), Dostaneš = nabídka vsi; řádek rozdílu v mincích „platí rod / platí ves“ s ikonou mince; důvod odmítnutí u kurzoru; potvrzení pošle `trade` s `maxCoins` = vidění cena)
- Modify: `apps/web/components/game/hud/ExpeditionButtons.tsx` + `lib/expedition-buttons.ts` (tlačítko Obchod jen když `PartyView.trade` – ikona vah; zašedlé s důvodem `tradeWhy`), `components/game/hud/selection/expedition.tsx` (`GroupBody` – tlačítko), `components/game/village-game/use-expedition-orders.ts` (otevření dialogu, odeslání), `lib/expedition-input.ts` (`parseCommand` – `{ kind: 'trade', hostId, give, wants, maxCoins }` s přísným tvarem: jen konečná nezáporná čísla, jen povolené zboží z `groupTradeGoods`, bez dalších klíčů), `app/game/actions/journey.ts` (+ re-export v `actions.ts`) – server action `groupTradeQuoteAction` (volá `groupTradeQuote`, žádná logika), `lib/village-view-chronicle.ts` („Skupina z {ves} obchodovala – prodala …, koupila … za N mincí.“; u domovské vsi „Rod platil za obchod skupiny N mincí.“), `lib/village-notices.ts` (`group-traded`, `group-trade-refused` s větou důvodu), `lib/trade-names.ts` (jen je-li třeba)
- Test: `apps/web/lib/__tests__/expedition-input.test.ts`, `apps/web/components/game/hud/__tests__/GroupTrade.test.tsx`, `lib/__tests__/village-notices.test.ts`, test kroniky vedle `village-view-chronicle.ts`

- [ ] **Step 1: Testy** (FAIL) – `parseCommand` přijme platný `trade` a odmítne cizí zboží, necelé kusy, záporná čísla, přebytečné klíče, chybějící `hostId`; dialog: ukáže jen nesené a nabízené zboží, spočítá rozdíl v mincích stejnou funkcí z jádra (žádný vlastní výpočet ceny v komponentě – ukazuje, co vrátil náhled), zašedlé Potvrdit s důvodem při překročení nosnosti, nabídky vsi či mincí rodu; po potvrzení pošle příkaz s `maxCoins`; tlačítko Obchod jen u skupiny se `trade`; upozornění a kronika.
- [ ] **Step 2:** FAIL → **Step 3:** implementace (bez popisků a průvodce – ikony s čísly, slova v `Tooltip`, mimo hlavičky Dáš / Dostaneš) → **Step 4:** PASS.
- [ ] **Step 5:** `docs/code/web-ui.md` (Ovládání – Obchod skupiny), `docs/code/journey.md` (Web), `npm run typecheck && npm run lint && npm run test && npm run format:check && npm run check:docs`. Commit `feat(web): Obchod skupiny ve vsi`.

---

### Úloha 8: e2e

**Files:**

- Create: `apps/web/e2e/group-trade.spec.ts` (projekt `worker` v `playwright.config.ts`; vzor `group-raid.spec.ts`, `wooden-fire.spec.ts`, zápis stavu vsí a rodů jako ostatní e2e skupin)

- [ ] **Step 1:** Test 1 – hráč A s mincemi ve vsi, skupina stojí na mapě vsi pána B (zápisem dohoda): tlačítko Obchod → dialog ukáže ceny dne a nabídku B; koupí jídlo; po kroku workeru je jídlo ve skupině (panel – číslo u obilí), vsi A ubylo mincí, vsi B přibylo; upozornění „Skupina obchodovala“; kronika obou vsí. Snímek do `E2E_SHOTS_DIR`.
- [ ] **Step 2:** Test 2 – ves cizího rodu ve válce: tlačítko Obchod zašedlé s důvodem; skupina u vsi vazala jiného vazala téhož pána: jídlo zdarma nic, Obchod koupí.
- [ ] **Step 3:** Test 3 – rod nemá mince / nevejde se: Potvrdit zašedlé s důvodem a nic se nezmění.
- [ ] **Step 4:** Jen svůj spec sériově – PASS dvakrát po sobě; `docs/code/web-ui.md` (e2e); commit `test(web): e2e obchodu skupiny ve vsi`.

---

## Co se oproti dnešku změní

- **Panel skupiny** má tlačítko Obchod u vsi, se kterou není rod ve válce: Dáš / Dostaneš za ceny vsi toho dne, hned (bez tržního dne a cesty).
- **Platba:** mince nese rod, ne skupina – částka se odečte z mincí rodu (napřed domovská ves), prodávající ves dostane mince do svých; mince za prodej jdou domů. Skupina platí i nesenou kořistí a nákladem.
- **Kronika a upozornění** obou vsí o obchodu skupiny.
- **Beze změny:** jídlo zdarma ve vsích rodu, pána a vazalů (doplnění po cestě); tržní den, výprava na trh a mincovní fáze; kořist, útok a nosnost; hra za skupinu nenakupuje.

## Otázky pro Martina

Plán počítá s doporučením (návrh Clauda), dokud Martin neodpoví.

1. ~~**Smí skupina prodat i jídlo, které nese na cestu (obilí k jídlu lidí)?**~~ **Rozhodnuto (návrh Clauda 11. 12. 2026, Martin smí vetovat): ano** – je to rozhodnutí hráče, hra nepřidává mez navíc (Martin 13. 11. 2026 – žádné vlastní meze); hlad je důsledek hráčovy volby. Úlohy 2–3 to zahrnou (`foodKg` se smí prodat). Dnes plán prodává jen kořist a náklad; jídlo na cestu se neprodává, koupit ho smí. Příklad ze hry: skupina má 10 dní obilí na cestu a u cizí vsi by si ho chtěla vyměnit za železo – s doporučením to nejde, železo si koupí za mince rodu nebo za kořist. **Doporučení:** neprodávat – skupina by si tím sama způsobila hlad a dezerci (bod 4 jídla skupiny).
2. ~~**Platí za zboží skupiny ves z vlastních mincí?**~~ **Rozhodnuto (návrh Clauda 11. 12. 2026, Martin smí vetovat): ano** – zrcadlo bezhotovostního nákupu (Martin 11. 12. 2026), nejvýš do mincí vsi. Na trhu ves normálně mincemi neplatí (jen prodává a vyměňuje zboží za zboží). U Obchodu skupiny by ves, která chce kořist skupiny, musela dát mince; nemá-li je dost, odmítne a hráč musí vzít zboží místo mincí. **Doporučení:** ano, z vlastních mincí nejvýš do jejich zásoby – jinak by skupina kořist (víno, vosk) nikde neprodala a mince za prodej (Martin: „Mince, které skupina za prodej dostane, jdou do domovské vsi“) by nikdy nevznikly.
