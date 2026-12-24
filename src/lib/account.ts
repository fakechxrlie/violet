import type { SupabaseClient, User } from "@supabase/supabase-js";
import { editions, type EditionId, type LicenseId } from "@/lib/violet";

// Accounts and sessions come from Supabase Auth. The display name lives in the
// user's metadata and orders live in the public.orders table (see
// supabase/schema.sql). This module holds every call into Supabase so the UI
// only ever deals with the shapes declared below.

export const TEST_ACCOUNT = {
  email: "test@admin.com",
  password: "password123",
} as const;

export type OrderStatus = "payment_required" | "processing" | "paid" | "cancelled";

export type Order = {
  id: string;
  edition: EditionId;
  license: LicenseId;
  editionName: string;
  licenseName: string;
  price: string;
  status: OrderStatus;
  checkoutUrl: string | null;
  createdAt: string;
  expiresAt: string;
  cancelledAt: string | null;
  processingAt: string | null;
  paidAt: string | null;
};

// An order stays payable for three hours from the moment it is placed.
export const PAYMENT_WINDOW_MS = 3 * 60 * 60 * 1000;

export type Account = {
  id: string;
  email: string;
  name: string;
  role: "owner" | "user";
  createdAt: string;
  orders: Order[];
};

export type AuthInput = {
  email: string;
  password: string;
  name?: string;
};

export type AuthResult = { ok: true; account: Account } | { ok: false; error: string };

export type OrderRow = {
  reference: string;
  edition: string;
  license: string;
  edition_name: string;
  license_name: string;
  price: string;
  status: OrderStatus;
  checkout_url: string | null;
  created_at: string;
  expires_at: string;
  cancelled_at: string | null;
  processing_at: string | null;
  paid_at: string | null;
};

export const ORDER_COLUMNS =
  "reference, edition, license, edition_name, license_name, price, status, checkout_url, created_at, expires_at, cancelled_at, processing_at, paid_at";

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function validateCredentials({ email, password, name }: AuthInput, requireName: boolean) {
  const normalizedEmail = normalizeEmail(email);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return "Enter a valid email address.";
  }

  if (password.length < 8) {
    return "Use at least 8 characters for your password.";
  }

  if (requireName && name !== undefined && name.trim().length > 60) {
    return "Keep your name under 60 characters.";
  }

  return null;
}

export function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";

  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
}

export function toOrder(row: OrderRow): Order {
  return {
    id: row.reference,
    edition: row.edition as EditionId,
    license: row.license as LicenseId,
    editionName: editions.find((edition) => edition.id === row.edition)?.name ?? row.edition_name,
    licenseName: row.license_name,
    price: row.price,
    status: row.status,
    checkoutUrl: row.checkout_url,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    cancelledAt: row.cancelled_at,
    processingAt: row.processing_at,
    paidAt: row.paid_at,
  };
}

function isOrderExpired(order: Order, now: number) {
  const expiresAt = Date.parse(order.expiresAt);
  return Number.isFinite(expiresAt) && expiresAt <= now;
}

// An order can be paid until its window closes; a cancelled one never can again.
export function isOrderPayable(order: Order, now = Date.now()) {
  return order.status === "payment_required" && !isOrderExpired(order, now);
}

export function orderStatusLabel(order: Order, now = Date.now()) {
  if (order.status === "cancelled") return "Cancelled";
  if (order.status === "processing") return "Processing";
  if (order.status === "paid") return "Paid";
  return isOrderExpired(order, now) ? "Expired" : "Payment required";
}

/** Milliseconds left in the payment window, or 0 once it has closed. */
export function orderRemaining(order: Order, now = Date.now()) {
  if (!isOrderPayable(order, now)) return 0;
  return Math.max(0, Date.parse(order.expiresAt) - now);
}

export function formatRemaining(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const hours = String(Math.floor(total / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function displayName(user: User) {
  const stored = user.user_metadata?.full_name;
  return typeof stored === "string" ? stored : "";
}

function friendlyAuthError(message: string) {
  const normalized = message.toLowerCase();

  if (normalized.includes("invalid login credentials")) {
    return "That email and password don’t match an account.";
  }
  if (normalized.includes("already registered") || normalized.includes("already been registered")) {
    return "An account with this email already exists. Sign in instead.";
  }
  if (normalized.includes("rate limit") || normalized.includes("too many")) {
    return "Too many attempts. Wait a minute and try again.";
  }
  if (normalized.includes("unable to validate email")) {
    return "Enter a valid email address.";
  }
  if (normalized.includes("weak") || normalized.includes("password should be")) {
    return "That password is too weak. Use at least 8 characters.";
  }

  return message;
}

async function fetchOrders(supabase: SupabaseClient, userId: string): Promise<Order[]> {
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_COLUMNS)
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("Could not load orders:", error.message);
    return [];
  }

  return ((data ?? []) as OrderRow[]).map(toOrder);
}

// The owner role lives in Supabase app_metadata, which only the server can
// change (never user_metadata). The same claim is checked by row-level
// security on the builds table and the private builds storage bucket.
export function isOwnerUser(user: User) {
  return user.app_metadata?.role === "owner";
}

export async function accountFromUser(supabase: SupabaseClient, user: User): Promise<Account> {
  return {
    id: user.id,
    email: user.email ?? "",
    name: displayName(user),
    role: isOwnerUser(user) ? "owner" : "user",
    createdAt: user.created_at,
    orders: await fetchOrders(supabase, user.id),
  };
}

export async function currentAccount(supabase: SupabaseClient): Promise<Account | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return user ? accountFromUser(supabase, user) : null;
}

export async function signUpWithPassword(
  supabase: SupabaseClient,
  { email, password, name = "" }: AuthInput,
): Promise<AuthResult> {
  const invalid = validateCredentials({ email, password, name }, true);
  if (invalid) return { ok: false, error: invalid };

  const trimmedName = name.trim().slice(0, 60);
  const { data, error } = await supabase.auth.signUp({
    email: normalizeEmail(email),
    password,
    options: trimmedName ? { data: { full_name: trimmedName } } : undefined,
  });

  if (error) return { ok: false, error: friendlyAuthError(error.message) };
  if (!data.user) return { ok: false, error: "Could not create the account. Try again." };

  // With email confirmation switched on, Supabase returns a user but no session.
  if (!data.session) {
    return { ok: false, error: "Check your email to confirm the account, then sign in." };
  }

  return { ok: true, account: await accountFromUser(supabase, data.user) };
}

export async function signInWithPassword(
  supabase: SupabaseClient,
  { email, password }: AuthInput,
): Promise<AuthResult> {
  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !password) return { ok: false, error: "Enter your email and password." };

  const { data, error } = await supabase.auth.signInWithPassword({ email: normalizedEmail, password });

  if (error) return { ok: false, error: friendlyAuthError(error.message) };
  if (!data.user) return { ok: false, error: "Could not sign in. Try again." };

  return { ok: true, account: await accountFromUser(supabase, data.user) };
}

export async function signOutOfAccount(supabase: SupabaseClient) {
  await supabase.auth.signOut();
}

export async function renameAccount(supabase: SupabaseClient, name: string): Promise<User | null> {
  const { data, error } = await supabase.auth.updateUser({ data: { full_name: name.trim().slice(0, 60) } });

  if (error) {
    console.error("Could not save the display name:", error.message);
    return null;
  }

  return data.user;
}
