import { milliDayAt } from '../calendar';
import type { Landscape } from '../landscape';
import { CARTS } from '../village/rules/rules-crafts';
import { CARAVANS } from '../village/rules/rules-merchants';
import { TRADE_GOOD_VALUES } from '../village/rules/rules-trade';
import { TRADE_GOODS, isPeopleGood, isPieceGood } from '../village/trade/goods';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { Person, TradeGoods } from '../village/types';
import { battleTick, openBattle, rankSpot, type Fighter } from './battle';
import { gridOf, MissingData, type TickContext, type TickOut } from './campaign-tick';
import type { Defender } from './defenders';
import { journeyCarts } from './journey-carts';
import {
  attackersOf,
  dropStrays,
  endAttack,
  fieldOf,
  mannedGroups,
  releaseChosen,
  sweepOwn,
  syncAttackers,
} from './journey-fight';
import { takeCaptives, type TakenPerson } from './journey-captives';
import { groupHome } from './journey-homes';
import { noteErrand } from './journey-return';
import { homeVillage } from './journey-horses';
import { standApart, stopRest, turnHome } from './journey-parties';
import type {
  CaravanPresence,
  CaravanTarget,
  JourneyCaravanRaid,
  JourneyMember,
  JourneyParty,
  JourneyState,
} from './journey-types';
import type { Pos } from './march-grid';
import { sendGroup } from './movement';
import { caravanMapPath } from './patrol-path';
import { WAR } from './rules-war';
import { inSight } from './sight';
import { msOfTick, tickRandom } from './ticks';

// Přepadení karavany kupců (groups.md – bod 24, Martin 6. 12. 2026: „Ano smí“; plán
// 2026-12-06-groups – Úloha B14): skupina s cílem karavana (`CaravanTarget`) jde k ní po mapě,
// kterou karavana právě projíždí (fakta kroku `CampaignWorld.caravansOn` – poloha na ose stezky),
// a v dohledu ji přepadne – boj muž po muži (`battle.ts`, tentýž jako boj skupin) s kupci a honáky
// (`CARAVANS.people` silou `CARAVANS.guardStrength` v šiku u karavany). Vyhraje-li skupina, vezme
// zboží v ruce karavany, mince měšce v ruce, vozy a voly do nosnosti (`takeCaravanSpoils`), vzdaní
// a ranění kupci jsou zajatci skupiny bez domova (`captureMerchants` – plán
// 2026-12-08-captives-forest-herds, Úloha 5; starší bod s volbou Pobít / Odvést / Nechat po staru);
// přeživší kupci odejdou ze světa a karavana zmizí (`robbed`). Prohraje-li, karavana jede dál. Kupci nemají rod – válka nevznikne (návrh Clauda).
// Po dobu boje karavana stojí – svět karavan čte záznam `JourneyState.caravanRaids` (`from` – `to`).

const EPS = 1e-9;
/** Klíč uprchlého kupce ve světě karavan (`refugeeKey` v `application/caravan-raids.ts`). */
const REFUGEE_PREFIX = 'refugee:';
/** Věk odvedených kupců (návrh Clauda – stav kupce nenese). */
const LED_MERCHANT_AGE_DAYS = 30 * 365;

/** Herní tisíciny dne taktu `tick`. */
function milliDayOfTick(tick: number, ctx: TickContext): number {
  return milliDayAt(msOfTick(tick, ctx.world.clock), ctx.world.clock);
}

/** Karavany na mapě (`caravansOn`); svět bez dotazu – žádné, nenačtené – `MissingData`. */
export function caravansOn(cell: GridCell, ctx: TickContext): readonly CaravanPresence[] {
  const on = ctx.world.caravansOn;
  if (on === undefined) return [];
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  return found;
}

/** Kde na mapě karavana je – bod osy stezky `caravanMapPath` v podílu délky `along`. */
export function caravanPos(landscape: Landscape | null, c: CaravanPresence): Pos {
  const path = caravanMapPath(landscape, c.cell, c.prev, c.next);
  const segs: number[] = [];
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const dx = path[i]!.x - path[i - 1]!.x;
    const dz = path[i]!.z - path[i - 1]!.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    segs.push(d);
    total += d;
  }
  let rest = Math.min(1, Math.max(0, c.along)) * total;
  for (let i = 0; i < segs.length; i++) {
    const d = segs[i]!;
    if (rest <= d || i === segs.length - 1) {
      const a = path[i]!;
      const b = path[i + 1]!;
      const f = d > 0 ? Math.min(1, rest / d) : 0;
      return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
    }
    rest -= d;
  }
  const p = path[0] ?? { x: 0, z: 0 };
  return { x: p.x, z: p.z };
}

/** Je skupina v běžícím přepadení karavany? */
export function inCaravanRaid(s: JourneyState, p: JourneyParty): boolean {
  return (s.caravanRaids ?? []).some((r) => r.battle !== undefined && r.parties.includes(p.id));
}

/**
 * Přiblížení ke karavaně (`fightTick`): karavana na mapě cíle (fakta kroku) – skupina jde k ní;
 * v dohledu kteréhokoli hloučku ji přepadne, nebo se přidá k běžícímu přepadení téže karavany
 * výpravou. Karavana z mapy odjela, zmizela, nebo ji drží boj jiné výpravy – útok skončí (stojí).
 */
export function approachCaravan(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as CaravanTarget;
  const cell = t.cell;
  const running = (s.caravanRaids ?? []).find((r) => r.key === t.key && r.battle !== undefined);
  const here = own.filter((g) => sameCell(g.cell, cell));
  let pos: Pos;
  let people: number | undefined;
  if (running) {
    pos = raidCenter(running);
  } else {
    const caravan = caravansOn(cell, ctx).find((c) => c.key === t.key);
    if (caravan === undefined || caravan.held) {
      endAttack(s, p, out);
      return;
    }
    const map = ctx.world.landscapeOf(cell);
    if (map === null) throw new MissingData([{ ...cell }], []);
    pos = caravanPos(map.landscape, caravan);
    people = caravan.people;
  }
  const grid = gridOf(cell, s.day, ctx);
  if (here.some((g) => inSight(grid, g.pos, pos))) {
    if (running) joinCaravanRaid(s, p, running, ctx, out);
    else openCaravanRaid(s, p, t, pos, people ?? CARAVANS.people, tick, ctx, out);
    return;
  }
  // karavana jede – skupina jde za jejím místem z fakt kroku (nové fakty = nový cíl cesty)
  for (const g of own) {
    const goal = g.goal;
    const aimed = goal !== null && sameCell(goal.cell, cell);
    const at = g.orderedPos ?? goal?.pos;
    if (aimed && at !== undefined && at.x === pos.x && at.z === pos.z) continue;
    sendGroup(g, { cell: { ...cell }, pos: { ...pos } });
  }
}

/** Průměr míst kupců na nohou (místo boje karavany). */
function raidCenter(raid: JourneyCaravanRaid): Pos {
  const men = (raid.battle?.fighters ?? []).filter((f) => f.side === 'defend');
  if (men.length === 0) return { x: 0, z: 0 };
  let x = 0;
  let z = 0;
  for (const f of men) {
    x += f.pos.x;
    z += f.pos.z;
  }
  return { x: x / men.length, z: z / men.length };
}

/**
 * Kupci a honáci karavany do boje (`people` – `CARAVANS.people`, uprchlý kupec 1; silou
 * `CARAVANS.guardStrength`) – pěšky, v šiku kolem místa karavany (`rankSpot` jako obránci
 * skupiny), čísla `1…`. Kupec má zbraň – brání se, dokud neklesne pod `WAR.rout.fleeMinHealth`
 * zdraví (groups.md – bod 43).
 */
export function caravanGuards(
  grid: Parameters<typeof rankSpot>[0],
  at: Pos,
  people: number = CARAVANS.people,
): Defender[] {
  const out: Defender[] = [];
  for (let k = 0; k < people; k++) {
    out.push({
      personId: k + 1,
      pos: rankSpot(grid, at, k),
      houseGroup: 0,
      strength: CARAVANS.guardStrength,
      line: false,
      bow: false,
      atHouseOnly: false,
      lastLine: false,
      armed: true,
    });
  }
  return out;
}

function openCaravanRaid(
  s: JourneyState,
  p: JourneyParty,
  t: CaravanTarget,
  at: Pos,
  people: number,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const home = homeVillage(s, ctx);
  if (home === null) return;
  const field = fieldOf(s, t.cell, ctx);
  // lidé z víc vsí – síla každého ze stavu jeho vsi (Úloha B9)
  const attackers = attackersOf(s, p, home, t.cell, field, (id) => homeVillage(s, ctx, id));
  if (attackers.length === 0) {
    endAttack(s, p, out);
    return;
  }
  const battle = openBattle({
    attackers,
    defenders: caravanGuards(field.grid, at, people),
    groups: [{ id: p.id, order: 'attack-all', holdAt: null }],
    commander: null,
    deputy: null,
    liveCommand: false,
  });
  battle.openTick = tick;
  (s.caravanRaids ??= []).push({
    id: s.nextId++,
    key: t.key,
    cell: { ...t.cell },
    at: { x: at.x, z: at.z },
    parties: [p.id],
    openedTick: tick,
    from: milliDayOfTick(tick, ctx),
    battle,
  });
  noteErrand(s, p.id, 'caravan');
  stopRest(s, p, out);
  p.arrivedTick = null;
  standApart(s, p);
}

/** Další skupina výpravy se přidá k běžícímu přepadení téže karavany (jako u boje skupin). */
function joinCaravanRaid(
  s: JourneyState,
  p: JourneyParty,
  raid: JourneyCaravanRaid,
  ctx: TickContext,
  out: TickOut,
): void {
  const home = homeVillage(s, ctx);
  const b = raid.battle;
  if (home === null || b === undefined) return;
  const field = fieldOf(s, raid.cell, ctx);
  // lidé z víc vsí – síla každého ze stavu jeho vsi (Úloha B9)
  const attackers = attackersOf(s, p, home, raid.cell, field, (id) => homeVillage(s, ctx, id));
  if (attackers.length === 0) {
    endAttack(s, p, out);
    return;
  }
  const extra = openBattle({
    attackers,
    defenders: [],
    groups: [{ id: p.id, order: 'attack-all', holdAt: null }],
    commander: null,
    deputy: null,
    liveCommand: false,
  });
  const ids = new Set(extra.fighters.map((f) => f.id));
  b.fighters = [...b.fighters.filter((f) => !ids.has(f.id)), ...extra.fighters];
  b.groups = [...b.groups.filter((g) => g.side !== 'attack' || g.id !== p.id), ...extra.groups];
  raid.parties.push(p.id);
  stopRest(s, p, out);
  p.arrivedTick = null;
  standApart(s, p);
}

/**
 * Takt přepadení: boj bez skupin výpravy skončí `withdrawn`; jinak bojovníci, kteří už ve skupině
 * nejsou, odejdou, `battleTick` s náhodou `caravan:<id>`, propis útočníků. Rozhodnutý boj skončí
 * (`finishCaravanRaid`). Záznam po boji (bez `battle`) nic nedělá. Vrátí, zda byly ztráty.
 */
export function caravanRaidStep(
  s: JourneyState,
  raid: JourneyCaravanRaid,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): boolean {
  const b = raid.battle;
  if (b === undefined) return false;
  if (b.outcome === 'ongoing' && raid.parties.length === 0) b.outcome = 'withdrawn';
  let losses = false;
  if (b.outcome === 'ongoing') {
    const field = fieldOf(s, raid.cell, ctx);
    dropStrays(s, { battle: b, parties: raid.parties });
    releaseChosen(b);
    battleTick(b, field, tickRandom(s.seed, tick, `caravan:${raid.id}`));
    losses = syncAttackers(s, { battle: b, parties: raid.parties }, out);
  }
  if (b.outcome !== 'ongoing') finishCaravanRaid(s, raid, tick, ctx, out);
  return losses;
}

/**
 * Konec přepadení: karavana stojala do `to`; bojiště a toulce `sweepOwn`. Vyhráli útočníci – karavana je přepadená (`robbed`,
 * svět karavan ji smaže), skupiny vezmou kořist (`takeCaravanSpoils`) a stojí; zlomení útočníci jdou
 * domů a karavana jede dál. Uprchlí kupci (`fled` – news.md – Přepadení karavany, bod 1): kdo z boje
 * utekl, a ranění, které skupina nechala (Nechat); uprchlý kupec, kterého dohonili (klíč
 * `refugee:…`), je chycený, i když ho nechají – uteče jen ten, kdo z boje utekl.
 */
function finishCaravanRaid(
  s: JourneyState,
  raid: JourneyCaravanRaid,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const b = raid.battle!;
  raid.to = milliDayOfTick(tick, ctx);
  // bojiště (archery.md – Pravidla 5.4): vyhraná skupina doplní toulce a šípy nese domů; kupci
  // a honáci luk nemají – udrží-li bojiště oni, šípy zůstanou ležet
  sweepOwn(s, { battle: b, parties: raid.parties });
  const won = b.outcome === 'attackers';
  const parties = s.parties.filter((x) => raid.parties.includes(x.id));
  if (won) {
    raid.robbed = true;
    const caravan = caravansOn(raid.cell, ctx).find((c) => c.key === raid.key);
    const wounded = b.fighters.filter(
      (f) => f.side === 'defend' && f.state === 'down' && !f.killed,
    );
    const choice = parties.find((x) => x.surrendered)?.surrendered;
    const order = choice ?? 'lead';
    const led =
      choice !== undefined && order === 'lead'
        ? wounded.map((_, i) => ledMerchant(i + 1, s.day))
        : [];
    takeCaravanSpoils(s, raid.parties, caravan?.cargo ?? {}, caravan?.coins ?? 0, led);
    if (choice === undefined) captureMerchants(s, raid, wounded, tick, out);
    // vzdaný kupec (bez volby zajatec) neutekl
    const escaped = b.fighters.filter(
      (f) =>
        f.side === 'defend' &&
        (f.state === 'flee' || f.state === 'fled') &&
        !f.killed &&
        (choice !== undefined || f.surrendered !== true),
    ).length;
    const left = order === 'leave' && !raid.key.startsWith(REFUGEE_PREFIX) ? wounded.length : 0;
    if (escaped + left > 0) raid.fled = escaped + left;
  }
  delete raid.battle;
  for (const p of parties) {
    if (b.outcome === 'defenders') turnHome(s, p);
    else {
      delete p.attack;
      stopRest(s, p, out);
    }
  }
}

/**
 * Kupci, kteří se vzdali (groups.md, řádek 43 – ozbrojený pod 50 zdraví), a ranění na bojišti jsou
 * zajatci skupiny (řádek 39; plán 2026-12-08-captives-forest-herds – Úloha 5): bez domova
 * (`home` null – 3 dny bez rozkazu odejdou ze světa), snímek odvedeného kupce s číslem z `nextId`
 * (čísla kupců jsou ve výpravě jedinečná), na místě, kde stojí; věznitel je ves prvního hloučku
 * skupin přepadení. Volba Pobít / Odvést / Nechat se nečte (jen starší body).
 */
function captureMerchants(
  s: JourneyState,
  raid: JourneyCaravanRaid,
  wounded: readonly Fighter[],
  tick: number,
  out: TickOut,
): void {
  const b = raid.battle!;
  const yielded = b.fighters.filter(
    (f) => f.side === 'defend' && f.surrendered === true && f.state !== 'down' && !f.killed,
  );
  const holder = s.groups.find((g) => raid.parties.includes(g.party));
  if (holder === undefined) return;
  const taken: TakenPerson[] = [...yielded, ...wounded].map((f) => ({
    person: ledMerchant(s.nextId++, s.day),
    home: null,
    cell: { ...raid.cell },
    pos: { x: f.pos.x, z: f.pos.z },
    health: f.health,
  }));
  takeCaptives(s, taken, groupHome(s, holder).villageId, tick, out);
}

/**
 * Odvedený kupec – muž ve věku `LED_MERCHANT_AGE_DAYS` (snímek s id v rámci karavany), křesťan
 * (Martin 8. 12. 2026: „Kupci jsou vždycky křesťané“ – groups.md, Doplnění při Úloze B14): doma se
 * usadí svobodný (`enslaveLed`).
 */
function ledMerchant(id: number, day: number): Person {
  return { ...ledSlave(id, day), faith: 'christian' };
}

/** Odvedený otrok karavany – muž ve věku `LED_MERCHANT_AGE_DAYS`, pohan: doma zůstane otrokem. */
function ledSlave(id: number, day: number): Person {
  return { id, bornDay: day - LED_MERCHANT_AGE_DAYS, dwellingId: -1, sex: 'male' };
}

/** Kdo z výpravy nese kořist přepadení – zdraví živí lidé skupin `parties`. */
function bearers(s: JourneyState, parties: readonly number[]): JourneyMember[] {
  const groups = new Set(s.groups.filter((g) => parties.includes(g.party)).map((g) => g.id));
  return s.members.filter((m) => m.status === 'active' && !m.wounded && groups.has(m.group));
}

/**
 * Kořist přepadené karavany (groups.md – bod 24 a 10; návrh Clauda): vozy karavany (`CARAVANS.carts`
 * čtyřkoláků) a voli (`CARAVANS.animals` – vycvičení voli spřežení) jdou za hloučkem po svých jako
 * stádo; zboží nákladu v ruce karavany do nosnosti – vozy karavany (`CARTS.loadKg`), lidé skupin
 * (`WAR.carryKg.man` bez jídla a kořisti, kterou nesou) a vozy skupin (bez jídla a kořisti) – po
 * druzích v pořadí `TRADE_GOODS`, kusové po celých kusech; zbytek zůstane kupcům. Mince a zlato nic
 * neváží – vezmou všechny. Otroci karavany (pohané) a odvedení kupci (křesťané) jdou jako odvedení
 * (`herd.people`).
 * Všechno jde se stádem výpravy (`JourneyHerd.goods`) a domů v `campaign-return`. Mutuje.
 */
export function takeCaravanSpoils(
  s: JourneyState,
  parties: readonly number[],
  cargo: TradeGoods,
  coins: number,
  led: readonly Person[],
): void {
  const people = bearers(s, parties);
  const groups = new Set(s.groups.filter((g) => parties.includes(g.party)).map((g) => g.id));
  let room = CARAVANS.carts * CARTS.loadKg['four-wheel'];
  for (const m of people) room += Math.max(0, WAR.carryKg.man - (m.foodKg ?? 0) - (m.lootKg ?? 0));
  for (const c of journeyCarts(s)) {
    if (groups.has(c.group)) room += Math.max(0, CARTS.loadKg[c.kind] - c.foodKg - (c.lootKg ?? 0));
  }
  const goods: TradeGoods = {
    fourWheelCarts: CARAVANS.carts,
    trainedOxen: CARAVANS.animals,
  };
  if (coins > 0) goods.coins = Math.floor(coins);
  const slaves: Person[] = [];
  for (const good of TRADE_GOODS) {
    const amount = cargo[good] ?? 0;
    if (amount <= EPS) continue;
    if (isPeopleGood(good)) {
      // otroci karavany jdou s kořistí jako odvedení (návrh Clauda)
      if (good === 'slaves') {
        const n = Math.floor(amount);
        for (let i = 0; i < n; i++) slaves.push(ledSlave(CARAVANS.people + 1 + i, s.day));
      }
      continue;
    }
    const kg = TRADE_GOOD_VALUES[good].carryKg;
    let take = kg > 0 ? Math.min(amount, room / kg) : amount;
    if (isPieceGood(good)) take = Math.floor(take + EPS);
    if (take <= EPS) continue;
    goods[good] = (goods[good] ?? 0) + take;
    room = Math.max(0, room - take * kg);
  }
  const group = s.herd?.group ?? people[0]?.group ?? s.groups.find((g) => groups.has(g.id))?.id;
  if (group === undefined) return;
  const herd = s.herd ?? { group, livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 } };
  const into = (herd.goods ??= {});
  for (const [good, amount] of Object.entries(goods) as [keyof TradeGoods, number][]) {
    into[good] = (into[good] ?? 0) + amount;
  }
  const all = [...led, ...slaves];
  if (all.length > 0) herd.people = [...(herd.people ?? []), ...structuredClone(all)];
  s.herd = herd;
}
