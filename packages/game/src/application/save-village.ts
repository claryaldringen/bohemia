import { mapPart, withMapPart, type VillageState, type VillageYearRow } from '../domain/village';
import type { VillageRecord, VillageRepository } from './villages';

/**
 * Zápis jedné vsi: bez `mapShare` rovnou `villages.save`; se sdílenou mapou přenese mapu do druhé
 * vsi (`withMapPart`) a uloží obě jednou transakcí (`saveMap` – village-core.md – Dopočet ve
 * dvojici – aplikace). Verzi druhé vsi bere čerstvou z úložiště, verze volající vsi je `record`.
 * null = konflikt verze (volající opakuje).
 */
export async function saveVillage(
  villages: Pick<VillageRepository, 'save' | 'findMap' | 'saveMap'>,
  record: VillageRecord,
  next: VillageState,
  yearRows?: readonly VillageYearRow[],
): Promise<VillageRecord | null> {
  if (next.mapShare === undefined) {
    return villages.save(record.id, next, record.version, yearRows);
  }
  const map = await villages.findMap(record.id);
  if (map === null) {
    throw new Error(`Ves ${record.id} sdílí mapu, ale druhá ves na ní chybí.`);
  }
  const callerIsHost = map.host.id === record.id;
  const other = callerIsHost ? map.guest : map.host;
  const own = { id: record.id, state: next, expectedVersion: record.version, yearRows };
  const partner = {
    id: other.id,
    state: withMapPart(other.state, mapPart(next)),
    expectedVersion: other.version,
  };
  const saved = await (callerIsHost
    ? villages.saveMap(own, partner)
    : villages.saveMap(partner, own));
  if (saved === null) return null;
  return callerIsHost ? saved.host : saved.guest;
}
