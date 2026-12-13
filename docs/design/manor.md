# Dvorec vojvody – samostatná budova

> **Stav:** schváleno (Martin 13. 12. 2026: „ano“). **Implementováno (13. 12. 2026)** celé kromě
> „Dvě vsi na mapě“ (čeká na dobytí vsi, viz plán). Navazuje na [obchod](trade.md) (Dvorec vojvody),
> [vojvodovu rodinu](lord.md), [dobývání budov](building-capture.md), [dobytí vsi](village-conquest.md)
> a [novinky](discoveries.md).

## Proč

Martin 12. 12. 2026: „Ať je samostatnou budovou – je zpravidla větší a luxusnější než běžná
obydlí. Od roku 950 může být také kamenný. Od roku 1200 se změní na rychtu.“

Dnes je dvorec jen role obydlí (`VillageState.manorId`): když dvorec zmizí, dvorcem se hned stane
nejstarší obydlí vsi. Pravidlo „ves drží ten, komu stojí dvorec“ Martin zrušil 12. 12. 2026 – dvorec
je sídlo vojvody, ne klíč k vlastnictví vsi.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** dvorec je jedna pevná budova vsi – sídlo vojvody, pevnější než dům, s panelem vsi;
  dřevěný, srubový, kamenný (novinka) a pod jménem rychta (novinka).
- **Ne-cíl:** opevnění dvora (val, palisáda) – Martin 13. 12. 2026 vybral pevnější budovu, ne
  opevněný dvůr; další účinky luxusu („časem přibudou další věci“).
- **Anti-cíl:** víc dvorců ve vsi (Martin 13. 12. 2026: „necháme jeden dvorec vojvody“); dvorec,
  který rozhoduje, komu ves patří.

## Rozhodnutí Martina

- Martin 12. 12. 2026: dvorec samostatnou budovou, větší a luxusnější, kamenný a rychta (citát výš).
- Martin 13. 12. 2026: „necháme jeden dvorec vojvody“ (po krátké volbě „kolik chce hráč“).
- Martin 13. 12. 2026 k účinku luxusu: „Zatím minimálně opevnění, čase přibudou další věci“ – a na
  volbu, co opevnění znamená: „b“ – pevnější je samotná budova.
- Martin 13. 12. 2026 ke dveřím: „To by musely být dveře kamenného dvorce. Dřevěný dvorec ať není
  tak pevný“; dřevěný dvorec 4 mužohodiny: „ano“.
- Martin 13. 12. 2026 ke kamennému dvorci: „ok“ – přestavbu nařídí hráč tlačítkem v panelu dvorce,
  až ves zná novinku; staví se jako kostel.
- Martin 13. 12. 2026 k vsi bez dvorce: „a“ – panel vsi přejde na dům, kde bydlí vojvoda; nový
  dvorec smí hráč postavit z nabídky staveb.
- Martin 13. 12. 2026 k rychtě: „a“ – jen jiné jméno a vzhled.

## Pravidla

### Jeden dvorec, pevná budova

- **Dvorcem je jedna budova vsi** (Martin 13. 12. 2026). Když zmizí (shoří, rozpadne se), role na
  jiné obydlí nepřeskočí – ves je bez dvorce, dokud se nepostaví nový (dnešní `keepManor` končí).
  Ve starší vsi zůstane dvorcem dnešní dvorec (jednorázový převod – návrh Clauda).
- **Kdo v něm bydlí:** vojvoda vsi s domácností jako dnes ([vojvodova rodina](lord.md)); kdokoli
  další se smí nastěhovat, je-li místo (Martin 13. 12. 2026 – nastěhovat se, [dobytí
  vsi](village-conquest.md)).
- **Prázdný dvorec se nerozpadá** jako opuštěný dům – opravují ho muži vsi (Martin 24. 10. 2026:
  „O opravu takových obydlí a vojvodova dvorce se starají ostatní muži z vesnice“) – návrh Clauda.

### Druhy dvorce

| Druh             | Kdy                                     | Místa | Dveře (vyrážení)           |
| ---------------- | --------------------------------------- | ----- | -------------------------- |
| zemnice s dvorem | založení vsi (jako dnes)                | 6     | 4 mužohodiny               |
| dvorec           | přestavba dožilého dvorce (jako dnes)   | 10    | 4 mužohodiny               |
| srubový dvorec   | od roku 800 (jako dnes)                 | 12    | 4 mužohodiny               |
| kamenný dvorec   | novinka, prostřední rok 950 – přestavba | 12    | 12 mužohodin (jako kostel) |

- **Dveře** (Martin 13. 12. 2026): dřevěný dvorec 4 mužohodiny, kamenný 12 jako kostel, nejvýš 4
  muži u dveří; pak boj u dveří jeden útočník proti dvěma obráncům ([dobývání
  budov](building-capture.md)). Žádný další bonus obráncům. Dveře zemnice s dvorem jako dřevěný
  dvorec (návrh Clauda – je to dvorec od prvního dne).
- **Povodeň a vichřice** (Martin 13. 12. 2026): na otázku, zda má povodeň nebo vichřice brát
  kamennému dvorci střechu, odpověděl: „to by musela být opravdu velká povodeň“. Kamenný dvorec
  proto povodeň ani smršť nepoškodí a nezboří (jako kostel, který obydlím není). Kroupy mu
  střechu také nesnižují (návrh Clauda – kamenný dvorec nechátrá a nic by mu ubraný stav
  nevrátilo). Dřevěný dvorec škodu bere jako každé obydlí; oheň kamenný dvorec bere (Požár).
- **Kamenný dvorec** (Martin 13. 12. 2026): tlačítko Přestavět na kámen v panelu dvorce, až ves zná
  novinku kamenný dvorec (prostřední rok vzniku 950 – [novinky](discoveries.md); novinky přinášejí
  lidé). Staví se jako kostel – stavební huť, vápno, kámen z lomu, zedníci, cena předem
  ([kamenné zdivo](stone-masonry.md)); zdivo na obrysu srubového dvorce, cena stejným výpočtem jako
  kostel (m³ zdiva × práce a vápno) – žádné nové číslo (návrh Clauda). Rodina během stavby bydlí ve
  starém dvorci.
- **Rychta** (Martin 13. 12. 2026 – „a“): novinka s prostředním rokem 1200 – dvorec se od ní jmenuje
  rychta a má jiný vzhled; jinak se nic nemění.
- **Čísla míst a cen** dřevěných dvorců zůstávají dnešní (`DWELLINGS`, `MANOR_FOUNDING_COST`).

### Ves bez dvorce

- **Panel vsi** (vylepšení, lov, vojsko, zajatci, zásoby, kupci) přejde na dům, kde bydlí vojvoda
  (Martin 13. 12. 2026 – „a“); rodina cvičí u svého domu jako dnes po požáru dvorce.
- **Postavit dvorec** – v nabídce staveb, jen ve vsi, kde dvorec nestojí ani se nestaví; postaví se
  druh podle doby – před rokem 800 dvorec, od roku 800 srubový (návrh Clauda); kamenný jen přestavbou.
- Výjezdy a cesty vycházejí od branky domu vojvody, bez něj od středu vsi (návrh Clauda – jako dnes
  při zakládání).

### Dvorec ve válce

- **Probít se** do dvorce jde jako do každé budovy – napřed vyrazit dveře (4 nebo 12 mužohodin),
  pak boj u dveří ([dobývání budov](building-capture.md)); **zapálit** Útokem s Ctrl rovnou (Martin 13. 12. 2026: dvorec, „ve kterém se opevnili obránci“).
- **Dvě vsi na mapě** ([dobytí vsi](village-conquest.md)): každá ves má nejvýš jeden dvorec;
  nastěhuje-li se člověk dobyvatele do dvorce nepřátelské vsi, stane se dvorcem jeho vsi a ta
  původní je bez dvorce (návrh Clauda).

## Rozhraní (jako v 0 A.D.)

- Dvorec v nabídce staveb jen ve vsi bez dvorce; Přestavět na kámen v panelu dvorce (ikona,
  cena předem, důvod u kurzoru, proč nejde).
- Vzhled: zemnice s dvorem, dvorec, srubový, kamenný, rychta – modely v Blenderu (CC0 nebo 0 A.D.).

## Rozhodnutí

| Rozhodnutí                                                                         | Kdo                                |
| ---------------------------------------------------------------------------------- | ---------------------------------- |
| Dvorec samostatná budova, větší a luxusnější; kamenný a rychta                     | Martin (12. 12. 2026)              |
| Jeden dvorec na ves – sídlo vojvody                                                | Martin (13. 12. 2026)              |
| Luxus zatím = opevnění; pevnější je samotná budova                                 | Martin (13. 12. 2026)              |
| Dveře: dřevěný dvorec 4 mužohodiny, kamenný 12 jako kostel                         | Martin (13. 12. 2026)              |
| Kamenný dvorec přestavbou na pokyn hráče, až ves zná novinku; staví se jako kostel | Martin (13. 12. 2026)              |
| Ves bez dvorce: panel na dům vojvody, nový dvorec z nabídky staveb                 | Martin (13. 12. 2026)              |
| Rychta = jen jiné jméno a vzhled                                                   | Martin (13. 12. 2026)              |
| Role dvorce nepřeskakuje; starší vsi převod dnešního dvorce                        | návrh Clauda                       |
| Prázdný dvorec se nerozpadá, opravují ho muži vsi                                  | návrh Clauda (Martin 24. 10. 2026) |
| Zemnice s dvorem má dveře jako dřevěný dvorec                                      | návrh Clauda                       |
| Kamenný dvorec: zdivo na obrysu srubového, cena výpočtem jako kostel, 12 míst      | návrh Clauda                       |
| Postavený dvorec podle doby (dvorec / srubový)                                     | návrh Clauda                       |
| Nastěhovaný dobyvatel ve dvorci nepřátelské vsi – dvorec jeho vsi                  | návrh Clauda                       |

## Rozhodnutí plánu (návrh Clauda, 13. 12. 2026)

Technika a volby, které plynou ze specu. Plán jede s výchozí volbou a změna je vždy jedno místo
v kódu.

1. **Dvorec zůstává obydlím s rolí** `manorId`. Lidé, kapacita, požár, rozpad i boj u dveří jdou
   beze změny přes obydlí; nový druh entity by zdvojil půl simulace a otisk by nevydržel.
2. **Ves bez dvorce je `manorId: null`** (explicitně). Ves uložená před dvorcem (`manorId` chybí)
   dostane nejstarší obydlí jako dnes; převod `manor-building` jen převede neplatné číslo na `null`.
3. **Sídlo vsi** = dvorec (i staveniště první zemnice), jinak obydlí vojvody, jinak nic (od středu
   vsi). Domácnost vojvody a kotva vsi na mapě jdou přes sídlo, budova (přestavba, Opustit, Zapálit)
   přes dvorec.
4. **Prázdný dvorec** se nerozpadá a opravují ho muži vsi (Martin 24. 10. 2026); dožilý se přestaví
   i prázdný.
5. **Postavit dvorec:** záměr `manor`, druh podle doby (dvorec, od roubení srubový), pozemek dvou
   políček, cena dům + plot dvora jako při založení (dvorec 348 čd a 41 stromů, srubový 468 čd
   a 54 stromů). Odmítne ves, kde dvorec stojí nebo se už staví. Po dostavění se vojvoda nastěhuje.
6. **Kamenný dvorec je příznak `Dwelling.stone`** na `dvorec-srub`, ne nový druh obydlí – kapacita
   12, půdorys a dřevo srubového.
7. **Cena kamenného dvorce** stejnými vzorci jako kostel: loď 7 × 11 m, zeď 4 m, sedlová střecha
   45°, bez výzdoby (119,2 m³ zdiva, zdi 429 čd, základy 119 čd, střecha 91 čd, plus lámání, vápno
   a písek).
8. **Stavba huti jako kamenný most:** bez platby předem, pec ve dvoře, kámen z hromad a lomu.
   Důvody, proč nejde, v pořadí: novinka (jinak se tlačítko neukáže), ves bez dvorce, už kamenný,
   přestavba běží, dvorec bez dvora, huť, lom.
9. **Kamenný dvorec nechátrá**, shoří jako obydlí (střecha; zdi zůstanou, dvorec neslouží, dokud hráč
   nedá postavit novou střechu).
10. **Rychta** je jméno a vzhled (`manorLook` v den pohledu); model jen u srubového dvorce, kamenný
    si nechá kámen.
11. **Novinky** `stoneManor` (950) a `rychta` (1200) bez návaznosti.
12. **Vzhled:** kamenný dvorec procedurálně stejnými meshemi jako kostel (stavba po fázích), rychta
    model z Blenderu a ikony obou druhů.
13. **Dveře** (Task 10, implementováno): vyrážejí se jen u dvorce s lidmi jiného rodu uvnitř;
    dřevěný 4 mužohodiny, kamenný 12, nejvýš 4 muži.
14. **Panel na domě vojvody** (ves bez dvorce): portrét typu domu a jméno „Dům vojvody“; lov,
    zajatci, trh i výcvik zůstanou, Přestavět na kámen má jen dvorec.
15. **Kronika:** „Dvorec je dostavěný.“ a „Dvorec je kamenný.“; ztráta dvorce vlastní zápis nemá.

## Otázky

Rozhodnuto (návrh Clauda, 13. 12. 2026 – Martin smí vetovat):

1. **Shořelý kamenný dvorec** – zdi zůstanou stát jako u kostela; dvorec neslouží, dokud hráč nedá
   postavit novou střechu za práci a dřevo střechy.
2. **Správce a nový dvorec** – správce (i NPC rodu) postaví nový dvorec ve vsi bez dvorce jako
   ostatní obydlí za nepřítomného hráče; přestavbu na kámen nikdy.
3. **Správce a střecha vyhořelého kamenného dvorce** – správce (i NPC rodu) postaví novou střechu
   vyhořelého kamenného dvorce, jako NPC opravuje střechu vyhořelého kostela; jinak by ves bez
   hráče zůstala bez dvorce natrvalo (nový dvorec vedle stojících zdí se nestaví). Tlačítko
   Postavit střechu je i v panelu vyhořelého dvorce samotného (jde ho vybrat ve scéně), ne jen na
   sídle vsi – ves bez vojvody sídlo nemá. Dosazený vojvoda a cizí družina se do vyhořelého dvorce
   nenastěhují, nastěhují se do prvního obyvatelného obydlí. Vrátit na vyhořelý dvorec nejde.
