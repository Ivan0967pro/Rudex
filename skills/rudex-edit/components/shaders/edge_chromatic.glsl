// edge_chromatic.glsl — Optical Lens Edge Chromatic Aberration (Lateral Dispersion)
// Uniform contract matches <WebGLPostPass preset="edge_chromatic" />
// Keeps focal center razor-sharp while dispersing R/G/B cleanly toward viewport corners.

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

void main() {
  vec2 d = v_uv - u_center;
  float r2 = dot(d, d);

  // Quadratic optical lateral dispersion falloff: near-zero at center, strong at edges
  float edgeWeight = smoothstep(0.03, 0.58, r2);
  float strength = u_intensity * (0.008 + 0.022 * u_beatPulse) * edgeWeight;

  // Couple subtle directional dispersion along instantaneous camera whip velocity
  vec2 velOffset = u_velocity * (0.0008 * u_intensity);
  vec2 shift = d * strength + velOffset;

  // 5-tap spectral dispersion approximation (R, Y/RG, G, C/GB, B) for authentic optical lens look
  vec2 uvR = mirrorUV(v_uv + shift * 1.0);
  vec2 uvY = mirrorUV(v_uv + shift * 0.5);
  vec2 uvG = mirrorUV(v_uv);
  vec2 uvC = mirrorUV(v_uv - shift * 0.5);
  vec2 uvB = mirrorUV(v_uv - shift * 1.0);

  vec4 sR = texture2D(u_tex, uvR);
  vec4 sY = texture2D(u_tex, uvY);
  vec4 sG = texture2D(u_tex, uvG);
  vec4 sC = texture2D(u_tex, uvC);
  vec4 sB = texture2D(u_tex, uvB);

  float r = sR.r * 0.65 + sY.r * 0.35;
  float g = sY.g * 0.25 + sG.g * 0.50 + sC.g * 0.25;
  float b = sC.b * 0.35 + sB.b * 0.65;

  gl_FragColor = vec4(r, g, b, sG.a);
}
