'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { LevyDialogView, MarketVillage, TradePeople } from '@bohemia/game';
import {
  familyTree,
  getMarketOverview,
  getMarketPeople,
  levyDialogs,
  passagesToAnswer,
  protectionView,
} from '@/app/game/actions';
import type { MarketPeopleAnswer } from '@/components/game/hud/use-market-people';
import type { FamilyView } from '@/lib/family-view';
import type { ProtectionView } from '@/lib/protection';
import type { PassageView, SummonsDialogView } from '@/lib/summons';
import type { PledgeDialogView } from '@/lib/pledges';
import type { VillageView } from '@/lib/village-view';
import { CONNECTION_FAILED } from './village-data';

export interface Panels {
  /** Nabídka hry (F10) – po konci hry se neukáže (`menuShown` ve `VillageGame`). */
  menuOpen: boolean;
  /**
   * Otevře nabídku a zavře záložky Rod, Vazalové a Válka (umisťování a výběr zruší `VillageGame`).
   */
  showMenu: () => void;
  closeMenu: () => void;
  /**
   * Zavře nabídku a záložky Rod, Vazalové a Válka – otevřela se jiná záložka knihy (kronika,
   * upozornění, svět).
   */
  closeAll: () => void;
  /** Záložka Rod v knize je otevřená (`useHistoryPanels` – `house`). */
  houseOpen: boolean;
  /** Otevře záložku Rod (zavře nabídku, Vazalové a Válku) a načte rod a rodokmen znovu. */
  openHouse: () => void;
  closeHouse: () => void;
  /**
   * Rodokmen záložky Rod (family-tree.md – Rod – rodokmen) – načte se jen při otevření záložky;
   * null, dokud se načítá poprvé. Chyba jde do chyby rodu (`setHouseError`).
   */
  family: FamilyView | null;
  /** Záložka Vazalové v knize je otevřená (`useHistoryPanels` – `vassals`). */
  vassalsOpen: boolean;
  /** Otevře záložku Vazalové (zavře nabídku, Rod a Válku) a načte rod a odúmrti znovu. */
  openVassals: () => void;
  closeVassals: () => void;
  /** Záložka Válka v knize je otevřená (`useHistoryPanels` – `war`). */
  warOpen: boolean;
  /** Otevře záložku Válka (zavře nabídku, Rod a Vazalové) a načte rod a ohlášené průchody znovu. */
  openWar: () => void;
  closeWar: () => void;
  /** Záložka Doména v knize je otevřená (`useHistoryPanels` – `domain`). */
  domainOpen: boolean;
  /** Otevře záložku Doména (zavře nabídku, Rod, Vazalové a Válku). */
  openDomain: () => void;
  closeDomain: () => void;
  /** Záložka Kontakt v knize je otevřená (`useHistoryPanels` – `contact`). */
  contactOpen: boolean;
  /** Otevře záložku Kontakt (zavře nabídku, Rod, Vazalové, Doménu a Válku). */
  openContact: () => void;
  closeContact: () => void;
  /** Ohlášené průchody vojsk, na které hráč odpovídá (záložka Válka). */
  passages: PassageView[];
  refreshPassages: () => Promise<void>;
  /**
   * Ochrana vojskem zobrazené vsi (vassalage.md – Ochrana vojskem) – načte se při otevření záložky
   * Válka a za otevřené záložky znovu s každými novými daty vsi (strážní pána, kteří dorazí).
   */
  protection: ProtectionView | null;
  /** Akce záložky Válka se serverem: chyba spojení = hláška, po úspěchu nové načtení ochrany. */
  warAction: (
    run: () => Promise<{ error: string } | object>,
  ) => Promise<{ ok: true } | { error: string }>;
  /** Dialog Odvody (úloha 4.4) – rozdělení po vsích se počítá až při otevření. */
  levy: {
    open: boolean;
    dialogs: LevyDialogView[] | null;
    summons: SummonsDialogView[];
    pledges: PledgeDialogView[];
    error: string | null;
  };
  openLevy: () => Promise<void>;
  closeLevy: () => void;
  /**
   * Panel Trh (markets.md – Pravidla 9) – přehled vsí se načte až při otevření; `askPeople` se
   * zeptá serveru na lidi na prodej pro vybrané počty (náhled výpravy, plán 3, Úloha 11).
   */
  market: {
    open: boolean;
    villages: MarketVillage[] | null;
    error: string | null;
    askPeople: (people: TradePeople) => Promise<MarketPeopleAnswer>;
  };
  openMarket: () => Promise<void>;
  closeMarket: () => void;
}

/**
 * Panely z lišty, které se střídají (web-ui.md – Kniha, Záložky Rod a Vazalové, Dialog Odvody):
 * nabídka hry, Rod, Vazalové a Válka (záložky knihy) a odvody. Otevření jednoho zavře nabídku
 * (a záložky Rod, Vazalové a Válka jedna druhou); data rodu, války a odvodů se načítají až při
 * otevření, ochrana na záložce Válka pak ještě s každými novými daty vsi. Ostatní záložky knihy
 * (kronika, upozornění, svět) se s nimi střídají přes `closeAll` (`useHistoryPanels`).
 */
export function usePanels({
  refreshHouse,
  refreshEscheats,
  setHouseError,
  view,
  viewRef,
}: {
  refreshHouse: () => Promise<void>;
  refreshEscheats: () => Promise<void>;
  setHouseError: (error: string | null) => void;
  /** Zobrazená ves – nová data ze serveru (jiný otisk) obnoví ochranu na otevřené záložce Válka. */
  view: VillageView | null;
  viewRef: RefObject<VillageView | null>;
}): Panels {
  const [menuOpen, setMenuOpen] = useState(false);
  const [houseOpen, setHouseOpen] = useState(false);
  const [vassalsOpen, setVassalsOpen] = useState(false);
  const [warOpen, setWarOpen] = useState(false);
  const [domainOpen, setDomainOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  // Záložka Rod (family-tree.md – Záložky knihy): rodokmen, pečeť nástupnictví a Jídlo domény;
  // rodokmen čte celé stavy vsí rodu, proto jen při otevření záložky (Rozhodnutí plánu 10)
  const [family, setFamily] = useState<FamilyView | null>(null);
  // číslo posledního dotazu – pozdní odpověď staršího otevření novější rodokmen nepřepíše
  const familyRequest = useRef(0);
  const refreshFamily = useCallback(async (): Promise<void> => {
    const request = ++familyRequest.current;
    try {
      const result = await familyTree();
      if (request !== familyRequest.current) return;
      if ('error' in result) setHouseError(result.error);
      else setFamily(result);
    } catch {
      if (request === familyRequest.current) setHouseError(CONNECTION_FAILED);
    }
  }, [setHouseError]);
  const openHouse = useCallback((): void => {
    setMenuOpen(false);
    setVassalsOpen(false);
    setWarOpen(false);
    setDomainOpen(false);
    setContactOpen(false);
    setHouseError(null);
    setHouseOpen(true);
    void refreshHouse();
    void refreshFamily();
  }, [refreshHouse, refreshFamily, setHouseError]);
  const closeHouse = useCallback((): void => setHouseOpen(false), []);
  // Záložka Vazalové: páni, vazalové, jednání, spory, hráči a pozvánky – a dialog Odúmrť
  const openVassals = useCallback((): void => {
    setMenuOpen(false);
    setHouseOpen(false);
    setWarOpen(false);
    setDomainOpen(false);
    setContactOpen(false);
    setHouseError(null);
    setVassalsOpen(true);
    void refreshHouse();
    void refreshEscheats();
  }, [refreshHouse, refreshEscheats, setHouseError]);
  const closeVassals = useCallback((): void => setVassalsOpen(false), []);
  // Záložka Válka (war.md – Co hráč vidí): textový přehled válek; data jsou v pohledu na rod
  const [passages, setPassages] = useState<PassageView[]>([]);
  const refreshPassages = useCallback(async (): Promise<void> => {
    try {
      const result = await passagesToAnswer();
      if ('passages' in result) setPassages(result.passages);
    } catch {
      // ohlášení se ukážou při dalším otevření záložky
    }
  }, []);
  // ochrana vojskem (vassalage.md – Ochrana vojskem) – pro zobrazenou ves
  const [protection, setProtection] = useState<ProtectionView | null>(null);
  // číslo posledního dotazu – pozdní odpověď staršího (otevření, akce, nová data vsi) stav nepřepíše
  const protectionRequest = useRef(0);
  const refreshProtection = useCallback(async (): Promise<void> => {
    const request = ++protectionRequest.current;
    try {
      const result = await protectionView({ villageId: viewRef.current?.id ?? null });
      if (request !== protectionRequest.current) return;
      if ('protection' in result) setProtection(result.protection);
    } catch {
      // ochrana se ukáže s dalšími daty vsi nebo při dalším otevření záložky
    }
  }, [viewRef]);
  const warAction = useCallback(
    async (
      run: () => Promise<{ error: string } | object>,
    ): Promise<{ ok: true } | { error: string }> => {
      try {
        const result = await run();
        if ('error' in result) return { error: result.error };
        void refreshProtection();
        return { ok: true };
      } catch {
        return { error: CONNECTION_FAILED };
      }
    },
    [refreshProtection],
  );
  const openWar = useCallback((): void => {
    setMenuOpen(false);
    setHouseOpen(false);
    setVassalsOpen(false);
    setWarOpen(true);
    setDomainOpen(false);
    setContactOpen(false);
    void refreshHouse();
    void refreshPassages();
  }, [refreshHouse, refreshPassages]);
  const closeWar = useCallback((): void => setWarOpen(false), []);
  // Záložka Doména (Martin 13. 12. 2026): přebytek vlastních vsí rodu; panel si výhled načte sám
  const openDomain = useCallback((): void => {
    setMenuOpen(false);
    setHouseOpen(false);
    setVassalsOpen(false);
    setWarOpen(false);
    setDomainOpen(true);
    setContactOpen(false);
  }, []);
  const closeDomain = useCallback((): void => setDomainOpen(false), []);
  // Záložka Kontakt (Martin 21. 12. 2026): zpráva provozovateli hry; formulář si stav drží sám
  const openContact = useCallback((): void => {
    setMenuOpen(false);
    setHouseOpen(false);
    setVassalsOpen(false);
    setWarOpen(false);
    setDomainOpen(false);
    setContactOpen(true);
  }, []);
  const closeContact = useCallback((): void => setContactOpen(false), []);
  // Ochrana je živá s daty vsi (server-events.md – Klient): při otevření záložky a za otevřené
  // záložky s každými novými daty zobrazené vsi (událost ze serveru, `pollVillage`) se načte znovu –
  // muž pána, který do vsi dorazí, se ukáže hned. Otisk pohledu (`stamp`) se mění jen s novými
  // daty ze serveru, ne s trasami vozů dopočtenými v prohlížeči.
  const viewKey = view ? `${view.id}|${view.stamp ?? view.dayIndex}` : null;
  useEffect(() => {
    if (warOpen) void refreshProtection();
  }, [warOpen, viewKey, refreshProtection]);
  const [levyOpen, setLevyOpen] = useState(false);
  const [levy, setLevy] = useState<LevyDialogView[] | null>(null);
  const [summons, setSummons] = useState<SummonsDialogView[]>([]);
  const [pledges, setPledges] = useState<PledgeDialogView[]>([]);
  const [levyError, setLevyError] = useState<string | null>(null);
  const openLevy = useCallback(async (): Promise<void> => {
    setMenuOpen(false);
    setLevyError(null);
    setLevyOpen(true);
    try {
      const result = await levyDialogs();
      if ('error' in result) setLevyError(result.error);
      else {
        setLevy(result.dialogs);
        setSummons(result.summons);
        setPledges(result.pledges);
      }
    } catch {
      setLevyError(CONNECTION_FAILED);
    }
  }, []);
  const closeLevy = useCallback((): void => {
    setLevyOpen(false);
    setLevy(null);
    void refreshHouse();
  }, [refreshHouse]);
  const [marketOpen, setMarketOpen] = useState(false);
  const [marketVillages, setMarketVillages] = useState<MarketVillage[] | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  // číslo posledního otevření – zpožděná odpověď staršího otevření (nebo po zavření) stav nepřepíše
  const marketRequest = useRef(0);
  const openMarket = useCallback(async (): Promise<void> => {
    const villageId = viewRef.current?.id;
    if (!villageId) return;
    const request = ++marketRequest.current;
    setMenuOpen(false);
    setMarketError(null);
    setMarketVillages(null);
    setMarketOpen(true);
    try {
      const result = await getMarketOverview({ villageId });
      if (request !== marketRequest.current) return;
      if ('error' in result) setMarketError(result.error);
      else setMarketVillages(result);
    } catch {
      if (request === marketRequest.current) setMarketError(CONNECTION_FAILED);
    }
  }, [viewRef]);
  const closeMarket = useCallback((): void => {
    marketRequest.current += 1;
    setMarketOpen(false);
  }, []);
  // lidé na prodej zobrazené vsi pro náhled výpravy – chyba spojení jako odpověď, ne výjimka
  const askMarketPeople = useCallback(
    async (people: TradePeople): Promise<MarketPeopleAnswer> => {
      const villageId = viewRef.current?.id;
      if (!villageId) return { error: CONNECTION_FAILED };
      try {
        return await getMarketPeople({ villageId, ...people });
      } catch {
        return { error: CONNECTION_FAILED };
      }
    },
    [viewRef],
  );
  const showMenu = useCallback((): void => {
    setHouseOpen(false);
    setVassalsOpen(false);
    setWarOpen(false);
    setDomainOpen(false);
    setContactOpen(false);
    setMenuOpen(true);
  }, []);
  const closeMenu = useCallback((): void => setMenuOpen(false), []);
  const closeAll = useCallback((): void => {
    setHouseOpen(false);
    setVassalsOpen(false);
    setWarOpen(false);
    setDomainOpen(false);
    setContactOpen(false);
    setMenuOpen(false);
    closeMarket();
  }, [closeMarket]);

  return {
    menuOpen,
    showMenu,
    closeMenu,
    closeAll,
    houseOpen,
    openHouse,
    closeHouse,
    family,
    vassalsOpen,
    openVassals,
    closeVassals,
    warOpen,
    openWar,
    closeWar,
    domainOpen,
    openDomain,
    closeDomain,
    contactOpen,
    openContact,
    closeContact,
    passages,
    refreshPassages,
    protection,
    warAction,
    levy: { open: levyOpen, dialogs: levy, summons, pledges, error: levyError },
    openLevy,
    closeLevy,
    market: {
      open: marketOpen,
      villages: marketVillages,
      error: marketError,
      askPeople: askMarketPeople,
    },
    openMarket,
    closeMarket,
  };
}
