import { describe, expect, it } from 'vitest';
import { PLAGUE } from '../../rules';
import { D, homeVillage } from '../../trade/__tests__/market-fixtures';
import { closeVillage } from '../../disasters/village-closed';
import { newSteward } from '../steward-state';
import { plagueGateStep, plagueThreat } from '../steward-plague';
import type { PlagueNews, VillageState } from '../../types';

// Správce zavírá a otevírá ves při moru (Rozhodnutí plánu 12; Martin 4. 12. 2026 – Otázka 2: „ok“).

const NEWS: PlagueNews = { villageId: 'x', name: 'Morov', cells: 3, since: D - 2 };

function stewarded(on = true): VillageState {
  const s = homeVillage();
  s.steward = newSteward(D, on);
  return s;
}

describe('správce – zavření vsi', () => {
  it('zpráva o moru do 3 map: zavře týž den, kronika s by steward', () => {
    const s = stewarded();
    s.plagueNews = [NEWS];
    plagueGateStep(s, D);
    expect(s.closed).toEqual({ since: D, by: 'steward' });
    expect(s.chronicle.at(-1)).toMatchObject({ day: D, kind: 'village-closed', by: 'steward' });
  });

  it('mor ve vsi: zavře', () => {
    const s = stewarded();
    s.plague = { since: D, sick: {}, dead: 0 } as VillageState['plague'];
    plagueGateStep(s, D);
    expect(s.closed?.by).toBe('steward');
  });

  it('zpráva dál než 3 mapy nezavře, bez zpráv nic', () => {
    const s = stewarded();
    s.plagueNews = [{ ...NEWS, cells: PLAGUE.newsMaps + 1 }];
    plagueGateStep(s, D);
    expect(s.closed).toBeUndefined();
    expect(plagueThreat({})).toBe(false);
  });

  it('vypnutý správce nic', () => {
    const s = stewarded(false);
    s.plagueNews = [NEWS];
    plagueGateStep(s, D);
    expect(s.closed).toBeUndefined();
  });
});

describe('správce – otevření vsi', () => {
  it('otevře po 30 dnech bez zprávy a bez moru, dřív ne', () => {
    const s = stewarded();
    s.plagueNews = [NEWS];
    plagueGateStep(s, D);
    delete s.plagueNews;
    plagueGateStep(s, D + 1);
    expect(s.closed?.clearSince).toBe(D + 1);
    plagueGateStep(s, D + 1 + PLAGUE.reopenDays - 1);
    expect(s.closed).toBeDefined();
    plagueGateStep(s, D + 1 + PLAGUE.reopenDays);
    expect(s.closed).toBeUndefined();
    expect(s.chronicle.at(-1)).toMatchObject({ kind: 'village-opened', by: 'steward' });
  });

  it('nová zpráva čekání vynuluje', () => {
    const s = stewarded();
    s.plagueNews = [NEWS];
    plagueGateStep(s, D);
    delete s.plagueNews;
    plagueGateStep(s, D + 10);
    s.plagueNews = [{ ...NEWS, since: D + 20 }];
    plagueGateStep(s, D + 20);
    expect(s.closed?.clearSince).toBeUndefined();
    delete s.plagueNews;
    plagueGateStep(s, D + 21);
    plagueGateStep(s, D + 21 + PLAGUE.reopenDays - 1);
    expect(s.closed).toBeDefined();
  });

  it('ves zavřenou hráčem neotevře', () => {
    const s = stewarded();
    closeVillage(s, D - 100, 'lord');
    plagueGateStep(s, D + 200);
    expect(s.closed).toEqual({ since: D - 100, by: 'lord' });
  });

  it('ves zavřenou hráčem správce nepřepíše při zprávě o moru', () => {
    const s = stewarded();
    closeVillage(s, D - 1, 'lord');
    s.plagueNews = [NEWS];
    plagueGateStep(s, D);
    expect(s.closed?.by).toBe('lord');
  });
});
