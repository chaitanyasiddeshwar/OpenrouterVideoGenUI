import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { DATA_DIR, saveVideoBatch, type SavedVideoMeta } from "./storage.js";
import { fetchVideoContent, pollVideoJob, submitVideoJob } from "./openrouter.js";

export interface JobRecord {
  id: string; // OpenRouter job ID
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

const JOBS_FILE = path.join(DATA_DIR, "jobs.json");
const jobsMap = new Map<string, JobRecord>();
let pollerTimer: NodeJS.Timeout | null = null;
let isPollingActive = false;

export async function initJobs(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  if (fsSync.existsSync(JOBS_FILE)) {
    try {
      const raw = await fs.readFile(JOBS_FILE, "utf-8");
      const list = JSON.parse(raw) as JobRecord[];
      jobsMap.clear();
      for (const j of list) {
        jobsMap.set(j.id, j);
      }
      console.log(`[jobs] Loaded ${jobsMap.size} job(s) from ${JOBS_FILE}`);
    } catch (e) {
      console.error("[jobs] Failed to load jobs.json:", e);
    }
  }
}

async function persistJobs(): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    const list = Array.from(jobsMap.values()).sort(
      (a, b) => b.createdAt - a.createdAt
    );
    await fs.writeFile(JOBS_FILE, JSON.stringify(list, null, 2), "utf-8");
  } catch (e) {
    console.error("[jobs] Failed to write jobs.json:", e);
  }
}

export function getAllJobs(): JobRecord[] {
  return Array.from(jobsMap.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export function getJobById(id: string): JobRecord | null {
  return jobsMap.get(id) ?? null;
}

export async function createAndRegisterJob(
  requestBody: Record<string, unknown>
): Promise<JobRecord> {
  const modelName = String(requestBody.model || "unknown-model");
  const prompt = String(requestBody.prompt || "");

  // Submit upstream to OpenRouter POST /videos
  const upstreamRes = await submitVideoJob(requestBody);

  const now = Date.now();
  const job: JobRecord = {
    id: upstreamRes.id,
    model: modelName,
    prompt,
    status: (upstreamRes.status as JobRecord["status"]) || "pending",
    createdAt: now,
    updatedAt: now,
    request: requestBody,
    pollCount: 0,
  };

  if (upstreamRes.error) {
    job.status = "failed";
    job.error =
      typeof upstreamRes.error === "object"
        ? upstreamRes.error.message
        : String(upstreamRes.error);
  }

  jobsMap.set(job.id, job);
  await persistJobs();

  // If poller is not running, trigger a poll cycle immediately
  void pollSingleJob(job.id);

  return job;
}

export async function abandonJob(id: string): Promise<JobRecord | null> {
  const job = jobsMap.get(id);
  if (!job) return null;
  job.status = "abandoned";
  job.updatedAt = Date.now();
  await persistJobs();
  return job;
}

export async function deleteJob(id: string): Promise<boolean> {
  const existed = jobsMap.delete(id);
  if (existed) {
    await persistJobs();
  }
  return existed;
}

async function pollSingleJob(jobId: string): Promise<void> {
  const job = jobsMap.get(jobId);
  if (!job || job.status === "completed" || job.status === "failed" || job.status === "abandoned") {
    return;
  }

  job.pollCount = (job.pollCount || 0) + 1;
  job.lastPolledAt = Date.now();

  try {
    const res = await pollVideoJob(job.id);
    job.updatedAt = Date.now();

    if (res.status === "completed") {
      console.log(`[jobs] Job ${job.id} completed! Fetching media content...`);
      job.completedAt = Date.now();
      job.usage = res.usage;
      job.urls = res.urls;
      job.unsigned_urls = res.unsigned_urls;

      // Determine how many outputs to fetch
      const numOutputs = Math.max(
        1,
        res.unsigned_urls?.length ?? 0,
        res.urls?.length ?? 0
      );
      const videoBuffers: { buffer: Buffer; contentType?: string; index: number }[] = [];

      for (let i = 0; i < numOutputs; i++) {
        try {
          const content = await fetchVideoContent(job.id, i);
          videoBuffers.push({
            buffer: content.buffer,
            contentType: content.contentType,
            index: i,
          });
        } catch (err) {
          console.error(`[jobs] Failed to download content for job ${job.id} index ${i}:`, err);
        }
      }

      if (videoBuffers.length > 0) {
        const batch = await saveVideoBatch({
          jobId: job.id,
          request: job.request,
          videoBuffers,
          usage: res.usage,
          urls: res.urls,
          unsignedUrls: res.unsigned_urls,
          latencyMs: job.completedAt - job.createdAt,
          completedAt: new Date(job.completedAt).toISOString(),
        });
        if (batch) {
          job.localVideos = batch.videos;
          job.batchId = batch.id;
        }
      }

      // ONLY mark completed after local videos are saved!
      job.status = "completed";
      await persistJobs();
    } else if (res.status === "failed") {
      console.warn(`[jobs] Job ${job.id} failed:`, res.error);
      job.status = "failed";
      job.error =
        typeof res.error === "object"
          ? res.error?.message
          : typeof res.error === "string"
          ? res.error
          : "Generation failed";
      job.usage = res.usage;
      await persistJobs();
    } else if (res.status === "in_progress" || res.status === "pending") {
      job.status = res.status as JobRecord["status"];
      await persistJobs();
    }
  } catch (e) {
    console.warn(`[jobs] Polling error for job ${job.id}:`, (e as Error).message);
  }
}

async function runPollCycle(): Promise<void> {
  if (isPollingActive) return;
  isPollingActive = true;

  try {
    const now = Date.now();
    const activeJobs = Array.from(jobsMap.values()).filter(
      (j) => j.status === "pending" || j.status === "in_progress"
    );

    for (const job of activeJobs) {
      const ageMs = now - job.createdAt;
      const lastPoll = job.lastPolledAt ?? 0;
      const timeSinceLastPoll = now - lastPoll;

      // Backoff schedule:
      // < 3 min: poll every 5s
      // 3-10 min: poll every 15s
      // > 10 min: poll every 30s
      let requiredInterval = 5000;
      if (ageMs > 10 * 60 * 1000) {
        requiredInterval = 30000;
      } else if (ageMs > 3 * 60 * 1000) {
        requiredInterval = 15000;
      }

      if (timeSinceLastPoll >= requiredInterval) {
        await pollSingleJob(job.id);
      }
    }
  } finally {
    isPollingActive = false;
  }
}

export function startBackgroundPoller(): void {
  if (pollerTimer) return;
  // Run poller tick every 3 seconds
  pollerTimer = setInterval(() => {
    void runPollCycle();
  }, 3000);
  console.log("[jobs] Background poller initialized (tick interval 3s with progressive backoff)");
}

export function stopBackgroundPoller(): void {
  if (pollerTimer) {
    clearInterval(pollerTimer);
    pollerTimer = null;
  }
}
