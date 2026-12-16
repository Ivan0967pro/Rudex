// halftone_45.glsl — Resolution-Independent 45-Degree Editorial / Pop-Art Halftone Screen
// Uniform contract matches <WebGLPostPass preset="halftone_45" />
// Scales dot pitch strictly from min(u_resolution.x, u_resolution.y) for 1:1, 9:16, 16:9, 4K parity.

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

void main() {
  vec4 col = texture2D(u_tex, clamp(v_uv, 0.0, 1.0));

  float minorAxis = max(1.0, min(u_resolution.x, u_resolution.y));
  // Reference pitch: 10px at 1080p minor axis
  float cellPx = max(4.0, minorAxis * (10.0 / 1080.0));

  vec2 px = (v_uv - u_center) * u_resolution;

  // Classic 45-degree screen rotation
  float c = 0.70710678;
  mat2 rot45 = mat2(c, -c, c, c);
  vec2 grid = (rot45 * px) / cellPx;
  vec2 cellPos = fract(grid) - 0.5;

  // Rec.709 perceptual luminance drives inverse ink dot radius
  float luma = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
  float dotRadius = clamp((1.0 - luma) * (0.44 + 0.08 * u_beatPulse), 0.04, 0.49);

  // Resolution-adaptive anti-aliased edge feather
  float aa = max(0.03, 1.25 / cellPx);
  float dist = length(cellPos);
  float inkMask = 1.0 - smoothstep(dotRadius - aa, dotRadius + aa, dist);

  // Edge vignette concentration (subtle center clarity, bold editorial halftone corners)
  float edgeMask = mix(0.45, 1.0, smoothstep(0.25, 0.85, length(v_uv - u_center) * 1.4));
  float mixAmt = clamp(u_intensity, 0.0, 1.5) * edgeMask * inkMask;

  vec3 shaded = mix(col.rgb, col.rgb * 0.18, clamp(mixAmt, 0.0, 0.92));
  gl_FragColor = vec4(shaded, col.a);
}
