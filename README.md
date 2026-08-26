# OpenRouter Video Generation GUI

A local web application (React + Node/Express proxy) for generating AI videos via OpenRouter's **asynchronous Video API**.

Supports **Text-to-Video**, **Image-to-Video** (`first_frame` / `last_frame`), and **Reference-to-Video** (`input_references`) with dynamic capability-driven forms, real-time background job tracking, local media persistence, and SKU-aware cost estimation.

---

## Features

- **Async Job Engine**: Generates asynchronously (`POST /videos` → 202 Accepted); a background server poller continuously tracks jobs in `data/jobs.json` and downloads finished video files even if the browser is closed.
- **Dynamic Capability-Driven UI**: Automatically adapts form controls (durations, resolutions, aspect ratios, custom sizes, audio support, and deterministic seeds) based on each model's advertised capabilities.
- **SKU-Aware Cost Estimator**: Live pre-generation cost estimate supporting tiered USD/sec, cents/sec, spatiotemporal diffusion tokens, and per-reference add-ons.
- **Model Browser**: Search and compare all ~26 video models with modality chips, duration ranges, audio indicators, and humanized pricing tables.
- **Persistent Local Gallery**: Completed videos and full request/response metadata are saved to `data/YYYY-MM-DD/`. Includes search, model filtering, and multi-mode sorting (Newest, Oldest, Cost, Duration).
- **Creative Workflows**:
  - **↺ Remix**: Repopulate parameters from any past job or saved video back into the Create tab.
  - **↳ Push Frame to Input**: Capture the current video frame and immediately use it as the first frame for your next generation.
- **Privacy & Security**: API keys live only in `.env` and are used exclusively by the local server process — never sent to the browser or logged.

---

## Ports

| Service | Port | Description |
|---|---|---|
| **Backend Server** | `8790` | Express API proxy & background poller |
| **Web Dev Client** | `5174` | Vite + React frontend |

*(Configured on dedicated ports to run side-by-side with OpenrouterImageGenUI without conflicts).*

---

## Prerequisites

- **Node.js**: v18.0+ (with `npm`)
- **OpenRouter API Key**: Set in `.env`

---

## Quick Start

### 1. Configure API Key
Create a `.env` file in the project root:
```env
OPENROUTER_API_KEY=sk-or-v1-xxxxxxxxxxxxxxxxxxxx
PORT=8790
```

### 2. Run with One Click
- **Windows**: Double-click `start.bat` or run:
  ```powershell
  .\start.bat
  ```
- **macOS / Linux**: Run:
  ```bash
  chmod +x start.sh
  ./start.sh
  ```

Once started, open `http://localhost:5174` in your browser.

---

## Manual Installation & Development

### Server
```bash
cd server
npm install
npm run dev        # Starts server on http://127.0.0.1:8790
```

### Web Frontend
```bash
cd web
npm install
npm run dev        # Starts Vite dev server on http://127.0.0.1:5174
```

---

## Production Build

### 1. Build Web Assets
```bash
cd web
npm run build      # Outputs production bundle to web/dist/
```

### 2. Build / Typecheck Server
```bash
cd server
npm run build      # Typechecks backend TypeScript
```

---

## Project Structure

```
OpenrouterVideoGenUI/
├── .env                  # OpenRouter API Key (gitignored)
├── .env.example          # Environment template
├── start.bat / start.sh  # Launch scripts for server & web
├── COST_ESTIMATOR.md     # Detailed documentation of cost estimation engine
├── scripts/              # Verification and testing helper scripts
├── server/               # Express backend
│   └── src/
│       ├── index.ts      # Express routes & entry point
│       ├── jobs.ts       # Persistent job tracker & background poller
│       ├── openrouter.ts # OpenRouter Video API client
│       ├── storage.ts    # Date-partitioned video & metadata persistence
│       └── cache.ts      # In-memory TTL discovery cache
├── web/                  # React frontend (Vite + TypeScript)
│   └── src/
│       ├── App.tsx       # Main app layout, tab routing & state sync
│       ├── api.ts        # Typed client API methods
│       ├── styles.css    # Dark-themed custom styles
│       ├── lib/
│       │   ├── estimate.ts # SKU pricing & token estimation engine
│       │   ├── form.ts     # Form state & mutual exclusivity logic
│       │   └── sort.ts     # Multi-mode model sorter
│       └── components/   # CreateView, GalleryView, JobsPanel,
│                         # ModelsBrowser, VideoLightbox, ParamForm, RefPicker
└── data/                 # Local video storage & job registry (gitignored)
    ├── jobs.json         # Background job registry
    └── YYYY-MM-DD/       # Date-partitioned video clips (.mp4) and metadata (.json)
```

---

## Documentation

- See [`COST_ESTIMATOR.md`](./COST_ESTIMATOR.md) for details on how SKU prices and spatiotemporal diffusion tokens are calculated.
- See [`AGENTS.md`](./AGENTS.md) for architectural specifications and design decisions.
