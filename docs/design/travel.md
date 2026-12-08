# Cesty mezi vsemi – tempo a zobrazení

Stav: **implementováno** (plán `docs/superpowers/plans/2026-12-05-travel-tempo.md`; schváleno
Martinem 5. 12. 2026, tabulka níž; kód v [mapě kódu](../code/world.md) – Tempo cest mezi vsemi). Sjednocuje tempo všeho, co putuje mezi
vsemi a přes mapy, s výpravou, kterou hráč posílá po mapě.

## Proč

Po mapě dnes krok za krokem jdou jen výpravy hráče (výjezd vojvody, lidé na cestě, hlídky)
a vojsko ([výjezd vojvody](lord-control.md) – Pohyb, ≈ 4–6 herních dní na mapu). Ostatní cesty
mezi vsemi jsou výpočet „odchod – příchod“ podle počtu map a jsou mnohem rychlejší: obchodní
výprava den na mapu (k sousedovi ráno tam a večer zpět), zásilka dávky a lidé na robotu či ve
službě 2 dny na mapu, karavana kupců den na mapu, stěhování podle dnů chůze. Ve scéně pak karavana
po stezce klouže (mapu přejede za 86 s) a obchodní výprava jde krokem, který se simulací nesedí.

Martin 5. 12. 2026: „Karavana je obchodní výprava jako každá jiná, měla by tedy jet stejným tempem
a ve vsi se den zdržet“, „zpomal je na tempo výprav“, k obchodním výpravám „ano“, „ano, zpomal
i zásilky a stěhování“ a k tomu, zda všichni mají kráčet po mapě krok za krokem, nebo jet stejným
tempem a být vidět ve scéně: „2, stejné tempo a vidět je ve scéně“.

## Rozhodnutí Martina (5.–7. 12. 2026)

| Rozhodnutí                                                                                                                                                                              | Kdo a kdy                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Karavana kupců je obchodní výprava jako každá jiná – jede stejným tempem a ve vsi, kde zastaví, se den zdrží                                                                            | „Karavana je obchodní výprava jako každá jiná…“                                                      |
| Tempo všech cest mezi vsemi = tempo pochodu výpravy hráče (po cestě a stezce rychleji jako výprava)                                                                                     | „zpomal je na tempo výprav“, „ano“, „ano, zpomal i zásilky a stěhování“                              |
| Platí pro karavany, obchodní výpravy na trh (i k sousedovi – „ráno tam, večer zpět“ končí), zásilky dávek a stěhování                                                                   | tamtéž                                                                                               |
| Cesty zůstávají výpočtem podle map a dnů (ne krok za krokem jako výprava hráče); scéna je na mapě, kterou hráč vidí, kreslí, jak jdou po cestě či stezce, v čase, který sedí s výpočtem | „2, stejné tempo a vidět je ve scéně“                                                                |
| Propuštěný zajatec jde domů tempem výprav; posel (dotaz na kováře a na partnera, zpráva o hotové zakázce) je rychlejší – běží                                                           | 6. 12. 2026: „zajatec ano, poslové můžou být o nco rychlejší, předpokládejme, že posel běží“         |
| Lidé na robotě, ve službě a na ochraně jedí ve dnech cesty tam i zpět ze zásob domova (jak říká návrh vazalství), u pána je živí pánova ves                                             | 6. 12. 2026 k otázce „Mají si jídlo na cestu nést ze zásob domova, jak říká návrh vazalství?“: „Ano“ |
| V zimě zpomalí sníh všechny cesty mezi vsemi – výpravy na trh, karavany kupců, posly, propuštěné zajatce, zásilky, lidi ve službě i stěhování – na tři čtvrtiny jako skupiny a vojvodu  | 7. 12. 2026 k otázce „Mají v zimě zpomalit všechny cesty…?“: „Ano“                                   |

## Pravidla

1. **Tempo.** Dny cesty přes mapu = délka cesty po mapě ÷ tempo pochodu výpravy (svižná chůze, po
   cestě a stezce × rychlost cesty – [výjezd vojvody](lord-control.md) – Pohyb). Vozy a dobytek
   jdou stejným tempem (Martin: „stejným tempem“). Jedno místo čísel pro všechny druhy cest
   (návrh Clauda). **Posel** (dotaz na kováře jiné vsi, dotaz na partnera, zpráva o hotové
   zakázce) běží (Martin 6. 12. 2026: „předpokládejme, že posel běží“): jde po týchž úsecích jako
   výprava, ale dvakrát rychleji – běh ≈ dvojnásobek svižné chůze (návrh Clauda). K sousední mapě
   tak ≈ 2,6 dne (3 dny) místo ≈ 5,2 dne výpravy (6 dní); dřív došel týž den. Od 7. 12. 2026 je
   posel skutečný člověk na mapě – skupina o jednom člověku výpravy vsi, která běží po mapách tímto
   tempem a zprávu doručí, až dojde ([skupiny](groups.md) – bod 27; Martin 6. 12. 2026: „Posel je
   vždy skutečný člověk se zprávou“); dny posla zůstávají jen jako odhad vsi a pro ves bez místa na
   mapě světa.
   **Sníh** (Martin 7. 12. 2026 k otázce „Mají v zimě zpomalit všechny cesty – výpravy na trh,
   karavany kupců, poslové, propuštění zajatci – na tři čtvrtiny jako skupiny a vojvoda?“: „Ano“):
   mapu, na kterou cesta vstoupí v zimě (1. 12. až konec února – zima jako u vojska, war.md –
   Zima), jde tempem × 0,75 – tedy ÷ 0,75 déle; jedno číslo se sněhem vojska a výjezdu vojvody.
   Rozhoduje vstup na mapu (po čekání u brodu): mapa vstoupená v únoru se jde celá sněhem, mapa
   vstoupená v březnu už ne (návrh Clauda). Platí pro všechny cesty z Pravidel 2 i pro posla
   a karavany kupců (i cestou za hranicí světa, mapu po mapě); zpáteční cesta podle dne, kdy
   vyrazí domů. Bez sněhu zůstávají čluny (plují po řece – návrh Clauda) a mez dopravy dávek (počítá
   s prací listopadu). Příklad: výprava k sousedovi (typické úseky 2 × 2 582 tisícin) v červenci
   6 dní tam a 6 zpět, v lednu 7 a 7; karavana přes typickou mapu ≈ 5,2 dne, v zimě ≈ 6,9 dne.
2. **Kdo.** Karavany kupců ([obchod](markets.md) – Dálkové karavany), obchodní výpravy vsí na trh
   (vlastní i cizí, vesničané, správce, kovář, partner), zásilky dávek a darů
   ([vazalství](vassalage.md) – Doprava a cílová ves) a stěhování ([odchod](migration.md)); lidé na robotu, ve službě, na ochranu a pomoc (dřív
   2 dny na mapu – Martin 5. 12. 2026: „ano, zpomal i je“); propuštěný zajatec cestou domů
   ([válka](war.md) – Vzdaní, zajetí a výkupné; dřív 2 dny na mapu – Martin 6. 12. 2026: „zajatec
   ano“). Posel tempem výprav dvakrát rychleji (Pravidla 1). Lidé na robotě, ve službě a na
   ochraně jedí ve dnech cesty tam i zpět ze zásob domova, u pána je živí pánova ves
   (Martin 6. 12. 2026: „Ano“; dřív na cestě nejedli nikde).
3. **Zastávka karavany.** Ve vsi, kde karavana zastaví (tržní den), pokračuje až druhý den.
4. **Scéna.** Na mapě, kterou hráč právě vidí, se kreslí všechny tyto cesty, které mapou právě
   jdou – po cestě či stezce v čase podle výpočtu (vjezd a výjezd z mapy), bez popisků. Jako
   karavany kupců dnes ([scéna vsi](../code/scene-village.md) – Karavany kupců ve scéně, Cesty
   mezi vsemi ve scéně): cizí výpravy, zásilky, lidé ve službě a stěhování jdou od kraje mapy po
   stezce k brance vsi a od ní ke kraji, vlastní výpravy a zásilky kreslí karavana vsi.
   **Brodem** (návrh Clauda 7. 12. 2026; Martin 7. 12. 2026 u karavany v Cesticích: „cesta jako
   by vedla po dně a i karavana … zmizela pod hladinou“): kus cesty mimo stezku – ke straně
   mapy, kam stezka nevede, přes mapu bez stezky, od stezky rovně k brance – přejde potok či řeku
   brodem (mělčinou), ne dnem: objížďkou k nejbližšímu brodu, takže je o kus delší (Meandr: přes
   mapu od jihu k severu o 100 m, od branky k jihu o 680 m). Sráz, skály a les cestu dál
   neobcházejí. Kde se k cíli suchou zemí a brody nedojde (konec cesty v řece, voda bez brodu –
   generátor dává brod každému potoku i řece), jde rovně jako dřív. Čas cesty se nemění – počítá
   se z délky stezky mapy (Pravidla 1).

## Dopad (měření)

Kopie testovacího světa `bohemia_play` (10 vsí, den světa 407) dopočtená o rok, před tempem výprav
(plán 2026-12-05-travel-tempo, před Úlohou 2) a po zásilkách (po Úloze 4). Mez dopravy dávek
(obilí kg / klády za listopad) na 1, 2 a 3 mapy, další mapy bez faktů (typická stezka); výpravy na
trh (počet / člověkodny / Ø dní tam):

| Ves      | Mez 1 mapa před → po | 2 mapy    | 3 mapy   | Výpravy před | Výpravy po  |
| -------- | -------------------- | --------- | -------- | ------------ | ----------- |
| Cestice  | 475/9 → 175/3        | 225 → 75  | 150 → 50 | 1 / 6 / 0    | 1 / 78 / 6  |
| Lumírov  | 600/12 → 200/4       | 300 → 100 | 200 → 75 | 1 / 9 / 0    | 1 / 117 / 6 |
| Meandr   | 475/9 → 150/3        | 225 → 75  | 150 → 50 | 1 / 6 / 0    | 1 / 78 / 6  |
| Niva     | 575/11 → 175/3       | 275 → 100 | 175 → 50 | 1 / 6 / 0    | 1 / 66 / 5  |
| Poříčí   | 225/4 → 75/1         | 100 → 25  | 75 → 25  | –            | –           |
| Průsmyk  | 475/9 → 175/3        | 225 → 75  | 150 → 50 | 1 / 6 / 0    | 1 / 66 / 5  |
| Slavojov | 625/12 → 200/4       | 300 → 100 | 200 → 75 | –            | –           |
| Soutok   | 450/9 → 150/3        | 225 → 75  | 150 → 50 | –            | –           |
| Suchdol  | 450/9 → 150/3        | 225 → 75  | 150 → 50 | 1 / 6 / 0    | 1 / 78 / 6  |
| Zábojov  | 675/13 → 225/4       | 325 → 100 | 225 → 75 | –            | –           |

- Všechny výpravy jsou výpravy správce k sousedovi (1 mapa); hráč, vesničané, kovář ani partner za
  rok nejeli – ani před, ani po. Člověkodny na cestách 39 → 483 (výprava ≈ 5–6 dní tam místo
  „ráno tam, večer zpět“), koupeno před 9 mincí a 1 kráva, po nic; kovář souseda ani sňatky se
  sousedy se za rok neobjevily ani před.
- Mez dopravy klesla ≈ 3× (k sousedovi 6 dní tam místo 2), jak plán předpověděl; lidé na robotě,
  ve službě a na ochraně jsou pryč o tolik déle (cesta se do dní nepočítá).
- Mezi měřeními přibyly z plánu cest ke stavbám Úloha 5 (převod vsí na cesty ke stavbám) a Úloha 6
  (stopa ke stavbě ve scéně); z tohoto plánu Úloha 3 – výprava k sousedovi se stezkou rychlejší než
  typická jde o den kratší (Niva, Průsmyk), k pomalejší o den delší (Cestice).

## Rozhodnutí plánu (návrh Clauda)

Plán `2026-12-05-travel-tempo` – volby, které Martin nerozhodoval; měření dopadu viz „Dopad
(měření)“ výš.

1. **Úseky map:** domovská a cílová mapa polovinou přejezdu (dvorec je uprostřed – od něj ke
   kraji), mapy mezi nimi celé; cesta uvnitř jedné mapy jednou polovinou. Šikmý krok je jedna mapa.
2. **Mapa bez faktů** (bez sídla, ves bez stezky kostry, odříznutý rod, souhrn starší verze) =
   `TRAVEL_MAP_MILLI_DAYS` (vyšlapaná stezka typické délky); mapa se sídlem nejrychlejší přejezd
   z jeho živých vsí.
3. **Dny nahoru na celé:** výprava vyráží na začátku `departDay`, dny cesty = ⌈součet úseků,
   čekání a objížděk ÷ 1000⌉, nejméně 1; zpáteční cesta končí na začátku `returnDay`.
4. **Čluny drží poměr k chůzi** (boats.md – Čísla): jedno místo `boatLegDays` pro výpravu i zásilku.
5. **Brod** se zkouší v den průchodu jeho mapou, za povodně výprava čeká na kraji mapy;
   **objížďka** mapy s mýtem = + `TRAVEL_MAP_MILLI_DAYS` na té mapě; hlídky dál rozhodují při
   odeslání pro cestu tam i zpět.
6. **Stěhování** jen od dvorce ke kraji staré mapy: po hotové stezce její délka tempem vyšlapané
   cesty, jinak vzdálenost ke kraji tempem louky; na nové mapě bez dní navíc.
7. **Starší výpravy a zásilky** dojedou podle uložených dnů (bez převodu stavu); scéna jim okno
   dopočte z dnešní stezky vsi, do registru se nezapíšou.
8. **Registr cest** (`travel_leg`) místo odvozování ze schránek; **čluny se do registru
   nezapisují** (vlastní čluny kreslí scéna člunů, cizí čluny na řece jsou mimo rozsah).
9. **Zpáteční noha výpravy na trh** se kreslí se seznamem (`wants`), ne s výsledkem trhu.
10. **Posel** běží: tytéž úseky, tisíciny cesty ÷ `TRAVEL.messengerSpeedup` (2) – viz odpověď
    na Otázku 2.
11. **Dny cesty v popisu světa** = `typicalTravelDays(mapy)` – `mapy × TRAVEL_MAP_MILLI_DAYS`
    nahoru na celé dny (1 mapa 6 dní, 3 mapy 16), `MARKET.daysPerCell` zrušen; text popisu se
    nemění (slova do deseti, dál číslem).

**Odpovědi na otázky plánu:**

- Otázka 2 (posel a zajatec) – Martin 6. 12. 2026: „zajatec ano, poslové můžou být o nco
  rychlejší, předpokládejme, že posel běží“ – hotovo (Úloha 12).
- Otázka 3 (jídlo na cestu lidí ve službě) – Martin 6. 12. 2026: „Ano“ – hotovo (Úloha 13).
- Otázka 4 (sníh na cestách mezi vsemi) – Martin 7. 12. 2026: „Ano“ – hotovo (Úloha 14, Pravidla 1 – Sníh).
- Otázka 1 (hodnota prémiové krajiny) – bez odpovědi, viz Otevřené.

## Otevřené

- Hodnota prémiové krajiny v generátoru počítá i s obchodem karavan – zda ji přepočítat na nové
  tempo, rozhodne Martin podle měření (karavany tempem výprav).

## Navazuje

[Obchod](markets.md), [vazalství](vassalage.md), [odchod](migration.md),
[výjezd vojvody](lord-control.md), [hlídky](patrols.md) (hlídky na trase výprav bez chůze).
