// The 14 transitions as ffmpeg 6.0's vf_xfade.c computes them: once in TypeScript (the reference
// the tests check against ffmpeg's own output) and once in GLSL, line for line.
// `p` is ffmpeg's progress: 1 at the start (all A) down to 0 at the end (all B).

import type { TransitionKind } from '@ferrocast/api'

export const TRANSITIONS: TransitionKind[] = [
  'fade',
  'fade_black',
  'fade_white',
  'slide_left',
  'slide_right',
  'slide_up',
  'slide_down',
  'wipe_left',
  'wipe_right',
  'wipe_up',
  'wipe_down',
  'circle_open',
  'circle_close',
  'zoom_in',
]

/** One channel (0 to 255) of a picture at a pixel. */
export type Sample = (x: number, y: number) => number

const mix = (a: number, b: number, m: number) => a * m + b * (1 - m)
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** ffmpeg's `int z = size * progress`, in its own 32-bit floats. */
export const cut = (size: number, p: number) => Math.trunc(Math.fround(size * Math.fround(p)))

/** The export runs xfade on limited-range YUV, where its black (Y 0) and white (Y 255) lie
 * beyond the visible range: in 0 to 255 RGB they are these. */
export const EXPORT_BG: [number, number] = [(-16 / 219) * 255, (239 / 219) * 255]

export function xfade(
  kind: TransitionKind,
  p: number,
  x: number,
  y: number,
  w: number,
  h: number,
  a: Sample,
  b: Sample,
  /** ffmpeg's black and white: 0 and 255 on RGB input. */
  bg: [number, number] = [0, 255],
): number {
  // ffmpeg's progress is a 32-bit float, and the offsets below cut it to whole pixels.
  p = Math.fround(p)
  const A = () => a(x, y)
  const B = () => b(x, y)
  const through = (bg: number) =>
    mix(mix(A(), bg, smoothstep(0.8, 1, p)), mix(bg, B(), smoothstep(0.2, 1, p)), p)
  const circle = (q: number) =>
    Math.hypot(x - Math.trunc(w / 2), y - Math.trunc(h / 2)) /
      Math.hypot(Math.trunc(w / 2), Math.trunc(h / 2)) +
    (q - 0.5) * 3
  const wrap = (z: number, size: number) => (z % size) + (z < 0 ? size : 0)

  let v: number
  switch (kind) {
    case 'fade':
      v = mix(A(), B(), p)
      break
    case 'fade_black':
      v = through(bg[0])
      break
    case 'fade_white':
      v = through(bg[1])
      break
    case 'wipe_left':
      v = x > cut(w, p) ? B() : A()
      break
    case 'wipe_right':
      v = x > cut(w, 1 - p) ? A() : B()
      break
    case 'wipe_up':
      v = y > cut(h, p) ? B() : A()
      break
    case 'wipe_down':
      v = y > cut(h, 1 - p) ? A() : B()
      break
    case 'slide_left':
    case 'slide_right': {
      const z = cut(w, kind === 'slide_left' ? -p : p) + x
      v = (z >= 0 && z < w ? b : a)(wrap(z, w), y)
      break
    }
    case 'slide_up':
    case 'slide_down': {
      const z = cut(h, kind === 'slide_up' ? -p : p) + y
      v = (z >= 0 && z < h ? b : a)(x, wrap(z, h))
      break
    }
    case 'circle_open':
      v = mix(A(), B(), smoothstep(0, 1, circle(p)))
      break
    case 'circle_close':
      v = mix(B(), A(), smoothstep(0, 1, circle(1 - p)))
      break
    case 'zoom_in': {
      const zf = smoothstep(0.5, 1, p)
      const u = 0.5 + (x / w - 0.5) * zf
      const vv = 0.5 + (y / h - 0.5) * zf
      v = mix(a(Math.ceil(u * (w - 1)), Math.ceil(vv * (h - 1))), B(), smoothstep(0, 0.5, p))
      break
    }
  }
  // ffmpeg stores a float into a byte: it cuts, never rounds.
  return Math.trunc(Math.min(255, Math.max(0, v)))
}

/** Textures hold the picture top row first, so `gl_FragCoord` counts the same way ffmpeg does. */
export const XFADE_FRAG = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uA;
uniform sampler2D uB;
uniform int uKind;
uniform float uP;
out vec4 o;
float mx(float a, float b, float m) { return a * m + b * (1.0 - m); }
vec3 mx(vec3 a, vec3 b, float m) { return a * m + b * (1.0 - m); }
float ss(float e0, float e1, float x) {
  float t = clamp((x - e0) / (e1 - e0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
void main() {
  ivec2 size = textureSize(uA, 0);
  int w = size.x, h = size.y;
  int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
  vec3 a = texelFetch(uA, ivec2(x, y), 0).rgb;
  vec3 b = texelFetch(uB, ivec2(x, y), 0).rgb;
  float p = uP;
  vec3 v = a;
  if (uKind == 0) v = mx(a, b, p);
  else if (uKind == 1 || uKind == 2) {
    vec3 bg = vec3(uKind == 1 ? ${(EXPORT_BG[0] / 255).toFixed(6)} : ${(EXPORT_BG[1] / 255).toFixed(6)});
    v = mx(mx(a, bg, ss(0.8, 1.0, p)), mx(bg, b, ss(0.2, 1.0, p)), p);
  } else if (uKind == 3 || uKind == 4) {
    int z = int((uKind == 3 ? -p : p) * float(w)) + x;
    int zz = z < 0 ? z + w : (z >= w ? z - w : z);
    v = (z >= 0 && z < w) ? texelFetch(uB, ivec2(zz, y), 0).rgb : texelFetch(uA, ivec2(zz, y), 0).rgb;
  } else if (uKind == 5 || uKind == 6) {
    int z = int((uKind == 5 ? -p : p) * float(h)) + y;
    int zz = z < 0 ? z + h : (z >= h ? z - h : z);
    v = (z >= 0 && z < h) ? texelFetch(uB, ivec2(x, zz), 0).rgb : texelFetch(uA, ivec2(x, zz), 0).rgb;
  } else if (uKind == 7) v = x > int(float(w) * p) ? b : a;
  else if (uKind == 8) v = x > int(float(w) * (1.0 - p)) ? a : b;
  else if (uKind == 9) v = y > int(float(h) * p) ? b : a;
  else if (uKind == 10) v = y > int(float(h) * (1.0 - p)) ? a : b;
  else if (uKind == 11 || uKind == 12) {
    vec2 mid = vec2(float(w / 2), float(h / 2));
    float q = uKind == 11 ? p : 1.0 - p;
    float s = ss(0.0, 1.0, length(vec2(float(x), float(y)) - mid) / length(mid) + (q - 0.5) * 3.0);
    v = uKind == 11 ? mx(a, b, s) : mx(b, a, s);
  } else {
    float zf = ss(0.5, 1.0, p);
    vec2 uv = 0.5 + (vec2(float(x) / float(w), float(y) / float(h)) - 0.5) * zf;
    ivec2 at = ivec2(ceil(uv * vec2(float(w - 1), float(h - 1))));
    v = mx(texelFetch(uA, at, 0).rgb, b, ss(0.0, 0.5, p));
  }
  o = vec4(floor(v * 255.0 + 0.001) / 255.0, 1.0);
}`
