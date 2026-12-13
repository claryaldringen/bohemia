import type { TickOut } from './tick-context';
import type { JourneyIntent, JourneyState } from './journey-types';
import { commandOf } from './journey-upgrade';
import { messengerTidings } from './journey-messenger';

/**
 * Záměry posla (`messenger` – `sendMessenger`), svolaných mužů (`muster` – `musterMen`) a výpravy pro věci (`fetch` – `sendFetchParty`), na které
 * skončená výprava `s` už nedojde (návrh Clauda): ves lidi poslala pryč s výpravou, ale výprava
 * skončila v taktu `tick` dřív, než se záměr provedl. Lidé záměru se vrátí domů hned – jejich vsi
 * dostanou `away-ends` s `personIds` na den po konci (jako `everyoneHome`) – a zprávu posla donese
 * pošta v den `postDay` (jako posel, který jít nemohl), nejdřív den po konci; svolaní muži se vrátí
 * bez dalšího (pánovi stačí, že nepřišli). Platí záměry hráče výpravy z taktu konce i pozdější –
 * výprava mohla skončit na začátku dne dřív, než se záměry taktu provedly; záměr, který se provedl,
 * tu nic nezdvojí (lidé jsou doma s `everyoneHome`, zpráva má svůj `ref`). Předání (`adopt` – plán
 * 2026-12-08-captives-forest-herds, Úloha 2), které výprava nepřijala, jde zpět do schránky
 * (`adoptions`) – výprava hráče skončila, doručení založí novou.
 */
export function strandedIntents(
  s: JourneyState,
  intents: readonly JourneyIntent[],
  tick: number,
  out: TickOut,
): void {
  const day = s.day + 1;
  for (const intent of intents) {
    if (intent.tick < tick || intent.byPlayer !== s.playerId) continue;
    const command = commandOf(intent.body);
    // předání, na které výprava nedošla, jde do schránky znovu – doručení založí novou výpravu
    if (command.kind === 'adopt') {
      if (s.adopted?.includes(command.adoptId) === true) continue;
      const again = { playerId: s.playerId, villageId: s.home.villageId, tick: intent.tick };
      (out.adoptions ??= []).push({ ...again, body: command });
      continue;
    }
    if (command.kind !== 'messenger' && command.kind !== 'muster' && command.kind !== 'fetch')
      continue;
    const recruits = command.kind === 'messenger' ? [command.recruit] : command.recruits;
    const byVillage = new Map<string, number[]>();
    for (const r of recruits) {
      byVillage.set(r.ref.villageId, [...(byVillage.get(r.ref.villageId) ?? []), r.ref.personId]);
    }
    for (const [villageId, personIds] of byVillage) {
      // toulec, se kterým odešli – nikde nestříleli (archery.md – Pravidla 6.19; chybí = plný)
      const quivers: Record<string, number> = {};
      for (const r of recruits) {
        if (r.ref.villageId === villageId && r.quiver !== undefined) {
          quivers[String(r.ref.personId)] = r.quiver;
        }
      }
      out.events.push({
        villageId,
        day,
        ref: `journey:${s.id}:stranded:${intent.seq}:${villageId}`,
        body: {
          kind: 'away-ends',
          refId: s.id,
          untilDay: day,
          personIds,
          // vozy výpravy pro věci se vrátí s lidmi (Úloha 8)
          ...(command.kind === 'fetch' && command.carts.length > 0
            ? { cartIds: command.carts.map((c) => c.cartId) }
            : {}),
          ...(Object.keys(quivers).length > 0 ? { quivers } : {}),
        },
      });
    }
    if (command.kind === 'messenger') {
      const postDay = Math.max(command.postDay ?? day, day);
      // zprávy vsi jdou poštou se zprávou (news.md – Pravidla 2)
      out.events.push(
        { ...command.mail, day: postDay },
        ...messengerTidings(command.mail, command.tidings, postDay),
      );
    }
  }
}
