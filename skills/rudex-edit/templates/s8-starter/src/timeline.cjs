"use strict";

// Shared between the Remotion composition and the offline draft renderer.
function planScene(map, canvas, aspect = 'source') {
  const fps = Number(map.audio?.target_fps);
  const duration = Number(map.audio?.duration_sec);
  const ratios = { '1:1': 1, '9:16': 9/16, '16:9': 16/9, '4:3': 4/3, '3:4': 3/4, '4:5': 4/5 };
  const ratio = aspect === 'source' ? canvas.width / canvas.height : ratios[aspect];
  if (![fps, duration, ratio].every(v => Number.isFinite(v) && v > 0) || ratio < 0.125 || ratio > 8) {
    throw new Error('Invalid timeline, canvas or aspect ratio');
  }
  const even = x => Math.max(2, Math.round(x / 2) * 2);
  const width = even(1080 * Math.max(1, ratio));
  const height = even(1080 / Math.min(1, ratio));
  const durationInFrames = Math.max(1, Math.round(duration * fps));
  // A null marker denotes an unconfirmed drop. Do not use the heuristic section in that case.
  const hit = map.primary_drop === null ? undefined : map.primary_drop?.time ?? map.structure?.find(s => s.label === 'drop')?.start_sec;
  const hasDrop = Number.isFinite(hit) && hit >= 0 && hit < duration;
  const drop = hasDrop ? hit : duration / 2;
  const local = map.tempo?.tempo_segments?.find(s => drop >= s.start_sec && drop < s.end_sec);
  const bpm = Number(local?.bpm || map.tempo?.bpm);
  const beat = bpm > 0 && Number.isFinite(bpm) ? 60 / bpm : 0.5;
  const length = Math.min(durationInFrames, Math.max(1, Math.round(4 * beat * fps)));
  const start = Math.max(0, Math.min(durationInFrames - length, Math.round(drop * fps - length/2)));
  return { fps, width, height, durationInFrames, hasDrop, drop, beat, start, end:start + length - 1 };
}

function stageAt(plan, frame, acts) {
  const t = frame / plan.fps;
  if (!acts || !plan.hasDrop) return { zoom:1, intensity:1, afterDrop:false };
  const phase = Math.max(0, Math.min(1, (t-plan.drop)/Math.min(plan.drop || 1, plan.beat * 4)+1));
  const build = phase * phase * (3 - 2*phase);
  const afterDrop = frame >= Math.round(plan.drop * plan.fps);
  const settle = Math.exp(-Math.max(0, t-plan.drop) / (plan.beat * 0.65));
  return {
    zoom: afterDrop ? 1 + 0.055 * settle : 1.09 - 0.055 * build,
    intensity: afterDrop ? 1 : 0.42 + 0.58 * build,
    afterDrop,
  };
}
module.exports = { planScene, stageAt };
