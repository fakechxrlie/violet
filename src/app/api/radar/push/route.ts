import { NextResponse } from "next/server";
import { normalizeRadarPush, radarTopic, RADAR_EVENT } from "@/lib/radar/validate";

// The VIOLET game sender POSTs its latest radar snapshot here. The route
// checks the shape, stamps the server time, and forwards the snapshot to
// Supabase Realtime (broadcast). Viewer browsers subscribe to the channel
// directly with the public anon key; they never call this route.
//
// `proxy.ts` skips this path on purpose: the sender is not a signed-in
// browser and pushes several times a second.

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const push = normalizeRadarPush(body);
  if (!push) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // A server key is optional. The anon key can also publish to a public
  // Realtime broadcast channel, so the route works with the keys the site
  // already has.
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: "realtime_not_configured" }, { status: 503 });
  }

  const payload = { ...push.state, ts: Date.now() };

  let upstream: Response;
  try {
    upstream = await fetch(`${url.replace(/\/+$/, "")}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        messages: [
          {
            topic: radarTopic(push.room),
            event: RADAR_EVENT,
            payload,
            private: false,
          },
        ],
      }),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "realtime_unreachable" }, { status: 502 });
  }

  if (!upstream.ok) {
    return NextResponse.json({ error: "realtime_rejected", status: upstream.status }, { status: 502 });
  }

  return NextResponse.json({ ok: true }, { status: 202 });
}
