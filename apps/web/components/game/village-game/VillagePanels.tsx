'use client';

import type { ComponentProps, ReactElement, RefObject } from 'react';
import { dateOfDayIndex, type MarketOrder } from '@bohemia/game';
import type { ArmsOrderGood } from '@/lib/manor-view';
import {
  announceWarPassage,
  answerComplaintAction,
  answerLevy,
  answerNegotiation,
  answerPassage,
  answerSummons,
  answerHelp,
  answerPledge,
  declineHelp,
  blockHouse,
  consentEscheat,
  declareWarOnHouse,
  dismissSteward,
  fileComplaintAction,
  houseActions,
  houseSpare,
  domainSpare,
  judgeDisputeAction,
  openNegotiation,
  proposeEscheat,
  recallProtection,
  renounceVassalage,
  sendContactMessage,
  requestProtection,
  sendProtection,
  startFreeAction,
  summonVassals,
  summonsPanel,
  leadServiceMen,
  unblockHouse,
} from '@/app/game/actions';
import type { BookControl } from '@/hooks/use-book';
import type { ChronicleControl } from '@/hooks/use-chronicle';
import type { NoticesControl } from '@/hooks/use-notices';
import type { VillageView } from '@/lib/village-view';
import type { ActionNotice } from '@/lib/action-notices';
import { BookPanel } from '../hud/BookPanel';
import { ChroniclePanel } from '../hud/ChroniclePanel';
import { WorldPanel } from '../hud/WorldPanel';
import type { WorldDescriptionControl } from '@/hooks/use-world-description';
import type { DevMenuControl } from '../hud/DevMenu';
import { EscheatDialog } from '../hud/EscheatDialog';
import { GameMenu } from '../hud/GameMenu';
import { FamilyPanel } from '../hud/FamilyPanel';
import { VassalsPanel } from '../hud/VassalsPanel';
import { DomainPanel } from '../hud/DomainPanel';
import { ContactPanel } from '../hud/ContactPanel';
import { LevyDialog } from '../hud/LevyDialog';
import { MarketPanel } from '../hud/MarketPanel';
import { NoticesPanel } from '../hud/NoticesPanel';
import { WarPanel } from '../hud/WarPanel';
import type { House } from './use-house';
import type { Panels } from './use-panels';
import { CONNECTION_FAILED } from './village-data';

/**
 * Panely z lišty v pořadí, v jakém leží přes scénu: nabídka hry, kniha (upozornění, kronika, svět,
 * rod a vazalové, válka), odúmrť a odvody. Otevřená nabídka ostatní panely skryje. Akce
 * rodu a války jdou na server přímo (`negotiate`, `warAction`), ne přes frontu akcí vsi.
 */
export function VillagePanels({
  view,
  viewRef,
  menuShown,
  onBookVisible,
  email,
  onRestart,
  onSignOut,
  soundOn,
  onToggleSound,
  devMenu,
  panels,
  house,
  chronicle,
  noticeHistory,
  noticesUnread,
  actionNotices,
  onActionNotice,
  world,
  book,
  onSendMarket,
  onOrderArms,
  onOfferSlaves,
  onFetchMarket,
}: {
  view: VillageView | null;
  viewRef: RefObject<VillageView | null>;
  /** Nabídka hry je vidět (po konci hry ne). */
  menuShown: boolean;
  /** Kniha je (ne)vidět přes celé okno – volající pozastaví a obnoví scénu pod ní. */
  onBookVisible: (visible: boolean) => void;
  /** E-mail přihlášeného hráče (popisek odhlášení v nabídce). */
  email: string;
  /** Začít znovu z nabídky (se živou vsí). */
  onRestart: () => Promise<string | null>;
  onSignOut: () => Promise<string | null>;
  /** Zvuky krajiny zapnuté a jejich přepnutí (Nastavení v nabídce). */
  soundOn: boolean;
  onToggleSound: () => void;
  /** Vývojový režim: Vývojářské menu v nabídce (Vynutit pohromu); jinak null. */
  devMenu: DevMenuControl | null;
  panels: Panels;
  house: House;
  chronicle: ChronicleControl;
  noticeHistory: NoticesControl;
  /** Číslo u záložky Upozornění – nepřečtená uložená + stavy vsi k reakci. */
  noticesUnread: number;
  /** Stavy vsi k reakci nad uloženými upozorněními (absence.md). */
  actionNotices: readonly ActionNotice[];
  onActionNotice: (action: ActionNotice) => void;
  world: WorldDescriptionControl;
  /** Kniha – záložka Upozornění, Kronika, Svět, Rod a vazalové nebo Válka (web-ui.md – Kniha). */
  book: BookControl;
  /** Pošle výpravu na trh; vrátí důvod odmítnutí, nebo null. */
  onSendMarket: (targetVillageId: string, order: MarketOrder) => Promise<string | null>;
  /** Objedná zbroj u cizích kupců (počet kusů, 0 = nic); vrátí důvod odmítnutí, nebo null. */
  onOrderArms: (good: ArmsOrderGood, amount: number) => Promise<string | null>;
  onOfferSlaves: (count: number) => Promise<string | null>;
  onFetchMarket: ComponentProps<typeof MarketPanel>['onFetch'];
}): ReactElement {
  const { negotiate, refresh: refreshHouse, refreshEscheats } = house;
  const { warAction } = panels;
  return (
    <>
      {menuShown && (
        <GameMenu
          canRestart={view !== null}
          email={email}
          onClose={panels.closeMenu}
          onRestart={onRestart}
          onSignOut={onSignOut}
          soundOn={soundOn}
          onToggleSound={onToggleSound}
          devMenu={devMenu}
        />
      )}
      {book.tab !== null && !menuShown && (
        <BookPanel
          tab={book.tab}
          tabs={book.tabs}
          unread={noticesUnread}
          vassals={house.view?.vassals.length ?? 0}
          waiting={house.view?.waiting ?? 0}
          onSelect={book.select}
          onClose={book.close}
          onOpenChange={onBookVisible}
          // Odvody a Odúmrť (otevřené z rodu) leží nad knihou a Esc je zavře napřed
          closeOnEscape={!panels.levy.open && !house.escheats}
        >
          {book.tab === 'chronicle' && (
            <ChroniclePanel
              page={chronicle.page}
              loading={chronicle.loading}
              error={chronicle.error}
              onOlder={chronicle.loadOlder}
            />
          )}
          {book.tab === 'world' && <WorldPanel sections={world.sections} error={world.error} />}
          {book.tab === 'notices' && (
            <NoticesPanel
              page={noticeHistory.page}
              highlightAfter={noticeHistory.highlightAfter}
              loading={noticeHistory.loading}
              error={noticeHistory.error}
              onOlder={noticeHistory.loadOlder}
              actions={actionNotices}
              onAction={onActionNotice}
            />
          )}
          {book.tab === 'house' && (
            <FamilyPanel view={house.view} family={panels.family} error={house.error} />
          )}
          {book.tab === 'vassals' && (
            <VassalsPanel
              view={house.view}
              error={house.error}
              origin={typeof window === 'undefined' ? null : window.location.origin}
              onIssue={house.issueInvite}
              onRevoke={house.revokeInvite}
              newcomer={house.newcomer}
              onStartFree={() => negotiate(() => startFreeAction())}
              onOpenNegotiation={(to, items, message) =>
                negotiate(() => openNegotiation({ to, items, message }))
              }
              onReply={(negotiationId, reply) =>
                negotiate(() => answerNegotiation({ negotiationId, ...reply }))
              }
              onBlock={(target) => negotiate(() => blockHouse({ target }))}
              onUnblock={(target) => negotiate(() => unblockHouse({ target }))}
              onDeclareWar={(target, items, message) =>
                negotiate(() => declareWarOnHouse({ target, items, message }))
              }
              onFileComplaint={(against, message) =>
                negotiate(() => fileComplaintAction({ against, message }))
              }
              onAnswerComplaint={(disputeId, statement) =>
                negotiate(() => answerComplaintAction({ disputeId, statement }))
              }
              onJudge={(disputeId, verdict) =>
                negotiate(() => judgeDisputeAction({ disputeId, verdict }))
              }
              villages={(view?.villages ?? [])
                .filter((v) => !v.stewarded)
                .map((v) => ({ id: v.id, name: v.name }))}
              captives={view?.manor?.prisoners ?? []}
              gameYear={view ? dateOfDayIndex(view.dayIndex).year : undefined}
              onSpare={async (toHouseId, targetVillageId) => {
                try {
                  const result = await houseSpare({
                    toHouseId,
                    ...(targetVillageId !== null ? { targetVillageId } : {}),
                  });
                  return 'spare' in result ? result.spare : null;
                } catch {
                  return null;
                }
              }}
              onRenounce={(vassalageId, message) =>
                negotiate(() => renounceVassalage({ vassalageId, message }))
              }
              onDismissSteward={(villageId) => negotiate(() => dismissSteward({ villageId }))}
              onOpenLevy={() => void panels.openLevy()}
              onHouseActions={async (target) => {
                const result = await houseActions({ target });
                return 'actions' in result ? result.actions : null;
              }}
            />
          )}
          {book.tab === 'domain' && (
            <DomainPanel
              load={async (mode, year) => {
                try {
                  const result = await domainSpare(year === undefined ? { mode } : { mode, year });
                  return 'villages' in result ? result : null;
                } catch {
                  return null;
                }
              }}
            />
          )}
          {book.tab === 'contact' && (
            <ContactPanel
              onSend={async (message) => {
                try {
                  return await sendContactMessage({ message });
                } catch {
                  return { error: CONNECTION_FAILED };
                }
              }}
            />
          )}
          {book.tab === 'war' && (
            <WarPanel
              view={house.view}
              error={house.error}
              ownVillages={(view?.villages ?? [])
                .filter((v) => !v.stewarded)
                .map((v) => ({
                  id: v.id,
                  name: v.name,
                  settlementId: v.settlementId,
                  asleep: v.extinct || v.abandoned,
                }))}
              onOfferPeace={(to, items, message) =>
                negotiate(() => openNegotiation({ to, items, message }))
              }
              onSummon={async (warId, vassalageIds, men) => {
                const targetVillageId = viewRef.current?.id;
                if (!targetVillageId) return { error: CONNECTION_FAILED };
                try {
                  const result = await summonVassals({ warId, vassalageIds, targetVillageId, men });
                  if ('error' in result) return result;
                  void refreshHouse();
                  return { ok: true };
                } catch {
                  return { error: CONNECTION_FAILED };
                }
              }}
              loadSummons={async (warId) => {
                try {
                  const result = await summonsPanel({
                    warId,
                    villageId: viewRef.current?.id ?? null,
                  });
                  return 'error' in result ? null : result.panel;
                } catch {
                  return null;
                }
              }}
              onLeadServiceMen={() => {
                const villageId = viewRef.current?.id;
                if (!villageId) return Promise.resolve({ error: CONNECTION_FAILED });
                return warAction(() => leadServiceMen({ villageId }));
              }}
              refreshKey={view ? `${view.id}|${view.stamp ?? view.dayIndex}` : null}
              protection={panels.protection}
              onRequestProtection={(vassalageId) => {
                const villageId = viewRef.current?.id;
                if (!villageId) return Promise.resolve({ error: CONNECTION_FAILED });
                return warAction(() => requestProtection({ vassalageId, villageId }));
              }}
              onSendProtection={(vassalageId, villageId, men) =>
                warAction(() => sendProtection({ vassalageId, villageId, men }))
              }
              onRecallProtection={(vassalageId, villageId) =>
                warAction(() => recallProtection({ vassalageId, villageId }))
              }
              onAnnouncePassage={(warId, toHouse, message) =>
                warAction(() => announceWarPassage({ warId, house: toHouse, message }))
              }
              passages={panels.passages}
              onAnswerPassage={(passageId, trust) => {
                void answerPassage({ passageId, trust })
                  .then(() => panels.refreshPassages())
                  .catch(() => undefined);
              }}
            />
          )}
        </BookPanel>
      )}
      {house.escheats && !menuShown && (
        <EscheatDialog
          escheats={house.escheats}
          onPropose={async (input) => {
            const result = await proposeEscheat(input);
            if ('ok' in result) {
              void refreshHouse();
              void refreshEscheats();
            }
            return result;
          }}
          onConsent={async (input) => {
            const result = await consentEscheat(input);
            if ('ok' in result) {
              void refreshHouse();
              void refreshEscheats();
            }
            return result;
          }}
          onClose={house.closeEscheats}
        />
      )}
      {panels.market.open && !menuShown && view?.manor && (
        <MarketPanel
          key={view.id}
          villages={panels.market.villages}
          error={panels.market.error}
          market={view.manor.market}
          onSend={onSendMarket}
          onPeople={panels.market.askPeople}
          onOrderArms={onOrderArms}
          onOfferSlaves={onOfferSlaves}
          onFetch={onFetchMarket}
          onClose={panels.closeMarket}
        />
      )}
      {panels.levy.open && !menuShown && (
        <LevyDialog
          dialogs={panels.levy.dialogs}
          error={panels.levy.error}
          onAnswer={async (input) => {
            const result = await answerLevy(input);
            if ('ok' in result) void refreshHouse();
            return result;
          }}
          summons={panels.levy.summons}
          onAnswerSummons={async (input) => {
            const result = await answerSummons(input);
            if ('ok' in result) void refreshHouse();
            return result;
          }}
          onAnswerHelp={async (input) => {
            const result = await answerHelp({ dialogId: input.dialogId, men: input.men });
            if ('ok' in result) void refreshHouse();
            return result;
          }}
          onDeclineHelp={async (input) => {
            const result = await declineHelp(input);
            if ('ok' in result) void refreshHouse();
            return result;
          }}
          pledges={panels.levy.pledges}
          onAnswerPledge={async (input) => {
            const result = await answerPledge(input);
            if ('ok' in result) void refreshHouse();
            return result;
          }}
          onClose={panels.closeLevy}
        />
      )}
    </>
  );
}
