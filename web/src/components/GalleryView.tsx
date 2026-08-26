import { useEffect, useMemo, useState } from "react";
import { api, fmtUsd, type BatchMeta, type SavedVideoMeta } from "../api";
import { VideoLightbox } from "./VideoLightbox";

export function GalleryView({
  isActive,
  onRemix,
  onPushFrame,
}: {
  isActive: boolean;
  onRemix?: (batch: BatchMeta) => void;
  onPushFrame?: (url: string) => void;
}) {
  const [batches, setBatches] = useState<BatchMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedBatch, setSelectedBatch] = useState<{
    batch: BatchMeta;
    video: SavedVideoMeta;
  } | null>(null);

  const fetchGallery = async () => {
    try {
      setLoading(true);
      const res = await api.gallery.list();
      setBatches(res.batches);
    } catch (e) {
      console.error("Failed to load gallery:", e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isActive) {
      fetchGallery();
    }
  }, [isActive]);

  const [modelFilter, setModelFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "cost-desc" | "cost-asc" | "duration-desc">("newest");

  const distinctModels = useMemo(() => {
    return Array.from(new Set(batches.map((b) => b.model).filter(Boolean))).sort();
  }, [batches]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = batches.filter((b) => {
      if (modelFilter !== "all" && b.model !== modelFilter) return false;
      if (!q) return true;
      const prompt = String(b.request?.prompt || "").toLowerCase();
      const model = String(b.model || "").toLowerCase();
      return prompt.includes(q) || model.includes(q);
    });

    return list.sort((a, b) => {
      switch (sortBy) {
        case "oldest":
          return a.timestamp - b.timestamp;
        case "cost-desc":
          return (b.response?.usage?.cost ?? 0) - (a.response?.usage?.cost ?? 0);
        case "cost-asc":
          return (a.response?.usage?.cost ?? 0) - (b.response?.usage?.cost ?? 0);
        case "duration-desc":
          return Number(b.request?.duration ?? 0) - Number(a.request?.duration ?? 0);
        case "newest":
        default:
          return b.timestamp - a.timestamp;
      }
    });
  }, [batches, search, modelFilter, sortBy]);

  const handleDelete = async (batchId: string) => {
    if (!confirm("Are you sure you want to delete this video generation?")) return;
    try {
      await api.gallery.deleteBatch(batchId);
      await fetchGallery();
    } catch (e) {
      alert(`Could not delete batch: ${(e as Error).message}`);
    }
  };

  return (
    <div className="gallery-page">
      <div className="gallery-header panel-box">
        <div className="gallery-search-wrap">
          <input
            className="search gallery-search"
            placeholder="Search saved videos by prompt or model…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button
              type="button"
              className="gallery-clear-search"
              onClick={() => setSearch("")}
            >
              ✕
            </button>
          )}
        </div>

        <div className="gallery-filters" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {distinctModels.length > 1 && (
            <select
              className="inline-select"
              style={{ width: "auto", fontSize: 12, padding: "5px 8px" }}
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
            >
              <option value="all">All Models ({distinctModels.length})</option>
              {distinctModels.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          )}

          <select
            className="inline-select"
            style={{ width: "auto", fontSize: 12, padding: "5px 8px" }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
          >
            <option value="newest">Newest First</option>
            <option value="oldest">Oldest First</option>
            <option value="cost-desc">Highest Cost</option>
            <option value="cost-asc">Lowest Cost</option>
            <option value="duration-desc">Longest Duration</option>
          </select>

          <div className="gallery-stats">
            <span className="dim" style={{ fontSize: 12.5 }}>
              {filtered.length} video{filtered.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              className="refresh-btn"
              onClick={fetchGallery}
            >
              ↻ Refresh
            </button>
          </div>
        </div>
      </div>

      <div className="gallery-content">
        {filtered.length === 0 && !loading && (
          <div className="gallery-empty">
            <h3>No saved videos found</h3>
            <p className="dim">
              Completed video generations will automatically be saved and displayed here.
            </p>
          </div>
        )}

        <div className="gallery-grid">
          {filtered.map((batch) =>
            batch.videos.map((vid) => (
              <div
                key={`${batch.id}-${vid.index}`}
                className="gallery-card"
                onClick={() => setSelectedBatch({ batch, video: vid })}
              >
                <div className="gallery-card-thumb-wrap">
                  <video
                    src={vid.url}
                    muted
                    preload="metadata"
                    className="gallery-card-img"
                  />
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(0,0,0,0.2)",
                      pointerEvents: "none",
                    }}
                  >
                    <span
                      style={{
                        fontSize: 34,
                        color: "#fff",
                        textShadow: "0 2px 10px rgba(0,0,0,0.8)",
                      }}
                    >
                      ▶
                    </span>
                  </div>
                  <div className="gallery-card-overlay">
                    <div className="gallery-card-actions-top">
                      {batch.response?.usage?.cost != null && (
                        <span className="badge" style={{ background: "rgba(0,0,0,0.7)" }}>
                          {fmtUsd(batch.response.usage.cost)}
                        </span>
                      )}
                      {batch.request?.duration != null && (
                        <span className="badge" style={{ background: "rgba(0,0,0,0.7)" }}>
                          {String(batch.request.duration)}s
                        </span>
                      )}
                    </div>
                    <div className="gallery-card-actions-bottom">
                      {onRemix && (
                        <button
                          type="button"
                          className="icon-btn remix-btn"
                          title="Remix: load settings into Create tab"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemix(batch);
                          }}
                        >
                          ↺ Remix
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn delete-btn"
                        title="Delete video"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(batch.id);
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                </div>

                <div className="gallery-card-caption">
                  <div className="gallery-card-head">
                    <span className="gallery-card-model">{batch.model}</span>
                    <span className="gallery-card-cost">
                      {batch.response?.usage?.cost != null
                        ? fmtUsd(batch.response.usage.cost)
                        : ""}
                    </span>
                  </div>
                  <p className="gallery-card-prompt">
                    {String(batch.request?.prompt || "No text prompt")}
                  </p>
                  <div className="gallery-card-footer">
                    <span>{new Date(batch.timestamp).toLocaleDateString()}</span>
                    <span>{vid.filename}</span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {selectedBatch && (
        <VideoLightbox
          video={selectedBatch.video}
          title={`${selectedBatch.batch.model} · ${new Date(
            selectedBatch.batch.timestamp
          ).toLocaleString()}`}
          model={selectedBatch.batch.model}
          request={selectedBatch.batch.request}
          usage={selectedBatch.batch.response?.usage}
          latencyMs={selectedBatch.batch.response?._latency_ms}
          jobId={selectedBatch.batch.jobId}
          onClose={() => setSelectedBatch(null)}
          onUseFirstFrame={onPushFrame}
        />
      )}
    </div>
  );
}
