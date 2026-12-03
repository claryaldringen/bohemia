import {
  PREMIUM_CATALOG,
  TRAIL_ASSET_TYPES,
  type PremiumAsset,
  type PremiumFeatures,
  type PremiumSiteKind,
  type PremiumType,
} from '@bohemia/game';
import type { NoticeLine } from '@/components/game/hud/NoticeLines';

// Co hráč vidí z prémiové krajiny (premium-landscapes.md – Co hráč vidí): ikona typu, krátký
// název pod portrétem a co místo dává hned a později – slova jen v popiscích (UI jako 0 A.D.).
// Jediná věta je představení krajiny při prvním vstupu do hry. Prvek assetu (ložisko, rudiště,
// brtě… – premium-landscapes.md, Kalibrace) ukazuje asset, ne typ mapy.

/** Portrét typu (`tools/blender/icons.py` → `public/icons/premium/<typ>.png`). */
export function premiumIcon(type: PremiumType): string {
  return `/icons/premium/${type}.png`;
}

/** Komu prvek prémiové krajiny patří: typu mapy, nebo assetu. */
export type PremiumSource = { readonly type: PremiumType } | { readonly asset: PremiumAsset };

/**
 * Druhy prvků, které kladou assety (pravidla místa assetů – `asset-passes.ts`); prvky typu mapy
 * (brod, průsmyk, ostrožna…) mezi nimi nejsou.
 */
const SITE_ASSET: Partial<Record<PremiumSiteKind, PremiumAsset>> = {
  deposit: 'gold',
  'gold-placer': 'gold-placers',
  'iron-ore': 'iron-ore',
  clay: 'clay',
  quarry: 'quarry',
  'bee-trees': 'bee-trees',
  'hunting-ground': 'hunting-ground',
};

/**
 * Komu prvek patří – asset podle druhu prvku, jinak typ mapy; prvek typu bez typu null. Stezka
 * kostry (`route`) nivy a Skalního meandru je asset obchodní stezka (`TRAIL_ASSET_TYPES` –
 * Martin 2. 12. 2026: „Ano, dejme u nich stezku jako jeden z assetů“), u průsmyku patří typu.
 */
export function premiumSiteSource(
  features: PremiumFeatures,
  site: PremiumSiteKind,
): PremiumSource | null {
  const asset = SITE_ASSET[site];
  if (asset) return { asset };
  if (site === 'route' && features.type && TRAIL_ASSET_TYPES.has(features.type)) {
    return { asset: 'trail' };
  }
  return features.type ? { type: features.type } : null;
}

/**
 * Klíč portrétu prvku v `public/icons/premium/` – typ, nebo asset (ikony assetů jsou ikony
 * dřívějších typů, `tools/blender/icons.py`).
 */
export function premiumSourceIcon(source: PremiumSource): string {
  return 'asset' in source ? source.asset : source.type;
}

/**
 * Portrét prvku – obchodní stezka zatím vlastní ikonu nemá, ukazuje ikonu kupců
 * (`icons/resources/merchants.png`); ostatní `public/icons/premium/<klíč>.png`.
 */
export function premiumSourceSrc(source: PremiumSource): string {
  if ('asset' in source && source.asset === 'trail') return '/icons/resources/merchants.png';
  return `/icons/premium/${premiumSourceIcon(source)}.png`;
}

export interface PremiumTexts {
  /** Krátký název pod portrétem (celý název typu je v katalogu – popisek). */
  short: string;
  /** Co místo dává hned (sloupec „Hned“ spec); null – zatím nic. */
  now: string | null;
  /** Co přijde s pozdější mechanikou (sloupec „Později“); null – nic dalšího. */
  later: string | null;
}

/** Texty typů podle tabulek „Od Martina“ a „Další návrhy“ (premium-landscapes.md – Typy krajin). */
export const PREMIUM_TEXTS: Record<PremiumType, PremiumTexts> = {
  'mountain-pass': {
    short: 'Horský průsmyk',
    now: 'Cesta od počátku, ruda pro kováře, med a vosk z brtí, hojná zvěř v honitbě',
    later: 'Lom (kámen), zlato, mýto, obrana průsmyku, kupci ze vzdálených krajů',
  },
  // Prasata ze žaludů: 0,5 ha lesa nivy na prase vsi a dvojnásobný strop divokých prasat
  // (lužní les a doubravy nivy – `hasOakForest`).
  'river-floodplain': {
    short: 'Říční niva',
    now: 'Víc obilí z černozemě, víc prasat ze žaludů, hradiště na meandru',
    later: 'Čluny, trh, obrana, knížecí centrum',
  },
  // Český Krumlov, Loket, Rožmberk (Martin 30. 11. 2026) – hrad na skále v ohybu řeky.
  'meander-spur': {
    short: 'Skalní meandr',
    now: 'Skalní ostrožna v ohybu řeky nad brodem',
    later: 'Hrad, trh, obrana',
  },
  confluence: {
    short: 'Soutok',
    now: 'Dvě údolí s loukami, ostrožna',
    later: 'Křižovatka cest a řek, obchod',
  },
};

/** Texty assetů – dřívějších typů na suché mapě (premium-landscapes.md – Kalibrace). */
export const PREMIUM_ASSET_TEXTS: Record<PremiumAsset, PremiumTexts> = {
  gold: { short: 'Ložisko zlata', now: null, later: 'S hornictvím hodně zlata' },
  'gold-placers': {
    short: 'Zlatonosný potok',
    now: null,
    later: 'Rýžování zlata – málo, ale brzy',
  },
  'iron-ore': {
    short: 'Bohatá ruda',
    now: 'Kovář potřebuje méně rudy – levnější nástroje',
    later: 'Prodej železa a nástrojů',
  },
  clay: { short: 'Dobrá hlína', now: 'Hrnčíř potřebuje méně hlíny', later: 'Prodej keramiky' },
  'bee-trees': { short: 'Brtě', now: 'Med a vosk z brtí – do jídla a na prodej', later: null },
  'hunting-ground': {
    short: 'Hojná zvěř',
    now: 'Honitba – víc jelenů, prasat a lišek: maso, kůže a kožešiny z lovu',
    later: 'Kuny a bobři',
  },
  quarry: { short: 'Lom', now: null, later: 'Kamenné stavby – hrady, kostely' },
  chernozem: { short: 'Černozem', now: 'Úrodnější pole u vsi', later: null },
  // stezka kostry přes brod nivy a meandru (premium-landscapes.md – Kalibrace, Stezka jako asset;
  // markets.md – Mýto a cesty karavan)
  trail: {
    short: 'Obchodní stezka',
    now: 'Cesta od počátku přes brod, obchod až s trhem',
    later: 'Mýto z karavan',
  },
};

/** Texty prvku podle toho, komu patří. */
export function premiumSourceTexts(source: PremiumSource): PremiumTexts {
  return 'asset' in source ? PREMIUM_ASSET_TEXTS[source.asset] : PREMIUM_TEXTS[source.type];
}

/** Popisek ikony „hned“ v panelu prvku. */
export function premiumNowTip(source: PremiumSource): string {
  return `Hned: ${premiumSourceTexts(source).now ?? 'zatím nic'}`;
}

/** Popisek ikony „později“ v panelu prvku. */
export function premiumLaterTip(source: PremiumSource): string {
  return `Později: ${premiumSourceTexts(source).later ?? 'nic dalšího'}`;
}

/**
 * Jediná věta při prvním vstupu do hry: krajina rodu a co dává hned (typ bez účinku hned – co
 * přijde později).
 */
export function premiumIntroText(type: PremiumType): string {
  const { now, later } = PREMIUM_TEXTS[type];
  const what = now ?? (later ? `později ${later.charAt(0).toLowerCase()}${later.slice(1)}` : null);
  return what
    ? `Krajina rodu: ${PREMIUM_CATALOG[type].name} – ${what.charAt(0).toLowerCase()}${what.slice(1)}.`
    : `Krajina rodu: ${PREMIUM_CATALOG[type].name}.`;
}

/**
 * Představení krajiny při prvním vstupu do hry (sídlo s typem, ves ještě není založená) jako
 * mizející řádek upozornění s ikonou typu; jinak null.
 */
export function premiumIntroNotice(
  premium: PremiumType | undefined,
  hasVillage: boolean,
): Omit<NoticeLine, 'id'> | null {
  if (premium === undefined || hasVillage) return null;
  return {
    kind: 'premium-intro',
    tone: 'info',
    text: premiumIntroText(premium),
    icon: premiumIcon(premium),
  };
}
