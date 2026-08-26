import type { VideoModel } from "../api";

export interface FrameImageItem {
  frame_type: "first_frame" | "last_frame";
  url: string;
}

export interface FormState {
  prompt: string;
  duration: number; // in seconds
  resolution: string | null;
  aspect_ratio: string | null;
  sizeMode: "preset" | "custom";
  customSize: string;
  generate_audio: boolean;
  seed: string; // "" = random
  frame_images: FrameImageItem[];
  input_references: string[];
  passthroughOptions: Record<string, string>;
}

export function defaultForm(
  model: VideoModel,
  existing?: FormState | null
): FormState {
  const durations = model.supported_durations ?? [];
  const resolutions = model.supported_resolutions ?? [];
  const ratios = model.supported_aspect_ratios ?? [];

  // Default duration: prefer 5s, or closest supported
  let defaultDuration = 5;
  if (durations.length > 0) {
    if (durations.includes(5)) defaultDuration = 5;
    else if (durations.includes(4)) defaultDuration = 4;
    else defaultDuration = durations[0];
  }

  // Default resolution: prefer 720p or first
  let defaultResolution: string | null = null;
  if (resolutions.length > 0) {
    if (resolutions.includes("720p")) defaultResolution = "720p";
    else if (resolutions.includes("1080p")) defaultResolution = "1080p";
    else defaultResolution = resolutions[0];
  }

  // Default aspect ratio: prefer 16:9 or first
  let defaultRatio: string | null = null;
  if (ratios.length > 0) {
    if (ratios.includes("16:9")) defaultRatio = "16:9";
    else if (ratios.includes("9:16")) defaultRatio = "9:16";
    else if (ratios.includes("1:1")) defaultRatio = "1:1";
    else defaultRatio = ratios[0];
  }

  const defaultAudio = model.generate_audio !== false;

  if (!existing) {
    return {
      prompt: "",
      duration: defaultDuration,
      resolution: defaultResolution,
      aspect_ratio: defaultRatio,
      sizeMode: "preset",
      customSize: "",
      generate_audio: defaultAudio,
      seed: "",
      frame_images: [],
      input_references: [],
      passthroughOptions: {},
    };
  }

  // Adapt existing state to new model capabilities
  let duration = existing.duration;
  if (durations.length > 0 && !durations.includes(duration)) {
    // Find closest duration
    duration = durations.reduce((prev, curr) =>
      Math.abs(curr - duration) < Math.abs(prev - duration) ? curr : prev
    );
  }

  const resolution =
    existing.resolution && resolutions.includes(existing.resolution)
      ? existing.resolution
      : defaultResolution;

  const aspect_ratio =
    existing.aspect_ratio && ratios.includes(existing.aspect_ratio)
      ? existing.aspect_ratio
      : defaultRatio;

  // Filter frame images if model only supports first_frame or none
  const allowedFrameTypes = model.supported_frame_images ?? [];
  const frame_images = existing.frame_images.filter((f) =>
    allowedFrameTypes.includes(f.frame_type)
  );

  return {
    ...existing,
    prompt: existing.prompt ?? "",
    duration,
    resolution,
    aspect_ratio,
    generate_audio:
      model.generate_audio === false ? false : existing.generate_audio ?? defaultAudio,
    frame_images,
    input_references: existing.input_references ?? [],
  };
}

export function buildRequest(
  form: FormState,
  model?: VideoModel | null
): Record<string, unknown> {
  const body: Record<string, unknown> = {};

  if (form.prompt.trim()) {
    body.prompt = form.prompt.trim();
  }

  if (form.duration > 0) {
    body.duration = form.duration;
  }

  // Mutual exclusivity: explicit size vs resolution + aspect_ratio
  if (form.sizeMode === "custom" && form.customSize.trim()) {
    body.size = form.customSize.trim();
  } else {
    if (form.resolution) body.resolution = form.resolution;
    if (form.aspect_ratio) body.aspect_ratio = form.aspect_ratio;
  }

  if (model?.generate_audio !== null && model?.generate_audio !== undefined) {
    body.generate_audio = form.generate_audio;
  }

  const seed = parseInt(form.seed, 10);
  if (!Number.isNaN(seed)) {
    body.seed = seed;
  }

  // Precedence rule: if frame_images present, use frame_images; else input_references
  if (form.frame_images && form.frame_images.length > 0) {
    body.frame_images = form.frame_images.map((f) => ({
      type: "image_url",
      image_url: { url: f.url },
      frame_type: f.frame_type,
    }));
  } else if (form.input_references && form.input_references.length > 0) {
    body.input_references = form.input_references.map((url) => ({
      type: "image_url",
      image_url: { url },
    }));
  }

  // Passthrough provider options
  if (form.passthroughOptions && Object.keys(form.passthroughOptions).length > 0) {
    const providerSlug = model?.id?.split("/")[0] || "default";
    const optionsObj: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(form.passthroughOptions)) {
      if (v.trim()) {
        try {
          optionsObj[k] = JSON.parse(v);
        } catch {
          optionsObj[k] = v;
        }
      }
    }
    if (Object.keys(optionsObj).length > 0) {
      body.provider = {
        options: {
          [providerSlug]: optionsObj,
        },
      };
    }
  }

  return body;
}
