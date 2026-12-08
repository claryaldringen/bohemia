import { isInjured } from '../village/people/people';
import type { VillageState } from '../village/types';
import { rankSpot, type BattleState } from './battle';
import { MissingData, sameCell, type TickContext } from './campaign-tick';
import type { CampaignAttack, CampaignJourneyCommand } from './campaign-types';
import type { RaidHost } from './raid-host';
import type { Defender } from './defenders';
import { fightStrength } from './fight-strength';
import { riderHorse } from './journey-horses';
import type { PartyRider } from './journey-types';
import type { MarchGrid, Pos } from './march-grid';
import { dist2 } from './orders';
import type { PatrolPoint } from './patrol-types';

// Vojsko proti hlídce (patrols.md – Vojsko proti hlídce; plán 2026-12-05-patrols, Úloha 12): cíl
// tažení je hlídka (`CampaignState.target.patrol`). Boj začne, jakmile kterýkoli muž vojska stojí
// v dohledu některého hloučku napadené hlídky (dohled hlídky `sightM` – Pravidla 5); hlídka bojuje
// jako nájezd bez vsi – muži u svých hloučků jako obránci vsi, bez domů, kořisti a útočiště. Konec
// boje vydá výpravě ztráty (`army-losses`) a útok, kterým vznikne válka (`CampaignAttack`).

/**
 * Hloučky napadené hlídky na mapě cíle – body registru (`CampaignWorld.patrolsOn`) téže výpravy
 * a skupiny, v pořadí hloučků. Svět bez registru – žádné; registr mapy nenačtený – `MissingData`.
 */
export function targetPatrolSpots(s: RaidHost, ctx: TickContext): PatrolPoint[] {
  const t = s.target.patrol;
  const on = ctx.world.patrolsOn;
  if (t === undefined || on === undefined) return [];
  const points = on(s.target.cell);
  if (points === null) throw new MissingData([{ ...s.target.cell }], []);
  return points
    .filter(
      (p) =>
        p.journeyId === t.journeyId && p.partyId === t.partyId && sameCell(p.cell, s.target.cell),
    )
    .sort((a, b) => a.groupId - b.groupId);
}

/**
 * Stojí kterýkoli muž vojska (skupina s živými muži na mapě cíle) v dohledu některého z hloučků
 * `spots` (`sightM` hloučku)?
 */
export function patrolInSight(s: RaidHost, spots: readonly PatrolPoint[]): boolean {
  if (spots.length === 0) return false;
  const manned = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  return s.groups.some(
    (g) =>
      manned.has(g.id) &&
      sameCell(g.cell, s.target.cell) &&
      spots.some((p) => dist2(g.pos, p.pos) <= p.sightM * p.sightM),
  );
}

/**
 * Narazilo vojsko na pochodu na napadenou hlídku (`patrolInSight`)? Registr se čte jen, stojí-li
 * některá skupina s živými muži na mapě cíle.
 */
export function meetsPatrol(s: RaidHost, ctx: TickContext): boolean {
  const manned = new Set(s.members.filter((m) => m.status === 'active').map((m) => m.group));
  if (!s.groups.some((g) => manned.has(g.id) && sameCell(g.cell, s.target.cell))) return false;
  return patrolInSight(s, targetPatrolSpots(s, ctx));
}

/**
 * Hlouček napadené skupiny na mapě boje: místo a id lidí domovské vsi (chybí – bod hlídky uložený
 * před Úlohou 12 plánu 2026-12-05-patrols, nikdo).
 */
export interface PartySpot {
  pos: Pos;
  members?: readonly number[];
}

/**
 * Lidé napadené skupiny do boje (patrols.md – Vojsko proti hlídce, bod 4; groups.md – bod 3,
 * Rozhodnutí plánu 5): lidé hloučků (`members`) ze stavu domovské vsi `home` v den `day`, silou
 * jako obránci vsi (`fightStrength` – muž rodu s lukem, muž 16–44 let silou vesničana, ostatní
 * `defenderOther`); každý hlouček je skupina domů, lidé v ní stojí v šiku kolem místa hloučku jako
 * útočníci (`rankSpot` na mřížce bojiště `grid` – ne v jednom bodě; návrh Clauda) a od svých míst
 * se nevzdálí víc než `houseGroupM`. Zraněný a kdo ve vsi není, nebojuje. Pořadí hloučků a lidí
 * v nich. Jezdec na koni (`riders` – z fakt o skupině jiné výpravy; groups.md, bod 25) bojuje jako
 * útočník výpravy: síla se svým koněm (`riderHorse`), `mounted`. Hlídka napadená vojskem tažení
 * jezdce nezná – bojuje pěšky; skupina napadená Útokem výpravy i host boje (`journey-fight.ts`).
 */
export function partyDefenders(
  home: VillageState,
  spots: readonly PartySpot[],
  day: number,
  grid: MarchGrid,
  riders: readonly PartyRider[] = [],
): Defender[] {
  const people = new Map(home.people.map((p) => [p.id, p]));
  const horses = new Map(riders.map((r) => [r.personId, r.horseId]));
  const taken = new Set<number>();
  const out: Defender[] = [];
  spots.forEach((spot, houseGroup) => {
    let k = 0;
    for (const id of spot.members ?? []) {
      const p = people.get(id);
      if (!p || taken.has(id) || isInjured(p, day)) continue;
      taken.add(id);
      const mounted = horses.has(id);
      const horse = mounted ? (riderHorse(home, id, horses.get(id), day)?.horse ?? null) : null;
      const { strength, line, bowSkill, armed } = fightStrength(home, p, day, horse);
      out.push({
        personId: id,
        pos: rankSpot(grid, spot.pos, k++),
        houseGroup,
        strength,
        line,
        bow: line,
        ...(bowSkill !== undefined ? { bowSkill } : {}),
        ...(mounted ? { mounted: true as const } : {}),
        atHouseOnly: false,
        lastLine: false,
        ...(armed ? { armed } : {}),
      });
    }
  });
  return out;
}

/**
 * Konec boje s hlídkou: výpravě ztráty (`army-losses` – padlí a ranění muži hlídky; pobitá hlídka
 * `turnHome`, jinak stojí dál) a útok na rod hlídky, kterým vznikne válka (bod 3 – až koncem boje,
 * aby odvolání výjezdů při vzniku války hlídku nestáhlo dřív).
 */
export function patrolFightEnd(
  s: RaidHost,
  b: BattleState,
): { command: CampaignJourneyCommand; attack: CampaignAttack } {
  const t = s.target.patrol!;
  const down = b.fighters.filter((f) => f.side === 'defend' && f.state === 'down');
  return {
    command: {
      journeyId: t.journeyId,
      tick: s.tick,
      body: {
        kind: 'army-losses',
        party: t.partyId,
        fallen: down.filter((f) => f.killed).map((f) => f.ref),
        wounded: down.filter((f) => !f.killed).map((f) => f.ref),
        turnHome: b.outcome === 'attackers',
      },
    },
    attack: { defenderHouseId: t.houseId, day: s.day },
  };
}
