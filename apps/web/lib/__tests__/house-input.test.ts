import { describe, expect, it } from 'vitest';
import {
  parseAnswerHelpInput,
  parseAnswerLevyInput,
  parseAnswerPledgeInput,
  parseDeclineHelpInput,
  parsePrisonerInput,
  parseTermItems,
} from '../house-input';

const goods = {
  grainKg: 10,
  hayKg: 0,
  cattle: { cows: 0, youngOxen: 0, trainedOxen: 0 },
  horses: 0,
  logs: 0,
  people: { families: 0, men: 0, women: 0 },
  laborDays: 0,
};

describe('parseTermItems – obchod', () => {
  it('přijme obchod s makrokomoditami a vsí odeslání', () => {
    const items = parseTermItems([
      {
        kind: 'trade',
        give: goods,
        get: { ...goods, grainKg: 0, logs: 3 },
        fromVillage: { a: 'v' },
      },
    ]);
    expect(items).toMatchObject([{ kind: 'trade', fromVillage: { a: 'v' } }]);
  });

  it('mikrokomoditu (hrnce, železo) v give i get odmítne', () => {
    expect(parseTermItems([{ kind: 'trade', give: { ...goods, pots: 4 }, get: goods }])).toBeNull();
    expect(parseTermItems([{ kind: 'trade', give: goods, get: { ...goods, iron: 2 } }])).toBeNull();
  });

  it('víc než dvě strany ve vsích odeslání odmítne', () => {
    const fromVillage = { a: 'x', b: 'y', c: 'z' };
    expect(parseTermItems([{ kind: 'trade', give: goods, get: goods, fromVillage }])).toBeNull();
  });
});

describe('parseAnswerLevyInput – rozdělení po vsích', () => {
  /** Tělo server action tak, jak ho rozloží JSON – i klíč `__proto__` je vlastní vlastnost. */
  const answer = (split: string): unknown =>
    JSON.parse(`{ "dialogId": "d1", "lines": [], "split": ${split} }`);
  const bundle = JSON.stringify(goods);

  it('rozdělení nese svazek každé vsi pod jejím id', () => {
    const parsed = parseAnswerLevyInput(answer(`{ "ves-1": ${bundle}, "ves-2": ${bundle} }`));
    expect(Object.keys(parsed!.split)).toEqual(['ves-1', 'ves-2']);
    expect(parsed!.split['ves-1']?.grainKg).toBe(10);
    expect(Object.values(parsed!.split)).toHaveLength(2);
  });

  it('klíč __proto__ od klienta je obyčejný klíč – prototyp rozdělení nenastaví', () => {
    const parsed = parseAnswerLevyInput(answer(`{ "__proto__": ${bundle} }`));
    expect(parsed).not.toBeNull();
    // use-case ho uvidí mezi vsemi a odmítne jako cizí ves, místo aby tiše vypadl
    expect(Object.keys(parsed!.split)).toEqual(['__proto__']);
    // nic zděděného – data klienta se nestanou prototypem objektu
    expect('grainKg' in parsed!.split).toBe(false);
    expect('toString' in parsed!.split).toBe(false);
  });
});

describe('parsePrisonerInput – rozhodnutí o zajatci (groups.md, řádky 40 a 41)', () => {
  it('držet, popravit, prodat; klíč tažení i zajatce jednotky výpravy', () => {
    expect(parsePrisonerInput({ prisonerId: 'c1:38', action: 'hold' })).toEqual({
      prisonerId: 'c1:38',
      action: 'hold',
    });
    const key = 'journey:3f2a-9b:7c1d-4e:12';
    expect(parsePrisonerInput({ prisonerId: key, action: 'sell' })).toEqual({
      prisonerId: key,
      action: 'sell',
    });
    expect(parsePrisonerInput({ prisonerId: key, action: 'execute' })?.action).toBe('execute');
  });

  it('Propustit už není; špatný klíč se odmítne', () => {
    expect(parsePrisonerInput({ prisonerId: 'c1:38', action: 'release' })).toBeNull();
    expect(parsePrisonerInput({ prisonerId: 'c1:x', action: 'hold' })).toBeNull();
    expect(parsePrisonerInput({ prisonerId: 'journey:a:b:c:1', action: 'hold' })).toBeNull();
  });
});

describe('slib míru a žádost o pomoc – vstup akcí', () => {
  it('slib míru přijme jen známý verdikt a id dialogu', () => {
    expect(parseAnswerPledgeInput({ dialogId: 'd1', verdict: 'attacker' })).toEqual({
      dialogId: 'd1',
      verdict: 'attacker',
    });
    expect(parseAnswerPledgeInput({ dialogId: 'd1', verdict: 'none' })).not.toBeNull();
    expect(parseAnswerPledgeInput({ dialogId: 'd1', verdict: 'both' })).toBeNull();
    expect(parseAnswerPledgeInput({ verdict: 'none' })).toBeNull();
    expect(parseAnswerPledgeInput(null)).toBeNull();
  });

  it('pomoc přijme muže jako dvojice vsi a čísla, jinak null', () => {
    const men = [{ villageId: 'v1', personId: 3 }];
    expect(parseAnswerHelpInput({ dialogId: 'd1', men })).toEqual({ dialogId: 'd1', men });
    expect(
      parseAnswerHelpInput({ dialogId: 'd1', men: [{ villageId: 'v1', personId: 1.5 }] }),
    ).toBeNull();
    expect(parseAnswerHelpInput({ dialogId: 'd1', men: 'x' })).toBeNull();
    expect(parseDeclineHelpInput({ dialogId: 'd1' })).toEqual({ dialogId: 'd1' });
    expect(parseDeclineHelpInput({})).toBeNull();
  });
});
