import type { SupabaseClient, User } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/supabase/config";

// Builds are stored in a private Supabase Storage bucket. Row-level security
// on both the bucket and the public.builds table only lets the owner account
// (app_metadata.role = "owner", checked by public.is_owner()) read or change
// them. Customers get a 60 second signed link when the owner downloads a file.

export const BUILDS_BUCKET = "builds";
export const MAX_BUILD_BYTES = 50 * 1024 * 1024;
export const MAX_PACK_FILE_BYTES = 50 * 1024 * 1024;
export const MAX_PACK_PARTS = 64;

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

// Add-on packs: extra files the loader installs next to the game (for example
// the CS2 Emote Pack). One row per .zip part; parts share product and version.
export type PackFileRow = {
  id: string;
  product: string;
  version: string;
  part_index: number;
  file_name: string;
  storage_path: string;
  size_bytes: number;
  sha256: string;
  notes: string;
  uploaded_by_email: string;
  created_at: string;
};

export const PACK_COLUMNS =
  "id, product, version, part_index, file_name, storage_path, size_bytes, sha256, notes, uploaded_by_email, created_at";

export type PackGroup = {
  product: string;
  version: string;
  notes: string;
  created_at: string;
  size_bytes: number;
  files: PackFileRow[];
};

export async function listPacks(supabase: SupabaseClient, product?: string): Promise<PackGroup[]> {
  const base = supabase
    .from("packs")
    .select(PACK_COLUMNS)
    .order("created_at", { ascending: false })
    .order("part_index", { ascending: true });
  const { data, error } = product ? await base.eq("product", product) : await base;

  if (error) {
    console.error("Could not load packs:", error.message);
    throw new Error("Could not load add-on packs. Run supabase/schema.sql, then retry.");
  }

  const groups = new Map<string, PackGroup>();
  for (const row of (data ?? []) as PackFileRow[]) {
    const key = `${row.product}\u0000${row.version}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        product: row.product,
        version: row.version,
        notes: row.notes,
        created_at: row.created_at,
        size_bytes: 0,
        files: [],
      };
      groups.set(key, group);
    }
    group.files.push(row);
    group.size_bytes += Number(row.size_bytes) || 0;
  }

  return Array.from(groups.values()).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
}

export type UploadPackInput = {
  product: string;
  version: string;
  notes: string;
  files: File[];
};

export type PackUploadProgress = {
  partIndex: number;
  partCount: number;
  loadedBytes: number;
  totalBytes: number;
};

// Uploads of the big pack parts run a few at a time so one slow connection
// does not block the rest. Each part is also retried once on a network error.
const PACK_UPLOAD_CONCURRENCY = 3;
const PACK_PART_ATTEMPTS = 2;

class PartUploadError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "PartUploadError";
    this.status = status;
  }
}

function encodeStoragePath(path: string) {
  return path
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");
}

// One part is sent straight to Supabase Storage with XMLHttpRequest so the UI
// can show real byte progress. `x-upsert: true` replaces a part left behind by
// an earlier interrupted upload of the same version.
function uploadStoragePart(options: {
  url: string;
  key: string;
  accessToken: string;
  path: string;
  file: File;
  onProgress: (loaded: number) => void;
}): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(
      "POST",
      `${options.url}/storage/v1/object/${BUILDS_BUCKET}/${encodeStoragePath(options.path)}`,
    );
    xhr.setRequestHeader("Authorization", `Bearer ${options.accessToken}`);
    xhr.setRequestHeader("apikey", options.key);
    xhr.setRequestHeader("Content-Type", "application/octet-stream");
    xhr.setRequestHeader("x-upsert", "true");
    xhr.setRequestHeader("cache-control", "0");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) options.onProgress(event.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        options.onProgress(options.file.size);
        resolve();
        return;
      }
      let message = `server answered HTTP ${xhr.status}`;
      try {
        const body = JSON.parse(xhr.responseText) as { message?: string; error?: string };
        if (body.message) message = body.message;
        else if (body.error) message = body.error;
      } catch {
        // Keep the HTTP status text.
      }
      if (xhr.status === 413) {
        message = "the file is larger than the 50 MB limit";
      } else if (xhr.status === 401 || xhr.status === 403) {
        message = "the site refused the upload. Sign out and sign in again as the owner account";
      }
      reject(new PartUploadError(message, xhr.status));
    };
    xhr.onerror = () => reject(new PartUploadError("the connection dropped", 0));
    xhr.onabort = () => reject(new PartUploadError("the upload was aborted", 0));
    xhr.ontimeout = () => reject(new PartUploadError("the upload timed out", 0));
    xhr.send(options.file);
  });
}

export async function uploadPack(
  supabase: SupabaseClient,
  user: User,
  input: UploadPackInput,
  onProgress?: (progress: PackUploadProgress) => void,
): Promise<PackGroup> {
  const product = sanitizeSegment(input.product);
  const version = sanitizeSegment(input.version);
  const files = input.files;

  if (!product) throw new Error("Enter a product name.");
  if (!version) throw new Error("Enter a pack version, for example 1.0.0.");
  if (files.length === 0) throw new Error("Choose one or more .zip files first.");
  if (files.length > MAX_PACK_PARTS) throw new Error(`A pack can have at most ${MAX_PACK_PARTS} parts.`);

  const prepared = files.map((file, index) => {
    const fileName = safeFileName(file.name);
    if (!/\.zip$/i.test(fileName)) throw new Error(`${file.name} is not a .zip file.`);
    if (file.size === 0) throw new Error(`${file.name} is empty.`);
    if (file.size > MAX_PACK_FILE_BYTES) throw new Error(`${file.name} is larger than 50 MB. Split it into smaller .zip parts.`);
    return {
      file,
      fileName,
      partIndex: index + 1,
      path: `packs/${product}/${version}/${String(index + 1).padStart(2, "0")}_${fileName}`,
    };
  });

  // A finished pack has rows in public.packs. If they exist, this version is
  // already done; the upload must not overwrite it part by part.
  const { data: existing, error: existingError } = await supabase
    .from("packs")
    .select("id")
    .eq("product", product)
    .eq("version", version)
    .limit(1);
  if (existingError) {
    console.error("Could not check existing packs:", existingError.message);
    throw new Error("Could not check existing pack versions. Run supabase/schema.sql, then retry.");
  }
  if (existing && existing.length > 0) {
    throw new Error("That pack version already exists. Use a new version instead.");
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) throw new Error("Sign in again to upload packs.");
  const { url, key } = supabaseConfig();

  const totalBytes = prepared.reduce((sum, part) => sum + part.file.size, 0);
  const loadedByPart = new Map<number, number>();
  let notified = 0;
  const reportProgress = (partIndex: number, loaded: number) => {
    loadedByPart.set(partIndex, Math.min(loaded, prepared[partIndex - 1].file.size));
    let loadedBytes = 0;
    for (const value of loadedByPart.values()) loadedBytes += value;
    // Limit repaints to about 8 per second.
    const now = Date.now();
    if (onProgress && (now - notified >= 125 || loadedBytes >= totalBytes)) {
      notified = now;
      onProgress({ partIndex, partCount: prepared.length, loadedBytes, totalBytes });
    }
  };

  const uploaded: string[] = [];
  const shaByPart = new Map<number, string>();
  let firstError: Error | null = null;
  let nextIndex = 0;

  const uploadOne = async (index: number) => {
    const part = prepared[index];
    let lastError: Error = new PartUploadError("the upload failed", 0);
    for (let attempt = 1; attempt <= PACK_PART_ATTEMPTS; attempt += 1) {
      try {
        await uploadStoragePart({
          url,
          key,
          accessToken: session.access_token,
          path: part.path,
          file: part.file,
          onProgress: (loaded) => reportProgress(part.partIndex, loaded),
        });
        shaByPart.set(part.partIndex, await sha256Hex(await part.file.arrayBuffer()));
        uploaded.push(part.path);
        return;
      } catch (err) {
        lastError = err instanceof Error ? err : new PartUploadError("the upload failed", 0);
        const status = err instanceof PartUploadError ? err.status : 0;
        // Only retry network problems and server errors.
        if (status >= 400 && status < 500) break;
        if (attempt < PACK_PART_ATTEMPTS) {
          loadedByPart.set(part.partIndex, 0);
          await new Promise((resolve) => setTimeout(resolve, 1500));
        }
      }
    }
    throw new PartUploadError(
      `Part ${part.partIndex} of ${prepared.length} (${part.file.name}) failed: ${lastError.message}.`,
      lastError instanceof PartUploadError ? lastError.status : 0,
    );
  };

  await Promise.all(
    Array.from({ length: Math.min(PACK_UPLOAD_CONCURRENCY, prepared.length) }, async () => {
      for (;;) {
        if (firstError) return;
        const index = nextIndex;
        if (index >= prepared.length) return;
        nextIndex += 1;
        try {
          await uploadOne(index);
        } catch (err) {
          if (!firstError) firstError = err instanceof Error ? err : new Error("Upload failed.");
          return;
        }
      }
    }),
  );

  if (firstError) {
    // Remove any parts that did finish so a retry starts cleanly.
    const uploadedPaths = [...uploaded];
    if (uploadedPaths.length > 0) await supabase.storage.from(BUILDS_BUCKET).remove(uploadedPaths);
    throw firstError;
  }

  const uploadedAt = new Date().toISOString();
  const rows: PackFileRow[] = prepared.map((part) => ({
    id: "",
    product,
    version,
    part_index: part.partIndex,
    file_name: part.fileName,
    storage_path: part.path,
    size_bytes: part.file.size,
    sha256: shaByPart.get(part.partIndex) ?? "",
    notes: input.notes.trim().slice(0, 500),
    uploaded_by_email: user.email ?? "",
    created_at: uploadedAt,
  }));

  const { error } = await supabase.from("packs").insert(
    rows.map((row) => ({
      product: row.product,
      version: row.version,
      part_index: row.part_index,
      file_name: row.file_name,
      storage_path: row.storage_path,
      size_bytes: row.size_bytes,
      sha256: row.sha256,
      notes: row.notes,
      uploaded_by: user.id,
      uploaded_by_email: row.uploaded_by_email,
    })),
  );

  if (error) {
    console.error("Could not save the pack records:", error.message);
    await supabase.storage.from(BUILDS_BUCKET).remove(uploaded);
    throw new Error(`The files uploaded but their records could not be saved: ${error.message}`);
  }

  return {
    product,
    version,
    notes: input.notes.trim().slice(0, 500),
    created_at: uploadedAt,
    size_bytes: totalBytes,
    files: rows,
  };
}

export async function deletePack(supabase: SupabaseClient, pack: PackGroup) {
  const paths = pack.files.map((file) => file.storage_path);
  const { error: removeError } = await supabase.storage.from(BUILDS_BUCKET).remove(paths);
  if (removeError) {
    console.error("Could not remove pack files:", removeError.message);
    throw new Error("Could not remove the pack files from storage.");
  }

  const { error } = await supabase.from("packs").delete().eq("product", pack.product).eq("version", pack.version);
  if (error) {
    console.error("Could not delete the pack records:", error.message);
    throw new Error("Could not delete the pack records.");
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
