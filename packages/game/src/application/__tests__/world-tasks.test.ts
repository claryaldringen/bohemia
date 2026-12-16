import { describe, expect, it } from 'vitest';
import { runWorldTasks, type WorldTaskDeps } from '../succession-credits';
import { WorldTasksError } from '../world-task-failures';

// Úlohy světa (worker 1× za minutu): chyba jedné úlohy ani jednoho záznamu nezastaví ostatní,
// chyba nese jméno úlohy; úloha, která závisí na selhané, se v tom kole přeskočí.

const NOW = new Date('2027-06-01T00:00:00Z');
const TODAY = 60_000;

/** Úlohy, které nic nenajdou – jen zaznamenají, že běžely. */
function quiet(calls: string[]): Partial<WorldTaskDeps> {
  return {
    invites: { listUsed: () => Promise.resolve([]) },
    negotiationExpiry: {
      negotiations: {
        allOpen: () => {
          calls.push('expireNegotiations');
          return Promise.resolve([]);
        },
      },
    },
    levies: {
      vassalages: {
        allActive: () => {
          calls.push('openAnnualDialogs');
          return Promise.resolve([]);
        },
      },
    },
  } as unknown as Partial<WorldTaskDeps>;
}

async function failureOf(run: Promise<void>): Promise<WorldTasksError> {
  const error: unknown = await run.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(WorldTasksError);
  return error as WorldTasksError;
}

describe('runWorldTasks – izolace chyb', () => {
  it('chyba dřívější úlohy nezastaví pozdější a nese jméno úlohy', async () => {
    const calls: string[] = [];
    const deps = {
      ...quiet(calls),
      invites: { listUsed: () => Promise.reject(new Error('pozvánky selhaly')) },
    } as unknown as WorldTaskDeps;
    const error = await failureOf(runWorldTasks(deps, { now: NOW, today: TODAY }));
    expect(error.failures.map((f) => f.task)).toEqual(['grantSuccessionCredits']);
    expect(error.message).toContain('pozvánky selhaly');
    expect(calls).toEqual(['openAnnualDialogs', 'expireNegotiations']);
  });

  it('Odvody nového roku se po chybě správce za nepřítomné v tom kole přeskočí', async () => {
    const calls: string[] = [];
    const deps = {
      ...quiet(calls),
      stewards: {
        levies: { dialogs: { openOfKind: () => Promise.reject(new Error('dialogy selhaly')) } },
      },
    } as unknown as WorldTaskDeps;
    const error = await failureOf(runWorldTasks(deps, { now: NOW, today: TODAY }));
    expect(error.failures.map((f) => f.task)).toEqual(['answerAbsentLevies', 'openAnnualDialogs']);
    expect(calls).toEqual(['expireNegotiations']);
  });

  it('chyba jednoho záznamu nezastaví ostatní záznamy téže úlohy', async () => {
    const ended: string[] = [];
    const deps = {
      ...quiet([]),
      wars: {
        wars: {
          listActive: () =>
            Promise.resolve([
              { id: 'w1', lastClashDay: 0, houses: ['a', 'b'] },
              { id: 'w2', lastClashDay: 0, houses: ['c', 'd'] },
            ]),
          end: (id: string) => {
            if (id === 'w1') return Promise.reject(new Error('válka w1 selhala'));
            ended.push(id);
            return Promise.resolve(true);
          },
        },
        houses: { byId: () => Promise.resolve(null), playerHousesSince: () => Promise.resolve([]) },
      },
    } as unknown as WorldTaskDeps;
    const error = await failureOf(runWorldTasks(deps, { now: NOW, today: TODAY }));
    expect(error.failures.map((f) => f.task)).toEqual(['quietWars']);
    expect(ended).toEqual(['w2']);
  });
});
