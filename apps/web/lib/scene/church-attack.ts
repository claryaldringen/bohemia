// Muži u napadeného kostela ve scéně (plán 2026-12-10-church-attack – Úloha 12; groups.md, řádky
// 55–56) bez Babylonu: k práci hloučku z jádra (`ChurchAttackWork` – dveře, žebřík, zápalné šípy)
// doplní z kostelů vsi scény výšku střechy a žebřík u zdi nejblíž nosiči (`withChurchShapes`),
// hlouček ve dveřích kostela vychází ven (`doorOut`), žebříky (nesený, rozdělaný, opřený) a muž na
// střeše (`churchLadders`, `roofClimber`). Rozestavení kreslí journey-riders.ts, žebříky army-renderer.ts.
import { churchDoor, FORTIFICATIONS, type ChurchAttackWork, type Pos } from '@bohemia/game';
import type { SceneChurch } from '../church-view';
import { CARRY_LIFT_M, HUDDLE_SPACING_M, LADDER_MODELS, dir3, type LadderPose } from './army';
import { churchRoofLift, churchWalls, ladderAgainstWall, type WallLadder } from './church-fire';
import type { RiderPose, SceneJourney, SceneJourneyMan } from './journey-riders';
import type { HeightFn } from './village-meshes';

/**
 * Práce hloučku u kostela pro scénu: `ChurchAttackWork` z jádra a z kostela vsi scény `roofLift`
 * (výška středu střechy lodi nad terénem – kam míří šípy) a `ladder` (žebřík u zdi nejblíž nosiči ve
 * fázi `up`). Kostel, který scéna nezná, – bez doplňků.
 */
export type SceneChurchWork = ChurchAttackWork & { roofLift?: number; ladder?: WallLadder };

/** Hlouček ve dveřích kostela – dveře a směr ven (jednotkový). */
export interface SceneDoorOut {
  door: Pos;
  out: Pos;
}

/** U vyrážených dveří pracuje naráz nejvýš tolik mužů (`FORTIFICATIONS.assault.maxMen`). */
export const DOOR_FRONT_MEN = FORTIFICATIONS.assault.maxMen;
/** Hlouček do tolika m od dveří kostela právě vyšel (dveře jsou místo výstupu – `churchDoorOf`). */
const DOOR_NEAR_M = 1;
/** Žebřík na kostel – delší díl ze `siege.glb`. */
const CHURCH_LADDER = 'ladder-7' as const;
/** Rozdělaný žebřík leží kus před tesařem napříč (m). */
const MAKE_AHEAD_M = 0.9;
/** Muž na střeše stojí kus za korunou zdi nad okapem (m). */
const ROOF_STEP_IN_M = 0.6;
const ROOF_STAND_M = 0.3;

/**
 * Doplní hloučkům u kostela tvar kostela vsi scény (`churches` – `SceneVillage.churches`, výšky
 * terénem `height`): práci u kostela výšku střechy a žebřík u zdi nejblíž hloučku, hloučku stojícímu
 * ve dveřích hotového kostela (právě vyšel – Vyjít nebo hořící střecha) `doorOut`. Bez kostelů
 * beze změny (týž seznam).
 */
export function withChurchShapes(
  list: readonly SceneJourney[],
  churches: readonly SceneChurch[] | undefined,
  height: HeightFn,
): readonly SceneJourney[] {
  const standing = (churches ?? []).filter((c) => c.built && !c.site);
  if (standing.length === 0) return list;
  const doors = standing.map((c) => {
    const d = churchDoor(c.type, c.dims, c.position);
    return { door: { x: d.x, z: d.z }, out: { x: d.outX, z: d.outZ } };
  });
  return list.map((j) => {
    const work = j.churchWork;
    if (work) {
      const c = standing.find(
        (s) => Math.hypot(s.position.x - work.roof.x, s.position.z - work.roof.z) < 0.5,
      );
      if (!c) return j;
      const ladder =
        work.kind === 'ladder' && work.phase === 'up'
          ? ladderAgainstWall(churchWalls(c, height), j.pos, height)
          : null;
      return {
        ...j,
        churchWork: { ...work, roofLift: churchRoofLift(c, height), ...(ladder ? { ladder } : {}) },
      };
    }
    const near = doors.find(
      (d) => Math.hypot(d.door.x - j.pos.x, d.door.z - j.pos.z) <= DOOR_NEAR_M,
    );
    return near ? { ...j, doorOut: near } : j;
  });
}

/** Schopný muž hloučku (pěší či jezdec, nezraněný, ne zajatec, ne dítě ani žena). */
function able(m: SceneJourneyMan): boolean {
  return !m.wounded && !m.captive && m.look !== 'child' && m.look !== 'woman';
}

/** Kdo nese žebřík: první schopný muž hloučku (jádro posílá na žebřík hlouček nosiče). */
export function ladderCarrier(j: SceneJourney): string | null {
  return j.men.find(able)?.key ?? j.men[0]?.key ?? null;
}

/**
 * Žebříky hloučků u kostela z nakreslených mužů `poses`: nosič ho nese na rameni za sebou (`carry`),
 * tesař u lesa ho má rozdělaný na zemi před sebou (`make`), po zapálení střechy je opřený o zeď
 * nejblíž nosiči (`up` – `SceneChurchWork.ladder`), natažený na výšku koruny.
 */
export function churchLadders(
  poses: readonly RiderPose[],
  list: readonly SceneJourney[],
): LadderPose[] {
  const out: LadderPose[] = [];
  const length = LADDER_MODELS[CHURCH_LADDER];
  for (const j of list) {
    const work = j.churchWork;
    if (work?.kind !== 'ladder') continue;
    const key = `church:${j.journeyId}`;
    if (work.phase === 'up') {
      const l = work.ladder;
      if (!l) continue;
      const dx = l.top.x - l.foot.x;
      const dz = l.top.z - l.foot.z;
      const reach = Math.hypot(dx, l.rise, dz);
      out.push({
        key,
        model: CHURCH_LADDER,
        x: l.foot.x,
        z: l.foot.z,
        lift: 0,
        up: dir3(dx, l.rise, dz),
        ...(reach > length ? { stretch: reach / length } : {}),
      });
      continue;
    }
    if (work.phase !== 'carry' && work.phase !== 'make') continue;
    const carrier = ladderCarrier(j);
    const p = poses.find((q) => q.journeyId === j.journeyId && q.key === carrier);
    if (!p) continue;
    if (work.phase === 'carry') {
      // na rameni za nosičem, uprostřed délky – jako žebřík na hradbu (army.ts)
      out.push({
        key,
        model: CHURCH_LADDER,
        x: p.x - p.hx * (length / 2),
        z: p.z - p.hz * (length / 2),
        lift: CARRY_LIFT_M,
        up: dir3(p.hx, 0.08, p.hz),
      });
      continue;
    }
    // rozdělaný napříč před tesařem, kousek nad zemí
    const right = { x: p.hz, z: -p.hx };
    out.push({
      key,
      model: CHURCH_LADDER,
      x: p.x + p.hx * MAKE_AHEAD_M - right.x * (length / 2),
      z: p.z + p.hz * MAKE_AHEAD_M - right.z * (length / 2),
      lift: 0.05,
      up: dir3(right.x, 0.01, right.z),
    });
  }
  return out;
}

/**
 * Nosič po žebříku na střeše (fáze `up` – v den zapálení): kus za korunou zdi nad žebříkem, čelem
 * ke střeše, podpaluje (`seed`); `lift` nad terénem. Bez žebříku null.
 */
export function roofClimber(
  work: SceneChurchWork,
): Pick<RiderPose, 'x' | 'z' | 'hx' | 'hz' | 'lift'> | null {
  if (work.kind !== 'ladder' || work.phase !== 'up' || !work.ladder) return null;
  const l = work.ladder;
  const d = Math.hypot(l.top.x - l.foot.x, l.top.z - l.foot.z) || 1;
  const hx = (l.top.x - l.foot.x) / d;
  const hz = (l.top.z - l.foot.z) / d;
  return {
    x: l.top.x + hx * ROOF_STEP_IN_M,
    z: l.top.z + hz * ROOF_STEP_IN_M,
    hx,
    hz,
    lift: l.rise + ROOF_STAND_M,
  };
}

/**
 * Hlouček ve dveřích (`doorOut`): střed hloučku tolik m ven ode dveří, ať nikdo nestojí ve zdi –
 * poloměr hloučku pěších (`huddleSlots`) a krok navíc.
 */
export function doorOutCenter(j: SceneJourney, doorOut: SceneDoorOut): Pos {
  const r = HUDDLE_SPACING_M.foot * Math.sqrt(Math.max(1, j.men.length)) * 0.62 + 1;
  return { x: doorOut.door.x + doorOut.out.x * r, z: doorOut.door.z + doorOut.out.z * r };
}
