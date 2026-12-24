import { NextResponse } from "next/server";
import { BUILD_PRODUCTS, type BuildProductId } from "@/lib/builds";

// The VIOLET loader calls this route after the Twinkeys license check passes.
//
//   POST /api/builds/download
//   { "license_key": "VLT-...", "device_id": "...", "product": "cs2" | "deadlock" }
//
// The route checks the key with Twinkeys on the server, checks that the key's
// plan includes the requested game, then returns a short-lived signed link for
// the latest build of that game in the private `builds` bucket.
//
// Needs SUPABASE_SERVICE_ROLE_KEY (server only). The anon key cannot read the
// private bucket or the owner-only builds table. `proxy.ts` skips this path
// because the loader has no browser session.

export const dynamic = "force-dynamic";

const TWINKEYS_URL = (process.env.TWINKEYS_URL || "https://twinkeys.vercel.app").replace(/\/+$/, "");
const VIOLET_PRODUCT_SLUG = "violet-cs2";
const SIGN_EXPIRES_IN = 300;

// Plan IDs from Twinkeys. They are stable, unlike the editable plan names.
const PLAN_BOTH = "pln_lVuhLn2DQSAalsEi";
const PLAN_CS2 = "pln_s3o5eA_MJkP9JV9_";
const PLAN_DEADLOCK = "pln_fMvAQPqZTqCQqtLp";

function serverDb(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

function authHeaders(key: string): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
  };
}

function reply(payload: unknown, status: number) {
  return NextResponse.json(payload, { status, headers: { "cache-control": "no-store" } });
}

function fail(code: string, message: string, status: number) {
  return reply({ ok: false, code, message }, status);
}

// True when the Twinkeys plan unlocks the requested game. "Both" unlocks both.
function planAllows(plan: string, planId: string, product: BuildProductId): boolean {
  const id = planId.trim();
  if (id === PLAN_BOTH) return true;
  if (id === PLAN_CS2) return product === "cs2";
  if (id === PLAN_DEADLOCK) return product === "deadlock";

  const name = plan.trim().toLowerCase();
  if (name === "both") return true;
  if (name === "cs2") return product === "cs2";
  if (name === "deadlock") return product === "deadlock";
  return false;
}

type TwinkeysValidate = {
  valid?: boolean;
  code?: string;
  message?: string;
  license?: {
    plan?: string;
    plan_id?: string | null;
    product?: { slug?: string };
  };
};

type BuildRecord = {
  file_name: string;
  storage_path: string;
  version: string;
  size_bytes: number;
  sha256: string;
};

type PackRecord = {
  file_name: string;
  storage_path: string;
  sha256: string;
  part_index: number;
};

// Short-lived signed link for a file in the private `builds` bucket, or null.
async function signStorageObject(db: { url: string; key: string }, storagePath: string): Promise<string | null> {
  const encodedPath = storagePath
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");

  let signReply: Response;
  try {
    signReply = await fetch(`${db.url}/storage/v1/object/sign/builds/${encodedPath}`, {
      method: "POST",
      headers: authHeaders(db.key),
      body: JSON.stringify({ expiresIn: SIGN_EXPIRES_IN }),
      cache: "no-store",
    });
  } catch {
    return null;
  }

  let signed: { signedURL?: string } | null = null;
  try {
    signed = (await signReply.json()) as { signedURL?: string };
  } catch {
    signed = null;
  }

  if (!signReply.ok || !signed?.signedURL) return null;
  return signed.signedURL.startsWith("http") ? signed.signedURL : `${db.url}/storage/v1${signed.signedURL}`;
}

// Newest add-on pack for this game: its version and one signed link per .zip
// part, in part order. No pack (or an older database without the packs table)
// gives an empty list, so the DLL download still works.
async function signNewestPack(
  db: { url: string; key: string },
  product: string,
): Promise<{ version: string; parts: { file_name: string; sha256: string; url: string }[] }> {
  const latestQuery = new URLSearchParams({
    product: `eq.${product}`,
    select: "version",
    order: "created_at.desc",
    limit: "1",
  });
  const latestReply = await fetch(`${db.url}/rest/v1/packs?${latestQuery.toString()}`, {
    headers: authHeaders(db.key),
    cache: "no-store",
  });
  if (!latestReply.ok) return { version: "", parts: [] };
  const latestRows = (await latestReply.json()) as { version?: string }[];
  const version = Array.isArray(latestRows) && latestRows[0]?.version ? String(latestRows[0].version) : "";
  if (!version) return { version: "", parts: [] };

  const partsQuery = new URLSearchParams({
    product: `eq.${product}`,
    version: `eq.${version}`,
    select: "file_name,storage_path,sha256,part_index",
    order: "part_index.asc",
  });
  const partsReply = await fetch(`${db.url}/rest/v1/packs?${partsQuery.toString()}`, {
    headers: authHeaders(db.key),
    cache: "no-store",
  });
  if (!partsReply.ok) return { version: "", parts: [] };
  const rows = (await partsReply.json()) as PackRecord[];
  if (!Array.isArray(rows)) return { version: "", parts: [] };

  const parts: { file_name: string; sha256: string; url: string }[] = [];
  for (const row of rows) {
    if (!row?.storage_path) return { version: "", parts: [] };
    const url = await signStorageObject(db, row.storage_path);
    if (!url) return { version: "", parts: [] };
    parts.push({ file_name: row.file_name, sha256: row.sha256, url });
  }
  return { version, parts };
}

export async function POST(request: Request) {
  let body: { license_key?: unknown; device_id?: unknown; product?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return fail("invalid_json", "The request body is not valid JSON.", 400);
  }

  const licenseKey = typeof body?.license_key === "string" ? body.license_key.trim() : "";
  const deviceId = typeof body?.device_id === "string" ? body.device_id.trim() : "";
  const product = body?.product === "cs2" || body?.product === "deadlock" ? (body.product as BuildProductId) : null;

  if (!licenseKey) return fail("missing_key", "Enter a license key.", 400);
  if (!deviceId) return fail("missing_device", "The device ID is missing.", 400);
  if (!product) return fail("bad_product", "Unknown game.", 400);

  const game = BUILD_PRODUCTS.find((item) => item.id === product);
  if (!game) return fail("bad_product", "Unknown game.", 400);

  // Check the key with Twinkeys. The key itself is the credential, so no API
  // key header is needed here.
  let upstream: Response;
  try {
    upstream = await fetch(`${TWINKEYS_URL}/api/v1/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ license_key: licenseKey, device_id: deviceId }),
      cache: "no-store",
    });
  } catch {
    return fail("license_unreachable", "Could not reach the license server. Check your connection.", 502);
  }

  let checked: TwinkeysValidate;
  try {
    checked = (await upstream.json()) as TwinkeysValidate;
  } catch {
    return fail("license_bad_reply", "The license server sent an unexpected reply.", 502);
  }

  if (!checked?.valid || !checked.license) {
    const code = checked?.code || "invalid";
    const message = checked?.message || "This license key is not valid.";
    return fail(code, message, 403);
  }

  const slug = checked.license.product?.slug ?? "";
  if (slug !== VIOLET_PRODUCT_SLUG) {
    return fail("wrong_product", "This key is not for VIOLET.", 403);
  }

  if (!planAllows(checked.license.plan ?? "", checked.license.plan_id ?? "", product)) {
    return fail("plan_not_allowed", `Your plan does not include ${game.label}.`, 403);
  }

  const db = serverDb();
  if (!db) {
    return fail(
      "download_not_configured",
      "Build downloads are not set up yet. Add SUPABASE_SERVICE_ROLE_KEY to the site environment.",
      503,
    );
  }

  // Newest build for this game.
  const query = new URLSearchParams({
    product: `eq.${game.product}`,
    select: "file_name,storage_path,version,size_bytes,sha256",
    order: "created_at.desc",
    limit: "1",
  });

  let buildReply: Response;
  try {
    buildReply = await fetch(`${db.url}/rest/v1/builds?${query.toString()}`, {
      headers: authHeaders(db.key),
      cache: "no-store",
    });
  } catch {
    return fail("storage_unreachable", "Could not reach build storage.", 502);
  }

  if (!buildReply.ok) {
    return fail("storage_rejected", "Could not read the build list.", 502);
  }

  let rows: unknown;
  try {
    rows = await buildReply.json();
  } catch {
    return fail("storage_bad_reply", "Build storage sent an unexpected reply.", 502);
  }

  const build = Array.isArray(rows) && rows.length > 0 ? (rows[0] as BuildRecord) : null;
  if (!build || !build.storage_path) {
    return fail("no_build", `No ${game.label} build is available yet.`, 404);
  }

  // Short-lived signed link for the private bucket.
  const url = await signStorageObject(db, build.storage_path);
  if (!url) {
    return fail("sign_failed", "Could not create a download link.", 502);
  }

  // Add-on pack (optional): newest version for this game, one link per part.
  let pack: { version: string; parts: { file_name: string; sha256: string; url: string }[] } = { version: "", parts: [] };
  try {
    pack = await signNewestPack(db, game.product);
  } catch {
    pack = { version: "", parts: [] };
  }

  // Pack fields are flat strings: the loader reads them with a simple field scan.
  const packFields: Record<string, string> = {
    pack_version: pack.version,
    pack_parts: String(pack.parts.length),
  };
  pack.parts.forEach((part, index) => {
    packFields[`pack_name_${index}`] = part.file_name;
    packFields[`pack_sha_${index}`] = part.sha256;
    packFields[`pack_url_${index}`] = part.url;
  });

  return reply(
    {
      ok: true,
      product,
      game: game.label,
      version: build.version,
      file_name: build.file_name,
      size_bytes: build.size_bytes,
      sha256: build.sha256,
      url,
      expires_in: SIGN_EXPIRES_IN,
      ...packFields,
    },
    200,
  );
}
