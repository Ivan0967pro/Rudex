// crt_scanline.glsl — Deterministic Analog CRT / VHS Scanline, Barrel Curvature & Tear Shader
// Uniform contract matches <WebGLPostPass preset="crt_scanline" />
// Quantizes glitch row-tears to wall-clock time steps for 100% FPS invariance.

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

float hash12(vec2 p) {
  p = fract(p * vec2(127.1, 311.7) + u_seed * 0.019);
  p += dot(p, p + 19.19);
  return fract(p.x * p.y);
}

void main() {
  float strength = clamp(u_intensity, 0.0, 2.0);
  vec2 centered = v_uv * 2.0 - 1.0;
  float r2 = dot(centered, centered);

  // Subtle CRT glass barrel curvature
  vec2 barrel = centered * (1.0 + r2 * 0.045 * strength);
  vec2 uv = barrel * 0.5 + 0.5;

  // Wall-clock 25Hz deterministic row-tear burst coupled to u_beatPulse
  float timeStep = floor(u_time * 25.0);
  float bandIdx = floor(uv.y * 24.0);
  float bandRoll = hash12(vec2(bandIdx, timeStep));
  float tearGate = step(1.0 - 0.35 * u_beatPulse * strength, bandRoll);
  float tearDir = (hash12(vec2(bandIdx + 7.3, timeStep + 3.1)) - 0.5) * 2.0;
  uv.x += tearDir * tearGate * 0.038 * u_beatPulse * strength;

  // Horizontal phosphor subpixel chromatic aberration
  float ca = (0.0016 + 0.0038 * u_beatPulse) * strength;
  vec4 centerTex = texture2D(u_tex, mirrorUV(uv));
  vec3 col;
  col.r = texture2D(u_tex, mirrorUV(uv + vec2(ca, 0.0))).r;
  col.g = centerTex.g;
  col.b = texture2D(u_tex, mirrorUV(uv - vec2(ca, 0.0))).b;

  // Resolution-scaled horizontal scanlines + slow rolling hum bar
  float minorAxis = max(1.0, min(u_resolution.x, u_resolution.y));
  float scanLines = sin(v_uv.y * minorAxis * 0.785398) * 0.5 + 0.5;
  float humBar = smoothstep(0.0, 0.08, abs(fract(v_uv.y - u_time * 0.28) - 0.5));
  col *= 1.0 - (0.18 * clamp(strength, 0.0, 1.4)) * (1.0 - scanLines);
  col += (1.0 - humBar) * 0.035 * strength;

  // Subtle deterministic phosphor grain
  float grain = (hash12(floor(v_uv * u_resolution * 0.5) + vec2(timeStep * 1.7)) - 0.5) * 0.045 * strength;
  col += grain;

  // Soft CRT corner vignette (GLSL ES 1.00 requires edge0 < edge1)
  float vig = 1.0 - smoothstep(0.42, 1.42, length(centered));
  col *= mix(1.0, vig, 0.42 * clamp(strength, 0.0, 1.4));

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), centerTex.a);
}
