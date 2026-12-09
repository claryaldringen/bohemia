import { describe, expect, it } from 'vitest';
import { applyCaptiveHoused } from '../../../war/captives';
import { woundDeathsDay } from '../../../war/raid-apply';
import { applyInboxDay } from '../../core/inbox';
import type { Person, VillageMail } from '../../types';
import { DAY, YEAR, kin, village } from '../../__tests__/kin-fixtures';
import { populationDay } from '../population';

// Zajatec zemřel ve své vsi (oprava 9. 12. 2026 – plán 2026-12-08-captives-forest-herds, Úloha 8):
// osoba zajatce žije ve vsi zajatce jako nepřítomná (`away` zajetí); zemře-li tam (stářím, hladem,
// na rány), ves pošle zprávu vsi věznitele (`captive-died` v odchozí schránce) – pošta ji doručí
// i výpravě věznitele, ves věznitele zajatce přestane vést a živit.

const PRISONER = 'journey:j1:brod:5';

function captive(id: number): Person {
  return {
    ...kin({ id, age: 30, sex: 'female' }),
    away: { kind: 'captive', hostVillageId: 'lhota', refId: PRISONER },
  };
}

const died = (day: number): VillageMail => ({
  villageId: 'lhota',
  day,
  ref: `captive-died:${PRISONER}`,
  body: { kind: 'captive-died', prisonerId: PRISONER },
});

describe('zajatec zemřel ve své vsi – zpráva vsi věznitele', () => {
  it('hladem: odchozí schránka captive-died pro ves věznitele; jiní zemřelí nic', () => {
    const s = village([kin({ id: 1, age: 30, sex: 'male' }), captive(5)]);
    s.starvationDays = 100_000;
    populationDay(s, DAY, 0);
    expect(s.people).toEqual([]);
    expect(s.outbox).toEqual([died(DAY)]);
  });

  it('na rány: táž zpráva', () => {
    const s = village([kin({ id: 1, age: 30, sex: 'male' }), captive(5)]);
    s.people[1]!.woundDeathDay = DAY;
    woundDeathsDay(s, DAY);
    expect(s.people.map((p) => p.id)).toEqual([1]);
    expect(s.outbox).toEqual([died(DAY)]);
  });

  it('nepřítomný jinak než v zajetí (výjezd) – žádná zpráva', () => {
    const s = village([kin({ id: 1, age: 30, sex: 'male' }), captive(5)]);
    s.people[1]!.away = { kind: 'journey', refId: 'j9' };
    s.starvationDays = 100_000;
    populationDay(s, DAY, 0);
    expect(s.outbox).toBeUndefined();
  });
});

describe('captive-died ve vsi věznitele', () => {
  it('zajatec v domě i jeho host zmizí; opakování nic', () => {
    const s = village([kin({ id: 1, age: 30, sex: 'male' })]);
    applyCaptiveHoused(s, DAY, {
      prisonerId: PRISONER,
      journeyId: 'j1',
      dwellingId: 1,
      ref: { villageId: 'brod', personId: 5 },
      bornDay: DAY - 30 * YEAR,
      sinceDay: DAY - 5,
    });
    const event = { id: 'e1', villageId: 'lhota', day: DAY, seq: 1, body: died(DAY).body };
    applyInboxDay(s, DAY, [event, { ...event, id: 'e2', seq: 2 }]);
    expect(s.prisoners).toBeUndefined();
    expect(s.guests).toBeUndefined();
  });
});
