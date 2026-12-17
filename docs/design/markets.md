# Obchod – trhy, kupci a mince (issue #11)

Stav: **schváleno** – Martin 22. 11. 2026 na otázku „Schvaluješ oba návrhy a takové pořadí?“ (obchod s trhy a mincemi, zlato a klenoty; šest plánů: konec smyšlených sousedů, trh bez mincí, vesničané a správce na trhu, kupci a mince, otroci, zlato): „Ano“. Co řekl Martin, je u bodu s datem; ostatní je návrh
Clauda. **Plán 1 (konec smyšlených sousedů) hotový 23. 11. 2026** (větev `feat/markets-1`, issue #11) – viz Rozhodnutí plánu 1. **Plán 2 (trh bez mincí) hotový 23. 11. 2026** (větev `feat/markets-2`, issue #11) – viz Rozhodnutí plánu 2. **Plán 3 (vesničané, správce, zakázky, lidé a sňatky se skutečnými sousedy) hotový 24. 11. 2026** (větev `feat/markets-3`, issue #11) – viz Rozhodnutí plánu 3. **Plán 4 (kupci a mince) hotový 26. 11. 2026** (větev `feat/markets-4`, issue #11) – viz Rozhodnutí plánu 4. **Plán 5 (otroci) hotový 26. 11. 2026** (větev `feat/markets-5`, issue #11) – viz Rozhodnutí plánu 5. **Plán 6 (zlato a klenoty) hotový 27. 11. 2026** (větev `feat/gold-6`, issue #13) – viz [gold.md](gold.md), Rozhodnutí plánu 6. Nahrazuje obchod se smyšlenými sousedy ([obchod](trade.md) – Sousedé, varianta a) a navazuje na rozpracovaný
návrh [sousedních vsí](neighbours.md), jehož body 2–8 Martin odložil právě do této kapitoly.

## Proč

Martin, issue #11 „Obchod“ (22. 11. 2026): „Hráč může vytvořit obchodní výpravu, určit co poveze a kam; Hráči bude mít
k dispozici určité informace o okolních vesnicích, zejména kdy tam kdo přijel s čím obchodovat. Časem by to mělo vést
k tomu, že vzniknout takzvané trhové vsi - místa, kde se v určitá období bude scházet víc obchodních výprav nabídka zboží
tak bude pestřejší a je větší pravděpodobnost, že tam hráči nakoupí či prodají to co potřebují; Obchodní stezka - po
obchodních stezkách budou jezdit karavany cizích obchodníků a budou prodávat či nakupovat luxusní zboží; Díky cizím
obchodníkům se do hry dostanou mince - obchodníci jimi budou platit za zboží“.

## Martinova rozhodnutí (22. 11. 2026)

- **Trh ve vsi:** na otázku, s kým výprava v cílové vsi obchoduje – s tou vsí, nebo s výpravami a kupci, kteří tam jsou:
  „Obojí ve vsi bude prostě přechodně víc nějakého zboží a bude jedno, jestli jsou kupců nebo té vsi. Příklad: Když
  z vesnice A přiženou do vesnice B stádo krav, tak se to přičte ke kravám, které už ve vesnici B byly. Pokud si kupci
  z vesnice C krávy koupí, tak se napřed pro uspokojení poptávky použijí krávy z vesnice B a pak až z vesnice A.
  Samozřejmě z vesnice B se použije jen tolik krav, kolik jich chce vesnice skutečně prodat“.
- **Jak dlouho a co s neprodaným:** „Výprava bude mít určeno, jak dlouho na místě zůstane. Po tu dobu bude samozřejmě
  pracovní síla chybět ve zdrojové vsi. Ideální je, když se na blízké lokální trhy bude jezdit každý týden a jen na jeden
  den, tj. ráno se vyrazí a večer vrátí, na vzdálenější výroční trhy se pojede déle tak bude lepší tam i déle zůstat. Vše
  ale závisí na hráči. Co se neprodá, berou si obchodníci zpátky domů“.
- **Cena a mince:** „Klidně ty mince můžeme navrhnout už teď. Mince (peníze obecně) jsou univerzálním nositelem hodnoty.
  Trh se tedy bude řídit nabádkou a poptávkou a každí zboží bude mít svou hodnotu vyjádřenou v mincích. Nezapomínej, že
  mince jsoi také komodita a tudíž jich může být hodně (inflace) nebo málo (deflace)“.
- **Odkud mince:** na otázku, zda má mít na začátku světa každá ves mince, nebo přijdou až s kupci a se zlatem: „Až
  s kupci. Slované začali razit vlastní mince až kolem roku 950“ (ražba – [zlato a klenoty](gold.md)).
- **Co kupci kupují:** „Cizí kupci nakupují zlato, šperky (tj. zlato, ale o polovinu dráž), med, vosk, kožešiny
  a otroky. Klidně to může být tak, že vojvoda vsi na kupecké stezce nakupuje všechny tyto komodity od okolních vsí aby
  je pak mohl sám výhodně prodat cizím kupcům“.
- **Co kupci prodávají:** „Prodávají meče, kroužkové košile a helmy. Později o třeba rozšíříme“.
- **Otroci:** na otázku, koho smí ves prodat jako otroka: „Zajatce a to ještě navíc pohany. Křesťany do lze usídlit ve
  vlastní vesnici, ale nelze je prodat“.
- **Co hráč ví o vsích:** „hráč bude mít někde přehled vesnic se vzdáleností a když si tu vesnici rozklikne, tak o ní
  uvidí nějaké základní info (přibližný počet obyvatel, domů, jaký řemesla ve vesnici jsou a právě kdy tam přijel jaký
  obchodník), které by se dozvěděl kdokoliv, kdo by v té vesnici zašel na pivo“.
- **Trhové vsi:** na otázku, zda má být trhová ves vyznačená, nebo vznikne sama: „Vznikne sama“.
- **Kupci na stezce:** na doporučení, že karavana jede po stezce několikrát do roka a v každé vsi u stezky se zastaví na
  den, kde je víc obchodníků déle: „Ano. Postupně to povede ke vzniku trhových vsí a měst na kupeckých stezkách“.
- **Vesničané a správce:** na otázku, zda mají vesničané sami jezdit na trh pro nástroje, keramiku a osivo: „Ano“;
  správce je NPC hráč – smí skoro vše co hráč (Martin 22. 11. 2026 u lovu: „Správce je vlastně NPC hráč, takže by měl
  mít možnost dělat téměř vše, co skutečný hráč“).
- **Platba, dokud nejsou mince:** na doporučení zápočtu přes celý trh v mincovní míře (každý prodá, co přivezl, a za
  utrženou hodnotu si vezme jiné zboží, i od někoho jiného): „ANo, přesně tak“.
- **Co nabízí a shání hostitelská ves:** na otázku, zda o tom má i ve vsi hráče rozhodovat výpočet potřeby (jako u dávek),
  nebo si to hráč nastaví sám (doporučení Clauda: výpočet, hráč řídí vlastní výpravy): „ano“.
- **Nákup výpravy:** na doporučení, že výprava dostane jen seznam, co prodat a co nakoupit, a obchoduje za cenu toho dne
  (bez cenových mezí): „ok“.
- **Města na stezkách:** na doporučení, aby na mapách podél kupecké stezky smějí vznikat i vsi synů a dalších hráčů
  (prémiovou výhodou zůstane brod nebo průsmyk): „ok“.
- **Spodní cena** (od 16. 12. 2026 ji nahrazuje Ves neprodá pod cenou práce níž): na otázku Clauda „Má mít prodávající spodní cenu, pod kterou neprodá?“ (bez dna cena při přebytku klesá
  o 10 % každý tržní den – po zhruba 140 dnech by si výprava odvezla 20 klád za 5 g sýra) Martin 23. 11. 2026 zvolil
  možnost „Ano, výchozí hodnota“ (popis možnosti od Clauda: „Nikdo neprodá pod tím, co má zboží ve hře cenu dnes (hodnota
  v obilí přepočtená na mince). Co se za tu cenu neprodá, zůstane hostiteli nebo si to výprava odveze domů. Nahoru roste cena
  volně.“).
- **Horní cena:** na otázku Clauda „Cena na trhu nahoru roste volně, jak jsi zvolil. Když ale ves obilí shání každý tržní
  den a nikdo ho nepřiveze, cena roste o 10 % denně bez konce. Po 50 tržních dnech je obilí 117× dražší, po 100 dnech
  13 800×, a kdo pak přiveze pár kil, odnese za ně obrovské množství zboží. Co s tím?“ (možnosti: „Cena se hýbe jen při
  obchodu“, „Strop 10× výchozí hodnoty“, „Nechat bez stropu“) Martin 23. 11. 2026 zvolil možnost „Nechat bez stropu“ –
  cena nahoru nemá mez, kód se nemění.
- **Otrok:** na otázku, zda jde zajatého pohana prodat jen hned po odvedení, nebo kdykoli, dokud je pohan: „Kdykoliv. Od
  zajetí bude prostě vedený jako otrok“.
- **Měšec kupců:** po shrnutí plánu 6 (kupec za průjezd koupí nejvýš 60 g zlata, protože má měšec 60 mincí) Martin 27. 11. 2026: „Kupcům neomezuj měšec.“ – viz Měšec kupců bez dna níž.
- **Hodnota mince:** Martin 27. 11. 2026: „1 mince = 2.4g zlata = 90 kg obilí“ – kurz 90 kg obilí za minci, rozhodnutí
  a jeho důsledky v [zlatě](gold.md) (Mince 2,4 g zlata za 90 kg obilí).
- Z návrhu [sousedních vsí](neighbours.md) (22. 11. 2026): sousedé jsou skutečné vsi – vsi rodu vzniklé odchodem syna
  při přelidnění i vsi jiných hráčů; ves bez spojení s okolím neobchoduje a lidé se berou mezi sebou, se sousedy je na
  náhodě, ze které dostupné vsi přijde ženich nebo nevěsta; „Řemeslníkovi je jedno, kdo mu platí za výrobky“.

## Ves neprodá pod cenou práce (Martin 16. 12. 2026)

Nahrazuje rozhodnutí Spodní cena z 23. 11. 2026. Claude navrhl snížit výchozí hodnotu klády, Martin:
„No a neměl by to určovat trh?“ K tomu, že by bez dna vsi prodávaly hluboko pod cenou vlastní práce:
„No ale proč by prodávaly, když by na tom prodělávaly?“ a „No teď jsme řešili, že trh by rozhodoval
i pod ní“. Na otázku „ceny zboží i hodnota mincí se hýbou volně oběma směry, ves neprodá, když by na
tom prodělala, a zlato se dál mění za mince podle váhy?“ odpověděl: „Ano“.

1. **Cenu určuje trh.** Samostatné pravidlo o spodní ceně není. Prodávající ale neprodá, když by na
   prodeji prodělal – tedy za míň, než kolik stála práce. Pod cenu práce proto žádný obchod nevznikne
   a cena se tam při přebytku sama zastaví; neprodané zůstane doma nebo se vrátí s výpravou.
2. **Cena práce** je výchozí hodnota zboží v kg obilí (`TRADE_GOOD_VALUES`). Kláda, kámen, kůže
   a kožešina se přepočetly podle práce, člověkoden za 4 kg jako u řemeslníka: kláda 2 čd = **8**
   (dřív 40), m³ kamene 1,5 čd = **6** (60), kůže skotu 10 h = **4** (20), kožešina 3 h = **1,2** (8).
   Vozy mají klády v ceně: dvoukolák **288** (320), čtyřkolák **576** (640). Ostatní hodnoty zůstávají.
3. **Mince zdražují i zlevňují.** Hladina trhu smí klesnout pod 1 (dřív nejméně 1): kde mincí chybí,
   koupí se za ně víc vzácného zboží. Za míň mincí, než kolik stála práce (mince = 90 kg obilí), ale
   nikdo neprodá, ani kupci. Zboží, které už na ceně práce je, proto hladinu nesnižuje (návrh Clauda).
4. **Zlato** se dál mění za mince podle váhy, 2,4 g za minci.
5. **Prémiové krajiny** počítají s týmiž hodnotami; cíl dorovnání je přeměřený
   ([prémiové krajiny](premium-landscapes.md) – Přeměřeno 16. 12. 2026).
6. **Kožešiny u kupců** (Martin 17. 12. 2026 na „zvýšit množství kožešin na 300 a zároveň snížit váhu jedné
   kožešiny z 1 kg na 0,2 kg?“: „ano“): kupec jich má na seznamu **300** (dřív 60) a kus váží **0,2 kg** – zaječí
   nebo liščí kůže víc neváží a měšec karavany zůstane skoro stejný (3 328 → **3 350 mincí**; s kilovou kožešinou by
   klesl na 2 240). Důvod: po přecenění podle práce dala karavana s deseti zastávkami za samotné kožešiny méně než
   minci a nekoupila žádnou, teď jich koupí ≈ 210 za 3 mince. 300 není pevný strop – kolik kupec koupí, určuje díl
   měšce, s jedinou vsí na trase i víc. Pod 75 kožešin (jedna mince) je kupec samotné nekoupí.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** obchodní výpravu sestaví hráč (co veze, kam, jak dlouho zůstane) – správce a vesničané stejně (Martin).
- **Cíl:** trh je každá ves, kam výpravy jezdí; trhové vsi a města na kupeckých stezkách vzniknou samy (Martin).
- **Cíl:** ceny v mincích podle nabídky a poptávky, mince jako zboží – inflace a deflace (Martin).
- **Cíl:** mince přicházejí s cizími kupci na dálkových obchodních stezkách (Martin); zlato se mění za mince ([zlato
  a klenoty](gold.md)).
- **Ne-cíl (teď):** užití mečů, kroužkových košil a helem v boji – navrhne se s válkou (zbroj jako zboží ano).
- **Ne-cíl (teď):** další zboží kupců („Později o třeba rozšíříme“).
- **Anti-cíl:** smyšlený soused nebo trh jako nekonečný zdroj; zboží bez cesty a práce.

## Pravidla (návrh Clauda)

1. **Konec smyšlených sousedů:** obchod, nákupy u sousedů, výměna lidí, koně a kování od souseda jdou jen se skutečnými
   vsemi (neighbours.md); ves bez spojení s okolím neobchoduje (Martin) – ověří se přepočtem, že Vlkov bez obchodu přežije.
2. **Obchodní výprava:** hráč (správce, vesničané) zvolí cílovou ves ze známých vsí (přehled – bod 8), co prodat a co
   nakoupit (seznam, bez cenových mezí – Martin) a dobu pobytu; lidé a zvířata výpravy chybí doma po celou cestu a pobyt.
   **Cesta podle vzdálenosti** – k blízké vsi ráno tam a večer zpět, do vzdálenější přes víc map (Martin: „na blízké
   lokální trhy … ráno se vyrazí a večer vrátí“), po stezkách a krajinou (nosiči, vozy, dobytek po svých). Výprava prodá,
   co veze, za cenu toho dne a za utrženou hodnotu nakoupí ze seznamu, co jde; co se neprodá, vrátí se (Martin).
3. **Trh ve vsi:** zboží hostitelské vsi, které chce prodat (přebytek nad vlastní potřebou podle výpočtu potřeby jako
   u dávek – i ve vsi hráče, Martin „ano“), a zboží přítomných výprav a kupců tvoří jednu nabídku; kupující bere napřed
   zboží hostitelské vsi a pak přespolních (Martin), mezi přespolními v pořadí příjezdu. Co hostitelská ves shání,
   nakupuje stejně jako výpravy. Trh a jeho cenu drží stav hostitelské vsi; vsi se dopočítávají zvlášť, proto se
   výsledek obchodu (zboží, tržba) zapíše výpravě schránkou vsi a do vlastní vsi přijde s jejím návratem (návrh Clauda).
   Ves, kterou server zrovna dopočítává zpětně (nikdo ji nehraje), jede na trh až od chvíle, kdy je zase aktuální.
4. **Cena v mincích:** každé zboží má na každém trhu cenu v mincích, která se po každém tržním dni posune podle toho, kolik
   se ho žádalo a nabízelo (víc poptávky – dráž, víc nabídky – levněji); trh si pamatuje poslední cenu; pod cenou práce nikdo neprodá (Ves neprodá pod cenou práce – Martin 16. 12. 2026), nahoru roste volně. Mince jsou zboží:
   kde a když je jich v oběhu hodně proti zboží, ceny v mincích rostou (inflace), kde málo, klesají (deflace). Výchozí
   ceny pro první kupce z dnešních hodnot zboží v kg obilí (trade.md – Obchod) pevným kurzem (návrh Clauda, číslo
   v `rules`).
5. **Než přijdou mince:** platí se **zápočtem přes celý trh** v mincovní míře – každý prodá, co přivezl, a za utrženou
   hodnotu si vezme jiné zboží, i od někoho jiného (Martin: „ANo, přesně tak“).
6. **Cizí kupci:** karavany jezdí po dálkových obchodních stezkách kostry světa (world-skeleton.md) několikrát do roka;
   v každé vsi u stezky stojí den, kde se schází víc obchodníků, déle (Martin). Na mapách podél stezky smějí vznikat vsi
   synů i dalších hráčů (Martin „ok“). ~~Kupec je tržní den ve vsi u stezky podle plánu, který je čistá funkce seedu světa,
   úseku stezky a roku – ne putující karavana, kterou by svět posouval.~~ **Od 5. 12. 2026 je kupec karavana** (svět dálkových karavan, Rozhodnutí plánu mostů a karavan níž). (S mýtem karavany jezdí po cestách – Mýto a cesty karavan, 2. 12. 2026; od 4. 12. 2026 dálkové karavany z cizích zemí napříč světem a kupci ve vsi jen z karavan, které jí projedou – Mýto a cesty karavan, Dálkové karavany.) Kupují zlato (přes šperkaře dráž – gold.md; po plánu 6
   první v seznamu, 1 000 g, měšec 60 mincí se nemění), med, vosk, kožešiny a pohanské zajatce; prodávají meče, kroužkové košile a helmy (Martin); platí a berou mince.
   **Zlato (plán 6, návrh Clauda – [gold.md](gold.md), Rozhodnutí plánu 6):** zlato se na trhu mění za mince 1:1 i s hostitelem, který mince má (kov za kov, ne útrata); objednanou zbroj hostitel kupcům doplatí napřed mincemi, pak i zlatem; hladina se počítá jen z mincí.
7. **Otroci:** zajatý pohan je od zajetí veden jako otrok a prodat ho jde kdykoli (Martin); zajatého křesťana jde usadit
   ve vlastní vsi, prodat ne (Martin). Děti otroka narozené ve vsi jsou svobodné; pokřtěný otrok zůstává otrokem, ale
   prodat ho už nejde – prodat smí jen pohana (návrh Clauda). Víra je víra člověka (`Person`), ne vsi.
8. **Přehled vsí:** hráč vidí vsi, o kterých jeho lidé vědí, se vzdáleností; po rozkliknutí přibližný počet obyvatel
   a domů, řemesla a kdy tam přijel jaký obchodník (Martin) – zpráva z doby, kdy tam naposled byl někdo z vlastní vsi
   (výprava, výjezd, obchodník, který přijel k nám), stárne s časem (návrh Clauda).
9. **Vesničané a správce:** vesničané jedou na nejbližší trh s řemeslníkem pro nástroje, keramiku, dřevěné nářadí, vozy
   a osivo, když se jim to vyplatí (dnešní rozhodování nákupu u sousedů); správce sestavuje výpravy jako hráč.
10. **Starší vsi:** smyšlení sousedé ze stavu zmizí; výpravy a nákupy na cestě k nim doběhnou (převod jednou).

## Rozhodnutí plánu 1 (návrh Clauda, 23. 11. 2026)

Plán 1 smazal smyšlené sousedy z jádra, převodu starších vsí i rozhraní; nic z toho nevrátí, dokud nepřijdou skutečné vsi a trhy (plány 2 a 3). Rozhodnutí níž jsou **návrh Clauda** – Martin je předem neschvaloval, jsou mu oznámená; kde se plán 1 chová jinak, než by čekal, je to uvedeno.

1. **Každá vazba na okolí skončí a vrátí se se skutečnými vsemi:** obchodní výprava hráče, výprava správce za obilím, nákup nástrojů, keramiky, dřevěného nářadí a vozů 15. 11., nákup osiva 1. 9. a 1. 3., cesta tesaře pro kování vozů, cizí kovář ke koním, nevěsta a ženich z okolí, další manželky mužů rodu, výměna lidí, železo (hřivny) jako platba a zlý rok kraje u zásob sousedů. Zůstává: koně se stavbou první ohrady, mistři huti a kněz (přicházejí na pozvání z dálky), obchod mezi hráči jednáním, zásilky vazalů, zemská stezka, právo `trade` v seniorátu a zdražení zboží v kraji po zlém roce (`goodWorth`).
2. **Přes skutečnou ves jde už teď jen popisek konce cesty** na kraji mapy („Cesta do <ves>“ podle vlastní vsi na sousední mapě, jinak „Cesta na sever“) – je to jen pohled. Cokoli dalšího potřebuje, aby druhá ves zboží nebo člověka opravdu dala a vzala, a to staví plán 2.
3. **Hráč přestane vidět** tlačítko Obchod a panel obchodu, v panelu dvorce ukáže řádek výrobků jen vlastní dílnu (jinak zašedlou ikonu „<výrobek> – ve vsi není řemeslník“; stojí-li vlastní dílna bez vstupu, důvod textem upozornění – „Nástroje – Kovář nemá uhlí“) a v panelu dílny zmizí „vesničané dokupují u souseda“; upozornění „Nevěsta z okolí“, „Ženich z okolí“, „Dcera se vdala pryč“ a „Vesničané koupili …“ už nepřijdou, staré zápisy zůstanou v kronice.
4. **Na cestě doběhne** (bod 10 Pravidel): výprava k sousedovi přinese zboží, dobytek, koně i lidi, nákup výrobky a vůz, cesta pro kování dokončí vůz; karavana a kronika jmenují dřívějšího souseda (`legacyNeighbourName`). Starší vsi se převedou jednou a idempotentně.
5. **Soubory se přejmenovaly, kde by jméno lhalo:** `trade/neighbours.ts` na `trade/goods.ts`, `fields/seed-buying.ts` na `fields/seed-reserve.ts`, `SEED_BUYING` na `SEED_RESERVE`.
6. **Odpověď na Otázku „další manželky mužů rodu“:** další manželky (2.–4.) mužů rodu z okolí do plánu 3 nepřibývají a náhrada ze vsi se nezavádí. Výměna lidí je podle Pravidel 1 jen se skutečnými vsemi a ze vsi by to bylo nové pravidlo, o které Martin nežádal; sonda Vlkova (D118) měřila bez nich a rod roste. Není to Martinova odpověď – Martinovi se oznamuje; je-li to špatně, rod roste do plánu 3 pomaleji a doplnit manželky ze vsi je malá změna v `dynasty-wives.ts`.
7. **Kovář bez dřevěného nářadí čeká ≈ den na konci cyklu milíře** (přijatý důsledek; číslo `CHARCOAL_BALANCE` se nemění). Dřívější přípravek (nářadí od souseda) to maskoval; jde-li o víc než den na cyklus, rezerva je jedno číslo v `rules`.
8. **Ves se správcem bez nástrojů a osiva z obchodu má po 20 letech menší pole:** zlatá ves vychází na ≈ 24 ha místo ≈ 34 (mez testu 22 ha přijata), 1. 3. 505 chybí ≈ 147 kg osiva a plánů lnu ubylo ze 163 na 148. Je to herní důsledek konce nákupů, zvláštní sonda osivo × nástroje se nedělá; menší cíl polí vsí bez kováře se napraví nákupem na trhu v plánu 3.

## Rozhodnutí plánu 2 (návrh Clauda, 23. 11. 2026)

Plán 2 přidal trh ve vsi, výpravu na trh a přehled vsí, ale ještě bez mincí a kupců (plány 3 a 4). Rozhodnutí níž jsou **návrh Clauda** – Martin je předem neschvaloval, jsou mu oznámená, kromě těch, kde je jeho slovo doslova (doba cesty, spodní cena); kde se trh chová jinak, než by hráč čekal, je to uvedeno. Čísla jsou v `MARKET` (`rules-market.ts`).

1. **Výprava stojí na karavaně a schránce vsi** (zásilka mezi skutečnými vsemi), ne na výpravě po taktech. **Válka obchod nezakazuje** – podmínku „v nepřátelství se neobchoduje“ z podkladu neighbours.md Martin neschválil, výprava jede i do vsi, s níž je hráč ve válce.
2. **Doba cesty** ~~(Martin 22. 11. 2026: „ráno se vyrazí a večer vrátí“): cesta tam trvá max(0, políčka − `MARKET.dayTripCells`) × `MARKET.daysPerCell` dní (`dayTripCells = 1`, `daysPerCell = 1`). Ves na sousední mapě je ráno tam a večer zpět, každá další mapa přidá den tam a den zpět.~~ Neplatí od 5. 12. 2026 – výprava jde tempem výprav (Dálkové karavany – Tempo výprav níž; Martin 5. 12. 2026: „ano“; [cesty](travel.md) – Pravidla 1): dny cesty tam = úseky map cesty tempem pochodu výpravy – domovská a cílová mapa polovinou přejezdu (od dvorce ke kraji), mapy mezi celé, nahoru na celé dny (návrh Clauda); přes typické mapy k sousedovi ≈ 5,2 dne → **6 dní tam a 6 zpět**, o mapu dál 11. Pobyt nejméně `MARKET.minStayDays = 1`. Posel (dotaz na kováře a partnera, zpráva o hotové zakázce) ~~jde zatím dosavadní dny~~ od 6. 12. 2026 běží po týchž úsecích dvakrát rychleji (Rozhodnutí plánu 3, bod 3). **Doprovod jezdce výpravu na trh nedoprovází** – nemá zemskou stezku (horses.md – Doprovod výpravy) a jezdec by chyběl v hlídce polí.
3. **Model ceny:** výchozí cena z hodnoty zboží, kurz 15 kg obilí za minci (`MARKET.grainKgPerCoin`; od 27. 11. 2026 90 kg – Martinova rozhodnutí, Hodnota mince), po tržním dni posun o nejvýš ±10 % (`MARKET.priceStep = 0,1`); **pod výchozí hodnotou, cenou práce, nikdo neprodá** (Martin 16. 12. 2026 – Ves neprodá pod cenou práce).
4. **Řídký trh bez mincí.** Zápočet je výměna zboží za zboží (vyrovnaný barter v mincovní míře každý tržní den, nic se nepřenáší do dalšího dne). Hostitel bez potřeby nic neprodá a výprava prodá jen za to, co má trh na seznamu (co hostitel shání, ale i co chce jiná výprava – výpravy smějí obchodovat i mezi sebou, ne jen s hostitelem); trh zůstane řídký, dokud nepřijdou mince (plán 4).
5. **Co hostitel nabízí a shání:** jen makrokomodity (obilí, krávy, voli, koně, klády, kámen). **Klády a kámen hostitele jdou na prodej celé hromady.** Kámen se veze jako u zásilky – 2 lidé na započatých 800 kg (posádku počítá `marketCrew`, `legCrew`). **Prodaní tažní voli vůz výpravy netáhnou** (vůz domů jede bez spřežení, které výprava prodala). **Nosiči se berou jen z volných lidí vsi** – kdo už má práci, na trh nejede.
6. **Oběh mezi vsemi:** **zboží od pozdního hostitele může přijít po lidech** – hostitel pozadu s dopočtem znamená čekat; lidé jsou doma v plánovaný den, zboží a zpráva přijdou, až hostitel výsledek zapíše. Zanikl-li hostitel, vrátí se výprava s tím, co drží.
7. **Zpráva na pivo ukáže posledních 10 obchodníků** (`MARKET.report.traders = 10`). Je to **technický strop, ne pravidlo hry** – stav vsi nesmí růst donekonečna, hostitel si proto pamatuje jen posledních 10 příjezdů. Lidé a domy se hlásí zaokrouhleně na 5 (`MARKET.report.round = 5`, nejméně 5, je-li aspoň jeden); **domy jsou včetně opuštěných**. Jiný strop (třeba časový) je jedno číslo.

## Rozhodnutí plánu 3 (návrh Clauda, 24. 11. 2026)

Plán 3 vrátil to, co plán 1 vzal – nákupy vesničanů, výpravy správce, kování koní u kováře souseda, výměnu lidí a sňatky – a postavil to na trhu se skutečnými sousedy (plán 2). Rozhodnutí níž jsou **návrh Clauda**, kromě dvou odpovědí Martina; co hráč pocítí a mění dřívější pravidla, je Martinovi oznámené (konec oddílu).

**Martinova rozhodnutí k plánu 3** (otázka je Claudova, popis možnosti je text Clauda, Martinovo slovo je jen název zvolené možnosti):

- **Nevěsty (23. 11. 2026).** Claude se zeptal: „Má si i svobodná žena, která nedrží dům, hledat ženicha v sousední vsi sama, nebo se jen vdá pryč, když se na ni zeptá muž odjinud?“ Martin zvolil možnost **„Jen se vdá pryč“**. Popis možnosti od Clauda: „Ženicha hledá muž, nevěsta jde k němu jako při svatbě ve vsi. Sama se ptá jen vdova a dcera z domu bez mužů, jak jsi rozhodl 19. 10. 2026.“ ([příbuzenství](kinship.md) – Sňatky)
- **Platba řemeslníkovi (24. 11. 2026).** Claude se zeptal: „Má řemeslník (kovář, hrnčíř, tesař) za své výrobky brát obilí vždy, i když ho jeho ves zrovna neshání?“ Martin zvolil možnost **„Ano, řemeslník bere obilí vždy“**. Popis možnosti od Clauda: „Za své výrobky vezme obilí (a luštěniny) vždy, živí se řemeslem. Vesničané si pak nástroje, keramiku a dřevěné nářadí koupí za obilí jako dřív u smyšlených sousedů, jen u skutečného řemeslníka.“ ([řemesla](crafts.md) – Nákup u sousedů)

**Rozhodnutí plánu (návrh Clauda):**

1. **Okolí vsi** (`VillageState.nearby`): vsi na 8 sousedních mapách (i jiného hráče, válka nevadí – plán 2, Rozhodnutí 1), žijící, se sídlem. Snímek se zapisuje **v pevné dny kalendáře po 30 dnech** (`NEARBY_REFRESH_DAYS`, události schránky před dopočtem přes tento den) – **technická mez, ne pravidlo:** ves se o nové vsi dozví nejvýš s měsíčním zpožděním, stav neroste a den snímku nezávisí na dávkách dopočtu. Použité snímky ve schránce se po roce mažou spolu s použitými zprávami bez nákladu – dotazy na kováře a partnera, ohlášení zakázky (`NEARBY_KEEP_DAYS` = 365, také technická mez; závěrečná kontrola, návrh Clauda).
2. **Ves ví o řemeslech sousedů jen ze zpráv na pivo**, stejně jako hráč; bez zprávy k řemeslníkovi nejede (osivo, obilí a sňatky zprávu nepotřebují).
3. **Všechno jede výpravou na trh** a výsledek se vrací domovské vsi: výrobky, vozy, osivo, kování vozu a hřivny kováře (vesničané), obilí v nouzi a potřeba vsi (správce), kování (kovář), lidé (hráč, správce), nevěsta, ženich a další manželka (ves partnera). Dotaz a ohlášení zakázky jsou zprávy bez nákladu. **Posel běží** (Martin 6. 12. 2026: „poslové můžou být o nco rychlejší, předpokládejme, že posel běží“): jde po týchž úsecích map jako výprava k té vsi, ale dvakrát rychleji – běh ≈ dvojnásobek svižné chůze (návrh Clauda; [cesty](travel.md) – Pravidla 1); dny posla = tisíciny cesty výpravy ÷ 2 nahoru na celé dny, k sousedovi přes typické mapy **3 dny** (výprava 6), přes 3 mapy 8 (výprava 16). Dřív došel k sousedovi týž den.
4. **Výrobky dílen a lidé jsou zboží trhu**, hodnoty v kg obilí: nástroje 60 za kg, dřevěné nářadí 2, vůz dvoukolák 288 a čtyřkolák 576 za kus (do 16. 12. 2026 320 a 640), svobodný dospělý 360 za kus a **rodina 720 za kus bez ohledu na počet dětí** (dva dospělí, děti v ceně – trh zná jednu cenu za kus). Vozy se prodávají od nejmladšího volného; prodaný vůz nese stáří prodejce, neprodaný se vrátí se stářím, které měl. **Voli táhnou koupený vůz domů** a jdou s výpravou.
5. **Dvoufázový tržní den:** napřed řemeslníci vezmou **obilí a luštěniny jen za výrobky** do hodnoty prodaných výrobků (Martin 24. 11. 2026 – řemeslník bere obilí vždy), pak běží dnešní zápočet beze změny. Hostitel jinak prodá jen to, co shání (plán 2, Rozhodnutí 4); jídlo se do nabídky nepřidává.
6. **Zakázky:** výprava s nekoupeným výrobkem dílny zapíše hostiteli zakázku **při odjezdu**, platí se **při vyzvednutí** – odchylka od [neighbours.md](neighbours.md) (Pravidla 6): zápočet bez mincí nezná dluh ani platbu předem. Řemeslník vyrábí do vlastní potřeby plus otevřené zakázky; **hotovou zakázku nic nedrží – kdo dřív zaplatí, ten kus má**. Zakázka vyprší po `MARKET.orderDays` = 365 dnech – **technická mez, ne pravidlo** (kupující mohl zaniknout, stav nesmí růst donekonečna).
7. **Vesničané na trhu:** 15. 11. nástroje, keramika, dřevěné nářadí a vůz (koupí jen, co ušetří víc práce, než stojí) a hřivny pro vlastního kováře, když je koupit stojí míň práce než tavba a překování, 1. 9. a 1. 3. osivo, kdykoli tesař pro **hotové kování** vozu ke kováři (ves bez kováře; na trhu jako nástroje – výrobek kováře), a pro hotovou zakázku. Oprava 4. 12. 2026 (Martin: „Hřivna je polotovar. Kování na vůz vyrábí kovář. Akorát se může rozhodnout, že je pro něj výhodnější nakoupit hřivny od jiného kováře nebo od kupce, než si vyrábět vlastní“): dřív tesař kupoval hřivny a vůz se z nich doma dokončil bez kováře ([vozy](wagons.md) – Kování vozů). **Osivo jde do rezervy** – koupené obilí ves nesní, zbytek jde do zásob. **Cíle se střídají:** ves zkouší nejbližší ves se zprávou o řemeslníkovi, zakázku, kterou ves nevzala, rok nehledá. **Víc ves koupí příští cestou** (návrh Clauda, závěrečná kontrola): nákup, na který nezbylo místo (i když ho zabral dřívější nákup téže výpravy), a zbytek, který výprava neunesla, jede další cestou, až se lidé vrátí – ne za rok; co veze výprava na cestě, se znovu nekupuje. Zbytek osiva jede další cestou, jen když místo vzaly jiné nákupy dne. Zakázka u vsi mimo okolí nákup neblokuje.
8. **Správce na trhu** (Martin 22. 11. 2026: „Správce je vlastně NPC hráč, takže by měl mít možnost dělat téměř vše, co skutečný hráč“): obilí v nouzi s rotací cílů (vsi, odkud se vrátil s prázdnou, vynechá do nového okolí; počet pokusů o přizpůsobení výpravy `FIT_TRIES` = 4 je technická mez) a **roční výprava 15. 11.** s tím, co ves nabízí a shání, cílem střídaným po letech – oznámeno Martinovi.
9. **Kovář souseda ke koním:** ves se ptá nejbližší vsi s kovářem, další dotaz po vypršení jde jiné vsi; vsi, které kováře neposlaly, vynechá do nového okolí jako správce v bodě 8 – nejvýš jeden dotaz na ves s kovářem za 30 dní (závěrečná kontrola, návrh Clauda: dřív se ptala každé ~4 dny, 84 dotazů za herní rok); kovář jde sám, jeho kovárna ty dny nekuje; poplatek = práce kováře × **den řemeslníka 4 kg obilí** (místo ceny jídla v práci vsi) + hřivny – oznámeno Martinovi ([koně](horses.md) – Kování).
10. **Lidé na trhu:** kdo smí odejít, vybírá `emigrantGroups`; hráč a správce posílají, vesničané ne. Hostitel shání lidi, když je půdy víc než práce. Výprava a prodej sdílejí rozpočet lidí: **rodiny napřed, pak svobodní muži a ženy** (návrh Clauda, oznámeno).
11. **Sňatky se skutečnými sousedy:** Martin 23. 11. 2026 „Jen se vdá pryč“ (viz výše). Ptá se muž (≈ 30 % ročně) a vdova či dědička (≈ 50 % ročně) od 18 let, kteří ve vsi nemají s kým; **sňatek se hledá jen ve vsi, kde je vhodný svobodný** (údaj `singles` v okolí, žádný slepý los); partner jde sám (bez dětí), nevěsta k muži, ženich k vdově.
12. **Další manželky mužů rodu se vracejí ze skutečných sousedních vsí** (plán 1, Rozhodnutí 6 je nevracel) – oznámeno Martinovi.
13. **Nikdo nesmí zmizet:** zaniklý hostitel vrátí výpravu i s lidmi; lidé z výsledku pro zaniklou domovskou ves **zůstanou u hostitele** – prodaní se mu vrátí s původními id, ostatní se u něj usadí – oznámeno Martinovi. **Jediná přijatá ztráta: zanikl-li i hostitel (oba konce jsou mrtvé).** Zprávy bez nákladu do zaniklé nebo spící vsi se zahodí.
14. **Rozhraní:** panel Trh nabídne nové zboží s existujícími ikonami; kronika a upozornění řeknou, kdo a kam jel. **Cizí správce nevidí jména ostatních vsí držitele** – web napíše „sousední ves“.
15. **Převod stavu žádný** – nová pole jsou volitelná, nové druhy kroniky mají volitelné jméno vsi.

**Oznámit Martinovi** (návrhy Clauda, které vracejí nebo mění pravidla):

1. Další manželky mužů rodu se vracejí ze skutečných sousedních vsí (bod 12).
2. Správce jednou ročně 15. 11. jede na trh s tím, co ves nabízí a shání (bod 8).
3. Zakázka se zapíše při odjezdu výpravy, platí se při vyzvednutí – odchylka od neighbours.md, Pravidla 6 (bod 6).
4. Poplatek kováře souseda počítá den řemeslníka 4 kg obilí místo ceny jídla v práci vsi (bod 9). **Čísla** (tempem výprav od 5. 12. 2026 – cesta k sousední mapě 6 dní tam a 6 zpět; dřív 0 dní – 28,5 kg za koně, 53 kg za dva): jeden kůň u sousední mapy stojí 76,5 kg obilí za návštěvu = práce (0,5 čd kování + 12 dní cesty + 1 den pobytu) × 4 kg + hřivny 0,5 kg × 45 kg; vlastní kovář by stál 0,5 čd × 4 kg + 22,5 kg hřiven = 24,5 kg. Kovář souseda je tak ~3,1× dražší – „násobně“ (Martin 26. 10. 2026: „bude to násobně dražší, protože musí přijít“; práce 13,5 proti 0,5 dne). Dva koně: 101 kg. Ves kováře ho posílá každých 60 dní (termín kování) + 2 dny.
5. Lidé z výsledku pro zaniklou domovskou ves zůstanou u hostitele – prodaní se mu vrátí, ostatní se u něj usadí (bod 13).
6. Výprava a prodej lidí sdílejí jeden rozpočet lidí – rodiny napřed, pak svobodní muži a ženy; nabídka se ubírá, dokud ves bez odcházejících stačí na svou půdu (`keepLabor`) (bod 10).

## Rozhodnutí plánu 4 (návrh Clauda, 25. 11. 2026)

> Luky a svazky šípů (24 šípů) jsou od 10. 12. 2026 kusové zboží objednávané u kupců jako zbroj – [luk a šípy](archery.md), Rozhodnutí plánu 15.

Plán 4 přivedl na trh mince a cizí kupce na dálkových stezkách: mince jako zboží, mincovní fázi tržního dne vedle zápočtu, cenovou hladinu, kupce jako tržní den ve vsi u stezky, zbroj jako zboží, objednávku zbroje hráče, vsi synů na stezkách a úklid pošty. Rozhodnutí níž jsou **návrh Clauda**, kromě odpovědí Martina; co hráč pocítí a mění dřívější pravidla, je Martinovi oznámené (konec oddílu).

**Martinova rozhodnutí k plánu 4** (otázka je Claudova, popis možnosti je text Clauda, Martinovo slovo je jen název zvolené možnosti):

- **Zbroj u kupců ve vlastní vsi (25. 11. 2026).** Claude se zeptal: „Plán 4 (kupci a mince): kupci na stezce prodávají meče, kroužkové košile a helmy. Co ves na trhu nakupuje, rozhoduje dnes výpočet potřeby, a zbroj ves sama k ničemu nepotřebuje. U kupců, kteří stojí na trhu ve tvé vlastní vsi, by si ji tedy nekoupila. Jak má hráč zbroj od kupců ve vlastní vsi koupit?“ Martin zvolil možnost **„Hráč zadá počet“**. Popis možnosti od Clauda: „V panelu Trh své vsi u stezky nastavíš, kolik mečů, košil a helem chceš. V den kupců je ves koupí za své mince, dokud na ně má.“ (bod 15)
- **Kdo utrácí mince (25. 11. 2026).** Martin: „Tam je hlavně špatný předpoklad, že vesničané utrácejí mince. Za co by asi tak oni utráceli mince?“ Claude pak popsal model (mince utrácí jen hráč na výpravě a u kupců ve své vsi za objednanou zbroj a správce na výpravách; ves je jen přijímá a na trhu dál mění zboží za zboží; vesničané platí obilím) a zeptal se, zda to tak zapsat. Martin: **„Mince utrácí jen vojvoda/správce“** (bod 4).
- **Odchod celé vsi (25. 11. 2026).** Claude se zeptal, zda mince a zbroj opuštěné vsi odejdou s lidmi, nebo zůstanou jako ostatní zásoby. Martin: **„Pokud se lidéí někam stěhují, berou si úplně vše. Jaký by to jinak dávalo smysl?“** (výňatek; [stěhování](migration.md) – Odchod do nové vsi). Obecné pravidlo zavedla samostatná oprava před plánem 4, mince a zbroj do ní jen přibyly (bod 9).
- Dřívější Martinova slova k plánu 4 jsou v oddílu Martinova rozhodnutí (22. a 23. 11. 2026): odkud mince, co kupci kupují a prodávají, kupci na stezce, města na stezkách, spodní cena („Ano, výchozí hodnota“) a horní cena („Nechat bez stropu“).

**Rozhodnutí plánu (návrh Clauda):**

1. **Mince jsou zboží** – kus, celé číslo (`VillageState.coins`), prodej a nákup jako u ostatního zboží; výchozí cena 1 mince = 15 kg obilí (`MARKET.grainKgPerCoin`; od 27. 11. 2026 90 kg – Martinova rozhodnutí, Hodnota mince). Mince nic neváží (nepřidají nosiče), v zápočtu nejsou a na seznam „Dostaneš“ se nedávají – prodávající je bere za cokoli, co nabízí.
2. **Mincovní fáze tržního dne** jde až po zápočtech řemeslníků a trhu, které zůstávají beze změny. Nemá-li mince k útratě nikdo, nespustí se a trh je bit po bitu jako v plánu 2. Platba za dvojici je celé číslo mincí (zaokrouhleno nahoru), prodávající neprodá pod cenou. **Hostitel prodá za mince všechno, co nabízí** (i bez toho, co shání) – oznámeno Martinovi.
3. **Cena v mincích = relativní cena trhu × cenová hladina.** Hladina (nahoru bez meze – Martin 23. 11. 2026; od 16. 12. 2026 i pod 1 – Ves neprodá pod cenou práce) se po mincovní fázi posune nejvýš o `MARKET.priceStep` podle poměru mincí k útratě a hodnoty zboží, které by za ně kupující chtěli a které na trhu je; **nehýbe se, není-li na trhu nic z toho, co kupující shánějí**. Cena zboží a hladina se hýbou zvlášť, v mincích tak cena za tržní den vzroste nejvýš o 21 %. V den, kdy kromě hostitele nestojí na trhu žádná výprava, se hýbou jen ceny zboží, které kupci vezou nebo shánějí, a poptávka kupců zdražuje jen zboží, které je ten den na trhu ke koupi; dny s výpravou beze změny. Z objednávky zbroje se do hladiny počítá nejvýš zbroj, kterou kupci ten den opravdu mají. Technická mez ceny 1e9 × výchozí je proti `Infinity`, ne pravidlo.
4. **Mince utrácí jen hráč a správce** (Martin 25. 11. 2026). Hráč výpravou (co neutratí, přiveze zpět) a objednávkou zbroje; správce obilí v nouzi napřed mincemi a roční výpravou 15. 11., kterou nakládá od nejdražšího zboží na kg (`STEWARD.grainPayment` s mincemi první) a seznam zkrátí na to, co lidé a vozy unesou domů. Vesničané ani trh vsi mince neutratí – ves je hromadí. Výprava vesničanů v mincovní fázi smí své zbytky prodat za mince (jdou domů), ale nekoupí nic. Na zbroj se nic neodkládá. Oznámeno Martinovi. Obchod skupiny ve vsi ([groups.md](groups.md) – Obchod skupiny ve vsi) platí mincemi rodu bez hotovosti (Martin 11. 12. 2026: „obchod mincemi se bude brát jako bezhotovostní a příslušná částka za nákup se akorát dečte z majetku mého rodu“); za zboží skupiny platí hostitel z vlastních mincí nejvýš do jejich zásoby (návrh Clauda).
5. **Cizí kupci jsou tržní den ve vsi u stezky**, čistá funkce seedu světa, spojení stezky a roku – ne putující karavana. `MERCHANTS.passesPerYear` = 4 průjezdy za rok a spojení, měšec 60 mincí (od 27. 11. 2026 bez dna – Měšec kupců bez dna níž), zboží 2 meče, 1 kroužková košile a 2 helmy, seznam 100 kg medu, 24 kg vosku a 60 kožešin, pobyt den, při 3 výpravách na trhu (`busyVisitors`) další den, nejvýš 3 dny (`maxStayDays` – pravidlo hry, Martin strop nejmenoval). Kupci jsou strana zápočtu i mincovní fáze; při odjezdu měšec i zboží zmizí ze světa (kupci jsou cizí, domov nemají). Kupec na trhu zaniklé nebo opuštěné vsi odjede se vším, co má. Mince vznikají jen příjezdem kupce a zanikají jeho odjezdem (od 27. 11. 2026 jen platbou kupce a platbou kupci – Měšec kupců bez dna, bod 1). Kronika ohlásí příjezd jen poprvé v herním roce, upozornění „Kupci přijeli“ přijde za každý den příjezdu.
6. **Hostitel nabízí med, vosk a kožešiny nad vlastní potřebu** (plán 2 je vynechal) – i v zápočtu ostatním vsím. Vosk celý, kožešiny nad roční potřebu domácností, med nad roční příděl a jen s obilím nad dva roky zásob (hides-honey.md – Obchod).
7. **Meče, kroužkové košile a helmy jsou jen zboží** (`VillageState.arms`), účinek v boji přijde s válkou vlastní mechanikou (Martin 2. 11. 2026, war.md – Výzbroj). Ceny podle Lex Ribuaria 40, 11 (meč 3 solidy, helma 6, byrnie 12; vůl 2 solidy = 1 200 kg obilí): meč 1 800 kg (120 mincí), helma 3 600 kg (240), kroužková košile 7 200 kg (480) – zdroj v [rešerši](research/2026-10-18-trade-values.md).
8. **Co kdo ví:** ves u stezky ví den příštích kupců a řekne ho každému, kdo přijde „na pivo“; zpráva obchodníků zahrnuje i kupce (bez jména vsi). Hladinu cíle nese zpráva o vsi s cenami.
9. **Oběh mincí a zaniklé vsi:** mince jdou mezi vsemi jen poštou plánu 2. Zanikne-li domovská ves, když je výsledek s mincemi na cestě, jdou mince zpět hostiteli (zboží se zahodí jako dřív); jediná přijatá ztráta je zánik obou vsí. Odejdou-li všichni, berou si i mince a zbroj (Martin 25. 11. 2026); odejde-li část lidí nebo syn, zůstávají ve vsi, kde se žije dál. Odchod celé vsi se odkládá do návratu výpravy z trhu a zůstanou jen stavby, pole, sad, hřbitov a hromady klád a kamene.
10. **Úklid pošty:** použité řádky příjezdu a výsledku výpravy se po `MAIL_KEEP_DAYS` = 365 dnech mažou, jen když je odesílatel o rok dál a výprava je u něj vyřízená (`VillageDigest.openTrips`) – jinak by se po pádu serveru a přeskoku roku mince zdvojily; `stranded-people` se nemaže nikdy. Technická mez, ne pravidlo.
11. **Vsi synů na stezkách:** ves syna i nová ves hráče při odchodu smějí vzniknout na mapě, kterou vede stezka bez řeky, s hotovou zemskou stezkou; sídla hráčů se nemění (Martin 22. 11. 2026: „ok“ platí pro vsi synů, část „a dalších hráčů“ plán 4 neplní – potřebovala by úpravu generátoru prémiových krajin). Ves na cestě (lidé jdou na novou mapu) není v okolí vsí – výpravy do ní nejezdí; výprava, jejíž příjezd hostitel přeskočil, se vrátí domů se vším (oprava chyby plánu 3).
12. **Rozhraní:** mince v „Dáš“ (po 10), ne v „Dostaneš“; ceny v mincích s hladinou; kupci na trhu a den příštího příjezdu; zásoba mincí a zbroje v panelu dvorce; kronika a upozornění o kupcích. Web nic nepočítá.
13. **Převod stavu:** jen `merchant-stops` na konci `VILLAGE_MIGRATIONS`, při načtení vsi; ostatní nová pole jsou volitelná.
14. **Pořadí úloh:** 16 úloh od zboží po tento dokument; úlohy jdou po sobě.
15. **Objednávka zbroje u kupců ve vlastní vsi** (Martin 25. 11. 2026: „Hráč zadá počet“; podrobnosti návrh Clauda): `VillageState.armsOrder`, celé kusy; v den kupců ves koupí za mince, které má i které týž den utržila, za cenu dne s hladinou, v pořadí meče, košile, helmy, dokud stačí mince a kupec zboží má; zbytek čeká na další kupce. Do zápočtu, `marketStance`, `nextPrices` ani výhledů správce nepatří. Zadat ji smí jen živá ves se zastávkou kupců.

**Oznámit Martinovi** (návrhy Clauda, které mění pravidla):

1. Hostitel prodá za mince všechno, co nabízí, i bez toho, co shání – lidi, dobytek, koně, nástroje, výrobky, vozy, klády a kámen (bod 2).
2. Mince utrácí jen hráč a správce (Martin 25. 11. 2026); správce smí na výpravě utratit i mince, které hráč šetří (bod 4).
3. Hostitel nabízí med, vosk a kožešiny nad vlastní potřebu, tím i v zápočtu ostatním vsím; med jen s obilím nad dva roky zásob (bod 6).
4. Cenová hladina trhu: víc mincí než zboží zdražuje o nejvýš 10 % za den, méně zlevňuje k výchozím cenám; cena zboží a hladina dohromady za tržní den až o 21 % (bod 3).
5. Kupci 4× do roka, 60 mincí, 2 meče, 1 kroužková košile, 2 helmy, nákup až 100 kg medu, 24 kg vosku a 60 kožešin, na rušném trhu nejvýš 3 dny – strop je pravidlo hry, Martin ho nejmenoval (bod 5).
6. Ceny zbroje podle Lex Ribuaria: meč 120 mincí, helma 240, kroužková košile 480, bez účinku v boji (bod 7). Z měšce 60 mincí za průjezd vychází meč za dva plné průjezdy, kroužková košile za osm. **Výsledek ověření (26. 11. 2026, Co se ověří):** ves T u stezky s medem, voskem a kožešinami koupila objednaný meč druhý den kupců za 120 mincí a hladina za tři roky stoupla nejvýš na 1,09; Vlkov s uměle přidanou zastávkou (kupcům skoro nic neprodá) má po 10 letech 1 085 mincí a hladinu 2,9, meč by tam stál ≈ 350 mincí. Hladina tak roste hlavně tam, kam kupci vozí mince a nemají co koupit – záměr (inflace, bod 3).
7. Objednávka zbroje u kupců ve vlastní vsi: ves ji koupí v den kupců za cenu dne s hladinou, i za mince týž den utržené (bod 15).
8. Vsi synů a nové vsi hráče při odchodu smějí vznikat na mapě se stezkou bez řeky (bod 11); vsi dalších hráčů na stezkách zůstávají na později. Vlkov neleží na stezce – kupce uvidí až vsi synů na mapách stezek.
9. Mince z výsledku pro zaniklou domovskou ves jdou hostiteli; starší řádky pošty se po roce mažou (body 9 a 10).
10. Při odchodu části lidí nebo syna zůstávají mince a zbroj v mateřské vsi; odejdou-li všichni, berou si úplně vše (Martin 25. 11. 2026, bod 9). Zda s celou vsí odejdou i hromady klád a kamene, se Martin nevyjádřil (stěhování – Otevřené).
11. Správce nakládá roční výpravu od nejdražšího zboží na kg a seznam zkrátí na to, co unesou domů (bod 4).
12. V den, kdy na trhu stojí jen kupci, se hýbou jen ceny zboží kupců a kupci zdražují jen to, co je na trhu ke koupi (bod 3).
13. Výprava vesničanů v mincovní fázi smí zbytky prodat za mince, ale nekoupí nic; kupec na trhu zaniklé vsi odjede se vším (body 4 a 5).

**Otázky na Martina:** žádné otevřené.

## Rozhodnutí plánu 5 (návrh Clauda, 26. 11. 2026)

Plán 5 přivedl na trh otroky: příznak odvedeného pohana, otroky jako zboží (každý se prodává sám), nákup cizími kupci, prodej ve vlastní vsi nabídkou počtu, rozhraní a test světa. Rozhodnutí níž jsou **návrh Clauda**, kromě odpovědí Martina; co hráč pocítí a mění dřívější pravidla, je Martinovi oznámené (konec oddílu).

**Martinova rozhodnutí k plánu 5:**

- **Rodina otroka (26. 11. 2026).** Claude se zeptal: „Z nájezdu přivedeš pohanskou rodinu: muže, ženu a dvě malé děti (3 a 5 let) – všichni čtyři jsou tvoji otroci. Za rok se jim ve vsi narodí další dítě, to je svobodné. Když pak ženu pošleš prodat kupcům, co se stane s mužem a dětmi?“ (možnosti: každý se prodává sám – doporučení; matka i s malými dětmi; celá rodina spolu; každý sám, děti až od 16). Martin: **„Moc to řešíš. Otroci nejsou rodina, ale zboží“** – každý otrok se prodává sám, i malé dítě (bod 6).
- Dřívější Martinova slova k plánu 5 jsou v oddílu Martinova rozhodnutí (22. 11. 2026: koho smí ves prodat, „Kdykoliv“, co kupci kupují) a u války (18. 10. a 2. 11. 2026: odvedení, výkupné); „Hráč zadá počet“ a „berou si úplně vše“ jsou z 25. 11. 2026 (plán 4).

**Rozhodnutí plánu (návrh Clauda):**

1. **Otrokem je odvedený pohan** (`Person.slave`) od chvíle, kdy ho vojsko přivede do vsi (`settleLed`); na cestě je kořist tažení. Zajatí muži rodu a šlechtici (`Prisoner`) otroky nejsou a kupcům se zatím neprodávají. Odvedený křesťan se usadí jako dřív, bez příznaku.
2. **Pokřtěný otrok zůstává otrokem, ale prodat ho nejde** (`canBeSold` – ne křesťan, muž rodu ani šlechtic); obrácení příznak nemaže.
3. **Otrok ve vsi je vesničan:** pracuje, jí, bydlí, žení se, rodí, stěhuje se s ostatními a příznak si nese všude (sňatek do sousední vsi, odchod, výprava). Děti narozené ve vsi jsou svobodné.
4. **Otroci jako zboží `slaves`:** kus je jeden člověk, hodnota 360 kg obilí (24 mincí), nic nenesou. Prodat jde otrok-pohan, který je doma a není manželkou muže rodu; od nejnižšího id (kdo přišel dřív). **Každý se prodává sám** (Martin 26. 11. 2026) a prodej rozvede manželství jako smrt; `emigrantGroups` bere otroky napřed a `PEOPLE_GOODS` začíná `slaves`.
5. **Kupci:** `MERCHANTS.wants.slaves` = 10 za průjezd; kupují za mince z měšce i zápočtem (zbroj za otroky). V mincovní fázi kupují od prodávajících po řadě (hostitel, pak výpravy podle příjezdu) a u každého v pořadí `TRADE_GOODS` – med, vosk a kožešiny před otroky. Koupení otroci odjedou s kupci ze světa. V den bez nabízených otroků je trh bit po bitu jako po plánu 4.
6. **Prodej hráče:** výpravou (otroci v „Dáš“) i ve vlastní vsi nabídkou `VillageState.slavesForSale` (počet, vzor `armsOrder`). Otroci z nabídky jsou rezervovaní – jedna množina spočtená jednou z celé vsi platí pro nabídku, prodej, mincovní fázi i výpravu správce.
7. **Správce otroky neprodává ani nekupuje**, nabídku nezadává ani nepřepisuje; ves správce a NPC rodu je proto kupcům nenabídne (Oznámit 7).
8. **Pošta a zaniklé vsi** beze změny plánu 3: prodaný otrok se u kupující vsi usadí jako otrok s novým id, neprodaný se vrátí s původním id a bez manžela; zanikne-li ves kupujícího, jde otrok zpět k hostiteli.
9. **Rozhraní:** odznak „Otrok“ v panelu osoby, počet otroků v panelu dvorce, otroci v „Dáš“ a „Dostaneš“ panelu Trh a prodej ve vlastní vsi; ikona otroka se liší od ikony zajatce. **Kronika:** zápis `led-settled` a upozornění v obecném mužském rodě, bez nul.
10. **Převod stavu žádný:** nová pole jsou volitelná; odvedení usazení před plánem 5 zůstávají svobodní.
11. **Pořadí úloh:** 1 příznak, 2 ikona, 3a–3b zboží, 4 mezi vsemi a manželství, 5 kupci, 6a–6b prodej ve vlastní vsi, 7 web, 8a–8b náhled výpravy, panel Trh a e2e, 9 test světa a Vlkov, 10 návrhy (rozhodnutí 1–13 plánu `docs/superpowers/plans/2026-11-26-markets-5-slaves.md`).

**Oznámit Martinovi** (návrhy Clauda, které mění pravidla):

1. **Otrokem je odvedený pohan**, od chvíle, kdy ho vojsko přivede do vsi (na cestě je kořist tažení). Odvedení, kteří se usadili před plánem 5, zůstávají svobodní – nejde je poznat (body 1 a 12). **Zajatý muž rodu ani šlechtic se kupcům zatím neprodává:** zůstává ve dvorci k výkupnému a dál ho jde držet, propustit nebo popravit – šlechtice je cílem „spíš zajmout než zabít, protože za něj může požadovat výkupné“ (Martin 2. 11. 2026). Prodej zajatce kupcům by šel přidat později jako další volba u zajatce, s dalším plánem války.
2. **Otrok žije jako ostatní vesničané:** pracuje, jí, bydlí, žení se, rodí, může se pokřtít a stěhuje se s ostatními; neutíká a štěstí nemění. Příznak si nese všude: otrokyně, která se vdá do sousední vsi, je tam dál otrokyní a nový pán ji smí prodat (vlastní ves ji ztratí jako každou nevěstu); otroci brání ves a jdou do odvodů jako vesničané; propuštěná vedlejší manželka – pohanka a otrokyně – je po křtu rodu zase na prodej; ve vsích nepokřtěného rodu se otroci nepokřtí nikdy (obrácení jen u pokřtěného rodu); povýšený otrok (vojvoda NPC rodu) zůstane otrokem, ale prodat ho nejde (bod 4).
3. **Otroci se prodávají po jednom**, od toho, kdo do vsi přišel nejdřív; manžel ani děti s ním neodcházejí a i malé dítě-otrok jde prodat samo za cenu dospělého (Martin 26. 11. 2026: „Moc to řešíš. Otroci nejsou rodina, ale zboží“). **Prodej rozvede manželství jako smrt:** manžel ve vsi ovdoví a smí se znovu oženit, neprodaný se vrátí bez manžela. Neprodá se muž rodu, šlechtic, manželka muže rodu ani kdo je zrovna pryč. Na trhu jdou otroci napřed – mění to oznámené „rodiny napřed“ plánu 3 (bod 6).
4. **Otrok stojí na trhu 360 kg obilí (24 mincí)** jako svobodný dospělý. Kupci jich shánějí až 10 za průjezd, ale z měšce 60 mincí za výchozí cenu koupí dva. Kupují od prodávajících po řadě – hostitel, pak výpravy podle příjezdu – a u každého napřed med, vosk a kožešiny (body 6 a 7).
5. **Pořadí nákupu kupců:** otroky kupují až po medu, vosku a kožešinách, takže ves, která má i med, prodá otroky pomalu. Z výsledků plánu 5 (Co se ověří): ves T prodala oba otroky až třetí a čtvrtý den kupců a Vlkov s uměle přidanou zastávkou až po dvou letech (v letech 919–920 kupci utratili celý měšec za med, vosk a kožešiny). Změnilo by to jen jiné pořadí zboží nebo větší měšec, a to by změnilo i ověřená čísla plánu 4.
6. **Prodej ve vlastní vsi nabídkou počtu** (podle Martinova „Hráč zadá počet“ u zbroje, 25. 11. 2026): v panelu Trh hráč nastaví, kolik otroků ves prodá – jako počet mečů objednaných u kupců –, a v den kupců je ves prodá za mince; kdo se neprodá, počká na další kupce. Do jiné vsi je pošle výpravou jako ostatní zboží. Otroci z nabídky se odečtou od lidí, které ves nabízí sama, a jako muž, žena ani rodina se na trhu vsi neprodají. Ves sama otroky nekupuje, vesničané také ne (body 7 a 8).
7. **Správce otroky zatím neprodává ani nekupuje** – otroci v jeho vsi pracují jako ostatní (bod 8). Nabídka otroků ani objednávka zbroje se zapnutím správce nemění: platí dál, správce je nepřepisuje. Je to odchylka od Martinova „Správce je vlastně NPC hráč, takže by měl mít možnost dělat téměř vše, co skutečný hráč“ (22. 11. 2026): kdy by měl otroky prodat kupcům, je pravidlo, které Martin nedal. Důsledek: otroky jde na trhu koupit jen od vsí, jejichž hráč je sám nabídne – ves správce ani NPC rodu je nenabídne nikdy, takže vojvoda u stezky, který podle Martina „nakupuje všechny tyto komodity od okolních vsí“, otroky od vsí správců nekoupí.
8. **Otrok smí odejít i jako svobodný muž, žena nebo rodina** (výprava, zásilka) – i tam zůstane otrokem (bod 6).
9. **Kupci otroky odvezou ze světa** – jediný odchod lidí ze světa kromě smrti. V den, kdy na trhu otroci nejsou, se trh chová přesně jako dosud (bod 7).

**Otázky na Martina:** žádné otevřené. Otázka rodiny otroka je rozhodnutá (Martin 26. 11. 2026, výše).

## Měšec kupců bez dna (27. 11. 2026)

Martin 27. 11. 2026: „Kupcům neomezuj měšec.“ Rozhodnutí níž jsou **návrh Clauda** (mění Rozhodnutí plánu 4, bod 5,
a čísla měšce v plánech 5 a 6):

> **Od 7. 12. 2026 (ve hře) má kupec karavany omezený měšec** – [Kupecká karavana](#kupecká-karavana--co-veze-a-kupuje-martin-6-12-2026)
> (Martin 6. 12. 2026) a [Rozhodnutí plánu kupecké ekonomiky](#rozhodnutí-plánu-kupecké-ekonomiky-návrh-clauda-6-12-2026--ve-hře).
> Co z bodů níž platí dál (návrh Clauda): bod 3 (cena v den kupců roste o `MARKET.priceStep`, dokud ji nezastaví
> poptávka), bod 4 (mince kupců hladinou nehýbou) a bod 6 (za dvojnásobnou cenu polovinu – jen z dílu zastávky místo
> seznamu). Body 1 a 2 platí už jen pro kupce z jízdního řádu (dny před převodem na karavany) a kupce, který stál na
> trhu z doby před změnou – kupec karavany drží díl mincí, utratí nejvýš ten a co mu zbude, vrátí karavaně.

1. **Kupec mince nedrží.** Za nákup platí z měšce bez dna, mince za prodanou zbroj u něj hned zaniknou – jako dřív při
   odjezdu (kupci jsou cizí). Mince tak vznikají jen platbou kupce a zanikají jen platbou kupci; stav vsi ani trhu kupci
   žádné mince nepřipíše (bez dna se do stavu zapsat nedá).
2. **Peníze nákup neomezí** – kupec koupí ze svého seznamu, co je na trhu, kolik při ceně dne chce (bod 6); za průjezd
   nejvýš zlato 1 000 g, med 100 kg, vosk 24 kg, kožešiny 60 (od 17. 12. 2026 300) a otroci 10 (seznam se nemění).
3. **Cena dne:** kupec shání, kolik při ceně dne chce (bod 6), z toho, co je na trhu. Je-li zboží na trhu míň, než kupci
   shánějí, jeho cena v den kupců roste o `MARKET.priceStep` denně jako dřív – zastaví ji poptávka kupců, která s cenou
   klesá.
4. **Kupci hladinou nehýbou:** jejich mince ani seznam se do hladiny nepočítají (měšec bez dna by ji hnal nahoru bez
   konce). Hladinu hýbou mince výprav a hostitele jako dřív; mince od kupců zdraží trh, až je ves utratí.
5. **Převod stavu žádný:** kupec, který na trhu stojí se starým měšcem 60 mincí, ho už nepoužije a mince mu zaniknou
   s odjezdem.
6. **Zákon nabídky a poptávky:** Martin 27. 11. 2026 k ceně, která s měšcem bez dna rostla bez konce: „Tam musí přece
   fungovat zákon nabídky a poptávky“. Kupec chce za průjezd nejvýš seznam × výchozí cena ÷ cena trhu (bez toho, co už
   koupil) – za výchozí cenu celý seznam, za dvojnásobnou polovinu; cena se zastaví, kde kupci chtějí právě tolik, kolik
   je na trhu, a s větší nabídkou klesá. Zlato má pevnou cenu, kupec ho vykoupí až 1 000 g za průjezd (návrh Clauda).
   Na otázku Clauda, zda kupce udělat šetrnější (jediný otrok by u stezky vyšel na 40 mincí, 5 kožešin na 12× výchozí
   ceny), Martin 27. 11. 2026: „Tak ono na té stezce bude víc hráčů a ti si budou konkurovat ne? Pokud na celé stezce
   bude jen jeden jediný otrok, tak je v pořádku že je drahý“ – poptávka zůstává. Kupec má seznam v každé vsi na stezce
   zvlášť (Rozhodnutí plánu 4, bod 5), konkurují si tedy prodávající na jednom trhu – hostitel a výpravy, které tam
   zboží přivezou.

## Kupecká karavana – co veze a kupuje (Martin 6. 12. 2026)

Mění [Měšec kupců bez dna](#měšec-kupců-bez-dna-27-11-2026) – Martin 6. 12. 2026: „Pojďme tedy vymyslet, jak omezíme
kupecký měšec a jak budeme určovat ceny“. Rozhodnutí (Martin 6. 12. 2026, doslova):

- „Cizí karavana má jen omezený počet lidí a vozů, snaží se tedy naložit to nejdražší vůči objemu či hmotnosti. Určitě
  nepoveze třeba seno“.
- „Jde spíš o to, že cizí kupci do světa vozí to, co v něm chybí - v našem případě hlavně mince. Vykupují surové zlato,
  šperky, vosk, med, víno a otroky. Pokud má karavana otroky, unese víc věcí - 25 kg na každého otroka. Jenže také
  každého otroka musí živit, takže cílem bude nakupovat otroky průběžně, aby je musela co nejméně živit a zároveň aby jí
  pomáhali nést rozrůstající se náklad“.

Z toho (návrh Clauda, k doladění po bodech):

1. Karavana přiváží hlavně **mince**; vykupuje **surové zlato, šperky, vosk, med, víno a otroky** (zboží drahé vůči
   váze) – levné objemné zboží (obilí, seno, dřevo, kámen) na prodej nepoveze; seno kupuje jen pro svá zvířata na dny ve
   vsi, jídlo pro sebe na cestu (Karavana jí).
2. **Nosnost** karavany = lidé a vozy karavany + **25 kg na každého otroka**; otroky karavana i **živí** (jídlo na cestu
   kupuje i pro ně), proto je kupuje **průběžně** po cestě – tolik, aby unesli rostoucí náklad a co nejméně jedli.
3. **Měšec:** karavana přiveze tolik mincí, kolik by stál plný náklad jejích lidí a vozů zbožím z jejího seznamu za
   výchozí ceny – víc by neodvezla (návrh Clauda; Martin 6. 12. 2026: „Ano takhle to zní dobře“). Utrácí z něj, za
   prodané zboží jí přibývá; s prázdným měšcem nekoupí nic.
4. **Ceny bez vnější ceny** – Martin 6. 12. 2026 k návrhu pevné vnější ceny zboží: „to je nesmysl“; ceny tvoří jen
   nabídka a poptávka ve světě. **Měšec na zastávky:** kupec rozdělí měšec na zastávky po cestě (Martin 6. 12. 2026:
   „Ano, rozděl měšec na zastávky“) – v každé vsi dá na každé zboží ze seznamu nejvýš svůj díl mincí (návrh Clauda:
   díl zastávky = zbývající měšec ÷ zbývající zastávky, mezi zboží podle seznamu × výchozí cena); za dražší zboží
   koupí méně (za dvojnásobnou cenu polovinu – Měšec kupců bez dna, bod 6), cena se ustálí, kde za své mince koupí
   právě tolik, kolik ves prodá. Víc dává za zboží drahé vůči váze, nic za objemné levné. **Díl je jen mez**, kolik
   smí kupci ve vsi nejvýš utratit – mince jsou dál v měšci karavany a mýto se platí z celého měšce (oprava 7. 12.
   2026; Martin 7. 12. 2026 k tomu, že se karavana na mýtě za poslední vsí otočila, protože celý zbytek měšce měli
   kupci ve vsi: „tohle je hrozná píčovina“).
5. **Kupec obchoduje s čímkoli** – Martin 6. 12. 2026: „Kupec může víno nakupovat i prodávat. Víno je potřeba pro
   provozování kostela. Stejně tak může prodávat i nakupovat cokoliv, dokud neopustí svět - je to jen otázkou
   preferencí“. Kupec cestou kupuje tam, kde je zboží levné, a prodává, kde je drahé; co veze ven ze světa, určují jeho
   preference (zboží drahé vůči váze – zlato, šperky, vosk, med, víno, otroci); zbroj do světa veze dál.
6. **Vlastní potřeba vsi v ceně u všeho zboží** – Martin 6. 12. 2026: „Ano, počítej vlastní potřebu vsi u všeho
   zboží“. Do poptávky ceny dne jde i to, co ves sama potřebuje (maso a sýr do příští zabíjačky, med na příděl, víno na
   rok a na přijímání…), do nabídky celá její zásoba; zboží, kterého má ves málo vůči vlastní potřebě, zdraží a kupci ho
   koupí méně (za levnější jídlo – Karavana jí).

### Rozhodnutí plánu kupecké ekonomiky (návrh Clauda, 6. 12. 2026 – ve hře)

Stav: **ve hře** (větev `feat/boats`, 7. 12. 2026); plán
[2026-12-06-merchant-economy.md](../superpowers/plans/2026-12-06-merchant-economy.md), kód
v [village-trade.md](../code/village-trade.md) (Trh – ceny, Cizí kupci ve vsi, Karavany kupců – svět). Co řekl Martin,
je výš s datem (body 1–6) a ve [svíčkách](hides-honey.md) (Spotřeba vosku); níž jsou doplňky, které implementace
potřebovala – **všechny návrh Clauda**, kromě míst, kde je citovaný Martin.

1. **Vlastní potřeba v ceně dne** (bod 6): u hostitele jde do nabídky ceny (S) celá zásoba a do poptávky (D) vlastní
   potřeba = zásoba − nabídka + seznam vsi. Rozdíl D − S zůstává seznam − nabídka, jen se dělí větším D + S: ves
   s velkou zásobou vůči potřebě hýbe cenou méně, ves, které zboží chybí, ho zdraží. S je nejméně nabídka (proti šumu)
   a počítá se jen u zboží, se kterým ten den někdo obchoduje – zboží, které ves jen má, cenou nehne. Lidé (i otroci),
   mince a zlato zůstávají na nabídce a seznamu (zásoba lidí není zboží). Co ves prodá, se nemění – dál jen nabídka vsi.
2. **Maso, sýr a luštěniny** jsou celé vlastní potřebou vsi (uzené ves rozkládá do zkažení 1. 9., sýr a luštěniny
   počítá pojistka obilí). ~~Kupcům je ves nenabízí, kupec je koupí jen od výprav.~~ **Martin 7. 12. 2026**
   (otázka 1): „To si musí vyhodnotit vesnice - vyžije i z obilí a kupci mohou za maso nabídnout zajímavou
   cenu“ – ves je kupcům prodá, když jí to vyjde. Podoba (návrh Clauda, bez pevné minimální ceny a jiných mezí): nabídne nejvýš tolik, kolik energie nahradí obilí nad pojistkou (pojistka
   jako u trhu a dávek – 2 roky jídla z pole a osivo), v pořadí maso → sýr → luštěniny; to obilí pak sní sama
   a dokud ho nesní, není nazbyt (náhrada ubývá rovnoměrně do konce masa) – neprodá ho kupcům, výpravám ani na dávky.
   Cenu určuje cena dne: maso, sýr a luštěniny zůstávají celé vlastní potřebou, takže co kupci chtějí, cenu zvedne,
   tím víc, čím méně ho ves má, a dražší ho kupci koupí méně (energii navíc chtějí v obilí). Ves s 200 kg uzeného
   a 1 000 kg obilí nad pojistkou prodá kupcům na 30 dní cesty 197 kg uzeného za 7 mincí (za tutéž energii v obilí by
   dali 2), obilí nad pojistkou klesne na 881 kg a maso zdraží × 1,033; ves s 60 kg obilí nad pojistkou prodá 100 kg
   a dalším kupcům nic; ves s obilím jen na pojistku nic. Jablka dál jako dřív – ves k nabídce přidá obilí za jablka.
3. **Náhrada levnějším jídlem** (Karavana jí): plán jídla na cestu bere ceny trhu – potravina v pořadí šlechty se
   plánuje jako dřív, ale energie se jí započte jen × min(1, výchozí cena ÷ cena dne), zbytek přechází na další
   potravinu, nakonec obilí. Kolik kupec za cenu dne opravdu koupí, krátí poptávka stejným poměrem – nic se nezkrátí
   dvakrát. Příklad: ves s obilím nazbyt a 200 kg uzeného – dřív kupec chtěl 197 kg masa, teď 118 kg obilí a uzené
   zůstane; výprava s 30 kg masa za dvojnásobnou cenu – kupec koupí 15 kg masa a zbytek obilí.
4. **Měšec karavany** = cena plného nákladu za výchozí ceny v poměru seznamu (bod 3; Martin 6. 12. 2026: „Ano takhle
   to zní dobře“): ⌊Σ seznam × výchozí cena × nosnost ÷ Σ seznam × váha⌋. Nosnost = 4 čtyřkoláky (8 zvířat, 4 × 800 kg)
   a 8 lidí × 25 kg = **3 400 kg**; měšec seznamu (zlato 1 000 g, med 100 kg, víno 300 l, vosk 24 kg, kožešiny 60,
   otroci 10) = **3 360 mincí**, ≈ 87 % hodnoty na zlato; od 17. 12. 2026 s 300 kožešinami po 0,2 kg **3 350 mincí**.
5. **Díl zastávky** (bod 4; Martin 6. 12. 2026: „Ano, rozděl měšec na zastávky“): zastávka = ves s tržním dnem (mapa
   se dvěma vsemi jsou dvě zastávky); díl = ⌊mince v ruce ÷ zastávky před karavanou včetně této⌋ (vsi na zbytku plánu
   bez vsí s morem, o kterém kupci vědí) – poslední zastávka dostane celý zbytek. Díl je jen mez útraty kupců
   (oprava 7. 12. 2026): mince dílu zůstávají v měšci zavázané, dokud ves nevyúčtuje – mince v ruce jsou měšec bez
   zavázaných dílů, vyúčtování ubere z měšce jen utracené. Ve vsi kupec platí napřed jídlo na
   cestu a seno (nejvýš 30 dní), zbytek dílu dělí mezi zboží seznamu váhou seznam × výchozí cena: zboží chce nejvýš
   (díl × váha − už zaplacené za ně) ÷ cena dne – za dvojnásobnou cenu polovinu. Víno a med na cestu platí z dílu vína
   a medu (chce jich aspoň tolik, kolik na cestu potřebuje). Kupec z jízdního řádu (dny před převodem na karavany)
   a kupec, který stál na trhu z doby před změnou, platí dál z měšce bez dna.
6. **Mince kupců hladinou nehýbou** (Měšec kupců bez dna, bod 4 platí dál): mince kupce zdraží zboží, které shání
   (přes poptávku dílu), hladinu trhu hýbou, až je ves utratí. Mince za prodanou zbroj a náklad jdou do měšce (bod 3:
   „za prodané zboží jí přibývá“); co karavana při výjezdu má, odjede ze světa.
7. **Mýto platí karavana z celého měšce** – z mincí v ruce i z mincí u kupců ve vsích, které ještě nevyúčtovaly
   (oprava 7. 12. 2026, bod 4 výš). Nemá-li na mýto ani celý měšec, otočí se (jako by mýto bylo dražší než
   objížďka); nemůže-li se otočit, zaplatí, co má – hlídkám v pořadí cesty, hlídka bez mince zápis nedostane. Sáhne-li
   mýto na mince u kupců, další díly se zmenší (do vyúčtování 0). Mince mýta dál dostane ves hlídky (mění Rozhodnutí
   plánu mostů, bod 4 – mince z mýta už nevznikají z ničeho). Příklad: měšec 3 360, poslední ves dostane díl 3 360,
   hlídka hned za ní chce 15 – karavana zaplatí (dřív se s 0 mincemi v ruce otočila); kupci utratí 6 mincí, po
   vyúčtování má karavana 3 339. Mez: kupci, kteří utratí celý díl včetně mincí, ze kterých se mýto zaplatilo, nechají
   karavaně dluh – splatí ho vyúčtování další vsi (ves o mýtu neví – návrh Clauda).
8. **Dovoz beze změny:** zbroj a víno (180 l) vzniknou s kupcem v každé vsi a neprodané s odjezdem zaniknou (Martin 3. 12. 2026: „Obojí“ – kupci víno vezou i shánějí; bod 5: „zbroj do světa veze dál“); do nosnosti se nepočítají.
   Prodané zboží připadne napřed na náklad karavany, dovoz až po něm – za náklad karavana zaplatila, dovoz s odjezdem
   zanikne. Co kupec koupí v zápočtu (zbraní nebo vínem), zaplatí zbožím za cenu dne v mincích.
9. **Kupec kupuje podle seznamu, prodává cokoli, co veze** (bod 5): kupuje jen zboží seznamu `MERCHANTS.wants`
   (preference = váhy dílu), jídlo a seno; šperky bere jako zlato (výhodu dává šperkař – [zlato](gold.md), Pravidla 4,
   Martin). Náklad koupený cestou nabídne ve vsi, kde je cena dne v mincích ostře vyšší než jeho průměrná nákupní
   cena, jinak ho veze dál; náklad bez nákupní ceny nabídne vždy, zlato (pevná cena), lidi, dobytek, koně a vozy drží.
   Navíc kupuje skladné zboží na přeprodej – bod 16 (Martin 7. 12. 2026, otázka 3).
10. **Nosnost a pořadí nakládky:** díl nosnosti zastávky = volná nosnost ÷ zastávky před karavanou (jako mince);
    volná nosnost odečte náklad v ruce i díly nosnosti a náklad u vsí, které ještě nevyúčtovaly – součet nikdy
    nepřesáhne nosnost. Když nosnost nestačí, kupec nakládá napřed zboží s nejvyšší cenou dne na kg (zlato a otroci
    nic neváží) a z volné nosnosti ubere jen to, co je na trhu ke koupi. Jídlo a seno se do nosnosti nepočítají; co
    kupec koupí, připadne napřed na jídlo na cestu. Prodej nákladu nosnost zastávky nezvětší – uvolněné kg dostanou
    další zastávky. Náklad k prodeji se mezi vsi jedné mapy dělí rovným dílem, kusové zboží po celých kusech (zbytek
    první vsi); otroci i zlato zůstávají karavaně. Panel karavany ukazuje náklad v ruce (ikony zboží), měšec ne.
11. **Otroci karavany** (bod 2, Martin 6. 12. 2026): každý přidá 25 kg nosnosti a jí jako dospělý ve vsi – jedlíci =
    8 lidí + otroci; jablka do 5 % energie všech jedlíků, víno a med na příděl jen pro 8 lidí karavany, seno beze změny
    (otroci nejsou tažná zvířata). Kupec je kupuje z dílu zastávky jako ostatní zboží – „průběžně“ vychází z dělení
    měšce na zastávky; nosnost i jedlíka otrok přidá až vyúčtováním. Otroky dál neprodává. Příklad: 10 otroků –
    nosnost 3 400 → 3 650 kg, obilí na 30 dní 99 → 247 kg (≈ +1,6 mince), víno a med beze změny.
12. **Vyúčtování:** kupec karavany při odjezdu zapíše do vsi mince, které mu zbyly, koupené zboží, zaplacené po zboží
    (mincemi nebo zbožím), co naložil do nákladu (bez jídla na cestu) a vrácený náklad; ves zápis drží 365 dní
    (technická mez paměti, ne pravidlo). Karavana si zápis přečte na začátku kroku a pokryje jím všechny nevyúčtované
    díly téže vsi předané do dne odjezdu; den posledního použitého zápisu brání, aby týž zápis pokryl díl, který ves
    zpracuje pozdě. Vyúčtování po výjezdu se zahodí; zanikne-li ves s kupcem na trhu, díl propadne. Díl pro kupce,
    který s týmž klíčem na trhu stojí, se přičte. S prázdným měšcem přijedou kupci s dílem 0 – prodají zbroj a víno
    a utržené se vrátí vyúčtováním. Nákupní cena nákladu = průměr dosavadní ceny a zaplaceného za naložené; vrácený
    náklad cenu nemění.
13. **Převody:** karavana bez měšce dostane při prvním kroku 3 360 mincí a náklad zúžený na zboží seznamu (jednou);
    stav vsi převod nepotřebuje, migrace databáze žádná.
14. **Svíčky** ([hides-honey.md](hides-honey.md) – Spotřeba vosku, Martin 6. 12. 2026): kostel s živým knězem
    2 kg/rok, bazilika 4 kg, obydlený dvorec 1 kg – kostel rovnoměrně po dnech roku, dvorec v říjnu až březnu
    dvojnásobnou vahou proti dubnu až září; napřed kostely, pak dvorec. ~~Chybí-li vosk na zítřejší svíčky, je zásoba
    vosku v panelu zboží červeně (i nula); jiný trest ne. Ves nabízí vosk nad roční potřebu svíček a vosk nikdy
    nekupuje.~~ **Změněno Martinem 7. 12. 2026** („Dvorec může svítit loučemi, kahany atd., ale pokud bude k dispozici
    vosk, ať svítí svíčkami. Bez svící se nedá provozovat kostel, bude tedy klesat štěstí vsi. Vosk se dá normálně
    nakupovat i prodávat a je jednom, jestli od sousedů nebo od karavany“): dvorec pálí jen vosk nad roční potřebu
    kostelů, bez vosku svítí loučemi (nic nechybí); kostel bez svíček neslouží jako kostel bez kněze; červeně jen
    vosk, který chybí kostelu. Ves nabízí vosk nad roční potřebu svíček a chybějící vosk na rok kostelů shání za
    celé mince – v zápočtu i za své mince od výprav a kupců (náklad karavany), jako víno na přijímání (návrh Clauda).
15. **Kostra, krajina a tok karavan se nemění** – trasy karavan, tempo, hodnota map ani zlaté otisky kostry a krajiny.
16. **Přeprodej skladného zboží** – Martin 7. 12. 2026 k otázce 3 (zda má kupec kupovat i zboží, které ven ze světa
    nepoveze, jen aby ho o pár vsí dál prodal dráž – třeba železo): „Ať ho klidně nakoupí. Zrovna železo je skaldné“
    (skladné). Podrobnosti návrh Clauda:
    - **Které zboží:** jen skladné zboží mimo seznam – nekazí se, nejí, nežije a na kg je dražší než obilí: hřivny
      železa, nástroje, dřevěné nářadí, keramika a kůže. Jídlo a seno ne (kazí se, kupec je kupuje jen na cestu),
      klády, dřevěné uhlí a kámen ne (na kg levnější než obilí – nevynesou ani jídlo, které karavana cestou sní),
      dobytek, koně, vozy a lidi ne (kupec je ve vsi nikdy nenabízí – bod 9), zbroj ne (kupci ji do světa dovážejí).
    - **Co kupec ví o cenách:** jen co kupci viděli. Kupec karavany při odjezdu z trhu zapíše do vyúčtování (bod 12)
      cenu dne v mincích skladného zboží, se kterým se na tom trhu obchoduje (trh na ně má cenu). Karavany čtou
      vyúčtování vsí ze souhrnu jako dnes; známá cena vsi = cena z jejího posledního zápisu, i od jiné karavany
      (kupci si vyprávějí – jako o moru), nejvýš 365 dní starého. Vlastní paměť jedné karavany by nestačila – vsi dál
      na trase ještě neviděla.
    - **Kdy koupí:** ve vsi, kde je cena dne zboží nižší než nejvyšší známá cena ve vsi dál na zbytku plánu (mapy
      za touto, bez vsí s morem, o kterém kupci vědí), a jen zboží, které tu sám neprodává. Bez takové znalosti
      nekoupí nic.
    - **Kolik:** zboží seznamu má přednost – na přeprodej jde jen díl měšce, který zboží seznamu dnes na trhu
      neutratí (zlato celým svým dílem – kolik zlata ves prodá, se ukáže až při placení), a díl nosnosti, který
      zboží seznamu na trhu nezabere. Z toho koupí, co se vejde za cenu dne, napřed zboží s největším rozdílem cen
      na kg. Pevná vnější cena žádná (bod 4 – Martin 6. 12. 2026: „to je nesmysl“): rozdíl je jen mezi cenami vsí
      světa; poptávka kupce zdraží zboží ve vsi, kde ho kupuje, nabídka zlevní ve vsi, kde ho prodá, takže se rozdíl
      sám zavírá.
    - **Prodej:** jako ostatní náklad (bod 9) – nabídne ho ve vsi, kde je cena dne ostře vyšší než jeho nákupní
      cena, jinak ho veze dál; co ve světě neprodá, odveze ven jako zboží seznamu (ztrátu nese kupec – nic se
      nevrací). Zisk zastávky pro volbu trasy (Zisk karavany) dál počítá jen zboží seznamu – přeprodej vydělá na
      rozdílu cen ve světě, ne obratem za hranicí.
    - **Příklad:** ves A má 30 kg hřiven nad zásobu kováře, železo tu stojí výchozích 0,5 mince/kg; ve vyúčtování
      vsi C o dvě mapy dál je 0,75. Kupec s dílem 336 mincí a nosností 340 kg dá na přeprodej díl bez zlata a bez
      zboží seznamu, které na trhu není (≈ 44 mincí – na ≈ 87 kg), koupí tedy celých 30 kg za ≈ 15,5 mince (s obilím
      na cestu zaplatí 16 mincí) a cena železa v A stoupne na 0,52. Ve vsi C železo nabídne (0,75 > 0,52), výprava,
      která tam železo shání, koupí 20 kg za 15 mincí, cena v C klesne na 0,735 a zbylých 10 kg veze karavana dál.
      Bez zápisu ceny ve vsi dál na trase (nebo když je tam železo za cenu jako v A) kupec železo nekoupí.

**Otevřené otázky** (Martin zatím neodpověděl; hra běží podle sloupce „Bez odpovědi“):

| #   | Otázka (příklad ze hry)                                                                                                                                                                                                                               | Doporučení Clauda                         | Bez odpovědi                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------- |
| 1   | ~~Ves má 200 kg uzeného (sní ho do 1. 9.) a obilí nazbyt. Přijedou kupci a chtějí na cestu maso. Prodá jim ho?~~ **Vyřešeno 7. 12. 2026** (Martin: „To si musí vyhodnotit vesnice - vyžije i z obilí a kupci mohou za maso nabídnout zajímavou cenu“) | –                                         | Prodá, kolik nahradí obilí nad pojistkou (bod 2). |
| 2   | 6. 12. Martin vyjmenoval, co kupci vykupují: zlato, šperky, vosk, med, víno, otroky – kožešiny ne, 22. 11. ano. Mají kupci kožešiny dál kupovat?                                                                                                      | Ano – kožešina je lehká a drahá jako med. | Kupují dál (seznam beze změny).                   |
| 3   | ~~Má kupec kupovat i zboží, které ven ze světa nepoveze (např. železo), jen aby ho o pár vsí dál prodal dráž?~~ **Vyřešeno 7. 12. 2026** (Martin: „Ať ho klidně nakoupí. Zrovna železo je skaldné“) – přeprodává skladné zboží.                       | –                                         | Přeprodává (bod 16).                              |
| 4   | ~~Po poslední zastávce má karavana v ruce 0 mincí a na mýtě za vsí se otočí.~~ **Vyřešeno 7. 12. 2026** (Martin: „tohle je hrozná píčovina“) – díl je jen mez.                                                                                        | –                                         | Zaplatí (bod 7).                                  |

**Změřeno 7. 12. 2026** (skript `apps/web/scripts/measure-merchant-economy.ts` na kopii dev světa `bohemia_play`,
svět 1, den světa 1681 → 2046 – 365 dní den po dni krok světa karavan a dopočet všech 10 vsí jako worker; kopie pak
smazaná; zátěž stroje 4–5). Svět je skoro prázdný: na stezce leží jen 3 vsi rodu Krok (Cestice, Průsmyk u hraniční
brány a Soutok), hlídky ani mýto nejsou.

- **Mince:** vjelo 100 karavan × 3 360 = **336 000 mincí**, vyjelo 96 se zbytkem měšce **305 705 mincí** a 16 800
  mincemi v nevyúčtovaných dílech (5 karavan vyjelo branou u Průsmyku dřív, než ves vyúčtovala – kupec s mincemi
  odjel ze světa). Kupci karavan přijeli jen 15× (Průsmyk 9, Cestice 6, Soutok 0) a ve vsích **utratili čistě
  68 mincí za rok** – koupili 799 kg medu a 16 kg vosku do nákladu, 235 kg obilí a 96 kg sena na cestu; zbroj, víno
  ani náklad od nich vsi nekoupily (0 mincí). Mince vsí 549 → 617; mince v ruce karavan 1 034 816 → 1 048 243
  (vjezdy 336 000, utraceno 68, výjezdy 322 505, mýto 0 – bilance sedí).
- **Díl zastávky:** každý díl byl celý měšec **3 360 mincí** – v prázdném světě má karavana na trase nejvýš jednu ves
  s tržním dnem, je to tedy vždy poslední zastávka; vyúčtováním se vrátilo 50 332 z 50 400 mincí (99,9 %). Zbytek
  měšce při výjezdu: průměr 3 184, medián 3 360, s 0 mincemi 5 karavan z 96 (výš).
- **Ceny v Průsmyku** (nejvíc příjezdů; v mincích, výchozí maso 0,033, vosk 0,333, med 0,067): maso 0,033 celý rok
  (s masem nikdo neobchoduje), vosk 0,406 → **0,480** (nejvýš na konci roku, 1,44 × výchozí), med 0,067 → **0,086**
  (1,29 ×); hladina trhu 1. V Cesticích (kupci tam koupili jen obilí) ceny stály – vosk 0,588, med 0,136.
- **Svíčky:** kostel s knězem nemá žádná ves; 10 dvorců spálilo po 1,00 kg, celkem **10 kg**, **chybělo 0 kg**
  ([svíčky](hides-honey.md) – Změřeno).
- **Prázdná ruka** (měřeno před opravou 7. 12. 2026 – díl je jen mez, bod 7): na mýtě se neotočila žádná karavana
  (v kopii nikdo mýto nevybírá); s 0 mincemi v ruce bylo 10 karavan, každá jeden den (mezi poslední zastávkou
  a vyúčtováním či výjezdem), na novou mapu tak nevjela žádná.
  Ve světě testu `caravans-years.test.ts` (ves T s mýtem 3) se po zavedení měšce mýta ani příjezdy nezměnily.
- **Co z toho plyne** (návrh Clauda): v řídkém světě je díl celý měšec a kupec chce ≈ 7 × seznam (za výchozí cenu
  ≈ 700 kg medu a ≈ 170 kg vosku) – ves u stezky mu prodá, co má, a cena medu a vosku za rok vzroste o 30–45 %.
  Přítok mincí do světa tak určuje, co vsi u stezky mají na prodej (68 mincí ročně ze tří vsí), ne měšec. Měšec
  3 360 stojí za nové měření, až bude na trasách víc vsí (víc zastávek = menší díl).

**Oznámit Martinovi** (návrhy Clauda, které hráč pocítí):

- Kupecká karavana veze 3 360 mincí, ≈ 87 % na zlato (bod 4); v dnešním dev světě z nich kupci ve vsích utratili čistě
  68 mincí za rok, zbytek odvezli ze světa (Změřeno).
- V řídkém světě dá karavana jediné vsi na trase celý měšec – kupci tam za rok zdraží vosk o ≈ 45 % a med o ≈ 30 %.
- Ceny s vlastní potřebou se hýbou pomaleji u zboží, kterého má ves hodně, a rychleji u zboží, které jí chybí
  (bod 1).
- ~~Maso, sýr a luštěniny ves kupcům neprodá~~ – **vyřešeno Martinem 7. 12. 2026**: ves je kupcům prodá, kolik jich
  nahradí obilí nad pojistkou, a to obilí pak sní sama; za výchozí ceny kupci za maso platí 5 × víc než za obilí téže
  energie a s každým prodejem maso zdraží (bod 2, otázka 1).
- Mýto platí karavana z celého měšce (i z mincí u kupců ve vsích); otočí se, jen když nemá na mýto ani celý měšec
  (bod 7).
- ~~**Po poslední zastávce má karavana v ruce 0 mincí** a na mýtě za ní se otočí~~ – **opraveno 7. 12. 2026**: díl
  zastávky je jen mez, karavana mýto hned za poslední vsí zaplatí (otázka 4).
- Kupec kupuje svůj seznam a skladné zboží na přeprodej – železo, nástroje, nářadí, keramiku a kůže tam, kde je levnější
  než podle vyúčtování ve vsi dál na trase (bod 16, otázka 3 – Martin 7. 12. 2026); náklad nabídne jen tam, kde je
  dráž, než ho koupil; při plné nosnosti nakládá napřed nejdražší zboží na kg (bod 10).
- ~~**Každá ves s obydleným dvorcem bez vosku má u vosku červenou 0**~~ – **vyřešeno Martinem 7. 12. 2026**: dvorec
  bez vosku svítí loučemi a kahany, červeně jen vosk, který chybí kostelu (svíčky – bod 14).
- ~~**Ves vosk nikdy nekupuje**~~ – **vyřešeno Martinem 7. 12. 2026**: kostel bez svíček neslouží (klesá štěstí),
  ves chybějící vosk shání za celé mince u sousedů i u karavan (bod 14).

## Mýto a cesty karavan (Martin 2. 12. 2026)

Martin 30. 11. 2026: „Průsmykem bude chodit víc karavan než přes brody v nivě – tím by se to mělo
vyrovnat. Brodů je v česku spousta, důležitých historických průsmyků jen pár“ a „Návrh mýta uděláme
hned po dořešení krajin“. Mýto je část hodnoty mapy pro kalibraci prémiových krajin
([premium-landscapes.md](premium-landscapes.md) – Kalibrace).

**Od 5. 12. 2026 mýto vybírá jen hlídka** ([hlídky na cestách](patrols.md)). Martin 5. 12. 2026:
„Pojďme to udělat jinak a bude se to hodit i pro výběr mýta - hráč vezme nějakého člověka a pošle
ho na cestu. Když člověk na tu cestu dojde a bude na ní stát, bude mít ve svém panelu různé
možnosti hlídání cesty - nepouštět dovnitř (směrem do obce) a nepouštět ven (směrem z obce). Pokud
se hlídači nastaví toto chování, vybírá se za jaký poplatek se bude pouštět směrem dovnitř nebo
ven - to bude ono mýto.“ Mýto mapy = součet poplatků hlídek, které karavanu zastaví; každá hlídka
dostane svůj poplatek (patrols.md – Rozhodnutí plánu 6). Mýto sídla nastavované v panelu úseku
stezky je pryč (plán 2026-12-05-patrols – Úloha 5); co karavana zaplatí nebo kdy se otočí, platí
dál podle pravidel níž.

- ~~**Výši mýta určí hráč** (Martin 2. 12. 2026: „Ať si ho určí hráč. Pokud ho karavana nebude chtí
  zaplatit, tak se otočí a odjede zpátky - zkusí třeba projet mapou jiného hráče, kde je mýto
  niží“) – mince za průjezd karavany jeho mapou. Ves, kterou hráč přenechá správci, vybírá mýto
  tak, jak ho hráč nastavil (Martin 2. 12. 2026: „mýto, které určil hráč a pak ves přenechal
  správci, tam mýto zůstane tak jak bylo nastavené“).~~ Od 5. 12. 2026 určí hráč poplatek hlídky
  (patrols.md); hlídka správcem spravované vsi stojí, jak ji hráč nastavil.
- **Karavana zaplatí nejvýš cenu objížďky** – dny cesty navíc a mýta na objízdné cestě; za víc se
  otočí a jede objížďkou (Martin 2. 12. 2026: „Jo“). Brodů je hodně a objížďka bývá krátká, průsmyk
  objet nejde nebo jen daleko – ~~generátor dává průsmyky na místa stezky, kde je objížďka dlouhá~~
  (Martin 2. 12. 2026: „Jo“); **od 4. 12. 2026 jsou průsmyky jen na hranici světa** (Martin 4. 12. 2026: „No ale průsmyky mají být jenom na hranici“). ~~Mapou bez vsi hráče projede karavana bez mýta (návrh Clauda).~~ Od 5. 12. 2026 projede bez mýta mapou bez hlídky; hlídka na cizí nebo prázdné mapě vybírá taky – je to přepad (patrols.md).
- **Úsek, který karavana neobjede** (Martin 5. 12. 2026 na návrh „karavana se otočí a vyjede
  sousední branou světa, kdykoli je mýto dražší než tahle cesta zpět“: „Ano, ať se otočí a vyjede
  jinou branou“): karavana, která mapu s mýtem k cílové bráně objet nemá jak, zaplatí nejvýš cenu
  cesty zpět k jiné bráně světa – nejlevnější cesty bez té mapy k bráně, kterou má nejblíž (i té,
  kterou vjela; otočit se zpět jde vždy). Za dražší mýto se otočí a vyjede tou branou – hráč tam
  být nemusí. Při shodě zaplatí. Dřív zaplatila jakékoli mýto (ves na takovém úseku s mýtem
  100 mincí a 8 karavanami ročně = 800 mincí ročně). Brod zavřený povodní se tak neřeší – voda
  za pár dní opadne a karavana počká.
- **Povodeň zavře brody** (Martin 2. 12. 2026: „v průběhu jakýchkoliv povodní jsou brody na mapě
  neprůchodzí“) – po celou dobu každé povodně (i malé; voda stojí 3 dny – disasters.md, Povodeň
  potoka) brodem neprojde karavana, vojsko, výprava ani vesničan. Povodeň je stejná pro celý kraj
  týž den, objížďka proto vede přes brod v jiném kraji (Martin 2. 12. 2026: „Přes jiný brod,
  případně časem přes most až je zavedem“); karavana zvolí, co je levnější – počkat, až voda
  opadne, nebo objet (návrh Clauda). Mosty později.
- **Karavany jezdí po cestách** (návrh Clauda 2. 12. 2026 – plyne z pravidel výš): s mýtem karavana
  jede po síti stezek kostry, vybírá nejlevnější cestu (dny a mýta, která zná) a staví na trzích
  u cesty. Odkud a kam rozhodl Martin 4. 12. 2026 – Dálkové karavany níž.
- **Mýto z doslechu** (Martin 4. 12. 2026 na doporučení „kupci znají mýto, které na té mapě
  naposled zaplatili nebo kvůli kterému se otočili (všichni kupci si ho řeknou); změnu pozná až
  první karavana na místě – ta se může otočit, další jedou objížďkou rovnou“: „Ano“).
- **Zisk karavany** (Martin 7. 12. 2026: „karavana by měla počítat svoje náklady a zisky. Pokud si
  vyhodnotí, že pro ni bude levnější objížďka, ať použije tu“; na návrh Clauda „karavana si
  pamatuje, kolik zboží ze svého seznamu v které vsi naposledy koupila (podle vyúčtování). Za
  hranicí světa ho prodá se ziskem. Objížďka, která takovou ves vynechá, ten zisk ztratí. Karavana
  pak pojede trasou, kde jí po odečtení nákladů zůstane nejvíc.“: „Ano“). Podrobnosti – návrh
  Clauda, 7. 12. 2026:
  - **Zisk vsi** = kolik mincí kupci karavan ve vsi za jednu návštěvu průměrně proměnili ve zboží
    seznamu, které naložili do nákladu, za ceny, za které ho koupili (jídlo na cestu ne) – podle
    vyúčtování, která ves drží (365 dní; ves, kam karavany přestaly jezdit, drží poslední nákupy).
    Pevnou cenu za hranicí svět nemá (Martin 6. 12. 2026: „to je nesmysl“), zisk se proto měří
    obratem: co karavana ve vsi nakoupí, za hranicí prodá – víc nakoupeného, víc prodaného. Ves bez
    vyúčtování (ještě nenavštívená) má zisk 0 a karavana jede jako dřív. Zisk mapy = součet vsí
    mapy, kde karavana udělá tržní den (ne ves s morem, o kterém kupci vědí).
  - **Kde se počítá:** volba trasy při vjezdu a po otočení, mýto i zatopený brod – cesty se
    porovnají čistou cenou (dny × cena dne + mýta − zisk vsí na cestě). Příklad: mýto 15 mincí
    a objížďka o 2 dny (≈ 0,18 mince) – dřív se karavana otočila; vynechá-li objížďka ves, kde
    karavany nakoupily za 300 mincí, zaplatí (otočí se až za mýto nad ≈ 300 mincí). Ves jen na
    objížďce naopak karavanu k objížďce přiláká.
  - **Hledání trasy** odečte zisk vsí z ceny úseku stezky (od křižovatky ke křižovatce) nejvýš do
    ceny úseku – trasa se zápornou cenou hledat nejde. Ves s mýtem na vlastní mapě nebo na témže
    úseku plán najde; mýto na jiném úseku před vsí pozná karavana až na místě a zaplatí ho, když
    ves za ním vynese víc.
  - **Ves, kde karavana na této cestě už nakoupila,** se znovu nepočítá – otočení zpět přes ni ten
    zisk nemá.
- ~~**Kdo mýto vybírá** (Martin 4. 12. 2026 na doporučení „nejstarší živá ves na mapě; mapa bez
  živé vsi – karavana projede zdarma jako mapou bez hráče“: „Ano“).~~ Od 5. 12. 2026 vybírá
  ves každé hlídky, která karavanu zastaví (patrols.md – Rozhodnutí plánu 6).
- **Za povodně se karavaně zavřou všechny brody, i přes potok** – plyne z Martina 4. 12. 2026:
  „Žádné stávající vsi neexistují. Karavana projíždí krajinou bez ohledu na to, jestli na ní něco
  je. Vodní toky logicky překonává na brodech, pokud nemá možnost mostu.“ a z 2. 12. 2026 („v
  průběhu jakýchkoliv povodní jsou brody na mapě neprůchodzí“). Potoky mapy bez hráče hra zjistí
  z její krajiny, až když tam karavana za povodně dojede (návrh Clauda).
- **Vyšlapaná cesta a rychlost** (Martin 4. 12. 2026): „není to stezka, ale spíš trasa,
  repsektive vyšlapaná cesta, protože tamtudy chodí karavany od nepaměti. Bude jen jen na hráči
  zdali ji na své mapě vylepší až na vozovou cestu, čímž karavany zrychlí“; „Karavana se nijak
  neliší od lidí a vozů ve vsi“ – přes mapu jede rychlostí vozů ve vsi podle druhu cesty, bez
  vlastního koeficientu. Karavana jede **s vozy** (Martin 4. 12. 2026 na „jede karavana se soumary,
  nebo s vozy?“: „Vozy“). Nová ves na stezce začíná vyšlapanou cestou (Martin 4. 12. 2026: „Žádné
  stávající vsi neexistují…“ – svět začíná prázdný, nic se nepřevádí).

- **Karavana jí** (Martin 2. 12. 2026: „Ještě tam přidej, že karavana a její zvířata musí něco
  jíst“): lidé karavany jedí obilí a zvířata seno a oves jako ve vsi; cena dne cesty (i čekání
  u zatopeného brodu) je jídlo lidí a krmení zvířat. Jídlo a krmení karavana kupuje na trzích
  u cesty – ves u stezky jí prodá obilí a seno (návrh Clauda).
- **Jídlo na cestu** (Martin 6. 12. 2026 – dřív kupci chtěli obilí na celou cestu do další vsi
  a osamělá ves na trase ve skoro prázdném světě jim prodala obilí až na ≈ 818 dní cesty, ≈ 145 t
  ročně): „O něco více - další ves nemusí mít obilá nazbyt a kupci tam tak nezastaví a budou
  pokračovat dál. A na místě ať pro sebe kupci kupují jídlo v takovém pořadí jako ho jí nobilita.“;
  ke stropu: „Ok. Dejme strop.“; k pořadí s ovocem (víno → med → ovoce do 5 %, jen dokud se
  nezkazí → uzené maso → sýr → luštěniny → obilí; strop 30 dní): „ano“.
  1. **Na kolik dní:** na cestu **do druhé další vsi** na trase, kde karavana může zastavit (návrh
     Clauda k „o něco více“ – když v první nezastaví, vydrží do další; mapu první projede bez dne ve
     vsi), **nejvýš na 30 dní** (`CARAVANS.foodDaysMax`). Kde je na trase jen jedna další ves nebo
     žádná, do ní nebo do výstupní brány – vždy nejvýš 30 dní. Den ve vsi se počítá (i ten den
     kupci jedí).
  2. **Co a v jakém pořadí** – jako jí šlechta ([strava](diet.md) – vrstva 1): potřeba 8 lidí na
     ty dny (energie jako dospělý ve vsi, 180 kg obilí ročně) se plní v pořadí **víno** (příděl
     šlechty 0,5 l na člověka a den, [víno](wine.md)) → **med** (pevný příděl jako ve vsi, 0,5 kg
     na člověka a rok) → **jablka** (nejvýš 5 % energie a jen na dny do 1. 3. – kupec nemá
     nádoby) → **uzené maso** → **sýr** → **luštěniny** → **obilí**; každá další potravina jen na
     to, co předchozí nepokryly. Jen trvanlivé jídlo – mléko, vejce a čerstvé maso ne, cestou se
     zkazí (návrh Clauda). Co ves nemá na prodej, nahradí další potravina v pořadí; zbytek kupci
     chtějí vždy v obilí a kolik ho dostanou, rozhodne trh (obilí vsi nad pojistku i výprav na
     trhu); co nekoupí, mají z domova. Seno zvířat beze změny (Rozhodnutí plánu mostů, bod 6).
  3. **Co ves prodá** (návrh Clauda): víno nad roční potřebu a med nad roční příděl jako na trhu
     (Rozhodnutí plánu 4, bod 6; [víno](wine.md) – Obchod); uzené maso, sýr, luštěniny a jablka
     jen s obilím nad pojistkou – pak celou zásobu (jako med: bez obilí nad pojistkou je celá zásoba
     jídlo vsi). Lidé vsi pak místo prodaného masa a sýra jedí obilí, které mají nazbyt. Maso, sýr
     a luštěniny ves takto nabízí jen kupcům karavany, kteří je na seznamu mají – běžná nabídka trhu
     je dál nemá (správce je na cizí trh neveze).
  4. **Jak se platí** (návrh Clauda): kupec dostane seznam podle pořadí z toho, co mu ves prodá, už
     při příjezdu, a tržní den ho vyřídí jako každý jiný – za cenu dne, z měšce bez dna, po celých
     mincích; za drahé zboží chce méně (Měšec kupců bez dna, bod 6) a to, co tak nekoupí, nenahradí.
     Jablka zbožím trhu nejsou a nestanou se jím – kupec je platí jako obilí stejné energie (má je
     v seznamu obilí) a ves mu po tržním dni dá místo toho obilí jablka.
  5. **Dopad:** kupec chce jídlo nejvýš na 30 dní – 118 kg obilí, ve vsi s masem ≈ 120 l vína,
     ≈ 0,3 kg medu, ≈ 41 kg jablek (na podzim) a zbytek uzeného masa. Otázka pro Martina: má ves
     kupcům prodat celou zásobu masa a sýra, nebo si část nechat?

### Dálkové karavany (Martin 4. 12. 2026)

- **Den ve vsi** (Martin 5. 12. 2026: „Karavana je obchodní výprava jako každá jiná, měla by tedy
  jet stejným tempem a ve vsi se den zdržet“): karavana, která ve vsi zastaví (tržní den), pokračuje
  v cestě až druhý den – zdrží se tam den (`CARAVANS.stopDays` = 1). Tempo jako obchodní
  výprava vsi (Tempo výprav níž). **Den stojí u branky dvorce** (Martin 6. 12. 2026: „tak mám
  pocit, že karavana v Cesticích stojí na křižovatce místo aby dojela do vsi.“; k návrhu „Ze stezky
  by sjeli po cestě ke vsi, den by stáli u branky (dvorce vojvody, odkud vyrážejí i výpravy vsi)
  a druhý den by se po téže cestě vrátili na stezku.“ – „Asi ano“): na mapě vsi se zastávkou sjede
  karavana ze stezky k brance dvorce, den tam stojí čelem u branky s vozy za sebou a pak se vrátí
  na stezku a jede dál. Ves bez dvorce – stojí na stezce u vsi jako dřív. Čas na mapě se nemění
  (server ho bere z faktů vsi – typická délka stezky × poměr, ne z osy ve scéně): delší dráhu
  k brance a zpět scéna rozloží do téhož okna (návrh Clauda).
- **Tempo výprav** (Martin 5. 12. 2026: „zpomal je na tempo výprav“ – na otázku, zda karavany
  a obchodní výpravy zpomalit na tempo výpravy, kterou hráč posílá po mapě): karavana jede mapou
  tempem pochodu výpravy ([výjezd vojvody](lord-control.md) – Pohyb; po stezce rychleji jako
  výprava po cestě) – ≈ 4–6 herních dní na mapu místo dne. Karavana (návrh Clauda; sdílené tempo –
  [cesty](travel.md) – Pravidla 1, `TRAVEL`): stezka přes mapu
  ÷ (3,5 m/s × 1,5 vyšlapaná) – mapa bez vsi 1 920 m × 1,22 (průměrná osa stezky přes mapu) =
  2 342 m ≈ **5,2 dne** (≈ 7,5 min), vozová cesta × 0,88; ves se stezkou svou délkou stezky. Cesta
  světem trvá ≈ 3,7 roku (nejdelší ≈ 5,3) místo ≈ 9 měsíců. Hodnota map v generátoru krajiny dál
  počítá den na mapu (krajina se nemění – otázka pro Martina). Obchodní výprava vsi na trh taky (Martin 5. 12.
  2026: „ano“ – na otázku, zda zpomalit i ji, i když to ruší „ráno tam, večer zpět“ k sousedovi
  z Rozhodnutí plánu 2, bod 2): dny cesty tam i zpět podle tempa pochodu výpravy po mapách cesty.

- **Dálkově přes mnoho úseků** (Martin 4. 12. 2026 na „jezdí karavana jen svůj úsek mezi dvěma
  rozcestími, nebo dálkově přes mnoho úseků?“: „Dálkově přes mnoho úseků“).
- **Z cizích zemí za hranicí světa** (Martin 4. 12. 2026 na „z rozcestí k náhodným cílům, nebo mezi
  pevnými velkými tržišti?“: „Druhá - dává to i větší smysl ať už z historického hlediska nebo
  kvůli průsmykům“; upřesnění: „Představuju si to tak, že karavany budou vyjíždět z nějakých míst
  mimo kostru světa (jako byly v minulosti třeba Řezno, Norimberk, Salzburk, Vídeň, Prešpurk,
  jantarová stezka apod.), projedou některým z průsmyků a budou se zastavovat v každé vsi na
  trase“; na shrnutí – karavana vjede do světa průsmykem, napříč světem jede po stezkách
  k jinému průsmyku a ven a zastaví v každé vsi na trase: „Ano“).
- **Bez jmen** (Martin 4. 12. 2026: „Nebudeme to pojmenovávat. Zbytečně by nám to zkomplikovalo
  mapu světa. Karavana prostě do světa některým z průsmyků vejde a jiným ho upustí“).
- **Brány jsou hraniční průsmyky** – svět je zatím ohraničený ([kostra světa](world-skeleton.md) –
  Hranice světa; Martin 4. 12. 2026: „Zatím a“) a průsmyk na hranici je všude, kde stezka kostry
  hranici přechází, ≈ 30 míst (Martin 4. 12. 2026: „ale prémiová krajina průsmyk je přesně
  o tomhle. Proto byla navržena“; na návrh „průsmyk na hranici všude, kde stezka kostry hranici
  přechází (≈ 30 míst při hranici 100 map od středu); ≈ 100 karavan ročně vjede náhodným
  průsmykem a vyjede jiným“: „Ano“).
- **≈ 100 karavan ročně** (`CARAVANS.perYear`), každá v náhodný den vjede náhodným hraničním
  průsmykem a vyjede jiným; los ze seedu světa a roku (návrh Clauda). Jede nejlevnější cestou po
  stezkách uvnitř hranice – za hranicí ne (návrh Clauda).
- **Objížďka hraničního průsmyku** (návrh Clauda): karavana, které je mýto
  hraničního průsmyku drahé, se vrátí a vjede (vyjede) sousedním hraničním průsmykem; cesta za
  hranicí podél ní se počítá jako vyšlapaná cesta, mapa bez vsi (≈ 5,2 dne – Tempo výprav). Mýto
  tam smí být nejvýš cena téhle cesty.
- **Vjezd jen obydleným průsmykem** (Martin 11. 12. 2026: „Počítej jen průsmyky, ve kterých stojí
  nějaké sídlo, jinak by to opravdu znamenalo, že ostatní průsmyky jsou zdarma. Na druhou stranu,
  průsmyk musí někdo udržovat. Průsmyk, kde nežijí lidé, je zarostlý a cesta neudržovaná.“ a „Hráč
  neví, že na hranici nikdo nesídlí. Ať kupci normálně jezdí, to pravidlo o neprůchodných průsmycích
  začne platit až když se objeví nějaké sídlo na průsmyku, přičemž mapu lze opustit i
  ‚neprůchodným‘ průsmykem.“): dokud na žádné bráně nestojí sídlo, kupci vjíždějí a vyjíždějí
  všemi branami jako dosud. Jakmile na některé bráně sídlo stojí, karavany do světa **vjíždějí
  jen branami se sídlem**; **vyjet** smějí kteroukoli branou, i zarostlou. Objížďka drahého mýta
  tak dovnitř vede jen přes bránu se sídlem, ven kudykoli. Zanikne-li poslední sídlo na bráně,
  platí zase všechny brány (návrh Clauda – plyne z pravidla).
- **Kupci ve vsi jen z karavan** (návrh Clauda – plyne z „budou se zastavovat v každé vsi na
  trase“): dnešní kupci 4× ročně v každé vsi u stezky (Rozhodnutí plánu 4, bod 5) skončí; ves
  dostane kupce, kdykoli jí projede karavana – tržní den, měšec bez dna, zboží a nákupy jako
  dnes. **Dopad:** vsi na hlavních trasách napříč světem uvidí kupce častěji, ves na vedlejší
  stezce (konec stezky, úsek, kudy žádná nejlevnější cesta mezi průsmyky nevede) skoro nikdy –
  med, vosk, kožešiny, zlato, víno, otroky ani objednanou zbroj tam s kupci neprodá a nekoupí.
  Nic se nevyrovnává (bylo by to pravidlo navíc); kolik karavan kudy jede, změří plán
  ([2026-12-04-bridges-toll-caravans.md](../superpowers/plans/2026-12-04-bridges-toll-caravans.md),
  Úloha 2c).
- **Mýto v hodnotě mapy** se počítá z toku karavan přes mapu – kolik jich projede a jak dlouhou
  objížďku by každá měla ([prémiové krajiny](premium-landscapes.md) – Kalibrace, Dálkové karavany).
- **Panel karavany** (Martin 6. 12. 2026: „Nejde mi kliknot na karavanu“; k návrhu „Panel
  karavany ukáže, kdo to je, lidi, vozy, zvířata, co vezou a kam jdou. U výpravy tvé vsi bude
  navíc tlačítko Domů.“ – „Ano“): klik na vůz, zvíře nebo člověka karavany – kupců, cesty mezi
  vsemi i výpravy vlastní vsi – vybere celou karavanu (kroužky pod lidmi) a panel ukáže, kdo to je
  (cizí kupci, výprava tvé vsi, lidé jiné vsi a jméno té vsi), kolik je lidí, vozů a zvířat, co
  vezou a kam jdou (ves s nejbližší zastávkou – ve vsi se zastávkou ta ves –, cíl výpravy, domů,
  ven ze světa). Měšec kupců panel neukazuje. **Cizí karavana je jen přehled bez tlačítek**
  (Martin 6. 12. 2026: „Proč by u cizí karavany bylo tlačítko útok, když jí nemůžu udílet
  rozkazy?“) – útok na karavanu se dá z panelu vlastní skupiny (plán skupin, Úloha B14). Náklad
  kupců stav zatím nenese – v panelu přibude s úlohami 2b/3b plánu
  [kupecké ekonomiky](../superpowers/plans/2026-12-06-merchant-economy.md). U cizí cesty tam
  registr cest cíl nenese – panel ukáže jen, odkud jdou (návrh Clauda). Tlačítko **Domů** u výpravy
  vlastní vsi, která jde ven, zatím není – [obchod](trade.md), Jak je postavené – Návrat výpravy.

### Rozhodnutí plánu mostů, mýta a karavan (návrh Clauda, 5. 12. 2026 – ve hře)

Stav: **ve hře** (větev `feat/boats`); plán
[2026-12-04-bridges-toll-caravans.md](../superpowers/plans/2026-12-04-bridges-toll-caravans.md),
kód v [village-trade.md](../code/village-trade.md), [world.md](../code/world.md). Co řekl Martin, je
výš s datem; níž jsou jen doplňky, které plán potřeboval.

1. **Karavana jede dálkově z brány do brány** – ≈ 100 karavan ročně (`CARAVANS.perYear`), každá
   vjede vylosovanou branou a vyjede jinou, nejlevnější cestou po stezkách uvnitř hranice
   (cena = dny × cena dne + známá mýta). Odjezdy jen mezi branami, mezi kterými vede cesta uvnitř
   (část bran leží v odříznutých kapsách). Změřeno: cesta brána–brána medián ≈ 250 dní.
2. **Čas na mapě** podle druhu cesty jako lidé a vozy ve vsi (Martin 4. 12. 2026: „Karavana se nijak
   neliší od lidí a vozů ve vsi“); prázdná mapa 1 den; bez vylepšení přesně dnešní celé dny.
3. **Cena dne** karavany = 8 lidí a 8 zvířat ≈ 7,9 kg obilí ≈ 0,088 mince; mýto je celé číslo
   mincí bez horní meze, výchozí 0 (hráč nastaví v panelu stezky).
4. **Volba trasy a mýto:** nejlevnější cesta; na mapě s mýtem karavana zaplatí, když mýto plus zbytek
   cesty nepřekročí nejlepší objížďku, jinak se otočí; obojí si kupci pamatují (Martin 4. 12.:
   „Ano“). Karavana zaplatí mýto i uprostřed spojení – když už k mapě dojela, je cesta zpět dražší.
   Mince z mýta vznikají (měšec bez dna) – vysoké mýto zvedne cenovou hladinu trhu vsi. Od 7. 12. 2026 platí
   karavana mýto z měšce a bez mincí v ruce se otočí (Rozhodnutí plánu kupecké ekonomiky, bod 7) a cesty porovnává
   i se ziskem vsí na nich (Mýto a cesty karavan – Zisk karavany).
5. **U zatopeného brodu** (řeka i potok) počká do opadnutí vody, nebo objede, co je levnější; při
   shodě počká. Povodeň pozná až u brodu.
6. **Jídlo:** na každém trhu u cesty chce obilí a seno na dny do další vsi s trhem – ves u stezky
   prodá víc obilí; co nekoupí, má z domova a hlady nezemře. Od 6. 12. 2026 jídlo do druhé další
   vsi, nejvýš na 30 dní, v pořadí šlechty (Karavana jí – Jídlo na cestu výš).
   **Seno je zboží trhu** (Martin 5. 12. 2026 na otázku, zda nechat seno mimo trh: „No ale pokud karavana zůstává stát v nějakém sídle, tak si chce nakoupit seno pro zvířata. Stejně tak, když je o nějakého sídla shromaždiště vojenské výpravy, tak všechna zvířata konzumují místní seno“): kupec karavany koupí seno pro zvířata karavany na každý den,
   kdy karavana ve vsi stojí (tržní den i prodloužený pobyt na rušném trhu); na cestě se zvířata
   pasou. Podrobnosti návrh Clauda: denní dávka zvířete jako doma ([koně](horses.md) – 6 kg);
   ves prodá jen seno nad zimní potřebu svých stád; cenu má seno na trhu jako ostatní zboží
   (výchozí hodnota z hodnoty sena v obchodě se sousedy) a kupit ho smí i výpravy jiných vsí.
   Tvar ve hře (návrh Clauda, 5. 12. 2026): obchod se sousedy hodnotu sena neměl – výchozí cena je
   hodnota sena mezi vsemi, kterou už mají splátky půjčky, **0,25 kg obilí za kg** (360 kg za minci).
   Na den stání chce karavana 8 × 6 = 48 kg sena (≈ 0,13 mince); co nekoupí, zůstane jí na seznamu
   na další den pobytu. Nákup pod minci se ruší jako u ostatního zboží, takže seno samo za den
   nekoupí – jen spolu s jiným nákupem od téže vsi (den příjezdu obilí na cestu, med, víno…).
   Roční výprava správce seno na cizí trh neveze (shánějí ho tam jen kupci karavan); hráč smí.
7. ~~**Kdo vybírá mýto:** nejstarší živá ves majitele sídla na mapě (Martin 4. 12.: „Ano“); mapa bez
   živé vsi je zdarma.~~ Od 5. 12. 2026 ves hlídky (patrols.md – Rozhodnutí plánu 6).
8. **Povodeň prázdné mapy** z odvozeného seedu světa; brod je zavřený i ve vsi v ochraně prvních
   5 let (voda je, škody ne), most v ochraně povodeň nestrhne.
9. **Kupci jen z karavan:** od převodu dostane ves kupce jen ze schránky; jízdní řád 4× ročně platí
   jen pro dny před převodem. Ves na vedlejší stezce (kudy žádná nejlevnější cesta mezi branami
   nevede) kupce skoro neuvidí; nic se nevyrovnává. Změřeno: ves na hlavní stezce 14–16 příjezdů
   za rok (dřív 4).
10. ~~**Hranice je kruh** `x² + y² ≤ 100²` kolem políčka 0,0~~ **Hranice vede po horách** – od 9. 12. 2026 kotlina 85–115 map kolem políčka 0,0 ([kostra světa](world-skeleton.md) – Hranice po
    horách; ≈ 31 000 map, ≈ 20–30 bran); brána, která
    by padla na brod, se posune dovnitř na políčko bez řeky; spojení, které hranici přejde jen
    ohybem, bránu nemá (od 9. 12. 2026 se ruší – world-skeleton.md, Otevřené otázky 4). Na bráně smí sídlo s průsmykem bez meze objížďky, **jinde průsmyk nestojí**
    (Martin 4. 12. 2026: „No ale průsmyky mají být jenom na hranici“) – hned první svobodní u hranice
    ho dostanou, protože se umisťují **co nejdál od ostatních** (Martin 4. 12. 2026: „Každý nový
    svobodný hráč se umístí co nejdál od ostatních“; [nováčci](newcomers.md)).
11. **Za hranicí nikdo nedojde** – pochod, výjezd, výprava, zásilka, odchod syna ani stěhování
    („Tam nedojde.“); karavana za hranicí jen ke sousední bráně (objížďka brány, Martin 4. 12.:
    „Ano“ na doporučení).
12. **Obchod v hodnotě mapy z toku karavan:** průsmyky a brody na hlavních trasách dostanou méně
    assetů, na vedlejších víc; cíl hodnoty mapy 24 700 kg (dřív 25 700); uložená vývojová sídla
    beze změny ([prémiové krajiny](premium-landscapes.md) – Změřeno).
13. **Převod kupců:** svět karavan si pamatuje den prvního kroku; ves se zastávkami přechází na
    kupce ze schránky dnem `max(poslední den + 1, první krok)`.

## Co se ověří

- Vlkov 10 let bez smyšlených sousedů (bez obchodu, sňatky ve vsi): přežije a roste? Když ne, ozvat se Martinovi.
  **Ověřeno 23. 11. 2026** (sonda se sňatky bez příbuzenství – [příbuzenství](kinship.md), 30 let od 12. 5. 904):
  přežije a roste – 21 lidí (rod 8) → 35 lidí (rod 11) v roce 934, s okolím 38 (rod 11), nikdo nezemřel hladem.
  Nástroje a keramika bez nákupu dojdou (víc práce na poli, hlad nehrozí).
  **Přepočet Vlkova po plánu 1 – 23. 11. 2026** (10 let od 12. 5. 904, sonda D118, plán 1 proti stavu před ním):
  podmínky splněny – 21 lidí a rod 8 → 22 lidí a rod 10, hladem nikdo, error, nan a codecFail 0; stav před plánem 1:
  25 lidí, rod 9. Obilí 1. 8. 914: 28 t proti 38 t. Nástroje a keramika klesnou na 0 a sklizně 907–912 jsou nižší
  (911: 6,2 t proti 11,0 t).
- Dvě vsi a kupec: výprava, trh, cena, mince – v součtu nic nevznikne ani nezmizí, kromě mincí od kupců.
  **Ověřeno 23. 11. 2026** bez kupců a mincí – `market-two-villages.test.ts` (výprava prodá obilí a koupí krávu): v součtu nic nevznikne ani nezmizí, co výprava prodala, hostitel koupil, a co koupila, hostitel prodal; cena i zpráva přijdou domů.
- Dvě vsi tři roky po dnech (plán 3): ves R s kovářem, hrnčířem a tesařem a ves S bez řemeslníků, pošta mezi nimi po každém dni. **Ověřeno 24. 11. 2026** – `market-neighbours-years.test.ts` (pomalý). Přípravky: R má 20 t obilí navíc, 6 t uhlí (kovář zlaté vsi bez milíře nekuje) a nástroje 400 kg nad potřebu; S má 20 t obilí navíc a nástrojů o 15 kg méně, než potřebuje, **keramiku ani dřevěné nářadí navíc nemá** (dřívější přípravek 2 000 kg keramiky a nářadí pro S je pryč – závěrečná kontrola). Výsledek: vybavení S nástroji 6,0 kg na začátku, **22,2 kg na konci** a 2,5 kg v kontrolním běhu bez okolí; S koupila 29,2 kg nástrojů a 83,3 kg keramiky za obilí (20 výprav vesničanů – keramika zabere místo, nástroje jedou další cestou, až se lidé vrátí); lidé R + S + na cestě = začátek + porody − úmrtí − odchod ze světa po každých 90 dnech (13 + 13 lidí, 1 porod, 1 úmrtí), nikdo hladem, žádné `NaN`, id odešlých nejsou zároveň ve vsi, každá výprava s výsledkem. **Kapacita polí `laborHa` S 30,61 ha = kontrola 30,61 ha** (rozdíl ~1e-6): pole drží páry volů, ne nástroje. Od mokřadů v krajině (29. 11. 2026) zlatá ves v těch třech letech dál zakládá pole a cesty a S je kvůli sousedovi (podkování u kováře Rovné, výpravy na trh) staví v jiném pořadí – S 34,37 ha, kontrola 34,79 ha, rozdíl dělají jiné díly v plánu (víc drnu), ne nástroje. Test proto porovná výhled téže vsi S s jejími nástroji a s nástroji kontroly (plán, díly i pěšiny tytéž – S nesmí klesnout). Dřívější rozdíl −4 % (s přípravkem) a −13,6 % (bez něj) byl chybou výhledu správce – orba z plánu sezóny při pokrytí nástroji ze dne plánu dělila kapacitu spřežení při dnešním pokrytí, takže lepší nástroje kapacitu polí snižovaly (opraveno 24. 11. 2026, závěrečná kontrola). Sňatky se sousedy a další manželky se za tři roky ve zlatých vsích nestaly (nikdo svobodný bez protějšku), chovají je jednotkové testy.
- Dvě vsi a cizí kupci tři roky po dnech (plán 4, návrh Clauda): ves T na kupecké stezce a ves S bez stezky, pošta mezi nimi po každém dni. **Ověřeno 26. 11. 2026** – `market-merchants-years.test.ts` (pomalý). Přípravky: T na políčku světa se stezkou (jedna zastávka kupců z `trailStops`) má 20 t obilí, 150 kg medu, 30 kg vosku a 80 kožešin navíc a objednaný meč; S má 20 t obilí, 500 kg medu, 120 kg vosku, 250 kožešin a 240 mincí navíc a T v okolí. S pošle 10 výprav (na první tři dny kupců každého herního roku) se 40 kg medu, 10 kg vosku, 20 kožešinami a nejvýš 150 mincemi, na seznamu meč. Test po každém dni tvrdí: součet mincí světa (`coinsOfWorld`) se mění jen příjezdem kupce (+ 60) a jeho odjezdem (− měšec při odjezdu); mezi vsemi a výpravami se zboží jen přesouvá, kupcům odchází jen med, vosk a kožešiny a přichází od nich jen zbroj; mince od kupců odpovídají hodnotě zboží v cenách dne a hladině (rozdíl < 1 mince na dvojici a den); co výprava vezla, prodala, nebo přiveze zpět; meč T koupí v první den kupců, kdy na něj má, za cenu dne s hladinou a objednávka pak zmizí; hladina ≥ 1, ceny nad dnem, žádné `NaN`, záporná zásoba ani smrt hladem; dopočet obou vsí po 90 dnech (S i ve dny výprav) dá týž stav. Výsledek: 13 příjezdů kupců; **T koupila meč 6. 6. 523** (druhý den kupců) za 120 mincí a za mince nic jiného, mince T na konci 1., 2. a 3. roku **180, 224 a 235**; výpravy S koupily od kupců **4 meče** (12. 3. a 6. 6. 523 po 120, 14. 1. 525 za 130 a 9. 2. 526 za 131 mincí) a prodaly jim med, vosk a kožešiny za 309 mincí – první čtyři nic, kupci utratili měšec u hostitele, který prodává první; mince světa 240 → 283; největší hladina 1,09; na konci 13 + 13 lidí, nikdo hladem.
- Přepočet Vlkova po plánu 4 (Vlkov stojí na suché mapě – bez výřezu kostry, kupci do něj nechodí). **Ověřeno 26. 11. 2026** (živý stav z databáze `bohemia`, 10 let po dnech od 19. 10. 917, sonda plánů 1–3; návrh Clauda): stav po plánu 4 (`feat/markets-4`, se zastávkami `[]` jako po načtení i bez nich) je **bit po bitu týž** jako před ním (`feat/landscape`) – shodný otisk stavu všech 3 653 dní i konečný stav; chyby, `NaN` ani rozdíl kodeku (30 kontrol) nejsou. Běh s uměle přidanou zastávkou kupců (jedna zastávka se seedem): ves přežije se stejnými lidmi, rodem a obilím (kupcům prodává jen přebytek medu, vosku a kožešin), mince přibývají a cenová hladina trhu roste (malá ves kupcům nemá co prodat – inflace podle Rozhodnutí plánu 4, bod 3):

  | rok (31. 12.) | lidé (rod) | narození | úmrtí (hladem) | obilí 1. 8. | mince s kupci | hladina s kupci |
  | ------------- | ---------- | -------- | -------------- | ----------- | ------------- | --------------- |
  | 917           | 24 (7)     | 0        | 0 (0)          | –           | 60            | 1               |
  | 918           | 24 (7)     | 1        | 1 (0)          | 46 617 kg   | 300           | 1               |
  | 919           | 25 (7)     | 3        | 2 (0)          | 49 132 kg   | 524           | 1,02            |
  | 920           | 26 (8)     | 1        | 0 (0)          | 50 597 kg   | 562           | 1,36            |
  | 921           | 22 (6)     | 0        | 4 (0)          | 53 999 kg   | 617           | 1,60            |
  | 922           | 25 (7)     | 3        | 0 (0)          | 54 341 kg   | 692           | 1,98            |
  | 923           | 26 (8)     | 1        | 0 (0)          | 48 486 kg   | 740           | 2,16            |
  | 924           | 28 (8)     | 2        | 0 (0)          | 48 383 kg   | 809           | 2,50            |
  | 925           | 29 (7)     | 2        | 1 (0)          | 54 406 kg   | 924           | 2,67            |
  | 926           | 31 (8)     | 2        | 0 (0)          | 60 653 kg   | 1 041         | 2,86            |
  | 19. 10. 927   | 33 (8)     | 2        | 0 (0)          | 62 066 kg   | 1 085         | 2,90            |

  Lidé, rod, narození, úmrtí a obilí jsou ve všech třech bězích stejné; bez kupců má Vlkov 0 mincí a hladinu 1. Kupcům Vlkov prodá nejvíc v prvních letech, dokud má zásoby (917–919: 343 kg medu, 104 kg vosku, 332 kožešin), pak jen roční přírůstek (16–21 kg medu, 2 kg vosku a 3–29 kožešin za rok). Hladina proto roste dál: měšec kupců (60 mincí za průjezd) je mnohem větší než hodnota toho, co jim ves prodá, a hladina se ustálí, až budou v rovnováze (bod 3).

- Dvě vsi, otroci a cizí kupci tři roky po dnech (plán 5, návrh Clauda): ves T na kupecké stezce a ves S bez stezky s T v okolí, pošta mezi nimi po každém dni. **Ověřeno 26. 11. 2026** – `market-slaves-years.test.ts` (pomalý). Přípravky: T (jedna zastávka kupců z `trailStops`, 20 t obilí navíc) dostane z tažení (`applyCampaignReturn`) pohana 25 let a pohanku 20 let, jedné vesničance se nastaví křesťanská víra a příznak otroka (pokřtěná otrokyně – prodat ji nejde) a nabídka `slavesForSale: 2`; S (20 t obilí navíc) dostane pohanskou rodinu (muž 30, žena 28 a dítě 4 roky), pohanku 18 a křesťanku 22 let – otroky jsou čtyři pohané, křesťanka je svobodná. S na první den kupců každého herního roku pošle do T výpravu hráče se všemi prodejnými otroky, nejvýš 2 (`give: { slaves }`, seznam prázdný – kontrola výpravy ho přijme). Test po každém dni tvrdí: lidé T + S + na cestě + otroci u kupců = začátek + porody − úmrtí − otroci, se kterými kupci odjeli – kdo zmizel jinak než smrtí, byl v poslední den ve vsi na prodej (`canBeSold`), nikdo nepřibyl jinak než porodem a nikdo není na dvou místech; prodaní otroci (zápisy `market-held` T a výsledky výprav S) = otroci, se kterými kupci odjeli, a ti, které ještě drží; pokřtěná otrokyně T a křesťanka S ze světa nezmizí; děti narozené za běhu nejsou otroci; `spouseId` v T i S jsou vzájemné (kromě vedlejších manželek mužů rodu); nabídka T klesá o prodané a při nule ze stavu zmizí; mince světa se mění jen příjezdem a odjezdem kupců jako v plánu 4; žádné `NaN`, záporná zásoba ani smrt hladem; dopočet obou vsí po 90 dnech dá týž stav. Výsledek: 13 příjezdů kupců; **T prodala kupcům oba otroky** – 13. 8. a 15. 11. 523, každého za 24 mincí (týž den i med, vosk a kožešiny), nabídka pak zmizela; v prvních dvou dnech kupců (12. 3. a 6. 6. 523) dali kupci celý měšec za med, vosk a kožešiny T – hostitel prodává první a tato zboží kupují před otroky –, první výprava S proto neprodala nic a oba otroci se vrátili domů s původními id; **výpravy S prodaly 4 otroky** – 1. 2. 524 dva za 52 mincí, 14. 1. 525 jednoho za 33 (druhý se vrátil) a 9. 2. 526 jednoho za 40 (cena roste s hladinou); mince T a S 31. 12. 523, 524 a 525 **207 a 0, 226 a 52, 261 a 85**, na konci běhu (23. 2. 526) 261 a 125, mince světa 0 → 386. S kupci odjelo 6 otroků – tolik, kolik se prodalo; ve vsích zbyla jen pokřtěná otrokyně T, S otroky nemá. 4 porody, 1 úmrtí, nikdo hladem ani jinak ze světa; na konci 13 + 17 lidí.
- Přepočet Vlkova po plánu 5 (Vlkov bez války otroky nemá). **Ověřeno 26. 11. 2026** (živý stav z databáze `bohemia` – jen čtení, 10 let po dnech od 7. 1. 919, sonda plánů 1–4; návrh Clauda): stav po plánu 5 (`feat/markets-5-9`) je **bit po bitu týž** jako na `feat/landscape` – shodný otisk celého stavu všech 3 653 dní i konečný stav; chyby, `NaN` ani rozdíl kodeku (30 kontrol) nejsou a otrok ve vsi není žádný (6 křesťanů, rod pokřtěný). Druhý běh s uměle přidanou zastávkou kupců (jedna zastávka se seedem jako v plánu 4) a třemi odvedenými pohany (`applyCampaignReturn` – muž 25, žena 22 a muž 30 let, všichni otroci) s nabídkou `slavesForSale: 3`: ves přežije, nikdo hladem, otroci se nepokřtili a **prodali se kupcům v roce 921** – 18. 4. jeden a 5. 8. dva, po 24 mincích; nabídka pak ze stavu zmizela. V letech 919–920 kupci utratili celý měšec za med, vosk a kožešiny, které kupují dřív (pořadí `TRADE_GOODS` – Rozhodnutí plánu 5, bod 7), i 18. 4. 921 koupili napřed 7 kg vosku. Mince 240 → 1 384, hladina nejvýš 2,42.

  | rok (31. 12.) | lidé (rod) | narození | úmrtí (hladem) | s otroky: lidé (rod) | narození | úmrtí (hladem) | otroci ve vsi (prodaní) | mince | hladina |
  | ------------- | ---------- | -------- | -------------- | -------------------- | -------- | -------------- | ----------------------- | ----- | ------- |
  | 919           | 25 (7)     | 3        | 2 (0)          | 28 (8)               | 3        | 2 (0)          | 3 (0)                   | 240   | 1       |
  | 920           | 26 (8)     | 1        | 0 (0)          | 31 (8)               | 3        | 0 (0)          | 3 (0)                   | 473   | 1       |
  | 921           | 22 (6)     | 0        | 4 (0)          | 24 (6)               | 0        | 4 (0)          | 0 (3)                   | 641   | 1,06    |
  | 922           | 25 (7)     | 3        | 0 (0)          | 26 (7)               | 2        | 0 (0)          | 0                       | 685   | 1,28    |
  | 923           | 26 (8)     | 1        | 0 (0)          | 29 (9)               | 3        | 0 (0)          | 0                       | 722   | 1,57    |
  | 924           | 28 (8)     | 2        | 0 (0)          | 30 (10)              | 1        | 0 (0)          | 0                       | 783   | 1,84    |
  | 925           | 29 (7)     | 2        | 1 (0)          | 30 (11)              | 2        | 2 (0)          | 0                       | 894   | 2,16    |
  | 926           | 31 (8)     | 2        | 0 (0)          | 30 (11)              | 1        | 1 (0)          | 0                       | 1 010 | 2,32    |
  | 927           | 31 (8)     | 2        | 2 (0)          | 32 (13)              | 4        | 2 (0)          | 0                       | 1 170 | 2,36    |
  | 928           | 31 (9)     | 1        | 1 (0)          | 32 (13)              | 1        | 1 (0)          | 0                       | 1 384 | 2,22    |
  | 7. 1. 929     | 31 (9)     | 0        | 0 (0)          | 32 (13)              | 0        | 0 (0)          | 0                       | 1 384 | 2,22    |

  První čtyři sloupce jsou základ (`feat/landscape`) i větev – oba běhy jsou shodné, bez kupců má Vlkov 0 mincí a hladinu 1. S otroky má ves do jejich prodeje víc lidí (tři otroci, v roce 920 i dva porody navíc); potom se běhy liší jen jiným průběhem náhody vsi (sňatky, porody, rod), hlad nikde.

- Tři vsi na stezce se světem dálkových karavan dva roky po dnech (plán mostů, mýta a karavan 2026-12-04 – Úloha 21, návrh Clauda): svět 1, ves T na brodu řeky kostry (políčko 54,−13, tok 19,1 karavany za rok) s mýtem 3 mince a od 25. 2. 524 s mostem přes brod, ves S na témže spojení stezky (52,−13) bez mýta a ves V na vedlejší stezce (67,−13, tok 0). Všechny tři jsou zlatá ves (13 lidí) s 20 t obilí navíc a kupci jen ze světa karavan v paměti; pošta po každém dni (svět karavan zapíše den dřív než vsi). Seed počasí mapy T (ves i karavany) má povodeň 14.–16. 3. 523 a 11.–13. 3. 524 – vynucená voda v prvním roce bez mostu a ve druhém s mostem. **Ověřeno 5. 12. 2026** – `caravans-years.test.ts` (pomalý). Test po každém dni tvrdí: mince každé vsi se mění jen tržním dnem s kupci a v T mýtem, mince světa (`coinsOfWorld`) o totéž; kupci mince nedrží; mýto vybírá jen T, vždy celé a jen od karavany, která právě vjíždí na její mapu; v povodeň bez mostu na mapu T nevjede nikdo; žádné `NaN`, záporná zásoba ani smrt hladem. Na konci: zaplatila každá karavana, které by otočení a objížďka stály aspoň mýto, otočila se každá s levnější objížďkou; mýto roku T = 3 × zaplacené; krok světa karavan po dnech = tři kroky (kroky tam, kde přibude most) – tytéž zápisy, karavany a paměť mýt; dopočet T a S po 90 dnech = po dnech. Kontrolní běhy jen světa karavan: bez mostu, bez povodně a bez mýta. Výsledek:
  - **Mýto:** T vybrala **96 mincí od 32 karavan** – 36 mincí od 12 karavan v roce 523 (od 25. 2.), 51 od 17 v roce 524 a 9 od 3 do 23. 2. 525. Platícím karavanám by otočení a objížďka stály 4,8–9,8 mince, **dvě se otočily** (8. a 25. 5. 523) s objížďkou za 0,6 mince. Bez mýta jede mapou T 45 karavan, s mýtem 32 – 13 ji objelo, 2 otočením a ostatní rovnou od vjezdu podle paměti kupců.
  - **S na témže spojení** měla 34 kupců (bez mýta v T 45) – objížďka mýta T vede mimo celé spojení, takže mýto souseda vzalo kupce i S. **V na vedlejší stezce** neměla žádného kupce s mýtem ani bez něj (tok 0 – objížďky T vedou jinudy).
  - **Povodeň a most:** karavana, která 15. 3. 523 přijela k brodu T v den vody, počkala 2 dny a 17. 3. zaplatila mýto; 11. 3. 524 přejela karavana v den vody po mostě (bez mostu by čekala 3 dny, do 14. 3.). Jiné zpoždění u brodu T není – tři dny vody v roce zasáhnou z ≈ 16 karavan ročně jen málokterou.
  - **Obilí karavanám:** T prodala 2,2 t (523 od 25. 2.), 3,8 t (524) a 0,3 t (525 do 23. 2.), S 4,3 t, 5,2 t a 1,0 t, V nic. Mince na konci T 205 (z toho 96 mýto), S 157, V 0, svět 362; lidé 12 + 13 + 13, jedno úmrtí (ne hladem), obilí 29, 26 a 35 t.
  - **Zjištěno – rozhodnuto:** karavana volí trasu jen při vjezdu do světa (a po otočení či objížďce brodu), co se kupci mezitím o mýtu dozvědí, pozná na cestě až na mapě s mýtem. Obě otočené karavany vyjely 13. 2. a 2. 3. 523, před prvním zaplacením (17. 3.), a otočily se 52 a 69 dní po něm. „Další karavany už se rozhodují v uzlu“ (plán mostů – Oznámit, bod 1) tak platí pro karavany, které vyjedou později. Návrh Clauda: nechat – jde o jednotky karavan po zavedení nebo zvýšení mýta; volba trasy v každém uzlu by byla nové pravidlo. **Martin 11. 12. 2026: „ano“** – zůstává tak.

## Navazuje

- [Víno](wine.md) – nové zboží v litrech (kupec veze a shání 180 l, ves shání jen víno na přijímání za celé mince podle tržní ceny).
- [Sousední vsi](neighbours.md) – kdo je soused, sňatky, řemeslníci na zakázku.
- [Zlato a klenoty](gold.md) – rýžování, šperkař, mincovna od roku 950.
- [Pohromy](disasters.md) – Nákazy: karavana mor roznáší a o moru ve vsi ví z doslechu (tržní den tam nedělá, mýto platí dál); zavřená ves nemá kupce ani cizí výpravy; zpráva o moru jde poštou mezi vsemi do 3 map (ve hře od 5. 12. 2026).
- [Válka](war.md) – zajatci, užití zbroje (později).

## Nechává se na stavitele

Model ceny (o kolik se posune, meze), oběh mincí mezi vsemi, kterými se dopočítávají zvlášť (schránka vsi), plán cest
kupců, rozhraní (přehled vsí, panel výpravy, trh), převod stavu, pořadí úloh.

**Splněno:** plán 4 splnil vše výše (Co se ověří – dvě vsi a kupci, přepočet Vlkova); zbývá jen otevřené jmenované v Rozhodnutích plánu 4. Plán 5 splnil otroky (Co se ověří – dvě vsi, otroci a kupci, přepočet Vlkova); Plán 6 splnil zlato (Co se ověří v [gold.md](gold.md) – dvě vsi, zlato a kupci, přepočet Vlkova; Rozhodnutí plánu 6).
