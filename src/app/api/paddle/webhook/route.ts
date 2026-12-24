import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

// Paddle Billing webhook for VIOLET orders.
//
// Paddle sends transaction.paid after it captures the payment, then
// transaction.completed when the payment is fully processed and cleared.
// The transaction carries custom_data.order_reference from the checkout call
// in payment-dialog.tsx, so each event maps back to one order row.
//
// Setup: add PADDLE_WEBHOOK_SECRET (the notification destination secret key)
// and SUPABASE_SERVICE_ROLE_KEY to the environment. Point the Paddle webhook
// destination at https://www.getviolet.fun/api/paddle/webhook and subscribe it
// to transaction.paid and transaction.completed.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SIGNATURE_AGE_SECONDS = 300;
const TRANSACTION_PAID = "transaction.paid";
const TRANSACTION_COMPLETED = "transaction.completed";

type PaddleEvent = {
  event_id?: string;
  event_type?: string;
  data?: {
    id?: string;
    custom_data?: { order_reference?: unknown } | null;
  };
};

type OrderState = {
  reference: string;
  status: string;
  processing_at: string | null;
  paid_at: string | null;
};

function supabaseAdmin(): { url: string; key: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return { url: url.replace(/\/+$/, ""), key };
}

function headers(key: string, prefer?: string): Record<string, string> {
  return {
    apikey: key,
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

function verifySignature(rawBody: string, header: string | null, secret: string) {
  if (!header) return false;

  let timestamp = "";
  const signatures: string[] = [];
  for (const part of header.split(";")) {
    const [name, ...rest] = part.split("=");
    const value = rest.join("=");
    if (name === "ts") timestamp = value;
    if (name === "h1" && value) signatures.push(value);
  }

  if (!/^\d+$/.test(timestamp) || signatures.length === 0) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > MAX_SIGNATURE_AGE_SECONDS) {
    return false;
  }

  const expected = Buffer.from(
    createHmac("sha256", secret).update(`${timestamp}:${rawBody}`).digest("hex"),
    "utf8",
  );

  return signatures.some((signature) => {
    const given = Buffer.from(signature, "utf8");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}

export async function POST(request: Request) {
  const secret = process.env.PADDLE_WEBHOOK_SECRET || process.env.PADDLE_NOTIFICATION_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "webhook_not_configured" }, { status: 503 });
  }

  const db = supabaseAdmin();
  if (!db) {
    return NextResponse.json({ error: "storage_not_configured" }, { status: 503 });
  }

  const rawBody = await request.text();
  if (!verifySignature(rawBody, request.headers.get("paddle-signature"), secret)) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
  }

  let event: PaddleEvent;
  try {
    event = JSON.parse(rawBody) as PaddleEvent;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const eventType = event.event_type;
  if (eventType !== TRANSACTION_PAID && eventType !== TRANSACTION_COMPLETED) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const transactionId = typeof event.data?.id === "string" ? event.data.id : "";
  const reference =
    typeof event.data?.custom_data?.order_reference === "string"
      ? event.data.custom_data.order_reference
      : "";

  if (!/^txn_[a-z\d]{26}$/.test(transactionId) || !reference) {
    return NextResponse.json({ error: "invalid_payload" }, { status: 400 });
  }

  const query = new URLSearchParams({
    reference: `eq.${reference}`,
    select: "reference,status,processing_at,paid_at",
    limit: "1",
  });

  let orderResponse: Response;
  try {
    orderResponse = await fetch(`${db.url}/rest/v1/orders?${query.toString()}`, {
      headers: headers(db.key),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "storage_unreachable" }, { status: 502 });
  }

  if (!orderResponse.ok) {
    return NextResponse.json({ error: "storage_rejected", status: orderResponse.status }, { status: 502 });
  }

  let rows: unknown;
  try {
    rows = await orderResponse.json();
  } catch {
    return NextResponse.json({ error: "storage_bad_reply" }, { status: 502 });
  }

  const order = Array.isArray(rows) ? (rows[0] as OrderState | undefined) : undefined;
  if (!order) {
    return NextResponse.json({ error: "order_not_found" }, { status: 404 });
  }

  const now = new Date().toISOString();
  let patch: Record<string, string>;

  if (eventType === TRANSACTION_PAID) {
    // A late transaction.paid must not move a cleared order back to processing.
    if (order.status === "paid") {
      return NextResponse.json({ ok: true, reference, status: "paid", unchanged: true });
    }

    patch = {
      status: "processing",
      paddle_transaction_id: transactionId,
      processing_at: order.processing_at ?? now,
    };
  } else {
    if (order.status === "paid" && order.paid_at) {
      return NextResponse.json({ ok: true, reference, status: "paid", unchanged: true });
    }

    patch = {
      status: "paid",
      paddle_transaction_id: transactionId,
      processing_at: order.processing_at ?? now,
      paid_at: order.paid_at ?? now,
    };
  }

  const updateQuery = new URLSearchParams({ reference: `eq.${reference}` });
  let updateResponse: Response;
  try {
    updateResponse = await fetch(`${db.url}/rest/v1/orders?${updateQuery.toString()}`, {
      method: "PATCH",
      headers: headers(db.key, "return=minimal"),
      body: JSON.stringify(patch),
      cache: "no-store",
    });
  } catch {
    return NextResponse.json({ error: "storage_unreachable" }, { status: 502 });
  }

  if (!updateResponse.ok) {
    return NextResponse.json({ error: "storage_rejected", status: updateResponse.status }, { status: 502 });
  }

  return NextResponse.json({ ok: true, reference, status: patch.status });
}
