import type {
  ExpeditionRefusal,
  ExpeditionView,
  ExpeditionVisitor,
  FightRoster,
  GridCell,
  HuntView,
  JourneyView,
  PartyView,
  Pos,
  SeenCell,
  WarSceneBattle,
} from '@bohemia/game';
import { tradeRefusalText } from './group-trade-text';
import type { LandscapeTransfer } from './landscape-transfer';
import type {
  JourneyLook,
  SceneJourney,
  SceneJourneyCart,
  SceneJourneyMan,
} from './scene/journey-riders';

// Pohled na výjezd vojvody pro prohlížeč (lord-control.md; expeditions.md): typy jsou
// z jádra (`application/{journey,expedition}-view.ts`), tady jen texty důvodů a interpolace mezi dvěma dotazy.

export type {
  ExpeditionView,
  ExpeditionVisitor,
  PartyView,
  JourneyView,
  JourneyVisitor,
  JourneyOrder,
  SeenCell,
} from '@bohemia/game';

/**
 * Políčko mapy vsi pro scénu a rozkazy výprav (`homeCell` – `orderCell`, hloučky na mapě vsi):
 * políčko světa sídla; ves v odříznuté krajině místní políčko sídla – na něm stojí výprava místní
 * mřížky rodu (lov odříznutého nováčka, `ExpeditionView.localGrid`); jinak null.
 */
export function homeCellOf(settlement: {
  worldCell: GridCell | null;
  localCell?: GridCell | null;
}): GridCell | null {
  const cell = settlement.worldCell ?? settlement.localCell ?? null;
  return cell ? { x: cell.x, y: cell.y } : null;
}

/**
 * Stojí některý hlouček výpravy světa na políčku `cell` nebo vedle něj (8 směrů)? Výprava místní
 * mřížky rodu (`localGrid`) se nepočítá – její políčka nejsou políčky světa.
 */
export function partyNearCell(views: readonly ExpeditionView[], cell: GridCell): boolean {
  return views.some(
    (v) =>
      !v.localGrid &&
      v.parties.some((p) =>
        p.groups.some((g) => Math.abs(g.cell.x - cell.x) <= 1 && Math.abs(g.cell.y - cell.y) <= 1),
      ),
  );
}

/**
 * Stojí některý hlouček výpravy světa přímo na políčku `cell`? (Karavany kupců na cizí mapě – plán
 * 2026-12-06-groups, Úloha B14.) Výprava místní mřížky rodu se nepočítá.
 */
export function partyOnCell(views: readonly ExpeditionView[], cell: GridCell): boolean {
  return views.some(
    (v) => !v.localGrid && v.parties.some((p) => p.groups.some((g) => sameCell(g.cell, cell))),
  );
}

/**
 * Jak často přibývá nový stav výpravy ze serveru – kolo workeru, které ukládá jedoucí skupinu
 * (journey.md – Worker); podle toho se mezi dvěma stavy interpoluje.
 */
export const JOURNEY_PUSH_MS = 1_000;

/** Odpověď `GET /api/journey` – pohledy na výpravy hráče (prázdné = žádnou nemá), nebo chyba. */
export type JourneyResponse = { views: ExpeditionView[] } | { error: string };

/** Text u zašedlého oka: rod mapu tohoto rodu nezná (docs/design/lord-control.md – Co hráč vidí). */
export const UNKNOWN_MAP = 'Tu mapu rod nezná.';

/** Mapa, kterou rod zná, a rod, který na ní sídlí (`GET /api/journey?known=villages`). */
export interface KnownVillage {
  cell: GridCell;
  houseId: string | null;
}

/** Odpověď `GET /api/journey?known=x,y` – krajina a znalost rodu, nebo chyba (404 – nezná). */
export type KnownMapResponse =
  { map: { cell: GridCell; landscape: LandscapeTransfer }; seen: SeenCell } | { error: string };

/**
 * Mapa, kterou otevře další klik na oko rodu `houseId`: rod může mít víc známých map (víc vsí),
 * klik po klikovi je prochází dokola; `last` je naposled otevřená (nebo null – první).
 */
export function nextKnownCell(
  known: readonly KnownVillage[],
  houseId: string,
  last: GridCell | null,
): GridCell | null {
  const cells = known
    .filter((k) => k.houseId === houseId)
    .map((k) => k.cell)
    .sort((a, b) => a.x - b.x || a.y - b.y);
  if (cells.length === 0) return null;
  const at = last ? cells.findIndex((c) => c.x === last.x && c.y === last.y) : -1;
  return cells[(at + 1) % cells.length] ?? null;
}

/** Důvody u kurzoru při Vejít do domu (groups.md, řádky 41–45): dům nestojí, cizí dům. */
export const HOUSE_GONE = 'Dům nestojí.';
export const HOUSE_FOREIGN = 'Cizí dům.';
/** Důvod u kurzoru při Vejít neozbrojených (plán Dobytí vsi, fáze 1): v obydlí není volné místo. */
export const HOUSE_FULL = 'V domě není místo.';
/** Důvod u kurzoru při Vejít do lesa: pod kliknutím už hustý les není (vykácen). */
export const FOREST_GONE = 'Tady není hustý les.';
/**
 * Důvod u kurzoru při Vejít do kostela (plán 2026-12-10-church-attack – Rozhodnutí plánu 12): kostel
 * není ve vsi výpravy, je staveniště, nebo vyhořel.
 */
export const CHURCH_GONE = 'Kostel nestojí.';

/** Důvod odmítnutí příkazu výpravě (`refused` = rozkaz, který nedává smysl). */
export type ExpeditionReason = ExpeditionRefusal | 'refused';

/**
 * Text důvodu u kurzoru (expeditions.md – Kdo smí jít; texty z plánu 2026-11-14); `female` – raněná
 * místo raněný (důvod prvního z výběru, který nemůže).
 */
export function expeditionReason(reason: ExpeditionReason, female = false, strike = false): string {
  switch (reason) {
    case 'young':
      // na lov (útok na zvíře) až od 14 let, na běžnou výpravu od 12
      return strike ? 'Na lov až od 14 let.' : 'Od 12 let.';
    case 'wounded':
      return female ? 'Je raněná.' : 'Je raněný.';
    case 'campaign':
      return 'Je na tažení.';
    case 'away':
      return 'Je pryč.';
    case 'village-attacked':
      return 'Ves je napadena.';
    case 'unreachable':
      return 'Tam nedojde.';
    case 'horse-home':
      return 'Kůň je doma.';
    // útok na zvíře (plán 2026-11-22-hunting – Úloha 11, texty)
    case 'woman':
      return 'Na lov chodí jen muži.';
    case 'no-quarry':
      return 'Zvíře tu není.';
    case 'busy':
      return 'Zkus to znovu.';
    // Útok na skupinu (groups.md – Rozhodnutí plánu 2, 9 a 10; ochrana rodu nese vlastní text)
    case 'no-target':
      return 'Nevidí je.';
    case 'not-at-war':
      return 'Nejste ve válce.';
    case 'protected':
      return 'Rod je chráněn.';
    case 'engaged':
      return 'V boji.';
    // skupina s NPC velitelem (groups.md, bod 12d) – jméno velitele nese text odpovědi serveru
    case 'npc-led':
      return 'Vede je jiný.';
    // Vejít do domu (groups.md, řádky 41–45) – dům mezitím shořel, nebo není ve vsi výpravy
    case 'no-house':
      return HOUSE_GONE;
    case 'house-full':
      return HOUSE_FULL;
    // Vejít do hustého lesa (Úloha 11 plánu 2026-12-08-captives-forest-herds) – les mezitím vykácen
    case 'no-forest':
      return FOREST_GONE;
    // Vejít do kostela (Úloha 6 plánu 2026-12-10-church-attack) – kostel mezitím vyhořel
    case 'no-church':
      return CHURCH_GONE;
    // Obchod skupiny (plán 2026-12-11-group-trade – Úlohy 5 a 7)
    case 'trade-bad':
      return tradeRefusalText('bad-order');
    case 'trade-not-here':
      return tradeRefusalText('trade-not-here');
    case 'at-war':
      return tradeRefusalText('at-war');
    case 'no-village':
    case 'nobody':
    case 'refused':
    // číslo člověka má ve výpravě člověk jiné vsi (Úloha B9 plánu 2026-12-06-groups – vzácné)
    case 'clash':
      return 'Rozkaz nelze dát.';
  }
}

const lerp = (a: Pos, b: Pos, t: number): Pos => ({
  x: a.x + (b.x - a.x) * t,
  z: a.z + (b.z - a.z) * t,
});

/**
 * Pohledy mezi stavem `prev` a `next` v podílu `t` (0 = `prev`, 1 = `next`): poloha každého
 * hloučku se posune rovnoměrně, je-li na téže mapě a ve stejné výpravě; jinak (a bez `prev`, nebo
 * po čase) stojí v `next`. Vstup se nemění.
 */
export function interpolateExpeditions(
  prev: readonly ExpeditionView[],
  next: readonly ExpeditionView[],
  t: number,
): ExpeditionView[] {
  if (t >= 1 || prev.length === 0) return [...next];
  return next.map((view) => {
    const before = prev.find((p) => p.journeyId === view.journeyId);
    if (!before) return view;
    return {
      ...view,
      parties: view.parties.map((party) => {
        const was = before.parties.find((p) => p.id === party.id);
        if (!was) return party;
        return {
          ...party,
          groups: party.groups.map((g) => {
            const old = was.groups.find((w) => w.id === g.id);
            return old && sameCell(old.cell, g.cell)
              ? { ...g, pos: lerp(old.pos, g.pos, Math.max(0, t)) }
              : g;
          }),
        };
      }),
    };
  });
}

const sameCell = (a: GridCell, b: GridCell): boolean => a.x === b.x && a.y === b.y;

/** Pohled na hlouček `group` skupiny `party` výpravy `view` (panel a scéna cizí mapy). */
function journeyViewOf(
  view: ExpeditionView,
  party: ExpeditionView['parties'][number],
  group: ExpeditionView['parties'][number]['groups'][number],
): JourneyView {
  const home = sameCell(group.cell, view.home);
  return {
    journeyId: view.journeyId,
    tick: view.tick,
    day: view.day,
    phase: party.phase,
    cell: { ...group.cell },
    home: { ...view.home },
    homePos: { ...view.homePos },
    men: party.people.map((p) => ({
      personId: p.personId,
      lord: p.lord,
      mounted: p.mounted,
      wounded: p.wounded,
    })),
    group: { pos: { ...group.pos }, goal: group.goal, arrived: group.arrived },
    waitDaysLeft: party.waitDaysLeft,
    controllable: party.controllable,
    seen: home ? null : (view.seen[`${group.cell.x},${group.cell.y}`] ?? null),
  };
}

/**
 * Pohled na výjezd vojvody pro jeho panel a scénu cizí mapy (lord-control.md): skupina s vojvodou
 * (`lord`) a její hlouček s vojvodou z pohledů na výpravy. Bez vojvody ve výpravě null.
 */
export function lordJourneyViewOf(views: readonly ExpeditionView[]): JourneyView | null {
  for (const view of views) {
    for (const party of view.parties) {
      const lord = party.people.find((p) => p.lord);
      const group = party.groups.find((g) => g.id === lord?.group);
      if (lord && group) return journeyViewOf(view, party, group);
    }
  }
  return null;
}

/**
 * Pohled na skupinu vybraných lidí (expeditions.md – Výběr a skupina; scéna cizí mapy jde za
 * hloučkem jejího vůdce): první skupina, ve které je někdo z `personIds`, a hlouček jejího vůdce
 * (bez vůdce hlouček prvního člena). Nikdo ze skupiny – null.
 */
export function partyJourneyViewOf(
  views: readonly ExpeditionView[],
  personIds: readonly number[],
): JourneyView | null {
  for (const view of views) {
    for (const party of view.parties) {
      if (!party.people.some((p) => personIds.includes(p.personId))) continue;
      const leader = party.people.find((p) => p.personId === party.leaderId) ?? party.people[0];
      const group = party.groups.find((g) => g.id === leader?.group);
      if (group) return journeyViewOf(view, party, group);
    }
  }
  return null;
}

/**
 * Id lidí skupiny, ve které je člověk `personId` vsi `villageId` (expeditions.md – Výběr a skupina:
 * klik na člena vybere celou skupinu). Id osoby je jedinečné jen ve vsi – hledá se jen ve výpravě té
 * vsi. Člověk mimo skupinu – null.
 */
export function partyMembersOf(
  views: readonly ExpeditionView[],
  villageId: string | null,
  personId: number,
): number[] | null {
  for (const view of views) {
    if (villageId === null || !viewOfVillage(view, villageId)) continue;
    for (const party of view.parties) {
      if (party.people.some((p) => p.personId === personId)) {
        return party.people.map((p) => p.personId);
      }
    }
  }
  return null;
}

/** Skupiny výpravy vsi `villageId` (null = všech výprav) – panel osoby podle její skupiny. */
export function partiesOf(views: readonly ExpeditionView[], villageId: string | null): PartyView[] {
  return views
    .filter((v) => villageId === null || viewOfVillage(v, villageId))
    .flatMap((v) => v.parties);
}

/**
 * Výprava, ve které jdou lidé vsi `villageId` – domovská ves výpravy, nebo další ves jejích lidí
 * (lidé z víc vsí – plán 2026-12-06-groups, Úloha B9).
 */
export function viewOfVillage(
  view: Pick<ExpeditionView, 'villageId' | 'villages'>,
  villageId: string,
): boolean {
  return view.villageId === villageId || (view.villages?.includes(villageId) ?? false);
}

/**
 * Lov vsi ve scéně (plán 2026-11-22-hunting – Úloha 10): pohled na lov a výprava, ve které běží.
 * `tick` – takt výpravy, ke kterému pohled platí: po konci souboje takt souboje stojí (zvíře se už
 * nehne), honci ale jdou dál a scéna podle taktu přehrává jejich cestu (`QuarryGlide`).
 */
export type SceneHunt = HuntView & { journeyId: string };

/**
 * Lov vsi scény `villageId` z pohledů vlastních výprav (jedna výprava na ves, lov v ní nejvýš
 * jeden – Rozhodnutí 1); lov jiné vsi, žádný a bez vsi scény null. Útočníky kreslí scéna jako lidi
 * výpravy (hlouček má polohu bojovníka), tady jen zvíře, honci a psi.
 */
export function sceneHuntOf(
  own: readonly ExpeditionView[],
  villageId: string | null,
): SceneHunt | null {
  if (villageId === null) return null;
  const view = own.find((v) => (v.huntVillageId ?? v.villageId) === villageId && v.hunt !== null);
  if (!view?.hunt) return null;
  return { ...view.hunt, journeyId: view.journeyId, tick: Math.max(view.hunt.tick, view.tick) };
}

/** Vzhled člověka výpravy: dítě, žena, muž rodu (vojvoda a jezdci) nebo vesničan. */
function lookOf(m: { female: boolean; child: boolean }, line: boolean): JourneyLook {
  if (m.child) return 'child';
  if (m.female) return 'woman';
  return line ? 'line' : 'man';
}

/**
 * Plenění a zápalné šípy hloučku pro scénu (plán 2026-12-09-house-plunder – Úlohy 10–11): dveře
 * a střed vypleněného domu, střed domu a počet střelců; jinak nic.
 */
function plunderOf(g: {
  plundering?: { door: Pos; house: Pos };
  arrows?: { house: Pos; archers: number };
}): Pick<SceneJourney, 'plundering' | 'arrows'> {
  return {
    ...(g.plundering
      ? {
          plundering: {
            door: { x: g.plundering.door.x, z: g.plundering.door.z },
            house: { x: g.plundering.house.x, z: g.plundering.house.z },
          },
        }
      : {}),
    ...(g.arrows
      ? {
          arrows: {
            house: { x: g.arrows.house.x, z: g.arrows.house.z },
            archers: g.arrows.archers,
          },
        }
      : {}),
  };
}

/** Klíč hloučku ve scéně – jeden `SceneJourney` na hlouček. */
export const sceneJourneyKey = (journeyId: string, groupId: number): string =>
  `${journeyId}:${groupId}`;

/** Id výpravy z klíče hloučku (`sceneJourneyKey`) – id výpravy dvojtečku nemá. */
export const journeyOfKey = (key: string): string => key.slice(0, key.lastIndexOf(':'));

/** Klíč muže vlastní výpravy ve scéně – id osoby je jedinečné jen ve vsi (a tedy ve výpravě). */
export const sceneManKey = (journeyId: string, personId: number): string =>
  `${journeyId}:${personId}`;

/**
 * Klíč zajatce vlastní výpravy ve scéně – ves a číslo (čísla lidí se mezi vsemi opakují; Úloha 6
 * plánu 2026-12-08-captives-forest-herds).
 */
export const sceneCaptiveKey = (journeyId: string, villageId: string, personId: number): string =>
  `${journeyId}:${villageId}:${personId}`;

/** Zajatci skupiny `party` v hloučku `group` jako postavy scény (pouta, ves a číslo). */
function captiveMen(journeyId: string, party: PartyView, group: number): SceneJourneyMan[] {
  return (party.captives ?? [])
    .filter((c) => c.group === group && c.inside === undefined)
    .map((c) => ({
      key: sceneCaptiveKey(journeyId, c.villageId, c.personId),
      personId: c.personId,
      lord: false,
      mounted: false,
      wounded: c.wounded,
      look: lookOf(c, false),
      led: false,
      captive: { villageId: c.villageId },
    }));
}

/** Vozy s jídlem hloučku `group` (`PartyView.carts`); bez vozu nic. */
function groupCarts(party: PartyView, group: number): { carts?: SceneJourneyCart[] } {
  const carts = (party.carts ?? [])
    .filter((c) => c.group === group)
    .map((c) => ({ cartId: c.cartId, kind: c.kind, foodKg: c.foodKg }));
  return carts.length > 0 ? { carts } : {};
}

/**
 * Hloučky výprav na mapě vsi `cell` pro scénu (journey.md – Scéna vsi): jeden `SceneJourney` na
 * hlouček (klíč `${journeyId}:${groupId}`, `partyId` skupiny – praporek a výběr celé skupiny), muži
 * z lidí hloučku (klíč `sceneManKey`). Vlastní hloučky z pohledů `own` (stav z události `journeys`, s fází a dny
 * čekání), ostatní z návštěvníků vsi (cizí v dohledu domů, vlastní z jiné vsi rodu). Jméno vůdce
 * a rod vlastní skupiny dodá její záznam mezi návštěvníky. Vlastní skupina jiné vsi než `villageId`
 * (ves scény, jejíž výběr se drží) nese svou ves (`SceneJourney.villageId` – id lidí platí jen v ní).
 * `home` (odjezd a příjezd s postavami vsi) má jen skupina vsi scény na své domovské mapě.
 * Stojící hlouček hlídky (`patrol` – bod registru hlídek, vlastní i cizí) ho nese dál – scéna u něj
 * kreslí závory. Vlastní hlouček s vozy s jídlem nese `carts` (scéna je kreslí za ním).
 */
export function sceneJourneysOf(input: {
  own: readonly ExpeditionView[];
  visitors: readonly ExpeditionVisitor[];
  cell: GridCell | null;
  villageId: string | null;
}): SceneJourney[] {
  const { own, visitors, cell } = input;
  const otherVillage = (id: string | null): { villageId?: string } =>
    id === null || id === input.villageId ? {} : { villageId: id };
  const out: SceneJourney[] = [];
  if (!cell) return out;
  const done = new Set<string>();
  // lidi v boji kreslí boj (plán 2026-12-06-groups – Úlohy A4 a A6): útočící skupiny vlastních bojů
  // na této mapě, jejich cíle a hosté, napadené vlastní skupiny a cizí skupiny v boji s našimi lidmi
  const fights = own.flatMap((v) =>
    v.fights.filter((f) => sameCell(f.cell, cell)).map((f) => ({ view: v, fight: f })),
  );
  // skupiny nájezdů vlastních výprav na ves na této mapě (Úloha B4c) – kreslí je boj nájezdu
  const raiding = own.flatMap((v) =>
    (v.raids ?? []).filter((r) => sameCell(r.cell, cell)).map((r) => ({ view: v, raid: r })),
  );
  // skupiny přepadení karavan vlastních výprav na této mapě (Úloha B14) – kreslí je boj
  const robbing = own.flatMap((v) =>
    (v.caravanRaids ?? []).filter((r) => sameCell(r.cell, cell)).map((r) => ({ view: v, raid: r })),
  );
  const fighting = (journeyId: string, partyId: number): boolean =>
    fights.some(
      ({ view, fight }) =>
        (view.journeyId === journeyId && fight.parties.includes(partyId)) ||
        (fight.target.journeyId === journeyId && fight.target.partyId === partyId) ||
        fight.guests.some((g) => g.journeyId === journeyId && g.partyId === partyId),
    ) ||
    [...raiding, ...robbing].some(
      ({ view, raid }) => view.journeyId === journeyId && raid.parties.includes(partyId),
    );
  for (const view of own) {
    for (const party of view.parties) {
      if (party.engaged || fighting(view.journeyId, party.id)) continue;
      const listed = visitors.find(
        (v) => v.own && v.journeyId === view.journeyId && v.partyId === party.id,
      );
      const other = otherVillage(view.villageId);
      for (const g of party.groups) {
        if (!sameCell(g.cell, cell)) continue;
        const key = sceneJourneyKey(view.journeyId, g.id);
        done.add(key);
        // hlouček zajatců v domě (groups.md, řádky 41–45) – ve scéně není, ukáže ho panel domu
        if (party.captives?.some((c) => c.group === g.id && c.inside !== undefined)) continue;
        // hlouček ukrytý v hustém lese (groups.md, řádky 44–46) – ve scéně není, u dveří lesa je
        // odznak s počtem (`forest-garrison.ts`)
        if (g.forest !== undefined) continue;
        // hlouček v kostele (groups.md, řádek 55) – ve scéně není, ukáže ho panel kostela
        if (g.church !== undefined) continue;
        const goal = g.goal;
        out.push({
          journeyId: key,
          partyId: party.id,
          own: true,
          ...other,
          leader: listed?.leaderName ?? '',
          house: listed?.houseName ?? '',
          tick: view.tick,
          pos: { x: g.pos.x, z: g.pos.z },
          goal: goal && sameCell(goal.cell, g.cell) ? { x: goal.pos.x, z: goal.pos.z } : null,
          men: [
            ...party.people
              .filter((m) => m.group === g.id)
              .map((m) => ({
                key: sceneManKey(view.journeyId, m.personId),
                personId: m.personId,
                lord: m.lord,
                mounted: m.mounted,
                wounded: m.wounded,
                look: lookOf(m, m.lord || m.rider),
                led: m.horse === 'led',
              })),
            // zajatci s pouty – výběr vsí a číslem (Úloha 6 plánu 2026-12-08-captives-forest-herds)
            ...captiveMen(view.journeyId, party, g.id),
          ],
          arrived: g.arrived,
          phase: party.phase,
          waitDaysLeft: party.waitDaysLeft,
          home:
            other.villageId === undefined && sameCell(g.cell, view.home)
              ? { x: view.homePos.x, z: view.homePos.z }
              : null,
          ...(party.horseWork ? { horseWork: structuredClone(party.horseWork) } : {}),
          ...(g.setOut
            ? { setOut: { tick: g.setOut.tick, pos: { x: g.setOut.pos.x, z: g.setOut.pos.z } } }
            : {}),
          ...(g.patrol ? { patrol: structuredClone(g.patrol) } : {}),
          // muži sekají pilíř mostu (bridges.md – Zničení ve válce)
          ...(g.cutting ? { cutting: { pos: { x: g.cutting.x, z: g.cutting.z } } } : {}),
          // muži zapalují stavbu (groups.md – 31–35)
          ...(g.lighting ? { lighting: { x: g.lighting.x, z: g.lighting.z } } : {}),
          // muži u vypleněného domu a zápalné šípy (plán 2026-12-09-house-plunder – Úlohy 10–11)
          ...plunderOf(g),
          // muži u napadeného kostela (plán 2026-12-10-church-attack – Úloha 12)
          ...(g.churchWork ? { churchWork: structuredClone(g.churchWork) } : {}),
          ...groupCarts(party, g.id),
          // stádo a odvedení výpravy za hloučkem prvního nosiče (Úloha B4c)
          ...(view.herd?.group === g.id
            ? { herd: { livestock: view.herd.livestock, led: view.herd.led } }
            : {}),
          // kusy dobytka po kusech (Úloha 15 plánu 2026-12-08-captives-forest-herds)
          ...(g.animals
            ? { animals: g.animals.map((a) => ({ id: a.id, species: a.species })) }
            : {}),
        });
      }
    }
  }
  for (const v of visitors) {
    if (v.fight || fighting(v.journeyId, v.partyId)) continue;
    for (const g of v.groups) {
      const key = sceneJourneyKey(v.journeyId, g.id);
      if (done.has(key)) continue;
      // vlastní skupina bez známé vsi se vybrat nedá (id lidí bez vsi nic neznamená)
      const own = v.own && v.villageId !== null;
      out.push({
        journeyId: key,
        partyId: v.partyId,
        own: v.own,
        ...otherVillage(v.villageId),
        leader: v.leaderName ?? '',
        house: v.houseName,
        tick: v.tick,
        pos: { x: g.pos.x, z: g.pos.z },
        goal: g.goal ? { x: g.goal.x, z: g.goal.z } : null,
        men: v.people
          .filter((m) => m.group === g.id)
          .map((m, i) => ({
            key: own && m.personId !== null ? sceneManKey(v.journeyId, m.personId) : String(i),
            personId: own ? m.personId : null,
            lord: m.lord,
            mounted: m.mounted,
            wounded: false,
            look: lookOf(m, m.lord || m.mounted || m.led),
            led: m.led,
            // zajatec s pouty i u cizí skupiny – vybrat ani adresovat se nedá (číslo chybí)
            ...(m.captive ? { captive: { villageId: '' } } : {}),
          })),
        arrived: null,
        phase: null,
        waitDaysLeft: null,
        home: null,
        ...(g.patrol ? { patrol: structuredClone(g.patrol) } : {}),
        ...(g.cutting ? { cutting: { pos: { x: g.cutting.x, z: g.cutting.z } } } : {}),
        ...(g.lighting ? { lighting: { x: g.lighting.x, z: g.lighting.z } } : {}),
        ...plunderOf(g),
        ...(g.churchWork ? { churchWork: structuredClone(g.churchWork) } : {}),
        ...(v.atWar ? { atWar: true as const } : {}),
        // kusy dobytka – i cizí stádo bez pasáka (groups.md, řádky 49 a 54); vybrat nejdou
        ...(g.animals ? { animals: g.animals.map((species) => ({ id: null, species })) } : {}),
      });
    }
  }
  return out;
}

/**
 * Boj skupin na mapě `cell` pro scénu (plán 2026-12-06-groups – Úloha A4): běžící boj vlastní
 * útočící skupiny, nájezdu vlastní výpravy na ves (Úloha B4c) či přepadení karavany kupců (Úloha
 * B14) na této mapě, jinak boj cizí
 * skupiny, která útočí na lidi hráče (`ExpeditionVisitor.fight`); žádný – null. Scéna ho kreslí jen bez tažení na mapě (tažení má
 * přednost – `SceneWar` je jeden).
 */
export function sceneFightOf(input: {
  own: readonly ExpeditionView[];
  visitors: readonly ExpeditionVisitor[];
  cell: GridCell | null;
}): WarSceneBattle | null {
  return sceneFightSource(input)?.battle ?? null;
}

/** Boj na mapě scény (`sceneFightOf`) a kdo je který bojovník (i nájezd – `RaidView.roster`). */
function sceneFightSource(input: {
  own: readonly ExpeditionView[];
  visitors: readonly ExpeditionVisitor[];
  cell: GridCell | null;
}): { battle: WarSceneBattle; roster: FightRoster } | null {
  const { cell } = input;
  if (!cell) return null;
  for (const view of input.own) {
    const fight = view.fights.find((f) => sameCell(f.cell, cell));
    if (fight) return { battle: fight.battle, roster: fight.roster };
    // nájezd skupiny na ves (Úloha B4c) – boj u vsi s hradbami jako boj tažení
    const raid = view.raids?.find((r) => sameCell(r.cell, cell));
    if (raid) return { battle: raid.battle, roster: raid.roster ?? {} };
    // přepadení karavany kupců (Úloha B14)
    const robbery = view.caravanRaids?.find((r) => sameCell(r.cell, cell));
    if (robbery) return { battle: robbery.battle, roster: robbery.roster };
  }
  const visitor = input.visitors.find((v) => v.fight);
  return visitor?.fight ? { battle: visitor.fight, roster: visitor.fightRoster ?? {} } : null;
}

/**
 * Bojovník boje ve scéně (plán 2026-12-06-groups – Úloha B6): výprava, skupina a osoba (cíl Útoku
 * pravým tlačítkem); `own` – člověk hráče (výběr klikem a tažením), `villageId` – jeho ves, není-li
 * to ves scény (jako `SceneJourney.villageId`).
 */
export interface SceneFighterSeat {
  journeyId: string;
  partyId: number;
  personId: number;
  own: boolean;
  villageId?: string;
  /** Vesničan napadené vsi v boji nájezdu – Útok na něj je Útok na ves s člověkem. */
  raidVillageId?: string;
  /** Kupec v boji přepadení karavany – Útok na něj je Útok na karavanu (Úloha B14). */
  caravanKey?: string;
}

/** Bojovníci boje ve scéně podle id bojovníka. */
export type SceneFightSeats = Readonly<Record<string, SceneFighterSeat>>;

/**
 * Kdo je který bojovník boje, který scéna kreslí (`sceneFightOf` – vlastní boj, nájezd bez nikoho,
 * nebo cizí boj s lidmi hráče); ves scény `villageId` se u lidí hráče vynechá.
 */
export function sceneFightSeatsOf(input: {
  own: readonly ExpeditionView[];
  visitors: readonly ExpeditionVisitor[];
  cell: GridCell | null;
  villageId: string | null;
}): SceneFightSeats {
  return fightSeatsOf(sceneFightSource(input)?.roster ?? {}, input.villageId);
}

/**
 * Bojovníci pro scénu z `FightRoster` (boj skupin, nájezd, nájezd na ves obránce – `WarSceneView.roster`):
 * lidé hráče jsou vlastní, ves scény `villageId` se u nich vynechá.
 */
export function fightSeatsOf(roster: FightRoster, villageId: string | null): SceneFightSeats {
  const out: Record<string, SceneFighterSeat> = {};
  for (const [id, seat] of Object.entries(roster)) {
    const village = seat.villageId;
    out[id] = {
      journeyId: seat.journeyId,
      partyId: seat.partyId,
      personId: seat.personId,
      own: village !== null,
      ...(village !== null && village !== villageId ? { villageId: village } : {}),
      ...(seat.raidVillageId !== undefined ? { raidVillageId: seat.raidVillageId } : {}),
      ...(seat.caravanKey !== undefined ? { caravanKey: seat.caravanKey } : {}),
    };
  }
  return out;
}

/**
 * Klíč přepadení karavan vlastních výprav na mapě `cell` (plán 2026-12-06-groups – Úloha B14): jeho
 * změna (boj začal či skončil) znovu načte karavany mapy – v boji stojí, přepadená zmizí.
 */
export function caravanRaidsKey(views: readonly ExpeditionView[], cell: GridCell | null): string {
  if (!cell) return '';
  return views
    .flatMap((v) =>
      (v.caravanRaids ?? [])
        .filter((r) => sameCell(r.cell, cell))
        .map((r) => `${v.journeyId}:${r.id}`),
    )
    .join('|');
}

/** Odpověď `GET /api/journey?visitors=<ves>` – jezdci na mapě vsi, nebo chyba. */
export type JourneyVisitorsResponse = { visitors: ExpeditionVisitor[] } | { error: string };

/** Klíč pohledů na výpravy – stejné takty = nic nového (worker ukládá kontrolní bod zřídka). */
export function expeditionsKey(views: readonly ExpeditionView[]): string {
  return views.map((v) => `${v.journeyId}@${v.tick}`).join('|');
}

/** Klíč seznamu jezdců – skupiny a jejich takty (stejný klíč = scéna se nepřekresluje). */
export function visitorsKey(list: readonly ExpeditionVisitor[]): string {
  return list.map((v) => `${v.journeyId}:${v.partyId}:${v.tick}:${v.people.length}`).join('|');
}

/** Stav seznamu známých map ve hře: načítá se, dotaz selhal, nebo je načtený. */
export type KnownStatus = 'loading' | 'error' | 'ready';

/**
 * Co ukáže oko: `hidden` – nemá rod (cíl tažení není vybraný); `pending` – seznam se ještě
 * nenačetl nebo dotaz selhal, oko je zašedlé a důvod se nevymýšlí; `unknown` – seznam je načtený
 * a mapu rod opravdu nezná; `open` – otevře mapu `cell`.
 */
export type KnownEyeState =
  { kind: 'hidden' } | { kind: 'pending' } | { kind: 'unknown' } | { kind: 'open'; cell: GridCell };

export function knownEyeState(
  status: KnownStatus,
  known: readonly KnownVillage[],
  houseId: string | null,
  last: GridCell | null,
): KnownEyeState {
  if (houseId === null) return { kind: 'hidden' };
  if (status !== 'ready') return { kind: 'pending' };
  const cell = nextKnownCell(known, houseId, last);
  return cell ? { kind: 'open', cell } : { kind: 'unknown' };
}
