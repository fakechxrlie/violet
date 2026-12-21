// Radar map data for CS2 and Deadlock. The images live in public/radar/<map>.png
// (1024 x 1024). CS2 numbers come from resource/overviews/<map>.txt
// (pos_x, pos_y, scale). Deadlock's dl_midtown uses the same fixed bounds as
// the game minimap: x/y in +/-10752, which gives posX=-10752, posY=10752,
// scale=(2 * 10752) / 1024 = 21.
//
// World to radar pixel (1024 x 1024 image):
//   px = (x - posX) / scale
//   py = (posY - y) / scale

export const RADAR_SIZE = 1024;

export type RadarMap = {
  id: string;
  name: string;
  image: string;
  posX: number;
  posY: number;
  scale: number;
  /** Game the map belongs to. Omitted means CS2. */
  game?: "cs2" | "deadlock";
  /** Some maps have a second floor. Positions on it use the same x/y math. */
  twoLevel?: boolean;
};

const maps: readonly RadarMap[] = [
  { id: "de_ancient", name: "Ancient", image: "/radar/de_ancient.png", posX: -2953, posY: 2164, scale: 5 },
  { id: "de_anubis", name: "Anubis", image: "/radar/de_anubis.png", posX: -2796, posY: 3328, scale: 5.22 },
  { id: "de_cache", name: "Cache", image: "/radar/de_cache.png", posX: -2000, posY: 3250, scale: 5.5 },
  { id: "de_cbble", name: "Cobblestone", image: "/radar/de_cbble.png", posX: -3615, posY: 2712, scale: 4.724792 },
  { id: "de_dust", name: "Dust", image: "/radar/de_dust.png", posX: -2850, posY: 4073, scale: 6 },
  { id: "de_dust2", name: "Dust II", image: "/radar/de_dust2.png", posX: -2476, posY: 3239, scale: 4.4 },
  { id: "de_inferno", name: "Inferno", image: "/radar/de_inferno.png", posX: -2087, posY: 3870, scale: 4.9 },
  { id: "de_mirage", name: "Mirage", image: "/radar/de_mirage.png", posX: -3230, posY: 1713, scale: 5 },
  { id: "de_nuke", name: "Nuke", image: "/radar/de_nuke.png", posX: -3453, posY: 2887, scale: 7, twoLevel: true },
  { id: "de_overpass", name: "Overpass", image: "/radar/de_overpass.png", posX: -4831, posY: 1781, scale: 5.2 },
  { id: "de_train", name: "Train", image: "/radar/de_train.png", posX: -2308, posY: 2078, scale: 4.082077, twoLevel: true },
  { id: "de_vertigo", name: "Vertigo", image: "/radar/de_vertigo.png", posX: -3168, posY: 1762, scale: 4, twoLevel: true },
  { id: "dl_midtown", name: "Midtown", image: "/radar/dl_midtown.png", posX: -10752, posY: 10752, scale: 21, game: "deadlock" },
];

const byId = new Map(maps.map((map) => [map.id, map]));

export function radarMap(id: string | null | undefined): RadarMap | null {
  if (!id) return null;
  return byId.get(id.toLowerCase()) ?? null;
}

export function worldToRadar(map: RadarMap, x: number, y: number): { x: number; y: number } {
  return {
    x: (x - map.posX) / map.scale,
    y: (map.posY - y) / map.scale,
  };
}
