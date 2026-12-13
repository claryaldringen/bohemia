import { useEffect, useRef, useState, type ReactElement } from 'react';
import { patrolBlocks, type ExpeditionCommand } from '@bohemia/game';
import { useDismiss } from '@/hooks/use-dismiss';
import {
  expeditionButtons,
  type AttackAim,
  type ButtonState,
  type ExpeditionPersonState,
  type PatrolPanel,
  type RaidLoot,
  type TradeTarget,
} from '@/lib/expedition-buttons';
import { formatInteger } from '@/lib/village-format';
import { GroupTrade, type GroupTradeAnswer } from './GroupTrade';
import { PatrolRows } from './selection/patrol';
import { Tooltip } from './Tooltip';

export { expeditionButtons };
export type { ButtonState, ExpeditionPersonState };

/** Ikony (vlastní rendery z Blenderu – `tools/blender/icons.py`, `public/icons/LICENSES.md`). */
const ICONS = {
  saddle: '/icons/expedition/saddle.png',
  dismount: '/icons/expedition/dismount.png',
  disarm: '/icons/expedition/disarm.png',
  home: '/icons/war/alarm-return.png',
  // Vyjít z hustého lesa – otevřená brána jako Vyjít z domu (groups.md, řádky 44–45 – ungarrison)
  exit: '/icons/house/gate-open.png',
} as const;

const LABELS = {
  saddle: 'Osedlat',
  dismount: 'Sesednout',
  disarm: 'Odzbrojit',
  home: 'Domů',
  exit: 'Vyjít',
} as const;

const COMMANDS: Record<keyof typeof ICONS, ExpeditionCommand> = {
  saddle: { kind: 'saddle' },
  dismount: { kind: 'dismount' },
  disarm: { kind: 'disarm' },
  home: { kind: 'order', order: { kind: 'home' } },
  exit: { kind: 'exit' },
};

/** Obchod skupiny ve vsi (groups.md – Obchod skupiny ve vsi): ikona vah jako ceny na trhu. */
const TRADE_LABEL = 'Obchod';
const TRADE_ICON = '/icons/resources/balance.png';

/**
 * Náhled Obchodu ze serveru (server action `groupTradeQuoteAction`); načte se až při otevření
 * dialogu, ať panel nenese serverový kód.
 */
async function serverTradeQuote(target: TradeTarget): Promise<GroupTradeAnswer> {
  const { groupTradeQuoteAction } = await import('@/app/game/actions/journey');
  return groupTradeQuoteAction({
    villageId: target.home,
    people: target.people,
    hostId: target.hostId,
  });
}

/** Útok (Martin 6. 12. 2026: „Dalším tláčítkem u každého člověka by měl být útok“). */
const ATTACK_LABEL = 'Útok';
const ATTACK_ICON = '/icons/house/sword.png';

/**
 * Tlačítko Útok (groups.md – Rozhodnutí Martina, bod 2): jako rozcestník Stráž sám nic nepošle –
 * klik zapne zaměřování (kurzor Útoku ve scéně, levý klik na cíl), druhý klik ho vypne.
 */
function AttackButton({
  state,
  attack,
  placement,
}: {
  state: ButtonState;
  attack: AttackAim;
  placement: 'above' | 'below';
}): ReactElement | null {
  if (state === 'hidden') return null;
  const reason = typeof state === 'object' ? state.disabled : null;
  return (
    <Tooltip
      content={reason === null ? ATTACK_LABEL : `${ATTACK_LABEL} – ${reason}`}
      placement={placement}
    >
      <button
        type="button"
        data-testid="expedition-attack"
        aria-label={ATTACK_LABEL}
        aria-pressed={attack.active}
        disabled={reason !== null}
        className={`hud-icon-button h-9 w-9 disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale ${
          attack.active ? 'ring-2 ring-amber-300' : ''
        }`}
        onClick={(e) => {
          attack.toggle();
          // fokus po kliknutí by držel popisek otevřený
          e.currentTarget.blur();
        }}
      >
        <img src={ATTACK_ICON} alt="" width={64} height={64} className="h-full w-full" />
      </button>
    </Tooltip>
  );
}

/** Kořist skupin (Úloha B4b): jídlo, dobytek a odvedení – ikony s čísly, slova jen v popisku. */
const LOOT_ITEMS = [
  { key: 'foodKg', icon: '/icons/resources/food.png', label: 'Kořist – jídlo (kg)', always: true },
  {
    key: 'livestock',
    icon: '/icons/resources/sheep.png',
    label: 'Kořist – dobytek',
    always: false,
  },
  { key: 'led', icon: '/icons/war/captive.png', label: 'Odvedení', always: false },
] as const;

function LootNumbers({
  loot,
  placement,
}: {
  loot: RaidLoot;
  placement: 'above' | 'below';
}): ReactElement {
  return (
    <div className="flex items-center gap-2" data-testid="expedition-loot">
      {LOOT_ITEMS.filter((item) => item.always || loot[item.key] > 0).map((item) => (
        <Tooltip key={item.key} content={item.label} placement={placement}>
          <span className="flex items-center gap-1" tabIndex={0}>
            <img src={item.icon} alt="" width={20} height={20} />
            <span data-testid={`expedition-loot-${item.key === 'foodKg' ? 'food' : item.key}`}>
              {formatInteger(loot[item.key])}
            </span>
          </span>
        </Tooltip>
      ))}
    </div>
  );
}

/** Popisek rozcestníku hlídky (Martin 6. 12. 2026: „tlačítko pro stráž“). */
const PATROL_LABEL = 'Stráž';

/**
 * Rozcestník Stráž (patrols.md – Rozhraní hlídky; Martin 6. 12. 2026: „tlačítko pro stráž bude
 * vedle tlačítka pro návrat domů a bude fungovat jako rozcestník. Až po kliknutí na něj se vybírají
 * parametry.“): sám nic nenastaví, klik otevře nastavení hlídky (`PatrolRows`); druhý klik, Esc
 * nebo stisk myši mimo ho zavřou. Esc zavře jen nastavení – výběr zůstane. Ikona ukáže, jestli
 * hlídka některý směr hlídá (zavřená brána), nebo jen stojí (otevřená).
 */
function PatrolGuide({
  patrol,
  placement,
}: {
  patrol: PatrolPanel;
  placement: 'above' | 'below';
}): ReactElement {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  useDismiss(open, rootRef, () => setOpen(false));
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.code !== 'Escape' && event.key !== 'Escape') return;
      // zachytávací fáze okna – klávesy vsi (Esc zruší výběr) stisk nedostanou
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [open]);
  const guarded = patrolBlocks(patrol.settings);
  return (
    <div ref={rootRef} className="relative flex">
      <Tooltip content={PATROL_LABEL} placement={placement} off={open}>
        <button
          type="button"
          data-testid="expedition-patrol"
          aria-label={PATROL_LABEL}
          aria-expanded={open}
          onClick={(e) => {
            setOpen((o) => !o);
            // fokus po kliknutí by držel popisek otevřený
            e.currentTarget.blur();
          }}
          className="hud-icon-button h-9 w-9"
        >
          <img
            src={`/icons/resources/${guarded ? 'village-closed' : 'village-open'}.png`}
            alt=""
            width={64}
            height={64}
            className="h-full w-full"
          />
        </button>
      </Tooltip>
      {open && (
        <div
          data-testid="patrol-panel"
          data-hud-block
          className={`hud-panel absolute left-0 z-30 w-max p-2 ${
            placement === 'above' ? 'bottom-full mb-2' : 'top-full mt-2'
          }`}
        >
          <PatrolRows settings={patrol.settings} onChange={patrol.set} disabled={patrol.busy} />
        </div>
      )}
    </div>
  );
}

/**
 * Osedlat, Sesednout a Domů pro vybrané lidi (expeditions.md – Co hráč vidí), Vyjít lidem
 * v hustém lese (Úloha 11 plánu 2026-12-08-captives-forest-herds), hned vedle Domů
 * rozcestník Stráž, stojí-li jejich skupina (`patrol` – patrols.md, Rozhraní hlídky), a Útok
 * (`attack` – zaměřování, plán 2026-12-06-groups – Úloha A4). Jako v 0 A.D.
 * jen ikony – název a důvod zašedlí v popisku; rozkaz posílá `command` (`useExpeditionOrders`)
 * i s místem kliknutí – důvod odmítnutí ukáže u kurzoru.
 */
export function ExpeditionButtons({
  people,
  command,
  patrol = null,
  attack = null,
  placement = 'above',
  tradeQuote = serverTradeQuote,
}: {
  people: readonly ExpeditionPersonState[];
  command: (c: ExpeditionCommand, screen?: { x: number; y: number }) => void;
  /** Nastavení hlídky stojící skupiny (`useExpeditionOrders`); null – rozcestník Stráž není. */
  patrol?: PatrolPanel | null | undefined;
  /** Zaměřování Útoku (`useExpeditionOrders`); null – tlačítko Útok není. */
  attack?: AttackAim | null | undefined;
  placement?: 'above' | 'below';
  /** Odkud dialog Obchodu bere ceny a nabídku vsi (výchozí server; v testech nahrazené). */
  tradeQuote?: (target: TradeTarget) => Promise<GroupTradeAnswer>;
}): ReactElement | null {
  const states = expeditionButtons(people);
  const [trading, setTrading] = useState<TradeTarget | null>(null);
  const kinds = (['saddle', 'dismount', 'disarm', 'home', 'exit'] as const).filter(
    (k) => states[k] !== 'hidden',
  );
  const attacks = attack !== null && states.attack !== 'hidden';
  const { loot } = states;
  const trades = states.trade !== 'hidden';
  if (kinds.length === 0 && !patrol && !attacks && !trades && loot === null) return null;
  return (
    <div className="flex items-center gap-1.5" data-testid="expedition-buttons">
      {kinds.map((kind) => {
        const state = states[kind];
        const reason = typeof state === 'object' ? state.disabled : null;
        return (
          <Tooltip
            key={kind}
            content={reason === null ? LABELS[kind] : `${LABELS[kind]} – ${reason}`}
            placement={placement}
          >
            <button
              type="button"
              data-testid={`expedition-${kind}`}
              aria-label={LABELS[kind]}
              disabled={reason !== null}
              className="hud-icon-button h-9 w-9 disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale"
              onClick={(e) => command(COMMANDS[kind], { x: e.clientX, y: e.clientY })}
            >
              <img src={ICONS[kind]} alt="" width={64} height={64} className="h-full w-full" />
            </button>
          </Tooltip>
        );
      })}
      {patrol && <PatrolGuide patrol={patrol} placement={placement} />}
      {attack && <AttackButton state={states.attack} attack={attack} placement={placement} />}
      {trades && (
        <Tooltip
          content={
            typeof states.trade === 'object'
              ? `${TRADE_LABEL} – ${states.trade.disabled}`
              : TRADE_LABEL
          }
          placement={placement}
        >
          <button
            type="button"
            data-testid="expedition-trade"
            aria-label={TRADE_LABEL}
            disabled={typeof states.trade === 'object'}
            className="hud-icon-button h-9 w-9 disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale"
            onClick={(e) => {
              setTrading(states.tradeTarget);
              // fokus po kliknutí by držel popisek otevřený
              e.currentTarget.blur();
            }}
          >
            <img src={TRADE_ICON} alt="" width={64} height={64} className="h-full w-full" />
          </button>
        </Tooltip>
      )}
      {trading && (
        <GroupTrade
          target={trading}
          loadQuote={tradeQuote}
          onConfirm={(order, screen) =>
            command({ kind: 'trade', hostId: trading.hostId, ...order }, screen)
          }
          onTake={(order, screen) =>
            command({ kind: 'take-goods', villageId: trading.hostId, ...order }, screen)
          }
          onClose={() => setTrading(null)}
        />
      )}
      {loot && <LootNumbers loot={loot} placement={placement} />}
    </div>
  );
}
