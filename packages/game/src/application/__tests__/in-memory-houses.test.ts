import { describe, expect, it } from 'vitest';
import type { PersonRef } from '../houses';
import { InMemoryHouses } from './in-memory-houses';

const NOW = new Date('2026-12-12T12:00:00Z');
const lord = (personId: number): PersonRef => ({ villageId: 'v1', personId });
const filled = [
  { fromDay: 100, toDay: 300, name: 'Bořivoj', lord: lord(1) },
  { fromDay: 300, toDay: 450, name: null, lord: lord(4) },
  { fromDay: 450, toDay: null, name: null, lord: lord(7) },
];

describe('InMemoryHouses – historie hlav rodu', () => {
  it('fillLordHistory vloží jen jednou, i souběžně', async () => {
    const houses = new InMemoryHouses();
    const house = await houses.create({ playerId: 'p1', kind: 'player', createdAt: NOW });
    expect(await houses.lordHistory(house.id)).toEqual([]);
    const results = await Promise.all([
      houses.fillLordHistory(house.id, filled),
      houses.fillLordHistory(house.id, filled),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await houses.lordHistory(house.id)).toEqual(filled);
    expect(
      await houses.fillLordHistory(house.id, [
        { fromDay: 50, toDay: null, name: null, lord: lord(1) },
      ]),
    ).toBe(false);
    expect(await houses.lordHistory(house.id)).toEqual(filled);
  });

  it('commitSuccession uzavře otevřený řádek jménem zemřelého, jméno nepřepíše', async () => {
    const houses = new InMemoryHouses();
    const house = await houses.create({ playerId: 'p1', kind: 'player', createdAt: NOW });
    await houses.fillLordHistory(house.id, [
      { fromDay: 100, toDay: null, name: 'Bořivoj', lord: lord(1) },
    ]);
    await houses.commitSuccession(house.id, {
      deathDay: 200,
      dead: lord(0),
      lord: lord(2),
      pendingDeparture: null,
      deadName: 'Jiný',
    });
    await houses.commitSuccession(house.id, {
      deathDay: 300,
      dead: lord(0),
      lord: lord(3),
      pendingDeparture: null,
      deadName: 'Vratislav',
    });
    expect(await houses.lordHistory(house.id)).toEqual([
      { fromDay: 100, toDay: 200, name: 'Bořivoj', lord: lord(1) },
      { fromDay: 200, toDay: 300, name: 'Vratislav', lord: lord(2) },
      { fromDay: 300, toDay: null, name: null, lord: lord(3) },
    ]);
  });

  it('hlava, která nastoupí a zemře týž den, v historii zůstane (vláda 0 dní)', async () => {
    const houses = new InMemoryHouses();
    const house = await houses.create({ playerId: 'p1', kind: 'player', createdAt: NOW });
    await houses.setLord(house.id, lord(1));
    await houses.fillLordHistory(house.id, [
      { fromDay: 100, toDay: null, name: null, lord: lord(1) },
    ]);
    const death = (dead: number, next: number, deadName: string | null): Promise<boolean> =>
      houses.commitSuccession(house.id, {
        deathDay: 200,
        dead: lord(dead),
        lord: lord(next),
        pendingDeparture: null,
        deadName,
      });
    // otec a syn padnou v boji týž den – nastoupí syn, po něm vnuk
    expect(await death(1, 2, 'Otec')).toBe(true);
    expect(await death(2, 3, 'Syn')).toBe(true);
    // opakované volání pro tutéž smrt nic nezapíše
    expect(await death(2, 4, 'Syn')).toBe(false);
    expect(await death(1, 4, 'Otec')).toBe(false);
    expect((await houses.byId(house.id))?.lord).toEqual(lord(3));
    expect(await houses.lordHistory(house.id)).toEqual([
      { fromDay: 100, toDay: 200, name: 'Otec', lord: lord(1) },
      { fromDay: 200, toDay: 200, name: 'Syn', lord: lord(2) },
      { fromDay: 200, toDay: null, name: null, lord: lord(3) },
    ]);
  });

  it('souběžná nástupnictví přidají jediný řádek; starší smrt a setLord historii nemění', async () => {
    const houses = new InMemoryHouses();
    const house = await houses.create({ playerId: 'p1', kind: 'player', createdAt: NOW });
    await houses.fillLordHistory(house.id, [
      { fromDay: 100, toDay: null, name: null, lord: lord(1) },
    ]);
    const results = await Promise.all(
      [1, 2].map((personId) =>
        houses.commitSuccession(house.id, {
          deathDay: 500,
          dead: lord(0),
          lord: lord(personId),
          pendingDeparture: null,
          deadName: null,
        }),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    const history = await houses.lordHistory(house.id);
    expect(history).toEqual([
      { fromDay: 100, toDay: 500, name: null, lord: lord(1) },
      { fromDay: 500, toDay: null, name: null, lord: lord(results[0] ? 1 : 2) },
    ]);
    expect(
      await houses.commitSuccession(house.id, {
        deathDay: 400,
        dead: lord(0),
        lord: lord(3),
        pendingDeparture: null,
        deadName: 'Starší',
      }),
    ).toBe(false);
    await houses.setLord(house.id, lord(9));
    expect(await houses.end(house.id, NOW, 700)).toBe(true);
    expect(await houses.lordHistory(house.id)).toEqual(history);
  });
});
