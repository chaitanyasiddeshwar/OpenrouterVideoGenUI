import { useEffect, useMemo, useRef, useState } from "react";
import { fmtUsd, type VideoModel } from "../api";
import { sortModels, type SortMode } from "../lib/sort";
import { Badge, formatDurationRange } from "./shared";

type Filter = "all" | "paid" | "free" | "audio" | "i2v" | "4k";

const SORTS: { id: SortMode; label: string }[] = [
  { id: "default", label: "default" },
  { id: "price-asc", label: "price ↑" },
  { id: "price-desc", label: "price ↓" },
  { id: "duration-max", label: "duration ↓" },
];

export function ModelPicker({
  models,
  currentId,
  onPick,
  onClose,
}: {
  models: VideoModel[];
  currentId: string | null;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<SortMode>(
    (localStorage.getItem("orvg.sort") as SortMode) || "default"
  );
  const [expanded, setExpanded] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    searchRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    localStorage.setItem("orvg.sort", sort);
  }, [sort]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortModels(
      models.filter((m) => {
        if (q && !`${m.id} ${m.name}`.toLowerCase().includes(q)) return false;
        switch (filter) {
          case "free":
            return m.isFree;
          case "paid":
            return !m.isFree;
          case "audio":
            return Boolean(m.generate_audio);
          case "i2v":
            return Boolean(m.supported_frame_images?.length);
          case "4k":
            return Boolean(m.supported_resolutions?.includes("4K"));
          default:
            return true;
        }
      }),
      sort
    );
  }, [models, query, filter, sort]);

  const grouped = sort === "default";

  return (
    <div
      className="overlay"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="modal picker-modal">
        <div className="picker-head">
          <h3>Choose a Video Model</h3>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            title="Close"
          >
            ✕
          </button>
        </div>
        <input
          ref={searchRef}
          className="search"
          placeholder="Search video models by name or slug…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="filters">
          {(["all", "paid", "free", "audio", "i2v", "4k"] as Filter[]).map((f) => (
            <button
              key={f}
              type="button"
              className={`chip ${filter === f ? "chip-active" : ""}`}
              onClick={() => setFilter(f)}
            >
              {f}
            </button>
          ))}
          <span className="filter-sep" />
          {SORTS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`chip ${sort === s.id ? "chip-active" : ""}`}
              title={`sort: ${s.label}`}
              onClick={() => setSort(s.id)}
            >
              ⇅ {s.label}
            </button>
          ))}
        </div>
        <div className="picker-list">
          {grouped
            ? [...new Set(filtered.map((m) => m.id.split("/")[0]))]
                .sort()
                .map((org) => (
                  <div key={org}>
                    <div className="org-name">{org}</div>
                    {filtered
                      .filter((m) => m.id.startsWith(org + "/"))
                      .map((m) => (
                        <PickerRow
                          key={m.id}
                          model={m}
                          current={m.id === currentId}
                          expanded={expanded === m.id}
                          onToggle={() =>
                            setExpanded(expanded === m.id ? null : m.id)
                          }
                          onPick={() => {
                            onPick(m.id);
                            onClose();
                          }}
                        />
                      ))}
                  </div>
                ))
            : filtered.map((m) => (
                <PickerRow
                  key={m.id}
                  model={m}
                  current={m.id === currentId}
                  expanded={expanded === m.id}
                  onToggle={() =>
                    setExpanded(expanded === m.id ? null : m.id)
                  }
                  onPick={() => {
                    onPick(m.id);
                    onClose();
                  }}
                />
              ))}
          {filtered.length === 0 && (
            <p className="dim" style={{ padding: 12 }}>
              No models match your search.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function PickerRow({
  model,
  current,
  expanded,
  onToggle,
  onPick,
}: {
  model: VideoModel;
  current: boolean;
  expanded: boolean;
  onToggle: () => void;
  onPick: () => void;
}) {
  return (
    <div className={`picker-row ${current ? "current" : ""}`}>
      <div className="picker-row-main">
        <button
          type="button"
          className="model-row grow"
          onClick={onPick}
          title="Use this model"
        >
          <div className="model-row-info">
            <span className="model-row-name">
              {model.name}
              {model.fromUsdPerSec != null && !model.isFree && (
                <span className="price-hint">
                  {" "}· from {fmtUsd(model.fromUsdPerSec)}/s
                </span>
              )}
            </span>
            <div className="model-row-sub">
              <span className="dim">
                durations: {formatDurationRange(model.supported_durations)}
              </span>
              {model.supported_resolutions?.length ? (
                <span className="dim">
                  · {model.supported_resolutions.join("/")}
                </span>
              ) : null}
            </div>
          </div>
          <span className="model-row-badges">
            {model.isFree ? (
              <Badge text="FREE" kind="free" />
            ) : (
              <Badge text="PAID" kind="paid" />
            )}
            {model.generate_audio && <span title="Native Audio">🔊</span>}
            {model.supported_frame_images?.length ? (
              <span title="Image-to-Video">🖼️</span>
            ) : null}
            {current && <Badge text="current" />}
          </span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onToggle}
          title="Toggle Details"
        >
          {expanded ? "▾" : "▸"}
        </button>
      </div>
      {expanded && (
        <div className="picker-detail">
          {model.description && (
            <p className="dim" style={{ margin: "2px 0 6px", fontSize: 12 }}>
              {model.description}
            </p>
          )}
          <div className="caps-line dim">
            <strong>Capabilities:</strong> durations [
            {model.supported_durations?.join(", ") || "any"}]s · ratios [
            {model.supported_aspect_ratios?.join(", ") || "any"}] · resolutions [
            {model.supported_resolutions?.join(", ") || "any"}] · audio:{" "}
            {model.generate_audio ? "yes" : "no"} · frames:{" "}
            {model.supported_frame_images?.join(", ") || "none"}
          </div>
          <div className="provider-line">
            <strong>Pricing SKUs:</strong>{" "}
            {Object.entries(model.pricing_skus ?? {})
              .map(([k, v]) => `${k}: ${v}`)
              .join(" · ") || "none published"}
          </div>
        </div>
      )}
    </div>
  );
}
