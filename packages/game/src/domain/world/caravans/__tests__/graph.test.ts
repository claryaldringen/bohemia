import { describe, expect, it } from 'vitest';
import { trailConnectionKind } from '../../skeleton/trail-mask';
import { caravanGraph } from '../graph';

// Graf karavan nad tříděnou sítí stezek (world-skeleton.md – Hranice po horách, Rozhodnutí
// plánu 6): karavany jezdí jen po vnitřních spojeních a po kusu brány – zrušené spojení (i vnitřní
// s ohybem přes hory) v grafu není.

describe('graf karavan', () => {
  it.each([1, 3, 500_001])('graf karavan nemá hranu cut (seed %i)', (seed) => {
    const graph = caravanGraph(seed);
    for (const edge of graph.edges.values()) {
      const kind = trailConnectionKind(seed, edge.connection);
      expect(kind).not.toBe('cut');
      expect(kind).toBe(graph.gateByEdge.has(edge.key) ? 'gate' : 'inner');
    }
  });
});
