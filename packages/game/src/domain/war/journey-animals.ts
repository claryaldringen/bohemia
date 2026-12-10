import { cloneData } from '../village/core/clone';
import type { HerdSpecies } from '../village/types';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { AdoptedAnimal, CampaignVillage } from './campaign-types';
import type { TickContext, TickOut } from './campaign-tick';
import { homeOf, villagePlaceOf } from './journey-homes';
import type {
  JourneyAnimal,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyState,
} from './journey-types';
import type { Pos } from './march-grid';
import { sendGroup } from './movement';
import { HERDS } from './rules-war';
import { hoursPerTick } from './ticks';

// Dobytek mimo ves po kusech (groups.md, řádky 47–49 a 54; plán 2026-12-08-captives-forest-herds –
// Úloha 13). Kus nemá věk ani vlastní polohu – jde v hloučku (`JourneyAnimal.group`) za jeho lidmi,
// tempem stáda (`headsIn` → `paceOf`); pasák je každý živý člověk hloučku, který není zajatec. Hlouček
// s kusy bez pasáka (`isStray`) stojí a pase se; po `HERDS.strayHomeDays` jde do vsi, odkud kusy jsou
// (ze zaniklé vsi stojí dál); kdo vlastní k němu přijde na `HERDS.herderM`, toho kusy následují.
// Doma se kusy sečtou do stád vsi jako dospělé (`herd-in` – `finishGroup`). Jen det-math.

const SPECIES: readonly HerdSpecies[] = ['sheep', 'goat', 'pig', 'cow'];

/** Kusy dobytka hloučku `group`. */
export function herdOf(s: Pick<JourneyState, 'animals'>, group: number): JourneyAnimal[] {
  return (s.animals ?? []).filter((a) => a.group === group);
}

/** Kusů dobytka v hloučcích `groups` – kusy a stádo staršího bodu (`herd.livestock`; tempo). */
export function headsIn(
  s: Pick<JourneyState, 'animals' | 'herd'>,
  groups: ReadonlySet<number>,
): number {
  let n = 0;
  for (const a of s.animals ?? []) if (groups.has(a.group)) n++;
  const h = s.herd;
  if (h && groups.has(h.group)) {
    for (const sp of SPECIES) n += h.livestock[sp];
  }
  return n;
}

/** Pasák – živý člověk výpravy, který není zajatec (Rozhodnutí plánu 6 a 14). */
const herds = (m: JourneyMember): boolean => m.status === 'active' && m.captive === undefined;

/** Stádo bez pasáka – hlouček s kusy bez živého člověka, který není zajatec (Rozhodnutí plánu 14). */
export function isStray(s: Pick<JourneyState, 'animals' | 'members'>, g: JourneyGroup): boolean {
  return (
    (s.animals ?? []).some((a) => a.group === g.id) &&
    !s.members.some((m) => m.group === g.id && herds(m))
  );
}

/**
 * Hlouček jen se stádem nebo s vozy – kusy a vozy bez živých lidí (ani zajatců): nevidí, nevaruje,
 * nepobývá (vůz bez vozky – `journey-cart-stand.ts`).
 */
export function herdOnly(
  s: Pick<JourneyState, 'animals' | 'members' | 'carts'>,
  g: JourneyGroup,
): boolean {
  return (
    ((s.animals ?? []).some((a) => a.group === g.id) ||
      (s.carts ?? []).some((c) => c.group === g.id)) &&
    !s.members.some((m) => m.group === g.id && m.status === 'active')
  );
}

/**
 * Skupina jen se stádem – bez živých lidí (čekání a návrat lidí jí neplatí; stádo řídí
 * `animalsTick`).
 */
export function herdParty(s: JourneyState, p: Pick<JourneyParty, 'id'>): boolean {
  const groups = s.groups.filter((g) => g.party === p.id);
  return groups.length > 0 && groups.every((g) => herdOnly(s, g));
}

/**
 * Kusy, které příkaz vede (`order`, `enter` – `animals`, `villageAnimals`): vybrané kusy výpravy
 * (null – příkaz bez `animals`, kusy jdou se svými hloučky jako dřív) a kusy ze vsi `home`.
 */
export interface AnimalDrive {
  ids: Set<number> | null;
  village?: { home: CampaignVillage; livestock: Record<HerdSpecies, number> };
}

/**
 * Kusy příkazu: z `animals` jen kusy hloučků, které rozkaz poslouchají (`leads` – venku, skupina
 * hráče poslouchá); kusy ze vsi celými čísly ≥ 0 (ves `home`, jinak domov výpravy).
 */
export function animalDrive(
  s: JourneyState,
  command: {
    animals?: readonly number[];
    villageAnimals?: Partial<Record<HerdSpecies, number>>;
    home?: CampaignVillage;
  },
  leads: ReadonlySet<number>,
): AnimalDrive {
  const wanted = command.animals === undefined ? null : new Set(command.animals);
  const ids =
    wanted === null
      ? null
      : new Set(
          (s.animals ?? []).filter((a) => wanted.has(a.id) && leads.has(a.group)).map((a) => a.id),
        );
  const livestock = { sheep: 0, goat: 0, pig: 0, cow: 0 };
  let any = false;
  for (const sp of SPECIES) {
    const n = command.villageAnimals?.[sp];
    if (n === undefined || !Number.isInteger(n) || n <= 0) continue;
    livestock[sp] = n;
    any = true;
  }
  const home = homeOf(s, command.home?.villageId ?? s.home.villageId);
  return { ids, ...(any ? { village: { home, livestock } } : {}) };
}

const R2 = HERDS.herderM * HERDS.herderM;

function dist2(a: Pos, b: Pos): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

const near = (a: { cell: GridCell; pos: Pos }, b: { cell: GridCell; pos: Pos }): boolean =>
  sameCell(a.cell, b.cell) && dist2(a.pos, b.pos) <= R2;

/**
 * Pasáci vybraných kusů (groups.md, řádek 48): u každého hloučku s vybranými kusy, u kterého do
 * `HERDS.herderM` nestojí nikdo z vybraných `chosen` (ani noví lidé `fresh` u dvorce své vsi), se
 * pasákem stane nejbližší vlastní člověk z `candidates` (kdo rozkaz poslouchá) – přibude do výběru;
 * není-li nikdo, kusy toho hloučku stojí (z výběru vypadnou). Vrací výběr s pasáky.
 */
export function addHerders(
  s: JourneyState,
  drive: AnimalDrive,
  chosen: readonly JourneyMember[],
  fresh: readonly JourneyMember[],
  candidates: readonly JourneyMember[],
): JourneyMember[] {
  const ids = drive.ids;
  if (ids === null || ids.size === 0) return [...chosen];
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const out = [...chosen];
  const picked = new Set(out);
  const placeOf = (m: JourneyMember): { cell: GridCell; pos: Pos } | undefined =>
    m.group < 0 ? homeOf(s, m.ref.villageId) : groups.get(m.group);
  const sources = new Set((s.animals ?? []).filter((a) => ids.has(a.id)).map((a) => a.group));
  for (const id of sources) {
    const src = groups.get(id)!;
    const leads = (m: JourneyMember): boolean => {
      const at = placeOf(m);
      return m.captive === undefined && at !== undefined && near(at, src);
    };
    if (out.some(leads) || fresh.some(leads)) continue;
    let best: JourneyMember | undefined;
    let bestD = Infinity;
    for (const m of candidates) {
      const at = placeOf(m);
      if (picked.has(m) || at === undefined || !sameCell(at.cell, src.cell)) continue;
      const d = dist2(at.pos, src.pos);
      if (d <= R2 && d < bestD) {
        best = m;
        bestD = d;
      }
    }
    if (best !== undefined) {
      out.push(best);
      picked.add(best);
    } else for (const a of herdOf(s, id)) ids.delete(a.id);
  }
  return out;
}

/**
 * Po rozdělení výběru (`gatherParty`): vybrané kusy přejdou do nejbližšího hloučku skupiny `target`
 * s pasákem do `HERDS.herderM` (jinak stojí, kde jsou), kusy jejích hloučků mimo výběr zůstanou
 * stát bez pasáka na místě hloučku (`ids` – příkaz s `animals`); kusy ze vsi jdou za nejbližším
 * hloučkem skupiny u dvorce své vsi do `HERDS.herderM`, jinak se ves dostane zpět (`herd-in`).
 * `target` null – příkaz neplatí, kusy ze vsi jdou zpět. Hloučky, kterým nic nezbylo, zmizí.
 */
export function driveAnimals(
  s: JourneyState,
  drive: AnimalDrive,
  target: JourneyParty | null,
  out: TickOut,
): void {
  const mine =
    target === null
      ? []
      : s.groups.filter(
          (g) => g.party === target.id && s.members.some((m) => m.group === g.id && herds(m)),
        );
  const nearest = (at: { cell: GridCell; pos: Pos }): JourneyGroup | undefined => {
    let best: JourneyGroup | undefined;
    let bestD = Infinity;
    for (const g of mine) {
      if (!sameCell(g.cell, at.cell)) continue;
      const d = dist2(g.pos, at.pos);
      if (d <= R2 && d < bestD) {
        best = g;
        bestD = d;
      }
    }
    return best;
  };
  const ids = drive.ids;
  const emptied = new Set<number>();
  if (ids !== null && target !== null) {
    // kusy mimo výběr v hloučcích skupiny zůstanou stát bez pasáka (řádek 49)
    for (const g of s.groups.filter((x) => x.party === target.id)) {
      const left = herdOf(s, g.id).filter((a) => !ids.has(a.id));
      if (left.length === 0) continue;
      const stray = strayGroup(s, g, s.tick);
      for (const a of left) a.group = stray.id;
    }
    const groups = new Map(s.groups.map((g) => [g.id, g]));
    for (const a of s.animals ?? []) {
      const from = groups.get(a.group);
      if (!ids.has(a.id) || from === undefined || from.party === target.id) continue;
      const to = nearest(from);
      if (to === undefined) continue;
      emptied.add(a.group);
      a.group = to.id;
    }
  }
  const village = drive.village;
  if (village !== undefined) {
    const to = target === null ? undefined : nearest(village.home);
    if (to === undefined) herdIn(s, village.home.villageId, village.livestock, out);
    else addAnimals(s, village.home.villageId, village.livestock, to.id);
  }
  dropHerdless(s, emptied);
}

/** Nové kusy ze vsi `villageId` v hloučku `group` (id z `nextId`). */
export function addAnimals(
  s: JourneyState,
  villageId: string,
  livestock: Partial<Record<HerdSpecies, number>>,
  group: number,
): void {
  const list = (s.animals ??= []);
  for (const species of SPECIES) {
    const n = Math.max(0, Math.floor(livestock[species] ?? 0));
    for (let i = 0; i < n; i++) list.push({ id: s.nextId++, species, villageId, group });
  }
}

/**
 * Pasák předaných kusů (`AdoptBody.herder` – cizí stádo, Úloha 14): hlouček živého člověka `ref`
 * (ne zajatce), který stojí venku do `HERDS.herderM` od místa předání `at`; jinak null.
 */
export function herderNear(
  s: JourneyState,
  ref: { villageId: string; personId: number },
  at: { cell: GridCell; pos: Pos },
): JourneyGroup | null {
  const m = s.members.find(
    (x) => x.ref.villageId === ref.villageId && x.ref.personId === ref.personId && herds(x),
  );
  const g = m === undefined ? undefined : s.groups.find((x) => x.id === m.group);
  return g !== undefined && g.inside === undefined && near(g, at) ? g : null;
}

/**
 * Předané kusy (`adoptUnits` – Úloha 14): přibudou do hloučku `to` (pasák nebo předaní lidé), bez
 * něj stojí v nové skupině na místě `at` jako stádo bez pasáka od taktu `tick`. Ves kusu, jejíž
 * místo výprava nezná (`villagePlaceOf`), nahradí domov výpravy – stádo bez pasáka by jinak nemělo
 * kam jít.
 */
export function receiveAnimals(
  s: JourneyState,
  animals: readonly AdoptedAnimal[],
  to: JourneyGroup | null,
  at: { cell: GridCell; pos: Pos },
  tick: number,
): void {
  if (animals.length === 0) return;
  let group = to;
  if (group === null) {
    const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
    group = {
      id: s.nextId++,
      party: party.id,
      order: 'follow-leader',
      cell: { ...at.cell },
      pos: { ...at.pos },
      goal: null,
      route: [],
      leg: null,
      arrived: true,
      crossings: [],
      strayTick: tick,
    };
    s.parties.push(party);
    s.groups.push(group);
  }
  const list = (s.animals ??= []);
  for (const a of animals) {
    const villageId = villagePlaceOf(s, a.villageId) === null ? s.home.villageId : a.villageId;
    list.push({ id: s.nextId++, species: a.species, villageId, group: group.id });
  }
}

/**
 * Stádo bez pasáka hloučku `g` jde k cizímu člověku (`giveHerd` – Úloha 14): kusy z výpravy zmizí,
 * hlouček bez živých lidí taky. Vrací odebrané kusy.
 */
export function takeHerd(s: JourneyState, g: JourneyGroup): JourneyAnimal[] {
  const herd = herdOf(s, g.id);
  dropAnimals(s, new Set(herd.map((a) => a.id)));
  dropHerdless(s, new Set([g.id]));
  return herd;
}

/** Kusy po druzích. */
export function livestockOf(animals: readonly JourneyAnimal[]): Record<HerdSpecies, number> {
  const out = { sheep: 0, goat: 0, pig: 0, cow: 0 };
  for (const a of animals) out[a.species]++;
  return out;
}

/** Ves `villageId` dostane kusy zpět do stád jako dospělé na další den (`herd-in`). */
function herdIn(
  s: JourneyState,
  villageId: string,
  livestock: Record<HerdSpecies, number>,
  out: TickOut,
): void {
  if (!SPECIES.some((sp) => livestock[sp] > 0)) return;
  out.events.push({
    villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: { kind: 'herd-in', refId: s.id, livestock: { ...livestock } },
  });
}

/**
 * Hlouček `g` došel do vsi `villageId` (`finishGroup`): jeho kusy (i cizí – řádek 47, po návratu
 * domů se sečtou) přibudou do stád vsi jako dospělé (`herd-in`) a z výpravy zmizí.
 */
export function animalsHome(
  s: JourneyState,
  g: JourneyGroup,
  villageId: string,
  out: TickOut,
): void {
  const herd = herdOf(s, g.id);
  if (herd.length === 0) return;
  herdIn(s, villageId, livestockOf(herd), out);
  dropAnimals(s, new Set(herd.map((a) => a.id)));
}

function dropAnimals(s: JourneyState, ids: ReadonlySet<number>): void {
  const rest = (s.animals ?? []).filter((a) => !ids.has(a.id));
  if (rest.length > 0) s.animals = rest;
  else delete s.animals;
}

/**
 * Stádo bez pasáka v nové skupině na místě hloučku `g` (i uvnitř budovy): stojí a čeká od taktu
 * `tick` (`strayTick`).
 */
function strayGroup(s: JourneyState, g: JourneyGroup, tick: number): JourneyGroup {
  const party: JourneyParty = { id: s.nextId++, phase: 'out', arrivedTick: tick };
  const group: JourneyGroup = {
    ...cloneData(g),
    id: s.nextId++,
    party: party.id,
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    strayTick: tick,
  };
  delete group.entering;
  delete group.patrolHeld;
  s.parties.push(party);
  s.groups.push(group);
  return group;
}

/**
 * Hloučky `ids`, kterým nezbyl živý člověk ani kus, zmizí (i s padlými); skupina bez hloučků taky.
 */
function dropHerdless(s: JourneyState, ids: ReadonlySet<number>): void {
  if (ids.size === 0) return;
  const gone = new Set(
    [...ids].filter(
      (id) =>
        herdOf(s, id).length === 0 &&
        !s.members.some((m) => m.group === id && m.status === 'active'),
    ),
  );
  if (gone.size === 0) return;
  s.groups = s.groups.filter((g) => !gone.has(g.id));
  s.members = s.members.filter((m) => !gone.has(m.group));
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
}

/**
 * Stáda bez pasáka po pohybu taktu `tick` (groups.md, řádek 49): stádo dostane vlastní skupinu, která
 * stojí (zajatci a padlí v hloučku zůstanou, kde jsou); vlastní hlouček, který stojí venku do
 * `HERDS.herderM`, si ho vezme (nejbližší – kusy přejdou k němu); po `HERDS.strayHomeDays` stádo
 * jde do vsi, odkud kusy jsou – každá ves zvlášť, zaniklá ves (`villageGone`) či neznámé místo –
 * stojí dál. Hlouček s pasákem `strayTick` ztratí.
 */
export function animalsTick(s: JourneyState, tick: number, ctx: TickContext): void {
  if (!s.animals?.length) return;
  const homeTicks = Math.round((HERDS.strayHomeDays * 24) / hoursPerTick(ctx.world.clock));
  const emptied = new Set<number>();
  for (const g of [...s.groups]) {
    if (!isStray(s, g)) {
      delete g.strayTick;
      continue;
    }
    const party = s.parties.find((p) => p.id === g.party)!;
    if (party.phase === 'returning' && herdParty(s, party)) {
      if (!g.inside && claim(s, g)) emptied.add(g.id);
      continue;
    }
    const herd = standAlone(s, g, party, tick);
    if (herd !== g) emptied.add(g.id);
    if (!herd.inside && claim(s, herd)) {
      emptied.add(herd.id);
      continue;
    }
    if (tick - (herd.strayTick ?? tick) >= homeTicks) strayHome(s, herd, ctx, emptied);
  }
  dropHerdless(s, emptied);
}

/**
 * Stádo bez pasáka stojí ve vlastní skupině: hlouček s lidmi (zajatci, padlí) či v cizí skupině
 * kusy předá nové skupině na svém místě; hlouček jen s kusy, který jde, zastaví.
 */
function standAlone(
  s: JourneyState,
  g: JourneyGroup,
  party: JourneyParty,
  tick: number,
): JourneyGroup {
  const alone =
    !s.members.some((m) => m.group === g.id) &&
    s.groups.every((x) => x === g || x.party !== g.party);
  if (!alone) {
    const stray = strayGroup(s, g, g.strayTick ?? tick);
    for (const a of herdOf(s, g.id)) a.group = stray.id;
    return stray;
  }
  if (g.strayTick === undefined) g.strayTick = tick;
  if (!g.arrived || g.goal !== null) {
    g.goal = null;
    g.route = [];
    g.leg = null;
    g.arrived = true;
    delete g.entering;
    party.arrivedTick = tick;
  }
  return g;
}

/** Vlastní hlouček, který stojí venku do `HERDS.herderM` u stáda `herd`, si ho vezme (řádek 49). */
function claim(s: JourneyState, herd: JourneyGroup): boolean {
  let best: JourneyGroup | undefined;
  let bestD = Infinity;
  for (const g of s.groups) {
    if (g === herd || g.inside || !g.arrived || !sameCell(g.cell, herd.cell)) continue;
    if (!s.members.some((m) => m.group === g.id && herds(m))) continue;
    const d = dist2(g.pos, herd.pos);
    if (d <= R2 && d < bestD) {
      best = g;
      bestD = d;
    }
  }
  if (best === undefined) return false;
  for (const a of herdOf(s, herd.id)) a.group = best.id;
  return true;
}

/**
 * Stádo `herd` jde domů (řádek 49): kusy každé vsi v nové skupině, která se vrací do vsi kusů
 * (`villagePlaceOf`); ze zaniklé vsi či vsi neznámého místa zůstanou stát.
 */
function strayHome(
  s: JourneyState,
  herd: JourneyGroup,
  ctx: TickContext,
  emptied: Set<number>,
): void {
  const byVillage = new Map<string, JourneyAnimal[]>();
  for (const a of herdOf(s, herd.id)) {
    byVillage.set(a.villageId, [...(byVillage.get(a.villageId) ?? []), a]);
  }
  for (const [villageId, animals] of byVillage) {
    const place = villagePlaceOf(s, villageId);
    if (place === null || ctx.world.villageGone?.(villageId)) continue;
    const party: JourneyParty = { id: s.nextId++, phase: 'returning', arrivedTick: null };
    const group: JourneyGroup = { ...cloneData(herd), id: s.nextId++, party: party.id };
    delete group.strayTick;
    s.parties.push(party);
    s.groups.push(group);
    for (const a of animals) a.group = group.id;
    sendGroup(group, place);
    emptied.add(herd.id);
  }
}
