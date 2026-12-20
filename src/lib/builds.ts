import type { SupabaseClient, User } from "@supabase/supabase-js";

// Builds are stored in a private Supabase Storage bucket. Row-level security
// on both the bucket and the public.builds table only lets the owner account
// (app_metadata.role = "owner", checked by public.is_owner()) read or change
// them. Customers get a 60 second signed link when the owner downloads a file.

export const BUILDS_BUCKET = "builds";
export const MAX_BUILD_BYTES = 50 * 1024 * 1024;

export type BuildProductId = "cs2" | "deadlock";

export type BuildProduct = {
  id: BuildProductId;
  product: string;
  label: string;
};

// One build product per game. The product value is stored on each build row.
export const BUILD_PRODUCTS: readonly BuildProduct[] = [
  { id: "cs2", product: "violet-cs2", label: "CS2" },
  { id: "deadlock", product: "violet-deadlock", label: "Deadlock" },
];

export type BuildUpdate = {
  product: string;
  version: string;
  notes: string;
  created_at: string;
};

export type BuildRow = {
  id: string;
  product: string;
  version: string;
  file_name: string;
  storage_path: string;
  size_bytes: number;
  sha256: string;
  notes: string;
  uploaded_by_email: string;
  created_at: string;
};

export const BUILD_COLUMNS =
  "id, product, version, file_name, storage_path, size_bytes, sha256, notes, uploaded_by_email, created_at";

export function sanitizeSegment(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 48);
}

export function safeFileName(name: string) {
  return name.trim().replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120);
}

export function formatBuildDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
}

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const power = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** power;
  return `${value >= 10 || power === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[power]}`;
}

export async function sha256Hex(buffer: ArrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function listBuilds(supabase: SupabaseClient, product?: string): Promise<BuildRow[]> {
  const base = supabase
    .from("builds")
    .select(BUILD_COLUMNS)
    .order("created_at", { ascending: false });
  const { data, error } = product ? await base.eq("product", product) : await base;

  if (error) {
    console.error("Could not load builds:", error.message);
    throw new Error("Could not load builds. Sign out and sign in again, then retry.");
  }

  return (data ?? []) as BuildRow[];
}

// Public update history: reads the build_updates view (version, notes and date
// only), newest first. Returns an empty list if the view is not ready yet.
export async function listRecentUpdates(
  supabase: SupabaseClient,
  product: string,
  limit = 5,
): Promise<BuildUpdate[]> {
  const { data, error } = await supabase
    .from("build_updates")
    .select("product, version, notes, created_at")
    .eq("product", product)
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error) {
    console.error("Could not load update history:", error.message);
    return [];
  }

  return (data ?? []) as BuildUpdate[];
}

export type UploadBuildInput = {
  product: string;
  version: string;
  notes: string;
  file: File;
};

export async function uploadBuild(
  supabase: SupabaseClient,
  user: User,
  input: UploadBuildInput,
): Promise<BuildRow> {
  const product = sanitizeSegment(input.product);
  const version = sanitizeSegment(input.version);
  const fileName = safeFileName(input.file.name);

  if (!product) throw new Error("Enter a product name.");
  if (!version) throw new Error("Enter a version, for example 1.0.0.");
  if (!/\.dll$/i.test(fileName)) throw new Error("Only .dll files can be uploaded.");
  if (input.file.size === 0) throw new Error("That file is empty.");
  if (input.file.size > MAX_BUILD_BYTES) throw new Error("That file is larger than 50 MB.");

  const path = `${product}/${version}/${fileName}`;
  const sha256 = await sha256Hex(await input.file.arrayBuffer());

  const { error: uploadError } = await supabase.storage.from(BUILDS_BUCKET).upload(path, input.file, {
    upsert: false,
    contentType: "application/octet-stream",
    cacheControl: "0",
  });

  if (uploadError) {
    if (/already exists|duplicate/i.test(uploadError.message)) {
      throw new Error("That build already exists. Use a new version instead.");
    }
    console.error("Could not upload build:", uploadError.message);
    throw new Error("Upload was refused. Only the owner account can upload builds.");
  }

  const { data, error } = await supabase
    .from("builds")
    .insert({
      product,
      version,
      file_name: fileName,
      storage_path: path,
      size_bytes: input.file.size,
      sha256,
      notes: input.notes.trim().slice(0, 500),
      uploaded_by: user.id,
      uploaded_by_email: user.email ?? "",
    })
    .select(BUILD_COLUMNS)
    .single();

  if (error || !data) {
    console.error("Could not save the build record:", error?.message);
    await supabase.storage.from(BUILDS_BUCKET).remove([path]);
    throw new Error("The file uploaded but its record could not be saved.");
  }

  return data as BuildRow;
}

export async function deleteBuild(supabase: SupabaseClient, build: BuildRow) {
  const { error: removeError } = await supabase.storage.from(BUILDS_BUCKET).remove([build.storage_path]);
  if (removeError) {
    console.error("Could not remove build file:", removeError.message);
    throw new Error("Could not remove the file from storage.");
  }

  const { error } = await supabase.from("builds").delete().eq("id", build.id);
  if (error) {
    console.error("Could not delete build record:", error.message);
    throw new Error("Could not delete the build record.");
  }
}

export async function downloadUrl(supabase: SupabaseClient, build: BuildRow) {
  const { data, error } = await supabase.storage
    .from(BUILDS_BUCKET)
    .createSignedUrl(build.storage_path, 60, { download: build.file_name });

  if (error || !data?.signedUrl) {
    console.error("Could not sign build link:", error?.message);
    throw new Error("Could not create a download link.");
  }

  return data.signedUrl;
}
