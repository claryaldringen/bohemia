# Skupiny lidí na mapě – jedna skupina, stejné rozkazy

Stav: **schváleno** – Martin 6. 12. 2026 po bodech 1–12b (tabulka Rozhodnutí Martina); body 13 a 14 platí jako návrh Clauda.

## Proč

Martin 6. 12. 2026 u panelu vojvody na cestě: „Dalším tláčítkem u každého člověka by měl být
útok“ a k otázce, na koho smí útočit „družina“ na rozdíl od vojska: „Absolutně nevidím rozdíl mezi
"družinou", "vojskem" a "tlupou vesničanů, které jsem právě sebral z pole"“.

Dnes jsou to dva oddělené stroje se svými pravidly, tabulkami a workery:

- **Výprava** ([výjezd vojvody](lord-control.md), [výpravy](expeditions.md)) – kdokoli od 12 let,
  výběr ve scéně a rozkazy pravým tlačítkem jako jednotky v 0 A.D. (Jdi, Přes okraj, Domů, Osedlat,
  Sesednout, Stráž, útok na zvíře při lovu); jí doma, bez mrazu, po 3 dnech bez rozkazu jde domů;
  **sama nikdy neútočí** a válku nezačne. Uvnitř žijí hlídka ([hlídky](patrols.md)) a lov.
- **Tažení** ([válka](war.md)) – muži rodu od 16 a vesničané muži 16–44 (dobrovolníci a nucení,
  jen počty), textový panel Vojsko a mapa tažení; velitel a zástupce, hráč živě řídí jen svého
  muže, ostatní jdou podle rozkazu skupiny (držet se velitele, útočit na vše, držet místo); veze
  obilí 1 kg na muže a den, mrzne, dezertuje, bez hráče přebírá zástupce nebo NPC velitel; útočí
  jen na ves nebo cizí hlídku, bere kořist a zajatce, vysláním začne válku.

Společné už je: pohyb po mapě (`movement.ts`, `march*.ts`, cesta jako zkratka, přechod okrajem),
dohled a znalost rodu, síla a boj muž po muži (`strength.ts`, `battle.ts`), odchod a návrat ve vsi
(`PersonAway`).

## Návrh – jedna skupina

**Skupina** = kdokoli, koho hráč vybere ve scéně (nebo v panelu) a pošle ze vsi – s vojvodou,
bez něj, vesničané z pole. Všechny skupiny mají stejné rozkazy a pravidla; „vojsko“ je jen
skupina, které hráč dá Útok. Stavět se bude na dnešní výpravě (ovládání ve scéně), tažení se do
ní převede.

Rozkazy (každý člověk i celý výběr): **Jdi** (i přes okraj), **Domů**, **Stráž** (rozcestník –
na cestě závora a mýto, jinde držet místo), **Útok** (klik na cíl), **Osedlat / Sesednout**.

## Rozhodnutí Martina

| Bod | Rozhodnutí                                                                                                                                                                                                                                                                     | Kdo a kdy                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Tažení jako samostatná věc zaniká – útok na ves je rozkaz Útok pro skupinu vedenou ve scéně; panel Vojsko a mapa tažení zmizí (mění rozhodnutí z 2. 11. 2026)                                                                                                                  | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                    |
| 2   | Pravým tlačítkem na cíl skupina zaútočí na divoké zvíře (lov) nebo na lidi rodu, se kterým je ve válce; tlačítkem Útok v panelu na cokoli živého                                                                                                                               | Martin 6. 12. 2026: „Kliknutím druhého tlačítka kurzoru může skupina zaútočit na divoké zvíře (lov) nebo na lidi, s nimiž je rod ve válce. Pomocí tlačítka na panelu bude moci zaútočit na cokoli živého“                                                                                    |
| 3   | Do skupiny smí kdokoli od 12 let jako na výpravu; síla v boji podle člověka jako u obránců (muž rodu s lukem 1, vesničan 16–44 · 0,4, ostatní · 0,1); nábor dobrovolníků a nucených z tažení odpadá – hráč bere, koho vybere                                                   | Martin 6. 12. 2026: „ano“                                                                                                                                                                                                                                                                    |
| 4   | Lidé si s sebou berou jídlo na 30 dní cesty, pak přijde dezerce z hladu; vozy s jídlem dobu na cestě prodlouží; jídlo jde získat i rabováním okolních vsí                                                                                                                      | Martin 6. 12. 2026: „Ať sebou lidé mají jídlo na 30 dní cesty. Pak až příjdou dezerce z hladu. Skupina sebou také může mít vozy s jídlem čímže se doba strávená na cestě dá prodloužit. Jídlo jde samozřejmě získat také rabováním v okolních vesnicích“ (návrh „jí doma“ zamítnut: „Ne...“) |
| 5   | Zima lidem ve skupině venku neškodí (mráz vojska odpadá), sníh skupinu zpomalí jako dnes výpravu                                                                                                                                                                               | Martin 6. 12. 2026: „ano, ať neškodí, ale sníha ať zpomalí“                                                                                                                                                                                                                                  |
| 6   | Po dojití stojí, bez rozkazu jde po 3 dnech domů; útočící skupina bojuje, dokud má s kým, pak 3 dny a domů, při těžkých ztrátách ustoupí domů hned (bod zlomu); zástupce a rozpad odpadnou; kdo má zůstat na místě, dostane Stráž                                              | Martin 6. 12. 2026: „Ano... pokud budu chtít ponechat skupinu na místě, dám jí prostě hlídání“                                                                                                                                                                                               |
| 7   | Hráč řídí každého člověka jako jednotku v 0 A.D.; padne-li vojvoda, řídí dál ty, kdo zbyli                                                                                                                                                                                     | Martin 6. 12. 2026: „Ok“                                                                                                                                                                                                                                                                     |
| 8   | Válka začne až prvním útokem na lidi nebo hlídku cizího rodu (přepadení), ne vysláním; skupina smí i na mapu rodu, se kterým je válka                                                                                                                                          | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                    |
| 9   | Ves reaguje (posel, útěk, obrana podle postoje) na cizí skupinu, která na ni zaútočí, a za války na každou skupinu nepřítele v dohledu; návštěva v míru se neohlašuje                                                                                                          | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                    |
| 10  | Kořist jako dnes tažení (jídlo, dobytek, lidé – Pobít / Odvést / Nechat, šlechtici na výkupné); jídlo na 30 dní podle spotřeby vsi (dospělý ≈ 0,5 kg obilí denně ≈ 15 kg); nosnost 25 kg na člověka pro jídlo i kořist, vozy navíc; dobytek jde po svých a nosnost nepotřebuje | Martin 6. 12. 2026: „Ano. Proto se taky často odháněl jako kořist dobytek - jde po svých a nepotřebuje nosnost“                                                                                                                                                                              |
| 11  | Skuteční koně jako ve výpravě (jezdí vojvoda a synové s vycvičeným koněm, Osedlat / Sesednout); jezdec v boji síla × 1,5                                                                                                                                                       | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                    |
| 12  | Vazal buď **pošle muže** – přijdou do pánovy vsi a vede je pán jako své lidi, nebo je **vede sám** – je to jeho skupina a řídí ji on.                                                                                                                                          | Martin 6. 12. 2026: „Tam záleží, jestl ivazal jen pošle muže a nebo je sám vede“                                                                                                                                                                                                             |
| 12a | Svolání zůstává ([vazalství](vassalage.md) – Svolání): pán svolá vazala a ten pošle muže, nebo je vede sám; shromaždiště jako zvláštní místo plánu tažení odpadá – skupiny se sejdou, kam je hráč pošle rozkazem Jdi                                                           | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                    |
| 12b | Ves smí poslat víc skupin naráz; jedna skupina smí mít lidi z víc vsí rodu – sejdou se, kam je hráč pošle                                                                                                                                                                      | Martin 6. 12. 2026: „Ano“                                                                                                                                                                                                                                                                    |

## Body k rozhodnutí

| #   | Bod                    | Návrh Clauda                                                                                                                                                                                    | Dnes v rozporu                                                              |
| --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | Tažení jako stroj      | Zaniká – útok na ves je rozkaz Útok skupině vedené ve scéně; panel Vojsko a mapa tažení zmizí (odhad síly v panelu výběru)                                                                      | Martin 2. 11.: panel Vojsko textový, bez mapy                               |
| 2   | Na co Útok             | Na člověka nebo skupinu v dohledu, hlídku, vojsko NPC, stavbu a lidi cizí vsi, zvíře                                                                                                            | Družina dnes neútočí (návrh Clauda lc:51, :196)                             |
| 3   | Kdo smí                | Kdokoli od 12 let jako výprava; síla v boji podle člověka jako u obránců (muž rodu s lukem, vesničan 16–44 · 0,4, ostatní · 0,1); nábor dobrovolníků a nucených odpadá – hráč bere, koho vybere | Vojsko jen muži 16+ / 16–44, dobrovolníci a nucení (Martin 18. 10., 2. 11.) |
| 4   | Jídlo                  | Jí doma jako výprava; zásoby, obrat a dezerce z hladu odpadnou                                                                                                                                  | Martin 13. 11. zásoby výjezdu „píčovina“ × 2. 11. „Ano“ zásobám tažení      |
| 5   | Mráz a píce            | Bez mrazu a píce jako výprava                                                                                                                                                                   | Vojsko mrzne (war.md – Zima)                                                |
| 6   | Bez rozkazu, bez hráče | Po dojetí stojí, po 3 dnech bez rozkazu domů; v boji bojuje do bodu zlomu (30 % útok, 45 % obrana), pak domů; zástupce a rozpad odpadnou                                                        | Tažení bez hráče přes den – zástupce, jinak rozpad (Martin 2. 11.)          |
| 7   | Velení                 | Každý člověk jako jednotka v 0 A.D.; padne-li vojvoda, hráč řídí dál, kdo zbyl                                                                                                                  | Výprava bez vojvody jde sama domů; tažení – hráč živě jen svého muže        |
| 8   | Válka                  | Začne prvním útokem na lidi, stavby nebo hlídku cizího rodu (přepadení); skupina smí i na mapu rodu ve válce                                                                                    | Kód ji začíná už vysláním tažení; výprava na mapu ve válce nesmí            |
| 9   | Varování vsí           | Ves reaguje (posel, evakuace, obrana) na cizí skupinu, která na ni zaútočí, a ve válce na každou skupinu nepřítele v dohledu; návštěva v míru se neohlašuje (Martin)                            | Dnes reaguje jen na tažení                                                  |
| 10  | Kořist a zajetí        | Při útoku na ves jako dnes tažení (jídlo, dobytek, lidé – Pobít / Odvést / Nechat, šlechtici na výkupné), nosnost 25 kg na člověka                                                              | Výprava nenese nic                                                          |
| 11  | Koně                   | Fyzičtí koně jako výprava (jezdí vojvoda a synové); jezdec v boji síla × 1,5                                                                                                                    | Vojsko má koně jen jako příznak                                             |
| 12  | Víc vsí a vazalové     | Skupina je z jedné vsi; hráč smí vést víc skupin z víc vsí naráz; svolaní vazalové pošlou své skupiny a vede je hráč                                                                            | Tažení skládá víc vsí a vazaly přes shromaždiště                            |
| 13  | NPC                    | NPC velitel dává rozkazy téže skupině (útoky NPC dál fungují)                                                                                                                                   | NPC velitel je uvnitř tažení                                                |
| 14  | Rozsah                 | Cesty bez chůze (karavany, trh, zásilky, robota, stěhování, zajatec) zůstávají výpočtem dnů (Martin 5. 12.); evakuace a posel zůstávají volbou v panelu obránce                                 | –                                                                           |

## Postup (návrh Clauda)

Velká přestavba (dva stroje stavu, tabulky, workery, rozhraní – odhadem plán o 15–20 úlohách).
Napřed rychlý krok, který dá testerům Útok hned: **Útok pro dnešní výpravu** (body 2, 6–8, boj
z tažení) – tažení zatím zůstane vedle; potom převést tažení na skupinu (body 1, 3–5, 9–13)
a panel Vojsko zrušit.

## Navazuje

[Výjezd vojvody](lord-control.md), [výpravy](expeditions.md), [válka](war.md),
[hlídky](patrols.md), [lov](hunting.md), [cesty mezi vsemi](travel.md).
