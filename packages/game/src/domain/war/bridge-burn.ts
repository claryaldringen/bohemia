import type { Point } from '../village/placement/polygon';
import { FORTIFICATIONS } from '../village/rules/rules-fortifications';
import type { BridgeKind } from '../village/types';
import { fuelDistanceM, type BattleField, type BattleState } from './battle';
import type { CampaignState } from './campaign-types';
import type { Pos } from './march-grid';
import { dist2, groupCenter, inFight, setGroupOrder } from './orders';
import { WAR } from './rules-war';

// Zapálení mostu v boji (bridges.md – Kdo smí most zničit; Martin 4. 12. 2026 na „obránce strhne,
// útočník zapálí?“: „Obojí“; plán mostů – Rozhodnutí plánu 16): rozkaz „Zapálit most“ (záměr
// `burn-bridge`) pošle skupinu útočníků ke konci dřevěného mostu na její straně – skupina tam drží
// místo („držet místo“) a most zapálí, když u něj stojí a do `WAR.bridge.guardM` od mostu není
// obránce. Fáze jako průlom palisády ohněm: nanosit otepi (les nebo hromada klád vsi – nejvýš 4
// muži, × vzdálenost), hořet (2 přikládající). Kamenný most zapálit nejde. Zapálený most je v boji
// pryč (`BattleState.bridgesBurned` – mřížka bojiště `withoutBridges`), ves ho dostane ve výsledku
// nájezdu (`RaidResult.bridgesBurned` – `gone: 'burned'`). Obránce most strhne jen předem prací vsi
// (Strhnout), v boji ho jen brání (Martin 4. 12. 2026 „ano“). Jen det-math.

const A = FORTIFICATIONS.assault;

/** Most cílové vsi na bojišti – stojící v den boje (`marchBridgesOf`). */
export interface BattleBridge {
  id: number;
  kind: BridgeKind;
  ends: readonly [Point, Point];
}

/** Rozkaz „Zapálit most“ čekající na takt boje (záměr `burn-bridge` – bojiště zná až takt). */
export interface BridgeOrder {
  group: number;
  bridge: number;
}

/**
 * Zapalovaný most: skupina `group` stojí u konce `at`; práce v mužohodinách po fázích (otepi, hoření
 * × přikládající) a odvedená práce `done`. Rozdělaná práce zůstane, když skupina odejde.
 */
export interface BridgeBurn {
  bridge: number;
  group: number;
  at: Pos;
  need: { fuel: number; burn: number };
  done: number;
}

/** Konec mostu bližší k bodu `p` (shoda – první konec). */
function nearEnd(ends: readonly [Point, Point], p: Pos): Pos {
  const a = { x: ends[0][0], z: ends[0][1] };
  const b = { x: ends[1][0], z: ends[1][1] };
  return dist2(b, p) < dist2(a, p) ? b : a;
}

/** Čtverec vzdálenosti bodu od osy mostu. */
function bridgeDist2(ends: readonly [Point, Point], p: Pos): number {
  const [ax, az] = ends[0];
  const dx = ends[1][0] - ax;
  const dz = ends[1][1] - az;
  const len2 = dx * dx + dz * dz;
  const t =
    len2 <= 1e-12 ? 0 : Math.min(1, Math.max(0, ((p.x - ax) * dx + (p.z - az) * dz) / len2));
  const qx = ax + dx * t - p.x;
  const qz = az + dz * t - p.z;
  return qx * qx + qz * qz;
}

/**
 * Rozkazy „Zapálit most“ z taktu (`BattleState.bridgeOrders`) na bojišti `field`: dřevěný stojící
 * most, skupina útočníků v boji, otepi v dosahu (les nebo dříví vsi – jinak oheň nejde jako
 * u palisády) a rozkaz na doslech velitele (`setGroupOrder`) – skupina drží místo u bližšího konce
 * mostu. Jeden most zapaluje jedna skupina (nová převezme rozdělanou práci), skupina jeden most.
 * Mění stav na místě.
 */
export function startBridgeBurns(s: CampaignState, field: BattleField): void {
  const b = s.battle;
  if (!b?.bridgeOrders) return;
  const orders = b.bridgeOrders;
  delete b.bridgeOrders;
  if (b.outcome !== 'ongoing') return;
  for (const o of orders) {
    const bridge = field.bridges?.find((x) => x.id === o.bridge);
    if (!bridge || bridge.kind !== 'wood' || (b.bridgesBurned ?? []).includes(bridge.id)) continue;
    const center = groupCenter(b, o.group);
    if (center === null) continue;
    const at = nearEnd(bridge.ends, center);
    const fuelM = fuelDistanceM(field, at);
    if (!Number.isFinite(fuelM)) continue;
    if (!setGroupOrder(s, o.group, 'hold-place', at)) continue;
    const jobs = (b.bridgeBurns ?? []).filter((j) => j.group !== o.group || j.bridge === bridge.id);
    const known = jobs.find((j) => j.bridge === bridge.id);
    if (known) {
      known.group = o.group;
      known.at = at;
    } else {
      jobs.push({
        bridge: bridge.id,
        group: o.group,
        at,
        need: {
          fuel: WAR.bridge.fuelManHours * Math.max(1, fuelM / A.burn.fuelM),
          burn: WAR.bridge.burnHours * A.burn.lighters,
        },
        done: 0,
      });
    }
    b.bridgeBurns = jobs;
  }
}

/**
 * Práce na zapalovaných mostech v taktu boje: muži skupiny v boji do `WAR.bridge.reachM` od konce
 * mostu, žádný obránce v boji do `WAR.bridge.guardM` od osy mostu – otepi nosí nejvýš 4, hoří
 * s nejvýš 2 přikládajícími. Shořelý most přibude do `bridgesBurned`. Mění stav na místě.
 */
export function bridgeBurnStep(b: BattleState, field: BattleField): void {
  if (b.outcome !== 'ongoing' || !b.bridgeBurns || b.bridgeBurns.length === 0) return;
  const reach = WAR.bridge.reachM * WAR.bridge.reachM;
  const guard = WAR.bridge.guardM * WAR.bridge.guardM;
  const left: BridgeBurn[] = [];
  for (const job of b.bridgeBurns) {
    const bridge = field.bridges?.find((x) => x.id === job.bridge);
    if (!bridge) continue;
    const men = b.fighters.filter(
      (f) =>
        f.side === 'attack' && f.group === job.group && inFight(f) && dist2(f.pos, job.at) <= reach,
    ).length;
    const guarded = b.fighters.some(
      (f) => f.side === 'defend' && inFight(f) && bridgeDist2(bridge.ends, f.pos) <= guard,
    );
    if (men > 0 && !guarded) advanceBurn(job, men, field.hoursPerTick);
    if (job.done >= job.need.fuel + job.need.burn - 1e-9) {
      b.bridgesBurned = [...(b.bridgesBurned ?? []), job.bridge];
    } else left.push(job);
  }
  if (left.length > 0) b.bridgeBurns = left;
  else delete b.bridgeBurns;
}

/** `men` mužů `hours` hodin: otepi nejvýš 4 muži, pak hoří s nejvýš 2 přikládajícími. */
function advanceBurn(job: BridgeBurn, men: number, hours: number): void {
  let h = hours;
  if (job.done < job.need.fuel) {
    const rate = Math.min(men, A.maxMen);
    const t = Math.min(h, (job.need.fuel - job.done) / rate);
    job.done += t * rate;
    h -= t;
    if (job.done < job.need.fuel - 1e-9) return;
    job.done = job.need.fuel;
  }
  const rate = Math.min(men, A.burn.lighters);
  const end = job.need.fuel + job.need.burn;
  job.done = Math.min(end, job.done + h * rate);
}
