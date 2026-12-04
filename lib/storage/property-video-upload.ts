// Keep validation aligned with the existing private bucket and property_videos constraints.
export const MAX_VIDEO_BYTES = 75 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 60;
export const VIDEO_CHUNK_BYTES = 6 * 1024 * 1024;
export type PropertyVideoType = "video/mp4" | "video/webm";

export function getVideoType(file: Pick<File, "name" | "type">): PropertyVideoType | null {
  const mime = file.type.trim().toLowerCase();
  if (mime === "video/mp4" || mime === "video/webm") return mime;
  // Some Android file pickers and desktop browsers return a generic or empty MIME type.
  if (!mime || mime === "application/octet-stream" || mime === "video/x-m4v") {
    if (/\.(mp4|m4v)$/i.test(file.name)) return "video/mp4";
    if (/\.webm$/i.test(file.name)) return "video/webm";
  }
  return null;
}

export function videoFileError(file: Pick<File, "name" | "type" | "size">): string | null {
  if (!getVideoType(file)) {
    if (/\.mov$/i.test(file.name) || file.type.toLowerCase() === "video/quicktime") {
      return "This is a QuickTime (MOV) video. Export it as an MP4 (H.264) and select the exported file. Renaming the file does not convert it.";
    }
    return "Choose an MP4 (H.264 recommended) or WebM video.";
  }
  if (file.size <= 0) return "This video is empty. Choose the original video file.";
  if (file.size > MAX_VIDEO_BYTES) return `This video is ${(file.size / 1024 / 1024).toFixed(1)} MB. Compress or export it below 75 MB and try again.`;
  return null;
}

export function readVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const element = document.createElement("video");
    let finished = false;
    let seekAttempted = false;
    const cleanup = () => {
      clearTimeout(timeout);
      element.onloadedmetadata = null;
      element.ondurationchange = null;
      element.onseeked = null;
      element.onerror = null;
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(url);
    };
    const finish = (duration: number | null) => {
      if (finished) return;
      finished = true;
      cleanup();
      if (duration !== null && Number.isFinite(duration) && duration > 0) resolve(duration);
      else reject(new Error("We couldn't read the video's length or format. Export the original as an MP4 (H.264) or WebM and try again."));
    };
    const check = () => {
      if (Number.isFinite(element.duration) && element.duration > 0) finish(element.duration);
      else if (element.duration === Infinity && !seekAttempted) {
        // Some locally recorded WebM files report Infinity until the end is discovered.
        seekAttempted = true;
        try { element.currentTime = 1e10; } catch { /* wait for metadata or timeout */ }
      }
    };
    const timeout = setTimeout(() => finish(null), 30000);
    element.onloadedmetadata = check;
    element.ondurationchange = check;
    element.onseeked = check;
    element.onerror = () => finish(null);
    element.preload = "metadata";
    element.muted = true;
    element.playsInline = true;
    element.src = url;
    element.load();
  });
}

function storageEndpoint(projectUrl: string): URL {
  const url = new URL(projectUrl);
  if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") throw new Error("Invalid storage URL.");
  if (/^[a-z0-9]+\.supabase\.co$/i.test(url.hostname)) {
    url.hostname = url.hostname.replace(/\.supabase\.co$/, ".storage.supabase.co");
  }
  return new URL("/storage/v1/upload/resumable", url);
}

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// A deliberately small TUS client for the Supabase Storage endpoint. No new runtime dependency.
// Resumes from the server's acknowledged offset after a transient failure in this upload session.
export async function uploadVideoResumable({ projectUrl, publicKey, getToken, path, file, contentType, onProgress, request = fetch, pause = delay }: {
  projectUrl: string;
  publicKey: string;
  getToken: () => Promise<string>;
  path: string;
  file: Blob;
  contentType: PropertyVideoType;
  onProgress: (sent: number, total: number) => void;
  request?: typeof fetch;
  pause?: (ms: number) => Promise<void>;
}): Promise<void> {
  if (file.size <= 0 || file.size > MAX_VIDEO_BYTES) throw new Error("Invalid video size.");
  const endpoint = storageEndpoint(projectUrl);
  const projectOrigin = new URL(projectUrl).origin;
  const headers = async (extra: Record<string, string> = {}) => ({
    "Tus-Resumable": "1.0.0",
    authorization: `Bearer ${await getToken()}`,
    apikey: publicKey,
    ...extra,
  });
  async function send(url: URL, method: string, extra: Record<string, string> = {}, body?: Blob) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    try {
      return await request(url, { method, headers: await headers(extra), body, signal: controller.signal, redirect: "error", cache: "no-store" });
    } finally { clearTimeout(timer); }
  }
  function failure(response: Response, step: string) {
    const status = response.status;
    if (status === 401 || status === 403) return new Error("Your session or listing permissions prevented the video upload. Sign in again and check that you can edit this listing.");
    if (status === 413) return new Error("The video exceeds the storage upload limit. Export a smaller MP4 and try again.");
    return new Error(`${step} failed (storage HTTP ${status}). Try again on a stable connection.`);
  }
  const transient = (status: number) => status === 408 || status === 409 || status === 423 || status === 429 || status >= 500;
  const metadata = Object.entries({ bucketName: "property-videos", objectName: path, contentType, cacheControl: "3600" })
    .map(([key, value]) => `${key} ${btoa(value)}`).join(",");
  const created = await send(endpoint, "POST", { "Upload-Length": String(file.size), "Upload-Metadata": metadata });
  if (created.status !== 201) throw failure(created, "Starting upload");
  const location = created.headers.get("Location");
  if (!location) throw new Error("Storage did not return an upload location.");
  const uploadUrl = new URL(location, endpoint);
  if (![endpoint.origin, projectOrigin].includes(uploadUrl.origin) || !uploadUrl.pathname.startsWith("/storage/v1/upload/resumable")) throw new Error("Storage returned an unexpected upload location.");
  function offsetOf(response: Response) {
    const raw = response.headers.get("Upload-Offset");
    if (raw === null || !/^\d+$/.test(raw)) throw new Error("Storage did not confirm upload progress.");
    const offset = Number(raw);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > file.size) throw new Error("Storage returned invalid upload progress.");
    return offset;
  }
  let offset = 0;
  let failures = 0;
  onProgress(0, file.size);
  while (offset < file.size) {
    const end = Math.min(file.size, offset + VIDEO_CHUNK_BYTES);
    let response: Response | null = null;
    try {
      response = await send(uploadUrl, "PATCH", { "Upload-Offset": String(offset), "Content-Type": "application/offset+octet-stream" }, file.slice(offset, end));
    } catch { /* recover with HEAD; never blindly repeat an acknowledged chunk */ }
    if (response?.status === 204) {
      const next = offsetOf(response);
      if (next !== end) throw new Error("Storage returned an unexpected chunk offset.");
      offset = next;
      failures = 0;
      onProgress(offset, file.size);
      continue;
    }
    if (response && !transient(response.status)) throw failure(response, "Uploading video");
    if (++failures > 4) throw new Error("Video upload was interrupted repeatedly. Try again on Wi-Fi or export a smaller MP4.");
    await pause([500, 1000, 2000, 4000][failures - 1]);
    let head: Response | null = null;
    try { head = await send(uploadUrl, "HEAD"); } catch { /* retry */ }
    if (head?.ok) {
      const next = offsetOf(head);
      if (next < offset || next > end) throw new Error("Storage returned an unexpected resume offset.");
      if (next > offset) failures = 0;
      offset = next;
      onProgress(offset, file.size);
    } else if (head && !transient(head.status)) throw failure(head, "Resuming video");
  }
}
