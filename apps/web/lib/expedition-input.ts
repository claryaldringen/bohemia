import { cleanPatrolSettings, validPatrolSettings, type ExpeditionCommand } from '@bohemia/game';
import { parseJourneyOrder } from './journey-input';
import { villageIdOf } from './village-input';

// Vstup server action výpravy (expeditions.md – Výběr a skupina; plán 2026-11-14 – Úloha 7) – jen
// tvar. Co příkaz znamená (způsobilost lidí, dosažitelnost, válka, kůň), ověřují use-casy
// `commandParty` a `musterExpedition`.

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Nejvíc lidí v jednom výběru – jako `MAX_PEOPLE` use-casu (ochrana vstupu). */
const MAX_PEOPLE = 200;

/** Id lidí: 1–200 nezáporných celých čísel bez duplicit. */
function parsePeople(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PEOPLE) return null;
  const ids: number[] = [];
  for (const id of value) {
    if (!Number.isSafeInteger(id) || (id as number) < 0) return null;
    ids.push(id as number);
  }
  return new Set(ids).size === ids.length ? ids : null;
}

/**
 * Útok na skupinu (groups.md – Rozhodnutí plánu 2 a 3): `{ kind: 'attack', target: { journeyId,
 * partyId, personId? }, force }` – id výpravy neprázdný řetězec (nejvýš 64 znaků), skupina a člověk
 * nezáporná celá čísla, `force` boolean; jinak null.
 */
function parseAttack(value: Record<string, unknown>): ExpeditionCommand | null {
  const { target, force } = value;
  if (Object.keys(value).length !== 3 || typeof force !== 'boolean' || !isRecord(target)) {
    return null;
  }
  const { journeyId, partyId, personId } = target;
  const keys = Object.keys(target).length;
  if (keys !== (personId === undefined ? 2 : 3)) return null;
  if (typeof journeyId !== 'string' || journeyId.length === 0 || journeyId.length > 64) return null;
  const id = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!id(partyId) || (personId !== undefined && !id(personId))) return null;
  return {
    kind: 'attack',
    target: { journeyId, partyId, ...(personId === undefined ? {} : { personId }) },
    force,
  };
}

/**
 * Příkaz: Jdi sem (i s mapou `cell`), Přes okraj, Domů, Osedlat, Sesednout, Útok na zvíře,
 * nastavení hlídky (`patrol` – platné `PatrolSettings` jen s poli tvaru, nebo null), Útok na
 * skupinu (`parseAttack`); jinak null.
 */
function parseCommand(value: unknown): ExpeditionCommand | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'attack') return parseAttack(value);
  if (value.kind === 'saddle' || value.kind === 'dismount' || value.kind === 'strike') {
    return Object.keys(value).length === 1 ? { kind: value.kind } : null;
  }
  if (value.kind === 'patrol') {
    if (Object.keys(value).length !== 2 || !('settings' in value)) return null;
    if (value.settings === null) return { kind: 'patrol', settings: null };
    return validPatrolSettings(value.settings)
      ? { kind: 'patrol', settings: cleanPatrolSettings(value.settings) }
      : null;
  }
  if (value.kind === 'go' && 'cell' in value) {
    const { cell, ...rest } = value;
    const order = parseJourneyOrder(rest);
    if (order?.kind !== 'go' || !isRecord(cell) || Object.keys(cell).length !== 2) return null;
    if (!Number.isSafeInteger(cell.x) || !Number.isSafeInteger(cell.y)) return null;
    return {
      kind: 'order',
      order: { ...order, cell: { x: cell.x as number, y: cell.y as number } },
    };
  }
  const order = parseJourneyOrder(value);
  return order ? { kind: 'order', order } : null;
}

/**
 * `{ villageId, people, command }` – příkaz vybraným lidem vsi. `command` je rozkaz jako
 * u `parseJourneyOrder` (`go` smí mít navíc `cell`), `{ kind: 'saddle' | 'dismount' | 'strike' }`,
 * `{ kind: 'patrol', settings }` (patrols.md – Co hráč vidí), nebo Útok na skupinu (`attack`).
 */
export function parseExpeditionInput(
  raw: unknown,
): { villageId: string; people: number[]; command: ExpeditionCommand } | null {
  if (!isRecord(raw) || Object.keys(raw).length !== 3) return null;
  const villageId = villageIdOf(raw);
  const people = parsePeople(raw.people);
  const command = parseCommand(raw.command);
  return villageId !== null && people !== null && command !== null
    ? { villageId, people, command }
    : null;
}
