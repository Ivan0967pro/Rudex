# Beat-Sync DSP, Beatmap v2 Choreography, FFmpeg Mastering & Visual QA

---

## 1. Timing Schools (`A`–`E`) & Beatmap v2 Contract

Human auditory processing reaches the cortex `~20–30 ms` faster than visual processing. `rudex-edit-cli.js generate-beatmap` explicitly supports all 5 timing schools (`A`–`E`) and **throws a clear error** for any unsupported school value:

| Timing School | Cut Lead vs. Beat | Behavior & Best Use |
|---|---|---|
| **School A (Default)** | **`-16 ms`** (`-1f @ 60fps`) | Crisp beat slams, `S2` motion-gfx, `S3` carousel, `S5` strobe, `S7` micro-120hz, **`S8` puppet-headbop** |
| **School B** | **`+40 ms`** | `S1` radial flash-zoom, `S4` pop-art snap, liquid-warp bridges, on-beat dark-dip reveals |
| **School C (Rubato)** | **`-3 ms`** (onset-locked) | `confidence < 0.12` ballads, cinematic scores, vocal monologues (`S6`) |
| **School D (Tempo Switch)** | **`-12 ms`** (piecewise BPM) | Slowed-down drops (`tempo_drift_pct > 10%`, `S5`) |
| **School E (Syncopated)** | **`-8 ms`** (syncopated accents) | Phonk, reggaeton, double-kick fills, offbeat snaps (`S3`) |

---

Fresh analysis includes independent local attacks. C drives visual events from those attacks. E keeps the base rhythm and can add one strong intra-shot accent between beats. Both fall back to the original beat grid with legacy analysis lacking transients. The S8 puppet follows the base beat grid. Its camera and optical events may follow visual accents separately. Review the draft, especially on sparse music.

## 2. Zero-Dependency Node.js Audio DSP (`rudex-edit-cli.js`)

### Step 1: Analyze Audio
```bash
node scripts/rudex-edit-cli.js analyze-audio track.mp3 -o work/audio-analysis.json --fps 60 --wav-out work/track.wav [--drop-sec 9.19]
```
Key DSP guarantees:
1. **Unbiased Overlap-Normalized ACF + Ellis Prior:** Eliminates half-BPM octave errors (`65` vs `130`).
2. **Adaptive Piecewise Tempo-Switch Scan:** Scans split candidates across `20%..80%` of track duration (instead of a blind 50% midpoint) and builds a unified beat grid honoring each `tempo_segments` BPM and phase when `sync_mode === "tempo_switch_piecewise"`.
3. **Sustained `primary_drop` vs. Local `drop_candidates`:**
   - `drop_candidates` lists local and phrase energy jumps across the track.
   - `primary_drop` selects the **single strongest sustained bass + RMS phrase launch** (comparing `~2.2s` pre vs. post energy and snapping to the **first downbeat** of the loud plateau), preventing quiet intro accents from hijacking the main drop!
   - Pass `--drop-sec <sec>` to lock `primary_drop` manually after verifying by ear.
4. **Pause Detection & 4-Tier Accents:** Detects `>= 65 ms` musical pauses and classifies beats into `T1_DROP`, `T2_MAJOR`, `T3_BEAT`, and `T4_SUB`. Always export `--wav-out work/track.wav` for sample-accurate Remotion `<Audio>` seeking.

### Step 2: Generate Deterministic Beatmap v2
```bash
node scripts/rudex-edit-cli.js generate-beatmap work/audio-analysis.json \
  -o work/beatmap.json --fps 60 --style puppet-headbop --school A --seed 42 [--allow-cuts] [--single-shot] [--drop-sec 9.19]
```

- **S8 (`puppet-headbop`) Single-Shot Default:** Emits `single_shot: true` with **`0` cuts** and rich `intra_shot_hit` beat cues (headbop impulse, squash/stretch, camera punch) so a continuous 2D puppet animation is never chopped into 17 arbitrary cuts. Pass `--allow-cuts` only when multi-shot cutting is explicitly wanted.
- **6 Anti-Monotony Guardrails** (for multi-shot styles):
  1. 3-slot LRU transition cooldown.
  2. Global flash cap (`0` in intro, `<= 1` per 2 beats in high energy, `<= 2` per 4 beats in drop).
  3. Shot-length entropy (`<= 4` consecutive 1-beat cuts outside climax).
  4. Automatic `intra_shot_hit` on skipped beats inside held shots.
  5. Silence-protection lock (`0` cuts inside `[pause_start + 30 ms, pause_end - 30 ms]`).
  6. Stutter budget (`<= 1` `<150 ms` micro-cut burst per 8 beats).

---

## 3. Measure-and-Verify FFmpeg Mastering Recipes

```bash
node scripts/rudex-edit-cli.js master-ffmpeg raw.mp4 -o final.mp4 --fps 60 --loudnorm --crf 17
```
Enforces:
- Strict CFR + universal TV-range pixel format: `scale=in_range=auto:out_range=tv,format=yuv420p` + `-color_range tv`
- Streaming loudness (`--loudnorm`): `-af "loudnorm=I=-14:TP=-1.5:LRA=11" -ar 48000`
- H.264 delivery (`libx264 -preset slow -crf 17 -movflags +faststart`, AAC `192k`)
- Optional flags: `--aspect 9:16 | 1:1 | 16:9`, `--grain 6`, `--prores` (ProRes HQ `yuv422p10le` intermediate).

---

## 4. Strict Automated + Visual QA Protocol

```bash
node scripts/rudex-edit-cli.js validate-render final.mp4 --beatmap work/beatmap.json --out-dir work/qa [--key-poses]
```

### Automated Telemetry (`work/qa/qa_report.json` — `rudex_qa_v2`)
Separates **`technical_ok`** (automated telemetry pass/fail) from **`visual_qa_required: true`** (mandatory human/agent visual check):
1. **Container & Stream Integrity:** CFR lock (`r_fps ≈ avg_fps`), `yuv420p`, non-zero duration.
2. **Strict Black-Video Rejection:** Fails (`technical_ok: false`) if `black_ratio >= 0.5` (an all-black video with valid audio can NEVER pass!) or if unexpected black runs `>= 0.35s` occur outside brief intro/outro fades (`<= 0.65s`) or explicit `allowed_blackouts`.
3. **Freeze Detection (Including Trailing Unclosed Freezes):** Parses `freezedetect` including unclosed trailing `freeze_start` intervals without `freeze_end`, flagging freezes before `85%` of duration.
4. **Audio Health:** Checks stream presence, clipping (`peak_db > -0.1 dBFS`), and near-silence (`rms_db < -55 dBFS`).
5. **Verified Contact Sheets (FFmpeg exit status & file existence verified):**
   - `overview_qa.jpg` — `4×4` evenly spaced full-timeline overview.
   - `cut_verify.jpg` — `[cut-1, cut, cut+1]` strip for up to `12` `sampled_cuts` (when `sampled_cuts > 0`).
   - `key_poses_qa.jpg` — Automatically generated whenever `sampled_cuts === 0` (e.g. single-shot `S8` headbop) or `--key-poses` is passed, sampling intro, pre-drop, `primary_drop`, post-drop apex, mid-drop, and outro frames!

### Visual Self-Correction Gate (Open Contact Sheets via `read_file`)
| Gate | Pass Criterion |
|---|---|
| **Framing & Clipped Edges** | `0` rectangular cut-off limbs/hair drifting into frame |
| **Alpha & Joint Integrity** | `0` white/grey cutout halos; neck, hair, and ears stay cleanly anchored during peak headbop bends |
| **Timing & Act Contrast** | Clear energy/framing shift right on `primary_drop`; `cut_verify.jpg` splices land cleanly on cuts |
| **Optical & Text Hygiene** | `0` black corner wedges; exposure flashes preserve detail; headlines legible at 25% scale |
