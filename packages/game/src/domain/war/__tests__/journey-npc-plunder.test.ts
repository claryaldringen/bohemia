import { describe, expect, it } from 'vitest';
import type { CaptureRef } from '../../village/types';
import type { JourneyState } from '../journey-types';
import { stepJourney } from '../journey';
import {
  CELL,
  FAR,
  chunksAgree,
  enemyVillage,
  NEAR,
  party,
  presenceIn,
  run,
  worldOf,
  type CaptureRun,
} from './capture-fixtures';
import { roomForPurchase } from '../journey-trade-load';

// NPC velitel po vyhraném nájezdu (plán Dobývání budov – Úloha 9; building-capture.md – NPC velitel):
// bere budovy v pořadí kostel, dvorec, dílny, obydlí (v každém druhu nejbližší dveře), i s lidmi
// uvnitř (boj u dveří), odváží od nejcennějšího za kg do nosnosti a jde domů; nezapaluje.

/** Skupina NPC velitele (muži 1–`men`, nejvýš 4 – víc lidí Lhota ve fixtuře nemá) u dveří dvorce, nájezd na ves Kněžic vyhrála. */
function npcAfterRaid(men: number, opts: { carts?: number; foodKg?: number } = {}): JourneyState {
  const s = party(men, NEAR, { ...opts, npc: true });
  s.parties[0]!.npcRaided = { villageId: 'knezice', done: [] };
  return s;
}

/** Tytéž lidé bez NPC velitele – skupinu řídí hráč. */
function playerAfterRaid(men: number): JourneyState {
  return party(men, NEAR);
}

/** Odvezené vybavení budov (bez snědeného – to je jídlo lidí na místě). */
const takenOf = (r: CaptureRun): { building: CaptureRef; goods: unknown }[] =>
  r.events
    .map((e) => e.body)
    .filter((b) => b.kind === 'building-taken' && !('eaten' in b && b.eaten)) as unknown as {
    building: CaptureRef;
    goods: unknown;
  }[];

describe('NPC velitel – odvoz z budov po nájezdu', () => {
  it('po vyhraném nájezdu napřed kostel, pak dvorec, pak dílny, pak obydlí – v každém druhu nejbližší', () => {
    const v = enemyVillage();
    v.storesKg = 200; // vše se vejde – projdou všechny budovy
    const r = run(worldOf(v), npcAfterRaid(4, { carts: 4 }), 4000);
    expect(takenOf(r).map((b) => b.building)).toEqual([
      { kind: 'church', churchId: 50 },
      { kind: 'dwelling', dwellingId: 1 },
      { kind: 'dwelling', dwellingId: 5 },
      { kind: 'dwelling', dwellingId: 2 },
    ]);
  });

  it('odváží od nejcennějšího za kg – mince a meče napřed, obilí do zbytku nosnosti, pak domů', () => {
    const v = enemyVillage();
    v.churches = []; // první budova je dvorec
    // po nakládce jde domů; do příchodu (tam výprava končí a stav zmizí) stojí nad nákladem
    const r = run(worldOf(v), npcAfterRaid(1, { carts: 0, foodKg: 0 }), 300);
    expect(r.state.herd?.goods).toMatchObject({ coins: 12, swords: 2 });
    expect(
      roomForPurchase(
        r.state,
        r.state.groups.map((g) => g.id),
      ),
    ).toBeCloseTo(0);
    expect(takenOf(r).map((b) => b.building)).toEqual([{ kind: 'dwelling', dwellingId: 1 }]);
    expect(r.state.parties[0]!.phase).toBe('returning');
    expect(r.state.parties[0]!.npcRaided).toBeUndefined();
  });

  it('nezapaluje', () => {
    const kinds = run(worldOf(enemyVillage()), npcAfterRaid(4, { carts: 4 }), 4000).events.map(
      (e) => e.body.kind,
    );
    expect(kinds.filter((k) => k === 'building-fire' || k === 'church-fire')).toEqual([]);
  });

  it('budova s lidmi – probije se dveřmi, pak odveze', () => {
    const w = worldOf(enemyVillage(), {
      facts: [presenceIn({ kind: 'dwelling', dwellingId: 1 }, 'h-knezice', 1)],
    });
    const r = run(w, npcAfterRaid(4, { carts: 4 }), 4000);
    expect(r.state.doors?.[0]).toMatchObject({ dwellingId: 1 });
    expect(
      takenOf(r).some((b) => b.building.kind === 'dwelling' && b.building.dwellingId === 1),
    ).toBe(true);
  });

  it('skupina hráče po nájezdu beze změny – stojí', () => {
    const r = run(worldOf(enemyVillage()), playerAfterRaid(4), 200);
    expect(takenOf(r)).toEqual([]);
    expect(r.state.parties[0]!.attack).toBeUndefined();
  });

  it('vcelku = po kouscích 1 / 7 / 40 přes JSON', () =>
    expect(chunksAgree(() => worldOf(enemyVillage()), npcAfterRaid(4, { carts: 4 }), 1200)).toBe(
      true,
    ));
});

describe('NPC velitel – opravy po recenzi', () => {
  it('Jdi po nájezdu – NPC skupina přestane plenit a jde, kam hráč řekl', () => {
    const w = worldOf(enemyVillage());
    const s = npcAfterRaid(4, { carts: 4 });
    const step = stepJourney(
      s,
      s.tick + 1,
      [
        {
          tick: s.tick + 1,
          seq: 1,
          byPlayer: 'p1',
          body: { kind: 'order', order: { kind: 'go', cell: CELL, pos: FAR } },
        },
      ],
      w,
    );
    const r = run(w, step.state, 300);
    expect(r.state.parties[0]!.npcRaided).toBeUndefined();
    expect(r.state.parties[0]!.attack).toBeUndefined();
    expect(takenOf(r)).toEqual([]);
  });

  it('dvorec-srub – dveře daleko od středu, nakládka se neztratí', () => {
    const v = enemyVillage();
    v.churches = [];
    v.dwellings[0]!.type = 'dvorec-srub';
    const r = run(worldOf(v), npcAfterRaid(4, { carts: 4 }), 600);
    expect(
      takenOf(r).some((b) => b.building.kind === 'dwelling' && b.building.dwellingId === 1),
    ).toBe(true);
  });
});
