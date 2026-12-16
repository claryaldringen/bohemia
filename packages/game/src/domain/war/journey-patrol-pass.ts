import { sameCell, type GridCell } from '../village/people/world-grid';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import type { MoverCrossing } from './war-types';
import { partyLeader } from './journey-parties';
import type { JourneyGroup, JourneyParty, JourneyState } from './journey-types';
import { noteErrand } from './journey-return';
import type { Pos } from './march-grid';
import { patrolPasses, patrolVerdict, type PatrolPass } from './patrol-encounter';
import { tollPlaceOf, type PatrolPoint } from './patrol-types';
import { edgeCrossing } from './world-route';

// Výprava pěšky u hlídky (docs/design/patrols.md – Pravidla 5 a 6, Rozhodnutí plánu 8; plán
// 2026-12-05-patrols – Úloha 11). Po kroku hloučku (`moveGroups`) se jeho cesta za takt – úsečka od
// místa před krokem k místu po něm, při přechodu okrajem na obou mapách – porovná s hlídkami mapy
// (`CampaignWorld.patrolsOn`, registr). Hlídka, do jejíhož dohledu hlouček vstoupí v blokovaném
// směru, chce mýto (cizí) nebo ho nepustí (vlastní lidé bez průchodu). Mýto platí ves z mincí, má-li
// jich dost; jinak hlouček zůstane, kde stál před krokem – na posledním místě mimo dohled. Krok
// hloučku za takt je kratší než 2 m, takže úsečka místo lomené cesty úseku nic nemění. Hlídky
// vlastní výpravy se nepočítají. Jen det-math.

/** Co krok hloučku mění a co se při zastavení vrátí (`stepMover`, `retraceCrossings`). */
export interface StepStart {
  cell: GridCell;
  pos: Pos;
  route: GridCell[];
  stuckDay?: number;
  crossings?: MoverCrossing[];
  retrace?: true;
}

/** Místo hloučku před krokem – kopie polí, která krok mění (trasa a paměť cesty po prvcích). */
export function stepStart(g: JourneyGroup): StepStart {
  return {
    cell: g.cell,
    pos: g.pos,
    route: [...g.route],
    ...(g.stuckDay === undefined ? {} : { stuckDay: g.stuckDay }),
    ...(g.crossings ? { crossings: [...g.crossings] } : {}),
    ...(g.retrace ? { retrace: true as const } : {}),
  };
}

/**
 * Výsledek kroku u hlídek: `pass` – krok platí (zaplatil, nebo nikoho nepotkal); `held` – hlouček
 * stojí na místě před krokem a další den to zkusí znovu (`patrolHeld`); `stopped` – cizí venku bez
 * mincí: stojí jako po dojetí (volající ho zastaví, po `waitDays` jde domů).
 */
export type PatrolStep = 'pass' | 'held' | 'stopped';

/**
 * Hlouček `g` skupiny `party` udělal krok z `start` (mutuje stav i `out`; patrols.md – Rozhodnutí
 * plánu 8): hlídky mapy (bez hlídek vlastní výpravy), které cesta kroku potká (`patrolPasses`)
 * a kterým hlouček nezaplatil (`paidPatrols`), rozhodnou (`patrolVerdict` – poutník domovské vsi).
 * Zastaví-li ho některá (`blocked` – vlastní lidé), nebo nemá-li ves na součet poplatků mince
 * (`homeCoins`), krok se vrátí (`start`, úsek se spočte znovu) – venku bez mincí `stopped`, jinak
 * `held` s dnešním dnem; poprvé upozornění `patrol-stopped` s vůdcem hloučku. Jinak zaplatí všem
 * najednou: domov `toll-spent`, ves hlídky `toll-paid` (`key` `journey:<id>`), `tollSpent` dne.
 * Zaplaceno zůstane hlídkám, které cesta kroku ještě potkala (z dohledu neodešel), a nově
 * zaplaceným. Svět bez hlídek (`patrolsOn` chybí) – `pass` beze změny stavu.
 */
export function patrolStep(
  s: JourneyState,
  g: JourneyGroup,
  party: JourneyParty,
  start: StepStart,
  ctx: TickContext,
  out: TickOut,
): PatrolStep {
  const on = ctx.world.patrolsOn;
  if (on === undefined) return 'pass';
  const passes: PatrolPass[] = [];
  for (const leg of stepPaths(start, g)) {
    const points = on(leg.cell);
    if (points === null) throw new MissingData([{ ...leg.cell }], []);
    const others = points.filter((p) => p.journeyId !== s.id);
    if (others.length > 0) passes.push(...patrolPasses(others, leg.cell, leg.path));
  }
  if (passes.length === 0 && g.paidPatrols === undefined && g.patrolHeld === undefined) {
    return 'pass';
  }
  const paid = new Set(g.paidPatrols ?? []);
  const fees: { point: PatrolPoint; coins: number }[] = [];
  let blocked = false;
  for (const pass of passes) {
    if (paid.has(pass.point.key)) continue;
    const verdict = patrolVerdict(pass, s.home.villageId);
    if (verdict.kind === 'blocked') blocked = true;
    else if (verdict.kind === 'fee') fees.push({ point: pass.point, coins: verdict.coins });
  }
  const due = fees.reduce((sum, f) => sum + f.coins, 0);
  if (blocked || (due > 0 && due > homeCoins(s, ctx))) {
    return holdGroup(
      s,
      g,
      party,
      start,
      !blocked && party.phase === 'out',
      blocked ? 'blocked' : 'toll',
      out,
    );
  }
  if (due > 0) payTolls(s, g, fees, out);
  const near = new Set(passes.map((p) => p.point.key));
  const keep = [...[...paid].filter((key) => near.has(key)), ...fees.map((f) => f.point.key)];
  if (keep.length > 0) g.paidPatrols = keep;
  else delete g.paidPatrols;
  if (g.patrolHeld !== undefined) {
    // zastavený hlouček prošel – skupina zase jde (čekání `waitDays` začne až v cíli)
    delete g.patrolHeld;
    if (party.phase === 'out') party.arrivedTick = null;
  }
  return 'pass';
}

/**
 * Cesta kroku po mapách: na téže mapě úsečka od `start` k místu po kroku; po přechodu okrajem
 * na staré mapě k místu na jejím okraji (`edgeCrossing` zpět) a na nové táž úsečka posunutá tak,
 * aby končila v místě vstupu (směr k cíli směru hlídky se pozná i u okraje).
 */
function stepPaths(start: StepStart, g: JourneyGroup): { cell: GridCell; path: Pos[] }[] {
  if (sameCell(start.cell, g.cell)) return [{ cell: g.cell, path: [start.pos, g.pos] }];
  const edge = edgeCrossing(g.cell, start.cell, g.pos);
  const behind = { x: g.pos.x - (edge.x - start.pos.x), z: g.pos.z - (edge.z - start.pos.z) };
  return [
    { cell: start.cell, path: [start.pos, edge] },
    { cell: g.cell, path: [behind, g.pos] },
  ];
}

/**
 * Mince domovské vsi pro mýto: celé kusy ze stavu vsi dne `s.day` bez mýta, které výprava zaplatila
 * dnes (`tollSpent` – ves ho započte až zápisem schránky). Zaniklá ves – žádné; ves bez spočteného
 * dne takt zastaví (`MissingData`).
 */
function homeCoins(s: JourneyState, ctx: TickContext): number {
  const home = s.home.villageId;
  const village = ctx.world.villageAt(home, s.day);
  if (village === null) {
    if (ctx.world.villageGone?.(home)) return 0;
    throw new MissingData([], [home]);
  }
  const spent = s.tollSpent?.day === s.day ? s.tollSpent.coins : 0;
  return Math.floor(village.coins ?? 0) - spent;
}

/**
 * Zaplatí hlídkám `fees` (mutuje stav a `out`): zápis domovu `toll-spent` s `to` (vsi hlídky pošle
 * `toll-paid` domovská ves, až mince zapíše – jen skutečně ubrané), `tollSpent` dne.
 */
function payTolls(
  s: JourneyState,
  g: JourneyGroup,
  fees: readonly { point: PatrolPoint; coins: number }[],
  out: TickOut,
): void {
  const today = s.tollSpent?.day === s.day ? s.tollSpent.coins : 0;
  s.tollSpent = { day: s.day, coins: today + fees.reduce((sum, f) => sum + f.coins, 0) };
  for (const { point, coins } of fees) {
    const ref = `journey:${s.id}:${s.tick}`;
    // mince vsi hlídky pošle domovská ves sama, až je zapíše (`tollSpent` – jen skutečně ubrané)
    out.events.push({
      villageId: s.home.villageId,
      day: s.day,
      ref: `${ref}:spent:${g.id}:${point.key}`,
      body: {
        kind: 'toll-spent',
        key: point.key,
        coins,
        to: {
          villageId: point.homeVillageId,
          ref: `${ref}:paid:${g.id}:${point.key}`,
          key: `journey:${s.id}`,
          at: tollPlaceOf(point),
        },
      },
    });
  }
}

/**
 * Hlídka hlouček nepustila: krok se vrátí (`start`, úsek se spočte znovu). Venku bez mincí
 * (`stays`) `stopped`, jinak `held` s dnešním dnem. Upozornění jen při prvním zastavení (`held`
 * opakované každý den ho nepíše).
 */
function holdGroup(
  s: JourneyState,
  g: JourneyGroup,
  party: JourneyParty,
  start: StepStart,
  stays: boolean,
  reason: 'blocked' | 'toll',
  out: TickOut,
): PatrolStep {
  const first = g.patrolHeld === undefined;
  g.cell = start.cell;
  g.pos = start.pos;
  g.route = start.route;
  g.leg = null;
  if (start.stuckDay === undefined) delete g.stuckDay;
  else g.stuckDay = start.stuckDay;
  if (start.crossings) g.crossings = start.crossings;
  else delete g.crossings;
  if (start.retrace) g.retrace = true;
  else delete g.retrace;
  if (stays) delete g.patrolHeld;
  else g.patrolHeld = s.day;
  if (first) stoppedNotice(s, g, party, reason, out);
  return stays ? 'stopped' : 'held';
}

/** „Hlídka nepustila {vůdce} dál.“ – vůdce hloučku (`partyLeader` živých), bez vojvody skupiny bez jména. */
function stoppedNotice(
  s: JourneyState,
  g: JourneyGroup,
  party: JourneyParty,
  reason: 'blocked' | 'toll',
  out: TickOut,
): void {
  const living = s.members.filter((m) => m.group === g.id && m.status === 'active');
  const leader = partyLeader(living);
  noteErrand(s, party.id, 'patrol');
  out.notices.push({
    playerId: s.playerId,
    kind: 'patrol-stopped',
    payload: {
      journeyId: s.id,
      ...(leader?.name === undefined ? {} : { leader: leader.name }),
      ...(leader?.female ? { female: true } : {}),
      // proč: hlídka cestu zakázala (`blocked`), nebo skupina nemá na mýto (`toll`)
      reason,
    },
    gameDay: s.day,
  });
}
