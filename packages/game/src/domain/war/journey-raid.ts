import type { NewVillageEvent } from '../village/core/inbox';
import { CARTS } from '../village/rules';
import { sameCell } from '../village/people/world-grid';
import type { RaidLoot, VillageState } from '../village/types';
import { deriveSeed } from '../landscape/random';
import { commandFighter, type BattleState, type Fighter } from './battle';
import { fireInBattle } from './battle-fire';
import { structureInBattle } from './journey-structure';
import type { CampaignLoot, CampaignMember, CampaignVillage } from './war-types';
import { MissingData, villageEvent, type TickContext, type TickOut } from './tick-context';
import { memberFightStrength } from './fight-strength';
import { journeyCarts } from './journey-carts';
import { homeVillage, riderHorse } from './journey-horses';
import { npcControl, npcLeaderOf, npcRaidLead, npcRaidOrders } from './journey-npc';
import { stopRest, strikeFoe, turnHome } from './journey-parties';
import type {
  JourneyCommand,
  JourneyGroup,
  JourneyHerd,
  JourneyMember,
  JourneyParty,
  JourneyRaid,
  BuildingTarget,
  ChurchTarget,
  JourneyState,
  LootFood,
  StructureTarget,
  VillageTarget,
} from './journey-types';
import { giveCaptives, seizeTaken, type TakenPerson } from './journey-captives';
import { groupHome, homeOf, isCaptive, memberHomeId, villagePlaceOf } from './journey-homes';
import { noteErrand } from './journey-return';
import {
  addLootArms,
  attackerBow,
  memberHasBow,
  setMemberQuiver,
  takeLootArms,
} from './journey-quiver';
import { addAnimals } from './journey-animals';
import { sendGroup } from './movement';
import { lootTotals } from './raid-apply';
import type { RaidHooks, RaidHost } from './raid-host';
import { admitAttackers, leaveBattle, raidTick, reportRaid } from './raid';
import { inFight } from './orders';
import { WAR } from './rules-war';

// Útok skupiny výpravy na ves (groups.md – body 1, 2, 4, 10 a 15; plán 2026-12-06-groups – Úloha
// B4): skupina s cílem ves (`VillageTarget`) dojde ke vsi a nájezd jde jako u tažení – `raidTick`
// a `reportRaid` (`raid.ts`) nad hostitelem z výpravy (`raidHostOf`): boj u vsi s opevněním,
// branami a prolomením, vzdaní podle Pobít / Odvést / Nechat (`JourneyParty.surrendered`), kořist
// a zajetí. Kořist jídla jde do nosnosti lidí (25 kg spolu s vlastním jídlem) a vozů, dobytek,
// odvedení a zajatci jdou po svých za hloučkem (`JourneyState.herd`) a s ním domů
// (`campaign-return`). Válku začne první útok (`attacks` při začátku nájezdu); ves dostane `raid-day`
// na každý den boje. Útok na vlastní rod smí (groups.md, bod 15). Jen det-math (`domain/war/**`).

const EPS = 1e-9;

/** Velitel, který v nájezdu skupiny není – boj bez řízeného muže (jako boj skupin, Úloha A1). */
const NO_COMMANDER = { villageId: '', personId: -1 } as const;

/** Je skupina v některém nájezdu výpravy? */
export function inRaid(s: JourneyState, p: JourneyParty): boolean {
  return (s.raids ?? []).some((r) => r.parties.includes(p.id));
}

/**
 * Hostitel nájezdu `raid` ze stavu výpravy (`RaidHost`): útočníci jsou lidé `raid.people` v jejich
 * pořadí (číslo útočníka v boji) – síla podle člověka ze stavu domovské vsi `home` ke dni výpravy
 * (`fightStrength`, jezdec se svým koněm), bez mrazu (`vigor` 1 – groups.md, bod 5) a bez nucených;
 * kdo nájezd nevede (jiná skupina, padl, ves ho nezná), stojí mimo boj (`deserted`, `fallen`).
 * Hloučky jsou hloučky útočících skupin (tytéž objekty – konec boje je posune), kořist, boj
 * a objevené stavby jsou z `raid` (volající je po taktu zapíše zpět – `raidStep`). Velitel žádný:
 * bojují všichni sami, volba ke vzdaným platí i pro muže rodu (hráč vede – `liveCommand`). Vede-li
 * nájezd skupina s NPC velitelem (`npcRaidLead` – Úloha B7), je velitelem její velitel a vede NPC
 * (`liveCommand` false – vzdané šlechtice zajme vždy, jako tažení vedené NPC).
 */
export function raidHostOf(
  s: JourneyState,
  raid: JourneyRaid,
  home: VillageState | null,
  villageOf?: (villageId: string) => VillageState | null,
): RaidHost {
  const parties = new Set(raid.parties);
  const groups = s.groups.filter((g) => parties.has(g.party));
  const leading = new Set(groups.map((g) => g.id));
  const byPerson = ownByPerson(s);
  const people = new Map((home?.people ?? []).map((p) => [p.id, p]));
  const members = raid.people.map((id): CampaignMember => {
    const m = byPerson.get(id);
    // člověk jiné vsi – síla a kůň z jeho vsi (Úloha B9)
    const villageId = m ? memberHomeId(s, m) : s.home.villageId;
    const own = villageId === s.home.villageId ? home : (villageOf?.(villageId) ?? null);
    const person = own === home ? people.get(id) : own?.people.find((p) => p.id === id);
    const horse =
      m?.mounted && own && person ? (riderHorse(own, id, m.horseId, s.day)?.horse ?? null) : null;
    const power = own && person ? memberFightStrength(m ?? {}, own, person, s.day, horse) : null;
    const status =
      !m || !person || m.status !== 'active'
        ? 'fallen'
        : leading.has(m.group)
          ? 'active'
          : 'deserted';
    return {
      ref: { villageId, personId: id },
      playerId: s.playerId,
      line: power?.line ?? false,
      mounted: m?.mounted ?? false,
      forced: false,
      strength: power?.strength ?? 0,
      ...(power?.armed ? {} : { unarmed: true as const }),
      ...(power?.bowSkill !== undefined ? { bowSkill: power.bowSkill } : {}),
      ...(power?.bowStrength !== undefined ? { bowStrength: power.bowStrength } : {}),
      ...(m ? hostBow(m) : {}),
      health: m?.health ?? 0,
      vigor: 1,
      wounded: m?.wounded ?? false,
      ...(m?.woundedDay !== undefined ? { woundedDay: m.woundedDay } : {}),
      group: m?.group ?? -1,
      status,
    };
  });
  const surrendered = s.parties.find((p) => parties.has(p.id) && p.surrendered)?.surrendered;
  const npc = npcRaidLead(s, raid);
  return {
    id: s.id,
    seed: deriveSeed(s.seed, `raid:${raid.id}`),
    tick: s.tick,
    day: s.day,
    playerId: s.playerId,
    leaderName: s.leaderName ?? '',
    commander: npc
      ? { villageId: s.home.villageId, personId: npc.leader.ref.personId }
      : { ...NO_COMMANDER },
    deputy: null,
    assembly: s.home,
    target: raid.target,
    members,
    groups,
    supplies: { foodKg: 0 },
    loot: raid.loot,
    captives: raid.captives,
    // starší bod s volbou Pobít / Odvést / Nechat jde po staru, jinak zajetí jednotkami (Úloha 5)
    ...(surrendered ? { surrendered } : { captivesAsUnits: true as const }),
    liveCommand: npc === null,
    ...(raid.raidDay !== undefined ? { raidDay: raid.raidDay } : {}),
    ...(s.plagueUntil !== undefined ? { plagueUntil: s.plagueUntil } : {}),
    discovered: raid.discovered,
    ...(raid.battle ? { battle: raid.battle } : {}),
    ...(raid.guards ? { guards: raid.guards } : {}),
    // jídlo jen z domů (Úloha 4 plánu 2026-12-09-house-plunder); starší nájezd po staru
    ...(raid.plunder ? { housesOnly: true as const } : {}),
    // varování výpravy (Úloha B5): ves ví o skupině (`warned`), kdo dnes odešel, v boji nestojí
    ...(s.alarm ? { alarm: s.alarm } : {}),
    phase: 'raiding',
    returnReason: null,
  };
}

/** Luk a toulec člověka výpravy do člena hostitele nájezdu (jen co se liší od výchozího). */
function hostBow(m: JourneyMember): Pick<CampaignMember, 'hasBow' | 'quiver'> {
  const k = attackerBow(m);
  return {
    ...(k.bow !== undefined ? { hasBow: k.bow } : {}),
    ...(k.quiver !== undefined ? { quiver: k.quiver } : {}),
  };
}

/**
 * Přiblížení ke vsi (`fightTick` – skupina s cílem ves mimo nájezd): ves na mapě cíle už není
 * (zanikla, odešla) – útok skončí, skupina stojí a čeká. Jinak všechny její hloučky jdou k místu vsi
 * (`VillageTarget.pos` – branka dvorce jako cíl tažení); jakmile hlouček poslaný ke vsi stojí na
 * mapě cíle (došel, nebo dál nemůže), začne nájezd (`openRaidAt`). Nájezd výpravy na tutéž ves už
 * běží – skupina se k němu přidá (`joinRaid` – groups.md, bod 30; Úloha B4b): útočníci obou skupin
 * na jedné straně. Útok na dům (`approachBuilding`) a na kostel (`approachChurch`) sem jde s cílem
 * `t` = ves domu či kostela (`villageTargetOf`) – cíl skupiny zůstává dům či kostel.
 */
export function approachVillage(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
  t: VillageTarget = p.attack as VillageTarget,
): void {
  const alive = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  const own = s.groups.filter((g) => g.party === p.id && alive.has(g.id));
  if (own.length === 0) return;
  const map = ctx.world.landscapeOf(t.cell);
  if (map === null) throw new MissingData([{ ...t.cell }], []);
  if (!map.villageIds.includes(t.villageId)) {
    delete p.attack;
    stopRest(s, p, out);
    return;
  }
  const sent = (g: JourneyGroup): boolean =>
    g.goal !== null && sameCell(g.goal.cell, t.cell) && samePos(g.orderedPos ?? g.goal.pos, t.pos);
  if (own.some((g) => sent(g) && g.arrived && sameCell(g.cell, t.cell))) {
    const running = (s.raids ?? []).find((r) => r.target.villageId === t.villageId);
    if (running) joinRaid(s, running, p, out);
    else openRaidAt(s, p, t, tick, out);
    return;
  }
  for (const g of own) {
    if (!sent(g)) sendGroup(g, { cell: { ...t.cell }, pos: { ...t.pos } });
  }
}

/**
 * Začátek nájezdu: útočníci jsou živí lidé skupiny (pořadí `members`), rod vsi dostane útok
 * (`attacks` – válka prvním útokem, Rozhodnutí plánu 11; vlastní rod válku nezačne – doručení).
 * Skupina stojí, čekání neběží (`arrivedTick` null). Boj otevře první takt nájezdu (`raidStep`).
 * Nový nájezd bere jídlo jen z domů (`plunder` – groups.md, řádky 58–64; plán
 * 2026-12-09-house-plunder – Úloha 4).
 */
export function openRaidAt(
  s: JourneyState,
  p: JourneyParty,
  t: VillageTarget,
  tick: number,
  out: TickOut,
): void {
  const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
  const raid: JourneyRaid = {
    id: s.nextId++,
    target: {
      villageId: t.villageId,
      ...(t.name === undefined ? {} : { name: t.name }),
      cell: { ...t.cell },
      pos: { ...t.pos },
    },
    houseId: t.houseId,
    parties: [p.id],
    people: s.members
      .filter((m) => m.status === 'active' && groups.has(m.group) && !isCaptive(m))
      .map((m) => m.ref.personId),
    openedTick: tick,
    loot: { foodKg: 0, herd: 0 },
    captives: [],
    discovered: [],
    plunder: true,
  };
  (s.raids ??= []).push(raid);
  noteErrand(s, p.id, 'raid', t.name);
  (out.attacks ??= []).push({
    defenderHouseId: t.houseId,
    defenderVillageId: t.villageId,
    day: s.day,
  });
  stopRest(s, p, out);
  p.arrivedTick = null;
}

/**
 * Ves domu cíle Útoku na dům jako cíl nájezdu (groups.md – řádek 58: nájezd na ves a útok na dům je
 * totéž): ves a rod domu, místo = střed domu (`BuildingTarget.pos`), jméno vsi `name` (chybí – bez
 * jména). Útok na kostel totéž – místo jsou dveře kostela (`ChurchTarget.pos`; plán
 * 2026-12-10-church-attack – Rozhodnutí plánu 1).
 */
export function villageTargetOf(
  t: BuildingTarget | ChurchTarget | StructureTarget,
  name?: string,
): VillageTarget {
  return {
    kind: 'village',
    villageId: t.villageId,
    ...(name === undefined ? {} : { name }),
    cell: { ...t.cell },
    pos: { ...t.pos },
    houseId: t.houseId,
  };
}

/**
 * Druhá skupina výpravy u vsi, na kterou už výprava jede nájezd (groups.md, bod 30 – Martin
 * 6. 12. 2026: „Ano, každý může zaútočit na toho na oho chce.“): skupina vede nájezd s ostatními
 * (`raid.parties`), její živí lidé přibudou za dosavadní útočníky (`raid.people` – čísla v boji
 * zůstanou) a do běžícího boje vstoupí v příštím taktu nájezdu (`admitAttackers`). Válku už začal
 * první útok (týž rod vsi). Skupina stojí, čekání neběží – jako při začátku nájezdu.
 */
function joinRaid(s: JourneyState, raid: JourneyRaid, p: JourneyParty, out: TickOut): void {
  const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
  const known = new Set(raid.people);
  raid.parties.push(p.id);
  for (const m of s.members) {
    if (m.status !== 'active' || !groups.has(m.group) || isCaptive(m)) continue;
    if (known.has(m.ref.personId)) continue;
    raid.people.push(m.ref.personId);
  }
  stopRest(s, p, out);
  p.arrivedTick = null;
}

/**
 * Takt nájezdu: nikdo ho nevede (skupiny odešly rozkazem, nikdo nežije) – boj skončí ústupem;
 * jinak bojovníci, kteří už nájezd nevedou, odejdou z boje (`dropStrays`) a `raidTick` (první takt
 * postaví bojiště). Ves dostane `raid-day` na každý den boje. Konec boje: výsledek do vsí jednou
 * (`reportRaid` s nosností skupiny – `capacityOf`), kořist lidem, vozům a stádu (`takeSpoils`),
 * útočníci zlomení jdou domů, jinak stojí a čekají (Rozhodnutí plánu 7). Ztráty útočníků jdou do
 * domovské vsi (`syncPeople`). Vede-li nájezd NPC velitel (Úloha B7), rozhodne před taktem boje
 * (`npcRaidOrders`); obrátí-li se, nájezd skončí ústupem a jeho skupina jde domů. Vrátí, zda byly.
 */
export function raidStep(
  s: JourneyState,
  raid: JourneyRaid,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): boolean {
  const host = raidHostOf(s, raid, homeVillage(s, ctx), (id) => homeVillage(s, ctx, id));
  const leading = new Set(host.members.flatMap((m, i) => (m.status === 'active' ? [i] : [])));
  let ended = false;
  const npc = npcRaidLead(s, raid);
  const hooks: RaidHooks = {
    turnBack: () => {
      ended = true;
      leaveBattle(host);
    },
    syncControl: () => (npc ? npcControl(host.battle) : undefined),
    // dům za hradbou: cíl `fireAt` (nebo zapálení) ještě před střelbou taktu – i v prvním taktu
    // boje, který postaví až `raidTick`, tak střelec nevystřelí šíp pro dům na lidi
    beforeTick: () => fireInBattle(s, raid, host, ctx, out),
    lookAtTarget: () => undefined,
  };
  let npcHome = false;
  if (leading.size === 0) hooks.turnBack('arrived');
  else {
    dropStrays(host);
    if (npc === null && host.battle) releaseStruck(host.battle);
    admitAttackers(host, ctx);
    // obrat NPC velitele (důvod jen pro tažení – skupina jde domů vždy stejně): ústup z boje
    npcHome = npc !== null && npcRaidOrders(s, raid, host, ctx, capacityOf(s, raid)) !== null;
    if (npcHome) {
      ended = true;
      leaveBattle(host);
    } else {
      raidTick(host, tick, ctx, out, hooks);
      // dům za hradbou zapalují střelci už v boji (plán 2026-12-09-house-plunder – Úloha 8): i po
      // taktu – střelec, který do dostřelu došel, ho zapálí hned; konec boje `fireAt` smaže
      fireInBattle(s, raid, host, ctx, out);
      // dřevěná stavba, jejíž cíl padl, skupinu z boje vyvede (plán 2026-12-10-wooden-fire – Úloha 5)
      structureInBattle(s, raid, host, ctx, out);
    }
  }
  if (host.battle?.outcome === 'ongoing' || (host.battle && raid.raidDays === undefined)) {
    raidDay(s, raid, host, out);
  }
  const reported = out.events.length;
  // nosnost bez těch, kdo v tomto taktu padli, jsou raněni nebo se vzdali – `syncPeople` a
  // `yieldRaiders` je z nosičů vyřadí až po zprávě, ale kořist, kterou ves zaplatí, musí unést ti,
  // kdo ji skutečně odnesou (`takeSpoils` při `finishRaid`; r2-battle.md, nález 5)
  reportRaid(host, ctx, out, capacityOf(s, raid, leavingCarriers(s, raid, host, leading, ctx)));
  rememberBreaches(s, out.events.slice(reported));
  // šípy a luky z bojiště, které nájezd udržel, nese výprava (`lootArms`) a odnese je domů
  if (host.loot.arms) {
    addLootArms(s, host.loot.arms);
    delete host.loot.arms;
  }
  raid.loot = host.loot;
  raid.captives = host.captives;
  raid.discovered = host.discovered;
  if (host.battle) raid.battle = host.battle;
  if (host.guards) raid.guards = host.guards;
  if (host.raidDay !== undefined) raid.raidDay = host.raidDay;
  // zrno odnesené při útěku – plenění domů ho v domech nehledá (Rozhodnutí plánu 4)
  if (host.keptGrainKg !== undefined) {
    s.keptGrain = { ...s.keptGrain, [raid.target.villageId]: host.keptGrainKg };
  }
  if (host.plagueUntil !== undefined) s.plagueUntil = host.plagueUntil;
  let losses = syncPeople(s, host, leading, out);
  if (host.taken?.length) seizeTaken(s, host.taken, captorOf(s, raid), tick, ctx, out);
  if (yieldRaiders(s, raid, host, leading, tick, ctx, out)) losses = true;
  if (ended || raid.raidDay !== undefined) finishRaid(s, raid, out);
  if (npcHome && npc && npc.party.phase === 'out') turnHome(s, npc.party);
  return losses;
}

/**
 * Průlomy opevnění z výsledku nájezdu (`fortification-breach` ve schránce vsi) si výprava pamatuje
 * (`JourneyState.breaches`) – ves je dostane až další den, pohled je ukáže hned.
 */
function rememberBreaches(s: JourneyState, events: readonly NewVillageEvent[]): void {
  for (const e of events) {
    if (e.body.kind !== 'fortification-breach') continue;
    const { fortificationId, segments, burned, gatesBurned } = e.body;
    (s.breaches ??= []).push({
      villageId: e.villageId,
      fortificationId,
      segments: [...segments],
      ...(burned ? { burned: [...burned] } : {}),
      ...(gatesBurned ? { gatesBurned: [...gatesBurned] } : {}),
      day: s.day,
    });
  }
}

/** Ves věznitele zajatých v nájezdu – ves prvního hloučku skupin nájezdu (domov výpravy bez nich). */
function captorOf(s: JourneyState, raid: JourneyRaid): string {
  const g = s.groups.find((x) => raid.parties.includes(x.party));
  return g ? groupHome(s, g).villageId : s.home.villageId;
}

/** Útočníci boje, kteří právě přecházejí k obráncům (`yieldRaiders`): vzdali se a nájezd vedli. */
function yieldingFighters(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  leading: ReadonlySet<number>,
  ctx: TickContext,
): Fighter[] {
  const b = host.battle;
  if (!host.captivesAsUnits || !b || raidOwner(s, raid, ctx) === null) return [];
  return b.fighters.filter(
    (f) =>
      f.side === 'attack' && f.surrendered === true && f.state !== 'down' && leading.has(f.ref),
  );
}

/**
 * Lidé nájezdu, kteří v tomto taktu přestanou nosit kořist: padli nebo jsou nově raněni
 * (`syncPeople`), nebo přecházejí k obráncům (`yieldRaiders`).
 */
function leavingCarriers(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  leading: ReadonlySet<number>,
  ctx: TickContext,
): Set<JourneyMember> {
  const byPerson = ownByPerson(s);
  const leaving = new Set<JourneyMember>();
  host.members.forEach((h, i) => {
    if (!leading.has(i) || (h.status !== 'fallen' && !h.wounded)) return;
    const m = byPerson.get(h.ref.personId);
    if (m) leaving.add(m);
  });
  for (const f of yieldingFighters(s, raid, host, leading, ctx)) {
    const m = byPerson.get(raid.people[f.ref] ?? -1);
    if (m) leaving.add(m);
  }
  return leaving;
}

/**
 * Útočníci, kteří se v nájezdu vzdali obráncům (groups.md, řádky 39 a 43; Úloha 5), přejdou
 * k hráči napadené vsi (`raidOwner`; nikdo – zůstanou) jako jeho zajatci hned v taktu vzdání,
 * ne až na konci nájezdu – jinak by je hráč mezitím odvedl rozkazem z boje (návrh Clauda): předání
 * `yield:<výprava>:raid:<nájezd>:<takt>` (`giveCaptives`, věznitel napadená ves) s osobou ze stavu
 * své vsi a s jídlem, které nesou; u sebe zmizí (jejich kořist s nimi – `dropLoot`). Jen ti, kdo
 * nájezd vedli na začátku taktu (`leading` – předaný už nájezd nevede, podruhé nepřejde), a jen
 * zajetí jednotkami. Vrátí, zda někdo odešel.
 */
function yieldRaiders(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  leading: ReadonlySet<number>,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): boolean {
  const yielded = yieldingFighters(s, raid, host, leading, ctx);
  const owner = raidOwner(s, raid, ctx);
  if (yielded.length === 0 || owner === null) return false;
  const byPerson = ownByPerson(s);
  const given: (TakenPerson & { foodKg?: number })[] = [];
  const gone = new Set<JourneyMember>();
  for (const f of yielded) {
    const m = byPerson.get(raid.people[f.ref] ?? -1);
    if (!m || m.status !== 'active') continue;
    const villageId = memberHomeId(s, m);
    const person = homeVillage(s, ctx, villageId)?.people.find((p) => p.id === m.ref.personId);
    if (person === undefined) continue;
    given.push({
      person,
      home: {
        villageId,
        playerId: s.playerId,
        houseId: s.houseId,
        home: structuredClone(homeOf(s, villageId)),
      },
      cell: { ...raid.target.cell },
      pos: { x: f.pos.x, z: f.pos.z },
      health: f.health,
      ...(m.foodKg === undefined ? {} : { foodKg: m.foodKg }),
    });
    gone.add(m);
  }
  if (gone.size === 0) return false;
  const to = { playerId: owner, villageId: raid.target.villageId };
  giveCaptives(s, given, to, `yield:${s.id}:raid:${raid.id}:${tick}`, out);
  for (const m of gone) dropLoot(s, m.lootKg ?? 0);
  s.members = s.members.filter((m) => !gone.has(m));
  return true;
}

/** `raid-day` napadené vsi na dnešek – jednou za den (bariéra drží ves před tímto dnem). */
function raidDay(s: JourneyState, raid: JourneyRaid, host: RaidHost, out: TickOut): void {
  if (raid.raidDays === s.day) return;
  raid.raidDays = s.day;
  villageEvent(host, out, raid.target.villageId, s.day, { kind: 'raid-day', campaignId: s.id });
}

/** Bojovník útoku, jehož člověk nájezd nevede (odešel rozkazem, padl doma), z boje odejde. */
function dropStrays(host: RaidHost): void {
  for (const f of host.battle?.fighters ?? []) {
    if (f.side !== 'attack' || host.members[f.ref]?.status === 'active') continue;
    if (f.state === 'down' || f.state === 'fled') continue;
    f.state = 'fled';
    f.aim = null;
    f.chosen = null;
    f.goal = null;
    f.controlled = false;
  }
}

/**
 * Bojovník řízený hráčem na člověka (útočník – Útok na vesničana, obránce – `defend-raid`), jehož cíl
 * už nebojuje (leží, utekl), bojuje zase sám – útočník „útočit na vše“, vesničan podle postoje vsi
 * (jako `releaseChosen` boje skupin). Vesničan poslaný na místo (Jdi – `goal`) řízený zůstane: stojí,
 * kam ho hráč poslal, a brání se, dokud ho hráč nepošle Domů (jako jednotka v 0 A.D.).
 */
function releaseStruck(b: BattleState): void {
  const byId = new Map(b.fighters.map((f) => [f.id, f]));
  for (const f of b.fighters) {
    if (!f.controlled || f.chosen === null) continue;
    const foe = byId.get(f.chosen);
    if (foe && inFight(foe)) continue;
    f.controlled = false;
    f.chosen = null;
    f.goal = null;
  }
}

/**
 * Hráč napadené vsi řídí své vesničany v boji nájezdu (groups.md, bod 7 – Martin 7. 12. 2026:
 * „Obránce by měl řídit svoje lidi v boji stejně jako útočník a stejně jako je tomu v klasických
 * realtimových strategiích, třeba v 0AD.“): záměr `defend-raid` platí jen majiteli vsi nájezdu
 * (`raidOwner`) a jen jeho bojovníkům `d:<id>` v běžícím boji, kteří stojí na nohou. Útok na
 * útočníka – vesničan ho napadne (`strikeFoe` – jako klik útočníka na člověka); Jdi – jde na místo
 * na bojišti a brání se tomu, kdo na něj útočí (`commandFighter` – `goal`; vesnice je jeho domov,
 * z boje neodchází – návrh Clauda); Domů – zpět k domům, brání se zase sám podle postoje vsi.
 * Neznámý či rozhodnutý nájezd, jiná ves, cizí hráč – nic.
 */
export function defendRaid(
  s: JourneyState,
  command: Extract<JourneyCommand, { kind: 'defend-raid' }>,
  byPlayer: string,
  ctx: TickContext,
): void {
  const raid = (s.raids ?? []).find((r) => r.id === command.raidId);
  const b = raid?.battle;
  if (!raid || b?.outcome !== 'ongoing' || raid.target.villageId !== command.villageId) return;
  if (raidOwner(s, raid, ctx) !== byPlayer || byPlayer === s.playerId) return;
  const mine = command.people.flatMap((id) => {
    const f = b.fighters.find((x) => x.id === `d:${id}`);
    return f && inFight(f) ? [f] : [];
  });
  const order = command.order;
  switch (order.kind) {
    case 'attack': {
      const i = raid.people.indexOf(order.personId);
      if (i >= 0) strikeFoe(b, mine, `a:${i}`);
      return;
    }
    case 'go':
      for (const f of mine) {
        f.controlled = true;
        commandFighter(b, f.id, { goal: order.pos });
      }
      return;
    case 'home':
      for (const f of mine) {
        f.controlled = false;
        f.chosen = null;
        f.goal = null;
      }
      return;
  }
}

/**
 * Hráč, kterému patří napadená ves nájezdu: z varování výpravy (napadená ves je ve varování –
 * Úloha B5), jinak z rodu vsi ve světě kroku (`alarmOf`; ještě nenačtený – takt čeká, `MissingData`);
 * bez portu – nikdo.
 */
function raidOwner(s: JourneyState, raid: JourneyRaid, ctx: TickContext): string | null {
  const villageId = raid.target.villageId;
  const warned = s.alarm?.villages.find((v) => v.villageId === villageId);
  if (warned) return warned.owner.playerId;
  const ask = ctx.world.alarmOf;
  if (!ask) return null;
  const owner = ask(villageId);
  if (owner === null) throw new MissingData([], [villageId]);
  return owner.playerId;
}

/**
 * Ztráty útočníků z hostitele do výpravy (jako `syncAttackers` boje skupin): zdraví, padlý
 * `fallen`, raněný `wounded`; domovská ves dostane `journey-casualty` s `by: 'army'` – padlý muž
 * rodu ne, smrt s nástupnictvím mu poslal už nájezd (`line-man-fell`).
 */
function syncPeople(
  s: JourneyState,
  host: RaidHost,
  leading: ReadonlySet<number>,
  out: TickOut,
): boolean {
  const byPerson = ownByPerson(s);
  let losses = false;
  host.members.forEach((h, i) => {
    const m = byPerson.get(h.ref.personId);
    if (!leading.has(i) || !m || m.status !== 'active') return;
    m.health = h.health;
    // toulec po boji a sbírání (hasBow se v boji nemění)
    if (memberHasBow(m)) setMemberQuiver(m, h.quiver ?? WAR.archery.quiver);
    let outcome: 'dead' | 'wounded';
    if (h.status === 'fallen') {
      m.status = 'fallen';
      outcome = 'dead';
    } else if (h.wounded && !m.wounded) {
      m.wounded = true;
      m.woundedDay = h.woundedDay ?? s.day;
      outcome = 'wounded';
    } else return;
    losses = true;
    if (outcome === 'dead' && h.line) return;
    out.events.push({
      villageId: memberHomeId(s, m),
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: {
        kind: 'journey-casualty',
        journeyId: s.id,
        personId: m.ref.personId,
        outcome,
        by: 'army',
      },
    });
  });
  return losses;
}

/** Kdo nese kořist – skupiny `parties` a lidé `people` v jejich pořadí (nájezd, varování). */
type Bearers = Pick<JourneyRaid, 'parties' | 'people'>;

/** Lidé nájezdu, kteří ho vedou, na nohou (nesou kořist), v pořadí nájezdu. */
function carriers(s: JourneyState, raid: Bearers): JourneyMember[] {
  const parties = new Set(raid.parties);
  const groups = new Set(s.groups.filter((g) => parties.has(g.party)).map((g) => g.id));
  const byPerson = ownByPerson(s);
  return raid.people.flatMap((id) => {
    const m = byPerson.get(id);
    return m && m.status === 'active' && !m.wounded && groups.has(m.group) ? [m] : [];
  });
}

/**
 * Nosnost kořisti nájezdu (groups.md – bod 10): každý zdravý útočník `WAR.carryKg.man` bez jídla
 * a kořisti, kterou už nese, a vozy hloučků nájezdu `CARTS.loadKg` bez obilí a kořisti na nich.
 */
function capacityOf(
  s: JourneyState,
  raid: JourneyRaid,
  leaving: ReadonlySet<JourneyMember> = new Set(),
): number {
  const people = carriers(s, raid).filter((m) => !leaving.has(m));
  let kg = 0;
  for (const m of people) kg += roomOf(m);
  const groups = new Set(s.groups.filter((g) => raid.parties.includes(g.party)).map((g) => g.id));
  for (const c of journeyCarts(s)) {
    if (groups.has(c.group)) kg += Math.max(0, CARTS.loadKg[c.kind] - c.foodKg - (c.lootKg ?? 0));
  }
  return kg;
}

/** Kolik kořisti člověk `m` ještě unese (`WAR.carryKg.man` bez jídla a kořisti, kterou nese). */
export const roomOf = (m: JourneyMember): number =>
  Math.max(0, WAR.carryKg.man - (m.foodKg ?? 0) - (m.lootKg ?? 0));

/**
 * Konec nájezdu: zmizí ze stavu, kořist k lidem, vozům a stádu (`takeSpoils`), skupiny nájezdu bez
 * útoku – zlomené (`defenders`) jdou domů, ostatní stojí a čekají (Rozhodnutí plánu 7). Skupina
 * s cílem dům či kostel po vyhraném boji cíl nechá (`raided` – útočníci drží ves, dům či kostel se
 * plení a zapaluje – `approachBuilding`, `approachChurch`; plán 2026-12-09-house-plunder, Rozhodnutí
 * plánu 1; plán 2026-12-10-church-attack, Rozhodnutí plánu 1).
 */
function finishRaid(s: JourneyState, raid: JourneyRaid, out: TickOut): void {
  takeSpoils(s, raid.loot, raid, raid.target);
  const rest = (s.raids ?? []).filter((r) => r !== raid);
  if (rest.length > 0) s.raids = rest;
  else delete s.raids;
  const routed = raid.battle?.outcome === 'defenders';
  const won = raid.battle?.outcome === 'attackers';
  for (const p of s.parties.filter((x) => raid.parties.includes(x.id))) {
    for (const g of s.groups) if (g.party === p.id) delete g.objective;
    if (routed) turnHome(s, p);
    else {
      if (won && (p.attack?.kind === 'building' || p.attack?.kind === 'church')) {
        p.attack = { ...p.attack, raided: true };
      } else {
        delete p.attack;
        // skupina se živým NPC velitelem vyhrála ves – bere její budovy (`npcPlunderStep`)
        if (won && npcLeaderOf(s, p)) p.npcRaided = { villageId: raid.target.villageId, done: [] };
      }
      stopRest(s, p, out);
    }
  }
}

/**
 * Kořist nájezdu do výpravy (groups.md – bod 10): jídlo lidem nájezdu v jeho pořadí do nosnosti,
 * zbytek vozům hloučků nájezdu (do `CARTS.loadKg`); skladba po druzích do `lootFood`. Dobytek jsou
 * kusy v hloučku prvního nosiče (groups.md, řádky 47–48; plán 2026-12-08-captives-forest-herds –
 * Úloha 13) – kusy jsou ze vsi `from` (napadená ves; bez ní domov výpravy), jejíž místo si výprava
 * pamatuje (`animalHomes` – stádo bez pasáka se tam vrací). Odvedení a zajatci starších bodů jdou za
 * hloučkem prvního nosiče (stádo výpravy je jedno – přibude k němu). Tak i kořist z dostižených
 * uprchlíků a chycených poslů (`journey-alarm.ts` – nesou všichni).
 */
export function takeSpoils(
  s: JourneyState,
  loot: CampaignLoot,
  raid: Bearers,
  from?: CampaignVillage,
): void {
  const detail = loot.detail;
  const people = loot.people ?? [];
  const prisoners = loot.prisoners ?? [];
  const totals = detail ? lootTotals(detail) : { foodKg: 0, herd: 0 };
  let food = totals.foodKg;
  const bearers = carriers(s, raid);
  for (const m of bearers) {
    const take = Math.min(roomOf(m), food);
    if (take <= EPS) continue;
    m.lootKg = (m.lootKg ?? 0) + take;
    food -= take;
  }
  const groups = new Set(s.groups.filter((g) => raid.parties.includes(g.party)).map((g) => g.id));
  for (const c of journeyCarts(s)) {
    if (food <= EPS || !groups.has(c.group)) continue;
    const take = Math.min(Math.max(0, CARTS.loadKg[c.kind] - c.foodKg - (c.lootKg ?? 0)), food);
    c.lootKg = (c.lootKg ?? 0) + take;
    food -= take;
  }
  if (detail && totals.foodKg > EPS) {
    const kept = (totals.foodKg - Math.max(0, food)) / totals.foodKg;
    const mix = s.lootFood ?? { grainKg: 0, legumesKg: 0, meatKg: 0, cheeseKg: 0 };
    for (const k of FOOD_KINDS) {
      const kg = (detail[k] ?? 0) * kept;
      if (kg > 0 || mix[k] !== undefined) mix[k] = (mix[k] ?? 0) + kg;
    }
    s.lootFood = mix;
  }
  const first = bearers[0]?.group ?? s.groups.find((g) => groups.has(g.id))?.id;
  if (detail && totals.herd > 0 && first !== undefined) {
    const villageId = from?.villageId ?? s.home.villageId;
    if (from && villagePlaceOf(s, villageId) === null) {
      const { villageId: id, cell, pos, name } = from;
      const place = { villageId: id, cell: { ...cell }, pos: { ...pos } };
      s.animalHomes = { ...s.animalHomes, [id]: name === undefined ? place : { ...place, name } };
    }
    addAnimals(s, villageId, detail.livestock, first);
  }
  if (people.length === 0 && prisoners.length === 0) return;
  const group = s.herd?.group ?? first;
  if (group === undefined) return;
  const herd = s.herd ?? { group, livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 } };
  if (people.length > 0) herd.people = [...(herd.people ?? []), ...structuredClone(people)];
  if (prisoners.length > 0) {
    herd.prisoners = [...(herd.prisoners ?? []), ...structuredClone(prisoners)];
  }
  s.herd = herd;
}

/** Druhy uloupeného jídla (víno v bodech uložených dřív chybí – `?? 0`). */
const FOOD_KINDS = ['grainKg', 'legumesKg', 'meatKg', 'cheeseKg', 'wineL'] as const;
const SPECIES = ['sheep', 'goat', 'pig', 'cow'] as const;

/** Druhy kořisti, které jdou domů – jídlo a vosk ze svíček kostela (nejí se). */
const LOOT_KINDS = [...FOOD_KINDS, 'waxKg'] as const;

/**
 * Snědená kořist `kg` (`eatOnRoad`): jídlo ve skladbě `lootFood` se zmenší poměrně (mutuje). Vosk
 * (svíčky z kostela – plán 2026-12-10-church-attack, Rozhodnutí plánu 10) se nejí a zůstane.
 */
export function spendLoot(s: JourneyState, kg: number): void {
  const mix = s.lootFood;
  if (!mix || kg <= EPS) return;
  const total = foodKgOf(mix);
  if (total <= kg + EPS) {
    if ((mix.waxKg ?? 0) > EPS) {
      for (const k of FOOD_KINDS) if (mix[k] !== undefined) mix[k] = 0;
    } else delete s.lootFood;
    return;
  }
  const keep = (total - kg) / total;
  for (const k of FOOD_KINDS) if (mix[k] !== undefined) mix[k] = mix[k]! * keep;
}

/**
 * Kořist `kg`, která z výpravy odešla s lidmi (vzdaní útočníci – `yieldRaiders`): celá skladba
 * `lootFood` se zmenší poměrně, i vosk (mutuje).
 */
function dropLoot(s: JourneyState, kg: number): void {
  const mix = s.lootFood;
  if (!mix || kg <= EPS) return;
  const total = mixKg(mix);
  if (total <= kg + EPS) {
    delete s.lootFood;
    return;
  }
  const keep = (total - kg) / total;
  for (const k of LOOT_KINDS) if (mix[k] !== undefined) mix[k] = mix[k]! * keep;
}

/**
 * Kolik z kořisti `kg`, kterou člověk či vůz nese, se dá sníst (`eatOnRoad`): bez vosku vše, jinak
 * podíl jídla ve skladbě `lootFood` (vosk se nejí).
 */
export function edibleLootKg(s: JourneyState, kg: number): number {
  const mix = s.lootFood;
  if (!mix || !((mix.waxKg ?? 0) > 0)) return kg;
  const total = mixKg(mix);
  return total > EPS ? (kg * foodKgOf(mix)) / total : 0;
}

/** Jídlo ve skladbě kořisti (kg, víno l). */
const foodKgOf = (m: LootFood): number =>
  m.grainKg + m.legumesKg + m.meatKg + m.cheeseKg + (m.wineL ?? 0);

/** Celá kořist ve skladbě (jídlo a vosk – nosnost). */
const mixKg = (m: LootFood): number => foodKgOf(m) + (m.waxKg ?? 0);

/**
 * Kořist lidí `living` a vozů `cartLootKg` (vyjme ji z výpravy – mutuje): uloupené jídlo po druzích
 * (podíl `lootFood` podle kg) a šípy a luky z bojišť (díl `lootArms` podle počtu živých lidí –
 * `takeLootArms`). Nic – null. Bez stáda (to bere `lootHome`).
 */
export function takeMembersLoot(
  s: JourneyState,
  living: readonly JourneyMember[],
  cartLootKg: number,
): RaidLoot | null {
  let kg = cartLootKg;
  for (const m of living) kg += m.lootKg ?? 0;
  let loot: RaidLoot | null = null;
  const mix = s.lootFood;
  if (mix && kg > EPS) {
    const total = mixKg(mix);
    const share = Math.min(1, kg / total);
    loot = emptyLoot();
    for (const k of LOOT_KINDS) {
      if (mix[k] === undefined) continue;
      loot[k] = mix[k]! * share;
      mix[k] = mix[k]! - loot[k]!;
    }
    if (share >= 1 - EPS) delete s.lootFood;
  }
  // šípy a luky z bojišť (archery.md – Pravidla 5.4) – díl podle živých lidí hloučku
  const active = s.members.filter((m) => m.status === 'active' && !isCaptive(m)).length;
  const arms = takeLootArms(s, living.filter((m) => !isCaptive(m)).length, active);
  if (arms) {
    loot ??= emptyLoot();
    if (arms.arrows > 0) loot.arrows = arms.arrows;
    if (arms.bows > 0) loot.bows = arms.bows;
  }
  return loot;
}

/**
 * Kořist hloučku `g`, který došel domů (`finishGroup` – mutuje): kořist jeho lidí `living` a vozů
 * (`takeMembersLoot`), a je-li stádo s ním, dobytek,
 * odvedení a zajatci – domovská ves hloučku `villageId` je dostane v `campaign-return` (bez lidí – ty vrací `away-ends`)
 * na další den; nese-li výprava mor, s příznakem. Vrací kořist, kterou hlouček nese (upozornění
 * o návratu ji vypíše), nebo null.
 */
export function lootHome(
  s: JourneyState,
  g: JourneyGroup,
  living: readonly JourneyMember[],
  cartLootKg: number,
  plague: boolean,
  out: TickOut,
  villageId: string = s.home.villageId,
): RaidLoot | null {
  let loot = takeMembersLoot(s, living, cartLootKg);
  const herd = s.herd?.group === g.id ? s.herd : undefined;
  if (herd) {
    loot ??= emptyLoot();
    for (const sp of SPECIES) loot.livestock[sp] = herd.livestock[sp];
    if (herd.goods && Object.keys(herd.goods).length > 0) loot.goods = { ...herd.goods };
    if (herd.raw && Object.keys(herd.raw).length > 0) loot.raw = { ...herd.raw };
    delete s.herd;
  }
  if (loot === null) return null;
  sendLoot(s, villageId, loot, herd, plague, out);
  return loot;
}

/**
 * Vsi `villageId` jde na další den `campaign-return` s kořistí `loot` (bez lidí – `back` je prázdné),
 * a se stádem `herd` i s odvedenými a zajatci; nese-li výprava mor (`plague`), s příznakem.
 */
export function sendLoot(
  s: JourneyState,
  villageId: string,
  loot: RaidLoot,
  herd: JourneyHerd | undefined,
  plague: boolean,
  out: TickOut,
): void {
  out.events.push({
    villageId,
    day: s.day + 1,
    ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
    body: {
      kind: 'campaign-return',
      result: {
        campaignId: s.id,
        back: [],
        wounded: [],
        fallen: [],
        loot,
        ...(herd?.people?.length ? { people: herd.people } : {}),
        ...(herd?.prisoners?.length ? { prisoners: herd.prisoners } : {}),
        ...(plague ? { plague: true as const } : {}),
      },
    },
  });
}

function emptyLoot(): RaidLoot {
  return {
    grainKg: 0,
    legumesKg: 0,
    meatKg: 0,
    cheeseKg: 0,
    livestock: { sheep: 0, goat: 0, pig: 0, cow: 0 },
  };
}

/**
 * Stádo hloučku, který ze stavu zmizel (`afterLosses` – nikdo v něm nežije), jde za prvním hloučkem
 * výpravy s živými; žádný není – kořist propadne (mutuje).
 */
export function keepHerd(s: JourneyState): void {
  if (!s.herd || s.groups.some((g) => g.id === s.herd!.group)) return;
  const next = s.groups[0];
  if (next) s.herd.group = next.id;
  else delete s.herd;
}

const samePos = (a: { x: number; z: number }, b: { x: number; z: number }): boolean =>
  a.x === b.x && a.z === b.z;

/**
 * Vlastní lidé výpravy podle čísla (čísla v nájezdu – `raid.people`): zajatci se stejným číslem
 * z cizí vsi se nepočítají – nebojují ani nenesou (Úloha 4 plánu 2026-12-08-captives-forest-herds).
 */
function ownByPerson(s: JourneyState): Map<number, JourneyMember> {
  return new Map(s.members.filter((m) => !isCaptive(m)).map((m) => [m.ref.personId, m]));
}
