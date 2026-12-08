import { cloneData } from '../village/core/clone';
import { turnHome } from './journey-parties';
import type { JourneyGroup, JourneyMember, JourneyParty, JourneyState } from './journey-types';

// Služba svolaných ve výpravě (groups.md – 12k; Martin 8. 12. 2026: „Ano“ na návrh Clauda):
// svolaní čekají na rozkazy pána celou dobu služby (ne `JOURNEY.waitDays` jako skupina bez rozkazu)
// a pak jdou domů sami – i muži, které vazal jen poslal a pán je vzal do své skupiny.

/**
 * Krok služby v taktu (po příkazech, před čekáním – `stepJourney`): svolaný, jehož hlouček poprvé
 * stojí, dostane konec služby (`serviceDays` → `serviceUntil` = dnes + dny); svolaní, jejichž
 * služba skončila (`serviceUntil` ≤ dnes), jdou domů – celá skupina, nebo z každého hloučku spolu
 * v novém hloučku a nové skupině `serviceOver` (jako dezertéři); zbytku skupiny začne čekání znovu.
 * Skupina v boji (napadená, přidává se, útočí v běžícím boji nebo v nájezdu) boj dobojuje – domů
 * jde, až boj skončí (návrh Clauda); útok, který boj ještě nezačal, končí.
 */
export function serviceStep(s: JourneyState): void {
  const groupOf = new Map(s.groups.map((g) => [g.id, g]));
  for (const m of s.members) {
    if (m.status !== 'active' || m.serviceDays === undefined) continue;
    if (!groupOf.get(m.group)?.arrived) continue;
    m.serviceUntil = s.day + m.serviceDays;
    delete m.serviceDays;
  }
  const held = heldParties(s);
  const over = s.members.filter((m) => {
    if (m.status !== 'active' || m.serviceUntil === undefined || s.day < m.serviceUntil) {
      return false;
    }
    const party = s.parties.find((p) => p.id === groupOf.get(m.group)?.party);
    return party !== undefined && !party.serviceOver && !held.has(party.id);
  });
  if (over.length === 0) return;
  const byParty = new Map<number, JourneyMember[]>();
  for (const m of over) {
    const partyId = groupOf.get(m.group)!.party;
    byParty.set(partyId, [...(byParty.get(partyId) ?? []), m]);
  }
  for (const [partyId, people] of byParty) {
    const party = s.parties.find((p) => p.id === partyId)!;
    const rest = s.members.some(
      (m) =>
        m.status === 'active' && groupOf.get(m.group)?.party === partyId && !people.includes(m),
    );
    if (!rest) {
      // celá skupina jsou svolaní – jde domů sama (i s NPC velitelem)
      turnHome(s, party);
      party.serviceOver = true;
      continue;
    }
    leave(s, people);
    // zbytku skupiny (lidé pána) čekání začne znovu
    if (party.phase === 'out' && party.arrivedTick !== null) party.arrivedTick = s.tick;
  }
}

/** Skupina svolaných na srazu bez rozkazu čeká do konce služby, ne `JOURNEY.waitDays`. */
export function waitsForService(s: JourneyState, party: JourneyParty): boolean {
  const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
  return s.members.some(
    (m) =>
      m.status === 'active' &&
      groups.has(m.group) &&
      (m.serviceDays !== undefined || (m.serviceUntil !== undefined && s.day < m.serviceUntil)),
  );
}

/** Skupiny, které boj drží: napadené, přidávající se, v běžícím boji skupin nebo v nájezdu. */
function heldParties(s: JourneyState): Set<number> {
  const held = new Set<number>([
    ...(s.fights ?? []).flatMap((f) => f.parties),
    ...(s.raids ?? []).flatMap((r) => r.parties),
  ]);
  for (const p of s.parties) {
    if (p.engaged !== undefined || p.joining !== undefined) held.add(p.id);
  }
  return held;
}

/**
 * Svolaní `gone` odejdou ze skupiny (mutuje): z každého hloučku spolu v nové skupině
 * `serviceOver`, která jde hned domů (`turnHome` – každý do své vsi); odcházejí-li všichni živí
 * hloučku, přejde do nové skupiny celý hlouček (i s vozy), jinak odejdou v novém hloučku na stejném
 * místě.
 */
function leave(s: JourneyState, gone: readonly JourneyMember[]): void {
  const byGroup = new Map<number, JourneyMember[]>();
  for (const m of gone) byGroup.set(m.group, [...(byGroup.get(m.group) ?? []), m]);
  for (const [groupId, people] of byGroup) {
    const from = s.groups.find((g) => g.id === groupId)!;
    const party: JourneyParty = {
      id: s.nextId++,
      phase: 'returning',
      arrivedTick: null,
      serviceOver: true,
    };
    s.parties.push(party);
    const whole = !s.members.some(
      (m) => m.group === groupId && m.status === 'active' && !people.includes(m),
    );
    if (whole) from.party = party.id;
    else {
      const group: JourneyGroup = { ...cloneData(from), id: s.nextId++, party: party.id };
      s.groups.push(group);
      for (const m of people) m.group = group.id;
    }
    turnHome(s, party);
  }
}
