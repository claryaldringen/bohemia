import type { Pos } from './march-grid';

/** Čtverec vzdálenosti dvou bodů v rovině (m²) – bez odmocniny, pro porovnání vzdáleností. */
export function dist2(a: Pos, b: Pos): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}
