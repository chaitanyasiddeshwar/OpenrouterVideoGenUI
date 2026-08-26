import { useEffect, useState } from "react";
import {
  api,
  fmtUsd,
  type AccountInfo,
  type BatchMeta,
  type JobRecord,
  type VideoModel,
} from "./api";
import { CreateView } from "./components/CreateView";
import { GalleryView } from "./components/GalleryView";
import { JobsPanel } from "./components/JobsPanel";
import { ModelsBrowser } from "./components/ModelsBrowser";
import { defaultForm, type FormState, type FrameImageItem } from "./lib/form";
import { sortModels } from "./lib/sort";

type Tab = "create" | "jobs" | "gallery" | "models";
const LAST_MODEL_KEY = "orvg.lastModel";

export default function App() {
  const [tab, setTab] = useState<Tab>("create");
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [models, setModels] = useState<VideoModel[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Persistent CreateView state across tabs
  const [createModelId, setCreateModelId] = useState<string | null>(
    () => localStorage.getItem(LAST_MODEL_KEY)
  );
  const [form, setForm] = useState<FormState | null>(null);
  const [activeJob, setActiveJob] = useState<JobRecord | null>(null);

  useEffect(() => {
    api
      .account()
      .then(setAccount)
      .catch((e) => setError(String(e.message ?? e)));

    api
      .models()
      .then((r) => setModels(r.data))
      .catch((e) => setError(e.message));
  }, []);

  // Default to cheapest model if none selected
  useEffect(() => {
    if (models.length > 0) {
      const saved = localStorage.getItem(LAST_MODEL_KEY);
      if (!saved || !models.some((m) => m.id === saved)) {
        const cheapest = sortModels(models, "price-asc")[0] ?? models[0];
        if (cheapest) {
          selectCreateModel(cheapest.id);
        }
      }
    }
  }, [models]);

  function selectCreateModel(id: string) {
    localStorage.setItem(LAST_MODEL_KEY, id);
    setCreateModelId(id);
  }

  function refreshAccount() {
    api
      .account(true)
      .then(setAccount)
      .catch(() => {});
  }

  function useModelFromBrowser(id: string) {
    selectCreateModel(id);
    setTab("create");
  }

  function handleRemix(batchOrJob: BatchMeta | JobRecord) {
    const req = batchOrJob.request ?? {};
    if (batchOrJob.model) {
      selectCreateModel(batchOrJob.model);
    }

    const frameImages: FrameImageItem[] = [];
    if (Array.isArray(req.frame_images)) {
      for (const item of req.frame_images) {
        if (item && typeof item === "object" && "image_url" in item) {
          const url = (item as { image_url?: { url?: string }; frame_type?: string })
            .image_url?.url;
          const frame_type =
            (item as { frame_type?: "first_frame" | "last_frame" }).frame_type ||
            "first_frame";
          if (typeof url === "string") {
            frameImages.push({ frame_type, url });
          }
        }
      }
    }

    const inputRefs: string[] = [];
    if (Array.isArray(req.input_references)) {
      for (const ref of req.input_references) {
        if (typeof ref === "string") inputRefs.push(ref);
        else if (ref && typeof ref === "object" && "image_url" in ref) {
          const u = (ref as { image_url?: { url?: string } }).image_url?.url;
          if (typeof u === "string") inputRefs.push(u);
        }
      }
    }

    setForm({
      prompt: String(req.prompt ?? ""),
      duration: Number(req.duration ?? 5),
      resolution: typeof req.resolution === "string" ? req.resolution : null,
      aspect_ratio: typeof req.aspect_ratio === "string" ? req.aspect_ratio : null,
      sizeMode: req.size ? "custom" : "preset",
      customSize: typeof req.size === "string" ? req.size : "",
      generate_audio: req.generate_audio !== false,
      seed: req.seed != null ? String(req.seed) : "",
      frame_images: frameImages,
      input_references: inputRefs,
      passthroughOptions: {},
    });

    setTab("create");
  }

  function handlePushFrame(url: string) {
    const activeModel = models.find((m) => m.id === createModelId) ?? models[0];
    setForm((prev) => {
      const base = prev ?? (activeModel ? defaultForm(activeModel) : {
        prompt: "",
        duration: 5,
        resolution: "720p",
        aspect_ratio: "16:9",
        sizeMode: "preset",
        customSize: "",
        generate_audio: true,
        seed: "",
        frame_images: [],
        input_references: [],
        passthroughOptions: {},
      });
      if (activeModel?.supported_frame_images?.length) {
        return {
          ...base,
          frame_images: [{ frame_type: "first_frame", url }],
        };
      }
      return {
        ...base,
        input_references: [...base.input_references, url],
      };
    });
    setTab("create");
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <h1>OR·Video</h1>
          <nav className="tabs">
            {(["create", "jobs", "gallery", "models"] as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                className={`tab ${tab === t ? "tab-active" : ""}`}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </nav>
        </div>
        <div className="topbar-right">
          {error && (
            <span className="badge badge-error" title={error}>
              API error
            </span>
          )}
          {!error && account && (
            <>
              <span className="badge" title={`Key label: ${account.label}`}>
                key ✓
              </span>
              {account.remainingCredits != null ? (
                <button
                  type="button"
                  className="badge credits-badge"
                  title={`Total credits: ${account.totalCredits} · Total usage: ${account.totalUsage} · Click to refresh`}
                  onClick={refreshAccount}
                >
                  credits: {fmtUsd(account.remainingCredits)}
                </button>
              ) : account.usage != null ? (
                <span className="badge">used: {fmtUsd(account.usage)}</span>
              ) : null}
            </>
          )}
        </div>
      </header>

      <main className="main">
        <div
          className="tab-pane"
          style={{
            display: tab === "create" ? "flex" : "none",
            flex: 1,
            minHeight: 0,
          }}
        >
          <CreateView
            models={models}
            modelId={createModelId}
            onSelectModel={selectCreateModel}
            form={form}
            setForm={setForm}
            activeJob={activeJob}
            setActiveJob={setActiveJob}
            onCreditsChanged={refreshAccount}
            onViewJobsTab={() => setTab("jobs")}
          />
        </div>

        <div
          className="tab-pane"
          style={{
            display: tab === "jobs" ? "flex" : "none",
            flex: 1,
            minHeight: 0,
          }}
        >
          <JobsPanel onRemix={handleRemix} onPushFrame={handlePushFrame} />
        </div>

        <div
          className="tab-pane"
          style={{
            display: tab === "gallery" ? "flex" : "none",
            flex: 1,
            minHeight: 0,
          }}
        >
          <GalleryView
            isActive={tab === "gallery"}
            onRemix={handleRemix}
            onPushFrame={handlePushFrame}
          />
        </div>

        <div
          className="tab-pane"
          style={{
            display: tab === "models" ? "flex" : "none",
            flex: 1,
            minHeight: 0,
          }}
        >
          <ModelsBrowser models={models} onUseModel={useModelFromBrowser} />
        </div>
      </main>
    </div>
  );
}
