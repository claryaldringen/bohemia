'use client';

import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  shiftWorldClock,
  STEWARD_ONLY,
  type GridCell,
  type PlayerNotice,
  type WorldClock,
} from '@bohemia/game';
import { PanelOptionsContext } from '@/hooks/use-panel-options';
import { usePlacement } from '@/hooks/use-placement';
import { decodeLandscape, type LandscapeTransfer } from '@/lib/landscape-transfer';
import type { LandscapeScene } from '@/lib/scene/landscape-scene';
import { selectionDetails } from '@/lib/selection-details';
import { WORLD_ISOLATED } from '@/lib/world-description-text';
import { ForeignJourneyScene } from './ForeignJourneyScene';
import { KnownMapContext } from './hud/KnownMapEye';
import { GameView } from './GameView';
import { ScenePerfPanel, usePerfFlag } from './ScenePerfPanel';
import { BuildGrid } from './hud/BuildGrid';
import { CursorReason } from './hud/CursorReason';
import { ChurchConfirm } from './hud/ChurchConfirm';
import { ChurchDimsPanel } from './hud/ChurchDimsPanel';
import { rememberChurchDims } from '@/lib/church-placement';
import { FortConfirm } from './hud/FortConfirm';
import { JourneyCursorNote } from './hud/JourneyCursorNote';
import { Minimap } from './hud/Minimap';
import { NoticeLines } from './hud/NoticeLines';
import { JourneyBanner, PlayerDeparturePanel } from './hud/RelocationControls';
import { RightsProvider } from './hud/rights';
import { SelectionPanel } from './hud/SelectionPanel';
import { TopBar } from './hud/TopBar';
import { FoundingPanels } from './village-game/FoundingPanels';
import { GameOverScreen } from './village-game/GameOverScreen';
import { restartFrom, signOutToHome } from './village-game/session';
import { useAlarmActions } from './village-game/use-alarm-actions';
import { useBuildMode } from './village-game/use-build-mode';
import { useDevControls } from './village-game/use-dev-controls';
import { useGateMode } from './village-game/use-gate-mode';
import { useHistoryPanels } from './village-game/use-history-panels';
import { useHouse } from './village-game/use-house';
import { useKnownMap } from './village-game/use-known-map';
import type { ScenePerson } from '@/lib/person-view';
import { useExpeditionOrders, useExpeditionPolling } from './village-game/use-expedition-orders';
import { useLineNaming } from './village-game/use-line-naming';
import { useNoticeLines } from './village-game/use-notice-lines';
import { usePanelSource } from './village-game/use-panel-source';
import { usePanels } from './village-game/use-panels';
import { usePendingSites } from './village-game/use-pending-sites';
import { usePlayerNotices } from './village-game/use-player-notices';
import { usePremiumIntro } from './village-game/use-premium-intro';
import { useSceneE2EHooks, useSceneSync } from './village-game/use-scene-sync';
import { usePanelFocus, useSceneFocus } from './village-game/use-panel-focus';
import { useSelection } from './village-game/use-selection';
import { useSoundToggle } from './village-game/use-sound-toggle';
import { useVillageHotkeys } from './village-game/use-village-hotkeys';
import { useVillageSwitch } from './village-game/use-village-switch';
import { useVillageSync } from './village-game/use-village-sync';
import { useWagonPreview } from './village-game/use-wagon-preview';
import { useWarWatch } from './village-game/use-war-watch';
import { partiesOf } from '@/lib/journey-view';
import type { CaptivesOf, PartyOf } from '@/lib/scene/village-selection';
import { useJourneyScene } from './village-game/use-journey-scene';
import { villageCommands } from './village-game/village-commands';
import type { VillageData } from './village-game/village-data';
import { VillagePanels } from './village-game/VillagePanels';

export type { VillageData } from './village-game/village-data';

/** Bez lidí ve scéně (stabilní odkaz). */
const NO_PERSONS: readonly ScenePerson[] = [];

/**
 * Hratelná ves s rozhraním jako v 0 A.D.: 3D krajina přes celé okno, horní lišta (jméno vsi,
 * suroviny, datum), minimapa vlevo dole, panel výběru dole uprostřed, mřížka staveb vpravo dole
 * a mizející oznámení nahoře. Bez průvodce – hráč staví, kdy chce. Dokud ves není, mřížka
 * nabízí jen zemnici: její umístění ves založí (s navrženým jménem). Stav vsi drží server – po
 * každé akci a na začátku každého herního dne (jen při viditelném panelu; beze změny server
 * odpoví jen „beze změny“) přijde nový VillageView. Ve vymřelé vsi
 * se nestaví; když hráči vymřely všechny vsi, přes zamrzlou scénu je obrazovka porážky
 * s tlačítkem Začít znovu (nové sídlo, stránka se načte znovu). Nabídka hry (tlačítko v liště,
 * F10) nabízí Začít znovu i se živou vsí (po potvrzení) a odhlášení. Ve vývojovém režimu jsou
 * vedle data šipky přeskočení času – hodiny v liště i ve scéně jdou o posun času hráče napřed.
 * Hráč může mít víc vsí (migration.md): jméno vsi v liště je přepínač – ves na stejné mapě se
 * přepne na místě, na jiné mapě se stránka načte znovu (jiná krajina). Akce nesou id vsi.
 * Ctrl / Shift + klik přidá obydlí k výběru, Ctrl + A vybere všechna; panel výběru obydlí
 * nabídne Přestěhovat (nový dům postupně každé domácnosti).
 *
 * Komponenta jen skládá hooky a panely z `village-game/` (web-ui.md – Rozložení `VillageGame`);
 * pořadí hooků drží pořadí efektů scény (válka → hodiny → ves → výběr → náhled vozové cesty).
 */
export function VillageGame({
  landscape,
  seed,
  settlementId,
  initialVillage,
  world,
  timeOffsetDays: initialTimeOffsetDays,
  devMode,
  email,
  initialNowMs,
  languageChoice = false,
  homeCell = null,
  worldIsolated = false,
}: {
  landscape: LandscapeTransfer;
  /** Seed krajiny sídla – podle něj hra navrhne jméno vsi. */
  seed: number;
  /** Sídlo (mapa) načtené krajiny – ves z jiného sídla se přepne novým načtením stránky. */
  settlementId: string;
  initialVillage: VillageData;
  /** Svět jako na serveru – herní datum v liště a dým z obydlí podle herního dne. */
  world: WorldClock;
  /** Posun času hráče ve dnech (vývojový režim) – hodiny v liště a ve scéně jdou o tolik napřed. */
  timeOffsetDays: number;
  /** Vývojový režim účtu – šipky přeskočení času vedle data. */
  devMode: boolean;
  /** E-mail přihlášeného hráče (popisek odhlášení v nabídce). */
  email: string;
  /** Čas serveru při renderu (datum v liště sedí s HTML ze serveru). */
  initialNowMs: number;
  /** Účet přes Google bez založené vsi – v úvodu řádek ikon jazyků (newcomers.md). */
  languageChoice?: boolean;
  /** Políčko sídla v mřížce světa (null – odříznuté) – vojsko na něm ukazuje scéna vsi sama. */
  homeCell?: GridCell | null;
  /** Ves v odříznuté krajině (sídlo bez políčka světa) – panel Svět nemá z čeho popisovat. */
  worldIsolated?: boolean;
}): ReactElement {
  const decoded = useMemo(() => decodeLandscape(landscape), [landscape]);
  const [scene, setScene] = useState<LandscapeScene | null>(null);
  // kniha přes celé okno (web-ui.md – Kniha): scéna pod ní stojí a po zavření se jednou překreslí
  const bookVisibleRef = useRef(false);
  const onBookVisible = (visible: boolean): void => {
    bookVisibleRef.current = visible;
    scene?.setPaused(visible);
  };
  useEffect(() => {
    scene?.setPaused(bookVisibleRef.current);
  }, [scene]);
  // ukazatel výkonu scény – jen s `?perf=1` (ScenePerfPanel.tsx)
  const perfOn = usePerfFlag();
  const { notices, pushNotice, mergeNotices, expireNotice } = useNoticeLines();
  const [timeOffsetDays, setTimeOffsetDays] = useState(initialTimeOffsetDays);
  // Hodiny hráče: svět posunutý o jeho posun času – datum, roční období i dým jako na serveru.
  const clock = useMemo(() => shiftWorldClock(world, timeOffsetDays), [world, timeOffsetDays]);
  const { soundOn, toggleSound } = useSoundToggle(scene);
  const placement = usePlacement(scene);

  // Stav vsi ze serveru. Upozornění mezi hráči z dotazu obslouží `usePlayerNotices` níž (panely
  // potřebují `viewRef`) – dotaz je volá přes ref.
  const playerNoticesRef = useRef<(received: readonly PlayerNotice[] | undefined) => void>(
    () => undefined,
  );
  const {
    village,
    view,
    villageError,
    viewRef,
    runAction,
    runBuildAction,
    refresh: refreshVillage,
  } = useVillageSync({
    initialVillage,
    landscape,
    decoded,
    settlementId,
    clock,
    pushNotice,
    playerNotices: playerNoticesRef,
  });
  const gameOver = view?.gameOver === true;

  // Rod, panely z lišty a upozornění mezi hráči
  const house = useHouse({ villageMissing: village === null });
  const panels = usePanels({
    refreshHouse: house.refresh,
    refreshEscheats: house.refreshEscheats,
    setHouseError: house.setError,
    view,
    viewRef,
  });
  // Klik na upozornění varování otevře panel dvorce té vsi (plán 2026-11-09 – Úloha 13); funkce
  // vzniká až u přepínání vsí níž, upozornění ji volají přes ref
  const openAlarmRef = useRef<(villageId: string) => void>(() => undefined);
  // dvorec leží pod knihou – klik na varování ji napřed zavře; kniha vzniká až níž
  const closeBookRef = useRef<() => void>(() => undefined);
  const playerNotices = usePlayerNotices({
    refreshHouse: house.refresh,
    openVassals: panels.openVassals,
    openWar: panels.openWar,
    openLevy: panels.openLevy,
    openVillage: openAlarmRef,
    closeBook: closeBookRef,
    mergeNotices,
  });
  const showPlayerNotices = playerNotices.show;
  useEffect(() => {
    playerNoticesRef.current = showPlayerNotices;
  }, [showPlayerNotices]);
  const war = useWarWatch({
    scene,
    settlementId,
    gameOver,
    world,
    villageId: view?.id ?? null,
  });
  // Po konci hry je přes všechno obrazovka porážky – nabídka se neukáže.
  const menuShown = panels.menuOpen && !gameOver;
  const {
    chronicle,
    noticeHistory,
    world: worldPanel,
    book,
    actionNotices,
    noticesUnread,
  } = useHistoryPanels({
    view,
    noticeTick: playerNotices.tick,
    othersOpen:
      panels.houseOpen ||
      panels.vassalsOpen ||
      panels.domainOpen ||
      panels.warOpen ||
      panels.contactOpen ||
      menuShown,
    closeOthers: panels.closeAll,
    hotkeys: !menuShown && !gameOver,
    // záložka Rod – muži rodu, pečeť nástupnictví a Jídlo domény (otevření načte rod znovu)
    house: {
      open: panels.houseOpen,
      toggle: () => (panels.houseOpen ? panels.closeHouse() : panels.openHouse()),
      close: panels.closeHouse,
    },
    // záložka Vazalové – páni, vazalové, jednání a pozvánky (otevření načte rod a odúmrti znovu)
    vassals: {
      open: panels.vassalsOpen,
      toggle: () => (panels.vassalsOpen ? panels.closeVassals() : panels.openVassals()),
      close: panels.closeVassals,
    },
    // záložka Doména – přebytek vlastních vsí rodu (panel si výhled načte sám)
    domain: {
      open: panels.domainOpen,
      toggle: () => (panels.domainOpen ? panels.closeDomain() : panels.openDomain()),
      close: panels.closeDomain,
    },
    // záložka Válka – panel války (otevření načte rod a ohlášené průchody znovu)
    war: {
      open: panels.warOpen,
      toggle: () => (panels.warOpen ? panels.closeWar() : panels.openWar()),
      close: panels.closeWar,
    },
    // záložka Kontakt – zpráva provozovateli hry (formulář si stav drží sám)
    contact: {
      open: panels.contactOpen,
      toggle: () => (panels.contactOpen ? panels.closeContact() : panels.openContact()),
      close: panels.closeContact,
    },
    waiting: house.view?.waiting ?? 0,
    // kronika jen u živé vsi; svět u živé vsi hráče (ne u správce), v odříznuté krajině zašedlý
    tabs: {
      chronicle: view !== null && !view.extinct,
      world:
        view && !view.extinct && view.rights.reason !== STEWARD_ONLY
          ? { blocked: worldIsolated ? WORLD_ISOLATED : null }
          : null,
    },
  });
  // zavření knihy pro klik na varování (`usePlayerNotices`) – kniha zavře všechny své záložky
  useEffect(() => {
    closeBookRef.current = book.close;
  });
  const naming = useLineNaming({
    village,
    view,
    sceneReady: scene !== null,
    gameOver,
    newcomer: house.newcomer,
    viewRef,
    runAction,
  });
  usePremiumIntro({ scene, decoded, hasVillage: view !== null, pushNotice });

  // Scéna, výběr a stavby
  const sites = usePendingSites({
    view,
    viewRef,
    decoded,
    seed,
    founderNameRef: naming.founderNameRef,
    runBuildAction,
  });
  const { sceneVillage } = sites;
  useSceneSync({
    scene,
    clock,
    sceneVillage,
    home: view?.scene.dwellings[0]?.position ?? null,
  });
  const partiesRef = useRef<{ partyOf: PartyOf; captivesOf: CaptivesOf } | null>(null);
  const {
    selected,
    setSelected,
    current,
    personState,
    draftState,
    sceneVillageRef,
    setSonPreview,
  } = useSelection({ scene, sceneVillage, viewRef, partiesRef });
  // výběr tlačítkem v panelu přesune pohled na objekt (web-ui.md – Výběr z panelu)
  const panelFocus = usePanelFocus(setSelected);
  useSceneFocus(scene, panelFocus.request);
  const knownMap = useKnownMap();
  const { expeditions, markSent } = useExpeditionPolling(
    view?.expeditionsAway === true,
    refreshVillage,
  );
  const lordId = view?.dynasty?.lordId ?? null;
  const orders = useExpeditionOrders({
    villageId: view?.id ?? null,
    selection: selected,
    setSelected,
    selectFromPanel: panelFocus.select,
    views: expeditions.latest,
    persons: sceneVillage.labor?.persons ?? NO_PERSONS,
    scene,
    lord:
      lordId === null
        ? null
        : {
            id: lordId,
            name: view?.dynasty?.lordName ?? null,
            away: view?.dynasty?.journeyAway === true,
          },
    homeCell,
    mapSizeM: decoded.size * decoded.cellSizeM,
    dwellings: sceneVillage.dwellings,
    churches: sceneVillage.churches,
    refresh: expeditions.refresh,
    onCommanded: () => {
      markSent();
      refreshVillage();
    },
    raidFighters: war.raidFighters,
  });
  useEffect(() => {
    partiesRef.current = { partyOf: orders.partyOf, captivesOf: orders.captivesOf };
  }, [orders.partyOf, orders.captivesOf]);
  const { journeys, travellers } = useJourneyScene({
    scene,
    villageId: view?.id ?? null,
    cell: homeCell,
    own: expeditions.latest,
  });
  const alarmActions = useAlarmActions({ view, selected, pushNotice });
  const wagonPlan = useWagonPreview({ scene, current, view, sceneVillage });
  useSceneE2EHooks(scene);
  const { gateFort, setGateFort } = useGateMode({ scene, selected, viewRef, runBuildAction });
  const build = useBuildMode({
    scene,
    decoded,
    view,
    viewRef,
    villageError,
    placement,
    selected,
    setSelected,
    sceneVillageRef,
    foundingName: naming.foundingName,
    sites,
    runBuildAction,
  });
  const { buildGroup, setBuildGroup, startBuild } = build;

  // Nabídka hry: otevření zruší umisťování i výběr – v nabídce se nestaví ani nevybírá.
  const cancelPlacement = placement.cancel;
  const openMenu = (): void => {
    if (gameOver) return;
    cancelPlacement();
    setSelected(null);
    setBuildGroup(null);
    panels.showMenu();
  };
  useVillageHotkeys({
    startBuild,
    openMenu,
    placementActive: placement.active,
    setSelected,
    setBuildGroup,
    setGateFort,
    sceneVillageRef,
  });
  const switchVillage = useVillageSwitch({
    scene,
    view,
    viewRef,
    settlementId,
    runAction,
    pushNotice,
    cancelPlacement,
    setSelected,
    openAlarm: openAlarmRef,
  });
  const dev = useDevControls({ viewRef, runAction, pushNotice, setTimeOffsetDays });
  const commands = villageCommands({
    scene,
    viewRef,
    runAction,
    runBuildAction,
    pushNotice,
    setSelected,
  });
  const panelSource = usePanelSource(view);
  const restart = (abandon: boolean): Promise<string | null> =>
    restartFrom(viewRef.current, abandon);
  const { foundingName, lineNotice } = naming;
  // Řádky upozornění na každé obrazovce hry (web-ui.md – Řádky upozornění), i na cizí mapě: dotaz
  // na ves upozornění doručí (a server je označí za přečtená) kdekoli. Mimo ves `away` – návrat
  // scény domů jako ⌂ – klik na řádek napřed vrátí ves, pak otevře panel (návrh Clauda).
  const noticeLines = (away: (() => void) | null): ReactElement => (
    <NoticeLines
      notices={notices}
      status={villageError === null ? null : `Ves teď nejde zobrazit: ${villageError}`}
      pinned={
        lineNotice
          ? {
              kind: lineNotice.kind,
              text: lineNotice.text,
              count: lineNotice.count,
              onOpen: () => naming.openLineName(lineNotice.personId),
            }
          : null
      }
      away={away}
      onExpire={expireNotice}
    />
  );

  // Scéna za vojvodou na cizí mapě (journey.md – Scéna cizí mapy) – jen jedna scéna Babylonu
  // naráz: scéna a rozhraní vsi se odpojí, návrat je načte znovu
  if (orders.watching && !gameOver) {
    return (
      <>
        <ForeignJourneyScene
          key={`${orders.watching.x},${orders.watching.y}`}
          cell={orders.watching}
          journey={orders.followed}
          focus={panelFocus.request}
          expeditions={expeditions.latest}
          villageId={view?.id ?? null}
          clock={clock}
          orders={orders}
        />
        {noticeLines(orders.back)}
      </>
    );
  }

  // Známá mapa z domova (journey.md – Známá mapa): tatáž scéna bez jezdců, otevřená okem u rodu
  if (knownMap.cell && !gameOver) {
    return (
      <>
        <ForeignJourneyScene
          key={`known-${knownMap.cell.x},${knownMap.cell.y}`}
          cell={knownMap.cell}
          journey={null}
          clock={clock}
          orders={null}
          known={{ onBack: knownMap.back }}
        />
        {noticeLines(knownMap.back)}
      </>
    );
  }

  return (
    <PanelOptionsContext.Provider value={panelSource}>
      <KnownMapContext.Provider value={knownMap.actions}>
        <RightsProvider value={view?.rights ?? null}>
          <GameView landscape={landscape} onSceneReady={setScene} overlays={false} />
          {perfOn && <ScenePerfPanel scene={scene} showLoad />}
          <TopBar
            view={view}
            world={clock}
            initialNowMs={initialNowMs}
            menuOpen={menuShown}
            onToggleMenu={() => (menuShown ? panels.closeMenu() : openMenu())}
            onRename={commands.rename}
            onSelectVillage={switchVillage}
            onSetSteward={commands.toggleSteward}
            war={{
              wars: house.view?.wars.length ?? 0,
              open: book.tab === 'war',
              // oštěpy otevřou knihu na záložce Válka
              onToggle: () => book.toggleTab('war'),
            }}
            lordAway={orders.away}
            book={{
              open: book.open,
              unread: noticesUnread,
              waiting: house.view?.waiting ?? 0,
              onToggle: book.toggle,
            }}
            devTime={devMode ? { pending: dev.skipping, onSkip: dev.skipTimeBy } : null}
          />
          <Minimap
            landscape={decoded}
            scene={scene}
            village={sceneVillage}
            isolated={house.view?.isolated === true}
          />
          <SelectionPanel
            details={selectionDetails(
              view,
              sceneVillage,
              current,
              personState,
              draftState,
              partiesOf(expeditions.views, view?.id ?? null),
              journeys,
              homeCell,
              travellers,
            )}
            expeditionCommand={orders.command}
            onExitHouse={orders.exitHouse}
            onExitChurch={orders.exitChurch}
            patrol={orders.patrol}
            attack={orders.attack}
            alarm={alarmActions}
            ennoble={{
              targets: (view?.villages ?? []).filter((v) => v.awaitingLord && v.id !== view?.id),
              onEnnoble: commands.ennoble,
            }}
            onSelectTarget={panelFocus.select}
            onPreviewSon={setSonPreview}
            gateFort={gateFort}
            onGateMode={setGateFort}
            wagonPlan={wagonPlan}
            {...commands.selection}
            onOpenMarket={() => void panels.openMarket()}
          />
          <BuildGrid
            options={build.options}
            active={placement.active || build.churchDraft ? build.placingItem : null}
            disabled={scene === null || foundingName}
            group={buildGroup}
            extendingVariant={build.extendingVariant}
            {...(view?.blockedFortVariants && buildGroup === 'fortification'
              ? { blockedVariants: view.blockedFortVariants }
              : {})}
            onBuild={startBuild}
          />
          {noticeLines(null)}
          <FoundingPanels
            view={view}
            languageChoice={languageChoice}
            house={house}
            naming={naming}
          />
          <CursorReason preview={placement.active ? placement.preview : null} />
          <JourneyCursorNote note={orders.note} />
          {placement.active === 'fort-points' ? (
            <FortConfirm
              reason={
                placement.preview?.check.ok
                  ? null
                  : (placement.preview?.check.reason ?? 'Obvod ještě nejde položit.')
              }
              draw={placement.preview?.fortDraw ?? null}
              onDraw={(draw) => placement.setFortLine(draw === 'line')}
              onConfirm={placement.confirm}
            />
          ) : null}
          {build.churchDraft && !placement.active ? (
            <ChurchDimsPanel
              type={build.churchDraft.type}
              dims={build.churchDraft.dims}
              onDims={build.setChurchDraftDims}
              onPlace={build.placeChurchDraft}
              onClose={build.closeChurchDraft}
            />
          ) : null}
          {placement.active === 'church' && placement.preview?.church ? (
            <ChurchConfirm
              type={placement.preview.church.type}
              dims={placement.preview.church.dims}
              reason={
                placement.preview.check.ok
                  ? null
                  : (placement.preview.check.reason ?? 'Kostel sem postavit nejde.')
              }
              onDims={(next) => {
                placement.setChurchDims(next);
                if (view) rememberChurchDims(view.id, placement.preview!.church!.type, next);
              }}
              onConfirm={placement.confirm}
            />
          ) : null}
          <VillagePanels
            view={view}
            viewRef={viewRef}
            menuShown={menuShown}
            onBookVisible={onBookVisible}
            email={email}
            onRestart={() => restart(true)}
            onSignOut={signOutToHome}
            soundOn={soundOn}
            onToggleSound={toggleSound}
            devMenu={
              devMode && view && !view.extinct
                ? { pending: dev.forcingDisaster, onForce: dev.forceDisasterChoice }
                : null
            }
            panels={panels}
            house={house}
            chronicle={chronicle}
            noticeHistory={noticeHistory}
            noticesUnread={noticesUnread}
            actionNotices={actionNotices}
            // stav k reakci: kniha se zavře (panel odchodu je ve vsi vidět), jméno otevře panel jména,
            // poplach dvorec s varováním
            onActionNotice={(action) => {
              book.close();
              if (action.open === 'line-name' && action.personId !== undefined) {
                naming.openLineName(action.personId);
              }
              if (action.open === 'alarm' && view) openAlarmRef.current(view.id);
            }}
            world={worldPanel}
            book={book}
            onSendMarket={commands.sendMarket}
            onOrderArms={commands.orderArms}
            onOfferSlaves={commands.offerSlaves}
            onFetchMarket={commands.sendFetch}
          />
          {view?.journey && <JourneyBanner journey={view.journey} />}
          {view?.pendingDeparture && !view.journey && (
            <PlayerDeparturePanel
              departure={view.pendingDeparture}
              onPreview={setSonPreview}
              onChoose={commands.choosePlayerDeparture}
            />
          )}
          <GameOverScreen view={view} onRestart={() => restart(false)} />
        </RightsProvider>
      </KnownMapContext.Provider>
    </PanelOptionsContext.Provider>
  );
}
