# Cesty ke stavbám – implementační plán

> **Stav 11. 12. 2026 (audit proti kódu):** všechny úlohy jsou ve hře; nezaškrtnutá políčka níž jen nikdo neodškrtl.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cesta ve vsi vzniká jen ke stavbě se vchodem – vyšlape se už během její stavby (odbočka z nejbližší cesty sítě s křižovatkou) a zarůstá jen se zánikem stavby; vyšlapanost, měsíční vznik cest z ní, úklid souběžných cest a pěšiny dne zmizí. Lidé pak chodí po síti cest a mimo ni jen poslední kus k cíli; vzdálenosti práce i postavy ve scéně se počítají ze sítě a hledání tras pro každou domácnost zmizí (Úlohy 8–14).

**Architecture:**

- **Cesta ke stavbě** (`paths/site-roads.ts`): po prvním dni práce na stavbě se vchodem (`Construction.done > 0`) najde Dijkstra na mřížce chodců (tytéž ceny kroku jako hledání tras) nejrychlejší chůzi od vchodu staveniště k nejbližší buňce živé pevné cesty; z buněk vznikne vyšlapaná cesta `formRoad` s napojením do `ATTACH_M` (rozdělí cestu sítě) a křižovatky dopočítá `updateJunctions`. Cesta nese `Road.siteId` (id stavby), s dokončením `Road.to` (klíč stavby, např. `dwelling:42`). Stavba se zkusí jednou (`Construction.siteRoadDone`).
- **Držené cesty** (`paths/held-roads.ts`): cesta s `to` stojící stavby, se `siteId` živé stavby nebo starší cesta končící u vchodu hotové stavby je připnutá; ostatní cesty se oklešťují od volných konců (konec bez jiné živé cesty) – co zbude, je držené. Stav cest (`settleRoadCondition`) už neplyne z provozu tras: držená cesta je plná, nedržená klesá o udržovací práh druhu za den (vyšlapaná zmizí za 5, upravená za 15, vozová za 30 let – `ROAD_DECAY` beze změny).
- **Slabá stopa je jen vzhled:** pohled (`village-view-roads.ts`) dá cestě se `siteId` krytí podle postupu stavby přes existující `SceneRoad.fade` – scéna se nemění, chodí se po ní rychleji od prvního dne (je to pevná vyšlapaná cesta).
- **Měsíční kontrola** zůstane jen: sčet návštěv a stavu cest (`settleVillageRoads`), zánik kusů na nule (`cutDeadRoads`), kusy pod stavbou (`abandonBlockedStretches`) a křižovatky. Vyšlapanost (`roads.wear`), vznik cest z ní, úklid sítě (souběžné cesty, copánky, pahýly, cesty k vchodům) a pěšiny dne (pohled i scéna) se smažou. Trasy a čas chůze zůstávají.
- **Převod** `building-paths` na konci `VILLAGE_MIGRATIONS`: smaže data vyšlapanosti, cestám končícím u vchodu hotové stavby dá `to`, rozestavěným stavbám `siteRoadDone` – cesty bez stavby pak zarůstají podle druhu.
- **Místa bez stavění** (`paths/village-places.ts`, Úloha 9 – Martin 5. 12. 2026): místo pro vodu a lesní místo (neviditelné stavby) a rudiště kováře jsou stavby s cestou – klíče `water:<id>`, `forest:<id>`, `ore:<id obydlí kováře>@<den>` ve `villageEntrances` a `standingBuildingKeys`; cesta k nim vznikne hned plná (nic se nestaví). Lesní místo se posune, když les ustoupí (práh `FOREST_PLACE.moveM`), stará odbočka zarůstá jako ke stržené stavbě. K poli, sadu a vinici dál od vsi vede cesta k nejbližšímu okraji (`paths/field-roads.ts`, Úloha 10).
- **Chůze po síti** (`paths/last-legs.ts`, `paths/network-walk.ts`, Úlohy 8 a 11 – pravidla 6 a 7): **mapa posledních kusů** = jedna Dijkstra po mřížce chodců (táž jako hledání tras – voda bez brodu, svah nad `CLIMB_SLOPE`, ploty, domy, překážky; skutečné rychlosti, bez zvyku) ze všech buněk živých pevných cest najednou; cena kroku je souměrná (průměr buněk), takže hledání od sítě ven je hledání od každého cíle k síti – každá buňka okna zná cenu posledního kusu, směr k síti a buňku sítě, kam dojde. Cíl z víc buněk (pole, sad a vinice jako celek – paths.md, Stálé trasy, pravidlo 2; kraj mapy; okraj lesa) bere buňku s nejkratším kusem. Chůze = od dveří po grafu os živých cest (Dijkstra – `walkGraph` jen s cestami) k napojení cíle + poslední kus (+ po poli ke středu dílu). Mapa a síť jsou v paměti podle otisku `walkLayoutKey`, nic z toho se neukládá.
- **Uložené trasy zmizí** (Úloha 13): síť je ve stavu (`roads`), poslední kusy se dají kdykoli spočítat z mapy, proto `VillageState.routes.list` (trasa každé domácnosti ke každému cíli) odpadne i se sléváním tras, pořadím domácností, dvěma koly a zvykem 1,25. Ve stavu zůstane otisk a den přepočtu, otisk obsazenosti a návštěvy staveb za den (`visits` – chátrání, abandonment.md) a vzdálenosti jako dnes (`walkDistanceM`, `waterWalkM`, `forestWalkM`, `OreSite.walkM`).
- **Scéna** (Úloha 12): pohled pošle se změnou otisku směry k síti po buňkách okna (kódované, ne trasy) a vstupní buňky polí, sadů a vinic; prohlížeč najde cestu po grafu os od dveří k napojení (týmiž funkcemi jádra) a dál jde po směrech posledního kusu – jedno rozhodnutí (paths.md, pravidlo 2) zůstává: mapu počítá server.

**Tech Stack:** TypeScript 6 (strict), `packages/game` (doména, deterministická vrstva `paths/`, Vitest), `apps/web` (pohled, scéna Babylon.js – jen ubírání kódu), Playwright e2e.

**Spec:** `docs/design/building-paths.md` (schváleno Martinem 5. 12. 2026; Chůze po síti – pravidla 6 a 7, rozhodnutí o rudišti, místě pro vodu, okraji pole, sadu a vinice a lesním místě). Kontext: `docs/design/paths.md` (Pravidla, Vyšlapanost a vznik cesty, Zarůstání, Síť – kotvy, pahýly a úklid, Křižovatky, Vchody, Stavba přes cestu), mapa kódu `docs/code/village-roads.md`, `docs/code/village-core.md` (Převody starších vsí, Zlatý otisk), `docs/code/web-ui.md` (Trasy a vyšlapanost se doručují jen při změně), `docs/code/scene.md`.

## Výchozí měření (5. 12. 2026)

Sedm vsí testovacího světa z `bohemia_play` (den ≈ 3 747, 15–22 lidí) – výpis jen čtením (`BEGIN READ ONLY`), načtení use-casem `updateVillage` (převody jako web a worker), dopočet jednoho roku vcelku; podíl funkcí inkluzivně z profilu V8 (`node:inspector`, vzorek 200 µs). Měřeno 5. 12. 2026 19:32–19:33 bez testů jiných agentů, zátěž 3,5 → 2,8 (10 jader). Skript a výpisy: scratchpad `paths-perf/` (`dump.ts`, `measure.mts`, `out.txt`), ne v repu.

| Ves                 |    Rok vsi | Měsíční kontrola |   Z toho zmizí¹ | `wearRoadDue` | vznik `formRoadsKept` | úklid `tidyMonth` | sčet vyšlapanosti² | Trasy a chůze³ | Pěšiny ve scéně⁴ |
| ------------------- | ---------: | ---------------: | --------------: | ------------: | --------------------: | ----------------: | -----------------: | -------------: | ---------------: |
| Cestice (239 úseků) |      9,8 s |           20,9 % |     20,5–21,5 % |         3,5 % |                 6,8 % |             9,4 % |              0,7 % |           40 % |  9,3 ms / 6,8 kB |
| Meandr              |      3,2 s |           10,3 % |      9,7–11,8 % |         5,7 % |                 0,9 % |             1,8 % |              1,8 % |           38 % |  6,1 ms / 5,3 kB |
| Niva                |      1,3 s |            7,9 % |       7,2–8,8 % |         3,8 % |                 0,0 % |             2,1 % |              1,0 % |           16 % |  2,1 ms / 2,0 kB |
| Poříčí              |      2,8 s |           13,7 % |     13,1–14,6 % |         5,5 % |                 0,8 % |             5,7 % |              1,0 % |           36 % |  4,2 ms / 3,9 kB |
| Průsmyk             |      7,6 s |           13,1 % |     12,6–16,2 % |         4,6 % |                 2,3 % |             1,5 % |              3,5 % |           54 % |  7,8 ms / 7,2 kB |
| Soutok (224 úseků)  |      4,5 s |            7,6 % |       7,2–7,9 % |         3,6 % |                 0,6 % |             2,7 % |              0,3 % |           56 % |  4,5 ms / 4,1 kB |
| Suchdol             |      4,4 s |           15,4 % |     15,2–18,7 % |         7,1 % |                 3,4 % |             1,3 % |              3,7 % |           52 % |  9,5 ms / 9,5 kB |
| **Celkem**          | **33,6 s** |       **14,5 %** | **14,1–16,1 %** |               |                       |                   |                    |       **46 %** |                  |

¹ Měsíční kontrola a denní práce do vyšlapanosti bez toho, co zůstává (zánik `cutDeadRoads`, kusy pod stavbou, křižovatky, stav cest, návštěvy); rozpětí podle toho, kolik sčtu `settleVillageWear` běží v měsíční kontrole a kolik před přepočtem tras. ² `trafficField` + `settleWear` + `trafficOnRoads`. ³ `refreshWalkDistancesSteps` – přepočet tras a vzdáleností chůze, zůstává (nepřímo se změní: síť už nebere vyšlapanost). ⁴ Za každé přestavění v prohlížeči: `routeLinesOf` + `dayPathRibbons` ×2 + `dayPathTrack` (čistý TS, bez stavby meshů v Babylonu) / velikost `wear.cells` v pohledu vsi.

Závěr: vyšlapávání a úklid sítě berou ≈ 14–16 % dopočtu roku vsi (7–22 % podle vsi; nejvíc tam, kde je hodně úseků), pěšiny dne ve scéně 2–10 ms na přestavění a 2–10 kB pohledu. Nově přibude hledání odbočky – jedna mřížka a Dijkstra na stavbu se vchodem (pár za rok). Největší zbývající část je přepočet tras a chůze (46 %) – ten s chůzí po síti (Úlohy 8–14) nahradí jedna mapa posledních kusů a hledání po grafu os cest se změnou mapy. Vzdálenosti „před“ pro srovnání jsou ve výpisech vsí (`paths-perf/data/*.json` – `walkDistanceM`, `waterWalkM`, `forestWalkM` ze 5. 12. 2026).

## Otázky pro Martina

Každá úloha, kterou otázka mění, platí bez odpovědi podle sloupce „Bez odpovědi“ (doslovný návrh nebo doporučení); odpověď jen přidá podmíněnou úlohu nebo jeden krok.

**Otázky 1–4 rozhodl Martin 5. 12. 2026 podle doporučení** („Zadej to subagentovi“ – building-paths.md, Rozhodnutí Martina): Úlohy 15 a 16 platí bez podmínky, Úloha 3 bere doporučení Otázek 2 a 3. Otevřené jsou Otázky 5–10 (chůze po síti a místa bez stavění).

| #   | Otázka                                                                                                                                                                                                                           | Doporučení                                                                                                                                                                                                                                                                                                                                           | Bez odpovědi                                                   | Úloha                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- | ----------------------------------------- |
| 1   | Kostel, molo, lom a most dnes vchod nemají (vchod mají obydlí a dílny, dvorec, hřbitov, ohrada, humno, modla, svatyně) – mají dostat cestu ke stavbě? A milíř v lese a obilné jámy?                                              | Kostel, molo a lom ano (chodí se k nim – dostanou vchod: kostel průčelím, molo koncem na břehu, lom okrajem výchozu u vsi), most cestou k bližšímu konci; milíř a jámy ne (milíř je dočasný v lese, jámy leží u obydlí)                                                                                                                              | jen dnešní vchody (návrh: „dnešní vchody staveb“)              | 15                                        |
| 2   | Nová ves nemá žádnou cestu – kam se napojí stavby, než nějaká vznikne?                                                                                                                                                           | První stavba vsi cestu nemá; další se napojí na nejbližší cestu, a dokud žádná není, na vchod nejbližší stojící stavby (tak vznikne první kus sítě)                                                                                                                                                                                                  | doporučení                                                     | 3                                         |
| 3   | Hráč zruší rozestavěnou stavbu se slabou stopou – zaroste stopa za plných 5 let jako vyšlapaná cesta?                                                                                                                            | Ne – za tolik, kolik jí stavba dala (stavba v pětině → stopa zaroste za rok); plynule bledne dál z té síly, jakou měla                                                                                                                                                                                                                               | 5 let (doslovně pravidlo 3)                                    | 3 (jeden krok)                            |
| 4   | Stavba postavená přes cestu: kus pod ní dnes zmizí do roka a objížďku vyšlapali lidé chůzí – to teď nebude. Má vzniknout objížďka?                                                                                               | Ano – objížďka kolem staveniště se vyšlape během stavby jako cesta ke stavbě (od jednoho konce přerušené cesty k druhému); bez ní zůstane cesta přerušená                                                                                                                                                                                            | cesta zůstane přerušená, oba kusy drží stavby, ke kterým vedou | 16                                        |
| 5   | Pole, sad a vinice „dál od vsi“ dostanou cestu k nejbližšímu okraji (Martin 5. 12. 2026) – od kolika metrů je to „dál“ a kdy cesta vznikne? Příklad: pole za humny 20 m od cesty ke stodole, a pole za potokem 300 m od vsi      | Cesta, když je poslední kus od sítě k nejbližšímu okraji delší než 50 m (`FIELD_ROAD.minM` v `rules-roads.ts` – blíž je pole „za humny“ a cesta by byla jen pahýl); vede k okraji, kam je od sítě nejblíž, a vyšlape se prvním dnem práce na zakládání pole (sad a vinice prvním dnem výsadby); zrušením pole zaroste jako cesta ke stržené stavbě   | doporučení                                                     | 10                                        |
| 6   | Místo pro vodu (neviditelná stavba – Martin 5. 12. 2026) – kolik jich ves má a kde? Příklad: dlouhá ves podél potoka, dům na jejím konci má potok 40 m za humny, místo pro vodu je u dvorce 250 m po cestě                       | Jedno pro ves, u vody nejblíž vsi (nejkratší poslední kus od sítě – jako lesní místo); založí se, jakmile ves má první stojící stavbu, a nehýbe se (voda neustupuje) – i dům na konci vsi chodí k němu. Jiná možnost: další místo pro dům, kterému je jiná voda o víc než 30 % blíž (jako dnes pochůzka – `GOAL_SLACK`) – víc cest k vodě vedle sebe | doporučení                                                     | 9                                         |
| 7   | Hliniště hrnčíře – je stavba s cestou jako rudiště?                                                                                                                                                                              | Ano – hliniště je týž druh místa jako rudiště (`OreSite`, u vody či mokřiny, kope se tam stejně)                                                                                                                                                                                                                                                     | jen rudiště (doslovně)                                         | 9                                         |
| 8   | Dům bez cesty – odkud se chodí? (první stavba nové vsi – Otázka 2; vchod, ke kterému se cesta nenašla – za vodou bez brodu; stavby bez cesty ve starých vsích – pravidlo 5)                                                      | Od dveří bez cesty k nejbližší cestě (týmž hledáním jako poslední kus), dál po síti a posledním kusem; dokud ves žádnou cestu nemá, od dveří rovnou k cíli                                                                                                                                                                                           | doporučení                                                     | 11                                        |
| 9   | Kdy se chůze přepočítá po změně staveb, polí a cest – hned, nebo dál 1. den dalšího měsíce (Martin 8. 11. 2026 „a“)? Příklad: dokončí se cesta k novému domu 3. května – chodí po ní rodina rychleji hned, nebo až od 1. června? | Hned v den změny – měsíční čekání šetřilo hledání tras všech domácností, to s chůzí po síti odpadne; pravidlo 7 „ne každý měsíc“                                                                                                                                                                                                                     | 1. den dalšího měsíce jako dnes                                | 11                                        |
| 10  | Mají i vozy jezdit jen po cestách a mimo ně jen posledním kusem?                                                                                                                                                                 | Ne, beze změny – odhad vozu v simulaci už jede po pevných cestách a rovně (`villageCartEstimates`), přesná trasa vozu ve scéně po mřížce vozu (svah, zatáčení, vozová cesta), roční síť vozů 1. 11. dál určuje příznak vozové cesty; pravidlo 6 mluví o lidech                                                                                       | beze změny                                                     | – (úloha se dopíše jen po odpovědi „ano“) |

Rozhodnutí bez dopadu na pravidla – **návrh Clauda** (zapsat do `building-paths.md`, sekce Implementace):

- Cesta vznikne ve večer prvního dne práce (`afterWorkDay`, před dokončením staveb), takže ji má i stavba hotová za jediný den. Rychlejší chůze po ní se do vzdáleností práce promítne s přepočtem tras jako u každé změny cest – 1. den dalšího měsíce (Martin 8. 11. 2026 – změna mapy tras počká na nový měsíc; s odpovědí „hned“ na Otázku 9 od Úlohy 11 v den změny).
- Stopa: krytí = postup stavby (`done / cost`) po desetinách, nejméně 0,2; s ostatním blednutím (`fade`) se bere menší.
- Kam se odbočka napojí: k buňce kterékoli živé pevné cesty (i zemské stezky a vozové); vede-li cesta už do `ROAD_ANCHORS.entranceM` od vchodu, nic nevznikne. Kratší než `ROAD_ACCESS.minM` nevznikne. Nenajde-li se chůze (vchod za vodou bez brodu, v ohradě), cesta nevznikne a stavba se nezkouší znovu.
- Držení cesty se posuzuje při sčtu (1. den v měsíci a před přepočtem tras) za celý interval – stavba spadlá uprostřed měsíce zarůstá od jeho začátku (rozdíl ≤ 30 dní z 5 let). Okruhy mezi křižovatkami zůstávají (nemají volný konec).
- Spojování cest v uzlu (`mergeRoadChains`) nespojí cesty s různým `siteId` / `to` – jinak by stopa nebo držení přešlo na cizí kus.
- Provoz tras ani jízdy vozů už stav cesty nedrží (pravidla 2, 3 a 5 návrhu). Příznak vozové cesty z jízd (`markCartRoads`) a čísla jízd zůstávají.
- Slévání tras uvnitř jednoho hledání (`addTrip` – čerstvě vyšlapané buňky zlevní) zůstává – je to výpočet tras; uložená vyšlapanost do hledání ani do chůze nevstupuje (čáry tras mají sílu pěšiny 0). Zůstává jen do Úlohy 13 – s chůzí po síti zmizí celé hledání tras domácností (pravidlo 7).
- Kronika: vyšlapaná cesta z chůze ani cesta k vchodu už nevzniká – nové zápisy `road-formed` nebudou (typ zůstane kvůli starým zápisům); zápisy zarůstání zůstanou.
- Rozestavěné stavby při převodu cestu nedostanou (pravidlo 5: „Stavbám bez cesty ji převod nedostaví“).
- Jednorázové přestavby sítě starých vsí (`withRoadsRebuiltSteps`, `withRoadsRepairedSteps`) a úklid ve `withRoadsV2` zmizí – stojí na vyšlapanosti a úklidu; převod nastaví jejich příznaky a cesty nechá, jak jsou.

Chůze po síti a místa bez stavění – **návrh Clauda** (technické, bez dopadu na pravidla; zapsat do `building-paths.md`, sekce Implementace):

- **Poslední kus jedním hledáním:** mapa posledních kusů je Dijkstra ze všech buněk živých pevných cest (bez opuštěných) po mřížce chodců – protože cena kroku je souměrná (`stepCost` = průměr ceny obou buněk), je to totéž jako hledat od každého cíle k síti (pravidlo 7: „jednou pro každý cíl“ – tady dokonce jednou pro všechny cíle). Remíza – nižší index předchůdce (jako `siteRoadAxis`). Mřížka i ceny jako hledání tras dnes (`villageGrid`), jen bez zvyku (`ROUTE_HABIT`) a bez síly pěšin – čas chůze je skutečný.
- **Napojení cíle** = buňka sítě, kam poslední kus dojde, a na ní nejbližší bod osy živé cesty (`RoadAttach` – id cesty a vzdálenost po ose, remíza nižší id). Cíl z víc buněk (pole, sad, vinice, kraj mapy, okraj lesa) bere buňku s nejkratším kusem – pro všechny domy stejné místo napojení (pravidlo 6 „k místu nejbližšímu cíli“).
- **Dveře:** obydlí a stavby na síti stojí na konci své cesty (vchod do `ROAD_ANCHORS.entranceM`) – chůze začíná v napojení dveří, úsek od vchodu ke konci cesty se přičte rovně. Vzdálenosti dílů, čtverců a luk se měří od nejbližších dveří (jedna Dijkstra po grafu os ze všech dveří najednou – jako dnes „z nejbližšího obydlí“); vzdálenosti k místu pro vodu, lesnímu místu a rudišti po obydlích jedna Dijkstra od místa.
- **Díl pole, čtverec sadu a vinice:** síť k napojení celku + poslední kus k jeho vstupní buňce + rovně po poli (stálá cena pole, `groundWalkLength`) ke středu dílu či čtverce; sad a vinice jako celek jako pole (paths.md, Stálé trasy, pravidlo 2). Pole s cestou k okraji (Úloha 10) – vstup je konec té cesty.
- **Palivo a klády:** `forestWalkM` = chůze po síti k lesnímu místu (palivo se bere u okraje – jako dnes k okraji lesa); klády pro stavbu, když hromady nestačí – nejbližší dospělé stromy k lesnímu místu, chůze po síti k místu a od místa ke stromu posledním kusem (Martin 5. 12. 2026 – lesní místo i pro klády; Úloha 14). Stromy na pozemku stavby a poli (kácení při zakládání) zůstávají na místě.
- **Lesní místo** = buňka okraje lesa (`PATH_FOREST_EDGE` půdy chůze) s nejkratším posledním kusem od sítě; posoudí se jen se změnou otisku mapy (překážky k 1. 11. a pole v lese v otisku jsou) a posune se, když je ten nejbližší okraj dál než `FOREST_PLACE.moveM` = **50 m** od místa – les ustoupil nebo zarostl; menší posun nic nedělá, aby z každého pokáceného kusu lesa nevznikala nová odbočka vedle staré (`rules-roads.ts`, odkaz na building-paths.md). Místa pro vodu, lesní místo a rudiště nemají stavbu – cesta k nim je od prvního dne plná vyšlapaná s `to`.
- **Klíče a stav:** `VillageState.places?: VillagePlace[]` (místo pro vodu, lesní místo – id, druh, bod, den založení); rudiště bez nového stavu – klíč z `Workshop.oreSite` dílny kováře (`ore:<id obydlí>@<den výběru>`), vyčerpané ložisko klíč ztratí a jeho odbočka zarůstá. Pole, sad, vinice s cestou: `Field.roadDone?`, `Orchard.roadDone?`, `Vineyard.roadDone?` (zkouší se jednou jako stavba) a klíč `field:<id>` / `orchard:<id>` / `vineyard:<id>` drží, dokud celek stojí.
- **Jeden otisk:** `walkDistanceKey` zmizí – pěšiny do chůze nevstupují, vzdálenosti závisejí na témž co mapa (stavby, pole, sady, vinice, cesty, místa, opevnění, mosty, překážky k 1. 11.); `walkLayoutKey` je tedy otisk mapy i vzdáleností (`WALK_VERSION` `routes-v14`). Obilné jámy dál mimo otisk (poslední kus k jámě je jen dotaz do mapy). Obsazenost (`routePlacesKey`) přepočítá jen návštěvy, nic nehledá. Za povodně druhá mapa se zavřenými brody jako dnes v den, kdy voda přijde a opadne.
- **Scéna:** směry k síti jako 4 bity na buňku (8 směrů, buňka sítě, nedosažitelná), po řádcích okna, opakování zkrácená (RLE) a base64 – posílá se jen se změnou otisku (jako dnes `routesKey`); cíl měření ≤ 20 kB na vsích testovacího světa (dnes trasy 10–20 kB + vyšlapanost 2–10 kB). Bod mimo okno mapy (výjezd vojvody, cizí mapa) – dnešní odhad po pevných cestách a rovně.

## Global Constraints

- Soubory v `packages/game/src/domain/village/paths/` jsou deterministická vrstva – jen `det-math.ts`, žádné `Math.sin/cos/atan2/hypot/log` ani `**` (hlídá ESLint); žádné `Date.now()`, `Math.random()`.
- Hexagon: doména neimportuje use-casy ani infrastrukturu; web jen zobrazuje (server je jediná autorita).
- Stav vsi: nové části volitelné (`Road.siteId?`, `Road.to?`, `VillageRoads.settledDay?`, `Construction.siteRoadDone?`, `VillageState.places?`, `VillageState.placesKey?`, `Field/Orchard/Vineyard.roadDone?`, `VillageRoutes.visits?`); převod jen položkou **na konec** `VILLAGE_MIGRATIONS`, jednorázový, idempotentní, vstup nemění (každá úloha svou položkou – starší položku po sloučení neměnit).
- Determinismus: výsledek nezávisí na kouscích dopočtu (zlatý otisk „vcelku i po 37 dnech“).
- Čísla pravidel jen v `rules*.ts` s odkazem na sekci návrhu – zarůstání `ROAD_DECAY` (5 / 15 / 30 let) se nemění; vzhledová čísla stopy patří do pohledu.
- Zlaté otisky vsi (`village-golden.test.ts` `EXPECTED_YEAR_1`, `village-golden-long.test.ts` `EXPECTED_YEAR_2/3`) se smějí přepsat jen v úlohách, které mění chování (2, 3, 4, 9, 10, 11, 13, 14, 15, 16) – do 1. 1. 2027 smíme (krajina se nemění); vždy s příčinou v komentáři testu a v těle commitu. Zlaté otisky krajiny, překážek a kostry světa se měnit nesmějí; úklid (Úloha 7), čisté funkce (Úloha 8) a scéna (Úloha 12) otisk nemění.
- Nepřidávat pravidla, o která Martin nežádal; v dokumentech Martinova slova s datem, vlastní rozhodnutí „návrh Clauda“.
- Komentáře a dokumenty česky, identifikátory anglicky, krátká pomlčka „–“; Conventional Commits česky s `Co-Authored-By`.
- Před commitem `npm run typecheck`, `npm run lint`, `npm run test`, `npm run format:check`, `npm run check:docs`; u změn simulace (Úlohy 2–5, 7, 9–11, 13–16) i `npm run test:slow`; u změn pohledu a scény (Úlohy 6, 12, 13) i `npm run test:e2e`. Měřit a pouštět e2e / pomalé testy jen, když neběží testy jiných agentů (`pgrep -f "^node .*\.bin/[v]itest"`, `pgrep -f "^node .*\.bin/[t]urbo (test|run)"`, `pgrep -f "node_modules/.bin/[p]laywright test"`).
- Scéna: Babylon jen z konkrétních modulů, kreslí se jen při změně.
- Výstupy příkazů ořezávat (`| tail`), z `docs/code/` číst jen potřebnou sekci (`grep -n`).

## Review Focus

- **Stavba hotová v den zahájení** (malá modla, humno s dostatkem rukou) – cesta musí vzniknout a být rovnou plná s `to` (Úloha 3, test `stavba hotová za jediný den má plnou cestu`).
- **Vchod, který se později posune** – branka ohrady a hřbitova míří k nejbližšímu obydlí, nové obydlí ji otočí; cesta stojící stavby nesmí začít zarůstat (Úloha 2, test `cesta s to drží i po posunu branky`).
- **Stavba bez dosažitelné cesty** (za vodou bez brodu, uvnitř ohrady) – žádná cesta, žádné denní hledání znovu, žádná výjimka (Úloha 3, test `nedosažitelný vchod – bez cesty a jen jeden pokus`).
- **Dopočet po kouscích** – cesta ke stavbě, křižovatka i stav cest stejné vcelku i po kouscích (Úloha 3, test `cesta ke stavbě vcelku i po kouscích`; zlatý otisk po 37 dnech).
- **Zánik stavby na rameni křižovatky** – odbočka zarůstá, kmen a ostatní odbočky ne, křižovatka zůstane, dokud zarůstající rameno leží, a uzel se pak nespojí přes cizí `to` (Úloha 2, test `zbořené obydlí – zarůstá jen jeho odbočka`; Úloha 3, test `spojení v uzlu nespojí různé stavby`).
- **Mapa posledních kusů je deterministická** – remízy, kvantované kroky, nezávislost na pořadí cest v seznamu a na kouscích dopočtu (Úloha 8, testy `remíza – nižší index`, `výsledek nezávisí na pořadí cest`; zlatý otisk po 37 dnech v Úlohách 11 a 13).
- **Pole jako celek** – vzdálenost dílu nezávisí na stadiu dílů a napojení pole je pro všechny domy stejné (Úloha 11, test `díl pole: síť + poslední kus k poli + přes pole`).
- **Nedosažitelné** – díl za vodou bez brodu dál `unreachable`, dům bez cesty podle Otázky 8, cíl mimo okno mapy rovně (Úlohy 8, 11, 12).
- **Lesní místo se nehoupe** – malé ustoupení lesa místo neposune, velké jednou (Úloha 9, testy `lesní místo – malé ustoupení lesa místo neposune`, `les ustoupil o 80 m – nové místo, nová odbočka, stará zarůstá`).
- **Scéna = simulace** – postava jde po téže síti a témže posledním kusu, délka chůze v rozvrhu z téže trasy (Úloha 12, test `legWalker: dveře → síť → poslední kus`).

---

## Struktura souborů

| Soubor                                                                                                                                            | Co v něm bude                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `packages/game/src/domain/village/paths/building-entrances.ts` (nový)                                                                             | vchody staveb a stavenišť ze `PathVillage`, klíče stojících staveb                                   |
| `packages/game/src/domain/village/paths/held-roads.ts` (nový)                                                                                     | držené cesty – připnutí a oklešťování od volných konců                                               |
| `packages/game/src/domain/village/paths/site-roads.ts` (nový)                                                                                     | hledání osy odbočky, den cest ke stavbám, dokončení a zrušení stavby                                 |
| `packages/game/src/domain/village/paths/visits.ts` (nový, Úloha 7)                                                                                | `accrueVisits`, `withVisitsSeed` přesunuté z `wear.ts`                                               |
| `paths/road-condition.ts`, `paths/village.ts`, `paths/roads.ts`, `paths/roads-form.ts`                                                            | stav cest z držení, sčet bez vyšlapanosti, měsíční kontrola bez vzniku a úklidu, `mergeRoadChains`   |
| `core/simulate.ts`, `core/simulate-build.ts`, `buildings/cancel-construction.ts`, `core/migrations.ts`                                            | volání dne, dokončení a zrušení stavby, převod                                                       |
| `types/types-roads.ts`, `types/types-construction.ts`                                                                                             | nová volitelná pole, smazání `RoadWear` a spol. (Úloha 7)                                            |
| `apps/web/lib/village-view-roads.ts`, `village-view-scene*.ts`, `scene-routes.ts`, `scene/path-renderer.ts`, `scene/landscape-scene.ts`           | stopa v pohledu, pryč vyšlapanost a pěšiny dne                                                       |
| `packages/game/src/domain/village/paths/last-legs.ts` (nový, Úloha 8)                                                                             | mapa posledních kusů, poslední kus cíle, napojení na osu cesty, kódování směrů pro scénu (Úloha 12)  |
| `packages/game/src/domain/village/paths/network-walk.ts` (nový, Úloha 8)                                                                          | chůze po grafu os živých cest od dveří, vzdálenost = síť + poslední kus                              |
| `packages/game/src/domain/village/paths/village-places.ts` (nový, Úloha 9)                                                                        | místo pro vodu, lesní místo, rudiště (hliniště) – výběr, posun, cesta, převod                        |
| `packages/game/src/domain/village/paths/field-roads.ts` (nový, Úloha 10)                                                                          | cesta k okraji vzdáleného pole, sadu a vinice                                                        |
| `paths/village.ts`, `paths/walking.ts`, `paths/network*.ts`, `paths/routes.ts`, `paths/route-paths.ts`, `types/types-routes.ts`, `forest/wood.ts` | vzdálenosti ze sítě (Úloha 11), pryč trasy domácností (Úloha 13), kácení přes lesní místo (Úloha 14) |
| `apps/web/lib/scene/path-router.ts`, `scene/villager-plan-geometry.ts`, `village-view-scene*.ts`, `scene-routes.ts`                               | postavy po síti a posledním kusem (Úloha 12)                                                         |

---

### Task 1: Vchody staveb a držené cesty (čisté funkce)

**Files:**

- Create: `packages/game/src/domain/village/paths/building-entrances.ts`, `packages/game/src/domain/village/paths/held-roads.ts`
- Modify: `packages/game/src/domain/village/types/types-roads.ts` (`Road.siteId?`, `Road.to?`)
- Test: `packages/game/src/domain/village/paths/__tests__/building-entrances.test.ts`, `.../__tests__/held-roads.test.ts`

**Interfaces:**

- Produces:
  - `Road.siteId?: number` – id stavby (`Construction.id`), ke které se cesta vyšlapává; `Road.to?: string` – klíč stavby, ke které cesta vede.
  - `interface BuildingEntrance { key: string; x: number; z: number; built: boolean }` – klíče `dwelling:<id>`, `cemetery:<id>`, `pen:<id>`, `threshing-floor:<id>`, `idol:<id>`, `shrine:<id>`; rozestavěné obydlí `site:<id stavby>` (`built: false`).
  - `villageEntrances(village: PathVillage): BuildingEntrance[]` – vchody stejnými funkcemi jako cíle tras v `network-targets.ts`: obydlí `gateOf` z `villageBuildings(village)` (i rozestavěná), hřbitov `cemeteryEntrance(c, village.dwellings)`, ohrada `penSquaresEntrance(penPathSquares(p), penGateToward(…, village.dwellings))`, humno `threshingFloorEntrance(position)`, modla a svatyně `sacredEntrance(b)`; hřbitov, ohrada, humno a posvátná stavba i nehotové (`built: false`), klíč stejný jako hotové.
  - `standingBuildingKeys(state: VillageState): Set<string>` – klíče hotových stojících staveb (obydlí, hřbitovy, ohrady, humna, posvátné stavby – ty, které stav drží; spadlé a zbořené ve stavu nejsou).
  - `interface HeldContext { standing: ReadonlySet<string>; sites: ReadonlySet<number>; entrances: readonly RoadPoint[]; fixed: ReadonlySet<number> }` – `sites` = id stavebních prací ve stavu, `entrances` = vchody hotových staveb (`villageEntrances(…).filter((e) => e.built)`), `fixed` = `fixedRoadIds(…)`.
  - `heldRoadIds(roads: VillageRoads, ctx: HeldContext): Set<number>`.

- [ ] **Step 1: Napiš padající testy**

```ts
// held-roads.test.ts – síť: kmen A (dvorec→uzel U), odbočky B (U→obydlí 7, to 'dwelling:7'), C (U→ohrada 3, to 'pen:3'), D (U→volný konec, bez to)
it('drží kmen a odbočky ke stojícím stavbám, volnou odbočku ne', () => {
  expect(
    heldRoadIds(roads, {
      standing: new Set(['dwelling:1', 'dwelling:7', 'pen:3']),
      sites: new Set(),
      fixed: new Set(),
    }),
  ).toEqual(new Set([A.id, B.id, C.id]));
});
it('zbořené obydlí – zarůstá jen jeho odbočka', () => {
  expect(
    heldRoadIds(roads, {
      standing: new Set(['dwelling:1', 'pen:3']),
      sites: new Set(),
      fixed: new Set(),
    }),
  ).toEqual(new Set([A.id, C.id]));
});
it('rozestavěná stavba drží svou stopu', () => {
  /* B se siteId 9, sites {9}, bez to → drženo */
});
it('vylepšovaný úsek a zemská stezka drží, i když nikam nevedou', () => {
  /* D ve fixed */
});
it('okleštění jde řetězem – volná cesta za volnou cestou', () => {
  /* U→E→volno: E i U→E pryč */
});
it('starší cesta bez to drží, končí-li u vchodu hotové stavby', () => {
  /* D s koncem 2 m od entrances[0] */
});
// building-entrances.test.ts
it('vchod obydlí je brána gateOf, rozestavěné má klíč site:<id>', () => {
  /* PathVillage se 2 obydlími, 1 stavbou */
});
it('standingBuildingKeys – spadlá ohrada chybí', () => {
  /* stav bez ohrady 3 */
});
```

- [ ] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/held-roads.test.ts packages/game/src/domain/village/paths/__tests__/building-entrances.test.ts` – FAIL (moduly neexistují).
- [ ] **Step 3: Implementuj `villageEntrances`, `standingBuildingKeys`, `heldRoadIds`.** Algoritmus `heldRoadIds`: graf živých cest (`!abandoned`, ≥ 2 body; spojka `link` jako cesta), konce podle `endKey` (cm – jako `liveEnds` v `roads-stubs.ts`). Připnutá je cesta v `fixed`, se `siteId ∈ sites`, s `to ∈ standing`, nebo bez `to`, jejíž konec leží do `ROAD_ANCHORS.entranceM` od některého bodu `entrances` (starší cesty – jako dnešní `endsAtEntrance`). Opakuj, dokud se něco mění: nepřipnutá cesta, jejíž některý konec nesdílí žádná jiná nevyřazená cesta, se vyřadí. Vrátí nevyřazené. Bez `Math.*` mimo det-math.
- [ ] **Step 4:** testy z kroku 2 – PASS.
- [ ] **Step 5: Commit** `feat(game): vchody staveb a držené cesty` (soubory úlohy).

### Task 2: Stav cest z držení, ne z provozu

**Files:**

- Modify: `paths/road-condition.ts` (`settleRoadCondition`), `paths/village.ts` (`settleVillageRoads`, volání v `refreshWalkDistancesSteps`), `paths/roads.ts` (`roadsMonthRunSteps` – sčet), `types/types-roads.ts` (`VillageRoads.settledDay?`)
- Test: `paths/__tests__/road-condition.test.ts`, `paths/__tests__/held-village.test.ts` (nový)

**Interfaces:**

- Consumes: `heldRoadIds`, `standingBuildingKeys` (Úloha 1).
- Produces:
  - `settleRoadCondition(roads: VillageRoads, constructions: readonly Construction[], trails: readonly Trail[] | undefined, held: ReadonlySet<number>, from: number, to: number): void` – cesta v `held` má plný stav, ostatní (mimo `fixed` a `link`) přičtou `(0 − keep) × dny`; opuštěný úsek jako dřív; parametry `traffic` a `entrances` zmizí, `cartTraffic` se nepoužije.
  - `VillageRoads.settledDay?: number` – den posledního sčtu návštěv a stavu cest; chybí → `roads.wear?.day ?? day`.
  - `settleVillageRoads(state: VillageState, day: number, landscape: Landscape): void` – `accrueVisits` za `day − settledDay` (beze změny čísel) a `settleRoadCondition` s `heldRoadIds`, pak `settledDay = day`. Volá se tam, kde dnes `settleVillageWear` (1. den v měsíci v `roadsMonthRunSteps`, před přepočtem a převážením tras v `refreshWalkDistancesSteps`); `settleVillageWear` do Úlohy 4 sčítá jen vyšlapanost.

- [ ] **Step 1: Napiš padající testy**

```ts
// road-condition.test.ts (přepiš testy provozu)
it('držená cesta zůstane plná i bez provozu', () => {
  settleRoadCondition(r, [], undefined, new Set([road.id]), 0, 3000);
  expect(road.condition).toBeUndefined();
});
it.each([
  ['trodden', 5],
  ['improved', 15],
  ['wagon', 30],
])('nedržená %s zmizí za %i let', (grade, years) => {
  // po (years × 365,25 − 1) dnech stav > 0, po years × 365,25 dnech všechny kusy c = 0
});
// held-village.test.ts – ves z fixture s obydlím a cestou s to
it('cesta s to drží i po posunu branky', () => {
  /* nové obydlí blíž ohradě → branka jinde; po 400 dnech stav odbočky plný */
});
it('zbořené obydlí – zarůstá jen jeho odbočka', () => {
  /* stav bez obydlí → po roce condition odbočky < plná, kmen plný */
});
```

- [ ] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/road-condition.test.ts packages/game/src/domain/village/paths/__tests__/held-village.test.ts` – FAIL.
- [ ] **Step 3: Implementuj** podle Interfaces; `trafficOnRoads` a `pieceTraffic` zůstanou do Úlohy 7 jen pro starší testy, simulace je nevolá.
- [ ] **Step 4:** testy – PASS; `npm run test` celé (`| tail -20`).
- [ ] **Step 5: Zlaté otisky.** `npx vitest run packages/game/src/domain/village/core/__tests__/village-golden.test.ts` – nový `EXPECTED_YEAR_1` z hlášky; `npm run test:slow` – `EXPECTED_YEAR_2/3`. Do komentáře testu řádek „5. 12. 2026 – stav cest drží stavby, ne provoz (building-paths.md – Pravidlo 3); dřív <otisk>“.
- [ ] **Step 6: Docs** – `docs/code/village-roads.md`, odrážka stavu cest (`settleRoadCondition`, Zarůstání): držení stavbou, `settledDay`.
- [ ] **Step 7: Commit** `feat(game): cesty drží stavby, ne provoz` – v těle příčina změny otisků.

### Task 3: Cesta ke stavbě během stavby

**Files:**

- Create: `paths/site-roads.ts`
- Modify: `types/types-construction.ts` (`Construction.siteRoadDone?: true`), `paths/village.ts` (`villageWalkGrid`), `paths/roads.ts` (`refreshJunctions` vytažená z `tidyMonth`), `paths/roads-form.ts` (`mergeRoadChains`), `core/simulate.ts` (`afterWorkDay`), `core/simulate-build.ts` (`finishConstructions`), `buildings/cancel-construction.ts` (`dropSite`), `paths/index.ts`
- Test: `paths/__tests__/site-roads.test.ts`, `paths/__tests__/site-roads-village.test.ts`

**Interfaces:**

- Consumes: `villageEntrances` (Úloha 1), `heldRoadIds` přes `settleVillageRoads` (Úloha 2), `formRoad`, `ATTACH_M`, `roadMask`, `villageGrid`, `quantizedStep` / `NEIGHBOURS_8` (`network-search.ts` – vystav malou funkci `stepCostBetween(grid, cost, a, b)` místo kopie `stepCost`).
- Produces:
  - `SITE_ROAD_KINDS: ReadonlySet<ConstructionKind>` = `dwelling`, `rebuild`, `cemetery`, `pen`, `threshing-floor`, `idol`, `shrine` (Otázka 1 ji rozšíří).
  - `siteKeyOf(c: Construction): string | null` – klíč vchodu staveniště ve `villageEntrances`: obydlí `site:<c.id>`, `rebuild` `dwelling:<c.dwellingId>`, `cemetery:<c.cemeteryId>`, `pen:<c.penId>`, `threshing-floor:<c.id>`, `idol|shrine:<c.id>`; jiný druh `null`.
  - `siteRoadAxis(grid: Grid, from: readonly number[], goal: Uint8Array): RoadPoint[] | null` – Dijkstra z buněk vchodu (8-okolí, cena kroku jako hledání tras, shoda → nižší index buňky) k první buňce s `goal[c] = 1`; body středů buněk od vchodu k cíli, nedosažitelné `null`.
  - `villageWalkGrid(state, day, landscape, obstacles): { grid: Grid; village: PathVillage } | null` – mřížka jako pro trasy (`villageNetworkInput` + `villageGrid`), bez vyšlapanosti.
  - `siteRoadsDay(state: VillageState, day: number, landscape: Landscape | null, obstacles: ObstacleLayer | null): void` – pro každou stavbu z `SITE_ROAD_KINDS` s `done > 0` bez `siteRoadDone`: nastaví `siteRoadDone`; když u vchodu (`villageEntrances`, klíč `site:<id>` nebo klíč stavby) nekončí ani nevede živá cesta do `ROAD_ANCHORS.entranceM`, hledá `siteRoadAxis` k maskě živých cest (`roadMask`, bez opuštěných); síť bez cesty → cíl vchody stojících staveb (Otázka 2), stavba bez stojící stavby → nic. Osa → `formRoad(roads, points, false, ATTACH_M, day, () => 0, context, ROAD_ACCESS.minM)` (k síti bez cesty `joinEnd = false`), nová cesta dostane `siteId`; pak `refreshJunctions(state, day, landscape)`. Mřížka jen, když je co hledat (jednou za den).
  - `refreshJunctions(state: VillageState, day: number, landscape: Landscape): boolean` – `updateJunctions` s týmiž `JunctionRoads` jako dnes `junctions()` v `tidyMonth` (vchody z `villageEntrances` místo kotev tras).
  - `finishSiteRoad(roads: VillageRoads | undefined, constructionId: number, to: string): void` – cesta se `siteId` dostane `to`, `siteId` zmizí. Volá `finishConstructions` u každé dokončené stavby z `SITE_ROAD_KINDS` s klíčem nové stavby (obydlí `dwelling:<nové id>`, `rebuild` → přestavěné obydlí, `cemetery:<cemeteryId>`, `pen:<penId>`, `threshing-floor:<id>`, `idol|shrine:<id>`).
  - `releaseSiteRoad(roads: VillageRoads | undefined, constructionId: number, progress: number): void` – zrušení (`dropSite`): smaže `siteId`; s odpovědí „ano“ na Otázku 3 navíc stav všech kusů `roadFullCondition × max(0,2; progress)`.
  - `mergeRoadChains` nespojí dvě cesty, které se liší v `siteId` nebo `to`.
- Pořadí dne: `siteRoadsDay` v `afterWorkDay` těsně před `finishConstructions`.
- Dál použijí: `villageWalkGrid` a `stepCostBetween` mapa posledních kusů (Úloha 8), `siteRoadAxis` a `formRoad` s `to` cesty k místům bez stavění a k okrajům polí (Úlohy 9, 10) – exportuj je z `paths/index.ts`.

- [ ] **Step 1: Napiš padající testy**

```ts
// site-roads.test.ts (mřížka 20×20, cena 1, cesta = sloupec 15)
it('siteRoadAxis vede k nejrychlejší cestě, ne k nejbližší vzdušnou čarou', () => {
  /* plot mezi vchodem a bližší cestou */
});
it('nedosažitelný vchod → null', () => {});
// site-roads-village.test.ts (ves s krajinou jako wear-village.test.ts / paths-village fixture)
it('cesta ke stavbě vznikne prvním dnem práce a napojí se křižovatkou', () => {
  // obydlí umístěné 40 m od cesty; po dni s done > 0: cesta se siteId = c.id, konec na ose staré cesty, roads.junctions má uzel s 3 rameny
});
it('stavba se zkouší jednou', () => {
  /* siteRoadDone; druhý den žádné nové id cesty */
});
it('stavba hotová za jediný den má plnou cestu', () => {
  /* modla s done ≥ cost týž den → cesta s to 'idol:<id>', bez siteId */
});
it('nedosažitelný vchod – bez cesty a jen jeden pokus', () => {});
it('zrušená stavba – stopa bez siteId začne zarůstat', () => {
  /* po sčtu condition < plná */
});
it('spojení v uzlu nespojí různé stavby', () => {
  /* uzel se 2 konci cest s to 'dwelling:1' a 'dwelling:2' zůstane uzlem */
});
it('cesta ke stavbě vcelku i po kouscích', () => {
  /* advanceVillage 60 dní vcelku × po 7 dnech – JSON roads shodný */
});
```

- [ ] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/site-roads.test.ts packages/game/src/domain/village/paths/__tests__/site-roads-village.test.ts` – FAIL.
- [ ] **Step 3: Implementuj** podle Interfaces (nový soubor v deterministické vrstvě; `refreshJunctions` jako export z `roads.ts`, `tidyMonth` ji volá místo vnitřní `junctions()`).
- [ ] **Step 4:** testy – PASS; `npm run test` (`| tail -20`).
- [ ] **Step 5: Zlaté otisky** jako Úloha 2, krok 5 – řádek „cesty ke stavbám (building-paths.md – Pravidlo 1)“.
- [ ] **Step 6: Docs** – `docs/code/village-roads.md`: nová odrážka „Cesta ke stavbě“ (`site-roads.ts`, `siteRoadsDay`, `siteId` / `to`, `refreshJunctions`); `docs/code/village-core.md` – pořadí dne (`afterWorkDay`); `docs/code/village-buildings.md` – dokončení a zrušení stavby.
- [ ] **Step 7: Commit** `feat(game): cesta ke stavbě se vyšlape během stavby`.

### Task 4: Simulace bez vyšlapanosti a úklidu sítě

**Files:**

- Modify: `paths/roads.ts` (`roadsMonthSteps` → jen sčet, zánik, kusy pod stavbou, křižovatky; `roadsDay` bez `addWearLabor`; roční kontrola bez `addCartWear`), `paths/village.ts` (bez `settleVillageWear`, `villageWear`; `villageRouteLines`, síť bez vyšlapanosti), `paths/network.ts` + `network-types.ts` (`PathNetworkInput.wear` pryč), `paths/route-paths.ts` (`routePaths(routes, cellM)` – síla 0), `core/simulate.ts`, `steward/steward.ts`, `steward/steward-son.ts` (bez `flushWear`), `apps/web/lib/scene-routes.ts` (`routeLinesOf` volá `routePaths(list, cellM)`), `packages/game/scripts/road-report.ts`
- Test: smazat nebo přepsat testy vzniku z vyšlapanosti a úklidu, které běží přes simulaci (`wear-village.test.ts`, `road-form-wear.test.ts`, části `roads.test.ts`, `road-detour.test.ts`, `road-gate.test.ts`, `road-junctions.test.ts`, `paths-network.test.ts`, `roads-year.test.ts`, `paths-cart.test.ts`, `update-village-roads.test.ts`)

**Interfaces:**

- Consumes: `settleVillageRoads` (Úloha 2), `refreshJunctions` (Úloha 3).
- Produces: `roadsMonthSteps(state, day, landscape, obstacles)` – 1. den v měsíci: `settleVillageRoads` → `cutDeadRoads` (+ `mergeRoadChains`) → `abandonBlockedStretches` → `refreshJunctions`, když se cesty změnily. `routePaths(routes: readonly StoredRoute[], cellM: number): PathLine[]` (dočasně – s trasami zmizí v Úloze 13). Jednorázová přestavba (`roadsMonthRun` s `rebuild`) zůstane beze změny do Úlohy 7.

- [ ] **Step 1: Napiš padající test**

```ts
// roads.test.ts
it('měsíční kontrola nezaloží cestu z chůze', () => {
  // ves s trasou 10 cest denně mimo cesty, dopočet 2 roky → žádná nová cesta bez siteId/to, roads.wear se nemění
});
```

- [ ] **Step 2:** test – FAIL (dnes cesta vznikne).
- [ ] **Step 3: Implementuj** podle Interfaces; testy vyšlapanosti, které testují mazaný kód přes simulaci, smaž (čisté funkce `wear.ts`, `roads-tidy.ts` atd. a jejich testy maže až Úloha 7).
- [ ] **Step 4:** `npm run test`, `npm run typecheck` – PASS.
- [ ] **Step 5: Zlaté otisky** jako Úloha 2, krok 5 – řádek „bez vyšlapanosti a úklidu sítě (building-paths.md – Pravidlo 2)“.
- [ ] **Step 6: Docs** – `docs/code/village-roads.md`: odrážky vyšlapanosti, vzniku a úklidu označ „do 5. 12. 2026“ a přesuň do sekce historie v témže souboru (nebo smaž, kde je popis jen implementace); měsíční kontrola nově.
- [ ] **Step 7: Commit** `feat(game): cesty už nevznikají z chůze`.

### Task 5: Převod `building-paths`

**Files:**

- Modify: `packages/game/src/domain/village/core/migrations.ts` (položka na konec), `paths/site-roads.ts` (`withBuildingPaths`)
- Test: `core/__tests__/migrations.test.ts`, `paths/__tests__/site-roads-migration.test.ts`

**Interfaces:**

- Consumes: `villageEntrances`, `standingBuildingKeys`, `SITE_ROAD_KINDS`.
- Produces: `withBuildingPaths(state: VillageState, landscape: Landscape): VillageState` a položka `{ id: 'building-paths', since: '2026-12-05', loadOnly: true, run }` (potřebuje krajinu – `pathVillageOf`). Kopie stavu: smaže `roads.wear`, `roads.lostRuns`, `roads.tidyKey`; `settledDay = wear.day` (bez vyšlapanosti `lastDay + 1`); živá cesta bez `to`, jejíž konec leží do `ROAD_ANCHORS.entranceM` od vchodu hotové stavby, dostane `to` (víc vchodů → nejbližší, shoda → menší klíč); stavby z `SITE_ROAD_KINDS` dostanou `siteRoadDone`. Ves bez `roads` a ves už převedená (`roads.settledDay !== undefined && !roads.wear`) → týž objekt.

- [ ] **Step 1: Napiš padající testy** – `převod smaže vyšlapanost a dá cestám u vchodu klíč stavby`, `převod je idempotentní (týž objekt)`, `slepá cesta bez stavby po převodu za 5 let zaroste` (dopočet 5 × 365 dní, cesta pryč – ne cesta k vodě: tu od Úlohy 9 drží místo pro vodu, cesty k lesu, rudišti a vzdáleným polím převedou Úlohy 9 a 10 svými položkami), `rozestavěná stavba po převodu cestu nedostane`; v `migrations.test.ts` poslední id `building-paths`.
- [ ] **Step 2:** testy – FAIL.
- [ ] **Step 3: Implementuj.**
- [ ] **Step 4:** testy – PASS; `npm run test` (`| tail -20`); `npm run test:slow` (otisky se nemění – zlatá ves převodem neprochází).
- [ ] **Step 5: Docs** – `docs/code/village-core.md`, tabulka převodů: řádek `building-paths – withBuildingPaths`; `wear-seed` a `wear-cells` s poznámkou „data smaže building-paths“.
- [ ] **Step 6: Commit** `feat(game): převod vsí na cesty ke stavbám`.

### Task 6: Pohled a scéna bez pěšin dne, stopa podle postupu stavby

**Files:**

- Modify: `apps/web/lib/village-view-roads.ts` (`fadeOf` se stopou stavby), `apps/web/lib/village-view-scene.ts` (bez `wear`), `apps/web/lib/village-view-scene-types.ts` (`SceneVillage.wear`, `SceneWear` pryč), `apps/web/lib/scene-routes.ts` (`KnownSceneData` bez `wearDay`, `wearCellM`; `trimKnownSceneData`, `keepSceneData`, `lostSceneData` jen trasy), `apps/web/lib/village-input.ts` a `apps/web/app/game/actions/village.ts` (známá data bez vyšlapanosti), `apps/web/components/game/village-game/use-village-sync.ts`, `apps/web/lib/scene/path-renderer.ts` (pryč `dayPathRibbons` / `dayPathTrack` / `initialTrack` / `pathTrack` / pásy pěšin; chodec po trasách a pevných cestách zůstává; síť v klientu jen pro teplotní mapu vývojové stránky), `apps/web/lib/scene/path-ribbon.ts` (pryč funkce pěšin dne, pásy cest zůstávají), `apps/web/lib/scene/landscape-scene.ts` (předání pásu pěšin polím pryč), `apps/web/app/dev/landscape/DevVillagePreview.tsx`
- Test: `apps/web/lib/__tests__/scene-routes.test.ts`, `apps/web/lib/scene/__tests__/path-ribbon.test.ts`, `apps/web/lib/__tests__/village-view.test.ts` (nový případ stopy), `apps/web/lib/__tests__/village-input.test.ts`

**Interfaces:**

- Consumes: `Road.siteId` (Úloha 3), `routePaths(routes, cellM)` (Úloha 4).
- Produces: `SceneRoad.fade` pro cestu se `siteId` rozestavěné stavby = všechny body krytí `max(SITE_TRACE_MIN, round(10 × done / cost) / 10)`, `SITE_TRACE_MIN = 0.2` (konstanta v `village-view-roads.ts`, jen vzhled), s blednutím ze stavu menší z obou; `routeLinesOf(scene, cellM)` bez vyšlapanosti (čáry tras síly 0 pro chodce) – dočasně, chodce po síti přinese Úloha 12 a trasy smaže Úloha 13.

- [ ] **Step 1: Napiš padající testy** – `stopa rozestavěné stavby má krytí podle postupu` (done/cost 0,05 → 0,2; 0,46 → 0,5; hotová → bez fade), `pohled vsi neobsahuje vyšlapanost`, `známá data dotazu bez wearDay` (scene-routes, village-input).
- [ ] **Step 2:** `npx vitest run apps/web/lib/__tests__/village-view.test.ts apps/web/lib/__tests__/scene-routes.test.ts apps/web/lib/__tests__/village-input.test.ts` – FAIL.
- [ ] **Step 3: Implementuj** podle Files; scéna nesmí přidat kreslení mimo změnu (klíč cest `road-works-layout.ts` už nese `fade`).
- [ ] **Step 4:** `npm run test`, `npm run typecheck`, `npm run lint` – PASS; `npm run test:e2e` (`| tail -30`).
- [ ] **Step 5: Ruční kontrola** – `npm run dev`, ves s rozestavěným obydlím: stopa slabá, s postupem tmavne, žádné pěšiny dne; jeden menší snímek na konci.
- [ ] **Step 6: Docs** – `docs/code/web-ui.md` (doručování jen tras), `docs/code/scene.md` (pěšiny dne a pás pod nimi pryč, stopa přes `fade`), `docs/code/village-roads.md` (scéna `VillagePaths`).
- [ ] **Step 7: Commit** `feat(web): stopa ke stavbě místo pěšin dne`.

### Task 7: Úklid mrtvého kódu (otisk se nemění)

**Files:**

- Delete / Modify: `paths/wear.ts` (smazat; `accrueVisits`, `withVisitsSeed` → nový `paths/visits.ts`), `paths/roads-form.ts` (vznik z vyšlapanosti: `WearRun`, `formWearRuns`, `formRoadsFromWear`, `wearRunKey`, `wearRoadDue`, `fieldTraffic` …), `paths/roads-tidy.ts` (souběžné cesty, copánky, `tidyRoads`, `tidyDue` – co nevolá nic živého), `paths/roads-stubs.ts`, `paths/roads-access.ts`, `paths/road-condition.ts` (`trafficOnRoads`, `withRoadConditionOf` z provozu), `paths/route-paths.ts` (`wearStrengthAt`), `paths/roads-rebuild.ts`, `paths/roads-repair.ts`, `paths/roads-v2.ts` (převod formátu zůstane, `tidyRoadsNow` pryč), `paths/roads.ts` (`formRoadsKept`, `tidyMonth`, `tidyRoadsNow`, rebuild), `application/update-village.ts` (bez `withRoadsRebuiltSteps`, `withRoadsRepairedSteps`), `types/types-roads.ts` (`RoadWear`, `wear`, `lostRuns`, `tidyKey`), `rules/rules-roads.ts` (`WEAR`, `ROAD_TRAFFIC.bandCells`, `ROAD_STUB` a další nepoužité), `core/migrations.ts` (`wear-seed`, `wear-cells` pryč), `paths/site-roads.ts` (`withBuildingPaths` nastaví i `v2`, `rebuilt = ROAD_REBUILD.version`, `repaired`, chybí-li)
- Test: smazat testy mazaných funkcí (`wear.test.ts`, `road-form-wear.test.ts`, `road-parallel.test.ts`, `road-stubs.test.ts`, `roads-rebuild.test.ts`, části `roads-v2.test.ts`, `road-under-house.test.ts`, `trail-restore.test.ts`, `fortification-walking.test.ts`, `wagon-road.test.ts` podle kompilace)

**Interfaces:**

- Consumes: vše výš. Produces: nic nového – jen méně kódu. `paths/visits.ts` (`accrueVisits` ze `StoredRoute.visit`) dočasně – Úloha 13 ho přepne na `VillageRoutes.visits`.

- [x] **Step 1:** smaž podle Files; `npm run typecheck` vede, co ještě zbylo (`| head -40`).
- [x] **Step 2:** `npm run test`, `npm run test:slow` – PASS a **zlaté otisky beze změny** (jinak úklid něco změnil – najdi a vrať).
- [x] **Step 3:** `npm run lint`, `npm run format:check`, `npm run check:docs` – PASS; jména v `docs/code`, která zmizela, oprav nebo přesuň do historie.
- [x] **Step 4: Commit** `refactor(game): pryč vyšlapanost a úklid sítě` – v těle počet smazaných řádků (`git diff --stat HEAD~1 | tail -1`).

### Task 8: Mapa posledních kusů a chůze po síti (čisté funkce)

Pravidla 6 a 7 (building-paths.md – Chůze po síti). Nic je zatím nevolá – otisky se nemění.

**Files:**

- Create: `packages/game/src/domain/village/paths/last-legs.ts`, `packages/game/src/domain/village/paths/network-walk.ts`, export v `paths/index.ts`
- Test: `paths/__tests__/last-legs.test.ts`, `paths/__tests__/network-walk.test.ts`

**Interfaces:**

- Consumes: `villageWalkGrid`, `stepCostBetween` (Úloha 3), `roadMask` (bez opuštěných), `walkGraph([], { roads, ground })`, `roadPieceCost`, `quantizedStep`, `PathHeap`.
- Produces:
  - `interface LastLegMap { grid: Grid; cost: Float64Array; toward: Int8Array; attach: Int32Array }` – `cost[c]` m chůze (součet `quantizedStep`, skutečné rychlosti, bez `ROUTE_HABIT`) od buňky `c` k nejbližší buňce sítě; `toward[c]` směr 0–7 (`NEIGHBOURS_8`) k další buňce k síti, −1 buňka sítě, −2 nedosažitelná (`Infinity`); `attach[c]` buňka sítě, kam poslední kus z `c` dojde.
  - `lastLegMap(grid: Grid, network: Uint8Array): LastLegMap` – Dijkstra ze všech buněk s `network[c] = 1` najednou (8-okolí, `stepCostBetween`; remíza → nižší index předchůdce). Mřížka jako hledání tras (`villageWalkGrid` – voda bez brodu, svah nad `CLIMB_SLOPE`, ploty, domy, překážky s `OBSTACLE_COST`). Bez sítě (`network` samé nuly) → všechny buňky −2.
  - `interface RoadAttach { roadId: number; along: number; x: number; z: number }`, `interface LastLeg { from: number; cells: number[]; costM: number; attach: RoadAttach }`.
  - `lastLegOf(map: LastLegMap, roads: readonly WalkRoad[], cells: readonly number[]): LastLeg | null` – cíl z víc buněk: buňka s nejmenším `cost` (remíza nižší index), buňky po `toward` až k síti, napojení = nejbližší bod osy živé cesty ke středu buňky `attach` (remíza nižší `roadId`); nedosažitelný null.
  - `networkFrom(graph: WalkGraph, starts: readonly RoadAttach[], roads: readonly WalkRoad[]): Float64Array` – Dijkstra po grafu os z jednoho nebo víc napojení (víc dveří najednou = vzdálenost od nejbližších), kvantované jako `walkingDistances`.
  - `walkAt(graph: WalkGraph, dist: Float64Array, attach: RoadAttach, roads: readonly WalkRoad[]): number` – vzdálenost po síti do bodu napojení (mezi dvěma uzly řetězu cesty `roadId`, po ceně kusu `roadPieceCost`).
- Paměť: mapa v `WeakMap` podle mřížky (jen zrychlení, výsledek týž).

- [x] **Step 1: Napiš padající testy**

```ts
// last-legs.test.ts (mřížka 30×30, cena 1, síť = sloupec 5)
it('poslední kus obejde plot a vodu bez brodu', () => {
  /* plot mezi cílem a sítí → cesta kolem, costM > vzdušná čára */
});
it('svah nad 0,30 je neprůchodný', () => {});
it('pole jako celek – napojení u nejbližšího okraje, stejné pro všechny buňky pole', () => {});
it('remíza – nižší index', () => {});
it('nedosažitelný cíl → null; bez sítě všechno −2', () => {});
it('výsledek nezávisí na pořadí cest v seznamu', () => {});
// network-walk.test.ts
it('síť od dveří – dvoje dveře, vzdálenost od bližších', () => {});
it('napojení uprostřed úseku – po ose, ne k uzlu', () => {});
it('upravená cesta je rychlejší než vyšlapaná (roadPieceCost)', () => {});
```

- [x] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/last-legs.test.ts packages/game/src/domain/village/paths/__tests__/network-walk.test.ts` – FAIL.
- [x] **Step 3: Implementuj** (deterministická vrstva – jen `det-math.ts`, žádné `Math.*` mimo něj).
- [x] **Step 4:** testy – PASS; `npm run test` (`| tail -20`) – otisky beze změny.
- [x] **Step 5: Docs** – `docs/code/village-roads.md`, nová sekce „Chůze po síti (building-paths.md – pravidla 6, 7)“: mapa posledních kusů, napojení, síť od dveří.
- [x] **Step 6: Commit** `feat(game): mapa posledních kusů a chůze po síti`.

> **Hotovo 6. 12. 2026 – odchylky rozhraní:** cesty jsou `NetworkRoad` (`WalkRoad` s `id`, opuštěné se v napojení přeskočí – `Road` vsi vyhovuje); `networkFrom` vrací `NetworkWalk { dist, starts }` a `walkAt(graph, from: NetworkWalk, attach, roads)` – napojení dveří jsou potřeba pro chůzi po ose v témž úseku (dveře i cíl mezi dvěma uzly). Ceny po síti po kvantech `quantizedStep` (nulový kus 0). Navíc `nearestRoadAttach`, `LEG_NETWORK` (−1), `LEG_UNREACHABLE` (−2). `lastLegMap` 35–56 ms na mřížce vsi (102–130 tisíc buněk). Síť vsi nemusí být souvislá (Cestice 3 části, Průsmyk 2) – `walkAt` pak Infinity; řeší Úloha 11.

### Task 9: Místo pro vodu, lesní místo a rudiště – stavby s cestou

Martin 5. 12. 2026 (building-paths.md – Rozhodnutí): rudiště u vody a místo pro vodu jsou stavby (místo pro vodu neviditelné), lesní místo u okraje lesa nejblíž vsi je neviditelná stavba a posouvá se s okrajem lesa. Kolik míst pro vodu – Otázka 6, hliniště – Otázka 7.

**Files:**

- Create: `paths/village-places.ts`
- Modify: `types/types-state.ts` (`VillageState.places?`, `VillageState.placesKey?`), `paths/building-entrances.ts` (`villageEntrances`, `standingBuildingKeys` – klíče `water:<id>`, `forest:<id>`, `ore:<id obydlí>@<den>`, podle Otázky 7 `clay:<id obydlí>@<den>`), `rules/rules-roads.ts` (`FOREST_PLACE`), `core/simulate.ts` (`afterWorkDay` – `placesDay` vedle `siteRoadsDay`), `core/migrations.ts` (`village-places` na konec)
- Test: `paths/__tests__/village-places.test.ts`, `paths/__tests__/village-places-village.test.ts`, `core/__tests__/migrations.test.ts`

**Interfaces:**

- Consumes: `lastLegMap`, `lastLegOf` (Úloha 8), `siteRoadAxis`, `formRoad`, `refreshJunctions`, `villageWalkGrid` (Úloha 3), držení přes `standingBuildingKeys` (Úlohy 1, 2).
- Produces:
  - `interface VillagePlace { id: number; kind: 'water' | 'forest'; x: number; z: number; day: number }`, `VillageState.places?: VillagePlace[]` (id = nejvyšší + 1).
  - `FOREST_PLACE = { moveM: 50 }` (návrh Clauda – odkaz na building-paths.md).
  - `placeSpot(map: LastLegMap, roads, ground: WalkGround, flag: number): LastLeg | null` – buňka s příznakem (`PATH_WATER_SPOT` suchý břeh, `PATH_FOREST_EDGE` okraj lesa) s nejkratším posledním kusem od sítě (`lastLegOf` nad buňkami příznaku v okně); ves bez cesty – od vchodu první stojící stavby (Otázka 2).
  - `placesDay(state, day, landscape, obstacles): void` – jakmile ves má stojící stavbu: chybí-li místo pro vodu nebo lesní místo, založí je (`placeSpot`; počet míst pro vodu podle Otázky 6); lesní místo posoudí, jen když se `state.walkLayoutKey` liší od otisku posledního posouzení (`VillageState.placesKey?` – jinak nic nehledá), a posune ho (nové id, starý záznam pryč), je-li nový `placeSpot` dál než `FOREST_PLACE.moveM` od místa. K místu, k rudišti (`Workshop.oreSite` dílny kováře – klíč `ore:<id obydlí kováře>@<oreSite.day>`) a podle Otázky 7 k hliništi bez živé cesty do `ROAD_ANCHORS.entranceM` → `siteRoadAxis` od bodu místa k síti → `formRoad` vyšlapaná, rovnou s `to` (nic se nestaví – plná od prvního dne) → `refreshJunctions`. Nedosažitelné místo – bez cesty, zkusí se znovu až s jiným otiskem.
  - Zánik: posunuté lesní místo, vyčerpané rudiště (`Workshop.oreSitesUsed`) a zrušené místo ve `standingBuildingKeys` nejsou → jejich odbočka zarůstá (Úloha 2, pravidlo 3).
  - `withVillagePlaces(state: VillageState, landscape: Landscape): VillageState` + položka `{ id: 'village-places', since: '2026-12-05', loadOnly: true, run }`: místo pro vodu a lesní místo na konci živé cesty, který leží do `ROAD_ANCHORS.goalM` od suchého břehu / okraje lesa (víc takových → nejkratší poslední kus, remíza nižší id cesty), ta cesta dostane `to`; bez takové cesty místo podle `placeSpot` bez cesty (pravidlo 5 – převod cestu nedostaví); cesta končící u rudiště (hliniště) dostane jeho klíč. Ves už převedená (`places` existuje) → týž objekt.

- [x] **Step 1: Napiš padající testy** – `místo pro vodu se založí u vody nejblíž síti a vede k němu cesta s to`, `lesní místo – malé ustoupení lesa místo neposune`, `les ustoupil o 80 m – nové místo, nová odbočka, stará zarůstá`, `rudiště dostane cestu prvním dnem kopání a po vyčerpání zarůstá`, `převod – cesta k vodě dostane klíč místa a nezarůstá`, `převod je idempotentní`, `místa a cesty vcelku i po kouscích` (60 dní vcelku × po 7 dnech – JSON `places` a `roads` shodný).
- [x] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/village-places.test.ts packages/game/src/domain/village/paths/__tests__/village-places-village.test.ts` – FAIL.
- [x] **Step 3: Implementuj** podle Interfaces.
- [x] **Step 4:** testy – PASS; `npm run test` (`| tail -20`).
- [x] **Step 5: Zlaté otisky** jako Úloha 2, krok 5 – řádek „místo pro vodu, lesní místo a rudiště jsou stavby s cestou (building-paths.md – Martin 5. 12. 2026)“.
- [x] **Step 6: Docs** – `docs/code/village-roads.md` (sekce Chůze po síti – místa bez stavění), `docs/code/village-crafts.md` (rudiště má cestu), `docs/code/village-core.md` (tabulka převodů – `village-places`).
- [x] **Step 7: Commit** `feat(game): místo pro vodu, lesní místo a rudiště s cestou`.

> **Hotovo 6. 12. 2026 – odchylky rozhraní:** `placeSpot(map, flag)` – příznaky a stavby vsi bere z mřížky chodců (`Grid.flags`, `Grid.village`, jako pochůzky `errandGroups`), ne z `WalkGround`; vrací `PlaceLeg { cell, x, z, costM, cells }` (ves bez cesty nemá osy pro `lastLegOf` – síť jsou pak buňky kolem vchodů stojících staveb). Posun lesního místa `movedForestSpot(map, place)` – navíc se místo nehýbe, když je do `moveM` od něj jiný stejně blízký okraj (rovnocenné okraje). Klíče míst `villagePlacePoints` v `building-entrances.ts` a ve `villageEntrances` přes nové `PathVillage.places`. `placesKey` = `walkLayoutKey` + klíče rudišť a hlinišť (nové rudiště dostane cestu týž večer). `withVillagePlaces(state, landscape, obstacles)`: místo v bodě konce cesty; klíč do volného pole – začátek osy `to`, konec osy `from` (kus u místa si ho nechá i po rozdělení); rudiště a hliniště napřed. Místo bez cesty po převodu dostane cestu s dalším otiskem mapy (`placesDay`) – převod sám nestaví. `placesDay` běží hned po `finishConstructions` (ves s první stojící stavbou má místa týž den). Pomocné `siteRoadContext`, `cellsAround`, `entranceMask`, `nearestEntrance` z `site-roads.ts` exportované. Testy, jejichž ves se zakládá v testu a pak se čeká beze změny mapy (`routes`, `paths-walking`, `road-land`), dostanou místa předem (`placesDay` ve fixture); vinice ve `vineyard-years` začne od políčka, odkud doroste (cesta k lesnímu místu odřízla nejbližší). Převod na 7 vsích testovacího světa (výpisy 5. 12. – Cestice, Průsmyk, Meandr, Niva, Poříčí, Soutok, Suchdol): obě místa na konci dnešní cesty k vodě a k lesu, klíč dostala stávající cesta; za rok dopočtu žádná nová cesta k místům ani posun lesního místa (kováře ani hrnčíře vsi nemají).

### Task 10: Cesta k okraji vzdáleného pole, sadu a vinice

Martin 5. 12. 2026: „Pokud bude pole, sad či vinice dál od vsi, ať vede cesta k nejbližšímu okraji takového pole.“ Práh a okamžik vzniku – Otázka 5 (bez odpovědi doporučení: poslední kus nad 50 m, prvním dnem práce na zakládání).

**Files:**

- Create: `paths/field-roads.ts`
- Modify: `types/types-land.ts` (`Field.roadDone?`, `Orchard.roadDone?`), `types/types-wine.ts` (`Vineyard.roadDone?`), `paths/building-entrances.ts` (`standingBuildingKeys` – `field:<id>`, `orchard:<id>`, `vineyard:<id>` jen u celků s `roadDone`), `rules/rules-roads.ts` (`FIELD_ROAD`), `core/simulate.ts` (`afterWorkDay` – `fieldRoadsDay` vedle `siteRoadsDay`), `core/migrations.ts` (`field-roads` na konec)
- Test: `paths/__tests__/field-roads.test.ts`

**Interfaces:**

- Consumes: `lastLegMap`, `lastLegOf` (Úloha 8), `formRoad`, `refreshJunctions` (Úloha 3).
- Produces:
  - `FIELD_ROAD = { minM: 50 }` (Otázka 5).
  - `fieldRoadsDay(state, day, landscape, obstacles): void` – pole (díly s `fieldId`), sad a vinice bez `roadDone`, na kterých se ten den poprvé pracovalo (zakládání dílu; sad a vinice výsadba – najdi místo, kde práce dne zakládá díl a sází): nastaví `roadDone`; `lastLegOf(map, buňky celku)` – když `costM > FIELD_ROAD.minM`, osa = buňky posledního kusu (od okraje k síti), `formRoad` vyšlapaná s `to` (`field:<id>` …), `refreshJunctions`. Bližší celek ani nedosažitelný cestu nedostane.
  - Zrušení pole, sadu či vinice → klíč zmizí → cesta zarůstá (pravidlo 3).
  - `withFieldRoads(state, landscape)` + položka `{ id: 'field-roads', … }`: celky s `roadDone`; živá cesta končící do `ROAD_ANCHORS.goalM` od buňky celku dostane jeho klíč (pravidlo 5 – novou cestu nedostaví).

- [x] **Step 1: Napiš padající testy** – `pole 300 m od vsi dostane cestu k nejbližšímu okraji prvním dnem zakládání`, `pole za humny (poslední kus ≤ 50 m) cestu nedostane`, `zrušené pole – cesta zarůstá`, `převod – cesta k vzdálenému poli dostane klíč`, `vcelku i po kouscích`.
- [x] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/field-roads.test.ts` – FAIL.
- [x] **Step 3: Implementuj.**
- [x] **Step 4:** testy – PASS; `npm run test` (`| tail -20`).
- [x] **Step 5: Zlaté otisky** – řádek „cesta k okraji vzdáleného pole (building-paths.md – Martin 5. 12. 2026, Otázka 5)“; `npm run test:slow`.
- [x] **Step 6: Docs** – `docs/code/village-roads.md`, `docs/code/village-fields.md` (zakládání pole – cesta k okraji).
- [x] **Step 7: Commit** `feat(game): cesta k okraji vzdáleného pole, sadu a vinice`.

> **Hotovo 6. 12. 2026 – odchylky:** první den práce se pozná podle stavby celku (`field` / `orchard` / `vineyard` s `done > 0`, jako `siteRoadsDay`), ne podle dílů – pole a sady hotové už ve fixturách tak cestu nedostanou; `fieldRoadsDay` běží hned po `siteRoadsDay` (před `finishConstructions` – i pole založené za den). Buňky celku `squareCellsOf` (uvnitř i na hraně), poslední kus `legOf` z `village-places.ts` (ne `lastLegOf` – ves bez cesty nemá osy; síť je pak z vchodů stojících staveb jako u míst, cesta k vchodu nejbližší stavby s `from`); sdílené `legRoad`, `liveRoads`, `networkOf`, `isPlaceKey` z `village-places.ts` exportované (`placeRoad` volá `legRoad` – chování míst beze změny). Klíč `field:<id>` drží jen pole s aspoň jedním dílem (`fieldRoadKeys`) – zrušené založení maže díly `founding`, objekt pole zůstává. Navíc `mergeFields` předá `roadDone` a klíč cesty slučovanému poli `into` (jinak by cesta k sloučenému vzdálenému poli zarostla). Převod `field-roads` (jen při načtení, s krajinou a překážkami): `roadDone` celkům s prací (díl ne `founding` nebo s `foundingDone`, čtverec sázený či vysazený); klíč dostane jen cesta ke celku, který je i bez ní dál než `FIELD_ROAD.minM` od sítě (návrh Clauda – stará cesta k poli za humny zarůstá); idempotence bez příznaku – každý celek s prací má po převodu i po každém dni `roadDone`. Testy fixtur, které zakládají pole a pak čekají beze změny mapy (`routes`, `paths-walking`), mají pole posouzené předem (`roadDone`); `roads.test` (strom pole) připouští keř na místě nové cesty k poli. Plán chtěl pole 300 m od vsi – krajina testů má 300 m, test bere 115 m. Převod na 7 vsích testovacího světa (výpisy 5. 12. – Cestice, Meandr, Niva, Poříčí, Průsmyk, Soutok, Suchdol): `roadDone` všem polím a sadům, klíč celku dostalo 13 stávajících cest (Cestice 3, Meandr 4, Poříčí 3, Průsmyk 2, Suchdol 1, Niva a Soutok 0); za rok dopočtu 2 nové cesty k nově zakládaným polím (Cestice 231 m, Průsmyk 189 m), k sadům žádná, vinice vsi nemají. Zlaté otisky 59104b1c2514f4c8 / 7c1bfeb24c5d18f3 / f3650d288259347c → 33116009fe20d2a1 / cd6dd6cc208a88fa / d1122110d1017bb6.

### Task 11: Vzdálenosti práce ze sítě cest

Pravidlo 7. Trasy domácností se v této úloze ještě hledají (scéna a návštěvy je čtou), vzdálenosti už z nich nejsou; pryč je dá Úloha 13.

**Files:**

- Modify: `paths/village.ts` (`refreshWalkDistancesSteps`, `measureWalkDistances`, `walkDistanceKey` pryč, `walkDistancesTo`, `dwellingOrigins` → dveře), `paths/network-walk.ts` (`villageWalkNet`), `crafts/` výběr rudiště a hliniště (`OreSite.walkM` po síti), `livestock/hay.ts` (komentář – seč po síti, podpis `MeadowWalk` beze změny)
- Test: `paths/__tests__/network-walk-village.test.ts` (nový), `paths/__tests__/routes.test.ts` (otisk vzdáleností → jeden otisk), `paths/__tests__/paths-walking.test.ts` (měření přes síť)

**Interfaces:**

- Consumes: Úlohy 8–10, `withFloodedRoads`, `villageFordsClosed`.
- Produces:
  - `villageWalkNet(state, day, landscape, obstacles, closed: boolean): VillageWalkNet | null` – v paměti podle `walkLayoutKey` + `closed`: mřížka (`villageWalkGrid`), `LastLegMap`, graf os živých cest (`walkGraph([], { roads: withFloodedRoads(…) })`), napojení dveří obydlí a rozestavěných obydlí (konec jejich cesty u vchodu; dům bez cesty podle Otázky 8 – od dveří posledním kusem k síti), `fromDoors = networkFrom(…všechny dveře)`. Bez krajiny null (kalibrace dál vzdušnou čarou).
  - `FieldPart.walkDistanceM` = `walkAt(fromDoors, napojení pole)` + poslední kus k vstupní buňce pole (`lastLegOf` nad buňkami pole; pole s cestou k okraji – konec té cesty) + `groundWalkLength` po poli ke středu dílu; nedosažitelné → `unreachable` jako dnes. Čtverce sadu a vinice stejně (celek jako pole).
  - `Dwelling.waterWalkM` – po síti od dveří k místu pro vodu (jedna `networkFrom` od místa pro všechna obydlí); `Dwelling.forestWalkM` – k lesnímu místu; `OreSite.walkM` – k rudišti (hliništi). Bez místa jako dnes (smaže se).
  - `walkDistancesTo(state, day, landscape, obstacles, targets)` (seč luk) – `fromDoors` + poslední kus každého bodu z mapy (žádné hledání navíc).
  - `walkLayoutKey` = otisk `routeMapKey` + místa (`places`, rudiště, hliniště) + opevnění (`fortLayoutKey`) + mosty + `WALK_VERSION` `routes-v14`; `walkDistanceKey` zmizí (jeden otisk – návrh Clauda).
  - Kdy: podle Otázky 9 – bez odpovědi 1. den dalšího měsíce jako dnes (větev `valid` / `monthly`); s „hned“ se otisk počítá denně a jiný otisk přepočítá v týž den (větev `valid` / `monthly` zmizí, `routeMapKey` se počítá líně jen jednou za den). Obsazenost přepočte jen převážení (dnes `reweighRoutes`). Povodeň: v den, kdy voda přijde a opadne, vzdálenosti s `closed` jako dnes.

- [x] **Step 1: Napiš padající testy**

```ts
// network-walk-village.test.ts (ves z fixture s obydlími, cestami, polem 150 m za vsí, místem pro vodu)
it('díl pole: síť + poslední kus k poli + přes pole', () => {});
it('vzdálenost dílu je od nejbližších dveří a nezávisí na stadiu dílů', () => {});
it('voda – po síti k místu pro vodu', () => {});
it('palivo – po síti k lesnímu místu', () => {});
it('nová cesta ke stavbě zkrátí chůzi s přepočtem (Otázka 9)', () => {});
it('nastěhování do domu nic nepřepočítá', () => {});
it('za povodně díl za zavřeným brodem unreachable', () => {});
it('seč luk – walkDistancesTo po síti', () => {});
it('vzdálenosti vcelku i po kouscích', () => {});
```

- [x] **Step 2:** `npx vitest run packages/game/src/domain/village/paths/__tests__/network-walk-village.test.ts` – FAIL.
- [x] **Step 3: Implementuj** podle Interfaces; `walkingDistances` a čáry tras (`villageRouteLines`) simulace už nevolá (zůstanou pro scénu do Úloh 12–13).
- [x] **Step 4:** testy – PASS; `npm run test` (`| tail -20`), `npm run typecheck`.
- [x] **Step 5: Zlaté otisky** – řádek „vzdálenosti práce po síti cest a posledním kusem (building-paths.md – pravidla 6, 7)“; `npm run test:slow` (simulace vsi, správce – zakládání polí podle vzdáleností).
- [x] **Step 6: Docs** – `docs/code/village-roads.md` (Stálé trasy – Mapa tras a klíč: jeden otisk, Odhad vzdáleností – chodec po síti), `docs/code/village-core.md` (pořadí dne – přepočet chůze), `docs/code/village-fields.md` (vzdálenost dílu).
- [x] **Step 7: Commit** `feat(game): vzdálenosti práce po síti cest` – v těle příčina změny otisků.

> **Hotovo 6. 12. 2026 – odchylky:** Otázka 9 – Martin „ano, hned“: otisk `walkKeyOf` (= `routeMapKey` + místa bez stavění `villagePlacePoints` + `WALK_VERSION` `routes-v14`) denně, jiný otisk přepočítá trasy i vzdálenosti týž den; větev platných tras staré mapy i parametr `now` zmizely (testy upravené), obsazenost a 1. den v měsíci jen převážení. `villageWalkNet(state, day, landscape, obstacles, closed, village?)` je v `paths/village.ts` (vstupy – mřížka, půda, cesty) a čistá síť v novém `paths/walk-net.ts` (`walkNetOf`, `unitWalk`, `doorsTo`) – `network-walk.ts` by importem `village.ts` udělal kruh; paměť podle otisku, povodně **a dne** (mřížka nese zarostlé díly, které v otisku nejsou – výsledek je tak funkce stavu a dne, nezávisí na tom, co je v paměti). Dům bez cesty (Otázka 8): napojení dveří posledním kusem z buněk do `ENTRANCE_REACH_M` – `networkFrom` a `walkAt` berou `WalkStart.costM` (cena kusu k napojení); dveře u konce cesty kus 0. Ves bez cesty: mapa posledních kusů ke dveřím. **Nesouvislá síť (návrh Clauda, zapsaný v building-paths.md – Chůze po síti):** cíl u části bez dveří – od dveří posledním kusem k části (mapa jen nad cestami části, `graphParts` – uzly po úsecích s konečnou cenou, `attachNode`) a dál po ní; u míst totéž pro dveře u jiné části; test `cíl u části sítě bez dveří`. Navíc (návrh Clauda): díl za vodou uvnitř celku (pole přes potok – rovně od vstupu celku Infinity) se měří jako samostatný cíl vlastním posledním kusem; díl bez pole ve stavu sám za sebe. Voda a palivo jen k místu pro vodu a lesnímu místu – bez místa se smažou (testy s ručně složenou vsí volají `placesDay`). `OreSite.walkM` se při výběru rudiště počítá dál po pevných cestách a rovně (`chooseDugSite`), s nejbližším přepočtem (nové rudiště mění otisk) po síti od dveří dílny. Seč luk: `unitWalk` z buňky bodu (`cellsAround(grid, bod, 0)`). Povodeň: test v `flood-fords.test.ts` (beze změny), ne v novém souboru. `walkingDistances`, `waterWalkDistance` a `routePaths` zůstávají pro scénu a jiná měření (simulace je pro vzdálenosti nevolá); `villageRouteLines`, `dwellingOrigins`, `walkDistanceKey` (funkce) pryč, pole `VillageState.walkDistanceKey` zůstává jen jako starý údaj, který přepočet smaže. Testy, které předpokládaly chůzi nejvýš vzdušnou čarou nebo k nejbližší vodě, mají meze podle chůze po cestě (po cestě se jde rychleji než loukou); `steward-extras` (sad) neutralizuje upravenou cestu u polí (ves po 3 letech ji teď má – jabloně u cest mají přednost); `villages.test` (kácení) měří chůzi se stavem v den stavby (cesty k místům vznikly večer předtím – s „hned“ se místa posoudí týž den). Díl = kratší z: po síti k napojení celku + přes pole od vstupu celku, nebo po síti k napojení dílu samého + jeho poslední kus (návrh Clauda – pole na vsích testovacího světa mají až 662 dílů a vstup celku na druhém konci dával 2–4× delší chůzi). **Vzdálenosti na vsích testovacího světa** (výpisy 5. 12., rok dopočtu po načtení, `bp11/year.mts`): díly medián po/před 1,03–1,23 (p10 0,95–1,00, p90 1,41–1,54), např. Poříčí díl 486 100,7 → 159,5 m, Meandr díl 591 241,5 → 237,8 m; voda medián 96 → 114 (Cestice) až 138 → 111 m (Suchdol); **palivo k lesnímu místu medián Cestice 202 → 462, Meandr 189 → 405, Poříčí 194 → 359, Průsmyk 171 → 657 m** (Niva, Soutok, Suchdol kratší) – lesní místo z Úlohy 9 (`placeSpot` – nejkratší poslední kus od kterékoli buňky sítě, i dlouhé zemské stezky) leží daleko od domů – **otevřené**; **nově nedosažitelné díly** (dřív dosažitelné): Cestice 24, Meandr 13, Niva 17, Průsmyk 38, Soutok 19 (Poříčí, Suchdol 0) – nejspíš díly za vodou, kam dřív vedla objížďka přes brod z celé mapy (`fordDetour`), mřížka chodců brod v okně nemá – **otevřené, prověřit**. **Výkon roku vsi** (týchž 7 vsí, souběžná zátěž jiných běhů – čísla hrubá): před 42,8 s (HEAD 291a099f, zátěž 5 → 41; na 70eeffb1 při zátěži 7–9 29,1 s), po 40,2 s (zátěž 23 → 18) – Cestice 13,2 → 12,9, Meandr 4,8 → 4,6, Niva 2,4 → 1,6, Poříčí 4,2 → 3,3, Průsmyk 7,2 → 8,9, Soutok 6,5 → 5,6, Suchdol 4,5 → 3,0 s; přepočet tras s každou změnou otisku (ne 1. dne měsíce) výkon nezhoršil – zisk až s Úlohou 13. Zlaté otisky 33116009fe20d2a1 / cd6dd6cc208a88fa / d1122110d1017bb6 → 7443a541b6be8181 / 044e50c4b1d0ed94 / 32f0281972c909c9; `contagion-years` (seno může dojít po dni nákazy spřežení – úhyn volů `≤`) a `village-vineyard` (otisk chůze, trasy, vzdálenosti sadu) upravené.

> **Oprava 6. 12. 2026** (`fix(game): díly za vodou dosažitelné, lesní místo nejblíž domům` – obě otevřené regrese výš). **(1) Nově nedosažitelné díly** – příčina ověřená na výpisech: nebyly to díly za brodem v okně, ale díly **mimo okno mřížky chodců** (`villagePathBounds` ořízne okno na `MAX_WINDOW_HALF_M` 650 m od středu vsi – Cestice 24 z 24, Průsmyk 38 z 38, Soutok 13 z 19) nebo díly, ke kterým chůze vede **mimo okno** (Niva 17, Meandr 13, Soutok 6 – oblast dílu v okně ohraničená vodou, svahem a okrajem okna, bez brodu a bez cesty; v mřížce přes celou mapu dosažitelné všechny, Niva až 2,8 km oklikou). Odhad před Úlohou 11 (`walkingDistances` – rovně, brod z celé mapy) okno neznal. Oprava (návrh Clauda, building-paths.md – Díl za okrajem okna): díl, čtverec sadu a vinice a louka, kam mřížka nedojde, `beyondWalk` (`walk-net.ts`) – od dveří po síti k bodu každé cesty nejbližšímu cíli vzdušnou čarou a odtud rovně (`straightWalkLength` v `walking.ts` – brod z celé mapy, stěna opevnění branou); nedosažitelný jen díl za vodou bez brodu (za povodně bez mostu). Napřed přes všechny uzly sítě – rok Průsmyku +3 s (≈ 270 přesných úseček na díl), proto jen nejbližší bod každé cesty jako `walkingDistances` (0,3 s za rok). **(2) Lesní místo daleko od domů** – příčina: na vsích testovacího světa ho položil **převod** `withVillagePlaces` na konec dnešní cesty u lesa s nejmenší cenou mapy – konce cest leží na síti, cena ≈ 0 u všech, rozhodlo nižší id (Cestice 590, Meandr 541, Poříčí 498, Průsmyk 1036 m od středu vsi); `placeSpot` má tutéž vadu (kus od kterékoli buňky sítě, i zemské stezky, remíza nižší index – i místo pro vodu v testu `voda – po síti k místu pro vodu` stálo na konci kmene). Oprava (building-paths.md – Místo nejblíž vsi): místo pro vodu i lesní místo (`placeSpot`, `movedForestSpot` s parametrem `walk`, převod) podle chůze od nejbližších dveří po síti a posledním kusem (`doorWalkOf(villageWalkNet(…))` – napojení přes `net.map`, chůze po síti jednou pro každou buňku napojení), při shodě kratší kus, pak nižší index / id. **Staré vsi:** nový převod není – `WALK_VERSION` `routes-v15` změní otisk mapy, ves se další den přeměří (díly označené nedosažitelné) a místa se posoudí znovu: lesní místo daleko od domů posune `movedForestSpot` (nové id, odbočka k novému místu, stará zarůstá); výpisy převedené starým převodem skončí na témž místě jako s novým převodem (Cestice, Meandr, Poříčí, Průsmyk, Suchdol se posunou první den – převod vybírá jen z konců dnešních cest). Lesní místo se teď posune i tehdy, když nová cesta přiblíží domům jiný okraj lesa dál než `moveM` – testy `road-land` a `road-junctions` (domy bez cesty, jediná cesta 110–120 m jižně) mají místo pro vodu dané předem; `village-vineyard` nový otisk chůze a tras (`routes-v15`). **Vsi testovacího světa** (výpisy 5. 12.; před Úlohou 11 → d4de3e7ba → oprava, `bp11/year.mts`, místa ustálená 2. dnem): nově nedosažitelné díly Cestice 24 → 0, Meandr 13 → 0, Niva 17 → 0, Průsmyk 38 → 0, Soutok 19 → 0 (Poříčí, Suchdol 0); palivo medián Cestice 202 → 462 → 154, Meandr 189 → 405 → 163, Niva 230 → 150 → 152, Poříčí 194 → 359 → 154, Průsmyk 171 → 657 → 138, Soutok 164 → 160 → 171, Suchdol 199 → 180 → 146 m (lesní místo 206–241 m od středu vsi); voda medián Cestice 96 → 114 → 114, Meandr 138 → 120 → 122, Niva 101 → 87 → 92, Poříčí 156 → 160 → 155, Průsmyk 123 → 120 → 133, Soutok 121 → 114 → 125, Suchdol 138 → 111 → 112 m (místo pro vodu 119–186 m od středu vsi). Rok dopočtu týchž 7 vsí 39,2 s (zátěž 28); Průsmyk proti HEAD týmž během 9,4 → 10,3 s (38 dílů se zase obdělává). Zlaté otisky 7443a541b6be8181 / 044e50c4b1d0ed94 / 32f0281972c909c9 → 9c078d276732ae28 / 9695792fd9512e2d / 3a2453ffd40260ad (díl mimo okno i místa nejblíž vsi – oba otisk mění).

### Task 12: Postavy ve scéně po síti a posledním kusem

Pravidlo 7 („trasy postav ve scéně se počítají ze sítě cest a posledního kusu“) a paths.md – Jedno rozhodnutí: server počítá mapu, prohlížeč jen skládá trasu.

**Files:**

- Modify: `paths/last-legs.ts` (`encodeLegField`, `decodeLegField`), `apps/web/lib/village-view-scene.ts` + `village-view-scene-types.ts` (`SceneVillage.walkNet`), `apps/web/lib/scene-routes.ts` (`KnownSceneData.walkNetKey` vedle `routesKey`), `apps/web/lib/village-input.ts`, `apps/web/app/game/actions/village.ts`, `apps/web/lib/scene/path-router.ts` (`legWalker` místo `routeWalker`), `apps/web/lib/scene/villager-plan-geometry.ts` (`walkRoute` – pryč `STORED_ROUTE_SLACK` a výběr uložené trasy), `apps/web/lib/scene/path-renderer.ts` (staví chodce při změně `walkNet.key` nebo `roadsKey`)
- Test: `paths/__tests__/last-legs.test.ts` (kódování), `apps/web/lib/scene/__tests__/path-router.test.ts`, `apps/web/lib/__tests__/scene-routes.test.ts`, `apps/web/lib/__tests__/village-view.test.ts`

**Interfaces:**

- Server (pohled vsi): `SceneVillage.walkNet?: { key: string; window: GridWindow; cellM: number; field: string; entries: [string, number][] }` – `field` = `encodeLegField(map)` (4 bity na buňku – 8 směrů, síť, nedosažitelná; po řádcích okna, opakování zkrácená, base64), `entries` = vstupní buňka celku (`field:<id>`, `orchard:<id>`, `vineyard:<id>`) z `lastLegOf`; z mapy `villageWalkNet` (Úloha 11 – v paměti procesu webu podle otisku). Posílá se jen se změnou `walkLayoutKey` (známá data `walkNetKey` jako dnes `routesKey`).
- Prohlížeč: `legWalker(walkNet, roads: readonly WalkRoad[], ground: () => WalkGround | null): VillagerPaths` – `route(a, b)`: z `a` (dveře – napojení konce jejich cesty; bod mimo síť – první kus po směrech z `field`) po grafu os (`walkGraph([], { roads })`, `networkFrom`) k napojení `b` a dál buňky posledního kusu obráceně (od sítě k `b`); `b` v poli, sadu, vinici přes vstupní buňku celku a dál `fieldPath` jako dnes; bod mimo okno mapy → dnešní `walkingRoute` jen po pevných cestách a rovně. `walkLength` z téže trasy, tempo jako dnes (`PATH_WALK`, nejvýš `WALK_PACE_MAX`). Krátké pohyby beze změny (paths.md – Jedno rozhodnutí).
- Uložené trasy scéna od této úlohy nečte (`SceneVillage.routes` zůstane do Úlohy 13 jen kvůli vývojové stránce).

- [x] **Step 1: Napiš padající testy** – `kódování směrů – dekódování týž výsledek`, `legWalker: dveře → síť → poslední kus`, `cíl na poli přes vstupní buňku pole a dál přes pole`, `bod mimo okno – po cestách a rovně`, `známá data – walkNet se pošle jen se změnou otisku`.
- [x] **Step 2:** `npx vitest run apps/web/lib/scene/__tests__/path-router.test.ts apps/web/lib/__tests__/scene-routes.test.ts packages/game/src/domain/village/paths/__tests__/last-legs.test.ts` – FAIL.
- [x] **Step 3: Implementuj**; scéna nesmí kreslit mimo změnu.
- [x] **Step 4:** `npm run test`, `npm run typecheck`, `npm run lint` – PASS; `npm run test:e2e` (`| tail -30`). Změř velikost `walkNet.field` na vsích testovacího světa (cíl ≤ 20 kB; nad – pošli jen `entries` a poslední kusy k cílům se vstupem, zbytek krátkým pohybem, a zapiš do docs).
- [ ] **Step 5: Ruční kontrola** – `npm run dev`, ves testovacího světa: postava jde ode dveří po cestě, z ní posledním kusem na pole, k vodě po cestě k místu pro vodu; jeden menší snímek.
- [x] **Step 6: Docs** – `docs/code/village-roads.md` (scéna – postavy po síti), `docs/code/web-ui.md` (doručování `walkNet`), `docs/code/scene.md`.
- [x] **Step 7: Commit** `feat(web): postavy chodí po síti cest a posledním kusem`.

> **Hotovo 6. 12. 2026 – odchylky:** `SceneVillage.walkNet` = `WalkNetField { key, window, field, entries, places? }` z jádra (`paths/walk-net-scene.ts` – `walkNetFieldOf`, klíč `walkNetFieldKey` = `walkLayoutKey` + povodeň); navíc `places` (místo pro vodu a lesní místo – `errand` místo konce pěšiny domácnosti). Web: `sceneWalkNet` v `lib/scene-routes.ts` (v paměti podle krajiny a klíče, ne každý den), do pohledu jen s `VillageViewContext.walkNet` (pohled hráče v `lib/village.ts`) – plán chtěl `actions/village.ts`, známá data se ořezávají v `actions/view.ts` (`trimKnownSceneData`) beze změny; ořezaná síť je `{ key, field: null }`. Jádro navíc `legCells` (`last-legs.ts`) a `networkRoute` (`network-walk.ts` – trasa po grafu os s předchůdci, cena = `walkAt`). **Velikost:** celé pole směrů 52–97 kB (nad cílem 20 kB) – místo „jen entries a poslední kusy k cílům“ (návrh Clauda) mez `SCENE_LEG_MAX_M` 100 m: buňky dál od sítě jako nedosažitelné, postava tam jde po síti k bodu cesty nejbližšímu cíli a rovně; na díl velkého pole přes vstup celku. Data pro postavy před (`routes`) 12,7–29,2 kB → po (`walkNet`) 4,4–21,3 kB (Cestice 26,3 → 21,2, Meandr 19,6 → 13,4, Niva 12,7 → 4,4, Poříčí 17,9 → 11,8, Průsmyk 25,3 → 21,3, Soutok 18,2 → 11,6, Suchdol 29,2 → 5,6). **Rychlost** (nový chodec + 400 dotazů `route` a `walkLength` ode dveří k dílům a vodě, zátěž jiných běhů 22–34 – hrubě): před 39–103 ms → po 10–21 ms (0,03–0,05 ms na dotaz); server `walkNetFieldOf` 47–78 ms se sítí chůze v paměti (+ mřížka chodců 220–370 ms jen se změnou otisku). **Díl za okrajem okna** (návrh Clauda): bod, odkud mřížka k síti nedojde, se dojde po síti k bodu cesty nejbližšímu cíli a rovně (jako `beyondWalk`; zapsáno v building-paths.md – Díl za okrajem okna); oba body mimo mapu, jiná část sítě nebo ves bez cesty – po pevných cestách a rovně (`walkingRoute`). **Krátký pohyb** (návrh Clauda): rovně, když je rovně nejvýš tak daleko jako oba kusy mimo síť. Vstup přes celek: bod v poli, sadu, vinici (`unitAt` – čtverce ze scény, `sceneUnits` v `path-renderer.ts`) zkusí i vstupní buňku celku a rovně přes celek – kratší z obou (jako díl v simulaci; plán: „dál `fieldPath`“ – ten už neexistuje). Kusy mimo síť tempem 1 (prohlížeč cenu buněk nemá). `VillagerPaths` bez `network` a parametrů `reach`, `dwellingId` (`walkRoute` a `scheduledWalk` bez `homeId`); `routeWalker`, `STORED_ROUTE_SLACK`, `routeLinesOf` pryč, `walk-network.test.ts` jen po cestách a rovně (test přednosti trasy domácnosti pryč). Testy jádra jsem napsal napřed, ale FAIL ověřil až na HEAD v čistém stromě (čekání na testy jiných agentů) – 12 nových testů padalo. Krok 5 (ruční kontrola se snímkem) vynechán – snímky ani dev server podle zadání.

### Task 13: Pryč trasy domácností a jejich uložení

Pravidlo 7 („poslední kus jednou pro každý cíl, ne pro každou domácnost“) a paths.md – Cena chůze (zvyk 1,25) a Slévání (pořadí domácností, dvě kola) – nahrazeno.

**Files:**

- Delete / Modify: `paths/network.ts`, `paths/network-search.ts` (`householdOrder`, `routeAllSteps`, `routeHome`, `addTrip`, `addErrand`, `ErrandTrail`, `trodden` a sleva pěšin), `paths/network-types.ts` (`GOAL_SLACK`, `ERRAND_REACH`, `ERRAND_NEAR_COST` – co nic nevolá), `paths/network-targets.ts` (skupiny cest → jen návštěvy staveb), `paths/village.ts` (`routesOf`, `reweighRoutes`, `reweighedList`, `WEIGHT_GRIDS`, `withRoutes`, `villageRouteLines`, `villagePathNetwork*`, `computeStableNetwork`), `paths/routes.ts` (řetězový kód – zůstane jen, co potřebuje `encodeLegField`), `paths/route-paths.ts`, `paths/walking.ts` (`walkGraph` bez čar pěšin, `walkingRoute` a `walkingDistances` – co nic nevolá), `paths/visits.ts` (`accrueVisits`), `rules/rules-roads.ts` (`ROUTE_HABIT`), `types/types-routes.ts` (`StoredRoute` pryč, `VillageRoutes` bez `list`, s `visits`), `application/update-village.ts` (bez `withRoutes`), `core/migrations.ts` (`walk-network` na konec), `war/patrol-steward.ts` (`villageExits`), web (`SceneVillage.routes`, `routeLinesOf`, `routeWalker`, vývojová stránka krajiny – teplotní mapa sítě z `walkNet`)
- Test: smazat testy hledání tras a slévání (`stable-routes.test.ts`, části `routes.test.ts`, `paths-network.test.ts`, …), přepsat `abandonment` testy návštěv, test hlídek (`villageExits`)

**Interfaces:**

- `VillageRoutes = { day: number; key: string; placesKey?: string; visits?: [string, number][] }` – `visits` = cesty za den po klíči stavby (setiny) ze skupin s `visit` (`tripGroups` bez buněk: součet vah domácností, jejichž dveře jsou s vchodem stavby v souvislé síti nebo k ní mají konečný poslední kus); obsazenost přepočte jen `visits`. Jméno `routes` zůstane (méně změn – návrh Clauda).
- `accrueVisits(roads: VillageRoads, visits: readonly [string, number][], days: number): void` – čísla beze změny.
- `villageExits(state, landscape)` – zemské stezky, pak pro každý směr kraje mapy, kam se chodí k sousedům bez stezky, konec posledního kusu ke kraji (`lastLegOf` nad buňkami kraje okna na té straně). `war/patrol-steward.ts` je rozdělaná práce jiného agenta (hlídky) – sáhnout až po jejím sloučení a ověřit testem hlídek.
- Převod `walk-network`: smaže `routes.list` a `walkDistanceKey`; `visits` dopočte první přepočet (jiná `WALK_VERSION` → přepočet hned při dalším dni). Idempotentní.

- [x] **Step 1:** smaž podle Files; `npm run typecheck` vede, co zbylo (`| head -40`).
- [x] **Step 2: Testy** – `návštěvy hřbitova bez tras`, `výstupy vsi bez tras`, `převod walk-network je idempotentní`; `npm run test` – PASS.
- [x] **Step 3: Zlaté otisky** – řádek „trasy domácností zmizely, návštěvy staveb z vah (building-paths.md – pravidlo 7)“ (mění se tvar stavu; čísla simulace jen kvůli návštěvám – jinak najdi a vrať); `npm run test:slow`, `npm run test:e2e`.
- [x] **Step 4:** `npm run lint`, `npm run format:check`, `npm run check:docs` – jména v `docs/code`, která zmizela, oprav nebo přesuň do historie.
- [x] **Step 5: Docs** – `docs/code/village-roads.md` (Stálé trasy, Trasy v paměti – co platí dál), `docs/code/village-core.md` (tabulka převodů – `walk-network`), `docs/code/web-ui.md`.
- [x] **Step 6: Commit** `refactor(game): pryč hledání tras domácností` – v těle počet smazaných řádků.

> **Hotovo 6. 12. 2026 – odchylky:** `VillageRoutes = { day, key, placesKey?, reach?, visits? }` – **navíc `reach`** (dosah návštěv: klíč stavby → obydlí, jejichž dveře k vchodu stavby dojdou – `doorsTo` – a váha v ustálené vsi je aspoň `MIN_TRIP`), počítaný jen se změnou otisku mapy a uložený jako dřív existence tras; obsazenost a 1. den v měsíci jen převáží (`villageVisits` z čistých `visitReach` a `visitTrips` v novém `paths/network-visits.ts`). Dosah jen v paměti (první pokus) dával po kouscích jiný stav (`caravans-years`, `market-merchants-years` – `arms.bow`), proto ve stavu. `StoredRoute` pryč. `accrueVisits(roads, visits, days)`. **Provoz cest pěších (`Road.traffic`) – v plánu chyběl:** bez uložených tras ho nejde číst z provozního pole – roční kontrola zapíše 0 (správce vylepšuje cesty jen podle jízd vozů). Provoz ze sítě (`villageRoadTraffic` → `networkRoadTraffic` – stálé cesty domácností s pochůzkami po grafu os, metry chůze ÷ délka osy; návrh Clauda) je napsaný a otestovaný, ale **nezapojený**: dopočet po kouscích s ním dával jiný stav (`caravans-years`, `market-merchants-years` – `arms.bow` o 1e-5; bez něj projdou), příčinu jsem nenašel (síť bez paměti nepomohla) – **zbývá**. **`villageExits`** (návrh Clauda): zemské stezky a živé cesty vsi končící u kraje mapy (jeden výstup na směr) – „kam se chodí k sousedům bez stezky“ stav vsi nezná a kotvy `edge:*` stálé trasy bez práce dne stejně neměly; test hlídek s cestami ke kraji místo tras. **Kotvy cest** (`roadAnchors(state, landscape)`) z vchodů staveb a míst a volných konců cest k polím (`Road.to`). Převod `walk-network` (`withoutStoredRoutes`, ne `loadOnly`): návštěvy z uložených tras (žádná mezera v sčtu), trasy a `walkDistanceKey` pryč (pole i z typu stavu); `WALK_VERSION` `routes-v16`. Web: `SceneVillage.routes`, `routesKey`, `sceneRoutesKey` pryč. **Zbývá (další krok):** síť pěšin `computePathNetwork` s hledáním tras (`network-search.ts` – `householdOrder`, `routeAllSteps`, `trodden`, `ROUTE_HABIT`, `GOAL_SLACK`…) zůstala jen pro vývojovou teplotní mapu (`path-renderer.ts`) a testy průchodnosti (`paths-network`, `fortification-*`, `abandonment`, `repair`, `paths-entrances`, `village-vineyard` – ≈ 1 500 řádků testů); `walkingDistances` a `walkingRoute` volá scéna a odhad `villageRoadWalk` (Úloha 14). Smazáno: `routes.ts`, `route-paths.ts`, `traffic-field.ts`, `computeStableNetwork*`, `stableRouteWeights`, převážení (`reweighRoutes`, `WEIGHT_GRIDS`), `withRoutes`, `villagePathNetwork*`, `fenceLayoutKey`; testy `routes.test.ts` (nahradil `walk-key.test.ts`), `stable-routes.test.ts`, `route-paths.test.ts`, části `fence-clearance`, `road-condition`, `roads`. Testy napsány po implementaci, FAIL ověřen na HEAD v čistém stromě (9 testů: `network-visits`, `walk-key` – převod, `steward-guards`). **Zlaté otisky** 9c078d276732ae28 / 9695792fd9512e2d / 3a2453ffd40260ad → cbb1186b8d5edede / b7842d824ba7dc08 / 3fd3e3b5a85b8dc9 – příčina jen provoz pěších 0 (správce v HEAD 2210 začne upravovat cestu 10, bez provozu pěších ne): zlatá ves od založení 23 let po dnech, HEAD s nulovým provozem pěších × změna – stav bez tras po 23 letech shodný až na otisk `waterCart.key` (nese otisk mapy chůze, `routes-v16`), návštěvy staveb bit po bitu stejné celých 23 let, kronika liší jen v jednom zápisu (8491 – zarostlá cesta 403 má nově konce: dvorec a křižovatka u humna – kotvy z vchodů staveb). **Výkon** (7 vsí testovacího světa, výpisy 5. 12., načtení `updateVillage` a rok dopočtu, zátěž jiných běhů 12–18 – hrubě; měřeno ještě se zapojeným provozem ze sítě 1× ročně): rok před 41,5 s → po 26,2 s (−37 %) – Cestice 12,8 → 7,5, Meandr 4,1 → 2,8, Niva 1,9 → 1,8, Poříčí 3,5 → 2,8, Průsmyk 10,6 → 7,2, Soutok 5,1 → 2,3, Suchdol 3,5 → 1,8 s. **Stav vsi** po načtení: trasy 12,8–29,3 kB → 0,2 kB, celý stav −13 až −29 kB (Cestice 655,5 → 629,4, Meandr 657,0 → 637,5, Niva 311,0 → 298,4, Poříčí 452,8 → 435,0, Průsmyk 607,4 → 582,2, Soutok 664,8 → 646,7, Suchdol 524,6 → 495,6 kB). Návštěvy po roce shodné v 6 vsích (Cestice −2 % – ještě s dosahem jen v paměti). Provoz ze sítě (nezapojený) by po roce dal: Meandr, Niva, Poříčí, Suchdol ±10 % proti provozu z tras, Cestice 338 → 209, Průsmyk 322 → 155, Soutok 2 131 → 150 (dřív 225 z 226 úseků s provozem z pásu tras, ze sítě jen úseky na nejkratších cestách – 24).
>
> **Oprava 6. 12. 2026 – provoz pěších ze sítě zapojený:** příčina rozdílu po kouscích nebyl provoz (ten vyšel po dnech i po kouscích bit po bitu stejně), ale **paměť sítě chůze po krajinách** (`walkNets` v `paths/village.ts`): klíč (otisk mapy `walkKeyOf`, povodeň, den) nenese všechno, z čeho síť vzniká (opuštěné kusy cest, stadia dílů, pařezy jen počtem), a testy trhu a karavan mají dvě vsi v jedné krajině (klony zlaté vsi, jiný seed) – po dnech střídavě dostala druhá ves v týž den se stejným otiskem síť první (vzdálenosti a dosah z cizí sítě), po kouscích svou. Zapojený provoz přiměl obě vsi vylepšit tytéž cesty týž den 1. 11. (stejný nový otisk), a rozdíl se projevil (`arms.bow` o 1e-5); s nulovým provozem se sdílená síť trefila jen do dnů, kdy byla obou vsí stejná. Měřeno v `market-merchants-years`: 18 zásahů sítě jiné vsi, z toho 15 se sítí jinou, než by ves spočítala sama (1. 11. a den seče); mřížka návštěv (`visitGrids`) a neprůchodná plocha (`lastBlocked`) jiné vsi vyšly vždy stejně (jen průchodnost) – zůstávají po krajinách. Oprava: paměť sítě chůze podle stavu vsi (objektu – v dopočtu týž po celý kousek; `WeakMap<VillageState>`, navíc krajina v klíči). Provoz ze sítě (`villageRoadTraffic`) zapojený v roční kontrole cest (`updateRoads`). Testy `dvě vsi v téže krajině se stejným otiskem mapy…` a `dvě vsi v téže krajině po dnech střídavě = každá po kouscích, i s provozem pěších 1. 11.` (`network-walk-village.test.ts`) bez opravy padaly. Zlatá ves po 20 letech: 23 upravených cest ze 47 (s nulovým provozem pěších 0, s provozem z tras před Úlohou 13 26 ze 47); zásoby řemesel chybí (dřív nulové) – kontrola `crafts` v základu otisku pryč a `market-neighbours-years` skládá zásoby Rovné z `NO_STOCKS` (`{ ...r0.crafts!, charcoalKg }` dal zásoby bez `potteryKg` – hrnčíř nic nenabídl, keramika se nekoupila); `vineyard-years` nová vinice zase 6 čtverců. Zlaté otisky cbb1186b8d5edede / b7842d824ba7dc08 / 3fd3e3b5a85b8dc9 → 49caeedd9830acc8 / e53d36952a91e2f0 / 17876763bd6123ea.

### Task 14: Kácení a ostatní odhady chůze po síti

Pravidlo 6 („kácení“ – poslední kus) a lesní místo i pro klády (Martin 5. 12. 2026).

**Files:**

- Modify: `paths/walking.ts` (`villageRoadWalk` → `villageNetWalk`), `forest/wood.ts` (`planWoodFrom`, `fellingsOf`), volající `Walk` (`buildings/build-intent.ts`, `application/*fortification*.ts`, `livestock/oxen.ts`, `crafts/gold-crafts.ts`, `trade/trail.ts`, `core/actions.ts` – podpis `Walk` beze změny)
- Test: `forest/__tests__/wood.test.ts`, `paths/__tests__/network-walk-village.test.ts`

**Interfaces:**

- `villageNetWalk(state, day, landscape, obstacles): Walk` – z bodu na síti (dveře, staveniště s cestou) po síti, z bodu mimo síť (cena u kurzoru před umístěním) napřed kus k síti z mapy (jako Otázka 8); k cíli síť + poslední kus z mapy; bod mimo okno mapy rovně (`groundWalkLength`).
- `planWoodFrom` – klády, které hromady nedají: nejbližší dospělé stromy k lesnímu místu (`nearestMatureTrees(…, lesní místo, …)`), vzdálenost = síť od staveniště k lesnímu místu + chůze od místa ke stromu (hledání od lesního místa do lesa jednou pro místo, v paměti podle otisku); ves bez lesního místa jako dnes.

- [x] **Step 1: Napiš padající testy** – `klády pro stavbu od lesního místa`, `cena u kurzoru – kus k síti, síť a poslední kus`, `kácení na pozemku stavby beze změny`.
- [x] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS; `npm run test`, `npm run test:slow` – zlaté otisky s řádkem „klády od lesního místa a odhady chůze po síti (building-paths.md – Martin 5. 12. 2026)“.
- [x] **Step 5: Docs** – `docs/code/village-roads.md` (Odhad vzdáleností – kdo ho volá), `docs/code/village-crafts.md` nebo `village-buildings.md` (dřevo stavby).
- [x] **Step 6: Commit** `feat(game): kácení a odhady chůze po síti`.

> **Hotovo 6. 12. 2026 – odchylky:** `villageNetWalk` je v `paths/village.ts` (vedle `villageWalkNet` – `walking.ts` by importem `village.ts` udělal kruh), čisté části v `walk-net.ts` (`pointWalk`, `placeWalk`, `beyondWalk` přes společné `beyondFrom`); `villageRoadWalk` zmizel. Lesní místo nese `Walk.forest` (`ForestSpot` – bod a chůze od místa), takže volající jen vymění `villageRoadWalk` za `villageNetWalk` a plány dřeva (`planWoodFrom`) kácí od místa samy; podpis volání `Walk` beze změny. Síť chůze se staví až při první chůzi, bez povodně (odhad jako dřív). Kácení od místa jen, když se od staveniště k místu i od místa ke stromům dojde – jinak jako bez místa (nejbližší ke staveništi, chůze po síti); duby modly a svatyně dál od staveniště. Navíc volající mimo plán: `simulate-build.ts`, `crafts.ts` (milíř), `smith-supply.ts` (rudiště, hliniště, uhlí ke kováři – `charcoalDeliveries` dostal `day` a `obstacles`), `husbandry.ts`, `pannerWalk(state, day, landscape, obstacles)`; web – pohled na ves (`village-view-roads.ts`, `fort-view.ts`, `panel-options.ts`) přes `viewNetWalk` (`lib/scene-routes.ts` – síť chůze v paměti procesu podle krajiny a otisku mapy, mřížka chodců se nestaví s každým pohledem; `villageNetWalk` k tomu dostal volitelný zdroj sítě). Prohlížeč u kurzoru dál `placementWalk` po pevných cestách (síť chůze v prohlížeči není) – cena u kurzoru je odhad. E2e nepuštěné (web jen volání odhadu, disk bez místa na build).

### Task 15: Cesty ke kostelu, molu, lomu a mostu (Otázka 1 – rozhodnuto podle doporučení)

**Files:**

- Modify: `paths/building-entrances.ts`, `paths/site-roads.ts` (`SITE_ROAD_KINDS`), `paths/entrances.ts` (nové vchody), `core/simulate-build.ts` (`finishSiteRoad` pro nové druhy), `docs/design/building-paths.md` (rozhodnutí s datem)
- Test: `building-entrances.test.ts`, `site-roads-village.test.ts`

**Interfaces:**

- Produces: klíče `church:<id>`, `pier:<id>`, `quarry:<id>`, `bridge:<id>` ve `villageEntrances` a `standingBuildingKeys` (Martin 5. 12. 2026 podle doporučení – milíř a obilné jámy ne); vchod: kostel před středem průčelí lodi (osa lodi z `Church`), molo konec na břehu, lom bod výchozu nejblíž dvorci, most bližší konec k dvorci (`ends`).

- [x] **Step 1:** padající testy – `kostel dostane cestu k průčelí`, `molo dostane cestu ke konci na břehu`, `lom dostane cestu k výchozu`, `most – cesta k bližšímu konci` a `spadlý most cestu nedrží`.
- [x] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS + `npm run test:slow` (otisky se mění jen, staví-li zlatá ves daný druh – pak přepsat s příčinou).
- [x] **Step 5: Commit** `feat(game): cesty ke kostelu a dalším stavbám`.

> **Hotovo 6. 12. 2026 – odchylky:** vchody nejdou z `PathVillage` po druzích, ale ze stavu – `villageStructurePoints` (`building-entrances.ts`; dvorec `villageManor`, bez něj první obydlí či staveniště) → nové `PathVillage.structures` → `villageEntrances` (za posvátné stavby, před místa), jako místa bez stavění. Vchody v `entrances.ts`, `STRUCTURE_ENTRANCE_M` = 1 m: kostel metr před průčelím (`churchEntrance` – `churchDoor`, přesunuté z webu `churchDoorWorld` do `buildings/church-geometry.ts`, scéna ho volá dál; západní stěna nejzápadnější části – u baziliky atrium, u rotundy apsida), molo metr za pevným koncem na břehu od vody (`pierEntrance`), most konec bližší dvorci (`bridgeEntrance`). **Lom (návrh Clauda):** ne bod výchozu, ale metr za okrajem plochy lomu nejblíž dvorci (`quarryEntrance`) – lom je od 14. 11. 2026 plocha u skal, bloky se z výchozu (až `rockReachM` 50 m) nosí na plochu a z ní do vsi; test `lom dostane cestu k okraji plochy u dvorce` místo `… k výchozu`; klíč `quarry:<id výchozu>` (lom jiné id nemá). Kostel stojí od střechy – stopa dostane `church:<id>` hned po `finishChurchRoof` (staveniště běží dál na výzdobě); molo, lom a most klíč s dokončením (`builtSiteKey`). `standingBuildingKeys`: kostely, hotová mola (i opuštěná), lomy, mosty bez `goneDay`. Navíc převod `structure-roads` (`withStructureRoads`, jen při načtení): cesta s koncem u vchodu stojící stavby těchto druhů, ke které ještě žádná cesta s klíčem nevede, dostane klíč do volného pole (`to` začátek, `from` konec – cesta od obydlí k molu drží i molo); stavby s prací `siteRoadDone` (Pravidlo 5 – převod cestu nedostaví); idempotence bez příznaku. `boat-hauls` (ves s molem bez člunu) srovnává s opuštěným molem – stojící molo má vchod a mění síť cest. Zlaté otisky beze změny (9c078d276732ae28 / 9695792fd9512e2d / 3a2453ffd40260ad – zlatá ves kostel, molo, lom ani most nestaví).

### Task 16: Objížďka stavby přes cestu (Otázka 4 – rozhodnuto „ano“ podle doporučení)

**Files:**

- Modify: `paths/site-roads.ts` (`detourAround`), `paths/roads-overgrow.ts` (`abandonBlockedStretches` vrátí přerušené konce)
- Test: `site-roads-village.test.ts`

**Interfaces:**

- Produces: `detourAround(state: VillageState, day: number, landscape: Landscape, obstacles: ObstacleLayer | null, constructionId: number): Road | null` – ve `siteRoadsDay` u stavby, jejíž plocha (`villageBlockedAt`) přeruší živou cestu ≥ `BLOCK_MIN_RUN_M`: úsek pod plochou se opustí hned (`abandonBlockedStretches`), `siteRoadAxis` z jednoho konce přerušení k druhému (cíl = buňky druhého konce, plocha stavby neprůchodná) → vyšlapaná cesta se `siteId` téže stavby (stopa tmavne s postupem jako odbočka); s dokončením `to` stavby. Druh objížďky jiný než vyšlapaná jen, když to Martin v odpovědi řekne.

- [x] **Step 1:** padající test `stavba přes cestu – objížďka kolem staveniště se vyšlape během stavby` (cesta A–B, obydlí přes ni → po prvním dni práce souvislá síť A–B mimo plochu).
- [x] **Step 2:** FAIL. **Step 3:** implementuj. **Step 4:** PASS + `npm run test:slow` (přepsat otisky s příčinou, pokud se změní).
- [x] **Step 5: Commit** `feat(game): objížďka stavby přes cestu`.

> **Hotovo 7. 12. 2026 – odchylky:** `detourAround(…, constructionId): SiteDetour` – `{ changed, roads }` místo `Road | null`: konců přerušení může být víc (křižovatka pod plochou) a síť se mění i bez objížďky (kus se jen opustí) – `siteRoadsDay` pak spočte ves pro pěšiny a mřížku chodců znovu a srovná křižovatky. **Plocha stavby** (návrh Clauda) není celá `villageBlockedAt`, ale plocha jen této stavby, táž jako v náhledu u kurzoru: `constructionPlanned` (`planned-blocked.ts`, `Construction` → `PlannedBuilding`; obydlí dostalo `plainShape`) → `plannedBlockedAt` – opustí se jen kus pod touto stavbou; přestavba na místě, kostel, molo, lom a most neprůchodnou plochu v mřížce chodců nemají – objížďku ne. Mřížka objížďky je mřížka chodců s plochou stavby navíc neprůchodnou (`withBlocked`) – i přestavba na novém pozemku, která v mřížce ještě není. **Konce přerušení nevrací `abandonBlockedStretches`** (beze změny – volající a testy čtou `boolean`): `breakEnds` je hledá z opuštěných kusů pod plochou (běh ≥ `BLOCK_MIN_RUN_M`), ve kterých končí živá cesta – tak najde i kus, který opustila měsíční kontrola ještě před prvním dnem práce (staveniště je neprůchodné od umístění; test `kus opuštěný měsíční kontrolou…`). **Víc konců** (návrh Clauda): spojí se po řadě – od druhého (a dalšího) konce k buňkám už spojených konců (osa končí přesně v konci – uzel na cm) nebo k ose objížďky (napojení `ATTACH_M`). Opuštění kusu prvním dnem práce nese konce cesty hráče pro kroniku jako měsíční kontrola (`overgrownRoadNote`). Objížďka se zkouší jednou (týž příznak `siteRoadDone`) před cestou ke stavbě; druh vyšlapaná (návrh Clauda – jiný Martin neřekl). Navíc test `cesta jen končí v ploše stavby – objížďka nevznikne`. Příklad (test): polozemnice s pozemkem 15 × 15 m přes rovnou cestu – opuštěný kus 21 m, objížďka 40 m podél plotu na bližší straně, souvislá od prvního dne práce. Rozhraní beze změny – varování u kurzoru dál „Cesta se přeruší“ (žlutý kus se opravdu opustí; objížďku náhled neukazuje). **Zlaté otisky** 49caeedd9830acc8 / e53d36952a91e2f0 / 17876763bd6123ea → b23e0928213b305c / ebb0f0970708c252 / e76c9304459e203c – zlatá ves za 20 let přípravy: okrsek svatyně 861 (22. 4. 519) opustí kus cesty už prvním dnem práce (dřív až měsíční kontrola; cesta za svatyní končila – jeden konec, objížďka žádná), přestavba 1209 na nový pozemek přes rozcestí (17. 11. 521) – tři konce, dvě objížďky 30 a 22,5 m místo opuštěných úseků 26 a 20 m (dřív se opustily až po dostavbě); jiné cesty a tím chůze a práce. Vcelku, po 37 dnech i po dnech s JSON týž otisk.

### Task 17: Měření po a dokumenty

**Files:**

- Modify: `docs/design/paths.md` (pravidla 3, 4, 10, 11 a sekce Vyšlapanost a vznik cesty, Síť – kotvy, pahýly a úklid, Vchody – Cesta k vchodu, Stavba přes cestu: přesunout do `docs/design/history/` s odkazem „nahrazeno building-paths.md 5. 12. 2026“, v paths.md nechat odkaz a co platí dál – Trasy, Stálé trasy, Cena chůze, Křižovatky, Zarůstání bez provozu; s chůzí po síti navíc do historie pravidlo 1 „přes louku, když je výrazně rychleji“, Cena chůze – Zvyk 1,25 a Slévání, Kdy se trasy počítají a co se ukládá (uložené trasy), Jedno rozhodnutí (postavy po uložené trase), Odhad vzdáleností – napojení v nejbližším bodě a kudy chodí postavy, Pochůzky pro vodu – Kam a Cesta (místo pro vodu), Pěšiny a práce – s odkazem „nahrazeno building-paths.md – Chůze po síti, 5. 12. 2026“), `docs/design/building-paths.md` (sekce Implementace: rozhodnutí „návrh Clauda“ z tohoto plánu a odpovědi Martina na Otázky 5–10; Výkon – čísla před a po), `docs/design/roads.md` (odkaz na building-paths.md tam, kde popisuje vznik cest), `docs/design/crafts.md` (rudiště a hliniště s cestou)
- Test: žádný nový

- [x] **Step 1: Měření po** – skript `/private/tmp/claude-503/-Users-martin-pracovni-Projects-Bohemia/fc5ddc04-bbd0-4d55-80a1-f5ea926c05e2/scratchpad/paths-perf/measure.mts` (chybí-li, napiš znovu: načtení `updateVillage` + dopočet roku vcelku bez profileru a s profilerem `node:inspector`, inkluzivní čas po jménech funkcí) na týchž výpisech vsí (`paths-perf/data/*.json` – výpis z `bohemia_play` jen čtením, `dump.ts`); v seznamu funkcí `settleVillageRoads`, `siteRoadsDay`, `roadsMonthSteps` a za chůzi po síti `refreshWalkDistancesSteps`, `lastLegMap`, `networkFrom`, `placesDay`, `fieldRoadsDay` (místo dnešních 46 % přepočtu tras a chůze); navíc počet přepočtů chůze za rok (dnes 1. den měsíce – po Otázce 9 podle odpovědi). Jen když neběží testy jiných agentů; zapiš zátěž (`uptime`).
- [x] **Step 1b: Vzdálenosti před a po** – z týchž výpisů: „před“ = uložené `walkDistanceM` dílů, `waterWalkM` a `forestWalkM` obydlí (stav 5. 12. 2026), „po“ = po převodech a přepočtu; medián, p90 a největší změna (m a %) po vsích, počet dílů `unreachable` před a po; velikost pohledu `walkNet` proti dnešním `routes` + `wear` (kB). Výrazné prodloužení (p90 nad +25 %) ukázat Martinovi na příkladu domu a pole, ne opravovat potichu.
- [x] **Step 2:** zapiš čísla před a po do `building-paths.md` – Výkon (dopočet roku na konci; podíl úloh 2–7 a 8–14 zvlášť, jde-li změřit commit Úlohy 7 v pracovním stromu – jinak jen celkem; vzdálenosti; velikost pohledu).
- [x] **Step 3:** dokumenty podle Files; `npm run check:docs`, `npm run format:check`.
- [x] **Step 4: Commit** `docs(paths): cesty ke stavbám – výsledky a nahrazená pravidla`.
- [ ] **Step 5 (koordinátor, po sloučení):** `npm run db:migrate` jen při změně schématu (žádná se nečeká); testovací svět znovu `npm run db:seed-test-world -- --reset` (Martin 5. 12. 2026 – building-paths.md, Pravidlo 5).

> **Hotovo 7. 12. 2026 – odchylky:** měřeno skriptem `paths-perf/measure-after.mts` (scratchpad; `measure.mts` z 5. 12. importoval smazané `wear.ts` a `route-paths.ts`) ve worktree se třemi commity po vsích střídavě – před 215b64717, po Úloze 7 3fb1a6a45, po 1dbbb9264; testy jiných agentů běžely skoro pořád (zátěž 13–87, 45 ze 63 běhů při testech), proto nejmenší ze 4 běhů. Rok vcelku 40,9 → 26,1 → 28,3 s (5. 12. bez zátěže 33,6 s); cesty 16 % → 1,1 % → 2,1 %, chůze 45,8 % (18,7 s) → 46,6 % (12,2 s) → 46,0 % + místa `placesDay` 9,6 % (15,7 s) – **chůze po síti proti stavu po Úloze 7 nezrychlila** (přepočet hned 5–23× za rok, posouzení míst se změnou mapy) – otevřené. Po dnech = vcelku na všech 7 vsích. Pohled 14,7–38,4 kB (trasy + vyšlapanost) → `walkNet` 4,4–21,3 kB. Vzdálenosti dílů: medián +13 až +40 %, poměr po/před – medián 1,02–1,23, p90 1,40–1,53 (nad +25 %) – Martinovi ukázáno na příkladech (building-paths.md – Výkon): příčiny podle návrhu (dveře → cesta, obcházení svahu a vody bez brodu, pěšiny už nezrychlují) a **dvě vady výpočtu, neopravené**: čtverec dílu přes vodu bere vstup na druhém břehu (Cestice díl 292: 168 → 568 m, správně ≈ 204 m; 7–42 dílů na ves), díl za oknem na poli s částí v okně jde oklikou ke vstupu v okně místo `beyondWalk` (Soutok díl 1092: 740 → 1 885 m, rovně 741 m; 0–22 dílů na ves). Nedosažitelné díly 0 → 0; voda a palivo kratší. Do historie (`docs/design/history/paths-history.md`) navíc proti Files: Přehled, Provoz po cestě, Copánek přes křižovatku, z Pochůzek pro vodu i „Co hráč vidí“, z Odhadu vzdáleností i „Co zůstává“; Stálé trasy a jednorázové přestavby sítě jen s poznámkou, co platí (text zůstal). crafts.md – rudiště (milíř bez cesty) a hliniště.
