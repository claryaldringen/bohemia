# Opevnění

Stav: **schváleno** (Martin 3. 11. 2026: „ano“), **implementováno**
([plán 2026-11-03](../superpowers/plans/2026-11-03-multiplayer-vassalage-war.md), Úloha 5).
**Obranu a nové druhy od 8. 11. 2026 popisuje [Hradby a obrana](#hradby-a-obrana-8-11-2026)**
(schváleno a implementováno 8. 11. 2026) – násobek obrany v ní zrušen; nahrazené věty níž jsou
přeškrtnuté. Kód: [docs/code/village-fortifications.md](../code/village-fortifications.md)
a [docs/code/war.md](../code/war.md).
Závazný je oddíl [Odpovědi Martina 3. 11. 2026](#odpovědi-martina-3-11-2026) na konci; tělo
z něj vychází. Co níž není výslovně Martinovo, je **návrh Clauda**. Navazuje na [válku](war.md)
(obrana, útočiště, bod zlomu, postoje vsi), [vazalství](vassalage.md) (robota na veřejných
stavbách), [obyvatele](population.md) (práce vsi, chátrání a přestavba), [les](forest.md)
(klády), [cesty](paths.md) a [správce](steward.md).

## Proč

- Martin 2. 11. 2026: „**Typy hrazení bychom asi měli probrat zvlášť, je to dost rozsáhlé
  téma**“ – válka do té doby počítala jen se zástupnou palisádou kolem dvorce.
- Válka slibuje, že **nezávislý hráč může nezávislost uhájit** a že **obrana funguje bez
  obránce** ([válka](war.md) – Cíle). Dnes má ves jen dvě cesty: bránit se u domů (× 1,5), nebo
  utéct do lesa. Opevnění je třetí: ves se schová i se zásobami a dobytkem za plot, palisádu nebo
  val a útočník musí napřed prolomit bránu nebo zeď.
- Robota vazalů – Martin 2. 11. 2026: „**Tohle dostane větší smysl, až se budou stavět velké
  veřejné stavby typu opevnění**“ ([vazalství](vassalage.md) – Lidé a robota).
- Vize hry počítá s hradišti, tvrzemi a hrady ([vize](vision.md)); polský plot, palisáda a val
  jsou první stupeň, na který navážou.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** ves jde opevnit od začátku – polský plot i palisáda jsou k dispozici hned, val
  s příkopem taky (Martin 3. 11. 2026).
- **Cíl:** opevnění je **volba s cenou** – delší obvod stojí víc, sevřená ves se opevní levněji;
  víc bran je pohodlnější, ale slabší (Martin 3. 11. 2026).
- **Cíl:** opevnění **brání samo** – postoje vsi z války platí dál, útočiště a brány fungují,
  i když hráč spí (návrh Clauda podle Cíle války).
- **Cíl:** velká stavba, na kterou ves sama dlouho šetří, se s **robotou vazalů** a dávkami klád
  postaví rychleji (Martin 2. 11. 2026).
- **Ne-cíl (první verze):** bonus za terén (ostrožny, mokřady – Martin 3. 11. 2026), obléhání
  hladem (Martin 3. 11. 2026 – Později), ~~věže, kamenné hradby, zapálení palisády, vodní
  příkop,~~ (nahrazeno 8. 11. 2026 – věž nad branou, hradby s kamennou plentou, oheň a vodní
  příkop jsou v [Hradby a obrana](#hradby-a-obrana-8-11-2026)) opevnění uvnitř opevnění
  (předhradí), hradiště jako stupeň sídla.
- **Anti-cíl:** nedobytné opevnění – každé jde prolomit, jen to trvá (Martin 3. 11. 2026).
- **Anti-cíl:** opevnění, které zavře vlastní ves – brány vzniknou samy, kde obvod protne cestu
  (Martin 3. 11. 2026), a obvod má vždy aspoň jednu (návrh Clauda).
- **Anti-cíl:** opevnění, které spadne skokem – stárne a chátrá postupně, vidět je to ve scéně
  i v panelu (návrh Clauda podle [opuštěných staveb](abandonment.md)).

## Hradby a obrana (8. 11. 2026)

Stav: **schváleno 8. 11. 2026** (Martin: „Schvaluji.“) – odpovědi na otevřené otázky níž.
**Implementováno 8. 11. 2026** – [plán hradeb](../superpowers/plans/2026-11-08-ramparts.md),
Úlohy 1–22 (e2e: nájezd na ves s palisádou s ochozem v `apps/web/e2e/multiplayer-war.spec.ts`).

Oddíl **ruší násobek obrany**, přidává nové druhy a vylepšení po úsecích; starší oddíly níž platí,
kde nejsou přeškrtnuté. Citace jsou z rozhovoru s Martinem 8. 11. 2026; co není jeho, je **návrh
Clauda**. Podklad: [rešerše hradeb](research/2026-11-08-ramparts.md).

Martin 8. 11. 2026: „**To, že vesnice hradbu nepostaví, je spíš věcí správce – prostě usoudí, že
se mu nevyplatí. Násobek obrany je píčovina. Ta mechanika musí fungovat jinak.**“

- **Cíl:** výhodu obránce dělá **hradba jako fyzická překážka** – kudy a jak dlouho ji útočník
  přechází, kdo přes ni koho zasáhne a kolik obránců ji obsadí –, ne číslo, které násobí sílu.
- **Cíl** (Martin 8. 11. 2026): polský plot dává slabou obranu a ekonomicky se nevyplatí; palisáda
  se vyplatí jen velkým vsím těsně pod stropem mapy (≈ 150 lidí, strop ≈ 185–195); vyšší hradby
  klasická ves neutáhne – stavbou, obranou ani údržbou.
- **Ne-cíl:** beran a obléhací stroje, hašení ohně, obléhání hladem (Později).

### Druhy a postup vylepšení

Martin 8. 11. 2026: „**Když postavím val s příkopem, mohu ho vylepšit postupně o 1. polský
plot 2. palisádu 3. palisádu s ochozem 4. roštovou hradbu 5. komorovou hradbu. Polský plot,
palisádu a obě hradby sice mohu postavit samostatně, ale pak bych měl mít možnost doplnit to o val
s příkopem.**“ Mezistupeň je „**palisáda s valem z vnitřní strany tak, aby se vytvořil ochoz, ze
kterého se dá palisáda aktivně bránit**“ a vzniká jen vylepšením palisády (Martin – „A“).

| Stupeň | Hradba             | Jak vzniká                                            | Pás bez valu / s valem | Nejmenší ohyb |
| ------ | ------------------ | ----------------------------------------------------- | ---------------------- | ------------- |
| 1      | polský plot        | nový, i na valu                                       | 1 / 10 m               | 1,25 m        |
| 2      | palisáda           | nová, vylepšením plotu, i na valu                     | 1,5 / 10 m             | 3 m           |
| 3      | palisáda s ochozem | jen vylepšením palisády – násyp zevnitř 4 m           | 5,5 / 12,5 m           | 4 m           |
| 4      | roštová hradba     | nová i vylepšením; rošt z klád, hlína, kamenná plenta | 7 / 14 m               | 8 m           |
| 5      | komorová hradba    | nová i vylepšením; srubové komory, kamenná čelní zeď  | 8 / 15 m               | 10 m          |
| –      | val s příkopem     | samotný, pod kterýkoli stupeň, i dodatečně            | 10 m                   | 8 m           |

Šířky a ohyby nových druhů jsou návrh Clauda podle rešerše (ochoz 1,5 m pod špičkami kůlů,
roštová ≈ 7 m, komorová ≈ 8 m, komory po 5–6 m). Opevnění od začátku vyhradí pás nejširšího
stupně, kam se úsek dostane – hradba 8 m dovnitř a 7 m ven, val 15 m dovnitř (Martin 12. 12. 2026,
[Obvod – Vyhrazený pás](#obvod)).

- **Úsek má dvě vrstvy** (návrh Clauda): hradbu (stupeň 1–5, nebo žádnou) a val s příkopem (je –
  není, suchý – s vodou). Val stačí i sám (Martin 3. 11. 2026) a **doplnit ho jde i pod stojící
  hradbu** – nahrazuje návrh Clauda z 3. 11. „val pod stojící plot nebo palisádu nejde“. Doplněný
  val leží vně hradby, ta stojí a brání dál; vnější okraj pásu se posune ven a nový pás musí
  splnit [Kudy pás smí](#obvod).
- **Pás s valem** = příkop 4 m + vnější svah valu 3 m + hradba na koruně, nejméně 10 m jako
  samotný val (návrh Clauda). Martin 9. 11. 2026: „Pokud se jedná o palisádu nebo polský plot, má
  stát na koruně valu“ – plot i palisáda (i s ochozem) s valem stojí na koruně valu (≈ 2 m nad
  terénem), ne na zemi za valem; obránce stojí o korunu výš a útočník musí napřed vylézt na val,
  pak na hradbu. **Implementováno 9. 11. 2026.** Scéna vsi už hradbu na koruně kreslila (val na
  křivce – koruna 7 m od křivky, val vně – koruna na křivce); na zemi stála jen v bitvě. Návrh
  Clauda: čára hradby na bojišti je koruna valu – u valu na křivce 7 m od křivky (příkop 4 m +
  půl paty valu 3 m; celé opevnění, i díl postavený znovu bez valu), brány se posunou poměrně
  s úsekem; val doplněný vně má korunu na křivce, hradba se nehýbe a val se nasype pod ni a před
  ni (pás 7 m ven, dovnitř šířka hradby, nejméně 3 m – beze změny). Obránce na koruně valu
  dohlédne o 25 m dál, lukem dostřelí o 5 m dál a z ochozu dohodí o 2 m dál (hod 15 → 17 m jako
  vrh z 2 m výšky); útočník leze pásem valu pod hradbou tempem plného valu (¼), po sestupu je
  unavený (obránce chodí po svém valu plným tempem a neunaví se) a žebřík na hradbu na valu je
  o výšku valu delší – výstup o 2 s déle (poměrně s výškou valu); plot na valu se přelézá jako na
  zemi – na val se vyleze chůzí. Pochod (mimo boj) pásem se stojící hradbou neprojde, jen branou.
- **Po úsecích mezi branami** (Martin 8. 11. 2026 – [bourání](demolition.md): „Hráč pak bude
  moci každý z těch úseků zbořit nebo vylepšit.“): vylepšení i doplnění valu se zadává na úsek;
  obvod smí mít po úsecích různé druhy, rozhraní je vždy brána. „Vylepšit vše“ zadá všechny úseky.
- **Vylepšení** jde na kterýkoli vyšší stupeň za cenu cílového a nižší stupeň nic nevrací – jako
  plot → palisáda (Martin 3. 11. 2026); výjimkou je ochoz – přístavba, palisáda zůstane. Starý
  stupeň stojí a brání, dokud nový úsek není hotový (návrh Clauda; skok o víc stupňů – otázka 6).
- **Ochoz jen na stojící palisádu** (Martin 8. 11. 2026: „ne – napřed palisáda, pak vylepšení
  v podobě ochozu“): plot ani mezera rovnou na palisádu s ochozem nejdou; skok o víc stupňů platí
  mezi palisádou, roštovou a komorovou hradbou podle roku.
- **Každý úsek zvlášť** (Martin 8. 11. 2026 – „B“): na jednom opevnění smí běžet víc staveb
  najednou – vylepšit úsek A a současně bourat úsek B nebo stavět val u C; jedna stavba na díl,
  práce vsi se mezi ně rozdělí jako mezi jiné stavby.
- **Úsek sahá přesně po okraj brány** (Martin 8. 11. 2026: „Pořád nechápu, co je za problém.
  Hradba je hradba, brána je brána.“): vylepšení úseku – stejně jako zboření – postaví cílovou
  hradbu na celé zvýrazněné hradbě od okraje jedné brány po okraj druhé, i na kusech dílů s branou;
  kus dílu za branou patří sousednímu úseku a ten smí mít současně vlastní stavbu (zboření, jiné
  vylepšení). Vnitřní díly po ≈ 15 m jsou jen způsob uložení, hráč je nepozná. Platí se jen délka
  hradby úseku, brána se nevylepšuje – má vlastní vylepšení (klešťová brána, věž; Úloha 13).
  Mají-li po vylepšení obě strany brány stejnou hradbu a brána jinou, stojí brána v hradbě kolem
  sebe – převezme její druh (návrh Clauda). Totéž platí pro doplnění valu pod stojící hradbu:
  val sahá po okraj brány, brána ho převezme, až ho mají obě strany. Zbořený úsek (mezera) dostane cílovou hradbu za cenu
  nové – i kus dílu s branou zbořený se sousedním úsekem.
- **Implementováno 8. 11. 2026** (plán hradeb, Úloha 8): doména a akce vylepšení po úsecích;
  tlačítka Vylepšit v panelu úseku a „Vylepšit vše“ v panelu celé hradby – Úloha 17.
- **Kterákoli ves** smí postavit kterýkoli druh – že se běžné vsi hradba nevyplatí, usoudí správce
  (Martin výš); nahrazuje doporučení rešerše „roštová a komorová jen pro hradiště“.
- **Vodní příkop** – Martin: „**Další možnost bude napojení příkopu na vodní zdroj. Pak nelze
  příkopem projít, pokud se nezasype.**“ Návrh Clauda: úsek valu, jehož příkop je do 30 m od
  potoka, řeky nebo tůně, jde napustit strouhou (¼ čd na 1 m); voda se rozlije do souvislých
  úseků příkopu, jejichž dno leží pod hladinou zdroje, ostatní zůstanou suché (deterministicky
  z terénu).
- **Implementováno 8. 11. 2026** (plán hradeb, Úloha 11): doména a use-casy doplnění valu vně
  hradby a napuštění příkopu, stěny, pás a pochod; tlačítka – Úloha 17, scéna – Úloha 18. Návrh
  Clauda k provedení: brána přes vodní příkop má hráz či most – branou se jde bez zasypání,
  zasypat je potřeba jen mimo bránu; voda přijde do všech dílů naráz, až je strouha hotová;
  zrušené doplnění valu vrátí díly bez hotového valu přesně do stavu před zahájením; srovnaný val
  příkop ztratí.
- **Scéna – implementováno 8. 11. 2026** (plán hradeb, Úloha 18). Návrh Clauda: val vně má
  korunu na křivce a hradba na ní stojí na místě, zvednutá o výšku valu (pod širší hradbou se
  koruna rozšíří); hladina 0,5 m pod okrajem příkopu, jen v dílech s vodou a mimo hráz brány;
  od 1. 12. do konce února led (Martin: „Má zamrznout“).

### Kámen

- Martin 8. 11. 2026 – kámen je **nová surovina** („A“; zdroj upřesněn níž – jen lom): „**I roštová hradba měla plentu z nasucho vyskládaných kamenů.**“
- **Spotřeba na 100 m** (návrh Clauda): roštová **100 m³** (plenta nasucho ≈ 2 m vysoká, 0,5 m
  silná), komorová **320 m³** (čelní zeď 4 × 0,8 m – rešerše).
- **Lom** (Martin 8. 11. 2026): „**Kámen z pole je na to nevhodný. Musíme zavést lom.**“ – lom
  vzniká **jen na skalním výchozu** mapy („Na skalním výchozu“) a láme se **na zakázku** („A“):
  kámen se nalámá, když ho potřebuje rozestavěná hradba (lámání 1 čd na m³ a dovoz podle
  vzdálenosti, jako kácení stromů pro stavby). **Kámen je komodita** – „s tím, že kámen může být
  komoditou v obchodě nebo ve vazalském tributu“ (Martin): obchod se sousedy, dávky vazalů
  (makrokomodita) a jídlo/zásoby domény ho mohou přivézt; ves bez skály ho tak získá jinde.
- Podrobnosti (návrh Clauda): lom je stavba na výchozu (≈ 20 čd, bez dřeva); kromě zakázky
  hradby smí hráč zadat „nalámat do zásoby N m³“ (pro obchod a dávky); nalámaný či dovezený kámen
  leží na hromadách kamení u cesty (jako klády); kámen nehnije.
- **Implementováno 8. 11. 2026** (plán hradeb, Úloha 4 přepsaná podle Martina). Návrh Clauda
  k provedení:
  - ~~lom se staví z nabídky staveb jen na skalní výchoz (do 1 m za jeho okrajem)~~ (od 14. 11. 2026
    plocha u skal – Lom jako plocha u skal níž); na jednom výchozu
    jeden lom, ves jich smí mít víc (zakázka hradby láme v nejbližším). Lom chce 20 čd, dřevo ne;
  - **lámání na zakázku** pro hradbu jen z **dostavěného** lomu: 1 čd na m³ × příplatek za
    vzdušnou vzdálenost lomu od středu stavby; kámen na hromadách se bere napřed. Bez lomu a bez
    kamene na hromadách roštová a komorová hradba nejde („Chybí N m³ kamene. Ves nemá lom.“);
  - **nalámat do zásoby** zadá hráč v panelu lomu (po 10 nebo 50 m³, jedna zakázka 1–200 m³):
    1 čd na m³ × příplatek za vzdálenost lomu od dvorce – kámen se sveze na hromadu u cesty
    nejblíž dvorci. Práce jde ze společné práce vsi jako stavba; zrušená zakázka složí, co se už
    nalámalo (podle odvedené práce);
  - **zrušená stavba hradby** vrátí na hromadu kámen, který vzala z hromad, v podílu nehotové
    práce; kámen lámaný na zakázku pro nehotové úseky se ještě nelámal, nic nevrací;
  - hromady kamení u cesty stojí jako klády (`LOG_PILES` – u cesty do 60 m od místa, blízké se
    spojí); ve scéně díly po 3 a 1 m³, ~~lom je vylomená stěna s hromádkami kamení~~ (plocha
    u skal – níž).
- **Nošení kamene a vůz** (Martin 12. 11. 2026: „A“ – nošení počítat poctivě, vůz vozí kámen,
  když ušetří práci; čísla návrh Clauda). Dřív byl dovoz jen příplatek za vzdálenost jako
  u kácení (+1 % za 10 m nad 100 m), takže by se vůz nevyplatil nikdy. Nově:
  - **lámání** 1 čd na m³ (beze změny) a **nošení v nůších**: 30 kg na cestu, kámen 2,5 t/m³ →
    ≈ 83 cest na m³, chůze 1 m/s tam i zpět (`WATER_FETCHING.speedMps`) po vzdušné vzdálenosti,
    naložení a složení 1 minuta na cestu, den 10 hodin. Na m³: u lomu (0 m) ≈ 0,14 čd, 100 m
    ≈ 0,6 čd, 300 m ≈ 1,5 čd (dřív 0–0,2);
  - **vůz s kamenem** (jízda jako v [vozech](wagons.md) – Co vozy vozí, pátá v pořadí): dvoukolák
    se spřežením, který ten den nic jiného neveze, jede s jedním sedlákem z práce vsi z lomu
    k místu stavby; uveze 400 kg (0,16 m³), naložení a složení 15 minut, nejvýš 8 jízd a 10 hodin
    denně, po vozové síti. Uveze jen kámen nalámaný ten den. Jede, když jeho posádka stojí méně
    práce než nošení toho, co uveze. Co uveze, se nenosí;
  - platí pro kámen kostelů, hradeb i zásoby (u zásoby k hromadě u dvorce).
- **Lom jako plocha u skal** (Martin 14. 11. 2026 – schváleno): „Lom vypadá divně.
  Měla by to být prostě jen plocha blízko skal, na které se dá opracovávat kámen a naložit na vůz.
  Vesničané budou chodit k nejbližším vystupujícím skalám, lámat z nich malé bloky a nosit je na
  tuto plochu, kde dojde k jejich finálním upracování a nakládce.“ Návrh Clauda:
  - **lom je rovná plocha** (jako klády – „na rovince“), ne stavba na výchozu; hráč ji postaví na
    rovině **do 50 m od okraje výchozu** – Martin 14. 11. 2026: „Má být v nějakém okruhu od skal –
    tak aby člověk byl schopný odnést třeba 40 kg těžký vylomený blok“ (50 m návrh Clauda).
    Bez výchozu na mapě lom nejde;
  - **lámání** malých bloků jde u nejbližšího výchozu (1 čd na m³ beze změny), bloky se **nosí
    na plochu** po jednom bloku ≈ 40 kg (nošení kamene jako dnes, jen
    40 kg na cestu; chůze tam i zpět po vzdušné vzdálenosti) – čím dál od skal, tím víc práce;
  - **na ploše** kameník kámen přisekává a odtud jede vůz nebo nosiči na staveniště (Nošení
    kamene a vůz) – vzdálenost dovozu se měří od plochy, ne od výchozu;
  - **ve scéně** plocha s hromadami bloků a přisekaného kamene, kameník u kamene, lamači
    s krumpáči u výchozu a nosiči s nůšemi mezi výchozem a plochou;
  - ~~dnešní lomy na výchozu zůstanou, kde jsou, a pracují nově (výchoz pod nimi je nejbližší).~~
    (od 15. 11. 2026 – Martin: „A oprav stávající lom ve Vlkově.“) **Dnešní lomy na výchozu se
    jednou přesunou na plochu u skal** – na rovinu do 50 m od okraje svého výchozu podle pravidel
    nového lomu (návrh Clauda: co nejblíž okraji výchozu na straně ke středu vsi; napřed místo, kde
    je jeho výchoz nejbližší, jinak lom patří k výchozu nejbližšímu nové ploše, např. u skalního
    hřbetu z víc výchozů). Rozpracované zakázky a kámen zůstanou, mění se jen místo plochy.
    Nenajde-li se rovná plocha do 50 m, lom zůstane na výchozu a pracuje jako dosud. Ikona lomu na
    tlačítku je od 15. 11. 2026 plocha u šedé skály s bloky, kvádry, krumpáčem a nůší (Martin:
    „změň ikonku na tlačítku, ta co je tam teď vypadá divně“).
  - **Implementováno 15. 11. 2026** (návrh Clauda k provedení): plocha 8 × 8 m natočená jako
    ostatní stavby, rozdíl výšek pod ní nejvýš 1 m (jako humno), ne ve vodě, ne přes skalní výchoz
    a nepřekrývá jiné stavby ani pole (ostatní stavby zase ji); stromy, keře a kameny na ploše
    zůstanou (jako u klád). Do 50 m od okraje se měří od středu plochy; lom patří k výchozu
    nejbližšímu k ploše (od okraje) a u jednoho výchozu je dál jeden lom. Mapa bez výchozu – tlačítko
    zašedlé s důvodem. Nošení bloků od bodu lámání (okraj výchozu nejblíž ploše) ke středu plochy po
    40 kg: na m³ 4 m ≈ 0,12 čd, 50 m ≈ 0,28 čd navíc k lámání 1 čd; vůz ho nenahradí (vozí jen
    z plochy). Lom, který zůstal na výchozu (převod pro něj rovnou plochu nenašel), bloky nenosí –
    výchoz je pod ním (beze změny ceny), ve scéně lámou u okraje výchozu. NPC rod zakládá plochu
    podle stejných pravidel co nejblíž středu vsi.

### Obrana bez násobku

**Násobek obrany za opevněním se ruší** – Martinovy násobky z 3. 11. 2026 i jejich násobení „zná
místo“ (návrh Clauda) neplatí. Zásah zůstává `10 × síla útočníka` ([válka](war.md) – Boj); dům
× 1,5 se ruší také ([otázka 1](#otevřené-otázky-k-hradbám), Martin „a“). Výhoda obránce vzniká ze
šesti věcí:

1. **Překážka – kudy a jak dlouho.** Útočník projde jen branou, mezerou nebo průlomem, nebo
   hradbu přeleze, prosekne, odkope, podkope či vypálí – podle druhu (časy v [Přechod
   hradby](#přechod-hradby-návrh-clauda)). Kdo leze nebo prolamuje, nebojuje.
   - **Polský plot** – Martin: „**útočník ho může zničit pomocí seker (později mečů) nebo
     jednoduše přelézt. Jde poměrně snadno probodnout z obou stran, čili je to jen fyzická
     bariéra bránící v průchodu.**“
   - **Palisáda** – Martin: „**Palisáda se dá přelézt po žebříku nebo prosekat sekerami. Nejde
     probodnout ani z jedné strany. Pokud palisáda nemá ochoz, je potřeba postavit jeden žebřík
     na palisádu a druhý žebřík z palisády dolů. Palisáda půjde také zničit ohněm nebo odkopat.
     Ničení ohněm si představuju tak, že útočníci nanosí k patě palisády otepi dříví, které
     zapálí. Následně budou přikládat, dokud palisáda nevyhoří.**“
   - **Palisáda s ochozem** – Martin: „**Stejně jako s palisádou bez ochozu, akorát útočník
     nepotřebuje druhý žebřík a obránce může palisádu aktivně bránit.**“
   - **Roštová hradba** – Martin: „**se dá jen přelézt po žebříku nebo podkopat**“ – neprosekne se
     a nevypálí (kamenná plenta).
   - **Komorová hradba** – jako roštová; Martin: „**jde také odkopat, ale bude to trvat 1,5
     násobek času, co by trvalo odkopání roštové hradby**“.
   - **Val s příkopem** – Martin: „**Sestup do valu bude pomalý, výstup z valu bude taky pomalý.
     (…) Pokud hned pod palisádou bude val, nelze k palisádě vršit otepi dřeva a bude potřeba
     val napřed v tom místě zasypat. Odkopávání půjde normálně, to jde i ze dna příkopu.**“
     Vodním příkopem neprojde nikdo, dokud ho v místě nezasype (Martin) – návrh Clauda: ani
     odkopat, podkopat nebo zapálit tam nejde dřív.
2. **Kdo přes hradbu koho zasáhne** (Martin u plotu a palisády, zbytek návrh Clauda):

   | Hradba              | Zblízka přes hradbu               | Ven střílí a hází          | Útočník zespodu |
   | ------------------- | --------------------------------- | -------------------------- | --------------- |
   | polský plot         | oštěp a sekera z obou stran (3 m) | luk z obou stran           | bez krytu       |
   | palisáda bez ochozu | nikdo                             | nikdo – za kůly není vidět | nikoho nevidí   |
   | palisáda s ochozem  | z ochozu na lezce a kameny k patě | luk 20–60 m, hod do 15 m   | kryt předprsní  |
   | roštová, komorová   | z koruny jako z ochozu            | jako z ochozu              | kryt předprsní  |
   | věž nad branou      | shora kameny na muže u vrat       | luk do 80 m, dohled 250 m  | kryt předprsní  |

3. **Aktivní obrana z ochozu** – ochoz je nové chování v boji (Martin – „B“): „**Luk je
   jasný**“ – muži rodu jako ve [válce](war.md) (20–60 m); vesničané házejí kameny a oštěpy do
   ≈ 15 m a shazují žebříky (Martin – „ano“). Návrh Clauda: hod vesničana je poloviční zásah jako
   luk (≈ každé 4 s), na muže u paty hradby (do 3 m) shazuje kameny plným zásahem (≈ každé 2 s);
   kameny a oštěpy na ochozu nedojdou; muž rodu, na kterého je útočník pod 20 m na luk blízko, hází
   jako vesničan (návrh Clauda). Obránce na ochozu kryje předprseň – střela nebo hod
   zespodu na něj padne jen s losem 1 : 3 místo 1 : 1 (otázka 2). Ochoz má palisáda s ochozem,
   koruna roštové a komorové hradby, ramena klešťové brány a věž.
   **Kryt pod palbou a bod zlomu jen v útoku (9. 11. 2026, implementováno).** Martin: „Musíme
   to změnit, jinak by útočník mohl vyhrát pouze tím, že bude dostatečně dlouho postřelovat
   obránce na hradbách.“ a „ano“ k návrhu Clauda: dokud útočník jen střílí, obránci se kryjí
   (slezou z ochozu nebo se skrčí za předprseň) a šíp je zasáhne jen výjimečně; jakmile útočník
   opře žebřík, kope, seká nebo pálí hradbu, obránci se vrátí na to místo a brání ho (střílejí
   a házejí na útočníky); bod zlomu obránců za hradbou (45 %) se počítá jen ze ztrát v útoku –
   u žebříků, v průlomu a uvnitř –, ne z ostřelování přes hradbu. Samotné ostřelování tak
   obránce jen drží v krytu. Návrh Clauda k provedení: kryjí se všichni obránci opevnění mimo
   místo útoku, dokud na něj dopadají šípy, a ještě **30 s** po posledním; v krytu na ochozu
   a koruně nestřílí ani nehází a šíp je zasáhne s losem **1 : 10** proti obránci za předprsní
   (viditelná plocha 0,025 m² místo 0,25 m²). Kdo k místu útoku jde nebo ho brání (posila),
   z krytu vyjde. Do bodu zlomu se nepočítá padlý ani raněný, kterého srazil šíp či hod přes
   hradbu mimo místo útoku; bod zlomu mají obránci za hradbou společný pro celé opevnění (ne po
   skupinách domů). Šest lučištníků (dovednost 60) za půl hodiny ostřelování 12 obránců na
   palisádě s ochozem zasáhne ≈ 12× (bez krytu by to bylo ≈ 10× víc).
   **Bod zlomu a probíjení (9. 11. 2026, implementováno).** Martin: „Obránci se pokusí
   uniknout pryč nějakou bránou, která zrovna není hlídaná nebo se z ní dá nejlépe probít“,
   upřesnění: „Bod zlomu je totální chaos, takže někdo se pokusí nekoordinovaně utéct a někdo se
   vzdá. Probíjení pryč bude muset řídit velitel – to je koordinovaná vojenská akce“ a „Ano, ať
   to rozhodne velitel sám.“ Nahrazuje „jinak se vzdá“ v Postojích vsi:
   - **bod zlomu = chaos, nikdo nevelí** (návrh Clauda podle Martina): zdraví běží každý sám
     k nejbližší bráně a ven do lesa (kdo narazí na útočníky, padne nebo je zajat); ranění
     a odříznutí se vzdají; lidé v útočišti stejně – zdraví dospělí utíkají, děti s matkami,
     staří, ranění a kdo nestihne, se vzdají; útočiště je dobyté, až je útočník uvnitř;
   - **probíjení = rozkaz velitele** před bodem zlomu: skupina se probije pohromadě vybranou
     branou do lesa; přítomný hráč rozkáže sám, jinak rozhodne velitel obrany (muž rodu, jinak
     správce) – návrh Clauda: když ztráty v útoku dosáhnou ≈ 30 % a některá brána je volná nebo
     slabě hlídaná.
   - **Čísla a provedení (návrh Clauda):** při bodu zlomu se brány opevnění otevřou (zůstanou
     otevřené – vejde jimi i útočník); kdo má méně než **50 zdraví**, neuteče a vzdá se, ostatní
     běží nejbližší branou či mezerou do lesa; kdo průchod nemá, je odříznutý a vzdá se (poslední
     muž rodu se nevzdá, brání se dál). V útočišti se vzdají děti do 16 let, matky dětí do 7 let,
     staří od 60 let a ranění či nemocní, zdraví dospělí utečou (útěk lidí v útočišti se zatím
     nesimuluje po krocích – rozhodne se, až útočník vstoupí). Probíjení: brána s nejméně útočníky
     do **30 m**; volná nebo slabě hlídaná = útočníků tam nejvýš **polovina** proti počtu
     probíjejících; skupina se shromáždí do **6 m** od brány (nejvýš **60 s**), pak branou ven
     a do nejbližšího lesa, útočníky do 3 m cestou bije. Velitel obrany rozhodne jednou za boj na
     opevnění; vzdaní a lidé, kteří v dobytém útočišti zůstali, jdou s útočníkem jako vzdaní.
   - **Rozkaz hráče „Probít se“ – zrušen** (Martin 8. 12. 2026: „Ano, tlačítko probít se
     zrušíme“): obránce vede své muže v boji sám jako v 0 A.D. ([skupiny](groups.md), bod 7) – kdo
     chce ven, vybere je a pošle, kam chce. Samostatné probíjení velitele obrany při bodu zlomu
     zůstává. (Dřív od 9. 11. 2026 ikona „Probít se“ pro držitele napadené vsi.)
     Ve scéně se kryjící obránce na ochozu skrčí a vzdaný zůstane stát na místě bez zbraně.
4. **Souboj u žebříku** (Martin – „A“): lezec je znevýhodněný – slabší a neuhne; obránce ho může
   shodit i se žebříkem; nahoru se dostane jen přes sraženého obránce nebo na neobsazeném místě.
   Návrh Clauda: lezec má sílu × 0,5 a každá rána obránce na něj padne; místo rány smí obránce
   žebřík shodit – uspěje s losem 1 : 3 s lezcem, 1 : 1 bez něj; shozený lezec ztratí 20 zdraví
   a žebřík jde znovu opřít. Na žebříku je jeden lezec naráz, žebříky nejméně 1 m od sebe. Totéž
   platí uvnitř palisády bez ochozu: slézající je lezec a obránce zevnitř shodí i vnitřní žebřík.
5. **Únava po valu** (Martin: „**Člověk, který musí překonat val, bude o něco více unavený a bude
   tak mít o kousek menší bojovou hodnotu.**“): návrh Clauda – po přechodu příkopu a valu síla
   × 0,85, vrací se lineárně za 30 s (120 taktů). Sestup do příkopu i výstup na val jde
   čtvrtinovým tempem (jako dosud).
6. **Obsazení** (Martin: „**Ano tak to reálně je**“): obránce brání **≈ 5 m** hradby – 2,5 m na
   každou stranu (návrh Clauda); **neobsazený úsek je jen překážka** – žebříky se opřou a vylezou
   bez boje a prolamující nikdo neruší. Dlouhá hradba s málo muži má díry – proto ji malá ves
   neutáhne.
   - **Rozestavění a přesun** (návrh Clauda): když ves spatří vojsko, muži 16–44 obsadí napřed
     brány (po 2) a věže (muži rodu), zbytek rovnoměrně obvod. Pak jde každý k nejbližšímu
     žebříku nebo místu prolamování, kde je obránců míň než útočníků – za hradbou plným tempem, po
     ochozu polovičním. Přítomný hráč smí obránce přeskupit sám ([válka](war.md) – Obránci).

- **Beze změny:** mezera (rozestavěný úsek, úsek na 0 %, průlom, zbořený díl) je průchod jako
  otevřená brána; ~~brány se zavřou, když je první útočník do 30 m~~ (nahrazeno 12. 12. 2026 –
  bránu zavírá hráč nebo správce, [Kdo zavírá bránu](#kdo-zavírá-bránu-martin-12-12-2026));
  útočník uvnitř obvodu bojuje s obránci jako u domů – hradba mu nepřekáží.
- **Stav úseku** (návrh Clauda): práce i hoření prolomení se násobí stavem – palisáda na 50 % se
  prosekne za polovinu, na 0 % je mezera. Výška valu `v` (0,5–1): tempo přes val ÷ (1 + 3 × v),
  únava × (1 − 0,15 × v) – nahrazuje „násobek podle stavu“.
- ~~**Postoj Vzdát se při přesile**~~ (zrušeno 14. 11. 2026, Hráč ve vsi a mimo ni; za opevněním se skupina podle postoje nevzdává) (návrh Clauda, nahrazuje „1,5 × obránců × násobek“): skupina za
  opevněním se nevzdá, dokud útočník nestojí uvnitř obvodu; pak platí 1,5× jako u domů.
- **NPC velitel** (návrh Clauda, nahrazuje „1,5 × obránci × násobek“): odhadne nejrychlejší
  postup – mezera, žebříky na neobsazeném úseku, brána, oheň, sekání, odkopání, podkop – a napadne,
  je-li jeho síla aspoň 1,5 × síla obránců v dohledu a postup trvá nejvýš 1 herní den práce; jinak
  vezme, co je venku, a odejde. Žebříky si vyrobí u nejbližšího lesa. Návrh Clauda k provedení:
  do postupu počítá i cestu k místu (vybere nejmenší součet cesty a postupu), 1 herní den hlídá jen
  postup od hradby; zavřenou bránu bere jako zavřenou ~~(zavře se, než k ní dojde)~~, otevřenou
  jako otevřenou (12. 12. 2026 – [Kdo zavírá bránu](#kdo-zavírá-bránu-martin-12-12-2026)); místo pro žebřík
  je neobsazené i půl metru na obě strany; k místu vede skupinu kolem hradby (obchází ji po kruhu
  5 m za nejvzdálenějším rohem) a odtud napadá – postup na místě volí muži sami (nejrychlejší).

### Přechod hradby (návrh Clauda)

Nejvýš 4 muži na jedno místo (brána nebo 4 m hradby) jako dosud; herní hodina ≈ 3,6 s. Řádky
z [Prolomení](#prolomení) (3. 11.) zůstávají, nové navazují.

| Postup                              | Hradba                 | Práce (mužohodin)                    | 4 muži  | Skutečně |
| ----------------------------------- | ---------------------- | ------------------------------------ | ------- | -------- |
| prosekat bránu plotu, závora valu   | plot, val              | 0                                    | hned    | hned     |
| prosekat plot                       | plot                   | 2                                    | ½ h     | ≈ 2 s    |
| prosekat bránu                      | palisáda (i s ochozem) | 12                                   | 3 h     | ≈ 11 s   |
| prosekat bránu                      | roštová, komorová      | 24                                   | 6 h     | ≈ 22 s   |
| vypálit bránu                       | každá                  | otepi 8 + 4 h hoření (2 přikládají)  | 6 h     | ≈ 22 s   |
| prosekat palisádu                   | palisáda               | 96                                   | 1 den   | ≈ 86 s   |
| odkopat palisádu (i ze dna příkopu) | palisáda               | 80                                   | 20 h    | ≈ 72 s   |
| vypálit palisádu                    | palisáda               | otepi 16 + 8 h hoření (2 přikládají) | 12 h    | ≈ 43 s   |
| podkopat                            | roštová                | 480                                  | 5 dní   | ≈ 7 min  |
| podkopat (1,5 × roštová – Martin)   | komorová               | 720                                  | 7,5 dne | ≈ 11 min |
| zasypat val pro oheň (4 m)          | val pod palisádou      | 80                                   | 20 h    | ≈ 72 s   |
| zasypat vodní příkop (4 m)          | vodní příkop           | 48                                   | 12 h    | ≈ 43 s   |
| vyrobit žebřík                      | strom v lese           | 4                                    | 1 h     | ≈ 4 s    |

| Pohyb jednoho muže (skutečný čas)                               | Čas                      |
| --------------------------------------------------------------- | ------------------------ |
| přelézt polský plot                                             | 2 s                      |
| opřít žebřík                                                    | 2 s                      |
| vylézt na palisádu / roštovou / komorovou hradbu                | 4 / 5 / 6 s              |
| přetáhnout druhý žebřík přes palisádu bez ochozu                | 4 s, jednou              |
| dolů dovnitř – žebřík z palisády / násyp ochozu / koruna hradby | 4 / 2 / 3 s              |
| příkop a val (pás 10 m)                                         | čtvrtinové tempo, ≈ 11 s |

- **Oheň:** otepi z lesa, keřů nebo dříví vsi do 100 m (dál úměrně déle); vyhoří 4 m a zbude
  průlom. Nehoří plot (prosekne se rychleji) ani roštová a komorová hradba; brána každá. Vypálení
  brány pod věží zapálí i věž.
- **Podkop:** po pětině práce jsou kopáči pod zemí a obránci je nezasáhnou; podkop se zřítí
  a nechá průlom 4 m.
- **S valem:** sekat a pálit se dá jen po výstupu na val a pálit až po zasypání; odkopat
  a podkopat jde ze dna příkopu (Martin). Vodní příkop napřed zasypat.
- **Postup volí hráč** rozkazem skupině – žebříky, sekání, oheň, kopání (Martin 8. 11. 2026 –
  „ano“); bez rozkazu a u NPC muži volí nejrychlejší postup místa.
- Proč takové pořadí: bez valu je nejrychlejší oheň (≈ ½ sekání), s valem odkopání – hráč
  i NPC velitel volí podle hradby. Podkop hradeb trvá dny, takže **hradba se bere hlavně
  žebříky přes neobsazená místa** – a tam rozhoduje obsazení.
- **Implementováno 8. 11. 2026** (plán hradeb, Úloha 14 – bitva). Návrh Clauda k provedení:
  nejrychlejší postup se počítá s tolika muži, kolik jich ze skupiny bojuje (nejvýš 4 na místo) –
  osamělý muž u palisády vyrobí žebřík, čtyři ji vypálí; otepi z nejbližšího hustého lesa nebo
  hromady klád vsi (keře zatím ne), bez nich oheň nejde; zasypávající vodní příkop stojí za
  vodou a zasype pruh 4 m až k hradbě – pak jím jdou i žebříky (v pruhu); vypálená brána zapálí
  věž, průlom ohněm vedle brány ne; ohořelý průlom (`burnedDay`) do přestavby.

### Útok na úsek a bránu (Martin 10. 12. 2026)

Útok na úsek hradby z polského plotu, palisády či palisády s ochozem (i na koruně valu) nebo na
bránu je boj u vsi s cílem jen toho úseku či brány. Martin 10. 12. 2026: „Když dá hráč útok na
palisádu, tak to znamená jen útok na určitý úsek. A pak to je tak, že nestřelci se snaží palisádu
různými způsoby (podsekání, zapálení, rozebrání) zničit a střelci jen ostřelují lidi na palisádě“.
Rozhodnutí plánu: [groups.md](groups.md) – Útok na dřevěné stavby.

- **Nestřelci prolamují díly úseku** nejrychlejším ničícím postupem z tabulky výše (prosekat,
  vypálit, odkopat; u roštové a komorové podkop – návrh Clauda, otázka 5 v groups.md), nejvýš 4
  muži na místo, víc mužů víc dílů najednou; s valem a vodním příkopem napřed zasypat. Žebříky
  a přelézání nic neničí – nepoužijí je. Prolamují dál, i když má opevnění jinde otvor.
- **Střelci jen ostřelují lidi na hradbě**, neprolamují a dovnitř nejdou; pravidla střelby viz
  [archery.md](archery.md).
- **Úsek padne**, až má každý jeho díl průlom; po pádu skupina z boje odejde, stojí a čeká na
  další rozkaz. Průlomy (vypálené jako ohořelé), vypálená brána i s věží se ve vsi zapíšou jako
  po boji nájezdu a obyvatelé je přestaví přednostně. Val bez hradby se neprolamuje.

### Brány

Martin 8. 11. 2026: „**brána se dá prosekat nebo vypálit. Od palisády výše může hráč či NPC
vylepšit bránu ve dvou úrovních 1. klešťová brána (za opevněním však musí být dost místa) 2.
dřevěná věž nad samotnou branou.**“ Výklad níž Martin schválil („Ano“).

- **Klešťová brána jen u hradby s ochozem** – Martin 9. 11. 2026: „Pokud budeme mít obyčejnou
  palisádu bez ochozu, nemůže tam stát klešťová brána, ale jen obyč“ – klešťová brána (a s ní věž)
  jde postavit jen u palisády s ochozem, roštové a komorové hradby; u plotu a palisády bez ochozu
  jen obyčejná brána. **Implementováno 9. 11. 2026.** Návrh Clauda k provedení: rozhoduje hradba
  dílu brány – brána převezme ochoz, až ho mají obě strany brány (Úsek sahá přesně po okraj brány);
  tlačítka Klešťová brána i Věž zašedlá s důvodem „Bránu jde vylepšit až u hradby s ochozem.“,
  server odmítne akci se stejným důvodem; stojící (i rozestavěné) klešťové brány a věže starších
  vsí u palisády bez ochozu zůstanou (žádný převod, dožilou věž obyvatelé přestaví dál), novou věž
  na takovou bránu ale nepřidá nikdo. Snížení druhu u brány nenastane – vylepšení jde jen nahoru,
  zboření úseku i Postavit jinudy nechají bránu s jejím kusem dílu stát a díl brány se po zřícení
  či průlomu opraví ve svém druhu; klešťová brána se u něj chová jako dosud (ramena patří k dílu
  brány).
- **Klešťová brána** (1. úroveň): ramena hradby zatažená dovnitř podél cesty, mezi nimi ulička
  a vrata na jejím vnitřním konci. Útočník v uličce je v dosahu obránců z obou ramen a k vratům se
  vejde jen pár útočníků. Návrh Clauda: ulička 4 m široká a 12 m dlouhá, k vratům nejvýš 4 muži;
  ramena mají vždy ochoz (u palisády v ceně brány); za vnitřním okrajem pásu musí být 12 m volného
  místa podél cesty – jinak zašedlé „Za branou není místo.“. **Cena:** 24 m hradby druhu úseku
  s ochozem – u palisády ≈ 140 čd + 50 klád (dřív 110 čd + 20 klád; klády palisády 9. 11. 2026).
- **Věž nad branou** (2. úroveň, po klešťové): shora zasahuje ty, kdo vrata sekají nebo
  zapalují, dál vidí a dostřelí. Návrh Clauda: nejvýš 4 obránci, dohled 250 m (jinak 150 m), luk
  do 80 m (jinak 60 m), kryt jako ochoz; **cena** 120 čd komplet + 30 klád; hoří s branou.
- Bránu plotu ani val bez hradby vylepšit nejde („od palisády výše“; od 9. 11. 2026 jen u hradby
  s ochozem – viz výše).
- **Implementováno 8. 11. 2026** (plán hradeb, Úloha 13 – doména a use-case; bitva, scéna
  a rozhraní později). Návrh Clauda k provedení: ulička jde kolmo na tětivu brány od vnitřního
  okraje pásu, ramena jsou široká jako pás palisády s ochozem (5,5 m); místo za branou = ulička
  s rameny 12 m dovnitř bez staveb, vody, skalního výchozu a posvátného dubu (pole, sad a les vsi
  smí – ramena je vezmou jako široká hradba); ramena blokují pěšiny od zahájení stavby; věž jen
  na hotové klešťové bráně; dožilá věž bez dřeva chátrá a po 5 letech (jako hradba) spadne;
  ramena nestárnou zvlášť – patří k dílu brány.
- **Scéna – implementováno 8. 11. 2026** (plán hradeb, Úloha 18). Návrh Clauda: ramena od čáry
  hradby po konec uličky – u plotu a palisády palisáda s ochozem, u roštové a komorové kamenné čelo
  s ochozem na koruně; vrata se na hotové klešťové bráně přesunou na vnitřní konec uličky (v hradbě
  zůstanou kůly a trám); věž stojí nad vraty, rozestavěná se nekreslí.
- **Bitva – implementováno 8. 11. 2026** (plán hradeb, Úloha 19). Návrh Clauda: ústí uličky
  v hradbě je otevřené, zavřená vrata stojí na vnitřním konci uličky; ramena se nepřelézají a stojí
  i na prolomeném dílu (vlastní stěny s ochozem – zboří se jen s dílem, zvlášť zatím ne); obránci
  brány stojí u klešťové brány na ramenech (Martin 9. 11. 2026: „Ramena jsou součástí brány.
  Obránce jak říkáš“ – ramena se zboří a prolomí jen s branou; obránců na ramenech podle délky jako
  na hradbě – jeden na 5 m ochozu; implementováno 9. 11. 2026 – návrh Clauda: nejméně jeden na
  rameni, rovnoměrně po délce ramene od čáry hradby po vrata, první dvojice uprostřed uličky za
  pásem); na věž jdou 4 obránci jako první, napřed
  muži rodu; posila k vratům jde na věž, bez věže na rameno vedle vrat; ramena blokují pochod i při
  zavřené bráně.

### Kdo zavírá bránu (Martin 12. 12. 2026)

Martin 12. 12. 2026 na otázku, zda se má brána zavřít už při přiblížení útočící skupiny:
„**Bránu zavírá hráč nebo správce ve chvíli, kdy usoudí, že příchozí mají nepřátelské
úmysly**“. Nahrazuje „brány se zavřou, když je první útočník do 30 m“ (oddíly Obrana, Obrana bez
násobku – Beze změny, Čísla a [válka](war.md) – Opevnění). Stav: Martinova věta platí, návrhy
Clauda níž čekají na schválení; plán
[2026-12-12-gate-control](../superpowers/plans/2026-12-12-gate-control.md). **Naprogramováno 12. 12. 2026** (e2e `fortification.spec.ts` – hráč zavře bránu, `group-raid.spec.ts` – správce
zavře brány při varování) s odchylkami (návrh Clauda – nejjednodušší podle kódu): zavření
správcem ves zapíše do svého stavu až další herní den (událost ve schránce), do té doby platí
hned jako překryv – v pochodu, v boji i ve scéně vlastní vsi; za lidi rodu vsi, kteří zavřenou
branou projdou, se počítají skupiny všech vsí rodu výpravy, nejen domovské vsi.

- **Brána je otevřená, nebo zavřená** – trvalý stav každé stojící brány, i mimo boj; nová brána je
  otevřená (návrh Clauda). Zbořená brána je mezera a zavřít ji nejde (beze změny).
- **Hráč** bránu zavře a otevře sám, kdykoli – v míru, při varování i v boji. Návrh Clauda ve
  stylu 0 A.D.: vybraná otevřená brána má v panelu ikonu zavřené brány s popiskem „Zavřít bránu“,
  zavřená ikonu otevřené brány s popiskem „Otevřít bránu“; nic to nestojí a platí to hned.
- **Správce** zavře všechny brány vsi, když ves vyhlásí varování ([válka](war.md) – Varování,
  poslové a útěk do hradiště; [skupiny](groups.md), řádek 9) a za ves rozhoduje správce, ne
  přítomný hráč ([skupiny](groups.md), řádky 52–53) – i když boj nájezdu už běží. Návštěva v míru
  varování nevyhlásí, brány proto zůstanou otevřené.
- **Kdy správce brány otevře** (návrh Clauda): den po tom, co z mapy vsi odejde poslední nepřítel –
  tentýž den, kdy vyvede lidi z útočiště domů ([skupiny](groups.md), řádek 53). Nepřítel je každá
  skupina, kvůli které správce brány zavřel – skupina rodu ve válce s rodem vsi i útočník, kvůli
  kterému ves vyhlásila varování; stojí-li na mapě dva nepřátelé a jeden odejde, brány zůstanou
  zavřené, dokud neodejde i druhý. Skupina, o které ves neví, otevření
  nezdrží (návrh Clauda 12. 12. 2026). Otevře jen brány, které zavřel sám; bránu zavřenou hráčem nechá zavřenou. O branách rozhoduje jednou za varování,
  jako o poslovi a útěku – bránu, kterou pak hráč otevře, v tomtéž varování znovu nezavře.
- **Zavřená brána nepropustí cizí skupinu** – lidem rodu, kterému ves patří (skupiny hráče
  i lidé, které ves sama posílá ven), se otevře a za nimi se zase zavře (návrh Clauda – brána se
  zavírá proti nepříteli, ne proti vlastním). Útočník se dovnitř dostane, jen když bránu prosekne nebo vypálí, hradbu přeleze či prolomí,
  nebo projde mezerou či průlomem – jako dnes v boji ([Přechod hradby](#přechod-hradby-návrh-clauda),
  [Útok na úsek a bránu](#útok-na-úsek-a-bránu-martin-10-12-2026)).
- **Boj** začne s branami, jak je hráč nebo správce nechal; samy se nezavřou. Obránci bránu otevřou
  jako dnes (bod zlomu, probíjení – [Obrana bez násobku](#obrana-bez-násobku)) a hráč ji v boji
  zavře či otevře tlačítkem jako jindy.
- **Kdo jde ven z vlastního rozhodnutí vsi** (návrh Clauda): posel, průvod útěku do hradiště či
  do lesa a muži, které správce pošle bránit most ([skupiny](groups.md), řádky 36–38), jsou lidé
  rodu – branou vlastní vsi projdou a brána se za nimi zase zavře, jako dnes do útočiště („brány
  se zavřou až za nimi“); obránci mostu projdou i zpátky domů.
- **Útočiště beze změny** (návrh Clauda): lidé vsi, kteří do útočiště utíkají, nejsou skupina –
  ve varované vsi doběhnou všichni, kdo se vejdou; v nevarované zůstane venku, kdo nedoběhne dřív,
  než je u brány první útočník (útočník mu stojí v cestě – brána se kvůli tomu nezavírá).
- **Práce vsi beze změny** (návrh Clauda): zavřená brána denní práci neomezuje – vesničané dál
  chodí na pole, pastviny a do lesa za hradbou a vozy vsi jezdí jako dosud (simulace vsi brány
  nezná); zavřená brána platí pro skupiny na mapách a pro boj.
- **Ve scéně** (návrh Clauda): zavřená brána má zavřená křídla (u klešťové brány vrata na konci
  uličky, u valu závoru napříč) ve scéně vlastní vsi i na cizí mapě – tam tak, jak ji skupina
  naposledy viděla.

### Cena

Martin 8. 11. 2026 – ceny „**komplet, včetně kácení a odvozu**“: palisáda **30**, roštová
**105**, komorová **145** člověkohodin na 1 m (čd = 10 h).

| Na 100 m                   | Práce komplet            | Klády | Kámen  | Kdo                                  |
| -------------------------- | ------------------------ | ----- | ------ | ------------------------------------ |
| polský plot                | ≈ 35 čd (20 čd + kácení) | 15    | –      | Martin 3. 11.                        |
| palisáda                   | 430 čd (dřív 300)        | 200   | –      | Martin 8. 11. (klády 9. 11.)         |
| ochoz (vylepšení palisády) | 150 čd                   | 10    | –      | návrh Clauda                         |
| palisáda s ochozem celkem  | 580 čd (dřív 450)        | 210   | –      | návrh Clauda                         |
| val s příkopem             | 150 čd                   | –     | –      | Martin 3. 11.                        |
| roštová hradba             | 1 050 čd                 | 330   | 100 m³ | Martin 8. 11. (klády, kámen rešerše) |
| komorová hradba            | 1 450 čd                 | 350   | 320 m³ | Martin 8. 11. (klády, kámen rešerše) |

- **Klády palisády 9. 11. 2026** – Martin: „**Uvažujme, že kmen má cca 10 metrů, to dá dva kůly**“.
  Návrh Clauda: 2 kmeny na 1 m (3–4 kůly ≈ 25–30 cm na 1 m), Martin „a“ k variantě: **200 klád
  na 100 m místo 70** a cena komplet **≈ 43 h na 1 m (430 čd na 100 m)** – přibude jen kácení
  (1 čd na kládu), výkop, osazení a zašpičatění zůstávají 230 čd na 100 m. Palisáda s ochozem
  580 čd + 210 klád, zboření ¼ ceny komplet (107,5 čd na 100 m), přestavba dožilého úseku plná
  cena; rozdělané stavby ze starších vsí se dostaví za uloženou cenu, nic se nepřepočítá.
  Správce na typických vsích (Správce, měřítko 0,06): ves 60 lidí dál nepostaví nic, ves 150 lidí
  dál palisádu, ale s malou rezervou (přínos × 20 let ≈ 4 140 čd proti ceně ≈ 4 050 čd, dřív
  2 880 čd) a ochoz se jí už nevyplatí. Od 9. 11. 2026 (ochrana jen s obránci, měřítko 0,2) má
  palisáda vsi 150 lidí hodnotu + 759 čd ([Správce](#správce)).

- **Ochoz 15 h na 1 m** (návrh Clauda z rešerše): násyp zevnitř ≈ 450 m³ hlíny na 100 m ≈ 110 čd,
  pochozí fošny a schůdky ≈ 10 čd + 10 klád, s kácením ≈ 130 čd → zaokrouhleno 150 čd. Palisáda
  s ochozem tak stojí 58 h na 1 m (do 9. 11. 45 h) – blíž palisádě (43) než roštové (105), protože je to palisáda
  s hliněným náspem, ne nová konstrukce.
- **Kláda z hromady ušetří 1 čd** – kácení a svoz jednoho stromu (návrh Clauda; dřív navržené
  2 čd by roštovou hradbu z hromady srazily na 390 čd, méně než její zemní práce ≈ 500 čd podle
  rešerše – otázka 5). **Kámen z hromady ušetří 1 čd na m³** (rešerše: lámání a vození ≈ 1,4 čd
  na m³, kladení zůstane; lámání v lomu proto Martin-ceníkem sjednoceno na 1 čd na m³ – návrh Clauda 8. 11. 2026, aby hradba s lomem nevyšla dráž než komplet).
- **Zablokovat smí jen cena předem** (`CLAUDE.md`): klády i kámen musí být na hromadě nebo k mání
  v krajině sídla, jako dosud u klád; práce se nečeká, jen trvá.
- **Doplnění valu** stojí cenu valu (150 čd na 100 m), **vodní příkop** strouhu (¼ čd na 1 m).
- **Implementováno 8. 11. 2026** (plán hradeb, Úloha 5): ceny komplet plotu a palisády, roštová
  a komorová hradba jako nové opevnění (od roku 790 a 830 podle dne vsi, zašedlé v nabídce
  s důvodem; od 4. 12. 2026 prostřední roky novinek – ves je pozná podle své mapy, důvod
  „Roštová hradba – zatím neznámá.“ – [novinky](discoveries.md)), kámen předem. Návrh Clauda k provedení:
  - strom pro opevnění se kácí za **1 čd × příplatek za vzdálenost** (jako ostatní stavby, ale
    1 čd místo 2 čd – kácení je v ceně komplet); kámen, který na hromadách chybí, se láme
    ~~v nejbližším skalním výchozu za 1 čd na m³~~ v **lomu vsi** za 1 čd na m³ × příplatek za
    vzdálenost (vzdušnou; Kámen – Martin 8. 11. 2026) – bez lomu a bez kamene na hromadách stavba
    nejde („Chybí N m³ kamene. Ves nemá lom.“); lámání je v práci úseků podle jejich kamene;
  - **zboření** stojí ¼ práce stavby komplet (palisáda 107,5 čd na 100 m – do 9. 11. 75 čd, plot 8,75 čd) – dřív ¼ práce
    bez kácení;
  - roštová a komorová hradba (pás 7–8 m) **vezmou díly polí a sadů pod pásem** jako val;
  - cena u kurzoru ukazuje práci bez kácení a lámání (100 m: plot 20, palisáda 230, roštová 620,
    komorová 780 čd), klády a kámen – kolik se přičte za kácení a lom, záleží na zdroji;
  - rozdělané stavby ze starších vsí se dostaví za uloženou cenu, nic se nepřepočítá.

### Životnost a údržba

| Druh            | Životnost                        | Údržba (čd na 100 m ročně) | Přestavba dožilého úseku     |
| --------------- | -------------------------------- | -------------------------- | ---------------------------- |
| polský plot     | 15 let (Martin)                  | 1                          | plná cena                    |
| palisáda        | 20 let (Martin)                  | 1                          | plná cena                    |
| ochoz           | násyp nehnije, fošny s palisádou | +1                         | s palisádou                  |
| val s příkopem  | nehnije                          | 2 (dosud)                  | obnova pod 0,75 za ½ (dosud) |
| roštová hradba  | ≈ 30 let (rešerše)               | 5                          | ⅓ ceny, kámen zůstane        |
| komorová hradba | ≈ 50 let (rešerše)               | 5                          | ⅓ ceny, plenta zůstane       |
| věž nad branou  | 20 let                           | 1 za věž                   | plná cena                    |

Vše kromě Martinových životností je návrh Clauda.

- **Údržba po úsecích** ze společné práce hned po opravách obydlí, jako dosud val. Úsek, na
  jehož údržbu práce nestačí, **stárne ten rok dvakrát** (hradba) nebo se snižuje (val, dosud);
  nedodělek se rozdělí na úseky rovným dílem. Přestavba dožilých úseků a chátrání bez dřeva
  zůstávají ([Životnost a oprava](#životnost-a-oprava)) – stav ale místo násobku mění čas
  prolomení (Obrana bez násobku).
- **Přestavba po dílech** (návrh Clauda): obyvatelé přestavují a udržují každý díl zvlášť – blokuje
  je jen stavba, která na tom dílu běží, ne jiná stavba na opevnění. **Dožilý ochoz** se přestaví
  jako palisáda (43 h na 1 m, do 9. 11. 30 h) s novými fošnami ochozu (2 h na 1 m); násyp zůstane (Martin: „nevím,
  něco navrhni“).
- Údržba je třetí cena hradby vedle stavby a obsazení – u komorové hradby kolem velké vsi
  (≈ 400 m) 20 čd ročně, u palisády s ochozem 8 čd.

### Správce

- Martin: „**To, že vesnice hradbu nepostaví, je spíš věcí správce – prostě usoudí, že se mu
  nevyplatí.**“ Žádný druh není zakázaný; správce ho nepostaví, protože mu vyjde nevýhodný.
- **Ochrana druhu** (návrh Clauda, nahrazuje `1 − 1 ÷ násobek` v [Hrozbě](#hrozba--jak-se-počítá-návrh-clauda)):
  podíl ztráty nájezdu, který opevnění ušetří = **ochrana druhu × obsazenost**, obsazenost
  = min(1, muži 16–44 × 5 m ÷ délka obvodu). Čísla: **plot 0,04; palisáda 0,4; s ochozem 0,5;
  roštová 0,55; komorová 0,55; val přidá 0,1, vodní příkop 0,1** (nejvýš 1). ~~Do 9. 11. 2026
  pasivní + aktivní × obsazenost: plot 0 + 0,1; palisáda 0,2 + 0,2; s ochozem 0,2 + 0,5; roštová
  0,3 + 0,55; komorová 0,35 + 0,55; val 0,05 + 0,1; vodní příkop pasivní 0,1.~~
  **Přínos za rok** = H × ztráta nájezdu × ochrana; horizont nejvýš životnost druhu (roštová 30,
  komorová 50 let); cena = stavba + údržba za horizont.
  **Jen s obránci (9. 11. 2026, implementováno):** Martin: „Hradba je prostě jen fyzická
  překážka“ a „Ano, jen s obránci“ – správce počítá jen ochranu, kterou dají obránci na překážce;
  **pasivní část se ruší** (u všech druhů i valu a příkopu) – neobsazenou hradbu útočník přeleze
  za pár minut (boj to tak dělá od 9. 11.).
  Samotné škrtnutí pasivní části by Martinovy cíle nesplnilo **pro žádné měřítko** (návrh Clauda
  – ověřeno výpočtem): s palisádou 0,2 a ochozem 0,5 vychází vsi 150 lidí při malém měřítku nejlíp
  plot, při větším ochoz nebo roštová – palisáda nikdy. Proto čísla druhů (návrh Clauda podle
  [Přechodu hradby](#přechod-hradby-návrh-clauda) a Martinových slov u druhů):
  - **Palisáda 0,4** (dřív 0,2 + 0,2): bez ochozu potřebuje útočník druhý žebřík dolů a kdo leze,
    nebojuje – obránci u paty ho berou po jednom. Dřívější „pasivní“ část palisády tak byla ve
    skutečnosti práce obránců; bez nich slezou za pár vteřin.
  - **S ochozem 0,5** (dřív 0,2 + 0,5): Martin – „útočník nepotřebuje druhý žebřík a obránce může
    palisádu aktivně bránit“ – ochoz výhodu druhého žebříku vymění za boj shora, proti palisádě
    přidá jen 0,1.
  - **Plot 0,04** (dřív 0,1): Martin – „jde poměrně snadno probodnout z obou stran, čili je to jen
    fyzická bariéra“ – obránce získá jen na lezci (přelezení 2 mužohodiny). S 0,1 by plot vyšel
    nejlíp středním vsím (levný, poměr přínosu k ceně lepší než palisáda) – proti cíli „plot se
    nevyplatí“ (Martin 8. 11. 2026); s 0,04 nevyjde nejlíp nikdy.
  - **Roštová a komorová 0,55, val 0,1** – jen aktivní část jako dřív (z koruny jako z ochozu;
    nesekatelnost a nehořlavost je čistá překážka).
- **Vodní příkop** přidá **0,1 × obsazenost** (návrh Clauda, 9. 11. 2026 – dřív pasivní 0,1): kdo
  příkop zasypává (48 mužohodin na místo), nebojuje – s obránci na ochozu jsou to hodiny pod palbou,
  bez obránců ho jen zasypou a projdou. Smysl tedy má, ale jen s obránci; kdyby zmizel, správce by
  vodní příkop nepostavil nikdy, ačkoli v boji obráncům pomáhá. Správce ho zvažuje jen u stojícího
  valu (napuštění je levné – ¼ čd na 1 m).
- **Měřítko přínosu 0,2** (návrh Clauda, 9. 11. 2026 – dřív 0,06; měření nájezdů NPC se nedělá):
  přínos se násobí 0,2. S hrozbou 1 (nájezd každý rok) a dnešní ztrátou nájezdu – u typické vsi
  60 lidí ≈ 5 800 čd, u vsi 150 lidí ≈ 14 200 čd, hlavně dobytek – by se bez měřítka vyplatila vsi
  60 lidí palisáda s ochozem a valem (+ 3 908 čd) a vsi 150 lidí roštová s valem (+ 36 468 čd);
  měřítko proto zůstává. Cíle platí pro měřítko ≈ 0,17–0,24 (pod ním se vsi 150 lidí nevyplatí
  nic, nad ním i val k palisádě nebo ochoz); 0,2 je uprostřed. Na typických vsích (polovina dospělých, kráva
  na 6 lidí, obvod správce 600 m u 60 lidí a 900 m u 150 lidí, Růst, hrozba 1) platí Martinovy
  cíle: ves 60 lidí (i 100 lidí na 730 m) nepostaví nic, ves 150 lidí palisádu (plot, ochoz, val
  i hradby by jí vyšly hůř; stojící palisádě se nevyplatí ochoz ani val – − 328 a − 297 čd),
  roštová a komorová se nevyplatí ani jí.

  Hodnota nového opevnění = přínos × horizont − cena (čd; ves 60 lidí: 15 mužů, obsazenost
  0,125, ztráta nájezdu 5 845 čd; ves 150 lidí: 38 mužů, obsazenost 0,211, ztráta 14 238 čd):

  | Plán               | Ves 60 – do 9. 11. | Ves 60 – od 9. 11. | Ves 150 – do 9. 11. | Ves 150 – od 9. 11. |
  | ------------------ | -----------------: | -----------------: | ------------------: | ------------------: |
  | plot               |              − 234 |              − 212 |               − 179 |                − 89 |
  | palisáda           |            − 1 122 |            − 1 531 |              **88** |             **759** |
  | palisáda s ochozem |            − 1 879 |            − 2 259 |               − 360 |                 431 |
  | roštová            |            − 3 817 |            − 5 041 |             − 1 688 |             − 2 309 |
  | komorová           |            − 5 779 |            − 7 441 |             − 4 221 |             − 5 909 |
  | val                |              − 652 |              − 835 |               − 281 |               − 297 |
  | val s plotem       |              − 985 |            − 1 073 |               − 888 |               − 808 |
  | val s palisádou    |            − 1 823 |            − 2 379 |               − 407 |                 251 |
  | val s ochozem      |            − 2 580 |            − 3 107 |               − 855 |                − 76 |
  | val s roštovou     |            − 4 469 |            − 5 875 |             − 1 970 |             − 2 606 |
  | val s komorovou    |            − 6 431 |            − 8 275 |             − 4 502 |             − 6 206 |

- ~~Ochrana se doladí **měřením nájezdů NPC** na vsi s hradbou (jen na pokyn), aby platily Martinovy
  cíle: plot se nevyplatí, palisáda jen velké vsi pod stropem mapy, hradby běžná ves ne.~~
  Martin 9. 11. 2026: „Měření nespouštěj, je zbytečné“ – měřítko 0,06 i příkop 0,1 zůstávají, měření
  nájezdů NPC se nedělá. K probrání (návrh Clauda podle rešerše, kterou Martin přinesl 9. 11. 2026 –
  proč slovanské vsi neměly palisádu: drahá a hnije, bez obránců k ničemu, útočištěm kraje bylo
  hradiště, hrozili spíš zloději dobytka): palisáda bez obránců by nechránila vůbec (pasivní ochrana 0) a vsi domény by při nájezdu utíkaly i se stády do hradiště pána – pak by měřítko nejspíš nebylo
  potřeba. Od 9. 11. 2026 palisáda bez obránců nechrání (Jen s obránci výš) – měřítko je potřeba
  dál (0,2), útěk do hradiště pána zatím ne.
- Správce staví nový druh, vylepšení, ochoz, doplnění valu i vodní příkop – vždy celý obvod;
  klešťovou bránu a věž v první verzi jen hráč (návrh Clauda). Plán s víc kroky staví po etapách
  (návrh Clauda): napřed val, nebo hradbu (ochoz jen z palisády, jinak napřed palisáda), pak val
  pod hradbu, nakonec příkop – ten jen, když voda dosáhne do celého obvodu. Cena = stavba z dnešního
  stavu (kácení a lámání, co chybí na hromadě) + přírůstek údržby za horizont.

### Rozhraní a scéna

- **Panel úseku** (UI jako 0 A.D.): štít s násobkem nahradí ikony postupů útočníka (žebřík,
  sekera, oheň, rýč) – zašedlá, kde postup nejde, v popisku čas se 4 muži; ikona obsazení (muži
  × 5 m ÷ délka obvodu). Tlačítka **Vylepšit** (nabídka vyšších stupňů), **Doplnit val**,
  **Napustit příkop**, u brány **Klešťová brána** a **Věž**; důvod u kurzoru („Chybí 100 m³
  kamene.“, „Příkop nedosáhne k vodě.“, „Za branou není místo.“). Implementováno 8. 11. 2026
  (plán hradeb, Úloha 17) – návrh Clauda: čas postupu je nejrychlejší místo úseku se 4 muži
  a otepmi do 100 m; pod ikonou žebříku je i přelezení plotu, pod rýčem odkopání i podkop;
  obsazení počítá muže 16–44 let (jako správce) a ukazuje se i v panelu celé hradby; ikony jsou
  zatím vlastní jednoduché kresby (SVG, CC0), render z Blenderu může přijít později.
- **Scéna:** násyp ochozu s fošnami za kůly, rošt s kamennou plentou, srubové komory s čelní
  zdí, ramena a věž brány, voda v příkopu; v boji žebříky, otepi a oheň, průlom po ohni
  ohořelý. Modely jako dosud (Blender CC0, předlohy z 0 A.D.).

### Pro implementaci (poznámky, ne kód)

- `domain/village/fortification/defense.ts` ztratí násobky (`segmentMultiplier`,
  `defenderMultiplier`) a `breach.ts` práh s násobkem (`surrenderThreshold`); úsek dostane hradbu
  a val zvlášť, tabulky přechodu a dosahů do `FORTIFICATIONS`. Starší opevnění se převedou jednou
  a idempotentně (val s palisádou = val + palisáda).
- Válka: pohyb vojska po hradbě (žebříky, sestup, val, voda), souboj s lezcem, krytem a únavou,
  hody vesničanů z ochozu, obsazení a přesun obránců, volba postupu NPC velitele – vše
  deterministicky po taktech ([válka](war.md) – Pro implementaci).
- Testy: časy přechodu po druzích a stavu, zasypání a vodní příkop, souboj u žebříku, obsazení
  (neobsazený úsek bez boje), ochrana pro správce, převod starých opevnění.

### Čísla hradeb (návrh – do `FORTIFICATIONS`)

| Co                          | Číslo                                                                                                                        | Kdo                                               |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Násobek obrany za opevněním | žádný                                                                                                                        | Martin 8. 11.                                     |
| Cena na 1 m komplet         | palisáda ~~30 h~~ 43 h (9. 11.), roštová 105 h, komorová 145 h                                                               | Martin 8. 11., 9. 11.                             |
| Ochoz (vylepšení palisády)  | 15 h na 1 m + 10 klád na 100 m (palisáda s ochozem 58 h)                                                                     | návrh Clauda                                      |
| Klády na 100 m              | palisáda ~~70~~ 200 (Martin 9. 11.), ochoz 10, roštová 330, komorová 350                                                     | návrh Clauda                                      |
| Kámen na 100 m              | roštová 100 m³, komorová 320 m³                                                                                              | návrh Clauda                                      |
| Z hromady ušetří            | kláda 1 čd, kámen 1 čd na m³                                                                                                 | návrh Clauda                                      |
| Klešťová brána              | ulička 4 × 12 m, k vratům 4 muži; cena 24 m hradby s ochozem                                                                 | návrh Clauda                                      |
| Věž nad branou              | 4 obránci, dohled 250 m, luk 80 m; 120 čd + 30 klád                                                                          | návrh Clauda                                      |
| Vodní příkop                | do 30 m od vody, strouha ¼ čd na 1 m                                                                                         | návrh Clauda                                      |
| Přechod hradby              | práce a časy – tabulky v [Přechod hradby](#přechod-hradby-návrh-clauda); podkop komorové 1,5 × roštová                       | návrh Clauda (1,5 × Martin)                       |
| Pás a nejmenší ohyb         | tabulka v [Druhy a postup vylepšení](#druhy-a-postup-vylepšení); s valem 7 m + hradba, nejméně 10 m                          | návrh Clauda                                      |
| Lezec                       | síla × 0,5, rána obránce padne vždy; shození 1 : 3 s lezcem, 1 : 1 bez; pád −20 zdraví                                       | návrh Clauda                                      |
| Hod vesničana z ochozu      | kameny a oštěpy do 15 m poloviční zásah ≈ 4 s; k patě plný ≈ 2 s                                                             | návrh Clauda                                      |
| Kryt předprsní              | střela a hod zespodu padne 1 : 3                                                                                             | návrh Clauda                                      |
| Únava po valu               | síla × 0,85, zpět za 30 s; tempo přes val ÷ (1 + 3 × výška)                                                                  | návrh Clauda                                      |
| Obsazení                    | obránce brání ≈ 5 m; brány po 2 mužích; stanoviště 1 m za čarou hradby                                                       | návrh Clauda (Martin – „Ano“)                     |
| Životnost                   | roštová 30 let, komorová 50 let, věž 20 let                                                                                  | návrh Clauda                                      |
| Údržba na 100 m ročně       | plot 1, palisáda 1, ochoz +1, val 2, roštová 5, komorová 5 čd                                                                | návrh Clauda                                      |
| Přestavba hradby            | roštová a komorová ⅓ ceny, kámen zůstane                                                                                     | návrh Clauda                                      |
| Ochrana pro správce         | jen s obránci: druh × obsazenost (Správce); plot 0,04, palisáda 0,4, ochoz 0,5, hradby 0,55, val i příkop + 0,1; měřítko 0,2 | Martin 9. 11. (jen s obránci); čísla návrh Clauda |

### Střelba a viditelná plocha (Martin 8. 11. 2026)

Martin: „Musíme nějak vymyslet pravděpodobnost s ohledem na vycvičenost střelce“ – k návrhu
„Jo, to zní dobře“; ke střelbě do hloučku a do vřavy „a“. Čísla návrh Clauda:

- **Kruh rozptylu:** střelec míří do kruhu o poloměru `r = r0 × vzdálenost ÷ 30 m`, kde
  `r0 = 2 − 1,5 × dovednost ÷ 100` m (mistr 0,5 m, nováček se 0 bodů 2 m; luk podle dovednosti
  luku muže rodu, vesničan hází pevně jako dovednost 20, dosah 15 m).
- **Viditelná plocha cíle:** stojící člověk 0,5 × 1,7 m, obránce na ochozu za předprsní 0,5 × 0,5 m
  (hlava a ramena), lezec na žebříku celý.
- **Šance na zásah** = součet viditelných ploch všech lidí v kruhu ÷ plocha kruhu (nejvýš 1); koho
  šíp trefí, určí los ze seedu války váhou podle podílu na kruhu – hlouček je snadný cíl.
- **Do vlastních:** šíp smí trefit i vlastního, pokud je v kruhu (Martin: „a“); střelec nestřílí,
  když jsou v kruhu jen vlastní.

### Otevřené otázky k hradbám

Jedna otázka = jedno rozhodnutí, doporučení Clauda u každé.

1. ~~**Dům × 1,5**~~ – rozhodnuto 8. 11. 2026 (Martin: „a“): násobek u domu se ruší také. Původně: zůstane obráncům u domu násobek „znají místo“, když za hradbou žádný není?
   Doporučení: **zrušit i ten**; výhodu obránce u domů nese vyšší bod zlomu (45 % proti 30 %),
   útěk a skryté jámy. NPC velitel pak napadne skupinu domů při 1,5 × síle obránců.
2. ~~**Kryt předprsní**~~ – nahrazeno 8. 11. 2026 modelem střelby podle dovednosti (viz Střelba
   a viditelná plocha níž; Martin: „Musíme nějak vymyslet pravděpodobnost s ohledem na
   vycvičenost střelce“ – „Jo, to zní dobře“). Kryt = menší viditelná plocha obránce.
3. ~~**Časy přechodu**~~ – rozhodnuto 8. 11. 2026 (Martin: „ok“) – výchozí, doladit na první bitvě. Původně: platí tabulka (bez valu nejrychlejší oheň, s valem odkopání, podkop hradeb
   dny, žebřík sekundy)? Doporučení: **ano** a doladit na první bitvě ve scéně.
4. ~~**Cena ochozu**~~ – rozhodnuto 8. 11. 2026 (Martin: „ano“): 15 h na 1 m (palisáda s ochozem 45 h na 1 m komplet)? Doporučení: **ano**.
5. ~~**Kláda z hromady**~~ – rozhodnuto 8. 11. 2026 (Martin: „A“): ušetří 1 čd, ne 2 čd. Doporučení: **1 čd**, jinak by hradba z hromady
   stála míň než její zemní práce.
6. ~~**Vylepšit o víc stupňů najednou**~~ – rozhodnuto 8. 11. 2026 (Martin: „To záleží na
   letopočtu. Od 790 je možné stavět roštovou hradbu, od 830 i komorovou. Pokud je možné vše, tak
   A“): ano, jen ze stupňů dostupných v daném roce. Původně: (palisáda rovnou na komorovou za cenu komorové)?
   Doporučení: **ano** – postupně je jen pořadí stupňů, mezistupeň by stál navíc a nic nevrátil.
7. ~~**Vodní příkop v zimě**~~ – rozhodnuto 8. 11. 2026 (Martin: „Má zamrznout“). Původně: – zamrzne (1. 12. – konec února) a jde přejít jako suchý?
   Doporučení: **ano** – zima je i ve válce roční doba nájezdů s vlastními pravidly.

## Druhy

Martin 3. 11. 2026: „**Ona to bude kombinace. Úplně nejobyčejnějším opevněním bude polský plot,
ale od začátku bude k dispozici i palisáda. Pokud budu mít postavený kolem vesnice polský plot,
můžu jej vylepšit na palisádu. Dalším typem opevnění bude jednoduchý val s příkopem – hlína
odkopaná z příkopu vytvoří val. Na koruně valu pak budu moci postavit polský plot nebo
palisádu.**“ Plot nebo palisáda na valu je volitelná – „**hráč se může rozhodnout, že val
stačí**“.

| Druh            | Jak vzniká                                     | Násobek    | Cena na 100 m                                    | Životnost         |
| --------------- | ---------------------------------------------- | ---------- | ------------------------------------------------ | ----------------- |
| polský plot     | pletený plot jako u pozemků, kolem části vsi   | ~~× 1,25~~ | 20 čd + 15 klád                                  | ≈ 15 let          |
| palisáda        | nová, nebo vylepšením plotu (plot nevrací nic) | ~~× 2~~    | ~~80 čd~~ ~~300 čd + 70 klád~~ 430 čd + 200 klád | ≈ 20 let          |
| val s příkopem  | hlína z příkopu tvoří val                      | ~~× 1,5~~  | 150 čd (jen hlína)                               | nehnije, údržba   |
| val s plotem    | val + plot na koruně                           | ~~× 2~~    | val + plot                                       | val / plot zvlášť |
| val s palisádou | val + palisáda na koruně                       | ~~× 3~~    | val + palisáda                                   | val / palisáda    |

Násobky, ceny a životnosti jsou Martinovy (3. 11. 2026); ~~jak násobek působí v boji, je
v Obraně.~~ Nahrazeno 8. 11. 2026: násobky zrušeny, palisáda 300 čd komplet (Martin), nové druhy
palisáda s ochozem, roštová a komorová hradba a postup vylepšení – [Hradby a
obrana](#hradby-a-obrana-8-11-2026).

- **Vylepšení plotu na palisádu** stojí jako nová palisáda (80 čd + 70 klád na 100 m) a plot nic
  nevrací (Martin 3. 11. 2026). Postupuje po úsecích; plot úseku stojí, dokud jeho palisáda není
  hotová (návrh Clauda).
- **Plot nebo palisáda na valu** se staví na hotový val, kdykoli později, po úsecích, za cenu
  samotného plotu nebo palisády (Martin 3. 11. 2026). ~~Val pod stojící plot nebo palisádu
  dodatečně nejde – val je nové opevnění se svým obvodem (návrh Clauda).~~ Nahrazeno 8. 11. 2026:
  val s příkopem jde doplnit i ke stojící hradbě (Martin – Druhy a postup vylepšení).

## Obvod

- **Hra obvod navrhne, hráč ho upraví** (Martin 7. 11. 2026 – „Jo, 3.“). Dřív ho hráč kreslil po
  čtvercích jako pole (Martin 3. 11. 2026) a vycházel hranatý – Martin 7. 11. 2026: „teď je to
  hrozně nepřirozené hranaté. Ve skutečnosti by se lidé snažili o co nejmenší obvod s co
  největší plochou nebo by kopírovali terén.“
- **Návrh:** nejkratší hladký obvod kolem **jádra vsi** – obydlí s pozemky, dvorec, dílny, humna,
  obilné jámy a ohrady; pole a sady zůstanou venku (Martin 7. 11. 2026 – „ano“: opevnění chrání
  lidi, zásoby a dobytek, úrodu ne). **Terén návrh nebere v úvahu** – svah ani voda obranu
  nemění; terén využije hráč posunem bodů (Martin 7. 11. 2026 – „1“).
  - Nejkratší hladký obvod = vypouklý obal jádra odsunutý o odstup – rovné úseky a oblouky kolem
    krajních staveb (návrh Clauda). Odstup = šířka vyhrazeného pásu dovnitř + 3 m (Vyhrazený
    pás níž), mezi pásem a stavbou projde člověk i vůz (návrh Clauda). Jádro bere celý pozemek
    dvorce i s dvorem (návrh Clauda – dřív jen políčko domu, návrh pak vedl těsně podél plotu
    dvora).
  - Druhé opevnění v téže vsi: návrh obejme stavby jádra, které ještě nejsou uvnitř jiného; když
    žádná nezbývá, nebo ves jádro nemá, je návrh kruh o poloměru 20 m u kurzoru a hráč ho
    táhne, kam chce (návrh Clauda).
- **Body:** obvod nese body nejvýš asi 15 m od sebe a je **hladká uzavřená křivka** přes ně
  (návrh Clauda). Hráč bod **táhne**, **klik na obvod** přidá bod, **Ctrl + klik** bod ubere (jako
  Ctrl ubírá u polí); nejméně 4 body. Tažením jde obvod i promáčknout dovnitř – tvar nemusí být
  vypouklý. Enter nebo ikona kladiva stavbu položí, Esc návrh zahodí (návrh Clauda).
- **Ohyb** nesmí být ostřejší než nejmenší poloměr druhu (tabulka níž) a obvod se nesmí křížit –
  takové místo zčervená a stavbu nejde položit (návrh Clauda; oblouk místo ostrého rohu jako
  všude ve hře).
- **Plocha** uvnitř obvodu nejméně 900 m² – jako dřív 2 × 2 čtverce (návrh Clauda).
- **Sráz:** hradba nestojí na srázu, který nepřejde vojsko (neprůchodný svah – paths.md, Cena
  chůze; landscape.md – Sráz je skála). Martin 21. 12. 2026: „Čára, která povede terénem tak, že
  by tam hradba nešla postavit, se ohne - to se bude hodit třeba přistavbě hradeb na sklaních
  ostrozích.“; Martin 22. 12. 2026 k nedodělkům: „DOlaď ty věci co zbývají“. Jak (návrh Clauda, 22. 12. 2026): sráz se měří stejně jako v mřížce, po které chodí vojsko (buňka 2,5 m se spádem
  nad mez neprůchodného svahu – žádné nové číslo); žádná taková buňka nesmí ležet středem ve
  vyhrazeném pásu hradby. Platí tam, kde hradba zabírá novou zem – nový obvod i čára a úsek
  vedený jinudy; důvod u kurzoru „Na srázu hradba stát nemůže.“ a buňky srázu červeně. Konec
  otevřené čáry se o sráz opírá (Opevnění opřené o terén níž) – hradba končí před ním. Návrh
  obvodu se srázu vyhne stejně jako vodě: zvětší odstup. Stojící hradby se zpětně nehlídají –
  kontrola je jen při umístění a vylepšení stojícího úseku sráz nehlídá (nová hradba má celý
  vyhrazený pás zkontrolovaný od založení).
- **Místo problému:** návrh Clauda: místo problému se při kreslení ukáže červeně – kroužek kolem
  zatarasené branky, obrys obydlí v pásu, políčka vody a čtverce jiného opevnění; pravidla se
  nemění, hráč jen vidí, co přesně je špatně.
- **Pás opevnění** leží uvnitř obvodu podél křivky – křivka je jeho vnější okraj (návrh Clauda),
  takže mimo ni se nic nemění:

  | Druh                           | Šířka pásu                            | Vyhrazený pás (dovnitř / ven) | Nejmenší poloměr ohybu |
  | ------------------------------ | ------------------------------------- | ----------------------------- | ---------------------- |
  | polský plot                    | 1 m                                   | 8 / 7 m                       | 1,25 m (jako pozemek)  |
  | palisáda                       | 1,5 m                                 | 8 / 7 m                       | 3 m                    |
  | val s příkopem (i s nástavbou) | 10 m – příkop 4 m vně, val 6 m u paty | 15 / 0 m                      | 8 m                    |

  Poloměr se měří na vnějším okraji v obou směrech ohybu; kde je ohyb ostřejší, než šířka pásu
  dovolí, sejde se vnitřní okraj pásu do rohu (návrh Clauda). Pás a ohyb nových druhů a hradby na
  valu (8. 11. 2026) – [Druhy a postup vylepšení](#druhy-a-postup-vylepšení).

- **Vyhrazený pás** – Martin 12. 12. 2026: „**Ano, stavba opevnění ať je rovnou tak široká, aby
  se tam vešly všechna pozdější vylepšení i když polský plot nebo palisáda jsou na začátku
  tenké**“. Důvod: navržená palisáda vedla u dvorce těsně podél plotu dvora a ochoz (pás 5,5 m)
  pak na tom úseku nešel postavit („Opevnění nevede přes obydlí.“). Opevnění každého druhu proto
  od začátku zabírá pás, do kterého se vejde nejširší stav, kam se úsek vylepšením dostane – čísla
  se odvozují z pásů druhů, nová nejsou (návrh Clauda):
  - **hradba bez valu** (plot, palisáda, s ochozem, roštová, komorová): dovnitř 8 m – komorová
    hradba, nejvyšší stupeň, jde z každého; ven 7 m – val s příkopem doplněný vně (příkop 4 m
    a vnější svah 3 m). Totéž úsek, kterému už val vně doplnili;
  - **val s příkopem** (val na křivce, i s hradbou na koruně): dovnitř 15 m – komorová hradba na
    valu; ven nic – val už stojí, vně se nic nedoplňuje. Obě geometrie se nesčítají: hradba bez
    valu na korunu nevyleze a pod val na křivce se vně nic nedoplní.
  - **Kde platí:** kontrola nového opevnění (krajina sídla, voda, stavby, skalní výchoz,
    posvátný dub a háj i dotyk s jiným opevněním – v celém vyhrazeném pásu, i vně křivky), návrh
    obvodu (odstup) a místo pro jiné stavby: do vyhrazeného pásu stojícího nebo stavěného úseku
    se nepostaví obydlí, pozemek, dílna, ohrada, humno, modla, svatyně, kostel, lom, milíř,
    zemnice uhlíře, molo ani most. Pole, sady a vinice smějí jako dosud – širší hradba či val
    vezme jejich díly, až se staví.
  - **Úsek vedený jinudy a znovupostavení mezery** jsou stavba opevnění, takže podle Martinovy
    věty taky zaberou vyhrazený pás (návrh Clauda): nová trasa od brány k bráně i mezera stavěná
    znovu se kontrolují celým vyhrazeným pásem hradby, kterou hráč staví (hradba bez valu – 8 m
    dovnitř, 7 m ven; v mezeře valu taky, mezera dostane hradbu bez valu), jen v kusech, které se
    staví. Úsek vedený těsně podél obydlí tak ukáže u kurzoru „Opevnění nevede přes obydlí.“
    Po dobu stavby kus zabírá vyhrazený pás jiným stavbám, hotový stojí jako ostatní úseky.
    Zbořená mezera, na které nic neběží, místo neblokuje – hráč ji zbořil schválně.
  - **Neplatí pro chůzi a scénu:** chodci, vozy a stáda se řídí skutečně stojící hradbou, scéna
    kreslí jen ji; překážky (stromy, keře, kameny) se kácí jen v pásu, jak se staví, a paseka
    v lese má šířku stojícího úseku.
  - **Vylepšení stojícího úseku (ochoz, roštová, komorová), nástavba valu a doplnění valu vně**
    se kontrolují dál jen pásem cílové hradby (návrh Clauda): stavby, které u starších vsí ve
    vyhrazeném pásu už stojí, zůstanou a vylepšení u nich selže jako dřív.

- **Délka obvodu** = délka křivky – jedno číslo pro všechny druhy, hráč ho vidí u kurzoru (návrh
  Clauda).
- **Kudy pás smí** (návrh Clauda): louka, křoviny a les (stromy a keře v pásu se pokácí jako
  u stavby v lese – klády na hromadu, [population.md](population.md) – Stavba v lese). Plot
  a palisáda smějí po okraji čtverců pole a sadu – stojí na mezi, díl zůstane. Val s příkopem díl
  pole nebo sadu pod sebou vezme ([pole](fields.md) – Pole jako krajina). Pás **nesmí** přes obydlí
  s pozemkem, dvorec, dílnu, hřbitov, ohradu, humno, obilnou jámu, modlu, svatyni, posvátný dub
  a háj ani přes vodu – důvod u kurzoru. Stavby uvnitř plochy zůstanou, jak jsou, a hráč smí
  stavět dál uvnitř i vně.
- **Víc opevnění v jedné vsi** smí, ale pásy se nesmějí protínat ani dotýkat a jedno nesmí ležet
  uvnitř druhého (návrh Clauda – předhradí Později).
- **Úseky:** obvod se dělí na stejně dlouhé úseky asi po 15 m – délka ÷ zaokrouhlený počet
  (návrh Clauda). Úsek je jednotka stavby, stáří, přestavby i průlomu.
- **Celý obvod blokuje od zahájení stavby** (Martin 6. 11. 2026: „Ať celý obvod blokuje už od
  zahájení.“): od položení stavby chodci, vozy ani stáda pásem neprojdou – ani rozestavěným
  úsekem, ani úsekem na 0 % –, jen branou. Pás má šířku druhu, jak bude postaven; vylepšení plotu
  na palisádu blokuje od zahájení pásem palisády. Průchozí zůstává mezera po úplném chátrání
  (stav 0 – Životnost a oprava) a průlom (Prolomení); zrušená stavba nehotové úseky odstraní
  a ty přestanou blokovat (Cena a stavba). Návrh Clauda: síť cest se tak přepočítá jen se změnou
  obvodu, bran, mezer a průlomů – ne s každým dokončeným úsekem.

### Brány

- **Vzniknou samy**, kde obvod protne cestu (Martin 3. 11. 2026) – pevnou cestu, vozovou cestu
  a zemskou stezku; pěšiny se přizpůsobí a povedou nejbližší branou (návrh Clauda – pěšiny se
  mění den po dni, brána podle nich by putovala). Cesta postavená přes hotové i rozestavěné
  opevnění dostane bránu taky (návrh Clauda; rozestavěné blokuje od zahájení – Obvod).
- **Hráč přidá další** kliknutím na obvod (Martin 3. 11. 2026); nejvýš jedna brána na úsek
  (návrh Clauda). Klik platí do šířky pásu (nejméně 2 m) od vnějšího okraje; brána je rovná 4 m
  tětiva křivky se středem v průsečíku s cestou (návrh Clauda).
- Obvod, který žádnou cestu neprotne, dostane jednu bránu v úseku nejblíž dvorci, bez dvorce
  nejblíž středu obydlí (návrh Clauda).
- Brána je **4 m** široká – projde vůz se spřežením (návrh Clauda) –, je z prken a **nic navíc
  nestojí**: prkna nahradí kůly, které by v bráně stály (návrh Clauda).
- Zrušit bránu zatím nejde (návrh Clauda).
- **Víc bran = pohodlnější cesty, slabší obrana** (Martin 3. 11. 2026) – každá brána je místo,
  kudy se útočník dostane dovnitř rychleji (Prolomení).
- **Prosekat, vypálit, klešťová brána a věž** (Martin 8. 11. 2026) – [Hradby a obrana –
  Brány](#brány).
- **Zavřít a otevřít** – bránu zavírá hráč, nebo správce při varování (Martin 12. 12. 2026) –
  [Kdo zavírá bránu](#kdo-zavírá-bránu-martin-12-12-2026).

## Obrana

**Nahrazeno 8. 11. 2026** – násobek obrany zrušen (Martin: „Ta mechanika musí fungovat
jinak.“), nový model je v [Obrana bez násobku](#obrana-bez-násobku). Z tohoto oddílu platí jen
nepřeškrtnuté věty.

- ~~**Násobek síly obránců** (Martin 3. 11. 2026 – „ok“): polský plot × 1,25, palisáda × 2, val
  × 1,5, val s plotem × 2, val s palisádou × 3.~~ **Útočník projde jen branou, nebo opevnění musí
  napřed prolomit** (trvá) – nově i přelézt (žebříky).
- ~~**Jak násobek působí** (návrh Clauda): obránce uvnitř obvodu proti útočníkovi vně má × 1,5
  (zná místo) × násobek úseku; zásah `10 × síla útočníka ÷ násobek`; tabulka násobků.~~ Útočník,
  který je už **uvnitř obvodu**, bojuje s obránci jako u domů – opevnění mu nepřekáží.
- **Mezera** – rozestavěný úsek, úsek shnilý na nulu nebo průlom – je průchod jako otevřená
  brána: útočník jí projde bez prolamování ~~a obránci v ní mají jen násobek sousedních úseků~~
  (návrh Clauda). Rozestavěné opevnění tak brání jen tam, kde už stojí.
- ~~**Brány se zavřou**, když je první útočník do 30 m od brány~~ (nahrazeno 12. 12. 2026 – bránu
  zavírá hráč nebo správce, [Kdo zavírá bránu](#kdo-zavírá-bránu-martin-12-12-2026)); kdo do
  útočiště nedoběhl dřív než útočník k bráně, zůstane venku (návrh Clauda). ~~Zavřená brána brání
  s násobkem svého úseku~~ – slabá je jen v tom, že se prolomí rychleji (Martin 3. 11. 2026:
  „obránci ji zavřou a brání“).
- ~~**Násobek podle stavu** (návrh Clauda): úsek bez valu `1 + (násobek − 1) × stav`, úsek valu
  podle výšky.~~ Nahrazeno: stav úseku násobí čas prolomení, výška valu zpomalení a únavu
  ([Obrana bez násobku](#obrana-bez-násobku)).

### Postoje vsi s opevněním

Postoje nastavuje hráč dopředu jako dnes ([válka](war.md) – Obránci). Opevnění je pro všechny
tři **úkrytem bližším než les** a liší se jen ti, kdo se do něj nevejdou nebo nestihnou doběhnout
(návrh Clauda):

- **Bránit se** – lidé do útočiště, muži 16–44 let na obvod a k branám; kdo zůstal venku, brání
  se u domů jako dnes. Bod zlomu 45 % (válka).
- ~~**Vzdát se při přesile**~~ (zrušeno 14. 11. 2026) – ~~stejně, ale přesila se poměří s opevněním: skupina za opevněním se
  vzdá, je-li útočníků v dohledu víc než 1,5 × obránců × násobek opevnění (návrh Clauda;
  20 obránců za palisádou se vzdá až před 61 útočníky).~~ Nahrazeno 8. 11. 2026: skupina za
  opevněním se nevzdá, dokud útočník nestojí uvnitř obvodu, pak 1,5× jako u domů (návrh Clauda).
- **Raději utéct** (výchozí) – do útočiště místo do lesa (blíž, i s dobytkem); kdo se nevejde
  nebo nestihne, do lesa jako dnes. V útočišti už není kam utéct, takže muži uvnitř se brání;
  ~~při bodu zlomu 45 % unikne skupina branou odvrácenou od útočníka do lesa, je-li volná, jinak
  se vzdá (návrh Clauda).~~ Nahrazeno 9. 11. 2026: bod zlomu je chaos a probíjení rozkaz velitele
  ([Obrana bez násobku](#obrana-bez-násobku) 3 – Bod zlomu a probíjení).

### Útočiště

- **Bez pevného stropu** (Martin 3. 11. 2026 – „ok“): kdo stihne doběhnout, schová se i se
  zásobami a dobytkem, dokud je místo; **plocha z nakresleného obvodu**, 10 m² na člověka
  a 20 m² na kus dobytka (návrh Clauda); kdo se nevejde, zůstane venku.
- **Upřesnění (návrh Clauda):**
  - plocha útočiště = plocha uvnitř vnitřní hrany pásu; stavby uvnitř se neodečítají – 10 m² na
    člověka s nimi počítá;
  - kus dobytka = kráva, vůl, kůň (20 m²); ovce, koza a prase jsou čtvrt kusu (5 m²);
  - když místo dojde, mají přednost lidé, pak koně a voli, skot a nakonec drobný dobytek;
  - **zásoby:** domy uvnitř obvodu mají zásoby v bezpečí celé (podíl zásob vsi podle podílu
    lidí – jako kořist ve válce); lidé zvenku přinesou jako při útěku dospělý 25 kg, dítě 7–15
    let 10 kg; obilné jámy uvnitř obvodu útočník nehledá, dokud útočiště nedobude;
  - útočiště **drží**, dokud útočník neprolomí opevnění a obránci uvnitř nedojdou k bodu zlomu,
    nebo dokud vojsko neodejde z mapy (válka); dobyté útočiště je jako dobytá skupina domů (válka
    – Vzdaní, Kořist).
- **Příklad:** čtverec 4 × 4 čtverce (60 × 60 m) – za plotem ≈ 3 360 m² (336 lidí), za palisádou
  ≈ 3 250 m², za valem jen ≈ 1 600 m² (160 lidí, nebo 80 lidí a 40 kusů skotu) – val zabere
  pás 10 m, takže chce větší plochu.
- Hlad v útočišti a obléhání hladem – Později (Martin 3. 11. 2026).

## Cena a stavba

- **Cena na 100 m obvodu** (Martin 3. 11. 2026 – „ano“): polský plot 20 čd + 15 klád; palisáda
  ~~80 čd + 70 klád~~; val s příkopem 150 čd (jen hlína); plot nebo palisáda na valu jako samotné;
  vylepšení plotu na palisádu ~~80 čd + 70 klád~~ (plot nevrací nic). Cena roste s délkou úměrně –
  i rohy a brány se počítají délkou (návrh Clauda). Nahrazeno 8. 11. 2026: palisáda **300 čd
  komplet** (30 h na 1 m, Martin), 70 klád; plot 35 čd komplet (20 čd + kácení); nové druhy
  a kámen – [Cena](#cena) (implementováno 8. 11.). Příklady palisády níž počítají s cenou z 3. 11.
- **Příklady** (návrh Clauda – zaokrouhleno):

  | Plocha               | Druh     | Délka   | Cena                | Pro srovnání                                  |
  | -------------------- | -------- | ------- | ------------------- | --------------------------------------------- |
  | 4 × 4 čtverce (60 m) | plot     | ≈ 238 m | ≈ 48 čd + 36 klád   | práce méně než zemnice, dřevo ≈ 2 polozemnice |
  | 4 × 4 čtverce        | palisáda | ≈ 235 m | ≈ 188 čd + 164 klád | práce ≈ polozemnice, dřevo ≈ 9 polozemnic     |
  | 4 × 4 čtverce        | val      | ≈ 226 m | ≈ 340 čd            | ≈ 1,5 polozemnice                             |
  | 6 × 6 čtverců (90 m) | palisáda | ≈ 355 m | ≈ 284 čd + 248 klád |                                               |

- **Hráč staví kdy chce** (`CLAUDE.md`): zablokovat smí jen cena předem – klády na hromadě
  a dospělé stromy k mání v krajině sídla musí pokrýt klády celé stavby (jako u obydlí –
  [les](forest.md)); práce se nečeká, jen trvá.
- **Po úsecích** (Martin 3. 11. 2026: „stavba postupně po úsecích jako ostatní stavby“): stavba
  bere ze společné práce vsi rovným dílem s ostatními stavbami ([population.md](population.md) –
  Práce); práce jde do úseků jeden po druhém, od brány nejblíž dvorci po směru hodin (návrh
  Clauda). Hotový úsek stojí a ve scéně je vidět hned; obvod brání celý, až je hotový celý
  (do té doby jsou nehotové úseky mezery – Obrana). Chůzi ale celý obvod blokuje od zahájení
  (Obvod – Martin 6. 11. 2026).
- **Dřevo** (návrh Clauda – jako obydlí, forest.md): napřed klády z hromady, zbytek se vyhradí
  mezi nejbližšími dospělými stromy a pokácí jako první část práce úseku; stromy v pásu se kácejí
  vždy a jejich klády jdou do stavby.
- **Robota vazalů** ([vazalství](vassalage.md) – Lidé a robota): lidé na robotě pracují v pánově
  vsi jako ostatní vesničané a jí z jejích zásob (Martin 2. 11. 2026). Návrh Clauda: jejich práce
  jde **napřed do rozestavěného opevnění** vsi (veřejná stavba), co zbude, do společné práce.
  Dávky klád od vazalů jdou na hromadu a sníží, co se musí kácet. Pán si robotu vyjedná ve
  vazalství (člověkodni za rok).
- **Zrušení rozestavěné stavby** jako u ostatních staveb (population.md – Zrušení rozestavěné
  stavby): hotové úseky zůstanou stát, nehotové zmizí a obvod je otevřený (návrh Clauda) –
  nehotové úseky přestanou blokovat chůzi.

## Životnost a oprava

Martin 3. 11. 2026 – „ok“: polský plot ≈ 15 let, palisáda ≈ 20 let (kůly hnijí); val nehnije,
bez údržby se za 50 let sníží a jeho násobek obrany klesne na polovinu; oprava **přestavbou jako
ostatní stavby**. Bez násobku (8. 11. 2026) klesne na polovinu přínos valu – zpomalení a únava;
nové druhy a roční údržba po úsecích – [Životnost a údržba](#životnost-a-údržba).

- **Stáří po úsecích** (návrh Clauda): každý úsek stárne od svého dokončení. Na konci životnosti
  ho **obyvatelé sami přestaví** jako dožilé obydlí ([population.md](population.md) – Chátrání
  a přestavba) – za cenu nového úseku (práce i klády; shnilé kůly nic nevracejí) ze společné
  práce. Během přestavby úsek stojí a brání. Rozhoduje jen stáří; hráč o tom nerozhoduje
  a u hráčova opevnění to platí stejně.
- **Plot a palisáda hnijí, i když se kolem chodí** (Martin – „kůly hnijí“) – na rozdíl od
  obydleného domu, který opravy drží (návrh Clauda). Nemá-li ves na přestavbu dřevo, úsek stojí
  za životností dál, ale **chátrá**: stav klesá rovnoměrně ze 100 % na nulu za 5 let a ~~násobek~~
  čas prolomení s ním (Obrana bez násobku); na nule je z úseku mezera. Přestaví se, až bude dřevo (návrh Clauda).
- **Val** (návrh Clauda): údržba **2 čd na 100 m ročně** ze společné práce hned po opravách
  obydlí; když na ni práce nestačí, nedodělek se neodkládá a val se o jeho podíl sníží – za 50
  let bez údržby výška klesne na 0,5 ~~a násobek valu z 1,5 na 1,25. „Polovina“ z Martinovy
  odpovědi je polovina přínosu valu (× 1,5 → × 1,25), ne polovina násobku – × 0,75 by obránce
  oslabil.~~ a s ní zpomalení a únava (Obrana bez násobku, 8. 11. 2026). Výšku vrátí jen **obnova valu** – obyvatelé ji sami udělají, když výška klesne pod
  0,75, za polovinu ceny valu (vyhloubit příkop a navršit).
- **Průlom** z války (Prolomení) obyvatelé přestaví sami **přednostně** před ostatními stavbami
  vsi, jakmile cizí vojsko odejde z mapy (návrh Clauda).
- **Opuštěná ves** (všichni pryč) – nikdo nepřestavuje ani neudržuje: plot a palisáda chátrají za
  životností, val se snižuje ([opuštěné stavby](abandonment.md)).

## Prolomení

Martin 3. 11. 2026 – „ok, zkusíme to takhle a uvidíme“: podle síly opevnění a počtu mužů – brána
v plotu hned, brána v palisádě sekerami za pár herních hodin, palisáda mimo bránu za ≈ den
(podhrabání, vysekání), val se zdolá útokem do kopce (proto násobek obrany). Od 8. 11. 2026
doplňuje a mění [Přechod hradby](#přechod-hradby-návrh-clauda) – žebříky, oheň, odkopání,
podkop, zasypání; řádky tabulky níž platí dál.

| Místo                                 | Práce (mužohodin) | 4 muži        | Skutečný čas se 4 muži |
| ------------------------------------- | ----------------- | ------------- | ---------------------- |
| brána polského plotu i závora ve valu | 0                 | hned (Martin) | hned                   |
| polský plot mimo bránu                | 2                 | ≈ ½ h         | ≈ 2 s                  |
| brána palisády (i na valu)            | 12                | ≈ 3 h         | ≈ 11 s                 |
| palisáda mimo bránu (i na valu)       | 96                | ≈ 1 den       | ≈ 86 s                 |

Čísla jsou návrh Clauda podle Martinových slov; herní hodina ≈ 3,6 s skutečného času (válka
počítá po taktech, 344 taktů = 1 herní den).

- **Nejvýš 4 muži na jedno místo** (brána nebo 4 m zdi); víc mužů prolamuje víc míst najednou
  (návrh Clauda). Prolamující muži nebojují ~~a obránci za opevněním na ně útočí s násobkem~~;
  zasáhnout je smí jen obránce, který na ně dosáhne (Obrana bez násobku – 8. 11. 2026).
- **Průlom** je 4 m široký a je to mezera (Obrana) – útočník jím projde dovnitř. Po odchodu vojska
  zůstane jako úsek se stavem 0, než ho obyvatelé přestaví (Životnost a oprava).
- **Val** se neprolamuje (Martin – útok do kopce): útočník přejde příkop a val kdekoli
  **čtvrtinovým tempem** (pás 10 m) ~~a celou dobu ho obránci na koruně zasahují s násobkem valu~~
  (návrh Clauda) – zasahují ho jen ti, kdo na něj dosáhnou, a po přechodu je unavený (8. 11. 2026). Val bez nástavby má v bráně jen závoru z kůlů. U valu s plotem nebo palisádou
  musí útočník napřed na val a pak prolomit plot nebo palisádu na koruně.
- **NPC velitel** ([válka](war.md) – NPC velitel, návrh Clauda): u opevněné vsi zaútočí na
  nejslabší místo – mezeru, jinak bránu s nejkratším prolomením. ~~Je-li odhad síly vojska menší
  než 1,5 × síla obránců v dohledu × násobek opevnění, opevnění nenapadne~~ – vezme, co je venku
  (dobytek a domy mimo obvod), a odejde. Nahrazeno 8. 11. 2026: volí nejrychlejší postup včetně
  žebříků a ohně a napadne při 1,5 × síle obránců, trvá-li postup nejvýš 1 herní den (Obrana bez
  násobku).
- **Obléhání hladem** – Později (Martin 3. 11. 2026).

## Správce

- Martin 3. 11. 2026: „**Opevnění je stavba jako každá jiná, takže usoudí-li správce, že by ho
  ves mít měla, postaví ho**“ – rozhoduje jako o ostatních stavbách: hodnota proti ceně (návrh
  Clauda: hrozba z války a cizích vojsk poblíž zvedá hodnotu).
- **Krok v rozhodovacím pořadí** (návrh Clauda – [správce](steward.md), Rozhodovací pořadí): nový
  krok **Opevnění** po posvátných místech, před cestami; mimo setí a žně; v režimu Růst a Obnova,
  v Nouzi ne. Nová stavba, vylepšení plotu na palisádu i nástavba na valu.

### Hrozba – jak se počítá (návrh Clauda)

Hrozba vsi `H` (0–1) je odhad, jak pravděpodobný je nájezd v příštím roce. Skládá se ze
**signálů**, které ves dostane jako vnější události ([válka](war.md) – Pro implementaci),
a každý signál slábne s poločasem **10 herních let** (≈ 3,7 skutečného dne):

| Signál                                                             | Váha | Slábne                  |
| ------------------------------------------------------------------ | ---- | ----------------------- |
| nájezd na tuto ves                                                 | 1    | od dne nájezdu          |
| nájezd na jinou ves rodu do 3 políček                              | 0,5  | od dne nájezdu          |
| cizí vojsko spatřené na mapě vsi nebo na sousedním políčku         | 0,3  | od dne, kdy ho spatřili |
| rod je ve válce a nepřítel má mapu do 5 políček (dokud válka trvá) | 0,5  | až od míru              |

- `H = min(1, Σ váha × ½^(stáří ÷ 10 let))`. Vlastní vojska a vojska pána a vazalů se
  nepočítají. Ves si pamatuje signály posledních 50 let.
- Rod bez válek a nájezdů má hrozbu 0 a správce opevnění nestaví – **než bude válka, nikdy**.
- **Přínos za rok** = ~~`H × ztráta nájezdu × (1 − 1 ÷ násobek)` – opevnění s násobkem 2 ušetří
  polovinu toho, co by nájezd vzal.~~ `H × ztráta nájezdu × ochrana` – ochrana podle druhu
  a obsazení ([Hradby a obrana – Správce](#správce), 8. 11. 2026).
- **Ztráta nájezdu** v kg obilí: kořist, kterou by vojsko odneslo (25 kg na muže, odhad 20 mužů,
  nejvýš zásoby vsi), dobytek venku (podle cen u sousedů – [obchod](trade.md)) a lidé – 10 %
  dospělých × práce dospělého za rok v obilí. Na člověkodny se převede kg za člověkoden
  z hodnoty čtverce pole (`squareValue`, správce – Kdy není kam).
- **Cena** = práce stavby + klády (práce kácení a svozu jako u cest) + u valu údržba za horizont.
- **Horizont** jako u posvátných míst: Růst 25 let, Obnova 5 let, nejvýš životnost druhu (plot
  15, palisáda 20 let; od 8. 11. 2026 i roštová 30, komorová 50 let).
- **Druh:** správce spočte přínos × horizont − cena pro plot, palisádu, val, val s plotem a val
  s palisádou (od 8. 11. 2026 i palisádu s ochozem, roštovou a komorovou hradbu, doplnění valu
  a vodní příkop – [Hradby a obrana – Správce](#správce)) a postaví nejlepší kladný; u stojícího
  opevnění počítá jen rozdíl vylepšení.
- **Obvod správce:** stejný návrh jako pro hráče – nejkratší hladký obvod kolem jádra vsi (Obvod);
  útočiště musí pojmout lidi a dobytek vsi + 20 % na růst, jinak správce zvětší odstup po 5 m
  (návrh Clauda). Brány jen samy na cestách.
- **Hráčovo opevnění** správce nemění ani nevylepšuje – staví a vylepšuje jen svá (`steward.built`,
  správce – Přestavba vlastních staveb); přestavbu dožilých úseků dělají obyvatelé u všech.

## Rozhraní (UI jako 0 A.D.)

Martin 3. 11. 2026 – „ok“: v katalogu staveb ikona opevnění → druh (plot / palisáda / val);
obvod se kreslí jako pole, cena u kurzoru roste s délkou; panel opevnění: délka, stav, brány,
tlačítka „Vylepšit na palisádu“ a „Postavit na valu plot / palisádu“.

- **Katalog** (návrh Clauda): ikona kůlů palisády je rozcestník jako u ohrad – kliknutí otevře
  tři druhy, druh ukáže návrh obvodu s body (Obvod), Esc rozcestník zavře.
- **Úprava návrhu:** obrys pásu s body, brány na cestách, **cena** (člověkodni, klády)
  a **útočiště** (ikona lidí s počtem, kolik se vejde) se mění s tažením bodů; důvod u kurzoru
  červeně: „Opevnění nevede přes obydlí.“, „Opevnění nevede přes vodu.“, „Ohyb je moc ostrý.“,
  „Obvod se nesmí křížit.“, „Opevnění se nesmí dotknout jiného.“, „Chybí 40 klád.“ (návrh
  Clauda) – Martin 3. 11. 2026 schválil kreslení „jako pole“, které tahle úprava nahrazuje.
- **Panel opevnění** (výběr dvojklikem na obvod – Martin 8. 11. 2026): ikona druhu, délka (m), stav
  (nejslabší úsek v %, oranžově úseky za životností), brány (počet), útočiště (lidé a dobytek),
  ~~násobek obrany (štít s číslem)~~ (8. 11. 2026: ikony postupů útočníka a obsazení – [Rozhraní a
  scéna](#rozhraní-a-scéna)), průběh stavby; tlačítka „Vylepšit na palisádu“ (u plotu),
  „Postavit na valu plot“ a „Postavit na valu palisádu“ (u valu) – zašedlé s důvodem u kurzoru
  („Chybí 120 klád.“, „Stavba už běží.“); ikona brány – další klik na obvod přidá bránu.
- **Úseky** ([demolition.md](demolition.md) – Opevnění; Martin 8. 11. 2026: „Hradba bude fungovat
  podobně jako cesta – bude rozdělena na jednotlivé úseky mezi bránami. Hráč pak bude moci každý
  z těch úseků zbořit nebo vylepšit.“): klik na obvod vybere úsek mezi branami – hradbu od okraje
  brány po okraj další brány, kde hráč klikl – a zvýrazní se přesně jeho pás (křivka a šířka pásu
  druhu); panel úseku: délka úseku, díly (hotové / všechny), stav nejslabšího dílu (oranžově za
  životností), stáří nejstaršího dílu a ikona Zbořit (popisek: práce a klády zpět, u valu napřed
  nástavba, pak srovnat val), zašedlá s důvodem („V úseku stojí jen brána – brány zůstávají.“,
  „Úsek už je zbořený.“, „Stavba už běží.“). Ve scéně se úsek rozebírá jako staveniště pozpátku,
  zbořený díl je mezera (návrh Clauda). ~~Vylepšit po úsecích – později.~~ Vylepšit po úsecích –
  [Druhy a postup vylepšení](#druhy-a-postup-vylepšení) (8. 11. 2026).
- **Výběr brány, úseku a celé hradby** (Martin 8. 11. 2026: „nemůžu označit brány tak jako
  křižovatky u cesty. Žluté označení nesedí s tvarem označené hradby. Na označeném úseku vidím
  parametry celé hradby. Chtěl bych označit celou hradbu včetně bran dvojklikem, tak jak je to
  u polí.“):
  - **brána** jde vybrat klikem jako křižovatka – klik do dosahu brány (pás brány a 0,75 m za
    jejím okrajem) má přednost před úsekem; zvýrazní se brána, panel: portrét „Brána plotu /
    palisády / valu“ podle druhu opevnění, stav a stáří dílu, ve kterém stojí, a ikona cesty, která
    branou vede (klik ji vybere) – návrh Clauda; zrušit bránu zatím nejde (Brány);
  - **úsek** začíná a končí na okraji brány, ne na hranici dílu – brána stojí uvnitř svého dílu,
    takže díl s branou patří napůl k sousednímu úseku (návrh Clauda); délka a stav dílů jsou jen
    úseku, parametry celé hradby (délka obvodu, brány, útočiště, ~~násobek~~, vylepšení celého
    opevnění) panel úseku neukazuje;
  - **dvojklik** na úsek nebo bránu vybere celou hradbu včetně bran – zvýrazní se celý pás obvodu,
    panel celého opevnění (Panel opevnění výš). Přidat bránu jde z panelu úseku i celé hradby
    (návrh Clauda).
  - ~~Zbořit úsek dál boří celé díly mezi díly bran (díly s branou zůstávají) – kus hradby mezi
    okrajem brány a koncem dílu brány zůstane stát (otázka na Martina, zda dělit díly u
    brány).~~ Rozhodnuto 8. 11. 2026 (Martin: „Hradba je hradba, brána je brána.“): zboření
    i vylepšení sahá přesně po okraj brány ([Druhy a postup vylepšení](#druhy-a-postup-vylepšení)).
- **Minimapa:** obvod čarou v barvě druhu (návrh Clauda).
- Slova jen v popiscích (`Tooltip`), žádná výjimka z pravidla.

## Ve scéně

Martin 3. 11. 2026 – „ok“: polský plot jako dnešní ploty pozemků (kolem celé vsi); palisáda –
svislé zašpičatělé kůly ≈ 3,5 m, brána z prken; val – hliněný násep s příkopem před ním, zaroste
trávou; stavba postupně po úsecích jako ostatní stavby.

Podrobnosti (návrh Clauda):

- **Polský plot** – tentýž pletený plot jako u pozemků a hřbitova (jeden pro celou hru), kůly po
  obloucích; brána dvoukřídlá z proutí 4 m.
- **Palisáda** – kůly Ø ≈ 25 cm těsně vedle sebe (≈ 4 na metr), 3,5 m nad zemí, zašpičatělé;
  drobné rozdíly výšky a náklonu ze seedu úseku (stejné při každém kreslení); brána dvoukřídlá
  z prken s trámem nahoře.
- **Val** – násep 6 m u paty a 2 m vysoký, vně příkop 4 m široký a 1,5 m hluboký; čerstvá hlína
  zaroste trávou za 2–3 roky; plot nebo palisáda na koruně. V bráně valu průchod se závorou.
- **Stavba po úsecích:** plot – kůly, pak větve (jako plot pozemku); palisáda – vykopaný žlab,
  kůly přibývají od brány; val – příkop se prohlubuje a val roste; u rozestavěného úseku pracují
  vesničané (rýče, nošení kůlů).
- **Vytyčení od 0 %** (Martin 6. 11. 2026: „Ať je obvod nějak vyznačen, stejně jako u staveb – ať
  hráč může rozkliknout opevnění, které má zatím 0 %.“): od zadání je celý obvod nehotových úseků
  vytyčený kolíky a provázkem jako staveniště obydlí, hřbitova a sadu – po čáře plotu či
  palisády (vylepšení – čára palisády vedle plotu), u valu po vnějším okraji příkopu a po patě
  valu; mezery bran zůstanou volné. Kde už se na úseku pracuje, vytyčení ustoupí (návrh Clauda).
  Klik na obvod vybere opevnění i na 0 % – panel ukáže průběh stavby.
- **Stáří:** kůly šednou a tmavnou, ke konci životnosti se naklánějí, za ní řídnou do mezer; val
  se snižuje a zaobluje. ~~Brány v míru otevřené, při nájezdu zavřené~~ – brány, jak je hráč nebo
  správce nechal (12. 12. 2026 – [Kdo zavírá bránu](#kdo-zavírá-bránu-martin-12-12-2026)); průlom
  – vyvrácené kůly, rozsekaná brána.
- **Grafika:** vlastní modely v Blenderu (CC0) jako díly pleteného plotu – kůly musí jít po
  obloucích v instancích; 0 A.D. má palisády (CC BY-SA 3.0, Wildfire Games) jako předlohu nebo
  náhradu. Zdroj každého souboru do `LICENSES.md` vedle modelů.

## Čísla (návrh – do `rules-fortifications.ts`, `FORTIFICATIONS`)

| Co                                    | Číslo                                                                                        | Kdo           |
| ------------------------------------- | -------------------------------------------------------------------------------------------- | ------------- |
| ~~Násobek opevnění~~                  | ~~plot 1,25; palisáda 2; val 1,5; val s plotem 2; s palisádou 3~~ – zrušeno 8. 11.           | Martin 3. 11. |
| ~~Obránce za opevněním~~              | ~~× 1,5 (zná místo) × násobek opevnění~~ – zrušeno 8. 11.                                    | návrh Clauda  |
| Cena na 100 m                         | plot 20 čd + 15 klád; palisáda ~~80~~ ~~300~~ 430 čd komplet + 200 (8. a 9. 11.); val 150 čd | Martin 3. 11. |
| Vylepšení plotu na palisádu           | ~~80 čd~~ cena palisády + 200 klád na 100 m (9. 11.), plot nevrací nic                       | Martin 3. 11. |
| Životnost                             | plot 15 let, palisáda 20 let                                                                 | Martin 3. 11. |
| Chátrání za životností bez dřeva      | stav 100 → 0 % za 5 let                                                                      | návrh Clauda  |
| Val bez údržby                        | za 50 let výška 0,5, ~~násobek 1,5 → 1,25~~ přínos valu na polovinu                          | Martin 3. 11. |
| Údržba valu                           | 2 čd na 100 m ročně; obnova pod 0,75 za ½ ceny                                               | návrh Clauda  |
| Útočiště                              | 10 m² na člověka, 20 m² na kus (ovce, koza, prase čtvrt)                                     | návrh Clauda  |
| Pás                                   | plot 1 m, palisáda 1,5 m, val 10 m (příkop 4, val 6)                                         | návrh Clauda  |
| Vyhrazený pás                         | hradba 8 m dovnitř a 7 m ven, val 15 m dovnitř (12. 12. 2026, Obvod – Vyhrazený pás)         | Martin        |
| Vyhrazený pás úseku jinudy a mezery   | stavba znovu i nová trasa celým vyhrazeným pásem hradby, jen v kusech, které se staví        | návrh Clauda  |
| Nejmenší poloměr ohybu                | plot 1,25 m, palisáda 3 m, val 8 m (na vnějším okraji)                                       | návrh Clauda  |
| Odstup návrhu od jádra                | šířka vyhrazeného pásu + 3 m; správce po 5 m víc, nevejde-li se útočiště                     | návrh Clauda  |
| Body obvodu                           | nejvýš ≈ 15 m od sebe, nejméně 4                                                             | návrh Clauda  |
| Úsek                                  | stejně dlouhé, ≈ 15 m                                                                        | návrh Clauda  |
| Plocha                                | nejméně 900 m²                                                                               | návrh Clauda  |
| Brána                                 | 4 m, nic navíc nestojí, nejvýš 1 na úsek                                                     | návrh Clauda  |
| ~~Brány se zavřou~~ – útočiště        | útočník do 30 m od brány dřív než uprchlík – ten zůstane venku (12. 12. 2026)                | návrh Clauda  |
| Prolomení (mužohodin)                 | brána plotu 0, plot 2, brána palisády 12, palisáda 96                                        | návrh Clauda  |
| Na jedno místo prolomení              | nejvýš 4 muži, průlom 4 m                                                                    | návrh Clauda  |
| Val útokem                            | čtvrtinové tempo přes pás                                                                    | návrh Clauda  |
| Hrozba – váhy signálů                 | nájezd 1; ves rodu do 3 políček 0,5; vojsko 0,3; válka do 5 0,5                              | návrh Clauda  |
| Hrozba – poločas, paměť               | 10 herních let, 50 let                                                                       | návrh Clauda  |
| Ztráta nájezdu pro správce            | 20 mužů × 25 kg, 10 % dospělých                                                              | návrh Clauda  |
| Horizont správce (`rules-steward.ts`) | Růst 25 let, Obnova 5 let, nejvýš životnost; Nouze ne                                        | návrh Clauda  |
| Útočiště správce                      | lidé a dobytek vsi + 20 %                                                                    | návrh Clauda  |

Změna čísla = i text v tomto návrhu (`CLAUDE.md`). Čísla nových druhů, přechodu hradby a obrany
bez násobku (8. 11. 2026) – [Čísla hradeb](#čísla-hradeb-návrh--do-fortifications).

## Pro implementaci (poznámky, ne kód)

- **Obvod z bodů (Martin 7. 11. 2026, nahrazuje čtverce):** obvod nese body, křivka přes ně
  i návrh hry (vypouklý obal jádra s odstupem) jsou deterministická geometrie jen z `det-math.ts`
  (žádné `Math.sin/cos/atan2`) – křivku navzorkovat do lomené čáry s krokem ≈ 1 m a z ní počítat
  délku, plochu, pás, úseky, brány, blokování pro chůzi a scénu. Opevnění nakreslená po
  čtvercích se při načtení převedou jednou a idempotentně – body z jejich okraje se
  zakulacenými rohy, tvar zůstane (návrh Clauda). Ohyb se měří v měřítku nejmenšího poloměru
  druhu (kružnice přes body o ten poloměr po obvodu před a za místem) – hladká křivka přes body
  na přechodu z rovného kusu do oblouku krátce zakolísá a to se za ostrý ohyb nepočítá (návrh
  Clauda). Další odrážka popisuje původní verzi po čtvercích.
- **Jádro – tvar obvodu je deterministická geometrie** (počítá ho server i prohlížeč ze stejné
  funkce): nové `packages/game/src/domain/village/fortification/` – obvod z čtverců v mřížce
  (`SquareGrid`, `square-grid.ts`; sjednocení, zaplnění děr, souvislost), rovné úseky a oblouky
  rohů z dnešního `outlineRuns` / `fenceOutline` (`paths/entrances.ts` – plot ohrad a hřbitova)
  s poloměrem podle druhu, délka a plocha. **Jen `det-math.ts`** (π, odmocniny; ESLint glob pro
  deterministickou vrstvu rozšířit o `domain/village/fortification/**`). Cena podle délky jako
  `fence-cost.ts`.
- **Stav vsi:** nová volitelná část `VillageState.fortifications?: Fortification[]` (mřížka,
  čtverce, druh, nástavba, úseky se dnem dokončení, stavem a průlomem, brány, výška valu); starší
  vsi ji nemají a nic se nepřevádí. Stavba nový druh `'fortification'` v `ConstructionKind`
  (stavba, vylepšení, nástavba, přestavba úseku, obnova valu), práce po úsecích ve
  `simulate-build.ts`, dřevo jako `planDwellingWood` (vyhrazené stromy, `fellAsWorked`), přestavba
  dožilých úseků jako `decideRebuilds`, údržba valu v pořadí práce dne po opravách obydlí, robota
  hostů (`VillageState.guests` z plánu, Ú4.5) napřed do opevnění, zrušení v
  `cancel-construction.ts`. Kontrola umístění `placement-fortifications.ts` (tvary, zabraná půda,
  `PolygonIndex`). Čísla v `rules-fortifications.ts`.
- **Překážky stavby:** pás je zabraná půda (`TakenLand`) – vezme díly pole a sadu pod valem,
  pokácí stromy a keře v pásu; staveniště opevnění blokuje chůzi celým obvodem kromě bran od
  zahájení (Obvod – Martin 6. 11. 2026).
- **Chůze a cesty – brány v síti cest:** blokující úseky (stojící i staveniště běžící stavby –
  `segmentBlockKind`) do `villageFences` (`paths/fences.ts`) jako
  plot s pásem šířky druhu, brány jako buňky branky (`entranceCells` / `gateCells`) ve `fenceBand`
  (`network-grid.ts`); vozová síť (`wagonRoadGrid`, `wagon-road.ts`) stejnou funkcí – vůz projede
  jen branou; stáda na pastvu branou (`pastureHerds`); brány na průsečících obvodu s pevnou
  cestou, vozovou cestou a zemskou stezkou. Nový `WALK_VERSION`; **ves bez opevnění má síť pěšin
  bit po bitu stejnou** (zlatý otisk). Postavy ve scéně jdou po síti (`villager-plan.ts`), takže
  kudy chodí, se změní samo.
- **Válka:** `domain/village/fortification/defense.ts` – ~~násobek úseku podle stavu, násobek
  obránce proti útočníkovi podle poloh,~~ (8. 11. 2026 bez násobků – Hradby a obrana, Pro
  implementaci) kapacita a vstup do útočiště, práce prolomení; tažení
  dostane opevnění se stavem vsi při vstupu na mapu; pohyb vojska bere hotové úseky jako překážku
  s branami, mezerami a průlomy; průlom jde do vsi vnější událostí a obyvatelé úsek přestaví.
  Válka čísla opevnění neopakuje ([válka](war.md) – Opevnění).
- **Správce:** hrozba ze signálů ve volitelné části stavu (`VillageState.threats?`), signály
  vnější událostí ze schránky vsi; krok Opevnění v `steward-extras.ts`, obvod z plánu sídla
  (`steward-plan.ts`), horizonty v `STEWARD`.
- **Rozhraní a scéna:** záznam v katalogu `lib/build-items.ts` s druhy (`variants` jako ohrady),
  `BUILD_COSTS` podle délky, malování `field-painting.ts` s obrysem pásu, panel v
  `components/game/hud/selection/`; scéna – plot přes `WovenFenceRenderer`, palisáda a brány
  instancemi, val jako síť podél obvodu; příkop pod úrovní terénu potřebuje prořez terénu jako
  jáma obydlí (`pit-cut.ts` – dnes pole obdélníků v uniformu, na dlouhý pás nestačí; terén má 15
  samplerů) – úloha scény zvolí cestu měřením (vzdálenost od úseček obvodu v záběru, nebo maska).
  Kreslí se jen při změně; kůly ořezem po čtvercích.
- **Testy:** zlaté délky a plochy (rohy, natočená mřížka, díry), cena podle délky a vylepšení,
  stavba po úsecích „po kouscích“ (1, 3, 10 dní + zbytek = vcelku), staré vsi beze změny (JSON
  i síť pěšin), brány v síti pěšin i vozů, stáří a přestavba úseků, val bez údržby, ~~násobky podle
  tabulky a stavu~~ (8. 11. 2026: časy přechodu, souboj u žebříku, obsazení), útočiště (kapacita, pořadí, zásoby), časy prolomení, správce (hrozba 0 –
  nestaví; s hrozbou vybere druh a obvod).

### Opevnění opřené o terén (Martin 2. 12. 2026)

Martin 2. 12. 2026 – na otázku, jestli má jít hradba postavit jen přes šíji, s konci opřenými
o neprůchodný svah nebo o řeku: „Ano, samozřejmě“. Vojsko neprojde řekou bez brodu („Samozřejmě.
Sám jsi řekl, že vojsko přes řeku neprojde“) ani neprůchodným svahem (landscape.md – Sráz je
skála; „Pěšina by na takovém svahu neměla jít postavit. Takže ani vesničané ne“).

- Hradba nemusí být uzavřený obvod: smí začínat a končit na neprůchodném svahu nebo u řeky bez
  brodu; ves je chráněná, když ji hradba spolu s neprůchodným terénem uzavře. Brod se uzavírá
  hradbou (návrh Clauda).
- Hodnotu tohoto pravidla pro prémiové krajiny (ušetřená hradba) počítá kalibrace
  (premium-landscapes.md – Kalibrace, Obrana plošiny).
- Návrh, jak hráč takovou hradbu kreslí, jak ji správce volí a jak vojsko hledá cestu, přijde
  zvlášť ke schválení.
- **Před spuštěním** (Martin 19. 12. 2026 – na otázku, jestli hradbu přes šíji dodělat před
  1. 1. 2027, nebo po něm: „2“ = dodělat před spuštěním; kalibrace prémiových krajin ji počítá
        od roku 500).
- **Kreslení: otevřená čára od srázu k srázu** (Martin 21. 12. 2026 – ze dvou cest, uzavřený
  obvod s úseky zadarmo na terénu, nebo otevřená čára, vybral „2“). Hráč klade body přes šíji,
  konce leží na neprůchodném svahu nebo u řeky bez brodu; co je uvnitř, dopočítá hra.
- **Neuzavřená hradba postavit jde, jen nechrání** (Martin 21. 12. 2026 – „1“): hráč staví, kdy
  chce; při kreslení hra u kurzoru ukáže, že ves uzavřená není, a zvýrazní místo, kudy se dá
  projít. Dokud mezera zůstane, vojsko jí projde a útočiště nefunguje. Plošina se dvěma šíjemi
  dostane dvě čáry a chránit začnou, až stojí obě.
- **Úzké mezery mezi srázy vojsko neprojde** (Martin 22. 12. 2026 – na otázku „Mají se úzké
  mezery mezi sousedními srázy, kudy dnes projde jen jeden muž, zavřít už v terénu, takže tudy
  vojsko neprojde a hradba tam není potřeba?“: „Ano“). Překážkou pro vojsko, výjezd, výpravu
  i karavanu a oporou hradby je tak sráz **včetně těchto mezer**; hradba v mezeře stát nemůže
  (jako na srázu), konec čáry se o ni opírá.
  Přesná definice (návrh Clauda, 22. 12. 2026): terén pochodu má buňky 2,5 m. Volná buňka je
  mezera, když má mezi osmi sousedy dva srázy naproti sobě – přes hranu, přes roh nebo šikmo
  (mezi srázy je nejvýš úhlopříčka buňky, ≈ 3,5 m) – a na obou stranách mezi nimi volnou buňku,
  takže je jediným spojením obou stran. Průchod široký dvě buňky zůstane, stejně kout srázu
  a slepý výklenek. Nezavírá se buňka se zemskou stezkou (pás i osa), brod ani voda; břeh mezi
  srázem a vodou zůstane volný. Pevná cesta vsi mezeru otevře stejně jako sráz. Zavírá se jednou
  – zavřená buňka další nezavírá, zužující se rokle se tak zavře jen tam, kde je široká jednu
  buňku. Krajina sama se nemění, jen z ní odvozený terén pochodu.
  Plošina, na kterou vede jen taková mezera, je uzavřená pro vojsko i pro vlastní výpravy vsi,
  dokud tam hráč nepostaví pevnou cestu (Martin 23. 12. 2026 – na otázku „Má plošina, na kterou
  vede jen průchod pro jednoho muže, zůstat pro vojsko i vlastní výpravy uzavřená, dokud tam
  hráč nepostaví pevnou cestu?“: „Ano“). Změřeno na 40 mapách: plošina, kam se vejde dům
  (≈ 500–1 000 m²), vznikla na třech – skalní meandr a dva horské průsmyky.
- **Řeka nezamrzá** (Martin 21. 12. 2026 – na otázku, jestli nechat řeku nezamrzající, takže
  plošinu chrání celý rok: „Ano“). Zamrzá jen stojatý vodní příkop (prosinec až únor); řeku
  vojsko celý rok přejde jen brodem nebo po mostě.

#### Návrh hradby přes šíji (návrh Clauda, 21. 12. 2026; Martin 21. 12. 2026: „Ano“)

Vše níž plyne z rozhodnutí výš a z dnešních pravidel hradeb; nové pravidlo navíc tu není.

- **Co je překážka:** totéž, co vojsko nepřejde na tažení – sráz, skála, hluboká voda řeky.
  Brod a stojící most překážka nejsou; kdo je chce zavřít, postaví před ně hradbu (další čáru
  nebo delší čáru po vlastním břehu). Za povodně jsou brody zavřené jako dnes.
- **Co je uvnitř:** všechno, odkud se nedá dojít na okraj mapy jinudy než přes hradbu nebo její
  bránu. Hra to počítá z téže mřížky, po které chodí vojsko, takže „chráněno“ znamená přesně
  „vojsko se tam bez přechodu hradby nedostane“. Vede-li cesta ven mimo hradbu, ves uzavřená
  není a hra tu cestu při kreslení i potom ukáže.
- **Cena a stavba:** platí se a staví jen skutečná hradba – metry čáry, druhy, vylepšení, val,
  příkop, údržba i chátrání jako u obvodu. Terén nestojí nic.
- **Brána:** čára má brány jako obvod (kde ji kříží cesta; hráč je smí přidat a přesunout).
- **Útočiště:** plocha uvnitř = všechna průchozí zem mezi hradbou a překážkami (bez vody a srázu).
  Velká plošina tak pojme víc lidí a dobytka než malé hradiště se stejně dlouhou hradbou.
- **Obrana:** obránci stojí jen na hradbě (jeden na 5 m, brány a věže jako dnes); záloha čeká
  uvnitř. Útočník přechází jen hradbu – žebřík, sekání, oheň, podkop beze změny. Krátkou hradbu
  přes šíji tedy udrží málo mužů; to je výhoda, kterou cena prémiových map počítá.
- **Uzavřený obvod zůstává** – hráč kreslí buď obvod, nebo čáru (jak, říká Kreslení čáry níž).
  Čára, jejíž konce hráč spojí, je obvod.
- **Správce:** při hrozbě porovná obvod kolem vsi a čáru přes šíji a postaví, co za stejnou
  ochranu stojí míň práce.
  Jak čáry hledá a porovnává (návrh Clauda, 21. 12. 2026):
  - **Hledání:** od staveb jádra vsi (obydlí, humna, jámy, ohrady) vede cesta ven na okraj mapy.
    V místech, kudy vede, správce zkouší příčky od překážky k překážce (sráz, hluboká voda)
    v osmi směrech a vezme nejkratší, která leží od staveb aspoň tak daleko jako obvod (pás
    hradby + 3 m) a smí tam stát (kontrola umístění jako u hráče; konec čáry stojí kousek před
    překážkou, opře se sám). Zkouší příčky od nejkratší, dokud některá neprojde – všechny, které
    se vejdou do zbývající meze délky (dřív jen čtyři nejkratší; Martin 22. 12. 2026: „DOlaď ty
    věci co zbývají“). Čáry téhož návrhu si nesmějí překážet pásem. S čarou hledá další cestu
    ven – dokud ves není uzavřená. Nakonec vypustí čáry, bez kterých ves zůstane uzavřená
    (krátké zátky v koutech srázu, které cestu ven jen odklonily – návrh Clauda, 22. 12. 2026).
    Napřed bere
    příčky, jejichž oba konce se opírají o tutéž překážku (šíje v ohybu řeky, hrdlo plošiny), a
    zkusí i pořadí „nejkratší napřed“; platí kratší výsledek. Čáry jsou rovné, ohýbá je jen hráč.
  - **Stejná ochrana:** čáry spolu s terénem uzavřou všechny stavby jádra a útočiště za nimi
    pojme lidi a dobytek + 20 % – stejná podmínka jako u obvodu; je-li plocha malá, hledá čáry
    dál od staveb (po 5 m, nejvýš tolik kroků jako obvod).
  - **Míň práce:** stejný druh hradby stojí podle délky – čáry musí být dohromady kratší než
    obvod; jakmile by byly delší, správce je zahodí a staví obvod. Kde obvod postavit nejde
    (úzký hřbet), je mezí délka obvodu těsně kolem staveb. Hodnotu (přínos × horizont − cena)
    počítá z délky čar stejně jako u obvodu.
  - **Dosah:** správce hledá po celé mapě – šíji zvažuje, ať leží jakkoli daleko; mezí je jen
    délka čar (návrh Clauda, 22. 12. 2026 – žádná mez dosahu navíc; dřív jen výřez mapy do
    vzdálenosti délky obvodu).
  - **Víc čar** = víc opevnění; správce je zahájí naráz. Která se nezahájí (klády), tu doplní,
    jakmile ostatní stojí – dokud ves není uzavřená, nic nevylepšuje. Pak všechny čáry vylepšuje
    stejně (vyšší hradba, val; plán = nejslabší z čar), jednu stavbu po druhé. Vodní příkop
    napouští jako u obvodu – jen když voda dosáhne do všech dílů každé čáry (návrh Clauda, 22. 12. 2026). Vedle hotových čar obvod nestaví.

#### Kreslení čáry (Martin 21. 12. 2026)

Martin 21. 12. 2026: „Ať hráč kliká jednotlivé body. Čára, která povede terénem tak, že by tam
hradba nešla postavit, se ohne - to se bude hodit třeba přistavbě hradeb na sklaních ostrozích.
čáru bude možné také úchopit a ohnout, jak je to běžné v kreslicích programech. Po potvrzení
tlačítkem se začne stavět“

- **Dva způsoby kreslení – dvě ikony u kladiva** (návrh Clauda): **Obvod** (jako dosud – hra ho
  navrhne kolem jádra vsi a hráč ho upraví) a **Čára**. U úseku od brány k bráně volba není.
- **Čára: hráč kliká jednotlivé body.** Hra nic nenavrhuje. Každý klik do terénu přidá bod na konec
  čáry; od posledního bodu vede ke kurzoru náhled další spojnice. Pás, cena u kurzoru, brány,
  varování „Hradba ves neuzavírá – dá se obejít.“ a cesta ven se kreslí průběžně od dvou bodů.
  Ctrl + klik bod ubere (i poslední), klik na první bod čáru uzavře v obvod, Backspace vrátí
  poslední úpravu.
- **Čára se sama ohne, kde hradba stát nesmí.** Vede-li přímá spojnice dvou po sobě jdoucích bodů
  přes vodu, skalní výchoz (sráz je skála – landscape.md) nebo za okraj krajiny, hra mezi ně vloží
  body tak, aby hradba vedla po nejbližší zemi, kde stát smí – typicky po hraně skalního ostrohu.
  Vložené body jsou běžné body čáry: hráč je může táhnout i ubrat. Když se cesta nenajde, spojnice
  zůstane přímá a důvod se ukáže u kurzoru jako dosud. Stavby vsi, posvátný dub a jiné opevnění čára
  neobchází – zůstávají chybou u kurzoru (návrh Clauda).
  - Jak se ohyb hledá (návrh Clauda): nejkratší cesta po mřížce s krokem 2,5 m v okně kolem
    spojnice, s odstupem od vody a skal o vyhrazený pás druhu a 2,5 m (pak 5 m) navíc; z cesty
    zůstanou jen rohy a výsledek musí projít stejnou kontrolou jako na serveru. Počítá se při
    přidání bodu a po puštění taženého bodu, ne při pohybu myši. Ohýbá se jen kreslená čára,
    navržený obvod ne.
- **Čáru jde uchopit a ohnout** jako v kreslicích programech: stisk a tažení na spojnici mezi body
  tam vloží bod a rovnou ho táhne. Platí pro čáru i obvod; klik bez tažení bod jen přidá jako
  dosud.
- **Potvrzení tlačítkem začne stavbu** – ikona kladiva nebo Enter; dokud čára nemá dva body nebo
  neprojde kontrolou, je kladivo zašedlé s důvodem v popisku.
- **Rozpojení obvodu Ctrl + klikem na spojnici je zrušené** (návrh Clauda) – nahradila ho ikona
  Čára. Ctrl + klik dál jen ubírá body.

## Později

- ~~**Prémiové terény** – ostrožny, mokřady, ohyb řeky jako bonus k obraně („No zatím nemáme
  prémiové terény, tak není moc důvod to řešit“ – Martin 3. 11. 2026; [prémiové
  krajiny](premium-landscapes.md)).~~ (2. 12. 2026 – Opevnění opřené o terén, výš)
- **Obléhání hladem** – hlad v útočišti, zásoby obránců proti zásobám vojska (Martin 3. 11. 2026).
- ~~**Věže a brány s věží**, ochoz,~~ střílny (věž nad branou a ochoz – 8. 11. 2026, Hradby
  a obrana).
- ~~**Kamenné hradby**~~ a zděné stavby (hradby s kamennou plentou – 8. 11. 2026).
- **Hašení ohně** obránci, beran a obléhací stroje (návrh Clauda, 8. 11. 2026).
- **Hradiště jako stupeň sídla** ([vize](vision.md)) – val s palisádou kolem dvorce, předhradí
  (opevnění uvnitř opevnění), tvrz.
- ~~Zapálení palisády nájezdem,~~ povodeň a val, ~~vodní příkop;~~ (oheň a vodní příkop – 8. 11.
  2026, Hradby a obrana) plot jako ochrana před šelmami
  ([divoká zvěř](wildlife.md)).

## Navazuje

- [Válka](war.md) – ~~násobky obrany~~ souboj u hradby (8. 11. 2026), útočiště, postoje vsi,
  prolomení, NPC velitel, kořist.
- [Vazalství](vassalage.md) – robota a dávky klád na veřejné stavby.
- [Obyvatelé](population.md) – práce vsi, chátrání a přestavba; [opuštěné
  stavby](abandonment.md).
- [Les](forest.md) – klády a kácení; [pole](fields.md) – stavby po čtvercích, pole jako krajina.
- [Cesty](paths.md), [pevné cesty](roads.md), [vozy](wagons.md) – brány v síti cest.
- [Správce](steward.md) – hodnota proti ceně, plán sídla.
- [Vize](vision.md) – hradiště, tvrze, hrady.

## Rozhodnutí

| Rozhodnutí                                                                                                                      | Kdo                    |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Druhy: polský plot, palisáda (i vylepšením plotu), val s příkopem, plot / palisáda na valu                                      | Martin 3. 11.          |
| Obvod kreslí hráč jako pole, zakulacené rohy, brány samy na cestách a klikem                                                    | Martin 3. 11.          |
| ~~Násobky~~, cena na 100 m, životnost, prolomení, útočiště podle plochy                                                         | Martin 3. 11.          |
| Správce staví opevnění jako jinou stavbu; ve scéně a v rozhraní podle odpovědí                                                  | Martin 3. 11.          |
| Bez terénu, bez obléhání hladem                                                                                                 | Martin 3. 11.          |
| ~~Obránce × 1,5 × násobek;~~ útočník uvnitř jen × 1,5; mezera jako otevřená brána                                               | návrh Clauda           |
| Pás uvnitř plochy, šířky a poloměry, úsek 15 m, brána 4 m zdarma, aspoň jedna brána                                             | návrh Clauda           |
| Postoje s opevněním, ~~přesila × násobek,~~ ~~brány se zavřou na 30 m~~ (12. 12. 2026)                                          | návrh Clauda           |
| Útočiště – drobný dobytek čtvrt kusu, pořadí, zásoby, jámy                                                                      | návrh Clauda           |
| Stavba po úsecích od brány, dřevo jako obydlí, robota napřed do opevnění                                                        | návrh Clauda           |
| Přestavba úseků obyvateli, chátrání bez dřeva za 5 let, údržba a obnova valu, průlom                                            | návrh Clauda           |
| Časy prolomení, 4 muži na místo, val čtvrtinovým tempem, NPC velitel                                                            | návrh Clauda           |
| Hrozba ze signálů s poločasem 10 let, přínos, horizont, obvod správce                                                           | návrh Clauda           |
| Celý obvod blokuje chůzi od zahájení stavby; vytyčení a výběr od 0 %                                                            | Martin 6. 11.          |
| Násobek obrany zrušen – hradba jako překážka, správce usoudí, zda se vyplatí                                                    | Martin 8. 11.          |
| Stupně na valu: plot, palisáda, palisáda s ochozem (jen vylepšením), roštová, komorová; val i dodatečně                         | Martin 8. 11.          |
| Ceny komplet: palisáda 30, roštová 105, komorová 145 h na 1 m; kámen nová surovina                                              | Martin 8. 11.          |
| Palisáda 2 kmeny na 1 m: 200 klád na 100 m, komplet 43 h na 1 m (430 čd na 100 m)                                               | Martin 9. 11.          |
| Přechod podle druhu: plot přelézt / prosekat; palisáda žebříky, sekání, oheň, odkopání; hradby žebřík a podkop (komorová 1,5 ×) | Martin 8. 11.          |
| Val: pomalý sestup a výstup, únava, oheň až po zasypání, odkopání ze dna; vodní příkop                                          | Martin 8. 11.          |
| Ochoz – luk mužů rodu, kameny a oštěpy vesničanů, shazování žebříků; lezec znevýhodněný („A“); obsazení                         | Martin 8. 11.          |
| Brány prosekat nebo vypálit; klešťová brána a věž od palisády výš                                                               | Martin 8. 11.          |
| Tlačítko „Probít se“ zrušeno – obránce vede své muže sám (jako v 0 A.D.)                                                        | Martin 8. 12.          |
| Čísla přechodu, souboje, krytu, únavy, obsazení 5 m, ochozu, údržby a ochrany pro správce                                       | návrh Clauda (8. 11.)  |
| Opevnění od začátku vyhradí pás pro všechna pozdější vylepšení (hradba 8 m dovnitř a 7 m ven, val 15 m dovnitř)                 | Martin 12. 12.         |
| Bránu zavírá a otevírá hráč, nebo správce při varování; brána zavřená i mimo boj, v boji se sama nezavře                        | Martin 12. 12.         |
| Správce otevře své brány den po odchodu nepřítele; lidé rodu vsi zavřenou branou projdou; útočiště a práce vsi beze změny       | návrh Clauda           |
| Hradba čárou: hráč kliká body, čára se ohne kolem terénu, spojnici jde uchopit a ohnout, stavbu spustí tlačítko                 | Martin 21. 12.         |
| Dvě ikony kreslení (Obvod / Čára), ohyb hledaný po mřížce 2,5 m, zrušené rozpojení obvodu Ctrl + klikem                         | návrh Clauda           |
| Hradba nestojí na srázu, který nepřejde vojsko (stejná mez a měření jako mřížka pochodu); konec čáry se o něj opírá             | Martin 21. a 22. 12.   |
| Správce: všechny příčky do meze délky, hledání po celé mapě, vodní příkop i u čar                                               | návrh Clauda (22. 12.) |
| Úzké mezery mezi srázy (průchod široký jednu buňku 2,5 m) vojsko neprojde – jsou překážkou jako sráz                            | Martin 22. 12.         |
| Mezera = buňka se srázy naproti sobě a volnem na obou stranách; správce vypustí čáry, které nic neuzavírají                     | návrh Clauda (22. 12.) |

## Odpovědi Martina 3. 11. 2026

- **Druhy opevnění – kombinace:** „Ona to bude kombinace. Úplně nejobyčejnějším opevněním bude
  polský plot, ale od začátku bude k dispozici i palisáda. Pokud budu mít postavený kolem vesnice
  polský plot, můžu jej vylepšit na palisádu. Dalším typem opevnění bude jednoduchý val
  s příkopem – hlína odkopaná z příkopu vytvoří val. Na koruně valu pak budu moci postavit polský
  plot nebo palisádu.“
  - **polský plot** – nejobyčejnější ohrazení (zakulacené rohy jako všude ve hře);
  - **palisáda** – od začátku, nebo vylepšením polského plotu;
  - **val s příkopem** – hlína z příkopu tvoří val; na koruně valu polský plot nebo palisáda.
- **Plot nebo palisáda na valu je volitelná:** „hráč se může rozhodnout, že val stačí“.
- **Obvod kreslí hráč:** uzavřený tvar se zakulacenými rohy kolem libovolné části vsi (jako pole);
  kde obvod protne cestu, vznikne brána; delší obvod stojí víc práce i dřeva – sevřená ves se
  opevní levněji – „Kreslení obvodu tak jak říkáš.“
- **Násobek síly obránců:** polský plot × 1,25, palisáda × 2, val × 1,5, val s plotem × 2, val
  s palisádou × 3; útočník projde jen branou, nebo opevnění musí napřed prolomit (trvá) – „ok“.
- **Cena na 100 m obvodu:** polský plot 20 čd + 15 klád; palisáda 80 čd + 70 klád; val s příkopem
  150 čd (jen hlína); plot nebo palisáda na valu jako samotné; vylepšení plotu na palisádu 80 čd +
  70 klád (plot nevrací nic) – „ano“.
- **Životnost:** polský plot ≈ 15 let, palisáda ≈ 20 let (kůly hnijí); val nehnije, bez údržby se za
  50 let sníží a jeho násobek obrany klesne na polovinu; oprava přestavbou jako ostatní stavby –
  „ok“.
- **Brány:** vzniknou samy, kde obvod protne cestu; hráč přidá další kliknutím na obvod; brána je
  slabé místo (útočník ji prolomí rychleji než zeď), obránci ji zavřou a brání – víc bran =
  pohodlnější cesty, slabší obrana – „ok“.
- **Prolomení:** podle síly opevnění a počtu mužů – brána v plotu hned, brána v palisádě sekerami za
  pár herních hodin, palisáda mimo bránu za ≈ den (podhrabání, vysekání), val se zdolá útokem do
  kopce (proto násobek obrany); obléhání hladem Později – „ok, zkusíme to takhle a uvidíme“.
- **Správce:** „Opevnění je stavba jako každá jiná, takže usoudí-li správce, že by ho ves mít měla,
  postaví ho“ – správce rozhoduje jako o ostatních stavbách (hodnota proti ceně – návrh Clauda:
  hrozba z války a cizích vojsk poblíž zvedá hodnotu).
- **Útočiště:** bez pevného stropu – kdo stihne doběhnout, schová se i se zásobami a dobytkem, dokud
  je místo; plocha z nakresleného obvodu, 10 m² na člověka a 20 m² na kus dobytka (návrh Clauda);
  kdo se nevejde, zůstane venku – „ok“.
- ~~**Terén (ostrožny, mokřady):** „No zatím nemáme prémiové terény, tak není moc důvod to řešit“
  (Martin 3. 11. 2026) – bez bonusu za terén; Později s prémiovými krajinami.~~ (2. 12. 2026 – Opevnění opřené o terén)
- **Ve scéně:** polský plot jako dnešní ploty pozemků (kolem celé vsi); palisáda – svislé zašpičatělé
  kůly ≈ 3,5 m, brána z prken; val – hliněný násep s příkopem před ním, zaroste trávou; stavba
  postupně po úsecích jako ostatní stavby – „ok“.
- **Rozhraní:** v katalogu staveb ikona opevnění → druh (plot / palisáda / val); obvod se kreslí jako
  pole, cena u kurzoru roste s délkou; panel opevnění: délka, stav, brány, tlačítka „Vylepšit na
  palisádu“ a „Postavit na valu plot / palisádu“ – „ok“.
