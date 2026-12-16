// Místa hromad klád ve scéně bez Babylonu (forest.md – Mýcení a hromada klád): co `LogPile` kreslí
// a kde. Hledání míst je drahé (stovky zkoušených míst na hromadu), proto se pamatuje a opakuje,
// jen když se změnilo, co místo omezuje.
import type { Landscape, ObstacleChanges, ObstacleLayer, Point } from '@bohemia/game';
import type { SceneVillage } from '../village-view';
import {
  freeKeys,
  logPileSite,
  logStackSite,
  pileCorners,
  stoneFootprints,
  type FreeKeys,
  type LogPileSite,
} from './log-pile-layout';

/** Po kolika pokácených stromech se hromadě bez místa hledá místo znovu. */
const RETRY_REMOVED = 12;

/** Hromady klád na místech, jak je scéna kreslí. */
export interface PlacedLogPiles {
  /** Klády bez hromady (ves před převodem) u obydlí nejblíž lesu – jen když nějaké jsou. */
  loose: { site: LogPileSite; count: number } | null;
  /** Hromady (`LogStack`) s místem v pořadí kreslení. */
  stacks: { id: number; site: LogPileSite; logs: number }[];
}

/** Co se mezi dvěma stavy vsi stalo s položkami, které místa omezují. */
interface KeysChange {
  /** Něco přibylo nebo ubylo – místo hromady se ověří (pole, stavba nebo cesta na něm). */
  changed: boolean;
  /** Něco ubylo – hromada bez místa ho může najít. */
  freed: boolean;
}

function compare(before: Set<string> | undefined, after: Set<string>): KeysChange {
  if (!before) return { changed: true, freed: true };
  let freed = false;
  for (const key of before) {
    if (!after.has(key)) {
      freed = true;
      break;
    }
  }
  return { changed: freed || before.size !== after.size, freed };
}

const sameSite = (a: LogPileSite | null, b: LogPileSite | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.x === b.x &&
    a.z === b.z &&
    a.rotation === b.rotation &&
    a.stacks === b.stacks);

/**
 * Místa hromad klád podle vsi: klády bez hromady u obydlí nejblíž lesu, bývalá hromada u vsi u svého
 * obydlí a hromady u lesa (`logStackSite`) – pořadí a místa jako při hledání všech znovu. Místo
 * hromady se ověří, jen když ve vsi něco přibylo (pole, obydlí, cesta, hromada kamene nebo jiná
 * hromada klád se posunula) – volné místo zůstane, jinak se hledá nové. Hromada bez místa hledá
 * znovu, jen když něco ubylo nebo padlo dalších RETRY_REMOVED stromů – přibývání místo nikdy
 * neuvolní.
 */
export class LogPileSites {
  private keys: FreeKeys | null = null;
  private loose: { site: LogPileSite | null; retry: number } | null = null;
  /** Místa hromad podle id: kotva (poloha a obydlí), místo a kdy se naposled hledalo. */
  private readonly stacks = new Map<
    number,
    { anchor: string; site: LogPileSite | null; retry: number }
  >();
  /** Klády bez hromady ležely minule ve scéně (jejich půdorys omezoval hromady). */
  private looseShown = false;

  constructor(
    private readonly options: {
      landscape: Landscape;
      layer: ObstacleLayer;
      groundHeight: (worldX: number, worldZ: number) => number;
    },
  ) {}

  update(village: SceneVillage, changes: ObstacleChanges): PlacedLogPiles {
    const { landscape, layer, groundHeight } = this.options;
    const count = village.woodLogs ?? 0;
    // padající stromy místo uvolňují, nikdy neubírají – hromady bez místa se zkusí znovu jen
    // jednou za RETRY_REMOVED pokácených stromů
    const retry = Math.floor(changes.removed.length / RETRY_REMOVED);
    const keys = freeKeys(village);
    const ground = compare(this.keys?.ground, keys.ground);
    const roads = compare(this.keys?.roads, keys.roads);
    const stones = compare(this.keys?.stones, keys.stones);
    this.keys = keys;

    // klády bez hromady – u obydlí nejblíž lesu (místo hledá jen podle polí, hřbitovů a obydlí)
    const prior = this.loose;
    if (!prior || ground.changed || (!prior.site && prior.retry !== retry)) {
      this.loose = { site: logPileSite(landscape, village, layer, changes), retry };
    }
    const loose = this.loose!.site && count > 0 ? this.loose!.site : null;
    // půdorysy už umístěných hromad – další hromada na ně nesmí
    const occupied: Point[][] = loose ? [pileCorners(loose)] : [];
    occupied.push(...stoneFootprints(village));
    // co se změnilo před hromadou v pořadí: přibyl půdorys (ověřit místo), ubyl (hledat znovu)
    let added =
      ground.changed ||
      roads.changed ||
      stones.changed ||
      (loose !== null && (!this.looseShown || !sameSite(prior?.site ?? null, loose)));
    let freed =
      ground.freed ||
      roads.freed ||
      stones.freed ||
      (this.looseShown && (loose === null || !sameSite(prior?.site ?? null, loose)));
    this.looseShown = loose !== null;

    const dwellingIds = new Set(village.dwellings.map((d) => d.id));
    const atHome = (s: { dwellingId?: number }): boolean =>
      s.dwellingId !== undefined && dwellingIds.has(s.dwellingId);
    const live = (village.logStacks ?? []).filter((s) => s.logs > 0);
    const liveIds = new Set(live.map((s) => s.id));
    for (const [id, known] of this.stacks) {
      if (liveIds.has(id)) continue;
      // zmizelá hromada uvolnila místo
      if (known.site) freed = true;
      this.stacks.delete(id);
    }
    // bývalá hromada u vsi (u svého obydlí) první, jako dřív hromada u vsi
    const ordered = [...live].sort((a, b) => +atHome(b) - +atHome(a));
    const placed: PlacedLogPiles['stacks'] = [];
    for (const stack of ordered) {
      const home = atHome(stack);
      const anchor = `${stack.x}|${stack.z}|${stack.road ? `${stack.road.x},${stack.road.z}` : ''}|${home ? stack.dwellingId : ''}`;
      const known = this.stacks.get(stack.id);
      const search =
        !known || known.anchor !== anchor || (known.site ? added : freed || known.retry !== retry);
      let site = known?.site ?? null;
      if (search) {
        // bývalá hromada u vsi bez volného místa u obydlí leží jako hromada u lesa
        site =
          (home
            ? logPileSite(landscape, village, layer, changes, stack.dwellingId ?? null)
            : null) ??
          logStackSite(
            landscape,
            village,
            layer,
            changes,
            stack,
            known?.site ?? null,
            occupied,
            groundHeight,
          );
        this.stacks.set(stack.id, { anchor, site, retry });
        const before = known?.site ?? null;
        if (!sameSite(before, site)) {
          // posunutá nebo nová hromada omezuje další, posunutá nebo zmizelá místo uvolnila
          if (site) added = true;
          if (before) freed = true;
        }
      }
      if (site) {
        occupied.push(pileCorners(site));
        placed.push({ id: stack.id, site, logs: stack.logs });
      }
    }
    return { loose: loose ? { site: loose, count } : null, stacks: placed };
  }
}
