import { describe, expect, it } from 'vitest';
import {
  HERD_PIECE_M,
  herdFormation,
  herdPieces,
  herdPiecesInView,
  pickHerdPiece,
  type HerdPiece,
} from '../journey-herd';
import type { RiderPose } from '../journey-riders';
import type { SceneJourney } from '../journey-riders';

// Dobytek po kusech ve scéně (plán 2026-12-08-captives-forest-herds – Úloha 15).

const dot = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
  a.x * b.x + a.z * b.z;

describe('herdFormation – šik za pasákem', () => {
  it('kusy v řadách za pasákem, deterministicky a bez překryvu', () => {
    const pos = { x: 100, z: 50 };
    const heading = { x: 0, z: 1 };
    expect(herdFormation(pos, heading, 0)).toEqual([]);
    const spots = herdFormation(pos, heading, 11);
    expect(spots).toHaveLength(11);
    expect(herdFormation(pos, heading, 11)).toEqual(spots);
    for (const p of spots) {
      // za pasákem – proti směru chůze aspoň o odstup
      expect(dot({ x: p.x - pos.x, z: p.z - pos.z }, heading)).toBeLessThanOrEqual(
        -HERD_PIECE_M.behind + 1e-9,
      );
    }
    for (let i = 0; i < spots.length; i++) {
      for (let k = i + 1; k < spots.length; k++) {
        const d = Math.hypot(spots[i]!.x - spots[k]!.x, spots[i]!.z - spots[k]!.z);
        expect(d).toBeGreaterThanOrEqual(HERD_PIECE_M.spacing - 1e-9);
      }
    }
    // první kusy stojí v první řadě – stejně daleko za pasákem
    const back = (p: { x: number; z: number }): number => pos.z - p.z;
    expect(back(spots[0]!)).toBeCloseTo(back(spots[1]!), 9);
    expect(back(spots[10]!)).toBeGreaterThan(back(spots[0]!));
  });

  it('otočený směr otočí šik', () => {
    const a = herdFormation({ x: 0, z: 0 }, { x: 0, z: 1 }, 4);
    const b = herdFormation({ x: 0, z: 0 }, { x: 1, z: 0 }, 4);
    a.forEach((p, i) => {
      expect(b[i]!.x).toBeCloseTo(p.z, 9);
      expect(b[i]!.z).toBeCloseTo(-p.x, 9);
    });
  });
});

const pose = (over: Partial<RiderPose>): RiderPose =>
  ({
    journeyId: 'j1:0',
    own: true,
    key: 'm1',
    personId: 1,
    lord: false,
    mounted: false,
    wounded: false,
    look: 'man',
    led: false,
    x: 10,
    z: 10,
    hx: 0,
    hz: 1,
    speed: 0,
    ...over,
  }) as RiderPose;

const journey = (over: Partial<SceneJourney>): SceneJourney =>
  ({
    journeyId: 'j1:0',
    own: true,
    leader: '',
    house: '',
    tick: 0,
    pos: { x: 10, z: 10 },
    goal: null,
    men: [],
    arrived: true,
    phase: 'out',
    waitDaysLeft: null,
    home: null,
    ...over,
  }) as SceneJourney;

describe('herdPieces – kus po kuse za hloučkem', () => {
  const animals = [
    { id: 4, species: 'sheep' as const },
    { id: 9, species: 'cow' as const },
  ];

  it('kusy vlastního hloučku za jeho lidmi; jdou s nimi, stojí s nimi', () => {
    const standing = herdPieces([pose({})], [journey({ animals })]);
    const spots = herdFormation({ x: 10, z: 10 }, { x: 0, z: 1 }, 2);
    expect(standing).toEqual([
      expect.objectContaining({ key: 'ja:j1:0:4', id: 4, species: 'sheep', own: true, speed: 0 }),
      expect.objectContaining({ key: 'ja:j1:0:9', id: 9, species: 'cow', own: true, speed: 0 }),
    ]);
    expect(standing[0]!.x).toBeCloseTo(spots[0]!.x, 9);
    expect(standing[1]!.z).toBeCloseTo(spots[1]!.z, 9);
    const walking = herdPieces([pose({ speed: 1.2 })], [journey({ animals, arrived: false })]);
    expect(walking.every((p) => p.speed === 1.2)).toBe(true);
  });

  it('stádo bez lidí stojí na místě hloučku; cizí kusy bez id', () => {
    const stray = herdPieces(
      [],
      [journey({ own: false, animals: [{ id: null, species: 'pig' }] })],
    );
    expect(stray).toHaveLength(1);
    expect(stray[0]).toMatchObject({ id: null, species: 'pig', own: false, speed: 0 });
    expect(Math.hypot(stray[0]!.x - 10, stray[0]!.z - 10)).toBeLessThan(HERD_PIECE_M.behind + 3);
  });
});

describe('výběr kusů klikem a v záběru', () => {
  const pieces: HerdPiece[] = [
    {
      key: 'a',
      journeyId: 'j1:0',
      id: 1,
      species: 'sheep',
      own: true,
      x: 0,
      z: 0,
      hx: 0,
      hz: 1,
      speed: 0,
    },
    {
      key: 'b',
      journeyId: 'j1:0',
      id: 2,
      species: 'sheep',
      own: true,
      x: 50,
      z: 0,
      hx: 0,
      hz: 1,
      speed: 0,
    },
    {
      key: 'c',
      journeyId: 'j1:0',
      id: 3,
      species: 'cow',
      own: true,
      x: 5,
      z: 0,
      hx: 0,
      hz: 1,
      speed: 0,
    },
    {
      key: 'd',
      journeyId: 'j2:0',
      id: null,
      species: 'sheep',
      own: false,
      x: 2,
      z: 0,
      hx: 0,
      hz: 1,
      speed: 0,
    },
    {
      key: 'e',
      journeyId: 'j1:1',
      id: 4,
      species: 'sheep',
      own: true,
      x: 500,
      z: 0,
      hx: 0,
      hz: 1,
      speed: 0,
    },
  ];
  // průmět: 1 m = 1 px, výška nahoru
  const project = (x: number, y: number, z: number): { x: number; y: number } => ({
    x: x + 100,
    y: 100 - y - z,
  });

  it('klik vybere nejbližší vlastní kus; cizí kus a daleko nic', () => {
    expect(pickHerdPiece(pieces, 100, 99.5, project, () => 0)?.piece.id).toBe(1);
    expect(pickHerdPiece(pieces, 105, 99.5, project, () => 0)?.piece.id).toBe(3);
    expect(pickHerdPiece(pieces, 300, 99.5, project, () => 0)).toBeNull();
    expect(pickHerdPiece(pieces, 102, 99.5, project, () => 0)?.piece.id).not.toBeNull();
  });

  it('dvojklik: všechny vlastní kusy téhož druhu v záběru (i z jiných hloučků výpravy)', () => {
    expect(herdPiecesInView(pieces, 'sheep', 'j1', project, () => 0, 200, 200)).toEqual([1, 2]);
    expect(herdPiecesInView(pieces, 'cow', 'j1', project, () => 0, 200, 200)).toEqual([3]);
  });
});
