import { structureCondition } from './abandonment';
import type { BuildResult } from './build-intent';
import { cloneState } from '../core/clone';
import { BUILD_COSTS } from './costs';
import { demolitionOf } from './disused';
import { vacateDwelling } from '../people/displaced';
import { bridgePosition } from '../bridges/bridge';
import { PEN } from '../livestock/oxen';
import { occupants } from '../people/people';
import { returnConstructionWood } from '../people/relocation';
import { orchardAreaM2, orchardSquareCenter } from './orchard';
import { vineyardAreaM2 } from './vineyard';
import {
  DEMOLITION,
  WOODEN_BRIDGE,
  bridgeLengthM,
  DWELLING_TREES,
  GRAIN_PITS,
  HUMNO,
  PIER,
  ORCHARD,
  VINEYARD,
  SACRED_BUILDINGS,
  workshopCost,
  workshopTrees,
} from '../rules';
import { FORTIFICATIONS } from '../rules/rules-fortifications';
import {
  MANOR_STAYS,
  STRUCTURE_MISSING,
  beginDisuse,
  disuseBlock,
  isManorTarget,
  targetOf,
  type Target,
  type UsableRef,
} from './structure-use';
import { addLogs } from '../forest/wood';
import { abandonCamp } from '../crafts/burner-camp';
import { clearWildTrees } from './wild-orchard';
import { readySquares } from './cemetery';
import { recordDesecration } from '../people/desecration';
import { fallSacred } from './abandonment';
import type { ChronicleEvent, Construction, UsableStructure, VillageState } from '../types';

// Bourání stavby (docs/design/demolition.md – Bourání; Martin 8. 11. 2026: „Hráč/správce může nechat
// stavbu opustit nebo zbourat.“). Bourání je stavba `demolition` ze společné práce vsi jako oprava:
// stavba hned přestane sloužit (opustí se), vesničané ji rozeberou a po dokončení zmizí bez
// zříceniny; část klád skončí na hromadě u cesty nejblíž stavbě. Stav, ve kterém stavba je, když se
// dobourá, určuje klády – opuštěná stavba mezitím chátrá.

export { demolitionOf } from './disused';

export const ALREADY_DEMOLISHING = 'Stavba se už bourá.';
export { DEMOLISHING } from './structure-use';

/**
 * Stavby, které jde Rozebrat – vrátí se z nich materiál (demolition.md – Rozebrat a Zapálit; Martin
 * 12. 12. 2026: „Rozebrat u obilné jámy nemá smysl“ – na návrh „Rozebrat jen tam, kde se něco
 * vrátí“: „Ano“). Opevnění má vlastní Rozebrat (`startSectionDemolition`). Ostatní jen Zapálit
 * (`burn.ts`); rozdělané bourání ze starších vsí doběhne.
 */
export const DISMANTLED: ReadonlySet<UsableStructure> = new Set<UsableStructure>([
  'dwelling',
  'pen',
  'idol',
  'shrine',
]);

export const NOTHING_TO_DISMANTLE = 'Rozebrat nejde – nic by se nevrátilo.';

/** Cena stavby z nabídky (člověkodny) a počet stromů, ze kterých je. */
function buildPrice(target: Exclude<Target, { structure: 'bridge' }>): {
  laborManDays: number;
  trees: number;
} {
  if (target.structure === 'dwelling') {
    const d = target.item;
    if (d.workshop) {
      return {
        laborManDays: workshopCost(d.workshop.craft, d.type),
        trees: workshopTrees(d.workshop.craft, d.type),
      };
    }
    return {
      laborManDays: BUILD_COSTS[d.type as 'zemnice'].laborManDays,
      trees: DWELLING_TREES[d.type],
    };
  }
  if (target.structure === 'pen') return { laborManDays: PEN.laborManDays, trees: PEN.trees };
  // humno, jáma a sad nedávají klády (Martin 8. 11. 2026: vykácený sad žádné klády – „C“)
  if (target.structure === 'threshing-floor') return { laborManDays: HUMNO.laborManDays, trees: 0 };
  if (target.structure === 'pier') return { laborManDays: PIER.laborManDays, trees: 0 };
  if (target.structure === 'grain-pit') return { laborManDays: GRAIN_PITS.digManDays, trees: 0 };
  if (target.structure === 'orchard') {
    return {
      laborManDays: (ORCHARD.plantingPerHa * orchardAreaM2(target.item)) / 10_000,
      trees: 0,
    };
  }
  if (target.structure === 'vineyard') {
    return {
      laborManDays: (VINEYARD.plantingPerHa * vineyardAreaM2(target.item)) / 10_000,
      trees: 0,
    };
  }
  // hřbitov: cena založení hotových čtverců, pletený plot klády nedá (návrh Clauda)
  if (target.structure === 'cemetery') {
    return {
      laborManDays: readySquares(target.item.squares).length * BUILD_COSTS.cemetery.laborManDays,
      trees: 0,
    };
  }
  const spec = SACRED_BUILDINGS[target.structure];
  return { laborManDays: spec.laborManDays, trees: spec.oaks };
}

/** Stav stavby 0–1 v den `day` (obydlí `condition`, ostatní chátrání). */
function conditionOf(target: Exclude<Target, { structure: 'bridge' }>, day: number): number {
  if (target.structure === 'dwelling') return Math.max(0, Math.min(1, target.item.condition));
  if (
    target.structure === 'threshing-floor' ||
    target.structure === 'pier' ||
    target.structure === 'grain-pit' ||
    target.structure === 'orchard' ||
    target.structure === 'vineyard' ||
    target.structure === 'cemetery'
  ) {
    return 1;
  }
  return structureCondition(target.item.wear, target.structure, day);
}

/** Kde stavba stojí (pro hromadu klád a místo práce). */
function placeOf(target: Target): { x: number; z: number } {
  if (target.structure === 'bridge') return bridgePosition(target.item.ends);
  if (target.structure === 'pen' || target.structure === 'grain-pit') {
    return { x: target.item.x, z: target.item.z };
  }
  if (target.structure === 'orchard' || target.structure === 'vineyard') {
    const first = target.item.squares[0];
    return first ? orchardSquareCenter(target.item, first) : { x: 0, z: 0 };
  }
  if (target.structure === 'cemetery') {
    const first = target.item.squares[0];
    return first ? { x: first.x, z: first.z } : { x: 0, z: 0 };
  }
  return { x: target.item.position.x, z: target.item.position.z };
}

/**
 * Cena bourání: člověkodny (`laborShare` ceny stavby z nabídky) a klády, které by dalo v den `day`
 * (`floor(logShare × stromy × stav)`); stavba, která není, null. `destroy` – Zapálit stavby, která
 * nehoří (`burn.ts`): nejrychlejší způsob útoku, klády žádné – most přeseknout
 * (`WOODEN_BRIDGE.cutManHours`), modlu a svatyni podetnout (`FORTIFICATIONS.assault.manHours.cutFence`),
 * ostatní práce jako Rozebrat (plán 2026-12-12-dismantle-burn – Rozhodnutí plánu 5).
 */
export function demolitionCost(
  state: VillageState,
  ref: UsableRef,
  day: number,
  destroy = false,
): { laborManDays: number; logs: number } | null {
  const target = targetOf(state, ref);
  if (!target) return null;
  if (destroy) {
    if (target.structure === 'bridge') {
      return { laborManDays: WOODEN_BRIDGE.cutManHours / DEMOLITION.hoursPerManDay, logs: 0 };
    }
    if (target.structure === 'idol' || target.structure === 'shrine') {
      const hours = FORTIFICATIONS.assault.manHours.cutFence;
      return { laborManDays: hours / DEMOLITION.hoursPerManDay, logs: 0 };
    }
    return { laborManDays: DEMOLITION.laborShare * buildPrice(target).laborManDays, logs: 0 };
  }
  // most se strhne za `teardownManDaysPerM` na metr a klády se nevrací (bridges.md – Kdo smí most
  // zničit; Rozhodnutí plánu 16)
  if (target.structure === 'bridge') {
    return {
      laborManDays: WOODEN_BRIDGE.teardownManDaysPerM * bridgeLengthM(target.item.ends),
      logs: 0,
    };
  }
  const price = buildPrice(target);
  return {
    laborManDays: DEMOLITION.laborShare * price.laborManDays,
    logs: Math.floor(DEMOLITION.logShare * price.trees * conditionOf(target, day)),
  };
}

/** Důvod, proč stavbu nejde rozebrat (česky pro hráče); null = jde. */
export function demolitionBlock(
  state: VillageState,
  ref: UsableRef,
  day: number = state.lastDay,
): string | null {
  const target = targetOf(state, ref);
  if (!target) return STRUCTURE_MISSING;
  if (demolitionOf(state, ref)) return ALREADY_DEMOLISHING;
  if (isManorTarget(state, target)) return MANOR_STAYS;
  if (!DISMANTLED.has(ref.structure) || target.structure === 'bridge') return NOTHING_TO_DISMANTLE;
  if (target.structure === 'cemetery' || target.item.disusedDay !== undefined) return null;
  // stavba se napřed opustí (obyvatelé se rozejdou, ohrada nesmí být ve stavbě)
  return disuseBlock(state, ref, day);
}

/**
 * Založí bourání (mutuje klon, bez kontrol – použije i správce): stavba se opustí, pokud ještě není,
 * a ze společné práce vznikne stavba `demolition`. `destroy` – Zapálit stavby, která nehoří
 * (`burn.ts`; správce nikdy): jiná cena a konec, klády žádné.
 */
export function startDemolition(
  next: VillageState,
  day: number,
  ref: UsableRef,
  destroy = false,
): void {
  const target = targetOf(next, ref);
  if (!target || demolitionOf(next, ref)) return;
  if (target.structure !== 'bridge' && target.item.disusedDay === undefined) {
    beginDisuse(next, day, ref);
  }
  const cost = demolitionCost(next, ref, day, destroy);
  if (!cost) return;
  const at = placeOf(target);
  next.constructions.push({
    id: next.nextId++,
    kind: 'demolition',
    startedDay: day,
    cost: cost.laborManDays,
    done: 0,
    dwellingType: null,
    position: { x: at.x, z: at.z, rotation: 0 },
    dwellingId: null,
    fieldId: null,
    demolition: { structure: ref.structure, id: ref.id, ...(destroy ? { destroy: true } : {}) },
  });
}

/** Hráč stavbu rozebere: opustí ji a založí bourání; vstupní stav nemění. */
export function demolishStructure(state: VillageState, day: number, ref: UsableRef): BuildResult {
  const reason = demolitionBlock(state, ref, day);
  if (reason) return { ok: false, reason };
  const next = cloneState(state);
  startDemolition(next, day, ref);
  return { ok: true, state: next };
}

/** Kolik práce bourání dnes chybí; stavba, která už není, nic. */
export function demolitionNeed(state: VillageState, c: Construction): number {
  if (!c.demolition || !targetOf(state, c.demolition)) return 0;
  return Math.max(0, c.cost - c.done);
}

/** Je bourání hotové (všechna práce, nebo stavba už není)? */
export function isDemolitionFinished(state: VillageState, c: Construction): boolean {
  return c.done >= c.cost || !c.demolition || !targetOf(state, c.demolition);
}

/**
 * Dokončené bourání (mutuje stav): stavba zmizí bez zříceniny a klády jdou na hromadu u cesty.
 * Stavba, která mezitím zanikla (prázdné obydlí zchátralo, opuštěná ohrada spadla), nic – bez klád
 * a bez kroniky. Obydlí, ve kterém by ještě někdo bydlel, zůstane stát (nic se nestane). Zbouraný
 * hřbitov zmizí i s hroby a zapíše se jako zničené posvátné místo – kroniku „Zaorali starý hřbitov.“
 * zapíše `recordDesecration`, vrátí se null.
 */
export function finishDemolition(
  next: VillageState,
  day: number,
  c: Construction,
): ChronicleEvent | null {
  const ref = c.demolition;
  const target = ref ? targetOf(next, ref) : null;
  if (!ref || !target) return null;
  if (target.structure === 'dwelling') {
    if (occupants(next, target.item.id).length > 0) vacateDwelling(next, day, target.item.id);
    if (occupants(next, target.item.id).length > 0) return null;
  }
  const destroy = ref.destroy === true;
  const logs = demolitionCost(next, ref, day, destroy)?.logs ?? 0;
  const at = placeOf(target);
  const done: ChronicleEvent = {
    day,
    kind: 'structure-demolished',
    structure: ref.structure,
    id: ref.id,
    logs,
    ...(destroy ? { how: 'destroyed' as const } : {}),
  };
  if (target.structure === 'bridge') {
    // stržený most zůstane v seznamu se `goneDay` a `torn` (kronika, účet mostů); klády se nevracejí;
    // Zapálit most přesekne (`cut` – jako útok, bridges.md – Zničení ve válce)
    target.item.goneDay = day;
    target.item.gone = destroy ? 'cut' : 'torn';
    return done;
  }
  if (destroy && (target.structure === 'idol' || target.structure === 'shrine')) {
    // podťatá modla padne jako po útoku – zbytek (`sacredRuins`), bez klád (structure-fire.ts)
    fallSacred(next, day, [target.item]);
    return done;
  }
  if (target.structure === 'dwelling') {
    // zemnice uhlíře u milíře se nebourá – zůstane opuštěná (workshops.md – Uhlíř – zemnice
    // u milíře)
    abandonCamp(next, target.item, day);
    next.dwellings = next.dwellings.filter((d) => d.id !== ref.id);
  } else if (target.structure === 'pen') {
    // rozestavěná rozšíření a rádlo ohrady zmizí s ní (dřevo zpět na hromadu)
    for (const x of next.constructions.filter(
      (k) => (k.kind === 'pen' || k.kind === 'ard') && k.penId === ref.id,
    )) {
      returnConstructionWood(next, x);
    }
    next.constructions = next.constructions.filter(
      (k) => !((k.kind === 'pen' || k.kind === 'ard') && k.penId === ref.id),
    );
    next.pens = (next.pens ?? []).filter((p) => p.id !== ref.id);
  } else if (target.structure === 'threshing-floor') {
    next.threshingFloors = (next.threshingFloors ?? []).filter((f) => f.id !== ref.id);
    if (next.threshingFloors.length === 0) delete next.threshingFloors;
  } else if (target.structure === 'pier') {
    next.piers = (next.piers ?? []).filter((p) => p.id !== ref.id);
    if (next.piers.length === 0) delete next.piers;
  } else if (target.structure === 'grain-pit') {
    next.grainPits = (next.grainPits ?? []).filter((p) => p.id !== ref.id);
  } else if (target.structure === 'cemetery') {
    // zaoraný hřbitov zmizí i s hroby; pohané to vesnici nezapomenou (christianity.md – Štěstí)
    next.cemeteries = (next.cemeteries ?? []).filter((c) => c.id !== ref.id);
    recordDesecration(next, 'cemetery', day);
    return null;
  } else if (target.structure === 'orchard') {
    // vykácený sad nedá klády ani z náletu (demolition.md – Rozhodnutí)
    clearWildTrees(next, target.item);
    next.orchards = (next.orchards ?? []).filter((o) => o.id !== ref.id);
    if (next.orchards.length === 0) delete next.orchards;
  } else if (target.structure === 'vineyard') {
    // vykácená vinice nedá klády (jako sad)
    next.vineyards = (next.vineyards ?? []).filter((v) => v.id !== ref.id);
    if (next.vineyards.length === 0) delete next.vineyards;
  } else {
    next.sacredBuildings = (next.sacredBuildings ?? []).filter((b) => b.id !== ref.id);
  }
  addLogs(next, logs, at);
  return done;
}
