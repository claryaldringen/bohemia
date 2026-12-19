# Prémiové krajiny

Stav k 20. 10. 2026 – **schváleno** (Martin: „Shvaluji“). Lidský hráč dostane krajinu s něčím výjimečným –
nalezištěm, brodem pod vyvýšeninou, průsmykem, velmi úrodnou půdou… NPC mají
průměrnou krajinu. Všechny prémiové krajiny mají stejnou hodnotu, jen každá jinou a jindy.

## Proč

Martin (20. 10. 2026): „Můžeme spolu probrat mechaniku zvýhodnění hráčů?“ – „Jde o zvýhodnění
v rámci krajiny - Někdo bude startovat na krajině, kde jsou např. naleziště drahých kovů. Někdo
jiný bude startovat v krajině, kde je splavná řeka. Dalším typem může být velmi úrodná krajina.
A dalším muže být krajina, kde je nějaká příhoná vyvýšenina nad brodem přes řeku, kudy vede
obchodní stezka. Další může být třeba krajina s horským průsmykem, kudy vede obchodní stezka.
Napadají tě ještě nějaká další taková zvýhodnění?“

„Budou dvě skupiny hráčů - lidští a NPC. NPC budou mít úplně průměrnou krajinu - nějakou
takovou, na které teď stojí vlkov. Lidští hráči by měli mít některou z prémiových krajin, ale
musí to být zkalibrované tak, aby všichni měli stejnou výhodu. Výhoda může být i časová - např.
hlubinná ložiska zlata vs. zlatonosný potok. V hlubiných ložiscích sice bude víc zlata, ale hráč
se k němu dostane až třeba po 500 letech, s rozvojem hornictví, ale zlato z potoka půjde rýžovat
hned.“

„Na tom zas tolik nezáleží. Jde o to, aby lidští hráči měli důvod se rozvíjet a na svých
krajinách časem vybudovat hradiště a města. Další věc je, že NPC bude nejspíš (alespoň dokud to
nevyladím) hrát ideálně a tak bude mít proti lidským hráčům výhodu. Nicmoně NPC budou spíš
pasivní hráči, sloužící hlavně k udržení rovnováhy.“

Prémiová krajina je tedy **kotva rozvoje**: místo, kde se časem vyplatí postavit hradiště, trhové
nebo hornické město. Velikost výhody je prostředek, ne cíl – má zhruba vyrovnat to, že NPC hraje
ideálně.

## Cíle, ne-cíle, anti-cíle

**Cíle**

- Každý lidský hráč dostane jednu prémiovou krajinu a ví, co v ní má (je vidět na mapě i v panelu).
- Všechny prémiové typy mají stejnou hodnotu – dřívější výhoda váží víc (Kalibrace).
- Řeky a dálkové obchodní stezky navazují přes mapy sousedů (Kostra světa).
- Všechny typy existují jako krajina hned, i když jejich využití (těžba zlata, lodě, mýto) přijde
  až s pozdější mechanikou.

**Ne-cíle (teď)**

- Mechaniky využití, které hra ještě nemá: hornictví, rýžování, lodě, mýto, med, kožešiny,
  kamenné stavby, vinice. Každá přijde jako vlastní návrh.
- NPC hráči samotní (chování, vazalství) – tady jen to, že mají průměrnou krajinu.
- Navázání celého terénu přes okraje map (jen kostra – řeky a stezky).

**Anti-cíle (selhání, i kdyby to technicky fungovalo)**

- Jeden typ je jasně nejlepší a hráči se předhánějí, kdo ho dostane.
- Prémiová krajina pokazí start (málo louky, lesa nebo vody) – výhoda je vždy navíc.
- Hra stojí na štěstí, ne na rozhodování hráče.
- Uložená sídla (Vlkov) se změní pod hotovými stavbami.

## Kdo dostane jakou krajinu

- **NPC** (Martin): průměrná krajina jako dnes Vlkov – dnešní generátor beze změny.
- **Lidský hráč** (Martin): jednu prémiovou krajinu **přidělí hra** (Martin: „Hra mu ho přidělí“).
  Kdy: při prvním vstupu do hry (`enterGame`, nové sídelní sídlo).
- **Typ patří hráči** (návrh Clauda): uloží se u hráče a **Začít znovu ho nepřelosuje** – nová
  krajina po restartu je stejného typu (jiný seed). Jinak by šlo restartovat, dokud nepadne
  žádaný typ. Výjimka – **typ kostry patří místu** (návrh Clauda, [kostra světa](world-skeleton.md)
  – Hustota a stejné podmínky): po restartu ho hráč dostane, jen když je poblíž políčko s tímto
  místem kostry.
- **Prémie patří první mapě** (návrh Clauda): další mapy hráče (odchod do nové vsi –
  migration.md) jsou průměrné, prémie se stěhováním nesbírá. Opustí-li hráč první mapu, výhoda
  zůstane mapě (a vsi, která tam případně žije).
- **Jak hra vybírá** (návrh Clauda): všechny čtyři typy potřebují kostru světa (řeka, brod,
  průsmyk, soutok) a dostane je jen mapa, přes kterou kostra vede na jejich místě; suchá mapa
  prémii nedostane (2. 12. 2026 – prémiové jsou jen typy kostry, Kalibrace). Mezi vhodnými typy hra vybírá
  tak, aby typy ve světě byly zastoupené zhruba stejně často, a dva stejné typy nebyly vedle sebe
  v mřížce map. Místo a typ najednou (`placeSeat`): [kostra světa](world-skeleton.md) – Hustota
  a stejné podmínky.
- **Stávající sídla** se nemění (Vlkov zůstává průměrný) – prémie platí pro nová sídla.

## Kostra světa

Martin: „samozřejmě by se mi líbilo, kdyby krajiny navazovaly, ale bojím se, aby to nebylo moc
náročné“ – na návrh navázat jen řeky a stezky: „Ano, takhle bychom to mohli udělat“.

**Podrobný návrh** (8. 11. 2026, ke schválení): [kostra světa](world-skeleton.md) – algoritmus
v nekonečné mřížce, hustota a stejné podmínky, co mapa dostane z kostry, verze vrstev; plán
[2026-11-08-world-skeleton.md](../superpowers/plans/2026-11-08-world-skeleton.md). Níž zůstává
rámec.

- **Co:** řeky a dálkové obchodní stezky jako čáry přes mřížku map světa, deterministicky ze seedu
  světa. **Jsou vlastností světa** (návrh Clauda): objeví se na každé mapě, kudy vedou – i na
  mapách NPC a na dalších mapách hráče. Průměrný generátor proto musí umět mapu s řekou
  a stezkou; mapa NPC s řekou nemá prvky prémie (brod pod vyvýšeninou…). Každá mapa z kostry ví, kde do ní řeka nebo stezka vstupuje a kde vystupuje (body na
  okraji mapy) a jestli na ní je brod, průsmyk nebo soutok.
- **Mapa se generuje sama** jako dnes, jen musí kostru respektovat: řeka vede od vstupu k výstupu
  (údolí podél ní), stezka od kraje ke kraji přes brod nebo průsmyk. Ostatní terén je vlastní –
  na okrajích map švy, které hráč nevidí (dívá se vždy na jednu mapu, sousedé jsou za okrajem).
- **Řeka vs. potok:** dnešní potok mapy zůstává. Řeka je nový větší tok (širší, hlubší, s brody
  jen na vybraných místech). Mapa s řekou může mít i potok (přítok – soutok).
- **Sdílená mřížka:** dnes má každý hráč vlastní mřížku map (`settlement.grid_x` / `grid_y` – CLAUDE.md,
  Víc vsí jednoho hráče). Kostra světa potřebuje **jednu mřížku světa pro všechny** – přesun
  map hráčů do společné mřížky (kde začíná nový hráč, kde jsou NPC) je **předpoklad** a patří do
  návrhu vazalství a světa a **musí vzniknout před kostrou** (návrh Clauda) – **už existuje**
  (vassalage.md – Místo na mapě světa, newcomers.md; docs/code/world.md – Mřížka a umístění).
  Do vzniku kostry mají řeka, brod, průsmyk a soutok na prémiové mapě jen místní vstup
  a výstup (náhodný) – vývojová verze, před ostrým spuštěním se přegeneruje (uložená vývojová
  sídla se do sdíleného světa nepřenášejí).
- **Obchodní stezka kostry** je jiná věc než zemská stezka vsi (trade.md – postaví si ji ves
  k sousedovi). Stezka kostry je **hotová dálková cesta od počátku** (návrh Clauda): vede mapou
  přes brod nebo průsmyk a po ní vyjedou obchodní výpravy a kupci v obou směrech hned, jako po hotové zemské
  stezce – bez stavby (obchod až s trhem – markets.md, plány 2 a 4, **kupci jezdí po stezce od plánu 4 – 26. 11. 2026**; Martin 22. 11. 2026 „Po obchodní stezce budou jezdit karavany …“; obchod se smyšlenými sousedy zanikl 23. 11. 2026).

## Typy krajin

U každého typu: **krajina** (co vygeneruje generátor), **hned** (co dává s dnešními mechanikami),
**později** (mechanika, která ho využije), **kotva** (co se tu časem vyplatí postavit).
Hodnota v čase je v Kalibraci.

**Prémiové jsou jen čtyři typy** (Martin 2. 12. 2026: „Považujme za prémiové ty 4 typy“) – všechny
na kostře světa; tvar krajiny je prémie. Ostatní dřívější typy jsou **zásoba assetů** (Kalibrace),
vyvýšenina nad brodem, posvátná hora, posvátný pramen a teplé jižní svahy zanikly (níž).

### Prémiové typy

| Typ                                                                                           | Krajina                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Hned                                                                                          | Později                                          | Kotva                          |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------ |
| **Horský průsmyk s obchodní stezkou** (kostra)                                                | dva masivy podél okraje a před nimi předhůří – od kotliny vsi krajina stoupá postupně přes nízké pahorky a vyšší kopce k masivům (před loukami vsi předhůří nízké nebo žádné); mezi masivy průlom s potokem, stezka údolím potoka ke vsi; v ústí na straně vsi ostrožna – kopec předhůří 30–60 m nad potokem s plošinou ≈ 5 ha a šíjí pro hradiště, hrad nebo město, za šíjí sedlo 10–25 m pod plošinou a za ním vyšší terén (masiv nebo vyšší kopec); bez černozemě | cesta od počátku, obchod až s trhem (markets.md)                                              | mýto, obrana průsmyku, kupci ze vzdálených krajů | strážní hradiště, trhové město |
| **Říční niva** (Libice nad Cidlinou, Mikulčice; kostra – místo brodu nebo řeka bez stezky)    | splavná řeka kostry v široké nivě s velkými meandry, v jádru meandru vyvýšená terasa ≈ 5 ha nad povodní pro hradiště, brod (na místě brodu vede přes něj stezka kostry – asset obchodní stezka, na řece bez stezky slouží jen vesničanům), soutok s potokem, lužní les a doubravy, celá na černozemi                                                                                                                                                                 | víc obilí z černozemě, víc prasat ze žaludů, hradiště na meandru; se stezkou cesta od počátku | čluny, trh, obrana, knížecí centrum              | hradiště, knížecí centrum      |
| **Skalní meandr** (Český Krumlov, Loket, Rožmberk; kostra – místo brodu nebo řeka bez stezky) | řeka v údolí 40–80 m hlubokém se zaklesnutými meandry, v jedné smyčce skalní ostrožna s plošinou ≈ 5 ha 30–50 m nad řekou a šíjí, soutok s potokem pod ostrožnou, jediný brod (na místě brodu vede přes něj stezka kostry – asset obchodní stezka); trocha černozemě v plošších částech                                                                                                                                                                              | hrad na ostrožně; se stezkou cesta od počátku                                                 | mýto, trh, obrana                                | hrad                           |
| **Soutok dvou toků** (Praha, Levý Hradec, Nižbor; kostra)                                     | řeka a menší řeka (přítok), rovina u soutoku, ostrožna mezi nimi; trocha černozemě v plošších částech                                                                                                                                                                                                                                                                                                                                                                | rovina s loukami u soutoku, ostrožna 1–12 ha nad ní, pole i na vrchovině                      | křižovatka cest a řek, obchod                    | hradiště, město                |

### Zásoba assetů (dřívější typy – návrh Clauda; Martin: „Asi můžeš udělat všechny typy najednou. Přecejen to jsou krajiny. To, že ještě neumíme těžit např. zlato, by nemělo vadit“)

Asset generátor položí na kteroukoli ze čtyř map, kde se vejde (Kalibrace – Asset sedí ke krajině);
krajina nese seznam svých assetů s velikostí. Do kalibrace (T2b) má průsmyk své horské assety
a ostatní typy žádné (návrh Clauda – chování beze změny).

| Asset                                                                   | Krajina                                               | Hned                                                                                                                                     | Později                                                                                                                | Kotva                     |
| ----------------------------------------------------------------------- | ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| **Hluboká ložiska zlata** (Martin 28. 11. 2026: jen zlato, bez stříbra) | shluk zlatých výchozů na volné paseče (jako v 0 A.D.) | nic                                                                                                                                      | hornictví (Martin: „po 500 letech, s rozvojem hornictví“; 4. 12. 2026: „Hlubinné zlato dej od roku 1100“) – hodně kovu | hornické město            |
| **Zlatonosný potok**                                                    | potok s náplavy zlatonosného písku                    | nic (do rýžování)                                                                                                                        | rýžování hned, jak bude mechanika (Martin: „půjde rýžovat hned“) – málo kovu, ale brzy                                 | trhová ves, později město |
| **Bohatá železná ruda** (krevel – Brdy, Barrandien)                     | rudiště s bohatou rudou blízko vsi                    | krevel 37 % místo bahenní rudy 15 % – kovář potřebuje 0,4× rudy, práce i uhlí na tavbu (Martin 4. 12. 2026) – levnější nástroje a hřivny | –                                                                                                                      | hutnická a kovářská ves   |
| **Dobrá keramická hlína** (grafitová – jižní Čechy)                     | hliniště s kvalitní hlínou                            | hrnčíř potřebuje méně hlíny a práce (hliniště); keramika na prodej (zboží od začátku)                                                    | –                                                                                                                      | hrnčířská ves             |
| **Brtě a lesní včely**                                                  | starý les s dutými stromy (brtě)                      | nic                                                                                                                                      | med do jídla, vosk na obchod (hotovo: brtě vybírá ves od 1. 10., hides-honey.md)                                       | –                         |
| **Hojná zvěř a kožešiny** (bobři, kuny)                                 | hluboké lesy a mokřady                                | honitba: její les uživí jeleny a prasata ještě jednou a přidá lišky (wildlife.md – Honitba) – víc masa, kůží a kožešin z lovu            | kuna a bobr – chybí strop a úlovek                                                                                     | –                         |
| **Stavební kámen a vápenec**                                            | lom ve skalní stěně                                   | lom a kámen jako zboží (kámen ale nikdo nespotřebuje do roštové hradby od roku 790)                                                      | kamenné stavby (hrady, kostely)                                                                                        | hrad, kostel              |

**K tvaru mapy, ne assety:**

- **Černozem** (dřívější typ **Velmi úrodná krajina** (spraš, černozem – Polabí, Žatecko, Haná) – víc obilí na hektar): niva celá, Skalní meandr
  a soutok trochu v plošších částech, průsmyk žádnou (Kalibrace – Černozem).
- **Lužní les a doubravy** (víc žaludů pro prasata, druhy stromů nivy) jen na nivě (Martin 2. 12.
  2026: „lužní les vynech - ten je jenom na nivě“).

**Zrušené typy:**

- **Vyvýšenina nad brodem s obchodní stezkou** – tvar krajiny, ne asset; brod kostry dostávají říční
  niva a Skalní meandr (návrh Clauda, 2. 12. 2026).
- **Posvátná hora** – tvar krajiny, ne asset (návrh Clauda, 2. 12. 2026).
- **Posvátný nebo léčivý pramen** a **teplé jižní svahy** (Martin 2. 12. 2026: „Vynech posvátní místo -
  to vůbec nebudeme řešit - teplé jižní svahy - až příjde víno, bude mít na jižním svahu dvojnásobný
  výnos než jinde. Jižní svah však není asset - vytvoří se na mapě "náhodně"“). **Víno (později):** na
  jižním svahu dvojnásobný výnos – jižní svahy vznikají na mapě samy z terénu, nejsou asset.

**Od spuštění všechny typy** (Martin, 20. 10. 2026 – na otázku, které typy přidělovat, když
většina zatím nemá mechaniku: „Všechny, nerovnost přijmout“): hra přiděluje všechny čtyři typy
a všechny assety od ostrého spuštění; hráč na typu bez mechaniky do jejího příchodu výhodu nemá a nic se mu nevrací.
Kalibrace počítá s plánem, kdy mechanika přijde (Kalibrace).

**Zlatonosný potok – rýžování je hotové (plán 6, 27. 11. 2026; [gold.md](gold.md)):** rýžovník vybírá 1 500 g z každého z 3–6 náplavů, tj. 4,5–9 kg zlata na mapu, a vyrýžovaný náplav zůstane v krajině (návrh Clauda). Čísla (1 g za člověkoden, 1 500 g na náplav) jsou herní, ne měření; křivka „málo kovu, ale brzy“ a vyrovnání výhody typu s ostatními se nastaví při pozdější kalibraci (měření na víc vsích se nedělá). **Od 6. 12. 2026 výnos klesá se zbytkem náplavu** ([gold.md](gold.md) – Výnos klesá se zbytkem náplavu): zlato se z potoka dobývá pomaleji (jeden vyučený rýžovník 3 náplavy za ≈ 61 let místo ≈ 21) a ≈ 6 % zlata (84 g z každého náplavu) v potoce zůstane, protože se ho nevyplatí rýžovat. Hodnota typu v kalibraci (Kalibrace – „vyrýžováno za 5 let“, 1 čd na gram) se zatím nepřepočítala – Otevřené otázky.

**Stavební kámen – lom je odlesněný (návrh Clauda 30. 11. 2026):** stěna lomu (i lomu horského
průsmyku) je vidět – bez stromů a keřů pruh 12 m za hranou čela a 20 m před úpatím (suť a plocha
lomu), okraj paseky zvlněný o ± 3 m, kameny zůstanou (landscape.md – Skalní stěny).

**Nové suroviny:** obchod jen se surovinami, které má i ves (Martin 19. 10. 2026; dnes trh a kupci – markets.md). Zlato, med, vosk, kožešiny a kámen přijdou **až s mechanikou svého
typu** – do té doby jsou jen v krajině (otevřená otázka, jestli to Martin takto chce).

### Říční niva (Martin 30. 11. 2026)

Martin 30. 11. 2026 – nový typ, který vychází z přirozené pevnosti (ostrožna v meandru potoka;
typ byl 1. 12. 2026 zrušen, nahradil ho Skalní meandr; Martin 30. 11.: „ta niva tak úplně nenahradí přirozenou pevnost, jen z ní vychází“): „pojďme
tuhle krajinu vzít jako základ pro krajinu říční nivy … splavná řeka, co opravdu hodně meandruje, přičemž meandry
jsou natolik velké, aby se na nich dalo postavit hradiště. Na té řece je brod přes který vede
obchodní stezka.“ Vzor: „tenhle typ krajiny má simulovat Libici nebo velkomoravské Mikulčice“.

- **Řeka** – řeka kostry (každá je splavná – boats.md) se v široké rovné nivě stáčí do pěti
  meandrů (Víc meandrů, slepá ramena a ostrov níž). Typ je na kostře ve stejném místě jako brod pod vyvýšeninou (výřez s řekou a stezkou
  přes brod – mapa NPC na stejném místě má jen řeku a brod).
- **Hradiště na meandru** – v jádru meandru vyvýšená terasa (písčitý ostrov v nivě jako Libice
  a Mikulčice, ne vysoká ostrožna) s plošinou ≈ 5 ha jako ostatní ostrožny, ze 3 stran voda,
  na jedné šíje; plošina leží nad nivou tak, aby ji povodeň kraje nezaplavila (disasters.md – niva).
  Návrh Clauda: 4,5–6 m nad hladinou (doladěno z 3–6 m – plošina celá aspoň 4 m nad dnem
  nejbližší vody, tedy nad tisíciletou vodou 3,5 m i se slepým ramenem nebo potokem v nivě),
  svah k vodě mírný (2 m na 15 m, ne skalní stěna).
- **Brod se stezkou** – stezka kostry přechází řeku brodem jako u brodu pod vyvýšeninou; ves má
  cestu od počátku (premium-route).
- **Soutok** (návrh Clauda, Martin 30. 11. 2026 „Asi by tam měl být i soutok s nějakým potokem“) –
  potok mapy ústí do řeky jako u typu Soutok (Libice: Cidlina do Labe).
- **Les** – v nivě lužní les (dub letní, jasan, jilm, u vody vrby a olše), na terasách nad nivou
  doubravy; buk ne (nesnáší záplavy, roste výš a v deštivějších polohách – návrh Clauda, Martin 30. 11. 2026 „udělej to jak jsi řekl“). **Víc prasat ze žaludů:** prase vsi v lese nivy potřebuje
  0,5 ha místo 1 ha (diet.md) a divoká prasata mají v lese nivy dvojnásobný strop (wildlife.md) –
  čísla návrh Clauda, doladí kalibrace.
- **Půda** – terasy nad nivou jsou černozem s vysokou přirozenou úrodností jako Velmi úrodná
  krajina; niva sama je úrodná, ale zaplavuje ji povodeň kraje (pole v nivě riskují úrodu).
- **Víc meandrů, slepá ramena a ostrov** (Martin 30. 11. 2026: „v té nivě by ještě mohl být na
  některých mapách ostrov v řece – dostatečně velký, aby se na něm dalo něco postavit“; k otázce,
  jestli ostrov nahradí plošinu na meandru: „Přibýt. Těch meandrů by tam mělo být víc, také by tam
  měly být poloostrovy kvůli slepým ramenům. Pokud bude ostrov, tak prostě ubere plochu
  meandrům“):
  - **meandry** – víc ohybů než tři (návrh Clauda: 5–7 ohybů přes mapu, aspoň dva z nich velké
    smyčky); plošina pro hradiště na jedné smyčce zůstává,
  - **slepá ramena** – 1–2 na mapě (návrh Clauda): smyčku bývalého meandru řeka odškrtila a ta
    zůstala jako stojatá voda spojená s řekou jen dolním koncem; uvnitř smyčky poloostrov s úzkou
    šíjí, kolem rákosí a mokrá louka,
  - **ostrov** – na třetině map (los ze seedu, návrh Clauda), 3–6 ha, ubere plochu meandrům;
    **tvar kanoe shora** (Martin 30. 11. 2026: „ten ostrov by měl mít jiný tvar – měl by mít spíš
    tvar jako kanoe shora“): protáhlý podél proudu, oba konce do špičky, asi 4–5× delší než
    široký (≈ 450–600 m × 100–140 m); řeka se nad ním rozdělí na dvě ramena a pod ním se zase
    spojí – na mírně zakřiveném úseku místo jedné krajní smyčky (návrh Clauda). Jádro ostrova
    aspoň 2 ha leží 4 m nad hladinou jako plošina na meandru (písečný přesyp jako Mikulčice –
    povodeň ho nezaplaví), špičky jsou nízké písčité lavice, užší rameno jde přebrodit (návrh
    Clauda). Ostrov je navíc k plošině na meandru. (Dřívější podoba – proražená šíje smyčky
    a kulatý ostrov ve smyčce – neplatí.)
  - Obecná slepá ramena a ostrůvky ostatních map s řekou (landscape.md – Slepá ramena a ostrůvky)
    jsou zvlášť – hotové 17. 12. 2026.
- **Hodnota:** niva spojuje meandr, brod se stezkou, soutok a úrodnou půdu – celkovou výhodu srovná
  s ostatními typy kalibrace (Martin: „aby všichni měli stejnou výhodu“).
- **Tvar meandrů** (návrh Clauda, 30. 11. 2026 – Víc meandrů, slepá ramena a ostrov výš): pět
  ohybů za sebou – smyčka, malý, velký, malý, smyčka (stočení 118–124°, 50–60°, 100–108°, 50–60°,
  stejná smyčka; délka osy ohybu 48–54, 18–22, 62–68, 18–22 políček). Velký ohyb uprostřed se
  zakulatí do smyčky pro terasu, krajní smyčky mají úzké hrdlo (≈ 6–10 políček). Ze seedu: na
  třetině map je místo jedné krajní smyčky mírně zakřivený úsek (stočení 30–40°, 28–32 políček)
  s ostrovem a druhá smyčka je slepé rameno; jinak polovina map dvě slepá ramena a polovina jedno
  (druhá smyčka zůstane). Průraz hrdla je krátký oblouk (řeka hrdlem zahne), slepé rameno je
  stojatá voda 0,7 šířky řeky s ucpaným horním koncem (osa ramene aspoň 5 políček od osy řeky –
  šíje poloostrova). Ostrov ve tvaru kanoe: souš uprostřed mírného úseku, uprostřed 120–132 m
  široká, k oběma koncům se zužuje do špičky (šířka × (1 − |2u − 1|³) podél ostrova), osa ramen
  4,8–5,4× delší než šířka (špičky zaplaví voda, souš vyjde ≈ 4–5× delší); hlavní tok obteče
  ostrov z jedné strany, užší rameno (0,6 šířky řeky, uprostřed brod) z druhé, ramena se od osy
  odkloní a zase k ní vrátí plynule. Jádro ostrova 4,5–5,5 m nad hladinou ramen, svah od břehu
  4 m na políčko, špičky zůstanou nízké (písčité lavice). Celý pás meandrů leží na jedné straně
  přímky mezi body řeky na okraji, druhá strana zůstane vsi. Rovná niva sahá 90 m od vody (jinde
  30 m), brod je mimo smyčky, velký ohyb a ostrov. Plošina terasy celá v obrysu aspoň 4 m nad dnem
  nejbližší vody.
- **Změřeno 30. 11. 2026 – ostrov ve tvaru kanoe** (30 seedů, výřez brod): na první pokus 20 z 30,
  průměrně 1,50 pokusu (nejvýš 4; tři ohyby 24 z 30 a 1,33); na hlavním toku 4–7 ohybů přes 90°
  (průměr 5,6; čtyři jen s ostrovem – mírný úsek místo smyčky), slepá ramena 1–2 (průměr 1,4),
  ostrov na 11 z 30 přijatých map – 470–530 m dlouhý, 110–120 m široký (4,2–4,7× delší), 4,6–5,4 ha,
  jádro nad povodní 2,6–4,8 ha; plošina terasy 5,5–6,5 ha (průměr 5,7), 4,6–5,8 m nad hladinou,
  celý obrys aspoň 4,0 m nad dnem nejbližší vody (průměr 5,1); terasa od vsi 470–870 m (průměr
  650), od brodu 220–470 m (průměr 350); soutok na každé mapě. Úrodných políček o 55 % víc než na
  mapě z kostry bez prémie ze stejného seedu (33–78 %).
- **Změřeno 30. 11. 2026 – tři ohyby** (předchozí podoba, 30 seedů, výřez brod, fáze 1 – krajina):
  na první pokus 24 z 30, průměrně 1,33 pokusu (nejvýš 4); plošina 5,4–6,3 ha (průměr 5,6),
  4,6–5,8 m nad hladinou, celá aspoň 4,1 m nad dnem nejbližší vody (průměr 5,3 – nad tisíciletou
  vodou); terasa od vsi 460–1180 m (průměr 800 – obvykle za řekou), od brodu 220–870 m (průměr
  440); 3 velké ohyby přes 150° na každé mapě, soutok na každé. Úrodných políček o 63 % víc než na
  mapě z kostry bez prémie ze stejného seedu (43–90 %; Velmi úrodná krajina +38 %) – široká niva
  s naplaveninami a černozem teras; srovná kalibrace.
- **Les a prasata – fáze 2 (30. 11. 2026, návrh Clauda):** lužní les a doubravy jsou asset
  `oak-forest` (Účinky podle mapy, ne podle typu) – prasata vsi 0,5 ha lesa na kus, divoká prasata
  dvojnásobný strop (diet.md, wildlife.md – Lužní les a doubravy). Stromy: na okraji lesa u vody
  topoly a jilmy (45 % a 40 %, 15 % dubů), od 40 do 90 m od břehu plynule přechází v doubravu
  (90 % dubů, 10 % jilmů); mladé stromky duby, jilmy a topoly; buk, jedle ani bříza ne. Vnitřek
  lesa (stromy kreslené obrázky) je celý dubový – atlas obrázků jilm a topol nemá (nový render
  atlasu, letního i zimního, až na pokyn).

### Skalní meandr (Martin 30. 11. 2026)

Martin 30. 11. 2026: „Pojďme vytvořit krajinu s meandry, kde však v jednom z meandrů bude
vyvýšenina – jako třeba Český Krumlov, Rožmberk, Loket apod. Ať je v té krajině i soutok s menším
tokem (tak je to třeba v tom Krumlově). Součástí bude i brod přes řeku (případně i přes ten potok),
kudy vede obchodní stezka.“ Název: Martin 1. 12. 2026 – „Skalní meandr zní dobře.“ Čísla návrh Clauda. Niva je nížinná podoba (Libice,
Mikulčice), tohle podoba z pahorkatiny – řeka zaříznutá do hlubokého údolí a hrad na skále v ohybu.
Typ je na kostře ve stejném místě jako brod pod vyvýšeninou (výřez s řekou a stezkou přes brod).
~~Jestli vyvýšeninu nad brodem nahradí: Martin 30. 11. 2026 „Asi ano, ale to dořešíme až později“.~~
Vyvýšenina nad brodem jako typ zanikla 2. 12. 2026 (Martin: „Považujme za prémiové ty 4 typy“).

- **Údolí a meandry** – řeka kostry se zařezává do pahorkatiny v údolí 40–80 m hlubokém a stáčí se
  do 3–5 meandrů (zaklesnuté meandry); svahy zalesněné, na vnější straně ohybů vysoké skalní
  stěny (landscape.md – Skalní stěny – vysoká stěna), dno údolí úzké – louky jen uvnitř smyček.
  Martin 30. 11. 2026: „Skalní stěny vypadají fakt divně. Stejně tak některé stěny mají texturu
  lesa“ – skála je jen tam, kde je svah opravdu strmý, a vypadá jako souvislá skála (Krumlov,
  Loket); mírnější svahy údolí jsou les.
- **Skalní ostrožna** – v jedné smyčce plošina ≈ 5 ha jako ostatní ostrožny, 30–50 m nad řekou, ze
  tří stran skalní stěny nad vodou, s okolím ji spojuje úzká šíje (Loket).
- **Skála jako v Čechách, šíje bez srázu** (Martin 1. 12. 2026: „Ta rovná skalní stěna v českých
  podmínkách vypadá divně. Také je nějaký strmý sráz mezi tou šíjí v každé mapě.“) – žádná
  souvislá stejně vysoká stěna kolem dokola: plošina s nepravidelným obrysem je vrchol masivu,
  jehož boky klesají až k vodě; skála hlavně tam, kde řeka podemílá blízko pod plošinou, jinde
  strmý zalesněný svah s občasnými skalními úseky. Čela různě vysoká, přerušovaná, se stupni
  a římsami, nahoře zaoblená hrana, pod nimi suťový svah. Šíje je hřbet od plošiny k vrchovině,
  její boky jsou svahy údolí, ne stěna obrácená do vnitrozemí.
- **Hřbet z vrchoviny, před šíjí bez stěny** (Martin 1. 12. 2026: „Je to lepší, ale pořád před
  šíjí vidím výraznou stěnu, která je pravděpodobně neschůdná“) – ostrožna je konec hřbetu, který
  z vrchoviny pozvolna klesá k řece (Loket – město na šíji, cesta po hřbetu nahoru): za šíjí hřeben
  stoupá k vrchovině tak mírně, že po něm projede vůz, a celé hrdlo smyčky od ramene k rameni se mu
  přizpůsobí – vrchovina za šíjí pozvolna klesá k hřebeni místo stěny přes hrdlo. Kde za šíjí
  vrchovina není (rovina potoka, dno velké smyčky), hřbet do ní sestoupí zalesněným svahem.
- **Dvě podoby – Loket a Krumlov** (Martin 30. 11. 2026: „Jinak jsou to dva různé typy meandrů –
  v Lokti je to jeden velký meandr, do kterého se kromě hradu vejde celé město, v Krumlově leží hrad
  v jednom meandru se skalou a město na rovině“; na otázku, jestli dvě podoby téhož typu podle
  losu: „Ano“) – los ze seedu napůl (návrh Clauda):
  - **Loket** – jeden velký meandr, jádro smyčky je skalní plošina ≈ 15–20 ha pro hrad i celé
    město, ze tří stran řeka pod skalními stěnami, úzká šíje,
  - **Krumlov** – hrad na úzké skalní ostrožně ≈ 5 ha v jedné smyčce (jako výš) a město na rovině
    ve vedlejší smyčce – ≈ 10 ha na dně údolí nad povodní (čísla návrh Clauda).
- **Soutok** – potok mapy ústí do řeky pod ostrožnou (Krumlov – Polečnice do Vltavy).
- **Rovina potoka** – Martin 30. 11. 2026: „tu část, po které přitéká potok, nech plochou ať
  nemusíš dělat vodopády, které teď vypadají fakt divně“. Část mapy, kudy potok přitéká, je rovina
  na úrovni dna údolí (pár metrů nad řekou), potok po ní teče od okraje mapy až k soutoku bez
  vodopádů a údolí řeky se u soutoku do roviny otevře; hluboké údolí se stěnami a ostrožnou je
  jinde.
- **Brod a stezka** – stezka kostry vede po rovině podél potoka, přejde potok, pod ostrožnou
  přebrodí řeku a na druhé straně vystoupá z údolí.
- **Brod dosažitelný pěšky** (návrh Clauda 2. 12. 2026 – po neprůchodném svahu 0,30, Martin 2. 12. 2026: „Pěšina by na takovém svahu neměla jít postavit. Takže ani vesničané ne“): kde brod
  řeky leží pod čelem ostrožny nebo brod potoka pod skalním břehem zaříznutého potoka, srovná
  generátor břeh do nájezdu k vodě – pod skálou podél řeky k nejbližší schůdné krajině, podélně
  nejvýš 0,18 m/m; jinde terén beze změny. Kontrola typu pustí jen krajinu, kde ze vsi vede pěšky
  cesta ke každému brodu z obou břehů a na plošinu přes šíji (landscape.md – Nájezd k brodu;
  platí pro všechny typy na kostře). Na 20 krajinách brody 45/58 → 58/58, dosah pěšky ze vsi
  77 → 92 % mapy, pokusů stejně.
- **Půda** – v hlubokém údolí méně dobré půdy (pole hlavně na plošinách nad údolím); ztrátu změří
  generátor a dorovná ji jako u průsmyku.
- **Tvar** (návrh Clauda, 30. 11. 2026): bez slepých ramen a ostrova (zaříznutá řeka smyčky
  neodškrcuje), dno podél vody 1 políčko. Podoba ze seedu napůl, los při tvaru řeky (data krajiny:
  podoba ostrožny `loket` / `krumlov`, u Krumlova i rovina města s obrysem jako prvek typu):
  - **Loket** – tři ohyby: malý, velká smyčka, malý (stočení 50–60°, 118–122°, 50–60°; délka osy
    20–24, 124–130, 20–24 políček) – jádro smyčky ≈ 21 políček od osy. Plošina elipsa 16,5 × 14,5
    políčka (≈ 17 ha, když se nevejde, menší až o 15 %), vyplní jádro smyčky až po čela nad vodou;
    kontrola typu plošina aspoň 12 ha, brod a ústí potoka do 720 m od středu plošiny.
  - **Krumlov** – pět ohybů: malý, velký, malý, velký, malý (stočení 50–60° a 108–114°, délka osy
    18–22 a 60–64 políček); ostrožna ≈ 5 ha v jednom velkém ohybu (který, určí seed – brod je
    vedle něj), rovina města v jádru vedlejšího: souš do 15 políček od nejhlubšího místa jádra,
    aspoň 2 políčka od vody, 5–7 m nad hladinou řeky (nad tisíciletou vodou 3,5 m), od okraje svah
    5 m na políčko k vodě i k úbočí, aspoň 22 políček od místa pro vesnici, bez tůněk; úrodnost ji
    vidí jako rovinu. Kontrola typu rovina aspoň 7 ha.

  Údolí 40–80 m hluboké: svah od okraje vody jako esovka (od 2. 12. 2026 – níž Česká údolí,
  ne kaňony) – na rovném úseku dno 1,5 políčka a nejprudší místo 3,3 m na políčko, na vnější
  straně ohybu (poloměr do 14 políček) dno 0,5 políčka a 4,2 m na políčko se skalními výchozy,
  na vnitřní straně dno 4 políčka (louky) a 2 m na políčko, u brodu svahy jako na vnitřní
  straně. Ostrožna v jádru ohybu nejblíž brodu – plošina 30–50 m nad řekou (aspoň 5 m pod
  vrchovinou). Masiv ostrožny (1. 12. 2026): obrys plošiny – elipsa s poloměrem ± 15 % ze dvou vln
  (4 a 7 na obvod, fáze ze seedu), plošina aspoň 2 políčka od vody; za plošinou hřbet šíje přes
  sedlo 2 m pod plošinou (od nejdelšího poloměru obrysu, bez zlomu) a za šíjí rampa k vrchovině
  1,1 m na políčko (≈ 7 % – vozy do 10 %, náběh 6 políček). Hrdlo smyčky za šíjí (do poloviny
  šířky jádra smyčky od osy) nesahá výš než rampa, do stran a zpět k plošině strop stoupá 3,5 m na
  políčko – vrchovina za šíjí se sníží na rampu; přechod z jádra smyčky k hrdlu 10 políček podél
  osy a 4–14 políček za šíjí do stran. Dokud v pásu 8 políček od osy krajina sahá aspoň 6 m pod
  rampu, leží osa na rampě (zvedne nejvýš o 6 m, boky přes převýšení / 2,5 m políček); kde rampa
  skončí, hřbet klesá 3,5 m na políčko (šíje bez rampy až k dnu, jinak nejvýš o 6 m nad terén).
  Úrodnost snížení hrdla ani zvednutí hřebene nevidí (krajina před úpravou). Boky plošiny i šíje klesají smoothstepem až půl políčka před
  vodu (zaoblená hrana, strmý střed, suť dole); před šíjí svah nejvýš přes převýšení / 3,5 m
  políček (zalesněný svah – ve scéně s výškami ×3 pod skalní texturou), dál k vodě louka na dně
  údolí; na dvou úsecích obvodu (vlna) je svah až o 60 % kratší a nejstrmější místo nejvýš 12 m
  na políčko – skalní úsek; k šíji mez plynule mizí a boky šíje klesají až k ramenům řeky. Mírný
  svah na straně šíje (průměr do 4–8 m na políčko) úrodnost nepočítá, vidí ho jako dno smyčky.
  Skalní stěna masivu jen na strmém úseku (pás 75 m pod hranou, některých 15 m aspoň 0,6 m/m,
  převýšení aspoň 12 m), dlouhá 45–150 m s mezerou 30 m; stěny údolí pod plošinou odpadnou. Ve
  scéně čelo 3,5–10 m (podél stěny se mění, ve scéně ×3), místy dva stupně s římsou, kvádrovitě
  posunuté a rozpukané (lavice a bloky jinak světlé, svislé šmouhy, mech na římsách). Brod 3–16 políček podél toku od ohybu s ostrožnou (mimo
  velké ohyby), potok ústí nejvýš 14 políček od brodu a ne do jádra smyčky; kolem potoka rovina na
  původní výšce 10 políček od osy potoka, dál svah 4 m na políčko k vrchovině (úrodnost ho bere
  jako náběh průsmyku – krajina stoupá jako celek); na straně ostrožny drží vrchovinu osa ostrožny
  se šíjí do 11 políček, potok tam teče úzkým dnem 2 políčka a hladina od ústí proti proudu stoupá
  nejvýš 1,2 m na políčko (žádný vodopád u ústí). Kontrola typu: brod do 520 m a ústí potoka do
  560 m od středu ostrožny (Loket 720 m), stezka kostry vede brodem.

- **Změřeno 30. 11. 2026** (40 nezávislých vzorků, výřez brod, fáze 1 – krajina): průměrně 2,8
  pokusu (nejvýš 8), na první pokus 14 ze 40. Přijato 33× Loket a 7× Krumlov – Krumlov neprojde
  častěji (pásmo úrodných políček, rovina města se nevejde, ostrožna se nevejde), přestože los je
  napůl; posunout podíl losu nejde (seed 53 by s podílem Lokte 30 % neprošel ani na 16 pokusů).
  - **Loket** – plošina 13,1–16,4 ha (průměr 16,0), 30–47 m nad řekou (průměr 38), šíje (hřbet
    nejvýš 10 m pod plošinou) průměrně 110 m; údolí 49–86 m hluboké (průměr 66); skalní čela
    u ostrožny 0–3 (průměr 1,3), stěny na mapě 3–9 (průměr 5,9); brod 370–650 m od středu plošiny
    (průměr 460), ústí potoka 490–710 m (průměr 600); úrodných políček +5 % proti mapě z kostry bez
    prémie (−9 až +31 %), dobré louky u vsi −11 % (−23 až +14 %).
  - **Krumlov** – ostrožna 4,7 ha, 31–38 m nad řekou (průměr 35), šíje 110–140 m; rovina města
    9,0–13,0 ha (průměr 10,8), 5,3–6,9 m nad řekou (průměr 6,1), 330–600 m od ostrožny (průměr
    470); údolí 46–57 m hluboké; skalní čela u ostrožny 1–4, stěny na mapě 2–9 (průměr 4,6); brod
    170–340 m od ostrožny (průměr 260), ústí potoka 240–390 m (průměr 320); úrodných políček −5 %
    (−12 až +4 %), dobré louky u vsi −6 % (−20 až +4 %).

  Soutok a stezka brodem přes řeku na každé mapě, přes potok u Krumlova vždy, u Lokte ve 3 ze
  4 map. Vyrovnání ztráty úrodnosti (jako assety průsmyku) zatím ne – čeká na rozhodnutí.

- **Změřeno 1. 12. 2026** (masiv ostrožny, 40 nezávislých vzorků): průměrně 2,65 pokusu (Loket
  2,8, Krumlov 2,1; nejvýš 7), přijato 32× Loket a 8× Krumlov; plošina Lokte 12,3–17,7 ha (průměr
  16,7), Krumlova 4,7–5,2 ha (průměr 4,9); úrodných políček +7 % (Loket) a −6 % (Krumlov), dobré
  louky u vsi −10 % a −7 %. Skalní stěny masivu 1–5 na ostrožnu (Loket průměr 3,2, Krumlov 2,1,
  některé Krumlovy celé zalesněné), do 60 m od stěny 34 % (Loket) a 43 % (Krumlov) obvodu
  plošiny. Šíje: největší sklon do 3 políček od šíje průměrně 10° (Loket) a 15° (Krumlov), nejvýš
  31° – dřív 23° a 26° a vedle šíje stěna 14 m na políčko do nížiny jádra smyčky. Jiné ostrožny
  (beze změny, seedy 1–2): vyvýšenina nad brodem 3,5 m na políčko (13°), soutok 6–7 m (22–26°),
  (zrušená) přirozená pevnost 12–13 m na políčko (38–40°, ve scéně s výškami ×3 skála) – sráz
  u šíje měla jen ona.
- **Změřeno 1. 12. 2026 – hřbet za šíjí** (40 nezávislých vzorků): průměrně 2,65 pokusu jako
  předtím (Loket 2,8, Krumlov 2,2), přijato 31× Loket a 9× Krumlov; úrodných políček +11 % a −2 %,
  dobré louky u vsi −6 % a −6 %; skalní stěny masivu beze změny (3,2 a 2,2 na ostrožnu, čelo
  26 a 22 m). Hrdlo za šíjí (souš do konce rampy, aspoň 10 políček od řeky): největší skok výšky
  podél osy průměrně 4,9 m na políčko (Loket) a 5,1 (Krumlov), nejvýš 7,6 – předtím 11,1 a 10,0,
  nejvýš 19,7 (stěna přes celé hrdlo). Vůz po ose od středu plošiny na konec rampy projede u 37
  ze 40 map (Krumlov 9 z 9; u tří Loktů se k ose přiblíží rokle potoka nebo svah údolí víc, než
  hřeben smí zvednout), rampa dlouhá 0–64 políček (průměr Loket 13, Krumlov 23 – kde je za šíjí
  vrchovina hned níž, rampa chybí).
- **Česká údolí, ne kaňony** (Martin 2. 12. 2026: „Ještě to vylpši, česká údolí nebývají tak
  strmé kaňony“; dřív 1. 12.: „V Česku obvykle takhle hladké skalní stěny nejsou.“; návrh
  Clauda) – scéna kreslí výšky ×3, přímá stěna údolí 9–14 m na políčko (0,6–0,9 m/m) tak
  vypadala jako kaňon (9,4 % mapy nad mezí srázu). Teď jako Vltava, Sázava nebo Ohře u Lokte:
  - **Tvar** – svah údolí je esovka (vyduté úpatí, zaoblená hrana, průměr 2/3 nejprudšího
    místa): rovný úsek nejvýš 3,3 m na políčko (0,22 m/m, ve scéně ≈ 34°), vnější strana ohybu
    4,2 (0,28 m/m, ≈ 40°), vnitřní strana 2 s loukami u vody; nižší svah (k rovině vsi) je stejně
    prudký a kratší – ves leží na rovině až k hraně svahu, rovina vsi přejde do okolí nejvýš
    3,3 m na políčko (dřív prstenec až 6 m na políčko). Svah roviny potoka 3,3 (dřív 4), okolí
    roviny města Krumlova 3,5 (dřív 5) m na políčko.
  - **Skála jen v krátkých úsecích** – na vnější straně ohybů výchozy: vlna podél řeky (délka
    36 políček, fáze ze seedu), kde je vlna nad 0,6–0,9, je svah až 8 m na políčko (skála);
    skalní úseky masivu ostrožny jen nad vodou – pata skalního úseku nejvýš 6–12 políček od vody
    (ne skalní stěna z louky na dně údolí). Skalní stěny (vrstva překážek, scéna) v údolí jen na
    opravdu strmém pásu (30 m aspoň 0,8 m/m) – dřív mírný pás nad řekou dal řadu desek.
  - **Úrodnost** mírné svahy údolí (průměr do 4–8 m na políčko – jako mírný svah masivu k šíji)
    nevidí – krajina stoupá jako celek; strmé úseky dál jako hřbítek.
  - **Zůstává** – obrys plošiny, šíje a hřeben, výšky (30–50 m), Loket a Krumlov. U Lokte plošina
    vyplní jádro smyčky až k vodě (≈ 3 políčka), takže čela kolem plošiny zůstanou strmá – skála
    nad vodou; zalesnit je jde jen menší plošinou (otázka na Martina).
- **Změřeno 2. 12. 2026** (40 nezávislých vzorků, výřez brod; v závorce 20 vzorků před úpravou):
  nad mezí srázu Loket 1,4 % mapy (8,8 %), Krumlov 0,8 % (4,5 %), nad 0,30 m/m 4,6 % (17,9 %)
  a 2,2 % (13,8 %); na 4 seedech 1,35 % a 5,6 % (9,35 % a 19 %). Průměrně 2,65 pokusu (Loket
  2,64, Krumlov 2,67 – jako 1. 12.), na první pokus 14 ze 40, přijato 28× Loket a 12× Krumlov.
  Plošina Lokte 12,3–17,7 ha (průměr 16,5), Krumlova 4,7–5,3; výška 30–50 m. Úrodných políček
  +18 % (Loket) a +5 % (Krumlov) proti mapě z kostry bez prémie (+12 % a +1 %), dobré louky u vsi
  −1 % a +1 % (−6 % a −4 %). Vůz po ose na konec rampy 38 ze 40; skalní stěny masivu 3,3 (Loket)
  a 2,1 (Krumlov) na ostrožnu, některé Krumlovy jen se skalním srázem bez stěny; stěny údolí 0.
  Seed 11 – skok 15–21 m na políčko ≈ 350 m od plošiny zmizel (největší 11,8 m na skalním čele
  160 m od středu). Jedna mapa ze 40 (Loket, seed 52) má v hrdle za šíjí skok 14 m 460 m od
  plošiny – hrdlo mezi rameny je teď níž (mírné svahy údolí), hřbet ho přejde jen o 6 m.

### Soutok dvou toků (Martin 1. 12. 2026)

Martin 1. 12. 2026: „Hele představuju si to podobně jako soutok Berounky s Vltavou, Sázavy
s Vltavou nebo jako Nižbor - aby nad soutokem byla nějaká ostrožna, ale i dost krajiny na
hospodaření“. Na návrh Clauda níže: „zkusme to“. Typ je na kostře na místě „řeka“ (potok mapy
ústí do řeky kostry). Body jsou návrh Clauda, čísla doladí měření. Martin 1. 12. 2026 na otázku,
jestli přidat do kontroly typu, že se vozem od vsi na plošinu dostaneš: „Ano. Také by plošina
měla být různě velká - někdy se na ní vejde celé hradiště, jindy jen malý hrad. Ostatní svahy
mimo plošinu jsou optional“ – svahy kolem plošiny žádnou podmínku nemají.

- **Rovina u soutoku** – obě údolí se u soutoku rozšíří do roviny s loukami ≈ 300–500 m široké
  (Berounka u Lahovic, Nižbor), proti proudu se zúží na ≈ 100–200 m.
- **Ostrožna nad soutokem** – plošina 30–80 m nad řekou (Martin 29. 11. 2026), postavená jako
  masiv Skalního meandru: zalesněné boky, skála jen kde řeka podemílá, šíje hřbetem pozvolna do
  vrchoviny bez srázu (po šíji projede vůz).
- **Plošina různě velká** (Martin 1. 12. 2026, čísla návrh Clauda) – plocha ze seedu rovnoměrně
  mezi ≈ 1 ha (malý hrad, ≈ 130 × 100 m) a ≈ 12 ha (celé hradiště s předhradím, ≈ 440 × 350 m;
  Loket má 13–17 ha), malé i velké zhruba stejně často. Kontrola typu: plošina aspoň 80 % plochy
  podle losu.
- **Cesta vozem od vsi na plošinu** (Martin 1. 12. 2026: „Ano.“) – kontrola typu: od místa vsi
  vede na plošinu cesta se sklonem nejvýš 10 % (jako vozová síť vsi – kusy osy po 7,5 m), přes
  vodu jen brodem (mělčinou řeky nebo přítoku). Ves leží zpravidla na druhém břehu přítoku –
  cesta přebrodí přítok a vystoupá oklikou po vrchovině a šíji.
- **Kde stojí** – jen v klínu mezi řekou a přítokem. Martin 1. 12. 2026: „Ostrožna na protější
  straně jako závist vypadá divně, to odstraníme. Měla by to být ostrožna rámovaná z jedné strany
  tokem řeky a z druhé strany tokem jejího přítoku“ – protější břeh (Závist nad Berounkou,
  dřívější návrh Clauda) neplatí.
- **Vrchovina** nad údolími je mírně zvlněná (pole i nahoře – plošina Závisti), svahy údolí
  zalesněné, bez skalních stěn.
- **Přítok** – menší řeka, širší než obyčejný potok mapy (řádově polovina šířky řeky u ústí).
- **Úrodnost** – dobrých políček aspoň jako průměrná mapa ze stejného místa (rovina u soutoku
  vyrovná ostrožnu a svahy).

- **Tvar** (návrh Clauda, 1. 12. 2026): vrchovina 0–12 m nad plošinou ostrožny (terén mapy
  zůstane zvlněný), dno údolí od vody u soutoku 10–17 políček na každé straně, proti proudu 3–6,
  přechod 180–450 m od ústí; svah údolí esovka, nejprudší 5 m na políčko (≈ 18°, průměr 2/3).
  Rovina u soutoku klesne k hladině + 1,5 m. Ves leží v rovině na dně údolí (300 m kolem vsi bez
  zdvihu). Ostrožna – plošina ≈ 5 ha s nepravidelným obrysem, boky a šíje jako masiv Skalního
  meandru; osa natočená až o 30° od osy klínu, napřed tak, aby za šíjí byla vrchovina (ne údolí ani
  rovina vsi). Přítok – šířka u ústí aspoň 0,6 šířky řeky. Úrodnost vidí svahy údolí jako
  stoupnutí krajiny (jako svah k vrchovině u Skalního meandru) a plošinu jako pole.
- **Tvar – kolo 2** (návrh Clauda, 1. 12. 2026 – po prvním kole měl bok ostrožny nad řekou
  souvislé skalní čelo a svahy údolí tmavé skalní plochy): plošina je od vody aspoň 1,2 políčka
  - výška / 3,5 m (bok k vodě průměrně nejvýš 3,5 m na políčko jako zalesněný bok masivu,
    nejprudší ≈ 5 m; skála jen na skalních čelech masivu) – 30 m vysoká ≈ 150 m od vody, 80 m
    ≈ 360 m. Plošina se hledá po celém klínu (nejblíž soutoku, i blíž jednomu z toků), když se do
    klínu nevejde, zkusí se o 10 m nižší (nejníž 30 m). Svah údolí nejprudší 3,5 m na políčko
    (≈ 13°, ve scéně ≈ 35° – bez boční textury srázu). Rovina u soutoku plně do 360 m od ústí,
    zúží se do 690 m; k hladině klesne i pata svahu (do 2 políček před okrajem dna plně, do 20 za
    ním plynule) – okraj roviny pozvolný, ne terasa.
- **Tvar – kolo 3** (návrh Clauda, 1. 12. 2026): plocha plošiny ze seedu 1–12 ha, elipsa v poměru
  stran 1,27 (obrys dál nepravidelný ± 15 %); když se do klínu nevejde ani nejníž (30 m), zkusí se
  menší – o čtvrtinu plochy, nejméně 1 ha (velká plošina se vejde jen do širokého klínu).
  Kontrola typu: změřená plošina aspoň 80 % plochy podle losu (případně zmenšené) a cesta vozem –
  nejkratší cesta po krocích na políčko vzdálené dvě políčka (16 směrů), každý krok změřený jako
  osa ve vozové síti vsi (`axisCartCheck` – výšky v bodech mřížky pěšin po 3,75 m, kusy 7,5 m se
  sklonem nejvýš 10 %, voda jen tam, kde osa toku je mělčina). Kroky po dvou políčkách bez kusů
  by schovaly schod – cesta pak měla po jednotlivých políčkách až 20–50 %.
- **Změřeno 1. 12. 2026** (40 nezávislých vzorků na výřezu rovně, 20 na ohybu; v závorce dnešní
  ostrožna před změnou): průměrně 3,4 pokusu na rovně (2,6), 1,5 na ohybu (1,5), na první pokus
  11 ze 40 (15); rovina u soutoku (souš nejvýš 4 m nad řekou napříč řekou) průměrně 320 m
  (270 m), 400 m proti proudu 220 m (115 m) – měřeno i s mírným spodkem svahu; přítok u ústí
  22 m při řece 36 m (15 m); plošina 4,9–5,7 ha, 30–80 m nad řekou; největší skok výšky u šíje
  2,4 m na políčko (4,9), vůz po ose od středu plošiny na konec rampy projede u 36 ze 40 map
  (rovně) a 20 z 20 (ohyb), rampa průměrně 160 m. Úrodných políček −10 % proti mapě bez prémie
  (−5 %), dobré louky u vsi −7 % (−5 %) – cíl „aspoň jako průměrná mapa“ zatím nesplněn (masiv
  ostrožny zabere úrodný klín u soutoku, širší přítok ≈ 2 %).
- **Změřeno – kolo 2, 1. 12. 2026** (stejné vzorky; v závorce kolo 1): průměrně 1,9 pokusu na
  rovně (3,4), 1,45 na ohybu (1,5), na první pokus 22 ze 40 (11) – zbylé pokusy padají hlavně
  tam, kde v jednom klínu leží ves a druhý je u okraje mapy úzký. Plošina od vody průměrně
  200–220 m (80 m), 4,1–6,3 ha, výška průměrně 43 m na rovně a 50 m na ohybu (52 m – nižší plošina,
  když se vysoká nevejde), střed 350–630 m od soutoku. Skalní čela masivu 1,1 na ostrožnu
  dohromady ≈ 120 m (2,1 – 226 m, z toho souvislé čelo nad řekou), políček boku strmějších než
  6,4 m na políčko (ve scéně skála) 6 % (12 %); svahů údolí nad 3,7 m na políčko 18 % (36 %), nad
  5 m 4 % (14 %). Rovina u soutoku 465 m (320 m), 400 m proti proudu 450 m (220 m) – zúží se až
  dál. Vůz po šíji projede všude, po celém hřbetu 39 ze 40 (rovně) a 20 z 20 (ohyb). Úrodných
  políček +1 % na rovně a +2 % na ohybu proti mapě bez prémie (−10 %), dobré louky u vsi +7 %
  a +3 % (−7 %) – cíl „aspoň jako průměrná mapa“ splněn v průměru (jednotlivé mapy −17 % až
  +17 %). Šedé plochy na loukách na svazích ve scéně jsou kamenitá půda (`ROCKY_SLOPE` od
  1,5 m na políčko), ne skalní stěna – pod lesem je nevidět.

- **Změřeno – kolo 3, 1. 12. 2026** (stejné vzorky; v závorce kolo 2): průměrně 1,75 pokusu na
  rovně (1,93), 1,45 na ohybu (1,45), na první pokus 28 ze 40 (22) a 16 z 20 (16); samotná
  kontrola cesty vozem s plošinou ≈ 5 ha přidala 0,2 pokusu na rovně, menší plošina, když se
  velká nevejde, je zase ubrala. Plošina 1,5–12,7 ha na rovně (medián 5,6) a 1,3–13,5 ha na ohybu
  (medián 6,6) – změřená bývá o ≈ 15 % větší než podle losu (okraj do 1 m pod plošinou); po 2 ha
  (0–2, 2–4, … 12–14) 5, 14, 14, 5, 13, 7 a 2 ze 60. Výška průměrně 41 m na rovně a 49 m na ohybu.
  Cesta vozem od vsi na plošinu průměrně 1,2 km na rovně (0,5–2,2 km) a 1,5 km na ohybu
  (0,8–3,0 km), vzdušně 630 a 670 m; kontrola osy vozové sítě vsi po ní projede u všech 60 map.
  Úrodných políček +2 % na rovně a +1 % na ohybu proti mapě bez prémie (+1 % a +2 %), dobré louky
  u vsi +8 % a +3 % (+7 % a +3 %). Skalní čela a odstup plošiny od vody jako v kole 2.
- **Tvar – kolo 4, bez schodu** (Martin 1. 12. 2026 – seed 58, výřez rovně, plošina 1,5 ha: v lese
  u okraje mapy svislý schod 30–45 m na jediném políčku, ≈ 200 m dlouhý – „pokud je tam takovýhle
  sráz, měly by tam být skály“; řešení návrh Clauda): masiv měl bok čela ostrožny omezený
  (převýšení / 3,5 m na políčko) a bok strany šíje bez meze až k vodě, přechod v pásu ≈ 0,4
  poloosy podél osy – u Skalního meandru je strana šíje jádro smyčky u vody, na soutoku sahá přes
  celý klín daleko od vody, takže pás rozřízl krajinu přímkou kolmo na osu (schody 20–45 m až
  35 políček do strany). Nově se oba boky mísí po úhlu kolem středu plošiny (od 120° do 37° od
  osy šíje). Dvě menší místa téhož druhu: jádro klínu přecházelo do zdvihu údolí (60–80 m) na 10
  políčkách – prstenec ≈ 10 m na políčko, nově pozvolna jako svah údolí; rovina u soutoku brala
  hladinu nejbližšího toku, kde se mění řeka a přítok, měla schod ≈ 9 m, nově hladiny vážené
  vzdáleností. Skalní čela masivu zůstávají.
- **Změřeno – kolo 4, 1. 12. 2026** (stejné vzorky; v závorce kolo 3): největší skok výšky mezi
  sousedními políčky souše mimo skalní stěny a pás skalního čela masivu u plošiny (1,5 × výška /
  12 m + 1 políčko) – před opravou až 22–44 m (seed 58), nově medián 7,1 m na rovně a 7,4 m na
  ohybu, nejvýš 11,2 a 11,5 m (5 z 80 map nad 9 m – vždy pata skalního čela 9–10 políček od
  plošiny); 9 m mezi sousedy dává i vrchovina sama. Průměrně 1,7 pokusu na rovně (1,75), 1,45 na
  ohybu (1,45), na první pokus 29 ze 40 (28) a 16 z 20 (16); plošina průměrně 6,0 a 6,55 ha (6,0
  a 6,65), výška 40 a 49 m; cesta vozem průměrně 1,0 km na rovně a 1,4 km na ohybu, kontrola osy
  vozové sítě projede u všech 60 map. Úrodných políček +2 % na rovně a 0 % na ohybu (+2 % a +1 %),
  dobré louky u vsi +7 % a +2 % (+8 % a +3 %). Skalní meandr (výřez brod, 20 seedů, beze změny)
  takovou přímku nemá – strana šíje tam končí u vody; skoky nad 9 m (nejvýš 15–21 m, 150–860 párů
  na mapu) leží hlavně na stěnách zaklesnutého údolí u vody (do 4 políček 140–520 párů, 4–8
  políček 10–350), dál od vody u podoby Loket 40–90 párů ≈ 11–12 m (strmé svahy údolí) a u seedu
  11 jedno místo 15–21 m 23 políček od plošiny.
- **Česká údolí, ne kaňony** (Martin 2. 12. 2026: „Ještě to vylpši, česká údolí nebývají tak
  strmé kaňony“; návrh Clauda) – svah údolí s nejprudším místem 3 m na políčko (0,2 m/m, dřív
  3,5 – se zvlněnou vrchovinou místy nad 0,3 m/m); skalní úseky čela masivu jen nad vodou (pata
  nejvýš 6–12 políček od vody, jako Skalní meandr) – ostrožna je zalesněná, u vody krátký skalní
  výchoz, žádný prstenec. Sráz u malé plošiny (seed 58) je teď zalesněný svah.
- **Změřeno 2. 12. 2026** (40 nezávislých vzorků na výřezu rovně; v závorce 20 vzorků před
  úpravou): nad mezí srázu 0,11 % mapy (0,39 %), nad 0,30 m/m 2,7 % (4,0 %); na 4 seedech 0,08 %
  a 2,4 % (0,28 % a 3,9 %). Prvních 20 vzorků 1,55 pokusu (1,50), všech 40 průměrně 1,73
  (nejvýš 7), na první pokus 28 ze 40; plošina 1,6–12,8 ha, 30–70 m nad řekou; vůz od vsi na
  plošinu na každé mapě; úrodných políček +1 % a dobré louky u vsi +7 % proti mapě bez prémie
  (+2 % a +6 %).

### Horský průsmyk – údolí bez kaňonu (Martin 2. 12. 2026)

- **Česká údolí, ne kaňony** (Martin 2. 12. 2026: „Ještě to vylpši, česká údolí nebývají tak
  strmé kaňony“; 30. 11. 2026: „V česku nebývají z roviny strmě vystupující pohoří, spíš se to
  všechno postupně zvedá od menších kopců až po největší hory“) – průlom je údolí potoka se
  zalesněnými svahy jako Vlára nebo Všerubský průsmyk, ne soutěska. Strmost (nad 0,30 m/m 12 %
  mapy, nad mezí srázu 1,9 %) dávalo hlavně: čelo ostrožny 10 m na políčko (0,67 m/m) dokola –
  skalní prstenec; stěny údolí 0,3 m/m hned od dna; svahy masivů ≈ 0,26 m/m se zvlněním a bočními
  údolíčky; okraje předhůří u tůní, pramenišť a v rozích (pahorky do 50 m ukončené na 4–10
  políčkách – místy přes 0,5 m/m); svahy k loukám vsi 0,3 m/m; kolmý zářez za plošinou, která
  stála na úpatí masivu.
- **Tvar** (návrh Clauda): údolí širší a mírnější – dno 10 políček u okraje a 18 dál (dřív 8
  a 14), stěny 0,24 m/m s vydutým úpatím; masivy 75–115 m nad průlomem (dřív 90–140) se svahem
  ≈ 0,19 m/m (menší zaoblení hřbetu a úpatí), mělčí a širší boční údolíčka; předhůří 10–45 m
  (dřív 50) a oblejší, na mezích končí svahem nejvýš 0,2 m/m; svahy k loukám vsi 0,22 m/m.
  Ostrožna: oblé zalesněné boky 4 m na políčko (0,27 m/m) s oblou hranou plošiny, jen na čele
  k potoku (± 37° od směru k nejbližšímu bodu potoka) nahoře krátká skála 8–15 m, pod ní zase
  zalesněný svah; vyšší terén kolem plošiny se sníží na stejný svah (plošina zahloubená do svahu
  bez kolmé stěny); boky nesmí zvednout dno údolí ani terén u tůní (místo pevné mezery od vody);
  napřed se hledá místo na vyšším terénu (pod středem plošiny ¾ její výšky – méně úrodné půdy pod
  boky). Výška plošiny 30–60 m beze změny, jen kvůli delším bokům vychází častěji nižší (≈ 30–38 m).
- **Pěšiny a pochod:** průsmyk na neprůchodné stěny nespoléhá – kontrola typu chce masivy u okraje
  (aspoň 60 m nad průlomem) a stezku průlomem, pěšiny a vojsko měří jen sklon (`STEEP_SLOPE`).
  Neprůchodný sráz zbyl jen na čele ostrožny a ve stěně lomu (0,2 % mapy, dřív 1,9 %), přes
  zalesněné masivy se tedy projít dá jako dřív mimo skalní úseky; dno údolí se stezkou zůstává
  nejsnazší cesta.
- **Změřeno 2. 12. 2026** (v závorce před úpravou): nad mezí srázu 0,20 % mapy (1,98 %), nad
  0,30 m/m 2,3 % (12,6 %), nad 0,25 m/m 10,6 % (17,6 %) – výřez stezka, 12 seedů; průchod 1
  0,22 % (1,64 %) a 3,3 % (11,9 %). 40 nezávislých vzorků: na kostře na první pokus 23 (22),
  průměrně 1,73 pokusu (1,90); průchod 1 16 (18), 1,95 (2,30). Ze 110 pokusů projde pásmem
  na kostře 54 (52), průchod 1 55 (53); úrodných políček pokusu průměrně +1,9 % (2 654 proti
  2 605, průchod 1 2 674 proti 2 624). Plošina 5,1–5,3 ha (4,7–4,9), masivy 79–113 m nad průlomem
  (průchod 1 dřív 100–136), střed plošiny od osy potoka medián 26 políček (24).

### Horské assety průsmyku (návrh Clauda, 30. 11. 2026)

Martin 30. 11. 2026: tvar krajiny je prémie, assety jen dorovnávají nevýhody – průsmyk má horský
terén a méně úrodné půdy, dorovnají ho horské assety: brtě, hojná zvěř a nerosty („Dal bych
kombinaci všech tří“ – železná ruda, stavební kámen i zlato).

- **Ztráta** (měření 30. 11. 2026, 40 map proti průměrné krajině stejného pokusu, s předhůřím):
  o 11–16 % méně úrodných políček na mapě (medián – bez kostry −11,5 %, na kostře −15,8 %), asi
  10–14 ha, všechno na kopcích předhůří a masivech. U vsi (600 m) je luk stejně a dobrých luk víc –
  ztráta se projeví, až ves vyroste a obdělává celou mapu.
- **Assety** – na kopcích předhůří a na masivech na straně vsi, mimo údolí se stezkou, ostrožnu
  a louky vsi:
  - **brtě** – jako typ Brtě (16 brtí do 900 m od vsi) v lesích kopců,
  - **železná ruda** – bohaté rudiště jako typ Železná ruda, ale horní ruda: výchoz na svahu kopce
    blíž vsi; kovář tam chodí kopat,
  - **stavební kámen** – lom ve svahu kopce jako typ Stavební kámen,
  - **zlato** – malé ložisko (třetina výchozů typu Hluboká ložiska zlata) na paseče na svahu
    masivu – zlato má velkou pozdní hodnotu, proto malé,
  - **hojná zvěř** – honitba v lesích masivů jako typ Hojná zvěř (bez podmínky mokřadu); 60 ha
    lesa se na kopce na straně vsi nevejde (měření 30. 11. 2026: 13–47 ha), proto je honitbou
    největší les za 600 m od vsi, který sahá na kopce na kterékoli straně potoka (návrh Clauda);
    účinek hned jako u typu Hojná zvěř (wildlife.md – Honitba).
  - Brtě jsou v lesích kopců na obou stranách potoka, i blíž než 600 m (aspoň 5 m nad vsí); lom
    a zlato leží za potokem, jen když na straně vsi není místo (návrh Clauda, 30. 11. 2026 –
    jinak by průsmyk na kostře prošel méně často).
- **Velikost:** brtě, ruda, kámen a honitba fungují hned a ztracenou půdu (až ji ves bude
  potřebovat) zhruba vyrovnají; zlato přidá hodnotu s pozdějšími mechanikami. Ověří kalibrace vsi
  (jen na pokyn).
- **Náhodná směs assetů** (Martin 30. 11. 2026: „Spíš by se to mělo nějak náhodně nakombinovat – ne
  na každé mapě se sedlem musí být hlubinné zlato nebo zlatonosný potok. Jde o to, aby jednotlivé
  krajiny byly vyrovnané.“) – každá mapa průsmyku dostane losem jinou směs horských assetů
  (i zlatonosný potok), součet stejný; velikosti zatím otevřené.
- **Vyrovnání s nivou karavanami** (Martin 30. 11. 2026: „Průsmykem bude chodit víc karavan než přes
  brody v nivě – tím by se to mělo vyrovnat. Brodů je v česku spousta, důležitých historických
  průsmyků jen pár“) – niva má navíc černozem (odhad Clauda 30. 11. 2026: na celé mapě ≈ +40 ha
  dobré půdy, ≈ 4 500 kg obilí ročně), průsmyk místo ní víc karavan. Kolik
  a co karavany vsi přinesou, je otevřené (dnes 4 průjezdy ročně vykoupí víc medu, vosku a kožešin,
  než ves v průsmyku má – markets.md, Cizí kupci). Vyrovnat to může mýto za průjezd karavany –
  navrhneme ho hned po dořešení krajin (Martin 30. 11. 2026: „Návrh mýta uděláme hned po dořešení
  krajin“).
- **Průsmyk jako brána do světa** (Martin 4. 12. 2026: „ale prémiová krajina průsmyk je přesně
  o tomhle. Proto byla navržena“): svět je zatím ohraničený a průsmyk stojí i na hranici všude, kde
  stezka kostry hranici přechází – ≈ 30 bran, kudy do světa vjíždějí a odkud vyjíždějí dálkové
  karavany z cizích zemí (Martin 4. 12. 2026: „Ano“; [kostra světa](world-skeleton.md) – Hranice
  světa, [obchod](markets.md) – Dálkové karavany). Hráč se tam smí usadit jako na jiném průsmyku;
  průsmyky uvnitř světa (stezka s dlouhou objížďkou) se zrušily (Martin 4. 12. 2026: „No ale průsmyky mají být jenom na hranici“; od 4. 12. 2026 průsmyk jen na hranici, ≈ 30 bran). Krajina je stejná, liší se jen
  obchod (Kalibrace – Dálkové karavany).
- **Účinky podle mapy, ne podle typu:** ves čte assety podle prvků, které na mapě jsou (rudiště,
  brtě, lom, zlato, honitba, lužní les a doubravy říční nivy) – stejné pravidlo pak platí pro každý typ, který assety dorovnává.

## Kalibrace

Martin: „musí to být zkalibrované tak, aby všichni měli stejnou výhodu“ – „Ať se dřívější výhoda
počítá víc“.

**Prémiové jsou jen čtyři typy** (Martin 2. 12. 2026: „Považujme za prémiové ty 4 typy. Teď jen
musíme navrhnout kalibraci - aby při generování každá z těch map dostala takové množství assetů,
aby si ty mapy byly rovnocenné“): horský průsmyk, říční niva, Skalní meandr a soutok dvou toků –
tvar krajiny je prémie, assety jen dorovnávají nevýhody (Martin 30. 11. 2026). Dřívější typy
z tabulky Zásoba assetů jsou **zásoba assetů**, ze které generátor mapy dorovnává, jako dnes horské
assety průsmyku (návrh Clauda): **brtě, honitba, zlatonosný potok, hluboké zlato, lom, železná ruda
a keramická hlína**. Do zásoby nepatří:

- posvátné místo a teplé jižní svahy (Martin 2. 12. 2026: „Vynech posvátní místo - to vůbec
  nebudeme řešit - teplé jižní svahy - až příjde víno, bude mít na jižním svahu dvojnásobný výnos
  než jinde. Jižní svah však není asset - vytvoří se na mapě "náhodně"“) – **víno (později): na
  jižním svahu dvojnásobný výnos – jižní svahy vznikají na mapě samy, nejsou asset**,
- lužní les a doubravy (Martin 2. 12. 2026: „lužní les vynech - ten je jenom na nivě“) – patří
  k tvaru nivy jako černozem: niva je má vždy, jiný typ nikdy,
- černozem (níž – patří k tvaru mapy),
- vyvýšenina nad brodem a posvátná hora – tvary krajiny, ne assety (návrh Clauda; brod kostry
  dostávají niva a Skalní meandr).

- **Hodnota mapy** (návrh Clauda) se spočítá při generování z přijaté krajiny, pro každou mapu
  zvlášť, v kg obilí za rok (jako hodnoty zboží – trade.md, `TRADE_GOOD_VALUES`), s vahou času
  (níž). Započte se:
  - úrodná půda **za celou mapu** (Martin 2. 12. 2026: „úrodná půda v dosahu vsi - ne, musí se
    počítat úrodná půda za celou mapu“),
  - louky (seno pro dobytek), les (dřevo, zvěř), voda (ryby),
  - obrana plošiny (níž),
  - obchod – karavany a mýto (Martin 30. 11. 2026: „Průsmykem bude chodit víc karavan než přes
    brody v nivě – tím by se to mělo vyrovnat“); číslo doplní návrh mýta,
  - každý asset.
- **Obrana plošiny** (Martin 2. 12. 2026 na otázku, jestli mapa s malou plošinou má dostat víc
  assetů: „Ano, mapa s malou plošinou má dostat víc assetů“): měří se, jak krátkou hradbou se
  plošina uzavře. Přírodní hradbou je neprůchodný svah (landscape.md – Sráz je skála, mez
  neprůchodného svahu; Martin 2. 12. 2026: „Pěšina by na takovém svahu neměla jít postavit. Takže
  ani vesničané ne“) a řeka bez brodu (Martin 2. 12. 2026: „Samozřejmě. Sám jsi řekl, že vojsko
  přes řeku neprojde“); brod se uzavírá hradbou. Hodnota = ušetřená hradba proti hradbě kolem celé
  plošiny (stavba i údržba podle cen opevnění – fortifications.md), převedená na kg obilí za rok
  (návrh Clauda). Hradba smí končit na neprůchodném svahu nebo u řeky (Martin 2. 12. 2026:
  „Ano, samozřejmě“ – fortifications.md, Opevnění opřené o terén).
- **Cíl** je stejný pro všechny mapy čtyř typů – **úroveň nivy** (Martin 2. 12. 2026 na otázku,
  jestli dorovnávat na nejbohatší mapy, nebo níž: „Ideálně na nivu“) – změřeno ~~25 700~~ 24 700 kg obilí
  ročně (medián nivy bez assetů, Dorovnání assety níž). Mapa pod cílem dostane losem směs assetů, dokud rozdíl
  nedorovná – každá mapa jinou (Martin 30. 11. 2026: „Spíš by se to mělo nějak náhodně
  nakombinovat – ne na každé mapě se sedlem musí být hlubinné zlato nebo zlatonosný potok. Jde
  o to, aby jednotlivé krajiny byly vyrovnané.“). Mapě nad cílem se nic nebere. Zlata střídmě
  (zlato se na trhu mění za mince – víc zlata, vyšší ceny): nejvýš 30 % rozdílu (návrh Clauda,
  Dorovnání assety); většinu rozdílu dorovnají ostatní assety a mýto (obchod je část hodnoty).
- **Odříznutý nováček** (newcomers.md – Odříznutá krajina; Martin 2. 12. 2026 na návrh „průměrná
  mapa, kterou generátor dorovná assety na úroveň nivy (stejně jako prémiové mapy)“: „Ok, v tom
  případě to udělejme jak říkáš, použijme průměrnou mapu dorovnanou assety“): jeho krajina vzniká
  dřív, než se ví, kam ve světě přijde, takže nemá řeku ani stezku z kostry – je to průměrná mapa
  dorovnaná assety na stejný cíl, se stejnou zásobou, stropem zlata a pravidly míst. **Navíc mezi
  jeho assety patří úrodná černozem** (Martin 2. 12. 2026: „Jinak v tomto případě mezi assety
  patří i úrodná černozem“) – jen u něj; čtyřem prémiovým typům černozem patří k tvaru a do
  zásoby nepatří. Umístění do světa krajinu nemění; vsi synů jsou průměrné mapy bez assetů.
- **Stezka jako asset** (Martin 2. 12. 2026: „Nejméně by mělo být průsmyku. Skalního meandru by
  mělo být víceméně stejně jako soutoku“ – a na otázku „Můžou niva a meandr stát i na řece bez
  obchodní stezky?“: „Ano, dejme u nich stezku jako jeden z assetů“): niva a Skalní meandr stojí
  na brodu (stezka kostry přes řeku) i na řece bez stezky (world-skeleton.md – Hustota a stejné
  podmínky). Brod k druhému břehu zůstane vždy – vesničanům (kontrola typu: ze vsi pěšky na druhý
  břeh a na plošinu přes šíji); na řece bez stezky jím jen nevede obchodní stezka. **Obchodní
  stezka** je u nich asset z kostry: generátor ji nepokládá ani nelosuje, mapa na brodu ji má
  (velikost = objížďka úseku stezky v mapách, hodnota = obchod mapy – mýto nejvýš cena objížďky),
  mapa na řece bez stezky ne – chybějící obchod dorovná generátor jinými assety. Hráč ji vidí
  v panelu prvku jako ostatní assety (stezka na mapě, ikona kupců – vlastní ikona stezky zatím
  není). Průsmyk má stezku jako tvar typu (jen na stezce), soutok stezku nemá.
- **Asset sedí ke krajině** (návrh Clauda): ruda, zlato a lom na kopcích a ve skalách, zlatonosný
  potok na potoce, hlína u vody, brtě a honitba v lese – na průsmyku na jeho kopcích (Horské
  assety průsmyku), jinde podle pravidla dřívějšího typu. Krajina nese **seznam svých assetů
  s velikostí** (počet brtí, podíl ložiska zlata, nejvýš náplavů…). Asset, který se na mapu
  nevejde, se nepoloží (generátor pokus spočítá znovu bez něj) a nelosuje se.
- **Prozatímní assety do kalibrace** (návrh Clauda, 2. 12. 2026 – ať se chování nezmění): průsmyk
  své horské assety (rudiště, lom, malé ložisko zlata, honitba, brtě), niva, Skalní meandr a soutok
  žádné. Kalibrace (T2b) je nahradí losovanou směsí podle hodnoty mapy.
- **Černozem** (Martin 2. 12. 2026: „Průsmyk by podle mě černozem vůbec mít neměl. Niva by napak
  měla stát celá na černozemi. U sklaního meandru a soutoku může být trocha černozemě v nějakých
  plošších částech“): průsmyk žádnou, niva celá, Skalní meandr a soutok trochu v plošších
  částech – patří k tvaru mapy, ne k losovaným assetům. Návrh Clauda: +15 bodů přirozené úrodnosti
  jako dřívější Velmi úrodná krajina – niva na celé souši, Skalní meandr a soutok na plochých
  místech (sklon nejvýš 5 % – rovina u vody a ploché části vrchoviny) mimo plošinu ostrožny.
  Pásmo srovnatelnosti černozem nebrzdí: celé pásmo se měří na průměrné mapě pokusu, prémiová mapa
  jen dolními mezemi (Generátor).
- **Kalendář světa** (Martin, 20. 10. 2026: „Kalendář světa“): pozdější mechaniky (hornictví,
  lodě…) přicházejí ve světě v určitém herním roce pro všechny – např. hornictví od roku 1100
  (Martin 4. 12. 2026: „Hlubinné zlato dej od roku 1100“; dřív kolem roku 1000). Od 4. 12. 2026
  je „určitý rok“ prostřední rok vzniku novinky, která se šíří po mapách (Martin: „Udělej šíření
  po mapách“ – [novinky](discoveries.md)): kalibrace počítá hlubinné zlato a lom (roštová
  hradba) od roku, kdy novinku pozná mapa sídla (výřez sídla nese roky – návrh Clauda); krajina bez místa ve světě
  s prostředními roky.
  Vinice ([víno](wine.md)) přichází tímtéž způsobem kolem roku 850 a jižní svahy kalibraci nemění (nejsou asset).
  Hodnota se počítá od dne, kdy hráč začíná, do konce světa (1. 1. 1500). Hráč, který začne
  pozdě, má k pozdním výhodám blíž – hra mu velikost prvků krajiny (naleziště, ložiska…) při
  generování přizpůsobí, aby váhovaný součet od jeho startu vyšel stejně jako u ostatních
  (návrh Clauda).
- **Váha času:** hodnota roku _t_ (od startu hráče) se násobí _e_^(−*t*/τ). Návrh Clauda:
  τ = 200 let – výhoda za 500 let váží asi 8 % výhody hned, takže hluboká ložiska musí dát zhruba
  dvanáctkrát víc než stejně velká výhoda hned. τ se ladí.
- ~~**Cíl** (návrh Clauda – Martin: „Na tom zas tolik nezáleží“): váhovaný součet hodnoty za hru je
  u všech typů stejný a zhruba odpovídá tomu, kolik NPC získá ideálním hraním – na začátek
  +15 % práce vsi prvních sto let; upraví se, až bude NPC.~~ (nahrazeno 2. 12. 2026 – cíl je
  hodnota nejlepších map čtyř prémiových typů, výš)
- **Assety s dnešní mechanikou** (železná ruda, hlína, brtě, honitba, zlatonosný potok, lom;
  černozem a lužní les patří k tvaru mapy): hodnota se spočte z pravidel vsi **od roku, kdy je hra
  opravdu využívá** (Dorovnání assety – Od kdy hra asset využívá) a **ověří** kalibrací vsi
  (`measure-village.ts` – stovky vsí proti průměrné krajině, jen na pokyn).
- **Assety bez mechaniky** (hluboké zlato – hornictví): hodnota se teď jen **naplánuje** –
  křivka „kolik za kolik let“ (např. rýžování od roku 1 málo, hornictví od 600. roku hodně)
  a velikost naleziště v krajině. Až mechanika přijde, nastaví se tak, aby křivku splnila,
  a ověří se kalibrací.
- Tabulka assetů s hodnotou a výsledkem kalibrace vsi bude v tomto dokumentu (doplní se při
  kalibraci – krok 4 postupu).

### Změřeno 2. 12. 2026 – hodnota map (návrh Clauda)

`npx tsx packages/game/scripts/measure-premium-value.ts 40` (docs/code/landscape.md) – 40 map na
typ na skutečných místech kostry světa (seed světa 500 001; průsmyk na stezce, niva a Skalní
meandr na brodu, soutok na řece – každý výřez jiný; 4 výřezy nivy a 6 meandru pásmem
neprošly a hra je tam nedá), průměrná mapa = suchá mapa NPC (seedy 1–40). Kg obilí za rok,
**medián (10.–90. percentil)**; mýto se teď jen odhaduje (Mýto a cesty karavan – markets.md),
hradba přes šíji také.

| Složka                           | Průsmyk                | Niva                   | Skalní meandr          | Soutok                 | Průměrná               |
| -------------------------------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- | ---------------------- |
| úrodná půda                      | 9 167 (8 717–9 743)    | 10 697 (10 043–11 762) | 8 987 (8 466–9 954)    | 9 701 (9 120–10 487)   | 9 358 (8 910–10 340)   |
| – z toho pole ha, úrodnost       | 133 ha, 33             | 119 ha, 52             | 121 ha, 38             | 126 ha, 41             | 130 ha, 36             |
| louky (mokré, seno)              | 114 (50–206)           | 92 (36–201)            | 0                      | 0                      | 61 (20–128)            |
| les (dřevo + lov)                | 8 571 (8 529–8 627)    | 8 582 (8 537–8 620)    | 8 623 (8 568–8 668)    | 8 586 (8 536–8 632)    | 8 596 (8 541–8 645)    |
| voda (ryby)                      | 817 (729–908)          | 2 315 (1 847–2 922)    | 2 108 (1 589–2 479)    | 1 932 (1 343–2 530)    | 878 (808–999)          |
| obrana plošiny                   | 139 (100–192)          | 172 (49–268)           | 648 (352–834)          | 275 (168–354)          | 0                      |
| obchod, 4 karavany ročně         | 1 456 (1 266–5 949)    | 1 827 (1 134–6 047)    | 1 575 (1 134–6 047)    | 0                      | 0                      |
| **celkem**                       | 20 556 (19 858–24 281) | 24 123 (22 831–27 664) | 22 373 (20 941–26 148) | 20 325 (19 790–21 345) | 18 856 (18 492–19 831) |
| hradba kolem plošiny / s terénem | 908 / 672 m            | 973 / 699 m            | 1 582 / 338 m          | 1 109 / 592 m          | –                      |
| assety dnes (navíc)              | 1 341 (brtě, honitba)  | 572 (lužní les)        | 0                      | 0                      | 0                      |

**Převody** (návrh Clauda, konstanty skriptu s odkazy na pravidla):

- **Úrodná půda:** louka mimo mokřad a neprůchodný svah (≥ `CLIMB_SLOPE`), za celou mapu;
  hektar dá v přílohové soustavě (3 roky osevu z 11, průměrná úrodnost osevu 0,83 přirozené –
  `FERTILITY`) čistou úrodu (`grossYieldPerHa` − osivo `SEED_KG_PER_HA`) × 3/11 – při úrodnosti
  60 ≈ 97 kg za rok, každý bod úrodnosti ≈ 1 kg. Práce se neodečítá (hrubá hodnota). Les se jako
  budoucí pole nepočítá.
- **Louky:** mokrá louka jen na seno – `HAY.yieldKgPerHa` 1 500 kg × kg sena = 0,083 kg obilí
  (poměr cen jídla v práci `TYPICAL_FOOD_COSTS` – seno 0,039, obilí 0,472 čd/kg) ≈ 124 kg/ha.
- **Les:** dřevo dorůstá 240 stromů na ha za 70 let (`VILLAGE_WOOD`) ≈ 3,4 klády/ha ročně, kláda
  40 kg (`TRADE_GOOD_VALUES.logs`) bez kácení 1 čd – ale ves spotřebuje jen ≈ 200 klád ročně, víc
  dřeva cenu nemá (≈ 7 600 kg u každé mapy, neliší je). Lov na stropech v lese do 1 km
  (`WILDLIFE_CAPS`, `WILDLIFE_YEAR`, maso 3 kg, kůže 20 kg na kus): jelení ≈ 2,35 a prasata
  ≈ 3,1 kg obilí na ha lesa ročně.
- **Voda:** ryby do 1 km – strop 300 kg/ha, ročně nejvýš čtvrtina, jedlé 60 %, maso 3 kg ≈ 135 kg
  na ha vody.
- **Obrana plošiny:** nejkratší uzavřená hradba kolem obrysu (smyčka po políčkách 15 m do 150 m
  od plošiny; neprůchodný svah – aspoň polovina bodů políčka ≥ 0,30 m/m – a řeka mimo brod jsou
  zadarmo, brod a potok se uzavírají) proti hradbě kolem celé plošiny. Typická hradba hradiště od
  roku 500 je val s příkopem a palisádou (roštová a komorová až od 790 / 830): stavba 580 čd na
  100 m, palisáda znovu každých 20 let (430 čd), údržba 3 čd ročně (`FORTIFICATIONS`) – s vahou
  času 26 čd na 100 m ročně; **čd = 2,1 kg obilí** (cena jídla v práci typické vsi) → 0,56 kg na
  metr hradby ročně.
- **Obchod (mýto):** karavana zaplatí nejvýš cenu objížďky. Objížďka = o kolik map je nejkratší
  cesta mezi uzly spojení stezky delší, když se spojení zavře (síť uzlů kostry v okně ± 8 bloků;
  bez objížďky v okně počítáno 200 map – 98. percentil nalezených objížděk, dřív 40). Den cesty na mapu (`MERCHANTS.daysPerCell`); den karavany
  8 lidí × 0,49 kg obilí + 8 soumarů × 6 kg sena ≈ 7,9 kg obilí. Karavan za rok dnes
  `MERCHANTS.passesPerYear` = 4. Brod zavře povodeň ≈ 57 % let na 3 dny – ztráta ≈ 0,5 % karavan,
  zanedbatelná. **Od 4. 12. 2026 se počet karavan a objížďka počítají z toku dálkových karavan**
  (Dálkové karavany níž) – přeměřeno 4. 12. 2026 (Změřeno – obchod z toku karavan níž).

**Objížďka – průsmyk proti brodu:** síť stezek kostry neví o řece, takže místa průsmyku i brodu
mají objížďku stejnou – medián 48 map (10.–90. percentil 32–196, 75. percentil 94–112), ≈ 7 %
spojení v okně objížďku nemá. Jedna karavana tak zaplatí 300–1 500 kg obilí. Rozdíl průsmyk –
brod udělá až pravidlo „průsmyky na místa stezky s dlouhou objížďkou“ (markets.md): průsmyk na
spojeních nad 75. percentilem (≈ 112 map) má mýto ≈ 3 500 kg ročně při 4 karavanách, brod
v mediánu ≈ 1 500 kg. **Obchod hraje velkou roli jen v chvostu** – objížďky přes 150 map dají
5–6 t ročně a určují 90. percentil celkem.

~~**Průsmyk jen na stezce s dlouhou objížďkou – zavedeno 2. 12. 2026**~~ **– zrušeno 4. 12. 2026, průsmyk jen na hranici** (Martin 4. 12. 2026: „No ale průsmyky mají být jenom na hranici“; místa uvnitř světa mají velmi různé mýto). Níž původní stav (Martin „Jo“, „ok“; mez
návrh Clauda – [kostra světa](world-skeleton.md), Hustota a stejné podmínky): nové sídlo
s průsmykem jen na místě stezky s objížďkou aspoň **100 map** (75. percentil míst stezky; bez
objížďky v okně = nekonečno). Hodnota mapy čte stejnou objížďku (`trailDetourMaps` výřezu sídla):
den cesty na mapu 7,9 kg × 4 karavany = 31,6 kg ročně na mapu objížďky, takže mýto průsmyku je
aspoň ≈ 3,2 t ročně, v mediánu průsmyků (≈ 150 map) ≈ 4,7 t, bez objížďky (200 map, ≈ čtvrtina
průsmyků) ≈ 6,3 t; brod beze změny (medián 48 map ≈ 1,5 t). Dorovnání assety bere rozdíl každé
mapy, takže průsmyk s delší objížďkou dostane méně assetů; nad cíl už bez assetů vyjde průsmyk
s objížďkou nad ≈ 210 map (≈ 8 % průsmyků, nejdelší nalezená 508 map ≈ 16 t). Čísla průsmyku
v tabulkách výš i v Dorovnání assety jsou změřená na všech místech stezky (před tímto
pravidlem); měřicí skript od 2. 12. 2026 bere místa jako hra (`worldSeatSlot`).

**Dálkové karavany – od 4. 12. 2026** (Martin 4. 12. 2026: „Dálkově přes mnoho úseků“; karavany
z cizích zemí za hranicí světa vjedou hraničním průsmykem, napříč světem jedou k jinému a ven,
≈ 100 ročně – „Ano“; [obchod](markets.md) – Dálkové karavany). Mění se obchod v hodnotě mapy
(návrh Clauda – výpočet):

- **Tok karavan přes mapu** ze seedu světa, bez mýt, povodní a vozových cest: všechny dvojice
  hraničních průsmyků se stejnou vahou (≈ 100 karavan ročně rozdělených mezi ně), každá dvojice
  nejlevnější cestou po stezkách uvnitř hranice. Mapa ví, kolik karavan ročně jí projede a jak
  dlouhou objížďku by každá z nich měla (nejlepší jiná cesta mezi jejími branami). Obchod mapy =
  součet objížděk těch karavan × den karavany (7,9 kg obilí) – místo dnešních 4 karavan × objížďka
  úseku stezky. Karavana jede s vozy (Martin 4. 12. 2026: „Vozy“), 8 lidí a 8 tažných zvířat –
  den karavany beze změny.
- **Dopad:** obchod se soustředí na hlavní trasy napříč světem; mapa na vedlejší stezce (konec
  stezky, úsek, kudy žádná nejlevnější cesta nevede) má obchod skoro nulový a dorovnání assety jí
  dá víc assetů. Uložená sídla mají hodnotu z uloženého výřezu – krajina se jim nemění.
- **Hraniční průsmyk** projede každá karavana, která tou branou vjíždí nebo vyjíždí, a objet ho
  jde jen sousední branou ([obchod](markets.md), Objížďka hraničního průsmyku; od 11. 12. 2026
  dovnitř jen branou se sídlem, stojí-li na některé bráně sídlo – Vjezd jen obydleným průsmykem) – ~~**může vyjít výrazně nejcennější**~~ – změřeno 4. 12. 2026: nevyjde, objížďka
  sousední branou je krátká (Změřeno – obchod z toku karavan níž). Jen se změří a zapíše jako otázka pro Martina;
  nic se nevyrovnává.
- ~~**Přeměří se**~~ **Přeměřeno 4. 12. 2026** (Změřeno – obchod z toku karavan níž; průsmyky uvnitř
  světa se mezitím zrušily – měří se jen průsmyk na bráně) 48 map na typ (průsmyk uvnitř, průsmyk na bráně, niva, Skalní meandr, soutok) a
  cíl dorovnání (medián nivy bez assetů) – plán
  [2026-12-04-bridges-toll-caravans.md](../superpowers/plans/2026-12-04-bridges-toll-caravans.md),
  Úloha 4b. ~~Do té doby platí tabulky výš a níž (4 karavany × objížďka úseku).~~

**Změřeno – obchod z toku karavan** (4. 12. 2026, plán mostů – Úloha 4b; návrh Clauda):
`measure-premium-value.ts 48`, seed světa 500 001, místa jako hra uvnitř hranice (`worldSeatSlot`),
průsmyk na každé bráně seedu (25 bran, místo průsmyku má 22, jedna pásmem neprošla – 21 map; jeden
výřez meandru pásmem neprošel). Obchod = Σ objížděk karavan, které mapou ročně projedou, × den
karavany 7,9 kg (brod mínus dny povodně); v závorce „dřív“ = 4 karavany × objížďka úseku na týchž
mapách. Kg obilí za rok, medián (10.–90. percentil); dorovnání na nový cíl 24 700:

| Mapa                   | Karavan ročně | Σ objížděk (mapy) | Obchod (dřív)           | Před dorovnáním (dřív)          | Po dorovnání           | Assetů | Map se zlatem |
| ---------------------- | ------------- | ----------------- | ----------------------- | ------------------------------- | ---------------------- | ------ | ------------- |
| průsmyk na bráně       | 8,7 (8,7–8,7) | 90 (38–183)       | 713 (303–1 448) (1 709) | 19 565 (18 737–20 850) (20 910) | 24 807 (24 727–24 908) | 5      | 20 z 21       |
| niva                   | 8,7 (0–16,6)  | 104 (0–1 262)     | 822 (0–9 935) (1 575)   | 24 679 (23 334–34 487) (25 880) | 24 810 (24 687–34 487) | 1      | 6 ze 48       |
| Skalní meandr          | 8,7 (0–16,6)  | 109 (0–1 262)     | 859 (0–9 935) (1 575)   | 21 991 (20 502–31 540) (23 011) | 24 771 (24 628–31 540) | 4      | 30            |
| soutok                 | –             | –                 | 0                       | 21 321 (20 711–22 046)          | 24 703 (24 568–24 806) | 4      | 37            |
| soutok na řece v ohybu | –             | –                 | 0                       | 20 794 (20 153–21 758)          | 24 698 (24 446–24 778) | 4      | 37            |
| niva na řece           | –             | –                 | 0                       | 23 880 (22 957–24 790)          | 24 722 (24 687–24 866) | 1      | 15            |
| Skalní meandr na řece  | –             | –                 | 0                       | 20 875 (20 071–21 723)          | 24 737 (24 649–24 796) | 4      | 39            |
| odříznutý nováček      | –             | –                 | 0                       | 18 882 (18 281–19 777)          | 24 723 (24 578–24 858) | 6      | 46            |
| průměrná (NPC)         | –             | –                 | 0                       | 19 048 (18 482–19 831)          | beze změny             | 0      | 0             |

- **Cíl:** medián nivy bez assetů s obchodem z toku karavan vyšel 24 679 (na týchž mapách
  s dřívějším obchodem 25 880; dřív změřeno 25 711) – **cíl 24 700 místo 25 700** (návrh Clauda:
  pravidlo „Ideálně na nivu“ – Martin 2. 12. 2026 – s novým obchodem). Mapa pod cílem o víc než
  0,5 t nezůstala žádná (dřív soutok 2 a Skalní meandr na řece 2 ze 48) – menší rozdíl zásoba
  v mezích dorovná. Hodnoty assetů beze změny.
- **Niva a Skalní meandr na brodu:** obchod se soustředí na hlavní trasy – medián klesl z 1,6 na
  0,8 t, karavany nemá ≈ čtvrtina map (13 nivy a 12 meandru ze 48 – vedlejší stezka, kudy žádná
  nejlevnější cesta mezi branami nevede; další 2 mají karavany s nulovou objížďkou) a ty dostanou
  víc assetů. Chvost naopak roste: 90. percentil 9,9 t, nejvíc 26 t ročně (Σ objížděk 3 300 map –
  úsek, který karavany uvnitř světa neobjedou, počítá 200 map na karavanu; od 5. 12. 2026 cestu
  zpět k jiné bráně – Změřeno – mýto karavan, otázka 3: na brodech seedu 500 001 90. percentil
  4,3 t, nejvíc 16 t). Bez assetů nad cílem
  niva 23 ze 48, meandr 8 – nic se jim nebere.
- **Průsmyk na bráně:** každou bránou hlavní části světa projede 8,7 karavany ročně (2 × 100 karavan
  ÷ 23 bran; 2 brány do odříznutých kapes karavany nemají), objížďka sousední branou je krátká
  (Martin 4. 12. 2026 na „vjede sousedním hraničním průsmykem, cesta za hranicí den na mapu“:
  „Ano“) – na karavanu medián 10 map (4–21), obchod 0,7 t ročně (0,3–1,4 t, nejvíc 2,7 t), méně než
  dřív (1,7 t – 4 karavany × objížďka úseku 54 map). Bez assetů 19,6 t – po odříznutém nováčkovi
  a průměrné mapě nejchudší mapa; **nad cíl nevyjde žádný** (nejvíc 21,8 t). Dorovnání mu dá
  ≈ 5 assetů (≈ 5 t). Hraniční průsmyk zůstává rovnocenný – Martin 11. 12. 2026: „Všechny 4 typy prémiových krajin mají být rovnocenné. Proč by měl být průsmyk cennější nebo méně cenný?“
- **Obchodní stezka jako asset** nivy a meandru má velikost z toku karavan místa (Σ objížděk
  karavan za rok, medián 104–109 map); sídla uložená dřív (výřez bez toku) mají obchod i velikost
  stezky jako dřív – krajina se jim mění jen novým cílem.

**Změřeno – mýto karavan** (5. 12. 2026, plán mostů – Úloha 20; návrh Clauda):
`measure-caravans.ts`, seedy světa 1, 2, 3 a 20 270 101, celý svět uvnitř hranice, prázdný (bez
sídel). Mýto = jedno mýto mapy v celých mincích, které vynese nejvíc: každá karavana zaplatí nejvýš
cenu své objížďky (jiná cesta mezi jejími branami minus přímá, den karavany 7,9 kg obilí =
0,088 mince); karavany mýto znají předem (plánují od brány). Obchod mapy = `mapValue.trade` téže
mapy (každá karavana zaplatí celou svou objížďku – součet objížděk z toku je s výpočtem cest
shodný na 1,00). Medián (10.–90. percentil) přes mapy s karavanami:

| Místo                             | Map (bez karavan) | Karavan ročně  | Mýto (mince) | Zaplatí karavan ročně | Výnos mince ročně | Výnos kg ročně  | Obchod mapy kg     | Výnos ÷ obchod   |
| --------------------------------- | ----------------- | -------------- | ------------ | --------------------- | ----------------- | --------------- | ------------------ | ---------------- |
| brána (hraniční průsmyk)          | 108 (4)           | 7,6 (6,7–8,0)  | 4 (1–17)     | 0,3 (0,2–6,4)         | 4 (1–15)          | 372 (103–1 372) | 535 (188–1 776)    | 0,65 (0,31–0,95) |
| brod řeky (niva, Skalní meandr)   | 415 (85)          | 7,7 (1,8–20,9) | 3 (0–17)     | 2,1 (0–12,9)          | 6 (0–113)         | 538 (0–10 200)  | 1 027 (116–12 003) | 0,63 (0–0,97)    |
| ostatní mapa stezky (každá šestá) | 1 359             | 7,9 (2,1–23,3) | 3 (0–17)     | 2,8 (0–14,7)          | 8 (0–136)         | 718 (0–12 199)  | 1 281 (97–16 112)  | 0,66 (0–0,97)    |

- **Karavany na ves:** mapou stezky uvnitř projede průměrně 8,3–9,6 karavany ročně (medián
  6,8–7,7, 90. percentil 18–28, nejvíc 36–56 podle seedu) – dřív 4 průjezdy na každou ves; žádnou
  karavanu nemá 13–24 % map stezky (11–22 % spojení) – vedlejší stezky. Cesta dvojice bran medián
  241–262 dní.
- **Mýto vynese ≈ ⅔ obchodu mapy** (medián 0,63–0,66 na všech druzích míst; rozdíl nad 10 % –
  otázka pro Martina níž): jedno mýto pro všechny – karavany s krátkou objížďkou při vyšším mýtu
  objedou, s nižším platí méně, než by daly. Mince je hrubá: mince = 11 dní objížďky, takže
  karavany s objížďkou pod 11 dní nezaplatí nic (10. percentil 0). Hraniční průsmyk vybere
  nejvíc od jediné dvojice bran (0,3 karavany ročně) – medián 4 mince ročně ≈ 370 kg.
- **Karavany bez jiné cesty:** 13 % brodů (19 % map stezky) leží na úseku, který některé dvojice
  bran uvnitř světa neobjedou (medián 7,7 karavany ročně) – ty zaplatí jakékoli mýto (otočit se
  nemají kam); obchod mapy jim počítá 200 dní objížďky (≈ 17 mincí na karavanu). Na branách jen
  0,3 karavany ročně. **Od 5. 12. 2026 neplatí** – karavana se otočí a vyjede jinou branou
  (otázka 3 níž, přeměřeno tamtéž).
- **Karavana, která o mýtu neví** a už na mapu vjíždí (cesta zpět je v ceně – Rozhodnutí plánu 5),
  zaplatí víc: nejvýnosnější mýto 5 mincí, výnos 2,7–3,1× (jen první karavany po zvýšení mýta).
- **Vozová cesta:** obě sousední mapy na cestě vozové – nejvyšší mýto beze změny (× 1,00, ušetří
  0,8 dne); celý svět vozový – objížďky kratší, výnos brodu × 0,50, brány × 0,75 (cesta za hranicí
  zůstává den na mapu).
- **Mýto a cenová hladina:** výnos 4–8 mincí ročně cenovou hladinu vsi nezvedne; jen karavany bez
  jiné cesty (výš) by mohly přinést stovky mincí.
- **Povodně** (svět karavan den po dni, roky 501–502, povodně prázdných map, brody řeky i potoka):
  na brodu čekalo 52–65 % karavan za cestu (řeka 4–10 %, potok 50–61 %), čekání medián 3–4
  dny (1–7), objížďku místo čekání zvolily 0–4 karavany ze 129–137; zpoždění cesty medián 0–2 dny,
  nejvíc 8–11 dní. Karavana u brodu počká a mýto zaplatí po opadnutí – srážka `fordClosedShare`
  (0,5 %) je zanedbatelná.
- **Jídlo na cestu** (`caravanFoodWants` – obilí na dny do další vsi se zastávkou, v prázdném
  světě do výstupní brány): ves sama na trase prodá karavanám medián 3,3–4,5 t obilí ročně
  (90. percentil 8,7–24 t, nejvíc 31 t), hraniční průsmyk 3,2–3,7 t (jen karavany, které vjíždějí).
  Zlatá ves (13 lidí) na políčku −10,0 světa 1 (39 karavan za 3 roky, jídlo na 106–222 dní ≈ 420–
  880 kg na karavanu): karavany chtějí 7–9 t ročně, ves prodala 7,0 / 8,2 / 2,1 t – vše nad pojistku
  dvou let; za 3 roky má 1,6 t zásob místo 17,7 t bez nákupu jídla a 246 mincí místo 46; hlad ani
  úmrtí navíc žádné. Ves s 20 t zásob navíc prodá 7,0 / 8,2 / 9,0 t. S další vsí na trase kupec
  kupuje jen do ní (5 map ≈ 20 kg). Otázka pro Martina níž.

**Otázky pro Martina – mýto karavan** (5. 12. 2026, návrh Clauda; generátor beze změny):

1. **Má hodnota mapy počítat mýto, které hráč opravdu vybere?** Příklad: tvoje niva na brodu,
   kudy ročně jede 8 karavan. Hodnota mapy jí dnes počítá obchod 1 t obilí ročně, jako by každá
   karavana zaplatila celou svou objížďku. Jedno mýto pro všechny ale vynese nejvýš ≈ 0,55 t
   (6 mincí) – při vyšším mýtu karavany s krátkou objížďkou objedou. **Doporučení: nechat** –
   v celkové hodnotě mapy je rozdíl ≈ 0,4–0,5 t (2 % cíle 24,7 t).
2. **Kolik obilí si karavana koupí ve vsi na cestu?** Příklad: tvoje ves stojí na hlavní trase
   a další ves po cestě karavany je až za hranicí světa. Každá karavana si u tebe koupí obilí na
   celou zbývající cestu, ≈ 400–900 kg; vsi s 13 lidmi tak za dva a půl roku vykoupí všechno
   obilí nad pojistku dvou let (17 t za 200 mincí) – na dávky a horší roky nezbude nic. Možnosti:
   a) nechat – ves prodá, co má nad pojistku, a s dalšími vsemi na trase nákup sám klesne; b) kupec
   kupuje jen na pár dní cesty (zbytek veze z domova). **Rozhodnuto 5. 12. 2026** – Martin: „a“ (nechat; dávky
   jde od téhož dne platit i mincemi – [vazalství](vassalage.md) – Makrokomodity).
3. ~~**Co udělá karavana, která mýto objet nemůže?**~~ **Rozhodnuto 5. 12. 2026** (Martin na návrh
   „karavana se otočí a vyjede sousední branou světa, kdykoli je mýto dražší než tahle cesta
   zpět“: „Ano, ať se otočí a vyjede jinou branou“ – [obchod](markets.md), Mýto a cesty karavan).
   Příklad: tvoje ves leží na úseku stezky, který karavany jedoucí mezi dvěma branami uvnitř světa
   nemají jak objet (13 % brodů). Nastavíš mýto 100 mincí – dřív ho ty karavany zaplatily (8 karavan
   ročně = 800 mincí), teď zaplatí nejvýš cenu cesty zpět z tvé mapy k nejbližší jiné bráně a za
   víc se otočí. Hodnota mapy počítá totéž (tok karavan – úsek bez objížďky má místo 200 dní cestu
   zpět k jiné bráně právě z té mapy).

   **Přeměřeno 5. 12. 2026** (návrh Clauda): `measure-caravans.ts` na seedech 1 a 500 001 –
   brod řeky: mýto 3 (0–8) mince, výnos 8 (0–35) mincí ročně = 745 (0–3 130) kg, obchod mapy
   1 072 (174–4 279) kg (dřív na seedech 1, 2, 3 a 20 270 101 mýto 3 (0–17), výnos 538
   (0–10 200) kg, obchod 1 027 (116–12 003) kg); výnos ÷ obchod 0,63, strop ÷ obchod 1,00 (obchod
   mapy = Σ cen, které karavany nejvýš zaplatí, i bez objížďky), karavany bez jiné cesty 0 %.
   Obchod z toku na všech brodech stezky s karavanami (kg ročně, seed 500 001 / 1 / 2 / 3): změnil
   se na 15 / 11 / 20 / 22 % brodů – z mediánu 13,8 / 10,5 / 12,6 / 12,1 t na 2,9 / 4,0 / 2,5 /
   3,0 t; medián všech brodů 1 251 / 826 / 1 196 kg beze změny (seed 3 1 814 → 1 264), 90. percentil
   13,8 / 10,5 / 12,6 / 16,1 t → 4,3 / 4,0 / 7,2 / 8,4 t, nejvíc 26 / 30 / 76 / 51 t → 16 / 17 /
   23 / 31 t. Cíl dorovnání (medián nivy bez assetů, seed 500 001) se nemění – změna je jen
   v chvostu.

**Cíl a co chybí** (kg obilí za rok, medián (10.–90. percentil) toho, co mapě chybí do cíle):

| Cíl                                                        | Průsmyk             | Niva            | Skalní meandr   | Soutok              |
| ---------------------------------------------------------- | ------------------- | --------------- | --------------- | ------------------- |
| 90. percentil celkem 4 typů – 25 852                       | 5 425 (2 425–6 093) | 1 942 (0–3 088) | 3 563 (0–5 130) | 5 542 (4 525–6 232) |
| 90. percentil bez obchodu – 22 072 (obchod se mapě přičte) | 1 645 (0–2 313)     | 0 (0–0)         | 0 (0–1 350)     | 1 762 (745–2 452)   |

- **Návrh Clauda:** cíl jako 90. percentil hodnoty **bez obchodu** (≈ 22 100 kg) a obchod každé
  mapě přičíst – jinak cíl určí pár map s objížďkou přes 150 map (chvost obchodu) a průsmyk se
  soutokem by potřebovaly skoro celou zásobu assetů. Průsmyk na dlouhých objížďkách (≈ 112 map)
  pak dorovnávat nemusí.
- Rozdíly mezi mapami dělá hlavně **voda** (ryby z řeky – niva a meandr + 1,3–1,5 t proti
  průsmyku), **úrodnost** (niva 52 proti 33–41 – +1,5 t) a **obchod**; obrana plošiny je malá
  (nejvýš ≈ 0,8 t – meandr, kde řeka a svah uzavřou celou smyčku), protože práce na hradbě je
  v obilí levná.

**Hodnota jednoho kusu assetu** (kg obilí za rok s vahou času; návrh Clauda):

| Asset                 | Kus                                 | Hodnota     | Z čeho                                                                                                                       |
| --------------------- | ----------------------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- |
| brtě                  | 16 stromů (jako průsmyk)            | 770         | `HIVES` 6 kg medu × 6 + 0,4 kg vosku × 30 = 48 na strom                                                                      |
| honitba               | les průsmyku ≈ 105 ha               | 570         | jelení a prasata ještě jednou – 5,45 kg na ha lesa honitby                                                                   |
| lužní les             | les nivy do 1 km ≈ 185 ha           | 570         | prasata dvakrát – 3,1 kg na ha lesa                                                                                          |
| černozem              | 10 ha + 30 úrodnosti                | 310         | ≈ 1 kg za bod úrodnosti a ha (přílohová soustava)                                                                            |
| zlatonosný potok      | 1 kg zlata v náplavech              | 133         | 1 g = 37,5 kg obilí (mince 2,4 g = 90 kg) − práce rýžovníka; výnos klesá se zbytkem, jeden rýžovník (19. 12. 2026; dřív 175) |
| hluboké zlato         | 50 kg zlata, hornictví od roku 1000 | 730         | jako výš, váha času od 500. roku hry 0,08 (od 4. 12. 2026 rok 1100 – níž)                                                    |
| lom                   | 30 m³ kamene ročně od roku 800      | 380         | kámen 60 kg/m³ − lámání 1 čd, váha od 300. roku 0,22                                                                         |
| železná ruda (bohatá) | rudiště                             | ≈ 0 hned    | ušetří 4 kg rudy na kg nástrojů = 0,07 čd; hodnota až s prodejem železa                                                      |
| dobrá hlína           | hliniště                            | ≈ 0 hned    | ušetří 0,75 kg hlíny na kg keramiky = 0,0025 čd                                                                              |
| pramen, teplé svahy   | –                                   | nepřevedeno | štěstí a jablka nemají převod na obilí                                                                                       |

(Tabulka výš je měření T1 – platné hodnoty assetů podle velikosti jsou v Dorovnání assety níž.)

**Nejistá čísla – rozhodne Martin:** (1) cíl s obchodem, nebo bez něj; (2) čd = 2,1 kg obilí
(cena jídla v práci), nebo 4 kg (den řemeslníka) – obrana by vyšla dvakrát; s kládami palisády
za 40 kg by hradba stála ≈ 4,6 kg na metr ročně a obrana by byla osmkrát větší; (3) hrubá hodnota
půdy bez práce a les jen jako les, ne budoucí pole; (4) spotřeba dřeva 200 klád ročně (dřevo
všechny mapy srovná); (5) karavana 8 lidí a 8 soumarů a počet karavan – při 12 ročně (měsíčně)
se obchod ztrojnásobí – od 4. 12. 2026 s vozy (8 tažných zvířat, Martin: „Vozy“) a ≈ 100 dálkových karavan světa ročně (Dálkové karavany výš); (6) bez objížďky v okně 200 map (dřív 40 – méně než medián objížďky) – změřeno 5. 12. 2026: karavanu bez jiné cesty má 13 % brodů a ta zaplatí jakékoli mýto (Změřeno – mýto karavan, otázka 3) – od 5. 12. 2026 se otočí a vyjede jinou branou, mýto i obchod mapy nejvýš cesta zpět k ní (Martin: „Ano, ať se otočí a vyjede jinou branou“); (7) mokřady a potok vojsko přejde (niva
chráněná jen řekou); ~~(8) ruda a hlína dnes skoro nic nedorovnají – zvětšit účinek, nebo je
počítat až s prodejem železa a keramiky~~ – vyřešeno 4. 12. 2026: hřivny a keramika jsou zboží od
začátku, ruda a hlína se počítají jako jejich prodej od začátku (Dorovnání assety níž).

### Přeměřeno 16. 12. 2026 – hodnoty podle práce (návrh Clauda)

Kláda, kámen, kůže a kožešina mají od 16. 12. 2026 hodnotu podle své práce
([trhy](markets.md) – Ves neprodá pod cenou práce, Martin): kláda 8 kg obilí místo 40, m³ kamene 6
místo 60, kůže 4 místo 20. Kláda se počítá bez 2 čd kácení a dovozu (dřív chybně 1 čd). Tabulky výš
a níž jsou s dřívějšími hodnotami.

- **Les** klesl z ≈ 8 600 na ≈ 1 700 kg ročně, u všech map skoro stejně. Medián nivy bez assetů klesl na
  týchž 40 mapách z 25 258 na 18 287, o 6 971 kg. **Cíl dorovnání je proto 17 700 místo 24 700.**
- **Po dorovnání** (`measure-premium-value.ts 48`, medián): průsmyk 17 842, niva 18 265, Skalní meandr
  17 752, soutok 17 721 a v ohybu 17 699, niva na řece 17 714, meandr na řece 17 723, odříznutý
  nováček 17 711. O víc než 0,5 t pod cílem zůstala jedna mapa odříznutého nováčka ze 48.
- **Jednotky assetů, které se změnily:** lom 27 za násobek 30 m³ ročně (dřív 398), honitba ≈ 519 (≈ 570), hlína 430
  (398; levnější dřevo do pece).

### Dorovnání assety – změřeno 2. 12. 2026 (návrh Clauda)

Hodnota mapy se počítá při generování (`mapValue`, landscape.md – Hodnota mapy a dorovnání
assety) stejnými převody jako měření výš; objížďku stezky nese výřez sídla (world.md – Objížďka
úseku stezky). ~~**Cíl = 25 700 kg obilí ročně** – medián hodnoty nivy bez assetů na 44 mapách
(25 711).~~ **Cíl = 24 700 kg obilí ročně** od 4. 12. 2026 (od 16. 12. 2026 17 700 – Přeměřeno výš) – medián nivy bez assetů s obchodem
z toku karavan (Změřeno – obchod z toku karavan výš). Mapa pod cílem dostane směs assetů: zásoba v náhodném pořadí (vlastní seed pokusu),
každý asset v mezích velikosti tak velký, aby rozdíl co nejvíc zaplnil; asset, jehož nejmenší
velikost by rozdíl přetáhla o víc než 120 kg, se přeskočí; dorovnává se do 60 kg pod cílem. Asset,
který se na mapu nevejde, se vyřadí a směs se vylosuje znovu. Mapa nad cílem nic nedostane.

**Hodnota assetů podle velikosti** (kg obilí za rok s vahou času; meze velikosti návrh Clauda):

| Asset            | Velikost                        | Meze     | Hodnota jednotky | Z čeho                                                                                         |
| ---------------- | ------------------------------- | -------- | ---------------- | ---------------------------------------------------------------------------------------------- |
| brtě             | počet stromů                    | 8–40     | 48 na strom      | `HIVES` 6 kg medu × 6 + 0,4 kg vosku × 30                                                      |
| honitba          | místo (les honitby)             | 1        | ≈ 570 (105 ha)   | jelení a prasata ještě jednou – 5,45 kg na ha lesa honitby; po položení skutečný les           |
| zlatonosný potok | počet náplavů (1,5 kg zlata)    | 3–6      | 199 na náplav    | 1 g = 37,5 kg obilí − práce jednoho rýžovníka, výnos klesá se zbytkem (19. 12. 2026; dřív 264) |
| hluboké zlato    | podíl ložiska (celé = 50 kg)    | 1/3–1    | 443 za celé      | **plánováno:** hornictví od roku 1100 (600. rok hry, váha 0,05; dřív 1000 – 731)               |
| lom              | násobek 30 m³ kamene ročně      | 0,5–2    | 398              | kámen 60 kg/m³ − lámání 1 čd, od roštové hradby – rok 790 (290. rok hry, váha 0,23; dřív 378)  |
| železná ruda     | násobek 42 kg hřiven ročně      | 0,5–2,5  | 455              | úspora tavby krevelu 10,8 kg obilí na kg hřiven (T2g; T2f prodej 1 008, dřív 436)              |
| keramická hlína  | násobek 500 kg keramiky ročně   | 0,5–2,5  | 398              | prodej keramiky od začátku, čistě 0,8 kg obilí na kg podle pravidel hrnčíře (dřív 302)         |
| úrodná černozem  | hektary (jen odříznutý nováček) | 10–80 ha | ≈ 15 na ha       | +15 bodů úrodnosti na rovině bez lesa od vsi dál (přílohová soustava ≈ 1 kg za bod a ha)       |

- **Od kdy hra asset využívá** (T2f, 4. 12. 2026): hodnota se počítá od roku, kdy asset hra
  opravdu využívá – zboží trhu s cenou (`TRADE_GOOD_VALUES`), řemeslník, stavba (`fromYear`) –,
  ne od smyšleného roku. Dřív (T2b) se ruda počítala jako „plánováno: prodej železa od roku 800“
  a hlína „500 kg jemné keramiky od roku 600“. Martin 4. 12. 2026 k prodeji železa od roku 800:
  „Já měl za to, že hřivny jsou zboží jako každé jiné“ a „Hřivna je polotovar. Kování na vůz
  vyrábí kovář. Akorát se může rozhodnout, že je pro něj výhodnější nakoupit hřivny od jiného
  kováře nebo od kupce, než si vyrábět vlastní“ – hřivny kupují kováři a kupci od začátku.

  | Asset            | Co z něj ves má (pravidla vsi)                                                                                                                                                               | Od kdy                        |
  | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
  | brtě             | med a vosk (`HIVES`), ves vybírá od 1. 10.; kupci med a vosk chtějí                                                                                                                          | od začátku (beze změny)       |
  | honitba          | lov jelenů a prasat ještě jednou (wildlife.md – Honitba)                                                                                                                                     | od začátku (beze změny)       |
  | zlatonosný potok | rýžování (`PANNING`), zlato za mince s kýmkoli, kdo je má                                                                                                                                    | od začátku (beze změny)       |
  | hluboké zlato    | hornictví hra nemá – **plánováno**                                                                                                                                                           | rok 1100 (Martin 4. 12. 2026) |
  | lom              | lom jde stavět od začátku, kámen je zboží (60 kg/m³), ale nikdo ho neshání ani kupci; spotřebuje ho až roštová hradba (novinka `cribWall` – rok mapy sídla), komorová od 830, kostel po křtu | rok 790 (dřív 800)            |
  | železná ruda     | kovář na rudišti assetu taví krevel – 0,4× rudy, práce a uhlí tavby (`PREMIUM_EFFECTS.richOre`); hřivny jsou zboží (45 kg za kg)                                                             | od začátku (dřív 800)         |
  | keramická hlína  | hrnčíř na hliništi assetu potřebuje poloviční hlínu (`fineClay`); keramika je zboží (3 kg za kg); jemnou keramiku s příplatkem hra nemá                                                      | od začátku (dřív 600)         |
  | černozem         | +15 bodů úrodnosti (v úrodné půdě `mapValue`)                                                                                                                                                | od začátku (beze změny)       |
  | stezka           | obchod karavan (`mapValue.trade`)                                                                                                                                                            | od začátku (beze změny)       |

- **Ruda jako úspora tavby** (T2g 4. 12. 2026, návrh Clauda; Martin 4. 12. 2026: „Výtěžnost
  bahenní rudy byla 10 - 20%, výtěžnost krevelu byla 30 - 45%“ – bahenní ruda 15 %, krevel 37 %,
  práce a uhlí tavby podle rudy v peci): kovář na krevelu ušetří proti bahenní rudě na kg hřiven
  60 % tavby 1,67 kg houby – práce 3 čd, uhlí 20 kg (i jeho pálení, 10 kg za čd) a kopání 6,67 kg
  rudy (60 kg za čd) na kg houby – ≈ 5,1 čd = **10,8 kg** obilí. Ročně **42 kg hřiven**, které ves
  sama zpracuje: Vlkov (34 lidí) vykoval ≈ 70 kg nástrojů za dva roky (crafts.md – Vlkov – před
  a po) × 1,2 kg hřiven; kování vozů je pod 1 kg ročně. Prodej hřiven sousedním kovářům se
  nepočítá – kovář z bahenní rudy koupí, jen když ušetří víc (≈ 11,2 čd na kg) než platba 45 kg
  obilí, v typické vsi (≈ 0,47 čd na kg obilí) ≈ 21 čd, tedy jen ves s levným obilím; kovář na
  krevelu hřivny nekupuje (ušetřil by ≈ 6,1 čd). Dřív (T2f) prodej 100 kg hřiven ročně čistě
  10,1 kg = 1 008 za jednotku. **Hlína jako prodej podle pravidel** (návrh Clauda): kg keramiky 3 − práce 1 čd − palivo (strom na 500 kg = kláda 40) − kopání poloviční hlíny
  ≈ **0,8 kg**. Velikost assetu je násobek ročního výnosu (42 kg hřiven, 500 kg keramiky, 30 m³
  kamene) – návrh Clauda; ves velikost dnes nečte (rudiště a hliniště assetu se nevyčerpají, lom
  láme na zakázku), takže výnos v ní závisí na tom, kolik toho hráč vyrobí a prodá. Nejisté –
  rozhodne Martin (níž, 3).
- **Strop zlata 30 %** rozdílu (náplavy a hluboké ložisko dohromady): zlato se na trhu mění za
  mince a víc mincí zvedá cenovou hladinu (markets.md – Mince a cenová hladina) – kdyby zlato
  dorovnávalo celý rozdíl, mapy pod cílem by tlačily ceny všem. 30 % dovolí na mapě s velkým
  rozdílem náplavy i ložisko, na mapě s malým jen jedno z nich.
- **Lom na nivě, Skalním meandru a soutoku** (návrh Clauda, 2. 12. 2026): obecné pravidlo místa
  lomu tesá stěnu do kopce 550–900 m od vsi; na mapě s ostrožnou nad řekou se celá zvednutá stěna
  (i terén za hranou a konce) vyhne plošině ostrožny s okolím 150 m (i rovině města Krumlova),
  šíji a hřbetu za ní k vrchovině (450 m za konec šíje, 450 m na obě strany od osy) a pásu cesty
  od vsi na plošinu (120 m od přímky ves–plošina) – tam kontrola typu hlídá přístup na plošinu
  a cestu vozem a tvar mapy šíji sjízdnou vozem a hrdlo bez stěny. Skalní svah údolí jinde je pro
  lom přirozené místo. Pojistka: když by lom přesto zavřel přístup ke brodu nebo na plošinu, nebo
  jeho skalní stěnu přerušil jiný prvek či voda (zbytek čela by byl sráz bez skal – aspoň 90 % čela
  musí být skála), lom se na mapu nevejde a směs se vylosuje bez něj. Průsmyk má lom na svých
  kopcích, odříznutý nováček podle obecného pravidla.
- **Černozem odříznutého nováčka** (Martin 2. 12. 2026: „Jinak v tomto případě mezi assety patří
  i úrodná černozem“): +15 bodů úrodnosti jako černozem typů, na rovině (sklon nejvýš 5 %) mimo
  les a vodu, od místa pro vesnici dál, dokud není velikost assetu; méně roviny – méně hektarů
  (návrh Clauda).

~~**Změřeno**~~ (přeškrtnuto 4. 12. 2026 – platí Změřeno – obchod z toku karavan výš; cíl 25 700) (`measure-premium-value.ts 48`, místa kostry světa 500 001 jako výš, odříznutý
nováček seedy 1 000–1 047; kg obilí za rok, medián (10.–90. percentil)) – T2g 4. 12. 2026: ruda
jako úspora tavby krevelu (455 za jednotku; T2f 1 008), hlína 398, lom 398, hluboké zlato 443
(tabulka výš; hodnoty od roku, kdy je hra opravdu využívá – T2f), místa jako hra (`worldSeatSlot`, řeka v ohybu jen soutok); assetů včetně obchodní
stezky nivy a meandru na brodu; čas generování pod souběžnou zátěží testů:

| Mapa                          | Před dorovnáním            | Po dorovnání               | Assetů | Zlato (kg; map se zlatem) | Generování |
| ----------------------------- | -------------------------- | -------------------------- | ------ | ------------------------- | ---------- |
| ~~průsmyk~~                   | ~~24 525 (22 136–25 738)~~ | ~~25 734 (25 645–25 941)~~ | ~~2~~  | ~~0 (0–50; 18 ze 48)~~    | ~~2,5 s~~  |
| ~~niva~~                      | ~~25 743 (24 462–29 872)~~ | ~~25 812 (25 697–29 872)~~ | ~~1~~  | ~~0 (0–31; 6)~~           | ~~1,2 s~~  |
| ~~Skalní meandr~~             | ~~23 067 (21 700–27 424)~~ | ~~25 726 (25 653–27 424)~~ | ~~4~~  | ~~14 (0–50; 28)~~         | ~~2,0 s~~  |
| ~~soutok~~                    | ~~21 108 (20 678–22 091)~~ | ~~25 700 (25 402–25 778)~~ | ~~4~~  | ~~50 (5,6–54,5; 44)~~     | ~~1,3 s~~  |
| ~~soutok na řece v ohybu~~    | ~~21 053 (20 152–21 615)~~ | ~~25 639 (25 466–25 798)~~ | ~~5~~  | ~~37 (4–56; 43)~~         | ~~1,3 s~~  |
| ~~niva na řece (bez stezky)~~ | ~~23 549 (22 864–24 563)~~ | ~~25 702 (25 631–25 811)~~ | ~~2~~  | ~~2 (0–50; 24)~~          | ~~1,0 s~~  |
| ~~Skalní meandr na řece~~     | ~~20 894 (20 173–21 813)~~ | ~~25 713 (25 425–25 800)~~ | ~~5~~  | ~~50 (6–56; 46)~~         | ~~1,6 s~~  |
| ~~odříznutý nováček~~         | ~~18 882 (18 281–19 777)~~ | ~~25 715 (25 572–25 844)~~ | ~~7~~  | ~~58 (50–59; 48)~~        | ~~0,19 s~~ |
| ~~průměrná (NPC)~~            | ~~19 048 (18 482–19 831)~~ | ~~beze změny~~             | ~~0~~  | ~~0~~                     | ~~0,04 s~~ |

**Předtím** (T2b2 2. 12. 2026 a T2e 3. 12. 2026 – ruda 436, hlína 302, lom 378, hluboké zlato 731;
niva a meandr na brodu ještě i na řece v ohybu): po dorovnání průsmyk 25 724, niva 25 806 (před
25 795), Skalní meandr 25 702 (před 22 993), soutok 25 673, niva na řece 25 700, Skalní meandr na
řece 25 700, odříznutý 25 717; zlata víc – soutok 50 kg (48 map), Skalní meandr na řece 50 (47),
odříznutý 50 (48). Hodnota mapy před dorovnáním se změnou hodnot assetů nemění (assety do
`mapValue` nevstupují, niva rudu ani hlínu ze tvaru nemá) – niva i Skalní meandr na řece vyšly
bit po bitu jako v T2e; niva na brodu 25 743 místo 25 795 jen proto, že od T2e hra (a měření)
brod v ohybu vynechá – jiná místa. ~~**Cíl 25 700 zůstává.**~~ (od 4. 12. 2026 24 700 – obchod
z toku karavan)

- **Niva a Skalní meandr na řece bez stezky** (T2d 2. 12. 2026, `--types
river-floodplain@řeka,meander-spur@řeka`, místa „řeka“ světa 500 001): bez obchodu (na brodu
  ≈ 1,9 t při objížďce 60 map) vyjdou před dorovnáním níž než na brodu – niva o ≈ 2,2 t, meandr
  o ≈ 2,3 t – a dorovnání je dotáhne na cíl: niva 2 assety (brtě 29×, hlína 25×, ruda 22×, zlato
  20×), meandr 4–6 (brtě 46× – 40 stromů, hlína 44×, ruda 40×, zlato 35×, náplavy 30×). Pod
  cílem o víc než 0,5 t zůstalo 5 map meandru ze 48 (chybí 1,0–1,7 t – zásoba v mezích došla),
  niva žádná. T2d měřil i ohyby, které pásmem prošly: niva 23 586 (22 828–24 487) → 25 703
  (25 643–25 817), 2 assety, zlato 4,5 kg (0–50; 25 map), 0,62 s; meandr 20 737
  (19 924–21 969) → 25 697 (24 740–25 795), 4 assety, zlato 50 kg (7,5–56; 47), 1,3 s. Tabulka
  výš je přeměření T2e 3. 12. 2026 jen na rovné řece (jako hra po opravě níž, 48 map, žádný výřez
  přeskočený): niva beze změny (0 pod cílem), meandr pod cílem o víc než 0,5 t jen 2 mapy ze 48
  (chybí 0,5 a 0,9 t). **Řeka v ohybu** (vtok a výtok na sousedních stranách): niva i meandr na části
  takových míst pásmem neprojdou – tvar typu se nevejde (`no-features`; měřeno na 24 místech
  řeky: meandr 6 z 10 ohybů, niva 3 z 10, rovná řeka vždy; stejně brod v ohybu – niva 2 z 8,
  meandr 3 z 8). Hra to zjistila až po všech oknech seedů (vstup pozvaného 20–28 s), proto od 3. 12. 2026 dá při umístění nového sídla řece v ohybu jen soutok a brod v ohybu vynechá
  (world-skeleton.md – Řeka v ohybu jen soutok; návrh Clauda – oprava, ne nové pravidlo); vstup
  pozvaného 0,4–0,8 s. Nejisté – rozhodne Martin (níž, 5).
- **Průsmyk** stojí jen na úseku stezky s objížďkou aspoň 100 map a spojení bez objížďky v okně
  počítá jako 200 map (world.md – Objížďka úseku stezky) – jeho mýto a hodnota před dorovnáním
  proto vyšly výš než v měření T2b; místa všech typů měření vybírá jako hra (`worldSeatSlot`).
  Medián nivy bez assetů vyšel 25 795 v T2b2, 25 743 v T2f (cíl zůstává 25 700); mapy nad cílem
  zůstávají.
- **Četnost assetů** (ze 48 map, T2g): průsmyk brtě 22, ruda 17, hlína 16, zlato 14, lom 13,
  honitba 8, náplavy 6; niva (vedle stezky) hlína 7, brtě 6, zlato 6, ruda 5, lom 4; Skalní meandr
  brtě 32, zlato 24, ruda 21, hlína 20, náplavy 12, lom 8, honitba 3; soutok brtě 45, hlína 43,
  ruda 37, zlato 31, náplavy 24, lom 18, honitba 2; soutok v ohybu brtě 45, ruda 41, hlína 40,
  zlato 32, náplavy 31, honitba 26, lom 11; niva na řece hlína 29, brtě 28, zlato 22, ruda 21,
  lom 14, náplavy 2, honitba 1; Skalní meandr na řece ruda 45, brtě 45, hlína 42, zlato 38,
  náplavy 34, lom 15, honitba 9; odříznutý nováček skoro celá zásoba (brtě 46, hlína 46, zlato 45,
  honitba 42, černozem 41, lom 40, náplavy 40, ruda 35). Ruda jako úspora tavby krevelu (455 za
  jednotku, T2g) vychází skoro vždy v největší velikosti 2,5 a rozdíl k cíli doplní víc dalších
  assetů – víc zlata (soutok medián 50 kg místo 26, Skalní meandr na řece 50 místo 42,5). Dřív
  (T2f, ruda 1 008) byla ruda nejcennější asset a menší rozdíl zaplnila sama. Na soutoku a Skalním meandru dostane lom zhruba čtvrtina
  až třetina map – jinde mu brání ostrožna, šíje, cesta na plošinu, nebo by jeho stěnu přerušil
  jiný prvek.
- **Po dorovnání** je většina map do 0,2 t od cíle; nad cílem zůstanou mapy s velkým obchodem nebo
  úrodnou nivou (nic se nebere). Pod cílem o víc než 0,5 t (T2g i T2f – tytéž mapy): soutok 2 mapy
  ze 48 (chybí 1,2 a 0,7 t – ruda, lom ani honitba se nevejdou a hluboké zlato od roku 1100 dorovná
  jen 443 místo 731), Skalní meandr na řece 2 (0,7 a 0,5 t), ostatní žádná. **Předtím** (T2b2, T2e): Skalní
  meandr na brodu 3 (0,65–0,74 t), na řece 2 (0,5 a 0,9 t); ještě dřív (lom jen průsmyk
  a odříznutý, meze 32 a 2): soutok 13, Skalní meandr 5, odříznutý 4, průsmyk 2.
- **Čas:** přijetí prémiové mapy ≈ 1,3× déle než bez dorovnání (krajina typu bez assetů se staví
  navíc, hodnota mapy ≈ 25 ms, asset, který se nevejde, další stavba; lom na mapě s ostrožnou
  navíc skalní stěny a kontrola typu); dorovnává se jen pokus, který bez assetů projde pásmem.

**Nejistá čísla – rozhodne Martin:** (1) zásoba s lomem na mapách s ostrožnou a mezemi brtí 40,
rudy a hlíny 2,5 stačí všem typům kromě 2 map soutoku (chybí 1,2 a 0,7 t) a 2 map Skalního
meandru na řece ze 48 (T2f); (2) strop zlata 30 % – na soutoku a u odříznutého nováčka to znamená
často celé hluboké ložisko (50 kg, ale až od roku 1100 – za celé teď jen 443) a náplavy; (3) ruda jako úspora tavby krevelu (Martin 4. 12. 2026 – bahenní ruda 15 %, krevel 37 %) na 42 kg
hřiven ročně – vybavení Vlkova; prodej sousedním kovářům se nepočítá, vyplatí se jen vsi s levným
obilím (T2g, návrh Clauda: počítat i prodej, až ho ukáže deník vsí) – a hlína jako prodej 500 kg
keramiky ročně od začátku (keramika je zboží; proti průměrné mapě hlína ušetří jen kopání ≈ 0,003 čd
na kg keramiky, keramiku vyrobí každá ves s hrnčířem; ves velikost assetu nečte a výnos záleží na
tom, kolik vyrobí a prodá – návrh Clauda: počítat prodej, nebo jen ušetřené kopání a zvětšit účinek);
(4) cíl bez obchodu karavan nivy by byl ≈ 24,2 t – obchod se teď počítá do cíle i do hodnoty mapy;
(5) Skalní meandr na řece bez stezky – 2 mapy ze 48 pod cílem o 0,5–0,9 t (T2f 0,5 a 0,7 t; T2d s ohyby 5 map
o 1,0–1,7 t; návrh Clauda: širší meze rudy a hlíny nebo brtí, nebo nechat); ~~(6) niva a meandr
na řece v ohybu~~ – vyřešeno 3. 12. 2026:
řeka v ohybu jen soutok, brod v ohybu bez sídla hráče (world-skeleton.md – Řeka v ohybu jen
soutok); naučit generátor nivy a meandru řeku přes roh mapy by byla větší změna tvaru typu.

### Výsledky měření generátoru (7. 11. 2026)

`npx tsx packages/game/scripts/measure-landscapes.ts 30 <typ>` – malý vzorek 30 seedů na typ
(seedy 0–29, verze vrstev `CURRENT_LAYER_VERSIONS` + `premium: 1`), stroj pod zátěží jiných
měření (časy jen orientačně). Kalibrace vsi (`measure-village`) zatím neproběhla – hodnotu výhody
v práci teprve změří. **Louka do 600 m** = louka do 600 m od místa pro vesnici u přijaté krajiny,
**úrodná** = z toho úrodnost ≥ 60 (mediány, ha). Pásmem projdou všechny typy na všech 30 seedech
(nejvýš 8 pokusů – soutok; `MAX_ATTEMPTS` 16).

| Typ                    | 1. pokus | ms / pokus | Louka do 600 m | Úrodná |
| ---------------------- | -------: | ---------: | -------------: | -----: |
| průměrná krajina (NPC) |     90 % |         51 |           60,6 |   33,8 |
| deep-gold              |    100 % |         54 |           60,6 |   34,8 |
| gold-stream            |    100 % |         51 |           60,6 |   34,7 |
| fertile                |    100 % |         50 |           60,6 |   45,0 |
| ford-hill              |     97 % |         87 |           60,8 |   37,9 |
| mountain-pass          |     63 % |         75 |           60,4 |   34,4 |
| iron-ore               |     93 % |         57 |           60,6 |   34,7 |
| fine-clay              |    100 % |         54 |           60,6 |   34,7 |
| south-slopes           |     63 % |         59 |           60,5 |   33,6 |
| sacred-mountain        |     97 % |         55 |           60,5 |   35,4 |
| sacred-spring          |    100 % |         55 |           60,6 |   34,7 |
| confluence             |     40 % |         65 |           59,8 |   35,5 |
| wild-bees              |    100 % |         54 |           60,6 |   34,7 |
| game-furs              |    100 % |         59 |           60,6 |   34,7 |
| building-stone         |     97 % |         73 |           60,5 |   34,5 |

- Louka u vsi je u většiny typů stejná jako u průměrné krajiny – výrazně víc dává jen **úrodná krajina** (+11 ha úrodné louky); řeka a brod mají
  úrodnou nivu (+4–6 ha). Ostatní typy mají úrodné louky o ≈ 1 ha víc než průměrná, protože na
  prémiové krajině platí jen dolní meze pásma.
- Nejčastěji opakuje pokus soutok (40 % na první pokus), průsmyk a jižní svahy (63 %) – stále
  hluboko pod `MAX_ATTEMPTS`; test pásma hlídá ≥ 95 % na 300 seedech.

## Generátor

- **Verze:** prémiové krajiny jsou nové vrstvy nebo nové verze vrstev krajiny (landscape.md –
  verze vrstev). Průměrná krajina NPC = dnešní `CURRENT_LAYER_VERSIONS` beze změny. Uložená
  sídla se nemění.
- **Pásmo:** celé pásmo srovnatelnosti (`band.ts`) platí na průměrné krajině téhož pokusu;
  prémiová krajina musí projít jen jeho dolními mezemi (louky u vsi, les, voda) – horní meze
  na ní neplatí – a navíc kontrolou svého typu (ložisko existuje, brod je přístupný ze vsi,
  řeka vede od vstupu k výstupu…).
- **Data:** krajina nese typ a jeho prvky (naleziště, brod, průsmyk, pramen, ostrožna – obrysy
  a body) jako čistou funkci krajiny, stejně v prohlížeči i na serveru (determinismus –
  `det-math.ts`, vrstva překážek se generuje i v prohlížeči).
- **Vzhled:** každý typ musí být vidět (skály s rudou, zlatonosné náplavy, řeka, brod, průlom,
  vrch, pramen, lom…). Modely a textury jako ostatní krajina (0 A.D., CC0).
- **Navazuje na rozdělanou práci:** skály u potoka a ostrožny (landscape.md – Skály u potoka,
  ve vývoji) – ostrožna je základ typů vyvýšenina nad brodem, soutok, průsmyk a skalní meandr.
  **Průměrná krajina NPC** je nová verze terénu se skalami u potoka (návrh Clauda); ostrožny
  na ní jsou jen malé a vzácné, prémiové typy brod pod vyvýšeninou a soutok mají
  ostrožnu jistou a výraznou. Kalibrace se dělá proti této průměrné krajině.

## Co hráč vidí

- Při vstupu do hry krátké představení krajiny – jediné místo se slovy (návrh Clauda;
  „bez průvodce“ – UI jako 0 A.D. – proto jen jedna věta s ikonou typu).
- Prvky typu na mapě a minimapě (naleziště, brod, průsmyk, pramen), výběr kliknutím jako
  rudiště – panel s ikonou, co místo dává hned a co později.
- **Jak je to hotové** (návrh Clauda, 7. 11. 2026): věta se ukáže jako mizející řádek upozornění
  s ikonou typu, až je scéna připravená, jen u sídla s typem a **dokud ves není založená** (první
  vstup do sídla) – např. „Krajina rodu: Bohatá železná ruda – kovář potřebuje méně rudy –
  levnější nástroje.“; typ bez účinku hned řekne, co přijde později. Panel prvku: portrét typu
  s krátkým názvem (Bohatá ruda, Brod se stezkou…), ikona **hned** (slunce) a **později**
  (přesýpací hodiny) – texty jen v popiscích, co zatím nic nedává, je zašedlé. Klik vybere prvek jen tam, kde není nic ze vsi: uvnitř obrysu naleziště, brodu,
  ostrožny, shluku zlatých výchozů…, u prvku s osou do 8 m od osy, jinak do 12 m od bodu prvku. **Louky, les, svahy, honitba
  a brtě jsou plochy kolem vsi – vybírají se jen u bodu prvku** (brtě u úlů), jinak by klik na
  prázdnou zem nezrušil výběr; řeku a stezku vybírá voda a cesta vsi. Portréty 15 typů:
  `tools/blender/icons.py` → `public/icons/premium/<typ>.png`.

## Postup (návrh Clauda)

1. **Generátor typů** – všechny typy jako krajina a data, verze, pásmo, ukázka na `/dev/landscape`
   (výběr typu a seedu). Bez kostry: řeka, brod, průsmyk a soutok s náhodným vstupem a výstupem.
2. **Přidělení** – lidský hráč při vstupu do hry dostane typ, NPC průměrnou krajinu.
3. **Kostra světa** – řeky a stezky přes sdílenou mřížku světa ([world-skeleton.md](world-skeleton.md),
   plán `docs/superpowers/plans/2026-11-08-world-skeleton.md`).
4. **Kalibrace** typů s dnešní mechanikou, plánované křivky ostatních.
5. **Mechaniky využití** – každá vlastní návrh (rýžování, hornictví, doprava po řece, mýto,
   brtnictví, lov, kámen, vinice).

## Otevřené otázky

- Nové suroviny (med, kožešiny; zlato má od plánu 6 rýžování – gold.md) – přijdou až s mechanikou, platí do té doby „jen
  společné suroviny“?
- ~~Sdílená mřížka světa a kde začíná nový hráč~~ – hotové (vassalage.md, newcomers.md); otázky
  ke kostře jsou v [world-skeleton.md](world-skeleton.md) – Otevřené otázky.
- Kdy ve světě přijdou které mechaniky (rok hornictví, lodí, mýta…) – plán pro kalibraci.
- ~~**Hodnota zlatonosného potoka po 6. 12. 2026**~~ – přepočteno 19. 12. 2026 (návrh Clauda):
  kalibrace dřív počítala náplav jako 1 500 g vyrýžovaných za 5 let po 1 čd na gram (264 kg obilí
  za rok s vahou času). Od 6. 12. 2026 výnos klesá se zbytkem náplavu a pod prahem 0,056 g na
  člověkoden se nerýžuje ([gold.md](gold.md) – Výnos klesá se zbytkem náplavu). Hodnota se teď
  počítá rok po roce podle téhož pravidla: jeden vyučený rýžovník (214 dní sezóny) na mapě se
  středním počtem náplavů (4,5), zlato roku bez jeho práce, s vahou času – **199 kg na náplav**
  (`PLACER_KG`, `ASSET_VALUE.placerSeasonDays`); mapa se 3–6 náplavy 0,6–1,2 t místo 0,8–1,6 t,
  rozdíl dorovnají jiné assety. Cíl výhody se nemění (náplavy jsou jen asset k dorovnání).
- Hraniční průsmyk – má vyjít cennější než ostatní mapy? Přeměřeno 4. 12. 2026 – nevyjde, bez
  assetů je mezi nejchudšími mapami (Kalibrace – Změřeno – obchod z toku karavan); otázka pro
  Martina zůstává (plán mostů, Otázka 5). Zeptat se nad přeměřením (Kalibrace –
  Dálkové karavany); do té doby nic nevyrovnávat.
- ~~**Odříznutý nováček**~~ – rozhodnuto 2. 12. 2026 (Kalibrace – Odříznutý nováček): průměrná
  mapa dorovnaná assety na úroveň nivy, mezi jeho assety i úrodná černozem.

## Co je na staviteli

Tvary prvků v terénu, přesné míry a podíly, modely a textury, verze vrstev a jejich čísla,
algoritmus kostry světa, rozhraní dat – v mezích výše a determinismu krajiny.

## Rozhodnutí

| Rozhodnutí                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Kdo                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Zvýhodnění lidských hráčů krajinou – naleziště, ~~splavná řeka~~, úrodná krajina, vyvýšenina nad brodem se stezkou, průsmyk se stezkou                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Lidští hráči a NPC; NPC průměrná krajina (jako Vlkov), lidský hráč prémiovou                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Všechny prémiové krajiny stejná výhoda; výhoda může být i časová (potok hned, ložiska později)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Dřívější výhoda váží víc                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Typ přidělí hra                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Od spuštění všechny typy, nerovnost do příchodu mechanik se přijímá                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Pozdější mechaniky podle kalendáře světa; hodnota od startu hráče do roku 1500, pozdní start – prvky krajiny přizpůsobené                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Martin (20. 10. 2026), přizpůsobení návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Typ patří hráči (Začít znovu nepřelosuje), prémie patří první mapě                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Řeka a stezka kostry jsou vlastnost světa (i mapy NPC); sdílená mřížka před kostrou, do té doby místní vývojová verze                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stezka kostry je hotová dálková cesta – obchod oběma směry hned                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Průměrná krajina NPC = terén se skalami u potoka, ostrožny malé a vzácné; prémiové typy jistá výrazná ostrožna                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Navazují jen řeky a stezky (kostra světa), zbytek terénu každá mapa vlastní                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | návrh Clauda, Martin („Ano, takhle bychom to mohli udělat“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Všechny typy najednou jako krajina, využití později                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Hluboká ložiska jen zlata – název, texty a vzhled (zlaté výchozy) bez stříbra                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Martin (28. 11. 2026: „Ok“ na návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ~~Zlatonosný potok vzhledem beze změny – kontrola před spuštěním~~ – odpadá: od 2. 12. 2026 není prémiový typ, jen asset (Martin 11. 12. 2026: „takové krajiny přece už nemáme“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Martin (28. 11. 2026: „asi ok“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ~~Velmi úrodná krajina vzhledem beze změny – kontrola před spuštěním~~ – odpadá: od 2. 12. 2026 jen černozem v prémiových typech                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Martin (28. 11. 2026: „Asi ano“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Ostrožna nad brodem a nad soutokem zvětšena na ≈ 5 ha plošiny se šíjí pro předhradí – na malé by nešlo postavit hradiště                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Martin (28. 11. 2026: „Ta vyvýšenina je malá – na té nepostavím hradiště, natož město.“; „b“ na návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Představení krajiny při prvním vstupu = dokud ves není založená; plochy typu (louky, les, svahy) se kliknutím vybírají jen u bodu prvku                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | návrh Clauda (7. 11. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Účel: důvod rozvíjet se a postavit hradiště a města; NPC pasivní, drží rovnováhu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Martin (20. 10. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Další typy (železná ruda, hlína, ~~doubravy~~, ~~nivní louky~~, jižní svahy, posvátná hora, pramen, soutok, ~~přirozená pevnost~~ zrušena (Skalní meandr), ~~sůl~~, brtě, zvěř, kámen)                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | návrh Clauda, Martin („všechny typy najednou“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Společná míra čd za rok, váha času e^(−t/200 let), cíl +15 % práce prvních 100 let                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Prémie jedna na hráče (první mapa), typy kostry jen na mapách kostry, typy rovnoměrně                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stávající sídla beze změny                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Účinky hned: bohatá ruda 4 kg na kg nástrojů (rudiště na prvku, nevyčerpá se), hlína poloviční na kg keramiky, sad na svahu × 1,25                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Posvátná hora a pramen = posvátné místo vsi +10 jako háj, mezi háji a do stropů; pramen pole ani sad nesmí                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Stezka kostry ve vsi jako upravená cesta s průsekem a hotová zemská stezka oběma směry od založení                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Kostra světa podrobně ([world-skeleton.md](world-skeleton.md)); typy bez kostry jen na mapách bez kostry, typ kostry patří místu (8. 11. 2026)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Horský průsmyk – mapa ukáže jednu stranu průsmyku jako skutečné průsmyky s potokem (Vlára, Drietomica, Všerubský s Koubou): podél okraje, kudy stezka odchází, dva oblé masivy s rozsochami a bočními údolíčky, nejvyšší na okraji (asi 75–115 m nad dnem průlomu) a pokračují za něj – k okraji ani k bočním okrajům v rozích terén neklesá; mezi nimi průlom – dno údolí potoka 10–18 políček; potok pramení v průlomu a údolím teče ke kotlině vsi, dno klesá o 2–5 % (asi 30–60 m), svahy údolí oblé a zalesněné do asi 24 % (2. 12. 2026); stezka vede údolím podél potoka; ves a louky beze změny (návrh Clauda)                                   | Martin (28. 11. 2026: „Působí to hrozně nepřirozeně“; 29. 11. 2026: „Průsmyk se mi nelíbí. Koukni se na mapu, jak vypadá třeba hrozenkovský průsmyk nebo všerubský průsmyk.“; 29. 11. 2026: „Takhle to vypadá lépe, ale vadí mi, jak se pohoří zvedá z ničeho na kraji mapy. Mapa klidně může začínat zvednutým pohořím.“; 29. 11. 2026: „Furt tam je prudký sešup k okraji mapy.“; 29. 11. 2026: „Koukni se, kterými českými historickými průsmyky protéká nějaký vodní tok – většinou to byl právě ten, který vyřízl prostup mezi horami.“; 29. 11. 2026 k návrhu: „Zkus to navrhnout, uvidíme, jak to bude vypadat“), tvar návrh Clauda |
| Solný pramen zrušen – v Čechách se sůl nikdy netěžila, dovážela se                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Martin (29. 11. 2026: „Solný pramen zruš - sůl se v Česku nikdy netěžila“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Rozsáhlé nivní louky zrušeny – nedávají výhodu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin (29. 11. 2026: „V nivních loukách nespatřuju výhodu. Zrušme je.“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Doubravy a bučiny zrušeny – les i prasata jako v průměrné krajině, výhoda jen v bucích pro uhlíře                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Martin (29. 11. 2026: „Doubravy a bučiny taky zruš.“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Ostrožna nad soutokem 30–80 m nad řekou, řeka i potok v zaříznutých údolích                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Martin (29. 11. 2026: „Ta ostrožna nad soutokem mi příjde malá“ – „Jako málo vyvýšená“ – „Ať je to od 30 do 80“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Splavná řeka zrušena – splavná je každá řeka kostry (čluny, boats.md)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Martin (29. 11. 2026: „Odteď bude každá řeka splavná“)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Průsmyk má ostrožnu pro hradiště, hrad nebo město – stejná plošina ≈ 5 ha se šíjí jako u brodu a soutoku, v ústí průsmyku na straně vsi a stezky, 30–60 m nad potokem, boky oblé a zalesněné, skála jen krátká nahoře na čele k potoku (2. 12. 2026), stezka vede údolím pod ní; ostrožna je kopec předhůří a s masivem ji spojuje sedlo – krajina průsmyku stoupá od kotliny vsi postupně přes nižší kopce předhůří k masivům na okraji (návrh Clauda)                                                                                                                                                                                                  | Martin (30. 11. 2026: „V krajině s horským průsmykem, ještě musí být nějaká vyvýšenina, na které lze podle plochy postavit hrad nebo město/hradiště“; „ta ostrožna klidně může stát i dál od toho masivu se sedlem – V česku nebývají z roviny strmě vystupující pohoří, spíš se to všechno postupně zvedá od menších kopců až po největší hory“)                                                                                                                                                                                                                                                                                          |
| Průsmyk dorovná menší úrodnost horskými assety: brtě a lesní včely, hojná zvěř a kožešiny a nerosty – železná ruda, stavební kámen i zlato; velikost tak, aby dorovnala ztrátu proti průměrné mapě ze stejného seedu (míra jako u kalibrace – práce a obilí za rok; návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                        | Martin (30. 11. 2026: „protože je tam horský terén a bude tam nejspíš málo úrodné půdy, je potřeba to kompenzovat assety, ideálně horskými, tj. brtě a lesní včely, nerosty, hojná zvěř a kožešiny“; k nerostům: „Dal bych kombinaci všech tří“)                                                                                                                                                                                                                                                                                                                                                                                           |
| Honitba (typ Hojná zvěř a kožešiny i průsmyk) má účinek hned: les celé honitby (i za 1 km od vsi) uživí jelení zvěř a prasata ještě jednou a každých započatých 100 ha lišku navíc i nad mez 4 – víc masa, kůží a kožešin z lovu (wildlife.md – Honitba; návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                   | Martin (30. 11. 2026: „Ano pls“ na návrh, aby les honitby unesl víc zvěře)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Říční niva – nový typ vycházející z přirozené pevnosti (ta byla později zrušena) – splavná řeka kostry s velkými meandry, hradiště na vyvýšené terase ≈ 5 ha v jádru meandru nad povodní, brod se stezkou, soutok s potokem, lužní les a doubravy (víc prasat ze žaludů) na černozemi; buk ne (návrh Clauda)                                                                                                                                                                                                                                                                                                                                             | Martin (30. 11. 2026: „pojďme tuhle krajinu vzít jako základ pro krajinu říční nivy“; „ta niva tak úplně nenahradí přirozenou pevnost, jen z ní vychází“; „Asi by tam měl být i soutok s nějakým potokem“; k lužnímu lesu místo buku: „udělej to jak jsi řekl“; „tenhle typ krajiny má simulovat Libici nebo velkomoravské Mikulčice“)                                                                                                                                                                                                                                                                                                     |
| Říční niva má víc meandrů (5–7 ohybů), 1–2 slepá ramena s poloostrovem uvnitř a na třetině map ostrov 3–6 ha z proražené smyčky, jádro nad povodní, navíc k plošině na meandru (počty a velikosti návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                          | Martin (30. 11. 2026: „v té nivě by ještě mohl být na některých mapách ostrov v řece – dostatečně velký, aby se na něm dalo něco postavit“; „Přibýt. Těch meandrů by tam mělo být víc, také by tam měly být poloostrovy kvůli slepým ramenům. Pokud bude ostrov, tak prostě ubere plochu meandrům“)                                                                                                                                                                                                                                                                                                                                        |
| Skalní meandr – nový typ na kostře (místo brodu): řeka v údolí 40–80 m hlubokém s 3–5 zaklesnutými meandry, v jedné smyčce skalní ostrožna s plošinou ≈ 5 ha 30–50 m nad řekou a šíjí, soutok s potokem pod ostrožnou, stezka sejde údolím potoka a přebrodí potok i řeku (čísla návrh Clauda); jestli nahradí vyvýšeninu nad brodem, dořešíme později                                                                                                                                                                                                                                                                                                   | Martin (30. 11. 2026: „Pojďme vytvořit krajinu s meandry, kde však v jednom z meandrů bude vyvýšenina – jako třeba Český Krumlov, Rožmberk, Loket apod. Ať je v té krajině i soutok s menším tokem … Součástí bude i brod přes řeku (případně i přes ten potok), kudy vede obchodní stezka“; k nahrazení vyvýšeniny nad brodem: „Asi ano, ale to dořešíme až později“) Název: Martin 1. 12. 2026 – „Skalní meandr zní dobře.“                                                                                                                                                                                                              |
| Přirozená pevnost zrušena – nahrazuje ji Skalní meandr (jistá ostrožna nad zaříznutým meandrem; sdílený kód ostrožny zůstává)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Martin 1. 12. 2026: „Skalní meandr zní dobře. Tím pádem můžeš asi odstranit přirozenou pevnost“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Soutok dvou toků – rovina s loukami u soutoku ≈ 300–500 m široká (proti proudu 100–200 m), ostrožna ≈ 5 ha 30–80 m nad řekou jako masiv Skalního meandru (zalesněné boky, skála jen u řeky, šíje hřbetem do vrchoviny), mírně zvlněná vrchovina s poli, zalesněné svahy údolí bez stěn, přítok jako menší řeka; ostrožna jen v klínu mezi řekou a přítokem, plošina tak daleko od vody, aby bok k řece byl zalesněný (návrh Clauda); protější břeh neplatí – Martin 1. 12. 2026: „Ostrožna na protější straně jako závist vypadá divně, to odstraníme. Měla by to být ostrožna rámovaná z jedné strany tokem řeky a z druhé strany tokem jejího přítoku“ | Martin 1. 12. 2026: „Hele představuju si to podobně jako soutok Berounky s Vltavou, Sázavy s Vltavou nebo jako Nižbor - aby nad soutokem byla nějaká ostrožna, ale i dost krajiny na hospodaření“; k návrhu: „zkusme to“                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Soutok dvou toků – plošina různě velká, ze seedu ≈ 1–12 ha (malý hrad až celé hradiště s předhradím, malé i velké zhruba stejně často, čísla návrh Clauda); kontrola typu: plošina aspoň 80 % plochy podle losu a od vsi na ni vede cesta vozem (sklon nejvýš 10 %, voda jen brodem); svahy mimo plošinu bez podmínky                                                                                                                                                                                                                                                                                                                                    | Martin 1. 12. 2026 na otázku, jestli přidat do kontroly typu, že se vozem od vsi na plošinu dostaneš: „Ano. Také by plošina měla být různě velká - někdy se na ní vejde celé hradiště, jindy jen malý hrad. Ostatní svahy mimo plošinu jsou optional“                                                                                                                                                                                                                                                                                                                                                                                      |
| Skalní meandr a soutok – česká údolí, ne kaňony: svahy údolí jako zalesněné esovky (meandr nejvýš 3,3 / 4,2 / 2 m na políčko, soutok 3), skála jen v krátkých úsecích nad vodou (výchozy na nárazovém břehu, skalní úseky masivu s patou do 6–12 políček od vody), stěny údolí jen na strmém pásu; obrys plošiny, šíje a výšky beze změny                                                                                                                                                                                                                                                                                                                | Martin 2. 12. 2026: „Ještě to vylpši, česká údolí nebývají tak strmé kaňony“ (čísla návrh Clauda); výsledek: „Jo tohle už vypadá hezky“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Horský průsmyk – česká údolí, ne kaňony: údolí potoka širší (dno 10–18 políček) se zalesněnými svahy do ≈ 0,24 m/m, masivy 75–115 m se svahy ≈ 0,19 m/m, předhůří končí oblým svahem, ostrožna s oblými zalesněnými boky a krátkou skálou 8–15 m jen nahoře na čele k potoku, plošina bez kolmé stěny za ní; průsmyk na neprůchodné stěny nespoléhá (sráz jen na čele ostrožny a ve stěně lomu); výška plošiny 30–60 m, plocha ≈ 5 ha a kontrola typu beze změny                                                                                                                                                                                         | Martin 2. 12. 2026: „Ještě to vylpši, česká údolí nebývají tak strmé kaňony“ (čísla návrh Clauda); výsledek: „Jo tohle už vypadá hezky“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Prémiové jsou jen čtyři typy – horský průsmyk, říční niva, Skalní meandr, soutok dvou toků; ostatní dřívější typy jsou zásoba assetů (návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Martin 2. 12. 2026: „Považujme za prémiové ty 4 typy. Teď jen musíme navrhnout kalibraci - aby při generování každá z těch map dostala takové množství assetů, aby si ty mapy byly rovnocenné“                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Vyvýšenina nad brodem a posvátná hora zrušeny – tvary krajiny, ne assety; brod kostry dostávají niva a Skalní meandr                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Martin 2. 12. 2026 „Považujme za prémiové ty 4 typy“, návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Posvátné místo (pramen) a teplé jižní svahy zrušeny; víno později – na jižním svahu dvojnásobný výnos, jižní svahy vznikají na mapě samy, nejsou asset                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Martin 2. 12. 2026 „Vynech posvátní místo - to vůbec nebudeme řešit - teplé jižní svahy - až příjde víno …“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Lužní les a doubravy patří k tvaru nivy (niva vždy, jiný typ nikdy), ne do zásoby assetů                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Martin 2. 12. 2026 „lužní les vynech - ten je jenom na nivě“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Zásoba assetů: brtě, honitba, zlatonosný potok, hluboké zlato, lom, železná ruda, keramická hlína; krajina nese seznam assetů s velikostí, asset, který se nevejde, se nepoloží; do kalibrace průsmyk své horské assety, ostatní žádné                                                                                                                                                                                                                                                                                                                                                                                                                   | návrh Clauda, 2. 12. 2026                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Černozem: niva celá, Skalní meandr a soutok na plochých místech (sklon ≤ 5 %) mimo plošinu, průsmyk žádná – +15 bodů úrodnosti                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin 2. 12. 2026, čísla návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Kalibrace: hodnota každé mapy při generování (kg obilí za rok – úrodná půda za celou mapu, louky, les, voda, obrana plošiny, obchod, assety), cíl stejný pro všechny mapy, rozdíl dorovná losovaná směs assetů                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin 2. 12. 2026: „úrodná půda v dosahu vsi - ne, musí se počítat úrodná půda za celou mapu“; „Ano, mapa s malou plošinou má dostat víc assetů“ (zbytek návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Obrana plošiny = jak krátkou hradbou se uzavře; přírodní hradba je neprůchodný svah a řeka bez brodu; hradba smí končit na neprůchodném terénu                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin 2. 12. 2026: „Samozřejmě. Sám jsi řekl, že vojsko přes řeku neprojde“; „Ano, samozřejmě“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Cíl dorovnání = medián nivy bez assetů (~~25 700~~ 24 700 kg obilí ročně od 4. 12. 2026 – obchod z toku karavan); mapa pod cílem dostane losem směs assetů v mezích velikosti, zlato nejvýš 30 % rozdílu, lom se na nivě, meandru a soutoku nelosuje                                                                                                                                                                                                                                                                                                                                                                                                     | Martin 2. 12. 2026: „Ideálně na nivu“ (čísla, strop zlata a lom návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Odříznutý nováček: průměrná mapa dorovnaná assety na úroveň nivy (stejná zásoba, strop zlata, pravidla míst); umístění do světa krajinu nemění                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin 2. 12. 2026: „Ok, v tom případě to udělejme jak říkáš, použijme průměrnou mapu dorovnanou assety“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Úrodná černozem je asset jen odříznutého nováčka (10–80 ha na rovině mimo les); prémiovým typům patří k tvaru                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Martin 2. 12. 2026: „Jinak v tomto případě mezi assety patří i úrodná černozem“ (meze návrh Clauda)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Podíly typů ve světě: průsmyku nejméně, Skalního meandru zhruba jako soutoku                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Martin 2. 12. 2026: „Nejméně by mělo být průsmyku. Skalního meandru by mělo být víceméně stejně jako soutoku“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Niva a Skalní meandr i na řece bez obchodní stezky – brod zůstane vesničanům; obchodní stezka je u nich asset z kostry (velikost = objížďka v mapách), na řece bez stezky obchod dorovnají jiné assety                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Martin 2. 12. 2026 na otázku „Můžou niva a meandr stát i na řece bez obchodní stezky?“: „Ano, dejme u nich stezku jako jeden z assetů“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Řeka v ohybu (vtok a výtok ne na protějších stranách) jen soutok, brod v ohybu bez sídla hráče – jen při umístění nového sídla, uložená sídla beze změny                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | návrh Clauda 3. 12. 2026 – oprava: tvar nivy a meandru se do ohybu často nevejde (world-skeleton.md – Řeka v ohybu jen soutok)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Hodnota assetu od roku, kdy ho hra opravdu využívá: ruda a hlína jako prodej hřiven a keramiky od začátku (čistě podle pravidel kováře a hrnčíře), lom od roštové hradby (rok 790), hluboké zlato od roku 1100                                                                                                                                                                                                                                                                                                                                                                                                                                           | Martin (4. 12. 2026: „Já měl za to, že hřivny jsou zboží jako každé jiné“; „Hlubinné zlato dej od roku 1100“), čísla návrh Clauda                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
