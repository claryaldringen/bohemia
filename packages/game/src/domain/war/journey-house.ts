import type { TickContext, TickOut } from './campaign-tick';
import { dropEmpty, releaseCaptives } from './journey-captives';
import { isCaptive } from './journey-homes';
import { exitGroups } from './journey-inside';
import type { JourneyCommand, JourneyMember, JourneyParty, JourneyState } from './journey-types';
import { CAPTIVES } from './rules-war';

// Zajatec v domě věznitele – útěk a smíření (groups.md, řádky 40, 41, 50 a 51; plán
// 2026-12-08-captives-forest-herds – Úloha 8). Zajatec v domě je „ponechaný člověk“: skupině v domě
// běží čekání jako každé stojící (`JOURNEY.waitDays` od vejití), po něm se zajatci pokusí odejít domů
// – vyjdou na dveře (`captive-left`) a jdou domů sami předáním výpravě hráče své vsi (`escapee`,
// `releaseCaptives`). Zvláštní hlídka ani dosah není: hlídka je obyčejná Stráž (řádek 50) a zajatec
// je na cestě člověk cizího rodu jako každý – Stráž ho za války dostihne, neozbrojený se vzdá
// a je zase zajatcem (3 dny běží znovu). Zajatec ze zaniklé vsi neutíká. Rok ode dne zajetí v domě
// (`CAPTIVES.reconcileDays`) – smíří se: jeho ves ho ztratí (`captive-reconciled`), ves věznitele
// ho usadí v domě, kde bydlí (`captive-settled` – pohan otrok, křesťan svobodný), z výpravy zmizí.

/** Zajatec, který může jít domů – kupec bez domova (odejde ze světa) nebo zajatec živé vsi. */
function canLeave(m: JourneyMember, ctx: TickContext): boolean {
  const home = m.captive?.home;
  if (home === undefined) return false;
  return home === null || ctx.world.villageGone?.(home.villageId) !== true;
}

/**
 * Skupina `p` v domě stála `JOURNEY.waitDays` (mutuje stav; groups.md, řádek 51 – „zkouší odejít po
 * třech dnech“): její zajatci vyjdou na dveře (`exitGroups` – `captive-left`) a jdou domů sami
 * (`releaseCaptives`); zajatci ze zaniklé vsi zůstanou uvnitř. Stejně zajatci, kteří zůstali v lese
 * bez svých lidí (Úloha 10).
 */
export function leaveHouse(
  s: JourneyState,
  p: Pick<JourneyParty, 'id'>,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const groups = new Set(
    s.groups.filter((g) => g.party === p.id && g.inside !== undefined).map((g) => g.id),
  );
  const leaving = s.members.filter(
    (m) => m.status === 'active' && isCaptive(m) && groups.has(m.group) && canLeave(m, ctx),
  );
  if (leaving.length === 0) return;
  exitGroups(s, { kind: 'exit', people: [], captives: leaving.map((m) => m.ref) }, tick, ctx, out);
  releaseCaptives(s, leaving, tick, out);
}

/**
 * Smíření na začátku dne `s.day` (mutuje stav; groups.md, řádek 41; rozhodnutí plánu 10): zajatec
 * v domě, který je v zajetí `CAPTIVES.reconcileDays` dní, se smíří – jeho živá ves dostane
 * `captive-reconciled` (ztratí ho), ves domu `captive-settled` se snímkem osoby a domem (usadí ho);
 * z výpravy zmizí. Zajatec venku se smíří až v domě.
 */
export function reconcileHouseCaptives(s: JourneyState, ctx: TickContext, out: TickOut): void {
  const houses = new Map(
    s.groups.flatMap((g) => (g.inside?.kind === 'house' ? [[g.id, g.inside] as const] : [])),
  );
  const done = new Set<JourneyMember>();
  for (const m of s.members) {
    const c = m.captive;
    const house = houses.get(m.group);
    if (m.status !== 'active' || c === undefined || house === undefined) continue;
    if (c.sinceDay + CAPTIVES.reconcileDays > s.day) continue;
    // ves domu zanikla – dům není, zajatec vyjde (`settleInside`)
    if (ctx.world.villageGone?.(house.villageId) === true) continue;
    if (c.home !== null && ctx.world.villageGone?.(c.home.villageId) !== true) {
      out.events.push({
        villageId: c.home.villageId,
        day: s.day,
        ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
        body: { kind: 'captive-reconciled', prisonerId: c.prisonerId, personId: m.ref.personId },
      });
    }
    out.events.push({
      villageId: house.villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'captive-settled',
        prisonerId: c.prisonerId,
        person: structuredClone(c.person),
        dwellingId: house.dwellingId,
      },
    });
    done.add(m);
  }
  if (done.size === 0) return;
  s.members = s.members.filter((m) => !done.has(m));
  dropEmpty(s);
}

/**
 * Zajatec `prisonerId` z výpravy zmizí (`captive-out`; mutuje stav): zemřel ve své vsi (oprava
 * 9. 12. 2026 – osoba zajatce žije ve vsi zajatce, výprava o jeho smrti ví jen ze zprávy pošty),
 * nebo o něm věznitel rozhodl – poprava, prodej, výkupné či mír (Úloha 9; události vsím posílá
 * rozhodnutí, `application/prisoners.ts`).
 * Byl-li v domě, ves domu dostane `captive-left` (přestane ho vést a živit). Neznámý klíč (utekl,
 * smířil se, už zmizel) – nic.
 */
export function captiveOut(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'captive-out' }>,
  out: TickOut,
): void {
  const m = s.members.find(
    (x) => x.status === 'active' && x.captive?.prisonerId === command.prisonerId,
  );
  if (m === undefined) return;
  const inside = s.groups.find((g) => g.id === m.group)?.inside;
  if (inside?.kind === 'house') {
    out.events.push({
      villageId: inside.villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'captive-left', prisonerId: command.prisonerId },
    });
  }
  s.members = s.members.filter((x) => x !== m);
  dropEmpty(s);
}
