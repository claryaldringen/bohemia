/**
 * Izolace chyb v úlohách světa (worker 1× za minutu – `runWorldTasks`): chyba jedné úlohy ani
 * jednoho záznamu uvnitř úlohy nezastaví ostatní. Záznam, který selhal, zůstane, jak byl (úlohy se
 * opakují každou minutu a jsou napsané tak, aby opakování nic nezdvojilo); chyby se sesbírají
 * a vyhodí až na konci – worker je zaloguje se jménem úlohy (`WorldTasksError`).
 */

/** Sběrač chyb: `run` chybu zachytí a pokračuje se dál, `throwIfAny` ji vyhodí na konci. */
export class Failures {
  private readonly errors: unknown[] = [];

  /** Spustí `fn`; chybu si zapamatuje místo vyhození. */
  async run(fn: () => Promise<void>): Promise<void> {
    try {
      await fn();
    } catch (error) {
      this.errors.push(error);
    }
  }

  /** Selhalo už něco? */
  get any(): boolean {
    return this.errors.length > 0;
  }

  /** Jedna chyba se vyhodí, jak je; víc chyb jako `AggregateError`. */
  throwIfAny(): void {
    const [first] = this.errors;
    if (this.errors.length === 1) throw first;
    if (this.errors.length > 1) {
      throw new AggregateError(this.errors, `${this.errors.length} záznamů selhalo`);
    }
  }
}

/** Projde záznamy po jednom; chyba jednoho nezastaví ostatní, vyhodí se až po posledním. */
export async function eachIsolated<T>(
  items: Iterable<T> | Promise<Iterable<T>>,
  run: (item: T) => Promise<void>,
): Promise<void> {
  const failures = new Failures();
  for (const item of await items) await failures.run(() => run(item));
  failures.throwIfAny();
}

/** Úloha světa, která selhala (nebo se přeskočila, protože selhala úloha, na které závisí). */
export interface WorldTaskFailure {
  task: string;
  error: unknown;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Chyby úloh světa jednoho kola – každá se jménem úlohy (worker je zaloguje po jedné). */
export class WorldTasksError extends Error {
  constructor(readonly failures: readonly WorldTaskFailure[]) {
    super(
      `Úlohy světa selhaly: ${failures.map((f) => `${f.task}: ${messageOf(f.error)}`).join('; ')}`,
    );
    this.name = 'WorldTasksError';
  }
}
