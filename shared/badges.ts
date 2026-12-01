/**
 * The ten access badges. Each has a colour, a shape and a name, so the game
 * still works for colour-blind players. Index in this array is the badge id.
 */
export interface BadgeDef {
  id: number;
  name: string;
  color: string;
  /** readable text colour on top of `color` */
  ink: string;
  glyph: string;
}

export const BADGES: BadgeDef[] = [
  { id: 0, name: 'Red', color: '#d64545', ink: '#ffffff', glyph: '●' },
  { id: 1, name: 'Blue', color: '#2f6fd6', ink: '#ffffff', glyph: '■' },
  { id: 2, name: 'Green', color: '#2f9e5b', ink: '#ffffff', glyph: '▲' },
  { id: 3, name: 'Yellow', color: '#f2c230', ink: '#2b2118', glyph: '◆' },
  { id: 4, name: 'Purple', color: '#7b4fc9', ink: '#ffffff', glyph: '★' },
  { id: 5, name: 'Orange', color: '#ee8a2b', ink: '#2b2118', glyph: '♥' },
  { id: 6, name: 'Teal', color: '#1f9fa8', ink: '#ffffff', glyph: '✚' },
  { id: 7, name: 'Pink', color: '#e56fa8', ink: '#2b2118', glyph: '♠' },
  { id: 8, name: 'Brown', color: '#8a5a3a', ink: '#ffffff', glyph: '♣' },
  { id: 9, name: 'Grey', color: '#7b8794', ink: '#ffffff', glyph: '✖' },
];

export const BADGE_COUNT = BADGES.length;

/** Colours for the floors (teams). Cycles if there are more teams than colours. */
export const TEAM_COLORS = [
  '#e4572e', '#17a398', '#4b6cb7', '#c2a000', '#8e44ad', '#2e8b57', '#d1457a', '#3d85c6',
  '#b5651d', '#5d6d7e', '#cc5500', '#118ab2', '#7a9e1f', '#a23b72', '#0b8a6b', '#9c6644',
];
