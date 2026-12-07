import { CARAVANS, type TradeGood, type TradeGoods, type TravellerOnCell } from '@bohemia/game';
import { MERCHANT_CARTS } from './scene/travellers';
import type { SceneExpedition } from './village-view';

// Panel karavany (markets.md – Dálkové karavany, Panel karavany; Martin 6. 12. 2026: „Panel
// karavany ukáže, kdo to je, lidi, vozy, zvířata, co vezou a kam jdou.“ – „Ano“): co panel ukáže
// o vybrané karavaně – z odpovědi `/api/travellers` (karavany kupců, nohy registru cest) a výprav
// vsi scény (`SceneExpedition`, karavana vsi – scene/caravan.ts). Cizí karavana je jen přehled.

/** Výběr karavany výpravy vsi scény (kreslí ji ves – `SceneExpedition.id`), ne nohy registru. */
export function ownCaravanKey(expeditionId: number | string): string {
  return `own:${expeditionId}`;
}

/**
 * Předpona klíčů postav karavany výpravy vsi vybrané klíčem `key` (`ownCaravanKey` – postavy
 * `caravan:<id>:<začátek jízdy>:…`, scene/caravan.ts – `caravanKey`): kroužky pod jejími lidmi
 * kreslí ves (villagers.ts). Karavana kupců, cesta jiné vsi a žádný výběr – null.
 */
export function ownCaravanFigures(key: string | null): string | null {
  const prefix = ownCaravanKey('');
  return key?.startsWith(prefix) ? `caravan:${key.slice(prefix.length)}:` : null;
}

/** Kam karavana jde: do vsi (jméno), domů, ven ze světa. */
export type CaravanDestination =
  { kind: 'village'; name: string } | { kind: 'home' } | { kind: 'out' };

export interface CaravanPanel {
  /** Kdo to je: cizí kupci, lidé vsi scény (výprava, zásilka, lidé na cestě), lidé jiné vsi. */
  who: 'merchants' | 'own' | 'other';
  /** Jméno domovské vsi cizí cesty; kupci a ves scény null. */
  home: string | null;
  people: number;
  carts: number;
  /** Zvířata – voli spřežení kupců, dobytek a vedení koně cesty. */
  animals: number;
  /**
   * Co vezou (ikony zboží s čísly): výprava vsi scény, kupci náklad karavany v ruce
   * (`TravellerOnCell.cargo` – plán 2026-12-06-merchant-economy, Úloha 3b; měšec ne – panel podle
   * schváleného návrhu, návrh Clauda); nohy registru náklad nenesou.
   */
  goods: { good: TradeGood; amount: number }[];
  /** Kam jdou; null – neví se (cizí cesta tam – registr cíl nenese). */
  to: CaravanDestination | null;
  /**
   * Tlačítko Domů (trade.md – Jak je postavené, Návrat výpravy; Martin 6. 12. 2026: „U výpravy tvé
   * vsi bude navíc tlačítko Domů.“): id výpravy vsi, která jde ven a dá se otočit; chybí – tlačítko
   * není (cizí karavana, cesta zpět, výprava, která se otočit nedá).
   */
  turnable?: number;
}

/** Zboží s kladným množstvím v pořadí klíčů. */
function goodsOf(goods: TradeGoods | undefined): { good: TradeGood; amount: number }[] {
  return Object.entries(goods ?? {}).flatMap(([good, amount]) =>
    amount !== undefined && amount > 0 ? [{ good: good as TradeGood, amount }] : [],
  );
}

/** Karavana výpravy vsi scény – posádka z registru (je-li noha na mapě), jinak ze stavu vsi. */
function ownPanel(
  e: SceneExpedition,
  travellers: readonly TravellerOnCell[],
  villageId: string | null,
): CaravanPanel {
  const leg = travellers.find(
    (t) => t.expeditionId !== undefined && t.expeditionId === e.id && t.homeVillageId === villageId,
  );
  const back = leg?.back === true || e.home === 'turned';
  const herd = e.cattle ? (back ? e.cattle.back : e.cattle.out) : { cows: 0, oxen: 0 };
  return {
    who: 'own',
    home: null,
    people: leg?.party?.people ?? e.porters + e.carts.length * e.cartCrew,
    carts: leg?.party?.carts ?? e.carts.length,
    animals: leg?.party ? leg.party.cattle + leg.party.horses : herd.cows + herd.oxen,
    goods: goodsOf(back ? e.goods?.back : e.goods?.out),
    to: back ? { kind: 'home' } : e.trip ? { kind: 'village', name: e.trip.to } : null,
    ...(!back && e.home === 'ready' && typeof e.id === 'number' ? { turnable: e.id } : {}),
  };
}

/**
 * Panel vybrané karavany `key` (klíč z `/api/travellers`, nebo `ownCaravanKey` výpravy vsi scény);
 * karavana, která už mapou nejde, null.
 */
export function caravanPanel(
  key: string,
  travellers: readonly TravellerOnCell[],
  villageId: string | null,
  expeditions: readonly SceneExpedition[],
): CaravanPanel | null {
  const own = expeditions.find((e) => ownCaravanKey(e.id) === key);
  if (own) return ownPanel(own, travellers, villageId);
  const t = travellers.find((x) => x.key === key);
  if (!t) return null;
  if (t.kind === 'caravan') {
    return {
      who: 'merchants',
      home: null,
      people: CARAVANS.people,
      carts: MERCHANT_CARTS,
      animals: CARAVANS.animals,
      goods: goodsOf(t.cargo),
      to:
        t.toVillageId === undefined
          ? { kind: 'out' }
          : t.toName !== undefined
            ? { kind: 'village', name: t.toName }
            : null,
    };
  }
  const party = t.party ?? { people: 0, carts: 0, cattle: 0, horses: 0 };
  const mine = t.homeVillageId !== undefined && t.homeVillageId === villageId;
  // výprava vsi scény na jiné mapě – Domů jako u karavany na domovské mapě
  const trip = mine ? expeditions.find((e) => e.id === t.expeditionId) : undefined;
  const back = t.back === true || trip?.home === 'turned';
  return {
    who: mine ? 'own' : 'other',
    home: mine ? null : (t.homeName ?? null),
    people: party.people,
    carts: party.carts,
    animals: party.cattle + party.horses,
    goods: [],
    to: back ? { kind: 'home' } : null,
    ...(!back && trip?.home === 'ready' && typeof trip.id === 'number'
      ? { turnable: trip.id }
      : {}),
  };
}
