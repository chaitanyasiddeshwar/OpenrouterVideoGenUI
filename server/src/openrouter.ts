/**
 * Thin typed client for the OpenRouter Video API.
 * The API key is injected from the environment by the server process only.
 */

const BASE = "https://openrouter.ai/api/v1";

export function getKey(): string {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error("OPENROUTER_API_KEY is not set (.env)");
  return key;
}

async function orFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${getKey()}`,
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 500);
    } catch {
      /* ignore */
    }
    const err = new Error(
      `OpenRouter ${res.status} ${res.statusText}${detail ? `: ${detail}` : ""}`
    ) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

// ---------- Types ----------

export interface RawVideoModel {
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
}

export interface GeneralModel {
  id: string;
  name: string;
  description?: string;
  architecture?: {
    input_modalities?: string[];
    output_modalities?: string[];
    modality?: string;
  };
}

export interface SubmitVideoJobResponse {
  id: string;
  polling_url?: string;
  status: "pending" | "in_progress" | "completed" | "failed" | string;
  error?: { message?: string; code?: string } | string;
}

export interface PollJobResponse {
  id: string;
  status: "pending" | "in_progress" | "completed" | "failed" | string;
  urls?: string[];
  unsigned_urls?: string[];
  usage?: {
    cost?: number;
    total_tokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  };
  error?: { message?: string; code?: string } | string;
  created_at?: string | number;
  completed_at?: string | number;
}

export interface KeyInfoResponse {
  data: {
    label?: string;
    usage?: number;
    limit?: number | null;
    is_free_tier?: boolean;
  };
}

export interface CreditsResponse {
  data: {
    credits?: number;
    total_credits?: number;
    total_usage?: number;
  };
}

// ---------- API Calls ----------

export function fetchVideoModels(): Promise<{ data: RawVideoModel[] }> {
  return orFetch<{ data: RawVideoModel[] }>("/videos/models");
}

export function fetchGeneralVideoModels(): Promise<{ data: GeneralModel[] }> {
  return orFetch<{ data: GeneralModel[] }>("/models?output_modalities=video");
}

export function fetchKeyInfo(): Promise<KeyInfoResponse> {
  return orFetch<KeyInfoResponse>("/key");
}

export function fetchCredits(): Promise<CreditsResponse> {
  return orFetch<CreditsResponse>("/credits");
}

export async function submitVideoJob(
  body: Record<string, unknown>
): Promise<SubmitVideoJobResponse> {
  const res = await fetch(`${BASE}/videos`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${getKey()}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`OpenRouter ${res.status} ${res.statusText}: ${text.slice(0, 300)}`);
  }

  if (!res.ok) {
    const j = json as { error?: { message?: string } | string };
    const msg =
      (typeof j?.error === "object" ? j?.error?.message : j?.error) ||
      `${res.status} ${res.statusText}`;
    const err = new Error(`OpenRouter Error: ${msg}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return json as SubmitVideoJobResponse;
}

export function pollVideoJob(jobId: string): Promise<PollJobResponse> {
  return orFetch<PollJobResponse>(`/videos/${encodeURIComponent(jobId)}`);
}

export async function fetchVideoContent(
  jobId: string,
  index = 0
): Promise<{ buffer: Buffer; contentType: string }> {
  const res = await fetch(
    `${BASE}/videos/${encodeURIComponent(jobId)}/content?index=${index}`,
    {
      headers: {
        Authorization: `Bearer ${getKey()}`,
      },
    }
  );

  if (!res.ok) {
    let detail = "";
    try {
      detail = (await res.text()).slice(0, 300);
    } catch {
      /* ignore */
    }
    throw new Error(
      `Failed to download video content (${res.status} ${res.statusText})${
        detail ? `: ${detail}` : ""
      }`
    );
  }

  const contentType = res.headers.get("content-type") || "video/mp4";
  const ab = await res.arrayBuffer();
  return {
    buffer: Buffer.from(ab),
    contentType,
  };
}
