# Rodokmen a strom vazalů

Stav: **zadání a rozsah schválil Martin 12. 12. 2026** (citace níž). Co není výslovně Martinovo,
je návrh Clauda. Plán implementace:
[2026-12-12-family-tree.md](../superpowers/plans/2026-12-12-family-tree.md).

**Implementováno (12. 12. 2026).** Mapa kódu: strom rodu a historie hlav –
[village-people.md](../code/village-people.md) – Rodokmen; tabulka historie hlav –
[world.md](../code/world.md) – Rod; strom vazalů – [vassalage.md](../code/vassalage.md) – Strom
vazalů; záložky Rod a Vazalové – [web-ui.md](../code/web-ui.md) – Záložky Rod a Vazalové.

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

- **Změna rozsahu (Martin 12. 12. 2026):** na dotaz „ve stromu jsou všichni žijící členové rodu,
  každý na svém místě pod svým otcem; zemřelí, kteří nevládli, ve stromu nejsou, kromě případů,
  kdy přes ně vede cesta k někomu živému (zemřelý strýc jako zašedlé jméno, aby bratranec věděl,
  kam patří)“ Martin odpověděl „**Ano.**“ A dál: „**A sídla můžeš vynechat - jeden vojvoda může
  vládnout klidně ve 30 vesnicích a každý týden se nacházet v jiné**“.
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

- **Cíl:** rod jako rodový strom – kmen hlav rodu a všichni žijící členové rodu, každý pod svým
  otcem (Martin).
- **Cíl:** vazalové zvlášť, také jako strom – celý nahoru i dolů (Martin).
- **Ne-cíl:** zemřelí, kteří nevládli – ve stromu jen jako spojka k živým (Martin); ves, kde člověk
  žije (Martin – „sídla můžeš vynechat“).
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
- **Kmen je osou stromu** (Martin 12. 12. 2026 schválil náčrt „Děd (531–558) ├ Otec (558–590)
  │ └ Vratislav (dnes)“): hlavy rodu stojí ve stromu na svém místě pod svým otcem a nesou roky
  vlády. Hlava je ve stromu vždy, i když po ní nezůstal nikdo živý (bezdětný strýc, který vládl);
  hlava, o které vsi rodu nic nevědí (ves, kde vládla, už rodu nepatří), stojí v samostatné řadě
  nad stromem (návrh Clauda).

### Žijící členové rodu

- **Všichni žijící členové rodu, každý na svém místě pod svým otcem** (Martin): synové a dcery
  mužů rodu po meči – dnešní hlava, její děti a vnuci, sourozenci, strýcové a tety, bratranci
  a sestřenice, synovci… U každého **portrét podle věku a pohlaví a věk**; v popisku jméno,
  u hlav roky vlády. Vztah k dnešní hlavě („syn“, „bratranec“) se nepočítá ani neukazuje – Martin
  o něj nežádal (návrh Clauda). **Ves, kde žije, strom neukazuje** (Martin: „sídla můžeš
  vynechat“).
- **Zemřelí, kteří nevládli, ve stromu nejsou – kromě spojek** (Martin): zemřelý, přes kterého vede
  cesta k někomu živému (strýc bratrance), je ve stromu jako **zašedlé jméno**. Jméno spojky hra
  zná jen u pojmenovaných mužů rodu, které si pamatuje (zemřelí muži rodu se ořezávají, kronika
  vojvodů vsí); jinak je spojka bez jména (návrh Clauda).
- **Manželky:** u každého žijícího muže rodu ve stromu jeho manželky, hlavní první – jsou to
  členky rodu (návrh Clauda). Děti dcery rodu patří rodu jejího muže – ve stromu nejsou (strom je
  po otcích – Martin: „pod svým otcem“).
- Pořadí: děti pod otcem od nejstaršího (návrh Clauda).
- **Sourozenec** = má téhož otce nebo touž matku jako hlava rodu (i nevlastní – z vedlejší
  manželky otce); ve stromu stojí pod společným otcem. **Dítě** = otcem je muž rodu. (Návrh
  Clauda podle [příbuzenství](kinship.md).)
- Senior rodu je ve stromu – stolec seniora je u něj.
- Klik na portrét nikam nepřepíná (Martin: „sídla můžeš vynechat“ – návrh Clauda).
- Hlava rodu, která je právě na cestě do jiné vsi rodu (dosazení vojvody), by ve stromu vypadala
  jako zemřelá – rodokmen se ukáže, až dorazí (návrh Clauda).

### Příbuzní v jiné vsi rodu (návrh Clauda)

Člen rodu může žít v jiné vsi rodu – syn odešel založit novou ves, bratr byl dosazen
za vojvodu do vsi bez muže rodu, nebo hlava rodu sama odešla a sourozenci zůstali doma. Lidé si
při odchodu s osadníky nesou své příbuzné vazby, při dosazení vojvody se otec dosazeného
zapomene. Proto si nově:

- **ves zapamatuje, ze které vsi rodu vzešla** (založili ji osadníci z ní),
- **ves zapamatuje u dosazeného muže, kdo byl jeho otec a matka** ve vsi, odkud přišel.

Podle toho strom pozná, kdo je čí otec, ve všech vsích rodu. Zemřelé rodiče žijících si ves
pamatuje (příbuzenství – předkové), pojmenované zemřelé muže rodu jejich rod; z nich strom skládá
spojky.

### Co strom nepozná

Vsi založené a muži dosazení **před zavedením rodokmenu** si odkud a po kom nepamatují – takový
člen rodu v jiné vsi stojí ve stromu bez spojení s ostatními (vlastní větev nahoře) nebo chybí
(návrh Clauda: dohledat to nejde). Dcera zemřelého muže rodu, po kterém nezůstal žádný živý muž
rodu a jehož otec ani on nebyli vojvodou ani pojmenovaným zemřelým mužem rodu, se jako členka
rodu nepozná. Svět se
spouští 1. 1. 2027, takže se to týká jen vývojových světů.

## Historie hlav rodu (návrh Clauda)

- Ves si pamatuje jen své vojvody; hlava rodu se ale může odstěhovat a po losu nastupuje
  i mladší syn, který vojvodou není. Proto si **rod** nově vede vlastní záznam hlav: jméno, den,
  kdy začal vládnout, a den smrti – a **kdo to byl** (ves a člověk v ní v den nástupu; podle toho
  ho strom najde i po stěhování). Zapíše se při každém nástupnictví hráče, v témž okamžiku jako
  nástupnictví samo (nikdy dvakrát).
- **Rody, které hrají už dnes**, dostanou historii jednou, když se rodokmen poprvé otevře nebo
  když poprvé zemře hlava rodu: zemřelí vojvodové vsi, kde žije dnešní hlava; je-li ta ves vsí
  syna, i zemřelí vojvodové mateřské vsi do jejího založení. Co se zjistit nedá (hlava se
  odstěhovala po losu, vsi s jinou větví rodu), se vynechá – kmen začne později.
- Rodokmen se skládá ze **všech vsí rodu**, ale jen když hráč otevře záložku Rod (ne při každé
  události) – jinak by chyběly dcery zemřelých mužů rodu ve vsi, kde muž rodu nežije (návrh Clauda).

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

- Bez popisků a průvodce: portréty, ikony a čísla; slova (jména, roky v textu, důvody) jen
  v popiscích (`Tooltip`).
- **Rod:** strom rodu po otcích, jehož osou je kmen – hlavy rodu s roky vlády; žijící portrét
  a věk, manželky vedle muže, spojky zašedlé, bez vsí. Hlavy, které strom nezná, v řadě nad
  stromem. Dnešní hlava s praporcem, senior se stolcem.
- **Vazalové:** řádek Páni (praporec) – páni a jejich páni odsazení podle patra; řádek Vazalové
  (štít) – vazalové a jejich vazalové odsazení podle patra, jako dnes. Rod bez pána má v řádku
  Páni dnešní praporec „Nezávislý“.

## Otevřené otázky

Žádné – otázka strýců, bratranců a seniora je rozhodnutá (Martin 12. 12. 2026, viz Rozhodnutí).

## Rozhodnutí

| Rozhodnutí                                                                                        | Kdo                   |
| ------------------------------------------------------------------------------------------------- | --------------------- |
| Rod jako rodový strom, vazalové zvlášť jako strom                                                 | Martin (12. 12. 2026) |
| Rozsah rodokmenu: kmen hlav rodu se jmény a roky, dnešní generace, bez zemřelých, kteří nevládli  | Martin (12. 12. 2026) |
| Ve stromu všichni žijící členové rodu pod svým otcem; zemřelí nevládnoucí jen jako spojka k živým | Martin (12. 12. 2026) |
| Strom neukazuje ves, kde člověk žije                                                              | Martin (12. 12. 2026) |
| Manželky u každého žijícího muže rodu ve stromu (hlavní první) – členky rodu                      | návrh Clauda          |
| Spojka bez známého jména je ve stromu bez jména                                                   | návrh Clauda          |
| Strom vazalů celý nahoru i dolů                                                                   | Martin (12. 12. 2026) |
| Dvě záložky Rod a Vazalové, co do které patří                                                     | návrh Clauda          |
| Historie hlav rodu v rodu, převod hrajících rodů z vojvodů vsi                                    | návrh Clauda          |
| Ves si pamatuje mateřskou ves a rodiče dosazeného muže                                            | návrh Clauda          |
| Rod pod dvěma rody stromu: pod každým, rozvinout jednou; kruh se zastaví                          | návrh Clauda          |
| Akce nad rody ve stromu jako dnes v řádku Hráči                                                   | návrh Clauda          |
| Dcera provdaná do cizí vsi ve stromu není (hra nezná její věk ani zda žije)                       | návrh Clauda          |
| Kmen je osou stromu – hlavy ve stromu s roky vlády                                                | Martin (12. 12. 2026) |
| Hlava ve stromu vždy (i bez živých potomků); neznámá v řadě nad stromem; historie nese osobu      | návrh Clauda          |
| Rodokmen ze všech vsí rodu, jen při otevření záložky Rod                                          | návrh Clauda          |
| Klik na portrét nikam nepřepíná; vztah k dnešní hlavě se neukazuje                                | návrh Clauda          |
