// Jezdci výjezdu ve scéně vsi (lord-control.md – Ve scéně, Soused; journey.md – Scéna vsi): vlastní
// výjezd (`JourneyView`) i návštěvníci (`JourneyVisitor`) jako muži rodu ve vojsku – jezdci na
// koních vpředu, pěší za nimi (army.ts – `huddleSlots`). Mezi dvěma stavy ze serveru jde každý muž
// plynule ze své nakreslené polohy na nové místo v hloučku, ne jen střed skupiny – hlouček se při
// zatáčce neotočí skokem. Bez Babylonu; kreslí army-renderer.ts.
import { TICK_MS } from '@bohemia/game';
import type {
  HerdSpecies,
  HorseWork,
  JourneyCart,
  JourneyPhase,
  JourneyView,
  JourneyVisitor,
  PatrolSpotView,
  Pos,
} from '@bohemia/game';
import {
  ARMY_LOOKS,
  HUDDLE_SPACING_M,
  MARCH_GLIDE_M_S,
  RIDER_LIFT_M,
  STAND_M_S,
  TROT_M_S,
  WALK_M_S,
  glideMs,
  huddleSlots,
  unit,
  type ArmyAnimal,
  type ArmyFigure,
  type LadderPose,
} from './army';
import { fireArrowReleased, fireArrowShots, type Shot } from './battle-fx';
import {
  DOOR_FRONT_MEN,
  churchLadders,
  doorOutCenter,
  ladderCarrier,
  roofClimber,
  type SceneChurchWork,
  type SceneDoorOut,
} from './church-attack';
import { CHILD_FIGURE_SCALE } from './refugee-march';
import { DRIVEN_HERD_M, drivenHerd } from './villager-plan';
import { FIGURE_HEIGHT_M, type Project } from './villager-pick';
import type { SceneVillage } from '../village-view';

/** Muž výjezdu pro scénu (jádro – `JourneyView.men`, `JourneyVisitor.men`). */
export interface SceneJourneyMan extends Pick<
  JourneyView['men'][number],
  'lord' | 'mounted' | 'wounded'
> {
  /** Klíč muže ve výjezdu – id osoby u vlastního výjezdu, pořadí u návštěvníka. */
  key: string;
  /** Osoba vsi – klik na vlastního muže ho vybere; návštěvník null. */
  personId: number | null;
  /**
   * Vzhled: `line` – muž rodu (jezdec), `man` / `woman` – vesničan a vesničanka, `child` – dítě
   * (menší postava jako u pochodu uprchlíků).
   */
  look: JourneyLook;
  /** Sesedl a vede koně za uzdu (jde pěšky, kůň vedle něj). */
  led: boolean;
  /**
   * Zajatec (groups.md, řádky 39–40; Úloha 6 plánu 2026-12-08-captives-forest-herds) – pouta nad
   * hlavou; `villageId` – jeho ves (u vlastní skupiny s `personId` ho výběr adresuje vsí a číslem,
   * u cizí prázdné). Chybí – člověk skupiny.
   */
  captive?: { villageId: string };
}

/** Vzhled člověka výpravy ve scéně. */
export type JourneyLook = 'line' | 'man' | 'woman' | 'child';

/** Odstup vedeného koně od pěšího jezdce (m) – stranou, vpravo od směru chůze (návrh Clauda). */
export const LED_HORSE_SIDE_M = 1.2;

/** Výjezd na mapě vsi pro scénu – vlastní i cizí (návštěvník). */
export interface SceneJourney extends Pick<
  JourneyVisitor,
  'journeyId' | 'own' | 'leader' | 'house' | 'tick' | 'pos' | 'goal'
> {
  men: SceneJourneyMan[];
  /**
   * Domovská ves vlastní skupiny, není-li to ves scény (id lidí jsou jedinečná jen ve vsi – výběr
   * nese ves, `VillageTarget`); ves scény a cizí výprava – chybí.
   */
  villageId?: string;
  /**
   * Skupina výpravy, do které hlouček patří (praporek a výběr celé skupiny); `journeyId` je klíč
   * hloučku `${journeyId}:${groupId}`.
   */
  partyId?: number;
  /** Skupina stojí (dojela); null – nevíme (návštěvník – pozná se z posunu mezi stavy). */
  arrived: boolean | null;
  /** Fáze vlastního výjezdu; návštěvník null. */
  phase: JourneyPhase | null;
  /** Celé dny do návratu (panel osoby; hodiny ve scéně zrušeny) – jen vlastní skupina, která stojí na místě. */
  waitDaysLeft: JourneyView['waitDaysLeft'];
  /**
   * Odkud vlastní výjezd vyjel a kam se vrací (`JourneyView.homePos` – dvorec vsi); od něj se měří
   * odjezd a příjezd (expedition-choreo.ts). Návštěvník null.
   */
  home: Pos | null;
  /** Sedlání nebo sesednutí skupiny doma (scéna ho jen přehraje – expedition-choreo.ts); jinak chybí. */
  horseWork?: HorseWork;
  /**
   * Kde a v kterém taktu hlouček naposledy stál, než vyrazil po současném úseku (`groupSetOut` –
   * vlastní skupina, která jde); stojící hlouček a návštěvník – chybí.
   */
  setOut?: { tick: number; pos: Pos };
  /**
   * Hlouček stojí a hlídá (bod registru hlídek – cíl směru a blokované směry); scéna u něj kreslí
   * závory (patrol-barrier.ts – `patrolBarriers`). Hlouček, který nehlídá, – chybí.
   */
  patrol?: PatrolSpotView;
  /**
   * Rod skupiny je ve válce s rodem hráče (`ExpeditionVisitor.atWar`) – pravé tlačítko na její
   * lidi je Útok (groups.md – Rozhodnutí Martina, bod 2); jinak chybí.
   */
  atWar?: true;
  /**
   * Vozy s jídlem hloučku (groups.md – Rozhodnutí plánu 16; `PartyView.carts` – vůz vsi, druh,
   * obilí na voze v kg) – scéna je kreslí za hloučkem (journey-carts.ts). Bez vozu chybí.
   */
  carts?: SceneJourneyCart[];
  /**
   * Stádo výpravy za hloučkem (plán 2026-12-06-groups – Úloha B4c; `ExpeditionView.herd`): kusy
   * dobytka a odvedení se zajatci – scéna je kreslí za ním (`journeyHerdFigures`). Bez stáda chybí.
   */
  herd?: { livestock: number; led: number };
  /**
   * Kusy dobytka hloučku (plán 2026-12-08-captives-forest-herds – Úloha 15; `PartyView.groups[].
   * animals`, cizí `ExpeditionVisitor.groups[].animals`): id kusu (cizí výprava null) a druh – scéna
   * je kreslí po kusech v šiku za hloučkem (journey-herd.ts). Bez kusů chybí.
   */
  animals?: { id: number | null; species: HerdSpecies }[];
  /**
   * Muži hloučku sekají pilíř mostu (bridges.md – Zničení ve válce; `PartyView.groups[].cutting`):
   * `pos` – konec mostu na břehu, u kterého pilíř stojí; `axis` – směr mostu od něj přes vodu
   * (jednotkový – `withCutAxes` z mostů vsi scény), neznámý most – chybí (muži hledí, kam šli).
   * Hlouček, který neseká, – chybí.
   */
  cutting?: { pos: Pos; axis?: Pos };
  /**
   * Muži hloučku zapalují stavbu (groups.md – 31–35; `PartyView.groups[].lighting`): střed stavby.
   * Hlouček, který nezapaluje, – chybí.
   */
  lighting?: Pos;
  /**
   * Lidé hloučku dnes vyplenili dům (`PartyView.groups[].plundering`; plán 2026-12-09-house-plunder,
   * Úloha 10): dveře a střed domu – do vzplanutí domu pár mužů chodí ke dveřím a zpět s nákladem
   * (`plunderRun`). Jinak chybí.
   */
  plundering?: { door: Pos; house: Pos };
  /**
   * Střelci hloučku dnes zapálili dům zápalnými šípy (`PartyView.groups[].arrows`; Úloha 11): střed
   * domu a počet střelců – do vzplanutí domu střílí šípy s plamenem (`shootFireArrows`). Jinak chybí.
   */
  arrows?: { house: Pos; archers: number };
  /**
   * Muži hloučku u napadeného kostela (`PartyView.groups[].churchWork`; plán 2026-12-10-church-attack,
   * Úloha 12): vyrážejí dveře (sekáči jako u pilíře), nesou žebřík, po něm zapalují střechu, nebo
   * střílejí zápalné šípy na střechu; výšku střechy a žebřík u zdi doplní `withChurchShapes`. Jinak
   * chybí.
   */
  churchWork?: SceneChurchWork;
  /**
   * Hlouček stojí ve dveřích kostela – právě vyšel (Vyjít, hořící střecha; `withChurchShapes`): stojí
   * venku čelem od dveří, nově ukázaný vyjde ze dveří. Jinak chybí.
   */
  doorOut?: SceneDoorOut;
}

/** Vůz s jídlem hloučku ve scéně (`SceneJourney.carts`). */
export type SceneJourneyCart = Pick<JourneyCart, 'cartId' | 'kind' | 'foodKg'>;

/** Muž výjezdu nakreslený ve scéně – poloha, směr a rychlost. */
export interface RiderPose {
  journeyId: string;
  own: boolean;
  key: string;
  personId: number | null;
  /** Ves osoby `personId`, není-li to ves scény (`SceneJourney.villageId`); zajatec – jeho ves. */
  villageId?: string;
  /** Zajatec (`SceneJourneyMan.captive`) – pouta nad hlavou, výběr jako zajatec; jinak chybí. */
  captive?: true;
  x: number;
  z: number;
  /** Kam hledí (jednotkový vektor). */
  hx: number;
  hz: number;
  mounted: boolean;
  lord: boolean;
  wounded: boolean;
  look: JourneyLook;
  /** Vede koně za uzdu. */
  led: boolean;
  /** Rychlost (m/s) – klip postavy a krok koně; 0 stojí. */
  speed: number;
  /** Výška nad terénem (m) – muž na střeše kostela (`roofClimber`); chybí – na zemi (jezdec v sedle). */
  lift?: number;
  /**
   * Seká pilíř mostu (klip sekery – `fell`, cestou `walk-axe`), podpaluje stavbu (`seed` – pohyb paže
   * jako u palisády ohněm ve fázi hoření), nese kořist z vypleněného domu (`carry`) nebo střílí
   * zápalné šípy (`bow-draw`, po výstřelu `bow-release`); jinak chybí.
   */
  work?: 'fell' | 'seed' | 'carry' | 'bow-draw' | 'bow-release';
}

/**
 * Kdo je postava: osoba a ves hloučku (`SceneJourney.villageId`), zajatec – jeho ves a značka (výběr
 * ho adresuje vsí a číslem – čísla lidí se mezi vsemi opakují).
 */
function identityOf(
  j: SceneJourney,
  m: SceneJourneyMan,
): Pick<RiderPose, 'personId' | 'villageId' | 'captive'> {
  if (m.captive) return { personId: m.personId, villageId: m.captive.villageId, captive: true };
  return {
    personId: m.personId,
    ...(j.villageId === undefined ? {} : { villageId: j.villageId }),
  };
}

/** Bod hloučku ve světě: střed, směr a místo (vpravo, vpřed) – jako pochod (army.ts). */
function placeIn(center: Pos, heading: Pos, slot: Pos): Pos {
  return {
    x: center.x + heading.z * slot.x + heading.x * slot.z,
    z: center.z - heading.x * slot.x + heading.z * slot.z,
  };
}

/** Pořadí v hloučku: vojvoda na koni, jezdci, pěší, ranění pěší. */
function rank(m: SceneJourneyMan): number {
  if (m.mounted) return m.lord ? 0 : 1;
  return m.wounded ? 3 : 2;
}

/**
 * Rozestavení mužů výjezdu kolem středu skupiny `j.pos` čelem ve směru `facing` (u vypleněného domu
 * a při střelbě na dům čelem k domu): jezdci v hloučku
 * vpředu (vojvoda uprostřed), pěší za nimi, ranění vzadu – jako pochod vojska. Stejní muži = stejný
 * hlouček; stojí (`speed` 0) – pohyb dodá `ridersAt`.
 */
export function journeyFormation(j: SceneJourney, facing: Pos): RiderPose[] {
  if (j.cutting) return cutFormation(j, j.cutting, facing);
  if (j.lighting) return lightFormation(j, j.lighting);
  const work = j.churchWork;
  // dveře kostela vyrážejí jako bránu palisády – sekáči u dveří čelem do kostela (Úloha 12)
  if (work?.kind === 'door') {
    const into = Math.hypot(work.roof.x - work.at.x, work.roof.z - work.at.z) > 0.5;
    const axis = into ? unit(work.roof.x - work.at.x, work.roof.z - work.at.z) : facing;
    return cutFormation(j, { pos: work.at, axis }, facing, DOOR_FRONT_MEN);
  }
  return ladderMen(j, huddleFormation(j, facing));
}

/**
 * Hlouček kolem středu: u vypleněného domu a při střelbě na dům či střechu kostela čelem k cíli,
 * ve dveřích kostela venku čelem od dveří (`doorOut`), jinak čelem `facing`.
 */
function huddleFormation(j: SceneJourney, facing: Pos): RiderPose[] {
  const house =
    j.plundering?.house ??
    j.arrows?.house ??
    (j.churchWork?.kind === 'arrows' ? j.churchWork.roof : undefined);
  const center = j.doorOut ? doorOutCenter(j, j.doorOut) : j.pos;
  const heading = j.doorOut
    ? j.doorOut.out
    : house && Math.hypot(house.x - j.pos.x, house.z - j.pos.z) > 0.5
      ? unit(house.x - j.pos.x, house.z - j.pos.z)
      : facing;
  const men = j.men
    .map((m, index) => ({ m, index }))
    .sort((a, b) => rank(a.m) - rank(b.m) || a.index - b.index);
  const riders = men.filter(({ m }) => m.mounted);
  const foot = men.filter(({ m }) => !m.mounted);
  const riderSlots = huddleSlots(riders.length, HUDDLE_SPACING_M.mounted);
  const footSlots = huddleSlots(foot.length, HUDDLE_SPACING_M.foot);
  // pěší za jezdci: střed pěších posunutý o poloměr hloučku jezdců dozadu
  const back = riders.length > 0 ? HUDDLE_SPACING_M.mounted * Math.sqrt(riders.length) + 1 : 0;
  const pose = (m: SceneJourneyMan, p: Pos): RiderPose => ({
    journeyId: j.journeyId,
    own: j.own,
    key: m.key,
    ...identityOf(j, m),
    x: p.x,
    z: p.z,
    hx: heading.x,
    hz: heading.z,
    mounted: m.mounted,
    lord: m.lord,
    wounded: m.wounded,
    look: m.look,
    led: m.led,
    speed: 0,
  });
  return [
    ...riders.map(({ m }, i) => pose(m, placeIn(center, heading, riderSlots[i]!))),
    ...foot.map(({ m }, i) => {
      const slot = footSlots[i]!;
      return pose(m, placeIn(center, heading, { x: slot.x, z: slot.z - back }));
    }),
  ];
}

/**
 * Nosič žebříku na kostel (Úloha 12; Rozhodnutí plánu 3): u lesa ho tesá (`make` – klip sekery),
 * nese ho (`carry`), po něm zapálil střechu a stojí na ní (`up` – `roofClimber`, podpaluje); kůň
 * jde vedle něj, dokud je na zemi (na střeše se nekreslí – stál by ve zdi). Ostatní beze změny.
 */
function ladderMen(j: SceneJourney, poses: RiderPose[]): RiderPose[] {
  const work = j.churchWork;
  if (work?.kind !== 'ladder' || work.phase === 'fetch') return poses;
  const key = ladderCarrier(j);
  const roof = roofClimber(work);
  return poses.map((p) => {
    if (p.key !== key) return p;
    const afoot = { mounted: false, led: p.led || p.mounted };
    if (work.phase === 'make') return { ...p, ...afoot, work: 'fell' as const };
    if (work.phase === 'carry') return { ...p, ...afoot, work: 'carry' as const };
    return roof ? { ...p, ...roof, mounted: false, led: false, work: 'seed' as const } : p;
  });
}

/** Kolik mužů seká pilíř najednou – dva po každé straně mostovky (návrh Clauda). */
export const CUT_FRONT_MEN = 4;
/** Rozestup sekáčů vedle sebe a řad za nimi (m). */
const CUT_SPACING_M = 1.1;
/** Sekáči stojí kousek za koncem mostu na břehu, pilíř je před nimi v mělké vodě (m). */
const CUT_STAND_BACK_M = 0.4;

/**
 * Muži u pilíře mostu (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať přesekají
 * pilíře“): první řada (nejvýš `CUT_FRONT_MEN`, ne ranění) stojí na břehu u konce mostu čelem přes
 * vodu ve směru mostu a seká (`work` – klip sekery; jezdec sesedl, kůň stojí vedle); ostatní čekají
 * v řadách za nimi, ranění vzadu. Směr mostu neznámý – směr, kudy hlouček přišel.
 */
function cutFormation(
  j: SceneJourney,
  cutting: { pos: Pos; axis?: Pos },
  heading: Pos,
  front = CUT_FRONT_MEN,
): RiderPose[] {
  const axis = cutting.axis ?? heading;
  const men = j.men
    .map((m, index) => ({ m, index }))
    .sort((a, b) => Number(a.m.wounded) - Number(b.m.wounded) || a.index - b.index);
  return men.map(({ m }, i) => {
    const row = Math.floor(i / front);
    const inRow = Math.min(front, men.length - row * front);
    const across = ((i % front) - (inRow - 1) / 2) * CUT_SPACING_M;
    const back = CUT_STAND_BACK_M + row * CUT_SPACING_M * 1.4;
    const p = placeIn(cutting.pos, axis, { x: across, z: -back });
    const works = row === 0 && !m.wounded;
    return {
      journeyId: j.journeyId,
      own: j.own,
      key: m.key,
      ...identityOf(j, m),
      x: p.x,
      z: p.z,
      hx: axis.x,
      hz: axis.z,
      // sekáč sesedl – kůň stojí vedle něj
      mounted: m.mounted && !works,
      lord: m.lord,
      wounded: m.wounded,
      look: m.look,
      led: m.led || (m.mounted && works),
      speed: 0,
      ...(works ? { work: 'fell' as const } : {}),
    };
  });
}

/** Kolik mužů podpaluje stavbu najednou – po obvodu (návrh Clauda). */
export const LIGHT_FRONT_MEN = 6;
/** Poloměr kruhu podpalovačů kolem středu stavby a odstup dalších řad (m). */
const LIGHT_RADIUS_M = 4.5;
const LIGHT_ROW_M = 2;

/**
 * Muži u zapalované stavby (groups.md – Rozhodnutí Martina 31–35): první kruh (nejvýš
 * `LIGHT_FRONT_MEN`, ne ranění) stojí po obvodu stavby čelem k ní a podpaluje (`work` – `seed`;
 * jezdec sesedl, kůň stojí vedle); ostatní v dalším kruhu, ranění vzadu.
 */
function lightFormation(j: SceneJourney, at: Pos): RiderPose[] {
  const men = j.men
    .map((m, index) => ({ m, index }))
    .sort((a, b) => Number(a.m.wounded) - Number(b.m.wounded) || a.index - b.index);
  return men.map(({ m }, i) => {
    const ring = Math.floor(i / LIGHT_FRONT_MEN);
    const inRing = Math.min(LIGHT_FRONT_MEN, men.length - ring * LIGHT_FRONT_MEN);
    const angle = (2 * Math.PI * (i % LIGHT_FRONT_MEN)) / inRing + ring * 0.4;
    const r = LIGHT_RADIUS_M + ring * LIGHT_ROW_M;
    const out = { x: Math.sin(angle), z: Math.cos(angle) };
    const works = ring === 0 && !m.wounded;
    return {
      journeyId: j.journeyId,
      own: j.own,
      key: m.key,
      ...identityOf(j, m),
      x: at.x + out.x * r,
      z: at.z + out.z * r,
      // čelem ke stavbě
      hx: -out.x,
      hz: -out.z,
      mounted: m.mounted && !works,
      lord: m.lord,
      wounded: m.wounded,
      look: m.look,
      led: m.led || (m.mounted && works),
      speed: 0,
      ...(works ? { work: 'seed' as const } : {}),
    };
  });
}

/** Kolik mužů hloučku chodí ke dveřím vypleněného domu (návrh Clauda – „pár mužů“). */
export const PLUNDER_RUNNERS = 3;
/** Jak dlouho nosič stojí ve dveřích (bere zásoby) a u hloučku (skládá náklad) – s (návrh Clauda). */
const PLUNDER_DOOR_S = 1.5;
const PLUNDER_DROP_S = 1;

/** Kdo chodí ke dveřím: pěší, nezranění, ne zajatci, ne děti – v pořadí hloučku, nejvýš `PLUNDER_RUNNERS`. */
function plunderRunners(j: SceneJourney): string[] {
  return j.men
    .filter((m) => !m.mounted && !m.wounded && !m.captive && m.look !== 'child')
    .slice(0, PLUNDER_RUNNERS)
    .map((m) => m.key);
}

/**
 * Muži hloučku `j` u vypleněného domu v okamžiku `nowS` (s; plán 2026-12-09-house-plunder – Úloha 10;
 * Martin 9. 12. 2026 – hra dům vyplení naráz, chození dovnitř a ven je jen animace): nosiči
 * (`plunderRunners`) jdou ze svého místa v hloučku `poses` ke dveřím (`plundering.door`), chvíli stojí
 * ve dveřích, vrátí se s nákladem (`work` – `carry`) a chvíli stojí; každý v jiné fázi. Poloha jen
 * z času – bez stavu. `still` – omezený pohyb: nosiči stojí střídavě ve dveřích a v půli cesty zpět
 * s nákladem (jeden snímek). Hlouček bez plenění – beze změny.
 */
export function plunderRun(
  poses: readonly RiderPose[],
  j: SceneJourney,
  nowS: number,
  still = false,
): RiderPose[] {
  const at = j.plundering;
  if (!at) return [...poses];
  const runners = plunderRunners(j);
  return poses.map((p) => {
    const i = p.journeyId === j.journeyId ? runners.indexOf(p.key) : -1;
    if (i < 0) return p;
    const dx = at.door.x - p.x;
    const dz = at.door.z - p.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.5) return p;
    if (still) {
      if (i % 2 === 0) {
        const h = unit(at.house.x - at.door.x, at.house.z - at.door.z);
        return { ...p, x: at.door.x, z: at.door.z, hx: h.x, hz: h.z, speed: 0 };
      }
      const half = { x: at.door.x - dx / 2, z: at.door.z - dz / 2 };
      return { ...p, ...half, hx: -dx / d, hz: -dz / d, speed: 0, work: 'carry' as const };
    }
    const walkS = d / WALK_M_S;
    const cycle = 2 * walkS + PLUNDER_DOOR_S + PLUNDER_DROP_S;
    const phase = (((nowS + (i * cycle) / runners.length) % cycle) + cycle) % cycle;
    if (phase < walkS) {
      const u = phase / walkS;
      return { ...p, x: p.x + dx * u, z: p.z + dz * u, hx: dx / d, hz: dz / d, speed: WALK_M_S };
    }
    if (phase < walkS + PLUNDER_DOOR_S) {
      const h = unit(at.house.x - at.door.x, at.house.z - at.door.z);
      return { ...p, x: at.door.x, z: at.door.z, hx: h.x, hz: h.z, speed: 0 };
    }
    if (phase < 2 * walkS + PLUNDER_DOOR_S) {
      const u = (phase - walkS - PLUNDER_DOOR_S) / walkS;
      return {
        ...p,
        x: at.door.x - dx * u,
        z: at.door.z - dz * u,
        hx: -dx / d,
        hz: -dz / d,
        speed: WALK_M_S,
        work: 'carry' as const,
      };
    }
    return p;
  });
}

/**
 * Střelci hloučku `j` střílí zápalné šípy na dům (`arrows`; plán 2026-12-09-house-plunder – Úloha 11)
 * v okamžiku `nowS`: muži rodu (`look` – `line`), nezranění, ne zajatci, do počtu střelců z pohledu
 * (chybí-li vzhled muže rodu, doplní je další muži) – pěší natahují luk a po výstřelu ho pouští
 * (`bow-draw`, `bow-release`), šípy s plamenem letí obloukem na střechu (`fireArrowShots`). Bez stavu.
 */
export function shootFireArrows(
  poses: readonly RiderPose[],
  j: SceneJourney,
  nowS: number,
): { poses: RiderPose[]; shots: Shot[] } {
  const at = fireTargetOf(j);
  if (!at) return { poses: [...poses], shots: [] };
  const able = j.men.filter(
    (m) => !m.wounded && !m.captive && m.look !== 'child' && m.look !== 'woman',
  );
  const keys = new Set(
    [...able.filter((m) => m.look === 'line'), ...able.filter((m) => m.look !== 'line')]
      .slice(0, at.archers)
      .map((m) => m.key),
  );
  const shooters: { key: string; from: Pos }[] = [];
  const out = poses.map((p) => {
    if (p.journeyId !== j.journeyId || !keys.has(p.key)) return p;
    const key = `${p.journeyId}:${p.key}`;
    shooters.push({ key, from: { x: p.x, z: p.z } });
    if (p.mounted || p.speed > 0) return p;
    return {
      ...p,
      work: fireArrowReleased(key, nowS) ? ('bow-release' as const) : ('bow-draw' as const),
    };
  });
  const aim = at.lift !== undefined ? { liftM: at.lift, spreadM: CHURCH_ROOF_SPREAD_M } : undefined;
  return { poses: out, shots: fireArrowShots(shooters, at.house, nowS, aim) };
}

/** Dopady zápalných šípů po střeše kostela nejvýš tolik m od středu lodi (návrh Clauda). */
const CHURCH_ROOF_SPREAD_M = 3;

/**
 * Cíl zápalných šípů hloučku: dům (`arrows`), nebo střecha kostela (`churchWork` – `arrows`; výška
 * střechy `roofLift`, chybí-li, jako u domu). Nestřílí – null.
 */
function fireTargetOf(j: SceneJourney): { house: Pos; archers: number; lift?: number } | null {
  if (j.arrows) return j.arrows;
  const w = j.churchWork;
  if (w?.kind !== 'arrows') return null;
  return {
    house: w.roof,
    archers: w.archers,
    ...(w.roofLift !== undefined ? { lift: w.roofLift } : {}),
  };
}

/**
 * Směr mostu u sekaných pilířů (`SceneJourney.cutting.axis`): most vsi scény, jehož konec je místo
 * sekání, směr od toho konce k druhému. Most, který scéna nezná, – bez směru. Ostatní beze změny.
 */
export function withCutAxes(
  list: readonly SceneJourney[],
  bridges: SceneVillage['bridges'],
): readonly SceneJourney[] {
  if (!list.some((j) => j.cutting) || !bridges?.length) return list;
  return list.map((j) => {
    if (!j.cutting) return j;
    const { pos } = j.cutting;
    for (const b of bridges) {
      const [a, c] = b.ends;
      const near = (e: readonly [number, number]): boolean =>
        Math.hypot(e[0] - pos.x, e[1] - pos.z) < 0.5;
      const from = near(a) ? a : near(c) ? c : null;
      if (!from) continue;
      const to = from === a ? c : a;
      return { ...j, cutting: { pos, axis: unit(to[0] - from[0], to[1] - from[1]) } };
    }
    return j;
  });
}

const poseId = (p: Pick<RiderPose, 'journeyId' | 'key'>): string => `${p.journeyId}:${p.key}`;

/**
 * Muži v podílu `t` mezi nakreslenými `from` a novým rozestavením `to` (0 = `from`, 1 = `to`) za
 * `spanS` sekund: každý muž jde rovně ze své polohy na své nové místo a hledí, kam jde. Nový muž
 * a skok rychlejší než `MARCH_GLIDE_M_S` (jiná mapa) stojí rovnou v `to`. Jen zobrazení.
 */
export function ridersAt(
  from: readonly RiderPose[] | null,
  to: readonly RiderPose[],
  t: number,
  spanS: number,
): RiderPose[] {
  if (!from || !(t < 1) || spanS <= 0) return [...to];
  const k = Math.max(0, t);
  const before = new Map(from.map((p) => [poseId(p), p]));
  return to.map((p) => {
    const was = before.get(poseId(p));
    if (!was) return p;
    const dx = p.x - was.x;
    const dz = p.z - was.z;
    const d = Math.hypot(dx, dz);
    const speed = d / spanS;
    if (d < 0.05 || speed > MARCH_GLIDE_M_S) return p;
    const turns = speed > STAND_M_S;
    return {
      ...p,
      x: was.x + dx * k,
      z: was.z + dz * k,
      hx: turns ? dx / d : p.hx,
      hz: turns ? dz / d : p.hz,
      speed: turns ? speed : 0,
    };
  });
}

/** Stav k přehrání – rozestavení mužů v taktu `tick`. */
interface Sample {
  tick: number;
  poses: RiderPose[];
}

/** Plynulý pohyb jednoho výjezdu mezi stavy. */
interface Glide {
  journey: SceneJourney;
  heading: Pos;
  /** Stavy k přehrání: první = kde je hlouček nakreslený, dál stavy ze serveru (rostoucí takty). */
  track: Sample[];
  /** Přehrávání: takt `tick` v čase `ms` (výkonový), dál `rate` taktů za `TICK_MS`. */
  play: { tick: number; ms: number; rate: number };
  receivedAt: number;
  /** Hlouček se mezi posledními dvěma stavy posunul (jede); první stav – stojí. */
  moved: boolean;
}

/**
 * Přehrávání drží tolik taktů za posledním stavem ze serveru (D49 – stálé tempo): worker ukládá
 * jedoucí skupinu v kolech ≈ 1 s (déle, když má práci se vsemi), server pošle stav při každém uložení – zásoba
 * 2 s pohltí nepravidelné příchody stavů, takže muž nezastaví ani nedohání (návrh Clauda).
 */
export const PLAY_LAG_TICKS = 8;
/** O kolik přehrávání zrychlí či zpomalí, aby drželo zásobu (podíl) – tempo postavy nejvýš ± 6 %. */
export const PLAY_SLACK = 0.06;
/** Zásoba nad tolik taktů (po přestávce, ve skrytém panelu) se zahodí – hlouček skočí blíž. */
export const PLAY_BEHIND_MAX_TICKS = 40;

const samePos = (a: Pos | null, b: Pos | null): boolean =>
  a === b || (a !== null && b !== null && a.x === b.x && a.z === b.z);

const sameMen = (a: SceneJourney, b: SceneJourney): boolean =>
  a.men.length === b.men.length &&
  a.men.every((m, i) => {
    const o = b.men[i]!;
    return (
      m.key === o.key &&
      m.mounted === o.mounted &&
      m.wounded === o.wounded &&
      m.led === o.led &&
      m.look === o.look
    );
  });

/** Takt, který scéna v čase `nowMs` ukazuje – nejvýš poslední stav (pak hlouček stojí). */
function playTick(g: Glide, nowMs: number): number {
  const last = g.track[g.track.length - 1]!.tick;
  const run = (Math.max(0, nowMs - g.play.ms) / TICK_MS) * g.play.rate;
  return Math.min(last, g.play.tick + run);
}

/** Muži výjezdu v čase `nowMs` – mezi dvěma stavy podle taktu přehrávání (stálé tempo jádra). */
function posesAt(g: Glide, nowMs: number): RiderPose[] {
  const p = playTick(g, nowMs);
  const track = g.track;
  for (let i = 1; i < track.length; i++) {
    const a = track[i - 1]!;
    const b = track[i]!;
    if (p >= b.tick) continue;
    const span = b.tick - a.tick;
    return ridersAt(a.poses, b.poses, (p - a.tick) / span, (span * TICK_MS) / 1000 / g.play.rate);
  }
  return track[track.length - 1]!.poses;
}

/**
 * Výjezdy ve scéně mezi stavy ze serveru (D49 – stálé tempo): stavy se přehrávají podle svých taktů
 * se zpožděním `PLAY_LAG_TICKS` – muži jdou mezi nimi tempem jádra, i když stavy chodí nepravidelně
 * (dřív každý nový stav spustil nový posun z nakreslené polohy a muž střídavě dobíhal a stál).
 * Zpoždění drží přehrávání zrychlením či zpomalením nejvýš o `PLAY_SLACK`. Hlouček, který stál,
 * se rozjede hned s prvním stavem v pohybu (pohyb potrvá jako dřív – `glideMs`). Čas je výkonový
 * (ms) a přichází parametrem – čistá logika bez Babylonu.
 */
export class JourneyGlide {
  private glides = new Map<string, Glide>();

  /** Jsou ve scéně nějaké výjezdy? */
  active(): boolean {
    return this.glides.size > 0;
  }

  /** Výjezdy, které scéna kreslí (poslední stavy). */
  journeys(): SceneJourney[] {
    return [...this.glides.values()].map((g) => g.journey);
  }

  /** Nové stavy výjezdů v čase `nowMs`; `frozen` – omezený pohyb (bez plynulosti). True – změna. */
  set(list: readonly SceneJourney[], nowMs: number, frozen: boolean): boolean {
    const next = new Map<string, Glide>();
    let changed = list.length !== this.glides.size;
    for (const j of list) {
      const was = this.glides.get(j.journeyId);
      if (was && was.journey.tick === j.tick && sameMen(was.journey, j)) {
        // stejný stav – jen údaje bez polohy (jméno, dny čekání), pohyb běží dál
        next.set(j.journeyId, { ...was, journey: j });
        if (was.journey.waitDaysLeft !== j.waitDaysLeft || !samePos(was.journey.goal, j.goal)) {
          changed = true;
        }
        continue;
      }
      changed = true;
      const heading = headingOf(was?.journey ?? null, j, was?.heading ?? null);
      const to = journeyFormation(j, heading);
      next.set(
        j.journeyId,
        was && !frozen
          ? this.follow(was, j, heading, to, nowMs)
          : !was && !frozen && j.doorOut
            ? outOfDoor(j, heading, to, j.doorOut, nowMs)
            : {
                journey: j,
                heading,
                track: [{ tick: j.tick, poses: to }],
                play: { tick: j.tick, ms: nowMs, rate: 1 },
                receivedAt: nowMs,
                moved: false,
              },
      );
    }
    this.glides = next;
    return changed;
  }

  /**
   * Muži všech výjezdů v čase `nowMs`; `moving` – někdo jde nebo letí šíp (scéna kreslí v taktu
   * animací); `shots` – zápalné šípy na dům v letu (`shootFireArrows`). Nosiči u vypleněného domu
   * (`plunderRun`) a střelci jdou podle času; při omezeném pohybu stojí (nosiči ve dveřích a s nákladem
   * v půli cesty, střelci s nataženým lukem) a šípy nelétají.
   */
  at(
    nowMs: number,
    frozen: boolean,
  ): { poses: RiderPose[]; moving: boolean; shots: Shot[]; ladders: LadderPose[] } {
    const poses: RiderPose[] = [];
    const shots: Shot[] = [];
    let moving = false;
    const nowS = nowMs / 1000;
    for (const g of this.glides.values()) {
      let shown = frozen ? g.track[g.track.length - 1]!.poses : posesAt(g, nowMs);
      if (g.journey.plundering) shown = plunderRun(shown, g.journey, nowS, frozen);
      if (fireTargetOf(g.journey)) {
        // omezený pohyb: střelci s nataženým lukem, šípy nelétají
        const fire = shootFireArrows(shown, g.journey, frozen ? 0 : nowS);
        shown = frozen
          ? fire.poses.map((p) => (p.work ? { ...p, work: 'bow-draw' as const } : p))
          : fire.poses;
        if (!frozen) shots.push(...fire.shots);
      }
      poses.push(...shown);
      moving ||= shown.some((p) => p.speed > 0);
    }
    // žebříky na kostel – nesený jde s nosičem (Úloha 12)
    const ladders = churchLadders(poses, this.journeys());
    return { poses, moving: moving || shots.length > 0, shots, ladders };
  }

  /**
   * Nový stav `j` výjezdu, který scéna kreslí: přehrávání pokračuje odtud, kde je hlouček nakreslený
   * (první stav stopy), stavy mezi ním a novým zůstanou. Hlouček, který stál (poslední dva stavy na
   * stejném místě – Martin 18. 11. 2026: „zezačátku jde hrozně pomalu“): stojící stav po stojícím
   * (worker ho ukládá po 40 taktech) jen posune přehrávání na `PLAY_LAG_TICKS` za nový stav – dřív
   * ho scéna hrála jako 40 taktů dlouhý posun na místě a stojící hlouček kreslila až 10 s pozadu;
   * první stav v pohybu nese, kde a kdy hlouček naposledy stál (`setOut`) – do té doby stojí a pak
   * jde tempem jádra. Totéž po dojetí (stav dojetí se posunul, ale hlouček pak stojí). Bez údaje
   * (návštěvník) kdy se rozjel, nevíme – pohyb k novému stavu potrvá jako dřív (`glideMs`).
   */
  private follow(was: Glide, j: SceneJourney, heading: Pos, to: RiderPose[], nowMs: number): Glide {
    const p = playTick(was, nowMs);
    const drawn = posesAt(was, nowMs);
    const between = was.track.filter((s) => s.tick > p && s.tick < j.tick);
    // poslední stav, kde hlouček stál, než vyrazil (stál tam ještě v taktu `setOut.tick`)
    const stood =
      j.setOut !== undefined &&
      j.setOut.tick > was.journey.tick &&
      j.setOut.tick < j.tick &&
      samePos(was.journey.pos, j.setOut.pos)
        ? { tick: j.setOut.tick, poses: was.track[was.track.length - 1]!.poses }
        : null;
    // stojí dál (stojící bod po stojícím nebo po dojetí)
    const still = samePos(was.journey.pos, j.pos);
    let start = p;
    // hlouček stál: rozjede se o tolik později, aby měl zásobu `PLAY_LAG_TICKS` (obvykle ≈ 1 s);
    // i po dojetí – stav dojetí se posunul (`moved`), ale stojící bod po něm worker uloží až za 40
    // taktů a rozkaz přijde dřív (kontrola D94)
    let hold = 0;
    if ((!was.moved || still || stood !== null) && between.length === 0 && j.tick > p) {
      const lead =
        still || stood
          ? Math.min(stood?.tick ?? j.tick, j.tick - PLAY_LAG_TICKS)
          : j.tick - glideMs(j.tick - p, nowMs - was.receivedAt) / TICK_MS;
      start = Math.max(p, lead);
      hold = Math.max(0, PLAY_LAG_TICKS - (j.tick - start));
    }
    if (j.tick - start > PLAY_BEHIND_MAX_TICKS) start = j.tick - PLAY_LAG_TICKS;
    // stavy za novým začátkem (po zahozené zásobě začíná přehrávání dál)
    const ahead = [...between, ...(stood ? [stood] : [])].filter((s) => s.tick > start);
    const track: Sample[] =
      j.tick > start
        ? [
            ...(hold > 0 ? [{ tick: start - hold, poses: drawn }] : []),
            { tick: start, poses: drawn },
            ...ahead,
            { tick: j.tick, poses: to },
          ]
        : [{ tick: j.tick, poses: to }];
    start -= hold;
    const behind = j.tick - start;
    const rate =
      behind > PLAY_LAG_TICKS ? 1 + PLAY_SLACK : behind < PLAY_LAG_TICKS ? 1 - PLAY_SLACK : 1;
    return {
      journey: j,
      heading,
      track,
      play: { tick: Math.min(start, j.tick), ms: nowMs, rate },
      receivedAt: nowMs,
      moved: !samePos(was.journey.pos, j.pos),
    };
  }
}

/**
 * Nově ukázaný hlouček ve dveřích kostela (`doorOut` – Vyjít, hořící střecha; plán
 * 2026-12-10-church-attack, Úloha 12): muži vycházejí ze dveří – stopa začne se všemi ve dveřích
 * o tolik taktů dřív, kolik trvá chůze k nejvzdálenějšímu místu hloučku venku.
 */
function outOfDoor(
  j: SceneJourney,
  heading: Pos,
  to: RiderPose[],
  doorOut: SceneDoorOut,
  nowMs: number,
): Glide {
  const far = Math.max(0, ...to.map((p) => Math.hypot(p.x - doorOut.door.x, p.z - doorOut.door.z)));
  const ticks = Math.max(1, Math.ceil(((far / WALK_M_S) * 1000) / TICK_MS));
  const inside = to.map((p) => ({ ...p, x: doorOut.door.x, z: doorOut.door.z }));
  return {
    journey: j,
    heading,
    track: [
      { tick: j.tick - ticks, poses: inside },
      { tick: j.tick, poses: to },
    ],
    play: { tick: j.tick - ticks, ms: nowMs, rate: 1 },
    receivedAt: nowMs,
    moved: false,
  };
}

/**
 * Směr skupiny: kam se posunula od minulého stavu, jinak k cíli na mapě, jinak jako dřív (sever).
 */
export function headingOf(prev: SceneJourney | null, next: SceneJourney, last: Pos | null): Pos {
  if (prev) {
    const dx = next.pos.x - prev.pos.x;
    const dz = next.pos.z - prev.pos.z;
    if (Math.hypot(dx, dz) > 0.05) return unit(dx, dz);
  }
  const goal = next.goal;
  if (goal && Math.hypot(goal.x - next.pos.x, goal.z - next.pos.z) > 1) {
    return unit(goal.x - next.pos.x, goal.z - next.pos.z);
  }
  return last ?? { x: 0, z: 1 };
}

/**
 * Postavy a koně mužů výjezdu – oděv mužů rodu, jezdci s koněm (army.ts – pochod); `led` – koně bez
 * jezdce cestou mezi ohradou a kůlem při odjezdu a příjezdu (expedition-choreo.ts).
 */
export function journeyFigures(
  poses: readonly RiderPose[],
  led: readonly ArmyAnimal[] = [],
): {
  figures: ArmyFigure[];
  animals: ArmyAnimal[];
} {
  const figures: ArmyFigure[] = [];
  const animals: ArmyAnimal[] = [...led];
  for (const p of poses) {
    const id = poseId(p);
    const moving = p.speed > STAND_M_S;
    if (p.mounted) {
      animals.push({
        key: `jh${id}`,
        species: 'horse',
        x: p.x,
        z: p.z,
        hx: p.hx,
        hz: p.hz,
        speed: moving ? p.speed : 0,
      });
    }
    if (p.led) {
      // vedený kůň – vedle pěšího jezdce, stejný směr a krok
      animals.push({
        key: `jl${id}`,
        species: 'horse',
        x: p.x + p.hz * LED_HORSE_SIDE_M,
        z: p.z - p.hx * LED_HORSE_SIDE_M,
        hx: p.hx,
        hz: p.hz,
        speed: moving ? p.speed : 0,
      });
    }
    figures.push({
      key: `j${id}`,
      // jezdec je muž (jízdní klipy má jen `man.glb`); pěší vesničanka je `woman.glb`
      kind: !p.mounted && p.look === 'woman' ? 'woman' : 'man',
      x: p.x,
      z: p.z,
      hx: p.hx,
      hz: p.hz,
      clip: p.mounted
        ? moving
          ? p.speed > TROT_M_S
            ? 'ride-trot'
            : 'ride'
          : 'ride-idle'
        : moving
          ? p.work === 'carry'
            ? 'carry'
            : p.work === 'fell' || p.work === 'seed'
              ? 'walk-axe'
              : 'walk'
          : p.work === 'carry'
            ? 'idle'
            : (p.work ?? 'idle'),
      pace: !p.mounted && moving ? Math.min(2, Math.max(0.5, p.speed / WALK_M_S)) : 1,
      lift: p.lift ?? (p.mounted ? RIDER_LIFT_M : 0),
      lying: false,
      side: p.mounted ? 'attack' : 'folk',
      look: p.mounted ? ARMY_LOOKS.line : ARMY_LOOKS.folk,
      ...(p.look === 'child' ? { scale: CHILD_FIGURE_SCALE } : {}),
    });
  }
  return { figures, animals };
}

/** Nejvýš tolik kusů dobytka a tolik odvedených kreslí scéna za hloučkem (jako stádo tažení). */
const HERD_SHOWN_MAX = 24;

/**
 * Stádo výpravy za hloučkem (plán 2026-12-06-groups – Úloha B4c; `SceneJourney.herd`): odvedení
 * a zajatci jdou těsně za hloučkem (střídavě žena a muž – návrh Clauda, pohled nese jen počet),
 * dobytek za nimi jako stádo tažení (`drivenHerd`, krávy); směr a krok podle prvního muže hloučku,
 * stojí s ním. Hlouček bez mužů ve scéně – nic.
 */
export function journeyHerdFigures(
  poses: readonly RiderPose[],
  list: readonly SceneJourney[],
): { figures: ArmyFigure[]; animals: ArmyAnimal[] } {
  const figures: ArmyFigure[] = [];
  const animals: ArmyAnimal[] = [];
  for (const j of list) {
    if (!j.herd) continue;
    const mine = poses.filter((p) => p.journeyId === j.journeyId);
    const head = mine[0];
    if (!head) continue;
    const lead = {
      x: mine.reduce((sum, p) => sum + p.x, 0) / mine.length,
      z: mine.reduce((sum, p) => sum + p.z, 0) / mine.length,
    };
    const heading = { x: head.hx, z: head.hz };
    const speed = mine.reduce((top, p) => Math.max(top, p.speed), 0);
    const moving = speed > STAND_M_S;
    const led = Math.min(j.herd.led, HERD_SHOWN_MAX);
    drivenHerd(lead, heading, led).forEach((p, i) => {
      figures.push({
        key: `jo${j.journeyId}:${i}`,
        kind: i % 2 === 0 ? 'woman' : 'man',
        x: p.x,
        z: p.z,
        hx: heading.x,
        hz: heading.z,
        clip: moving ? 'walk' : 'idle',
        pace: moving ? Math.min(2, Math.max(0.5, speed / WALK_M_S)) : 1,
        lift: 0,
        lying: false,
        side: 'folk',
        look: ARMY_LOOKS.folk,
      });
    });
    // dobytek za odvedenými – o jejich řady dál
    const back = Math.ceil(led / 3) * DRIVEN_HERD_M.spacing;
    const cattle = { x: lead.x - heading.x * back, z: lead.z - heading.z * back };
    drivenHerd(cattle, heading, Math.min(j.herd.livestock, HERD_SHOWN_MAX)).forEach((p, i) => {
      animals.push({
        key: `jc${j.journeyId}:${i}`,
        species: 'cow',
        x: p.x,
        z: p.z,
        hx: heading.x,
        hz: heading.z,
        speed: moving ? speed : 0,
      });
    });
  }
  return { figures, animals };
}

/**
 * Vybraný muž vlastního výjezdu (osoba `personId` vsi `villageId`, chybí – ves scény), jak je
 * nakreslený – výběr jde s jezdcem jako jednotka v 0 A.D. (lord-control.md – Co hráč vidí). Muž,
 * který ve scéně není, nebo nic – null.
 */
export function selectedRider(
  poses: readonly RiderPose[],
  personId: number | null,
  villageId?: string,
): RiderPose | null {
  if (personId === null) return null;
  return (
    poses.find(
      (p) => p.own && !p.captive && p.personId === personId && p.villageId === villageId,
    ) ?? null
  );
}

/**
 * Vybraný zajatec vlastní výpravy (ves a číslo – Úloha 6 plánu 2026-12-08-captives-forest-herds),
 * jak je nakreslený; není-li ve scéně, null.
 */
export function selectedCaptive(
  poses: readonly RiderPose[],
  ref: { villageId: string; personId: number },
): RiderPose | null {
  return (
    poses.find(
      (p) => p.own && p.captive && p.personId === ref.personId && p.villageId === ref.villageId,
    ) ?? null
  );
}

/** Klik do tolika CSS px od průmětu muže výjezdu (od nohou po hlavu) ho vybere. */
export const JOURNEY_PICK_PX = 16;

/**
 * Muž výjezdu pod kurzorem (x, y) – nejbližší průmět od země po hlavu (jezdec i s koněm) nejvýš
 * `maxPx` od kurzoru; nic – null.
 */
export function pickRider(
  poses: readonly RiderPose[],
  x: number,
  y: number,
  project: Project,
  groundHeight: (x: number, z: number) => number,
  maxPx = JOURNEY_PICK_PX,
): { pose: RiderPose; distance: number } | null {
  let best: RiderPose | null = null;
  let bestD = maxPx;
  for (const p of poses) {
    const gy = groundHeight(p.x, p.z);
    const foot = project(p.x, gy, p.z);
    const head = project(
      p.x,
      gy +
        FIGURE_HEIGHT_M * (p.look === 'child' ? CHILD_FIGURE_SCALE : 1) +
        (p.mounted ? RIDER_LIFT_M : 0),
      p.z,
    );
    if (!foot || !head) continue;
    const d = segmentDistance(x, y, foot, head);
    if (d <= bestD) {
      bestD = d;
      best = p;
    }
  }
  return best ? { pose: best, distance: bestD } : null;
}

export function segmentDistance(
  x: number,
  y: number,
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
  return Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
}

/**
 * Koně vlastní vsi, které mají členové výjezdu u sebe (`Horse.riderId` – jezdec na koni i ten, kdo
 * koně vede) – ohrada je nekreslí, jsou s lidmi pryč.
 */
export function journeyHorseIds(
  village: Partial<Pick<SceneVillage, 'pens'>> | null,
  journeys: readonly SceneJourney[],
): Set<number> {
  const riders = new Set<number>();
  for (const j of journeys) {
    for (const m of j.men) if ((m.mounted || m.led) && m.personId !== null) riders.add(m.personId);
  }
  const out = new Set<number>();
  if (riders.size === 0) return out;
  for (const pen of village?.pens ?? []) {
    for (const horse of pen.horses ?? []) {
      if (horse.riderId !== undefined && riders.has(horse.riderId)) out.add(horse.id);
    }
  }
  return out;
}
