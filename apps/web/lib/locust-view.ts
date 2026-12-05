// Sarančata pro scénu (disasters.md – Sarančata, Ve scéně): v den sednutí tmavý mrak nad mapou,
// po sežrání (2 dny po sednutí) holé hnědé díly a louky do sklizně a seče, v květnu a červnu
// vybíjení líhní (lidé s holemi, ohně v příkopech, slepice na polích u obydlí). Jen stav dne –
// nikdy budoucí rozpis (vynucený roj `override.locusts` se do prohlížeče nedostane, dokud nesedne).
// Čistý modul na serveru.
import { LOCUSTS, dateOfDayIndex, type VillageState } from '@bohemia/game';

/** Sarančata ve scéně. */
export interface SceneLocusts {
  /** Roj sedl dnes – mrak nad mapou (stálý klíč `seed` určuje tvar mraku). */
  swarm?: { seed: number };
  /**
   * Podíl nesklizené úrody, trávy neposečených luk a pastvy, který už sarančata sežrala, 0–1
   * (po náletu a po nevybitých líhních od 1. 7.). 0 – nic.
   */
  eaten: number;
  /** Líhně se dnes vybíjejí (okno líhní a práce vsi ještě zbývá). */
  hatching?: true;
}

/** Je den `date` až po konci okna líhní (od 1. 7.)? */
function pastWindow(date: { month: number; day: number }): boolean {
  const { to } = LOCUSTS.hatch.window;
  return date.month > to.month || (date.month === to.month && date.day > to.day);
}

/** Sarančata ve scéně v den `day`, nebo null (bez sarančat, nic k vidění). */
export function sceneLocusts(
  state: Pick<VillageState, 'locusts'>,
  day: number,
): SceneLocusts | null {
  const locusts = state.locusts;
  if (!locusts) return null;
  const date = dateOfDayIndex(day);
  let kept = 1;
  const landed = locusts.landedDay;
  if (
    landed !== null &&
    landed + LOCUSTS.eatDays <= day &&
    dateOfDayIndex(landed).year === date.year
  ) {
    kept *= 1 - LOCUSTS.loss.grain * locusts.share;
  }
  const hatch = locusts.hatch;
  const inYear = hatch !== undefined && hatch.year === date.year;
  if (inYear && hatch.left !== undefined && pastWindow(date)) {
    kept *= 1 - LOCUSTS.hatch.loss * hatch.left;
  }
  const eaten = Math.round((1 - kept) * 1000) / 1000;
  const swarm = landed === day ? { seed: landed } : undefined;
  const hatching =
    inYear && hatch.left === undefined && !pastWindow(date) && hatch.need - hatch.done > 0;
  if (!swarm && eaten === 0 && !hatching) return null;
  return { ...(swarm ? { swarm } : {}), eaten, ...(hatching ? { hatching: true as const } : {}) };
}
