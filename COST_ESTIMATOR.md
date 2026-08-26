# Cost Estimation Engine Documentation

This document describes how video generation costs are calculated and estimated in `OpenrouterVideoGenUI`.

OpenRouter uses heterogeneous pricing structures across video providers (flat USD/second, tiered resolution rates, cents-based rates, spatiotemporal diffusion tokens, and per-reference add-ons). The estimation engine in [`web/src/lib/estimate.ts`](file:///N:/AI/ai_coder/OpenrouterVideoGenUI/web/src/lib/estimate.ts) unifies these into an accurate, pre-submission estimate.

---

## 1. Overview of SKU Families

Each video model exposes a `pricing_skus` dictionary returned by `GET /api/v1/videos/models`. The estimator resolves pricing using the following priority order:

```mermaid
graph TD
    A[Start Estimate] --> B{Modality-Specific Rate?<br/>i2v / t2v}
    B -- Yes --> R[Apply Specific Rate]
    B -- No --> C{Audio + Resolution Rate?<br/>Veo etc.}
    C -- Yes --> R
    C -- No --> D{Tiered USD / Second?<br/>480p / 720p / 1080p}
    D -- Yes --> R
    D -- No --> E{Cents / Second?<br/>cents_per_video_output_second_*}
    E -- Yes --> R
    E -- No --> F{Flat USD / Second?<br/>duration_seconds}
    F -- Yes --> R
    F -- No --> G{Token-Based Diffusion?<br/>video_tokens_*}
    G -- Yes --> H[Compute Spatiotemporal Tokens]
    H --> R
    G -- No --> I{Megapixel-Based?<br/>cents_per_megapixel_second_*}
    I -- Yes --> J[Compute MP x Rate]
    J --> R
    R --> K[Add Reference Image Costs]
    K --> L[Enforce Minimum Floor if present]
    L --> M[Final Estimated Cost]
```

---

## 2. Calculation Rules by SKU Family

### A. Flat & Tiered USD per Second
Standard per-second rates directly multiplied by the generation duration:
- **Keys**: `duration_seconds`, `duration_seconds_480p`, `duration_seconds_720p`, `duration_seconds_1080p`, `duration_seconds_4k`
- **Formula**:
  $$\text{Base Cost} = \text{Rate}_{\text{res}} \times \text{Duration (seconds)}$$
- **Example**: `alibaba/wan-3.0` at 480p ($0.05/s) for 2s:
  $$0.05 \times 2 = \$0.10$$

### B. Modality-Specific Rates (Text-to-Video vs. Image-to-Video)
Some models charge different rates when an input frame is supplied (`isImageToVideo = true`):
- **Keys**:
  - Text-to-Video: `text_to_video_duration_seconds_480p`, `_720p`, `_1080p`
  - Image-to-Video: `image_to_video_duration_seconds_720p`, `_1080p`
- **Formula**:
  $$\text{Base Cost} = \text{Rate}_{\text{modality, res}} \times \text{Duration}$$

### C. Audio-Aware Tiered Rates
Models such as Google Veo vary rates based on audio generation and resolution:
- **Keys**:
  - With Audio: `duration_seconds_with_audio`, `duration_seconds_with_audio_720p`, `duration_seconds_with_audio_4k`
  - Without Audio: `duration_seconds_without_audio`, `duration_seconds_without_audio_720p`, `duration_seconds_without_audio_4k`

### D. Cents-per-Second Rates (`÷ 100`)
Cents-denominated SKUs are normalized to dollars:
- **Keys**: `cents_per_video_output_second_480p`, `_720p`, `_1080p`, `cents_per_second_output`, `cents_per_second_output_720p`, `_1080p`
- **Formula**:
  $$\text{Base Cost} = \left(\frac{\text{Cents Rate}}{100}\right) \times \text{Duration}$$
- **Example**: `black-forest-labs/flux-3-video` (29¢/s at 1080p) for 5s:
  $$\frac{29}{100} \times 5 = \$1.45$$

---

## 3. Spatiotemporal Token-Based Pricing (e.g. Seedance)

### Theoretical Model
Modern video diffusion models (DiT / 3D VAE) encode video into spatial and temporal latent patches:
1. **Spatial Patches**: For a frame of size $W \times H$ with $16 \times 16$ spatial patch size:
   $$\text{Spatial Tokens per Frame} = \left(\frac{W}{16}\right) \times \left(\frac{H}{16}\right)$$
2. **Temporal Compression**: Video diffusion models compress 24 fps to ~6 latent steps/sec.
3. **Total Tokens per Second**:

| Resolution | Dimensions (16:9) | Spatial Tokens / Frame | Latent Tokens / Second |
|---|---|---|---|
| **480p** | $854 \times 480$ | $53 \times 30 = 1,590$ | **~10,000** |
| **720p** | $1280 \times 720$ | $80 \times 45 = 3,600$ | **~22,000** |
| **1080p / 1K** | $1920 \times 1080$ | $120 \times 67.5 = 8,100$ | **~49,000** |
| **2K** | $2560 \times 1440$ | $160 \times 90 = 14,400$ | **~90,000** |
| **4K** | $3840 \times 2160$ | $240 \times 135 = 32,400$ | **~195,000** |

### Formula
$$\text{Base Cost} = \text{Duration} \times \text{TokensPerSec}_{\text{res}} \times \text{PricePerToken}$$

### Verified Live Example: `bytedance/seedance-1-5-pro`
- **SKU**: `video_tokens = 0.0000024` ($0.0000024 / token)
- **Parameters**: 10 seconds, `1080p`, audio enabled
- **Calculation**:
  $$10 \text{ s} \times 49,000 \text{ tokens/s} = 490,000 \text{ tokens}$$
  $$490,000 \times \$0.0000024 = \mathbf{\$1.176}$$
- **Actual OpenRouter Billed Usage**: **$1.17126** *(Match within 0.4%)*.

---

## 4. Megapixel-Second Pricing (e.g. FLUX Video Upscale)

- **Keys**: `cents_per_megapixel_second_precise`, `cents_per_megapixel_second_creative`
- **Megapixel Table**:
  - 480p: ~0.41 MP
  - 720p: ~0.92 MP
  - 1080p: ~2.07 MP
  - 4K: ~8.29 MP
- **Formula**:
  $$\text{Base Cost} = \left(\frac{\text{Cents Rate}}{100}\right) \times \text{Megapixels}_{\text{res}} \times \text{Duration}$$

---

## 5. Add-Ons & Floor Minimums

### A. Reference Images
Additional reference images incur extra per-image processing costs:
- **Keys**: `reference_images` ($X flat), `cents_per_image_input` ($C$ cents)
- **Formula**:
  $$\text{Add-On} = \text{RefCount} \times \text{RefPrice}$$

### B. Minimum Generation Floors
Certain providers enforce a minimum billing threshold per job:
- **Key**: `minimum_cents_per_generation`
- **Formula**:
  $$\text{Final Cost} = \max\left(\text{Base Cost} + \text{Add-Ons},\; \frac{\text{minimum\_cents\_per\_generation}}{100}\right)$$
- **Example**: `runway/aleph-2` has a minimum generation floor of 56¢ ($0.56).

---

## 6. UI Integration & Tooltips

In the web interface:
1. **Live Header**: Displays the estimated cost in green (e.g. `~$1.18` or `$0.10`).
2. **Breakdown Tooltip / Helper**: Hovering over or inspecting the estimate shows the exact formula applied:
   ```
   10s × ~$0.1176/s (~49,000 tok/s @ $0.0000024/tok) = $1.176
   ```
3. **Model Browser**: Displays normalized `from $/sec` rates and complete humanized rate tables for every model.
