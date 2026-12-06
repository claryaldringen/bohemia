import { sameCell } from '../village/people/world-grid';
import type {
  JourneyCommand,
  JourneyIntentBody,
  JourneyParty,
  JourneyState,
  LegacyJourneyState,
} from './journey-types';
import { MARCH_GRID_VERSION } from './march-grid';
import { replanLegs } from './movement';

// Převod výjezdu vojvody na výpravu (plán 2026-11-14 – Rozhodnutí 4, Review Focus 1): kontrolní body
// a záměry z doby jedné skupiny se dopočtou stejně jako před výpravami. Převádí se při čtení – krok
// (`stepJourney`) i aplikace (pohled, worker); do úložiště se nic nezapisuje zvlášť, převedený stav
// uloží další bod. Stejně se při čtení zahodí úseky bodu bez verze mřížky pochodu (plán
// 2026-11-16-dense-forest – Rozhodnutí 9).

/**
 * Stav výpravy z kontrolního bodu: nový tvar se současnou verzí mřížky pochodu beze změny (týž
 * objekt). Starší bod (jedna skupina) převede `fromLegacy`. Bod bez současné verze mřížky
 * (`marchGridVersion`) dostane hloučky bez úseků a verzi (`replanLegs` – plán 2026-11-16-dense-forest,
 * Rozhodnutí 9): úseky vedly buňkami, které jsou dnes neprůchozí; krok je spočte z uložené polohy.
 * Vstup nemění; převod je idempotentní.
 */
export function upgradeJourney(state: JourneyState | LegacyJourneyState): JourneyState {
  const current = isLegacy(state) ? fromLegacy(state) : withoutLeaderless(state);
  if (current.marchGridVersion === MARCH_GRID_VERSION) return current;
  const upgraded = { ...current, groups: current.groups.map((g) => ({ ...g })) };
  replanLegs(upgraded);
  return upgraded;
}

/**
 * Starší bod výjezdu (jedna skupina) v novém tvaru – skupina 0 s hloučkem 0, čekání (`arrivedTick`)
 * a fáze `returning` přejdou do skupiny, vojvoda dostane `leaderName` jako `name`. Skupina bez
 * živého vojvody hráče poslouchá (groups.md – Rozhodnutí plánu 12). Hlouček venku na cestě přes
 * okraj (cíl na jiné mapě – jinou trasu starý rozkaz ven neměl) dostane `crossing`, ať zastaví na
 * okraji jako dřív. Jezdec na koni (`mounted`) dostane `horse: 'ridden'` bez `horseId` – ves o koni
 * neví, kůň se vrátí s ním (plán 2026-11-14 – Úloha 3).
 */
function fromLegacy(state: LegacyJourneyState): JourneyState {
  const { phase, leaderName, members, groups, arrivedTick, ...rest } = state;
  const first = groups[0];
  const crossing =
    phase === 'out' &&
    first !== undefined &&
    !first.arrived &&
    first.goal !== null &&
    !sameCell(first.goal.cell, first.cell);
  const party: JourneyParty = {
    id: 0,
    phase: phase === 'returning' ? 'returning' : 'out',
    arrivedTick,
    ...(crossing ? { crossing: true as const } : {}),
  };
  return {
    ...rest,
    phase: phase === 'done' ? 'done' : 'out',
    leaderName,
    members: members.map((m) => ({
      ...m,
      group: 0,
      ...(m.lord ? { name: leaderName } : {}),
      ...(m.mounted ? { horse: 'ridden' as const } : {}),
    })),
    groups: groups.map((g) => ({ ...g, party: 0 })),
    parties: [party],
    nextId: 1,
  };
}

/**
 * Bod z doby, kdy skupina bez vojvody byla `leaderless` (do Úlohy A2 plánu 2026-12-06-groups) – dnes
 * stojí či jde dál a hráč ji řídí (Rozhodnutí plánu 12): značka zmizí. Bez ní týž objekt.
 */
function withoutLeaderless(state: JourneyState): JourneyState {
  const parties = state.parties as (JourneyParty & { leaderless?: true })[];
  if (!parties.some((p) => p.leaderless !== undefined)) return state;
  return {
    ...state,
    parties: parties.map((p) => {
      const copy = { ...p };
      delete copy.leaderless;
      return copy;
    }),
  };
}

/** Starší bod – bez skupin hráče (`parties`). */
function isLegacy(state: JourneyState | LegacyJourneyState): state is LegacyJourneyState {
  return !Array.isArray((state as Partial<JourneyState>).parties);
}

/** Příkaz záměru: starý záměr (rozkaz bez lidí) platí pro všechny, koho hráč řídí. */
export function commandOf(body: JourneyIntentBody): JourneyCommand {
  switch (body.kind) {
    case 'go':
    case 'cross':
    case 'home':
      return { kind: 'order', order: body };
    default:
      return body;
  }
}
