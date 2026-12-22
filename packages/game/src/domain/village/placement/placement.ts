// Umisťování staveb (rozcestník) – kontroly jsou rozdělené podle témat do placement-<téma>.ts.
// Podmoduly neimportují odsud, jen přímo ze sourozenců.

export { MAX_CEMETERY_CELLS, MAX_FIELD_CELLS, MAX_ORCHARD_CELLS } from './placement-types';
export type {
  CemeteryPreview,
  DwellingPlacementCheck,
  FieldPreview,
  OrchardPreview,
  PlacementCheck,
  PlacementVillage,
  PlacementWhere,
  SacredPlacementCheck,
} from './placement-types';
export {
  canonicalPlot,
  cellCorners,
  dwellingFootprint,
  dwellingPlot,
  nearestPlotVariant,
  plotHousePosition,
  plotHouseRotation,
  rotatedPlot,
  yardRotation,
} from './placement-geometry';
export type { PlacedDwelling } from './placement-geometry';
export { forestClearingsOf, freeDwellingClearings } from './placement-land';
export {
  checkCampSite,
  checkDwellingPlacement,
  checkKilnSite,
  checkPlotPlacement,
  checkWorkshopPlacement,
  dwellingShapeFits,
  existingPlotSquare,
} from './placement-dwellings';
export type { PlotPlacementCheck } from './placement-dwellings';
export { checkPenPlacement, penSquaresFromCells } from './placement-pens';
export type { PenPlacementCheck, PenSquaresCheck } from './placement-pens';
export {
  placementVillageOf,
  placementWalk,
  playerPlacementVillage,
  villageDwellingPositions,
} from './placement-village';
export {
  forestEdgeDistanceM,
  livestockLandAt,
  squareWaterDistanceM,
  waterDistanceM,
  withForestDistances,
  villageOrigin,
  withLivestockLand,
} from './placement-squares';
export {
  CEMETERY_AT_CHURCH_ONLY,
  cemeteryPartsFromCells,
  fieldPartsFromCells,
  orchardPartsFromCells,
} from './placement-fields';
export { vineyardPartsFromCells, VINEYARD_STEEP } from './placement-vineyard';
export type { VineyardPreview, VineyardSquareInput } from './placement-vineyard';
export { vineyardGround } from './vineyard-slope';
export type { VineyardGround } from './vineyard-slope';
export {
  checkSacredBuildingPlacement,
  checkThreshingFloorPlacement,
  sparedOf,
} from './placement-sacred';
export type { ThreshingFloorPlacementCheck } from './placement-sacred';
export {
  PIER_NOT_IN_RIVER,
  PIER_NO_LANDING,
  PIER_ONLY_AT_RIVER,
  checkPierPlacement,
  pierOrientation,
} from './placement-pier';
export type { PierPlacementCheck } from './placement-pier';
export {
  BRIDGE_ONLY_OVER_WATER,
  BRIDGE_STEEP_BANK,
  BRIDGE_TWO_STREAMS,
  bridgeSpanAt,
  checkBridgePlacement,
} from './placement-bridge';
export type { BridgeSpan } from './placement-bridge';
export { bridgeFootprint, bridgeFootprintsOf } from '../bridges/bridge-footprint';
export {
  checkFortificationPlacement,
  FORT_BAD_POINTS,
  FORT_CROSSING,
  FORT_OUTSIDE,
  FORT_OVER_BUILDING,
  FORT_OVER_WATER,
  FORT_OVER_OUTCROP,
  FORT_TOO_STEEP,
  FORT_SHARP,
  FORT_TOO_FEW,
  FORT_TOO_SMALL,
  FORT_TOUCHES,
} from './placement-fortifications';
export type { FortPlacementCheck } from './placement-fortifications';
