import React, { useEffect, useMemo, useRef } from 'react';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { useOptionalBeatSync } from '../audio-reactive/BeatSyncProvider.tsx';
import { useCameraVelocity } from '../camera/CameraRig.tsx';
import { clamp, framesToMs } from '../core/timing.ts';
import type { CommonEffectProps } from '../core/types.ts';

export type BuiltinShaderPreset =
  | 'liquid_warp'
  | 'radial_zoom_blur'
  | 'edge_chromatic'
  | 'halftone_45'
  | 'crt_scanline';

const VERTEX_SHADER_SRC = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  v_uv = a_position * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_position, 0.0, 1.0);
}
`;

/**
 * Built-in GLSL ES 1.00 fragment shaders (matching components/shaders/*.glsl).
 * Every shader uses mirrored UVs so zero black borders can ever appear under warp/blur/CA.
 */
export const BUILTIN_FRAGMENT_SHADERS: Record<BuiltinShaderPreset, string> = {
  liquid_warp: `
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
  p = fract(p * vec2(123.34, 456.21) + u_seed * 0.013);
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

void main() {
  float aspect = u_resolution.x / max(1.0, u_resolution.y);
  vec2 p = vec2((v_uv.x - u_center.x) * aspect, v_uv.y - u_center.y);
  float r = length(p);
  float amp = u_intensity * (0.018 + 0.032 * u_beatPulse);
  float n1 = vnoise(p * 3.8 + vec2(u_time * 1.4, -u_time * 1.1));
  float n2 = vnoise(p * 7.2 - vec2(u_time * 2.1, u_time * 1.6));
  float ripple = sin(r * 18.0 - u_time * 6.5) * exp(-r * 2.2);
  vec2 disp = vec2(n1 - 0.5, n2 - 0.5) * amp + normalize(p + 1e-4) * ripple * amp * 0.65;
  vec2 uv = mirrorUV(v_uv + disp);
  gl_FragColor = texture2D(u_tex, uv);
}
`,
  radial_zoom_blur: `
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
  vec2 dir = v_uv - u_center;
  float strength = u_intensity * (0.04 + 0.09 * u_beatPulse);
  vec4 acc = vec4(0.0);
  float total = 0.0;
  const int SAMPLES = 12;
  for (int i = 0; i < SAMPLES; i++) {
    float t = float(i) / float(SAMPLES - 1);
    float w = 1.0 - t * 0.65;
    vec2 sampleUV = mirrorUV(v_uv - dir * t * strength + u_velocity * (t * 0.002));
    acc += texture2D(u_tex, sampleUV) * w;
    total += w;
  }
  gl_FragColor = acc / max(0.001, total);
}
`,
  edge_chromatic: `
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
  float edgeMask = smoothstep(0.04, 0.55, r2);
  float strength = u_intensity * (0.008 + 0.018 * u_beatPulse) * edgeMask;
  vec2 shift = d * strength + u_velocity * 0.0005 * u_intensity;
  float r = texture2D(u_tex, mirrorUV(v_uv + shift)).r;
  float g = texture2D(u_tex, mirrorUV(v_uv)).g;
  float b = texture2D(u_tex, mirrorUV(v_uv - shift)).b;
  float a = texture2D(u_tex, mirrorUV(v_uv)).a;
  gl_FragColor = vec4(r, g, b, a);
}
`,
  halftone_45: `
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
  float minor = max(1.0, min(u_resolution.x, u_resolution.y));
  float cellPx = max(4.0, minor * (10.0 / 1080.0));
  vec2 px = v_uv * u_resolution;
  float c = 0.70710678;
  mat2 rot = mat2(c, -c, c, c);
  vec2 grid = rot * px / cellPx;
  vec2 f = fract(grid) - 0.5;
  float luma = dot(col.rgb, vec3(0.2126, 0.7152, 0.0722));
  float radius = (1.0 - luma) * (0.42 + 0.08 * u_beatPulse);
  float dist = length(f);
  float dotMask = smoothstep(radius + 0.06, radius - 0.06, dist);
  vec3 inked = mix(col.rgb, col.rgb * 0.22, dotMask * clamp(u_intensity, 0.0, 1.0));
  gl_FragColor = vec4(inked, col.a);
}
`,
  crt_scanline: `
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
  vec2 centered = v_uv * 2.0 - 1.0;
  float r2 = dot(centered, centered);
  vec2 barrel = centered * (1.0 + r2 * 0.045 * u_intensity);
  vec2 uv = mirrorUV(barrel * 0.5 + 0.5);
  float ca = (0.0018 + 0.003 * u_beatPulse) * u_intensity;
  vec3 col;
  col.r = texture2D(u_tex, mirrorUV(uv + vec2(ca, 0.0))).r;
  col.g = texture2D(u_tex, uv).g;
  col.b = texture2D(u_tex, mirrorUV(uv - vec2(ca, 0.0))).b;
  float minor = max(1.0, min(u_resolution.x, u_resolution.y));
  float scan = sin(v_uv.y * minor * 0.785398 + u_time * 4.0) * 0.5 + 0.5;
  col *= 1.0 - (0.18 * clamp(u_intensity, 0.0, 1.5)) * (1.0 - scan);
  float vig = smoothstep(1.35, 0.45, length(centered));
  col *= mix(1.0, vig, 0.45 * clamp(u_intensity, 0.0, 1.5));
  gl_FragColor = vec4(col, 1.0);
}
`,
};

export interface WebGLPostPassProps extends CommonEffectProps {
  /** Built-in shader preset name (default 'edge_chromatic'). */
  preset?: BuiltinShaderPreset;
  /** Optional custom GLSL ES 1.00 fragment shader source (overrides preset). */
  fragmentShader?: string;
  /** Optional HTMLImageElement / HTMLVideoElement / HTMLCanvasElement source texture. */
  sourceElement?: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null;
  /** Focal center normalized in [0, 1] x [0, 1] (default [0.5, 0.5]). */
  center?: [number, number];
  /** Optional extra float uniforms passed to the shader. */
  extraUniforms?: Record<string, number>;
  /** Canvas CSS mixBlendMode when composited as an overlay pass. */
  blendMode?: React.CSSProperties['mixBlendMode'];
  style?: React.CSSProperties;
}

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

/**
 * Deterministic WebGL Fullscreen Post-Processing Pass (Layer 5).
 * Runs built-in or custom GLSL shaders driven by FPS-invariant wall-clock `u_time`,
 * Beatmap `u_beatPulse`, and CameraRig `u_velocity`. Falls back cleanly if WebGL is unavailable.
 */
export const WebGLPostPass: React.FC<WebGLPostPassProps> = ({
  intensity = 1,
  enabled = true,
  seed = 1,
  preset = 'edge_chromatic',
  fragmentShader,
  sourceElement = null,
  center = [0.5, 0.5],
  extraUniforms,
  blendMode,
  style,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const glStateRef = useRef<{
    gl: WebGLRenderingContext;
    program: WebGLProgram;
    texture: WebGLTexture;
    fragSource: string;
  } | null>(null);

  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const beatSync = useOptionalBeatSync();
  const camVel = useCameraVelocity();

  const resolvedFrag = useMemo(
    () => fragmentShader ?? BUILTIN_FRAGMENT_SHADERS[preset],
    [fragmentShader, preset]
  );

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let state = glStateRef.current;

    if (!state || state.fragSource !== resolvedFrag) {
      const gl =
        state?.gl ??
        canvas.getContext('webgl', {
          alpha: true,
          premultipliedAlpha: false,
          preserveDrawingBuffer: true,
        });
      if (!gl) return;

      if (state?.program) {
        gl.deleteProgram(state.program);
      }

      const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
      const fs = compileShader(gl, gl.FRAGMENT_SHADER, resolvedFrag);
      if (!vs || !fs) return;

      const program = gl.createProgram();
      if (!program) return;
      gl.attachShader(program, vs);
      gl.attachShader(program, fs);
      gl.linkProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);

      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        gl.deleteProgram(program);
        return;
      }

      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(
        gl.ARRAY_BUFFER,
        new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
        gl.STATIC_DRAW
      );
      const posLoc = gl.getAttribLocation(program, 'a_position');
      gl.enableVertexAttribArray(posLoc);
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

      const texture = state?.texture ?? gl.createTexture();
      if (!texture) return;
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

      // Default 2x2 procedural neutral gradient fallback texture if no sourceElement provided
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        2,
        2,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([
          22, 26, 38, 255, 42, 48, 72, 255, 16, 18, 28, 255, 58, 32, 82, 255,
        ])
      );

      state = { gl, program, texture, fragSource: resolvedFrag };
      glStateRef.current = state;
    }

    const { gl, program, texture } = state;
    gl.viewport(0, 0, width, height);
    gl.useProgram(program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    if (sourceElement) {
      try {
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          sourceElement
        );
      } catch {
        // Ignore cross-origin or unready video frame silently
      }
    }

    const timeSec = framesToMs(frame, fps) / 1000;
    const beatPulse = beatSync && !beatSync.inPause ? beatSync.beatPulse : 0;

    const uTex = gl.getUniformLocation(program, 'u_tex');
    const uRes = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uInt = gl.getUniformLocation(program, 'u_intensity');
    const uBeat = gl.getUniformLocation(program, 'u_beatPulse');
    const uVel = gl.getUniformLocation(program, 'u_velocity');
    const uCenter = gl.getUniformLocation(program, 'u_center');
    const uSeed = gl.getUniformLocation(program, 'u_seed');

    if (uTex) gl.uniform1i(uTex, 0);
    if (uRes) gl.uniform2f(uRes, width, height);
    if (uTime) gl.uniform1f(uTime, timeSec);
    if (uInt) gl.uniform1f(uInt, clamp(intensity, 0, 2));
    if (uBeat) gl.uniform1f(uBeat, beatPulse);
    if (uVel) gl.uniform2f(uVel, camVel.vx / Math.max(1, width), camVel.vy / Math.max(1, height));
    if (uCenter) gl.uniform2f(uCenter, center[0], center[1]);
    if (uSeed) gl.uniform1f(uSeed, seed);

    if (extraUniforms) {
      for (const [key, val] of Object.entries(extraUniforms)) {
        const loc = gl.getUniformLocation(program, key);
        if (loc) gl.uniform1f(loc, val);
      }
    }

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
  }, [
    enabled,
    resolvedFrag,
    sourceElement,
    frame,
    fps,
    width,
    height,
    intensity,
    beatSync,
    camVel,
    center,
    seed,
    extraUniforms,
  ]);

  if (!enabled) return null;

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
        mixBlendMode: blendMode,
        ...style,
      }}
    />
  );
};
