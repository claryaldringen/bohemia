# Víno – vinice a jižní svahy

Stav: **ve hře** – schváleno, Martin 3. 12. 2026 rozhodl otevřené otázky 1–11 po jedné (Rozhodnutí); ověřeno na dvou letech vsi 4. 12. 2026.
Zadání a rozhodnutí jsou Martinova (citace níž), čísla a podrobnosti návrh Clauda. Navazuje na [jabloňový sad](orchard.md) (víceletá výsadba po
čtvercích – nejbližší obdoba), [pole](fields.md), [stravu](diet.md), [štěstí](happiness.md),
[trhy](markets.md), [vazalství](vassalage.md) a [prémiové krajiny](premium-landscapes.md)
(Kalibrace – teplé jižní svahy, Kalendář světa).

## Zadání od Martina

- 2. 12. 2026 (u kalibrace prémiových krajin): „**až příjde víno, bude mít na jižním svahu
         dvojnásobný výnos než jinde. Jižní svah však není asset - vytvoří se na mapě "náhodně"**“ –
         teplé jižní svahy jako prémiový prvek tím zanikly ([prémiové krajiny](premium-landscapes.md) –
         Kalibrace).
- 3. 12. 2026: „**Udělej lodě a víno**“.
- 20. 10. 2026: „**Kalendář světa**“ – pozdější mechaniky přicházejí ve světě v určitém herním roce
          pro všechny ([prémiové krajiny](premium-landscapes.md) – Kalibrace).
- 2. 12. 2026 k neprůchodnému svahu (`CLIMB_SLOPE` 0,30 – `landscape/steep.ts`): „**Pěšina by na
         takovém svahu neměla jít postavit. Takže ani vesničané ne**“.

## Proč

Víno je první plodina, u které rozhoduje **tvar krajiny u vsi**: stejná práce dá na jižním svahu
dvakrát víc než na rovině. Hráč hledá svah, který ves uživí jinak, než polem, a vinice je práce na
léta dopředu jako sad – roky nic, pak úroda každý rok. Víno se nekazí jako jablka (návrh Clauda –
otázka 5), takže je to zboží na trh a pro pána, ne jen jídlo na zimu.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** vinice roste všude, na jižním svahu dá dvakrát víc (Martin).
- **Cíl:** jižní svahy nejsou asset – vzniknou na mapě samy z terénu (Martin); generátor krajiny
  ani vrstvy se nemění.
- **Cíl:** víno přijde ve světě v určitém roce pro všechny (Martin – Kalendář světa; rok otázka 4).
- **Ne-cíl (teď):** odrůdy, kvalita ročníku, mráz a počasí (až s [pohromami](disasters.md) jako
  u polí), kůly a dřevo na ně, pivo a medovina, krčmy, vinné desátky a horenské právo.
- **Anti-cíl:** víno jako náhrada chleba – energie má málo, je to radost a zboží.
- **Anti-cíl:** vinice jako asset, který by se musel kalibrovat (Martin – není asset).

## Rešerše (krátce)

- **Kdy a kudy:** Čechy a Morava za římskou hranicí poznaly vinařství **až v 9. století** – Morava
  od jihu z Podunají (velkomoravské vinařské nože, zlomek amfory z Mikulčic – dovoz vína), Čechy
  nejspíš od Franků; šířila ho přemyslovská knížata (Sláma 2016, s. 373, 377). Nejstarší semena
  pěstované révy v Čechách jsou z hradišť – Pražský hrad, Žatec, Mělník, Libice; ojedinělý nález
  z Lovosic z 8. století je spíš dovoz (Sláma, s. 377). Pověst: Svatopluk poslal Bořivojovi sud
  vína k narození syna (Hájek klade do roku 892, novější podání ≈ 875) a Ludmila založila vinice
  u Mělníka (Sláma, s. 376; Wikipedie). Na Pálavě byl už ve 2. století u římské základny 10. legie nůž na řez révy (Wikipedie), ale souvislá tradice odtud nevede.
- **Písemně:** vinice knížat znají už nejstarší václavské legendy (10. století – Crescente fide:
  Václav se sluhou v noci češe hrozny a „lisovali víno v lisu“ na mši); od 11. století kníže daruje
  vinaře s půdou klášterům a kapitulám (Sláma, s. 375, 377; Litoměřice 1057 – Wikipedie, Opatovice
  1073 – ves s vinicí a dvěma vinaři, zakládací listina); první listiny o založení vinic až ve 2. polovině 12. století (Vyšehrad – Sláma, s. 375). Místní jména Vinařice a Úherce (vinaři
  z Uher) u Mladé Boleslavi a Loun (Sláma, s. 377).
- **Kdo pil:** víno bylo zprvu drahý nápoj knížat a družin; Břetislavovy dekrety (1039) trestají
  krčmáře – víno nejspíš už pili i prostí lidé (Sláma, s. 378), pivo bylo levnější. Mešního vína
  bylo potřeba málo proti vínu na stole (Sláma, s. 375). Rozkvět vinařství až ve 14.–16. století
  (Karel IV. podporoval pražské vinice a zakázal dovoz cizích vín – Wikipedie); Vídeň vyvezla roku
  1445 ≈ 140 000 hl vína (Wien Geschichte Wiki) – víno bylo velké obchodní zboží.
- **Poloha:** vinice na osluněných svazích nad řekami – Mělník, jižní svahy pod Pražským hradem
  (jamky po vinici z vrcholného středověku – Sláma, s. 375), Pálava.
- **Výnos:** středověká čísla pro Čechy nejsou; z 18. století **8,5–14 věder z jitra** (Bzenec
  1780–1785 8,5; Vrbice podle josefínského katastru 2 663 věder z 282 jiter ≈ 9,4; Schams
  v Ottově slovníku 12–14; Praha 1737 ≈ 9) – s vědrem 56,6 l a jitrem 0,5755 ha **≈ 8–14 hl
  vína/ha**. V polovině 19. století nejvýš ≈ 40 hl/ha při ≈ 20 000 keřů/ha (wein.plus), dnes
  40–60 hl/ha.
- **Práce:** burgundská míra vinice _ouvrée_ (4,285 a) je plocha, kterou jeden člověk za den okope
  – **jedna okopávka hektaru ≈ 23 člověkodní**; okopávalo se víckrát do roka. Ve Švýcarsku 1930
  ≈ 3 300 hodin na hektar ročně (egusphere 2025) – vinice byla nejpracnější kultura vůbec.
  Pro srovnání obilí ve hře 149 (s nástroji 88) člověkodní na osetý hektar ([pole](fields.md)).
- **Mladá vinice:** první hrozny ve 3. roce, plná úroda ve 4.–5. roce (běžná vinohradnická praxe;
  učebnice člení péči na „mladou vinici“ do 3. roku – obsah knihy na obalkyknih.cz). Staré keře
  se obnovovaly hřížením (položený výhon zakoření) – vinice tak nemusela stárnout jako sad.
- **Lis a sklep:** hrozny se šlapaly v kádích a lisovaly (lis už v legendě 10. století), víno
  kvasilo v sudech ve sklepě.
- **Energie:** víno s ≈ 9 % alkoholu ≈ 550 kcal/l ≈ **0,16 kg obilí** (obilí 3 400 kcal/kg –
  [strava](diet.md)). Řehole sv. Benedikta (kap. 40) dává mnichovi hemínu vína denně (odhady
  ≈ 0,25–0,5 l).

## Pravidla

### Kdy víno přijde

- **Kalendář světa** (Martin): vinice jde stavět od určitého herního roku **pro všechny**. Rok
  **850** (Martin 3. 12. 2026: „850“; réva přišla do Čech v 9. století – Rešerše). Do té doby
  vinice v nabídce staveb není. Kdo začne po tomto roce, sází hned.
- **Od 4. 12. 2026 novinka** (Martin: „Udělej šíření po mapách“ – [novinky](discoveries.md)): rok 850 je
  prostřední rok vzniku vinic; ves je pozná podle své mapy, do té doby je vinice zašedlá
  s důvodem „Zatím neznámé“.
- Hodnota mapy ([prémiové krajiny](premium-landscapes.md) – Kalibrace) jižní svahy nepočítá –
  nejsou asset (Martin), vzniknou na každé mapě, kde je kopec.

### Vinice jako stavba

- **Staví hráč** po čtvercích **jako sad** (návrh Clauda – obdoba sadu, Martin u sadu: „Bude se
  stavět stejně, jako pole“): políčka 15 × 15 m, louka i les (vyklučí se za sazbu lesa), na pole
  smí (pole se zmenší), natáčí se, umístění a ovládání jako u sadu ([sad](orchard.md) – Pravidla).
  Vinici zakládá i správce sám – jen na svahu ke slunci a s prací, která zbude po polích (Martin 3. 12. 2026: „ano“).
  Správce ji sází od roku vinic na své mapě, v okně výsadby, jen když ves unese roční práci všech
  vinic (130 čd/ha) a po volných políčkách (návrh Clauda).
- **Čtverec na neprůchodném svahu vinicí být nemůže** – vesničan na něj nevyleze (Martin 2. 12. 2026; bod mřížky sklonu ve čtverci nad `CLIMB_SLOPE`).
- **Výsadba** (návrh Clauda, odhad – nedohledáno): **200 člověkodní/ha** (jamky pro ≈ 8 000 keřů,
  sazenice, kůly) + překážky jako u pole; sází se **duben–květen**, v pořadí práce jako výsadba
  sadu. Sazenice nic nestojí (jako jabloně sadu).
- **Růst:** 1. a 2. rok bez hroznů, **3. rok třetina, 4. rok dvě třetiny, od 5. roku plná úroda**
  (návrh Clauda podle Rešerše). Rok vinice od 1. 3. jako u sadu.
- **Vinice nestárne** (návrh Clauda): staré keře obnovuje péče hřížením (je v řezu) – žádná obnova
  ani dožití jako u sadu.

### Jižní svah – dvojnásobná úroda

- **Martin:** čtverec vinice na jižním svahu dá **dvakrát víc** než čtverec jinde; jižní svahy
  vzniknou z terénu samy.
- **Jak se pozná** (návrh Clauda): každý čtverec zvlášť, ze středu čtverce a výšek krajiny
  (jako `slopeAtWorld`, navíc směr spádu):
  - **svah** – sklon aspoň **5 %** (0,75 m na 15 m – jako dřívější teplé jižní svahy,
    [krajina](landscape.md) – Typy půdy a lesa) a pod neprůchodným svahem `CLIMB_SLOPE` (0,30)
    – otázka 3,
  - **jižní** – směr spádu nejvýš **45°** od směru ke slunci (jako dřívější teplé jižní svahy –
    `SUN_RAYS`) – svah ke slunci, jak ho hráč vidí ve scéně, ne jih podle mapy (Martin 3. 12. 2026:
    „ok, tak dáme a, aspoň to bude sedět s ostatní flórou“; slunce svítí od +x, +z – scene.md).
- Jen dvě hodnoty – ×2, nebo ×1; žádné stupně podle sklonu ani severní svahy horší (Martin řekl
  jen dvojnásobek). Výšky krajiny se po spuštění nemění, takže čtverec zůstane jižní navždy;
  krajina, vrstvy ani zlaté otisky se nemění.
- Jedna vinice může mít čtverce jižní i ostatní – úroda se sčítá po čtvercích.

### Práce a úroda

- **Úroda** (návrh Clauda podle Rešerše): plná úroda na jižním svahu **12 hl vína/ha** (1 200 l),
  jinde **6 hl/ha** (Martin – na jižním svahu dvojnásobek). Čísla z 18. století (8–14 hl/ha) jsou
  z vinic na osluněných svazích, kam se vinice zakládaly, takže odpovídají jižnímu svahu (Martin 3. 12. 2026 k původním 20 hl/ha na jižním svahu: „20 hl na hektar, to by byla kurva dobrá
  vinice :D“). Úrodnost půdy se nepoužívá a vinice ji nevyčerpává (jako
  sad – réva roste i na chudé půdě).
- **Práce za rok** (návrh Clauda – Rešerše, ouvrée), sezónní práce v rozdělení práce vsi, dražší
  se vzdáleností od obydlí jako polní práce:

  | práce             | kdy          | člověkodní/ha                     |
  | ----------------- | ------------ | --------------------------------- |
  | řez (a hřížení)   | březen       | 15                                |
  | kůly a vázání     | duben–květen | 15                                |
  | okopávka 3×       | duben–srpen  | 70 (3 × 23)                       |
  | vinobraní a odnos | září–říjen   | 12 při plné úrodě (jižní svah 24) |
  | lisování a sudy   | říjen        | 3 při plné úrodě (jižní svah 6)   |
  | **celkem**        |              | **115** (jižní svah 130)          |

  Vinobraní a lisování poměrně k úrodě (1 000 l ≈ 1,4 t hroznů, sběrač ≈ 100 kg za den).
  Den práce ve vinici dá mimo jižní svah ≈ 5 l vína, na jižním svahu ≈ 9 l.

- **Nedodělaná práce:** péče nic nezhorší (jako u sadu); hrozny, které se nesklidí do konce října,
  zůstanou na keřích – práce na ně nepadla (Martin 22. 11. 2026 u jablek: „Pokud jablka zůstanou
  na stromech, je to ok“). Napřed vinobraní, pak setí ozimu (Martin 3. 12. 2026: „ano“).

### Zpracování

- Hrozny se nosí do vsi a **šlapou a lisují** v rámci práce lisování; **víno přibude do zásob vsi
  hned** – kvašení se nepočítá (návrh Clauda). Lis ani sklep nejsou stavby – šlape se v kádích u domů
  (Martin 3. 12. 2026: „Jak navrhuješ“); lis může přijít později jako humno (výhoda, ne podmínka).
- **Víno se nekazí** (návrh Clauda – v sudech ve sklepě vydrželo; obdoba medu) – hromadí se.
  Jinak by podle Martina nedávalo smysl ho sklízet víc, než ves vypije (práce, která shnije).

### K čemu víno je

Martin 3. 12. 2026: „Nějaké malé množství vína je potřeba kvůli přijímání. Pak ať víno pije hlavně
nobilita a směrem k prostéímu čoověku méně“.

- **Přijímání** (Martin): pokřtěná ves s kostelem a knězem ([kostely](churches.md)) spotřebuje
  na mši a přijímání malé množství vína – návrh Clauda: **≈ 10 l za rok na kostel** (neděle
  a svátky). Má přednost před pitím. Když ho ves nemá a sehnat nejde, nekoná se přijímání – bez postihu (Martin 3. 12. 2026: „ok“).
- **Pití podle postavení** (Martin – hlavně šlechta, k prostému člověku méně; čísla návrh Clauda),
  dokud víno je:

  | kdo                             | příděl na dospělého denně |
  | ------------------------------- | ------------------------- |
  | rod vojvody a správce (šlechta) | 0,5 l                     |
  | ostatní vesničané               | 0,1 l (≈ neděle a svátky) |
  | otroci                          | 0,05 l                    |

  Když vína nestačí, dostanou napřed kostel, pak šlechta, pak vesničané, nakonec otroci.
  Energie 0,16 kg obilí na litr se počítá do jídla ([strava](diet.md)). Štěstí **+2** jako med
  ([štěstí](happiness.md)), dokud víno dostávají i vesničané (návrh Clauda). Vlkov s 20 dospělými,
  z toho 4 z rodu vojvody, vypije ≈ 1 300 l za rok – úrodu ≈ 1,1 ha vinice na jižním svahu.

- **Zbytek** se hromadí ve vsi (nekazí se) a jde **na trh** ([trhy](markets.md)) jako nové zboží;
  výchozí hodnota **0,5 kg obilí za litr** – den práce ve vinici na jižním svahu pak vydělá ≈ 4,6 kg
  obilí, zhruba jako den tesaře (`TRADE_GOOD_VALUES` – dřevěné nářadí), jinde ≈ 2,6 kg – vinice se
  vyplatí hlavně na jižním svahu; cenu pak hýbe nabídka a poptávka (Martin). **Cizí kupci** na stezce víno
  kupují i prodávají (Martin 3. 12. 2026: „Obojí. S křesťanstvím je nezbytné alespoň malé množství
  vína kvůli přijímání“) – pokřtěná ves bez vinice si víno na přijímání koupí od kupců nebo na
  trhu.
  **Kupec veze 180 l** (celá mince za výchozí cenu) a víno i shání; ves sama shání jen víno na
  přijímání (k pití nekupuje) a kupuje ho **za celé mince** – Martin 4. 12. 2026 na otázku, jestli
  koupit aspoň za celou minci, nebo cenu určit tržně: „První. Ale zároveň cena musí být daná
  tržně.“ Litr tedy stojí podle ceny na trhu vsi, ne podle pevné sazby (návrh Clauda).
- **Dávky pánovi:** víno je makrokomodita – vazal ho smí odvádět pánovi jako obilí nebo kámen
  ([vazalství](vassalage.md); Martin 3. 12. 2026 na otázku „Vazal z vinné vsi chce pánovi místo
  500 kg obilí posílat 1 000 litrů vína“: „ano“).
- **Převoz:** víno se nese a veze jako jiné zboží – 1 l ≈ 1 kg (návrh Clauda).

### Co hráč vidí

Návrh Clauda, jako v 0 A.D. bez popisků:

- Vinice v mřížce staveb vedle sadu (od roku příchodu vína). **Při umisťování má plocha barvu
  podle úrody** (Martin 3. 12. 2026: „Při vysazování vinicě chci, aby ta plocha měla žlutou či
  zelenou barvu podle úrody. Červená samozřejmě bude tam, kde vinice nejde vysadit vůbec“):
  zelená = svah ke slunci (dvojnásobná úroda), žlutá = jinde (běžná úroda), červená = vinice tam
  nejde (neprůchodný svah, voda, stavba…). Barví se po čtvercích, jedna vinice může mít zelené
  i žluté čtverce.
- Ve scéně řady keřů na kůlech po vrstevnicích, v září hrozny, při vinobraní lidé s putnami.
  Grafika CC0 nebo z 0 A.D. (CLAUDE.md – Scéna).
- Víno v zásobách jako ikona sudu s litry; klik na čtverec ukáže stáří, úrodu a jižní svah.

## Ověření (4. 12. 2026)

Dva roky vsi s vinicí (`buildings/__tests__/vineyard-years.test.ts`, pomalé testy): ves na krajině
s kopcem, kterou 12 let řídil správce (10 lidí, z toho 4 dospělí), dostane od hráče v únoru 857
starou vinici vysazenou v dubnu 851 – 42 čtverců po 225 m² (0,95 ha), z toho 22 na svahu ke slunci,
většinou na polích –, novou vinici o 6 čtvercích k výsadbě, kostel s knězem, otroka a dvoukolák.

- **Úroda:** čtverec na svahu ke slunci dá za rok **27 l**, jinde **13,5 l** (12 a 6 hl/ha).
  Stará vinice vylisovala oba roky **864 l** (594 l ze svahu ke slunci), nová vinice ve 2. roce
  jen péči, hrozny až od 3. roku.
- **Práce vinice:** výsadba nové vinice 27 čd (17. 4.–3. 5.), péče 95 čd (2. rok i s novou vinicí
  109 čd) – až po polích, v květnu a červnu –, vinobraní s lisováním 22 čd za rok; den práce dá na
  svahu ke slunci ≈ 9 l vína, jinde ≈ 5 l. Vinobraní trvalo 6–7 dní na začátku září, ozim se pak
  sel do začátku října – během vinobraní seje jen rod vojvody (pomoc se setím, [lord](lord.md)).
  Dvoukolák první rok převzal odnos hroznů (5,4 čd, čtvrtina vinobraní), druhý rok voli orali pod
  ozim a vůz stál (vozy táhnou jen voli, kteří neorají).
- **Pití a přijímání:** do prvního vinobraní víno chybí – přijímání se nekoná, štěstí z vína nic.
  Pak pije 6 dospělých: vojvoda se ženou 1 l denně, 3 vesničané (i kněz) 0,3 l, otrok 0,05 l –
  **493 l za rok** a **10 l na přijímání**; od září 857 do poloviny února 859 ves vypila 720 l
  a na přijímání šlo 15 l. Panel předpoví zítřejší pití a přijímání na litr přesně. Když vína
  nestačí, dostane napřed přijímání, zbytek šlechta.
- **Štěstí:** víno přidá +1 (6 pijáků z 12 jedlíků – děti nepijí), po narození dítěte 0,92;
  plných +2 jen ves bez dětí.
  Štěstí z vína zůstává po pijácích (Martin 5. 12. 2026 na otázku, zda víno přidá štěstí jen tomu, kdo pil (ves s dětmi pak plných +2 z vína nemá): „Ano, ale u dětí by to mělo jít dorovnat jinak - děti např. upřednostňují med“); děti dorovná med – když medu není dost pro
  všechny, dostanou ho napřed děti ([strava](diet.md) – Med).
- **Zásoba a trh:** víno se nekazí – přibývá jen lisováním, ubývá jen pitím a přijímáním. Za dva
  roky zbylo **994 l**, roční potřeba je 503 l, na trh ves nabízí **490 l** (≈ 245 kg obilí);
  víno neshání.
- Dopočet po dnech i po náhodných kouscích (i přes 1. 3., 1. 9. a 1. 11.) dá týž stav jako vcelku;
  nikde NaN ani záporná zásoba. Táž ves bez vinice (s kostelem a knězem) nemá po víně stopu
  a znalost vinice sama stav nezmění. Vlkov (bez vinice) se nezměnil – zlatý otisk vsi.

Ověření nenašlo chybu v pravidlech vína.

## Otevřené otázky

Seřazené podle důležitosti; každá samostatně, probírat po jedné.

1. ~~**K čemu víno ve vsi je.**~~ – rozhodnuto 3. 12. 2026 (K čemu víno je): malé množství na
   přijímání, pak pije hlavně šlechta a k prostému člověku méně.
2. ~~**Odkud svítí slunce na jižní svah.**~~ – rozhodnuto 3. 12. 2026: svah ke slunci, jak ho hráč
   vidí ve scéně (Jižní svah – dvojnásobná úroda).
3. ~~**Jak strmý musí svah být.**~~ – rozhodnuto 3. 12. 2026 („ok, jak navrhuješ“): svah od 5 %
   (75 cm na 15 m) až po `CLIMB_SLOPE`.
4. ~~**Kdy víno ve světě přijde.**~~ – rozhodnuto 3. 12. 2026: rok 850 pro všechny.
5. ~~**Lis a sklep.**~~ – rozhodnuto 3. 12. 2026 („Jak navrhuješ“): bez staveb, víno se nekazí.
6. ~~**Víno pánovi.**~~ – rozhodnuto 3. 12. 2026 („ano“): víno je makrokomodita dávek.
7. ~~**Vinobraní, nebo setí.**~~ – rozhodnuto 3. 12. 2026 („ano“): napřed vinobraní, jako jablka.
8. ~~**Sází vinici správce sám.**~~ – rozhodnuto 3. 12. 2026 („ano“): jen na svahu ke slunci a jen
   s prací, která zbude po polích.
9. ~~**Kupci a víno.**~~ – rozhodnuto 3. 12. 2026: kupci víno kupují i prodávají („Obojí. S
   křesťanstvím je nezbytné alespoň malé množství vína kvůli přijímání“).
10. ~~**Víno na mši.**~~ – rozhodnuto 3. 12. 2026: kostel malé množství na přijímání potřebuje
    (K čemu víno je).
11. ~~**Kostel bez vína.**~~ – rozhodnuto 3. 12. 2026 („ok“): bez postihu – kostel si víno koupí,
    jakmile ho kupci nebo trh nabídnou; do té doby se nekoná přijímání.

## Navazuje

- [Sad](orchard.md) – umístění, ovládání, rok od 1. 3., výsadba v pořadí práce; vinice je jeho
  obdoba bez dožití a obnovy.
- [Pole](fields.md) – stavba po čtvercích, překážky, pořadí práce (otázka 7).
- [Strava](diet.md) a [štěstí](happiness.md) – pevný příděl a +2 jako med (otázka 1).
- [Trhy](markets.md) a [obchod](trade.md) – nové zboží `TRADE_GOOD_VALUES`.
- [Vazalství](vassalage.md) – makrokomodity (otázka 6).
- [Správce](steward.md) – zakládá vinici sám (otázka 8).
- [Prémiové krajiny](premium-landscapes.md) – jižní svahy nejsou asset; kalendář světa.
- [Krajina](landscape.md) – `CLIMB_SLOPE`, `SUN_RAYS`; generátor se nemění.

## Zdroje

- Sláma, J. 2016: „… pivo cělo imam…“ Pěstování a konzumace vína v raném středověku.
  Praehistorica 33/1–2, s. 373–379 –
  <https://karolinum.cz/data/clanek/5751/Praehist_33_1-2_0373.pdf>
- Wikipedie – Vinařství v Česku: <https://cs.wikipedia.org/wiki/Vinařství_v_Česku>
- Zakládací listina Opatovic 1073 (MUNI):
  <https://is.muni.cz/el/phil/jaro2023/HIAb06b/um/Zakladaci_listina_Opatovic.pdf>
- Výnosy 18. století: Bzenec <https://www.starybzenec.cz/vinarstvi/>, Vrbice
  <https://www.vinarivrbice.cz/historie>, Ottův slovník naučný – Čechy, Vinařství
  <https://cs.wikisource.org/wiki/Ottův_slovník_naučný/Čechy/Vinařství>, Praha 7
  <https://www.praha7.cz/temata/verejny-prostor/spolecne-pro-trojskou-kotlinu/vinice/>
- Výnos 19. století a dnes: <https://glossary.wein.plus/yield-per-hectare>
- Ouvrée 4,285 a: <https://jockovino.com/2010/08/10/vineyard-measurement-medieval-and-modern/>
- Práce 1930 a řady výnosů 1416–1988:
  <https://egusphere.copernicus.org/preprints/2025/egusphere-2025-3242/egusphere-2025-3242.pdf>
- Vídeň 1445: <https://www.geschichtewiki.wien.gv.at/Weinbau>
- Mladá vinice (obsah učebnice): <https://obalkyknih.cz/file/toc/281460/pdf>

## Rozhodnutí plánu (návrh Clauda, 3.–4. 12. 2026)

Drobnosti, které Martin neřekl a návrh je potřeboval doplnit; ve hře jsou tak, jak stojí tady.

1. **Péče je jedna práce březen–srpen** (řez, kůly, okopávka = 100 čd/ha) a **lisování je součást
   vinobraní** (září–říjen, 15 čd/ha, na svahu ke slunci dvojnásobek); víno přibývá poměrně
   k hotové práci vinobraní. Co se do 1. 11. nesklidí, zůstane na keřích.
2. **Pořadí dne:** vinobraní hned za jablky, před setím ozimu; péče za péčí o sad.
3. **Svah ke slunci** se čte ze středu čtverce (sklon aspoň 5 %, spád nejvýš 45° od slunce);
   při umisťování zelená = svah ke slunci, žlutá = jinde, červená = nejde. Barva podle úrody
   přebije oranžovou výstrahu záboru pole, text výstrahy zůstane u kurzoru.
4. **Před rokem vinic** je vinice zašedlá s důvodem „Zatím neznámé“ a správce ji nesází; rok určuje
   novinka ([novinky](discoveries.md)), ne pevných 850.
5. **Pití:** pijí dospělí a starší, děti ne; při nedostatku napřed přijímání, pak šlechta,
   vesničané, otroci. Štěstí +2 plně jen tam, kde pijí i vesničané – ves s dětmi má méně (průměr po
   jedlících, např. +1).
6. **Trh:** víno se prodává v litrech; ves nabízí víno nad roční potřebu, shání jen na přijímání
   a za celé mince podle tržní ceny (Martin 4. 12. 2026); kupci vezou i shánějí 180 l.
7. **Makrokomodita:** víno jde jako dávka pánovi a veze se jako obilí (nosiči, vozy, čluny).
8. **Hrozny vozí vůz nebo člun** tam, kam dojede – čtvrtina práce vinobraní jako u jablek; hrozny
   se vezou v koších sadu (bez nového modelu).
9. **Opuštěná vinice** se neošetřuje ani nesklízí a nezdivočí; vrácená se zase ošetřuje; obydlí
   smí do vinice.
10. **Správce** sází jen na svahu ke slunci, nejblíž stávající vinici, jeden čtverec za den; vinici
    smí i na bloky polí plánu sídla, ale až po volných políčkách; vinici může vetovat hráč.
11. **Scéna:** řady keřů po vrstevnicích, čtvrtinová hustota pro rozpočet scény, hrozny
    od 1. 9., vinobraní s košem sadu; bez ročních období keřů.
12. **Ověření dvou let** (Ověření) nenašlo chybu v pravidlech.

## Rozhodnutí

| Rozhodnutí                                                                                                                                           | Kdo                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| Na jižním svahu dvojnásobný výnos vína; jižní svah není asset, vznikne na mapě sám                                                                   | Martin, 2. 12. 2026                                 |
| Malé množství vína na přijímání; pije hlavně šlechta, k prostému člověku méně                                                                        | Martin, 3. 12. 2026                                 |
| „Jižní“ svah = svah ke slunci ve scéně (`SUN_RAYS`), ne jih podle mapy – „ok, tak dáme a, aspoň to bude sedět s ostatní flórou“                      | Martin, 3. 12. 2026                                 |
| Svah od 5 % do `CLIMB_SLOPE` („ok, jak navrhuješ“); při vysazování plocha zelená / žlutá podle úrody, červená kde vinice nejde                       | Martin, 3. 12. 2026                                 |
| Víno přijde ve světě pro všechny v roce 850                                                                                                          | Martin, 3. 12. 2026                                 |
| Lis a sklep nejsou stavby, šlape se u domů, víno se nekazí („Jak navrhuješ“)                                                                         | Martin, 3. 12. 2026                                 |
| Víno je makrokomodita – vazal ho smí odvádět pánovi („ano“)                                                                                          | Martin, 3. 12. 2026                                 |
| Napřed vinobraní, pak setí ozimu – jako jablka („ano“)                                                                                               | Martin, 3. 12. 2026                                 |
| Správce sám zakládá vinici – jen na svahu ke slunci a s prací, která zbude po polích („ano“)                                                         | Martin, 3. 12. 2026                                 |
| Cizí kupci víno kupují i prodávají; s křesťanstvím je nezbytné aspoň malé množství na přijímání                                                      | Martin, 3. 12. 2026                                 |
| Kostel bez vína – bez postihu, jen se nekoná přijímání („ok“)                                                                                        | Martin, 3. 12. 2026                                 |
| Víno na přijímání bez vlastní vinice: ves koupí aspoň za celou minci (víno se nekazí), cena je tržní – „První. Ale zároveň cena musí být daná tržně“ | Martin, 4. 12. 2026                                 |
| Udělat víno                                                                                                                                          | Martin, 3. 12. 2026                                 |
| Pozdější mechaniky přicházejí podle kalendáře světa pro všechny                                                                                      | Martin, 20. 10. 2026                                |
| Na neprůchodný svah vesničan nevyleze – vinice tam nejde                                                                                             | Martin, 2. 12. 2026                                 |
| Vinice po čtvercích jako sad; výsadba 200 čd/ha, plná úroda od 5. roku, bez dožití                                                                   | návrh Clauda                                        |
| 6 hl/ha (jižní svah 12), práce 115 čd/ha za rok (jižní svah 130), víno se nekazí, hodnota 0,5 kg obilí/l                                             | návrh Clauda                                        |
| Jižní svah: sklon aspoň 5 % a pod `CLIMB_SLOPE`, spád do 45° od slunce, ×2 nebo ×1                                                                   | návrh Clauda, otázky 2–3 rozhodl Martin 3. 12. 2026 |
