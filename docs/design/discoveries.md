# Novinky se šíří po mapách

Stav: **schváleno směrem** (Martin 4. 12. 2026), podrobnosti jsou návrh Clauda. Martinova slova
citovaná s datem, ostatní návrh Clauda.

## Zadání

- Martin 4. 12. 2026 na seznam věcí s pevným rokem: „Spíš bych tu mechaniku chtěl udělat podobně
  jako u křesťanství. Víš co tím myslím?“ – jako [objev křesťanství](christianity.md) (roční los,
  exponenciálně rostoucí šance, objevené nezmizí).
- Martin 4. 12. 2026: „Myslím to takhle, ale chci mít ty objevy zatím jednotně pro celý herní
  svět – budeme předpokládat, že novinky se šíří rychle. Případně jak složité by bylo udělat, že
  když se nějaká věc objeví v jedné vsi, tak se během jednoho roku rozšíří na okolní mapy, z těch
  zase na okolní mapy a tak dále?“
- Martin 4. 12. 2026: „Udělej šíření po mapách. Nováček podle mě nebude mimo svět tak dlouho, aby
  nějaká novinka měla výrazné zpoždění“.
- Martin 4. 12. 2026: „Hlubinné zlato dej od roku 1100“.
- Martin 4. 12. 2026: „Trojpolní systém dej k roku 1150“.
- Martin 4. 12. 2026: „K roku 1250 ať je objev chomoutu a tím pádem možnost zapřáhnout koně - ti
  budou stačit dva na těžký pluh“.

## Novinky

Rok v tabulce je **prostřední rok vzniku** – v polovině světů vznikne novinka dřív, v polovině
později. Dřív to byl pevný rok, od kterého věc šla všude.

| Novinka                            | Prostřední rok | Kde v návrzích                                                                     |
| ---------------------------------- | -------------- | ---------------------------------------------------------------------------------- |
| vypletený dům a vypletené dílny    | 750            | [nadzemní dům](log-house.md), [dílny](workshops.md)                                |
| roštová hradba                     | 790            | [opevnění](fortifications.md)                                                      |
| roubený dům (srub), dílny a dvorec | 800            | [nadzemní dům](log-house.md), [dílny](workshops.md)                                |
| dřevěný most                       | 800            | [mosty](bridges.md) – mechanika mostu zatím není                                   |
| komorová hradba                    | 830            | [opevnění](fortifications.md)                                                      |
| vinice                             | 850            | [víno](wine.md)                                                                    |
| mincovna                           | 950            | [zlato](gold.md)                                                                   |
| trojpolí (jen pokřtěný rod)        | 1150           | [pole](fields.md) – Trojpolní soustava (navržena), [křesťanství](christianity.md)  |
| hlubinné zlato                     | 1100           | [prémiové krajiny](premium-landscapes.md) – těžba zatím není, rok jen do kalibrace |
| kamenný most                       | 1130           | [mosty](bridges.md) – mechanika mostu zatím není                                   |
| chomout (koně do těžkého pluhu)    | 1250           | [pole](fields.md) – Trojpolní soustava, Koně v pluhu (navrženo)                    |

## Pravidla

1. **Vznik:** každá novinka vznikne na jednom políčku světa v jednom roce – obojí pevně ze seedu
   světa a jména novinky (návrh Clauda). Rok jako objev křesťanství: rok po roku los s roční šancí
   `p(t) = a × (e^(k × t) − 1)` (stejná křivka – `a = 0,0000518`, `k = 0,0185`), posunutý tak, aby
   prostřední rok vzniku byl rok z tabulky: křivka křesťanství má prostřední rok 299 let od
   začátku, takže **rok vzniku = rok z tabulky − 299 + t**. Rozptyl: čtvrtina světů ji má o 46 let
   a víc dřív, čtvrtina o 37 let a víc později; 5 % o 131 let dřív, 5 % o 78 let později; nejdřív
   298 let před rokem z tabulky, nejpozději 235 let po něm.
2. **Kde novinka vznikne:** na políčku nejvýš **6 políček** (8 směrů) od sídla prvního hráče –
   středu světa, odkud se svět zaplňuje (návrh Clauda). Je to nejstarší a nejhustěji osídlená část
   světa: první hráči tam sedí od spuštění a novinky vznikají nejdřív kolem roku 450 + 300 let, kdy
   je okolí dávno osídlené. Pevný poloměr nezávisí na tom, kolik hráčů přijde. Každá novinka má
   vlastní políčko, takže různé novinky přicházejí z různých stran.
3. **Šíření:** mapa ve vzdálenosti _d_ políček (sousedé i úhlopříčně – „okolní mapy“) novinku zná od
   roku vzniku + _d_ (Martin – „během jednoho roku … na okolní mapy“). Čistá funkce, žádná simulace
   ani stav světa – rok poznání každé mapy jde spočítat kdykoli. Příklad: vinice vznikne v roce 850
   na políčku (2, −1); ves o 10 map dál (např. na políčku (12, 5)) ji pozná 1. 1. 860.
4. **Kdo ji zná:** všechny vsi na mapě od 1. 1. toho roku – hráči i NPC.
5. **Odříznutý nováček** (mimo mapu světa – [nováčci](newcomers.md)) zná novinku od roku vzniku
   (Martin – bez výrazného zpoždění). **Jednou známou novinku ves neztratí** (návrh Clauda) – ani
   po umístění do světa daleko od místa vzniku.
6. **Návaznost** (Martin 4. 12. 2026: „ano“ – na návrh „pokročilejší novinka nevznikne dřív než ta,
   na kterou navazuje“): srub a dvorec navazují na vypletený dům, komorová hradba na roštovou,
   kamenný most na dřevěný. Další zjevné páry v tabulce nejsou (vinice, mincovna, trojpolí,
   chomout a hlubinné zlato na ničem nestojí – chomout bez trojpolí jen nic nemění, návrh Clauda).
   Platí na **každé mapě**: rok, kdy mapa pozná pokročilou novinku,
   je nejméně rok, kdy tatáž mapa pozná předchozí – `rok mapy = max(vlastní, rok mapy předchozí
novinky)` (návrh Clauda; místa vzniku jsou různá, takže jen rok vzniku by to nezaručil).
7. **Nová ves** (syn, správce, stěhování) zná u každé novinky **dřívější z obou roků** – co znala
   stará ves a co zná nová mapa (Martin 4. 12. 2026: „Ano“ – na návrh „osadníci si znalost odnesou –
   nová ves zná vše, co znala stará, plus co zná nová mapa“). Osadníci nesou roky staré vsi
   (`Settlers.discoveries`).

## Rozhraní

- Stavba (druh obydlí, druh dílny, druh hradby, most, vinice, mincovna), kterou ves ještě nezná,
  **v nabídce staveb vůbec není** – ani zašedlé tlačítko, ani druh v rozcestníku, ani zkratka
  (Martin 5. 12. 2026: „Prosím tě, pokud ještě nějaká stavba není známá, vůbec jí nedávej do
  nabídky“). Rozcestník s jediným známým druhem staví rovnou ten druh. Server neznámou stavbu dál
  odmítne s důvodem „Zatím neznámé“ (u hradby „Roštová hradba – zatím neznámá.“). Zašednutí z jiných
  důvodů (suroviny, huť, lom) zůstává. Dřív bylo tlačítko zašedlé s důvodem u kurzoru (návrh Clauda).
- **Kronika vsi:** 1. 1. roku, kdy ves novinku pozná, zápis „Ves poznala …“ (návrh Clauda) – jen
  ves, která roky novinek zná (ne testovací ani kalibrační ves).

## Kalibrace krajiny

- Hodnota hlubinného zlata a lomu (kámen až s roštovou hradbou) v kalibraci prémiové krajiny se
  počítá od roku, kdy novinku pozná **mapa sídla** – generátor dostane roky s výřezem kostry sídla
  (návrh Clauda; [prémiové krajiny](premium-landscapes.md) – Kalibrace). Krajina bez místa ve
  světě (odříznutý nováček, vývojová stránka, sídla uložená dřív) počítá s prostředními roky.

## Převod uložených vsí

- Ves uložená před novinkami dostane roky své mapy při prvním načtení. Novinku, jejíž pevný rok už
  prožila (dřív ji uměla), si ponechá od toho pevného roku, je-li dřívější (návrh Clauda) – nic, co
  hráč už stavěl, mu nezmizí.
- Ves bez roků novinek (testy, kalibrace, ves ještě nenačtená) zná novinky od prostředního roku –
  zlaté otisky vsí se nemění.

## Otevřené otázky

Žádné. Rozhodnuto 4. 12. 2026:

1. Má novinka čekat na jinou? Martin: „ano“ (pravidlo 6).
2. Mají osadníci nést znalost ze staré vsi? Martin: „Ano“ (pravidlo 7).
3. Patří do novinek i další věci – kostel, kamenné zdivo, vozy, kování, monoxyly? Na návrh „nic
   nepřidávat – vozy, kování, monoxyly byly dávno před 500; kostel a zdivo jsou vázané na křest,
   který přichází postupně“ Martin: „ano“.

## Rozhodnutí

| Rozhodnutí                                                                               | Kdo                 |
| ---------------------------------------------------------------------------------------- | ------------------- |
| Novinky jako objev křesťanství (roční los, exponenciální šance)                          | Martin, 4. 12. 2026 |
| Šíření po mapách: rok na každý prstenec okolních map                                     | Martin, 4. 12. 2026 |
| Nováček bez výrazného zpoždění – odříznutý zná novinku od vzniku                         | Martin, 4. 12. 2026 |
| Trojpolí od roku 1150 (dřív 1100)                                                        | Martin, 4. 12. 2026 |
| Hlubinné zlato od roku 1100                                                              | Martin, 4. 12. 2026 |
| Chomout ≈ 1250 – koně do těžkého pluhu                                                   | Martin, 4. 12. 2026 |
| Dřevěný most 800, kamenný 1130                                                           | Martin, 4. 12. 2026 |
| Políčko vzniku do 6 políček od středu světa, rok z tabulky − 299 + t                     | návrh Clauda        |
| Důvod „Zatím neznámé“, zápis do kroniky                                                  | návrh Clauda        |
| Návaznost: srub po vypleteném domě, komorová hradba po roštové, kamenný most po dřevěném | Martin, 4. 12. 2026 |
| Nová ves zná dřívější z obou roků (stará ves, nová mapa)                                 | Martin, 4. 12. 2026 |
| Další novinky nepřidávat (kostel, zdivo, vozy, kování, monoxyly)                         | Martin, 4. 12. 2026 |
| Rok mapy = max(vlastní, rok mapy předchozí novinky)                                      | návrh Clauda        |
| Stará ves si ponechá novinky, jejichž pevný rok prožila                                  | návrh Clauda        |
