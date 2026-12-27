"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { getSupabasePublicConfig } from "@/lib/supabase/config";
import { getVideoType, MAX_VIDEO_SECONDS, readVideoDuration, uploadVideoResumable, videoFileError, VIDEO_CHUNK_BYTES } from "@/lib/storage/property-video-upload";
import type { HostPropertyVideo } from "./PropertyVideoManager";
import styles from "./PropertyVideoManager.module.css";

const VIDEO_COLUMNS = "id,storage_path,original_name,content_type,size_bytes,duration_seconds,is_primary";
const VIDEO_ACCEPT = "video/mp4,video/webm,video/x-m4v,video/quicktime,.mp4,.webm,.m4v,.mov";

function fileSizeLabel(bytes: number) {
  return `${Math.max(0.1, bytes / 1024 / 1024).toFixed(1)} MB`;
}

function normalizeVideo(row: {
  id: string; storage_path: string; original_name: string | null;
  content_type: string; size_bytes: number; duration_seconds: number | null; is_primary: boolean;
}, signedUrl: string | null): HostPropertyVideo {
  return {
    id: row.id, storagePath: row.storage_path, originalName: row.original_name,
    contentType: row.content_type, sizeBytes: Number(row.size_bytes || 0),
    durationSeconds: row.duration_seconds == null ? null : Number(row.duration_seconds),
    isPrimary: Boolean(row.is_primary), signedUrl,
  };
}

function errorMessage(error: unknown, fallback: string) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") return error.message;
  return fallback;
}

export function PropertyVideoManagerClient({ organizationId, propertyId, unitId, propertyName, editable, initialVideo }: {
  organizationId: string; propertyId: string; unitId: string; propertyName: string;
  editable: boolean; initialVideo: HostPropertyVideo | null;
}) {
  const router = useRouter();
  const locked = useRef(false);
  const [video, setVideo] = useState<HostPropertyVideo | null>(initialVideo);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [message, setMessage] = useState(initialVideo ? "Property video is connected to this listing." : "Add an optional short property video.");
  const [tone, setTone] = useState<"normal" | "error" | "saved">(initialVideo ? "saved" : "normal");

  const retriedPath = useRef<string | null>(null);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [previewNotice, setPreviewNotice] = useState("");
  const previewRequest = useRef(0);

  async function refreshPreview(storagePath: string, automatic = false) {
    if (locked.current) return;
    if (automatic && retriedPath.current === storagePath) {
      setPreviewNotice("Your video is saved. This browser couldn't play the preview. Try Refresh preview or another browser.");
      return;
    }
    retriedPath.current = storagePath;
    const request = ++previewRequest.current;
    setPreviewNotice("Refreshing preview…");
    try {
      const { data, error } = await createClient().storage.from("property-videos").createSignedUrl(storagePath, 3600);
      if (error || !data?.signedUrl) throw error || new Error("No preview URL returned.");
      if (request !== previewRequest.current) return;
      setVideo(current => current?.storagePath === storagePath ? { ...current, signedUrl: data.signedUrl } : current);
      setPreviewVersion(value => value + 1);
      setPreviewNotice("");
    } catch {
      if (request === previewRequest.current)
        setPreviewNotice("Your video is saved. Use Refresh preview to try loading it again.");
    }
  }

  async function uploadVideo(file: File | null) {
    if (!file || locked.current || !editable) return;
    const validation = videoFileError(file);
    const contentType = getVideoType(file);
    if (validation || !contentType) {
      setTone("error"); setMessage(validation || "Choose an MP4 or WebM video."); return;
    }
    ++previewRequest.current;
    setPreviewNotice("");
    locked.current = true;
    setBusy(true);
    setProgress(null);
    setTone("normal");
    setMessage("Checking video format and length…");
    let uploadedPath: string | null = null;
    let rowWriteAttempted = false;
    try {
      // Correct generic MIME labels before giving the video to the mobile browser.
      const normalizedFile = file.type === contentType ? file : new File([file], file.name, { type: contentType, lastModified: file.lastModified });
      const duration = await readVideoDuration(normalizedFile);
      if (duration > MAX_VIDEO_SECONDS) throw new Error(`This video is ${Math.ceil(duration)} seconds long. Shorten it to 60 seconds or less.`);
      const supabase = createClient();
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw new Error("Your session expired. Sign in and try again.");
      const { data: existing, error: existingError } = await supabase.from("property_videos").select("id,storage_path,is_primary").eq("unit_id", unitId).maybeSingle();
      if (existingError) throw new Error(`Could not verify the current property video: ${existingError.message}`);
      const oldPath = existing?.storage_path ?? null;
      const keepPrimary = existing?.is_primary ?? false;
      const path = `${organizationId}/${propertyId}/${crypto.randomUUID()}.${contentType === "video/webm" ? "webm" : "mp4"}`;
      // The path is unique to this attempt. Cleanup may safely inspect it even if the upload response is lost.
      uploadedPath = path;
      setMessage("Uploading video. Keep this page open until it finishes…");
      if (file.size > VIDEO_CHUNK_BYTES) {
        const { url, key } = getSupabasePublicConfig();
        await uploadVideoResumable({
          projectUrl: url, publicKey: key, path, file: normalizedFile, contentType,
          getToken: async () => {
            const { data, error } = await supabase.auth.getSession();
            if (error || !data.session?.access_token) throw new Error("Your session expired. Sign in again.");
            return data.session.access_token;
          },
          onProgress: (sent, total) => setProgress(Math.floor(sent * 100 / total)),
        });
      } else {
        const { error: uploadError } = await supabase.storage.from("property-videos").upload(path, normalizedFile, { contentType, cacheControl: "3600", upsert: false });
        if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
        setProgress(100);
      }
      setProgress(null);
      setMessage("Upload received. Saving it to this property…");
      const changes = {
        storage_path: path, original_name: file.name.slice(0, 255), content_type: contentType,
        size_bytes: file.size, duration_seconds: Math.max(0.01, Math.round(duration * 100) / 100), is_primary: keepPrimary,
      };
      const writeQuery = existing?.id
        ? supabase.from("property_videos").update(changes).eq("id", existing.id).eq("unit_id", unitId).eq("storage_path", existing.storage_path)
        : supabase.from("property_videos").insert({ ...changes, unit_id: unitId, created_by: auth.user.id });
      rowWriteAttempted = true;
      const { data: row, error: rowError } = await writeQuery.select(VIDEO_COLUMNS).single();
      if (rowError || !row) throw new Error(`The upload reached storage, but the listing couldn't confirm the save: ${rowError?.message || "No record was returned"}`);
      // Record committed. Never delete its file due to a preview or cleanup problem.
      uploadedPath = null;
      setVideo(normalizeVideo(row, null));
      try {
        const { data: signed, error: signError } = await supabase.storage.from("property-videos").createSignedUrl(path, 3600);
        setVideo(normalizeVideo(row, signed?.signedUrl ?? null));
        setTone(signError || !signed?.signedUrl ? "error" : "saved");
        setMessage(signError || !signed?.signedUrl ? "Video saved, but its preview couldn't load. Use Refresh preview to retry." : "Property video saved. Guests can view it when the listing is published.");
      } catch {
        setTone("error"); setMessage("Video saved, but its preview couldn't load. Use Refresh preview to retry.");
      }
      router.refresh();
      if (oldPath && oldPath !== path) {
        try {
          const { error: cleanupError } = await supabase.storage.from("property-videos").remove([oldPath]);
          if (cleanupError) console.warn("[property video] old file cleanup failed", cleanupError);
        } catch (cleanupError) { console.warn("[property video] old file cleanup failed", cleanupError); }
      }
    } catch (error) {
      console.error("[property video] upload/save failed", error);
      let recovered = false;
      if (uploadedPath) {
        const path = uploadedPath;
        try {
          const supabase = createClient();
          if (rowWriteAttempted) {
            // A lost response can mean the DB committed. Never delete a possibly referenced object.
            const { data: current, error: readError } = await supabase.from("property_videos").select(VIDEO_COLUMNS).eq("unit_id", unitId).maybeSingle();
            if (!readError && current?.storage_path === path) {
              recovered = true;
              setVideo(normalizeVideo(current, null));
              setTone("saved"); setMessage("Video was saved. Use Refresh preview if needed.");
              router.refresh();
            } else if (!readError) {
              // The write may still be in flight after a transport error. Preserve the new file for safe cleanup rather than risk deleting a referenced object.
              console.warn("[property video] save outcome not confirmed; retained upload for review");
            }
          } else {
            const { error: cleanupError } = await supabase.storage.from("property-videos").remove([path]);
            if (cleanupError) console.warn("[property video] failed-upload cleanup", cleanupError);
          }
        } catch (cleanupError) { console.warn("[property video] cleanup/verification failed", cleanupError); }
      }
      if (!recovered) { setTone("error"); setMessage(errorMessage(error, "The video couldn't be saved. Try again.")); }
    } finally {
      locked.current = false; setBusy(false); setProgress(null);
    }
  }

  async function setPrimary(next: boolean) {
    if (!video || locked.current || !editable) return;
    locked.current = true; setBusy(true);
    try {
      const { data, error } = await createClient().from("property_videos").update({ is_primary: next }).eq("id", video.id).eq("unit_id", unitId).eq("storage_path", video.storagePath).select("id").maybeSingle();
      if (error || !data) throw error || new Error("The saved video changed. Refresh before editing it.");
      setVideo(current => current ? { ...current, isPrimary: next } : current);
      setTone("saved"); setMessage(next ? "Video is now the main media on the stay page." : "The first photo is the main media again.");
      router.refresh();
    } catch (error) { setTone("error"); setMessage(`Couldn't change the main media setting: ${errorMessage(error, "Unknown error")}`); }
    finally { locked.current = false; setBusy(false); }
  }

  async function removeVideo() {
    if (!video || locked.current || !editable) return;
    locked.current = true; setBusy(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.from("property_videos").delete().eq("id", video.id).eq("unit_id", unitId).eq("storage_path", video.storagePath).select("id").maybeSingle();
      if (error || !data) throw error || new Error("The saved video changed. Refresh before removing it.");
      const oldPath = video.storagePath;
      ++previewRequest.current;
      setPreviewNotice("");
      setVideo(null); setTone("saved"); setMessage("Property video removed. Your photos are unchanged.");
      router.refresh();
      try {
        const { error: cleanupError } = await supabase.storage.from("property-videos").remove([oldPath]);
        if (cleanupError) console.warn("[property video] remove storage cleanup", cleanupError);
      } catch (cleanupError) { console.warn("[property video] remove storage cleanup", cleanupError); }
    } catch (error) { setTone("error"); setMessage(`Couldn't remove the property video: ${errorMessage(error, "Unknown error")}`); }
    finally { locked.current = false; setBusy(false); }
  }

  return (
    <section id="property-video" style={{ scrollMarginTop: "7rem" }} className={`panel ${styles.panel}`}>
      <div className={styles.heading}>
        <div>
          <p className="eyebrow dark">Property media</p>
          <h2>Property video</h2>
          <p>Add one short video guests can watch on the listing. You can make it the main media while keeping the first photo as the fallback for search and sharing.</p>
        </div>
        <span className={styles.optional}>{video ? "✓ Video saved" : "Optional"}</span>
      </div>
      <div className={`${styles.message} ${tone === "error" ? styles.error : tone === "saved" ? styles.saved : ""}`} role={tone === "error" ? "alert" : "status"} aria-live="polite">
        {message}
        {progress !== null ? <div><progress aria-label="Video upload progress" value={progress} max={100} style={{ width: "100%" }} /> {progress}% uploaded</div> : null}
      </div>
      {video ? (
        <div className={styles.current}>
          <div className={styles.preview}>
            {video.signedUrl ? <video key={video.storagePath + previewVersion}
              onError={() => void refreshPreview(video.storagePath, true)}
              onPlaying={() => { retriedPath.current = null; setPreviewNotice(""); }}
              src={video.signedUrl} controls playsInline preload="metadata" aria-label={`${propertyName} property video`} /> : <div className={styles.missing}>Preview unavailable. Use Refresh preview.</div>}
          </div>
          <div className={styles.details}>
            {previewNotice && <p role="status">{previewNotice}</p>}
            <strong>{video.isPrimary ? "Main video" : "Saved video"}</strong>
            <strong>{video.originalName || "Property video"}</strong>
            <span>{fileSizeLabel(video.sizeBytes)}{video.durationSeconds ? ` · ${Math.round(video.durationSeconds)} sec` : ""}</span>
            <label className={styles.primaryToggle}>
              <input type="checkbox" checked={video.isPrimary} disabled={busy || !editable} onChange={event => void setPrimary(event.target.checked)} />
              <span><strong>Use video as the main media</strong><small>Guests see the video first. The first photo stays the fallback image.</small></span>
            </label>
            <div className={styles.actions}>
              <button type="button" className="button button-small button-quiet" disabled={busy} onClick={() => void refreshPreview(video.storagePath)}>Refresh preview</button>
              <label className={`button button-small button-quiet ${styles.replace}`}>
                {busy ? "Working…" : "Replace video"}
                <input type="file" accept={VIDEO_ACCEPT} disabled={busy || !editable} onChange={event => { void uploadVideo(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} />
              </label>
              <button type="button" className="button button-small button-quiet" disabled={busy || !editable} onClick={() => void removeVideo()}>Remove video</button>
            </div>
          </div>
        </div>
      ) : (
        <label className={`${styles.upload} ${busy ? styles.busy : ""}`}>
          <input type="file" accept={VIDEO_ACCEPT} disabled={busy || !editable} onChange={event => { void uploadVideo(event.currentTarget.files?.[0] ?? null); event.currentTarget.value = ""; }} />
          <strong>{busy ? "Saving video…" : "Add property video"}</strong>
          <span>MP4 or WebM · up to 60 seconds · up to 75 MB · private until the listing is published</span>
        </label>
      )}
      <small>For best compatibility, export an MP4 using H.264. If your phone records MOV or HEVC, convert it before uploading.</small>
    </section>
  );
}
