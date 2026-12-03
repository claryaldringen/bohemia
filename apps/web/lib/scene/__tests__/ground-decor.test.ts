import { describe, it, expect } from 'vitest';
import { buildForestField, buildRelief, generateLandscape, obstaclesOf } from '@bohemia/game';
import { obstacleScenery } from '../obstacle-scenery';
import {
  pebblePlacements,
  understoryPlacements,
  UNDERSTORY_BANDS,
  UNDERSTORY_MODELS,
  PEBBLE_SCALE,
  ROCKY_MIN,
} from '../ground-decor';
import { streamCenterline } from '../stream-geometry';
import { tileAt } from '../tile-at';

const landscape = generateLandscape(5);
const stream = streamCenterline(landscape);
const field = buildForestField(landscape);
const relief = buildRelief(landscape);
const rocks = obstacleScenery(obstaclesOf(landscape)).decor;
const understory = understoryPlacements(landscape, field, stream);
const pebbles = pebblePlacements(landscape, stream, [], relief, rocks);
const maxDepth = Math.max(...UNDERSTORY_BANDS.map((b) => b.to));
const minDepth = Math.min(...UNDERSTORY_BANDS.map((b) => b.from));
const bankOf = (p: { worldX: number; worldZ: number }): number =>
  stream.nearest(p.worldX, p.worldZ).bankDistance;

describe('understoryPlacements', () => {
  it('je deterministický a bez id (jen vzhled, ne vrstva překážek)', () => {
    expect(understoryPlacements(landscape, field, stream)).toEqual(understory);
    expect(understory.length).toBeGreaterThan(300);
    for (const p of understory) expect(p.id).toBeUndefined();
  });

  it('stojí jen v lemu lesa (−4 … +4 m od hranice), na mapě a mimo vodu', () => {
    for (const p of understory) {
      const d = field.distanceAt(p.worldX, p.worldZ);
      expect(d).toBeGreaterThanOrEqual(minDepth);
      expect(d).toBeLessThan(maxDepth);
      expect(tileAt(landscape, p.worldX, p.worldZ)).not.toBeNull();
      expect(bankOf(p)).toBeGreaterThan(1.5);
    }
  });

  it('používá modely podrostu ve vlastním meshi (group floor) a je nízký', () => {
    for (const p of understory) {
      expect(UNDERSTORY_MODELS).toContain(p.model);
      expect(p.group).toBe('floor');
      expect(p.scale).toBeLessThan(0.5);
    }
  });

  it('lem řídne ven do louky – víc keřů těsně v lese než 2–4 m před hranicí', () => {
    const inBand = (from: number, to: number): number =>
      understory.filter((p) => {
        const d = field.distanceAt(p.worldX, p.worldZ);
        return d >= from && d < to;
      }).length;
    expect(inBand(0, 2)).toBeGreaterThan(inBand(-4, -2));
    expect(inBand(-4, -2)).toBeGreaterThan(0);
  });
});

describe('pebblePlacements', () => {
  it('je deterministický, bez id a viditelný (0,4–1 m)', () => {
    expect(pebblePlacements(landscape, stream, [], relief, rocks)).toEqual(pebbles);
    expect(pebbles.length).toBeGreaterThan(300);
    for (const p of pebbles) {
      expect(p.id).toBeUndefined();
      expect(['pebbles-1', 'pebbles-2']).toContain(p.model);
      expect(p.scale).toBeGreaterThanOrEqual(PEBBLE_SCALE[0]);
      expect(p.scale).toBeLessThanOrEqual(PEBBLE_SCALE[1]);
      expect(tileAt(landscape, p.worldX, p.worldZ)).not.toBeNull();
    }
  });

  it('kamínky leží na březích, skalnatých místech nebo u skal – ne v rovné louce', () => {
    const near = (p: { worldX: number; worldZ: number }): boolean => {
      if (bankOf(p) <= 2.6) return true;
      if (relief.rockinessAt(p.worldX, p.worldZ) >= ROCKY_MIN - 0.25) return true;
      return rocks.some((r) => Math.hypot(r.worldX - p.worldX, r.worldZ - p.worldZ) < 5);
    };
    const away = pebbles.filter((p) => !near(p));
    // shluk se rozprostře kolem středu – okrajový kamínek může ležet kousek dál
    expect(away.length / pebbles.length).toBeLessThan(0.05);
  });

  it('na břehu jsou kamínky u vody, ne uprostřed koryta', () => {
    const banks = pebblePlacements(landscape, stream, [], { rockinessAt: () => 0 }, []);
    expect(banks.length).toBeGreaterThan(50);
    for (const p of banks) {
      expect(bankOf(p)).toBeGreaterThanOrEqual(-0.3);
      expect(bankOf(p)).toBeLessThanOrEqual(2.5);
    }
  });

  it('kolem skal jsou kamínky jen u skal a jen mimo vodu', () => {
    const rock = rocks.find((r) => r.model.startsWith('rock') && bankOf(r) > 8);
    expect(rock).toBeDefined();
    const around = pebblePlacements(landscape, stream, [], { rockinessAt: () => 0 }, [rock!]);
    const own = around.filter(
      (p) => Math.hypot(p.worldX - rock!.worldX, p.worldZ - rock!.worldZ) < 4,
    );
    for (const p of around.filter((q) => bankOf(q) > 8)) expect(own).toContain(p);
  });
});
