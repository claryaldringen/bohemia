import { describe, expect, it } from 'vitest';
import { DAY_WORK_ORDER } from '../../rules';
import { type DayTask } from '../simulate-plan';
import { dayTaskOrder, dayWorkGroup, plantingOrder } from '../simulate-work';

// Vinobraní a péče o vinici v pořadí práce dne (wine.md – Práce a úroda; Martin 3. 12. 2026:
// napřed vinobraní, pak setí ozimu – „ano“; plán vína, Rozhodnutí plánu, bod 3): vinobraní hned
// za jablky (před pletím, výmlatem na osivo a setím ozimu), péče hned za péčí o sad.

const task = (name: DayTask['name'], end: number, extra: Partial<DayTask> = {}): DayTask => ({
  name,
  remaining: 10,
  end,
  tie: 1,
  rank: 0,
  ...extra,
});

describe('pořadí práce dne – vinice', () => {
  const reap = task('harvest', 9, { rank: 4 });
  const apples = task('orchard-harvest', 10, { tie: 0 });
  const vintage = task('vintage', 10, { tie: 0 });
  const weed = task('weed', 9);
  const seedThresh = task('thresh', 10, {
    rank: 30,
    thresh: { crop: 'winter', remaining: 1, floor: 1, end: 10, overdue: false, seed: true },
  });
  const plough = task('plough', 10, { rank: -0.5 });
  const sow = task('sow', 10, { rank: 2 });
  const orchardCare = task('orchard-care', 8, { tie: 2 });
  const vineCare = task('vine-care', 8, { tie: 2 });
  const watch = task('watch', Infinity, { tie: 4, rank: 2 });

  it('vinobraní je skupina grapes, péče vine-care', () => {
    expect(dayWorkGroup(vintage)).toBe('grapes');
    expect(dayWorkGroup(vineCare)).toBe('vine-care');
    expect(DAY_WORK_ORDER.indexOf('grapes')).toBe(DAY_WORK_ORDER.indexOf('apples') + 1);
    expect(DAY_WORK_ORDER.indexOf('vine-care')).toBe(DAY_WORK_ORDER.indexOf('orchard-care') + 1);
  });

  it('v září napřed žeň obilí, pak jablka, vinobraní, pletí, výmlat na osivo, orba a setí ozimu', () => {
    const ordered = [reap, apples, vintage, weed, seedThresh, plough, sow, orchardCare, vineCare];
    expect([...ordered].reverse().sort(dayTaskOrder)).toEqual(ordered);
    expect([sow, vintage, reap].sort(dayTaskOrder)).toEqual([reap, vintage, sow]);
  });

  it('péče o vinici až za pletím, setím a péčí o sad, před hlídkou polí', () => {
    const ordered = [weed, sow, orchardCare, vineCare, watch];
    expect([...ordered].reverse().sort(dayTaskOrder)).toEqual(ordered);
  });

  it('výsadba jde za vinobraním a před péčí o vinici (slot výsadby za přípravou půdy)', () => {
    const planting = plantingOrder([vineCare, sow, vintage], 1);
    expect(planting).toEqual({ manDays: 1, order: [1, 2, 0], slot: 2 });
  });

  it('pořadí ostatních skupin beze změny', () => {
    expect(
      DAY_WORK_ORDER.filter((g) => g !== 'grapes' && g !== 'vine-care' && g !== 'locusts'),
    ).toEqual([
      'food-thresh',
      'grain-harvest',
      'flax-harvest',
      'hay',
      'aftermath',
      'slaughter',
      'apples',
      'weeding',
      'seed-thresh',
      'tillage',
      'orchard-care',
      'watch',
      'thresh',
      'grain-pit',
      'herding',
    ]);
  });
});

// Líhně sarančat (disasters.md – Sarančata, Líhně; plán 2026-12-04-plagues.md – Úloha 12): vlastní
// skupina `locusts` před všemi ostatními úlohami dne.
describe('pořadí práce dne – líhně sarančat', () => {
  it('vybíjení líhní je skupina locusts, první v pořadí', () => {
    const hatch = task('locust-hatch', Infinity, { tie: 0 });
    expect(dayWorkGroup(hatch)).toBe('locusts');
    expect(DAY_WORK_ORDER[0]).toBe('locusts');
    const urgent = task('thresh', 1, {
      tie: 0,
      thresh: { crop: 'winter', remaining: 1, floor: 1, end: 1, overdue: false, urgent: true },
    });
    const ordered = [hatch, urgent, task('harvest', 1), task('weed', 1), task('plough', 1)];
    expect([...ordered].reverse().sort(dayTaskOrder)[0]).toBe(hatch);
  });
});
