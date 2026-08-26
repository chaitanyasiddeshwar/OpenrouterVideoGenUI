import type { VideoModel } from "../api";
import type { FormState } from "../lib/form";

const COMMON_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9", "9:21"];

export function ParamForm({
  model,
  value,
  onChange,
}: {
  model: VideoModel;
  value: FormState;
  onChange: (v: FormState) => void;
}) {
  const set = (patch: Partial<FormState>) => onChange({ ...value, ...patch });

  const durations = model.supported_durations ?? [];
  const resolutions = model.supported_resolutions ?? [];
  const ratios = model.supported_aspect_ratios ?? [];
  const sizes = model.supported_sizes ?? [];

  return (
    <div className="param-form">
      {/* Duration */}
      <div className="field">
        <div className="field-header-row">
          <span className="field-label">Duration</span>
          <span className="dim" style={{ fontSize: 12 }}>
            {value.duration}s
          </span>
        </div>
        {durations.length > 0 ? (
          <div className="seg duration-seg">
            {durations.map((d) => (
              <button
                key={d}
                type="button"
                className={`seg-btn ${value.duration === d ? "sel" : ""}`}
                onClick={() => set({ duration: d })}
              >
                {d}s
              </button>
            ))}
          </div>
        ) : (
          <div className="row-2col">
            <input
              type="number"
              min={1}
              max={60}
              className="text-input"
              value={value.duration}
              onChange={(e) => set({ duration: Math.max(1, +e.target.value || 1) })}
            />
            <span className="hint" style={{ alignSelf: "center" }}>
              seconds
            </span>
          </div>
        )}
      </div>

      {/* Resolution */}
      {resolutions.length > 0 && value.sizeMode === "preset" && (
        <div className="field">
          <span className="field-label">Resolution</span>
          <div className="seg">
            {resolutions.map((r) => (
              <button
                key={r}
                type="button"
                className={`seg-btn ${value.resolution === r ? "sel" : ""}`}
                onClick={() => set({ resolution: r })}
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Aspect Ratio */}
      {ratios.length > 0 && value.sizeMode === "preset" && (
        <div className="field">
          <span className="field-label">Aspect Ratio</span>
          <div className="ar-grid">
            {COMMON_RATIOS.filter((r) => ratios.includes(r)).map((r) => (
              <button
                key={r}
                type="button"
                className={`ar-preset ${value.aspect_ratio === r ? "sel" : ""}`}
                title={r}
                onClick={() => set({ aspect_ratio: r })}
              >
                <span
                  className="ar-box"
                  style={{
                    aspectRatio: r.replace(":", "/"),
                  }}
                />
                <span className="ar-label">{r}</span>
              </button>
            ))}
          </div>
          {ratios.some((r) => !COMMON_RATIOS.includes(r)) && (
            <select
              className="inline-select"
              style={{ marginTop: 6 }}
              value={value.aspect_ratio ?? ""}
              onChange={(e) => set({ aspect_ratio: e.target.value })}
            >
              {ratios.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* Size Mode / Custom Size Override */}
      {(sizes.length > 0 || resolutions.length > 0) && (
        <div className="field">
          <span className="field-label">Size Mode</span>
          <div className="seg">
            <button
              type="button"
              className={`seg-btn ${value.sizeMode === "preset" ? "sel" : ""}`}
              onClick={() => set({ sizeMode: "preset" })}
            >
              presets
            </button>
            <button
              type="button"
              className={`seg-btn ${value.sizeMode === "custom" ? "sel" : ""}`}
              onClick={() => set({ sizeMode: "custom" })}
            >
              exact WxH
            </button>
          </div>
          {value.sizeMode === "custom" && (
            <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
              {sizes.length > 0 ? (
                <select
                  className="inline-select"
                  value={value.customSize}
                  onChange={(e) => set({ customSize: e.target.value })}
                >
                  <option value="">Choose supported size…</option>
                  {sizes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="text-input"
                  placeholder='e.g. "1280x720" or "1920x1080"'
                  value={value.customSize}
                  onChange={(e) => set({ customSize: e.target.value })}
                />
              )}
              <p className="hint">
                Explicit size replaces resolution &amp; aspect ratio.
              </p>
            </div>
          )}
        </div>
      )}

      {/* Audio Generation */}
      {model.generate_audio !== null && model.generate_audio !== undefined && (
        <div className="field">
          <label className="check-row" style={{ cursor: "pointer", userSelect: "none" }}>
            <input
              type="checkbox"
              checked={value.generate_audio}
              disabled={model.generate_audio === false}
              onChange={(e) => set({ generate_audio: e.target.checked })}
            />
            <span>Generate Audio (Native Soundtrack / Sound FX)</span>
          </label>
        </div>
      )}

      {/* Seed */}
      {model.seed !== false && (
        <div className="field">
          <span className="field-label">Seed (Deterministic)</span>
          <input
            className="text-input"
            placeholder="random (leave blank)"
            inputMode="numeric"
            value={value.seed}
            onChange={(e) => set({ seed: e.target.value.replace(/[^\d]/g, "") })}
          />
        </div>
      )}

      {/* Allowed Passthrough Parameters */}
      {model.allowed_passthrough_parameters?.length ? (
        <details className="advanced" style={{ marginTop: 4 }}>
          <summary>
            Model Passthroughs ({model.allowed_passthrough_parameters.length})
          </summary>
          <div style={{ padding: 8, display: "flex", flexDirection: "column", gap: 8 }}>
            {model.allowed_passthrough_parameters.map((param) => (
              <div key={param} className="field">
                <span className="field-label" style={{ textTransform: "none" }}>
                  <code>{param}</code>
                </span>
                <input
                  className="text-input"
                  placeholder={`value for ${param}`}
                  value={value.passthroughOptions[param] ?? ""}
                  onChange={(e) => {
                    const next = { ...value.passthroughOptions };
                    if (e.target.value) next[param] = e.target.value;
                    else delete next[param];
                    set({ passthroughOptions: next });
                  }}
                />
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}
