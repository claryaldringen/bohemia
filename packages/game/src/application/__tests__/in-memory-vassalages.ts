import { treeAbove, treeBelow } from '../../domain/vassalage/tree';
import type {
  BreachKind,
  NewVassalage,
  VassalEdge,
  Vassalage,
  VassalageRepository,
  VassalTerms,
} from '../vassalages';

/** Repozitář vazalství v paměti; `create` a `end` jsou atomické jako v databázi. */
export class InMemoryVassalages implements VassalageRepository {
  readonly vassalages: Vassalage[] = [];
  readonly reasons = new Map<string, string>();
  readonly breachLog: { id: string; kind: BreachKind; day: number }[] = [];
  private nextId = 1;

  async allActive(): Promise<Vassalage[]> {
    return this.vassalages.filter((v) => v.endedAt === null);
  }

  async activeOf(houseId: string): Promise<Vassalage[]> {
    return this.vassalages.filter(
      (v) => v.endedAt === null && (v.lordHouseId === houseId || v.vassalHouseId === houseId),
    );
  }

  async create(input: NewVassalage): Promise<Vassalage> {
    await Promise.resolve();
    const existing = this.vassalages.find(
      (v) =>
        v.endedAt === null &&
        v.lordHouseId === input.lordHouseId &&
        v.vassalHouseId === input.vassalHouseId,
    );
    if (existing) return existing;
    const vassalage: Vassalage = {
      ...input,
      id: `vassalage-${this.nextId++}`,
      endedAt: null,
      breaches: 0,
      version: 1,
    };
    this.vassalages.push(vassalage);
    return vassalage;
  }

  async end(id: string, reason: string, at: Date): Promise<boolean> {
    await Promise.resolve();
    const vassalage = this.vassalages.find((v) => v.id === id);
    if (!vassalage || vassalage.endedAt !== null) return false;
    vassalage.endedAt = at;
    this.reasons.set(id, reason);
    return true;
  }

  async byId(id: string): Promise<Vassalage | null> {
    return this.vassalages.find((v) => v.id === id) ?? null;
  }

  async updateTerms(id: string, terms: VassalTerms, expectedVersion: number): Promise<boolean> {
    await Promise.resolve();
    const v = this.vassalages.find((x) => x.id === id);
    if (!v || v.endedAt !== null || v.version !== expectedVersion) return false;
    v.terms = terms;
    v.version += 1;
    return true;
  }

  async reassignLord(id: string, lordHouseId: string): Promise<boolean> {
    await Promise.resolve();
    const v = this.vassalages.find((x) => x.id === id);
    if (!v || v.endedAt !== null) return false;
    v.lordHouseId = lordHouseId;
    return true;
  }

  async addBreach(id: string, kind: BreachKind, day: number): Promise<boolean> {
    await Promise.resolve();
    const v = this.vassalages.find((x) => x.id === id);
    if (!v || v.endedAt !== null) return false;
    v.breaches += 1;
    this.breachLog.push({ id, kind, day });
    return true;
  }

  async edgesNear(houseId: string, depth: number): Promise<VassalEdge[]> {
    const seen = new Set<string>([houseId]);
    const edges = new Map<string, VassalEdge>();
    let frontier = [houseId];
    for (let d = 0; d < depth && frontier.length > 0; d++) {
      const next: string[] = [];
      for (const v of this.vassalages) {
        if (v.endedAt !== null) continue;
        if (!frontier.includes(v.lordHouseId) && !frontier.includes(v.vassalHouseId)) continue;
        edges.set(v.id, { lordHouseId: v.lordHouseId, vassalHouseId: v.vassalHouseId });
        for (const h of [v.lordHouseId, v.vassalHouseId]) {
          if (!seen.has(h)) {
            seen.add(h);
            next.push(h);
          }
        }
      }
      frontier = next;
    }
    return [...edges.values()];
  }

  async edgesAbove(houseId: string): Promise<VassalEdge[]> {
    const edges = this.aliveEdges();
    const tree = new Set([houseId, ...treeAbove(edges, houseId)]);
    return edges.filter((e) => tree.has(e.vassalHouseId));
  }

  async edgesBelow(houseId: string): Promise<VassalEdge[]> {
    const edges = this.aliveEdges();
    const tree = new Set([houseId, ...treeBelow(edges, houseId)]);
    return edges.filter((e) => tree.has(e.lordHouseId));
  }

  /** Živé hrany v pořadí, v jakém dohody vznikly (adaptér řadí podle `since_at`). */
  private aliveEdges(): VassalEdge[] {
    return this.vassalages
      .filter((v) => v.endedAt === null)
      .map((v) => ({ lordHouseId: v.lordHouseId, vassalHouseId: v.vassalHouseId }));
  }
}
