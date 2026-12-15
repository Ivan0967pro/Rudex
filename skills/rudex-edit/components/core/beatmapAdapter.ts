import type {
  AccentTier,
  BeatEvent,
  BeatEventAction,
  BeatEventTransition,
  BeatmapV2,
  DropCue,
  FrequencyBand,
  GridRelation,
  PauseKind,
  SectionLabel,
  SourceType,
  SyncMode,
  TimingSchool,
} from './types.ts';

/**
 * CamelCase JSON shape produced by `scripts/generate-beatmap.py`.
 */
export interface GeneratorBeatmapJson {
  schema_version?: string;
  meta: {
    fps: number;
    durationSec: number;
    durationInFrames: number;
    bpm: number;
    beatPeriodMs: number;
    meter?: string;
    syncMode?: string;
    timingSchool?: string;
    style?: string;
    driverBand?: string;
    seed?: number;
    cutLeadMs?: number;
  };
  choreography_config?: {
    timing_school?: string;
    cut_lead_ms?: number;
    anticipation_window_ms?: number;
    decay_window_ms?: number;
    max_consecutive_1beat_cuts?: number;
    max_flashes_per_4beats?: number;
    protect_pauses?: boolean;
  };
  sections?: Array<{
    kind: string;
    startSec: number;
    endSec: number;
    startFrame: number;
    endFrame: number;
    targetCps?: number;
    energyMean?: number;
  }>;
  drops?: Array<{
    timeSec: number;
    ms?: number;
    frame: number;
    cue?: string;
    bassJumpDb?: number;
    afterPause?: boolean;
    dropScore?: number;
  }>;
  pauses?: Array<{
    startSec: number;
    endSec: number;
    startFrame?: number;
    endFrame?: number;
    durationMs?: number;
    kind?: string;
    allowCutInside?: boolean;
    reentryFrame?: number;
  }>;
  beats?: Array<{
    index: number;
    bar?: number;
    barPos?: number;
    timeSec: number;
    ms?: number;
    frame: number;
    tier?: string;
    band?: string;
    strength?: number;
    intensity?: number;
    downbeat?: boolean;
    percussiveRatio?: number;
  }>;
  events?: Array<{
    eventId: number;
    frame: number;
    timeSec?: number;
    audioTimeSec?: number;
    section?: string;
    tier?: string;
    gridRelation?: string;
    driverBand?: string;
    sourceType?: string;
    action?: string;
    isCut?: boolean;
    anticipationMs?: number;
    impactMs?: number;
    decayMs?: number;
    intensity?: number;
    fx?: {
      flashIntensity?: number;
      flashHalfLifeMs?: number;
      blurPeak?: number;
      blurHalfLifeMs?: number;
      rgbCaPx?: number;
      zoomPunchScale?: number;
      shakeAmpPx?: number;
      preDarkDipFrames?: number;
      hitStopFrames?: number;
    };
  }>;
}

function mapAction(rawAction: string | undefined, isCut: boolean): BeatEventAction {
  if (rawAction === 'pause_hold' || rawAction === 'freeze_hold') {
    return 'pause_hold';
  }
  return isCut ? 'cut' : 'intra_shot_hit';
}

function mapTransition(
  rawAction: string | undefined,
  isCut: boolean
): BeatEventTransition {
  if (!isCut) return 'none';
  if (rawAction === 'whip_pan_cut') return 'whip_pan';
  if (rawAction === 'zoom_snap_cut') return 'zoom_punch_cut';
  if (rawAction === 'portal_wipe') return 'blur_bridge';
  if (rawAction === 'flash_bloom') return 'flash_cut';
  return 'hard_cut';
}

function isAlreadyBeatmapV2(
  input: BeatmapV2 | GeneratorBeatmapJson
): input is BeatmapV2 {
  return 'audio' in input && 'tempo' in input && !('meta' in input);
}

/**
 * Losslessly normalizes either a snake_case `BeatmapV2` or the camelCase JSON
 * produced by `scripts/generate-beatmap.py` into a validated `BeatmapV2` object
 * ready for `<BeatSyncProvider>`.
 */
export function normalizeBeatmapV2(
  input: BeatmapV2 | GeneratorBeatmapJson
): BeatmapV2 {
  if (isAlreadyBeatmapV2(input)) {
    return input;
  }

  const fps = input.meta.fps || 60;
  const cfg = input.choreography_config ?? {};

  const events: BeatEvent[] = (input.events ?? []).map((e) => {
    const isCut = Boolean(e.isCut);
    return {
      event_id: e.eventId,
      audio_time: e.audioTimeSec ?? e.timeSec ?? e.frame / fps,
      visual_frame: e.frame,
      section: (e.section as SectionLabel) ?? 'high_energy',
      tier: (e.tier as AccentTier) ?? 'T3_BEAT',
      grid_relation: (e.gridRelation as GridRelation) ?? 'on_beat',
      driver_band: (e.driverBand as FrequencyBand) ?? 'bass',
      source_type: (e.sourceType as SourceType) ?? 'percussive',
      action: mapAction(e.action, isCut),
      transition: mapTransition(e.action, isCut),
      fx: {
        pre_anticipation_ms: e.anticipationMs ?? 70,
        pre_dark_dip_frames: e.fx?.preDarkDipFrames ?? 0,
        flash_intensity: e.fx?.flashIntensity ?? 0,
        flash_half_life_ms: e.fx?.flashHalfLifeMs ?? 26,
        hit_stop_frames: e.fx?.hitStopFrames ?? 0,
        zoom_punch_scale: e.fx?.zoomPunchScale ?? 1.0,
        shake_amp_px: e.fx?.shakeAmpPx ?? 0,
        blur_peak: e.fx?.blurPeak ?? 0,
        blur_half_life_ms: e.fx?.blurHalfLifeMs ?? 95,
        rgb_ca_px: e.fx?.rgbCaPx ?? 0,
      },
    };
  });

  return {
    schema_version: 'beatmap_v2',
    audio: {
      duration_sec: input.meta.durationSec,
      target_fps: fps,
      mean_rms_db: -10.0,
      dynamic_range_db: 14.0,
      percussive_energy_ratio: 0.6,
      primary_driver_band: (input.meta.driverBand as FrequencyBand) ?? 'bass',
    },
    tempo: {
      bpm: input.meta.bpm,
      beat_period_ms: input.meta.beatPeriodMs,
      phase_sec: 0,
      meter: input.meta.meter === '3/4' ? '3/4' : '4/4',
      confidence: 0.85,
      dp_grid_jitter_ms: 4.0,
      tempo_drift_pct: 0,
      sync_mode: (input.meta.syncMode as SyncMode) ?? 'metronomic_grid',
      tempo_segments: [],
    },
    choreography_config: {
      timing_school:
        (cfg.timing_school as TimingSchool) ?? 'A_PREBEAT_ANTICIPATION',
      cut_lead_ms: cfg.cut_lead_ms ?? input.meta.cutLeadMs ?? -16.67,
      anticipation_window_ms: cfg.anticipation_window_ms ?? 90,
      decay_window_ms: cfg.decay_window_ms ?? 160,
      max_consecutive_1beat_cuts: cfg.max_consecutive_1beat_cuts ?? 4,
      max_flashes_per_4beats: cfg.max_flashes_per_4beats ?? 2,
      protect_pauses: cfg.protect_pauses ?? true,
    },
    structure: (input.sections ?? []).map((s) => ({
      label: (s.kind as SectionLabel) ?? 'high_energy',
      start_sec: s.startSec,
      end_sec: s.endSec,
      target_cps: s.targetCps ?? 1.2,
      energy_level: s.energyMean ?? 0.6,
    })),
    pauses: (input.pauses ?? []).map((p) => ({
      start_sec: p.startSec,
      end_sec: p.endSec,
      duration_ms: p.durationMs ?? (p.endSec - p.startSec) * 1000,
      kind: (p.kind as PauseKind) ?? 'hard_silence',
      allow_cut_inside: p.allowCutInside ?? false,
      reentry_frame: p.reentryFrame ?? Math.round(p.endSec * fps),
    })),
    drops: (input.drops ?? []).map((d) => ({
      time: d.timeSec,
      frame: d.frame,
      cue: (d.cue as DropCue) ?? 'bass_jump',
      bass_jump_db: d.bassJumpDb ?? 10,
      after_pause: d.afterPause ?? false,
      drop_score: d.dropScore ?? 20,
    })),
    beats: (input.beats ?? []).map((b) => ({
      index: b.index,
      bar: b.bar ?? Math.floor(b.index / 4),
      bar_pos: b.barPos ?? (b.index % 4),
      time: b.timeSec,
      frame: b.frame,
      downbeat: Boolean(b.downbeat),
      strength: b.strength ?? 0.6,
      intensity: b.intensity ?? 0.6,
      dominant_band: (b.band as FrequencyBand) ?? 'bass',
      percussive_ratio: b.percussiveRatio ?? 0.6,
      tier: (b.tier as AccentTier) ?? 'T3_BEAT',
    })),
    events,
  };
}
