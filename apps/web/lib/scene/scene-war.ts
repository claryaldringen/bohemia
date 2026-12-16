import type { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Scene } from '@babylonjs/core/scene';
import { surfaceAt, type Landscape } from '@bohemia/game';
import { journeyOfKey, type SceneFightSeats, type SceneHunt } from '../journey-view';
import { ArmyRenderer, type SceneWar } from './army-renderer';
import type { LitBand } from './fog-of-war';
import type { ChoreoPeople, ExpeditionScenePhase, ExpeditionYard } from './expedition-choreo';
import { HuntRenderer, type HuntStats } from './hunt-renderer';
import {
  JourneyMarker,
  journeyMarks,
  selectedPartyKeys,
  type JourneyMarks,
} from './journey-marker';
import type { RiderPose, SceneJourney } from './journey-riders';
import { CartRenderer } from './cart-renderer';
import { routeAt, type CartCaravan } from './cart-layout';
import { JourneyCartTrails } from './journey-carts';
import {
  pickTraveller,
  travellerCartPlans,
  travellerFigures,
  type SceneTraveller,
} from './travellers';
import { prepareDwellingMaterial } from './village-renderer-shared';
import { fighterWins, type ScreenRect } from './fight-pick';
import type { CaptivesPick } from './village-picking';
import type { Project } from './villager-pick';

/**
 * Člověk výpravy pod kurzorem (cíl Útoku – plán 2026-12-06-groups, Úloha A4): výprava (id
 * z databáze, ne klíč hloučku), skupina, vlastní nebo cizí, ves vlastní skupiny jiné vsi, id osoby
 * (jen vlastní lidé) a válka s rodem skupiny.
 */
export interface JourneyHit {
  journeyId: string;
  partyId: number;
  own: boolean;
  villageId?: string;
  personId: number | null;
  atWar: boolean;
  /** Vesničan napadené vsi v boji nájezdu – Útok na ves s člověkem (`attackTarget`). */
  raidVillageId?: string;
  /** Kupec v boji přepadení karavany – Útok na karavanu (`attackTarget`, Úloha B14). */
  caravanKey?: string;
  /**
   * Zajatec (Úloha 6 plánu 2026-12-08-captives-forest-herds) – `villageId` je jeho ves; Útok na
   * vlastního ho zabije (`attackTarget`). Jinak chybí.
   */
  captive?: true;
}

/** Žádní bojovníci boje skupin (stálý odkaz – `setFightSeats` pozná, že se nic nezměnilo). */
const NO_SEATS: SceneFightSeats = {};

/** Vstupy války ve scéně. */
export interface WarViewDeps {
  scene: Scene;
  /** Plátno – počty mužů a uprchlíků v `data-war-men` / `data-war-refugees` (e2e). */
  canvas: HTMLCanvasElement;
  /** Překreslit v příštím snímku (SceneLoop.requestRender). */
  requestRender: () => void;
  reducedMotion: () => boolean;
  camera: () => ArcRotateCamera | null;
}

/**
 * Válka ve scéně (war.md – Ve scéně; army-renderer.ts): vojsko, boj, pochod, průvody uprchlíků,
 * poslové a mlha války. Poslední snímek války si pamatuje – nová krajina ho dostane hned.
 */
export class SceneWarView {
  private army: ArmyRenderer | null = null;
  /** Co se kreslí – válka tažení, jinak boj skupin (`campaignWar ?? fightWar`). */
  private war: SceneWar | null = null;
  /** Válka tažení na mapě (`set`) – má přednost před bojem skupin. */
  private campaignWar: SceneWar | null = null;
  /** Boj skupin na mapě (`setFight` – plán 2026-12-06-groups, Úloha A4). */
  private fightWar: SceneWar | null = null;
  /** Kdo je který bojovník boje skupin `fightWar` (Úloha B6); bez boje prázdné. */
  private fightSeats: SceneFightSeats = {};
  /** Bojovníci tažení či nájezdu na ves obránce, kterého scéna kreslí (`set`). */
  private campaignSeats: SceneFightSeats = NO_SEATS;
  /** Výjezdy vojvody na mapě (vlastní i návštěvníci – journey-riders.ts). */
  private journeys: readonly SceneJourney[] = [];
  /** Kdo jde mapou – karavany kupců a cesty mezi vsemi (travellers.ts). */
  private travellers: readonly SceneTraveller[] = [];
  /** Vybraná karavana (klíč – panel karavany); null – žádná. */
  private selectedTraveller: string | null = null;
  /** Vozy karavan kupců a cest se spřežením a vozkou (cart-renderer.ts) a jejich plány. */
  private travellerCarts: CartRenderer | null = null;
  private travellerPlans: CartCaravan[] = [];
  /** Byl naposled některý vůz cest na mapě – po odjezdu posledního ještě jeden snímek. */
  private travellerCartsShown = false;
  /**
   * Vozy s jídlem za hloučky výprav (journey-carts.ts – stopy hloučků) a jejich plány; kreslí je
   * tentýž CartRenderer jako vozy cest (`travellerCarts`).
   */
  private readonly journeyCartTrails = new JourneyCartTrails();
  private journeyCartPlans: CartCaravan[] = [];
  /** Jel naposled některý vůz za hloučkem – po zastavení ještě jeden snímek (voli stojí). */
  private journeyCartsMoving = false;
  /** Praporek cíle vlastního výjezdu (journey-marker.ts). */
  private marker: JourneyMarker | null = null;
  /** Místa dvorce pro odjezd a příjezd výjezdu (expedition-choreo.ts). */
  private yard: ExpeditionYard | null = null;
  private people: ChoreoPeople | null = null;
  /** Vybraná osoba vsi – kroužek výběru pod ní, je-li mužem vlastního výjezdu. */
  private selectedMen: readonly number[] = [];
  /** Ves vybraných lidí, není-li to ves scény (`VillageTarget.villageId`). */
  private selectedVillage: string | undefined = undefined;
  /** Vybraní zajatci vlastní výpravy (ves a číslo) – kroužek pod nimi. */
  private selectedCaptives: readonly { villageId: string; personId: number }[] = [];
  /** Vybrané kusy dobytka vlastní výpravy (Úloha 15) – kroužek jede s nimi. */
  private selectedHerd: { journeyId: string; ids: readonly number[] } | null = null;
  /** Stopa rodu pro mlhu cizí mapy výjezdu; null – bez mlhy výjezdu (army-renderer.ts). */
  private trail: readonly (readonly [number, number])[] | null = null;
  /** Pásy cest nad závojem (mapa rodu nebo vazala – army-renderer.ts `setLitBands`). */
  private lit: { bands: readonly LitBand[]; key: string } | null = null;
  /** Lov vsi – zvíře, honci, psi a tyč (hunt-renderer.ts); útočníky kreslí vojsko jako výpravu. */
  private hunt: HuntRenderer | null = null;
  private huntView: SceneHunt | null = null;

  constructor(private readonly deps: WarViewDeps) {}

  /** Vojsko nové krajiny (staré se zahodí); `decalHeight` – výška sítě terénu. */
  build(landscape: Landscape, decalHeight: (x: number, z: number) => number): void {
    this.army?.dispose();
    this.army = new ArmyRenderer(this.deps.scene, {
      groundHeight: decalHeight,
      forestAt: (x, z) => {
        const half = (landscape.size * landscape.cellSizeM) / 2;
        const tx = Math.floor((x + half) / landscape.cellSizeM);
        const ty = Math.floor((z + half) / landscape.cellSizeM);
        if (tx < 0 || ty < 0 || tx >= landscape.size || ty >= landscape.size) return false;
        return surfaceAt(landscape, tx, ty) === 'forest';
      },
      extentM: landscape.size * landscape.cellSizeM,
      onLoaded: () => {
        this.deps.requestRender();
      },
    });
    this.travellerCarts?.dispose();
    this.travellerCarts = new CartRenderer(this.deps.scene, {
      baseUrl: '/models/',
      groundHeight: decalHeight,
      prepareMaterial: prepareDwellingMaterial,
      onLoaded: () => {
        this.deps.requestRender();
      },
    });
    this.marker?.dispose();
    this.marker = new JourneyMarker(this.deps.scene, decalHeight);
    this.hunt?.dispose();
    this.hunt = new HuntRenderer(this.deps.scene, {
      groundHeight: decalHeight,
      onLoaded: () => {
        this.deps.requestRender();
      },
    });
    if (this.huntView) this.hunt.set(this.huntView, Date.now(), this.deps.reducedMotion());
    this.army.setExpeditionYard(this.yard);
    this.army.setChoreoPeople(this.people);
    this.army.selectJourneyMen(this.selectedMen, this.selectedVillage);
    this.army.selectJourneyCaptives(this.selectedCaptives);
    this.army.selectJourneyHerd(this.selectedHerd);
    this.army.setFightSeats(this.shownSeats());
    if (this.war) this.army.set(this.war, Date.now(), this.deps.reducedMotion(), null);
    if (this.journeys.length > 0) {
      this.army.setJourneys(this.journeys, Date.now(), this.deps.reducedMotion(), null);
      this.marker.set(this.marks());
    }
    this.army.selectTraveller(this.selectedTraveller);
    if (this.travellers.length > 0) {
      this.army.setTravellers(this.travellers, Date.now(), this.deps.reducedMotion(), null);
    }
    if (this.travellers.length > 0 || this.journeyCartPlans.length > 0) {
      this.travellerCarts.setCarts(this.mapCartPlans(), Date.now());
    }
    if (this.trail) this.army.setJourneyFog(this.trail);
    if (this.lit) this.army.setLitBands(this.lit.bands, this.lit.key);
  }

  /** Pásy cest, které závoj nekryje; null – žádné (army-renderer.ts `setLitBands`). */
  setLitBands(bands: readonly LitBand[] | null, key: string): void {
    this.lit = bands && bands.length > 0 ? { bands, key } : null;
    if (this.army?.setLitBands(bands, key)) this.deps.requestRender();
  }

  /**
   * Mlha cizí mapy výjezdu (journey.md – Scéna cizí mapy): odkryté ze stopy rodu šeré, okolí
   * vlastních jezdců jasné; null – bez mlhy výjezdu. Drží se i přes novou krajinu.
   */
  setJourneyFog(trail: readonly (readonly [number, number])[] | null): void {
    this.trail = trail;
    if (this.army?.setJourneyFog(trail)) this.deps.requestRender();
  }

  /** Mlha v bodě (e2e): neobjevené, objevené, v dohledu; bez závoje null. */
  fogAt(x: number, z: number): 'hidden' | 'explored' | 'seen' | 'lit' | null {
    return this.army?.fogAt(x, z) ?? null;
  }

  /**
   * Výjezdy vojvody na mapě (journey.md – Scéna vsi): jezdci jako muži rodu ve vojsku, praporek
   * v cíli. Prázdný seznam – nic.
   */
  setJourneys(list: readonly SceneJourney[]): void {
    this.journeys = list;
    const army = this.army?.setJourneys(
      list,
      Date.now(),
      this.deps.reducedMotion(),
      this.deps.camera(),
    );
    const marks = this.marker?.set(this.marks());
    // vozy s jídlem za hloučky (journey-carts.ts) – stopa z mužů, jak je vojsko právě nakreslilo
    const hadCarts = this.journeyCartPlans.length > 0;
    this.journeyCartPlans = this.journeyCartTrails.plans(list, () => this.journeyRiders());
    const carts = hadCarts || this.journeyCartPlans.length > 0;
    if (carts) this.travellerCarts?.setCarts(this.mapCartPlans(), Date.now());
    if (army || marks || carts) this.deps.requestRender();
  }

  /** Muži výprav, jak je vojsko nakreslilo (stopy vozů za hloučky). */
  private journeyRiders(): readonly RiderPose[] {
    return this.army?.journeyRiders() ?? [];
  }

  /** Plány vozů na mapě: vozy karavan a cest, za nimi vozy s jídlem za hloučky výprav. */
  private mapCartPlans(): CartCaravan[] {
    return this.journeyCartPlans.length > 0
      ? [...this.travellerPlans, ...this.journeyCartPlans]
      : this.travellerPlans;
  }

  /**
   * Kdo jde mapou vsi (docs/code/scene-village.md – Karavany kupců ve scéně, Cesty mezi vsemi ve
   * scéně) – vozy, lidé a dobytek po ose cesty; prázdný seznam – nic. Drží se i přes novou krajinu.
   */
  setTravellers(list: readonly SceneTraveller[]): void {
    this.travellers = list;
    this.travellerPlans = travellerCartPlans(list);
    const nowMs = Date.now();
    this.travellerCarts?.setCarts(this.mapCartPlans(), nowMs);
    const army = this.army?.setTravellers(
      list,
      nowMs,
      this.deps.reducedMotion(),
      this.deps.camera(),
    );
    if (army || this.travellerPlans.length > 0 || this.travellerCartsShown) {
      this.deps.requestRender();
    }
  }

  /**
   * Vozy karavan kupců a cest a vozy s jídlem za hloučky v okamžiku `nowMs` – jen když je některý
   * na mapě (a jednou po odjezdu posledního); true = překreslit. Vůz za hloučkem jede po stopě,
   * která se s hloučkem mění – obal vozů pro něj neplatí, zapisuje se bez kamery, a jen když jede
   * (a jednou po zastavení – kreslí se jen při změně).
   */
  private animateTravellerCarts(nowMs: number, camera: Camera): boolean {
    if (!this.travellerCarts) return false;
    if (this.travellerPlans.length === 0 && this.journeyCartPlans.length === 0) return false;
    let following = false;
    let moving = false;
    for (const p of this.journeyCartPlans) {
      const at = p.at(nowMs);
      following ||= at.visible;
      moving ||= at.visible && at.speed > 0;
    }
    const travellers = this.travellerPlans.some((p) => p.at(nowMs).visible);
    const shown = travellers || following;
    const was = this.travellerCartsShown;
    const wasMoving = this.journeyCartsMoving;
    this.travellerCartsShown = shown;
    this.journeyCartsMoving = moving;
    if (!shown && !was) return false;
    if (!travellers && shown && was && !moving && !wasMoving) return false;
    // poslední snímek po odjezdu zapíše skryté vozy i mimo záběr
    const moved = this.travellerCarts.animate(nowMs, travellers && !following ? camera : null);
    return moved || shown !== was;
  }

  /** Vozy s jídlem za hloučky, jak jsou teď nakreslené (e2e – poloha jha); skrytý vůz ne. */
  journeyCartSpots(): { x: number; z: number }[] {
    const nowMs = Date.now();
    return this.journeyCartPlans.flatMap((p) => {
      const at = p.at(nowMs);
      if (!at.visible) return [];
      const yoke = routeAt(p.routes[at.leg], at.s, { x: 0, z: 0, hx: 0, hz: 1, heading: 0 });
      return [{ x: yoke.x, z: yoke.z }];
    });
  }

  /** Praporek jen u vybrané skupiny (journey-marker.ts). */
  private marks(): JourneyMarks {
    return journeyMarks(
      this.journeys,
      selectedPartyKeys(this.journeys, this.selectedMen, this.selectedVillage),
    );
  }

  /**
   * Lov vsi ve scéně (plán 2026-11-22-hunting – Úloha 10): vyhnané zvíře, honci, psi a odnos na
   * tyči; null – žádný. Drží se i přes novou krajinu.
   */
  setHunt(hunt: SceneHunt | null): void {
    this.huntView = hunt;
    if (this.hunt?.set(hunt, Date.now(), this.deps.reducedMotion())) this.deps.requestRender();
  }

  /** Živé vyhnané zvíře pod kurzorem (CSS px) – cíl povelu; nic – null. */
  quarryHit(x: number, y: number, project: Project): { distance: number } | null {
    return this.hunt?.quarryHit(x, y, project) ?? null;
  }

  /** Lov, jak je nakreslený (e2e). */
  huntStats(): HuntStats {
    return this.hunt?.stats() ?? { quarry: null, beaters: [], dogs: 0, pole: null };
  }

  /**
   * Karavana pod kurzorem (CSS px) – vůz, člověk nebo zvíře kupců či cesty mezi vsemi
   * (`pickTraveller`); nic – null.
   */
  travellerHit(
    x: number,
    y: number,
    project: Project,
    groundHeight: (x: number, z: number) => number,
  ): { key: string; distance: number } | null {
    return pickTraveller(this.travellers, Date.now(), x, y, project, groundHeight);
  }

  /** Karavana kupců pod kurzorem (CSS px) – cíl Útoku (plán 2026-12-06-groups – Úloha B14); nic – null. */
  caravanHit(
    x: number,
    y: number,
    project: Project,
    groundHeight: (x: number, z: number) => number,
  ): { key: string; distance: number } | null {
    const caravans = this.travellers.filter((t) => t.kind === 'caravan');
    return caravans.length > 0
      ? pickTraveller(caravans, Date.now(), x, y, project, groundHeight)
      : null;
  }

  /** Lidé karavan v tuto chvíli – klíč karavany a bod (e2e). */
  travellerSpots(): { key: string; x: number; z: number }[] {
    const nowMs = Date.now();
    return this.travellers.flatMap((t) =>
      travellerFigures([t], nowMs).figures.map((f) => ({ key: t.key, x: f.x, z: f.z })),
    );
  }

  /** Vybraná karavana – kroužky pod jejími lidmi (army-renderer.ts); null – žádná. */
  selectTraveller(key: string | null): void {
    this.selectedTraveller = key;
    if (this.army?.selectTraveller(key)) this.deps.requestRender();
  }

  /** Muž výjezdu pod kurzorem (CSS px) – výběr klikem; nic – null. */
  riderHit(x: number, y: number, project: Project): { pose: RiderPose; distance: number } | null {
    return this.army?.riderHit(x, y, project) ?? null;
  }

  /**
   * Místa dvorce pro odjezd a příjezd výjezdu (villager-plan-lord.ts – `expeditionYard`); domov, od
   * kterého se odjezd a příjezd měří, nese výjezd ze serveru (expedition-choreo.ts).
   */
  /**
   * Člověk pod kurzorem pro výběr klikem (`ScenePointer`): muž výjezdu (`riderHit`), nebo vlastní
   * bojovník boje skupin – ten jen sám (`alone`, ne celá skupina; Úloha B6) – bližší průmět vyhraje.
   */
  peopleHit(
    x: number,
    y: number,
    project: Project,
  ): {
    pose: {
      journeyId: string;
      personId: number | null;
      villageId?: string;
      alone?: true;
      captive?: true;
    };
    distance: number;
  } | null {
    const rider = this.riderHit(x, y, project);
    const fighter = this.army?.fighterHit(x, y, project, true) ?? null;
    if (!fighter || !fighterWins(rider, fighter)) return rider;
    const { seat } = fighter;
    return {
      pose: {
        journeyId: seat.journeyId,
        personId: seat.personId,
        ...(seat.villageId !== undefined ? { villageId: seat.villageId } : {}),
        alone: true,
      },
      distance: fighter.distance,
    };
  }

  /**
   * Vlastní lidé v boji skupin (Úloha B6), lidé výjezdů a zajatci ve scéně – výběr tažením
   * obdélníku.
   */
  hasOwnFighters(): boolean {
    return (
      Object.values(this.shownSeats()).some((s) => s.own) || this.army?.hasOwnRiders() === true
    );
  }

  /**
   * Vlastní bojovníci a lidé výjezdů v obdélníku tažení (CSS px): id osob vsi prvního z nich (lidé
   * jedné vsi – výběr je po vsích) a zajatci výpravy prvního z nich (ves a číslo – jako v 0 A.D. jde
   * vybrat obojí); nikdo – null.
   */
  fightersIn(
    rect: ScreenRect,
    project: Project,
  ): { ids: number[]; villageId?: string; captives?: CaptivesPick } | null {
    const seats = this.army?.fightersIn(rect, project) ?? [];
    const riders = this.army?.ridersIn(rect, project) ?? [];
    const own = [
      ...seats.map((s) => ({ personId: s.personId, villageId: s.villageId })),
      ...riders
        .filter((p) => !p.captive)
        .map((p) => ({ personId: p.personId!, villageId: p.villageId })),
    ];
    const first = own[0];
    const ids = [
      ...new Set(own.filter((s) => s.villageId === first?.villageId).map((s) => s.personId)),
    ];
    const held = riders.filter((p) => p.captive && p.villageId !== undefined);
    const journeyId = held[0] ? journeyOfKey(held[0].journeyId) : null;
    const refs = held
      .filter((p) => journeyOfKey(p.journeyId) === journeyId)
      .map((p) => ({ villageId: p.villageId!, personId: p.personId! }));
    if (ids.length === 0 && refs.length === 0) return null;
    return {
      ids,
      ...(first?.villageId === undefined ? {} : { villageId: first.villageId }),
      ...(journeyId === null ? {} : { captives: { journeyId, refs } }),
    };
  }

  /**
   * Člověk výpravy pod kurzorem a jeho skupina (`JourneyHit`) – muž hloučku, nebo bojovník boje
   * skupin (Úloha B6; cizí na druhé straně než lidé hráče je nepřítel – `atWar`); skupina bez
   * `partyId` – null.
   */
  journeyHit(x: number, y: number, project: Project): JourneyHit | null {
    const hit = this.riderHit(x, y, project);
    const fighter = this.army?.fighterHit(x, y, project) ?? null;
    if (fighter && (!hit || fighter.distance < hit.distance)) {
      const { seat } = fighter;
      return {
        journeyId: seat.journeyId,
        partyId: seat.partyId,
        own: seat.own,
        ...(seat.villageId !== undefined ? { villageId: seat.villageId } : {}),
        personId: seat.personId,
        atWar: !seat.own && !this.army!.ownFightSides().has(fighter.side),
        ...(seat.raidVillageId !== undefined ? { raidVillageId: seat.raidVillageId } : {}),
        ...(seat.caravanKey !== undefined ? { caravanKey: seat.caravanKey } : {}),
      };
    }
    if (!hit) return null;
    const journey = this.journeys.find((j) => j.journeyId === hit.pose.journeyId);
    if (journey?.partyId === undefined) return null;
    // zajatec – ves a číslo z postavy (čísla lidí se mezi vsemi opakují)
    const village = hit.pose.captive ? hit.pose.villageId : journey.villageId;
    return {
      journeyId: journeyOfKey(journey.journeyId),
      partyId: journey.partyId,
      own: journey.own,
      ...(village !== undefined ? { villageId: village } : {}),
      personId: hit.pose.personId,
      atWar: journey.atWar === true,
      ...(hit.pose.captive ? { captive: true as const } : {}),
    };
  }

  setExpeditionYard(yard: ExpeditionYard | null): void {
    this.yard = yard;
    this.army?.setExpeditionYard(yard);
  }

  /** Postavy vsi, ze kterých scénáře výprav začínají (villagers.ts). */
  setChoreoPeople(people: ChoreoPeople | null): void {
    this.people = people;
    this.army?.setChoreoPeople(people);
  }

  /**
   * Vybraní lidé vsi `villageId` (chybí – ves scény; prázdné – nikdo): muž vlastní výpravy má pod
   * sebou kroužek výběru, který jede s ním – vybraný zůstane vybraný i po odjezdu z vsi (journey.md
   * – Výběr).
   */
  /** Vybraní zajatci vlastní výpravy – kroužek jede s nimi (Úloha 6 plánu 2026-12-08-captives-forest-herds). */
  selectJourneyCaptives(refs: readonly { villageId: string; personId: number }[]): void {
    this.selectedCaptives = refs;
    if (this.army?.selectJourneyCaptives(refs)) this.deps.requestRender();
  }

  /**
   * Vybrané kusy dobytka vlastní výpravy `journeyId` (Úloha 15 plánu 2026-12-08-captives-forest-herds)
   * – kroužek jede s nimi; null – žádné.
   */
  selectJourneyHerd(pick: { journeyId: string; ids: readonly number[] } | null): void {
    this.selectedHerd = pick;
    if (this.army?.selectJourneyHerd(pick)) this.deps.requestRender();
  }

  /** Vlastní kus dobytka výpravy pod kurzorem (`ArmyRenderer.herdHit`); žádný – null. */
  herdHit(x: number, y: number, project: Project): ReturnType<ArmyRenderer['herdHit']> {
    return this.army?.herdHit(x, y, project) ?? null;
  }

  /** Id vlastních kusů druhu v záběru (dvojklik – `ArmyRenderer.herdInView`). */
  herdInView(...args: Parameters<ArmyRenderer['herdInView']>): number[] {
    return this.army?.herdInView(...args) ?? [];
  }

  /** Kusy dobytka výprav, jak jsou nakreslené (e2e). */
  journeyHerd(): ReturnType<ArmyRenderer['journeyHerd']> {
    return this.army?.journeyHerd() ?? [];
  }

  selectJourneyMen(personIds: readonly number[], villageId?: string): void {
    this.selectedMen = personIds;
    this.selectedVillage = villageId;
    const ring = this.army?.selectJourneyMen(personIds, villageId);
    const banner = this.marker?.set(this.marks());
    if (ring || banner) this.deps.requestRender();
  }

  /** Kde je teď muž vlastního výjezdu (`ArmyRenderer.journeyManAt`); není-li ve scéně, null. */
  journeyManAt(personId: number, villageId?: string): { x: number; z: number } | null {
    return this.army?.journeyManAt(personId, villageId) ?? null;
  }

  /** Koně a muži vsi, kteří odjíždějí nebo přijíždějí – ohrada a den rodiny je nekreslí. */
  journeyAway(): { horses: number[]; men: number[]; hidden: number[] } {
    return this.army?.journeyAway() ?? { horses: [], men: [], hidden: [] };
  }

  /**
   * Výjezdy ve scéně pro e2e: muži, jak jsou nakreslení, praporek, fáze vlastního
   * výjezdu (odjíždí, jede, přijíždí), koně bez jezdce mezi ohradou a kůlem, brána dvorce a jha
   * vozů s jídlem za hloučky.
   */
  journeyStats(): {
    riders: readonly RiderPose[];
    banner: { x: number; z: number } | null;
    phase: ExpeditionScenePhase | null;
    led: { x: number; z: number }[];
    groom: { x: number; z: number } | null;
    gate: { x: number; z: number } | null;
    selected: { x: number; z: number } | null;
    carts: { x: number; z: number }[];
    fighters: { id: string; x: number; z: number; own: boolean; selected: boolean }[];
  } {
    const marks = this.marker?.stats() ?? { banner: null };
    return {
      fighters: this.army?.journeyFighters() ?? [],
      riders: this.army?.journeyRiders() ?? [],
      ...marks,
      phase: this.army?.journeyPhase() ?? null,
      led: (this.army?.journeyLed() ?? []).map((h) => ({ x: h.x, z: h.z })),
      groom: this.army?.journeyGroom() ?? null,
      gate: this.yard ? { ...this.yard.gate } : null,
      selected: this.army?.journeyRing() ?? null,
      carts: this.journeyCartSpots(),
    };
  }

  /**
   * Válka ve scéně: poslední snímek boje po taktu, pochod, útěk vsi, odehnané stádo a mlha
   * války; null – nic. Mezi takty se muži posouvají plynule v `animate()`.
   */
  set(war: SceneWar | null, seats: SceneFightSeats = NO_SEATS): void {
    this.campaignWar = war;
    this.campaignSeats = war ? seats : NO_SEATS;
    this.show(war ?? this.fightWar);
  }

  /**
   * Boj skupin na mapě (plán 2026-12-06-groups – Úloha A4): kreslí ho vojsko jako boj tažení, jen
   * když na mapě není tažení (`SceneWar` je jeden – tažení má přednost); null – žádný.
   */
  setFight(war: SceneWar | null, seats: SceneFightSeats = {}): void {
    this.fightWar = war;
    this.fightSeats = war ? seats : {};
    if (this.campaignWar === null) this.show(war);
    else if (this.army?.setFightSeats(this.shownSeats())) this.deps.requestRender();
  }

  /**
   * Bojovníci boje, který scéna kreslí: tažení či nájezd na ves obránce (`set` – vesničané v boji
   * nájezdu, řízení mužů v nájezdu), jinak boj skupin (`setFight`).
   */
  private shownSeats(): SceneFightSeats {
    if (this.campaignWar !== null) return this.campaignSeats;
    return this.fightWar !== null ? this.fightSeats : NO_SEATS;
  }

  private show(war: SceneWar | null): void {
    this.war = war;
    this.army?.setFightSeats(this.shownSeats());
    const dataset = this.deps.canvas.dataset;
    // kolik mužů scéna dostala (boj – bojovníci, pochod – muži skupin) – pro e2e
    const men = war ? (war.battle?.fighters.length ?? 0) + (war.march?.members.length ?? 0) : 0;
    if (men > 0) dataset.warMen = String(men);
    else delete dataset.warMen;
    // lidé průvodů uprchlíků a poslové (Ú14) – pro e2e
    const alarm = war?.alarm;
    const refugees = alarm
      ? alarm.refugees.reduce((n, r) => n + r.people.length, 0) + alarm.messengers.length
      : 0;
    if (refugees > 0) dataset.warRefugees = String(refugees);
    else delete dataset.warRefugees;
    if (this.army?.set(war, Date.now(), this.deps.reducedMotion(), this.deps.camera())) {
      this.deps.requestRender();
    }
  }

  /** Meshe vojska, které se kreslí, a počty instancí (e2e, měření). */
  stats(): { name: string; count: number }[] {
    return this.army?.stats() ?? [];
  }

  /** Vojsko a boj – mezi takty plynule, šípy a prach; lov; true, když se něco v záběru hnulo. */
  animate(epochMs: number, camera: Camera): boolean {
    const army = this.army?.animate(epochMs, camera) ?? false;
    const hunt = this.hunt?.animate(epochMs, camera) ?? false;
    const carts = this.animateTravellerCarts(epochMs, camera);
    return army || hunt || carts;
  }

  dispose(): void {
    this.army?.dispose();
    this.marker?.dispose();
    this.hunt?.dispose();
    this.travellerCarts?.dispose();
    // uvolněnou scénu může držet zastaralý uzávěr Reactu – bez odkazů na meshe a data
    // (LandscapeScene.releaseData)
    this.army = this.marker = this.hunt = this.travellerCarts = null;
    this.war = this.campaignWar = this.fightWar = this.huntView = this.trail = this.lit = null;
    this.journeys = this.travellers = this.travellerPlans = this.journeyCartPlans = [];
  }
}
