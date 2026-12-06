# Stěhování – domácnost na nové místo, odchod do nové vsi

Stav: schváleno 18. 10. 2026 (Martin: „Ano, takhle je to dobré, spusť to“). Hotové všechny čtyři
fáze – přestěhování domácnosti, výběr víc obydlí, víc vsí s přepínačem, odchod na novou mapu –
viz Na stavitelích. **Jedna ves, jedna mapa** (Martin 1. 11. 2026: „Vsi na téže mapě – zrušme vsi
na téže mapě. Jedna ves, jedna mapa“) – odchod jinam na stejné mapě je zrušený.

## Proč

Raní Slované stěhovali domy i celé vsi často (Martin: „V minulosti se to dělo mockrát“). Dům
dožil, pole kolem se vyčerpala, ves přerostla, co okolí uživí – a část lidí odešla založit ves
jinde. Hráč má mít obojí v rukou: **přestěhovat domácnost** na jiné místo vsi a **vyvést část
lidí** do nové vsi na nové mapě (Martin; původně i na stejné mapě – zrušeno 1. 11. 2026, jedna
ves, jedna mapa). K odchodu na novou mapu dojde hlavně tehdy,
když ves přeroste, co ji mapa uživí (Martin) – a stará ves zůstane.

## Cíle, ne-cíle, anti-cíle

- **Cíl:** vybrané obydlí → „Přestěhovat“ → hráč umístí nový dům, obyvatelé si ho postaví a
  přestěhují se; starý dům zůstane prázdný (Martin).
- **Cíl:** hráč označí víc obydlí (nebo všechna), vyvede jejich lidi a založí s nimi ves na nové
  mapě (Martin). Na stejné mapě druhá ves nevznikne – **jedna ves, jedna mapa** (Martin 1. 11.
  2026).
- **Cíl:** když odejde jen část, **stará ves zůstane** – hráč má víc vsí a přepíná mezi nimi
  (Martin).
- **Ne-cíl (teď):** stěhování do cizí (obydlené) vsi, osidlování vsi NPC vojvody, vazalské
  vztahy mezi vlastními vsemi, obchod a převoz zásob mezi vsemi později než při odchodu.
- **Anti-cíl:** hráč, který stěhováním obchází pravidla (např. lidé, kteří se „přestěhují“ bez
  práce, nebo vyvedení lidí, aby stará ves nemusela živit staré a děti).

## Přestěhování domácnosti (na stejné mapě) – ZANIKÁ

> **Akce Přestěhovat zanikla** (Martin 8. 11. 2026, [demolition.md](demolition.md)): hráč si místo toho
> postaví nový dům a starý opustí nebo zboří. Níže popsané chování zůstává jen u rozestavěných
> přestěhování ze starších vsí (dostaví se a domácnost se přestěhuje jako dřív, starý dům zůstane
> stát prázdný). Správce místo stěhování postaví nový dům a starý po přestěhování zbourá
> (`startReplacement`, [demolition.md](demolition.md) – Správce). Tlačítko ani server action už
> neexistují.

- U vybraného obydlí tlačítko **Přestěhovat** → umisťování nového domu jako u stavby obydlí
  (stejné kontroly, cena, dřevo, pozemek polozemnice). Hráč volí typ (zemnice / polozemnice).
- Je to **nová stavba bez lidí k osídlení** – domácnost už existuje, jen si staví nový dům
  (návrh Clauda). Stavba jde ze společné práce vsi jako každá jiná.
- Obyvatelé **bydlí ve starém domě, dokud nový nedostaví**, pak se přestěhují (návrh Clauda).
  Starý dům je pak **prázdný** – může ho obsadit jiná domácnost (mladý pár, dospělé děti, sňatek),
  jinak chátrá a rozpadá se jako každý opuštěný dům ([population.md](population.md)).
- Rozestavěné přestěhování jde zrušit (jako stavbu – vyhrazené dřevo se vrátí na hromadu).
- Pole, sad a hřbitov zůstávají vsi – nic se nepřepisuje.

## Výběr víc obydlí

- **Ctrl / Shift + kliknutí** přidá nebo ubere obydlí z výběru; tlačítko a klávesa **„Všechna
  obydlí“** (návrh Clauda: Ctrl + A) označí všechna obydlí vsi. Panel výběru pak ukáže počet
  domácností a lidí (ikony + čísla) a tlačítko **Odejít** (tlačítko Přestěhovat zaniklo –
  [demolition.md](demolition.md)).

## Odchod do nové vsi

- **Odchod mladšího syna** (#9 fáze 2, schváleno 30. 10. 2026 – [vojvodova rodina](lord.md), Dělení
  vsi): syn vojvody odchází s poměrnou částí vsi a v nové vsi je vojvodou.
- **Odejít** s vybranými obydlími: jejich domácnosti (všichni lidé) opustí ves. Domy zůstanou
  prázdné (obsadit je může zbytek vsi, jinak se rozpadají).
- **Kam:** jen **na novou mapu** – **jedna ves, jedna mapa** (Martin 1. 11. 2026: „Vsi na téže
  mapě – zrušme vsi na téže mapě. Jedna ves, jedna mapa“; dřívější volba „jinam na stejné mapě“
  s první zemnicí ≥ 300 m od staré vsi je zrušená, server takový cíl odmítne):
  - **na novou mapu** – hráč zvolí směr (8 šipek – jako v [návrhu války](war.md)); vedle mapy
    staré vsi vznikne nová mapa (nové sídlo s novou krajinou, poloha v mřížce světa vedle staré –
    první kus mřížky map, na kterou naváže válka). ~~Cesta trvá **1–3 herní dny** podle terénu
    (návrh Clauda – jako ve válce)~~ – nově jde **tempem výprav** jako všechny cesty mezi vsemi
    ([cesty](travel.md); Martin 5. 12. 2026: „ano, zpomal i zásilky a stěhování“), pak hráč na nové
    krajině umístí první zemnici.
- **Co si vezmou, odejdou-li všichni: úplně vše** (Martin 25. 11. 2026 na otázku, jestli mají mince
  a zbroj opuštěné vsi odejít s lidmi, nebo zůstat jako ostatní zásoby: „**Pokud se lidéí někam
  stěhují, berou si úplně vše. Jaký by to jinak dávalo smysl?**“). Dřív (návrh Clauda) platilo i pro
  celou ves, co níž pro část lidí, a většina zásob zůstala v opuštěné vsi. Podrobnosti návrh Clauda:
  - **Bez meze nosnosti a bez 25 kg na člověka:** všechno jídlo a osivo – i rezerva osiva s lhůtou
    osiva zakladatelů a co ves na útěku ukryla v lese –, snopy (nesou se nevymlácené i s prací
    výmlatu, ves je vymlátí na novém místě), seno a sláma, nástroje domácností, dřevěné nářadí
    a rádla, keramika, hřivny, železná houba a uhlí u kováře, kůže, kožešiny, med a vosk (i várky
    v práci). Nové zboží (mince, zbroj) jde s nimi stejně.
  - **Všechna zvířata a vozy:** stáda i s mláďaty, voli i telata ve výcviku, koně i hříbata, vozy
    i bez volů a i ty, které jsou právě s výpravou.
  - **Klády a kámen** (Martin 26. 11. 2026 – „ok“ na otázku, jestli 30 klád a hromadu kamene
    u staveniště vzít s sebou): všechny volné klády a všechen kámen z hromad; co už má rozestavěná
    stavba, zůstane jí. Na cestě klády nehnijí (ves na cestě se nesimuluje – jako ostatní zásoby).
    V nové vsi leží na hromadě klád a hromadě kamene tam, kam se skládá dovezené zboží – u cesty
    nejblíž dvorci, bez cesty u staveniště první zemnice; první zemnice bere nejdřív celé klády
    z hromady jako každá stavba (umístění návrh Clauda).
  - **Zůstane jen to, co nejde odnést:** stavby (i rozestavěné, i s materiálem, který už mají),
    pole, sad, hřbitov a jiné hromady materiálu u těžby a u dílen – ruda, hlína, klády tesaře a uhlí
    v milířích –, med v nevybraných brtích (je v krajině) a nesklizená úroda. Dílna v nové vsi
    začíná se svou dávkou suroviny jako každá nová dílna.
  - **Osivem**, které nová ves nesní, je celá rezerva osiva vsi; nestačí-li na půl roční potřeby,
    doplní se do ní ze zrna osivo na první osev jako níž (jídlo na 180 dní má přednost). Zásobu
    uzeného z porážky 1. 11. má nová ves dál zvlášť a jí ji rovným dílem.
  - **Nová ves** má všechno od založení, ves na cestě vše nese s sebou (cestou nejí, jako dosud).
    Zvířata, pro která ještě nestojí ohrada, čekají **bez ohrady** jako voli z vozu – voli přejdou
    do hotových ohrad volů, kolik se do nich vejde, koně do ohrad koní; horní lišta je počítá.
  - **Stará ves:** nezbude v ní žádná zásoba, obilné jámy a ohrady jsou prázdné.
- **Co si vezmou, odejde-li jen část** (i se synem vojvody; návrh Clauda): jídlo, které unesou –
  **≈ 25 kg na člověka od 7 let** (obilí, maso, sýr, luštěniny, ovoce podle zásob, nejvýš poměrný
  díl zásob vsi podle počtu lidí), a **poměrný díl stád** (ovce, kozy, prasata, krávy; voli a ohrady
  zůstávají ve staré vsi – kromě vozu s voly, viz níž Vůz při odchodu). Klády, nástroje a keramika
  zůstanou – žije se v ní dál.
- **Osivo na první osev** (Martin 27. 10. 2026: „ok, jak navrhuješ“; pravidla a čísla návrh
  Clauda – [pole](fields.md), Osivo pro ves bez zásob): k jídlu si vezmou osivo – **půl roční
  potřeby** odcházejících (jako nová ves), jen ze svého dílu zásob obilí (mateřská ves nepřijde
  o víc než o poměrný díl; osivo, které má jen na setí, mezi něj nepatří). Osivo mají napřed:
  **20 kg na nosiče navíc** k jídlu; osivo na voze nad to jen z místa, které zbude po jídle na
  **180 dní** (jídlo má přednost – návrh Clauda). Poměrný díl je ze zásob bez rezervy osiva
  mateřské vsi. Nová ves ho nesní (ani na
  cestě) a zaseje ho do 1. 6.; co chybí, ves nekoupí (od 23. 11. 2026 nejsou smyšlení sousedé – markets.md, plán 1).
- **Vůz při odchodu** (Martin 20. 10. 2026 k návrhu nových nákladů vozů – [vozy](wagons.md), Co se
  vozí a na čem: „**Ano, udělej to jak říkáš**“; podrobnosti rozhodnutí Clauda): odcházející si
  vezmou **volný vůz s voly** – vůz doma (ne na výpravě) a vycvičené voly pro něj (čtyřkolák pár,
  dvoukolák jeden), bez kterých ves udrží páry k rádlům, které má (odchází-li celá ves, vezme si
  všechny vozy i voly – Co si vezmou, odejdou-li všichni). Napřed čtyřkolák (uveze víc), pak
  dvoukolák, nejmladší vůz; voli s nejdelší zbývající službou (`leavingCart` v `carts.ts`). S vozem
  **unesou víc jídla** – navíc náklad vozu (dvoukolák 400 kg, čtyřkolák 800 kg), pořád nejvýš
  poměrný díl zásob vsi. V nové
  vsi je vůz její; voli čekají **bez ohrady** (`VillageState.looseOxen` – seno žerou jako voli v ohradě a 1. 3. při nedostatku sena
  uhynou nebo zeslábnou stejně; opraveno 26. 11. 2026) a s **hotovou ohradou volů** do ní přejdou (do míst všech ohrad volů; kdo mezitím
  doslouží, jde na maso). Vůz bez ohrady volů nejezdí (nemá odkud). Ves na cestě vůz a voly nese
  s sebou. Popisek tlačítek odchodu ukáže vůz (ikona vozu a druh); u celé vsi počet zvířat a vozů
  a řádek „Celá ves – berou si úplně vše“.
- Nová ves začíná jako při založení: lidé bydlí na staveništi první zemnice, dokud ji nepostaví;
  další domy staví hráč jako vždy. Jméno navrhne hra (`suggestVillageName`), jde přejmenovat.
- **Stará ves zůstane** (Martin), i když v ní zbude jen málo lidí; když odejdou všichni, stará
  ves je opuštěná (nevymřelá – kronika „ves opuštěna“), dál se nesimuluje a její domy se
  rozpadají; žádná zásoba v ní nezbude (Co si vezmou, odejdou-li všichni).

## Víc vsí jednoho hráče

- Hráč (hlava rodu) má víc vsí – **každou na vlastní mapě** (sídle): sídlo má nejvýš jednu ves
  (Martin 1. 11. 2026: „Jedna ves, jedna mapa“; hlídá i unikátní index v databázi). Stará ves po
  odchodu všech zůstane opuštěná na své mapě – i tak je to ta jediná ves mapy. **Jméno vsi v horní liště** je přepínač – seznam vsí (jméno,
  lidé), klik přepne pohled na jinou ves (na jiné mapě se načte její krajina). Přejmenování
  zůstane u jména vybrané vsi (jako dnes – návrh Clauda: dvojklik nebo ikona).
- Každá ves se simuluje sama (stejná pravidla, vlastní zásoby, práce a lidé); vsi spolu zatím
  nic nesdílejí.
- **Konec hry**, až vymřou **všechny** vsi hráče (už dnes – `isGameOver`).
- Upozornění z jiné vsi (hlad, vymírání) se ukážou i při pohledu na jinou ves – krátký řádek se
  jménem vsi (návrh Clauda).

## Co hráč vidí

- Tlačítka v panelu výběru: Odejít (Přestěhovat zaniklo – demolition.md) (ikony, popisek s cenou / počtem lidí – jako
  v 0 A.D.).
- Při přestěhování: staveniště nového domu, obyvatelé chodí stavět; po dostavění se přestěhují.
- Při odchodu: lidé odejdou ke kraji mapy (směr), mapa nové vsi se načte.
- Přepínač vsí v horní liště.

## Rozhodnutí

| Rozhodnutí                                                                                                | Kdo                                               |
| --------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Přestěhování domácnosti: obyvatelé postaví nový dům jinde, starý zůstane prázdný                          | Martin                                            |
| Výběr víc / všech obydlí, vyvedení lidí do nové vsi na nové mapě (původně i na stejné)                    | Martin                                            |
| Jedna ves, jedna mapa – odchod jen na novou mapu, sídlo má nejvýš jednu ves                               | Martin (1. 11. 2026)                              |
| Při odchodu části lidí stará ves zůstane – hráč má víc vsí                                                | Martin                                            |
| Přestěhování bez lidí k osídlení, bydlí ve starém do dostavění; Ctrl/Shift + klik, Ctrl + A               | návrh Clauda                                      |
| ~~Nová ves ≥ 300 m od staré na téže mapě~~ (zrušeno 1. 11.); nová mapa vedle staré, ~~cesta 1–3 dny~~     | návrh Clauda                                      |
| Cesta na novou mapu tempem výprav – jen od dvorce ke kraji staré mapy, po stezce rychleji                 | Martin (5. 12. 2026), podrobnosti návrh Clauda    |
| Odejdou-li všichni, berou si úplně vše: jídlo, osivo, výrobky, všechna zvířata a vozy                     | Martin (25. 11. 2026), podrobnosti návrh Clauda   |
| Odejdou-li všichni, berou i klády a kámen; v nové vsi na hromadě u cesty nebo u první zemnice             | Martin (26. 11. 2026), umístění návrh Clauda      |
| Po odchodu všech zůstane jen, co nejde odnést: stavby, pole a suroviny u dílen                            | návrh Clauda                                      |
| Odejde-li jen část: 25 kg jídla na člověka od 7 let a poměrný díl stád; klády a výrobky zůstanou          | návrh Clauda                                      |
| Přepínač vsí jménem v horní liště; upozornění z jiných vsí se jménem                                      | návrh Clauda                                      |
| Ves má vlastní id, nová mapa = sídlo s polohou v mřížce (víc vsí na sídle zrušeno 1. 11.)                 | návrh Clauda                                      |
| Vybraná ves v cookie; ves na jiné mapě se přepne novým načtením                                           | návrh Clauda                                      |
| Typ nového domu dvěma tlačítky v panelu (zemnice, polozemnice); Ctrl + A jen hotová obydlí                | návrh Clauda                                      |
| Odchod: odejdou celé domácnosti, všichni bydlí na staveništi první zemnice, opuštěná ves se nesimuluje    | návrh Clauda                                      |
| ~~Vsi na téže mapě: přehled cizích staveb, půdy, pasek a vyhrazených stromů~~ (zrušeno 1. 11.)            | návrh Clauda                                      |
| Mřížka map každého hráče zvlášť, sídelní sídlo v (0, 0); ~~cesta 1–3 dny podle vzdálenosti ke kraji~~     | návrh Clauda                                      |
| Vlastní ves v sousední mapě nahradí souseda bez simulace – tím směrem se neodchází ani neobchoduje        | návrh Clauda                                      |
| Odcházející si vezmou volný vůz s voly a víc jídla                                                        | návrh Clauda, Martin („Ano, udělej to jak říkáš“) |
| Volný vůz = voli nad páry k rádlům (celá ves bere všechny); napřed čtyřkolák; voli v nové vsi bez ohrady  | návrh Clauda                                      |
| Osivo na první osev: půl roční potřeby, ze svého dílu zásob, 20 kg na nosiče, na voze po jídle na 180 dní | Martin (27. 10. 2026), čísla návrh Clauda         |

## Na stavitelích

- **Jedna ves, jedna mapa** (Martin 1. 11. 2026): sídlo (settlement) má nejvýš jednu ves –
  unikátní index `village_settlement_uq` (migrace `0011`), port úložiště vsí zakládá jen
  `create` (sídlo s vsí → null) a `addOnce` (schránka správce; sídlo s jinou vsí → null). Nová
  mapa = nové sídlo s polohou v mřížce světa (sloupec a řádek). Archivované sídlo si svou ves
  nechá – nové sídlo po restartu má nové id; ves na cestě i opuštěná ves jsou tou jedinou vsí
  své mapy. Převod dat nebyl potřeba (v databázi měla každá mapa jen jednu ves).
- Odchod jinam na stejné mapě (fáze 3), vývojová druhá ves na téže mapě, 300 m mezi vsemi
  (`NEW_VILLAGE_MIN_DISTANCE_M`, `villages-apart.ts`), `foundAnotherVillage` a dopočet sousedů
  téže mapy (`neighboursOf` v `updateVillage`) jsou pryč. Přehled vsí téže mapy
  (`NeighbourSnapshot`, `neighbourhood.ts`, scéna `neighbour-villages.ts`) se už nesestavuje při
  dopočtu – zbylé čtení `state.neighbours` je mrtvé a odstraní se zvlášť.
- Pořadí: (1) přestěhování domácnosti a výběr víc obydlí, (2) víc vsí a přepínač, (3) odchod na
  stejnou mapu, (4) odchod na novou mapu s mřížkou světa.

### Stav fází

1. **Přestěhování domácnosti a výběr víc obydlí – hotovo.** Jádro `relocation.ts` a akce
   `startRelocation` (`actions.ts`; od 8. 11. 2026 `startReplacement` správce), zrušení `cancelConstruction` (`cancel-construction.ts`), panel
   výběru (`RelocationControls.tsx`; use-case `relocate-household.ts` a tlačítka Přestěhovat zanikly 8. 11. 2026), výběr víc obydlí `village-selection.ts`.
2. **Víc vsí a přepínač – hotovo.** Migrace `0005_multi_village`, use-casy podle id vsi,
   `player-villages.ts`, přepínač `VillageSwitcher.tsx` (vývojová druhá ves na téže mapě – zrušeno
   1. 11. 2026, jedna ves, jedna mapa).
3. **Odchod na stejnou mapu – hotovo, zrušeno 1. 11. 2026** (jedna ves, jedna mapa). Jádro `departure.ts` (`departVillage`, `leavingFood`,
   `abandonedVillageAt`), vsi na téže mapě `neighbourhood.ts` (`neighbourSnapshot`,
   `withNeighbours`), use-case `leaveVillage` (`leave-village.ts`), růžice odchodu v panelu
   (`LeaveControls`, `LeaveCompass` v `RelocationControls.tsx`), stavby jiné vsi ve scéně
   (`lib/scene/neighbour-villages.ts`).
4. **Odchod na novou mapu – hotovo.** Mřížka `world-grid.ts`, migrace `0006_grid_per_player`,
   `SettlementRepository.assignWorldCell`, ves na cestě (`travellingVillage`, `settleJourney`),
   řádek lidí na cestě (`JourneyBanner`).

### Rozhodnutí fází 1 a 2 (návrh Clauda)

- **Schéma – nejmenší změna:** ves dostala vlastní `id` (UUID, primární klíč), `settlement_id`
  zůstal jen cizím klíčem s indexem – víc vsí na téže mapě bylo víc vsí jednoho sídla (do 1. 11.
  2026; od té doby unikátní index – jedna ves, jedna mapa; krajina,
  seed a verze vrstev patří sídlu, nekopírují se do vsí). Nová mapa je nové sídlo hráče
  (`is_seat` false) se sloupci `grid_x` (sloupec) a `grid_y` (řádek) mřížky světa; na políčku
  leží nejvýš jedno aktivní sídlo (unikátní index přes všechny hráče – svět je jeden, war.md).
  Sídelní sídla z doby před mřížkou polohu nemají (null). Nesahal jsem na vazalství ani na
  oddělenou tabulku map – sídlo už mapou je.
- **Ves sídla** se zakládá atomicky (`create` zamkne řádek sídla) – souběžná založení první
  zemnice dál založí jedinou ves. (Další ves sídla přidávalo `add` – zrušeno 1. 11. 2026.)
- **Akce podle id vsi:** každá server action nese `villageId` a server ověří, že ves leží
  v aktivním sídle hráče (`findPlayerVillage`). Konec hry a restart už šly přes všechna sídla;
  `dynastyStatus` teď prochází i všechny vsi každého sídla.
- **Výběr vsi se pamatuje v cookie** (ne v query parametru): adresa zůstane `/game`, výběr vydrží
  i po zavření prohlížeče a cizí nebo archivovaná ves se tiše vrátí na první ves hráče. Cookie
  zapisuje prohlížeč – zápis v server action by Next.js odpověděl novým vykreslením stránky. Ves na
  jiné mapě načte stránku znovu s její krajinou (jedna ves, jedna mapa – jiná ves na téže mapě
  není).
- **Přepínač:** klik na jméno otevře seznam vsí (jméno a lidé, vymřelá zašedlá), přejmenování
  dvojklikem na jméno nebo tužkou vedle něj. Upozornění z jiné vsi: hlad, umírání hladem
  a vymření – řádek „Jméno: text“, jen když nově vznikne.
- **Přestěhování je běžná stavba obydlí** s vazbou na domácnost (`relocates`), ne nový druh
  stavby – staveniště, stavitelé, rozdělení práce a scéna fungují beze změny. Nový dům dostane
  nové id, po dostavění se do něj přestěhují všichni z domácnosti (`Person.dwellingId`), starý
  dům zůstane prázdný se svým id (dým, zvířata a slepice jdou za obyvateli samy).
- Domácnost, která si staví nový dům, **starý nepřestavuje** a druhé stěhování nezačne;
  přestavovaný dům se stěhovat nemůže. Zanikne-li domácnost během stavby (vymře, sloučí se
  k sousedům), nový dům zůstane prázdný a osídlí ho jako každé prázdné obydlí.
- **Zrušení** vrátí na hromadu klády vzaté z hromady i už skácené stromy, bez části dřeva
  zabudované podle odvedené práce (obecné pravidlo: population.md – Zrušení rozestavěné
  stavby); odvedená práce a odstraněné překážky staveniště propadnou.
- **Typ nového domu** volí hráč dvěma tlačítky v panelu výběru (ikona zemnice a polozemnice,
  v popisku práce a dřevo, chybějící červeně). U víc domácností se nové domy umisťují postupně
  – po umístění jednoho hned běží umisťování dalšího (jako Shift + klik), Esc zbytek zruší.
- **Výběr víc obydlí:** Ctrl (Cmd) / Shift + klik obydlí přidá nebo ubere, na prázdné zemi
  výběr nechá, jiný cíl než obydlí (úsek cesty mezi domy, pole) vybraná obydlí nezruší – bez
  vybraných obydlí se vybere sám (víc najednou jde vybrat jen obydlí). Ctrl + A
  vybere jen hotová obydlí – na staveništi ještě nikdo nebydlí; při umisťování nic.
- **Pohled na ves dopočítá všechny vsi hráče** (přepínač ukazuje aktuální lidi, konec hry až po
  vymření všech) – při desítkách vsí to bude chtít lehčí seznam bez dopočtu.
- ~~**Vývojová druhá ves**~~ (dev mód, tlačítko vedle šipek času: nová ves se 4 lidmi na téže
  mapě – jen pro vyzkoušení přepínače) – **zrušená 1. 11. 2026** (jedna ves, jedna mapa; návrh
  Clauda: tlačítko pryč, ne na novou mapu – byla jen náhradou, dokud odchod nebyl, a odchod na
  novou mapu přepínač vyzkouší sám; e2e přepínače si druhou ves na mapě vedle zapíše rovnou do
  databáze).

### Rozhodnutí fází 3 a 4 (návrh Clauda)

- **Kdo odchází:** celé domácnosti vybraných obydlí – všichni jejich lidé i s manžely a dětmi.
  Rodiče, kteří zůstali (nebo zemřeli), jdou s nimi jako předci v rodokmenu nové vsi – na
  příbuzenství do bratranců stačí rodiče osadníků; dcery vdané pryč, které jsou osadníkům blízké,
  také. Ve staré vsi zůstanou odešlí v rodokmenu, jsou-li rodičem někoho, kdo zůstal; na novou
  mapu i jako odešlí ve směru (`emigrants` – war.md, příbuzní ve vsi tím směrem). Manžel, který
  zůstal v jiném domě, ovdoví. Domácnost, která si staví nový dům, odejít nemůže (nejdřív zrušit
  stěhování); přestavovaný dům odejít smí – přestavba prázdného domu se sama opustí.
- **Co si vezmou** (odejde-li jen část – celá ves bere od 25. 11. 2026 úplně vše, Odchod do nové
  vsi): 25 kg na člověka od 7 let, nejvýš poměrný díl zásob podle počtu lidí; když neunesou celý
  díl, berou ze všech zásob (obilí, maso, sýr, luštěniny, ovoce) stejný podíl. Napřed osivo na první osev (viz výš) – obilí na jídlo je díl bez něj.
  Stáda: poměrný díl ovcí, koz, prasat a krav i letošních mláďat (počty smí být neceločíselné
  jako všude ve stádech); voli, ohrady, klády, nástroje a keramika zůstanou.
- **Nová ves** začíná jako při založení – všichni osadníci jsou jedna domácnost na staveništi
  první zemnice (dvorec vojvody), rodiny se rozejdou do dalších domů podle běžných pravidel
  osídlení, až je hráč postaví. Id lidí zůstanou ze staré vsi (nová ves čísluje za nimi).
- **Opuštěná ves** (odešli všichni a vzali si úplně vše – Martin 25. 11. 2026, Odchod do nové vsi):
  bez zásob, zvířat, vozů, klád a kamene; zůstanou stavby, pole a suroviny u dílen (návrh
  Clauda). Kronika „ves opuštěna“, dál se nesimuluje (jako vymřelá), akce v ní nejdou. Ves opuštěná
  a ves na cestě z doby před 25. 11. 2026 zůstanou, jak jsou – nic se zpětně nepřidá. Rozpad bez
  simulace – pohled spočítá domy ke dni (`abandonedVillageAt`): každé obydlí ztrácí stav podílem prázdného obydlí (`emptyLifespanYears`) ode dne odchodu, na
  nule se zřítí a zbude jáma, která `RUIN_YEARS` zarůstá; pole leží ladem. Konec hry počítá
  opuštěnou ves jako mrtvou (hra končí, když žádná ves nežije – ves na cestě žije).
- ~~**Vsi na téže mapě o sobě vědí**~~ (zrušeno 1. 11. 2026 – jedna ves, jedna mapa) přes přehled (`NeighbourSnapshot`), který se sestaví při
  každém dopočtu (`updateVillage`) a pohledu z uložených vsí mapy a **neukládá se**: stavby
  (obydlí, rozestavěná obydlí, modly, svatyně) a políčka (pole, sady, hřbitovy, ohrady, les vsi,
  pozemky). Kontroly umístění na serveru i v prohlížeči je znají jako cizí půdu („Tady hospodaří
  jiná ves.“), pole na cizí pole nenavazují. Odstraněné a pokácené překážky druhé vsi platí i tady
  (paseky ve scéně, kácení je nebere) a stromy, které si vyhradily její stavby, nikdo jiný
  nekácí. Simulace jedné vsi tak závisí i na tom, kdy se druhá naposledy uložila – výsledek
  dopočtu po kouscích už není úplně stejný, přijatelné. Vsi se načítají jen tehdy, když na mapě
  jiná ves je (levný otisk napřed).
- ~~**Scéna** kreslí stavby jiné vsi~~ (zrušeno 1. 11. 2026) s vlastními (id posunutá o 10 000 000 × pořadí vsi) – jen
  pohled, bez lidí, práce a stád té vsi; vybrat je nejde (klik na ně jako na prázdnou zem).
  Minimapa je ukazuje taky.
- ~~**Odchod na téže mapě**~~ – **zrušen 1. 11. 2026** (Martin: „Jedna ves, jedna mapa“): růžice
  v panelu má jen 8 směrů na novou mapu (uprostřed nic), cíl `here` server odmítne („Odejít jde
  jen na novou mapu.“). Dřív: hráč umístil první zemnici nejméně 300 m od staveb všech vsí mapy
  a ves se hned založila.
- **Mřížka map je zatím každého hráče zvlášť** (unikátní políčko na hráče, ne na svět): sídelní
  sídlo dostane s prvním odchodem na novou mapu polohu (0, 0), nová mapa leží o políčko vedle ve
  směru šipky (sever +y, východ +x – jako osa krajiny). Sdílený svět všech hráčů chce návrh, kde
  noví hráči v mřížce začínají – do té doby mají hráči každý svůj kus světa. Políčko vlastního
  sídla bez vsi se použije znovu; sídlo s vsí (i opuštěnou) ne – tím směrem leží vlastní ves.
- **Cesta na novou mapu:** ~~1–3 herní dny podle vzdálenosti od dvorce ke kraji mapy ve směru
  (každých 400 m den), po hotové zemské stezce tím směrem 1 den~~ – nově **tempem výprav**
  ([cesty](travel.md) – Pravidla 1 a 2; Martin 5. 12. 2026: „ano, zpomal i zásilky a stěhování“).
  Podrobnosti návrh Clauda (plán 2026-12-05-travel-tempo – Návrh Clauda 6): jen od dvorce ke kraji
  staré mapy ve směru – po hotové zemské stezce tím směrem její délka tempem vyšlapané cesty, jinak
  vzdálenost ke kraji tempem louky; dny nahoru na celé, nejméně 1 (dvorec 900 m od kraje ≈ 3 dny,
  po stezce 1 100 m ≈ 3 dny – dřív 3 a 1). Na nové mapě lidé zemnici umístí, kde chtějí – bez dní
  navíc. Cestu kreslí scéna staré mapy z registru cest jako ostatní cesty mezi vsemi. Ves na cestě
  se nesimuluje (lidé
  nestárnou ani nejí – pár dní); v přepínači je s poznámkou „na cestě“, po přepnutí se načte nová
  mapa s řádkem „Lidé jsou na cestě…“. Po příjezdu nabídka staveb ukáže jen zemnici a její
  umístění ves založí (`settleJourney`).
- **Sousedé pro obchod:** smyšlení sousedé zanikli (23. 11. 2026, markets.md – plán 1); vlastní ves na sousední mapě je skutečný soused, obchod s ní přijde s plánem 2. Růžice odchodu tím směrem je zašedlá se jménem vlastní
  vsi.
- **Dvorec na pozemku dvou políček** – prohlížeč při kontrole umístění dvůr dvorce teď zná taky
  (dřív ho vynechal a stavbu ve dvoře odmítl až server).

### Připraveno pro fáze 3 a 4 (stav po fázi 2)

- `foundAnotherVillage` (další ves téhož sídla, první zemnice nejméně 300 m od staveb ostatních
  – `villages-apart.ts`, `NEW_VILLAGE_MIN_DISTANCE_M`; vše zrušeno 1. 11. 2026) – fáze 3 doplní umístění první zemnice
  hráčem, přesun vybraných domácností a jídla s sebou a kroniku „ves opuštěna“.
- `SettlementRepository.create` s polohou v mřížce (políčko jedno na svět) – fáze 4 ještě musí
  přidělit polohu sídelnímu sídlu (dnes null) při prvním odchodu a vybrat sousední políčko
  podle směru.
- Tlačítko **Odejít** je v panelu výběru (jednoho i víc obydlí) zatím zašedlé.
- ~~**Otevřené pro fázi 3:**~~ (zrušeno 1. 11. 2026 – jedna ves, jedna mapa) vsi na téže mapě o sobě nevědí – scéna kreslí jen vybranou ves,
  kontroly umístění neznají stavby druhé vsi a obě můžou kácet tytéž stromy (vrstva překážek je
  krajiny, změny má každá ves zvlášť). Do odchodu na stejnou mapu je drží od sebe jen 300 m.
  (Vyřešeno ve fázi 3 – viz výše.)

### Otevřené po fázích 3 a 4

- **Voli bez ohrady a seno (opraveno 26. 11. 2026):** voli bez ohrady (`looseOxen`) dřív seno nežrali – `feedHay` je nepočítal –, takže je nová ves krmila zadarmo. Teď žerou stejnou denní dávku jako voli v ohradě (`hayFedOxen`), počítají se do rezervy sena při porážce stád a 1. 3. při nedostatku sena uhynou (nejmladší napřed) nebo zeslábnou jako voli v ohradě.
- ~~**Hromady klád a kamene při odchodu celé vsi**~~ – rozhodnuto 26. 11. 2026 (Martin: „ok“): berou je s sebou (Co si vezmou, odejdou-li všichni). Plán 4 obchodu (26. 11. 2026) k tomu mince a zbroj přidal mezi zásoby, které odchod celé vsi bere.
- **Nová ves na stezce** (plán 4 obchodu, 26. 11. 2026): syn i hráč smějí založit ves na mapě se stezkou bez řeky, kam jezdí cizí kupci ([obchod](markets.md), Rozhodnutí plánu 4, bod 11).
- Celá ves při odchodu nevyráží, dokud je výprava na trhu (návrh Clauda; precedens expeditions.md –
  „Kdo je na výpravě, ze vsi neodejde“) – zboží trhu by jinak propadlo staré vsi.
- Přesun zásob a lidí mezi vlastními vsemi a obchod s nimi (dnes ne-cíl).
- Sdílený svět všech hráčů v jedné mřížce (rozmístění nových hráčů, NPC vojvodové na volných
  políčkách).
- ~~Lidé při odchodu ve scéně neodcházejí ke kraji mapy~~ – od 6. 12. 2026 (plán
  2026-12-05-travel-tempo – Úloha 10) odcházejí ve scéně staré mapy od branky dvorce po stezce ke
  kraji mapy ve směru odchodu, v čase cesty (noha stěhování v registru cest –
  [scéna vsi](../code/scene-village.md) – Cesty mezi vsemi ve scéně). Na místo nové vsi ve scéně
  nové mapy dál nepřicházejí (zatím jen kronika a řádek) – návrh „Co hráč vidí“ to chce.
