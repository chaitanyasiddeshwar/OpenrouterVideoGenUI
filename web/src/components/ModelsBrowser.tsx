import { useMemo, useState } from "react";
import { fmtUsd, type VideoModel } from "../api";
import { sortModels, type SortMode } from "../lib/sort";
import { Badge, formatDurationRange } from "./shared";
import { ModelDetail } from "./ModelDetail";

type Filter = "all" | "paid" | "free" | "audio" | "i2v" | "4k";

const SORTS: { id: SortMode; label: string }[] = [
  { id: "default", label: "default" },
  { id: "price-asc", label: "price ↑" },
  { id: "price-desc", label: "price ↓" },
  { id: "duration-max", label: "duration ↓" },
];

export function ModelsBrowser({
  models,
  onUseModel,
}: {
  models: VideoModel[];
  onUseModel: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<SortMode>(
    (localStorage.getItem("orvg.sort") as SortMode) || "default"
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);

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
  const orgs = useMemo(
    () => (grouped ? [...new Set(filtered.map((m) => m.id.split("/")[0]))].sort() : []),
    [filtered, grouped]
  );

  const selected =
    models.find((m) => m.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="layout">
      <aside className="sidebar">
        <input
          className="search"
          placeholder="Search video models…"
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
              title={`Sort by ${s.label}`}
              onClick={() => {
                setSort(s.id);
                localStorage.setItem("orvg.sort", s.id);
              }}
            >
              ⇅ {s.label}
            </button>
          ))}
        </div>
        <div className="org-list">
          {(grouped ? orgs : [""]).map((org) => (
            <div key={org || "__flat__"}>
              {org && <div className="org-name">{org}</div>}
              {filtered
                .filter((m) => !org || m.id.startsWith(org + "/"))
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`model-row ${m.id === selected?.id ? "active" : ""}`}
                    onClick={() => setSelectedId(m.id)}
                  >
                    <div className="model-row-info">
                      <span className="model-row-name">{m.name}</span>
                      <div className="model-row-sub">
                        {m.fromUsdPerSec != null && !m.isFree && (
                          <span className="price-hint">
                            from {fmtUsd(m.fromUsdPerSec)}/s
                          </span>
                        )}
                        <span className="dim">
                          · {formatDurationRange(m.supported_durations)}
                        </span>
                      </div>
                    </div>
                    <span className="model-row-badges">
                      {m.isFree ? (
                        <Badge text="FREE" kind="free" />
                      ) : (
                        <Badge text="PAID" kind="paid" />
                      )}
                      {m.generate_audio && <span title="Native Audio">🔊</span>}
                      {m.supported_frame_images?.length ? (
                        <span title="Image-to-Video">🖼️</span>
                      ) : null}
                    </span>
                  </button>
                ))}
            </div>
          ))}
          {filtered.length === 0 && (
            <p className="dim" style={{ padding: 12 }}>
              No models match your search.
            </p>
          )}
        </div>
      </aside>

      <section className="content">
        {selected ? (
          <ModelDetail model={selected} onUse={onUseModel} />
        ) : (
          <div className="placeholder">
            <h2>No models selected</h2>
          </div>
        )}
      </section>
    </div>
  );
}
