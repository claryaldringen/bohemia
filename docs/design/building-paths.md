# Cesty ke stavbám – vyšlapané při stavbě

Stav: **schváleno** – Martin 5. 12. 2026 bod po bodu (tabulka níž); **implementováno 5.–7. 12. 2026**
(plán [2026-12-05-building-paths.md](../superpowers/plans/2026-12-05-building-paths.md), Úlohy
1–17 – [Implementace](#implementace-57-12-2026), [Výkon](#výkon)). Nahrazuje v [pěšinách](paths.md)
vznik cest z vyšlapanosti, úklid souběžných cest a pěšiny dne a s chůzí po síti i trasy domácností;
nahrazené části paths.md jsou v [historii](history/paths-history.md).

## Proč

Martin 5. 12. 2026 (ke dvěma souběžným pěšinám vedle sebe ve vsi): „Pojďme znova upravit systém
cest - dálkové trasy alá vyšlapaná pěšina jsou jasné. Ale furt zlobí prošlapávání“ a „Pojďme ty
cesty navrhnout úplně jinak - když se postaví nová stavba, vyšlape se už během stavby k této nové
stavbě cesta. Tím pádem můžeme úplně zrušit pěšiny dne a podle mě tím získáme navíc spoustu
výkonu“.

Dnes cesta vzniká z vyšlapanosti podél tras, po kterých se chodí (paths.md – Vyšlapanost a vznik
cesty), a měsíční úklid sítě slučuje souběžné kusy a pahýly. Z toho plynou souběžné pěšiny, pahýly
a cesty, které vznikají pořád znovu.

## Rozhodnutí Martina

| Rozhodnutí                                                                                                                                                                                                                                                                                                                               | Kdo a kdy                                                                                                                                                                                                                                                                                                            |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cesta k nové stavbě se vyšlape už během její stavby; pěšiny dne zmizí                                                                                                                                                                                                                                                                    | Martin 5. 12. 2026 (citát výš)                                                                                                                                                                                                                                                                                       |
| Cesty vedou jen ke stavbám – na pole, do lesa a na louky se chodí bez cesty; k sousedům jen zemská stezka, kterou staví hráč                                                                                                                                                                                                             | Martin 5. 12. 2026: „Ano, cesty jen ke stavbám“                                                                                                                                                                                                                                                                      |
| Cesta k nové stavbě se napojí na nejbližší cestu sítě (kudy je to pěšky nejrychleji) odbočkou s křižovatkou – síť roste od dvorce jako strom                                                                                                                                                                                             | Martin 5. 12. 2026: „ano, od nejbližší cesty“                                                                                                                                                                                                                                                                        |
| Cesta se objeví prvním dnem práce na staveništi jako slabá stopa, s postupem stavby tmavne, s hotovou stavbou je to plná vyšlapaná cesta; rychlejší chůze od prvního dne, žádná práce navíc (vyšlapou ji stavitelé)                                                                                                                      | Martin 5. 12. 2026: „Ano“ (návrh Clauda)                                                                                                                                                                                                                                                                             |
| Cesta zůstává, dokud stojí stavba, ke které vede (i když se tam chodí málo); se zánikem stavby (stržení, rozpad) začne zarůstat kus, který vedl jen k ní – vyšlapaná za 5, upravená za 15, vozová za 30 let jako dnes; kusy k jiným stavbám zůstanou                                                                                     | Martin 5. 12. 2026: „ano“ (návrh Clauda)                                                                                                                                                                                                                                                                             |
| Lidé chodí po cestách a mimo ně jen poslední kus k cíli (pole, les, voda, louka): po síti k místu cesty nejbližšímu cíli, odtud bez cesty; vzdálenosti se počítají ze sítě cest a přepočítají jen se změnou staveb, polí a cest (nahrazuje pravidlo 1 v paths.md – „přes louku, když je výrazně rychleji“, a zvyk 1,25)                  | Martin 5. 12. 2026: „Ale vždyť síť cest a tím pádem i vzdáleností je známá a mění se jen stavbami“, pak „Ano, chodí po cestách a mimo ně jen poslední kus.“                                                                                                                                                          |
| Rudiště u vody je stavba (cesta k němu); místo u vody, kde se nabírá voda na pití, je stavba, i když není vidět; k poli, sadu a vinici dál od vsi vede cesta k jejich nejbližšímu okraji                                                                                                                                                 | Martin 5. 12. 2026: „Další věc - rudiště u vody je považováno také za stavbu. Místo u vody, kde se nabírá voda na pití také můžeme považovat za stavbu i když není vidět. Pokud bude pole, sad či vinice dál od vsi, ať vede cesta k nejbližšímu okraji takového pole. Zbývá už jen vymyslet, jak to udělat s lesem“ |
| Les: lesní místo u okraje lesa nejblíž vsi (dříví na topení i klády pro stavbu) je neviditelná stavba s cestou; když les ustoupí a nejbližší okraj se posune, posune se lesní místo, vyšlape se nová odbočka a stará zaroste jako cesta ke stržené stavbě; do lesa od něj bez cesty (poslední kus)                                       | Martin 5. 12. 2026: „ano“ (návrh Clauda)                                                                                                                                                                                                                                                                             |
| Pole, sad a vinice jsou „dál od vsi“, když je jejich nejbližší okraj dál než 50 m od nejbližší cesty; cesta k okraji vznikne prvním dnem zakládání (plán – Otázka 5)                                                                                                                                                                     | Martin 5. 12. 2026: „ano, 50 m“                                                                                                                                                                                                                                                                                      |
| Ves má jedno místo pro vodu – u vody nejbližší vsi, nehýbe se; pro vodu chodí všichni tam (plán – Otázka 6)                                                                                                                                                                                                                              | Martin 5. 12. 2026: „ano, jedno místo“                                                                                                                                                                                                                                                                               |
| Hliniště je stavba s cestou jako rudiště (plán – Otázka 7)                                                                                                                                                                                                                                                                               | Martin 5. 12. 2026: „ano“                                                                                                                                                                                                                                                                                            |
| Z domu bez cesty (starší vsi po převodu) se jde od dveří bez cesty k nejbližší cestě a dál po síti (plán – Otázka 8)                                                                                                                                                                                                                     | Martin 5. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                            |
| Chůze se přepočítá hned, jakmile vznikne nebo zanikne stavba, pole nebo cesta (ne až 1. den měsíce – mění rozhodnutí Martina z 8. 11. 2026) (plán – Otázka 9)                                                                                                                                                                            | Martin 5. 12. 2026: „ano, hned“                                                                                                                                                                                                                                                                                      |
| Vozy beze změny – vlastní vozová síť, smí přes louku a strniště, přes pole jen při objížďce víc než 4× delší (plán – Otázka 10)                                                                                                                                                                                                          | Martin 5. 12. 2026: „ok“                                                                                                                                                                                                                                                                                             |
| Otázky plánu 1–4 podle doporučení: cestu dostanou i kostel, molo a lom, most se napojí bližším koncem, milíř a obilné jámy ne; první stavba nové vsi cestu nemá, další se napojí na nejbližší cestu nebo vchod stojící stavby; stopa zrušené stavby zaroste poměrně k postupu stavby; objížďka stavby přes cestu se vyšlape během stavby | Martin 5. 12. 2026: „Zadej to subagentovi“ (doporučení plánu – návrh Clauda)                                                                                                                                                                                                                                         |
| Stávající vsi: dnešní cesty zůstanou, vyšlapávání se zastaví, cesty bez stavby zarůstají; stavbám bez cesty ji převod nedostaví; testovací svět se založí znovu                                                                                                                                                                          | Martin 5. 12. 2026: „Vlkov už není, už máme přece tu novou mapu“, pak „ok“ (návrh Clauda)                                                                                                                                                                                                                            |

## Zůstává

- Kudy lidé chodí, dál počítá simulace – nejrychlejší cestou, po cestě rychleji (paths.md –
  Pravidla 1 a 2); z délky chůze se počítá čas práce. Mění se jen, jak cesty vznikají.
- Druhy cest, vylepšení hráčem, vozová cesta a zemská stezka ([cesty](roads.md)).

## Pravidla

1. **Cesta ke stavbě.** Ke každé stavbě, kam se chodí (dnešní vchody staveb – paths.md, Vchody), vede
   cesta. Vznikne při stavbě: první den práce na staveništi se od nejbližší cesty sítě (kudy je to
   pěšky nejrychleji) objeví slabá stopa a s postupem stavby tmavne; s hotovou stavbou je to plná
   vyšlapaná cesta. Odbočka se na síť napojí křižovatkou (paths.md – Křižovatky). Chodí se po ní
   rychleji od prvního dne; práci navíc nestojí.
2. **Jinam cesty nevedou.** Na pole, do lesa, na louky a k vodě se chodí bez cesty; k sousedům vede
   jen zemská stezka, kterou staví hráč. Kudy lidé chodí, dál počítá simulace (nejrychlejší cestou,
   po cestě rychleji) – jen z chůze už cesty nevznikají a pěšiny dne nejsou.
3. **Zánik.** Cesta zůstává, dokud stojí stavba, ke které vede. Zanikne-li stavba (stržení, rozpad),
   začne zarůstat kus, který vedl jen k ní – vyšlapaná za 5, upravená za 15, vozová za 30 let.
4. **Vylepšení** cest hráčem (upravená, vozová), zemská stezka a mosty zůstávají
   ([cesty](roads.md)).
5. **Stávající vsi.** Převod nechá dnešní cesty, zastaví vyšlapávání; cesty, které nevedou k žádné
   stavbě, začnou zarůstat podle druhu. Stavbám bez cesty ji převod nedostaví. Testovací svět se po
   změně založí znovu (`npm run db:seed-test-world -- --reset`).

## Kostel, molo, lom a most

Martin 5. 12. 2026 podle doporučení („Zadej to subagentovi“): cestu dostanou i kostel, molo
a lom, most se napojí bližším koncem; milíř a obilné jámy ne (milíř je dočasný v lese, jámy leží
u obydlí). Podnět: Martin 6. 12. 2026 postavil molo a „nepostavila se k němu cesta“.

- **Kostel** – vchod metr před středem průčelí (západní stěna – u baziliky atrium, u rotundy
  západní apsida; tam, kde ve scéně stojí kněz). Kostel stojí od střechy – cesta je jeho, i když se
  ještě zdobí.
- **Molo** – vchod metr za koncem mola na břehu, od vody.
- **Lom** – vchod metr za okrajem plochy lomu nejblíž dvorci (návrh Clauda: lom je od 14. 11. 2026
  plocha u skal – bloky se z výchozu nosí na plochu a odtud do vsi, proto cesta vede k ploše, ne
  k výchozu).
- **Most** – cesta ke konci bližšímu dvorci. Spadlý nebo stržený most cestu nedrží – zarůstá jako
  cesta ke stržené stavbě.
- **Stávající vsi** (Pravidlo 5): kostel, molo, lom a most bez cesty ji převodem nedostanou (ani
  rozestavěné, na kterých se už pracovalo). Cesta, která už k nim vede (konec u vchodu), dostane
  klíč stavby – drží ji, i když vede i k jiné stavbě, která zanikne.

## Chůze po síti

6. **Kudy se chodí.** Od dveří po cestě (každá stavba ji má – pravidlo 1) a po síti cest k místu
   nejbližšímu cíli; mimo cestu jen poslední kus k cíli, který cestu nemá (pole, les pro dříví,
   voda, louka, úhor se stádem, kácení, kraj mapy bez zemské stezky). Poslední kus obejde
   neprůchodné (voda bez brodu, svah nad 0,30, plot, hustý les).
7. **Vzdálenosti práce** (díl pole, sad, palivo, voda) a trasy postav ve scéně se počítají ze sítě
   cest a posledního kusu. Poslední kus se spočítá jednou pro každý cíl, ne pro každou domácnost.
   Přepočet jen se změnou staveb, polí a cest, ne každý měsíc a ne kvůli lidem.

**Síť po částech** (návrh Clauda, 6. 12. 2026): cesty vsi nemusí tvořit jednu souvislou síť
(starší vsi – Cestice mají 3 části, Průsmyk 2). Když cíl leží u části sítě, kde nejsou žádné
dveře, jde se k ní jako z domu bez cesty (Otázka 8): od nejbližších dveří bez cesty k nejbližší
cestě té části a dál po ní k místu nejbližšímu cíli. Kam se nedojde ani tak (voda bez brodu), tam
se nechodí – díl se neobdělává jako dnes.

**Díl za okrajem okna** (návrh Clauda, oprava 6. 12. 2026): poslední kus se hledá v okně kolem
vsi (nejvýš 650 m od jejího středu). Díl dál za vsí nebo díl, ke kterému vede chůze jen oklikou
mimo okno (kolem skal, přes brod za jeho okrajem), se dojde po síti k místu cesty nejbližšímu
dílu a odtud rovně jako před chůzí po síti – přes vodu jen brodem z celé mapy.
Nedosažitelný je jen díl za vodou bez brodu (za povodně bez mostu), jako dřív.
Postavy ve scéně jdou k takovému dílu stejně – po síti k místu cesty nejbližšímu dílu a rovně
(návrh Clauda, Úloha 12 plánu, 6. 12. 2026). Scéna dostane poslední kusy jen do 100 m od sítě
(velikost dat); dál jde postava týmž způsobem, na díl velkého pole přes vstup pole a dál přes pole.

**Místo nejblíž vsi** (návrh Clauda, oprava 6. 12. 2026): místo pro vodu i lesní místo se vybírá
podle chůze od nejbližších dveří po síti a posledním kusem – ne podle nejkratšího kusu od kterékoli
cesty (dlouhá cesta podél lesa by místo odvedla daleko od domů). Totéž převod starších vsí: z cest
končících u vody nebo u lesa ta, jejíž konec je nejblíž domům.

## Implementace (5.–7. 12. 2026)

Plán [2026-12-05-building-paths.md](../superpowers/plans/2026-12-05-building-paths.md) (odchylky
po úlohách v poznámkách „Hotovo“), mapa kódu [village-roads.md](../code/village-roads.md) – Cesta
ke stavbě a Chůze po síti.

### Odpovědi Martina na otázky plánu

- **Otázky 1–4** – Martin 5. 12. 2026: „Zadej to subagentovi“ (doporučení plánu – návrh Clauda):
  cestu dostanou i kostel, molo a lom, most se napojí bližším koncem, milíř a obilné jámy ne
  (Kostel, molo, lom a most); první stavba nové vsi cestu nemá, další se napojí na nejbližší
  cestu, a dokud žádná není, na vchod nejbližší stojící stavby; stopa zrušené stavby zaroste za
  tolik, kolik jí stavba dala (stavba v pětině → za rok; `SITE_ROAD.minShare` 0,2); objížďka stavby
  přes cestu se vyšlape během stavby (Objížďka níž).
- **Otázka 5** – Martin 5. 12. 2026: „ano, 50 m“: pole, sad a vinice, jejichž nejbližší okraj je od
  sítě dál než 50 m (`FIELD_ROAD.minM`), dostanou cestu k okraji, kam je od sítě nejblíž – prvním
  dnem práce na zakládání (sad a vinice prvním dnem výsadby); zrušením celku zaroste jako cesta ke
  stržené stavbě.
- **Otázka 6** – Martin 5. 12. 2026: „ano, jedno místo“: ves má jedno místo pro vodu, nehýbe se.
- **Otázka 7** – Martin 5. 12. 2026: „ano“: hliniště je stavba s cestou jako rudiště
  ([crafts.md](crafts.md) – Hlína hrnčíře).
- **Otázka 8** – Martin 5. 12. 2026: „Ano“: z domu bez cesty se jde od dveří posledním kusem
  k nejbližší cestě a dál po síti; dokud ves žádnou cestu nemá, od dveří rovnou k cíli.
- **Otázka 9** – Martin 5. 12. 2026: „ano, hned“: chůze se přepočítá týž den, kdy se změní stavby,
  pole, místa nebo cesty (dřív 1. den dalšího měsíce – Martin 8. 11. 2026 „a“).
- **Otázka 10** – Martin 5. 12. 2026: „ok“: vozy beze změny.

### Cesty ke stavbám – návrhy Clauda

- **Kdy:** cesta vznikne večer prvního dne práce na stavbě se vchodem, před dokončením staveb –
  i stavba hotová za jediný den má plnou cestu s klíčem stavby. Zkouší se jednou; nenajde-li se
  chůze (vchod za vodou bez brodu, uvnitř ohrady), cesta nevznikne a znovu se nehledá.
- **Kudy:** nejrychlejší chůze po mřížce chodců (tytéž ceny jako chůze, bez zvyku) od vchodu
  k nejbližší buňce kterékoli živé pevné cesty – i zemské stezky a vozové; napojení cestu rozdělí
  a vznikne křižovatka. Vede-li už cesta do 3 m od vchodu (`ROAD_ANCHORS.entranceM`), nic
  nevznikne; kratší než 3 m (`ROAD_ACCESS.minM`) taky ne.
- **Stopa:** krytí ve scéně = postup stavby po desetinách, nejméně 0,2; s blednutím zarůstání se
  bere menší. Chodí se po ní rychleji od prvního dne.
- **Držení:** cesta s klíčem stojící stavby, cesta rozestavěné stavby a starší cesta končící
  u vchodu hotové stavby drží; ostatní cesty se oklešťují od volných konců (konec bez jiné živé
  cesty) – co zbude, drží taky (okruhy mezi křižovatkami zůstávají). Posuzuje se při sčtu stavu
  cest (1. den v měsíci a před přepočtem chůze) za celý interval – stavba spadlá uprostřed měsíce
  zarůstá od jeho začátku (rozdíl nejvýš 30 dní z 5 let). Spojení cest v uzlu nespojí cesty
  k různým stavbám.
- **Provoz:** provoz tras ani jízdy vozů stav cesty nedrží; příznak vozové cesty z jízd a čísla
  jízd zůstávají. Provoz pěších po cestách (jen pro správce – které cesty vylepšit) se od 6. 12. 2026 počítá ze sítě chůze: stálé cesty domácností s pochůzkami po síti, metry chůze
  ÷ délka cesty.
- **Kronika:** zápis „vyšlapala se pevná cesta“ už nevzniká (staré zůstávají); zápisy zarůstání
  ano.
- **Kostel** dostane cestu od střechy (staveniště běží dál na výzdobě), molo, lom a most
  s dokončením; drží je kostel, hotové molo (i opuštěné), lom a stojící most.
- **Převod starých vsí** (Pravidlo 5): smaže vyšlapanost, cestám končícím u vchodu hotové stavby dá
  klíč stavby, rozestavěné stavby už cestu nedostanou. Totéž kostel, molo, lom a most (cesta, která
  k nim už vede, dostane klíč), pole a sady s prací (klíč jen cesta k celku dál než 50 m od sítě),
  místo pro vodu a lesní místo (na konci dnešní cesty k vodě či lesu nejblíž domům). Jednorázové
  přestavby a oprava sítě z 24.–26. 10. 2026 neběží – převod nastaví jejich příznaky a cesty nechá.

### Objížďka – návrh Clauda (Otázka 4)

- Prvním dnem práce na stavbě, jejíž plocha leží přes živou cestu souvislým kusem aspoň 5 m
  (`BLOCK_MIN_RUN_M`), se kus pod ní opustí (dřív až měsíční kontrolou) a od konce přerušené
  cesty k druhému se vyšlape objížďka kolem plochy – vyšlapaná, jako cesta ke stavbě.
- **Plocha** je táž jako v náhledu u kurzoru (paths.md – Náhled u kurzoru) – jen této stavby;
  přestavba na místě, kostel, molo, lom a most neprůchodnou plochu nemají, objížďku ne.
- **Víc konců** (křižovatka pod plochou): spojí se po řadě – další konec k už spojeným koncům nebo
  k ose objížďky. Zkouší se jednou, před cestou ke stavbě. Varování u kurzoru beze změny („Cesta
  se přeruší“), objížďku náhled neukazuje.
- Příklad (test): polozemnice s pozemkem 15 × 15 m přes rovnou cestu – opuštěný kus 21 m, objížďka
  40 m podél plotu na bližší straně, souvislá od prvního dne práce.

### Chůze po síti – návrhy Clauda

- **Mapa posledních kusů:** jedno hledání po mřížce chodců (voda bez brodu, svah nad 0,30, ploty,
  domy, překážky; skutečné rychlosti bez zvyku) ze všech buněk živých pevných cest najednou. Cena
  kroku je souměrná, takže je to totéž jako hledat od každého cíle k síti; při shodě rozhodne nižší
  index buňky. Napojení cíle je buňka sítě, kam poslední kus dojde, a na ní nejbližší bod osy cesty.
  Cíl z víc buněk (pole, sad, vinice, kraj mapy, okraj lesa) bere buňku s nejkratším kusem – pro
  všechny domy stejné napojení.
- **Dveře:** stavby na síti stojí na konci své cesty – chůze začíná v jejím napojení. Vzdálenosti
  dílů, čtverců a luk se měří od nejbližších dveří (jedno hledání po síti ze všech dveří najednou),
  k místu pro vodu a lesnímu místu po obydlích.
- **Díl pole, čtverec sadu a vinice:** kratší z „po síti k napojení celku, poslední kus k jeho vstupu
  a rovně přes pole ke středu dílu“ a „po síti k napojení dílu samého a jeho poslední kus“ – pole
  testovacího světa mají až 662 dílů a vstup celku na druhém konci dával 2–4× delší chůzi. Díl za
  vodou uvnitř pole se měří jako samostatný cíl.
- **Lesní místo:** okraj lesa, kam je od domů po síti a posledním kusem nejblíž (Místo nejblíž vsi);
  posune se, až když je nejbližší okraj dál než 50 m od místa (`FOREST_PLACE.moveM`) – menší
  ustoupení lesa z každého pokáceného kusu novou odbočku nedělá. Palivo je chůze k lesnímu místu;
  klády pro stavbu (nestačí-li hromady) z nejbližších dospělých stromů k lesnímu místu – jen když se
  od staveniště k místu i od místa ke stromům dojde, jinak nejbližší ke staveništi. Stromy na
  pozemku stavby a poli zůstávají na místě.
- **Místa bez stavění** (místo pro vodu, lesní místo, rudiště, hliniště) mají cestu hned plnou (nic se
  nestaví); posoudí se se změnou mapy hned po dokončení staveb – ves s první stojící stavbou má
  místa týž den. Voda a palivo se měří jen k místům.
- **Jeden otisk:** otisk mapy chůze (stavby, pole, sady, vinice, cesty, místa, opevnění, mosty,
  překážky k 1. 11.) je i otiskem vzdáleností – se změnou se týž den přepočítá chůze i dosah
  návštěv staveb. Obsazenost a 1. den v měsíci jen převáží návštěvy staveb (chátrání). Obilné jámy
  mimo otisk.
- **Bez tras domácností:** ve stavu vsi zůstává den a otisk přepočtu, dosah návštěv (ke které stavbě
  dojdou dveře kterého obydlí) a návštěvy za den; uložené trasy (13–29 kB na ves) zmizely.
- **K sousedům bez stezky** se chodí k zemským stezkám a živým cestám končícím u kraje mapy (jeden
  výstup na směr).
- **Scéna:** server pošle se změnou otisku směry k síti po buňkách okna, jen do 100 m od sítě
  (celé pole směrů mělo 52–97 kB); dál jde postava po síti k bodu cesty nejbližšímu cíli a rovně,
  na díl velkého pole přes vstup pole. Krátký pohyb jde rovně, když je rovně nejvýš tak daleko jako
  oba kusy mimo síť. Mimo síť jde postava ve scéně tempem louky (prohlížeč cenu buněk nemá). Cena
  u kurzoru je dál odhad po pevných cestách a rovně (síť chůze v prohlížeči není).
- **Ostatní odhady chůze** (stavba, milíř, rudiště, hliniště, uhlí ke kováři, chov, rýžování, pohled
  na ves) jdou po síti a posledním kusem, bez povodně. Chůze na nové rudiště se při výběru odhadne
  po pevných cestách a rovně, s nejbližším přepočtem po síti.

### Doplnění – oprava 8. 12. 2026

Martin 8. 12. 2026: „Mám pocit, že v soutoku je pořád spoustu vyšlapaných cest“. Rozbor Soutoku (den
6 639, únor 518; kopie stavu v paměti, načtení jako ve hře a dopočet 16 let):

- **Zarůstání cest bez stavby běží** (Pravidlo 5): slepé kusy staré sítě zarůstají podle druhu –
  upravená cesta 127 (219 m) zmizí 8. rokem, upravená 55 (47 m) do 3. roku; opuštěné kusy do roka.
  Okruhy staré sítě v Soutoku vedou ke stavbám (dvorec, ohrady, obydlí, místo pro vodu) – drží.
  Cesty 23, 526 a 530 (186 m), které přestavba dvorce odřízla, zarůstají od ní a zmizí ≈ 17. rokem.
- **Úseky z jediného bodu (oprava, návrh Clauda):** z 235 úseků Soutoku bylo 199 jen bodem (Cestice 200) – pozůstatek dřívější úpravy sítě. Cesty to nejsou (nejsou vidět), ale zarůstání je
  přeskakovalo, takže by ve stavu zůstaly navždy. Převod je smaže (Soutok 36 úseků, živé cesty beze
  změny).
- **Většina vyšlapaných cest vede k polím** – podle Rozhodnutí Martina 5. 12. 2026 („Pokud bude
  pole, sad či vinice dál od vsi, ať vede cesta k nejbližšímu okraji takového pole“; „ano, 50 m“),
  ne chybou: Soutok má 4 (529 m z 871 m vyšlapaných), za dalších 5 let k novým vzdáleným polím
  přibude 6 cest (1,3 km, nejdelší 508 m) a vyšlapané cesty narostou na 2,1 km. Ve všech 10 vsích
  vývojového světa je takových cest 71 (12,8 km). Návrh Clauda: nechat, jak Martin rozhodl, dokud
  neřekne jinak – **otázka pro Martina:** zrušit cesty k vzdáleným polím, sadům a vinicím (na pole
  jen bez cesty, stávající zarostou za 5 let jako cesta ke stržené stavbě), nebo je nechat?

## Výkon

Odpadne denní sčítání vyšlapanosti (buňky 3,75 m), měsíční vznik cest z ní, úklid souběžných cest
a ve scéně stopy pěšin dne. S chůzí po síti odpadne i přepočet tras po celé mapě pro každou
domácnost (≈ 46 % dopočtu roku vsi – měření 5. 12. 2026); zůstane hledání posledních kusů k cílům.
Zisk se změří před a po na vsích testovacího světa (návrh Clauda).

**Změřeno 7. 12. 2026** (Úloha 17 plánu): týchž 7 vsí testovacího světa z výpisů 5. 12. 2026 (den
≈ 3 747), načtení `updateVillage` (převody jako web a worker) a dopočet jednoho roku vcelku, ve
třech commitech v témž stromu po vsích střídavě: **před** (215b64717 – stav měření 5. 12.), **po
Úloze 7** (3fb1a6a45 – bez vyšlapanosti a úklidu sítě, trasy domácností ještě 1. den v měsíci)
a **po** (1dbbb9264 – i chůze po síti, místa a objížďka). Mezi commity jsou i jiné změny hry
(karavany, skupiny, lodě), takže rozdíl není čistě cest. Souběžně běžely testy jiných agentů
(zátěž 13–87 na 10 jádrech, 45 ze 63 běhů při testech) – v tabulce je **nejmenší ze 4 běhů**; 5. 12. bez zátěže dalo „před“ 33,6 s.

| Ves        | Před (s) | Po Úloze 7 (s) |   Po (s) | Přepočtů chůze za rok (po) |
| ---------- | -------: | -------------: | -------: | -------------------------: |
| Cestice    |     10,6 |            6,6 |      6,9 |                         23 |
| Meandr     |      3,6 |            2,5 |      2,9 |                         11 |
| Niva       |      1,5 |            1,5 |      1,7 |                          5 |
| Poříčí     |      3,1 |            2,4 |      2,9 |                          9 |
| Průsmyk    |      8,0 |            4,1 |      7,3 |                         15 |
| Soutok     |      7,1 |            5,3 |      3,9 |                          7 |
| Suchdol    |      7,1 |            3,5 |      2,6 |                          6 |
| **Celkem** | **40,9** |       **26,1** | **28,3** |                            |

- **Podíl** (profil V8, inkluzivně, váženo časem vsí): cesty – měsíční kontrola a sčet vyšlapanosti
  16 % před (6,5 s) → 1,1 % po Úloze 7 (0,3 s) → 2,1 % po (0,6 s – sčet stavu cest, měsíční
  kontrola, cesty ke stavbám a polím). Chůze – přepočet tras a vzdáleností 45,8 % před (18,7 s)
  → 46,6 % po Úloze 7 (12,2 s) → po 46,0 % přepočet a 9,6 % posouzení míst (`placesDay`), celkem
  55,6 % (15,7 s); z toho mapy posledních kusů 40 % a stavba sítě chůze 23 % (překrývají se).
- **Závěr:** Úlohy 2–7 vzaly cestám ≈ 15 % dopočtu roku, jak čekalo měření 5. 12. Chůze po síti
  (Úlohy 8–14) proti stavu po Úloze 7 výkon nezlepšila (12,2 → 15,7 s): hledání tras domácností
  odpadlo, ale chůze se přepočítá hned se změnou mapy (Otázka 9 – 5 až 23× za rok místo nejvýš
  jednou za měsíc) a se změnou mapy se znovu posoudí místa. Celkem proti 5. 12. −31 % (40,9 →
  28,3 s v témž měření). Zrychlení (síť chůze sdílená mezi posouzením míst a přepočtem) zatím
  nezkoušené – otevřené; paměť map a hledání po přihrádkách viz Zrychlení chůze níž.
- **Determinismus:** dopočet roku po dnech dal na všech 7 vsích týž stav jako vcelku.
- **Velikost pohledu** (data pro postavy – dřív trasy domácností a vyšlapanost, teď síť chůze
  `walkNet`, posílá se jen se změnou otisku): Cestice 32,8 → 21,2 kB, Meandr 25,0 → 13,4, Niva 14,7
  → 4,4, Poříčí 21,8 → 11,8, Průsmyk 32,2 → 21,3, Soutok 22,3 → 11,6, Suchdol 38,4 → 5,6 kB
  (po roce dopočtu nejvýš 22,6 kB).

**Vzdálenosti** (před = uložené ve výpisech 5. 12., po = 2. den po načtení – místa ustálená; díly
pole, které jsou v obou):

| Ves     | Díly – medián (m) | Díly – p90 (m) | Díly – poměr po/před p90 | Součet chůze k dílům | Voda – medián (m) | Palivo – medián (m) |
| ------- | ----------------- | -------------- | -----------------------: | -------------------: | ----------------- | ------------------- |
| Cestice | 215 → 300         | 712 → 723      |                     1,53 |                +12 % | 96 → 114          | 202 → 154           |
| Meandr  | 231 → 264         | 515 → 587      |                     1,49 |                +16 % | 138 → 120         | 189 → 155           |
| Niva    | 172 → 203         | 309 → 332      |                     1,45 |                +15 % | 101 → 87          | 230 → 150           |
| Poříčí  | 204 → 244         | 426 → 469      |                     1,42 |                +17 % | 156 → 150         | 194 → 144           |
| Průsmyk | 221 → 258         | 1 490 → 1 489  |                     1,40 |                 +5 % | 123 → 120         | 171 → 136           |
| Soutok  | 210 → 256         | 562 → 677      |                     1,51 |                +33 % | 121 → 114         | 164 → 160           |
| Suchdol | 271 → 307         | 1 828 → 2 683  |                     1,47 |                +39 % | 138 → 111         | 199 → 144           |

- **Nedosažitelné díly:** 0 před i po ve všech vsích (6 780 dílů, žádný nově nedosažitelný).
- **Voda a palivo** jsou kratší (místo pro vodu a lesní místo nejblíž domům); sad medián 28–55 m,
  změny ±10 m.
- **Díly se prodloužily** – u 23–47 % dílů o víc než 25 % (p90 poměru 1,40–1,53). Příčiny (rozbor
  Clauda na příkladech): (1) díl hned za domem – od dveří na cestu a po síti k místu nejbližšímu
  dílu (Cestice, obydlí 842 a díl 163 pole 14, 17 m vzdušnou čarou: 16 → 57 m); (2) poslední kus po
  mřížce chodců obchází, co dřívější odhad „rovně“ přešel – svah nad 0,30, voda bez brodu v okně,
  ploty a domy (Meandr, obydlí 499 a díl 1013 pole 988, 529 m vzdušnou čarou: 481 → 989 m,
  poslední kus 858 m, rovně by to bylo 476 m; Cestice díl 107: 190 → 527 m); (3) pěšiny stálých
  tras už nezrychlují – jen pevné cesty. **Dvě vady výpočtu** (malý vliv – 7–42 a 0–22 dílů na
  ves): díl, jehož čtverec sahá přes vodu, vezme vstup na druhém břehu a jde přes brod (Cestice
  díl 292: 168 → 568 m, správně ≈ 204 m); díl za okrajem okna na poli, jehož část v okně je, jde
  dlouhou oklikou ke vstupu pole v okně místo „po síti a rovně“ (Soutok díl 1092: 740 → 1 885 m,
  rovně 741 m; Suchdol díl 1021: 2 112 → 3 146 m, rovně 2 283 m).
- **Obě vady opravené 7. 12. 2026** (commit „fix(game): chůze k dílu přes vodu a za okrajem okna
  mřížky“, pravidla beze změny). Příčiny: (1) vstup do čtverce dílu se vybíral jen podle
  nejkratšího posledního kusu – buňka u břehu je pro mřížku chodců suchá, ale úsečka z ní ke
  středu dílu zavadí o vodu vedle a „rovně“ (`groundWalkLength`) jde oklikou přes brod; teď se
  k dílu jde i posledním kusem po mřížce až do jeho středu a platí nejkratší z cest (návrh
  Clauda); (2) díl bez buňky v okně neměl vlastní cestu, ale vyhrála cesta přes vstup pole v okně
  – i když k němu mřížka vede oklikou uvnitř okna; teď díl mimo okno = kratší z „po síti a rovně“
  a cesty přes vstup pole. Přeměřeno na týchž výpisech (2. den po načtení): Cestice díl 292
  168 → 206 m, Soutok díl 1092 740 → 741 m, Suchdol díl 1021 2 112 → 2 283 m. Poměr po/před –
  medián a p90: Cestice 1,07 a 1,52, Meandr 1,04 a 1,46, Niva 1,14 a 1,45, Poříčí 1,12 a 1,42,
  Průsmyk 1,02 a 1,39, Soutok 1,18 a 1,50, Suchdol 1,22 a 1,47 (před opravou p90 1,40–1,53);
  součet chůze k dílům +4 až +36 % (dřív +5 až +39 %). Proti stavu před opravou je kratší 44–205
  dílů na ves (medián o 1–5 m – poslední kus do středu dílu bývá o kus kratší než k okraji
  a rovně), o 10 % a víc 6–51 dílů; žádný díl delší, nedosažitelné 0.

**Zrychlení chůze 7. 12. 2026** (commit „perf(game): rychlejší přepočet chůze po síti“, pravidla
beze změny – přepočet dál hned se změnou mapy; zlaté otisky vsí a stav po roce dopočtu na všech
7 vsích beze změny). Profil ukázal, že chůze stojí hlavně na mapách posledních kusů
(`lastLegMap` – Dijkstra po celé mřížce chodců, 41 % dopočtu roku): Cestice za rok 80 map
(síť chůze 30, části sítě bez dveří 25, posouzení míst 23), z toho 37 se stejnou mřížkou i sítí
jako některá dřívější (paměť z nich trefila 3, po změně 36) – paměť map držela jen jednu síť
na objekt mřížky a části sítě ji přepisovaly, posouzení míst počítá touž síť jako síť chůze
a večerní a ranní přepočet téže mapy dávají novou mřížku se stejným obsahem. Změny (návrh Clauda, výsledek týž):

- **Paměť map podle obsahu mřížky** – poslední 2 mřížky podle cen buněk, u každé až 8 sítí; mapa
  je funkce rozměrů, cen buněk, velikosti buňky a sítě, takže stejný obsah dá stejnou mapu.
- **Hledání po přihrádkách** místo haldy (šířka přihrádky = nejlevnější krok mřížky – záznamy
  jedné přihrádky jsou hotové v libovolném pořadí) a cena kroku rozepsaná ve smyčce: jedna mapa
  2,4–2,9× rychleji (Cestice 53 → 20 ms, Suchdol 61 → 25 ms).
- **Napojení na osu cesty v paměti** po dobu jednoho měření vzdáleností – Cestice (238 cest) jinak
  pro každý díl prošla všechny úseky všech cest.

Měřeno na týchž výpisech 5. 12. jako výše (HEAD 8e3d36774 před a po po vsích střídavě, souběžně
testy jiných agentů, zátěž 13–45 na 10 jádrech); **nejmenší ze 4 běhů** (před – nejmenší z 8 běhů
ve dvou měřeních):

| Ves        | Před (s) |   Po (s) |     Změna |
| ---------- | -------: | -------: | --------: |
| Cestice    |     7,08 |     3,45 |     −51 % |
| Meandr     |     2,72 |     2,16 |     −21 % |
| Niva       |     1,30 |     0,98 |     −25 % |
| Poříčí     |     2,61 |     1,89 |     −28 % |
| Průsmyk    |     7,06 |     3,65 |     −48 % |
| Soutok     |     2,21 |     1,67 |     −24 % |
| Suchdol    |     1,86 |     1,27 |     −32 % |
| **Celkem** | **24,8** | **15,1** | **−39 %** |

- **Podíl chůze** (profil V8, inkluzivně, váženo časem vsí): přepočet 51,6 % a posouzení míst
  9,3 % před (61 % ≈ 15,1 s) → 39,9 % a 3,7 % po (44 % ≈ 6,6 s); mapy posledních kusů 41 % →
  16 %.
- **Zbývá** (≈ 6,6 s za rok 7 vsí): mapy pro části sítě bez dveří (mřížka je při každém
  přepočtu nová a část má vlastní síť), mřížka chodců a otisk mapy.
