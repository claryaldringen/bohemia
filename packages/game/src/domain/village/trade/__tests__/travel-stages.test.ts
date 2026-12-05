import { describe, expect, it } from 'vitest';
import { TRAVEL_MAP_MILLI_DAYS, villageCrossingMilliDays } from '../../../world/travel-tempo';
import { BOATS } from '../../rules/rules-boats';
import { TEAM_TRAVEL } from '../../rules/rules-roads';
import { villageTravelFacts } from '../trail-crossing';
import { boatLegDays, homeTravelStages } from '../travel-stages';
import type { Road, RoadGrade, Trail, VillageState } from '../../types';

// Úseky cesty od domovské vsi a dny člunem (plán 2026-12-05-travel-tempo – Úloha 1, Návrh Clauda
// 1 a 4).

function road(id: number, grade: RoadGrade): Road {
  return {
    id,
    points: [
      { x: 0, z: id * 1000 },
      { x: 100, z: id * 1000 },
    ],
    bornDay: 0,
    grade,
    traffic: [],
    spots: [],
  };
}

/** Ves s jednou hotovou stezkou kostry (vozová cesta) – jako fixture testů `trailCrossingMilliDays`. */
function withTrail(roads: Road[]): Pick<VillageState, 'trails' | 'roads'> {
  const trail: Trail = {
    id: 1,
    direction: 'E',
    pieces: roads.map((r) => ({ roadId: r.id, grade: 'improved', manDays: 0 })),
    lengthM: 100 * roads.length,
    startedDay: 0,
    builtDay: 0,
  };
  return { trails: [trail], roads: { roads } } as unknown as Pick<VillageState, 'trails' | 'roads'>;
}

const state = withTrail([road(1, 'wagon'), road(2, 'wagon')]);

describe('villageTravelFacts', () => {
  it('čas stezky pěšky a délka přes mapu; ves bez stezky null', () => {
    expect(villageTravelFacts(state)).toEqual({ milliDays: 882, trailM: 400 });
    expect(villageTravelFacts({ trails: [], roads: undefined })).toBeNull();
  });
});

describe('homeTravelStages', () => {
  it('homeTravelStages – domov ze stezky vsi, cíl z faktů', () => {
    const home = villageCrossingMilliDays(villageTravelFacts(state));
    expect(homeTravelStages(state, [6000])).toEqual([Math.round(home / 2), 3000]);
    expect(homeTravelStages(state, [4000, 6000])).toEqual([Math.round(home / 2), 4000, 3000]);
    expect(homeTravelStages({ trails: [], roads: undefined }, [])).toEqual([
      Math.round(TRAVEL_MAP_MILLI_DAYS / 2),
    ]);
  });
});

describe('boatLegDays', () => {
  it('boatLegDays – poměr k chůzi, nejméně den', () => {
    const walk = 2 * TRAVEL_MAP_MILLI_DAYS * TEAM_TRAVEL.speedMps;
    expect(boatLegDays(2, BOATS.downMps)).toBe(Math.ceil(walk / BOATS.downMps / 1000 - 1e-9));
    expect(boatLegDays(2, BOATS.upMps)).toBe(Math.ceil(walk / BOATS.upMps / 1000 - 1e-9));
    expect(boatLegDays(0, BOATS.downMps)).toBe(1);
  });
});
