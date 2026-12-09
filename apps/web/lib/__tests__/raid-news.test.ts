import { describe, expect, it } from 'vitest';
import type { ChronicleEvent } from '@bohemia/game';
import { cellDirection, raidWhere } from '../raid-news';
import { chronicleText } from '../village-view-chronicle';

// Přepadení karavany v rozhraní (news.md – Co hráč vidí; plán zpráv – Úloha 8).

const HOME = { x: 10, y: 5 };

describe('kde přepadení bylo od vsi', () => {
  it('osm stran (sever +y), stejná mapa null', () => {
    expect(cellDirection(HOME, { x: 7, y: 5 })).toBe('W');
    expect(cellDirection(HOME, { x: 10, y: 9 })).toBe('N');
    expect(cellDirection(HOME, { x: 13, y: 2 })).toBe('SE');
    expect(cellDirection(HOME, { x: 4, y: 7 })).toBe('W');
    expect(cellDirection(HOME, { x: 6, y: 8 })).toBe('NW');
    expect(cellDirection(HOME, HOME)).toBeNull();
  });

  it('mapy a směr, mapa vsi, ves bez polohy nic', () => {
    expect(raidWhere(HOME, { x: 7, y: 5 })).toBe(' – 3 mapy na západ');
    expect(raidWhere(HOME, { x: 11, y: 6 })).toBe(' – 1 mapa na severovýchod');
    expect(raidWhere(HOME, { x: 10, y: -1 })).toBe(' – 6 map na jih');
    expect(raidWhere(HOME, HOME)).toBe(' – na mapě vsi');
    expect(raidWhere(null, HOME)).toBe('');
  });
});

describe('kronika přepadení se směrem', () => {
  const told = (source: Extract<ChronicleEvent, { kind: 'tiding' }>['source']): ChronicleEvent => ({
    day: 400,
    kind: 'tiding',
    fact: { kind: 'raid', cell: { x: 7, y: 5 }, day: 380 },
    source,
  });

  it('vypravěč podle zdroje a místo od vsi', () => {
    expect(chronicleText(told('merchants'), 'Lhota', 1, HOME)).toBe(
      'Kupci vyprávějí o přepadení karavany – 3 mapy na západ.',
    );
    expect(chronicleText(told('refugee'), 'Lhota', 1, HOME)).toBe(
      'Uprchlý kupec vypráví o přepadení karavany – 3 mapy na západ.',
    );
    expect(chronicleText(told('traces'), 'Lhota', 1, { x: 7, y: 5 })).toBe(
      'Lidé našli stopy přepadené karavany – na mapě vsi.',
    );
  });

  it('bez polohy vsi jako dřív', () => {
    expect(chronicleText(told('merchants'), 'Lhota')).toBe('Kupci vyprávějí o přepadení karavany.');
  });
});
