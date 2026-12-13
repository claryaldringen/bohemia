import { describe, expect, it } from 'vitest';
import { MARCH_FOREST, type MarchGrid } from '@bohemia/game';
import {
  attackTarget,
  caravanAttackTarget,
  villageAttackTarget,
  bridgeAttackTarget,
  buildingAttackTarget,
  churchAttackTarget,
  churchClick,
  structureAttackTarget,
  churchExits,
  EDGE_BAND_M,
  edgeDirection,
  forestEnter,
  houseClick,
  houseExits,
  orderClick,
  orderFromClick,
} from '../journey-orders';
import type { JourneyHit } from '../scene-war';

const MAP = 1920;
const H = MAP / 2;
const cell = { x: 3, y: -2 };
const click = (point: { x: number; z: number } | null, selected = true) =>
  orderFromClick({ selected, point, mapSizeM: MAP, cell });

describe('orderFromClick', () => {
  it('uprostřed mapy dá go na bod kliknutí', () => {
    expect(click({ x: 120, z: -40 })).toEqual({ kind: 'go', pos: { x: 120, z: -40 }, cell });
    expect(click({ x: 0, z: 0 })).toEqual({ kind: 'go', pos: { x: 0, z: 0 }, cell });
  });

  it.each([
    ['N', { x: 0, z: H - 5 }, { x: 3, y: -1 }],
    ['S', { x: 0, z: -H + 5 }, { x: 3, y: -3 }],
    ['E', { x: H - 5, z: 0 }, { x: 4, y: -2 }],
    ['W', { x: -H + 5, z: 0 }, { x: 2, y: -2 }],
    ['NE', { x: H - 5, z: H - 5 }, { x: 4, y: -1 }],
    ['NW', { x: -H + 5, z: H - 5 }, { x: 2, y: -1 }],
    ['SE', { x: H - 5, z: -H + 5 }, { x: 4, y: -3 }],
    ['SW', { x: -H + 5, z: -H + 5 }, { x: 2, y: -3 }],
  ])('okraj %s dá cross na souseda', (_name, point, target) => {
    expect(click(point)).toEqual({ kind: 'cross', cell: target });
  });

  it('hranice pásu: těsně uvnitř pásu cross, těsně před ním go', () => {
    expect(click({ x: H - EDGE_BAND_M + 0.1, z: 0 })?.kind).toBe('cross');
    expect(click({ x: H - EDGE_BAND_M - 0.1, z: 0 })?.kind).toBe('go');
  });

  it('klik mimo terén nebo bez vybraných lidí nedá rozkaz', () => {
    expect(click(null)).toBeNull();
    expect(click({ x: 10, z: 10 }, false)).toBeNull();
    expect(click({ x: H - 1, z: 0 }, false)).toBeNull();
  });
});

describe('edgeDirection', () => {
  it('střed nic, okraj směr, roh dvě osy', () => {
    expect(edgeDirection({ x: 0, z: 0 }, MAP)).toBeNull();
    expect(edgeDirection({ x: H - 1, z: H - 1 }, MAP)).toBe('NE');
    expect(edgeDirection({ x: -H + 1, z: 0 }, MAP)).toBe('W');
  });
});

describe('orderFromClick – mapa rozkazu', () => {
  it('go nese mapu, kterou scéna ukazuje', () => {
    const order = orderFromClick({
      selected: true,
      point: { x: 5, z: 6 },
      mapSizeM: MAP,
      cell: { x: 2, y: 3 },
    });
    expect(order).toEqual({ kind: 'go', pos: { x: 5, z: 6 }, cell: { x: 2, y: 3 } });
  });
});

describe('orderClick', () => {
  const order = { kind: 'go', pos: { x: 1, z: 2 } } as const;
  it('bez odepření rozkaz odešle', () => {
    expect(orderClick({ order, refusal: null })).toEqual({ kind: 'send', order });
  });
  it('během čekání na odpověď další kliknutí nic neodešle (dvojité pravé kliknutí)', () => {
    expect(orderClick({ order, refusal: null, sending: true })).toEqual({ kind: 'none' });
    expect(orderClick({ order, refusal: null, sending: false })).toEqual({ kind: 'send', order });
  });
  it('odepřený rozkaz ukáže důvod a nic neodešle', () => {
    expect(orderClick({ order, refusal: 'Od 12 let.' })).toEqual({
      kind: 'refuse',
      text: 'Od 12 let.',
    });
  });
  it('mimo terén nic', () => {
    expect(orderClick({ order: null, refusal: 'x' })).toEqual({ kind: 'none' });
  });
});

describe('attackTarget (plán 2026-12-06-groups – Úloha A4)', () => {
  const ENEMY: JourneyHit = {
    journeyId: 'jb',
    partyId: 2,
    own: false,
    personId: null,
    atWar: true,
  };

  it('pravé tlačítko (bez síly) jen na rod ve válce; cizí id člověka se neposílá', () => {
    expect(attackTarget(ENEMY, ['j1'], false)).toEqual({ journeyId: 'jb', partyId: 2 });
    expect(attackTarget({ ...ENEMY, atWar: false }, ['j1'], false)).toBeNull();
  });

  it('tlačítko Útok (silou) na kohokoli živého – i vlastní rod z jiné vsi s člověkem', () => {
    expect(attackTarget({ ...ENEMY, atWar: false }, ['j1'], true)).toEqual({
      journeyId: 'jb',
      partyId: 2,
    });
    const kin: JourneyHit = {
      journeyId: 'jc',
      partyId: 0,
      own: true,
      villageId: 'v2',
      personId: 4,
      atWar: false,
    };
    expect(attackTarget(kin, ['j1'], true)).toEqual({ journeyId: 'jc', partyId: 0, personId: 4 });
  });

  it('vesničan v boji nájezdu – Útok na jeho ves s ním; vlastní vesničan cíl není', () => {
    const villager: JourneyHit = {
      ...ENEMY,
      journeyId: 'j1',
      partyId: -1,
      personId: 7,
      raidVillageId: 'v-b',
    };
    expect(attackTarget(villager, ['j1'], false)).toEqual({ villageId: 'v-b', personId: 7 });
    expect(attackTarget({ ...villager, atWar: false }, ['j1'], false)).toBeNull();
    expect(attackTarget({ ...villager, own: true, atWar: false }, ['j1'], true)).toBeNull();
  });

  it('vlastní výprava vybraných a prázdno nejsou cíl', () => {
    expect(attackTarget({ ...ENEMY, journeyId: 'j1' }, ['j1'], true)).toBeNull();
    expect(attackTarget(null, ['j1'], true)).toBeNull();
  });
});

describe('Útok na karavanu kupců (plán 2026-12-06-groups – Úloha B14)', () => {
  it('karavana pod kurzorem jen tlačítkem Útok (není rod) – pravé tlačítko zůstává Jdi sem', () => {
    expect(caravanAttackTarget('caravan:501:3', true)).toEqual({ caravanKey: 'caravan:501:3' });
    expect(caravanAttackTarget('caravan:501:3', false)).toBeNull();
    expect(caravanAttackTarget(null, true)).toBeNull();
  });

  it('kupec v boji přepadení: Útok na jeho karavanu, pravé tlačítko nic', () => {
    const merchant: JourneyHit = {
      journeyId: 'j1',
      partyId: -1,
      own: false,
      personId: 2,
      atWar: true,
      caravanKey: 'caravan:501:3',
    };
    expect(attackTarget(merchant, ['j1'], true)).toEqual({ caravanKey: 'caravan:501:3' });
    expect(attackTarget(merchant, ['j1'], false)).toBeNull();
  });
});

describe('villageAttackTarget (plán 2026-12-06-groups – Úloha B4b)', () => {
  const WAR = { villageId: 'knezice', atWar: true };
  const PEACE = { villageId: 'knezice', atWar: false };

  it('stavba, člověk nebo dobytek vsi za války – Útok na ves i pravým tlačítkem', () => {
    expect(villageAttackTarget({ kind: 'dwelling', id: 3 }, WAR, false)).toEqual({
      villageId: 'knezice',
    });
    expect(villageAttackTarget({ kind: 'person', id: 4 }, WAR, false)).toEqual({
      villageId: 'knezice',
    });
    expect(villageAttackTarget({ kind: 'kiln', id: 1 }, WAR, false)).toEqual({
      villageId: 'knezice',
    });
    // dvojklik na celé opevnění zůstává Útokem na ves; úsek, brána a ohrada jsou vlastní cíle
    expect(villageAttackTarget({ kind: 'fortification', id: 1 }, WAR, false)).toEqual({
      villageId: 'knezice',
    });
    expect(villageAttackTarget({ kind: 'pen', id: 1 }, WAR, false)).toBeNull();
    expect(
      villageAttackTarget({ kind: 'fortification-section', id: 1, segment: 0 }, WAR, false),
    ).toBeNull();
  });

  it('bez války jen tlačítkem Útok (force); zvěř, cizí jezdec, prázdno a mapa bez vsi nic', () => {
    expect(villageAttackTarget({ kind: 'dwelling', id: 3 }, PEACE, false)).toBeNull();
    expect(villageAttackTarget({ kind: 'dwelling', id: 3 }, PEACE, true)).toEqual({
      villageId: 'knezice',
    });
    expect(villageAttackTarget({ kind: 'wildlife', species: 'deer' }, WAR, true)).toBeNull();
    expect(villageAttackTarget({ kind: 'person', id: 4, villageId: 'x' }, WAR, true)).toBeNull();
    expect(villageAttackTarget(null, WAR, true)).toBeNull();
    expect(villageAttackTarget({ kind: 'dwelling', id: 3 }, null, true)).toBeNull();
  });
});

describe('bridgeAttackTarget (bridges.md – Zničení ve válce)', () => {
  const VILLAGE = { villageId: 'knezice' };

  it('most vsi scény jen tlačítkem Útok – pravé tlačítko přes most chodí', () => {
    expect(bridgeAttackTarget({ kind: 'bridge', id: 7 }, VILLAGE, true)).toEqual({
      villageId: 'knezice',
      bridgeId: 7,
    });
    expect(bridgeAttackTarget({ kind: 'bridge', id: 7 }, VILLAGE, false)).toBeNull();
  });

  it('jiná stavba, prázdno a mapa bez cizí vsi nic', () => {
    expect(bridgeAttackTarget({ kind: 'dwelling', id: 3 }, VILLAGE, true)).toBeNull();
    expect(bridgeAttackTarget(null, VILLAGE, true)).toBeNull();
    expect(bridgeAttackTarget({ kind: 'bridge', id: 7 }, null, true)).toBeNull();
  });
});

describe('buildingAttackTarget (groups.md – 31–35, řádek 58)', () => {
  const VILLAGE = { villageId: 'knezice', atWar: true };
  const HOUSE = { villageId: 'knezice', dwellingId: 3 };

  it('obydlí je Útok na dům – tlačítkem Útok i v míru, pravým tlačítkem za války', () => {
    const peace = { ...VILLAGE, atWar: false };
    expect(buildingAttackTarget({ kind: 'dwelling', id: 3 }, peace, true)).toEqual(HOUSE);
    expect(buildingAttackTarget({ kind: 'dwelling', id: 3 }, VILLAGE, true)).toEqual(HOUSE);
    expect(buildingAttackTarget({ kind: 'dwelling', id: 3 }, VILLAGE, false)).toEqual(HOUSE);
    expect(buildingAttackTarget({ kind: 'dwelling', id: 3 }, peace, false)).toBeNull();
    expect(buildingAttackTarget({ kind: 'bridge', id: 7 }, VILLAGE, true)).toBeNull();
    expect(buildingAttackTarget({ kind: 'dwelling', id: 3 }, null, true)).toBeNull();
  });
});

describe('structureAttackTarget (plán 2026-12-10-wooden-fire – Úloha 7)', () => {
  const WAR = { villageId: 'knezice', atWar: true };
  const PEACE = { villageId: 'knezice', atWar: false };
  const SECTION = { kind: 'fortification-section', id: 4, segment: 3 } as const;

  it('úsek, brána a ohrada: tlačítkem Útok i v míru, pravým tlačítkem za války', () => {
    const section = {
      villageId: 'knezice',
      structure: { structure: 'section', fortificationId: 4, segment: 3 },
    };
    expect(structureAttackTarget(SECTION, PEACE, true)).toEqual(section);
    expect(structureAttackTarget(SECTION, WAR, false)).toEqual(section);
    expect(structureAttackTarget(SECTION, PEACE, false)).toBeNull();
    expect(
      structureAttackTarget({ kind: 'fortification-gate', id: 4, segment: 0 }, WAR, false),
    ).toEqual({
      villageId: 'knezice',
      structure: { structure: 'gate', fortificationId: 4, segment: 0 },
    });
    expect(structureAttackTarget({ kind: 'pen', id: 2 }, WAR, false)).toEqual({
      villageId: 'knezice',
      structure: { structure: 'pen', id: 2 },
    });
    expect(structureAttackTarget(SECTION, null, true)).toBeNull();
  });

  it('modla a svatyně (druh z výběru) jsou cíl stavby; bez druhu nic', () => {
    expect(structureAttackTarget({ kind: 'sacred', id: 6, type: 'idol' }, WAR, false)).toEqual({
      villageId: 'knezice',
      structure: { structure: 'idol', id: 6 },
    });
    expect(structureAttackTarget({ kind: 'sacred', id: 7, type: 'shrine' }, PEACE, true)).toEqual({
      villageId: 'knezice',
      structure: { structure: 'shrine', id: 7 },
    });
    expect(structureAttackTarget({ kind: 'sacred', id: 7 }, WAR, true)).toBeNull();
  });

  it('celé opevnění, humno, obydlí a člověk nejsou cílem stavby', () => {
    for (const hit of [
      { kind: 'fortification', id: 4 },
      { kind: 'threshing-floor', id: 1 },
      { kind: 'dwelling', id: 3 },
      { kind: 'person', id: 9 },
    ] as const) {
      expect(structureAttackTarget(hit, WAR, true)).toBeNull();
    }
    expect(structureAttackTarget(null, WAR, true)).toBeNull();
  });
});

describe('Útok na kostel (plán 2026-12-10-church-attack – Úloha 11, Otázka 2)', () => {
  const WAR = { villageId: 'knezice', atWar: true };
  const PEACE = { villageId: 'knezice', atWar: false };
  const ROOF = { id: 2 } as const;
  const WALL = { id: 2 } as const;

  it('Útok na kostel nenese kudy – probíjí se dveřmi (zapálit umí až Ctrl, Úloha 10)', () => {
    const church = { kind: 'church', id: 2 } as const;
    expect(churchAttackTarget(church, ROOF, WAR, false)).toEqual({
      villageId: 'knezice',
      churchId: 2,
    });
    expect(churchAttackTarget(null, WALL, WAR, true)).toEqual({
      villageId: 'knezice',
      churchId: 2,
    });
    // pod paprskem je i zem (pole, hřbitov) – kostel nad ní vyhraje
    expect(churchAttackTarget({ kind: 'cemetery', id: 1 }, ROOF, WAR, false)).toEqual({
      villageId: 'knezice',
      churchId: 2,
    });
  });

  it('pravým tlačítkem jen za války, tlačítkem Útok i v míru (nájezd začne válku)', () => {
    expect(churchAttackTarget(null, ROOF, PEACE, false)).toBeNull();
    expect(churchAttackTarget(null, ROOF, PEACE, true)).toEqual({
      villageId: 'knezice',
      churchId: 2,
    });
  });

  it('bez kostela pod kurzorem, mimo cizí ves a s člověkem či domem před kostelem nic', () => {
    expect(churchAttackTarget({ kind: 'church', id: 2 }, null, WAR, true)).toBeNull();
    expect(churchAttackTarget(null, ROOF, null, true)).toBeNull();
    expect(churchAttackTarget({ kind: 'person', id: 4 }, ROOF, WAR, true)).toBeNull();
    expect(churchAttackTarget({ kind: 'dwelling', id: 3 }, ROOF, WAR, true)).toBeNull();
  });

  it('Ctrl na dům a kostel pošle burn, bez Ctrl bez burn a bez way', () => {
    const v = { villageId: 'v', atWar: true };
    expect(buildingAttackTarget({ kind: 'dwelling', id: 5 }, v, true, true)).toEqual({
      villageId: 'v',
      dwellingId: 5,
      burn: true,
    });
    expect(buildingAttackTarget({ kind: 'dwelling', id: 5 }, v, true, false)).toEqual({
      villageId: 'v',
      dwellingId: 5,
    });
    expect(churchAttackTarget(null, { id: 1 }, v, true, false)).toEqual({
      villageId: 'v',
      churchId: 1,
    });
    expect(churchAttackTarget(null, { id: 1 }, v, true, true)).toEqual({
      villageId: 'v',
      churchId: 1,
      burn: true,
    });
  });

  it('staveniště kostela zůstává Útokem na ves', () => {
    expect(villageAttackTarget({ kind: 'church', id: 9 }, WAR, false)).toEqual({
      villageId: 'knezice',
    });
  });
});

describe('Vejít do kostela a Vyjít (groups.md, řádek 55; plán 2026-12-10-church-attack – Úloha 11)', () => {
  const own = {
    villageId: 'v1',
    churches: [
      { id: 2, built: true },
      { id: 3, built: true, roofBurned: true as const },
      { id: 4, built: false },
    ],
  };
  const enter = (churchId: number) => ({
    kind: 'enter',
    command: { kind: 'enter', target: { kind: 'church', villageId: 'v1', churchId } },
  });

  it('pravé tlačítko na vlastní kostel se střechou – Vejít (střecha i zeď)', () => {
    expect(churchClick(null, { id: 2 }, own)).toEqual(enter(2));
    expect(churchClick({ kind: 'church', id: 2 }, { id: 2 }, own)).toEqual(enter(2));
  });

  it('vyhořelý kostel – „Kostel nestojí.“; staveniště (pod kurzorem jen výběr) – rozkaz jako dosud', () => {
    const gone = { kind: 'refuse', text: 'Kostel nestojí.' };
    expect(churchClick(null, { id: 3 }, own)).toEqual(gone);
    expect(churchClick({ kind: 'church', id: 4 }, null, own)).toBeNull();
  });

  it('cizí kostel (cizí mapa), jiný cíl a člověk před kostelem – null (rozkaz jako dosud)', () => {
    expect(churchClick({ kind: 'church', id: 2 }, { id: 2 }, null)).toBeNull();
    expect(churchClick({ kind: 'field', id: 2 }, null, own)).toBeNull();
    expect(churchClick(null, null, own)).toBeNull();
    expect(churchClick({ kind: 'person', id: 7 }, { id: 2 }, own)).toBeNull();
  });

  it('Vyjít – lidé hloučků v kostele po výpravách (ves výpravy a čísla); jiný kostel a venku ne', () => {
    const party = (
      groups: { id: number; church?: { villageId: string; churchId: number } }[],
      people: [number, number][],
    ) => ({
      groups,
      people: people.map(([personId, group]) => ({ personId, group })),
    });
    const views = [
      {
        villageId: 'v1',
        parties: [
          party(
            [{ id: 0, church: { villageId: 'v1', churchId: 2 } }, { id: 1 }],
            [
              [5, 0],
              [6, 1],
              [7, 0],
            ],
          ),
          party([{ id: 2, church: { villageId: 'v1', churchId: 8 } }], [[9, 2]]),
        ],
      },
      {
        villageId: 'v2',
        parties: [party([{ id: 0, church: { villageId: 'v1', churchId: 2 } }], [[5, 0]])],
      },
    ];
    expect(churchExits(views, 'v1', 2)).toEqual([
      { villageId: 'v1', people: [5, 7] },
      { villageId: 'v2', people: [5] },
    ]);
    expect(churchExits(views, 'v1', 99)).toEqual([]);
  });
});

describe('attackTarget – vlastní zajatec (plán 2026-12-08-captives-forest-herds – Úloha 6)', () => {
  const captive: JourneyHit = {
    journeyId: 'j1',
    partyId: 3,
    own: true,
    villageId: 'vk',
    personId: 5,
    atWar: false,
    captive: true,
  };
  it('tlačítkem Útok – zabít (ves a číslo); pravé tlačítko ani cizí zajatec cílem nejsou', () => {
    expect(attackTarget(captive, ['j1'], true)).toEqual({
      captive: { villageId: 'vk', personId: 5 },
    });
    expect(attackTarget(captive, ['j1'], false)).toBeNull();
    expect(attackTarget({ ...captive, own: false, personId: null }, ['j1'], true)).toBeNull();
  });
});

describe('Vejít a Vyjít (groups.md, řádky 41–45 – garrison v 0 A.D.)', () => {
  const house = {
    villageId: 'v1',
    dwellings: [
      { id: 4, built: true },
      { id: 7, built: false },
    ],
  };

  it('pravé tlačítko na vlastní stojící dům – Vejít; cizí a nestojící – důvod; jinde null', () => {
    expect(houseClick({ kind: 'dwelling', id: 4 }, house)).toEqual({
      kind: 'enter',
      command: { kind: 'enter', target: { villageId: 'v1', dwellingId: 4 } },
    });
    expect(houseClick({ kind: 'dwelling', id: 7 }, house)).toEqual({
      kind: 'refuse',
      text: 'Dům nestojí.',
    });
    expect(houseClick({ kind: 'dwelling', id: 4 }, null)).toEqual({
      kind: 'refuse',
      text: 'Cizí dům.',
    });
    expect(houseClick({ kind: 'field', id: 4 }, house)).toBeNull();
    expect(houseClick(null, house)).toBeNull();
  });

  it('pravé tlačítko na cizí budovu k dispozici – Vejít; jinak null (za války Útok)', () => {
    const atHand = [
      {
        villageId: 'v',
        buildings: [
          { kind: 'dwelling' as const, dwellingId: 5 },
          { kind: 'church' as const, churchId: 1 },
        ],
      },
    ];
    expect(houseClick({ kind: 'dwelling', id: 5 }, null, atHand)).toEqual({
      kind: 'enter',
      command: { kind: 'enter', target: { villageId: 'v', dwellingId: 5 } },
    });
    expect(houseClick({ kind: 'dwelling', id: 6 }, null, atHand)).toBeNull();
    expect(churchClick(null, { id: 1 }, null, atHand)).toEqual({
      kind: 'enter',
      command: { kind: 'enter', target: { kind: 'church', villageId: 'v', churchId: 1 } },
    });
    expect(churchClick(null, { id: 2 }, null, atHand)).toBeNull();
    expect(churchClick({ kind: 'person', id: 7 }, { id: 1 }, null, atHand)).toBeNull();
  });

  it('Vyjít – lidé hloučků v domě po výpravách (ves výpravy a čísla)', () => {
    const views = [
      {
        villageId: 'v1',
        parties: [
          {
            groups: [{ id: 0, house: { villageId: 'w', dwellingId: 4 } }, { id: 1 }],
            people: [
              { personId: 8, group: 0 },
              { personId: 9, group: 1 },
            ],
          },
        ],
      },
    ];
    expect(houseExits(views, 'w', 4)).toEqual([{ villageId: 'v1', captives: [], people: [8] }]);
    expect(houseExits(views, 'w', 5)).toEqual([]);
  });

  it('Vyjít – zajatci domu po výpravách (ves výpravy, ves a číslo); jiný dům a venku ne', () => {
    const captive = (personId: number, inside?: { villageId: string; dwellingId: number }) => ({
      villageId: 'vk',
      personId,
      group: 0,
      female: false,
      child: false,
      wounded: false,
      homeVillageId: 'vk',
      sinceDay: 1,
      ...(inside ? { inside } : {}),
    });
    const views = [
      {
        villageId: 'v1',
        parties: [
          { captives: [captive(1, { villageId: 'v1', dwellingId: 4 }), captive(2)] },
          { captives: [captive(3, { villageId: 'v1', dwellingId: 5 })] },
          {},
        ],
      },
      {
        villageId: 'v2',
        parties: [{ captives: [captive(5, { villageId: 'v1', dwellingId: 4 })] }],
      },
    ];
    expect(houseExits(views, 'v1', 4)).toEqual([
      { villageId: 'v1', captives: [{ villageId: 'vk', personId: 1 }] },
      { villageId: 'v2', captives: [{ villageId: 'vk', personId: 5 }] },
    ]);
    expect(houseExits(views, 'v1', 9)).toEqual([]);
  });
});

describe('Vejít do hustého lesa (groups.md, řádky 44–46; Úloha 11 plánu 2026-12-08-captives-forest-herds)', () => {
  /** Mapa 200 × 200 m, buňka 2,5 m; sloupce 30–40 (x −25 až 0 m) jsou hustý les. */
  function woods(): MarchGrid {
    const width = 80;
    const pace = new Float32Array(width * width).fill(1);
    const flags = new Uint16Array(width * width);
    for (let j = 0; j < width; j++) {
      for (let i = 30; i <= 40; i++) {
        pace[j * width + i] = 0;
        flags[j * width + i] = MARCH_FOREST;
      }
    }
    return { width, height: width, originX: -100, originZ: -100, cellM: 2.5, pace, flags };
  }
  const grid = woods();
  const enter = (
    point: { x: number; z: number } | null,
    people = true,
    g: MarchGrid | null = grid,
  ) => forestEnter({ people, point, mapSizeM: 200, cell, grid: g });

  it('pravé tlačítko vybraných lidí nad hustým lesem – Vejít s mapou a místem kliknutí', () => {
    expect(enter({ x: -12, z: 3 })).toEqual({
      kind: 'enter',
      target: { kind: 'forest', cell: { x: 3, y: -2 }, pos: { x: -12, z: 3 } },
    });
  });

  it('bez lidí, mimo les, mimo terén, v okrajovém pásu a bez mřížky – null (rozkaz jako dosud)', () => {
    expect(enter({ x: -12, z: 3 }, false)).toBeNull();
    expect(enter({ x: 40, z: 3 })).toBeNull();
    expect(enter(null)).toBeNull();
    expect(enter({ x: -12, z: 95 })).toBeNull();
    expect(enter({ x: -12, z: 3 }, true, null)).toBeNull();
  });
});
