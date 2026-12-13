import { describe, expect, it } from 'vitest';
import { commandParty, musterExpedition, type ExpeditionCommand } from '../expedition';
import type { VillageState } from '../../domain/village/types';
import { OUTSIDE, edit, input, setup, type World } from './expedition-settle-world';
import type { InMemoryVillages } from './in-memory-villages';

// Odzbrojit a Vejít neozbrojených (plán Dobytí vsi, fáze 1 – Úloha 5; village-conquest.md – Odzbrojit
// a nastěhovat se): Odzbrojit jde všude (předletové rozhodnutí N3), Vejít neozbrojených do obydlí
// vsi rodu chce jen volné místo (Martin 13. 12. 2026) – jinak `house-full`.

const ENTER = (villageId: string): ExpeditionCommand => ({
  kind: 'enter',
  target: { villageId, dwellingId: OUTSIDE },
});

/** Příkaz jako ve hře: nejdřív členům výpravy, jdou-li s nimi lidé ze vsi, pod zámkem `musterExpedition`. */
async function verdict(w: World, command: ExpeditionCommand, people: number[]): Promise<unknown> {
  const asked = input(w, command, people);
  const first = await commandParty(w.deps, asked);
  const r =
    !first.ok && first.reason === 'recruits' ? await musterExpedition(w.deps, asked) : first;
  return r.ok ? { ok: true } : { ok: false, reason: r.reason };
}

describe('commandParty – Odzbrojit', () => {
  it('ozbrojení muži výpravy – záměr disarm s jejich čísly, kdekoli na mapě', async () => {
    const w = await setup();
    expect(await verdict(w, { kind: 'disarm' }, [20, 22])).toEqual({ ok: true });
    expect(w.journeys.intents.at(-1)!.body).toEqual({ kind: 'disarm', people: [20, 22] });
  });

  it('bez ozbrojených – nobody (lidé ze vsi, už odzbrojení)', async () => {
    const w = await setup();
    expect(await verdict(w, { kind: 'disarm' }, [21])).toEqual({ ok: false, reason: 'nobody' });
    edit(w, (s) => {
      for (const m of s.members) m.disarmed = true;
    });
    expect(await verdict(w, { kind: 'disarm' }, [20, 22])).toEqual({
      ok: false,
      reason: 'nobody',
    });
  });
});

describe('commandParty – Vejít neozbrojených do obydlí vsi rodu', () => {
  it('neozbrojená vesničanka jde do obydlí své vsi, je-li místo', async () => {
    const w = await setup();
    expect(await verdict(w, ENTER(w.homeId), [21])).toEqual({ ok: true });
    expect(w.journeys.intents.at(-1)!.body).toMatchObject({
      kind: 'enter',
      target: { kind: 'house', villageId: w.homeId, dwellingId: OUTSIDE },
      recruits: [expect.objectContaining({ ref: { villageId: w.homeId, personId: 21 } })],
    });
  });

  it('plné obydlí – house-full', async () => {
    const w = await setup(true);
    expect(await verdict(w, ENTER(w.homeId), [21])).toEqual({ ok: false, reason: 'house-full' });
  });

  it('odzbrojení členové výpravy: místo ověří stejně jako krok (nastěhovaní, které ves nezapsala)', async () => {
    const w = await setup();
    edit(w, (s) => {
      for (const m of s.members) m.disarmed = true;
    });
    expect(await verdict(w, ENTER(w.homeId), [20, 22])).toEqual({ ok: true });
    edit(w, (s) => {
      s.movedIn = [{ villageId: w.homeId, dwellingId: OUTSIDE, untilDay: 10 ** 7, people: 2 }];
    });
    expect(await verdict(w, ENTER(w.homeId), [20, 22])).toEqual({
      ok: false,
      reason: 'house-full',
    });
  });

  it('ozbrojení muži do vlastního obydlí jdou i do plného (vejde se, kolik se vejde)', async () => {
    const w = await setup(true);
    expect(await verdict(w, ENTER(w.homeId), [20, 22])).toEqual({ ok: true });
  });
});

describe('závěrečná recenze – ověření jako krok', () => {
  /** Upraví stav Lhoty v paměti (bez verze – jen pro ověření příkazu). */
  const editVillage = (w: World, change: (s: VillageState) => void): void => {
    const villages = w.deps.villages as InMemoryVillages;
    change(villages.records.get(w.homeId)!.state);
  };

  it('Odzbrojit lidí uvnitř obydlí – nobody, v boji – engaged (Minor 2)', async () => {
    const w = await setup();
    edit(w, (s) => {
      for (const g of s.groups) {
        g.inside = {
          kind: 'house',
          villageId: w.homeId,
          dwellingId: OUTSIDE,
          door: { ...g.pos },
          enteredTick: s.tick,
        };
      }
    });
    expect(await verdict(w, { kind: 'disarm' }, [20, 22])).toEqual({ ok: false, reason: 'nobody' });
    const v = await setup();
    edit(v, (s) => {
      for (const p of s.parties) p.engaged = { fightId: 'f1' } as never;
    });
    expect(await verdict(v, { kind: 'disarm' }, [20, 22])).toEqual({
      ok: false,
      reason: 'engaged',
    });
  });

  it('opuštěné obydlí – Vejít neozbrojených no-house (I2)', async () => {
    const w = await setup();
    edit(w, (s) => {
      for (const m of s.members) m.disarmed = true;
    });
    editVillage(w, (s) => {
      s.dwellings.find((d) => d.id === OUTSIDE)!.disusedDay = 1;
    });
    expect(await verdict(w, ENTER(w.homeId), [20, 22])).toEqual({ ok: false, reason: 'no-house' });
  });

  it('člověk z vsi jiného rodu než výprava se nenastěhuje – nobody (C3)', async () => {
    const w = await setup();
    edit(w, (s) => {
      for (const m of s.members) m.disarmed = true;
      s.houseId = 'jiny-rod';
    });
    expect(await verdict(w, ENTER(w.homeId), [20, 22])).toEqual({ ok: false, reason: 'nobody' });
  });

  it('uprchlý zajatec se nenastěhuje – nobody (I1)', async () => {
    const w = await setup();
    edit(w, (s) => {
      for (const m of s.members) {
        m.disarmed = true;
        m.escapee = 'pr1';
      }
    });
    expect(await verdict(w, ENTER(w.homeId), [20, 22])).toEqual({ ok: false, reason: 'nobody' });
  });

  it('žena vojvody ze dvorce nevyjde jen stát u dveří – nobody (Minor 3)', async () => {
    const w = await setup();
    expect(await verdict(w, ENTER(w.homeId), [11])).toEqual({ ok: false, reason: 'nobody' });
  });

  it('samí zajatci vejdou do plného vlastního obydlí jako dřív – nejsou osadníci, místo se jim nepočítá', async () => {
    const w = await setup(true);
    edit(w, (st) => {
      const group = { ...structuredClone(st.groups[0]!), id: 50, party: 9 };
      st.groups.push(group);
      st.parties.push({ ...structuredClone(st.parties[0]!), id: 9 });
      for (const personId of [40, 41]) {
        st.members.push({
          ...structuredClone(st.members[0]!),
          ref: { villageId: 'v-brod', personId },
          group: 50,
          female: true,
          captive: {
            prisonerId: `journey:jny-1:v-brod:${personId}`,
            home: null,
            captorVillageId: w.homeId,
            sinceDay: 1,
            person: structuredClone(st.members[0]!.captive?.person ?? ({} as never)),
          },
        });
      }
    });
    const asked = {
      ...input(w, ENTER(w.homeId), []),
      captives: [
        { villageId: 'v-brod', personId: 40 },
        { villageId: 'v-brod', personId: 41 },
      ],
    };
    expect(await commandParty(w.deps, asked)).toMatchObject({ ok: true });
    expect(w.journeys.intents.at(-1)!.body).toMatchObject({
      kind: 'enter',
      target: { kind: 'house' },
      captives: [expect.anything(), expect.anything()],
    });
  });
});
