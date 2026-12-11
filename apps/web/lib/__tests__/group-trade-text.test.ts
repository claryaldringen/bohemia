import { describe, expect, it } from 'vitest';
import { groupTradedText, tradeRefusalText } from '../group-trade-text';

// Věty Obchodu skupiny ve vsi (groups.md – Obchod skupiny ve vsi; plán 2026-12-11-group-trade –
// Úloha 7): důvody odmítnutí a souhrn provedeného obchodu.

describe('tradeRefusalText', () => {
  it('každý důvod má větu bez em pomlčky', () => {
    const reasons = [
      'bad-order',
      'nothing-offered',
      'not-sold',
      'not-bought',
      'host-no-coins',
      'busy',
      'npc-led',
      'no-host',
      'war',
      'at-war',
      'price',
      'no-coins',
      'no-room',
      'nobody',
      'engaged',
      'trade-not-here',
    ] as const;
    for (const reason of reasons) {
      const text = tradeRefusalText(reason);
      expect(text.length).toBeGreaterThan(3);
      expect(text).not.toContain('—');
    }
    expect(tradeRefusalText('no-coins')).toBe('Rod na to nemá mince.');
    expect(tradeRefusalText('no-room')).toBe('Skupina to neunese.');
    expect(tradeRefusalText('host-no-coins')).toBe('Ves nemá čím zaplatit.');
    expect(tradeRefusalText('nothing-offered')).toBe('Ves nic nenabízí.');
  });
});

describe('groupTradedText', () => {
  it('co skupina prodala a koupila a kolik platil rod', () => {
    expect(groupTradedText({ meat: 10 }, { grain: 120 }, 5, 0)).toBe(
      'Skupina obchodovala – prodala 10 kg masa, koupila 120 kg obilí; rod zaplatil 5 mincí.',
    );
  });

  it('prodej nad nákup: rod dostal mince; zboží za zboží bez mincí', () => {
    expect(groupTradedText({ meat: 10 }, {}, 0, 3)).toBe(
      'Skupina obchodovala – prodala 10 kg masa; rod dostal 3 mince.',
    );
    expect(groupTradedText({ meat: 10 }, { grain: 5 }, 0, 0)).toBe(
      'Skupina obchodovala – prodala 10 kg masa, koupila 5 kg obilí.',
    );
  });
});
