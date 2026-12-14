// Kamenný dvorec pro scénu (manor.md – Druhy dvorce, Kamenný dvorec): typy odvozené z jádra, bez
// vlastních čísel. Dostavěný kamenný dvorec je obydlí s příznakem `stone`; přestavba na kámen je
// stavba `stone-manor` (zdivo roste na obrysu stojícího srubu, rodina v něm bydlí celou stavbu).
import { sceneMasonrySiteOf, type SceneChurchSite } from './church-view';
import { masonryJobOf, masonryWorkProgress, type Position, type VillageState } from '@bohemia/game';

/** Postup stavby po fázích 0–1 (základy, zdi, střecha) – výzdoba u dvorce není. */
export interface SceneStoneManorProgress {
  foundation: number;
  walls: number;
  roof: number;
}

/** Kamenný dvorec ke kreslení – hotový i staveniště. */
export interface SceneStoneManor {
  /** Id obydlí dvorce (stavba i hotový dvorec patří téže budově). */
  id: number;
  /** Střed obrysu srubového dvorce; `rotation` jako u obydlí. */
  position: Position;
  progress: SceneStoneManorProgress;
  /** Střecha hotová – dvorec stojí (je to obydlí s `stone`). */
  built: boolean;
  /** Střecha vyhořela (`Dwelling.roofBurnedDay`): stojí jen zdi, kreslí se bez střechy. */
  roofBurned?: true;
  /** Id stavby `stone-manor` (cíl vozu s kamenem a nosičů); jen staveniště. */
  constructionId?: number;
  /** Staveniště: pec, vápenná jáma, písník a hromady (jako u kostela); hotový dvorec je nemá. */
  site?: SceneChurchSite;
}

const DONE: SceneStoneManorProgress = { foundation: 1, walls: 1, roof: 1 };

/** Postup po tisícinách – scéna dvorec přestaví jen při viditelné změně. */
const thousandths = (n: number): number => Math.round(n * 1000) / 1000;

/**
 * Kamenné dvorce vsi pro scénu: hotové (obydlí s `stone`, vyhořelé bez střechy) a staveniště
 * přestavby podle postupu huti. Nová střecha vyhořelého dvorce (`roofOnly`) se kreslí jako
 * vyhořelý dvorec, dokud není hotová (jako u kostela). Ves bez nich – prázdný seznam.
 */
export function sceneStoneManors(
  state: Pick<VillageState, 'dwellings' | 'constructions'>,
): SceneStoneManor[] {
  const out: SceneStoneManor[] = [];
  for (const d of state.dwellings) {
    if (d.stone !== true) continue;
    out.push({
      id: d.id,
      position: d.position,
      progress: DONE,
      built: true,
      ...(d.roofBurnedDay !== undefined ? { roofBurned: true as const } : {}),
    });
  }
  for (const c of state.constructions) {
    if (c.kind !== 'stone-manor' || !c.stoneManor || c.stoneManor.roofOnly) continue;
    if (c.dwellingId === null || c.position === null) continue;
    const job = masonryJobOf(c);
    if (!job) continue;
    const p = masonryWorkProgress(job);
    out.push({
      id: c.dwellingId,
      position: c.position,
      progress: {
        foundation: thousandths(p.foundation),
        walls: thousandths(p.walls),
        roof: thousandths(p.roof),
      },
      built: false,
      constructionId: c.id,
      site: sceneMasonrySiteOf(c.stoneManor, p),
    });
  }
  return out;
}
