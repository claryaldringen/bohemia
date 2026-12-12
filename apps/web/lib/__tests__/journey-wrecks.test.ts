import { describe, expect, it } from 'vitest';
import { withWrecks, wrecksKey, wrecksOf } from '../journey-wrecks';
import type { SceneVillage } from '../village-view-scene-types';

// Co výpravy ve vsi zničily dřív, než se to ves dozví (groups.md 31–35): most padl a obydlí hoří
// ve scéně hned – nikdo nevidí stát stavbu, která už padla nebo hoří.

const village = (): SceneVillage => ({
  dwellings: [
    {
      id: 1,
      type: 'polozemnice',
      position: { x: 10, z: 20, rotation: 0.5 },
      built: true,
      progress: 1,
    },
    { id: 2, type: 'srub', position: { x: 40, z: 20, rotation: 0 }, built: true, progress: 1 },
  ],
  fields: [],
  bridges: [
    {
      id: 7,
      kind: 'wood',
      ends: [
        [0, 0],
        [0, 30],
      ],
      built: true,
      progress: 1,
    },
  ],
});

describe('zničené od výprav ve scéně vsi', () => {
  it('sjednotí zničené všech návštěvníků; nic – null', () => {
    expect(wrecksOf([{}, {}])).toBeNull();
    const w = wrecksOf([
      { wrecks: { bridges: [7], burning: [] } },
      { wrecks: { bridges: [7], burning: [{ id: 1, day: 900 }] } },
    ]);
    expect(w).toEqual({ bridges: [7], burning: [{ id: 1, day: 900 }] });
    expect(wrecksKey(w)).toBe('7|1@900');
  });

  it('most má zbytky pilot, obydlí hoří ode dne zapálení; nic – týž objekt', () => {
    const v = village();
    expect(withWrecks(v, null)).toBe(v);
    const out = withWrecks(v, { bridges: [7], burning: [{ id: 1, day: 900 }] });
    expect(out.bridges?.[0]?.gone).toBe('cut');
    expect(out.fire).toEqual({
      day: 900,
      burning: [{ id: 1, x: 10, z: 20, type: 'polozemnice', rotation: 0.5, started: true }],
    });
  });

  it('požár vsi (kronika) má přednost; shořelé obydlí se přeskočí', () => {
    const v = village();
    v.fire = { day: 901, burning: [{ id: 2, x: 40, z: 20, type: 'srub', rotation: 0 }] };
    expect(withWrecks(v, { bridges: [], burning: [{ id: 1, day: 900 }] }).fire).toBe(v.fire);
    expect(withWrecks(v, { bridges: [], burning: [{ id: 9, day: 900 }] })).toBe(v);
  });

  it('zapálený kostel hoří ve scéně hned (plán 2026-12-10-church-attack – Úloha 12)', () => {
    const w = wrecksOf([
      { wrecks: { bridges: [], burning: [], churches: [{ id: 5, day: 901 }] } },
      { wrecks: { bridges: [], burning: [], churches: [{ id: 5, day: 900 }] } },
    ]);
    expect(w).toEqual({ bridges: [], burning: [], churches: [{ id: 5, day: 900 }] });
    expect(wrecksKey(w)).toBe('||5@900');
    const church = {
      id: 5,
      type: 'chancel' as const,
      dims: { kind: 'long' as const, width: 5, length: 8, height: 7 },
      position: { x: 60, z: 60, rotation: 0 },
      progress: { foundation: 1, walls: 1, roof: 1, decor: 1 },
      decorated: true,
      built: true,
      priest: false,
      graves: 0,
    };
    const v = { ...village(), churches: [church, { ...church, id: 6 }] };
    const out = withWrecks(v, w);
    expect(out.churches?.map((c) => c.roofFire)).toEqual([900, undefined]);
    // ves už ví, že střecha shořela – plameny na střeše ne (vyhořelý dohořívá podle vsi)
    const known = {
      ...v,
      churches: [{ ...church, roofBurned: true as const, roofBurnedDay: 901 }],
    };
    expect(withWrecks(known, w)).toBe(known);
    // kostel, který ves nemá – beze změny
    expect(withWrecks(village(), w).churches).toBeUndefined();
  });
});

describe('hořící ohrada a prolomený úsek od výprav', () => {
  const pen = (id: number): NonNullable<SceneVillage['pens']>[number] => ({
    id,
    cell: { x: 1, y: 1 } as never,
    x: 50,
    z: 60,
    size: 15,
    built: true,
    progress: 1,
    oxen: 0,
    trainees: 0,
    cows: 0,
  });
  const burningPen = { ref: { structure: 'pen', id: 2 }, day: 900 } as const;

  it('sjednotí ohrady a průlomy návštěvníků; klíč je nese', () => {
    const w = wrecksOf([
      { wrecks: { bridges: [], burning: [], structures: [burningPen] } },
      {
        wrecks: {
          bridges: [],
          burning: [],
          structures: [{ ref: { structure: 'pen', id: 2 }, day: 901 }],
          breaches: [{ villageId: 'v', fortificationId: 1, segments: [2], day: 900 }],
        },
      },
    ]);
    expect(w?.structures).toEqual([burningPen]);
    expect(w?.breaches).toHaveLength(1);
    expect(wrecksKey(w)).not.toBe(wrecksKey({ bridges: [], burning: [] }));
    expect(wrecksKey(w)).toContain('pen:2@900');
  });

  it('hořící ohrada má den zapálení; ohrada, kterou ves už nemá, se přeskočí', () => {
    const v: SceneVillage = { ...village(), pens: [pen(1), pen(2)] };
    const out = withWrecks(v, { bridges: [], burning: [], structures: [burningPen] });
    expect(out.pens?.find((p) => p.id === 2)?.burning).toBe(900);
    expect(out.pens?.find((p) => p.id === 1)?.burning).toBeUndefined();
    const gone = withWrecks(village(), { bridges: [], burning: [], structures: [burningPen] });
    expect(gone.pens).toBeUndefined();
  });

  it('podetnutá modla leží ve scéně hned jako zbytek; svatyně také; cizí modla stojí', () => {
    const idol = {
      id: 2,
      kind: 'idol',
      position: { x: 5, z: 6, rotation: 0 },
      built: true,
    } as const;
    const other = { ...idol, id: 3 };
    const v: SceneVillage = {
      ...village(),
      sacred: {
        oaks: [],
        groves: [],
        buildings: [
          { ...idol, progress: 1 },
          { ...other, progress: 1 },
        ],
      },
    };
    const felled = [{ villageId: 'v', ref: { structure: 'idol' as const, id: 2 }, day: 900 }];
    const out = withWrecks(v, { bridges: [], burning: [], felled });
    expect(out.sacred?.buildings.map((x) => x.id)).toEqual([3]);
    expect(out.sacred?.ruins).toEqual([
      { id: 2, kind: 'idol', position: idol.position, overgrowth: 0 },
    ]);
    expect(wrecksKey(wrecksOf([{ wrecks: { bridges: [], burning: [], felled } }]))).toContain(
      'idol:2@900',
    );
    // ves už modlu nemá (událost doručena) – beze změny
    const none: SceneVillage = { ...village(), sacred: { oaks: [], groves: [], buildings: [] } };
    expect(withWrecks(none, { bridges: [], burning: [], felled })).toBe(none);
  });

  it('prolomený úsek ve vsi vlastníka je prolomený i ohořelý jako po fortification-breach', () => {
    const fort = {
      id: 1,
      segments: [
        { index: 0, builtDay: 1, state: 1 },
        { index: 1, builtDay: 1, state: 1 },
      ],
      gates: [],
      looks: [{ age: 1 }, { age: 1 }],
    } as unknown as NonNullable<SceneVillage['forts']>[number];
    const v: SceneVillage = { ...village(), forts: [fort] };
    const breaches = [
      { villageId: 'v', fortificationId: 1, segments: [1], burned: [1], day: 900 },
      { villageId: 'v', fortificationId: 9, segments: [0], day: 900 },
    ];
    const out = withWrecks(v, { bridges: [], burning: [], breaches });
    const seg = out.forts![0]!.segments;
    expect(seg[1]).toMatchObject({ breachedDay: 900, burnedDay: 900, state: 0 });
    expect(seg[0]!.breachedDay).toBeUndefined();
    // původní stav vsi se nemění
    expect(fort.segments[1]!.breachedDay).toBeUndefined();
    // úsek, který ves už zná jako prolomený, zůstane (týž objekt)
    const again = withWrecks(out, { bridges: [], burning: [], breaches });
    expect(again.forts).toBe(out.forts);
  });
});

describe('brány zavřené správcem ve scéně vsi (fortifications.md – Kdo zavírá bránu)', () => {
  const fort = {
    id: 1,
    segments: [
      { index: 0, builtDay: 1, state: 1 },
      { index: 1, builtDay: 1, state: 1 },
      { index: 2, builtDay: null, state: 1 },
    ],
    gates: [
      { segment: 0, offsetM: 5, x: 0, z: 0 },
      { segment: 1, offsetM: 5, x: 9, z: 0, demolishedDay: 3 },
      { segment: 2, offsetM: 5, x: 18, z: 0 },
    ],
    closedGates: [],
    looks: [{ age: 1 }, { age: 1 }, { age: null }],
  } as unknown as NonNullable<SceneVillage['forts']>[number];

  it('sjednotí zavření návštěvníků; klíč ho nese', () => {
    const w = wrecksOf([
      { wrecks: { bridges: [], burning: [] } },
      { wrecks: { bridges: [], burning: [], gatesShut: true } },
    ]);
    expect(w?.gatesShut).toBe(true);
    expect(wrecksKey(w)).not.toBe(wrecksKey({ bridges: [], burning: [] }));
  });

  it('vlastník vidí zavřené brány hned – jen stojící na postaveném dílu', () => {
    const v: SceneVillage = { ...village(), forts: [fort] };
    const out = withWrecks(v, { bridges: [], burning: [], gatesShut: true });
    expect(out.forts![0]!.closedGates).toEqual([0]);
    expect(fort.closedGates).toEqual([]);
    // už zavřené – týž objekt
    expect(withWrecks(out, { bridges: [], burning: [], gatesShut: true }).forts).toBe(out.forts);
  });
});
