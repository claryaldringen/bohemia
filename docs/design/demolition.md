# Bourání a opuštění staveb

Stav: **schváleno 8. 11. 2026** (Martin: „Schváleno.“). Zadání je Martinovo, podrobnosti jsou
návrh Clauda.

Martin, 8. 11. 2026: „**Hráč/správce může nechat stavbu opustit nebo zbourat. U obytných domů tím
teď nahradíme to stěhování. Obytný dům půjde zbourat jen, když je ve zbývajících domech ve vsi
dost místa na dočasné ubytování obyvatel zbouraného domu. Typicky to tedy bude tak, že pokud
hráč bude chtít přesunout nějaké stavení, tak postaví nový dům a starý dá zbourat nebo opustit.
Hradba bude fungovat podobně jako cesta – bude rozdělena na jednotlivé úseky mezi bránami. Hráč
pak bude moci každý z těch úseků zbořit nebo vylepšit.**“

## Proč

Hotová stavba dnes zmizí jen sama: opuštěná chátrá, až spadne ([opuštěné stavby](abandonment.md)),
a dožilé obydlí obyvatelé přestaví na místě ([populace](population.md) – Chátrání a přestavba).
Hráč nemůže uvolnit místo ani přesunout stavení jinam – obydlí šlo jen „přestěhovat“ zvláštní
akcí ([stěhování](migration.md) – Přestěhování domácnosti). Opevnění je jeden celek, který jde
vylepšit jen celé.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** hráč i správce smí kteroukoli dokončenou stavbu **opustit** nebo **zbourat** (Martin).
- **Cíl:** přesun stavení = postavit novou stavbu a starou zbourat nebo opustit; zvláštní akce
  **Přestěhovat zaniká** (Martin).
- **Cíl:** opevnění se dělí na **úseky mezi branami** jako cesta na kusy mezi křižovatkami
  a každý úsek jde **zbořit** nebo **vylepšit** (Martin).
- **Ne-cíl:** rozestavěné stavby (ty jdou zrušit jako dnes), díly pole (vlastní akce Opustit díl –
  [pole](fields.md)), pěšiny a cesty (vznikají a zarůstají samy – [cesty](roads.md)).
- **Anti-cíl:** lidé bez střechy kvůli bourání (Martin – obydlí jen s místem pro obyvatele).
- **Anti-cíl:** bourání jako levný zdroj dřeva – vrátí méně, než stavba stála.

## Rozebrat a Zapálit (Martin 12. 12. 2026)

Martin 12. 12. 2026: „**Místo zbourat budou u každé stavby dvě tlačítka – rozebrat a zapálit.
Rozebrat bude dělat to co dnešní zbourat – vrátí část materiálu. Zapálit se bude chovat různě –
u budov které zapálit jdou budovu zapálí (ale může z toho vzniknout požár celé vsi), u budov které
zapálit nejdou (např. mosty, hradby atd.) zničí stavbu nejrychlejším způsobem a materiál se
nevrací**“ a „**Rozebrat u obilné jámy nemá smysl – co se z ní asi tak vezme za materiál?**“ –
na návrh „Rozebrat jen tam, kde se něco vrátí“: „**Ano**“. Zbourat v dalších oddílech = Rozebrat.

- **Rozebrat** – dnešní Zbourat beze změny (práce vsi, klády zpět podle stavu stavby, rozebírání
  jde zrušit); jen tam, kde se materiál vrací: obydlí a dílny, ohrada, modla, svatyně, opevnění
  (úseky a brány).
- **Zapálit stavbu, která hoří** – co hoří, je stejné jako při útoku nepřítele ([skupiny](groups.md),
  řádky 31–35; zapalování dřevěných staveb), žádný nový seznam (návrh Clauda): obydlí a dílny,
  ohrada, střecha kostela. Jeden vesničan ji zapálí hned; je to tentýž požár jako náhodný
  ([pohromy](disasters.md) – Požár: hašení, přeskok na stavby do 6 a 12 m, co shoří ze zásob).
  Materiál se nevrací.
- **Zapálit stavbu, která nehoří** – vesničané ji zničí nejrychlejším způsobem, nic se nevrací:
  dřevěný most přesekají, úsek palisády či hradby a bránu strhnou (konec jako Rozebrat, níž – Opevnění), modlu a svatyni
  podetnou (jako útok); obilnou jámu zasypou, humno rozkopou, molo rozbijí, sad a vinici vykácejí,
  hřbitov zaorají – u nich práce jako dnešní Zbourat, nic rychlejšího hra nezná (návrh Clauda).
  Co se stane, řekne popisek tlačítka.
- **Jen Zapálit** (nic se nevrací, Rozebrat nemá smysl): obilná jáma, humno, molo, sad, vinice,
  hřbitov (hřbitov jako dnes až po křtu).
- **Bez Rozebrat i Zapálit** (návrh Clauda): vlastní dvorec (sídlo vojvody) a kamenný most
  (zničit nejde – [skupiny](groups.md), řádek 57).
- **Opustit** – u obydlí a dílen zrušené (Martin 12. 12. 2026 – Obydlí níž; dílna je dům
  řemeslníka – návrh Clauda), u ostatních staveb beze změny.
- **Správce** dál jen rozebírá (přestavba, místo pro stavbu); sám nic nezapálí (návrh Clauda).
- Podrobnosti implementace ([plán](../superpowers/plans/2026-12-12-dismantle-burn.md), návrh
  Clauda): zapálené obydlí hoří **následující den** jako dům zapálený nepřítelem (akce jde nad vsí
  dopočtenou do dneška); ohrada shoří hned a oheň z ní přeskočí na domy; Zapálit nemá podmínku
  místa pro obyvatele – je to požár jako náhodný (obyvatelé k příbuzným). Nejrychlejší způsob
  u nehořlavých: most přeseknout za práci útoku (50 člověkohodin), modlu a svatyni podetnout
  (2 člověkohodiny), ostatní prací jako Rozebrat; most tím ztrácí dnešní Strhnout (bez klád –
  nic se nevrací). Kronika: „Vesničané zapálili …“, ne „Nepřítel“.

## Opustit a zbourat

|        | **Opustit**                                                                    | **Zbourat**                                                                                  |
| ------ | ------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| Cena   | nic                                                                            | práce vsi – **čtvrtina** práce stavby                                                        |
| Kdy    | hned                                                                           | jako stavba – dostává společnou práci vsi                                                    |
| Stavba | stojí, nikdo ji nepoužívá, chátrá a spadne ([opuštěné stavby](abandonment.md)) | po dokončení zmizí, místo je hned volné                                                      |
| Klády  | žádné                                                                          | **polovina** klád stavby × stav stavby, na hromadu u cesty nejblíž stavbě ([les](forest.md)) |
| Zpět   | dokud stojí – **Vrátit**; vesničané ji opraví jako stavbu, ke které se vrátili | rozestavěné bourání jde zrušit                                                               |

- Od pokynu se stavba **nepoužívá** – opuštěná ani bouraná (návrh Clauda): obydlí nemá obyvatele,
  dílna nevyrábí, ohrada nedrží stádo, modla a svatyně nedávají štěstí, humno nemlátí.
- Opuštěnou stavbu vesničané sami neopraví, ani když k ní vede cesta – vrátí ji jen hráč (návrh
  Clauda; jinak by se opuštěná stavba opravovala sama).
- Kronika vsi: „Stavba opuštěna.“, „Stavba zbourána – N klád na hromadu.“

## Co jde opustit, rozebrat a zapálit

Stav po implementaci ([plán](../superpowers/plans/2026-12-12-dismantle-burn.md), 12. 12. 2026):
**Rozebrat** vrací materiál, **Zapálit** nikdy – hořlavá stavba shoří, nehořlavou vesničané zničí
nejrychlejším způsobem.

| Stavba                                   | Opustit | Rozebrat | Zapálit       | Poznámka                                                                      |
| ---------------------------------------- | ------- | -------- | ------------- | ----------------------------------------------------------------------------- |
| Obydlí (zemnice, polozemnice) s pozemkem | ne      | ano      | shoří         | Rozebrat jen s místem pro obyvatele (níž); zapálené hoří následující den      |
| Dvorec                                   | ne      | ne       | ne            | sídlo vojvody (návrh Clauda)                                                  |
| Dílny (hrnčíř, kovář, tesař, uhlíř)      | ne      | ano      | shoří         | dílna je dům řemeslníka (návrh Clauda); řemeslo stojí, dokud nemá dílnu       |
| Ohrada                                   | ano     | ano      | shoří         | shoří hned, oheň může přeskočit na domy; stádo zůstane ve vsi jako bez ohrady |
| Humno, obilná jáma                       | ano     | ne       | rozkopat      | práce jako Rozebrat; obilí z jámy se přesune do ostatních zásob vsi           |
| Molo                                     | ano     | ne       | rozbít        | práce jako Rozebrat                                                           |
| Sad, vinice                              | ano     | ne       | vykácet       | klády žádné (Martin: „C“); ne během výsadby                                   |
| Modla, svatyně                           | ano     | ano      | podetnout     | 2 člověkohodiny jako útok; zbytek jako po pádu, štěstí vsi přestane           |
| Dřevěný most                             | ne      | ne       | přeseknout    | 50 člověkohodin jako útok (dřív Strhnout)                                     |
| Kamenný most                             | ne      | ne       | ne            | zničit nejde ([skupiny](groups.md), řádek 57)                                 |
| Kostel                                   | ne      | ne       | střecha shoří | jako zapálení nepřítelem                                                      |
| Hřbitov                                  | ne      | ne       | po křtu       | zaorat – níž, Hřbitov                                                         |
| Opevnění – úsek mezi branami             | –       | ano      | strhnout      | holý val: Rozebrat ne, Zapálit = srovnat – níž, Opevnění                      |
| Opevnění – brána                         | ano     | ano      | strhnout      | v holém valu bez věže Rozebrat ne                                             |

## Obydlí

- **Obydlí se neopouští** – Martin 12. 12. 2026: „**U domů zrušíme tlačítko opustit – teď už je
  zbytečné.**“ U obydlí zůstává jen Zbourat; dům opuštěný dřív jde dál Vrátit (návrh Clauda).
  Pravidlo volných míst níž platí pro zbourání.
- **Opustit i zbourat jde obydlí jen tehdy**, když ostatní obydlí vsi (bez dvorce) mají dohromady
  dost **volných míst** pro všechny jeho obyvatele (Martin – „dočasné ubytování“). Volná místa =
  kapacita obydlí (zemnice 6, polozemnice 8) − obyvatelé. Jinak důvod u kurzoru.
- Obyvatelé se hned **rozejdou do obydlí s volnými místy** – nejdřív nejbližší, rodina pohromadě,
  kde to jde (návrh Clauda). Zůstávají svou domácností, jen dočasně bydlí jinde; jako první se
  pak nastěhují do prázdného obydlí, až nějaké bude ([populace](population.md) – Nové obydlí).
- **Přesun stavení:** hráč postaví nový dům (i bez lidí k osídlení – Rozhodnutí) a starý zbourá
  nebo opustí (Martin).
- **Přestěhovat zaniká** – tlačítko u obydlí i u výběru víc obydlí. Rozestavěné přestěhování ve
  starých vsích se dostaví a domácnost se přestěhuje jako dřív (převod – návrh Clauda).

## Hřbitov

- **Opustit ne, zbourat po křtu** – „Slovanský hřbitov“ (Martin, [křesťanství](christianity.md) –
  Co křest rodu umožní): plný nebo nepoužívaný hřbitov smí pokřtěný rod zaorat nebo zastavět
  (bourání jako u ostatních staveb). Nepoužívaný = poslední pohřeb před aspoň 10 lety; jinak
  „Hřbitov ještě slouží.“ Nepokřtěný rod hřbitov zbourat nesmí – hroby zůstávají (návrh Clauda).
- Bourání stojí podíl ceny založení hotových čtverců, pletený plot klády nedá; bouraný hřbitov už
  mrtvé nepřijímá a po dobourání zmizí i s hroby (návrh Clauda). Pole nebo stavba hráče přes
  takový hřbitov ho zaorá hned. Pohané to vsi nezapomenou – nespokojenost ve
  [štěstí](christianity.md) (Víra vesničanů).

## Opevnění

- **Úsek pro hráče = část obvodu mezi dvěma sousedními branami** (Martin – „podobně jako cesta“).
  Obvod s jedinou branou má jeden úsek. Dnešní díly po ≈ 15 m zůstávají uvnitř jednotkou stavby,
  stáří a průlomu ([opevnění](fortifications.md) – Obvod; návrh Clauda).
- Kliknutím na obvod hráč vybere úsek mezi branami (zvýrazní se) – tlačítka **Vylepšit**,
  **Rozebrat** (dřív Zbořit) a **Zapálit**.
- **Vylepšit** podle dnešních druhů a cen za délku úseku: plot → palisáda, val → val s plotem nebo
  val s palisádou, val s plotem → val s palisádou ([opevnění](fortifications.md) – Druhy). Od 8. 11. 2026 stupně plot → palisáda → palisáda s ochozem → roštová → komorová hradba a doplnění
  valu s příkopem i ke stojící hradbě (Martin) – [opevnění – Druhy a postup
  vylepšení](fortifications.md#druhy-a-postup-vylepšení) (schváleno 8. 11. 2026). Implementováno 8. 11. 2026
  ([plán hradeb](../superpowers/plans/2026-11-08-ramparts.md), Úloha 8 – nahrazuje Úlohu 9 plánu bourání): úsek mezi branami na vyšší stupeň,
  zbořený úsek znovu za cenu nové; na opevnění smí běžet víc staveb, jedna na díl (Martin 8. 11.
  2026 – „B“); vylepšení sahá jako zboření přesně po okraj brány (Martin 8. 11. 2026: „Hradba je
  hradba, brána je brána.“) – kus dílu s branou na straně úseku dostane cílovou hradbu, brána
  a kus za ní zůstanou.
- **Zbořit:** jako bourání stavby – čtvrtina práce, polovina klád × stav. U valu s plotem nebo
  palisádou se zboří jen dřevo, val zůstane; další Zbořit srovná val (čtvrtina jeho práce).
  Zbořený úsek je **mezera** – průchod jako průlom ([opevnění](fortifications.md) – Prolomení).
- Brány zůstávají na koncích úseků.
- **Úsek** = hradba od okraje brány po okraj další brány, přesně to, co je zvýrazněné (Martin 8. 11. 2026). Zbořit zboří celé díly mezi branami a z dílu s branou jen kus od okraje brány do
  úseku – brána a zbytek dílu stojí, kus je mezera (návrh Clauda). Hráč klikne na úsek, server ho
  dohledá – brána přidaná později úsek rozdělí, rozdělané zboření ale pokračuje po kusech, které
  mělo. Úsek, kde brány na sobě nenechávají mezi okraji nic, zbořit nejde. Na valu se nástavba boří
  po celých dílech, kus dílu brány se srovná až s valem (návrh Clauda).
- U valu Zbořit napřed bere nástavbu dílů, kde stojí; až v úseku žádná nestojí, srovná val. Klády
  se sečtou za celé zboření a dolů na celé jednou (návrh Clauda).
- Zbořený díl obyvatelé nepřestaví ani neudržují a jeho pás jiným stavbám uvolní; vylepšení celého
  opevnění ho vynechá. Obvod bez brány zbořený celý zmizí. Zrušené zboření: zbořené díly zůstanou
  a jejich klády přijdou na hromadu (návrh Clauda).
- **Zapálit** úsek či bránu (návrh Clauda podle Martina 12. 12. 2026: „u budov které zapálit nejdou
  (např. mosty, hradby atd.) zničí stavbu nejrychlejším způsobem a materiál se nevrací“ – hradby jsou
  výslovně mezi stavbami, které zapálit nejdou, takže je Zapálit **zničí**, ne jen prolomí, aby je
  vesničané znovu postavili):
  - **Konec jako Rozebrat** – plot a palisáda: díl pryč; val s nástavbou: jen nástavba; holý val:
    srovnat, příkop pryč; brána zmizí. Jen **klády 0**. Nic se samo nepřestaví (zbořený díl
    obyvatelé nestaví).
  - **Práce = nejrychlejší způsob zevnitř:** na každém dílu menší z práce Rozebrat a nejrychlejšího
    postupu útočníka na dřevěnou hradbu ([opevnění](fortifications.md) – Přechod hradby: sekat,
    vypálit, odkopat, podkopat) se 4 muži, **bez zasypání vodního příkopu** (vesničané jsou uvnitř)
    – hodiny × 4 muži, na člověkodny po 10 h. Kde žádný postup nepasuje (holý val, brána v holém
    valu), práce Rozebrat. Palisáda ≈ 4,8 čd na díl (vypálit), plot 0,2 čd, brána palisády 1,2 čd.
  - **Rozebrat jen tam, kde se něco vrátí:** holý val Rozebrat nemá (důvod „Rozebrat nejde – nic by
    se nevrátilo.“), jen Zapálit = srovnat za dnešní práci, bez klád. Totéž brána v holém valu bez
    klešťové brány a věže.
  - **Nulová práce** (brána plotu – přesekat nic nestojí) se provede hned, bez stavby, jako ohrada.
  - Kronika slovem podle stavby: „Vojvoda … přikázal strhnout 26 loktů opevnění …“, bez vojvody
    „Vesničané strhli …“, „Vesničané srovnali … valu“, „… strhli bránu.“

## Správce

- Opustit, Rozebrat, Zapálit, Vrátit a úseky opevnění patří k právu **stavět** – smí je hráč i hráč jako
  správce cizí vsi ([vazalství](vassalage.md)).
- **NPC správce** (steward.md – Přestavba): kde dnes dožilé obydlí **přestěhuje** na lepší místo
  plánu, postaví tam nový dům a po jeho dostavění starý **zbourá**. Jiné stavby ani opevnění sám
  neboří (návrh Clauda).

## Rozhraní (jako v 0 A.D.)

- U vybrané stavby ikony **Opustit**, **Rozebrat** (cena práce a klády zpět v popisku – jen kde se
  materiál vrací), **Zapálit** (plameny u kůlů jako postup Vypálit; popisek „Zapálit – shoří, oheň
  může přeskočit na domy“, „Zapálit – zničit za N čd, nic se nevrátí“, u opevnění „Zapálit –
  zničit úsek / bránu, nic se nevrátí“, „Zapálit – srovnat val úseku, nic se nevrátí“ s prací), u opuštěné **Vrátit**. Důvod, proč nejde,
  u kurzoru (např. „Rozebrat nejde – nic by se nevrátilo.“).
- Bouraná stavba má ve scéně lešení rozebírání jako rozestavěná stavba pozpátku; opuštěná chátrá
  podle dnešních stupňů rozpadu.
- Bouraná stavba má v panelu průběh bourání a jen tlačítko **Zrušit** (bourání); u obydlí, ve kterém
  dočasně bydlí lidé z opuštěného domu, ikona s jejich počtem (návrh Clauda).
- Dvorec (i zemnice zakladatelů, dokud je dvorcem) a kamenný most tlačítka Opustit, Rozebrat
  a Zapálit nemají vůbec – nejde to nikdy, zašedlé ikony by jen zabíraly místo (návrh Clauda).

## Čísla (návrh Clauda – do `rules-buildings.ts`, `DEMOLITION`)

| Co                        | Hodnota                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------- |
| Práce Rozebrat            | 0,25 × práce stavby                                                                          |
| Klády zpět                | 0,5 × klády stavby × stav stavby (0–1), dolů na celé                                         |
| Srovnat val (Rozebrat)    | 0,25 × práce valu, klády žádné                                                               |
| Zapálit nehořlavou stavbu | práce útoku v člověkohodinách / 10 h na člověkoden (`hoursPerManDay`)                        |
| Zapálit úsek a bránu      | menší z práce Rozebrat a postupu útočníka zevnitř (hodiny se 4 muži × 4 / 10 h), klády žádné |

## Rozhodnutí

- **Úsek od brány k bráně jde postavit znovu – i jinudy** (Martin 8. 11. 2026: „Můžu postavit jen
  část té zdi od brány k bráně. Hráč bude bourat, pokud zjistí, že potřebuje vést část hradby
  jinudy.“): v mezeře po zbořeném úseku hráč postaví novou část hradby mezi dvěma branami – po
  původní trase, nebo novou trasou z bodů jako při stavbě obvodu (fortifications.md – Obvod; konce
  drží brány). Cena a stavba podle délky nového úseku a druhu (návrh Clauda). Implementováno 8. 11. 2026 (plán hradeb, Úloha 16): jen celý zbořený úsek a jen když na opevnění nic neběží
  (nový tvar přečísluje díly); nový úsek dostane hradbu dílu brány (ochoz a holý val – palisádu,
  val se doplní potom); zbořený úsek nejde kliknout, proto **Postavit jinudy** nese panel brány
  u něj (návrh Clauda).
- **Bez „Postavit jinudy“ na bráně** (Martin 14. 11. 2026: „Proč by to bylo na bráně? Když bude
  chtít hráč úsek postavit, prostě ho standardně postaví“ – „Tak to je na hráči, aby úsek natáhl od
  brány k bráně“): zbořený úsek hráč zastaví **běžnou stavbou opevnění** – vybere druh a natáhne
  body od brány k bráně; stavba nový úsek napojí na brány (konce úseku drží brány). Tlačítko
  Postavit jinudy z panelu brány zmizí.
- **Brána jde opustit i zbořit** (Martin 14. 11. 2026; návrh Clauda): zbořená brána nechá
  mezeru jako zbořený úsek, opuštěná se přestane udržovat a rozpadne se na mezeru; mezeru hráč
  zastaví stejně – běžnou stavbou od brány k bráně (nebo od konce hradby). Mění „Hradba je
  hradba, brána je brána“ (8. 11. 2026) jen v tom, že brána má vlastní Opustit a Zbořit.
  Implementováno 15. 11. 2026 (D28; návrh Clauda v podrobnostech): zbořit bránu stojí jako kus
  úseku šířky brány (4 m) – čtvrtina práce, polovina klád × stav; klešťová brána a věž padnou
  s ní a jejich klády se vrátí stejně. Opuštěnou bránu obyvatelé nepřestaví (díl brány ani věž)
  a v panelu má Vrátit; kus hradby dílu brány bez vlastní hradby chátrá s ní a po zmizení brány
  ho obyvatelé přestaví jako hradbu. Holý val nehnije – bránu v něm opustit nejde (níž). Zbořená brána je dál
  hranice úseků a otvor šířky brány, který v boji nejde zavřít. Běžná stavba opevnění navrhne
  úsek od brány k bráně, když první bod kurzoru leží do 40 m od zbořeného úseku; val mezeru
  nezastaví („Mezeru zastaví hradba – val se k ní doplní potom.“). Otvor po zbořené bráně mezi
  stojící hradbou („od konce hradby“) zastaví od 15. 11. 2026 (D45; návrh Clauda) běžná stavba
  opevnění u otvoru: konce v okrajích otvoru, body nejdou přidat (otvor je 4 m uvnitř dílu, jinou
  trasu nese úsek od brány k bráně), druh musí být hradba kolem a obě strany otvoru stejné, cena
  jako nová hradba šířky brány; hotovou stavbou brána zmizí a úseky kolem splynou. Přidat bránu do
  dílu se zbořenou branou ji postaví znovu do otvoru (ne na místo kliku) za tutéž cenu – ve stojící
  hradbě brána nic nestojí, v otvoru chybí dřevo. Bránu v holém valu nejde opustit („Brána v holém
  valu nechátrá – jde jen zbořit.“) – val nehnije, opuštěná by stála navždy; rozpad jako val by
  chtěl nové pravidlo.

- **Chátrání humna, obilné jámy a sadu** (Martin 8. 11. 2026):
  - **Humno** zaroste trávou za 10 let – a to nejen opuštěné: stačí, když na něm po tu dobu
    neprobíhá výmlat (Martin: „nemusí být jen cíleně opuštěné – stačí, když na něm nebude po
    nějakou dobu probíhat výmlat“). Rok bez výmlatu = rok chátrání, výmlat chátrání vynuluje
    (návrh Clauda – jako louka a pastva u zarůstání).
  - **Obilná jáma** se zasype a zarovná za 5 let (Martin: „ok“).
  - **Sad** se přestane ošetřovat a sklízet; stromy dožijí stářím, ale zároveň vyrostou nové –
    „časem to bude takový neuspořádaný les, ve kterém budou převažovat jabloně a trocha jiných
    stromů“ (Martin).
  - **Vykácený (zbouraný) sad nedá žádné klády** (Martin 8. 11. 2026: „C“).
  - **Provedení (návrh Clauda, Ú7):** humno i jáma se po zarůstání odstraní bez zříceniny
    a kronika to zapíše. Opuštěné humno se do kapacity výmlatu nepočítá (bez humna v provozu ves
    mlátí nouzově). Opustit jámu ji vyprázdní – zrno je pak mimo jámy, zásoby se nemění. Opuštěný
    sad se neošetřuje, nesklízí ani neobnovuje a jeho čtverce dosluhují v 60. roce sadu; mezi
    starými stromy ročně vyrůstá nálet (jabloň z 80 %, jinak jiná dřevina) a po dosloužení čtverců
    zůstane jako smíšený les (orchard.md – Zdivočelý sad). Sad s rozestavěnou výsadbou nebo
    obnovou nejde opustit ani zbourat. Vrácené humno se hned mlátí, vrácená jáma se plní znovu,
    vrácený sad se ošetřuje. Kód: [code/village-buildings.md](../code/village-buildings.md).

- **Obydlí jde postavit i bez lidí k osídlení** (Martin 8. 11. 2026: „A“). Je-li ve vsi rodina,
  která se může oddělit, stavba ji zamluví a nastěhuje se jako dnes; jinak dům po dostavění
  zůstane prázdný, dokud se do něj někdo nenastěhuje – typicky obyvatelé zbouraného nebo
  opuštěného domu (návrh Clauda). Lidé k osídlení tak přestávají být cenou předem obydlí
  (`BUILD_COSTS` – `settlers`).
- **I dílny bez lidí k osídlení** (Martin 8. 11. 2026: „A“) – dílna po dostavění čeká prázdná,
  dokud se do ní nenastěhuje rodina, a teprve pak vyrábí; přesun dílny tak jde jako přesun domu.
  Hotovo: `BUILD_COSTS` dílen bez `settlers`, `settlers` zmizelo ze `StockResource` i `NO_SETTLERS`.
  Správce dílnu staví dál jen pro čekající rodinu (`waitingHouseholds`) – jeho rozhodování se nemění.
- **Dočasně ubytovaní jsou členy hostitelského domu** (návrh Clauda, otázka 5 plánu): mají
  `dwellingId` hostitele, takže v simulaci pracují, jedí a počítají se do kapacity tam; jako vlastní
  domácnost platí jen pro pořadí nastěhování (`VillageState.displaced`). Do prázdného obydlí v provozu
  se celá domácnost přestěhuje rovnou (i přeplněná, bez záznamu). Hostitel s cizími ubytovanými smí
  být opuštěn, vejdou-li se všichni; cizí si drží svůj záznam s novým hostitelem. Dvorec nehostí.
