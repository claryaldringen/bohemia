# Přírodní pohromy – zlé roky, kroupy, povodně, požár, smršť

Stav: **schváleno Martinem 27. 10. 2026** (noční návrh Clauda prošel otázku po otázce, s úpravami;
tornádo doplnil týž den). **Implementováno** (sloučeno ≈ 28. 10. 2026, kód viz [village-disasters.md](../code/village-disasters.md)); plán implementace:
[2026-10-27-disasters.md](../superpowers/plans/2026-10-27-disasters.md). Navazuje na
[pole](fields.md) (úroda, pojistka zásob, obilné jámy), [stravu a dobytek](diet.md), [orání
rádlem](oxen.md) (seno), [obyvatelstvo](population.md) (hlad, hájení), [divokou zvěř](wildlife.md)
(škody na dílech), [obchod](trade.md) (sousedé), [les](forest.md) a [krajinu](landscape.md) (niva
potoka). Čísla zdůvodňuje [rešerše](research/2026-10-27-disasters.md). Co níž není výslovně
Martinovo (citace s datem), je návrh Clauda – Martin ho schválil v celku 27. 10. 2026
(„všechny části“). **Výjimka:** sekce Nákazy a sarančata níž (dobytčí mor, mor, sarančata) je
**ve hře od 5. 12. 2026** (větev `feat/boats`, kód [village-contagion.md](../code/village-contagion.md)), **schválená Martinem 4. 12. 2026 (otázky 1–5), otázky 6–8 čekají na Martina** (platí doporučení); plán implementace:
[2026-12-04-plagues.md](../superpowers/plans/2026-12-04-plagues.md).

## Proč

Martin, 24. 10. 2026: „Teď žije vesnice v ideální krajině – nedějí se jí žádné přírodní
pohromy, žádná neúroda atd.“

Martin, 26. 10. 2026: „Teď si musíme vystačit s dvojpolím a zkalibrovat to, aby vesnice za
normálních okolností nehladověla, protože až přidáme přírodní katastrofy, bude to hukot.“

Dnes dá stejná práce na stejné půdě vždy stejnou úrodu ([pole](fields.md) – Úroda: „Bez
náhody … Dobré a špatné roky přijdou až s mechanikou počasí; hájení z populace se pak rozšíří
i na neúrodu“, Martin). Pojistka zásob (0,5 roční potřeby celé energie) čeká na hubené roky:
„Hubené roky (pohromy, neúroda) přijdou později; pojistka se pak doladí s nimi.“ Raně středověká
ves žila od žní ke žním – jeden zlý rok ji vyčerpal, dva za sebou přinesly hlad (Čechy
1281–1282, rešerše §1). Bez pohrom nemají pojistka, obilné jámy, dobytek jako živá zásoba ani
obchod se sousedy skutečnou zkoušku.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** **zlé roky počasí** sdílené celým krajem – mapou (sucho, deštivé léto, krutá zima)
  a **místní pohromy** jedné vsi (kroupy, povodeň potoka, požár, smršť) – jen přes existující
  mechaniky: úroda dílů, seno a pastva, zásoby, hlad, stav staveb, stromy, sousedé.
- **Cíl:** **krajina rozhoduje** – stejný zlý rok dopadne jinak na velký nerozdělený lán a jinak
  na pole mezi stromy, v nivě nebo na vršku (ochrana dílu níž). Martin, 27. 10. 2026: „Sucho by
  mělo mít různé dopady podle typu krajiny.“
- **Cíl:** ves **za normálních okolností nehladoví** (Martin, 26. 10. 2026); s plnou pojistkou
  **přežije jeden krutý rok** bez úmrtí hladem; **dva kruté roky za sebou** přinesou dlouhé
  šetření a hlad, ale ves nevymře (rešerše – 1281–1282, Campbell a Ó Gráda) – úmrtí jen když ves
  nemá kde nouzově osít (od 27. 10. 2026, Kalibrace – cíl 3).
- **Cíl:** **deterministicky** – počasí, výška povodně a smršť ze seedu počasí mapy a roku,
  kroupy a požár ze seedu vsi a roku; stejný stav a den dá vždy stejný výsledek, nezávisle na dopočtu
  po kouscích.
- **Cíl:** hráč i ves se mohou **připravit** – pojistka, obilné jámy, ozim i jař, stromy mezi
  poli, rozptýlená pole mimo nivu, seno s rezervou, rozestupy domů, obchod. Žádná nová velká
  mechanika.
- **Cíl:** pohroma je **vidět a vysvětlit** – ve scéně, v kronice, v odhadu úrody dílu.
- **Ne-cíl (teď):** ~~dobytčí mor (fáze 2 – Martin, 27. 10. 2026), epidemie lidí, sarančata~~
  (Martin, 4. 12. 2026: „Pojďme udělat dobytčí mor, lidský mor i sarančata“ – návrh v sekci
  Nákazy a sarančata), **pevné historické události** (Martin, 27. 10. 2026: „Ne, pevné historické události zatím
  nebudou“), pozdní mráz v květu sadu, vichřice mimo smršť, požár lesa, myší roky, předpověď
  počasí, změna krajiny povodní.
- **Anti-cíl:** pohroma, která vyhladí ves za jeden rok; náhoda, kterou nejde vysvětlit; hašení
  jako klikací minihra (vesničané hasí sami); pohroma, proti které nejde nic udělat; vesničané,
  kteří na zlý rok nereagují (seč, osev, porážka, hašení reagují samy – „Vesničané sami
  používají, co jim ulehčí práci“, Martin).

## Které pohromy

| Pohroma                       | Doklad (rešerše)                                                     | Fáze                      |
| ----------------------------- | -------------------------------------------------------------------- | ------------------------- |
| Sucho                         | nejčastější extrém počasí v Čechách (Brázdil 2013), Kosmas – neúrody | **1**                     |
| Deštivé léto a mokré žně      | neúrody 1315–1317 (Zbraslavská kronika)                              | **1**                     |
| Krutá zima – holomráz, dlouhá | agronomie (vymrzání ozimu), _neověřeno_                              | **1**                     |
| Kroupy                        | agronomie (úzký pás), _neověřeno_                                    | **1**                     |
| Povodeň potoka                | Kosmas si všímá povodní; seznam povodní od 1118                      | **1**                     |
| Požár                         | hlad i po požáru zásob (Dvořáčková-Malá 2021)                        | **1** (Martin 27. 10.)    |
| Smršť (tornádo)               | Kosmas, Vyšehrad 30. 7. 1119 (Brázdil 2020 – F3)                     | **1** (Martin 27. 10.)    |
| Dobytčí mor                   | 10–14 nákaz 750–950, 809–810 (Newfield); 1319–1320 ≈ 62 % skotu      | **2** (Martin 4. 12.)     |
| Sarančata                     | v Čechách až od 1338 (Brázdil), v Evropě 873 (Regino)                | **2** (Martin 4. 12.)     |
| Epidemie lidí (mor)           | Justiniánův mor v Bavorsku (6. st.), v Čechách nedoložen             | **2** (Martin 4. 12.)     |
| Chladná léta 536 – ≈ 660      | pozdně antická doba ledová (Büntgen 2016)                            | ne – bez pevných událostí |

Martin, 27. 10. 2026: „Pojďme na požár“ (požár v první fázi, dobytčí mor ve druhé). „Přidej
i tornádo. Máme ho doložené z Kosmovy kroniky. Jen dej pravděpodobnost obvyklou pro střední
Evropu.“

## Kraj a ochrana nové vsi

- **Kraj = mapa.** Martin, 27. 10. 2026: „První možnost“ – **počasí roku je společné celé mapě**
  (všechny vsi hráče na jedné mapě mají stejné léto i zimu, sousedé v témž kraji také);
  **kroupy, povodeň a požár jsou po vsích** (ze seedu vsi). Smršť má stopu přes mapu (ze seedu
  počasí mapy) a zasáhne ty vsi, přes které přejde (návrh Clauda – dvě vsi na jedné mapě uvidí
  tutéž smršť).
- **Výška povodně je společná pro celý kraj.** Martin, 27. 10. 2026: „Ano a ano“ – tentýž potok
  má v celém kraji tutéž roční nejvyšší vodu (ze společného počasí kraje). **Škody** podle
  políček a **pětiletá ochrana** nové vsi zůstávají po vsích.
- **Seed počasí mapy** (návrh Clauda): každá mapa (sídlo) má vlastní náhodný **seed počasí**
  uložený na serveru. Není to seed krajiny – ten zná i prohlížeč (krajinu a překážky počítá
  sám) a kód je veřejný, takže by šlo spočítat budoucí počasí. Seed počasí se klientovi nikdy
  neposílá; klient dostane jen počasí, které už je vidět (sloupec „Kdy je vidět“).
- **Ochrana nové vsi.** Martin, 27. 10. 2026: „Pětiletou ochranu“ – **prvních 5 let vsi žádné
  místní pohromy** (kroupy, povodeň, požár, smršť). **Počasí kraje platí i pro novou ves naplno** –
  poloviční síla počasí v prvních 30 letech z nočního návrhu **není**. Osadníci přicházejí se
  zásobami na 18 měsíců; hájení dospělých před smrtí hladem ([populace](population.md) – Hájení)
  zůstává, jak je.

## Počasí roku – kraj

Počasí roku je čistá funkce **seedu počasí mapy a herního roku**. Má dvě části – **zimu**
(prosinec–březen, patří k roku, ve kterém končí) a **léto** (duben–srpen).

### Léto

| Léto                  | Četnost | Ozim  | Jařiny¹ | Seno  | Pastva | Kdy je vidět |
| --------------------- | ------- | ----- | ------- | ----- | ------ | ------------ |
| dobré                 | 25 %    | ×1,15 | ×1,15   | ×1,10 | ×1     | 1. 6.        |
| normální              | 46 %    | ×1    | ×1      | ×1    | ×1     | –            |
| suché                 | 10 %    | ×0,90 | ×0,75   | ×0,70 | ×0,8   | 1. 5.        |
| **kruté sucho**       | 4 %     | ×0,75 | ×0,50   | ×0,45 | ×0,6   | 1. 5.        |
| deštivé               | 11 %    | ×0,85 | ×0,85   | ×0,75 | ×1     | 1. 6.        |
| **mokré žně** (kruté) | 4 %     | ×0,60 | ×0,60   | ×0,60 | ×1     | 1. 6.²       |

¹ Jařiny = jař, luštěniny a len (setí na jaře).
² 1. 6. je vidět deštivé léto; že jsou žně mokré (kruté), se ukáže 15. 7. (návrh Clauda).

- **Sucho** – Martin schválil četnost 14 % let (z toho 4 % kruté) a dopady z tabulky; sucho bije
  hlavně jař (mělké kořeny, 73,7 % suchých měsíců je duben–září, Brázdil 2013), ozim dozraje dřív.
- **Deštivé léto** – Martin, 27. 10. 2026: „Jo“ – 15 % let (11 % mírné, 4 % kruté – mokré žně);
  obilí ×0,85 / ×0,6, seno ×0,75 / ×0,6 (hnije při sušení), **výmlat +20 % práce** (vlhké snopy);
  pastvě neškodí.
- **Zlé roky se shlukují** (Bekar 2019 – neúroda zvýší šanci příští o 20–30 %): po zlém létě
  (suché, kruté sucho, deštivé, mokré žně) jsou šance zlých let příští rok **×1,25** na úkor
  normálního.
- **Násobí se hrubá úroda** dílu při sklizni (stejně jako nedodělaná práce a škoda zvěře);
  osivo (175 kg/ha) se odkládá celé, takže **čistá úroda klesne víc** – při úrodě 585 kg/ha dá
  hrubá ×0,625 jen ≈ 190 kg místo 410 kg čistého (−53 %). Tak vypadá raně středověký hladový rok
  při výnosu 1 : 3 (rešerše §2).

### Zima

| Zima          | Četnost | Dopad                                                                                                                      | Kdy je vidět |
| ------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- | ------------ |
| normální      | 82 %    | –                                                                                                                          | –            |
| holomrazná    | 9 %     | mráz bez sněhu, **ozim ×0,65** (vymrzne třetina), zeleň pomáhá, vyvýšené díly hůř                                          | 1. 2.        |
| dlouhá sněžná | 9 %     | seno se krmí **o 30 dní déle** (do 30. 4., pastva od 1. 5.), **osev jaře o 2–3 týdny později**, jarní povodeň o stupeň výš | 1. 3.        |

Martin, 27. 10. 2026: „Ano“. Ozim i jař tak **rozkládají riziko**: holomráz bije ozim, sucho jař –
ves, která seje obojí (osevní postup to dělá sám), nepřijde o všechno naráz. Dlouhá zima posune
začátek okna setí jařin o 3 týdny a jeho konec o 2 týdny (návrh Clauda).

### Ochrana dílu – zeleň a vlhkost

Martin, 27. 10. 2026: „Sucho by mělo mít různé dopady podle typu krajiny … velká nerozdělená
plocha polí … stromy mezi poli … solitérní stromy … algoritmus“ – a k návrhu: „Takhle to sedí,
zahrň i vlhkost půdy.“ A po prvním přepočtu Vlkova (zeleň vycházela příliš štědře, holých jen 9 %
dílů): „ochrana polí jak říkáš“ (27. 10. 2026) – zpřísnění níž je návrh Clauda.

Každý díl pole i louky dostane **1. 4.** (jednou za rok – zeleň se mezitím mění kácením, sadem,
jabloněmi u cest) **ochranu 0–1**:

- **Zeleň** – vzdálenost středu dílu k **nejbližší zeleni** _d_: do **15 m plná** (1; zhruba
  výška stromu), dál lineárně ubývá, ve **100 m nula** (zeleň = (100 − _d_) ÷ 85, oříznuto na
  0–1). K tomu **každý solitér do 50 m +0,25**. Zeleň dílu nejvýš 1.
- **Vlhkost** – díl **u vody +0,2**, **vyvýšený díl −0,2**.
- **Ochrana** = zeleň + vlhkost, oříznuto na 0–1.
- **Ztráta suchem × (1 − 0,5 × ochrana)** – násobek dílu = 1 − (1 − násobek roku) × (1 − 0,5 ×
  ochrana). Kruté sucho na jaři (×0,50) dá dílu bez ochrany ×0,50, dílu u lesa ×0,75.

Co je co (návrh Clauda):

- **Zeleň** = stromy a **remízky** mezi poli a na mezích (skupina aspoň 3 stojících stromů nebo
  keřů z vrstvy překážek do 15 m od sebe), sad vsi a jabloně u cest. **Okraj velkého lesa**
  (políčka lesa krajiny a les vsi, tatáž maska jako u zvěře) chrání **jen díly, které s ním přímo
  sousedí** (do 15 m od okraje) – dál se les nepočítá, jeho stín a vlhkost do polí nedosáhnou.
- **Solitér** = stojící strom z vrstvy překážek bez dalšího stromu do 15 m a **jabloň u cesty**.
- **U vody** = střed dílu do 60 m od vodního políčka nebo v nivě (do 1,5 m nad potokem).
  **Vyvýšený** = střed dílu víc než 6 m nad potokem a na hřbetu (výš než průměr políček do 45 m).
- **Bez krajiny** (kalibrace, testy) má každý díl ochranu 0,25 (typická ves).

Proto **velký nerozdělený lán trpí suchem nejvíc** a pole mezi stromy, u lesa a v nivě méně.
Ve Vlkově (3783 dílů) po zpřísnění: zeleň dílů v průměru 0,50, holých (bez zeleně) 25 %.
Stromy na mezích a jabloně u cest jsou hráčova pojistka – stejně jako rozptýlená pole proti
kroupám.

**Deštivé léto – krajina obráceně** (Martin, 27. 10. 2026: „Jo“): ochrana proti mokru je
**niva −0,2, svah +0,2** (voda steče), **zeleň se nepočítá**; ztráta × (1 − 0,5 × ochrana) –
v nivě je ztráta o desetinu větší, na svahu o desetinu menší. Svah = převýšení k sousednímu
políčku aspoň 1,5 m (10 %, návrh Clauda).

**Holomráz** (Martin, 27. 10. 2026: „Ano“): **zeleň pomáhá** (drží sníh a láme vítr),
**vyvýšené −0,2**, voda se nepočítá; ztráta ozimu × (1 − 0,5 × ochrana).

### Co z toho plyne

- **Průměr let:** hrubá úroda ≈ **0,95** dnešní (dobré roky vyrovnají část zlých). **Plán osevu
  počítá s průměrem** (0,95) – ves zaseje o ≈ 5 % víc než dnes a v normálním roce si pojistku
  doplní. Bez toho by ves v průměru ujídala z pojistky.
- **Zlý rok** (hrubá úroda vsi pod 90 % normální): ≈ 1 rok ze 3 (≈ 1,1 dne skutečného času).
- **Krutý rok** (pod 70 %: kruté sucho, mokré žně, holomráz se zlým létem): ≈ **1 rok z 10–12**
  (≈ 4 dny skutečného času).
- **Dva kruté roky za sebou:** ≈ 1 % ročně – **zhruba jednou za století** (≈ 37 dní skutečného
  času, za rok hry ≈ 10×). Krutý rok a po něm zlý: ≈ 4 % ročně.
- Ochrana dílu průměr trochu zvedne (ves se stromy mezi poli projde suchem lépe) – čísla výš
  platí pro ves bez ochrany.

## Místní pohromy – jedna ves

Kroupy a požár ze **seedu vsi a roku**; výška povodně z počasí kraje (škody po vsích), smršť ze
seedu počasí mapy (stopa přes mapu).
**Prvních 5 let vsi žádné** (Martin, 27. 10. 2026: „Pětiletou ochranu“).

### Kroupy

Martin, 27. 10. 2026: „Stromy by měly pole před kroupami částečně chránit“ – k návrhu „ano“.

- **Kdy:** jeden den **června až srpna**, šance **6 % ročně** (≈ 1 z 16 let).
- **Kde:** pruh **300 m** široký přes celé okolí vsi (směr a posun ze seedu; střed pruhu
  nejvýš **450 m** od středu vsi – průměru poloh obydlí, návrh Clauda). Díly, jejichž střed
  leží v pruhu, přijdou o **60 % nesklizené úrody** (ozim před žněmi, jařiny, nesklizené louky);
  **okraje pruhu** (vnějších 50 m z každé strany, návrh Clauda) o **30 %**. Sklizené díly a louky
  po seči nic.
- **Stromy chrání:** ztráta dílu × (**1 − 0,4 × zeleň**) – jen zeleň z ochrany dílu, bez vlhkosti.
  **Bez směru** – nepočítá se, odkud bouře přišla; strom chrání z kterékoli strany.
- **Sad** v pruhu **−40 % letošních jablek**; **střechy staveb** v pruhu **zchátrají o rok**
  (stav − roční chátrání prázdné stavby). Na okraji pruhu polovina: −20 % jablek, půl roku
  chátrání (návrh Clauda). Nesečená louka přijde o podíl sena rozložený na zbytek seče (návrh
  Clauda).
- **Kolik:** pruh zasáhne typicky 10–25 % polí – ves přijde o ≈ 10 % úrody roku. **Rozptýlená
  pole** jsou pojistka (hráč volí, kde zakládá pole – jako u zvěře les).
- Škoda jde do úrody dílu stejně jako škoda zvěře (podíl hrubé úrody po dílech).

### Povodeň potoka

Martin, 27. 10. 2026: „Velikost povodně by se měla lišit. Jednou za 100 let … stoleté …
dvousetleté … pětisetleté … tisícileté vody. Naplavenina by měla hnojit víc.“ – k návrhu „Ano“.

**Roční nejvyšší voda** podle doby návratu (výška nad hladinou potoka):

| Voda        | Šance za rok | Výška |
| ----------- | ------------ | ----- |
| žádná       | 43,2 %       | –     |
| malá        | 30 %         | 0,3 m |
| pětiletá    | 20 %         | 0,7 m |
| dvacetiletá | 5 %          | 1,2 m |
| stoletá     | 1 %          | 2,0 m |
| dvousetletá | 0,5 %        | 2,4 m |
| pětisetletá | 0,2 %        | 3,0 m |
| tisíciletá  | 0,1 %        | 3,5 m |

- **Po dlouhé sněžné zimě** (jarní voda) **a v deštivém létě nebo při mokrých žních** (letní voda)
  je voda **o stupeň výš** (žádná → malá, …, tisíciletá zůstává). Obojí naráz jen o jeden stupeň
  (návrh Clauda). Kvůli tomu posunu vychází **stoletá a vyšší voda efektivně ≈ 3 % let**, ne
  1,8 % z tabulky (tabulka platí pro roky bez posunu).
- **Kdy** (návrh Clauda): **jarní** (tání, 1.–20. 3.) nebo **letní** (bouřky, 15. 6. – 15. 8.);
  po dlouhé zimě jarní, v deštivém létě letní, jinak ze seedu počasí mapy půl na půl. Voda stojí
  3 dny.
- **Pro celý kraj** (Martin, 27. 10. 2026: „Ano a ano“): stupeň vody i její den jsou součást
  **počasí roku kraje** – dvě vsi na témže potoce mají v jednom roce stejně vysokou vodu týž den
  (den návrh Clauda). Kolik vsi zatopí, záleží na jejích políčkách a výšce nad potokem; nová ves
  má 5 let žádné škody.
- **Zatopené políčko:** výška nad potokem (`heightAboveStream` – tatáž výška, která dává nivě
  vyšší úrodnost) je menší než výška vody; **hloubka** = výška vody − výška nad potokem.
  **Krajina se nemění** – po ostrém spuštění se vrstva nesmí změnit; voda je jen ve scéně a škoda
  ve stavu vsi.
- **Škody podle hloubky** (stupně Martin schválil, čísla návrh Clauda):

| Hloubka   | Nesklizená úroda a louky | Ozim (jarní voda) | Stavby | Zemnice  | Naplavenina |
| --------- | ------------------------ | ----------------- | ------ | -------- | ----------- |
| do 0,5 m  | ×0,7                     | ×0,85             | −10 %  | −30 %    | +10 %       |
| 0,5–1,5 m | ×0,3                     | ×0,5              | −30 %  | −60 %    | +20 %       |
| nad 1,5 m | ×0                       | ×0,2              | −60 %  | zřítí se | +30 %       |

- **Jarní voda** (1.–20. 3.) bere jen ozim – jařiny se teprve sejí; louky bere jen voda v okně
  seče (návrh Clauda).
- **Stavby:** stav klesne o tolik; co dojde na nulu, spadne (zbytek jámy jako po rozpadu,
  [populace](population.md) – Po zániku); obydlený dům obyvatelé opraví prací vsi jako jindy.
  **Obilná jáma v zatopeném políčku:** zrno −25 % (zateče) – a nová jáma se nekope níž než
  dvacetiletá voda (1,2 m nad potokem).
- **Úmrtí** (Martin, 27. 10. 2026: „A ať zabíjí tak jak navrhuješ“): **od pětisetleté vody výš**
  (pětisetletá a tisíciletá, 3 m a víc) zemře každý obyvatel zatopeného obydlí s šancí **2 %**.
- **Naplavenina hnojí:** úrodnost zatopeného dílu **+10 / +20 / +30 %** přirozené podle hloubky,
  **nejvýš 130 % přirozené**. Ubývá osevem jako jiná úrodnost (návrh Clauda).
- **Pole v nivě** jsou úrodnější a ohroženější – volba hráče.
- **Brody a mosty** (Martin 2. 12. 2026: „v průběhu jakýchkoliv povodní jsou brody na mapě
  neprůchodzí“; ve hře od 5. 12. 2026, [mosty](bridges.md), [obchod](markets.md) – Mýto a cesty
  karavan): po 3 dny, kdy voda stojí, neprojde brodem vesničan, vůz, vojsko ani karavana – ani ve vsi
  v ochraně prvních 5 let (voda je, škody ne); lávka a hať jsou pod vodou jako brod (Martin 4. 12. 2026: „Ano“), převede jen most. Mapa bez sídla má povodeň z odvozeného seedu světa
  (stejně jako mapa hráče). Povodeň strhne dřevěný most s šancí 1 ku 6, kamenný 1 ku 100 (ves
  v ochraně o most nepřijde).

### Požár

Martin, 27. 10. 2026: „Pojďme na požár“.

- **Šance:** **0,4 % na stavbu a rok** (ves s 15 domy ≈ 6 % ročně, ≈ 1 z 17 let). Násobky:
  **suché léto ×2, kruté sucho ×3** (duben–srpen), **kovárna, milíř a pec ×3**, **zemnice ×½**,
  **zima víc** (listopad–únor ×1,5 – topí se), **mokré léto míň** (×½). Den ze seedu.
- **Co hoří** (návrh Clauda): obydlí, dílny a dvorec vojvody; milíř je jen zdroj ohně, ne cíl.
- **Přeskok:** stavba do **6 m** chytí s šancí **70 %**, do **12 m** s **40 %** (vzdálenost
  obrysů); **zeleň mezi domy** (strom, keř nebo sad na spojnici) šanci **půlí**. Oheň přeskakuje
  **řetězově** – každá stavba, která chytí, zkusí své sousedy jednou, dokud ho rozestupy, zeleň
  a řetěz s vědry nezastaví (Martin, 27. 10. 2026: „Ano a ano“). Rozestupy domů jsou na hráči.
- **Co shoří:** stavba (stav 0 → zbytek jámy jako po rozpadu) a **zásoby domu**: zrno mimo jámy,
  maso a sýr – od 8. 12. 2026 podle toho, kdo v domě bydlí: každá potravina v poměru, v jakém ji
  obyvatelé domu ve vsi spotřebují (Martin 8. 12. 2026: „ono spíš bude záležet na tom, kdo v domě
  bydlel“; „Ano“ k návrhu Clauda – [skupiny](groups.md), řádek 61; dřív ÷ počet obydlí). Zásoby
  domu jsou tytéž, které útočníci vyplení – od 9. 12. 2026 i luštěniny a víno (návrh Clauda –
  [skupiny](groups.md), Útok na dům – rozhodnutí plánu 3). **Vypleněný dům shoří s tím, co v něm
  zůstalo** (Martin 9. 12. 2026: „Co nepoberou, nechají v domě.“) – odnesené ves ztratila plením,
  podíl podle obyvatel se znovu nepočítá; soused, na kterého oheň přeskočí, shoří se svými.
  **Zrno v zapečetěné jámě přečká.** **Stoh do 12 m** od hořící
  stavby shoří (seno ÷ počet stohů). **Shořelá dílna** odnese svou zásobu (kovárna uhlí, hřivny
  a houbu, hrnčířství keramiku). Obyvatelé bydlí u příbuzných (Rozpad domácnosti; návrh Clauda).
- **Zapálený kostel** (Martin 8. 12. 2026 – [skupiny](groups.md), řádky 34, 55–56: kostel má
  šindelovou střechu, útočníci ji zapálí; hoří-li, lidé musí ven, dokud se nezřítí): ves požár
  odpočítá následující den jako u domu. Kamenné zdi stojí, **střecha se zřítí vždy** – řetěz
  s vědry chrání jen domy; **svíčky a víno na přijímání** kostela shoří (vyplenil-li kostel útočník,
  už v něm nejsou) a oheň zkusí přeskočit na domy podle vzdálenosti od obrysu kostela stejně jako
  z hořícího domu. Kostel bez střechy neslouží, dokud hráč nedá postavit novou ([kostely](churches.md)
  – Kostel ve válce). Náhodný požár kostel nebere. Víno domů je o díl kostelů na přijímání menší –
  i při náhodném požáru. (Návrh Clauda, 10. 12. 2026 – [skupiny](groups.md), Útok na kostel –
  rozhodnutí plánu.)
- **Dům po požáru staví hráč** (Martin, 27. 10. 2026: „dům musí postavit hráč“): vyhořelé obydlí
  zůstane zbytkem jámy jako po rozpadu a **nepřestaví se samo** – rodina žije u příbuzných
  (v těsnu), dokud hráč nepostaví nový dům běžnou stavbou; do něj se pak nastěhuje jako do
  každého nového domu.
- **Lidé neumírají** – smrt přijde jen z hladu po ztrátě zásob.

- **Zapálená ohrada ve válce** (návrh Clauda, 10. 12. 2026 – [groups.md](groups.md), Útok na
  dřevěné stavby, bod 8): doškový přístřešek zapálí útočník hned (Martin 9. 12. 2026: „Hodinové
  zapalování došků je píčovina“); ohrada shoří celá a následující den zmizí jako po pádu. Oheň
  z ní přeskočí na blízká obydlí jako z hořícího domu; lidé ani dobytek ohněm nezahynou.

### Hašení – řetěz s vědry

Martin, 27. 10. 2026: „Chci, aby všichni dospělí hasili. Ať udělají řetěz s vědry od nejbližší
vody.“ A: „Lidé musí být rozložení ve stejných vzdálenostech … ten poslední chodí.“ – k návrhu
„Ano“.

- **Kdo:** **všichni dospělí vsi**; ten den nedělají nic jiného (pole, stavby, péče). Děti
  a staří ne (návrh Clauda). Hasí jen ti, kdo jsou ten den **ve vsi** – ne pěší lovci a kdo jde pro
  kování; vojvodova rodina, která cvičí na dvorci, ve vsi je, takže hasí taky (návrh Clauda).
- **Uhlíř** hasí také; pálící **milíř** ten den stojí bez dozoru – nezkazí se ani neshoří, jen
  dohoří o den později (návrh Clauda).
- **Řetěz:** od **nejbližší vody** (břeh, kam chodí ženy pro vodu; vzdálenost přímkou) k hořící stavbě, lidé **rovnoměrně po celé cestě**:
  **rozestup = vzdálenost ÷ počet dospělých**.
- **Do 2,5 m** si vědra **podávají** z ruky do ruky; **víc** – **každý nosí** vědro tam a zpět po
  svém úseku.
- **Účinnost = min(1; 2,5 ÷ rozestup)** – 40 dospělých na 100 m od vody hasí naplno, 20 dospělých
  na 100 m s polovinou.
- **Plný řetěz zastaví přeskok se 70 %** – šance přeskoku × (1 − 0,7 × účinnost).
- **Hořící stavba** se při plném řetězu **jen poškodí o 50 %** místo zřícení – stav klesne
  o 1 − 0,5 × účinnost (bez hašení na nulu); zásoby domu shoří ve stejném poměru (návrh Clauda).
- Řetěz vede k první hořící stavbě; jeho účinnost platí pro všechny stavby, které ten den hoří
  (návrh Clauda). Vědra ves má (žádná nová surovina).
- **Ve scéně:** řada lidí s vědry od potoka k ohni (jako v 0 A.D.).

### Smršť (tornádo)

Martin, 27. 10. 2026: „Přidej i tornádo. Máme ho doložené z Kosmovy kroniky. Jen dej
pravděpodobnost obvyklou pro střední Evropu.“ Kosmas zapsal k 30. 7. 1119 vichr, který na
Vyšehradě pobořil části knížecího paláce, „sám satan v podobě víru“ (rešerše §6).

**Četnost** (rešerše §6 – výpočet, návrh Clauda): ve střední Evropě ≈ **0,5 tornáda na
10 000 km² za rok** (Česko: 2–5 zaznamenaných ročně). Mapa kraje (128 × 15 m = 1,92 km) to
dává:

- **přes mapu kraje** ≈ **0,10 % ročně** – jednou za ≈ 980 herních let; za skutečný rok hry
  (1000 let) aspoň jedno s **64 %**,
- **přes jádro vsi** (≈ 300 × 300 m) ≈ **0,017 % ročně** – jednou za ≈ 5 900 let; ves, která
  přežije celých 1000 let, ji zažije s **15 %**.

Martin chce skutečnou pravděpodobnost, i když je velmi vzácná – žádné zvýšení pro hru. Martin, 27. 10. 2026: „Takhle vzácné tornádo je dobré.“

**Pravidla** (návrh Clauda):

- **Stopa** ze **seedu počasí mapy a roku** – všechny vsi mapy vidí tutéž: den (květen–srpen,
  nejvíc červenec), síla, **směr převážně od jihozápadu k severovýchodu** (české stopy leží v pásech
  JZ–SV, Brázdil 2020), délka a šířka podle síly (průměr z ESWD ±50 %):

| Síla | Podíl | Délka stopy | Šířka stopy |
| ---- | ----- | ----------- | ----------- |
| F0   | 40 %  | 2,6 km      | 35 m        |
| F1   | 35 %  | 6,9 km      | 82 m        |
| F2   | 20 %  | 10,2 km     | 124 m       |
| F3   | 4,5 % | 17,5 km     | 343 m       |
| F4   | 0,5 % | 23,1 km     | 383 m       |

- **Ochrana nové vsi** 5 let jako u ostatních místních pohrom – stopa přejde, škody se nepočítají.
- **Škody v pásu podle síly:**

| Síla | Stavby (stav)   | Zemnice  | Nesklizená úroda | Stromy vyvrácené | Stohy       | Úmrtí v zasažených obydlích |
| ---- | --------------- | -------- | ---------------- | ---------------- | ----------- | --------------------------- |
| F0   | −15 % (střechy) | −5 %     | −20 %            | 10 %             | půl rozmetá | –                           |
| F1   | −40 %           | −15 %    | −50 %            | 30 %             | rozmetané   | –                           |
| F2   | zřítí se        | −40 %    | −80 %            | 70 %             | rozmetané   | –                           |
| F3   | zřítí se        | zřítí se | −100 %           | všechny          | rozmetané   | 1 % na člověka              |
| F4   | zřítí se        | zřítí se | −100 %           | všechny          | rozmetané   | 3 % na člověka              |

- **Stromy** v pásu se vyvrátí – z vrstvy překážek zmizí jako pokácené (kmen leží na zemi, ves ho
  zpracuje jako kládu – [les](forest.md); **návrh Clauda: kmeny leží na místě**, ne na hromadě u vsi – po čtvercích 60 m z nich vzniknou hromady klád u lesa a ves je odveze prací jako klády z klučení; žádné dřevo zdarma. Strom, který už soused zapsal jako pokácený, kládu podruhé nedá – dvě vsi téže mapy se dopočítají nezávisle, slabina stejná jako u běžného kácení); vyvrácené ovocné stromy sadu a jabloně
  u cest ves obnoví jako staré.
- **Upřesnění pro implementaci** (návrh Clauda): měsíc smrště květen 10 %, červen 25 %, červenec
  40 %, srpen 25 %; směr u 80 % stop od JZ k SV (± 45°), ostatní libovolný; vývraty se zapisují
  do krajiny a kmeny leží jako hromady klád jen do 600 m od středu vsi (dál v lese shnijí); stohy
  stojí u obydlí – seno ubude podle podílu zasažených obydlí (F0 polovina); jabloně u cest
  vesničané hned zasadí znovu, vyvrácené čtverce sadu jdou do obnovy bez kvóty.
- **Zemnice** odolá lépe (je zahloubená). Zřícená stavba = zbytek jámy a přestavba jako po
  požáru; **úmrtí jen u F3 a F4** (Brázdil 2020: 108 významných tornád za 900 let, ≥ 8 mrtvých).
- **Ve hře:** hráči se říká **„Smršť“** (dobové slovo; síla jen v popisku – „Silná smršť“).

## Nákazy a sarančata – dobytčí mor, mor, sarančata (návrh 4. 12. 2026)

Stav: **ve hře** (5. 12. 2026); **schváleno Martinem 4. 12. 2026 (otázky 1–5) a 5. 12. 2026 (otázky 6–8)** (Rozhodnutí
a otázky na konci sekce).
Plán implementace: [2026-12-04-plagues.md](../superpowers/plans/2026-12-04-plagues.md).
Martin, 4. 12. 2026: „Pojďme udělat dobytčí mor, lidský mor i sarančata“ – dřív odložené (Cíle –
ne-cíl). Platí dál: bez pevných historických událostí (Martin, 27. 10. 2026) a cíle a anti-cíle
výš – ves i hráč se mohou připravit, pohroma je vidět a vysvětlit, nevyhladí ves za rok, proti
každé jde něco udělat a vesničané reagují sami.

### Rešerše (4. 12. 2026)

| Údaj                    | Pramen                                                                                                                                                                                                                                                                 | Zdroj                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| Dobytčí mor 750–950     | V kontinentálních textech 10–14 dobytčích nákaz, „v žádném dřívějším období tolik“; skot 801, 809–810, 820, 860, 868–870, 878, 939–942 (možná 842–843, 849); 887 skot i ovce; koně zvlášť 791 a 896. Fuldské letopisy 870: „nesmírný mor volů … nenapravitelná škoda“. | Newfield 2012 [1]                           |
| 809–810                 | Přišla z východu, celoevropská, za dva roky; „několik set tisíc“ kusů skotu; spíš krátký otřes hospodářství; nejspíš mor skotu.                                                                                                                                        | [1]                                         |
| 1319–1320               | Anglie a Wales ≈ 62 % skotu; v nakažených stádech skoro úplný úhyn, některá stáda unikla. Méně volů – méně zoráno (přechod na koně), méně mléka. Ze střední Evropy na západ od ≈ 1315.                                                                                 | Slavin 2012 přes Wikipedii [2]              |
| Justiniánův mor         | 541 – ≈ 750 v 15–18 vlnách (≈ každých 12 let); vlna ≈ 10 % lidí, z nemocných umíralo 60–80 %. Bavorsko (Aschheim) v 6. století, Čechy nedoloženo (rešerše 27. 10., §4). Pak v Evropě mor ≈ 600 let nebyl.                                                              | Wikipedie [3] _z druhé ruky_                |
| Černá smrt 1347–1352    | Úmrtnost se mezi kraji velmi lišila (pyl – kde ubylo polí); Čechy uvádí studie jako kraj bez přímého dokladu. Tradičně se píše, že Čechy byly 1348–1350 relativně ušetřeny.                                                                                            | Izdebski a kol. 2022 [4]; [5]; [6]          |
| Pozdější mory v Čechách | 1357–1363, katastrofální 1380 (vylidnil celé kraje – populárně), pak opakovaně v 15. století (např. 1483). Mezník spojuje mor 1380 s příčinami husitství.                                                                                                              | [6]; [7]; [8]; Mezník 1995 [9] _jen název_  |
| Šíření moru             | S obchodem – rychlost podle vzdálenosti, řeky a moře; mor skákal po obchodních cestách (z Florencie do Bologni a Modeny, 110–160 km, během týchž měsíců).                                                                                                              | Börner a Severgnini [10]                    |
| Ochrana před morem      | Dubrovník 27. 7. 1377: příchozí z nakažených krajů 30 dní odděleně („trentino“), později 40 dní; mory 1391 a 1397 přesto přišly.                                                                                                                                       | [11]                                        |
| Sarančata – odkud       | Z Velké uherské nížiny nebo od Černého moře; za sucha a východního větru do západních Uher, odtud severně od Alp do Rakous a Bavor, nebo přes Moravu do Čech a Slezska.                                                                                                | Rohr 2011 [12]                              |
| Sarančata – kdy         | Většinou v době žní, červenec až srpen: 1338 Bavorsko kolem 7. 8., Zwettl kolem 15. 8., Tyrolsko kolem 24. 8.; 1340 až v září. Škoda podle toho, co už bylo sklizené.                                                                                                  | [12]                                        |
| Sarančata – co sežerou  | Stojící obilí (Korutany 1338: „oves, který ještě nebyl posečen“), trávu a seno; 1310 v Dolních Rakousích i vinice a sady. Roj až 12 km²; Karel IV. u Pulkavy 1338 – roj 7 mil dlouhý, šířku nedohlédli.                                                                | [12]; Karel IV. [13]                        |
| Sarančata – kolik let   | Za teplého, ne mokrého počasí kladou vajíčka do země, další rok se líhnou a nájezd pokračuje: 1338–1341 tři roky za sebou, čtvrtý rok zbytky sežrali ptáci (Jan z Viktringu). Silný déšť a chlad je rychle skončí.                                                     | [12]                                        |
| Sarančata – obrana      | Mladé, ještě nelétavé vybíjeli ohněm a holemi v jámách; bavorské vsi na ně pustily slepice („užitek nemalý“); procesí, hluk; rychle sklidit.                                                                                                                           | [12]                                        |
| Sarančata – četnost     | Ve střední Evropě v suchých obdobích 5., 9. a 14. – poč. 16. století (14. st.: 1310, 1338–1341, 1364, 1366); 873 roj z východu v srpnu. V Čechách písemně od 14. století: 1338, 1474–1475, 1542–1546, pak 1693, 1712, 1748–1749.                                       | [12]; Regino [14]; Brázdil a kol. 2014 [15] |

**Verdikt:**

- **Dobytčí mor** je doložený po celý raný středověk. Je krajový – v nakaženém stádě vezme skoro
  všechno, jinde nic; stádo, které se s nakaženým nesetká, unikne.
- **Mor** přichází zvenčí s obchodem a lidmi. V Čechách před 1347 nedoložen, v Evropě 750–1347
  nebyl, pak opakovaně do konce 15. století; izolace příchozích pomáhala jen zčásti.
- **Sarančata** přilétají v době žní ze strany Uher a vracejí se 2–3 roky. V Evropě doložena
  i v 9. století; v Čechách písemně až od 1338 – starší české prameny jsou řídké (vlastní úsudek).
- **Měřítko hry:** svět sahá ~~do 100 map~~ 85–115 map od středu (hranice po horách od 9. 12. 2026 –
  [kostra světa](world-skeleton.md)), mapa má ≈ 1,9 km – svět je ≈ 380 km napříč,
  zhruba jako Čechy. Skutečná vlna dobytčího moru nebo sarančat by ho přešla za měsíce, ne za
  roky (vlastní odhad: dobytčí mor 1315–1319 ze střední Evropy do Anglie ≈ 1–3 km denně,
  sarančata 1338 z Uher do Bavor za 2–3 týdny ≈ 20 km denně).

### Společné (návrh Clauda; Martin 4. 12. 2026 – Otázky 1 a 5)

- **Od začátku světa, bez novinky** (Martin 4. 12. 2026 – Otázka 1: „Ať je pravděpodonost moru
  taková, že udeří každých zhruba 100 let“; Otázka 5: „ok“): mor, dobytčí mor i sarančata smějí
  přijít kdykoli od 1. 1. 500 – žádný rok vzniku, žádný řádek v tabulce
  [novinek](discoveries.md). Kdy a kudy přijdou, dá jen seed nákaz světa – bez pevných
  historických událostí (Martin, 27. 10. 2026).
- **Jak se šíří:** dobytčí mor a sarančata jako **vlna přes mapy** – čistá funkce, pro celou mapu
  stejně jako počasí kraje; mor **jen s lidmi** (karavany, výpravy, návštěvy). Novinky jdou mapou
  za rok, nákazy rychleji (měřítko výš).
- **Seed nákaz** na serveru, odvozený ze seedu světa (návrh Clauda – jako povodeň prázdné mapy; seed světa klient nezná, proto není potřeba nová tabulka; dřívější „ne seed světa“ padlo):
  z něj rok, odkud a kudy vlna jde. Klientovi se nikdy neposílá; hráč vidí jen to, co už je na jeho
  mapě, nebo co mu řekne zpráva.
- **Nová ves a hájení:** dobytčí mor a sarančata jsou krajové jako počasí – platí i pro novou ves
  (pětiletá ochrana je jen pro místní pohromy). Hájení ([populace](population.md) – Hájení:
  dospělí prvních 30 let neumírají, dětí umírá polovina) platí i pro mor.
- **Dev mód „Vynutit pohromu“** dostane dobytčí mor na mapě, mor ve vsi a nálet sarančat.

### Dobytčí mor

- **Jen skot** – krávy, telata a voli (Newfield: většinou skot; ovce jen 887, koně mají vlastní
  nákazy) – Otázka 7 – Martin 5. 12. 2026: „ano“.
- **Vlna:** do světa vstoupí z náhodného místa na hranici (od 9. 12. 2026 z bodu na kružnici rámce
  115 map od středu – na hranici nebo za ní; [kostra světa](world-skeleton.md) – Hranice po horách,
  Rozhodnutí plánu 12) a šíří se **mapu za den** všemi směry do
  vzdálenosti, kterou dá seed – některé vlny jsou místní, některé přejdou celý svět jako 809–810.
  **Cíl: mapa zažije dobytčí mor v průměru jednou za ≈ 40 let** (Martin 4. 12. 2026 – Otázka 4:
  „ok“; Newfield – v jádru franské říše 7–10 nákaz za 200 let, tedy jednou za 20–30 let, hra je
  mírnější). Kolik vln a jak daleko doladí unit test na četnost.
- **Mapa je zamořená 60 dní** od příchodu vlny. **Skot se nakazí na pastvě** – ohrada, jejíž
  kusy se na zamořené mapě pasou, se nakazí (den ze seedu vsi v prvních 30 dnech). Nakažená ohrada
  nakazí ohrady skotu do 50 m (kusy se dotýkají přes plot) – **stáda v ohradách dál od sebe unikají**.
- **Úhyn:** v nakažené ohradě uhyne **80 %** kusů během 3 týdnů, rovnoměrně po dnech
  (Martin 4. 12. 2026 – Otázka 4: „ok“; Slavin – v nakažených stádech skoro všechno, celkem 62 %, protože
  část stád unikla). Uhynulý kus se zahrabe – maso ani kůži nedá (Otázka 8 – Martin 5. 12. 2026: „ano“).
- **Vesničané reagují sami:** jakmile je dobytčí mor na jejich nebo sousední mapě (o den dřív, než
  dorazí), **nechají skot v ohradách na seně** – celé ohrady, napřed voly, pak krávy (pořadí jako
  u sena – [strava](diet.md), Skladba stáda), dokud seno vydrží. Co se do ohrady nevejde nebo na co
  seno nezbyde, pase se dál a riskuje. Ze zamořené a sousední mapy skot nekupují. Seno spotřebované
  v létě chybí v zimě – zimu řeší dnešní porážka a zima bez sena.
- **Proto rozhoduje roční doba:** na jaře (seno došlo) zasáhne skoro každou ves; po seči 1. 6.
  ves se senem stádo ochrání za cenu zimního krmení; v zimě stojí skot v ohradách beztak.
- **Dopad přes existující mechaniky:** méně volů – méně zoráno ([voli](oxen.md)), méně krav – méně
  mléka a telat na obměnu volů; stádo se obnoví růstem (krávy +40 % ročně), voli výcvikem.
- **Příprava hráče:** seno s rezervou, dost míst v ohradách skotu, ohrada volů dál od ohrad krav.

### Mor

- **Odkud:** od začátku světa (Společné) přijde **vlna moru do celého světa zhruba jednou za
  100 let** (Martin 4. 12. 2026 – Otázka 1: „Ať je pravděpodonost moru taková, že udeří každých
  zhruba 100 let“; na otázku, zda vlna do celého světa, nebo každá ves: „Pro celý svět“) – rok
  vlny dá seed nákaz světa. Skutečné vlny byly častější (Justiniánův mor ≈ každých 12 let; Čechy
  1357–1363, 1380, 15. století), hra je mírnější. Vlna trvá rok a **nakažená je každá čtvrtá
  karavana**, která v tom roce vjede hraničním průsmykem ([obchod](markets.md) – Dálkové karavany;
  Otázka 3: „ok“). Dál jde jen s lidmi, takže **ves ji chytí jen někdy** – ves na rušné stezce,
  kudy jezdí víc karavan a výprav, častěji; ves na vedlejší stezce málokdy.
- **Šíří se jen s lidmi.** Skupina lidí – karavana, obchodní výprava, nákup u sousedů, kovář
  souseda, výjezd vojvody, vojsko, správce, nevěsta, osadníci, zajatci – se **nakazí ve vsi, kde je
  mor**, a **nese ho 30 dní** (Dubrovník 1377 – tolik stačilo, aby se nákaza ukázala). Kde skupina
  v té době stojí (tržní den, pobyt, návrat domů), tam mor přinese. Karavana ho tak roznese po vsích
  podél své trasy a v nakažené vsi se nakazí i zdravá karavana; ves na vedlejší stezce, kam
  karavany nejezdí, unikne.
- **Ve vsi:** mor začne v domácnosti, která skupinu hostila (u tržního dne v jedné ze seedu, u
  návratu výpravy v domácnostech jejích lidí). Z nemocné domácnosti se nakazí každá domácnost do
  **30 m s šancí 50 %**, ostatní ve vsi s šancí **10 %** (setkání v práci) – **rozestupy domů
  pomáhají jako u požáru**. V nemocné domácnosti zemře každý se šancí **35 %** bez ohledu na věk;
  domácnost je nemocná **14 dní** a nepracuje. Mor ve vsi skončí, když už není nemocná žádná
  domácnost (obvykle za 1–3 měsíce).
- **Cíl tvrdosti:** ves s domy těsně u sebe ztratí ≈ třetinu lidí, ves s rozptýlenými dvorci
  ≈ desetinu (Černá smrt 30–50 % tam, kde udeřila; opakované vlny ≈ 10 %). Martin 4. 12. 2026 –
  Otázka 3 (Vlkov se 45 lidmi: domy u sebe ≈ 15 mrtvých, rozptýlené dvorce ≈ 5; ověřit testem):
  „ok“. Ověří unit test na testovacích vsích.
- **Vesničané reagují sami** (Otázka 2: „ok“): do vsi, o které ze zprávy vědí, že je v ní mor ([obchod](markets.md)
  – přehled vsí), nejezdí – na trh, pro řemeslníka ani s nevěstou. Karavana, která o moru ve vsi ví
  z doslechu (jako o mýtu), tam tržní den nedělá. Mrtvé pohřbí na **Hřbitově** – plný hřbitov
  zvedne úmrtnost jako dnes ([hřbitov](cemetery.md)).
- **Zavřená ves** (Martin 4. 12. 2026 – Otázka 2: „ok“; od 5. 12. 2026 [hlídky](patrols.md) –
  Pravidla 10): ves zavřou **hlídky** – stojí-li na mapě vsi její hlídka, která nepouští dovnitř ani
  ven a nepustí ani vlastní lidi (úplné uzavření, patrols.md – Rozhodnutí plánu 10); tlačítko na
  dvorci zmizelo. Ve vsi pod správcem pošle správce hlídky na každou cestu ke kraji mapy, když ví
  o moru do 3 map, a po 30 dnech bez moru je odvolá (patrols.md – Pravidla 10). Karavana projede bez
  tržního dne (mýto platí dál – vybírá se na cestě), ves nevysílá výpravy a nikoho nepřijme (cizí
  výpravy, kovář, sňatky, osadníci). **Vlastní lidé, kteří se vrátí, počkají za vsí do otevření**
  (vrátí se den po něm; dřív 30 dní – Dubrovník) – pro ves nepracují. Cena: žádný obchod ani nákupy
  u sousedů a lidé na cestách. Vojsko nepřítele se zavřenou vsí nezastaví – nakažené vojsko mor
  přinese.
- **Dopady přes existující mechaniky:** úmrtí ubírají štěstí (nejvýš −20 – [štěstí](happiness.md)),
  méně rukou v práci (hlad, nesklizené díly), prázdné domy chátrají, domácnosti se rozpadají jako
  dnes; přeživším zbyde víc půdy a zásob na hlavu.

### Sarančata

- **Nálet:** od začátku světa (Martin 4. 12. 2026 – Otázka 5: „ok“) v průměru jednou za **≈ 50 let**
  přiletí sarančata do světa z jedné strany hranice (ze seedu; od 9. 12. 2026 strany rámce – kruhu
  115 map od středu, [kostra světa](world-skeleton.md) – Hranice po horách) a táhnou jím **≈ 10 map za den**; na mapu přiletí mezi polovinou července a polovinou září
  (1338: Bavorsko 7. 8., Tyrolsko 24. 8.; 1340 září). Na každou mapu roj **sedne s šancí 1/3** (ze
  seedu – jinde přeletí), takže mapa zažije nálet v průměru jednou za ≈ 150 let. Kde sedne, pokryje
  celou mapu (roj až 12 km², mapa ≈ 3,7 km²) – stejně pro všechny vsi mapy.
- **Za 2 dny sežere:** nesklizené obilí na dílech **−80 %**, nesklizenou trávu na loukách (seno,
  otava) **−80 %**, pastvu **−80 %** do konce sezóny (stáda dřív na seno), letošní ovoce sadu
  a hrozny [vinic](wine.md) **−50 %**. Co je sklizené (snopy ve stohu, zrno v jámě, seno ve stohu),
  zůstává. Ozim bývá v srpnu sklizený – nejvíc trpí jař, otava a vinice. **Cíl:** nálet je pro ves
  jako krutý rok – plná pojistka ho pokryje bez úmrtí hladem (Kalibrace – cíl 2; Otázka 6 –
  Martin 5. 12. 2026: „ano“).
- **Líhně** (Otázka 6 – Martin 5. 12. 2026: „ano“): když léto nebylo deštivé, nechá roj v zemi vajíčka a **další rok v květnu a červnu** se
  na mapě vylíhnou mladá sarančata – sežerou **−60 %** zeleného obilí, luk a pastvy. **Vesničané je
  sami vybíjejí** (příkopy, oheň, hole – všichni dospělí jako u hašení): škoda × (1 − odvedená
  práce ÷ potřebná práce), potřeba ≈ **1 člověkoden na hektar** polí a luk vsi. **Slepice** sezobou
  líhně na dílech do 100 m od obydlí – tam poloviční škoda (bavorské vsi 1338).
- **Kolik let** (Otázka 6 – Martin 5. 12. 2026: „ano“): co se nevybije, v červenci vzlétne a na téže mapě sedne znovu – **nejvýš tři roky
  za sebou** (1338–1341, Jan z Viktringu); skončí dřív po deštivém létě nebo když ves líhně vybije
  celé.
- **Příprava hráče:** pojistka zásob, ozim (sklizený před náletem), slepice, dost lidí na vybíjení;
  rozptýlená pole nepomohou – roj sedne na celou mapu.

### Co hráč vidí a ve scéně (návrh Clauda)

- **Upozornění:** „Dobytčí mor“ (na mapě – skot zůstává na seně), „Dobytčí mor v ohradě“, „Mor!“,
  „Mor v Lipnici“ (zpráva o cizí vsi), „Sarančata“, „Líhnou se sarančata“.
- **Kronika:** „Rok 870 – dobytčí mor, uhynulo 24 krav a 6 volů“, „Rok 1381 – mor, zemřelo
  14 lidí; přinesla ho výprava z trhu v Lipnici“, „Rok 1338 – sarančata sežrala jař a otavu“,
  „Rok 1339 – ves vybila líhně sarančat“.
- **Panel dílu:** řádek „Sarančata −80 %“ jako škoda zvěře. **Zavření vsi:** hlídky na cestách
  (panel hlídky – [hlídky](patrols.md)); tlačítko na dvorci není.
- **Ve scéně:** dobytčí mor – uhynulé kusy v ohradě, zahrabávání; mor – lidé nesou mrtvé na
  Hřbitov, čerstvé hroby, u nemocných domů nikdo nevychází, tábor vracejících se za vsí;
  sarančata – tmavý mrak nad mapou, hnědé holé díly a louky, při vybíjení lidé s holemi a ohni
  v příkopech, slepice na polích. Kreslí se jen při změně, animace jen v den náletu.

### Obrana a příprava – doplněk

| Co                                | Proti čemu                  | Kdo                    | Stav |
| --------------------------------- | --------------------------- | ---------------------- | ---- |
| Skot v ohradách na seně           | dobytčí mor                 | ves sama               | nové |
| Ohrady skotu dál od sebe          | dobytčí mor                 | **hráč** (kde staví)   | nové |
| Seno s rezervou, místa v ohradách | dobytčí mor                 | ves sama, **hráč**     | je   |
| Nejezdit tam, kde je mor          | mor                         | ves sama               | nové |
| Zavřená ves, návrat po otevření   | mor                         | **hráč** (správce sám) | nové |
| Rozestupy domů                    | mor, požár                  | **hráč** (kde staví)   | je   |
| Vybíjení líhní, slepice           | sarančata                   | ves sama               | nové |
| Pojistka zásob, ozim              | sarančata, mor (méně rukou) | ves sama               | je   |

### Ověření na Vlkově (5. 12. 2026)

Přepočet Vlkova místo měření na víc vsích (Martin 18. 11. 2026: „na to máme vlkov“; plán
2026-12-04-plagues.md – Úloha 19). Kopie stavu z vývojové DB jen čtením (9. 6. 923: 25 lidí
v 5 domácnostech, 8,5 krávy a 2,4 mláděte, 9 volů, 54 ovcí, zásoby obilí 40 t, seno 4,9 t), mapa
Vlkova se seedem nákaz světa, dopočet v paměti dnešním kódem; srovnání s tímtéž Vlkovem bez
vynucení. Léta 923 a 924 normální.

- **Mor** – vynucený na 20 různých dnů (po týdnu od 15. 6. do 26. 10. 923, pokaždé jiný los):
  průměrně **3,75 mrtvých z 25 (15 %)**, od 0 do 12; mor skončí za 14–17 dní. Vlkov má dvě dvojice domů do 30 m (30 m a 26 m) a jeden dům stranou – leží mezi
  „domy u sebe“ (třetina, u 45 lidí ≈ 15) a „rozptýlenými dvorci“ (desetina, ≈ 5) z Otázky 3;
  zapsáno, neladěno. Mor 15. 6. 923: 5 mrtvých (3 děti, 2 dospělí), nikdo neumře hlady, 31. 8.
  924 má ves 23 lidí (bez moru 27).
- **Dobytčí mor v červenci** (vlna 15. 7. 923, po 1. seči, seno 11,2 t): ves drží celý skot
  60 dní na seně (o 4,2 t sena méně než bez moru), žádná ohrada se nenakazí, nic neuhyne.
- **Dobytčí mor v květnu** (vlna 10. 5. 924, seno 3,4 t): seno stačí jen na voly, krávy se pasou;
  ohrada krav se nakazí 22. 5., voli od ní (do 50 m) den nato. Uhynou 4 krávy (s mláďaty podílem)
  a 7 z 9 volů; za uhynulé voly ves cvičí telata ze stáda (3 krávy). Na konci 1,7 krávy
  s mláďaty (bez moru 10,8) a 5 volů, z toho 3 ve výcviku. Nikdo nehladoví, sklizeň beze změny.
- **Sarančata** (roj 15. 7. 923): sežerou nesklizenou úrodu 1 456 dílů, 80 % sena neposečených
  luk a otavy a polovinu jablek – sklizeň 923/924 **23,0 t místo 31,5 t (−27 %)**. Líhně 924 ves
  vybije 11. 5. celé (škoda 0), druhý rok líhní tak nenastal. Nikdo neumře hlady ani nehladoví;
  zásoby obilí 31. 8. 925 33,4 t (bez náletu 40,6 t). Nejvíc to odnesou stáda: pastva a otava
  −80 % a z menšího výmlatu méně slámy (5,0 t místo 9,1 t) – 1. 11. porážka 12 ovcí a 2 krav,
  v únoru porážka pro seno 33 ovcí a 2 krav (ovce 52 → 2,5); 31. 8. 925 má ves 6 ovcí a 5,7 krávy
  (bez náletu 67 a 14).
- **Dopočet po kouscích** (náhodné kousky 1–25 dní, samostatně den nákazy a dny úmrtí, příchod
  vlny a nákaza ohrady, nálet, 1. 5., 30. 6. a 1. 7.) dá ve všech čtyřech bězích stav bit po bitu
  jako vcelku; zásoby ani stáda nejsou záporné ani `null`. Vlkov bez nákaz a Vlkov
  s mapou nákaz simulují do 31. 8. 924 bit po bitu stejně.
- **Četnost na mapě Vlkova** (seed světa vývojové DB): dobytčí mor 19× za 1000 let (1 : 53;
  naposled 922, příště 932), sarančata 7× (1 : 143; naposled 851, pak už nikdy), vlna moru do
  světa 9× (1 : 111).

**Nalezená chyba (opraveno, `fix(game)`):** úhyn krav se počítal z kusů ohrady na začátku nákazy
– co ze stáda mezitím ubylo jinak (telata do výcviku za uhynulé voly, porážka), mor vzal znovu.
Vlkov v květnu přišel o celé stádo i s mláďaty (10,9 → 0) a kronika psala 5 krav. Nově se
nakažené krávy mění se stádem – uhyne 80 % toho, co ze stáda zbylo (Vlkov 10,9 → 1,7).

**Postřehy k rozhodnutí** (pravidla neměněna):

1. V květnu drží ves na seně jen tolik skotu, kolik dnešní seno pokryje na celé zbývající
   zamoření – nepočítá s tím, že loňský zbytek se při plánu seče stejně zkazí a přibude nové seno.
   Vlkov tak nechal krávy na pastvě (a o ně přišel), ačkoli seno by na ně stačilo.
2. Za uhynulé voly ves cvičí telata ze stáda i v době, kdy mor v ohradě volů ještě běží.
3. Porážka 1. 11. počítá se slámou podle loňského výmlatu – po náletu (i po suchu nebo kroupách)
   je slámy méně a v únoru přijde velká porážka pro seno místo menší v listopadu.

### Rozhodnutí (Martin 4. 12. 2026)

1. **Odkdy mor?** (možnosti: a) novinka s prostředním rokem 1347, b) i raná vlna 541–750,
   c) kdykoli) – „Ať je pravděpodonost moru taková, že udeří každých zhruba 100 let“ → mor od
   začátku světa bez novinky, vlna zhruba jednou za 100 let (místo návrhu jednou za 12 let
   z Otázky 3). Na doplňující otázku, zda jednou za 100 let vlna do celého světa, nebo každá ves:
   „Pro celý svět“ → vlna moru vjede do světa s karavanou a šíří se, ves ji chytí jen někdy
   (rušná stezka častěji).
2. **Kdo zavře ves?** (ves zavírá hráč tlačítkem na dvorci, ve vsi pod správcem správce, když ví
   o moru do 3 map; vesničané sami jen nejezdí tam, kde o moru vědí) – „ok“.
3. **Jak tvrdý mor?** (Vlkov 45 lidí – domy u sebe ≈ 15 mrtvých, rozptýlené dvorce ≈ 5; ověřit
   testem) – „ok“. Četnost vln z této otázky (jednou za 12 let) nahradila Otázka 1.
4. **Jak často dobytčí mor?** (jednou za ≈ 40 let na mapu, vezme 80 % skotu) – „ok“.
5. **Sarančata od začátku světa?** (bez novinky, do světa jednou za ≈ 50 let, na mapu jednou za
   ≈ 150 let) – „ok“.

### Rozhodnutí plánu (návrh Clauda, 5. 12. 2026 – ve hře)

Doplňky, které Martin neřekl a plán je potřeboval (číslování podle plánu
[2026-12-04-plagues.md](../superpowers/plans/2026-12-04-plagues.md)); čísla v `rules-contagion.ts`.

1. **Čísla** podle výš: dobytčí mor 1 : 40 let na mapu, zamoření 60 dní, úhyn 80 % skotu za 21 dní;
   mor vlna 1 : 100 let, nemoc 14 dní, úmrtnost 35 %, zavření 30 dní; sarančata do světa 1 : 50 let,
   na mapu 1 : 3 z těch let, nálet mezi 15. 7. a 15. 9.
2. **Seed nákaz ze seedu světa** na serveru – oprava „ne seed světa“ výš. Odříznutý nováček
   (sídlo bez políčka světa) nákazy nemá, dokud se nepřipojí ke světu.
3. **Vlna moru padá náhodně** s šancí 1 : 100 každý rok – mezery se liší, dvě vlny smějí přijít i pár
   let po sobě. Do světa ji přiveze nakažená karavana.
4. **Dobytčí mor – vlna** vstoupí z bodu hranice (od 9. 12. 2026 na kružnici rámce 115 map), poloměr ze seedu; četnost se ladí tak, aby každá
   mapa uvnitř hranice (střed i okraj) vyšla mezi 1 : 27 a 1 : 60 let (změřeno: střed ≈ 1 : 38,
   okraj ≈ 1 : 44, Vlkov 1 : 53). Od 9. 12. 2026 (rámec 115 map) do vnitřku dosáhne méně vln –
   vln za rok víc (0,0711 → 0,0868, ≈ vlna za 11,5 roku; návrh Clauda, doladěno testem četnosti):
   průměr přes vnitřek hranice po horách 1 : 40, střed ≈ 1 : 38, hranice 100 map od středu
   ≈ 1 : 41, okraj rámce ≈ 1 : 44.
5. **Dobytčí mor ve vsi:** nakazí se ohrada, která se ten den pase; nakažená nakazí ohrady do 50 m;
   kus se zahrabe (Otázka 8 – Martin 5. 12. 2026: „ano“), maso ani kůže se nepoužijí.
6. **Skot na seně:** od příchodu vlny (den předem varování) drží ves ohrady, dokud seno stačí;
   **ves na zamořené nebo sousední mapě skot neprodá ani nekoupí** (zjednodušení „ze zamořené
   a sousední mapy skot nekupují“).
7. **Mor ve vsi** začíná v domácnosti (hostitel tržního dne, návrat výpravy, kováře nebo hostů);
   šíří se do domácností do 30 m s šancí 50 %, jinak 10 %; hájení platí (dospělí v prvních letech
   neumírají, děti méně).
8. **Šance nákazy vzdálených domácností** (`farChance` 0,1) vyšla z kalibrace beze změny: domy po
   15 m ≈ 15,1 mrtvých z 45, dvorce po 60 m ≈ 4,9; úmrtnost 35 % zůstala.
9. **Karavany a mor:** karavana o moru ve vsi ví z doslechu (jako o mýtu) a tržní den tam nedělá;
   nese-li mor, nakazí ves a sama se nakazí v nakažené vsi. Od 8. 12. 2026 ví každá karavana jen
   sama – společná paměť kupců skončila ([zprávy](news.md) – Mor, bod 4).
10. **Zpráva o moru** dojde poštou do vsí do 3 map hned druhý den – zpráva na pivo mor nenese. Od 8. 12. 2026 platí [zprávy](news.md) – Mor: zprávu o moru nese, kdo jde ze vsi do vsi, pošta do
    3 map skončila (Martin 8. 12. 2026: „Ano“ – jedna kategorie zpráv).
11. **Zavřená ves:** žádní kupci ani cizí výpravy a hosté, vlastní výpravy nejedou; kdo se vrátí,
    čeká za vsí – jí, ale nepracuje (nákazu nepřinese). Mýto karavan platí dál. Od 5. 12. 2026 ves
    zavírají hlídky a čeká se do otevření, ne 30 dní ([hlídky](patrols.md) – Rozhodnutí plánu 10).
12. **Správce** zavře ves při zprávě o moru do 3 map nebo moru ve vsi a otevře **jen ves, kterou
    zavřel sám**, po 30 dnech bez zprávy a bez moru; ves zavřenou hráčem nechá zavřenou. Od 5. 12.
    2026 zavírá hlídkami – pošle je a po 30 dnech odvolá; hlídky hráče nechá
    ([hlídky](patrols.md) – Rozhodnutí plánu 11).
13. **Sarančata – nálet:** sednou na mapu 2 dny před škodou; sežerou 80 % nesklizeného obilí,
    luk a pastvy a polovinu ovoce a hroznů; sklizené před náletem zůstane.
14. **Sarančata – líhně** (Otázka 6 – Martin 5. 12. 2026: „ano“): po létě bez deště se
    příští jaro líhnou; **vybíjejí je všichni dospělí napřed před ostatní prací** (jako hašení),
    zbytek roje sedne v červenci znovu jen podílem, nejvýš tři roky za sebou.
15. **Vývojový mód** umí vynutit dobytčí mor, mor i sarančata.
16. **Kronika a upozornění** (mapa, dvorec, panel dílu) – bez popisků a průvodce jako 0 A.D.
17. **Dluhy (5. 12. 2026):** sídlo, které jde do archivu uprostřed moru, rozešle jeho konec
    sousedům (jinak by ves držela zavřenou navždy); hlouček, který opustí domovskou mapu vsi s morem,
    mor vynese, a výjezd s morem ho přinese vsi bez moru (zavřená ves ne).

### Otázky pro Martina (podle důležitosti, po jedné)

Otázky 1–5 rozhodl Martin 4. 12. 2026, otázky 6–8 5. 12. 2026 (výš).

6. **Sarančata jako krutý rok, až tři roky za sebou?** Příklad: v srpnu sežerou Vlkovu jař
   a otavu (jako krutý rok), další dva roky se líhnou a vesničané je vybíjejí – čím víc lidí
   a slepic, tím menší škoda. **Doporučení:** ano. **Rozhodnuto** – Martin 5. 12. 2026: „ano“.
7. **Dobytčí mor jen na skot?** Ovce v pramenech jen jednou (887), koně mají vlastní nákazy
   (791, 896). **Doporučení:** jen skot; ovce a koně později, kdyby chyběly. **Rozhodnuto** –
   Martin 5. 12. 2026: „ano“.
8. **Maso uhynulého skotu?** Ves ho zahrabe, nebo sní? **Doporučení:** zahrabe – maso
   nakaženého kusu se nejí (že by ho jedli, jsem v pramenech nenašel; _neověřeno_). **Rozhodnuto**
   – Martin 5. 12. 2026: „ano“.

### Zdroje (4. 12. 2026)

1. Newfield, T. P.: A Great Carolingian Panzootic. Argos 46, 2012.
   [dspace.stir.ac.uk](https://dspace.stir.ac.uk/handle/1893/11909),
   [shrnutí na medievalists.net](https://www.medievalists.net/2013/08/a-great-carolingian-panzootic/)
2. Wikipedie: [Great Bovine Pestilence](https://en.wikipedia.org/wiki/Great_Bovine_Pestilence)
   (Slavin 2012, Economic History Review).
3. Wikipedie: [First plague pandemic](https://en.wikipedia.org/wiki/First_plague_pandemic).
4. Izdebski, A. a kol.: Palaeoecological data indicates land-use changes across Europe linked to
   spatial heterogeneity in mortality during the Black Death pandemic. Nature Ecology & Evolution,
   2022 (DOI 10.1038/s41559-021-01652-4).
   [mpg.de](https://www.mpg.de/18236353/0210-wisy-black-death-mortality-not-as-widespread-as-long-thought-9347732-x)
5. Manasová, D.: bakalářská práce, ZČU Plzeň (Čechy ve 14. století relativně ušetřeny).
   [dspace5.zcu.cz](https://dspace5.zcu.cz/bitstream/11025/7019/1/Manasova_Denisa_Bakalarska_prace.pdf)
6. Forbes.cz: Zbohatnutí chudých i inovace – co kromě smrti přinesl mor.
   [forbes.cz](https://forbes.cz/zbohatnuti-chudych-i-inovace-co-krome-smrti-prinesl-mor-o-nemz-se-opet-mluvi/)
7. Novinky.cz – populární článek o morech v Čechách.
   [novinky.cz](https://www.novinky.cz/clanek/zena-choroba-horsi-nez-smrt-203051)
8. Muzeum hlavního města Prahy – text k moru 1347–1352, 1380 a 1483.
   [muzeumprahy.cz](https://muzeumprahy.cz/download/250)
9. Mezník, J.: Mor z roku 1380 a příčiny husitské revoluce. Český časopis historický 93, 1995
   (_jen název z bibliografie, neověřeno_).
10. Börner, L., Severgnini, B.: Epidemic Trade (šíření černé smrti 1346–1351 jako obraz obchodu).
    [research.cbs.dk](https://research.cbs.dk/en/publications/epidemic-trade/)
11. Dubrovník 1377 – 30 dní odděleně (Blažina Tomić, Z., Blažina, V.: Expelling the Plague, 2015).
    [npr.org](https://www.npr.org/2021/07/06/1012490871/how-a-medieval-city-dealing-with-the-black-death-invented-quarantine)
12. Rohr, C.: Heuschreckenplagen in Mitteleuropa (vnímání a obrana v pozdním středověku), 2011.
    [db-thueringen.de](https://www.db-thueringen.de/servlets/MCRFileNodeServlet/dbt_derivate_00023892/Rohr_Heuschreckenplagen.pdf)
13. Karel IV.: Vita Caroli – roj u Pulkavy 1338.
    [medievalists.net](https://www.medievalists.net/2015/10/the-emperors-spooky-night/); citováno i u Rohra [12].
14. Regino z Prümu: Kronika k roku 873 – roj z východu v srpnu (anglický překlad S. MacLeana,
    _z druhé ruky_).
15. Brázdil, R. a kol.: Past locust outbreaks in the Czech Lands: do they indicate particular
    climatic patterns? Theoretical and Applied Climatology 116, 2014 (DOI 10.1007/s00704-013-0950-9).
    [muni.cz](https://www.muni.cz/en/research/publications/1136033)

## Dopady na existující mechaniky

- **Úroda** ([pole](fields.md) – Úroda): hrubá úroda dílu × počasí dílu (s ochranou) ×
  (1 − kroupy) × (1 − povodeň) × (1 − smršť) × (1 − zvěř). Odhad úrody dílu v panelu ukazuje
  i počasí, jakmile je vidět.
- **Seno a pastva** ([orání rádlem](oxen.md) – Seno, [strava](diet.md) – Zimní krmení): výnos
  seče × seno roku (s ochranou dílu louky). **Seč 1. 6. plánuje s letošním výnosem** – v suchém
  roce ves poseče víc luk (víc práce), dokud louky stačí. Nosnost pastvy v létě × pastva roku
  (bez ochrany – pastva je celé vsi). Dlouhá zima prodlouží krmení do 30. 4. – co seno nevydrží,
  řeší dnešní porážka v zimě.
- **Seno s rezervou:** plán seče **+15 %** (rezerva na dlouhou zimu a suchý rok). Stojí ≈ 15 %
  práce seče navíc.
- **Zásoby a pojistka** ([pole](history/fields-history.md) – Osev podle zásob): pojistka zůstává **0,5 roční
  potřeby celé energie** – s průměrem let v plánu osevu ji ves v normálních letech udrží.
  **Paměť hladu:** po krutém roce drží ves **10 let pojistku 0,75** (seje víc sama – vesničané
  si zlý rok pamatují), pak zase 0,5. **Aby ji ves opravdu měla** (recenze P3 – Vlkov měl před
  žněmi jen 45–55 % pojistky; Martin 27. 10. 2026: „Ano“): pod pojistkou sňatky čekají
  ([příbuzenství](kinship.md) – Sňatky čekají na zásoby) a ves chce páry k rádlům i na nouzový
  osev hned ([voli](oxen.md) – Kolik volů ves chce, Pod pojistkou).
- **Hlad** ([populace](population.md) – Hlad a vymření): beze změny – nouzová porážka, šetření,
  hlad a úmrtí přijdou samy z menších zásob.
- **Hájení** ([populace](population.md) – Hájení): zůstává, jak je (dospělí v prvních letech
  neumírají hladem). Počasí na ně nebere ohled; místní pohromy prvních 5 let ne (výš).
- **Stavby** ([populace](population.md) – Chátrání a přestavba): povodeň a kroupy ubírají stav,
  požár a smršť stavby zničí – přes dnešní stav, chátrání, zbytek jámy a přestavbu.
- **Les** ([les](forest.md)): smršť vyvrátí stromy jako kácení; kmeny jdou na klády.
- **Obchod:** zásoby a ceny smyšlených sousedů po zlém roce zanikly s nimi; zdražení zboží v kraji (`goodWorth`, např. platba koní za novou ohradu) zůstává a trh se zlým rokem počítá v plánu 2. Dřívější text je v [historii](history/disasters-history.md).
- **Zvěř:** po holomrazné nebo dlouhé zimě 1. 5. ubude navíc 10 % jelení zvěře a 15 % prasat;
  v krutém suchu (málo žaludů) jen poloviční počet selat.
- **Krajina:** beze změny – niva je už dnes v `floodplain.ts`, povodeň ji jen využije.

## Kalibrace

**Cíle:**

1. **Normální okolnosti** (všechny roky normální): ves po hájení **nikdy nehladoví** – žádné
   „Ves hladoví“ (energie pod 90 %), „Ves šetří jídlem“ nejvýš výjimečně v rostoucí vsi
   (Martin, 26. 10. 2026). To je úkol dvojpolí a čísel úrody – musí platit **před** pohromami.
2. **Jeden krutý rok s plnou pojistkou:** žádné úmrtí hladem; nejvýš „Ves šetří jídlem“ před
   žněmi, nouzová porážka smí.
3. **Dva kruté roky za sebou:** dlouhé „Ves šetří jídlem“ až „Ves hladoví“, ves nevymře;
   v hájení dospělí neumírají. Ves se v hladu brání **nouzovými přílohami** (pod pojistkou oseje i díly,
   které ještě neodpočaly – [pole](fields.md)) a sama si na ně vycvičí voly a vyrobí rádla
   ([voli](oxen.md)) – druhý krutý rok tak dopadne na větší plochu a úmrtí hladem přijdou, jen
   když ves nemá kde nouzově osít nebo čím zorat. Cenou je vyčerpaná půda (přílohy pak dlouho
   rodí slabě). **Martin, 27. 10. 2026** (na volbu „nechat nouzové přílohy, jak jsou“, nebo je
   omezit, aby dva kruté roky vzaly 10–25 % lidí): „1“ – tedy nechat. ~~Ves ztratí ≈ 10–25 %
   lidí~~ (původní cíl, návrh Clauda).
4. **S pohromami v průměru:** ≥ 95 % let bez hladu (energie ≥ 0,9).
5. **Nová ves** (osadnické zásoby na 18 měsíců) přežije krutý rok v prvních letech bez úmrtí
   hladem dospělých – poloviční síla počasí už ji nechrání.

**Proč by to mělo vyjít:** ves jí ≈ 70 % energie z pole ([pole](fields.md) – pojistka). Krutý
rok ubere ≈ 50 % čisté úrody → ≈ 35 % roční energie; pojistka 0,5 to pokryje a zbyde ≈ 15 %
(plus maso z porážky bez sena). Druhý krutý rok ubere dalších ≈ 35 % – chybí ≈ 15–20 % roční
energie, ves jí ≈ 80–85 % přídělu a podle [populace](population.md) („Mírný nedostatek (80 %
přídělu) … za rok stojí ≈ 15 % lidí“) přijde o zhruba desetinu až pětinu lidí.

**Jak se to ověří (bez dlouhé kalibrace – ta jen na Martinův pokyn):**

- **Unit testy jádra:** počasí přes 10 000 let dá četnosti z tabulek (±1 %) a shlukování;
  vynucený sled let (jen testy a dev) na ustálené testovací vsi: [krutý] → 0 úmrtí hladem,
  [krutý, krutý] → ves žije, [normální × 10] → bez hladu.
- **`village-calculator.ts`** (ustálený stav, rychlý): přepínač `--weather` s průměrnou úrodou
  0,95 – kolik osevu a práce stojí průměr let.
- **Vlkov a nové vsi:** dev mód **„Vynutit pohromu“** (zlé roky i pohromy; v nabídce hry pod „Vývojářské menu“,
  Martin 14. 11. 2026) ([účty](accounts.md) – dev mód) – Martin projde krutý rok, dva za sebou, povodeň, požár
  a smršť ve hře a sleduje nasycení, porážku, hašení, kroniku.
- **`measure-village`** jen na Martinův pokyn (`--variant disasters`).

**Vlkov po osivu ze zásob** (27. 10. 2026 – [pole](fields.md), Osivo ze zásob; páry k rádlům nahoru
hned, když orba nestačí – [voli](oxen.md)). Převod bez dvojího osiva (návrh Clauda – díly zaseté
postaru mají osivo odpuštěné) a `SEED_STORES.floorRation` 0,6 → **0,75** (návrh Clauda; sucho
v roce 4 při zásobách 30. 6. ≈ 2× pojistky, dvě sucha v letech 4 a 5):

| Scénář                 | Šetří dní | Nejnižší příděl | Úmrtí hladem | Lidé    |
| ---------------------- | --------- | --------------- | ------------ | ------- |
| Normál, roky 1–2       | 43 + 51   | 0,95 / 0,92     | 0            | 44 → 45 |
| Normál, roky 3–6       | 0         | 1               | 0            | 45 → 46 |
| Jeden krutý (roky 4–6) | 5         | 0,97            | 0            | 44 → 46 |
| Dva kruté (roky 4–7)   | 36        | 0,83            | 0            | 44 → 45 |

- **Cíl 1 a 2 splněny.** Roky 1–2 po převodu krátce šetří (dřív 333 a 281 dní, příděl 0,67) –
  Vlkov začíná pod pojistkou s jedním rádlem a první plán ze zásob oseje jen ≈ 930 dílů.
- **Cíl 3 – rozhodnuto (Martin 27. 10. 2026: nouzové přílohy nechat):** po prvním suchu ves oseje o 70–100 % dílů víc (pod pojistkou
  doplní chybějící **hned** a paměť hladu zvedne pojistku na 0,75), takže druhé sucho dá hrubou
  úrodu jako normální rok. Ověřeno i s `cushionYears` 0 (zásoby ≈ 1,4× pojistky): jeden krutý rok
  pak šetří až na příděl 0,77 (cíl 2 padá) a dva kruté stejně bez úmrtí (≈ 370 dní šetří, příděl
  0,76, lidé +2 %); s `floorRation` 0,9 totéž. Úmrtí hladem přijdou až při nasycení pod 0,9
  dlouhé měsíce (STARVATION – při 0,8 ≈ 108 dní k prahu dětí). Skok osevu dělají nouzové
  přílohy pod pojistkou a rádla podle orby – ves se v hladu brání vším, co má; cíl 3 se proto
  změnil (výš), pravidla zůstávají.
- **Pozdější změna (Martin 31. 10. 2026: „2 – osivo se nejí“):** `floorRation` 0,75 → **0,5**
  (past osiva, viz [pole](fields.md) – Osivo ze zásob). Tabulka výše platí pro 0,75; ves nyní
  osivo do roční potřeby sní až pod polovinou přídělu – po krutém roce víc hladu krátce, plný osev.

## Obrana a příprava (bez nových velkých mechanik)

| Co                             | Proti čemu                  | Kdo                             | Stav                     |
| ------------------------------ | --------------------------- | ------------------------------- | ------------------------ |
| Pojistka zásob 0,5 (0,75)      | zlý a krutý rok             | ves sama                        | je; nově paměť hladu     |
| Obilné jámy                    | požár, ztráty skladováním   | ves sama                        | je; nově ne pod 1,2 m    |
| Ozim i jař                     | holomráz × sucho            | ves sama (osevní postup)        | je                       |
| Stromy mezi poli, sad, jabloně | sucho, holomráz, kroupy     | **hráč** (co nechá a co vysadí) | nově ochrana dílu        |
| Rozptýlená pole mimo nivu      | kroupy, povodeň, mokré léto | **hráč** (kde zakládá pole)     | je                       |
| Seno s rezervou +15 %          | sucho, dlouhá zima          | ves sama                        | nové pravidlo            |
| Dobytek jako živá zásoba       | zlý rok                     | ves sama (nouzová porážka)      | je                       |
| Rozestupy staveb, zeleň mezi   | šíření požáru               | **hráč** (kde staví)            | je                       |
| Řetěz s vědry                  | požár                       | ves sama (všichni dospělí)      | nové                     |
| Obchod, hřivny                 | zlý rok, chybějící seno     | **hráč**                        | je; nově ceny podle roku |

## Co hráč vidí (UI jako 0 A.D.)

- ~~**Horní lišta:** ikona počasí roku (prasklá zem, mrak s deštěm, sněhová vločka s mrazem), jen
  když léto nebo zima nejsou normální a už jsou vidět (sloupec „Kdy je vidět“); slova
  v `Tooltip` („Kruté sucho – jař a seno o polovinu slabší“). Dobré léto: klas se sluncem.~~
  **Bez ikony v liště** – Martin 14. 11. 2026: „Pojďme to udělat tak, aby tyto ikony nebyly
  potřeba. Deštivé léto je vidět, protože prší. Povodeň je na mapě taky vidět. Dlouhá zima – to
  že sníh dlouho leží je také vidět.“ Sucho a holomráz ukazuje scéna (Ve scéně – slunce praží,
  jinovatka); upozornění, kronika a odhad úrody dílu zůstávají. Dobré léto vypadá jako běžné – Martin 14. 11. 2026: „Dobré léto považujme za standard.“
- **Upozornění** (krátká, mizející, jako „Ves šetří jídlem“): „Sucho – nejvíc trpí pole bez
  stromů“ (Martin schválil 27. 10. 2026), „Mokré žně“, „Holomráz – ozim vymrzá“, „Kroupy
  potloukly obilí“, „Povodeň“ (velikost vody v popisku – „Stoletá voda“), „Hoří!“, „Vyhořel dům“,
  „Smršť“. Z jiné vsi hráče s jejím jménem.
- **Kronika:** „Rok 812 – kruté sucho, úroda o třetinu menší“, „Kroupy potloukly 4 díly
  (−1 200 kg)“, „Stoletá voda zaplavila 3 díly a 2 obydlí“, „Vyhořel dům Radoslavův – hasila
  celá ves“, „Silná smršť zbořila 3 domy a vyvrátila 140 stromů“, „Sousedé hladoví – obilí
  zdražilo“.
- **Díl pole:** **ikona ochrany** (zeleň a vlhkost – lístky 0–4, popisek „Stromy chrání před
  suchem“), v odhadu úrody řádky „Sucho −25 %“, „Kroupy −60 %“, „Povodeň −70 %“ (jako škoda
  zvěře); naplavenina jako vyšší úrodnost.
- **Obchod:** u obilí ikona zdražení, když je kraj po zlém roce.
- **Povodeň** v popisku i výška nad běžnou hladinou („Stoletá voda – 2 m nad hladinou“).
- **Scéna** – sekce Ve scéně níž.

## Ve scéně

Martin, 27. 10. 2026: „Jinak je to dobré“ – s dvěma doplňky: „Když je sucho, šlo by nějak
zintenzivnit světlo ve scéně? Ať to vypadá, že slunce opravdu praží?“ a „Když přijde bouřka
s kroupami, chci, aby scéna potemněla a blýskalo se.“ Zbytek je návrh Clauda, schválený týmiž
slovy.

Jen když pohroma nastane – **výchozí letní vzhled (`REFERENCE_DAY`) se v normálním roce nemění**.
**Animace jen v den pohromy**, jinak se **kreslí jen při změně** (vzhled počasí se mění nejvýš
jednou za herní den jako roční období). Světlo navazuje na světlo, roční období a den a noc scény
([mapa kódu – scéna](../code/scene.md): `season-look.ts`, `day-light.ts`, `sun-shadows.ts`) –
počasí je další násobek světla a barev období, ne nové osvětlení.

- **Sucho**
  - Pole a louky **žloutnou a hnědnou podle síly sucha**; **chráněné díly za stromy zůstávají
    zelenější** (ochrana dílu jde do barvy dílu).
  - Obilí je nižší a řidší, v potoce méně vody, tůně se zmenší.
  - **Slunce praží** (Martin): silnější a teplejší slunce – jasnější, žlutější světlo a ostřejší
    stíny, vybledlá obloha a opar, případně tetelení vzduchu nad poli v poledne.
- **Deštivé léto**
  - Ve dnech deště prší (částice), je zataženo a šedé světlo. Déšť chodí v obdobích 2–4 dnů za sebou a mezi nimi je sucho (Martin 14. 11. 2026: „Příjde mi, že ve hře nějak často prší“ – na volbu seskupit: „Seskupit“); podíl deštivých dnů zůstává ≈ 0,55 × mokro, nejvýš ½.
  - Kaluže na cestách a v nivě.
  - Tmavší a sytější barvy, před žněmi polehlé obilí.
- **Holomráz:** jinovatka bez sněhu; na jaře řídký, místy žlutý ozim, kde vymrzl, prosvítá hlína.
- **Dlouhá zima:** sníh do dubna, pozdní jaro (listí a tráva o 3 týdny později).
- **Kroupy**
  - V den bouřky tmavá mračna a bílé kroupy v pruhu.
  - **Scéna potemní a blýská se** (Martin) – záblesky světla celé scény, ne jen obloha; hrom.
  - Potom pruh potlučených a polehlých polí, sad bez jablek, poškozené střechy.
- **Povodeň**
  - Voda rozlitá do výšky dané povodně několik dní (3 dny), pak ustupuje.
  - Potom hnědé bahno a naplavenina na polích a loukách (2 týdny od povodně – `FLOOD.mudDays`,
    do té doby ves drží záznam povodně pro scénu), naplavené větve, zřícené domy v hluboké vodě.
- **Požár**
  - Oheň a kouř nad domem – znovu použitý oheň z klučení (`clearing-fire.ts`) a dým vsi.
  - **Řetěz lidí s vědry** od nejbližší vody, rovnoměrně rozestavěných: kde je rozestup do 2,5 m,
    podávají si vědra, jinak chodí každý po svém úseku (jako v 0 A.D.).
  - Hořící stoh; potom ohořelé trosky, dokud se dům neobnoví.
- **Smršť**
  - Tmavý trychtýř s vířícím prachem přejde po stopě za pár sekund.
  - Potom pruh vyvrácených stromů (padlé kmeny), rozmetané stohy, polehlá pole a poškozené nebo
    zřícené stavby.
- **Všude:** upozornění, kronika a škoda v panelu dílu; u povodně výška nad běžnou hladinou.
- **Zvuky** (volitelně): déšť, hrom a kroupy, praskání ohně, hukot smrště.

## Pro implementaci (poznámky, ne kód)

Podrobně v [plánu](../superpowers/plans/2026-10-27-disasters.md).

- **Čísla** v novém `rules-disasters.ts` (`WEATHER`, `PROTECTION`, `HAIL`, `FLOOD`, `FIRE`,
  `FIREFIGHTING`, `TORNADO`, `DISASTER_TRADE`) s odkazy na sekce tohoto návrhu; změna čísla =
  i text zde.
- **Doména:** `weather.ts` – počasí roku ze seedu počasí mapy (čistá funkce; shlukování přes
  předchozí roky omezené na pár let zpět, ať je to O(1)); `part-protection.ts` – ochrana dílu;
  `disasters-*.ts` – kroupy, povodeň, požár, hašení, smršť. Pořadí v `simulate.ts` pevné.
- **Stav:** volitelné `VillageState.weatherSeed` (kopie seedu počasí mapy – každá ves počítá
  počasí sama, bez sdíleného stavu) a `VillageState.disasters` (ochrana dílů, škody po dílech,
  dnešní požár a řetěz, paměť hladu). Starší vsi se převedou při načtení jednou a idempotentně.
- **Server je autorita** – klient dostane jen počasí, které už je vidět, nikdy budoucí ani seed.
- **Scéna:** typy z jádra a `lib/village-view.ts`; `season-look.ts` dostane vstup počasí roku
  (sucho, mokro, sníh) – při normálním roce beze změny vzhledu; voda povodně jako samostatná
  plocha nad zatopenými políčky (`needsRender` při změně), oheň a dým z existujících tříd.

## Navazuje

- [Pole](fields.md) – Úroda („Bez náhody“ končí), Osev podle zásob (pojistka, průměr let), Obilné
  jámy; [orání rádlem](oxen.md) – Seno; [strava](diet.md) – Zimní krmení, Nouzová porážka,
  Náměty – Nákazy (dobytčí mor ve fázi 2); [populace](population.md) – Hlad a vymření, Hájení,
  Přestavba; [zvěř](wildlife.md) – Škody (stejný model škod po dílech, vzdálenost od lesa);
  [les](forest.md) – kácení a klády; [obchod](trade.md) – Sousedé; [krajina](landscape.md) – niva
  potoka; [válka](war.md) – vypálení vsi později stejnou cestou jako požár.

## Rozhodnutí

| Rozhodnutí                                                                                                                  | Kdo                                                    |
| --------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Ves zatím v ideální krajině, bez pohrom a neúrody                                                                           | Martin (24. 10. 2026)                                  |
| Napřed dvojpolí a kalibrace, ať ves za normálních okolností nehladoví; pak pohromy                                          | Martin (26. 10. 2026)                                  |
| Úroda bez náhody, dobré a špatné roky až s počasím; hájení se pak rozšíří i na neúrodu                                      | Martin                                                 |
| Pojistka 0,5 se doladí s hubenými roky                                                                                      | Martin (19. 10. 2026)                                  |
| Počasí pro celý kraj (mapu), kroupy, povodeň a požár po vsích                                                               | Martin (27. 10. 2026)                                  |
| Nová ves 5 let bez místních pohrom; počasí naplno, bez poloviční síly 30 let                                                | Martin (27. 10. 2026)                                  |
| Fáze 1: sucho, deštivé léto, krutá zima, kroupy, povodeň, požár; dobytčí mor ve fázi 2                                      | Martin (27. 10. 2026)                                  |
| Bez pevných historických událostí                                                                                           | Martin (27. 10. 2026)                                  |
| Sucho 14 % (4 % kruté); ochrana dílu ze zeleně (30 → 150 m, solitéry +0,25) a vlhkosti (±0,2); ztráta × (1 − 0,5 × ochrana) | Martin (27. 10. 2026)                                  |
| Deštivé léto 15 % (11 + 4); niva −0,2, svah +0,2, zeleň ne; výmlat +20 %                                                    | Martin (27. 10. 2026)                                  |
| Holomráz 9 % (ozim ×0,65, zeleň pomáhá, vyvýšené −0,2); dlouhá zima 9 % (seno +30 dní, osev později)                        | Martin (27. 10. 2026)                                  |
| Kroupy 6 %, VI–VIII, pruh 300 m, −60 % (okraje −30 %), × (1 − 0,4 × zeleň), bez směru; sad −40 %, střechy o rok             | Martin (27. 10. 2026)                                  |
| Povodeň podle doby návratu (malá až tisíciletá), o stupeň výš po dlouhé zimě / v mokrém létě                                | Martin (27. 10. 2026)                                  |
| Škody povodně po stupních hloubky; od pětisetleté vody 2 % úmrtí v zatopeném domě; naplavenina +10/20/30 %, strop 130 %     | Martin (27. 10. 2026)                                  |
| Požár 0,4 %/stavbu/rok s násobky; přeskok 70 % / 40 %, zeleň půlí; stoh do 12 m; lidé neumírají                             | Martin (27. 10. 2026)                                  |
| Hasí všichni dospělí řetězem s vědry od nejbližší vody, rovnoměrně, účinnost min(1; 2,5 ÷ rozestup)                         | Martin (27. 10. 2026)                                  |
| Smršť (tornádo) v první fázi s obvyklou středoevropskou četností                                                            | Martin (27. 10. 2026)                                  |
| Smršť: stopa ze seedu mapy, 0,5 / 10 000 km² ročně, síly F0–F4, úmrtí jen F3–F4 („Takhle vzácné tornádo je dobré“)          | Martin (27. 10. 2026), čísla návrh Clauda (rešerše §6) |
| Ve scéně: návrh Clauda („Jinak je to dobré“); v suchu slunce praží, při kroupách scéna potemní a blýská se                  | Martin (27. 10. 2026)                                  |
| Četnosti léta a zimy v tabulkách; zlé roky se shlukují ×1,25; násobí se hrubá úroda, osivo celé                             | návrh Clauda (rešerše), schváleno                      |
| Řada zlých let (Vlkov 834–836) – pohromy beze změny, posílit odolnost (zásoba na zlý rok)                                   | Martin (2. 11. 2026: „a“)                              |
| Osev počítá s průměrem let 0,95; paměť hladu – pojistka 0,75 na 10 let po krutém roce                                       | návrh Clauda, schváleno                                |
| Seno s rezervou +15 %; seč plánuje s letošním výnosem                                                                       | návrh Clauda, schváleno                                |
| Sousedé po zlém roce: poloviční zásoba obilí a ×1,5 cena; po krutém čtvrtinová a ×2                                         | návrh Clauda (rešerše), schváleno                      |
| Seed počasí mapy na serveru (ne seed krajiny), klient vidí jen počasí, které už nastalo                                     | návrh Clauda                                           |
| Požár přeskakuje řetězově z každé stavby, která chytí (12 m 40 %, 6 m 70 %, zeleň ½, řetěz s vědry ho zastaví)              | Martin (27. 10. 2026)                                  |
| Výška povodně společná pro celý kraj (tentýž potok) z počasí kraje; škody a 5letá ochrana po vsích                          | Martin (27. 10. 2026)                                  |
| Čísla škod povodně a smrště; den povodně v kraji; co je zeleň, solitér, u vody, vyvýšené a svah                             | návrh Clauda                                           |
| Mor, dobytčí mor a sarančata od začátku světa, bez novinky                                                                  | Martin (4. 12. 2026)                                   |
| Mor: vlna do celého světa zhruba jednou za 100 let s karavanou (každá čtvrtá karavana roku vlny), dál jen s lidmi           | Martin (4. 12. 2026), čtvrtina karavan návrh Clauda    |
| Ves zavře hráč (od 5. 12. 2026 hlídkami), pod správcem správce (mor do 3 map); vesničané nejezdí, kde o moru vědí           | Martin (4. 12. 2026: „ok“)                             |
| Mor: Vlkov se 45 lidmi – domy u sebe ≈ 15 mrtvých, rozptýlené dvorce ≈ 5; ověřit testem                                     | Martin (4. 12. 2026: „ok“)                             |
| Dobytčí mor jednou za ≈ 40 let na mapu, v nakažené ohradě 80 % skotu                                                        | Martin (4. 12. 2026: „ok“)                             |
| Sarančata do světa jednou za ≈ 50 let, na mapu jednou za ≈ 150 let                                                          | Martin (4. 12. 2026: „ok“)                             |
| Sarančata jako krutý rok a líhně až tři roky                                                                                | Martin (5. 12. 2026: „ano“)                            |
| Dobytčí mor jen na skot                                                                                                     | Martin (5. 12. 2026: „ano“)                            |
| Uhynulý skot se zahrabe                                                                                                     | Martin (5. 12. 2026: „ano“)                            |

## Otázky pro Martina – rozhodnuto 27. 10. 2026

1. **Kraj** – „První možnost“: počasí pro celou mapu, kroupy, povodeň a požár po vsích.
2. **Hájení** – „Pětiletou ochranu“: 5 let bez místních pohrom, bez poloviční síly počasí.
3. **Požár, nebo dobytčí mor** – „Pojďme na požár“: požár v první fázi, mor ve druhé.
4. **Dějiny v kalendáři** – „Ne, pevné historické události zatím nebudou“.
5. **Síla** – Martin prošel a schválil četnosti každé pohromy zvlášť (sucho, deštivé léto, krutá
   zima, kroupy, povodeň, požár); tornádo s obvyklou středoevropskou četností.

6. **Požár a povodeň** – „Ano a ano“: požár přeskakuje řetězově z každé stavby, která chytí;
   výška povodně je společná pro celý kraj (tentýž potok), škody a ochrana nové vsi po vsích.

**Drobnosti návrhu Clauda, které se ověří při implementaci** (Martin je může kdykoli změnit):
čísla škod povodně podle hloubky a škody smrště podle síly.
