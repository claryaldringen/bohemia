import { merchantCaravansOnVillage } from '@/lib/merchant-caravans';
import type { MerchantCaravansResponse } from '@/lib/merchant-caravans-view';
import { getSession } from '@/lib/session';
import { parseVillageId } from '@/lib/village-input';

// Karavany kupců na mapě vsi (docs/code/scene-village.md – Karavany kupců ve scéně): web se ptá při
// otevření vsi a pak periodicky (`useMerchantCaravans`), ne každý snímek – pohyb mezi dotazy
// dopočte scéna z času vjezdu a výjezdu. Jen vlastní ves; cizí i neexistující = prázdný seznam
// (nic se neprozradí).
//   GET /api/caravans?village=<id>   → { caravans }

const NO_STORE = { 'Cache-Control': 'no-store' };

export async function GET(request: Request): Promise<Response> {
  const session = await getSession();
  if (!session) {
    return Response.json({ error: 'Nejsi přihlášený.' } satisfies MerchantCaravansResponse, {
      status: 401,
      headers: NO_STORE,
    });
  }
  const villageId = parseVillageId(new URL(request.url).searchParams.get('village') ?? '');
  const caravans =
    villageId === null ? [] : await merchantCaravansOnVillage(session.user.id, villageId);
  return Response.json({ caravans } satisfies MerchantCaravansResponse, { headers: NO_STORE });
}
