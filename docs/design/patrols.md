# Hlídky na cestách – mýto a zavření vsi

Stav: **schváleno** (Martin 5. 12. 2026: „Ano, schvaluji“) – rozhodnutí Martina níž, podrobnosti návrh Clauda. Nahrazuje mýto
nastavované v panelu stezky ([obchod](markets.md) – Mýto a cesty karavan) a tlačítko Zavřít ves
na dvorci ([pohromy](disasters.md) – Zavřená ves).

## Proč

Martin 5. 12. 2026 (k ikonám s rudým křížem u moru a zavřené vsi): „Pojďme to udělat jinak a bude
se to hodit i pro výběr mýta - hráč vezme nějakého člověka a pošle ho na cestu. Když člověk na tu
cestu dojde a bude na ní stát, bude mít ve svém panelu různé možnosti hlídání cesty - nepouštět
dovnitř (směrem do obce) a nepouštět ven (směrem z obce). Pokud se hlídači nastaví toto chování,
vybírá se za jaký poplatek se bude pouštět směrem dovnitř nebo ven - to bude ono mýto. Pokud budu
chtít ves zcela uzavřít, zadám nějaký absurdně vysoký poplatek“

Mýto i zavření vsi tak stojí lidi – kdo stojí na cestě, nepracuje na poli a ves ho živí.

## Rozhodnutí Martina (5. 12. 2026)

| Rozhodnutí                                                                                                      | Kdo a kdy                                                                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hráč pošle lidi na cestu; na místě mají v panelu hlídání: nepouštět dovnitř a nepouštět ven, u každého poplatek | Martin (citát výš)                                                                                                                                                                    |
| Výchozí stav: hlídka jen stojí, nic neblokuje; volba „pouštět volně“ není                                       | „„pouštět volně“ . tohle nebude. Je to defaultní nastavení. Pokud strážnému nezadám, že má nějaký směr blokovat, prostě tam stojí.“                                                   |
| Hlídka nepracuje na poli, ves ji živí                                                                           | „Ano, nepracuje na poli, ves ho musí živit.“                                                                                                                                          |
| Karavana cizích kupců a obchodní výprava vsi jsou totéž                                                         | „Pojďme si ujasnit pojem karavana - mezi karavanou cizích obchodníků z okraje mapy a obchodní výpravou některé ze vsí není rozdíl.“                                                   |
| U každého směru přepínač, zda hlídka zastaví i vlastní lidi                                                     | „Na to, jestli má pouštět vlastní lidi ať je u každého směru přepínač - např. při moru budeme chtít kompletní uzavření pro všechny“                                                   |
| Bez nastaveného hlídání se hlídka po čase vrátí k práci                                                         | „pokud dotyčný jen stojí na cestě a nemá nastaveno hlídání, tak se po nějaké době vrátí zpět k činnosti co dělal předtím - je to stejně, jako když pošlu někam libovolného vesničana“ |
| Hlídka smí na kteroukoli cestu; na cizí nebo prázdné mapě je to přepad                                          | „Hráč ho může poslat na jakoukoliv cestu, ale jak říkáš, na prázdné nebo cizí mapě to bude spíš přepad.“                                                                              |
| Hlídku na cizí mapě odstraní jen vojsko, válka vznikne prvním útokem; hlídačů může být víc                      | „Ano, přesně takhle si to poředstavuju. Btw. těch hlídačů může být klidně víc - na vlastní mapě to bude patrola vybírající mýto, na cizí mapě v podstatě lupiči.“                     |
| Výpravy hráčů se u hlídky rozhodnou samy jako karavana; vojsko neplatí                                          | „ok“                                                                                                                                                                                  |
| Hlídka zastaví každého v dohledu; obejít jde jen terénem mimo dohled (objížďka)                                 | „Ano“                                                                                                                                                                                 |

## Pravidla

1. **Vyslání.** Hráč vybere jednoho nebo víc lidí vsi a pošle je na místo na pěšině, cestě nebo
   zemské stezce – kamkoli, i na cizí nebo prázdnou mapu – stejně jako dnes posílá lidi na výpravu
   ([výpravy](expeditions.md)). Na místě stojí jako **hlídka**.
2. **Výchozí stav – jen stojí.** Hlídka nic neblokuje. Nepřijde-li do `waitDays` (3 herní dny –
   [výjezd vojvody](lord-control.md) – Na místě a návrat) rozkaz ani nastavení hlídání, vrátí se
   domů k práci jako každá skupina.
3. **Hlídání po směrech.** Panel hlídky má dva směry: **dovnitř** (po cestě ke dvorci vsi, které
   mapa patří; na mapě bez vsi ke středu mapy – návrh Clauda) a **ven**. U směru hráč zapne
   blokování a zadá **poplatek v mincích** – za ten hlídka pustí. Hlídka s blokováním stojí, dokud
   ji hráč neodvolá.
4. **Vlastní lidé** – u každého směru přepínač: vlastní lidé vsi hlídky (jejich výpravy, zásilky,
   vojvoda) projdou zdarma, nebo neprojdou vůbec. Zablokovaní vlastní lidé počkají u hlídky, dokud
   je hráč nepustí (návrh Clauda) – dnešních 30 dní doma po návratu do zavřené vsi odpadá.
5. **Dohled.** Hlídka zastaví každého, kdo projde v jejím dohledu (jako vojsko – ≈ 150 m, v hustém
   lese 50 m; [válka](war.md) – Mlha války). Kdo ji chce obejít, musí terénem mimo dohled – to je
   objížďka a stojí čas.
6. **Kdo platí.** Karavana cizích kupců i výprava vsi (obchodní výprava, zásilka dávky, stěhování,
   výjezd vojvody) se u hlídky rozhodne sama: zaplatí, když je poplatek levnější než objížďka nebo
   cesta zpět k jiné bráně ([obchod](markets.md) – Mýto a cesty karavan), jinak objede nebo se
   vrátí. **Vojsko** na tažení neplatí a projde; je-li s hlídkou ve válce, bojuje s ní.
7. **Mýto.** Zaplacené mince přibudou hned do pokladny domovské vsi hlídky (návrh Clauda – jako
   dnešní zápis o zaplaceném mýtu).
8. **Jídlo.** Hlídka jí ze zásob domovské vsi jako doma; na poli ani jinde nepracuje.
9. **Cizí mapa.** Hlídka na cizí nebo prázdné mapě je přepad – vybírá stejně. Vlastník mapy ji
   odstraní jen vojskem: hlídka je jako malé cizí vojsko (síla mužů jako ve [válce](war.md)),
   válka vznikne prvním útokem jako u přepadení.
10. **Zavření vsi.** Ves zavře hráč hlídkami na cestách do vsi s nesmyslně vysokým poplatkem
    a zapnutým přepínačem vlastních lidí. Tlačítko Zavřít ves na dvorci zmizí. **Správce** při
    moru ([pohromy](disasters.md) – Mor) pošle na každou cestu do vsi po jednom hlídači s úplným
    uzavřením a po konci moru je odvolá (návrh Clauda).
11. **Mýto v panelu stezky zmizí** – mýto vybírá jen hlídka. Hodnota mapy v generátoru počítá
    obchod dál stejně ([prémiové krajiny](premium-landscapes.md) – Kalibrace).

## Co hráč vidí (návrh Clauda)

- Ve scéně hlídka stojí na cestě (postavy jako výprava); u zablokovaného směru závora.
- Panel hlídky: dva řádky (dovnitř, ven) – ikona závory, poplatek s ikonou mince, ikona vlastních
  lidí jako přepínač; slova jen v popiscích (jako 0 A.D.). Otevře ho rozcestník Stráž vedle
  tlačítka Domů (Rozhraní hlídky níž).
- Kronika vsi hlídky: první zaplacené mýto v roce a otočení karavan jako dnes.

## Rozhraní hlídky (Martin 6. 12. 2026)

> „Pojďme to upravit - tlačítko pro stráž bude bude vedle tlačítka pro návrat domů a bude fungovat
> jako rozcestník. Až po kliknutí na něj se vybírají parametry. Lidé hlídky můžeš zrušit - hlídka
> není pevný objekt. Ty mýtné statistiky patří k cestě, ne k hlídce.“ (Martin 6. 12. 2026)

- **Stráž jako rozcestník.** Stojící skupina má v panelu výběru hned vedle tlačítka Domů tlačítko
  **Stráž**. Samo nic nenastaví – klik otevře nastavení hlídky (dva řádky dovnitř a ven: závora,
  poplatek, vlastní lidé); druhý klik, Esc nebo klik jinam ho zavřou. Dokud hráč na Stráž
  neklikne, parametry hlídky v panelu nejsou. Ikona Stráže ukáže, jestli hlídka některý směr hlídá
  (zavřená brána), nebo jen stojí (otevřená) – návrh Clauda. Esc zavře jen nastavení, výběr
  zůstane (návrh Clauda).
- **Bez počtu lidí hlídky** – hlídka není pevný objekt, jsou to lidé výpravy, kteří stojí.
- **Mýto patří k cestě.** Letošní mýto (zaplatili, otočili se, vybráno mincí) ukazuje panel vybrané
  cesty – souhrn všech hlídek vsi, které u jejích úseků stály; s koncem hlídky nezmizí. Mýto vsi
  za rok se dál sčítá i celkem (kronika: první mýto v roce). Zápisy mýta z doby před touto změnou
  místo neznají – v panelu cesty se neukážou (návrh Clauda). Mýto vybrané mimo pevnou cestu vsi
  (pěšina, stezka bez cesty, cizí mapa) se zatím v žádném panelu cesty neukáže (návrh Clauda).

## Rozhodnutí plánu (návrh Clauda)

Podrobnosti k pravidlům výš z implementačního plánu
([plán 2026-12-05-patrols](../superpowers/plans/2026-12-05-patrols.md)) – návrh Clauda.

1. **Hlídat smí každá stojící skupina**, kdekoli stojí – nemusí stát přesně na ose cesty; zastaví,
   koho uvidí. Panel hlídání má skupina, jejíž hloučky všechny stojí.
2. **Rozkaz ruší hlídání** – Jdi sem, Přes okraj, Domů i odvolání hlídání zruší (začátek války už
   hlídku neodvolá – skupina smí na mapu rodu ve válce, [skupiny](groups.md), bod 8), stejně jako
   zrušení nastavení. Nastavení na jedoucí skupině platí až od zastavení (správce tak pošle
   a nastaví jedním záměrem). Nastavení stojící skupině je rozkaz – lhůta 3 dnů běží znovu od něj.
3. **Každý stojící hlouček hlídky je jedno místo hlídání** (víc hlídačů na víc místech = víc míst
   se stejným nastavením). Místo nese dohled (150 m, v hustém lese u hlídky 50 m – [válka](war.md),
   Mlha války) a cíl směru.
4. **Směr:** v bodě cesty nejblíž hlídce se poutník blíží k cíli směru (vzdálenost klesá, při shodě
   dovnitř) = dovnitř, jinak ven. Cíl směru = branka dvorce nejstarší živé vsi mapy, na mapě bez
   vsi střed mapy.
5. **Vlastní lidé** = poutníci domovské vsi hlídky. Blokovaný směr: vlastní projdou zdarma
   (přepínač), nebo jsou zastaveni; cizí platí poplatek (0 = projdou). Neblokovaný směr: volno.
6. **Karavana:** cesta po mapě = osa stezky od strany předchozí mapy ke straně další; mýto mapy =
   součet poplatků hlídek, které ji zastaví; rozhodnutí jako dnes u mýta
   ([obchod](markets.md) – Mýto a cesty karavan). Zaplatí-li, každá hlídka dostane svůj poplatek,
   otočí-li se, dozví se to každá.
7. **Výpravy bez chůze** (trh, zásilka; vlastní i cizí – příjezd cizí výpravy je její cesta tam):
   cesta po mapě = úsečka mezi body obvodu k předchozí a další mapě, doma od branky dvorce,
   u hostitele k jeho brance. Rozhodují **při odeslání** pro cestu tam i zpět podle hlídek v tu
   chvíli: zastavení vlastní hlídkou → nejede; poplatky zaplatí ves hned při odjezdu, je-li to
   levnější než objížďka; mapu mimo domov a cíl jinak objede (+ den cesty za mapu); na domovské či
   cílové mapě nebo bez mincí nejede.
   Upřesnění z implementace (Úloha 10, návrh Clauda): na domovské a cílové mapě se platí vždy, má-li
   ves mince mimo náklad – objet je nejde; při shodě poplatku a objížďky ves zaplatí (jako
   karavana); den cesty výpravy v mincích = lidé × denní obilí ÷ kurz mince, takže mapu mezi
   domovem a cílem s mýtem aspoň 1 mince výprava skoro vždy objede; objížďka zásilky je den cesty
   zásilky za mapu (2 dny); člun platí jako výprava po zemi; táž hlídka dostane za cestu tam i zpět
   jedno mýto se součtem. **Výpravy vesničanů, správce, kováře a partnera zatím hlídky nevidí** –
   cíl berou ze snímku okolí vsi (obnova po 30 dnech, bez brodů) a simulace vsi registr hlídek
   v den odjezdu přečíst nemůže; hlídky jim přibudou, až se rozhodne, zda je nést ve snímku okolí.
8. **Výprava pěšky** (výjezd vojvody, skupiny výprav): vstoupí-li hlouček do dohledu cizí hlídky
   v blokovaném směru, zaplatí z mincí domovské vsi, má-li jich dost, jinak zastaví na posledním
   místě mimo dohled a stojí (hráč ji může vést oklikou mimo dohled, jinak se po 3 dnech vrátí).
   Vlastní lidé zastavení vlastní hlídkou stojí a zkoušejí to každý den znovu (vracející se skupina
   nečeká 3 dny – počká, dokud ji hráč nepustí). Za jednu hlídku hlouček platí jednou, dokud
   z dohledu neodejde.
9. **Vojsko** (tažení) hlídky nevidí a neplatí.
10. **Úplné uzavření vsi** = na mapě vsi stojí její hlídka s blokovaným směrem dovnitř i ven
    a vypnutým průchodem vlastních lidí v obou. Ves je pak zavřená jako dnes se všemi účinky
    ([pohromy](disasters.md) – Zavřená ves); ví se, zda hlídku poslal správce, nebo vojvoda.
    Návraty čekají za vsí do otevření (vrátí se den po otevření), 30 dní karantény zaniká.
11. **Správce při moru** pošle po jednom člověku na každou cestu z vsi k okraji mapy (výstupy
    stezky a pěšin k okraji), na místo ≈ 150 m od branky dvorce směrem k výstupu, s úplným
    uzavřením; po konci moru je odvolá.
    Upřesnění z implementace (Úloha 7, návrh Clauda): výprava hlídačů patří **držiteli vsi** – i ve
    vsi, kterou spravuje jiný hráč (správce cizí vsi jen řídí, výprava je držitelova jako každá akce
    ve vsi). Správce chce hlídky od první zprávy o moru do 3 map (nebo moru ve vsi) a odvolá je po
    30 dnech bez hrozby. Hlídači jsou dospělí, kteří smějí na výpravu, bez vojvody – muži napřed,
    vesničané před muži rodu. Místo leží na úsečce od branky k výstupu; pěšina ke straně, kterou
    opouští stezka, a druhá pěšina tímtéž směrem hlídače navíc nemají; místo, kam nikdo nedojde,
    zůstane bez hlídače. Poplatek hlídky správce je 1 000 000 mincí v obou směrech („nesmyslně
    vysoký“ – Pravidla 10). Správce posílá znovu, jen když venku nemá žádného svého hlídače (ani na
    cestě); nastavení hlídky hráčem, rozkaz nebo odvolání z ní udělá hlídku hráče – správce ji pak
    nepočítá ani neodvolá, a chce-li hlídky dál a svou žádnou venku nemá, pošle nové.
12. **Hlídka na cizí mapě** vybírá stejně. Vlastník mapy na ni pošle vojsko: útok na hlídku je
    první útok války (přepadení); hlídka s vojskem v dohledu bojuje jako malé vojsko.

## Vojsko proti hlídce (návrh Clauda)

Upřesnění Pravidel 9 a Rozhodnutí plánu 12 (plán 2026-12-05-patrols, Úloha 12).

1. **Cíl.** V panelu Vojsko jsou mezi cíli i cizí hlídky stojící na mapách, kde má rod hráče ves
   (vlastník mapy = držitel vsi na ní) – každé místo hlídání zvlášť. Hlídka na prázdné mapě nebo na
   mapě jiného rodu cílem není. Ověření jako u vsi: rod, se kterým smí válčit, mimo ochranu, cesta
   ze shromaždiště k místu hlídky vede.
2. **Pochod.** Vojsko jde k místu, kde hlídka stála při vyslání. Na její mapě začne boj, jakmile
   kterýkoli muž vojska stojí v dohledu některého hloučku napadené hlídky (dohled hlídky – Pravidla
   5). Hlídka, která mezitím odešla z dohledu, boj nezačne – vojsko u místa zastaví a vrátí se domů.
3. **Válka vznikne bojem** – zapíše se jako přepadení v den boje (běží-li válka, jen střet).
   Odvolání výjezdů při vzniku války tak hlídku nestáhne dřív, než boj proběhne; po boji pošle domů
   i přeživší hlídky jako každý výjezd na mapě protivníka.
4. **Boj** jako nájezd bez vsi: muži hlídky stojí u svých hloučků a brání se jako obránci vsi (síla
   mužů jako ve válce – vesničan, muž rodu s lukem), bez domů, kořisti a útěku do útočiště. Padlí
   zemřou jako na výpravě (kronika domovské vsi, nástupnictví); ranění jdou se zbytkem domů; zajetí
   hlídky zatím není. Konec boje: hlídka pobitá nebo na útěku – přeživší i vojsko domů; vojsko
   poražené – domů jako po prohraném nájezdu, hlídka stojí dál (domů ji pošle jen odvolání při
   vzniku války).
5. **Jiná vojska** hlídky dál nevidí a neplatí (Rozhodnutí plánu 9) – i vojsko ve válce s rodem
   hlídky, které ji nemá za cíl; boj s nepřátelskou hlídkou cestou (Pravidla 6) přibude zvlášť.

## Navazuje

- [Obchod](markets.md) – Mýto a cesty karavan (mýto se přesouvá na hlídky).
- [Pohromy](disasters.md) – Zavřená ves (nahrazuje tlačítko a 30 dní doma).
- [Výpravy](expeditions.md), [výjezd vojvody](lord-control.md), [válka](war.md).
