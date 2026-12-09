# Kostra světa – řeky a dálkové stezky

Stav 8. 11. 2026 – **návrh ke schválení**. Rámec schválil Martin ([prémiové krajiny](premium-landscapes.md)
– Kostra světa: „Ano, takhle bychom to mohli udělat“; [vize](vision.md), otázka 9: vymyšlený svět
bez hranic, který roste s hráči – od 4. 12. 2026 zatím ohraničený, Hranice světa). Podrobnosti v tomto dokumentu jsou **návrh Clauda**, pokud
u nich není uvedeno jinak. Plán implementace:
[2026-11-08-world-skeleton.md](../superpowers/plans/2026-11-08-world-skeleton.md).

**Proč samostatný dokument** (návrh Clauda): kostra je vlastnost celého světa, ne prémie – týká se
map NPC, vsí synů, umístění nováčků, odříznutých shluků, pochodu vojsk a obchodu. Prémiové krajiny
z ní jen berou místa pro čtyři své typy. Podle zásady „jedna mechanika = jeden dokument“ patří
zvlášť; [premium-landscapes.md](premium-landscapes.md) na ni odkazuje a drží jen rozhodnutí rámce.

## Proč

Martin: „samozřejmě by se mi líbilo, kdyby krajiny navazovaly, ale bojím se, aby to nebylo moc
náročné“ – na návrh navázat jen řeky a stezky: „Ano, takhle bychom to mohli udělat“
(premium-landscapes.md – Kostra světa). Martin 8. 11. 2026: „Zatím to nechme jako vymyšlený svět.
Umožní nám to dát všem hráčům víceméně stejné podmínky.“ Svět je bez hranic a roste s hráči
(Martin 8. 11. 2026: „A“ – [rešerše](research/2026-11-08-world-map.md), varianta c). **Zatím je
ohraničený:** hráči bydlí uvnitř kruhu ≈ 100 map od středu, za hranicí jsou cizí země, odkud
přijíždějí karavany (Martin 4. 12. 2026: „Zatím a“ – Hranice světa níž).

## Cíle, ne-cíle, anti-cíle

**Cíle**

- Řeka nebo stezka, která opouští mapu, pokračuje na sousední mapě ve stejném bodě okraje; řeka
  je tam stejně široká.
- Kostra je **čistá funkce seedu světa a souřadnic** – bez globálního výpočtu a bez stavu
  v databázi; výsledek nezávisí na pořadí dotazů ani na tom, kolik světa už existuje.
- **Stejné podmínky:** hráč nezíská výhodu tím, kam ho umístění posadí – sídlo na kostře dostane
  jen typ prémie, který kostře odpovídá, a ostatní typy dostanou jen mapy bez kostry.
- Mapy bez kostry (≈ 4 z 5) se generují bit po bitu jako dnes.

**Ne-cíle (teď)**

- Navázání ostatního terénu (výšky, potoky, lesy) přes okraje – švy zůstávají.
- Mapa světa pro hráče (ve hře jako slovní popis – [popis světa](world-description.md)); mosty a mýto jsou ve hře ([mosty](bridges.md), [obchod](markets.md) – Mýto a cesty karavan). (Plavba po řece už je ve hře – čluny a molo, [boats.md](boats.md).)
- Jezera, do kterých ústí řeka, a moře – ne: kostra se po spuštění nemění (Martin 28. 11. 2026:
  „Zatím bez jezer a moří“). Samostatné jezero bez řeky půjde později jen jako nový typ mapy na
  nových políčkách (návrh Clauda).
- Kostra podle historických Čech (rešerše, varianty a a b) – svět je vymyšlený.

**Anti-cíle (selhání, i kdyby to technicky fungovalo)**

- Řeka končí u okraje mapy, za kterým ji soused nemá (nebo obráceně).
- Sídlo hráče má řeku nebo hotovou stezku navíc ke svému typu prémie.
- Odříznutý shluk se přesune na políčka, kudy vede kostra, a „přetrhne“ ji.
- Uložená sídla se změní (verze vrstev).

## Kostra jako čistá funkce světa

- **Vstup:** `WORLD_SEED` (po ostrém spuštění se nemění – docs/code/landscape.md) a celočíselné
  souřadnice políčka mřížky světa. Nic z databáze – prázdné políčko daleko od hráčů má kostru
  stejně jako obsazené.
- **Dvě nezávislé sítě:** řeky (odvodnění po políčkách) a stezky (síť uzlů v blocích 20 × 20 map).
  ~~Obě jsou místní – kostra políčka se spočítá z omezeného okolí.~~ Od 9. 12. 2026 je místní jen
  síť stezek; odvodnění je strom nad vnitřkem a horami, spočítaný jednou na seed světa (Hranice po
  horách – Rozhodnutí plánu 4).
- **Proč ne oblasti N × N s vlastním výpočtem:** řeka z jedné oblasti musí pokračovat v sousední,
  oblasti by se musely shodnout na bodech hranice ~~a v nekonečném světě bez moře by řeka neměla kam
  odtéct – každá oblast by potřebovala jezero, nebo by závisela na sousedech dál a dál.
  Odvodnění po políčkách se stálým spádem to řeší bez oblastí: každé políčko ví, kam odtéká,
  a řeka nikdy neskončí~~. Od 9. 12. 2026 je svět konečný – kotlina uzavřená horami (Hranice po
  horách): každé políčko dál ví, kam odtéká, ale řeky tečou ke 1–3 průlomům horami ven a odvodnění
  se počítá jednou pro celý svět (Rozhodnutí plánu 4). Bloky zůstávají jen pro stezky, kde nic
  neteče.
- **Výřez kostry** (`SkeletonSlice`) – co z kostry dostane jedna mapa: body na okraji, kudy řeky
  vtékají a kudy vytéká (strana, políčko podél strany, šířka), a body, kudy vedou stezky. Mapa bez
  řeky i stezky má výřez prázdný – **suchá mapa**.

### Řeky – odvodnění po políčkách

**Stav do 9. 12. 2026** – body 1–5 a tabulka hustot popisují odvodnění světa bez hranic (řeky
k jihu, povodí se stropem 12 000). Od hranice po horách tečou řeky v kotlině ke 1–3 průlomům ven
(Hranice po horách – Rozhodnutí plánu 4). Čísla po měření kostry
([plán](../superpowers/plans/2026-12-09-mountain-border.md), Úloha 8 – návrh Clauda; Výsledky
měření hranice): řeka teče mapou s povodím aspoň 75 map, šířka 75 → 25 m, 97 → 30 m, 137 → 35 m,
230 → 40 m, 500 → 45 m – řeka teče ≈ 11 % map uvnitř (10,4–11,7 % na seedech 1, 2, 3, 500 001,
20 270 101), šířky 25–40 m po 14–20 % map s řekou, 45 m 28–34 %; rovně (vtok a výtok na protějších
stranách) teče řeka 55–58 % map s řekou. (Výchozí čísla Úlohy 6 byla povodí 60, šířky
60/85/120/210/500 – řeky ale tekly rovně 65–69 % map a desítky map po řádku či sloupci.)

1. Každé políčko světa odtéká do jednoho ze sousedů: na jih, nebo bokem na východ či západ. Bokem
   jen k sousedovi s nižším „číslem klidu“ (hash políčka) – proto nevznikne kruh: každý krok vede
   na jih, nebo v témže řádku k nižšímu číslu.
2. Bokem odtéká zhruba čtvrtina políček (`lateralShare` 0,25 na každou stranu při nulovém sklonu);
   poměr východ/západ posouvá pomalý sklon – šum s vlnou 16 map (`biasWavelength`). Řeky pak na
   desítky map uhýbají na východ nebo na západ, ne jen rovně k jihu.
3. **Povodí políčka** = kolik políček do něj odtéká, i nepřímo. Počítá se procházením proti proudu
   (sever, východ, západ – kdo sem odtéká) a končí na 12 000 (víc není potřeba).
4. **Řeka** teče políčkem s povodím aspoň 500 map; odtok takového políčka je bod řeky na okraji.
   Šířka podle povodí: 500 → 25 m, 850 → 30 m, 1600 → 35 m, 3800 → 40 m, 12 000 → 45 m (dnešní
   meze řeky 25–45 m – landscape.md, Typy vody). Povodí má dlouhý chvost – s dřívějšími prahy
   (do 2000) měla nejširší řeku 45 m ≈ 60 % map s řekou; prahy podle změřeného rozdělení dávají
   šířky 25–40 m po 16–19 % a 45 m ≈ 30 % (návrh Clauda 8. 11. 2026, Martin: „doladit do
   spuštění“). Rovnoměrně i pro 45 m by strop musel být přes 100 000 map – výřez by byl drahý.
   Šířku v bodě okraje počítají obě mapy ze stejného políčka (horního), takže se shodují; po
   proudu řeka jen sílí.
5. Řeky tečou vždy k jihu a do moře nedotečou – kostra nemá hranice (Otevřené otázky 1); hranice
   světa pro hráče (Hranice světa) ji neusekne, řeky přitékají i zpoza ní. Řeka
   nekončí, jen se slévá; začíná **pramenem** – mapou, kde povodí poprvé dosáhne 500.

Hustoty z rychlé simulace (okno 200 × 200 map, dva seedy; přesná čísla dá měření v plánu):

| Co                               | Podíl map  |
| -------------------------------- | ---------- |
| řeka                             | 10–12 %    |
| z toho řeka teče rovně ze S na J | ≈ polovina |
| soutok dvou řek                  | ≈ 0,05 %   |
| pramen                           | ≈ 0,05 %   |
| stezka (Stezky níž)              | 8–9 %      |
| řeka i stezka                    | ≈ 1 %      |
| bez kostry (suchá mapa)          | ≈ 80 %     |

### Stezky – síť uzlů

1. Svět je rozdělený na bloky 20 × 20 map. V každém bloku je **uzel** – mapa uvnitř bloku, aspoň
   5 map od jeho kraje; poloha z hashe bloku.
2. Uzel se spojí se sousedním uzlem na východě a na severu; každé spojení existuje
   s pravděpodobností 0,7 (hash spojení).
3. **Tvar spojení:** z uzlu rovně k hranici bloků, na ní jeden ohyb k řádku (u spojení na sever
   ke sloupci) druhého uzlu a rovně do něj. Ohyby leží na hranicích bloků, rovné úseky uvnitř pásů
   bloků – dvě spojení se proto potkají jen v uzlu, nikde jinde (žádné souběhy ani křížení mimo
   uzly).
4. Uzel bez spojení stezku nemá; s jedním spojením je **konec stezky** (stezka končí ve vsi té
   mapy); se třemi či čtyřmi **křižovatka**.

### Body na okraji

- Hrana mezi dvěma políčky má nejvýš jeden bod řeky a jeden bod stezky. Poloha = políčko podél
  strany 24–103 ze 128 (aspoň 360 m od rohu mapy), z hashe hrany – obě mapy počítají stejnou
  hranu, proto stejný bod.
- Bod stezky na hraně s řekou je aspoň 16 políček (240 m) od bodu řeky.
- Bod stezky na hranici světa (brána → první hora) leží na políčku 30–97 (aspoň 450 m od rohu),
  v rohu kotliny (hory i na sousední straně brány) aspoň 50 políček (750 m – stopa stěny hor) od
  toho rohu, ať se průlom průsmyku brány vejde na stranu hor (návrh Clauda 9. 12. 2026, technika
  – Hranice po horách, Rozhodnutí plánu 11).
- Strany podle světa: sever = +y mřížky světa = +z mapy (`neighbourCell`, `DIRECTION_VECTORS`).
  Políčko podél strany se počítá od západu (severní a jižní strana) a od jihu (východní
  a západní) – sousedé tak čtou stejné číslo.

### Místa kostry

Z výřezu se odvodí bez dalšího výpočtu:

- **Brod** – body stezky leží na různých obloucích okraje mezi body řeky, stezka tedy musí řeku
  přejít. Kolik oblouků se stezkou bez jednoho, tolik brodů.
- **Soutok řek** – dvě nebo tři vtékající řeky. **Pramen** – řeka jen vytéká.
- **Křižovatka** (3–4 body stezky) a **konec stezky** (1 bod).
- Řeka i stezka bez přechodu – stezka vede po jednom břehu.

**Průsmyk místem kostry není:** sedlo s hřbety je prvek prémie a vznikne jen na mapě s typem
průsmyk; hřbety za okraj nepokračují, jako ostatní terén.

### Proč nezáleží na pořadí a velikosti světa

Každá hodnota (odtok, povodí, uzel, spojení, bod na okraji) je funkce seedu světa a celých čísel
souřadnic, bez stavu. Výřez políčka se spočítá z jeho okolí – povodí nejvýš 12 000 políček proti
proudu, stezky z 3 × 3 bloků kolem – bez ohledu na to, co už ve světě je. Mezipaměť smí výpočet
jen zrychlit; test hlídá, že výřez spočítaný samostatně je stejný jako po tisících jiných dotazů
a že sousedé mají na společné hraně stejný bod. Zlatý otisk kostry (okno 32 × 32 map) hlídá, že se
po spuštění nezmění. Počítá se jen celočíselným hashem a sčítáním a násobením (`det-math`) – stejně
na serveru i v prohlížeči.

## Hustota a stejné podmínky

Čísla (návrh Clauda, do spuštění se ladí měřením `measure-skeleton`): řeka ≈ 1 mapa z 9, stezka
≈ 1 z 12, brod ≈ 1 ze 100–150, bez kostry ≈ 4 z 5 (Otevřené otázky 2).

**Změřeno** (`npx tsx packages/game/scripts/measure-skeleton.ts`, seedy 1, 2, 3, 3 × 200 × 200
map, 8. 11. 2026, po doladění šířek řek – strop povodí 12 000):

| Druh výřezu                  | Cíl návrhu     | Změřeno           |
| ---------------------------- | -------------- | ----------------- |
| řeka                         | ≈ 1 z 9        | 11,04 % (1 z 9)   |
| stezka                       | ≈ 1 z 12       | 8,41 % (1 z 12)   |
| řeka i stezka                | –              | 0,87 % (1 z 115)  |
| brod (`seatSlot === 'ford'`) | ≈ 1 ze 100–150 | 0,55 % (1 z 182)  |
| soutok řek                   | –              | 0,05 % (1 z 2143) |
| pramen                       | –              | 0,05 % (1 z 1967) |
| křižovatka (3 a více stezek) | –              | 0,17 % (1 z 571)  |
| suchá mapa                   | ≈ 4 z 5        | 81,43 %           |
| čas na výřez (s mezipamětí)  | –              | ≈ 110 µs          |

Kolem 1000 náhodných středů na seed (3000 celkem) je mezi políčky prstenců 3–4 aspoň jedno místo:
řeka 74,9 %, stezka 67,2 %, **brod 23,1 %** (nad hranicí 10 % – `placeSeat` brod najde zhruba
u každého čtvrtého sídla; návrh počítá s „každým pátým až desátým“, je to tedy o něco víc).
Brod na mapu vychází o ≈ 20 % vzácněji než cíl (1 z 182 oproti 1 ze 100–150) – k posouzení
Martinem, čísla se nemění. Martin 28. 11. 2026 před spuštěním: „ok“ – brody zůstávají takto vzácné.

**Místa pro sídlo hráče** – upřesňuje premium-landscapes.md (Jak hra vybírá: „ostatní typy
kdekoli“ → jen na suchých mapách):

| Výřez mapy                                                                                       | Typy prémie                                                                                                           |
| ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| suchá mapa                                                                                       | ~~11 typů bez kostry~~ žádný (2. 12. 2026)                                                                            |
| řeka – jeden vtok, jeden výtok, bez stezky                                                       | soutok (řeka a potok mapy – přítok); od 2. 12. 2026 i říční niva a Skalní meandr (brod jen pro vesničany, bez stezky) |
| řeka v ohybu – vtok a výtok ne na protějších stranách, bez stezky (od 3. 12. 2026)               | soutok                                                                                                                |
| brod – řeka a stezka (2 body) s jedním přechodem                                                 | říční niva, Skalní meandr; brod v ohybu od 3. 12. 2026 žádný – sídlo hráče sem nejde                                  |
| stezka – dva body, bez řeky, **jen brána světa** (od 4. 12. 2026; dřív objížďka úseku ≥ 100 map) | horský průsmyk                                                                                                        |
| ostatní (pramen, soutok řek, křižovatka, konec stezky, víc brodů, řeka i stezka bez přechodu)    | sídlo hráče sem nejde – jen vsi synů a NPC                                                                            |

- **Proč typy bez kostry jen na suchých mapách:** sídlo by mělo prémii **a k tomu** řeku nebo
  hotovou stezku – dvojí výhodu. **Od 2. 12. 2026** jsou prémiové jen čtyři typy kostry (Martin:
  „Považujme za prémiové ty 4 typy“ – premium-landscapes.md, Kalibrace); dřívější typy bez kostry
  jsou assety, vyvýšenina nad brodem zanikla a brod dostávají niva a Skalní meandr. Suchá mapa
  sídlo hráče s prémií nedostane – `placeSeat` ji mezi kandidáty nebere.
- **Niva a Skalní meandr i na řece bez stezky** (Martin 2. 12. 2026: „Nejméně by mělo být
  průsmyku. Skalního meandru by mělo být víceméně stejně jako soutoku“ – a na otázku „Můžou niva
  a meandr stát i na řece bez obchodní stezky?“: „Ano, dejme u nich stezku jako jeden z assetů“):
  typ má seznam míst kostry (`SKELETON_PREMIUM_SLOTS`) – niva a meandr brod i řeku, soutok řeku,
  průsmyk stezku. Na řece bez stezky zůstane brod k druhému břehu jen pro vesničany; obchodní
  stezka je u nivy a meandru asset (premium-landscapes.md – Kalibrace, Stezka jako asset), mapa
  bez ní dostane místo obchodu jiné assety. Místo (`seatSlot`), graf kostry ani výřez se nemění.
  - **Simulace plnění světa** (jako výš, mez průsmyku 100 map): **soutok 26,4 %, Skalní meandr
    26,5 %, niva 26,4 %, průsmyk 20,7 %** sídel (předtím soutok 74 %, průsmyk 16 %, niva
    a meandr po 5 %); průsmyk v nabídce u 22 % umístění – dostane ho skoro každé umístění, kde je
    v dosahu. Průsmyku je nejméně, meandru jako soutoku (návrh Clauda – cíl splněn bez nového
    pravidla).
- **Řeka v ohybu jen soutok** (návrh Clauda 3. 12. 2026 – oprava, ne nové pravidlo): na řece,
  jejíž vtok a výtok nejsou na protějších stranách mapy (sousední nebo stejná strana), se tvar
  nivy a Skalního meandru často nevejde – měřeno na 8 ohybech řeky a 8 brodech v ohybu, 16 pokusů:
  řeka v ohybu niva 3 z 8, meandr 4 z 8 neprošly, brod v ohybu niva 2 z 8, meandr 3 z 8 (už před 2. 12.), soutok v ohybu a niva i meandr na rovné řece a rovném brodu vždy prošly; průsmyk na
  stezce rovně i v ohybu taky. Hra to dřív zjistila až po všech oknech seedů (≈ 7,5 s na políčko –
  pozvaný vstupoval 20–28 s). Proto hra při umístění nového sídla (`worldSeatSlot`, levně
  z výřezu, bez generování) dá řece v ohybu jen soutok a brod v ohybu vynechá; uložená sídla
  a výřez (`seatSlot`) se nemění. Pozvaný teď vstupuje za 0,4–0,8 s.
  - **Simulace plnění světa** (jako výš): **soutok 27,2 %, Skalní meandr 26,0 %, niva 26,0 %,
    průsmyk 20,8 %** (před opravou 26,4 / 26,5 / 26,4 / 20,7 %) – průsmyku dál nejméně, meandr
    jako soutok.
- **Místo a typ najednou** (`placeSeat`): hledá se jako dnes – prstenec nejblíž cíli (pán,
  ~~mapy jazykové skupiny~~, střed prázdného světa), kde je volné políčko s odstupem. Kandidáti jsou
  volná políčka tohoto prstence **a jednoho dalšího**. Ze všech typů, které kandidáti nabízejí, hra
  vezme nejméně zastoupený ve světě (dnešní `choosePremiumType`, shoda podle seedu) a z kandidátů
  s tímto typem ten nejbližší. Hráč tak bude nejvýš o jedno políčko dál, než by byl bez kostry
  (2 herní dny cesty).
  - **Svobodný co nejdál od ostatních** (Martin 4. 12. 2026: „Každý nový svobodný hráč se umístí
    co nejdál od ostatních“; [vstup do světa](newcomers.md) – Svobodný nováček): místo prstenců od
    cíle se volná políčka řadí od **nejvzdálenějšího od nejbližší vsi kteréhokoli hráče**
    (skutečná vzdálenost vzdušnou čarou – čtverec v celých číslech, bez odmocniny, takže
    deterministicky; shodu rozhodne seed hráče – návrh Clauda; ~~vzdálenost po prstencích~~ –
    druhý hráč by skončil vždy na konci osy a úhlopříčka by byla znevýhodněná). Odstup 3 od
    ostatních map zůstává po prstencích. Kandidáti jsou políčka nejvýš **o 1 mapu blíž** ostatním
    než nejvzdálenější volné, ve stejné míře (√d ≥ √d_max − 1, porovnané jen celými čísly; obdoba
    „o prstenec dál“ u pozvaného – návrh Clauda); bez místa pro sídlo v tomto pásu se pás prodlouží
    k prvnímu kandidátovi (celé mapy blíž, zaokrouhleno nahoru). Typ jako výš – nejméně zastoupený z nabízených, políčko nejdál s ním. Prázdný svět:
    první hráč u středu jako dřív (návrh Clauda).
  - **Simulace plnění světa – svobodný co nejdál** (4. 12. 2026, seedy 500 001, 1, 2, 3; vzdálenost
    od středu v mapách vzdušnou čarou; plocha pásem 0–33 / 33–67 / 67–100 map je 11 / 33 / 56 %;
    čísla níž jsou ještě se vzdáleností po prstencích, skutečná vzdálenost je přeměřená v posledním
    bodě):
    - **Směs** (každý 4. svobodný, ostatní pozvaní k náhodnému rodu, 4 × 1 000 hráčů): **soutok
      32,6 %, Skalní meandr 32,5 %, niva 32,5 %, průsmyk 2,4 %**; průsmyk v nabídce u 2,4 %
      umístění (97 z 4 000; svobodným 12–19 z 250 na svět). Průsmyků je jen tolik, kolik je bran
      (20–28 na svět) – dostanou je hned první svobodní u hranice, ne až po ≈ 720 hráčích jako
      s plněním od středu. Rozložení: po 10 hráčích je první s vazaly u středu a další svobodní
      na hranici (99–100 map); po 50 hráčích medián 17–96 map; po 300 medián 58–79 map, v pásmech
      20–36 / 19–21 / 45–61 %; po 1 000 medián 68–74 map (10.–90. percentil 27–97), v pásmech
      14–16 / 28–35 / 51–58 % – svět se plní zhruba rovnoměrně po ploše (dřív za 300 hráčů nejdál
      61–72 map).
      **Místo pro svobodného dojde po 1 296–1 408 hráčích** (324–352 svobodných; 2 seedy).
    - **Jen svobodní** (2 × do zaplnění): po 10 hráčích 80 % ve vnějším pásmu, po 50 medián 72–74
      map, po 300 medián 72–76 map v pásmech 11–13 / 28–30 / 57–61 %; soutok 33,6 %, meandr 31,9 %,
      niva 31,9 %, průsmyk 2,6 % (všech 21–22 bran), v nabídce u 2,9 % umístění. **Místo dojde po
      785–846 hráčích** – sídlo jen na řece, brodu nebo bráně (≈ 3 900 z 31 400 map, 12 %)
      a s odstupem 3 se jich využije jen část; mez dává kostra a odstup, ne pravidlo co nejdál.
    - **Rychlost** (studený proces, nová mezipaměť kostry, stroj vytížený jinými běhy): umístění
      svobodného při 10 hráčích 0,03–0,07 s, při 300 0,04–0,12 s, při 1 000 0,12–0,26 s, těsně před
      zaplněním (780 svobodných, 1 290 ve směsi – ≈ 17 000 políček) 0,23–0,26 s. Výřez kostry se
      počítá jen pro políčka, která můžou nabídnout nový typ (průsmyk jen na bráně – výsledek
      stejný, výřezů o ⅓ méně); mezipaměť přes umístění není potřeba – cíl pod 1 s splněn.
    - **Přeměřeno se skutečnou vzdáleností** (směs, seedy 500 001 a 1, 2 × 1 000 hráčů): po prstencích
      seděli první svobodní na hranici **všichni u os** (po 10 hráčích 7 ze 7 ve vnějším pásmu do
      10 map od osy, po 300 hráčích 77 ze 342), se skutečnou vzdáleností **žádný** (po 10 hráčích
      0 ze 7, po 50 hráčích 1 z 55, po 300 hráčích 57 z 335 – zhruba podle plochy pásů u os,
      ≈ 16 %). Vzdálenost od středu skoro beze změny: po 10 hráčích medián 5–6 map, po 50 medián
      61–93 (dřív 59–96) v pásmech 30–42 / 6–12 / 46–64 %, po 1 000 medián 70–73 v pásmech
      14–16 / 29–32 / 53–57 %. Typy soutok, meandr a niva po 32,5 %, průsmyk 2,4 % (v nabídce
      u 2,4 % umístění). Umístění ve studeném procesu 0,05–0,15 s (i těsně před zaplněním).
- ~~**Průsmyk jen na stezce s dlouhou objížďkou**~~ – **zrušeno 4. 12. 2026, průsmyk jen na hranici** (Martin 4. 12. 2026: „No ale průsmyky mají být jenom na hranici“; na vysvětlení, že průsmyky uvnitř světa mají velmi různé mýto; Hranice světa níž). Níž původní návrh a měření (Martin 2. 12. 2026 na návrh „karavana zaplatí
  nejvýš cenu objížďky … průsmyky by pak generátor dával na místa stezky, kde je objížďka dlouhá“:
  „Jo“; na vysvětlení – průsmyk na úsek stezky, kde je nejbližší jiná cesta daleko nebo žádná:
  „ok“). Objížďka místa = o kolik map je nejkratší cesta sítí stezek kostry delší, když se úsek
  přes mapu zavře ([obchod](markets.md) – Mýto a cesty karavan; `cellTrailDetour`); spojení bez
  objížďky v okně ± 8 bloků se počítá jako nekonečně dlouhé. **Mez 100 map** (návrh Clauda – 75. percentil míst stezky). Jen výběr místa nového sídla – graf kostry, výřez a místo
  (`seatSlot`), uložená sídla ani zlaté otisky se nemění. Stezka pod mezí je pro sídlo hráče
  jako ostatní místa (jen vsi synů a NPC).
  - **Změřeno 2. 12. 2026** (`measure-skeleton`, seedy 1, 2, 3 a 500 001, 200 × 200 map):
    objížďka míst stezky medián 50 map, 75. percentil 98, 90. percentil 174–194, bez objížďky
    v okně 4–6 %; nalezené objížďky 95. percentil 172, 98. percentil 200, nejdelší 508. Mez 100
    splní **25 % míst stezky** (seed 4242 s řidší sítí 41 % – mezi seedy se liší). Na hraniční bráně
    stojí průsmyk bez meze objížďky (Hranice světa). V prstencích 3–4 kolem náhodného středu je místo průsmyku u **21 %**
    středů (stezka bez meze 67 %, brod 23 %), v průměru 1 místo na střed (bývají pohromadě – úsek
    vede několika mapami).
  - **Simulace plnění světa po zrušení vnitřních průsmyků** (4. 12. 2026, jako výš: 4 seedy × 300 hráčů):
    **soutok 33,4 %, Skalní meandr 33,3 %, niva 33,3 %, průsmyk 0 %** – průsmyk v nabídce u 0 %
    umístění. Hráči se rozšíří za 300 hráčů nejdál 61–72 map od středu, za 600 hráčů 84–89 map;
    brány jsou na hranici (100 map), takže se průsmyk začne nabízet až po ≈ 720–820 hráčích (2 seedy
    × 1 000 hráčů: průsmyk 0,6 % sídel, v nabídce u 0,6 % umístění). Průsmyk je tedy pozdní typ –
    hráči u hranice a ti, které k ní zavede pán; objížďka bran medián 52 map (původní vnitřní
    průsmyky 146).
- **Průsmyk se nenajde vždy (do 4. 12. 2026)** – zhruba ve 4 z 5 umístění v dosahu není. `placeSeat` pak vybere
  jiný typ, který kandidáti nabízejí (jako u brodu). Simulace plnění světa (4 seedy × 300 hráčů,
  80 % pozvaných k náhodnému pánovi, zbytek u map jazykové skupiny): průsmyk **16 %** sídel
  (bez meze 42 %), soutok 74 % (51 %), niva a Skalní meandr po 5 % (4 %); průsmyk v nabídce
  u 22 % umístění (56 %); objížďka průsmyků medián 150 map (bez meze 48).
  - **Náhrada nejdelší objížďkou v dosahu – nedoporučuji** (návrh Clauda): průsmyk by byl u 43 %
    sídel, ale objížďka průsmyků by měla medián 54 map – průsmyk by stál na obyčejné stezce
    a pravidlo by ztratilo smysl. Hledat průsmyk o 1–2 prstence dál pomůže málo (17 % sídel)
    a hráč by byl dál od pána. Kdyby průsmyků mělo být víc, je čistší snížit mez (80 map:
    místo průsmyku u 28 % středů, objížďka průsmyků medián ≈ 130).
- **Bilance:** řeka bývá mezi kandidáty skoro vždy, stezka s dlouhou objížďkou zhruba v každém
  pátém umístění (stezka bez meze ve dvou ze tří), brod zhruba v každém pátém až desátém
  umístění. Typ, který zaostává, padne při první příležitosti. Od 2. 12. 2026 (4 typy,
  rovnoměrně by to bylo 25 %) řeka nabízí soutok, nivu i Skalní meandr – tři typy řeky se drží
  zhruba stejně a průsmyk, který bývá v dosahu málokdy, zůstane nejméně zastoupený (simulace výš:
  po 26 % soutok, niva a meandr, 21 % průsmyk; ~~74 % soutok, 16 % průsmyk, po 5 % niva
  a meandr~~ – jen s brodem). Dva stejné typy vedle sebe nebudou – sídla hráčů mají odstup aspoň
  2 políčka.
- **Odříznutý nováček** (čeká na pána – [newcomers.md](newcomers.md)): krajina vzniká dřív než
  místo ve světě, proto je jeho sídlo i vsi synů v odříznuté krajině **suché** – typ jen z 15 bez
  kostry (od 2. 12. 2026 žádný – průměrná krajina, otevřená otázka v premium-landscapes.md). Shluk se při umístění přesune jen na suchá políčka (podmínka políčka v `placeCluster`),
  vazal po prstencích od pána jako dnes, svobodný co nejdál od ostatních (od 4. 12. 2026).
- **Svobodný nováček bez vsi** (volba Svobodný, nebo týden bez žádosti): ves ještě nezaložil, a tak
  sídlo dostane místo a typ jako pozvaný – `placeSeat` ~~u map jeho jazykové skupiny~~ co nejdál
  od ostatních (Martin 4. 12. 2026) – a krajinu znovu
  z políčka světa; odříznutou krajinu jen viděl. Kdo už v odříznuté krajině ves má (žádal o pána
  a nakonec začne svobodný), se přesune na suchá políčka.
- **Typ patří hráči** (premium-landscapes.md) zůstává pro typy bez kostry. **Typ kostry patří
  místu:** po Začít znovu ho hráč dostane, jen když `placeSeat` najde v prstencích výše políčko
  s tímto místem; jinak se typ vybere znovu (nejméně zastoupený). Restartem si typ nevybere –
  rozhoduje zastoupení ve světě.
- **Okolí sídla** se nevyrovnává: hustota kostry je všude stejná, v průměru mají všichni stejně.
  Kostra je na jeho mapách vidět tam, kde odchází za okraj.
- **NPC a vsi synů** mají průměrnou suchou krajinu (Otevřené otázky 3 – Martin 8. 11. 2026: „NPC
  budou mít normální mapy. Prémiové jen lidští hráči.“): ves syna vznikne jen na mapě bez kostry.
  Když políčkem ve směru odchodu vede řeka nebo stezka, ves vznikne na nejbližším suchém políčku
  bez cizí mapy – nejvýš 2 prstence od něj, napřed vedle výchozí mapy (návrh Clauda); v dosahu
  žádné → tím směrem odejít nejde. **Od plánu 4 obchodu (26. 11. 2026) smí ves syna i nová ves hráče při odchodu vzniknout i na políčku, kterým vede stezka bez řeky** – s výřezem kostry, krajinou z prázdného políčka a hotovou zemskou stezkou, takže u ní stojí kupci ([obchod](markets.md), Rozhodnutí plánu 4, bod 11); řeka, brod a suché políčko jako dřív, sídla hráčů se nemění.

## Mapa z kostry – generátor krajiny

- **Suchá mapa:** generátor beze změny, bit po bitu (zlaté otisky všech verzí).
- **Jen stezka:** terén, vegetace a úrodnost jako u suché mapy. Krajina nese výřez a stezka se
  z něj spočítá jako prvek krajiny (`skeletonRoute` – deterministicky, server i prohlížeč): od
  bodu na okraji kolem vsi (nejblíž 150 m, obejití jako dnes u stezky přes brod) k dalším bodům;
  větve křižovatky se potkají u vsi, konec stezky končí u vsi.
- **S řekou** se terén staví v jiném pořadí – řeka první:
  1. výšky a sesypání svahů jako dnes, pak **náklon k výtoku** – u vtoku o 8 m výš než u výtoku,
     mezi nimi plynule; u pramene terén roste od výtoku i za bod pramene (nejvýš o 16 m), ať
     potok k prameni teče z kopce. Řeka tak má spád, i když vtok leží v nejnižším místě terénu
     (bez náklonu by měla po celé délce stejnou hladinu a zařízla by se – návrh Clauda);
  2. **koryta řek:** nejlevnější cesta nízkými místy od každého vtoku k výtoku, přítok do
     hlavního toku (soutok aspoň 20 políček od okraje; hlavní tok u rohu mapy, který se od okraje
     tak daleko nedostane – např. W 24 → S 24 –, přijme přítok ve svém nejhlubším místě, jinak by
     výřez nešel – návrh Clauda); pramen začíná uvnitř mapy, 40 políček od
     výtoku (podél strany ± 12 ze seedu). Tok vtéká a vytéká kolmo k okraji (rovný úsek
     6 políček). Tvar koryta, 1–2 brody (ne do 8 políček od soutoku), hloubka a niva jako
     dnešní řeka (`RIVER` v `premium/river.ts`), šířka plynule od šířky vtoku k šířce výtoku,
     podél toku ± 10 %, v bodech okraje přesně (návrh Clauda, čísla v `SKELETON_MAP`).
     Martin 8. 11. 2026: „řeka musí co nejvíce meandrovat a být co nejpřirozenější“ – proto
     (návrh Clauda):
     - **meandry** výraznější než u řeky prémie – amplituda 3–5 políček (když by se tok sám
       dotkl, 65 %, 35 %, nakonec rovně) a dlouhá vlna úměrná šířce toku (asi 10–14 šířek; vlna
       `RIVER.wave` patří řece 45 m, užší tok má oblouky kratší, nejvýš o 45 %) – i přítok
       meandruje jako hlavní tok;
     - **soutok pod ostrým úhlem po proudu:** přítok se posledních 10 políček (150 m) stočí po
       proudu a vlévá se rovně pod úhlem 35–50° (ze seedu) k ose hlavního toku, o průmět
       přiblížení níž po proudu, než k ní dovedla trasa (ne blíž okraji než 20 políček); brod
       hlavního toku je od soutoku aspoň 8 + 10 políček;
     - **pramen:** řeka bez vtoku začíná v šířce potoka mapy (15 m), který do ní ústí, a k výtoku
       se plynule rozšíří na šířku výřezu (mez `RIVER.width.minM` 25 m tu neplatí); šířku pramene
       se neladí – Martin 9. 11. 2026: „Pramen bych neřešil. V česku jsou prameny v horách, kde
       stejně žádné sídlo stát nemůže, pramen tak nikdy nebude vykreslený“;
  3. **potok mapy je přítok:** teče od okraje mapy (ne do 20 políček od bodu řeky) do řeky; na mapě
     s pramenem je potok počátkem řeky. Potok tedy zůstává, jen nevytéká za okraj;
  4. místo pro vesnici jako dnes u potoka a navíc aspoň 300 m od osy řeky
     (`RIVER.villageMinCells`);
  5. skály u potoka, vegetace a úrodnost jako dnes; stezka (je-li) přes brod řeky tam, kudy ji
     výřez vede – rovně napříč řekou přes střed mělčiny (kolmo na osu, pás přechodu do 2,5 políčka
     za břeh; mělčina leží na stezce – návrh Clauda).
- **Body na okraji platí přesně:** osa řeky i stezky končí v bodě výřezu (na políčko), šířka řeky
  v bodě je šířka výřezu. Výšky terénu na okraji nenavazují (šev) – hráč vidí vždy jednu mapu.
- **Pásmo srovnatelnosti:** mapa s řekou musí projít **celým** pásmem (`band.ts`) včetně horních
  mezí, aby řeka nedala vsím synů a NPC lepší okolí vsi. Celomapové meze (podíl lesa, úrodná
  políčka celé mapy) se na ní měří bez koryta a nivy řeky; okolí vsi (louka do 600 m, úrodná
  louka) beze změny. Koryto a niva = voda řeky a souš do 8 políček (120 m) od ní; úrodná
  políčka se počítají jen mimo ně, bez přepočtu na plochu (úrodnost dává hlavně blízkost vody –
  mimo 120 m od řeky má mapa s řekou podobně úrodné půdy jako suchá, návrh Clauda podle měření).
  Místo „voda od okraje k okraji“ musí potok souviset s výtokem řeky. Navíc **kontrola kostry**: řeka spojuje body výřezu, stezka také, nic z toho
  do 120 m od vsi. Cíl jako u prémií – ≥ 95 % seedů projde do `MAX_ATTEMPTS` (16) pokusů.
- **Prémie na kostře** (nová verze průchodu `premium: 2`) už vlastní řeku ani stezku nepřidává,
  bere je z kostry:
  - **soutok** – ostrožna mezi řekou a potokem nad jejich soutokem (v klínu proti proudu řeky;
    když se tam nevejde – voda, okraj mapy, rovina vsi –, v klínu po proudu; návrh Clauda);
  - **vyvýšenina nad brodem** – ostrožna 16–20 m nad brodem, kudy kostra vede stezku; řeka má
    na takové mapě jen jeden brod, takže stezka vede právě pod ostrožnou (průměrná mapa z kostry
    jich má 1–2), ostrožna stojí kus od brodu podél řeky na tom břehu, kde se vejde (návrh Clauda);
  - **horský průsmyk** – hřbet se sedlem napříč stezkou u okraje, kudy stezka vstupuje, ves na
    druhé straně hřbetu. Stezka vstupuje bodem dál od vsi, sedlo leží naproti němu a hřbety
    smí až k rohu mapy, ne však k jinému bodu stezky na téže straně (návrh Clauda); když se
    pohoří nevejde (potok, ves blízko), pokus neprojde a generátor zkusí další.

  Ostatní typy se v `premium: 2` nemění (jen suché mapy).

- **Co průměrná mapa na kostře nemá:** ostrožnu nad brodem nebo
  soutokem, sedlo s hřbety. Brod má – stezka přes řeku vést musí.

### Výsledky měření generátoru

`measure-landscapes.ts 30 --skeleton …` (8. 11. 2026, Úloha 5 – terén s řekou, stezka zatím jen
ve výřezu): 30 seedů, ukázkové výřezy jako v testech – rovně N 60 → S 70, ohyb W 40 → S 90,
soutok N 50 + E 64 → S 80, pramen → S 64, stezka E 40 – W 90, brod = rovně + stezka. Louka do
600 m a úrodná políčka (mimo koryto a nivu řeky) u přijatých krajin, čas pokusu včetně kontroly
pásma.

| Výřez               | 1. pokus | ms / pokus | Louka do 600 m (medián) | Úrodná (medián) |
| ------------------- | -------- | ---------- | ----------------------- | --------------- |
| suchá mapa          | 90 %     | 113        | 60,6 ha                 | 2 984           |
| rovně (`straight`)  | 70 %     | 179        | 61,0 ha                 | 2 901           |
| ohyb (`corner`)     | 73 %     | 165        | 60,3 ha                 | 3 240           |
| soutok (`junction`) | 67 %     | 178        | 60,9 ha                 | 3 165           |
| pramen (`source`)   | 73 %     | 143        | 60,7 ha                 | 2 820           |
| stezka (`trail`)    | 90 %     | 131        | 60,6 ha                 | 2 984           |
| brod (`ford`)       | 70 %     | 140        | 61,0 ha                 | 2 901           |

Všechny seedy prošly do 16 pokusů; pásmo 300 seedů (`skeleton-band.ts`) projde u všech čtyř
výřezů s řekou. Mapy s řekou nejčastěji padnou na horní mezi úrodné louky do 600 m (řeka bývá
v okolí vsi) a na úrodných políčkách. Krajina s řekou trvá ≈ 1,3–1,6 × suchá.

**Závěrečné měření** (Úloha 15, 8. 11. 2026, po opravě řek – meandry, soutok po proudu, pramen
15 m, stezka středem brodu; `measure-landscapes.ts 300 --skeleton …`, 300 seedů, stejné výřezy):

| Výřez               | 1. pokus | ms / pokus | Louka do 600 m (medián) | Úrodná (medián) |
| ------------------- | -------- | ---------- | ----------------------- | --------------- |
| suchá mapa          | 94 %     | 39         | 59,9 ha                 | 2 946           |
| rovně (`straight`)  | 60 %     | 64         | 59,8 ha                 | 2 922           |
| ohyb (`corner`)     | 80 %     | 69         | 60,0 ha                 | 3 172           |
| soutok (`junction`) | 66 %     | 71         | 60,0 ha                 | 2 999           |
| pramen (`source`)   | 61 %     | 60         | 60,2 ha                 | 2 884           |
| stezka (`trail`)    | 94 %     | 106        | 59,9 ha                 | 2 946           |
| brod (`ford`)       | 60 %     | 98         | 59,8 ha                 | 2 922           |

Všech 300 seedů každého výřezu prošlo (nesplněno 0) do 16 pokusů; napoprvé 60–80 % u map s řekou
(rovná řeka a brod nejhůř, 60 %), proto nikde nehrozí pokles pod 95 % přijetí do 16 pokusů
(riziko Ú5). Časy jsou při souběžném běhu šesti měření, tj. horní odhad. Hustoty kostry
(`measure-skeleton.ts`, seedy 1, 2, 3, 200 × 200 map) beze změny proti tabulce výše: řeka 11,04 %,
stezka 8,41 %, brod 0,55 % (1 z 182), suchá mapa 81,43 %; v prstencích 3–4 kolem 3000 středů řeka
74,9 %, stezka 67,2 %, brod 23,1 %; čas výřezu ≈ 110–180 µs podle vytížení stroje.

**Okrajové mapy u hor** (Úloha 10 plánu hranice po horách, 9. 12. 2026,
`measure-landscapes.ts 30 --skeleton …`, 30 seedů, stroj vytížený souběžnými agenty): stěna na
straně N (`hory-strana`), v rohu N + E (`hory-roh`), rovná řeka N 60 → S 70 s výtokem mezerou ve
stěně na straně S (`hory-řeka`). Úrodná políčka celé mapy (bez koryta a nivy řeky).

| Výřez         | 1. pokus | ms / pokus | Louka do 600 m (medián) | Úrodná (medián) |
| ------------- | -------- | ---------- | ----------------------- | --------------- |
| `hory-strana` | 70 %     | 246        | 60,5 ha                 | 3 182           |
| `hory-roh`    | 87 %     | 196        | 60,4 ha                 | 2 231           |
| `hory-řeka`   | 70 %     | 246        | 60,9 ha                 | 2 762           |

Nesplněno 0 u všech tří; pásmo 300 seedů (`skeleton-band-mountains.test.ts`) projde u všech tří
výřezů. Mapa u hor napoprvé nejčastěji padne na ves blíž než 76 políček ke straně k horám (potok
vede tam, kde se ves nevejde) a na horní mez úrodné louky do 600 m.

**Kontrola vývojové databáze** (`npm run skeleton-check`, jen čte, `bohemia`, `WORLD_SEED`
500001): 4 aktivní sídla na mřížce, 1 se liší – sídlo na políčku [32, 0] má uloženu suchou mapu,
kostra světa tam vede 2 řeky a 2 stezky (vzniklo před kostrou). Podle návrhu zůstává, jak je
(drží ho zlaté otisky); ostrý svět začne s prázdnou databází.

## Stezka kostry = hotová dálková cesta

- Platí pro **každou** mapu se stezkou kostry, prémiovou i průměrnou (vlastnost světa): při
  založení vsi je stezka upravená cesta s průsekem lesem bez klád (přes brod hať a lávka)
  a hotová zemská stezka ve směru každého bodu stezky na okraji – obchod se sousedy těmi směry jde
  hned. Dnes to dělá `withPremiumRoute` jen pro prémii (docs/code/village-trade.md); hotová stezka
  kostry je návrh Clauda už v premium-landscapes.md.
- Křižovatka = hotová stezka ve třech či čtyřech směrech, konec stezky = jeden směr.
- Hráč stezku kostry nestaví ani neopravuje – je od založení vsi.
- **Od 4. 12. 2026 vyšlapaná cesta:** Martin 4. 12. 2026: „není to stezka, ale spíš trasa,
  repsektive vyšlapaná cesta, protože tamtudy chodí karavany od nepaměti. Bude jen jen na hráči
  zdali ji na své mapě vylepší až na vozovou cestu, čímž karavany zrychlí“; na „s jakou cestou
  začíná nová ves na stezce – vyšlapanou?“: „Žádné stávající vsi neexistují. Karavana projíždí
  krajinou bez ohledu na to, jestli na ní něco je. Vodní toky logicky překonává na brodech, pokud
  nemá možnost mostu.“ – nová ves dostane stezku kostry jako vyšlapanou cestu (bez hatě a lávky),
  zemská stezka ve směrech stezky zůstává hotová; svět začíná prázdný, nic se nepřevádí.

## Hranice světa (Martin 4. 12. 2026)

Martin 4. 12. 2026 na „a) brány jsou hranice světa (hráči uvnitř kruhu, ≈ 100 map od středu, za
průsmyky cizí země), nebo b) svět pokračuje i za branami?“: „Zatím a“. Mění „svět bez hranic,
roste s hráči“ (Martin 8. 11. 2026) – **zatím**; posunout hranici je nové rozhodnutí.

- ~~**Kde** (návrh Clauda): políčko je uvnitř, když `x² + y² ≤ 100²` (`WORLD_BORDER.radiusMaps`;
  střed = políčko 0,0, u kterého začne první svobodný hráč prázdného světa) – kruh, počítaný
  jen celými čísly. Uvnitř je ≈ 31 000 map.~~ Od 9. 12. 2026 vede hranice po horách kolem
  políčka 0,0, 85–115 map od něj (Hranice po horách).
- **Brány – hraniční průsmyky** (Martin 4. 12. 2026: „ale prémiová krajina průsmyk je přesně
  o tomhle. Proto byla navržena“; na „průsmyk na hranici všude, kde stezka kostry hranici
  přechází (≈ 30 míst při hranici 100 map od středu); ≈ 100 karavan ročně vjede náhodným
  průsmykem a vyjede jiným“: „Ano“): brána je na každém spojení stezek s jedním uzlem uvnitř
  a druhým venku – poslední mapa spojení uvnitř hranice (návrh Clauda). Hráč se tam smí usadit
  jako na jiném prémiovém průsmyku; na bráně průsmyk stojí a jinde na stezce sídlo hráče nejde. Padla-li by brána
  na brod, posune se po stezce dovnitř na první mapu bez řeky – průsmyk má jen stezku (návrh
  Clauda). Spojení s oběma uzly uvnitř, které hranici přejde jen ohybem, bránu nemá (návrh
  Clauda) – od 9. 12. 2026 se takové spojení ruší (Otevřené otázky 4). Průsmyky uvnitř světa (stezka s dlouhou objížďkou) se od 4. 12. 2026 ruší – průsmyk smí stát
  jen na bráně (Martin 4. 12. 2026: „No ale průsmyky mají být jenom na hranici“; `isPassSite` zrušeno). Kolik bran hranice skutečně protne, změří plán
  ([2026-12-04-bridges-toll-caravans.md](../superpowers/plans/2026-12-04-bridges-toll-caravans.md),
  Úloha 2a).
- ~~**Graf kostry se nemění:** hranice a brány jsou funkce seedu světa a souřadnic nad kostrou –
  graf, výřezy map, místo v kostře (`seatSlot`) a zlatý otisk kostry zůstávají; mění se jen výběr
  místa nového sídla.~~ Od 9. 12. 2026 se graf kostry mění – nové odvodnění, tříděné stezky
  a strany k horám ve výřezu (Hranice po horách – Mění se graf kostry).
- **Za hranicí** (návrh Clauda): cizí země bez jmen (Martin 4. 12. 2026: „Nebudeme to
  pojmenovávat. Zbytečně by nám to zkomplikovalo mapu světa“). Nikdo tam nebydlí ani se tam
  neumístí; pochod, výjezd, výprava, zásilka, odchod syna ani stěhování tam nejdou („Tam
  nedojde.“). ~~Kostra za hranicí dál existuje jako funkce – řeky přitékají zvenku a výřez map
  u hranice ji čte.~~ Od 9. 12. 2026 řeky zpoza hor nepřitékají (Hranice po horách).
- **Umístění jen uvnitř:** nováčci, vsi synů a odříznuté shluky ([newcomers.md](newcomers.md) –
  Umístění jen uvnitř hranice).
- **Karavany:** ≈ 100 ročně vjede náhodnou branou a vyjede jinou, zastaví v každé vsi na trase
  ([obchod](markets.md) – Dálkové karavany).

## Hranice po horách (Martin 9. 12. 2026)

Martin 9. 12. 2026 se nad mapou světa zeptal „Proč je do kruhu?“ – kruh byl jen představa Clauda
z otázky 4. 12., nikdo ho nerozhodl. Na návrh hranice po horských hřebenech jako u Čech (kotlina
obklopená horami, brány v průsmycích): „Ano hranoci po horách“. K řekám (prameny v horách a odtok
ven průlomy, nebo k jihu jako dnes): „Mohou pramenit v horách, ale takovou mapu nesmí nikdo
dostat“. Kruh v sekci Hranice světa výš tím neplatí.

**Hotovo 9. 12. 2026** ([plán](../superpowers/plans/2026-12-09-mountain-border.md), Úlohy 1–13):
hory, průlomy řek, brány s průsmykem na straně hor, okrajové mapy neprůchozí k horám a mapa světa
s horami a hranicí; čísla ve Výsledcích měření hranice níž. Vývojový svět `bohemia_play` je
naseedovaný znovu na novou kostru (svět karavan založený znovu); sídla v DB `bohemia` drží
uložený výřez (8 ze 14 se liší od nové kostry).

- **Hory** (návrh Clauda): svět uzavírá pás horských map podél nepravidelné hranice. Pás je
  široký 2–5 map (4–10 km), šířka se podél hranice mění pomalu. Tvar: vzdálenost hranice od středu
  se se směrem mění pomalým šumem (zhruba 85–115 map), aby uvnitř zůstalo ≈ 31 000 map; bez děr
  a ostrovů.
- **Horskou mapu nikdo nedostane** (Martin) – žádné umístění, ves syna ani stěhování. Přes hory se
  ani nechodí – svět se opouští jen branami jako dnes („Tam nedojde.“), takže se horské mapy
  nemusí generovat ani kreslit (návrh Clauda, Martin 9. 12. 2026: „Platí to“).
- **Okrajové mapy mají k horám stěnu** (Martin 9. 12. 2026: „A můžeš teda okrajové mapy udělat
  tak, aby byly směrem k horám neprůchozí?“): mapa uvnitř, která sousedí s horskou mapou, má na
  každém okraji k horám horský masiv, přes který se nedá projít (jako masivy dnešního průsmyku
  podél okraje – návrh Clauda). Brána má ve stěně mezeru pro stezku, mapa u průlomu mezeru pro
  řeku.
- **Brány = průsmyky** (jako dnes): kde stezka kostry přechází hory, je na poslední mapě pod
  horami brána s prémiovým průsmykem; masivy průsmyku stojí na straně hor (od 9. 12. 2026,
  předtím los strany – Rozhodnutí plánu 11).
- **Řeky** (Martin: „Mohou pramenit v horách“): prameny jsou pod hřebeny, řeky tečou dovnitř
  kotliny a slévají se. Ven odtékají 1–3 průlomy horami – návrh Clauda, plyne z dřívějšího „bez
  moře a jezer“ (Martin 8. 11. a 28. 11. 2026): voda musí odtéct ven. Mapy pramenů v horách
  i průlomy jsou horské mapy – nikdo je nedostane. Podíl map s řekou uvnitř zůstane ≈ 10–12 %
  (přeladí se meze povodí a šířky řek). Řeky zpoza hor nepřitékají.
- **Mění se graf kostry** – nové odvodnění; zlatý otisk kostry se přepíše (do nasazení pro testery
  smí – Krajiny zpětně do spuštění). Uložená sídla si drží svůj výřez mapy; vývojový svět
  `bohemia_play` se naseeduje znovu.
- **Mapa světa** (vývojový mód) kreslí hory, průlomy a novou hranici.

### Rozhodnutí plánu (návrh Clauda, 9. 12. 2026)

Technické volby a doplňky, které Martin nerozhodl. Plán implementace:
[2026-12-09-mountain-border.md](../superpowers/plans/2026-12-09-mountain-border.md).

1. **Tvar hranice** – hvězdicovitý kolem políčka 0,0: vzdálenost hranice ve směru `θ` je
   `r(θ) = 100 + 15 · (2n(θ) − 1)` map, oříznutá na 85–115; `n` je pomalý šum po obvodu (10 uzlů,
   druhá oktáva 24 uzlů s podílem 0,3). Políčko je uvnitř, když `x² + y² ≤ r(θ)²`. Pak zůstane jen
   souvislý kus s políčkem 0,0, díry se zaplní, zářezy hor široké jednu mapu (mapa mimo vnitřek
   se třemi sousedy uvnitř) se zaplní a výběžky jedné mapy (mapa uvnitř s horami na protějších
   stranách) se odeberou – opakovaně do ustálení. Okrajová mapa tak nikdy nemá hory naproti sobě
   a brány se dál řadí kolem středu.
2. **Pás hor** – horská je každá mapa mimo vnitřek nejvýš `w` map od něj (počítáno po stranách
   map), `w` = 2–5 podle směru (vlastní pomalý šum, 8 uzlů). Za horami je venku – cizí země.
3. **Maska jednou na seed** – vnitřek, hory a venku se spočítají jednou pro seed světa a drží
   v paměti; kdo se ptá (umístění, pochod, výřez mapy), jen čte. Stejně na serveru i v prohlížeči.
4. **Řeky v kotlině** – odvodnění nad vnitřkem a horami:
   - **Průlomy:** 1–3 ze seedu, ve směrech rovnoměrně kolem středu s odchylkou; průlom je horská
     mapa na vnějším kraji pásu nejblíž svému směru a voda jím odtéká ven.
   - **Výška** = nejlevnější cesta k průlomu: vstup na mapu uvnitř stojí 1 a víc podle pomalého
     šumu (údolí), na horskou mapu víc. Mapa odtéká k nejnižšímu sousedovi, takže kruh nevznikne;
     hory odtékají dovnitř kotliny, kromě okolí průlomu.
   - **Doladění měřením** (Úloha 8, návrh Clauda 9. 12. 2026): cesta po řádcích a sloupcích map
     táhla řeky desítky map rovně (nejdelší rovný úsek 64–95 map, rovně 65–69 % map s řekou) –
     na mapě světa dlouhé svislé a vodorovné čáry. Proto: výška se počítá jako vzdálenost
     vzdušnou čarou (rychlý pochod – fast marching), mapa uvnitř odtéká k nižšímu sousedovi
     v řádku, nebo ve sloupci losem s vahou podle spádu (řeka v průměru teče po spádu a střídá
     směry), šum údolí má mřížku otočenou o ≈ 37° (údolí nevedou po řádcích map) a cena vstupu
     uvnitř je 1–16 (`costSpread` 16 místo 6 – řeky se v údolích slévají a netečou souběžně vedle
     sebe). Horská mapa odtéká k nižšímu sousedovi blíž vnitřku, v soutěsce k průlomu
     k nejnižšímu. Řeka pak teče rovně 55–58 % map s řekou, nejdelší rovný úsek 23–35 map.
   - **Povodí** = přesně počet map, které do mapy odtékají, bez stropu. Mimo vnitřek a hory nic
     neteče – řeky zpoza hor nepřitékají.
   - Řeka smí téct do všech čtyř stran (i na sever); boční odtok, pomalý sklon a strop povodí
     dosavadního odvodnění zaniknou. Počítá se jednou na seed světa.
   - Prameny v horách smějí být, nejsou vynucené (Martin: „Mohou pramenit v horách“) – měření jen
     vypíše, kde prameny leží.
5. **Verze grafu `world: 1` zůstává** – do nasazení se graf mění na místě jako vrstvy krajiny;
   podle verze se nic nevětví. Zlatý otisk kostry se přepíše a přibude okno přes hranici (průlom
   i brána).
6. **Stezky** – síť uzlů a spojení beze změny; spojení se roztřídí: **vnitřní** (oba uzly i celá
   cesta uvnitř), **brána** (právě jeden uzel uvnitř – stezka vede od vnitřního uzlu přes poslední
   mapu uvnitř o mapu dál do hor, do mezery ve stěně, a dál nic) a **zrušené** – ostatní, mezi
   nimi vnitřní spojení, jehož ohyb vede horami (Otevřené otázky 4). Brány se hledají nad
   netříděnou sítí.
7. **Brány** se hledají jako dosud nad novým vnitřkem: spojení s právě jedním uzlem uvnitř,
   přechod = poslední mapa uvnitř, z brodu posun dovnitř. Vzdálenost k sousední bráně = počet
   hraničních map (uvnitř se sousedem v horách) mezi přechody.
8. **Výřez mapy** dostane volitelné **strany k horám** (N, E, S, W – strany mapy uvnitř, za
   kterými je horská mapa). Výřez uložený dřív je nemá a krajina z něj vyjde bit po bitu jako dřív.
   Suchá mapa u hor má výřez jen se stranami k horám; místo v kostře dál jen podle řek a stezek –
   okrajová mapa bez řeky a stezky je suchá.
9. **Stěna k horám** – zóny z výřezu, stejně na serveru i v prohlížeči: neprůchozí pás od okraje
   strany k horám (12 políček – 180 m; pochod vojska, výjezd, výprava i karavany ve scéně) a pod
   ním svah masivu (stopa do 50 políček – 750 m od okraje); mezera ± 10 políček (150 m) kolem
   každého bodu řeky a stezky na té straně. Terén jako masivy průsmyku (u okraje
   75–115 m, vlna podél okraje), v rohu dvou stran vyšší z obou; v mezeře údolí do úrovně okolí.
   Ves aspoň 76 políček od strany k horám jako u průsmyku; potok mapy nezačíná ani nekončí na
   straně k horám. Vesničanů se stěna netýká – za okraj mapy nechodí. Masiv se staví na hotový
   terén jako masivy průsmyku (koryto potoka by ho jinak srovnalo svahy údolí): potok a ves se
   stopě masivu vyhnou už při výběru, kolem vody (řeka, potok) je v masivu údolí jako v mezeře
   a rovina vsi zůstane (Úloha 10, návrh Clauda). V rohu kotliny teče potok mezi dvěma
   sousedními stranami mimo hory; soutok potoků se na mapě u hor nestaví.
10. **Pásmo srovnatelnosti** měří mapu u hor tak, aby jí masiv neubral: převýšení bez stopy
    masivu, podíl lesa celé mapy (masiv je les jako jinde) a úrodná políčka celé mapy s dolní
    mezí zmenšenou podílem mapy mimo stopu (u jedné strany ≈ 0,6, v rohu ≈ 0,4 – pole na masivu
    nejsou); okolí vsi beze změny (Otevřené otázky 5 – doporučení). Úloha 10 (návrh Clauda, 9. 12. 2026): měření bez stopy masivu i u lesa a úrodných políček (jako u řeky bez koryta
    a nivy) by mapu v rohu kotliny vyřadilo skoro vždy – zbytek mapy je hlavně louka kolem vsi
    (les 0,43–0,53, úrodná 1 600–2 400 políček na 30 seedech).
11. **Brána** – masivy průsmyku stojí na straně k horám u bodu stezky, kde se vejdou; když takový
    bod není, los strany jako dosud. Na straně průsmyku stěnu nahradí masivy průsmyku.
    Úloha 11 (návrh Clauda, 9. 12. 2026): průsmyk je ta stěna s mezerou pro stezku – jeden
    masiv; zóny stěny (pás, stopa) platí na jeho straně dál. Potok z průlomu teče jako dosud
    k protější straně, pásem stěny jiné strany neprojde a její stopě se vyhne; voda od okraje
    k okraji počítá stranu k horám jen mezerou ve stěně (potok z průlomu, výtok řeky). Předhůří
    průsmyku se na masiv stěny jiné strany (roh kotliny) nevrší – k její stopě končí oblým
    svahem. Bod stezky k horám u rohu mapy (do 30 políček) by průlom poslal naproti horám, kde
    se ves nevejde 76 políček od obou protějších stran, a v rohu kotliny do 45 políček od rohu se
    sousední stranou k horám by potok z průlomu pramenil pod masivem stěny – průsmyk by nevznikl.
    Proto bod stezky na hranici světa leží aspoň 30 políček od rohu, v rohu kotliny aspoň 50 od
    toho rohu (Body na okraji; návrh Clauda 9. 12. 2026,
    technika – mění jen bod na hraně brány a první hory, tu mapu nikdo nedostane) a brána, kde
    se průlom přesto nevejde, průsmyk nenabízí. Brány 5 seedů světa (1, 2, 3, 500 001,
    20 270 101; kostra po doladění): ze 155 bran **137 s průsmykem na straně hor**, 12
    posunutých z brodu dovnitř (bez hor, průsmyk jako dosud), 1 posunutá dovnitř bez bodu pro
    průlom (průsmyk nenabízí) a 5 bez místa sídla (brána na mapě s řekou, na křižovatce, na konci
    stezky – jako dosud); průsmyk vznikl na všech 149 branách, které ho nabízejí. Před opravou
    (kostra před doladěním) 119 „na straně hor“, z toho 20 v rohu kotliny ve stopě stěny
    (nevznikly), 18 jen s bodem naproti horám a 6 bez bodu pro průlom.
12. **Nákazy** – stav vsi nese jen seed nákaz, ne seed světa, proto vlny počítají s rámcem: kruhem
    o největším poloměru vnitřku (115 map). Vlna dobytčího moru vstoupí z bodu na kružnici rámce
    (na hranici nebo za ní), sarančata přiletí od strany rámce; vsi jsou jen uvnitř hranice. Stav
    vsi se nemění, bez převodu.
13. **Umístění** (nováčci, vsi synů, stěhování, odříznuté shluky) jen uvnitř nového vnitřku místo
    kruhu.
14. **Pochod a výpravy** – rozkaz zná seed světa (web i worker); horské políčko i venek jsou
    nedosažitelné.
15. **Popis světa** – jen převod na nový vnitřek; „hranice“ dál tam, kde řeka odtéká ven
    (průlomem), stezka ven vede jen branou. Žádné nové texty.
16. **Mapa světa (vývojový mód)** kreslí horské mapy, průlomy, obrys hranice a brány; velikost
    výkresu z obdélníku hor. Kruh zanikne.

### Výsledky měření hranice

`npx tsx packages/game/scripts/measure-skeleton.ts --world` (plán hranice, Úloha 8 – návrh Clauda, 9. 12. 2026). Čísla řek: povodí od 75 map, šířky 75/97/137/230/500 → 25–45 m, `costSpread` 16,
`valleyWavelength` 12, `mountainCost` 30 (Řeky – odvodnění po políčkách; Rozhodnutí plánu 4).
„Rovně“ = mapa, kterou řeka teče z jedné strany na protější bez přítoku; „rovný úsek“ = kolik map
za sebou teče řeka stejným směrem. Před doladěním (Úloha 6) v závorce.

| Seed       | Uvnitř / hory  | Poloměr vnitřku | Průlomy | Řeka uvnitř     | 45 m        | Rovně       | Nejdelší rovný úsek | Prameny (od hor, medián) | Brány (`mapsToNext`) | Zrušená spojení |
| ---------- | -------------- | --------------- | ------- | --------------- | ----------- | ----------- | ------------------- | ------------------------ | -------------------- | --------------- |
| 1          | 29 704 / 1 877 | 86–109          | 3       | 11,5 % (11,1 %) | 28 % (26 %) | 57 % (68 %) | 23 (78)             | 154 (27 map)             | 33 (1–42)            | 2 (vnitřní 1)   |
| 2          | 31 276 / 2 042 | 86–108          | 3       | 10,4 % (11,3 %) | 34 % (31 %) | 58 % (69 %) | 28 (77)             | 164 (32 map)             | 27 (4–62)            | 0               |
| 3          | 32 574 / 2 066 | 90–113          | 1       | 11,7 % (10,7 %) | 32 % (34 %) | 56 % (65 %) | 35 (95)             | 178 (30 map)             | 33 (0–45)            | 1 (vnitřní 1)   |
| 500 001    | 31 401 / 1 500 | 88–112          | 3       | 10,9 % (11,3 %) | 32 % (29 %) | 55 % (68 %) | 28 (65)             | 166 (29 map)             | 29 (1–42)            | 0               |
| 20 270 101 | 30 392 / 2 396 | 89–109          | 3       | 10,9 % (10,6 %) | 33 % (32 %) | 57 % (68 %) | 26 (64)             | 160 (26 map)             | 33 (1–40)            | 0               |

Šířky 25–40 m po 14–20 % map s řekou. Prameny jsou všechny uvnitř (v horách 0 – smějí být, nejsou
vynucené); horských map s řekou (soutěska k průlomu) 5–18. Stezka vede 8,2–8,6 % map uvnitř.
Výpočet jednou na seed: maska 8–50 ms, odvodnění 45–170 ms (dřívější Dijkstra 13–68 ms) na
vytíženém stroji; výřez pak ≈ 2 µs.

## Jména řek (Martin 9. 12. 2026)

Martin 9. 12. 2026: „Také by pomohlo, kdyby řeky ve světě měly svoje názvy“; na otázku, zda skutečná
jména českých řek, nebo vymyšlená ve stejném duchu: „Vymyšlená“.

- **Jedno jméno na tok** (návrh Clauda): řeka má jméno od pramene; na soutoku pokračuje jméno
  většího toku (větší povodí), menší tok tam končí – jako u skutečných řek.
- **Jména** (návrh Clauda): vymyšlená ze staročeských kořenů a obvyklých přípon říčních jmen
  (-ava, -ice, -nice, -ka, -ná…), deterministicky ze seedu světa a pramene; v jednom světě se
  neopakují.
- **Kde je hráč uvidí** (návrh Clauda): v popisu světa všude, kde dnes padne „řeka“, a ve
  vývojové mapě světa u toku.

## Uložení, verze vrstev a vývojová sídla

- **Sídlo si pamatuje svůj výřez** (`settlement.skeleton`, JSON; null = suchá mapa) tak, jako si
  pamatuje seed. Krajina se generuje z uloženého výřezu, ne z políčka – nezmění ji přesun
  odříznutého shluku ani pozdější úprava kostry. Prázdné políčko (pochod vojska) bere výřez
  z kostry světa.
- **Verze vrstev:** nová vrstva `skeleton: 1` – jen u map s neprázdným výřezem; mapa bez ní se
  generuje jako dnes. Prémie na kostře = `premium: 2`. Zlaté otisky: všechny dosavadní verze beze
  změny a nové otisky map s výřezem (rovná řeka, ohyb, soutok řek, pramen, stezka, brod,
  křižovatka).
- **Graf kostry světa** (odvodnění, uzly, spojení, body na okraji, čísla `SKELETON`) nese ve
  výřezu verzi `world: 1` a **po ostrém spuštění se nesmí změnit** – stejně jako `WORLD_SEED`:
  prázdná políčka by dostala jiný výřez než jejich uložení sousedé. Hlídá to zlatý otisk kostry.
  Do spuštění se smí měnit libovolně (landscape.md – Verze vrstev: „do ostrého spuštění se
  generátor smí měnit libovolně“).
- **Vývojová sídla:** uložená vývojová sídla se do sdíleného světa nepřenášejí (premium-landscapes.md
  – Kostra světa). Sídla vývojové databáze bez výřezu zůstanou, jak jsou (drží je zlaté otisky),
  i když přes jejich políčko kostra vede; prémie s náhodným vstupem a výstupem řeky (`premium: 1`)
  zůstane jen ve vývoji. Skript `skeleton-check` (jen čte) vypíše sídla, jejichž uložený výřez se
  liší od kostry světa. Ostrý svět začne s prázdnou databází – nic se nepřevádí.

## Kde všude kostra působí

- **Pochod vojska** mapou po mapě ([válka](war.md)): řeka je překážka, přejde se brodem; prázdná
  políčka mají krajinu i s kostrou.
- **Ryby, voda a překážky:** loviště vsi u řeky, vzhled a zvuk vody, stromy podél břehů – přes osu
  všech vod, nově s víc řekami na jedné mapě (soutok řek).
- **Obchod se sousedy:** stezka kostry otevírá směry (výše); sousedé jsou skutečné vsi ([obchod](markets.md)).
- **Cizí kupci** (plán 4 obchodu, 26. 11. 2026): ve vsi u stezky stojí kupci tržní den čtyřikrát do roka a spojení; plán je čistá funkce seedu světa, spojení stezky a roku, graf kostry se jen čte a nemění ([obchod](markets.md), Rozhodnutí plánu 4, bod 5). Ves dostane zastávky jen z uloženého výřezu sídla – sídlo bez výřezu nebo bez stezky v něm kupce nevidí. Od 4. 12. 2026 dálkové karavany z cizích zemí branami na hranici napříč světem; kupci stojí jen ve vsích, kudy karavana projede ([obchod](markets.md) – Dálkové karavany).

## Později

Mapa světa s kostrou (pohled pro hráče, volba směru odchodu syna), cesta po stezce rychlejší než
mimo ni (zásilky) – vojsko a výjezd už jdou po druhu cesty ([mosty](bridges.md)) –, povodně řek
([katastrofy](disasters.md)), samostatná jezera bez řeky (jen na nových políčkách).

## Otevřené otázky

1. ~~**Řeky tečou k jihu.**~~ Rozhodnuto 8. 11. 2026 (Martin: „Zatím jen A“) – k jihu, bez jezer
   a moře; jezera a moře možná později. Ve světě bez hranic nemají řeky kam dotéct; návrh: všechny tečou
   zhruba k jihu (s dlouhými oblouky na východ a západ), nikdy nekončí a jen se slévají. Druhá
   možnost: jezera, do kterých řeky ústí – nový druh krajiny navíc a „díry“ v mřížce.
   **Doporučení:** k jihu, bez jezer.
   Potvrzeno před spuštěním 28. 11. 2026 (Martin: „Zatím bez jezer a moří“) – kostra se po
   spuštění nemění, takže jezero s řekou ani moře už nepřibudou.
2. ~~**Hustota kostry.**~~ Rozhodnuto 8. 11. 2026 (Martin: „a“) – takto, doladit do spuštění. Návrh: řeka ≈ 1 mapa z 9, stezka ≈ 1 z 12, brod ≈ 1 ze 100–150, ≈ 4 z 5
   map bez kostry. Víc kostry = víc vsí synů s řekou a hotovou stezkou, ale hráčům bez pozvánky
   se zmenší výběr suchých míst. **Doporučení:** takto a doladit do spuštění.
3. ~~**Kostra i na mapách synů a NPC.**~~ Rozhodnuto 8. 11. 2026 – Martin: „NPC budou mít
   normální mapy. Prémiové jen lidští hráči“; ves syna (NPC vojvody) se umístí jen na mapu bez
   kostry (nejbližší suchou), jako odříznutý nováček (Martin: „ok“; od 26. 11. 2026 smí i na mapu se stezkou bez řeky – markets.md, Rozhodnutí plánu 4, bod 11). Původní text otázky: Ves syna nebo NPC na stezce kostry dostane hotovou zemskou
   stezku (obchod hned), na řece řeku – bez prvků prémie. Hráč to získá volbou směru odchodu syna,
   ne náhodou. Druhá možnost: na průměrných mapách jen vyšlapaná cesta, kterou si ves sama
   dostaví. **Doporučení:** stejně pro všechny mapy (vlastnost světa).
4. ~~**Vnitřní stezka přes hory.**~~ Rozhodnuto 9. 12. 2026 – **zrušit** (návrh Clauda, plyne
   z Martinova „Platí to“ 9. 12. 2026 na „přes hory se ani nechodí – svět se opouští jen branami“).
   Stezka mezi dvěma mapami uvnitř může ohybem spojení uhnout na pár map do hor a vrátit se.
   Možnosti byly: zrušit (vsi zůstanou spojené jinudy, nebo budou na konci stezky), udělat z obou
   míst brány, nebo ji nechat vést přes hory. Brána má vést do cizích zemí, ne zpátky do kotliny.
5. ~~**Okrajová mapa pod horami jako místo pro hráče.**~~ Rozhodnuto 9. 12. 2026 – Martin:
   „Přeskočit, dokud jsou jinde volné“. Mapu uvnitř se stranou k horám (masiv) dostane nováček,
   svobodný, pozvaný, odříznutý shluk, ves syna i stěhování, jen když jinde podle pravidel hledání
   (prstence, odstupy, co nejdál) volné místo není; svobodný jde co nejdál na mapu, která pod
   horami není. Brána s průsmykem se nepřeskakuje – průsmyk dostane, kdo ho dostával dřív (návrh
   Clauda). Původní text otázky: U jedné strany zabere svah masivu asi půl kilometru (≈ třetinu
   mapy, v rohu víc) – les, zvěř a kámen, pole ne. Dávat ji nováčkům a synům jako každou jinou
   mapu, když louky a pole kolem vsi zůstanou jako jinde, nebo ji přeskočit, dokud jsou jiné
   volné? Doporučení bylo: jako jinou mapu – pásmo srovnatelnosti ji změří bez masivu, jako mapu
   s řekou bez koryta a nivy (Hranice po horách – Rozhodnutí plánu 10).

## Rozhodnutí

| Rozhodnutí                                                                                                                                                                                   | Kdo                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Navazují jen řeky a stezky (kostra), zbytek terénu každá mapa vlastní                                                                                                                        | návrh Clauda, Martin („Ano, takhle bychom to mohli udělat“)                                                                                                      |
| Vymyšlený svět bez hranic, roste s hráči – zatím ohraničený (níž)                                                                                                                            | Martin (8. 11. 2026)                                                                                                                                             |
| Svět zatím ohraničený: hráči uvnitř ~~kruhu ≈ 100 map od středu~~ hranice (od 9. 12. 2026 po horách), za hranicí cizí země bez jmen                                                          | Martin (4. 12. 2026 – „Zatím a“, „Nebudeme to pojmenovávat“)                                                                                                     |
| Průsmyk jen na hranici světa (uvnitř světa se ruší)                                                                                                                                          | Martin (4. 12. 2026 – „No ale průsmyky mají být jenom na hranici“)                                                                                               |
| Hraniční průsmyk (brána) všude, kde stezka kostry hranici přechází (≈ 30), hráč se tam smí usadit; ≈ 100 karavan ročně vjede náhodnou branou a vyjede jinou                                  | Martin (4. 12. 2026 – „prémiová krajina průsmyk je přesně o tomhle“, „Ano“)                                                                                      |
| ~~Hranice `x² + y² ≤ 100²`~~ (od 9. 12. 2026 po horách); brána na spojení s jedním uzlem venku, na brodu posunutá dovnitř; bez meze objížďky; za hranici nikdo nedojde, ~~kostra pokračuje~~ | návrh Clauda (4. 12. 2026)                                                                                                                                       |
| Hranice po horách – kotlina obklopená pásem horských map, brány v průsmycích; horskou mapu nikdo nedostane, přes hory se nechodí                                                             | Martin (9. 12. 2026 – „Ano hranoci po horách“, „takovou mapu nesmí nikdo dostat“, „Platí to“)                                                                    |
| Okrajové mapy mají k horám neprůchozí stěnu s mezerou pro stezku brány a řeku průlomu                                                                                                        | Martin (9. 12. 2026), podoba stěny návrh Clauda                                                                                                                  |
| Hranice 85–115 map od středu, pás hor 2–5 map, 1–3 průlomy, povodí bez stropu, stezka s ohybem přes hory zrušena (Hranice po horách – Rozhodnutí plánu 1–16)                                 | návrh Clauda (9. 12. 2026)                                                                                                                                       |
| Okrajovou mapu pod horami hráč dostane, jen když jinde volné místo není; brána s průsmykem beze změny (Otevřené otázky 5)                                                                    | Martin (9. 12. 2026 – „Přeskočit, dokud jsou jinde volné“), brána návrh Clauda                                                                                   |
| Stezka kostry nové vsi je vyšlapaná cesta, hráč ji smí vylepšit až na vozovou                                                                                                                | Martin (4. 12. 2026 – „vyšlapaná cesta“, „Žádné stávající vsi neexistují“)                                                                                       |
| Bez jezer a moře na kostře – po spuštění už nepřibudou; samostatné jezero bez řeky jen na nových políčkách                                                                                   | Martin (28. 11. 2026), návrh Clauda (samostatné jezero)                                                                                                          |
| Kostra = čistá funkce seedu světa a souřadnic; řeky odvodněním po políčkách, stezky sítí uzlů v blocích 20 × 20                                                                              | návrh Clauda                                                                                                                                                     |
| Povodí ≥ 500 map = řeka, šířka 25–45 m podle povodí; body na okraji 24–103, stezka 16 políček od řeky                                                                                        | návrh Clauda                                                                                                                                                     |
| Typy kostry jen na odpovídajícím místě, ostatní typy jen na suchých mapách; `placeSeat` o nejvýš jeden prstenec dál                                                                          | návrh Clauda                                                                                                                                                     |
| Odříznutý shluk suchý a jen na suchá políčka; svobodný bez vsi dostane krajinu z políčka světa; typ kostry patří místu                                                                       | návrh Clauda                                                                                                                                                     |
| Mapa s řekou: řeka první, potok přítokem, ves ≥ 300 m od řeky, celé pásmo bez koryta a nivy v celomapových mezích                                                                            | návrh Clauda                                                                                                                                                     |
| Prémie na kostře `premium: 2`, vrstva `skeleton: 1`, výřez uložený u sídla; graf kostry se po spuštění nemění                                                                                | návrh Clauda                                                                                                                                                     |
| Stezka kostry je hotová dálková cesta na každé mapě, kudy vede                                                                                                                               | návrh Clauda (Otevřené otázky 3)                                                                                                                                 |
| Vývojová sídla před kostrou zůstávají beze změny; `skeleton-check` jen hlásí rozdíly, ostrý svět začíná prázdný                                                                              | návrh Clauda                                                                                                                                                     |
| Průsmyk jen na stezce s dlouhou objížďkou                                                                                                                                                    | Martin (2. 12. 2026 – „Jo“, „ok“)                                                                                                                                |
| Mez objížďky průsmyku 100 map, bez objížďky v okně = nekonečno; bez náhrady, když průsmyk v dosahu není                                                                                      | návrh Clauda (měření 2. 12. 2026)                                                                                                                                |
| Niva a Skalní meandr i na řece bez stezky (brod jen pro vesničany), obchodní stezka je u nich asset; průsmyku nejméně, meandru zhruba jako soutoku                                           | Martin (2. 12. 2026 – „Nejméně by mělo být průsmyku. Skalního meandru by mělo být víceméně stejně jako soutoku“, „Ano, dejme u nich stezku jako jeden z assetů“) |
| Řeka v ohybu jen soutok, brod v ohybu bez sídla hráče – jen při umístění nového sídla (`worldSeatSlot`), uložená sídla beze změny                                                            | návrh Clauda (3. 12. 2026 – oprava: tvar nivy a meandru se do ohybu často nevejde, vstup pozvaného 20–28 s)                                                      |
