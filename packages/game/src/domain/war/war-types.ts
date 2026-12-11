import type { WorldClock } from '../calendar';
import type { CellGist } from '../world/description/report';
import type { Landscape, ObstacleLayer } from '../landscape';
import type { AssaultMethod } from '../village/fortification/assault';
import type { NewVillageEvent } from '../village/core/inbox';
import type {
  Person,
  PersonRef,
  Prisoner,
  RaidLoot,
  RoadPoint,
  VillageState,
} from '../village/types';
import type { CartKind, FlightMode, HerdSpecies } from '../village/types';
import type { GridCell } from '../village/people/world-grid';
import type { AlarmOwner, CampaignAlarm } from './alarm-types';
import type { BattleState } from './battle';
import type { BattleObjective } from './battle-objective';
import type {
  CaravanPresence,
  JourneyCommand,
  JourneyRecruit,
  MemberCaptive,
  PartyPresence,
  PartyTarget,
  StrayHerd,
} from './journey-types';
import type { MarchGridMemo, Pos } from './march-grid';
import type { PatrolPoint } from './patrol-types';
import type { KnowledgeOut, SeenCell } from './seen';

// Stav tažení (war.md – Velení a příprava tažení, Pohyb; plán 2026-11-03 – Úloha 6.5). Stav je
// JSON (kontrolní bod v úložišti): po načtení z JSON musí tažení pokračovat bit po bitu stejně.

/**
 * Fáze tažení: shromaždiště → pochod → nájezd na mapě cíle → návrat → konec. `disbanded` =
 * výprava se rozpadla (Ú6.12), lidé jdou domů po hloučcích.
 */
export type CampaignPhase =
  'assembling' | 'marching' | 'raiding' | 'returning' | 'disbanded' | 'done';

/**
 * Stav muže tažení. Úloha 6.5 zná jen `active`; padlé, zajaté a dezertéry doplní boj (Ú6.8),
 * zajetí (Ú6.11) a dezerce (Ú6.6).
 */
export type CampaignMemberStatus = 'active' | 'fallen' | 'captive' | 'deserted';

/** Muž tažení – osoba zůstává ve stavu domovské vsi (`away: campaign`), tady je její stav v poli. */
export interface CampaignMember {
  ref: PersonRef;
  /** Hráč, kterému muž patří (vůdce, nebo vazal ve službě) – záměry jen za vlastní muže (Ú6.14). */
  playerId: string;
  /** Muž rodu (jinak vesničan). */
  line: boolean;
  /** Na svém koni (war.md – Vojsko). */
  mounted: boolean;
  /** Nucený vesničan (war.md – Vojsko – Dobrovolníci a rozkaz). */
  forced: boolean;
  /** Síla při vyslání (`lineManStrength`, `villagerStrength`). */
  strength: number;
  /**
   * Neozbrojený – žena, dítě, starý z výpravy (`raidHostOf`; groups.md, řádek 43); chybí –
   * ozbrojený (muži tažení).
   */
  unarmed?: true;
  /**
   * Dovednost luku muže rodu při vyslání (`bowSkillOf`) – kruh rozptylu střelby (`aim.ts`); u
   * vesničanů a starších stavů chybí (jako vesničan).
   */
  bowSkill?: number;
  /**
   * Má luk (archery.md – Pravidla 1; `Person.hasBow`, `JourneyMember.hasBow`); chybí – luk má muž
   * rodu (`line`). Toulec nese `quiver` (chybí – plný) a po boji ho zapíše `syncMembers`.
   */
  hasBow?: boolean;
  quiver?: number;
  /** Síla šípu lukaře (Úloha 10); chybí – síla muže. */
  bowStrength?: number;
  /** Zdraví 0–100 (`WAR.combat.health`). */
  health: number;
  /** Podíl plné síly 0–1 (mráz – `frostDay`). */
  vigor: number;
  /** Pěší raněný – zpomalí skupinu (war.md – Ztráty); nastaví boj (Ú6.8). */
  wounded: boolean;
  /** Den, kdy byl raněn (60 dní bez práce a los smrti od něj – Ú6.10); u starších stavů chybí. */
  woundedDay?: number;
  /** Má v cílové vsi blízké příbuzné – dezertuje častěji a cíl varuje (war.md – Vojsko). */
  kin?: true;
  /** Id skupiny (`CampaignGroup.id`). */
  group: number;
  status: CampaignMemberStatus;
  /**
   * Dezertér šel domů hned (Martin 15. 11. 2026): den, na jehož začátku je doma (`deserterHomeDay`)
   * – jeho ves dostala `away-ends` v den dezerce a konec tažení ho už nevrací (`returnOf`). Chybí –
   * nedezertoval, nebo dezertér ze staršího bodu (domů ho vrátí konec tažení jako dřív).
   */
  homeDay?: number;
}

/** Rozkaz skupiny (war.md – Boj; zapojí Ú6.8). */
export type GroupOrder = 'follow-leader' | 'attack-all' | 'hold-place';

/**
 * Postup přes hradbu, který skupině zvolil hráč (fortifications.md – Přechod hradby; Martin
 * 8. 11. 2026 – „ano“, volí hráč rozkazem skupině). Bez volby – i u NPC – nejrychlejší postup
 * místa. Postup prolomení platí, nabízí-li ho místo (jinak nejrychlejší – `battle.ts`).
 */
export type GroupAssault = Exclude<AssaultMethod, 'open' | 'climb'>;

/** Místo ve světě: políčko mřížky a bod na jeho mapě (m). */
export interface CampaignPlace {
  cell: GridCell;
  pos: Pos;
}

/** Ves tažení (shromaždiště, cíl) – id vsi a její místo. */
export interface CampaignVillage extends CampaignPlace {
  villageId: string;
  /** Jméno vsi do kroniky nájezdu (Ú6.10); u starších stavů chybí. */
  name?: string;
}

/**
 * Napadená hlídka (patrols.md – Vojsko proti hlídce; plán 2026-12-05-patrols, Úloha 12): bod
 * registru, na který hráč ukázal (`key` – `patrolKey`), výprava a její skupina (`partyId` – hlídka;
 * boj se týká všech jejích hloučků na mapě cíle), rod hlídky (s ním vznikne válka –
 * `CampaignAttack`) a domovská ves (síla mužů a ztráty).
 */
export interface CampaignPatrolTarget {
  key: string;
  journeyId: string;
  partyId: number;
  houseId: string;
  homeVillageId: string;
}

/**
 * Cíl tažení – ves, nebo hlídka (`patrol`): pak `villageId` = domovská ves hlídky (neškodnost
 * `harmless`, kronika), `cell` a `pos` = místo hlídky při vyslání. Na mapě cíle tažení hlídka
 * nebojuje jako ves – bez domů, opevnění, mostů a kořisti, i když tam její ves stojí.
 */
export interface CampaignTarget extends CampaignVillage {
  patrol?: CampaignPatrolTarget;
}

/**
 * Záměr tažení výpravě (plán 2026-12-05-patrols, Úloha 12): ztráty hlídky z boje s vojskem
 * (`army-losses`) – aplikace ho zařadí výpravě `journeyId`; `tick` = takt tažení, kdy boj skončil.
 */
export interface CampaignJourneyCommand {
  journeyId: string;
  tick: number;
  body: Extract<JourneyCommand, { kind: 'army-losses' }>;
}

/**
 * Záměr výpravy jiné výpravě z boje skupin (groups.md – Rozhodnutí plánu 7 a 9; plán
 * 2026-12-06-groups, Úloha A2): napadení skupiny (`engaged`), ztráty obránců (`army-losses` s `by`)
 * a propuštění po boji (`released`), nárok na stádo (`herd-claim`) a hořící střecha kostela
 * (`smoke-out` – plán 2026-12-10-church-attack, Úloha 7) – aplikace ho zařadí výpravě `journeyId`
 * v pořadí pole; `tick` = takt výpravy útočníka, kdy se to stalo.
 */
export interface FightCommand {
  journeyId: string;
  tick: number;
  body: Extract<
    JourneyCommand,
    { kind: 'army-losses' | 'engaged' | 'released' | 'herd-claim' | 'smoke-out' }
  >;
}

/**
 * Předání jednotek výpravě jiného hráče (plán 2026-12-08-captives-forest-herds – Úloha 2; groups.md –
 * Zajetí, les a dobytek – rozhodnutí plánu 3): lidé `body` přejdou k hráči `playerId` – do jeho
 * výpravy (`JourneyRepository.activeIn` hráče a vsi `villageId`), nebo do nové s domovem `villageId`
 * (`deliverAdoptions`). `tick` = takt výpravy, která lidi předala.
 */
export interface UnitAdoption {
  playerId: string;
  /** Ves, ke které výprava patří (`JourneyRepository.activeIn`); u nové výpravy její domov. */
  villageId: string;
  tick: number;
  body: AdoptBody;
}

/**
 * Záměr předání (`adoptUnits`): předaní lidé `people` stojí v nové skupině na místě `pos` mapy `cell`
 * a dostanou rozkaz `then` (chybí – stojí a čekají jako každá skupina bez rozkazu). `adoptId` je
 * jedinečné – totéž předání podruhé (doručení po pádu) nic.
 */
export interface AdoptBody {
  kind: 'adopt';
  adoptId: string;
  cell: GridCell;
  pos: Pos;
  people: AdoptedPerson[];
  then?: { kind: 'home' } | AdoptEnterForest | AdoptDefendBridge;
  /**
   * Předané kusy dobytka (plán 2026-12-08-captives-forest-herds – Úloha 14): jdou v hloučku pasáka
   * `herder` (člověk výpravy, která kusy dostává), stojí-li do `HERDS.herderM` od `pos`; jinak
   * s předanými lidmi, a bez nich stojí na `pos` jako stádo bez pasáka. Chybí – žádné.
   */
  animals?: AdoptedAnimal[];
  /**
   * Předané vozy bez vozky i s nákladem a spřežením (cizí vůz – `giveHerd`; groups.md, Doplnění
   * 10. 12. 2026): jdou stejně jako `animals` – do hloučku pasáka `herder`, jinak s předanými lidmi,
   * jinak stojí na `pos` jako vůz bez vozky. Chybí – žádné.
   */
  carts?: AdoptedCart[];
  /** Člověk výpravy, ke kterému kusy `animals` přijdou (cizí stádo – `giveHerd`). Chybí – nikdo. */
  herder?: { villageId: string; personId: number };
}

/** Předaný vůz: druh, jídlo a uloupené jídlo na voze (`JourneyCart`). */
export interface AdoptedCart {
  kind: CartKind;
  foodKg: number;
  lootKg?: number;
  /** Den dostavění vozu (`JourneyCart.builtDay`). */
  builtDay?: number;
}

/**
 * Předaný kus dobytka: druh a ves, kam se stádo bez pasáka vrací (`JourneyAnimal.villageId`) – u
 * cizího stáda ves člověka, který si ho vzal (návrh Clauda – groups.md, Zajetí, les a dobytek).
 */
export interface AdoptedAnimal {
  species: HerdSpecies;
  villageId: string;
}

/**
 * Rozkaz předaným: vejít do hustého lesa dveřmi `target.pos` mapy `target.cell` – útěk při varování
 * (plán 2026-12-08-captives-forest-herds – Úloha 12; groups.md, řádek 44). `threat` – rod nepřítele;
 * den po jeho odchodu z mapy skupina vyjde a jde domů sama (Odpovědi Martina 8. 12. 2026 – otázka 4).
 */
export interface AdoptEnterForest {
  kind: 'enter';
  target: { kind: 'forest'; cell: GridCell; pos: Pos };
  byAlarm: true;
  threat: string;
}

/**
 * Rozkaz předaným: Útok na skupinu sekáčů `target` – správce posílá muže vsi bránit most (plán
 * 2026-12-10-bridge-defence – Úloha 4, Rozhodnutí plánu 6; groups.md, řádek 38). `defends` – ves
 * a most, který brání, `threat` – rod útočníka; den po jeho odchodu z mapy jde skupina domů sama
 * (řádek 53 – jako `AdoptEnterForest.threat`).
 */
export interface AdoptDefendBridge {
  kind: 'attack';
  target: PartyTarget;
  defends: { villageId: string; bridgeId: number; threat: string };
}

/** Předaný člověk – ves nese `recruit.ref`, `home` je dvorec jeho vsi (`addHome`). */
export interface AdoptedPerson {
  recruit: JourneyRecruit;
  home: CampaignVillage;
  /**
   * Uprchlý zajatec – klíč zajetí (`Prisoner.id`): ves ho má pryč v zajetí, ne s výpravou – doma
   * dostane `captive-returns` místo `away-ends` (`JourneyMember.escapee`).
   */
  escapee?: string;
  /**
   * Zajatec – vzdal se lidem hráče výpravy (Úloha 4 plánu 2026-12-08-captives-forest-herds): přijde
   * jako jeho zajatec (`JourneyMember.captive`), jeho ves se výpravě nepřidá. Chybí – vlastní člověk.
   */
  captive?: MemberCaptive;
  /** Zdraví (po boji); chybí – plné. */
  health?: number;
  /**
   * Utekl do lesa při varování (Úloha 12): klíč útěku (`refuge-depart`) – výprava ves požádá, ať ho
   * vede jako člena výpravy (`refuge-joined`). Chybí – nic.
   */
  refuge?: string;
  /**
   * Obránce mostu, kterého poslal správce (plán 2026-12-10-bridge-defence – Úloha 4): klíč předání
   * (`adoptId`) – výprava ves požádá, ať ho vede jako člena výpravy (`defence-joined`). Chybí – nic.
   */
  defence?: string;
}

/**
 * Útok vojska na rod `defenderHouseId` (patrols.md – Vojsko proti hlídce, bod 3): válka vznikne
 * koncem boje jako přepadení v den `day` (`startWarByAttack`); běží-li, jen střet. Útočník je rod
 * tažení.
 */
export interface CampaignAttack {
  defenderHouseId: string;
  day: number;
  /**
   * Ves cíle (u skupiny domovská ves napadené skupiny) – podle ní se pozná útok na vojvodu jiné
   * vsi rodu (`classifyAttack`). Volitelné – starší zápisy ho nemají (pak jako vlastní ves).
   */
  defenderVillageId?: string;
}

/**
 * Přechod okrajem v paměti cesty (`Mover.crossings`): z políčka `from` na sousední `to`; `pos` = místo
 * na okraji mapy `from`, kde přešel (střed okrajové buňky – `edgeCrossing` ho převede na protější
 * okraj).
 */
export interface MoverCrossing {
  from: GridCell;
  to: GridCell;
  pos: Pos;
}

/** Úsek pochodu po jedné mapě (`MarchPath` bez buněk) a ušlé metry louky po něm. */
export interface CampaignLeg {
  points: Pos[];
  meadowM: number[];
  walkedM: number;
}

/** Skupina tažení – hlouček mužů, který jde spolu tempem nejpomalejšího. */
export interface CampaignGroup {
  id: number;
  order: GroupOrder;
  /** Políčko mapy, na které skupina je, a poloha na ní. */
  cell: GridCell;
  pos: Pos;
  /** Kam skupina jde; null = stojí. */
  goal: CampaignPlace | null;
  /**
   * Místo rozkazu, když ho `settleGoal` posunul na nejbližší dosažitelné místo (`goal` je pak
   * jinde) – NPC velitel podle něj pozná, že skupina jde, kam ji poslal (`marchIntents`); nový
   * rozkaz (`sendGroup`) ho smaže. Chybí = cíl je místo rozkazu.
   */
  orderedPos?: Pos;
  /** Zbývající políčka světa k cíli (bez `cell`) – `worldRoute`. */
  route: GridCell[];
  /** Úsek po současné mapě – k okraji ve směru `route[0]`, nebo k cíli; null = spočte se. */
  leg: CampaignLeg | null;
  /** Den, kdy úsek spočíst nešlo – ten den se nehledá znovu (`stepMover`); chybí = neuvízla. */
  stuckDay?: number;
  /**
   * Paměť cesty – přechody okrajem od místa, odkud vyšla (`Mover.crossings`; Martin 17. 11. 2026 –
   * „Vrátit se, kudy přišla“); chybí = starší bod, uvízlý návrat stojí.
   */
  crossings?: MoverCrossing[];
  /** Vrací se po paměti cesty (`retraceCrossings`); chybí = nejkratší cestou. */
  retrace?: true;
  /** Skupina došla do cíle (nebo dál nemůže) a stojí. */
  arrived: boolean;
  /** Rozkaz „držet místo“ – místo na mapě cíle (war.md – Boj – Skupiny); jinak chybí. */
  holdAt?: Pos;
  /** Postup přes hradbu zvolený hráčem; chybí = nejrychlejší (`GroupAssault`). */
  assault?: GroupAssault;
  /**
   * Cíl hloučku v boji u vsi – úsek, brána či ohrada (`battle-objective.ts`; plán
   * 2026-12-10-wooden-fire – Úloha 3); nastaví Útok na stavbu (Úloha 5); chybí = boj jako dřív.
   */
  objective?: BattleObjective;
}

/** Zásoby tažení (war.md – Pohyb – Zásoby); píci a nosnost doplní příprava (Ú6.6). */
export interface CampaignSupplies {
  /** Jídlo v kg obilí (1 kg na muže a den – `WAR.foodKgPerManDay`). */
  foodKg: number;
}

/** Rozkaz ke vzdaným (war.md – Velení, bod 8): pobít / odvést / nechat; zapojí Ú6.11. */
export type SurrenderOrder = 'kill' | 'lead' | 'leave';

/** Kořist (war.md – Kořist; plní Ú6.10). Stádo zpomalí skupinu (`marchSpeed`). */
export interface CampaignLoot {
  foodKg: number;
  herd: number;
  /** Rozpis kořisti po druzích (`foodKg` a `herd` jsou jeho součty); chybí – nic nevzali. */
  detail?: RaidLoot;
  /**
   * Odvedení lidé – snímek ze stavu napadené vsi v den nájezdu (id patří jí), i chycení poslové
   * (Úloha 5 plánu 2026-11-09 – snímek z jejich vsi); ve vsi útočníka přijdou jako noví vesničané
   * s novými id (`campaign-return`). Chybí – nikdo.
   */
  people?: Person[];
  /**
   * Zajatí muži rodu a šlechtici (z nájezdu i chycení poslové) – přibudou do `VillageState.prisoners`
   * vsi shromaždiště.
   */
  prisoners?: Prisoner[];
  /**
   * Šípy a luky z bojiště, které vojsko udrželo (archery.md – Pravidla 5.4; `sweepField` v
   * `reportRaid`): zbytek po doplnění toulců a luky padlých a vzdaných. Tažení je vrátí domů
   * (`CampaignReturn.loot`), nájezd výpravy je předá výpravě (`lootArms`). Chybí – žádné.
   */
  arms?: { arrows: number; bows: number };
}

/**
 * Proč se tažení vrací; `routed` = útočníci v boji poraženi (war.md – Bod zlomu); `yielded` = hráč
 * napadené vsi vzdal vojvodu a nájezd skončil (war.md – Hráč ve vsi a mimo ni; záměr `lord-surrender`
 * – ne ves vzdaná Začít znovu, ta je `CampaignState.yielded` a vrací se s `order`).
 */
export type CampaignReturnReason = 'arrived' | 'supplies' | 'order' | 'routed' | 'yielded';

/** Tažení – celý stav, ze kterého se počítá další takt. */
/** Host (z ochrany pánem nebo ze svolání) v boji: záporné číslo bojovníka, domovská osoba a co potřebuje zajetí. */
export interface CampaignGuard {
  id: number;
  /**
   * Druh hosta; chybí = ochrana (starší stav tažení); `refuge` – muž uprchlíků v hradišti (war.md –
   * Varování, poslové a útěk do hradiště – Místo v hradišti).
   */
  kind?: 'service' | 'refuge';
  ref: PersonRef;
  name?: string;
  noble?: true;
  /**
   * Muž uprchlíků, který není muž rodu ani šlechtic – vzdaného útočník nezajme (pobít = padne;
   * odvést ho z hradiště zatím nelze – jako ženy a děti uprchlíků, Později).
   */
  villager?: true;
}

export interface CampaignState {
  id: string;
  /**
   * Válka, ve které tažení jde; tažení na hlídku bez běžící války null – válka vznikne až bojem
   * (`CampaignAttack`; patrols.md – Vojsko proti hlídce, bod 3).
   */
  warId: string | null;
  /** Seed tažení – náhoda taktu jen z něj a čísla taktu (`tickRandom`). */
  seed: number;
  /** Poslední spočtený takt (stav na jeho konci). */
  tick: number;
  /** Herní den posledního spočteného taktu – denní krok (jídlo, mráz) jednou za den. */
  day: number;
  phase: CampaignPhase;
  /** Vůdce tažení (hráč) a jméno hlavy rodu do kroniky. */
  playerId: string;
  leaderName: string;
  commander: PersonRef;
  deputy: PersonRef | null;
  assembly: CampaignVillage;
  target: CampaignTarget;
  members: CampaignMember[];
  groups: CampaignGroup[];
  /**
   * Verze mřížky pochodu, podle které vznikly úseky skupin, uprchlíků a poslů
   * (`MARCH_GRID_VERSION`); chybí = starší bod – první takt úseky zahodí (`replanLegs`).
   */
  marchGridVersion?: number;
  supplies: CampaignSupplies;
  loot: CampaignLoot;
  /** Odvedení a zajatí (Ú6.10, Ú6.11). */
  captives: PersonRef[];
  /** Co se vzdanými (u tažení vedeného NPC rozkaz, u živého vedení výchozí volba). */
  surrendered?: SurrenderOrder;
  /** Velí hráčův muž – hráč vede živě (war.md – Velení). */
  liveCommand: boolean;
  /** Přepadení bez opovědi (kronika nájezdu); chybí – s opovědí, nebo neznámo (starší stav). */
  ambush?: true;
  /** Den, kdy tažení poslalo výsledek nájezdu do vsí (`raid-result`) – jen jednou; chybí – ještě ne. */
  raidDay?: number;
  /**
   * Vojsko nese mor (disasters.md – Mor; plán nákaz 2026-12-04 – Úloha 11): první den bez moru –
   * nakazilo se ve vsi s morem (shromáždění mužů, nájezd), nese ho `PLAGUE.carryDays`. Chybí –
   * nenese.
   */
  plagueUntil?: number;
  /** Objevené stavby cílové vsi (Ú6.14 – mlha války). */
  discovered: number[];
  /**
   * Rod vůdce – znalost z tažení dostane jen on (plán 2026-11-13 – Úloha 11; muži vazalů ve službě
   * ji svému rodu nedoplní). Chybí – bod z doby před Úlohou 11, rod se dohledá podle `playerId`.
   */
  houseId?: string;
  /**
   * Co muži tažení viděli na cizích mapách (Úloha 11 a kolo oprav – jako `JourneyState.seen`):
   * políčko `x,y` → `SeenCell` (stopa po `JOURNEY.trailStepM`, naposled viděné stavby včetně
   * opevnění, `since`). Jen záznam pro znalost rodu – boj ani pohyb ji nečtou. Takt ji nekopíruje:
   * mění se jen novým objektem. Shromaždiště tu není (hráč ho zná). Chybí – muži zatím cizí mapu
   * neviděli, nebo bod znalost nezapisuje (`recordsKnowledge`).
   */
  seen?: Record<string, SeenCell>;
  /** Proč se vrací (od fáze `returning`). */
  returnReason: CampaignReturnReason | null;
  /**
   * Ves cíle se vzdala (Začít znovu obránce – záměr `turn-back` se `surrender`) a vojsko se obrátilo
   * domů: kdo ji vzdal (`byPlayer`) a která ves. Není to vzdání vojvody (`BattleState.lordYielded`,
   * návrat `'yielded'`). Platí jen pro opakovaný restart téhož hráče po pádu
   * (pozná nájezd, kterému se ves už vzdala); restart pozdějšího držitele ji nebere. Chybí – ne.
   */
  yielded?: { byPlayer: string; villageId: string };
  /** Boj na mapě cíle (war.md – Boj; Ú6.8) – od prvního taktu nájezdu; chybí – zatím nebojovali. */
  battle?: BattleState;
  /**
   * Hosté z ochrany pánem, kteří se v boji bránili se vsí (vassalage.md – Ochrana vojskem): číslo
   * v boji (záporné) → osoba v domovské vsi. Chybí – žádní hosté nebo boj ještě nezačal.
   */
  guards?: CampaignGuard[];
  /**
   * Dny nájezdu (Ú6.7 – war.md, Ves během nájezdu nepracuje): ves → poslední den, na který tažení
   * poslalo `raid-day` (vojsko na její mapě). Chybí – žádná ves vojsko neviděla.
   */
  raidDays?: Record<string, number>;
  /**
   * Poslední den, jehož takty jsou do `tick` všechny spočtené (`dayOfTick(tick + 1) − 1`) – mez
   * bariéry vsí u tažení (Ú6.7, `holdDay`); úložiště ji čte bez hodin. Chybí (bod z doby před
   * Ú6.7) – bere se `day − 1` a doplní ji první takt.
   */
  throughDay?: number;
  /**
   * Posel do cílové vsi už šel (`army-seen` – war.md, Obránci: Kdy); chybí – ještě ne. Jen ze starých
   * bodů – od Úlohy 2 plánu 2026-11-09 se nezapisuje.
   */
  messengerSent?: true;
  /**
   * Domovské vsi mužů (id vsi → místo) – kam jdou hloučky po rozpadu (war.md – Velení: Rozpad);
   * ves, která tu chybí, nahradí shromaždiště.
   */
  homes?: Record<string, CampaignPlace>;
  /**
   * Poslední takt, kdy byl hráč u tažení (záměr `presence` nebo jiný jeho záměr) – živé vedení
   * (war.md – Velení: Hráč odejde od tažení). Chybí – počítá se od prvního taktu pochodu.
   */
  presenceTick?: number;
  /** Hráč je pryč déle než 1 herní den a vede zástupce (NPC); po návratu hráč velení převezme. */
  absent?: true;
  /**
   * Varování, poslové a útěk do hradiště (war.md; plán 2026-11-09): vsi, které vojsko spatřily,
   * jejich poslové a skupiny uprchlíků. Chybí – nikdo vojsko zatím nespatřil (i starší bod).
   */
  alarm?: CampaignAlarm;
}

/**
 * Záměr hráče – úkon tažení. Úloha 6.5: vyrazit ze shromaždiště, jít na místo (živé vedení),
 * obrátit domů. Rozkazy skupin, útok a vzdané doplní Ú6.8, Ú6.11 a Ú6.14.
 */
export type IntentBody =
  | { kind: 'set-out' }
  | { kind: 'march'; to: CampaignPlace }
  /**
   * Obrat domů; `reason` dává NPC velitel (bod zlomu, jídlo, nosnost), hráč obrací rozkazem.
   * `restart` – vůdce dal Začít znovu (war.md – Začít znovu během nájezdu; `restartGame`): obrat
   * platí, ať vede kdokoli (i NPC velitel nebo zástupce), a ze shromaždiště pošle muže domů.
   * `surrender` (jen s `restart`) – Začít znovu dal obránce: ves cíle se vzdala a připadla vůdci
   * (`restartGame` – `surrenderRaidedVillages`). Je to záměr obránce (`isDefenderIntent` – od vůdce
   * se zahodí), přítomnost vůdce nemění a tažení si zapíše `yielded`.
   */
  | { kind: 'turn-back'; reason?: CampaignReturnReason; restart?: true; surrender?: true }
  /** Rozkaz skupině (war.md – Změna rozkazu); `at` = místo pro „držet místo“. */
  | { kind: 'set-order'; group: number; order: GroupOrder; at?: Pos }
  /** Velitel v boji napadne muže (id bojovníka – `Fighter.id`). */
  | { kind: 'strike'; target: string }
  /**
   * Volba ke vzdaným (war.md – Velení, bod 8; Vzdaní, zajetí a výkupné): pobít / odvést / nechat
   * – platí pro vzdané, které vojsko ve skupině `group` dostane; šlechtice a muže rodu u NPC
   * velitele útočník vždy zajme.
   */
  | { kind: 'choose-surrendered'; group: number; choice: SurrenderOrder }
  /** Hráč je u tažení (otevřené tažení ve hře – Ú6.14); bez něj 1 herní den → zástupce, nebo rozpad. */
  | { kind: 'presence' }
  /**
   * Jen NPC velitel (Ú6.12): silné opevnění nenapadne a vezme, co je venku – boj končí, útočníci
   * drží ves mimo útočiště (war.md – Velení; fortifications.md – Postoje vsi s opevněním).
   */
  | { kind: 'plunder' }
  /*
   * Záměry obránce varované vsi (war.md – Varování, poslové a útěk do hradiště; plán 2026-11-09):
   * dává je hráč, kterému ves patří (`AlarmVillage.owner`), ne vůdce tažení.
   */
  /**
   * „Poslat posla“ – ves `village` pošle posla do hradiště pána: `personId` = muž, kterého hráč
   * vybral (muž rodu, který umí jezdit, jede na koni – Martin 9. 11. 2026); chybí – vesničan pěšky
   * (`messengerOf`).
   */
  | { kind: 'alarm-messenger'; village: string; personId?: number }
  /** „Ukrýt v lese“, „Do hradiště – jen lidé“, „Do hradiště – se vším“. */
  | { kind: 'alarm-flee'; village: string; mode: FlightMode }
  /** Hradiště `village` hráče pošle posly do vybraných vsí domény `to`. */
  | { kind: 'alarm-domain'; village: string; to: string[] }
  /**
   * Odpověď na dotaz vsi s vojvodou doma (war.md – Hráč ve vsi a mimo ni; `AlarmVillage.askedTick`):
   * zapisuje ji worker za vlastníka vsi, `seenTick` = poslední přítomnost hráče u hry oříznutá na
   * takt záměru, null – hráč u hry nebyl. Nic nedělá, jen ji tažení zapíše (`presenceTick`).
   */
  | { kind: 'alarm-presence'; village: string; seenTick: number | null }
  /**
   * „Vzdát vojvodu“ (war.md – Hráč ve vsi a mimo ni: „Když se hráč vzdá, vítěz ho zajme, odvede
   * a pak dojde k jednání“, Martin 14. 11. 2026): hráč vzdá svého muže ve vsi `village`. Jde jen
   * pro cíl tažení, dokud nájezd není rozhodnutý, se skupinou vojska na mapě cíle a s vojvodou
   * doma; vojvoda je vždy zajat a nájezd končí (návrat `'yielded'`).
   */
  | { kind: 'lord-surrender'; village: string };

/** Záměr s taktem, ve kterém platí (teď + 2), a pořadím zápisu `seq` (v taktu podle něj). */
export interface CampaignIntent {
  tick: number;
  seq: number;
  byPlayer: string;
  body: IntentBody;
}

/** Mapa políčka pro tažení: krajina, vrstva překážek a vsi na ní. */
export interface CampaignMap {
  landscape: Landscape;
  obstacles: ObstacleLayer | null;
  /** Vsi na mapě – mřížka pochodu bere cesty a opevnění první z nich (víc vsí doplní Ú6.7). */
  villageIds: readonly string[];
  /**
   * Vstupy hotových zemských stezek sousedních vsí na tuto mapu (`trailEntriesOf` – trade.md,
   * Pokračování na sousední mapě); mřížka z nich odvodí osy pokračování (`continuationsOf`).
   * Chybí = žádné.
   */
  trailEntries?: readonly TrailEntry[];
  /**
   * Seed počasí mapy bez vsi (plán mostů – Úloha 17): sídla (`settlement.weather_seed`), prázdné
   * mapy `cellWeatherSeed` – povodeň zavře brody (`mapFordsClosed`). Mapa se vsí bere počasí vsi.
   * Chybí nebo null = povodeň není (testy, mapy bez počasí).
   */
  weatherSeed?: number | null;
}

/**
 * Vstup zemské stezky sousední vsi na mapu (plán 2026-11-16-dense-forest – Rozhodnutí 13): bod
 * na okraji této mapy (`edgeCrossing` bodu okraje výstupu stezky) a den dostavění stezky –
 * pokračování platí od dne po něm (`builtDay < day`).
 */
export interface TrailEntry {
  point: RoadPoint;
  builtDay: number;
}

/**
 * Odkud přijdou posily do vsi (plán 2026-12-10-bridge-defence – Rozhodnutí plánu 3; groups.md,
 * řádek 37 – svolaní vazalové, pomoc pána): políčko světa, odkud jdou (sídlo vazala, ves odesílatele
 * zásilky mužů, políčko skupiny).
 */
export interface ReinforcementOrigin {
  cell: GridCell;
  /** Místo skupiny, stojí-li už na mapě vsi; chybí – přijdou přes okraj od `cell`. */
  pos?: Pos;
}

/**
 * Svět tažení – čte ho čistá `stepCampaign`, proto synchronní. `null` = data ještě nejsou
 * (nenačtená mapa, ves bez potřebného dne – bariéra Ú6.7): takt se zastaví a volající je načte
 * a pokračuje; výsledek se tím nezmění.
 */
export interface CampaignWorld {
  clock: WorldClock;
  landscapeOf(cell: GridCell): CampaignMap | null;
  /**
   * Stav vsi pro den `day` – ke konci dne `day − 1` (bariéra Ú6.7: ves ještě bez dne `day − 1`
   * → null). Ves dopočtená dál (dřív, než ji tažení drželo) dá svůj stav.
   */
  villageAt(villageId: string, day: number): VillageState | null;
  /**
   * Ves `villageId` neexistuje – svět ji zkusil načíst a není (zanikla). Odliší „ves ještě nemá
   * den“ (`villageAt` vrátí null a krok čeká) od „ves není“: výjezd, jehož domovská ves zanikla,
   * skončí (`stepJourney`). Neví-li svět (ves ještě nenačítal, nebo dotaz nemá), false – krok čeká.
   * Tažení se neptá.
   */
  villageGone?(villageId: string): boolean;
  /**
   * Hráč, kterému ves na mapě cíle patří (upozornění „Cizí vojsko u …!“), a jméno vsi; neví-li
   * svět, null a nikdo se nevaruje.
   */
  watcherOf?(villageId: string): { playerId: string; name: string } | null;
  /**
   * Je vojsko hráče `armyPlayerId` pro ves neškodné (vlastní, pána nebo vazalů – `isHarmlessArmy`)?
   * Neví-li svět, vojsko škodí.
   */
  harmless?(villageId: string, armyPlayerId: string): boolean;
  /*
   * Varování, poslové a útěk do hradiště (plán 2026-11-09 – Úloha 6; worker je skládá z portu
   * `AlarmOwnerPort`): `null` = svět ještě nenačetl (takt se zastaví a volající je načte). Bez portu
   * rod vsi neznámý (rozhoduje pravidlo), hradiště ani doména žádné.
   */
  /** Kdo za ves rozhoduje (hráč, NPC rod). */
  alarmOf?(villageId: string): AlarmOwner | null;
  /**
   * Kandidáti hradišť vsi – vsi vlastního rodu (kromě ní) a přímých pánů (Otevřené 1); tažení si
   * vybere ty do `WAR.alarm.refugeMaxCells` políček.
   */
  refugeHostsOf?(villageId: string): { villageId: string; cell: GridCell }[] | null;
  /**
   * Vsi domény hradiště – vlastní rod a přímí vazalové (Otevřené 5); tažení si vybere ty do
   * `WAR.alarm.domainRadiusCells` políček od místa spatření.
   */
  domainOf?(villageId: string): { villageId: string; cell: GridCell }[] | null;
  /**
   * Odkud ves čeká posily – svolaní vazalové a Ochrana od pána na cestě (plán
   * 2026-12-10-bridge-defence – Rozhodnutí plánu 3; hodnota mostu – `bridgeValue`). `null` = svět je
   * ještě nenačetl (takt čeká – `MissingData`); port bez posil – prázdný seznam.
   */
  reinforcementsOf?(villageId: string): readonly ReinforcementOrigin[] | null;
  /**
   * Jméno vsi (kronika a upozornění – „Lidé odešli do hradiště {jméno}.“; Úloha 8). Svět ho zná
   * s načteným stavem vsi; neví-li, null – text bez jména.
   */
  villageNameOf?(villageId: string): string | null;
  /**
   * Hlídky na mapě `cell` (body registru – `PatrolRepository.onCells`; plán 2026-12-05-patrols,
   * Úloha 11): výprava pěšky se u nich rozhodne (`patrolStep`); tažení se ptá jen s cílem hlídka
   * na mapu cíle (`meetsPatrol` – Úloha 12), jinak hlídky nevidí (Rozhodnutí plánu 9). `null` = svět je ještě nenačetl (takt čeká – `MissingData` s políčkem, dopočet je načte);
   * bez dotazu žádné hlídky.
   */
  patrolsOn?(cell: GridCell): readonly PatrolPoint[] | null;
  /**
   * Skupiny výprav na mapě `cell` z jejich kontrolních bodů v okamžiku kroku (groups.md – Rozhodnutí
   * plánu 4; `journey-fight.ts` – cíl Útoku a další cíl po vyhraném boji). `null` = svět je ještě
   * nenačetl (takt čeká – `MissingData` s políčkem); bez dotazu žádné skupiny.
   */
  partiesOn?(cell: GridCell): readonly PartyPresence[] | null;
  /**
   * Stáda bez pasáka jiných výprav na mapě `cell` z jejich kontrolních bodů (`strayHerdsIn`; plán
   * 2026-12-08-captives-forest-herds – Úloha 14): kdo u nich stojí, pošle nárok (`claimStrayHerds`).
   * `null` = svět je ještě nenačetl (takt čeká – `MissingData` s políčkem); bez dotazu žádná.
   */
  herdsOn?(cell: GridCell): readonly StrayHerd[] | null;
  /**
   * Karavany kupců na mapě `cell` v okamžiku kroku (groups.md – bod 24; plán 2026-12-06-groups –
   * Úloha B14; `journey-caravan.ts` – cíl Útoku a kořist). `null` = svět je ještě nenačetl (takt
   * čeká); bez dotazu žádné karavany.
   */
  caravansOn?(cell: GridCell): readonly CaravanPresence[] | null;
  /**
   * Stopy přepadení karavan na mapě `cell` (news.md – Přepadení karavany, bod 2; plán zpráv –
   * Úloha 7): kdo z výpravy projde do `TIDINGS.traceReachM` od místa boje, zprávu zná
   * (`journeyTidings`). `null` = svět je ještě nenačetl (takt čeká); bez dotazu žádné stopy.
   */
  raidTracesOn?(cell: GridCell): readonly RaidTraceSpot[] | null;
  /**
   * Rody ve válce s rodem výpravy v okamžiku kroku (groups.md – Rozhodnutí plánu 7: po vyhraném
   * boji další skupina rodu ve válce v dohledu); chybí – žádné.
   */
  enemyHouses?: ReadonlySet<string>;
  /**
   * Rody, v jejichž vsích si skupiny výpravy doplní jídlo na cestu (groups.md – bod 22; plán
   * 2026-12-06-groups – Úloha B1b): vlastní rod výpravy, pán a vazalové s živou dohodou v okamžiku
   * kroku; rod vsi na mapě hloučku z `alarmOf`. Chybí – jen v domovské vsi.
   */
  foodHouses?: ReadonlySet<string>;
  /**
   * Vsi rodu, kterému patří ves `villageId` (včetně ní), podle id – z nich se platí obchod skupiny
   * mincemi rodu (groups.md – Obchod skupiny ve vsi, bod 3; plán 2026-12-11-group-trade – Úloha 3).
   * `null` = svět je ještě nenačetl (takt čeká – `MissingData`); chybí-li metoda, rod zná jen tuto ves.
   */
  houseVillagesOf?(villageId: string): readonly string[] | null;
  /**
   * Mřížky pochodu napříč voláními (worker) – jen zrychlení; bez ní se mřížka staví jednou na
   * volání.
   */
  grids?: MarchGridMemo;
}

/** Druhy upozornění tažení a výjezdu vojvody (aplikace je přidá do `PlayerNoticeKind`). */
export type CampaignNoticeKind =
  | 'campaign-returned'
  | 'foreign-army'
  | 'campaign-disbanded'
  /** Varování, poslové a útěk do hradiště (war.md): ves ví o vojsku, uprchlíci došli / dostiženi, posel chycen. */
  | 'army-warned'
  | 'refuge-arrived'
  | 'refuge-caught'
  | 'messenger-caught'
  /** Výjezd vojvody (lord-control.md – Na místě a návrat): vojvoda se vrátil domů (`stepJourney`). */
  | 'journey-returned'
  /** Hlídka na cestě nepustila hlouček výpravy dál (patrols.md – Rozhodnutí plánu 8; `patrolStep`). */
  | 'patrol-stopped'
  /**
   * Skupina výpravy napadla skupinu hráče (groups.md – bod 9; `openFight`) – hráči napadené skupiny,
   * payload `{ villageId, houseId, name? }` (domovská ves napadené skupiny, rod útočníka a jméno jeho
   * hlavy – jméno doplní worker, `stepJourneys`).
   */
  | 'party-attacked'
  /**
   * Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade – Úloha 3):
   * hráči skupiny, payload `{ journeyId, hostId, give, wants, payCoins, receiveCoins }` (provedeno),
   * resp. `{ journeyId, hostId, reason }` (odmítnuto – `reason` je důvod pro hráče).
   */
  | 'group-traded'
  | 'group-trade-refused';

/** Upozornění pro hráče z taktu tažení nebo výjezdu. */
export interface CampaignNotice {
  playerId: string;
  kind: CampaignNoticeKind;
  payload: Record<string, unknown>;
  gameDay: number;
  /**
   * Klíč upozornění – `camp:<id>:<takt>:n<pořadí>` / `journey:<id>:<takt>:n<pořadí>` doplní krok
   * po každém taktu; doručení téhož klíče podruhé (pád workeru před smazáním schránky) se zahodí.
   */
  ref?: string;
}

/** Události do vsí a upozornění spočtené do kontrolního bodu, které ještě nejsou doručené. */
export interface CampaignOutbox {
  villageEvents: NewVillageEvent[];
  notices: CampaignNotice[];
  /**
   * Znalost map pro rod (výjezd – plán 2026-11-13, Úloha 10; tažení – Úloha 11): sloučí se do
   * úložiště znalosti rodu; sloučení je idempotentní, takže doručení po pádu znovu je bezpečné.
   */
  knowledge?: {
    houseId: string;
    cell: GridCell;
    seen: SeenCell;
    /** Den taktu bodu – zpráva rodu o mapě (`recordTravelReports`); starší schránky ho nemají. */
    day?: number;
    /** Ráz krajiny mapy (`landscapeGist`) – z mapy, kterou bod načetl; starší schránky ho nemají. */
    gist?: CellGist;
  }[];
  /**
   * Záměry výpravám – ztráty hlídky z boje s tažením (Úloha 12) a záměry z boje skupin výprav
   * (`engaged`, `army-losses`, `released` – plán 2026-12-06-groups, Úloha A3); doručení
   * (`deliverFightOutbox`) je zařadí cílovým výpravám v pořadí pole.
   */
  journeyCommands?: FightCommand[];
  /** Útoky, kterými vzniká válka (boj s hlídkou, otevření boje skupin); `startWarByAttack`. */
  attacks?: CampaignAttack[];
  /** Předání jednotek výpravám jiných hráčů (`deliverAdoptions`); chybí – žádné. */
  adoptions?: UnitAdoption[];
}

/** Výsledek `stepCampaign`. */
export interface CampaignStep {
  state: CampaignState;
  /** Události do schránek vsí – `ref` = `camp:<id>:<takt>:<n>` (opakování se zahodí). */
  villageEvents: NewVillageEvent[];
  notices: CampaignNotice[];
  /**
   * Znalost map pro rod vůdce (Úloha 11): mapa cíle se stopou a objevenými obydlími, když nájezd
   * skončí, a stopy všech cizích map na konci tažení; bez vydání chybí.
   */
  knowledge?: KnowledgeOut[];
  /** Ztráty hlídky z boje pro výpravu (Úloha 12); bez boje s hlídkou chybí. */
  journeyCommands?: CampaignJourneyCommand[];
  /** Útoky, kterými vzniká válka (Úloha 12); bez boje s hlídkou chybí. */
  attacks?: CampaignAttack[];
  /**
   * Takt se zastavil – chybí tyto mapy a vsi, nebo (`presence`, seznamy prázdné) varovaná ves se
   * v posledním spočteném taktu zeptala na přítomnost hráče a tažení čeká na odpověď
   * (`pauseOnAsk`); null = spočteno do `toTick`.
   */
  waiting: { cells: GridCell[]; villageIds: string[]; presence?: true } | null;
}

/**
 * Stopa přepadení karavany na mapě – fakta kroku výpravy (`CampaignWorld.raidTracesOn`): políčko
 * a den přepadení, místo boje `at` (m; chybí u stop z doby před 8. 12. 2026 – platí pro celou mapu).
 */
export interface RaidTraceSpot {
  cell: GridCell;
  day: number;
  at?: { x: number; z: number };
}
