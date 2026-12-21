"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChromePinwheel } from "@/components/brand";
import { supabaseBrowser } from "@/lib/supabase/client";
import { radarMap, RADAR_SIZE, worldToRadar, type RadarMap } from "@/lib/radar/maps";
import {
  normalizeRadarState,
  normalizeRoom,
  RADAR_EVENT,
  radarTopic,
  type RadarState,
  type RadarTeam,
} from "@/lib/radar/validate";

// A snapshot older than this means the game stopped sending (or never sent).
const STALE_MS = 6000;

// Public Supabase keys are baked into the browser bundle at build time.
const SUPABASE_READY = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
);

const TEAM_COLOR: Record<RadarTeam, string> = {
  2: "#f2a65a",
  3: "#ba97ff",
};

type RadarOptions = { icons: boolean; names: boolean; health: boolean };

const DEFAULT_OPTIONS: RadarOptions = { icons: true, names: true, health: true };
const OPTIONS_KEY = "violet-radar-options";

type Connection = "connecting" | "ready" | "error";

type Tone = "live" | "waiting" | "error";

function clampHealth(hp: number) {
  return Math.max(0, Math.min(100, hp));
}

function formatAge(ms: number) {
  if (ms < 1000) return `${(ms / 1000).toFixed(1)}s ago`;
  if (ms < 60_000) return `${Math.round(ms / 1000)}s ago`;
  return `${Math.floor(ms / 60_000)}m ago`;
}

function drawRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  hp: number,
) {
  // Health ring around the dot. Dark track first, then a coloured arc.
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(8, 8, 10, .72)";
  ctx.lineWidth = 5;
  ctx.stroke();

  const sweep = (Math.PI * 2 * clampHealth(hp)) / 100;
  if (sweep > 0.02) {
    ctx.beginPath();
    ctx.arc(x, y, radius, -Math.PI / 2, -Math.PI / 2 + sweep);
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.stroke();
  }
}

function drawDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  hp: number,
  isLocal: boolean,
  showHealth: boolean,
) {
  if (showHealth) drawRing(ctx, x, y, radius + 5, color, hp);

  ctx.beginPath();
  ctx.arc(x, y, radius + 2, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(8, 8, 10, .94)";
  ctx.fill();

  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();

  if (isLocal) {
    ctx.beginPath();
    ctx.arc(x, y, radius - 2.4, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }
}

function drawName(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  name: string,
) {
  const chars = Array.from(name);
  const label = chars.length > 16 ? `${chars.slice(0, 15).join("")}…` : name;
  ctx.save();
  ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  const half = ctx.measureText(label).width / 2 + 8;
  const lx = Math.max(half, Math.min(RADAR_SIZE - half, x));
  const ly = Math.max(32, y - radius - 14);
  ctx.lineJoin = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "rgba(8, 8, 10, .92)";
  ctx.strokeText(label, lx, ly);
  ctx.fillStyle = "#f2ecff";
  ctx.fillText(label, lx, ly);
  ctx.restore();
}

function drawRadar(
  canvas: HTMLCanvasElement,
  pixels: number,
  map: RadarMap | null,
  image: HTMLImageElement | null,
  state: RadarState | null,
  options: RadarOptions,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const target = Math.max(1, Math.round(pixels * dpr));
  if (canvas.width !== target || canvas.height !== target) {
    canvas.width = target;
    canvas.height = target;
  }

  const ratio = target / RADAR_SIZE;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, RADAR_SIZE, RADAR_SIZE);

  // Faint grid behind the map so empty gaps still show the frame.
  ctx.save();
  ctx.strokeStyle = "rgba(186, 151, 255, .07)";
  ctx.lineWidth = 1.5;
  for (let i = 64; i < RADAR_SIZE; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, RADAR_SIZE);
    ctx.moveTo(0, i);
    ctx.lineTo(RADAR_SIZE, i);
    ctx.stroke();
  }
  ctx.restore();

  if (map && image) {
    ctx.save();
    ctx.globalAlpha = 0.9;
    ctx.drawImage(image, 0, 0, RADAR_SIZE, RADAR_SIZE);
    ctx.restore();
  }

  if (!map || !state) return;

  // Planted bomb.
  if (state.bomb) {
    const bomb = worldToRadar(map, state.bomb.x, state.bomb.y);
    if (bomb.x > -40 && bomb.x < RADAR_SIZE + 40 && bomb.y > -40 && bomb.y < RADAR_SIZE + 40) {
      ctx.save();
      ctx.translate(bomb.x, bomb.y);
      ctx.beginPath();
      ctx.arc(0, 0, 27, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255, 92, 110, .16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 92, 110, .55)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, -11);
      ctx.lineTo(11, 0);
      ctx.lineTo(0, 11);
      ctx.lineTo(-11, 0);
      ctx.closePath();
      ctx.fillStyle = "#ff5c6e";
      ctx.strokeStyle = "rgba(8, 8, 10, .94)";
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
  }

  // Other players: alive players from the entity list, both teams.
  const labels: { x: number; y: number; radius: number; name: string }[] = [];
  for (const player of state.players) {
    const p = worldToRadar(map, player.x, player.y);
    if (p.x < -40 || p.x > RADAR_SIZE + 40 || p.y < -40 || p.y > RADAR_SIZE + 40) continue;
    if (options.icons) {
      drawDot(ctx, p.x, p.y, 7.5, TEAM_COLOR[player.team], player.hp, false, options.health);
    }
    if (options.names && player.name) {
      labels.push({ x: p.x, y: p.y, radius: 7.5, name: player.name });
    }
  }

  // Local player: view cone first, then the dot on top.
  const me = worldToRadar(map, state.me.x, state.me.y);
  if (me.x > -200 && me.x < RADAR_SIZE + 200 && me.y > -200 && me.y < RADAR_SIZE + 200) {
    // World yaw: 0 = +x, counter-clockwise. Radar y points down, so yaw is negated.
    const angle = (-state.me.yaw * Math.PI) / 180;
    const half = 0.48;
    const reach = 150;

    const cone = ctx.createRadialGradient(me.x, me.y, 8, me.x, me.y, reach);
    cone.addColorStop(0, "rgba(204, 174, 255, .44)");
    cone.addColorStop(1, "rgba(160, 120, 255, 0)");
    ctx.beginPath();
    ctx.moveTo(me.x, me.y);
    ctx.arc(me.x, me.y, reach, angle - half, angle + half);
    ctx.closePath();
    ctx.fillStyle = cone;
    ctx.fill();

    ctx.save();
    ctx.strokeStyle = "rgba(204, 174, 255, .3)";
    ctx.lineWidth = 2;
    for (const edge of [angle - half, angle + half]) {
      ctx.beginPath();
      ctx.moveTo(me.x, me.y);
      ctx.lineTo(me.x + Math.cos(edge) * reach, me.y + Math.sin(edge) * reach);
      ctx.stroke();
    }
    ctx.restore();

    drawDot(ctx, me.x, me.y, 9.5, TEAM_COLOR[state.me.team], state.me.hp, true, options.health);
    if (options.names) {
      labels.push({ x: me.x, y: me.y, radius: 9.5, name: state.me.name || "You" });
    }
  }

  // Names go last so dots and the view cone never cover them.
  for (const label of labels) {
    drawName(ctx, label.x, label.y, label.radius, label.name);
  }
}

export function RadarCanvas({
  map,
  state,
  label,
  options,
}: {
  map: RadarMap | null;
  state: RadarState | null;
  label: string;
  options: RadarOptions;
}) {
  const [wrap, setWrap] = useState<HTMLDivElement | null>(null);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  const [size, setSize] = useState(0);
  const [loaded, setLoaded] = useState<{ id: string; image: HTMLImageElement } | null>(null);

  // Load the map image whenever the map changes. The id keeps an old image
  // from showing for a new map while the new one is still loading.
  useEffect(() => {
    if (!map) return;

    let cancelled = false;
    const img = new window.Image();
    img.decoding = "async";
    img.onload = () => {
      if (!cancelled) setLoaded({ id: map.id, image: img });
    };
    img.src = map.image;
    return () => {
      cancelled = true;
    };
  }, [map]);

  const image = loaded && map && loaded.id === map.id ? loaded.image : null;

  // Keep the canvas square and crisp on any screen.
  useEffect(() => {
    if (!wrap) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      setSize(Math.floor(width));
    });
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [wrap]);

  useEffect(() => {
    if (!canvas || size <= 0) return;
    drawRadar(canvas, size, map, image, state, options);
  }, [canvas, size, map, image, state, options]);

  return (
    <div className="radar-canvas-wrap" ref={setWrap}>
      <canvas ref={setCanvas} role="img" aria-label={label} />
    </div>
  );
}

function TeamRoster({
  team,
  players,
  deadlock,
}: {
  team: RadarTeam;
  players: RadarState["players"];
  deadlock: boolean;
}) {
  const members = players.filter((player) => player.team === team);
  const label = deadlock
    ? team === 2
      ? "Amber"
      : "Sapphire"
    : team === 2
      ? "Terrorists"
      : "Counter-Terrorists";
  return (
    <div className="radar-team" data-team={team === 2 ? "T" : "CT"}>
      <span className="radar-team-head">
        {label}
        <em>{members.length}</em>
      </span>
      {members.length === 0 ? (
        <ul>
          <li className="radar-empty">No players</li>
        </ul>
      ) : (
        <ul>
          {members.map((player, index) => (
            <li key={`${team}-${index}`}>
              <span className="radar-hp-track" aria-hidden="true">
                <span className="radar-hp-fill" style={{ width: `${clampHealth(player.hp)}%` }} />
              </span>
              <span className="radar-hp-num">{player.hp}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function RadarRoom({ code }: { code: string }) {
  const room = useMemo(() => normalizeRoom(code), [code]);
  const [feed, setFeed] = useState<{ room: string; state: RadarState; at: number } | null>(null);
  const [connection, setConnection] = useState<{ room: string; status: Connection } | null>(null);
  const [now, setNow] = useState<number>(() => Date.now());
  const [copied, setCopied] = useState(false);
  const [options, setOptions] = useState<RadarOptions>(DEFAULT_OPTIONS);

  const radar = room && feed?.room === room ? feed.state : null;
  const receivedAt = room && feed?.room === room ? feed.at : null;
  const connStatus: Connection = !room || !SUPABASE_READY
    ? "error"
    : connection?.room === room
      ? connection.status
      : "connecting";

  // Subscribe to the room's Realtime broadcast channel.
  useEffect(() => {
    if (!room || !SUPABASE_READY) return;

    let cancelled = false;
    let client: ReturnType<typeof supabaseBrowser>;
    try {
      client = supabaseBrowser();
    } catch {
      const timer = window.setTimeout(() => {
        if (!cancelled) setConnection({ room, status: "error" });
      }, 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }

    const channel = client
      .channel(radarTopic(room), { config: { broadcast: { self: false } } })
      .on("broadcast", { event: RADAR_EVENT }, (message) => {
        if (cancelled) return;
        const next = normalizeRadarState(message.payload);
        if (!next) return;
        setFeed({ room, state: next, at: Date.now() });
      })
      .subscribe((status) => {
        if (cancelled) return;
        if (status === "SUBSCRIBED") setConnection({ room, status: "ready" });
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection({ room, status: "error" });
        }
      });

    return () => {
      cancelled = true;
      void client.removeChannel(channel);
    };
  }, [room]);

  // One shared clock for the signal-age readout.
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, []);

  // Restore the map overlay switches saved in this browser.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(OPTIONS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<RadarOptions>;
      const timer = window.setTimeout(() => {
        setOptions({
          icons: typeof saved.icons === "boolean" ? saved.icons : DEFAULT_OPTIONS.icons,
          names: typeof saved.names === "boolean" ? saved.names : DEFAULT_OPTIONS.names,
          health: typeof saved.health === "boolean" ? saved.health : DEFAULT_OPTIONS.health,
        });
      }, 0);
      return () => window.clearTimeout(timer);
    } catch {
      // Ignore bad or blocked local storage.
    }
  }, []);

  function toggleOption(key: keyof RadarOptions) {
    setOptions((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        window.localStorage.setItem(OPTIONS_KEY, JSON.stringify(next));
      } catch {
        // Ignore blocked local storage.
      }
      return next;
    });
  }

  const map = useMemo(() => radarMap(radar?.map), [radar?.map]);
  const deadlock = map?.game === "deadlock";
  const ageMs = receivedAt === null ? null : Math.max(0, now - receivedAt);
  const fresh = ageMs !== null && ageMs < STALE_MS;

  let tone: Tone;
  let statusLabel: string;
  let tag: string;
  let overlay: { title: string; text: string } | null = null;

  if (!room) {
    tone = "error";
    statusLabel = "INVALID LINK";
    tag = "BAD ROOM";
    overlay = {
      title: "Invalid radar link",
      text: "This link is missing a valid room code. Open the link that VIOLET copied for you.",
    };
  } else if (connStatus === "error") {
    tone = "error";
    statusLabel = "CONNECTION LOST";
    tag = "OFFLINE";
    overlay = {
      title: "Connection lost",
      text: "The live feed service cannot be reached right now. This page reconnects by itself.",
    };
  } else if (fresh && radar) {
    tone = "live";
    statusLabel = "LIVE";
    tag = "LIVE";
  } else {
    tone = "waiting";
    const stale = radar !== null;
    statusLabel = stale ? "NO SIGNAL" : "WAITING FOR SIGNAL";
    tag = stale ? "STALE" : connStatus === "ready" ? "READY" : "SYNC";
    overlay = stale
      ? {
          title: "Signal lost",
          text: "The game session stopped sending. It comes back as soon as VIOLET sends again.",
        }
      : {
          title: "Waiting for signal",
          text: "Open VIOLET in CS2 or Deadlock and turn on Web radar in the Radar tab. This page updates by itself.",
        };
  }

  const players = fresh && radar ? radar.players : [];
  const tCount = players.filter((player) => player.team === 2).length;
  const ctCount = players.filter((player) => player.team === 3).length;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  const canvasLabel = map && fresh && radar
    ? `Live radar on ${map.name}: ${players.length} other players visible.`
    : "Radar map. Waiting for live data.";

  return (
    <div className="radar-shell">
      <a className="skip-link" href="#radar-main">Skip to content</a>

      <header className="masthead">
        <div className="masthead-inner frame">
          <Link className="brand-lockup" href="/" aria-label="VIOLET home">
            <ChromePinwheel className="brand-icon" />
            <span>VIOLET</span>
          </Link>
          <span className="masthead-edition">LIVE RADAR</span>
          <div className="masthead-account">
            <span className="masthead-status radar-status" data-state={tone}>
              <span className="status-light" aria-hidden="true" /> {statusLabel}
            </span>
          </div>
        </div>
      </header>

      <main className="radar-main frame" id="radar-main">
        <section className="radar-intro">
          <div className="radar-intro-copy">
            <div className="section-label">
              <span className="section-index" aria-hidden="true">01</span>
              <span className="section-rule" aria-hidden="true" />
              <span>LIVE MATCH FEED</span>
            </div>
            <h1>Live <span>Radar</span></h1>
            <p>
              Player positions from a VIOLET session, drawn as they move. Anyone with this link can watch.
              The feed stops when the session ends.
            </p>
          </div>

          <div className="radar-share">
            <span className="radar-share-label">Room</span>
            <code className="radar-room-code">{room ?? code.toLowerCase()}</code>
            <button className="radar-copy" type="button" onClick={copyLink} disabled={!room}>
              {copied ? "Copied" : "Copy link"}
            </button>
          </div>
        </section>

        <div className="radar-layout">
          <section className="radar-board" aria-label="Radar map">
            <div className="panel-bar">
              <span>{map ? map.name : fresh ? (radar?.map ?? "Unknown map") : "No map yet"}</span>
              <span>
                {deadlock
                  ? fresh
                    ? "LIVE FEED"
                    : "AWAITING FEED"
                  : fresh && radar
                    ? radar.bomb
                      ? "C4 PLANTED"
                      : "NO BOMB"
                    : "AWAITING FEED"}
              </span>
            </div>

            <div className="radar-stage">
              <RadarCanvas map={map} state={fresh ? radar : null} label={canvasLabel} options={options} />
              {overlay && (
                <div className="radar-overlay" role="status">
                  <strong>{overlay.title}</strong>
                  <span>{overlay.text}</span>
                </div>
              )}
            </div>

            <div className="radar-legend">
              <span><i className="radar-key is-me" aria-hidden="true" /> You</span>
              {deadlock ? (
                <>
                  <span><i className="radar-key" aria-hidden="true" /> Sapphire</span>
                  <span><i className="radar-key is-t" aria-hidden="true" /> Amber</span>
                </>
              ) : (
                <>
                  <span><i className="radar-key" aria-hidden="true" /> Counter-Terrorist</span>
                  <span><i className="radar-key is-t" aria-hidden="true" /> Terrorist</span>
                  <span><i className="radar-key is-bomb" aria-hidden="true" /> Bomb</span>
                </>
              )}
            </div>
          </section>

          <aside className="radar-side" aria-label="Match telemetry">
            <section className="radar-options" aria-label="Radar display">
              <div className="panel-bar">
                <span>Display</span>
                <span>Map</span>
              </div>
              <div className="radar-options-list">
                {(
                  [
                    ["icons", "Player icons"],
                    ["names", "Player names"],
                    ["health", "Health"],
                  ] as const
                ).map(([key, label]) => (
                  <label className="radar-toggle" key={key}>
                    <input
                      type="checkbox"
                      checked={options[key]}
                      onChange={() => toggleOption(key)}
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            <div className="panel-bar">
              <span>Telemetry</span>
              <span>{tag}</span>
            </div>

            <dl className="radar-facts">
              <div>
                <dt>Map</dt>
                <dd>{map?.name ?? (fresh && radar ? radar.map : "—")}</dd>
              </div>
              <div>
                <dt>Signal</dt>
                <dd>{ageMs === null ? "—" : fresh ? formatAge(ageMs) : `lost ${formatAge(ageMs)}`}</dd>
              </div>
              <div>
                <dt>Your health</dt>
                <dd>
                  {fresh && radar
                    ? `${clampHealth(radar.me.hp)}${deadlock ? "%" : " HP"}`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Players</dt>
                <dd>
                  {fresh && radar
                    ? deadlock
                      ? `${tCount} Amber · ${ctCount} Sapphire`
                      : `${tCount} T · ${ctCount} CT`
                    : "—"}
                </dd>
              </div>
              {!deadlock && (
                <div>
                  <dt>Bomb</dt>
                  <dd>{fresh && radar ? (radar.bomb ? "Planted" : "Not planted") : "—"}</dd>
                </div>
              )}
            </dl>

            {fresh && radar ? (
              <div className="radar-teams">
                <TeamRoster team={2} players={radar.players} deadlock={deadlock} />
                <TeamRoster team={3} players={radar.players} deadlock={deadlock} />
              </div>
            ) : (
              <p className="radar-empty">Rosters appear when live data arrives.</p>
            )}

            {map?.twoLevel && fresh && (
              <p className="radar-note">This map has two floors. Both are drawn on the main floor layout.</p>
            )}
            <p className="radar-note">
              This page only shows data sent by the VIOLET session. It does not control the game.
            </p>
          </aside>
        </div>
      </main>

      <footer className="radar-foot">
        <div className="frame radar-foot-inner">
          <span>VIOLET / LIVE RADAR</span>
          <span>INDEPENDENT SOFTWARE</span>
        </div>
      </footer>
    </div>
  );
}
