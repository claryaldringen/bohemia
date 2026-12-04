import { addCart } from './carts';
import { NO_STOCKS, cartAwaitingIron, cartIronBarsKg, occupiedWorkshops } from './crafts';
import { CART_IRON } from '../rules';
import type {
  CartKind,
  ChronicleEvent,
  CraftStocks,
  Dwelling,
  IronTrip,
  LaborTarget,
  VillageState,
  Workshop,
} from '../types';

// Kování vozů (wagons.md – Kování vozů; Martin 20. 10. 2026: „Ano. A taky přidej tedy pravidlo,
// že vozy mají železnou složku“; podrobnosti návrh Clauda). Vůz má kování (osy, hřeby, obruče
// a kování nábojů) – dvoukolák 3 kg, čtyřkolák 6 kg. Kování vyrábí kovář (Martin 4. 12. 2026:
// „Hřivna je polotovar. Kování na vůz vyrábí kovář.“): vlastní kovář ho kove z hřiven vsi (1,2 kg
// hřiven na kg – production-chains.md, Kovář; chybí-li, na zakázku taví a překovává přednostně –
// `smithBarsTargetKg`); ves bez kováře si pro hotové kování pošle vesničany ke kováři jiné vsi
// okolí (`villager-trips.ts` – nástroje s `MarketTrip.cartIronKg`), hřivny bez kováře vůz
// nedokončí. Tesař vůz rozdělá; s hotovou dřevěnou prací čeká na kování a dělá zatím dřevěné
// nářadí. Bez okolí ves bez kováře vůz nedokončí (Martin 22. 11. 2026: „Ves by měla být schopná
// přežít a rozvíjet se dle současných pravidel i bez obchodu“). Cesta pro kování, uložená ve starší
// vsi, doběhne (`cartIronDay` krok 1). Kroky mutují stav (volat na klonu), den po dni,
// deterministicky.

/** Tolerance proti chybám desetinných čísel. */
const EPSILON = 1e-9;

/** Kolik kování vůz potřebuje (kg). */
export function cartIronKg(kind: CartKind): number {
  return CART_IRON.kg[kind];
}

/**
 * Kolik lidí z vsi je dnes s cestami pro kování pryč (wagons.md – Kování vozů): nosiči a sedlák
 * s vozem – chybí v práci vsi po celou cestu jako skupiny nákupu u sousedů. Tesař nebo jeho syn
 * se nepočítá (chybí v dílně – `ironTravellers`).
 */
export function ironTripHelpers(state: Pick<VillageState, 'dwellings'>): number {
  let n = 0;
  for (const d of state.dwellings) {
    const trip = d.workshop?.ironTrip;
    if (trip) n += ironTripCrew(trip);
  }
  return n;
}

/** Lidé z vsi u jedné cesty pro kování – nosiči, nebo sedlák s vozem. */
function ironTripCrew(trip: Pick<IronTrip, 'porters' | 'cartId'>): number {
  return (trip.porters ?? 0) + (trip.cartId !== undefined ? CART_IRON.cartCrew : 0);
}

/**
 * Cesty pro kování dne v rozdělení práce (činnost `trade` – jako nákup u sousedů): kam jde skupina
 * (stezka, kraj mapy) a kolik lidí z vsi s ní je. Jen cesty s nosiči nebo
 * vozem.
 */
export function ironTripShares(
  state: Pick<VillageState, 'dwellings'>,
): { target: LaborTarget; manDays: number }[] {
  const out: { target: LaborTarget; manDays: number }[] = [];
  for (const d of state.dwellings) {
    const trip = d.workshop?.ironTrip;
    if (!trip) continue;
    const manDays = ironTripCrew(trip);
    if (manDays <= 0) continue;
    const to = trip.to;
    const target: LaborTarget =
      to.trailId !== null
        ? { kind: 'trail', id: to.trailId }
        : { kind: 'edge', direction: to.direction, ...to.edge };
    out.push({ target, manDays });
  }
  return out;
}

/** Dokončí vůz s kováním (mutuje stav): vůz přibude do vozů vsi, kronika `cart-made`. */
function finishCart(state: VillageState, workshop: Workshop, day: number): ChronicleEvent {
  const kind = workshop.cart!.kind;
  addCart(state, kind, day);
  workshop.cart = null;
  return { day, kind: 'cart-made', cart: kind };
}

/**
 * Kování vozů dne (mutuje stav – krok dne po práci; wagons.md – Kování vozů), po dílnách tesařů:
 * 1. kdo šel pro kování (cesta uložená ve starší vsi), ujde den – po návratu přinese kování
 *    a vůz je hotový (`iron-brought`, `cart-made`); kdo cestou zemřel nebo z vsi odešel, kování
 *    nepřinese (vůz čeká dál),
 * 2. vůz s hotovou dřevěnou prací vezme hotové kování od kováře jiné vsi (`CraftStocks.cartIronKg`),
 *    nebo – má-li ves kováře (obývaná kovárna) – kování z hřiven vsi (`cartIronBarsKg` –
 *    production-chains.md, Kovář), když jich je dost – hotový,
 * 3. jinak vůz čeká – na kování od vesničanů (`villager-trips.ts`), nebo na hřivny kováře.
 */
export function cartIronDay(state: VillageState, day: number): ChronicleEvent[] {
  const carpenters = state.dwellings.filter(
    (d) => d.workshop?.craft === 'carpenter' && (d.workshop.ironTrip || d.workshop.cart),
  );
  if (carpenters.length === 0) return [];
  const events: ChronicleEvent[] = [];
  // má ves kováře (obývaná kovárna)? – jen on kove kování z hřiven (počítá se, až je potřeba)
  let smith: boolean | undefined;
  carpenters.sort((a, b) => a.id - b.id);
  for (const dwelling of carpenters) {
    const workshop = dwelling.workshop!;
    const trip = workshop.ironTrip;
    if (trip) {
      if (!state.people.some((p) => p.id === trip.personId)) {
        workshop.ironTrip = null;
      } else {
        trip.done += 1;
        if (trip.done < trip.days) continue;
        workshop.ironTrip = null;
        if (workshop.cart) {
          events.push({ day, kind: 'iron-brought', cart: workshop.cart.kind, son: trip.son });
          events.push(finishCart(state, workshop, day));
        }
        continue;
      }
    }
    if (!cartAwaitingIron(workshop)) continue;
    const kind = workshop.cart!.kind;
    const stocks = state.crafts ?? NO_STOCKS;
    const iron = cartIronKg(kind);
    if ((stocks.cartIronKg ?? 0) + EPSILON >= iron) {
      // hotové kování od kováře jiné vsi (výprava vesničanů – Martin 4. 12. 2026)
      const left = (stocks.cartIronKg ?? 0) - iron;
      const next: CraftStocks = { ...stocks, cartIronKg: left };
      if (left <= EPSILON) delete next.cartIronKg;
      state.crafts = next;
      events.push(finishCart(state, workshop, day));
      continue;
    }
    const bars = cartIronBarsKg(kind);
    smith ??= occupiedWorkshops(state, 'smith').length > 0;
    if (smith && (stocks.ironBarsKg ?? 0) + EPSILON >= bars) {
      // kování z hřiven vsi – od vlastního kováře (production-chains.md – Kovář)
      state.crafts = { ...stocks, ironBarsKg: Math.max(0, (stocks.ironBarsKg ?? 0) - bars) };
      events.push(finishCart(state, workshop, day));
    }
  }
  return events;
}

/**
 * Kolik hotového kování ves ještě shání (kg – wagons.md, Kování vozů): kování vozů, které čekají na
 * kování a pro které nikdo nejde jinam (`ironTrip`), bez hotového kování doma (`cartIronKg`)
 * a kování, které vezou výpravy vesničanů na cestě (`MarketTrip.cartIronKg`).
 */
export function cartIronShortKg(
  state: Pick<VillageState, 'dwellings' | 'crafts' | 'trade'>,
): number {
  let kg = 0;
  for (const d of state.dwellings) {
    const workshop = d.workshop;
    if (workshop?.craft !== 'carpenter' || workshop.ironTrip || !cartAwaitingIron(workshop)) {
      continue;
    }
    kg += cartIronKg(workshop.cart!.kind);
  }
  if (kg <= 0) return 0;
  kg -= state.crafts?.cartIronKg ?? 0;
  for (const e of state.trade?.expeditions ?? []) {
    if (e.kind === 'market' && e.by === 'villagers') kg -= e.market?.cartIronKg ?? 0;
  }
  return Math.max(0, kg);
}

/** Kolik dní cesty pro kování ještě zbývá (panel). */
export function ironTripDaysLeft(trip: Pick<IronTrip, 'days' | 'done'>): number {
  return Math.max(0, trip.days - trip.done);
}

/**
 * Čára cesty pro kování krajinou (scéna – postava jako karavana nákupu u sousedů): od dílny tesaře
 * rovně k bodu na kraji mapy; po zemské stezce null.
 */
export function ironTripLine(
  dwelling: Pick<Dwelling, 'position'>,
  trip: Pick<IronTrip, 'to'>,
): { x: number; z: number }[] | null {
  const from = { x: dwelling.position.x, z: dwelling.position.z };
  if (trip.to.trailId !== null) return null;
  return [from, { ...trip.to.edge }];
}

/**
 * Převod vsi uložené v době, kdy rod mohl mít vsi na téže mapě (zrušeno – migration.md): cesta
 * pro kování ke kovárně jiné vsi (`to.kind === 'village'`) se zahodí (vůz čeká na kování, tesař
 * se vrátí k práci) a zbylý přehled sousedních vsí `neighbours` (dřív jen dočasný pohled) se
 * odebere. Bez čeho převádět, vrátí tentýž objekt; idempotentní.
 */
export function withoutSameMapVillages(state: VillageState): VillageState {
  const legacy = state as VillageState & { neighbours?: unknown };
  const staleTrip = (trip: unknown): boolean =>
    (trip as { to?: { kind?: string } } | null | undefined)?.to?.kind === 'village';
  const stale = state.dwellings.some((d) => staleTrip(d.workshop?.ironTrip));
  if (legacy.neighbours === undefined && !stale) return state;
  const next: VillageState & { neighbours?: unknown } = { ...state };
  delete next.neighbours;
  if (stale) {
    next.dwellings = state.dwellings.map((d) =>
      d.workshop && staleTrip(d.workshop.ironTrip)
        ? { ...d, workshop: { ...d.workshop, ironTrip: null } }
        : d,
    );
  }
  return next;
}
