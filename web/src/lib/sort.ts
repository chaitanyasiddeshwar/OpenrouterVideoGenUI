import type { VideoModel } from "../api";

export type SortMode = "default" | "price-asc" | "price-desc" | "duration-max";

const orgOf = (m: VideoModel) => m.id.split("/")[0];

/** Stable multi-mode sort; models without pricing always sink to the bottom on price sorts. */
export function sortModels(list: VideoModel[], mode: SortMode): VideoModel[] {
  const out = [...list];
  switch (mode) {
    case "price-asc":
      out.sort((a, b) => {
        const pa = a.fromUsdPerSec ?? Infinity;
        const pb = b.fromUsdPerSec ?? Infinity;
        if (pa !== pb) return pa - pb;
        return a.id.localeCompare(b.id);
      });
      break;
    case "price-desc":
      out.sort((a, b) => {
        const pa = a.fromUsdPerSec ?? -Infinity;
        const pb = b.fromUsdPerSec ?? -Infinity;
        if (pa !== pb) return pb - pa;
        return a.id.localeCompare(b.id);
      });
      break;
    case "duration-max":
      out.sort((a, b) => {
        const da = Math.max(0, ...(a.supported_durations ?? []));
        const db = Math.max(0, ...(b.supported_durations ?? []));
        if (da !== db) return db - da;
        return a.id.localeCompare(b.id);
      });
      break;
    default:
      out.sort((a, b) =>
        orgOf(a).localeCompare(orgOf(b)) || a.name.localeCompare(b.name)
      );
  }
  return out;
}
