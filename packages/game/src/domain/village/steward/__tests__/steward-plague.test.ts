import { describe, expect, it } from 'vitest';
import { PLAGUE } from '../../rules';
import { D, homeVillage } from '../../trade/__tests__/market-fixtures';
import { closeVillage, patrolClosure } from '../../disasters/village-closed';
import { newSteward } from '../steward-state';
import { villageDigest } from '../../core/digest';
import { plagueGateStep, plagueThreat } from '../steward-plague';
import type { VillageState } from '../../types';
import type { Tiding } from '../../../world/tidings';

// Správce při moru chce hlídky (patrols.md – Pravidla 10, Rozhodnutí plánu 11; plán
// 2026-12-05-patrols – Úloha 7): ves sám nezavře – `stewardGuards.wanted`, hlídky pošle úloha
// světa (`stepStewardGuards`) a ves zavře teprve hlídka (`patrol-closure`).

/** Zpráva o moru v Morově 3 mapy daleko, známá od D − 2 (news.md – Mor, bod 3). */
const news = (cells = 3, since = D - 2): Tiding => ({
  fact: {
    kind: 'plague',
    villageId: 'x',
    name: 'Morov',
    cell: null,
    seen: since,
    sick: true,
    cells,
  },
  since,
});
const NEWS = news();

function stewarded(on = true): VillageState {
  const s = homeVillage();
  s.steward = newSteward(D, on);
  return s;
}

describe('správce – hlídky při moru', () => {
  it('mor do newsMaps – správce chce hlídky, ves sám nezavře', () => {
    const s = stewarded();
    s.tidings = [NEWS];
    plagueGateStep(s, D);
    expect(s.stewardGuards).toEqual({ wanted: true, since: D });
    expect(s.closed).toBeUndefined();
    expect(s.chronicle.some((e) => e.kind === 'village-closed')).toBe(false);
  });

  it('mor ve vsi: chce hlídky', () => {
    const s = stewarded();
    s.plague = { since: D, sick: {}, dead: 0 } as VillageState['plague'];
    plagueGateStep(s, D);
    expect(s.stewardGuards?.wanted).toBe(true);
  });

  it('zpráva dál než 3 mapy nic, bez zpráv nic, vypnutý správce nic', () => {
    const s = stewarded();
    s.tidings = [news(PLAGUE.newsMaps + 1)];
    plagueGateStep(s, D);
    expect(s.stewardGuards).toBeUndefined();
    expect(plagueThreat({})).toBe(false);
    const off = stewarded(false);
    off.tidings = [NEWS];
    plagueGateStep(off, D);
    expect(off.stewardGuards).toBeUndefined();
  });

  it('po reopenDays bez zprávy a bez moru nechce, dřív ano', () => {
    const s = stewarded();
    s.tidings = [NEWS];
    plagueGateStep(s, D);
    delete s.tidings;
    plagueGateStep(s, D + 1);
    expect(s.stewardGuards).toEqual({ wanted: true, since: D, clearSince: D + 1 });
    plagueGateStep(s, D + 1 + PLAGUE.reopenDays - 1);
    expect(s.stewardGuards?.wanted).toBe(true);
    plagueGateStep(s, D + 1 + PLAGUE.reopenDays);
    expect(s.stewardGuards).toEqual({ wanted: false, since: D + 1 + PLAGUE.reopenDays });
  });

  it('nová zpráva čekání vynuluje', () => {
    const s = stewarded();
    s.tidings = [NEWS];
    plagueGateStep(s, D);
    delete s.tidings;
    plagueGateStep(s, D + 10);
    s.tidings = [news(3, D + 20)];
    plagueGateStep(s, D + 20);
    expect(s.stewardGuards).toEqual({ wanted: true, since: D });
    delete s.tidings;
    plagueGateStep(s, D + 21);
    plagueGateStep(s, D + 21 + PLAGUE.reopenDays - 1);
    expect(s.stewardGuards?.wanted).toBe(true);
  });

  it('odvolané hlídky: stav zmizí, až ves nezavírají hlídky správce', () => {
    const s = stewarded();
    s.tidings = [NEWS];
    plagueGateStep(s, D);
    patrolClosure(s, D + 1, true, 'steward');
    delete s.tidings;
    plagueGateStep(s, D + 2);
    const off = D + 2 + PLAGUE.reopenDays;
    plagueGateStep(s, off);
    expect(s.stewardGuards).toEqual({ wanted: false, since: off });
    plagueGateStep(s, off + 1);
    // hlídky ještě stojí – správce je odvolává dál, ves zůstává zavřená
    expect(s.stewardGuards?.wanted).toBe(false);
    expect(s.closed?.patrol).toBe(true);
    patrolClosure(s, off + 2, false, 'steward');
    plagueGateStep(s, off + 3);
    expect(s.stewardGuards).toBeUndefined();
    expect(s.closed).toBeUndefined();
  });

  it('ves zavřenou hráčem správce nepřepíše ani neotevře – hlídky chce dál', () => {
    const s = stewarded();
    closeVillage(s, D - 1, 'lord');
    s.tidings = [NEWS];
    plagueGateStep(s, D);
    expect(s.closed).toEqual({ since: D - 1, by: 'lord' });
    expect(s.stewardGuards?.wanted).toBe(true);
    delete s.tidings;
    plagueGateStep(s, D + 1);
    plagueGateStep(s, D + 1 + PLAGUE.reopenDays);
    plagueGateStep(s, D + 2 + PLAGUE.reopenDays);
    expect(s.stewardGuards).toBeUndefined();
    expect(s.closed).toEqual({ since: D - 1, by: 'lord' });
  });

  it('vypnutý správce nové hlídky nechce, ale ty své po konci moru odvolá a ves otevře (CR 2026-12-15)', () => {
    // patrols.md – Pravidla 11 „po konci moru je odvolá“; disasters.md – bod 12 „otevře jen ves,
    // kterou zavřel sám, po 30 dnech“ – hráč správce vypne, hlídky správce stojí
    const s = stewarded();
    s.tidings = [NEWS];
    plagueGateStep(s, D);
    patrolClosure(s, D + 1, true, 'steward');
    s.steward!.on = false;
    plagueGateStep(s, D + 2);
    expect(s.stewardGuards).toEqual({ wanted: true, since: D });
    // souhrn vsi je nese dál – úloha světa (`stepStewardGuards`) ves najde
    expect(villageDigest(s).stewardGuards).toBe(true);
    delete s.tidings;
    plagueGateStep(s, D + 3);
    const off = D + 3 + PLAGUE.reopenDays;
    plagueGateStep(s, off);
    expect(s.stewardGuards).toEqual({ wanted: false, since: off });
    // úloha světa je pošle domů, hlídka ves otevře, stav zmizí
    patrolClosure(s, off + 1, false, 'steward');
    plagueGateStep(s, off + 2);
    expect(s.stewardGuards).toBeUndefined();
    expect(s.closed).toBeUndefined();
    // odvolání vypnutý správce nezvrátí – nová zpráva o moru hlídky znovu nechce
    s.tidings = [news(3, off + 3)];
    plagueGateStep(s, off + 3);
    expect(s.stewardGuards).toBeUndefined();
  });

  it('ves zavřenou správcem bez hlídek (před Úlohou 7) převezme odpočet a po něm otevře', () => {
    const s = stewarded();
    s.closed = { since: D - 50, by: 'steward', clearSince: D - 10 };
    plagueGateStep(s, D);
    expect(s.stewardGuards).toEqual({ wanted: true, since: D - 50, clearSince: D - 10 });
    expect(s.closed).toEqual({ since: D - 50, by: 'steward' });
    const off = D - 10 + PLAGUE.reopenDays;
    plagueGateStep(s, off);
    expect(s.stewardGuards).toEqual({ wanted: false, since: off });
    plagueGateStep(s, off + 1);
    expect(s.closed).toBeUndefined();
    expect(s.stewardGuards).toBeUndefined();
    expect(s.chronicle.at(-1)).toMatchObject({
      day: off + 1,
      kind: 'village-opened',
      by: 'steward',
    });
  });
});
