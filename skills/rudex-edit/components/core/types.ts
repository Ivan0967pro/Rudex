/**
 * Core TypeScript definitions for Beatmap v2, the Strict 7-Layer Compositing Stack,
 * velocity-coupled optical buses, and FPS/resolution-invariant effect envelopes.
 */

export type AccentTier = 'T1_DROP' | 'T2_MAJOR' | 'T3_BEAT' | 'T4_SUB';

export type FrequencyBand = 'sub' | 'bass' | 'low_mid' | 'high_mid' | 'air';

export type SourceType = 'percussive' | 'harmonic' | 'hybrid';

export type GridRelation =
  | 'on_beat'
  | 'offbeat_8th'
  | 'syncopated_16th'
  | 'pause_reentry'
  | 'onset_free'
  | 'off_grid';

export type TimingSchool = 'A_PREBEAT_ANTICIPATION' | 'B_ONBEAT_DIP_REVEAL' | 'C_RUBATO_ONSET_LOCK' | 'D_TEMPO_SWITCH_PIECEWISE' | 'E_SYNCOPATED_ACCENT';

export type SyncMode =
  | 'metronomic_grid'
  | 'tempo_switch_piecewise'
  | 'rubato_onset_only';

export type SectionLabel =
  | 'intro'
  | 'build'
  | 'pause_pre_drop'
  | 'drop'
  | 'high_energy'
  | 'breakdown'
  | 'outro';

export type PauseKind = 'hard_silence' | 'breath_or_bass_dropout';

export type DropCue = 'bass_jump' | 'post_pause_slam' | 'spectral_tilt_drop' | 'sustained_bass_drop' | 'manual_override';

export type BeatEventAction =
  | 'cut'
  | 'intra_shot_hit'
  | 'pause_hold'
  | 'stutter_burst';

export type BeatEventTransition =
  | 'hard_cut'
  | 'whip_pan'
  | 'zoom_punch_cut'
  | 'flash_cut'
  | 'blur_bridge'
  | 'none';

export interface BeatmapAudioInfo {
  duration_sec: number;
  target_fps: number;
  mean_rms_db: number;
  dynamic_range_db: number;
  percussive_energy_ratio: number;
  primary_driver_band: FrequencyBand;
}

export interface TempoSegment {
  start_sec: number;
  end_sec: number;
  bpm: number;
  phase_sec: number;
}

export interface BeatmapTempo {
  bpm: number;
  beat_period_ms: number;
  phase_sec: number;
  meter: '4/4' | '3/4';
  confidence: number;
  dp_grid_jitter_ms: number;
  tempo_drift_pct: number;
  sync_mode: SyncMode;
  tempo_segments: TempoSegment[];
}

export interface ChoreographyConfig {
  timing_school: TimingSchool;
  cut_lead_ms: number;
  anticipation_window_ms: number;
  decay_window_ms: number;
  max_consecutive_1beat_cuts: number;
  max_flashes_per_4beats: number;
  protect_pauses: boolean;
}

export interface SectionMarker {
  label: SectionLabel;
  start_sec: number;
  end_sec: number;
  target_cps: number;
  energy_level: number;
}

export interface PauseRange {
  start_sec: number;
  end_sec: number;
  duration_ms: number;
  kind: PauseKind;
  allow_cut_inside: boolean;
  reentry_frame: number;
}

export interface DropMarker {
  time: number;
  frame: number;
  cue: DropCue;
  bass_jump_db: number;
  after_pause: boolean;
  drop_score: number;
}

export interface BeatMarker {
  index: number;
  bar: number;
  bar_pos: number;
  time: number;
  frame: number;
  downbeat: boolean;
  strength: number;
  intensity: number;
  dominant_band: FrequencyBand;
  percussive_ratio: number;
  tier: AccentTier;
}

export interface TransientMarker {
  time: number;
  frame?: number;
  strength: number;
  dominant_band: FrequencyBand;
  source_type: SourceType;
  grid_relation: GridRelation;
  tier: AccentTier;
}

export interface BeatEventFx {
  pre_anticipation_ms: number;
  pre_dark_dip_frames: number;
  flash_intensity: number;
  flash_half_life_ms: number;
  hit_stop_frames: number;
  zoom_punch_scale: number;
  shake_amp_px: number;
  blur_peak: number;
  blur_half_life_ms: number;
  rgb_ca_px: number;
}

export interface BeatEvent {
  event_id: number;
  audio_time: number;
  visual_frame: number;
  section: SectionLabel | string;
  tier: AccentTier;
  grid_relation: GridRelation;
  driver_band: FrequencyBand;
  source_type: SourceType;
  action: BeatEventAction;
  transition: BeatEventTransition;
  fx: BeatEventFx;
}

export interface BeatmapV2 {
  primary_drop?: DropMarker | null;
  single_shot?: boolean;
  style?: string;
  seed?: number;
  schema_version: 'beatmap_v2';
  audio: BeatmapAudioInfo;
  tempo: BeatmapTempo;
  choreography_config: ChoreographyConfig;
  structure: SectionMarker[];
  pauses: PauseRange[];
  drops: DropMarker[];
  beats: BeatMarker[];
  transients?: TransientMarker[];
  events: BeatEvent[];
}

/** Strict 7-Layer Compositing Stack slots (bottom-to-top). */
export type LayerSlot =
  | 'bg'          // Layer 0: Background plate / studio void / strobe canvas
  | 'depth'       // Layer 1: Midground 2.5D/3D planes, occluded roto type, PiP/cards
  | 'hero'        // Layer 2: Foreground hero subject / rotoscoped alpha matte + shadow
  | 'worldType'   // Layer 3: World-integrated typography, HUD & tracked vectors
  | 'camera'      // Layer 4: Virtual camera transform & time remap
  | 'opticalBus'  // Layer 5: Lens / optical impact stack (mirrored UV, blur, warp, CA, flash, strobe)
  | 'finishing';  // Layer 6: Master grade, 45° halftone, letterbox/rounded chrome, watermark

/** Canonical half-lives & timing windows in milliseconds (never frame counts). */
export interface EffectEnvelope {
  attackMs: number;
  holdMs: number;
  decayMs: number;
  halfLifeMs?: number;
}

/** Instantaneous virtual camera / speed-ramp velocity in viewport-normalized units per second. */
export interface CameraVelocity {
  /** Horizontal translation velocity in px/sec (at current viewport scale). */
  vx: number;
  /** Vertical translation velocity in px/sec (at current viewport scale). */
  vy: number;
  /** Scale/zoom rate (dScale/dt in 1/sec, positive = zoom in). */
  vz: number;
  /** Z-rotation rate in degrees/sec. */
  vRotDeg: number;
  /** Normalized scalar magnitude in [0, 2+] suitable for driving blur/CA buses. */
  magnitude: number;
}

/** Common props shared across all visual effects, cameras, and transitions. */
export interface CommonEffectProps {
  /** Master strength multiplier in [0, 2], default 1. */
  intensity?: number;
  /** Toggle effect on/off cleanly without unmounting children. */
  enabled?: boolean;
  /** Deterministic PRNG seed. */
  seed?: number;
}

/** Trigger source props allowing either explicit timestamps/frames OR BeatSyncProvider subscription. */
export interface BeatTriggerProps {
  /** Explicit trigger timestamps in milliseconds (takes precedence over BeatSyncProvider when provided). */
  triggerTimesMs?: number[];
  /** Explicit trigger frame numbers (converted dynamically via fps). */
  triggerFrames?: number[];
  /** Accent tiers to subscribe to when using BeatSyncProvider. */
  tiers?: AccentTier[];
  /** Frequency bands to filter BeatSyncProvider events by. */
  bands?: FrequencyBand[];
}

export interface ActiveBeatEvent {
  event: BeatEvent;
  /** Time of visual impact in ms (after applying timing school lead offset). */
  impactTimeMs: number;
  /** Signed delta: currentTimeMs - impactTimeMs (negative = anticipation, positive = aftershock). */
  dtMs: number;
}

export interface TierImpulses {
  t1: number;
  t2: number;
  t3: number;
  t4: number;
}

export interface BandEnergy {
  sub: number;
  bass: number;
  low_mid: number;
  high_mid: number;
  air: number;
}

export interface BeatSyncState {
  frame: number;
  fps: number;
  timeMs: number;
  timeSec: number;
  bpm: number;
  beatPeriodMs: number;
  /** Index of the most recent beat (or -1 before beat 0). */
  beatIndex: number;
  /** Normalized phase within the current beat in [0, 1). */
  beatPhase: number;
  /** Current 1-based position in the bar (1..4 in 4/4, 1..3 in 3/4). */
  barPos: number;
  /** Fast-decaying downbeat impulse [0, 1] on bar downbeats. */
  downbeatPulse: number;
  /** Fast-decaying general beat pulse [0, 1]. */
  beatPulse: number;
  /** Per-tier impulse envelopes [0, 1]. */
  tiers: TierImpulses;
  /** Frequency-band impulses [0, 1] driven by active beat/event bands. */
  bands: BandEnergy;
  /** Aggregate optical envelopes using measured ERP half-lives (25ms flash, 60ms CA, 65ms recoil, 105ms blur). */
  flashEnvelope: number;
  blurEnvelope: number;
  caEnvelope: number;
  recoilEnvelope: number;
  /** Pre-flash dark dip amount [0, 1] (School B or explicit pre_dark_dip_frames). */
  preDarkDip: number;
  /** Active Beatmap events within the anticipation/decay window around current frame. */
  activeEvents: ActiveBeatEvent[];
  /** Most dominant active event right now, if any. */
  primaryEvent: ActiveBeatEvent | null;
  /** Current structural section. */
  section: SectionMarker | null;
  /** Current musical pause state. */
  inPause: boolean;
  activePause: PauseRange | null;
  pauseProgress: number;
}
