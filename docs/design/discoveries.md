# Novinky se šíří po mapách

Stav: **schváleno směrem** (Martin 4. 12. 2026), podrobnosti jsou návrh Clauda. Martinova slova
citovaná s datem, ostatní návrh Clauda.

> **Od 8. 12. 2026 se novinky nešíří po mapách – přinášejí je lidé** (Martin 8. 12. 2026: „Ano“ –
> [zprávy se šíří s lidmi](news.md)). Do světa je vozí karavany kupců z ciziny; rok z pravidla 1 je
> rok, kdy novinku zná cizina. Neplatné části (vznik u středu světa, šíření o prstenec map, převod
> podle map) jsou v [historii](history/discoveries-history.md).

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
| kamenný dvorec                     | 950            | [dvorec](manor.md) – Druhy dvorce                                                  |
| rychta (jméno a vzhled dvorce)     | 1200           | [dvorec](manor.md) – Druhy dvorce                                                  |
| chomout (koně do těžkého pluhu)    | 1250           | [pole](fields.md) – Trojpolní soustava, Koně v pluhu (navrženo)                    |

## Pravidla

1. **Vznik:** každá novinka vznikne na jednom políčku světa v jednom roce – obojí pevně ze seedu
   světa a jména novinky (návrh Clauda). Rok jako objev křesťanství: rok po roku los s roční šancí
   `p(t) = a × (e^(k × t) − 1)` (stejná křivka – `a = 0,0000518`, `k = 0,0185`), posunutý tak, aby
   prostřední rok vzniku byl rok z tabulky: křivka křesťanství má prostřední rok 299 let od
   začátku, takže **rok vzniku = rok z tabulky − 299 + t**. Rozptyl: čtvrtina světů ji má o 46 let
   a víc dřív, čtvrtina o 37 let a víc později; 5 % o 131 let dřív, 5 % o 78 let později; nejdřív
   298 let před rokem z tabulky, nejpozději 235 let po něm.
2. **Kde novinka vznikne:** v cizině – rok vzniku z pravidla 1 je rok, kdy ji zná cizina; do světa
   ji přivezou karavany kupců z ciziny (od 8. 12. 2026 – [news.md](news.md), Objevy z ciziny).
3. **Šíření:** s lidmi, kteří jdou ze vsi do vsi – rychlost dává provoz (od 8. 12. 2026 – news.md,
   Pravidla). Dřívější šíření o prstenec map za rok v [historii](history/discoveries-history.md).
4. **Kdo ji zná:** ves, ke které ji někdo donese, od dne příchodu (od 8. 12. 2026 – news.md).
5. **Odříznutý nováček** (mimo mapu světa – [nováčci](newcomers.md)) zná novinku od roku vzniku
   (Martin – bez výrazného zpoždění). **Jednou známou novinku ves neztratí** (návrh Clauda) – ani
   po umístění do světa daleko od místa vzniku.
   Od 8. 12. 2026: první ves nového rodu (odříznutého i s pozvánkou) zná, co v roce založení zná
   cizina (Martin 8. 12. 2026: „Ano, souhlasím“ – [news.md](news.md), Objevy z ciziny, bod 8).
6. **Návaznost** (Martin 4. 12. 2026: „ano“ – na návrh „pokročilejší novinka nevznikne dřív než ta,
   na kterou navazuje“): srub a dvorec navazují na vypletený dům, komorová hradba na roštovou,
   kamenný most na dřevěný. Další zjevné páry v tabulce nejsou (vinice, mincovna, trojpolí,
   chomout a hlubinné zlato na ničem nestojí – chomout bez trojpolí jen nic nemění, návrh Clauda).
   Platila na **každé mapě** (od 8. 12. 2026 v cizině – kdo nese pokročilou novinku, nese i předchozí, news.md – Pravidla 3): rok, kdy mapa pozná pokročilou novinku,
   je nejméně rok, kdy tatáž mapa pozná předchozí – `rok mapy = max(vlastní, rok mapy předchozí
novinky)` (návrh Clauda; místa vzniku jsou různá, takže jen rok vzniku by to nezaručil).
7. **Nová ves** (syn, správce, stěhování) zná, co znala stará ves (Martin 4. 12. 2026: „Ano“ –
   osadníci si znalost odnesou). Od 8. 12. 2026 nová mapa sama nic nepřidá ([news.md](news.md) –
   Objevy z ciziny, bod 4; dřívější „dřívější z obou roků“ v [historii](history/discoveries-history.md)).

## Rozhraní

- Stavba (druh obydlí, druh dílny, druh hradby, most, vinice, mincovna), kterou ves ještě nezná,
  **v nabídce staveb vůbec není** – ani zašedlé tlačítko, ani druh v rozcestníku, ani zkratka
  (Martin 5. 12. 2026: „Prosím tě, pokud ještě nějaká stavba není známá, vůbec jí nedávej do
  nabídky“). Rozcestník s jediným známým druhem staví rovnou ten druh. Server neznámou stavbu dál
  odmítne s důvodem „Zatím neznámé“ (u hradby „Roštová hradba – zatím neznámá.“). Zašednutí z jiných
  důvodů (suroviny, huť, lom) zůstává. Dřív bylo tlačítko zašedlé s důvodem u kurzoru (návrh Clauda).
- **Kronika vsi:** v den, kdy ves novinku pozná (od 8. 12. 2026 – dřív 1. 1. roku poznání), zápis
  „Ves poznala …“ (návrh Clauda; kdo ji přinesl – news.md, Co hráč vidí) – jen
  ves, která roky novinek zná (ne testovací ani kalibrační ves).

## Kalibrace krajiny

Od 8. 12. 2026 je rok mapy sídla jen odhad pro cenu krajiny – novinky přinášejí lidé ([news.md](news.md)
– Objevy z ciziny, bod 7); krajiny se tím nemění.

- Hodnota hlubinného zlata a lomu (kámen až s roštovou hradbou) v kalibraci prémiové krajiny se
  počítá od roku, kdy novinku pozná **mapa sídla** – generátor dostane roky s výřezem kostry sídla
  (návrh Clauda; [prémiové krajiny](premium-landscapes.md) – Kalibrace). Krajina bez místa ve
  světě (odříznutý nováček, vývojová stránka, sídla uložená dřív) počítá s prostředními roky.

## Převod uložených vsí

Od 8. 12. 2026 platí [news.md](news.md) – Objevy z ciziny, bod 6: co ves už zná, si nechá; novinky,
které by jí teprve přišly po mapách, přinesou lidé. Ves bez zpráv (testy, kalibrace) zná novinky od
prostředního roku – zlaté otisky vsí se nemění. Dřívější text v [historii](history/discoveries-history.md).

## Otevřené otázky

Žádné. Rozhodnuto 4. 12. 2026:

1. Má novinka čekat na jinou? Martin: „ano“ (pravidlo 6).
2. Mají osadníci nést znalost ze staré vsi? Martin: „Ano“ (pravidlo 7).
3. Patří do novinek i další věci – kostel, kamenné zdivo, vozy, kování, monoxyly? Na návrh „nic
   nepřidávat – vozy, kování, monoxyly byly dávno před 500; kostel a zdivo jsou vázané na křest,
   který přichází postupně“ Martin: „ano“.

## Rozhodnutí

| Rozhodnutí                                                                               | Kdo                  |
| ---------------------------------------------------------------------------------------- | -------------------- |
| Novinky jako objev křesťanství (roční los, exponenciální šance)                          | Martin, 4. 12. 2026  |
| ~~Šíření po mapách: rok na každý prstenec okolních map~~ (od 8. 12. 2026 news.md)        | Martin, 4. 12. 2026  |
| Nováček bez výrazného zpoždění – odříznutý zná novinku od vzniku                         | Martin, 4. 12. 2026  |
| Trojpolí od roku 1150 (dřív 1100)                                                        | Martin, 4. 12. 2026  |
| Hlubinné zlato od roku 1100                                                              | Martin, 4. 12. 2026  |
| Chomout ≈ 1250 – koně do těžkého pluhu                                                   | Martin, 4. 12. 2026  |
| Dřevěný most 800, kamenný 1130                                                           | Martin, 4. 12. 2026  |
| ~~Políčko vzniku do 6 políček od středu světa~~, rok z tabulky − 299 + t                 | návrh Clauda         |
| Důvod „Zatím neznámé“, zápis do kroniky                                                  | návrh Clauda         |
| Návaznost: srub po vypleteném domě, komorová hradba po roštové, kamenný most po dřevěném | Martin, 4. 12. 2026  |
| Nová ves zná, co stará ves (~~dřívější z obou roků – nová mapa~~ od 8. 12. 2026)         | Martin, 4. 12. 2026  |
| Další novinky nepřidávat (kostel, zdivo, vozy, kování, monoxyly)                         | Martin, 4. 12. 2026  |
| Rok mapy = max(vlastní, rok mapy předchozí novinky)                                      | návrh Clauda         |
| ~~Stará ves si ponechá novinky, jejichž pevný rok prožila~~ (od 8. 12. 2026 news.md)     | návrh Clauda         |
| Novinky přinášejí lidé a karavany z ciziny ([news.md](news.md))                          | Martin, 8. 12. 2026  |
| Kamenný dvorec 950, rychta 1200 ([manor.md](manor.md))                                   | Martin, 12. 12. 2026 |
