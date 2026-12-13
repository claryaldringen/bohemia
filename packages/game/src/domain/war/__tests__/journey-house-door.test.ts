import { describe, expect, it } from 'vitest';
import { FORTIFICATIONS } from '../../village/rules/rules-fortifications';
import { buildingsAtHand } from '../building-access';
import { stepJourney } from '../journey';
import type { JourneyFight, JourneyState } from '../journey-types';
import { inFight } from '../orders';
import { WAR } from '../rules-war';
import {
  buildingTarget,
  chunksAgree,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  run,
  targetOf,
  worldOf,
} from './capture-fixtures';

// Boj u dveří obydlí (plán Dobývání budov – Úloha 5; building-capture.md – Útok = probít se dovnitř,
// bod 3): jsou-li v obydlí, dílně nebo dvorci zavření ozbrojení, útočníci se s nimi bijí u dveří jako
// u kostela (`church-door-fight.ts`) – jeden proti dvěma, bez vyrážení dveří; neozbrojení uvnitř se
// vzdají, jakmile útočníci projdou dveřmi (zajetí jako v boji skupin). Vyhrají-li, jsou poražení
// v `JourneyState.doors` a budova je k dispozici; Útok s Ctrl dům zapálí a jde za těmi, kdo vyšli.

const inHouse = presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 3);

/** Boje po každém taktu (hluboké kopie), nejvýš `ticks` taktů nebo do konce všech bojů. */
function fightsEachTick(
  world: ReturnType<typeof worldOf>,
  from: JourneyState,
  ticks: number,
): JourneyFight[] {
  const found: JourneyFight[] = [];
  let state = from;
  for (let i = 0; i < ticks; i++) {
    const step = stepJourney(state, state.tick + 1, [], world);
    expect(step.waiting).toBeNull();
    state = step.state;
    found.push(...structuredClone(state.fights ?? []));
  }
  return found;
}

/** Kolik bojovníků strany stojí u dveří (na nohou a nečekají). */
const activeAtDoor = (f: JourneyFight, side: 'attack' | 'defend'): number =>
  f.battle.fighters.filter((x) => x.side === side && inFight(x) && !x.waiting).length;

describe('boj u dveří obydlí', () => {
  it('lidé v obydlí – bez vyrážení rovnou boj u dveří 1 : 2', () => {
    const fights = fightsEachTick(
      worldOf(enemyVillage(), { facts: [inHouse] }),
      party(6, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
      60,
    );
    expect(fights.length).toBeGreaterThan(0);
    for (const f of fights) {
      expect(f.door).toMatchObject({ villageId: 'knezice', dwellingId: 2 });
      expect(activeAtDoor(f, 'attack')).toBeLessThanOrEqual(WAR.churchDoor.attackers);
      expect(activeAtDoor(f, 'defend')).toBeLessThanOrEqual(FORTIFICATIONS.defense.gateMen);
    }
  });

  it('vyhrají – poražení v doors, budova je k dispozici, útok skončí bez kořisti a ohně', () => {
    // čtyři muži Lhoty proti jednomu v domě (u dveří 1 : 2 by tři v domě čtyři přemohli)
    const one = presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 1);
    const r = run(
      worldOf(enemyVillage(), { facts: [one] }),
      party(4, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
      400,
    );
    expect(r.state.doors?.[0]).toMatchObject({ villageId: 'knezice', dwellingId: 2 });
    expect(buildingsAtHand(r.state, 'knezice', enemyVillage(), [one])).toContainEqual({
      kind: 'dwelling',
      dwellingId: 2,
    });
    expect(
      r.events
        .map((e) => e.body.kind)
        .filter((k) => k === 'house-plunder' || k === 'building-fire'),
    ).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('neozbrojení uvnitř se vzdají, jakmile útočníci projdou dveřmi', () => {
    const women = presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 2);
    const village = enemyVillage();
    for (const person of village.people) {
      if (person.id <= 2) person.sex = 'female';
    }
    const r = run(
      worldOf(village, { facts: [women] }),
      party(4, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
      400,
    );
    expect(r.fightCommands.some((c) => c.body.kind === 'army-losses')).toBe(true);
    expect(r.state.doors?.[0]).toMatchObject({ villageId: 'knezice', dwellingId: 2 });
    expect(buildingsAtHand(r.state, 'knezice', village, [women])).toContainEqual({
      kind: 'dwelling',
      dwellingId: 2,
    });
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('prohrají – jdou domů, budova k dispozici není', () => {
    const strong = presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 8);
    const r = run(
      worldOf(enemyVillage(), { facts: [strong] }),
      party(1, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) }),
      400,
    );
    expect(r.state.parties.every((p) => p.phase === 'returning')).toBe(true);
    expect(buildingsAtHand(r.state, 'knezice', enemyVillage(), [strong])).not.toContainEqual({
      kind: 'dwelling',
      dwellingId: 2,
    });
  });

  it('Útok s Ctrl na obydlí s lidmi – zapálí, útok přejde na první skupinu, která vyšla', () => {
    const r = run(
      worldOf(enemyVillage(), { facts: [inHouse] }),
      party(4, NEAR, { attack: buildingTarget(2, { mode: 'burn', raided: true }) }),
      400,
    );
    expect(r.state.burns?.[0]?.defenders).toEqual([targetOf(inHouse)]);
    const out = run(
      worldOf(enemyVillage(), { facts: [{ ...inHouse, house: undefined }] }),
      r.state,
      2,
    );
    expect(out.state.parties[0]!.attack).toMatchObject({
      kind: 'party',
      partyId: inHouse.partyId,
    });
  });

  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
    const start = party(6, NEAR, { attack: buildingTarget(2, { mode: 'enter', raided: true }) });
    expect(chunksAgree(() => worldOf(enemyVillage(), { facts: [inHouse] }), start, 280)).toBe(true);
  });
});
