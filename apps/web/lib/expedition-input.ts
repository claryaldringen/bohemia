import {
  cleanPatrolSettings,
  cleanTake,
  validPatrolSettings,
  validTradeOrder,
  type ExpeditionCommand,
  type HerdSpecies,
  type PersonRef,
} from '@bohemia/game';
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
 * Zajatci (Úloha 6 plánu 2026-12-08-captives-forest-herds): 1–200 dvojic `{ villageId, personId }`
 * (neprázdné id vsi nejvýš 64 znaků, nezáporné celé číslo, nic navíc) bez duplicit; jinak null.
 */
function parseCaptives(value: unknown): PersonRef[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_PEOPLE) return null;
  const out: PersonRef[] = [];
  for (const item of value) {
    const ref = parseRef(item);
    if (ref === null) return null;
    out.push(ref);
  }
  const keys = new Set(out.map((r) => `${r.villageId}:${r.personId}`));
  return keys.size === out.length ? out : null;
}

/** Člověk `{ villageId, personId }` – zajatec (ves a číslo); jinak null. */
function parseRef(value: unknown): PersonRef | null {
  if (!isRecord(value) || Object.keys(value).length !== 2) return null;
  const { villageId, personId } = value;
  if (typeof villageId !== 'string' || villageId.length === 0 || villageId.length > 64) return null;
  if (!Number.isSafeInteger(personId) || (personId as number) < 0) return null;
  return { villageId, personId: personId as number };
}

/** Nejvíc kusů dobytka v jednom výběru – jako `MAX_ANIMALS` use-casu (ochrana vstupu). */
const MAX_ANIMALS = 2000;

/**
 * Kusy dobytka výpravy (Úloha 15 plánu 2026-12-08-captives-forest-herds): 0–2000 nezáporných celých
 * čísel bez duplicit (prázdné – lidé jdou bez kusů); jinak null.
 */
function parseAnimals(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length > MAX_ANIMALS) return null;
  const ids: number[] = [];
  for (const id of value) {
    if (!Number.isSafeInteger(id) || (id as number) < 0) return null;
    ids.push(id as number);
  }
  return new Set(ids).size === ids.length ? ids : null;
}

const HERD_SPECIES: ReadonlySet<string> = new Set(['sheep', 'goat', 'pig', 'cow']);

/** Kusy dobytka vsi po druzích (Úloha 15): druh ovce, koza, prase či kráva, 1–2000 kusů; jinak null. */
function parseVillageAnimals(value: unknown): Partial<Record<HerdSpecies, number>> | null {
  if (!isRecord(value)) return null;
  const out: Partial<Record<HerdSpecies, number>> = {};
  for (const [sp, n] of Object.entries(value)) {
    if (!HERD_SPECIES.has(sp) || !Number.isSafeInteger(n)) return null;
    if ((n as number) < 1 || (n as number) > MAX_ANIMALS) return null;
    out[sp as HerdSpecies] = n as number;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** Nejvíc vozů v jednom výběru – jako `MAX_CARTS` use-casu (ochrana vstupu). */
const MAX_CARTS = 50;

/** Id vozů vsi (Úloha B2 – vozy s jídlem): 1–50 nezáporných celých čísel bez duplicit. */
function parseCarts(value: unknown): number[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_CARTS) return null;
  if (!value.every((id) => Number.isSafeInteger(id) && (id as number) >= 0)) return null;
  const ids = value as number[];
  return new Set(ids).size === ids.length ? ids : null;
}

/**
 * Útok na skupinu (groups.md – Rozhodnutí plánu 2 a 3): `{ kind: 'attack', target: { journeyId,
 * partyId, personId? }, force }` – id výpravy neprázdný řetězec (nejvýš 64 znaků), skupina a člověk
 * nezáporná celá čísla, `force` boolean; nebo Útok na ves `target: { villageId, personId? }`, na
 * karavanu kupců `target: { caravanKey }`, na most vsi `target: { villageId, bridgeId }`, na
 * dřevěnou stavbu `target: { villageId, dwellingId, burn? }`, nebo na kostel `target: { villageId,
 * churchId, burn? }` (`burn: true` – Útok s Ctrl rovnou zapálí); jinak null.
 */
function parseAttack(value: Record<string, unknown>): ExpeditionCommand | null {
  const { target, force } = value;
  if (Object.keys(value).length !== 3 || typeof force !== 'boolean' || !isRecord(target)) {
    return null;
  }
  const id = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  // Útok na vlastního zajatce (Úloha 6 plánu 2026-12-08-captives-forest-herds): `{ captive: { villageId,
  // personId } }`, nic navíc
  if ('captive' in target) {
    const captive = Object.keys(target).length === 1 ? parseRef(target.captive) : null;
    return captive === null ? null : { kind: 'attack', target: { captive }, force };
  }
  // Útok na karavanu kupců (Úloha B14): `{ caravanKey }` – neprázdný klíč (nejvýš 64 znaků), nic navíc
  if ('caravanKey' in target) {
    const { caravanKey } = target;
    if (Object.keys(target).length !== 1 || typeof caravanKey !== 'string') return null;
    if (caravanKey.length === 0 || caravanKey.length > 64) return null;
    return { kind: 'attack', target: { caravanKey }, force };
  }
  // Útok na most (bridges.md – Zničení ve válce): `{ villageId, bridgeId }` – neprázdné id vsi
  // (nejvýš 64 znaků), most nezáporné celé číslo, nic navíc
  if ('bridgeId' in target) {
    const { villageId, bridgeId } = target;
    if (Object.keys(target).length !== 2 || typeof villageId !== 'string' || !id(bridgeId)) {
      return null;
    }
    if (villageId.length === 0 || villageId.length > 64) return null;
    return { kind: 'attack', target: { villageId, bridgeId }, force };
  }
  // Útok na kostel (plán Dobývání budov – Úloha 3): `{ villageId, churchId, burn? }` – jako most,
  // kostel nezáporné celé číslo, `burn` jen `true` (Útok s Ctrl), nic navíc
  if ('churchId' in target) {
    const { villageId, churchId, burn } = target;
    if (Object.keys(target).length !== (burn === undefined ? 2 : 3)) return null;
    if (typeof villageId !== 'string' || !id(churchId) || (burn !== undefined && burn !== true)) {
      return null;
    }
    if (villageId.length === 0 || villageId.length > 64) return null;
    return {
      kind: 'attack',
      target: { villageId, churchId, ...(burn === true ? { burn } : {}) },
      force,
    };
  }
  // Útok na dřevěnou stavbu (plán 2026-12-10-wooden-fire): `{ villageId, structure }` – úsek či
  // brána s `fortificationId` a `segment`, ohrada, modla a svatyně s `id`, nic navíc
  if ('structure' in target) {
    const { villageId, structure } = target;
    if (Object.keys(target).length !== 2 || typeof villageId !== 'string') return null;
    if (villageId.length === 0 || villageId.length > 64 || !isRecord(structure)) return null;
    const kind = structure.structure;
    if (kind === 'section' || kind === 'gate') {
      const { fortificationId, segment } = structure;
      if (Object.keys(structure).length !== 3 || !id(fortificationId) || !id(segment)) return null;
      return {
        kind: 'attack',
        target: { villageId, structure: { structure: kind, fortificationId, segment } },
        force,
      };
    }
    if (
      (kind === 'pen' || kind === 'idol' || kind === 'shrine') &&
      Object.keys(structure).length === 2 &&
      id(structure.id)
    ) {
      return {
        kind: 'attack',
        target: { villageId, structure: { structure: kind, id: structure.id } },
        force,
      };
    }
    return null;
  }
  // Útok na stavbu (groups.md – 31–35): `{ villageId, dwellingId, burn? }` – jako most, obydlí
  // nezáporné celé číslo, `burn` jen `true` (Útok s Ctrl), nic navíc
  if ('dwellingId' in target) {
    const { villageId, dwellingId, burn } = target;
    if (Object.keys(target).length !== (burn === undefined ? 2 : 3)) return null;
    if (typeof villageId !== 'string' || !id(dwellingId) || (burn !== undefined && burn !== true)) {
      return null;
    }
    if (villageId.length === 0 || villageId.length > 64) return null;
    return {
      kind: 'attack',
      target: { villageId, dwellingId, ...(burn === true ? { burn } : {}) },
      force,
    };
  }
  // Útok na ves (Úloha B4b): `{ villageId, personId? }` – neprázdné id vsi (nejvýš 64 znaků),
  // vesničan v boji nájezdu (řízení mužů v nájezdu) nezáporné celé číslo, nic navíc
  if ('villageId' in target) {
    const { villageId, personId } = target;
    if (Object.keys(target).length !== (personId === undefined ? 1 : 2)) return null;
    if (typeof villageId !== 'string' || (personId !== undefined && !id(personId))) return null;
    if (villageId.length === 0 || villageId.length > 64) return null;
    return {
      kind: 'attack',
      target: { villageId, ...(personId === undefined ? {} : { personId }) },
      force,
    };
  }
  const { journeyId, partyId, personId } = target;
  const keys = Object.keys(target).length;
  if (keys !== (personId === undefined ? 2 : 3)) return null;
  if (typeof journeyId !== 'string' || journeyId.length === 0 || journeyId.length > 64) return null;
  if (!id(partyId) || (personId !== undefined && !id(personId))) return null;
  return {
    kind: 'attack',
    target: { journeyId, partyId, ...(personId === undefined ? {} : { personId }) },
    force,
  };
}

/**
 * Vejít do domu (groups.md, řádky 41–45): `{ kind: 'enter', target: { villageId, dwellingId } }` –
 * id vsi neprázdný řetězec (nejvýš 64 znaků), obydlí nezáporné celé číslo, nic navíc; nebo do
 * hustého lesa (`parseForest`) či do kostela (`parseChurch`); jinak null. Zda dům patří vsi výpravy
 * a stojí, ověří use-case (`no-house`), les (`no-forest`) i kostel (`no-church`) také.
 */
function parseEnter(value: Record<string, unknown>): ExpeditionCommand | null {
  const { target } = value;
  if (Object.keys(value).length !== 2 || !isRecord(target)) return null;
  if (target.kind === 'church') return parseChurch(target);
  if ('kind' in target) return parseForest(target);
  const { villageId, dwellingId } = target;
  if (Object.keys(target).length !== 2 || typeof villageId !== 'string') return null;
  if (villageId.length === 0 || villageId.length > 64) return null;
  if (!Number.isSafeInteger(dwellingId) || (dwellingId as number) < 0) return null;
  return { kind: 'enter', target: { villageId, dwellingId: dwellingId as number } };
}

/**
 * Vejít do kostela vlastní vsi (groups.md, řádek 55; Úloha 11 plánu 2026-12-10-church-attack):
 * `{ kind: 'church', villageId, churchId }` – id vsi neprázdný řetězec (nejvýš 64 znaků), kostel
 * nezáporné celé číslo, nic navíc; jinak null.
 */
function parseChurch(target: Record<string, unknown>): ExpeditionCommand | null {
  const { villageId, churchId } = target;
  if (Object.keys(target).length !== 3 || typeof villageId !== 'string') return null;
  if (villageId.length === 0 || villageId.length > 64) return null;
  if (!Number.isSafeInteger(churchId) || (churchId as number) < 0) return null;
  return { kind: 'enter', target: { kind: 'church', villageId, churchId: churchId as number } };
}

/** Nezáporné celé číslo (id budovy). */
const idOf = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;

/**
 * Zapálit cizí budovu (plán Dobývání budov – Úloha 10): `{ kind: 'set-fire', villageId, building }`
 * – id vsi neprázdný řetězec (nejvýš 64 znaků), budova `{ kind: 'dwelling', dwellingId }` nebo
 * `{ kind: 'church', churchId }` s nezáporným celým číslem, nic navíc; jinak null.
 */
function parseSetFire(value: Record<string, unknown>): ExpeditionCommand | null {
  const { villageId, building } = value;
  if (Object.keys(value).length !== 3 || !isRecord(building)) return null;
  if (typeof villageId !== 'string' || villageId.length === 0 || villageId.length > 64) return null;
  if (Object.keys(building).length !== 2) return null;
  const { kind } = building;
  if (kind === 'dwelling' && idOf(building.dwellingId)) {
    return {
      kind: 'set-fire',
      villageId,
      building: { kind, dwellingId: building.dwellingId as number },
    };
  }
  if (kind === 'church' && idOf(building.churchId)) {
    return {
      kind: 'set-fire',
      villageId,
      building: { kind, churchId: building.churchId as number },
    };
  }
  return null;
}

/**
 * Vejít do hustého lesa (groups.md, řádky 44–46; Úloha 11 plánu 2026-12-08-captives-forest-herds):
 * `{ kind: 'forest', cell: { x, y }, pos: { x, z } }` – mapa celá čísla, místo kliknutí konečná
 * čísla, nic navíc; jinak null.
 */
function parseForest(target: Record<string, unknown>): ExpeditionCommand | null {
  const { kind, cell, pos } = target;
  if (kind !== 'forest' || Object.keys(target).length !== 3) return null;
  if (!isRecord(cell) || Object.keys(cell).length !== 2) return null;
  if (!isRecord(pos) || Object.keys(pos).length !== 2) return null;
  if (!Number.isSafeInteger(cell.x) || !Number.isSafeInteger(cell.y)) return null;
  if (typeof pos.x !== 'number' || typeof pos.z !== 'number') return null;
  if (!Number.isFinite(pos.x) || !Number.isFinite(pos.z)) return null;
  return {
    kind: 'enter',
    target: {
      kind: 'forest',
      cell: { x: cell.x as number, y: cell.y as number },
      pos: { x: pos.x, z: pos.z },
    },
  };
}

/** Id vsi hostitele Obchodu: neprázdný řetězec nejvýš 64 znaků; jinak null. */
function hostIdOf(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 64 ? value : null;
}

/**
 * Obchod skupiny (plán 2026-12-11-group-trade – Úloha 7): `{ kind: 'trade', hostId, give, wants,
 * maxCoins }` bez dalších klíčů; zboží jen skupiny, kladná konečná množství (`validTradeOrder`).
 */
function parseTrade(value: Record<string, unknown>): ExpeditionCommand | null {
  if (Object.keys(value).length !== 5) return null;
  const hostId = hostIdOf(value.hostId);
  const order = validTradeOrder({
    give: value.give,
    wants: value.wants,
    maxCoins: value.maxCoins,
  });
  if (hostId === null || order === null) return null;
  // totéž zboží na obou stranách nedává smysl (krok výpravy by ho stejně odmítl – `bad-order`)
  if (Object.keys(order.give).some((good) => good in order.wants)) return null;
  return { kind: 'trade', hostId, ...order };
}

/**
 * Odvézt (plán Dobývání budov – Úloha 11): `{ kind: 'take-goods', villageId, wants, raw? }` bez
 * dalších klíčů; zboží obchodu (mince, zlato) a suroviny dílen, kladná konečná množství, kusové
 * celé (`cleanTake` – táž kontrola jako use-case); jinak null.
 */
function parseTakeGoods(value: Record<string, unknown>): ExpeditionCommand | null {
  if (Object.keys(value).length !== (value.raw === undefined ? 3 : 4)) return null;
  const villageId = hostIdOf(value.villageId);
  const order = cleanTake({ wants: value.wants, raw: value.raw });
  if (villageId === null || order === null) return null;
  return { kind: 'take-goods', villageId, ...order };
}

/**
 * Náhled ceny Obchodu `{ villageId, people, hostId }` (domovská ves výpravy, lidé skupiny a ves, kde
 * skupina stojí) bez dalších klíčů; jinak null.
 */
export function parseTradeQuoteInput(
  raw: unknown,
): { villageId: string; people: number[]; hostId: string } | null {
  if (!isRecord(raw) || Object.keys(raw).length !== 3) return null;
  const villageId = villageIdOf(raw);
  const people = parsePeople(raw.people);
  const hostId = hostIdOf(raw.hostId);
  if (villageId === null || people === null || hostId === null) return null;
  return { villageId, people, hostId };
}

/**
 * Příkaz: Jdi sem (i s mapou `cell`), Přes okraj, Domů, Osedlat, Sesednout, Odzbrojit, Útok na zvíře,
 * nastavení hlídky (`patrol` – platné `PatrolSettings` jen s poli tvaru, nebo null), Útok na
 * skupinu, ves či stavbu (`parseAttack`), Vejít do domu, lesa či kostela (`parseEnter`) a Vyjít;
 * jinak null. Pobít / Odvést / Nechat zrušeno (groups.md, řádek 39 – vzdaný je zajatec).
 */
function parseCommand(value: unknown): ExpeditionCommand | null {
  if (!isRecord(value)) return null;
  if (value.kind === 'attack') return parseAttack(value);
  if (value.kind === 'enter') return parseEnter(value);
  if (value.kind === 'trade') return parseTrade(value);
  if (value.kind === 'set-fire') return parseSetFire(value);
  if (value.kind === 'take-goods') return parseTakeGoods(value);
  if (
    value.kind === 'saddle' ||
    value.kind === 'dismount' ||
    value.kind === 'disarm' ||
    value.kind === 'strike' ||
    value.kind === 'exit'
  ) {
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
 * `{ villageId, people, carts?, captives?, command }` – příkaz vybraným lidem vsi. Se zajatci
 * (`captives` – `parseCaptives`) je `people` prázdné: zajatcům výpravy vsi jde jen rozkaz (rozhodne
 * use-case). `command` je rozkaz jako
 * u `parseJourneyOrder` (`go` smí mít navíc `cell`), `{ kind: 'saddle' | 'dismount' | 'strike' }`,
 * `{ kind: 'patrol', settings }` (patrols.md – Co hráč vidí), nebo Útok na skupinu (`attack`).
 * `carts` – vybrané vozy vsi (Úloha B2 – vozy s jídlem, `parseCarts`); co s nimi, rozhodne use-case.
 */
export function parseExpeditionInput(raw: unknown): {
  villageId: string;
  people: number[];
  carts?: number[];
  captives?: PersonRef[];
  animals?: number[];
  villageAnimals?: Partial<Record<HerdSpecies, number>>;
  command: ExpeditionCommand;
} | null {
  if (!isRecord(raw)) return null;
  const withCarts = 'carts' in raw;
  const withCaptives = 'captives' in raw;
  const withAnimals = 'animals' in raw;
  const withHerd = 'villageAnimals' in raw;
  const extra = Number(withCarts) + Number(withCaptives) + Number(withAnimals) + Number(withHerd);
  if (Object.keys(raw).length !== 3 + extra) return null;
  const villageId = villageIdOf(raw);
  const captives = withCaptives ? parseCaptives(raw.captives) : null;
  const animals = withAnimals ? parseAnimals(raw.animals) : null;
  const villageAnimals = withHerd ? parseVillageAnimals(raw.villageAnimals) : null;
  if ((withAnimals && animals === null) || (withHerd && villageAnimals === null)) return null;
  const command = parseCommand(raw.command);
  // bez lidí jen zajatci, nebo kusy výpravy (pasáka najde server); kusy vsi jdou jen s lidmi;
  // Zapálit z panelu cizí budovy (vybraná je budova – muže vybere krok výpravy)
  const noPeople =
    ((withCaptives || (animals !== null && animals.length > 0)) && villageAnimals === null) ||
    command?.kind === 'set-fire';
  const people =
    noPeople && Array.isArray(raw.people) && raw.people.length === 0 ? [] : parsePeople(raw.people);
  const carts = withCarts ? parseCarts(raw.carts) : [];
  if (villageId === null || people === null || carts === null || command === null) return null;
  if (withCaptives && captives === null) return null;
  return {
    villageId,
    people,
    ...(carts.length > 0 ? { carts } : {}),
    ...(captives === null ? {} : { captives }),
    ...(animals === null ? {} : { animals }),
    ...(villageAnimals === null ? {} : { villageAnimals }),
    command,
  };
}
