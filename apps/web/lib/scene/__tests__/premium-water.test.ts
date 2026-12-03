import { describe, expect, it } from 'vitest';
import {
  CURRENT_LAYER_VERSIONS,
  generateAcceptedLandscape,
  generateLandscape,
  generateLandscapeAttempt,
  riverCenterline,
  streamCenterline,
} from '@bohemia/game';
import { decorPlacements } from '../decor-placement';
import { fishSchools } from '../fauna-placement';
import { buildRenderSurface, RENDER_SUBDIVISION } from '../render-surface';

// Řeka prémiových krajin jde ve scéně stejnou cestou jako potok (premium-landscapes.md – Vzhled):
// voda, koryto, břehy, rákos, ryby; koryto řeky je hlubší. Průměrná krajina beze změny – hlídají
// testy výškové sítě, ozdob a ryb potoka.

const withRiver = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'confluence');
const surface = buildRenderSurface(withRiver);
const river = riverCenterline(withRiver)!;

describe('řeka ve scéně', () => {
  it('výšková síť zná řeku: hladina nad osou řeky, koryto hlubší než potok', () => {
    expect(surface.river).not.toBeNull();
    const depths: number[] = [];
    const n = surface.resolution;
    const origin = surface.position(0);
    const step = withRiver.cellSizeM / RENDER_SUBDIVISION;
    for (const p of river.points.filter((_, k) => k % 10 === 5)) {
      const i = Math.round((p.x - origin.x) / step);
      const j = Math.round((p.z - origin.z) / step);
      if (i < 0 || j < 0 || i >= n || j >= n) continue;
      const v = j * n + i;
      expect(Number.isFinite(surface.waterLevel[v]!)).toBe(true);
      if (p.shallow === 0) depths.push(surface.waterLevel[v]! - surface.heights[v]!);
    }
    depths.sort((a, b) => a - b);
    // hlubší než běžný úsek potoka (1 m) – uprostřed koryta řeky ≈ 2 m
    expect(depths[Math.floor(depths.length / 2)]!).toBeGreaterThan(1.5);
  });

  it('dotazy na vodu scény berou potok i řeku, body osy jsou potoka', () => {
    const p = river.points[Math.floor(river.points.length / 2)]!;
    expect(surface.stream.nearest(p.x, p.z).bankDistance).toBeLessThan(0);
    expect(surface.stream.points).toEqual(streamCenterline(withRiver).points);
  });

  it('rákos a lekníny i podél řeky (stanice řeky), potok má své jako bez řeky', () => {
    const streamOnly = decorPlacements(withRiver, surface.stream);
    const both = decorPlacements(withRiver, surface.stream, surface.rivers);
    expect(both.slice(0, streamOnly.length)).toEqual(streamOnly);
    const alongRiver = both.slice(streamOnly.length);
    expect(
      alongRiver.filter((d) => d.model === 'reeds' || d.model === 'cattails').length,
    ).toBeGreaterThan(100);
    for (const d of alongRiver) {
      expect(river.nearest(d.worldX, d.worldZ, 60).bankDistance).toBeLessThan(4);
    }
  });

  it('ryby smí i do řeky (proud řeky není nad mez ryb), hejn nejvýš jako dřív', () => {
    const schools = fishSchools(surface);
    expect(schools.length).toBeGreaterThan(0);
    expect(schools.length).toBeLessThanOrEqual(7);
  });
});

describe('horský průsmyk – masiv na okraji mapy', () => {
  it('masivy jsou nejvyšší na okraji už v generátoru – scéna kreslí okraj podle dat, hřbet zůstane', () => {
    const pass = generateLandscape(42, CURRENT_LAYER_VERSIONS, 'mountain-pass');
    const plain = generateLandscapeAttempt(
      generateAcceptedLandscape(42, CURRENT_LAYER_VERSIONS, 'mountain-pass').seed,
      CURRENT_LAYER_VERSIONS,
    );
    const scene = buildRenderSurface(pass);
    const n = scene.resolution;
    const size = pass.size;
    // okraj mapy proříznou masivy průsmyku (Martin 29. 11. 2026: „Mapa klidně může začínat
    // zvednutým pohořím.“) – na okraji je terén výš než kdekoli v průměrné krajině
    const top = (a: Float32Array): number => a.reduce((m, h) => Math.max(m, h), -Infinity);
    let edgeTop = -Infinity;
    for (let k = 0; k < size; k++) {
      for (const i of [k * size, k * size + size - 1, k, (size - 1) * size + k]) {
        edgeTop = Math.max(edgeTop, pass.heights[i]!);
      }
    }
    expect(edgeTop).toBeGreaterThan(top(plain.heights) + 60);
    // scéna okraj nemění – střed krajního políčka v datech = krajní bod sítě (mimo vodu)
    for (let k = 0; k < size; k += 9) {
      const v = k * RENDER_SUBDIVISION * n;
      if (Number.isFinite(scene.waterLevel[v]!)) continue;
      expect(scene.heights[v]).toBeCloseTo(pass.heights[k * size]!, 4);
    }
    // hřbet zůstane – nejvyšší místo scény jako v datech
    expect(top(scene.heights)).toBeGreaterThan(top(pass.heights) - 1);
    expect(top(pass.heights)).toBeGreaterThan(top(plain.heights) + 30);
  });

  it('průměrná krajina téhož seedu okraje nemění', () => {
    const plain = generateLandscape(42);
    const scene = buildRenderSurface(plain);
    const n = scene.resolution;
    // střed krajního políčka v datech = krajní bod sítě scény (mimo vodu)
    for (let k = 0; k < plain.size; k += 9) {
      const v = k * RENDER_SUBDIVISION * n;
      if (Number.isFinite(scene.waterLevel[v]!)) continue;
      expect(scene.heights[v]).toBeCloseTo(plain.heights[k * plain.size]!, 4);
    }
  });
});
