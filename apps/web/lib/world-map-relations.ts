import type { SettlementRelation } from '@bohemia/game';

// Samostatný modul (ne `WorldMapSvg.tsx` s 'use client'): stránka mapy je serverová komponenta
// a export objektu z klientského modulu by dostala jen odkaz klienta – legenda by byla prázdná.

/** Barvy sídel podle vztahu k vybranému rodu (world-description.md – Vztah k rodu) a legenda. */
export const RELATIONS: Readonly<
  Record<SettlementRelation, { label: string; fill: string; text: string; icon: string }>
> = {
  own: { label: 'vlastní rod', fill: '#7c3aed', text: '#4c1d95', icon: '/icons/house/banner.png' },
  vassal: { label: 'vazal', fill: '#0ea5e9', text: '#075985', icon: '/icons/house/hands.png' },
  lord: { label: 'pán', fill: '#eab308', text: '#854d0e', icon: '/icons/house/throne.png' },
  enemy: { label: 'nepřítel', fill: '#dc2626', text: '#7f1d1d', icon: '/icons/house/sword.png' },
  player: {
    label: 'ostatní hráči',
    fill: '#f472b6',
    text: '#9d174d',
    icon: '/icons/newcomer/banner-free.png',
  },
  npc: { label: 'NPC', fill: '#6b7280', text: '#374151', icon: '/icons/house/lodge.png' },
};
