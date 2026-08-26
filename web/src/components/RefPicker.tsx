import { useEffect, useRef, useState } from "react";
import { fileToDataUrl } from "../api";
import type { FrameImageItem } from "../lib/form";

export function FramePicker({
  supportedFrames,
  value,
  onChange,
}: {
  supportedFrames: string[];
  value: FrameImageItem[];
  onChange: (frames: FrameImageItem[]) => void;
}) {
  const [error, setError] = useState<string | null>(null);

  const firstFrame = value.find((f) => f.frame_type === "first_frame")?.url || null;
  const lastFrame = value.find((f) => f.frame_type === "last_frame")?.url || null;

  const setFrame = (type: "first_frame" | "last_frame", url: string | null) => {
    setError(null);
    if (!url) {
      onChange(value.filter((f) => f.frame_type !== type));
    } else {
      const rest = value.filter((f) => f.frame_type !== type);
      onChange([...rest, { frame_type: type, url }]);
    }
  };

  return (
    <div className="frame-picker-container">
      <div className="ref-picker-header">
        <span className="field-label">
          Frame Images (Image-to-Video)
        </span>
        <span className="dim" style={{ fontSize: 11 }}>
          guides starting / ending frames
        </span>
      </div>

      <div className="frame-slots-grid">
        {supportedFrames.includes("first_frame") && (
          <FrameSlot
            title="First Frame (Start)"
            url={firstFrame}
            onSelect={(u) => setFrame("first_frame", u)}
            onRemove={() => setFrame("first_frame", null)}
            onError={setError}
          />
        )}

        {supportedFrames.includes("last_frame") && (
          <FrameSlot
            title="Last Frame (End / Loop target)"
            url={lastFrame}
            onSelect={(u) => setFrame("last_frame", u)}
            onRemove={() => setFrame("last_frame", null)}
            onError={setError}
          />
        )}
      </div>
      {error && <p className="hint warn">{error}</p>}
    </div>
  );
}

function FrameSlot({
  title,
  url,
  onSelect,
  onRemove,
  onError,
}: {
  title: string;
  url: string | null;
  onSelect: (url: string) => void;
  onRemove: () => void;
  onError: (err: string) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [urlInput, setUrlInput] = useState("");

  const handleFiles = async (files: FileList | File[]) => {
    const file = Array.from(files).find((f) => f.type.startsWith("image/"));
    if (!file) {
      onError("Please provide an image file (PNG, JPEG, WebP).");
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      onSelect(dataUrl);
    } catch (e) {
      onError((e as Error).message);
    }
  };

  const addUrl = () => {
    const u = urlInput.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u) && !u.startsWith("data:image/")) {
      onError("URL must start with http(s):// or data:image/");
      return;
    }
    onSelect(u);
    setUrlInput("");
  };

  return (
    <div className="frame-slot-card">
      <div className="frame-slot-title">{title}</div>
      {url ? (
        <div className="ref-thumb frame-thumb">
          <img src={url} alt={title} />
          <div className="ref-thumb-actions">
            <button
              type="button"
              className="ref-remove"
              title="Remove frame"
              onClick={onRemove}
            >
              ✕
            </button>
          </div>
        </div>
      ) : (
        <div
          className={`ref-dropzone frame-empty-dropzone ${dragOver ? "over" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            void handleFiles(e.dataTransfer.files);
          }}
        >
          <button
            type="button"
            className="ref-add"
            onClick={() => fileInput.current?.click()}
          >
            <span className="ref-add-plus">+</span>
            <span className="hint">Drop / Pick frame image</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              if (e.target.files) void handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="ref-url-row" style={{ width: "100%", marginTop: 4 }}>
            <input
              className="text-input"
              style={{ fontSize: 11, padding: "4px 8px" }}
              placeholder="or paste URL"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addUrl()}
            />
            <button
              type="button"
              className="seg-btn add-url-btn"
              style={{ fontSize: 11, padding: "4px 8px" }}
              onClick={addUrl}
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function RefPicker({
  value,
  max = 4,
  onChange,
  disabled,
}: {
  value: string[];
  max?: number;
  onChange: (refs: string[]) => void;
  disabled?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const atMax = value.length >= max;

  const addFiles = async (files: FileList | File[]) => {
    if (disabled) return;
    setError(null);
    const room = max - value.length;
    const picked = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (picked.length === 0) return;
    const accepted: string[] = [];
    let skipped = 0;
    for (const f of picked) {
      if (accepted.length >= room) {
        skipped++;
        continue;
      }
      try {
        accepted.push(await fileToDataUrl(f));
      } catch (e) {
        setError((e as Error).message);
      }
    }
    if (skipped > 0) {
      setError(`Limit is ${max} reference image(s) — ${skipped} skipped`);
    }
    if (accepted.length) onChange([...value, ...accepted]);
  };

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (disabled) return;
      const imgs = Array.from(e.clipboardData?.items ?? [])
        .filter((it) => it.kind === "file" && it.type.startsWith("image/"))
        .map((it) => it.getAsFile())
        .filter((f): f is File => f != null);
      if (imgs.length && !atMax) {
        e.preventDefault();
        void addFiles(imgs);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [value, max, disabled]);

  const addUrl = () => {
    if (disabled) return;
    const u = url.trim();
    if (!u) return;
    if (!/^https?:\/\//i.test(u) && !u.startsWith("data:image/")) {
      setError("URL must start with http(s):// or data:image/");
      return;
    }
    if (atMax) {
      setError(`Limit is ${max} references`);
      return;
    }
    setError(null);
    onChange([...value, u]);
    setUrl("");
  };

  return (
    <div className={`ref-picker-container ${disabled ? "disabled-panel" : ""}`}>
      <div className="ref-picker-header">
        <span className="field-label">
          Style &amp; Content References ({value.length}/{max})
        </span>
        {value.length > 0 && !atMax && !disabled && (
          <button
            type="button"
            className="icon-btn highlight-btn"
            onClick={() => fileInput.current?.click()}
          >
            + Add reference
          </button>
        )}
      </div>

      <div
        className={`ref-dropzone ${value.length === 0 ? "empty-dropzone" : "grid-2x2"} ${
          dragOver ? "over" : ""
        }`}
        onDragOver={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (disabled) return;
          e.preventDefault();
          setDragOver(false);
          if (!atMax) void addFiles(e.dataTransfer.files);
        }}
      >
        {value.map((src, i) => (
          <div key={i} className="ref-thumb">
            <img src={src} alt={`reference ${i + 1}`} />
            {!disabled && (
              <div className="ref-thumb-actions">
                <button
                  type="button"
                  className="ref-remove"
                  title="Remove"
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </div>
            )}
          </div>
        ))}
        {value.length === 0 && !disabled && (
          <button
            type="button"
            className="ref-add"
            onClick={() => fileInput.current?.click()}
          >
            <span className="ref-add-plus">+</span>
            <span className="hint">Drop / Paste style reference</span>
          </button>
        )}
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          hidden
          disabled={disabled}
          onChange={(e) => {
            if (e.target.files) void addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {!disabled && (
        <div className="ref-url-row">
          <input
            className="text-input"
            placeholder="or paste reference image URL"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addUrl()}
          />
          <button type="button" className="seg-btn add-url-btn" onClick={addUrl}>
            Add URL
          </button>
        </div>
      )}
      {error && <p className="hint warn">{error}</p>}
    </div>
  );
}
