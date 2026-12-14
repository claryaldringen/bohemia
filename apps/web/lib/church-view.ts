// Kostely pro scénu a panel (churches.md – Scéna, Stavba): typy odvozené z jádra, bez vlastních
// rozměrů a čísel.
import {
  churchBlocked,
  churchCapacity,
  churchCoverage,
  churchProgress,
  churchRoofCost,
  churchRoofLogs,
  churchRoofProblem,
  churchRoofed,
  burnChurchBlock,
  churchTypesFor,
  churchWorkProgress,
  churchyardGraves,
  type Church,
  type ChurchDims,
  type ChurchSite,
  type ChurchType,
  type ChurchWork,
  type MasonCraft,
  type MasonrySite,
  type MasonryCircle,
  type Position,
  LIME,
  playerChurchStartProblem,
  type VillageState,
} from '@bohemia/game';

/** Postup stavby po fázích, 0–1 (základy, zdi, střecha, výzdoba). */
export interface SceneChurchProgress {
  foundation: number;
  walls: number;
  roof: number;
  decor: number;
}

/** Kostel ke kreslení – hotový i staveniště. */
export interface SceneChurch {
  id: number;
  type: ChurchType;
  dims: ChurchDims;
  /** Střed hlavní lodi; `rotation` = směr osy vstup → kněžiště. */
  position: Position;
  progress: SceneChurchProgress;
  /** Omítnutý (výzdoba hotová); jinak holý kámen. */
  decorated: boolean;
  /** Střecha hotová – kostel slouží (je ve `VillageState.churches`). */
  built: boolean;
  /** Kněz je ve vsi (jen dostavěný kostel) – svatby křesťanů se konají u kostela s knězem. */
  priest: boolean;
  /** Kněz kostela (id osoby) – postava před vchodem (villager-plan-priest.ts); bez kněze chybí. */
  priestId?: number;
  /** Obsazené hroby na hřbitůvku (kreslí se jako mohyly s křížem). */
  graves: number;
  /**
   * Střecha vyhořela (`Church.roofBurnedDay` – zapálil ji nepřítel; plán 2026-12-10-church-attack,
   * Úloha 10): stojí jen zdi, kostel neslouží. Chybí – střecha je.
   */
  roofBurned?: true;
  /**
   * Den, kdy se střecha zřítila (`Church.roofBurnedDay`) – v ten den dohořívá mezi zdmi (plán
   * 2026-12-10-church-attack, Úloha 12 – church-fire.ts); jen s `roofBurned`.
   */
  roofBurnedDay?: number;
  /**
   * Výprava střechu zapálila v tento herní den a ves se to ještě nedozvěděla (`church-fire` až
   * další den) – scéna ukáže plameny na střeše hned (`withWrecks` z `journeyWrecks`; Úloha 12).
   * Jinak chybí.
   */
  roofFire?: number;
  /** Staveniště: pec, vápenná jáma a písník; po dostavění chybí. */
  site?: SceneChurchSite;
}

/** Staveniště kostela ve scéně – vápenná pec, jáma s vápnem, písník a hromady (churches.md – Stavba). */
export interface SceneChurchSite {
  kiln: { x: number; z: number };
  sandPit: { x: number; z: number };
  /** Vypálené vápno (t) – bílá hladina v jámě, když je > 0. */
  limeT: number;
  /** Pec hoří (dávka se pálí) – žhavý oheň a kouř. */
  burning: boolean;
  /** Pec už stojí (stavba pece hotová) – dřív je jen výkop. */
  kilnBuilt: boolean;
  /** Hromady kamene a písku u staveniště – podíl hotové práce 0–1 (lámání, kopání). */
  stone: number;
  sand: number;
  /** Lom, odkud se láme kámen a vápenec (id skalního výchozu – `SceneVillage.quarries`). */
  quarryId: number;
}

const DONE: SceneChurchProgress = { foundation: 1, walls: 1, roof: 1, decor: 1 };

/** Postup po tisícinách – scéna kostel přestaví jen při viditelné změně. */
const thousandths = (n: number): number => Math.round(n * 1000) / 1000;

/** Dostavěný kostel vsi pro scénu: vše hotové, omítnutý podle `decoratedDay`. */
export function sceneChurchOf(church: Church): SceneChurch {
  const decorated = church.decoratedDay !== undefined;
  return {
    id: church.id,
    type: church.type,
    dims: church.dims,
    position: church.position,
    progress: { ...DONE, decor: decorated ? 1 : 0 },
    decorated,
    built: true,
    priest: church.priestId !== undefined,
    ...(church.priestId !== undefined ? { priestId: church.priestId } : {}),
    graves: church.graves?.length ?? 0,
    ...sceneRoofBurnedOf(church),
  };
}

/** Vyhořelá střecha (`roofBurnedDay`) pro scénu a panel; se střechou nic. */
function roofBurnedOf(church: Pick<Church, 'roofBurnedDay'>): { roofBurned?: true } {
  return churchRoofed(church) ? {} : { roofBurned: true };
}

/** Vyhořelá střecha pro scénu – i den zřícení (`roofBurnedDay`, plameny mezi zdmi). */
function sceneRoofBurnedOf(
  church: Pick<Church, 'roofBurnedDay'>,
): Pick<SceneChurch, 'roofBurned' | 'roofBurnedDay'> {
  return church.roofBurnedDay === undefined || churchRoofed(church)
    ? {}
    : { roofBurned: true, roofBurnedDay: church.roofBurnedDay };
}

/**
 * Pec, vápenná jáma, písník a hromady zděné stavby huti pro scénu (kostel i kamenný dvorec) –
 * `work` je postup po druzích práce (`churchWorkProgress`, `masonryWorkProgress`).
 */
export function sceneMasonrySiteOf(
  site: MasonrySite,
  work: Pick<Record<ChurchWork, number>, 'quarry' | 'sand'>,
): SceneChurchSite {
  return {
    kiln: { x: site.kiln.x, z: site.kiln.z },
    sandPit: { x: site.sandPit.x, z: site.sandPit.z },
    limeT: thousandths(site.limeT),
    burning: site.burnUntilDay !== undefined,
    kilnBuilt: site.kilnDone >= LIME.kilnBuildManDays,
    stone: thousandths(work.quarry),
    sand: thousandths(work.sand),
    quarryId: site.quarryId,
  };
}

/** Staveniště kostela pro scénu – postup z hotové práce (`churchProgress`). */
export function sceneChurchSiteOf(id: number, site: ChurchSite, position: Position): SceneChurch {
  const p = churchProgress(site);
  const w = churchWorkProgress(site);
  return {
    id,
    type: site.type,
    dims: site.dims,
    position,
    progress: {
      foundation: thousandths(p.foundation),
      walls: thousandths(p.walls),
      roof: thousandths(p.roof),
      decor: thousandths(p.decor),
    },
    decorated: false,
    built: false,
    priest: false,
    graves: 0,
    site: sceneMasonrySiteOf(site, w),
  };
}

/** Staveniště kostelů vsi (stavba, výzdoba po střeše i nová střecha vyhořelého kostela). */
function churchSites(
  state: Pick<VillageState, 'constructions'>,
): { id: number; site: ChurchSite; position: Position }[] {
  return state.constructions.flatMap((c) =>
    c.kind === 'church' && c.church && c.position
      ? [{ id: c.id, site: c.church, position: c.position }]
      : [],
  );
}

/**
 * Kostely vsi pro scénu: staveniště podle postupu a dostavěné kostely (po střeše má kostel stejné
 * id jako staveniště výzdoby – kreslí se jednou, podle staveniště). Ves bez kostela – prázdný seznam.
 */
export function sceneChurches(
  state: Pick<VillageState, 'churches' | 'constructions'>,
): SceneChurch[] {
  // nová střecha vyhořelého kostela se kreslí jako kostel (vyhořelý, dokud není hotová) – zdi
  // stojí a pec, jáma ani písník u ní nejsou
  const sites = churchSites(state).filter((s) => !s.site.roofOnly);
  const siteIds = new Set(sites.map((s) => s.id));
  return [
    ...(state.churches ?? []).filter((c) => !siteIds.has(c.id)).map(sceneChurchOf),
    ...sites.map((s) => {
      const scene = sceneChurchSiteOf(s.id, s.site, s.position);
      const done = (state.churches ?? []).find((c) => c.id === s.id);
      if (!done) return scene;
      // střecha hotová, běží jen výzdoba: pec a jámy zmizely, kostel slouží (hroby, kněz)
      const rest: SceneChurch = { ...scene };
      delete rest.site;
      return {
        ...rest,
        built: true,
        priest: done.priestId !== undefined,
        ...(done.priestId !== undefined ? { priestId: done.priestId } : {}),
        graves: done.graves?.length ?? 0,
        ...sceneRoofBurnedOf(done),
      };
    }),
  ];
}

/** Kostel nebo staveniště kostela pro panel výběru (churches.md – Stavba, Co kostel dává). */
export interface VillageChurch {
  /** Id kostela = id stavby (vybírá se podle něj – `{ kind: 'church', id }`). */
  id: number;
  type: ChurchType;
  dims: ChurchDims;
  /** Střecha hotová – kostel slouží (je ve `VillageState.churches`). */
  built: boolean;
  /** Výzdoba hotová. */
  decorated: boolean;
  /** Staveniště ještě běží (stavba, výzdoba po střeše, nebo nová střecha vyhořelého kostela). */
  site?: {
    /** Postup po druzích práce 0–1 (`churchWorkProgress`, po tisícinách). */
    work: Record<ChurchWork, number>;
    /** Obor, jehož mistr chybí – práce stojí (`churchBlocked`); bez údaje se staví. */
    blocked?: MasonCraft;
    /** Staví se jen nová střecha vyhořelého kostela (`ChurchSite.roofOnly`) – jiná práce není. */
    roofOnly?: true;
  };
  /** Kolik lidí se do lodí vejde (`churchCapacity`). */
  capacity: number;
  /** Pokrytí vsi kostely s knězem 0–1 (`churchCoverage`, po procentech) – celé vsi, ne jen tohoto kostela. */
  coverage: number;
  /** Hroby na hřbitůvku – obsazené a celkem (`churchyardGraves`). */
  graves: { used: number; total: number };
  /** Kněz kostela – je (true), nebo na cestě / chybí (false); jen dostavěný kostel. */
  priest?: boolean;
  /** Střecha vyhořela – kostel neslouží (`roofBurnedDay`); chybí – střecha je. */
  roofBurned?: true;
  /**
   * Tlačítko Postavit střechu (plán 2026-12-10-church-attack, Otázka 5): vyhořelý kostel, na kterém
   * se nová střecha ještě nestaví – práce krovu a střechy (čd, bez kácení), klády na krov
   * (`churchRoofCost`) a proč nejde začít (`churchRoofProblem` jako na serveru; null = jde).
   */
  newRoof?: { manDays: number; logs: number; blocked: string | null };
  /**
   * Tlačítko Zapálit (demolition.md – Rozebrat a Zapálit): kostel se střechou – proč ho teď nejde
   * zapálit (`burnChurchBlock`; null = jde); vyhořelý kostel a staveniště nic.
   */
  burn?: { blocked: string | null };
}

/** Cena a důvod nové střechy vyhořelého kostela pro panel; kostel se střechou či stavěnou střechou nic. */
function newRoofOf(
  state: VillageState,
  church: Church,
  site: ChurchSite | undefined,
): Pick<VillageChurch, 'newRoof'> {
  if (churchRoofed(church) || site?.roofOnly) return {};
  const cost = churchRoofCost(church.type, church.dims);
  return {
    newRoof: {
      manDays: cost.work.roof,
      logs: churchRoofLogs(church.type, church.dims),
      blocked: churchRoofProblem(state, church.id),
    },
  };
}

/** Kostely a staveniště kostelů pro panel výběru; ves bez kostela bez údaje. */
export function churchesOf(state: VillageState): { churches?: VillageChurch[] } {
  const sites = churchSites(state);
  const finished = state.churches ?? [];
  if (sites.length === 0 && finished.length === 0) return {};
  const byId = new Map(finished.map((c) => [c.id, c]));
  const ids = [...new Set([...finished.map((c) => c.id), ...sites.map((s) => s.id)])];
  const churches = ids.map((id): VillageChurch => {
    const church = byId.get(id);
    const site = sites.find((s) => s.id === id)?.site;
    const type = (church ?? site)!.type;
    const dims = (church ?? site)!.dims;
    const blocked = site ? churchBlocked(state, site) : null;
    const work = site ? churchWorkProgress(site) : null;
    return {
      id,
      type,
      dims,
      built: church !== undefined,
      decorated: church?.decoratedDay !== undefined,
      ...(site && work
        ? {
            site: {
              work: Object.fromEntries(
                Object.entries(work).map(([k, v]) => [k, thousandths(v)]),
              ) as Record<ChurchWork, number>,
              ...(blocked ? { blocked } : {}),
              ...(site.roofOnly ? { roofOnly: true as const } : {}),
            },
          }
        : {}),
      capacity: churchCapacity(type, dims),
      coverage: Math.round(churchCoverage(state).coverage * 100) / 100,
      graves: { used: church?.graves?.length ?? 0, total: churchyardGraves(type, dims) },
      ...(church ? { priest: church.priestId !== undefined } : {}),
      ...(church ? roofBurnedOf(church) : {}),
      ...(church ? newRoofOf(state, church, site) : {}),
      ...(church && churchRoofed(church)
        ? { burn: { blocked: burnChurchBlock(state, church.id) } }
        : {}),
    };
  });
  return { churches };
}

/** Kostel v nabídce staveb – malý a velký typ okruhu huti (churches.md – Typy podle okruhu huti). */
export type ChurchBuildKind = 'church-small' | 'church-large';

/** Malý a velký kostel nabídky staveb: typ podle okruhu huti a proč nejde začít (null = jde). */
export interface ChurchBuildChoice {
  kind: ChurchBuildKind;
  type: ChurchType;
  blocked: string | null;
}

/**
 * Kostely do nabídky staveb (jen pokřtěný rod, jinak žádné): typy okruhu huti (bez huti okruh `fallback` – tlačítka jen zašedlá
 * s důvodem `CHURCH_NO_LODGE`), důvod z `playerChurchStartProblem` jako na serveru.
 */
export function churchBuildChoices(
  state: Pick<VillageState, 'people' | 'lodge' | 'quarries' | 'faith'>,
  fallback: MasonryCircle = 'adriatic',
): ChurchBuildChoice[] {
  // dokud rod nepřijal křesťanství, tlačítka kostela v nabídce vůbec nejsou (Martin 14. 11. 2026)
  if (state.faith?.rodBaptizedDay === undefined) return [];
  const [small, large] = churchTypesFor(state.lodge?.circle ?? fallback);
  return [
    { kind: 'church-small', type: small, blocked: playerChurchStartProblem(state, small) },
    { kind: 'church-large', type: large, blocked: playerChurchStartProblem(state, large) },
  ];
}
