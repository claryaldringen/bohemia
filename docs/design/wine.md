# Víno – vinice a jižní svahy

Stav: **návrh – čeká na probrání s Martinem** (3. 12. 2026). Zadání je Martinovo (citace níž),
všechno ostatní je návrh Clauda; co by bylo pravidlo navíc, je v [Otevřených
otázkách](#otevřené-otázky). Navazuje na [jabloňový sad](orchard.md) (víceletá výsadba po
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
  návrh Clauda **850** – réva přišla do Čech v 9. století (Rešerše) – otázka 4. Do té doby
  vinice v nabídce staveb není. Kdo začne po tomto roce, sází hned.
- Hodnota mapy ([prémiové krajiny](premium-landscapes.md) – Kalibrace) jižní svahy nepočítá –
  nejsou asset (Martin), vzniknou na každé mapě, kde je kopec.

### Vinice jako stavba

- **Staví hráč** po čtvercích **jako sad** (návrh Clauda – obdoba sadu, Martin u sadu: „Bude se
  stavět stejně, jako pole“): políčka 15 × 15 m, louka i les (vyklučí se za sazbu lesa), na pole
  smí (pole se zmenší), natáčí se, umístění a ovládání jako u sadu ([sad](orchard.md) – Pravidla).
  Jestli smí vinici zakládat i správce sám, je otázka 8.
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
    `SUN_RAYS`) – otázka 2: slunce ve scéně svítí v poledne z jiné strany, než je na mapě jih
    (sever mapy je +z – `portTile`; slunce svítí od +x, +z – scene.md).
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
  na stromech, je to ok“). Pořadí vinobraní a setí ozimu – otázka 7.

### Zpracování

- Hrozny se nosí do vsi a **šlapou a lisují** v rámci práce lisování; **víno přibude do zásob vsi
  hned** – kvašení se nepočítá (návrh Clauda). Jestli má být lis nebo sklep stavba – otázka 5.
- **Víno se nekazí** (návrh Clauda – v sudech ve sklepě vydrželo; obdoba medu) – hromadí se.
  Jinak by podle Martina nedávalo smysl ho sklízet víc, než ves vypije (práce, která shnije).

### K čemu víno je

Vše návrh Clauda podle existujících mechanik – otázka 1.

- **Pití:** každý dospělý dostane **pevný příděl 0,25 l denně** (hemína – Rešerše), dokud víno
  je, jako med ([strava](diet.md) – Med); energie 0,16 kg obilí na litr se počítá do jídla.
  Štěstí **+2**, dokud lidé víno pijí (jako med – [štěstí](happiness.md)). Ves s 20 dospělými
  vypije ≈ 1 800 l za rok – úrodu ≈ 3 ha vinice mimo jižní svah nebo ≈ 1,5 ha na jižním svahu.
- **Zbytek** se hromadí ve vsi (nekazí se) a jde **na trh** ([trhy](markets.md)) jako nové zboží;
  výchozí hodnota **0,5 kg obilí za litr** – den práce ve vinici na jižním svahu pak vydělá ≈ 4,6 kg
  obilí, zhruba jako den tesaře (`TRADE_GOOD_VALUES` – dřevěné nářadí), jinde ≈ 2,6 kg – vinice se
  vyplatí hlavně na jižním svahu; cenu pak
  hýbe nabídka a poptávka (Martin). Kupci víno nekupují (Martin je nevyjmenoval) – otázka 9.
- **Dávky pánovi:** víno není mezi makrokomoditami, které Martin vyjmenoval – otázka 6.
- **Kostel:** víno nepotřebuje – otázka 10.
- **Převoz:** víno se nese a veze jako jiné zboží – 1 l ≈ 1 kg (návrh Clauda).

### Co hráč vidí

Návrh Clauda, jako v 0 A.D. bez popisků:

- Vinice v mřížce staveb vedle sadu (od roku příchodu vína). Při umisťování jsou **čtverce na
  jižním svahu zvýrazněné** a popisek u kurzoru ukáže dvojnásobnou úrodu (ikona révy ×2).
- Ve scéně řady keřů na kůlech po vrstevnicích, v září hrozny, při vinobraní lidé s putnami.
  Grafika CC0 nebo z 0 A.D. (CLAUDE.md – Scéna).
- Víno v zásobách jako ikona sudu s litry; klik na čtverec ukáže stáří, úrodu a jižní svah.

## Otevřené otázky

Seřazené podle důležitosti; každá samostatně, probírat po jedné.

1. **K čemu víno ve vsi je.** Vlkov sklidí z hektaru vinice na jižním svahu 1 200 litrů. Má
   ho pít celá ves (každý dospělý čtvrt litru denně, lidé jsou o trochu spokojenější jako s medem)
   a co zbude, nechat na prodej, nebo má víno pít jen rod vojvody a ves ho jen vyrábí na prodej?
   **Doporučení:** pije celá ves malý pevný příděl, štěstí +2 jako med, zbytek se hromadí a prodává.
2. **Odkud svítí slunce na jižní svah.** Ve hře je nejvíc osluněný (sušší tráva, borovice) svah
   kopce, který podle světových stran mapy – kam se odchází na sever – leží skoro na východ. Má
   dvojnásobnou úrodu dát svah, na který hráč vidí svítit polední slunce, nebo svah, který je na
   jihu podle mapy? **Doporučení:** svah ke slunci, jak ho hráč vidí; jinak by se slunce ve hře
   muselo otočit a krajiny by se změnily (před spuštěním jde).
3. **Jak strmý musí svah být.** Louka u Vlkova klesá k potoku o 30 cm na 15 m. Je to ještě
   rovina, nebo už jižní svah s dvojnásobnou úrodou? **Doporučení:** svahem je až klesání aspoň
   75 cm na 15 m; nahoru až po svah, na který vesničan ještě vyleze (4,5 m na 15 m).
4. **Kdy víno ve světě přijde.** Hráč začne v roce 520 – smí hned sázet vinici, nebo přijde pro
   všechny až v určitém roce? **Doporučení:** rok 850 pro všechny (réva přišla do Čech
   v 9. století); jinak od začátku jako sad, nebo až po křtu rodu.
5. **Lis a sklep.** Po vinobraní nosí lidé hrozny do vsi. Mají je šlapat v kádích u domů, nebo
   potřebují postavit lis, a má víno bez sklepa zkysnout? **Doporučení:** bez staveb – šlape se
   u domů a víno se nekazí; lis může přijít jako humno (s ním méně práce, bez něj se dá šlapat),
   až bude výrobní řetěz vína vidět.
6. **Víno pánovi.** Vazal z vinné vsi chce pánovi místo 500 kg obilí posílat 1 000 litrů vína.
   Má jít víno odvádět jako obilí nebo kámen? **Doporučení:** ano – víno se obchoduje za celou ves
   a převáží se jako kámen, který přibyl 8. 11.
7. **Vinobraní, nebo setí.** V říjnu má ves dozrálé hrozny a nezaseté ozimé pole. Kam jdou lidé
   napřed? **Doporučení:** napřed vinobraní, jako jablka – hrozny nepočkají, ozim dostane zbytek
   podzimu.
8. **Sází vinici správce sám.** Ves pod správcem má nad sebou jižní svah. Má na něm správce sám
   založit vinici? **Doporučení:** ano – smí co hráč a ves vyrábí maximum; jen na jižním svahu
   a jen s prací, která zbude po polích.
9. **Kupci a víno.** Mají cizí kupci na stezce víno kupovat nebo prodávat? **Doporučení:** zatím
   ne – víno se prodává mezi vsemi na trhu; kupce rozšířit, až se bude probírat jejich zboží.
10. **Víno na mši.** Má kostel s knězem potřebovat víno, jinak bez mše? **Doporučení:** ne –
    mešního vína je pár litrů ročně a podmínka by jen přidala starost.

## Navazuje

- [Sad](orchard.md) – umístění, ovládání, rok od 1. 3., výsadba v pořadí práce; vinice je jeho
  obdoba bez dožití a obnovy.
- [Pole](fields.md) – stavba po čtvercích, překážky, pořadí práce (otázka 7).
- [Strava](diet.md) a [štěstí](happiness.md) – pevný příděl a +2 jako med (otázka 1).
- [Trhy](markets.md) a [obchod](trade.md) – nové zboží `TRADE_GOOD_VALUES`.
- [Vazalství](vassalage.md) – makrokomodity (otázka 6).
- [Správce](steward.md) – otázka 8.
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

## Rozhodnutí

| Rozhodnutí                                                                                               | Kdo                       |
| -------------------------------------------------------------------------------------------------------- | ------------------------- |
| Na jižním svahu dvojnásobný výnos vína; jižní svah není asset, vznikne na mapě sám                       | Martin, 2. 12. 2026       |
| Udělat víno                                                                                              | Martin, 3. 12. 2026       |
| Pozdější mechaniky přicházejí podle kalendáře světa pro všechny                                          | Martin, 20. 10. 2026      |
| Na neprůchodný svah vesničan nevyleze – vinice tam nejde                                                 | Martin, 2. 12. 2026       |
| Vinice po čtvercích jako sad; výsadba 200 čd/ha, plná úroda od 5. roku, bez dožití                       | návrh Clauda              |
| 6 hl/ha (jižní svah 12), práce 115 čd/ha za rok (jižní svah 130), víno se nekazí, hodnota 0,5 kg obilí/l | návrh Clauda              |
| Jižní svah: sklon aspoň 5 % a pod `CLIMB_SLOPE`, spád do 45° od slunce, ×2 nebo ×1                       | návrh Clauda (otázky 2–3) |
