import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../domain/calendar';
import {
  CURRENT_LAYER_VERSIONS,
  generateLandscape,
  tileCenterWorld,
  watercourses,
  type LayerVersions,
  type SkeletonRiverPort,
  type SkeletonSlice,
} from '../../domain/landscape';
import {
  bridgeSpanAt,
  checkBridgePlacement,
  freeManorSite,
  villageBridges,
} from '../../domain/village';
import { foundVillageForSettlement } from '../found-village';
import { placeBridge } from '../place-bridge';
import type { SeedSource } from '../settlements';
import { InMemoryVillages } from './in-memory-villages';

// Stavba mostu (bridges.md; plán Mosty, mýto a karavany – Úloha 10) s in-memory porty.

const SKELETON: LayerVersions = { ...CURRENT_LAYER_VERSIONS, skeleton: 1 };
const port = (
  side: SkeletonRiverPort['side'],
  at: number,
  widthM: number,
  flow: 'in' | 'out',
): SkeletonRiverPort => ({ side, at, widthM, flow });
const slice = (...rivers: SkeletonRiverPort[]): SkeletonSlice => ({ world: 1, rivers, trails: [] });
const landscape = generateLandscape(
  1,
  SKELETON,
  undefined,
  slice(port('N', 60, 35, 'in'), port('S', 70, 35, 'out')),
);
const seeds: SeedSource = { nextSeed: () => 4242 };
const FOUNDED = dayIndexOf({ year: 803, month: 4, day: 12 });

/** Klik na řeku, kde je most přijatelný. */
function click(): { x: number; z: number } {
  const points = watercourses(landscape)[0]!.line.points;
  for (let k = 3; k <= 7; k++) {
    const p = points[Math.floor((k / 10) * (points.length - 1))]!;
    const span = bridgeSpanAt(landscape, p.x, p.z, 0);
    const village = { dwellings: [], constructions: [], parts: [] };
    if (span && checkBridgePlacement(landscape, village, span).ok) return { x: p.x, z: p.z };
  }
  throw new Error('na řece se nenašlo místo pro most');
}

async function setup(): Promise<{ villages: InMemoryVillages; villageId: string }> {
  const villages = new InMemoryVillages();
  const plot = freeManorSite(landscape)!;
  const center = tileCenterWorld(landscape, plot.cell.x, plot.cell.y);
  const site = { x: center.x, z: center.z, yard: plot.yard! };
  const founded = await foundVillageForSettlement(
    { villages, seeds },
    {
      settlementId: 'settlement-1',
      landscape,
      today: FOUNDED,
      name: 'Libice',
      // dvorec na nejbližším volném místě u místa vsi (trade.md – Dvůr od prvního dne)
      dwelling: { x: site.x, z: site.z, rotation: 0 },
      yard: site.yard,
      lordName: 'Bořivoj',
    },
  );
  if (!founded.ok) throw new Error(founded.reason);
  const state = villages.records.get(founded.village.id)!.state;
  state.discoveries = { woodenBridge: 800 };
  state.woodLogs = 60;
  return { villages, villageId: founded.village.id };
}

describe('placeBridge', () => {
  it('most přes řeku se uloží jako stavba a nese villageId; konce spočítá server', async () => {
    const { villages, villageId } = await setup();
    const at = click();
    const result = await placeBridge(
      { villages },
      { villageId, landscape, today: FOUNDED + 1, bridge: 'wood', ...at, turnDeg: 0 },
    );
    if (!result.ok) throw new Error(result.reason);
    expect(result.village.id).toBe(villageId);
    const state = villages.records.get(villageId)!.state;
    const c = state.constructions.find((x) => x.kind === 'bridge')!;
    const span = bridgeSpanAt(landscape, at.x, at.z, 0)!;
    // most si pamatuje, přes jaký tok vede (plán mostů, Úloha 18 – most přes řeku nahradí brod)
    expect(c.bridge).toEqual({ kind: 'wood', ends: span.ends, over: span.over });
    expect(villageBridges(state)).toEqual([]);
  });

  it('klik mimo vodu most nezačne a stav se nezmění', async () => {
    const { villages, villageId } = await setup();
    const before = structuredClone(villages.records.get(villageId)!.state.constructions);
    const result = await placeBridge(
      { villages },
      { villageId, landscape, today: FOUNDED + 1, bridge: 'wood', x: -50, z: 90, turnDeg: 0 },
    );
    expect(result).toEqual({ ok: false, reason: 'Most jen přes vodní tok.' });
    expect(villages.records.get(villageId)!.state.constructions).toEqual(before);
  });

  it('ves, která novinku nezná, most nepostaví', async () => {
    const { villages, villageId } = await setup();
    villages.records.get(villageId)!.state.discoveries = { woodenBridge: 900 };
    const result = await placeBridge(
      { villages },
      { villageId, landscape, today: FOUNDED + 1, bridge: 'wood', ...click(), turnDeg: 0 },
    );
    expect(result).toEqual({ ok: false, reason: 'Zatím neznámé' });
  });
});
