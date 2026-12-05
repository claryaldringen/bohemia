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
  lidí jako přepínač; počet lidí hlídky; slova jen v popiscích (jako 0 A.D.).
- Kronika vsi hlídky: první zaplacené mýto v roce a otočení karavan jako dnes.

## Navazuje

- [Obchod](markets.md) – Mýto a cesty karavan (mýto se přesouvá na hlídky).
- [Pohromy](disasters.md) – Zavřená ves (nahrazuje tlačítko a 30 dní doma).
- [Výpravy](expeditions.md), [výjezd vojvody](lord-control.md), [válka](war.md).
