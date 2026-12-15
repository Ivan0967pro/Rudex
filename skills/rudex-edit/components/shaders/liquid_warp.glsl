// liquid_warp.glsl — Deterministic, FPS- & Resolution-Invariant Liquid Displacement Shader
// Uniform contract matches <WebGLPostPass preset="liquid_warp" />
// Uses mirrored UV clamping so displacement never exposes black borders.

precision highp float;

varying vec2 v_uv;

uniform sampler2D u_tex;
uniform vec2 u_resolution;
uniform float u_time;       // Wall-clock time in seconds (frame / fps)
uniform float u_intensity;  // Master strength multiplier [0..2]
uniform float u_beatPulse;  // Beatmap v2 impulse [0..1]
uniform vec2 u_velocity;    // Camera velocity (viewport-widths/sec, viewport-heights/sec)
uniform vec2 u_center;      // Focal center in normalized [0..1]
uniform float u_seed;       // Deterministic PRNG seed

vec2 mirrorUV(vec2 uv) {
  vec2 m = mod(uv, 2.0);
  return mix(m, 2.0 - m, step(1.0, m));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21) + u_seed * 0.013);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 3; i++) {
    v += a * valueNoise(p);
    p = rot * p * 2.04 + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return v;
}

void main() {
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 centered = vec2((v_uv.x - u_center.x) * aspect, v_uv.y - u_center.y);
  float radius = length(centered);

  float amp = u_intensity * (0.018 + 0.036 * u_beatPulse);
  vec2 flow = vec2(u_time * 1.25, -u_time * 0.95) + u_velocity * 0.15;

  float nx = fbm2(centered * 3.4 + flow) - 0.5;
  float ny = fbm2(centered * 3.4 - flow + vec2(5.2, 1.3)) - 0.5;

  // Radial beat shockwave ripple radiating from u_center
  float shock = sin(radius * 18.0 - u_time * 7.0) * exp(-radius * 2.1);
  vec2 radialDir = normalize(centered + vec2(1e-4));

  vec2 disp = vec2(nx, ny) * amp + radialDir * shock * amp * (0.4 + 0.7 * u_beatPulse);
  disp.x /= max(0.001, aspect);

  vec2 warpedUV = mirrorUV(v_uv + disp);

  // Subtle refractive RGB split coupled to liquid displacement magnitude
  vec2 chromaOffset = disp * 0.18 * u_intensity;
  float r = texture2D(u_tex, mirrorUV(warpedUV + chromaOffset)).r;
  float g = texture2D(u_tex, warpedUV).g;
  float b = texture2D(u_tex, mirrorUV(warpedUV - chromaOffset)).b;
  float a = texture2D(u_tex, warpedUV).a;

  gl_FragColor = vec4(r, g, b, a);
}
