// The lake's inhabitants. `zones` are cast-distance bands (0 shallows, 1 open water,
// 2 the deep shelf); `hours` biases the time of day (0 dawn, 1 midday, 2 dusk).
// weight is kilograms [min, max]; fight is how hard it pulls; points scale with weight.
export const SPECIES = [
  { id: 'minnow',  name: 'Sun Minnow',     rarity: 'common',    zones: [0, 1],    hours: [0, 1, 2], weight: [0.05, 0.3],  fight: 0.25, points: 30,  body: '#f2c14e', fin: '#e08a2e', belly: '#fbe7b2', pattern: 'stripe' },
  { id: 'bluegill',name: 'Bluegill',       rarity: 'common',    zones: [0, 1],    hours: [0, 1],    weight: [0.2, 0.8],   fight: 0.4,  points: 45,  body: '#4e7fb8', fin: '#2c4f7c', belly: '#cfe3f5', pattern: 'bars' },
  { id: 'perch',   name: 'Golden Perch',   rarity: 'common',    zones: [0, 1, 2], hours: [0, 2],    weight: [0.3, 1.1],   fight: 0.5,  points: 60,  body: '#e8a13a', fin: '#b85c1e', belly: '#f7ddae', pattern: 'bars' },
  { id: 'trout',   name: 'Rainbow Trout',  rarity: 'uncommon',  zones: [1, 2],    hours: [0, 1],    weight: [0.5, 2.4],   fight: 0.75, points: 110, body: '#7fb069', fin: '#4c7a3f', belly: '#f2d7c9', pattern: 'spots' },
  { id: 'bass',    name: 'Largemouth Bass',rarity: 'uncommon',  zones: [0, 1],    hours: [1, 2],    weight: [0.8, 3.6],   fight: 0.9,  points: 140, body: '#5a7d4f', fin: '#39512f', belly: '#e6e8c8', pattern: 'stripe' },
  { id: 'catfish', name: 'Whisker Catfish',rarity: 'uncommon',  zones: [1, 2],    hours: [2],       weight: [1.2, 5.5],   fight: 1.0,  points: 170, body: '#5b5f7a', fin: '#3a3e55', belly: '#c9cbd8', pattern: 'plain', whiskers: true },
  { id: 'koi',     name: 'Ember Koi',      rarity: 'rare',      zones: [0, 1],    hours: [0, 2],    weight: [0.6, 2.8],   fight: 0.85, points: 260, body: '#f4f1e6', fin: '#e4572e', belly: '#ffffff', pattern: 'patches' },
  { id: 'pike',    name: 'Northern Pike',  rarity: 'rare',      zones: [1, 2],    hours: [0, 1],    weight: [1.5, 6.5],   fight: 1.25, points: 320, body: '#6b8f5a', fin: '#47663a', belly: '#dfe6c4', pattern: 'spots', long: true },
  { id: 'eel',     name: 'Crystal Eel',    rarity: 'rare',      zones: [2],       hours: [2],       weight: [0.8, 3.2],   fight: 1.15, points: 380, body: '#9fd8e8', fin: '#5aa7c4', belly: '#eaf9fd', pattern: 'glow', long: true },
  { id: 'sturgeon',name: 'Old Sturgeon',   rarity: 'epic',      zones: [2],       hours: [1, 2],    weight: [4, 14],      fight: 1.6,  points: 560, body: '#7a7f8c', fin: '#4d515e', belly: '#d8dae0', pattern: 'plates', long: true },
  { id: 'moonkoi', name: 'Moon Koi',       rarity: 'legendary', zones: [2],       hours: [2],       weight: [1.5, 4.5],   fight: 1.45, points: 1000,body: '#eef2ff', fin: '#8fa8e8', belly: '#ffffff', pattern: 'moon' },
  { id: 'boot',    name: 'Old Boot',       rarity: 'junk',      zones: [0, 1, 2], hours: [0, 1, 2], weight: [0.4, 0.9],   fight: 0.15, points: 5,   body: '#6e5136', fin: '#4c3722', belly: '#8a6a48', pattern: 'boot' },
  { id: 'chest',   name: 'Sunken Chest',   rarity: 'epic',      zones: [2],       hours: [0, 1, 2], weight: [3, 6],       fight: 1.3,  points: 450, body: '#8a5a2b', fin: '#5e3c1a', belly: '#c98f3d', pattern: 'chest' },
];

export const RARITY = {
  junk:      { label: 'Junk',      color: '#9aa3ad', weight: 6 },
  common:    { label: 'Common',    color: '#b8c4ce', weight: 100 },
  uncommon:  { label: 'Uncommon',  color: '#7fd08a', weight: 52 },
  rare:      { label: 'Rare',      color: '#5ab0f0', weight: 20 },
  epic:      { label: 'Epic',      color: '#c07ff0', weight: 7 },
  legendary: { label: 'Legendary', color: '#ffd94d', weight: 2.2 },
};

/** Pick a species for a cast landing in `zone` at day-phase `hour` (0 dawn, 1 midday, 2 dusk).
 *  `luck` (sweet-spot casts, glow lure) multiplies rare-and-better weights. */
export function pickSpecies(rand, zone, hour, luck = 1) {
  let total = 0;
  const pool = [];
  for (const sp of SPECIES) {
    if (!sp.zones.includes(zone)) continue;
    let w = RARITY[sp.rarity].weight;
    if (!sp.hours.includes(hour)) w *= 0.12;
    if (sp.rarity === 'rare' || sp.rarity === 'epic' || sp.rarity === 'legendary') w *= luck;
    if (sp.rarity === 'junk') w /= luck;
    pool.push([sp, w]);
    total += w;
  }
  let roll = rand() * total;
  for (const [sp, w] of pool) {
    roll -= w;
    if (roll <= 0) return sp;
  }
  return pool[pool.length - 1][0];
}
