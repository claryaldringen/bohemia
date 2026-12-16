// Šetrné nové načtení stránky po nasazení (docs/code/server-events.md – Nasazení): `sync` ze
// serveru nese jiné id buildu, než má kód v prohlížeči, takže akce starého kódu by server už
// nenašel. Stránka se načte znovu až v klidné chvíli – neběží žádná akce, hráč nic nerozdělal
// (umisťování stavby, psaní do pole) a chvíli nic nezmáčkl – a kvůli jednomu buildu serveru jen
// jednou za panel, ať se načítání nezacyklí. Bez Reactu a prohlížeče – ty dodá `ServerEventsProvider`.

/** Klid po posledním kliknutí nebo klávese, než se stránka načte znovu (a krok dalšího pokusu). */
export const RELOAD_QUIET_MS = 2_000;
/** Klíč v `sessionStorage`: build serveru, kvůli kterému se panel už jednou načetl znovu. */
export const RELOADED_FOR_KEY = 'bohemia.reloadedForBuild';

let holds = 0;

/**
 * Rozdělaná akce: dokud trvá, stránka se znovu nenačte. Vrátí uvolnění (volat jednou) – akce vsi
 * (`runAction`) drží od zařazení do fronty po odpověď, umisťování stavby po celou dobu.
 */
export function holdReload(): () => void {
  holds += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    holds -= 1;
  };
}

/** Kolik rozdělaných akcí právě drží nové načtení (testy). */
export function reloadHolds(): number {
  return holds;
}

/** Co nové načtení potřebuje z prohlížeče (testy podstrčí falešné). */
export interface BuildReloadDeps {
  storage: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
  } | null;
  /** Hráč právě píše do pole (rozepsaný text by se ztratil). */
  typing(): boolean;
  /** Kliknutí, klávesa, kolečko – posune klidnou chvíli. Vrátí odhlášení. */
  onInput(fn: () => void): () => void;
  reload(): void;
  warn(message: string): void;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(timer: unknown): void;
}

/**
 * Naplánuje nové načtení stránky kvůli buildu serveru `serverBuild`. Už jednou kvůli němu
 * načtená stránka (a stále jiný build) se znovu nenačte – jen varování v konzoli.
 */
export function reloadWhenQuiet(deps: BuildReloadDeps, serverBuild: string): void {
  if (deps.storage?.getItem(RELOADED_FOR_KEY) === serverBuild) {
    deps.warn(`Server běží s buildem ${serverBuild}, stránka se kvůli němu už načetla znovu.`);
    return;
  }
  let timer: unknown = null;
  const arm = (): void => {
    if (timer !== null) deps.clearTimer(timer);
    timer = deps.setTimer(fire, RELOAD_QUIET_MS);
  };
  const fire = (): void => {
    timer = null;
    if (holds > 0 || deps.typing()) {
      arm();
      return;
    }
    stopInput();
    deps.storage?.setItem(RELOADED_FOR_KEY, serverBuild);
    deps.reload();
  };
  const stopInput = deps.onInput(arm);
  arm();
}
