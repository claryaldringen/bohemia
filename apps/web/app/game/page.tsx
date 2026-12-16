import { NEWCOMER_REASONS, WorldFullError } from '@bohemia/game';
import { redirect } from 'next/navigation';
import type { ReactElement } from 'react';
import { AuthCard } from '@/components/auth/AuthCard';
import { ServerEventsProvider } from '@/components/game/ServerEventsProvider';
import { VillageGame } from '@/components/game/VillageGame';
import { gameEntryForPlayer, languageChoiceForPlayer, playerToday } from '@/lib/game';
import { homeCellOf } from '@/lib/journey-view';
import { encodeLandscape } from '@/lib/landscape-transfer';
import { getSession } from '@/lib/session';
import { sessionDevMode } from '@/lib/dev-tools';
import { villageViewForEntry } from '@/lib/village';
import { selectedVillageId } from '@/lib/village-cookie';
import { withPieceKeys } from '@/lib/view-pieces';
import { currentWorld } from '@/lib/world';

export default async function GamePage(): Promise<ReactElement> {
  const session = await getSession();
  if (!session) redirect('/login');
  // vybraná ves z přepínače (cookie) – když hráči nepatří, otevře se jeho první ves
  const preferred = await selectedVillageId();
  let entry: Awaited<ReturnType<typeof gameEntryForPlayer>>;
  let today: Awaited<ReturnType<typeof playerToday>>;
  try {
    [entry, today] = await Promise.all([
      gameEntryForPlayer(session.user.id, preferred),
      playerToday(session.user.id),
    ]);
  } catch (error) {
    // pozvaný nemá kde začít – pozvánka zůstala, příští vstup to zkusí znovu (enter-game.ts)
    if (error instanceof WorldFullError) {
      return (
        <AuthCard title="Svět je plný">
          <p>{NEWCOMER_REASONS.worldFull}</p>
        </AuthCard>
      );
    }
    throw error;
  }
  // s otisky kusů – první denní obnova pak dostane jen změněné kusy (view-pieces.ts)
  const village = withPieceKeys(await villageViewForEntry(entry, today, session.user.id));
  const languageChoice = await languageChoiceForPlayer(session.user.id, entry.villageId !== null);

  return (
    <main className="h-screen overflow-hidden select-none">
      {/* jedno spojení událostí ze serveru na panel – hra se na změny ptá, jen když server řekne */}
      <ServerEventsProvider>
        <VillageGame
          landscape={encodeLandscape(entry.landscape)}
          seed={entry.settlement.landscapeSeed}
          settlementId={entry.settlement.id}
          initialVillage={village}
          world={currentWorld()}
          timeOffsetDays={today.ok ? today.offsetDays : 0}
          devMode={sessionDevMode(session.user)}
          email={session.user.email}
          languageChoice={languageChoice}
          // ves v odříznuté krajině – místní políčko (lov ve výpravě místní mřížky rodu)
          homeCell={homeCellOf(entry.settlement)}
          worldIsolated={entry.settlement.worldCell === null}
          initialNowMs={Date.now()}
        />
      </ServerEventsProvider>
    </main>
  );
}
