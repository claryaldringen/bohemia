# Pěšiny, trasy a vznik cest

> **Od 5. 12. 2026 platí [cesty ke stavbám](building-paths.md)** – cesta vzniká jen ke stavbě
> (vyšlapou ji stavitelé), drží ji stavba, ne provoz, a lidé chodí po síti cest a mimo ni jen
> posledním kusem. **Neplatné části** (pravidla 1, 3, 4, 10 a 11, Přehled, zvyk a slévání v Ceně
> chůze, Kdy se trasy počítají, postavy a vzdálenosti po uložené trase, Vyšlapanost a vznik
> cesty, Provoz po cestě, Síť – kotvy, pahýly a úklid, Copánek přes křižovatku, Stavba přes
> cestu, cesta k vchodu, Pochůzky pro vodu – kam a cesta, Pěšiny a práce, chodec v Odhadu
> vzdáleností) jsou přesunuté do [history/paths-history.md](history/paths-history.md). Platí dál
> Cena chůze (ceny buněk, svah, ploty), Stálé trasy – cena pole a cíl pole jako celek, Křižovatky,
> Zarůstání podle druhu (bez provozu), Vchody, Odhad vzdáleností pro vozy a Náhled u kurzoru.

Stav: **nový systém cest** – Martin 22. 10. 2026 (GitHub issue #6 a body z #3), převod starých
vsí Martin 23. 10. 2026. Čísla a podrobnosti jsou návrh Clauda – Martin 22. 10. 2026: čísla
(jak rychle cesty vznikají a zarůstají) zvolí Claude sám, bez čekání na schválení. Plán
implementace: [2026-10-23-roads-v2.md](../superpowers/plans/2026-10-23-roads-v2.md). Druhy
cest, vylepšení, zarůstání podle druhů a vozová cesta: [roads.md](roads.md) – Nový systém cest.
Revize 23. 10. 2026 po recenzi plánu a změnách v kódu téhož dne (ulička mezi ohradami, vůz přes
zaseté pole, deník jízd vozů, zrušení stavby, Vlkov – pozemek přes cestu): provozní pole v paměti,
trasy staré vsi při načtení, převod po krocích, stavba přes cestu.

Starší rozhodnutí, která platí dál: pěšiny ovlivňují práci (Martin 18. 10. 2026: „Tam, kde bude
vyšlapaná cesta, ať se chodí o něco lépe než tam, kde není.“), vzhled pěšin (Martin 19. 10. 2026:
„denní pěšina ať je nevýrazná. Vyšlapanou cestu nechme jako teď“), po cestě bez ohledu na povrch
(Martin 19. 10. 2026: „Když už někde vyšlapaná cesta je, ať po ní lidé chodí bez ohledu na to, na
čem ta stezka leží.“), vchody (Martin 19. 10. 2026: „A ještě, každá budova by měla mít nějaký
vchod, od kterého cesta povede.“), pro vodu se chodí vždy (Martin 19. 10. 2026, návrh schválil
„Ano“). Co nový systém nahradil, je v [Nahrazená pravidla](#nahrazená-pravidla-22-10-2026).

## Proč (Vlkov, Martin 22. 10. 2026)

- K vodě vedou dvě souběžné cesty. Vozová cesta z úpravy „Upravit pro vozy“ šla rovně vedle staré
  upravené. Stará zmizela jen u vsi, kde se obě kryly, a zbytek nikdy nezaroste, protože upravené
  cesty nezarůstají. Provoz simulace jde přitom celý po vozové.
- Postavy pro vodu chodí po staré cestě, i když simulace počítá provoz po vozové. Simulace a scéna
  tak docházejí k různým výsledkům.
- Denní pěšiny jsou vidět roky, ale nikdy se z nich nestane vyšlapaná cesta.
- Kulaté křižovatky vypadají špatně.
- K brance hřbitova nevede žádná cesta, cesta jde jen podél plotu.
- Ve Vlkově vznikají krátké pahýly cest, třeba vyšlapaná cesta 10 m, které nikam nevedou, nikdo po
  nich nechodí a jen kvůli nim vzniká zbytečná křižovatka.

Příčiny (rozbor Clauda): scéna hledala trasy postav vlastním hledáním po čarách pěšin
(`path-router.ts`) a síť pěšin počítala z dnešní práce, simulace z ročního průměru – dvě
rozhodnutí. Pěšiny dne si nic nepamatovaly a pevná cesta vznikala z jiné veličiny (roční síť,
3 cesty denně dva roky po sobě na stejném místě). Vozová cesta vedla vlastní trasou. Rozcestí byl
kruh kolem společného bodu. Plot hřbitova a ohrady byl jen drahý (15×), ne neprůchodný.

## Pravidla (Martin 22. 10. 2026)

1. **Kudy se chodí** – od 5. 12. 2026 od dveří po cestě a po síti cest k místu nejbližšímu
   cíli, mimo cestu jen poslední kus k cíli ([building-paths.md – Chůze po
   síti](building-paths.md#chůze-po-síti), pravidlo 6). Původní znění („přes louku, když je výrazně
   rychleji“) je v [historii](history/paths-history.md#pravidla-1-3-4-10-a-11-martin-22-10-2026).
2. **Jedno rozhodnutí:** kudy lidé chodí, určuje jen simulace. Postavy ve scéně ji zobrazují.
3. **Vznik** – od 5. 12. 2026 vzniká cesta jen ke stavbě: vyšlapou ji stavitelé během stavby
   odbočkou z nejbližší cesty sítě ([building-paths.md](building-paths.md) – Pravidla 1 a 2). Z chůze
   cesty nevznikají. Původní znění v [historii](history/paths-history.md#pravidla-1-3-4-10-a-11-martin-22-10-2026).
4. **Zánik** – od 5. 12. 2026 cestu drží stavba, ke které vede; se zánikem stavby zarůstá kus,
   který vedl jen k ní – vyšlapaná za 5, upravená za 15, vozová za 30 let
   ([building-paths.md](building-paths.md) – Pravidlo 3). Původní znění v [historii](history/paths-history.md#pravidla-1-3-4-10-a-11-martin-22-10-2026).
5. **Druhy cest:** pro chodce jsou vyšlapaná a vyježděná cesta stejné a stejně tak upravená
   a vozová; upravená cesta zrychluje i vozy; stromy a jabloně u cesty zrychlují všechny druhy
   o svůj koeficient.
6. **Vozová cesta:** vznikne ze staré pěší cesty a vede po ní. Narovná se jen tam, kde pěší cesta
   kličkovala do svahu, pokud to jde, a obejitý kus staré cesty zaroste. Náspy a úvozy musí být
   výrazně vidět.
7. **Hať a lávka** se postaví samy jako součást úpravy cesty: hať přes mokřinu, lávka přes brod.
   Lávka zůstává jako dnes, jen pro pěší.
8. **Hráč** jen vylepšuje existující cesty (upravená, vozová) a zakládá zemskou stezku
   k sousedům, ta zůstává jako dnes.
9. **Křižovatka:** samostatný objekt, který jde označit; buď kříž se 4 vchody, nebo Y se
   3 vchody; natočená tak, aby cesty co nejlépe navazovaly, a cesty vedou přesně do jejích
   vchodů; kousek bokem stojí náhodně strom, velký vztyčený kámen nebo dřevěný kůl, jednou
   vylosované to zůstane; víc než 4 cesty se nečekají, kdyby se sešly, vzniknou dvě křižovatky
   kousek od sebe; kulaté plácky zmizí.
10. **Vchody budov** – ke každé stavbě se vchodem vede cesta až k vchodu; od 5. 12. 2026
    vznikne při stavbě ([building-paths.md](building-paths.md) – Pravidlo 1 a Kostel, molo, lom a most),
    ne z provozu měsíční kontrolou. Původní znění v [historii](history/paths-history.md#pravidla-1-3-4-10-a-11-martin-22-10-2026).
11. **Každá cesta vede odněkud někam** – od 5. 12. 2026 je každá cesta odbočkou ke stavbě
    (napojená křižovatkou na nejbližší cestu) nebo cestou hráče (vylepšení, zemská stezka);
    pahýly a souběžné cesty z chůze nevznikají a úklid sítě zmizel ([building-paths.md](building-paths.md)).
    Původní znění v [historii](history/paths-history.md#pravidla-1-3-4-10-a-11-martin-22-10-2026).

Z issue #3 (Martin 22. 10. 2026): „Pokud vesničané upravují cestu, chci je na té cestě vidět
pracovat.“ a „Lidi nesmí chodit přes ohrady. Vždyť jsou oplocené.“ – ohrada je překážka pro chůzi,
dovnitř se chodí jen brankou, kdo tam má práci.

Převod (Martin 23. 10. 2026): staré cesty se při načtení **převedou jednou a idempotentně** do
nového systému – upravené a vozové zůstanou, souběžné se sloučí, pahýly zmizí, nepoužívané začnou
zarůstat. Ne zahodit.

Mimo rozsah: zemská stezka ([trade.md](trade.md)) se nemění.

## Přehled – jedna veličina od kroku po cestu

Neplatí od 5. 12. 2026 – trasy se neukládají, vyšlapanost, vznik cest z ní a úklid sítě zmizely
([building-paths.md](building-paths.md)); text v [historii](history/paths-history.md#přehled--jedna-veličina-od-kroku-po-cestu). Platí: cesty vznikají ke stavbám
(building-paths.md – Pravidla 1–3), stav cesty drží stavba, křižovatky beze změny (Křižovatky),
lidé chodí po síti a posledním kusem (building-paths.md – Chůze po síti).

## Trasy – kudy se chodí

### Kdo kam chodí

Beze změny proti dřívějšku (Martin 18.–19. 10. 2026, čísla návrh Clauda):

- **Pochůzky domácností:** voda podle lidí v domácnosti, ~~vždy k nejbližší vodě~~ k místu pro vodu (od 5. 12. 2026 – Pochůzky pro
  vodu), dřevo na domácnost (v zimní půlce roku víc, nad 130 m chůze úměrně méně, nejvýš 450 m),
  ke hřbitovu 0,15 cesty za den na člověka k nejbližšímu hřbitovu, k nejbližšímu posvátnému dubu,
  háji, modle, svatyni a sadu, k sousedům na kraj mapy.
- **Práce dne:** pole, sad, stavby, kácení, ohrady (krmení), louky v době seče, stáda na úhor –
  jeden člověkoden = jedna cesta; zavedená místa (pole, sad, ohrada, posvátná místa, hřbitov)
  mají základ cest navíc, ať trasa mezi pracemi nezmizí.
- **Nově – pohřby:** pohřební průvod je cesta od obydlí zemřelého k brance hřbitova (návrh Clauda
  – pravidlo 10 jmenuje hřbitov „jen na pohřby“; dřív průvod šel jen ve scéně).

### Cena chůze

- **Ceny buněk** mřížky terénu pěšin (≈ 3,75 m, 8 směrů) jsou 1 / rychlost chůze proti louce –
  tabulka v [roads.md – Rychlejší chůze](roads.md#rychlejší-chůze-martin--efekt-vylepšení):
  louka 1, ~~díl v osevu 0,5, strniště 0,8~~ pole 0,6 bez ohledu na stadium ([Stálé
  trasy](#stálé-trasy-25-10-2026), 25. 10. 2026), mokřina 0,5, ~~pěšina až 1,3 podle vyšlapanosti~~ (pěšiny od 5. 12. 2026 nejsou – building-paths.md),
  vyšlapaná a vyježděná cesta 1,5, upravená a vozová 1,7, stromy u cesty +0,03, jabloně +0,05.
  Les, svah, křoviny a překážky krajiny jako dřív (`walk-speed.ts`, `PATH_WALK`, `FIELD_WALK`,
  `ROAD_WALK`). Po pevné cestě bez ohledu na povrch pod ní (Martin 19. 10. 2026 – [roads.md –
  Cesta je cesta](roads.md#cesta-je-cesta--povrch-pod-ní-a-zarůstání)).
- **Neprůchodný svah** (Martin 1. 12. 2026 ke srázu: „přidej ho taky“; 2. 12. 2026: „tenhle svah
  ještě není dost prudký, aby to byla skála, ale je dostatečně prudký aby se na něj nedalo
  vylézt“, „Pěšina by na takovém svahu neměla jít postavit. Takže ani vesničané ne“): buňka se
  sklonem nad **0,30 m/m** (≈ 17°; `CLIMB_SLOPE`, středové rozdíly výšek v mřížce pěšin – návrh
  Clauda) je neprůchodná – nevede tudy pěšina ani pevná cesta, neprojde vesničan, vůz, vojsko
  na pochodu ani výprava vojvody. Je to mírnější mez než sráz krajiny (0,45 – holá skála bez
  stromů, [landscape.md – Sráz je skála](landscape.md#sráz-je-skála)); les na svahu mezi nimi
  roste. Mez platí i po zemních pracích vozové cesty (svah úvozu či náspu nad ní je
  neprůchodný).
- ~~**Zvyk – „výrazně rychleji“**~~ (× 1,25 mimo cestu) – od 5. 12. 2026 se trasa nevybírá: od
  dveří po síti cest, mimo ni jen poslední kus skutečnými rychlostmi ([building-paths.md – Chůze
  po síti](building-paths.md#chůze-po-síti), pravidlo 6). Text v [historii](history/paths-history.md#cena-chůze--zvyk-a-slévání).
- **Ploty jsou neprůchodné (Martin 22. 10. 2026, #3):** plot ohrady a hřbitova a svatyně (celá její plocha,
  nejen příkop; ~~staveniště je průchodné~~ – od 25. 10. 2026 neprůchodná od umístění, Stálé trasy)
  jsou zeď – trasa vede jen vchodem (brankou). Dovnitř jde jen trasa toho, kdo tam má práci
  (krmení v ohradě, pohřeb a návštěva hřbitova) – končí v brance; práce uvnitř je pohyb postav od
  branky. Dřív stál plot 15× louku (`PEN_COST`, `CEMETERY_COST`) a trasy přes ohradu šly.
  ~~Staveniště plotu (rozestavěná ohrada a hřbitov) zůstává průchozí jako dřív.~~ Od 25. 10. 2026
  platí plot v mapě tras od umístění ([Stálé trasy](#stálé-trasy-25-10-2026), pravidlo 1).
- **Ulička mezi ohradami (Martin 23. 10. 2026 – [oxen.md](oxen.md), Plot ohrady podle délky):**
  plot stojí 1,5 m uvnitř čtverce, mezi sousedními ohradami (i hřbitovem) zůstává ulička 3 m, kterou
  projde chodec i vůz. Neprůchodné jsou buňky uvnitř plotu podle téže funkce jako u vozů
  (`fencedCells`); natočená ohrada blokuje jen buňky celé uvnitř. Žádná druhá geometrie plotu.
- **Šikmá cesta v mřížce (návrh Clauda):** vůz má pevnou cestu jako pás kolem osy
  (`ROAD_BAND_CELLS`) a smí úhlopříčkou z buňky cesty na buňku cesty (Vlkov 23. 10. 2026 – šikmá
  cesta lesem nebyla sjízdná). Trasa chodce po šikmé cestě lesem nebo polem nesmí spadnout mimo
  ni – ověří Úloha 2, jinak týž pás.
- ~~**Slévání**~~ – od 5. 12. 2026 se trasy domácností nehledají; chůze jde po síti cest a
  posledním kusem ([building-paths.md – Chůze po síti](building-paths.md#chůze-po-síti)). Text v
  [historii](history/paths-history.md#cena-chůze--zvyk-a-slévání).

### Kdy se trasy počítají a co se ukládá

Od 5. 12. 2026 se trasy domácností nehledají ani neukládají ([building-paths.md – Chůze po
síti](building-paths.md#chůze-po-síti)); text v [historii](history/paths-history.md#kdy-se-trasy-počítají-a-co-se-ukládá). Platí:

- **Přepočet chůze hned** se změnou otisku mapy (stavby, pole, sady, vinice, cesty, místa bez
  stavění, opevnění, mosty, překážky k 1. 11.) – Martin 5. 12. 2026: „ano, hned“ (Otázka 9
  plánu; mění „a“ z 8. 11. 2026, kdy se čekalo na 1. den dalšího měsíce). Obsazenost a 1. den
  v měsíci jen převáží návštěvy staveb.
- **Ve stavu** (`VillageState.routes`) zůstává den přepočtu, otisk mapy, otisk obsazenosti, dosah
  návštěv a návštěvy staveb za den (chátrání – [abandonment.md](abandonment.md)); vzdálenosti
  práce jako dřív (`walkDistanceM`, `waterWalkM`, `forestWalkM`, `OreSite.walkM`).
- **Do prohlížeče** jde se změnou otisku síť chůze (`walkNet` – směry k síti po buňkách okna,
  ne trasy); postavy z ní najdou cestu týmiž funkcemi jádra.

### Jedno rozhodnutí (pravidlo 2)

- **Postavy** jdou od dveří po síti cest a posledním kusem po směrech k síti, které spočítá
  server (od 6. 12. 2026 – [building-paths.md – Chůze po síti](building-paths.md#chůze-po-síti));
  na díl velkého pole přes vstup pole a dál přes pole. Vlastní hledání tras ve scéně není.
  Dřívější „po uložené trase své domácnosti“ v [historii](history/paths-history.md#jedno-rozhodnutí--postavy-a-vzdálenosti-po-uložené-trase).
- **Krátké pohyby** postav, které simulace nepočítá (přejít k sousednímu dílu, obejít dům,
  postavit se k práci), zůstávají ve scéně – nesmí ale vést přes plot ohrady ani hřbitova
  (Martin 22. 10. 2026, #3), dovnitř jen brankou.
- **Vzdálenost chůze pro práci** (díly pole, sad, palivo, voda) se od 5. 12. 2026 měří po síti
  cest a posledním kusem ([building-paths.md – Chůze po síti](building-paths.md#chůze-po-síti),
  pravidlo 7); dřívější text v [historii](history/paths-history.md#jedno-rozhodnutí--postavy-a-vzdálenosti-po-uložené-trase).
- **Vozy** jezdí jako dřív po trasách vozové sítě ze stejné funkce na serveru i v prohlížeči
  (`villageCartRoutes`). Voda vozem je už uložená (`VillageState.waterCart`, scéna ji čte přes
  `storedWaterCartDrive` – totéž co simulace); uložení ostatních tras vozů je zjednodušení na
  později. Jízdy vozů zapisuje do provozu cest (do 25. 10. 2026 i do pošlapání úrody, to zmizelo) jediné místo – denní deník jízd
  (`CartTripLog`, `flushCartTrips`).

## Stálé trasy (25. 10. 2026)

> **Od 5. 12. 2026** se trasy domácností nehledají ani neukládají a vyšlapanost není
> ([building-paths.md – Chůze po síti](building-paths.md#chůze-po-síti)). Platí dál stálá cena
> pole (pravidlo 1), cíl pole, sadu a vinice jako celek – poslední kus vede k jejich vstupu
> (pravidlo 2) a pevné remízy (pravidlo 3); pravidlo 4 (vyšlapanost) a 5 (přepočet 1. den
> měsíce – od 5. 12. 2026 hned, Otázka 9) jsou historie. Obilné jámy dál mimo otisk mapy.

Martin 25. 10. 2026: „No a kdyby se cesta neměnila podle toho, v jakém je pole stavu, ale použil
by se nějaký průměr?“ – „Proč by se měly vyšlapané stezky měnit? Objekty na mapě jsou statické
a lidé tedy chodí vždy nejrychlejší cestou.“ – na návrh Clauda (pravidla níž a výpočet v paměti):
„Pusť se do obojího.“ K poli: „Co se skrývá za přibude díl pole? Přidání pole je přece stavba, to
iniciuje hráč.“ K cestám: „Vždyť jsme si teď řekli, že pokud se na mapě nic nezmění, lidé chodí
pořád stejně.“

**Proč:** trasy dosud záležely na stadiích dílů – díl v osevu stál chůzi 2× louku, strniště
1,25×, osetý díl vůz 8×. Síť se proto 1. dne v měsíci přepočítala a trasy se posunuly, kdykoli se
zaselo nebo sklidilo; vyšlapanost posun dorovnávala tolerancí ± 1 políčka (pás 11–22 m), z níž
rostly souběžné pásy a cesty kousek vedle tras (audit Vlkova, souběh). A trasy vozů se při každé
změně stadia hledaly znovu (měření 25. 10. 2026: hledání tras vozů 67 % času dopočtu roku).

### Pravidla (návrh Clauda, schválený Martinem 25. 10. 2026)

1. **Pole má stálou cenu průjezdu** bez ohledu na stadium dílu (zakládaný, zoraný, osetý,
   rostoucí, zralý, žeň, strniště, úhor): **chůze 0,875** louky (cena buňky 8 / 7 ≈ 1,14 –
   `FIELD_WALK.field`; ~~0,6 – cena 1,67~~ do 26. 10. 2026, Martin „A“ – viz Otázka níž),
   **vůz 0,25** louky (cena 4 – `CART_SPEED.field`, dvoukolák i čtyřkolák; rozhodl Martin 25. 10. 2026: „Ať je stejná cena jako u dvoukoláku. 4 je asi dobrý průměr. Pokud vůz pojede přes pole, tak žádnou úrodu nepošlape – je to přiměřené herní zjednodušení.“). Čísla jsou časový
   průměr dnešních cen přes rok (cena buňky = 1 / rychlost; průměrný čas přechodu v náhodný den):

   | Díl přes rok                                                     | Chůze – cena | Vůz – cena |
   | ---------------------------------------------------------------- | ------------ | ---------- |
   | ozim (v osevu od zářijové orby po žeň ≈ 10 měsíců, strniště ≈ 2) | ≈ 1,9        | ≈ 6,9      |
   | jař (v osevu březen–srpen ≈ 5 měsíců, strniště ≈ 7)              | ≈ 1,55       | ≈ 4,1      |
   | úhor, příloh                                                     | 1            | 1          |
   | trojpolí (třetina každého)                                       | ≈ 1,5        | ≈ 4,0      |
   | osevní postup (oběh 12 let: ozim, jař, 10 let úhor – šestina)    | ≈ 1,12       | –          |
   | Vlkov (≈ 80 % polí ladem, po desetině ozim a jař)                | ≈ 1,14       | –          |
   | **stálá cena**                                                   | **1,14**     | **4**      |

   ~~Chůze 1,67 leží mezi dílem v osevu (≈ 1,7) a trojpolím~~ (do 26. 10. 2026). Chůze je časový
   průměr přes **skutečný osevní postup** (fields.md – Osevní postup po dílech: oběh odpočatého
   dílu 12 let, ozim a jař, pak 10 let úhor; oseto ≈ šestina dílů): (1,9 + 1,55 + 10 × 1) / 12 ≈
   1,12; luštěniny (úhor 4 roky) a nouzový příloh podíl osevu zvedají – na Vlkově je oseto ≈ pětina
   (1,14). Stálá cena 8 / 7 ≈ 1,14 (rychlost 0,875 – v plovoucí čárce přesně) – návrh Clauda,
   Martin 26. 10. 2026 „A“. Vůz 4 je průměr trojpolí (Martin 25. 10. 2026, beze změny). Okraj pole (úvrať) jako louka, pevná cesta přes pole, mokřina
   na poli (platí pomalejší) a zarostlý díl (křoviny a mladý les – vůz neprojede) zůstávají jako
   dosud; zarůstání je změna krajiny (roční krok), ne stadium.
   - **Stálá část cest k poli je 1,0 i u úhoru** (návrh Clauda, 26. 10. 2026): pole se bere jako
     celek, který se obdělává a hlídá celý rok, a stálá část cest nezávisí na stadiu dílu
     (stadia mapu ani trasy nemění). Dřívější nižší váha úhoru (0,4 / 0,5) by stadium vnesla
     zpět do stálých tras; práci dne nese `wear.labor`. Dopad na vyšlapanost ověřit při
     kalibraci (Vlkov).
   - **Celá plocha pole je pole od chvíle, kdy ho hráč umístí** – i díly, které se teprve zakládají
     (kácení, drn); postupné zakládání mapu tras nemění. Stromy, které na umístěném poli (nebo
     pozemku stavby) ještě stojí, mapa tras nebere – vesničané je stejně skácí. Totéž stavby:
     do mapy se počítají **v konečné podobě od umístění** (plot ohrady a hřbitova neprůchodný už
     od založení – trasa ke staveništi končí u něj), ne až po dokončení. Zjednodušení: než se pole
     v lese vymýtí, může přes něj vést trasa mezi stojícími stromy.
   - **Vůz přes pole úrodu nepošlape** (Martin 25. 10. 2026: „Pokud vůz pojede přes pole, tak
     žádnou úrodu nepošlape – je to přiměřené herní zjednodušení.“). `CART_TRAMPLE`,
     `FieldPart.trampledM2` i pošlapání v kronice a upozorněních zmizí. Vůz se osetému dílu
     nevyhýbá víc než jinému poli – přes pole jede, když je objížďka víc než 4× delší (dosud 8×
     u osetého, 1,25× u strniště).
   - **Čas chůze pro práci** (`walkDistanceM` dílu a sadu, palivo, voda) se počítá touž stálou
     cenou – průměrný čas, ne čas dne; mění se jen se změnou mapy.
   - **Čtyřkolák** „zakládaný (zoraný) díl objede“ (wagons.md, Martin 20. 10. 2026 „Po strništích
     a loukách může libovolně“) – stadium už mapa nezná; čtyřkolák platí na poli stálou cenu
     jako dvoukolák (rozhodl Martin 25. 10. 2026: „Ať je stejná cena jako u dvoukoláku.“). Připravený
     díl jako strniště při žni (`harvestReachState`) pro mřížku vozu zmizí – stadium už nerozhoduje
     o ničem (ani o pošlapání, to zmizelo).

2. **Trasa za prací míří na pole jako celek.** Cílem trasy je pole (`field:<id>`): trasa končí na
   první buňce pole, kam od domu dojde nejlevněji (okraj, vstup) – s jednou cenou celého pole je
   to pořád týž okraj, ať se dnes pracuje na kterémkoli dílu. Na dnešní díl dojdou lidé po poli až
   od konce trasy (ve scéně `fieldPath` jako dosud). Vůz se svozem a osivem jede k dílu po stálé
   mřížce – k témuž dílu vždy stejně.
3. **Pevné rozhodnutí remíz.** Ceny kroků jsou celá čísla (tisíciny metru louky na krok), takže
   dvě stejně drahé trasy jsou opravdu stejně drahé; z nich vyhraje vždy ta, jejíž předchůdce má
   nižší index buňky (u vozu buňky a směru; v síti pěšin **vyšší** – viz Stav A2a níž). Trasa tak nezávisí na pořadí, v jakém hledání buňky
   probírá, ani na drobné změně jinde v mřížce – mezi „nejdřív dolů, pak doprava“ a obráceně
   nerozhoduje halda. Sleva z vyšlapanosti se pro výběr trasy bere po setinách síly pěšiny.
   _Stav 26. 10. 2026 (Úloha A1):_ zavedeno pro trasy vozů (kvantum 1/1024 m – dvojková tisícina,
   součty přesné bez převodu jednotek). V síti pěšin pravidlo indexu rozdělilo trasy do
   souběžných pruhů pásu vyšlapanosti 7,5 m, proto tam (i setiny síly) přijde až s buňkou 3,75 m
   (pravidlo 4, A2a) – návrh Clauda.
   _Stav 26. 10. 2026 (Úloha A2a):_ i v síti pěšin – ceny kroků po 1/1024 m, síla pěšiny po
   setinách; ze stejně drahých předchůdců ale vyhraje **vyšší** index (návrh Clauda). Každé pevné
   pravidlo dá přednost jednomu směru: s nižším indexem se v testu „jedna pěšina“ (dvě domácnosti
   vedle sebe na pole) trasy nesejdou, s vyšším ano; v zrcadleném rozložení se nesejdou ani
   s dřívějším pořadím haldy – slévání stálé trasy zajišťuje sleva z vyšlapanosti, ne remíza.
4. **Vyšlapanost bez tolerance.** Trasa i jízda vozu přidají jen políčkům, kterými opravdu vedou –
   sousedním ± 1 ne (Martin 25. 10. 2026 k témuž u stavu cest: „proč by lidé chodili kousek vedle,
   když tam je cesta?“). **Políčko vyšlapanosti se zmenší na 3,75 m = buňka mřížky pěšin**
   (dosud 7,5 m = 2 × 2 buňky): trasa je řada buněk mřížky, políčko je buňka, nic se nezaokrouhluje
   a pás vyšlapanosti je široký jako trasa. Stav nevzroste – dosud 3 políčka 7,5 m napříč trasou
   (0,4 políčka na metr), nově 1 buňka (0,27–0,37 na metr podle směru). Tolerance byla potřeba,
   dokud se trasy s měsíci posouvaly; stálé trasy se neposouvají a novou trasu ke staré stáhne
   sleva z vyšlapanosti (až 1,3×). Uložená vyšlapanost 7,5 m se jednou převede (hodnota do 4 buněk).
   _Stav 26. 10. 2026 (Úloha A2a):_ zavedeno (`WEAR.cellM` 3,75, značka `RoadWear.cellM`). Jen
   čtení má pás (návrh Clauda): čára trasy je zjednodušená a vyhlazená, její bod leží až o buňku
   vedle buněk trasy – vyšlapanost bodu čáry (síla pěšiny, a tím i rychlost chůze po čáře, vznik
   cesty) je nejvyšší z buňky bodu a sousedních a provoz nové cesty (`trafficAt`) se bere z pásu ± 1 buňky, každá trasa jednou.
   Vlkov: 825 políček 7,5 m (4,4 kB) → po převodu 3 300 buněk (16,4 kB); se stálými trasami po
   1 500 dnech (co nevede trasou, zaroste) 350 buněk (2,2 kB).
5. **Přepočet jen při změně mapy tras** – od 8. 11. 2026 až 1. dne měsíce po změně (Martin 8. 11.
   2026: „a“ – změny měsíce najednou, do té doby stará mapa). Trasy se hledají znovu, jen když se
   změní:
   - **mapa tras** (ceny buněk pro chůzi a vůz) – umístění nebo zrušení stavby či pole hráčem,
     spadnutí stavby, zarostení dílu (roční krok), pokácené stromy mimo umístěné plochy (jednou za
     rok k 1. 11. – mapa bere pařezy k poslednímu 1. 11., ne den po dni) a **opravdu jiná síť cest**:
     nová, zaniklá nebo sloučená cesta, jiná osa, druh či stupeň (dokončené vylepšení), olemování
     stromy po desetinách. Měsíční kontrola cest mapu mění, jen když síť opravdu změnila; stav
     kusů, provoz a bledení cesty mapu nemění;
   - ~~**místa, mezi kterými se chodí** – nová nebo opuštěná domácnost (obydlí obydlené / prázdné),
     nové zavedené místo (dokončený hřbitov, sad, posvátné místo…).~~ Od 31. 10. 2026 jen
     **postavení nebo zánik stavby** – Martin 31. 10. 2026: „Ta věc (dům, ohrada, hřbitov) se
     prostě postaví a dál se s ní nic neděje, pokud nespadne.“ Stálé trasy vedou ze **všech
     hotových obydlí** (i prázdných) ke **všem stavbám** (i k ohradě bez zvířat a zapečetěné
     obilné jámě – ~~mapa bere jámu od vykopání po zánik, ne to, jestli je otevřená~~; od 9. 11.
     2026 obilné jámy v mapě tras nejsou a trasa k nové jámě vznikne s nejbližším přepočtem
     z jiného důvodu – [Obilné jámy a vzdálenosti chůze](#obilné-jámy-a-vzdálenosti-chůze-9-11-2026)).
   - **Stadia dílů mapu nemění** – `walkStageKey` a přepočet 1. dne v měsíci kvůli nim zmizí.
   - **Lidé, stáda a obsazenost** (počet v domácnosti, stáří spojení, počet stád, nastěhování
     a vystěhování, zvířata v ohradě, otevřená jáma) mění jen **cesty za den** uložených tras –
     trasy se převáží bez nového hledání; obsazenost hned, ostatní 1. dne v měsíci. Trasa
     z prázdného obydlí, k prázdné ohradě nebo k zavřené jámě má 0 cest a čeká, až se tam někdo
     nastěhuje (návrh Clauda: hledá se, jako by bylo obydlené – lidé vsi se pro hledání rozdělí
     na všechna hotová obydlí). Vzdálenost chůze dílu se měří z nejbližšího obydlí (i prázdného
     a rozestavěného – jako dosud), obsazenost ji tedy nemění.
   - **Stálé trasy** – k zavedeným místům a pochůzky (voda, dřevo, pole, sad, ohrada, hřbitov,
     posvátná místa, vchody staveb, staveniště, sousedé, pastvina) – mají pořadí slévání i cesty za
     den jen ze stálé části (`base`) a lidí. Práce dne do nich nevstupuje; do vyšlapanosti i stavu
     cest ji nese skutečně odvedená práce intervalu (`wear.labor`), ne snímek dne přepočtu.
   - ~~**Trasy k práci dne** (cíle bez stálé části – kácení, seč, úprava cesty, opravy, jámy na
     obilí, nošení od kováře…) se hledají až po stálých, nad nimi (se slevou z jejich provozu),
     a stálé trasy nemění. Přepočítají se se stálými a 1. dne v měsíci, jen pokud se změnila
     množina míst s prací nebo obsazenost (vedou jen z obydlených domácností) – místa práce se
     mění, mapa ne. Do vzdálenosti chůze pro práci nevstupují.~~ Od 31. 10. 2026 se **trasy
     k práci dne ani na pastvu nehledají** – na návrh „trasy ke kácení, na paseku a na louku jen
     ze stálé sítě pěšin“ Martin 31. 10. 2026: „ano“. Pěšiny k lesu, pasece, loukám a pastvě
     vznikají jen ze stálých tras. Práce dne do vyšlapanosti a stavu cest dál jde přes
     `wear.labor`, ale jen k cílům, ke kterým vede stálá trasa (pole, sad, ohrada, hřbitov,
     staveniště, jáma); práce bez stálé trasy (kácení, seč luk, úprava cesty, opravy, humno,
     nošení od kováře a hrnčíře) pěšinu nevyšlape. Nové stálé cíle: **humno** a **milíř**
     (Martin 31. 10. 2026: „Humno je stavba jako každá jiná“ a „Ta věc … se prostě postaví a dál
     se s ní nic neděje, pokud nespadne“) – `routes-v11`. Humno má stálou část jako obilná jáma
     (0,6 cesty za den z každé domácnosti, vstup na předku; výmlat je práce dne navrch přes
     `wear.labor`), milíř stálou trasu z domu uhlíře (0,6 cesty za den; chodí tam jen on, proto
     jen jeho domácnost; práce `kiln:<uhlíř>` navrch). Návrh Clauda: stálá část je stejná po
     celý rok, ne jen v době výmlatu – stavba se neřeší podle stavu dne, jako ostatní cíle;
     přibývá jedna trasa na humno. Kovárna, hrnčířská pec a další dílny: stálý cíl nemají
     (vlastní dvůr, pěšina z domu řemeslníka je trasa k jeho vchodu / sousedům); ostatní stavby
     už mají stálý cíl (pole, sad, ohrada, hřbitov, jáma, posvátná místa, staveniště). **Okraj
     lesa** už stálý cíl má (pochůzka pro dřevo – z ní vede pěšina k lesu, ke kterému se chodí
     i kácet), **paseka** je díl pole (stálá trasa k poli), **pastvina** (mladý úhor, louka po
     seči) leží v polích vsi – stáda jdou po stálých trasách k polím; přirozené louky se sečou
     jen pár týdnů v roce na různých políčkách – stálé místo to není.

   _Stav 26. 10. 2026 (Úloha A2b):_ zavedeno – otisk mapy tras a míst; místa práce jen 1. dne
   v měsíci. Návrh Clauda k tomu, co pravidlo neříká: lidé a stáda **převáží** cesty za den
   uložených tras jednou za měsíc (1. dne, po sčtu vyšlapanosti) – stejně často jako se dosud
   promítala stadia; **pastvina** (mladý úhor, louka po seči) se mění se stadii dílů, proto se
   trasy na pastvu hledají s trasami k práci dne (1. dne v měsíci se změnou pastviny, nad stálými
   trasami) – v otisku stálých tras by je stadia přepočítávala 4× za rok; stálá část cest na pole už nezávisí na stadiu (dosud
   pole celé ladem 0,4 místo 1,6 cesty za den a zakládané pole poloviční); stav cest bere práci
   dne z odvedené práce intervalu (`wear.labor`) jako vyšlapanost. Vlkov (rok po dnech): stálé
   trasy se hledaly 11× → 7× (1× převod, ostatní jiná síť cest, pařezy k 1. 11., nové stavby
   a domácnosti), trasy k práci dne a na pastvu 3×.

### Obilné jámy a vzdálenosti chůze (9. 11. 2026)

Rok Vlkova (stav z DB 9. 11. 2026, 39 lidí) trval 9,0 s, z toho přepočet tras 2,7 s. Návrh Clauda
– Martin 9. 11. 2026: „Ok, udělejme to tak jak říkáš“ a „Zační na tom pracovat“:

1. **Obilné jámy nejsou v mapě tras.** Vykopaná, vyprázdněná nebo zaniklá jáma dřív spustila
   prvního dne dalšího měsíce celý přepočet sítě pěšin, tras i vzdáleností chůze – přitom k jámě
   chodí celá ves jen ≈ 0,6× za den a pěšina k ní nevznikne. Trasa k nové jámě (`grain-pit:<id>`)
   se najde s nejbližším přepočtem z jiného důvodu (obvykle 1. 11. s pařezy); do té doby práce
   u jámy pěšinu nevyšlape (jako práce bez stálé trasy). Trasa k zaniklé jámě zůstane do přepočtu
   s 0 cestami (převážení ji nenajde). Zavřená / otevřená jáma dál jen převáží (obsazenost).
2. **Vzdálenosti chůze jen při změně toho, na čem závisí kromě pěšin.** Přepočet tras dřív vždy
   znovu změřil vzdálenost chůze ke všem dílům polí (Vlkov 4 754 dílů), čtvercům sadů, k lesu
   a k vodě – 1,0 s za rok. Za tři přepočty roku zůstalo 94–98 % dílů beze změny, změny měly
   medián ≈ 4 m z průměrných 391 m, les a voda se nezměnily. Nově se vzdálenosti přepočítají,
   jen když se změní obydlí (i rozestavěná – výchozí body), díly polí (políčko, pole, mřížka),
   sady, pevné cesty (osa, stupeň, mokřina a brody, hať, olemování) nebo opevnění. Nová síť
   pěšin sama vzdálenosti nemění – s pěšinami se zpřesní při nejbližší takové změně. **Zarostlý
   díl** (rychlost chůze přes díl) se bere jako stadium u mapy tras – zarůstání ani vyčištění
   dílu vzdálenosti nepřepočítá až do další změny obydlí, polí, sadů, pevných cest nebo hradeb
   (na otázku Clauda Martin 9. 11. 2026: „Ano, vynech je“). Návrh Clauda: oprava a přestavba
   cest (přepočet tras hned) vzdálenosti nevynutí – změní-li cesty, přepočítají se samy; ves
   uložená dřív si je spočítá s nejbližším přepočtem tras.

_Naměřeno 9. 11. 2026 (Vlkov, 4 roky):_ jámy ušetřily v roce 1 přepočet 1. 10., v dalších letech
se jámy neměnily. Se zarostlými díly v otisku se vzdálenosti měřily při každém přepočtu tras
(díly pole přestávaly být nebo začaly být zarostlé, zkracovaná vozová cesta); bez nich odpadla
v rocích 2–4 tři z pěti měření (každý rok 1. 11.), zbývající dvě a rok 1 mají jinou cestu.
Podrobnosti [village-core.md – Výkon dopočtu, kolo 6](../code/village-core.md).

### Co to udělá ve hře

- **Pěšina se vyšlape na jedné čáře** – souběžné pásy kolem trasy ani posun trasy se stadiem pole
  nevzniknou; cesta vznikne přesně tam, kudy se chodí.
- **Trasy se s osevem a sklizní nemění:** kdo chodil kolem pole, chodí tak celý rok. Přes pole se
  jde, když je obchůzka loukou víc než 1,14× delší (proti pevné cestě víc než ≈ 1,7–1,9×).
- **Vozy přes pole** podle průměru: v době osevu o něco ochotněji (4 místo 8), ve strništi méně
  (4 místo 1,25) – dosah svozu může klesnout, ověří plán (A3) na Vlkově. Pošlapání úrody odpadlo (Martin 25. 10. 2026).
- **Postavy** jdou po uložené trase jako dosud; trasy do prohlížeče chodí méně často.
- **Čas cest k dílům** se během roku nemění (průměr) – výživa vsi se může o málo posunout.

### Výpočet v paměti (návrh Clauda, schválený – výsledek se nemění)

Když mapa tras závisí jen na tom, co je na mapě, nemusí se nic počítat znovu: mřížka vozu
(`cartGrid`) a nalezené trasy vozů (`villageCartRoutes`) se drží v paměti podle klíče mapy tras
(+ druh vozu a ohrady se spřežením), vzdálenosti chůze se počítají jen se změnou mapy, vnitřní
smyčka hledání tras vozu běží bez textových klíčů a server dopočítává jednu ves vždy jen jednou
naráz (dotaz na ves a skok v čase se nepočítají dvakrát). Výsledek je bit po bitu stejný jako bez
paměti – hlídá test a měření (Vlkov: rok dopočtu ≈ 50 s, cíl ≈ 20–25 s). Podrobnosti zapíše plán
(úlohy B1–B3) do [village-roads.md](../code/village-roads.md) – Trasy v paměti.

### Výkon výpočtu v paměti – návrh vs. skutečnost (26. 10. 2026)

Návrh Clauda počítal s rokem Vlkova z ≈ 50 s na 20–25 s. Skutečnost: **≈ 31–33 s stěna,
36–38 s CPU** (−35 %), výsledek bit po bitu stejný (otisk po 31 a 365 dnech vcelku i po dnech se
studeným startem se shoduje). Cíl 20–25 s splněn není: třetina roku zůstává ve hledání tras vozu
při orbě a vodě a pětina v chůzi (`groundWalkLength`). Tabulka po krocích je v
[village-roads.md](../code/village-roads.md) – Trasy v paměti.

### Co nahrazuje

- ~~Ceny buněk: díl v osevu 0,5, strniště 0,8~~ (Cena chůze) a pro vůz ~~osetý díl 0,125, zoraný
  0,6, strniště a připravený díl 0,8~~ (wagons.md – Rychlosti) – pole chůze 0,6, vůz 0,25.
- ~~Přepočet tras 1. dne v měsíci se stadii dílů (`walkStageKey`)~~ (Kdy se trasy počítají) –
  jen změna mapy tras nebo míst; měsíčně jen trasy k práci dne.
- ~~Vyšlapanost na políčka 7,5 m i sousední ± 1~~ (Vyšlapanost a vznik cesty) – buňka 3,75 m, jen
  kudy trasa vede; totéž jízdy vozů (`addCartWear`).
- ~~Cesty za den trasy za prací = stálá část + práce dne přepočtu~~ – jen stálá část; práce
  intervalu z `wear.labor`.
- ~~Plot a stavba do mapy až po dokončení, díl pole až po založení~~ – od umístění.
- ~~Čtyřkolák zakládaný díl objede~~ – stálá cena jako dvoukolák (Martin 25. 10. 2026).

### Naměřeno – stálé trasy (Vlkov, 26. 10. 2026)

Vlkov ze 14. 9. 819 (44 lidí, 3 569 čtverců polí, z toho ≈ 80 % ladem), dopočet po dnech
24 měsíců – dosavadní engine (trasy podle stadií) proti stálým trasám (plán, úloha A3) a stálým
trasám s cenou chůze přes pole 1,14 místo 1,67 (Martin 26. 10. 2026 „A“, plán – úloha A4):

| Po 12 měsících (start → dosavadní / stálé) | Start | Dosavadní         | Stálé           | Stálé, pole 1,14 |
| ------------------------------------------ | ----- | ----------------- | --------------- | ---------------- |
| živé cesty                                 | 40    | 49                | 39              | 39               |
| krátké kusy (audit b)                      | 23    | 32                | 21              | 21               |
| souběžné cesty (audit d)                   | 3     | 4                 | 3               | 3                |
| smyčky přes víc uzlů (audit g)             | 4     | 4                 | 4               | 4                |
| přepočty tras za rok                       | –     | 33                | 11              | 11               |
| změněné buňky stálých tras za rok          | –     | 359               | 140             | 135              |
| chůze k dílům Ø / max (m)                  | –     | 325–344 / 715–892 | 384–388 / 1 031 | 334–335 / 783    |
| chůze k vodě Ø / max (m)                   | –     | 322–325 / 454–484 | 331 / 498       | 327 / 493        |
| dosah svozu žně (ozim, jař)                | –     | 100 %, 99,8 %     | 100 %, 99,8 %   | 100 %, 99,8 %    |
| úroda ozimu 820 / 821 (kg)                 | –     | 2 259 / 2 824     | 2 221 / 2 491   | 2 294 / 2 847    |
| dny hladu                                  | –     | 0                 | 0               | 0                |

- **Síť přestala růst** – za 24 měsíců dosavadní 51 cest a 34 krátkých kusů, stálé 40 a 22.
  Mezi přepočty se žádná stálá trasa nezměnila. Zbylé přepočty jsou změny mapy: obilná jáma
  otevřená a vybraná (3–4× za rok), milíř, pařezy 1. 11., úklid sítě a posun křižovatky podle
  provozu (krátce po převodu se dvě cesty u jedné křižovatky čtyři měsíce přetvarovávaly, pak se
  ustálily).
- **Vozy:** dosah svozu se nezměnil; vůz pro vodu 379 proti 375 m; spřežení k bloku orby jezdí
  dál (cena pole 4 platí i pro úhor, dřív 1).
- **Chůze k dílům je o ≈ 15 % delší a jař se oseje na méně dílech** (−16 %), úroda ozimu 821
  −12 %, zásoby po žni −5 až −6 %; hlad nenastal. Příčina je pravidlo 1: cena chůze 1,67 platí
  i pro úhor a příloh (dřív jako louka 1,0) – průměr počítal s trojpolím (třetina ladem), na
  Vlkově ale leží ladem ≈ 80 % polí. ~~Otázka pro Martina níž.~~ Rozhodnuto „A“ – cena 1,14.
- **S cenou pole 1,14** (úloha A4) je chůze i úroda zhruba jako v dosavadním enginu: chůze
  k dílům Ø 334–335 m (dosavadní 325–344, A3 384–388), max 783 m (715–892); k vodě Ø 327 m (322–325),
  max 493 m (454–484). Jař 820 na 328 dílech (dosavadní 351 – −7 %, A3 294), úroda ozimu 820
  2 294 / 821 2 847 kg (+1,5 % / +0,8 %), zásoby 1. 10. 820 6 779 kg (−2 %), 13. 9. 821 8 016 kg
  (+2 %), hlad 0. Síť, přepočty a audit jako A3.
- **Výkon** (rok vcelku): 130 s → 72 s (−45 %); cíl ≈ 20–25 s až s výpočtem v paměti (níž).
  Přepočet chůze stojí ≈ 3,5 s – při ceně pole 1,67 se počítá víc kandidátů. S cenou 1,14 rok
  vcelku 56 s (−57 %), 24 měsíců po dnech 105 s místo 149 s.
- **Determinismus:** dopočet po dnech dá stejný stav jako rok vcelku (otisk po 365 dnech).

### Otázka pro Martina – rozhodnuto 26. 10. 2026

- ~~**Chůze přes úhor a příloh:** na Vlkově (≈ 80 % polí ladem) prodloužila stálá cena 1,67 chůzi
  k dílům o 15 % a ubrala úrodu (ozim 821 −12 %). Návrh Clauda: díl, který leží ladem déle než
  rok (příloh – mění se jednou za rok 1. 11., jako pařezy), stojí chůzi i vůz jako louka (1);
  díly v osevním postupu dál 1,67 / 4. Mapa se tak mění nejvýš jednou za rok. Druhá možnost:
  nechat a přijmout posun výživy.~~ – Martin 26. 10. 2026: **„A“** – stálou cenu chůze přes
  pole snížit na skutečný průměr osevního postupu: **1,14** (rychlost 0,875; pravidlo 1 výš),
  pole dál bez stadií a mapa tras se se stadii nemění. Vůz dál 4 (Martin 25. 10. 2026).

### Otázky pro Martina – rozhodnuto 25. 10. 2026

- ~~**Vůz přes pole:** stálá cena 4, nebo 1,67?~~ – **4**, „4 je asi dobrý průměr“.
- ~~**Čtyřkolák na poli:** stálá cena jako dvoukolák, nebo dražší?~~ – **stejná cena jako
  dvoukolák** („Ať je stejná cena jako u dvoukoláku.“).
- ~~Pošlapání úrody vozem~~ – **vůz přes pole úrodu nepošlape** („je to přiměřené herní
  zjednodušení“).

## Vyšlapanost a vznik cesty

Neplatí od 5. 12. 2026 – nahrazeno [building-paths.md](building-paths.md) (cesta ke stavbě se vyšlape během
stavby, z chůze cesty nevznikají); text v [historii](history/paths-history.md#vyšlapanost-a-vznik-cesty). Kronika: nové zápisy o cestě
vyšlapané chůzí nevznikají, staré zůstávají.

## Zarůstání (pravidlo 4)

Podrobně v [roads.md – Nový systém cest](roads.md#nový-systém-cest-22-10-2026). Stručně (návrh
Clauda): pevná cesta má **stav** po kusech ≈ 25 m. ~~Provoz trasy po kusu ho udržuje, pod
udržovacím prahem druhu klesá~~ – od 5. 12. 2026 ho drží stavba, ke které cesta vede: držená cesta je plná, nedržená klesá o udržovací práh druhu za den ([building-paths.md](building-paths.md) – Pravidlo 3); když dojde na nulu, kus zmizí. Vyšlapaná a vyježděná cesta bez
~~provozu~~ stavby zaroste za **5 let**, upravená (s hatí a lávkou) za **15 let**, vozová za **30 let**;
zemská stezka a cesta ve vylepšení nezarůstají. **Udržovací práh** (návrh Clauda, `ROAD_DECAY`):
vyšlapaná 1 cesta za den, upravená 0,5, vozová 0,25; stav kusu (plný = práh × roky × 365,25 dne) se
sčítá po týchž intervalech jako vyšlapanost. ~~Opuštěná cesta (žádná trasa po ní celý měsíc) se vyřadí ze
sítě – není ramenem křižovatky ani cestou hráče – a jen bledne, dokud nezmizí; vrátí-li se na ni
provoz, ožije.~~ Návrh Clauda 1. 11. 2026 ([Křižovatka i se zarůstající
cestou](#křižovatka-i-se-zarůstající-cestou-vlkov-1-11-2026)): cesta bez provozu jen bledne, dokud
nezmizí, a **dokud leží, zůstává v síti** – je ramenem křižovatky i cestou hráče; vrátí-li se na ni
provoz, ožije. Ze sítě se vyřadí jen opuštěný úsek (`abandoned` – pod stavbou, objížďka vozové cesty).

### Provoz po cestě (Martin 25. 10. 2026)

Neplatí od 5. 12. 2026 – stav kusu nedrží provoz, ale stavba ([building-paths.md](building-paths.md)
– Pravidlo 3); text v [historii](history/paths-history.md#provoz-po-cestě-martin-25-10-2026). Kus pod stavbou se dál opouští (Stavba přes cestu).

## Síť – kotvy, pahýly a úklid (pravidlo 11)

Neplatí od 5. 12. 2026 – úklid sítě (souběžné cesty, díry, pahýly, cesty k vchodům) zmizel s
vyšlapaností ([building-paths.md](building-paths.md)); text v [historii](history/paths-history.md#síť--kotvy-pahýly-a-úklid-pravidlo-11). Platí dál: cesta, která
končí do 3 m od vchodu stavby (`ROAD_ANCHORS.entranceM`), k ní vede – tak se pozná, kterou cestu
stavba drží; spojení cest v uzlu nespojí cesty k různým stavbám (building-paths.md – Implementace).

## Copánek přes křižovatku (26. 10. 2026)

Neplatí od 5. 12. 2026 – úklid sítě zmizel ([building-paths.md](building-paths.md)); text v [historii](history/paths-history.md#copánek-přes-křižovatku-26-10-2026).

## Vozová cesta bez vlásenky (26. 10. 2026)

Martin 26. 10. 2026: „Udělej zrychlení a opravy cest“ (audit 25. 10. 2026, návrh 5): vozová cesta
936 (dnes 1054) obchází ohradu po rovině vlásenkou – na 60 m je 3,16× delší než tětiva, přímo
by vedla 25 m mezi ohradou a pozemkem.

Pravidlo (návrh Clauda, čísla `WAGON_HAIRPIN`):

- **Vlásenka** je kus osy nejvýš **60 m**, který je víc než **2×** delší než tětiva mezi svými konci.
  Serpentina do svahu vlásenkou není – tětiva je tam prudší než mez vozové cesty (6 %), po ní by
  vůz nevyjel ([roads.md – Postupná úprava a serpentiny](roads.md)).
- Plán vozové cesty ji nepřijme: kus s vlásenkou (nejvýš 120 m jako narovnání) se nahradí
  **tětivou**, kudy vůz projede a profil vyjde – i na rovině a i když by tětiva stála víc práce
  (výjimka z „narovná se jen do svahu“, Martin 22. 10. 2026, #6 – vlásenka po rovině není klička
  do svahu, ale chyba staré cesty). Nejde-li tětiva, hledá se objížďka jako u prudkého kusu; když
  ani ta nevyjde bez vlásenky, úprava se nenabídne – „Cesta se pro vůz stáčí do vlásenky.“
  **Vlásenka na rovině** (Martin 26. 10. 2026 na otázku, jestli smí vozová cesta narovnat vlásenku i na rovině: „ano smí“) je výjimka z pravidla 22. 10. **Mez (návrh Clauda):** vlásenka se odmítne jen tehdy, když existuje průjezdná tětiva nebo
  objížďka. Vede-li tětiva přes překážku (plot, stavba) a objížďka nevyjde, úprava pro vůz se
  povolí po staré ose, jak tomu bylo dřív – hráč by jinak o úpravu přišel úplně.
- Při narovnávání se zkouší nejvýš 8 tětiv; **vlásenky jdou napřed** (pak běžné kličky podle
  ušetřené délky), aby je běžné kličky z limitu nevytlačily.
- Platí pro nové plány; postavené vozové cesty se nemění (převod není potřeba). Vlkov: plán po
  1054 dřív vedl po vlásence (66,6 m), teď tětivou 24,8 m jižně od ohrady.

## Odstup od plotu (26. 10. 2026)

Martin 26. 10. 2026: „Udělej zrychlení a opravy cest“ (audit 25. 10. 2026, chybějící pravidlo 3
a návrh 4): vyšlapaná cesta u hřbitova 2058 vedla podél východního plotu 0,9–1,6 m na 13 m
a jihovýchodní roh plotu přetínala o 3,5 m. Mřížka chodců pouštěla trasu po řadě buněk na hranici
čtverců (1,5 m od plotu) a vyhlazení osy (zjednodušení a zaoblení) pak roh usekne – čím delší
rovný kus před rohem, tím víc.

Pravidla (návrh Clauda, čísla `FENCE_CLEARANCE` v `rules-roads.ts`):

- **Ploty:** hotový hřbitov (bez rozšíření ve stavbě), hotová ohrada a oplocený pozemek obydlí –
  pletený plot po obrysu čtverců se **zakulacenými rohy** (oblouk 1,25 m, vnitřní roh 0,5 m), jak
  ho kreslí scéna. Vzdálenost se měří ke skutečné čáře plotu včetně oblouků, ne ke čtvercům.
- **Neprůchodný pruh:** buňka mřížky chodců, jejíž střed leží uvnitř plotu nebo blíž než **1 m**
  od něj, je neprůchodná – **jen když pruh nezavře průchod**: buňka do 1 m od plotu (střed mimo plot) se
  zablokuje, jen když má aspoň tři průchodné sousedy mimo pruh (volnou stranu od plotu); u úzkého
  průchodu mezi plotem a stavbou, vodou či lesem (světlá šířka 4–5 m = jedna řada buněk) a u konce
  plotu zůstane průchodná, jen **1,5×** dražší (osu tam podrží až vyhlazení osy). Pruh se vyhodnocuje
  po stavbách, ze stavu před úpravou, takže pořadí plotů nehraje roli. U natočené stavby (po 15°) to dřív neplatilo – buňka napůl za plotem
  byla průchodná, střed mohl ležet až 2,6 m uvnitř.
- **Dražší pruh:** buňka do **2 m** od plotu (u rovné stavby řada na hranici čtverců, 1,5 m od
  plotu) stojí pro výběr trasy **1,5×** víc – trasa se drží o řadu dál (5,25 m), když to nevychází
  o moc déle. Pod pevnou cestou se cena nemění (cesta je cesta), neprůchodnost platí i tam.
- **Branka:** buňky branky (kruh u bodu před brankou – jako dřív) jsou výjimka z obou pruhů, i když
  leží blíž než 1 m u plotu jiného (sousední ohrada) –
  trasa k hřbitovu nebo ohradě dojde až do branky. Cesta, která jde kolem branky, se do ní ohne
  (bod 1,5 m před brankou – `gateBend`, [Vchody](#vchody)); ohyb nesmí přes neprůchodný pruh.
- **Ulička** mezi dvěma ploty (buňka do 3 m od obou) zůstává průchodná jako dřív, jen dražší –
  mezi sousedními ohradami vede jediná řada buněk.
- **Ploty rozestavěných obydlí** se osy nedrží – plot stojí jen u hotového domu.
- **Osa trasy** (z ní vzniká cesta – [Vyšlapanost a vznik cesty](#vyšlapanost-a-vznik-cesty) – i
  cesta k vchodu): kde by vyhlazená osa šla k plotu blíž než **1 m**, podrží se nejbližší střed
  buňky trasy (roh) a kusy mezi podrženými body se vyhladí zvlášť – osa projde středem rohové
  buňky (u rovné stavby 2,6 m od oblouku plotu), roh neusekne. Nehlídá se **4 m** u začátku a konce trasy (brána domu je 1 m
  před brankou pozemku, cíl v brance). Trasa daleko od plotů se nemění.
- **Mění trasy všude:** verze tras `routes-v5` – uložené trasy se přepočítají jednou při dalším
  dni. Postavené cesty se nemění (až [jednorázová přestavba podle nových
  pravidel](#jednorázová-přestavba-podle-nových-pravidel-26-10-2026)); nové trasy,
  vyšlapávání a nové cesty jdou podle nových pravidel.
- Čáry pěšin ve scéně a v chůzi (`routePaths`) se kreslí z týchž tras po hranách buněk a odstup od
  plotu nehlídají – trasa už vede mimo pruh u plotu, jen zaoblení může roh přiblížit.
- **Naměřeno (Vlkov, stav DB + 90 dní, 26. 10. 2026):** osy tras blíž než 1 m od plotu (mimo 4 m
  u konců) u 25 ze 164 tras (76,5 m) → 0. Audit: podél plotu (j) 0 → 0, přes stavbu či pole (c)
  11 → 12 – staré cesty se nemění, nový nález je rameno nové křižovatky (úsek 1060 přes dům 2137 –
  ohyb ramene ke křižovatce stavby nehlídá, mimo tuto úlohu). Rok Vlkova CPU 30,9–33,0 s → 31,2–33,2 s
  (stroj vytížený, load ≈ 80 – v šumu).

### Odstup od plotu i u vozové cesty (26. 10. 2026)

Ověření přestavby na Vlkově: vozové cesty dál vedly přes ploty – vozová u hřbitova 2058 po ose
ohnuté do branky usekla jihovýchodní roh plotu o 3,5 m, vozové u ohrad 2586 a 1958 šly k plotu na
1–1,5 m. Odstup platil jen v mřížce chodců a ose trasy, plán vozové cesty ho neznal.

Pravidla (návrh Clauda – **stejně jako chodci**, táž čísla `FENCE_CLEARANCE`, týž výpočet pruhu):

- **Mřížka vozové cesty** (hledání trasy, objížďka, serpentina): buňky uvnitř plotu a do **1 m** od
  něj neprůchodné (jen když pruh nezavře průchod), do **2 m** **1,5×** dražší; branka a ulička mezi
  dvěma ploty výjimka. Narovnání trasy (přímé úseky) do pruhu do 2 m nově nevjede – jen kde už
  trasa pruhem vede –, takže objížďka plot neobjímá.
- **Osa vozové cesty** (po staré cestě, tětiva, vyhlazení, objížďka) se k plotu hřbitova či ohrady
  nepřiblíží pod **1 m** – měří se přesně ke skutečné čáře plotu po 0,5 m. Vyhlazení, které by roh
  usekl, se nevezme (roh trasy zůstane). Nehlídá se **4 m** u konců cesty (konec u branky).
- **Stará cesta u plotu** (osa ohnutá k brance, roh): místo se objede jako prudký kus –
  [serpentina](#jednorázová-přestavba-podle-nových-pravidel-26-10-2026) po mřížce s pruhem u plotu
  (objížďka v oknech ±60–200 m po ose); stará osa přes vnitřek plotu (buňky uvnitř) zůstane jako
  dřív nesjízdná („Vůz po této cestě neprojede – překáží stavba, plot nebo voda.“). Pozemek obydlí
  hlídá dál okraj stavby s půl vozovkou.
- Vozy svozu (vozová síť pro jízdy) se nemění – jezdí po pevných cestách.

## Zdvojená vozová cesta (26. 10. 2026)

Audit Vlkova po odstupu od plotů: okruh vozových cest 936 + 1041 + 1054 kolem ohrady (133 m) –
vozová 1054 (66,6 m) vede vlásenkou po téže ose jako 936 a 1041, 4 m vedle. Úklid ho nechal, protože
vozová cesta se jako slabší nikdy nemaže (hráč do ní investoval). Martin 26. 10. 2026 na otázku, zda
zdvojené vozové cesty opravit a Vlkov jednou přestavět: „určitě“.

Pravidlo (návrh Clauda, `WAGON_MERGE` v `rules-roads.ts`):

- **Dvě hotové vozové cesty souběžné** stejně jako pěší (do **12 m**, směr do ≈ 37°) na aspoň
  **25 m** – i když jedna leží po ose druhé tam a zpět (vlásenka) – se sloučí: ze slabší (pořadí síly
  jako u souběžných cest – vyjetá, starší, víc provozu) se souběžný kus vyřízne, zbytky kratší než
  15 m zmizí a konce zbytků se napojí na silnější (díry do 12 m). Vozová cesta se dál nikdy
  nevyřízne pěší cestou ani copánkem.
- **Spojení zůstane:** konec slabší vozové, který by vyříznutím zmizel, musí ležet do **4 m** od osy
  silnější vozové cesty (např. sdílený uzel) – jinak se kus nevyřízne (konec u humna, dvorce či pole
  by vozová síť ztratila).
- **Jen hotová silnější:** rozestavěná vozová (úsek ve stavbě) za silnější neplatí – vůz po ní ještě
  nejezdí, hotová se kvůli ní nevyřízne (návrh Clauda po recenzi 26. 10. 2026).
- Zemní práce vyříznutého kusu zůstanou terénem (zjednodušení – svahy na rovině jsou skoro nulové).
- Platí v každém úklidu (měsíční kontrola, převod, přestavba). Vlkov: měsíční kontrola 1054 sloučí
  i bez přestavby (vozová síť 3 293 → 3 227 m, souběh vozových 1 → 0).

## Stavba přes cestu (Vlkov, Martin 23. 10. 2026)

- **Kus pod stavbou** (vše, co je v mřížce chodců neprůchodné – pozemek, ohrada, hřbitov, okrsek
  svatyně, dílna) je **opuštěný** – vypadne ze sítě a zaroste; platí i pro úsek zemské stezky
  a vozovou cestu. Od 7. 12. 2026 se kus pod staveništěm opustí už prvním dnem práce (dřív až
  měsíční kontrolou).
- **Objížďka** se vyšlape během stavby jako cesta ke stavbě – od konce přerušené cesty kolem
  plochy stavby k druhému konci (Otázka 4 plánu – Martin 5. 12. 2026 podle doporučení: „Zadej to
  subagentovi“; [building-paths.md](building-paths.md) – Implementace, Objížďka). Bez ní zůstane cesta
  přerušená. Dřívější „objížďku vyšlapou trasy chůzí“ v
  [historii](history/paths-history.md#stavba-přes-cestu-vlkov-martin-23-10-2026).

### Náhled u kurzoru (18. 11. 2026)

Martin 18. 11. 2026: „když stavím stavbu a její pozemek zasahuje do cesty, tak ať je ten zásah
vyznačený žlutě – sice to přes cestu půjde postavit, ale stavitel by měl vědět, že to změní síť
cest“. Návrh Clauda:

- **Co je žlutě:** při umisťování stavby, která leží v ploše staveb vsi (obydlí na pozemku
  i volné, dílna, modla, svatyně, humno, ohrada a hřbitov při malování po čtvercích), náhled
  vyznačí žlutým pásem po ose ty kusy živých cest, které by pravidlo kusu pod stavbou výš po
  postavení opustilo – osa vede plochou nové stavby
  souvislým kusem aspoň 5 m (`BLOCK_MIN_RUN_M`). Kratší zásah (cesta jen zaklesne do rohu) síť
  nezmění a nevyznačí se. Plocha je táž jako v pravidle – plocha hotové stavby i staveniště (kus pod
  staveništěm se opouští už při zahájení stavby). Opuštěná cesta a cesta ve vylepšení se nehodnotí
  jako v pravidle.
- **Varování, ne zákaz:** u kurzoru je varování **„Cesta povede kolem stavby“** (jako „Pole se
  zmenší“; do 11. 12. 2026 „Cesta se přeruší“ – od objížďky 5. 12. to neplatilo, návrh Clauda) –
  stavbu nic neblokuje (hráč staví, kdy chce).
- **Táž pravidla:** plochu nové stavby i kusy pod ní počítá prohlížeč stejnými funkcemi jádra jako
  server (mřížka chodců na mřížce krajiny, vzorkování osy po 1 m) – náhled a skutečnost se shodnou.
  Počítá se plocha nové stavby samotné: živé cesty plochou stávajících staveb nevedou (pravidlo je
  už opustilo).
- Opevnění a kostel zatím zásah neukazují (návrh Clauda – další krok).

## Křižovatky (pravidlo 9)

> **Napojení blízko křižovatky (Martin 3. 11. 2026):** na otázku, zda nové napojení cesty blíž než
> rozestup křižovatek (≈ 12 m, Vlkov: 9,8 m od křižovatky 1131) přitáhnout přímo do stávající
> křižovatky (víc ramen, kříž až pět): „ano“ – pět ramen smí jedna křižovatka, šest a víc se dál
> dělí (podrobnosti návrh Clauda při implementaci – [Napojení blízko
> křižovatky](#napojení-blízko-křižovatky-3-11-2026) níž).

Návrh Clauda:

- **Kdy:** v uzlu, kde končí **3 až 5 cest** (5 – Martin 3. 11. 2026) – i zarůstající, po které už nikdo nechodí
  (opuštěná se nepočítá; pahýly úklid odstraní dřív). ~~Každou vede trasa aspoň v udržovacím prahu
  jejího druhu.~~ (návrh Clauda 1. 11. 2026 – [Křižovatka i se zarůstající
  cestou](#křižovatka-i-se-zarůstající-cestou-vlkov-1-11-2026)). Dvě cesty křižovatku nemají (spojí se). ~~Pět a víc
  se nečeká; kdyby se sešly, uzel se rozdělí~~ **Šest a víc** (Martin 3. 11. 2026) se nečeká; kdyby
  se sešly, uzel se rozdělí na **dvě křižovatky 10 m od sebe** (u širších cest
  dál – Rozestup níž) spojené krátkou cestou – ramena se rozdělí na dvě skupiny sousedních podle
  úhlu, každá skupina 3–4 ramena plus spojka (6 cest = dva kříže, 7 = kříž a hvězda).
- **Tvar:** **kříž** – 4 ramena po 90°; **Y** – 3 ramena: kmen a dvě větve souměrně kolem směru
  proti kmeni, každá větev o β = 30–60° (po 5°) od té osy (β = 60° je souměrné trojcestí po 120°,
  β = 30° klasické Y); **hvězda** – 5 ramen: kříž a páté rameno v ose jedné jeho mezery, 45° od
  obou sousedů (návrh Clauda 3. 11. 2026 – [Napojení blízko
  křižovatky](#napojení-blízko-křižovatky-3-11-2026)).
- **Natočení:** po 5°, aby součet čtverců odchylek ramen od směrů přicházejících cest byl nejmenší
  (směr cesty = od středu k bodu osy 12 m daleko; přiřazení ramen cestám – všechna pořadí, nejvýš
  24, u hvězdy 120); při shodě menší úhel a menší β. Zemská stezka se neohýbá – je-li v uzlu, natočení se k ní
  přizpůsobí (její rameno přesně v jejím směru).
- **Vchody:** na konci ramene, **1,5 × šířka nejširší přicházející cesty** od středu (vyšlapaná
  1,9 m → 2,85 m, upravená 3 m → 4,5 m, vozová 3,5 m → 5,25 m). **Cesta vede přesně do vchodu:**
  posledních nejvýš **12 m** osy se nahradí obloukem od bodu 12 m daleko do vchodu s tečnou ve
  směru ramene (kubická Bézierova křivka – tečna ve směru osy na začátku oblouku i ve směru ramene
  ve vchodu, aby oblouk navazoval na obou koncích; body po 1 m, na cm; návrh Clauda 24. 10. 2026,
  Úloha 9a – kvadratická křivka by navazovala jen ve vchodu). Osa se tím u křižovatky změní – nahrazuje
  to dřívější „osa se nikdy nehýbe“ jen v tomto okolí. Kmeny hatě, místa na stromy a jabloně
  v ohnutém kusu zůstanou, kde jsou (do 2,2 m od nové osy místo zmizí). **Oblouk nevede
  neprůchodnou plochou víc než neohnutá osa** (stavba, plot, obilná jáma, zemní práce – nejdelší
  souvislý kus osy po 1 m; návrh Clauda 24. 10. 2026): jinak konec zůstane neohnutý a vede rovně do
  středu. Krátká cesta mezi dvěma křižovatkami kolem obilné jámy ve Vlkově se dřív oběma oblouky
  narovnala přes jámu, měsíční kontrola ji opustila a z vyšlapanosti vznikla znovu – každý měsíc.
- **Znamení:** při vzniku křižovatky se jednou vylosuje (seed vsi a místo uzlu zaokrouhlené na metry) **strom 40 %,
  vztyčený kámen 30 %, dřevěný kůl 30 %**. Stojí v nejširší mezeře mezi rameny, 1,5 m za
  vzdáleností vchodů od středu, natočení a podoba (druh stromu – dub, jilm, topol jako u cest;
  model kamene a kůlu ze 2 podob – zjednodušení po recenzi) z téhož losu. Zůstane, dokud křižovatka stojí – i když se změní
  tvar (kříž ↔ Y) nebo natočení; posune se jen do nejširší mezery. Strom roste jako strom u cesty
  (keř → mladý strom → plný za 40 let) a je to strom u cesty se vším (překážka stavby, kláda);
  zanikne-li křižovatka, strom stojí dál jako strom u cesty, kámen a kůl zmizí; vznikne-li v témže uzlu křižovatka znovu, dostane totéž znamení (los je podle místa) a stojící strom převezme, druhé znamení nevznikne. Kámen je pro
  stavbu překážka jako balvan, kůl jako keř.
- Návrh Clauda (24. 10. 2026, Úloha 9a – čisté funkce v `junctions.ts`):
  - **ve scéně (Úloha 12):** obrys křižovatky tvoří pásy ramen v šířce nejširší cesty a vnitřní
    rohy mezi rameny (kříž jako plus, Y jako tři pásy) – žádný kruh; plácek má povrch a měkké
    okraje navazujících cest, vnitřní rohy jsou oblouk a ramena plynule přecházejí do pásů, koleje
    vozové cesty vedou přes plácek, jen kudy vozová cesta vede skrz (Martin 24. 10. 2026: „ty
    ostrý křižovatky už jsou upravený?“, „Předtím ty křižovatky byly tedy lepší“ – žádný šedý
    štěrkový plácek; provedení návrh Clauda); kámen a kůl mají po dvou
    podobách modelu (rozmanitost dá natočení z losu); panel kříže se jmenuje Křižovatka, panel Y
    Rozcestí (jen v popisku portrétu), jinak jen ikony a čísla;
  - **tvar T** (rovná cesta a kolmá odbočka) vyjde podle nejmenšího součtu čtverců jako pootočené
    Y s β = 45° – odchylky 15°, 15° a 30° (1 350 °²); souměrné trojcestí s kmenem v odbočce by dalo
    30°, 0° a 30° (1 800 °²);
  - **pevná cesta** určí natočení přesně (mimo krok 5°); je-li pevných víc, vyhraje ta, se kterou
    jsou odchylky ostatních nejmenší, a další pevná navazuje rovným kusem (Úloha 9b);
  - **druhá pevná cesta** v uzlu (např. vozová cesta a zemská stezka) nemá rovný kus do vchodu:
    končí ve středu a přiřadí se k ramenu s nejmenší odchylkou (odchylka od původního návrhu, cesta
    pak nemusí vést přesně do vchodu; případ je vzácný);
  - **pět a víc cest:** spojka (`Road.link`) se drží jako živá, nezarůstá a neohýbá se; skupiny sousedních ramen jsou polovina a zbytek (u pěti 2 + 3) s co
    největšími mezerami na hranicích skupin; středy se posunou o 5 m ke svým ramenům;
  - **znamení:** los ze seedu vsi a štítku `junction-landmark:<x,z>` (uzel na metry) – druh, podoba (1–2), natočení
    po celých stupních a druh stromu podle podílů stromů u cest; při shodě dvou nejširších mezer
    rozhodne první od nejmenšího úhlu.
- Návrh Clauda (24. 10. 2026, Úloha 9b – zapojení do sítě):
  - **osa vede přesně do vchodu a odtud rovně po rameni do středu** – úseky křižovatky dál končí
    v jednom bodě (uzel sítě), takže úklid (spojení, pahýly, copánky, díry) se nemění; scéna
    kreslí rameno od vchodu dovnitř jako pás křižovatky. Oblouk (body po 1 m) se uloží
    zjednodušený jako ostatní osy cest (odchylka do 0,25 m) – každý bod osy zdražuje chůzi i vozy
    (Vlkov: s body po 1 m dopočet o 12 % pomalejší);
  - **rameno** = každá neopuštěná cesta, která v uzlu končí, i zarůstající (~~živá cesta = provoz
    kusu u křižovatky aspoň udržovací práh druhu~~ – návrh Clauda 1. 11. 2026); opuštěná ne.
    Ramena se posuzují každý měsíc;
  - **neohýbá se** vozová cesta, zemská stezka, cesta ve vylepšení a úsek kratší než 12 m (spojka
    do branky – ohnul by se celý); jejich rameno leží přesně v jejich směru, druhá pevná cesta
    navazuje, jak je (rovný kus do vchodu zatím ne);
  - po přepočtu tvaru zůstane **strom znamení, kde roste** (strom se nestěhuje), kámen a kůl se
    posunou do nejširší mezery; místo se stromem do 2,2 m od nové osy zůstane;
  - plocha pod křižovatkou, kde se neorá: pásy ramen a spojnice sousedních ramen ve vzdálenosti
    šířky nejširší cesty od středu (místo kruhu 1,3 × šířka);
  - uzel s 5+ živými cestami (nečeká se; Vlkov žádný) se při měsíčním úklidu rozdělí na dvě křižovatky se spojkou (i opakovaně, 8+ cest).
- **Rozestup** (Martin 24. 10. 2026 na dotaz, jestli se pustit do křižovatek blízko sebe – Vlkov měl
  dvě dvojice jen ≈ 6 m od sebe a jejich plácky se překrývaly: „jo, pusť se do toho“; pravidlo návrh
  Clauda): dvě křižovatky **nesmějí stát tak blízko, aby se jejich plácky překrývaly**. Nejmenší
  rozestup středů = dosah plácku jedné + dosah druhé + **1 m** rezervy (kus cesty mezi nimi); dosah
  je kružnice opsaná obrysu – vchod (1,5 × šířka) a půl šířky nejširší cesty v ramenech:
  vyšlapaná ≈ 3 m, upravená ≈ 4,7 m, vozová ≈ 5,5 m, takže dvě vyšlapané ≈ 7 m, dvě vozové
  ≈ 12,1 m. Při měsíčním úklidu (před tvarem křižovatek; nejbližší dvojice napřed):
  - **vejdou-li se do jedné** – spojuje je jediný úsek a bez něj do nich vedou nejvýš ~~4~~ **5** živých
    cest (dvě Y, nebo kříž a Y – Martin 3. 11. 2026) –, **sloučí se** do jedné křižovatky (kříž,
    hvězda) uprostřed mezi nimi, krátký spojovací
    úsek zmizí; zůstane starší křižovatka i se znamením (kámen a kůl se posunou, strom druhé stojí
    dál jako strom u cesty);
  - **je-li jedna z nich napojením** na spojku (i když je spojka pevná nebo vozová a pevné rameno
    mají obě), napojená cesta se **přitáhne do druhé** ([Napojení blízko
    křižovatky](#napojení-blízko-křižovatky-3-11-2026));
  - **jinak** (6 a víc cest, spojka je zemská stezka nebo cesta ve vylepšení – ta se neruší, nebo je
    spojuje víc úseků) se **odsunou od sebe** po spojnici středů na nejmenší rozestup, každá o půl;
  - uzel s **pevným ramenem** (zemská stezka, cesta ve vylepšení, vozová cesta – její osa leží na
    zemních pracích) se nehýbe jako kotva: sloučí se do něj, nebo se odsune jen druhá; spojka, která
    je sama pevná (nebo vozová), se neslučuje a nemaže. **Přijatá výjimka:** mají-li pevné rameno
    (nebo kotvu) oba uzly, zůstanou, kde jsou, i když se plácky překrývají; ve scéně se plácky
    o úsek mezi nimi dělí v půli překryvu a koleje vozové cesty vedou po celé jeho délce
    (oprava z 2. 11. 2026 – Martin ve Vlkově: „Tento úsek (road 1387 – od junction 1131 do
    junction 1619) je veden jako vozová cesta, ale nevypadá tak“; provedení návrh Clauda,
    `docs/code/scene.md`);
  - nový střed musí být **průchodný** (ne v domě, plotu ani zemních pracích) a žádný úsek se posunem
    nezkrátí pod 15 m (už kratší vůbec); jinak se uzel nehýbe a posun převezme druhý, případně
    zůstanou obě (stejná výjimka). Pole a voda se nekontrolují. Odsunem se může jiná dvojice dostat
    pod rozestup – srovná se v témže průchodu (nejbližší dvojice napřed), co se nevejde, v dalším
    měsíci; stav kusů a místa stromů u posunuté cesty se nepřepočítávají (posun je pár metrů na
    konci úseku, strom stojí dál jako strom u cesty);
  - uzel **u vchodu** (do 3 m) se nehýbe – sloučí se do něj, nebo se odsune jen druhá (vchod by
    přišel o cestu);
  - rozestup roste se šířkou cest – vylepší-li se cesty, dvojice se srovná v dalším měsíci; starší
    vsi se srovnají v prvním měsíci, pokud nemají v obou uzlech pevné rameno (Vlkov: všechny tři
    dvojice pod rozestupem – Y a Y 6,7 m, dva kříže 6 m, kříž a Y 11,7 m – mají v obou uzlech
    vozovou cestu, takže zůstávají jako přijatá výjimka; ~~Vlkov 2. 11. 2026: 1131 a 1619 9,8 m –
    přijatá výjimka~~ – od 3. 11. 2026 se napojení přitáhne: [Napojení blízko
    křižovatky](#napojení-blízko-křižovatky-3-11-2026)).
- **Změna:** přibude-li nebo ubude-li rameno, tvar a natočení se spočítají znovu, znamení zůstane;
  klesnou-li ramena na 2 (cesta zarostla a zmizela, nebo je opuštěná), křižovatka zanikne a cesty
  se spojí.

### Napojení blízko křižovatky (3. 11. 2026)

Martin 3. 11. 2026 na otázku, zda nové napojení cesty blíž než rozestup křižovatek (Vlkov: upravená
cesta 1618 se napojila na vozovou 1387 9,8 m od kříže 1131 a vznikla druhá křižovatka 1619) přitáhnout
přímo do stávající křižovatky: „ano“ – pět ramen smí jedna křižovatka, šest a víc se dál dělí.
Provedení návrh Clauda:

- **Při napojení:** kde by se konec nové cesty napojil na pevnou cestu (vznik z vyšlapanosti
  do 10 m od cesty, zacelení díry do `JOIN_GAP_M`) a ta by se v tom bodě rozdělila (rozcestí), a bod
  leží **blíž než rozestup křižovatek** od konce té cesty, ve kterém už končí 3–4 cesty (křižovatka
  – rozestup jako u dvou křižovatek: ramena křižovatky a nové napojení, Vlkov vozové ≈ 12,1 m),
  **konec nové cesty se napojí přímo do středu té křižovatky a napojovaná cesta se nerozdělí**.
  Nová cesta pak vede od svého konce rovně do středu; při nejbližším měsíčním úklidu se tvar
  křižovatky spočítá znovu (přibylo rameno – Y → kříž, kříž → hvězda) a konec se ohne do vchodu
  nového ramene jako každý jiný (posledních 12 m obloukem). Křižovatka s pěti rameny už nepřitahuje
  – napojí se jako dřív (rozcestí) a dvojice se řeší podle Rozestupu (odsunutí, šest cest se
  nevejde do jedné). Do uzlu, ze kterého napojovaná cesta sama vychází, se nepřitahuje (okruh).
- **Tvar pěti ramen – hvězda:** kříž (4 ramena po 90°) a páté rameno v ose jedné mezery, 45° od
  obou sousedů. Natočení a přiřazení cest ramenům jako u kříže a Y – po 5°, nejmenší součet čtverců
  odchylek přes všech 120 pořadí, pevná cesta (vozová, zemská stezka) určí natočení přesně; tím
  zůstane rovná vozová cesta skrz kříž rovná (pravidelná hvězda po 72° by ohnula všechna ramena
  a dvě protilehlá vozová ramena by neměla). Vchody jako u ostatních – 1,5 × šířka nejširší cesty;
  plácek jsou pásy pěti ramen a v každé mezeře oblouk tečný k okrajům sousedních pásů (v mezeře 45°
  tečné body leží ve vchodech, takže plácek nevyčnívá za kružnici dosahu a rozestup platí beze
  změny). Koleje vozové cesty vedou přes plácek jen mezi rameny, kudy vozová cesta vede skrz
  (protilehlá – víc než 120°), do pátého ramene ne. Znamení v nejširší mezeře jako u ostatních.
  Název v popisku je Křižovatka a portrét je kříž (hvězda je kříž s pátým ramenem).
- **Staré dvojice (Vlkov 1131 + 1619):** při měsíčním úklidu (krok Rozestup, po sloučení a před
  odsunutím) se **napojení přitáhne**: uzel se 3 rameny, z nichž dvě jsou kusy jedné cesty (spojka
  k druhé křižovatce a její pokračování – stejný druh, při víc možnostech nejrovnější pokračování),
  třetí je napojená cesta. Ta se přitáhne do druhé křižovatky (napřed do starší, menší id), má-li ta
  nejvýš 4 ramena: osa bez posledních 12 m (oblouk do vchodu napojení) a odtud rovně do středu
  křižovatky, pak se ohne do vchodu nového ramene. Kusy jedné cesty se spojí zpátky do jednoho
  úseku (jako „falešné rozcestí“), druhá křižovatka zanikne (strom znamení stojí dál jako strom
  u cesty, kámen a kůl zmizí), starší si nechá id, znamení i den vzniku. Platí i tam, kde mají obě
  pevné rameno (přijatá výjimka Rozestupu se na napojení nevztahuje) – vozová cesta se nehýbe,
  hýbe se jen napojená. **Nepřitáhne se** cesta, která se u křižovatky neohýbá (vozová, zemská
  stezka, ve vylepšení, kratší než 12 m), napojení u vchodu (do 3 m – vchod by přišel o cestu)
  a cesta, jejíž nová osa by vedla neprůchodnou plochou nebo přes stavbu či plot víc než dosavadní
  – ta dvojice zůstane jako dřív. Místa na stromy daleko od nové osy zmizí (místo se stromem
  zůstane); stav kusů se nepřepočítává (jako při odsunutí). Jednou a idempotentně: po přitažení
  dvojice není, další měsíc nic; dopočet po kouscích dá totéž co vcelku.
- **Vlkov (kopie stavu 3. 11. 2026, den 129225 → měsíční úklid):** z 1131 (kříž) + 1619 (Y) je
  hvězda 1131 (ramena 1618, 1385, 1476, 1386, 1387), vozová 1387 a 1617 jsou zase jeden úsek 1387,
  1619 zanikla. Stejně dopadla druhá taková dvojice – kříž 1132 a Y 1497 7,9 m od sebe (napojení
  1396 na vozovou 1494/1495) → hvězda 1132. Konců „(!)“ (napojení bez křižovatky) žádný; dva
  starší konce nikam (1312, 1350) jinde ve vsi zůstávají, jak byly. Další měsíc beze změny.
- **Data:** `VillageRoads.junctions` – id, střed, tvar, natočení, β, ramena (id úseku ve vchodu),
  znamení, den vzniku. Úsek ví, že končí ve vchodu (konec osy = vchod).
- **Co hráč vidí:** udusaná hlína ve tvaru kříže nebo Y – pásy ramen v šířce přicházejících cest,
  střed vyplněný mnohoúhelníkem mezi nimi, okraje nepravidelné jako u cesty; **žádný kruh**.
  Kliknutím (do 3 m od středu) se vybere – panel: ikona tvaru (kříž, Y), cesty v ramenech (druhy),
  znamení. Akce žádné (hráč cesty jen vylepšuje). Pod křižovatkou se neorá (dřív kruh – [roads.md
  – Cesta přes pole](roads.md#cesta-přes-pole)).
- **Pěšiny dne** rozcestí-plácky nemají (dřív jemný kruh `ribbonJunctions`) – čáry tras se jen
  potkají.

### Křižovatka i se zarůstající cestou (Vlkov, 1. 11. 2026)

Martin 1. 11. 2026 (Vlkov): vozové cesty 1394, 1275 a 1264 „se spolu střetávají, ale přesto mezi
nimi není křižovatka“ – v panelu cesty končily „(!)“ na jiné cestě bez křižovatky, proti pravidlu 11
(„Žádná cesta nemůže existovat jen tak sama v prostoru, vždycky musí spojovat dvě místa – kombinaci
budov a křižovatek.“).

- **Příčina:** všechny tři končily v jednom bodě (203,34; −232,44), ale po 1275 už nikdo nejezdil –
  provoz na jejím jediném kusu 0 (udržovací práh vozové 0,25 cesty za den), stav kusu 45 % a klesá.
  Ramena se počítala jen ze **živých** cest, takže v uzlu byla 2 → křižovatka zanikla. Spojit se ale
  zbylé dvě nemohly – v uzlu pořád ležela třetí (spojování úseků bere každý neopuštěný úsek). Stav
  „tři cesty v bodě bez křižovatky“ tak trval, dokud 1275 nezaroste (≈ 13 herních let). Ve
  Vlkově takových uzlů bylo pět (vždy dvě živé a jedna zarůstající cesta, 12 konců „(!)“).
- **Pravidlo (návrh Clauda):** ramenem křižovatky je **každá neopuštěná cesta**, která v uzlu končí
  – i zarůstající, po které už nikdo nechodí: dokud tam leží, je to cesta, která se s ostatními
  potkává. Zanikne až se zarůstáním (kusy na nule) – pak má uzel 2 cesty, křižovatka zanikne a cesty
  se spojí. Opuštěná (pod stavbou, objížďka) ramenem není, ale ani nebrání spojení. Uzel tak má vždy
  buď 2 cesty (spojí se), nebo 3–4 (křižovatka), nebo 5+ (rozdělí se) – „cesta na cestě bez
  křižovatky“ nevzniká. Mrtvá cesta nezmizí hned – zarůstá podle druhu jako každá jiná (Zarůstání).
- **Starší vsi** se srovnají v nejbližším měsíčním úklidu (křižovatky se počítají každý měsíc
  i bez úklidu) – převod netřeba. Vlkov (stav z 1. 11. 2026, dopočet měsíce): 5 nových křižovatek
  Y v těch pěti uzlech, žádná se neposunula ani nezanikla, konců „(!)“ 12 → 0; za rok beze změny.

### Ohyb ramene ne přes stavbu (26. 10. 2026)

Audit Vlkova po odstupu od plotů: rameno nové křižovatky (úsek 1060) vedlo 4,5 m krajem polozemnice 2137. Ohyb konce do vchodu ramene hlídal jen mřížku chodců po buňkách – buňka na kraji domu se středem
mimo dům je průchodná, osa jí vedla domem.

Pravidlo (návrh Clauda – nejjednodušší správné): ohnutý konec osy nesmí mít ve stavbě nebo u plotu
**větší podíl délky** (vzorky po 1 m) než neohnutá osa – podíl, ne počet vzorků, aby delší oblouk
neprohrál jen tím, že je delší (recenze 26. 10. 2026); vede-li neohnutá osa mimo stavbu, oblouk do
ní nesmí vůbec. Jinak se konec **neohne** (osa zůstane, rameno
křižovatky vede rovně do středu jako dosud). Stavba se měří přesně – obdélník obydlí i se šíjí
(s pozemkem celý pozemek), staveniště, milíř, modla, humno… jako v mřížce chodců – a plot hřbitova,
ohrady a pozemku pruhem **1 m** (`FENCE_CLEARANCE.axisM`, [Odstup od plotu](#odstup-od-plotu-26-10-2026)).
Hledat jiný oblouk se nevyplatí: konec bez ohybu je dnešní stav cesty, takže horší být nemůže, a měsíční
kontrola ho neopouští. Vlkov po přestavbě: přes dům 2137 nevede nic.

## Vchody

Martin (19. 10. 2026): „A ještě, každá budova by měla mít nějaký vchod, od kterého cesta povede.“
Martin (22. 10. 2026, pravidlo 10): „ke každé stavbě, kam se chodí, vede cesta až k jejímu vchodu,
i když se tam chodí málo, třeba k hřbitovu jen na pohřby.“ Podrobnosti návrh Clauda.

- **Vchod** počítá jedna funkce jádra (`paths/entrances.ts`) pro trasy i scénu (branka) – beze
  změny: obydlí bránou (`gateOf`, brána v cizím pozemku → nejbližší volné místo do 7,5 m –
  `gateAround`; nové obydlí brankou do cizího pozemku nesmí), hřbitov brankou v plotu nejblíž
  k nejbližšímu obydlí (`cemeteryEntrance`), ohrada brankou k nejbližšímu obydlí (`penEntrance`),
  modla předkem, svatyně přes hrot okvětí (`sacredEntrance`), dílny a humno vchodem. Sad, pole
  a louky vchod nemají – trasa vede k nejbližšímu okraji.
- **Cesta k vchodu** vznikne od 5. 12. 2026 při stavbě – první den práce na staveništi odbočkou
  z nejbližší cesty sítě ([building-paths.md](building-paths.md) – Pravidlo 1); drží ji stavba, dokud stojí.
  Vchod mají i kostel, molo, lom a most (building-paths.md – Kostel, molo, lom a most). Dřívější
  cesta k vchodu z měsíční kontroly, roky chůze v kronice, cesta do branky a hřbitov podle
  provozu – [historie](history/paths-history.md#vchody--cesta-k-vchodu).

## Pochůzky pro vodu

Stav: Martin 19. 10. 2026 – „Ve Vlkově nikde nevidím vyšlapanou cestu k potoku. Ale vesničané tam
přece musí chodit nějak pro vodu a musí jim to zabírat čas.“ Návrh schválil („Ano“), podrobnosti
návrh Clauda. Platí dál, mění se jen vznik cesty.

- **Kam:** od 5. 12. 2026 k **místu pro vodu** – neviditelná stavba, jedna pro ves, u vody, kam
  je od domů po síti a posledním kusem nejblíž; nehýbe se (Martin 5. 12. 2026: „ano, jedno
  místo“ – [building-paths.md](building-paths.md), Otázka 6 plánu a Místo nejblíž vsi). Okno tras sahá vždy
  k vodě (`villagePathBounds` – rozšíří se jen k nejbližšímu vodnímu políčku, ± 45 m, do
  1 000 m). Dřívější „vždy k nejbližší vodě“ v [historii](history/paths-history.md#pochůzky-pro-vodu--kam-cesta-a-co-hráč-vidí).
- **Kolik:** 0,4 cesty (tam a zpět) na člověka domácnosti a den (`WATER_FETCHING` v `rules.ts`).
- **Cesta:** k místu pro vodu vede cesta jako ke stavbě – hned plná vyšlapaná (nic se nestaví);
  text o slévání pochůzek v [historii](history/paths-history.md#pochůzky-pro-vodu--kam-cesta-a-co-hráč-vidí).
- **Čas je práce:** chůze pro vodu nad 100 m se přičte k dennímu minimu domácnosti (cesty × 2 ×
  (chůze k vodě − 100 m) ÷ 1 m/s ÷ 10 h; Howard a Bartram 2003, Bohannon 1997) – beze změny.
  Chůze k vodě (`Dwelling.waterWalkM`) ~~po čarách tras a pevných cestách~~ od 5. 12. 2026 po síti cest a posledním kusem k místu pro vodu.
- **Co hráč vidí:** lidé pro vodu jdou s vahadlem a vědry od dveří po síti cest k místu pro vodu
  (Jedno rozhodnutí); dřívější text v [historii](history/paths-history.md#pochůzky-pro-vodu--kam-cesta-a-co-hráč-vidí).
- **Voda vozem** ([wagons.md](wagons.md) – Co vozy vozí) beze změny; ~~jízdy jdou do vyšlapanosti~~ (vyšlapanost od 5. 12. 2026 není).

## Pěšiny a práce

Od 5. 12. 2026 pěšiny ani vyšlapanost nejsou; po pevné cestě se chodí rychleji podle druhu
([roads.md](roads.md)); text v [historii](history/paths-history.md#pěšiny-a-práce). Platí:

- **Vzdálenost dílu pole pro práci** (i čtverce sadu a vinice, palivo k lesnímu místu, voda
  k místu pro vodu) se měří od nejbližších dveří po síti cest a posledním kusem
  ([building-paths.md – Chůze po síti](building-paths.md#chůze-po-síti), pravidlo 7); díl dál
  za oknem po síti a rovně (building-paths.md – Díl za okrajem okna).
- **Kdy se přepočítá:** hned se změnou otisku mapy (Kdy se trasy počítají a co se ukládá).
- **Uložení:** `walkDistanceM` dílů a čtverců sadu, `forestWalkM` a `waterWalkM` obydlí, `OreSite.walkM`
  – jako dřív. Kalibrace bez krajiny počítá dál vzdušnou čarou a cesty nemá.

## Odhad vzdáleností (31. 10. 2026)

Martin 31. 10. 2026: „**simulace bude počítat jen s odhadem vzdáleností a přesné trasy zůstanou
prohlížeči – udělej to rovnou**“; týž den: „obecně by měla být vizuální stránka oddělena od herní
mechaniky…“ a „Ta věc (dům, ohrada, hřbitov) se prostě postaví a dál se s ní nic neděje, pokud
nespadne“. Model návrh Clauda:

- **Cena práce v simulaci** (chůze k dílům pole a čtvercům sadu, pro vodu, palivo a dřevo stavby,
  cena u kurzoru; jízdy vozu – svoz, voda vozem, uhlí a ruda, osivo; cesta spřežení k orbě
  a přesun mezi bloky) se počítá **odhadem bez hledání tras**: kratší z „rovně“ a „rovně k síti,
  po ní a rovně k cíli“.
- **Rovně = úsečka po povrchu** po půlbuňkách terénu pěšin: louka 1, pole stálou cenou, mokřina,
  les; chodec lesem 1 / 1,35× (cena lesa v síti pěšin), vůz lesem ani zarostlým dílem neprojede.
  **Voda:** úsečka přes potok mimo brod jde **objížďkou přes nejbližší brod** (brod s nejmenším
  součtem vzdáleností od začátku a ke konci úsečky; chodec + 30 m za brodění, vůz brodem
  `fordCost`). ~~Bez brodu v okně se chodec brodí kdekoli jako dřív a vůz nedojede.~~ **Jen brodem** – Martin 14. 11. 2026: „Jen brodem, protože na pole je potřeba dojet s pluhem a vozem.“ Bez brodu na
  mapě chodec ani vůz na druhý břeh nedojde a správce tam pole nezaloží; objížďka hledá nejbližší
  brod na celé mapě, ne jen v okně; nebrodí se ani pěší (návrh Clauda – Martin 14. 11. 2026 schválil).
  Díl, na který se tak nedojde, ves neobdělává a zaroste jako každý příloh; pěšina k cíli za vodou
  vede přes brod (okno sítě k němu sáhne) – návrh Clauda 14. 11. 2026. Most a hať
  dává síť (lávka jen pro pěší).
- **Síť zrychluje dál:** vůz po pevných cestách (rychlost vozu podle druhu, vyježděná, olemování),
  na síť najede v nejbližším bodě každé cesty. **Chodec** od 5. 12. 2026 od dveří po síti cest
  a mimo ni jen poslední kus z mapy posledních kusů ([building-paths.md – Chůze po
  síti](building-paths.md#chůze-po-síti)); díl za okrajem okna po síti k bodu cesty nejbližšímu
  dílu a rovně. Dřívější napojení chodce v nejbližším bodě pěšiny v [historii](history/paths-history.md#odhad-vzdáleností--chodec-po-síti-co-zůstává-a-kudy-chodí-postavy).
- **Opevnění jen branou** (6. 11. 2026 – pravidlo fortifications.md, Martin 6. 11. 2026: obvod
  blokuje chodce kromě bran; oprava podle Martina 6. 11. 2026: „někteří lidi procházejí
  palisádou“): úsečka rovně ani úsek pěšiny či cesty stěnou mimo bránu nejde – jde objížďkou:
  rovně k bráně, branou a kolem rohů stěn k cíli, nejkratší lomenou čarou (návrh Clauda 6. 11. 2026, rohy odsazené o 1 m). Přes
  stěnu se „leze“ s přirážkou 1 000 m jen jako poslední záchrana, kam se bez stěny dojít nedá
  (opevnění bez brány, kout mezi stěnami – návrh Clauda). Osa pěšiny smí u otvoru brány zasáhnout
  do stěny nejvýš 1 m (jde středy buněk brány – návrh Clauda). Platí stejně pro odhad simulace
  i postavy ve scéně.
- **Svah jen pro vůz, levně:** kus úsečky (dvě buňky) se sklonem do poloviny meze (`maxGrade`
  10 %) stojí × (1 + 4 · (sklon / mez)²) jako ve vozové síti; prudší kus stojí nejvýš jako
  serpentiny se sklonem poloviny meze – vůz rovně do srázu nevyjede, ale objede ho. Po pevné cestě
  stejně, vozová cesta má úvozy (bez svahu).
- **Dvoukolák i čtyřkolák** mají v odhadu stejnou cenu (liší se jen zatáčením v přesné trase).
- **Co zůstává:** roční síť vozů 1. 11. (příznak vozová) hledá trasy vozu jednou za rok. Stálé
  trasy chodců a vyšlapanost od 5. 12. 2026 nejsou – dřívější text v [historii](history/paths-history.md#odhad-vzdáleností--chodec-po-síti-co-zůstává-a-kudy-chodí-postavy).
- **Přesné trasy jen pro pohled:** trasu vozu, spřežení a postav počítá pohled na ves (scéna)
  stejnými deterministickými funkcemi jen pro to, co ukazuje – simulace mřížku vozu nestaví.
- **Kudy chodí postavy ve scéně** – od 6. 12. 2026 od dveří po síti cest a posledním kusem
  (Jedno rozhodnutí; building-paths.md – Chůze po síti); krátký pohyb rovně. Dřívější model
  „kratší z rovně a rovně k nejbližšímu bodu pěšiny“ v [historii](history/paths-history.md#odhad-vzdáleností--chodec-po-síti-co-zůstává-a-kudy-chodí-postavy).
- **Tempo ve scéně nejvýš jako po pěšině** (1. 11. 2026 – Martin: „Žena rolníka z tohoto domu:
  dwelling 1321 právě sprintovala po cestě road 1459“; návrh Clauda): po pevné cestě je chůze
  v ceně simulace 1,5–1,7× rychlejší, ve scéně jde postava nejvýš 1,3× přirozenou chůzí (jako po
  plné pěšině – rychlejší krok vypadá jako běh) a délka chůze v rozvrhu se o rozdíl prodlouží;
  odhad doby a nakreslená trasa jsou táž trasa. Když jediná schůdná trasa vede dlouhou oklikou,
  kterou odhad (rovně skrz dům a pozemek) nezná – cíl za domem, dveře u sousedního pozemku –,
  jde postava v čase rozvrhu rovně (neběží). Dřív: obydlí 1321 → humno 2609 rovně 18 m, odhad
  18 m, nakreslená uložená trasa 105 m po cestě 1459 → 5,7× = 8,6 m/s.

## Převod starých vsí (Martin 23. 10. 2026)

Martin: staré cesty se při načtení převedou **jednou a idempotentně** – upravené a vozové
zůstanou, souběžné se sloučí, pahýly zmizí, nepoužívané začnou zarůstat. Postup (návrh Clauda):
převod je rozdělený na samostatné idempotentní kroky v `updateVillage`, každý přichází s úlohou
plánu, která danou část zavádí – stará ves (Vlkov) tak zůstává hratelná po každé úloze:
trasy (`withRoutes`), vyšlapanost (`withWearSeed`, bod 3), stav kusů (`withRoadCondition`, bod 2),
druhy (`withBridgedRoads`, bod 1) a nakonec úklid a smazání starých polí (`withRoadsV2`, body 4–6,
příznak `VillageRoads.v2`).

1. **Druhy:** úsek `causeway` (hať a lávka) → upravená cesta s hotovou hatí a lávkou; upravená
   cesta přes mokřinu nebo brod bez hatě dostane příznak, že hať a lávka chybí – „Upravit cestu“
   pak postaví jen je ([roads.md](roads.md) – Nový systém cest).
2. **Stav kusů** z dosavadní historie: kus s provozem v posledním roce nad udržovacím prahem plný,
   jinak plný × (1 − tiché roky / roky zarůstání druhu) – nepoužívané tak začnou zarůstat, nic
   nezmizí hned.
3. **Vyšlapanost** se založí z loňských úseků nad prahem (`VillageRoads.candidates`): podél nich
   500 (polovina prahu) – rozjeté cesty se neztratí. Ostatní pěšiny začnou od nuly.
   Návrh Clauda (24. 10. 2026): „podél“ = políčka, kterými osa úseku vede, i sousední (± 1 jako
   u tras – trasa o políčko vedle sčítá dál); vyšlapanost platí od dalšího dne dopočtu. Nová ves
   začíná od nuly prvním dnem s trasami.
4. **Úklid sítě** (Síť – kroky 1–4): souběžné se sloučí – starou vyšlapanou nebo upravenou cestu
   vedle vozové pohltí vozová (Vlkov – voda), copánky, díry, spojení, pahýly.
5. **Křižovatky** v uzlech se 3–4 cestami (ramena podle provozu z posledního roku) – kulaté plácky
   zmizí. Cesty k vchodům a další úklid dodělá první měsíční kontrola s trasami.
6. Smažou se nepotřebná pole (`candidates`, `cartCandidates`, `quiet`, `parallelsChecked`,
   `endsChecked`, `cutEnds`). Druhé načtení vrátí týž stav.

## Jednorázová přestavba sítě (24. 10. 2026)

> **Neběží od 5. 12. 2026** – stála na vyšlapanosti a úklidu sítě; převod
> ([building-paths.md](building-paths.md) – Pravidlo 5) nastaví její příznak a cesty nechá.

Martin 24. 10. 2026: „Chápu, že cesty, co jsou teď ve Vlkově, se nějak historicky vyvíjely. Můžeš
však udělat jednorázovou opravu, která všechny cesty předělá správně?“ – na návrh Clauda zvolil
**variantu A**: „vylepšení se přenesou na nové cesty, které vedou zhruba tam, kde staré; vozové
cesty se po nových osách přepočítají i se zemními pracemi a budou rovnou hotové (už jsou
zaplacené); staré úvozy a náspy, které nové osy nepoužijí, zarostou.“

Postup (návrh Clauda) – starší ves při načtení jednou a idempotentně (příznak `roads.rebuilt`,
nová ves ho má od začátku), po převodu na nový systém (Převod starých vsí) a po trasách:

1. **Vyšlapanost** se naseje, jako by se po dnešních trasách chodilo **rok** (`ROAD_REBUILD.seedDays`):
   na políčku (provoz − 1 cesta) × 365 dní, nejvýš strop; kde je vyšlapanost už vyšší, zůstane.
   Trasy za prací nesou jen stálou část jako za běhu (Vyšlapanost a vznik cesty).
2. **Všechny cesty se zahodí** i s křižovatkami – kromě pevných výjimek: cesta ve vylepšení (stavba
   s úseky), úseky rozestavěné zemské stezky, hotové úseky **rozestavěné** vozové cesty (leží na ose
   zemních prací se stavbou) a opuštěný kus pod stavbou (jen dál bledne). Hotová vozová cesta se
   zahodí taky a pro přenos vylepšení je upravenou cestou (bod 8).
3. **Cesty vzniknou znovu** stejnými funkcemi jako za běhu: měsíční kontrola bez ohledu na datum
   a s úklidem vždy – vznik z vyšlapanosti od kotvy ke kotvě, úklid (souběžné, copánky, díry,
   spojení, pahýly), cesty k vchodům, kusy pod stavbami a křižovatky i s rozestupem. Po každém
   průchodu se přepočítají trasy (po nových cestách) a průchod se opakuje, dokud se síť nemění,
   nejvýš **4×** (`ROAD_REBUILD.passes`). Nová cesta, kterou průchod hned opustil (vede pod
   stavbou), zmizí – stará cesta to nebyla.
4. **Přenos vylepšení:** nový úsek, jehož aspoň **60 %** délky leží do **4 m** od osy staré upravené
   cesty nebo stezky, je upravený **i s hatí a lávkou jako hotové** (staré „bez hatě“ se nepřenáší
   – za variantu A je zaplacené); stejně se přenese příznak vyježděná a průsek lesem. Nic se
   nesnižuje.
5. **Zemské stezky:** kus osy hotové stezky, kam nová síť nedosáhla (dál než 4 m – typicky k okraji
   mapy, kudy se skoro nechodí), se vrátí jako úsek téhož stupně napojený na síť. Stezka bez úseků
   se pak znovu najde po síti od dvorce ke kraji mapy – napřed po upravených a vozových cestách,
   jinak i po vyšlapaných, které se na ní upraví (stezka je upravená cesta). Křižovatka je pro
   hledání jeden uzel (ramena končí ve vchodech, ne v jednom bodě). Bez spojení stezka zůstane bez
   úseků jako dřív.
6. **Rozestavěná vylepšení** (cesta i zemní práce s rozestavěnou stavbou) se nemění a dostaví se
   normálně.
7. **Stromy a jabloně u cest** zůstávají: strom patří nejbližšímu novému úseku do své vzdálenosti
   od osy + 4 m, dál stojí bez cesty do smrti (křižovatka ho může převzít za znamení, jako po
   zaniklé křižovatce); jabloň patří nejbližšímu živému úseku. Olemování se přepočítá. Stav kusů
   nových úseků je plný. Kronika se nemění.
8. **Vozové cesty** (Úloha R2, návrh Clauda 24. 10. 2026 podle varianty A), když se síť po bodech 3–7
   ustálí:
   - **Kus staré vozové osy, kam nová síť nedosáhla** (dál než 4 m, souvisle aspoň **60 m** –
     `ROAD_REBUILD.wagonPatchM`, ≈ úsek stavby), se vrátí jako upravený úsek napojený na síť – jako
     u stezek (bod 5). Bez toho by vozová cesta, po které se skoro nechodí, zmizela (Vlkov: 1 km
     k severnímu okraji mapy). Kratší kusy (zbytky ve vsi, které nová síť vede jinudy) se nevrací.
   - **Staré hotové zemní práce přestanou patřit cestě** (`abandonedDay`): terén zůstává (je to
     herní terén – cesty i stavby s ním počítají), svahy zarostou (níž).
   - **Řetěz nové sítě** (úseky mezi rozcestími a konci), jehož aspoň **60 %** délky leží do **4 m**
     od osy staré vozové cesty, se upraví (zaplaceno – „Napřed uprav cestu.“ přestavbu nezastaví)
     a **naplánuje jako vozová cesta stejně jako na serveru** – po ose řetězu, s narovnáním kliček
     a objížďkou či serpentinami, nad terénem i se starými zemními pracemi (kde stará pláň leží,
     nová skoro nic nekope). Plán se **zapíše rovnou hotový**: zemní práce se všemi úseky
     dostavěnými v den přestavby, bez stavby a bez ceny; kácení z plánu je provedené jako po stavbě
     (pařezy, klády na hromadu, lávky u nových brodů bez dřeva – zaplaceno); stará cesta pod
     vozovou zmizí a obejité kusy jsou opuštěné a zarostou jako po stavbě. Nevyjde-li plán (moc
     krátká, okruh, moc prudká…), řetěz zůstane upravený. Pak se síť znovu ustálí (body 3–7 –
     křižovatky, úklid a trasy po vozových cestách).
   - **Rozestup křižovatek:** úsek, jehož aspoň 60 % délky leží u staré vozové osy, má už při
     ustalování sítě (body 3–7) pro rozestup křižovatek šířku vozové cesty (3,5 m → 12,1 m) –
     křižovatka s vozovým ramenem se po přepočtu nehne, takže se odsune předem.
   - **Rozestavěná vozová cesta** (zemní práce se stavbou) se nemění a dostaví se normálně.
   - **Po kusech řetězu** (návrh Clauda 25. 10. 2026 – Vlkov: řetěz u hřbitova ležel u staré
     vozové osy jen 33 %, a tak nebyl vozovou cestou ani jeho kus po ní): řetěz pod 60 %, jehož kus
     leží u staré vozové osy souvisle aspoň 60 m, má vozovou cestu jen na tom kusu (uzly na koncích
     kusu); zbytek zůstane, jak je. Vrácený kus staré osy (stezky i vozové) se napojí na síť do
     12 m jako díra v úklidu (dřív do 5 m).
   - **Svahy staré zemní práce zarostou** celé i s lemem za **5 let** jako opuštěná cesta
     (`SLOPE_LOOK.wildYears`); kde vede nová zemní práce (do dosahu svahů), kreslí svahy jen ta – kus
     staré, který nová osa použila, tak vypadá jako nový, nepoužitý zaroste.

Vlkov (den 114787, měření ve scratchpadu R1): 49 úseků → 46 (živých 36 → 33), křižovatky 12 → 10,
konce mimo kotvu 6 → 0, úsek přes dům 1 → 0, dvojice křižovatek pod rozestupem 2 → 1, upravené
481 m → 510 m, stezka na východ (dřív bez spojení) vede ke kraji mapy; chůze k vodě −0,9 %, k polím
+0,1 %. Přestavba trvá ≈ 4 s jednou za život vsi. Po 12 měsících je živých úseků 34 a křižovatek 12
(dostavěná vozová cesta převzala dva upravené úseky). Otevřené: u obilné jámy mezi dvěma
křižovatkami (≈ 243, −258) vznikne každý měsíc 17 m vyšlapaná cesta přes jámu, kterou kontrola hned
opustí (+12 opuštěných kusů za rok). Příčina (R2): cesta vznikla z vyšlapanosti kolem jámy, ale
oblouky obou konců do křižovatek ji narovnaly přes jámu – oblouk teď neprůchodnou plochou nevede víc
než neohnutá osa (Křižovatky – Vchody).

**Vlkov po R2** (den 114787, měření ve scratchpadu R2): vozové úseky 18 (2 994 m, z toho 358 m
rozestavěné cesty) → 13 (2 860 m); nové hotové zemní práce 11× (2 502 m – 433 m a 663 m po staré
ose, 1 085 m k severnímu okraji vrácený kus), 3 krátké řetězy u starých vozových os zůstaly upravené
(„moc krátká“); 14 starých zemních prací (2 656 m) zarůstá, rozestavěné 4044 a 4046 beze změny.
Dvojice křižovatek pod rozestupem 2 → 0, úsek přes dům 1 → 0, odkazy na zmizelé úseky 0. Vůz od
ohrady k vodě 375 → 378 m (7,8 → 7,9 min), k dílům polí ⌀ 457 → 459 m (9,5 → 9,6 min); chůze
k vodě −5,6 %, k polím +3,6 % (nové svahy vedle starých). Přestavba ≈ 10 s. Po 1 i 12 měsících
42 úseků a 10 křižovatek, opuštěné kusy nepřibývají (u obilné jámy už ne).

**Chyba a přestávky** (návrh Clauda 24. 10. 2026, po recenzi): skončí-li přestavba výjimkou, ves
zůstane se starou sítí, dostane příznak `rebuilt` i `rebuildFailed` a přestavba se už nezkouší –
chyba je pro týž vstup deterministická a jinak by zablokovala každé načtení vsi. Server přestavbu
počítá po krocích (průchody, přepočet vozových cest) a mezi nimi dává přestávky jako dlouhý dopočet
(port `Pause`), takže ≈ 10 s výpočtu neblokuje ostatní požadavky; výsledek na přestávkách nezávisí.
Odmítne-li se akce, se kterou se přestavba načetla, přestavba se neuloží a spočítá se při dalším
načtení znovu; klient po přestavbě drží stará id úseků, takže první akce nad cestou může skončit
„Cesta neexistuje.“ – obojí jen jednou za život vsi.

**Pole pod novou sítí** (měření Vlkova ve scratchpadu po recenzi): přestavba pole ani díly nemění,
půdu pod cestami přepočítá až první dopočítaný den (`roadFieldsDay`). Před přestavbou 1 pole,
3 501 dílů, 77,333 ha (pod cestami 8 650 m²), zaseto 633 dílů, 14,097 ha, 2 455 kg osiva. Den po
přestavbě 3 500 dílů, 77,323 ha (pod cestami 8 584 m²), zaseto **beze změny** – zmizel jen díl 796
v přílohu (zbylo mu 10 m² vedle staré cesty) a dvěma zasetým dílům se posunem staré cesty změnila
plocha o −1,2 a +3,0 m². Bez přestavby den poté 3 501 dílů, 77,333 ha, zaseto stejně. Po měsíci
s přestavbou zaseto 691 dílů, 15,381 ha, 2 679 kg, bez ní 692 dílů, 15,403 ha, 2 683 kg – rozdíl
není půda pod cestami, ale jiný díl vrácený z přílohu (chůze k dílu 3383 se změnila 422 → 475 m).
Nová síť tedy nevede přes zasetý díl, kudy dřív cesta nevedla, a **zasetou půdu nebere** – pojistka
v přestavbě není potřeba. Návrh Clauda pro případ, že by u jiné vsi brala: vyšlapanost se
v přestavbě na políčkách zasetých dílů nesčítá (`seedWear`), cesta tam vznikne až z přirozené
vyšlapanosti za běhu.

## Jednorázová oprava sítě (25. 10. 2026)

> **Neběží od 5. 12. 2026** – stála na vyšlapanosti a úklidu sítě; převod
> ([building-paths.md](building-paths.md) – Pravidlo 5) nastaví její příznak a cesty nechá.

Martin 25. 10. 2026: „Prosím tě, ty cesty pořád zlobí“; „Jeden z největších problémů vidím tady
u hřbitova“; „Žádná cesta nemůže existovat jen tak sama v prostoru, vždycky musí spojovat dvě místa
– kombinaci budov a křižovatek.“ Audit Vlkova (den 115545) našel u hřbitova vozovou cestu
k severnímu okraji mapy, která končila 6,2 m od cesty (přestavba ji vrátila, ale napojovala jen do
5 m a úklid vozové díry vynechával), vyšlapanou cestu podél plotu místo vozové (řetěz u staré
vozové osy jen 33 %) a branku „obslouženou“ cestou, která šla 1,9 m kolem.

Postup (návrh Clauda) – ves po přestavbě sítě při načtení **jednou a idempotentně** (příznak
`roads.repaired`, nová ves ho má od začátku; při chybě ves zůstane jako dřív s příznakem
`repairFailed` jako u přestavby; server dává mezi kroky přestávky):

1. Kusy pod hotovými stavbami jsou opuštěné a zmizí do roka (Provoz po cestě).
2. Úklid se všemi pravidly výš – díry do 12 m i u hotových vozových cest, cesty ohnuté do branek
   (Vchody), křižovatky.
3. **Vozová spojka:** řetěz bez vozové cesty, jehož oba konce navazují na vozovou cestu (konec nebo
   rameno téže křižovatky) a jehož aspoň 60 % délky leží do 4 m od osy hotových zemních prací (i těch,
   které přestavba opustila), se naplánuje jako hotová vozová cesta stejně jako v přestavbě
   (zaplaceno). Vozová cesta tak vede vcelku.
4. Vozová cesta, která ani pak není napojená (volný konec mimo kotvu) a nejezdí ani nechodí se po
   ní, je opuštěná a zaroste. **Ne čerstvá** – do roka od dostavění zemních prací (bez nich od
   vzniku úseku) po ní zatím nikdo jet nemusel – a **nikdy vozová cesta na hotových zemních
   pracích, která je aspoň jedním koncem napojená na síť**: ta se pro nulový provoz neopouští
   a zarůstá pomalu podle druhu (návrh Clauda, `ROAD_LOOSE_WAGON`). Opustit se tak dá jen stará
   vozová cesta bez napojení, nebo na zemních pracích, které přestavba opustila.
5. Trasy se přepočítají a síť se znovu uklidí.

**Vlkov** (den 115545, měření ve scratchpadu `diag-roads-after`): oprava ≈ 2 s; vozová #941 – nová
vozová spojka 72 m po staré vozové ose podél hřbitova (dřív vyšlapaná #906) – #975 k severnímu okraji
jsou jedna vozová cesta (#975 napojená, dřív volný konec); tři další krátké řetězy „moc krátká“.
Audit živé sítě před / po opravě / po 1 / po 12 měsících: konec mimo kotvu 3 / 0 / 2 / 2 (po měsíci
dva konce řezu pod novou stavbou – Stavba přes cestu, bez opravy totéž), pahýl 9 / 9 / 9 / 16, přes
stavbu nebo pole 8 / 9 / 8 / 9, souběh 0, mezera 0, smyčka 3 / 3 / 3 / 6, kličky 9 / 9 / 9 / 9,
provoz 0 4 / 4 / 5 / 4. Opuštěné kusy 15 → 15 / 16 / **5** (pod stavbami zmizely do roka, ostatní
blednou podle druhu – dřív je provoz objížděk držel naplno). Celá síť i s opuštěnými po 12 měsících
s opravou / bez ní: konec mimo kotvu 7 / 17, pahýl 18 / 27, přes stavbu nebo pole 11 / 24, mezera
1 / 9, smyčka 8 / 11, kličky 9 / 12. Stabilita: úseky 24 → 25 → 32, křižovatky 9 → 9 → 12 (bez
opravy 24 → 24 → 31 a 9 → 9 → 13 – ves dál staví). Živé cesty, po kterých trasy jdou, nezarůstají:
úseky s kusem pod udržovacím prahem (provoz po cestě) jsou 6 před a 8 po roce s opravou i bez ní –
vozové k okrajům mapy bez provozu, krátké kusy u křižovatek a západní zbytek #906 (0,58 cesty za den
i podle starého pole). **Zbývá** (návrhy 3–5 auditu): vozová spojka vede po
staré ose a JV roh plotu hřbitova přetíná o 2,5 m (dřív vyšlapaná o 3,5 m – odstup od plotů);
branka je 3,0 m od osy vozové cesty (na jejím okraji – vozová se neohýbá).

## Jednorázová přestavba podle nových pravidel (26. 10. 2026)

> **Neběží od 5. 12. 2026** – stála na vyšlapanosti a úklidu sítě; převod
> ([building-paths.md](building-paths.md) – Pravidlo 5) nastaví její příznak a cesty nechá.

Martin 26. 10. 2026 („určitě“ – oprava zdvojených vozových cest a jednorázová přestavba Vlkova):
postavené cesty nová pravidla nemění – vozové 1051, 936, 1054, 1041 a vyšlapaná 808 vedly přes
ploty a rameno 1060 a úsek 801 domem. Přestavba sítě (výš) proto proběhne **ještě jednou** podle všech
pravidel z 26. 10.: copánek přes křižovatku, vozová bez vlásenky (narovnání i na rovině – Martin 26. 10. 2026: „ano smí“), odstup od plotů (trasy `routes-v5`), zdvojená vozová cesta a ohyb ramene.

Postup (návrh Clauda): stejná přestavba jako 24. 10. – vyšlapanost z dnešních tras, cesty znovu
týmiž funkcemi jako za běhu, vylepšení se přenesou (upravená, vyjetá a průsek tam, kde nový úsek
leží aspoň 60 % délky do 4 m od staré osy), vozové cesty se po nových osách naplánují a jsou hned
hotové, kus staré vozové osy delší než 60 m, kam nová síť nedosáhne, se vrátí. Pak znovu
[Jednorázová oprava sítě](#jednorázová-oprava-sítě-25-10-2026) (vozové spojky, volné vozové konce).

- **Verze přestavby:** `roads.rebuilt` nese verzi (`ROAD_REBUILD.version` = 2). Ves s verzí 1 (nebo
  bez přestavby) se při načtení přestaví jednou a idempotentně, smaže si příznak opravy a oprava
  proběhne hned po ní; nová ves má verzi 2 od začátku. Chyba → ves zůstane jako dřív s verzí 2
  a `rebuildFailed` (příště se nezkouší). Server dává mezi kroky přestávky jako dřív.
- **Vlkov** (stav DB den 117 036 → načtení → dopočet 90 dní, měření ve scratchpadu `diag-roads-r3`):
  přestavba 12,2 s (7 průchodů), oprava 0,25 s; 13 vozových cest naplánováno, 3 krátké řetězy „moc
  krátká“. Živé úseky 28 → 26 (vozové 15 → 12, upravené 9 → 12), křižovatky 9 → 10; po 90 dnech beze
  změny. Audit stav DB / 90 dní bez přestavby / po načtení / po 90 dnech: přes stavbu či pole
  (c) 12 / 8 / 6 / 3, souběh 1 / 0 / 0 / 0, podél plotu (j) 0 / 0 / 0 / 0, smyčky (g) 6 / 4 / 6 / 6,
  pahýly 14 / 14 / 11 / 11, kličky 9 / 8 / 8 / 8, konec mimo kotvu 3 / 0 / 0 / 0, vozová bez provozu
  3 / 3 / 13 / 13 (nové vozové cesty mají provoz až po uzavření roku). Okruhy 936 + 1041 + 1054
  (133 m) a 794 + 921 + 936 + 941 + 1042 (338 m) zmizely; zůstal okruh upravené 1116, vozové 1261
  a 1271 (235 m, nad 150 m – dvě různé cesty). Přes dům 2137 nevede nic.
- **Vozová síť:** 15 úseků / 3 293 m → 12 úseků / 3 227 m (o 66 m kratší – zdvojená vlásenka 1054);
  vůz dojede ke všem 52 cílům (domy, humno, díly polí, ohrady, hřbitov, sad, milíř a oba konce každé
  vozové cesty ze stavu DB) jako před přestavbou, celkem levněji (dvoukolák 9 592 → 9 183, čtyřkolák
  11 271 → 10 870); nejhorší cíl dráž o 9 / 12 m jízdy.
- **Zbývalo:** vozová 1257 u hřbitova vede po ose ohnuté do branky a za plotem v rohu má 3,5 m délky
  (dřív 1051 2,5 m – plán vozové cesty jde po ose řetězu i s ohybem do branky), vozová 1251 u ohrady
  2586 2 m a upravená 1121 u ohrady 1958 1,5 m (dřív vyšlapaná 808 4,5 m); křižovatky J1130–J1356
  5,9 m od sebe (rozestup 12,1 m). Opraveno ve verzi 2 (níž).
- **Rozestup křižovatek i při přestavbě** (návrh Clauda po ověření 26. 10. 2026): úsek, ze kterého
  bude vozová cesta, je pro křižovatku nejen široký, ale i **živý jako vozová** (od 1. 11. 2026
  odpadá – ramenem je každá neopuštěná cesta, [Křižovatka i se zarůstající
  cestou](#křižovatka-i-se-zarůstající-cestou-vlkov-1-11-2026); práh provozu vozové
  – dřív uzel vznikl až po přepočtu vozových, kdy se s vozovými rameny už nehne); úsek **zemské
  stezky** uzel při rozestupu nedrží a spojka po stezce se smí sloučit (stezka se po každém průchodu
  znovu najde); po vrácení kusu staré vozové osy se síť **ustálí znovu ještě před přepočtem
  vozových** – vrácený kus se napojí do nejbližšího uzlu, ve Vlkově na konec 6 m spojky u křižovatky
  J1130. Za běhu hry se nic nemění.
- **Vlkov po opravách** (`diag-roads-r3b`, stav DB → načtení → 90 dní): přestavba 11 průchodů (dřív
  7, ≈ o 40 % déle), 14 vozových cest naplánováno, 1 řetěz „moc krátká“; živé úseky 27, křižovatky 8
  → 7 (rameno bez provozu). Vozová osa blíž než 1 m od plotu (mimo 4 m u konců) 0 – nejbližší vozová
  1,5 m (u hřbitova objede roh přes novou křižovatku, k brance vede 5 m spojka); křižovatky blíž než
  rozestup 1 → 0. Audit po načtení / po 90 dnech: přes stavbu či pole (c) 4 / 1 (zbývá vyšlapaná
  1121 1,15 m od plotu ohrady 1958 – audit měří plot o 1 m blíž), podél plotu (j) 0 / 0, souběh
  0 / 0, smyčky 5 / 5, pahýly 11 / 11, kličky 5 / 5. Vůz dojede ke všem 52 cílům (dvoukolák
  9 047, čtyřkolák 10 693).

## Co se ukládá a co se dopočítá

| Ve stavu vsi (nové)                                      | Dopočítá se (stejně na serveru i v prohlížeči)       |
| -------------------------------------------------------- | ---------------------------------------------------- |
| `routes` – trasy (řetězový kód), cesty za den, účel      | osy tras, tempo, provoz po buňkách, čáry pěšin       |
| `roads.wear` – vyšlapanost po 7,5 m, den posledního sčtu | síla pěšin, horké kusy pro vznik cest                |
| `Road.condition` – stav po kusech ≈ 25 m                 | bledé zarůstající kusy ve scéně                      |
| `Road.abandoned` – opuštěná cesta mimo síť               | cesty hráče (řetězy), kotvy a pahýly                 |
| `roads.junctions` – tvar, natočení, ramena, znamení      | obrys křižovatky, oblouky do vchodů (osa je uložená) |
| `roads.v2` – převod hotový                               | vzdálenosti chůze (uložené jako dřív)                |
| `roads.rebuilt` – jednorázová přestavba sítě hotová      |                                                      |

Od 5. 12. 2026 (building-paths.md): `roads.wear` a seznam tras v `routes` zmizely; ve stavu je
navíc `Road.siteId` a `Road.to` (stavba, ke které cesta vede), `Construction.siteRoadDone`,
`VillageState.places` (místo pro vodu, lesní místo), `Field/Orchard/Vineyard.roadDone` a v `routes`
jen den, otisky, dosah a návštěvy staveb. Mapa posledních kusů a síť chůze se dopočítají.

## Výkon

Návrh Clauda (odhady – ověří poslední úloha plánu):

- **Trasy** se počítají jen při změně rozložení ~~a 1. dne v měsíci se změnou stadií~~ (od 25. 10. 2026 jen se změnou mapy tras – Stálé trasy, pravidlo 5) – stejně jako
  dřív přepočet chůze, stejnou funkcí (`computePathNetwork`). **Roční síť 1. 11. zmizí** (Vlkov
  ≈ 0,4 s za rok).
- **Vyšlapanost** – provozní pole (buňky tras × 9 sousedů) jednou na sadu tras v paměti; interval
  jen přes nenulová políčka (Vlkov 1–3 tisíce), celá čísla. Intervalů je při dopočtu stovky až
  tisíce (dělí je každá změna rozložení), proto mez: **dopočet 40 let Vlkova nejvýš o 1 s déle než
  před novým systémem** – měří `road-report.ts` od první úlohy plánu.
- **Měsíční kontrola** – horké kusy, stav kusů, úklid jen při změně; odhad < 5 ms.
- **Stav vsi** + 15–35 kB (trasy a vyšlapanost); mez návrhu 50 kB pro Vlkov, jinak hrubší kód.
  Do prohlížeče jen při změně klíče, ne s každým dotazem na ves.
- **Scéna** trasy jen dekóduje – žádné A\* v prohlížeči (dřív výpočet sítě ve třech úlohách).

**Ověřeno na Vlkově (24. 10. 2026, Úloha 15):** dopočet 10 let +16 % a 40 let +19,5 s proti stavu
před novým systémem (mez byla +5 % a +1 s), měsíční kontrola Ø 37–48 ms (odhad 5 ms), stav vsi
–42 kB (mez +50 kB splněna). Odchylka od odhadů je otevřená otázka pro Martina (viz závěr plánu
cest v2), ne tichá oprava.

Výsledky po cestách ke stavbám a chůzi po síti (5.–7. 12. 2026): [building-paths.md –
Výkon](building-paths.md#výkon).

## Rozhodnutí

| Rozhodnutí                                                                                               | Kdo          |
| -------------------------------------------------------------------------------------------------------- | ------------ |
| Pravidla 1–11 nového systému cest                                                                        | Martin       |
| Lidé na upravované cestě vidět pracovat; přes ohrady se nechodí, dovnitř brankou                         | Martin       |
| Staré vsi převést jednou a idempotentně, nezahodit                                                       | Martin       |
| Čísla vzniku a zarůstání zvolí Claude sám                                                                | Martin       |
| Trasy ukládá simulace do stavu (řetězový kód), scéna je jen čte                                          | návrh Clauda |
| Zvyk × 1,25 mimo cestu – louka jen při úspoře přes 20 % času                                             | návrh Clauda |
| Ploty ohrad a hřbitova neprůchodné, trasa končí v brance; pohřby jsou trasa                              | návrh Clauda |
| Vyšlapanost ~~7,5 m, ± 1 políčko~~, + provoz − 1 za den, 0–1 500, cesta od 1 000, vůz × 2                | návrh Clauda |
| Vznik jen celé cesty od kotvy ke kotvě, prodloužení do vyšlapanosti 500; měsíční kontrola                | návrh Clauda |
| Kotvy: vchod, křižovatka, kraj mapy a cíl (konec trasy k vodě, dřevu, poli, sadu, louce)                 | návrh Clauda |
| Pahýly zmizí vždy; upravená a vozová zarůstá, jejich zbytky pod 30 m zmizí; opuštěná je mimo síť         | návrh Clauda |
| Křižovatka: Y s β 30–60°, natočení po 5°, vchod 1,5 × šířka, oblouk 12 m, dvě po 10 m                    | návrh Clauda |
| Rozestup křižovatek: dosahy plácků + 1 m; dvě Y se sloučí, jinak se odsunou                              | návrh Clauda |
| Znamení: strom 40 %, kámen 30 %, kůl 30 %; strom roste jako strom u cesty                                | návrh Clauda |
| Cesta k vchodu bez ohledu na vyšlapanost, nezarůstá, dokud se ke stavbě chodí                            | návrh Clauda |
| Převod: causeway → upravená, stav z historie, vyšlapanost z kandidátů, úklid, křižovatky                 | návrh Clauda |
| Převod po krocích s úlohami – stará ves hratelná po každé úloze; trasy při načtení                       | návrh Clauda |
| Provozní pole vyšlapanosti v paměti; dopočet 40 let Vlkova nejvýš + 1 s                                  | návrh Clauda |
| Ploty chodcům touž funkcí jako vozům (`fencedCells`) – ulička 3 m mezi ohradami průchozí                 | návrh Clauda |
| Stavba přes cestu: kus pod ní opuštěný hned, objížďka se vyšlape a napojí                                | návrh Clauda |
| Jízdy vozů do vyšlapanosti ročně z `flushCartTrips`; i přes osetý díl                                    | návrh Clauda |
| Kotvy z konců tras (brána, vchod stavby, cíl, kraj mapy); souběžné cesty sloučí úklid                    | návrh Clauda |
| Panel cesty ukáže oba konce (stavba, křižovatka, kraj mapy), klik je vybere                              | Martin       |
| Konce cesty podle kotev úklidu: křižovatka, kotva, kraj mapy, jiná cesta, jinak nikam                    | návrh Clauda |
| Jednorázová přestavba sítě, varianta A – vylepšení se přenesou                                           | Martin       |
| Přestavba: vyšlapanost za rok, 4 průchody, přenos 60 % do 4 m, kusy stezek se vrátí                      | návrh Clauda |
| Stálé trasy: průměr ceny pole místo stadia, přepočet jen se změnou mapy; i výpočet v paměti              | Martin       |
| Síť pěšin „pole z domu“ – každá domácnost najednou ke všem cílům, po sobě, dvě kola (8. 11. 2026)        | Martin       |
| Stávající vsi bez převodu – nové trasy s příštím přepočtem (8. 11. 2026)                                 | Martin       |
| Přepočet mapy tras 1. dne měsíce po změně, do té doby stará mapa (8. 11. 2026)                           | Martin       |
| Pořadí domácností: návštěva sousedů vytíží obě; pochůzka na pěšinu souseda do +30 % (`GOAL_SLACK`)       | návrh Clauda |
| Pole i stavba do mapy tras od umístění; měsíční kontrola mění mapu jen se změnou sítě cest               | Martin       |
| Cena pole pro vůz 4, čtyřkolák stejně jako dvoukolák; vůz přes pole úrodu nepošlape (herní zjednodušení) | Martin       |
| Pole chůze 0,6, vůz 0,25; remízy podle indexu buňky; vyšlapanost 3,75 m bez sousedů                      | návrh Clauda |
| Trasy k práci dne nad stálými, měsíčně při změně míst; lidé a stáda jen převáží cesty za den             | návrh Clauda |

## Nahrazená pravidla (22. 10. 2026)

- ~~Pěšiny dne počítá scéna i server z dnešní práce; síť si historii nepamatuje, opuštěná pěšina
  hned zmizí~~ – nahrazeno vyšlapaností a uloženými trasami.
- ~~Pevná cesta vznikne z roční sítě 1. 11., kudy se dva roky po sobě chodí aspoň 3× denně
  (do 6 m od loňského úseku)~~ – nahrazeno vyšlapaností (práh 1 000, měsíční kontrola).
- ~~Rozcestí – plácek, kruh, síla nejsilnější pěšiny + 30 % ostatních (Martin 18. 10. 2026:
  rozcestí nejvyšlapanější místo)~~ – nahrazeno křižovatkou (pravidlo 9); i rozcestí pěšin dne.
- ~~Postavy chodí po pěšinách vlastním hledáním ve scéně (`path-router.ts`), kde pěšina nevede
  nebo by byla oklika (1,7× + 12 m), jdou rovně~~ – nahrazeno uloženými trasami.
- ~~Plot ohrady a hřbitova stojí v síti 15× louku~~ – plot je neprůchodný.
- ~~Pevné cesty, které končí jinde u plotu, se nechají být~~ – úklid sítě a cesta k vchodu.

## Zjednodušení a co chybí

- Viditelná pěšina leží jen podél dnešních tras – když se trasa přesune, stará pěšina se nekreslí,
  i když vyšlapanost tam ještě je (dorůstá a do 4 let zmizí, cesta z ní nevznikne).
- Trasy vozů se neukládají (počítají se stejnou funkcí na serveru i v prohlížeči) – kromě jízdy
  pro vodu (`waterCart`). Do vyšlapanosti jdou jízdy vozů jednou ročně, ne den po dni.
- Ke hromadě klád se trasa nepočítá (její místo zná jen scéna).
- Brody jsou jen mělčiny potoka a řeky (landscape.md – Brod na každé mapě s potokem); mosty pro
  vozy nejsou.
- Pěšina sama nic neodstraní (keře a kameny na ní stojí dál – jen se jim vyhne).
