// Stavby a jejich dokončování – investice práce, zakládání dílů, dokončení staveb, přestavby obydlí.
import { ownsOnMap } from './map-owner';
import type { Landscape, ObstacleLayer } from '../../landscape';
import { constructionLaborFactor, constructionWoodShare } from '../crafts/carpentry';
import { villageCemeteries } from '../buildings/cemetery';
import { claimStoredRaw } from '../crafts/craft-raw';
import { newWorkshop } from '../crafts/crafts';
import {
  decayEmptyDwelling,
  rebuildType,
  wantsRebuild,
  yearlyCommonLabor,
} from '../buildings/dwellings';
import { settleNewDwelling } from '../people/households';
import {
  clearingFellCost,
  clearingNeedToday,
  clearingStage,
  clearingWorkOrder,
  fellDueTrees,
  partCenter,
} from '../forest/forest-clearing';
import { finishArd, finishPen, penChronicleNote } from '../livestock/oxen';
import { recordClearedObstacles } from './obstacles';
import { mergeRoadChains } from '../paths/roads';
import { finishStoneManor, isStoneManorFinished } from '../buildings/stone-manor';
import { builtSiteKey, finishSiteRoad } from '../paths/site-roads';
import { currentLord } from '../people/dynasty';
import { moveLordIntoManor } from '../people/succession';
import { chronicleRoadEnds } from '../paths/road-chronicle';
import { roadEndsNetwork } from '../paths/road-ends';
import { villageNetWalk } from '../paths/village';
import { finishRoadApples, workRoadApples, roadApplesNeed } from '../roads/road-apples';
import { finishRoadUpgrade } from '../roads/road-upgrades';
import {
  demolitionNeed,
  finishDemolition,
  isDemolitionFinished,
  startDemolition,
} from '../buildings/demolition';
import { finishRepair, isRepairFinished, repairNeed, workRepair } from '../buildings/repair';
import { copyPlot, relocationPlot } from '../buildings/plots';
import { isManorType, manorTypeOn } from '../buildings/log-house';
import { finishThreshingFloor } from '../fields/threshing-floors';
import { finishPier } from '../boats/pier';
import { finishBridge } from '../bridges/bridge';
import { finishFortification, workFortification } from '../fortification/state/fortifications';
import { type ConstructionWork } from './labor-report';
import { isOrchardPlanted, orchardPlantingNeed, plantOrchard } from '../buildings/orchard';
import { isVineyardPlanted, plantVineyard, vineyardPlantingNeed } from '../buildings/vineyard';
import { moveRelocatedHousehold, relocatingHouseholds } from '../people/relocation';
import { villageManorId } from '../people/manor';
import { finishTrail } from '../trade/trail';
import { finishWagonRoad } from '../roads/wagon-road';
import { recordRuins } from '../buildings/ruins';
import { abandonCamp } from '../crafts/burner-camp';
import { dwellingBuildLabor, workshopBuildLabor, workshopTrees } from '../rules';
import type {
  ChronicleEvent,
  Construction,
  ConstructionKind,
  Dwelling,
  FieldPart,
  VillageState,
} from '../types';
import {
  addLogs,
  fellAsWorked,
  logsFromClearedTrees,
  planDwellingWood,
  takeWood,
  woodFellingCost,
  woodSupply,
} from '../forest/wood';
import {
  constructionStoneWork,
  finishQuarry,
  finishQuarrying,
  investStoneWork,
  stoneWorkNeed,
  type StoneCart,
  type StoneDay,
} from '../fortification/state/quarry';
import {
  churchNeedToday,
  churchWorkDay,
  finishChurch,
  finishChurchRoof,
  isChurchFinished,
  masonryWalled,
} from '../buildings/church-build';
import { fieldGridOf } from '../placement/squares';
import { stewardReplace } from '../steward/steward-rebuild';
import { isStewardBuilt, markStewardBuilt } from '../steward/steward-state';
import { clearWoodAt } from '../forest/woods';
import { forestBonusUntil, repairedDwellings } from './simulate-plan';

/**
 * Opuštěná obydlí se neopravují ani nepřestavují: rozestavěná přestavba prázdného obydlí se
 * opustí (nebere společnou práci, klády, které vzala z hromady, se na ni vrátí, vyhrazené stromy
 * se uvolní), obydlí chátrá rychleji než obydlené (`decayEmptyDwelling`) a na nule zanikne.
 */
export function decayEmptyDwellings(state: VillageState, day: number, occupied: Set<number>): void {
  state.constructions = state.constructions.filter((c) => {
    const abandoned =
      ownsOnMap(state, c) &&
      (c.kind === 'rebuild' || c.kind === 'manor-fence') &&
      c.dwellingId !== null &&
      !occupied.has(c.dwellingId);
    if (abandoned && c.wood) addLogs(state, c.wood.fromPile, c.position);
    return !abandoned;
  });
  const gone = new Set<number>();
  for (const d of state.dwellings) {
    // prázdné obydlí druhé vsi na sdílené mapě chátrá jí, ne této vsi
    if (occupied.has(d.id) || !ownsOnMap(state, d)) continue;
    decayEmptyDwelling(d, day);
    if (d.condition <= 0) gone.add(d.id);
  }
  if (gone.size === 0) return;
  // na místě zaniklého obydlí zůstane zbytek jámy (ruins.ts); zemnice uhlíře u milíře zůstane
  // opuštěná (workshops.md – Uhlíř – zemnice u milíře)
  const vanished = state.dwellings.filter((d) => gone.has(d.id));
  recordRuins(state, vanished, day);
  for (const d of vanished) abandonCamp(state, d, day);
  state.dwellings = state.dwellings.filter((d) => !gone.has(d.id));
}

/**
 * Kolik práce stavbě dnes chybí; pole = dnešní práce jeho nehotových dílů (díl v lese jen
 * zbytek fáze – kácení, nebo pálení; schnoucí díl nic – forest.md, Klučení lesa pro pole), sad =
 * zbývající výsadba (jen v oknech výsadby – mimo ně stavba čeká).
 */
export function constructionNeed(
  state: VillageState,
  c: Construction,
  day: number,
  founding: FoundingIndex,
  cart?: StoneCart,
): number {
  if (c.kind === 'orchard') return orchardPlantingNeed(state, c, day);
  if (c.kind === 'vineyard') return vineyardPlantingNeed(state, c, day);
  // jabloně u cesty se sázejí jen v oknech jara a podzimu (roads.md)
  if (c.kind === 'road-apples') return roadApplesNeed(c, day);
  // oprava stavby, která mezitím přestala stát, práci nebere (abandonment.md – Oprava)
  if (c.kind === 'repair') return repairNeed(state, c);
  // bourání stavby, která mezitím zanikla, práci nebere (demolition.md – Bourání)
  if (c.kind === 'demolition') return demolitionNeed(state, c);
  // kostel – co dnes stihnou mistři, kteří jsou ve vsi (churches.md – Stavba); s vozem s kamenem
  // stojí lámání méně práce (fortifications.md – Kámen, Nošení kamene a vůz)
  if (c.kind === 'church') return churchNeedToday(state, c, day, cart);
  // kamenný most se staví jako kostel (bridges.md – Cena)
  if (c.stoneBridge) return churchNeedToday(state, c, day, cart);
  // kamenný dvorec se staví jako kostel (manor.md – Druhy dvorce)
  if (c.stoneManor) return churchNeedToday(state, c, day, cart);
  if (c.kind !== 'field') {
    const stone = cart ? constructionStoneWork(c) : null;
    return stone ? stoneWorkNeed(c, stone, cart) : Math.max(0, c.cost - c.done);
  }
  return foundingParts(founding, c).reduce((sum, p) => sum + clearingNeedToday(p, day), 0);
}

/**
 * Zakládané díly po polích (v pořadí dílů ve stavu) – jeden průchod díly na krok místo průchodu
 * na každou stavbu pole (s tisíci dílů to byla třetina času simulace). Bez stavby pole prázdné.
 */
export type FoundingIndex = ReadonlyMap<number, readonly FieldPart[]>;

export function foundingIndex(state: VillageState): FoundingIndex {
  const byField = new Map<number, FieldPart[]>();
  if (!state.constructions.some((c) => c.kind === 'field')) return byField;
  for (const p of state.parts) {
    if (p.state !== 'founding') continue;
    const list = byField.get(p.fieldId);
    if (list) list.push(p);
    else byField.set(p.fieldId, [p]);
  }
  return byField;
}

/** Zakládané díly stavby pole – stav znovu, protože založení mění díl na připravený. */
export function foundingParts(founding: FoundingIndex, c: Construction): FieldPart[] {
  if (c.fieldId === null) return [];
  return (founding.get(c.fieldId) ?? []).filter((p) => p.state === 'founding');
}

/**
 * Společná práce rovným dílem do rozestavěných staveb: stavba, které stačí méně, si vezme jen
 * to, co potřebuje, a zbytek se znovu rozdělí mezi ostatní; co zbude po všech, propadne.
 * Vrátí, kolik práce šlo do které stavby (rozdělení práce dne pro scénu – labor-report.ts).
 * `carpentry` = pokrytí dřevěné práce tesařem (wagons.md – Tesař): práce stavby se násobí
 * `constructionLaborFactor` – stejná práce s tesařem postaví víc (bez tesaře 1). `only` = jen
 * stavby toho druhu (robota hostů napřed do opevnění – `work`). `stone` = vozy s kamenem dne po
 * stavbách (`planCartJobs`) – stavba s vozem stojí méně práce a postoupí víc.
 */
export function build(
  state: VillageState,
  day: number,
  common: number,
  carpentry = 0,
  only?: ConstructionKind,
  stone?: StoneCarts,
): ConstructionWork[] {
  const founding = foundingIndex(state);
  // díl louky, který ves se spřežením zakládá bez překážek, práci nepotřebuje – založí se hned
  // (drn rozorá první orba – oxen.md, Jen rádlo); díl v lese s fázemi se zakládá až dohořením
  for (const c of state.constructions) {
    if (c.kind !== 'field' || (only !== undefined && only !== 'field')) continue;
    for (const part of foundingParts(founding, c)) {
      if (!part.clearing && part.foundingCost - part.foundingDone <= 0) {
        foundPart(state, day, part);
      } else if (
        part.clearing &&
        part.clearing.felledDay === undefined &&
        clearingStage(part, day) !== 'fell'
      ) {
        // pojistka: díl s nulovou prací kácení by bez zápisu pádu schnul navždy
        fellDueTrees(state, part, day);
      }
    }
  }
  let active = state.constructions
    .filter((c) => ownsOnMap(state, c) && (only === undefined || c.kind === only))
    .map((c) => {
      const factor = constructionLaborFactor(c, carpentry);
      const cart = stone?.get(c.id);
      return { c, factor, cart, need: constructionNeed(state, c, day, founding, cart) * factor };
    })
    .filter((x) => x.need > 0);
  const invested: ConstructionWork[] = [];
  const put = (
    x: { c: Construction; factor: number; cart: StoneCart | undefined },
    amount: number,
    completes: boolean,
  ): void => {
    const work: ConstructionWork = {
      construction: x.c,
      manDays: amount,
      doneBefore: x.c.done,
      felledBefore: x.c.wood?.felled ?? 0,
      ...(x.c.church ? { churchDoneBefore: { ...x.c.church.done } } : {}),
    };
    invested.push(work);
    const quarry = invest(state, day, x.c, amount / x.factor, completes, founding, x.cart);
    // lámání dne v práci lidí – práce stavby se násobí tesařem, lámání ne (dřevo se neláme)
    if (quarry) work.quarry = quarry;
  };
  let left = common;
  while (active.length > 0 && left > 0) {
    const share = left / active.length;
    const saturated = active.filter((x) => x.need <= share);
    if (saturated.length === 0) {
      for (const x of active) put(x, share, false);
      return invested;
    }
    for (const x of saturated) {
      put(x, x.need, true);
      left = Math.max(0, left - x.need);
    }
    active = active.filter((x) => x.need > share);
  }
  return invested;
}

/**
 * Práce, kterou dnes potřebuje rozestavěná výsadba jabloní u cest a sadu (`constructionNeed` –
 * mimo okna výsadby 0). Dostane ji v práci dne po orbě, kopání a setí, před vracením přílohu
 * (`DayAllocationInput.planting`; Martin 22. 11. 2026).
 */
export function fruitPlantingNeed(state: VillageState, day: number): number {
  let need = 0;
  for (const c of state.constructions) {
    if (!ownsOnMap(state, c)) continue;
    if (c.kind === 'road-apples') need += roadApplesNeed(c, day);
    else if (c.kind === 'orchard') need += orchardPlantingNeed(state, c, day);
    else if (c.kind === 'vineyard') need += vineyardPlantingNeed(state, c, day);
  }
  return need;
}

/**
 * Výsadba z práce výsadby dne (`DayAllocation.planting`) před společnou prací: napřed jabloně
 * u cest, pak sad (`build` po druzích – rozestavěná bývá nejvýš jedna výsadba). Vrátí práci po
 * stavbách jako `build`; co výsadba nespotřebuje, zbude.
 */
export function plantFruit(state: VillageState, day: number, labor: number): ConstructionWork[] {
  if (labor <= 0) return [];
  const roads = build(state, day, labor, 0, 'road-apples');
  const used = roads.reduce((sum, w) => sum + w.manDays, 0);
  const orchards = build(state, day, labor - used, 0, 'orchard');
  const spent = used + orchards.reduce((sum, w) => sum + w.manDays, 0);
  return [...roads, ...orchards, ...build(state, day, labor - spent, 0, 'vineyard')];
}

/**
 * Dřevěná práce staveb dne (čd bez tesaře – wagons.md, Tesař): kolik z `common` práce rozdělené
 * rovným dílem jako ve `build` připadne na dřevěné části staveb. Stav nemění.
 */
export function woodworkToday(
  state: VillageState,
  day: number,
  common: number,
  stone?: StoneCarts,
): number {
  const founding = foundingIndex(state);
  let active = state.constructions
    .filter((c) => ownsOnMap(state, c))
    .map((c) => ({
      share: constructionWoodShare(c),
      need: constructionNeed(state, c, day, founding, stone?.get(c.id)),
    }))
    .filter((x) => x.need > 0);
  let wood = 0;
  let left = common;
  while (active.length > 0 && left > 0) {
    const share = left / active.length;
    const saturated = active.filter((x) => x.need <= share);
    if (saturated.length === 0) {
      for (const x of active) wood += x.share * share;
      return wood;
    }
    for (const x of saturated) {
      wood += x.share * x.need;
      left = Math.max(0, left - x.need);
    }
    active = active.filter((x) => x.need > share);
  }
  return wood;
}

/**
 * Vloží práci do stavby; `completes` = dostala vše, co jí chybělo; `cart` = vůz s kamenem dne
 * (fortifications.md – Kámen, Nošení kamene a vůz). Vrátí lámání dne (kostel, hradba, zásoba –
 * rozdělení práce dne); stavba bez lámání null.
 */
export function invest(
  state: VillageState,
  day: number,
  c: Construction,
  amount: number,
  completes: boolean,
  founding: FoundingIndex,
  cart?: StoneCart,
): StoneDay | null {
  if (c.kind === 'orchard') {
    plantOrchard(state, day, c, amount, completes);
    return null;
  }
  if (c.kind === 'vineyard') {
    plantVineyard(state, day, c, amount, completes);
    return null;
  }
  if (c.kind === 'road-apples') {
    workRoadApples(state, day, c, amount, completes);
    return null;
  }
  if (c.kind === 'repair') {
    // stav opravované stavby roste s prací (abandonment.md – Oprava)
    workRepair(state, c, amount, completes);
    return null;
  }
  if (c.kind === 'church' || c.stoneBridge || c.stoneManor) {
    // příprava staveniště (kácení napřed – forest.md), pak práce mistrů po druzích; kamenný most
    // jako kostel (bridges.md – Cena)
    const work = churchWorkDay(state, c, amount, day, cart);
    fellAsWorked(state, c, day);
    return work.stone ?? null;
  }
  if (c.kind !== 'field') {
    // lámání do zásoby a kámen hradby – s vozem s kamenem postoupí víc (fortifications.md – Kámen)
    const stone = constructionStoneWork(c);
    const quarry = stone ? investStoneWork(c, stone, amount, completes, cart) : null;
    if (!stone) c.done = completes ? c.cost : Math.min(c.cost, c.done + amount);
    // dřevo se kácí jako první část práce stavby (forest.md)
    fellAsWorked(state, c, day);
    // opevnění: úseky, na které došla práce, stojí hned (fortifications.md – Cena a stavba)
    if (c.kind === 'fortification') workFortification(state, c, day);
    return quarry;
  }
  // pole zakládá díly od nejbližšího k obydlí, v lese napřed pálí suché díly a pak kácí
  // (forest.md – Rozdělení práce); přebytek dne teče do dalšího dílu. `completes` znamená, že
  // pole dostalo celou dnešní potřebu – kácený díl dostane jen zbytek kácení (stromy padnou,
  // pak schne), založí se jen díl, který dnes dohoří (nebo díl bez fází)
  let left = amount;
  let used = 0;
  const parts = foundingParts(founding, c);
  for (const part of clearingWorkOrder(parts, day)) {
    const felling = clearingStage(part, day) === 'fell';
    const need = clearingNeedToday(part, day);
    if (completes || left >= need) {
      left -= need;
      used += need;
      if (felling) {
        part.foundingDone = clearingFellCost(part);
        fellDueTrees(state, part, day);
      } else {
        foundPart(state, day, part);
      }
    } else {
      part.foundingDone += left;
      used += left;
      if (felling) fellDueTrees(state, part, day);
      break;
    }
  }
  // průběh stavby jen z jejích dílů – pole mohlo mít díly založené dřív (rozšíření, sloučení)
  c.done = Math.min(c.cost, c.done + used);
  return null;
}

/** Vozy s kamenem dne po stavbách (id stavby – `planCartJobs`). */
export type StoneCarts = ReadonlyMap<number, StoneCart>;

/** Díl pole je založený (mutuje stav). */
export function foundPart(state: VillageState, day: number, part: FieldPart): void {
  part.foundingDone = part.foundingCost;
  part.state = 'ready';
  if (part.surface === 'forest') part.bonusUntilDay = forestBonusUntil(day);
  // díl v lese s fázemi dnes dohořel (forest.md – Klučení lesa pro pole – postup, bod 3): stromy,
  // které ještě stály, padnou s kládou na hromadu u lesa; pařezy a padlé stromy shořely – jejich
  // záznamy kácení zmizí (odstranění má přednost, seznam neroste); bonus popela běží od dneška
  if (part.clearing) {
    fellDueTrees(state, part, day);
    const burnt = new Set([...(part.obstacles ?? []), ...part.clearing.fell.map((t) => t.id)]);
    if (state.felledTrees) state.felledTrees = state.felledTrees.filter((f) => !burnt.has(f.id));
    // trasy vidí paseku jako les až do dohoření celého pole (forest.md – Klučení – trasy)
    const site = state.constructions.find((c) => c.kind === 'field' && c.fieldId === part.fieldId);
    if (site) site.burntObstacles = [...(site.burntObstacles ?? []), ...burnt];
    part.burnedDay = day;
    delete part.clearing;
  }
  // založený díl: stromy, kameny a keře z něj zmizí natrvalo (fields.md – Zakládání),
  // dospělé stromy dají klády na hromadu (forest.md – Mýcení)
  if (part.obstacles) {
    recordClearedObstacles(state, part.obstacles, day);
    delete part.obstacles;
  }
  if (part.trees) {
    addLogs(state, logsFromClearedTrees(part.trees), partCenter(state, part), part.fieldId);
    delete part.trees;
  }
  // pole vymýtilo les vsi na čtverci (fields.md – Les vsi) – stromy zmizely s překážkami
  if (part.cell) clearWoodAt(state, part.cell, fieldGridOf(state, part.fieldId));
}

// --- stavby a domácnosti ------------------------------------------------------------------

/**
 * Dostavěná stavba správce předá značku „postavil správce“ tomu, co z ní vzniklo (pole, ohrada,
 * hřbitov, sad, cesty; obydlí viz `finishConstructions`), jen když stavba entitu sama založila
 * (`Construction.extends` ji nepřenáší; přestavba a oprava nic) – steward.md – Stav správce.
 */
function inheritStewardMark(state: VillageState, c: Construction): void {
  if (!isStewardBuilt(state, c.id)) return;
  // přestavba a oprava se týkají hráčova domu, rozšíření pole, ohrady a hřbitova hráčova celku
  if (c.kind === 'rebuild' || c.kind === 'repair') return;
  const entities = c.extends ? [] : [c.fieldId, c.cemeteryId, c.orchardId, c.vineyardId, c.penId];
  const ids = [...entities, ...(c.roadIds ?? [])];
  for (const id of ids) if (id !== null && id !== undefined) markStewardBuilt(state, id);
}

export function isFinished(state: VillageState, c: Construction, founding: FoundingIndex): boolean {
  if (c.kind === 'field') return foundingParts(founding, c).length === 0;
  if (c.kind === 'orchard') return isOrchardPlanted(state, c);
  if (c.kind === 'vineyard') return isVineyardPlanted(state, c);
  if (c.kind === 'repair') return isRepairFinished(state, c);
  if (c.kind === 'demolition') return isDemolitionFinished(state, c);
  if (c.kind === 'church') return isChurchFinished(state, c);
  // kamenný most je dostavěný se zdmi (bez střechy a výzdoby)
  if (c.stoneBridge) return masonryWalled(c);
  // kamenný dvorec je dostavěný po střeše (bez výzdoby)
  if (c.stoneManor) return isStoneManorFinished(c);
  return c.done >= c.cost;
}

/**
 * Krok 4: dokončené stavby – nové obydlí, přestavěné obydlí, založené pole, vysazený (obnovený)
 * sad, pohřebiště a opravená stavba (abandonment.md – Oprava). První zemnice dostane id
 * domácnosti zakladatelů (`dwellingId` stavby) – ti už v ní bydlí, nikdo se nestěhuje. Do jiného
 * nového obydlí se stěhuje mladý pár; když žádný není, osídlí ho ještě týž den dospělé děti
 * z přeplněné domácnosti (krok 6).
 */
export function finishConstructions(
  state: VillageState,
  day: number,
  /** Krajina pro konce cesty v kronice jabloní u cesty (`chronicleRoadEnds`); bez ní konce chybí. */
  landscape?: Landscape,
): void {
  const unfinished: Construction[] = [];
  const founding = foundingIndex(state);
  let roadUpgraded = false;
  /** Staré domy nahrazené správcem – po přestěhování se zbourají. */
  const replaced: number[] = [];
  for (const c of state.constructions) {
    // staveniště druhé vsi na sdílené mapě dokončuje její den
    if (!ownsOnMap(state, c)) {
      unfinished.push(c);
      continue;
    }
    // kostel je hotový po střeše, staveniště běží dál na výzdobě (churches.md – Stavba)
    if (c.kind === 'church' && finishChurchRoof(state, c, day)) {
      state.chronicle.push(finishedEvent(day, c, null));
      // kostel stojí od střechy – cesta staveniště je jeho (building-paths.md – Pravidla 1 a 3)
      finishSiteRoad(state.roads, c.id, `church:${c.id}`);
    }
    if (!isFinished(state, c, founding)) {
      unfinished.push(c);
      continue;
    }
    if (c.kind === 'church') {
      finishChurch(state, c, day);
      continue;
    }
    if (c.kind === 'stone-manor') {
      // dvorec je kamenný (nebo má novou střechu) – manor.md – Druhy dvorce
      finishStoneManor(state, day, c);
      state.chronicle.push(finishedEvent(day, c, c.dwellingId));
      continue;
    }
    inheritStewardMark(state, c);
    // cesta stavby vede k dostavěné stavbě – drží ji, dokud stojí (building-paths.md – Pravidla 1
    // a 3); nové obydlí až s id níž
    const builtKey = c.kind === 'dwelling' ? null : builtSiteKey(c, null);
    // přestavba na novém pozemku – dřívější cesta ke starému domu zarůstá
    const moved = c.kind === 'rebuild' && !!c.plot && !!c.position;
    if (builtKey !== null) finishSiteRoad(state.roads, c.id, builtKey, moved);
    if (c.kind === 'field' || c.kind === 'orchard' || c.kind === 'vineyard') {
      // obnova sadu má zápis v kronice při zahájení (orchard.md – Obnova sadu)
      if (!c.renewal) state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'cemetery') {
      finishCemetery(state, day, c);
      state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'demolition') {
      // zbouraná stavba zmizí a dá klády na hromadu (demolition.md – Bourání)
      const demolished = finishDemolition(state, day, c);
      if (demolished) state.chronicle.push(demolished);
      continue;
    }
    if (c.kind === 'repair') {
      // opravená stavba je celá – „Modla opravena“ ap. (abandonment.md – Oprava)
      const repaired = finishRepair(state, day, c);
      if (repaired) state.chronicle.push(repaired);
      continue;
    }
    if (c.kind === 'road' && c.earthwork !== undefined) {
      // dostavěná vozová cesta (roads.md – Vozová cesta) – úseky jsou cestou od dostavění
      finishWagonRoad(state, c, day);
      state.chronicle.push({
        day,
        kind: 'construction-finished',
        constructionKind: c.kind,
        dwellingId: null,
        fieldId: null,
        wagon: true,
      });
      roadUpgraded = true;
      continue;
    }
    if (c.kind === 'road' && c.trail !== undefined) {
      // dostavěná zemská stezka – obchod se sousedem (trade.md)
      state.chronicle.push(...finishTrail(state, c, day));
      continue;
    }
    if (c.kind === 'road') {
      // vylepšená pevná cesta – rychlejší chůze (roads.md); vzdálenosti chůze se přepočítají
      // kronika: konce cesty a kdo vylepšení nechal udělat – před `finishRoadUpgrade`
      // (Martin 15. 11. 2026 – „Vojvoda Lutobor nechal vylepšit cestu mezi dvorcem a potokem.“)
      const roadId = c.roadIds?.find((id) => state.roads?.roads.some((r) => r.id === id));
      const roadEnds =
        landscape && roadId !== undefined
          ? chronicleRoadEnds(state, roadEndsNetwork(state, landscape), roadId)
          : null;
      const lord = currentLord(state)?.name;
      finishRoadUpgrade(state, c);
      state.chronicle.push({
        ...finishedEvent(day, c, null),
        ...(roadEnds ? { roadEnds } : {}),
        ...(isStewardBuilt(state, c.id)
          ? { bySteward: true as const }
          : lord === undefined
            ? {}
            : { lord }),
      });
      roadUpgraded = true;
      continue;
    }
    if (c.kind === 'road-apples') {
      // jabloně podél cesty vysazené – péče a sklizeň se sady (roads.md)
      // kronika: konce cesty v den výsadby (Martin 14. 11. 2026 – „Podél cesty mezi dvorcem
      // a kovárnou byly vysazeny jabloně.“)
      const roadId = c.roadIds?.find((id) => state.roads?.roads.some((r) => r.id === id));
      const roadEnds =
        landscape && roadId !== undefined
          ? chronicleRoadEnds(state, roadEndsNetwork(state, landscape), roadId)
          : null;
      finishRoadApples(state, c, day);
      state.chronicle.push({ ...finishedEvent(day, c, null), ...(roadEnds ? { roadEnds } : {}) });
      continue;
    }
    if (c.kind === 'pen' || c.kind === 'ard') {
      // dostavěná ohrada přijme dobytek, hotové rádlo orá s párem vycvičených volů (oxen.md)
      // kronika: druh ohrady a rozšíření – před `finishPen`, který značky čtverců smaže
      const pen = c.kind === 'pen' ? penChronicleNote(state, c) : {};
      if (c.kind === 'pen' && c.penId !== null && c.penId !== undefined) {
        // založení celé ohrady, nebo rozšíření o čtverce (oxen.md – Ohrady podle druhu)
        finishPen(state, c.penId, day, c.id);
      }
      if (c.kind === 'ard') finishArd(state);
      state.chronicle.push({ ...finishedEvent(day, c, null), ...pen });
      continue;
    }
    if (c.kind === 'quarry' || c.kind === 'quarrying') {
      // dostavěný lom, nalámaný kámen do zásoby na hromadě u dvorce (fortifications.md – Kámen)
      if (c.kind === 'quarry') finishQuarry(state, c, day);
      else finishQuarrying(state, c);
      state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'fortification') {
      // dostavěné opevnění, vylepšení na palisádu, nástavba na valu (fortifications.md) nebo
      // zbořený úsek – ten má vlastní událost kroniky (demolition.md – Opevnění)
      const demolished = finishFortification(state, c, day);
      state.chronicle.push(demolished ?? finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'threshing-floor') {
      // dostavěné humno – mlátí se na něm (production-chains.md – Humno)
      finishThreshingFloor(state, c, day);
      state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'pier') {
      // dostavěné molo – kotviště člunů (boats.md – Molo)
      finishPier(state, c, day);
      state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'bridge') {
      // dostavěný most – od dne dostavění po něm jde chodit a jezdit (bridges.md)
      finishBridge(state, c, day);
      state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'idol' || c.kind === 'shrine') {
      // dostavěná modla nebo svatyně – přidává štěstí (happiness.md)
      if (c.position !== null) {
        (state.sacredBuildings ??= []).push({
          id: c.id,
          kind: c.kind,
          position: { ...c.position },
          builtDay: day,
        });
      }
      state.chronicle.push(finishedEvent(day, c, null));
      continue;
    }
    if (c.kind === 'manor-fence') {
      // plot dvora je hotový – žádný stav po něm nezbývá, plot patří k pozemku dvorce (trade.md)
      state.chronicle.push(finishedEvent(day, c, c.dwellingId));
      continue;
    }
    if (c.dwellingType === null) throw new Error(`Stavba ${c.id} nemá typ obydlí.`);
    if (c.kind === 'rebuild') {
      const dwelling = state.dwellings.find((d) => d.id === c.dwellingId);
      if (dwelling) {
        // přestavba jinde: starý dům se zboří – na jeho místě zůstane zbytek jámy (ruins.ts)
        if (c.plot && c.position) recordRuins(state, [dwelling], day);
        dwelling.type = c.dwellingType;
        dwelling.builtDay = day;
        dwelling.condition = 1;
        // přestavba na pozemku jinde (polozemnice bez pozemku) – domácnost se přestěhuje
        if (c.plot && c.position) {
          dwelling.position = { ...c.position };
          dwelling.plot = copyPlot(c.plot);
          if (c.forestDistanceM !== undefined) dwelling.forestDistanceM = c.forestDistanceM;
          // nový dům na novém místě má svou variantu rozměrů (population.md – Varianty rozměrů)
          delete dwelling.plainShape;
        }
      }
      state.chronicle.push(finishedEvent(day, c, c.dwellingId));
      continue;
    }
    if (c.position === null) throw new Error(`Stavba obydlí ${c.id} nemá polohu.`);
    const newManor = c.dwellingId === null && isNewManor(state, c);
    const dwelling: Dwelling = {
      id: c.dwellingId ?? state.nextId++,
      type: c.dwellingType,
      builtDay: day,
      condition: 1,
      position: { ...c.position },
      ...(c.plot ? { plot: copyPlot(c.plot) } : {}),
      ...(c.forestDistanceM === undefined ? {} : { forestDistanceM: c.forestDistanceM }),
      ...(c.plainShape ? { plainShape: true as const } : {}),
      // řemeslná dílna – řemeslo patří budově (crafts.md); nový řemeslník se teprve učí
      // (crafts.md – Učení řemesla)
      ...(c.craft
        ? { workshop: { ...newWorkshop(c.craft, c.waterDistanceM), skillTracked: true as const } }
        : {}),
      // sdílená mapa: dostavěné obydlí drží značku stavby (jinak by ho druhá ves týž den, před
      // značkou na konci dne, nepoznala jako své a neosídlila)
      ...(c.villageId === undefined ? {} : { villageId: c.villageId }),
    };
    state.dwellings.push(dwelling);
    if (dwelling.workshop) claimStoredRaw(state, dwelling.workshop);
    finishSiteRoad(state.roads, c.id, `dwelling:${dwelling.id}`);
    if (isStewardBuilt(state, c.id)) markStewardBuilt(state, dwelling.id);
    state.chronicle.push({
      ...finishedEvent(day, c, dwelling.id),
      ...(newManor ? { manor: true as const } : {}),
    });
    // nový dům domácnosti: domácnost se přestěhuje do nového domu (migration.md); náhrada správce
    // starý dům zbourá (demolition.md – Správce), rozestavěné přestěhování ze starší vsi ho nechá
    // stát prázdný; jinak nové obydlí osídlí rodina ženatého syna (kinship.md – Domácnosti)
    if (c.relocates !== undefined) {
      moveRelocatedHousehold(state, day, c, dwelling.id);
      if (c.replaces) replaced.push(c.relocates);
    } else if (newManor) {
      // dvorec postavený ve vsi bez dvorce: stane se dvorcem vsi a vojvoda se do něj nastěhuje
      // (manor.md – Ves bez dvorce); bez vojvody stojí prázdný a osídlí se jako každé prázdné obydlí
      state.manorId = dwelling.id;
      const lord = currentLord(state);
      if (lord) moveLordIntoManor(state, lord, day);
    } else if (c.dwellingId === null) settleNewDwelling(state, day, dwelling.id);
    // plot dvora vyhrazený při založení se staví hned po zemnici (trade.md – Dvůr od prvního dne)
    if (c.manorFence)
      unfinished.push(manorFenceConstruction(state, day, dwelling.id, c.manorFence));
  }
  state.constructions = unfinished;
  // bourání starých domů až po dokončených stavbách dne (přidává stavbu `demolition`)
  for (const id of replaced) demolishReplaced(state, day, id);
  // vylepšený úsek se stejným stupněm jako soused v uzlu bez odbočky se s ním spojí (roads.md)
  if (roadUpgraded && state.roads) mergeRoadChains(state.roads, state.constructions, state.trails);
}

/** Je stavba nový dvorec ve vsi bez dvorce (`buildManor`), ne zemnice zakladatelů? */
function isNewManor(state: VillageState, c: Construction): boolean {
  return (
    c.relocates === undefined &&
    c.dwellingType !== null &&
    isManorType(c.dwellingType) &&
    villageManorId(state) === null
  );
}

/** Stavba plotu dvora po dostavěné zemnici – cena a dřevo z `Construction.manorFence`. */
function manorFenceConstruction(
  state: VillageState,
  day: number,
  dwellingId: number,
  fence: NonNullable<Construction['manorFence']>,
): Construction {
  return {
    id: state.nextId++,
    kind: 'manor-fence',
    startedDay: day,
    cost: fence.cost,
    done: 0,
    dwellingType: null,
    position: null,
    dwellingId,
    fieldId: null,
    wood: fence.wood,
  };
}

/**
 * Starý dům nahrazený správcem (demolition.md – Správce): domácnost už bydlí v novém, starý se
 * opustí a zbourá ze společné práce (`startDemolition`) – bez kontroly volných míst, je prázdný.
 * Dům, který mezitím zanikl, a dvorec (ten se nikdy nebourá) nic.
 */
function demolishReplaced(state: VillageState, day: number, dwellingId: number): void {
  const old = state.dwellings.find((d) => d.id === dwellingId);
  if (!old || isManorType(old.type)) return;
  startDemolition(state, day, { structure: 'dwelling', id: dwellingId });
}

/**
 * Dokončené založení hřbitova (hřbitov přijímá mrtvé), nebo rozšíření (jeho čtverce se začnou
 * počítat – stavba je pozná podle `constructionId`). Překážky na dostavěných čtvercích zmizí
 * natrvalo jako u založeného dílu pole (fields.md – Zakládání).
 */
export function finishCemetery(state: VillageState, day: number, c: Construction): void {
  const cemetery = villageCemeteries(state).find((x) => x.id === c.cemeteryId);
  if (!cemetery) return;
  const extension = cemetery.squares.filter((s) => s.constructionId === c.id);
  const finished =
    extension.length > 0
      ? extension
      : cemetery.squares.filter((s) => s.constructionId === undefined);
  for (const square of finished) {
    if (square.trees) {
      addLogs(state, logsFromClearedTrees(square.trees), square);
      delete square.trees;
    }
    if (!square.obstacles) continue;
    recordClearedObstacles(state, square.obstacles, day);
    delete square.obstacles;
  }
  if (extension.length === 0) {
    cemetery.builtDay = day;
    return;
  }
  for (const square of extension) delete square.constructionId;
}

export function finishedEvent(
  day: number,
  c: Construction,
  dwellingId: number | null,
): Extract<ChronicleEvent, { kind: 'construction-finished' }> {
  return {
    day,
    kind: 'construction-finished',
    constructionKind: c.kind,
    dwellingId,
    fieldId: c.kind === 'field' ? c.fieldId : null,
    ...(c.craft && c.kind === 'dwelling' ? { craft: c.craft } : {}),
    ...(c.church?.roofOnly || c.stoneManor?.roofOnly ? { churchRoof: true as const } : {}),
  };
}

/**
 * Krok 5: obyvatelé dožilého obydlí se rozhodnou ho přestavět (rozhoduje stáří – obydlený dům
 * nechátrá). Přestavba bere
 * dřevo jako nová stavba (forest.md): klády z hromady, zbytek vyhradí mezi nejbližšími dospělými
 * stromy k obydlí. Nezastaví ji ani nedostatek dřeva – vezme, co je. Polozemnice bez pozemku
 * (i zemnice přestavovaná na polozemnici) se s krajinou staví na nejbližším volném políčku
 * s pozemkem (`relocationPlot`, Martin 18. 10. 2026): překážky na něm zmizí hned (klády na
 * hromadu, práce navíc jako u nové stavby), po dostavění se domácnost přestěhuje. Dílna se přestaví na
 * stejnou dílnu na místě (crafts.md – přestavba zachová řemeslo) za cenu nové dílny.
 */
export function decideRebuilds(
  state: VillageState,
  day: number,
  obstacles: ObstacleLayer | null,
  landscape: Landscape | null,
): void {
  // dvorec s rozestavěným plotem dvora nebo přestavbou na kámen se nepřestavuje (trade.md – Dvůr
  // od prvního dne; manor.md – Druhy dvorce)
  const rebuilding = new Set(
    state.constructions
      .filter((c) => c.kind === 'rebuild' || c.kind === 'manor-fence' || c.kind === 'stone-manor')
      .map((c) => c.dwellingId),
  );
  // domácnost, která si staví nový dům, starý nepřestavuje (migration.md)
  for (const household of relocatingHouseholds(state)) rebuilding.add(household);
  // „má na to“ podle ročního průměru – v zimě (výmlat) ani o žních ves nezchudne (Martin)
  const yearlyCommon = yearlyCommonLabor(state);
  const manorId = villageManorId(state);
  for (const d of repairedDwellings(state)) {
    if (rebuilding.has(d.id) || !wantsRebuild(d, day)) continue;
    // dílna zůstane dílnou stejného typu na svém místě (crafts.md), dvorec vojvody se přestaví na
    // dvorec (trade.md), ostatní podle práce a dřeva
    const craft = d.workshop?.craft;
    // dřevo: klády na hromadě a stromy, které jde skácet – po předchozích přestavbách dne
    // dvorec jako nadzemní srub, když ves zná roubení (log-house.md – Dvorec; discoveries.md)
    const type = craft
      ? d.type
      : d.id === manorId
        ? manorTypeOn(day, state)
        : rebuildType(d.type, yearlyCommon, woodSupply(state, obstacles, day));
    // obydlí správce na konci životnosti: když se vyplatí, správce ho přestěhuje na lepší slot
    // plánu místo přestavby na místě (steward.md – Přestavba vlastních staveb)
    if (landscape && obstacles && !craft && !isManorType(type) && d.id !== manorId) {
      if (stewardReplace(state, d, type, day, landscape, obstacles)) continue;
    }
    // nový pozemek: polozemnice bez pozemku, dvorec bez pozemku se dvorem (dvě políčka)
    const needsSite = !d.plot || (isManorType(type) && !d.plot.yard);
    const site =
      landscape && obstacles && needsSite && !craft
        ? relocationPlot(state, landscape, obstacles, d, type, day)
        : null;
    // kácení chůzí po síti cest od lesního místa (building-paths.md – pravidlo 6) – jen s krajinou
    const walk = landscape ? villageNetWalk(state, day, landscape, obstacles) : null;
    const plan = planDwellingWood(state, type, site?.position ?? d.position, day, {
      obstacles,
      ...(walk ? { walk } : {}),
      ...(craft ? { trees: workshopTrees(craft, d.type) } : {}),
      ...(site
        ? { clearedTrees: site.check.clearedTrees, clearedIds: site.check.obstacleIds }
        : {}),
    });
    if (site) recordClearedObstacles(state, site.check.obstacleIds, day);
    const wood = takeWood(state, plan);
    state.constructions.push({
      id: state.nextId++,
      kind: 'rebuild',
      startedDay: day,
      cost:
        (craft ? workshopBuildLabor(craft, type) : dwellingBuildLabor(type)) +
        (site?.check.obstacleCost ?? 0) +
        woodFellingCost(wood),
      done: 0,
      dwellingType: type,
      position: site ? { ...site.position } : null,
      ...(site ? { plot: site.plot, forestDistanceM: site.forestDistanceM } : {}),
      dwellingId: d.id,
      fieldId: null,
      wood,
    });
    state.chronicle.push({ day, kind: 'rebuild-decided', dwellingId: d.id, type });
  }
}

// --- sklizeň a jídlo --------------------------------------------------------------------
