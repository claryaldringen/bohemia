import { getSession } from '@/lib/session';
import { caravansOnJourneyMap, travellersOnVillage } from '@/lib/travellers';
import type { TravellersResponse } from '@/lib/travellers-view';
import { parseVillageId } from '@/lib/village-input';

// Kdo právě jde mapou vsi – karavany kupců a cesty mezi vsemi z registru cest
// (docs/code/scene-village.md – Karavany kupců ve scéně): web se ptá při otevření vsi a pak
// periodicky (`useTravellers`), ne každý snímek – pohyb mezi dotazy dopočte scéna z času vstupu
// a odchodu. Jen vlastní ves; cizí i neexistující = prázdný seznam (nic se neprozradí). Na cizí mapě,
// kde stojí hlouček hráče, jen karavany kupců (přepadení – plán 2026-12-06-groups, Úloha B14).
//   GET /api/travellers?village=<id>   → { travellers }
//   GET /api/travellers?map=<x>,<y>    → { travellers } – karavany na mapě hloučku hráče, jinak []

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: 'Nejsi přihlášený.' } satisfies TravellersResponse, {
      status: 401,
      headers: NO_STORE,
    });
  }
  const query = new URL(request.url).searchParams;
  const map = /^(-?\d{1,4}),(-?\d{1,4})$/.exec(query.get('map') ?? '');
  const villageId = parseVillageId(query.get('village') ?? '');
  const travellers = map
    ? await caravansOnJourneyMap(session.user.id, { x: Number(map[1]), y: Number(map[2]) })
    : villageId === null
      ? []
      : await travellersOnVillage(session.user.id, villageId);
  return Response.json({ travellers } satisfies TravellersResponse, { headers: NO_STORE });
}
