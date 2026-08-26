/** API client for OpenRouter Video Gen Web UI */

export interface VideoModel {
  id: string;
  name: string;
  description?: string;
  supported_resolutions?: string[] | null;
  supported_aspect_ratios?: string[] | null;
  supported_durations?: number[] | null;
  supported_sizes?: string[] | null;
  supported_frame_images?: string[] | null;
  generate_audio?: boolean | null;
  seed?: boolean | null;
  creativity?: boolean | null;
  upscale_factor?: number | null;
  pricing_skus?: Record<string, string> | null;
  allowed_passthrough_parameters?: string[] | null;
  isFree: boolean;
  fromUsdPerSec?: number | null;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
  };
}

export interface AccountInfo {
  label?: string;
  usage: number | null;
  limit: number | null;
  isFreeTier: boolean;
  totalCredits: number | null;
  totalUsage: number | null;
  remainingCredits: number | null;
}

export interface SavedVideoMeta {
  index: number;
  filename: string;
  mediaType: string;
  url: string;
  sizeBytes: number;
}

export interface JobRecord {
  id: string;
  model: string;
  prompt: string;
  status: "pending" | "in_progress" | "completed" | "failed" | "abandoned";
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  request: Record<string, unknown>;
  error?: string;
  usage?: {
    cost?: number;
    total_tokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  };
  urls?: string[];
  unsigned_urls?: string[];
  localVideos?: SavedVideoMeta[];
  batchId?: string;
  pollCount: number;
  lastPolledAt?: number;
}

export interface BatchMeta {
  id: string;
  dateFolder: string;
  filePrefix: string;
  jobId: string;
  createdAt: string;
  completedAt?: string;
  timestamp: number;
  model: string;
  request: Record<string, unknown>;
  response: {
    usage?: {
      cost?: number;
      total_tokens?: number;
      prompt_tokens?: number;
      completion_tokens?: number;
    };
    urls?: string[];
    unsigned_urls?: string[];
    _latency_ms?: number;
  };
  videos: SavedVideoMeta[];
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(path);
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`;
    try {
      const body = await res.json();
      if (body?.error) msg = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export const api = {
  status: () => get<{ ok: boolean; keyLoaded: boolean }>("/api/status"),
  account: (fresh = false) =>
    get<AccountInfo>(fresh ? "/api/account?fresh=1" : "/api/account"),
  models: () => get<{ data: VideoModel[] }>("/api/models"),

  generate: async (body: Record<string, unknown>): Promise<{ ok: boolean; job: JobRecord }> => {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new Error(`Server error (${res.status} ${res.statusText}): ${text.slice(0, 200)}`);
    }
    if (!res.ok) {
      const errObj = json as { error?: string };
      throw new Error(errObj?.error || `${res.status} ${res.statusText}`);
    }
    return json as { ok: boolean; job: JobRecord };
  },

  jobs: {
    list: () => get<{ jobs: JobRecord[] }>("/api/jobs"),
    get: (id: string) => get<{ job: JobRecord }>(`/api/jobs/${encodeURIComponent(id)}`),
    abandon: async (id: string) => {
      const res = await fetch(`/api/jobs/${encodeURIComponent(id)}/abandon`, {
        method: "POST",
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return res.json() as Promise<{ ok: boolean; job: JobRecord }>;
    },
    delete: async (id: string) => {
      const res = await fetch(`/api/jobs/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return res.json() as Promise<{ ok: boolean }>;
    },
  },

  gallery: {
    list: () => get<{ batches: BatchMeta[] }>("/api/gallery"),
    deleteBatch: async (batchId: string) => {
      const parts = batchId.split("/");
      const url =
        parts.length >= 2
          ? `/api/gallery/${encodeURIComponent(parts[0])}/${encodeURIComponent(parts[1])}`
          : `/api/gallery/${encodeURIComponent(batchId)}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
      return res.json() as Promise<{ ok: boolean }>;
    },
  },
};

/** Convert any image URL / Blob to a base64 data URL */
export async function urlToDataUrl(url: string): Promise<string> {
  if (url.startsWith("data:")) return url;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load image (${res.status})`);
  const blob = await res.blob();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** Read a File object as a base64 data URL with optional max dimension downscaling */
export async function fileToDataUrl(file: File, maxDim = 1920): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const rawDataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl); // fallback to raw
      img.onload = () => {
        const { width, height } = img;
        if (width <= maxDim && height <= maxDim) {
          resolve(rawDataUrl);
          return;
        }
        // Downscale maintaining aspect ratio
        let w = width;
        let h = height;
        if (w > h) {
          h = Math.round((h * maxDim) / w);
          w = maxDim;
        } else {
          w = Math.round((w * maxDim) / h);
          h = maxDim;
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL(file.type || "image/jpeg", 0.92));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** Format a rate as a readable USD price. */
export function fmtUsd(v: number): string {
  if (v === 0) return "$0";
  if (v >= 1) return `$${v.toFixed(2)}`;
  if (v >= 0.01) return `$${v.toFixed(3)}`;
  // Tiny rates
  const digits = Math.min(6, Math.max(3, Math.ceil(-Math.log10(v)) + 2));
  return `$${v.toFixed(digits)}`;
}

/** Format duration in seconds (e.g. "5s", "1m 15s") */
export function formatSeconds(s: number): string {
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
}
