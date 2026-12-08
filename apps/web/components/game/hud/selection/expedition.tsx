import type { ReactElement } from 'react';
import { CART_NAMES, type ExpeditionCommand } from '@bohemia/game';
import type { AttackAim, PatrolPanel } from '@/lib/expedition-buttons';
import type { SelectionDetails } from '@/lib/selection-details';
import { formatInteger } from '@/lib/village-format';
import type { VillageTarget } from '@/lib/scene/village-picking';
import { ExpeditionButtons } from '../ExpeditionButtons';
import { Tooltip } from '../Tooltip';

/**
 * Panel víc vybraných lidí (expeditions.md – Co hráč vidí): řada portrétů (klik vybere jen toho
 * člověka), meč se součtem síly, obilí s počtem dní jídla (groups.md – body 21–23), vozy s jídlem
 * (`CartIcon` – Rozhodnutí plánu 16), pouta s počtem zajatců vybraných s nimi a tlačítka Osedlat,
 * Sesednout a Domů; stojí-li jejich skupina,
 * vedle Domů rozcestník Stráž (patrols.md – Rozhraní hlídky). Jako v 0 A.D. – ikony, slova jen
 * v popiscích.
 */
export function GroupBody({
  details,
  onSelectTarget,
  expeditionCommand,
  patrol,
  attack,
}: {
  details: Extract<SelectionDetails, { kind: 'people' }>;
  onSelectTarget?: ((target: VillageTarget) => void) | undefined;
  expeditionCommand?:
    ((c: ExpeditionCommand, screen?: { x: number; y: number }) => void) | undefined;
  /** Nastavení hlídky stojící skupiny – rozcestník Stráž (`useExpeditionOrders`); jinak null. */
  patrol?: PatrolPanel | null | undefined;
  /** Zaměřování tlačítkem Útok (`useExpeditionOrders`); jinak null nebo chybí. */
  attack?: AttackAim | null | undefined;
}): ReactElement {
  return (
    <div className="flex min-w-0 flex-col justify-center gap-1.5" data-testid="selection-people">
      <ul
        data-testid="selection-people-row"
        aria-label="Vybraní lidé"
        className="flex max-w-[26rem] flex-wrap gap-1"
      >
        {details.people.map((m) => (
          <li key={m.id} data-testid={`selection-people-${m.id}`}>
            <Tooltip placement="above" content={m.role}>
              <button
                type="button"
                aria-label={m.role}
                data-testid={`resident-select-${m.id}`}
                onClick={() => onSelectTarget?.({ kind: 'person', id: m.id })}
                className="hud-inset flex h-8 w-8 cursor-pointer items-center justify-center rounded"
              >
                <img src={`/icons/resources/${m.portrait}.png`} alt="" width={24} height={24} />
              </button>
            </Tooltip>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <Tooltip content="Síla skupiny">
          <span className="flex items-center gap-1" tabIndex={0}>
            <img src="/icons/house/sword.png" alt="" width={20} height={20} />
            <span data-testid="selection-people-strength">
              {formatInteger(Math.round(details.strength))}
            </span>
          </span>
        </Tooltip>
        {details.captives !== undefined && (
          <Tooltip content="Zajatci">
            <span className="flex items-center gap-1" tabIndex={0}>
              <img src="/icons/war/captive.png" alt="" width={20} height={20} />
              <span data-testid="selection-people-captives">{formatInteger(details.captives)}</span>
            </span>
          </Tooltip>
        )}
        {details.foodDays !== null && (
          <Tooltip content="Jídlo na cestu – dny">
            <span className="flex items-center gap-1" tabIndex={0}>
              <img src="/icons/resources/food.png" alt="" width={20} height={20} />
              <span data-testid="selection-people-food">{formatInteger(details.foodDays)}</span>
            </span>
          </Tooltip>
        )}
        {details.carts.map((c) => (
          <CartIcon key={c.id} cart={c} />
        ))}
        {expeditionCommand && (
          <ExpeditionButtons
            people={details.states}
            command={expeditionCommand}
            patrol={patrol}
            attack={attack}
          />
        )}
      </div>
    </div>
  );
}

/**
 * Panel vybraných zajatců (groups.md, řádky 39–40; Úloha 6 plánu 2026-12-08-captives-forest-herds):
 * pouta s počtem a tlačítko Domů (do vsi věznitele) – Osedlat, Stráž ani Útok zajatec nemá; Jdi
 * pravým tlačítkem do krajiny. Jako v 0 A.D. – ikony, slova jen v popiscích.
 */
export function CaptivesBody({
  details,
  expeditionCommand,
}: {
  details: Extract<SelectionDetails, { kind: 'captives' }>;
  expeditionCommand?:
    ((c: ExpeditionCommand, screen?: { x: number; y: number }) => void) | undefined;
}): ReactElement {
  return (
    <div className="flex items-center gap-3" data-testid="selection-captives">
      <Tooltip content="Zajatci">
        <span className="flex items-center gap-1" tabIndex={0}>
          <img src="/icons/war/captive.png" alt="" width={20} height={20} />
          <span data-testid="selection-captives-count">{formatInteger(details.count)}</span>
        </span>
      </Tooltip>
      {expeditionCommand && (
        <ExpeditionButtons people={details.states} command={expeditionCommand} />
      )}
    </div>
  );
}

/**
 * Vůz ve výběru lidí (groups.md – Rozhodnutí plánu 16, Vozy s jídlem): ikona vozu, venku s číslem
 * obilí na voze (kg); vůz doma bez čísla (obilí naloží při odjezdu), bez volů doma zašedlý – důvod
 * jen v popisku.
 */
function CartIcon({
  cart,
}: {
  cart: Extract<SelectionDetails, { kind: 'people' }>['carts'][number];
}): ReactElement {
  const name = CART_NAMES[cart.kind];
  const tip =
    cart.foodKg !== null
      ? `${name} – obilí na voze (kg)`
      : cart.unhitched
        ? `${name} – voli nejsou doma, vůz nevyjede`
        : `${name} – naloží obilí na cestu`;
  return (
    <Tooltip content={tip}>
      <span
        className={`flex items-center gap-1 ${cart.unhitched ? 'opacity-40 grayscale' : ''}`}
        tabIndex={0}
        data-testid={`selection-people-cart-${cart.id}`}
      >
        <img src="/icons/resources/cart.png" alt="" width={20} height={20} />
        {cart.foodKg !== null && (
          <span data-testid={`selection-people-cart-food-${cart.id}`}>
            {formatInteger(cart.foodKg)}
          </span>
        )}
      </span>
    </Tooltip>
  );
}
