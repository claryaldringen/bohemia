import type { LanguageGroup } from '../../domain/world';
import type {
  House,
  HouseLordRecord,
  HouseRepository,
  PendingDeparture,
  PersonRef,
} from '../houses';

/** Repozitář rodů v paměti – `create` a `end` se chovají atomicky jako databáze (unikátní index). */
/** Tatáž osoba (ves a číslo). */
function sameRef(a: PersonRef, b: PersonRef): boolean {
  return a.villageId === b.villageId && a.personId === b.personId;
}

export class InMemoryHouses implements HouseRepository {
  readonly houses: House[] = [];
  /** Historie hlav podle id rodu (od nejstarší vlády). */
  readonly lords = new Map<string, HouseLordRecord[]>();
  private nextId = 1;

  async activeOf(playerId: string): Promise<House | null> {
    return this.houses.find((h) => h.playerId === playerId && this.alive(h)) ?? null;
  }

  async byId(id: string): Promise<House | null> {
    return this.houses.find((h) => h.id === id) ?? null;
  }

  async create(input: {
    playerId: string | null;
    kind: House['kind'];
    createdAt: Date;
    language?: LanguageGroup;
    placedAt?: Date | null;
  }): Promise<House> {
    await Promise.resolve();
    if (input.kind === 'player' && input.playerId !== null) {
      const existing = this.houses.find((h) => h.playerId === input.playerId && this.alive(h));
      if (existing) return existing;
    }
    const house: House = {
      id: `house-${this.nextId++}`,
      playerId: input.playerId,
      kind: input.kind,
      createdAt: input.createdAt,
      endedAt: null,
      endedDay: null,
      lord: null,
      senior: null,
      successionDay: null,
      pendingDeparture: null,
      lastEnnobleYear: null,
      language: input.language ?? 'cs',
      placedAt: input.placedAt === undefined ? input.createdAt : input.placedAt,
      newcomerSince: null,
      christianityKnownYear: null,
      baptizedDay: null,
    };
    this.houses.push(house);
    return house;
  }

  async markNewcomerSince(houseId: string, at: Date): Promise<Date | null> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (!house || house.placedAt !== null) return null;
    if (house.newcomerSince === null) house.newcomerSince = at;
    return house.newcomerSince;
  }

  async npcHoldingHouses(): Promise<House[]> {
    return this.houses.filter((h) => h.kind === 'npc' && h.playerId !== null && this.alive(h));
  }

  async waitingNewcomers(): Promise<House[]> {
    return this.houses.filter((h) => h.kind === 'player' && this.alive(h) && h.placedAt === null);
  }

  async playerHousesSince(since: Date): Promise<House[]> {
    return this.houses.filter(
      (h) =>
        h.kind === 'player' &&
        this.alive(h) &&
        h.placedAt !== null &&
        h.placedAt.getTime() > since.getTime(),
    );
  }

  async end(houseId: string, at: Date, day: number): Promise<boolean> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (!house || !this.alive(house)) return false;
    house.endedAt = at;
    house.endedDay = day;
    return true;
  }

  async setLord(houseId: string, lord: PersonRef | null): Promise<void> {
    const house = this.houses.find((h) => h.id === houseId);
    if (house) house.lord = lord;
  }

  async setSenior(houseId: string, senior: PersonRef | null): Promise<void> {
    const house = this.houses.find((h) => h.id === houseId);
    if (house) house.senior = senior;
  }

  async commitSuccession(
    houseId: string,
    input: {
      deathDay: number;
      dead: PersonRef;
      lord: PersonRef;
      pendingDeparture: PendingDeparture | null;
      deadName: string | null;
    },
  ): Promise<boolean> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    const sameDay =
      house?.successionDay === input.deathDay &&
      house.lord?.villageId === input.dead.villageId &&
      house.lord.personId === input.dead.personId;
    if (
      !house ||
      (house.successionDay !== null && house.successionDay >= input.deathDay && !sameDay)
    ) {
      return false;
    }
    house.successionDay = input.deathDay;
    house.lord = input.lord;
    house.pendingDeparture = input.pendingDeparture;
    const history = this.lords.get(houseId) ?? [];
    for (const record of history) {
      if (record.toDay !== null) continue;
      record.toDay = input.deathDay;
      record.name ??= input.deadName;
    }
    if (!history.some((r) => r.fromDay === input.deathDay && sameRef(r.lord, input.lord))) {
      history.push({ fromDay: input.deathDay, toDay: null, name: null, lord: { ...input.lord } });
    }
    this.lords.set(houseId, history);
    return true;
  }

  async lordHistory(houseId: string): Promise<HouseLordRecord[]> {
    const history = this.lords.get(houseId) ?? [];
    // jako adaptér: od dne začátku, uzavřené před otevřenou, pak dne konce
    return history
      .map((r) => ({ ...r, lord: { ...r.lord } }))
      .sort(
        (a, b) =>
          a.fromDay - b.fromDay ||
          Number(a.toDay === null) - Number(b.toDay === null) ||
          (a.toDay ?? 0) - (b.toDay ?? 0),
      );
  }

  async fillLordHistory(houseId: string, records: readonly HouseLordRecord[]): Promise<boolean> {
    await Promise.resolve();
    if ((this.lords.get(houseId)?.length ?? 0) > 0 || records.length === 0) return false;
    // jako primární klíč (rod, den začátku, osoba): ze stejného dne a osoby platí první záznam
    const unique: HouseLordRecord[] = [];
    for (const r of records) {
      if (!unique.some((u) => u.fromDay === r.fromDay && sameRef(u.lord, r.lord)))
        unique.push({ ...r, lord: { ...r.lord } });
    }
    this.lords.set(houseId, unique);
    return true;
  }

  async setLanguage(houseId: string, language: LanguageGroup): Promise<void> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (house) house.language = language;
  }

  async clearPendingDeparture(houseId: string, sonId: number): Promise<boolean> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (house?.pendingDeparture?.sonId !== sonId) return false;
    house.pendingDeparture = null;
    return true;
  }

  async claimEnnoble(houseId: string, year: number): Promise<boolean> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (!house || (house.lastEnnobleYear !== null && house.lastEnnobleYear >= year)) return false;
    house.lastEnnobleYear = year;
    return true;
  }

  async markChristianityKnown(houseId: string, year: number): Promise<boolean> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (!house || house.christianityKnownYear !== null) return false;
    house.christianityKnownYear = year;
    return true;
  }

  async markBaptized(houseId: string, day: number): Promise<boolean> {
    await Promise.resolve();
    const house = this.houses.find((h) => h.id === houseId);
    if (!house || house.christianityKnownYear === null || house.baptizedDay !== null) return false;
    house.baptizedDay = day;
    return true;
  }

  private alive(house: House): boolean {
    return house.endedAt === null;
  }
}
