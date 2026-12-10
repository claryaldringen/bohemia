import { describe, expect, it } from 'vitest';
import type { SceneChurch } from '../../church-view';
import { churchAim } from '../church-aim';
import type { Ray } from '../village-picking';

// Kostel pod kurzorem pro Útok (plán 2026-12-10-church-attack – Úloha 11, Otázka 2): zásah výš než
// koruna zdi části je střecha (`roof` – rovnou zapálit), níž zeď či dveře (`door`).

/** Jednolodní kostel s kněžištěm 5 × 8 × 7 m na rovině ve výšce 0 – koruna lodi 7,3 m (s podezdívkou). */
const church = (over: Partial<SceneChurch> = {}): SceneChurch => ({
  id: 2,
  type: 'chancel',
  dims: { kind: 'long', width: 5, length: 8, height: 7 },
  position: { x: 0, z: 0, rotation: 0 },
  progress: { foundation: 1, walls: 1, roof: 1, decor: 1 },
  decorated: false,
  built: true,
  priest: true,
  graves: 0,
  ...over,
});
const flat = (): number => 0;
const ray = (origin: [number, number, number], direction: [number, number, number]): Ray => ({
  origin: { x: origin[0], y: origin[1], z: origin[2] },
  direction: { x: direction[0], y: direction[1], z: direction[2] },
});

describe('churchAim', () => {
  it('shora na loď – střecha', () => {
    expect(churchAim([church()], ray([0, 50, 0], [0, -1, 0]), flat)).toEqual({
      id: 2,
      way: 'roof',
    });
  });

  it('kamera z boku pod 45° – zeď pod korunou dveře, nad korunou střecha', () => {
    // paprsek y = 1 − x trefí západní zeď (x ≈ −4,8) ve výšce ≈ 5,8 m – pod korunou 7,3 m
    expect(churchAim([church()], ray([-30, 31, 0], [1, -1, 0]), flat)).toEqual({
      id: 2,
      way: 'door',
    });
    // paprsek y = 10 − x vejde do kostela shora (koruna i hřeben jsou pod ním)
    expect(churchAim([church()], ray([-30, 40, 0], [1, -1, 0]), flat)).toEqual({
      id: 2,
      way: 'roof',
    });
  });

  it('vodorovný paprsek – nízko zeď, nad korunou střecha (nejen po krocích výšky)', () => {
    expect(churchAim([church()], ray([-40, 2, 0.4], [1, 0, 0]), flat)?.way).toBe('door');
    expect(churchAim([church()], ray([-40, 8, 0.4], [1, 0, 0]), flat)?.way).toBe('roof');
    expect(churchAim([church()], ray([-40, 30, 0.4], [1, 0, 0]), flat)).toBeNull();
  });

  it('mimo kostel, staveniště a bez kostelů nic; vyhořelý kostel má zdi', () => {
    expect(churchAim([church()], ray([20, 50, 20], [0, -1, 0]), flat)).toBeNull();
    expect(churchAim([church({ built: false })], ray([0, 50, 0], [0, -1, 0]), flat)).toBeNull();
    expect(churchAim([], ray([0, 50, 0], [0, -1, 0]), flat)).toBeNull();
    expect(churchAim([church({ roofBurned: true })], ray([0, 50, 0], [0, -1, 0]), flat)).toEqual({
      id: 2,
      way: 'roof',
    });
  });

  it('natočený a posunutý kostel na kopci; ze dvou za sebou vyhraje bližší kameře', () => {
    const far = church({ id: 5, position: { x: 40, z: 0, rotation: Math.PI / 2 } });
    const hill = (): number => 20;
    expect(churchAim([far], ray([40, 80, 3], [0, -1, 0]), hill)).toEqual({ id: 5, way: 'roof' });
    expect(churchAim([far], ray([40, 80, 8], [0, -1, 0]), hill)).toBeNull();
    const both = [far, church({ id: 3 })];
    expect(churchAim(both, ray([-40, 3, 0], [1, 0, 0]), flat)?.id).toBe(3);
    expect(churchAim(both, ray([90, 3, 0], [-1, 0, 0]), flat)?.id).toBe(5);
  });
});
