import { sameCell, type GridCell } from '../village/people/world-grid';
import { MissingData, type TickContext, type TickOut } from './campaign-tick';
import { groupPosAt } from './journey';
import { herdOf, isStray, takeHerd } from './journey-animals';
import { takeCarts } from './journey-carts';
import { cartOnly, unyoked } from './journey-cart-stand';
import type {
  HerdClaim,
  JourneyGroup,
  JourneyMember,
  JourneyState,
  StrayHerd,
} from './journey-types';
import type { Pos } from './march-grid';
import { HERDS } from './rules-war';

// Cizí stádo bez pasáka (groups.md, řádky 49 a 54; plán 2026-12-08-captives-forest-herds –
// Úloha 14): stádo bez pasáka si vezme, kdo k němu přijde – i člověk jiné výpravy, i když stádo po
// `HERDS.strayHomeDays` samo jde domů. Ten, kdo u stáda stojí (`claimStrayHerds` po pohybu), pošle
// výpravě stáda nárok (`herd-claim` – fakta jejího bodu `herdsOn` s taktem bodu); výprava stáda nárok
// přijme v příštím taktu, je-li stádo pořád bez pasáka a bylo-li v taktu fakt u toho člověka – kde
// jdoucí stádo tehdy bylo, spočte ze své cesty (`groupPosAt`) –, a kusy předá výpravě toho člověka
// (`adopt` s `animals`). Stádo s pasákem si cizí nevezme – pasáka je třeba napřed zahnat, zajmout
// nebo zabít (řádek 54). Stejnou cestou jde i vůz bez vozky (`journey-cart-stand.ts`; groups.md –
// Doplnění 10. 12. 2026, návrh Clauda): hlouček bez lidí s vozy je ve faktech jako stojící kořist
// (`StrayHerd.carts`), nárok je tentýž `herd-claim` a výprava vozu ho předá (`adopt` s `carts`) i se
// spřežením a nákladem; ves původní výpravy o vůz přijde (`cart-lost`). Jen det-math.

const R2 = HERDS.herderM * HERDS.herderM;

function near(a: { cell: GridCell; pos: Pos }, b: { cell: GridCell; pos: Pos }): boolean {
  const dx = a.pos.x - b.pos.x;
  const dz = a.pos.z - b.pos.z;
  return sameCell(a.cell, b.cell) && dx * dx + dz * dz <= R2;
}

/** Pasák – živý člověk, který není zajatec (Rozhodnutí plánu 6 a 14). */
const herds = (m: JourneyMember): boolean => m.status === 'active' && m.captive === undefined;

/**
 * Stojící kořist, kterou si smí vzít cizí: hlouček s kusy bez pasáka (`isStray`) venku – stojí,
 * nebo po `HERDS.strayHomeDays` jde do své vsi (`animalsTick`) –, nebo vůz bez vozky (`cartOnly`).
 */
function strayOutside(s: JourneyState, g: JourneyGroup): boolean {
  return g.inside === undefined && (isStray(s, g) || (cartOnly(s, g) && !unyoked(s, g)));
}

/** Počet vozů bez vozky hloučku `g` (`StrayHerd.carts`); bez vozů nic. */
function cartsOf(s: JourneyState, g: JourneyGroup): { carts?: number } {
  const n = (s.carts ?? []).filter((c) => c.group === g.id).length;
  return n > 0 ? { carts: n } : {};
}

/**
 * Stáda bez pasáka a vozy bez vozky výpravy `s` na mapě `cell` – fakta pro cizí výpravy (`CampaignWorld.herdsOn`):
 * hloučky venku (`strayOutside`) i na cestě domů, kde jsou v taktu stavu (`tick` – jako u skupin
 * `presencesIn`, jdoucí výprava se ukládá každé kolo); skončená výprava a výprava místní mřížky rodu
 * nic.
 */
export function strayHerdsIn(s: JourneyState, cell: GridCell): StrayHerd[] {
  if (s.phase === 'done' || s.localGrid) return [];
  return s.groups
    .filter((g) => sameCell(g.cell, cell) && strayOutside(s, g))
    .map((g) => ({
      journeyId: s.id,
      group: g.id,
      cell: { x: g.cell.x, y: g.cell.y },
      pos: { x: g.pos.x, z: g.pos.z },
      animals: herdOf(s, g.id).length,
      ...cartsOf(s, g),
      tick: s.tick,
    }));
}

/** Hloučky, které si smí vzít cizí stádo: stojí venku a mají pasáka. */
function claimers(s: JourneyState): JourneyGroup[] {
  if (s.localGrid || s.phase === 'done') return [];
  return s.groups.filter(
    (g) =>
      g.arrived && g.inside === undefined && s.members.some((m) => m.group === g.id && herds(m)),
  );
}

function cellsOf(groups: readonly JourneyGroup[]): GridCell[] {
  const cells: GridCell[] = [];
  for (const g of groups) {
    if (!cells.some((c) => sameCell(c, g.cell))) cells.push({ x: g.cell.x, y: g.cell.y });
  }
  return cells;
}

/**
 * Mapy, na kterých se výprava `s` v příštím taktu zeptá na cizí stáda (`claimStrayHerds`) – svět je
 * načte předem, takže první takt kola nečeká (`LoadingDeps.herdCells`).
 */
export function herdClaimCells(s: JourneyState): GridCell[] {
  return cellsOf(claimers(s));
}

/**
 * Nároky po pohybu taktu `tick`: u každého cizího stáda bez pasáka (`herdsOn` map, kde výprava má
 * stojící hlouček s pasákem venku) do `HERDS.herderM` od nejbližšího takového hloučku pošle výprava
 * nárok (`out.fightCommands`) za prvního pasáka hloučku s taktem fakt (`StrayHerd.tick` – kde stádo
 * bylo, když ho viděl) – jednou na stádo (`herdClaims`). Nenačtená fakta – `MissingData`; svět bez
 * dotazu nic.
 */
export function claimStrayHerds(
  s: JourneyState,
  tick: number,
  ctx: TickContext,
  out: TickOut,
): void {
  const on = ctx.world.herdsOn;
  if (on === undefined) return;
  const standing = claimers(s);
  if (standing.length === 0) return;
  const cells = cellsOf(standing);
  const found: StrayHerd[] = [];
  const missing: GridCell[] = [];
  for (const cell of cells) {
    const herdsHere = on(cell);
    if (herdsHere === null) missing.push({ ...cell });
    else found.push(...herdsHere);
  }
  if (missing.length > 0) throw new MissingData(missing, []);
  for (const herd of found) {
    const key = `${herd.journeyId}:${herd.group}`;
    if (herd.journeyId === s.id || s.herdClaims?.includes(key) === true) continue;
    let best: JourneyGroup | undefined;
    let bestD = Infinity;
    for (const g of standing) {
      if (!near(g, herd)) continue;
      const dx = g.pos.x - herd.pos.x;
      const dz = g.pos.z - herd.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bestD) {
        best = g;
        bestD = d;
      }
    }
    if (best === undefined) continue;
    const herder = s.members.find((m) => m.group === best.id && herds(m))!;
    s.herdClaims = [...(s.herdClaims ?? []), key];
    (out.fightCommands ??= []).push({
      journeyId: herd.journeyId,
      tick,
      body: {
        kind: 'herd-claim',
        group: herd.group,
        tick: herd.tick,
        by: {
          playerId: s.playerId,
          villageId: s.home.villageId,
          person: { villageId: herder.ref.villageId, personId: herder.ref.personId },
          cell: { x: best.cell.x, y: best.cell.y },
          pos: { x: best.pos.x, z: best.pos.z },
        },
      },
    });
  }
}

/**
 * Nárok `claim` v taktu `tick` (výprava stáda, před pohybem – poloha hloučků je z konce taktu
 * `tick - 1`): je-li hlouček `claim.group` pořád stádo bez pasáka venku (`strayOutside`) a bylo-li
 * v taktu fakt `claim.tick` do `HERDS.herderM` od místa nároku – jdoucí stádo zpět po své cestě
 * (`groupPosAt`), starší záměr bez taktu – kde je teď –, kusy z výpravy zmizí (`takeHerd`; vozy bez vozky `takeCarts` – ves o ně přijde, `cart-lost`) a jdou
 * předáním (`out.adoptions`) na tom místě člověku `claim.by.person` – ves kusů je jeho ves (stádo bez
 * pasáka se u nového majitele vrací k němu – návrh Clauda). `adoptId` `herd:<výprava>:<hlouček>:<takt>`
 * – doručení podruhé nic. Vrací, zda stádo předala.
 */
export function giveHerd(s: JourneyState, claim: HerdClaim, tick: number, out: TickOut): boolean {
  const g = s.groups.find((x) => x.id === claim.group);
  if (g === undefined || !strayOutside(s, g)) return false;
  const cell = { x: g.cell.x, y: g.cell.y };
  const pos = groupPosAt(s, g, tick - 1, claim.tick ?? tick - 1);
  if (!near({ cell, pos }, claim.by)) return false;
  const { taken, cartIds } = takeCarts(s, g.id);
  const herd = takeHerd(s, g);
  const by = claim.by;
  // ves o vlastní vozy přijde (cizí vůz už nepatří žádné vsi – `won`)
  if (cartIds.length > 0) {
    out.events.push({
      villageId: s.home.villageId,
      day: s.day + 1,
      ref: `journey:${s.id}:${tick}:${out.events.length}`,
      body: { kind: 'cart-lost', refId: s.id, cartIds },
    });
  }
  (out.adoptions ??= []).push({
    playerId: by.playerId,
    villageId: by.villageId,
    tick,
    body: {
      kind: 'adopt',
      adoptId: `herd:${s.id}:${g.id}:${tick}`,
      cell,
      pos,
      people: [],
      animals: herd.map((a) => ({ species: a.species, villageId: by.person.villageId })),
      ...(taken.length > 0
        ? {
            carts: taken.map((c) => ({
              kind: c.kind,
              foodKg: c.foodKg,
              ...(c.builtDay === undefined ? {} : { builtDay: c.builtDay }),
              ...(c.lootKg === undefined ? {} : { lootKg: c.lootKg }),
            })),
          }
        : {}),
      herder: { villageId: by.person.villageId, personId: by.person.personId },
    },
  });
  return true;
}
