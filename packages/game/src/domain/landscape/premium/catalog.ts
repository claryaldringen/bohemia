import type { Landscape } from '../types';
import type { PremiumType, PremiumTypeInfo } from './types';

/**
 * Čtyři prémiové typy (premium-landscapes.md – Kalibrace; Martin 2. 12. 2026: „Považujme za
 * prémiové ty 4 typy“) v pořadí specifikace. Všechny potřebují kostru světa.
 */
export const PREMIUM_TYPES: readonly PremiumType[] = [
  'mountain-pass',
  'river-floodplain',
  'meander-spur',
  'confluence',
];

/** Katalog typů: názvy a kotvy podle tabulky Typy krajin. */
export const PREMIUM_CATALOG: Record<PremiumType, PremiumTypeInfo> = {
  'mountain-pass': {
    name: 'Horský průsmyk s obchodní stezkou',
    skeleton: true,
    anchor: 'hillfort',
    immediate: true,
  },
  // Libice nad Cidlinou, Mikulčice (Martin 30. 11. 2026) – hned víc obilí; cesta od počátku jen
  // na brodu (obchodní stezka je asset – `skeletonAssets`, Martin 2. 12. 2026).
  'river-floodplain': {
    name: 'Říční niva',
    skeleton: true,
    anchor: 'hillfort',
    immediate: true,
  },
  // Český Krumlov, Loket, Rožmberk (Martin 30. 11. 2026) – hned ostrožna; cesta od počátku jen
  // na brodu (obchodní stezka je asset – `skeletonAssets`, Martin 2. 12. 2026).
  'meander-spur': {
    name: 'Skalní meandr',
    skeleton: true,
    anchor: 'castle',
    immediate: true,
  },
  confluence: {
    name: 'Soutok dvou toků',
    skeleton: true,
    anchor: 'hillfort',
    immediate: true,
  },
};

/**
 * Lužní les a doubravy (druhy stromů vrstvy překážek, žaludy pro prasata) patří k tvaru nivy, ne
 * do zásoby assetů (Martin 2. 12. 2026: „lužní les vynech - ten je jenom na nivě“): niva je má
 * vždy, jiný typ nikdy.
 */
export function hasOakForest(l: Pick<Landscape, 'premium'>): boolean {
  return l.premium === 'river-floodplain';
}

const KNOWN: ReadonlySet<string> = new Set(PREMIUM_TYPES);

/**
 * Prémiový typ z uloženého textu (`settlement.premium_type`): typ, který zanikl (dřívější typy
 * na suché mapě, vyvýšenina nad brodem, posvátná hora – Kalibrace 2. 12. 2026), je null – sídlo
 * se pak načte jako průměrná krajina bez prémie (návrh Clauda; dřívější typy jen ve vývojové DB).
 */
export function premiumTypeOf(value: string | null | undefined): PremiumType | null {
  return value !== null && value !== undefined && KNOWN.has(value) ? (value as PremiumType) : null;
}
