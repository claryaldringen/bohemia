import { commandFighter, type BattleState } from './battle';
import type { CampaignLoot, CampaignReturnReason, CampaignWorld } from './war-types';
import type { TickContext } from './tick-context';
import { journeyCarts } from './journey-carts';
import { isCaptive } from './journey-homes';
import { foodDaysLeft } from './journey-food';
import { turnHome } from './journey-parties';
import { successorOf } from '../village/people/succession';
import type {
  JourneyCommand,
  JourneyMember,
  JourneyParty,
  JourneyRaid,
  JourneyState,
} from './journey-types';
import { npcLeader, npcRaidIntents, walkDays } from './npc-commander';
import { setGroupOrder } from './orders';
import { battleFieldOf } from './raid';
import type { RaidHost } from './raid-host';
import { WAR } from './rules-war';

// Skupina s NPC velitelem (groups.md – body 12d a 13; plán 2026-12-06-groups – Úloha B7): skupinu
// s `JourneyParty.npcLead` vede NPC velitel. Hráč mu dává rozkazy jen celé skupině – Jdi (i Přes
// okraj), Útok, Stráž a Domů (`npcLedRefusal`); vybere-li ji s dalšími lidmi, jde NPC skupina zvlášť
// (`npcCommands`). Na ves útočí jako tažení vedené NPC (`npcRaidOrders` – `npcRaidIntents`
// z `npc-commander.ts`: nejslabší skupina obránců při 1,5násobné přesile, nejrychlejší místo
// prolomení, nebo jen, co je venku), obrátí se domů při bodu zlomu své skupiny, ztrátě půlky lidí,
// plné nosnosti a jídle jen na cestu domů (`npcTurnReason`); padlého velitele nahradí dědic, jinak skupina
// stojí a po 3 dnech jde domů (`npcSuccession`, `npcStep`). Po vyhraném nájezdu bere budovy vsi – i kostely – a odváží (`journey-npc-plunder.ts`). Rozhoduje jen ze stavu výpravy a světa taktu – po kouscích jako vcelku. Jen det-math.

const EPS = 1e-9;

/** Příkazy, které NPC velitel od hráče přijme – celé skupině (groups.md, bod 12d). */
const NPC_ORDERS: ReadonlySet<string> = new Set(['order', 'attack', 'patrol']);

/** Hloučky skupiny `p`. */
function groupsOf(s: JourneyState, p: JourneyParty): Set<number> {
  return new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
}

/** Člověk NPC velitele skupiny `p` (i padlý); skupina bez `npcLead` – null. */
function leadMember(s: JourneyState, p: JourneyParty): JourneyMember | null {
  const id = p.npcLead?.personId;
  if (id === undefined) return null;
  return s.members.find((m) => m.ref.personId === id && !isCaptive(m)) ?? null;
}

/** Živý NPC velitel skupiny `p` v ní; jinak null (skupina bez NPC velitele, padl, odešel). */
export function npcLeaderOf(s: JourneyState, p: JourneyParty): JourneyMember | null {
  const m = leadMember(s, p);
  return m && m.status === 'active' && groupsOf(s, p).has(m.group) ? m : null;
}

/**
 * Odmítnutí příkazu hráče `kind` lidem `people` (chybí = všem) kvůli NPC veliteli (groups.md,
 * bod 12d): výběr zasáhne skupinu s NPC velitelem jen zčásti, nebo jí dává jiný příkaz než Jdi,
 * Útok, Stráž a Domů – vrátí jméno velitele (text „Vede je {jméno}.“; neznámé jméno ''), jinak null.
 */
export function npcLedRefusal(
  s: JourneyState,
  kind: string,
  people: readonly number[] | undefined,
): string | null {
  const picked = people === undefined ? null : new Set(people);
  for (const p of s.parties) {
    if (!p.npcLead) continue;
    const groups = groupsOf(s, p);
    const own = s.members.filter(
      (m) => m.status === 'active' && !isCaptive(m) && groups.has(m.group),
    );
    const chosen = own.filter((m) => picked === null || picked.has(m.ref.personId));
    if (chosen.length === 0) continue;
    if (!NPC_ORDERS.has(kind) || chosen.length < own.length) return leadMember(s, p)?.name ?? '';
  }
  return null;
}

/**
 * Příkaz hráče v taktu se skupinami s NPC velitelem (`journeyTick` před `applyCommand`): odmítnutý
 * (`npcLedRefusal`) se zahodí; Jdi, Útok a Stráž výběru, který obsahuje celou NPC skupinu i další
 * lidi, se rozdělí – každá NPC skupina dostane týž příkaz zvlášť (zůstane svou skupinou s velitelem),
 * ostatní lidé a noví lidé ze vsi s vozy zbytek. Ostatní příkazy beze změny.
 */
export function npcCommands(s: JourneyState, command: JourneyCommand): JourneyCommand[] {
  if (!s.parties.some((p) => p.npcLead)) return [command];
  if (
    command.kind !== 'order' &&
    command.kind !== 'attack' &&
    command.kind !== 'patrol' &&
    command.kind !== 'saddle' &&
    command.kind !== 'dismount' &&
    command.kind !== 'strike' &&
    command.kind !== 'surrender'
  ) {
    return [command];
  }
  if (npcLedRefusal(s, command.kind, command.people) !== null) return [];
  if (npcLeaderlessRefusal(s, command.people)) return [];
  if (command.kind !== 'order' && command.kind !== 'attack' && command.kind !== 'patrol') {
    return [command];
  }
  const picked = command.people === undefined ? null : new Set(command.people);
  // čísla platí jen vlastním lidem – zajatce rozkaz `order` adresuje zvlášť (Úloha 4)
  const chosen = s.members.filter(
    (m) =>
      m.status === 'active' && !isCaptive(m) && (picked === null || picked.has(m.ref.personId)),
  );
  const parts: number[][] = [];
  const led = new Set<number>();
  for (const p of s.parties) {
    if (!p.npcLead) continue;
    const groups = groupsOf(s, p);
    const ids = chosen.filter((m) => groups.has(m.group)).map((m) => m.ref.personId);
    if (ids.length === 0) continue;
    parts.push(ids);
    for (const id of ids) led.add(id);
  }
  if (parts.length === 0) return [command];
  const rest = chosen.filter((m) => !led.has(m.ref.personId)).map((m) => m.ref.personId);
  const split: JourneyCommand[] = parts.map((ids): JourneyCommand => {
    if (command.kind === 'order') return { kind: 'order', order: command.order, people: ids };
    if (command.kind === 'attack') return { kind: 'attack', target: command.target, people: ids };
    return { ...command, people: ids };
  });
  const fresh = command.kind !== 'patrol' && (command.recruits?.length ?? 0) > 0;
  // rozkaz všem platí i všem zajatcům – zbytek je dostane jmenovitě (Úloha 4)
  const captives =
    command.kind === 'order' && command.people === undefined && command.captives === undefined
      ? s.members.filter((m) => m.status === 'active' && isCaptive(m)).map((m) => ({ ...m.ref }))
      : [];
  if (rest.length > 0 || fresh || captives.length > 0) {
    split.push({ ...command, people: rest, ...(captives.length > 0 ? { captives } : {}) });
  }
  return split;
}

/**
 * Odmítnutí příkazu hráče `kind` lidem `people` (chybí = všem) kvůli skupině bez velitele
 * (`JourneyParty.npcLeaderless`): její lidé hráče neposlouchají, nic. Jen true / false.
 */
export function npcLeaderlessRefusal(
  s: JourneyState,
  people: readonly number[] | undefined,
): boolean {
  const picked = people === undefined ? null : new Set(people);
  for (const p of s.parties) {
    if (!p.npcLeaderless) continue;
    const groups = groupsOf(s, p);
    const own = s.members.filter(
      (m) => m.status === 'active' && !isCaptive(m) && groups.has(m.group),
    );
    if (own.some((m) => picked === null || picked.has(m.ref.personId))) return true;
  }
  return false;
}

/**
 * Nástupnictví NPC velitele (`journeyTick` před čekáním skupin; groups.md – Padne-li velitel, Martin
 * 11. 12. 2026): padl-li velitel skupiny (nebo z ní odešel), převezme velení jeho dědic podle
 * nástupnictví rodu (`successorOf` ve stavu domovské vsi velitele, bez velitele samotného), je-li
 * živý v jeho skupině – `npcLead` je dědic, skupina plní hráčovy rozkazy jako předtím. Jinak skupina
 * stojí bez velitele (`npcLeaderless`): hlouček se zastaví, lhůta `JOURNEY.waitDays` běží od pádu
 * (`arrivedTick`), hráč rozkazy nedává a po lhůtě jde domů jako každá skupina bez rozkazu. Ves, jejíž
 * stav ještě není, počká na další takt. Skupina na cestě domů se nepočítá.
 */
export function npcSuccession(s: JourneyState, world: CampaignWorld): void {
  for (const p of s.parties) {
    if (!p.npcLead || p.phase !== 'out' || npcLeaderOf(s, p)) continue;
    const lost = leadMember(s, p);
    const villageId = lost?.ref.villageId ?? s.home.villageId;
    const state = world.villageAt(villageId, s.day);
    if (!state) continue;
    const lostId = p.npcLead.personId;
    const heir = successorOf(
      { people: state.people.filter((x) => x.id !== lostId), ancestors: state.ancestors },
      lostId,
    );
    const groups = groupsOf(s, p);
    const mate = heir
      ? s.members.find(
          (m) =>
            m.ref.personId === heir.id &&
            m.ref.villageId === villageId &&
            m.status === 'active' &&
            !isCaptive(m) &&
            groups.has(m.group),
        )
      : undefined;
    if (mate) {
      p.npcLead = { personId: mate.ref.personId };
      delete p.npcLeaderless;
      continue;
    }
    if (p.npcLeaderless) continue;
    p.npcLeaderless = true;
    // stojí bez velitele od pádu – lhůta čekání běží od teď (v nájezdu a v boji se nezastavuje)
    if (p.engaged !== undefined || (s.raids ?? []).some((r) => r.parties.includes(p.id))) continue;
    for (const g of s.groups) {
      if (g.party !== p.id) continue;
      g.goal = null;
      g.arrived = true;
    }
    p.arrivedTick = s.tick;
  }
}

/**
 * NPC velitelé mimo nájezd (`journeyTick` po čekání skupin): skupina se živým velitelem se obrátí
 * domů ze stejných důvodů jako tažení (`npcTurnReason` bez boje – půlka lidí ztracena, jídlo jen na
 * cestu domů). Skupina bez velitele (`npcLeaderless`) jde domů po čekání jako každá (journeyTick),
 * v nájezdu rozhoduje `npcRaidOrders`; skupina na cestě domů a napadená skupina se nepočítá.
 */
export function npcStep(s: JourneyState, world: CampaignWorld): void {
  for (const p of s.parties) {
    if (!p.npcLead || p.phase !== 'out' || p.engaged !== undefined) continue;
    if ((s.raids ?? []).some((r) => r.parties.includes(p.id))) continue;
    if (p.npcLeaderless) continue;
    // bere budovy vsi (`npcPlunderStep`) – jí z jejich zásob, obrat podle ztrát řeší tam
    if (p.npcRaided) continue;
    if (!npcLeaderOf(s, p) || npcTurnReason(s, p, world, null) !== null) turnHome(s, p);
  }
}

/** Nájezd, ve kterém NPC velitel rozhoduje – boj, kořist, pořadí lidí a nosnost skupin nájezdu. */
export interface NpcRaid {
  battle: BattleState | null;
  loot: CampaignLoot;
  people: readonly number[];
  capacityKg: number;
}

/**
 * Proč se NPC velitel skupiny `p` obrátí domů (war.md – Velení: Podrobnosti NPC velitele; tytéž
 * meze jako tažení – `WAR.npc`): bod zlomu jeho skupiny v boji nájezdu nebo padlá či v boji
 * prchající polovina lidí skupiny (`routed`), kořist jídla dosáhla nosnosti
 * nájezdu (`arrived`), jídla zbývá jen na cestu domů (`supplies` – dny jídla skupiny proti dnům
 * chůze domů vzdušnou čarou). Jinak null.
 */
export function npcTurnReason(
  s: JourneyState,
  p: JourneyParty,
  world: CampaignWorld,
  raid: NpcRaid | null,
): CampaignReturnReason | null {
  const groups = groupsOf(s, p);
  const lead = npcLeaderOf(s, p);
  const b = raid?.battle?.outcome === 'ongoing' ? raid.battle : null;
  if (b && lead) {
    const own = b.groups.find((g) => g.side === 'attack' && g.id === lead.group);
    if (own?.broken) return 'routed';
  }
  const fled = new Set<number>();
  for (const f of b?.fighters ?? []) {
    if (f.side !== 'attack' || (f.state !== 'flee' && f.state !== 'fled')) continue;
    const id = raid!.people[f.ref];
    if (id !== undefined) fled.add(id);
  }
  const members = s.members.filter((m) => groups.has(m.group));
  const lost = members.filter((m) => m.status !== 'active' || fled.has(m.ref.personId)).length;
  if (members.length > 0 && lost >= WAR.npc.lostShare * members.length - EPS) return 'routed';
  if (raid && raid.loot.foodKg > 0 && raid.loot.foodKg >= raid.capacityKg - EPS) return 'arrived';
  const active = members.filter((m) => m.status === 'active');
  const left = foodDaysLeft(active, s.day, journeyCarts(s));
  if (left !== null && left <= daysHome(s, p, world) + EPS) return 'supplies';
  return null;
}

/**
 * Herní dny chůze domů – od hloučku velitele (jinak prvního s živými) vzdušnou čarou do domovské
 * vsi tempem vojska (`walkDays`, jako tažení).
 */
function daysHome(s: JourneyState, p: JourneyParty, world: CampaignWorld): number {
  const lead = npcLeaderOf(s, p);
  const alive = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  const mine = s.groups.filter((g) => g.party === p.id && alive.has(g.id));
  const g = mine.find((x) => x.id === lead?.group) ?? mine[0];
  if (!g) return 0;
  const map = world.landscapeOf(g.cell) ?? world.landscapeOf(s.home.cell);
  const side = map ? map.landscape.size * map.landscape.cellSizeM : 0;
  return walkDays(g, s.home, side, world.clock);
}

/**
 * Skupina s NPC velitelem, která nájezd `raid` vede (první v `raid.parties` se živým velitelem mezi
 * útočníky nájezdu); jinak null – nájezd jde bez velitele (bojuje každý sám).
 */
export function npcRaidLead(
  s: JourneyState,
  raid: JourneyRaid,
): { party: JourneyParty; leader: JourneyMember } | null {
  for (const id of raid.parties) {
    const party = s.parties.find((p) => p.id === id);
    const leader = party ? npcLeaderOf(s, party) : null;
    if (party && leader && raid.people.includes(leader.ref.personId)) return { party, leader };
  }
  return null;
}

/**
 * Velení v boji nájezdu s NPC velitelem (jako `syncControl` tažení): řízený je jen bojovník, kterého
 * NPC vede (`npcLeader` – velitel, dokud bojuje); kdo řízení ztratí, zapomene cíl a místo.
 */
export function npcControl(b: BattleState | undefined): void {
  if (!b || b.outcome !== 'ongoing') return;
  const id = npcLeader(b)?.id ?? null;
  for (const f of b.fighters) {
    if (f.side !== 'attack') continue;
    const controlled = f.id === id;
    if (f.controlled === controlled) continue;
    f.controlled = controlled;
    if (!controlled) {
      f.chosen = null;
      f.goal = null;
    }
  }
}

/**
 * Takt NPC velitele v nájezdu (`raidStep` před `raidTick`; jako npcIntents (zrušené tažení) tažení): důvod obratu
 * (`npcTurnReason`) vrátí – nájezd skončí a skupina velitele jde domů; jinak v běžícím boji
 * záměry velitele (`npcRaidIntents`): napadnout (`strike`), jít (`march`), vzít, co je venku
 * (`plunder`), poslat skupiny dovnitř (`set-order`), nebo se obrátit (`turn-back` – důvod). Bojovník
 * velitele, který do boje přišel s druhou skupinou, se stane velitelem boje.
 */
export function npcRaidOrders(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  ctx: TickContext,
  capacityKg: number,
): CampaignReturnReason | null {
  const lead = npcRaidLead(s, raid);
  if (!lead) return null;
  const reason = npcTurnReason(s, lead.party, ctx.world, {
    battle: host.battle ?? null,
    loot: host.loot,
    people: raid.people,
    capacityKg,
  });
  if (reason !== null) return reason;
  const b = host.battle;
  if (!b || b.outcome !== 'ongoing') return null;
  if (b.commander === null) {
    const ref = raid.people.indexOf(lead.leader.ref.personId);
    b.commander = b.fighters.find((f) => f.side === 'attack' && f.ref === ref)?.id ?? null;
  }
  const field = battleFieldOf(host, ctx);
  npcControl(b);
  const leader = npcLeader(b)?.id;
  for (const body of npcRaidIntents(host, field)) {
    switch (body.kind) {
      case 'turn-back':
        return body.reason ?? 'order';
      case 'march':
        if (leader !== undefined) commandFighter(b, leader, { goal: body.to.pos });
        break;
      case 'strike':
        if (leader !== undefined) commandFighter(b, leader, { strike: body.target });
        break;
      case 'plunder':
        b.outcome = 'attackers';
        b.plundered = true;
        break;
      case 'set-order':
        setGroupOrder(host, body.group, body.order, body.at ?? null);
        break;
      default:
        break;
    }
  }
  return null;
}
