import { fmtUsd, type VideoModel } from "../api";
import { Badge, formatDurationRange } from "./shared";

export function ModelDetail({
  model,
  onUse,
}: {
  model: VideoModel;
  onUse?: (id: string) => void;
}) {
  const skus = Object.entries(model.pricing_skus ?? {});

  return (
    <div className="detail">
      <div className="detail-head">
        <h2>{model.name}</h2>
        {model.isFree ? (
          <Badge text="FREE" kind="free" />
        ) : (
          <Badge text="PAID" kind="paid" />
        )}
        {model.fromUsdPerSec != null && !model.isFree && (
          <span className="badge" title="Lowest base rate per second">
            from {fmtUsd(model.fromUsdPerSec)}/s
          </span>
        )}
        {model.generate_audio && (
          <Badge text="Audio" kind="stream" title="Native audio generation supported" />
        )}
        {model.supported_frame_images?.length ? (
          <Badge
            text={`i2v (${model.supported_frame_images.join(", ")})`}
            title="Image-to-video supported"
          />
        ) : null}
      </div>

      <code className="detail-slug">{model.id}</code>
      {model.description && <p className="detail-desc">{model.description}</p>}

      <section>
        <h3>Capabilities &amp; Descriptors</h3>
        <table className="table">
          <thead>
            <tr>
              <th>Feature</th>
              <th>Supported Values</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <code>supported_durations</code>
              </td>
              <td>{formatDurationRange(model.supported_durations)}</td>
            </tr>
            <tr>
              <td>
                <code>supported_resolutions</code>
              </td>
              <td>
                {model.supported_resolutions?.length
                  ? model.supported_resolutions.join(", ")
                  : "not restricted (default 720p)"}
              </td>
            </tr>
            <tr>
              <td>
                <code>supported_aspect_ratios</code>
              </td>
              <td>
                {model.supported_aspect_ratios?.length
                  ? model.supported_aspect_ratios.join(", ")
                  : "not restricted (default 16:9)"}
              </td>
            </tr>
            <tr>
              <td>
                <code>supported_frame_images</code>
              </td>
              <td>
                {model.supported_frame_images?.length
                  ? model.supported_frame_images.join(", ")
                  : "none (text-to-video only)"}
              </td>
            </tr>
            <tr>
              <td>
                <code>generate_audio</code>
              </td>
              <td>
                {model.generate_audio === true
                  ? "Yes (native audio supported)"
                  : model.generate_audio === false
                  ? "No (video only)"
                  : "Not specified"}
              </td>
            </tr>
            <tr>
              <td>
                <code>seed</code>
              </td>
              <td>{model.seed ? "Yes (deterministic seed supported)" : "No"}</td>
            </tr>
            {model.supported_sizes?.length ? (
              <tr>
                <td>
                  <code>supported_sizes</code>
                </td>
                <td className="dim" style={{ wordBreak: "break-word" }}>
                  {model.supported_sizes.join(", ")}
                </td>
              </tr>
            ) : null}
            {model.allowed_passthrough_parameters?.length ? (
              <tr>
                <td>
                  <code>allowed_passthrough_parameters</code>
                </td>
                <td className="dim">
                  {model.allowed_passthrough_parameters.join(", ")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <h3>Pricing SKUs (Humanized)</h3>
        {skus.length === 0 ? (
          <p className="dim">No pricing SKUs advertised by OpenRouter for this model.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>SKU Key</th>
                <th>Rate Breakdown</th>
                <th>Raw Value</th>
              </tr>
            </thead>
            <tbody>
              {skus.map(([key, val]) => (
                <tr key={key}>
                  <td>
                    <code>{key}</code>
                  </td>
                  <td>{humanizeSku(key, val)}</td>
                  <td className="dim">{val}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <details style={{ marginTop: 14 }}>
          <summary className="dim" style={{ cursor: "pointer", fontSize: 12 }}>
            Raw Pricing JSON
          </summary>
          <pre
            style={{
              background: "var(--panel2)",
              padding: 10,
              borderRadius: 8,
              fontSize: 12,
              overflowX: "auto",
            }}
          >
            {JSON.stringify(model.pricing_skus, null, 2)}
          </pre>
        </details>
      </section>

      {onUse && (
        <button
          type="button"
          className="use-model-btn prominent"
          title="Switch to the Create tab with this model selected"
          onClick={() => onUse(model.id)}
        >
          Use this model →
        </button>
      )}
    </div>
  );
}

function humanizeSku(key: string, val: string): string {
  const num = parseFloat(val);
  if (!isFinite(num)) return val;

  if (key.startsWith("duration_seconds") || key.includes("_duration_seconds")) {
    const tier = key.replace(/.*duration_seconds_?/, "");
    return `$${num.toFixed(3)} / second${tier ? ` (${tier})` : ""}`;
  }
  if (key.startsWith("cents_per_second_output") || key.startsWith("cents_per_video_output_second")) {
    const tier = key.replace(/.*output_second_?|.*second_output_?/, "");
    return `${num}¢ ($${(num / 100).toFixed(3)}) / second${tier ? ` (${tier})` : ""}`;
  }
  if (key.startsWith("cents_per_megapixel_second")) {
    const variant = key.replace("cents_per_megapixel_second_", "");
    return `${num}¢ ($${(num / 100).toFixed(3)}) / megapixel·second (${variant})`;
  }
  if (key.startsWith("video_tokens")) {
    const variant = key.replace("video_tokens_", "");
    return `$${num.toFixed(7)} / video token${variant !== "video_tokens" ? ` (${variant})` : ""}`;
  }
  if (key === "minimum_cents_per_generation") {
    return `${num}¢ ($${(num / 100).toFixed(2)}) minimum generation cost floor`;
  }
  if (key === "reference_images") {
    return `$${num.toFixed(2)} per reference image add-on`;
  }
  if (key === "cents_per_image_input") {
    return `${num}¢ ($${(num / 100).toFixed(3)}) per input image`;
  }

  return `$${num} / unit`;
}
