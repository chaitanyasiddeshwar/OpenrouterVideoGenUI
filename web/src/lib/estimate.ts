/**
 * SKU-aware cost estimation engine for OpenRouter video generation.
 */

export interface EstimateParams {
  skus: Record<string, string> | null | undefined;
  duration: number; // in seconds
  resolution?: string | null; // e.g. "480p", "720p", "1080p", "4K"
  aspectRatio?: string | null;
  generateAudio?: boolean;
  isImageToVideo?: boolean;
  refImageCount?: number;
}

export interface EstimateResult {
  min: number;
  max: number;
  perSecRate: number | null;
  isApprox: boolean;
  breakdown: string[];
  rawSkus: Record<string, string>;
}

/** Compute approximate megapixels from resolution string */
function getApproxMegapixels(resolution?: string | null): number {
  if (!resolution) return 0.92; // default 720p
  const r = resolution.toLowerCase();
  if (r.includes("480p") || r === "480") return 0.41;
  if (r.includes("720p") || r === "720") return 0.92;
  if (r.includes("768p")) return 1.0;
  if (r.includes("1080p") || r === "1080" || r.includes("1k")) return 2.07;
  if (r.includes("2k")) return 3.68;
  if (r.includes("4k")) return 8.29;
  return 0.92;
}

/** Compute approximate token rate per second based on spatial & temporal latent patches */
function getApproxTokensPerSecond(resolution?: string | null): number {
  const r = (resolution || "").toLowerCase();
  if (r.includes("480p")) return 10000;
  if (r.includes("720p")) return 22000;
  if (r.includes("1080p") || r.includes("1k")) return 49000;
  if (r.includes("2k")) return 90000;
  if (r.includes("4k")) return 195000;
  return 22000;
}

export function estimateCost(params: EstimateParams): EstimateResult | null {
  const skus = params.skus;
  if (!skus || Object.keys(skus).length === 0) return null;

  const duration = Math.max(1, params.duration || 1);
  const res = (params.resolution || "720p").toLowerCase();
  const hasAudio = params.generateAudio !== false;
  const isI2V = Boolean(params.isImageToVideo);
  const refCount = params.refImageCount || 0;

  const breakdown: string[] = [];
  let isApprox = false;

  // 1. Try to find the matching per-second rate
  let primaryRate: number | null = null;
  let primaryLabel = "";

  // A. Check resolution & mode specific SKUs (e.g. text_to_video_duration_seconds_720p / image_to_video_...)
  if (isI2V) {
    if (res.includes("1080p") && skus["image_to_video_duration_seconds_1080p"]) {
      primaryRate = parseFloat(skus["image_to_video_duration_seconds_1080p"]);
      primaryLabel = `$${primaryRate}/s (1080p i2v)`;
    } else if (res.includes("720p") && skus["image_to_video_duration_seconds_720p"]) {
      primaryRate = parseFloat(skus["image_to_video_duration_seconds_720p"]);
      primaryLabel = `$${primaryRate}/s (720p i2v)`;
    }
  } else {
    if (res.includes("1080p") && skus["text_to_video_duration_seconds_1080p"]) {
      primaryRate = parseFloat(skus["text_to_video_duration_seconds_1080p"]);
      primaryLabel = `$${primaryRate}/s (1080p t2v)`;
    } else if (res.includes("720p") && skus["text_to_video_duration_seconds_720p"]) {
      primaryRate = parseFloat(skus["text_to_video_duration_seconds_720p"]);
      primaryLabel = `$${primaryRate}/s (720p t2v)`;
    } else if (res.includes("480p") && skus["text_to_video_duration_seconds_480p"]) {
      primaryRate = parseFloat(skus["text_to_video_duration_seconds_480p"]);
      primaryLabel = `$${primaryRate}/s (480p t2v)`;
    }
  }

  // B. Check audio + resolution specific SKUs (e.g. Veo)
  if (primaryRate == null) {
    if (hasAudio) {
      if (res.includes("4k") && skus["duration_seconds_with_audio_4k"]) {
        primaryRate = parseFloat(skus["duration_seconds_with_audio_4k"]);
        primaryLabel = `$${primaryRate}/s (4K w/ audio)`;
      } else if (res.includes("720p") && skus["duration_seconds_with_audio_720p"]) {
        primaryRate = parseFloat(skus["duration_seconds_with_audio_720p"]);
        primaryLabel = `$${primaryRate}/s (720p w/ audio)`;
      } else if (skus["duration_seconds_with_audio"]) {
        primaryRate = parseFloat(skus["duration_seconds_with_audio"]);
        primaryLabel = `$${primaryRate}/s (w/ audio)`;
      }
    } else {
      if (res.includes("4k") && skus["duration_seconds_without_audio_4k"]) {
        primaryRate = parseFloat(skus["duration_seconds_without_audio_4k"]);
        primaryLabel = `$${primaryRate}/s (4K no audio)`;
      } else if (res.includes("720p") && skus["duration_seconds_without_audio_720p"]) {
        primaryRate = parseFloat(skus["duration_seconds_without_audio_720p"]);
        primaryLabel = `$${primaryRate}/s (720p no audio)`;
      } else if (skus["duration_seconds_without_audio"]) {
        primaryRate = parseFloat(skus["duration_seconds_without_audio"]);
        primaryLabel = `$${primaryRate}/s (no audio)`;
      }
    }
  }

  // C. Check tiered USD duration SKUs (e.g. duration_seconds_1080p, duration_seconds_720p, duration_seconds_480p)
  if (primaryRate == null) {
    if (res.includes("1080p") && skus["duration_seconds_1080p"]) {
      primaryRate = parseFloat(skus["duration_seconds_1080p"]);
      primaryLabel = `$${primaryRate}/s (1080p)`;
    } else if (res.includes("720p") && skus["duration_seconds_720p"]) {
      primaryRate = parseFloat(skus["duration_seconds_720p"]);
      primaryLabel = `$${primaryRate}/s (720p)`;
    } else if (res.includes("480p") && skus["duration_seconds_480p"]) {
      primaryRate = parseFloat(skus["duration_seconds_480p"]);
      primaryLabel = `$${primaryRate}/s (480p)`;
    }
  }

  // D. Check cents_per_video_output_second_* or cents_per_second_output_*
  if (primaryRate == null) {
    if (res.includes("1080p") && skus["cents_per_video_output_second_1080p"]) {
      const c = parseFloat(skus["cents_per_video_output_second_1080p"]);
      primaryRate = c / 100;
      primaryLabel = `${c}¢/s (1080p)`;
    } else if (res.includes("720p") && skus["cents_per_video_output_second_720p"]) {
      const c = parseFloat(skus["cents_per_video_output_second_720p"]);
      primaryRate = c / 100;
      primaryLabel = `${c}¢/s (720p)`;
    } else if (res.includes("480p") && skus["cents_per_video_output_second_480p"]) {
      const c = parseFloat(skus["cents_per_video_output_second_480p"]);
      primaryRate = c / 100;
      primaryLabel = `${c}¢/s (480p)`;
    } else if (res.includes("1080p") && skus["cents_per_second_output_1080p"]) {
      const c = parseFloat(skus["cents_per_second_output_1080p"]);
      primaryRate = c / 100;
      primaryLabel = `${c}¢/s (1080p)`;
    } else if (res.includes("720p") && skus["cents_per_second_output_720p"]) {
      const c = parseFloat(skus["cents_per_second_output_720p"]);
      primaryRate = c / 100;
      primaryLabel = `${c}¢/s (720p)`;
    } else if (skus["cents_per_second_output"]) {
      const c = parseFloat(skus["cents_per_second_output"]);
      primaryRate = c / 100;
      primaryLabel = `${c}¢/s (flat)`;
    }
  }

  // E. Check flat duration_seconds
  if (primaryRate == null && skus["duration_seconds"]) {
    primaryRate = parseFloat(skus["duration_seconds"]);
    primaryLabel = `$${primaryRate}/s (flat)`;
  }

  // F. Check megapixel-based SKUs (e.g. flux-video-upscale)
  if (primaryRate == null) {
    const mpRate =
      skus["cents_per_megapixel_second_precise"] ||
      skus["cents_per_megapixel_second_creative"];
    if (mpRate) {
      const c = parseFloat(mpRate);
      const mp = getApproxMegapixels(res);
      primaryRate = (c / 100) * mp;
      primaryLabel = `≈ $${primaryRate.toFixed(3)}/s (${c}¢/MP·s @ ~${mp}MP)`;
      isApprox = true;
    }
  }

  // G. Check token-based SKUs (e.g. Seedance)
  if (primaryRate == null) {
    let tokenKey = "video_tokens";
    if (isI2V) {
      if (res.includes("4k") && skus["video_tokens_4k_with_video_input"]) {
        tokenKey = "video_tokens_4k_with_video_input";
      } else if (res.includes("1080p") && skus["video_tokens_1080p_with_video_input"]) {
        tokenKey = "video_tokens_1080p_with_video_input";
      } else if (skus["video_tokens_with_video_input"]) {
        tokenKey = "video_tokens_with_video_input";
      }
    } else if (!hasAudio && skus["video_tokens_without_audio"]) {
      tokenKey = "video_tokens_without_audio";
    } else if (res.includes("4k") && skus["video_tokens_4k"]) {
      tokenKey = "video_tokens_4k";
    } else if (res.includes("1080p") && skus["video_tokens_1080p"]) {
      tokenKey = "video_tokens_1080p";
    }

    if (skus[tokenKey]) {
      const tokRate = parseFloat(skus[tokenKey]);
      const tokPerSec = getApproxTokensPerSecond(res);
      primaryRate = tokRate * tokPerSec;
      primaryLabel = `≈ $${primaryRate.toFixed(4)}/s (~${tokPerSec.toLocaleString()} tok/s @ $${tokRate}/tok)`;
      isApprox = true;
    }
  }

  if (primaryRate == null || !isFinite(primaryRate)) {
    // Fallback: search any nonzero parseable rate from SKUs
    for (const [k, v] of Object.entries(skus)) {
      const num = parseFloat(v);
      if (isFinite(num) && num > 0) {
        if (k.startsWith("cents_")) {
          primaryRate = num / 100;
          primaryLabel = `≈ ${num}¢/s (from ${k})`;
        } else {
          primaryRate = num;
          primaryLabel = `≈ $${num}/s (from ${k})`;
        }
        isApprox = true;
        break;
      }
    }
  }

  if (primaryRate == null) return null;

  let totalCost = primaryRate * duration;
  breakdown.push(`${duration}s × ${primaryLabel} = $${(primaryRate * duration).toFixed(3)}`);

  // Add reference image costs if applicable
  if (refCount > 0) {
    if (skus["reference_images"]) {
      const refRate = parseFloat(skus["reference_images"]);
      const refCost = refCount * refRate;
      totalCost += refCost;
      breakdown.push(`${refCount} ref image(s) × $${refRate} = +$${refCost.toFixed(2)}`);
    } else if (skus["cents_per_image_input"]) {
      const c = parseFloat(skus["cents_per_image_input"]);
      const refCost = (refCount * c) / 100;
      totalCost += refCost;
      breakdown.push(`${refCount} ref image(s) × ${c}¢ = +$${refCost.toFixed(3)}`);
    }
  }

  // Apply minimum floor if present
  if (skus["minimum_cents_per_generation"]) {
    const minCents = parseFloat(skus["minimum_cents_per_generation"]);
    const minCost = minCents / 100;
    if (totalCost < minCost) {
      breakdown.push(`Applied minimum generation floor: $${minCost.toFixed(2)} (was $${totalCost.toFixed(3)})`);
      totalCost = minCost;
    }
  }

  return {
    min: Number(totalCost.toFixed(4)),
    max: Number(totalCost.toFixed(4)),
    perSecRate: primaryRate,
    isApprox,
    breakdown,
    rawSkus: skus,
  };
}
