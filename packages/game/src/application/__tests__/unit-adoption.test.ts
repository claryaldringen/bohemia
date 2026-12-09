import { describe, expect, it } from 'vitest';
import { msOfTick, newJourney, type AdoptBody, type JourneyState } from '../../domain/war';
import { LAUNCH, world as clock } from '../../domain/war/__tests__/campaign-fixtures';
import { deliverAdoptions, type UnitAdoptionDeps } from '../unit-adoption';
import { InMemoryJourneys } from './in-memory-journeys';

// Doručení předání jednotek (plán 2026-12-08-captives-forest-herds – Úloha 2; Review Focus 4):
// do běžící výpravy hráče záměrem `adopt`, bez ní nová výprava; doručení podruhé nic nezdvojí.

const BROD = { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: -300, z: 5 } };

const BODY: AdoptBody = {
  kind: 'adopt',
  adoptId: 'a1',
  cell: { x: 1, y: 0 },
  pos: { x: 0, z: 0 },
  people: [
    {
      recruit: { ref: { villageId: 'brod', personId: 11 }, lord: false, strength: 0.4, fight: 0 },
      home: BROD,
    },
  ],
  then: { kind: 'home' },
};

const ADOPTION = { playerId: 'p2', villageId: 'brod', tick: LAUNCH + 10, body: BODY };

/** Cizí stádo bez pasáka předané člověku 12 Brodu (Úloha 14). */
const HERD_BODY: AdoptBody = {
  kind: 'adopt',
  adoptId: 'herd:j1:7:110',
  cell: { x: 1, y: 0 },
  pos: { x: 40, z: 0 },
  people: [],
  animals: [
    { species: 'sheep', villageId: 'brod' },
    { species: 'cow', villageId: 'brod' },
  ],
  herder: { villageId: 'brod', personId: 12 },
};

const HERD_ADOPTION = { playerId: 'p2', villageId: 'brod', tick: LAUNCH + 10, body: HERD_BODY };

function running(id: string, tick = LAUNCH): JourneyState {
  return newJourney(
    {
      id,
      seed: 1,
      playerId: 'p2',
      houseId: 'h2',
      home: BROD,
      startMs: msOfTick(tick, clock),
      recruits: [
        { ref: { villageId: 'brod', personId: 12 }, lord: false, strength: 0.4, fight: 0 },
      ],
    },
    clock,
  );
}

function setup(): { journeys: InMemoryJourneys; deps: UnitAdoptionDeps; started: string[] } {
  const journeys = new InMemoryJourneys();
  const started: string[] = [];
  const deps: UnitAdoptionDeps = {
    journeys,
    world: clock,
    journeyStart: (playerId, villageId, adopt, tick) => {
      const id = `new-${started.length + 1}`;
      started.push(id);
      return Promise.resolve(
        newJourney(
          {
            id,
            seed: 2,
            playerId,
            houseId: 'h2',
            home: BROD,
            startMs: msOfTick(tick, clock),
            recruits: [],
            adopt,
          },
          clock,
        ),
      );
    },
  };
  return { journeys, deps, started };
}

describe('doručení předání (deliverAdoptions)', () => {
  it('hráč s výpravou ve vsi – záměr adopt v taktu max(tick, bod + 1)', async () => {
    const { journeys, deps, started } = setup();
    await journeys.create(running('j2'));
    await deliverAdoptions(deps, [ADOPTION]);
    expect(started).toEqual([]);
    expect(journeys.intents).toEqual([
      expect.objectContaining({ journeyId: 'j2', tick: LAUNCH + 10, byPlayer: 'p2', body: BODY }),
    ]);
  });

  it('bod výpravy je za taktem předání – záměr v prvním taktu za bodem', async () => {
    const { journeys, deps } = setup();
    await journeys.create(running('j2', LAUNCH + 50));
    await deliverAdoptions(deps, [ADOPTION]);
    expect(journeys.intents[0]?.tick).toBe(LAUNCH + 51);
  });

  it('hráč bez výpravy – nová výprava s předanými lidmi', async () => {
    const { journeys, deps, started } = setup();
    await deliverAdoptions(deps, [ADOPTION]);
    expect(started).toEqual(['new-1']);
    const point = await journeys.checkpoint('new-1');
    expect(point?.state.members.map((m) => m.ref.personId)).toEqual([11]);
    expect(journeys.intents).toEqual([]);
  });

  it('skončená výprava – nová', async () => {
    const { journeys, deps, started } = setup();
    await journeys.create(running('j2'));
    await journeys.end('j2');
    await deliverAdoptions(deps, [ADOPTION]);
    expect(started).toEqual(['new-1']);
  });

  it('doručení podruhé – žádný druhý záměr ani výprava', async () => {
    const withJourney = setup();
    await withJourney.journeys.create(running('j2'));
    await deliverAdoptions(withJourney.deps, [ADOPTION]);
    await deliverAdoptions(withJourney.deps, [ADOPTION]);
    expect(withJourney.journeys.intents).toHaveLength(1);
    expect(withJourney.started).toEqual([]);

    const without = setup();
    await deliverAdoptions(without.deps, [ADOPTION]);
    await deliverAdoptions(without.deps, [ADOPTION]);
    expect(without.started).toEqual(['new-1']);
    expect(without.journeys.intents).toEqual([]);
  });

  it('souběh – výpravu hráče mezitím založil jiný zápis: záměr do ní', async () => {
    const { journeys, deps } = setup();
    const racing: UnitAdoptionDeps = {
      ...deps,
      journeyStart: async (playerId, villageId, adopt, tick) => {
        if (!journeys.rows.has('j3')) await journeys.create(running('j3'));
        return deps.journeyStart(playerId, villageId, adopt, tick);
      },
    };
    await deliverAdoptions(racing, [ADOPTION]);
    expect(journeys.rows.has('new-1')).toBe(false);
    expect(journeys.intents).toEqual([expect.objectContaining({ journeyId: 'j3', body: BODY })]);
  });

  it('předání kusů (cizí stádo – Úloha 14): do běžící výpravy záměr s kusy, podruhé nic', async () => {
    const { journeys, deps, started } = setup();
    await journeys.create(running('j2'));
    await deliverAdoptions(deps, [HERD_ADOPTION]);
    await deliverAdoptions(deps, [HERD_ADOPTION]);
    expect(started).toEqual([]);
    expect(journeys.intents).toEqual([
      expect.objectContaining({ journeyId: 'j2', byPlayer: 'p2', body: HERD_BODY }),
    ]);
  });

  it('předání kusů hráči bez výpravy – nová výprava, stádo bez pasáka stojí na místě předání', async () => {
    const { journeys, deps, started } = setup();
    await deliverAdoptions(deps, [HERD_ADOPTION]);
    await deliverAdoptions(deps, [HERD_ADOPTION]);
    expect(started).toEqual(['new-1']);
    const state = (await journeys.checkpoint('new-1'))!.state;
    expect(state.members).toEqual([]);
    expect(state.animals?.map((a) => [a.species, a.villageId])).toEqual([
      ['sheep', 'brod'],
      ['cow', 'brod'],
    ]);
    const herd = state.groups.find((g) => g.id === state.animals![0]!.group)!;
    expect(herd.pos).toEqual(HERD_BODY.pos);
    expect(herd.strayTick).toBe(LAUNCH + 10);
    expect(journeys.intents).toEqual([]);
  });

  it('rod zanikl (journeyStart null) – nic', async () => {
    const { journeys, deps } = setup();
    await deliverAdoptions({ ...deps, journeyStart: () => Promise.resolve(null) }, [ADOPTION]);
    expect(journeys.rows.size).toBe(0);
  });
});
