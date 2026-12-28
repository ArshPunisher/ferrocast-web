// Transitions matching ffmpeg 6.0's vf_xfade.c: once in TypeScript (the reference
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
  'dissolve',
  'pixelize',
  'radial',
  'circle_crop',
  'rect_crop',
  'smooth_left',
  'smooth_right',
  'smooth_up',
  'smooth_down',
  'vert_open',
  'vert_close',
  'horz_open',
  'horz_close',
  'diag_tl',
  'diag_tr',
  'diag_bl',
  'diag_br',
  'slice_left',
  'slice_right',
  'slice_up',
  'slice_down',
  'fade_grays',
  'wipe_tl',
  'wipe_tr',
  'wipe_bl',
  'wipe_br',
  'squeeze_h',
  'squeeze_v',
  'fade_fast',
  'fade_slow',
]

/** One channel (0 to 255) of a picture at a pixel. */
export type Sample = (x: number, y: number) => number

const f32 = Math.fround
const mix = (a: number, b: number, m: number) => a * m + b * (1 - m)
export function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/** ffmpeg's `int z = size * progress`, in its own 32-bit floats. */
export const cut = (size: number, p: number) => Math.trunc(f32(size * f32(p)))

/** Deterministic 2D hash matching vf_xfade's `frand(x, y)` in 32-bit floats. */
export const frand = (x: number, y: number): number => {
  const arg = f32(f32(x * f32(12.9898)) + f32(y * f32(78.233)))
  const r = f32(f32(Math.sin(arg)) * f32(43758.545))
  return f32(r - Math.floor(r))
}

const roundHalfEven = (v: number): number => {
  const fl = Math.floor(v)
  const d = v - fl
  if (d > 0.5) return fl + 1
  if (d < 0.5) return fl
  return fl % 2 === 0 ? fl : fl + 1
}

/** Pixel block size in pixels used by FFmpeg `pixelize`, in 32-bit float precision. */
export const pixelizeStep = (p: number, minDim: number): number => {
  const pf = f32(p)
  const d = Math.min(pf, f32(1 - pf))
  const dist = f32(Math.ceil(f32(d * 50)) / 50)
  return dist > 0 ? f32(f32(2 * dist * minDim) / 20) : 0
}

/** RGB `fade_grays` mixing via BT.709 luma, matching FFmpeg on BT.709 YUV. */
export function fadeGraysRgb(
  p: number,
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): [number, number, number] {
  const pf = f32(p)
  const la = 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]
  const lb = 0.2126 * b[0] + 0.7152 * b[1] + 0.0722 * b[2]
  const sa = smoothstep(0.8, 1, pf)
  const sb = smoothstep(0.2, 1, pf)
  return [
    Math.trunc(Math.min(255, Math.max(0, mix(mix(a[0], la, sa), mix(lb, b[0], sb), pf)))),
    Math.trunc(Math.min(255, Math.max(0, mix(mix(a[1], la, sa), mix(lb, b[1], sb), pf)))),
    Math.trunc(Math.min(255, Math.max(0, mix(mix(a[2], la, sa), mix(lb, b[2], sb), pf)))),
  ]
}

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
  p = f32(p)
  const A = () => a(x, y)
  const B = () => b(x, y)
  const hw = Math.trunc(w / 2)
  const hh = Math.trunc(h / 2)
  const through = (mid: number) =>
    mix(mix(A(), mid, smoothstep(0.8, 1, p)), mix(mid, B(), smoothstep(0.2, 1, p)), p)
  const circle = (q: number) =>
    Math.hypot(x - hw, y - hh) / Math.hypot(Math.max(1, hw), Math.max(1, hh)) + (q - 0.5) * 3
  const wrap = (z: number, size: number) => (z % size) + (z < 0 ? size : 0)
  const modPos = (val: number, m: number) => val - Math.floor(val / m) * m
  const slice = (pos: number, size: number, ratio: number) => {
    const sz = size / 10
    const sm = 1 + 2 * ratio - 3 * p
    return modPos(pos, sz) / sz < smoothstep(0, 1, sm) ? B() : A()
  }

  let v: number
  switch (kind) {
    case 'fade':
    case 'fade_grays':
      // Monochrome single-channel `a`/`b` already have zero chroma (`luma(A) == A`),
      // so YUV `fadegrays` reduces to linear Y blending. RGB uses `fadeGraysRgb` / GLSL.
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
    case 'dissolve': {
      const sm = f32(f32(frand(x, y) * 2 + p * 2) - 1.5)
      v = sm >= 0.5 ? A() : B()
      break
    }
    case 'pixelize': {
      const sq = pixelizeStep(p, Math.min(w, h))
      const sx = sq > 0 ? Math.trunc(Math.min(f32((Math.floor(f32(x / sq)) + 0.5) * sq), w - 1)) : x
      const sy = sq > 0 ? Math.trunc(Math.min(f32((Math.floor(f32(y / sq)) + 0.5) * sq), h - 1)) : y
      v = mix(a(sx, sy), b(sx, sy), p)
      break
    }
    case 'radial': {
      const ang = x === hw && y === hh ? 0 : Math.atan2(x - hw, y - hh)
      v = mix(B(), A(), smoothstep(0, 1, ang - (p - 0.5) * (Math.PI * 2.5)))
      break
    }
    case 'circle_crop': {
      const r = Math.hypot(hw, hh) * Math.pow(Math.abs(p - 0.5) * 2, 3)
      v = Math.hypot(x - hw, y - hh) <= r ? (p >= 0.5 ? A() : B()) : bg[0]
      break
    }
    case 'rect_crop': {
      const q = f32(Math.abs(f32(p - 0.5)) * 2)
      const rw = cut(hw, q)
      const rh = cut(hh, q)
      v = Math.abs(x - hw) < rw && Math.abs(y - hh) < rh ? (p >= 0.5 ? A() : B()) : bg[0]
      break
    }
    case 'smooth_left':
      v = mix(B(), A(), smoothstep(0, 1, 1 + x / w - p * 2))
      break
    case 'smooth_right':
      v = mix(B(), A(), smoothstep(0, 1, 1 + (w - 1 - x) / w - p * 2))
      break
    case 'smooth_up':
      v = mix(B(), A(), smoothstep(0, 1, 1 + y / h - p * 2))
      break
    case 'smooth_down':
      v = mix(B(), A(), smoothstep(0, 1, 1 + (h - 1 - y) / h - p * 2))
      break
    case 'vert_open':
      v = mix(B(), A(), smoothstep(0, 1, 2 * (1 - p) - Math.abs(x - hw) / Math.max(1, hw)))
      break
    case 'vert_close':
      v = mix(B(), A(), smoothstep(0, 1, Math.abs(x - hw) / Math.max(1, hw) + 1 - 2 * p))
      break
    case 'horz_open':
      v = mix(B(), A(), smoothstep(0, 1, 2 * (1 - p) - Math.abs(y - hh) / Math.max(1, hh)))
      break
    case 'horz_close':
      v = mix(B(), A(), smoothstep(0, 1, Math.abs(y - hh) / Math.max(1, hh) + 1 - 2 * p))
      break
    case 'diag_tl':
      v = mix(B(), A(), smoothstep(0, 1, 1 + (x / w) * (y / h) - 2 * p))
      break
    case 'diag_tr':
      v = mix(B(), A(), smoothstep(0, 1, 1 + ((w - 1 - x) / w) * (y / h) - 2 * p))
      break
    case 'diag_bl':
      v = mix(B(), A(), smoothstep(0, 1, 1 + (x / w) * ((h - 1 - y) / h) - 2 * p))
      break
    case 'diag_br':
      v = mix(B(), A(), smoothstep(0, 1, 1 + ((w - 1 - x) / w) * ((h - 1 - y) / h) - 2 * p))
      break
    case 'slice_left':
      v = slice(x, w, x / w)
      break
    case 'slice_right':
      v = slice(w - 1 - x, w, (w - 1 - x) / w)
      break
    case 'slice_up':
      v = slice(y, h, y / h)
      break
    case 'slice_down':
      v = slice(h - 1 - y, h, (h - 1 - y) / h)
      break
    case 'wipe_tl':
      v = x > cut(w, p) || y > cut(h, p) ? B() : A()
      break
    case 'wipe_tr':
      v = x > cut(w, 1 - p) && y <= cut(h, p) ? A() : B()
      break
    case 'wipe_bl':
      v = x <= cut(w, p) && y > cut(h, 1 - p) ? A() : B()
      break
    case 'wipe_br':
      v = x > cut(w, 1 - p) && y > cut(h, 1 - p) ? A() : B()
      break
    case 'squeeze_h': {
      const y0 = f32(h * f32(1 - p) * 0.5)
      const y1 = f32(h - y0)
      if (p <= 0 || y < y0 || y > y1) v = B()
      else {
        const sy = Math.min(h - 1, Math.max(0, roundHalfEven(((y - y0) / f32(h * p)) * (h - 1))))
        v = a(x, sy)
      }
      break
    }
    case 'squeeze_v': {
      const x0 = f32(w * f32(1 - p) * 0.5)
      const x1 = f32(w - x0)
      if (p <= 0 || x < x0 || x > x1) v = B()
      else {
        const sx = Math.min(w - 1, Math.max(0, roundHalfEven(((x - x0) / f32(w * p)) * (w - 1))))
        v = a(sx, y)
      }
      break
    }
    case 'fade_fast': {
      const av = A()
      const bv = B()
      v = mix(av, bv, Math.pow(p, 1 + Math.log(1 + Math.abs(av - bv) / 255)))
      break
    }
    case 'fade_slow': {
      const av = A()
      const bv = B()
      v = mix(av, bv, Math.pow(p, 1 + Math.log(2 - Math.abs(av - bv) / 255)))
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
float frand(int x, int y, float p) {
  float a1 = float(x) * 12.9898;
  float a2 = float(y) * 78.233;
  // Runtime guards referencing p prevent Metal fast-math FMA/reassociation from altering ULP ties.
  float arg = (p >= -1.0 ? a1 : 0.0) + (p <= 2.0 ? a2 : 0.0);
  int k = int(floor(arg * 0.63661977 + 0.5));
  int qn = k * 201;
  float t1 = (floor(arg) - float(qn >> 7)) + (fract(arg) - float(qn & 127) * 0.0078125);
  int p2i = k * 1014;
  float p2a = float(p2i >> 11) * (1.0 / 1024.0);
  float p2b = float(p2i & 2047) * (1.0 / 2097152.0);
  float t = (((p >= -1.0 ? t1 : 0.0) - p2a) - p2b) - float(k) * 3.1391647e-7;
  float t2 = t * t;
  int q = k & 3;
  float s = (q == 0 || q == 2)
    ? t * (1.0 + t2 * (-0.16666667 + t2 * (0.008333334 + t2 * (-0.0001984127 + t2 * 2.7557319e-6))))
    : 1.0 + t2 * (-0.5 + t2 * (0.041666668 + t2 * (-0.0013888889 + t2 * (2.4801587e-5 - t2 * 2.7557319e-7))));
  if (q >= 2) s = -s;
  float r = s * 43758.545;
  return r - floor(r);
}
int roundEvenFix(float v) {
  float fl = floor(v);
  if (abs(v - fl - 0.5) < 1e-4) v = fl + 0.5;
  return int(roundEven(v));
}
vec3 slice(vec3 a, vec3 b, float p, int pos, int size) {
  float fsz = float(size);
  // Exact integer modulo avoids float reciprocal underflow on exact 10th boundaries.
  float frac = float((pos * 10) % size) / fsz;
  float sm = 1.0 + 2.0 * (float(pos) / fsz) - 3.0 * p;
  return frac < ss(0.0, 1.0, sm) ? b : a;
}
void main() {
  ivec2 size = textureSize(uA, 0);
  int w = size.x, h = size.y;
  int x = int(gl_FragCoord.x), y = int(gl_FragCoord.y);
  int hw = w / 2, hh = h / 2;
  float fw = float(w), fh = float(h), fx = float(x), fy = float(y);
  vec3 a = texelFetch(uA, ivec2(x, y), 0).rgb;
  vec3 b = texelFetch(uB, ivec2(x, y), 0).rgb;
  float p = uP;
  vec3 v = a;
  if (uKind == 0) v = mx(a, b, p);
  else if (uKind == 1 || uKind == 2) {
    vec3 bg = vec3(uKind == 1 ? ${(EXPORT_BG[0] / 255).toFixed(6)} : ${(EXPORT_BG[1] / 255).toFixed(6)});
    v = mx(mx(a, bg, ss(0.8, 1.0, p)), mx(bg, b, ss(0.2, 1.0, p)), p);
  } else if (uKind == 3 || uKind == 4) {
    int z = int((uKind == 3 ? -p : p) * fw) + x;
    int zz = z < 0 ? z + w : (z >= w ? z - w : z);
    v = (z >= 0 && z < w) ? texelFetch(uB, ivec2(zz, y), 0).rgb : texelFetch(uA, ivec2(zz, y), 0).rgb;
  } else if (uKind == 5 || uKind == 6) {
    int z = int((uKind == 5 ? -p : p) * fh) + y;
    int zz = z < 0 ? z + h : (z >= h ? z - h : z);
    v = (z >= 0 && z < h) ? texelFetch(uB, ivec2(x, zz), 0).rgb : texelFetch(uA, ivec2(x, zz), 0).rgb;
  } else if (uKind == 7) v = x > int(fw * p) ? b : a;
  else if (uKind == 8) v = x > int(fw * (1.0 - p)) ? a : b;
  else if (uKind == 9) v = y > int(fh * p) ? b : a;
  else if (uKind == 10) v = y > int(fh * (1.0 - p)) ? a : b;
  else if (uKind == 11 || uKind == 12) {
    vec2 mid = vec2(float(hw), float(hh));
    float q = uKind == 11 ? p : 1.0 - p;
    float s = ss(0.0, 1.0, length(vec2(fx, fy) - mid) / max(1.0, length(mid)) + (q - 0.5) * 3.0);
    v = uKind == 11 ? mx(a, b, s) : mx(b, a, s);
  } else if (uKind == 13) {
    float zf = ss(0.5, 1.0, p);
    vec2 uv = 0.5 + (vec2(fx / fw, fy / fh) - 0.5) * zf;
    ivec2 at = ivec2(ceil(uv * vec2(float(w - 1), float(h - 1))));
    v = mx(texelFetch(uA, at, 0).rgb, b, ss(0.0, 0.5, p));
  } else if (uKind == 14) {
    float sm = frand(x, y, p) * 2.0 + p * 2.0 - 1.5;
    v = sm >= 0.5 ? a : b;
  } else if (uKind == 15) {
    float d = min(p, 1.0 - p);
    float dist = ceil(d * 50.0) / 50.0;
    float sq = 2.0 * dist * float(min(w, h)) / 20.0;
    int sx = dist > 0.0 ? int(min((floor(fx / sq + 1e-4) + 0.5) * sq + 1e-4, fw - 1.0)) : x;
    int sy = dist > 0.0 ? int(min((floor(fy / sq + 1e-4) + 0.5) * sq + 1e-4, fh - 1.0)) : y;
    v = mx(texelFetch(uA, ivec2(sx, sy), 0).rgb, texelFetch(uB, ivec2(sx, sy), 0).rgb, p);
  } else if (uKind == 16) {
    float ang = (x == hw && y == hh) ? 0.0 : atan(float(x - hw), float(y - hh));
    v = mx(b, a, ss(0.0, 1.0, ang - (p - 0.5) * (3.141592653589793 * 2.5)));
  } else if (uKind == 17) {
    float r = length(vec2(float(hw), float(hh))) * pow(abs(p - 0.5) * 2.0, 3.0);
    v = length(vec2(float(x - hw), float(y - hh))) <= r ? (p >= 0.5 ? a : b) : vec3(${(EXPORT_BG[0] / 255).toFixed(6)});
  } else if (uKind == 18) {
    float q = abs(p - 0.5) * 2.0;
    int rw = int(float(hw) * q), rh = int(float(hh) * q);
    v = (abs(x - hw) < rw && abs(y - hh) < rh) ? (p >= 0.5 ? a : b) : vec3(${(EXPORT_BG[0] / 255).toFixed(6)});
  } else if (uKind == 19) v = mx(b, a, ss(0.0, 1.0, 1.0 + fx / fw - p * 2.0));
  else if (uKind == 20) v = mx(b, a, ss(0.0, 1.0, 1.0 + float(w - 1 - x) / fw - p * 2.0));
  else if (uKind == 21) v = mx(b, a, ss(0.0, 1.0, 1.0 + fy / fh - p * 2.0));
  else if (uKind == 22) v = mx(b, a, ss(0.0, 1.0, 1.0 + float(h - 1 - y) / fh - p * 2.0));
  else if (uKind == 23) v = mx(b, a, ss(0.0, 1.0, 2.0 * (1.0 - p) - abs(float(x - hw)) / max(1.0, float(hw))));
  else if (uKind == 24) v = mx(b, a, ss(0.0, 1.0, abs(float(x - hw)) / max(1.0, float(hw)) + 1.0 - 2.0 * p));
  else if (uKind == 25) v = mx(b, a, ss(0.0, 1.0, 2.0 * (1.0 - p) - abs(float(y - hh)) / max(1.0, float(hh))));
  else if (uKind == 26) v = mx(b, a, ss(0.0, 1.0, abs(float(y - hh)) / max(1.0, float(hh)) + 1.0 - 2.0 * p));
  else if (uKind == 27) v = mx(b, a, ss(0.0, 1.0, 1.0 + (fx / fw) * (fy / fh) - 2.0 * p));
  else if (uKind == 28) v = mx(b, a, ss(0.0, 1.0, 1.0 + (float(w - 1 - x) / fw) * (fy / fh) - 2.0 * p));
  else if (uKind == 29) v = mx(b, a, ss(0.0, 1.0, 1.0 + (fx / fw) * (float(h - 1 - y) / fh) - 2.0 * p));
  else if (uKind == 30) v = mx(b, a, ss(0.0, 1.0, 1.0 + (float(w - 1 - x) / fw) * (float(h - 1 - y) / fh) - 2.0 * p));
  else if (uKind == 31) v = slice(a, b, p, x, w);
  else if (uKind == 32) v = slice(a, b, p, w - 1 - x, w);
  else if (uKind == 33) v = slice(a, b, p, y, h);
  else if (uKind == 34) v = slice(a, b, p, h - 1 - y, h);
  else if (uKind == 35) {
    float la = dot(a, vec3(0.2126, 0.7152, 0.0722));
    float lb = dot(b, vec3(0.2126, 0.7152, 0.0722));
    v = mx(mx(a, vec3(la), ss(0.8, 1.0, p)), mx(vec3(lb), b, ss(0.2, 1.0, p)), p);
  } else if (uKind == 36) v = (x > int(fw * p) || y > int(fh * p)) ? b : a;
  else if (uKind == 37) v = (x > int(fw * (1.0 - p)) && y <= int(fh * p)) ? a : b;
  else if (uKind == 38) v = (x <= int(fw * p) && y > int(fh * (1.0 - p))) ? a : b;
  else if (uKind == 39) v = (x > int(fw * (1.0 - p)) && y > int(fh * (1.0 - p))) ? a : b;
  else if (uKind == 40) {
    float y0 = fh * (1.0 - p) * 0.5;
    float y1 = fh - y0;
    if (p <= 0.0 || fy < y0 || fy > y1) v = b;
    else {
      int sy = clamp(roundEvenFix(((fy - y0) / (fh * p)) * float(h - 1)), 0, h - 1);
      v = texelFetch(uA, ivec2(x, sy), 0).rgb;
    }
  } else if (uKind == 41) {
    float x0 = fw * (1.0 - p) * 0.5;
    float x1 = fw - x0;
    if (p <= 0.0 || fx < x0 || fx > x1) v = b;
    else {
      int sx = clamp(roundEvenFix(((fx - x0) / (fw * p)) * float(w - 1)), 0, w - 1);
      v = texelFetch(uA, ivec2(sx, y), 0).rgb;
    }
  } else if (uKind == 42) {
    v = p <= 0.0 ? b : (p >= 1.0 ? a : mix(b, a, pow(vec3(p), 1.0 + log(1.0 + abs(a - b)))));
  } else {
    v = p <= 0.0 ? b : (p >= 1.0 ? a : mix(b, a, pow(vec3(p), 1.0 + log(2.0 - abs(a - b)))));
  }
  o = vec4(floor(v * 255.0 + 0.001) / 255.0, 1.0);
}`
