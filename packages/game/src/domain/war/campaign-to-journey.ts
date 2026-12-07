import type { WorldClock } from '../calendar';
import type { NewVillageEvent } from '../village/core/inbox';
import { HERD_SPECIES } from '../village/livestock/livestock';
import type { Person } from '../village/types';
import type { CampaignMember, CampaignState } from './campaign-types';
import type {
  JourneyGroup,
  JourneyHerd,
  JourneyMember,
  JourneyParty,
  JourneyState,
} from './journey-types';
import { sameRef } from './raid';
import { dayOfTick } from './ticks';

// Převod běžícího tažení na výpravu (groups.md – bod 1, Rozhodnutí plánu 17; plán 2026-12-06-groups
// – Úloha B10): tažení jako samostatná věc zaniká, jeho lidé jdou dál jako skupiny výpravy se stejným
// id – odkazy `away.refId` ve vsích sedí (`away: campaign` se ve vsi počítá jako výprava). Tažení
// v boji či nájezdu doběhne a převede se po něm. Záměry tažení se zahodí, tažení skončí bez svých
// událostí (návrat, kronika, upozornění) – lidé, poloha, cíl cesty, jídlo, kořist a varování jdou
// do výpravy.

/** Výsledek převodu: výprava a události do vsí, které výprava posílá hned, tažení až po návratu. */
export interface CampaignConversion {
  journey: JourneyState;
  /**
   * Ztráty, které tažení hlásí až návratem (`campaign-return` – padlí vesničané a ranění): výprava je
   * hlásí hned (`journey-casualty` s `by: 'army'`), takže je ves dostane při převodu – jinak by se
   * padlý vrátil koncem výpravy domů živý (návrh Clauda).
   */
  villageEvents: NewVillageEvent[];
}

/**
 * Jde tažení převést teď? Ne v nájezdu, v boji ani před odesláním výsledku boje (`raidDay`), ne
 * skončené a ne s muži z víc vsí – výprava má jednu domovskou ves (návrh Clauda: takové tažení
 * doběhne jako tažení). Bez rodu vůdce (`houseId` – bod z doby před znalostí rodu) taky ne.
 */
export function canConvertCampaign(state: CampaignState): boolean {
  if (state.phase === 'done' || state.phase === 'raiding') return false;
  const battle = state.battle;
  if (battle && (battle.outcome === 'ongoing' || state.raidDay === undefined)) return false;
  if (state.houseId === undefined) return false;
  return state.members.every((m) => m.ref.villageId === state.assembly.villageId);
}

/**
 * Výprava z tažení `state` (vstup nemění); null – teď nejde (`canConvertCampaign`), zkusí se příští
 * kolo. Živí muži → lidé výpravy (síla, zdraví, raněný, kůň – `mounted` jede, vojvoda = velitel
 * živého vedení), skupiny → skupiny výpravy (skupina i hlouček mají id skupiny tažení; poloha, cíl,
 * úsek a paměť cesty beze změny – kdo šel k cíli, dojde tam a stojí; kdo se vracel, jde domů), jídlo
 * `supplies.foodKg` a uloupené jídlo rovným dílem lidem, skladba kořisti do `lootFood`, dobytek,
 * odvedení a zajatci do stáda se skupinou velitele, varování, mor a co muži viděli beze změny.
 * `people` – lidé domovské vsi (jméno, pohlaví, narození, boj a jízda; chybí – výprava je nezná).
 */
export function campaignToJourney(
  state: CampaignState,
  clock: WorldClock,
  people?: ReadonlyMap<number, Person>,
): CampaignConversion | null {
  if (!canConvertCampaign(state)) return null;
  const s = structuredClone(state);
  const active = s.members.filter((m) => m.status === 'active');
  const foodKg = active.length > 0 ? s.supplies.foodKg / active.length : 0;
  const lootKg = active.length > 0 ? s.loot.foodKg / active.length : 0;
  const members = active.map((m) => memberOf(s, m, people?.get(m.ref.personId), foodKg, lootKg));
  const alive = new Set(active.map((m) => m.group));
  const returning = s.phase === 'returning' || s.phase === 'disbanded';
  const home = s.assembly;
  const groups: JourneyGroup[] = s.groups
    .filter((g) => alive.has(g.id))
    // vracející se hlouček, který už stojí, výprava dovede domů znovu (stojící hlouček nejde)
    .map((g) => ({
      ...g,
      party: g.id,
      ...(returning ? { arrived: false, goal: g.goal ?? { cell: home.cell, pos: home.pos } } : {}),
    }));
  const parties: JourneyParty[] = groups.map((g) => ({
    id: g.id,
    phase: returning ? 'returning' : 'out',
    arrivedTick: !returning && g.arrived ? s.tick : null,
  }));
  const herd = herdOf(s, active);
  const detail = s.loot.detail;
  const journey: JourneyState = {
    kind: 'journey',
    id: s.id,
    seed: s.seed,
    tick: s.tick,
    day: s.day,
    throughDay: s.throughDay ?? dayOfTick(s.tick + 1, clock) - 1,
    phase: 'out',
    playerId: s.playerId,
    houseId: s.houseId!,
    home,
    members,
    groups,
    ...(s.marchGridVersion !== undefined ? { marchGridVersion: s.marchGridVersion } : {}),
    parties,
    nextId: Math.max(-1, ...groups.map((g) => g.id)) + 1,
    ...(s.seen ? { seen: s.seen } : {}),
    ...(s.plagueUntil !== undefined ? { plagueUntil: s.plagueUntil } : {}),
    ...(s.alarm ? { alarm: s.alarm } : {}),
    ...(herd ? { herd } : {}),
    ...(detail && lootKg > 0
      ? {
          lootFood: {
            grainKg: detail.grainKg,
            legumesKg: detail.legumesKg,
            meatKg: detail.meatKg,
            cheeseKg: detail.cheeseKg,
          },
        }
      : {}),
  };
  return { journey, villageEvents: casualties(s) };
}

function memberOf(
  s: CampaignState,
  m: CampaignMember,
  person: Person | undefined,
  foodKg: number,
  lootKg: number,
): JourneyMember {
  return {
    ref: m.ref,
    lord: s.liveCommand && sameRef(m.ref, s.commander),
    mounted: m.mounted,
    ...(m.mounted ? { horse: 'ridden' as const } : {}),
    strength: m.strength,
    fight: person?.arms?.combat ?? 0,
    health: m.health,
    wounded: m.wounded,
    ...(m.woundedDay !== undefined ? { woundedDay: m.woundedDay } : {}),
    status: 'active',
    group: m.group,
    ...(person?.name !== undefined ? { name: person.name } : {}),
    ...(person?.sex === 'female' ? { female: true as const } : {}),
    ...(person ? { bornDay: person.bornDay } : {}),
    ...(m.bowSkill !== undefined ? { bow: m.bowSkill } : {}),
    ...(person?.arms ? { riding: person.arms.riding } : {}),
    ...(m.line ? { line: true as const } : {}),
    foodKg,
    ...(lootKg > 0 ? { lootKg } : {}),
  };
}

/** Dobytek, odvedení a zajatci tažení – jdou se skupinou velitele (jako u tažení), jinak s první. */
function herdOf(s: CampaignState, active: readonly CampaignMember[]): JourneyHerd | null {
  const livestock = s.loot.detail?.livestock;
  const people = s.loot.people ?? [];
  const prisoners = s.loot.prisoners ?? [];
  const any = HERD_SPECIES.some((sp) => (livestock?.[sp] ?? 0) > 0);
  if (!any && people.length === 0 && prisoners.length === 0) return null;
  const lead = active.find((m) => sameRef(m.ref, s.commander)) ?? active[0];
  if (!lead) return null;
  return {
    group: lead.group,
    livestock: { sheep: 0, goat: 0, pig: 0, cow: 0, ...livestock },
    ...(people.length > 0 ? { people } : {}),
    ...(prisoners.length > 0 ? { prisoners } : {}),
  };
}

/**
 * Padlí vesničané a ranění, o kterých ves ještě neví (tažení je hlásí až `campaign-return`; padlého
 * muže rodu ohlásil nájezd hned – `line-man-fell`): `journey-casualty` na další den (jako události
 * tažení – `post`).
 */
function casualties(s: CampaignState): NewVillageEvent[] {
  const out: NewVillageEvent[] = [];
  for (const m of s.members) {
    const dead = m.status === 'fallen' && !m.line;
    const wounded = m.status === 'active' && m.wounded;
    if (!dead && !wounded) continue;
    out.push({
      villageId: m.ref.villageId,
      day: s.day + 1,
      ref: `camp:${s.id}:journey:${out.length}`,
      body: {
        kind: 'journey-casualty',
        journeyId: s.id,
        personId: m.ref.personId,
        outcome: dead ? 'dead' : 'wounded',
        by: 'army',
      },
    });
  }
  return out;
}
