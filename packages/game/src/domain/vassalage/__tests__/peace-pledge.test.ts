import { describe, expect, it } from 'vitest';
import { classifyAttack, commonLord, type LordEdge } from '../peace-pledge';

// Druh útoku (groups.md – Rozhodnutí 15–19; plán 2026-12-11-peace-pledge – Úloha 1).

const facts = (over: Partial<Parameters<typeof classifyAttack>[0]> = {}) => ({
  attackerHouseId: 'a',
  defenderHouseId: 'b',
  defenderVillageLordIsHead: true,
  commonLordId: null,
  ...over,
});

describe('classifyAttack', () => {
  it('cizí rody bez společného pána – outside', () => {
    expect(classifyAttack(facts())).toBe('outside');
  });

  it('dva vazalé téhož pána – fellows (i když je vojvoda napadené vsi hlava rodu)', () => {
    expect(classifyAttack(facts({ commonLordId: 'pan' }))).toBe('fellows');
  });

  it('týž rod, vojvoda jiné vsi rodu – inside', () => {
    expect(classifyAttack(facts({ defenderHouseId: 'a', defenderVillageLordIsHead: false }))).toBe(
      'inside',
    );
  });

  it('týž rod, vlastní ves hráčova muže – own (boj bez války)', () => {
    expect(classifyAttack(facts({ defenderHouseId: 'a' }))).toBe('own');
  });

  it('NPC rod ve stromu se chová jako každý jiný', () => {
    expect(classifyAttack(facts({ defenderHouseId: 'npc', commonLordId: 'pan' }))).toBe('fellows');
  });
});

describe('commonLord', () => {
  const edge = (lordHouseId: string, vassalHouseId: string): LordEdge => ({
    lordHouseId,
    vassalHouseId,
  });

  it('žádný společný pán – null; vazal vazala se nepočítá', () => {
    expect(commonLord([edge('x', 'a')], [edge('y', 'b')], 'a', 'b')).toBeNull();
    expect(commonLord([edge('a', 'c')], [edge('b', 'd')], 'a', 'b')).toBeNull();
  });

  it('víc společných pánů – první v pořadí pánů rodu a', () => {
    const a = [edge('p2', 'a'), edge('p1', 'a')];
    const b = [edge('p1', 'b'), edge('p2', 'b')];
    expect(commonLord(a, b, 'a', 'b')).toBe('p2');
  });

  it('vazalství, kde je rod pánem, se nepočítá', () => {
    expect(commonLord([edge('a', 'b')], [edge('a', 'b')], 'a', 'b')).toBeNull();
  });
});
