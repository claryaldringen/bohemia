import type { VillageEventBody } from '../village/core/inbox';
import type { HerdSpecies, Person, PersonRef, Prisoner, VillageState } from '../village/types';
import { isLineMan } from '../village/people/dynasty';
import { AGE } from '../village/rules';
import { createRandom, deriveSeed } from '../landscape/random';
import { surrenders } from './surrender';
import type { CampaignGuard, CampaignMap } from './war-types';
import { partyDefenders, patrolFightEnd, patrolInSight, targetPatrolSpots } from './patrol-fight';
import {
  villageBattleForts,
  battleTick,
  openBattle,
  rankSpot,
  type BattleAttacker,
  type BattleField,
  type BattleState,
  type NewBattle,
} from './battle';
import { defenderRoster, type Defender, type GuardGuest } from './defenders';
import { ageYears, isAway } from '../village/people/people';
import {
  carriesPlague,
  plagueCarriedUntil,
  villageHasPlague,
} from '../village/disasters/plague-carriers';
import { stewardDefends } from './flight';
import { withGatesShut } from './gate-overlay';
import { refugeRout } from './rout';
import { planDefense, type RefugeLoad } from './stance';
import {
  lootCapacity,
  lootTotals,
  guardPrisonerKey,
  noLoot,
  prisonerKey,
  raidChronicle,
  keptGrainKg,
  raidLoot,
  sumLoot,
  type RaidResult,
} from './raid-apply';
import type { Pos } from './march-grid';
import { WAR } from './rules-war';
import { quiverOf, sweepField, type FieldSweep } from './arrows';
import { personHasBow, personQuiver } from './fight-strength';
import { discoverBuildings } from './sight';
import { inFight } from './orders';
import { hoursPerTick, tickRandom } from './ticks';
import { isWarned } from './alarm';
import { alarmTaken, withoutTaken } from './evacuation';
import {
  gridOf,
  MissingData,
  sameCell,
  villageEvent,
  type TickContext,
  type TickOut,
} from './tick-context';
import { memberStrength, type RaidHooks, type RaidHost } from './raid-host';

// Nájezd – boj u vsi či s hlídkou, výsledek, kořist a zajetí (plán 2026-12-06-groups – Úloha B3:
// přesun z campaign.ts (zrušené tažení) beze změny chování). Funkce čtou jen `RaidHost` – část stavu tažení, kterou
// splní i skupina výpravy (Úloha B4); co nájezd nechá na hostiteli (obrat domů, velení v boji,
// pohled na mapu), volá přes `RaidHooks`. Jen det-math (`domain/war/**`).

/**
 * Takt na mapě cíle – boj muž po muži (war.md – Boj; Ú6.8). První takt postaví bojiště: obránce
 * vsi ve výchozím postoji u domů (`defenderRoster`; postoje, včasný útěk a skryté jámy – Ú6.9)
 * a muže tažení u jejich skupin; každý takt pak `battleTick` s náhodou taktu.
 * Konec boje: útočníci drží bojiště → kořist a škody ve vsi (Ú6.10), zajetí raněných mužů rodu
 * a vzdaných (Ú6.11), pak domů; útočníci poraženi → domů (rozpad po hloučcích, prchající domů
 * a rozhodnutí NPC velitele – Ú6.12; raněné na bojišti zajme obránce – Ú6.11). Cíl hlídka
 * (Úloha 12): obránci jsou muži hlídky (`patrolBattle`); odešla-li z dohledu, vojsko jde domů.
 * Obrat domů, velení v boji a pohled na mapu cíle patří hostiteli (`hooks`).
 */
export function raidTick(
  s: RaidHost,
  tick: number,
  ctx: TickContext,
  out: TickOut,
  hooks: RaidHooks,
): void {
  // vlastní vojska a vojska pána a vazalů jsou neškodná – nikdo neútočí ani neutíká
  if (!s.battle && ctx.world.harmless?.(s.target.villageId, s.playerId)) {
    hooks.turnBack('arrived');
    return;
  }
  const field = battleFieldOf(s, ctx);
  if (!s.battle) {
    const battle = s.target.patrol ? patrolBattle(s, ctx, field) : villageBattle(s, ctx, field);
    if (battle === null) {
      hooks.turnBack('arrived');
      return;
    }
    s.battle = battle;
    s.battle.openTick = tick;
    // přítomný hráč se dozví, že u vsi stojí cizí vojsko (war.md – Obránci: Přítomný hráč)
    const watcher = s.target.patrol ? null : ctx.world.watcherOf?.(s.target.villageId);
    if (watcher && watcher.playerId !== s.playerId) {
      out.notices.push({
        playerId: watcher.playerId,
        kind: 'foreign-army',
        payload: { villageId: s.target.villageId, name: watcher.name },
        gameDay: s.day,
      });
    }
  }
  hooks.syncControl();
  hooks.beforeTick();
  battleTick(s.battle, field, tickRandom(s.seed, tick, 'battle'));
  discover(s, s.battle, field, ctx);
  hooks.lookAtTarget(attackEyes(s.battle));
  const fallenBefore = new Set(s.members.flatMap((m, i) => (m.status === 'fallen' ? [i] : [])));
  syncMembers(s, s.battle);
  // padlý muž rodu – smrt a nástupnictví ve vsi hned (war.md – Ztráty), ne až po návratu
  s.members.forEach((m, i) => {
    if (m.line && m.status === 'fallen' && !fallenBefore.has(i)) {
      post(s, out, m.ref.villageId, {
        kind: 'line-man-fell',
        personId: m.ref.personId,
        campaignId: s.id,
      });
    }
  });
  // padlí, ranění, odvedení, kořist a průlomy jdou do vsí jako vnější události (rozhodnutí 13 –
  // `reportRaid` na konci taktu)
  if (s.battle.outcome === 'attackers') hooks.turnBack('arrived');
  else if (s.battle.outcome === 'defenders') hooks.turnBack('routed');
}

/**
 * Mlha války (war.md – Mlha války; Ú6.14): stavby cílové vsi, na které dohlédl kterýkoli muž
 * tažení na nohou, zůstanou objevené (`discovered`). Ves, která už na mapě není, nemá co objevit.
 */
function discover(s: RaidHost, battle: BattleState, field: BattleField, ctx: TickContext): void {
  const map = ctx.world.landscapeOf(s.target.cell);
  if (!map || !targetOnMap(s, map)) return;
  const village = ctx.world.villageAt(s.target.villageId, s.day);
  if (village === null) throw new MissingData([], [s.target.villageId]);
  s.discovered = discoverBuildings(s.discovered, village.dwellings, attackEyes(battle), field.grid);
}

/** Oči útoku v boji – muži tažení, kteří bojují (ne ležící ani prchající). */
function attackEyes(battle: BattleState): Pos[] {
  return battle.fighters.filter((f) => f.side === 'attack' && inFight(f)).map((f) => f.pos);
}

export const sameRef = (a: PersonRef, b: PersonRef): boolean =>
  a.villageId === b.villageId && a.personId === b.personId;

/** Bojiště v den `s.day`: mřížka mapy cíle (stojící mosty jsou v ní) a opevnění cílové vsi. */
export function battleFieldOf(s: RaidHost, ctx: TickContext): BattleField {
  const map = ctx.world.landscapeOf(s.target.cell);
  if (map === null) throw new MissingData([{ ...s.target.cell }], []);
  const grid = gridOf(s.target.cell, s.day, ctx);
  // brány zavřené správcem výpravy, které ves ještě nezná (`ctx.gatesShut` – překryv)
  const shut = ctx.gatesShut?.(s.target.villageId, s.day) === true;
  const key = `${s.target.villageId}@${s.day}${shut ? ':shut' : ''}`;
  const onMap = targetOnMap(s, map);
  let forts = onMap ? ctx.forts.get(key) : [];
  if (!forts) {
    const village = ctx.world.villageAt(s.target.villageId, s.day);
    if (village === null) throw new MissingData([], [s.target.villageId]);
    const gated = shut ? withGatesShut(village) : village;
    forts = villageBattleForts(map.landscape, village, s.day, gated.fortifications ?? []);
    ctx.forts.set(key, forts);
    ctx.fuel.set(key, forts.length > 0 ? fuelOf(village) : []);
  }
  const fuel = onMap ? (ctx.fuel.get(key) ?? []) : [];
  return {
    grid,
    geo: map.landscape,
    forts,
    day: s.day,
    hoursPerTick: hoursPerTick(ctx.world.clock),
    ...(fuel.length > 0 ? { fuel } : {}),
  };
}

/**
 * Je cílová ves na mapě cíle? Cíl hlídka (Úloha 12) nikdy – boj bez vsi, i když tam stojí ves
 * hlídky.
 */
export function targetOnMap(s: RaidHost, map: CampaignMap): boolean {
  return s.target.patrol === undefined && map.villageIds.includes(s.target.villageId);
}

/**
 * Dříví vsi na otepi (fortifications.md – Přechod hradby – Oheň): hromady klád s kládami; les
 * bere boj z mřížky.
 */
function fuelOf(village: VillageState): Pos[] {
  return (village.logStacks ?? []).filter((x) => x.logs > 0).map((x) => ({ x: x.x, z: x.z }));
}

/**
 * Muži tažení do boje – kdo stojí na nohou na mapě cíle; šik po skupinách (`rankSpot` – pět v řadě
 * po 2 m), ať muži nestojí v jednom bodě; místo, kam boj nevstoupí (hustý les u průseku, voda, sráz,
 * skála), nahradí nejbližší průchodná buňka téže oblasti jako skupina (`formationSpot`).
 */
function battleAttackers(s: RaidHost, field: BattleField): BattleAttacker[] {
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const attackers = s.members.flatMap((m, member) => {
    const g = groups.get(m.group);
    if (m.status !== 'active' || m.wounded || !g || !sameCell(g.cell, s.target.cell)) return [];
    return [{ member, group: m.group, m, g }];
  });
  const rank = new Map<number, number>();
  return attackers.map(({ member, group, m, g }) => {
    const k = rank.get(group) ?? 0;
    rank.set(group, k + 1);
    return {
      member,
      group,
      line: m.line,
      mounted: m.mounted,
      strength: memberStrength(m),
      ...(m.bowSkill !== undefined ? { bowSkill: m.bowSkill } : {}),
      ...(m.hasBow !== undefined ? { bow: m.hasBow } : {}),
      ...(m.quiver !== undefined ? { quiver: m.quiver } : {}),
      ...(m.bowStrength !== undefined ? { bowStrength: m.bowStrength } : {}),
      health: m.health,
      pos: rankSpot(field.grid, g.pos, k),
      ...(m.unarmed ? {} : { armed: true as const }),
    };
  });
}

/**
 * Muži, kteří k běžícímu boji přibyli (druhá skupina výpravy u nájezdu – `joinRaid`, groups.md,
 * bod 30): kdo stojí na nohou na mapě cíle a v boji ještě není, vstoupí do něj u svého hloučku
 * (šik jako na začátku – `battleAttackers`); nový hlouček dostane skupinu boje. Rozhodnutý boj ani
 * boj bez nových nic nezmění. Volá jen nájezd skupiny (`raidStep`) – tažení beze změny (Úloha B3).
 */
export function admitAttackers(s: RaidHost, ctx: TickContext): void {
  const b = s.battle;
  if (!b || b.outcome !== 'ongoing') return;
  const inBattle = new Set(b.fighters.flatMap((f) => (f.side === 'attack' ? [f.ref] : [])));
  const onTarget = new Set(
    s.groups.filter((g) => sameCell(g.cell, s.target.cell)).map((g) => g.id),
  );
  const fresh = s.members.some(
    (m, i) => m.status === 'active' && !m.wounded && onTarget.has(m.group) && !inBattle.has(i),
  );
  if (!fresh) return;
  const attackers = battleAttackers(s, battleFieldOf(s, ctx)).filter(
    (a) => !inBattle.has(a.member),
  );
  const known = new Set(b.groups.flatMap((g) => (g.side === 'attack' ? [g.id] : [])));
  const added = openBattle({
    attackers,
    defenders: [],
    groups: battleGroups(s).filter((g) => !known.has(g.id)),
    commander: null,
    deputy: null,
    liveCommand: false,
  });
  b.fighters.push(...added.fighters);
  b.groups.push(...added.groups);
}

/** Skupiny tažení do boje – rozkaz, místo držení, způsob prolomení a cíl hloučku. */
function battleGroups(s: RaidHost): NewBattle['groups'] {
  return s.groups.map((g) => ({
    id: g.id,
    order: g.order,
    holdAt: g.holdAt ?? null,
    ...(g.assault ? { assault: g.assault } : {}),
    ...(g.objective ? { objective: g.objective } : {}),
  }));
}

/**
 * Výchozí boj s hlídkou (patrols.md – Vojsko proti hlídce, bod 4): muži tažení na mapě cíle proti
 * mužům všech hloučků napadené hlídky (`partyDefenders` – síla ze stavu domovské vsi). Hlídka,
 * kterou žádný muž vojska nevidí (odešla z dohledu), boj nezačne – null.
 */
function patrolBattle(s: RaidHost, ctx: TickContext, field: BattleField): BattleState | null {
  const spots = targetPatrolSpots(s, ctx);
  if (!patrolInSight(s, spots)) return null;
  const homeId = s.target.patrol!.homeVillageId;
  const home = ctx.world.villageAt(homeId, s.day);
  if (home === null) throw new MissingData([], [homeId]);
  return openBattle({
    attackers: battleAttackers(s, field),
    defenders: partyDefenders(home, spots, s.day, field.grid),
    groups: battleGroups(s),
    commander: indexOf(s, s.commander),
    deputy: s.deputy ? indexOf(s, s.deputy) : null,
    liveCommand: s.liveCommand,
  });
}

/** Výchozí boj: muži tažení na mapě cíle, kteří stojí na nohou, a obránci vsi. */
function villageBattle(s: RaidHost, ctx: TickContext, field: BattleField): BattleState {
  // ves na mapě cíle už není (zanikla, odešla) – nikdo nebrání
  const onMap = ctx.world.landscapeOf(s.target.cell)?.villageIds.includes(s.target.villageId);
  const village = onMap ? ctx.world.villageAt(s.target.villageId, s.day) : null;
  if (onMap && village === null) throw new MissingData([], [s.target.villageId]);
  const fighters = battleAttackers(s, field);
  // Ú6.10 / aplikace: muži rodu v jiných vsích hráče (`lineMenElsewhere`) – zatím jen tato ves.
  // Ves se podle rozhodnutí správce rozdělí dřív, než dojde na boj (útěk, útočiště, vzdání – Ú6.9).
  // hosté z ochrany pánem se brání se vsí (vassalage.md – Ochrana vojskem);
  // muži uprchlíků v hradišti také (war.md – Varování – Místo v hradišti; plán 2026-11-09, Úloha 9)
  const { guests, refugees } = village
    ? guardGuestsOf(s, village, ctx)
    : { guests: [], refugees: 0 };
  if (guests.length > 0) {
    s.guards = guests.map(({ guard }) => guard);
  }
  // kdo dnes s tažením odešel (posel – Úloha 5), v boji nestojí (stav vsi je ze včerejška)
  const home = village
    ? withoutTaken(village, alarmTaken(s, s.target.villageId, s.day, ctx.world.clock))
    : null;
  const defenders = home
    ? defenderRoster(home, s.day, { guests: guests.map(({ guest }) => guest) })
    : [];
  const refugeLoad = home ? refugeLoadOf(home, guests, defenders, refugees) : undefined;
  const plan = home
    ? planDefense({
        state: home,
        day: s.day,
        // rozhodne správce (groups.md, řádky 52–53 – postoj vsi je zrušený): aspoň 1,5× síla
        // nepřítele → bránit se, jinak utéct – i bez varování (návrh Clauda 9. 12. 2026)
        stance: stewardDefends(
          fighters,
          defenders.filter((d) => d.armed),
        )
          ? 'defend'
          : 'flee',
        defenders,
        attackers: fighters.map((a) => ({ pos: a.pos, mounted: a.mounted })),
        field,
        // ves o vojsku ví (vesničan, posel – Úloha 2 plánu 2026-11-09), nebo ji varoval posel
        // starého tažení (Ú6.7 – `armySeen` jen ze starých bodů) – postoj dřív
        warned: isWarned(s, s.target.villageId, s.tick) || home.armySeen?.campaignId === s.id,
        ...(refugeLoad ? { refugeLoad } : {}),
      })
    : null;
  return openBattle({
    attackers: fighters,
    ...(plan ? { shelter: plan.shelter } : {}),
    defenders: plan ? plan.fighters : [],
    groups: battleGroups(s),
    commander: indexOf(s, s.commander),
    deputy: s.deputy ? indexOf(s, s.deputy) : null,
    liveCommand: s.liveCommand,
  });
}

/**
 * Hosté z ochrany i ze svolání v cílové vsi (`guests` druhu `protection` / `service`), kteří jsou
 * opravdu tam: osoba ve stavu domovské vsi (ke dni `s.day − 1` – jinak takt čeká) je pryč u této vsi s týmž druhem a od 16 let.
 * Uprchlíci v hradišti (druh `refuge` – war.md, Varování – Místo v hradišti): muži od 16 let
 * (`refugeeFighter`) jsou hosté v boji, ostatní přítomní jen v počtu `refugees` (zabírají útočiště).
 * Pořadí podle domovské vsi a osoby; čísla v boji −1, −2, …
 */
function guardGuestsOf(
  s: RaidHost,
  village: VillageState,
  ctx: TickContext,
): { guests: { guest: GuardGuest; guard: CampaignGuard }[]; refugees: number } {
  const entries = (village.guests ?? [])
    .filter((g) => g.kind === 'protection' || g.kind === 'service' || g.kind === 'refuge')
    .map((g) => ({ ref: g.ref, kind: g.kind as 'protection' | 'service' | 'refuge' }))
    .sort((a, b) =>
      a.ref.villageId === b.ref.villageId
        ? a.ref.personId - b.ref.personId
        : a.ref.villageId < b.ref.villageId
          ? -1
          : 1,
    );
  const refs = entries.map((e) => e.ref);
  const missing = [...new Set(refs.map((r) => r.villageId))].filter(
    (id) => ctx.world.villageAt(id, s.day) === null,
  );
  if (missing.length > 0) throw new MissingData([], missing);
  const out: { guest: GuardGuest; guard: CampaignGuard }[] = [];
  let refugees = 0;
  for (const { ref, kind } of entries) {
    const home = ctx.world.villageAt(ref.villageId, s.day)!;
    const p = home.people.find((x) => x.id === ref.personId);
    if (!p || p.away?.kind !== kind || p.away.hostVillageId !== s.target.villageId) continue;
    if (!isAway(p, s.day)) continue;
    const refugee = kind === 'refuge';
    if (refugee && !refugeeFighter(p, s.day)) {
      refugees++;
      continue;
    }
    if (ageYears(p.bornDay, s.day) < WAR.army.minAge) continue;
    const id = -(out.length + 1);
    out.push({
      guest: { id, person: structuredClone(p), ...(refugee ? { refugee: true as const } : {}) },
      guard: {
        id,
        ...(kind === 'protection' ? {} : { kind }),
        ref: { ...ref },
        ...(p.name === undefined ? {} : { name: p.name }),
        ...(p.noble ? { noble: true as const } : {}),
        ...(refugee && !p.line && !p.noble ? { villager: true as const } : {}),
      },
    });
  }
  return { guests: out, refugees };
}

/**
 * Bojuje uprchlík v hradišti (plán 2026-11-09 – Otevřené 9)? Muž od 16 let (`WAR.army.minAge`) – muž
 * rodu v každém věku, vesničan do stáří (`AGE.elder` – jako obránce doma); ženy, děti a starší
 * nebojují.
 */
function refugeeFighter(p: Person, day: number): boolean {
  const age = ageYears(p.bornDay, day);
  return p.sex === 'male' && age >= WAR.army.minAge && (isLineMan(p) || age < AGE.elder);
}

/**
 * Uprchlíci v hradišti, kteří nebojují (`StanceInput.refugeLoad`): ženy, děti a starší (`refugees`)
 * a ranění muži (host bez místa v soupisu obránců), se stády pobytů (`RefugeStay.herd`). Bez
 * uprchlíků undefined – rozdělení vsi jako dřív.
 */
function refugeLoadOf(
  village: VillageState,
  guests: readonly { guest: GuardGuest }[],
  defenders: readonly Defender[],
  refugees: number,
): RefugeLoad | undefined {
  const men = guests.filter(({ guest }) => guest.refugee).length;
  const herd: Record<HerdSpecies, number> = { sheep: 0, goat: 0, pig: 0, cow: 0 };
  for (const stay of village.refugeStays ?? []) {
    for (const sp of Object.keys(herd) as HerdSpecies[]) herd[sp] += Math.max(0, stay.herd[sp]);
  }
  if (men === 0 && refugees === 0 && !Object.values(herd).some((n) => n > 0)) return undefined;
  const wounded = men - defenders.filter((d) => d.refugee).length;
  return { people: refugees + wounded, herd };
}

function indexOf(s: RaidHost, ref: PersonRef): number | null {
  const i = s.members.findIndex((m) => sameRef(m.ref, ref));
  return i < 0 ? null : i;
}

/** Zdraví a ztráty mužů tažení z boje: padlý `fallen`, raněný `wounded` (zpomalí návrat). */
function syncMembers(s: RaidHost, b: BattleState): void {
  for (const f of b.fighters) {
    const m = f.side === 'attack' ? s.members[f.ref] : undefined;
    if (!m || m.status !== 'active') continue;
    m.health = f.health;
    // toulec po boji a sbírání (archery.md – Pravidla 4 a 5; plný – pole zmizí)
    if (f.bow) {
      const left = quiverOf(f);
      if (left >= WAR.archery.quiver) delete m.quiver;
      else m.quiver = left;
    }
    if (f.state !== 'down') continue;
    if (f.killed) m.status = 'fallen';
    else {
      m.wounded = true;
      m.woundedDay ??= s.day;
    }
  }
}

/**
 * Konec boje pro tažení: skupiny se sejdou tam, kde stojí jejich muži (velitel, jinak první
 * na nohou), a jdou odtud. Ustoupí-li velitel, jeho muži spořádaně s ním (war.md – Boj).
 */
export function leaveBattle(s: RaidHost): void {
  const b = s.battle;
  if (!b) return;
  if (b.outcome === 'ongoing') b.outcome = 'withdrawn';
  syncMembers(s, b);
  const lead = b.fighters.find((f) => f.id === b.commander && f.state !== 'down');
  for (const g of s.groups) {
    const men = b.fighters.filter(
      (f) => f.side === 'attack' && f.group === g.id && f.state !== 'down',
    );
    const at = men.find((f) => f.id === lead?.id) ?? men[0];
    if (at) g.pos = { ...at.pos };
  }
}

/** Událost do schránky vsi na následující den (rozhodnutí 13); `ref` = takt a pořadí v něm. */
export function post(s: RaidHost, out: TickOut, villageId: string, body: VillageEventBody): void {
  villageEvent(s, out, villageId, s.day + 1, body);
}

/**
 * Výsledek nájezdu (war.md – Ztráty, Kořist; Ú6.10) – jednou, když boj skončí: padlí a ranění
 * obránci; drží-li útočníci bojiště, i odvedení (vzdaní – rozkaz `surrendered`, výchozí odvést;
 * muže rodu a šlechtice zajme až Ú6.11) a kořist do nosnosti. Napadená ves dostane `raid-result`
 * a průlomy opevnění, ves shromaždiště zápis do kroniky; kořist a odvedení jdou s vojskem.
 * `capacityKg` – nosnost kořisti hostitele (skupina výpravy: lidé a vozy – `journey-raid.ts`);
 * chybí – nosnost tažení (`lootCapacity`).
 */
export function reportRaid(s: RaidHost, ctx: TickContext, out: TickOut, capacityKg?: number): void {
  const b = s.battle;
  if (!b || b.outcome === 'ongoing' || s.raidDay !== undefined) return;
  // bojiště po boji (archery.md – Pravidla 5.4): střelci strany, která ho drží, si doplní toulce;
  // zbytek šípů a luky padlých a vzdaných jsou kořist útočníka (`loot.arms`), nebo obrany
  const sweep = sweepField(b);
  if (sweep) {
    syncMembers(s, b);
    if (sweep.side === 'attack' && (sweep.arrows > 0 || sweep.bows > 0)) {
      const arms = (s.loot.arms ??= { arrows: 0, bows: 0 });
      arms.arrows += sweep.arrows;
      arms.bows += sweep.bows;
    }
  }
  if (s.target.patrol) {
    // boj s hlídkou (Úloha 12): ztráty výpravě a útok, kterým vzniká válka – bez vsi a kořisti
    s.raidDay = s.day;
    const field =
      sweep?.side === 'defend' && (sweep.arrows > 0 || sweep.bows > 0)
        ? { arrows: sweep.arrows, bows: sweep.bows }
        : null;
    const { command, attack } = patrolFightEnd(s, b, field);
    (out.journeyCommands ??= []).push(command);
    (out.attacks ??= []).push(attack);
    return;
  }
  const map = ctx.world.landscapeOf(s.target.cell);
  if (map === null) throw new MissingData([{ ...s.target.cell }], []);
  let village: VillageState | null = null;
  if (map.villageIds.includes(s.target.villageId)) {
    village = ctx.world.villageAt(s.target.villageId, s.day);
    if (village === null) throw new MissingData([], [s.target.villageId]);
  }
  s.raidDay = s.day;
  if (village === null) return;
  // co tažení z vsi dnes odvedlo (posel, skupina uprchlíků – Úloha 8), stav vsi ještě nezná
  const home = withoutTaken(village, alarmTaken(s, s.target.villageId, s.day, ctx.world.clock));
  const full = raidResultOf(s, b, home, ctx, capacityKg);
  yieldedArms(s, b, home, full);
  // jídlo jen z domů (Úloha 4 plánu 2026-12-09-house-plunder): co lidé odnesli, v domech není
  if (s.housesOnly && b.outcome === 'attackers') {
    s.keptGrainKg = keptGrainKg({
      village: home,
      day: s.day,
      shelter: b.shelter,
      refugeTaken: refugeTakenOf(b),
    });
  }
  // hosté z ochrany: ztráty jdou do domovských vsí, napadená ves dostane jen své lidi
  const guards = new Map((s.guards ?? []).map((g) => [g.id, g]));
  const own = (ids: readonly number[]): number[] => ids.filter((id) => !guards.has(id));
  const result: RaidResult = {
    ...full,
    fallen: own(full.fallen),
    wounded: own(full.wounded),
    ...villageArms(b, sweep),
  };
  const hostCaptured = own(full.captured ?? []);
  if (hostCaptured.length > 0) result.captured = hostCaptured;
  else delete result.captured;
  // jednotky výpravy: zajetí vsi zapíše `captives-taken` od výpravy (klíč a věznitel jednotky)
  if (hostCaptured.length === 0 || s.captivesAsUnits) delete result.captorVillageId;
  // mor (disasters.md – Mor; plán nákaz – Úloha 11): nakažené vojsko ho přinese do vyplenené vsi
  // (i zavřené), ves s morem nakazí vojsko – kořist, odvedení a zajatci jdou s ním
  if (carriesPlague(s.plagueUntil, s.day)) result.plague = true;
  if (villageHasPlague(village)) s.plagueUntil = plagueCarriedUntil(s.plagueUntil, s.day);
  post(s, out, s.target.villageId, { kind: 'raid-result', result });
  const guardCaptured = reportGuards(s, out, full, guards, guestQuivers(b, guards));
  for (const [fortificationId, report] of breachesOf(b, village)) {
    post(s, out, s.target.villageId, { kind: 'fortification-breach', fortificationId, ...report });
  }
  // kronika útočníka počítá i hosty z ochrany – padli a byli zajati v tomto nájezdu
  const counts = {
    fallen: full.fallen.length,
    wounded: full.wounded.length,
    led: full.led.length + (s.captivesAsUnits ? (full.captured?.length ?? 0) : 0),
    loot: full.loot,
  };
  post(s, out, s.assembly.villageId, {
    kind: 'chronicle',
    event: raidChronicle(s.day + 1, full, counts),
  });
  const totals = lootTotals(result.loot);
  if (s.captivesAsUnits) takeUnits(s, b, home, hostCaptured, guardCaptured, ctx);
  const prisoners = s.captivesAsUnits
    ? []
    : [
        ...capturedPrisoners(s, home, hostCaptured),
        ...guardCaptured.map((g) => guardPrisoner(s, g)),
      ];
  const people = [...(s.loot.people ?? []), ...ledPeople(home, result.led)];
  const allPrisoners = [...(s.loot.prisoners ?? []), ...prisoners];
  s.loot = {
    foodKg: s.loot.foodKg + totals.foodKg,
    herd: s.loot.herd + totals.herd,
    // kořist z dostižených uprchlíků (Úloha 8) se sloučí
    detail: s.loot.detail ? sumLoot(s.loot.detail, result.loot) : structuredClone(result.loot),
    // šípy a luky z bojiště (`sweepField`, `yieldedArms`)
    ...(s.loot.arms ? { arms: s.loot.arms } : {}),
    // odvedení a zajatí poslové a uprchlíci (Úloha 5, 8) zůstávají v kořisti
    ...(people.length > 0 ? { people } : {}),
    ...(allPrisoners.length > 0 ? { prisoners: allPrisoners } : {}),
  };
  for (const personId of [...result.led, ...hostCaptured]) {
    s.captives.push({ villageId: s.target.villageId, personId });
  }
  for (const g of guardCaptured) s.captives.push({ ...g.ref });
}

/**
 * Zajatí nájezdu výpravy do `taken` (Úloha 5): lidé napadené vsi ze stavu `home`, hosté z ochrany
 * ze stavu své vsi (ke dni nájezdu – nenačtená, takt čeká); místo a zdraví bojovníka, kdo nebojoval
 * (vzdaní doma, v útočišti), stojí u vsi (`target.pos`).
 */
function takeUnits(
  s: RaidHost,
  b: BattleState,
  home: VillageState,
  captured: readonly number[],
  guards: readonly CampaignGuard[],
  ctx: TickContext,
): void {
  const fighters = new Map(b.fighters.filter((f) => f.side === 'defend').map((f) => [f.ref, f]));
  const people = new Map(home.people.map((p) => [p.id, p]));
  const take = (id: number, villageId: string, person: Person | undefined): void => {
    if (person === undefined) return;
    const f = fighters.get(id);
    (s.taken ??= []).push({
      villageId,
      person: structuredClone(person),
      cell: { ...s.target.cell },
      pos: f ? { x: f.pos.x, z: f.pos.z } : { ...s.target.pos },
      ...(f ? { health: f.health } : {}),
    });
  };
  for (const id of [...captured].sort((x, y) => x - y))
    take(id, s.target.villageId, people.get(id));
  for (const g of guards) {
    const village = ctx.world.villageAt(g.ref.villageId, s.day);
    if (village === null) throw new MissingData([], [g.ref.villageId]);
    const person = village.people.find((p) => p.id === g.ref.personId);
    take(g.id, g.ref.villageId, person);
  }
}

/**
 * Toulce hostů z ochrany, kteří po boji stojí na nohou (`quiverOf`; plán luku – Úloha 7): domovská ves
 * → id osoby → šípy. Hosté se vracejí domů s tím, co jim zbylo, jako výprava. Bojovník bez luku nic.
 */
function guestQuivers(
  b: BattleState,
  guards: ReadonlyMap<number, CampaignGuard>,
): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  for (const f of b.fighters) {
    const g = f.side === 'defend' && f.ref < 0 ? guards.get(f.ref) : undefined;
    if (!g || !f.bow || (f.state === 'down' && f.killed)) continue;
    const home = out.get(g.ref.villageId) ?? {};
    home[String(g.ref.personId)] = quiverOf(f);
    out.set(g.ref.villageId, home);
  }
  return out;
}

/**
 * Ztráty hostů z ochrany (vassalage.md – Ochrana vojskem): domovská ves dostane `guard-losses`
 * (padlý muž rodu = smrt s nástupnictvím, ranění, zajatí), chráněná ves `guests-leave` za padlé
 * a zajaté. Vrací zajaté hosty (pořadí podle čísla v boji).
 */
function reportGuards(
  s: RaidHost,
  out: TickOut,
  full: RaidResult,
  guards: ReadonlyMap<number, CampaignGuard>,
  quivers: ReadonlyMap<string, Record<string, number>>,
): CampaignGuard[] {
  if (guards.size === 0) return [];
  const pick = (ids: readonly number[] | undefined): CampaignGuard[] =>
    (ids ?? [])
      .filter((id) => guards.has(id))
      .sort((a, b) => b - a)
      .map((id) => guards.get(id)!);
  const fallen = pick(full.fallen);
  const wounded = pick(full.wounded);
  const captured = pick(full.captured);
  const homes = [
    ...new Set([
      ...[...fallen, ...wounded, ...captured].map((g) => g.ref.villageId),
      ...quivers.keys(),
    ]),
  ];
  const idsAt = (list: readonly CampaignGuard[], villageId: string): number[] =>
    list.filter((g) => g.ref.villageId === villageId).map((g) => g.ref.personId);
  for (const villageId of homes.sort()) {
    post(s, out, villageId, {
      kind: 'guard-losses',
      campaignId: s.id,
      villageId,
      fallen: idsAt(fallen, villageId),
      wounded: idsAt(wounded, villageId),
      captured: idsAt(captured, villageId),
      captorVillageId: s.assembly.villageId,
      ...(quivers.has(villageId) ? { quivers: quivers.get(villageId) } : {}),
    });
  }
  for (const away of ['protection', 'service', 'refuge'] as const) {
    const gone = [...fallen, ...captured]
      .filter((g) => (g.kind ?? 'protection') === away)
      .map((g) => ({ ...g.ref }));
    if (gone.length > 0) {
      post(s, out, s.target.villageId, { kind: 'guests-leave', away, guests: gone });
    }
  }
  return captured;
}

/** Zajatec z hostů ochrany pro ves shromaždiště (klíč s domovskou vsí – `guardPrisonerKey`). */
function guardPrisoner(s: RaidHost, g: CampaignGuard): Prisoner {
  return {
    id: guardPrisonerKey(s.id, g.ref),
    ref: { ...g.ref },
    ...(g.name === undefined ? {} : { name: g.name }),
    ...(g.noble ? { noble: true as const } : {}),
    sinceDay: s.day + 1,
  };
}

/** Hlavička výsledku nájezdu (kronika): tažení, vůdce, jeho ves, napadená ves a opověď. */
export function raidHeader(
  s: RaidHost,
): Pick<RaidResult, 'campaignId' | 'leader' | 'from' | 'target' | 'declared'> {
  return {
    campaignId: s.id,
    leader: s.leaderName,
    ...(s.assembly.name === undefined ? {} : { from: s.assembly.name }),
    ...(s.target.name === undefined ? {} : { target: s.target.name }),
    declared: s.ambush !== true,
  };
}

/** Padlí, ranění, odvedení a kořist z boje a stavu napadené vsi v den konce boje (bez toho, co tažení dnes odvedlo). */
function raidResultOf(
  s: RaidHost,
  b: BattleState,
  village: VillageState,
  ctx: TickContext,
  capacityKg?: number,
): RaidResult {
  const fallen: number[] = [];
  const wounded: number[] = [];
  for (const f of b.fighters) {
    if (f.side !== 'defend' || f.state !== 'down') continue;
    (f.killed ? fallen : wounded).push(f.ref);
  }
  const won = b.outcome === 'attackers';
  const led: number[] = [];
  const captured: number[] = [];
  const shelter = b.shelter;
  if (won && s.captivesAsUnits) {
    // zajetí jednotkami (Úloha 5 plánu 2026-12-08-captives-forest-herds; groups.md, řádek 39):
    // každý vzdaný (i host z ochrany a muž uprchlíků) je zajatec výpravy – volba ani los 80 % nejsou
    for (const id of yieldedOf(b, village, s.day)) captured.push(id);
  } else if (won) {
    const people = new Map(village.people.map((p) => [p.id, p]));
    const order = s.surrendered ?? 'lead';
    // vzdaný nebo raněný muž rodu / šlechtic: útočník ho zajme (NPC vždy), pobije, nebo nechá
    const takeMan = (id: number): void => {
      const choice = s.liveCommand ? order : 'lead';
      const w = wounded.indexOf(id);
      if (choice === 'lead') captured.push(id);
      else if (choice === 'kill') fallen.push(id);
      else return;
      if (w >= 0) wounded.splice(w, 1);
    };
    // host z ochrany je muž rodu pána – zajme se jako muž rodu; muž uprchlíků, který není muž rodu
    // ani šlechtic, padne při „pobít“, jinak zůstane v hradišti (odvést ho zatím nelze – Později)
    const guard = new Set((s.guards ?? []).map((g) => g.id));
    const villagers = new Set((s.guards ?? []).filter((g) => g.villager).map((g) => g.id));
    for (const id of yieldedOf(b, village, s.day)) {
      if (villagers.has(id)) {
        if (order === 'kill') fallen.push(id);
        continue;
      }
      if (guard.has(id)) {
        takeMan(id);
        continue;
      }
      const p = people.get(id);
      if (!p) continue;
      if (p.line || p.noble) takeMan(id);
      else if (order === 'lead') led.push(id);
      else if (order === 'kill') fallen.push(id);
    }
    // raněný muž rodu na bojišti, kterého útočník obklíčil, se vzdá s pravděpodobností 80 %
    for (const f of b.fighters) {
      if (f.side !== 'defend' || f.state !== 'down' || f.killed) continue;
      const p = people.get(f.ref);
      const lineMan =
        (guard.has(f.ref) && !villagers.has(f.ref)) || (p !== undefined && (p.line || p.noble));
      if (!lineMan || captured.includes(f.ref) || fallen.includes(f.ref)) continue;
      const rng = createRandom(deriveSeed(s.seed, `surrender:${f.ref}`));
      if (surrenders({ mounted: false }, { hopeless: true, freeRoute: false }, rng)) {
        takeMan(f.ref);
      }
    }
  }
  // vojvoda, kterého hráč vzdal (`yieldLord`): zajat vždy – volba ke vzdaným se ho netýká
  const lord = b.lordYielded;
  if (lord !== undefined && !captured.includes(lord) && !fallen.includes(lord)) {
    captured.push(lord);
    const w = wounded.indexOf(lord);
    if (w >= 0) wounded.splice(w, 1);
  }
  const base = {
    ...raidHeader(s),
    fallen: fallen.sort((x, y) => x - y),
    wounded: wounded.sort((x, y) => x - y),
    led: led.sort((x, y) => x - y),
    ...(captured.length > 0
      ? {
          captured: captured.sort((x, y) => x - y),
          captorVillageId: s.assembly.villageId,
        }
      : {}),
  };
  if (!won) return { ...base, loot: noLoot(), pitsFound: [] };
  // útočiště je dobyté, až útočník stál uvnitř obvodu (fortifications.md – Bod zlomu a probíjení);
  // NPC velitel silné opevnění nenapadl – vzal jen, co je venku (`plunder`)
  const refugeTaken = refugeTakenOf(b);
  const fit = s.members.filter((m) => m.status === 'active' && !m.wounded).length;
  const { loot, pitsFound } = raidLoot({
    village,
    day: s.day,
    shelter,
    refugeTaken,
    // nosnost bez kořisti, kterou už nesou (dostižení uprchlíci – Úloha 8)
    capacityKg: capacityKg ?? Math.max(0, lootCapacity(fit, s.supplies.foodKg) - s.loot.foodKg),
    seed: s.seed,
    daysInVillage: (b.ticks * hoursPerTick(ctx.world.clock)) / 24,
    ...(s.housesOnly ? { housesOnly: true as const } : {}),
  });
  return { ...base, loot, pitsFound };
}

/**
 * Luk a šípy lidí, kteří se vzdali ještě doma, než došlo na boj (`ShelterReport.surrendered`, lidé
 * z dobytého útočiště) – v boji nestáli, takže je `sweepField` nevidí; vítěz jim je vezme stejně
 * jako vzdaným v boji (archery.md – Pravidla 5.4; Martin 10. 12. 2026). Do kořisti útočníka.
 */
function yieldedArms(s: RaidHost, b: BattleState, village: VillageState, full: RaidResult): void {
  const fought = new Set(b.fighters.filter((f) => f.side === 'defend').map((f) => f.ref));
  const people = new Map(village.people.map((p) => [p.id, p]));
  for (const id of [...(full.captured ?? []), ...full.led]) {
    const p = people.get(id);
    if (!p || fought.has(id) || !personHasBow(p)) continue;
    const arms = (s.loot.arms ??= { arrows: 0, bows: 0 });
    arms.arrows += personQuiver(p);
    arms.bows += 1;
  }
}

/**
 * Šípy a luky obránců vsi po boji (`RaidResult`): toulce přeživších obránců s lukem (id člověka vsi
 * → šípy; hosté ne), kořist bojiště, drží-li ho obrana (`field`), a padlí obránci, kterým luk vzal
 * útočník (`bowsTaken`).
 */
function villageArms(
  b: BattleState,
  sweep: FieldSweep | null,
): Pick<RaidResult, 'quivers' | 'field' | 'bowsTaken'> {
  const quivers: Record<string, number> = {};
  for (const f of b.fighters) {
    if (f.side !== 'defend' || f.ref < 0 || !f.bow || (f.state === 'down' && f.killed)) continue;
    quivers[String(f.ref)] = quiverOf(f);
  }
  const taken = (sweep?.side === 'attack' ? sweep.bowsFrom : [])
    .filter((id) => id.startsWith('d:'))
    .map((id) => Number(id.slice(2)))
    .filter((id) => id > 0);
  return {
    ...(Object.keys(quivers).length > 0 ? { quivers } : {}),
    ...(sweep?.side === 'defend' && (sweep.arrows > 0 || sweep.bows > 0)
      ? { field: { arrows: sweep.arrows, bows: sweep.bows } }
      : {}),
    ...(taken.length > 0 ? { bowsTaken: taken } : {}),
  };
}

/** Útočiště dobyté – útočník stál uvnitř obvodu a nejde o pouhé plenění NPC velitele. */
function refugeTakenOf(b: BattleState): boolean {
  return b.plundered !== true && (b.taken ?? []).length > 0;
}

/**
 * Vzdaní (id): skupiny domů před bojem (`ShelterReport.surrendered`), obránci za hradbou, kteří se
 * při bodu zlomu vzdali (`Fighter.surrendered`), a lidé v dobytém útočišti, kteří neutekli
 * (`refugeRout` – děti, matky malých dětí, staří, ranění; zdraví dospělí utečou).
 */
function yieldedOf(b: BattleState, village: VillageState, day: number): number[] {
  const shelter = b.shelter;
  const out = [...(shelter?.surrendered ?? [])];
  const fighters = new Set<number>();
  for (const f of b.fighters) {
    if (f.side !== 'defend') continue;
    fighters.add(f.ref);
    if (f.surrendered && !out.includes(f.ref)) out.push(f.ref);
  }
  const taken = new Set(b.taken ?? []);
  if (b.plundered === true || taken.size === 0 || !shelter) return out;
  const at = shelter.refugeAt;
  const inside = shelter.refuge.filter(
    (id, i) =>
      !fighters.has(id) && !out.includes(id) && (at === undefined || taken.has(at[i] ?? -1)),
  );
  return [...out, ...refugeRout(village.people, day, inside).surrendered];
}

/** Průlomy opevnění pro schránku vsi: prolomené díly, z nich vypálené a díly s vypálenou branou. */
interface BreachReport {
  segments: number[];
  burned?: number[];
  gatesBurned?: number[];
}

/** Prolomené úseky po opevněních vsi (id opevnění → průlomy); pořadí jako `battleForts`. */
function breachesOf(b: BattleState, village: VillageState): Map<number, BreachReport> {
  const forts = village.fortifications ?? [];
  const byFort = new Map<number, BreachReport>();
  const add = (list: number[], segment: number): void => {
    if (!list.includes(segment)) list.push(segment);
  };
  for (const br of b.breaches) {
    const fort = forts[br.fort];
    if (!br.progress.breached || !fort) continue;
    const report = byFort.get(fort.id) ?? { segments: [] };
    add(report.segments, br.segment);
    if (br.method === 'burn') {
      add((report.burned ??= []), br.segment);
      if (br.spot === 'gate') add((report.gatesBurned ??= []), br.segment);
    }
    byFort.set(fort.id, report);
  }
  const bySegment = (x: number, y: number): number => x - y;
  for (const r of byFort.values()) {
    r.segments.sort(bySegment);
    r.burned?.sort(bySegment);
    r.gatesBurned?.sort(bySegment);
  }
  return byFort;
}

/** Zajatci z nájezdu (muži rodu a šlechtici napadené vsi) pro ves shromaždiště. */
export function capturedPrisoners(
  s: RaidHost,
  village: VillageState,
  ids: readonly number[],
): Prisoner[] {
  const wanted = new Set(ids);
  return village.people
    .filter((p) => wanted.has(p.id))
    .sort((a, b) => a.id - b.id)
    .map((p) => ({
      id: prisonerKey(s.id, p.id),
      ref: { villageId: s.target.villageId, personId: p.id },
      ...(p.name === undefined ? {} : { name: p.name }),
      ...(p.noble ? { noble: true as const } : {}),
      sinceDay: s.day + 1,
    }));
}

/** Snímek odvedených lidí ze stavu napadené vsi (v pořadí id). */
function ledPeople(village: VillageState, ids: readonly number[]): Person[] {
  const wanted = new Set(ids);
  return village.people
    .filter((p) => wanted.has(p.id))
    .sort((a, b) => a.id - b.id)
    .map((p) => structuredClone(p));
}
