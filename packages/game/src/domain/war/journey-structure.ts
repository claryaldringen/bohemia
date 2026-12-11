import { sectionSegments, structureStands } from '../village/disasters/structure-fire';
import { villagePens } from '../village/livestock/oxen';
import type { VillageState } from '../village/types';
import { battleWalls, type BattleState } from './battle';
import { objectiveDone, type BattleObjective } from './battle-objective';
import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { endAttack, mannedGroups } from './journey-fight';
import { leaveFights, stopRest } from './journey-parties';
import { approachVillage, villageTargetOf } from './journey-raid';
import type { JourneyParty, JourneyRaid, JourneyState, StructureTarget } from './journey-types';
import { battleFieldOf, leaveBattle } from './raid';
import type { RaidHost } from './raid-host';

// Útok skupiny na dřevěnou stavbu (plán 2026-12-10-wooden-fire – Úloha 5; groups.md – Útok na
// dřevěné stavby, Rozhodnutí plánu 2, 7 a 8; Martin 10. 12. 2026: „Když dá hráč útok na palisádu,
// tak to znamená jen útok na určitý úsek. A pak to je tak, že nestřelci se snaží palisádu různými
// způsoby (podsekání, zapálení, rozebrání) zničit a střelci jen ostřelují lidi na palisádě“).
// Skupina s cílem stavby (`StructureTarget`) jede nájezd na ves stavby (`approachVillage` nad
// `villageTargetOf` – válku začne nájezd, běží-li už nájezd výpravy, přidá se k němu); její hloučky
// nesou cíl (`CampaignGroup.objective` – `objectiveOf`), který dostanou v boji (`battle-objective.ts`).
// Po každém taktu boje (`structureInBattle`) padl-li cíl, skupina z boje odejde, stojí a čeká na
// další rozkaz; ves dostane `structure-destroyed`, ohrada je zapsaná v `structureFires` a podetnutá modla v `felled`. Boj bez
// dalších skupin skončí ústupem (`withdrawn`) – ztráty a průlomy zapíše `reportRaid` jako dnes.
// Žádná kořist ani odvádění. Jen det-math.

/**
 * Cíl hloučku v boji ze stavu vsi dne výpravy: úsek – jeho stojící díly, brána – její díl, ohrada
 * – zapálit přístřešek na jejím místě, modla a svatyně – podetnout modlu na jejím místě (u svatyně
 * modlu uprostřed); null – stavba nestojí.
 */
export function objectiveOf(
  t: StructureTarget,
  village: VillageState,
  day: number,
): BattleObjective | null {
  const ref = t.ref;
  if (structureStands(village, day, ref) !== 'ok') return null;
  switch (ref.structure) {
    case 'section': {
      const segments = sectionSegments(village, day, ref);
      return segments.length === 0
        ? null
        : { kind: 'wall', fortificationId: ref.fortificationId, segments };
    }
    case 'gate':
      return { kind: 'gate', fortificationId: ref.fortificationId, segment: ref.segment };
    case 'pen': {
      const pen = villagePens(village).find((p) => p.id === ref.id && p.builtDay !== null);
      return pen ? { kind: 'light', pos: { x: pen.x, z: pen.z } } : null;
    }
    case 'idol':
    case 'shrine': {
      const b = (village.sacredBuildings ?? []).find(
        (x) => x.id === ref.id && x.kind === ref.structure,
      );
      return b
        ? {
            kind: 'chop',
            id: b.id,
            structure: ref.structure,
            pos: { x: b.position.x, z: b.position.z },
          }
        : null;
    }
  }
}

/** Ves cíle na mapě ke dni výpravy; null – ves ze mapy zmizela. Nenačtená data – `MissingData`. */
function villageOf(s: JourneyState, t: StructureTarget, ctx: TickContext): VillageState | null {
  const map = ctx.world.landscapeOf(t.cell);
  if (map === null) throw new MissingData([{ ...t.cell }], []);
  if (!map.villageIds.includes(t.villageId)) return null;
  const village = ctx.world.villageAt(t.villageId, s.day);
  if (village === null) throw new MissingData([], [t.villageId]);
  return village;
}

/** Hloučky skupiny přestanou nést cíl boje. */
function dropObjective(s: JourneyState, p: JourneyParty): void {
  for (const g of s.groups) if (g.party === p.id) delete g.objective;
}

/**
 * Skupina s cílem stavby mimo boj (`fightTick`): ves či stavba zanikla – útok skončí. Jinak hloučky
 * dostanou cíl (`objectiveOf`) a skupina jde jako nájezd na ves stavby (`approachVillage`: přiblížení
 * k místu stavby `t.pos`, nový nájezd, nebo přidání k běžícímu); boj nese cíl hloučků.
 */
export function approachStructure(
  s: JourneyState,
  p: JourneyParty,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const own = mannedGroups(s, p);
  if (own.length === 0) return;
  const t = p.attack as StructureTarget;
  const village = villageOf(s, t, ctx);
  const objective = village === null ? null : objectiveOf(t, village, s.day);
  if (objective === null) {
    dropObjective(s, p);
    endAttack(s, p, out);
    return;
  }
  for (const g of own) g.objective = structuredClone(objective);
  approachVillage(s, p, tick, ctx, out, villageTargetOf(t, t.name));
}

/** Zničila průlom cíle hořením (vypálená brána, ohořelý průlom)? */
function burnedBreach(b: BattleState, fi: number, o: BattleObjective): boolean {
  if (o.kind === 'light') return true;
  if (o.kind === 'chop') return false;
  const segments = o.kind === 'wall' ? o.segments : [o.segment];
  return b.breaches.some(
    (x) =>
      x.fort === fi && segments.includes(x.segment) && x.progress.breached && x.method === 'burn',
  );
}

/** Skupina `p` skončila útok na stavbu: z boje odešla (její muži stojí, kde stojí), cíl zmizí. */
function finishParty(s: JourneyState, p: JourneyParty, b: BattleState, out: TickOut): void {
  const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
  leaveFights(s, p);
  for (const f of b.fighters) {
    if (f.side !== 'attack' || !groups.has(f.group) || f.state === 'down') continue;
    f.state = 'fled';
    f.aim = null;
    f.chosen = null;
    f.goal = null;
    f.controlled = false;
  }
  delete p.attack;
  stopRest(s, p, out);
  p.arrivedTick = null;
}

/**
 * Po taktu boje nájezdu `raid` (vedle `fireInBattle`): skupiny s cílem stavby vsi nájezdu, jejichž
 * cíl padl (`objectiveDone` – úsek má každý díl prolomený, brána vrata, ohrada zapálená), odejdou
 * z boje a stojí; ves dostane `structure-destroyed` na následující den (u ohrady navíc záznam
 * `structureFires`). Zanikla-li stavba jinak (jiná výprava ji zničila), skupina odejde bez události.
 * Nezbyla-li v nájezdu žádná skupina, boj skončí ústupem (`withdrawn`) – i když by v témže taktu
 * vyhráli útočníci (stavba nic nedrží, nepleníme). Mění stav na místě.
 */
export function structureInBattle(
  s: JourneyState,
  raid: JourneyRaid,
  host: RaidHost,
  ctx: TickContext,
  out: TickOut,
): void {
  const b = host.battle;
  if (!b || (b.outcome !== 'ongoing' && b.outcome !== 'attackers')) return;
  const mine = s.parties.filter(
    (p) =>
      raid.parties.includes(p.id) &&
      p.attack?.kind === 'structure' &&
      p.attack.villageId === raid.target.villageId,
  );
  if (mine.length === 0) return;
  const field = battleFieldOf(host, ctx);
  const walls = battleWalls(field, b);
  let left = false;
  for (const p of mine) {
    const t = p.attack as StructureTarget;
    const groups = new Set(s.groups.filter((g) => g.party === p.id).map((g) => g.id));
    const objectives = b.groups.filter(
      (g) => g.side === 'attack' && groups.has(g.id) && g.objective !== undefined,
    );
    if (objectives.length === 0) continue;
    const done = objectives.some((g) => objectiveDone(b, field, walls, g));
    if (!done) {
      // stavbu mezitím zničil někdo jiný – útok skončí bez události
      const village = ctx.world.villageAt(t.villageId, s.day);
      if (village === null || structureStands(village, s.day, t.ref) === 'ok') continue;
    } else {
      const o = objectives[0]!.objective!;
      const fi = field.forts.findIndex(
        (bf) => 'fortificationId' in o && bf.fort.id === o.fortificationId,
      );
      const burned = burnedBreach(b, fi, o);
      out.events.push({
        villageId: t.villageId,
        day: s.day + 1,
        ref: `journey:${s.id}:${s.tick}:${out.events.length}`,
        body: {
          kind: 'structure-destroyed',
          journeyId: s.id,
          ref: structuredClone(t.ref),
          ...(burned ? { burned: true as const } : {}),
        },
      });
      if (t.ref.structure === 'idol' || t.ref.structure === 'shrine') {
        (s.felled ??= []).push({
          villageId: t.villageId,
          ref: structuredClone(t.ref),
          day: s.day,
        });
      }
      if (t.ref.structure === 'pen') {
        (s.structureFires ??= []).push({
          villageId: t.villageId,
          ref: structuredClone(t.ref),
          litDay: s.day,
          at: { cell: { ...t.cell }, pos: { ...t.pos } },
        });
      }
    }
    dropObjective(s, p);
    finishParty(s, p, b, out);
    left = true;
  }
  if (left && raid.parties.length === 0) {
    if (b.outcome === 'attackers') b.outcome = 'withdrawn';
    leaveBattle(host);
  }
}
