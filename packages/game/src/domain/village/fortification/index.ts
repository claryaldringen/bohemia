// Opevnění (fortifications.md) – obvod z bodů, úseky, brány a cena; čísla v `rules-fortifications.ts`.
export {
  fortificationOutline,
  fortShapeError,
  outlineBend,
  outlinePointAt,
  type FortOutline,
  type FortRun,
  type FortShapeError,
} from './outline';
export { fortificationArea, type FortArea, type FortAreaError } from './squares-outline';
export * from './curve';
export * from './convert';
export * from './proposal';
export * from './segments';
export * from './sections';
export * from './section-spans';
export * from './gates';
export * from './gate-state';
export * from './cost';
export * from './band';
export * from './walls';
export * from './runs';
export * from './gate-parts';
export * from './upgrade';
export * from './life';
export * from './defense';
export * from './refuge';
export * from './threat';
export * from './assault';
export * from './moat';
export * from './rampart';
export * from './pincer';
export * from './reroute';
