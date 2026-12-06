# Monoxyly a molo – doprava po řece

Stav: **ve hře** (schváleno Martin 28. 11. 2026: „ano“; čísla rychlostí a ceny mola z rešerše níž, ověřeno na dvou letech vsi 4. 12. 2026).

## Proč

Martin 28. 11. 2026 (při prohlídce Splavné řeky před spuštěním): „měli bychom do hry dodat
monoxyly. Monoxyly vyrábí, podobně jako vozy, tesař. Monoxyl stojí jen jeden velký kmen, uveze
stejně nákladu jako vůz, ale je rychlejší a k jeho ovládání stačí jeden člověk. Do staveb je tedy
zároveň potřeba přidat molo.“

Splavná řeka měla v krajině přístaviště jen jako ozdobu (molo na kůlech a vydlabaný člun);
výhoda „doprava po řece“ byla v [prémiových krajinách](premium-landscapes.md) vedená jako „později“.
Dnes je doprava po řece ve hře a ozdobné přístaviště zmizelo (Rozhodnutí).

## Pravidla (od Martina)

- **Monoxyl vyrábí tesař**, podobně jako vozy ([řemesla](crafts.md)).
- **Cena: jeden velký kmen** = jedna kláda z hromady – ve hře je každý strom velký strom
  ([les](forest.md) – Rozhodnutí, Martin 17. 10. 2026); když kláda chybí, tesař si skácí strom
  sám jako u vozu ([vozy](wagons.md) – Tesař).
- **Náklad jako vůz**, ale **rychlejší** a **ovládá ho jeden člověk**.
- **Molo** – nová stavba.
- **Splavná je každá řeka** – člun pluje po každé řece kostry (mapy hráčů i NPC, brod
  s vyvýšeninou, soutok a dál po proudu i proti němu přes sousední mapy), ne po potocích map –
  Martin 28. 11. 2026: „a) – jinak by splavná řeka ztratila svou výhodu“; 29. 11. 2026: „Odteď bude
  každá řeka splavná“ – prémiový typ Splavná řeka se ruší.
- **Vozí všechno, co vůz** (Martin 28. 11. 2026: „Vůz přece vozí i věci po vsi – kamení z lomu,
  dřevo z lesa“): po vsi (kámen z lomu, dřevo z lesa a další náklady vozů) i mimo ni (trh, nákup
  u řemeslníka v sousední vsi, dávky pánovi), kudy vede řeka. Kdy pojede člun místo vozu, si
  vesničané volí sami podle toho, co je rychlejší (CLAUDE.md – „Vesničané sami používají, co jim
  ulehčí práci“).
- **Molo jen u vsi** (Martin 28. 11. 2026: „b“ na návrh Clauda): doma člun kotví a nakládá se
  u mola; jinde (lom, les na břehu, sousední ves) přirazí ke břehu – monoxyl je lehký a dá se
  vytáhnout na břeh. Molo v cílové vsi není potřeba.
- **Proti proudu pomaleji** než po proudu (Martin 28. 11. 2026: „b“ na návrh Clauda) – proti
  proudu se člun odpichuje bidlem nebo pádluje. Když je cesta proti proudu pomalejší než vozem,
  vesničané si sami vezmou vůz. Čísla rychlostí podle rešerše (návrh Clauda, doplní se).
- **Molo si hráč staví sám** (Martin 28. 11. 2026: „b“; návrh Clauda byl hotové molo na místě
  přístaviště): molo hráč postaví, kde chce na břehu řeky kostry. ~~Ozdobné přístaviště z krajiny
  Splavné řeky zmizí, místo přístaviště v krajině zůstává~~ – typ Splavná řeka je zrušený
  (29. 11. 2026), přístaviště v krajině není.

## Zbytek podle vozů (návrh Clauda, Martin 28. 11. 2026: „ano“)

- **Kdo pluje:** jeden vesničan z práce vsi, jako sedlák u vozu ([vozy](wagons.md) – Co vozy
  vozí); spřežení člun nepotřebuje.
- **Kolik člunů:** tesař je dělá podle potřeby vsi jako vozy ([vozy](wagons.md) – Kolik vozů ves
  chce).
- **Molo:** stavba na břehu řeky kostry, vzhled podle dnešního ozdobného přístaviště (molo na
  kůlech, `addLanding`); cena v kládách a práci podle rešerše.
- **Doba služby:** člun slouží 10 let jako vůz, pak tesař dělá nový (návrh Clauda podle vozů, 28. 11. 2026).
- **Jeden druh člunu na 400 kg** jako dvoukolák – z jednoho kmene větší člun nevznikne (návrh
  Clauda podle Martinova „jeden velký kmen“, 28. 11. 2026).
- **Krajina se nemění:** molo i čluny jsou stav vsi, ne vrstva krajiny – mechanika smí přijít i
  po spuštění světa.

## Čísla (návrh Clauda podle rešerše)

Rešerše 28. 11. 2026. Přímá měření jednoho člověka s naloženým monoxylem na řece se nenašla –
čísla jsou odhad z nejbližších zdrojů (označeno **odhad**). Srovnání s vozem: voli ≈ 0,8 m/s po
louce (`TEAM_TRAVEL.speedMps`, ve scéně 0,85 m/s – [vozy](wagons.md), Vůz), po cestách rychleji
(`CART_SPEED` – vyšlapaná 1,04, vyježděná 1,28, upravená 1,44, vozová cesta 1,76 m/s).

| Veličina                       | Návrh                                                        | Podklad                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Proud řeky kostry              | ≈ 0,9 m/s                                                    | Řeka ve hře teče aspoň jako středně rychlý potok, ≈ 0,9 m/s ve scéně (`RIVER_COURSE.minSpeed` ve `stream-geometry.ts`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Rychlost po proudu (naložený)  | **≈ 1,7 m/s (6 km/h)** – ≈ 2× vůz po louce                   | Monoxyl pádlovaný posádkou ≈ 5 km/h: replika z Všestar „přes pět kilometrů v hodině“ ([ČTK](https://www.ceskenoviny.cz/zpravy/2264292)), výprava Monoxylon 500 km za 100 h pádlování ([Lovec pokladů](https://www.lovecpokladu.cz/en/home/naval-expedition-monoxylon-iv-9548)). Jeden člověk s nákladem ≈ 3 km/h vůči vodě (**odhad**) + proud 0,9 m/s.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Rychlost proti proudu (bidlem) | **≈ 0,6 m/s (2,2 km/h)** – ≈ 0,7× vůz                        | Lewis a Clark proti proudu Missouri (bidla, vesla, vlečení) 10–15 mil za den ≈ 1,6–2,4 km/h, po proudu zpět 70–80 mil za den ([NPS](https://www.nps.gov/jeff/historyculture/corps-of-discovery.htm), [NPS – návrat](https://www.nps.gov/parkhistory/online_books/lewisandclark/intro60.htm)) – Missouri je mnohem prudší; ve starověku vlečení lodi proti proudu 15–20 km za den proti 10–16 km naloženého vozu ([Heidelberg, výtah](https://books.ub.uni-heidelberg.de/propylaeum/catalog/view/1038/1775/99272)). Bidlem při břehu, kde je proud slabší (**odhad**).                                                                                                                                                                                                                                                                 |
| Náklad                         | **400 kg** (jako dvoukolák)                                  | Bojové monoxyly z Lednice 7–11 m uvezly ≈ 10 ozbrojenců, tj. ≈ 1 t ([Science in Poland](https://scienceinpoland.pl/en/node/4684)); keltský monoxyl od Mohelnice (10,5 m) – nosnost odhadem 1 077 kg (Rogers 2004 podle [studie Moravičanských jezer](https://lindat.mff.cuni.cz/services/catalog/view/uuid:ca0798fa-b00a-43ae-a518-f051078621b6)). Člun 6–7 m s jedním člověkem (jako ozdobný člun 6 × 0,85 m v `addDugout`) uveze 400–600 kg (**odhad**); 800 kg čtyřkoláku až člun ≈ 10 m z mimořádného kmene.                                                                                                                                                                                                                                                                                                                      |
| Vydlabání tesařem              | **20 čd a 1 kláda** (dvoukolák 25 čd, 1 kláda a 3 kg kování) | Replika z Vlaardingen z 13m dubu nástroji doby železné – 30 pracovních dní, počet lidí neuveden ([Leiden](https://www.universiteitleiden.nl/en/news/2018/02/maiden-voyage-of-prehistoric-dug-out-canoe-replica)); estonský haabjas – 17 začátečníků za 5 dní trup nedokončilo ([Indigenous Boats](https://indigenousboats.blogspot.com/2025/09)). Člun 6–7 m z kmene ≈ 0,7 m je zhruba čtvrtina dřeva 13m dubu → 15–25 čd (**odhad**); bez kol a os jednodušší než vůz. Nástroje od kováře jako u vozu (`CARPENTER_TOOLS_WORK`).                                                                                                                                                                                                                                                                                                      |
| Molo na kůlech ≈ 8 m           | **30 čd (i s kácením) a 4 stromy**                           | Rozměr podle dnešního přístaviště (`addLanding` – paluba 8 × 1,9 m, 8 kůlů). Kůly ze 2 kmenů, paluba a nosníky ze 2 kmenů; kácení 4 × 2 čd (`FELLING_MAN_DAYS_PER_TREE`), otesání kůlů ≈ 4, štípání a tesání paluby ≈ 10, zaražení ≈ 4, sestavení ≈ 4 čd (**odhad**). Zaražení je malý díl: 7,2m kůl do 4 m měkkého dna zarazili 3 lidé za ≈ 9,5 min ([Menotti a Pranckėnaitė 2008, euroREA 5](https://exarc.net/sites/default/files/exarc-eurorea_5_2008-lake-dwelling_building_techniques_in_prehistory_driving_wooden_piles_into_lacustrine_sediments.pdf)). Stavby na kůlech v řece znali Velkomoravané – mosty v Mikulčicích ([Mosty a říční archeologie v Mikulčicích](https://katalog.lib.cas.cz/KNAV/EdsRecord/cat03789a,kna.001712740)). Pro srovnání: humno 20 čd a 0 stromů, modla 30 čd a 1 dub, ohrada 40 čd a 6 stromů. |
| Dřevěná práce mola             | **0,8** (jako modla)                                         | Molo je skoro celé tesařská práce – tesař ji zlevní jako u ostatních staveb (`CARPENTRY.woodShare`, [vozy](wagons.md) – Tesař).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Co z čísel plyne:** po proudu je člun ≈ 2× rychlejší než vůz po louce, proti proudu ≈ 0,7×; cesta
tam a zpět (tam po proudu, zpět proti) vyjde průměrně ≈ 0,9 m/s – zhruba jako vůz po louce, po
upravené nebo vozové cestě je vůz rychlejší. Člun tedy šetří hlavně **posádku** (1 člověk místo 2)
a **voly** a vyhrává na cestách, kde náklad jede po proudu nebo kde vůz nemá cestu. Kdy jet člunem,
rozhodnou vesničané sami podle práce (Pravidla).

## Ověření (4. 12. 2026)

Dva roky vsi u řeky kostry (`crafts/__tests__/boats-years.test.ts`, pomalé testy): ves, kterou
12 let řídí správce (13 lidí, 9 polí, ohrada volů), má dvorec 40 m od řeky; dostane dílnu tesaře,
hřivny na kování vozu, kamenický kostel s lomem na břehu ≈ 600 m po proudu a začne stavět molo.

- **Molo** postavili vesničané za ≈ 10 týdnů (bez kostela a jeho lidí za ≈ 9 měsíců – staví jen
  muži, co zbude po práci dne). Tesař udělal napřed čtyřkolák, ≈ 3 týdny po dokončení mola
  **jeden člun**.
- **Kámen:** vůz k lomu nedojede, bez mola se kámen nosí v nůších 600 m. Člun ho vozil 215 dní
  ze dvou let; kostel s molem pokročil o ≈ 190 čd práce víc (≈ 26 %) – ušetřená práce šla
  do vápna a základů. Rok člunů odhadl úsporu prvního člunu na ≈ 630 čd za rok (horní odhad –
  plné dny člunu), druhého ≈ 1 čd – ves chce jeden člun (cena ≈ 2,2 čd za rok).
- **Seno a snopy:** člun vozí jen místa, kam vůz nedojede a kde jde naložit u břehu – v sevřené
  vsi u řeky za necelé dva roky 3 dny sena a 7 dní snopů. Táž ves bez kostela: 4 dny sena, 1 den
  snopů a rok člunů ≈ 3,3 čd – sotva víc, než člun stojí.
- **Vozy:** ves s molem chce vozů stejně jako bez mola (jeden čtyřkolák). Dopočet po dnech i po
  náhodných kouscích přes 1. 11. dá týž stav jako vcelku; nikde NaN ani záporná zásoba; ves bez
  mola nemá po člunech stopu. Vlkov (bez řeky) se nezměnil – zlatý otisk vsi.

Ověření našlo dvě mezery, opravené jako **návrh Clauda**:

1. Ves s ohradou volů, ale bez vozu (čtyřkolák čeká na kování), nechávala člunu jen místa, kam by
   vůz dojel – člun stál, i když vůz neexistoval (úspora 1,8 čd za rok, ves člun nechtěla). Teď
   člun ustoupí vozům, jen když je ves má.
2. Poptávka po vozech počítala i jízdy, které veze člun levněji (uhlí, ruda, hlína, kámen) – ves
   by chtěla vůz a voly navíc. Teď vůz ve vsi s čluny ušetří jen to, co ne člun (zrcadlo poptávky
   po člunech).

Otevřené: výpravy na trh a zásilky pánovi člunem se do roku člunů nepočítají – ves s jedním člunem,
který odpluje na trh, ho doma postrádá, ale druhý kvůli tomu nechce. Výprava bere jen čluny doma
a jinak jede po zemi, takže nic nezablokuje; ověření jedné vsi to nezměřilo (nemá sousedy).

## Rozhodnutí plánu (návrh Clauda, 28. 11.–4. 12. 2026)

Drobnosti, které Martin neřekl a návrh je potřeboval doplnit; ve hře jsou tak, jak stojí tady.

1. **Čísla** podle části Čísla (400 kg, 1 člověk, ≈ 1,7 m/s po proudu a ≈ 0,6 m/s proti, 20 čd
   a 1 kmen na člun, molo 30 čd a 4 stromy); člun slouží 10 let jako vůz.
2. **Dosah k břehu 9 m** jako u vozu: náklad se naloží nebo složí na břehu do 9 m od cíle, dál
   ho nesou lidé – daleký břeh člun prodraží, ale nezakáže.
3. **Člun bez mola stojí;** ves bez hotového mola člun nechce. Molo si ves může postavit víckrát,
   člun jezdí od nejbližšího (k cíli ve vsi; při shodě nejrychlejší jízda).
4. **Volba jízdy:** pro každou jízdu se spočítá práce posádky a nošení pro člun, vůz i nošení;
   vyhraje nejmenší, při shodě nošení, pak vůz, pak člun (dnešní výsledek).
5. **Prázdný člun jede stejnou rychlostí jako plný** – rozdíl je v rešerši pod rozlišovací
   schopností.
6. **Mimo ves:** výprava na trh a zásilka pánovi jede **celá člunem, nebo celá po zemi** (dobytek,
   koně a lidé na prodej do člunu nejdou); člun jen když ušetří práci a nevrátí se později než
   vozem. Dny se počítají po řece pro každý směr zvlášť – člun drží poměr k chůzi tempem výprav
   ([cesty](travel.md) – Pravidla 1; návrh Clauda): mapa řeky = typický přejezd mapy (≈ 5,2 dne)
   v tempu nosičů přepočtený rychlostí člunu, nahoru na celé dny, nejméně den – k sousedovi po proudu
   3 dny, proti proudu 7 (pěšky 6 a 6); dřív sousední mapa i po řece ráno tam a večer zpět.
7. **Scéna:** čluny jsou ve scéně jen u mola a na jízdách dne, na výpravě odplují po řece
   k okraji mapy; vesničan s bidlem na člunu zatím ve scéně není.
8. **Člun bere jen místa, kam nedojede vůz** (svoz snopů, sena, jablek, klád), pokud ves vozy má.
9. **Molo a čluny u správce nejsou** – správce je nestaví ani neobjednává; čluny řídí tesař podle
   potřeby vsi.
10. **Člun pod mostem** (plán mostů, 4. 12. 2026 – návrh Clauda): lodě proplují pod mostem, síť řek
    se mostem nemění; molo a most se nepřekrývají ([mosty](bridges.md)).

## Rozhodnutí

| Rozhodnutí                                                                                                   | Kdo                                                    |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------ |
| Monoxyly a molo – tesař, jeden velký kmen, náklad jako vůz, rychlejší, jeden člověk                          | Martin (28. 11. 2026)                                  |
| Pluje jen po řece kostry, ne po potocích                                                                     | Martin (28. 11. 2026)                                  |
| Vozí všechno, co vůz – po vsi i mimo ni, kudy vede řeka; vesničané volí sami                                 | Martin (28. 11. 2026)                                  |
| Molo jen u vsi, jinde člun přirazí ke břehu                                                                  | Martin (28. 11. 2026: „b“ na návrh Clauda)             |
| Proti proudu pomaleji než po proudu; rychlosti podle rešerše                                                 | Martin (28. 11. 2026: „b“ na návrh Clauda)             |
| Ozdobné přístaviště zmizí, molo si hráč postaví sám i na Splavné řece                                        | Martin (28. 11. 2026: „b“)                             |
| Návrh jako celek – kdo pluje, kolik člunů a molo podle vozů                                                  | Martin (28. 11. 2026: „ano“ na návrh Clauda)           |
| Realistická čísla rychlosti – po proudu ≈ 2× vůz, proti proudu pomaleji než vůz; „rychlejší“ platí po proudu | Martin (28. 11. 2026: „Realistická čísla“)             |
| Splavná je každá řeka kostry; prémiový typ Splavná řeka zrušen                                               | Martin (29. 11. 2026: „Odteď bude každá řeka splavná“) |
