import { describe, expect, it } from 'vitest';
import type { JourneyState } from '../../domain/war';
import { expeditionViewsFor } from '../expedition-view';
import { edit, setup, type World } from './expedition-settle-world';

// Pohled na Odzbrojit a Vejít neozbrojených (plán Dobytí vsi, fáze 1 – Úloha 5): kdo se dá odzbrojit
// (`PartyView.people[].disarmable`); `groups[].houseHere` předletové rozhodnutí N3 zrušilo.

const viewOf = async (w: World): ReturnType<typeof expeditionViewsFor> =>
  expeditionViewsFor({ ...w.deps, journeys: w.journeys, trade: w.deps }, { playerId: 'pa' });

describe('expeditionViewsFor – Odzbrojit a Vejít neozbrojených', () => {
  it('disarmable u ozbrojeného vesničana, ne u muže rodu, ženy a odzbrojeného', async () => {
    const w = await setup();
    edit(w, (s: JourneyState) => {
      const [a, b] = s.members;
      // druhý muž je muž rodu, třetí žena, čtvrtý už odzbrojený
      b!.line = true;
      s.members.push({ ...a!, ref: { ...a!.ref, personId: 21 }, female: true });
      s.members.push({ ...a!, ref: { ...a!.ref, personId: 24 }, disarmed: true });
    });
    const [view] = await viewOf(w);
    expect(view!.parties[0]!.people.map((p) => [p.personId, p.disarmable ?? false])).toEqual([
      [20, true],
      [22, false],
      [21, false],
      [24, false],
    ]);
  });

  it('pohled nemá houseHere (předletové rozhodnutí N3 ho zrušilo)', async () => {
    const w = await setup();
    const [view] = await viewOf(w);
    expect('houseHere' in view!.parties[0]!.groups[0]!).toBe(false);
  });
});
