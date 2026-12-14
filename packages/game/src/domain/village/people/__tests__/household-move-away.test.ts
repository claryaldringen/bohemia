import { describe, expect, it } from 'vitest';
import { applyInboxDay, type VillageEvent, type VillageEventBody } from '../../core/inbox';
import { advanceVillage } from '../../core/simulate';
import type { Dwelling, Horse, Pen, Person, VillageState } from '../../types';
import { dwelling, kin, village } from '../../__tests__/kin-fixtures';
import { applyMoveOut, settleHousehold, type MovingHousehold } from '../household-move';
import { DRAFT_OXEN } from '../../rules';

// Stěhování rodiny do jiné vsi rodu (village-conquest.md – Odzbrojit a nastěhovat se; Rozhodnutí
// plánu 4–6): nastěhovaný a jeho domácnost doma odejdou s poměrným dílem zásob a zvířat.

const zemnice = (id: number): Dwelling => dwelling(id, 'zemnice');

type PersonExtra = Partial<Pick<Person, 'name' | 'away' | 'spouseId' | 'line' | 'quiver'>>;

function man(id: number, home: number, extra: PersonExtra = {}): Person {
  return { ...kin({ id, age: 30, sex: 'male', home }), ...extra };
}
function woman(id: number, home: number, extra: PersonExtra = {}): Person {
  return { ...kin({ id, age: 28, sex: 'female', home }), ...extra };
}
function child(id: number, home: number): Person {
  return kin({ id, age: 4, sex: 'male', home });
}
const herds = (
  sheep: number,
): { herds: Record<string, number>; young: Record<string, number> } => ({
  herds: { sheep, goat: 0, pig: 0, cow: 0 },
  young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
});
function villageWith(
  dwellings: Dwelling[],
  people: Person[],
  extra: Partial<VillageState> = {},
): VillageState {
  return village(people, dwellings, extra);
}
function eventOf(day: number, body: VillageEventBody, id = `e${day}`): VillageEvent {
  return { id, villageId: 'v', day, seq: 1, body };
}

const moveOut = {
  kind: 'move-out',
  journeyId: 'j1',
  personId: 10,
  toVillageId: 'brod',
  toName: 'Brod',
  dwellingId: 4,
  arrivesDay: 105,
} as const;

/** Tělo příchodu rodiny `ids` z Lhoty; `grainKg` jídla, `sheep` ovcí. */
function arrivesBody(opts: {
  ids: number[];
  grainKg?: number;
  sheep?: number;
  back?: true;
}): Extract<VillageEventBody, { kind: 'household-arrives' }> {
  const household: MovingHousehold = {
    moverId: opts.ids[0]!,
    people: opts.ids.map((id) => ({ ...man(id, 3), spouseId: undefined, line: undefined })),
    food: { grainKg: opts.grainKg ?? 0, meatKg: 0, cheeseKg: 0, legumesKg: 0, applesKg: 0 },
    ...(opts.sheep === undefined ? {} : { herds: { sheep: opts.sheep, goat: 0, pig: 0, cow: 0 } }),
  };
  for (const p of household.people) {
    delete p.spouseId;
    delete p.line;
  }
  return {
    kind: 'household-arrives',
    key: 'move:j1:10',
    household,
    dwellingId: 4,
    fromVillageId: 'lhota',
    fromName: 'Lhota',
    ...(opts.back ? { back: true as const } : {}),
  };
}

describe('applyMoveOut', () => {
  it('domácnost odejde i s poměrným dílem zásob a zvířat a ves pošle household-arrives na den příjezdu', () => {
    const a = villageWith(
      [zemnice(3), zemnice(7)],
      [
        man(10, 3, { name: 'Bořivoj', away: { kind: 'journey', refId: 'j1' } }),
        woman(11, 3),
        child(12, 3),
        man(20, 7),
      ],
      { storesKg: 1000, meatKg: 80, livestock: herds(8) },
    );
    const chronicle = applyMoveOut(a, 100, moveOut);
    expect(a.people.map((p) => p.id)).toEqual([20]);
    expect(a.outbox).toHaveLength(1);
    expect(a.outbox![0]).toMatchObject({
      villageId: 'brod',
      day: 105,
      ref: 'move:j1:10',
      body: { kind: 'household-arrives', dwellingId: 4, household: { moverId: 10 } },
    });
    const body = a.outbox![0]!.body;
    if (body.kind !== 'household-arrives') throw new Error('Pošta household-arrives chybí.');
    expect(body.household.people.map((p) => p.id)).toEqual([10, 11, 12]);
    // tři ze čtyř lidí – tři čtvrtiny všeho (žádný strop 25 kg na člověka)
    expect(body.household.food.grainKg).toBeCloseTo(750, 6);
    expect(body.household.food.meatKg).toBeCloseTo(60, 6);
    expect(a.storesKg).toBeCloseTo(250, 6);
    expect(a.meatKg).toBeCloseTo(20, 6);
    expect(body.household.herds!.sheep).toBeCloseTo(6, 6);
    expect(a.livestock!.herds.sheep).toBeCloseTo(2, 6);
    expect(chronicle).toEqual([
      {
        day: 100,
        kind: 'moved-in',
        people: 3,
        name: 'Bořivoj',
        toVillage: 'Brod',
        otherVillage: 'left',
      },
    ]);
  });

  it('člen domácnosti pryč s jinou výpravou zůstane ve vsi; nastěhovaný pryč není', () => {
    const a = villageWith(
      [zemnice(3)],
      [
        man(10, 3, { away: { kind: 'journey', refId: 'j1' } }),
        man(13, 3, { away: { kind: 'labor', refId: 'r1' } }),
        woman(11, 3),
      ],
    );
    applyMoveOut(a, 100, moveOut);
    expect(a.people.map((p) => p.id)).toEqual([13]);
    const body = a.outbox![0]!.body;
    if (body.kind !== 'household-arrives') throw new Error('Pošta household-arrives chybí.');
    expect(body.household.people.map((p) => p.id)).toEqual([10, 11]);
    expect(body.household.people.some((p) => p.away !== undefined)).toBe(false);
  });

  it('kůň jezdce zůstane v ohradě vsi a přestane mít jezdce', () => {
    const horse: Horse = {
      id: 77,
      sex: 'male',
      bornDay: 0,
      riderId: 10,
    } as Horse;
    const a = villageWith(
      [zemnice(3), zemnice(7)],
      [man(10, 3, { away: { kind: 'journey', refId: 'j1', horseId: 77 } }), man(20, 7)],
      {
        pens: [
          {
            id: 1,
            species: 'horse',
            horses: [horse],
            cell: { x: 0, z: 0 },
            x: 0,
            z: 0,
            builtDay: 0,
          },
        ] as unknown as Pen[],
      },
    );
    applyMoveOut(a, 100, moveOut);
    const kept = a.pens![0]!.horses![0]!;
    expect(kept.id).toBe(77);
    expect(kept.riderId).toBeUndefined();
  });

  it('toulec nastěhovaného s lukem přejde na hodnotu z výpravy (quivers) a spolu s lukem do zásob nové vsi', () => {
    const a = villageWith(
      [zemnice(3), zemnice(7)],
      [man(10, 3, { away: { kind: 'journey', refId: 'j1' }, quiver: 5 }), man(20, 7)],
    );
    a.people[0]!.hasBow = true;
    applyInboxDay(a, 100, [eventOf(100, { ...moveOut, quivers: { '10': 9 } })]);
    const body = a.outbox![0]!.body;
    if (body.kind !== 'household-arrives') throw new Error('Pošta household-arrives chybí.');
    expect(body.household.arms).toEqual({ bows: 1, arrows: 9 });
    expect(body.household.people[0]!.quiver).toBeUndefined();
  });

  it('člověk není – nic', () => {
    const a = villageWith([zemnice(3)], [man(20, 3)]);
    expect(applyMoveOut(a, 100, moveOut)).toEqual([]);
    expect(a.outbox).toBeUndefined();
    expect(a.people).toHaveLength(1);
  });
});

describe('settleHousehold', () => {
  it('nová id, obydlí 4, jídlo a zvířata do zásob, kronika s fromVillage', () => {
    const b = villageWith([zemnice(4)], [man(1, 4)], {
      storesKg: 0,
      nextId: 50,
      livestock: herds(2),
    });
    const chronicle = settleHousehold(
      b,
      105,
      arrivesBody({ ids: [10, 11, 12], grainKg: 75, sheep: 6 }),
    );
    expect(b.people.filter((p) => p.dwellingId === 4).map((p) => p.id)).toEqual([1, 50, 51, 52]);
    expect(b.storesKg).toBe(75);
    expect(b.livestock!.herds.sheep).toBeCloseTo(8, 6);
    expect(chronicle[0]).toMatchObject({ kind: 'moved-in', people: 3, fromVillage: 'Lhota' });
  });

  it('obydlí 4 mezitím nestojí – rodina do newcomerHome', () => {
    const b = villageWith([zemnice(8)], [man(1, 8)]);
    settleHousehold(b, 105, arrivesBody({ ids: [10, 11] }));
    expect(b.people.filter((p) => p.id >= 1000).map((p) => p.dwellingId)).toEqual([8, 8]);
  });

  it('back – vrácená rodina jde rovnou do newcomerHome, ne do obydlí 4', () => {
    const b = villageWith([zemnice(4), zemnice(8)], [man(1, 4)]);
    settleHousehold(b, 105, arrivesBody({ ids: [10, 11], back: true }));
    expect(b.people.filter((p) => p.id >= 1000).map((p) => p.dwellingId)).toEqual([8, 8]);
  });

  it('žádné obydlí nestojí – rodina nemá kam, nic se nezapíše a nic nespadne', () => {
    const b = villageWith([{ ...zemnice(4), disusedDay: 90 }], []);
    expect(() => settleHousehold(b, 105, arrivesBody({ ids: [10] }))).not.toThrow();
  });
});

describe('stěhování – zvířata', () => {
  it('mláďata dorazí jako mláďata', () => {
    const a = villageWith(
      [zemnice(3), zemnice(7)],
      [man(10, 3), woman(11, 3), man(20, 7), man(21, 7)],
      {
        livestock: {
          herds: { sheep: 8, goat: 4, pig: 0, cow: 0 },
          young: { sheep: 4, goat: 2, pig: 0, cow: 0 },
        },
      },
    );
    const b = villageWith([zemnice(4)], [man(1, 4)], {
      livestock: {
        herds: { sheep: 1, goat: 0, pig: 0, cow: 0 },
        young: { sheep: 0, goat: 0, pig: 0, cow: 0 },
      },
    });
    applyMoveOut(a, 100, moveOut);
    // dva ze čtyř lidí – polovina
    expect(a.livestock!.herds.sheep).toBeCloseTo(4, 6);
    expect(a.livestock!.young.sheep).toBeCloseTo(2, 6);
    expect(a.livestock!.young.goat).toBeCloseTo(1, 6);
    const mail = a.outbox![0]!.body;
    if (mail.kind !== 'household-arrives') throw new Error('Pošta household-arrives chybí.');
    settleHousehold(b, 105, structuredClone(mail));
    expect(b.livestock!.herds.sheep).toBeCloseTo(5, 6);
    expect(b.livestock!.herds.goat).toBeCloseTo(2, 6);
    expect(b.livestock!.young.sheep).toBeCloseTo(2, 6);
    expect(b.livestock!.young.goat).toBeCloseTo(1, 6);
  });
});

describe('součet lidí a schránka', () => {
  it('součet lidí se nemění – A před = A po + příchozí v B', () => {
    const a = villageWith([zemnice(3), zemnice(7)], [man(10, 3), woman(11, 3), man(20, 7)]);
    const b = villageWith([zemnice(4)], [man(1, 4)]);
    const before = a.people.length + b.people.length;
    applyMoveOut(a, 100, moveOut);
    const mail = a.outbox![0]!.body;
    if (mail.kind !== 'household-arrives') throw new Error('Pošta household-arrives chybí.');
    settleHousehold(b, 105, structuredClone(mail));
    expect(a.people.length + b.people.length).toBe(before);
  });

  it('vcelku = po kouscích – A s move-out i B s household-arrives po 1 a 7 dnech', () => {
    const a0 = villageWith([zemnice(3), zemnice(7)], [man(10, 3), woman(11, 3), man(20, 7)], {
      storesKg: 500,
    });
    const b0 = villageWith([zemnice(4)], [man(1, 4)], { nextId: 50 });
    const outA = [eventOf(a0.lastDay + 2, moveOut, 'out')];
    const inB = [eventOf(b0.lastDay + 4, arrivesBody({ ids: [10, 11], grainKg: 40 }), 'in')];
    for (const [start, inbox] of [
      [a0, outA],
      [b0, inB],
    ] as const) {
      const whole = advanceVillage(start, start.lastDay + 7, null, null, inbox);
      let daily = start;
      for (let i = 1; i <= 7; i++)
        daily = advanceVillage(daily, start.lastDay + i, null, null, inbox);
      expect(daily).toEqual(whole);
    }
    const doneA = advanceVillage(a0, a0.lastDay + 7, null, null, outA);
    expect(doneA.people.map((p) => p.id)).toEqual([20]);
    expect(doneA.outbox).toHaveLength(1);
    const doneB = advanceVillage(b0, b0.lastDay + 7, null, null, inB);
    expect(doneB.people.filter((p) => p.dwellingId === 4)).toHaveLength(3);
  });
});

describe('závěrečná recenze – muži rodu, kořist, vůz', () => {
  const lineBody = (): Extract<VillageEventBody, { kind: 'household-arrives' }> => {
    const body = arrivesBody({ ids: [10, 11] });
    body.household.people[0]!.line = true;
    body.household.people[0]!.fatherId = 1;
    return body;
  };

  it('muž rodu zůstane mužem rodu a zapíše se do lineMoves (C1)', () => {
    const b = villageWith([zemnice(4)], [man(1, 4)]);
    settleHousehold(b, 105, lineBody());
    const arrived = b.people.filter((p) => p.id !== 1);
    const lineMan = arrived.find((p) => p.line === true);
    expect(lineMan).toBeDefined();
    expect(b.lineMoves).toEqual([
      { fromVillageId: 'lhota', fromPersonId: 10, personId: lineMan!.id, day: 105, fatherId: 1 },
    ]);
  });

  it('kořist z výpravy jde s rodinou – move-out → household-arrives → zásoby cílové vsi (C2)', () => {
    const a = villageWith([zemnice(3)], [man(10, 3, { away: { kind: 'journey', refId: 'j1' } })]);
    const loot = {
      grainKg: 50,
      legumesKg: 0,
      meatKg: 10,
      cheeseKg: 0,
      livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
    };
    applyMoveOut(a, 100, { ...moveOut, loot });
    const mail = a.outbox!.find((o) => o.body.kind === 'household-arrives')!;
    expect(mail.body.kind === 'household-arrives' && mail.body.household.loot).toEqual(loot);
    const b = villageWith([zemnice(4)], [man(1, 4)], { storesKg: 0 });
    if (mail.body.kind !== 'household-arrives') throw new Error('pošta');
    settleHousehold(b, 105, { ...mail.body, fromVillageId: 'lhota' });
    expect(b.storesKg).toBeCloseTo(50);
    expect(b.meatKg).toBeCloseTo(10);
  });

  it('volný vůz s voly odejde s rodinou jako při stěhování části lidí (I3)', () => {
    const pen = {
      id: 1,
      species: 'team',
      cell: { x: 0, z: 0 },
      x: 0,
      z: 0,
      builtDay: 0,
      oxen: [{ trainedDay: 10 }, { trainedDay: 20 }],
    } as unknown as Pen;
    const a = villageWith(
      [zemnice(3), zemnice(7)],
      [man(10, 3, { away: { kind: 'journey', refId: 'j1' } }), woman(11, 3), man(20, 7)],
      { pens: [pen], carts: [{ id: 1, kind: 'two-wheel', builtDay: 40 }] },
    );
    applyMoveOut(a, 100, moveOut);
    expect(a.carts ?? []).toEqual([]);
    const draft = DRAFT_OXEN['two-wheel'];
    expect(a.pens![0]!.oxen ?? []).toHaveLength(2 - draft);
    const mail = a.outbox!.find((o) => o.body.kind === 'household-arrives')!;
    if (mail.body.kind !== 'household-arrives') throw new Error('pošta');
    // voli s nejdelší zbývající službou (nejpozději vycvičení) – jako `takeShare`
    expect(mail.body.household.cart).toEqual({
      kind: 'two-wheel',
      builtDay: 40,
      oxen: [{ trainedDay: 20 }, { trainedDay: 10 }].slice(0, draft),
    });
    const b = villageWith([zemnice(4)], [man(1, 4)]);
    settleHousehold(b, 105, { ...mail.body, fromVillageId: 'lhota' });
    expect(b.carts).toEqual([expect.objectContaining({ kind: 'two-wheel', builtDay: 40 })]);
    expect(b.looseOxen).toHaveLength(draft);
  });

  it('ves mezitím převzal jiný držitel – muži rodu přijdou jako obyčejní lidé, bez lineMoves (I-1)', () => {
    const b = villageWith([zemnice(4)], [man(1, 4)], { holderEpoch: 1 });
    settleHousehold(b, 105, lineBody());
    expect(b.people.some((p) => p.line === true)).toBe(false);
    expect(b.lineMoves ?? []).toEqual([]);
  });

  it('move-out nese epochu cílové vsi, applyMoveOut ji i epochu vlastní vsi dá do pošty (I-1)', () => {
    const a = villageWith([zemnice(3)], [man(10, 3, { away: { kind: 'journey', refId: 'j1' } })], {
      holderEpoch: 2,
    });
    applyMoveOut(a, 100, { ...moveOut, holderEpoch: 5 });
    const mail = a.outbox!.find((o) => o.body.kind === 'household-arrives')!;
    expect(mail.body).toMatchObject({ holderEpoch: 5, fromHolderEpoch: 2 });
  });

  it('vrácená rodina (back) – epocha vlastní vsi rozhodne, lineMoves míří na vlastní ves (m-1)', () => {
    const own = villageWith([zemnice(3)], [man(1, 3)], { holderEpoch: 2 });
    // pošta u vrácené rodiny dává jako odesílatele vlastní ves (`village-mail.ts`)
    const body = { ...lineBody(), back: true as const, fromVillageId: 'lhota', fromHolderEpoch: 2 };
    settleHousehold(own, 105, body);
    expect(own.people.some((p) => p.line === true && p.id !== 1)).toBe(true);
    expect(own.lineMoves?.map((m) => m.fromVillageId)).toEqual(['lhota']);
    const moved = villageWith([zemnice(3)], [man(1, 3)], { holderEpoch: 3 });
    settleHousehold(moved, 105, body);
    expect(moved.people.some((p) => p.line === true && p.id !== 1)).toBe(false);
    expect(moved.lineMoves ?? []).toEqual([]);
  });
});
