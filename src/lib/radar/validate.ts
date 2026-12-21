// Shared radar shapes and validation. Used by the push route (untrusted input
// from the game sender), and by the browser page (untrusted broadcast data).
// Keep this file free of server-only imports so both sides can use it.

export const RADAR_EVENT = "state";
export const RADAR_ROOM_RE = /^[a-z0-9]{6,16}$/;
const MAP_RE = /^[a-z0-9_]{1,48}$/;
const MAX_PLAYERS = 32;
const MAX_COORD = 200_000;

export type RadarTeam = 2 | 3;

export type RadarVec = { x: number; y: number };
export type RadarLocal = RadarVec & { yaw: number; hp: number; team: RadarTeam; name?: string };
export type RadarPlayer = RadarVec & { hp: number; team: RadarTeam; name?: string };

export type RadarState = {
  map: string;
  me: RadarLocal;
  players: RadarPlayer[];
  bomb: RadarVec | null;
  /** Set by the push route. Milliseconds since the Unix epoch. */
  ts?: number;
};

export type RadarPush = { room: string; state: RadarState };

export function radarTopic(room: string) {
  return `radar:${room}`;
}

export function normalizeRoom(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const room = value.trim().toLowerCase();
  return RADAR_ROOM_RE.test(room) ? room : null;
}

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function coord(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (value < -MAX_COORD || value > MAX_COORD) return null;
  return round2(value);
}

function health(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const hp = Math.trunc(value);
  return hp >= 0 && hp <= 100 ? hp : null;
}

function team(value: unknown): RadarTeam | null {
  return value === 2 || value === 3 ? value : null;
}

// Player names are optional and untrusted. Keep one clean line, max 24 code points.
function playerName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return undefined;
  const chars = Array.from(clean);
  return (chars.length > 24 ? chars.slice(0, 24).join("") : chars.join("")).trim() || undefined;
}

function vec(value: unknown): RadarVec | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const x = coord(raw.x);
  const y = coord(raw.y);
  return x === null || y === null ? null : { x, y };
}

export function normalizeRadarState(input: unknown): RadarState | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;

  if (typeof raw.map !== "string" || !MAP_RE.test(raw.map)) return null;

  if (!raw.me || typeof raw.me !== "object") return null;
  const rawMe = raw.me as Record<string, unknown>;
  const meVec = vec(rawMe);
  const meHp = health(rawMe.hp);
  const meTeam = team(rawMe.team);
  const meYaw = coord(rawMe.yaw);
  if (!meVec || meHp === null || meTeam === null || meYaw === null) return null;

  const players: RadarPlayer[] = [];
  if (Array.isArray(raw.players)) {
    for (const item of raw.players.slice(0, MAX_PLAYERS)) {
      if (!item || typeof item !== "object") continue;
      const rawPlayer = item as Record<string, unknown>;
      const pVec = vec(rawPlayer);
      const pHp = health(rawPlayer.hp);
      const pTeam = team(rawPlayer.team);
      if (!pVec || pHp === null || pTeam === null) continue;
      const pName = playerName(rawPlayer.name);
      players.push(pName ? { x: pVec.x, y: pVec.y, hp: pHp, team: pTeam, name: pName } : { x: pVec.x, y: pVec.y, hp: pHp, team: pTeam });
    }
  }

  const meName = playerName(rawMe.name);
  const state: RadarState = {
    map: raw.map,
    me: meName
      ? { x: meVec.x, y: meVec.y, yaw: meYaw, hp: meHp, team: meTeam, name: meName }
      : { x: meVec.x, y: meVec.y, yaw: meYaw, hp: meHp, team: meTeam },
    players,
    bomb: vec(raw.bomb),
  };

  if (typeof raw.ts === "number" && Number.isFinite(raw.ts)) state.ts = raw.ts;
  return state;
}

export function normalizeRadarPush(input: unknown): RadarPush | null {
  if (!input || typeof input !== "object") return null;
  const body = input as Record<string, unknown>;
  const room = normalizeRoom(body.room);
  if (!room) return null;
  const state = normalizeRadarState(body.state);
  if (!state) return null;
  return { room, state };
}
