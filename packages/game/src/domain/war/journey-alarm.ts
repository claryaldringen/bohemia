import { deriveSeed } from '../landscape/random';
import { sightAlarms } from './alarm';
import { decideBridges } from './alarm-bridge';
import type { VillageEventBody } from '../village/core/inbox';
import { gatesLeftShut, stewardGatesEnd, stewardGatesStep } from './alarm-gates';
import { applyDefenderAlarm, decideAlarms } from './alarm-steward';
import { MissingData, type TickContext, type TickOut } from './tick-context';
import type { CampaignMember, CampaignTarget } from './war-types';
import {
  catchFlights,
  flightFoodDay,
  flightSettled,
  moveFlights,
  settleFlights,
} from './evacuation';
import { seizeTaken } from './journey-captives';
import { insideGroupIds } from './journey-inside';
import { takeSpoils } from './journey-raid';
import type { JourneyAlarmBody, JourneyMember, JourneyState } from './journey-types';
import { herdOnly } from './journey-animals';
import { catchMessengers, messengerBack, moveMessengers, recallMessengers } from './messenger';
import type { RaidHost } from './raid-host';

// Varování, posel a útěk před skupinami výpravy (groups.md – body 9 a 14; plán 2026-12-06-groups –
// Úloha B5, Rozhodnutí plánu 14): tytéž funkce jako v tažení útočníka (`alarm.ts`, `messenger.ts`,
// `evacuation.ts`, `alarm-steward.ts`) nad hostitelem z celé výpravy (`journeyAlarmHost`). Skupinu
// spatří jen ves rodu ve válce s rodem výpravy, nebo ves, na kterou skupina útočí – návštěva v míru
// se neohlašuje (`threatContext`). Varování žije ve výpravě (`JourneyState.alarm`), do vsí jdou jen
// události schránky; volby obránce přicházejí jako záměry `alarm` cizího hráče. Jen det-math.

/** Velitel, který ve výpravě není – lidé skupin nejsou vojsko s velitelem (jako nájezd skupiny). */
const NO_COMMANDER = { villageId: '', personId: -1 } as const;

/**
 * Hostitel varování z celé výpravy (`RaidHost`): oči a ti, kdo chytají posly a uprchlíky, jsou všechny
 * hloučky s živými lidmi (tytéž objekty); cíl a boj jsou z prvního nájezdu výpravy (útěk při boji
 * u vsi rozhoduje postoj – jako u tažení), bez nájezdu cíl žádný. Fáze: nájezd, skupina venku
 * (pochod), jinak návrat. Kořist a zajatci jsou prázdní – co skupiny chytí, převezme výprava
 * (`takeBack`); zajatci nájezdů jsou v `captives` (stav napadené vsi je ještě nezná – `alarmTaken`).
 * Volba ke vzdaným je z první skupiny, která ji má (starší bod, výchozí odvést); bez ní zajetí
 * jednotkami (`captivesAsUnits` – Úloha 5 plánu 2026-12-08-captives-forest-herds: chycený posel
 * i dostižení uprchlíci jsou zajatci výpravy – `takeBack`). Zajatci výpravy v hostiteli nejsou –
 * nevidí, nechytají a nenesou; hloučky v budově (dům, hustý les – Úloha 10 téhož plánu) ani jejich
 * lidé také ne – nikdo je nevidí (groups.md, řádek 45). Ves s hráčem utíká do lesa jednotkami
 * své výpravy (`forestUnits` – Úloha 12). S `villageId` je cílem nájezd na tu ves (scéna obránce – boj nájezdu
 * v jeho vsi), jinak první.
 */
export function journeyAlarmHost(s: JourneyState, villageId?: string): RaidHost {
  const raid = s.raids?.find((r) => r.target.villageId === villageId) ?? s.raids?.[0];
  const surrendered = s.parties.find((p) => p.surrendered)?.surrendered;
  const inside = insideGroupIds(s);
  const target: CampaignTarget = raid
    ? raid.target
    : { villageId: '', cell: { ...s.home.cell }, pos: { ...s.home.pos } };
  return {
    id: s.id,
    seed: deriveSeed(s.seed, 'alarm'),
    tick: s.tick,
    day: s.day,
    playerId: s.playerId,
    leaderName: s.leaderName ?? '',
    commander: { ...NO_COMMANDER },
    deputy: null,
    assembly: s.home,
    target,
    members: s.members
      .filter((m) => m.captive === undefined && !inside.has(m.group))
      .map((m) => memberOf(s, m)),
    // stádo bez lidí nikoho nevaruje (Úloha 13 – kusy nemají oči)
    groups: s.groups.filter((g) => !inside.has(g.id) && !herdOnly(s, g)),
    supplies: { foodKg: 0 },
    loot: { foodKg: 0, herd: 0 },
    captives: (s.raids ?? []).flatMap((r) => r.captives),
    ...(surrendered ? { surrendered } : { captivesAsUnits: true as const }),
    // útěk do lesa ves s hráčem jednotkami jeho výpravy (Úloha 12 plánu 2026-12-08)
    forestUnits: { houseId: s.houseId },
    liveCommand: true,
    ...(s.plagueUntil !== undefined ? { plagueUntil: s.plagueUntil } : {}),
    ...(raid?.raidDay !== undefined ? { raidDay: raid.raidDay } : {}),
    discovered: raid?.discovered ?? [],
    ...(raid?.battle ? { battle: raid.battle } : {}),
    ...(s.alarm ? { alarm: s.alarm } : {}),
    phase: s.raids?.length
      ? 'raiding'
      : s.parties.some((p) => p.phase === 'out')
        ? 'marching'
        : 'returning',
    returnReason: null,
  };
}

/**
 * Člověk výpravy pro varování – kde je, zda žije, zda jede na koni a jeho síla do meče (na koni se
 * svým koněm – `strengthMounted`), se kterou s ním správce vsi měří síly (`stewardDefends`).
 */
function memberOf(s: JourneyState, m: JourneyMember): CampaignMember {
  return {
    ref: { ...m.ref },
    playerId: s.playerId,
    line: m.lord,
    mounted: m.mounted,
    forced: false,
    strength: m.mounted ? (m.strengthMounted ?? m.strength) : m.strength,
    health: m.health,
    vigor: 1,
    wounded: m.wounded,
    group: m.group,
    status: m.status === 'active' ? 'active' : 'fallen',
  };
}

/**
 * Komu skupiny výpravy škodí (`CampaignWorld.harmless` pro varování – groups.md, bod 9): ves, na
 * kterou skupina útočí (cíl Útoku nebo nájezdu), vždy; jinak jen ves rodu ve válce s rodem výpravy
 * (`enemyHouses`, rod vsi z `alarmOf`). Domovská ves, mír a ves bez rodu – neškodí. Vlastník vsi
 * ještě nenačtený – takt čeká (`MissingData`).
 */
function threatContext(s: JourneyState, ctx: TickContext): TickContext {
  const attacked = new Set<string>((s.raids ?? []).map((r) => r.target.villageId));
  const ownBridge = (villageId: string): boolean => {
    const owner = ctx.world.alarmOf?.(villageId);
    if (owner === null) throw new MissingData([], [villageId]);
    return owner?.playerId === s.playerId;
  };
  for (const p of s.parties) {
    // ves, jejíž most skupina seká nebo stavbu či kostel zapaluje, je napadená také (bridges.md,
    // groups.md 31–35 a 55–56)
    const t = p.attack;
    // vlastní most (Martin 11. 12. 2026) vlastní ves nijak nevaruje – sekají její lidé
    if (t?.kind === 'bridge' && ownBridge(t.villageId)) continue;
    if (
      t?.kind === 'village' ||
      t?.kind === 'bridge' ||
      t?.kind === 'building' ||
      t?.kind === 'church' ||
      t?.kind === 'structure'
    ) {
      attacked.add(t.villageId);
    }
  }
  const enemies = ctx.world.enemyHouses;
  const ask = ctx.world.alarmOf;
  const harmless = (villageId: string): boolean => {
    if (attacked.has(villageId)) return false;
    if (villageId === s.home.villageId || !enemies || enemies.size === 0 || !ask) return true;
    const owner = ask(villageId);
    if (owner === null) throw new MissingData([], [villageId]);
    return owner.houseId === null || !enemies.has(owner.houseId);
  };
  return { ...ctx, world: { ...ctx.world, harmless } };
}

/**
 * Po pohybu taktu (jako campaignTick (zrušené tažení)): spatření vsí, posli (pohyb, chycení), rozhodnutí správce
 * a NPC, správce o sekaném mostu (`decideBridges`), skupiny uprchlíků (pohyb, dostižení). Bez
 * varování a bez vsi, které skupina škodí, nic dalšího. Skončená výprava nic.
 */
export function journeyAlarmStep(
  s: JourneyState,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (s.phase === 'done') return;
  // bez války, útoku na ves a varování nikdo nic nespatří – bez hostitele (každý takt každé výpravy)
  const peaceful =
    !s.alarm &&
    !s.raids?.length &&
    (ctx.world.enemyHouses?.size ?? 0) === 0 &&
    !s.parties.some((p) =>
      ['village', 'bridge', 'building', 'church'].includes(p.attack?.kind ?? ''),
    );
  if (peaceful) return;
  const host = journeyAlarmHost(s);
  const actx = threatContext(s, ctx);
  sightAlarms(host, tick, actx, out);
  if (!host.alarm) return;
  moveMessengers(host, actx, out);
  catchMessengers(host, actx, out);
  decideAlarms(host, tick, actx, out);
  // správce o mostu, který skupina seká – brání, nebo nechá padnout (plán 2026-12-10-bridge-defence)
  decideBridges(s, host, tick, actx, out);
  // správce otevře brány, které zavřel, den po odchodu nepřítele (plán 2026-12-12-gate-control)
  stewardGatesStep(s, host, actx, out);
  moveFlights(host, actx, out);
  catchFlights(host, actx, out);
  takeBack(s, host, tick, ctx, out);
}

/**
 * Záměr obránce varované vsi do výpravy útočníka (Rozhodnutí plánu 14): posel, útěk, posli do
 * domény a přítomnost – platí jen od majitele vsi, která o skupině ví (`applyDefenderAlarm`).
 */
export function journeyAlarmIntent(
  s: JourneyState,
  byPlayer: string,
  body: JourneyAlarmBody,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (!s.alarm) return;
  const host = journeyAlarmHost(s);
  applyDefenderAlarm(host, byPlayer, body, tick, threatContext(s, ctx), out);
  takeBack(s, host, tick, ctx, out);
}

/** Denní krok: skupiny uprchlíků na cestě do hradiště jedí ze svého (`flightFoodDay`). */
export function journeyAlarmDay(s: JourneyState): void {
  if (s.alarm) flightFoodDay(journeyAlarmHost(s));
}

/**
 * Výprava skončila (jako `finish` tažení): posli se vrátí domů, skupiny uprchlíků dojdou, kam šly
 * (`recallMessengers`, `settleFlights`), správce otevře brány, které zavřel (`stewardGatesEnd`).
 */
export function journeyAlarmEnd(s: JourneyState, ctx: TickContext, out: TickOut): void {
  if (!s.alarm) return;
  const host = journeyAlarmHost(s);
  recallMessengers(host, ctx, out);
  settleFlights(host, ctx, out);
  stewardGatesEnd(s, host, ctx, out);
  if (host.alarm) s.alarm = host.alarm;
}

/** Událost, kterou vsi pošle výprava ukončená bez dopočtu (`journeyAlarmLeft`). */
export interface AlarmLeftEvent {
  /** Jednou za posla, skupinu uprchlíků a ves (přípona `ref` události – opakování nezdvojí). */
  key: string;
  villageId: string;
  day: number;
  body: VillageEventBody;
}

/**
 * Výprava `s` končí bez dopočtu (Začít znovu po konci hry ji ukončí přímo – `restartGame`):
 * události, které by jinak poslal její konec (`journeyAlarmEnd`), v den `day` – kdo z poslů ještě
 * běží, je doma (`messenger-back`), skupiny uprchlíků na cestě dojdou, kam šly (`flightSettled` –
 * do lesa `refuge-hidden`, do hradiště `refuge-arrive` den nato; `nameOf` – jméno vsi skupiny),
 * a brány, které správce zavřel, se otevřou (`gatesLeftShut`). Zbytek cesty se nesimuluje (jako
 * `away-ends` výpravy po Začít znovu); bez upozornění (návrh Clauda).
 */
export function journeyAlarmLeft(
  s: Pick<JourneyState, 'id' | 'alarm'>,
  day: number,
  nameOf: (villageId: string) => string | null,
): AlarmLeftEvent[] {
  const out: AlarmLeftEvent[] = [];
  for (const m of s.alarm?.messengers ?? []) {
    if (m.status !== 'running') continue;
    const body = messengerBack(s.id, m);
    out.push({ key: `restart-messenger:${m.refId}`, villageId: m.fromVillageId, day, body });
  }
  for (const f of s.alarm?.flights ?? []) {
    if (f.status !== 'marching') continue;
    const done = flightSettled(s.id, f, day, nameOf(f.villageId) ?? '');
    out.push({ key: `restart-flight:${f.refId}`, ...done });
  }
  for (const g of gatesLeftShut(s, day)) {
    const body: VillageEventBody = { kind: 'steward-gates', closed: false };
    out.push({ key: `restart-gates:${g.villageId}`, villageId: g.villageId, day: g.day, body });
  }
  return out;
}

/**
 * Co se v hostiteli změnilo, do výpravy: varování a kořist z chycených poslů a dostižených uprchlíků
 * (`takeSpoils` – jídlo lidem do nosnosti v pořadí výpravy, pak vozům, dobytek, u staršího bodu
 * odvedení a zajatci do stáda za hloučkem); chycení zajatci jednotkou (`host.taken` – `seizeTaken`
 * na místě chycení, věznitel ves skupiny, která je chytila).
 */
function takeBack(
  s: JourneyState,
  host: RaidHost,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  if (host.alarm) s.alarm = host.alarm;
  if (host.taken?.length) seizeTaken(s, host.taken, s.home.villageId, tick, ctx, out);
  const loot = host.loot;
  if (!loot.detail && !loot.people?.length && !loot.prisoners?.length) return;
  // kořist nesou jen ti, kdo chytali – ukrytí v budově ne (Úloha 10)
  const inside = insideGroupIds(s);
  takeSpoils(s, loot, {
    parties: s.parties.map((p) => p.id),
    people: s.members
      .filter((m) => m.captive === undefined && !inside.has(m.group))
      .map((m) => m.ref.personId),
  });
}
