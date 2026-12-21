"use server";

import { ORDER_COLUMNS, toOrder, type Order, type OrderRow } from "@/lib/account";
import { supabaseServer } from "@/lib/supabase/server";
import { editions, licenses, publicUrl, type EditionId, type LicenseId } from "@/lib/violet";

export type PlaceOrderResult =
  | { ok: true; order: Order }
  | { ok: false; error: string; needsAuth: boolean };

// Orders are written on the server so the price, licence names and status can
// never be set by the browser. The row is still tied to the signed-in user by
// row-level security in supabase/schema.sql.
export async function placeOrder(input: {
  edition: EditionId;
  license: LicenseId;
}): Promise<PlaceOrderResult> {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Sign in to place an order.", needsAuth: true };
  }

  const edition = editions.find(({ id }) => id === input.edition) ?? editions[0];
  const license = licenses.find(({ id }) => id === input.license) ?? licenses[0];

  const { data, error } = await supabase
    .from("orders")
    .insert({
      user_id: user.id,
      edition: edition.id,
      license: license.id,
      edition_name: edition.name,
      license_name: license.name,
      price: license.price[edition.id],
      status: "payment_required",
      checkout_url: publicUrl(license.checkoutUrl[edition.id]),
    })
    .select(ORDER_COLUMNS)
    .single();

  if (error || !data) {
    console.error("Could not place the order:", error?.message);
    return { ok: false, error: "Could not save the order. Try again in a moment.", needsAuth: false };
  }

  return { ok: true, order: toOrder(data as OrderRow) };
}

export type CancelOrderResult =
  | { ok: true; order: Order }
  | { ok: false; error: string };

// Cancelling is the only change a customer may make to an order. Row-level
// security limits the update to their own unpaid row, and the trigger in
// supabase/schema.sql stops it touching anything but the status.
export async function cancelOrder(reference: string): Promise<CancelOrderResult> {
  const supabase = await supabaseServer();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { ok: false, error: "Sign in to manage this order." };
  }

  const { data, error } = await supabase
    .from("orders")
    .update({ status: "cancelled", cancelled_at: new Date().toISOString() })
    .eq("reference", reference)
    .eq("status", "payment_required")
    .select(ORDER_COLUMNS)
    .maybeSingle();

  if (error) {
    console.error("Could not cancel the order:", error.message);
    return { ok: false, error: "Could not cancel the order. Try again in a moment." };
  }

  if (!data) {
    return { ok: false, error: "This order is no longer open to cancellation." };
  }

  return { ok: true, order: toOrder(data as OrderRow) };
}
