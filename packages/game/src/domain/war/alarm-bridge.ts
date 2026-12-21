import { villageSeat } from '../village/people/seat';
import type { Bridge, VillageState } from '../village/types';
import { villageEnclosure } from './fort-enclosure';
import { alarmEnded } from './alarm';
import { alarmChoices, deciderOf } from './alarm-steward';
import type { AlarmVillage } from './alarm-types';
import { bridgeValue } from './bridge-value';
import { gridOf, MissingData, type TickContext, type TickOut } from './tick-context';
import type {
  AdoptedPerson,
  CampaignMember,
  CampaignVillage,
  ReinforcementOrigin,
  UnitAdoption,
} from './war-types';
import { defenderRoster, type Defender } from './defenders';
import { recruitOf } from './expedition-people';
import { stewardDefends } from './flight';
import type { JourneyState, PartyTarget } from './journey-types';
import { marchBridgesOf } from './march-grid';
import { memberStrength, type RaidHost } from './raid-host';
import { refugeHostOf } from './refuge-choice';

// Správce rozhodne o mostu, který skupina výpravy seká (plán 2026-12-10-bridge-defence – Úloha 5,
// Rozhodnutí plánu 1–6 a 9; groups.md, řádky 36–38 – Martin 8. 12. 2026): jakmile ves o skupině ví
// (varování) a skupina má Útok na její stojící dřevěný most, rozhodne, kdo za ves rozhoduje při
// varování (`deciderOf`) – hráč u hry nic (pošle muže sám), bez hráče správce. Správce most brání,
// jen má-li hodnotu (`bridgeValue` – útěk do hradiště či lesa nebo posily vedou přes most) a ozbrojení
// muži vsi doma mají aspoň 1,5× sílu sekáčů (`stewardDefends` – týž poměr jako výpad a řádek 53);
// pak je předá hráči vsi jako skupinu u branky dvorce s Útokem na skupinu sekáčů (`UnitAdoption`).
// Jinak most nechá padnout (postaví ho znovu – Úloha 6). NPC ves a ves bez hráče most nebrání (nemají
// vlastní skupiny na mapě). Jednou za výpravu útočníka a most (`AlarmVillage.bridges`). Jen det-math.

/**
 * Živí lidé hostitele (`journeyAlarmHost` – bez zajatců a ukrytých v budově) ze skupin výpravy
 * s Útokem na most `bridgeId` vsi `villageId` – i ti, co k němu teprve jdou.
 */
export function bridgeCutters(
  s: JourneyState,
  host: RaidHost,
  villageId: string,
  bridgeId: number,
): CampaignMember[] {
  const parties = new Set(
    s.parties
      .filter(
        (p) =>
          p.attack?.kind === 'bridge' &&
          p.attack.villageId === villageId &&
          p.attack.bridgeId === bridgeId,
      )
      .map((p) => p.id),
  );
  const groups = new Set(s.groups.filter((g) => parties.has(g.party)).map((g) => g.id));
  return host.members.filter((m) => m.status === 'active' && groups.has(m.group));
}

/**
 * Lidé vsi `villageId` v boji nájezdu této výpravy na tu ves (obránci `d:<id>`, i padlí) – na most
 * nejdou (Review Focus 1: muž na dvou místech).
 */
export function raidDefenders(s: JourneyState, villageId: string): Set<number> {
  const ids = new Set<number>();
  for (const r of s.raids ?? []) {
    if (r.target.villageId !== villageId || !r.battle) continue;
    for (const f of r.battle.fighters) {
      if (f.side === 'defend' && f.id.startsWith('d:')) ids.add(f.ref);
    }
  }
  return ids;
}

/**
 * Po `decideAlarms`: za každou varovanou ves (`warnTick` ≤ takt, varování neskončilo vzdáním
 * vojvody) a každý její stojící dřevěný most, na který má některá skupina výpravy Útok a o kterém
 * ještě nikdo nerozhodl (`AlarmVillage.bridges`), rozhodne správce (Rozhodnutí plánu 1–6). Mosty
 * podle id, vsi v pořadí varování – předání téhož taktu jsou v pevném pořadí.
 */
export function decideBridges(
  s: JourneyState,
  host: RaidHost,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const alarm = host.alarm;
  if (!alarm) return;
  const attacked = attackedBridges(s);
  if (attacked.size === 0) return;
  for (const v of alarm.villages) {
    const ids = attacked.get(v.villageId);
    if (!ids || v.warnTick > tick || alarmEnded(host, v.villageId)) continue;
    for (const bridgeId of ids) {
      if (v.bridges?.some((b) => b.bridgeId === bridgeId)) continue;
      decideBridge(s, host, v, bridgeId, tick, ctx, out);
    }
  }
}

/** Mosty pod Útokem skupin výpravy podle vsi (id vzestupně). */
function attackedBridges(s: JourneyState): Map<string, number[]> {
  const byVillage = new Map<string, number[]>();
  for (const p of s.parties) {
    const t = p.attack;
    if (t?.kind !== 'bridge') continue;
    const ids = byVillage.get(t.villageId) ?? [];
    if (!ids.includes(t.bridgeId)) ids.push(t.bridgeId);
    byVillage.set(t.villageId, ids);
  }
  for (const ids of byVillage.values()) ids.sort((a, b) => a - b);
  return byVillage;
}

/**
 * Rozhodnutí o mostu `bridgeId` vsi `v`: kamenný, stržený nebo výpravou už přeseknutý most – nic;
 * bez sekáčů nic. Kdo rozhoduje (`deciderOf`): hráč – nic (rozhodne správce, až hráč odejde), 'ask' –
 * ves se zeptá (`askedTick`, jako `decideDomain`); správce: NPC ves a ves bez hráče most nebrání; jinak
 * hodnota mostu (`bridgeValue` nad stavem vsi bez toho, co dnes odvedl útěk či posel – `alarmChoices`)
 * a síla (ozbrojení muži doma bez lidí v boji nájezdu – `defenderRoster`, jen lidé vsi) proti
 * sekáčům (`stewardDefends`). Obrana – předání (`defenceAdoption`).
 */
function decideBridge(
  s: JourneyState,
  host: RaidHost,
  v: AlarmVillage,
  bridgeId: number,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const state = ctx.world.villageAt(v.villageId, s.day);
  if (state === null) throw new MissingData([], [v.villageId]);
  const bridge = marchBridgesOf(state, s.day).find((b) => b.id === bridgeId);
  if (bridge?.kind !== 'wood') return;
  const fell = (s.bridgeCuts ?? []).some(
    (c) => c.villageId === v.villageId && c.bridgeId === bridgeId && c.fell === true,
  );
  if (fell) return;
  // vlastní most sekají lidé vlastníka – ves ho nebrání proti sobě (Martin 11. 12. 2026)
  if (v.owner.playerId === s.playerId) return;
  const cutters = bridgeCutters(s, host, v.villageId, bridgeId);
  if (cutters.length === 0) return;
  const by = deciderOf(host, v, tick, ctx);
  if (by === 'ask') v.askedTick = tick;
  if (by !== 'steward') return;
  if (v.owner.npc || v.owner.playerId === null) {
    record(v, { bridgeId, tick, defend: false });
    return;
  }
  const { options, home, village, landscape } = alarmChoices(host, v, tick, ctx);
  const gate = villageSeat(home) ? village.pos : null;
  const value = bridgeValue({
    grid: gridOf(village.cell, s.day, ctx),
    ends: bridge.ends,
    cell: village.cell,
    gate,
    hillfortToward: options.route[1] ?? null,
    ownRefuge:
      refugeHostOf(
        v.villageId,
        home,
        landscape,
        village.cell,
        s.day,
        villageEnclosure(landscape, home, s.day),
      ) !== null,
    reinforcements: reinforcementsOf(v.villageId, ctx),
  });
  const fighting = raidDefenders(s, v.villageId);
  const armed = defenderRoster(home, s.day).filter((d) => d.armed && !fighting.has(d.personId));
  const enemy = cutters.map((m) => ({ strength: memberStrength(m) }));
  const worth = value.escape || value.reinforcements;
  if (!worth || gate === null || armed.length === 0 || !stewardDefends(enemy, armed)) {
    record(v, { bridgeId, tick, defend: false });
    return;
  }
  const adoption = defenceAdoption(s, v, home, {
    bridge,
    cutters,
    armed,
    from: { villageId: v.villageId, cell: village.cell, pos: gate },
    name: ctx.world.villageNameOf?.(v.villageId) ?? null,
  });
  (out.adoptions ??= []).push(adoption);
  record(v, {
    bridgeId,
    tick,
    defend: true,
    people: adoption.body.people.map((p) => p.recruit.ref.personId),
  });
}

/**
 * Odkud ves čeká posily (`CampaignWorld.reinforcementsOf`); nenačtené – takt čeká (`MissingData`);
 * svět bez portu posil – žádné.
 */
function reinforcementsOf(villageId: string, ctx: TickContext): readonly ReinforcementOrigin[] {
  const ask = ctx.world.reinforcementsOf;
  if (!ask) return [];
  const origins = ask(villageId);
  if (origins === null) throw new MissingData([], [villageId]);
  return origins;
}

/** Zapíše rozhodnutí o mostu – seřazené podle `bridgeId` (stav je JSON, pořadí pevné). */
function record(v: AlarmVillage, decision: NonNullable<AlarmVillage['bridges']>[number]): void {
  const list = (v.bridges ??= []);
  list.push(decision);
  list.sort((a, b) => a.bridgeId - b.bridgeId);
}

/**
 * Předání obránců mostu hráči vsi (Rozhodnutí plánu 5–7): nová skupina z ozbrojených mužů `armed`
 * stojí u branky dvorce `from` a dostane Útok na skupinu sekáčů s nejvíc živými lidmi (shoda – menší
 * id); bez zásob – jsou na své mapě, ves je živí doma. Klíč předání `bridge-defence:<výprava>:<ves>:
 * <most>` nese každý obránce (`defence` – výprava hráče ho ohlásí vsi `defence-joined`).
 */
function defenceAdoption(
  s: JourneyState,
  v: AlarmVillage,
  state: VillageState,
  input: {
    bridge: Bridge;
    cutters: readonly CampaignMember[];
    armed: readonly Defender[];
    from: CampaignVillage;
    name: string | null;
  },
): UnitAdoption {
  const adoptId = `bridge-defence:${s.id}:${v.villageId}:${input.bridge.id}`;
  const home: CampaignVillage = {
    villageId: v.villageId,
    cell: { ...input.from.cell },
    pos: { ...input.from.pos },
    ...(input.name === null ? {} : { name: input.name }),
  };
  const people: AdoptedPerson[] = [];
  for (const d of input.armed) {
    const person = state.people.find((p) => p.id === d.personId);
    if (!person) continue;
    const recruit = recruitOf(state, person, s.day, v.villageId);
    people.push({ recruit, home: structuredClone(home), defence: adoptId });
  }
  const target: PartyTarget = {
    kind: 'party',
    journeyId: s.id,
    partyId: cuttersParty(s, input.cutters),
    playerId: s.playerId,
    houseId: s.houseId,
    villageId: s.home.villageId,
  };
  return {
    playerId: v.owner.playerId!,
    villageId: v.villageId,
    tick: s.tick,
    body: {
      kind: 'adopt',
      adoptId,
      cell: { ...input.from.cell },
      pos: { ...input.from.pos },
      people,
      then: {
        kind: 'attack',
        target,
        defends: { villageId: v.villageId, bridgeId: input.bridge.id, threat: s.houseId },
      },
    },
  };
}

/** Skupina sekáčů s nejvíc živými lidmi (shoda – menší id). */
function cuttersParty(s: JourneyState, cutters: readonly CampaignMember[]): number {
  const partyOf = new Map(s.groups.map((g) => [g.id, g.party]));
  const count = new Map<number, number>();
  for (const m of cutters) {
    const party = partyOf.get(m.group);
    if (party !== undefined) count.set(party, (count.get(party) ?? 0) + 1);
  }
  let best = -1;
  let most = 0;
  for (const [party, n] of count) {
    if (n > most || (n === most && party < best)) {
      best = party;
      most = n;
    }
  }
  return best;
}
