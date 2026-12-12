import { describe, expect, it } from 'vitest';
import type { ChronicleEvent } from '@bohemia/game';
import { chronicleText } from '../village-view-chronicle';

// Zprávy mezi rody, které místo záložky Upozornění patří do kroniky (absence.md – Upozornění jen to,
// na co je potřeba reagovat; plán 2026-12-12-actionable-notices – Úloha 4, texty návrh Clauda).

const text = (event: ChronicleEvent): string => chronicleText(event, 'Ves');

describe('kronika – soud, slib míru, svolání, ochrana a průchod', () => {
  it('rozsudek pána', () => {
    const judgment = {
      day: 1,
      kind: 'judgment',
      lord: 'Bořivoj',
      plaintiff: 'Dalibor',
      defendant: 'Ctibor',
    } as const;
    expect(text({ ...judgment, verdict: 'compensation' })).toBe(
      'Bořivoj rozsoudil spor Dalibora s Ctiborem: náhrada zbožím.',
    );
    expect(text({ ...judgment, verdict: 'return-people' })).toBe(
      'Bořivoj rozsoudil spor Dalibora s Ctiborem: vrácení lidí.',
    );
    expect(text({ ...judgment, verdict: 'peace' })).toBe(
      'Bořivoj rozsoudil spor Dalibora s Ctiborem: mír.',
    );
    expect(text({ ...judgment, verdict: 'dismiss' })).toBe(
      'Bořivoj zamítl žalobu Dalibora na Ctibora.',
    );
  });

  it('slib míru: výpověď útočníkovi, napadenému, nebo nic', () => {
    const decided = {
      day: 1,
      kind: 'pledge-decided',
      lord: 'Svatoslav',
      attacker: 'Bořivoj',
      defender: 'Ctibor',
    } as const;
    expect(text({ ...decided, verdict: 'attacker' })).toBe(
      'Svatoslav vypověděl věrnost rodu Bořivoj.',
    );
    expect(text({ ...decided, verdict: 'defender' })).toBe(
      'Svatoslav vypověděl věrnost rodu Ctibor.',
    );
    expect(text({ ...decided, verdict: 'none' })).toBe(
      'Svatoslav útok vazalů Bořivoj a Ctibor nechal být.',
    );
  });

  it('svolání: muži, jezdci s doprovodem, vede sám, správce, nikdo', () => {
    const sent = { day: 1, kind: 'summons-sent', vassal: 'Ctibor' } as const;
    expect(text({ ...sent, men: 3 })).toBe('Ctibor poslal na svolání 3 muže.');
    expect(text({ ...sent, men: 5, lead: true })).toBe('Ctibor vedl na svolání 5 mužů.');
    expect(text({ ...sent, men: 2, escort: 5, riders: true })).toBe(
      'Ctibor poslal na svolání 2 jezdce s 5 muži.',
    );
    expect(text({ ...sent, men: 1, escort: 1, riders: true })).toBe(
      'Ctibor poslal na svolání 1 jezdce s 1 mužem.',
    );
    expect(text({ ...sent, men: 2, steward: true })).toBe(
      'Správce za Ctibora poslal na svolání 2 muže.',
    );
    expect(text({ ...sent, men: 0 })).toBe('Ctibor na svolání nikoho neposlal.');
  });

  it('pozvaný přijal pozvánku a rozehrál se (Úloha 5)', () => {
    expect(text({ day: 1, kind: 'invite-accepted' })).toBe(
      'Pozvaný přijal pozvánku a stal se vazalem rodu.',
    );
    expect(text({ day: 1, kind: 'invitee-played', name: 'Ctibor' })).toBe(
      'Pozvaný Ctibor se rozehrál.',
    );
    expect(text({ day: 1, kind: 'invitee-played' })).toBe('Pozvaný se rozehrál.');
  });

  it('ochrana a odpověď na průchod', () => {
    expect(text({ day: 1, kind: 'protection', step: 'sent', lord: 'Bořivoj', men: 4 })).toBe(
      'Bořivoj poslal 4 muže na ochranu.',
    );
    expect(text({ day: 1, kind: 'protection', step: 'recalled', lord: 'Bořivoj' })).toBe(
      'Bořivoj odvolal muže z ochrany.',
    );
    expect(text({ day: 1, kind: 'passage-answered', name: 'Ctibor', trust: true })).toBe(
      'Ctibor vzal ohlášení průchodu na vědomí.',
    );
    expect(text({ day: 1, kind: 'passage-answered', name: 'Ctibor', trust: false })).toBe(
      'Ctibor nevěří ohlášení průchodu.',
    );
  });
});
