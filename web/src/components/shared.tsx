export function Badge({
  text,
  kind,
  title,
  onClick,
}: {
  text: string;
  kind?: string;
  title?: string;
  onClick?: () => void;
}) {
  const cls = `badge badge-${kind?.toLowerCase() ?? "default"}`;
  if (onClick) {
    return (
      <button type="button" className={cls} title={title} onClick={onClick}>
        {text}
      </button>
    );
  }
  return (
    <span className={cls} title={title}>
      {text}
    </span>
  );
}

/** Uppercase video/image format label from media type or filename */
export function formatLabel(mediaType?: string, filename?: string): string {
  const byType: Record<string, string> = {
    "video/mp4": "MP4",
    "video/webm": "WEBM",
    "video/quicktime": "MOV",
    "video/x-matroska": "MKV",
    "image/gif": "GIF",
    "image/png": "PNG",
    "image/jpeg": "JPEG",
    "image/webp": "WEBP",
  };
  if (mediaType && byType[mediaType]) return byType[mediaType];
  const ext = filename?.split(".").pop()?.toLowerCase();
  if (ext) return ext.toUpperCase();
  if (mediaType) return mediaType.replace("video/", "").toUpperCase();
  return "VIDEO";
}

/** Format duration list or range (e.g. "2–30s" or "5s, 10s") */
export function formatDurationRange(durations?: number[] | null): string {
  if (!durations || durations.length === 0) return "any duration";
  if (durations.length === 1) return `${durations[0]}s`;
  const sorted = [...durations].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  // Check if it's contiguous sequence
  if (sorted.length > 3 && max - min === sorted.length - 1) {
    return `${min}–${max}s`;
  }
  return sorted.slice(0, 4).map((d) => `${d}s`).join(", ") + (sorted.length > 4 ? `… (${max}s)` : "");
}
