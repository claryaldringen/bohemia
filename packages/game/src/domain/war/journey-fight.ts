import { cloneData } from '../village/core/clone';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { VillageState } from '../village/types';
import {
  battleTick,
  formationSpot,
  openBattle,
  type BattleAttacker,
  type BattleField,
  type BattleState,
  type Fighter,
} from './battle';
import { cellKey, gridOf, MissingData, type TickContext, type TickOut } from './campaign-tick';
import { fightStrength } from './fight-strength';
import { homeVillage, riderHorse } from './journey-horses';
import { chooseFoe, sameTarget, standApart, stopRest, turnHome } from './journey-parties';
import type {
  FightTarget,
  JourneyFight,
  JourneyGroup,
  JourneyParty,
  JourneyState,
  PartyPresence,
} from './journey-types';
import type { Pos } from './march-grid';
import { sendGroup } from './movement';
import { dist2, inFight } from './orders';
import { partyDefenders } from './patrol-fight';
import { inSight } from './sight';
import { WAR } from './rules-war';
import { hoursPerTick, tickRandom } from './ticks';

// Útok a boj skupin výpravy (groups.md – body 2, 6–8; plán 2026-12-06-groups – Úloha A1,
// Rozhodnutí plánu 1–8): skupina s cílem `attack` jde k nejbližšímu hloučku cíle – skupiny jiné
// výpravy na své mapě (fakta světa kroku `partiesOn`, obnovená každý takt). Jakmile je cíl
// v dohledu kteréhokoli jejího hloučku (`inSight`), otevře se boj muž po muži (`battle.ts` – tentýž
// boj jako tažení a hlídka) na mřížce pochodu mapy bez opevnění: její lidé silou podle člověka
// (`fightStrength`) proti lidem hloučků cíle (`partyDefenders`). Každý takt `battleTick`, propis
// poloh, zdraví a ztrát útočníků; konec boje pošle zlomené domů, vítěze na další skupinu rodu ve
// válce v dohledu, jinak stojí a čekají. Boj patří útočníkovi – napadená výprava dostane záměry
// (`TickOut.fightCommands`, Úloha A2): `engaged` při otevření, `army-losses` a `released` na
// konci (i když výprava útočníka skončí uprostřed boje – `abandonFights`). Mutuje stav taktu (kopii,
// kterou `journeyTick` zahodí, chybí-li data); náhoda jen ze seedu výpravy, taktu a id boje.
// Ves reaguje (Úloha A5, Rozhodnutí plánu 13): hráč napadené skupiny dostane při otevření boje
// upozornění `party-attacked`. Stráž (groups.md, bod 20 – Martin 6. 12. 2026: „Mezi stráží
// a vojskem držícím místo není žádný rozdíl - jen v počtu“): hlídka za války sama zaútočí na
// nepřítele blíž než `WAR.holdPlaceM` (`guard`) a po útoku se vrátí na své místo (`guardAt`).

/**
 * Takt útoků a bojů výpravy (`journeyTick` po příkazech a čekání, před pohybem): napřed Stráž za
 * války (`guard` – nepřítel blízko dostane útok), pak skupiny s útokem mimo boj (přiblížení,
 * otevření boje, přidání do boje s týmž cílem), nakonec takt každého boje. Vrátí, zda někdo
 * z útočníků padl či byl raněn (`afterLosses`).
 */
export function fightTick(s: JourneyState, tick: number, ctx: TickContext, out: TickOut): boolean {
  for (const p of s.parties) {
    if (p.patrol !== undefined && p.phase === 'out' && p.attack === undefined && !p.engaged) {
      guard(s, p, ctx);
    }
  }
  for (const p of [...s.parties]) {
    if (p.attack !== undefined && !inBattle(s, p)) approach(s, p, tick, ctx, out);
  }
  let losses = false;
  for (const fight of [...(s.fights ?? [])]) {
    if (battleStep(s, fight, tick, ctx, out)) losses = true;
  }
  if (s.fights?.length === 0) delete s.fights;
  return losses;
}

/** Je skupina v některém boji výpravy? */
function inBattle(s: JourneyState, p: JourneyParty): boolean {
  return (s.fights ?? []).some((f) => f.parties.includes(p.id));
}

/** Hloučky skupiny s živými lidmi (pořadí `groups`). */
function mannedGroups(s: JourneyState, p: JourneyParty): JourneyGroup[] {
  const alive = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  return s.groups.filter((g) => g.party === p.id && alive.has(g.id));
}

/** Skupiny výprav na mapě (`partiesOn`); svět bez dotazu – žádné, nenačtené – `MissingData`. */
function presencesOn(cell: GridCell, ctx: TickContext): readonly PartyPresence[] {
  const on = ctx.world.partiesOn;
  if (on === undefined) return [];
  const found = on(cell);
  if (found === null) throw new MissingData([{ ...cell }], []);
  return found;
}

/** Hloučky cíle s lidmi na mapě `cell` (pořadí z fakt). */
type Spot = { pos: Pos; members: number[] };

function spotsOf(presence: PartyPresence | undefined, cell: GridCell): Spot[] {
  return (presence?.groups ?? []).filter((g) => sameCell(g.cell, cell) && g.members.length > 0);
}

/**
 * Stráž za války (groups.md, bod 20): skupina rodu ve válce (`enemyHouses`), jejíž hlouček je blíž
 * než `WAR.holdPlaceM` od některého hloučku Stráže na téže mapě a není v boji s jinou výpravou,
 * dostane útok – nejbližší (při shodě první z fakt). Místo Stráže (`guardAt`) je místo jejího
 * prvního hloučku – po útoku se tam vrátí (`endAttack`). V míru nic; mapy se čtou jen za války.
 */
function guard(s: JourneyState, p: JourneyParty, ctx: TickContext): void {
  const enemies = ctx.world.enemyHouses;
  if (enemies === undefined || enemies.size === 0) return;
  const own = mannedGroups(s, p);
  const first = own[0];
  if (first === undefined) return;
  // Stráž na cestě na své místo (po útoku, nebo hlídání zadané za chůze) – místem je cíl cesty
  const post = first.goal ?? first;
  const reach = WAR.holdPlaceM * WAR.holdPlaceM;
  const cells = new Map(own.map((g) => [cellKey(g.cell), g.cell]));
  let best: PartyPresence | null = null;
  let bestD = Infinity;
  for (const cell of cells.values()) {
    const here = own.filter((g) => sameCell(g.cell, cell));
    for (const x of presencesOn(cell, ctx)) {
      if (x.journeyId === s.id || !enemies.has(x.houseId) || fightsOther(s, x)) continue;
      for (const spot of spotsOf(x, cell)) {
        for (const g of here) {
          const d = dist2(g.pos, spot.pos);
          if (d <= reach && d < bestD) {
            best = x;
            bestD = d;
          }
        }
      }
    }
  }
  if (best === null) return;
  const { journeyId, partyId, playerId, houseId, villageId } = best;
  p.attack = { kind: 'party', journeyId, partyId, playerId, houseId, villageId };
  p.guardAt = { cell: { ...post.cell }, pos: { ...post.pos } };
}

/** Je skupina `x` v boji jiné výpravy než `s` (`engagedBy`)? */
function fightsOther(s: JourneyState, x: PartyPresence): boolean {
  return x.engagedBy !== null && x.engagedBy !== s.id;
}

/**
 * Přiblížení (Rozhodnutí plánu 4): cíl se hledá na mapách hloučků skupiny (v pořadí hloučků). Na
 * žádné není (odešel, výprava skončila, nemá lidi), nebo bojuje s jinou výpravou (`engagedBy` –
 * Rozhodnutí plánu 10) – útok skončí, skupina stojí a čeká (`stopRest`).
 * V dohledu – boj (`openFight`). Jinak jdou všechny hloučky k hloučku cíle nejbližšímu prvnímu z nich
 * na mapě cíle; cíl se obnoví, až hlouček stojí (došel, nebo nový útok) a cíl je jinde – po cestě
 * se úsek nepočítá znovu každý takt.
 */
function approach(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack!;
  const cells = new Map(own.map((g) => [cellKey(g.cell), g.cell]));
  let cell: GridCell | null = null;
  let spots: Spot[] = [];
  for (const c of cells.values()) {
    const presence = presencesOn(c, ctx).find((x) => sameTarget(x, t));
    // cíl už bojuje s jinou výpravou – útok se zahodí (Rozhodnutí plánu 10, Úloha A2)
    if (presence !== undefined && fightsOther(s, presence)) {
      endAttack(s, p, out);
      return;
    }
    spots = spotsOf(presence, c);
    if (spots.length > 0) {
      cell = c;
      break;
    }
  }
  if (cell === null) {
    endAttack(s, p, out);
    return;
  }
  const grid = gridOf(cell, s.day, ctx);
  const here = own.filter((g) => sameCell(g.cell, cell));
  if (here.some((g) => spots.some((x) => inSight(grid, g.pos, x.pos)))) {
    openFight(s, p, cell, spots, tick, ctx, out);
    return;
  }
  const lead = (here[0] ?? own[0]!).pos;
  const spot = nearest(lead, spots);
  for (const g of own) {
    const goal = g.goal;
    const walking = goal !== null && !g.arrived && sameCell(goal.cell, cell);
    const there =
      goal !== null && sameCell(goal.cell, cell) && samePos(g.orderedPos ?? goal.pos, spot.pos);
    if (walking || there) continue;
    sendGroup(g, { cell, pos: { ...spot.pos } });
  }
}

/**
 * Útok skončí (cíl odešel, nemá lidi, nikdo nemůže bojovat, boj vyhraný bez dalšího cíle) – skupina
 * stojí a čeká. Stráž, která útočila sama (`guardAt`) a hlídá dál, jde zpátky na své místo.
 */
function endAttack(s: JourneyState, p: JourneyParty, out: TickOut): void {
  const post = p.patrol !== undefined ? p.guardAt : undefined;
  delete p.attack;
  delete p.guardAt;
  stopRest(s, p, out);
  if (post === undefined) return;
  for (const g of s.groups) if (g.party === p.id) sendGroup(g, post);
  p.arrivedTick = null;
}

/**
 * Otevření boje (Rozhodnutí plánu 4–6): skupina zastaví, každý její člověk stojí ve vlastním hloučku
 * (`standApart` – poloha hloučku je poloha bojovníka). Bojují její živí nezranění lidé na mapě
 * cíle (`a:<id osoby>`, skupina boje = skupina výpravy s rozkazem „útočit na vše“, šik pět v řadě
 * po 2 m jako tažení) proti lidem hloučků cíle (`partyDefenders` – síla ze stavu domovské vsi
 * cíle, každý hlouček stojí u svého místa). Běží-li už boj výpravy s týmž cílem na téže mapě,
 * skupina se do něj přidá; jinak nový boj (`nextId`), útok na rod cíle (`attacks` – válka prvním
 * bojem, Rozhodnutí plánu 11) a cílové výpravě záměr `engaged` v tomto taktu (Rozhodnutí plánu 9).
 * Nikdo k boji (zranění, cíl bez lidí ve vsi) – útok skončí.
 */
function openFight(
  s: JourneyState,
  p: JourneyParty,
  cell: GridCell,
  spots: readonly Spot[],
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const t = p.attack!;
  const home = homeVillage(s, ctx);
  if (home === null) return;
  const field = fieldOf(s, cell, ctx);
  const attackers = attackersOf(s, p, home, cell, field);
  const running = (s.fights ?? []).find(
    (f) => sameTarget(f.target, t) && sameCell(f.cell, cell) && f.battle.outcome === 'ongoing',
  );
  if (attackers.length === 0) {
    endAttack(s, p, out);
    return;
  }
  const groups = [{ id: p.id, order: 'attack-all' as const, holdAt: null }];
  let fight: JourneyFight;
  if (running) {
    fight = running;
    const extra = openBattle({
      attackers,
      defenders: [],
      groups,
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    const ids = new Set(extra.fighters.map((f) => f.id));
    const b = fight.battle;
    b.fighters = [...b.fighters.filter((f) => !ids.has(f.id)), ...extra.fighters];
    b.groups = [...b.groups.filter((g) => g.side !== 'attack' || g.id !== p.id), ...extra.groups];
    fight.parties.push(p.id);
  } else {
    const targetHome = ctx.world.villageAt(t.villageId, s.day);
    if (targetHome === null && !ctx.world.villageGone?.(t.villageId)) {
      throw new MissingData([], [t.villageId]);
    }
    const defenders = targetHome ? partyDefenders(targetHome, spots, s.day) : [];
    if (defenders.length === 0) {
      endAttack(s, p, out);
      return;
    }
    const battle = openBattle({
      attackers,
      defenders,
      groups,
      commander: null,
      deputy: null,
      liveCommand: false,
    });
    battle.openTick = tick;
    const target = cloneData(t);
    delete target.personId;
    fight = {
      id: s.nextId++,
      target,
      cell: { ...cell },
      battle,
      parties: [p.id],
      openedTick: tick,
    };
    (s.fights ??= []).push(fight);
    (out.attacks ??= []).push({ defenderHouseId: t.houseId, day: s.day });
    (out.fightCommands ??= []).push({
      journeyId: t.journeyId,
      tick,
      body: { kind: 'engaged', party: t.partyId, by: { journeyId: s.id, fightId: fight.id } },
    });
    // ves reaguje (Rozhodnutí plánu 13): hráč napadené skupiny se to dozví – jméno rodu doplní worker
    out.notices.push({
      playerId: t.playerId,
      kind: 'party-attacked',
      payload: { villageId: t.villageId, houseId: s.houseId },
      gameDay: s.day,
    });
  }
  stopRest(s, p, out);
  p.arrivedTick = null;
  standApart(s, p);
  if (t.personId !== undefined) {
    const people = new Set(attackers.map((a) => a.member));
    chooseFoe(
      s,
      s.members.filter((m) => people.has(m.ref.personId)),
      t.personId,
    );
  }
}

/**
 * Útočníci skupiny `p` do boje na mapě `cell`: živí nezranění lidé, kteří jsou ve stavu domovské vsi
 * (`member` = id osoby), silou `fightStrength` (jezdec se svým koněm – `riderHorse`); šik po
 * hloučcích – pět v řadě po 2 m (`formationSpot` jako tažení).
 */
function attackersOf(
  s: JourneyState,
  p: JourneyParty,
  home: VillageState,
  cell: GridCell,
  field: BattleField,
): BattleAttacker[] {
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const people = new Map(home.people.map((x) => [x.id, x]));
  const rank = new Map<number, number>();
  const out: BattleAttacker[] = [];
  for (const m of s.members) {
    const g = groups.get(m.group);
    if (!g || g.party !== p.id || m.status !== 'active' || m.wounded) continue;
    const person = people.get(m.ref.personId);
    if (!person || !sameCell(g.cell, cell)) continue;
    const horse = m.mounted ? (riderHorse(home, person.id, m.horseId, s.day)?.horse ?? null) : null;
    const { strength, line, bowSkill } = fightStrength(home, person, s.day, horse);
    const k = rank.get(g.id) ?? 0;
    rank.set(g.id, k + 1);
    out.push({
      member: person.id,
      group: p.id,
      line,
      mounted: m.mounted,
      strength,
      ...(bowSkill !== undefined ? { bowSkill } : {}),
      health: m.health,
      pos: formationSpot(
        field.grid,
        { x: g.pos.x + ((k % 5) - 2) * 2, z: g.pos.z + Math.floor(k / 5) * 2 },
        g.pos,
      ),
    });
  }
  return out;
}

/** Bojiště: mřížka pochodu mapy v den taktu, bez opevnění (jako boj s hlídkou). */
function fieldOf(s: JourneyState, cell: GridCell, ctx: TickContext): BattleField {
  const map = ctx.world.landscapeOf(cell);
  if (map === null) throw new MissingData([{ ...cell }], []);
  return {
    grid: gridOf(cell, s.day, ctx),
    geo: map.landscape,
    forts: [],
    day: s.day,
    hoursPerTick: hoursPerTick(ctx.world.clock),
  };
}

/**
 * Takt boje: boj bez skupin výpravy (všechny odešly rozkazem či napadením – `leaveFights`) skončí
 * `withdrawn` bez taktu boje. Jinak bojovníci, jejichž člověk už v boji není, odejdou (`dropStrays`),
 * řízení podle kliku na člověka skončí s jeho pádem (`releaseChosen`), `battleTick` s náhodou
 * `fight:<id>`, propis útočníků (`syncAttackers`). Rozhodnutý boj skončí (`endFight`). Vrátí, zda
 * byly ztráty.
 */
function battleStep(
  s: JourneyState,
  fight: JourneyFight,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): boolean {
  const b = fight.battle;
  if (b.outcome === 'ongoing' && fight.parties.length === 0) b.outcome = 'withdrawn';
  let losses = false;
  if (b.outcome === 'ongoing') {
    const field = fieldOf(s, fight.cell, ctx);
    dropStrays(s, fight);
    releaseChosen(b);
    battleTick(b, field, tickRandom(s.seed, tick, `fight:${fight.id}`));
    losses = syncAttackers(s, fight, out);
  }
  if (b.outcome !== 'ongoing') endFight(s, fight, ctx, out);
  return losses;
}

/** Živí lidé výpravy ve skupinách boje – podle id bojovníka. */
function fightingPeople(s: JourneyState, fight: JourneyFight): Set<string> {
  const parties = new Set(fight.parties);
  const partyOfGroup = new Map(s.groups.map((g) => [g.id, g.party]));
  return new Set(
    s.members
      .filter((m) => m.status === 'active' && parties.has(partyOfGroup.get(m.group) ?? -1))
      .map((m) => `a:${m.ref.personId}`),
  );
}

/**
 * Bojovník útoku, jehož člověk ve skupině boje už není (zemřel doma – `homeDay`, odešel rozkazem),
 * v boji dál nejedná – je pryč z bojiště (`fled`).
 */
function dropStrays(s: JourneyState, fight: JourneyFight): void {
  const on = fightingPeople(s, fight);
  for (const f of fight.battle.fighters) {
    if (f.side !== 'attack' || on.has(f.id) || f.state === 'down' || f.state === 'fled') continue;
    f.state = 'fled';
    f.aim = null;
    f.chosen = null;
    f.goal = null;
    f.controlled = false;
  }
}

/**
 * Útočník řízený klikem na člověka (`chooseFoe`), jehož cíl už nebojuje (leží, utekl), bojuje zase
 * podle rozkazu skupiny – „útočit na vše“.
 */
function releaseChosen(b: BattleState): void {
  const byId = new Map(b.fighters.map((f) => [f.id, f]));
  for (const f of b.fighters) {
    if (f.side !== 'attack' || !f.controlled) continue;
    const foe = f.chosen === null ? undefined : byId.get(f.chosen);
    if (foe && inFight(foe)) continue;
    f.controlled = false;
    f.chosen = null;
    f.goal = null;
  }
}

/**
 * Propis útočníků po taktu boje (Rozhodnutí plánu 6; jako `syncStrikers` u lovu): hlouček člověka
 * stojí na místě jeho bojovníka, zdraví podle boje; ležící zabitý je `fallen`, raněný `wounded`
 * – domovská ves dostane `journey-casualty` s `by: 'army'` jednou za člověka.
 */
function syncAttackers(s: JourneyState, fight: JourneyFight, out: TickOut): boolean {
  const on = fightingPeople(s, fight);
  const fighters = new Map(fight.battle.fighters.map((f) => [f.id, f]));
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  let losses = false;
  for (const m of s.members) {
    const id = `a:${m.ref.personId}`;
    const f = fighters.get(id);
    const g = groups.get(m.group);
    if (!f || !g || !on.has(id)) continue;
    if (g.pos.x !== f.pos.x || g.pos.z !== f.pos.z) g.pos = { x: f.pos.x, z: f.pos.z };
    m.health = f.health;
    if (f.state !== 'down') continue;
    if (f.killed) m.status = 'fallen';
    else if (!m.wounded) {
      m.wounded = true;
      m.woundedDay ??= s.day;
    } else continue;
    losses = true;
    out.events.push({
      villageId: s.home.villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'journey-casualty',
        journeyId: s.id,
        personId: m.ref.personId,
        outcome: f.killed ? 'dead' : 'wounded',
        by: 'army',
      },
    });
  }
  return losses;
}

/**
 * Konec boje (Rozhodnutí plánu 7): boj ze stavu zmizí a napadená výprava dostane ztráty a propuštění
 * (`releaseTarget`). Útočníci zlomení (`defenders`) – skupiny boje jdou domů (`turnHome`). Jinak
 * (vyhráli, nebo boj skončil bez nich) zaútočí na další skupinu rodu ve válce v dohledu
 * (`nextTarget`), nebo stojí a po `JOURNEY.waitDays` jdou domů.
 */
function endFight(s: JourneyState, fight: JourneyFight, ctx: TickContext, out: TickOut): void {
  s.fights = (s.fights ?? []).filter((f) => f !== fight);
  releaseTarget(s, fight, out);
  for (const p of s.parties.filter((x) => fight.parties.includes(x.id))) {
    if (fight.battle.outcome === 'defenders') {
      turnHome(s, p);
      continue;
    }
    // Stráž, která útočila sama, další cíl nehledá – vrátí se na místo (`endAttack`)
    const next = p.guardAt !== undefined ? null : nextTarget(s, p, fight, ctx);
    if (next) p.attack = next;
    else endAttack(s, p, out);
  }
}

/**
 * Výprava útočníka končí (lidé doma či padlí, domovská ves zanikla) uprostřed boje (Úloha A2): boje
 * skončí (`withdrawn`) a napadené výpravy dostanou ztráty a propuštění
 * (`releaseTarget`) – jinak by jejich skupiny stály `engaged` navždy. Bez bojů nic.
 */
export function abandonFights(s: JourneyState, out: TickOut): void {
  for (const fight of s.fights ?? []) {
    if (fight.battle.outcome === 'ongoing') fight.battle.outcome = 'withdrawn';
    releaseTarget(s, fight, out);
  }
  delete s.fights;
}

/**
 * Záměry napadené výpravě po konci boje (groups.md – Rozhodnutí plánu 7; Úloha A2), oba v taktu
 * konce: ztráty obránců (`army-losses` – ležící zabití `fallen`, ostatní ležící `wounded`;
 * `turnHome`, vyhráli-li útočníci – obránci zlomení) a propuštění (`released`) s místem, kde obránci
 * stáli (`standingPlace`). Obojí nese boj (`by`) – ves ztráty použije jednou, propuštění platí jen
 * pro skupinu napadenou tímto bojem.
 */
function releaseTarget(s: JourneyState, fight: JourneyFight, out: TickOut): void {
  const t = fight.target;
  const b = fight.battle;
  const by = { journeyId: s.id, fightId: fight.id };
  const defenders = b.fighters.filter((f) => f.side === 'defend');
  const down = defenders.filter((f) => f.state === 'down');
  (out.fightCommands ??= []).push(
    {
      journeyId: t.journeyId,
      tick: s.tick,
      body: {
        kind: 'army-losses',
        party: t.partyId,
        fallen: down.filter((f) => f.killed).map((f) => f.ref),
        wounded: down.filter((f) => !f.killed).map((f) => f.ref),
        turnHome: b.outcome === 'attackers',
        by,
      },
    },
    {
      journeyId: t.journeyId,
      tick: s.tick,
      body: {
        kind: 'released',
        party: t.partyId,
        by: { ...by },
        at: standingPlace(defenders, fight.cell),
      },
    },
  );
}

/**
 * Kde obránci stáli na konci boje: místo živého obránce (i raněného) nejbližšího průměru jejich poloh
 * – průměr sám může padnout do neprůchodné buňky (návrh Clauda); při shodě první. Nikdo živý – null.
 */
function standingPlace(
  defenders: readonly Fighter[],
  cell: GridCell,
): { cell: GridCell; pos: Pos } | null {
  const living = defenders.filter((f) => f.state !== 'down' || !f.killed);
  if (living.length === 0) return null;
  let x = 0;
  let z = 0;
  for (const f of living) {
    x += f.pos.x;
    z += f.pos.z;
  }
  const mid = { x: x / living.length, z: z / living.length };
  let best = living[0]!;
  for (const f of living) if (dist2(mid, f.pos) < dist2(mid, best.pos)) best = f;
  return { cell: { ...cell }, pos: { x: best.pos.x, z: best.pos.z } };
}

/**
 * Další cíl po vyhraném boji: skupina jiné výpravy z rodu ve válce s rodem výpravy
 * (`enemyHouses`), která není v boji s jinou výpravou a kterou vidí některý hlouček skupiny na
 * mapě boje – nejbližší (při shodě první z fakt). Poražený cíl to není. Žádná – null.
 */
function nextTarget(
  s: JourneyState,
  p: JourneyParty,
  fight: JourneyFight,
  ctx: TickContext,
): FightTarget | null {
  const enemies = ctx.world.enemyHouses;
  if (enemies === undefined || enemies.size === 0) return null;
  const cell = fight.cell;
  const grid = gridOf(cell, s.day, ctx);
  const own = mannedGroups(s, p).filter((g) => sameCell(g.cell, cell));
  let best: PartyPresence | null = null;
  let bestD = Infinity;
  for (const x of presencesOn(cell, ctx)) {
    if (x.journeyId === s.id || !enemies.has(x.houseId)) continue;
    if (fightsOther(s, x) || sameTarget(fight.target, x)) continue;
    for (const spot of spotsOf(x, cell)) {
      for (const g of own) {
        const d = dist2(g.pos, spot.pos);
        if (d < bestD && inSight(grid, g.pos, spot.pos)) {
          best = x;
          bestD = d;
        }
      }
    }
  }
  if (best === null) return null;
  const { journeyId, partyId, playerId, houseId, villageId } = best;
  return { kind: 'party', journeyId, partyId, playerId, houseId, villageId };
}

/** Hlouček cíle nejblíž místu `from` (při shodě první). */
function nearest(from: Pos, spots: readonly Spot[]): Spot {
  let best = spots[0]!;
  for (const x of spots) if (dist2(from, x.pos) < dist2(from, best.pos)) best = x;
  return best;
}

const samePos = (a: Pos, b: Pos): boolean => a.x === b.x && a.z === b.z;
