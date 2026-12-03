// Společný test pásma po typech a assetech (≈ 13 s na typ a 300 seedů) – každá skupina ho pouští
// ve vlastním souboru, ať soubory běží souběžně. Typy průchodu 1 na suché mapě (horský průsmyk,
// soutok) a assety na suché mapě (dřívější typy – premium-landscapes.md, Kalibrace; asset bez typu
// se položí na průměrnou mapu). Typy bez průchodu jsou `todo` a zapnou se samy, až průchod dostanou.
import { describe, expect, it } from 'vitest';
import { BandFailureError, generateAcceptedLandscape } from '../../generate';
import { CURRENT_LAYER_VERSIONS, type Landscape } from '../../types';
import { tileCenterWorld } from '../../world';
import { defaultAsset, hasPremiumAsset, isPremiumAsset, type PremiumAsset } from '../assets';
import { checkPremium, PREMIUM_LAND_KINDS, PREMIUM_VILLAGE_CLEARANCE_M } from '../check';
import { hasPremiumPass, premiumFeaturesOf } from '../generate';
import type { PremiumFeatures, PremiumType } from '../types';

/** Typ nebo asset, jehož pásmo se měří na suché mapě. */
export type BandSubject = PremiumType | PremiumAsset;

/** Assety půdy a lesa (honitba, brtě, černozem) – test pásma v `soil-forest-band.test.ts`. */
export const SOIL_FOREST_ASSETS: readonly PremiumAsset[] = [
  'hunting-ground',
  'bee-trees',
  'chernozem',
];

/** Typ vody s řekou (soutok, průchod 1) – test pásma ve `water-river-band.test.ts`. */
export const WATER_RIVER_TYPES: readonly PremiumType[] = ['confluence'];

/** Asset vody (náplavy zlatonosného potoka) – test pásma ve `water-other-band.test.ts`. */
export const WATER_OTHER_ASSETS: readonly PremiumAsset[] = ['gold-placers'];

/** Hory (horský průsmyk, průchod 1) – test pásma v `relief-band.test.ts`. */
export const RELIEF_TYPES: readonly PremiumType[] = ['mountain-pass'];

/** Naleziště ve skále (lom, ložisko zlata) – test pásma v `deposit-band.test.ts`. */
export const DEPOSIT_ROCK_ASSETS: readonly PremiumAsset[] = ['quarry', 'gold'];

/** Naleziště u potoka (rudiště, hliniště) – test pásma v `deposit-bank-band.test.ts`. */
export const DEPOSIT_BANK_ASSETS: readonly PremiumAsset[] = ['iron-ore', 'clay'];

/**
 * Typy jen na kostře (průchod 1 nemají – říční niva, skalní meandr) – test pásma
 * na kostře v `skeleton-floodplain-band.test.ts` a `skeleton-meander-spur-band.test.ts`.
 */
export const SKELETON_ONLY_TYPES: readonly PremiumType[] = ['river-floodplain', 'meander-spur'];

/** Všechny typy, jejichž test pásma běží ve vlastním souboru skupiny (hlídá to `generate.test.ts`). */
export const GROUPED_TYPES: ReadonlySet<PremiumType> = new Set([
  ...WATER_RIVER_TYPES,
  ...RELIEF_TYPES,
  ...SKELETON_ONLY_TYPES,
]);

/** Všechny assety, jejichž test pásma na suché mapě běží ve vlastním souboru skupiny. */
export const GROUPED_ASSETS: ReadonlySet<PremiumAsset> = new Set([
  ...SOIL_FOREST_ASSETS,
  ...WATER_OTHER_ASSETS,
  ...DEPOSIT_ROCK_ASSETS,
  ...DEPOSIT_BANK_ASSETS,
]);

// Krajiny se nedrží (vrstva překážek v mezipaměti by zabrala stovky MB) – jen výsledek kontroly
// a prvky.
const SEEDS = Array.from({ length: 300 }, (_, i) => i + 1);
const PASS_SHARE = 0.95;
/**
 * Asset na suché mapě se musí vejít aspoň na tento podíl seedů – kdo se nevejde, toho generátor
 * vynechá (premium-landscapes.md – Kalibrace, Asset sedí ke krajině) a kalibrace losuje jiný, takže
 * 95 % jako u typu není podmínka; mez jen hlídá, že pravidlo místa nepřestalo fungovat.
 */
const ASSET_FIT_SHARE = 0.85;
const TYPE_TIMEOUT_MS = 600_000;

interface Outcome {
  readonly check: ReturnType<typeof checkPremium>;
  /** Asset se na mapu vešel (u typu vždy true). */
  readonly placed: boolean;
  readonly features: PremiumFeatures | null;
  readonly village: { readonly x: number; readonly z: number };
}

const outcomeCache = new Map<BandSubject, readonly (Outcome | null)[]>();

/**
 * Přijaté krajiny typu (asset – krajiny s jedním assetem na suché mapě) po seedech (null = pásmem
 * neprošla ani na MAX_ATTEMPTS pokusů).
 */
function outcomes(subject: BandSubject): readonly (Outcome | null)[] {
  const cached = outcomeCache.get(subject);
  if (cached) return cached;
  const result = SEEDS.map((seed): Outcome | null => {
    let landscape: Landscape;
    try {
      landscape = isPremiumAsset(subject)
        ? generateAcceptedLandscape(seed, CURRENT_LAYER_VERSIONS, undefined, null, [
            defaultAsset(subject),
          ]).landscape
        : generateAcceptedLandscape(seed, CURRENT_LAYER_VERSIONS, subject).landscape;
    } catch (error) {
      // Jen „pásmem neprošla“ – jiná chyba (i pád průchodu na části seedů) test shodí.
      if (!(error instanceof BandFailureError)) throw error;
      return null;
    }
    return {
      check: checkPremium(landscape),
      placed: !isPremiumAsset(subject) || hasPremiumAsset(landscape, subject),
      features: premiumFeaturesOf(landscape),
      village: tileCenterWorld(landscape, landscape.villageSite.x, landscape.villageSite.y),
    };
  });
  outcomeCache.set(subject, result);
  return result;
}

/** Nejmenší vzdálenost bodu od úsečky (m). */
function segmentDistance(
  a: readonly number[],
  b: readonly number[],
  c: Outcome['village'],
): number {
  const [ax, az] = a as [number, number];
  const [bx, bz] = b as [number, number];
  const dx = bx - ax;
  const dz = bz - az;
  const length2 = dx * dx + dz * dz;
  const t =
    length2 === 0 ? 0 : Math.min(1, Math.max(0, ((c.x - ax) * dx + (c.z - az) * dz) / length2));
  return Math.hypot(ax + t * dx - c.x, az + t * dz - c.z);
}

/** Ovíjecí číslo mnohoúhelníku kolem bodu – nenulové = bod uvnitř. */
function windingNumber(points: readonly (readonly number[])[], c: Outcome['village']): number {
  let winding = 0;
  for (let i = 0; i < points.length; i++) {
    const [ax, az] = points[i] as [number, number];
    const [bx, bz] = points[(i + 1) % points.length] as [number, number];
    const side = (bx - ax) * (c.z - az) - (c.x - ax) * (bz - az);
    if (az <= c.z && bz > c.z && side > 0) winding++;
    if (az > c.z && bz <= c.z && side < 0) winding--;
  }
  return winding;
}

/** Má typ průchod 1 (asset pravidlo místa má vždy)? */
const hasPass = (subject: BandSubject): boolean =>
  isPremiumAsset(subject) || hasPremiumPass(subject);

/**
 * Test pásma a místa vsi pro dané typy a assety: každý projde pásmem i kontrolou typu na ≥ 95 %
 * z 300 seedů (asset se navíc vešel aspoň na `ASSET_FIT_SHARE` – jinak se vynechá a krajina
 * zůstane průměrná) a jeho prvky
 * s obrysem nebo osou nezasahují do 120 m od místa vsi – kromě lesa (`PREMIUM_LAND_KINDS`), ve
 * kterém ves hospodaří.
 */
export function describeTypeBands(subjects: readonly BandSubject[]): void {
  describe('každý typ a asset projde pásmem na 300 seedech', () => {
    for (const subject of subjects) {
      const name = `${subject} – pásmo i kontrola typu na ≥ 95 % seedů`;
      if (!hasPass(subject)) {
        it.todo(name);
        continue;
      }
      it(
        name,
        () => {
          const all = outcomes(subject).filter((o): o is Outcome => o !== null);
          expect(all.length / SEEDS.length).toBeGreaterThanOrEqual(PASS_SHARE);
          const accepted = all.filter((o) => o.placed);
          expect(accepted.length / SEEDS.length).toBeGreaterThanOrEqual(
            isPremiumAsset(subject) ? ASSET_FIT_SHARE : PASS_SHARE,
          );
          for (const o of accepted) {
            expect(o.check).toEqual({ ok: true });
            if (isPremiumAsset(subject)) {
              expect(o.features).not.toBeNull();
              expect(o.features?.type).toBeUndefined();
            } else {
              expect(o.features?.type).toBe(subject);
            }
          }
        },
        TYPE_TIMEOUT_MS,
      );
    }
  });

  describe('místo vsi zůstane volné', () => {
    for (const subject of subjects) {
      const name = `${subject} – prvky s obrysem nebo osou nezasahují do 120 m od místa vsi (stezka smí k okraji, les výjimkou)`;
      if (!hasPass(subject)) {
        it.todo(name);
        continue;
      }
      it(
        name,
        () => {
          const accepted = outcomes(subject).filter((o): o is Outcome => o !== null);
          for (const [k, o] of accepted.entries()) {
            for (const site of o.features?.sites ?? []) {
              if (PREMIUM_LAND_KINDS.has(site.kind)) continue;
              const label = `${subject} #${k} ${site.kind}`;
              const line = site.line ?? [];
              for (let i = 0; i + 1 < line.length; i++) {
                const d = segmentDistance(line[i]!, line[i + 1]!, o.village);
                expect(d, label).toBeGreaterThanOrEqual(PREMIUM_VILLAGE_CLEARANCE_M - 0.01);
              }
              const outline = site.outline ?? [];
              if (outline.length === 0) continue;
              expect(windingNumber(outline, o.village), label).toBe(0);
              for (let i = 0; i < outline.length; i++) {
                const d = segmentDistance(
                  outline[i]!,
                  outline[(i + 1) % outline.length]!,
                  o.village,
                );
                expect(d, label).toBeGreaterThanOrEqual(PREMIUM_VILLAGE_CLEARANCE_M - 0.01);
              }
            }
          }
        },
        TYPE_TIMEOUT_MS,
      );
    }
  });
}
