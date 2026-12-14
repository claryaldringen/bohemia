import { describe, expect, it } from 'vitest';
import type { VillageState } from '../../types';
import { advanceVillage } from '../simulate';
import { advanceChunked, goldenWorld, stateFingerprint, YEAR } from './village-golden-fixture';

// Zlatý otisk celé vsi (village-core.md – Determinismus): ves ze seedu po 20 letech pod správcem
// (pole, stáda, zásoby řemeslného zboží, rod – dílnu nemá) se dopočte o rok a otisk jejího stavu se musí shodovat se zapsaným.
// Zachytí každou nechtěnou změnu výsledku simulace při úklidu a zrychlování. Delší běh (2. a 3. rok)
// je v village-golden-long.test.ts (npm run test:slow).
//
// Změnil jsi pravidla vsi VĚDOMĚ? Pak nový otisk zjistíš tak, že test pustíš, vezmeš hodnotu
// z chybové hlášky (Received) a přepíšeš `EXPECTED_YEAR_1`; do commitu napiš, proč se výsledek
// změnil. Při úklidu (bez změny chování) se otisk měnit nesmí.

// 14. 11. 2026 – stavby staví muži (population.md – Práce, „D24 ano“): denní minimum a úlohy dne
// nesou napřed ženy, na stavby jde jen práce mužů, která po nich zbude; dřív dda9b1f1909187c8
// (před D24) a 9f050c46fafa769c (D24 s dělením poměrem)
// 14. 11. 2026 – sloučení zboží vsi (hides-honey.md – kůže, kožešiny, med a vosk) s D24: obojí
// mění práci a jídlo vsi; dřív cec3ef2ae88c8a5c (zboží bez D24) a dcce65ed03e2f45f (D24 bez zboží)
// 14. 11. 2026 – kůže a kožešiny zpracují jen ženy z volného času (population.md – Práce, Stavby
// staví muži; hides-honey.md – Zpracování v domácnosti): ve dnech, kdy ženy nesou výmlat a jiné
// úlohy dne, zpracování čeká a volnou práci mužů dostanou oka a ryby – jiný úlovek a jídlo; dřív
// 54989ca4d4e3fef4
// 14. 11. 2026 – sloučení se zápisy vzniklých cest s konci a roky chůze (`road-formed` – `ends`,
// `years`; web-ui.md – Panel Kronika): nová pole záznamů; dřív 8c37bb353aa1f9bb (zboží) a
// 11d3b0961aecf068 (zápisy cest)
// 14. 11. 2026 – zboží vsi bez mrtvého stavu `wares.today` (rámy se kreslí z `curing`): ubylo pole
// v uloženém stavu; dřív 49dfd13fd6e3eb50
// 15. 11. 2026 – správce zakládá pole spíš čtvercová (oxen.md – Orba rádlem křížem; steward.md –
// Blok pole): za 20 let pod správcem jiná políčka polí – jiná vzdálenost, úroda a práce; dřív
// b7477b97a27c913e
// 15. 11. 2026 – výhled jídla počítá se ztrátami obilí skladováním do žní (fields.md – Přídělový
// systém, Martin „Ano“): příděl na hraně je od začátku nižší a rovný, přežívací zásoba přesná –
// jiné zásoby, osev a koně; dřív 07df9ad582db4c65
// 15. 11. 2026 – hladová ves sní i zásobu medu (hides-honey.md – Med v hladu, Martin „Ano – jsou
// to kalorie jako každé jiné.“): zlatá ves za rok nešetří ani den (medu ≈ 120 kg), ale přežívací
// zásoba obilí (`seedKeepKg` – `grainAheadForOutlookKg`) počítá s celou zásobou medu, ne jen
// s pevným přídělem – drží až o ≈ 100 kg obilí méně, jiné osivo a zásoby; dřív 49a0f7b2264963f2
// 15. 11. 2026 – sloučení: zápisy úmrtí nesou postavení (`estate`, kronika C) a hladová ves
// jí i zásobu medu – obojí mění stav; přepočteno po sloučení
// 15. 11. 2026 – jména všech lidí (population.md – Jména, Martin „Ano“): lidé mají jména ve
// stavu, zápisy narození a úmrtí je nesou, zápisy žen muže rodu postavení muže a jméno ženy;
// simulace se nezměnila – stav bez jmen a kroniky má před i po týž otisk (start 49273ab04a2e6883,
// po roce 1841ac157f2d4e93); dřív 8c854b210fec84e7
// 15. 11. 2026 – sloučení: jména všech lidí a zápisy vylepšení cest s konci a vojvodou (D59)
// – obojí jen nová pole stavu a záznamů; přepočteno po sloučení
// 15. 11. 2026 – D66 a D67 (web-ui.md – Panel Kronika): křižovatky v koncích cest nesou významné
// místo (`near`), zarostlé cesty konce (`ends`, `part`) a opuštěné kusy pod stavbou konce cesty
// z řezu (`Road.formerEnds`) – jen nová pole záznamů a úseků; stav bez nich má týž otisk jako dřív
// (7d3b0f17cb6b855b)
// 17. 11. 2026 – D90 (Martin: u sklizně zásoba a na jak dlouho vystačí, u narození a úmrtí počet
// obyvatel): zápisy `harvest`, `apple-harvest`, `garden-harvest`, `birth` a `death` nesou nová
// pole (`stock`, `population`) – simulace se nezměnila, jen kronika; dřív ce5c6d3603f17799,
// se samotnou D90 c0d4e117d27f858b
// 17. 11. 2026 – D89: cesta k vchodu uvnitř plochy staveb nevzniká dokola (jiné cesty a zápisy
// kroniky), roky chůze podle tras po cestě a cesta se vyšlape jen tam, kde trasy vedou aspoň
// 2 cesty za den – práce vznik neurychlí (Martin: „Nejvýš do 3 let“ – `WEAR.formFrom`); se
// samotnou D89 f6940655ec1a866e
// 17. 11. 2026 – D91 (Martin 17. 11. 2026: „psi ať nic nespotřebovávají“ a maso krávy 120 → 130 kg): psi dvorce už nejedí obilí a z porážky je víc masa – jiné zásoby a jídlo; dřív 619b02b6a1c512e2
// 17. 11. 2026 – D91 doplněk (Martin: „Tehdejší lidé zpracovali to zvíře komplet“): vůl na maso
// 120 → 130 kg jako kráva (`oxMeatKg`) – jiné zásoby; dřív 6df903308768fe20
// 18. 11. 2026 – strava po vrstvách, úloha 1; dřív 82b12dd84c08dd63
// 18. 11. 2026 – strava po vrstvách, úloha 2; dřív 60a62e071fd0d3fd
// 18. 11. 2026 – strava po vrstvách, úloha 2 (tempo proti zkažení napřed i v hojnosti); dřív
// 9371ea6e5d066ae8
// 18. 11. 2026 – strava po vrstvách, úloha 3 (jídlo po vrstvách, štěstí ze stravy po lidech a z medu);
// dřív 776bb414d4028d91
// 18. 11. 2026 – strava po vrstvách, úloha 3 (ovoce a pevný příděl medu všem stejně, štěstí ze
// stravy přes jedlíky); dřív 79b920be6d62a4c2
// 18. 11. 2026 – strava po vrstvách, úloha 4 (porážka celý rok – v létě kus pro rod vojvody, v zimě
// rozložená na celou zimu, práce porážky celý rok); dřív 9f3abbaffbff219f
// 18. 11. 2026 – strava po vrstvách, úloha 4, opravné kolo 1 (letní porážka bez západky – staré kusy
// se započtením letní porážky, rozhoduje se po práci dne i s rybami; nouzová porážka nenuluje
// práci porážky); dřív 9a95a3545a893d89
// 18. 11. 2026 – strava po vrstvách, úloha 4, opravné kolo 2 (odhad 1. 11. ze stáda i s letní porážkou,
// práce letní porážky se dodělá s porážkou 1. 11.); dřív 9a87bfa34fc520a8
// 18. 11. 2026 – strava po vrstvách × D93–D96 (sloučení feat/landscape); dřív ffb78a93bb4e5d05
// 18. 11. 2026 – opravy po závěrečné kontrole stravy (maso elitě před mlékem, ryby ve výhledu do
// sklizně, porážka za žní a sečí, podíl pasáků i s letní porážkou); dřív be42183ebfc3b806
// 18. 11. 2026 – D98 uzené rozložené do zkažení (Martin: „Uzené rozlož“ – díl uzeného do konce
// masa, letní porážka podle dnešního dílu); dřív 1a8f69a42f76bd25
// 18. 11. 2026 – D98 kolo 1 – rozložená jen zásoba z porážky 1. 11. (ostatní uzené hned, díl až po
// čerstvém, výhled se ztrátou uzením); dřív 215559928a2709ce
// 18. 11. 2026 – D99 cíl polí na maximum (Martin: „Cílem vesnice je prostě produkovat maximum
// všeho.“ – steward.md, Cíl polí): správce staví pole na maximum, které ves oseje, bez ohledu na
// stravu – za 20 let 27 polí místo 5, jiné zásoby, práce a lidé; dřív 8261eafa1a521bd2
// 19. 11. 2026 – D99 kolo 1 – cíl polí podle osevu i žní (výhled `workableHa`: okna setí jednou,
// orba i lidmi, žeň a výmlat po žni v oknech žní po otavě – steward.md, Cíl polí); za 20 let 26 polí;
// dřív ddd66c16e931952d
// 19. 11. 2026 – D99 kolo 2 – žeň v oknech žní před otavou a lnem, výmlat v zimním okně (cíl polí)
// a dřina s dnešní sečí a otavou v tempu (happiness.md – Plná práce ve špičce, která se stihne,
// dřinou není): jiné štěstí, práce a zásoby; dřív aa479aa7d2ce28f7
// 19. 11. 2026 – D101 pás jen ze stejné skupiny (oxen.md – Díly po dávkách: pás orby při přibírání
// jen z dílů stejné skupiny přílohové soustavy, místo na čele u každého dílu); dřív dca6b32e4c8f4cbe
// 19. 11. 2026 – D102 kolo 1 – kdo z rodiny je na poli, se počítá v lidech na celý dnešní den
// (lord.md – Kdy jde rodina na pole; dřív podle práce delšího dne – rodina ve zlaté vsi pomáhá jen
// s výmlatem v zimě, podíl setí ani žní nedostane): jiný výcvik rodu; dřív 9564aeeb22d9ac4a
// 22. 11. 2026 – D107 seno po loukách od nejbližší, ne průměrem plánu (oxen.md – Seno): jiné seno
// ze seče i strop stád; dřív ba7b005c3a4c561b
// 22. 11. 2026 – D112 v hladu díl zásoby z porážky 1. 11. do sklizně (diet.md – V hladu do
// sklizně): ve 20 letech založení 13. 12. 504 výhled s dílem do 31. 8. 0,996 – s dílem do sklizně
// ozimu 31. 7. ves nehladoví; jiné zásoby, štěstí a dál celá ves; dřív 083f1e356785126b
// 22. 11. 2026 – D110 přílohy do osevu podle úzkého hrdla a setí zorané půdy před vracením přílohu
// téže plodiny (fields.md – Pořadí důležitosti polních prací): zlatá ves zaseje zorané díly dřív,
// než lidé klučí další; samotné D110 dávalo 3ce521beed488abd, dřív (s D112) 1bf98727bddab557
// 22. 11. 2026 – D113 dřina: termín okna ve dvou úsecích a nosiči výprav v tempu (happiness.md –
// Den dřiny): jiné dny dřiny, tedy štěstí a práce vsi od prvního roku; dřív 147e3ff19545d884
// 22. 11. 2026 – D116 orba a setí až po vyklučení (fields.md – Postup práce po čtvercích): zlatá ves
// v prvních letech kope motykou a díly s drnem louky zkope (a oseje) až po vrácení přílohu, mezitím
// připravené díly – jiné pořadí kopání a setí, tedy úroda a dál celá ves; dřív e1c2e333a3b6fc16
// 22. 11. 2026 – D115 ovoce na maximum, které ves sní (orchard.md – Jídlo, Práce; steward.md –
// Jabloně u cest a sad): správce sází jabloně u cest a pak sad do cíle ovoce místo 5 % energie,
// sklizeň jen do cíle; samotné D115 dávalo 78eaf33d62ac8181, dřív (s D113) e1c2e333a3b6fc16
// 22. 11. 2026 – D115 kolo 1 (Martin: jablka nahrazují obilí jen bez ztráty bílkovin, výsadba před
// klučením – diet.md, Pořadí jídla; fields.md, Pořadí důležitosti polních prací): jablka nad 5 %
// energie jen místo obilí, které ves k bílkovinám nepotřebuje – zlatá ves bílkovin nazbyt nemá, cíl
// ovoce je 5 % energie, sází a sklízí méně; výsadba dostane práci před vracením přílohu; dřív
// bfca7809b876c8c4
// 22. 11. 2026 – D115 kolo 3 (Martin: nasbíraná jablka nesmí shnít): strop sklizně a cíl ovoce
// počítají snědení do zkažení bez nádob (1. 3.), i když ves nádoby má – zlatá ves s nádobami
// sklidí méně jablek; dřív 2a715603b4362c5d
// 22. 11. 2026 – sloučení D115 a D116 (ovoce a orba až po vyklučení): samotné D116 dávalo
// 396a222ecc30da6b, samotné D115 7bbbccaf2a7eb247
// 22. 11. 2026 – nový lov (hunting.md), úloha 2: kalendářní lov a lov navíc pryč – pěší lovci
// nechybí v práci vsi, maso z lovu ani výcvik dne lovu; hlídka polí s vlastní nadějí úlovku;
// dřív 9491b1cfb67cdbc7
// 22. 11. 2026 – nový lov (hunting.md), úloha 8: správce loví sám – v přípravě 29. 7. 521 vyhlásil
// lov (škody zvěře), 30. 7. 521 chybělo v práci vsi 6 honců a 2 lovci, vyběhla bachyně a nikdo
// nad branou umu nešel – utekla; dřív 044cbd4b3f6f8f38
// 23. 11. 2026 – konec smyšlených sousedů (markets.md – Pravidla 1), úloha 1: sňatky jen ve vsi,
// žádné nevěsty a ženiši z okolí, nikdo se nevdává pryč, žádné další manželky mužů rodu; dřív
// 533796fc14c305d9
// 23. 11. 2026 – konec smyšlených sousedů (markets.md – Pravidla 1), úloha 2: kovář jen vlastní –
// žádný cizí kovář ke koním a žádné kování vozů u souseda; dřív 725a41ac28867b5d
// 23. 11. 2026 – konec smyšlených sousedů (markets.md – Pravidla 1), úloha 3: ves bez řemeslníků už
// 15. 11. nekupuje nástroje, keramiku ani dřevěné nářadí u sousedů a osivo nekupuje (1. 3. 505
// kronika jen zapíše, že chybí 147 kg osiva) – za 20 let bez nástrojů menší cíl polí (≈ 24,4 ha
// místo ≈ 33,6 ha); dřív 2eb026657107226c
// 25. 11. 2026 – orba s nástroji získanými během sezóny (kapacita i práce při stejném pokrytí):
// chování zlaté vsi bez nástrojů (pokrytí 0) beze změny, orba plánu jen nese svou sazbu
// (`PloughWork.perHa`) – bez tohoto klíče dá stav týž otisk jako dřív; dřív ae20588895d2a041
// 29. 11. 2026 – rokle a strže v terénu 2 (landscape.md – Rokle a strže): jiná krajina zlaté vsi
// (výšky, les a překážky dál od vsi); dřív 8ae45851a193c3ee
// 29. 11. 2026 – mokřady v nivě a prameniště v terénu 2 (landscape.md – Jezírka, mokřady
// a prameniště): tůňky jsou voda, kolem nich louka (vegetace, úrodnost); dřív b05084ec6971b9b0
// 30. 11. 2026 – skalní stěny v terénu 2 (landscape.md – Skalní stěny): holé čelo, výchozy na
// hraně a suť pod čelem ve vrstvě překážek – jiné překážky v dosahu vsi a tím plán správce
// (s `cliffWallsOf` = [] týž otisk jako dřív); dřív 97e0daae52e0128f
// 5. 12. 2026 – med napřed dětem (diet.md – Med, Děti napřed; Martin 5. 12. 2026): když medu na den
// nestačí všem, má +2 štěstí z medu napřed dítě – jiné štěstí a tím práce zlaté vsi s dětmi;
// dřív 9ac63cbbe3866dbe
// 5. 12. 2026 – stav cest drží stavby, ne provoz (building-paths.md – Pravidlo 3): cesta, která
// nevede ke stojící stavbě, zarůstá podle druhu i s provozem – jiný stav cest a tím chůze a práce;
// dřív 346d0be944809e5e
// 5. 12. 2026 – cesty ke stavbám (building-paths.md – Pravidlo 1): k nové stavbě se se dnem práce
// vyšlape odbočka z nejbližší cesty – jiné cesty a tím chůze a práce; nová ves má příznaky převodů
// olemování a průseku v `emptyRoads`; dřív f8b2bca43633a37b
// 5. 12. 2026 – první cestu vsi drží i sousední stavba (`Road.from`, building-paths.md – Pravidlo 1,
// návrh Clauda): chování beze změny, ve stavu navíc `from` u kusu první cesty (bez něj tentýž
// otisk); dřív 9698b758b8e29831
// 5. 12. 2026 – bez vyšlapanosti a úklidu sítě (building-paths.md – Pravidlo 2): z chůze cesty
// nevznikají, vyšlapanost se nesčítá (pěšiny stálých tras mají sílu 0 a síť ji nebere), měsíční
// a roční úklid sítě neběží, křižovatky jen po změně sítě – jiné cesty a tím chůze a práce;
// dřív 7015a605bb537ad2
// 6. 12. 2026 – převod na cesty ke stavbám (building-paths.md – Pravidlo 5): nová ves nemá
// vyšlapanost (`roads.wear`), den sčtu cest drží `settledDay` od prvního dne – převod
// `building-paths` vyšlapanost při načtení maže, dopočet s načítáním tak dá totéž co vcelku;
// chování beze změny (stav bez `wear` a `settledDay` shodný), jen jiný JSON; dřív 57b798b89d9641dd
// 6. 12. 2026 – místo pro vodu, lesní místo, rudiště a hliniště jsou stavby s cestou
// (building-paths.md – Martin 5. 12. 2026): ves založí místo pro vodu a lesní místo s cestou,
// rudiště a hliniště dostanou cestu prvním dnem kopání – jiné cesty a tím chůze a práce;
// dřív 66ea3fbf2313aedb
// 6. 12. 2026 – cesta k okraji vzdáleného pole, sadu a vinice (building-paths.md – Martin 5. 12.
// 2026, Otázka 5 plánu – „ano, 50 m“): k poli, sadu a vinici s posledním kusem od sítě delším než
// 50 m se prvním dnem zakládání vyšlape cesta – jiné cesty a tím chůze a práce; dřív 59104b1c2514f4c8
// 6. 12. 2026 – vzdálenosti práce po síti cest a posledním kusem (building-paths.md – pravidla 6, 7;
// Otázky 8 a 9 plánu – dům bez cesty od dveří k nejbližší cestě, přepočet hned v den změny): jiné
// vzdálenosti dílů, vody, paliva a rudišť a tím práce; dřív 33116009fe20d2a1
// 6. 12. 2026 – oprava Úlohy 11 (building-paths.md – Díl za okrajem okna, Místo nejblíž vsi): díl,
// kam mřížka chodců nedojde, po síti a rovně (ne nedosažitelný); místo pro vodu a lesní místo
// nejblíž vsi podle chůze od dveří – jiná místa, cesty k nim a tím chůze a práce; `routes-v15`
// v otisku mapy; dřív 7443a541b6be8181
// 6. 12. 2026 – trasy domácností zmizely, návštěvy staveb z vah (building-paths.md – pravidlo 7;
// plán cest ke stavbám, Úloha 13): stav bez tras (`routes.list`, navíc dosah `routes.reach`),
// návštěvy ze sítě vyšly bit po bitu stejně; provoz pěších (`Road.traffic`) bez tras 0 – správce
// vylepšuje cesty jen podle vozů (zlatá ves: 2210 upravená cesta 10 nevznikne). S nulovým provozem
// pěších i v HEAD je zlatá ves 23 let stejná až na otisky (`routes-v16`); dřív 9c078d276732ae28
// 6. 12. 2026 – provoz pěších ze sítě cest zapojený (`villageRoadTraffic` v roční kontrole cest;
// plán cest ke stavbám, Úloha 13 – oprava): správce zase vylepšuje cesty i podle chůze – po 20
// letech 23 upravených cest ze 47 (s nulovým provozem pěších 0, s provozem z tras před Úlohou 13
// 26 ze 47); dřív cbb1186b8d5edede
// 7. 12. 2026 – objížďka stavby přes cestu (building-paths.md – Otázka 4 plánu, Úloha 16): kus cesty
// pod plochou stavby se opustí už prvním dnem práce (zlatá ves: okrsek svatyně 861 22. 4. 519 –
// cesta za svatyní končila, objížďka žádná) a mezi konci přerušení se vyšlape objížďka (přestavba
// 1209 na nový pozemek přes rozcestí 17. 11. 521 – dvě objížďky 30 a 22,5 m místo opuštěných 26
// a 20 m) – jiné cesty a tím chůze a práce; dřív 49caeedd9830acc8
// 7. 12. 2026 – svíčky: dvorec pálí 1 kg vosku ročně (hides-honey.md – Spotřeba vosku, plán kupecké
// ekonomiky, Úloha 5a): zlatá ves kostel nemá, dvorec obydlený – jiná zásoba vosku (po 20 letech
// 0,58 kg, po roce otisku 0,78 kg); bez `wares.waxKg` týž stav jako dřív; dřív b23e0928213b305c
// 7. 12. 2026 – oprava chůze k dílu (building-paths.md – Výkon, oprava Úlohy 17): k dílu i posledním
// kusem po mřížce chodců až do jeho středu (dřív jen k okraji čtverce a rovně – u vody oklikou
// přes brod), díl mimo okno mřížky po síti a rovně i u pole s částí v okně – zlatá ves za 21 let
// 49 421 přepočtů dílu kratších (medián o 4,3 m, p90 o 10,8 m, 33 o víc než 50 m, 5 mimo okno),
// žádný delší – jiná práce; `routes-v17` v otisku mapy; dřív e24c83c3a060f4bb
// 8. 12. 2026 – zrno z humna rovnou do jam, jámy se kopou dopředu (fields.md – Obilné jámy, Změna
// 8. 12. 2026): naplnění jámy nestojí práci a jde v kterémkoli měsíci, jámy se kopou v nezamrzlé
// zemi podle zrna, které ves čeká – zlatá ves v roce otisku vykope v březnu 3 jámy (7,4 čd) a na
// konci roku má 14,3 t obilí celé v jamách (dřív 10,2 t v jamách a 4,2 t mimo, bez práce na
// jamách – do listopadu na ně nezbyly ruce); jiná práce, zásoby a id; dřív e26153f654febbde
// 10. 12. 2026 – luk jako věc (archery.md – Pravidla 6.17–6.20, 9; plán luku – Úloha 7): stav vsi nese
// příznak převodu `archery-bows` (`VillageState.archeryBows`), zlatá ves bez rodu nemá žádného muže
// s lukem – simulace se nezměnila, stav bez příznaku má týž otisk jako dřív (81490f7b96d17840)
// 14. 12. 2026 – první pár volů i bez rádla (oxen.md – Páry k rádlům, které ves chce, mají přednost;
// návrh Clauda): telata na první pár se berou i pod cílem krav a krávy na obměnu se počítají jen
// pro voly, kteří jsou nebo se cvičí – jiná telata, krávy a orba; dřív 384aa1a3e1d13be5
const EXPECTED_YEAR_1 = '6178fa356b57040a';
// 18. 11. 2026 – D93 cesta přes plochu staveb; dřív 82b12dd84c08dd63 (vyšlapaná cesta přes plochu
// staveb nevznikne a napojení ji obejde – jiné cesty a id; roky chůze nejvýš doba vyšlapání)
// 18. 11. 2026 – D95 výmlat (Martin: „A, C, E“ – výmlat podle kg snopů, rod v zimě dorovná tempo
// okna výmlatu; „Humno nestačí“ jen když ruce humna přetíží); dřív df705e2196e85d88

describe('zlatý otisk vsi', () => {
  const world = goldenWorld();

  it('po 20 letech má ves pole, stáda i rod (základ otisku není prázdný)', () => {
    const s = world.start;
    // 18. 11. 2026 – strava po vrstvách, úloha 2: maso, ryby a mléko bez stropů – ves potřebuje
    // méně obilí a správce založil 4 pole; dřív aspoň 5
    // 18. 11. 2026 – D99 cíl polí na maximum, které ves oseje (steward.md – Cíl polí): 27 polí;
    // dřív aspoň 4; 19. 11. 2026 – D99 kolo 1 (osev i žně): 26 polí; 22. 11. 2026 – D115 (jabloně
    // u cest a sad do cíle ovoce): 18 polí při skoro stejné ploše polí, dřív aspoň 20;
    // 22. 11. 2026 – D115 kolo 1: hlídá se plocha polí, ne počet (sad smí na pole a rozdělí ho) –
    // po 20 letech ≈ 33,6 ha; dřív aspoň 15 polí
    // 23. 11. 2026 – konec smyšlených sousedů (markets.md – Pravidla 1), úloha 3: ves bez kováře už
    // nekupuje nástroje u sousedů – pokrytí nástroji 0, polní práce dražší a cíl polí menší; po 20
    // letech ≈ 24,4 ha; dřív aspoň 30
    // 5. 12. 2026 – cesty ke stavbám (building-paths.md – Pravidlo 1) berou polím kus plochy – po 20
    // letech ≈ 22,0 ha; dřív aspoň 22
    const fieldHa = s.parts.reduce((sum, p) => sum + p.areaM2, 0) / 10_000;
    expect(fieldHa).toBeGreaterThanOrEqual(21);
    expect(s.livestock?.herds).toBeDefined();
    // 6. 12. 2026 – provoz pěších ze sítě cest (plán cest ke stavbám, Úloha 13 – oprava): ves
    // řemeslníka nemá a zásoby řemesel byly i dřív nulové (`{ charcoalKg: 0, potteryKg: 0,
    // ironBarsKg: 0 }`), teď chybí (= 0) – kontrola `crafts` pryč
    expect(s.people.length).toBeGreaterThanOrEqual(10);
    expect(s.dynasty).toBeDefined();
  });

  it('rok dopočtu vcelku dá zapsaný otisk', () => {
    const s = advanceVillage(
      world.start,
      world.start.lastDay + YEAR,
      world.obstacles,
      world.landscape,
    );
    expect(stateFingerprint(s)).toBe(EXPECTED_YEAR_1);
  });

  it('rok po kouscích (37 dní) dá tentýž otisk jako vcelku', () => {
    const s = advanceChunked(world.start, YEAR, 37, world);
    expect(stateFingerprint(s)).toBe(EXPECTED_YEAR_1);
  });

  it('rok po dnech s uložením po každém dni (JSON) dá tentýž otisk jako vcelku', () => {
    // worker i web ves mezi kousky ukládají – další kousek počítá ze stavu načteného z JSONu, ne
    // z paměti. Otisk by se lišil, kdyby stav nesl něco, co JSON nepřenese (NaN, Infinity, −0,
    // undefined v poli, Map), nebo kdyby výsledek závisel na paměti podle identity objektů.
    let s = world.start;
    const end = s.lastDay + YEAR;
    while (s.lastDay < end) {
      s = advanceVillage(s, s.lastDay + 1, world.obstacles, world.landscape);
      s = JSON.parse(JSON.stringify(s)) as VillageState;
    }
    expect(stateFingerprint(s)).toBe(EXPECTED_YEAR_1);
  });
});
