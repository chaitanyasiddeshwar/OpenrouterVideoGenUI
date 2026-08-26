import { useEffect, useMemo, useState } from "react";
import { api, fmtUsd, type JobRecord, type VideoModel } from "../api";
import { estimateCost } from "../lib/estimate";
import { buildRequest, defaultForm, type FormState } from "../lib/form";
import { ModelPicker } from "./ModelPicker";
import { ParamForm } from "./ParamForm";
import { FramePicker, RefPicker } from "./RefPicker";
import { Badge, formatDurationRange } from "./shared";
import { VideoLightbox } from "./VideoLightbox";

export function CreateView({
  models,
  modelId,
  onSelectModel,
  form,
  setForm,
  activeJob,
  setActiveJob,
  onCreditsChanged,
  onViewJobsTab,
}: {
  models: VideoModel[];
  modelId: string | null;
  onSelectModel: (id: string) => void;
  form: FormState | null;
  setForm: (f: FormState | ((prev: FormState | null) => FormState)) => void;
  activeJob: JobRecord | null;
  setActiveJob: (job: JobRecord | null) => void;
  onCreditsChanged?: () => void;
  onViewJobsTab?: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoomedVideo, setZoomedVideo] = useState<{
    url: string;
    mediaType?: string;
    filename?: string;
  } | null>(null);

  const model = models.find((m) => m.id === modelId) ?? null;
  const activeForm = form ?? (model ? defaultForm(model) : null);

  // Sync state when model changes
  useEffect(() => {
    if (model) {
      setForm((prev) => defaultForm(model, prev));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model]);

  // Ctrl+V paste-to-prompt listener
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      )
        return;
      const text = e.clipboardData?.getData("text/plain")?.trim();
      const hasImage = Array.from(e.clipboardData?.items ?? []).some(
        (it) => it.kind === "file" && it.type.startsWith("image/")
      );
      if (!text || hasImage || !model) return;
      e.preventDefault();
      setForm((prev) => {
        const base = prev ?? defaultForm(model);
        const cur = base.prompt ?? "";
        return { ...base, prompt: cur ? `${cur} ${text}` : text };
      });
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [model, setForm]);

  // Sync active job on mount or id change if local videos missing
  useEffect(() => {
    if (
      activeJob?.id &&
      (!activeJob.localVideos || activeJob.localVideos.length === 0) &&
      activeJob.status !== "failed" &&
      activeJob.status !== "abandoned"
    ) {
      api.jobs
        .get(activeJob.id)
        .then((r) => {
          if (r.job) setActiveJob(r.job);
        })
        .catch(() => {});
    }
  }, [activeJob?.id, setActiveJob]);

  // Live polling for active job
  useEffect(() => {
    if (!activeJob) return;
    const isFinished =
      (activeJob.status === "completed" &&
        activeJob.localVideos &&
        activeJob.localVideos.length > 0) ||
      activeJob.status === "failed" ||
      activeJob.status === "abandoned";

    if (isFinished) return;

    const interval = setInterval(async () => {
      try {
        const res = await api.jobs.get(activeJob.id);
        setActiveJob(res.job);
        if (
          (res.job.status === "completed" &&
            res.job.localVideos &&
            res.job.localVideos.length > 0) ||
          res.job.status === "failed"
        ) {
          onCreditsChanged?.();
        }
      } catch {
        /* ignore network poll errors */
      }
    }, 2000);

    return () => clearInterval(interval);
  }, [activeJob, setActiveJob, onCreditsChanged]);

  const estimate = useMemo(() => {
    if (!model || !activeForm) return null;
    return estimateCost({
      skus: model.pricing_skus,
      duration: activeForm.duration,
      resolution: activeForm.resolution,
      aspectRatio: activeForm.aspect_ratio,
      generateAudio: activeForm.generate_audio,
      isImageToVideo: activeForm.frame_images.length > 0,
      refImageCount: activeForm.input_references.length,
    });
  }, [model, activeForm]);

  async function generate() {
    if (!activeForm || !modelId || !model) return;
    const body = buildRequest(activeForm, model);
    if (!body.prompt && (!body.frame_images || (body.frame_images as unknown[]).length === 0)) {
      setError("Please provide a prompt or input frame.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const resp = await api.generate({ model: modelId, ...body });
      setActiveJob(resp.job);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  const promptValue = activeForm?.prompt ?? "";
  const supportedFrames = model?.supported_frame_images ?? [];
  const hasFrames = (activeForm?.frame_images?.length ?? 0) > 0;

  const handlePushFrameToInput = (dataUrl: string) => {
    if (!activeForm || !model) return;
    if (supportedFrames.length > 0) {
      setForm({
        ...activeForm,
        frame_images: [{ frame_type: "first_frame", url: dataUrl }],
      });
    } else {
      setForm({
        ...activeForm,
        input_references: [...activeForm.input_references, dataUrl],
      });
    }
  };

  return (
    <div className="create-page">
      {/* ---- top bar: model selection + pricing ---- */}
      <div className="model-bar">
        <button
          type="button"
          className="model-selector"
          onClick={() => setPickerOpen(true)}
        >
          {model ? (
            <>
              <span className="ms-name">{model.name}</span>
              <span className="ms-caret">▾</span>
            </>
          ) : (
            <>
              <span className="dim">Select a Video Model…</span>
              <span className="ms-caret">▾</span>
            </>
          )}
        </button>
        {model && (
          <div className="model-meta">
            {model.isFree ? (
              <Badge text="FREE" kind="free" />
            ) : (
              <Badge text="PAID" kind="paid" />
            )}
            {model.fromUsdPerSec != null && !model.isFree && (
              <span
                className="badge"
                title="Lowest base rate per second for this model"
              >
                from {fmtUsd(model.fromUsdPerSec)}/s
              </span>
            )}
            {model.generate_audio && (
              <Badge
                text="Audio"
                kind="stream"
                title="Native audio generation supported"
              />
            )}
            {supportedFrames.length > 0 && (
              <Badge
                text={`i2v (${supportedFrames.join("/")})`}
                title="Image-to-Video frame guidance supported"
              />
            )}
            <span className="badge">
              durations: {formatDurationRange(model.supported_durations)}
            </span>
            <code className="dim detail-slug">{model.id}</code>
          </div>
        )}
        <div className="spacer" />
        {estimate && (
          <div
            className="est-inline"
            title={estimate.breakdown.join(" · ")}
          >
            estimated cost:{" "}
            <strong>
              {estimate.isApprox ? "≈ " : ""}
              {fmtUsd(estimate.min)}
            </strong>
          </div>
        )}
      </div>

      {/* ---- left column: parameter settings ---- */}
      <aside className="settings-rail panel-box">
        {activeForm && model ? (
          <>
            <ParamForm model={model} value={activeForm} onChange={setForm} />

            <div className="estimate">
              <span className="field-label">Estimated Cost Breakdown</span>
              {estimate ? (
                <>
                  <div className="est-value">
                    {estimate.isApprox ? "≈ " : ""}
                    {fmtUsd(estimate.min)}
                  </div>
                  {estimate.breakdown.map((line, i) => (
                    <div key={i} className="hint" style={{ fontSize: 11 }}>
                      {line}
                    </div>
                  ))}
                  <div className="hint dim" style={{ marginTop: 4 }}>
                    Actual billing settles on job completion.
                  </div>
                </>
              ) : (
                <span className="dim">Pricing rates unavailable</span>
              )}
            </div>
          </>
        ) : (
          <p className="dim">Select a model to configure parameters.</p>
        )}
      </aside>

      {/* ---- right column: prompt & workspace panels ---- */}
      <section className="right-col">
        {/* prompt row */}
        <div className="prompt-row">
          <textarea
            className="prompt-input"
            rows={3}
            placeholder={
              supportedFrames.length > 0
                ? "Describe the video scene, action, motion dynamics and camera work…"
                : "Describe the video scene to generate from text…"
            }
            value={promptValue}
            disabled={!activeForm}
            onChange={(e) =>
              setForm({
                ...(activeForm ?? defaultForm(model!)),
                prompt: e.target.value,
              })
            }
            onKeyDown={(e) => {
              if (
                (e.ctrlKey || e.metaKey) &&
                e.key === "Enter" &&
                !submitting &&
                promptValue.trim()
              ) {
                void generate();
              }
            }}
          />
          <div className="prompt-actions">
            <button
              type="button"
              className="generate-btn"
              disabled={!activeForm || submitting}
              title="Ctrl+Enter to submit generation"
              onClick={generate}
            >
              {submitting
                ? "Submitting…"
                : activeJob && (activeJob.status === "pending" || activeJob.status === "in_progress")
                ? "Submit Another Job"
                : "Generate Video"}
            </button>
          </div>
        </div>
        {error && (
          <pre className="error-box" style={{ margin: "4px 0 0" }}>
            {error}
          </pre>
        )}

        {/* bottom row: input images & output video preview */}
        <div className="bottom-row">
          {/* Left panel: Image Inputs (Frame Images / Style References) */}
          <div className="panel-box io-panel">
            <h3 className="panel-title">
              Visual Inputs{" "}
              <span className="dim">
                ({supportedFrames.length > 0 ? "Frame Control & References" : "References"})
              </span>
            </h3>

            {supportedFrames.length > 0 && (
              <FramePicker
                supportedFrames={supportedFrames}
                value={activeForm?.frame_images ?? []}
                onChange={(frames) =>
                  setForm({ ...(activeForm ?? defaultForm(model!)), frame_images: frames })
                }
              />
            )}

            <div style={{ marginTop: supportedFrames.length > 0 ? 16 : 0 }}>
              {hasFrames && (
                <div
                  className="badge"
                  style={{
                    marginBottom: 6,
                    color: "var(--dim)",
                    borderColor: "var(--border)",
                  }}
                >
                  ℹ️ Style references are ignored when Frame images are set
                </div>
              )}
              <RefPicker
                value={activeForm?.input_references ?? []}
                disabled={hasFrames}
                onChange={(refs) =>
                  setForm({
                    ...(activeForm ?? defaultForm(model!)),
                    input_references: refs,
                  })
                }
              />
            </div>
          </div>

          {/* Right panel: Live Output / Active Job */}
          <div className="panel-box io-panel output-panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: 10,
              }}
            >
              <h3 className="panel-title" style={{ margin: 0 }}>
                Latest Output
              </h3>
              {onViewJobsTab && (
                <button
                  type="button"
                  className="icon-btn highlight-btn"
                  onClick={onViewJobsTab}
                >
                  View All Jobs →
                </button>
              )}
            </div>

            {activeJob ? (
              <ActiveJobOutputView
                job={activeJob}
                onPlay={(vid) =>
                  setZoomedVideo({
                    url: vid.url,
                    mediaType: vid.mediaType,
                    filename: vid.filename,
                  })
                }
                onPushFrame={handlePushFrameToInput}
                onRefresh={() => {
                  if (activeJob?.id) {
                    api.jobs
                      .get(activeJob.id)
                      .then((r) => {
                        if (r.job) setActiveJob(r.job);
                      })
                      .catch(() => {});
                  }
                }}
              />
            ) : (
              <div className="gallery-empty" style={{ padding: "40px 10px" }}>
                <h3>No video generated yet</h3>
                <p className="dim">
                  Configure your model parameters, write a prompt, and click Generate to start.
                </p>
              </div>
            )}
          </div>
        </div>
      </section>

      {pickerOpen && (
        <ModelPicker
          models={models}
          currentId={modelId}
          onPick={onSelectModel}
          onClose={() => setPickerOpen(false)}
        />
      )}

      {zoomedVideo && (
        <VideoLightbox
          video={zoomedVideo}
          title={`${activeJob?.model || "Video"} · ${zoomedVideo.filename || "output"}`}
          model={activeJob?.model}
          request={activeJob?.request}
          usage={activeJob?.usage}
          latencyMs={
            activeJob?.completedAt
              ? activeJob.completedAt - activeJob.createdAt
              : undefined
          }
          jobId={activeJob?.id}
          onClose={() => setZoomedVideo(null)}
          onUseFirstFrame={handlePushFrameToInput}
        />
      )}
    </div>
  );
}

function ActiveJobOutputView({
  job,
  onPlay,
  onPushFrame: _onPushFrame,
  onRefresh,
}: {
  job: JobRecord;
  onPlay: (video: NonNullable<JobRecord["localVideos"]>[number]) => void;
  onPushFrame?: (url: string) => void;
  onRefresh?: () => void;
}) {
  const [elapsed, setElapsed] = useState(
    Math.round((Date.now() - job.createdAt) / 1000)
  );

  const hasLocalVideos = Boolean(job.localVideos && job.localVideos.length > 0);
  const isRunning = job.status === "pending" || job.status === "in_progress";
  const isDownloading = job.status === "completed" && !hasLocalVideos;

  useEffect(() => {
    if (!isRunning && !isDownloading) return;
    const t = setInterval(() => {
      setElapsed(Math.round((Date.now() - job.createdAt) / 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [isRunning, isDownloading, job.createdAt]);

  return (
    <div
      className="active-job-container"
      style={{
        display: "flex",
        flexDirection: "column",
        flex: 1,
        minHeight: 0,
        gap: 12,
      }}
    >
      <div
        className="results-meta"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          padding: "8px 12px",
          background: "var(--panel2)",
          borderRadius: 8,
          fontSize: 12.5,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontWeight: 600 }}>{job.model}</span>
          <code className="dim" style={{ fontSize: 11 }}>
            job: {job.id.slice(0, 10)}…
          </code>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {(isRunning || isDownloading) && <span className="spinner" />}
          <span className="dim">
            {job.completedAt
              ? `${((job.completedAt - job.createdAt) / 1000).toFixed(1)}s`
              : `${elapsed}s elapsed`}
          </span>
          {job.usage?.cost != null && (
            <span style={{ color: "var(--free)", fontWeight: 600 }}>
              cost: {fmtUsd(job.usage.cost)}
            </span>
          )}
          {onRefresh && (
            <button
              type="button"
              className="icon-btn"
              title="Refresh job status"
              onClick={onRefresh}
            >
              ↻
            </button>
          )}
        </div>
      </div>

      {isRunning && (
        <div
          className="generating-note"
          style={{
            flexDirection: "column",
            alignItems: "center",
            padding: 24,
            gap: 12,
            background: "rgba(79,140,255,0.06)",
            borderRadius: 12,
            border: "1px dashed var(--accent)",
          }}
        >
          <span
            className="spinner"
            style={{ width: 28, height: 28, borderWidth: 3 }}
          />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
              Generating video on OpenRouter…
            </div>
            <div className="dim" style={{ fontSize: 13 }}>
              Status: <strong style={{ color: "var(--accent)" }}>{job.status}</strong> · {elapsed}s elapsed
            </div>
            <div className="dim" style={{ fontSize: 12, marginTop: 6 }}>
              Videos usually take 30s to a few minutes depending on resolution and duration.
            </div>
          </div>
        </div>
      )}

      {isDownloading && (
        <div
          className="generating-note"
          style={{
            flexDirection: "column",
            alignItems: "center",
            padding: 20,
            gap: 10,
            background: "rgba(47,191,113,0.06)",
            borderRadius: 12,
            border: "1px dashed var(--free)",
          }}
        >
          <span
            className="spinner"
            style={{ width: 24, height: 24, borderWidth: 3, borderColor: "var(--free)", borderTopColor: "transparent" }}
          />
          <div style={{ textAlign: "center" }}>
            <div style={{ fontWeight: 600, fontSize: 14, color: "var(--free)" }}>
              Generation complete! Downloading video media…
            </div>
            <div className="dim" style={{ fontSize: 12, marginTop: 4 }}>
              Saving full resolution video to your local data gallery.
            </div>
          </div>
        </div>
      )}

      {job.error && (
        <div className="error-box" style={{ fontSize: 13 }}>
          {job.error}
        </div>
      )}

      {hasLocalVideos && (
        <div
          className="video-output-main"
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minHeight: 0,
            gap: 8,
          }}
        >
          {job.localVideos!.map((vid) => (
            <div
              key={vid.url}
              style={{
                position: "relative",
                display: "flex",
                flexDirection: "column",
                borderRadius: 10,
                overflow: "hidden",
                border: "1px solid var(--border)",
                background: "#000",
                flex: 1,
                minHeight: 280,
              }}
            >
              <video
                key={vid.url}
                src={vid.url}
                controls
                preload="metadata"
                playsInline
                style={{
                  width: "100%",
                  height: "100%",
                  maxHeight: "calc(100vh - 420px)",
                  objectFit: "contain",
                  display: "block",
                }}
              />
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "8px 12px",
                  background: "var(--panel)",
                  borderTop: "1px solid var(--border)",
                }}
              >
                <span className="dim" style={{ fontSize: 12 }}>
                  {vid.filename} ({(vid.sizeBytes / (1024 * 1024)).toFixed(2)} MB)
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="icon-btn highlight-btn"
                    title="Push frame to input"
                    onClick={() => onPlay(vid)}
                  >
                    ⤢ Fullscreen / Frame Push
                  </button>
                  <a
                    href={vid.url}
                    download={vid.filename}
                    className="icon-btn"
                    style={{ textDecoration: "none" }}
                  >
                    ⬇ Download
                  </a>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
