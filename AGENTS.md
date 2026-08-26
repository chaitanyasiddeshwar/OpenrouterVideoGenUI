# OpenRouter Video Generation GUI — Project Plan

**Project:** `OpenrouterVideoGenUI`
**Status:** Planning complete — implementation not started
**Sibling project:** `../OpenrouterImageGenUI` (same architecture; reuses its scaffolding — see §7)
**References:**
- https://openrouter.ai/docs/guides/overview/multimodal/video-generation
- https://openrouter.ai/docs/guides/overview/multimodal/image-generation (sibling project's API shape)

---

## 1. Goal

Local web app (React + Node proxy) for generating videos via OpenRouter's **async Video API**:

- **Text → Video**, **Image → Video** (`frame_images`: first/last frame), and **Reference → Video** (`input_references`: style/content guidance).
- Every documented API parameter exposed as user-selectable fields, driven dynamically by each model's advertised capabilities.
- **Asynchronous job workflow**: submit → poll → download, with live job status panel (jobs keep progressing server-side even if the browser tab is closed).
- Model browser with **FREE/PAID badges and per-SKU pricing details**.
- **Estimated cost before submit** (SKU-aware), actual cost after completion.
- Local gallery: grid of generated clips with metadata view, playback lightbox, poster thumbnails, delete, **remix** (load settings from a saved clip), push-frame-to-input.

API key lives in `.env` (`OPENROUTER_API_KEY`), read only by the Node server process; never displayed or logged.

### Ports

Deliberately different from the image project so both can run side-by-side:

| | Image project | Video project |
|---|---|---|
| Server | 8787 | **8790** |
| Web dev | 5173 | **5174** |

---

## 2. API Reference Summary (verified live 2026-08)

### Endpoints

| Endpoint | Purpose |
|---|---|
| `GET /api/v1/videos/models` | All ~26 video models with capability descriptors + `pricing_skus`. |
| `GET /api/v1/models?output_modalities=video` | General listing; `architecture.input_modalities`, but **pricing is all zeros here** — useless for rates, useful for modalities/description only. |
| `POST /api/v1/videos` | Submit generation job → **202** `{id, polling_url, status:"pending"}` immediately. |
| `GET /api/v1/videos/{jobId}` | Poll job: `pending` / `in_progress` / `completed` / `failed`; on completion includes `unsigned_urls[]` and `usage.cost`. |
| `GET /api/v1/videos/{jobId}/content?index=0` | Download video bytes (**auth required**). `index` for multi-output models. |
| `GET /api/v1/key`, `GET /api/v1/credits` | Key info / remaining credits. |

### Request parameters

| Parameter | Type | UI control |
|---|---|---|
| `model` | string | searchable picker |
| `prompt` | string | textarea (+ global Ctrl+V paste-to-prompt like image app) |
| `duration` | int seconds | stepper/select clamped by `supported_durations` (e.g. Wan 3.0: 2–30 s); free numeric input with warning if descriptor absent |
| `resolution` | enum | from `supported_resolutions`: `480p`,`720p`,`768p`,`1080p`,`1K`,`2K`,`4K` |
| `aspect_ratio` | enum | from `supported_aspect_ratios` (`16:9`,`9:16`,`1:1`,`4:3`,`3:4`,`3:2`,`2:3`,`21:9`,`9:21`) |
| `size` | string | exact `WxH` from `supported_sizes` when published; **mutually exclusive** with resolution+ratio |
| `frame_images` | array | i2v: entries `{type:"image_url",image_url:{url},frame_type:"first_frame"\|"last_frame"}`; allowed frame types from `supported_frame_images`; drag-drop/paste/pick/URL, client-side downscale |
| `input_references` | array | reference-to-video style refs (same picker component); **ignored if `frame_images` present** — UI shows mode badge and disables the unused section |
| `generate_audio` | boolean | shown only if model `generate_audio: true`; default true |
| `seed` | int | shown only if model `seed: true`; randomize toggle |
| `callback_url` | string | HTTPS webhook override — advanced section (optional; polling is our primary mechanism) |
| `provider.options` | object | keyed by provider slug; keys validated against `allowed_passthrough_parameters` (e.g. google-vertex `parameters.personGeneration`, `negativePrompt`) |

### Capability descriptors (per model, verified field set)

`supported_resolutions[]`, `supported_aspect_ratios[]`, `supported_sizes[]`, `supported_durations[]` (ints),
`supported_frame_images[]` (`first_frame`/`last_frame`, may be null ⇒ text-only), `generate_audio: bool`,
`seed: bool`, `creativity`, `upscale_factor` (null on most models — expose as passthrough if ever non-null),
`pricing_skus: Record<string,string>`, `allowed_passthrough_parameters[]`.

⚠️ Unlike the image API there is **no per-provider endpoints endpoint** — capabilities are model-level only.

### Pricing SKUs (heterogeneous — the hard part)

Verified SKU key families across the 26 models:

| SKU pattern | Meaning | Example |
|---|---|---|
| `duration_seconds_480p` / `_720p` / `_1080p` | USD **per second** by resolution tier | wan-3.0: 0.05 / 0.10 / 0.20 |
| `duration_seconds` | flat USD/second | hailuo-3: 0.13 |
| `cents_per_second_output`(+`_720p`,`_1080p`) | **cents**/second, tiered | flux-3-video: 17¢ / 29¢ |
| `cents_per_megapixel_second_precise` / `_creative` | cents per MP·second | flux-video-upscale |
| `video_tokens`(+`_without_audio`,`_with_video_input`) | per-token | seedance: 0.0000035 |
| `minimum_cents_per_generation` | floor cost add-on | aleph-2: 56¢ min |
| `reference_images` | add-on per ref image | hailuo-3: 0.04 |

Estimator rules (§5, Phase 2): pick rate by resolution variant when present; multiply by duration × n;
add per-ref lines; apply minimum floors; **cents SKUs ÷ 100**; label anything token/MP-based "approx";
always show raw SKU breakdown tooltip.

### Responses & billing

- Submit returns 202 immediately; **billing settles at completion** (`usage.cost` in poll response).
- Failure states arrive via poll `status:"failed"` (+`error`) — treat as unbilled unless `usage` present.
- Webhooks exist (`video.generation.completed/failed/cancelled/expired`, HMAC signature) but require a public URL — **out of scope**; polling covers localhost use. Note in code comments.

---

## 3. Architecture

```
web/    React SPA (Vite + TS, hand-rolled CSS)   port 5174
        /api/* proxied to server during dev (vite proxy)
        tabs: Create · Jobs · Gallery · Models
▼
server/ Express + TypeScript (tsx), localhost-only  port 8790
        loads .env, caches discovery responses (TTL ~10 min),
        submits jobs, runs a background poller loop that tracks ALL
        submitted jobs (survives browser close), downloads finished
        videos into data/, serves saved videos back to the web UI
        → https://openrouter.ai/api/v1/videos...
```

```
OpenrouterVideoGenUI/
├─ agents.md  .env(.example)  .gitignore
│             start.bat / start.sh           # adapted ports
├─ scripts/check_key.py                      # copied from image project
├─ server/src/
│  ├─ index.ts       routes: /api/status /api/account /api/models
│  │                 /api/generate (submit)  /api/jobs[/:id]  /api/gallery…
│  ├─ jobs.ts        NEW: persistent job registry + background poller
│  ├─ openrouter.ts  upstream client (videos/models, POST /videos, poll, content)
│  ├─ cache.ts       copied as-is
│  └─ storage.ts     adapted: batches store video files + meta.json
└─ web/src/
   ├─ App.tsx api.ts styles.css main.tsx    # shell adapted from image app
   ├─ lib/{form.ts, estimate.ts, sort.ts}   # estimate rewritten (SKU engine)
   └─ components/                           # CreateView, JobsPanel, GalleryView,
                                            # ModelPicker, ModelDetail, VideoLightbox,
                                            # ParamForm, RefPicker, shared.tsx

data/                            # gitignored gallery store
├─ jobs.json                     # job registry (id, params, status, timestamps)
├─ <timestamp>-<slug>/
│  ├─ meta.json                  # FULL request params + poll history tail + usage.cost
│  └─ video-0.mp4 …              # downloaded content (extension sniffed from Content-Type)
```

### Server-specific design points

1. **Background poller** (`jobs.ts`): every 5 s, iterate non-terminal jobs; GET poll URL with auth;
   on `completed` → download content bytes (auth header!) → write `data/<batch>/video-N.<ext>` +
   `meta.json` → mark done; on `failed` → record error. Registry persisted in `data/jobs.json`
   so restart resumes tracking. Poll interval backs off to 15 s after 3 min, 30 s after 10 min.
2. **Download proxying**: content URLs need the key; server downloads at completion AND exposes
   `GET /api/gallery/:folder/:file` for local playback — browser never touches openrouter.ai.
3. `/api/generate` = submit + register job; returns job id instantly so UI can navigate away.
4. Credits endpoint cached 30 s with `?fresh=1` bypass; credits badge click-to-refresh (parity with image app).

---

## 4. Phases

### Phase 1 — Scaffold, key handling, credits, model browser
- Copy/adapt scaffold from image project (§7). Server: dotenv, `/api/status`, `/api/account`,
  `/api/models` (videos/models merged w/ general listing for input modalities; FREE ⇔ every
  pricing_skus value parses to 0 — note: no free video models expected), discovery cache.
- Web: app shell/tabs/header credits; model list with search, org grouping, modality chips
  (text→video / image→video / reference→video derived from `supported_frame_images`),
  audio badge, duration-range chip, PAID/FREE badge, normalized "from $/sec" figure;
  detail drawer with capability table + SKU pricing table (humanized).

### Phase 2 — Text→video + estimator + job engine
- Descriptor-driven form: prompt, duration (clamped), resolution/ratio selects, size override
  (mutual exclusivity), generate_audio toggle, seed, provider passthrough options editor.
- **SKU-aware cost estimator** (rules in §2) with breakdown tooltip; labeled estimate.
- Submit → 202 → job row appears in Jobs panel (spinner, elapsed, status); background poller
  completes + persists; results panel plays finished clip; request-JSON + actual-cost display.
- Dev/test against cheapest models only (e.g. `heygen/avatar-iv` $0.05/s flat,
  `alibaba/wan-3.0` 480p $0.05/s).

### Phase 3 — Image→video, reference→video, advanced routing
- Frame images: first/last frame pickers gated by `supported_frame_images`; same drag-drop /
  paste / pick / URL + downscale pipeline as image app's RefPicker; mode precedence enforced
  (frames present ⇒ input_references section disabled with explanation badge).
- Reference images for reference-to-video models; count warning (no descriptor ⇒ soft limit 4).
- Advanced section: `provider.options` editor keyed by slug (validated against
  `allowed_passthrough_parameters`), optional callback_url field (marked experimental).

### Phase 4 — Gallery & persistence
- Persist every submitted job (params verbatim) and completed media to `data/`.
- Gallery grid: poster thumbnail (first video frame via `<video preload="metadata">` capture;
  ffmpeg poster extraction optional/later), search/filter/sort by cost/date, playback lightbox
  (video controls, scrub, loop), metadata panel incl. full SKU breakdown + actual cost,
  copy/download/delete, **remix** (repopulate Create form from any saved batch),
  **push frame image to Create input**.

---

## 5. Design rules

1. Capability-driven UI — controls appear/disappear from descriptors only; new models just work.
2. PAID badge ⇔ any nonzero parseable SKU; show humanized rate + raw SKU map in detail drawer.
3. Explicit `size` disables resolution+ratio inputs.
4. Job lifecycle is server-owned: closing the tab never kills a running generation.
5. Errors surfaced with retry; failed jobs marked unbilled unless usage present.
6. Key hygiene: server-side only; content URLs proxied so key never reaches browser.
7. Discovery caching with fail-soft (manual model-slug entry fallback).
8. Estimator honesty: approx labels on token/MP heuristics; raw SKUs always visible.

## 6. Risks

- SKU heterogeneity → estimator must be table-driven with graceful "unknown rate" fallback.
- Long job times (minutes) → poller backoff; UI must communicate elapsed vs expected time.
- Multi-output models (`content?index=N`) → download all indices; gallery shows one card each.
- Some providers may reject durations outside descriptor despite it being advertised → surface API error verbatim with retry.
- `supported_sizes` often null → hide size input rather than guessing dimensions.
- No cancel endpoint documented → offer "abandon tracking" locally, warn it does NOT stop billing.
- Webhooks unusable on localhost → pure polling design (documented decision, revisit only if needed).

## 7. Artifacts copied from OpenrouterImageGenUI (with adaptations)

| Source | Target | Changes |
|---|---|---|
| `server/src/cache.ts` | copy verbatim | none |
| `server/src/storage.ts` | adapt | video extensions, meta schema adds job fields |
| `server/src/openrouter.ts` | adapt | videos endpoints/types; drop SSE bits |
| `server/src/index.ts` | rewrite around | keep route patterns; add jobs.ts integration |
| `.env.example`, `.gitignore`, `scripts/check_key.py` | copy | port numbers |
| `start.bat` / `start.sh` | adapt | ports 8790/5174 |
| `web/src/styles.css` | copy base | new components styled in same idiom |
| `web/src/App.tsx` shell | adapt | tabs Create/Jobs/Gallery/Models; credits badge click-refresh kept |
| `web/src/api.ts` types/fetchers | adapt | VideoModel, JobRecord; drop stream helpers |
| `components/ModelPicker.tsx`, `shared.tsx` (`Badge`, `formatLabel`) | copy near-verbatim | minor type renames |
| `components/ParamForm.tsx` + `RefPicker` | adapt | duration/resolution/frame controls; RefPicker reused for frames+refs |
| `lib/form.ts` | adapt | FormState gains duration/frameImages/mode |
| `lib/stream.ts` | **not copied** | no SSE in video API |
| `lib/estimate.ts` | **rewrite** | SKU engine per §2 |
| `Results.tsx` / `ZoomableLightbox.tsx` | adapt | `<video>` playback, poster, format label (mp4/webp…) |

Implementation order follows phases; each phase ends runnable. **Do not start implementation until explicitly asked.**
