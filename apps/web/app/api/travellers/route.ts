import { getSession } from '@/lib/session';
import { travellersOnVillage } from '@/lib/travellers';
import type { TravellersResponse } from '@/lib/travellers-view';
import { parseVillageId } from '@/lib/village-input';

// Kdo právě jde mapou vsi – karavany kupců a cesty mezi vsemi z registru cest
// (docs/code/scene-village.md – Karavany kupců ve scéně): web se ptá při otevření vsi a pak
// periodicky (`useTravellers`), ne každý snímek – pohyb mezi dotazy dopočte scéna z času vstupu
// a odchodu. Jen vlastní ves; cizí i neexistující = prázdný seznam (nic se neprozradí).
//   GET /api/travellers?village=<id>   → { travellers }

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: 'Nejsi přihlášený.' } satisfies TravellersResponse, {
      status: 401,
      headers: NO_STORE,
    });
  }
  const villageId = parseVillageId(new URL(request.url).searchParams.get('village') ?? '');
  const travellers =
    villageId === null ? [] : await travellersOnVillage(session.user.id, villageId);
  return Response.json({ travellers } satisfies TravellersResponse, { headers: NO_STORE });
}
