import { useEffect, useRef, useState } from "react";
import { fmtUsd, type SavedVideoMeta } from "../api";
import { formatLabel } from "./shared";

export function VideoLightbox({
  video,
  title,
  model,
  request,
  usage,
  latencyMs,
  jobId,
  onClose,
  onUseFirstFrame,
}: {
  video: SavedVideoMeta | { url: string; mediaType?: string; filename?: string };
  title: string;
  model?: string;
  request?: Record<string, unknown>;
  usage?: {
    cost?: number;
    total_tokens?: number;
    prompt_tokens?: number;
    completion_tokens?: number;
  };
  latencyMs?: number;
  jobId?: string;
  onClose: () => void;
  onUseFirstFrame?: (dataUrl: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const [loop, setLoop] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = video.url;
    a.download =
      (video as SavedVideoMeta).filename ||
      `${model?.replace("/", "_") || "video"}_${Date.now()}.mp4`;
    a.click();
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + video.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  const handleExtractFirstFrame = () => {
    if (!videoRef.current || !onUseFirstFrame) return;
    try {
      const vid = videoRef.current;
      const canvas = document.createElement("canvas");
      canvas.width = vid.videoWidth || 1280;
      canvas.height = vid.videoHeight || 720;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/png");
        onUseFirstFrame(dataUrl);
      }
    } catch (e) {
      console.error("Failed to capture video frame:", e);
    }
  };

  return (
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal lightbox video-lightbox">
        <div className="lightbox-bar">
          <div className="lightbox-title-wrap">
            <h3 className="lightbox-title">{title}</h3>
            <span className="badge">{formatLabel(video.mediaType, (video as SavedVideoMeta).filename)}</span>
          </div>
          <div className="lightbox-actions" style={{ display: "flex", gap: 6 }}>
            {onUseFirstFrame && (
              <button
                type="button"
                className="icon-btn highlight-btn"
                title="Capture current video frame and push to Create tab"
                onClick={handleExtractFirstFrame}
              >
                ↳ Push Frame to Input
              </button>
            )}
            <button
              type="button"
              className={`icon-btn ${loop ? "highlight-btn" : ""}`}
              title="Toggle Loop"
              onClick={() => setLoop(!loop)}
            >
              🔁 Loop {loop ? "ON" : "OFF"}
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Copy Video URL"
              onClick={handleCopyUrl}
            >
              {copied ? "✓ Copied" : "⧉ Copy URL"}
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Download Video File"
              onClick={handleDownload}
            >
              ⬇ Download
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Close"
              onClick={onClose}
            >
              ✕
            </button>
          </div>
        </div>

        <div className="video-player-stage">
          <video
            ref={videoRef}
            src={video.url}
            controls
            preload="metadata"
            loop={loop}
            playsInline
            crossOrigin="anonymous"
            className="lightbox-video-element"
          />
        </div>

        <div className="lightbox-meta-panel">
          <div className="meta-stats-row">
            {model && (
              <div className="meta-stat-item">
                <span className="dim">Model:</span>
                <strong>{model}</strong>
              </div>
            )}
            {usage?.cost != null && (
              <div className="meta-stat-item">
                <span className="dim">Actual Cost:</span>
                <strong style={{ color: "var(--free)" }}>{fmtUsd(usage.cost)}</strong>
              </div>
            )}
            {latencyMs != null && (
              <div className="meta-stat-item">
                <span className="dim">Generation Time:</span>
                <span>{(latencyMs / 1000).toFixed(1)}s</span>
              </div>
            )}
            {jobId && (
              <div className="meta-stat-item">
                <span className="dim">Job ID:</span>
                <code>{jobId}</code>
              </div>
            )}
          </div>

          {request && (
            <details className="lightbox-meta" style={{ marginTop: 6 }}>
              <summary>View Request Parameters JSON</summary>
              <pre>{JSON.stringify(request, null, 2)}</pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
