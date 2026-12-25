"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/brand";
import {
  BUILD_PRODUCTS,
  deleteBuild,
  deletePack,
  downloadUrl,
  formatBuildDate,
  formatBytes,
  listBuilds,
  listPacks,
  uploadBuild,
  uploadPack,
  type BuildProduct,
  type BuildProductId,
  type BuildRow,
  type PackGroup,
  type PackUploadProgress,
} from "@/lib/builds";
import { supabaseBrowser } from "@/lib/supabase/client";

function BuildPane({ game }: { game: BuildProduct }) {
  const [builds, setBuilds] = useState<BuildRow[] | null>(null);
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [armedId, setArmedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => setReloadToken((value) => value + 1);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const next = await listBuilds(supabaseBrowser(), game.product);
        if (!active) return;
        setBuilds(next);
        setError(null);
      } catch (err) {
        if (!active) return;
        setBuilds([]);
        setError(err instanceof Error ? err.message : "Could not load builds.");
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [game.product, reloadToken]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setError(null);
    setNotice(null);
    if (!file) {
      setError("Choose a .dll file first.");
      return;
    }

    setBusy(true);
    try {
      const supabase = supabaseBrowser();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in again to upload builds.");

      const saved = await uploadBuild(supabase, user, { product: game.product, version, notes, file });
      setNotice(`Uploaded ${game.label} ${saved.version} (${saved.file_name}).`);
      setVersion("");
      setNotes("");
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload(build: BuildRow) {
    setError(null);
    try {
      const url = await downloadUrl(supabaseBrowser(), build);
      const link = document.createElement("a");
      link.href = url;
      link.rel = "noreferrer";
      link.target = "_blank";
      link.download = build.file_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    }
  }

  async function handleDelete(build: BuildRow) {
    if (armedId !== build.id) {
      setArmedId(build.id);
      return;
    }

    setArmedId(null);
    setBusyId(build.id);
    setError(null);
    setNotice(null);
    try {
      await deleteBuild(supabaseBrowser(), build);
      setNotice(`Deleted ${build.file_name}.`);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="build-pane-head">
        <h3>{game.label} builds</h3>
        <span>{builds ? `${String(builds.length).padStart(2, "0")} TOTAL` : "LOADING"}</span>
      </div>

      <form className="builds-form" onSubmit={handleUpload}>
        <div className="builds-grid">
          <label className="field">
            <span className="field-label">Version</span>
            <input
              type="text"
              value={version}
              maxLength={32}
              placeholder="1.0.0"
              onChange={(event) => setVersion(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">
              {game.label} DLL file <span className="field-optional">max 50 MB</span>
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".dll"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <label className="field">
          <span className="field-label">
            Notes <span className="field-optional">optional</span>
          </span>
          <input
            type="text"
            value={notes}
            maxLength={200}
            placeholder="What changed in this build"
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>

        {error && (
          <p className="order-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="order-note" role="status">
            {notice}
          </p>
        )}

        <div className="builds-actions">
          <button className="order-action" type="submit" disabled={busy}>
            {busy ? "Uploading…" : `Upload ${game.label} build`} <Icon name="download" />
          </button>
          <span className="order-note">Private bucket. Each download link lasts 60 seconds.</span>
        </div>
      </form>

      {builds === null ? (
        <p className="dashboard-loading" role="status">
          Loading {game.label} builds…
        </p>
      ) : builds.length === 0 ? (
        <div className="empty-state">
          <h3>No {game.label} builds yet.</h3>
          <p>Upload the current {game.label} DLL and tag it with a version and notes.</p>
        </div>
      ) : (
        <ul className="order-list">
          {builds.map((build) => (
            <li className="build-row" key={build.id}>
              <div className="order-card-top">
                <span className="order-title">
                  {game.label} · {build.version}
                </span>
                <span className="order-ref">{formatBytes(build.size_bytes)}</span>
              </div>
              <span className="order-meta">
                <span className="order-price">{build.file_name}</span>
                <span>Uploaded {formatBuildDate(build.created_at)}</span>
                {build.uploaded_by_email && <span>{build.uploaded_by_email}</span>}
              </span>
              {build.notes && <p className="order-note">{build.notes}</p>}
              <code className="build-hash">sha256 {build.sha256}</code>
              <div className="order-actions">
                <button className="order-action" type="button" onClick={() => void handleDownload(build)}>
                  Download <Icon name="download" />
                </button>
                <button
                  className="order-action order-action-quiet"
                  type="button"
                  disabled={busyId === build.id}
                  onClick={() => void handleDelete(build)}
                >
                  {busyId === build.id ? "Deleting…" : armedId === build.id ? "Confirm delete" : "Delete"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <PackSection game={game} />
    </>
  );
}

// Add-on pack: extra .zip parts the loader installs next to the game (for
// example the CS2 Emote Pack). The newest version is served after the DLL.
function PackSection({ game }: { game: BuildProduct }) {
  const [packs, setPacks] = useState<PackGroup[] | null>(null);
  const [version, setVersion] = useState("");
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [reloadToken, setReloadToken] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<PackUploadProgress | null>(null);
  const [armedVersion, setArmedVersion] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => setReloadToken((value) => value + 1);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const next = await listPacks(supabaseBrowser(), game.product);
        if (!active) return;
        setPacks(next);
      } catch (err) {
        if (!active) return;
        setPacks([]);
        setError(err instanceof Error ? err.message : "Could not load add-on packs.");
      }
    };

    void load();

    return () => {
      active = false;
    };
  }, [game.product, reloadToken]);

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;

    setError(null);
    setNotice(null);
    if (files.length === 0) {
      setError("Choose one or more .zip files first.");
      return;
    }

    setBusy(true);
    setProgress({
      partIndex: 0,
      partCount: files.length,
      loadedBytes: 0,
      totalBytes: files.reduce((sum, file) => sum + file.size, 0),
    });
    try {
      const supabase = supabaseBrowser();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Sign in again to upload packs.");

      const saved = await uploadPack(
        supabase,
        user,
        { product: game.product, version, notes, files },
        (next) => setProgress(next),
      );
      setNotice(
        `Uploaded ${game.label} add-on pack ${saved.version} (${saved.files.length} file${
          saved.files.length === 1 ? "" : "s"
        }).`,
      );
      setVersion("");
      setNotes("");
      setFiles([]);
      if (fileRef.current) fileRef.current.value = "";
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setProgress(null);
      setBusy(false);
    }
  }

  const uploadPercent =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : 0;

  async function handleDelete(pack: PackGroup) {
    if (armedVersion !== pack.version) {
      setArmedVersion(pack.version);
      return;
    }

    setArmedVersion(null);
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deletePack(supabaseBrowser(), pack);
      setNotice(`Deleted add-on pack ${pack.version}.`);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pack-section">
      <div className="build-pane-head">
        <h3>{game.label} add-on pack</h3>
        <span>{packs ? `${String(packs.length).padStart(2, "0")} TOTAL` : "LOADING"}</span>
      </div>
      <p className="order-note">
        Extra files the loader installs with the game. The CS2 Emote Pack is one .zip per part, 50 MB or less each;
        the files unpack into the game&apos;s csgo\emotes folder. A large pack can take a few minutes to upload; keep
        this tab open until it finishes.
      </p>

      <form className="builds-form" onSubmit={handleUpload}>
        <div className="builds-grid">
          <label className="field">
            <span className="field-label">Version</span>
            <input
              type="text"
              value={version}
              maxLength={32}
              placeholder="1.0.0"
              onChange={(event) => setVersion(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">
              Pack .zip parts <span className="field-optional">max 50 MB each</span>
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".zip"
              multiple
              onChange={(event) => setFiles(Array.from(event.target.files ?? []))}
            />
          </label>
        </div>

        <label className="field">
          <span className="field-label">
            Notes <span className="field-optional">optional</span>
          </span>
          <input
            type="text"
            value={notes}
            maxLength={200}
            placeholder="What is in this pack"
            onChange={(event) => setNotes(event.target.value)}
          />
        </label>

        {error && (
          <p className="order-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="order-note" role="status">
            {notice}
          </p>
        )}

        {progress && (
          <div
            className="pack-progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={uploadPercent}
          >
            <span style={{ width: `${uploadPercent}%` }} />
          </div>
        )}

        <div className="builds-actions">
          <button className="order-action" type="submit" disabled={busy}>
            {busy
              ? progress
                ? `Uploading… ${uploadPercent}% (${formatBytes(progress.loadedBytes)} of ${formatBytes(
                    progress.totalBytes,
                  )})`
                : "Uploading…"
              : `Upload ${game.label} pack`}{" "}
            <Icon name="download" />
          </button>
          <span className="order-note">The loader gets the newest pack after its license check.</span>
        </div>
      </form>

      {packs === null ? (
        <p className="dashboard-loading" role="status">
          Loading {game.label} add-on packs…
        </p>
      ) : packs.length === 0 ? (
        <div className="empty-state">
          <h3>No {game.label} add-on pack yet.</h3>
          <p>Upload the pack .zip parts and tag them with a version.</p>
        </div>
      ) : (
        <ul className="order-list">
          {packs.map((pack) => (
            <li className="build-row" key={pack.version}>
              <div className="order-card-top">
                <span className="order-title">
                  {game.label} pack · {pack.version}
                </span>
                <span className="order-ref">{formatBytes(pack.size_bytes)}</span>
              </div>
              <span className="order-meta">
                <span className="order-price">
                  {pack.files.length} file{pack.files.length === 1 ? "" : "s"}
                </span>
                <span>Uploaded {formatBuildDate(pack.created_at)}</span>
              </span>
              {pack.notes && <p className="order-note">{pack.notes}</p>}
              <div className="order-actions">
                <button
                  className="order-action order-action-quiet"
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDelete(pack)}
                >
                  {busy ? "Deleting…" : armedVersion === pack.version ? "Confirm delete" : "Delete"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BuildsPanel() {
  const [activeGame, setActiveGame] = useState<BuildProductId>("cs2");

  return (
    <>
      <div className="panel-bar">
        <span>Builds</span>
        <span>{BUILD_PRODUCTS.length} GAMES</span>
      </div>

      <div className="build-tabs" aria-label="Build games">
        {BUILD_PRODUCTS.map((game) => (
          <button
            key={game.id}
            className="build-tab"
            type="button"
            aria-pressed={activeGame === game.id}
            onClick={() => setActiveGame(game.id)}
          >
            {game.label}
          </button>
        ))}
      </div>

      {BUILD_PRODUCTS.map((game) => (
        <section className="build-pane" key={game.id} hidden={activeGame !== game.id}>
          <BuildPane game={game} />
        </section>
      ))}
    </>
  );
}
