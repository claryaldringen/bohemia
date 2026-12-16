import type { ChurchStock } from '../village/core/church-stores';
import type { NewVillageEvent } from '../village/core/inbox';
import type { GridCell } from '../village/people/world-grid';
import type {
  AttackedStructureRef,
  CaptureRef,
  CartKind,
  CraftRaw,
  HerdSpecies,
  Person,
  PersonRef,
  Prisoner,
  RaidLoot,
  TradeGoods,
} from '../village/types';
import type { CampaignAlarm } from './alarm-types';
import type { BattleSide, BattleState } from './battle';
import type {
  AdoptBody,
  CampaignAttack,
  CampaignGroup,
  CampaignGuard,
  CampaignLoot,
  CampaignTarget,
  SurrenderOrder,
  FightCommand,
  CampaignNotice,
  CampaignPlace,
  CampaignVillage,
  IntentBody,
  UnitAdoption,
} from './war-types';
import type { HuntBeaters, HuntStart } from './hunt-beaters';
import type { HuntFight } from './hunt-fight';
import type { Pos } from './march-grid';
import type { JourneyPatrolSpot, PatrolSettings } from './patrol-types';
import type { KnowledgeOut, SeenCell } from './seen';
import type { Tiding, TidingFact } from '../world/tidings';

// Stav výpravy (expeditions.md; plán 2026-11-14 – Úloha 1; dřív výjezd vojvody – lord-control.md).
// Výprava stojí vedle tažení – nemá válku ani cílovou ves – a sdílí s ním takty, pohyb po mapách
// a svět. Jedna výprava na domovskou ves hráče, v ní libovolně skupin hráče (`parties`) a jejich
// hloučků (`groups` – lidé na jednom místě). Stav je JSON (kontrolní bod v úložišti): po načtení
// z JSON musí výprava pokračovat bit po bitu stejně. Starší body (jedna skupina) převede
// `upgradeJourney` (`journey-upgrade.ts`).

/**
 * Fáze skupiny, jak ji vidí hráč: venku (jde nebo čeká na místě) → návrat domů → konec (pohled
 * `expeditionViewsFor`; fáze celého stavu ve starších bodech).
 */
export type JourneyPhase = 'out' | 'returning' | 'done';

/**
 * Kůň u jezdce (expeditions.md – Koně): `ridden` – jezdec na něm sedí, `led` – sesedl mimo ves
 * a vede ho za uzdu (jde pěšky).
 */
export type MemberHorse = 'ridden' | 'led';

/** Člověk výpravy – osoba zůstává ve stavu domovské vsi (`away: journey`), tady je její stav na cestě. */
export interface JourneyMember {
  ref: PersonRef;
  /** Vojvoda – hráčův muž; skupina, která ho ztratí, se vrací sama a rozkazy hráče neplatí. */
  lord: boolean;
  /** Na svém koni (lord-control.md – Kdo jede: Kůň); vždy s `horse: 'ridden'`. */
  mounted: boolean;
  /**
   * Jezdec – id jeho jezdeckého koně v ohradě domovské vsi (`Horse.riderId`; `riderHorse`). Chybí –
   * není jezdec, nebo starší bod (ves o koni neví).
   */
  horseId?: number;
  /** Kůň u sebe (`MemberHorse`); chybí – kůň je v ohradě a jezdec jde pěšky. */
  horse?: MemberHorse;
  /** Síla při vyslání (`lineManStrength`). */
  strength: number;
  /** Síla na koni se svým koněm (`lineManStrength`); chybí – jako pěšky. */
  strengthMounted?: number;
  /** Dovednost boje 0–100 při vyslání (šelmy – lord-control.md, Nebezpečí). */
  fight: number;
  /** Zdraví 0–100 (`WAR.combat.health`); zima ani hlad ho na výpravě neubírají. */
  health: number;
  /** Pěší raněný zpomalí skupinu jako u vojska (war.md – Ztráty). */
  wounded: boolean;
  /** Den, kdy byl raněn; chybí – není raněný. */
  woundedDay?: number;
  /** `fallen` – padl, nebo zemřel doma (stáří, hlad) a ve stavu domovské vsi už není. */
  status: 'active' | 'fallen';
  /** Hlouček (`JourneyGroup.id`), ve kterém je. */
  group: number;
  /** Jméno do upozornění („Bořivoj se vrátil.“); chybí = beze jména. */
  name?: string;
  /** Žena („Dobrava se vrátila.“); chybí = muž. */
  female?: true;
  /** Den narození – vůdce skupiny je nejstarší (`partyLeader`); chybí = nejmladší. */
  bornDay?: number;
  /** Dovednost luku 0–100 (`ArmsSkills.bow` – muž rodu a lukař); chybí = 0. Boj je `fight`. */
  bow?: number;
  /** Jízda 0–100 (`ArmsSkills.riding`); chybí = 0. */
  riding?: number;
  /** Muž rodu (`isLineMan`) – na lovu nosí luk a padlý zemře 1 : 3; chybí = vesničan. */
  line?: true;
  /**
   * Odzbrojený (příkaz `disarm`; village-conquest.md – Odzbrojit a nastěhovat se): do konce výpravy
   * neozbrojený (`memberFightStrength`), nestřílí. Luk a toulec má dál u sebe – do zásob vsi je
   * odevzdá až při nastěhování. Chybí – ne.
   */
  disarmed?: true;
  /**
   * Má luk (archery.md – Pravidla 1; `Person.hasBow` při vyslání). Chybí – bod uložený před
   * toulcem: luk má muž rodu (`line`; `memberHasBow`). Zapisuje se jen, liší-li se od toho.
   */
  hasBow?: boolean;
  /** Síla šípu lukaře (`bowyerKit`; archery.md – Lukař, bod 15); chybí – střílí svou silou. */
  bowStrength?: number;
  /**
   * Šípy v toulci (archery.md – Pravidla 1.1 a 5; 0–24): ubývají výstřelem, přibývají sbíráním
   * a po boji; ves je po dobu pryč nemění, domů je vrátí `away-ends.quivers`. Chybí – plný toulec.
   */
  quiver?: number;
  /**
   * Svolaný na službu, která začne až na srazu (groups.md – 12k; `journey-service.ts`): vazal ho
   * vede sám nebo ho vede NPC vojvoda – služba trvá tolik dní od dne, kdy jeho hlouček poprvé stane
   * (pak `serviceUntil`). Chybí – nesvolaný, nebo služba už běží.
   */
  serviceDays?: number;
  /**
   * Den konce služby svolaného (groups.md – 12k): do té doby jeho skupina na srazu bez rozkazu
   * nečeká jen `JOURNEY.waitDays`; v tento den jde domů sám (skupina `serviceOver`), i když je ve
   * skupině pána. Chybí – nesvolaný.
   */
  serviceUntil?: number;
  /**
   * Ves ho počítá jako útočníka lovu `huntId` (`away.huntId` – práce vsi ho bere jako doma;
   * plán 2026-11-22-hunting – Rozhodnutí 3): nový člověk ze vsi, který přišel povelem `strike`.
   * Zůstane-li venku jako běžná výprava (rozkaz ven), ves dostane `hunt-leave` a značka zmizí;
   * chybí – ves ho počítá jako pryč (kdo byl ve výpravě už předtím).
   */
  huntId?: number;
  /**
   * Obilí, které nese k jídlu (kg; groups.md – body 4, 10, 21–23; plán 2026-12-06-groups – Úloha
   * B1): vzal si ho ze zásob vsi na `GROUP.foodDays` dní (`takeTravelFood`), jí z něj každý den
   * (`roadFoodDay`), doma si ho doplní; po vyjedení může dezertovat. Chybí – člověk z výpravy
   * vyslané dřív: jí doma (`PersonAway.fed` chybí).
   */
  foodKg?: number;
  /**
   * Uloupené jídlo, které nese (kg; groups.md – body 4 a 10; plán 2026-12-06-groups – Úloha B4):
   * kořist z nájezdu do nosnosti `WAR.carryKg.man` spolu s `foodKg` (`takeSpoils`). Jí z něj, když
   * vlastní dojde (`eatOnRoad`); po návratu jde do zásob vsi. Vosk z kostela (plán
   * 2026-12-10-church-attack – Rozhodnutí plánu 10) v něm váží, ale nejí se. Chybí – nic.
   */
  lootKg?: number;
  /**
   * Uprchlý zajatec, který jde domů sám (předání – `adoptUnits`; plán 2026-12-08-captives-forest-herds,
   * Úloha 2): klíč zajetí – ves ho má pryč v zajetí, po dojetí domů dostane `captive-returns`
   * (`finishGroup`), ne `away-ends`. Chybí – člověk výpravy jako jiní.
   */
  escapee?: string;
  /**
   * Utekl do lesa při varování (předání – Úloha 12 plánu 2026-12-08-captives-forest-herds): klíč
   * útěku, o jehož převzetí ves ještě neví – výprava jí pošle `refuge-joined` a značku smaže.
   */
  refuge?: string;
  /**
   * Obránce mostu, kterého poslal správce (plán 2026-12-10-bridge-defence – Úloha 4): klíč předání,
   * o kterém ves ještě neví – výprava jí pošle `defence-joined` a značku smaže (`journey-defence.ts`).
   */
  defence?: string;
  /**
   * Zajatec – cizí člověk, který se vzdal lidem výpravy (`journey-captives.ts`; groups.md, řádky
   * 39–40; plán 2026-12-08-captives-forest-herds, Úloha 4): poslouchá rozkazy Jdi a Domů (do vsi
   * věznitele), ale neútočí, nehlídá, nesedlá a nebojuje. `ref` nese jeho ves – čísla lidí se mezi
   * vsemi opakují, člověka výpravy proto určuje ves a číslo (`memberKey`). Chybí – vlastní člověk.
   */
  captive?: MemberCaptive;
}

/** Kam zajatec patří: jeho ves, její hráč a rod a dvorec vsi (`addHome`, až půjde domů sám). */
export interface CaptiveHome {
  villageId: string;
  playerId: string;
  houseId: string;
  home: CampaignVillage;
}

/** Značka zajatce ve výpravě věznitele (`JourneyMember.captive`). */
export interface MemberCaptive {
  /** Klíč zajetí `journey:<id výpravy>:<ves>:<osoba>` (`prisonerKey`) – ves ho má pryč v zajetí. */
  prisonerId: string;
  /** Jeho ves; null – kupec karavany bez domova (odejde ze světa). */
  home: CaptiveHome | null;
  /** Ves skupiny, která ho zajala – „Domů“ zajatce vede sem (Rozhodnutí plánu 2). */
  captorVillageId: string;
  /** Den zajetí. */
  sinceDay: number;
  /** Snímek osoby ke dni zajetí (portrét, víra, věk). */
  person: Person;
}

/** Hlouček – lidé jedné skupiny na jednom místě (tvar tažení, bariéra vsí čte `groups[].cell`). */
export interface JourneyGroup extends CampaignGroup {
  /** Skupina hráče (`JourneyParty.id`), ke které hlouček patří. */
  party: number;
  /**
   * Hlídky (klíče bodů registru – `patrolKey`), kterým hlouček zaplatil a z jejichž dohledu ještě
   * neodešel (patrols.md – Rozhodnutí plánu 8; `patrolStep`) – znovu jim neplatí. Chybí – žádné.
   */
  paidPatrols?: string[];
  /**
   * Herní den, kdy hlouček naposled zastavila hlídka (`patrolStep`): stojí na posledním místě mimo
   * dohled a další den to zkusí znovu (vlastní lidé u vlastní hlídky, návrat domů). Smaže ho
   * průchod a nový rozkaz. Chybí – nikdo ho nedrží.
   */
  patrolHeld?: number;
  /**
   * Hlouček jde vejít do budovy (`journey-inside.ts`; groups.md, řádky 40 a 44; plán
   * 2026-12-08-captives-forest-herds – Úlohy 7 a 10): až dojde ke dveřím, do domu zajatci vejdou
   * (`inside`) a ostatní stojí u dveří, do lesa vejde celý hlouček, do kostela vlastní lidé, kolik
   * se vejde (plán 2026-12-10-church-attack – Úloha 6). Smaže ho nový rozkaz (`orderParty`). Chybí –
   * nikam nevchází.
   */
  entering?: EnterTarget;
  /**
   * Hlouček je uvnitř budovy (`journey-inside.ts`): nejde a nikdo ho nevidí; v domě nejí z výpravy,
   * v lese a v kostele jí, co nese. Ven ho pustí rozkaz Vyjít (`exit`), zánik budovy (dům shořel, les
   * vykácen, kostel vyhořel) nebo cíl, který dostal (návrat domů, dezerce) – vyjde na `door`. Chybí –
   * venku.
   */
  inside?: GroupInside;
  /**
   * Takt, od kterého hlouček stojí jako stádo bez pasáka (kusy bez živého člověka, který není zajatec –
   * `isStray`; groups.md, řádek 49; plán 2026-12-08-captives-forest-herds – Úloha 13): po
   * `HERDS.strayHomeDays` jde do vsi, odkud kusy jsou. Chybí – má pasáka (nebo kusy nemá).
   */
  strayTick?: number;
  /**
   * Hlouček je vůz bez vozky u hustého lesa (`journey-cart-stand.ts`; groups.md, doplnění 10. 12. 2026):
   * vozy zůstaly na kraji lesa, lidé vešli – `cartDoor` jsou dveře lesa, kam vešli (vlastní lidé,
   * kteří z lesa vyjdou, vůz vezmou, i když stojí dál než `HERDS.herderM`). Chybí – jiný hlouček.
   */
  cartDoor?: Pos;
  /**
   * Lidé vozy u lesa vynášejí (`haulAtDoor`; groups.md, doplnění 10. 12. 2026 – Vynášení): `by` je
   * hlouček, který nosí, `nextTick` takt, kdy donese další cestu (null – první cesta ještě nedošla ke
   * dveřím). `load` – opačný směr: lidé po výstupu z lesa nosí náklad nad nosnost zpět na vůz
   * (`loadStep`), `goal` je klíč jejich cíle při začátku (změna = nový rozkaz). Chybí – nikdo nenosí.
   */
  haul?: { by: number; nextTick: number | null; load?: { goal: string } };
}

/**
 * Kus dobytka mimo ves (groups.md, řádky 47–49; plán 2026-12-08-captives-forest-herds – Úloha 13):
 * nemá věk ani vlastní polohu – jde v hloučku `group` za jeho lidmi (pasák), tempem stáda. `villageId`
 * – ves, odkud kus je: stádo bez pasáka se vrací sem. Doma se kusy sečtou do stád vsi jako dospělé
 * (`herd-in`).
 */
export interface JourneyAnimal {
  id: number;
  species: HerdSpecies;
  villageId: string;
  group: number;
}

/**
 * Budova, do které hráč pošle lidi (groups.md, řádky 40 a 44): dům `dwellingId` vsi `villageId`
 * (pravé tlačítko na dům vlastní vsi), nebo hustý les – místo kliknutí `pos` na mapě `cell` (les je
 * oblast hustého lesa pod ním, vchází se dveřmi nejblíž kliknutí – `forest-regions.ts`; plán
 * 2026-12-08-captives-forest-herds – Úloha 10), nebo kostel `churchId` vlastní vsi `villageId`
 * (groups.md, řádek 55; plán 2026-12-10-church-attack – Úloha 6).
 */
export type EnterTarget =
  | { kind: 'house'; villageId: string; dwellingId: number }
  | { kind: 'church'; villageId: string; churchId: number }
  | {
      kind: 'forest';
      cell: GridCell;
      pos: Pos;
      /** Útěk při varování (Úloha 12) – rod nepřítele, před kterým se lidé ukryli; z webu nejde. */
      byAlarm?: { threat: string };
    };

/**
 * Kde hlouček uvnitř je: dům a jeho dveře, kostel vlastní vsi a jeho dveře (`churchDoor`; plán
 * 2026-12-10-church-attack – Úloha 6), nebo les `forestId` (`forestRegionAt`) na mapě `cell` a dveře,
 * kterými vešel (`door` – kam vyjde), takt, kdy vešel. `byAlarm` – do lesa ho poslalo varování
 * (Úloha 12 plánu).
 */
export type GroupInside =
  | {
      kind: 'house';
      villageId: string;
      dwellingId: number;
      door: Pos;
      enteredTick: number;
    }
  | {
      kind: 'church';
      villageId: string;
      churchId: number;
      door: Pos;
      enteredTick: number;
    }
  | {
      kind: 'forest';
      cell: GridCell;
      forestId: number;
      door: Pos;
      enteredTick: number;
      /**
       * Do lesa ho poslalo varování (Úloha 12 plánu): rod nepřítele `threat` a poslední den, kdy
       * nepřítel stál na mapě (`threatDay`) – den nato skupina vyjde a jde domů sama
       * (`alarmForestStep`); hráč ji smí vyvést dřív.
       */
      byAlarm?: { threat: string; threatDay: number };
    };

/**
 * Skupina hráče (expeditions.md – Výběr a skupina): lidé, kteří dostali společný rozkaz. Všechny
 * její hloučky jdou ke stejnému cíli tempem nejpomalejšího ze skupiny a splynou, když stojí na
 * stejném místě.
 */
export interface JourneyParty {
  id: number;
  /** Venku (jde nebo čeká na místě), nebo návrat domů. */
  phase: 'out' | 'returning';
  /**
   * Takt, od kterého stojí všechny hloučky skupiny – od něj běží čekání (`JOURNEY.waitDays`);
   * null = některý hlouček jde.
   */
  arrivedTick: number | null;
  /** Rozkaz „Přes okraj“ – hlouček zastaví, jakmile vstoupí na sousední mapu cíle. */
  crossing?: true;
  /**
   * Práce s koňmi doma (osedlání, sesednutí – `journey-horses.ts`): do `untilTick` hloučky skupiny
   * stojí a rozkazy jen zapíší cíl; chybí – nikdo s koňmi nepracuje.
   */
  horseWork?: HorseWork;
  /**
   * Útočí na zvíře lovu (povel `strike`; plán 2026-11-22-hunting – Úloha 7): každý člen stojí ve
   * vlastním hloučku, jehož poloha je poloha bojovníka souboje; čekání (`waitDays`) neběží. Po konci
   * lovu jde skupina domů s honci; jiný rozkaz lov opustí (`leaveHunt`). Chybí – neloví.
   */
  hunting?: true;
  /**
   * Hlídka na cestě (patrols.md; plán 2026-12-05-patrols – Úloha 1): nastavení hlídání, vždy
   * s blokováním některého směru – skupina pak nečeká `waitDays` a stojí, dokud ji hráč neodvolá.
   * Platí, až skupina stojí; rozkaz (`go`, `cross`, `home`) i odvolání (`recall`) ho smažou. Chybí –
   * skupina jen stojí (nebo jde).
   */
  patrol?: PatrolSettings;
  /**
   * Hlídku poslal správce vsi (plán 2026-12-05-patrols – Úloha 7 – záměr `patrol` s `bySteward`);
   * chybí – hráč. Jen s `patrol`: nastavení hráče, rozkaz i odvolání značku smažou.
   */
  bySteward?: true;
  /**
   * Dezertéři z hladu (groups.md – bod 4; plán 2026-12-06-groups – Úloha B1): jdou sami domů
   * (`returning`) a rozkazy hráče neplatí. Chybí – skupina poslouchá.
   */
  deserter?: true;
  /**
   * Svolaným skončila služba (groups.md – 12k; `journey-service.ts`): jdou sami domů (`returning`)
   * a rozkazy pána neplatí. Chybí – skupina poslouchá.
   */
  serviceOver?: true;
  /**
   * Útok (groups.md – Rozhodnutí plánu 1–8; `journey-fight.ts`): skupina jde k cíli, v dohledu
   * s ním bojuje (`JourneyState.fights`); čekání (`waitDays`) neběží. Rozkaz Jdi, Přes okraj a Domů
   * útok smaže a lidi z boje vyvede (`leaveFights`), stejně návrat domů bez rozkazu. Chybí – neútočí.
   */
  attack?: FightTarget;
  /**
   * Místo Stráže (groups.md, bod 20; plán 2026-12-06-groups – Úloha A5): hlídka (`patrol`) za války
   * sama zaútočila na nepřítele blíž než `WAR.holdPlaceM` – po útoku se sem vrátí a hlídá dál. Jen
   * s `attack`; konec útoku ho smaže. Chybí – útok na rozkaz (nebo neútočí).
   */
  guardAt?: CampaignPlace;
  /**
   * Napadená skupina (groups.md – Rozhodnutí plánu 9; plán 2026-12-06-groups – Úloha A2): její lidé
   * bojují jako obránci v boji `fightId` výpravy `journeyId` (záměr `engaged`) – skupina stojí,
   * rozkazy hráče jejím lidem neplatí a čekání (`waitDays`) neběží, dokud nepřijde `released`
   * téhož boje. `side` – skupina se do boje přidala k útočníkům (groups.md, bod 30; Úloha A6), chybí –
   * je mezi napadenými. `then` – rozkazy hráče, které lidé skupiny provedou po konci boje, když je
   * boj nestihl přijmout (`order` s `fight`). Chybí – v boji jiné výpravy není.
   */
  engaged?: FightRef & { side?: 'attack'; then?: { people: number[]; order: DefendLeave }[] };
  /**
   * Útok na skupinu, která už bojuje v boji jiné výpravy (groups.md, bod 30; Úloha A6): skupina stojí
   * v dohledu a čeká, až ji ten boj přijme na stranu `side` (záměr `engaged`) – výprava, které boj
   * patří, ji najde ve faktech (`PartyPresence.joining`). Jen s `attack`; konec útoku ho smaže.
   * Chybí – nečeká.
   */
  joining?: FightSeat;
  /**
   * Co se vzdanými po nájezdu skupiny na ves (groups.md – bod 10; plán 2026-12-06-groups – Úloha B4;
   * tlačítka Pobít / Odvést / Nechat): platí i pro vzdané a raněné muže rodu a šlechtice. Jen starší
   * body – od Úlohy 5 plánu 2026-12-08-captives-forest-herds se nenastavuje a skupina bez ní zajímá
   * vzdané jako jednotky (`RaidHost.captivesAsUnits`).
   */
  surrendered?: SurrenderOrder;
  /**
   * Skupinu vede NPC velitel – člověk `personId` výpravy (groups.md – body 12d a 13; plán
   * 2026-12-06-groups – Úloha B7; `journey-npc.ts`): na ves útočí jako tažení vedené NPC (cíl,
   * prolomení, ústup – `npc-commander.ts`), hráč mu dává rozkazy jen celé skupině (Jdi, Útok, Stráž,
   * Domů), jednotlivé lidi neřídí. Chybí – skupinu řídí hráč.
   */
  npcLead?: { personId: number };
  /**
   * Velitel skupiny padl (nebo z ní odešel) a nemá dědice mezi jejími lidmi (groups.md – Padne-li
   * velitel; `npcSuccession`): skupina stojí bez velitele, hráč jí rozkazy nedává a po
   * `JOURNEY.waitDays` bez rozkazu (od pádu) jde domů. Chybí – velitel žije, nebo skupina nemá
   * NPC velitele.
   */
  npcLeaderless?: true;
  /**
   * NPC velitel vyhrál nájezd na ves `villageId` a bere její budovy (plán Dobývání budov – Úloha 9;
   * `journey-npc-plunder.ts`): `done` jsou budovy, které už prošel (naložil, nebo se k nim nedostal),
   * `at` ta, ke které teď míří (Útok `enter`). Pořadí `CAPTURE.npcOrder`; plno nebo nic dalšího –
   * skupina jde domů a pole zmizí. Chybí – skupina po nájezdu jen stojí.
   */
  npcRaided?: { villageId: string; done: CaptureRef[]; at?: CaptureRef };
  /**
   * Skupina je posel (groups.md, bod 27; plán 2026-12-06-groups – Úloha B15; `journey-messenger.ts`):
   * jeden člověk vsi běží k cílové vsi a nese zprávu – hráč ji neřídí. Chybí – není posel.
   */
  messenger?: JourneyMessenger;
  /**
   * Skupina je výprava pro věci z vlastní vsi (plán Dobývání budov – Úloha 8; `journey-fetch.ts`):
   * lidé a vozy dojdou k dvorci cílové vsi ve válce, naloží vybrané vybavení budov a jdou domů – hráč ji
   * neřídí (jako posla), jde ji napadnout. Chybí – není výprava pro věci.
   */
  fetch?: JourneyFetch;
  /**
   * Obránci mostu, které poslal správce (plán 2026-12-10-bridge-defence – Úloha 4; groups.md, řádky
   * 38 a 53; `journey-defence.ts`): brání most `bridgeId` vsi `villageId` před rodem `threat`;
   * `threatDay` – den, kdy na mapě skupiny naposled stál nepřítel (rod `threat` nebo rod ve válce).
   * Den po něm (`returnDayAfter`) jde skupina domů sama. Rozkaz hráče (Jdi, Přes okraj, Domů, Útok,
   * Stráž) i návrat domů značku smažou. Chybí – skupina neobraňuje most.
   */
  defends?: { villageId: string; bridgeId: number; threat: string; threatDay: number };
}

/**
 * Posel se zprávou (groups.md, bod 27; Martin 6. 12. 2026: „Posel je vždy skutečný člověk se
 * zprávou“): cílová ves `to` (dvorec na její mapě) a zpráva `mail` – při dojití jde do schránky
 * cílové vsi. `caught` – posla napadli, zprávu nedonese a po boji jde domů.
 */
export interface JourneyMessenger {
  to: CampaignVillage;
  mail: JourneyMail;
  /**
   * Zprávy vsi, které posel nese (news.md – Pravidla 2; plán zpráv 2026-12-08 – Úloha 5) – doručí
   * je se zprávou (`messengerTidings`). Chybí – žádné.
   */
  tidings?: TidingFact[];
  caught?: true;
}

/**
 * Výprava pro věci: cílová ves `to` (dvorec na její mapě), co chce (`wants` – zboží z `TRADE_GOODS`,
 * `raw` – suroviny dílen) a `loaded` – hotovo (naložila, nebo nic nenaložila a jde domů, nebo ji
 * napadli).
 */
export interface JourneyFetch {
  to: CampaignVillage;
  wants: TradeGoods;
  raw?: CraftRaw;
  loaded?: true;
}

/** Zpráva, kterou nese posel – událost do schránky vsi `villageId` (den = den doručení). */
export type JourneyMail = Omit<NewVillageEvent, 'day'>;

/** Boj výpravy `journeyId` s id `fightId` (`JourneyFight.id`) – odkaz napadené skupiny. */
export interface FightRef {
  journeyId: string;
  fightId: number;
}

/** Strana `side` v boji `fightId` výpravy `journeyId` (groups.md, bod 30; Úloha A6). */
export interface FightSeat extends FightRef {
  side: BattleSide;
}

/**
 * Host boje (groups.md, bod 30; Úloha A6): skupina `partyId` jiné výpravy `journeyId`, kterou boj
 * přijal na stranu `side` – útočníci z víc výprav, nebo pomoc napadeným. Bojovníci `j:<výprava>:<id
 * osoby>` ve skupině boje `group` (záporné id – nesrazí se se skupinami výpravy ani cíle); síla
 * ze stavu domovské vsi `villageId`.
 */
export interface FightGuest {
  journeyId: string;
  partyId: number;
  playerId: string;
  houseId: string;
  villageId: string;
  side: BattleSide;
  group: number;
}

/**
 * Cíl Útoku (groups.md – Rozhodnutí plánu 1 a 3): celá skupina `partyId` jiné výpravy `journeyId`
 * hráče `playerId` z rodu `houseId`; `villageId` je domovská ves cíle (síla obránců z jejího stavu).
 * Klik na člověka (`personId`) dá útočníkům v boji jeho jako cíl (`chosen`).
 */
export interface PartyTarget {
  kind: 'party';
  journeyId: string;
  partyId: number;
  playerId: string;
  houseId: string;
  villageId: string;
  personId?: number;
}

/**
 * Cíl Útoku – cizí ves (groups.md – body 1, 2 a 15; plán 2026-12-06-groups – Úloha B4): ves
 * `villageId` na mapě `cell` s místem `pos` (střed vsi jako cíl tažení) a rodem `houseId` (válka
 * prvním útokem). Skupina k ní dojde a v dohledu začne nájezd (`journey-raid.ts`).
 */
export interface VillageTarget extends CampaignVillage {
  kind: 'village';
  houseId: string;
  /**
   * Vesničan, na kterého útočník v běžícím nájezdu ukázal (obránce `d:<id>` boje nájezdu – řízení
   * mužů v nájezdu, groups.md – bod 7); muži výběru v nájezdu na tu ves ho napadnou. Chybí – nikdo.
   */
  personId?: number;
}

/**
 * Cíl Útoku – karavana kupců `key` na mapě `cell` (groups.md – bod 24; plán 2026-12-06-groups –
 * Úloha B14; `journey-caravan.ts`): skupina k ní dojde a v dohledu ji přepadne. Kupci nemají rod –
 * válka nevznikne (návrh Clauda).
 */
export interface CaravanTarget {
  kind: 'caravan';
  key: string;
  cell: GridCell;
}

/**
 * Cíl Útoku – dřevěný most `bridgeId` vsi `villageId` (rod `houseId`) na mapě `cell` (bridges.md –
 * Zničení ve válce; Martin 8. 12. 2026; `journey-bridge.ts`): skupina dojde k pilíři u břehu `pos`
 * (konec mostu bližší k vůdci výběru – `bridgeCutSpot`) a přesekne ho.
 */
export interface BridgeTarget {
  kind: 'bridge';
  villageId: string;
  bridgeId: number;
  houseId: string;
  cell: GridCell;
  pos: Pos;
}

/**
 * Přesekávaný most (`journey-bridge.ts`): odvedená práce `done` v člověkohodinách – zůstane, když
 * skupina odejde nebo ji napadnou; `fell` – most padl (ves ho ztratí, až dostane `bridge-cut`).
 */
export interface JourneyBridgeCut {
  villageId: string;
  bridgeId: number;
  done: number;
  fell?: true;
}

/**
 * Cíl Útoku – dům vsi `villageId` (rod `houseId`): obydlí `dwellingId` – i dílna a dvorec
 * (groups.md – Rozhodnutí Martina 31–35, řádek 58; `journey-burn.ts`): skupina napřed jede nájezd
 * na ves domu, pak dojde ke stavbě `pos` a hned zapálí doškovou střechu (všechna obydlí mají zatím
 * došky).
 */
export interface BuildingTarget {
  kind: 'building';
  villageId: string;
  dwellingId: number;
  houseId: string;
  cell: GridCell;
  pos: Pos;
  /** Jméno vsi – kronika nájezdu na ves domu (`villageTargetOf`); chybí – bez jména (starší bod). */
  name?: string;
  /**
   * Nájezd na ves domu skupina vyhrála (groups.md – řádek 58; plán 2026-12-09-house-plunder –
   * Rozhodnutí plánu 1, Úloha 4): útočníci drží ves, dům se plení a zapaluje. Chybí – napřed nájezd
   * (`approachBuilding` → `approachVillage`).
   */
  raided?: true;
  /**
   * Co Útok dělá (plán 2026-12-13-building-capture – Úloha 3; building-capture.md – Útok = probít se
   * dovnitř): `enter` – dojít ke dveřím, v budově s lidmi se probít, nic nenaložit ani nezapálit;
   * `burn` (Ctrl) – zapálit bez plenění. Chybí – starší bod: vyplení a zapálí jako dřív.
   */
  mode?: 'enter' | 'burn';
}

/**
 * Cíl Útoku – dřevěná stavba vsi `villageId` (rod `houseId`): úsek hradby, brána, ohrada, modla
 * či svatyně (`ref`; plán 2026-12-10-wooden-fire – Úloha 4; groups.md – Útok na dřevěné stavby).
 * Skupina napřed jede nájezd na ves stavby, pak dojde k místu `pos` (`structureSpotOf`) a boj
 * u vsi nese její cíl.
 */
export interface StructureTarget {
  kind: 'structure';
  villageId: string;
  houseId: string;
  cell: GridCell;
  ref: AttackedStructureRef;
  /** Kam skupina jde (`structureSpotOf`) – boj začne, až tam hlouček stojí. */
  pos: Pos;
  /** Jméno vsi – kronika nájezdu (`villageTargetOf`); chybí – bez jména. */
  name?: string;
}

/**
 * Stavba zapálená výpravou (`journey-burn.ts`): `litDay` – den výpravy, kdy stavba chytla (ves
 * dostane `building-fire` následující den, požár podle pravidel náhodného požáru). Chybí – starší
 * bod z doby, kdy se zapalovalo po člověkohodinách (do 9. 12. 2026; nese ještě práci a slámu ze
 * stohu, které se nepoužijí): stavbu zapálí první muž, který k ní dojde.
 */
export interface JourneyBurn {
  villageId: string;
  dwellingId: number;
  litDay?: number;
  /**
   * Zapálily ho zápalné šípy (dům za vodou – `journey-arrows.ts`; plán 2026-12-09-house-plunder,
   * Úloha 7) – nikdo ho nevyplenil, shořel se zásobami. Chybí – zapálil ho muž u domu.
   */
  arrows?: true;
  /**
   * Kde dům stojí (mapa, střed a dveře – `houseDoor`; jen u vypleněného domu) – pohled ho dává scéně
   * do vzplanutí domu (`plunderingAt`, `arrowsAt`; plán 2026-12-09-house-plunder, Úloha 9). Chybí –
   * starší bod.
   */
  at?: { cell: GridCell; house: Pos; door?: Pos };
  /**
   * Skupiny jiných výprav, které byly v obydlí v taktu zapálení Útokem s Ctrl (fakta mapy) – útok
   * jde po zapálení za první z nich, která vyšla (`afterFire`; plán Dobývání budov – Úloha 5). Chybí
   * – nikdo nebyl uvnitř.
   */
  defenders?: PartyTarget[];
}

/**
 * Dřevěná stavba, která chytla od útoku výpravy (ohrada – `journey-structure.ts`; plán
 * 2026-12-10-wooden-fire – Úloha 5): ves dostane `structure-destroyed` na následující den po `litDay`,
 * pohled do té doby ukazuje stavbu hořící (okamžitá viditelnost – Úloha 6). Úsek a bránu zapisuje
 * jen průlom (`fortification-breach`), tady nejsou.
 */
export interface JourneyStructureFire {
  villageId: string;
  ref: AttackedStructureRef;
  /** Den výpravy, kdy stavba chytla (ves dostane `structure-destroyed` následující den). */
  litDay: number;
  /** Kde stavba stojí – pohled a scéna do konce dne po zapálení. */
  at: { cell: GridCell; pos: Pos };
}

/**
 * Modla (či modla svatyně), kterou muži výpravy podetli (`journey-structure.ts`; plán
 * 2026-12-10-wooden-fire – Úloha 10; Martin 10. 12. 2026: „Podetnout“): ves dostane
 * `structure-destroyed` na následující den po `day`, pohled do té doby ukazuje modlu padlou hned
 * (jako průlom, ne jako oheň – nehoří).
 */
export interface JourneyFelled {
  villageId: string;
  ref: Extract<AttackedStructureRef, { structure: 'idol' | 'shrine' }>;
  /** Den výpravy, kdy modla padla. */
  day: number;
}

/**
 * Průlom opevnění, který boj nájezdu výpravy udělal (tytéž údaje jako `fortification-breach`; plán
 * 2026-12-10-wooden-fire – Úloha 6): ves ho dostane následující den po `day`, pohled do té doby
 * ukazuje úsek prolomený hned (okamžitá viditelnost).
 */
export interface JourneyBreach {
  villageId: string;
  fortificationId: number;
  segments: number[];
  burned?: number[];
  gatesBurned?: number[];
  /** Den výpravy, kdy boj skončil. */
  day: number;
}

/**
 * Cíl Útoku – kostel `churchId` vsi `villageId` (rod `houseId`) na mapě `cell` (groups.md – řádky
 * 55–56; plán 2026-12-10-church-attack – Rozhodnutí plánu 1–3; `journey-church.ts`): skupina napřed
 * jede nájezd na ves kostela, pak u dveří `pos` odnese svíčky a víno a zapálí šindelovou střechu
 * nad středem hlavní lodi `roof`.
 */
export interface ChurchTarget {
  kind: 'church';
  villageId: string;
  churchId: number;
  houseId: string;
  cell: GridCell;
  /** Dveře kostela (`churchDoor` – střed vchodu v průčelí). */
  pos: Pos;
  /** Střed hlavní lodi – cíl zápalných šípů a žebříku. */
  roof: Pos;
  /**
   * Kudy (plán 2026-12-10-church-attack – Otázka 2, návrh Clauda 10. 12. 2026): `door` – napřed
   * dveře a kořist, `roof` – rovnou zapálit. Prázdný kostel vždy napřed vyplení (Rozhodnutí plánu 7).
   */
  way: 'door' | 'roof';
  /**
   * Zapálit tlačítkem (plán Dobývání budov – Úloha 6): střechu zapálí muž u dveří, bez šípů a žebříku
   * (`mode: 'burn'`, `way: 'roof'`). Chybí – Útok s Ctrl šípy či žebříkem.
   */
  hand?: true;
  /**
   * Co Útok dělá (plán 2026-12-13-building-capture – Úloha 3): `enter` – dojít ke dveřím, lidi
   * uvnitř porazit u dveří, nic neodnést ani nezapálit; `burn` (Ctrl) – zapálit bez plenění.
   * Chybí – starší bod podle `way`.
   */
  mode?: 'enter' | 'burn';
  /** Jméno vsi – kronika nájezdu na ves kostela (`villageTargetOf`). */
  name?: string;
  /** Nájezd na ves kostela skupina vyhrála – kostel se plení a zapaluje (jako u domu). */
  raided?: true;
}

/**
 * Žebřík na střechu kostela (`journey-church-ladder.ts`; plán 2026-12-10-church-attack – Rozhodnutí
 * plánu 3, Úloha 5): hlouček `groupId` jde k okraji hustého lesa `forest` (`fetch`), vyrábí žebřík
 * (`make` – zbývá `ticksLeft` taktů, `ladderMakeTicks`) a nese ho ke zdi kostela (`carry`).
 */
export interface JourneyLadder {
  groupId: number;
  phase: 'fetch' | 'make' | 'carry';
  /** Okraj hustého lesa (`nearestReachableForest`). */
  forest: Pos;
  /** Zbývá taktů výroby (`ladderMakeTicks`); jen ve fázi `make`. */
  ticksLeft?: number;
}

/**
 * Kostel napadený výpravou (`journey-church.ts`; plán 2026-12-10-church-attack): `doorManHours` –
 * mužohodiny práce na zavřených dveřích (lidé v kostele, útok `way: 'door'`; Úloha 8 –
 * `journey-church-door.ts`), `doorBroken` – dveře vyražené (`cutGate.palisade`); `plundered` –
 * výprava z něj odnesla svíčky a víno, `left` – co v něm zůstalo (nepobrali; shoří se střechou);
 * `litDay` – den výpravy, kdy střecha chytla (ves dostane `church-fire` následující den), `arrows` –
 * zapálily ji zápalné šípy; `ladder` – žebřík z lesa (zůstane i po zapálení – střechu zapálil muž po
 * žebříku); `defenders` – skupiny jiných výprav, které byly v taktu zapálení v kostele (fakta
 * `churchGroupsIn`; Úloha 7 – dostaly `smoke-out` a útok přejde na ty, kdo vyšli); `beaten` –
 * skupiny z kostela, nad kterými výprava vyhrála boj u dveří (Úloha 9 – kostel se pak plení a zapálí,
 * i když v něm podle faktů ještě někdo je: ranění, nebo fakta zatím starší). Chybí – nikdo.
 */
export interface JourneyChurch {
  villageId: string;
  churchId: number;
  doorManHours?: number;
  doorBroken?: true;
  plundered?: true;
  left?: ChurchStock;
  litDay?: number;
  arrows?: true;
  /**
   * Kde kostel stojí (mapa, dveře a střed hlavní lodi – `ChurchTarget`), zapsáno v taktu zapálení:
   * pohled ho dává scéně do dne po zapálení (`churchWorkAt` – šípy a žebřík u zdi; plán
   * 2026-12-10-church-attack, Úloha 10), i když útok mezitím skončil. Chybí – nezapálený, nebo
   * starší bod.
   */
  at?: { cell: GridCell; door: Pos; roof: Pos };
  ladder?: JourneyLadder;
  defenders?: PartyTarget[];
  beaten?: PartyTarget[];
}

/**
 * Boj u dveří kostela `churchId` (po vyražení; `JourneyFight.door`; plán 2026-12-10-church-attack –
 * Rozhodnutí plánu 6, Úloha 9 – `church-door-fight.ts`) nebo obydlí `dwellingId` (dům, dílna, dvorec –
 * bez vyrážení; plán Dobývání budov – Úloha 5) vsi `villageId`: `at` – dveře, u nich bojuje jen pár
 * mužů, ostatní čekají ve frontě (`Fighter.waiting`).
 */
export type DoorSeat =
  | { villageId: string; churchId: number; at: Pos }
  | { villageId: string; dwellingId: number; at: Pos };

/**
 * Cíl Útoku – skupina jiné výpravy, cizí ves (Úloha B4), karavana kupců (Úloha B14), nebo dřevěný
 * most (`BridgeTarget`), dřevěná stavba (`BuildingTarget`), nebo kostel (`ChurchTarget`).
 */
export type FightTarget =
  | PartyTarget
  | VillageTarget
  | CaravanTarget
  | BridgeTarget
  | BuildingTarget
  | ChurchTarget
  | StructureTarget;

/**
 * Karavana kupců na mapě – fakta světa kroku (`CampaignWorld.caravansOn`; Úloha B14): kudy jede
 * (osa `caravanMapPath` od strany k mapě `prev` ke straně k mapě `next`), kde na ní je (`along` –
 * podíl délky 0–1), co veze (`cargo` – náklad v ruce, `coins` – mince v ruce měšce, nejméně 0)
 * a zda ji už přepadla jiná výprava (`held` – stojí v jejím boji).
 */
export interface CaravanPresence {
  key: string;
  cell: GridCell;
  prev: GridCell;
  next: GridCell;
  along: number;
  cargo: TradeGoods;
  coins: number;
  held: boolean;
  /**
   * Kolik kupců se brání (uprchlý kupec – news.md – Přepadení karavany, bod 1: 1). Chybí –
   * `CARAVANS.people`.
   */
  people?: number;
}

/**
 * Přepadení karavany kupců skupinami výpravy (groups.md – bod 24; Úloha B14; `journey-caravan.ts`):
 * boj s kupci (`battle` – útočníci `a:<id osoby>`, kupci `d:1…`) na mapě `cell`; `parties` – skupiny,
 * které v něm jsou. Záznam zůstává i po boji (bez `battle`) – svět karavan podle něj karavanu po dobu
 * boje drží na místě (`from` – `to`, herní tisíciny dne) a přepadenou (`robbed`) ze světa smaže.
 */
export interface JourneyCaravanRaid {
  /** Z `nextId` výpravy – náhoda boje `caravan:<id>`. */
  id: number;
  key: string;
  cell: GridCell;
  /**
   * Místo boje na mapě (m) – kde karavana stála, když ji skupina přepadla (`caravanPos`); stopy
   * přepadení (news.md – Přepadení karavany, bod 2). Chybí u přepadení z doby před 8. 12. 2026.
   */
  at?: Pos;
  parties: number[];
  openedTick: number;
  from: number;
  to?: number;
  battle?: BattleState;
  robbed?: true;
  /**
   * Kolik kupců z vyhraného přepadení uteklo nebo je skupina nechala (Nechat) – uprchlý kupec
   * (news.md – Přepadení karavany, bod 1). Chybí – nikdo.
   */
  fled?: number;
}

/**
 * Nájezd skupin výpravy na ves (groups.md – body 1, 2 a 10; plán 2026-12-06-groups – Úloha B4;
 * `journey-raid.ts`): část stavu hostitele nájezdu (`RaidHost` – `raidHostOf`) pro jeden cíl. Boj
 * u vsi jde jako u tažení (`raidTick` – opevnění, brány, prolomení, kořist, zajetí). `people` – id
 * osob útočících skupin při začátku nájezdu (pořadí = číslo útočníka v boji, `BattleAttacker.member`);
 * `parties` – skupiny, které nájezd ještě vedou (rozkaz je z něj vyvede). `raidDays` – poslední den,
 * kdy ves dostala `raid-day`.
 */
export interface JourneyRaid {
  id: number;
  target: CampaignTarget;
  houseId: string;
  parties: number[];
  people: number[];
  openedTick: number;
  battle?: BattleState;
  loot: CampaignLoot;
  captives: PersonRef[];
  guards?: CampaignGuard[];
  discovered: number[];
  raidDay?: number;
  raidDays?: number;
  /**
   * Nájezd z doby po 9. 12. 2026 (groups.md – řádky 58–64; plán 2026-12-09-house-plunder – Úloha 4):
   * jídlo je jen v domech a bere se plením – po boji kořist jídla jen ze zapečetěných jam, které
   * útočník našel (`housesOnly`); dobytek a zajatci jako dřív. Chybí – starší bod: kořist jídla ze
   * zásob vsi naráz.
   */
  plunder?: true;
}

/**
 * Kořist, která jde po svých (groups.md – bod 10; Úloha B4): dobytek (bez nosnosti) a odvedení lidé
 * a zajatci jdou za hloučkem `group` a s ním domů (`campaign-return`).
 */
export interface JourneyHerd {
  group: number;
  livestock: Record<HerdSpecies, number>;
  /**
   * Zboží z karavany kupců (Úloha B14): náklad, mince, vozy a voli – jde za hloučkem a domů
   * v `campaign-return` (`RaidLoot.goods`). Chybí – žádné.
   */
  goods?: TradeGoods;
  /**
   * Suroviny dílen odvezené z cizích budov (plán Dobývání budov – Úloha 2; Rozhodnutí plánu 5): váží
   * v nosnosti, jdou za hloučkem a domů v `campaign-return` (`RaidLoot.raw`). Chybí – žádné.
   */
  raw?: CraftRaw;
  people?: Person[];
  prisoners?: Prisoner[];
}

/**
 * Co výprava vzala z budov vsi `villageId` a ves o tom ještě neví (plán Dobývání budov – Úloha 2;
 * Rozhodnutí plánu 2): `day` – den, na který jde `building-taken` do schránky vsi (den výpravy + 1).
 * Dokud ves ten den nezapsala (`VillageState.lastDay` < `day`), výprava vzaté odečítá od vybavení
 * (`stockAtHand`); `forgetTaken` zapomene zápisy starší než den výpravy.
 */
export interface JourneyTaken {
  villageId: string;
  day: number;
  goods: TradeGoods;
  raw?: CraftRaw;
}

/**
 * Obchod skupiny, který ves `villageId` ještě nezapsala (groups.md – Obchod skupiny ve vsi; jako
 * `JourneyTaken`): `day` – den, na který jde zápis do schránky vsi (`max(den výpravy, lastDay) + 1`);
 * `take` – co skupiny od vsi koupily, `give` – co jí prodaly, `coins` – změna mincí vsi (kladné
 * přibudou, záporné ubudou). Dokud ves ten den nezapsala (`lastDay` < `day`), další obchod výpravy
 * je odečte od nabídky vsi a mincí (`tradeAtVillage`), takže týž den nekoupí tytéž zásoby ani
 * neutratí tytéž mince; `forgetTraded` zapomene zápisy starší než den výpravy.
 */
export interface JourneyTraded {
  villageId: string;
  day: number;
  take: TradeGoods;
  give: TradeGoods;
  coins: number;
}

/**
 * Neozbrojený, který se nastěhoval do obydlí `dwellingId` vsi `villageId` (village-conquest.md –
 * Nastěhovat se): ves o něm ví až od dne `untilDay`, do té doby se jeho místo v obydlí počítá
 * (`dwellingRoom`). `forgetMovedIn` zápis zapomene, jakmile ves den `untilDay` zapíše.
 */
export interface JourneyMoveIn {
  villageId: string;
  dwellingId: number;
  /** Den, od kterého ves nastěhované zná (`moved-in` / příjezd `household-arrives`). */
  untilDay: number;
  people: number;
}

/**
 * Poražení u dveří obydlí `dwellingId` vsi `villageId` (jako `JourneyChurch.beaten` u kostela):
 * skupiny jiných výprav, nad kterými výprava vyhrála boj u dveří – budovu neblokují (plán Dobývání
 * budov – Úloha 2, Rozhodnutí plánu 1).
 */
export interface JourneyDoor {
  villageId: string;
  dwellingId: number;
  beaten: PartyTarget[];
  /** Rozdělaná práce na dveřích dvorce (mužohodiny; manor.md – Dveře). Chybí – nikdo nepracoval. */
  doorManHours?: number;
  /** Dveře dvorce jsou vyražené – následuje boj u dveří. Chybí – zavřené (nebo obyčejné obydlí). */
  doorBroken?: true;
}

/**
 * Skupina jiné výpravy na mapě – fakta světa kroku z jejího kontrolního bodu
 * (`CampaignWorld.partiesOn`): hloučky s živými lidmi (`members` – id osob domovské vsi), boj, ve
 * kterém skupina je, a její strana (`fight` – vlastní boj její výpravy útočníkem, napadená či
 * přijatá `engaged`; null – v žádném) a boj, do kterého se chce přidat (`joining`; Úloha A6).
 * Jezdci hloučku na koni (`riders`; chybí – žádný) bojují v cizím boji na koni (groups.md, bod 25).
 */
export interface PartyPresence {
  journeyId: string;
  partyId: number;
  playerId: string;
  houseId: string;
  villageId: string;
  fight: FightSeat | null;
  joining?: FightSeat;
  groups: {
    cell: GridCell;
    pos: Pos;
    members: number[];
    riders?: PartyRider[];
    archers?: PartyArcher[];
    /** Odzbrojení lidé hloučku (`JourneyMember.disarmed`) – bojují jako neozbrojení. */
    disarmed?: number[];
  }[];
  /**
   * Hloučky skupiny v kostele `churchId` vsi `villageId` (plán 2026-12-10-church-attack – Úloha 6):
   * fakta jen pro Útok na kostel (dveře, boj u dveří, vykouření – `churchGroupsIn`); nikdo jiný je
   * nevidí ani nenapadne (`outsidePresences` – Útok na skupinu, Stráž, varování). `groups` stojí na
   * dveřích kostela. Chybí – skupina venku.
   */
  church?: { villageId: string; churchId: number };
  /**
   * Hloučky skupiny v obydlí `dwellingId` vsi `villageId` (plán Dobývání budov – Úloha 2): fakta
   * jen pro dobývání budovy (`houseGroupsIn`, `buildingsAtHand`) – nikdo jiný je nevidí ani nenapadne
   * (`outsidePresences`). Chybí – skupina venku nebo v kostele.
   */
  house?: { villageId: string; dwellingId: number };
  /**
   * Dvorec domovské vsi výpravy (`villageId`) – kam jde domů ten, koho z této skupiny zajmou, až půjde
   * sám (Úloha 4 plánu 2026-12-08-captives-forest-herds). Chybí (fakta bez něj) – vzdaní se
   * nezajmou, jen odejdou z boje.
   */
  home?: CampaignVillage;
  /**
   * Vsi, jejichž brány kvůli výpravě zavřel správce a ještě je neotevřel (`AlarmVillage.gates` bez
   * `opened`; fortifications.md – Kdo zavírá bránu): správce jiné výpravy na mapě takové vsi brány
   * neotevře, dokud tu skupina stojí (`stewardGatesStep`). Chybí – žádné.
   */
  shutGates?: string[];
  /** Obchody výpravy, které vsi ještě nezapsaly (`tradedByOthers`). Chybí – žádné. */
  traded?: JourneyTraded[];
}

/**
 * Stádo bez pasáka jiné výpravy na mapě – fakta světa kroku z jejího kontrolního bodu
 * (`CampaignWorld.herdsOn`; plán 2026-12-08-captives-forest-herds – Úloha 14): hlouček `group`
 * výpravy `journeyId` venku (stojí, nebo jde domů) na místě `pos` mapy `cell` na konci taktu `tick`
 * (takt bodu) s `animals` kusy (`strayHerdsIn`).
 */
export interface StrayHerd {
  journeyId: string;
  group: number;
  cell: GridCell;
  pos: Pos;
  animals: number;
  /** Vozů ve hloučku bez vozky (`strayHerdsIn`; groups.md – Doplnění 10. 12. 2026). Chybí – žádné. */
  carts?: number;
  tick: number;
}

/**
 * Nárok na stádo bez pasáka (groups.md, řádky 49 a 54; Úloha 14): člověk `by.person` výpravy hráče
 * `by.playerId` (výprava ve vsi `by.villageId` – `JourneyRepository.activeIn`) stojí na místě `by.pos`
 * mapy `by.cell` do `HERDS.herderM` od místa hloučku `group` výpravy, které záměr přijde, na konci
 * taktu `tick` (takt fakt – `StrayHerd.tick`; chybí – starší záměr, stádo teď). Je-li stádo pořád bez
 * pasáka a bylo-li tehdy u něj (jdoucí stádo – zpět po své cestě), výprava kusy předá (`giveHerd`).
 * Zapíše ho jen doručení (`deliverFightOutbox`) pod jménem hráče výpravy stáda, z webu nejde.
 */
export interface HerdClaim {
  kind: 'herd-claim';
  group: number;
  tick?: number;
  by: {
    playerId: string;
    villageId: string;
    person: { villageId: string; personId: number };
    cell: GridCell;
    pos: Pos;
  };
}

/**
 * Jezdec hloučku jiné výpravy na koni (`JourneyMember.mounted`): id osoby a jeho jezdeckého koně
 * (`horseId` – `riderHorse`; chybí – starší bod, ves o koni neví).
 */
export interface PartyRider {
  personId: number;
  horseId?: number;
}

/**
 * Lidé hloučku s lukem a šípy v toulci (archery.md – Pravidla 1; fakta skupiny – `factsOf`): uvádí
 * se, jen liší-li se hlouček od výchozího stavu (luk má muž rodu, toulec plný) – pak všichni s lukem.
 * Chybí – výchozí stav (`partyDefenders`).
 */
export interface PartyArcher {
  personId: number;
  quiver: number;
}

/**
 * Boj útočící skupiny (groups.md – Rozhodnutí plánu 4–8; `journey-fight.ts`): `battle` z `battle.ts`
 * na mřížce pochodu mapy `cell` bez opevnění – útočníci `a:<id osoby>` (skupina boje = skupina
 * výpravy), obránci `d:<id osoby>` u hloučků cíle. `parties` – skupiny výpravy, které v boji jsou
 * (rozkaz Jdi, Přes okraj nebo Domů skupinu z boje vyvede); `openedTick` – takt otevření; `guests` –
 * skupiny jiných výprav, které se k boji přidaly na jednu či druhou stranu (Úloha A6).
 */
export interface JourneyFight {
  /** Z `nextId` výpravy – náhoda boje `fight:<id>`. */
  id: number;
  target: PartyTarget;
  cell: GridCell;
  battle: BattleState;
  parties: number[];
  openedTick: number;
  /** Skupiny jiných výprav přijaté do boje (Úloha A6); chybí – žádné. */
  guests?: FightGuest[];
  /**
   * Boj u vyražených dveří kostela s lidmi v něm (plán 2026-12-10-church-attack – Úloha 9): před
   * každým taktem fronta (`doorQueue`); vyjdou-li obránci z kostela (hořící střecha), zmizí a boj
   * jde dál venku. Chybí – boj skupin venku.
   */
  door?: DoorSeat;
}

/**
 * Rozkaz hráče jeho lidem v cizím boji (Úloha B6 – groups.md, bod 7): to, s čím z boje odejdou
 * (`DefendLeave`), nebo Útok na člověka `personId` výpravy `journeyId` v témže boji (`attack` –
 * starší záměr; web posílá Útok jako `assault`).
 */
export type DefendOrder = DefendLeave | { kind: 'attack'; journeyId: string; personId: number };

/**
 * Rozkaz, se kterým lidé z cizího boje odejdou jako útočník (`released.left`): rozkaz výpravy (Jdi,
 * Domů, Přes okraj), nebo Útok na cíl `target` (`assault` – skupina či ves; skupina druhé strany
 * téhož boje z boje nevyvede – na člověka ji napadne, bez člověka nic, jako útočníka).
 */
export type DefendLeave = JourneyOrder | { kind: 'assault'; target: FightTarget };

/**
 * Rozkaz hráče napadené vsi jeho vesničanům v boji nájezdu (`defend-raid` – groups.md, bod 7): Jdi
 * na místo `pos` na bojišti (vesničan z boje neodejde – ves je jeho domov), Domů (zpět k domům, brání
 * se zase sám podle postoje vsi), nebo Útok na útočníka – člověka `personId` domovské vsi výpravy.
 */
export type RaidDefendOrder =
  { kind: 'go'; pos: Pos } | { kind: 'home' } | { kind: 'attack'; personId: number };

/**
 * Osedlání nebo sesednutí doma (expeditions.md – Koně; plán 2026-11-14 – Rozhodnutí 7): vesničan
 * `groomId` dojde do ohrady `pen` a přivede koně jezdcům `riders` (`saddle`), nebo dojde k jezdcům
 * a odvede koně do ohrady (`unsaddle`). Nikdo doma (`groomId` null) – jezdec dojde pro koně sám.
 * Od taktu příkazu `fromTick` do `untilTick` (`horseWorkTicks`).
 */
export interface HorseWork {
  kind: 'saddle' | 'unsaddle';
  groomId: number | null;
  /** Id osob jezdců, kterým vesničan koně vede nebo odvádí. */
  riders: number[];
  fromTick: number;
  untilTick: number;
  /** Ohrada koně prvního jezdce (střed prvního čtverce). */
  pen: Pos;
}

/**
 * Lov vsi ve výpravě (hunting.md; plán 2026-11-22-hunting – Rozhodnutí 1, 3, 4, 6): honci jdou ke
 * dveřím lesa a zpět (`beaters`), vyhnané zvíře a útočníci jsou souboj (`fight`). Nejvýš jeden
 * na výpravu; zmizí, až jsou honci po konci souboje doma (`journey-hunt.ts`).
 */
export interface JourneyHunt {
  /** Z `nextId` výpravy – `ref` výsledku `journey:<id>:hunt:<huntId>`. */
  id: number;
  /** Herní den vyhlášení (`HuntStart.day`). */
  day: number;
  /** Psi dvorce s honci – jen scéna. */
  dogs: number;
  /** Kam zvíře vyběhne z lesa, až honci dojdou ke dveřím. */
  out: Pos;
  beaters: HuntBeaters;
  fight: HuntFight;
  /** `hunt-result` už vydán. */
  reported?: true;
  /** Ves lovu (honci, dvorec, výsledek – Úloha B9); chybí = `home` výpravy. */
  villageId?: string;
  /**
   * Útočníci při vstupu do souboje (`joinHunt`) – jméno a jezdecký kůň pro výsledek (`fightResult`):
   * padlého odebere `afterLosses` z lidí výpravy a padlému koni se `horseId` maže hned. Každý jednou.
   */
  strikers?: HuntStriker[];
}

/** Útočník lovu pro výsledek: osoba, jméno (chybí = beze jména) a jezdecký kůň (chybí = žádný). */
export interface HuntStriker {
  personId: number;
  name?: string;
  horseId?: number;
}

/** Výprava – celý stav, ze kterého se počítá další takt. */
export interface JourneyState {
  kind: 'journey';
  id: string;
  /** Seed výpravy – náhoda jen z něj a dne nebo taktu (šelmy). */
  seed: number;
  /** Poslední spočtený takt (stav na jeho konci). */
  tick: number;
  /** Herní den posledního spočteného taktu – denní krok (lidé doma) jednou za den. */
  day: number;
  /**
   * Poslední den, jehož takty jsou do `tick` všechny spočtené (`dayOfTick(tick + 1) − 1`) – mez
   * bariéry vsí jako u tažení (throughDay zrušeného tažení); úložiště ji čte bez hodin.
   */
  throughDay?: number;
  /** Běží, nebo skončila (žádná skupina ani lov). */
  phase: 'out' | 'done';
  /** Hráč, jehož lidé jdou – rozkazy jen od něj. */
  playerId: string;
  houseId: string;
  /** Jméno vojvody ze staršího bodu (jen převedené výjezdy); jména nesou lidé (`name`). */
  leaderName?: string;
  /** Domovská ves – odtud lidé vyšli a sem se vracejí. */
  home: CampaignVillage;
  /**
   * Výprava v místní mřížce rodu – lov vsi odříznutého nováčka (hunting.md – Lov odříznutého
   * nováčka; newcomers.md): `home.cell` je místní políčko sídla (`Settlement.localCell`), ne políčko
   * světa, mapa je krajina domovské vsi a lidé mapu vsi neopustí (`leavesLocalMap`). Chybí – výprava
   * na mapě světa (i starší body).
   */
  localGrid?: true;
  members: JourneyMember[];
  /** Hloučky všech skupin. */
  groups: JourneyGroup[];
  /**
   * Verze mřížky pochodu, podle které vznikly úseky hloučků (`MARCH_GRID_VERSION`); chybí = starší
   * bod – `upgradeJourney` úseky zahodí (`replanLegs`).
   */
  marchGridVersion?: number;
  parties: JourneyParty[];
  /** Další volné id skupiny i hloučku (jedna řada). */
  nextId: number;
  /**
   * Další domovské vsi lidí výpravy (groups.md – bod 12b; plán 2026-12-06-groups – Úloha B9): ves
   * člověka je `ref.villageId`, její místo (dvorec – `journeyHome`) je `home`, nebo tady podle id vsi.
   * Chybí – všichni jsou z `home` (i starší body).
   */
  homes?: Record<string, CampaignVillage>;
  /**
   * Co lidé cestou viděli (lord-control.md – Co vojvoda vidí; Úloha 6) – podle políčka `x,y`:
   * stopa a naposled viděné stavby a opevnění. Domovská mapa tu není – hráč ji zná celou. Chybí =
   * zatím nic (starší body výjezdů).
   */
  seen?: Record<string, SeenCell>;
  /** Lov vsi (plán 2026-11-22-hunting – Úloha 6); chybí – žádný neběží (i starší body). */
  hunt?: JourneyHunt;
  /**
   * Herní den vyslání výpravy (upozornění o návratu z něj spočte délku cesty). Chybí – starší bod
   * nebo převedené tažení (délka se v upozornění nepíše).
   */
  startDay?: number;
  /**
   * Co skupiny na cestě udělaly (nájezd na ves, obchod, hlídka, přepadení karavany) – jen pro text
   * upozornění o návratu (`noteErrand`, `returnPayload`); nejvýš `ERRANDS_KEPT` záznamů, na stav
   * hry nemá vliv. Chybí – nic takového se nestalo (i starší body).
   */
  errands?: JourneyErrand[];
  /**
   * Výjezd nese mor (disasters.md – Mor; plán nákaz 2026-12-04 – Úloha 11): první den bez moru –
   * hlouček stál na cizí mapě vsi s morem nebo odešel z domova s morem, nese ho `PLAGUE.carryDays`
   * a přinese ho domů i do cizí vsi, na jejíž mapě stojí. Chybí – nenese.
   */
  plagueUntil?: number;
  /**
   * Vsi, kterým výjezd s morem už mor přinesl (`journey-plague` – plán nákaz 2026-12-04, Dluhy) –
   * každé jednou za výjezd. Chybí – žádné.
   */
  plagueTo?: string[];
  /**
   * Zprávy, které výprava nese (news.md – Pravidla 1–2: skupiny; plán zpráv – Úloha 7, Rozhodnutí
   * plánu 3): drží je celá výprava, ne každá skupina zvlášť – vymění je s každou vsí, na jejíž mapě
   * stojí některý hlouček (`journeyTidings`, i s domovem – tak je výprava při vzniku vezme), a domů
   * je přinese každý hlouček, který došel (`tidingsHome`). Chybí – výprava z doby před zprávami
   * nic nenese.
   */
  tidings?: Tiding[];
  /** Vsi, se kterými výprava v den `day` zprávy už vyměnila (nejvýš jednou za den a ves). */
  talked?: { day: number; villageIds: string[] };
  /**
   * Mýto zaplacené hlídkám v den `day` (`patrolStep` – patrols.md, Rozhodnutí plánu 8): stav
   * domovské vsi téhož dne ho ještě nezná (`toll-spent` platí od dne zápisu), takže se odečte od
   * jejích mincí. Chybí – výprava nic neplatila.
   */
  tollSpent?: { day: number; coins: number };
  /** Boje útočících skupin (`journey-fight.ts`); chybí – žádný neběží (i starší body). */
  fights?: JourneyFight[];
  /**
   * Vozy s jídlem (groups.md – body 4, 10 a 26; plán 2026-12-06-groups – Úloha B2,
   * `journey-carts.ts`) – každý jede s jedním hloučkem. Chybí – žádný (i starší body).
   */
  carts?: JourneyCart[];
  /**
   * Varování vsí, posli a útěky před skupinami výpravy (groups.md – body 9 a 14; plán
   * 2026-12-06-groups – Úloha B5, `journey-alarm.ts`) – tytéž typy a funkce jako v tažení
   * útočníka (`RaidHostState.alarm`). Chybí – žádná ves skupinu nespatřila (i starší body).
   */
  alarm?: CampaignAlarm;
  /** Nájezdy skupin na vsi (`journey-raid.ts`; Úloha B4). Chybí – žádný. */
  raids?: JourneyRaid[];
  /**
   * Dobytek (jen starší body – nový dobytek jsou kusy `animals`), odvedení a zboží z nájezdů a karavan
   * – jdou za hloučkem (Úloha B4). Chybí – nic.
   */
  herd?: JourneyHerd;
  /**
   * Kusy dobytka mimo ves (`journey-animals.ts`; plán 2026-12-08-captives-forest-herds – Úloha 13) –
   * id z `nextId`. Chybí – žádné.
   */
  animals?: JourneyAnimal[];
  /**
   * Místa vsí, odkud jsou kusy `animals` a které nejsou domovem výpravy (kořist nájezdu) – sem jde
   * stádo bez pasáka (`HERDS.strayHomeDays`). Chybí – žádné.
   */
  animalHomes?: Record<string, CampaignVillage>;
  /** Přepadení karavan kupců (`journey-caravan.ts`; Úloha B14). Chybí – žádné. */
  caravanRaids?: JourneyCaravanRaid[];
  /** Přesekávané mosty (`journey-bridge.ts`; bridges.md – Zničení ve válce). Chybí – žádný. */
  bridgeCuts?: JourneyBridgeCut[];
  /** Zapálené stavby (`journey-burn.ts`; groups.md – 31–35). Chybí – žádná. */
  burns?: JourneyBurn[];
  /** Ohrady zapálené útokem (`journey-structure.ts`; plán 2026-12-10-wooden-fire). Chybí – žádné. */
  structureFires?: JourneyStructureFire[];
  /** Průlomy opevnění z bojů nájezdů (`raidStep`; okamžitá viditelnost). Chybí – žádné. */
  breaches?: JourneyBreach[];
  /** Podetnuté modly a svatyně (`journey-structure.ts`; okamžitá viditelnost). Chybí – žádné. */
  felled?: JourneyFelled[];
  /** Vypleněné a zapálené kostely (`journey-church.ts`; groups.md – 55–56). Chybí – žádný. */
  churches?: JourneyChurch[];
  /** Vzaté vybavení budov, které ves ještě nezapsala (`forgetTaken`; Úloha 2). Chybí – nic. */
  taken?: JourneyTaken[];
  /** Obchody skupin, které vsi ještě nezapsaly (`forgetTraded`). Chybí – žádné. */
  traded?: JourneyTraded[];
  /** Nastěhovaní, které ves ještě nezapsala (`forgetMovedIn`; Nastěhovat se). Chybí – nikdo. */
  movedIn?: JourneyMoveIn[];
  /** Poražení u dveří obydlí (Úloha 2). Chybí – žádní. */
  doors?: JourneyDoor[];
  /**
   * Zrno, které lidé vsi odnesli při útěku do lesa či do nedobytého útočiště (kg podle vsi) – konec
   * vyhraného nájezdu `plunder` (`keptGrainKg`; plán 2026-12-09-house-plunder – Rozhodnutí plánu 4):
   * v domech není, plenění počítá zásoby domu bez něj. Chybí – nic.
   */
  keptGrain?: Record<string, number>;
  /**
   * Skladba uloupeného jídla, které nesou lidé a vozy (`lootKg`; kg po druzích – Úloha B4): po jídle
   * z kořisti se zmenší poměrně, domů jde podíl podle nesených kg. Chybí – žádné.
   */
  lootFood?: LootFood;
  /**
   * Šípy a luky z bojišť, která výprava udržela (archery.md – Pravidla 5.4; `sweepOwn`): zbytek po
   * doplnění toulců a luky padlých. Domů jdou s hloučky podle počtu živých lidí (`lootHome`). Chybí –
   * žádné.
   */
  lootArms?: LootArms;
  /**
   * Přijatá předání (`AdoptBody.adoptId` – `adoptUnits`): totéž předání podruhé nic. Chybí – žádné.
   */
  adopted?: string[];
  /**
   * Cizí stáda bez pasáka, na která výprava už poslala nárok (`<journeyId>:<hlouček>` –
   * `claimStrayHerds`; plán 2026-12-08-captives-forest-herds – Úloha 14): stejné stádo podruhé nic.
   * Chybí – žádná.
   */
  herdClaims?: string[];
}

/**
 * Uloupené jídlo po druzích (kg, víno l) – část `RaidLoot` bez dobytka. Víno (z vypleněných domů –
 * plán 2026-12-09-house-plunder, Úloha 3) chybí v bodech uložených dřív – žádné. Vosk (svíčky
 * z kostela – plán 2026-12-10-church-attack, Rozhodnutí plánu 10) váží v nosnosti, ale nejí se
 * (`spendLoot`); chybí – žádný.
 */
/** Co skupina na cestě dělala (upozornění o návratu – „z nájezdu na Lhotu“). */
export type ErrandKind = 'raid' | 'trade' | 'patrol' | 'caravan';

/** Záznam o tom, co skupina (`party`) na cestě dělala; `name` je jméno vsi, je-li známé. */
export interface JourneyErrand {
  party: number;
  kind: ErrandKind;
  name?: string;
}

export type LootFood = Pick<
  RaidLoot,
  'grainKg' | 'legumesKg' | 'meatKg' | 'cheeseKg' | 'wineL' | 'waxKg'
>;

/** Šípy a luky z bojiště (kusy) – kořist výpravy (`JourneyState.lootArms`). */
export interface LootArms {
  arrows: number;
  bows: number;
}

/**
 * Kontrolní bod výjezdu vojvody před výpravami (jedna skupina, fáze a čekání v celém stavu) –
 * převede ho `upgradeJourney`.
 */
export interface LegacyJourneyState extends Omit<
  JourneyState,
  'phase' | 'leaderName' | 'members' | 'groups' | 'parties' | 'nextId'
> {
  phase: JourneyPhase;
  leaderName: string;
  members: Omit<JourneyMember, 'group' | 'name' | 'female' | 'bornDay'>[];
  /** Právě jedna skupina. */
  groups: CampaignGroup[];
  arrivedTick: number | null;
}

/** Rozkaz hráče (lord-control.md – Rozkazy); nový rozkaz kdykoli nahradí starý. */
export type JourneyOrder =
  /** „Jdi sem“ – místo na mapě `cell` (chybí = mapa, na které je vůdce výběru). */
  | { kind: 'go'; pos: Pos; cell?: GridCell }
  /**
   * „Přes okraj“ – sousední políčko (8 směrů) hloučku vůdce: skupina dojde k okraji, objeví se na
   * opačném okraji sousední mapy a tam zastaví. Nesousední políčko se zahodí.
   */
  | { kind: 'cross'; cell: GridCell }
  /** „Domů“ – nejkratší cestou do vlastní vsi. */
  | { kind: 'home' };

/**
 * Vůz vsi se spřežením ve výpravě (groups.md – body 4, 10 a 26; plán 2026-12-06-groups – Úloha B2):
 * vůz `cartId` domovské vsi druhu `kind` (táhne ho `DRAFT_OXEN[kind]` volů – voli id nemají) jede
 * s hloučkem `group` a veze `foodKg` obilí – z něj jedí lidé hloučku, kterým vlastní jídlo
 * nestačí. Ves ho má pryč (`Cart.journeyId`) do `away-ends`.
 */
export interface JourneyCart {
  cartId: number;
  kind: CartKind;
  group: number;
  foodKg: number;
  /** Uloupené jídlo na voze (kg; Úloha B4) – do nosnosti `CARTS.loadKg` spolu s `foodKg`. */
  lootKg?: number;
  /** Den dostavění vozu (`Cart.builtDay`) – vůz nese stáří, i když ho odvede cizí výprava. */
  builtDay?: number;
  /**
   * Spřežení je vypřažené a odvedené do lesa s lidmi (`leaveCartsAtForest`): vůz bez tažných zvířat
   * nikdo cizí neodtáhne, vlastní lidé ho po výstupu z lesa znovu zapřáhnou (`claimStandingCarts`).
   */
  unyoked?: true;
  /**
   * Vůz odvedený cizí výpravě (`giveHerd` – groups.md, Doplnění 10. 12. 2026): `cartId` je jen číslo
   * ve výpravě (záporné), vůz nepatří žádné vsi výpravy – doma se z něj stane kořist (`cart-won`).
   */
  won?: true;
}

/** Vůz ze vsi do výpravy – naložený při vyslání (`takeTravelCarts`), zatím bez hloučku. */
export type JourneyCartLoad = Omit<JourneyCart, 'group'>;

/**
 * Nový člověk ze vsi do výpravy – data z vyslání; jezdec nese `horseId` a `strengthMounted`, muž rodu
 * `line` a luk, kdo cvičil, jízdu.
 */
export type JourneyRecruit = Pick<
  JourneyMember,
  | 'ref'
  | 'lord'
  | 'strength'
  | 'fight'
  | 'name'
  | 'female'
  | 'bornDay'
  | 'bow'
  | 'riding'
  | 'line'
  | 'hasBow'
  | 'bowStrength'
  | 'quiver'
> & {
  horseId?: number;
  strengthMounted?: number;
  foodKg?: number;
  /** Muž ze služby (host pána) – den konce služby (`JourneyMember.serviceUntil`). */
  serviceUntil?: number;
};

/**
 * Příkaz kroku výpravy: rozkaz lidem `people` (id osob; chybí = všem, koho hráč řídí) s novými lidmi
 * ze vsi `recruits`, odvolání domů (`recall` – worker a válka) skupin na políčkách `cells`,
 * Osedlat (`saddle` – noví lidé stojí doma v nové skupině) a Sesednout (`dismount`) lidem `people`
 * (`journey-horses.ts`), lov vsi (`hunt` – `startHunt`; běží-li jiný, zahodí se), útok lidí
 * `people` a nových lidí `recruits` na vyhnané zvíře (`strike` – `journey-parties.ts`), nebo
 * nastavení hlídání skupinám lidí `people` (`patrol` – null nebo bez blokování smaže; neplatné se
 * zahodí – plán 2026-12-05-patrols, Úloha 1; `bySteward` – hlídku posílá správce, Úloha 7), nebo
 * ztráty skupiny v boji s vojskem či jinou výpravou (`army-losses` – tažení u hlídky, Úloha 12,
 * a boj skupin, `by`: padlí `fallen` a ranění `wounded` – id lidí domovské vsi; `turnHome` – skupina
 * `party` jde pak domů), nebo Útok lidí `people` a nových lidí `recruits` na skupinu jiné výpravy
 * (`attack` – groups.md, Rozhodnutí plánu 1–4; `journey-parties.ts`), nebo napadení skupiny `party`
 * v boji `by` jiné výpravy (`engaged` – stojí, rozkazy hráče neplatí; `side` – přijatá k útočníkům,
 * Úloha A6) a její propuštění po boji
 * (`released` – hloučky na místo `at`, kde obránci stáli; null – nikdo nestojí; Úloha A2; `left` –
 * z boje odešli rozkazem jen někteří, Úloha B6), nebo rozkaz hráče obránce či hosta jeho lidem v boji
 * této výpravy (`defend` – Úloha B6), nebo rozkaz hráče napadené vsi jeho vesničanům v boji nájezdu
 * (`defend-raid`), nebo předání lidí od jiné výpravy (`adopt` – `adoptUnits`; plán
 * 2026-12-08-captives-forest-herds, Úloha 2).
 */
export type JourneyCommand =
  | {
      kind: 'order';
      order: JourneyOrder;
      people?: number[];
      /**
       * Lidé byli při rozkazu v tomto cizím boji – rozkaz v boji nese záměr `defend` do výpravy boje.
       * Skončí-li boj dřív, než ho ta výprava přijme, zůstal by rozkaz nevyslyšen: kdo je v boji
       * ještě zapojený, provede ho po propuštění (`engaged.then`), ostatní hned.
       */
      fight?: FightRef;
      recruits?: JourneyRecruit[];
      /** Vozy ze vsi – jedou s hloučkem nových lidí `recruits` (Úloha B2). */
      carts?: JourneyCartLoad[];
      /** Domov nových lidí `recruits`, jsou-li z jiné vsi než `home` výpravy (Úloha B9). */
      home?: CampaignVillage;
      /**
       * Zajatci, kterým rozkaz platí (ves a číslo – `JourneyMember.captive`; Úloha 4 plánu
       * 2026-12-08-captives-forest-herds): čísla v `people` platí jen vlastním lidem. Chybí – bez
       * `people` všem zajatcům, s `people` žádnému.
       */
      captives?: PersonRef[];
      /**
       * Kusy dobytka výpravy, které jdou s vybranými (id – `JourneyAnimal`; plán
       * 2026-12-08-captives-forest-herds, Úloha 13): ostatní kusy hloučků, které vybraní celé opustí,
       * zůstanou stát bez pasáka. Chybí – kusy jdou se svými hloučky jako dřív.
       */
      animals?: number[];
      /**
       * Kusy ze vsi nových lidí (`home`, jinak domov výpravy) po druzích – ves je už vydala
       * (`musterExpedition`); jdou za nejbližším vybraným u dvorce do `HERDS.herderM`, jinak zpět
       * (`herd-in`).
       */
      villageAnimals?: Partial<Record<HerdSpecies, number>>;
    }
  | { kind: 'recall'; cells: GridCell[] }
  | { kind: 'saddle'; people?: number[]; recruits?: JourneyRecruit[]; home?: CampaignVillage }
  | { kind: 'dismount'; people?: number[] }
  /** Odzbrojit (village-conquest.md): vybraní ozbrojení muži (ne muži rodu) odloží zbraně – `disarm`. */
  | { kind: 'disarm'; people?: number[] }
  /** Lov vsi `home` (Úloha B9 – chybí = `home` výpravy). */
  | { kind: 'hunt'; start: HuntStart; home?: CampaignVillage }
  | { kind: 'strike'; people?: number[]; recruits?: JourneyRecruit[]; home?: CampaignVillage }
  | { kind: 'patrol'; people?: number[]; settings: PatrolSettings | null; bySteward?: true }
  /**
   * Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade – Úloha 3):
   * stojící hlouček obchoduje s vsí `hostId` na své mapě – `give` je to, co skupina dává, `wants`
   * to, co chce dostat, `maxCoins` nejvíc mincí rodu, které hráč viděl v ceně (cena se změnila nad
   * to – odmítnuto). Provede ho krok výpravy (`tradeAtVillage`).
   */
  | {
      kind: 'trade';
      people?: number[];
      hostId: string;
      give: TradeGoods;
      wants: TradeGoods;
      maxCoins: number;
    }
  | {
      kind: 'army-losses';
      party: number;
      fallen: number[];
      wounded: number[];
      /**
       * Zajatí – vzdali se nepříteli a jsou teď jeho zajatci (Úloha 4 plánu
       * 2026-12-08-captives-forest-herds): ze stavu zmizí bez `journey-casualty` (ves se to dozví od
       * věznitele – `captives-taken`). Chybí – nikdo.
       */
      captured?: number[];
      turnHome: boolean;
      /** Boj skupin, ze kterého ztráty jsou – události do vsi mají `ref` podle něj; chybí – tažení. */
      by?: FightRef;
      /**
       * Toulce živých lidí skupiny s lukem po boji (archery.md – Pravidla 5; id osoby → šípy). Chybí
       * – nikdo s lukem (nebo tažení – plán luku, Úloha 5b).
       */
      quivers?: Record<string, number>;
      /** Kořist bojiště, které skupina udržela (`sweepField` – šípy a luky); chybí – žádná. */
      field?: LootArms;
    }
  | {
      kind: 'attack';
      people?: number[];
      recruits?: JourneyRecruit[];
      target: FightTarget;
      home?: CampaignVillage;
      /** Lidé byli při rozkazu v tomto cizím boji – jako u `order`. */
      fight?: FightRef;
    }
  /** Záměr obránce vsi, kterou výprava varovala (posel, útěk, doména, přítomnost – Úloha B5). */
  | { kind: 'alarm'; alarm: JourneyAlarmBody }
  | { kind: 'engaged'; party: number; by: FightRef; side?: 'attack' }
  /**
   * Hráč obránce či hosta řídí své lidi `people` výpravy `journeyId` v boji `fightId` této výpravy
   * (Úloha B6) – záměr cizího hráče; platí jen jeho lidem v tom boji (`defendPeople`).
   */
  | { kind: 'defend'; fightId: number; journeyId: string; people: number[]; order: DefendOrder }
  /**
   * Hráč napadené vsi `villageId` řídí své vesničany `people` (id osob vsi) v boji nájezdu `raidId`
   * této výpravy – záměr cizího hráče; platí jen majiteli vsi a jen bojovníkům `d:<id>` toho boje
   * (`defendRaid`).
   */
  | {
      kind: 'defend-raid';
      raidId: number;
      villageId: string;
      people: number[];
      order: RaidDefendOrder;
    }
  /**
   * Pobít / Odvést / Nechat – co se vzdanými po nájezdu skupin lidí `people` (Úloha B4); od Úlohy 5
   * plánu 2026-12-08-captives-forest-herds se zahodí (starší záměry).
   */
  | { kind: 'surrender'; people?: number[]; order: SurrenderOrder }
  /**
   * Svolaní muži (groups.md – body 12, 12d a 12e; Úloha B8; `musterParty`): noví lidé `recruits`
   * ze vsí `homes` tvoří novou skupinu – stojí u dvorce své vsi, nebo na místě `at` (muži ze služby
   * v pánově vsi) – a dostanou rozkaz `order`. `npcLead` – číslo člověka z `recruits`, který skupinu
   * vede jako NPC velitel (`JourneyParty.npcLead`); chybí – skupinu řídí hráč výpravy.
   */
  | {
      kind: 'muster';
      recruits: JourneyRecruit[];
      homes: CampaignVillage[];
      at?: CampaignPlace;
      order: JourneyOrder;
      npcLead?: number;
      /**
       * Dny služby svolaných (groups.md – 12k): běží od srazu (`JourneyMember.serviceDays`); muži ze
       * služby nesou konec služby v `recruits` (`serviceUntil`). Chybí – nejsou svolaní.
       */
      serviceDays?: number;
    }
  /**
   * Výprava pro věci z vlastní vsi – nová skupina lidí z vlastní vsi s vozy (Úloha 8 plánu Dobývání
   * budov; `addFetch`): jde k dvorci cílové vsi `to` pro `wants` a `raw`.
   */
  | {
      kind: 'fetch';
      recruits: JourneyRecruit[];
      carts: JourneyCartLoad[];
      to: CampaignVillage;
      wants: TradeGoods;
      raw?: CraftRaw;
      /** Ves lidí, je-li jiná než `home` výpravy (Úloha B9). */
      home?: CampaignVillage;
    }
  /** Posel ze vsi se zprávou – nová skupina o jednom člověku (Úloha B15; `addMessenger`). */
  | {
      kind: 'messenger';
      recruit: JourneyRecruit;
      to: CampaignVillage;
      mail: JourneyMail;
      /** Zprávy vsi, které posel nese (`JourneyMessenger.tidings`); chybí – žádné. */
      tidings?: TidingFact[];
      /** Ves posla, je-li jiná než `home` výpravy (Úloha B9). */
      home?: CampaignVillage;
      /**
       * Den, kdy by zprávu donesla pošta (`VillageMail.day`) – skončí-li výprava dřív, než posel
       * vyjde, zpráva jde poštou (`strandedIntents`). Chybí (starší záměr) – den po konci výpravy.
       */
      postDay?: number;
    }
  | {
      kind: 'released';
      party: number;
      by: FightRef;
      at: { cell: GridCell; pos: Pos } | null;
      /**
       * Z boje odešli rozkazem svého hráče jen lidé `people` (`defend` – Úloha B6): rozkaz `order`
       * (i Útok – `assault`) platí jim hned z místa `at`, ostatní lidé skupiny jsou v boji dál;
       * chybí – konec boje.
       */
      left?: { people: number[]; order: DefendLeave };
    }
  /**
   * Vejít do budovy `target` (`journey-inside.ts` – Úloha 7 plánu
   * 2026-12-08-captives-forest-herds): vybraní (`people`, zajatci `captives` – jako u `order`) jdou
   * ke dveřím, do domu zajatci vejdou, do lesa celý hlouček (Úloha 10), do kostela vlastní lidé, kolik
   * se vejde (plán 2026-12-10-church-attack – Úloha 6). Vyjít (`exit`) pustí vybrané z budov ven (bez
   * výběru všechny).
   */
  | {
      kind: 'enter';
      people?: number[];
      captives?: PersonRef[];
      /** Lidé ze vsi – jen do lesa a do kostela (do domu vchází jen zajatec; Úloha 10 plánu). */
      recruits?: JourneyRecruit[];
      /** Domov nových lidí `recruits`, jsou-li z jiné vsi než `home` výpravy (jako u `order`). */
      home?: CampaignVillage;
      target: EnterTarget;
      /** Kusy dobytka výpravy a ze vsi – jako u `order` (Úloha 13; jen do lesa). */
      animals?: number[];
      villageAnimals?: Partial<Record<HerdSpecies, number>>;
    }
  | { kind: 'exit'; people?: number[]; captives?: PersonRef[] }
  /**
   * Střecha kostela `churchId`, nebo obydlí `dwellingId` vsi `villageId` hoří (plán
   * 2026-12-10-church-attack – Rozhodnutí plánu 8, Úloha 7; plán Dobývání budov – Úloha 4): všechny
   * hloučky výpravy v něm vyjdou dveřmi (`smokeOut`). Zapíše ho jen doručení záměru útočníka
   * (`deliverFightOutbox`) pod jménem hráče výpravy, z webu nejde.
   */
  | { kind: 'smoke-out'; villageId: string; churchId: number }
  | { kind: 'smoke-out'; villageId: string; dwellingId: number }
  /**
   * Zapálit tlačítkem (plán Dobývání budov – Úloha 6; building-capture.md – Zapálit): nejbližší
   * schopný muž výpravy na mapě vsi `villageId` (`torchBearer`) dojde k budově `building` k dispozici
   * a v taktu příchodu ji zapálí (`setFire`); nikdo schopný – nic. Bez výběru lidí.
   */
  | { kind: 'set-fire'; villageId: string; building: CaptureRef }
  /**
   * Odvoz skupinou (plán Dobývání budov – Úloha 7; building-capture.md – Vybavení budovy, Odvézt):
   * stojící hlouček na mapě vsi `villageId` ve válce si naloží nejvýš `wants` (zboží) a `raw`
   * (suroviny dílen) z budov k dispozici – bez placení (`takeAtVillage`).
   */
  | {
      kind: 'take-goods';
      people?: number[];
      villageId: string;
      wants: TradeGoods;
      raw?: CraftRaw;
    }
  /** Předání lidí od jiné výpravy – zapíše ho jen doručení (`deliverAdoptions`), z webu nejde. */
  | AdoptBody
  /**
   * Zajatec `prisonerId` z výpravy zmizí (`captiveOut` – `journey-house.ts`): zemřel ve své vsi
   * (`died` – oprava 9. 12. 2026, plán 2026-12-08-captives-forest-herds, Úloha 8), popravený
   * (`executed`), prodaný kupcům (`sold`) nebo propuštěný výkupným či mírem (`released` – Úloha 9).
   * Zapíše ho jen pošta a rozhodnutí o zajatci pod jménem hráče výpravy (`queueCaptiveOut`), z webu
   * nejde.
   */
  | { kind: 'captive-out'; prisonerId: string; why: CaptiveOutWhy }
  /** Nárok cizího člověka na stádo bez pasáka (Úloha 14) – zapíše ho jen doručení, z webu nejde. */
  | HerdClaim
  /**
   * Rod výpravy převzalo NPC (population.md – Rod převezme NPC): výprava přejde na NPC účet
   * `playerId` a každá skupina venku jde domů (`allHome`). Zapíše ho jen Začít znovu (`restartGame`)
   * pod jménem hráče výpravy, z webu nejde.
   */
  | { kind: 'all-home'; playerId: string };

/** Proč zajatec z výpravy zmizel (`captive-out`). */
export type CaptiveOutWhy = 'died' | 'executed' | 'sold' | 'released';

/**
 * Záměr obránce varované vsi do výpravy útočníka (groups.md – Rozhodnutí plánu 14; Úloha B5): posel,
 * útěk, posli do domény a odpověď workeru na přítomnost hráče – jako u tažení (`IntentBody`). Jediný
 * záměr, který výprava přijme od cizího hráče; platí jen od majitele varované vsi (`applyAlarm`).
 */
export type JourneyAlarmBody = Extract<
  IntentBody,
  { kind: 'alarm-messenger' | 'alarm-flee' | 'alarm-domain' | 'alarm-presence' }
>;

/** Tělo záměru – příkaz, nebo starý záměr (rozkaz bez lidí = všem; čte ho `commandOf`). */
export type JourneyIntentBody = JourneyCommand | JourneyOrder;

/** Rozkaz s taktem, ve kterém platí, a pořadím zápisu `seq` (v taktu podle něj) – jako u tažení. */
export interface JourneyIntent {
  tick: number;
  seq: number;
  byPlayer: string;
  body: JourneyIntentBody;
}

/** Výsledek `stepJourney`. */
export interface JourneyStep {
  /** Stav na konci posledního spočteného taktu (vždy nový tvar – i ze staršího bodu). */
  state: JourneyState;
  /** Události do schránek vsí – `ref` = `journey:<id>:<takt>:<n>` (opakování se zahodí). */
  villageEvents: NewVillageEvent[];
  notices: CampaignNotice[];
  /**
   * Znalost map pro úložiště rodu (Úloha 10): vydá se při přechodu okrajem (mapa, kterou skupina
   * opouští), při dojetí (mapa, na které stojí) a na konci výjezdu; bez změn chybí. Totéž vydání
   * podruhé je bezpečné – `mergeKnowledge` je idempotentní.
   */
  knowledge?: KnowledgeOut[];
  /** Krok se zastavil – chybí tyto mapy a vsi; null = spočteno do `toTick`. */
  waiting: { cells: GridCell[]; villageIds: string[] } | null;
  /**
   * Stojící hloučky hlídek ve `state` (`journeyPatrolSpots` – plán 2026-12-05-patrols, Úloha 2);
   * podle nich kolo workeru po uložení bodu srovná registr hlídek. Null = nezjištěno – chybí mapa
   * nebo ves u hlídky (krok na ně čeká, `waiting`) a registr zůstane, jak je.
   */
  patrols: JourneyPatrolSpot[] | null;
  /** Záměry jiným výpravám z bojů (A2 – `engaged`, `army-losses`, `released`); bez nich chybí. */
  journeyCommands?: FightCommand[];
  /**
   * Útoky, kterými vzniká válka – při otevření boje (groups.md – Rozhodnutí plánu 11;
   * `startWarByAttack`); bez nich chybí.
   */
  attacks?: CampaignAttack[];
  /**
   * Předání jednotek výpravám jiných hráčů (`adoptUnits` – i záměr `adopt`, na který skončená
   * výprava už nedošla, `strandedIntents`); bez nich chybí.
   */
  adoptions?: UnitAdoption[];
}
