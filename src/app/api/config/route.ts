import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";

// Shared configs for the VIOLET game client.
//
//   POST /api/config   body {"config": {...}}    reply {"code": "ab12cd34"} (201)
//   GET  /api/config?code=ab12cd34               reply {"config": {...}}   (200)
//
// Rows live in the `shared_configs` table (see supabase/schema.sql). Codes are
// 6-16 lowercase letters or digits, so they are easy to read out loud. Every
// row expires after 30 days. `proxy.ts` skips this path on purpose: the game
// sender is not a signed-in browser.

export const dynamic = "force-dynamic";

const CODE_RE = /^[a-z0-9]{6,16}$/;
const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const CODE_LENGTH = 8;
const MAX_CONFIG_CHARS = 64_000;
const MAX_ATTEMPTS = 5;

function supabase(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  // A server key is optional. The anon key works too because the table allows
  // insert and read through row-level security (see supabase/schema.sql).
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

function makeCode(): string {
  const bytes = randomBytes(CODE_LENGTH);
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i += 1) {
    code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return code;
}

function authHeaders(key: string): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const config = (body as { config?: unknown } | null)?.config;
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  let size = 0;
  try {
    size = JSON.stringify(config).length;
  } catch {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }
  if (size === 0 || size > MAX_CONFIG_CHARS) {
    return NextResponse.json({ error: "config_too_large" }, { status: 413 });
  }

  const db = supabase();
  if (!db) {
    return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  }

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const code = makeCode();
    let upstream: Response;
    try {
      upstream = await fetch(`${db.url}/rest/v1/shared_configs`, {
        method: "POST",
        headers: { ...authHeaders(db.key), Prefer: "return=minimal" },
        body: JSON.stringify({ code, data: config }),
        cache: "no-store",
      });
    } catch {
      return NextResponse.json({ error: "storage_unreachable" }, { status: 502 });
    }

    if (upstream.ok) {
      return NextResponse.json({ code }, { status: 201 });
    }
    // 409 means the random code is already taken; try another one.
    if (upstream.status !== 409) {
      return NextResponse.json({ error: "storage_rejected", status: upstream.status }, { status: 502 });
    }
  }

  return NextResponse.json({ error: "code_generation_failed" }, { status: 500 });
}

export async function GET(request: Request) {
  const code = (new URL(request.url).searchParams.get("code") ?? "").trim().toLowerCase();
  if (!CODE_RE.test(code)) {
    return NextResponse.json({ error: "invalid_code" }, { status: 400 });
  }

  const db = supabase();
  if (!db) {
    return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  }

  const query = new URLSearchParams({
    code: `eq.${code}`,
    expires_at: `gt.${new Date().toISOString()}`,
    select: "data",
    limit: "1",
  });

  let upstream: Response;
  try {
    upstream = await fetch(`${db.url}/rest/v1/shared_configs?${query.toString()}`, {
      headers: authHeaders(db.key),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "storage_unreachable" }, { status: 502 });
  }

  if (!upstream.ok) {
    return NextResponse.json({ error: "storage_rejected", status: upstream.status }, { status: 502 });
  }

  let rows: unknown;
  try {
    rows = await upstream.json();
  } catch {
    return NextResponse.json({ error: "storage_bad_reply" }, { status: 502 });
  }

  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const config = (rows[0] as { data?: unknown } | null)?.data;
  if (!config || typeof config !== "object") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  return NextResponse.json({ config });
}
