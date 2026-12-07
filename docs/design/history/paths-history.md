# Pěšiny, trasy a vznik cest – historie (neplatné sekce)

Sem patří části [paths.md](../paths.md), které přestaly platit; zachované doslova (včetně
Martinových citací), aby šlo dohledat, proč se od nich ustoupilo. **Nic z tohoto textu neplatí** –
platný stav je v paths.md a [building-paths.md](../building-paths.md). Odkazy uvnitř textu míří do paths.md
v době přesunu (některé sekce tam už jen odkazují sem).

## Pravidla 1, 3, 4, 10 a 11 (Martin 22. 10. 2026)

Neplatí od 5. 12. 2026: pravidla 3, 4, 10 a 11 – nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)); pravidlo 1 – nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu). Platí dál pravidla 2, 5–9 (paths.md – Pravidla).

- **Pravidlo 1 – Kudy se chodí:** nejrychlejší cestou. Když je přes louku výrazně rychleji než po cestě, jde
  se po louce.
- **Pravidlo 3 – Vznik:** cesty zakládají jen lidé tím, kudy chodí, hráč je nezakládá ani neruší. Pěšina, po
  které se dost chodí delší dobu, se stane cestou. Nemusí přitom ležet každý rok přesně na
  stejném místě.
- **Pravidlo 4 – Zánik:** cesta, po které se nechodí, postupně zaroste a zmizí. Platí to pro každou cestu,
  i upravenou a vozovou, jen pro ty pomaleji.
- **Pravidlo 10 – Vchody budov:** ke každé stavbě, kam se chodí, vede cesta až k jejímu vchodu, i když se tam
  chodí málo, třeba k hřbitovu jen na pohřby.
- **Pravidlo 11 – Každá cesta vede odněkud někam:** od vchodu budovy, křižovatky nebo kraje mapy k jinému
  takovému místu. Pahýly bez cíle nevznikají, a když po dělení a spojování cest nějaký zbude,
  sloučí se se sousední cestou nebo zmizí. Křižovatka vznikne, jen když se opravdu potkají tři
  nebo čtyři cesty, po kterých se chodí. Na jednom místě se nesmí potkat několik kusů cesty,
  které jsou pro hráče jedna a táž cesta.

## Přehled – jedna veličina od kroku po cestu

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)); uložené trasy nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu).

Návrh Clauda – architektura:

1. **Trasy** (simulace): kdo kam chodí a kudy – jedna trasa na domácnost a cíl, cesty za den.
   Počítá je simulace a **ukládá je do stavu vsi** jako data. Scéna je jen čte (pravidlo 2).
2. **Vyšlapanost** (simulace): kudy trasy vedou, tam se tráva prošlapává; kde se nechodí, dorůstá.
   Jedno číslo na políčko 7,5 m ve stavu vsi. Pěšina, kterou hráč vidí, je vyšlapanost podél tras.
3. **Vznik cesty:** kde vyšlapanost podél trasy dosáhne prahu, vznikne vyšlapaná cesta – celá od
   kotvy ke kotvě (vchod, křižovatka, kraj mapy, cíl), nikdy pahýl.
4. **Stav cesty a zarůstání:** pevná cesta má po kusech stav, který provoz udržuje a bez provozu
   klesá podle druhu cesty; na nule kus zmizí.
5. **Síť:** po každé změně cest jeden úklid v pevném pořadí – souběžné cesty, díry, spojení,
   pahýly, cesty k vchodům a křižovatky.

Viditelná pěšina je tak cesta ve vzniku: kudy se chodí dost, z pěšiny se cesta stane; kudy málo,
pěšina zůstane slabá nebo zmizí. Pěšina „vidět roky“ bez cesty už nastat nemůže – pěšina je vidět
jen tam, kde vyšlapanost roste, nebo kde dorůstá tráva (pak zmizí).

## Cena chůze – zvyk a slévání

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu). Ceny buněk, neprůchodný svah a ploty platí dál (paths.md – Cena chůze); mapa posledních kusů bere tytéž ceny bez zvyku.

- **Zvyk – „výrazně rychleji“ (pravidlo 1, návrh Clauda):** pro výběr trasy stojí buňka mimo
  pevnou cestu navíc **× 1,25**, na pěšině úměrně méně (× 1 + 0,25 × (1 − síla pěšiny)). Přes
  louku se tedy jde, jen když ušetří **víc než 20 % času** proti cestě (1,25 × čas přes louku <
  čas po cestě). Příklad: po cestě 500 m (333 s chůze při 1,5×), přes louku 400 m – 400 s,
  s přirážkou 500 s > 333 s, jde se po cestě; přes louku 250 m – 312 s < 333 s, jde se přes louku.
  Důvod: lidé se drží známé cesty (suchá, bez keřů, ví se, kam vede) a malá zkratka za to nestojí;
  20 % je zřetelně víc než rozdíl, který člověk na krátké trase odhadne. Zvyk je jen pro výběr –
  čas chůze pro práci se počítá skutečnými rychlostmi.

- **Slévání:** ~~domácnosti jdou ke společnému cíli zvlášť, nejvytíženější první~~ – od 8. 11. 2026
  **„pole z domu“**: domácnosti po sobě, nejvytíženější první (součet cest za den ke všem cílům,
  návštěva sousedů vytíží obě domácnosti dvojice, při shodě nižší index – návrh Clauda), **každá
  najednou ke všem svým cílům** – jedno hledání z brány, konec trasy je nejlevnější buňka cíle (při
  shodě vyšší index); pak se všechny její trasy vyšlapou a další domácnost se přidá k pěšinám těch
  před ní (Martin 8. 11. 2026 k [rešerši modelů](../research/2026-11-08-trail-models.md): „Ano“).
  Trasy jednoho domu se neslévají šlapáním, ale sdílejí kmen ze stromu nejkratších cest. Pochůzka
  (voda, dřevo) skončí u nejbližšího místa, nebo na pěšině souseda k místu, je-li nejvýš o 30 %
  dražší (`GOAL_SLACK`). Cíl v jiné souvislé oblasti než brána (za plotem bez branky, za vodou) se
  předem vyřadí. Čerstvě prošlapané buňky a vyšlapanost zlevní (až 1,3×), takže se další trasy
  přidají ke kmeni – souběžné pěšiny nevznikají (Martin 18. 10. 2026: „Pokud už cesta vede tím
  směrem, lidé by měli použít tu, ne si prošlapat vlastní souběžnou.“). Dvě kola jako dřív (Martin 8. 11. 2026 – jedno kolo zatím ne). Model vzniku pěšin (vyšlapanost, sleva po pěšině, zvyk 1,25)
  se nemění; stávající vsi dostanou nové trasy až s příštím přepočtem, žádný jednorázový převod
  (Martin 8. 11. 2026: „A“).

## Kdy se trasy počítají a co se ukládá

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu).

- **Přepočet** jako dřív přepočet chůze: když se změní rozložení vsi (`walkLayoutKey` – obydlí,
  stavby, pole, cesty, ohrady, stáda, kdo kde bydlí), ~~stadia dílů jen 1. dne v měsíci
  (`walkStageKey`)~~ – od 25. 10. 2026 jen geometrie, stadia ne; lidé a stáda jen převáží cesty
  za den ([Stálé trasy](../paths.md#stálé-trasy-25-10-2026), pravidlo 5). Nově i když se změní pevné cesty
  měsíční kontrolou. Výsledek nezávisí na kouscích dopočtu (rozhodují dny změn, ne kousky).
  **Od 8. 11. 2026 jednou za měsíc:** změna mapy tras během měsíce se jen projeví v klíči
  a přepočet proběhne 1. dne dalšího měsíce – najednou za všechny změny; vesničané do té doby
  chodí po staré mapě (Martin 8. 11. 2026: „a“). Hned jen ves bez platných tras (nová, starší
  uložení) a oprava či přestavba cest. **Od 9. 11. 2026** obilné jámy mapu tras nemění a vzdálenosti
  chůze se s trasami přepočítají, jen když se změnilo, na čem závisí kromě pěšin
  ([Obilné jámy a vzdálenosti chůze](../paths.md#obilné-jámy-a-vzdálenosti-chůze-9-11-2026)).
- **Uložení (návrh Clauda):** `VillageState.routes` – den výpočtu, otisk rozložení a seznam tras:
  odkud (vchod obydlí nebo stavby), kam (cíl – `field:<id>`, `water`, `wood`, `cemetery:<id>`,
  `edge:<směr>`…), účel, cesty za den (setiny) a **buňky trasy** jako řetězový kód (počáteční
  buňka a kroky po 8 směrech, 3 bity na krok, base64). Ve Vlkově odhadem 150–300 tras × ≈ 100
  kroků ≈ 10–20 kB. Trasy pod 0,02 cesty za den se neukládají (jako dřív `MIN_TRIP`).
- **Stará ves bez tras** (nebo s jiným otiskem) si je spočítá **při načtení** (`withRoutes`
  v `updateVillage`), i když se jen zobrazuje – scéna má trasy vždy a postavy nestojí.
- **Podrobnosti uložení (návrh Clauda, 24. 10. 2026):** lichý počet kroků končí znakem `=`
  (poslední znak nese jen jeden krok). Účel trasy: pole, sad, stavby, ohrady, kácení a seč –
  práce; hřbitov a posvátná místa – návštěva (rozestavěný hřbitov bez branky také); stáda na
  úhor – stádo. Stará ves dostane trasy po dopočtu do dneška ze sítě posledního dne, bez posunu
  dne – co se dopočtem přepočítalo, už má trasy svého rozložení a znovu se nepočítá.
- **Do prohlížeče** jdou trasy a vyšlapanost jen při změně jejich klíče (`routes.key`, den
  vyšlapanosti); jinak prohlížeč drží poslední. Mez velikosti platí pro stav v databázi.
- **Proč ukládat, ne počítat znovu v prohlížeči:** scéna dřív počítala síť sama z dnešní práce,
  simulace z rozložení při poslední změně – dva vstupy, dva výsledky. Uložená trasa je jedno
  rozhodnutí bez ohledu na to, co prohlížeč ví. Prohlížeč navíc ušetří hledání (A\* po mřížce).
  Vývojové stránky bez serveru počítají trasy stejnou funkcí jádra.
- **Z tras se dopočítá:** osa trasy ve světě (středy buněk, vyhlazení `smoothPathLine` – stejné
  na serveru i v prohlížeči), tempo úseků (podle druhu cesty pod osou), provoz po buňkách,
  čáry pěšin pro scénu (`extractLines` z provozu tras) a vzdálenost chůze pro práci.

## Jedno rozhodnutí – postavy a vzdálenosti po uložené trase

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu). Pravidlo 2 (kudy lidé chodí, určuje simulace) platí dál.

- **Postavy** pro vodu, dřevo, na pole, ke hřbitovu, k posvátným místům, do ohrad a k sousedům
  jdou po uložené trase své domácnosti a cíle – od vchodu domu po trase k cíli, tempem podle druhu
  cesty. Na díl uprostřed pole dojdou po trase k poli a dál přes pole (jako dřív `fieldPath`) –
  trasa míří na pole jako celek a její konec se se stadii dílů nemění ([Stálé
  trasy](../paths.md#stálé-trasy-25-10-2026), pravidlo 2).
  Vlastní hledání tras ve scéně (`path-router.ts`) zmizí.

- **Vzdálenost chůze pro práci** (díly pole, sad, palivo, voda) se měří po tytéž čarách tras
  a pevných cestách jako dřív (`walking.ts`) – čáry jsou nově z uložených tras.

## Vyšlapanost a vznik cesty

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)).

Návrh Clauda (pravidlo 3: „Pěšina, po které se dost chodí delší dobu, se stane cestou. Nemusí
přitom ležet každý rok přesně na stejném místě.“):

- **Vyšlapanost** je číslo na políčko ~~**7,5 m** (2 × 2 buňky terénu pěšin)~~ **3,75 m** (buňka
  mřížky pěšin – [Stálé trasy](../paths.md#stálé-trasy-25-10-2026), pravidlo 4) v souřadnicích světa –
  nezávisí na okně sítě, které se s novými stavbami mění. Ve stavu řídce (jen nenulová políčka,
  celá čísla v setinách) – Vlkov po převodu 3 300 buněk ≈ 16 kB, ustáleně stovky buněk ≈ 2 kB.
- **Den po dni:** každá trasa přidá na políčka, kterými vede, ~~**a na sousední políčka** (± 1 –
  tolerance 7,5–11 m, ať se trasa, která se mezi roky posune, sčítá dál)~~ (od 25. 10. 2026 jen
  ta – stálé trasy se neposouvají) své cesty za den, každé políčko jednou na trasu. **Tráva ubere 1 cestu za den** (dorůstá). Vyšlapanost je mezi 0
  a **1 500**. Jízda vozu se počítá za 2 cesty (vůz udusá víc). Čísla jsou v cestách, kód je
  drží v setinách (1 000 = `WEAR.roadAt` 100 000).
- **Počítá se po intervalech**, ne každý den: mezi dvěma dny změny tras (přepočet, 1. den v měsíci)
  je provoz stálý, takže změna = (provoz − 1) × dny, oříznutá na 0 a 1 500 – přesně jako den po dni,
  celými čísly (deterministicky, nezávisle na kouscích dopočtu). Práce dne (pole, stavby) se do
  intervalu bere ze skutečně odvedené práce po místech (`VillageRoads.labor`, sčítá se denně), ne
  z jednoho dne – přesně jako dřív roční součty.
- **Provozní pole (výkon):** provoz tras po políčkách (~~i se sousedy~~) se spočítá jednou pro každou
  sadu tras (`routes.key`) a drží v paměti, ne ve stavu. Interval pak projde jen políčka s provozem
  nebo s vyšlapaností – jinak by se při dopočtu desítek let (intervaly po dnech, kdy se ves mění)
  trasy razítkovaly znovu a znovu. Z téhož pole bere provoz nová cesta (pás ± 1 buňky); stav kusů
  cest jen z tras, které jdou po cestě (Zarůstání – Provoz po cestě).
- **Trasy za prací (návrh Clauda, 24. 10. 2026):** trasy s účelem práce (pole, sad, stavby,
  ohrady, kácení, seč…) nesou v intervalu skutečně odvedenou práci (`wear.labor`, 1 cesta na
  člověkoden), rozdělenou po trasách k cíli podle jejich cest za den; práce dne, kdy se trasy počítaly, se
  do vyšlapanosti nepočítá – jinak by se práce jednoho dne počítala celý interval. **Stálá část**
  cest (`StoredRoute.base` – chůze na zavedené místo: pole 1,6 cesty za den, ladem 0,4, sad,
  ohrada, vchod stavby, staveniště) vyšlapanost nese celou dobu, jako každá jiná trasa („ke každé
  stavbě, kam se chodí, vede cesta“ – Martin, #6), a práce z `wear.labor` se přičte navíc; trasy
  bez `base` (starší stav) mají stálou část 0. Provoz kusů cest (`trafficAt`, zarůstání) je u tras
  za prací vždy celé `trips`. Zjednodušení: nošení uhlí, rudy a hlíny se počítá 1 cestou na
  člověkoden; práce bez pěší trasy (celá ves, vůz pro vodu) se nepočítá. Práce intervalu se
  přičte před chůzí a dorůstáním (ořez na strop, pak na 0 a strop); zlomky podílů práce po
  políčkách se zaokrouhlují dolů (až 1 setina na políčko a interval).
- **Pěšina, kterou hráč vidí**, jsou čáry tras se silou = vyšlapanost / 1 000 (nejvýš 1), od
  vyšlapanosti 50; vzhled jako dřív pěšina dne (nevýrazná: pás 0,6–1,2 m, krytí 0,2–0,45 – Martin 19. 10. 2026). Nová pěšina tak začíná slabě a sílí, až se z ní stane cesta.
- **Cesta vznikne jen tam, kde se chodí aspoň 2× denně** (Martin 17. 11. 2026: „Nejvýš do 3 let“ –
  vyšlapání cesty nemá trvat desítky let): buňka s provozem **pod 2 cesty za den**
  (`WEAR.formFrom`) nedosáhne meze vzniku – vyšlapanost zůstane pod 1 000 (nejvýš 999,99), tráva
  dál ubírá 1 cestu za den a cesta nevznikne nikdy; při 2 cestách za den vznikne nejpozději za
  1 000 / (2 − 1) = 1 000 dní (≈ 2,7 roku). Platí jen pro vznik: políčko, které už mez překročilo
  (existující cesta), se řídí dosavadními pravidly a udržovací práh 1 cesty za den se nemění.
  Důsledek: stálá část cest k poli (1,6 za den) sama cestu nevyšlape – pole bez dalšího provozu
  zůstane pěšinou, i když se na něm pracuje (Martin 17. 11. 2026: „Nechat bez cesty“) – o vzniku
  rozhoduje jen provoz tras, ne práce.
- **Cesta vznikne**, když vyšlapanost podél trasy dosáhne **1 000**. Měsíční kontrola (1. dne
  v měsíci) vezme čáry tras s vyšlapaností nad prahem mimo pevné cesty (do 5 m od osy jde trasa po
  cestě) a z nich udělá vyšlapanou cestu – **jen celou od kotvy ke kotvě** (Síť – kotvy níž):
  horký kus se po čáře trasy prodlouží oběma směry k nejbližší kotvě nebo pevné cestě, pokud
  vyšlapanost na prodloužení neklesne pod 500; jinak počká na další měsíc. Kratší než 15 m cestou
  není (jako dřív). Souběžnou cestu (do 12 m stejným směrem) vznik nehlídá – sloučí ji úklid
  (Síť, krok 1; návrh Clauda, 24. 10. 2026): trasy se k cestám samy stahují (zvyk, sleva), takže
  souběžná vyšlapaná pěšina skoro nevzniká, a objížďka stavby přes cestu (níž) souběžná být smí.
- **Smazané kusy** (oprava chyby, návrh Clauda; Martin 31. 10. 2026: „úspory jsme se snad
  shodli, že uděláme“): nové cesty měsíce vznikají nad kopií a ves je přijme, jen když všechny
  přežijí úklid; kus, jehož cestu úklid sloučil se starší souběžnou (objížďka podél staré
  cesty), se v dalším kole vynechá – nejvýš 3 kola. Dřív to ves po 3 kolech vzdala a měsíc co
  měsíc zkoušela totéž, takže cesty, které úklid přežijí, nevznikly nikdy (Vlkov: celý rok nic).
  Teď si ves **smazané kusy pamatuje** (podle polohy konců na 1 m) a další měsíce je nezkouší,
  dokud jsou vyšlapané – ostatní cesty vzniknou hned. Kus, který už vyšlapaný není (nebo se mu
  posunul konec), zapomene; zkusí se znovu, až se zase vyšlape. Vlkov: za rok 36 → 41 úseků.
- **Přes plochu staveb nevznikne a napojení ji obejde** (Martin 18. 11. 2026: „Tohle: Po 18 letech
  chůze lidé vyšlapali cestu mezi rozcestím západně od vsi a rozcestím u sadu. se v kronice dost
  opakuje.“; návrh Clauda, D93): osa nové cesty včetně napojení nesmí vést ≥ 5 m plochou staveb –
  stejně jako u cesty k vchodu ([Vchody](../paths.md#vchody)) –, jinak by ji měsíční kontrola příští měsíc
  opustila ([Stavba přes cestu](../paths.md#stavba-přes-cestu-vlkov-martin-23-10-2026)) a z vyšlapaného kusu
  by hned vznikla znovu (Vlkov 894–896: polozemnice postavená na rozcestí u sadu, napojení
  přichycené do konce vozové cesty uvnitř jejího pozemku – každý měsíc nová cesta, za rok „Část
  nepoužívané cesty … zarostla“). Vedlo-li by plochou staveb přichycení napojení do konce nebo
  křižovatky pevné cesty, připojí se nová cesta do nejbližšího bodu osy, odkud plochou vede méně
  (tam pevnou cestu rozdělí); jinak cesta nevznikne. Cesty k vchodům, zemské stezky a úklid se
  napojují jako dřív.
- **Kolik to trvá** (vyšlapanost roste o provoz − 1 za den):

  | Cest za den | Cesta vznikne za      | Příklad                                 |
  | ----------- | --------------------- | --------------------------------------- |
  | pod 1       | nikdy (tráva dorůstá) | jedna domácnost pro dřevo v létě (0,5)  |
  | 2           | 1 000 dní ≈ 2,7 roku  | ves 13 lidí ke hřbitovu (13 × 0,15 ≈ 2) |
  | 3           | 500 dní ≈ 1,4 roku    | dřívější práh (3 cesty dva roky)        |
  | 10          | 111 dní ≈ 4 měsíce    | Vlkov pro vodu (24 lidí × 0,4 = 9,6)    |
  | 30          | 34 dní                | kmen od vsi k polím v žních             |

  Důvod čísel: práh 1 000 drží dřívější tempo (3 cesty denně ≈ 1,5–2 roky) a silný provoz dá cestu
  za sezónu, jak to v krajině chodí; ubírání 1 cesty denně odpovídá tomu, že tráva vyšlapanou
  stopu po jedné chůzi denně do týdnů zacelí (pastviny a meze). Strop 1 500 znamená, že nepoužívaná
  pěšina zmizí nejvýš za 4 roky.

- **Vyježděné cesty:** jízdy vozů jdou do téže vyšlapanosti (× 2) – jednou ročně 1. 11. z ročního
  součtu jízd, který plní jen `flushCartTrips`, podél tras roční sítě vozů (návrh Clauda – trasy
  vozů se neukládají a roční síť se počítá tak jako tak). Příznak vozová (vyježděná) dál dostane kus
  cesty, kudy vozy jezdí – roční kontrola 1. 11. podle provozu vozů (wagons.md – Vyjeté cesty,
  `markCartRoads`, převzetí kusu `takeOverRoads`); samostatné zakládání vozových cest z kandidátů
  (`formCartRoads`) zmizí – vozová trasa mimo cesty vyšlape cestu jako lidé. Jízda přes osetý díl
  (Martin 23. 10. 2026: „Vůz smí přes zaseté pole“ – jen když jiná cesta není; ~~úroda se pošlape~~ od 25. 10. 2026 se nepošlape) se počítá jako každá jiná: kudy vůz jezdit musí, tam vznikne cesta.
- **Kronika** jako dřív: „Kudy se chodí léta, vyšlapala se pevná cesta.“

## Provoz po cestě (Martin 25. 10. 2026)

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)). Provoz tras ani jízdy vozů už stav cesty nedrží; provoz pěších po síti (`networkRoadTraffic`) slouží jen správci k vylepšování cest.

Martin 25. 10. 2026: „Počkej, takže když jde člověk 11 m vedle cesty, tak se to bere, jako by šel po
cestě, ale když jsou konce cesty od sebe dál než 5 m, tak se to bere, jako by byly nespojené?“
a „proč by lidé chodili kousek vedle, když tam je cesta?“ Ve Vlkově objížďky kolem nových pozemků
držely opuštěné kusy staré cesty naplno (stav cesty bral provoz z políček 7,5 m i se sousedy –
dosah ≈ 11 m), takže kolem pozemků zůstávaly smyčky.

- **Stav kusu cesty nese jen provoz tras, které šly po ní** – trasa prošla pásem úseku v mřížce
  chodců (buňka do 0,75 buňky od osy, jako pás cesty pro vozy; při buňce 3,75 m ≈ 2,8 m – jen
  zaokrouhlení mřížky, mřížka vede cestu nejbližší řadou buněk). Žádné sousední políčko. Platí pro
  zarůstání i pro živá ramena křižovatek. Návrh Clauda – čísla v `ROAD_TRAFFIC`.
- **Ověření pásu na Vlkově** (scratchpad `diag-roads-band`, návrh Clauda): po 1 / 6 / 12 měsících
  s jednorázovou opravou sítě i bez ní je stav kusů živých úseků min i medián 94 / 93 / 91 % (bledne
  jen vozová cesta k okraji mapy bez vozů – za 30 let); do 5 let by nezarostl žádný kus, po kterém
  vedou trasy. Trasa vede vedle pásu jen u dvou kusů, kde se osa od trasy rozchází: stará vyšlapaná
  #906 podél plotu hřbitova (bez opravy; oprava ji nahradí vozovou) a začátek vozové #936 (osa
  zemních prací až 9 m od trasy) – blednou za 11 a 53 let. Pás 1 buňky by je držel jen překlopením
  mediánu, rozchod os řeší oprava sítě, ne šířka pásu – **pás zůstává 0,75 buňky**.
- **Opuštěný úsek provoz nedostane nikdy** – bledne podle druhu a zmizí. Souběžný úsek, kudy trasy
  nevedou, zaroste.
- **Kus pod hotovou stavbou zmizí do roka** (stav nejvýš na 330 dní – s měsíční kontrolou nejpozději
  ve 12. měsíci), ať je jakéhokoli druhu (návrh Clauda).
- Pravidlo 3 („cesta nemusí ležet každý rok přesně na stejném místě“) platí pro **vznik**
  z vyšlapanosti – tam tolerance (políčka 7,5 m se sousedy) zůstává.

## Síť – kotvy, pahýly a úklid (pravidlo 11)

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)).

**Vozové cesty se napojují taky** (Martin 25. 10. 2026: „Žádná cesta nemůže existovat jen tak sama
v prostoru, vždycky musí spojovat dvě místa – kombinaci budov a křižovatek.“; návrh Clauda): úklid
zacelí díru do 12 m (`ROAD_JOIN`) i u hotové vozové cesty – dřív je vynechával (Vlkov: vozová
k severnímu okraji končila 6,2 m od cesty u hřbitova a byla bez napojení). Vynechá jen konec
rozestavěné vozové cesty (leží na ose zemních prací se stavbou – stavba ji tam vede dál). Opuštěný
kus cílem napojení není – díra se zacelí k živé cestě za ním.

Návrh Clauda:

- **Kotvy** – místa, kde smí cesta končit:
  - **vchod stavby** (do 3 m) – brána obydlí, branka hřbitova a ohrady, předek modly a svatyně,
    vchody dílen a humna (`entrances.ts`);
  - **vchod křižovatky** (rameno – Křižovatky níž);
  - **kraj mapy** – kam vedou cesty k sousedům;
  - **cíl** – konec trasy, jejíž cíl nemá vchod (voda, dřevo, pole, sad, louka, pastva): bod, kde
    trasa končí, ± 7,5 m – břeh vody, okraj pole, sadu, lesa, louky nebo pastvy. Pravidlo 11
    jmenuje vchody, křižovatky a kraj mapy; cíl přidává Claude, protože cesta k vodě nebo na pole
    nemá vchod a končit musí (Vlkov – cesta k vodě). Zjednodušeno po recenzi (dřív „aspoň polovina
    cest končí do 25 m“).
  - Návrh Clauda (24. 10. 2026, Úloha 5): kotvy dá sama sada tras – trasa začíná v bráně domu
    a končí ve vchodu stavby (síť ji tam vede), u cíle bez vchodu nebo na kraji mapy. Vchod stavby,
    kam nikdo nechodí, kotvou být nemusí – cesta tam nevznikne. Kotvou je i pevná cesta (nová cesta
    se k ní připojí rozcestím).
- **Pahýl** je konec mimo kotvu a mimo jinou cestu. Nevznikne – nová cesta se zakládá jen od kotvy
  ke kotvě (Vyšlapanost a vznik cesty). Zbude-li po zarůstání, dělení nebo spojování, **zmizí**
  v nejbližším úklidu, bez ohledu na délku (křižovatka u něj se přepočítá a dvě zbylé cesty se
  spojí – „sloučí se se sousední cestou“; konec do 12 m od jiné cesty se k ní napojí jako díra).
  Výklad zadání (návrh Clauda, 24. 10. 2026; Martin, #6: „Pahýly bez cíle nevznikají, a když po
  dělení a spojování cest nějaký zbude, sloučí se se sousední cestou nebo zmizí.“): neplatí žádná
  výjimka podle délky ani podle toho, že tudy vede trasa – kus, jehož konec není u kotvy, mizí
  celý až k nejbližšímu uzlu. **Upravená a vozová cesta** (hráč do ní investoval) mizí jen
  pomaleji (Martin, #6: „Platí to pro každou cestu, i upravenou a vozovou, jen pro ty pomaleji“):
  zarůstá podle `ROAD_DECAY`, nezkracuje se. Návrh Clauda (24. 10. 2026, Vlkov – 25 m zbytek
  upravené cesty 547 po uříznutí zarůstáním od kraje mapy): **zbytek upravené nebo vozové cesty
  kratší než 30 m** (`ROAD_STUB.remnantM`) s koncem mimo kotvu se v úklidu sloučí se sousední
  cestou (konec u jiné cesty – díra, krok 2; uzel, ze kterého vycházel, se spojí – krok 3), jinak
  zmizí; delší upravený nebo vozový úsek bez cíle dál jen zarůstá.
- **Úklid** po každé změně cest (měsíční kontrola, dostavěné vylepšení, převod) v pevném pořadí:
  1. **souběžné cesty a copánky** – dnešní pravidla ([roads.md – Úseky a
     rozcestí](../roads.md#úseky-a-rozcestí): do 12 m stejným směrem, kus od 25 m; copánek mezi
     stejnými uzly do 25 m, krátký vzdálený kus se toleruje – níž; copánek přes 1–2 mezilehlé uzly
     – [Copánek přes křižovatku](../paths.md#copánek-přes-křižovatku-26-10-2026)); silnější je vyšší druh, pak víc provozu, pak starší – vozová
     a upravená cesta tak pohltí souběžnou vyšlapanou (Vlkov – voda);
  2. **díry** do 14 m mezi konci a cestou se zacelí (jako dřív);
  3. **uzly se dvěma konci** se spojí do jednoho úseku (jako dřív `mergeRoadChains`, různé druhy
     zůstanou úseky jedné cesty hráče);
  4. **pahýly** (výš);
  5. **cesty k vchodům** (Vchody níž);
  6. **křižovatky** (níž).

  Cesta, kterou úklid hned po vzniku sloučí se starší (krok 1), nevznikne a ves si její kus
  pamatuje (Vyšlapanost a vznik cesty – Smazané kusy).

- **Jedna cesta hráče se v uzlu nepotká sama se sebou** (pravidlo 11): ramena křižovatky patří
  různým cestám hráče. Dva úseky mezi stejnými uzly jsou copánek (krok 1) a okruh přes jednu
  křižovatku se rozdělí v nejvzdálenějším bodě na dvě cesty hráče.
- Návrh Clauda (24. 10. 2026, Vlkov – voda, copánek s krátkým vzdáleným kusem): slabší úsek smí od
  silnějšího odběhnout nad 25 m souvisle nejvýš max(25 m, 8 % své délky) a nejdál 50 m – oblouk
  kolem překážky je pořád ta samá cesta, jinak by copánek unikl o pár metrů (496 vs. 509: 26,6 m
  na ≈ 10 m). Delší nebo vzdálenější kus = dvě cesty. Jabloně smazaného úseku přecházejí na
  silnější cestu bez omezení dosahu (jsou u téže trasy, nezanikají).
- Návrh Clauda (24. 10. 2026, Úloha 8):
  - úklid běží v měsíční kontrole, jen když se od minulého úklidu změnily cesty, nebo když nové
    kotvy a trasy dají práci (pahýl, díra, okruh, vchod bez cesty) – bez změny nic, žádná nová id;
  - **upravená a vozová cesta** (postavil je hráč – Převod: „upravené a vozové zůstanou“) se jako
    pahýl neodstraňuje; zbytek kratší než 30 m zmizí (výš), delší zůstane a zarůstá podle druhu;
  - vyšlapaný pahýl zmizí vždy, i delší než 30 m a i když po něm vede trasa (stará cesta oklikou
    u vozové cesty zůstává, jen když oba konce leží u kotev nebo na jiných cestách);
  - kraj mapy je kotva v pásu od okraje terénu pěšin (10 m) po konec zemských stezek k sousedům
    (`TRAIL.edgeBandM` 20 m) a ještě 7,5 m tolerance – cesty k sousedům tam končí;
  - vchod, který cestu nedostane (spojka by byla kratší než 3 m), nespouští úklid každý měsíc –
    `accessDue` počítá tutéž cestu jako `accessRoads`;
  - konec úseku se díře nepřipojí zpět do uzlu, ze kterého úsek vychází (vznikal okruh tam a zpět);
    malý okruh se rozdělí a zmizí jako copánek a pahýl.
  - Vchod má cestu, i když kolem něj (do 3 m) vede pevná cesta, která v něm nekončí; cesta k vchodu
    smí být kratší než 15 m (spojka do branky, nejméně 3 m).
- **Co hráč vidí – konce cesty** (Martin 25. 10. 2026: „Žádná cesta nemůže existovat jen tak sama
  v prostoru, vždycky musí spojovat dvě místa – kombinaci budov a křižovatek. Pokud cestu označím,
  měl bych v panelu cesty vidět, která místa to jsou a moci je také označit.“): panel cesty ukáže
  oba konce cesty hráče jako ikony – stavbu u vchodu (obydlí, hřbitov, ohrada, humno, modla,
  svatyně, obilná jáma…) nebo cíl bez vchodu (pole, sad, háj, voda, les, louka, pastva),
  křižovatku, kraj mapy se šipkou směru. Jiná cesta (napojení bez křižovatky) **není platný konec**
  – porušuje pravidlo 11 – a ukáže se jako varování s vykřičníkem „Cesta končí na jiné cestě bez
  křižovatky.“; klik dál vybere tu druhou cestu, ať je vidět, co je to za kus. Klik na ikonu
  vybere stavbu, pole, křižovatku či cestu; kraj mapy, voda a les vybrat nejdou. Název je jen
  v popisku („Obydlí – polozemnice“, „Křižovatka“, u kraje mapy soused, kam cesta vede – „Cesta do
  Lhoty“; Martin 15. 11. 2026: „ta cesta přece někam vede“). Konec, který nikam
  nevede (porušení pravidla 11), je červené varování „Cesta tu nikam nevede.“ – pomůže hledat
  chyby sítě. Návrh Clauda: co na konci je, se pozná stejnými kotvami jako v úklidu – napřed
  křižovatka, která má úsek v rameni, pak nejbližší kotva v dosahu (vchod 3 m, cíl 7,5 m, nejméně
  6 m jako konec trasy), pás kraje mapy, jiná cesta do 4 m; jinak nikam. Vlkov (den 115545):
  z 23 cest mají 3 konec nikam (cesty 975, 1012, 1019).

## Copánek přes křižovatku (26. 10. 2026)

Neplatí od 5. 12. 2026 – úklid sítě nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)).

Martin 26. 10. 2026: „Udělej zrychlení a opravy cest“ – zbylé návrhy auditu cest Vlkova
(25. 10. 2026). Audit našel okruhy, které úklid nechal: copánek se ruší jen mezi týmiž dvěma uzly,
ale dvě souběžné cesty spojené přes mezilehlou křižovatku (Vlkov den 115545: upravené cesty 781
a 786 a vozová 940 kolem jednoho domu, 83 m) zůstanou obě.

Pravidlo (návrh Clauda, čísla `ROAD_BRAID_RING`):

- Slabší úsek A–B zmizí jako copánek i tehdy, když druhá větev z A do B vede přes **1–2 mezilehlé
  uzly** a skládá se jen ze silnějších úseků (pořadí jako u copánku – vyšší druh, oklika delší
  o víc než 5 %, víc provozu, starší). Slabší úsek se od druhé větve nesmí vzdálit víc než 25 m
  (krátký vzdálený kus se toleruje jako u copánku) – je to tatáž cesta.
- **Okruh** obou větví je nejvýš **150 m** a uvnitř neleží **žádná stavba ani pozemek** (obydlí,
  ohrada, hřbitov, modla, svatyně, humno, milíř, obilná jáma, díl pole, sad). Martin 26. 10. 2026:
  „Ať kruhy kolem domů zůstanou“ – okruh kolem stavby je cesta kolem pozemku (každá strana slouží
  jiným vchodům) a zůstane; copánkem je jen prázdný okruh. Obydlí, modla, humno, milíř a jáma se
  počítají středem; **pozemky** (díly pole, sad, hřbitov, ohrada) tím, zda okruh obsahuje kterýkoli
  střed nebo roh jejich čtverců, ne jen střed celku – střed hřbitova z průměru čtverců může
  u nekonvexního hřbitova ležet mimo něj (návrh Clauda, konzervativně).
- **Jediný přístup ke stavbě zůstane** (návrh Clauda): slabší úsek, do `ROAD_ANCHORS.entranceM`
  (3 m) od jehož osy leží vchod stavby a žádný jiný živý úsek tam nevede, se nezruší – stejně pozná
  vchod s cestou `accessRoads`. Jinak by ho měsíční kontrola vchodu založila znovu jako slabší
  úsek A–B a příští měsíc by zmizel zas (oscilace).
- Vozová cesta a cesta ve stavbě jako slabší nezmizí (hráč do ní investoval), jako u copánku.
- Úklid ji hledá v kroku 1 po copáncích mezi týmiž uzly; měsíční kontrola ji hledá i v síti beze
  změny, takže **starší ves převod nepotřebuje** – copánek zmizí při nejbližším měsíčním kroku cest.
- Vlkov: copánek přes křižovatku se řídí jen prázdným okruhem; okruhy kolem domů (např. 781 + 786 +
  940 kolem domu na stavu z auditu, den 115545) zůstanou. Okruh vozových cest 936 + 1041 + 1054
  kolem ohrady zůstává také – všechny tři jsou vozové (řeší ho [Zdvojená vozová
  cesta](../paths.md#zdvojená-vozová-cesta-26-10-2026)).

## Stavba přes cestu (Vlkov, Martin 23. 10. 2026)

Neplatí od 5. 12. 2026 (objížďka) a 7. 12. 2026 (kus pod stavbou už prvním dnem práce) – nahrazeno [building-paths.md](../building-paths.md) – Otázka 4 plánu (Martin 5. 12. 2026 podle doporučení: „Zadej to subagentovi“) a Implementace – Objížďka. Kus pod hotovou stavbou se dál opouští.

Ve Vlkově vůz pro vodu nejezdil: oplocený pozemek polozemnice stál přes cestu od ohrady volů
a objížďka vedla přes ozim (Martin 23. 10. 2026 – [wagons.md](../wagons.md), Vůz přes zaseté pole).
Nový systém přehrazení řeší sám (návrh Clauda):

- **Kus pod hotovou stavbou** (pozemek, ohrada, hřbitov, okrsek svatyně, dílna – vše, co je
  v mřížce chodců neprůchodné) je hned **opuštěný** – vypadne ze sítě a zaroste; zbytky cesty po
  obou stranách žijí dál, pokud po nich vede trasa. Platí i pro úsek hotové zemské stezky a vozovou
  cestu (zemní práce zůstanou) – stezka pak vede po živých zbytcích. Návrh Clauda (24. 10. 2026,
  Vlkov – Martin: „tenhle úsek vede skrz domy“).
- **Objížďka:** trasy (a vozy) obejdou stavbu nejrychlejší cestou kolem – uličkou, okrajem pole,
  loukou; vůz přes osetý díl jen když jinudy nejde. Vyšlapaná objížďka se stane cestou jako každá
  jiná a napojí se na zbytky staré cesty (kotva „jiná cesta“ – `joinPoint`, `splitRoad`). Kudy vede
  nová cesta, tudy pak jezdí i vůz (úrodu od 25. 10. 2026 nepošlapává nikdy).
- Nahrazuje „zrušit kus cesty pod stavbou může přijít později“ ([roads.md – Co platí
  dál](../roads.md#cesta-je-cesta--povrch-pod-ní-a-zarůstání)). Branka nového obydlí do cizího
  pozemku dál nesmí (Vchody).

## Vchody – cesta k vchodu

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)). Vchody staveb platí dál.

- **Cesta k vchodu (pravidlo 10):** měsíční kontrola najde hotové stavby, ke kterým se za
  posledních 12 měsíců chodilo (provoz trasy ke stavbě, i pohřby), a u jejichž vchodu nekončí
  pevná cesta. K takové stavbě vznikne **vyšlapaná cesta po nejvytíženější trase od vchodu** až
  k první pevné cestě, křižovatce nebo jiné kotvě – bez ohledu na vyšlapanost. Dokud se ke stavbě
  chodí, cesta k vchodu nezarůstá (stav drží na plném) – odvozuje se z konce cesty ve vchodu
  a návštěv stavby za 12 měsíců, žádné zvláštní pole (zjednodušení po recenzi); opuštěná stavba
  ([abandonment.md](../abandonment.md)) ji přestane držet a zaroste podle druhu.
- **Cesta k vchodu uvnitř plochy staveb nevznikne** (Martin 17. 11. 2026: „zdá se, že tohle se
  opakuje každý měsíc“; návrh Clauda, D89): osa cesty k vchodu včetně napojení na pevnou cestu
  nesmí vést ≥ 5 m (`BLOCK_MIN_RUN_M`) neprůchodnou plochou staveb – kus pod stavbou by měsíční
  kontrola příští měsíc opustila ([Stavba přes cestu](../paths.md#stavba-přes-cestu)) a vchod bez cesty by ji
  hned založil znovu (Vlkov: vchod ohrady s přistavěným čtvercem, napojení přes rozcestí uvnitř
  ohrady – každý měsíc nová cesta a zápis v kronice). Takový vchod cestu nemá a úklid kvůli němu
  neběží (`accessDue`).
- **Roky chůze v kronice** (`road-formed`; Martin 17. 11. 2026: „Po 92 letech chůze … Vyšlapání
  cesty přece netrvá 92 let“; návrh Clauda, D89): křižovatka na konci stáří neurčuje – roky se
  počítají od nejstaršího dne, kdy mohla začít chodit některá uložená trasa, která po cestě vede
  (aspoň 60 % bodů osy do buňky od čáry trasy; trasa začne, až když stojí obě její místa), spolu
  s druhým koncem; bez takové trasy zůstává stáří druhého místa.
- **Roky chůze nejvýš jako doba vyšlapání** (Martin 18. 11. 2026: „18 let na vyšlapání cesty je
  kurevsky dlouho, je to celá generace“; návrh Clauda, D93): stáří pěšiny (výš) je jen horní mez –
  roky chůze jsou nejvýš tolik, za kolik se cesta vyšlape z provozu nové osy podle čísel
  vyšlapanosti: ⌈1 000 / (provoz − 1)⌉ dní, tedy při 2 cestách denně 1 000 dní (≈ 2,7 roku –
  Martin 17. 11. 2026: „Nejvýš do 3 let“), při 10 cestách ≈ 112 dní (pod půl roku – zápis bez
  doby). Cesta z vyšlapanosti vznikla až od 2 cest denně, takže u ní roky chůze nikdy nepřesáhnou
  1 000 dní, i když medián provozu po ose vyjde menší (D93 doladění). Cesta k vchodu (vzniká bez
  ohledu na vyšlapanost) pod 2 cesty denně dostane stáří pěšiny. Trasa, po které nikdo nechodí
  (0 cest), stáří neurčuje.
- **Hřbitov (Vlkov):** plot je neprůchodný, trasy končí v brance, pohřby a návštěvy jdou do
  provozu – cesta vede do branky, ne podél plotu.
- **Cesta do branky** (Martin 25. 10. 2026: „Jeden z největších problémů vidím tady u hřbitova“;
  návrh Clauda): cesta, která jde do 3 m od vchodu, ale v něm nekončí, vchod dřív „obsloužila“ jen
  tím, že šla kolem (Vlkov: 1,9 m od branky hřbitova). Teď se její osa **ohne přes bod 1,5 m před
  vchodem** (ve směru, odkud trasa přichází; ohyb 4 m osy na každou stranu, konce cesty zůstanou),
  takže cesta skutečně ústí do branky. Vozová cesta se neohýbá (zemní práce) – je široká 3,5 m
  a vchod do 3 m od osy má na okraji cesty (zjednodušení). Neohýbá se ani úsek ve vylepšení ani
  zemská stezka (osa leží na rozestavěných zemních pracích a kusech stezky), a nová osa ani bod
  před vchodem nesmí vést přes plot, stavbu ani vodu bez brodu (vzorky po 0,5 m). Pak cesta
  zůstane, jak je: vede do 3 m od vchodu, takže krátká spojka do branky nevznikne (vchod cestu
  má – kotva vchodu do 3 m) a spojka by byla kratší než nejkratší cesta k vchodu; branku obslouží
  okraj cesty jako u vozové (návrh Clauda).
- **Staveniště** mají práci ze všech stran jako dřív – plot nebo příkop teprve vzniká; cesta
  k vchodu vznikne až u hotové stavby.

## Pochůzky pro vodu – kam, cesta a co hráč vidí

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu); místo pro vodu – Martin 5. 12. 2026: „Místo u vody, kde se nabírá voda na pití také můžeme považovat za stavbu i když není vidět“ a „ano, jedno místo“ (Otázka 6 plánu). Kolik, čas je práce a voda vozem platí dál.

- **Kam:** vždy k nejbližší vodě – suchý břeh u potoka, bez meze vzdálenosti. Okno tras sahá vždy
  k vodě (`villagePathBounds` – rozšíří se jen k nejbližšímu vodnímu políčku, ± 45 m, do 1 000 m).

- **Cesta:** pochůzky domácností se slijí na společnou trasu; břeh je cíl (kotva), takže cesta
  k vodě vede od vsi až k vodě. Vlkov (24 lidí): ≈ 9,6 cesty denně – cesta za ≈ 4 měsíce
  (dřív po dvou ročních kontrolách).

- **Co hráč vidí:** lidé pro vodu jdou s vahadlem a vědry po uložené trase své domácnosti
  (Jedno rozhodnutí) – tedy po vozové cestě, vede-li tam trasa simulace.

## Pěšiny a práce

Neplatí od 5. 12. 2026 – pěšiny nahrazeno [building-paths.md](../building-paths.md) 5. 12. 2026 – cesta vzniká jen ke stavbě, vyšlapou ji stavitelé během stavby, drží ji stavba, ne provoz; vyšlapanost, vznik cest z ní, úklid sítě a pěšiny dne zmizely (implementováno 5.–7. 12. 2026, plán [2026-12-05-building-paths.md](../../superpowers/plans/2026-12-05-building-paths.md)); vzdálenosti nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu).

Stav: Martin 18. 10. 2026 („Tam, kde bude vyšlapaná cesta, ať se chodí o něco lépe než tam, kde
není.“), rychlosti Martin 19. 10. 2026, zbytek návrh Clauda. Platí dál:

- Po plné pěšině 1,3× rychleji než po louce (slabší úměrně síle – nově síla = vyšlapanost),
  přes díl v osevu pěšina nezrychlí. Po pevné cestě podle druhu ([roads.md](../roads.md)).
- **Vzdálenost dílu pole pro práci** se měří chůzí z nejbližšího obydlí: rovně, nebo rovně k čáře
  trasy, po ní a rovně na díl – kratší z obou (`walking.ts`). Stejně čtverce sadu, palivo a voda.
  Od 31. 10. 2026 je to výslovně **odhad** (Odhad vzdáleností níž) – rovně i les a objížďka přes
  brod.
- **Kdy se přepočítá:** s trasami (Kdy se trasy počítají).
- **Uložení:** `walkDistanceM` dílů a čtverců sadu, `forestWalkM` a `waterWalkM` obydlí – jako
  dřív. Kalibrace bez krajiny počítá dál vzdušnou čarou a cesty nemá.

## Odhad vzdáleností – chodec po síti, co zůstává a kudy chodí postavy

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md – Chůze po síti](../building-paths.md#chůze-po-síti), 5. 12. 2026 – lidé chodí po síti cest a mimo ni jen poslední kus k cíli, trasy domácností se nehledají ani neukládají (implementováno 6. 12. 2026, Úlohy 8–14 plánu). Odhad pro vozy (rovně, jen brodem, opevnění branou, svah) platí dál (paths.md – Odhad vzdáleností).

- **Síť zrychluje dál:** chodec po pěšinách stálých tras (síla z vyšlapanosti) a pevných cestách
  (stupeň, olemování, mokřina a brody na ose) – graf os, ne mřížka; vůz po pevných cestách
  (rychlost vozu podle druhu, vyježděná, olemování), na síť najede v nejbližším bodě každé cesty.
  **Chodec stejně** (od 31. 10. 2026 – návrh Clauda „vzdálenosti chůze s jedním napojením“,
  Martin 31. 10. 2026 na čtyři jisté úspory: „Ano“): z obydlí na síť a ze sítě k dílu, čtverci
  sadu, vodě či okraji lesa jen v nejbližším bodě (vzdušnou čarou) každé pěšiny a cesty, ne
  v kterémkoli bodě sítě. Chůze tak síť nikdy nezkrátí víc než dřív – kde by se vyplatilo
  sejít z pěšiny šikmo dřív nebo později, vyjde o kus déle. Vlkov (3 783 dílů, přepočet
  `routes-v10`): medián +1,5 % (+4 m), 90 % dílů do +8 % (+26 m), nejvíc +22 % (+88 m),
  průměr 336 → 345 m; voda z obydlí medián +0,3 %, okraj lesa 8 z 10 obydlí beze změny.

- **Co zůstává:** stálé trasy (pěšiny) se hledají jen se stavbou nebo zánikem stavby ~~a trasy
  k práci dne 1. dne v měsíci~~ (od 31. 10. 2026 trasy k práci dne nejsou – Stálé trasy,
  pravidlo 5) – z nich je provoz a vyšlapanost jako dosud. Roční síť vozů 1. 11.
  (jízdy roku do vyšlapanosti a příznak vozová) hledá trasy vozu jednou za rok.

- **Kudy chodí postavy ve scéně** (1. 11. 2026 – Martin: „Koukám na tuhle buchtu: person 4431,
  která jde na pole. Ale místo, aby to vzala po cestě … tak šla přímo skrz pole.“ a „Tenhle týpek:
  person 4473 šel pro dřevo a taky se vysral na cesty a šel přímo“; model návrh Clauda): postava
  jde **týmž modelem jako odhad simulace** – kratší z „rovně“ a „rovně k nejbližšímu bodu
  pěšiny či cesty, po síti a z nejbližšího bodu rovně k cíli“; síť jsou pěšiny stálých tras se
  silou z vyšlapanosti a pevné cesty (stupeň, olemování, mokřina a brody), rovně po půdě krajiny
  a polí – tatáž data jako simulace, takže délka činnosti (odhad) je cena právě té trasy. Platí
  pro všechny cesty chodců (pole, dřevo, voda, stádo, dílna, stavba, jízdy vojvody). Uložená
  trasa domácnosti, která začíná u brány a končí u cíle, má přednost, jen když je chůze po ní
  nejvýš o 10 % delší než nejkratší podle odhadu. Trasa po síti nesmí přes dům, plot ohrady, hrob
  ani vodu mimo brod (jinak rovně kolem domů, pak uložená trasa, pak síť s mírnějším měřítkem
  provozu). Dřív scéna šla po uložené trase jen tehdy, když končila do 30 m od cíle – na velkém
  poli a ke skupince stromů tak šla rovně (Vlkov: z domu 2137 na 3 782 dílů polí 3 246 rovně,
  po síti 0; teď po síti 3 530, rovně 46).
