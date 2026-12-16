# Skupiny lidí na mapě – jedna skupina, stejné rozkazy

Stav: **schvalování po bodech** – Martin 6. 12. 2026 body 1–12c (tabulka Rozhodnutí Martina); shromažďování po pyramidě (12c) doplněno 7. 12. 2026 (12h, 12i); body 13 a 14 návrh Clauda.

## Proč

Martin 6. 12. 2026 u panelu vojvody na cestě: „Dalším tláčítkem u každého člověka by měl být
útok“ a k otázce, na koho smí útočit „družina“ na rozdíl od vojska: „Absolutně nevidím rozdíl mezi
"družinou", "vojskem" a "tlupou vesničanů, které jsem právě sebral z pole"“.

Dnes jsou to dva oddělené stroje se svými pravidly, tabulkami a workery:

- **Výprava** ([výjezd vojvody](lord-control.md), [výpravy](expeditions.md)) – kdokoli od 12 let,
  výběr ve scéně a rozkazy pravým tlačítkem jako jednotky v 0 A.D. (Jdi, Přes okraj, Domů, Osedlat,
  Sesednout, Stráž, útok na zvíře při lovu); jí doma, bez mrazu, po 3 dnech bez rozkazu jde domů;
  **sama nikdy neútočí** a válku nezačne. Uvnitř žijí hlídka ([hlídky](patrols.md)) a lov.
- **Tažení** ([válka](war.md)) – muži rodu od 16 a vesničané muži 16–44 (dobrovolníci a nucení,
  jen počty), textový panel Vojsko a mapa tažení; velitel a zástupce, hráč živě řídí jen svého
  muže, ostatní jdou podle rozkazu skupiny (držet se velitele, útočit na vše, držet místo); veze
  obilí 1 kg na muže a den, mrzne, dezertuje, bez hráče přebírá zástupce nebo NPC velitel; útočí
  jen na ves nebo cizí hlídku, bere kořist a zajatce, vysláním začne válku.

Společné už je: pohyb po mapě (`movement.ts`, `march*.ts`, cesta jako zkratka, přechod okrajem),
dohled a znalost rodu, síla a boj muž po muži (`strength.ts`, `battle.ts`), odchod a návrat ve vsi
(`PersonAway`).

## Návrh – jedna skupina

**Skupina** = kdokoli, koho hráč vybere ve scéně (nebo v panelu) a pošle ze vsi – s vojvodou,
bez něj, vesničané z pole. Všechny skupiny mají stejné rozkazy a pravidla; „vojsko“ je jen
skupina, které hráč dá Útok. Stavět se bude na dnešní výpravě (ovládání ve scéně), tažení se do
ní převede.

Rozkazy (každý člověk i celý výběr): **Jdi** (i přes okraj), **Domů**, **Stráž** (rozcestník –
na cestě závora a mýto, jinde držet místo), **Útok** (klik na cíl), **Osedlat / Sesednout**.

## Rozhodnutí Martina

| Bod | Rozhodnutí                                                                                                                                                                                                                                                                                                                                                                                      | Kdo a kdy                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tažení jako samostatná věc zaniká – útok na ves je rozkaz Útok pro skupinu vedenou ve scéně; panel Vojsko a mapa tažení zmizí (mění rozhodnutí z 2. 11. 2026)                                                                                                                                                                                                                                   | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 2   | Pravým tlačítkem na cíl skupina zaútočí na divoké zvíře (lov) nebo na lidi rodu, se kterým je ve válce; tlačítkem Útok v panelu na cokoli živého                                                                                                                                                                                                                                                | Martin 6. 12. 2026: „Kliknutím druhého tlačítka kurzoru může skupina zaútočit na divoké zvíře (lov) nebo na lidi, s nimiž je rod ve válce. Pomocí tlačítka na panelu bude moci zaútočit na cokoli živého“                                                                                                                                                                     |
| 3   | Do skupiny smí kdokoli od 12 let jako na výpravu; síla v boji podle člověka jako u obránců (muž rodu s lukem 1, vesničan 16–44 · 0,4, ostatní · 0,1); nábor dobrovolníků a nucených z tažení odpadá – hráč bere, koho vybere                                                                                                                                                                    | Martin 6. 12. 2026: „ano“                                                                                                                                                                                                                                                                                                                                                     |
| 4   | Lidé si s sebou berou jídlo na 30 dní cesty, pak přijde dezerce z hladu; vozy s jídlem dobu na cestě prodlouží; jídlo jde získat i rabováním okolních vsí                                                                                                                                                                                                                                       | Martin 6. 12. 2026: „Ať sebou lidé mají jídlo na 30 dní cesty. Pak až příjdou dezerce z hladu. Skupina sebou také může mít vozy s jídlem čímže se doba strávená na cestě dá prodloužit. Jídlo jde samozřejmě získat také rabováním v okolních vesnicích“ (návrh „jí doma“ zamítnut: „Ne...“)                                                                                  |
| 5   | Zima lidem ve skupině venku neškodí (mráz vojska odpadá), sníh skupinu zpomalí jako dnes výpravu                                                                                                                                                                                                                                                                                                | Martin 6. 12. 2026: „ano, ať neškodí, ale sníha ať zpomalí“                                                                                                                                                                                                                                                                                                                   |
| 6   | Po dojití stojí, bez rozkazu jde po 3 dnech domů; útočící skupina bojuje, dokud má s kým, pak 3 dny a domů, při těžkých ztrátách ustoupí domů hned (bod zlomu); zástupce a rozpad odpadnou; kdo má zůstat na místě, dostane Stráž                                                                                                                                                               | Martin 6. 12. 2026: „Ano... pokud budu chtít ponechat skupinu na místě, dám jí prostě hlídání“                                                                                                                                                                                                                                                                                |
| 7   | Hráč řídí každého člověka jako jednotku v 0 A.D.; padne-li vojvoda, řídí dál ty, kdo zbyli; obránce řídí své lidi v boji stejně jako útočník                                                                                                                                                                                                                                                    | Martin 6. 12. 2026: „Ok“; Martin 7. 12. 2026: „Obránce by měl řídit svoje lidi v boji stejně jako útočník a stejně jako je tomu v klasických realtimových strategiích, třeba v 0AD.“                                                                                                                                                                                          |
| 8   | Válka začne až prvním útokem na lidi nebo hlídku cizího rodu (přepadení), ne vysláním; skupina smí i na mapu rodu, se kterým je válka                                                                                                                                                                                                                                                           | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 9   | Ves reaguje (posel, útěk, obrana podle postoje) na cizí skupinu, která na ni zaútočí, a za války na každou skupinu nepřítele v dohledu; návštěva v míru se neohlašuje                                                                                                                                                                                                                           | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 10  | Kořist jako dnes tažení (jídlo, dobytek, lidé – Pobít / Odvést / Nechat, šlechtici na výkupné); jídlo na 30 dní podle spotřeby vsi (dospělý ≈ 0,5 kg obilí denně ≈ 15 kg); nosnost 25 kg na člověka pro jídlo i kořist, vozy navíc; dobytek jde po svých a nosnost nepotřebuje                                                                                                                  | Martin 6. 12. 2026: „Ano. Proto se taky často odháněl jako kořist dobytek - jde po svých a nepotřebuje nosnost“                                                                                                                                                                                                                                                               |
| 11  | Skuteční koně jako ve výpravě (jezdí vojvoda a synové s vycvičeným koněm, Osedlat / Sesednout); jezdec v boji síla × 1,5                                                                                                                                                                                                                                                                        | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 12  | Vazal buď **pošle muže** – přijdou do pánovy vsi a vede je pán jako své lidi, nebo je **vede sám** – je to jeho skupina a řídí ji on.                                                                                                                                                                                                                                                           | Martin 6. 12. 2026: „Tam záleží, jestl ivazal jen pošle muže a nebo je sám vede“                                                                                                                                                                                                                                                                                              |
| 12a | Svolání zůstává ([vazalství](vassalage.md) – Svolání): pán svolá vazala a ten pošle muže, nebo je vede sám; shromaždiště jako zvláštní místo plánu tažení odpadá – skupiny se sejdou, kam je hráč pošle rozkazem Jdi                                                                                                                                                                            | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 12b | Ves smí poslat víc skupin naráz; jedna skupina smí mít lidi z víc vsí rodu – sejdou se, kam je hráč pošle                                                                                                                                                                                                                                                                                       | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 12c | Shromažďování po pyramidě: muže vsi posílá její vojvoda (v Nivě NPC vojvoda Přemysl), ne hráč, který ves spravuje; hráč pošle vojvodovi posla, ať se s vojskem dostaví do některé z hráčových vsí; posel u vojvody → ten pošle posly svým vazalům, a tak se provolá celá pyramida (mění 12a – shromaždiště je ves, kterou hráč určí)                                                            | Martin 6. 12. 2026: „Ještě jsme podle mě nedořešili to shromažďování. Když jsem třeba ve vesnici Niva, tak její muže nemůžu nikam poslat, protože rozhoduje místní vojvoda Přemysl. Měl bych tedy přemyslovi poslat posla, ať se dostaví s vojskem do některé z mých vsí. Když posel dorazí k Přemyslovi, pošle zase on posly svým vazalům a takhle se provolá celá pyramida“ |
| 12d | Dostaví-li se vojvoda (např. NPC Přemysl) s vojskem: pošle-li jen muže, vede je hráč jako své lidi; přijde-li s nimi sám, vede je on jako NPC velitel – plní hráčovy rozkazy pro celou svou skupinu (Jdi, Útok, Stráž, Domů), jednotlivé jeho muže hráč neřídí                                                                                                                                  | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                                                                                                     |
| 12e | Svoláním pán chce nejlépe vyzbrojené a vycvičené muže – typicky vojvodu a jeho rodinu; svolaný vojvoda proto přijde sám s muži svého rodu a vede je (12d)                                                                                                                                                                                                                                       | Martin 6. 12. 2026: „Já budu chtít samozřejmě co nejlépe vyzbrojené a vycvičené muže, což bude typicky vojvoda a jeho rodina.“ (k návrhu, aby svolávající volil „pošli muže“ / „přijď s nimi“)                                                                                                                                                                                |
| 12f | Svolávající má rámcovou představu o síle povolávaných rodů a řekne, kolik vyzbrojených mužů chce; do roku 1350 hlavně jezdce na koních a střelce; každý jezdec k sobě potřebuje aspoň tři pěšáky                                                                                                                                                                                                | Martin 6. 12. 2026: „Většinou to bylo tak, že svolávající měl alespoň rámcovou představu o síle jednotlivých povolávaných rodů, takže si řekl, kolik vyzbrojencý mužů chce. Až do roku 1350 to bude znamenat hlavně jezdce na koních a střelce. Každý jezdec k sobě však potřebuje alespoň tři pěšáky“                                                                        |
| 12g | Tři pěšáci na jezdce jen u svolání (samotný jezdec smí vyjet); hráč, který výzvu uposlechne, smí jet jako samotný jezdec nebo poslat nevycvičené rolníky atd.; NPC se chová korektně a pošle vždy vše, co může                                                                                                                                                                                  | Martin 6. 12. 2026: „Ano, jak říkáš. Navíc hráč, který uposlechne výzvu, může jet jako samotný jezdec nebo se může rozhodnout, že pošle nevycvičené rolníky atd. NPC se bude chovat korektně a pošle vždy vše, co může“                                                                                                                                                       |
| 12h | K 12c: do vsi dorazí posel pána a řekne, kolik mužů chce a kde se mají shromáždit (hráč to uvidí jako upozornění); vojvoda vsi (např. Přemysl) pak vyšle vlastní posly ke svým vazalům s požadavkem na počet mužů a místo shromáždění (svolání po pyramidě – posel je skutečný člověk, bod 27)                                                                                                  | Martin 7. 12. 2026: „Do obce dorazí posel, řekne kolik mužů a kde je požadováno (to se zobrazí jako notifikace). Přemysl pak vyšle vlastní posly ke svým vazalům s požadavkem na počet mužů a místo shromáždění“                                                                                                                                                              |
| 12i | K 12c: kolik mužů chce vojvoda po svých vazalech, rozhodne sám – zhruba ví, kolik jsou schopní dodat, vidí to v přehledu svých vazalů                                                                                                                                                                                                                                                           | Martin 7. 12. 2026: „Tak Přemysl zhrubá ví, kolik můžů jsou jeho vazalové schopní dodat, vidí to v přehledu svých vazalů“                                                                                                                                                                                                                                                     |
| 12j | Pán u vazala vidí jen odhad mužů schopných služby (např. 6–8); chce-li 3, NPC vazal přivede 3; zvolí-li maximum, přivede všechny, kdo můžou – a může se ukázat, že jich je víc (např. 9)                                                                                                                                                                                                        | Martin 8. 12. 2026: „Tak já vidím, že jich má schopných třeba 6 - 8, takže pokud po něm budu chtít 3, přivede tři. Pokud vyberu maximum, tak přivede vše co může - ukáže se třeba, že má 9 bojeschopných mužů“                                                                                                                                                                |
| 12k | Svolaní čekají na rozkazy pána celou dobu služby (ne 3 dny jako skupina bez rozkazu) a pak jdou domů sami; i muži, které vazal jen poslal, se s koncem služby vrátí domů, i když jsou zrovna ve skupině pána                                                                                                                                                                                    | Martin 8. 12. 2026: „Ano“ (návrh Clauda)                                                                                                                                                                                                                                                                                                                                      |
| 12l | Mění 12f a 12g: do roku ≈ 1350 se ve svolání počítají jen jezdci; každý jezdec potřebuje doprovod aspoň 1 muže, v ideálním a zároveň maximálním případě 6, z nich někteří mohou být taky na koních; doprovod se do požadovaného počtu nepočítá (jde navíc)                                                                                                                                      | Martin 8. 12. 2026: „Ano, až někdy do roku 1350 počítejme pouze jezdce. Jezdec k sobě potřebuje alespoň jednoho muže, v ideálním a zároveň maximálním případě jich má 6, přičemž několik z nich může být rovněž na koních“ (na otázku, zda pěšáci jdou navíc)                                                                                                                 |
| 15  | Tlačítko Útok smí i na lidi vlastního rodu (skupinu z jiné vsi rodu)                                                                                                                                                                                                                                                                                                                            | Martin 6. 12. 2026 k otázce plánu 2 („Smí tlačítko Útok i na lidi vlastního rodu?“, doporučení Ne): „Ano. Např. války mezi Přemyslovci byly zcela běžné“                                                                                                                                                                                                                      |
| 16  | Součástí vazalství je slib míru vůči ostatním vazalům téhož pána; při konfliktu dvou jeho vazalů smí pán jednomu z nich vazalství vypovědět a pak ho znovu podrobit (např. válkou), což konflikt ukončí                                                                                                                                                                                         | Martin 6. 12. 2026: „Součástí vazalství je zároveň slib míru vůči ostatním vazalům dotyčného. Pokud tedy dojde ke konfliktu mezi dvěma vazaly nějakého pána, tento pán může vyzalství jednomu z nich vypovědět a následně nějakým způsobem znovu vymoci, což ukončí konflik.“                                                                                                 |
| 17  | Vazal, který napadne jiného vazala téhož pána, tím slib míru porušil; pán dostane upozornění a rozhodne: vypovědět útočníkovi, vypovědět napadenému, nebo nic; NPC pán vypoví vždy útočníkovi                                                                                                                                                                                                   | Martin 6. 12. 2026: „Ano, platí“ (návrh Clauda)                                                                                                                                                                                                                                                                                                                               |
| 18  | Napadený zvenku (z cizího stromu) pošle posly – svým vazalům svolání, svému pánovi žádost o pomoc; NPC přijde vždy, hráč rozhodne sám                                                                                                                                                                                                                                                           | Martin 6. 12. 2026: „Ano“ (návrh Clauda)                                                                                                                                                                                                                                                                                                                                      |
| 19  | Rod uvnitř funguje jako vazalství: vojvodové vsí rodu jsou vůči hlavě rodu jako vazalové a platí pro ně slib míru (body 16–17 – hlava rodu rozhodne, komu vypoví); napadne-li hlava rodu sama svého vojvodu, je to jako výpověď – napadený se se svou vsí a svými vazaly odtrhne jako samostatný rod a mezi nimi je válka (nahrazuje prozatímní „útok na vlastní rod = boj bez války“)          | Martin 6. 12. 2026: „Ano“ (návrh Clauda)                                                                                                                                                                                                                                                                                                                                      |
| 20  | Stráž a vojsko držící místo jsou totéž, liší se jen počtem – jeden rozkaz Stráž: na cestě závora a mýto, za války skupina sama zaútočí na nepřítele, který přijde blíž než 30 m (jako dnešní „držet místo“)                                                                                                                                                                                     | Martin 6. 12. 2026: „Mezi stráží a vojskem držícím místo není žádný rozdíl - jen v počtu“ (k otázce plánu 6)                                                                                                                                                                                                                                                                  |
| 21  | Nemá-li ves obilí na 30 dní pro všechny, dá, co má; vojáci si doplní zásoby z vesnic na cestě, nejpozději ve vsi na shromaždišti                                                                                                                                                                                                                                                                | Martin 6. 12. 2026: „Ať ves dá co má. Vojáci si doplní zásoby z vesnic na cestě, nejpozději z vesnice na shromaždišti“ (k otázce plánu 4)                                                                                                                                                                                                                                     |
| 22  | Zásoby na cestě se doplňují ve vsích vlastního rodu a ve vsích pána a vazalů, se kterými je dohoda – ves dá ze zásoby nad pojistku; z cizích vsí jen rabováním                                                                                                                                                                                                                                  | Martin 6. 12. 2026: „Ano“ (návrh Clauda)                                                                                                                                                                                                                                                                                                                                      |
| 23  | Jídlo s sebou jen na **10 dní** (mění body 4 a 10 – místo 30 dní; ≈ 5 kg obilí na dospělého, z nosnosti 25 kg tak zbude ≈ 20 kg na kořist) – stačí na projití dvou map se vsemi                                                                                                                                                                                                                 | Martin 6. 12. 2026: „Čili mě teď napadá, sniž ten limit na 10 dní. To stačí na projití dvou map s vesnicemi“                                                                                                                                                                                                                                                                  |
| 24  | Skupina smí přepadnout karavanu kupců na stezce a vzít jí zboží (karavana pak musí mít na mapě skutečné lidi – v boji se brání)                                                                                                                                                                                                                                                                 | Martin 6. 12. 2026: „Ano smí“ (k otázce plánu 3, doporučení bylo odložit)                                                                                                                                                                                                                                                                                                     |
| 25  | Síla jezdce v boji jako dnes – podle jízdy na koni a výcviku koně, nejvýš × 1,5 (dobrý jezdec na vycvičeném koni), ne pevně                                                                                                                                                                                                                                                                     | Martin 6. 12. 2026: „Ano“ (k otázce plánu 1 „Má jeho síla dál záviset na jízdě a výcviku koně, nejvýš × 1,5, nebo pevně × 1,5?“, doporučení „jako dnes“)                                                                                                                                                                                                                      |
| 26  | Vůz se skupinou smí mimo cestu přes louku (pomaleji, tempem spřežení), lesem ne – ani řidším, kterým pěší projdou; voda bez brodu a sráz neprůchodné pro všechny jako dnes                                                                                                                                                                                                                      | Martin 6. 12. 2026: „Souhlas“ (k otázce plánu 5)                                                                                                                                                                                                                                                                                                                              |
| 27  | Posel je vždy skutečný člověk se zprávou – jde (běží) po mapě jako skupina o jednom člověku, je vidět ve scéně a nepřítel ho může chytit; platí pro posla svolání (12c) i pro ostatní posly (dotaz na kováře, partnera, zprávu o zakázce, zprávu o moru – dnes jen dny cesty, travel.md)                                                                                                        | Martin 6. 12. 2026: „Posel je vždy skutečný člověk se zprávou“ a „A musí být vidět ve scéně“ (k otázce plánu 7, doporučení bylo dny cesty)                                                                                                                                                                                                                                    |
| 28  | Posel k vojvodovi vazala nese svolání – je to totéž co dnešní svolání (dialog, dny služby, neplnění), posel ho jen fyzicky donese po pyramidě a ve zprávě je ves, kam se dostavit                                                                                                                                                                                                               | Martin 6. 12. 2026: „Ano“ (k otázce plánu 11)                                                                                                                                                                                                                                                                                                                                 |
| 29  | Splnění svolání hra neřeší: pán obepíše vazaly, kam se mají se svými muži dostavit a kolik jich mají vzít; u každého vazala pak vidí, na muže z jakého sídla se ještě čeká; zda je povinnost splněná, posoudí hráč sám (automatické neplnění svolání odpadá)                                                                                                                                    | Martin 6. 12. 2026: „Tohle bych neřešil. Prostě obepíšu svoje vazaly s tím, kam se mají se svými muži dostavit a kolik jich mají vzít sebou. A pak prostě jen jen u každého vazala uvidím na muže z jakého sídla se ještě čeká. Jestli tu povinnost považuje hráč za splněnou je přece jen jeho subjektivní volba“ (k otázce plánu 10)                                        |
| 30  | Každý smí zaútočit, na koho chce – i na skupinu, která už bojuje; útočník se k běžícímu boji přidá (víc útočníků, spojenci na jedné straně), odmítnutí „Už bojují.“ odpadá                                                                                                                                                                                                                      | Martin 6. 12. 2026: „Ano, každý může zaútočit na toho na oho chce. Nevím, proč by měl někdo dostat hlášku už bojují“ (k otázce plánu 12)                                                                                                                                                                                                                                      |
| 31  | Útok jde (teoreticky) na každou stavbu, ne jen na most – muži ji zničí podle toho, z čeho je                                                                                                                                                                                                                                                                                                    | Martin 8. 12. 2026: „Prosím tě, my se bavíme o útoku na most, ale zaútočit by mělo jít (teoreticky) na každou stavbu“                                                                                                                                                                                                                                                         |
| 32  | Dřevěné stavby: doškovou střechu muži jednoduše zapálí, nic nenosí; dřevěnou stavbu bez doškové střechy (šindelová střecha – přijde později, palisáda; srub má zatím došky – Martin 9. 12. 2026) zapálí nanošenou slámou, senem či otepi; most přesekají v pilířích; obránci jim v tom brání bojem a první útok na stavbu cizího rodu začne válku                                               | Martin 8. 12. 2026: „Když má stavba doškovou střechu, stačí ji jednoduše zapálit, nic se nosit nemusí“ a „U dřevených staveb platí“ (k návrhu Clauda)                                                                                                                                                                                                                         |
| 33  | Kamenné stavby (kostel, kamenný most, kamenná hradba) – otevřené; pro dnešní kamenné stavby rozhodly body 55–57 (kostel – 55, 56; kamenný most – 57)                                                                                                                                                                                                                                            | Martin 8. 12. 2026: „o kamenných si ještě promluvíme“                                                                                                                                                                                                                                                                                                                         |
| 34  | Zapálení při útoku je týž požár jako náhodný ([pohromy](disasters.md) – Požár): oheň přeskakuje, shoří zásoby domu (zrno mimo jámy, maso a sýr), stohy do 12 m a zásoba dílny, zrno v zapečetěné jámě přečká, dům postaví znovu hráč                                                                                                                                                            | Martin 8. 12. 2026: „Ano, platí“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                            |
| 35  | Oheň sám nikoho nezabije; lidé, kteří z hořící stavby vyběhnou, se dostanou útočníkovi do rukou – zabije je, odvede, nebo nechá jako při nájezdu; dobytek smí odehnat                                                                                                                                                                                                                           | Martin 8. 12. 2026: „Lidé neumírají a dobytek utíká - to není úplně přesné - útočník se může rozhodnout člověka zabít nebo zajmout“                                                                                                                                                                                                                                           |
| 36  | Obrana mostu, když hráč nehraje, je na uvážení správce: brání ho, jen když má most taktickou nebo strategickou hodnotu a obrana nestojí příliš životů – jinak je jednodušší postavit ho znovu                                                                                                                                                                                                   | Martin 8. 12. 2026: „To je na uvážení správce - jestli most nemá taktickou nebo strategickou hodnotu, tak bude jednodušší postavit ho pak znovu než riskovat životy při jeho obraně“                                                                                                                                                                                          |
| 37  | K 36: hodnota mostu v boji – zda se očekává, že po něm přijdou posily (svolaní vazalové, pomoc pána), nebo zda je důležitý pro útěk vsi (cesta do hradiště či lesa vede přes něj); obchodní cesta ani mýto se nepočítají                                                                                                                                                                        | Martin 8. 12. 2026: „No v boji má most hodnotu podle toho, jestli se očekává, že po něm přijdou posily nebo je důležitý pro útěk“ (místo návrhu Clauda – cesta k trhu, mýto)                                                                                                                                                                                                  |
| 38  | K 36: riziko – správce most s hodnotou (37) brání, jen když má aspoň 1,5× sílu sekáčů (jako výpad obránců); jinak ho nechá padnout a postaví znovu                                                                                                                                                                                                                                              | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 39  | Zajetí: kdo se vzdá (sám nebo rozkazem), je vlastní jednotkou toho, komu se vzdal – poslouchá jeho pokyny, ale na nikoho nesmí útočit                                                                                                                                                                                                                                                           | Martin 8. 12. 2026: „pokud se někdo vzdá, ať už z vlastní vůle nebo rozkazem, bude se brát jako vlastní jednotka. Zajatec bude poslouchat pokyny hráče, nebude však moci na nikoho útočit.“                                                                                                                                                                                   |
| 40  | Tlačítka Pobít / Odvést / Nechat / Propustit odpadají: zajatec, kterého hráč nechá 3 dny stát, jde domů jako každý jiný; zajatce přivedeného do vsi hráč umístí do domu – po 3 dnech se zajatec pokusí odejít domů a nestojí-li na cestě od domu hlídka, odejde                                                                                                                                 | Martin 8. 12. 2026: „Tlačítko propustit zrušíme také. Pokud zajatce nechám 3 dny někde stát, tak se vrátí domů jako každý jiný. Pokud zajatce přivedu k sobě do vesnice, umístím je do nějakého domu. Po třech dnech se zajatec pokusí odejít k sobě domů a pokud na cestě od domu se zajatci nebude hlídka, tak prostě odejde“ (zabít zajatce = Útok, návrh Clauda)          |
| 41  | Po roce v zajetí se zajatec smíří a utíkat přestane – pohan zůstane otrokem a pracuje, křesťan se usadí svobodný; pohana smí hráč kdykoli prodat kupcům jako otroka                                                                                                                                                                                                                             | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 42  | Zajatec ve vsi před smířením: jí ze zásob vsi; ve scéně nechodí na práci (hráč by musel složitě řešit hlídání), ale jeho pracovní výkon se připočte k výkonu vsi; v domě zabírá místo jako obyvatel                                                                                                                                                                                             | Martin 8. 12. 2026: „Jídlo - ano, práce - ať se jeho výkon připočítá k práci ostatních. Sice vizuálně nebude chodit na pole nebo pracovat, protože by hráč musel sofistikovaně řešit hlídání, ale jeho výkon ať se připočte k výkonu vsi. Místo -ano, tak jak říkáš“                                                                                                          |
| 43  | Kdo se vzdá sám: kdo nemá zbraň (ženy, děti, staří; i kupec, pokud zbraň nemá), vzdá se hned, jakmile ho dostihne ozbrojený nepřítel; ozbrojený se brání, dokud neklesne pod 50 zdraví; při velkých ztrátách se vzdá skupina či ves jako dosud                                                                                                                                                  | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 44  | Hustý les se chová jako budova: lidé do něj vejdou (pravé tlačítko na hustý les – dojdou k okraji a zmizí v něm) a hráč je zase pustí ven (vyjdou na okraji, kde vešli); na lese je vidět, kolik lidí je uvnitř; útěk do lesa při varování = vejít do nejbližšího hustého lesa                                                                                                                  | Martin 8. 12. 2026: „hustý les se musí chovat jako budova - musí tam jít s vesničany vejít a pak je zase ungarrison“                                                                                                                                                                                                                                                          |
| 45  | Lidi v hustém lese nikdo nevidí ani nenapadne                                                                                                                                                                                                                                                                                                                                                   | Martin 8. 12. 2026: „Ano, nikdo je neuvidí ani nenapadne“                                                                                                                                                                                                                                                                                                                     |
| 46  | Do hustého lesa smí i dobytek (pastevci ho zaženou) a lidé si nesou zásoby, co unesou – v lese jsou v bezpečí; les nemá mez; mechaniku dobytka ještě projdeme                                                                                                                                                                                                                                   | Martin 8. 12. 2026: „Ano, ale mechaniku dobytka ještě musíme projít“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                        |
| 47  | Dobytek ve vsi zůstává počty pro hospodaření; mimo ves (útěk do lesa, výprava, odhánění) jsou jednotlivé kusy, které jde vybrat a poslat; po návratu domů se zase sečtou; dvojklik na zvíře vybere všechna zvířata téhož druhu v záběru (jako 0 A.D.); cesta se hledá jednou pro skupinu, kusy jdou v šiku                                                                                      | Martin 8. 12. 2026: „Ano udělejme to jak navrhuješ“ (na obavu „Po kuse by to bylo super, ale nevim, jak moc to bude výpočetně náročné“)                                                                                                                                                                                                                                       |
| 48  | Pasák: člověk, který je u skupiny dobytka nejblíž, je jejím pasákem a dobytek jde za ním – útočník dojde s lidmi ke stádu, označí stádo spolu s lidmi a celé skupině klikne, kam má jít                                                                                                                                                                                                         | Martin 8. 12. 2026: „člověk, který je u skupiny dobytka nejblíž je považován za pasáčka a dobytek jde za ním. Z pohledu útočníka to tedy vidím tak, že dojdu s člověkem (lidmi) ke stádu, pak ho spolu s těmi lidmi označím a budu moci celé skupině kliknout, kam má jít“                                                                                                    |
| 49  | Stádo bez pasáka stojí a pase se, kde zůstalo; po 3 dnech se samo vrátí domů do své vsi; kdokoli k němu přijde, stane se jeho pasákem a smí ho odvést                                                                                                                                                                                                                                           | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 50  | Hlídka u domu se zajatci je obyčejná hlídka (rozkaz Stráž) jako kdekoli ve hře – hlídá cestu od domu či domů se zajatci; zajatec, který se pokusí odejít, je pro ni jako každý, kdo jde kolem (dostihne ho, neozbrojený se vzdá – řádek 43)                                                                                                                                                     | Martin 8. 12. 2026: „Hlídka funguje stejně jako jakákoliv jiná hlídka ve hře - bude prostě hlídat cestu od domu či domů se zajatci“                                                                                                                                                                                                                                           |
| 51  | Zajatec nezkouší utéct každý den – má stejnou mechaniku jako kterýkoli jinde ponechaný člověk (kromě vojáků na tažení): po 3 dnech bez rozkazu se vydá domů; chytí-li ho hlídka, je zase zajatcem a 3 dny běží znovu                                                                                                                                                                            | Martin 8. 12. 2026: „Ne, zkouší odejít po třech dnech - bude mít prostě stejnou mechaniku jako jakýkoliv jiný někde ponechaný člověk (kromě vojáků na tažení)“ (znovu 3 dny po chycení – návrh Clauda, plyne z „stejnou mechaniku“)                                                                                                                                           |
| 52  | Postoj vsi (nastavení obrana / evakuace v panelu dvorce) se ruší: ves řídí hráč, a když nehraje, správce – ten rozhodne, co se bude dít (obrana, útěk do hradiště či do hustého lesa)                                                                                                                                                                                                           | Martin 8. 12. 2026: „Ves bude řídit hráč (správce) ten rozhodne, co se bude dít. Postoj vsi zrušíme“                                                                                                                                                                                                                                                                          |
| 53  | Správce za nepřítomného hráče při varování: je-li ves aspoň 1,5× silnější než nepřítel, brání se (muži proti útočníkům, ženy, děti a staří do hustého lesa); je-li slabší, pošle posla k pánovi a odvede lidi, zásoby a dobytek do hradiště pána, stihnou-li to, jinak do nejbližšího hustého lesa; den po odchodu nepřítele z mapy je vyvede domů                                              | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 54  | Stádo s cizím pasákem nejde rovnou odvést – pasáka je třeba napřed zahnat, zajmout nebo zabít (neozbrojený se vzdá hned po dostižení); teprve stádo bez pasáka si vezme, kdo přijde                                                                                                                                                                                                             | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 55  | Kostel (kamenné zdi, šindelová střecha): střechu lze zapálit – útočníci vylezou po žebřících na střechu, šindel trochu naštípají sekerou a zapálí, nebo ji zapálí zápalnými šípy; hráč smí stáhnout své lidi do kostela a bránit ho                                                                                                                                                             | Martin 8. 12. 2026: „Kostel má šindelovou střechu. Lze ji zapálit buď tak, že se vyleze na střechu po žebřících, střecha se trochu naštípá sekerou a pak zapálí nebo to lze udělat zápalnými šípy. Hráč může své lidi stáhnout do kostela a bránit ho“                                                                                                                        |
| 56  | Obrana kostela: lidé v kostele zavřou dveře, útočníci je musí vyrazit jako bránu palisády, pak se bojuje u dveří (výhoda úzkého vchodu pro obránce); hoří-li střecha, lidé musí ven, dokud se nezřítí – venku boj nebo vzdání; svíčky a víno na přijímání shoří se střechou, neodnesou-li je útočníci předtím jako kořist                                                                       | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 57  | Kamenný most útokem zničit nejde (pilíře z kamene nejdou přesekat a není co zapálit; rozebrání by trvalo týdny) – strhnout ho může jen povodeň; kurzor Útoku: „Kamenný most zničit nejde.“; tím je řádek 33 pro dnešní kamenné stavby (kostel – 55, 56; most) uzavřený                                                                                                                          | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 58  | Nájezd na ves a útok na dům je totéž – Útok kliknutím na dům spustí nájezd, v míru i za války (zvláštní zapálení obydlí za války se ruší)                                                                                                                                                                                                                                                       | Martin 8. 12. 2026: „Najezd na ves a útok na dům je to samé“                                                                                                                                                                                                                                                                                                                  |
| 59  | Dům, ke kterému se muži pohodlně dostanou, napřed vyplení a pak zapálí – jako v AoE, kde vojáci do domu mlátí, domu ubývá zdraví, až začne hořet; dům nedostupný (za vodou, za hradbou) se pokusí zapálit zápalnými šípy                                                                                                                                                                        | Martin 8. 12. 2026: „To záleží... pokud se lze k domu pohodlně dostat, ať dům napřed vyplení a pak zapálí - bude to ekvivalentní tomu, když např. v AoE vojáci do domu mlátí, domu ubývá postupně zdraví až začne hořet. Pokud dům dostupný není (je např za vodou nebo za hradbou), ať se ho pokusí zapálit zápalnými šípy.“                                                 |
| 60  | Zápalné šípy střílí jen muži s lukem (luk mají jen muži rodu); bez nich dům za vodou nebo za hradbou zapálit nejde – kurzor Útoku: „Dům je za vodou a nikdo nemá luk.“                                                                                                                                                                                                                          | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 61  | Zásoby domu (co se vyplení a co při požáru shoří) podle toho, kdo v něm bydlí: každá potravina v poměru, v jakém ji obyvatelé domu ve vsi spotřebují (vrstvy stravy – rod pána, mistři huti, řemeslníci, ostatní); dvorec a domy rodu pána mají většinu masa, sýra a vína, chalupy hlavně obilí; platí i pro náhodný požár (mění „÷ počet obydlí“ v pohromách); muži vynesou všechno (řádek 64) | Martin 8. 12. 2026: „ono spíš bude záležet na tom, kdo v domě bydlel“, „I to druhé“ (i kdo to je), „Ano“ (k návrhu Clauda podle spotřeby)                                                                                                                                                                                                                                     |
| 62  | Dům je dostupný (bod 59), když k němu muži na té mapě dojdou pěšky – i brodem, po mostě, otevřenou nebo prolomenou branou; jinak (za řekou bez brodu a mostu, za hradbou se zavřenou neprolomenou branou) zapalují zápalnými šípy                                                                                                                                                               | Martin 8. 12. 2026: „Ano“ (k návrhu Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 63  | Plenění ve scéně: muži chodí do domu a vynášejí věci, pak dům normálně zapálí (bez ubývajícího zdraví domu jako v AoE)                                                                                                                                                                                                                                                                          | Martin 8. 12. 2026: „Ne. Během plenění ať chodí dovnitř a vynášejí věci a pak ať dům normálně zapálí“                                                                                                                                                                                                                                                                         |
| 64  | ~~Muži vynesou z domu všechno; co neunesou, zůstane ležet před domem a neshoří – ves si to po odchodu útočníků vezme zpět, nebo si to útočníci odvezou později vozy~~ – od 9. 12. 2026 bez hromady: každý muž si nechá 25 kg u sebe, zbytek rovnou na vozy s místem; co nepoberou, zůstane v domě a shoří s ním                                                                                 | Martin 8. 12. 2026: „2“ (z možností Clauda)                                                                                                                                                                                                                                                                                                                                   |
| 65  | Bránu zavírá hráč nebo správce, když usoudí, že příchozí mají nepřátelské úmysly: hráč kdykoli tlačítkem u brány, správce při varování vsi, za kterou rozhoduje (řádky 9, 52–53); brána je zavřená i mimo boj a nepropustí cizí skupinu; v boji se sama nezavře (dřív do 30 m) – [fortifications.md](fortifications.md#kdo-zavírá-bránu-martin-12-12-2026) (naprogramováno, e2e)                | Martin 12. 12. 2026: „Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že příchozí mají nepřátelské úmysly“ (k otázce, zda se brána zavře už při přiblížení útočící skupiny)                                                                                                                                                                                             |

Body 16–19 jsou naprogramované (návrh Clauda, 11. 12. 2026) – plán `docs/superpowers/plans/2026-12-11-peace-pledge.md`, e2e `apps/web/e2e/peace-pledge.spec.ts`.

## Rozhodnutí plánu (návrh Clauda)

Plán `docs/superpowers/plans/2026-12-06-groups.md` (6. 12. 2026) – jak se body výš promítnou do
kódu. Fáze A dá Útok dnešní výpravě, fáze B převede tažení na skupinu.

1. **Cíl Útoku ve fázi A** – lidé skupiny jiné výpravy (i hlídka) na mapě, kde je útočník vidí
   (dohled kteréhokoli jeho hloučku), a zvíře lovu (dnešní útok na zvíře beze změny). Vojsko
   tažení, lidé, stavby a dobytek ve vsi jsou cíl až ve fázi B (útok na ves; tažení pak zanikne).
2. **Pravé tlačítko** na člověka cizí skupiny = Útok, je-li jeho rod ve válce s rodem hráče; jinak
   „Jdi sem“ jako dnes. **Tlačítko Útok** v panelu (u jednoho i víc vybraných) přepne kurzor na
   útok a další klik na cokoli živého (člověk cizí skupiny, zvíře lovu) zaútočí – bez války je to
   přepadení; chráněný rod odmítne textem důvodu ochrany. Klik jinam režim zruší.
3. **Cíl je celá skupina** – klik na konkrétního člověka dá vybraným útočníkům v boji jeho jako
   cíl; po jeho pádu bojují zase na vše.
4. **Přiblížení a boj** – útočící skupina jde k nejbližšímu hloučku cíle na své mapě (cíl se
   obnovuje z fakt každého kroku). Jakmile je cíl v dohledu kteréhokoli jejího hloučku (≈ 150 m,
   v lese 50 m), otevře se boj muž po muži se všemi jejími hloučky na té mapě a všemi hloučky cíle
   tam. Bojiště je mapa bez opevnění (jako boj s hlídkou). Odejde-li cíl z mapy dřív, útok skončí
   a skupina stojí (čekání 3 dny).
5. **Síla podle člověka** na obou stranách stejně jako obránci (bod 3): muž rodu s lukem podle
   zkušenosti, na koni se svým koněm (bod 11 – jako dnes podle jízdy a výcviku koně, nejvýš × 1,5),
   muž 16–44 let silou vesničana, ostatní · 0,1. Počítá se při otevření boje ze stavu domovské vsi
   člověka ke dni boje.
6. **Útočník v boji je člověk** (id osoby); ztráty se propisují každý takt – padlí, ranění,
   domovská ves dostane úmrtí a rány jako ve válce, každý jednou.
7. **Konec boje** (bod 6): útočníci zlomení → jejich skupiny domů; vyhrají-li, zaútočí na další
   skupinu rodu ve válce v dohledu, jinak stojí a po 3 dnech jdou domů. Obránci: ztráty a při
   jejich zlomu domů, pak zase poslouchají na místě, kde stáli na konci boje. Bod zlomu je dnešní
   (30 % útok, 45 % obrana).
8. **Rozkaz během boje** – člověk útočící skupiny, který dostane Jdi, Domů nebo Přes okraj, z boje
   odejde a jde podle rozkazu; boj běží s ostatními. Skupina v boji ani skupina, která útočí,
   nečeká (lhůta 3 dnů neběží – jako při lovu).
9. **Obránce ve fázi A** – napadená skupina zastaví a v boji ji vede boj (brání se kolem místa
   hloučku); ~~rozkazy hráče jejím lidem server odmítne „V boji.“, dokud boj neskončí~~ – od Úlohy B6
   hráč své lidi v boji řídí (Doplnění při Úloze B6).
10. **Dva boje o tytéž lidi** – ~~útok na skupinu, která už je v boji s jinou výpravou, se odmítne
    „Už bojují.“~~ (zrušeno bodem 30 – útočník se k běžícímu boji přidá, Úloha A6). Napadnou-li se dvě skupiny navzájem v témže okamžiku, boj napadené skupiny proti
    tomu, kdo ji napadl, skončí a počítá se jen jeden.
11. **Válka a mapa** (bod 8) – válku začne až první boj (přepadení při otevření boje); skupina smí
    na mapu rodu ve válce – odmítnutí a odvolání výprav při válce zmizí. Tažení ve fázi A dál
    začíná válku vysláním (zanikne ve fázi B).
12. **Bez vojvody** (bod 7) – skupina, které padl vojvoda, stojí či jde dál a hráč ji řídí; starší
    body výprav značku „bez vojvody“ ztratí.
13. **Ves reaguje ve fázi A** (bod 9) – napadení lidé se brání (bod 9 výš), majitel napadené
    skupiny dostane upozornění, a za války majitel vsi upozornění „Cizí vojsko u vsi …!“, když se
    nepřátelská skupina dostane do dohledu od vsi – jednou za výpravu a ves. Posel a útěk přijdou
    s útokem na ves ve fázi B – ve fázi A skupina ves sama napadnout nemůže.
14. **Kam evakuace a posel** (bod 14) – žijí ve výpravě útočící skupiny přesně jako dnes v tažení
    útočníka; do vsí jdou jen události. Volby obránce (posel, útěk, doména) jdou jako záměry do
    výpravy útočníka (záměr cizího hráče se přijme jen pro tyto druhy); panel obránce je čte
    z pohledu výprav, které jeho vsi ohrožují.
15. **Fáze A nemění, koho smí hráč poslat** – testeři hrají s lidmi vsi, kde je jejich postava
    vojvodou. Shromažďování po pyramidě (12c) přijde, až se dořeší.
16. **Jídlo** (bod 4, 10, 21–23) – každý si při odchodu vezme obilí ze zásob své vsi na 10 dní
    (bod 23) podle spotřeby své věkové třídy (dospělý ≈ 0,49 kg denně, tedy ≈ 4,9 kg), nejvýš 25 kg;
    nemá-li ves dost, dá, co má – každý dostane stejný díl své potřeby (bod 21). Jí každý den ze
    svého, pak z vozu skupiny; ve vsi pak nejí. Bez jídla dezertuje 5 % denně, vojvoda ne; dezertér
    jde sám domů a rozkazy hráče pro něj neplatí. Starší výpravy bez zásoby jedí doma jako dnes.
    Doplnění Úlohy B1 (6. 12. 2026, návrh Clauda – Martin pryč):
    - Ves dává jen volné obilí – osivo a zapečetěné jámy ne (jako uprchlíkům).
    - Hladoví, komu dnešní příděl nestačil; dezertuje se až od dne, kdy jídlo dojde (s jídlem na
      10 dní tedy jedenáctý den).
    - Nedezertuje se z boje, z lovu ani z napadené skupiny – boj i lov drží lidi na místě.
    - Skupina na mapě domovské vsi si každý den doplní jídlo na 10 dní ze zásob vsi (ves dá, co
      má, jako při odchodu) – hlídky a hlídači správce u vsi tak nehladoví.
    - Kdo dojde domů, přinese zbytek jídla zpět do zásob vsi; jídlo padlého propadne.
    - Na kolik dní mají vybraní lidé jídlo, ukazuje panel skupiny číslem u obilí (nejméně z nich –
      od toho dne začne hlad).
    - Doplnění po cestě (Úloha B1b, 7. 12. 2026, návrh Clauda – bod 22): skupina na mapě jiné vsi
      vlastního rodu, vsi pána nebo vazala s živou dohodou si každý den doplní jídlo na 10 dní –
      **po celém stromu**: i ves pána mého pána a vazala mého vazala (Martin 11. 12. 2026: „Pán mého
      pána je i můj pán. Vazalství je strom. Takže ano, moje ves poskytne procházejícímu vojsku
      potraviny a píci nad vlastní potřebu vsi“; píci skupiny zatím nepotřebují – bod 5). Ves jiného
      vazala téhož pána (není nade mnou ani pode mnou) nedá nic zdarma, jídlo od ní si skupina smí
      koupit (Martin 11. 12. 2026: „Ano, ale můžu si jídlo od bořivoje koupit“ – jak, viz Obchod skupiny
      ve vsi, Rozhodnutí plánu). Ves
      dá jen obilí nad pojistku – tutéž, jakou drží při prodeji na trhu a při dávkách (dva roky
      jídla a osiva); ves v hladu nedá nic. Nestačí-li, každý dostane stejný díl toho, co mu chybí.
      Cizí ves nedá nic (jen rabováním – Úloha B4).
    - Odběr ze zásob dělá ves sama další den: dvě výpravy v jedné vsi v jednom dni tak dohromady
      nevezmou víc, než ves má nad pojistkou. Obě vidí stav vsi ke konci předchozího dne – co by
      druhé ves už nedala, lidé nesou (nejvýš jedno doplnění).
    - Dohoda se bere k okamžiku kroku – po vypovězení ves pána ani vazala nic nedá.
    - Vozy s jídlem (Úloha B2, 7. 12. 2026, návrh Clauda – body 4, 10 a 26): vůz vsi jede se
      spřežením, které ho táhne (dvoukolák jeden vůl, čtyřkolák dva), jen když jsou voli doma; vyjede
      s lidmi ze vsi při rozkazu a naloží obilí do své nosnosti (dvoukolák 400 kg, čtyřkolák 800 kg)
      z toho, co ves dá po jídle lidí (ves dá, co má). Doma pak vůz ani jeho voli nepracují.
    - Vůz jede s jedním hloučkem; jeho lidé z něj jedí, až jim vlastní jídlo dojde. Po cestě se vůz
      nedoplňuje. Číslo dní u obilí v panelu skupiny počítá i s vozy.
    - Tempo spřežení je tempo stáda (polovina pěšího) – voli jsou dobytek; po cestě je skupina
      s vozem rychlejší než přes louku jako každá skupina. Kam vůz nesmí (les i řidší okraj mimo
      cestu), hlouček s vozem nejde – dojde na nejbližší místo, kam vůz dojede.
    - Při rozdělení zůstane vůz s těmi, kdo v hloučku zůstali; při spojení jde s nimi. Dezertuje-li
      celý hlouček, odveze vůz domů. Padne-li celý hlouček, obilí na voze propadne a vůz se vrátí
      do vsi až s koncem výpravy – kořist vozů přijde s rabováním (Úloha B4).
    - Vůz se vrátí s hloučkem i s obilím, které na něm zbylo.
17. **Převod tažení** – běžící tažení mimo boj se převede na výpravu se stejným id; tažení v boji
    doběhne a převede se po něm. Nová tažení pak nevznikají.

Doplnění při Úloze A2 (6. 12. 2026, návrh Clauda – Martin pryč, „Dodělej vše, na co máš podklady“):

- Napadená skupina opustí lov, vlastní útok i vlastní boj – proti komukoli, nejen proti tomu, kdo ji
  napadl (její lidé nemohou bojovat ve dvou bojích). Napadnou-li ji dvě výpravy v témže okamžiku,
  vede ji první boj; druhý boj s ní běží dál, ale pustí ji až první.
- Obránci po boji poslouchají na místě obránce, který stál nejblíž středu všech živých obránců
  (střed sám může padnout do vody či skály).
- Skončí-li výprava útočníka uprostřed boje (všichni doma či padlí, domovská ves zanikla), boj
  skončí a napadená skupina dostane ztráty a je volná – jinak by stála navždy.
- Skupina, které padl vojvoda, ohlásí návrat jménem vůdce ze živých (dřív se neohlásila).

Doplnění při Úloze A3 (6. 12. 2026, návrh Clauda – Martin pryč, „Dodělej vše, na co máš podklady“):

- **Útok na vlastní rod** (bod 15) – server ho neodmítá, jde ale jen tlačítkem Útok (pravé tlačítko
  na vlastní lidi zůstává „Jdi sem“). Zatím je to **boj bez války** – válka mezi rodem a jím
  samým nevznikne. Prozatímní: nahradí ho body 16–19 (slib míru, posli, odtržení napadeného
  vojvody jako samostatného rodu s válkou) v samostatné Úloze B13 plánu.
- **Válku začne boj, ne rozkaz** – tlačítko Útok bez války válku nezapíše; přepadení vznikne až ve
  chvíli, kdy se boj otevře (cíl v dohledu). Odejde-li cíl dřív, válka nevznikne. Chráněný rod
  server odmítne už při rozkazu (text ochrany), zaniklý rod jako cíl, který tu není.
- **Cíl musí někdo z vybraných vidět** – skupina cíle stojí na mapě vůdce výběru v dohledu
  některého z vybraných (lidé ze vsi stojí doma); jinak „Nevidí je.“. Bez války a bez tlačítka
  Útok „Nejste ve válce.“, ~~cíl v boji s jinou výpravou „Už bojují.“~~ (bod 30), rozkaz lidem napadené
  skupiny „V boji.“ – ostatní vybraní rozkaz dostanou.
- **Fakta o cizích skupinách** čte worker z jejich uložených stavů jednou za kolo a mapu, rody ve
  válce jednou za kolo; záměry z boje dostane napadená výprava v tom pořadí, ve kterém je boj vydal
  (napadení vždy dřív než propuštění).

Doplnění při Úloze A5 (6. 12. 2026, návrh Clauda – Martin pryč, „Dodělej vše, na co máš podklady“):

- **Napadení** (bod 9) – hráč napadené skupiny dostane při otevření boje upozornění „Bořivoj napadl
  naše lidi!“ se jménem hlavy rodu útočníka (jako „Bořivoj opověděl válku.“), jednou za boj;
  přidá-li se do běžícího boje další skupina útočníka, nic dalšího nepřijde.
- **Cizí vojsko u vsi** (bod 9) – za války ves, jejíž oči (domy, pole, milíře… – tytéž jako při
  varování před tažením) uvidí skupinu nepřítele na své mapě, pošle majiteli „Cizí vojsko u vsi …!“
  – každá ves jednou za výpravu. V míru se návštěva neohlašuje. Posel a útěk vsi přijdou s útokem
  skupiny na ves (fáze B).
- **Stráž za války** (bod 20) – Stráž sama zaútočí na skupinu rodu ve válce, která se k některému
  jejímu hloučku přiblíží na 30 m (nejbližší; ~~skupinu v boji s jinou výpravou nechá~~ – od bodu 30
  i tu, přidá se k jejímu boji). Po boji
  nepronásleduje další skupiny v dohledu – vrátí se na své místo a hlídá dál; zlomená Stráž jde
  domů a hlídání končí. Nový rozkaz hráče útok i návrat zruší jako u každé skupiny.

Doplnění při Úloze A6 (6. 12. 2026, bod 30 – Martin: „Ano, každý může zaútočit na toho na oho chce.
Nevím, proč by měl někdo dostat hlášku už bojují“; návrh Clauda, kde Martin nerozhodl):

- **Boj patří tomu, kdo ho začal** – kdo zaútočí na skupinu, která už bojuje, se k tomu boji přidá
  na opačnou stranu, než stojí jeho cíl: na lidi napadené skupiny (nebo jejich pomocníky) se přidá
  k útočníkům, na útočníka se přidá k napadeným. Lidé z víc výprav i víc rodů (pán a vazal, ale
  i kdokoli jiný) tak stojí na jedné straně; spojenectví se nevynucuje.
- **Přidání** – útočník dojde na dohled, zastaví a v nejbližším kroku ho boj přijme (síla jeho lidí
  podle jejich vsi jako u obránců; jezdec bojuje na koni silou jezdce podle bodu 25 –
  Martin 6. 12. 2026: „Kdo se přidá do cizího boje, bojuje pěšky - to je blbost, když je to jezdec
  ne?“; totéž platí pro jezdce napadené skupiny). Do konce boje jeho lidé bojují s ostatními na „útočit
  na vše“; ~~hráč je jako napadené lidi neřídí („V boji.“)~~ – od Úlohy B6 je hráč v boji řídí
  (Doplnění při Úloze B6).
- **Válka a upozornění** – každý nový útočník začne válku s rodem svého cíle jako přepadení (běží-li,
  jen střet); hráč napadené skupiny dostane „… napadl naše lidi!“, když se přidá útočník z rodu,
  který na té straně ještě nebojuje.
- **Konec boje** – každá skupina v boji dostane své ztráty; poražená strana jde domů, vítězové
  i ostatní pomocníci zůstanou stát a po 3 dnech jdou domů (další cíl hledá jen ten, kdo boj začal).
- **Útok na spojence uprostřed vlastního boje** (na skupinu, která v našem boji stojí na naší
  straně) se zahodí – návrh Clauda, spojenec se nestane nepřítelem uprostřed boje.

Doplnění při Úloze B4 (7. 12. 2026, body 1, 2, 4, 10 a 15 – návrh Clauda, kde Martin nerozhodl):

- **Útok na ves** – cílem je ves na mapě, kde stojí vůdce vybraných lidí. Skupina dojde k brance
  dvorce (tam, kam míří tažení) a nájezd začne, jakmile tam některý její hlouček stojí; boj u vsi je
  tentýž jako u tažení (opevnění, brány, prolomení, útěk a vzdání vsi). Ves rodu ve válce jde napadnout
  vždy, jinak jen tlačítkem Útok (přepadení, válka prvním útokem); vlastní rod jen tlačítkem Útok
  (bod 15). Další skupina téže výpravy, která dojde k vsi, na kterou už jde nájezd, se k němu přidá –
  útočníci na jedné straně, do běžícího boje vstoupí u svého hloučku (bod 30; Úloha B4b, návrh
  Clauda pro nájezd). Skupiny jiných výprav zatím jedou na tutéž ves vlastní nájezd.
- **V nájezdu bojuje každý sám** jako v boji skupin – nikdo není velitel řízený hráčem (hráč ale
  řídí jednotlivé muže jako v boji skupin – Doplnění při Úloze B6: Řízení mužů v nájezdu); ze zimy
  únava není (bod 5). Pobít / Odvést / Nechat platí pro všechny vzdané i pro raněné a vzdané muže
  rodu a šlechtice (hráč vede jako živé tažení); bez volby se odvádí.
- **Kořist** – jídlo nesou lidé do 25 kg spolu se svým jídlem a vozy do své nosnosti spolu
  s obilím na nich; co se nevejde, zůstane ve vsi. Dobytek, odvedení lidé a zajatci jdou po svých za
  hloučkem a zpomalí ho jako stádo tažení. Uloupené jídlo se jí: napřed vlastní, pak kořist, pak vůz.
  Domů kořist donese hlouček, který ji nese – zajatci jsou pak ve vsi jako po tažení (výkupné stejně).
- **Konec nájezdu** – zlomení útočníci jdou domů, vítězové stojí a po 3 dnech jdou domů (jako po
  boji skupin); rozkaz skupiny ji z nájezdu vyvede a bez ní boj skončí ústupem.

Doplnění při Úloze B6 (7. 12. 2026, bod 7 – Martin 6. 12. 2026: „Ok“ k „Hráč řídí každého člověka
jako jednotku v 0 A.D.“; Martin 7. 12. 2026: „Obránce by měl řídit svoje lidi v boji stejně jako
útočník a stejně jako je tomu v klasických realtimových strategiích, třeba v 0AD.“; návrh Clauda,
kde Martin nerozhodl):

- **Obránce řídí své lidi v boji jako útočník** – kdo je v cizím boji (napadená skupina i ten, kdo se
  k cizímu boji přidal, na kterékoli straně), toho jeho hráč vybere a dává mu tytéž rozkazy jako
  útočník svým lidem v boji; odmítnutí „V boji.“ u rozkazu zmizelo. Platí jen pro jeho lidi – rozkaz
  cizím lidem v boji se zahodí.
- **Útok** na člověka v témže boji – napadne ho (i když zrovna bojuje s jiným); padne-li nebo uteče,
  bojuje zase sám (jako klik útočníka na člověka).
- **Jdi, Domů, Přes okraj** – z boje odejde hned jako útočník (bod 8 výš) a jde podle rozkazu z místa,
  kde boj opustil; ostatní lidé skupiny bojují dál a po boji stojí na místě konce boje jako dřív.
- **Ostatní příkazy jako útočníkovi** (návrh Clauda – přímý důsledek „stejně jako útočník“): Útok na
  skupinu druhé strany téhož boje bez určeného člověka – bojují dál; Útok na jinou skupinu či na ves
  – z boje odejde a jde na cíl (cíl a válka se ověří jako útočníkovi); Stráž, Osedlat, Sesednout
  a Pobít / Odvést / Nechat platí skupině v boji, boj neopouštějí. „V boji.“ zůstal jen u útoku na
  zvíře lovu. Útočník klikem napadne kohokoli z druhé strany – i toho, kdo se k cizímu boji přidal.
- **Výběr v boji** (návrh Clauda) – klik na vlastního bojovníka vybere jen jeho (jako jednotku
  v 0 A.D.), Shift / Ctrl přidá; Shift / Ctrl + tažení obdélníkem přidá všechny vlastní bojovníky
  v něm (samotné levé tažení dál posouvá krajinu); pravé tlačítko na nepřítele v boji je Útok na
  něj, na zem Jdi. Útočník i obránce stejně.
- **Řízení mužů v nájezdu na ves** (Martin 7. 12. 2026: „Obránce by měl řídit svoje lidi v boji stejně
  jako útočník a stejně jako je tomu v klasických realtimových strategiích, třeba v 0AD.“ – platí
  i pro nájezd; návrh Clauda, kde Martin nerozhodl): útočník v nájezdu vybere své muže v boji jako
  v boji skupin – pravé tlačítko na vesničana v boji je Útok na něj (muž z nájezdu neodejde), Útok
  na ves bez vesničana – bojuje dál sám; Jdi a Domů ho z nájezdu vyvedou jako dosud. Hráč napadené
  vsi vybere ve scéně své vsi vesničany v boji a dává jim rozkazy: pravé tlačítko na útočníka – Útok
  na něj; Jdi – vesničan jde na to místo v boji a tam se brání (z boje neodchází – ves je jeho
  domov, jako jednotka v 0 A.D. zůstane, kam ji hráč poslal); „Jdi sem“ do dvorce je Domů – zpět
  k domům, brání se zase sám podle postoje vsi. Jiný rozkaz (Jdi na jinou mapu, Stráž…) vesničanovi
  v boji neplatí („V boji.“). Komu cíl padne, bojuje zase sám. Vesnici bez hráče (NPC, správce) a muže
  vedené NPC velitelem dál řídí postoj a velitel jako dosud; opevnění, brány, prolomení, kořist
  a vzdání beze změny.

Doplnění při Úloze B5 (7. 12. 2026, body 9 a 14 – návrh Clauda, kde Martin nerozhodl):

- **Kdo skupinu spatří** – ves rodu ve válce s rodem skupiny a ves, na kterou skupina útočí (i bez
  války – přepadení). Vesničan nebo vojvoda doma ji spatří stejně jako vojsko tažení, doběhne domů
  a ves pošle posla, uteče do lesa či hradiště nebo se brání podle postoje – rozhoduje hráč u hry,
  jinak správce. Majitel dostane „Vesničan spatřil cizí vojsko u vsi …!“ místo dřívějšího „Cizí
  vojsko u vsi …!“ (ve fázi A z dohledu). V míru se nic neděje; vsi, které cestou varuje posel, jsou
  také jen vsi rodu ve válce.
- **Chycení posla a dostižení uprchlíků** – kterákoli skupina výpravy jako vojsko tažení; kořist
  nesou všichni lidé výpravy v jejím pořadí (do nosnosti, pak vozy), dobytek, odvedení a zajatci jdou
  za prvním nosičem. Volba ke vzdaným platí z první skupiny, která ji má.
- **Bílá vlajka** (vzdání vojvody) je jen před tažením – před skupinou ji ves nemá.
- **Obránce vidí** boj nájezdu ve své vsi, průvod uprchlíků a posla ve scéně jako u tažení.

Doplnění při Úloze B7 (7. 12. 2026, body 12d a 13 – návrh Clauda, kde Martin nerozhodl):

- **Kdo skupinu s NPC velitelem vyšle** – sám od sebe žádný NPC rod neútočí ([válka](war.md) –
  vsi NPC správce „samy nevyrážejí“; Martin 10. 12. 2026: „Počítačové rody se budou chovat korektně
  tak, aby udržovaly společenskou smlouvu feudálního systému“ – plní dohody, přijdou na svolání,
  pomohou podle stromu rodů, ale nikoho samy nenapadnou); tažení vedl NPC velitel, jen když velel jiný muž než hráčův,
  hráč byl pryč nebo velitel padl – v jedné skupině to odpadá (body 6 a 7). Zbývá svolaný vojvoda,
  který přijde s muži sám (12d, 12e) – jeho skupinu založí svolání (Úloha B8, po dořešení 12c).
  Teď je hotové, jak taková skupina jedná.
- **Na ves útočí jako tažení vedené NPC** – tatáž pravidla a čísla: nejslabší skupinu obránců
  v dohledu napadne při 1,5násobné přesile, slabší se obrátí domů; obránce za hradbou napadne jen
  s postupem nejvýš 1 herní den (obejde hradbu k nejrychlejšímu místu, po prolomení pošle lidi
  dovnitř), jinak vezme, co je venku; vzdané šlechtice zajme vždy. Útočí-li na tutéž ves i skupina
  hráče, vede nájezd NPC velitel a lidé hráče se drží jeho.
- **Rozkazy hráče** – celé skupině Jdi (i Přes okraj), Útok, Stráž a Domů; rozkaz části skupiny
  a ostatní (Osedlat, Sesednout, Pobít / Odvést / Nechat, útok na zvíře) odmítne „Vede je
  {jméno}.“. Vybere-li hráč skupinu s dalšími lidmi, jde NPC skupina na týž rozkaz zvlášť.
- **Obrat domů** jako tažení – bod zlomu jeho skupiny, padlá či prchající polovina jeho lidí, plná
  nosnost, jídla jen na cestu domů. Vyhraje-li, stojí a čeká na rozkaz hráče jako každá skupina.
- ~~**Padne-li velitel**, jeho lidé jdou domů (jako rozpad tažení bez velitele).~~ **Padne-li
  velitel** (Martin 11. 12. 2026: „pokud je ve skupině bojujících i přemyslův dědic, automaticky se
  ujímá velení. Pokud ne, tak tam skupinka prostě stojí bez velitele, dokud neuplynou 3 dny, pak se
  jako každý člověk vrátí domů“): je-li ve skupině jeho dědic (podle nástupnictví jeho rodu), velí
  dál on – plní hráčovy rozkazy celé skupině jako předtím velitel. Jinak skupina stojí bez velitele:
  hráč jí rozkazy nedává (nejsou to jeho lidé), bránit se smí jako každý, a po 3 dnech bez rozkazu jde
  domů (bod 6).
- V boji s jinou skupinou (útok na skupinu, obrana) bojuje každý sám jako u skupiny hráče.

Doplnění při Úloze B10 (7. 12. 2026, bod 1 a Rozhodnutí plánu 17 – návrh Clauda, kde Martin
nerozhodl):

- **Kdo se převede** – tažení, jehož muži jsou z jedné vsi (shromaždiště je domovská ves výpravy);
  tažení s muži z víc vsí doběhne jako tažení. Má-li hráč z té vsi jinou výpravu, tažení počká.
- **Kam skupiny jdou** – dál, kam šly: tažení na pochodu dojde k cíli a stojí, útok na ves dá hráč
  tlačítkem Útok; vracející se jdou domů. Velitel NPC se nepřevádí – skupiny řídí hráč.
- **Ztráty** – padlí vesničané a ranění, o kterých ves ještě nevěděla (tažení je hlásí až po
  návratu), přijdou do vsi hned při převodu.

Doplnění při Úloze B9 – lidé z víc vsí (8. 12. 2026, bod 12b – Martin 6. 12. 2026: „Ano“; návrh
Clauda, kde Martin nerozhodl; posel k vojvodovi a svolání po pyramidě – 12c, 12h – přijdou zvlášť):

- **Jedna výprava hráče** – lidé ze všech vsí hráče (jeho sídla – vojvoda nebo správce) jdou v jedné
  výpravě; hráč přepne ves, vybere lidi a pošle je, kam chce (Jdi) – vyjdou od dvorce své vsi
  a sejdou se tam. Vybere-li pak všechny spolu, jsou jedna skupina. Lidi vsi jiného rodu hráč
  neposílá (12c).
- **Domů** rozdělí skupinu podle vsí – každý jde do své vsi a ta ho dostane zpět i s jeho jídlem,
  vozy a kořistí hloučku; ztráty (padlý, raněný, kůň) dostane ves člověka. Jídlo si každý bere
  ze své vsi; na mapě jiné vsi rodu si doplní jako host (nad pojistku).
- **Lov** je dál jeden – teď na hráče (lov je věc rodu vojvody); běží ve vsi, kde ho hráč vyhlásil.
- **Dvě běžící výpravy hráče** z doby výpravy za ves (dnes žádné nejsou) doběhnou samy – po čekání
  jdou domů; nová výprava hráče vznikne vedle nich. Sloučit dva rozběhnuté stavy nejde rozumně
  udělat jednou změnou databáze.
- **Tažení s muži z víc vsí** se převede na výpravu jako ostatní (Úloha B10); vracející se muži
  jdou každý do své vsi.
- **Stejné číslo** – lidé se ve vsi rozlišují číslem a dvě vsi mohou mít stejné; člověk, jehož
  číslo už má ve výpravě člověk jiné vsi, do výpravy nejde („Rozkaz nelze dát.“). Je to vzácné;
  odstraní to až čísla lidí jedinečná napříč výpravou (otázka na později).

Doplnění při Úloze B9 – svolání poslem (8. 12. 2026, body 12h, 12i, 28 a 29 – Martin 7. 12. 2026:
„Do obce dorazí posel, řekne kolik mužů a kde je požadováno (to se zobrazí jako notifikace). Přemysl
pak vyšle vlastní posly ke svým vazalům s požadavkem na počet mužů a místo shromáždění“; návrh Clauda,
kde Martin nerozhodl):

- **Odkud a kam posel jde** – ze vsi, kam pán muže svolává (tam se sejdou); vazal vazalů, který
  svolává na svolání svého pána, posílá posly ze své vsi. Jde k dvorci vsi vojvody vazala (ves
  hlavy rodu; NPC rod – ves, kterou spravuje). Je to týž posel jako u pošty (bod 27): výprava
  hráče, který ves drží, nejmladší vesničan 16–44 let, běží dvakrát rychleji, sníh ho zpomalí.
- **Do té doby vazal nic nevidí** – svolání je na cestě, nepropadá a správce za nepřítomného
  vazala nejedná; lhůta správce (absence.md) běží ode dne, kdy posel dojde. Svolání na cestě se
  počítá jako čekající – téhož vazala znovu svolat nejde, dny služby bere.
- **Kolik mužů** – pán zvolí po každém vazalovi (12f, 12i); nezvolí-li, chce domluvený počet.
  NPC vojvoda chce po každém svém vazalovi tolik, kolik má jeho rod mužů schopných služby (co ukazuje
  přehled vazalů); vazala bez nich nesvolá. Dny služby jako jeho vlastní svolání, sraz tamtéž.
- **NPC vojvoda po doručení** napřed vyšle posly svým vazalům, pak pošle své muže (12g – vše, co
  může, nejvýš kolik pán chce). Hráč-vazal svolá své vazaly sám jako dosud – i jeho svolání nese
  posel.
- **Chycený posel** – svolání nedorazí; pán dostane upozornění „Posel ze vsi … byl chycen.“ a smí
  téhož vazala svolat znovu.
- **Posel jít nemůže** (ves bez místa na mapě světa, spící ves) – svolání dorazí po dnech cesty jako
  pošta. **Nemá-li ves koho poslat**, vazal se nesvolá („Ve vsi není koho poslat jako posla.“).
  Svolává-li pán do vsi, kde vazal sám sídlí, posel nejde – svolání je tam hned.
- **Skončí-li válka**, svolání na cestě i bez odpovědi se jen zavře. Splnění hra neposuzuje (bod 29):
  žádné neplnění za míň mužů ani za propadlé svolání, kronika „nepřišel do války“ odpadá.
- **Na koho se čeká** (bod 29; návrh Clauda 11. 12. 2026, jak to pán vidí) – u každého svolaného
  vazala sídlo vazala, dokud svolání nese posel nebo vazal neodpověděl; sídla, ze kterých poslaní
  muži jdou (kolik a kdy dorazí); sídla mužů, které vazal vede a na sraz ještě nedošli; totéž za
  vazaly vazala svolané na jeho svolání. Počet mužů nebo maximum volí pán po vazalovi v panelu
  války. NPC vojvoda, který přijde s muži sám a vede je (12d, 12e) – Doplnění při Úloze B8.

Doplnění při Úloze B8 – vazal pošle muže, nebo je vede sám (8. 12. 2026, body 12, 12d, 12e a 12g –
Martin 6. 12. 2026: „Tam záleží, jestl ivazal jen pošle muže a nebo je sám vede“, „Já budu chtít
samozřejmě co nejlépe vyzbrojené a vycvičené muže, což bude typicky vojvoda a jeho rodina.“; návrh
Clauda, kde Martin nerozhodl):

- **Volba v odpovědi** – hráč-vazal při odpovědi na svolání buď muže pošle (jako dosud), nebo
  povede. Vede-li je sám, vyrazí s nimi ve své výpravě od dvorce své vsi (muži z víc vsí každý od
  dvorce své vsi, jedna skupina) k dvorci vsi srazu; tam stojí a řídí je on. Hosty pána nejsou.
- **NPC vojvoda vždy přijde sám** (12e) – hlava rodu jde první, je-li schopná služby, ostatní
  nejzdatnější muži rodu do žádaného počtu; vede je hlava rodu, jinak nejzdatnější z nich. Jejich
  skupina je ve výpravě hráče, který svolal (u svolání po pyramidě hráč na jejím vrcholu) – on jí
  dává rozkazy pro celou skupinu (12d). Kolik mužů NPC pošle, zůstává jako dosud (nejvýš kolik pán
  chce – 12g „pošle vždy vše, co může“ čeká na odpověď).
- **Muži, které vazal jen poslal**, přijdou do pánovy vsi jako hosté na dny služby (jako dosud);
  pán je vezme do své výpravy jako své lidi – od té chvíle je jeho ves přestane živit, jdou s jeho
  výpravou a Domů jdou do vsi vazala (služba tím pro ně skončí). Ztráty, smrt i návrat dostane ves
  vazala.
- **Skupina jít nemůže** (ves vazala nebo sraz bez místa na mapě světa) – muži přijdou jako hosté,
  jako by je vazal poslal.
- Tři pěšáci na jezdce (12f, 12g) nahradilo 12l – jezdci s doprovodem 1–6 mužů (Doplnění při 12l).

Doplnění při 12j a 12k – odhad, maximum a doba služby (8. 12. 2026; Martin 8. 12. 2026: „Tak já
vidím, že jich má schopných třeba 6 - 8, takže pokud po něm budu chtít 3, přivede tři. Pokud vyberu
maximum, tak přivede vše co může - ukáže se třeba, že má 9 bojeschopných mužů“ a „Ano“ na dobu
služby; návrh Clauda, kde Martin nerozhodl):

- **Rozpětí odhadu** – široké čtvrtinu skutečného počtu, aspoň 2 (6–8, u 40 mužů 35–45); skutečnost
  leží uvnitř, v pětině případů o jednoho mimo (pod i nad). Je stálé pro pána a vazala po celý herní
  rok – při každém načtení stejné; změní se, jen když se změní skutečnost (muž padne, dospěje). Vlastní
  rod hráč vidí přesně.
- **Z čeho se odhaduje** – u přímých vazalů muži schopní služby (doma, zdraví, od 16 let) ze stavu
  jejich vsí; u vzdálenějších rodů (vazalové vazalů) a u pánů hráč zná jen veřejný rodokmen – odhad
  vychází z mužů od 16 let.
- **Maximum** – NPC vazal přivede všechny, kdo můžou; hráč-vazal ve svolání uvidí „všechny muže“
  a rozhodne sám (12g) – míň to není. Správce za nepřítomného hráče pošle domluvený počet.
- **NPC vojvoda svolává své vazaly na maximum** (mění Doplnění při Úloze B9 – počet podle přehledu):
  přesné číslo nezná, chce všechny; vazala, který nemá nikoho schopného služby, nesvolá.
- **Kdy služba začne** – muži, které vazal jen poslal, slouží dny svolání od příchodu do pánovy
  vsi (jako dosud). Vede-li je vazal sám nebo NPC vojvoda, začne služba dnem, kdy jejich skupina
  poprvé stane (sraz).
- **Konec služby v boji** – skupina, která zrovna bojuje (napadená, v boji, v nájezdu), boj
  dobojuje a domů jde po něm; útok, ke kterému ještě nedošlo, s koncem služby končí. Po konci služby
  jdou domů sami a rozkazy pána (ani vazala) už neplatí.
- **Smíšená skupina** – pán ve skupině se svými lidmi a muži ze služby čeká do konce jejich služby;
  muži ze služby pak odejdou a lidem pána začne obvyklé čekání (3 dny) znovu.

Doplnění při 12l – jezdci s doprovodem (8. 12. 2026; Martin 8. 12. 2026: „Ano, až někdy do roku 1350
počítejme pouze jezdce. Jezdec k sobě potřebuje alespoň jednoho muže, v ideálním a zároveň
maximálním případě jich má 6, přičemž několik z nich může být rovněž na koních“; návrh Clauda, kde
Martin nerozhodl):

- **Jezdec** – muž rodu schopný služby, který má svého jezdeckého koně. Do roku 1350 se ve svolání
  počítají jen jezdci: pán svolává jezdce („Bořivoj svolává 2 jezdce“), odhad u vazala i maximum
  jsou v jezdcích. Odhad u vzdálenějších rodů (z rodokmenu) zůstává v mužích – koně v rodokmenu
  vidět nejsou. Po roce 1350 se zatím počítají muži rodu jako dřív (Martin pravidlo neurčil; 11. 12. 2026:
  „to je složitější otázka, kterou vyřešíme později“).
- **Doprovod** – muži od 16 let ze vsi jezdce, kteří jsou doma a zdraví: napřed muži rodu bez koně
  (nejzdatnější), pak vesničané 16–44 let, pak starší. NPC vazal (i správce za nepřítomného hráče)
  dá napřed každému jezdci jednoho muže, pak po kolech dalšího, dokud jezdec nemá 6 nebo muži
  nedojdou. **Jezdec bez jediného muže doprovodu nejede** – místo pak dostane další jezdec, který
  doprovod má. Doprovod se do počtu nepočítá: „Přemysl poslal 2 jezdce s 9 muži.“
- **Koně doprovodu** – volné jezdecké koně vsi (bez jezdce, nejlépe vycvičený první) dostane napřed
  první muž doprovodu každého jezdce, pak druzí atd. Jen když skupina jde výpravou (vazal ji vede,
  NPC vojvoda); muži poslaní jako hosté jdou pěšky. Kůň zůstane muži, dokud je s výpravou; doma je
  zase volný.
- **Hráč-vazal** (12g) – v dialogu vidí jezdce (kůň u jména), muže rodu i vesničany do doprovodu.
  Předvybraní jsou jezdci s doprovodem jako u NPC vazala; nemá-li dost jezdců, doplní je nejzdatnější
  muži rodu bez koně (pěšky). Rozhodne sám – smí jet jako samotný jezdec, poslat muže rodu pěšky
  i nevycvičené rolníky; počítají se jen jezdci, ostatní jsou doprovod.

Posel – skutečný člověk na mapě (bod 27; Úloha B15, 7. 12. 2026, návrh Clauda):

- Dotaz na kováře jiné vsi, dotaz na partnera a ohlášení hotové zakázky nese posel ze vsi
  odesílatele: skupina o jednom člověku výpravy vsi (výprava hráče, který ves drží), běží po mapách
  dvakrát rychleji než výprava ([cesty](travel.md) – Pravidla 1) k dvorci cílové vsi a zpráva
  přijde, až tam doběhne. V zimě ho sníh zpomalí jako každou skupinu ([cesty](travel.md) – Pravidla 1,
  Sníh). Je vidět jako každá skupina – doma, na mapě vsi hráče i na cizí mapě, kde
  ji vidí jeho lidé. Hráč ho neřídí.
- **Kdo jde:** nejmladší vesničan 16–44 let pěšky, jinak nejmladší muž rodu (na svém jezdeckém
  koni, má-li ho), jinak nejmladší, kdo smí na výpravu (od 12 let – běžet umí každý). Vojvoda za
  posla nejde.
- **Návrat:** po doručení jde domů stejnou cestou krokem (zprávu už nenese); doma je zase v práci.
- **Nemá-li ves koho poslat** (všichni pryč, ranění, malé děti), zpráva nejde – dotaz vyprší jako
  bez odpovědi a ves to později zkusí znovu; ohlášená zakázka počká, dokud nevyprší.
- **Napadený posel** (válka, tlačítko Útok – bod 2) zprávu nedonese, brání se jako každá napadená
  skupina a po boji jde domů.
- Vyrazí ráno dne po posledním spočteném dni vsi. Ves bez místa na mapě světa (odříznutý nováček)
  a spící ves posílají zprávy jako dřív po dnech cesty.
- Zatím ne: zpráva o moru (jde do všech vsí do 3 map – posel do každé by vynesl mor; otázka pro
  Martina), posli obránců při varování (běží dál v bodu útočníka – war.md) a žádost o pomoc (bod 18
  – Úloha B13) – napojí se na tentýž posel. Svolání po pyramidě (12c, 12h) už nese (Doplnění při
  Úloze B9 – svolání poslem).

Doplnění při Úloze B14 (8. 12. 2026, bod 24 – Martin 6. 12. 2026: „Ano smí“; návrh Clauda, kde
Martin nerozhodl):

- **Jak** – jen tlačítkem Útok a klikem na karavanu na mapě, kterou karavana právě projíždí. Pravé
  tlačítko na karavanu zůstává „Jdi sem“ – karavana kupců není rod, válka s ní není.
- **Válka nevznikne** – kupci z ciziny nemají rod; přepadení nikomu válku nezačne.
- **Okolí se dozví** (Martin 8. 12. 2026: „O přepadení karavany se okolí dozví - buď unikne někdo
  z karavany a promluví o tom v nejbližší vsi kam se dostane, nebo někdo dříve či později narazí na
  stopy přepadení“) – kupec, který z boje uteče, dojde do nejbližší vsi a řekne to tam; neuteče-li
  nikdo, zůstanou na místě stopy přepadení a ves se to dozví, až je někdo z jejích lidí spatří.
- **Zpráva se šíří a karavany se místu vyhnou** (Martin 8. 12. 2026: „Ta zpráva se bude šířit
  (podobně jako teď objevy). Když se dostane do vesnice, kde je nějaká karavana, tato karavana se
  místu přepadení vyhne“) – zpráva jde od vsi, která se to dozvěděla, dál s lidmi jako
  [novinky](discoveries.md); karavana, která stojí ve vsi, kam zpráva dorazila, si naplánuje cestu
  mimo místo přepadení. Rychlost šíření dává pohyb lidí – zprávu nesou karavany, výpravy, posli
  a další, kdo jde ze vsi do vsi (Martin 8. 12. 2026: „Ano“ – [zprávy se šíří s lidmi](news.md)).
  Jak dlouho se karavany místu vyhýbají – zatím nerozhodnuto (news.md – Otevřené otázky, bod 1).
- **Kupci se brání** – všech 8 kupců a honáků silou vesničana se zbraní (0,4 × výzbroj 1,5 = 0,6)
  v šiku u karavany; boj muž po muži jako s jinou skupinou. Po dobu boje karavana stojí.
- **Kořist** – vyhraje-li skupina, vezme 4 vozy a 8 volů karavany, mince, které kupci mají v ruce
  (díly předané vsím na trase zůstanou vsím), a zboží nákladu, kolik unesou vozy karavany, lidé
  a vozy skupiny; co se nevejde, odvezou kupci. Otroky karavany a raněné kupce skupina odvede
  (Odvést – výchozí), pobije (Pobít), nebo nechá (Nechat) jako u nájezdu; odvedení otroci karavany
  jsou doma dál otroci, odvedení kupci jsou křesťané (Martin 8. 12. 2026: „Kupci jsou vždycky
  křesťané“) a usadí se svobodní jako každý odvedený křesťan ([válka](war.md) – Kořist, Odvedení).
  Kořist jde se stádem skupiny domů.
- **Karavana zmizí** – přeživší kupci odejdou ze světa, karavana dál nejede. Prohraje-li skupina, jde
  domů a karavana jede dál (o dobu boje později).

Doplnění při 31–35 (8. 12. 2026, návrh Clauda, kde Martin nerozhodl):

- **Na co zatím** – dřevěná obydlí: zemnice, polozemnice, vypletený dům, srub, dílna a dvorec (dílna
  i dvorec jsou obydlí). Ohrady, ploty, palisáda a ostatní dřevěné stavby přijdou zvlášť (požár je
  zatím jen u obydlí); kamenné stavby rozhodly body 55–57 (kostel, kamenný most – Útok na kostel –
  rozhodnutí plánu).
  Dřevěné stavby (úsek hradby, brána, ohrada, modla, svatyně) – Útok na dřevěné stavby –
  rozhodnutí plánu.
- **Došky** – všechna obydlí mají zatím doškovou střechu, i srub a roubený dvorec (Martin 9. 12. 2026:
  „Teď má doškovou střechu. Šindelovou střechu přidáme později“). Původní návrh Clauda (srub
  a dvorec se šindelem, obložení palivem) neplatí.
- **Kdy se zapálí** – doškovou střechu muž zapálí hned, jak k ní dojde – vykřesá oheň a podpálí, žádná
  doba práce se nepočítá (Martin 9. 12. 2026: „Hodinové zapalování došků je píčovina, osmihodinové
  zapalování šindele také“; dřív návrh Clauda 1 člověkohodina). Zapálí muž do 10 m od středu stavby,
  živý a nezraněný, který zrovna nebojuje. Šindel kostela se zapálí taky hned (řádek 55 – Útok na
  kostel – rozhodnutí plánu 3); šindel ostatních staveb se rozhodne se šindelovou střechou.
- **Kdy hoří** – stavba hoří hned: výprava i vlastník vidí plameny od chvíle zapálení (stejně
  přeseknutý most zmizí hned); ves sama požár odpočítá následující den podle pravidel náhodného
  požáru (přeskok, zásoby, hašení řetězem). Zapálená stavba je napořád jako po náhodném požáru –
  dům postaví znovu hráč.
- **Jak hráč zaútočí** (od 9. 12. 2026 podle řádků 58 a 59 – Útok na dům, rozhodnutí 11) – tlačítko
  Útok a klik na obydlí cizí vsi je **Útok na dům**, v míru i za války (v míru nájezd začne válku),
  pravé tlačítko na obydlí za války také. Útok na dům otevře nájezd na ves domu; dům se po boji
  napřed vyplení, pak zapálí, nedostupný zapálí muži rodu zápalnými šípy (Útok na dům – rozhodnutí
  plánu). Zvláštní zapálení obydlí za války bez boje se ruší (řádek 58). Most zůstává jen tlačítkem
  Útok, i v míru (první sekání začne válku).
- **Lidé a dobytek** (35) – zatím jako u náhodného požáru: obyvatelé jdou k příbuzným, nikdo
  neumírá; zajetí těch, kdo vyběhnou, a odehnání dobytka přijde se zajetím (body 39–43).

Doplnění při 63–64 – jak dlouho plenění trvá (9. 12. 2026, návrh Clauda; Martin 9. 12. 2026 na
otázku, zda smí jedna cesta do domu a ven trvat 5 minut: „Omg, proč je tohle důležité?“): žádné
zvláštní číslo doby ani hledání v domě. **Zjednodušeno** (Martin 9. 12. 2026: „Podle mě se tím
vynášením z domu moc zabýváš a zbytečně za tím hledáš nějakou složitou logiku“): plenění je naráz –
jak k domu dojde první muž skupiny, odnesou naráz, co poberou; chození dovnitř a ven je jen obraz
ve scéně, hra cesty ani kilogramy nepočítá. **Bez hromady** (Martin 9. 12. 2026: „Ať nedělají hromadu před domem, ale pokud mají vozy s místem, ať to nosí rovnou na vozy a 25kg ať si každý nechá u sebe. Co nepoberou, nechají v domě.“): každý muž
si nechá 25 kg u sebe (`WAR.carryKg.man`), zbytek jde rovnou na vozy s volným místem; co nepoberou,
zůstane v domě a shoří s ním.

## Útok na dům – rozhodnutí plánu

Plán [`2026-12-09-house-plunder.md`](../superpowers/plans/2026-12-09-house-plunder.md)
(9. 12. 2026) – jak se řádky 58–64 promítnou do hry. Pravidla jsou ve [válce](war.md) (Kořist)
a v [pohromách](disasters.md) (Požár – Co shoří). Volby, které Martin nerozhodl (návrh Clauda, 9. 12. 2026):

1. **Napřed boj, pak dům** – Útok na dům otevře nájezd na ves domu (běží-li, skupina se k němu
   přidá). Dokud boj nájezdu běží, muži bojují (obránci brání bojem jako dnes); dům plení
   a zapalují, až útočníci drží ves (boj rozhodnutý pro útok, nebo ves bez obránců). Výjimka: dům
   za zavřenou hradbou zapalují střelci i během boje (bod 9). Kdo potom přijde bránit (skupina jiné
   výpravy), útočí na plenící skupinu bojem skupin; kdo je v boji, nenosí ani nezapaluje.
2. **Žádná kořist jídla „z vsi“** – nájezd z Útoku na dům bere po boji jen dobytek a zajatce jako
   dnes; jídlo je jen v domech a bere se plením. Nalezené zapečetěné jámy se zatím berou jako dnes
   (zrno do nosnosti na konci boje). Útok na jinou věc vsi než dům (člověk, ohrada, pole) je
   nájezd bez plenění. Nájezd tažení a nájezd rozběhnutý před touto změnou zůstávají po staru.
3. **Zásoby domu** (řádek 61) – potraviny domu jsou zrno mimo jámy (při plenění bez osiva – osivo
   zůstane), luštěniny, maso, sýr a víno vsi × podíl domu; podíl domu u potraviny = co z ní dnes
   snědí obyvatelé domu ÷ co snědí obyvatelé všech domů, po vrstvách stravy (vrstva sní své,
   člověk vrstvy díl podle počtu lidí vrstvy). Potravinu, kterou dnes nikdo nejí (šetřený sýr,
   víno), mají domy podle toho, kolik jídla obyvatelé potřebují. Hosté bez domu se nepočítají
   (podíly všech domů dají dohromady celé zásoby). Jámy, stohy, dílny a dobytek nejsou zásoby domu.
4. **Co odnesli při útěku, v domě není** – zrno, které lidé odnesli do lesa nebo do nedobytého
   útočiště, si výprava zapamatuje na konci boje a zásoby domů se počítají bez něj.
5. **Dostupný dům** (řádek 62) – z místa skupiny ke dveřím domu vede cesta po mapě (brody, mosty,
   otevřené a prolomené brány); v běžícím boji nájezdu je dům za hradbou, leží-li uvnitř opevnění
   bez otvoru (zavřené brány, žádný průlom).
6. ~~**Plenění naráz** (Doplnění při 63–64, zjednodušeno 9. 12. 2026) – jak k domu po vyhraném boji
   dojde první muž skupiny (živý, nezraněný, ne zajatec, nebojuje – jako zapalování), muži a vozy
   skupiny u domu odnesou naráz, co poberou, a dům hned zapálí. Chození dovnitř a ven je jen obraz
   ve scéně.~~
   – nahrazeno ([building-capture.md](building-capture.md) – Útok = probít se dovnitř: po nájezdu muži dojdou ke dveřím, nic nenaloží ani nezapálí).
7. ~~**Bez hromady** (Martin 9. 12. 2026: „Ať nedělají hromadu před domem, ale pokud mají vozy s místem, ať to nosí rovnou na vozy a 25kg ať si každý nechá u sebe. Co nepoberou, nechají v domě.“) – každý muž si nechá 25 kg u sebe, zbytek jde rovnou
   na vozy s volným místem; ves o odnesené přijde hned (kronika „Nepřítel vyplenil dům.“). Co
   nepoberou, zůstane v domě a shoří s ním.~~
   – nahrazeno ([building-capture.md](building-capture.md) – Vybavení budovy: odvoz Obchodem, nic se samo nenaloží).
8. ~~Ves si hromadu vezme zpět~~ – odpadá (bez hromady).
9. **Zápalné šípy** (řádky 59, 60, 62) – střílí muži rodu (živí a nezranění, ne zajatci) z místa,
   ze kterého na dům dostřelí (luk 3–60 m – [válka](war.md), Souboj mužů; [luk a šípy](archery.md), Rozhodnutí plánu 1) a kam dojdou;
   doškový dům chytne hned, jak první střelec stojí na místě v dostřelu – stejně jako muž
   u došků (Martin 9. 12. 2026: „Hodinové zapalování došků je píčovina“). Dům za vodou mimo boj – skupiny se
   střelci jdou na místo střelby; dům za hradbou v boji – střelci skupiny střílí na dům, na lidi
   mezitím ne. Bez střelce důvod u kurzoru „Dům je za vodou a nikdo nemá luk.“ (za hradbou
   „Dům je za hradbou a nikdo nemá luk.“). Šípy nic nevynesou – dům shoří i se zásobami. Šindel se
   rozhodne se šindelovou střechou (Martin 9. 12. 2026: „Šindelovou střechu přidáme později“).
10. ~~**Zapálení** – po plenění (dům prázdný) i šípy jde jako dnešní zapálení (ves požár odpočítá
    následující den); vypleněný dům shoří bez zásob – ves je ztratila plením, soused, na kterého
    oheň přeskočí, shoří se svými. Zapálení je okamžité (muž do 10 m, střelec v dostřelu) – útok
    skončí, skupina stojí.~~
    – nahrazeno ([building-capture.md](building-capture.md) – Zapálit: Ctrl rovnou, jinak tlačítkem a nejbližší muž dojde).
11. **Útok na dům v míru** (řádek 58) – tlačítko Útok na obydlí je Útok na dům i v míru (nájezd
    začne válku), pravé tlačítko na obydlí za války také; zvláštní zapálení obydlí za války se ruší.

Drobnosti z otázek plánu (Martin 9. 12. 2026 k otázce o době plenění: „Omg, proč je tohle
důležité?“ – drobnosti, které plynou z jeho řádků, se mu nepokládají), návrh Clauda:

- **Obilné jámy při nájezdu** – zatím po staru: jámu, kterou útočník najde, vybere do nosnosti na
  konci boje. Jáma jako dům (vyplenit naráz, nezapaluje se) je pozdější
  rozšíření.
- **Zápalné šípy** (stojí šíp z toulce – [luk a šípy](archery.md), Rozhodnutí plánu 16) – dostřel luku (3–60 m), doškový dům chytne hned, jak první střelec
  stojí v dostřelu (bod 9); žádné nové číslo.
- **Plení se až po boji** (bod 1) – plenění uprostřed boje by znamenalo vytahovat muže z boje muž
  po muži.
- **Útok na jinou věc vsi než dům** je nájezd bez plenění (bod 2); jídlo jen z domů, na které hráč
  klikne.
- ~~Kdy si ves hromadu vezme zpět~~ – odpadá, hromada není (bod 7).

## Útok na kostel – rozhodnutí plánu

Plán [`2026-12-10-church-attack.md`](../superpowers/plans/2026-12-10-church-attack.md)
(10. 12. 2026) – jak se řádky 55–57 (kostel a kamenný most) promítnou do hry, obdobou Útoku na dům
(řádky 58–64). Pravidla jsou v [kostelech](churches.md) (Kostel ve válce), ve [válce](war.md)
(Kořist), v [pohromách](disasters.md) (Požár) a v [mostech](bridges.md) (Pravidla – Zničení ve
válce). Volby, které Martin nerozhodl (návrh Clauda, 10. 12. 2026):

1. **Útok na kostel je nájezd na ves** (jako dům – řádek 58) – Útok kliknutím na kostel cizí vsi
   otevře nájezd na jeho ves (v míru začne válku); kostel se plení a zapaluje až po vyhraném boji.
   Lidé zavření v kostele v boji nájezdu nejsou (jsou za zavřenými dveřmi) – bojuje se s nimi jen
   u dveří. Dřív byl klik na kostel Útok na ves.
2. ~~**Prázdný kostel** – dveře nikdo nezavřel: jak ke dveřím dojde první muž skupiny, odnesou naráz
   svíčky a víno na přijímání jako při plenění domu (každý 25 kg u sebe, zbytek na vozy s místem;
   co nepoberou, shoří se střechou), pak střechu zapálí.~~
   – nahrazeno ([building-capture.md](building-capture.md) – Vybavení budovy: prázdný kostel se neplení, svíčky a víno se odvážejí Obchodem).
3. ~~**Jak se zapálí střecha** (řádek 55) – má-li skupina střelce (muže rodu s lukem), zapálí
   střechu zápalnými šípy z dostřelu na střed hlavní lodi, hned jak první střelec stojí v dostřelu
   (jako dům – Útok na dům, bod 9). Jinak jeden muž dojde k nejbližšímu dosažitelnému okraji
   hustého lesa, za 4 h vyrobí žebřík (jako žebřík na hradbu – [opevnění](fortifications.md),
   Přechod hradby), donese ho ke zdi kostela a v taktu příchodu střechu zapálí; naštípání
   a zapálení šindele nemá dobu práce (Martin 9. 12. 2026: „Hodinové zapalování došků je píčovina,
   osmihodinové zapalování šindele také“). Bez lesa na žebřík i bez střelce Útok odmítne kurzorem
   „Není les na žebřík a nikdo nemá luk.“.~~
   – nahrazeno ([building-capture.md](building-capture.md) – Zapálit: střechu šípy či žebříkem jen Útok s Ctrl nebo tlačítko).
4. **Lidé do kostela** (řádek 55) – Vejít jako do domu a do lesa (pravé tlačítko s výběrem na
   vlastní kostel, i lidé ze vsi): jen do kostela vlastní vsi se střechou; vejdou vlastní lidé,
   zajatci zůstanou u dveří (jako u lesa); kolik se jich vejde – otázka 4 níž. Uvnitř je nikdo
   nevidí ani nenapadne Útokem na skupinu (jako les – řádek 45), jedí, co nesou, nečekají (vejít je
   rozkaz) a vyjdou rozkazem Vyjít. Správce kostel nepoužívá (volí obranu, hradiště či les –
   řádek 53, beze změny); ~~NPC velitel kostely nenapadá~~ – nahrazeno ([building-capture.md](building-capture.md) – NPC velitel).
5. **Dveře** (řádek 56) – kostel s lidmi uvnitř má zavřené dveře; útočníci je vyrazí prací jako
   bránu palisády: 12 mužohodin, nejvýš 4 muži u dveří (živí, nezranění, ne zajatci, nebojují),
   práce přibývá po taktech jako při sekání pilíře mostu. Obránci za zavřenými dveřmi práci
   nebrání.
6. **Boj u dveří** (řádek 56) – po vyražení se bojuje jako v boji skupin s hloučky v kostele, ale
   u dveří naráz jeden útočník proti dvěma obráncům (otázka 3 níž – Martin 10. 12. 2026), ostatní čekají – nikdo na ně
   neútočí a oni nikoho. Padne-li, vzdá-li se či uteče muž u dveří, nastoupí další v pořadí
   (útočníci podle pořadí v nájezdu, obránci napřed muži rodu – jako na věž). Vzdání a zajetí jako
   v boji skupin (řádky 39–43). Výhoda úzkého vchodu je jen ta fronta – obránce u dveří nemá žádný
   bonus síly. Vyhrají-li útočníci, odnesou svíčky a víno (bod 2) a zapálí; prohrají-li, jdou domů
   jako po prohraném boji skupin.
7. ~~**Dveře, nebo rovnou střecha** – otázka 2 níž: rozhodne hráč kliknutím. Prázdný kostel vždy
   napřed vyplení.~~
   – nahrazeno ([building-capture.md](building-capture.md) – Kostel: klik kamkoli = dveře, střechu zapálí Ctrl).
8. **Hořící střecha** (řádky 35 a 56) – lidé v kostele vyjdou dveřmi (jako Vyjít), jakmile střecha
   chytne – nikdo neuhoří (oheň sám nikoho nezabije), i když se zrovna bojuje u dveří. Útok
   skupiny pak přejde na ty, kdo vyšli: ozbrojení se brání, neozbrojení se vzdají hned, jak je
   útočníci dostihnou (řádek 43). Svíčky a víno, které útočníci neodnesli, shoří se střechou.
9. **Požár kostela ve vsi** (řádek 34) – ves ho odpočítá následující den: střecha se zřítí vždy
   (řádek 56 – lidé musí ven, dokud se nezřítí; řetěz s vědry chrání jen domy), svíčky a víno kostela shoří
   (vypleněný kostel je už nemá), oheň přeskočí na domy podle vzdálenosti od obrysu kostela jako
   z hořícího domu (hašení domů jako dnes). Náhodný požár kostel nebere (beze změny).
10. **Kořist vosku** – svíčky váží v nosnosti, cestou se nejedí a doma přibudou k vosku vsi. Víno
    je v kořisti už dnes.
11. **Kamenný most** (řádek 57) – Útok na kamenný most odmítne kurzorem „Kamenný most zničit
    nejde.“ (dřív „Kamenný most přesekat nejde.“); pravidla se nemění.
12. **Vyhořelý kostel** – Útok na kostel bez střechy odmítne kurzorem „Kostel už vyhořel.“, Vejít
    do něj „Kostel nestojí.“ (jako u domu).

Otázky plánu – 1, 2, 4 a 5 plynou obdobou z řádků 34, 55–56 a 61 (zásoby podle spotřeby, dům
staví znovu hráč, kapacita kostela), proto návrh Clauda (10. 12. 2026), Martin může změnit;
otázku 3 (nové číslo pravidla) rozhodl Martin 10. 12. 2026:

1. **Kolik svíček a vína je v kostele** (návrh Clauda, 10. 12. 2026 – obdobou řádku 61) – jako
   u domu podle toho, kdo co spotřebuje: v kostele je díl vosku vsi, jaký spálí jeho svíčky ze
   všech svíček vsi, a díl vína, jaký jde na přijímání z přijímání a pití dohromady. Ves má 3 kg
   vosku a 300 l vína, kostel spálí ročně 2 kg vosku, dvorec 1 kg, na přijímání jde ročně 10 l
   a lidé vypijí 290 l → v kostele jsou 2 kg svíček a 10 l vína, zbytek ve dvorci a v domech.
   Víno domů je tak o díl kostelů menší – i při náhodném požáru. Kostel bez kněze nebo bez
   střechy nemá nic.
2. **Dveře, nebo rovnou střecha** (návrh Clauda, 10. 12. 2026 – obdobou řádků 55–56) – rozhodne
   hráč kliknutím: Útok na střechu kostela = rovnou zapálit (lidi vyžene ven, kořist shoří), na
   zeď nebo dveře = vyrazit dveře, boj u dveří, kořist a pak zapálit.
3. **Kolik mužů se u dveří bije naráz** – Martin 10. 12. 2026 na doporučení: „Ok“. Dveřmi projde jen jeden
   útočník a uvnitř na něj čekají dva obránci (jako bránu palisády brání dva); další útočník
   nastoupí, až ten první padne nebo se vzdá – přesila se u dveří neuplatní.
4. **Kolik lidí se vejde do kostela** (návrh Clauda, 10. 12. 2026 – obdobou kapacity kostela) –
   jen tolik, kolik je v kostele míst (kapacita – [kostely](churches.md), Co kostel dává; rotunda
   pro 44 lidí), ostatní zůstanou stát venku u dveří.
5. **Co zbude z kostela po požáru** (návrh Clauda, 10. 12. 2026 – obdobou řádku 34, dům postaví
   znovu hráč) – zdi stojí, ale kostel neslouží (mše, svíčky, přijímání, pohřby na hřbitůvku),
   dokud hráč nedá postavit novou střechu – za práci a dřevo střechy jako při stavbě kostela; kněz
   zůstává ve vsi.

## Útok na dřevěné stavby – rozhodnutí plánu

Plán [`2026-12-10-wooden-fire.md`](../superpowers/plans/2026-12-10-wooden-fire.md) (10. 12. 2026)
– jak se řádky 31–32 (Martin 8. 12. 2026: „zaútočit by mělo jít (teoreticky) na každou stavbu“)
a „Ohrady, ploty, palisáda a ostatní dřevěné stavby přijdou zvlášť“ (Doplnění při 31–35)
promítnou do hry. Pravidla jsou v [opevnění](fortifications.md) (Přechod hradby – Útok na úsek
a bránu), v [pohromách](disasters.md) (Požár), v [dobytku](oxen.md) (Ohrada s přístřeškem)
a ve [štěstí](happiness.md) (Dřevěná modla, Svatyně). Martin 10. 12. 2026 k otázce, zda útočníci
napřed vyhrají nájezd na ves: „Když dá hráč útok na palisádu, tak to znamená jen útok na určitý
úsek. A pak to je tak, že nestřelci se snaží palisádu různými způsoby (podsekání, zapálení,
rozebrání) zničit a střelci jen ostřelují lidi na palisádě“ – z toho plynou body 2–7, otázky
o slámě, době a rozsahu (2–4) odpadly (platí dnešní tabulka Přechodu hradby). Ostatní jsou volby,
které Martin nerozhodl (návrh Clauda, 10. 12. 2026):

1. **Na co** – úsek hradby z polského plotu, palisády a palisády s ochozem (i na koruně valu),
   brána každé hradby, ohrada, modla a svatyně; úsek roštové a komorové hradby podle otázky 5.
   Úsek valu bez hradby nejde (val se neprolamuje – [Prolomení](fortifications.md#prolomení)):
   kurzor „Val se prolomit nedá.“. Humno je mlat bez přístřešku – klik na něj zůstává Útokem na
   ves; plot hřbitova a molo útočník na cizí mapě nevidí – mimo plán. Dvojklik na celé opevnění
   zůstává Útokem na ves. Obydlí, kostel a most beze změny.
2. **Boj u vsi s cílem** (Martin 10. 12. 2026) – Útok na stavbu otevře boj u její vsi jako nájezd
   (v míru první útok začne válku; běží-li už nájezd výpravy na tutéž ves, skupina se přidá se
   svým cílem). Obránci brání jako v nájezdu (na hradbě, výpad – beze změny). Hloučky skupiny mají
   v boji cíl; nic neplení, nikoho neodvádějí, dovnitř nejdou.
3. **Úsek** – díly úseku mezi branami, na který hráč klikl, bez dílu s branou (brána je vlastní
   cíl); obvod bez brány – všechny díly. Díl už prolomený nebo zbořený se nepočítá; nestojí-li
   žádný, kurzor „Úsek už je prolomený.“. **Úsek padne**, až má každý jeho díl hotový průlom –
   dnes průlom 4 m udělá z dílu po boji mezeru (vypálený díl je ohořelý průlom), obyvatelé ho
   přestaví přednostně.
4. **Nestřelci ničí** (Martin 10. 12. 2026 – „podsekání, zapálení, rozebrání“) – na každém dílu
   úseku jedno místo prolomení, nejvýš 4 muži na místo; víc mužů prolamuje víc dílů najednou.
   Postup místa je nejrychlejší z ničících postupů tabulky Přechodu hradby – prosekat, vypálit
   (otepi z hustého lesa či hromad klád vsi do 100 m, dál úměrně déle), odkopat (rozebrání:
   podkopat a vyvrátit kůly), u roštové a komorové podkopat; s valem a vodním příkopem napřed
   zasypat jako dnes. Žebřík a přelezení nic neničí – nepoužijí je. Volba hráče platí, nabízí-li
   ji místo. Kdo místo nemá, stojí u úseku a nastoupí za padlého; bojuje jen s tím, kdo na něj
   nebo na prolamující zaútočí. Prolamují dál, i když má opevnění jinde otvor.
5. **Brána** – místo vrat: prosekat nebo vypálit podle tabulky (brána plotu a závora valu hned);
   vypálená brána zapálí věž (beze změny). Brána padne s hotovým průlomem vrat.
6. **Střelci jen ostřelují lidi na hradbě** (Martin 10. 12. 2026) – neprolamují a dovnitř nejdou;
   dojdou do dostřelu úseku či brány (60 m od nejbližšího místa cíle, venku) a tam stojí; střílí
   na obránce na hradbě a na ty, kdo napadnou prolamující – dnešní volba cíle a střelba. Kdy
   vystřelí a jak se pohnou, přijde s [lukostřelbou](archery.md) (Martin 10. 12. 2026: „o pohybu
   lukostřelce rozhoduje jeho velitel“); tento návrh pravidla střelby nemění. U ohrady a modly
   kryjí nosiče ohně stejně.
7. **Konec** – stavba padla: skupina z boje odejde (jako by ji rozkaz vyvedl), stojí, kde stojí
   její muži, a čeká na další rozkaz – sama nikam nejde. Boj bez dalších skupin skončí ústupem –
   ves dostane ztráty a průlomy jako dnes. Dokud cíl stojí, boj nekončí vítězstvím útočníka –
   utečou-li obránci, muži prolamují dál. Prohrají-li útočníci, nebo skupinu hráč odvolá, jako
   dnes; rozdělaný průlom se do vsi nepíše (jako dnes – jen hotový).
8. **Ohrada** (otázka 6) – doškový přístřešek zapálí muž hned, jak k němu dojde (řádek 32;
   Martin 9. 12. 2026 – bez doby práce): nestřelec do 10 m od přístřešku, živý, nezraněný, který
   zrovna nebojuje. K ohradě jdou jen pěšky průchodem (brod, most, otevřená či prolomená brána,
   průlom); hradbu kvůli ní nepřelézají ani neprolamují. Za zavřenou hradbou kurzor „Ohrada je za
   hradbou.“ (napřed Útok na bránu nebo úsek), za vodou „Ke stavbě se nedá dojít.“; zavře-li se
   brána v boji, muži stojí před hradbou a útok skončí bez zapálení. Ohrada shoří celá i s pleteným
   plotem: následující den zmizí jako po pádu, voli a koně čekají bez ohrady (hotová ohrada
   s místem je přijme), stáda krav, ovcí a koz zůstanou, rozestavěné rozšíření a rádlo zmizí s ní;
   oheň přeskočí na obydlí jako z hořícího domu (řádek 34). Dobytek odhání jen nájezd (beze změny).
9. **Modla a svatyně** (otázka 7 – Martin 10. 12. 2026: „Podetnout“) – muži modlu podetnou
   sekerou, nevypalují: stejná práce jako prosekat plot (2 mužohodiny, nejvýš 4 muži; návrh
   Clauda); u svatyně jen modla uprostřed okrsku, příkop zůstane. Zmizí jako po pádu (padlá modla
   leží jako zbytek, ze svatyně zbude příkop), štěstí přestanou dávat; znesvěcení se nepočítá –
   to je o tom, co zbourá vlastní rod.
10. **Kronika a upozornění** – „Nepřítel prolomil palisádu.“ / „… polský plot.“ / „… hradbu.“
    (roštová, komorová), „Nepřítel prolomil bránu.“ / „Nepřítel vypálil bránu.“, „Nepřítel
    zapálil ohradu.“, „Nepřítel podťal modlu.“ / „… svatyni.“; upozornění vlastníka bez tečky.
    Přeskok na domy jako dnešní požár. Zápis nájezdu beze změny.
11. **Kořist a zajatci** – žádná kořist (dřevěné stavby nic nedrží); boj končí ústupem, vzdaní
    obránci jako dnes při ústupu útočníka.
12. **Tažení, NPC a správce** – tažení ani NPC velitel cíl stavby nemají; správce dřevěné stavby
    zvlášť nebrání (jen boj vsi); obrana mostu správcem (řádky 36–38) se na ně nevztahuje.

Otázky 5 a 6 jsou návrh Clauda s doporučením (oznámeno Martinovi 10. 12. 2026; plán s ním počítá,
dokud Martin neodpoví); 7 rozhodl Martin:

5. **Roštová a komorová hradba – dá se její úsek zničit?** (návrh Clauda) Hoří jen její brána;
   tabulka pro zeď nabízí jen podkop – 480 mužohodin na místo (se 4 muži 5 dní, komorová
   7,5 dne), žebřík nic nezničí. Doporučení: ano, podkopem podle tabulky – stejné pravidlo jako
   u palisády, jen pomalejší; úsek valu bez hradby nejde, humno ne.
6. **Ohrada s voly – co se stane?** (návrh Clauda) Doporučení: shoří celá i s pleteným plotem; voli
   a koně utečou do vsi a čekají bez ohrady, dokud je nepřijme jiná ohrada (jako voli osadníků);
   oheň je nezabije. Ohradu za vodou nebo za zavřenou hradbou zápalnými šípy nezapalují (střelci
   jen ostřelují lidi) – muži k ní musí dojít, takže hráč napřed dá Útok na bránu nebo úsek.
7. **Modla a svatyně – jak je muži zničí?** – Martin 10. 12. 2026: „Podetnout“ (bod 9).

## Zajetí, les a dobytek – rozhodnutí plánu

Plán [`2026-12-08-captives-forest-herds.md`](../superpowers/plans/2026-12-08-captives-forest-herds.md)
(8. 12. 2026) – jak se řádky 39–54 promítnou do hry. Pravidla jsou v [válce](war.md) (Vzdaní,
zajetí a výkupné; Ztráty; Kořist; Varování) a v [lese](forest.md) (Hustý les). Volby, které Martin
nerozhodl (návrh Clauda):

1. **Zajatec zůstává člověkem své vsi** – žije dál v ní jako člověk v zajetí (jako dnes zajatí
   muži rodu); manželství, nástupnictví a výkupné se nemění. Odvedení hned po nájezdu odpadá –
   každý vzdaný je zajatec (řádek 39); ves ho ztratí až smířením (řádek 41), prodejem nebo smrtí.
2. **„Domů“ zajatce** = do vsi věznitele (vsi skupiny, se kterou jde); do své vsi jde jen sám
   (3 dny bez rozkazu, útěk z domu).
3. **Zajatec, který jde domů sám, přestane být jednotkou věznitele** a přejde k lidem svého hráče –
   věznitel ho smí dohnat a napadnout; neozbrojený se hned vzdá znovu. Kupec bez domova odejde ze
   světa (jako přeživší kupci karavany).
4. **Ozbrojený** = muž rodu a muž v letech obránce (dnešní síla obránce „muž“); kupci a honáci
   karavany se brání silou vesničana se zbraní, jsou tedy ozbrojení. Neozbrojení: ženy, děti, staří.
   Pod 50 zdraví se vzdá i muž rodu – los 80 % v bezvýchodné situaci odpadá; jezdec s volnou cestou
   dál uteče, poslední muž rodu doma se nevzdá nikdy ([válka](war.md) – Ztráty). Vzdaný se k bodu
   zlomu skupiny počítá jako padlý a raněný – je to ztráta (Úloha 3 plánu).
5. **Zabít zajatce** = Útok na vlastního zajatce (řádek 40): padne bez boje, jeho ves se to dozví
   jako o padlém.
6. **Zajatec nesmí** útočit, hlídat (Stráž), sedlat, hnát dobytek (není pasák) ani hlídat jiného
   zajatce. Smí jít, kam ho hráč pošle, a vejít se skupinou do domu i do lesa.
7. **Zajatec venku jí** jako ostatní lidé skupiny (řádek 4); ve vsi ze zásob (řádek 42). Jí, co
   u sebe nese (zajatý útočník své jídlo, zajatý obránce nic), pak z kořisti a vozů skupiny; z vesnic
   si nebere a hlad ho nevyžene (návrh Clauda).
8. **Výkupné, mír a poprava zůstávají** (Martin zrušil jen Pobít / Odvést / Nechat / Propustit):
   jednání o výkupném a mír zajatce propustí jako dnes (cesta výpočtem dnů – bod 14 v Bodech
   k rozhodnutí); Popravit v panelu dvorce zůstává. Výkupné jen za zajatce v domě věznitele.
9. **Prodej pohana** (řádek 41): tlačítko Prodat u zajatce-pohana v panelu dvorce – zajatec odejde
   s kupci za cenu otroka, jeho ves ho ztratí jako prodaného (manžel ovdoví – [obchod](markets.md),
   otroci).
10. **Smíření** počítá rok ode dne zajetí; zajatec venku se smíří až v domě. Pohan se usadí jako
    otrok, křesťan svobodný v domě, kde bydlí.
11. **Starší zajatci** (z tažení, bez skupiny) bydlí ve dvorci, jedí ze zásob a pracují pro ves jako
    každý zajatec ve vsi (řádek 42), neutíkají a nesmíří se – dožijí po staru (je jich jen pár
    v testovacím světě). Práce i pro ně – návrh Clauda 9. 12. 2026: zajatec ve dvorci, který jí
    a nepracuje, ve hře nedává smysl.
12. **Les jako budova** – les je souvislá oblast hustého lesa mapy; skupina vejde na okraji lesa
    nejblíž místu kliknutí, kam dojde. Počet uvnitř vidí jen majitel lidí (řádek 45 – nikdo jiný je
    nevidí). Při stavbě (Úloha 10, návrh Clauda): vejít je rozkaz – skupina v lese nečeká 3 dny
    a stojí, dokud ji hráč nevyvede; zajatci vejdou jen se svými strážci (sami u lesa zůstanou)
    a zajatci, které strážci v lese nechají, jsou ponechaní lidé (řádek 51); z lesa ven nikdo
    nevidí; komu hra dá cíl jinak než rozkazem (dezerce, konec služby), napřed z lesa vyjde.
13. **Kusy dobytka nemají věk** – mimo ves jsou to dospělé kusy, ves je při návratu přičte jako
    dospělé; kusy z kořisti nájezdu jdou za prvním, kdo kořist nese, jako dnes stádo (jeho skupina
    je pasák).
14. **Stádo bez pasáka** = kusy, u kterých není živý člověk, který by nebyl zajatec; vrací se do
    vsi, odkud kusy jsou; ze zaniklé vsi stojí, dokud si je někdo nevezme.
15. **Útok na stádo** se nepřidává – stádo si cizí člověk vezme, když přijde (řádek 49).
    Při stavbě (Úloha 13, návrh Clauda): „nejblíž“ a „přijde k němu“ znamená do **10 m** (`HERDS.herderM`);
    stádo si vezme jen člověk, který u něj stojí (kdo jde kolem, ne – jinak by pasák, který právě
    odešel, stádo hned vzal zpět); stádo bez pasáka se vrací po **3 dnech** (`HERDS.strayHomeDays`,
    řádek 49). Kusy ze vsi jdou jen s lidmi ze vsi – ves je vydá hned při rozkazu (napřed dospělé),
    nikdo z výběru u dvorce do 10 m – ves je dostane zpět.
16. **Boj bez varování** (návrh Clauda 9. 12. 2026): při otevření boje u vsi platí totéž pravidlo
    správce jako při varování (řádek 53) – ves s aspoň 1,5× sílou nepřítele se brání, slabší utíká
    (do útočiště, jinak do lesa; bez lesa se při přesile vzdá). Výchozí postoj „útěk“ zmizel s postojem
    vsi (řádek 52).
17. **Silná ves, která se brání** (návrh Clauda 9. 12. 2026): ozbrojení muži zůstanou, neozbrojení
    (ženy, děti, staří) jdou do nejbližšího hustého lesa **i s dobytkem** – pasák je nejbližší člověk
    (řádky 47–48), dobytek do lesa smí (řádek 46); bez lesa zůstanou doma a brání svůj dům. Platí při
    varování (útěk správce) i při otevření boje.
18. **Jedna míra síly** (návrh Clauda 9. 12. 2026): správce měří síly vsi a nepřítele stejně jako
    NPC velitel – součtem síly lidí v boji (muž rodu podle zkušenosti a koně, vesničan 0,4), ne
    počtem mužů.
19. **Cizí stádo bez pasáka** (návrh Clauda 9. 12. 2026, řádky 49 a 54): člověk jiného hráče, který
    u stáda bez pasáka stojí do 10 m, si ho vezme – kusy jdou za ním, jako by k němu přišel vlastní
    člověk. Stádo u nového majitele je jeho: zůstane-li zase bez pasáka, vrací se po 3 dnech do vsi
    toho, kdo si ho vzal, ne do vsi, odkud ho kdysi vyhnali. Stejně jako u vlastních lidí si ho vezme
    jen ten, kdo u něj stojí; stádo, které už samo jde domů, si cizí nevezme (vidí ho jen stát).
    Přijdou-li dva naráz, stádo vezme ten, kdo byl první.

Pobít / Odvést / Nechat u kořisti nájezdu (řádek 10) i karavany (Rozhodnutí plánu – Kupci se brání)
nahrazuje řádek 40: vzdaní jsou zajatci.

**Otázky plánu rozhodl Martin 8. 12. 2026** (řádky 50–54):

- **Hlídka u domu** je obyčejná Stráž, bez zvláštní vzdálenosti a bez zvláštního čekání – „Hlídka
  funguje stejně jako jakákoliv jiná hlídka ve hře“ (řádek 50).
- **Kolikrát zajatec utíká** – po 3 dnech jako každý ponechaný člověk, ne každý den; chycený je zase
  zajatcem a 3 dny běží znovu – „Ne, zkouší odejít po třech dnech“ (řádek 51).
- **Kdy lidé vyjdou z lesa** – postoj vsi se ruší, z lesa je vyvede hráč, za nepřítomného správce den
  po odchodu nepřítele z mapy – „Ves bude řídit hráč (správce) ten rozhodne, co se bude dít. Postoj
  vsi zrušíme“ (řádky 52–53).
- **Stádo s pasákem** – cizí se stane pasákem jen u stáda bez pasáka, pasáka je třeba napřed zahnat,
  zajmout nebo zabít – „Ano“ (řádek 54).

## Obrana mostu – rozhodnutí plánu

Plán [`2026-12-10-bridge-defence.md`](../superpowers/plans/2026-12-10-bridge-defence.md)
(10. 12. 2026) – jak se řádky 36–38 (obrana mostu, když hráč nehraje) promítnou do hry. Martin 8. 12. 2026: „To je na uvážení správce - jestli most nemá taktickou nebo strategickou hodnotu, tak
bude jednodušší postavit ho pak znovu než riskovat životy při jeho obraně“ (řádek 36); „No v boji
má most hodnotu podle toho, jestli se očekává, že po něm přijdou posily nebo je důležitý pro útěk“
(řádek 37); „Ano“ k návrhu Clauda, že správce most s hodnotou brání, jen když má aspoň 1,5× sílu
sekáčů, jinak ho nechá padnout a postaví znovu (řádek 38). Pravidla jsou v [mostech](bridges.md)
(Zničení ve válce), ve [výjezdu vojvody](lord-control.md) (Nebezpečí 1 – výpad od 1,5× síly, jen
po své mapě), ve [vazalství](vassalage.md) (Svolání, Ochrana vojskem) a u [správce](steward.md)
(Ostatní stavby – Přeseknutý most). Volby, které Martin nerozhodl a které plynou obdobou z řádků
36–38, 52–53 a z výpadu obránců (návrh Clauda, 10. 12. 2026):

1. **Kdy správce rozhoduje** – jakmile ves o cizí skupině ví (varování – řádek 9: na skupinu,
   která na ni útočí, ves reaguje vždy) a skupina má Útok na její dřevěný most, i když muži k pilíři
   teprve jdou – rozhodnutí až u sekání by obránce poslalo pozdě. Jednou za výpravu útočníka a most.
   Rozhoduje ten, kdo za ves rozhoduje při varování: hráč u hry nic (pošle muže sám rozkazem
   Útok), bez hráče správce; odejde-li hráč během sekání, rozhodne správce hned.
2. **Hodnota – útěk** (řádek 37 „důležitý pro útěk“): most má hodnotu, vede-li přes něj nejkratší
   cesta pochodu (most stojí) od branky dvorce k okraji mapy ve směru hradiště, kam by správce lidi
   odvedl, nebo k nejbližšímu dosažitelnému hustému lesu (řádek 53). Vede-li kratší cesta brodem,
   přes most nevede. Ves s vlastním útočištěm (nikdo z ní neutíká) a ves bez dvorce hodnotu útěku
   nemá.
3. **Hodnota – posily** (řádek 37 „očekává, že po něm přijdou posily“ – svolaní vazalové, pomoc
   pána): posily se čekají, když (a) do vsi běží Svolání, na které vazal ještě neodpověděl (nese
   ho posel, nebo ho vazal už má), (b) svolaní muži jsou na cestě do vsi – poslaní i vedení
   vazalem, kteří ještě nedošli, (c) muži Ochrany vojskem od pána jsou na cestě do vsi. Přijdou po
   mostě, vede-li cesta od branky dvorce k okraji mapy ve směru, odkud jdou (sídlo vazala, ves,
   ze které muži vyšli, místo skupiny na mapě světa), přes most; u skupiny, která už stojí na mapě
   vsi, cesta od jejího místa k brance.
4. **Riziko** (řádek 38) – sekáči jsou živí lidé skupin útočníka s Útokem na ten most (i ti, kdo
   k němu teprve jdou); obránci jsou ozbrojení muži vsi, kteří jsou doma – hosté z Ochrany vojskem
   a služby brání dál ves. Obě strany mají sílu v boji jako při varování (řádek 53); správce brání,
   mají-li obránci aspoň 1,5× sílu sekáčů – týž poměr jako výpad obránců a řádek 53.
5. **Kdo jde** – právě ti obránci, jejichž sílu správce měřil; ženy, děti a staří ne. Kdo dnes
   odešel s útěkem nebo jako posel, padl nebo bojuje u vsi, mezi obránce nepatří. Ves, která utíká
   celá (slabší než nepřítel – řádek 53), muže doma nemá – most nebrání.
6. **Jak brání** – správce předá obránce hráči vsi jako novou skupinu (jako útěk do lesa – lidé
   jsou na mapě skupinou hráče): vyjdou od branky dvorce s Útokem na skupinu sekáčů s nejvíc živými
   lidmi. Boj skupin jako při ruční obraně (řádek 7); po boji jdou na další cíl jako každá útočící
   skupina, za okraj mapy nepronásledují (výpad – jen po své mapě). Hráč je smí kdykoli převzít
   rozkazem – pak jsou jako každá jeho skupina.
7. **Jídlo** – obránci jsou na své mapě: nic nenesou, ves je živí doma.
8. **Návrat** – den po odchodu nepřítele z mapy jdou domů (řádek 53); dřív jen při bodu zlomu
   nebo po 3 dnech bez rozkazu jako každá skupina (řádek 6). Odejdou-li sekáči nebo padne-li most
   dřív, než obránci dojdou, jejich útok skončí a stojí.
9. **NPC ves** most nebrání – její muži nemají na mapě vlastní skupiny (jako útěk do lesa, kde
   NPC ves jde po staru); stavba znovu (bod 10) platí i pro ni, má-li zapnutého správce.
10. **Nechá padnout a postaví znovu** (řádek 36 „bude jednodušší postavit ho pak znovu“, řádek 38)
    – zapnutý správce postaví přeseknutý dřevěný most znovu na témže místě (tytéž konce) jako
    každou svou stavbu: cena předem, ve svůj den, až ves není na útěku; jednou za most – zruší-li
    hráč stavbu, správce ji neopakuje. Platí i pro most, který se uhájit nepodařilo. Most stržený
    povodní nebo obráncem (Strhnout) ne.
11. **Tažení** most sekat neumí (rozkaz Zapálit most zanikl, tažení zaniká – řádek 1); rozhoduje
    se jen o skupinách na výpravě.

## Obchod skupiny ve vsi (Martin 11. 12. 2026)

Martin 11. 12. 2026 (k jídlu od vsi jiného vazala téhož pána): „Ano, ale můžu si jídlo od bořivoje
koupit“; k návrhu Clauda „tlačítko Obchod v panelu skupiny jako výprava na trh, platí tím, co nese“:
„Ano. Ale skupinka sebou žádné mince mít nemusí, obchod mincemi se bude brát jako bezhotovostní
a příslušná částka za nákup se akorát dečte z majetku mého rodu“.

1. **Kde:** skupina (nebo hlouček) stojí na mapě vsi, se kterou její rod není ve válce – vsi
   vlastního rodu, pánů a vazalů po stromu jídlo dávají zdarma (bod 22), obchodovat smí i s nimi.
2. **Jak:** v panelu skupiny tlačítko Obchod – stejné Dáš / Dostaneš jako výprava na trh, za ceny
   té vsi toho dne; obchod proběhne hned po potvrzení (návrh Clauda – skupina na tržní den nečeká).
   Ves prodá jen to, co nabízí na trhu (nad vlastní potřebu), a koupí, co na trhu kupuje.
3. **Čím platí:** zbožím, které skupina nese (kořist, jídlo, náklad vozu), a **mincemi bez hotovosti**
   – skupina mince nenese; částka se odečte z mincí rodu: napřed z domovské vsi skupiny, nestačí-li,
   z dalších vsí rodu (návrh Clauda – mince má ves, ne rod). Prodávající ves dostane mince do svých.
   Mince, které skupina za prodej dostane, jdou stejně do domovské vsi.
4. **Kam koupené:** jídlo do jídla lidí skupiny, ostatní do toho, co nesou (nosnost jako kořist,
   bod 10), a na vůz skupiny; co se nevejde, koupit nejde (důvod u kurzoru).
5. **Rozhoduje hráč:** hra sama za skupinu nenakupuje (mince rodu neutrácí bez hráče).

### Rozhodnutí plánu (návrh Clauda)

Martinova slova jsou jen v citátech výše; tohle jsou volby, které nerozhodl, nebo technika.
Plán: `docs/superpowers/plans/2026-12-11-group-trade.md`.

1. **Příkaz a čas:** Obchod je příkaz `trade` stojící skupině (hloučku bez rozkazu, bez boje, mimo
   dům a les), který se zapíše jako záměr výpravy a provede v nejbližším taktu – stejná dráha jako
   ostatní rozkazy, takže sdílí zámek výpravy a výsledek je stejný po jednom i po sedmi taktech.
   Hráč nečeká na tržní den ani na cestu, ale odpověď nepřijde v téže HTTP odpovědi: výsledek
   přijde jako upozornění (obchodovala / obchod se nepovedl) a zboží se ve skupině objeví po taktu.
2. **Co se obchoduje:** zboží, které skupina unese (`carryKg` > 0) kromě lidí, dobytka, koní, vozů,
   zlata, mincí a sena (skupiny píci nepotřebují). Prodat smí **kořist**, **náklad** (karavana,
   vůz) i **jídlo na cestu** (`foodKg`): je to rozhodnutí hráče, hra nepřidává mez navíc (Martin 13. 11. 2026 – žádné vlastní meze; rozhodnutí návrhu Clauda 11. 12. 2026, Martin smí vetovat);
   skupina, která prodá jídlo, pak hladoví – hlad je důsledek volby. Koupit smí cokoli ze
   seznamu; koupené jídlo jde do jídla lidí.
3. **Mince bez hotovosti:** částku počítá krok výpravy ze stavu vsí rodu ke konci předchozího dne,
   napřed domovská ves, pak ostatní podle id; nestačí-li **součet** mincí rodu, obchod se
   neprovede. Utratila-li ves mince mezitím, ubere se nejvýš, co má; zbytek se nepřičte nikomu
   a prodávající dostane celou částku (rezervace mincí se nezavádí). Obchody téže výpravy, které
   vsi ještě nezapsaly, se od jejich stavu odečtou (nabídka hostitele, jeho mince i mince vsí
   rodu) – týž den se tytéž zásoby nekoupí dvakrát ani tytéž mince neutratí dvakrát (oprava po
   recenzi 16. 12. 2026, návrh Clauda – zachování zboží a mincí).
4. **Mince hostitele:** za zboží skupiny platí ves **ze svých mincí** nejvýš do jejich zásoby
   (návrh Clauda 11. 12. 2026, Martin smí vetovat – zrcadlo bezhotovostního nákupu; jinak by
   skupina kořist nikde neprodala a mince za prodej by nikdy nevznikly). Nemá-li na celý prodej,
   obchod se odmítne („Ves nemá čím zaplatit.“) a hráč vezme méně zboží nebo zboží za zboží.
   Platí jedna cena dne: prodej skupiny se započítá proti nákupu, nákup nad prodej zaplatí rod,
   prodej nad nákup zaplatí ves.
5. **Cena a zaokrouhlení:** cena zboží = cena trhu hostitele × hladina trhu (`coinPriceOf`),
   stejná pro prodej i nákup. Platí-li rod, rozdíl se zaokrouhlí **nahoru** na celé mince (ve
   prospěch vsi), platí-li ves, **dolů** (nikdo neprodá pod cenou). Zboží v kg se dělí, kus je
   celý. Prodej, za který by ves po zaokrouhlení nedala ani minci, a skupina nic nekupuje, se
   neobchoduje.
6. **Co ves prodá a koupí:** to, co nabízí a shání na trhu (`marketStance` – nabídka nad vlastní
   potřebu a pojistku obilí); ves v hladu neprodá obilí. Bez nabídky a poptávky: „Ves nic
   nenabízí.“. Hráč vidí jen to, co ukazuje trh, zásoby vsi nad to ne.
7. **S kým:** ves na mapě hloučku, jejíž rod není ve válce s rodem výpravy; ves bez hráče (NPC rod)
   obchoduje jako ostatní; vlastní ves rodu, vsi pánů a vazalů také – napřed ale doplnění zdarma,
   Obchod je navíc. Platí-li rod a hostitelem je ves rodu, ves neplatí sama sobě (přesun mincí
   uvnitř rodu, součet mincí zůstane nula).
8. **Omezení skupiny:** stojící hlouček bez útoku a bez vstupu do domu či lesa; zajatci, dezertéři
   a skupiny s NPC velitelem neobchodují; dva hloučky na téže mapě obchodují každý zvlášť. Domovská
   ves hloučku je ves jeho prvního člena; mince rodu se berou z vsí téhož hráče.
9. **Nosnost a vozy:** jídlo napřed do jídla lidí (nejvýš jejich volné místo), zbytek a ostatní
   zboží jako kořist do nosnosti lidí a vozů, kusové a cizí druhy do nákladu; nevejde-li se celý
   nákup, odmítne se **celý** („Skupina to neunese.“). Prodané se skládá z nosičů v opačném
   pořadí (poslední naložené první); prodá-li skupina jídlo na cestu, ubude z jídla lidí.
10. **Kronika a upozornění:** hostitel i domovská ves dostanou zápis do kroniky (prodané a koupené,
    mince, protistrana; hostitel nedostane jméno hráče, jen ves a rod); domovské vsi, které jen
    zaplatily, jednu větu „Rod platil za obchod skupiny … mincí.“. Hráč dostane upozornění
    s přehledem, nebo větu důvodu odmítnutí.
11. **Rozhodnutí hráče:** hra za skupinu nikdy nenakupuje a nic nenabízí; správce skupiny
    neovládá. Obchod nespotřebuje herní čas skupiny – po něm stojí a čeká na rozkaz.
12. **Mince z kořisti:** mince nesené z přepadené karavany jsou kořist, ne mince rodu – obchod je
    nepoužije jako platbu ani nepřičte (domů jdou s kořistí jako dosud). Skupina „nemá mince“
    ani po loupeži (Martin 11. 12. 2026: „skupinka sebou žádné mince mít nemusí“).

Otevřené otázky nejsou – obě (jídlo na cestu, mince hostitele) jsou rozhodnuté v bodech 2 a 4
(návrh Clauda 11. 12. 2026, Martin smí vetovat).

## Body k rozhodnutí

| #   | Bod                    | Návrh Clauda                                                                                                                                                                                    | Dnes v rozporu                                                              |
| --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | Tažení jako stroj      | Zaniká – útok na ves je rozkaz Útok skupině vedené ve scéně; panel Vojsko a mapa tažení zmizí (odhad síly v panelu výběru)                                                                      | Martin 2. 11.: panel Vojsko textový, bez mapy                               |
| 2   | Na co Útok             | Na člověka nebo skupinu v dohledu, hlídku, vojsko NPC, stavbu a lidi cizí vsi, zvíře                                                                                                            | Družina dnes neútočí (návrh Clauda lc:51, :196)                             |
| 3   | Kdo smí                | Kdokoli od 12 let jako výprava; síla v boji podle člověka jako u obránců (muž rodu s lukem, vesničan 16–44 · 0,4, ostatní · 0,1); nábor dobrovolníků a nucených odpadá – hráč bere, koho vybere | Vojsko jen muži 16+ / 16–44, dobrovolníci a nucení (Martin 18. 10., 2. 11.) |
| 4   | Jídlo                  | Jí doma jako výprava; zásoby, obrat a dezerce z hladu odpadnou                                                                                                                                  | Martin 13. 11. zásoby výjezdu „píčovina“ × 2. 11. „Ano“ zásobám tažení      |
| 5   | Mráz a píce            | Bez mrazu a píce jako výprava                                                                                                                                                                   | Vojsko mrzne (war.md – Zima)                                                |
| 6   | Bez rozkazu, bez hráče | Po dojetí stojí, po 3 dnech bez rozkazu domů; v boji bojuje do bodu zlomu (30 % útok, 45 % obrana), pak domů; zástupce a rozpad odpadnou                                                        | Tažení bez hráče přes den – zástupce, jinak rozpad (Martin 2. 11.)          |
| 7   | Velení                 | Každý člověk jako jednotka v 0 A.D.; padne-li vojvoda, hráč řídí dál, kdo zbyl                                                                                                                  | Výprava bez vojvody jde sama domů; tažení – hráč živě jen svého muže        |
| 8   | Válka                  | Začne prvním útokem na lidi, stavby nebo hlídku cizího rodu (přepadení); skupina smí i na mapu rodu ve válce                                                                                    | Kód ji začíná už vysláním tažení; výprava na mapu ve válce nesmí            |
| 9   | Varování vsí           | Ves reaguje (posel, evakuace, obrana) na cizí skupinu, která na ni zaútočí, a ve válce na každou skupinu nepřítele v dohledu; návštěva v míru se neohlašuje (Martin)                            | Dnes reaguje jen na tažení                                                  |
| 10  | Kořist a zajetí        | Při útoku na ves jako dnes tažení (jídlo, dobytek, lidé – Pobít / Odvést / Nechat, šlechtici na výkupné), nosnost 25 kg na člověka                                                              | Výprava nenese nic                                                          |
| 11  | Koně                   | Fyzičtí koně jako výprava (jezdí vojvoda a synové); jezdec v boji síla × 1,5                                                                                                                    | Vojsko má koně jen jako příznak                                             |
| 12  | Víc vsí a vazalové     | Skupina je z jedné vsi; hráč smí vést víc skupin z víc vsí naráz; svolaní vazalové pošlou své skupiny a vede je hráč                                                                            | Tažení skládá víc vsí a vazaly přes shromaždiště                            |
| 13  | NPC                    | NPC velitel dává rozkazy téže skupině (útoky NPC dál fungují)                                                                                                                                   | NPC velitel je uvnitř tažení                                                |
| 14  | Rozsah                 | Cesty bez chůze (karavany, trh, zásilky, robota, stěhování, zajatec) zůstávají výpočtem dnů (Martin 5. 12.); evakuace a posel zůstávají volbou v panelu obránce                                 | –                                                                           |

Obchod skupiny ve vsi (11. 12. 2026): rozhodnutí plánu jsou v sekci „Obchod skupiny ve vsi“ výše
(Rozhodnutí plánu, body 1–12).

## Postup (návrh Clauda)

Velká přestavba (dva stroje stavu, tabulky, workery, rozhraní – odhadem plán o 15–20 úlohách).
Napřed rychlý krok, který dá testerům Útok hned: **Útok pro dnešní výpravu** (body 2, 6–8, boj
z tažení) – tažení zatím zůstane vedle; potom převést tažení na skupinu (body 1, 3–5, 9–13)
a panel Vojsko zrušit.

## Navazuje

[Výjezd vojvody](lord-control.md), [výpravy](expeditions.md), [válka](war.md),
[hlídky](patrols.md), [lov](hunting.md), [cesty mezi vsemi](travel.md).

## Doplnění 10. 12. 2026 – vozy u hustého lesa (návrh Clauda)

Podle bodů 44, 46 a 49 (lidský smysl – Martin 7. 12. 2026: berlička kódu, která ve hře nedává smysl,
je chyba). Dnes skupina s vozem na rozkaz do hustého lesa zastaví celá na louce a do lesa nevejde
nikdo – ani lidé.

- **Lidé vejdou, vozy zůstanou na kraji:** skupina s vozy (vůz, dvoukolák, spřežení) dojde k okraji
  hustého lesa; lidé (i dobytek s pastevci, bod 46) do lesa vejdou, vozy se spřežením zůstanou stát
  na nejbližším místě mimo hustý les. ~~Lidé si z vozů vezmou zásoby, co unesou (bod 46), zbytek
  nákladu zůstane na voze.~~ **Lidé vůz vynosí** (Martin 10. 12. 2026: „Ať odnosí do lesa z vozu
  všechno co jde“): chodí mezi vozem a lesem, dokud vůz není prázdný; spřežení (voly, koně) vypřáhnou
  a odvedou do lesa jako dobytek (bod 46 – návrh Clauda). Na kraji zůstane prázdný vůz.
  **Vůz bez tažných zvířat nikdo cizí neodvede** (návrh Clauda 10. 12. 2026) – dokud k němu někdo
  nepřivede spřežení, stojí; vlastní lidé ho po výstupu z lesa znovu zapřáhnou.
- **Vůz bez vozky** stojí, kde zůstal (spřežení se samo domů nevrátí); kdokoli k němu přijde, stane se
  jeho vozkou a smí ho odvést – jako stádo bez pasáka (bod 49). Vlastní lidé, kteří z lesa vyjdou,
  vůz zase vezmou.
- Útěk vsi do lesa při varování vozy neveze (vozy zůstanou doma) – beze změny.

Podrobnosti (návrh Clauda 10. 12. 2026):

- Lidé jdou po svých k nejbližším dveřím lesa a vejdou jako vždy; vůz stojí tam, kam dojel (kraj
  hustého lesa, kam smí). ~~Z vozu si každý nezraněný vlastní člověk vezme jídlo a kořist do své nosnosti
  (muž 25 kg společně s tím, co už nese), zbytek zůstane na voze.~~
- **Vynášení** (návrh Clauda 10. 12. 2026): každá cesta = každý nezraněný člověk 25 kg od vozu ke
  dveřím lesa a zpět (chůze jako jinde, tam i zpět); cest je tolik, kolik je třeba, aby se vynesl
  všechen náklad (jídlo i kořist). Kdo už je v lese, náklad nese dovnitř; dokud se nosí, lidé u vozu a
  u dveří jsou venku – vidí je a smí je napadnout. Přijde-li nepřítel a lidé zalezou, co nevynesli,
  zůstane na voze (a vůz s tím odvede, kdo k němu dojde). Spřežení vypřáhnou na první cestě a vejdou
  s nimi. Vynesené jídlo jedí lidé v lese (jako zásoby, které si nesli). **Po výstupu z lesa** (návrh
  Clauda 10. 12. 2026): nikdo nenese víc než svou nosnost (25 kg); co je nad ni, naloží na vlastní vůz
  u dveří (do nosnosti vozu, kořist před jídlem) – ~~okamžitě, bez chůze~~ **po cestách jako při
  vynášení, jen opačným směrem** (návrh Clauda 11. 12. 2026): každá cesta = každý nezraněný člověk
  25 kg ode dveří lesa k vozu a zpět (chůze jako jinde, tam i zpět), cest tolik, kolik je třeba; dokud
  se nakládá, hlouček stojí venku u dveří (vidět, napadnutelný) a výprava se nehýbe dál; boj nebo nový
  rozkaz nakládání přeruší a co se nenaložilo, zůstane v lese (ztráta); spřežení se zapřáhne až
  na konci. Vůz mezitím odvedl cizí nebo je plný – zbytek zůstane v lese (ztráta). Vůz s nevynesenou
  částí po přerušení zůstává vypřažený.
- Vlastní lidé vůz vezmou, když vyjdou z lesa a stojí do 10 m od vozu nebo od dveří lesa, kam vešli
  (jako pasák u stáda); kdokoli vlastní, kdo k vozu přijde na 10 m, ho vezme taky.
- Vůz bez vozky nevidí, nevaruje a výprava kvůli němu nečeká ani se nevrací; sám domů nejde ani po
  dnech (na rozdíl od stáda, bod 49 – spřežení se samo nevrátí). Výprava, jejíž lidé jsou doma, ale vůz
  stojí venku, trvá, dokud si vůz někdo nevezme.
- Cizí vůz bez vozky odvede, kdo k němu dojde – i cizí výprava (bod 49 „kdokoli k němu přijde“,
  návrh Clauda 10. 12. 2026): stejnou cestou jako cizí stádo bez pasáka (`journey-herd-claim.ts` –
  fakta o stojících vozech pro cizí výpravy a nárok po pohybu taktu); vůz i s nákladem a spřežením
  přejde do výpravy, která ho vzala, a s ní do její vsi jako kořist.
- Podrobnosti odvedení (návrh Clauda 10. 12. 2026): vůz si vezme stejný nárok jako stádo – jednou,
  první v pořadí, vlastní lidé, kteří vůz vzali dřív, ho cizímu nedají. Původní ves o vůz (i se
  spřežením) přijde hned při předání, náklad (jídlo a kořist na voze) jde s vozem. Původní výprava,
  které po odvedení nezbyl nikdo ani nic, končí. Kořist vozu v cizí výpravě: jídlo a uloupené jídlo
  přijdou domů do vsi jejích lidí jako vlastní náklad, vůz samotný ves dostane ~~jako nový (stáří
  se nepřenáší)~~ i s jeho stářím (vůz se odvedením neomladí – oprava 10. 12. 2026, návrh Clauda). Odvedený vůz se dá odvést znovu stejným pravidlem.

Doplnění při Úloze B13 (11. 12. 2026, návrh Clauda – body 16–19 rozhodl Martin 6. 12. 2026, ostatní
jsou volby, které Martin nerozhodl, nebo technika; plán `docs/superpowers/plans/2026-12-11-peace-pledge.md`):

1. **Kdo je kdo.** Útočník je rod výpravy, napadený rod cíle. Druh útoku rozliší jedno místo při
   doručení boje: **cizí** (`outside` – žádný společný pán), **vazalé téhož pána** (`fellows` –
   slib míru), **uvnitř rodu** (`inside` – hlava rodu napadla vojvodu jiné vsi rodu) a **vlastní
   ves hráčova muže** (`own` – boj bez války, jako dosud). Vojvoda jiné vsi rodu je NPC (seniorate.md).
2. **Hrana „hlava rodu – vojvoda vsi rodu“** (bod 19) se nezapisuje mezi vazalství (ta jsou mezi
   rody) – odvodí se z toho, kdo je vojvodou které vsi.
3. **Slib míru** – pán dostane dialog s volbami vypovědět útočníkovi, vypovědět napadenému, nic;
   jen nejbližší společný pán. Po výpovědi válka mezi vazaly běží dál, pán ji může skončit
   podrobením (válečná výzva). Žádný další trest útočníkovi.
4. **NPC pán** vypoví útočníkovi hned, bez dialogu. **Pán hráč, který se nerozhodne** (Martin 11. 12. 2026: „Ne, bude se to brát jako hráčovo váhání. Ale ostatní hráčovi NPC vazalové opovědí
   útočníkovi – NPC se vždycky budou snažit dodržovat společenskou smlouvu feudálního řádu“): otázka
   zůstane otevřená, hra za něj nikomu nevypoví. **NPC vazalové téhož pána** (kromě útočníka
   a napadeného) útočníkovi hned opovědí – vyhlásí mu válku a stojí při napadeném; u NPC pána
   stejně (návrh Clauda – plyne z „NPC se vždycky budou snažit dodržovat“).
5. **Posli** napadeného posílá hra sama (hráč může být offline): vazalům svolání, pánovi žádost
   o pomoc; NPC přijde vždy, hráč rozhodne sám a když nepošle, nic neporušil.
6. **Odtržení** – nový NPC rod s napadenou vsí, mezi ním a hlavou rodu válka; ostatní vsi rodu
   zůstávají, hlava rodu ji smí znovu podrobit válkou. Ves formálně zůstane na účtu hráče, ale řídí
   ji nový NPC rod a hráč v ní jen sleduje; s vojvodou odejde ves a povýšení vesničané v ní žijící,
   vazalství hlavy rodu s jinými hráči zůstanou hlavě rodu (návrh Clauda 11. 12. 2026, Martin smí
   vetovat).
   5a. **Svolání vazalů napadeného** (Úloha 3; Martin 11. 12. 2026 – otázka 4 přijata podle doporučení,
   návrh Clauda): hra svolá vazaly napadeného do napadené vsi **domluveným počtem mužů** z dohody (ne
   všechny; víc smí vazal poslat sám při odpovědi), dny služby jako při svolání pánem; jednou za válku.
   5b. **Žádost o pomoc pánovi** (Úloha 4; návrh Clauda, Martin smí vetovat – plyne z bodu 18): hra pošle
   poslem napadeného žádost každému jeho pánovi; pán hráč dostane otázku „Pošlu muže / Nepošlu“, NPC pán
   pošle všechny, kdo můžou. Kdo nepošle, nic neporušil. Muži jdou jako hosté do napadené vsi na dny
   služby z dohody (bez nich do konce roku).
7. **Beze změny do dokončení Úloh 2–5:** `own` i `inside` zůstávají boj bez války, `outside` i
   `fellows` začnou válku jako dosud (Úloha 1 jen rozliší případy).
8. **Bez migrace DB** – dialogy a upozornění mají druh jako text, stav výprav je JSON, nová pole
   (`CampaignAttack.defenderVillageId`) jsou volitelná.
