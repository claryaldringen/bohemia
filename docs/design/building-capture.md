# Dobývání budov – probít se dovnitř a mít k dispozici vybavení

> **Stav:** implementováno (13. 12. 2026) – schváleno Martinem 13. 12. 2026 („Ano, schvaluji“),
> přepracováno na dům bez stavu „obsazený“. Navazuje na
> [skupiny](groups.md) (Útok na dům, Útok na kostel, Obchod skupiny ve vsi), [bourání](demolition.md)
> (Rozebrat a Zapálit) a [válku](war.md) (Kořist). Dobytí vsi: [village-conquest.md](village-conquest.md).
> Kód: [docs/code/web-ui.md](../code/web-ui.md) (rozhraní), [docs/code/war.md](../code/war.md),
> [docs/code/journey.md](../code/journey.md) a [docs/code/village-buildings.md](../code/village-buildings.md).

## Proč

Martin 12. 12. 2026: „Pojďme ještě opravit dobývání budov – pokud hráč dá svým mužům rozkaz
zaútočit na nějakou budovu, tak pokud je ta budova dostupná, vojáci se pokusí probít dovnitř
a budovu vyplenit.“

Dnes Útok na dům a na kostel znamená vyplenit naráz a zapálit ([skupiny](groups.md) – Útok na dům,
body 6–10). Hráč nemá jak dům jen vybrat a nechat stát, ani v něm nechat své lidi jíst.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** Útok na budovu, do které se dá vejít, znamená probít se dovnitř a mít k dispozici její
  vybavení – odvézt ho, nebo ho nechat na místě svým lidem. Zapálit jde tlačítkem, když ji má hráč k dispozici.
- **Ne-cíl:** dobytí vsi, dvě vsi na jedné mapě, odzbrojení a usazení – [dobytí
  vsi](village-conquest.md).
- **Anti-cíl:** dům se stavem „obsazený“ (Martin 13. 12. 2026: „Nemyslím si, že by měl dům mít
  stav obsazený/neobsazený. Dům je dům, tomu je jedno, kdo se v něm nalézá a co s ním dělá“).

## Rozhodnutí Martina

- Martin 12. 12. 2026: „pokud je ta budova dostupná, vojáci se pokusí probít dovnitř a budovu vyplenit.“
- Martin 12. 12. 2026 (bez námitky k návrhu Clauda): budovy, do kterých se dá vejít (dům, dvorec, dílna,
  kostel), dobývá Útok; ohrada, modla, most, palisáda jako dnes. (Zapálit jde tlačítkem i Útokem s Ctrl –
  Martin 13. 12. 2026.)
- Martin 13. 12. 2026 k tomu, kdo může být v domě: „a“ – lidé se smějí zavřít v domě, dvorci i dílně jako
  v kostele (Vejít, boj u dveří jeden útočník proti dvěma obráncům, hořící střecha je vyžene ven);
  správce lidi do domů sám neposílá.
- Martin 13. 12. 2026 ke dveřím: „Kostel má zpravidla mohutné pevné dubové dveře. Obytné haty slovanů měly
  dvířka na kožených pantech, prakticky to nebyla překážka.“
- Martin 13. 12. 2026 k dílnám: „Tak v dílnách obvykle bývají ty nejcennější věci. NPC vojevůdce by dokonce
  měl plenit dílny přednostně“ – v dílně jsou výrobky a suroviny jejího řemesla; mince a zbroj ve
  dvorci.
- Martin 13. 12. 2026 k odvozu: „Udělejme to jako varantu obchodu - s tím, že nemusí být dosaženo kladného
  salda. Buď můžu z obsazené vesnice vyslat výpravu s věcmi a nebo můžu z nějaké své blízké
  vesnice vyslat výpravu pro věci“; k surovinám: „to se přece teď řeší tím obchodem“.
- Martin 13. 12. 2026: „Útok na dům znamená probít se dovnitř a mít k dispozici vybavení domu. Jestli ho
  hráč pomocí "obchodu" odveze pryč nebo ho nechá na místě k dispozici svým lidem, je jedno.
  Příklad - v domě je nějaké jídlo, tak vojáci na místě spotřebovávají to.“
- Martin 13. 12. 2026: „Když hráč pošle neozbrojeného člověka do nějakého domu, ten dům se stane obydlím
  toho člověka. To platí napříč celou hrou“; jediný požadavek je, aby v domě bylo místo.
- Martin 13. 12. 2026: „Dům je dům, tomu je jedno, kdo se v něm nalézá a co s ním dělá“ – dům nemá stav
  obsazený / neobsazený.

## Pravidla

### Které budovy

- **Dobývá se** obydlí (i dvorec), dílna a kostel – budovy, do kterých se dá vejít.
- **Jako dnes** ohrada, modla, svatyně, most, opevnění, jáma, humno, molo a ostatní stavby.

### Útok = probít se dovnitř

1. **Napřed boj o ves** – beze změny ([skupiny](groups.md) – Útok na dům, bod 1): Útok na budovu
   otevře nájezd na její ves (v míru začne válku), k budově se jde, až útočníci ves drží.
2. **Dostupná budova** – ke dveřím vede cesta po mapě jako dnes (bod 5); za zavřenou hradbou, až
   jsou útočníci uvnitř. Na budovu, ke které se dojít nedá, Útok bez Ctrl odmítne, s Ctrl ji zapálí střelci šípy (Zapálit
   níž).
3. **Lidé uvnitř** – dveře obydlí a dílny nejsou překážka (Martin 13. 12. 2026), útočníci
   rovnou bojují u dveří; dveře kostela vyrazí jako dnes (12 mužohodin, nejvýš 4 muži), dveře
   dvorce s lidmi uvnitř podle [dvorce](manor.md) (dřevěný 4 mužohodiny, kamenný 12, nejvýš 4 muži;
   Martin 13. 12. 2026). U dveří se
   bije jeden útočník proti dvěma obráncům, ostatní čekají ve frontě ([skupiny](groups.md) – Útok
   na kostel, body 5–6). Neozbrojení uvnitř se vzdají (zajatci) jako dnes venku.
4. **Pak** jsou útočníci uvnitř a vybavení budovy mají k dispozici (níž). Nic se samo nenaloží
   a nezapálí – útok skončí, skupina stojí u budovy.

### Vybavení budovy

- **Co v budově je** (návrh Clauda – stejné podíly jako dnes u plenění domu):
  - **obydlí** – jídlo domu (podíl zásob vsi podle spotřeby jeho obyvatel – [skupiny](groups.md),
    Útok na dům, bod 3);
  - **dílna** – výrobky a suroviny jejího řemesla, které ves má (hrnčíř hrnce a hlínu, kovář
    železo, rudu, uhlí a nástroje, uhlíř uhlí, lukař luky a šípy, šperkař zlato a šperky, rýžovník
    zlato, mincíř zlato k ražbě); víc dílen téhož řemesla po stejném dílu (Martin 13. 12. 2026);
  - **dvorec** – jídlo jako obydlí, mince a zbroj vsi (Martin 13. 12. 2026) a výrobky řemesel, jejichž
    dílnu ves nemá (návrh Clauda);
  - **kostel** – svíčky a víno na přijímání (Útok na kostel, bod 2 a otázka 1).
- **K dispozici** (Martin 13. 12. 2026: „pokud jsem v cizí vsi se kterou jsem v nepřátelství, mám
  k dispozici všechny zdroje v prázdných nebo mými lidmi obsazených stavbách“): na mapě vsi, se
  kterou je rod ve válce, má hráč vybavení všech budov, ve kterých nikdo není nebo jsou v nich jeho
  lidé. Budovu, ve které se zavřeli jiní lidé, má k dispozici, až se do ní probije (Útok výš).
- **Odvézt** – obchod bez placení (Martin 13. 12. 2026): na straně Dostaneš je vybavení budovy (i
  suroviny), hráč vybere, Dáš zůstane prázdná. Dvě cesty:
  1. **skupina ve vsi** – Obchod v panelu skupiny nabídne vybavení všech budov, které má hráč ve vsi
     k dispozici; muži a vozy naloží vybrané, hráč pak část skupiny pošle s nákladem domů;
  2. **výprava z blízké vlastní vsi** – jako výprava na trh s cílem v té vsi; co vzít, se vybere
     doma předem, výprava s vozy dojde, naloží a vrátí se.
- **Nechat na místě** (Martin 13. 12. 2026: „vojáci na místě spotřebovávají to“): lidé hráče na
  mapě té vsi jedí napřed jídlo z budov, které má k dispozici, teprve pak, co nesou (Martin 13. 12. 2026 – „viz bod 1“).
- **Ves o vybavení přijde**, jakmile ho útočníci odvezou nebo snědí – co zůstane, je dál její (Martin 13. 12. 2026 – „ano“).

### Lidé v budově

- **Ozbrojený, který vejde** do budovy (Vejít), se v ní zavře a brání ji (Martin 13. 12. 2026 – „a“):
  vlastní obydlí, dílna, kostel i budova cizí vsi, kterou mají jeho lidé k dispozici. Vejde se jich
  tolik, kolik budova pojme (obydlí podle míst, kostel podle kapacity, dílna jako obydlí stejné
  stavby – návrh Clauda). Uvnitř je nikdo nevidí, jedí jídlo budovy, pak co nesou, ven jdou
  rozkazem Vyjít.
- **Neozbrojený, kterého hráč pošle do obydlí, se v něm nastěhuje** (Martin 13. 12. 2026) – jen do
  obydlí, kde je volné místo (Martin 13. 12. 2026). Podrobně: [dobytí
  vsi](village-conquest.md) – Nastěhovat se.
- **Zajatci** v domě jsou vězni jako dnes.
- **Správce** lidi do budov sám neposílá (Martin 13. 12. 2026); **hořící střecha** je vyžene ven –
  nikdo neuhoří (jako kostel, bod 8).

### Zapálit

- **Tlačítkem** (Martin 13. 12. 2026: „Pokud dům obsadím, můžu ho přece sám zapálit tlačítkem“):
  budova, kterou má hráč k dispozici, má v panelu tlačítko Zapálit jako u vlastních staveb
  ([bourání](demolition.md) – Rozebrat a Zapálit); nejbližší schopný muž hráče na mapě k ní dojde
  a zapálí ji – chytne, jakmile dojde (návrh Clauda); ves požár odpočítá další den jako dnes.
- **Útokem s Ctrl rovnou** (Martin 13. 12. 2026: „útok s Ctrl může budovu skutečně rovnou zapálit -
  některé budovy budou na dobývání příliš složité a bude jednodušší je zapálit, např. kostel ve
  kterém se opevnili obránci vsi nebo dvorec vojvody, ve kterém se opevnili obránci“): bez
  probíjení dovnitř – doškovou střechu zapálí muž do 10 m, střelci zápalnými šípy z dostřelu,
  střechu kostela šípy nebo muž se žebříkem z lesa – jako dnešní zapálení ([skupiny](groups.md) –
  Útok na dům, body 9–10; Útok na kostel, bod 3). Nic se nevyplení – co je uvnitř, shoří. Lidé uvnitř
  vyjdou, jakmile střecha chytne (Útok na kostel, bod 8).
- **Budova, ke které se nedá dojít** (za vodou, za zavřenou hradbou v boji): Útok bez Ctrl ji
  odmítne důvodem u kurzoru („Ke dveřím se nedá dojít.“); s Ctrl ji zapálí střelci šípy jako dnes
  (návrh Clauda).
- **Kostel** – Útok kamkoli na kostel = probít se dveřmi; rozlišení střecha × dveře nahradí Ctrl
  (návrh Clauda).

### NPC velitel

- Po vyhraném boji se probíjí do budov podle toho, kde je nejvíc cenností (Martin 13. 12. 2026:
  „nejvíc cenností bude v kostele, pak ve dvorci, pak v dílnách a pak až v prostých obydlích“) –
  **kostel, dvorec, dílny, obydlí**, v každé skupině od nejbližší, a odveze z nich vybavení od
  nejcennějšího za kg, dokud kořist nedosáhne nosnosti; pak jde domů jako dnes. Nezapaluje (beze
  změny). Dnešní „NPC velitel kostely nenapadá“ tím padá.

## Rozhraní (jako v 0 A.D.)

- **Kurzor Útoku** na budovu = probít se; s Ctrl kurzor zapálení. Důvody u kurzoru jako dnes.
- **Zapálit** – tlačítko v panelu budovy, kterou mají lidé hráče k dispozici.
- **Obchod** v panelu skupiny na mapě vsi, se kterou je rod ve válce, otevře dialog odvozu
  (Dostaneš = vybavení budov, které má hráč k dispozici, Dáš prázdná).
- **Vejít** pravým tlačítkem s výběrem na budovu.

## Přístupy (návrh Clauda)

1. **Přístup z války a z toho, kdo je uvnitř** (doporučeno): krok výpravy spočítá, které budovy vsi
   má hráč k dispozici (válka, budova prázdná nebo s jeho lidmi); ves se o odvezeném a snědeném dozví schránkou jako dnes
   o plenění domu. Dům žádný stav nemá.
2. ~~Obsazená budova se stavem ve vsi~~ (původní návrh) – zrušeno: dům nemá stav obsazený
   (Martin 13. 12. 2026).

## Rozhodnutí plánu (návrh Clauda)

Technika a volby, které plynou z návrhu; zapsal je plán 2026-12-13-building-capture (návrh Clauda)
(13. 12. 2026 – Martin smí vetovat).

1. **K dispozici** (`buildingsAtHand`) – válka jako u obchodu skupiny (`alarmOf` + `enemyHouses`; ves bez rodu ve válce není); budova stojí (obydlí, dílna, dvorec, kostel se střechou); uvnitř nejsou hloučky jiného rodu (`PartyPresence.houseId` ≠ rod výpravy). „Jeho lidé“ = celý rod. Obyvatelé vsi (simulace) se nepočítají – jako dnes u kostela (`churchOccupants`). Poražení u dveří (`JourneyState.doors`, `JourneyChurch.beaten`) se nepočítají; zranění obránci, kteří po prohraném boji zůstali uvnitř, uvnitř zůstanou a budovu neblokují.
2. **Lhůta schránky** – ves se o vzatém dozví `building-taken` na den výpravy + 1; výprava zapíše vzaté do `JourneyState.taken` (po vsích a dnech) a odečítá ho, dokud ves den nezapsala (`village.lastDay`); zápisy se dnem < den výpravy zapomene (bariéra `villageAt`). Dvě různé výpravy v týž den – ves vydá nejvýš, co má (jako dnes obchod skupiny).
3. **Vybavení** = `buildingStock` bez osiva a bez zrna z útěku (`keptGrain`) – jako dnešní plenění; podíl budovy se počítá ze zásob vsi v den výpravy (co ves vyrobí nebo jinde ztratí, mění i podíl – jako dnes u plenění domu). Zapálit a Ctrl – budova shoří i s osivem (jako dnes šípy).
4. **Odvoz** bere po budovách v pořadí `enterableBuildings`, každé budově jedno `building-taken`; co se nevejde, zůstane v budově (Martin 9. 12. 2026: „Co nepoberou, nechají v domě.“) – po druzích v pořadí `TRADE_GOODS`, poslední díl do zbytku nosnosti, kusové zboží celými kusy; mince a zlato neváží (vždy celé). Obilí napřed do jídla lidí, jídlo, víno a vosk do kořisti, ostatní zboží, mince, zlato a suroviny do nákladu stáda (smí ho nést jen hlouček stáda – jako `purchaseFits`).
5. **Suroviny** (`CraftRaw` – Martin 13. 12. 2026: „to se přece teď řeší tím obchodem“) – na straně Dostaneš; hmotnost: hlína, ruda, houba v kg, hrot `ARROWHEAD.ironG` / 1000 kg, kláda `TRADE_GOOD_VALUES.logs.carryKg`; doma houba a hroty do zásob řemesel (`crafts`), hlína, ruda a klády do první stojící dílny řemesla podle `CAPTURE.craftRaw` (podle id) – bez ní Otázka 1.
6. **Útok** – cíl nese `mode`: bez Ctrl `enter`, s Ctrl `burn`, bez `mode` starší bod. Boj o ves i s Ctrl jako dnes (spec, bod 1). `enter`: prázdná budova – dojdou ke dveřím, útok skončí; lidé uvnitř – boj u dveří (kostel napřed vyrazí), po výhře útok skončí; dveře nedostupné (zjistí až krok) – útok skončí bez události. `burn`: obydlí zapálí muž do 10 m, za vodou šípy; kostel šípy nebo žebřík; nic se nevyplení.
7. **Ctrl na obydlí s lidmi uvnitř** – jako kostel (groups.md – Útok na kostel, bod 8): lidé vyjdou (`smoke-out`), útok přejde na první jejich skupinu, která stojí venku.
8. **Vejít** – ozbrojení (`fightStrength(…).armed` – muž rodu, muž v letech obránce) do obydlí, dílny a dvorce vlastní vsi výpravy a do budovy cizí vsi, která je k dispozici; do vlastního kostela jako dnes (vlastní lidé, kolik se vejde). Lidé ze vsi ve výběru jdou jen ozbrojení. Neozbrojení do obydlí nevejdou (stojí u dveří) – nastěhování je v plánu dobytí vsi. Zajatci jen do obydlí vlastní vsi jako dnes (bez meze). Kapacita minus lidé výprav uvnitř; zajatci a obyvatelé se nepočítají.
9. **Jídlo** – v budově vlastní vsi jedí jako dnes na mapě vlastní vsi (jídlo budovy = zásoby vsi, `refillAtHome`); na mapě vsi ve válce jedí lidé (ne zajatci, jen se zásobou `foodKg` – jako dnes) napřed z budovy, ve které jsou, pak z ostatních budov k dispozici v jejich pořadí, poměrně ze všech jedlých druhů (bez vosku – jako `edibleLootKg`), teprve pak, co nesou.
10. **Zapálit tlačítkem** – budova k dispozici a na mapě její vsi stojí živý člověk výpravy (ne zajatec); nejbližší schopný muž k ní dojde a zapálí ji, chytne, jakmile dojde (návrh Clauda – „nikdo nechodí“ ve hře nedává smysl); shoří s tím, co v ní je; lidé výpravy uvnitř vyjdou.
11. **Výprava pro věci** – skupina výpravy (`JourneyParty.fetch`), kterou hráč neřídí (jako posel – je vidět a dá se napadnout): lidé a vozy z vlastní vsi (posádka jako výprava na trh – `marketCrew`, lidé v pořadí `pickMessenger`), dojde k dvorci cílové vsi, naloží vybrané, kolik je k dispozici a unese, a jde domů; mezitím mír nebo nic k dispozici – domů prázdná; napadená – po boji domů. Cíl: ves z přehledu trhu, se kterou je rod ve válce (Otázka 2).
12. **Odvoz skupinou** – nový příkaz `take-goods` (obchod `trade` s vsí ve válce dál odmítá `at-war`); v panelu je místo zašedlého Obchodu (`tradeWhy`) Obchod v režimu odvozu (`PartyView.take`).
13. **Pravé tlačítko** na cizí budovu: k dispozici → Vejít; jinak za války Útok (jako dnes). Tlačítko Útok je vždy Útok. **Ctrl** = `ctrlKey || metaKey` (na macOS je Ctrl + klik pravé tlačítko).
14. **NPC velitel** – po vyhraném nájezdu (`npcRaided`) bere budovy v pořadí `CAPTURE.npcOrder` (kostel, dvorec, dílny, obydlí), v každém druhu nejbližší dveřmi k hloučku velitele (remíza nižší id), i s lidmi uvnitř (boj u dveří); u budovy naloží její vybavení od nejcennějšího za kg (cena `groupTradeOffer` ÷ `TRADE_GOOD_VALUES[good].carryKg`, mince a zlato napřed, suroviny ne – nemají cenu) do `roomForPurchase`; plno nebo nic dalšího → `turnHome`. Nezapaluje.
15. **Kronika vsi** – „Nepřítel odvezl zásoby z domu.“ (dílny / dvorce / kostela), snědené „Nepřítel snědl jídlo z domu.“ (…); za den a budovu jeden řádek.

Rozhodnutí při přípravě plánu a při jeho provádění (návrh Clauda):

- **Suroviny doma se uloží vždy** – i když ves dílnu toho řemesla nemá, hlína počká na hrnčíře
  (`VillageState.rawStore`, nově postavená dílna si z něj vezme); ztráta bez důvodu by ve hře nedávala smysl.
- **Výprava pro věci je skupina na mapě** – je vidět, jde ji cestou napadnout a do budovy, kde se
  zavřeli obránci, se musí probít jako každá skupina.
- **Zapálit tlačítkem posílá nejbližšího schopného muže** (bod 10) – spec se v tom opravil, dřívější
  „chytne hned“ platí jen pro Ctrl.
- **Nedostupnou budovu Útok bez Ctrl odmítne** („Ke dveřím se nedá dojít.“), s Ctrl zapálí šípy.
- **Ctrl odečte už vzaté** a pálí vše, co v budově zbylo, i osivo; co výprava vzala a ves o tom ještě
  neví (`taken`), shořet nemůže.
- **Ozbrojení lidé ze vsi vejdou do vlastního domu jen ve výběru bez členů výprav** (smíšený výběr –
  vesničané zůstanou doma, jeden záměr bez zámku vsi).
- **Odvoz jde jen z budov k dispozici**; vzaté zboží se odečítá, dokud ves den nezapsala.
- **Cizí budovu v panelu ukáže lehký panel** (`ForeignBuildingPanel`) – o cizí budově hráč zná jen to,
  že stojí, a kolik jeho lidí je uvnitř; Zapálit je v něm jen u budovy k dispozici.

## Rozhodnutí

| Rozhodnutí                                                                                                                    | Kdo                   |
| ----------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Útok na dům = probít se dovnitř a mít k dispozici vybavení domu                                                               | Martin (13. 12. 2026) |
| Dům nemá stav obsazený / neobsazený                                                                                           | Martin (13. 12. 2026) |
| Vybavení odvézt obchodem bez placení (skupina u budovy, výprava z vlastní vsi), nebo nechat na místě – vojáci jedí jídlo domu | Martin (13. 12. 2026) |
| Dobývá se dům, dvorec, dílna, kostel; ostatní stavby jako dnes                                                                | Martin (12. 12. 2026) |
| Lidé se smějí zavřít v domě, dvorci a dílně jako v kostele; správce je tam neposílá                                           | Martin (13. 12. 2026) |
| Dveře obydlí nejsou překážka; kostel vyrážení jako dnes                                                                       | Martin (13. 12. 2026) |
| V dílně výrobky a suroviny řemesla, víc dílen po stejném dílu; mince a zbroj ve dvorci                                        | Martin (13. 12. 2026) |
| NPC velitel: kostel, dvorec, dílny, obydlí (kde je nejvíc cenností)                                                           | Martin (13. 12. 2026) |
| Neozbrojený poslaný do obydlí se nastěhuje – jediný požadavek je volné místo                                                  | Martin (13. 12. 2026) |
| V nepřátelské vsi k dispozici vybavení všech prázdných budov a budov s mými lidmi                                             | Martin (13. 12. 2026) |
| Lidé hráče na mapě nepřátelské vsi jedí napřed jídlo z budov, které má k dispozici                                            | Martin (13. 12. 2026) |
| Co nikdo nevzal, je dál vsi                                                                                                   | Martin (13. 12. 2026) |
| Dveře dílny jako u obydlí; kapacita dílny jako obydlí stejné stavby                                                           | návrh Clauda          |
| Dveře dvorce: dřevěný 4 mužohodiny, kamenný 12 ([dvorec](manor.md))                                                           | Martin (13. 12. 2026) |
| Výrobky řemesla, které ves nemá, leží ve dvorci                                                                               | návrh Clauda          |
| NPC odváží od nejcennějšího za kg                                                                                             | návrh Clauda          |
| Kostel: Útok kamkoli = probít se, střecha × dveře nahradí Ctrl                                                                | návrh Clauda          |
| Zapálit tlačítkem, kdo budovu má k dispozici                                                                                  | Martin (13. 12. 2026) |
| Útok s Ctrl budovu rovnou zapálí bez probíjení                                                                                | Martin (13. 12. 2026) |
| Nedostupnou budovu Útok bez Ctrl odmítne, s Ctrl ji zapálí šípy                                                               | návrh Clauda          |

## Co se oproti dnešku změní

- **Útok na dům, dílnu, dvorec a kostel** – po boji o ves se útočníci probijí dovnitř (obydlí bez vyrážení,
  kostel jako dnes), nic se samo nenaloží ani nezapálí. Kostel: klik kamkoli = dveře, střechu zapálí Ctrl.
- **Útok s Ctrl** budovu rovnou zapálí – co je uvnitř, shoří; nedostupnou budovu bez Ctrl Útok odmítne
  „Ke dveřím se nedá dojít.“.
- **Za války** má hráč na mapě vsi k dispozici vybavení budov bez cizích lidí: odveze ho Obchodem (Dáš
  prázdná) nebo výpravou pro věci z vlastní vsi, jeho lidé z něj jedí, budovu zapálí tlačítkem.
- **Lidé** se smějí zavřít v domě, dílně a dvorci (ozbrojení); útočníci se s nimi bijí u dveří jeden na dva;
  hořící střecha je vyžene.
- **NPC velitel** po vyhraném nájezdu vybírá kostel, dvorec, dílny a obydlí a odváží od nejcennějšího.
- **Beze změny:** boj o ves, Útok na ostatní stavby, starší rozběhnuté útoky, šípy, žebřík, správce.

## Otázky pro Martina

Rozhodnuto (návrh Clauda, 13. 12. 2026 – Martin smí vetovat):

1. ~~**Suroviny doma bez dílny**~~ – uloží se vždy (hlína počká, až si ves hrnčířství postaví); ztráta bez
   důvodu by ve hře nedávala smysl.
2. ~~**Výprava pro věci je vidět na mapě**~~ – ano, je to skupina s vozy na cestě; cestou ji jde napadnout
   a do budovy, kde se zavřeli obránci, se musí probít jako každá skupina.
