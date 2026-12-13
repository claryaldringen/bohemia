import { describe, expect, it } from 'vitest';
import { houseStock } from '../../village/core/house-stores';
import { churchStock } from '../../village/core/church-stores';
import type { JourneyCommand, JourneyGroup, JourneyState } from '../journey-types';
import { setFire } from '../journey-set-fire';
import type { CampaignWorld } from '../war-types';
import { tickContext } from '../tick-context';
import type { Pos } from '../march-grid';
import {
  buildingTarget,
  chunksAgree,
  emptyOut,
  enemyVillage,
  FAR,
  NEAR,
  party,
  presenceIn,
  run,
  worldOf,
} from './capture-fixtures';
import { SUMMER } from './war-fixtures';

// Zapálit tlačítkem (plán Dobývání budov – Úloha 6; Rozhodnutí koordinátora 13. 12. 2026 – návrh
// Clauda: věc, která ve hře nedává smysl, je chyba): nejbližší schopný muž výpravy na mapě vsi dojde
// do `WAR.burn.reachM` a budova chytne v taktu příchodu; nikdo schopný – nic.

const DWELLING = { kind: 'dwelling', dwellingId: 2 } as const;
const CHURCH = { kind: 'church', churchId: 50 } as const;
const fireOf = (building: typeof DWELLING | typeof CHURCH) =>
  ({ kind: 'set-fire', villageId: 'knezice', building }) satisfies JourneyCommand;

/** Kousek od středu obydlí 2 – do `WAR.burn.reachM`. */
const NEAR_HOUSE: Pos = { x: buildingTarget(2).pos.x + 3, z: buildingTarget(2).pos.z };

/** Zadá Zapálit (`setFire`) ve stavu `s` a vrátí události téhož taktu. */
function fire(
  s: JourneyState,
  command: ReturnType<typeof fireOf>,
  world: CampaignWorld,
): ReturnType<typeof emptyOut> {
  const out = emptyOut();
  setFire(s, command, tickContext(world), out);
  return out;
}

/** Druhý hlouček výpravy `s` na místě `at` s lidmi `ids` (z prvního hloučku). */
function splitGroup(s: JourneyState, ids: number[], at: Pos): JourneyGroup {
  const first = s.groups[0]!;
  const g: JourneyGroup = { ...structuredClone(first), id: s.nextId++, pos: { ...at } };
  s.groups.push(g);
  for (const m of s.members) if (ids.includes(m.ref.personId)) m.group = g.id;
  return g;
}

const attackerIds = (s: JourneyState): number[] => {
  const p = s.parties.find((x) => x.attack !== undefined);
  if (!p) return [];
  const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
  return s.members.filter((m) => groups.has(m.group)).map((m) => m.ref.personId);
};

const kinds = (events: readonly { body: { kind: string } }[]): string[] =>
  events.map((e) => e.body.kind).filter((k) => k !== 'threat-signal');

describe('Zapálit – nejbližší muž dojde a zapálí', () => {
  it('set-fire – nejbližší muž dojde a zapálí, budova chytne až v taktu příchodu', () => {
    const v = enemyVillage();
    const world = worldOf(v);
    const s = party(1, FAR);
    const out = fire(s, fireOf(DWELLING), world);
    expect(out.events).toEqual([]);
    const first = run(world, s, 1);
    expect(kinds(first.events)).toEqual([]);
    const done = run(world, first.state, 2000);
    const burning = done.events.filter((e) => e.body.kind === 'building-fire');
    expect(burning).toHaveLength(1);
    expect(burning[0]!.body).toMatchObject({
      kind: 'building-fire',
      journeyId: s.id,
      dwellingId: 2,
      left: houseStock(v, s.day, 2),
    });
    // chytne až po příchodu muže ke stavbě
    expect(done.state.burns?.[0]?.dwellingId).toBe(2);
  });

  it('jde ten, kdo je budově nejblíž', () => {
    const s = party(2, FAR);
    splitGroup(s, [2], NEAR_HOUSE);
    fire(s, fireOf(DWELLING), worldOf(enemyVillage()));
    expect(attackerIds(s)).toEqual([2]);
  });

  it('zraněný, zajatec ani muž v boji nejde – nikdo schopný, nic se neděje', () => {
    const wounded = party(1, FAR);
    wounded.members[0]!.wounded = true;
    fire(wounded, fireOf(DWELLING), worldOf(enemyVillage()));
    expect(attackerIds(wounded)).toEqual([]);
    const fighting = party(1, FAR);
    fighting.parties[0]!.engaged = { journeyId: 'j2', fightId: 1 };
    fire(fighting, fireOf(DWELLING), worldOf(enemyVillage()));
    expect(fighting.parties[0]!.attack).toBeUndefined();
  });

  it('budova s cizími lidmi, ves v míru nebo nikdo na mapě – nic', () => {
    const cases: [JourneyState, CampaignWorld][] = [
      [party(1, FAR), worldOf(enemyVillage(), { facts: [presenceIn(DWELLING, 'h-knezice')] })],
      [party(1, FAR), worldOf(enemyVillage(), { peace: true })],
    ];
    const elsewhere = party(1, FAR);
    for (const g of elsewhere.groups) g.cell = { x: 0, y: 0 };
    cases.push([elsewhere, worldOf(enemyVillage())]);
    for (const [s, world] of cases) {
      fire(s, fireOf(DWELLING), world);
      expect(attackerIds(s)).toEqual([]);
    }
  });

  it('Zapálit budovu s našimi lidmi uvnitř – vyjdou', () => {
    const s = party(2, NEAR);
    const outside = splitGroup(s, [2], NEAR_HOUSE);
    const first = s.groups[0]!;
    first.inside = {
      kind: 'house',
      villageId: 'knezice',
      dwellingId: 2,
      door: { ...NEAR },
      enteredTick: s.tick,
    };
    const world = worldOf(enemyVillage());
    fire(s, fireOf(DWELLING), world);
    expect(attackerIds(s)).toEqual([2]);
    const done = run(world, s, 2000);
    expect(kinds(done.events)).toContain('building-fire');
    expect(done.state.groups.every((g) => g.inside === undefined)).toBe(true);
    expect(outside.id).not.toBe(first.id);
  });

  it('kostel – muž dojde ke dveřím a střecha chytne se svíčkami a vínem', () => {
    const v = enemyVillage();
    const world = worldOf(v);
    const s = party(1, FAR);
    fire(s, fireOf(CHURCH), world);
    const done = run(world, s, 3000);
    const lit = done.events.find((e) => e.body.kind === 'church-fire');
    expect(lit?.body).toMatchObject({ churchId: 50, left: churchStock(v, SUMMER, 50) });
  });

  it('vcelku = po kouscích', () =>
    expect(
      chunksAgree(
        () => worldOf(enemyVillage()),
        (() => {
          const s = party(1, FAR);
          fire(s, fireOf(DWELLING), worldOf(enemyVillage()));
          return s;
        })(),
        400,
      ),
    ).toBe(true));
});
