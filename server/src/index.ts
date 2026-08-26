import express from "express";
import dotenv from "dotenv";

// .env lives at the repository root (one level up from server/)
dotenv.config({
  path: new URL("../../.env", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"),
});

import { cached } from "./cache.js";
import {
  fetchCredits,
  fetchGeneralVideoModels,
  fetchKeyInfo,
  fetchVideoModels,
  type GeneralModel,
  type RawVideoModel,
} from "./openrouter.js";
import {
  abandonJob,
  createAndRegisterJob,
  deleteJob,
  getAllJobs,
  getJobById,
  initJobs,
  startBackgroundPoller,
} from "./jobs.js";
import {
  deleteBatch,
  getSafeFilePath,
  listBatches,
} from "./storage.js";

const PORT = Number(process.env.PORT ?? 8790);
const TTL = 10 * 60 * 1000; // 10 min discovery cache

const app = express();
app.use(express.json({ limit: "64mb" }));

// Initialize persistent jobs store and background poller
await initJobs();
startBackgroundPoller();

// ---------- Status ----------

app.get("/api/status", (_req, res) => {
  res.json({
    ok: true,
    keyLoaded: Boolean(process.env.OPENROUTER_API_KEY),
    server: "openrouter-video-gen-ui",
    time: new Date().toISOString(),
  });
});

// ---------- Account & Credits ----------

app.get("/api/account", async (req, res) => {
  try {
    const fresh = req.query.fresh === "1";
    const [keyInfo, credits] = await Promise.all([
      cached("key", TTL, fetchKeyInfo),
      fresh ? fetchCredits() : cached("credits", 30_000, fetchCredits),
    ]);

    res.json({
      label: keyInfo.data.label,
      usage: keyInfo.data.usage ?? null,
      limit: keyInfo.data.limit ?? null,
      isFreeTier: keyInfo.data.is_free_tier ?? false,
      totalCredits: credits.data.total_credits ?? null,
      totalUsage: credits.data.total_usage ?? null,
      remainingCredits:
        credits.data.total_credits != null && credits.data.total_usage != null
          ? Number((credits.data.total_credits - credits.data.total_usage).toFixed(4))
          : null,
    });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// ---------- Video Models Discovery ----------

export interface VideoModelItem extends RawVideoModel {
  isFree: boolean;
  fromUsdPerSec: number | null;
  architecture?: GeneralModel["architecture"];
}

function parseMinPerSecRate(skus: Record<string, string> | null | undefined): number | null {
  if (!skus || Object.keys(skus).length === 0) return null;
  let minRate: number | null = null;

  for (const [key, rawVal] of Object.entries(skus)) {
    const val = parseFloat(rawVal);
    if (!isFinite(val) || val <= 0) continue;

    let rate: number | null = null;
    if (key.startsWith("duration_seconds") || key.includes("_duration_seconds")) {
      rate = val;
    } else if (
      key.startsWith("cents_per_second_output") ||
      key.startsWith("cents_per_video_output_second")
    ) {
      rate = val / 100;
    } else if (key.startsWith("cents_per_megapixel_second")) {
      // 720p is ~0.92 MP
      rate = (val / 100) * 0.92;
    } else if (key.startsWith("video_tokens")) {
      // Estimate ~22000 tokens/sec for base 720p
      rate = val * 22000;
    }

    if (rate != null) {
      if (minRate == null || rate < minRate) {
        minRate = rate;
      }
    }
  }

  return minRate;
}

async function loadMergedVideoModels(): Promise<VideoModelItem[]> {
  const [vidRes, genRes] = await Promise.all([
    cached("video-models", TTL, fetchVideoModels),
    cached("general-video-models", TTL, fetchGeneralVideoModels).catch(() => ({ data: [] })),
  ]);

  const genById = new Map<string, GeneralModel>(
    genRes.data.map((m) => [m.id, m])
  );

  return vidRes.data.map((m) => {
    const gen = genById.get(m.id);
    const skus = m.pricing_skus ?? {};
    const skuVals = Object.values(skus).map((v) => parseFloat(v));

    let isFree = m.id.endsWith(":free");
    if (!isFree && skuVals.length > 0) {
      isFree = skuVals.every((v) => isFinite(v) && v === 0);
    }

    const fromUsdPerSec = parseMinPerSecRate(skus);

    return {
      ...m,
      description: m.description || gen?.description || "",
      architecture: gen?.architecture || {
        input_modalities: m.supported_frame_images?.length
          ? ["text", "image"]
          : ["text"],
        output_modalities: ["video"],
      },
      isFree,
      fromUsdPerSec,
    };
  });
}

app.get("/api/models", async (_req, res) => {
  try {
    res.json({ data: await cached("merged-video-models", TTL, loadMergedVideoModels) });
  } catch (e) {
    res.status(502).json({ error: (e as Error).message });
  }
});

// ---------- Job Submission & Management ----------

app.post("/api/generate", async (req, res) => {
  try {
    const job = await createAndRegisterJob(req.body ?? {});
    // Return 202 Accepted with job descriptor
    res.status(202).json({ ok: true, job });
  } catch (e) {
    const status = (e as Error & { status?: number }).status ?? 400;
    res.status(status).json({ error: (e as Error).message });
  }
});

app.post("/api/jobs", async (req, res) => {
  try {
    const job = await createAndRegisterJob(req.body ?? {});
    res.status(202).json({ ok: true, job });
  } catch (e) {
    const status = (e as Error & { status?: number }).status ?? 400;
    res.status(status).json({ error: (e as Error).message });
  }
});

app.get("/api/jobs", (_req, res) => {
  res.json({ jobs: getAllJobs() });
});

app.get("/api/jobs/:id", (req, res) => {
  const job = getJobById(req.params.id);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  res.json({ job });
});

app.post("/api/jobs/:id/abandon", async (req, res) => {
  const job = await abandonJob(req.params.id);
  if (!job) {
    res.status(404).json({ error: "Job not found" });
    return;
  }
  res.json({ ok: true, job });
});

app.delete("/api/jobs/:id", async (req, res) => {
  const ok = await deleteJob(req.params.id);
  res.json({ ok });
});

// ---------- Gallery & Media Serving ----------

app.get("/api/gallery", async (_req, res) => {
  try {
    const batches = await listBatches();
    res.json({ batches });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

app.get("/api/gallery/:dateFolder/:file", (req, res) => {
  const filePath = getSafeFilePath(req.params.dateFolder, req.params.file);
  if (!filePath) {
    res.status(404).json({ error: "Media file not found" });
    return;
  }
  res.sendFile(filePath);
});

app.delete("/api/gallery/:dateFolder/:filePrefix", async (req, res) => {
  try {
    const batchId = `${req.params.dateFolder}/${req.params.filePrefix}`;
    const ok = await deleteBatch(batchId);
    res.json({ ok });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

app.listen(PORT, "127.0.0.1", () => {
  console.log(`OpenRouter Video Gen API server listening on http://127.0.0.1:${PORT}`);
});
