// Počasí kraje a přírodní pohromy (disasters.md) – JSON-serializovatelné typy.

import type { HouseStock } from '../core/house-stores';
import type { BuildingGoods } from './types-capture';

/** Léto roku (disasters.md – Léto). */
export type SummerWeather = 'good' | 'normal' | 'dry' | 'drought' | 'wet' | 'wetHarvest';

/** Zima roku – prosinec až březen, patří k roku, ve kterém končí (disasters.md – Zima). */
export type WinterWeather = 'normal' | 'blackFrost' | 'long';

/** Stupeň roční nejvyšší vody podle doby návratu (disasters.md – Povodeň potoka). */
export type FloodLevel =
  'small' | 'five' | 'twenty' | 'hundred' | 'twoHundred' | 'fiveHundred' | 'thousand';

/**
 * Roční nejvyšší voda potoka – společná pro celý kraj (Martin 27. 10. 2026: „Ano a ano“). Škody
 * počítá každá ves sama podle svých políček.
 */
export interface RegionFlood {
  level: FloodLevel;
  /** Výška vody nad hladinou potoka (m). */
  heightM: number;
  /** Jarní (tání) nebo letní (bouřky). */
  season: 'spring' | 'summer';
  month: number;
  day: number;
}

/** Počasí roku kraje – čistá funkce seedu počasí mapy a roku (`yearWeather`). */
export interface YearWeather {
  year: number;
  summer: SummerWeather;
  winter: WinterWeather;
  /** Žádná voda = null. */
  flood: RegionFlood | null;
}

/**
 * Počasí, které už je vidět (disasters.md – Léto, Zima, „Kdy je vidět“) – co ještě vidět není,
 * chybí. Mokré žně jsou do 15. 7. vidět jako deštivé léto.
 */
export interface RevealedWeather {
  year: number;
  summer?: SummerWeather;
  winter?: WinterWeather;
  flood?: RegionFlood;
}

/** Vynucené počasí roku (jen testy a dev „Vynutit zlý rok“) – přebije los. */
export type WeatherOverride = Partial<Pick<YearWeather, 'summer' | 'winter' | 'flood'>>;

/**
 * Řetěz s vědry v den požáru (disasters.md – Hašení; jen ke čtení pro scénu): hořící stavba,
 * místo na břehu nejblíž ní (`water`, bez vody null), počet hasících dospělých, rozestup mezi nimi
 * (m) a účinnost 0–1.
 */
export interface FireFight {
  day: number;
  dwellingId: number;
  water: { x: number; z: number } | null;
  distanceM: number;
  people: number;
  spacingM: number;
  efficiency: number;
}

/**
 * Ochrana jednoho dílu před počasím – složky spočtené 1. 4. (disasters.md – Ochrana dílu). Z nich
 * `partProtection` složí ochranu pro sucho, mokro, holomráz a kroupy.
 */
export interface PartProtection {
  /** Zeleň 0–1: nejbližší zeleň (les, sad, remíz, strom na mezi) plus solitéry do 50 m. */
  green: number;
  /** U vody (do 60 m od vody) nebo v nivě – sucho +0,2. */
  nearWater?: true;
  /** V nivě (do 1,5 m nad potokem) – deštivé léto −0,2. */
  lowland?: true;
  /** Vyvýšený díl na hřbetu – sucho a holomráz −0,2. */
  raised?: true;
  /** Svah (převýšení k sousednímu políčku ≥ 1,5 m) – deštivé léto +0,2. */
  slope?: true;
}

/** Druh počasí, proti kterému ochrana chrání. */
export type ProtectionKind = 'dry' | 'wet' | 'frost' | 'hail';

/** Ochrana dílů spočtená 1. 4. roku `year` (klíč = id dílu). */
export interface PartProtections {
  year: number;
  parts: Record<string, PartProtection>;
}

/**
 * Krupobití v rozpisu roku vsi (`yearSchedule` – disasters.md, Kroupy): den, směr pruhu (úhel
 * v radiánech, 0 = podél osy x) a posun jeho středu od středu vsi (m, kolmo ke směru).
 */
export interface HailPlan {
  day: number;
  angle: number;
  offsetM: number;
}

/** Rozpis místních pohrom roku vsi ze seedu vsi – zatím kroupy (povodeň a smršť přidají P6, P9). */
export interface LocalYearSchedule {
  hail: HailPlan | null;
}

/** Pruh krupobití: střed vsi v den krupobití (m), směr a posun (`HailPlan`). */
export interface HailStrip {
  x: number;
  z: number;
  angle: number;
  offsetM: number;
}

/** Poslední krupobití vsi (pro scénu a sad): den a pruh. */
export interface HailRecord {
  day: number;
  strip: HailStrip;
  /** Podíl letošních jablek sadů, který kroupám zbyl (0–1) – sklizeň 1. 9. téhož roku. */
  apples?: number;
}

/** Síla smrště (disasters.md – Smršť (tornádo)); hráči se říká jen „Smršť“, síla v popisku. */
export type TornadoStrength = 'F0' | 'F1' | 'F2' | 'F3' | 'F4';

/**
 * Stopa smrště v souřadnicích mapy (m): střed, směr postupu (úhel v radiánech, 0 = k východu +x,
 * π/2 = k severu +z), délka a šířka pásu.
 */
export interface TornadoTrack {
  x: number;
  z: number;
  angle: number;
  lengthM: number;
  widthM: number;
}

/**
 * Smršť roku mapy (`yearTornadoes` – ze seedu počasí mapy, všechny vsi mapy vidí tutéž): den, síla
 * a stopa. Zápis poslední smrště vsi pro scénu (`disasters.tornado`) má týž tvar.
 */
export interface TornadoPlan {
  day: number;
  strength: TornadoStrength;
  track: TornadoTrack;
}

/** Vynucená smršť (jen testy a dev): síla, směr a posun osy stopy od středu vsi (m, kolmo ke směru). */
export interface TornadoOverride {
  strength: TornadoStrength;
  angle: number;
  offsetM: number;
}

/**
 * Podíly ztráty hrubé úrody po dílech za rok sklizně (`harvestYearOf`) – sloučí se se škodou zvěře
 * a počasím v `dayPartLosses`.
 */
export interface PartDisasterLosses {
  year: number;
  hail?: Record<string, number>;
  /** Povodeň (disasters.md – Povodeň potoka) – nesklizená úroda a ozim zatopených dílů. */
  flood?: Record<string, number>;
  /** Smršť (disasters.md – Smršť) – polehlá nesklizená úroda dílů v pásu. */
  tornado?: Record<string, number>;
  /** Sarančata (disasters.md – Sarančata) – sežraná nesklizená úroda dílů. */
  locusts?: Record<string, number>;
}
/** Poslední povodeň, která vsi něco zatopila (pro scénu): den, stupeň a výška vody nad potokem. */
export interface FloodRecord {
  day: number;
  level: FloodLevel;
  heightM: number;
}

/** Pohromy vsi (disasters.md); další části přidají místní pohromy. */
export interface DisasterState {
  /** Řetěz s vědry posledního požáru (platí jen v jeho den). */
  fireFight?: FireFight;
  /**
   * Obydlí, která dnes zapálil nepřítel (událost `building-fire`; groups.md – Rozhodnutí Martina
   * 34): požár dne `day` podle pravidel náhodného požáru (`fireDay`). Starší den `fireDay` smaže.
   * `left` – z nich vypleněná (groups.md – řádky 59 a 64): shoří s tím, co v nich zůstalo (kg,
   * víno l), ne s podílem podle obyvatel; chybí = žádné.
   */
  arson?: {
    day: number;
    dwellingIds: number[];
    left?: { dwellingId: number; food: HouseStock }[];
    /**
     * Z nich obydlí zapálená vlastními lidmi na pokyn hráče (Zapálit – demolition.md, Rozebrat
     * a Zapálit; `burn.ts`); chybí = žádné.
     */
    own?: number[];
    /**
     * Vybavení kromě jídla, které shoří s obydlím (Útok s Ctrl, zápalné šípy – `building-fire.burned`):
     * ubude až při požáru, jednou a podle poškození (hašení); zásoby dílny tohoto obydlí pak
     * `burnWorkshopStocks` znovu nebere. Chybí = žádné.
     */
    equipment?: { dwellingId: number; journeyId: string; goods: BuildingGoods }[];
  };
  /** Ochrana dílů před počasím, jednou za rok 1. 4. (jen ves se `weatherSeed`). */
  protection?: PartProtections;
  /** Poslední krupobití (jen ves se `weatherSeed` nebo vynucené). */
  hail?: HailRecord;
  /** Poslední povodeň, která vsi něco zatopila (jen ves s krajinou). */
  flood?: FloodRecord;
  /**
   * Poslední smršť, která vsi něco poničila (pro scénu) – platí do konce svého roku, pak ji
   * `tornadoDay` smaže.
   */
  tornado?: TornadoPlan;
  /** Ztráty dílů z místních pohrom za rok sklizně. */
  losses?: PartDisasterLosses;
  /**
   * Paměť hladu (disasters.md – Dopady, Zásoby a pojistka): do tohoto roku včetně drží ves
   * vyšší pojistku – zapíše `famineMemoryDay` 1. 9. po krutém roce.
   */
  famineMemoryUntilYear?: number;
  /** Jen testy a dev: přebije los – klíč = herní rok. */
  override?: {
    weather?: Record<number, WeatherOverride>;
    /** Vynucený požár: herní den → id obydlí, které chytí (přebije los i ochranu nové vsi). */
    fire?: Record<number, number>;
    /** Vynucené krupobití: herní den → směr a posun pruhu (přebije los i ochranu nové vsi). */
    hail?: Record<number, Omit<HailPlan, 'day'>>;
    /** Vynucená smršť: herní den → síla a stopa přes střed vsi (přebije los i ochranu nové vsi). */
    tornado?: Record<number, TornadoOverride>;
    /**
     * Vynucený dobytčí mor: herní den → vlna přijde na mapu vsi (zamoření `infestedDays`; přebije
     * los, i bez `contagion`).
     */
    cattlePlague?: Record<number, true>;
    /** Vynucený mor: herní den → id obydlí, jehož domácnost onemocní (i bez `contagion`). */
    plague?: Record<number, number>;
    /** Vynucená sarančata: herní den → roj sedne na mapu vsi (i bez `contagion`). */
    locusts?: Record<number, true>;
  };
}

/**
 * Stavba vsi, na kterou míří Útok (plán 2026-12-10-wooden-fire – Rozhodnutí 1; návrh Clauda: jméno
 * `AttackedStructureRef`, protože `StructureRef` už je oprava staveb – `buildings/repair.ts`).
 * `segment` je první díl úseku (`fortSections`), u brány díl s branou.
 */
export type AttackedStructureRef =
  | { structure: 'section'; fortificationId: number; segment: number }
  | { structure: 'gate'; fortificationId: number; segment: number }
  | { structure: 'pen'; id: number }
  | { structure: 'idol' | 'shrine'; id: number };
