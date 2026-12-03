import type { ColoredGeometry } from './ore-site-layout';

// Vydlabaný člun (monoxyl) jako síť s barvami vrcholů – přesunuto z ozdobného přístaviště
// Splavné řeky (plán Monoxyly a molo, Úloha 5). Použije ho scéna člunů (Úloha 11).

type Rgb = readonly [number, number, number];

/** Barvy člunu: vnější stěna a vydlabané vnitřek (RGB 0–1). */
export const DUGOUT_COLORS = {
  hull: [0.5, 0.36, 0.22],
  inside: [0.3, 0.2, 0.12],
} as const satisfies Record<string, Rgb>;

/** Délka a šířka člunu (m) – půdorys pro scénu. */
export const DUGOUT_SIZE = { lengthM: 6, widthM: 0.86 } as const;

/** Vydlabaný člun (6 × 0,85 m): průřezy ve tvaru U podél délky, uvnitř tmavší. */
export function addDugout(
  out: ColoredGeometry,
  x: number,
  y: number,
  z: number,
  angle: number,
): void {
  const length = DUGOUT_SIZE.lengthM;
  const stations = 9;
  const profile: readonly [number, number, boolean][] = [
    [-1, 1, false],
    [-0.8, 0.2, false],
    [0, 0, false],
    [0.8, 0.2, false],
    [1, 1, false],
    [0.75, 0.95, true],
    [0, 0.25, true],
    [-0.75, 0.95, true],
  ];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const base = out.positions.length / 3;
  for (let i = 0; i < stations; i++) {
    const t = i / (stations - 1);
    const along = (t - 0.5) * length;
    // příď a záď se zužují a zvedají
    const taper = Math.sqrt(Math.max(0.05, 1 - Math.pow(2 * t - 1, 4)));
    const rise = Math.pow(2 * t - 1, 2) * 0.12;
    for (const [px, py, inside] of profile) {
      const ox = px * 0.43 * taper;
      const oy = py * 0.48 * (0.6 + 0.4 * taper) + rise;
      out.positions.push(x + ox * c + along * s, y + oy, z - ox * s + along * c);
      out.colors.push(...(inside ? DUGOUT_COLORS.inside : DUGOUT_COLORS.hull));
    }
  }
  const n = profile.length;
  for (let i = 0; i < stations - 1; i++) {
    for (let p = 0; p < n; p++) {
      const p1 = (p + 1) % n;
      const a = base + i * n + p;
      const b = base + i * n + p1;
      const cc = a + n;
      const d = b + n;
      out.indices.push(a, cc, b, b, cc, d);
    }
  }
  // čela přídě a zádi
  for (const i of [0, stations - 1]) {
    const first = base + i * n;
    for (let p = 1; p < n - 1; p++) out.indices.push(first, first + p, first + p + 1);
  }
}
