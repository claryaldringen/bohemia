# Krajina sídla

Stav: schváleno 16. 10. 2026, víc kvalitní louky kolem vsi 18. 10. 2026 (vegetace a úrodnost 2),
skály u potoka a ostrožny 20. 10. 2026 (terén 2 a vrstva překážek 2 – [Skály u potoka](#skály-u-potoka)).

## Proč

Hráč začíná budováním vesnice a vesnice stojí v krajině. Krajina určuje, kde a jak se dá
hospodařit – kde je voda, les a dobrá půda. Je to první věc, kterou hráč ve hře uvidí, a základ,
na který se později přidávají další prvky (černozem, naleziště kovů, obchodní stezky, řeky).

## Cíle, ne-cíle, anti-cíle

- **Cíl:** po prvním vstupu do hry hráč uvidí vlastní vygenerovanou 3D krajinu – mírně zvlněnou,
  s loukami, spoustou lesa a zdrojem vody – a může si ji prohlížet (posun, přiblížení, otáčení).
- **Cíl:** všechny startovní krajiny jsou srovnatelně dobré.
- **Ne-cíl (teď):** stavění, pole, kácení, přejíždění mezi sídly, bonusové prvky, roční období
  ve vzhledu, den a noc, ovládání na dotykových zařízeních.
- **Anti-cíl:** krajina, ve které se nedá rozumně založit vesnice (bez vody, bez roviny s dobrou
  půdou), nebo krajina výrazně horší než u ostatních hráčů.
- **Anti-cíl:** „slepený“ vzhled z modelů různých stylů.

## Pojmy

- **Sídlo (aglomerace)** – vesnice, hradiště, tvrz, hrad, město. Každé sídlo má **vlastní
  krajinu jako samostatný ostrov** – krajiny spolu geometricky nesouvisí. Hráč vidí vždy jen
  krajinu sídla, ve kterém se právě nachází; mezi sídly bude později přejíždět.
- **Zatím** má hráč jediné sídlo. Vznikne automaticky při prvním vstupu na herní plochu a ještě
  nemá založenou vesnici – je to jen krajina.
- **Krajina** – čtvercová mřížka **128 × 128 políček**, políčko ≈ 15 m, celkem ≈ 1,9 × 1,9 km
  (katastr vesnice). Každé políčko má:
  - **výšku** (metry, relativně k nejnižšímu místu krajiny),
  - **povrch:** `water` (voda), `forest` (les), `meadow` (louka),
  - **úrodnost půdy** 0–100.
- **Orná půda není povrch.** Pole založí hráč až s vesnicí; krajina nese jen úrodnost. Les
  i louka mají úrodnost – i les se dá později vyklučit na pole.

## Generování

- **Čistá funkce v doméně** (`packages/game/src/domain/landscape/`): `generateLandscape(seed)`
  → krajina. Stejný seed dává vždy stejnou krajinu. Pouze vlastní deterministický generátor
  náhodných čísel ze seedu – žádné `Math.random()` (hlídá ESLint).
- **Ukládá se jen seed a verze vrstev**, ne celá krajina. Pozdější změny (pole, vykácený les)
  budou samostatná data nad vygenerovanou krajinou.
- **Vrstvy:** generování je rozdělené na vrstvy, každá s vlastním seedem odvozeným z hlavního
  a vlastní verzí: **terén a voda → vegetace → úrodnost**, později bonusové vrstvy (černozem,
  naleziště, stezky, řeky). Díky tomu půjde po spuštění přidat novou vrstvu i do existujících
  krajin, aniž by se jim změnil terén.
- **Prémiový průchod** ([premium-landscapes.md](premium-landscapes.md) – Generátor): typ prémie
  lidského hráče je třetí vstup generátoru vedle seedu a verzí vrstev. Průchod typu upraví vrstvy
  průměrné krajiny vlastním seedem (náhoda vrstev se nepřelosuje) a prvky typu (naleziště, brod,
  průsmyk…) se z hotové krajiny počítají stejně na serveru i v prohlížeči. Verze průchodu se
  ukládá ve verzích vrstev (`premium`, chybí = 1 – návrh Clauda); krajina bez typu se nemění.
  Pásmo platí i pro prémiovou krajinu a navíc kontrola typu: prvek existuje a jeho obrys ani
  osa nezasahují do 120 m od místa pro vesnici, stezka smí vést k okraji tohoto okruhu (návrh
  Clauda). Druhy prvků, které popisují půdu a les kolem vsi (louka, les, svah, honitba, brtě),
  okruh nemají – nejsou to stavby v cestě (návrh Clauda). **Pásmo prémiové krajiny** (návrh
  Clauda): celé pásmo (horní i dolní meze) se měří na průměrné krajině pokusu – vrstvách před
  prémiovým průchodem –, takže bonus typu nevytáhne do pásma základ, který by neprošel; na
  prémiové krajině se kontrolují jen dolní meze (start není horší než průměrný) a kontrola typu.
  Typ, který potřebuje jiný terén už při jeho generování (horský průsmyk – potok z průlomu),
  dá generátoru vlastní parametry terénu (`terrainOptions`): terén se pak generuje se stejným
  seedem znovu s nimi, náhoda zůstane (návrh Clauda).
- **Typy půdy a lesa** (`premium/soil-forest.ts`, hodnoty návrh Clauda – doladí kalibrace):
  - **Velmi úrodná krajina:** přirozená úrodnost do 600 m od vsi +15 bodů (strop 100), za 600 m
    plynule do 750 m. Prvek louka – kruh 600 m.
  - **Teplé jižní svahy:** největší souvislý svah 5–15 % ke slunci (odchylka spádu od směru ke
    slunci – `SUN_RAYS` – do 45°) do 500 m od vsi je louka, les z něj ustoupí na odvrácené svahy
    do 600 m – louk u vsi je stejně. Svahová louka aspoň 2 ha, jinak pokus neprojde. Prvek svah –
    obrys svahové louky.
  - **Hojná zvěř a kožešiny:** honitba je největší souvislý les dál než 600 m od vsi, který sahá
    k potoku, aspoň 60 ha. Paseky v ní do 1 ha zarostou, nízká rovina u vody podél ní je mokřad
    (louka – rákosí). Prvek honitba – obrys lesa a osa mokřadu (úsek potoka podél honitby, aspoň
    200 m).
  - **Brtě a lesní včely:** 16 starých dubů s dutinou v lese do 900 m od vsi (30–90 m od okraje
    lesa, aspoň 45 m od sebe), kolem každého 6,5 m volno; lípa nemá model, brtě jsou zatím duby.
    Prvek brť – každý strom zvlášť, aspoň 12, jinak pokus neprojde.
- **Typy vody** (`premium/water.ts`, řeka `premium/river.ts`, hodnoty návrh Clauda – doladí
  kalibrace):
  - **Řeka** (vyvýšenina nad brodem, soutok): nový tok vedle potoka – potok
    zůstane, jak byl (u soutoku jako přítok). Sdílená mřížka světa zatím není, proto řeka vstupuje
    a vystupuje na náhodných okrajích (vývojová verze – před ostrým spuštěním ji nahradí kostra
    světa). Vede po straně potoka s místem pro vesnici, údolími (nízko); trasa aspoň 300 m od vsi
    a 135 m od potoka (s meandry osa nejblíž 270 m od vsi, voda 45 m od potoka), dál od okraje
    mapy a kolem vsi (ne daleko u okraje).
    Širší a hlubší než potok (spec): šířka aspoň 1,5× medián šířky potoka téže mapy, nikdy pod
    25 m ani nad 45 m (i v brodu) – v tomto rozsahu ji určí seed řeky, podél toku se mění a každý
    břeh má vlastní odchylku (plán psal 12–20 m, to je šířka potoka – medián 18 m). Mírné
    meandry, hladina 1,2 m nade dnem (potok 0,6 m), údolí jako u potoka s rovnou nivou podél vody.
    Brody jen na 1–2 místech (mělký úsek ≈ 45 m, o 40 % širší, nejvýš 45 m). Voda řeky je voda povrchu – pro vesnici
    překážka jako potok (pěšiny, vozy, stavby) a stromy ani kameny vrstvy překážek v ní nestojí
    (`watersCenterline` – osa vod pro rozmisťovače i pěšiny, krajina bez řeky má přesně osu
    potoka). Rovinu kolem místa pro vesnici (17 políček, plně od 27) údolí ani ostrožna nemění,
    vegetace a úrodnost se nad novým terénem spočítají znovu (louky a les u vsi jako v průměrné
    krajině). Krajina nese osu řeky `Landscape.river` ve tvaru osy potoka (jde přenosem do
    prohlížeče). Prvky: řeka (osa od okraje k okraji) a brody.
  - ~~Splavná řeka~~ zrušena (Martin 29. 11. 2026: „Odteď bude každá řeka splavná“, plavba
    je vlastnost každé řeky, boats.md): široká niva a přístaviště odpadly.
  - **Vyvýšenina nad brodem se stezkou:** ostrožna 16–20 m nad hladinou brodu, střed 240–390 m
    od brodu podél řeky (nejblíž, kde se vejde – plošina i se svahem začíná až za brodem), na
    břehu, kde se vejde mimo rovinu vsi – obvykle za řekou. **Plošina pro velké hradiště**
    (Martin 28. 11. 2026: „Ta vyvýšenina je malá – na té nepostavím hradiště, natož město.“; „b“
    na návrh Clauda): rovná elipsa ≈ 285 × 225 m (≈ 5 ha), delší osou od vody do vnitrozemí,
    18 m za okrajem vody, svahy k vodě a do stran. Za plošinou **šíje do vnitrozemí s předhradím**
    – 75 m široká, 120 m s mírným spádem (2 m), pak hřbet klesá do okolí (návrh Clauda: hradiště
    na plošině, předhradí na šíji jako u ostrožných hradišť); kde je vnitrozemí výš, šíje navazuje
    na jeho terén. Plošina leží celá za rovinou vsi, a když se tam nevejde, aspoň 300 m od vsi
    (předhradí 330 m) – kraj u vsi pak pozvolna vystoupá. Kontrola typu: plošina (místa do 1 m od
    její výšky) aspoň 4 ha, jinak pokus neprojde. Stezka (prvek `route`) vede od okraje mapy kolem
    vsi (obchází ji ≈ 200 m, nejblíž 150 m) k brodu, přes něj a za řekou k okraji – po souši mimo
    břehy, sklon a les ji zdražují, plošinu ostrožny obchází. Prvky: řeka, brody, ostrožna
    (`Promontory` druhu `ford-hill`), stezka.
  - **Soutok:** rameno řeky přitéká od okraje mapy k potoku pod vsí (po proudu, aspoň 360 m od vsi)
    pod úhlem 25–80° od směru proti proudu potoka, řeka dál teče dolním tokem potoka (koryto na
    šířku řeky – tůně potoka širší než řeka se zúží, voda mimo koryto je břeh těsně nad hladinou;
    stěny u potoka zůstanou). Potok nad
    soutokem zůstane jako přítok a končí v soutoku. V úhlu mezi ramenem a potokem ostrožna
    **30–80 m nad hladinou řeky v soutoku** (`confluence`, výška los ze seedu typu – Martin 29. 11.
    2026: „Ta ostrožna nad soutokem mi příjde malá“ – „Jako málo vyvýšená“ – „Ať je to od 30 do
    80“), plošina jako nad brodem (≈ 285 × 225 m, ≈ 5 ha, šíje s předhradím, kontrola aspoň
    4 ha), delší osou na ose klínu mezi toky, střed nejblíž soutoku, kde se plošina i se strmým
    čelem vejde mezi oba toky (nejvýš 630 m od soutoku). Ostrožna nestojí jako samotná věž
    v rovině (návrh Clauda): je **výběžkem vyšší krajiny mezi dvěma zaříznutými údolími** (jako
    Levý Hradec nad Vltavou) – krajina kolem ní stoupne jako celek k výšce plošiny (plně do 300 m
    od místa 240 m za středem ostrožny k šíji, dál pozvolna do 780 m), řeka i potok se do ní
    zaříznou (dno údolí 30 m od vody, dál svah ≈ 34°), šíje navazuje na vyšší terén za ní. Čelo
    plošiny k vodě je strmé, skalní (≈ 43°, stěna nad vodou nejvýš 10 m – plošina je od vody tím
    dál, čím je vyšší). Ke vsi krajina klesá – stoupá až mezi 330 a 600 m od vsi, rovina a louky
    vsi zůstanou. Úrodnost stoupnutí krajiny nepočítá (jako náběh průsmyku), svahy údolí ano.
    Řeka vtéká a vytéká na různých okrajích. Prvky: řeka, brody, soutok, ostrožna.
  - **Zlatonosný potok:** 3–6 náplavů zlatonosného písku na vnitřní straně nejostřejších oblouků
    potoka (stočení aspoň 0,6 rad na ± 40 m), 3 m za okrajem vody, aspoň 150 m od sebe a 200 m od
    vsi; prvek náplav s obrysem čočky podél břehu (30 × 10 m). Krajina zůstane průměrná.
    Od plánu 6 se náplavy rýžují ([gold.md](gold.md)); vyrýžovaný náplav **zůstává v krajině** (vrstva se nemění, ubývá jen zlato ve stavu vsi – `goldPanned`).
  - **Posvátný pramen:** na okraji lesa pod mírným svahem do 700 m od vsi (aspoň 200 m) dál od
    vody, ve skalce – vrstva překážek přidá nad pramen do svahu skalní výchoz a kolem pramene tři
    balvany (zdroj překážek `springRock`), do 4 m kolem pramene nic jiného. Les vsi to není:
    pramen leží na okraji lesa ve skalce (háj by byl jen u dubů – návrh Clauda: skalka).
- **Typy reliéfu a nalezišť** (`premium/relief.ts`, `premium/deposits.ts`, hodnoty návrh Clauda –
  doladí kalibrace). Kde prvek leží, je čistá funkce vody a místa pro vesnici (plán prvku), takže
  ho server při generování i prohlížeč v hotové krajině najdou stejně; terén mění jen server.
  Úpravy reliéfu nemění rovinu kolem místa pro vesnici (17 políček, plně od 27 – jako řeka) ani
  okolí vody (u vody nic, plně od 10 políček), vodu, potok ani místo vsi; vegetace a úrodnost se
  nad novým terénem spočítají znovu. Úrodnost bere průměrnou výšku souše – hory ji zvednou a jinde
  je půda o kousek lepší (dobré louky do 600 m medián +1 %, nejvýš +4 %; kalibrace).
  - **Horský průsmyk se stezkou:** pohraniční hory – pohoří podél okraje mapy široké
    ≈ 400–500 m (Martin 28. 11. 2026: „Ano“ na návrh Clauda místo dvou rovných hřbetů –
    „Působí to hrozně nepřirozeně“). Hřeben se vlní 90–195 m od okraje (sedlo 105 m od něj)
    a nese vrcholy a sedélka: nejvyšší vrchol každé strany 78–108 m nad sedlem (strany se liší),
    mezi vrcholy hřeben klesá až na 60 % výšky vrcholu. Od sedla sahá na obě strany 360–600 m,
    stoupá od něj na 120 m a na koncích klesá a zužuje se na 210 m. Vnitřní svah 210–300 m
    (u konců užší), vnější dobíhá k terénu na okraji mapy (okraj beze změny – ve scéně by jinak
    hora končila stěnou). Od hřebene ke vsi sbíhají rozsochy (po 120–180 m, 210–330 m dlouhé,
    odkloněné až o 26° a ohnuté, končí 120 m od vody) a mezi nimi údolí, která vyhloubí 45–70 %
    výšky svahu;
    nejbližší rozsochy začínají 135–165 m od sedla a odklánějí se od něj, takže k sedlu vede
    údolí, kudy stoupá stezka. Svahy hrubne hřebenový šum (−4 až +5 m), podhůří plynule přechází
    do okolní krajiny. Sedlo 6–10 m nad nejvyšším terénem kolem, na straně potoka se vsí, je
    nejnižší místo hřebene; hřeben končí 180 m od vody (potok pohořím neprochází) a je aspoň
    840 m od vsi – do 600 m od vsi pohoří nic nemění (louky beze změny), do 690 m plynule mizí.
    Stezka (prvek `route`) vede od okraje mapy za sedlem přes sedlo dolů kolem vsi (obchází ji
    ≈ 200 m, nejblíž 150 m – jako stezka přes brod, `premium/route.ts`) k okraji za vsí, po souši
    mimo břehy. Prvky: sedlo (`pass` – bod a osa hřebene obou hřbetů) a stezka. Plán vyjde na
    ≈ 75 % pokusů (jinak pokus neprojde – voda nebo roh mapy nedá hřbetům místo).
  - **Posvátná hora:** osamělý vrch 650–950 m od vsi (nejraději 800 m), aspoň 240 m od vody,
    vrcholová plošina o poloměru 52 m (0,8 ha), úpatí 330 m od středu. Plošina 56–64 m nad
    průměrem terénu na úpatí, svahy od plošiny strmé a k úpatí mírné. Prvek vrchol (`summit`) –
    obrys plošiny (místa do 1 m pod vrcholem); kontrola: plošina aspoň 0,5 ha a 50 m nad úpatím,
    nejvýš 1 km od vsi. Holý vrchol (návrh Clauda): les na temeni do 75 m od středu ustoupí louce
    – v lese by plošinu i kamenný kruh ve scéně zakryly koruny.
  - **Přirozená pevnost – zrušena** (Martin 1. 12. 2026: „Skalní meandr zní dobře. Tím pádem můžeš
    asi odstranit přirozenou pevnost“): nahradil ji Skalní meandr (premium-landscapes.md);
    sdílený kód ostrožny zůstává. Možnost `terrainOptions.promontory` (meze ostrožny) zanikla.
  - **Stavební kámen a vápenec:** lom ve skalní stěně 550–900 m od vsi (nejraději 700 m), čelem
    ke vsi – stěna 240 m dlouhá a 13–17 m vysoká (terén za hranou zvednutý, plně 75 m dozadu,
    pak do 120 m dozní; čelo spadne na 12 m, konce stěny dozní na 60 m). Vrstva překážek: na
    čele skalní výchozy po 8 m a pod ním suť (zdroj `quarryRock`), na čele nic jiného neroste;
    lom je odlesněný – paseka 12 m za hranou a 20 m před čelem (Skalní stěny).
    Prvek lom (`quarry`) – pás od hrany stěny k úpatí se sutí; kontrola: stěna aspoň 10 m.
  - **Hluboká ložiska zlata:** po vzoru zlatého dolu v 0 A.D. – shluk zlatých výchozů na
    volném, mírně kamenitém místě 600–1000 m od vsi (nejraději 800 m), aspoň 90 m od vody a 150 m
    od okraje mapy (Martin 28. 11. 2026: „Ano“ na návrh Clauda po vzoru 0 A.D. místo skalnatého
    hřbetu – hřbet „vypadá divně, zvlášť když je ještě částečně pokrytý lesem“; jen zlato, bez
    stříbra). Terén se nemění – místo leží na rovině nebo mírném svahu, ne na kopci: sklon přes
    shluk (±45 m) nejvýš 10 % a střed nejvýš 3 m nad terénem 60 m kolem; ze vhodných míst
    nejrovnější blízko 800 m (sklon 2 % váží jako 45 m od 800 m). Míry jsou návrh Clauda:
    uprostřed jeden velký zlatý výchoz, kolem 6 menších výchozů 11–17 m od středu a 5 zlatých
    kamenů a balvanů 15–22 m od středu (zdroj `oreRock`), pod nimi světlá kamenitá drť; po paseče
    10 obyčejných kamenů a balvanů 26–48 m od středu (mírně kamenité místo). Les drží odstup –
    paseka: les do 65 m od středu ustoupí louce, stromy, pařezy a keře do 55 m nestojí. Mělká
    kamenitá půda: úrodnost do 30 m od středu nejvýš 15 (tráva s hlínou), do 60 m se vrátí na
    původní. Prvek naleziště (`deposit`) – obrys shluku (kruh 24 m kolem středu); kontrola:
    vhodné místo na mapě je (sklon a kopec v mezích).
  - **Bohatá železná ruda:** rudiště (bažinná ruda s krevelem) na mokré rovné louce u potoka
    200–480 m od vsi (nejraději 320 m) na straně vsi, nejraději u klidné vody – 9 m od okraje
    vody. Prvek rudiště (`iron-ore`) – elipsa 36 × 20 m podél toku, celá do 500 m od vsi. Krajina
    zůstane průměrná; kovář sem bude chodit kopat (účinky typu).
  - **Dobrá keramická hlína:** hliniště na louce u potoka 200–480 m od vsi (nejraději 360 m) na
    straně vsi, nejraději na vnitřní straně oblouku v klidné vodě (povodňová hlína) – 6 m od
    okraje vody. Prvek hliniště (`clay`) – elipsa 40 × 16 m podél toku, celá do 500 m od vsi.
    Krajina zůstane průměrná.
- **Verze vrstev:** do ostrého spuštění se generátor smí měnit libovolně (krajiny se prostě
  vygenerují znovu jinak). Po spuštění nesmí změna existující vrstvy přepsat stávající krajiny –
  u sídla se ukládají verze vrstev (např. `{ terrain: 1, vegetation: 1, fertility: 1 }`) a nová
  verze vrstvy platí jen pro nová sídla; nové vrstvy lze doplnit všem. Tak se to dělá už teď:
  sídla založená do 18. 10. 2026 mají vegetaci a úrodnost 1 (`INITIAL_LAYER_VERSIONS`) a jejich
  krajina se generuje dál stejně, nová sídla dostanou verze 2 (`CURRENT_LAYER_VERSIONS`) – víc
  kvalitní louky kolem vsi. Že se původní krajina nezměnila, hlídá zlatý otisk v testech.
  Prémiový průchod má vlastní verzi **`premium: 1`** (`PREMIUM_LAYER_VERSION`; chybí = 1) – sídlo
  lidského hráče s typem ji ukládá s ostatními verzemi (`settlement.premium_type`, úloha 8 plánu
  prémiových krajin), krajina NPC a sídla bez typu ji nemají a generují se beze změny.
- **Výška:** vrstvený šum (několik oktáv), zvlněná pahorkatina – výrazné vlny ve středních
  měřítkách (stovky metrů). Převýšení v rámci krajiny ≈ 10–40 m, žádné útesy: svahy strmější
  než 2,4 m na políčko se „sesypou“ (termální eroze).
- **Voda:** potok, který krajinou protéká od jednoho okraje k druhému po spádu terénu (koryto se
  do terénu zahloubí, kolem vznikne niva). Volitelně malý rybník v prohlubni. Vždy aspoň jeden
  zdroj vody. **Potok žije** (Martin, 16. 10.): meandruje – osa je součet dvou vln (dlouhé
  16–24 a krátké 7–10 políček, amplituda 3,5–5 políček), na rovině víc, ve spádu míň (podle
  paintRiver z 0 A.D.); šířka se mění – ve spádu úzký (poloviční šířka ≈ 0,4 políčka), na
  rovině širší, a každý břeh meandruje vlastní odchylkou; **tůně** (2–4, poloměr 1,5–2,5
  políčka) v rovinách; **mělčiny a brody** (1–3) ve strmějších úsecích. Koryto se nekříží ani
  nedotýká samo sebe. Krajina nese osu potoka (`Landscape.stream`: poloha, šířka levého
  a pravého břehu, hladina, mělčina), podle ní scéna kreslí koryto, břehy a porost.
- **Les:** většina plochy (≈ 55–70 %), v souvislých celcích, ne roztroušených tečkách.
- **Louky:** zbytek – hlavně v nivě podél potoka a na rovinách.
  **Víc kvalitní louky kolem vsi** (vegetace 2, Martin – 18. 10. 2026): s dlouhým přílohem
  potřebuje rodina pole 5–6× větší, než oseje, a v1 měla do 600 m od místa pro vesnici jen
  ≈ 35 ha luk (≈ 14 ha s úrodností ≥ 60) – louky došly už u dvou domácností. Martin zvolil
  dlouhý příloh nechat, růst mýcením lesa a dát víc dobré louky (Březno mělo ≈ 180 ha,
  z toho 50–60 ha velmi dobré půdy hned u sídla). Do 600 m od místa pro vesnici je proto
  **≈ 60 ha louky** (cíl 58–62 ha), hlavně **lužní louky v nivě potoka** a roviny u vody
  (obě strany potoka), okraje se vlní podle šumu a v loukách zůstávají háje. Podél zbytku
  potoka se úseky volné nivy střídají s úseky, kde les sahá k vodě. Suché louky na vršcích
  jsou až za loukami vsi a je jich méně – doplní jen podíl lesa, který zůstal stejný. Les
  zůstává na svazích údolí, na vršcích a dál od vsi.
- **Úrodnost:** nejvyšší na rovinách v rozumné vzdálenosti od vody, nižší na svazích a vršcích,
  nízká na podmáčených místech těsně u vody. **Úrodnost 2** (s vegetací 2): naplaveniny
  v nivě (nízko nad potokem, do ≈ 16 políček od vody) přidají až 10, úplná rovina u vody až 6,
  podmáčený břeh je méně chudý (38 místo 30); základ mimo nivu je o 5 nižší (80 místo 85), takže
  nejlepší půda je v nivě a na rovinách a půda na svazích údolí je na hranici 60. Výška nad
  potokem se počítá od dna nejbližšího vodního políčka (`floodplain.ts`).
- **Srovnatelnost = pásmo, ne jen minimum.** Startovní krajiny mají být podobně dobré – nikdo
  nesmí dostat výrazně víc než ostatní (rozdíly přijdou později přes bonusové vrstvy). Každá
  krajina musí padnout do pásma:
  - voda vede od okraje k okraji (potok), případně doplněná rybníkem,
  - les tvoří 55–70 % plochy,
  - **místo pro vesnici:** souvislá rovinatá **louka** (ne les – klučení bude něco stát)
    s úrodností ≥ 60 o velikosti **400–1 200 políček** (≈ 9–27 ha), celá do ≈ 300 m od vody,
  - celkový počet úrodných políček (≥ 60) v krajině **3 600–4 850** (p5 a p95 z 500 seedů
    s rezervou; zvlněnější terén má víc svahů, a tak méně úrodné půdy než dřívějších
    3 800–5 200) – krajiny se liší vzhledem, ne hodnotou,
  - převýšení nepřekročí 40 m.

  **Pásmo verze 2** (vegetace a úrodnost 2 – `BAND_V2` v `band.ts`, pásmo se vybírá podle verzí
  vrstev): voda, les 55–70 % a převýšení stejně; místo pro vesnici **600–1 400 políček**
  (lužní louky se napojí na mýtinu vsi), úrodných políček v krajině **2 550–3 800** (nižší
  základ úrodnosti mimo nivu) a nově **louka do 600 m od místa pro vesnici 2 500–2 850 políček**
  (≈ 56–64 ha), **z toho s úrodností ≥ 60 1 300–1 800** (≈ 29–40 ha). Meze jsou z měření na
  500 seedech (p1/p99 s rezervou). Pásmo verze 1 platí dál beze změny pro sídla s verzí 1.

  Generátor má pásmo **cíleně trefovat** (tvarovat terén a vegetaci kolem zvoleného místa pro
  vesnici), ne jen náhodně zkoušet; pokud krajina nevyhoví, zkusí další odvozený seed
  (deterministicky: seed, seed+1, …), ale počet pokusů má být v praxi malý a změřený.
  Čísla jsou výchozí a laditelná; důležité je, že dolní i horní meze ověřuje kód a testy.

  **Naměřeno (500 seedů, v1 se zvlněným terénem a meandry, 16. 10.):** 96,6 % krajin projde
  pásmem na první pokus, nejvýš 3 pokusy; jeden pokus trvá průměrně ≈ 37 ms. Místo pro
  vesnici 433–656 políček, les 58–66 %, převýšení 17–29 m, klikatost potoka (délka osy /
  přímá vzdálenost) medián ≈ 1,4. Potok teče po spádu: dno klesá nejvýš o 0,63 m na políčko,
  leží pod nejnižším terénem v okolí osy (meandr vybočený na svah nevisí nad nivou), sedla se
  prořezávají, svahy údolí stoupají nejvýš o 0,9 m na políčko. Rybník v1 negeneruje
  (volitelný prvek, zatím jen potok). Měření:
  `npx tsx packages/game/scripts/measure-landscapes.ts 500` (s argumentem `initial` měří
  verze vrstev sídel založených do 18. 10. 2026, s názvem typu – např. `iron-ore` – prémiovou
  krajinu typu; výsledky v premium-landscapes.md – Kalibrace).

  **Naměřeno pro verzi 2 (500 seedů, 18. 10.):** 96,0 % krajin projde pásmem na první pokus,
  nejvýš 2 pokusy (důvody neúspěchu: úrodná louka u vsi nad 40 ha, úrodných políček v krajině
  nad mez); jeden pokus ≈ 32 ms (verze 1 na stejném stroji ≈ 22–26 ms). U přijatých krajin je
  do 600 m od místa pro vesnici **60 ha louky** (p10 58,8 – p90 61,5; v1 36 ha, p10 32 – p90 40),
  **z toho 34,5 ha s úrodností ≥ 60** (p10 32,3 – p90 38,3; v1 14 ha, p10 12 – p90 17), průměrná
  úrodnost luk u vsi ≈ 56 (v1 ≈ 45). Podíl lesa se nezměnil: 58–66 %, medián 62 %. Místo pro
  vesnici 649–1 242 políček. Vrstva překážek má o ≈ 3 % méně kusů (víc louky, méně lesa u vsi).

- **Generuje server.** Klient dostane hotová data krajiny (výšky, povrch, úrodnost), ne seed.
  Herní logika tak vždy vychází z dat serveru a rozdíly v počítání s desetinnými čísly mezi
  prohlížeči nehrají roli. Cíl velikosti přenosu: řádově stovky kB po kompresi, ne MB.

## Uložení a herní akce

- **Tabulka `settlement`:** id, vlastník (ID hráče z přihlašování), seed krajiny, verze
  vrstev, čas vzniku. Do budoucna přibude typ sídla a stav (nezaložené / vesnice / …).
- **Use-case „vstup do hry“** (`packages/game/src/application/`): když hráč nemá sídlo, vytvoří
  ho s novým seedem; jinak vrátí stávající. Vrací sídlo a jeho vygenerovanou krajinu.
  - Porty: repozitář sídel, zdroj nových seedů (náhoda zvenku, ne z domény).
  - Souběžné požadavky (dvě karty při prvním vstupu) nesmí vytvořit dvě první sídla.
- **Adaptér:** Drizzle repozitář v `packages/db/src/adapters/`, migrace přes `db:generate`.
- Přihlašování zůstává mimo hexagon – use-case dostane jen ID hráče.

## Zobrazení

- **Herní plocha `/game`** zobrazí krajinu sídla přes celé okno. Herní datum v rohu, e-mail
  a „Odhlásit“ zůstávají jako překryvná vrstva.
- **Babylon.js** (`@babylonjs/core` + `@babylonjs/loaders` pro glTF), bez React wrapperu.
- **WebGPU se záložním WebGL 2:** při startu se zjistí, zda prohlížeč umí WebGPU
  (`WebGPUEngine.IsSupportedAsync`), a podle toho vznikne `WebGPUEngine`, nebo `Engine`
  (WebGL 2). Hra musí běžet i v prohlížečích bez WebGPU (Firefox na Macu a Linuxu) – proto žádné
  compute shadery. Vlastní materiály (voda, barvení terénu, později roční období) přes **Node
  Material**, který generuje shadery pro WebGPU i WebGL.
- **Velikost stahování:** importovat jen používané moduly Babylonu (ne celý balík), 3D část
  načítat až na herní ploše (ne na úvodní stránce a přihlášení).
- **Hranice React ↔ Babylon:** 3D scéna je obyčejná TypeScript třída bez Reactu (adaptér
  zobrazení). React komponenta herní plochy jen vytvoří plátno a scénu, předá jí data a poslouchá
  její události, při odchodu ze stránky scénu i engine uvolní:
  - **dovnitř scény:** data krajiny (později stavby, roční období z kalendáře, režim umisťování
    stavby),
  - **ven ze scény:** políčko pod kurzorem (později kliknutí na políčko či stavbu).
- **Rozhraní nad scénou je React (HTML), ne Babylon GUI:** datum, e-mail a „Odhlásit“, info
  o políčku, později suroviny, nabídky a dialogy – texty, formuláře a budoucí překlady se tak
  řeší jednou, stejně jako ve zbytku webu.
- **Server stránky předá data krajiny**, klientská komponenta je pošle scéně.
- **Terén:** jedna síť z výškové mapy, povrch míchá textury trávy, lesní půdy, břehu a bahna
  (z 0 A.D., CC BY-SA 3.0). Louky podle tvaru terénu (Martin): na prudkých svazích a ostrých
  hřbetech vystupuje skála – kamenitá půda a skalní výchozy (jako útesy 0 A.D. podle sklonu),
  svahy ke slunci mají sušší trávu, jinde ostrůvky kvetoucí louky; v loukách keře kolem
  osamělých stromů a v ostrůvcích. Jen vzhled – herní data se nemění. **Voda:** hladina
  v hladkém korytě potoka.
- **Stromy a další objekty jsou 3D modely** (glTF/GLB) – grafika z **0 A.D.** (Wildfire Games,
  CC BY-SA 3.0, Martinova volba), jednotný styl s texturami terénu, smí do veřejného repa
  s uvedením autora. Dřeviny lesa: dub, buk, bříza a jedle (modely `spruce-*` jsou jedle z 0 A.D.),
  každá ve dvou podobách, natočení a velikost odvozené ze seedu. Skladba podle středověkého
  lesa pahorkatiny (Martin): okraj světlomilný – dub 45 %, bříza 25 %, buk 25 %, jehličnan
  nejvýš 5 %; uvnitř buk 35 %, dub 30 %, bříza 10 %, jedle 10–25 % podle výšky ve skupinách;
  přechod plynule 10–30 m od hranice. Hranice lesa je ve scéně vyhlazená a zvlněná (herní data
  políček se nemění). **Okraj lesa tvoří 2–3 řady 3D stromů** (Martin), před nimi řidší lem
  a ojedinělé stromy v louce (mimo okolí místa pro vesnici). **Stromy mimo les** (Martin):
  v loukách osamělé mohutné duby a jilmy, jednotlivě i ve skupinkách – někde parková louka,
  jinde rozlehlá volná plocha; podél potoka břehový porost topolů a jilmů s mezerami (olše
  v 0 A.D. chybí). Na skalách a suchých hřbetech borovice (reliktní bory; přímořská borovice
  z 0 A.D. vypadá jako naše borovice lesní), před lesem skupinky mladých stromků (louka zarůstá),
  na okraji lesa souše a padlé stromy, u lesa poblíž vesnice pařezy, v klidné vodě kmeny.
  Herní data políček se nemění; rozmístění stromů je vrstva překážek (viz Stav implementace).
  **Vnitřek lesa tvoří impostory**
  – obrázky týchž stromů vyrenderované pod pevným náklonem kamery (kamera se otáčí jen kolem
  svislé osy, takže obrázek sedí z každého směru); jejich začátek zakrývají řady 3D stromů.
  V lese je tráva (ne hrabanka – Martin), pod stromy ztmavená. Mezery hluboko v lese vyplňuje
  tmavá plocha korun. Vykreslování instancované (thin instances). Modely v `apps/web/public/models/`,
  licence v `apps/web/public/models/LICENSES.md`, převod z 0 A.D. v `tools/blender/`.
- **Kamera** jako v AoE2 – perspektiva šikmo shora (≈ 45°). Ovládání myší: táhnutí levým
  tlačítkem = posun, kolečko = přiblížení (s limity, nesmí se dostat pod terén ani daleko od
  krajiny), táhnutí pravým tlačítkem = otočení kolem svislé osy. Klávesnice: WASD/šipky = posun,
  Q/E = otočení. **Přiblížení jako v 0 A.D.** (Martin): výchozí 120 m od cíle, nejblíž 50 m,
  zorný úhel 45°; nejdál 1,4 km, aby šla přehlédnout celá krajina.
- **Info o políčku pod kurzorem:** povrch a úrodnost – pomůže hráči plánovat, kde založit
  vesnici.
- **Zvuky krajiny** (Martin, podle 0 A.D.): ptáci letního dne všude (stejná stopa jako ambient
  v 0 A.D.), u okraje lesa navíc zpěv ptáků, v lese a u něj vítr v listí, potok jen tam, kde
  teče přes oblázky (Martin) – nad bahnem, pískem a v tůních je tichý; mírný proud a prudká
  peřej se prolínají podle rychlosti. Hlasitost podle toho, kam se kamera dívá:
  zdroje v záběru, blíž = hlasitěji (jako 0 A.D. ∝ 1 / vzdálenost), při oddálení vše tišší, ale
  ptáci nezmizí. Zvuk začne po prvním kliknutí (pravidlo prohlížečů), přepínač vpravo nahoře si
  volbu pamatuje. Zvuky z 0 A.D. (CC BY-SA 3.0, Wildfire Games), licence a původní soubory
  v `apps/web/public/audio/LICENSE.md`, převod `tools/audio/ambient.sh`.
- **Zvířata** (Martin, podle 0 A.D.): v tůních a klidné vodě krouží hejna ryb (občas některá
  vyskočí nad hladinu), nad loukami u lesa krouží hejna vran a výš jedno káně. **Jen ozdoba** –
  žádná herní mechanika; lov, rybolov a chov zvířat se navrhnou později. Hýbou se jen v záběru
  (jako voda), při omezeném pohybu stojí. Modely z 0 A.D. (CC BY-SA 3.0, Wildfire Games),
  licence v `apps/web/public/models/fauna/LICENSES.md`.
- **Výkon:** plynule (≈ 60 fps) na běžném notebooku; krajina se zobrazí do ≈ 2 s od načtení
  stránky. Generování ze seedu musí být rychlé (cíl desítky ms); případně si server hotovou
  krajinu drží v paměti.

## Prémiové krajiny ve scéně

Premium-landscapes.md – Vzhled („každý typ musí být vidět“); podrobnosti návrh Clauda. Jen vzhled
– žádné překážky ani herní data; průměrná krajina vypadá bit po bitu jako dřív (výšková síť,
ozdoby, ryby, povrch, minimapa i snímky obrazovky).

- **Řeka** jde stejnou cestou jako potok: koryto, hladina, břehy, dno podle proudu, led, rákos,
  lekníny, kmeny, ryby i zvuk vody. Koryto řeky je hlubší (2 m, potok 1 m), brod mělký jako
  mělčina potoka. Řeka nemá tůně a teče aspoň jako středně rychlý potok (≈ 0,9 m/s) – v zimě
  zamrzne jen u břehů, kalnější a klidnější než bystřina.
- **Cena vody:** led se na hladině počítá jen v zimě (v létě je výsledek stejný) – voda je v létě
  o ≈ 45 % levnější a řeka v záběru stojí méně než dnešní potok (GPU, 3024 × 1800 px: potok dřív
  0,39–0,46 ms, řeka v záběru 0,26–0,31 ms; celá mapa s řekou 0,04–0,15 ms jako dřív 0,09–0,11).
  Ověřeno znovu 7. 11. 2026 po sloučení s dnešním kódem (WebGPU, 1400 × 860 px, seed 42, stejná
  kamera u přístaviště, 120 snímků): GPU s řekou 0,21–0,26 ms, průměrná krajina 0,21 ms
  (v průměru +12 %, mez plánu 20 %), CPU snímku 1,4 ms proti 1,5 ms, nejdelší snímek 17,5–17,9 ms
  v obou (takt obrazovky).
- **Na terénu:** zlatonosný náplav – zlatavý písek na vnitřní straně oblouku; rudiště – rezavé
  bahno s loužemi; hliniště – šedookrový jíl; lom –
  světlá suť a vápenec ve stěně; ložisko zlata – zlatavé výchozy na světlé kamenité drti
  a šedé kameny po paseče; pramen – tůňka a stružka po spádu; brod – kůly s otýpkou slámy na obou březích; stezka přes brod a sedlo –
  vyšlapaná cesta (lesem zatím pod korunami – průsek dostane s cestou vsi); sedlo – mohyla
  z kamenů s kůlem; posvátná hora – holé temeno s kamenným kruhem; brtě – klátové úly na okraji
  lesa nejblíž brti (brtě stojí 30–90 m v lese, pod korunami by nebyly vidět); honitba – rákosí
  mokřadu, kaliště zvěře a zvěřní stezky; úrodná krajina – svěží hustá tráva a víc květů kolem
  vsi; jižní svahy – teplý suchý trávník s květy. Náplav
  scéna posune na břeh (vyhlazené koryto scény bývá širší než voda po políčkách).
- **Horský průsmyk:** generátor stáhne vnější svah pohraničních hor k terénu na okraji mapy
  (okraj jako v průměrné krajině), scéna terén u okraje nemění – hory nekončí svislou stěnou.
  Kamera se do svahu hory nezaboří – cíl kamery se zvedne, aby zůstala 4 m nad terénem (dřív byla u hřbetu pod terénem a ukazovala oblohu).
- **Minimapa:** prvky v barvách podle druhu – naleziště obrysem s výplní, půda a les obrysem,
  stezka čarou, místa (brod, pramen, sedlo, brtě) kosočtvercem; řeka je
  voda obrázku krajiny.
- **Vývojový náhled:** `/dev/landscape?seed=42&premium=mountain-pass` – odkazy všech typů
  a „průměrná“ pro porovnání na stejném seedu; po načtení pohled na hlavní prvek od vsi,
  tlačítka Prvek a Obrysy prvků.

## Den a noc

Martin (19. 10. 2026): „A pokud tedy den trvá 86 sekund, zkusil bys tam přidat i pohyb slunce po
obloze a tím pádem i noc?“ – a k návrhu níž: „Ok, uděláme to, jak říkáš.“

Herní den trvá ve skutečném čase ≈ 86 s, hodina dne je část dne, která od jeho začátku uplynula
(`realTimeOf` – `dayHourAt` v `apps/web/lib/scene/day-light.ts`). Jen vzhled, žádná pravidla.

**Návrh (schválený; podrobnosti návrh Clauda):**

1. **Délka dne podle ročního období** jako v Čechách (50° s. š.): v létě světlo ≈ 16 h, v zimě
   ≈ 8 h. Slunce jde po obloze podle dne v roce a hodiny (deklinace a hodinový úhel – jednoduchý
   astronomický výpočet, pravý sluneční čas). Ve scéně je dráha stylizovaná: slunce v poledne
   referenčního dne svítí přesně jako dřív (`SUN_DIRECTION`, výška ≈ 34,5°), skutečná výška se
   na výšku ve scéně převádí měkce (na obzoru 8°, výš se sbíhá k 34,5° – krajina je laděná na
   nízké slunce) a dráha je otočená kolem svislé osy tak, aby poledne svítilo ze směru
   `SUN_DIRECTION`. V zimě je polední slunce níž (stíny delší).
2. **Svítání a soumrak** trvají pár sekund skutečného času (od výšky slunce 10° po plnou noc
   −12° v létě ≈ 10 s): zlatá hodinka (teplé slunce, opar do zlatova), západ (silné nízké
   zlatavé slunce – na sněhu broskvový až zlatý nádech, modrofialové stíny), soumrak (šero se
   studeným modrým světlem, u obzoru oranžovorůžová obloha a hustší teplý opar, zem méně sytá
   a čitelná), modrá hodinka, noc. Fáze se míchají podle skutečné výšky slunce; ráno je navíc
   hustší opar. Druhé kolo ladění (19. 10. 2026): soumrak byl hnědý „bahnitý“, zimní západ
   růžový jako omítka a letní noc do tyrkysova – noc má teď v létě i v zimě studenou modrou.
3. **Noc měsíčně modrá a čitelná**, ne černá – hráč v noci dál hraje (noc je každou minutu a
   půl). Hlavní světlo je v noci měsíc (vždy úplněk naproti slunci – v zimě vysoko, v létě
   nízko) se slabším stínem, obloha rozptýlí modré světlo a obraz dostane filtr jako ve filmu
   („day for night“ – `ColorCurves` zpracování obrazu: zmodrá a ztratí sytost; samotné modré
   světlo zelenou trávu jen ztmaví). Slunce dosvítí ještě kus pod obzorem (do −3,5°, síla
   slábne ≈ 2 s) a na měsíc se přepne, když hlavní světlo nesvítí – bez skoku.
4. **Materiály bez světla** (impostory se světlem zapečeným v atlasu, dým) se v soumraku a v noci
   jen přibarví a ztmaví tónem (podíl osvětlení roviny teď a v poledne) – atlas se
   nepřekresluje. Voda odráží barvu oblohy fáze, třpytí se v barvě slunce nebo měsíce; opar
   a pozadí (obloha) jdou s fází.
5. **Roční období se s denní dobou skládají:** přes den platí světlo ročního období beze změny
   (`season-look.ts`), denní doba ho jen přebarví a ztlumí; sníh, led a listí se nemění.

**Fáze 1 (hotovo 19. 10. 2026):** jen vývojový náhled `/dev/landscape` – posuvník „Hodina“
(0–24 h, s výškou slunce), „▶ Přehrát den“ (den za ≈ 86 s, i spolu s „přehrát rok“) a „Bez
denní doby“. Hra `/game` zůstává beze změny – pevné odpolední slunce a světlo ročního období.
**Do hry až po Martinově schválení vzhledu.**

**Fáze 2 (až po schválení):** hra dostane hodiny dne ze světa (`setDayClock` s `dayHourAt`;
filtr obrazu zapnout hned při vytvoření scény, ať se shadery nepřekládají za hry); v noci lidé
jdou domů (postavy z polí k domům), z dýmníků dým, z domů prosvítá oheň, zvířata u domů a
v ohradách – `DayLight.night` (0–1) je k tomu připravené. Zvuky noci (cvrkot, sova, ticho ptáků)
později.

**Výkon:**

- Světlo se při pohybu přepočítá 10× za sekundu (`DAY_LIGHT_MS`, slunce se mezi tím pootočí
  o méně než půl stupně) a scéna se překreslí jen při znatelné změně – v taktu animací, na
  pozadí a v nečinnosti méně, ve skryté záložce vůbec; při omezeném pohybu po krocích jednou za
  sekundu. Výpočet světla ≈ 0,1 ms.
- **Stínová mapa** (4096², celá krajina, ≈ 7,7 M trojúhelníků vrhačů) se obnoví, až se směr
  světla od posledního vykreslení mapy pootočí o 1,5° (`SHADOW_STEP_DEG` – stín 25m stromu
  poskočí o ≈ 1 m); při přehrávání dne ≈ 2× za sekundu. Osvětlení se mění plynule, stíny mezi
  obnovami čtou matici, se kterou se mapa kreslila (nesjedou od stromů). Když stíny nejsou vidět
  (soumrak, slunce těsně nad obzorem), mapa se neobnovuje a obnoví se, až budou. Jedno vykreslení
  mapy stojí na Apple M1 Pro ≈ 6–9 ms (WebGL 2 přes Metal, s čekáním na GPU), CPU záznamu ≈ 1 ms;
  běžný snímek ≈ 3–4 ms. Mapa jen „kolem kamery“ by levnější nebyla: Babylon vrhače do stínové
  mapy neořezává, vrcholů by bylo stejně (výřez kolem kamery by potřeboval vlastní ořez instancí
  po čtvercích jako `scenery-culling.ts` – námět, kdyby obnova na slabších GPU drhla).
- Vývojový ukazatel výkonu ukazuje obnovy stínové mapy za sekundu a CPU jednoho vykreslení.

## Skály u potoka

Martin (20. 10. 2026):

> „Chtěl bych si ještě pohrát s krajinou. Měli bychom přidat nějaké skály. Např potok, když velmi
> prudce mění směr jako tady ([snímek: potok, který se v lese stočí skoro v pravém úhlu]) tak by to
> v přírodě nejspíš neudělal, kdyby tam netrčela nějaká skála. Tam kde je naopak oblouk větší, tak
> to bývá na skálu vymleté na vnější straně toho oblouku. Koukni se na mapu, jak třeba vypadá údolí
> Berounky.“

> „Vlastně mě k těm potokům napadá ještě něco. Koukni se na pravěká a slovanská hradiště v Čechách
> a na Moravě. Většinou se nacházela na nějakém vhodném ostrohu. Potok by měl být schopný takový
> ostroh vytvořit.“

Na doplňující otázky: **jen nová sídla** – Vlkov a uložená sídla zůstanou beze změny. Výška
skalních břehů: „Podle mě to může být různé. Koukni se na nějaké potoky v Čechách jako příklad“.
Rešerše (údolí Berounky, Prokopské údolí, Divoká Šárka, Kocába, Doubrava, hradiště na ostrožnách):
[research/2026-10-20-stream-rocks.md](research/2026-10-20-stream-rocks.md). Podrobnosti jsou
návrh Clauda, čísla v `stream-rocks.ts` (`SHARP_BEND`, `ROCK_SPUR`, `CUT_BANK`, `PROMONTORY`,
`ROCK_FREE_SITE`).

- **Ostrý ohyb = skalní ostroh.** Volný meandr má poloměr oblouku 2–3 šířky koryta; kde poloměr osy
  klesne pod **1,5 šířky koryta** a oblouk se stočí přes **50°** (`sharpBends`), potok se opírá
  o skálu. Na vnější straně ohybu – tam, kam by jinak tekl rovně – vyroste skalní ostroh **4–9 m**
  nad hladinou (víc, když je okolí vyšší): zvýšené temeno (střed ≈ 20 m za okrajem vody) a skalní stěna
  podél ohybu (± 50 m).
- **Velký oblouk = nárazový břeh.** Na vnější straně oblouků (poloměr do ≈ 10 políček, stočení od
  40°, plně od 80°) se terén u vody zvedne do strmého břehu. **Výška podle místa:** v rovině 1,5 m
  hlinitý nárazový břeh, s každým metrem, o který okolí (2–5 políček za vodou v původním terénu)
  převyšuje hladinu nad 2 m, o 0,45 m víc, nejvýš **8 m**; podél toku se mírně mění (± 15 %). Za
  stěnou je terasa, která do ≈ 75 m dozní do okolního terénu – ne val, ani schod. Vnitřní strana
  oblouku zůstane mírná s náplavem (jako dřív).
- **Skála, nebo hlína:** od stěny ≈ 2,5 m přibývá skály, od 5 m je to skalní stěna – textura skály
  na čele a horní hraně, pod čelem suťový svah (štěrk), na hraně skalní výchozy a pod stěnou suť
  (balvany, mechem porostlé kameny) ve vrstvě překážek a balvany v korytě (ozdoba vody). Nižší
  břeh je hlinitý (textura břehu).
- **Ostrožna nad zaříznutým meandrem.** Hradiště stála na ostrožnách – výběžek nad tokem se
  2–3 prudkými stranami a úzkou šíjí (Levý Hradec, Tetín, Budeč, Libušín, sv. Hypolit); vzniká na
  soutoku nebo v jádru zaříznutého meandru. Krajina má jeden potok, a tak hra dělá jádro meandru:
  potok se zařízne smyčkou tvaru Ω (poloměr osy 5–6,2 políčka, ramena u šíje 5,6–6,4 políčka od
  sebe) do návrší a uprostřed zůstane ostrožna – plocha nahoře **0,7–1,5 ha** (rovná, jen
  s původním zvlněním), **8–12 m** nad nejvyšší hladinou smyčky (potok ve smyčce klesá, u dolní paty
  i o 5 m), ze 2–3 stran prudké svahy, na jedné straně šíje – nahoře 15–50 m široká. Vnější strana
  smyčky je skalní stěna (nárazový břeh), strana ostrožny zalesněný svah 0,42 m/m v celé výšce –
  neprůchodný (nad 0,30), ale ne skála (pod 0,45; návrh Clauda 2. 12. 2026). Okolí smyčky se srovná do výšky plochy a za ≈ 135 m dozní do původního
  terénu (návrší, do kterého se meandr zařízl). **Jen kde to terén dovolí** – okolí smyčky je
  v původním terénu aspoň 8 m nad potokem, úsek trasy je skoro rovný, bez tůní a brodů, daleko
  od místa pro vesnici, od okrajů mapy i od ostatních částí potoka – vychází na **≈ 1 z 7–8 map**
  (13,5 % přijatých krajin). Ostrožna je zvláštní místo, ne na každé mapě.
- **Data ostrožny** (pro budoucí hradiště a zvláštní místa krajiny, zatím bez herní funkce):
  `Landscape.promontories` / `promontoriesOf(landscape)` – druh (`kind: 'meander'`; soutok
  a vyvýšenina nad brodem přibudou s dalšími toky), obrys plochy nahoře (políčka), šíje (dva body
  napříč nejužším místem), střed, výška nad potokem a plocha. Krajina terénu 1 ostrožny nemá.
- **Co se nemění:** osa potoka, šířky, hladina, brody a tůně jsou stejné jako v terénu 1 (bez
  ostrožny bit po bitu – výšky jen přibudou, nejnižší místo krajiny zůstane), vodní políčka i jejich
  dno, skála do koryta nezasáhne (čelo stěny začíná přesně na okraji vody). Smyčka ostrožny
  nahradí jen úsek bez tůní a brodů. **Místo vsi a louky u vsi skály nezaberou:** do 450 m od
  místa pro vesnici žádné skály, plně až od 630 m; střed ostrožny nejméně 660 m od vsi, trasa pod šíjí nejméně 480 m.
- **Herní důsledky** stávajícími mechanismy: skalní výchozy jsou překážky (stavět ani zakládat pole
  na nich nejde), prudký svah blokuje pole a pastvu, pěšiny ho obcházejí (cena chůze podle sklonu),
  vozová síť nevyjede nad 10 %.
- **Data a scéna:** výška stěny u každého bodu osy (`StreamPoint.bankLeft` / `bankRight`, m nad
  hladinou, terén 2) – jde do prohlížeče ve Float32 s osou (`landscape-transfer.ts`), osa potoka ve
  světě ji vrací v dotazu (`StreamSample.bank`). Scéna (`render-surface.ts`) postaví čelo stěny od
  okraje vody: suťový svah do 30 % šířky čela a 20 % výšky, pak čelo (šířka 0,8 × výška, 1,5–9 m;
  na vnitřní straně oblouku – svah ostrožny – až 3× širší), nahoře drží výšku stěny a naváže na
  terén krajiny. Shadery terénu stejné – skála podle `rockinessAt` (sklon) a na stěnách textura
  skály a suti (`ground-layers.ts`). Vrstva překážek 2 (`cliff-rocks.ts`, zdroj `cliffRock`)
  přidá výchozy na hranu skalních stěn a suť pod ně; výchozy podle sklonu se do 25 m od stěn
  nekladou (zaplnily by celý pás kolem stěny).
- **Verze:** **terén 2** (skály, ostrožna) a **vrstva překážek 2** (skály a suť na stěnách) pro nová
  sídla – `CURRENT_LAYER_VERSIONS = { terrain: 2, vegetation: 2, fertility: 2, obstacles: 2 }`.
  Vegetace a úrodnost zůstaly ve verzi 2: jsou to stejné funkce, jen nad jiným terénem (jako vrstva
  překážek 1 nad vegetací 2). Vrstva překážek dostala novou verzi, protože přibyl rozmisťovač
  (pravidlo „Co vrstvu překážek mění“). Předchozí verze nových sídel jsou
  `PREVIOUS_LAYER_VERSIONS` (`{ 1, 2, 2, 1 }`), původní `INITIAL_LAYER_VERSIONS` – obě se generují
  dál bit po bitu stejně (zlaté otisky v `generate.test.ts`, `obstacles.test.ts`). Terén 2 má
  v otiscích vlastní hodnoty.
- **Pásmo srovnatelnosti** platí dál beze změny (`BAND_V2` – pásmo se vybírá podle vegetace
  a úrodnosti). Úrodných políček je o ≈ 3 % méně (skály a terasy na vnější straně oblouků),
  louky u vsi stejně.
- **Náhled:** `/dev/landscape?seed=…` (nové vrstvy), `&layers=previous` (bez skal – na stejném
  seedu), `&layers=initial`; v liště seedy s ostrožnou a tlačítko **Ostrožna** (kamera k ní,
  obrys plochy oranžově, šíje červeně).

**Naměřeno** (`measure-landscapes.ts 200`, 20. 10. 2026):

| Metrika                              | Předchozí (terén 1) | Nové (terén 2)          |
| ------------------------------------ | ------------------- | ----------------------- |
| krajiny v pásmu na první pokus       | 95,0 %              | 93,0 %                  |
| nejvíc pokusů                        | 2                   | 2                       |
| čas jednoho pokusu                   | 34,8 ms             | 39,1 ms                 |
| louka do 600 m od vsi (medián)       | 60,1 ha             | 60,1 ha                 |
| z toho úrodnost ≥ 60 (medián)        | 34,4 ha             | 34,3 ha                 |
| úrodná políčka v krajině (medián)    | 3 036               | 2 956                   |
| podíl lesa (medián)                  | 62,3 %              | 62,3 %                  |
| ostrožna                             | –                   | 13,5 % krajin           |
| plocha / výška ostrožny (medián)     | –                   | 1,06 ha / 9,8 m         |
| nejvyšší stěna na mapě (p10–p90)     | –                   | 6,3–9,7 m (max 14,6)    |
| podíl osy se stěnou nad 3 m (medián) | –                   | 10 % (s ostrožnou 34 %) |
| vrstva překážek (medián kusů, čas)   | 66 409, 248 ms      | 66 435, 247 ms          |

## Místa pro hrad v průměrné krajině (Martin 2. 12. 2026)

Martin 2. 12. 2026: „A ještě potřebuju pořešit průměrnou krajinu - potřebuju aby na některých
průměrných krajinách potok meandroval tak, ayb vytvořil přirozenou pevnost. Stejně tak na části
průměrných krajin by měl být soutok potoků a nad ním ostrožna. Je to proto, že hráč bude
v pozdějších fázích hry obhospodařovat víc krajin, v případě krále třeba celou zemi a bude
potřebovat budovat hrady“. Na návrh, aby místo pro hrad měla zhruba každá čtvrtá průměrná mapa:
„Ano“.

- **Potok ve smyčce** – dnešní ostrožna nad zaříznutým meandrem (Skály u potoka; ≈ 1 z 7–8 map,
  plocha 0,7–1,4 ha, 8–12 m nad potokem) zůstává; po změnách 2. 12. (česká údolí, ne kaňony;
  neprůchodný svah) se ověří, že ji chrání voda a neprůchodné svahy a uzavře ji krátká hradba přes
  šíji (návrh Clauda) – ověřeno a opraveno, viz Změřeno.
- **Soutok potoků s ostrožnou** (nové, návrh Clauda): do mapy přiteče druhý, menší potok a spojí
  se s potokem mapy; v klínu mezi nimi ostrožna s plochou ≈ 0,5–2 ha, 10–25 m nad vodou, šíjí do
  vyšší krajiny, zalesněnými svahy a skálou jen v krátkých úsecích – na zhruba stejném podílu map
  jako potok ve smyčce, takže místo pro hrad má zhruba každá čtvrtá průměrná mapa.
- Průměrné mapy s místem pro hrad zůstávají v pásmu srovnatelnosti (`checkBand`) – úrodností ani
  loukami u vsi nevybočí. Změna krajiny – hotová před spuštěním (do té doby se mění současná
  vrstva).

### Tvar soutoku potoků (návrh Clauda, 2. 12. 2026)

- **Kde:** jen průměrná mapa bez smyčky a bez průsmyku, los z vlastního seedu (ostatní mapy zůstanou
  bit po bitu stejné), a jen kde to terén dovolí: soutok aspoň 600 m od místa pro vesnici
  a 270 m od okraje, daleko od tůní a brodů potoka; přítok přiteče od okraje mapy a k okraji
  má od soutoku 300–660 m (delší přítok by mapě přidal moc úrodné nivy) a vsi se vyhne aspoň
  o 390 m. Smyčka a soutok nikdy na téže mapě – stačí jedno místo pro hrad.
- **Přítok nenavazuje na sousední mapu:** potoky se přes okraje map nenavazují (world-skeleton.md
  – Ne-cíle: „Navázání ostatního terénu (výšky, potoky, lesy) přes okraje – švy zůstávají“) –
  přítok tedy teče od okraje jako potok mapy, bez bodu kostry.
- **Přítok:** ≈ 0,6 šířky potoka a menší meandry, posledních 120 m teče rovně a vlévá se pod
  úhlem 40–60°; má brod (mělčinu) jako potok, hladina v soutoku je hladina potoka.
- **Ostrožna v klínu:** plošina – ovál podél osy klínu, 0,5–1,5 ha podle losu (s horní hranou
  svahu změřeno o ≈ 0,2 ha víc), 13–21 m nad hladinou v soutoku (výš, když je dno údolí kolem
  vysoko – bok aspoň 10 m, viz níž), co nejblíž soutoku, kam se
  vejde; boky svahem 0,42 m/m (neprůchodný, ještě ne skála) dolů k rovnému dnu údolí obou toků
  (souš klínu kolem ostrožny klesne, i když byla výš); čelo nad soutokem stejně prudké. Šíje –
  hřbet ≈ 40 m široký s mírným poklesem 1,5 m do vyšší krajiny za ní (o 2 m nad plošinou, dozní
  do okolí). Plošina mimo 0,5–2 ha = mapa bez soutoku. Data: ostrožna `stream-confluence`
  (obrys, šíje, střed, výška, plocha) a osa přítoku.
- **Bok aspoň 10 m nad dnem údolí** (návrh Clauda, 2. 12. 2026): toky nad soutokem stoupají a široké
  dno klínu leží výš než hladina v soutoku, takže bok plošiny mohl být jen ≈ 6 m (jedno políčko) –
  svah pak plošinu neuzavřel. Plošina se zvedne aspoň 10 m nad nejvyšší dno údolí v pásu 15–30 m
  za ní (výška nad hladinou v soutoku pak 14–21 m, výjimečně víc).

### Změřeno 2. 12. 2026 (návrh Clauda)

Průměrné mapy, seedy 1–300 (přijatá krajina). **Uzavřeno** = z plošiny se po mřížce sklonu
(body po 3,75 m) s průchozím sklonem pod 0,30 nedojde dál než 75 m za obrys, když přes šíji stojí
hradba – úsečka mezi body šíje, případně prodloužená do svahu (počítá se jen svah, voda je
průchozí – i brodem nebo přes potok by se dovnitř nedostal nikdo). Hradba = nejkratší taková.

|                 | map       | plocha     | výška nad vodou | uzavře svah a hradba | hradba přes šíji      |
| --------------- | --------- | ---------- | --------------- | -------------------- | --------------------- |
| potok ve smyčce | 39 (13 %) | 0,7–1,5 ha | 8–12 m          | 39 z 39              | medián 33 m (15–54 m) |
| soutok potoků   | 40 (13 %) | 0,6–1,6 ha | 14–21 m         | 40 z 40              | medián 48 m (45–60 m) |

- Místo pro hrad má 79 z 300 map (≈ každá čtvrtá). Ze vsi se na plošinu dojde na všech
  (brodem a po svahu do 0,30 m/m). Pokusů pásma 327 místo 320 bez míst pro hrad (+2 %).
- **Oprava 2. 12. (kolo 2):** dřív svah neuzavřel plošinu na 6 z 39 map se smyčkou (hradba
  až ≈ 150 m, jinde chránil jen potok) a na 15 ze 40 map se soutokem. Příčina: výška plošiny se
  měřila od nejnižší hladiny – potok ve smyčce u dolní paty klesne až o 5 m, takže nad zbytkem
  smyčky byla plošina jen ≈ 6–7 m a strana ostrožny mírný svah ≈ 0,2–0,3 m/m (z toho 16 %
  skalní stěna); u soutoku stoupají toky nad soutokem a dno klínu, bok byl jen ≈ 6 m. Teď je
  plošina smyčky 8–12 m nad nejvyšší hladinou smyčky a strana ostrožny zalesněný svah 0,42 m/m
  (skály na ní ≈ 2 % místo 16 %), u soutoku je bok aspoň 10 m nad dnem údolí. Hradba přes šíji
  smyčky klesla z mediánu 41 m na 33 m (šíje je nahoře užší – 15–50 m). Počet map se smyčkou
  i soutokem a pokusy pásma se nezměnily.
- **Pásmo:** soutok přidá mapě úrodnou nivu přítoku – průměrně ≈ +460 úrodných políček (≈ 10 ha)
  proti téže mapě bez soutoku; 77 % map se soutokem projde pásmem na první pokus (ostatní
  zkusí generátor znovu, většinou nad horní mezí úrodnosti). Proto přítok k okraji nejvýš 660 m.

## Úpravy terénu (vozová cesta)

Vozová cesta ([roads.md](roads.md) – Vozová cesta; Martin, 20. 10. 2026: „Pokud budou překážet
svahy, vyhloubí se úvoz nebo udělá násep.“) je první stavba, která mění tvar terénu. Podrobnosti
návrh Clauda.

- **Krajina se nemění.** Výšky krajiny (`Landscape.heights`) zůstanou, jak je vygeneroval
  generátor. Úpravy jsou **čistá funkce stavu vsi**: stav ukládá jen profil osy vozové cesty
  (body a navržené výšky pláně na cm, brody) a úseky stavby (`VillageRoads.earthworks`), ne
  mřížku. Z nich `terrainEditsOf` / `terrainEditsFrom` (`paths/earthworks.ts`) složí úsečky pláně
  v rejstříku po 16 m a `editedHeight(edits, x, z, natural)` dá výšku v bodě: pláň 5,5 m
  v navržené výšce, za ní svah 1 : 1 k původnímu terénu (úvoz dolů, násep nahoru), dál beze změny.
  Kde se úpravy dvou cest potkají, platí bližší. Brod se neupravuje. `groundHeightAt` = upravená
  výška nad terénem krajiny – jen deterministická matematika (soubor je v deterministické vrstvě,
  hlídá ESLint), stejně na serveru i v prohlížeči.
- **Kdo je používá:** terén pěšin (`withTerrainEdits` přepočítá výšky a sklon buněk v dosahu
  úprav) – síť pěšin, vzdálenosti chůze a vozová síť (po úvozu vůz jede rovně), hledání trasy
  další vozové cesty. Sítě berou jen **hotové úseky** (síť se nepřepočítává každý den stavby),
  scéna i rozestavěný kus podle průběhu.
- **Scéna:** jemná výšková síť scény (`render-surface.ts`) se upraví stejnou funkcí nad
  vyhlazeným terénem scény (`terrain-edits.ts` – jen obdélník kolem cest a jen při změně profilu,
  ve vodě nic), síť terénu dostane nové výšky a normály (`TerrainMesh.setTerrainEdits`), pick
  terénu (`terrain-pick.ts`) jde po upravené síti. Pole, pěšiny, cesty, stromy u cest a kolíky
  se přestaví jen tam, kde se terén změnil; postavy, zvířata, vozy a stromy stojí na upraveném
  terénu (výška scény). Svahy úvozu a náspu mají obtisk holé hlíny, který za 6 let zaroste.
- **Ves bez vozové cesty** má terén bit po bitu jako dřív (bez úprav se nic nepřepočítává –
  hlídají testy).

## Testy

- **Doména:** stejný seed → shodná krajina, jiný seed → jiná; na stovkách seedů splněny dolní
  i horní meze srovnatelnosti; voda souvislá od okraje k okraji; podíl lesa v rozsahu; změna
  seedu vegetace nezmění terén (nezávislost vrstev).
- **Use-case** s in-memory repozitářem: první vstup vytvoří sídlo, další vrátí totéž; souběžné
  první vstupy vytvoří jen jedno.
- **Adaptér** proti databázi `bohemia_test`.
- **E2E:** po přihlášení se na `/game` vykreslí 3D plátno a info o políčku reaguje na kurzor.
  Vzhled se ověřuje ručně (screenshot).

## Rozhodnutí

| Rozhodnutí                                                                   | Kdo                                                                                                                                                                     |
| ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Každé sídlo má vlastní krajinu jako samostatný ostrov                        | Martin                                                                                                                                                                  |
| Krajina ve 3D, vzhled jako AoE2: mírně zvlněná, louky, hodně lesa, potok     | Martin                                                                                                                                                                  |
| Objekty jako 3D modely – stažené nebo vytvořené přes Blender MCP             | Martin                                                                                                                                                                  |
| Startovní krajiny srovnatelně dobré, rozdíly později přes bonusové prvky     | Martin                                                                                                                                                                  |
| Krajina vzniká se sídlem, kamera šikmo shora s posunem a přiblížením         | návrh Clauda, Martin potvrdil                                                                                                                                           |
| Orná půda jako úrodnost terénu, pole až s vesnicí                            | návrh Clauda                                                                                                                                                            |
| Mřížka 128 × 128 po 15 m, ukládá se jen seed a verze vrstev                  | návrh Clauda                                                                                                                                                            |
| Generuje server, klient dostane hotová data                                  | návrh Clauda                                                                                                                                                            |
| Srovnatelnost jako pásmo (dolní i horní meze), místo pro vesnici je louka    | návrh Clauda (z „srovnatelně“)                                                                                                                                          |
| Generování po vrstvách s vlastními verzemi                                   | návrh Clauda                                                                                                                                                            |
| Babylon.js (WebGPU se záložním WebGL 2)                                      | Martin                                                                                                                                                                  |
| Scéna jako samostatná třída bez Reactu, rozhraní nad ní v Reactu (HTML)      | návrh Clauda                                                                                                                                                            |
| Grafika terénu a stromů z 0 A.D. (CC BY-SA 3.0)                              | Martin                                                                                                                                                                  |
| Ovládání kamery (myš + WASD/Q/E), info o políčku pod kurzorem                | návrh Clauda                                                                                                                                                            |
| Zvlněnější terén, meandrující potok s proměnnou šířkou, tůněmi a mělčinami   | návrh Clauda na Martinův požadavek z 16. 10.                                                                                                                            |
| Výchozí a nejbližší přiblížení kamery jako v 0 A.D. (120 m, 50 m, 45°)       | Martin (17. 10.)                                                                                                                                                        |
| Do 600 m od vsi ≈ 60 ha louky (≈ 30 ha úrodné), lužní louky v nivě potoka    | Martin – víc kvalitní louky, 18. 10. 2026                                                                                                                               |
| Jako nové verze vegetace a úrodnosti – stávající sídla si krajinu nechají    | návrh Clauda (podle pravidla o verzích)                                                                                                                                 |
| Den a noc: pohyb slunce podle dne v roce a hodiny, měsíčně modrá čitelná noc | Martin (19. 10. 2026), podrobnosti návrh Clauda                                                                                                                         |
| Den a noc nejdřív jen na vývojovém náhledu, do hry po schválení vzhledu      | Martin (19. 10. 2026)                                                                                                                                                   |
| Skály u potoka – ostrý ohyb o skálu, vymletý břeh na vnější straně oblouku   | Martin (20. 10. 2026)                                                                                                                                                   |
| Ostrožna, kterou vytvoří potok (místo pro hradiště)                          | Martin (20. 10. 2026)                                                                                                                                                   |
| Skály jen pro nová sídla, výška skalních břehů různá podle místa             | Martin (20. 10. 2026)                                                                                                                                                   |
| Ostrý ohyb = poloměr pod 1,5 šířky koryta a stočení přes 50°                 | návrh Clauda (rešerše)                                                                                                                                                  |
| Nárazový břeh 1,5 m v rovině až 8 m v zaříznutém údolí, skála od 2,5–5 m     | návrh Clauda (rešerše)                                                                                                                                                  |
| Ostrožna v jádru zaříznutého meandru (smyčka Ω), soutok až s druhým tokem    | návrh Clauda                                                                                                                                                            |
| Ostrožna 0,7–1,4 ha, 8–12 m nad potokem, na ≈ 1 z 7–8 map                    | návrh Clauda (rešerše zmenšená na mapu); Martin 28. 11. 2026 před spuštěním: „Jo, nechme malé ostrožny i na běžných mapách. Až přijdou do hry hrady, bude se to hodit.“ |
| Kolem vsi do 450 m bez skal, ostrožna nejméně 660 m od vsi                   | návrh Clauda (místo vsi a louky u vsi)                                                                                                                                  |
| Terén 2 a vrstva překážek 2, vegetace a úrodnost beze změny verze            | návrh Clauda (podle pravidla o verzích)                                                                                                                                 |
| Balvany v korytě pod stěnou jen jako ozdoba vody, ne překážka                | návrh Clauda                                                                                                                                                            |

## Stav implementace (v1)

- Modely stromů: **0 A.D.** – 2× jedle (`spruce-*`), dub, buk, bříza; jedle ve scéně dobarvené
  do zelena (textura má hodně hnědých větviček).
- Scéna se kreslí jen při změně pohledu (statická krajina nezatěžuje počítač).
- Terén je ve scéně vizuálně převýšený (`HEIGHT_SCALE = 3`); laditelné spolu se vzhledem.
- **Vrstva překážek (17. 10. 2026, podle fields.md – Překážky jsou herní data):** stromy
  (okraj lesa, vnitřek lesa, louky, břehy, borovice, mladé stromky), souše, padlé stromy,
  pařezy, keře, kameny, balvany a skalní výchozy už nejsou „jen vzhled scény“ – jsou to herní
  data čtvrté vrstvy `obstacles` (verze 1, seed `deriveSeed(seed, 'obstacles')`; sídla uložená
  před ní mají verzi 1 doplněnou). Vzhled zůstal: stejné rozmisťování, hustoty a skladba
  dřevin, jen náhody jsou nově ze seedu vrstvy (jednotlivé stromy stojí jinde, hustota stejná).
  Výjimka z „klient dostane hotová data“: vrstva má ≈ 65–72 tisíc překážek (≈ 470 kB po
  kompresi, krajina samotná ≈ 50 kB), a tak ji prohlížeč generuje sám stejnou funkcí ze
  stejných dat jako server – z krajiny s přesností přenosu a jen s deterministickou
  matematikou (+ − × ÷ √, žádné sin/cos/atan2/hypot, které se mezi JS enginy liší – hlídá
  ESLint); test ověřuje, že výsledek je bit po bitu shodný, **ale jen ve V8** (Node = Chrome).
  Firefox a Safari test nepokrývá – shodu tam drží jen omezení na přesně zaokrouhlované
  operace. Generování trvá ≈ 230–350 ms (stejně jako dřív rozmisťování ve scéně), na serveru
  jednou na krajinu v mezipaměti (vrstva ≈ 1,8–2,0 MB paměti, pole lesa se nedrží). Rákos,
  orobinec, lekníny, kmeny v potoce a zvířata zůstávají jen ozdobou scény. Pásmo
  srovnatelnosti se nemění.
- **Co vrstvu překážek mění** (po ostrém spuštění jen novou verzí vrstvy, zlatý otisk v testech to
  hlídá): rozmisťovače (`landscape/obstacles/`), pole lesa (`forest-field.ts`), osa potoka ve
  světě (`stream-geometry.ts`), tvar terénu (`relief.ts`, `SUN_RAYS`), `det-math.ts`,
  `transferPrecision` i přesnost kodéru ve webu (`landscape-transfer.ts`: výšky na cm, osa potoka
  ve Float32), pomocné funkce `world.ts`, `deriveSeed` a `createRandom`, verze `simplex-noise`
  (připnutá bez stříšky), číslování `OBSTACLE_SOURCES` (id) a `VILLAGE_CLEARING_TILES` – a
  samozřejmě generátor krajiny, ze které vrstva vychází. `streamCenterline` (`deriveFlow`) přitom
  řídí i vzhled vody a zvuk potoka – ladění vody přes osu potoka změní i vrstvu, vzhledovou část
  je pak třeba oddělit.
- **Verze vrstev 2 – víc kvalitní louky (18. 10. 2026):** nová sídla mají
  `{ terrain: 1, vegetation: 2, fertility: 2, obstacles: 1 }`, uložená sídla s verzemi 1 si
  krajinu nechají (sídlo nese verze i seed přijatého pokusu, pásmo se vybírá podle verzí –
  `bandFor`). Terén se nemění (stejné výšky i potok jako v1). Vrstva překážek zůstala ve
  verzi 1 – rozmisťovače jsou stejné, jen stojí na jiné vegetaci; zlatý otisk vrstvy má proto
  hodnoty pro krajinu z vrstev 1 (beze změny) i z vrstev 2. U krajin verze 2 je les od vsi dál,
  a tak je u něj méně pařezů (průměrně 6 místo 16). Zlatý otisk samotné krajiny (výšky,
  povrch, úrodnost, místo pro vesnici) hlídá obě verze v `generate.test.ts`. Vývojový náhled
  ukáže původní krajinu přes `/dev/landscape?seed=…&layers=initial` (odkaz „původní vrstvy“).

## Necháno na staviteli

Konkrétní šumový algoritmus a jeho parametry, barvy terénu, osvětlení, formát přenosu dat krajiny, způsob zajištění jediného prvního sídla,
přesné rozmístění stromů v rámci políčka (stačí odvodit z polohy políčka), horní mez
celkové úrodnosti podle měření.

## Brod na každé mapě s potokem (schváleno 14. 11. 2026)

Martin 14. 11. 2026: „Zároveň by každá mapa s potokem měla mít alespoň jeden brod.“ (k pravidlu
„Jen brodem“ – [paths.md](paths.md), Odhad vzdáleností).

- ~~Dnes má potok 1–3 mělčiny, ale za brod síť pěšin uzná jen dost úzkou (`FORD.halfWidthM`), takže
  mapa brod mít nemusí. Návrh Clauda: když žádná mělčina potoka na mapě brodem není, nejbližší ke
  středu mapy se zúží na brod – deterministicky z dnešní geometrie potoka, bez nového losu.~~
  **Zjištěno při implementaci 14. 11. 2026:** mez síti pěšin (poloviční šířka vody do 2,4 m)
  nesplnila žádná mělčina žádné mapy – potok má poloviční šířku aspoň 4,8 m a mělčina ho rozšíří
  na 13–17 m, řeka 12–22 m. Brod v síti pěšin tak neměla žádná vygenerovaná mapa (ani řeka)
  a zúžení by potok na každé mapě stáhlo pod jeho nejmenší šířku (řece by odporovalo „nikdy pod
  25 m ani nad 45 m, i v brodu“). **Návrh Clauda (místo zúžení):** brod je **mělčina** potoka nebo
  řeky, jak ji generátor kreslí (široký mělký úsek – „Mělčiny (brody)“, scéna ji kreslí mělčí; jako
  brod pochodu války), šířka nerozhoduje. Potok má 1–3 mělčiny; potok, který žádnou nemá (≈ 1
  z 10 map soutoku a dřívější přirozené pevnosti – smyčka nebo konec u řeky ji vzaly), ji dostane kolem
  bodu osy nejblíž středu mapy – jako mělčina generátoru ± 3 políčka podél toku, deterministicky,
  bez losu a bez změny šířky koryta; ne v tůni a ne blíž než 4 políčka od obrysu ostrožny (smyčka
  a šíje zaříznutého meandru zůstanou bez brodu jako v generátoru). Řeka má brody 1–2 vždy.
  Čeká na Martinovo potvrzení.
- **Mění současnou vrstvu zpětně** – Martin 14. 11. 2026: „Zatím hra není spuštěná, takže krajiny
  lze měnit i zpětně. Jinak bychom to nikdy neodladili.“ Zlaté otisky krajin se přepíšou; nová
  verze vrstvy až po ostrém spuštění.
- Dnešní vývojové vsi (např. Vlkov) brod dostanou taky; pole za potokem jsou pak dosažitelná přes
  brod. Mapa bez potoka brod nepotřebuje.

### Brod stezky (návrh Clauda, 7. 12. 2026)

Martin 7. 12. 2026 (Cestice): „Přijde mi, že teď nejsou brody přes vodu nikde vykreslené – cesta
jako by vedla po dně a i karavana v Cesticích, když jela přes potok, tak zmizela pod hladinou
a na druhé straně se zase objevila.“ Stezka kostry potok mapy přebrodí tam, kudy vede
(world-skeleton.md – Mapa z kostry; řeku jen brodem), jenže místo přechodu mělčinou nebylo – od 4. 12. tam vede vyšlapaná cesta stezky (markets.md – „tamtudy chodí karavany od nepaměti“), od 5. 12. karavany kupců a cesty mezi vsemi ve scéně, a koryto je tam metr hluboké.

**Návrh Clauda:** kde stezka kostry přejde potok mapy (i přítok), je brod – mělčina ± 3 políčka
podél toku od přechodu, jako brod mapy bez mělčiny výš: bez losu, bez změny šířky koryta, vody
a terénu, i v tůni (stezka tudy vede). Trasa stezky se nemění, takže uložené cesty stezky
v dnešních vsích sedí. Prémiové krajiny ne – jejich stezka je osa prvku a brodem už vede. Mění
současnou vrstvu zpětně (před ostrým spuštěním, jako výš).

## Tvary krajiny a drobné dekorace podle 0 A.D. (schváleno 29. 11. 2026)

Martin 29. 11. 2026 (na otázku, co převzít z map 0 A.D. – dekorace a tvarování krajiny):
„Dekorace - 2. a 3. zní dobře, ale musel bys změřit výkon. Z tvarování krajiny mi zní dobře úplně
všechno“.

Mapy 0 A.D. jsou plné drobné výplně a výrazných tvarů terénu; naše krajina je věrná českým údolím,
ale hladší a prázdnější. Převezmou se drobné dekorace a čtyři tvary terénu. Podrobnosti a čísla
jsou návrh Clauda, Martin je zkontroluje na mapě. **Mění se současná vrstva** (před ostrým
spuštěním – Martin 14. 11. 2026, Brod na každé mapě s potokem), zlaté otisky krajin se přepíšou.
Všechny tvary platí pro průměrnou krajinu i pro prémiové typy, drží se nejméně **150 m od místa
pro vesnici** a mimo brody, stezku kostry a prvky prémiových typů; pásmo srovnatelnosti platí dál.

### Drobné dekorace (jen scéna) – hotové 29. 11. 2026

Ozdoby bez herní funkce jako rákos a lekníny – nejsou ve vrstvě překážek, takže verze vrstev ani
zlaté otisky se nemění. Ve vsi ustupují stavbám, polím, pasekám a průsekům stezek; v zimě mají
kamínky sníh a podrost opadá. Podmínka výkonu (draw cally nejvýš + 4, trojúhelníky ve výchozím
záběru nejvýš + 10 %) – změřeno +4 draw cally a +3 až +5 % trojúhelníků.

- **Podrost v lemu lesa** – pás od ≈ 4 m před hranicí lesa v louce do ≈ 4 m dovnitř (tam ho vidí
  herní kamera, pod korunami by zmizel) – nízký podrost z modelů podrostu 0 A.D., ve shlucích,
  směrem do louky řidší, aby lem nevypadal jako zeď.
- **Kamínky a štěrk** – shluky po 2–4 kamenech (0,4–1 m, drobné kameny jako v 0 A.D.) na březích potoka a řeky
  (víc u rychlé vody a v tůních), na skalnatých svazích a hřbetech a kolem skal a balvanů.

### Rokle a strže

**Hotové 29. 11. 2026** (terén 2).

Zářezy po dešťové vodě na delších svazích – v českých pahorkatinách hlavně v lese.

- 2–6 na mapu, na svazích se spádem 6–35 % dlouhých po spádu aspoň 150 m, ≈ 80 % v lese.
  Spád je doladěný (návrh Clauda, původně 10–35 %): krajina je mírná (převýšení 18–28 m,
  sesypané svahy nejvýš 16 %) – svah se spádem aspoň 10 % po celých 150 m nemá žádná z 20
  změřených map (nejdelší 85–130 m), průměrný spád 6 % na 150 m mají všechny.
- Zářez 3–8 m hluboký, dno 1 políčko, délka 100–350 m; začíná pod hřbetem, ke dnu údolí se
  prohlubuje a končí na úpatí malým náplavovým kuželem. Dno je suché (není voda krajiny).
- Přes strž se chodí po jejích koncích – stačí dnešní cena svahu v síti pěšin.
- Stěny nejvýš 17 % (návrh Clauda) – o něco strmější než nejprudší svahy krajiny (16 %); kde by
  strž napříč svahem měla stěnu strmější, stěna ustoupí. Prudší stěnu by scéna kreslila jako
  schod.
- Les (návrh Clauda): svahy údolí potoka (ústí do 330 m od vody) les mají skoro vždy, vršky
  dál od vody bývají i suché louky – strž na vršku se proto přijme jen někdy (15 %).

Změřeno (60 přijatých průměrných krajin): 2–6 strží na mapu (medián 3), hloubka 3,0–7,2 m
(medián 4,2), délka 105–240 m (medián 150 m – delší svahy krajina skoro nemá), dno v lese 79 %,
nejblíž 273 m od místa pro vesnici a 90 m od vody. Stezka kostry (hledá se z hotové krajiny, strmé stěny obchází) na 60 mapách z kostry strží nevede.
Krok strží trvá ≈ 1 ms na mapu; pokus průměrné krajiny 49 → 42 ms (šum měření), na první pokus
92 → 91 % (100 seedů), louka do 600 m medián 60,3 ha beze změny. Typy s vlastním terénem
(30 seedů, na první pokus): horský průsmyk 70 → 70 %, (zrušená) přirozená pevnost 87 → 87 %, soutok
30 → 27 %; soutok na 100 seedech se stržemi i bez nich stejně (29 %, 264 pokusů bez prvků typu).

### Jezírka, mokřady a prameniště

**Hotové 29. 11. 2026** (terén 2).

- **Mokřad v nivě** – 1–2 na mapu s potokem, na rovném dně údolí (nejvýš 2 m nad hladinou, spád
  do 6 %) 150–600 m od vsi: 0,2–1 ha mokré louky s rákosím a 1–3 tůňky po 1 políčku vody. Tůňky
  jsou voda krajiny (ryby, pole ani stavby na ně nesmí), mokrá louka zůstává loukou (jako mokřad
  honitby). Dno je doladěné (návrh Clauda, původně nejvýš 1 m nad hladinou a spád do 3 %): dno
  údolí kolem potoka je úzké – s původními čísly neměla mokřad víc než polovina map (23 z 30),
  s 2 m a 6 % je bez mokřadu ≈ 1 z 5 map (údolí do V bez rovného dna).
- Tůňka leží uvnitř mokré louky aspoň 2 políčka (30 m) od vody potoka – nespojí se s korytem;
  dno 0,8 m pod nejnižším sousedním políčkem (návrh Clauda).
- **Prameniště** – 1–3 na mapu na úpatí svahu nad dnem údolí potoka: tůňka 1 políčko a stružka
  po spádu k potoku (ve scéně jako stružka posvátného pramene). Obyčejné prameniště nemá skalku
  a není posvátné místo – to zůstává prémiovému posvátnému prameni. Úpatí (návrh Clauda): 45–210 m
  od vody, 0,8–10 m nad hladinou, u tůňky spád do 6 %, svah nad ní aspoň 6 % (krajina je mírná –
  sesypané svahy nejvýš 16 %); stružka nejvýš 360 m, k vodě stále klesá, ne do brodu.
- Přes mokrou louku a stružku se chodí (louka a stružka nejsou voda), tůňku pěšiny obcházejí
  a vesničané z ní smějí nabírat vodu jako z potoka.
- Prvky prémiových typů: kde průchod typu změní terén pod mokřadem nebo prameništěm (řeka,
  ostrožna, masiv průsmyku, lom), mokřad či prameniště zmizí; masivy, lom a naleziště u břehu
  se tůňkami neřídí (nejsou tok) a stezka přes brod mokřady obchází (návrh Clauda).

Změřeno (60 přijatých průměrných krajin): mokřad má 46 z 60 map (1–2, medián 1), mokrá louka
0,2–0,94 ha (medián 0,45), 1–3 tůňky (medián 1), celá mokrá louka je louka; prameniště má každá
mapa (1–3, medián 2), stružka 45–225 m (medián 60 m); nejblíž 150 m od místa pro vesnici. Na první
pokus 91 → 91 % (100 seedů), pokus průměrné krajiny 42 → 49 ms (šum měření a krok mokřadů), louka
do 600 m medián 60,3 ha beze změny. Typy (30 seedů, na první pokus): soutok 27 → 23 % (jedna mapa
z 30), brod pod vyvýšeninou 93 → 93 %, (zrušená) přirozená pevnost 87 → 87 %, posvátný pramen 100 → 100 %.

### Skalní stěny

**Hotové 30. 11. 2026** (terén 2, překážky 2).

Navazují na skály u potoka (Skály u potoka – nárazový břeh do 8 m, skalní ostroh).

- V zaříznutých úsecích údolí potoka i řeky skalní stěna 45–150 m dlouhá; na čele ostrožen nad
  vodou a v lomu stavebního kamene (i v lomu horského průsmyku) stěna vždy.
- Čísla jsou doladěná (návrh Clauda, původně svah nad vodou aspoň 30 % na aspoň 3 políčka a stěna
  6–15 m): krajina je mírná – svah 30 % na 3 políčka nemá žádná mapa (nejstrmější 45 m úsek u vody
  8–26 %) a pás 60 m u vody stoupá v mediánu o 2,9 m (p99 5,2 m, nejvýš 9 m). Stěna proto vzniká
  v pásu svahu **90 m** širokém (3–90 m od vody, za hlinitým nárazovým břehem) s převýšením aspoň
  **4,5 m** (průměrný sklon ≈ 5 %) a scéna pás zostří: čelo nese **83 %** převýšení, nejvýš
  **15 m** – v hlubokém údolí řeky (soutok, převýšení až 53 m) zbytek převýšení připadne plošině
  nad stěnou a suti pod ní (5 : 12). Stěna je tak 4–15 m vysoká.
- **Čelo ostrožny:** oblouk obrysu kolem čela nejvýš 150 m, pás 60 m pod hranou plochy
  s převýšením aspoň 3 m; dolní konec pásu aspoň 3 m od vody (pás nezasáhne koryto). Stěna podél
  oblouku nepřeskakuje a krátká mělčí vlna svahu (nejvýš 15 m s polovičním převýšením) ji
  nepřeruší. Brod, stezka a bodové prvky typu (včelí stromy, naleziště) oblouk zkrátí, honitba ne
  – je to les a stěna v něm smí být (návrh Clauda). **Lom:** stěna podél celého čela lomu, honitba
  ji také neomezí.
- Odstupy: celý pás aspoň 150 m od místa pro vesnici, 60 m od brodů (čelo ostrožny 30 m), 30 m od
  stezky a prvků typů, mimo mokřady a stružky; pás nepřekročí vodu (koryto, tůňku).
- Herní výšky po políčkách zůstanou svahem jako dnes; **scéna** svah v pásu stěny zostří skoro
  do svislé skály (čelo holé, bez stromů a kamenů), na hranu postaví řadu skalních výchozů (modely
  `rock-ridge`, u stěn nad 7 m i `rock-tower`) a pod čelo suť.
- Čelo a pruh 2,5 m za hranou je skála, pod čelem suť – v lese i na louce; plocha korun lesa nad
  čelem zapadne pod zem jako u paseky (jinak by v lese zakryla čelo). Skála a suť se na skoro
  svislém čele mapují ze strany, ne shora (textura by se roztáhla do svislých pruhů) – návrh
  Clauda 30. 11. 2026.
- **Terasa říční nivy** (`floodplain-terrace`) má k vodě mírný svah – stěnu nedostane na čele ani
  v údolí podél okraje (pás stěny ne v terase ani 30 m od jejího obrysu; návrh Clauda 30. 11. 2026).
- **Paseka lomu** (stavební kámen i lom horského průsmyku, návrh Clauda 30. 11. 2026): bez stromů
  a keřů pruh **12 m** za hranou čela a **20 m** před úpatím čela (suť a plocha lomu), okraj
  paseky se vlní o ± 3 m (za hranou tedy 9–15 m); kameny zůstanou. Lom tak není zarostlý a stěna
  je vidět z obvyklého pohledu.

Změřeno (přijaté krajiny, každá jednou; typy na kostře jako na `/dev/landscape` – brod na výřezu
s řekou a stezkou, průsmyk na výřezu se stezkou, soutok na řece kostry): průměrná krajina (54 map
z 60 seedů) má stěnu v údolí na 41 mapách (0–5 na mapu, medián 1), čelo 4,0–5,9 m (medián 4,4),
délka 45–104 m (medián 56 m); ostrožnu má 6 map a stěnu na čele všech 6 (čelo 4,8–8,1 m,
100–150 m); nejblíž 196 m od místa pro vesnici. Typy (30 seedů): (zrušená) přirozená pevnost – stěna na
čele 24 z 24 ostrožen (čelo 4,3–9,6 m, medián 8,1), brod pod vyvýšeninou 23 z 23 (4,4–7,1 m;
v údolí řeky 4–13 stěn na mapu), soutok 12 z 12 (9,2–15 m, medián 14,9; v údolí 10–19 stěn na
mapu, čelo 3,9–15 m), horský průsmyk 12 z 13 ostrožen (chybí meandr pod masivem průsmyku na
1 z 10 map – masiv ho zvedl skoro do roviny s okolím, plocha je jen 1–2 m nad vodou a ostrožnou
už není) a lom 10 z 10 (čelo 12,6–15 m, 60–262 m), stavební kámen lom 26 z 26 (9,3–14,9 m,
123–268 m). Stěny se hledají až v hotové krajině, takže pokusy ani pásmo srovnatelnosti se
nemění; hledání trvá ≈ 9 ms na mapu průměrné krajiny.

### Sráz je skála

**Hotové 1. 12. 2026** (překážky 2 – do spuštění se mění současná vrstva, žádná nová verze).

Martin 1. 12. 2026 (u zalesněného srázu na soutoku): „pokud je tam takovýhle sráz, měly by tam
být skály … V 0AD nějaké takové pravidlo je ne? Źe když má svah určitý sklon, je to skála“ – a
k neprůchodnosti srázu: „přidej ho taky“. Po kole 2 k lesu nad srázem: „pravidlo pro okraj lesa
by mělo platit i na hrnách té stěny - ale spoň na tom horním“. A k hladké stěně: „V Česku
obvykle takhle hladké skalní stěny nejsou.“

Martin 2. 12. 2026 (k obraně plošiny): „Dá se to přepočítat i pro nižší sklon? Tj. že řekneme, že
tenhle svah ještě není dost prudký, aby to byla skála, ale je dostatečně prudký aby se na něj
nedalo vylézt?“ – a kdo by ho nevylezl: „Pěšina by na takovém svahu neměla jít postavit. Takže
ani vesničané ne“.

- **Dvě meze sklonu pro celou hru** (sklon se měří v mřížce pěšin ≈ 3,75 m – výšky bilineárně
  mezi středy políček, středové rozdíly –, takže strom, pěšina, vůz i vojsko vidí svah na
  stejném místě):
  - **Sráz** – svah prudší než **0,45 m/m** (≈ 24°, 6,75 m na políčko 15 m; ve scéně
    s převýšením ×3 ≈ 53,5°) je holá skála (`STEEP_SLOPE`): body níž – stromy, okraj lesa,
    scéna. Mez je ta, kterou dřív měly pěšiny a pochod války jako neprůchodnou – návrh Clauda ji
    pro skálu ponechat: měření nedalo důvod jinak.
  - **Neprůchodný svah** – už svah prudší než **0,30 m/m** (≈ 17°, 4,5 m na políčko; ve scéně
    ≈ 42°; `CLIMB_SLOPE`, návrh Clauda 2. 12. 2026) ještě není skála a les na něm roste, ale
    nevyleze se na něj: nevede tudy pěšina ani pevná cesta, neprojde vesničan, vojsko na pochodu
    ani výprava vojvody ([paths.md – Cena chůze](paths.md#cena-chůze)). Skála je tím neprůchodná
    taky.
- **Na srázu neroste strom ani keř** (ani mladý strom, souš, padlý strom či pařez) – je to holá
  skála. Kameny, balvany a výchozy zůstanou. Les jako povrch políčka (vegetace) se nemění –
  úrodnost a zvěř (stropy z políček lesa) jsou jako dřív; mění se jen stromy ve vrstvě překážek
  (dřevo ke kácení – kácí se nejbližší stromy mimo sráz).
- **Hrana srázu v lese je okraj lesa** (Martin 1. 12. 2026, výš): pro stromy je sráz „mimo les“
  – hranice lesa vede 4 m před hranou srázu (sklon změřený stejně jako u stromů, hranice hladká).
  Na hraně tak platí [okraj lesa](#zobrazení) jako všude: k hraně řidší lem, keře, souše a padlé
  stromy, za ním 2–3 řady 3D stromů se skladbou okraje (dub, bříza, buk) a teprve za nimi
  impostory vnitřku a plocha korun – žádná useknutá stěna korun nad skálou. Na skalnaté hraně
  rostou borovice podle dosavadního pravidla (jen do 10 m za hranicí lesa). Kameny, balvany,
  výchozy a stromy v loukách stojí dál podle lesních políček – balvany a výchozy zastaví pěšinu
  i vojsko, okraj lesa na srázu tak průchodnost ani pochod nemění.
  Návrh Clauda: **i dolní hrana** (pata srázu) – suť pod stěnou klade vrstva jen u skalních stěn
  a u potoka, u obecného srázu je pod ním les; světlý okraj s 3D stromy tam vypadá jako les pod
  skalní stěnou, impostory hned u paty by tvořily stejnou useknutou stěnu zespodu. Osamělý strmý
  bod uvnitř lesa (vyhlazením hranice srázu zmizí – 0–2 % bodů srázu v lese) okraj nedělá, jen
  na něm nestojí strom. Pole lesa pro pěšiny a válku zůstává jen z políček – pěšina na sráz
  nevede, cesta pro dřevo (`forestWalkM`) se nemění.
- **Scéna:** plocha strmější než mez je celá skála (textura `cliffRock` ze strany jako na čele
  skalní stěny) s krátkým přechodem od 85 % meze (≈ 49°); nad srázem není textura lesa ani louky,
  plocha korun lesa začíná za řadami okraje (jako u každé hranice lesa) a podrost na srázu
  neroste.
- **Neprůchodný** je svah nad 0,30 m/m – skála i zalesněný svah pod ní – pro pěšiny, vozy,
  vesničany, pochod války i výpravy (od 2. 12. 2026; dřív až sráz nad 0,45). Průsek zemské stezky
  krajiny ho pro vojsko dál ruší jen na své ose (jako vodu a skálu).
- **Vzhled skály** (návrh Clauda 1. 12. 2026 – po kole 1 byla skála „velká tmavá, skoro
  černošedá, jednolitá a hladká plocha“; Martin dřív ke skalním stěnám: „Ta rovná skalní stěna
  v českých podmínkách vypadá divně.“): česká skála – žula, rula, pískovec (Loket, Krumlov,
  Hřebeny, Prachov). Světle šedá, i čelo odvrácené od slunce dostane světlo oblohy a odražené
  z údolí (dřív jen třetinu světla roviny – odtud černá). Čelo dělí svislé rozsedliny na
  zaoblené pilíře různé šířky, pilíře se lámou na nepravidelné lomové plochy, přes ně vodorovné
  lavice nestejné tloušťky – každá plocha jinak natočená a jinak světlá, pukliny tmavší jen
  místy, světlý lišejník a mech; žádná pravidelná síť spár (dělala by zeď). Na římsách
  a mírnějších místech uvnitř srázu místy tráva se sutí, stromy a keře dál ne. Hrana srázu není
  vyříznutá: skála podle šumu místy přesahuje pod mez a pod ní je místy suť s trávou. Drobný
  reliéf (bloky, lavice, hrbolky) je jen ve světle (normála ve scéně).
- **Tvar skály** (návrh Clauda 1. 12. 2026 – Martin výš: „V Česku obvykle takhle hladké skalní
  stěny nejsou.“; vzor kaňony Vltavy, Sázavy a Berounky, Český kras, skalní města Prachov
  a Hruboskalsko, žulové bloky Lokte): ve scéně se sráz rozláme na **žebra a věže** běžící dolů
  po svahu, mezi nimi **žleby a rozsedliny** (věže asi na čtvrtině srázu), na mírnějším srázu
  **stupně a římsy** po vrstevnici (na římse tráva se sutí), dole ve žlebech **suťové kužely**.
  Kde tvar terénu nestačí (síť scény má bod po 3,75 m), obrys rozbijí **skály z 0 A.D.** – skalní
  věže na horní hraně (výchozy nad hranou), skalní hřebeny na žebrech a balvany s mechem ve
  žlebech; jsou jen ozdobou scény, ne překážkou ve hře. Tvar je jen vzhled: herní výšky, mez
  srázu, pěšiny i stavby se nemění a u hranice srázu tvar plynule mizí, takže stromy okraje lesa,
  kameny a cesty mimo sráz stojí na stejném terénu jako dřív. Skalní stěny masivu (Skalní meandr,
  soutok) si nechávají vlastní tvar ([Skalní stěny](#skalní-stěny)).

Změřeno (10 seedů na typ, přijaté krajiny; stromy a keře vrstvy překážek na mapu před → po,
plocha nad mezí): průměrná mapa 65 952 → 65 922 (−0,05 %, plocha 0,05 %), horský průsmyk
(výřez stezka) 63 870 → 62 645 (−1,9 %, plocha 2,0 %), Skalní meandr (výřez brod) 66 249 → 59 552
(−10,1 %, plocha 7,0 % – masiv ostrožny má strmé boky), soutok (výřez rovně) 65 203 → 64 983
(−0,3 %, plocha 0,3 %).

Neprůchodný svah 0,30 změřen 2. 12. 2026 (terén pěšin celé mapy; neprůchodné body mapy před →
po, dosah pěšky ze vsi na 20 různých přijatých krajinách typu): průměrná mapa 2,2 → 2,3 % bodů,
dosah 97,7 → 97,6 % mapy; horský průsmyk (stezka) 2,2 → 4,4 %, dosah 97,6 → 94,9 % – plošina
(přes šíji), lom, rudiště i brod dosažitelné na všech; soutok (rovně) 4,2 → 6,6 %, dosah
95,9 → 93,5 %, plošina i brod na všech; niva (brod) 5,1 → 5,2 %, dosah 94,6 → 94,5 %; Skalní
meandr (brod) 5,7 → 8,5 %, dosah 87,7 → 77,3 %. Voda a okraj lesa jsou ze vsi dosažitelné
všude. Na 4 z 20 krajin Skalního meandru ale ležel brod řeky pod čelem ostrožny nebo brod
potoka pod skalním břehem zaříznutého potoka a obě strany k němu vedly jen svahem 0,30–0,45 –
ves ztratila druhý břeh (dosah 95 → 24–72 % mapy, na jedné i střed plošiny); řešení níž
([Nájezd k brodu](#nájezd-k-brodu)). Pochod: přechody okrajem mezi 50
dvojicemi průměrných map (bez vsi) 209 → 188 okrajových buněk, stran s přechodem 11 → 9 z 200
(rozhoduje hustý les).

#### Nájezd k brodu

Rozhodnutí (návrh Clauda 2. 12. 2026 – oprava generátoru, ne nové pravidlo): k **brodu prémiové
krajiny na kostře** (Skalní meandr, soutok, říční niva, vyvýšenina nad brodem, horský průsmyk) se
musí dát dojít pěšky z obou břehů. Kde brod leží pod čelem ostrožny nebo pod skalním břehem
potoka, srovná generátor břeh do **nájezdu** – přirozeného sjezdu k vodě: od brodu k nejbližší
schůdné krajině toho břehu (souvislá schůdná plocha aspoň 1 % mapy), co nejníž u vody (pod
skálou podél řeky), podélně nejvýš 0,18 m/m, políčka vedle nájezdu nejvýš 2 m nad ním nebo pod
ním. Kde k brodu přístup je, terén se nemění; skála a ráz údolí jinde zůstanou (česká údolí, ne
kaňony). **Kontrola typu:** krajina projde, jen když ze vsi vede pěšky (svah pod neprůchodnou
mezí, voda jen brodem) cesta ke každému brodu z obou břehů – tedy i na druhý břeh – a na střed
plošiny ostrožny přes šíji; jinak se zkusí další pokus.

Změřeno 2. 12. 2026 (20 různých přijatých krajin typu, terén pěšin, brod = oba velké břehy
dosažitelné ze vsi): Skalní meandr (brod) brody 45/58 → 58/58, dosah ∅ 77,3 → 91,6 % mapy,
střed plošiny 19 → 20 z 20, pokusů 43 → 43 (bez nájezdu by kontrola odmítla 5 ze 40 pokusů);
dřívější problémové seedy 139 46 → 94 %, 1235 24 → 93 %, 2467 72 → 90 %. Říční niva (brod)
70/71 → 71/71; soutok, průsmyk a průměrná mapa měly brody v pořádku (průměrné mapy se nájezd
netýká).

### Slepá ramena a ostrůvky (mapy s řekou) – hotové 17. 12. 2026

Martin 17. 12. 2026 na „Mám slepá ramena a ostrůvky dodělat ještě před spuštěním?“: „Ano“. Platí
pro průměrné mapy s řekou kostry a pro soutok; říční niva má vlastní velká slepá ramena a ostrov
(premium-landscapes.md) a skalní meandr je zaříznuté údolí bez nivy, kam nepatří. Čísla jsou návrh
Clauda (`SIDE_ARMS`).

- **Slepé rameno** – na mapě s řekou 1, na polovině map 2: srpek bývalého meandru 30–120 m od řeky,
  150–350 m dlouhý, voda 1 políčko široká, kolem rákosí a mokrá louka; s řekou se nespojí (aspoň
  2 políčka louky). Rameno si kolem sebe vyryje rovnou nivu (břeh nejvýš 1,5 m nad hladinou). Voda
  krajiny; lodě na něj nejezdí.
- **Ostrůvky** – 0–2 na řece, kde teče rovně a klidně: vedle řeky vede užší rameno a mezi nimi
  zůstane souš 1–3 políčka široká, celkem 3–14 políček (asi 45–120 m dlouhá), 0,5–1,5 m nad
  hladinou. Užší rameno jde uprostřed přebrodit. Ne blíž než 8 políček od brodu a soutoku.
- **Nic se kvůli nim neposune:** vznikají na hotové mapě, až když stojí řeka, brody, potok i místo
  pro vesnici (aspoň 150 m od něj). Kde se tvar nevejde, mapa ho nemá.
- **Změřeno 17. 12. 2026** (60 map na výřez, tři výřezy): slepé rameno má 96 % map (dvě 43 %),
  ostrůvek 41 %; pokusů o krajinu 1,4–1,5 jako dřív. Soutok před dorovnáním 14 208 → 14 274 kg
  obilí za rok, po dorovnání 17 713 – cíl prémiových map se nemění.

**Pořadí práce** (návrh Clauda): drobné dekorace → rokle a strže → jezírka, mokřady a prameniště →
skalní stěny → slepá ramena a ostrůvky; po každém tvaru měření generátoru (pokusy, pásmo) a snímky
na kontrolu.
