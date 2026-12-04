// Nákazy a sarančata (disasters.md – Nákazy a sarančata) – vlny přes svět. Rozcestník typů je
// `types/index.ts`.

/**
 * Seed nákaz světa a políčko mapy vsi (Rozhodnutí plánu, bod 2): kopie ve vsi, aby ves spočítala
 * vlny na své mapě sama. Seed nákaz je jen na serveru – klientovi se nikdy neposílá.
 */
export interface ContagionMap {
  seed: number;
  x: number;
  y: number;
}

/**
 * Vlna dobytčího moru (Rozhodnutí plánu, bod 4): vjede do světa v den `start` na políčku `entry`
 * u hranice a šíří se mapu za den do vzdálenosti `radius` map (celé číslo).
 */
export interface CattlePlagueWave {
  start: number;
  entry: { x: number; y: number };
  radius: number;
}

/** Strana hranice, ze které sarančata přiletí. */
export type LocustSide = 'N' | 'E' | 'S' | 'W';

/**
 * Nálet sarančat roku (Rozhodnutí plánu, bod 13): roj přiletí ze strany `side` a čelo vjede do
 * světa v den `start`.
 */
export interface LocustSwarm {
  year: number;
  side: LocustSide;
  start: number;
}
