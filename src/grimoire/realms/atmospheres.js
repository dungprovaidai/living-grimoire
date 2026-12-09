import * as THREE from 'three';

// Light, sky and paper settings per realm. Colours and numbers are blended
// during a page turn.
const def = {
  fire: {
    bgInner: '#42201a', bgOuter: '#151211', nebula: 0,
    hemiSky: '#8c7a86', hemiGround: '#2c120c', hemi: 0.95,
    keyColor: '#ffe4d0', key: 2.1, rimColor: '#ff6a2a', rim: 1.15,
    underColor: '#ff5a14', under: 0.8,
    accent: '#ff6a1e', ui: '#ff9a52',
    pageTint: '#fbeede', edgeTint: '#ffead2', runeGlow: 0.03,
    sliver: '#ff6a0c', sliverPower: 1.5, sliverOpacity: 1,
    bloom: 0.34,
  },
  ocean: {
    bgInner: '#183240', bgOuter: '#0d151d', nebula: 0,
    hemiSky: '#9fd2e6', hemiGround: '#10303c', hemi: 1.15,
    keyColor: '#f4f2ea', key: 1.9, rimColor: '#38c8ee', rim: 1.6,
    underColor: '#22b8d8', under: 2.2,
    accent: '#3fd8ea', ui: '#7fe3ee',
    pageTint: '#f4efdc', edgeTint: '#f6eed8', runeGlow: 0.03,
    sliver: '#7fe8ff', sliverPower: 0.6, sliverOpacity: 0,
    bloom: 0.2,
  },
  forest: {
    bgInner: '#213a30', bgOuter: '#0e1819', nebula: 0,
    hemiSky: '#a8d0b4', hemiGround: '#163022', hemi: 0.95,
    keyColor: '#ffe8bc', key: 1.9, rimColor: '#4fd8a8', rim: 1.4,
    underColor: '#2fd0a0', under: 1.8,
    accent: '#a6e85e', ui: '#bfe58a',
    pageTint: '#efe0bc', edgeTint: '#f2dcb4', runeGlow: 0.03,
    sliver: '#f2dfae', sliverPower: 0.85, sliverOpacity: 1,
    bloom: 0.24,
  },
  cosmic: {
    bgInner: '#1f1738', bgOuter: '#0d0c17', nebula: 0.65,
    hemiSky: '#9a8ad6', hemiGround: '#1c1238', hemi: 0.95,
    keyColor: '#ffeada', key: 2.15, rimColor: '#9a62ff', rim: 1.9,
    underColor: '#7a52ff', under: 1.5,
    accent: '#a87cff', ui: '#c6adff',
    pageTint: '#fff6e2', edgeTint: '#fff0da', runeGlow: 0.04,
    sliver: '#b48cff', sliverPower: 1.5, sliverOpacity: 0.92,
    bloom: 0.26,
  },
  frost: {
    bgInner: '#16304a', bgOuter: '#0a1220', nebula: 0.4,
    hemiSky: '#a8d4ff', hemiGround: '#1c2c5a', hemi: 1.05,
    keyColor: '#dcecff', key: 1.85, rimColor: '#5ad8ff', rim: 1.8,
    underColor: '#58c8ff', under: 1.9,
    accent: '#7fe4ff', ui: '#a6ecff',
    pageTint: '#eaf2fa', edgeTint: '#eef6ff', runeGlow: 0.035,
    sliver: '#8ae8ff', sliverPower: 1.1, sliverOpacity: 0.9,
    bloom: 0.3,
  },
};

const COLORS = ['bgInner', 'bgOuter', 'hemiSky', 'hemiGround', 'keyColor', 'rimColor', 'underColor', 'accent', 'ui', 'pageTint', 'edgeTint', 'sliver'];
const NUMBERS = ['nebula', 'hemi', 'key', 'rim', 'under', 'runeGlow', 'sliverPower', 'sliverOpacity', 'bloom'];

export function atmosphere(name) {
  const src = def[name];
  const out = {};
  for (const k of COLORS) out[k] = new THREE.Color(src[k]);
  for (const k of NUMBERS) out[k] = src[k];
  return out;
}

export function blend(out, a, b, t) {
  for (const k of COLORS) out[k].copy(a[k]).lerp(b[k], t);
  for (const k of NUMBERS) out[k] = a[k] + (b[k] - a[k]) * t;
  return out;
}

export const CHAPTERS = [
  { id: 'fire', name: 'Fire', title: 'The Ashen Peak', line: 'Where the mountain breathes and the stones drink light.' },
  { id: 'ocean', name: 'Ocean', title: 'The Drowned Isles', line: 'Tides that spill from the margins and never run dry.' },
  { id: 'forest', name: 'Forest', title: 'The Elderwood', line: 'Old roots, older stones, and small lights that follow you.' },
  { id: 'cosmic', name: 'Cosmos', title: 'The Hungry Star', line: 'A sky pressed flat between pages, still turning.' },
  { id: 'frost', name: 'Frost', title: 'The Glass Kingdom', line: 'A winter court sealed in ice, where the aurora sleeps above the glacial citadel.' },
];
