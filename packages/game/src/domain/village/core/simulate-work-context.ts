// Sdílený stav dne práce (`work()` v simulate-work.ts) a výsledky jeho kroků, které čtou kroky
// v dalších souborech (simulate-work-people.ts, simulate-work-apply.ts). Kroky běží v pevném
// pořadí jako dřív jedna funkce – stejné losy, mutace stavu i pořadí klíčů (village-core.md –
// Pořadí práce dne).
import type { Landscape, ObstacleLayer } from '../../landscape';
import type { CartFleet, HaulPlan, villageCartAccess } from '../crafts/carts';
import type { CartDemandToday } from '../livestock/draft';
import type { BoatDemandToday } from '../crafts/boats';
import type { BoatsToday } from '../crafts/boat-jobs';
import type { CartDrives } from '../crafts/cart-jobs';
import type {
  burnerPlans,
  craftHouseholds,
  ironTravellers,
  restingCrafters,
  smithBellowsToday,
} from '../crafts/crafts';
import type { harvestHandsDay } from '../fields/harvest-hands';
import type { dayChores } from './day-chores';
import type { manorLabor, trainingFamily } from '../people/lord';
import type { villagersToday } from './morning-water';
import type { householdWater } from './labor';
import type { charcoalDeliveries } from '../crafts/smith-supply';
import type { PloughTravels } from '../livestock/plough-trip';
import type { herdingDay } from '../livestock/herding';
import type { walkPurchases } from '../crafts/craft-buying';
import type { ironTripShares } from '../crafts/cart-iron';
import type { workExpeditions } from '../trade/trade';
import type { CharcoalCarryDay } from '../crafts/charcoal-pole';
import type { CartJobsDay, LogHaul, SmithCartsDay } from './simulate-hauls';
import type { DayTask, FieldTaskEntry, occupiedDwellings } from './simulate-plan';
import type { CartTripLog, CraftCoverage, Crop, CropWork, FieldPart, VillageState } from '../types';

/** Kontext dne práce – vstupy `work()` a hodnoty dne, které čte víc kroků. */
export interface WorkDay {
  readonly state: VillageState;
  readonly day: number;
  readonly obstacles: ObstacleLayer | null;
  readonly coverage: CraftCoverage;
  readonly landscape: Landscape | null;
  /** plodiny, jejichž díly čekají na čelo práce (`settlePloughTeams`) */
  readonly waiting: ReadonlySet<Crop>;
  readonly month: number;
  /** jízdy vozů dne (svoz, voda, uhlí, ruda, klády, osivo) – zapíše `flushCartTrips` */
  readonly cartLog: CartTripLog;
  readonly partsById: ReadonlyMap<number, FieldPart>;
  /** délka dne (population.md – Skladba dne podle ročního období) */
  readonly daylight: number;
  /** co by dnes vozy ušetřily (`addCartDemand` – wagons.md, Kolik vozů ves chce) */
  readonly demand: CartDemandToday;
  /** co by dnes čluny ušetřily (`addBoatDemand` – boats.md, Zbytek podle vozů; jen ves s molem) */
  readonly boatDemand: BoatDemandToday;
  /** cesty dvoukoláků a čtyřkoláků – spočtou se jednou za den, až je někdo potřebuje */
  readonly drivesOf: () => CartDrives | null;
  readonly drives4Of: () => CartDrives | null;
}

/** Orba dne – kapacita spřežení a jejich cesty (oxen.md). */
export interface PloughDay {
  readonly teamsCap: number;
  readonly ploughCap: number;
  /** spřežení je na poli od rána (oxen.md – Spřežení zůstane na poli) */
  readonly afield: boolean;
  readonly travels: PloughTravels;
  readonly ploughFactor: (cropWork: CropWork) => number;
}

/** Úlohy dne v pořadí důležitosti (`dayTaskOrder` – DAY_WORK_ORDER). */
export interface DayTaskList {
  /** polní úlohy dne (`fieldTasks`) */
  readonly owned: FieldTaskEntry[];
  readonly dayTasks: DayTask[];
  readonly pitSite: () => { x: number; z: number } | null;
}

type CartAccessToday = ReturnType<typeof villageCartAccess>;

/** Vozy dne – flotila, dosah a svoz u úloh dne (wagons.md – Vůz). */
export interface DayCartPlan {
  readonly ploughing: boolean;
  readonly fleet: CartFleet;
  /** Čluny doma u mola (boats.md) – jízdy je berou po vozech (mutuje se jako flotila). */
  readonly boats: BoatsToday;
  readonly access: CartAccessToday;
  readonly roadAccess: CartAccessToday;
  readonly fourAccess: CartAccessToday;
  readonly hauls: Map<DayTask, HaulPlan>;
}

/** Kdo dnes pracuje se vsí, řemeslníci, rodina vojvody a voda domácností. */
export interface DayPeople {
  readonly households: ReturnType<typeof occupiedDwellings>;
  /** Obydlí, která opravují muži vsi – obydlená a dvorec i prázdný (manor.md – Jeden dvorec). */
  readonly repaired: ReturnType<typeof occupiedDwellings>;
  readonly repairNeeds: number[];
  readonly repairNeed: number;
  readonly productivity: number;
  readonly burners: ReturnType<typeof burnerPlans>;
  readonly resting: ReturnType<typeof restingCrafters>;
  readonly crafts: ReturnType<typeof craftHouseholds>;
  readonly travelling: ReturnType<typeof ironTravellers>;
  readonly family: ReturnType<typeof trainingFamily>;
  readonly villagers: ReturnType<typeof villagersToday>['villagers'];
  readonly manorSkip: ReturnType<typeof villagersToday>['manorSkip'];
  readonly harvestDay: ReturnType<typeof harvestHandsDay>;
  readonly chores: ReturnType<typeof dayChores>;
  readonly waterNeeds: ReturnType<typeof householdWater>;
  readonly manor: ReturnType<typeof manorLabor> | null;
  readonly deliveries: ReturnType<typeof charcoalDeliveries>;
}

/** Jízdy vozů dne domluvené před rozdělením práce (klády, uhlí, ruda, hlína, voda). */
export interface DayCartJobs {
  readonly logs: LogHaul[];
  readonly logPlan: HaulPlan;
  /** klády člunem (boats.md) – stavby se stromy v dosahu člunu a svoz čluny dne */
  readonly boatLogs: LogHaul[];
  readonly boatLogPlan: HaulPlan;
  /** jízdy před vodou ráno ve dny orby (`morningWaterDay` je smí doplnit) */
  readonly jobs: CartJobsDay;
  /** odnos uhlí na tyči do kováren, které dnes pracují se vsí (workshops.md – Uhlíř – odnos uhlí) */
  readonly restingFetch: CharcoalCarryDay;
  /** díl kováren z toho – z práce vsi (čd) */
  readonly restingCarry: number;
}

/** Uhlí a ruda ke kovářům, pasení a cesty k sousedům po úlohách dne. */
export interface DayTravel {
  readonly smithCarts: SmithCartsDay;
  /** odnos uhlí na tyči dne – obě fáze (`mergeCarryDays`) */
  readonly fetchPlans: CharcoalCarryDay;
  readonly bellows: ReturnType<typeof smithBellowsToday>;
  readonly herding: ReturnType<typeof herdingDay>;
  readonly purchases: (
    ReturnType<typeof walkPurchases>[number] | ReturnType<typeof ironTripShares>[number]
  )[];
  readonly trade: ReturnType<typeof workExpeditions>;
}
