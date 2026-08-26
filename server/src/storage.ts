import fs from "node:fs/promises";
import fsSync from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT_DIR = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
export const DATA_DIR = path.join(ROOT_DIR, "data");

export interface SavedVideoMeta {
  index: number;
  filename: string;
  mediaType: string;
  url: string;
  sizeBytes: number;
}

export interface VideoBatchMeta {
  id: string; // e.g. "2026-08-26/2026-08-26T12-30-05-446Z_alibaba-wan-3-0"
  dateFolder: string;
  filePrefix: string;
  jobId: string;
  createdAt: string;
  completedAt?: string;
  timestamp: number;
  model: string;
  request: Record<string, unknown>;
  response: {
    created?: number;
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

export function sniffVideoExtensionAndType(
  buf: Buffer,
  declaredMediaType?: string
): { ext: string; mediaType: string } {
  // WebM: 1A 45 DF A3
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { ext: "webm", mediaType: "video/webm" };
  }
  // MP4 / MOV: check for ftyp box at offset 4
  if (buf.length >= 8 && buf.toString("ascii", 4, 8) === "ftyp") {
    const brand = buf.toString("ascii", 8, 12).toLowerCase();
    if (brand.includes("qt")) {
      return { ext: "mov", mediaType: "video/quicktime" };
    }
    return { ext: "mp4", mediaType: "video/mp4" };
  }
  // QuickTime classic: moov / mdat
  if (buf.length >= 8 && (buf.toString("ascii", 4, 8) === "moov" || buf.toString("ascii", 4, 8) === "mdat")) {
    return { ext: "mov", mediaType: "video/quicktime" };
  }
  // GIF: GIF87a or GIF89a
  if (buf.length >= 4 && (buf.toString("ascii", 0, 4) === "GIF8" || buf.toString("ascii", 0, 3) === "GIF")) {
    return { ext: "gif", mediaType: "image/gif" };
  }

  if (declaredMediaType) {
    const map: Record<string, { ext: string; mediaType: string }> = {
      "video/mp4": { ext: "mp4", mediaType: "video/mp4" },
      "video/webm": { ext: "webm", mediaType: "video/webm" },
      "video/quicktime": { ext: "mov", mediaType: "video/quicktime" },
      "video/x-matroska": { ext: "mkv", mediaType: "video/x-matroska" },
      "image/gif": { ext: "gif", mediaType: "image/gif" },
    };
    if (map[declaredMediaType]) return map[declaredMediaType];
  }

  return { ext: "mp4", mediaType: "video/mp4" };
}

function sanitizeSlug(str: string): string {
  return str.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 50);
}

export async function saveVideoBatch(params: {
  jobId: string;
  request: Record<string, unknown>;
  videoBuffers: { buffer: Buffer; contentType?: string; index: number }[];
  usage?: VideoBatchMeta["response"]["usage"];
  urls?: string[];
  unsignedUrls?: string[];
  latencyMs?: number;
  completedAt?: string;
}): Promise<VideoBatchMeta | null> {
  if (!params.videoBuffers || params.videoBuffers.length === 0) return null;

  await fs.mkdir(DATA_DIR, { recursive: true });

  const now = new Date();
  const timestamp = now.getTime();
  const dateFolder = now.toISOString().slice(0, 10);
  const dateDir = path.join(DATA_DIR, dateFolder);
  await fs.mkdir(dateDir, { recursive: true });

  const timeIso = now.toISOString().replace(/[:.]/g, "-");
  const modelName = String(params.request.model || "unknown-model");
  const modelSlug = sanitizeSlug(modelName.replace(/\//g, "-"));
  const filePrefix = `${timeIso}_${modelSlug}`;

  const savedVideos: SavedVideoMeta[] = [];

  for (const item of params.videoBuffers) {
    const { ext, mediaType } = sniffVideoExtensionAndType(item.buffer, item.contentType);
    const filename =
      params.videoBuffers.length === 1
        ? `${filePrefix}.${ext}`
        : `${filePrefix}_${item.index}.${ext}`;
    const filePath = path.join(dateDir, filename);

    await fs.writeFile(filePath, item.buffer);

    savedVideos.push({
      index: item.index,
      filename,
      mediaType,
      url: `/api/gallery/${dateFolder}/${filename}`,
      sizeBytes: item.buffer.length,
    });
  }

  if (savedVideos.length === 0) {
    return null;
  }

  const meta: VideoBatchMeta = {
    id: `${dateFolder}/${filePrefix}`,
    dateFolder,
    filePrefix,
    jobId: params.jobId,
    createdAt: now.toISOString(),
    completedAt: params.completedAt || now.toISOString(),
    timestamp,
    model: modelName,
    request: params.request,
    response: {
      usage: params.usage,
      urls: params.urls,
      unsigned_urls: params.unsignedUrls,
      _latency_ms: params.latencyMs,
    },
    videos: savedVideos,
  };

  const jsonFilename = `${filePrefix}.json`;
  await fs.writeFile(
    path.join(dateDir, jsonFilename),
    JSON.stringify(meta, null, 2),
    "utf-8"
  );

  return meta;
}

export async function listBatches(): Promise<VideoBatchMeta[]> {
  await fs.mkdir(DATA_DIR, { recursive: true });
  const entries = await fs.readdir(DATA_DIR, { withFileTypes: true });
  const batches: VideoBatchMeta[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dateDir = path.join(DATA_DIR, entry.name);
    try {
      const files = await fs.readdir(dateDir);
      for (const file of files) {
        if (file.endsWith(".json")) {
          const jsonPath = path.join(dateDir, file);
          try {
            const raw = await fs.readFile(jsonPath, "utf-8");
            const parsed = JSON.parse(raw) as VideoBatchMeta;
            if (parsed.videos && parsed.videos.length > 0) {
              batches.push(parsed);
            }
          } catch {
            // Ignore corrupted json
          }
        }
      }
    } catch {
      // Ignore directory read error
    }
  }

  // Sort newest first
  batches.sort((a, b) => b.timestamp - a.timestamp);
  return batches;
}

export async function getBatch(batchId: string): Promise<VideoBatchMeta | null> {
  const parts = batchId.split("/");
  if (parts.length < 2) return null;
  const safeDate = path.basename(parts[0]);
  const safePrefix = path.basename(parts[1]);
  const metaPath = path.join(DATA_DIR, safeDate, `${safePrefix}.json`);
  try {
    const raw = await fs.readFile(metaPath, "utf-8");
    return JSON.parse(raw) as VideoBatchMeta;
  } catch {
    return null;
  }
}

export function getSafeFilePath(dateFolder: string, filename: string): string | null {
  const safeDate = path.basename(dateFolder);
  const safeFile = path.basename(filename);
  const fullPath = path.join(DATA_DIR, safeDate, safeFile);
  if (!fullPath.startsWith(DATA_DIR)) return null;
  if (!fsSync.existsSync(fullPath)) return null;
  return fullPath;
}

export async function deleteBatch(batchId: string): Promise<boolean> {
  const parts = batchId.split("/");
  if (parts.length < 2) return false;
  const safeDate = path.basename(parts[0]);
  const safePrefix = path.basename(parts[1]);
  const dateDir = path.join(DATA_DIR, safeDate);

  try {
    const jsonPath = path.join(dateDir, `${safePrefix}.json`);
    let meta: VideoBatchMeta | null = null;
    if (fsSync.existsSync(jsonPath)) {
      const raw = await fs.readFile(jsonPath, "utf-8");
      meta = JSON.parse(raw) as VideoBatchMeta;
      await fs.rm(jsonPath, { force: true });
    }

    if (meta?.videos) {
      for (const vid of meta.videos) {
        const vidPath = path.join(dateDir, path.basename(vid.filename));
        await fs.rm(vidPath, { force: true });
      }
    } else {
      const files = await fs.readdir(dateDir).catch(() => []);
      for (const f of files) {
        if (f.startsWith(safePrefix)) {
          await fs.rm(path.join(dateDir, f), { force: true });
        }
      }
    }

    const remaining = await fs.readdir(dateDir).catch(() => []);
    if (remaining.length === 0) {
      await fs.rm(dateDir, { recursive: true, force: true }).catch(() => {});
    }

    return true;
  } catch {
    return false;
  }
}
