"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/brand";
import { deleteBuild, downloadUrl, formatBytes, listBuilds, uploadBuild, type BuildRow } from "@/lib/builds";
import { supabaseBrowser } from "@/lib/supabase/client";

function formatDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }).toUpperCase();
}

export function BuildsPanel() {
  const [builds, setBuilds] = useState<BuildRow[] | null>(null);
  const [product, setProduct] = useState("violet-cs2");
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
        const next = await listBuilds(supabaseBrowser());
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
  }, [reloadToken]);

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

      const saved = await uploadBuild(supabase, user, { product, version, notes, file });
      setNotice(`Uploaded ${saved.product} ${saved.version} (${saved.file_name}).`);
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
      <div className="panel-bar">
        <span>Builds</span>
        <span>{builds ? `${String(builds.length).padStart(2, "0")} TOTAL` : "LOADING"}</span>
      </div>

      <form className="builds-form" onSubmit={handleUpload}>
        <div className="builds-grid">
          <label className="field">
            <span className="field-label">Product</span>
            <input
              type="text"
              value={product}
              maxLength={48}
              placeholder="violet-cs2"
              onChange={(event) => setProduct(event.target.value)}
            />
          </label>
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
        </div>

        <div className="builds-grid">
          <label className="field">
            <span className="field-label">
              DLL file <span className="field-optional">max 50 MB</span>
            </span>
            <input
              ref={fileRef}
              type="file"
              accept=".dll"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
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
        </div>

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
            {busy ? "Uploading…" : "Upload build"} <Icon name="download" />
          </button>
          <span className="order-note">Private bucket. Each download link lasts 60 seconds.</span>
        </div>
      </form>

      {builds === null ? (
        <p className="dashboard-loading" role="status">
          Loading builds…
        </p>
      ) : builds.length === 0 ? (
        <div className="empty-state">
          <h3>No builds yet.</h3>
          <p>Upload the current DLL and tag it with the product and version.</p>
        </div>
      ) : (
        <ul className="order-list">
          {builds.map((build) => (
            <li className="build-row" key={build.id}>
              <div className="order-card-top">
                <span className="order-title">
                  {build.product} · {build.version}
                </span>
                <span className="order-ref">{formatBytes(build.size_bytes)}</span>
              </div>
              <span className="order-meta">
                <span className="order-price">{build.file_name}</span>
                <span>Uploaded {formatDay(build.created_at)}</span>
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
    </>
  );
}
