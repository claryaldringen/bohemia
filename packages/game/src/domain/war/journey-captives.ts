import type { Person, PersonRef } from '../village/types';
import { sameCell, type GridCell } from '../village/people/world-grid';
import type { CampaignVillage, UnitAdoption } from './campaign-types';
import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { dropLostCarts } from './journey-carts';
import { isCaptive, memberHomeId, memberKey } from './journey-homes';
import { recruitMember } from './journey-parties';
import { keepHerd } from './journey-raid';
import type {
  CaptiveHome,
  JourneyGroup,
  JourneyMember,
  JourneyParty,
  JourneyRecruit,
  JourneyState,
  MemberCaptive,
  VillageTarget,
} from './journey-types';
import type { Pos } from './march-grid';
import { captivePrisonerKey, type RaidTaken } from './raid-host';
import { WAR } from './rules-war';

// Zajatec jako jednotka věznitele (groups.md – řádky 39–40; Zajetí, les a dobytek – rozhodnutí plánu
// 1–7; plán 2026-12-08-captives-forest-herds – Úloha 4). Kdo se vzdá, je člen výpravy toho, komu
// se vzdal, se značkou `captive`: poslouchá jeho rozkazy Jdi a Domů (do vsi věznitele), ale
// neútočí, nehlídá, nesedlá a nebojuje. Osoba žije dál ve stavu své vsi jako člověk v zajetí
// (`captives-taken` – `away` zajetí). Nechá-li ho hráč 3 dny stát (`JOURNEY.waitDays` – jako každého
// ponechaného člověka), jde domů sám – předáním výpravě hráče své vsi (`escapee`); kupec bez domova
// odejde ze světa. Útok na vlastního zajatce ho zabije bez boje. Lidi ve výpravě rozlišuje ves
// a číslo (`memberKey` – čísla lidí se mezi vsemi opakují; návrh Clauda).

/** Ves kupců karavany ve značce zajatce bez domova (`MemberCaptive.home` null). */
export const CARAVAN_VILLAGE = 'caravan';

/** Zajatý člověk na místě vzdání – snímek osoby ke dni zajetí. */
export interface TakenPerson {
  person: Person;
  /** Jeho ves; null – kupec karavany bez domova. */
  home: CaptiveHome | null;
  cell: GridCell;
  pos: Pos;
  /** Zdraví z boje; chybí – plné. */
  health?: number;
}

/** Klíč zajetí `journey:<id výpravy>:<ves>:<osoba>` (kupec `…:caravan:<n>`). */
export function prisonerKey(journeyId: string, ref: PersonRef): string {
  return captivePrisonerKey(journeyId, ref);
}

/**
 * Ves, které patří události o osobě člena výpravy (smrt, rána): zajatce jeho ves (kupec bez domova
 * null), jinak jeho domovská ves (`memberHomeId`).
 */
export function personVillageId(s: JourneyState, m: JourneyMember): string | null {
  if (m.captive === undefined) return memberHomeId(s, m);
  return m.captive.home?.villageId ?? null;
}

/**
 * Zajme lidi `taken` (mutuje stav): každý, kdo ve výpravě ještě není (`memberKey` – ves a číslo),
 * je nový člen se značkou `captive` – věznitel `captorVillageId` (ves skupiny, která ho zajala),
 * zajat dnes, nebojuje (síla 0), jídlo nemá (jí z vozů a kořisti hloučku). Stojí v nové skupině
 * (id z `nextId`, `arrivedTick` = `tick` – čeká jako každá bez rozkazu) v hloučku na místě vzdání
 * (lidé na stejném místě v jednom). Ves každého zajatého dostane `captives-taken` – osoba je od té
 * chvíle pryč v zajetí; kupec bez domova nic. S `report` false se ves nedozví (zajetí jí zapíše
 * jiná událost – chycený posel, dostižení uprchlíci; Úloha 5).
 */
export function takeCaptives(
  s: JourneyState,
  taken: readonly TakenPerson[],
  captorVillageId: string,
  tick: number,
  out: TickOut,
  report = true,
): void {
  const known = new Set(s.members.filter((m) => m.status === 'active').map(memberKey));
  let party: JourneyParty | null = null;
  const groups: JourneyGroup[] = [];
  const reported: MemberCaptive[] = [];
  for (const t of taken) {
    const key = memberKey(captiveRecruit(t));
    if (known.has(key)) continue;
    known.add(key);
    if (party === null) {
      party = { id: s.nextId++, phase: 'out', arrivedTick: tick };
      s.parties.push(party);
    }
    let g = groups.find((x) => sameCell(x.cell, t.cell) && samePos(x.pos, t.pos));
    if (g === undefined) {
      g = standingGroup(s.nextId++, party.id, t.cell, t.pos);
      groups.push(g);
      s.groups.push(g);
    }
    const captive = captiveOf(s.id, t, captorVillageId, s.day);
    s.members.push({
      ...recruitMember(captiveRecruit(t), g.id),
      health: t.health ?? WAR.combat.health,
      foodKg: 0,
      captive,
    });
    reported.push(captive);
  }
  if (report) reportCaptives(s, captorVillageId, reported, out);
}

/**
 * Vzdaní z hostitele nájezdu či varování (`RaidHost.taken` – Úloha 5) jsou zajatci výpravy (mutuje
 * stav; `takeCaptives`): věznitel je `captorVillageId` zajatého, jinak `captor`; ves zajatého se to
 * dozví `captives-taken`, kromě `reported` (posel, uprchlíci – zapíše jejich událost). Domov
 * zajatého (`captiveHomeOf`) – majitel vsi z varování výpravy, jinak `alarmOf` (nenačtený – takt
 * čeká, `MissingData`).
 */
export function seizeTaken(
  s: JourneyState,
  taken: readonly RaidTaken[],
  captor: string,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const buckets = new Map<string, { captor: string; report: boolean; list: TakenPerson[] }>();
  for (const t of taken) {
    const by = t.captorVillageId ?? captor;
    const report = t.reported !== true;
    const key = `${by}:${report}`;
    let bucket = buckets.get(key);
    if (bucket === undefined) {
      bucket = { captor: by, report, list: [] };
      buckets.set(key, bucket);
    }
    bucket.list.push({
      person: t.person,
      home: captiveHomeOf(s, t.villageId, t, ctx),
      cell: { ...t.cell },
      pos: { ...t.pos },
      ...(t.health === undefined ? {} : { health: t.health }),
    });
  }
  for (const b of buckets.values()) takeCaptives(s, b.list, b.captor, tick, out, b.report);
}

/**
 * Domov zajatého z vsi `villageId` (Úloha 5): hráč a rod z varování výpravy, jinak z `alarmOf`
 * (nenačtený – `MissingData`; bez portu nikdo – předání útěku se nedoručí). Místo vsi: cíl nájezdu
 * či útoku výpravy na tu ves, jinak buňka vsi z varování a místo zajetí `at` – útěk jde do výpravy
 * vsi zajatého (`activeIn`), která domov zná (návrh Clauda).
 */
export function captiveHomeOf(
  s: JourneyState,
  villageId: string,
  at: { cell: GridCell; pos: Pos },
  ctx: TickContext,
): CaptiveHome {
  const target = villageTargetOf(s, villageId);
  const warned = s.alarm?.villages.find((v) => v.villageId === villageId);
  let owner = warned?.owner ?? null;
  if (owner === null && ctx.world.alarmOf !== undefined) {
    owner = ctx.world.alarmOf(villageId);
    if (owner === null) throw new MissingData([], [villageId]);
  }
  const home: CampaignVillage = target
    ? {
        villageId,
        cell: { ...target.cell },
        pos: { ...target.pos },
        ...(target.name === undefined ? {} : { name: target.name }),
      }
    : { villageId, cell: { ...(warned?.cell ?? at.cell) }, pos: { ...at.pos } };
  return {
    villageId,
    playerId: owner?.playerId ?? '',
    houseId: owner?.houseId ?? target?.houseId ?? '',
    home,
  };
}

/** Cíl nájezdu či útoku skupiny výpravy na ves `villageId`; žádný – null. */
function villageTargetOf(
  s: JourneyState,
  villageId: string,
): (CampaignVillage & Partial<Pick<VillageTarget, 'houseId'>>) | null {
  const raid = s.raids?.find((r) => r.target.villageId === villageId);
  if (raid) return { ...raid.target, houseId: raid.houseId };
  for (const p of s.parties) {
    if (p.attack?.kind === 'village' && p.attack.villageId === villageId) return p.attack;
  }
  return null;
}

/**
 * Zajatci `given` přejdou k hráči `to.playerId` jako jednotky vsi `to.villageId` (groups.md,
 * řádek 39 – vzdali se jeho lidem): předání `adoptId` (`out.adoptions`; stojí na místě prvního z nich,
 * čekají jako každý bez rozkazu), věznitel je ves `to.villageId`; jejich vsi se to dozví hned od této
 * výpravy (`captives-taken`). Vlastní člověk nese své jídlo (`foodKg`).
 */
export function giveCaptives(
  s: JourneyState,
  given: readonly (TakenPerson & { foodKg?: number })[],
  to: { playerId: string; villageId: string },
  adoptId: string,
  out: TickOut,
): void {
  const first = given[0];
  if (first === undefined) return;
  const captives = given.map((x) => captiveOf(s.id, x, to.villageId, s.day));
  (out.adoptions ??= []).push({
    playerId: to.playerId,
    villageId: to.villageId,
    tick: s.tick,
    body: {
      kind: 'adopt',
      adoptId,
      cell: { ...first.cell },
      pos: { ...first.pos },
      people: given.map((x, i) => ({
        recruit: { ...captiveRecruit(x), ...(x.foodKg === undefined ? {} : { foodKg: x.foodKg }) },
        home: structuredClone(x.home!.home),
        captive: captives[i]!,
        ...(x.health === undefined ? {} : { health: x.health }),
      })),
    },
  });
  reportCaptives(s, to.villageId, captives, out);
}

/**
 * Vsi zajatých `taken` se dozví, že jsou v zajetí jednotky věznitele (`captives-taken` – ves
 * `captorVillageId`): jedna událost na ves v pořadí prvního zajatého; kupec bez domova nic.
 */
export function reportCaptives(
  s: JourneyState,
  captorVillageId: string,
  taken: readonly MemberCaptive[],
  out: TickOut,
): void {
  const byVillage = new Map<string, { prisonerId: string; personId: number }[]>();
  for (const c of taken) {
    if (c.home === null) continue;
    const list = byVillage.get(c.home.villageId) ?? [];
    list.push({ prisonerId: c.prisonerId, personId: c.person.id });
    byVillage.set(c.home.villageId, list);
  }
  for (const [villageId, list] of byVillage) {
    out.events.push({
      villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'captives-taken', captorVillageId, taken: list },
    });
  }
}

/**
 * Značka zajatce `t` (klíč zajetí podle výpravy `journeyId` – `prisonerKey`), zajat dnes (`day`)
 * jednotkou vsi `captorVillageId`; osoba a domov jako snímek.
 */
export function captiveOf(
  journeyId: string,
  t: TakenPerson,
  captorVillageId: string,
  day: number,
): MemberCaptive {
  return {
    prisonerId: prisonerKey(journeyId, captiveRecruit(t).ref),
    home: t.home === null ? null : structuredClone(t.home),
    captorVillageId,
    sinceDay: day,
    person: structuredClone(t.person),
  };
}

/** Data zajatého jako člověka výpravy – ves a číslo, jméno, věk; nebojuje (síla 0), nevede. */
export function captiveRecruit(t: TakenPerson): JourneyRecruit {
  const p = t.person;
  return {
    ref: { villageId: t.home?.villageId ?? CARAVAN_VILLAGE, personId: p.id },
    lord: false,
    strength: 0,
    fight: p.arms?.combat ?? 0,
    ...(p.name ? { name: p.name } : {}),
    ...(p.sex === 'female' ? { female: true as const } : {}),
    bornDay: p.bornDay,
  };
}

/** Stojící hlouček skupiny `party` na místě `pos` mapy `cell` – bez cíle a bez paměti cesty. */
export function standingGroup(id: number, party: number, cell: GridCell, pos: Pos): JourneyGroup {
  return {
    id,
    party,
    order: 'follow-leader',
    cell: { x: cell.x, y: cell.y },
    pos: { x: pos.x, z: pos.z },
    goal: null,
    route: [],
    leg: null,
    arrived: true,
    crossings: [],
  };
}

/**
 * Zajatci skupiny `party`, která stála bez rozkazu `JOURNEY.waitDays` (mutuje stav; groups.md,
 * řádek 40 – „Pokud zajatce nechám 3 dny někde stát, tak se vrátí domů jako každý jiný“), jdou
 * domů sami (`releaseCaptives`).
 */
export function releaseIdleCaptives(
  s: JourneyState,
  party: JourneyParty,
  tick: number,
  out: TickOut,
): void {
  const groups = new Set(s.groups.filter((g) => g.party === party.id).map((g) => g.id));
  releaseCaptives(
    s,
    s.members.filter((m) => isCaptive(m) && m.status === 'active' && groups.has(m.group)),
    tick,
    out,
  );
}

/**
 * Zajatci `leaving` jdou domů sami (mutuje stav; Rozhodnutí plánu 3): předáním výpravě hráče své vsi
 * (`out.adoptions` – `escapee`, rozkaz Domů) z místa svého hloučku – lidé jedné vsi z jednoho
 * hloučku v jednom předání; u věznitele zmizí. Kupec bez domova odejde ze světa (bez událostí).
 * Hlouček a skupina bez lidí zmizí.
 */
export function releaseCaptives(
  s: JourneyState,
  leaving: readonly JourneyMember[],
  tick: number,
  out: TickOut,
): void {
  if (leaving.length === 0) return;
  const groups = new Map(s.groups.map((g) => [g.id, g]));
  const byPlace = new Map<string, UnitAdoption>();
  for (const m of leaving) {
    const c = m.captive;
    const g = groups.get(m.group);
    if (c === undefined || c.home === null || g === undefined) continue;
    const key = `${c.home.villageId}:${g.id}`;
    let adoption = byPlace.get(key);
    if (adoption === undefined) {
      adoption = {
        playerId: c.home.playerId,
        villageId: c.home.villageId,
        tick,
        body: {
          kind: 'adopt',
          adoptId: `escape:${s.id}:${tick}:${key}`,
          cell: { ...g.cell },
          pos: { ...g.pos },
          people: [],
          then: { kind: 'home' },
        },
      };
      byPlace.set(key, adoption);
      (out.adoptions ??= []).push(adoption);
    }
    adoption.body.people.push({
      recruit: recruitOfMember(m),
      home: structuredClone(c.home.home),
      escapee: c.prisonerId,
      health: m.health,
    });
  }
  const gone = new Set(leaving);
  s.members = s.members.filter((m) => !gone.has(m));
  dropEmpty(s);
}

/**
 * Útok na vlastního zajatce (groups.md, řádek 40 – zabít zajatce = Útok, návrh Clauda): zajatec
 * vsi `villageId` s číslem `personId` padne bez boje – jeho ves dostane smrt jako padlý
 * (`journey-casualty` s `by: 'army'`); kupec zmizí. Vrátí, zda takový zajatec ve výpravě byl.
 */
export function killCaptive(
  s: JourneyState,
  personId: number,
  villageId: string,
  out: TickOut,
): boolean {
  const key = memberKey({ ref: { villageId, personId } });
  const m = s.members.find((x) => x.status === 'active' && isCaptive(x) && memberKey(x) === key);
  if (m === undefined) return false;
  if (m.captive!.home !== null) {
    out.events.push({
      villageId,
      day: s.day,
      ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
      body: { kind: 'journey-casualty', journeyId: s.id, personId, outcome: 'dead', by: 'army' },
    });
  }
  s.members = s.members.filter((x) => x !== m);
  dropEmpty(s);
  return true;
}

/**
 * Hloučky bez lidí a skupiny bez hloučků zmizí (zajatec odešel či padl); vozy a stádo hloučku, který
 * zmizel, jako po ztrátách (`dropLostCarts`, `keepHerd`).
 */
export function dropEmpty(s: JourneyState): void {
  const used = new Set(s.members.map((m) => m.group));
  // hlouček se stádem zůstává – stojí bez pasáka (Úloha 13)
  for (const a of s.animals ?? []) used.add(a.group);
  s.groups = s.groups.filter((g) => used.has(g.id));
  s.parties = s.parties.filter((p) => s.groups.some((g) => g.party === p.id));
  dropLostCarts(s);
  keepHerd(s);
}

/** Data člena výpravy pro předání (`AdoptedPerson.recruit`) – bez koně a bez vedení. */
export function recruitOfMember(m: JourneyMember): JourneyRecruit {
  return {
    ref: { ...m.ref },
    lord: false,
    strength: m.strength,
    fight: m.fight,
    ...(m.name === undefined ? {} : { name: m.name }),
    ...(m.female ? { female: true as const } : {}),
    ...(m.bornDay === undefined ? {} : { bornDay: m.bornDay }),
    ...(m.bow === undefined ? {} : { bow: m.bow }),
    ...(m.riding === undefined ? {} : { riding: m.riding }),
    ...(m.line ? { line: true as const } : {}),
    ...(m.hasBow === undefined ? {} : { hasBow: m.hasBow }),
    ...(m.quiver === undefined ? {} : { quiver: m.quiver }),
    ...(m.foodKg === undefined ? {} : { foodKg: m.foodKg }),
  };
}

const samePos = (a: Pos, b: Pos): boolean => a.x === b.x && a.z === b.z;
