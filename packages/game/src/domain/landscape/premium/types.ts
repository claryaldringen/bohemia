import type { SeatSlot } from '../../world/skeleton/sites';

/**
 * Typy prémiových krajin (premium-landscapes.md – Kalibrace; Martin 2. 12. 2026: „Považujme za
 * prémiové ty 4 typy“) – krajina přidělená lidskému hráči. Ostatní dřívější typy jsou assety
 * (`assets.ts`), vyvýšenina nad brodem a posvátná hora zanikly (tvar krajiny, ne asset).
 */
export type PremiumType = 'mountain-pass' | 'river-floodplain' | 'meander-spur' | 'confluence';

/**
 * Místa kostry, na kterých typ v prémiovém průchodu 2 jedině vzniká (world-skeleton.md – Hustota
 * a stejné podmínky, Mapa z kostry): soutok na řece, horský průsmyk na stezce, říční niva a skalní
 * meandr na brodu i na řece bez stezky (Martin 2. 12. 2026 na otázku „Můžou niva a meandr stát
 * i na řece bez obchodní stezky?“: „Ano, dejme u nich stezku jako jeden z assetů“ – stezka kostry
 * je u nich asset `trail`, `skeletonAssets`). Suchá mapa (`'dry'`) prémii nedostane. Řeka
 * v ohybu (`'bend'`, jen při umístění nového sídla – `worldSeatSlot`) dá jen soutok: tvar nivy
 * a meandru se do ohybu často nevejde (návrh Clauda 3. 12. 2026, oprava – ne nové pravidlo).
 */
export const SKELETON_PREMIUM_SLOTS: Readonly<Record<PremiumType, readonly SeatSlot[]>> = {
  confluence: ['river', 'bend'],
  'mountain-pass': ['trail'],
  'river-floodplain': ['ford', 'river'],
  'meander-spur': ['ford', 'river'],
};

/** Kotva rozvoje – co se v prémiové krajině časem vyplatí postavit. */
export type PremiumAnchor =
  'hillfort' | 'market-town' | 'mining-town' | 'large-village' | 'cult-site' | 'castle';

export interface PremiumTypeInfo {
  /** Název typu pro hráče. */
  readonly name: string;
  /** Typ s kostrou světa (řeka nebo stezka navazující mezi mapami). */
  readonly skeleton: boolean;
  readonly anchor: PremiumAnchor;
  /** Účinek hned podle spec (sloupec „Hned“ není „nic“), ne až s pozdější mechanikou. */
  readonly immediate: boolean;
}

export type PremiumSiteKind =
  | 'deposit'
  | 'gold-placer'
  | 'river'
  | 'ford'
  | 'route'
  | 'pass'
  | 'confluence'
  | 'island'
  | 'town-plain'
  | 'promontory'
  | 'bee-trees'
  | 'hunting-ground'
  | 'quarry'
  | 'iron-ore'
  | 'clay';

/** Prvek prémiové krajiny: poloha ve světě (m) a volitelně obrys či osa. */
export interface PremiumSite {
  readonly kind: PremiumSiteKind;
  readonly x: number;
  readonly z: number;
  readonly outline?: readonly [number, number][];
  readonly line?: readonly [number, number][];
  /** Rudiště: výchoz horní rudy na svahu (průsmyk), ne bažinná ruda u potoka – scéna ho kreslí jako skalky. */
  readonly outcrop?: true;
}

/**
 * Prvky prémiové krajiny: prvky typu a za nimi prvky assetů v pořadí seznamu assetů krajiny
 * (`Landscape.assets`). Krajina jen s assety (bez typu – testy a vývojová stránka) typ nemá.
 */
export interface PremiumFeatures {
  readonly type?: PremiumType;
  readonly sites: readonly PremiumSite[];
}
