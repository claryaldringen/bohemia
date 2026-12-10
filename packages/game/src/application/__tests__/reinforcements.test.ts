import { describe, expect, it } from 'vitest';
import { CURRENT_LAYER_VERSIONS } from '../../domain/landscape';
import { kin, village } from '../../domain/village/__tests__/kin-fixtures';
import type { Guest } from '../../domain/village/types';
import type { GridCell } from '../../domain/village/people/world-grid';
import { msOfTick, newJourney, type CampaignPlace, type JourneyState } from '../../domain/war';
import type { Pos } from '../../domain/war/march-grid';
import { LAUNCH, SUMMER, world as clock } from '../../domain/war/__tests__/campaign-fixtures';
import { reinforcementOrigins, type ReinforcementDeps } from '../reinforcements';
import { InMemoryDialogs } from './in-memory-dialogs';
import { InMemoryHouses } from './in-memory-houses';
import { InMemoryJourneys } from './in-memory-journeys';
import { InMemorySettlements } from './in-memory-settlements';
import { InMemoryStewardships } from './in-memory-stewardships';
import { InMemoryVassalages } from './in-memory-vassalages';
import { InMemoryVillages } from './in-memory-villages';

// Odkud do vsi míří posily (plán 2026-12-10-bridge-defence – Úloha 3, Rozhodnutí plánu 3): Svolání
// do vsi bez odpovědi (sídlo vazala), poslaní muži služby a Ochrany na cestě (ves odesílatele)
// a vazal, který svolané vede sám (místo jeho hloučku, na mapě vsi i bod).

const NOW = new Date('2026-12-10T12:00:00Z');
const TODAY = SUMMER + 10;
const LORD = 'hrac-pan';
const VASSAL = 'hrac-vazal';
const SUB = 'hrac-podvazal';
const OTHER = 'hrac-soused';

/** Políčka světa: Lhota (napadená ves pána), Brod (druhá ves pána), Dub (vazal), Bor (vazal vazala), Les. */
const CELLS = {
  lhota: { x: 0, y: 0 },
  brod: { x: 0, y: 3 },
  dub: { x: 2, y: 0 },
  bor: { x: 4, y: 1 },
  les: { x: -3, y: 2 },
} satisfies Record<string, GridCell>;

interface World {
  deps: ReinforcementDeps;
  dialogs: InMemoryDialogs;
  journeys: InMemoryJourneys;
  villages: InMemoryVillages;
  ids: Record<keyof typeof CELLS, string>;
  vassalage: string;
  subVassalage: string;
  npcVassalage: string;
  houses: { lord: string; vassal: string; sub: string; npc: string };
}

async function world(): Promise<World> {
  const settlements = new InMemorySettlements();
  const villages = new InMemoryVillages();
  const houses = new InMemoryHouses();
  const vassalages = new InMemoryVassalages();
  const dialogs = new InMemoryDialogs();
  const journeys = new InMemoryJourneys();
  const owners: Record<keyof typeof CELLS, string> = {
    lhota: LORD,
    brod: LORD,
    dub: VASSAL,
    bor: SUB,
    les: OTHER,
  };
  const ids = {} as Record<keyof typeof CELLS, string>;
  for (const [i, name] of (Object.keys(CELLS) as (keyof typeof CELLS)[]).entries()) {
    const settlement = await settlements.create({
      ownerId: owners[name],
      landscapeSeed: i + 1,
      layerVersions: CURRENT_LAYER_VERSIONS,
      worldCell: CELLS[name],
    });
    const state = village([kin({ id: 900, age: 40, sex: 'male' }, TODAY)], undefined, {
      lastDay: TODAY - 5,
    });
    ids[name] = (await villages.add(settlement!.id, name, state)).id;
  }
  const house = async (playerId: string, villageId: string): Promise<string> => {
    const h = await houses.create({ playerId, kind: 'player', createdAt: NOW });
    await houses.setLord(h.id, { villageId, personId: 900 });
    return h.id;
  };
  const lord = await house(LORD, ids.lhota);
  const vassal = await house(VASSAL, ids.dub);
  const sub = await house(SUB, ids.bor);
  const npc = (await houses.create({ playerId: null, kind: 'npc', createdAt: NOW })).id;
  const since = { origin: 'negotiation' as const, sinceAt: NOW, sinceDay: TODAY - 400 };
  const terms = { service: { men: 2, days: 30 } };
  const of = async (lordHouseId: string, vassalHouseId: string): Promise<string> =>
    (await vassalages.create({ lordHouseId, vassalHouseId, terms, ...since })).id;
  return {
    deps: {
      dialogs,
      vassalages,
      houses,
      villages,
      settlements,
      stewardships: new InMemoryStewardships(),
      journeys,
    },
    dialogs,
    journeys,
    villages,
    ids,
    vassalage: await of(lord, vassal),
    subVassalage: await of(vassal, sub),
    npcVassalage: await of(lord, npc),
    houses: { lord, vassal, sub, npc },
  };
}

let nextKey = 0;

/** Svolání vazalství `vassalageId` do vsi `target`; `carried` – nese ho posel. */
async function summon(
  w: World,
  input: {
    vassalageId: string;
    playerId: string;
    vassalHouseId: string;
    target: string;
    carried?: true;
    answer?: Record<string, unknown>;
    lapse?: true;
  },
): Promise<void> {
  const dialog = await w.dialogs.openOnce(`summons:${input.vassalageId}:${nextKey++}`, {
    playerId: input.playerId,
    kind: 'summons',
    refId: input.vassalageId,
    year: 501,
    body: {
      warId: 'valka',
      vassalageId: input.vassalageId,
      vassalHouseId: input.vassalHouseId,
      targetVillageId: input.target,
      men: 2,
      days: 30,
    },
    ...(input.carried ? { status: 'carried' as const } : {}),
  });
  if (input.answer) await w.dialogs.answer(dialog!.id, 'open', input.answer);
  if (input.lapse) await w.dialogs.lapse(dialog!.id);
}

/** Hosté ze vsi `from` druhu `kind`, kteří do vsi `to` dojdou v den `day`. */
async function guests(
  w: World,
  input: { from: keyof typeof CELLS; to: string; kind: Guest['kind']; day: number },
): Promise<void> {
  await w.villages.inbox.post({
    villageId: input.to,
    day: input.day,
    ref: `guests:${input.from}:${input.kind}:${input.day}`,
    body: {
      kind: 'guests-arrive',
      fromVillageId: w.ids[input.from],
      fromName: input.from,
      guests: [1, 2].map((personId) => ({
        ref: { villageId: w.ids[input.from], personId },
        kind: input.kind,
        untilDay: input.day + 30,
        adult: true as const,
      })),
    },
  });
}

/**
 * Výprava hráče `playerId` se dvěma muži vsi `home` (výchozí Dub) v hloučku na místě `at`, který jde
 * do `goal`; `service` – svolaní na cestě (`serviceDays`), nebo už slouží (`serviceUntil`).
 */
function led(
  w: World,
  input: {
    id: string;
    playerId: string;
    at: { cell: GridCell; pos: Pos };
    goal: CampaignPlace | null;
    service: 'days' | 'until';
    home?: keyof typeof CELLS;
  },
): JourneyState {
  const home = input.home ?? 'dub';
  const s = newJourney(
    {
      id: input.id,
      seed: 7,
      playerId: input.playerId,
      houseId: 'h',
      home: { villageId: w.ids[home], name: home, cell: CELLS[home], pos: { x: 0, z: 0 } },
      recruits: [1, 2].map((personId) => ({
        ref: { villageId: w.ids[home], personId },
        lord: false,
        strength: 1,
        fight: 50,
        bornDay: SUMMER - 30 * 365,
        foodKg: 10,
      })),
      startMs: msOfTick(LAUNCH, clock),
    },
    clock,
  );
  for (const m of s.members) {
    if (input.service === 'days') m.serviceDays = 30;
    else m.serviceUntil = TODAY + 20;
  }
  const g = s.groups[0]!;
  g.cell = { ...input.at.cell };
  g.pos = { ...input.at.pos };
  g.goal = input.goal;
  g.arrived = input.goal === null;
  return s;
}

const LHOTA_GATE: CampaignPlace = { cell: CELLS.lhota, pos: { x: 5, z: 5 } };

describe('reinforcementOrigins – odkud do vsi míří posily (Úloha 3)', () => {
  it('Svolání nesené a otevřené – sídlo vazala; zodpovězené bez mužů, propadlé a jiný cíl nic', async () => {
    const w = await world();
    await summon(w, {
      vassalageId: w.vassalage,
      playerId: VASSAL,
      vassalHouseId: w.houses.vassal,
      target: w.ids.lhota,
    });
    // vazal vazala svolaný do téže vsi – svolání ještě nese posel
    await summon(w, {
      vassalageId: w.subVassalage,
      playerId: SUB,
      vassalHouseId: w.houses.sub,
      target: w.ids.lhota,
      carried: true,
    });
    const origins = await reinforcementOrigins(w.deps, { villageId: w.ids.lhota, today: TODAY });
    expect(origins).toEqual([{ cell: CELLS.dub }, { cell: CELLS.bor }]);

    const none = await world();
    // zodpovězené bez mužů, propadlé a do jiné vsi pána
    await summon(none, {
      vassalageId: none.vassalage,
      playerId: VASSAL,
      vassalHouseId: none.houses.vassal,
      target: none.ids.lhota,
      answer: { sent: 0, message: null },
    });
    await summon(none, {
      vassalageId: none.vassalage,
      playerId: VASSAL,
      vassalHouseId: none.houses.vassal,
      target: none.ids.lhota,
      lapse: true,
    });
    await summon(none, {
      vassalageId: none.vassalage,
      playerId: VASSAL,
      vassalHouseId: none.houses.vassal,
      target: none.ids.brod,
    });
    expect(
      await reinforcementOrigins(none.deps, { villageId: none.ids.lhota, today: TODAY }),
    ).toEqual([]);
    // Brod je čeká
    expect(
      await reinforcementOrigins(none.deps, { villageId: none.ids.brod, today: TODAY }),
    ).toEqual([{ cell: CELLS.dub }]);
  });

  it('poslaní muži služby a Ochrany na cestě – ves odesílatele; robota a došlí nic', async () => {
    const w = await world();
    await guests(w, { from: 'dub', to: w.ids.lhota, kind: 'service', day: TODAY + 2 });
    await guests(w, { from: 'les', to: w.ids.lhota, kind: 'protection', day: TODAY + 3 });
    // robota (lidé na práci) a muži, kteří už došli (den příchodu není po dnešku)
    await guests(w, { from: 'bor', to: w.ids.lhota, kind: 'labor', day: TODAY + 2 });
    await guests(w, { from: 'brod', to: w.ids.lhota, kind: 'service', day: TODAY });
    const origins = await reinforcementOrigins(w.deps, { villageId: w.ids.lhota, today: TODAY });
    expect(origins).toEqual([{ cell: CELLS.les }, { cell: CELLS.dub }]);
  });

  it('vedení svolaní na cestě – místo hloučku, na mapě vsi i bod; došlí nic', async () => {
    const w = await world();
    await summon(w, {
      vassalageId: w.vassalage,
      playerId: VASSAL,
      vassalHouseId: w.houses.vassal,
      target: w.ids.lhota,
      answer: { sent: 2, message: null, lead: true },
    });
    // vazal vede muže po mapě mezi Dubem a Lhotou
    await w.journeys.create(
      led(w, {
        id: 'j-vazal',
        playerId: VASSAL,
        at: { cell: { x: 1, y: 0 }, pos: { x: 40, z: -20 } },
        goal: LHOTA_GATE,
        service: 'days',
      }),
    );
    // NPC vazal – jeho muže vede NPC vojvoda ve výpravě pána (svolání drží pán); už jsou na mapě vsi
    await summon(w, {
      vassalageId: w.npcVassalage,
      playerId: LORD,
      vassalHouseId: w.houses.npc,
      target: w.ids.lhota,
      answer: { sent: 2, message: null, lead: true },
    });
    const onMap = { cell: CELLS.lhota, pos: { x: 120, z: -60 } };
    await w.journeys.create(
      led(w, { id: 'j-pan', playerId: LORD, at: onMap, goal: LHOTA_GATE, service: 'days' }),
    );
    expect(await reinforcementOrigins(w.deps, { villageId: w.ids.lhota, today: TODAY })).toEqual([
      onMap,
      { cell: { x: 1, y: 0 } },
    ]);

    const arrived = await world();
    await summon(arrived, {
      vassalageId: arrived.vassalage,
      playerId: VASSAL,
      vassalHouseId: arrived.houses.vassal,
      target: arrived.ids.lhota,
      answer: { sent: 2, message: null, lead: true },
    });
    // došlí – služba běží (`serviceUntil`); svolaní vedení jinam nejdou do Lhoty
    await arrived.journeys.create(
      led(arrived, { id: 'j-dosli', playerId: VASSAL, at: onMap, goal: null, service: 'until' }),
    );
    await arrived.journeys.create(
      led(arrived, {
        id: 'j-jinam',
        playerId: VASSAL,
        at: { cell: { x: 1, y: 0 }, pos: { x: 0, z: 0 } },
        goal: { cell: CELLS.brod, pos: { x: 0, z: 0 } },
        service: 'days',
        home: 'bor',
      }),
    );
    expect(
      await reinforcementOrigins(arrived.deps, { villageId: arrived.ids.lhota, today: TODAY }),
    ).toEqual([]);
  });

  it('pořadí podle políčka (x, y), stejný původ jednou', async () => {
    const w = await world();
    await guests(w, { from: 'bor', to: w.ids.lhota, kind: 'service', day: TODAY + 4 });
    await guests(w, { from: 'dub', to: w.ids.lhota, kind: 'protection', day: TODAY + 1 });
    await summon(w, {
      vassalageId: w.vassalage,
      playerId: VASSAL,
      vassalHouseId: w.houses.vassal,
      target: w.ids.lhota,
    });
    await guests(w, { from: 'les', to: w.ids.lhota, kind: 'service', day: TODAY + 9 });
    const origins = await reinforcementOrigins(w.deps, { villageId: w.ids.lhota, today: TODAY });
    expect(origins).toEqual([{ cell: CELLS.les }, { cell: CELLS.dub }, { cell: CELLS.bor }]);
  });
});
