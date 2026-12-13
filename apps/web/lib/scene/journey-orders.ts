import type {
  CaptiveView,
  CaptureRef,
  Direction8,
  ExpeditionCommand,
  GridCell,
  JourneyOrder,
  MarchGrid,
  PersonRef,
  Pos,
} from '@bohemia/game';
import { GRID_STEPS, forestRegionAt } from '@bohemia/game';
import { CHURCH_GONE, HOUSE_FOREIGN, HOUSE_GONE } from '../journey-view';
import type { ChurchAim } from './church-aim';
import type { JourneyHit } from './scene-war';
import type { VillageTarget } from './village-picking';

// Rozkaz vybraným lidem z kliknutí do scény (expeditions.md – Výběr a skupina): pravé tlačítko na
// zem dá `go` (s mapou, kterou scéna ukazuje), u okraje mapy `cross` na souseda v tom směru
// (rohy úhlopříčně).
// Čistá logika bez Babylonu – scéna jen předá bod terénu.

/** Šířka okrajového pásu (m) – klik v něm míří přes okraj na sousední mapu. */
export const EDGE_BAND_M = 20;

/** Směr okraje, ve kterém bod leží (null = mimo okrajový pás); mapa je vystředěná v počátku. */
export function edgeDirection(point: Pos, mapSizeM: number): Direction8 | null {
  const half = mapSizeM / 2;
  const x = point.x >= half - EDGE_BAND_M ? 1 : point.x <= -half + EDGE_BAND_M ? -1 : 0;
  const y = point.z >= half - EDGE_BAND_M ? 1 : point.z <= -half + EDGE_BAND_M ? -1 : 0;
  for (const [direction, step] of Object.entries(GRID_STEPS) as [Direction8, GridCell][]) {
    if (step.x === x && step.y === y && (x !== 0 || y !== 0)) return direction;
  }
  return null;
}

/**
 * Rozkaz z pravého kliknutí: bez vybraných lidí nebo mimo terén null (pravé tlačítko pak ruší
 * výběr jako dosud); v okrajovém pásu `cross` na souseda políčka `cell`, jinak `go` na bod
 * na mapě `cell`.
 */
export function orderFromClick(input: {
  selected: boolean;
  point: Pos | null;
  mapSizeM: number;
  cell: GridCell;
}): JourneyOrder | null {
  if (!input.selected || input.point === null) return null;
  const direction = edgeDirection(input.point, input.mapSizeM);
  if (direction === null) {
    return {
      kind: 'go',
      pos: { x: input.point.x, z: input.point.z },
      cell: { x: input.cell.x, y: input.cell.y },
    };
  }
  const step = GRID_STEPS[direction];
  return { kind: 'cross', cell: { x: input.cell.x + step.x, y: input.cell.y + step.y } };
}

/**
 * Pravé tlačítko vybraných lidí nad hustým lesem (groups.md, řádky 44–46 – garrison v 0 A.D.;
 * Úloha 11 plánu 2026-12-08-captives-forest-herds): bod v hustém lese mřížky pochodu scény `grid`
 * (`forestRegionAt` – `LandscapeScene.marchGrid()`) mimo okrajový pás je Vejít do lesa na mapě
 * `cell` s místem kliknutí (dveře nejblíž kliknutí vybere server). Bez vybraných lidí (`people`),
 * mimo terén, mimo les nebo bez mřížky null – rozkaz jako dosud.
 */
export function forestEnter(input: {
  people: boolean;
  point: Pos | null;
  mapSizeM: number;
  cell: GridCell;
  grid: MarchGrid | null;
}): Extract<ExpeditionCommand, { kind: 'enter' }> | null {
  const { point, grid } = input;
  if (!input.people || point === null || grid === null) return null;
  if (edgeDirection(point, input.mapSizeM) !== null || forestRegionAt(grid, point) === null) {
    return null;
  }
  return {
    kind: 'enter',
    target: {
      kind: 'forest',
      cell: { x: input.cell.x, y: input.cell.y },
      pos: { x: point.x, z: point.z },
    },
  };
}

/** Co udělat s pravým kliknutím vybraných lidí. */
export type OrderClick =
  { kind: 'send'; order: JourneyOrder } | { kind: 'refuse'; text: string } | { kind: 'none' };

/**
 * Rozhodne o pravém kliknutí vybraných lidí (expeditions.md – Výběr a skupina: důvod u kurzoru):
 * mimo terén nebo dokud rozkaz čeká na odpověď (`sending` – dvojité pravé kliknutí nevyšle
 * dvakrát) nic; nemůže-li nikdo z vybraných (`refusal`, česky), ukáže se důvod u kurzoru a výběr
 * zůstává; jinak se rozkaz odešle.
 */
export function orderClick(input: {
  order: JourneyOrder | null;
  refusal: string | null;
  sending?: boolean;
}): OrderClick {
  if (input.order === null || input.sending === true) return { kind: 'none' };
  if (input.refusal !== null) return { kind: 'refuse', text: input.refusal };
  return { kind: 'send', order: input.order };
}

/** Cíl Útoku pro příkaz výpravy (`ExpeditionCommand` – `attack`). */
export type AttackTarget = Extract<ExpeditionCommand, { kind: 'attack' }>['target'];

/**
 * Cíl Útoku z člověka výpravy pod kurzorem (groups.md – Rozhodnutí Martina, body 2 a 15): pravé
 * tlačítko (`force` false) jen na skupinu rodu ve válce, tlačítko Útok (`force` true) na kohokoli
 * živého – i skupinu vlastního rodu z jiné vsi. Vlastní výprava vybraných (`ownJourneys`) a prázdno
 * cílem nejsou (null). Id člověka jen u vlastních lidí – cizí id hráč nezná. Vesničan v boji
 * nájezdu (`raidVillageId`) je Útok na jeho ves s ním jako cílem (řízení mužů v nájezdu), kupec
 * v boji přepadení (`caravanKey`) Útok na jeho karavanu (`caravanAttackTarget`). Vlastní zajatec
 * (`captive`) jen tlačítkem Útok – zabít; cizí zajatec cílem není.
 */
export function attackTarget(
  hit: JourneyHit | null,
  ownJourneys: readonly string[],
  force: boolean,
): AttackTarget | null {
  if (!hit) return null;
  // vlastní zajatec (groups.md, řádek 40): jen tlačítkem Útok – padne bez boje (Úloha 6 plánu
  // 2026-12-08-captives-forest-herds); pravé tlačítko na něj je „Jdi sem“
  if (hit.captive) {
    if (!hit.own || !force || hit.personId === null || !hit.villageId) return null;
    return { captive: { villageId: hit.villageId, personId: hit.personId } };
  }
  // kupec v boji přepadení (Úloha B14): Útok na jeho karavanu – jen tlačítkem Útok (karavana není rod)
  if (hit.caravanKey !== undefined) return force ? { caravanKey: hit.caravanKey } : null;
  // vesničan v boji nájezdu (řízení mužů v nájezdu): Útok na jeho ves s ním jako cílem
  if (hit.raidVillageId !== undefined) {
    if (hit.own || (!force && !hit.atWar)) return null;
    return {
      villageId: hit.raidVillageId,
      ...(hit.personId !== null ? { personId: hit.personId } : {}),
    };
  }
  if (ownJourneys.includes(hit.journeyId)) return null;
  if (!force && !hit.atWar) return null;
  return {
    journeyId: hit.journeyId,
    partyId: hit.partyId,
    ...(hit.personId !== null ? { personId: hit.personId } : {}),
  };
}

/**
 * Co ve scéně patří vsi – stavby, lidé a dobytek (klik na ně je Útok na ves – Úloha B4b). Kostel
 * tu zůstává kvůli staveništi: dostavěný kostel pod kurzorem je Útok na kostel (`churchAttackTarget`
 * dřív – plán 2026-12-10-church-attack, Úloha 11).
 */
const VILLAGE_KINDS: ReadonlySet<VillageTarget['kind']> = new Set<VillageTarget['kind']>([
  'dwelling',
  'kiln',
  'grain-pit',
  'threshing-floor',
  'fortification',
  'church',
  'cemetery',
  'pier',
  'person',
  'plough-team',
  'cart',
]);

/**
 * Cíl Útoku z vsi pod kurzorem (groups.md – body 1, 2 a 15; plán 2026-12-06-groups – Úloha B4b):
 * stavba, člověk nebo dobytek vsi mapy (`village` – ves scény a válka s jejím rodem) – pravé
 * tlačítko (`force` false) jen za války, tlačítko Útok na kteroukoli. Zvěř, jezdci výprav jiné vsi
 * a prázdno cílem nejsou; mapa bez vsi také ne. Rozkaz míří na ves na mapě vůdce – ověří server.
 */
export function villageAttackTarget(
  hit: VillageTarget | null,
  village: { villageId: string; atWar: boolean } | null,
  force: boolean,
): AttackTarget | null {
  if (!hit || !village || !VILLAGE_KINDS.has(hit.kind)) return null;
  if (hit.kind === 'person' && hit.villageId !== undefined) return null;
  if (!force && !village.atWar) return null;
  return { villageId: village.villageId };
}

/**
 * Cíl Útoku z karavany kupců pod kurzorem (groups.md – bod 24; plán 2026-12-06-groups – Úloha B14):
 * jen tlačítkem Útok (`force`) – karavana není rod, pravé tlačítko na ni zůstává „Jdi sem“. Klíč
 * karavany z `/api/travellers`; zda karavana na mapě vůdce ještě je, ověří server (`verifyCaravan`).
 */
export function caravanAttackTarget(key: string | null, force: boolean): AttackTarget | null {
  return key !== null && force ? { caravanKey: key } : null;
}

/**
 * Cíl Útoku z mostu pod kurzorem (bridges.md – Zničení ve válce; Martin 8. 12. 2026: „U mostu ať
 * přesekají pilíře“): most vsi scény (`village`) jen tlačítkem Útok (`force`) – pravé tlačítko na
 * most zůstává „Jdi sem“, přes most se chodí (návrh Clauda). Zda most stojí, je dřevěný a smí se na
 * něj, ověří server (`verifyBridge` – důvod u kurzoru, např. kamenný most).
 */
export function bridgeAttackTarget(
  hit: VillageTarget | null,
  village: { villageId: string } | null,
  force: boolean,
): AttackTarget | null {
  if (hit?.kind !== 'bridge' || !village || !force) return null;
  return { villageId: village.villageId, bridgeId: hit.id };
}

/**
 * Cíl Útoku z obydlí pod kurzorem (groups.md – řádek 58: nájezd na ves a útok na dům je totéž; i
 * dílna a dvorec): obydlí cizí vsi scény (`village`) je Útok na dům – tlačítkem Útok (`force`)
 * kdykoli (v míru nájezd začne válku), pravým tlačítkem za války (plán 2026-12-09-house-plunder –
 * Rozhodnutí plánu 11). Zda stavba stojí a smí se na ni, ověří server.
 */
export function buildingAttackTarget(
  hit: VillageTarget | null,
  village: { villageId: string; atWar: boolean } | null,
  force: boolean,
  burn = false,
): AttackTarget | null {
  if (hit?.kind !== 'dwelling' || !village) return null;
  if (!force && !village.atWar) return null;
  return { villageId: village.villageId, dwellingId: hit.id, ...(burn ? { burn: true } : {}) };
}

/**
 * Cíl Útoku z dřevěné stavby pod kurzorem (plán 2026-12-10-wooden-fire – Rozhodnutí 1; Martin
 * 10. 12. 2026: „Když dá hráč útok na palisádu, tak to znamená jen útok na určitý úsek“): úsek
 * opevnění (`fortification-section` – `segment` je první díl úseku), brána (`fortification-gate`)
 * a ohrada (`pen`) cizí vsi scény – tlačítkem Útok (`force`) kdykoli (v míru nájezd začne válku),
 * pravým tlačítkem za války, jako Útok na dům. Člověk, spřežení, vůz a obydlí před stavbou má
 * přednost sám (scéna je vybere dřív – `hit` je jeden cíl). Dvojklik na celé opevnění (`fortification`)
 * a humno zůstávají Útokem na ves. Modla a svatyně (`sacred` s druhem `type` z výběru paprskem;
 * Martin 10. 12. 2026: „Podetnout“ – Úloha 10 plánu) jsou cíl stavby, ne Útok na ves. Zda stavba stojí, smí se na
 * ni a dá se k ní dojít, ověří server (`verifyStructure` – důvod u kurzoru).
 */
export function structureAttackTarget(
  hit: VillageTarget | null,
  village: { villageId: string; atWar: boolean } | null,
  force: boolean,
): AttackTarget | null {
  if (!hit || !village || (!force && !village.atWar)) return null;
  const { villageId } = village;
  switch (hit.kind) {
    case 'fortification-section':
      return {
        villageId,
        structure: { structure: 'section', fortificationId: hit.id, segment: hit.segment },
      };
    case 'fortification-gate':
      return {
        villageId,
        structure: { structure: 'gate', fortificationId: hit.id, segment: hit.segment },
      };
    case 'pen':
      return { villageId, structure: { structure: 'pen', id: hit.id } };
    case 'sacred':
      return hit.type === undefined
        ? null
        : { villageId, structure: { structure: hit.type, id: hit.id } };
    default:
      return null;
  }
}

/**
 * Co stojí před kostelem a má přednost (scéna ho vybere dřív než kostel – postava, spřežení, vůz,
 * obydlí paprskem): klik na ně Útokem ani Vejít na kostel není.
 */
const BEFORE_CHURCH: ReadonlySet<VillageTarget['kind']> = new Set<VillageTarget['kind']>([
  'person',
  'plough-team',
  'cart',
  'dwelling',
]);

/**
 * Cíl Útoku z kostela pod kurzorem (groups.md – řádky 55–56; plán 2026-12-10-church-attack – Úloha
 * 11, Otázka 2): dostavěný kostel cizí vsi scény (`aim` – `LandscapeScene.churchAt`, paprsek
 * z kamery) – Útok se probije dveřmi, s Ctrl (`burn`) rovnou zapálí (plán Dobývání budov – Úloha
 * 10; kudy paprsek kostel trefil, se nerozlišuje).
 * Tlačítkem Útok (`force`) kdykoli (v míru nájezd začne válku), pravým tlačítkem za války – jako
 * Útok na dům. Člověk či dům před kostelem (`hit` – `BEFORE_CHURCH`) má přednost. Zda kostel stojí,
 * má střechu a jak se dá zapálit, ověří server (`verifyChurch` – důvod u kurzoru).
 */
export function churchAttackTarget(
  hit: VillageTarget | null,
  aim: ChurchAim | null,
  village: { villageId: string; atWar: boolean } | null,
  force: boolean,
  burn = false,
): AttackTarget | null {
  if (!aim || !village || (hit !== null && BEFORE_CHURCH.has(hit.kind))) return null;
  if (!force && !village.atWar) return null;
  return { villageId: village.villageId, churchId: aim.id, ...(burn ? { burn: true } : {}) };
}

/** Budovy cizích vsí k dispozici výpravě (`ExpeditionView.atHand`). */
export type AtHand = readonly { villageId: string; buildings: readonly CaptureRef[] }[];

/** Ves, ve které je budova `ref` k dispozici (první shoda); jinak null. */
function handVillage(atHand: AtHand | undefined, ref: CaptureRef): string | null {
  for (const entry of atHand ?? []) {
    const found = entry.buildings.some((b) =>
      ref.kind === 'dwelling'
        ? b.kind === 'dwelling' && b.dwellingId === ref.dwellingId
        : b.kind === 'church' && b.churchId === ref.churchId,
    );
    if (found) return entry.villageId;
  }
  return null;
}

/**
 * Pravé tlačítko vybraných lidí na kostel (groups.md, řádek 55 – garrison v 0 A.D.; plán
 * 2026-12-10-church-attack – Úloha 11): dostavěný kostel pod kurzorem (`aim`) vsi scény `own`
 * (null – cizí mapa: pravé tlačítko na cizí kostel je jako dosud) – se střechou Vejít (záměr `enter`
 * s `{ kind: 'church' }`), vyhořelý „Kostel nestojí.“. Bez kostela pod kurzorem (i staveniště – jde
 * se k němu jako dosud) či s člověkem nebo domem před ním (`BEFORE_CHURCH`) null.
 * Kolik lidí se vejde a zda kostel patří vsi výpravy, rozhodne server (`verifyChurchEnter`).
 */
export function churchClick(
  hit: VillageTarget | null,
  aim: ChurchAim | null,
  own: {
    villageId: string;
    churches: readonly { id: number; built: boolean; roofBurned?: true }[];
  } | null,
  atHand?: AtHand,
):
  | { kind: 'enter'; command: Extract<ExpeditionCommand, { kind: 'enter' }> }
  | { kind: 'refuse'; text: string }
  | null {
  if (!aim || (hit !== null && BEFORE_CHURCH.has(hit.kind))) return null;
  const churchId = aim.id;
  if (!own) {
    // cizí kostel k dispozici výpravě (plán Dobývání budov – Rozhodnutí plánu 13): Vejít
    const villageId = handVillage(atHand, { kind: 'church', churchId });
    return villageId === null
      ? null
      : {
          kind: 'enter',
          command: { kind: 'enter', target: { kind: 'church', villageId, churchId } },
        };
  }
  const church = own.churches.find((c) => c.id === churchId);
  if (!church?.built || church.roofBurned) return { kind: 'refuse', text: CHURCH_GONE };
  return {
    kind: 'enter',
    command: { kind: 'enter', target: { kind: 'church', villageId: own.villageId, churchId } },
  };
}

/**
 * Vyjít z panelu kostela (groups.md, řádek 55 – ungarrison; plán 2026-12-10-church-attack – Úloha
 * 11): lidé hloučků v kostele `churchId` vsi `villageId` (`PartyView.groups[].church`) po výpravách –
 * ves výpravy (vstup příkazu; čísla lidí jsou ve výpravě jedinečná) a čísla; nikdo uvnitř – [].
 */
export function churchExits(
  views: readonly {
    villageId: string;
    parties: readonly {
      groups: readonly { id: number; church?: { villageId: string; churchId: number } }[];
      people: readonly { personId: number; group: number }[];
    }[];
  }[],
  villageId: string,
  churchId: number,
): { villageId: string; people: number[] }[] {
  const out: { villageId: string; people: number[] }[] = [];
  for (const view of views) {
    const people = view.parties.flatMap((party) => {
      const inside = new Set(
        party.groups
          .filter(
            (g) =>
              g.church !== undefined &&
              g.church.villageId === villageId &&
              g.church.churchId === churchId,
          )
          .map((g) => g.id),
      );
      return party.people.filter((p) => inside.has(p.group)).map((p) => p.personId);
    });
    if (people.length > 0) out.push({ villageId: view.villageId, people });
  }
  return out;
}

/**
 * Pravé tlačítko vybraných se zajatci na obydlí `hit` (groups.md, řádky 41–42 a 44–45 – garrison
 * v 0 A.D.; i dílna a dvorec): dům vsi `house` (ves scény, patří-li výpravě zajatců), který stojí –
 * Vejít; staveniště či bouraný dům – „Dům nestojí.“; dům bez `house` (cizí mapa, jiná ves) – Vejít,
 * je-li k dispozici (`atHand`), jinak „Cizí dům.“ (s `atHand` bez shody null). Jiný cíl – null
 * (rozkaz jako dosud).
 */
export function houseClick(
  hit: VillageTarget | null,
  house: { villageId: string; dwellings: readonly { id: number; built: boolean }[] } | null,
  atHand?: AtHand,
):
  | { kind: 'enter'; command: Extract<ExpeditionCommand, { kind: 'enter' }> }
  | { kind: 'refuse'; text: string }
  | null {
  if (hit?.kind !== 'dwelling') return null;
  if (!house) {
    // cizí obydlí k dispozici výpravě (plán Dobývání budov – Rozhodnutí plánu 13): Vejít; s `atHand`
    // bez shody null (za války Útok), bez `atHand` důvod „Cizí dům.“
    const villageId = handVillage(atHand, { kind: 'dwelling', dwellingId: hit.id });
    if (villageId !== null) {
      return {
        kind: 'enter',
        command: { kind: 'enter', target: { villageId, dwellingId: hit.id } },
      };
    }
    return atHand === undefined ? { kind: 'refuse', text: HOUSE_FOREIGN } : null;
  }
  if (!house.dwellings.some((d) => d.id === hit.id && d.built)) {
    return { kind: 'refuse', text: HOUSE_GONE };
  }
  return {
    kind: 'enter',
    command: { kind: 'enter', target: { villageId: house.villageId, dwellingId: hit.id } },
  };
}

/**
 * Vyjít z panelu domu (groups.md, řádky 44–45 – ungarrison): zajatci v domě `dwellingId` vsi
 * `villageId` (`CaptiveView.inside`) a lidé hloučků v domě (`PartyView.groups[].house`; plán
 * Dobývání budov – Úloha 4) po výpravách – ves výpravy (vstup příkazu), zajatci (ves a číslo)
 * a čísla lidí (`people` jen s lidmi); v domě nikdo – [].
 */
export function houseExits(
  views: readonly {
    villageId: string;
    parties: readonly {
      captives?: readonly CaptiveView[];
      groups?: readonly { id: number; house?: { villageId: string; dwellingId: number } }[];
      people?: readonly { personId: number; group: number }[];
    }[];
  }[],
  villageId: string,
  dwellingId: number,
): { villageId: string; captives: PersonRef[]; people?: number[] }[] {
  const out: { villageId: string; captives: PersonRef[]; people?: number[] }[] = [];
  for (const view of views) {
    const captives = view.parties
      .flatMap((p) => p.captives ?? [])
      .filter((c) => c.inside?.villageId === villageId && c.inside.dwellingId === dwellingId)
      .map((c) => ({ villageId: c.villageId, personId: c.personId }));
    const people = view.parties.flatMap((party) => {
      const inside = new Set(
        (party.groups ?? [])
          .filter(
            (g) =>
              g.house !== undefined &&
              g.house.villageId === villageId &&
              g.house.dwellingId === dwellingId,
          )
          .map((g) => g.id),
      );
      return (party.people ?? []).filter((p) => inside.has(p.group)).map((p) => p.personId);
    });
    if (captives.length > 0 || people.length > 0) {
      out.push({ villageId: view.villageId, captives, ...(people.length > 0 ? { people } : {}) });
    }
  }
  return out;
}
