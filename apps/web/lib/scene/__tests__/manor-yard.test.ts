import { describe, expect, it } from 'vitest';
import { YARD_SIDES } from '@bohemia/game';
import { manorPlotOnCell, turnYardSide, yardSideToward } from '../manor-yard';

// trade.md – Dvůr od prvního dne: strana dvora při umisťování dvorce (klávesy [ a ]).

describe('strana dvora při umisťování dvorce', () => {
  it('napřed strana ke kameře: dvůr leží na straně, odkud se hráč dívá', () => {
    // kamera stojí ve směru (cos α, sin α) od cíle (placement: vchod ke kameře)
    expect(YARD_SIDES[yardSideToward(0)]).toEqual([1, 0]);
    expect(YARD_SIDES[yardSideToward(Math.PI)]).toEqual([-1, 0]);
    expect(YARD_SIDES[yardSideToward(Math.PI / 2)]).toEqual([0, 1]);
    expect(YARD_SIDES[yardSideToward(-Math.PI / 2)]).toEqual([0, -1]);
    // mezi stranami rozhodne bližší
    expect(YARD_SIDES[yardSideToward(0.4)]).toEqual([1, 0]);
  });

  it('[ a ] točí dvůr po čtyřech stranách dokola', () => {
    const start = yardSideToward(0);
    const seen = new Set<number>();
    let side = start;
    for (let i = 0; i < 4; i++) {
      seen.add(side);
      side = turnYardSide(side, 1);
    }
    expect(seen.size).toBe(4);
    expect(side).toBe(start);
    expect(turnYardSide(turnYardSide(start, 1), -1)).toBe(start);
  });

  it('pozemek dvorce: políčko domu uprostřed a dvůr na vybrané straně', () => {
    const side = YARD_SIDES.findIndex(([dx, dy]) => dx === -1 && dy === 0);
    expect(manorPlotOnCell({ x: 7, y: 9 }, side)).toEqual({
      cell: { x: 7, y: 9 },
      variant: 'center',
      yard: { x: 6, y: 9 },
    });
  });
});
