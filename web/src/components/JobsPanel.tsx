import { useEffect, useState } from "react";
import { api, fmtUsd, type JobRecord, type SavedVideoMeta } from "../api";
import { Badge } from "./shared";
import { VideoLightbox } from "./VideoLightbox";

export function JobsPanel({
  onRemix,
  onPushFrame,
}: {
  onRemix?: (job: JobRecord) => void;
  onPushFrame?: (url: string) => void;
}) {
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeVideo, setActiveVideo] = useState<{
    job: JobRecord;
    video: SavedVideoMeta;
  } | null>(null);

  const fetchJobs = async () => {
    try {
      const res = await api.jobs.list();
      setJobs(res.jobs);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => {
    setLoading(true);
    fetchJobs().finally(() => setLoading(false));

    // Poll every 3 seconds for active jobs
    const timer = setInterval(() => {
      fetchJobs();
    }, 3000);

    return () => clearInterval(timer);
  }, []);

  const handleAbandon = async (id: string) => {
    try {
      await api.jobs.abandon(id);
      await fetchJobs();
    } catch (e) {
      alert(`Could not abandon job: ${(e as Error).message}`);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this job record?")) return;
    try {
      await api.jobs.delete(id);
      await fetchJobs();
    } catch (e) {
      alert(`Could not delete job: ${(e as Error).message}`);
    }
  };

  return (
    <div className="jobs-page panel-box" style={{ margin: 12, padding: 16, flex: 1, overflowY: "auto" }}>
      <div className="jobs-header" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Generation Jobs</h2>
          <p className="dim" style={{ margin: "4px 0 0", fontSize: 12.5 }}>
            Jobs run server-side and keep progressing even if you close this tab.
          </p>
        </div>
        <button
          type="button"
          className="refresh-btn"
          onClick={() => {
            setLoading(true);
            fetchJobs().finally(() => setLoading(false));
          }}
        >
          ↻ Refresh
        </button>
      </div>

      {error && <div className="error-box" style={{ marginBottom: 14 }}>{error}</div>}

      {jobs.length === 0 && !loading && (
        <div className="gallery-empty">
          <h3>No jobs submitted yet</h3>
          <p className="dim">
            Submitted generation tasks will appear here with real-time status and live progress tracking.
          </p>
        </div>
      )}

      <div className="jobs-list" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {jobs.map((j) => (
          <JobRow
            key={j.id}
            job={j}
            onPlay={(vid) => setActiveVideo({ job: j, video: vid })}
            onAbandon={() => handleAbandon(j.id)}
            onDelete={() => handleDelete(j.id)}
            onRemix={onRemix ? () => onRemix(j) : undefined}
          />
        ))}
      </div>

      {activeVideo && (
        <VideoLightbox
          video={activeVideo.video}
          title={`${activeVideo.job.model} · Job ${activeVideo.job.id.slice(0, 8)}…`}
          model={activeVideo.job.model}
          request={activeVideo.job.request}
          usage={activeVideo.job.usage}
          latencyMs={
            activeVideo.job.completedAt
              ? activeVideo.job.completedAt - activeVideo.job.createdAt
              : undefined
          }
          jobId={activeVideo.job.id}
          onClose={() => setActiveVideo(null)}
          onUseFirstFrame={onPushFrame}
        />
      )}
    </div>
  );
}

function JobRow({
  job,
  onPlay,
  onAbandon,
  onDelete,
  onRemix,
}: {
  job: JobRecord;
  onPlay: (video: NonNullable<JobRecord["localVideos"]>[number]) => void;
  onAbandon: () => void;
  onDelete: () => void;
  onRemix?: () => void;
}) {
  const [elapsed, setElapsed] = useState(
    Math.round((Date.now() - job.createdAt) / 1000)
  );

  const isRunning = job.status === "pending" || job.status === "in_progress";

  useEffect(() => {
    if (!isRunning) return;
    const t = setInterval(() => {
      setElapsed(Math.round((Date.now() - job.createdAt) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [isRunning, job.createdAt]);

  const statusBadge = () => {
    switch (job.status) {
      case "completed":
        return <Badge text="COMPLETED" kind="free" />;
      case "in_progress":
        return <Badge text="IN PROGRESS" kind="stream" />;
      case "pending":
        return <Badge text="QUEUED" kind="paid" />;
      case "failed":
        return <Badge text="FAILED" kind="error" />;
      case "abandoned":
        return <Badge text="ABANDONED" kind="default" />;
    }
  };

  const totalTime = job.completedAt
    ? ((job.completedAt - job.createdAt) / 1000).toFixed(1) + "s"
    : `${elapsed}s elapsed`;

  return (
    <div
      className="job-card panel-box"
      style={{
        padding: 14,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        background: "var(--panel2)",
      }}
    >
      <div
        className="job-card-top"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {statusBadge()}
          <span style={{ fontWeight: 600 }}>{job.model}</span>
          <code className="dim" style={{ fontSize: 11 }}>
            ID: {job.id}
          </code>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 12 }}>
          {isRunning && <span className="spinner" />}
          <span className="dim">{totalTime}</span>
          {job.usage?.cost != null && (
            <span style={{ color: "var(--free)", fontWeight: 600 }}>
              {fmtUsd(job.usage.cost)}
            </span>
          )}
          {onRemix && (
            <button
              type="button"
              className="icon-btn remix-btn"
              title="Remix: load settings back into Create tab"
              onClick={onRemix}
            >
              ↺ Remix
            </button>
          )}
          {isRunning && (
            <button
              type="button"
              className="icon-btn"
              title="Abandon tracking (local only)"
              onClick={onAbandon}
            >
              Stop tracking
            </button>
          )}
          <button
            type="button"
            className="icon-btn delete-btn"
            title="Delete record"
            onClick={onDelete}
          >
            ✕
          </button>
        </div>
      </div>

      <p style={{ margin: 0, fontSize: 13, lineHeight: 1.45, color: "var(--text)" }}>
        {job.prompt || <span className="dim">(No text prompt)</span>}
      </p>

      {job.error && (
        <div className="error-box" style={{ fontSize: 12 }}>
          {job.error}
        </div>
      )}

      {job.localVideos && job.localVideos.length > 0 && (
        <div
          className="job-videos-preview"
          style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}
        >
          {job.localVideos.map((vid) => (
            <div
              key={vid.index}
              style={{
                position: "relative",
                width: 180,
                borderRadius: 8,
                overflow: "hidden",
                border: "1px solid var(--border)",
                background: "#000",
                cursor: "pointer",
              }}
              onClick={() => onPlay(vid)}
            >
              <video
                src={vid.url}
                muted
                preload="metadata"
                style={{ width: "100%", height: 110, objectFit: "cover", display: "block" }}
              />
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: "rgba(0,0,0,0.25)",
                  pointerEvents: "none",
                }}
              >
                <span style={{ fontSize: 28, color: "#fff", textShadow: "0 2px 8px rgba(0,0,0,0.8)" }}>
                  ▶
                </span>
              </div>
              <div
                style={{
                  padding: "4px 6px",
                  fontSize: 11,
                  background: "var(--panel)",
                  display: "flex",
                  justifyContent: "space-between",
                }}
              >
                <span className="dim">Video #{vid.index + 1}</span>
                <span style={{ color: "var(--accent)" }}>▶ Play</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
