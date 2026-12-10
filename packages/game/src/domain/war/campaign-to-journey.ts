import type { WorldClock } from '../calendar';
import type { NewVillageEvent } from '../village/core/inbox';
import { HERD_SPECIES } from '../village/livestock/livestock';
import type { Person } from '../village/types';
import type { CampaignMember, CampaignState, CampaignVillage } from './campaign-types';
import { sendPartyHome } from './journey-homes';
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

/** Další domovská ves mužů tažení – místo (dvorec) a lidé (jména a dovednosti; Úloha B9). */
export interface ConversionHome {
  home: CampaignVillage;
  people: ReadonlyMap<number, Person>;
}

/**
 * Jde tažení převést teď? Ne v nájezdu, v boji ani před odesláním výsledku boje (`raidDay`), ne
 * skončené. Muži z víc vsí (Úloha B9) jen se známými domovy ostatních vsí (`homes` – id vsí;
 * chybí – jen muži shromaždiště) a s různými čísly živých mužů (čísla lidí jsou ve výpravě
 * jedinečná; jinak tažení doběhne jako tažení – návrh Clauda). Bez rodu vůdce (`houseId` – bod
 * z doby před znalostí rodu) taky ne.
 */
export function canConvertCampaign(state: CampaignState, homes?: ReadonlySet<string>): boolean {
  if (state.phase === 'done' || state.phase === 'raiding') return false;
  const battle = state.battle;
  if (battle && (battle.outcome === 'ongoing' || state.raidDay === undefined)) return false;
  if (state.houseId === undefined) return false;
  const active = state.members.filter((m) => m.status === 'active');
  if (new Set(active.map((m) => m.ref.personId)).size !== active.length) return false;
  return state.members.every(
    (m) => m.ref.villageId === state.assembly.villageId || homes?.has(m.ref.villageId) === true,
  );
}

/** Domovské vsi mužů tažení mimo shromaždiště – načte je volající (`ConversionHome`). */
export function campaignVillages(state: CampaignState): string[] {
  const ids = new Set(state.members.map((m) => m.ref.villageId));
  ids.delete(state.assembly.villageId);
  return [...ids];
}

/**
 * Výprava z tažení `state` (vstup nemění); null – teď nejde (`canConvertCampaign`), zkusí se příští
 * kolo. Živí muži → lidé výpravy (síla, zdraví, raněný, kůň – `mounted` jede, vojvoda = velitel
 * živého vedení), skupiny → skupiny výpravy (skupina i hlouček mají id skupiny tažení; poloha, cíl,
 * úsek a paměť cesty beze změny – kdo šel k cíli, dojde tam a stojí; kdo se vracel, jde domů), jídlo
 * `supplies.foodKg` a uloupené jídlo rovným dílem lidem, skladba kořisti do `lootFood`, dobytek,
 * odvedení a zajatci do stáda se skupinou velitele, varování, mor a co muži viděli beze změny.
 * `people` – lidé domovské vsi (jméno, pohlaví, narození, boj a jízda; chybí – výprava je nezná).
 * `others` – další domovské vsi mužů (Úloha B9): výprava je dostane do `homes`; vracející se
 * skupiny s muži víc vsí jdou každý hlouček do své vsi (`sendPartyHome`).
 */
export function campaignToJourney(
  state: CampaignState,
  clock: WorldClock,
  people?: ReadonlyMap<number, Person>,
  others: ReadonlyMap<string, ConversionHome> = new Map(),
): CampaignConversion | null {
  if (!canConvertCampaign(state, new Set(others.keys()))) return null;
  const s = structuredClone(state);
  const active = s.members.filter((m) => m.status === 'active');
  const foodKg = active.length > 0 ? s.supplies.foodKg / active.length : 0;
  const lootKg = active.length > 0 ? s.loot.foodKg / active.length : 0;
  const personOf = (m: CampaignMember): Person | undefined =>
    m.ref.villageId === s.assembly.villageId
      ? people?.get(m.ref.personId)
      : others.get(m.ref.villageId)?.people.get(m.ref.personId);
  const members = active.map((m) => memberOf(s, m, personOf(m), foodKg, lootKg));
  const homes = Object.fromEntries(
    [...others]
      .filter(([id]) => active.some((m) => m.ref.villageId === id))
      .map(([id, h]) => [id, structuredClone(h.home)]),
  );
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
    ...(Object.keys(homes).length > 0 ? { homes } : {}),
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
  // muži víc vsí na cestě domů – každý hlouček do své vsi
  if (returning && journey.homes) for (const p of parties) sendPartyHome(journey, p.id);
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
    ...(m.hasBow === undefined ? {} : { hasBow: m.hasBow }),
    ...(m.quiver === undefined ? {} : { quiver: m.quiver }),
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
