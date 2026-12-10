import { describe, expect, it } from 'vitest';
import type { Random } from '../../landscape/random';
import {
  archerMinChance,
  bowShot,
  foeChance,
  missSpot,
  shotChance,
  spreadRadiusM,
  visibleAreaM2,
  type ShotCandidate,
  type TargetPose,
} from '../aim';
import { WAR } from '../rules-war';
import { attacker, battle, defender } from './battle-fixtures';

// Čísla a mez střelce (archery.md – Pravidla 1–2, Rozhodnutí 3).

/** Náhoda se zadanými losy (dokola) a počtem vytažených. */
const rolls = (...values: number[]): Random & { used: number } => {
  const r = { used: 0, next: (): number => values[r.used++ % values.length]! };
  return r as Random & { used: number };
};

/** Nejdelší vzdálenost v m (po 0,1 m, nejvýš 60), ze které střelec s mezí pro `quiver` šípů vystřelí. */
function farthestM(skill: number, quiver: number, areaM2: number, count = 1, spacingM = 0): number {
  const min = archerMinChance(quiver);
  let best = 0;
  for (let d = 3; d <= 60 + 1e-9; d += 0.1) {
    const r = spreadRadiusM(skill, d);
    // `count` cílů v řadě po `spacingM` kolem středu kruhu (jen ty, které se vejdou)
    const cands: ShotCandidate[] = [];
    for (let k = 0; k < count; k++) {
      const off = (k - (count - 1) / 2) * spacingM;
      if (Math.abs(off) <= r) cands.push({ id: `d:${k}`, side: 'defend', areaM2 });
    }
    if (foeChance(cands, 'attack', r) >= min) best = d;
  }
  return best;
}

describe('mez střelce podle toulce', () => {
  it('4 ÷ šípy, nejvýš ½, prázdný toulec nestřílí', () => {
    expect(WAR.archery.quiver).toBe(24);
    expect(archerMinChance(24)).toBeCloseTo(1 / 6, 9);
    expect(archerMinChance(20)).toBeCloseTo(1 / 5, 9);
    expect(archerMinChance(16)).toBeCloseTo(1 / 4, 9);
    expect(archerMinChance(12)).toBeCloseTo(1 / 3, 9);
    for (const q of [8, 7, 3, 1]) expect(archerMinChance(q)).toBe(0.5);
    expect(archerMinChance(0)).toBe(Number.POSITIVE_INFINITY);
  });

  it('luk střílí od 3 m, dosah zblízka 3 m', () => {
    expect(WAR.combat.bowMinM).toBe(WAR.combat.meleeM);
    expect(WAR.combat.bowMinM).toBe(3);
    expect(WAR.combat.bowMaxM).toBe(60);
  });
});

describe('odkud vystřelí – tabulka archery.md, Pravidla 2.4', () => {
  const standing = visibleAreaM2('standing');
  const parapet = visibleAreaM2('parapet');
  const rows: [number, number[], number[]][] = [
    // dovednost, stojící muž (24 / 12 / 8 šípů), za předprsní (24 / 8 šípů)
    [0, [19, 13, 11], [10, 6]],
    [20, [22, 16, 13], [12, 7]],
    [50, [31, 22, 18], [17, 10]],
    [100, [60, 54, 44], [41, 24]],
  ];
  for (const [skill, stand, para] of rows) {
    it(`dovednost ${skill}`, () => {
      [24, 12, 8].forEach((q, i) => {
        expect(farthestM(skill, q, standing)).toBeGreaterThanOrEqual(stand[i]! - 1);
        expect(farthestM(skill, q, standing)).toBeLessThanOrEqual(stand[i]! + 1);
      });
      [24, 8].forEach((q, i) => {
        expect(farthestM(skill, q, parapet)).toBeGreaterThanOrEqual(para[i]! - 1);
        expect(farthestM(skill, q, parapet)).toBeLessThanOrEqual(para[i]! + 1);
      });
    });
  }

  it('hlouček: šik 10 mužů (2 × 5, rozestup 2 m) – nováček s plným toulcem vystřelí ze ≈ 46 m', () => {
    const min = archerMinChance(24);
    let best = 0;
    for (let d = 3; d <= 60 + 1e-9; d += 0.1) {
      const r = spreadRadiusM(0, d);
      const cands: ShotCandidate[] = [];
      for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 5; col++) {
          const dx = (col - 2) * 2;
          const dz = (row - 0.5) * 2;
          if (dx * dx + dz * dz <= r * r) {
            cands.push({ id: `d:${row}${col}`, side: 'defend', areaM2: 0.85 });
          }
        }
      }
      if (foeChance(cands, 'attack', r) >= min) best = d;
    }
    expect(best).toBeGreaterThan(40);
    expect(best).toBeLessThan(52);
  });
});

describe('výstřel s mezí', () => {
  const b = battle({
    attackers: [attacker(0, { x: 0, z: -30 }, { line: true, strength: 2, bowSkill: 0 })],
    defenders: [defender(1, { x: 0, z: 0 })],
  });
  const shooter = b.fighters.find((f) => f.id === 'a:0')!;
  const target = b.fighters.find((f) => f.id === 'd:1')!;
  const stand = (): TargetPose => 'standing';

  it('pod mezí nestřílí a nevytáhne žádný los', () => {
    const rng = rolls(0, 0);
    // nováček na 30 m: šance ≈ 0,85 ÷ (π × 2²) ≈ 0,07 < 1/6
    expect(bowShot(shooter, target, b.fighters, stand, rng, 0, archerMinChance(24))).toEqual({
      fired: false,
    });
    expect(rng.used).toBe(0);
  });

  it('nad mezí (nebo bez meze) střílí dva losy; minutý šíp má místo dopadu v kruhu', () => {
    const rng = rolls(0.9, 0.25);
    const shot = bowShot(shooter, target, b.fighters, stand, rng, 0, 0);
    expect(rng.used).toBe(2);
    expect(shot.fired).toBe(true);
    if (!shot.fired) return;
    expect(shot.hit).toBeNull();
    const r = spreadRadiusM(0, 30);
    expect(shot.lands).not.toBeNull();
    expect(
      Math.hypot(shot.lands!.x - target.pos.x, shot.lands!.z - target.pos.z),
    ).toBeLessThanOrEqual(r + 1e-9);
  });

  it('zásah nemá místo dopadu', () => {
    const shot = bowShot(shooter, target, b.fighters, stand, rolls(0, 0), 0, 0);
    expect(shot).toEqual({ fired: true, hit: 'd:1', lands: null });
  });

  it('vlastní v kruhu se do meze nepočítají, ale šíp je trefit smí', () => {
    const own = battle({
      attackers: [
        attacker(0, { x: 0, z: -30 }, { line: true, bowSkill: 0 }),
        attacker(1, { x: 0.2, z: 0 }, { group: 1 }),
        attacker(2, { x: -0.2, z: 0 }, { group: 1 }),
      ],
      defenders: [defender(1, { x: 0, z: 0 })],
    });
    const s = own.fighters.find((f) => f.id === 'a:0')!;
    const t = own.fighters.find((f) => f.id === 'd:1')!;
    const r = spreadRadiusM(0, 30);
    const cands: ShotCandidate[] = own.fighters
      .filter((f) => f.id !== 'a:0')
      .map((f) => ({ id: f.id, side: f.side, areaM2: 0.85 }));
    // všichni tři dohromady by mez splnili, samotný nepřítel ne
    expect(shotChance(cands, r)).toBeGreaterThan(archerMinChance(24));
    expect(foeChance(cands, 'attack', r)).toBeLessThan(archerMinChance(24));
    const rng = rolls(0, 0);
    expect(bowShot(s, t, own.fighters, stand, rng, 0, archerMinChance(24))).toEqual({
      fired: false,
    });
    expect(rng.used).toBe(0);
    // bez meze šíp vlastního trefit smí (pick 0 → první v pořadí bojovníků)
    const free = bowShot(s, t, own.fighters, stand, rolls(0, 0), 0, 0);
    expect(free.fired && free.hit !== null).toBe(true);
  });

  it('hod z ochozu (bez meze) beze změny: střílí, i když je šance malá', () => {
    expect(bowShot(shooter, target, b.fighters, stand, rolls(0.9, 0.5), 20).fired).toBe(true);
  });
});

describe('místo dopadu minutého šípu', () => {
  it('leží v kruhu, je deterministické a závisí na losech', () => {
    const at = { x: 10, z: 20 };
    const a = missSpot(at, 3, 0.2, 0.7, 0.3);
    expect(missSpot(at, 3, 0.2, 0.7, 0.3)).toEqual(a);
    expect(Math.hypot(a.x - at.x, a.z - at.z)).toBeLessThanOrEqual(3 + 1e-9);
    expect(missSpot(at, 3, 0.2, 0.7, 0.6)).not.toEqual(a);
    // těsně nad šancí leží u středu, na horní mezi losu na okraji kruhu
    const near = missSpot(at, 3, 0.2, 0.2, 0.3);
    expect(Math.hypot(near.x - at.x, near.z - at.z)).toBeCloseTo(0, 6);
  });
});
