# Rodokmen a strom vazalů

Stav: **zadání a rozsah schválil Martin 12. 12. 2026** (citace níž). Co není výslovně Martinovo,
je návrh Clauda. Plán implementace:
[2026-12-12-family-tree.md](../superpowers/plans/2026-12-12-family-tree.md).

Navazuje na [vojvodovu rodinu](lord.md) (Rod vojvody, Manželky), [seniorát](seniorate.md)
(Nástupnictví hráče – kdo je hráčovým mužem), [příbuzenství](kinship.md) a
[vazalství](vassalage.md) (Síť dohod; Přehled pána – rodokmen a strom pod sebou).

## Zadání (Martin 12. 12. 2026)

- „**Prosím tě, rod udělej jako rodový strom. A vazaly udělej zvlášť také jako strom**“.
- Na návrh rozsahu rodokmenu (oddíl [Rod – rodokmen](#rod--rodokmen)): „**Zatím jenom tak jak
  navrhuješ**“. Návrh zněl: **kmen** = hlavy rodu (hráčovi muži) od zakladatele po dnešního,
  jeden pod druhým, u každého jméno a roky vlády; **dnešní generace** = všichni žijící členové
  rodu – dnešní hlava rodu, jeho manželka, děti a sourozenci – s portrétem, věkem a vsí, kde žije;
  **zemřelí, kteří nevládli** (sourozenci a děti dávných hlav rodu), ve stromu nejsou. Náčrt:

  ```
  Zakladatel (500–531)
    └ Bořivoj (531–558)
        └ …
            └ Vratislav (dnes) ── manželka
                 ├ syn, 14 let, Vlkov
                 ├ dcera, 9 let, Vlkov
                 └ bratr, 30 let, Lhota
  ```

- Na otázku, zda strom vazalů celý oběma směry: „**Celý strom – časem se to v politických
  jednáních bude hodit**“.
- Rozhraní jako v 0 A.D.: bez popisků, ikony, portréty a čísla; slova jen v popiscích (Tooltip).

## Proč

Za rok hraní se vystřídá kolem 40 generací – skutečnou postavou hráče je rod. Dnes rod nevidí,
odkud přišel: hlavy rodu, které už zemřely, si hra nikde nepamatuje (ves zná jen své vojvody)
a záložka „Rod a vazalové“ ukazuje jen řadu žijících mužů rodu od 16 let. Vazalové jsou
v téže záložce jako seznam přímých pánů a strom pod hráčem jen do šesti pater – výš nad své pány
hráč nevidí vůbec.

## Cíle, ne-cíle

- **Cíl:** rod jako rodový strom – kmen hlav rodu a dnešní generace (Martin).
- **Cíl:** vazalové zvlášť, také jako strom – celý nahoru i dolů (Martin).
- **Ne-cíl:** zemřelí, kteří nevládli (Martin – nejsou ve stromu); vnuci, strýcové a bratranci
  (nejsou v rozsahu, který Martin schválil – viz [Otevřené otázky](#otevřené-otázky), 1).
- **Ne-cíl:** nové akce. Strom jen ukazuje; akce nad rody zůstávají, jaké jsou dnes.

## Záložky knihy – Rod a Vazalové (návrh Clauda)

Dnešní záložka knihy „Rod a vazalové“ se rozdělí na dvě:

- **Rod** (prapor rodu, jako dnes): rodokmen, pečeť s počtem nástupnictví bez losu a Jídlo
  domény. Rodokmen nahradí dnešní řadu mužů rodu.
- **Vazalové** (štít, který dnes nese řádek Vazalové): nahoře strom vazalů (řádky Páni
  a Vazalové), pod ním dnešní řádky beze změny – Čekání na pána, Správci vsí, Spory, Jednání,
  Hráči, Pozvánky.

Počet vazalů a pečeť čekajících věcí (jednání, odvody, spory na tahu hráče) na jazýčku záložky
přejdou na Vazalové; klik na knihu s čekajícími věcmi otevře Vazalové; upozornění na jednání,
vazalství a spory otevřou Vazalové.

## Rod – rodokmen

### Kmen

- Hlavy rodu (hráčovi muži – [seniorát](seniorate.md), Nástupnictví hráče) od zakladatele po
  dnešního, jeden pod druhým (Martin). U každého **jméno a roky vlády** (Martin): roky jako čísla
  „531–558“, dnešní hlava „558–“; jméno v popisku. Hlava bez jména (hráč ji nepojmenoval) má jen
  roky.
- Hlavou rodu se stává ten, za koho hráč hraje dál po smrti předchozího – nejstarší syn, syn
  z losu, senior nebo vojvoda jiné vsi rodu ([seniorát](seniorate.md)). Rok vlády počíná dnem
  smrti předchozí hlavy a končí dnem její vlastní smrti (návrh Clauda). Hlava, která se jen
  přestěhovala do jiné vsi rodu, vládne dál – kmen se nemění.

### Dnešní generace

- **Dnešní hlava rodu, jeho manželka, děti a sourozenci** (Martin) – s portrétem podle věku
  a pohlaví, věkem a vsí, kde žije. Jméno, věk, ves a vztah („syn“, „sestra“, „manželka“)
  v popisku, např. „Bořivoj, syn, 14 let – Vlkov“.
- Uspořádání podle náčrtu: manželka vedle hlavy, pod hlavou děti od nejstaršího, pak sourozenci
  od nejstaršího (návrh Clauda – pořadí náčrtu).
- **Sourozenec** = má téhož otce nebo touž matku jako hlava rodu (i nevlastní – z vedlejší
  manželky otce). **Dítě** = otcem je hlava rodu. (Návrh Clauda podle [příbuzenství](kinship.md).)
- Klik na portrét přepne pohled na ves, kde člověk žije (jako dnes klik na muže rodu).
- Hlava rodu, která je právě na cestě do jiné vsi rodu (dosazení vojvody), je v kmeni; dnešní
  generace se ukáže, až dorazí.

### Příbuzní v jiné vsi rodu (návrh Clauda)

Sourozenec nebo dítě může žít v jiné vsi rodu – syn odešel založit novou ves, bratr byl dosazen
za vojvodu do vsi bez muže rodu, nebo hlava rodu sama odešla a sourozenci zůstali doma. Lidé si
při odchodu s osadníky nesou své příbuzné vazby, při dosazení vojvody se otec dosazeného
zapomene. Proto si nově:

- **ves zapamatuje, ze které vsi rodu vzešla** (založili ji osadníci z ní),
- **ves zapamatuje u dosazeného muže, kdo byl jeho otec a matka** ve vsi, odkud přišel.

Podle toho strom pozná sourozence a děti ve všech vsích rodu.

### Co strom nepozná

Vsi založené a muži dosazení **před zavedením rodokmenu** si odkud a po kom nepamatují – takový
sourozenec nebo syn v jiné vsi ve stromu chybí (návrh Clauda: dohledat to nejde). Svět se
spouští 1. 1. 2027, takže se to týká jen vývojových světů.

## Historie hlav rodu (návrh Clauda)

- Ves si pamatuje jen své vojvody; hlava rodu se ale může odstěhovat a po losu nastupuje
  i mladší syn, který vojvodou není. Proto si **rod** nově vede vlastní záznam hlav: jméno, den,
  kdy začal vládnout, a den smrti. Zapíše se při každém nástupnictví hráče, v témž okamžiku jako
  nástupnictví samo (nikdy dvakrát).
- **Rody, které hrají už dnes**, dostanou historii jednou, když se rodokmen poprvé otevře nebo
  když poprvé zemře hlava rodu: zemřelí vojvodové vsi, kde žije dnešní hlava; je-li ta ves vsí
  syna, i zemřelí vojvodové mateřské vsi do jejího založení. Co se zjistit nedá (hlava se
  odstěhovala po losu, vsi s jinou větví rodu), se vynechá – kmen začne později.

## Vazalové – strom vazalů

- **Nahoru:** páni hráčova rodu, jejich páni a tak dál až k rodům bez pána. **Dolů:** vazalové,
  jejich vazalové a tak dál až k rodům bez vazalů (Martin 12. 12. 2026: „Celý strom“). Bez meze
  pater i počtu – dnešní strom pod hráčem končí šestým patrem, ta mez zmizí.
- Rod smí mít víc pánů (vazalství je síť dvoustranných dohod) a kruhy přes víc rodů
  (A → B → C → A) jsou povolené ([vazalství](vassalage.md) – Síť dohod).
- **Rod pod dvěma rody stromu** (návrh Clauda): ukáže se pod každým ze svých pánů (každá dohoda
  je vidět), ale jeho páni nahoru, resp. vazalové dolů se rozvinou jen u prvního výskytu – nejblíž
  hráči. Další výskyt nese malou značku a popisek „Jeho vazalové jsou výš ve stromu“ (dolů), resp.
  „Jeho páni jsou výš ve stromu“ (nahoru). **Kruh** se ukáže jako rod se stejnou značkou a dál
  nepokračuje – i když se vrací k hráčovu rodu.
- Rod se může objevit nahoře i dole (kruh) – v každé polovině stromu se rozvine jednou.
- **U každého rodu jen veřejné údaje** ([vazalství](vassalage.md) – Přehled pána, Martin 2. 11.
  2026: „rodokmeny šlechty jsou prakticky veřejné“): hlava rodu (portrét, jméno), počet vsí, muži
  rodu od 16 let – jako dnes v řádku Hráči. U dohod pod hráčem zůstává, co ukazují dnes (podmínky,
  neplnění, hlad, štít); u přímých pánů a vazalů dnešní tlačítka dohody (Nové podmínky, Vypovědět,
  Odvody).
- **Akce nad rodem beze změny:** klik na rod ve stromu, se kterým hráč nemá přímou dohodu, ukáže
  tytéž akce jako dnes v řádku Hráči (Nabídnout a Požádat o vazalství, Blokovat, Opovědět válku)
  se stejnými důvody zašednutí.
- Strom vazalů se načítá jen pro rody, které v něm jsou.

## Rozhraní (jako v 0 A.D.)

- Bez popisků a průvodce: portréty, ikony a čísla; slova (jména, vztahy, roky v textu, důvody)
  jen v popiscích (`Tooltip`).
- **Rod:** kmen jako svislá řada malých portrétů hlav rodu s roky, spojená čarou; pod poslední
  hlavou (praporec) dnešní generace – manželka vedle, děti a sourozenci pod ním. Stolec seniora
  zůstává u toho, kdo ve stromu je.
- **Vazalové:** řádek Páni (praporec) – páni a jejich páni odsazení podle patra; řádek Vazalové
  (štít) – vazalové a jejich vazalové odsazení podle patra, jako dnes. Rod bez pána má v řádku
  Páni dnešní praporec „Nezávislý“.

## Otevřené otázky

1. **Strýcové, bratranci a senior.** Dnes záložka Rod ukazuje všechny muže rodu od 16 let
   – i strýce Soběslava, který je seniorem rodu (stolec), a bratrance ve Lhotě. Ve stromu podle
   schváleného rozsahu nebudou. Stačí strom, nebo má pod ním zůstat i řada všech mužů rodu jako
   dnes? (Návrh Clauda: stačí strom; stolec se ukáže, jen je-li senior ve stromu.)
2. **Vedlejší manželky.** Vratislav má hlavní manželku a dvě vedlejší. Mají být ve stromu všechny
   tři, nebo jen hlavní? (Návrh Clauda: všechny – jsou to žijící členky rodu; hlavní první.)
3. **Dcera provdaná pryč.** Vratislavova dcera Ludmila se provdala do sousední vsi na sever. Má
   ve stromu být? Hra o ní ví jen to, kam se provdala – věk ani zda žije. (Návrh Clauda: ne.)

## Rozhodnutí

| Rozhodnutí                                                                                       | Kdo                   |
| ------------------------------------------------------------------------------------------------ | --------------------- |
| Rod jako rodový strom, vazalové zvlášť jako strom                                                | Martin (12. 12. 2026) |
| Rozsah rodokmenu: kmen hlav rodu se jmény a roky, dnešní generace, bez zemřelých, kteří nevládli | Martin (12. 12. 2026) |
| Strom vazalů celý nahoru i dolů                                                                  | Martin (12. 12. 2026) |
| Dvě záložky Rod a Vazalové, co do které patří                                                    | návrh Clauda          |
| Historie hlav rodu v rodu, převod hrajících rodů z vojvodů vsi                                   | návrh Clauda          |
| Ves si pamatuje mateřskou ves a rodiče dosazeného muže                                           | návrh Clauda          |
| Rod pod dvěma rody stromu: pod každým, rozvinout jednou; kruh se zastaví                         | návrh Clauda          |
| Akce nad rody ve stromu jako dnes v řádku Hráči                                                  | návrh Clauda          |
