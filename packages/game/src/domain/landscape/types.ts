import type { PlacedPremiumAsset } from './premium/assets';
import type { PremiumType } from './premium/types';
import type { Spring, Wetland } from './wetlands';
import type { SkeletonSlice } from './skeleton/types';

export const LANDSCAPE_SIZE = 128;
export const CELL_SIZE_M = 15;

export type Surface = 'water' | 'forest' | 'meadow';
export const SURFACE_CODES = { water: 0, forest: 1, meadow: 2 } as const;
const SURFACES_BY_CODE: readonly Surface[] = ['water', 'forest', 'meadow'];

/** Verze vrstev generátoru – ukládají se u sídla, aby změna generátoru nepřepsala jeho krajinu. */
export interface LayerVersions {
  /**
   * 2 = skály u potoka (20. 10. 2026): skalní ostroh v ostrém ohybu, strmý nárazový břeh nebo
   * skalní stěna na vnější straně oblouku a na části map zaříznutý meandr s ostrožnou.
   */
  terrain: 1 | 2;
  /** 2 = víc kvalitní louky kolem vsi (18. 10. 2026). */
  vegetation: 1 | 2;
  /** 2 = úrodná niva a mírné svahy (18. 10. 2026). */
  fertility: 1 | 2;
  /**
   * Vrstva překážek (stromy, keře, kameny – `generateObstacles`). Chybí u sídel založených před
   * jejím vznikem – nová vrstva platí pro všechna sídla, takže u nich je to verze 1.
   */
  /** 2 = navíc suť a skály na skalních stěnách u potoka (s terénem 2, 20. 10. 2026). */
  obstacles?: 1 | 2;
  /**
   * Prémiový průchod (premium-landscapes.md – Generátor) – platí jen pro krajinu s prémiovým
   * typem, chybí = 1. Průměrná krajina (bez typu) ho nemá a nic se jí nemění. 2 = prémie na
   * kostře (world-skeleton.md – Mapa z kostry): typ kostry jen na svém místě kostry (výřez),
   * ostatní typy jako ve verzi 1 jen na suché mapě.
   */
  premium?: 1 | 2;
  /**
   * Mapa z kostry světa (world-skeleton.md – Uložení, verze vrstev): 1 = terén „řeka první“
   * z výřezu (`skeleton/terrain.ts`). Jen u map s neprázdným výřezem – suchá mapa ji nemá
   * a generuje se jako dřív; výřez bez verze nebo verze bez výřezu = `RangeError`.
   */
  skeleton?: 1;
}
/** Verze vrstvy kostry pro nové mapy s výřezem. */
export const SKELETON_LAYER_VERSION = 1;
/** Verze vrstev pro nová sídla. */
export const CURRENT_LAYER_VERSIONS: LayerVersions = {
  terrain: 2,
  vegetation: 2,
  fertility: 2,
  obstacles: 2,
};
/** Verze vrstev nových sídel do 20. 10. 2026 (víc louky, bez skal u potoka) – pro srovnání. */
export const PREVIOUS_LAYER_VERSIONS: LayerVersions = {
  terrain: 1,
  vegetation: 2,
  fertility: 2,
  obstacles: 1,
};
/** Verze vrstev sídel založených do 18. 10. 2026 – jejich krajina se generuje dál stejně. */
export const INITIAL_LAYER_VERSIONS: LayerVersions = {
  terrain: 1,
  vegetation: 1,
  fertility: 1,
  obstacles: 1,
};

/** Seed a verze vrstvy překážek, ze kterých ji `generateObstacles` vygeneruje (líně). */
export interface ObstacleLayerSeed {
  readonly seed: number;
  readonly version: 1 | 2;
}

/**
 * Bod osy potoka, seřazené po proudu. Souřadnice v políčkách (celé číslo = střed políčka),
 * šířky v políčkách: levý břeh leží ve směru (−ty, tx) od směru toku (tx, ty).
 */
/**
 * Rameno řeky mimo toky kostry – osa `rivers[river]`. Pás meandrů říční nivy (`skeleton/meanders.ts`):
 * `oxbow` = slepé rameno, odškrcená smyčka se stojatou vodou spojená s řekou jen dolním koncem
 * (poslední bod osy leží na ose hlavního toku); `island` = užší rameno kolem ostrova (první
 * i poslední bod na ose hlavního toku, uprostřed brod). Ostatní mapy s řekou (`skeleton/side-arms.ts`):
 * `island` kolem malého ostrůvku a `cutoff` = slepé rameno, které se s řekou nespojuje vůbec.
 */
export interface RiverArm {
  readonly river: number;
  readonly kind: 'oxbow' | 'cutoff' | 'island';
}

export interface StreamPoint {
  readonly x: number;
  readonly y: number;
  /** Vzdálenost levého a pravého okraje vody od osy (políčka) – břehy meandrují každý jinak. */
  readonly halfWidthLeft: number;
  readonly halfWidthRight: number;
  /** Hladina (m nad nejnižším políčkem krajiny); po proudu nestoupá. */
  readonly level: number;
  /** Mělčina nebo brod – široký mělký úsek (rákos, štěrk), ne tůň. */
  readonly shallow: boolean;
  /**
   * Výška strmého břehu nad hladinou vlevo a vpravo (m) – nárazový břeh, skalní stěna, skalní
   * ostroh nebo stěna ostrožny (terén 2, 0 = bez stěny). Chybí u krajin terénu 1.
   */
  readonly bankLeft?: number;
  readonly bankRight?: number;
}

/**
 * Ostrožna (terén 2): výběžek nad tokem – plocha nahoře rovná nebo mírná, ze 2–3 stran prudké
 * svahy a skalní stěny k vodě, na jedné straně úzká šíje do okolí. Zatím bez herní funkce – místo
 * pro budoucí hradiště (vision.md) a základ zvláštních míst krajiny. Souřadnice v políčkách jako
 * `villageSite`.
 */
export interface Promontory {
  /**
   * Jak ostrožna vznikla: `meander` = jádro zaříznutého meandru (smyčka potoka, terén 2),
   * `confluence` = ostrožna mezi řekou a potokem
   * nad soutokem (prémiové krajiny – `premium/river.ts`) a `mountain-pass` = ostrožna v ústí
   * horského průsmyku, výběžek masivu do údolí (`premium/relief.ts` – `PASS_HILL`),
   * `floodplain-terrace` = nízká terasa v jádru velkého meandru řeky nad nivou (říční niva –
   * `premium/river-floodplain.ts`), `meander-spur` = skalní ostrožna v jádru zaklesnutého meandru
   * řeky (`premium/meander-spur.ts`), `stream-confluence` = ostrožna v klínu soutoku potoka mapy
   * s přítokem (průměrná krajina, terén 2 – `stream-confluence.ts`). Data jsou pro všechny stejná.
   */
  readonly kind:
    | 'meander'
    | 'stream-confluence'
    | 'confluence'
    | 'mountain-pass'
    | 'floodplain-terrace'
    | 'meander-spur';
  /** Obrys plochy nahoře (políčka), uzavřený mnohoúhelník. */
  readonly outline: readonly { x: number; y: number }[];
  /** Šíje – konce nejužšího místa, kudy ostrožna souvisí s okolím (políčka). */
  readonly neck: readonly [{ x: number; y: number }, { x: number; y: number }];
  /** Střed plochy (políčka). */
  readonly center: { x: number; y: number };
  /** Výška plochy nad hladinou potoka u ostrožny (m). */
  readonly heightM: number;
  /** Plocha nahoře (ha). */
  readonly areaHa: number;
  /**
   * Plocha plošiny podle losu ze seedu (ha, jen soutok na kostře – `SKELETON_CONFLUENCE.plateauHa`):
   * kontrola typu chce změřenou plochu aspoň `plateauMinShare` z ní.
   */
  readonly targetHa?: number;
  /**
   * Podoba skalního meandru (jen `meander-spur`, premium-landscapes.md – Dvě
   * podoby): `loket` = jeden velký meandr, plošina pro hrad i celé město; `krumlov` = hrad na
   * ostrožně a město na rovině ve vedlejší smyčce (`town`).
   */
  readonly form?: MeanderSpurForm;
  /** Krumlov: rovina města na dně údolí nad povodní ve vedlejší smyčce (políčka, m nad hladinou). */
  readonly town?: TownPlain;
}

/** Ostrožny potoka průměrné krajiny (smyčka, soutok potoků) – ne plošiny prémiových typů. */
export const STREAM_PROMONTORY_KINDS: readonly Promontory['kind'][] = [
  'meander',
  'stream-confluence',
];

/** Podoba skalního meandru – los ze seedu napůl (`skeleton/meanders.ts`). */
export type MeanderSpurForm = 'loket' | 'krumlov';

/** Rovina města podoby Krumlov – obrys plochy (políčka), střed, plocha a výška nad hladinou řeky. */
export interface TownPlain {
  readonly outline: readonly { x: number; y: number }[];
  readonly center: { x: number; y: number };
  readonly areaHa: number;
  readonly heightM: number;
}

/** Krajina sídla – mřížka size × size, index políčka y * size + x. */
export interface Landscape {
  readonly size: number;
  readonly cellSizeM: number;
  /** Metry nad nejnižším políčkem krajiny. */
  readonly heights: Float32Array;
  /** Kódy povrchu podle SURFACE_CODES. */
  readonly surface: Uint8Array;
  /** Úrodnost půdy 0–100. */
  readonly fertility: Uint8Array;
  /** Střed místa, kde se dá založit vesnice. */
  readonly villageSite: { x: number; y: number };
  /** Osa potoka s šířkou břehů a hladinou (pro vykreslení koryta). */
  readonly stream: readonly StreamPoint[];
  /**
   * Přítok potoka mapy (soutok potoků s ostrožnou – terén 2, landscape.md – Místa pro hrad
   * v průměrné krajině): menší potok od okraje mapy po proudu do potoka, ve stejném tvaru jako
   * `stream` (bez skalních stěn), poslední bod u osy potoka. Dotazy na vodu ho berou s potokem
   * (`streamCenterline`). Chybí = mapa bez soutoku.
   */
  readonly tributary?: readonly StreamPoint[];
  /**
   * Osa řeky (prémiové krajiny s řekou, brodem pod vyvýšeninou a soutokem –
   * `premium/river.ts`) ve stejném tvaru jako osa potoka: od okraje k okraji po proudu, šířky
   * břehů, hladina, brody (`shallow`) a výšky stěn. Chybí = krajina bez řeky. Vodní políčka řeky
   * jsou vodou povrchu jako potok.
   */
  readonly river?: readonly StreamPoint[];
  /**
   * Osy řek kostry světa (mapa s řekou kostry – `skeleton/rivers.ts`) ve stejném tvaru jako
   * `river`: hlavní tok první (od vtoku nebo pramene k výtoku), pak přítoky, které do něj ústí.
   * Chybí = mapa bez řeky kostry. Všechny řeky mapy (i prémiovou) dá `riversOf`. Říční niva
   * (`skeleton/meanders.ts`) má za hlavním tokem i ramena pásu meandrů (`riverArms`).
   */
  readonly rivers?: readonly (readonly StreamPoint[])[];
  /** Slepá ramena a ramena kolem ostrovů v `rivers` (`RiverArm`); chybí = žádná. */
  readonly riverArms?: readonly RiverArm[];
  /**
   * Výřez kostry světa, ze kterého mapa vznikla (řeky a stezky na okraji); chybí = suchá mapa.
   * Mapa jen se stezkou má terén suché mapy a výřez nese pro stezku.
   */
  readonly skeleton?: SkeletonSlice;
  /**
   * Vrstva překážek se negeneruje s krajinou (stovky ms) – až když je potřeba, ze seedu a verze
   * (`obstaclesOf`). null = krajina bez překážek (ručně vyrobená krajina v testech).
   */
  readonly obstacleLayer: ObstacleLayerSeed | null;
  /** Ostrožny (terén 2, může být prázdné); chybí u krajin terénu 1. */
  readonly promontories?: readonly Promontory[];
  /**
   * Mokřady v nivě (terén 2 – `wetlands.ts`, `wetlandsOf`): mokrá louka (povrch louka) a tůňky
   * (povrch voda). Chybí u krajin terénu 1 a map bez vody.
   */
  readonly wetlands?: readonly Wetland[];
  /** Prameniště (terén 2 – `springsOf`): tůňka (povrch voda) a stružka k vodě (není voda). */
  readonly springs?: readonly Spring[];
  /**
   * Prémiový typ krajiny lidského hráče (premium-landscapes.md); chybí = průměrná krajina.
   * Jde přenosem i do prohlížeče – prvky typu (`premiumFeaturesOf`) i vrstva překážek krajiny
   * s typem tak vyjdou na obou stranách stejně.
   */
  readonly premium?: PremiumType;
  /**
   * Assety krajiny s velikostí (premium-landscapes.md – Kalibrace; `premium/assets.ts`) – jen ty,
   * které se na mapu vešly; chybí = žádné. Odvozené při generování z typu a pokusu (sídlo je
   * neukládá), jde přenosem do prohlížeče jako typ.
   */
  readonly assets?: readonly PlacedPremiumAsset[];
}

/** Ostrožny krajiny – u krajin bez nich (terén 1) prázdný seznam. */
export function promontoriesOf(landscape: Pick<Landscape, 'promontories'>): readonly Promontory[] {
  return landscape.promontories ?? [];
}

export function surfaceAt(landscape: Landscape, x: number, y: number): Surface {
  return SURFACES_BY_CODE[landscape.surface[y * landscape.size + x]!]!;
}
