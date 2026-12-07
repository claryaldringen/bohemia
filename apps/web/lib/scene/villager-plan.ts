import { AGE, type Craft, type Sex } from '@bohemia/game';
import type {
  LaborActivity,
  LaborShare,
  SceneLaborShare,
  SceneLabor,
  SceneVillage,
} from '../village-view';
import { weddingVillagersIn } from './wedding-plan';
import { MAX_TRAFFIC } from './road-traffic';
import type { ScenePerson } from '../person-view';
import { ADULTS, DayRoster, type PersonJob } from './villager-roster';
import {
  CHILD_UNDER,
  LEADER_AGE,
  MAX_WORKERS,
  WINTER_MONTHS,
  WOMEN,
  none,
  type Context,
  type DraftCrew,
  type DraftCrews,
  type Placer,
  type PlannedVillager,
  type Point,
  type VillagerGround,
  type VillagerPlanOptions,
} from './villager-plan-types';
import { doorPoint, houseDoor, targetKey, walkRoute } from './villager-plan-geometry';
import { WALK_PACE_MAX } from './path-router';
import {
  adultHair,
  cast,
  context,
  elderCount,
  figure,
  figureSexes,
  herderKinds,
  shareCounts,
  womenChance,
} from './villager-plan-cast';
import {
  carriers,
  fieldRows,
  founding,
  meadowRows,
  milkers,
  orchardPlanting,
  orchardTrees,
  vineyardBushes,
  vineyardPlanting,
  planting,
  groundWork,
  threshing,
  threshingFloorSite,
  threshingOnFloor,
} from './villager-plan-fields';
import {
  builderNearby,
  building,
  cemeteryFence,
  felling,
  isConstructionShare,
  penFence,
  roadApples,
  roadWork,
  wagonWork,
  withNewSites,
} from './villager-plan-sites';
import {
  craftsmen,
  grainPitWorkers,
  kilnWorkers,
  oreDiggers,
  campSitters,
  smithFetchFigures,
} from './villager-plan-crafts';
import { trafficFigures } from './villager-plan-traffic';
import { expeditionYard, lordFigures } from './villager-plan-lord';
import { priestFigures } from './villager-plan-priest';
import { masterFigures } from './villager-plan-masons';
import { quarryFigures } from './villager-plan-quarry';
import { shoeingFigures } from './villager-plan-shoeing';
import {
  anglers,
  snarers,
  domestic,
  elders,
  herderPeople,
  herders,
  idlers,
  porters,
  watchChildren,
} from './villager-plan-folk';
import {
  activeFunerals,
  activeWeddings,
  caravanFigures,
  funeralFigures,
  weddingFigures,
} from './villager-plan-events';
import { expeditionStartDay } from './caravan';
import { slaughterFigures } from './villager-plan-slaughter';
import { villagerSeconds, type Route } from './villager-motion';
import { planPhases } from './villager-plan-phases';
import { personTasks, type PersonTask } from './villager-schedule';
import { fireChainFigures, fireChainLayout } from './villager-plan-fire';
import { campFigures } from './villager-plan-plague';
import { locustBeaters } from './villager-plan-locusts';
import type { SlaughterPlan } from './slaughter-plan';

// Postavy ve vsi (docs/design/villagers.md): kdo kde je a co dělá, jako čistá funkce vsi pro
// scénu – z rozdělení práce posledního dne (herní jádro, labor-report.ts), ne z vlastních
// pravidel. Člověkodny dne se převedou na postavy (jedna na pracujícího, nejvýš MAX_WORKERS)
// a rozestaví se k místům práce: řady na polích, nosiči mezi polem a obydlím, stavitelé kolem
// staveniště, dřevorubci u vyhrazených stromů, lidé v sadu, u hřbitova, výmlat u vsi, ženy
// u obydlí. Navíc starší u domů a děti u stád (nejsou práce vsi) a provoz na cestách – lidé, kteří
// jdou pro vodu, k lesu pro dřevo a mezi domem a polem (road-traffic.ts). Nikdo nestojí ve vodě,
// v domě nebo jámě ani na hrobech.

/**
 * Postavy vsi podle rozdělení práce posledního dne (`village.labor`). Bez rozdělení, lidí nebo
 * obydlí nikdo. Pracujících je tolik, kolik je člověkodní (venku – domácí práce a nečinní
 * jen z části), nejvýš `maxWorkers`; navíc starší u domů a pasáčci u stád.
 *
 * S lidmi vsi (`labor.persons` – villagers.md, Výběr postavy) je každá postava jeden skutečný
 * člověk (villager-roster.ts) a nikdo není ve dvou postavách: napřed lidé s pevným místem dne
 * (průvod pohřbu, karavany, nosiči kováře, pasáci, domácnosti dílen u své práce), pak stavby
 * (u každé aspoň jeden), práce vsi, provoz na cestách a nakonec domácí práce a nečinní; na koho
 * nezbude člověk, ta postava není (ves s málo lidmi). Pořadí postav ve výsledku je stejné jako
 * bez lidí.
 */
export function planVillagers(
  village: SceneVillage,
  ground: VillagerGround,
  options: VillagerPlanOptions,
): PlannedVillager[] {
  return planVillagersWithCrew(village, ground, options).people;
}

/**
 * Postavy vsi (`planVillagers`) a lidé u spřežení a vozů (`options.draft` – villagers.md, Výběr
 * postavy): spřežení a vozy jsou ve scéně vidět celý den, proto oráč, honák a vozka patří k lidem
 * s pevným místem dne – vozka vozu výpravy s karavanou, ostatní hned po pasácích (před dílnami,
 * stavbami a prací vsi); jejich podíl práce (orba, svoz) už postavy nemá.
 *
 * `tasks` = obsazení dne jako člověk → úloha (villagers.md – Činnosti od začátku do konce): co
 * který člověk dnes dělá, když vyjde z domu (villager-schedule.ts – rozvrh si z něj vybírá při
 * vyjití). Stejná pravidla i počty jako postavy dne; bez lidí ve scéně prázdné. `doors` = dveře
 * obydlí (id obydlí → bod před vchodem) – odtud lidé vycházejí a kam se vracejí. `walk` = přesná
 * trasa z bodu do bodu (`walkRoute` – trasa domácnosti, jinak kratší z rovně a po síti pěšin
 * a pevných cest týmž modelem jako odhad simulace; kolem domů, po suchu) nad domy dne; hledá se
 * jen pro postavu v záběru nebo vybranou (villagers.md – Cesty postav), null – rovně.
 */
export function planVillagersWithCrew(
  village: SceneVillage,
  ground: VillagerGround,
  options: VillagerPlanOptions,
): {
  people: PlannedVillager[];
  crew: DraftCrew;
  slaughter: SlaughterPlan | null;
  tasks: Map<number, PersonTask>;
  doors: Map<number, { x: number; z: number }>;
  /** Dům s plotem: branka a dveře domu uvnitř pozemku (D16) – postava mizí až ve dveřích. */
  entrances: Map<number, { gate: Point; door: Point }>;
  walk: WalkRouteFn;
  /** Délka chůze rozvrhu (m – `scheduledLength`): odhad simulace, kolem domů nejméně trasa. */
  length: (a: Point, b: Point) => number;
} {
  const crew: DraftCrew = { teams: [], carts: [] };
  const labor = village.labor;
  if (!labor || village.dwellings.length === 0) {
    const walk: WalkRouteFn = () => null;
    const length = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.z - a.z);
    return {
      people: [],
      crew,
      slaughter: null,
      tasks: new Map(),
      doors: new Map(),
      entrances: new Map(),
      walk,
      length,
    };
  }
  const ctx = context(
    village,
    ground,
    options.seed,
    labor.day,
    options.paths ?? null,
    figureSexes(labor.people),
    labor.persons ? dayRoster(labor, options.seed) : null,
  );
  // pohřby dne (cemetery.md – Pohřeb ve scéně): lidé průvodu ubírají z pracujících postav
  const funerals = activeFunerals(options.funerals ?? [], options.dayWindow?.(labor.day) ?? null);
  const mourning = funerals.reduce((sum, plan) => sum + plan.members.length, 0);
  // svatby dne (kinship.md – Svatba ve scéně): lidé vsi na svatbě ubírají z pracujících postav
  const dayWindow = options.dayWindow?.(labor.day) ?? null;
  const weddings = activeWeddings(options.weddings ?? [], dayWindow);
  const celebrating = weddings.reduce((sum, plan) => sum + weddingVillagersIn(plan, dayWindow), 0);
  const maxWorkers = Math.max(0, (options.maxWorkers ?? MAX_WORKERS) - mourning - celebrating);
  const counts = shareCounts(labor.shares, labor.month, maxWorkers);
  // stavby založené dnes – jádro jim práci dá až zítra, scéna na ně pošle hned dnešní volnou práci
  // mužů (D68, D71 – `withNewSites`): kolik stavitelů dostanou, jako by jejich podíl stál před
  // nečinnými, kam ho zítra dá jádro; vybere je `freshBuilders` až po všech ostatních postavách
  const sites = withNewSites(labor);
  const siteCounts = sites.fresh.size > 0 ? shareCounts(sites.shares, labor.month, maxWorkers) : [];
  const fresh = sites.shares.flatMap((share, s) =>
    sites.fresh.has(share) ? [{ share, count: siteCounts[s] ?? 0 }] : [],
  );
  const cancelled = options.cancelled ?? new Set<number>();
  // lidé svateb a pohřbů dne – kněz a mistr, který jde na obřad, nestojí zároveň u práce
  const atEvents = new Set<number>(
    [...funerals, ...weddings].flatMap((plan) =>
      plan.members.flatMap((m) => (m.person !== undefined ? [m.person] : [])),
    ),
  );
  // kněží před vchodem kostelů – úplně napřed, do práce vsi (ani k spřežení) nejdou
  const priests = priestFigures(ctx, atEvents);
  // mistři huti u své práce na staveništi kostela, nebo u domu – hned po knězi, ani oni do práce
  // vsi nejdou (jádro je z ní vynechává – `isLodgeIdle`)
  const masters = masterFigures(ctx, atEvents);
  // lidé u spřežení a vozů (villagers.md – Výběr postavy) – postavy kreslí spřežení a vůz
  const staff = draftStaff(ctx, options.draft ?? null, crew);
  // lidé s pevným místem dne napřed – karavany, pohřeb, nosiči kováře a pasáci
  // ženich a nevěsta jdou vždy na svatbu – řetěz s vědry ani karavana si je nevezmou
  const couples = ctx.roster
    ? weddings.flatMap((plan) =>
        plan.members.flatMap((m) =>
          (m.role === 'bride' || m.role === 'groom') &&
          m.person !== undefined &&
          ctx.roster!.takeId(m.person)
            ? [m.person]
            : [],
        ),
      )
    : [];
  // řetěz s vědry v den požáru (disasters.md – Hašení): všichni dospělí vsi – jádro jim ten den
  // jinou práci nedává, proto berou lidi napřed (před rodinou vojvody a karavanami)
  const firefighters = fireChainFigures(ctx, fireChainLayout(village.fire));
  const caravanPeople: PlannedVillager[] = [];
  for (const e of village.expeditions ?? []) {
    const window = options.dayWindow?.(expeditionStartDay(e)) ?? null;
    caravanPeople.push(...caravanFigures(ctx, e, window));
  }
  // vozka vozu výpravy jde s karavanou
  staff.caravanCarts();
  for (const id of couples) ctx.roster!.release(id);
  // lidé pohřbu a svatebčané až po řetězu s vědry a karavanách výprav vsi (návrh Clauda): nosiči
  // jsou podle jádra na cestě (práce výpravy) a na pohřeb ani svatbu nejdou – ve vsi s málo lidmi
  // by průvod vzal všechny dospělé a karavana by se nekreslila; nosiči karavany jsou tak i v den
  // pohřbu tíž jako na celé cestě; komu nezbude člověk, postavu nemá (máry se kreslí i bez nosičů)
  const mourners = funerals.flatMap((plan) => funeralFigures(ctx, plan));
  const celebrants = weddings.flatMap((plan) => weddingFigures(ctx, plan, dayWindow));
  // vojvodova rodina na dvorku (lord.md – Ve scéně): jediní, kdo stojí na oploceném pozemku
  // dvorce – cvičí, nebo vede domácnost; do práce vsi nejde
  const family = lordFigures(ctx, labor, dayWindow);
  if (family.rides.length > 0) crew.rides = family.rides;
  if (family.dogs.length > 0) crew.dogs = family.dogs;
  // odjezd a příjezd výjezdu vojvody (expedition-choreo.ts) – vchod, brána a koně u kůlu
  const yard = expeditionYard(ctx);
  if (yard) crew.yard = yard;
  // kovář dne (horses.md – Kování, Ve scéně): dojde k brance ohrady koní a kuje koně u kůlu –
  // pevné místo dne; jeho podíl práce už postavu u plotu nemá
  const shoeingWindow = labor.shoeing
    ? (options.dayWindow?.(labor.shoeing.day ?? labor.day) ?? null)
    : null;
  const shoeing = shoeingFigures(ctx, labor, shoeingWindow, options.nowMs ?? null);
  if (shoeing.rides.length > 0) crew.rides = [...(crew.rides ?? []), ...shoeing.rides];
  if (shoeing.people.length > 0) {
    labor.shares.forEach((share, s) => {
      if (share.activity === 'horse-shoeing') counts[s] = 0;
    });
  }
  const fetchers = smithFetchFigures(ctx, labor);
  const herding = herderPeople(ctx, labor);
  // děti s řehtačkou na hlídaných dílech (wildlife.md – Noční hlídka) – po pasácích
  const watching = watchChildren(ctx);
  // spřežení a vozy jsou ve scéně vidět celý den – oráč, honák a vozka mají pevné místo dne
  staff.all();
  // výpravy k sousedům jdou jako karavany podle stavu výpravy (trade.md – Ve scéně), ne podle
  // práce dne – nosiči nezmizí, ani když výprava dnes nepostoupila
  const caravans = village.expeditions !== undefined;
  const slots: PlannedVillager[][] = labor.shares.map(() => []);
  const placers = new Map<number, Placer>();
  const tried = new Set<string>();
  const place = (s: number, i: number): void => {
    if (tried.has(`${s}:${i}`)) return;
    tried.add(`${s}:${i}`);
    const share = labor.shares[s]!;
    // orbu dělají oráč a honák u spřežení, vůz svozu vede vozka (`staff`) – postavy kreslí
    // spřežení a vůz
    if (share.activity === 'plough') return;
    if (share.activity === 'haul' && staff.haulCart(share, i) !== null) return;
    let place = placers.get(s);
    if (!place) {
      place = placer(ctx, share, counts[s] ?? 0);
      placers.set(s, place);
    }
    // kdo práci dělá, když to jádro ví (kovář a synové – crafts.md, Uhlí a ruda kováře)
    const age = share.ages ? share.ages[i % share.ages.length] : undefined;
    const child = age !== undefined && age < CHILD_UNDER;
    const c = cast(
      ctx,
      `${share.activity}:${targetKey(share.target)}:${i}`,
      // podíl žen z jádra (pletí – ženy vsi napřed), jinak podle činnosti; stavby staví jen muži
      // (population.md – Práce, Stavby staví muži)
      {
        women:
          share.construction !== undefined
            ? 0
            : (share.women ?? womenChance(WOMEN[share.activity], ctx.sexes.women)),
        child,
      },
      (sex) => shareWorker(ctx, share, i, sex, age),
    );
    if (!c) return;
    // stavba zrušená dnes (D71): člověk zůstane obsazený bez postavy – od stavby odejde domů
    // a ostatním se nic nezmění (kdo by ho vzal místo něj, toho by odvolal od jeho práce)
    if (share.construction !== undefined && cancelled.has(share.construction)) return;
    // u stavby musí někdo stát, i když zvláštní místo (strom, řada, plot) nevyšlo
    const pose =
      place(i, c.who) ?? (isConstructionShare(share) ? builderNearby(ctx, share, i, c.who) : null);
    if (!pose) {
      // místo nevyšlo – člověk zůstane volný pro jinou postavu
      if (c.person) ctx.roster?.release(c.person.id);
      return;
    }
    const hair = child ? 'natural' : adultHair(c.who, ctx.sexes.married);
    slots[s]![i] = figure(c, pose, hair, shareJob(share));
  };
  const wanted = (s: number): boolean =>
    (counts[s] ?? 0) > 0 && !(caravans && labor.shares[s]!.activity === 'trade');
  const all = (filter: (share: SceneLaborShare) => boolean): void =>
    labor.shares.forEach((share, s) => {
      if (!wanted(s) || !filter(share)) return;
      for (let i = 0; i < counts[s]!; i++) place(s, i);
    });
  // řemeslníci u své dílny, pak u každé stavby aspoň jeden, pak ostatní práce vsi
  all((share) => CRAFT_ACTIVITIES.has(share.activity));
  // lom (churches.md – Mistři huti při práci, Lom; fortifications.md – Kámen): lámající u stěny,
  // odnášeč kamenů na hromadu a bez vozu nosiči kamene na stavbu – muži z práce vsi
  const quarrying = quarryFigures(ctx, labor, counts);
  labor.shares.forEach((share, s) => {
    if (share.activity === 'quarry') counts[s] = 0;
  });
  // porážka (diet.md – Porážka ve scéně): parta u stanoviště (slaughter-plan.ts) – lidé party
  // nedělají nic jiného, zbytek podílu porážky dělá, co dřív
  const butchering = labor.shares.flatMap((share, s) =>
    share.activity === 'slaughter' ? [s] : [],
  );
  const slaughter = slaughterFigures(
    ctx,
    labor,
    butchering.length > 0 ? labor.shares[butchering[0]!]! : null,
    butchering.reduce((sum, s) => sum + (counts[s] ?? 0), 0),
    dayWindow,
  );
  let butchers = slaughter.used;
  for (const s of butchering) {
    const take = Math.min(butchers, counts[s] ?? 0);
    counts[s] = (counts[s] ?? 0) - take;
    butchers -= take;
  }
  // parta má aspoň 2 postavy i při menším podílu – nadbytek ubere z posledních (domácí práce,
  // nečinní) a nepřipravených podílů, ať nikomu nechybí postava (jako svatby a pohřby)
  for (let s = counts.length - 1; s >= 0 && butchers > 0; s--) {
    const act = labor.shares[s]!.activity;
    if (act === 'slaughter' || CRAFT_ACTIVITIES.has(act)) continue;
    const take = Math.min(butchers, counts[s] ?? 0);
    counts[s] = (counts[s] ?? 0) - take;
    butchers -= take;
  }
  // první stavitel drží úlohu u stavby, dokud ji obsazení dává (villagers.md – Úlohy u objektu)
  const builders = new Set<string>();
  for (const s of firstBuilders(labor.shares, counts)) {
    if (!wanted(s)) continue;
    const share = labor.shares[s]!;
    builders.add(`${share.activity}:${targetKey(share.target)}:0`);
    place(s, 0);
  }
  all((share) => !LATE_ACTIVITIES.has(share.activity));
  const traffic = trafficFigures(ctx, labor, options.maxTraffic ?? MAX_TRAFFIC);
  // domácí práce a nečinní – na koho zbude člověk
  all(() => true);
  // muž uhlíře u vchodu zemnice – z těch, kdo zbyli po práci dne
  const sitters = campSitters(ctx);
  const people: PlannedVillager[] = slots.flatMap((list) => list.filter(Boolean));
  const winter = WINTER_MONTHS.includes(labor.month);
  const tending = herderKinds(labor, options.herds);
  const elderHerders = tending.filter((kind) => kind === 'elder').length;
  people.push(...elders(ctx, elderCount(Math.max(0, labor.people.elders - elderHerders), winter)));
  people.push(...herders(ctx, tending, herding));
  // stavitelé staveb založených dnes – nečinní muži až po všech ostatních postavách (D71); přeruší,
  // co právě dělají (villager-schedule.ts – `interrupt`)
  const idlers = new Set(
    slots.flatMap((list, s) => (labor.shares[s]!.activity === 'idle' ? list.filter(Boolean) : [])),
  );
  const urgent = freshBuilders(ctx, fresh, people, idlers, builders);
  people.push(...watching);
  people.push(...caravanPeople);
  people.push(...family.people);
  people.push(...traffic);
  people.push(...mourners);
  people.push(...celebrants);
  people.push(...fetchers);
  people.push(...sitters);
  people.push(...shoeing.people);
  people.push(...slaughter.people);
  people.push(...firefighters);
  // lidé tábora karantény za zavřenou vsí (mor – villager-plan-plague.ts)
  people.push(...campFigures(ctx));
  people.push(...priests);
  people.push(...masters);
  people.push(...quarrying);
  const doors = new Map<number, { x: number; z: number }>();
  const entrances = new Map<number, { gate: Point; door: Point }>();
  for (const h of ctx.homes) {
    if (h.pen) continue;
    doors.set(h.id, doorPoint(h));
    const inner = houseDoor(h);
    if (inner) entrances.set(h.id, { gate: doorPoint(h), door: inner });
  }
  // délky chůze rozvrhu (`scheduledLength`) – stejné dvojice míst se během dne ptají znovu
  const lengths = new Map<string, number>();
  const length = (a: Point, b: Point): number => {
    const key = `${a.x.toFixed(2)},${a.z.toFixed(2)}>${b.x.toFixed(2)},${b.z.toFixed(2)}`;
    let m = lengths.get(key);
    if (m === undefined) {
      m = scheduledLength(ctx, a, b);
      lengths.set(key, m);
    }
    return m;
  };
  return {
    people,
    crew,
    slaughter: slaughter.plan,
    // místo úlohy (chůze ode dveří, dosah k požáru) z pózy na začátku dne
    tasks: personTasks(
      people,
      crew,
      builders,
      dayStartS(options, labor.day),
      // fáze činností (villager-phases.ts): role podle podílu a stavu vsi, odnos a pomoc o žních
      planPhases(ctx, people, dayStartS(options, labor.day)),
      options.herdPlaces,
      urgent,
    ),
    doors,
    entrances,
    walk: (a, b) => scheduledWalk(ctx, a, b, length(a, b)),
    length,
  };
}

/**
 * Trasa pro chůzi rozvrhu (villagers.md – Cesty postav): `walkRoute`, jen když se po ní v čase
 * z rozvrhu (`VillagerPaths.walkLength` ÷ tempo) jde nejvýš WALK_PACE_MAX× přirozenou chůzí – jinak
 * null a postava jde v tom čase rovně. Odhad simulace domy a pozemky neobchází: cíl za domem nebo
 * dveře u sousedního pozemku (jediná schůdná trasa je oklika po cestě) by jinak znamenaly běh
 * (Martin 1. 11. 2026 – žena z obydlí 1321 „sprintovala po cestě“; návrh Clauda).
 */
export function scheduledWalk(
  ctx: Context,
  a: Point,
  b: Point,
  span = scheduledLength(ctx, a, b),
): Route | null {
  const r = walkRoute(ctx, a, b);
  return r && r.length <= span * WALK_PACE_MAX + 0.5 ? r : null;
}

/**
 * Délka chůze rozvrhu z `a` do `b` (m; villagers.md – Bez časosběru, Roh domu; návrh Clauda
 * 2. 11. 2026): odhad simulace (`VillagerPaths.walkLength`, bez sítě rovně) – ten ale domy
 * a pozemky neobchází. Když schůdná trasa (`walkRoute` – kolem domů, po pěšinách) je delší, než
 * se za čas odhadu dá dojít WALK_PACE_MAX× chůzí, dostane rozvrh délku té trasy: cíl hned za domem
 * má čas na obejití domu a postava nejde rohem domu ani neběží. Simulace se nemění (jen vzhled).
 */
export function scheduledLength(ctx: Context, a: Point, b: Point): number {
  const estimate = ctx.paths?.walkLength?.(a, b) ?? Math.hypot(b.x - a.x, b.z - a.z);
  const r = walkRoute(ctx, a, b);
  return r && r.length > estimate * WALK_PACE_MAX + 0.5 ? r.length : estimate;
}

/** Přesná trasa chodce z `a` do `b` (od domu `homeId` – jeho pěšina má přednost), nebo null. */
export type WalkRouteFn = (
  a: { x: number; z: number },
  b: { x: number; z: number },
  homeId?: number,
) => Route | null;

/** Začátek herního dne `day` (s, `villagerSeconds`); bez hodin světa 0. */
function dayStartS(options: VillagerPlanOptions, day: number): number {
  const window = options.dayWindow?.(day);
  return window ? villagerSeconds(window.startMs) : 0;
}

/**
 * Kdo je u spřežení a vozů (villagers.md – Výběr postavy): oráč je dospělý muž (jinak žena),
 * honák výrostek nejblíž LEADER_AGE (jinak dospělý – na poli ho kreslí postava honáčka), vozka
 * dospělý muž (jinak žena). Každé spřežení a každý vůz nejvýš jednou; bez lidí ve scéně nikdo
 * (null). Zapisuje do `crew` – spřežení v pořadí renderera, vozy výprav napřed, pak ostatní
 * v pořadí renderera. `haulCart` – vůz svozu, který vede `i`-tý člověk podílu svozu (postavu
 * nemá – je u vozu).
 */
export function draftStaff(
  ctx: Context,
  draft: DraftCrews | null,
  crew: DraftCrew,
): {
  haulCart(share: SceneLaborShare, i: number): number | null;
  caravanCarts(): void;
  all(): void;
} {
  const roster = ctx.roster;
  const drawn = new Set(draft?.carts ?? []);
  const staffed = new Set<number>();
  let teamsDone = false;
  const adult = (): number | null => roster?.take({ ...ADULTS, sex: 'male' })?.id ?? null;
  const teams = (): void => {
    if (teamsDone) return;
    teamsDone = true;
    for (let k = 0; k < (draft?.teams ?? 0); k++) {
      const ploughman = adult();
      const leader =
        roster?.take({ from: AGE.olderChild, to: AGE.elder, sex: 'male', age: LEADER_AGE })?.id ??
        null;
      crew.teams.push({ ploughman, leader });
    }
  };
  const cart = (id: number): void => {
    if (staffed.has(id) || !drawn.has(id)) return;
    staffed.add(id);
    crew.carts.push({ cart: id, drover: adult() });
  };
  // vozy svozu podle podílu (stejně jako honáci v placeru `haul`) – jen zapřažené
  const haulCarts = new Map<string, number[]>();
  for (const c of ctx.village.carts ?? []) {
    if (c.job?.activity !== 'haul' || (c.route?.length ?? 0) < 2 || !drawn.has(c.id)) continue;
    const key = targetKey(c.job.target);
    haulCarts.set(key, [...(haulCarts.get(key) ?? []), c.id]);
  }
  return {
    haulCart: (share, i) => haulCarts.get(targetKey(share.target))?.[i] ?? null,
    caravanCarts: () => {
      for (const c of ctx.village.carts ?? []) if (c.job?.activity === 'trade') cart(c.id);
    },
    all: () => {
      teams();
      for (const id of draft?.carts ?? []) cart(id);
    },
  };
}

/**
 * Lidé dne k rozdělení mezi postavy (villager-roster.ts): domácnosti dílen, které dnes pracují
 * v dílně, kopou rudu či hlínu nebo nosí kováři (crafts.md), jdou jen k práci své domácnosti.
 */
export function dayRoster(labor: SceneLabor, seed: number): DayRoster {
  const busy = new Set<number>();
  for (const share of labor.shares) {
    const t = share.target;
    if (share.activity === 'craft' && (t.kind === 'dwelling' || t.kind === 'kiln')) busy.add(t.id);
    if (
      (share.activity === 'ore' || share.activity === 'clay') &&
      (t.kind === 'ore' || t.kind === 'clay')
    ) {
      busy.add(t.id);
    }
    if (share.activity === 'fetch') {
      const from =
        t.kind === 'kiln' ? t.from : t.kind === 'ore' || t.kind === 'clay' ? t.id : undefined;
      if (from !== undefined) busy.add(from);
    }
  }
  return new DayRoster(labor.persons ?? [], seed, busy);
}

/** Práce dílen a jejich domácností – řemeslníci dostanou lidi napřed (crafts.md). */
export const CRAFT_ACTIVITIES: ReadonlySet<LaborActivity> = new Set([
  'craft',
  'ore',
  'clay',
  'plant',
  'horse-shoeing',
]);

/** Domácí práce, dojení, péče o zvířata a nečinní – dostanou lidi až po provozu na cestách. */
export const LATE_ACTIVITIES: ReadonlySet<LaborActivity> = new Set([
  'domestic',
  'milking',
  'animal-care',
  'idle',
]);

/**
 * U které stavby stojí první člověk (`withBuilderAtEachConstruction`): u každé stavby dne první
 * podíl, který dostal postavu – index podílu.
 */
export function firstBuilders(
  shares: readonly Pick<LaborShare, 'activity' | 'target' | 'construction' | 'manDays'>[],
  counts: readonly number[],
): number[] {
  const seen = new Set<string>();
  const out: number[] = [];
  shares.forEach((share, s) => {
    if (!isConstructionShare(share) || (counts[s] ?? 0) <= 0) return;
    const key =
      share.construction !== undefined
        ? `c${share.construction}`
        : `${share.activity}:${targetKey(share.target)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(s);
  });
  return out;
}

/**
 * Stavitelé staveb založených dnes (D68, D71 – `withNewSites`): napřed muži z nečinných postav
 * (`idlers` – postava přejde ke stavbě), pak muži, na které dnes postava nezbyla (doma; jen s lidmi
 * ve scéně – jinak se nikdo nevymýšlí). Vybírají se až po všech ostatních postavách, takže ostatní
 * postavy i jejich klíče zůstanou, jako by stavba nebyla – založení stavby nikoho neodvolá od jiné
 * práce. Komu místo u stavby nevyjde, zůstane, kde byl (u stavby, u které scéna stavitele nekreslí,
 * tak nikdo). Mění postavy v `people`; první stavitel každé stavby drží úlohu (`holds`). Vrátí klíče
 * stavitelů – přeruší, co právě dělají (villager-schedule.ts – `interrupt`).
 */
function freshBuilders(
  ctx: Context,
  fresh: readonly { share: SceneLaborShare; count: number }[],
  people: PlannedVillager[],
  idlers: ReadonlySet<PlannedVillager>,
  holds: Set<string>,
): Set<string> {
  const urgent = new Set<string>();
  if (fresh.length === 0) return urgent;
  const persons = new Map((ctx.village.labor?.persons ?? []).map((p) => [p.id, p]));
  const man = (f: PlannedVillager): boolean =>
    f.person !== undefined ? persons.get(f.person)?.sex === 'male' : f.kind === 'man';
  // nečinní muži v pořadí postav (index v `people`)
  const idle = people.flatMap((f, at) => (idlers.has(f) && man(f) ? [at] : []));
  let next = 0;
  for (const { share, count } of fresh) {
    const place = placer(ctx, share, count);
    let first = true;
    for (let i = 0; i < count; i++) {
      const at = idle[next];
      const idler = at !== undefined ? people[at]! : null;
      if (!idler && !ctx.roster) break;
      const key = `${share.activity}:${targetKey(share.target)}:${i}`;
      const c = cast(ctx, key, { women: 0, child: false }, () =>
        idler
          ? idler.person !== undefined
            ? (persons.get(idler.person) ?? null)
            : null
          : ctx.roster!.take({ ...ADULTS, onlySex: 'male' }),
      );
      // nikdo volný
      if (!c) break;
      const pose = place(i, c.who) ?? builderNearby(ctx, share, i, c.who);
      if (!pose) {
        if (!idler && c.person) ctx.roster?.release(c.person.id);
        continue;
      }
      const builder = figure(c, pose, adultHair(c.who, ctx.sexes.married), shareJob(share));
      if (idler && at !== undefined) {
        people[at] = builder;
        next++;
      } else people.push(builder);
      urgent.add(key);
      if (first) holds.add(key);
      first = false;
    }
  }
  return urgent;
}

/** Lehčí polní práce, které smějí dělat i ženy řemeslníků (jako `LIGHT_LABOR_TASKS` v jádře). */
const LIGHT_ACTIVITIES: ReadonlySet<string> = new Set([
  'sow',
  'weed',
  'harvest',
  'carry',
  'thresh',
]);

/**
 * Kdo dělá podíl práce: řemeslník a jeho domácnost u dílny (i uhlíř u milíře), kovář a synové
 * u rudiště nebo hliniště podle věku z jádra, uhlíř sází buky, dílna kácí svůj strom; ostatní
 * dospělí vsi – u domácí práce, dojení a nečinných přednostně z domu, u kterého postava stojí.
 */
export function shareWorker(
  ctx: Context,
  share: SceneLaborShare,
  i: number,
  sex: Sex,
  age: number | undefined,
): ScenePerson | null {
  const roster = ctx.roster!;
  const t = share.target;
  const own = (id: number): ReadonlySet<number> => new Set([id]);
  if (share.activity === 'craft' && (t.kind === 'dwelling' || t.kind === 'kiln')) {
    // měchař u tavby – syn kováře podle věku z jádra (production-chains.md – Kovář)
    if (age !== undefined) {
      return roster.take({
        from: AGE.olderChild,
        to: Infinity,
        homes: own(t.id),
        sex: 'male',
        age,
      });
    }
    // řemeslo dělá jen řemeslník a jeho synové, ženy ne (crafts.md – Kdo dělá řemeslo)
    return (
      roster.take({ ...ADULTS, homes: own(t.id), onlySex: 'male' }) ??
      roster.take({ from: AGE.olderChild, to: Infinity, homes: own(t.id), onlySex: 'male' }) ??
      (roster.hasMen(t.id)
        ? null
        : (roster.take({ ...ADULTS, homes: own(t.id), sex }) ??
          roster.take({ from: AGE.olderChild, to: Infinity, homes: own(t.id), sex })))
    );
  }
  if (
    (share.activity === 'ore' || share.activity === 'clay') &&
    (t.kind === 'ore' || t.kind === 'clay')
  ) {
    return roster.take({
      from: AGE.olderChild,
      to: Infinity,
      homes: own(t.id),
      sex: 'male',
      ...(age !== undefined ? { age } : {}),
    });
  }
  if (share.activity === 'weed' && age !== undefined) {
    // děti při pletí (fields.md – Pletí – děti) – malé postavy podle věku
    return roster.take({ from: AGE.olderChild, to: CHILD_UNDER, sex, age });
  }
  if (
    share.activity === 'plant' ||
    (share.activity === 'fell' && share.construction === undefined)
  ) {
    // uhlíř sází a kácí buky, dílny kácejí svůj strom (crafts.md) – napřed uhlíři, pak dílny
    const burners = craftHomes(ctx, (craft) => craft === 'burner');
    const crafts = craftHomes(ctx, (craft) => craft === 'burner' || craft === 'potter');
    return (
      (burners.size > 0 ? roster.take({ ...ADULTS, homes: burners, onlySex: 'male' }) : null) ??
      (crafts.size > 0 ? roster.take({ ...ADULTS, homes: crafts, onlySex: 'male' }) : null) ??
      roster.take({ ...ADULTS, sex })
    );
  }
  if (share.activity === 'horse-shoeing') {
    // koně kuje kovář z domácnosti kovárny, ne libovolný dospělý (horses.md – Kování); bez kováře
    // ve vsi (cizí kovář) beze změny
    const smiths = craftHomes(ctx, (craft) => craft === 'smith');
    if (smiths.size > 0) {
      const smith =
        roster.take({ ...ADULTS, homes: smiths, onlySex: 'male' }) ??
        roster.take({ from: AGE.olderChild, to: Infinity, homes: smiths, onlySex: 'male' });
      if (smith) return smith;
    }
  }
  const home = homeHint(ctx, share, i);
  return roster.take({
    ...ADULTS,
    // stavby staví jen muži (population.md – Práce, Stavby staví muži; Martin 14. 11. 2026)
    ...(share.construction !== undefined ? { onlySex: 'male' as const } : { sex }),
    ...(LIGHT_ACTIVITIES.has(share.activity) ? { light: true } : {}),
    ...(home !== null ? { preferHome: home } : {}),
  });
}

/** Obydlí dílen s řemeslem, které projde `filter`. */
export function craftHomes(ctx: Context, filter: (craft: Craft) => boolean): ReadonlySet<number> {
  return new Set(ctx.village.dwellings.filter((d) => d.craft && filter(d.craft)).map((d) => d.id));
}

/** U kterého domu postava podílu stojí (domácí práce, dojení, nečinní – jako jejich placer). */
export function homeHint(ctx: Context, share: SceneLaborShare, i: number): number | null {
  const homes = [...ctx.homes].sort((a, b) => a.id - b.id);
  if (homes.length === 0) return null;
  if (share.activity === 'domestic' || share.activity === 'milking') {
    return share.target.kind === 'pen' ? null : homes[i % homes.length]!.id;
  }
  if (share.activity === 'idle') return homes[Math.floor(i / 2) % homes.length]!.id;
  return null;
}

/** Co dělá postava podílu práce (panel postavy). */
export function shareJob(share: SceneLaborShare): PersonJob {
  return {
    kind: 'share',
    activity: share.activity,
    target: share.target,
    ...(share.job ? { job: share.job } : {}),
  };
}

export function placer(ctx: Context, share: SceneLaborShare, count: number): Placer {
  const t = share.target;
  switch (share.activity) {
    case 'dig':
    case 'reclaim':
      return t.kind === 'field' ? fieldRows(ctx, share, t.id, count, 'hoe') : none;
    case 'sow':
      return t.kind === 'field' ? fieldRows(ctx, share, t.id, count, 'seed') : none;
    case 'weed':
      return t.kind === 'field' ? fieldRows(ctx, share, t.id, count, 'weed') : none;
    case 'harvest':
      return t.kind === 'field' ? fieldRows(ctx, share, t.id, count, 'reap') : none;
    case 'carry':
      return t.kind === 'field' ? carriers(ctx, share, t.id) : none;
    case 'found-field':
      return t.kind === 'field' ? founding(ctx, share, t.id, count) : none;
    case 'thresh':
      // hotové humno: mlátí se na něm; nouzový výmlat (cíl ves) na udusané zemi u vsi
      return t.kind === 'threshing-floor'
        ? threshingOnFloor(ctx, t.id, count)
        : threshing(ctx, count);
    case 'plough':
      // oráč a honáček jsou součástí spřežení (plough-team-renderer.ts)
      return none;
    case 'mow':
      if (t.kind === 'meadow') return meadowRows(ctx, t.cells, count);
      return t.kind === 'field' ? fieldRows(ctx, share, t.id, count, 'reap') : none;
    case 'milking':
      // dojení u domů – ženy u dojných zvířat vedle obydlí (diet.md)
      return milkers(ctx);
    case 'animal-care':
      // v zimě u ohrady (krmení, voda, kydání), jinak u domů (prasata, slepice)
      return t.kind === 'pen' ? penFence(ctx, t.id) : domestic(ctx);
    case 'horse-care':
      // koňák u ohrady koní (horses.md – Péče), bez ohrady u domů
      return t.kind === 'pen' ? penFence(ctx, t.id) : domestic(ctx);
    case 'horse-shoeing':
      // kovář kuje koně u ohrady koní (horses.md – Kování), bez ohrady u domů
      return t.kind === 'pen' ? penFence(ctx, t.id) : domestic(ctx);
    case 'slaughter':
      // parta porážky stojí u stanoviště (villager-plan-slaughter.ts); zbytek podílu – uzení
      // a práce kolem – na udusané zemi kousek od domů jako výmlat
      return groundWork(ctx, count);
    case 'watch':
      // noční hlídka polí (wildlife.md – Obrana polí): ve dne nikdo, ve scéně ji ukazuje oheň (W10)
      return none;
    case 'locust-hatch':
      // vybíjení líhní sarančat (disasters.md – Sarančata, Líhně) – lidé s holemi na dílech
      // nejblíž vsi, kde hoří ohně v příkopech (villager-plan-locusts.ts)
      return locustBeaters(ctx);
    case 'fish':
      // rybáři na břehu tůně s prutem (wildlife.md – Ve scéně)
      return t.kind === 'pool' ? anglers(ctx, t.index) : none;
    case 'snare':
      // oka na zajíce na okraji lesa nejblíž vsi (wildlife.md – Ve scéně: oka se nekreslí,
      // klečí se u nich s okem v ruce – klip `snare`)
      return snarers(ctx);
    case 'herding':
      // dospělí pasáci stojí u stád spolu s dětmi (`herders`, diet.md – Pasáci)
      return none;
    case 'pen':
      return t.kind === 'pen' ? penFence(ctx, t.id) : none;
    case 'orchard-harvest':
    case 'orchard-care':
      if (t.kind === 'road') return roadApples(ctx, t.id, count, 'tree');
      return t.kind === 'orchard' ? orchardTrees(ctx, t.id, count) : none;
    case 'orchard-plant':
      if (t.kind === 'road') return roadApples(ctx, t.id, count, 'planting');
      return t.kind === 'orchard' ? orchardPlanting(ctx, t.id, count) : none;
    case 'vine-plant':
      return t.kind === 'vineyard' ? vineyardPlanting(ctx, t.id, count) : none;
    case 'vine-care':
    case 'vintage':
      return t.kind === 'vineyard' ? vineyardBushes(ctx, t.id, count) : none;
    case 'cemetery':
      return t.kind === 'cemetery' ? cemeteryFence(ctx, t.id) : none;
    case 'fell':
      if (t.kind === 'trees') return felling(ctx, t.ids, share.construction !== undefined);
      if (t.kind === 'pen') return penFence(ctx, t.id);
      return t.kind === 'site' || t.kind === 'dwelling' ? building(ctx, t, 'build') : none;
    case 'build':
      if (t.kind === 'road') return roadWork(ctx, t.id);
      if (t.kind === 'wagon') return wagonWork(ctx, t);
      // humno se staví po fázích na půdorysu mlatu (production-chains.md – Humno)
      if (t.kind === 'site' && ctx.village.threshingFloors?.some((f) => f.id === t.id)) {
        return threshingFloorSite(ctx, t.id);
      }
      return t.kind === 'site' || t.kind === 'dwelling' ? building(ctx, t, 'build') : none;
    case 'repair':
      // opravy obydlí, oprava modly a svatyně (abandonment.md – Oprava) – lidé kolem stavby
      return t.kind === 'dwelling' || t.kind === 'sacred' ? building(ctx, t, 'build') : none;
    case 'craft':
      if (t.kind === 'kiln') return kilnWorkers(ctx, t);
      // podíl s věkem u kovárny je měchař u tavby – syn 10–13 (labor-report.ts)
      return t.kind === 'dwelling' ? craftsmen(ctx, t.id, (share.ages?.length ?? 0) > 0) : none;
    case 'plant':
      // uhlíř sází mladé buky na pařezy (crafts.md – Uhlíř, obnova lesa)
      return t.kind === 'trees' ? planting(ctx, t.ids) : none;
    case 'domestic':
      return domestic(ctx);
    case 'trade':
      // nosiči výpravy k sousedovi po zemské stezce (trade.md); nákup u souseda bez stezky jde
      // krajinou rovně ke kraji mapy (crafts.md – Nákup u sousedů)
      if (t.kind === 'edge') return porters(ctx, null, [ctx.center, t]);
      return t.kind === 'trail' ? porters(ctx, t.id) : none;
    case 'haul': {
      // honák a nakladač s vozem (wagons.md – Vůz): nakladač u svozu jako nosiči snopů, sekáči
      // na louce a dřevorubci u stromů; honák jde s vozem (kreslí ho cart-renderer.ts – fáze 3);
      // s uhlím a vodou (Co vozy vozí) jde posádka s vozem – nakladače nekreslí; s osivem stojí
      // nakladač na poli jako nosiči; u vozu s kamenem z lomu nakládá odnášeč lámání
      // (villager-plan-quarry.ts – `quarryPhases`)
      const crew =
        share.job === 'charcoal' || share.job === 'water' || share.job === 'stone'
          ? none
          : t.kind === 'field'
            ? carriers(ctx, share, t.id)
            : t.kind === 'meadow'
              ? meadowRows(ctx, t.cells, count)
              : t.kind === 'trees'
                ? felling(ctx, t.ids, false)
                : none;
      const key = targetKey(t);
      const drovers = (ctx.village.carts ?? []).filter(
        (c) =>
          c.job?.activity === 'haul' &&
          (c.route?.length ?? 0) >= 2 &&
          targetKey(c.job.target) === key,
      ).length;
      return drovers > 0 ? (i, who) => (i < drovers ? null : crew(i, who)) : crew;
    }
    case 'quarry':
      // lámání a nošení kamene u lomu (fortifications.md – Kámen) – postavy dává `quarryFigures`
      return none;
    case 'ore':
      // kovář a synové od 14 let kopou rudu u jámy na rudišti (crafts.md – Uhlí a ruda kováře)
      return t.kind === 'ore' ? oreDiggers(ctx, t) : none;
    case 'clay':
      // hrnčíř a synové od 14 let kopou hlínu u jámy na hliništi (crafts.md – Hlína hrnčíře)
      return t.kind === 'clay' ? oreDiggers(ctx, t) : none;
    case 'grain-pit':
      // vesničané kopou obilnou jámu, nosí do ní zrno a pečetí ji (production-chains.md – Obilné
      // jámy) – kolem hrdla
      return t.kind === 'grain-pit' ? grainPitWorkers(ctx, t) : none;
    case 'fetch':
      // nošení uhlí a rudy v koších jde jako provoz na cestách (`smithFetchFigures`)
      return none;
    case 'idle':
      return idlers(ctx);
  }
}

// Rozcestník: původní veřejné exporty přesunuté do podmodulů villager-plan-*.
export {
  CLOTH_COLORS,
  FIGURE_SCALE,
  LEADER_AGE,
  MAX_ELDERS,
  MAX_WORKERS,
} from './villager-plan-types';
export type {
  DraftCrew,
  DraftCrews,
  FigureSexes,
  HairLook,
  PlannedVillager,
  VillagerGround,
  VillagerLook,
  VillagerPaths,
  VillagerPlanOptions,
} from './villager-plan-types';
export { houseBox, plotBox, siteBox, walkRoute } from './villager-plan-geometry';
export {
  crewSplit,
  elderCount,
  figureCounts,
  figureSexes,
  herderKinds,
  shareCounts,
  womenChance,
} from './villager-plan-cast';
export {
  MAX_FUNERAL_FIGURES_TOTAL,
  MAX_WEDDING_FIGURES_TOTAL,
  planFunerals,
  planWeddings,
} from './villager-plan-events';

// ——— Napadená ves (war.md – Ve scéně): útěk k lesu a odehnané stádo ———

/** Kdo utíká: dům, druh postavy a jestli nese zásoby (dospělý 25 kg, dítě 10 kg – `fleeParty`). */
export interface FleeingPerson {
  id: number;
  home: { x: number; z: number };
  kind: 'man' | 'woman';
  /** Dítě – menší postava. */
  child: boolean;
  carries: boolean;
}

/** Útěk jednoho člověka: od domu k okraji lesa, tempo a klip (s nůší zásob `carry`). */
export interface FleeWalk {
  id: number;
  kind: 'man' | 'woman';
  child: boolean;
  from: { x: number; z: number };
  to: { x: number; z: number };
  /** Odchod (s od začátku útěku) – lidé vycházejí jeden po druhém. */
  startS: number;
  speed: number;
  clip: 'carry' | 'walk';
}

/** Tempo útěku (m/s) – svižná chůze, s nůší pomaleji (návrh Clauda). */
export const FLEE_M_S = { light: 1.7, carrying: 1.35 } as const;
/** Rozptyl lidí u dveří lesa (m) – mizí u okraje lesa, ne v louce před ním (návrh Clauda). */
const FLEE_SPREAD_M = 3;
/** Odstup odchodů z domů (s). */
const FLEE_STAGGER_S = 0.8;

/**
 * Útěk vsi k lesu při včasném varování (war.md – Napadená ves; jádro – `fleeParty`,
 * `nearestForest`): každý jde od svého domu k okraji lesa `forest`, kdo nese zásoby, s nůší.
 * Cíle se rozprostřou kolem okraje lesa podle pořadí (stejný vstup = stejný plán).
 */
export function planFlight(
  people: readonly FleeingPerson[],
  forest: { x: number; z: number },
): FleeWalk[] {
  return people.map((p, i) => {
    const a = i * 2.399963;
    const r = FLEE_SPREAD_M * Math.sqrt((i + 1) / Math.max(1, people.length));
    return {
      id: p.id,
      kind: p.kind,
      child: p.child,
      from: { x: p.home.x, z: p.home.z },
      to: { x: forest.x + r * Math.cos(a), z: forest.z + r * Math.sin(a) },
      startS: i * FLEE_STAGGER_S,
      speed: p.carries ? FLEE_M_S.carrying : FLEE_M_S.light,
      clip: p.carries ? 'carry' : 'walk',
    };
  });
}

/**
 * Poloha na útěku v čase `t` (s od začátku útěku): u domu, na cestě, nebo – po doběhnutí k lesu –
 * `gone` (člověk zmizel v lese, scéna ho nekreslí; hustým lesem se nejde, war.md – Ve scéně).
 */
export function fleeWalkAt(
  walk: FleeWalk,
  t: number,
): { x: number; z: number; hx: number; hz: number; moving: boolean; gone: boolean } {
  const dx = walk.to.x - walk.from.x;
  const dz = walk.to.z - walk.from.z;
  const length = Math.hypot(dx, dz) || 1;
  const done = Math.min(1, Math.max(0, ((t - walk.startS) * walk.speed) / length));
  return {
    x: walk.from.x + dx * done,
    z: walk.from.z + dz * done,
    hx: dx / length,
    hz: dz / length,
    moving: done > 0 && done < 1,
    gone: done >= 1,
  };
}

/** Rozestup kusů odehnaného stáda za vojskem (m) – návrh Clauda. */
export const DRIVEN_HERD_M = { behind: 6, spacing: 2.4 } as const;

/**
 * Odehnané stádo jde s vojskem (war.md – Napadená ves): kusy v hloučku za skupinou ve směru
 * chůze `heading` – řady po třech, každá o rozestup dál.
 */
export function drivenHerd(
  lead: { x: number; z: number },
  heading: { x: number; z: number },
  count: number,
): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 3);
    const side = ((i % 3) - 1) * DRIVEN_HERD_M.spacing + (row % 2 ? DRIVEN_HERD_M.spacing / 2 : 0);
    const back = DRIVEN_HERD_M.behind + row * DRIVEN_HERD_M.spacing;
    out.push({
      x: lead.x - heading.x * back + heading.z * side,
      z: lead.z - heading.z * back - heading.x * side,
    });
  }
  return out;
}
