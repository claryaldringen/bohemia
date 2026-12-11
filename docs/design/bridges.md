# Mosty

Stav: **ve hře** (5. 12. 2026, větev `feat/boats`; kód: [village-bridges.md](../code/village-bridges.md),
plán: [2026-12-04-bridges-toll-caravans.md](../superpowers/plans/2026-12-04-bridges-toll-caravans.md)).
Martinova slova citovaná s datem, ostatní návrh Clauda.

## Zadání

- Martin dřív: „most zatím ne, stačí brod a hať“ ([vozy](wagons.md)); „časem přes most, až je
  zavedem“ ([trhy](markets.md) – Mýto a cesty karavan).
- Martin 4. 12. 2026 (na otázku, kdo a kde most staví – návrh: hráč na řece na své mapě, velká
  stavba z klád): „Dřevěné mosty dejme od roku 800. Mohou překlenout jakýkoliv vodní tok. Půjdou
  snadno zničit (např. v případě obléhání), ale také je snadno zničí povodeň. Kamenný most pak bude
  od roku 1130, povodeň ho sice může zničit, ale bude to nesrovnatelně těžší než v případě
  dřevěného mostu“.

## Pravidla

- **Kdo a kde:** hráč staví most na své mapě přes **jakýkoli vodní tok** – řeku kostry, řeku prémie
  i potok (Martin). Přes hotový most chodí vesničané a jezdí vozy, karavany i vojsko jako brodem.
- **Dřevěný most od roku 800, kamenný od roku 1130** (Martin) – jako ostatní novinky se šíří po
  mapách ([novinky](discoveries.md) – rok je prostřední rok vzniku).
- **Dřevěný most** jde snadno zničit (např. při obléhání) a snadno ho zničí povodeň (Martin).
- **Kdo smí most zničit** (Martin 4. 12. 2026 na otázku, jestli obránce smí most strhnout a útočník
  zapálit: „Obojí“): obránce dřevěný most strhne nebo rozebere, útočník ho zničí – od 8. 12. 2026
  přesekáním pilířů (Zničení ve válce). Kamenný most zničit nejde, jen povodní (návrh Clauda;
  Martin 8. 12. 2026: „Ano“ – [skupiny](groups.md), řádek 57).
- **Povodeň** ([pohromy](disasters.md) – povodeň kraje, zhruba v polovině let) strhne dřevěný
  most s šancí **1 ku 6** (průměrně vydrží ≈ 10 let), kamenný **1 ku 100** (≈ 175 let – Juditin
  most stál 1172–1342) – Martin 4. 12. 2026: „Ano“.
- **Cena** (návrh Clauda; Martin 4. 12. 2026: „Zkusme to tak, kdyžtak to později zklalibrujeme“):
  dřevěný most **1 kláda a 8 člověkodní na metr délky** (řeka kostry 25–45 m – most přes 30 m
  řeku 30 klád a 240 čd, ≈ 8× molo; potok průměrné krajiny bývá 13–60 m široký, most přes něj
  ≈ 15–28 m, tedy ≈ 20 klád a 160 čd, jen přítok potoka pod 10 m); kamenný most se staví jako kostel
  (stavební huť, kámen, vápno – [kamenné zdivo](stone-masonry.md)), ≈ 10× práce dřevěného.
- **Dál návrh Clauda** (bez otázky – jako ostatní stavby): dřevěný most chátrá a opravuje se jako
  ostatní dřevěné stavby; most jde postavit jen tam, kam se na obou březích dojde (pod
  neprůchodný svah `CLIMB_SLOPE` ne); přes most smí každý, i cizí vojsko, dokud stojí.
- **Kamenný most** zničí povodeň jen výjimečně – „nesrovnatelně těžší než v případě dřevěného
  mostu“ (Martin).

## Čísla ve hře (návrh Clauda)

Všechna v `rules-bridges.ts` a `rules-war.ts`; Martin 4. 12. 2026 řekl jen „Zkusme to tak, kdyžtak to
později zklalibrujeme“, ostatní je návrh Clauda.

- **Dřevěný most:** 1 kláda a 8 čd na metr, šířka 4 m, rozebrání 1 čd na metr (klády se nevrací),
  životnost 15 let jako hať a lávka, oprava polovina práce i klád.
- **Kamenný most:** 10 m³ zdiva na metr (⅓ základy), skruž 1 kláda a 4 čd na metr; stavba jako
  kostel (huť, lom, vápno, malta). Změřeno: potok 6 m ≈ 532 čd (11× dřevěného), řeka 30 m
  ≈ 2 580 čd (10,75×); bez pece a nošení 8,7×.
- **Povodeň:** dřevěný 1 ku 6, kamenný 1 ku 100 při každé povodni kraje (i malé); ves v ochraně
  prvních 5 let o most nepřijde.
- **Zničení ve válce – přesekat pilíře** (Martin 8. 12. 2026: „U mostu ať přesekají pilíře - i řeka
  se svažuje do hloubky a proudu postupně“): skupina dostane na dřevěný most rozkaz **Útok**; muži
  dojdou k pilířům tam, kde je u břehu voda ještě mělká, přesekají je a most se zřítí. **Kamenný most
  zničit nejde** – pilíře z kamene nejdou přesekat a není co zapálit, rozebrání by trvalo týdny;
  strhnout ho může jen povodeň a kurzor Útoku na něj ukáže „Kamenný most zničit nejde.“ (Martin 8. 12. 2026: „Ano“ k návrhu Clauda – [skupiny](groups.md), řádek 57). Obránci jim v tom brání
  bojem jako při každém útoku (návrh Clauda). Když hráč nehraje, rozhodne správce: most brání, jen
  má-li hodnotu (po něm přijdou posily, nebo přes něj vede útěk vsi do hradiště či lesa) a mají-li
  ozbrojení muži vsi aspoň 1,5× sílu sekáčů; jinak ho nechá padnout a přeseknutý most postaví znovu
  (Martin 8. 12. 2026 – [skupiny](groups.md), řádky 36–38; podrobnosti tamtéž – Obrana mostu,
  rozhodnutí plánu). Nahrazuje
  zapálení (téhož dne Martin napřed: vojáci „nanosí nejbližší zápalný materiál …, most obloží
  a zapálí“, pak „A nebo ještě jednodušeji - přesekají pilíře mostu tam kde je voda ještě mělká“);
  dřívější rozkaz tažení „Zapálit most“ zanikl. Čísla (návrh Clauda): pilíř u konce mostu bližšího
  ke skupině – konec mostu je první suchý bod břehu, pilíř stojí hned vedle v mělké vodě; sekají
  muži do 10 m od něj, kdo je v boji, neseká; práce **50 člověkohodin** jako rozebrání jednoho pole
  mostu mezi řadami pilot (5 m × 1 čd na metr × 10 h; 5 mužů ≈ 10 h, 10 mužů ≈ 5 h) bez ohledu na
  délku mostu; rozdělaná práce zůstane. Ves most ztratí následující den, první sekání začne válku
  jako útok na ves.
- **Natočení** nejvýš ± 15° od kolmice k toku; opěra – za koncem mostu do kroku mřížky svahu
  (≈ 3,75 m) musí být bod se sklonem do `CLIMB_SLOPE`.

## Otevřené otázky

Žádné. Doporučení Clauda bez odpovědi Martina platí: vojsko jde po mostě tempem vozové cesty.
Stržení mostu obráncem rozhodl Martin 11. 12. 2026 (Rozhodnutí 16).

## Rozhodnutí

| Rozhodnutí                                                                                                                      | Kdo                                                     |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------- |
| Dřevěný most od roku 800 přes jakýkoli vodní tok; snadno zničitelný, povodeň ho snadno zničí                                    | Martin, 4. 12. 2026                                     |
| Kamenný most od roku 1130; povodeň ho zničí nesrovnatelně hůř než dřevěný                                                       | Martin, 4. 12. 2026                                     |
| Dřevěný most smí strhnout obránce i zapálit útočník („Obojí“); kamenný jen povodeň (návrh Clauda)                               | Martin, 4. 12. 2026                                     |
| Povodeň strhne dřevěný most s šancí 1 ku 6, kamenný 1 ku 100 („Ano“)                                                            | Martin, 4. 12. 2026                                     |
| Cena: dřevěný 1 kláda a 8 čd na metr, kamenný jako kostel ≈ 10× práce – zkusit, kalibrovat později                              | Martin, 4. 12. 2026 (čísla návrh Clauda)                |
| Lávka a hať jsou za povodně pod vodou jako brod, převede jen most                                                               | Martin, 4. 12. 2026 („Ano“)                             |
| Tempo vojska a výjezdu podle druhu cesty (vyšlapaná 1,5, upravená a vozová 1,7)                                                 | Martin, 4. 12. 2026 („ano“)                             |
| Ve válce most zničí Útok skupiny – muži přesekají pilíře, kde je u břehu mělko (místo zapálení)                                 | Martin, 8. 12. 2026                                     |
| Kamenný most útokem zničit nejde, jen povodeň; kurzor „Kamenný most zničit nejde.“                                              | Martin, 8. 12. 2026 („Ano“)                             |
| Bez hráče brání most správce, jen má-li hodnotu (posily, útěk) a aspoň 1,5× sílu sekáčů; jinak ho nechá padnout a postaví znovu | Martin, 8. 12. 2026 ([skupiny](groups.md), řádky 36–38) |

## Rozhraní

Martin 5. 12. 2026: „Mosty sjednoť do jedné ikonky podobně jako obydlí. Kamenný most zatím vůbec
nezobrazuj – objeví se až po objevu práce s kamenem.“

- V mřížce staveb je jedno tlačítko **Mosty** (rozcestník jako Obydlí); otevře druhy dřevěný a
  kamenný, druh spustí umisťování. Ikona tlačítka je nejlepší dostupný druh (kamenný, jinak
  dřevěný). Zkratky 8 a 9 vyberou druh rovnou. Cena je dál u kurzoru.
- „Práce s kamenem“ je novinka kamenného mostu (návrh Clauda – samostatná novinka kamenictví ve
  hře není). Dokud ji ves nezná, kamenný most se neukazuje vůbec (ani zkratkou 9) a dřevěný most
  je tlačítko sám bez rozcestníku. Po novince je kamenný druh zašedlý, dokud chybí huť nebo lom.

## Rozhodnutí plánu (návrh Clauda)

Drobnosti, které Martin neřekl a plán je potřeboval doplnit; ve hře jsou tak, jak stojí tady
(číslování podle plánu mostů, mýta a karavan).

12. **Tvar:** jeden klik na vodu, osa kolmo k toku (potok i řeky), konce na prvním suchém bodu obou
    břehů, délka v celých metrech nahoru, šířka 4 m. Odmítnuto: bez vody pod osou, víc toků pod
    osou (soutok), konec na neprůchodném svahu, přes jinou stavbu, molo, hradbu nebo most.
13. **Cena a stavba:** dřevěný 1 kláda a 8 čd na metr + překážky; kamenný jako kostel. Rozestavěný
    most nikoho nepřevede.
14. **Most v síti:** pás mostu je terén chůze i vozů jako vozová cesta, pochodu průchozí přes vodu;
    voda pod mostem je průchozí jen po ose mostu. **Lodě proplují pod mostem** (síť řek se nemění),
    molo a most se nepřekrývají.
15. **Povodeň a most:** los po mostech podle id při každé povodni kraje (1 ku 6 a 1 ku 100); stržený
    most zůstane v kronice vsi.
16. **Ve válce:** útočník dřevěný most zničí rozkazem Útok – přesekáním pilířů (Zničení ve válce;
    Útok na kamenný most kurzor odmítne „Kamenný most zničit nejde.“), obránce ho strhne příkazem
    **Strhnout** předem, nebo **kdykoli rozkazem Útok na vlastní most, stejně jako útočník** –
    i v boji (Martin 11. 12. 2026: „tak obránce může zadat útok na most kdykoli, stejně jako
    útočník“).
17. **Chátrání:** dřevěný most hnije od dokončení a ves ho opraví každý 1. 11., dokud má klády;
    kamenný nechátrá.
18. **Brody za povodně:** v dny, kdy voda stojí (3 dny), jsou brody, lávky a hatě neprůchodné pro
    vesničany, vozy i vojsko; práce dne jde jinam; ves bez počasí (sídlo bez vsi, mapa bez živé
    vsi) nic. Výpravy na trh a zásilky u zatopeného brodu počkají (nejvýš 3 dny), přes most přes
    řeku projdou bez čekání.
