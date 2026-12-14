// Typy stavu vsi – Lidé, domácnosti a obydlí.
// Rozcestník je `types.ts`; tento soubor jen drží část typů.

import type { Craft, Workshop } from './types-crafts';
import type { PlotSquare, TileCell } from './types-land';
import type { MasonCraft, MasonryXp } from './types-masonry';

// Stav vsi – JSON-serializovatelný (objekty, pole, čísla, řetězce, null).
/**
 * Typ obydlí: zemnice, polozemnice, nadzemní domy – vypletený (`vypleteny`, log-house.md – Dům
 * s vypletenými stěnami, od roku 750) a roubený (`srub`, log-house.md – Dům, od roku 800) –
 * a dvorec vojvody – do roku 800 `dvorec` (trade.md – Dvorec vojvody: delší a vyšší polozemnice
 * se zdobenými štíty na pozemku dvou políček), od roku 800 nadzemní `dvorec-srub` (log-house.md –
 * Dvorec od roku 800). Dvorec vznikne přestavbou dvorce vsi nebo ho hráč postaví ve vsi bez dvorce
 * (`VillageState.manorId`, typ podle dne `manorTypeOn`).
 */
export type DwellingType =
  'zemnice' | 'polozemnice' | 'vypleteny' | 'srub' | 'dvorec' | 'dvorec-srub';
/** Obydlí, která hráč staví z nabídky staveb (dvorec ne – trade.md). */
export type BuildableDwellingType = Exclude<DwellingType, 'dvorec' | 'dvorec-srub'>;
/** Druh dvorce vsi – `dvorec`, od roku 800 nadzemní `dvorec-srub` (manor.md – Druhy dvorce). */
export type ManorDwellingType = Extract<DwellingType, 'dvorec' | 'dvorec-srub'>;
export type FieldSurface = 'meadow' | 'shrub' | 'forest';
export interface Position {
  x: number;
  z: number;
  rotation: number;
} // svět, m; ověřuje plán 3
/** Pohlaví člověka (kinship.md). */
export type Sex = 'male' | 'female';
/**
 * Směr k sousední vsi (war.md – Svět: mřížka map, 8 sousedů): sever, severovýchod, východ,
 * jihovýchod, jih, jihozápad, západ, severozápad.
 */
export type NeighborDirection = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW';
/** Víra (christianity.md – Víra vesničanů). Chybí = pohan. */
export type Faith = 'christian';

export interface Person {
  id: number;
  bornDay: number;
  /**
   * Domácnost = id obydlí. Zakladatelé vsi mají id první zemnice už během její stavby (bydlí na
   * staveništi), obydlí s tím id vznikne až s dokončením.
   */
  dwellingId: number;
  /**
   * Pohlaví (kinship.md). U vsí uložených před příbuzenstvím chybí – doplní ho jednou
   * `withKinship`.
   */
  sex?: Sex;
  /** Víra člověka (christianity.md); chybí = pohan. */
  faith?: Faith;
  /**
   * Otrok (markets.md – Pravidla 7; Martin 22. 11. 2026: „Od zajetí bude prostě vedený jako otrok“):
   * odvedený pohan od usazení ve vsi vítěze. Trvalé – pokřtěním nezmizí, děti ho nedědí. Chybí – svobodný.
   */
  slave?: true;
  /** Matka a otec (id) – chybí, když jsou neznámí (zakladatelé, lidé z okolí, starší vsi). */
  motherId?: number;
  fatherId?: number;
  /**
   * Manžel / manželka (id žijícího člověka ve vsi); svobodný, vdovec a vdova ho nemají. U ženy je
   * to její muž (i u vedlejší manželky), u muže jeho hlavní manželka (lord.md – Manželky).
   */
  spouseId?: number;
  /**
   * Ze které sousední vsi člověk přišel – nevěsta z okolí a lidé z výměny se sousedem (kinship.md,
   * trade.md – Výměna lidí, war.md – příbuzní v cílové vsi); narození ve vsi ho nemají.
   */
  origin?: NeighborDirection;
  /**
   * Den, od kterého žena může znovu porodit (population.md – Růst populace, rozestup porodů): po
   * porodu za BIRTH_SPACING.afterBirthDays, po svatbě za afterWeddingDays. Chybí – kdykoli (i ve
   * vsích uložených dřív).
   */
  nextBirthFrom?: number;
  /**
   * Praxe v řemeslech (crafts.md – Učení řemesla): roky práce v dílně daného řemesla – dospělý ji
   * získává za dny, kdy dílna pracuje, syn řemeslníka jako učeň od 10 let; nejvýš
   * CRAFT_SKILL.fullYears (vyučený). Chybí – žádná praxe (i lidé ve vsích bez dílen).
   */
  practice?: Partial<Record<Craft, number>>;
  /**
   * Dovednosti muže vojvodovy rodiny (lord.md – Výcvik a zkušenost). Chybí – nula (i starší vsi),
   * převod netřeba.
   */
  arms?: ArmsSkills;
  /**
   * Má luk (archery.md – Pravidla 6.17). Chybí – do převodu `archery-bows` (plán luku, Úloha 7) má
   * luk každý muž rodu (`personHasBow`).
   */
  hasBow?: true;
  /**
   * Šípy v toulci (archery.md – Pravidla 1.1, 0–24); chybí – plný toulec (jen u toho, kdo má luk).
   * Na výpravě drží toulec člověk výpravy (`JourneyMember.quiver`), domů ho vrátí `away-ends`.
   */
  quiver?: number;
  /**
   * Jméno muže rodu (lord.md – Jména): trvalé, jen písmena. Vojvodu a jeho syny pojmenuje hráč,
   * vnuci ho dostanou při narození ze seznamu (`dynasty-names.ts`). Chybí – bez jména (ostatní
   * lidé vsi, vojvoda a synové, dokud je hráč nepojmenuje).
   */
  name?: string;
  /**
   * Jméno synovi dal rod (absence.md – Jména synů), ne hráč – hráč ho smí jednou přepsat
   * (`nameLineMan`). Chybí – jméno dal hráč nebo je vygenerované při narození.
   */
  nameByHouse?: true;
  /**
   * Muž rodu po meči (lord.md – Kdo patří k rodu): vojvoda a jeho mužští potomci po otcích.
   * Nastaví se při narození synovi muže rodu (starší vsi `withDynasty`). Jen muži; chybí – mimo rod.
   */
  line?: true;
  /**
   * Povýšený vesničan a jeho rodina (vassalage.md – Povýšení vesničana): patří do NPC rodu `houseId`,
   * ne do rodu hráče, i když je muž „po meči“ (`line`) své vsi. Chybí – běžný člověk.
   */
  noble?: { houseId: string };
  /**
   * Syn ženy, která byla hlavní manželkou svého muže (lord.md – Nástupnictví) – přednost
   * v nástupnictví i po její smrti. Chybí – ne.
   */
  mainWifeSon?: true;
  /**
   * Elita (hillfort.md – Elita): muž rodu z linie hlavních manželek – syn hlavní manželky vojvody
   * nebo elitního muže. Cvičí celý život jako vojvoda, i po sňatku ve vlastním domě. Trvalý;
   * dává ho denní pravidlo rodu (`markElite`), starší vsi se nepřevádějí. Chybí – ne.
   */
  elite?: true;
  /**
   * Mistr stavební huti a jeho obor (stone-masonry.md – Stavební huť): přišel z ciziny na pozvání
   * vojvody, nepracuje se vsí, jí jako ostatní. Chybí – ne.
   */
  mason?: MasonCraft;
  /** Kněz kostela (churches.md – Co kostel dává): nepracuje se vsí, jí jako ostatní. Chybí – ne. */
  priest?: true;
  /** Zkušenost v oborech huti (stone-masonry.md – Zkušenost a noví mistři). Chybí – žádná. */
  masonryXp?: MasonryXp;
  /**
   * Zraněn na lovu (wildlife.md – Nebezpečí pro lidi): do tohoto dne (výjimečně) nepracuje, necvičí
   * ani neloví. Chybí – zdráv.
   */
  injuredUntilDay?: number;
  /**
   * Raněn ve válce (war.md – Ztráty): do tohoto dne nepracuje, necvičí ani nebojuje (`isInjured`).
   * Chybí – zdráv.
   */
  woundedUntil?: number;
  /**
   * Den, kdy raněný zemře na rány (war.md – Ztráty: 1 z 5 do 30 dní; los ze seedu vsi a člověka
   * – `woundRoll`). Chybí – rány přežije.
   */
  woundDeathDay?: number;
  /**
   * Nemocný morem (disasters.md – Mor; plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 7): do
   * tohoto dne (bez něj) nepracuje, necvičí, neloví ani nebojuje, ale jí (`isInjured`). Chybí – zdráv.
   */
  plagueUntil?: number;
  /**
   * Den, kdy nemocný morem zemře (los ze seedu vsi při onemocnění – Rozhodnutí plánu, bod 7). Chybí
   * – mor přežije.
   */
  plagueDeathDay?: number;
  /**
   * Pryč jen na čas (plán 2026-11-03 – rozhodnutí 11; vassalage.md – Lidé a robota): robota,
   * služba, tažení, zajetí, ochrana. Zůstává ve stavu domovské vsi, ale doma nepracuje ani nejí
   * (`isAway`); vrátí se v den `untilDay` (`returnHome`). Chybí – doma.
   */
  away?: PersonAway;
}

/**
 * Proč je člověk pryč jen na čas (rozhodnutí 11). `refuge` – uprchlík (war.md – Varování, poslové
 * a útěk do hradiště): s `hostVillageId` v hradišti, bez něj ukrytý v lese; `messenger` – posel
 * běží do hradiště a zpět; `journey` – vojvoda a družina na výjezdu (lord-control.md): jedí dál
 * doma, návrat ukončí událost výjezdu `away-ends`; `craft` – kovář šel kovat koně do jiné vsi
 * (markets.md – Rozhodnutí plánu 3, bod 9): jí doma jako nosiči výpravy na trh, jeho kovárna ty dny
 * nekuje, doma je v `untilDay` (návrat výpravy); `quarantine` – vlastní člověk se vrátil k zavřené
 * vsi (disasters.md – Mor, Zavřená ves; plán 2026-12-04-plagues.md – Rozhodnutí plánu, bod 11): do
 * `untilDay` za vsí, jí doma, nepracuje.
 */
export type AwayKind =
  | 'labor'
  | 'service'
  | 'campaign'
  | 'captive'
  | 'protection'
  | 'refuge'
  | 'messenger'
  | 'journey'
  | 'craft'
  | 'quarantine';

/** Nepřítomnost na čas: druh, den návratu domů, hostitelská ves a odkaz na důvod (dialog…). */
export interface PersonAway {
  kind: AwayKind;
  /** Den, na jehož začátku je člověk zase doma (chybí – návrat určí jiná mechanika). */
  untilDay?: number;
  /** Utekl z tažení domů (war.md – Dezerce) – kronika „Z tažení utekl domů…“. Chybí – ne. */
  deserted?: true;
  hostVillageId?: string;
  refId?: string;
  /**
   * Kůň, na kterém posel jel (war.md – Varování, poslové a útěk do hradiště; Martin 9. 11. 2026:
   * na koni jen muž rodu) – je pryč s jezdcem; padne-li posel nebo ho odvedou, kůň se nevrátí.
   */
  horseId?: number;
  /**
   * Útočník lovu `huntId` výpravy `refId` (`kind: 'journey'`; hunting.md – Pravidla 2; Martin
   * 22. 11. 2026: „lov může teoreticky trvat libolně dlouho, ale práce těch lidí se odečte pouze
   * za 1 den“): práce vsi ho počítá jako doma (`awayFromWork`), jeden den práce zaplatí jako
   * honec (`reserveBeaters`). Jinak je pryč jako ostatní výprava. Chybí – není na lovu.
   */
  huntId?: number;
  /**
   * Host z roboty, služby nebo ochrany se nakazil ve vsi s morem (zpráva hostitele `guests-plague`;
   * plán nákaz 2026-12-04 – Úloha 9): první den bez moru. Vrátí-li se dřív, nakazí svou domácnost
   * (`returnHome`). Chybí – nenese.
   */
  plagueUntil?: number;
  /**
   * Robota, služba a ochrana (plán 2026-12-05-travel-tempo – Otázka 3; Martin 6. 12. 2026: „Ano“ –
   * vassalage.md, Svolání – Cesta a jídlo): první den u hostitele (den příchodu – od něj ho živí
   * hostitel). Ve dnech cesty tam jí ze zásob domova (`foodNeedPerDay`). Chybí (nepřítomnost
   * uložená dřív, jiné druhy) – doma nejí po celou nepřítomnost.
   */
  atHostFrom?: number;
  /**
   * Den, kdy člověk od hostitele odešel (konec roboty a služby, u ochrany den propuštění –
   * `endAway`); od něj jí cestou domů ze zásob domova. Chybí – u hostitele do návratu (ochrana
   * do odvolání).
   */
  atHostUntil?: number;
  /**
   * Výprava (`kind: 'journey'`; groups.md – body 21–23; plán 2026-12-06-groups – Úloha B1): člověk si
   * vzal jídlo na cestu ze zásob vsi a jí ho na cestě (`JourneyMember.foodKg`) – doma nejí po celou
   * výpravu (`foodNeedPerDay`). Chybí (výprava vyslaná dřív) – jí doma jako dřív.
   */
  fed?: true;
}

/** Odkaz na osobu napříč vsemi: ves a číslo osoby v jejím stavu (stejný tvar jako u rodů). */
export interface PersonRef {
  villageId: string;
  personId: number;
}

/**
 * Host ve vsi (rozhodnutí 11): člověk z jiné vsi tu jen na čas – jí ze zásob hostitele a pracuje
 * mu (robota napřed do opevnění – `guestLaborToday`). Ve stavu hostitele je jen odkaz; osoba
 * zůstává ve stavu domovské vsi. Odejde na začátku dne `untilDay`.
 */
export interface Guest {
  ref: PersonRef;
  kind: AwayKind;
  untilDay: number;
  adult: true;
  /**
   * Den narození – host jí a pracuje podle věku, dítě nepracuje (uprchlíci druhu `refuge` – war.md,
   * Varování, poslové a útěk do hradiště). Chybí – dospělý jako dřív.
   */
  bornDay?: number;
  /**
   * Host pobyl ve vsi s morem (`plagueExposureDay`; plán nákaz 2026-12-04 – Úloha 9): první den
   * bez moru – při odchodu ho hostitel ohlásí domovské vsi (`guests-plague`). Chybí – nenese.
   */
  plagueUntil?: number;
  /**
   * Dny cesty domů od odchodu od hostitele (news.md – Pravidla 2: hosté na robotě či službě; plán
   * zpráv – Úloha 7): hostitel dá hostům při odchodu své zprávy a domov je slyší v den jejich
   * návratu (`guestsLeaveTidings`). Chybí – host z doby před zprávami nebo ochrana do odvolání
   * (den návratu není předem známý) – zprávy zpět nenese.
   */
  returnDays?: number;
}
/** Luk, boj a jízda 0–100; `best` je nejvyšší dosažená hodnota (spodní hranice úbytku). */
export interface ArmsSkills {
  bow: number;
  combat: number;
  riding: number;
  best?: { bow: number; combat: number; riding: number };
}
/**
 * Zajatec ve vsi věznitele (war.md – Vzdaní, zajetí a výkupné): osoba zůstává ve stavu domovské
 * vsi s `away` druhu `captive`; věznitelova ves ho vede, krmí ze svých zásob, jeho práce se připočte
 * k práci vsi (host `captive` – `guestLaborToday`; groups.md, řádek 42) a necvičí. `id` je jedinečný
 * klíč zajetí (`<tažení>:<osoba>`, zajatec jednotkou `journey:<výprava>:<ves>:<osoba>`).
 */
export interface Prisoner {
  id: string;
  ref: PersonRef;
  /** Jméno do přehledu dvorce; chybí – bezejmenný. */
  name?: string;
  /** Šlechtic (jinak muž rodu) – kvůli portrétu a výkupnému. */
  noble?: true;
  /** Den zajetí. */
  sinceDay: number;
  /**
   * Dům, ve kterém zajatec bydlí – zabírá v něm místo jako obyvatel (`dwellingResidents`; groups.md,
   * řádek 42). Zajatce jednotkou zapíše `captive-housed`, starší zajatce převod `prisoner-dwelling`
   * do dvorce. Chybí – vsi bez domu (dvorec ještě nestojí).
   */
  dwellingId?: number;
  /** Výprava věznitele, ve které je zajatec jednotkou (`captive-housed`). Chybí – starší zajatec. */
  journeyId?: string;
  /** Pohan – smí ho prodat kupcům jako otroka (groups.md, řádek 41). Chybí – křesťan, či neznámo. */
  pagan?: true;
}
/**
 * Dcera, která se vdala pryč (kinship.md – Sňatky z okolí), nebo člověk, kterého ves dala sousedovi
 * (trade.md – Výměna lidí): jen záznam v rodokmenu, nesimuluje se –
 * id, pohlaví, den narození, rodiče a směr vsi, kam odešla (war.md – muži s příbuznými v cílové
 * vsi útočit nechtějí). Ves ho drží, jen dokud ve vsi žije její rodič, sourozenec nebo dítě.
 */
export interface Emigrant {
  id: number;
  sex: Sex;
  bornDay: number;
  direction: NeighborDirection;
  motherId?: number;
  fatherId?: number;
}
/**
 * Zemřelý nebo odešlý předek v rodokmenu (kinship.md – Příbuzenství): jen id a jeho rodiče, aby
 * šli poznat prarodiče, strýcové a bratranci žijících. Ves ho drží, jen dokud je rodičem
 * někoho žijícího.
 */
export interface Ancestor {
  id: number;
  motherId?: number;
  fatherId?: number;
}
/**
 * Kde na pozemku stojí dům: uprostřed, nebo v jednom ze čtyř rohů (population.md – Umístění
 * obydlí, Martin 18. 10. 2026). „Vpředu“ = strana s brankou, ke které míří vchod (−z světa),
 * „vlevo“ = −x světa.
 */
export type PlotVariant = 'center' | 'back-left' | 'back-right' | 'front-right' | 'front-left';
/**
 * Pozemek obydlí – celé políčko krajiny obehnané plotem a varianta, kde na něm dům stojí.
 * Polozemnice postavené dřív pozemek nemají (volná poloha bez plotu).
 */
export interface DwellingPlot {
  /** Políčko pozemku; u natočeného pozemku (`square`) políčko pod jeho středem. */
  cell: TileCell;
  variant: PlotVariant;
  /**
   * Natočený pozemek (Martin 18. 10. 2026 – „všechny stavby by měly jít natáčet po 15 stupních“,
   * varianta a: natočí se celý pozemek): čtverec o straně políčka se středem (x, z) ve světě (m)
   * natočený o `rotation` (rad, násobek 15°) – „vpředu“ s brankou je −z pozemku. Chybí = pozemek
   * je políčko `cell` bez natočení (pozemky z doby před natáčením). Dvorec (`yard`) ho nemá.
   */
  square?: PlotSquare;
  /**
   * Dvorec vojvody (trade.md): druhé políčko pozemku – dvůr sousedící stranou s políčkem domu
   * `cell`. Dům stojí uprostřed `cell` vchodem ke dvoru (varianta `center`), brána je na
   * vzdálené straně dvora. U ostatních pozemků chybí.
   */
  yard?: TileCell;
}
export interface Dwelling {
  id: number;
  type: DwellingType;
  /**
   * Vlastník na sdílené mapě (docs/code/village-core.md – Dvě vsi na jedné mapě): id vsi, která věc
   * vlastní. Chybí = ves, která drží mapu (host), u jediné vsi vždy.
   */
  villageId?: string;
  /**
   * Kamenný dvorec (manor.md – Druhy dvorce): zdivo na obrysu srubového dvorce – typ zůstává
   * `dvorec-srub` (kapacita, půdorys, dřevo). Jinde chybí.
   */
  stone?: true;
  /**
   * Den, kdy kamennému dvorci shořela střecha (manor.md – Druhy dvorce, Požár; návrh Clauda
   * 13. 12. 2026, jako `Church.roofBurnedDay`): zdi stojí, nikdo v něm nebydlí (dvorec je
   * zároveň opuštěný – `disusedDay`), sídlem vsi je dům vojvody, dokud hráč nedá postavit novou
   * střechu. Jinde chybí.
   */
  roofBurnedDay?: number;
  builtDay: number;
  condition: number /* 0–1 */;
  position: Position;
  /** Pozemek (polozemnice od 18. 10. 2026); `position` je pak poloha domu na něm. */
  plot?: DwellingPlot;
  /**
   * Vzdálenost obydlí k nejbližšímu okraji lesa (m) – z krajiny při zahájení stavby (simulace
   * krajinu nemá); prodražuje palivo (forest.md – Palivo). U starších obydlí chybí (= les blízko).
   */
  forestDistanceM?: number;
  /**
   * Chůze od dveří obydlí k lesnímu místu (m – po síti cest a posledním kusem; building-paths.md –
   * Chůze po síti, Rozhodnutí Martina 5. 12. 2026) – palivo (forest.md) ho bere místo
   * `forestDistanceM`. Počítá se jen s krajinou; bez lesního místa a u starších obydlí do prvního
   * přepočtu chybí.
   */
  forestWalkM?: number;
  /**
   * Chůze od dveří obydlí k místu pro vodu (m – po síti cest a posledním kusem jako `forestWalkM`;
   * building-paths.md – jedno místo pro vodu, Otázka 6 plánu) – přirážka denního minima domácnosti
   * za vodu (population.md – Práce, `waterFetchingLabor`). Počítá se jen s krajinou; bez místa pro
   * vodu a u starších obydlí do prvního přepočtu chybí (přirážka 0).
   */
  waterWalkM?: number;
  /**
   * Řemeslná dílna (crafts.md) – řemeslo patří budově: provozuje ho domácnost, která v ní bydlí,
   * prázdná dílna nic nevyrábí. Obyčejné obydlí ji nemá.
   */
  workshop?: Workshop;
  /**
   * Dnešní tvar bez varianty rozměrů (population.md – Varianty rozměrů): stavba ve vsi uložené
   * před variantami, které by větší varianta zasáhla jinou stavbu (`withDwellingShapes`). Jinak
   * chybí – tvar je varianta podle polohy (`dwellingShape`).
   */
  plainShape?: true;
  /**
   * Den pokynu „Opustit“ (demolition.md – Opuštění): od něj se stavba nepoužívá, ale stojí. Chybí =
   * stavba se používá. Vrátit stavbu = záznam smazat.
   */
  disusedDay?: number;
  /**
   * Letošní sklizeň zahrádky pozemku (fields.md – Zahrádka u obydlí): kg čistých luštěnin,
   * zapsané 31. 7. Chybí = obydlí letos nesklízelo (zemnice, prázdné obydlí, vsi uložené dřív).
   */
  garden?: GardenHarvest;
}
/**
 * Sklizeň zahrádky jednoho obydlí (kg, celá čísla) – jen luštěniny (len je od 9. 11. 2026 večer
 * zpět na poli; starší zápis se lnem převede `withoutGardenFlax`).
 */
export interface GardenHarvest {
  legumeKg: number;
}
/**
 * Zbytek jámy po zaniklém obydlí: zarostlá prohlubeň s kopřivami a pár trámy (population.md –
 * Po zániku). Poloha, typ, pozemek a řemeslo zaniklého obydlí (jen pro vzhled) a den zániku; id =
 * id zaniklého obydlí. Na místo zříceniny jde stavět – stavba ji odstraní.
 */
export interface DwellingRuin {
  id: number;
  type: DwellingType;
  position: Position;
  plot?: DwellingPlot;
  craft?: Craft;
  /** Zaniklé obydlí mělo dnešní tvar (`Dwelling.plainShape`) – jáma také. */
  plainShape?: true;
  /** Den zániku obydlí – od něj jáma zarůstá. */
  day: number;
  /**
   * Obydlí shořelo při požáru – zbytek jámy zůstane ohořelý natrvalo (disasters.md – Požár, Ve
   * scéně). Chybí = zanikl jinak (starší vsi příznak dostanou z kroniky – `withCharredRuins`).
   */
  charred?: true;
}
