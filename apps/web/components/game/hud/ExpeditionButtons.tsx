import { useEffect, useRef, useState, type ReactElement } from 'react';
import { patrolBlocks, type ExpeditionCommand } from '@bohemia/game';
import { useDismiss } from '@/hooks/use-dismiss';
import {
  expeditionButtons,
  type ButtonState,
  type ExpeditionPersonState,
  type PatrolPanel,
} from '@/lib/expedition-buttons';
import { PatrolRows } from './selection/patrol';
import { Tooltip } from './Tooltip';

export { expeditionButtons };
export type { ButtonState, ExpeditionPersonState };

/** Ikony (vlastní rendery z Blenderu – `tools/blender/icons.py`, `public/icons/LICENSES.md`). */
const ICONS = {
  saddle: '/icons/expedition/saddle.png',
  dismount: '/icons/expedition/dismount.png',
  home: '/icons/war/alarm-return.png',
} as const;

const LABELS = { saddle: 'Osedlat', dismount: 'Sesednout', home: 'Domů' } as const;

const COMMANDS: Record<keyof typeof ICONS, ExpeditionCommand> = {
  saddle: { kind: 'saddle' },
  dismount: { kind: 'dismount' },
  home: { kind: 'order', order: { kind: 'home' } },
};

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
 * Osedlat, Sesednout a Domů pro vybrané lidi (expeditions.md – Co hráč vidí) a hned vedle Domů
 * rozcestník Stráž, stojí-li jejich skupina (`patrol` – patrols.md, Rozhraní hlídky). Jako v 0 A.D.
 * jen ikony – název a důvod zašedlí v popisku; rozkaz posílá `command` (`useExpeditionOrders`)
 * i s místem kliknutí – důvod odmítnutí ukáže u kurzoru.
 */
export function ExpeditionButtons({
  people,
  command,
  patrol = null,
  placement = 'above',
}: {
  people: readonly ExpeditionPersonState[];
  command: (c: ExpeditionCommand, screen?: { x: number; y: number }) => void;
  /** Nastavení hlídky stojící skupiny (`useExpeditionOrders`); null – rozcestník Stráž není. */
  patrol?: PatrolPanel | null | undefined;
  placement?: 'above' | 'below';
}): ReactElement | null {
  const states = expeditionButtons(people);
  const kinds = (['saddle', 'dismount', 'home'] as const).filter((k) => states[k] !== 'hidden');
  if (kinds.length === 0 && !patrol) return null;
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
    </div>
  );
}
