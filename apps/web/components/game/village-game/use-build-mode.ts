'use client';

import { useEffect, useState, type RefObject } from 'react';
import {
  BRIDGE_TURN_MAX_DEG,
  NOT_YET_KNOWN,
  FORTIFICATIONS,
  clampChurchDims,
  isManorType,
  type ChurchDims,
  type ChurchType,
  type BuildableDwellingType,
  type Landscape,
  type SquareGrid,
  type TileCell,
} from '@bohemia/game';
import {
  placeCemetery,
  placeChurch,
  placeField,
  placeFortification,
  placeOrchard,
  placeVineyard,
  placePen,
  rerouteFortificationSection,
  fillFortificationGateGap,
} from '@/app/game/actions';
import type { Placement } from '@/hooks/use-placement';
import {
  BRIDGE_TURN_STEP_DEG,
  CHURCH_TYPE_NAMES,
  CRAFT_VARIANTS,
  DWELLING_VARIANTS,
  SACRED_VARIANTS,
  buildItem,
  churchIcon,
  fortLineFlipped,
  fortVariantKind,
  penVariantSpecies,
  workshopChoice,
  type WebBuildKind,
} from '@/lib/build-items';
import { holdReload } from '@/lib/build-reload';
import { recallChurchDims, rememberChurchDims } from '@/lib/church-placement';
import { checkWithDesecration, squaresWithDesecration } from '@/lib/desecration-warning';
import { fortLineBend } from '@/lib/fort-bend';
import {
  fortGapNear,
  fortGateGapPreview,
  fortReroutePreview,
  type FortGap,
} from '@/lib/fort-reroute';
import { structureGridAt } from '@/lib/scene/field-cells';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { wholeTarget, type VillageTarget } from '@/lib/scene/village-picking';
import type { PlacementMode, PlacementResult } from '@/lib/scene/village-types';
import {
  FOUNDING_MANOR_OPTION,
  dwellingHubOption,
  sacredHubOption,
  bridgeHubOption,
  craftHubOption,
  knownBuildOptions,
  isBuildAffordable,
  type BuildOption,
  type SceneVillage,
  type VillageView,
} from '@/lib/village-view';
import { rightDeniedReason } from '../hud/rights';
import { extendsSelectedPen, squareStructures } from './scene-village';
import type { PendingSites } from './use-pending-sites';
import type { ActionResult } from './village-data';

/**
 * Kostely v nabídce staveb (churches.md – Typy podle okruhu huti): malý a velký typ okruhu huti
 * s ikonou a názvem typu; nejde-li začít (bez huti, bez lomu), zašedlé s důvodem v popisku.
 */
function churchOptions(view: VillageView): Partial<Record<WebBuildKind, BuildOption>> {
  return Object.fromEntries(
    (view.churchBuild ?? []).map((c) => [
      c.kind,
      {
        laborManDays: 0,
        perHa: false,
        perSquare: false,
        upfront: [],
        blocked: c.blocked,
        affordable: c.blocked === null,
        look: { icon: churchIcon(c.type), name: CHURCH_TYPE_NAMES[c.type] },
      } satisfies BuildOption,
    ]),
  );
}

/**
 * Mosty v nabídce staveb (bridges.md; Martin 5. 12. 2026): dřevěný (`build.bridge`, novinka `woodenBridge`) a kamenný
 * (novinka, huť a lom – `VillageView.stoneBridgeBlocked`). Cena není pevná – práce a dřevo
 * podle délky jsou u kurzoru, proto tlačítko cenu nemá a jde, dokud nic nebrání (`blocked`).
 */
function bridgeOptions(view: VillageView): Partial<Record<WebBuildKind, BuildOption>> {
  const option = (blocked: string | null): BuildOption => ({
    laborManDays: 0,
    perHa: false,
    perSquare: false,
    upfront: [],
    blocked,
    affordable: blocked === null,
  });
  // most, který ves nezná, se neukazuje vůbec (Martin 5. 12. 2026); s oběma je z mostů
  // rozcestník, se známým jediným je ten most tlačítko sám
  const woodKnown = view.build.bridge.blocked !== NOT_YET_KNOWN;
  const wood = option(view.build.bridge.blocked);
  const stone = option(view.stoneBridgeBlocked ?? null);
  if (!view.stoneBridgeKnown) return woodKnown ? { bridge: wood } : {};
  if (!woodKnown) return { 'stone-bridge': stone };
  return {
    'bridge-hub': bridgeHubOption({ bridge: wood, 'stone-bridge': stone }),
    bridge: wood,
    'stone-bridge': stone,
  };
}

/** Přidá rozcestník posvátných míst, má-li ves aspoň jedno posvátné místo k nabídnutí. */
function withSacredHub(
  all: Partial<Record<WebBuildKind, BuildOption | null>>,
  baptized: boolean,
): Partial<Record<WebBuildKind, BuildOption | null>> {
  // po křtu rodu už modla ani svatyně v nabídce nejsou (christianity.md – Co křest rodu umožní)
  const options: Partial<Record<WebBuildKind, BuildOption | null>> = { ...all };
  if (baptized) {
    delete options.idol;
    delete options.shrine;
  }
  const offered = SACRED_VARIANTS.some((v) => options[v.id as WebBuildKind]);
  return offered ? { ...options, 'sacred-hub': sacredHubOption(options) } : options;
}

/**
 * Přidá rozcestník Řemesla (Martin 10. 12. 2026), nabízí-li ves aspoň jednu řemeslnou dílnu
 * (neznámá – mincovna před novinkou – v nabídce není).
 */
function withCraftHub(
  options: Partial<Record<WebBuildKind, BuildOption | null>>,
): Partial<Record<WebBuildKind, BuildOption | null>> {
  const crafts = CRAFT_VARIANTS.map((v) => v.id).filter((id) => id in options);
  return crafts.length > 0 ? { ...options, 'craft-hub': craftHubOption(options, crafts) } : options;
}

/** Typ kostela tlačítka nabídky (malý / velký okruhu huti); null – ves kostel nenabízí. */
function churchTypeOf(view: VillageView | null, kind: WebBuildKind): ChurchType | null {
  return view?.churchBuild?.find((c) => c.kind === kind)?.type ?? null;
}

/**
 * Server action staveb malovaných po čtvercích podle druhu (obydlí jdou přes `placeDwelling`).
 * Nová stavba po čtvercích = nový řádek tady a záznam v `lib/build-items.ts`.
 */
const SUBMIT_SQUARES: Partial<
  Record<
    WebBuildKind,
    (
      villageId: string,
      cells: TileCell[],
      grid?: SquareGrid,
      variant?: string,
    ) => Promise<ActionResult>
  >
> = {
  // všechny i v natočené mřížce (fields.md – Natočené stavby)
  field: (villageId, cells, grid) => placeField({ villageId, cells, ...(grid ? { grid } : {}) }),
  cemetery: (villageId, cells, grid) =>
    placeCemetery({ villageId, cells, ...(grid ? { grid } : {}) }),
  orchard: (villageId, cells, grid) =>
    placeOrchard({ villageId, cells, ...(grid ? { grid } : {}) }),
  vineyard: (villageId, cells, grid) =>
    placeVineyard({ villageId, cells, ...(grid ? { grid } : {}) }),
  // ohrada podle druhu (oxen.md – Ohrady podle druhu): druh z rozcestníku mřížky staveb
  pen: (villageId, cells, grid, variant) =>
    placePen({
      villageId,
      cells,
      species: penVariantSpecies(variant),
      ...(grid ? { grid } : {}),
    }),
};

/** Kostel v panelu rozměrů, než se umístí (typ, rozměry s cenou). */
export interface ChurchDraft {
  kind: WebBuildKind;
  type: ChurchType;
  dims: ChurchDims;
}

export interface BuildMode {
  /** Kostel v panelu rozměrů (null = panel je zavřený). */
  churchDraft: ChurchDraft | null;
  setChurchDraftDims: (dims: ChurchDims) => void;
  placeChurchDraft: () => void;
  closeChurchDraft: () => void;
  /** Co hráč umisťuje (tlačítko svítí v mřížce, dokud umisťování běží). */
  placingItem: WebBuildKind | null;
  /** Otevřený rozcestník mřížky staveb – stavba s druhy (ohrada, opevnění, Řemesla, druhy dílny). */
  buildGroup: WebBuildKind | null;
  setBuildGroup: (kind: WebBuildKind | null) => void;
  /** Nabídka staveb (mřížka i zkratky) – vymřelá a opuštěná ves nic nestaví. */
  options: Partial<Record<WebBuildKind, BuildOption | null>>;
  /** Vybraná ohrada koní: její rozšíření koně neplatí (horses.md – Koně se stavbou ohrady). */
  extendingVariant: 'horse' | null;
  /** Tlačítko nebo zkratka stavby – rozcestník druhů, nebo umisťování ve scéně. */
  startBuild: (kind: WebBuildKind, variant?: string) => void;
}

/**
 * Stavební režim (web-ui.md – Stavba, mřížka staveb): nabídka staveb, rozcestník druhů
 * a umisťování ve scéně podle druhu umístění (`buildItem(kind).placement`) – obydlí, pozemek,
 * dílna, posvátná stavba, lom, humno, stavby po čtvercích a obvod opevnění z bodů. Hráč staví,
 * kdy chce – zablokovat smí jen cena předem a práva seniorátu. Ve vymřelé vsi umisťování skončí.
 */
export function useBuildMode({
  scene,
  decoded,
  view,
  viewRef,
  villageError,
  placement,
  selected,
  setSelected,
  sceneVillageRef,
  foundingName,
  sites,
  runBuildAction,
}: {
  scene: LandscapeScene | null;
  decoded: Landscape;
  view: VillageView | null;
  viewRef: RefObject<VillageView | null>;
  villageError: string | null;
  placement: Placement;
  selected: VillageTarget | null;
  setSelected: (target: VillageTarget | null) => void;
  sceneVillageRef: RefObject<SceneVillage>;
  /** Vojvoda ještě nemá jméno – ves se nezakládá. */
  foundingName: boolean;
  sites: PendingSites;
  runBuildAction: (action: () => Promise<ActionResult>) => Promise<void>;
}): BuildMode {
  const [placingItem, setPlacingItem] = useState<WebBuildKind | null>(null);
  // kostel čeká v panelu rozměrů (před umisťováním)
  const [churchDraft, setChurchDraft] = useState<ChurchDraft | null>(null);
  // otevřený rozcestník mřížky staveb – stavba s druhy (ohrada – oxen.md, Ohrady podle druhu)
  const [buildGroup, setBuildGroup] = useState<WebBuildKind | null>(null);
  const { placementScene, placementVillage } = sites;
  const cancelPlacement = placement.cancel;

  // Umisťování stavby je rozdělaná akce – stránka se po nasazení uprostřed nenačte znovu.
  const placing = placingItem !== null || churchDraft !== null;
  useEffect(() => (placing ? holdReload() : undefined), [placing]);

  // Ves vymřela uprostřed umisťování – stavba už nejde, umisťování skončí.
  const extinct = Boolean(view?.extinct);
  useEffect(() => {
    if (extinct) cancelPlacement();
  }, [extinct, cancelPlacement]);

  // vybraná ohrada koní: její rozšíření koně neplatí (horses.md – Koně se stavbou ohrady)
  const extendingVariant = extendsSelectedPen(
    sceneVillageRef.current,
    selected && wholeTarget(selected),
    'horse',
  )
    ? 'horse'
    : null;

  // vymřelá a opuštěná ves nic nestaví – nabídka staveb je prázdná (i zkratky); lidé na cestě
  // po příjezdu umisťují první zemnici (migration.md – fáze 4)
  const options: Partial<Record<WebBuildKind, BuildOption | null>> = view
    ? view.extinct || view.abandoned
      ? {}
      : view.journey
        ? view.journey.arrived
          ? { manor: FOUNDING_MANOR_OPTION }
          : {}
        : // opevnění nemá pevnou cenu – cena je u kurzoru podle délky obvodu; kostel bez ceny
          // předem, jen typ okruhu huti a důvod, proč nejde (churches.md – Stavba)
          withCraftHub(
            withSacredHub(
              {
                // stavba, kterou ves ještě nezná (vinice, vypletený dům, mincovna…), v nabídce
                // staveb není (Martin 5. 12. 2026; discoveries.md, wine.md – Kdy víno přijde)
                ...knownBuildOptions(view.build),
                dwelling: dwellingHubOption(knownBuildOptions(view.build)),
                fortification: null,
                ...churchOptions(view),
                ...bridgeOptions(view),
              },
              (view.churchBuild ?? []).length > 0,
            ),
          )
    : villageError === null
      ? { manor: FOUNDING_MANOR_OPTION }
      : {};

  /** Umisťování obydlí: zemnice půdorysem u kurzoru, polozemnice na pozemku (políčku). */
  const dwellingMode = (type: BuildableDwellingType): PlacementMode => {
    const item = buildItem(type);
    if (item.placement === 'plot') {
      return {
        kind: 'plot',
        type,
        check: (plot) =>
          checkWithDesecration(placementScene(), (village) =>
            item.check(decoded, village, plot, viewRef.current?.woodLogs ?? 0),
          ),
      };
    }
    if (item.placement !== 'footprint') throw new Error(`${type} se neumisťuje jako obydlí.`);
    return {
      kind: 'dwelling',
      type,
      check: (position) =>
        checkWithDesecration(placementScene(), (village) =>
          item.check(decoded, village, position, viewRef.current?.woodLogs ?? 0),
        ),
    };
  };

  const startBuild = (requestedKind: WebBuildKind, requestedVariant?: string): void => {
    let kind = requestedKind;
    let variant = requestedVariant;
    // dokud se nepojmenuje vojvoda, ves se nezakládá – ani zkratkou, ani klikem mimo panel jména
    // při zakládání vsi je zemnice (zkratka Z) dvorec – hráč ji tam nestaví samostatně
    if (kind === 'zemnice' && 'manor' in options && (!view || view.journey)) kind = 'manor';
    if (!scene || foundingName || !(kind in options)) return;
    // seniorát: stavět v cizí vsi rodu smí jen senior (zkratka nesmí obejít zašedlé tlačítko)
    if (rightDeniedReason(view?.rights, 'build') !== null) return;
    // zkratka druhu obydlí (Z, X, 1) vybere druh v rozcestníku obydlí rovnou
    if (buildItem(kind).hubOf === 'dwelling') {
      variant = kind;
      kind = 'dwelling';
    }
    // zkratka 8 / 9 vybere druh mostu; bez rozcestníku (kamenný most ves nezná) je most tlačítko sám
    if (buildItem(kind).hubOf === 'bridge-hub' && 'bridge-hub' in options) {
      variant = kind;
      kind = 'bridge-hub';
    }
    // druh z rozcestníku posvátných míst a mostů spustí umisťování stavby rovnou; řemeslo
    // z rozcestníku Řemesla udělá totéž co jeho zkratka (staví, nebo otevře druhy dílny)
    if (
      (kind === 'sacred-hub' || kind === 'bridge-hub' || kind === 'craft-hub') &&
      variant !== undefined
    ) {
      kind = variant as WebBuildKind;
      variant = undefined;
      if (!(kind in options)) return;
    }
    if (kind === 'dwelling') {
      // druh, který ves nenabízí (první zemnice zakládá ves), nejde; s jediným druhem se rozcestník přeskočí
      const offered = DWELLING_VARIANTS.filter((v) => v.id in options);
      if (variant !== undefined && !offered.some((v) => v.id === variant)) return;
      if (variant === undefined && offered.length === 1) variant = offered[0]!.id;
    }
    const item = buildItem(kind);
    if (item.placement === 'workshop') {
      // rozcestník dílny je, až ves zná vypletenou dílnu; do té doby tlačítko i klávesa staví dnešní dílnu
      const choice = workshopChoice(item, options[kind], variant);
      if (choice.kind === 'denied') return;
      if (choice.kind === 'start') variant = choice.type;
    }
    // stavba s druhy je rozcestník: tlačítko i zkratka otevřou v mřížce druhy, znovu je zavřou
    if (
      (item.placement === 'squares' ||
        item.placement === 'fort-points' ||
        item.placement === 'dwellings' ||
        item.placement === 'sacred-hub' ||
        item.placement === 'bridge-hub' ||
        item.placement === 'craft-hub' ||
        item.placement === 'workshop') &&
      item.variants &&
      variant === undefined
    ) {
      if (buildGroup !== kind) placement.cancel();
      setBuildGroup(buildGroup === kind ? null : kind);
      return;
    }
    // roštová a komorová hradba, až je ves zná – zašedlé tlačítko druhu nejde obejít
    if (kind === 'fortification' && variant && view?.blockedFortVariants?.[variant]) {
      return;
    }
    setBuildGroup(null);
    const option = options[kind];
    // vybraný díl pole či čtverec sadu patří své stavbě (mřížka rozšíření)
    const chosen = selected && wholeTarget(selected);
    if (
      !isBuildAffordable(
        option,
        variant,
        extendsSelectedPen(sceneVillageRef.current, chosen, variant),
      )
    ) {
      return;
    }
    setSelected(null);
    setChurchDraft(null);
    setPlacingItem(kind);
    if (item.placement === 'fort-points') {
      // obvod z bodů (fortifications.md – Obvod): návrh hry u kurzoru, body upraví hráč; u mezery
      // od brány k bráně (zbořený úsek) návrh nového úseku s konci v branách (demolition.md –
      // Rozhodnutí, Martin 14. 11. 2026: „Když bude chtít hráč úsek postavit, prostě ho
      // standardně postaví“)
      const fortVariant = item.variants.find((v) => v.id === variant) ?? item.variants[0]!;
      const fortKind = fortVariantKind(fortVariant.id);
      let gap: FortGap | null = null;
      placement.start(
        {
          kind: 'fort-points',
          variant: fortVariant,
          bandM: FORTIFICATIONS.bandM[fortKind],
          get fixedEnds(): boolean {
            return gap !== null;
          },
          // otvor po zbořené bráně – jen konce otvoru (D45)
          get fixedRoute(): boolean {
            return gap?.gate === true;
          },
          // hradba přes šíji: místo obvodu jde kreslit otevřená čára (ne úsek od brány k bráně)
          get allowOpen(): boolean {
            return gap === null;
          },
          // čára se ohne kolem terénu, kde hradba stát nesmí (fortifications.md – Kreslení čáry)
          bend: (points, segment) =>
            gap === null
              ? fortLineBend(decoded, placementVillage(), points, segment, fortKind, {
                  // kontrola ve stejném pořadí bodů, v jakém čáru založí server
                  flipped: (line) =>
                    fortLineFlipped(
                      decoded,
                      placementVillage(),
                      line,
                      fortKind,
                      viewRef.current?.dayIndex,
                    ),
                })
              : null,
          propose: ([x, z]) => {
            gap = fortGapNear(sceneVillageRef.current?.forts ?? [], decoded, [x, z]);
            if (gap) return gap.proposal;
            return item.propose(
              decoded,
              placementVillage(),
              { x, z },
              fortVariant.id,
              sceneVillageRef.current?.grainPits,
            );
          },
          preview: (points, options) =>
            gap?.gate
              ? fortGateGapPreview(decoded, {
                  fort: gap.fort,
                  segment: gap.segment,
                  target: fortKind,
                  woodSupply: viewRef.current?.woodSupply ?? 0,
                  ...(viewRef.current?.stoneSupply
                    ? { stoneSupply: viewRef.current.stoneSupply }
                    : {}),
                })
              : gap
                ? fortReroutePreview(decoded, placementVillage(), points, {
                    fort: gap.fort,
                    segment: gap.segment,
                    target: fortKind,
                    day: viewRef.current?.dayIndex ?? 0,
                    woodSupply: viewRef.current?.woodSupply ?? 0,
                    ...(viewRef.current?.blockedFortVariants
                      ? { blocked: viewRef.current.blockedFortVariants }
                      : {}),
                    ...(viewRef.current?.stoneSupply
                      ? { stoneSupply: viewRef.current.stoneSupply }
                      : {}),
                  })
                : {
                    ...squaresWithDesecration(placementScene(), (village) =>
                      item.check(decoded, village, points, fortVariant.id, {
                        woodSupply: viewRef.current?.woodSupply ?? 0,
                        ...(viewRef.current?.stoneSupply
                          ? { stoneSupply: viewRef.current.stoneSupply }
                          : {}),
                        ...(options?.open ? { open: true } : {}),
                        ...(options?.quick ? { quick: true } : {}),
                        ...(viewRef.current ? { day: viewRef.current.dayIndex } : {}),
                      }),
                    ),
                    label: '',
                  },
        },
        (result) => {
          const villageId = viewRef.current?.id;
          if (result.kind !== 'fort-points' || !villageId) return;
          if (gap?.gate) {
            const { fort, segment } = gap;
            void runBuildAction(() =>
              fillFortificationGateGap({
                villageId,
                fortificationId: fort.id,
                segment,
                target: fortKind,
              }),
            );
            return;
          }
          if (gap && fortKind !== 'rampart') {
            const { fort, segment } = gap;
            void runBuildAction(() =>
              rerouteFortificationSection({
                villageId,
                fortificationId: fort.id,
                segment,
                points: result.points.slice(1, -1),
                target: fortKind,
              }),
            );
            return;
          }
          void runBuildAction(() =>
            placeFortification({
              villageId,
              points: result.points,
              kind: fortVariantKind(result.variant),
              // otevřená čára (hradba přes šíji) – stranu vnitřku určí server
              ...(result.open ? { open: true } : {}),
            }),
          );
        },
      );
      return;
    }
    if (item.placement === 'squares') {
      const submit = SUBMIT_SQUARES[kind];
      if (!submit) throw new Error(`Stavba ${kind} nemá server action.`);
      // vybraná stavba stejného druhu: malování začne v její mřížce (rozšíření); u ohrady jen
      // ohrada druhu vybraného v rozcestníku (oxen.md – Ohrady podle druhu)
      const structures = squareStructures(sceneVillageRef.current, kind, variant);
      const chosenId = chosen && chosen.kind === kind && 'id' in chosen ? chosen.id : null;
      const start = chosenId === null ? undefined : structures.find((s) => s.id === chosenId)?.grid;
      placement.start(
        {
          kind: 'squares',
          preview: (cells, grid, kindVariant) => ({
            ...squaresWithDesecration(placementScene(), (village) =>
              item.check(decoded, village, cells, grid, kindVariant, {
                woodSupply: viewRef.current?.woodSupply ?? 0,
              }),
            ),
            label: '',
          }),
          ...(item.variants ? { variants: item.variants, ...(variant ? { variant } : {}) } : {}),
          // ohrada a hřbitov leží v ploše staveb – náhled ukáže zásah do cest
          ...(kind === 'pen' || kind === 'cemetery' ? { blocks: kind } : {}),
          ...(item.rotatable
            ? {
                rotatable: true,
                gridAt: (x: number, z: number, kindVariant?: string) =>
                  structureGridAt(
                    squareStructures(sceneVillageRef.current, kind, kindVariant),
                    x,
                    z,
                  ),
                ...(start ? { grid: start } : {}),
              }
            : {}),
        },
        (result) => {
          const villageId = viewRef.current?.id;
          if (result.kind === 'squares' && villageId) {
            void runBuildAction(() => submit(villageId, result.cells, result.grid, result.variant));
          }
        },
      );
      return;
    }
    const onDwelling = (result: PlacementResult): void => {
      // dvorec hráč nestaví – vznikne přestavbou dvorce vsi (trade.md)
      if (result.kind === 'dwelling' && !isManorType(result.type)) {
        sites.buildDwelling(result.type, result.position, result.plot);
      }
    };
    if (item.placement === 'manor') {
      // založení vsi: dvorec – políčko domu a dvůr vedle něj, kontrola na serveru platí znovu
      placement.start(
        {
          kind: 'manor',
          check: (plot) =>
            checkWithDesecration(placementScene(), (village) =>
              item.check(
                decoded,
                village,
                plot,
                viewRef.current?.woodLogs ?? 0,
                viewRef.current?.journey ? undefined : viewRef.current?.build.manor?.dwellingType,
              ),
            ),
        },
        (result) => {
          if (result.kind === 'manor') sites.buildManor(result.position, result.plot);
        },
      );
      return;
    }
    if (item.placement === 'plot' || item.placement === 'footprint') {
      placement.start(dwellingMode(item.dwellingType), onDwelling);
      return;
    }
    if (item.placement === 'dwellings') {
      // druh z rozcestníku obydlí: umisťuje se jako samostatná stavba (`buildItem(variant)`)
      const type = DWELLING_VARIANTS.find((v) => v.id === variant)?.id;
      if (type) placement.start(dwellingMode(type), onDwelling);
      return;
    }
    // rozcestník sám nic neumisťuje
    if (
      item.placement === 'sacred-hub' ||
      item.placement === 'bridge-hub' ||
      item.placement === 'craft-hub'
    ) {
      return;
    }
    if (item.placement === 'workshop') {
      // vybraný druh dílny (rozcestník), jinak dnešní dílna
      const workshopType = (item.variants.find((v) => v.id === variant) ?? item.variants[0]!).id;
      placement.start(
        {
          kind: 'workshop',
          craft: item.craft,
          type: workshopType,
          check: (position) =>
            checkWithDesecration(placementScene(), (village) =>
              item.check(decoded, village, position, viewRef.current?.woodLogs ?? 0, workshopType),
            ),
        },
        (result) => {
          if (result.kind === 'workshop') {
            sites.buildWorkshop(result.craft, result.position, result.type);
          }
        },
      );
      return;
    }
    if (item.placement === 'sacred') {
      placement.start(
        {
          kind: 'sacred',
          type: item.sacredKind,
          check: (position) =>
            checkWithDesecration(placementScene(), (village) =>
              item.check(decoded, village, position),
            ),
        },
        (result) => {
          if (result.kind === 'sacred') sites.buildSacred(result.type, result.position);
        },
      );
      return;
    }
    if (item.placement === 'quarry') {
      placement.start(
        { kind: 'quarry', check: (position) => item.check(decoded, placementVillage(), position) },
        (result) => {
          if (result.kind === 'quarry') sites.buildQuarry(result.position);
        },
      );
      return;
    }
    if (item.placement === 'church') {
      // kostel: napřed panel rozměrů s cenou, teprve pak umisťování (churches.md – změna 16. 11. 2026)
      const type = churchTypeOf(view, item.kind);
      if (!type) return;
      placement.cancel();
      setChurchDraft({
        kind: item.kind,
        type,
        dims: recallChurchDims(viewRef.current?.id ?? null, type),
      });
      return;
    }
    if (item.placement === 'pier') {
      placement.start(
        {
          kind: 'pier',
          check: (position) =>
            checkWithDesecration(placementScene(), (village) =>
              item.check(decoded, village, position, viewRef.current?.woodLogs ?? 0),
            ),
        },
        (result) => {
          if (result.kind === 'pier') sites.buildPier(result.position);
        },
      );
      return;
    }
    if (item.placement === 'bridge') {
      placement.start(
        {
          kind: 'bridge',
          bridge: item.bridge,
          turnStepDeg: BRIDGE_TURN_STEP_DEG,
          turnMaxDeg: BRIDGE_TURN_MAX_DEG,
          check: (x, z, turnDeg) =>
            checkWithDesecration(placementScene(), (village) =>
              item.check(decoded, village, x, z, turnDeg, viewRef.current?.woodLogs ?? 0),
            ),
        },
        (result) => {
          if (result.kind === 'bridge') sites.buildBridge(result);
        },
      );
      return;
    }
    if (item.placement === 'threshing-floor') {
      placement.start(
        {
          kind: 'threshing-floor',
          check: (position) =>
            checkWithDesecration(placementScene(), (village) =>
              item.check(decoded, village, position, viewRef.current?.woodLogs ?? 0),
            ),
        },
        (result) => {
          if (result.kind === 'threshing-floor') sites.buildThreshingFloor(result.position);
        },
      );
      return;
    }
  };

  const setChurchDraftDims = (dims: ChurchDims): void => {
    setChurchDraft((draft) => {
      if (!draft) return draft;
      const next = clampChurchDims(draft.type, dims);
      const villageId = viewRef.current?.id;
      if (villageId !== undefined) rememberChurchDims(villageId, draft.type, next);
      return { ...draft, dims: next };
    });
  };

  /** Panel rozměrů → umisťování kostela s těmi rozměry (tah ve scéně jen natáčí). */
  const placeChurchDraft = (): void => {
    const draft = churchDraft;
    if (!draft) return;
    const item = buildItem(draft.kind);
    if (item.placement !== 'church') return;
    setChurchDraft(null);
    const { type, dims } = draft;
    placement.start(
      {
        kind: 'church',
        type,
        dims,
        check: (checkedDims, position) =>
          checkWithDesecration(placementScene(), (village) =>
            item.check(decoded, village, type, checkedDims, position),
          ),
      },
      (result) => {
        const villageId = viewRef.current?.id;
        if (result.kind === 'church' && villageId) {
          rememberChurchDims(villageId, result.type, result.dims);
          void runBuildAction(() =>
            placeChurch({
              villageId,
              type: result.type,
              dims: result.dims,
              position: result.position,
            }),
          );
        }
      },
    );
  };

  return {
    churchDraft,
    setChurchDraftDims,
    placeChurchDraft,
    closeChurchDraft: () => setChurchDraft(null),
    placingItem,
    buildGroup,
    setBuildGroup,
    options,
    extendingVariant,
    startBuild,
  };
}
