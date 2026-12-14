import type { VillageState } from '../types';

/**
 * Rozdělení stavu vsi pro dvě vsi na jedné mapě (docs/code/village-core.md – Dvě vsi na jedné
 * mapě). Každý klíč `VillageState` je buď **mapa** (leží na mapě, je z ní odvozený nebo je to
 * sdílený čítač – obě vsi ho mají stejný), nebo **vlastní** (lidé, zásoby, hospodaření, kronika,
 * rod, správa, zprávy, vozy). U několika klíčů je stav smíšený a dělí se po podklíčích.
 */
export type KeySplit<T> = { readonly map: readonly (keyof T)[] };

export type VillageKeyScope = {
  readonly [K in keyof VillageState]-?: 'map' | 'own' | KeySplit<NonNullable<VillageState[K]>>;
};

export const VILLAGE_KEY_SCOPE: VillageKeyScope = {
  seed: 'own',
  foundedDay: 'own',
  lastDay: 'own',
  nextId: 'map',
  people: 'own',
  dwellings: 'map',
  fields: 'map',
  parts: 'map',
  constructions: 'map',
  season: 'own',
  threshingSeason: 'own',
  storesKg: 'own',
  reservedSeedKg: 'own',
  reservedSeedUntilDay: 'own',
  sowingSeed: 'own',
  domainFoodDay: 'own',
  hungry: 'own',
  ration: 'own',
  seedRation: 'own',
  starvationDays: 'own',
  starvationGroups: 'own',
  noticeStates: 'own',
  extinctDay: 'own',
  commonLaborHistory: 'own',
  commonLaborYearly: 'own',
  chronicle: 'own',
  faith: 'own',
  cemeteries: 'map',
  clearedObstacles: 'map',
  felledTrees: 'map',
  orchards: 'map',
  applesKg: 'own',
  vineyards: 'map',
  vineyardWork: 'own',
  wineL: 'own',
  looseOxen: 'own',
  looseHorses: 'own',
  orchardWork: 'own',
  woodLogs: 'own',
  logStacks: 'map',
  stoneM3: 'own',
  stoneStacks: 'map',
  nextStoneStackId: 'map',
  quarries: 'map',
  oldQuarriesMoved: 'map',
  labor: 'own',
  happiness: 'own',
  sacredOaks: 'map',
  groves: 'map',
  sacredBuildings: 'map',
  threshingFloors: 'map',
  sheaves: 'own',
  threshingGraceUntil: 'own',
  threshHands: 'own',
  grainPits: 'own',
  grainPitWork: 'own',
  livestock: { map: ['land'] },
  wildlife: {
    map: ['land', 'deer', 'boar', 'hares', 'foxes', 'wolves', 'bear', 'fishKg', 'damage'],
  },
  wares: 'own',
  coins: 'own',
  gold: 'own',
  jewelleryG: 'own',
  goldPanned: 'own',
  arms: 'own',
  weatherSeed: 'map',
  disasters: { map: ['protection', 'hail', 'flood', 'tornado', 'override'] },
  contagion: 'map',
  cattlePlague: 'map', // vlna dobytčího moru píše krok mapy (`cattlePlagueDay`, jen host); stáda zůstávají vlastní
  plague: 'own', // mor ve vsi (mapa moru je `contagion`)
  plagueNews: 'own', // zprávy o moru jedné vsi
  closed: 'own', // zavřená ves je stav jedné vsi
  stewardGuards: 'own', // hlídky správce jedné vsi
  locusts: 'map',
  wildlifeFailed: 'map',
  meatKg: 'own',
  slaughterMeatKg: 'own',
  freshMeatKg: 'own',
  meatOrigin: 'own',
  freshMeatOrigin: 'own',
  cheeseKg: 'own',
  legumesKg: 'own',
  linen: 'own',
  hay: 'own',
  pens: 'map',
  fortifications: 'map',
  threats: 'own',
  guests: 'own',
  prisoners: 'own',
  ards: 'own',
  draft: 'own',
  sacredRuins: 'map',
  diet: 'own',
  fieldFood: 'own',
  crafts: 'own',
  rawStore: 'own',
  toolEquipmentKg: 'own',
  ancestors: 'own',
  emigrants: 'own',
  plotsMigrated: 'map', // převod pozemků – data na mapě
  sowingRotation: 'map', // převod dílů polí
  sowingRotationFailed: 'map', // viz sowingRotation
  horsePenStockFailed: 'map', // `withHorsePenStock` píše do `pens[].horses` (mapa)
  forestClearingFailed: 'map', // `withForestClearing` převádí `parts` (mapa)
  shapesChecked: 'map', // kontrola rozměrů staveb (`dwellings`)
  walkLayoutKey: 'map', // otisk mapy, píše krok mapy
  places: 'map',
  placesKey: 'map', // otisk mapy, píše krok mapy
  // trasy a provoz počítá `refreshWalkDistancesSteps` z domácností vsi (obsazenost, dosah, váhy) –
  // každá ves má své; `walkLayoutKey` a `placesKey` výše jsou otisk mapy, ne vsi
  routes: 'own',
  waterCart: 'own', // jízda vozu vsi
  waterCart4: 'own', // jízda vozu vsi
  // `roads.v2` je příznak převodu sítě cest (`withRoadsV2`, píše `roads.roads`) – proto mapa
  roads: {
    map: [
      'nextId',
      'liningPlanned',
      'roads',
      'trees',
      'settledDay',
      'conditionSeeded',
      'bridgesSeeded',
      'trailsRestored',
      'apples',
      'rebuilt',
      'repaired',
      'tidyKey',
      'cutEnds',
      'cartCandidates',
      'swath',
      'swathChecked',
      'earthworks',
      'junctions',
      'v2',
    ],
  },
  roadLandKey: 'map', // otisk mapy, píše krok mapy
  ruins: 'map',
  orePits: 'map',
  kilnRemnants: 'map',
  campRemnants: 'map',
  charcoalUse: 'own',
  woods: 'map',
  wildTrees: 'map',
  manorId: 'own',
  displaced: 'own',
  lodge: 'own',
  churches: 'map',
  lord: 'own',
  horsesCaredToday: 'own',
  horsesFed: 'own',
  shoeing: 'own',
  trails: 'map',
  trade: 'own',
  market: 'own',
  merchantStops: 'own',
  merchantsFromInbox: 'own',
  caravanLedger: 'own',
  tripFoodOwed: 'own',
  toll: 'own',
  discoveries: 'own',
  tidings: 'own',
  raidTraces: 'own',
  armsOrder: 'own',
  slavesForSale: 'own',
  outbox: 'own',
  news: 'own',
  nearby: 'own',
  orders: 'own',
  carts: 'own',
  boats: 'own',
  piers: 'map',
  bridges: 'map',
  boatDemand: 'own',
  nextCartId: 'own',
  purchases: 'own',
  abandonedDay: 'own',
  journey: 'own',
  dynasty: 'own',
  armsCapped: 'own', // převod zbroje (vlastní)
  archeryBows: 'own', // převod zbroje (vlastní)
  awaitingLord: 'own',
  lineMoves: 'own',
  holderEpoch: 'own',
  nobles: 'own',
  steward: 'own',
  raidDay: 'own',
  armySeen: 'own',
  refuge: 'own',
  refugeStays: 'own',
  refugeLeaving: 'own',
  origin: 'own',
  foundedFrom: 'own',
  mapShare: 'own', // kdo je kdo na mapě, ví každá ves o sobě
};

/** Sdílená část stavu – klíče 'map' celé a u dělených klíčů jen podklíče z `map`. */
export type MapPart = Partial<VillageState>;

type Bag = Record<string, unknown>;

const has = (o: object, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** Podklíče dělené hodnoty patřící mapě (v pořadí `value`); nic = `null`. */
const pickSub = (value: Bag, split: readonly string[]): Bag | null => {
  const out: Bag = {};
  let any = false;
  for (const k of Object.keys(value)) {
    if (split.includes(k)) {
      out[k] = value[k];
      any = true;
    }
  }
  return any ? out : null;
};

export function mapPart(state: VillageState): MapPart {
  const src = state as unknown as Bag;
  const out: Bag = {};
  for (const key of Object.keys(src)) {
    const scope = (VILLAGE_KEY_SCOPE as Record<string, VillageKeyScope[keyof VillageKeyScope]>)[
      key
    ];
    if (scope === 'map') out[key] = src[key];
    else if (scope !== undefined && scope !== 'own') {
      const value = src[key];
      if (value === null || typeof value !== 'object') continue;
      const part = pickSub(value as Bag, scope.map as readonly string[]);
      if (part) out[key] = part;
    }
  }
  return out as MapPart;
}

/** Dělený klíč: vlastní podklíče ze `own`, mapové z `map` na svých místech, nové na konec. */
const mergeSplit = (
  own: Bag | undefined,
  map: Bag | undefined,
  split: readonly string[],
): Bag | null => {
  const out: Bag = {};
  for (const k of Object.keys(own ?? {})) {
    if (!split.includes(k)) out[k] = (own as Bag)[k];
    else if (map && has(map, k)) out[k] = map[k];
  }
  for (const k of Object.keys(map ?? {})) {
    if (split.includes(k) && !has(out, k)) out[k] = (map as Bag)[k];
  }
  return Object.keys(out).length > 0 ? out : null;
};

export function withMapPart(state: VillageState, map: MapPart): VillageState {
  const src = state as unknown as Bag;
  const m = map as unknown as Bag;
  const scopes = VILLAGE_KEY_SCOPE as Record<string, VillageKeyScope[keyof VillageKeyScope]>;
  const out: Bag = {};
  for (const key of Object.keys(src)) {
    const scope = scopes[key];
    if (scope === undefined || scope === 'own') out[key] = src[key];
    else if (scope === 'map') {
      if (has(m, key)) out[key] = m[key];
    } else {
      const own = src[key];
      const merged = mergeSplit(
        own !== null && typeof own === 'object' ? (own as Bag) : undefined,
        has(m, key) && m[key] !== null && typeof m[key] === 'object' ? (m[key] as Bag) : undefined,
        scope.map as readonly string[],
      );
      if (merged) out[key] = merged;
    }
  }
  for (const key of Object.keys(m)) {
    if (has(out, key)) continue;
    const scope = scopes[key];
    if (scope === undefined || scope === 'own') continue;
    if (scope === 'map') out[key] = m[key];
    else {
      const value = m[key];
      const merged = mergeSplit(
        undefined,
        value !== null && typeof value === 'object' ? (value as Bag) : undefined,
        scope.map as readonly string[],
      );
      if (merged) out[key] = merged;
    }
  }
  return out as unknown as VillageState;
}
