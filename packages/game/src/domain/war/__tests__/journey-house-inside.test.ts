import { describe, expect, it } from 'vitest';
import { presencesIn } from '../../../application/party-presence';
import { workshop } from '../../village/core/__tests__/building-fixtures';
import { dwelling, kin, village } from '../../village/__tests__/kin-fixtures';
import { DWELLINGS } from '../../village/rules';
import type { DwellingType, Person, VillageState } from '../../village/types';
import type { CampaignWorld } from '../war-types';
import { forestAdoption } from '../alarm-forest';
import type { AlarmVillage } from '../alarm-types';
import { newJourney, stepJourney } from '../journey';
import type { RaidHost } from '../raid-host';
import { takeCaptives, type TakenPerson } from '../journey-captives';
import { outsidePresences, partyHidden, smokeOut } from '../journey-inside';
import type { CaptiveHome, JourneyCommand, JourneyIntent, JourneyState } from '../journey-types';
import { MarchGridMemo, type Pos } from '../march-grid';
import { msOfTick } from '../ticks';
import { LAUNCH, MEADOW, SUMMER, world as clock } from './war-fixtures';
import {
  buildingTarget,
  CELL,
  ctxOf,
  emptyOut,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  worldOf,
} from './capture-fixtures';

// Lidé v budově (plán Dobývání budov – Úloha 4; building-capture.md – Lidé v budově; Rozhodnutí plánu
// 7, 8 a 9): ozbrojení (`fightStrength(…).armed`) smějí do obydlí, dílny a dvorce vlastní vsi výpravy
// i do budovy cizí vsi, která je k dispozici; kolik jich vejde, určuje kapacita obydlí
// (`DWELLINGS[type].capacity`); zajatci vejdou jen do domu vlastní vsi, bez meze. Uvnitř je nikdo
// nevidí ani nenapadne. Hořící střecha (`smoke-out` s `dwellingId`) je vyžene ven.

const HOME = { villageId: 'lhota', name: 'Lhota', cell: { x: 0, y: 0 }, pos: { x: 5, z: 5 } };
const BROD: CaptiveHome = {
  villageId: 'brod',
  playerId: 'p2',
  houseId: 'h2',
  home: { villageId: 'brod', name: 'Brod', cell: { x: 1, y: 0 }, pos: { x: 40, z: 40 } },
};
const AT: Pos = { x: 85, z: 5 };
const HOUSE_AT = { x: 60, z: 5, rotation: 0 };

const man = (id: number): Person => kin({ id, age: 30, sex: 'male' }, SUMMER);
const woman = (id: number): Person => kin({ id, age: 30, sex: 'female' }, SUMMER);

const house = (villageId: string, dwellingId: number) =>
  ({ kind: 'house', villageId, dwellingId }) as const;

const intents = (tick: number, body: JourneyCommand): JourneyIntent[] => [
  { tick, seq: 1, byPlayer: 'p1', body },
];

/** Živí lidé hloučků uvnitř budovy druhu `kind`. */
function inside(s: JourneyState, kind: 'house' | 'church'): number {
  const ids = new Set(s.groups.filter((g) => g.inside?.kind === kind).map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && ids.has(m.group)).length;
}

/** Živí lidé mimo budovy. */
function outside(s: JourneyState): number {
  const ids = new Set(s.groups.filter((g) => g.inside === undefined).map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && ids.has(m.group)).length;
}

/**
 * Výprava `j1` Lhoty (`armed` mužů a `unarmed` žen doma, `captives` zajatých žen Brodu) pošle všechny
 * do domu 5 Lhoty (`type`, `withShop` – dílna kováře); běží, dokud někdo jde ke dveřím.
 */
function homeRun(o: {
  type: DwellingType;
  armed: number;
  unarmed: number;
  captives?: number;
  withShop?: true;
}): { state: JourneyState; events: { body: { kind: string } }[] } {
  const ids = Array.from({ length: o.armed + o.unarmed || 1 }, (_, i) => i + 1);
  const people = ids.map((id) => (id <= o.armed ? man(id) : woman(id)));
  const target = dwelling(5, o.type);
  target.position = { ...HOUSE_AT };
  if (o.withShop) target.workshop = workshop('smith');
  const vs: Record<string, VillageState> = {
    lhota: village(people, [dwelling(1), target]),
    brod: village(Array.from({ length: o.captives ?? 0 }, (_, i) => woman(101 + i))),
  };
  const world: CampaignWorld = {
    clock,
    landscapeOf: () => MEADOW,
    villageAt: (id) => vs[id] ?? null,
    villageGone: (id) => !(id in vs),
    grids: new MarchGridMemo(),
  };
  let s = newJourney(
    {
      id: 'j1',
      seed: 42,
      playerId: 'p1',
      houseId: 'h1',
      home: HOME,
      recruits: ids.map((id) => ({
        ref: { villageId: 'lhota', personId: id },
        lord: id === 1,
        strength: 1,
        fight: 50,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  if ((o.captives ?? 0) > 0) {
    const taken: TakenPerson[] = Array.from({ length: o.captives! }, (_, i) => ({
      person: woman(101 + i),
      home: BROD,
      cell: { ...HOME.cell },
      pos: AT,
    }));
    takeCaptives(s, taken, 'lhota', s.tick, emptyOut());
  }
  const enter = intents(LAUNCH + 1, { kind: 'enter', target: house('lhota', 5) });
  const events: { body: { kind: string } }[] = [];
  for (let i = 0; i < 4000; i++) {
    const step = stepJourney(s, s.tick + 1, enter, world);
    events.push(...step.villageEvents);
    s = step.state;
    if (i > 5 && !s.groups.some((g) => g.entering !== undefined || !g.arrived)) break;
  }
  return { state: s, events };
}

describe('Vejít do domu vlastní vsi – kapacita', () => {
  it('do zemnice vejde 6 ozbrojených, sedmý a neozbrojení stojí venku', () => {
    const r = homeRun({ type: 'zemnice', armed: 7, unarmed: 2 });
    expect(inside(r.state, 'house')).toBe(DWELLINGS.zemnice.capacity); // 6
    expect(outside(r.state)).toBe(3);
  });

  it('dílna na polozemnici pojme 8', () => {
    const r = homeRun({ type: 'polozemnice', armed: 10, unarmed: 0, withShop: true });
    expect(inside(r.state, 'house')).toBe(8);
  });

  it('zajatci vejdou bez meze a dostanou captive-housed jako dnes', () => {
    const r = homeRun({ type: 'zemnice', armed: 0, unarmed: 0, captives: 9 });
    expect(r.events.filter((e) => e.body.kind === 'captive-housed')).toHaveLength(9);
    expect(inside(r.state, 'house')).toBe(9);
  });
});

/** Kousek od středu obydlí 2 (NEAR z fixtur je u dveří dvorce) – do `WAR.burn.reachM`. */
const NEAR_HOUSE: Pos = { x: buildingTarget(2).pos.x + 3, z: buildingTarget(2).pos.z };

/** Výprava `from` pošle všechny lidi do domu cíle `target` (Vejít) a běží `ticks` taktů po `chunk`. */
function enterRun(
  world: () => CampaignWorld,
  from: JourneyState,
  target: ReturnType<typeof house> | { kind: 'church'; villageId: string; churchId: number },
  ticks: number,
  chunk = ticks,
): { state: JourneyState; text: string } {
  let s = structuredClone(from);
  const enter = intents(s.tick + 1, { kind: 'enter', target });
  const w = world();
  const end = s.tick + ticks;
  while (s.tick < end) {
    s = stepJourney(s, Math.min(end, s.tick + chunk), enter, w).state;
    s = JSON.parse(JSON.stringify(s)) as JourneyState;
  }
  return { state: s, text: JSON.stringify(s) };
}

describe('Vejít do budovy cizí vsi', () => {
  it('do cizí budovy k dispozici vejdou ozbrojení; do budovy s lidmi jiného rodu ne', () => {
    const free = enterRun(() => worldOf(enemyVillage()), party(4, NEAR), house('knezice', 2), 80);
    expect(inside(free.state, 'house')).toBe(4);
    const held = enterRun(
      () =>
        worldOf(enemyVillage(), {
          facts: [presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice')],
        }),
      party(4, NEAR),
      house('knezice', 2),
      80,
    );
    expect(inside(held.state, 'house')).toBe(0);
  });

  it('ozbrojení vejdou do cizího kostela, který mají k dispozici', () => {
    const church = { kind: 'church', villageId: 'knezice', churchId: 50 } as const;
    const free = enterRun(() => worldOf(enemyVillage()), party(4, NEAR), church, 400);
    expect(inside(free.state, 'church')).toBe(4);
    const peace = enterRun(
      () => worldOf(enemyVillage(), { peace: true }),
      party(4, NEAR),
      church,
      400,
    );
    expect(inside(peace.state, 'church')).toBe(0);
    const held = enterRun(
      () =>
        worldOf(enemyVillage(), {
          facts: [presenceIn({ kind: 'church', churchId: 50 }, 'h-knezice')],
        }),
      party(4, NEAR),
      church,
      400,
    );
    expect(inside(held.state, 'church')).toBe(0);
  });

  it('bez války nikdo nevejde', () => {
    const r = enterRun(
      () => worldOf(enemyVillage(), { peace: true }),
      party(4, NEAR),
      house('knezice', 2),
      80,
    );
    expect(inside(r.state, 'house')).toBe(0);
  });

  it('uvnitř je Útok na skupinu ani Stráž nenajdou a skupina nečeká', () => {
    const s = enterRun(
      () => worldOf(enemyVillage()),
      party(4, NEAR),
      house('knezice', 2),
      80,
    ).state;
    expect(outsidePresences(presencesIn(s, CELL))).toEqual([]);
    expect(partyHidden(s, s.parties[0]!)).toBe(true);
  });

  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () => {
    const from = party(4, NEAR);
    const whole = enterRun(() => worldOf(enemyVillage()), from, house('knezice', 2), 120).text;
    for (const chunk of [1, 7, 40]) {
      expect(
        enterRun(() => worldOf(enemyVillage()), from, house('knezice', 2), 120, chunk).text,
      ).toBe(whole);
    }
  });
});

describe('Hořící střecha obydlí', () => {
  it('Útok s Ctrl zapálí obydlí s lidmi uvnitř – smoke-out s dwellingId', () => {
    let s = party(4, NEAR_HOUSE, { attack: buildingTarget(2, { mode: 'burn', raided: true }) });
    const world = worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'dwelling', dwellingId: 2 }, 'h-knezice', 3)],
    });
    const commands: JourneyCommand[] = [];
    for (let i = 0; i < 5; i++) {
      const step = stepJourney(s, s.tick + 1, [], world);
      commands.push(...(step.journeyCommands ?? []).map((c) => c.body));
      s = step.state;
    }
    expect(commands).toContainEqual({ kind: 'smoke-out', villageId: 'knezice', dwellingId: 2 });
  });

  it('smoke-out vyžene hloučky z obydlí, nikdo nezemře; jiné obydlí zůstane', () => {
    const s = party(3, NEAR);
    s.groups[0]!.inside = {
      kind: 'house',
      villageId: 'knezice',
      dwellingId: 2,
      door: { ...NEAR },
      enteredTick: s.tick,
    };
    const other = structuredClone(s);
    const ctx = ctxOf(worldOf(enemyVillage()));
    smokeOut(other, 'knezice', { kind: 'dwelling', dwellingId: 5 }, ctx, emptyOut());
    expect(other.groups[0]!.inside?.kind).toBe('house');
    smokeOut(s, 'knezice', { kind: 'dwelling', dwellingId: 2 }, ctx, emptyOut());
    expect(s.groups.every((x) => x.inside === undefined)).toBe(true);
    expect(s.members.filter((m) => m.status === 'active')).toHaveLength(3);
  });
});

// Pojistka proti regresi (nemusí být RED – Předletové rozhodnutí F7): správce za nepřítomného hráče
// posílá lidi jen do lesa, nikdy do domu (building-capture.md – „správce lidi do budov neposílá“).
describe('správce', () => {
  it('lidi do domu neposílá – předání uprchlíků míří do lesa', () => {
    const adoption = forestAdoption(
      { day: SUMMER, forestUnits: { houseId: 'h-knezice' } } as unknown as RaidHost,
      { villageId: 'knezice', owner: { playerId: 'p2', npc: false } } as unknown as AlarmVillage,
      enemyVillage(),
      {
        refId: 'r1',
        from: { cell: { ...CELL }, pos: { ...NEAR } },
        door: { ...NEAR },
        people: [],
        foodKg: 0,
        name: null,
      },
    );
    expect(adoption.body.then).toMatchObject({ kind: 'enter', target: { kind: 'forest' } });
  });
});
