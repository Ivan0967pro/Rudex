// radial_zoom_blur.glsl — Velocity & Beat-Coupled Radial Zoom Blur Shader
// Uniform contract matches <WebGLPostPass preset="radial_zoom_blur" />
// Uses mirrored UVs + deterministic micro-jitter to eliminate radial banding without flickering.

precision highp float;

varying vec2 v_uv;

uniform sampler2D u_tex;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_intensity;
uniform float u_beatPulse;
uniform vec2 u_velocity;
uniform vec2 u_center;
uniform float u_seed;

vec2 mirrorUV(vec2 uv) {
  vec2 m = mod(uv, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}

float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345) + u_seed * 0.017);
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

void main() {
  vec2 dir = v_uv - u_center;
  float dist = length(dir);

  // Stronger zoom smear toward frame periphery, keeping focal center crisp
  float radialMask = smoothstep(0.05, 0.85, dist);
  float strength = u_intensity * (0.045 + 0.11 * u_beatPulse) * radialMask;

  if (strength < 0.0005 && length(u_velocity) < 0.01) {
    gl_FragColor = texture2D(u_tex, clamp(v_uv, 0.0, 1.0));
    return;
  }

  // Deterministic blue-noise-like per-pixel phase dither eliminates concentric rings
  float dither = (hash21(floor(v_uv * u_resolution)) - 0.5) * (1.0 / 16.0);

  vec4 acc = vec4(0.0);
  float totalWeight = 0.0;
  const int SAMPLES = 16;

  for (int i = 0; i < SAMPLES; i++) {
    float t = clamp((float(i) / float(SAMPLES - 1)) + dither, 0.0, 1.0);
    // Exponentially front-weighted kernel preserves sharp edges while extending streaks
    float w = exp(-t * 1.45);
    vec2 velStreak = u_velocity * (t * 0.0035 * u_intensity);
    vec2 sampleUV = mirrorUV(v_uv - dir * t * strength + velStreak);
    acc += texture2D(u_tex, sampleUV) * w;
    totalWeight += w;
  }

  gl_FragColor = acc / max(0.0001, totalWeight);
}
