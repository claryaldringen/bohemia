import { describe, expect, it } from 'vitest';
import { dayIndexOf } from '../../../calendar';
import { obstaclesOf, tileCenterWorld } from '../../../landscape';
import { advanceVillage } from '../../core/simulate';
import { placementVillageOf } from '../../placement/placement-village';
import { villageLandSquares } from '../../placement/squares';
import { foundedState } from '../founding';
import { freeManorSite } from '../../people/village-site';
import { newSteward } from '../steward-state';
import type { VillageState } from '../../types';
import { AUG31, land, lordVillage } from './steward-son-fixtures';
import { travellingVillage } from '../../people/departure';
import { departWithSon } from '../../people/son-departure';
import { stewardArrival } from '../steward-son';
import { makeLandscape } from '../../__tests__/placement-fixtures';

// trade.md – Dvůr od prvního dne: správce zakládá ves s dvorcem a plán správce nikdy nepoužije
// políčka dvora – během stavby zemnice, plotu ani po nich.

const fertile = land(60);
const fertileObstacles = obstaclesOf(fertile);
const TODAY = dayIndexOf({ year: 600, month: 3, day: 1 });

function founded(): VillageState {
  const site = freeManorSite(fertile, fertileObstacles)!;
  const center = tileCenterWorld(fertile, site.cell.x, site.cell.y);
  const r = foundedState(5, {
    landscape: fertile,
    obstacles: fertileObstacles,
    today: TODAY,
    dwelling: { x: center.x, z: center.z, rotation: 0 },
    yard: site.yard!,
  });
  if (!r.ok) throw new Error(r.reason);
  r.state.steward = newSteward(TODAY, true);
  return r.state;
}

describe('správce a dvůr dvorce', () => {
  it('ves založená na dvoře nese zemnici s vyhrazeným plotem', () => {
    const s = founded();
    const site = s.constructions.find((c) => c.kind === 'dwelling')!;
    expect(site.dwellingType).toBe('zemnice');
    expect(site.plot?.yard).toBeDefined();
    expect(site.manorFence).toBeDefined();
  });

  it('pole, sady ani obydlí správce nevstoupí na políčka dvora', () => {
    let s = founded();
    const plot = s.constructions.find((c) => c.kind === 'dwelling')!.plot!;
    const size = fertile.size;
    const own = new Set([plot.cell.y * size + plot.cell.x, plot.yard!.y * size + plot.yard!.x]);
    const tileOf = (x: number, z: number): number => {
      const half = (size * fertile.cellSizeM) / 2;
      return (
        Math.floor((z + half) / fertile.cellSizeM) * size +
        Math.floor((x + half) / fertile.cellSizeM)
      );
    };
    for (let day = TODAY + 10; day <= TODAY + 500; day += 10) {
      s = advanceVillage(s, day, fertileObstacles, fertile);
      for (const sq of villageLandSquares(fertile, placementVillageOf(s, day))) {
        if (sq.tile !== null) expect(own.has(sq.tile)).toBe(false);
      }
      // jiné obydlí ani stavba obydlí na dvoře nestojí
      const manorId = s.manorId;
      for (const d of s.dwellings) {
        if (d.id !== manorId) expect(own.has(tileOf(d.position.x, d.position.z))).toBe(false);
      }
      for (const c of s.constructions) {
        if (c.kind === 'dwelling' && c.position && c.dwellingId !== manorId)
          expect(own.has(tileOf(c.position.x, c.position.z))).toBe(false);
      }
    }
    expect(s.dwellings.length).toBeGreaterThan(0);
    expect(s.steward?.on).toBe(true);
    expect(villageLandSquares(fertile, placementVillageOf(s, TODAY + 500)).length).toBeGreaterThan(
      0,
    );
  });

  it('ves na cestě na mapě bez dvou volných políček se nezaloží – čeká na hráče', () => {
    const departed = departWithSon(lordVillage(AUG31), AUG31, 30, {
      direction: 'N',
      villageName: 'Lhota',
    });
    const t = travellingVillage(departed.settlers, 777, AUG31, {
      direction: 'N',
      departedDay: AUG31,
      arrivalDay: AUG31 + 2,
    });
    const sea = makeLandscape({ size: 64, surface: () => 'water' });
    expect(stewardArrival(t, AUG31 + 5, sea, obstaclesOf(sea))).toBeNull();
    // na úrodné mapě dorazí s dvorcem na dvoře
    const arrived = stewardArrival(t, AUG31 + 5, fertile, fertileObstacles)!;
    const house = arrived.constructions.find((c) => c.kind === 'dwelling')!;
    expect(house.plot?.yard).toBeDefined();
    expect(house.manorFence).toBeDefined();
  });
});
