// The WebGL2 renderer. Every picture inside keeps its top row at texture row 0; only the last
// copy to the screen turns it over.

import { quad } from './geometry'
import { LUT_SIZE } from './lut'
import type { Frame, LayerDraw, Picture } from './scene'
import { TRANSITIONS, XFADE_FRAG } from './xfade'

export interface Renderer {
  readonly kind: 'webgl2' | '2d'
  draw(frame: Frame): void
  dispose(): void
}

const VERT = `#version 300 es
layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;
layout(location = 2) in vec2 aLocal;
uniform vec2 uSize;
uniform float uFlip;
out vec2 vUv;
out vec2 vLocal;
void main() {
  vec2 c = aPos / uSize * 2.0 - 1.0;
  gl_Position = vec4(c.x, c.y * uFlip, 0.0, 1.0);
  vUv = aUv;
  vLocal = aLocal;
}`

/** A textured or flat rectangle with rounded corners, premultiplied. */
const QUAD_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform bool uSolid;
uniform vec4 uColor;
uniform vec2 uBox;
uniform float uRadius;
uniform float uAlpha;
in vec2 vUv;
in vec2 vLocal;
out vec4 o;
void main() {
  vec4 c = uSolid ? uColor : texture(uTex, vUv);
  float cover = 1.0;
  if (uRadius > 0.0) {
    vec2 q = abs(vLocal - uBox * 0.5) - uBox * 0.5 + uRadius;
    cover = clamp(0.5 - (length(max(q, 0.0)) - uRadius), 0.0, 1.0);
  }
  o = c * uAlpha * cover;
}`

/** One direction of the export's `boxblur=20:2`: two boxes are a triangle, 41 pixels to each side
 * for brightness and twice that for colour (which ffmpeg blurs at half size). Works in BT.709
 * brightness and colour; the second pass turns it back. One texel is 4 canvas pixels. */
const BLUR_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uStep;
uniform bool uLast;
in vec2 vUv;
out vec4 o;
vec3 yuv(vec3 c) {
  float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return vec3(y, (c.b - y) / 1.8556 + 0.5, (c.r - y) / 1.5748 + 0.5);
}
void main() {
  vec3 sum = vec3(0.0);
  vec2 total = vec2(0.0);
  for (int i = -20; i <= 20; i++) {
    vec2 k = max(vec2(0.0), 1.0 - abs(float(i)) * 4.0 / vec2(41.0, 82.0));
    vec3 c = texture(uTex, vUv + uStep * float(i)).rgb;
    if (!uLast) c = yuv(c);
    sum += c * k.xyy;
    total += k;
  }
  vec3 v = sum / total.xyy;
  if (uLast) {
    float r = v.x + 1.5748 * (v.z - 0.5);
    float b = v.x + 1.8556 * (v.y - 0.5);
    v = vec3(r, (v.x - 0.2126 * r - 0.0722 * b) / 0.7152, b);
  }
  o = vec4(v, 1.0);
}`

const LUT_FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform sampler2D uTex;
uniform sampler3D uLut;
in vec2 vUv;
out vec4 o;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float n = ${LUT_SIZE}.0;
  o = vec4(texture(uLut, (c * (n - 1.0) + 0.5) / n).rgb, 1.0);
}`

interface Target {
  tex: WebGLTexture
  fb: WebGLFramebuffer
  w: number
  h: number
}

export const hexColor = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return Number.isFinite(n)
    ? [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
    : [0, 0, 0]
}

/** `null` when this machine has no WebGL2. */
export function createGlRenderer(canvas: HTMLCanvasElement): Renderer | null {
  const found = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    premultipliedAlpha: true,
  })
  if (!found) return null
  const gl: WebGL2RenderingContext = found

  const shader = (type: number, source: string) => {
    const s = gl.createShader(type)!
    gl.shaderSource(s, source)
    gl.compileShader(s)
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost())
      console.error('reel shader:', gl.getShaderInfoLog(s))
    return s
  }
  const programs: WebGLProgram[] = []
  let broken = false
  const uniforms = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>()
  const program = (frag: string) => {
    const p = gl.createProgram()!
    const vs = shader(gl.VERTEX_SHADER, VERT)
    const fs = shader(gl.FRAGMENT_SHADER, frag)
    gl.attachShader(p, vs)
    gl.attachShader(p, fs)
    gl.linkProgram(p)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
      broken = true
      console.error('reel shader:', gl.getProgramInfoLog(p))
    }
    programs.push(p)
    uniforms.set(p, new Map())
    return p
  }
  const u = (p: WebGLProgram, name: string) => {
    const map = uniforms.get(p)!
    if (!map.has(name)) map.set(name, gl.getUniformLocation(p, name))
    return map.get(name)!
  }
  const quadProg = program(QUAD_FRAG)
  const blurProg = program(BLUR_FRAG)
  const lutProg = program(LUT_FRAG)
  const fadeProg = program(XFADE_FRAG)
  if (broken) {
    for (const p of programs) gl.deleteProgram(p)
    return null
  }

  const vao = gl.createVertexArray()!
  const buffer = gl.createBuffer()!
  gl.bindVertexArray(vao)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  for (const [loc, offset] of [
    [0, 0],
    [1, 8],
    [2, 16],
  ] as const) {
    gl.enableVertexAttribArray(loc)
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 24, offset)
  }
  const verts = new Float32Array(24)

  const texture = (dim: number = gl.TEXTURE_2D) => {
    const tex = gl.createTexture()!
    gl.bindTexture(dim, tex)
    gl.texParameteri(dim, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(dim, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(dim, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(dim, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (dim === gl.TEXTURE_3D) gl.texParameteri(dim, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
    return tex
  }

  const targets = new Map<string, Target>()
  const target = (name: string, w: number, h: number): Target => {
    let t = targets.get(name)
    if (t && t.w === w && t.h === h) return t
    if (t) {
      gl.deleteTexture(t.tex)
      gl.deleteFramebuffer(t.fb)
    }
    const tex = texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    const fb = gl.createFramebuffer()!
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    t = { tex, fb, w, h }
    targets.set(name, t)
    return t
  }

  const pictures = new Map<
    string,
    { tex: WebGLTexture; el: TexImageSource | null; used: number; sent: number }
  >()
  const luts = new Map<string, { tex: WebGLTexture; used: number }>()
  let frameNo = 0

  /** Binds the picture's texture, uploading it when it is new or a video. */
  const bind = (picture: Picture) => {
    let held = pictures.get(picture.key)
    if (!held) {
      held = { tex: texture(), el: null, used: frameNo, sent: -1 }
      pictures.set(picture.key, held)
    }
    held.used = frameNo
    gl.bindTexture(gl.TEXTURE_2D, held.tex)
    // Once a frame: the blurred back and the panes are often the same video.
    if (held.el !== picture.el || (picture.live && held.sent !== frameNo)) {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture.el)
        held.el = picture.el
        held.sent = frameNo
      } catch (e) {
        console.warn('reel picture could not be drawn', e instanceof Error ? e.name : '')
      }
    }
  }

  const bindLut = (key: string, data: Float32Array) => {
    let held = luts.get(key)
    if (!held) {
      held = { tex: texture(gl.TEXTURE_3D), used: frameNo }
      luts.set(key, held)
      const rgba = new Float32Array(LUT_SIZE ** 3 * 4)
      for (let i = 0; i < LUT_SIZE ** 3; i++) {
        rgba.set(data.subarray(i * 3, i * 3 + 3), i * 4)
        rgba[i * 4 + 3] = 1
      }
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      const n = LUT_SIZE
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, rgba)
    }
    held.used = frameNo
    gl.bindTexture(gl.TEXTURE_3D, held.tex)
  }

  let screenW = 1
  let screenH = 1
  const into = (t: Target | null) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t?.fb ?? null)
    gl.viewport(0, 0, t?.w ?? screenW, t?.h ?? screenH)
  }
  const select = (p: WebGLProgram, w: number, h: number, flip = 1) => {
    gl.useProgram(p)
    gl.uniform2f(u(p, 'uSize'), w, h)
    gl.uniform1f(u(p, 'uFlip'), flip)
  }
  /** Draws four corners (tl, tr, bl, br) showing the `uv` rectangle. */
  const rect = (
    corners: [number, number][],
    uv: { x: number; y: number; w: number; h: number },
    box: [number, number],
  ) => {
    for (let i = 0; i < 4; i++) {
      const right = i & 1
      const low = i >> 1
      verts.set(
        [
          corners[i]![0],
          corners[i]![1],
          uv.x + right * uv.w,
          uv.y + low * uv.h,
          right * box[0],
          low * box[1],
        ],
        i * 6,
      )
    }
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STREAM_DRAW)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const corners = (x: number, y: number, w: number, h: number): [number, number][] => [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ]
  const UNIT = { x: 0, y: 0, w: 1, h: 1 }
  const fill = (w: number, h: number) => rect(corners(0, 0, w, h), UNIT, [w, h])

  /** The back and the panes, then colour and zoom, into `out`. */
  const layer = (draw: LayerDraw, w: number, h: number, out: Target) => {
    const work = target('work', w, h)
    let blurred: Target | null = null
    if (draw.back && 'blur' in draw.back) {
      const { blur: picture, src } = draw.back
      const sw = Math.max(2, Math.round(w / 4))
      const sh = Math.max(2, Math.round(h / 4))
      const a = target('blurA', sw, sh)
      const b = target('blurB', sw, sh)
      gl.disable(gl.BLEND)
      into(a)
      select(quadProg, sw, sh)
      gl.uniform1i(u(quadProg, 'uSolid'), 0)
      gl.uniform1f(u(quadProg, 'uRadius'), 0)
      gl.uniform1f(u(quadProg, 'uAlpha'), 1)
      bind(picture)
      const uv = {
        x: src.x / picture.w,
        y: src.y / picture.h,
        w: src.w / picture.w,
        h: src.h / picture.h,
      }
      rect(corners(0, 0, sw, sh), uv, [sw, sh])
      select(blurProg, sw, sh)
      for (const [from, to, dx, dy] of [
        [a, b, 1, 0],
        [b, a, 0, 1],
      ] as const) {
        into(to)
        gl.uniform1i(u(blurProg, 'uLast'), dy)
        gl.bindTexture(gl.TEXTURE_2D, from.tex)
        gl.uniform2f(u(blurProg, 'uStep'), dx / sw, dy / sh)
        fill(sw, sh)
      }
      blurred = a
    }
    into(work)
    const solid = draw.back && 'color' in draw.back ? hexColor(draw.back.color) : [0, 0, 0]
    gl.clearColor(solid[0]!, solid[1]!, solid[2]!, 1)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.enable(gl.BLEND)
    select(quadProg, w, h)
    gl.uniform1i(u(quadProg, 'uSolid'), 0)
    gl.uniform1f(u(quadProg, 'uAlpha'), 1)
    if (blurred) {
      gl.uniform1f(u(quadProg, 'uRadius'), 0)
      gl.bindTexture(gl.TEXTURE_2D, blurred.tex)
      fill(w, h)
    }
    for (const { picture, src, dst, radius } of draw.panes) {
      bind(picture)
      gl.uniform2f(u(quadProg, 'uBox'), dst.w, dst.h)
      gl.uniform1f(u(quadProg, 'uRadius'), Math.min(radius, dst.w / 2, dst.h / 2))
      const uv = {
        x: src.x / picture.w,
        y: src.y / picture.h,
        w: src.w / picture.w,
        h: src.h / picture.h,
      }
      rect(corners(dst.x, dst.y, dst.w, dst.h), uv, [dst.w, dst.h])
    }

    into(out)
    gl.disable(gl.BLEND)
    const z = draw.zoom
    const uv = { x: z.x / w, y: z.y / h, w: z.w / w, h: z.h / h }
    if (draw.lut) {
      select(lutProg, w, h)
      gl.uniform1i(u(lutProg, 'uLut'), 1)
      gl.activeTexture(gl.TEXTURE1)
      bindLut(draw.lut.key, draw.lut.data)
      gl.activeTexture(gl.TEXTURE0)
    } else {
      select(quadProg, w, h)
      gl.uniform1f(u(quadProg, 'uRadius'), 0)
    }
    gl.bindTexture(gl.TEXTURE_2D, work.tex)
    rect(corners(0, 0, w, h), uv, [w, h])
  }

  return {
    kind: 'webgl2',
    draw(frame) {
      if (gl.isContextLost()) return
      frameNo++
      const { w, h } = frame
      if (canvas.width !== w) canvas.width = w
      if (canvas.height !== h) canvas.height = h
      screenW = w
      screenH = h
      gl.bindVertexArray(vao)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.activeTexture(gl.TEXTURE0)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

      const out = target('out', w, h)
      const [first, second] = frame.layers
      if (first && second && frame.transition) {
        const a = target('a', w, h)
        const b = target('b', w, h)
        layer(first, w, h, a)
        layer(second, w, h, b)
        into(out)
        gl.disable(gl.BLEND)
        select(fadeProg, w, h)
        gl.uniform1i(u(fadeProg, 'uA'), 0)
        gl.uniform1i(u(fadeProg, 'uB'), 1)
        gl.uniform1i(u(fadeProg, 'uKind'), TRANSITIONS.indexOf(frame.transition.kind))
        gl.uniform1f(u(fadeProg, 'uP'), frame.transition.p)
        gl.bindTexture(gl.TEXTURE_2D, a.tex)
        gl.activeTexture(gl.TEXTURE1)
        gl.bindTexture(gl.TEXTURE_2D, b.tex)
        gl.activeTexture(gl.TEXTURE0)
        fill(w, h)
      } else if (first) {
        layer(first, w, h, out)
      } else {
        into(out)
        gl.clearColor(0, 0, 0, 1)
        gl.clear(gl.COLOR_BUFFER_BIT)
      }

      into(out)
      gl.enable(gl.BLEND)
      select(quadProg, w, h)
      gl.uniform1i(u(quadProg, 'uSolid'), 0)
      gl.uniform1f(u(quadProg, 'uRadius'), 0)
      for (const o of frame.overlays) {
        bind(o.picture)
        gl.uniform1f(u(quadProg, 'uAlpha'), o.alpha)
        rect(quad(o.x, o.y, o.w, o.h, o.rotation), o.uv, [o.w, o.h])
      }

      into(null)
      gl.disable(gl.BLEND)
      select(quadProg, w, h, -1)
      gl.uniform1f(u(quadProg, 'uAlpha'), 1)
      gl.bindTexture(gl.TEXTURE_2D, out.tex)
      fill(w, h)

      // Pictures nobody drew for a while give their memory back.
      for (const [key, held] of pictures)
        if (frameNo - held.used > 120) {
          gl.deleteTexture(held.tex)
          pictures.delete(key)
        }
      for (const [key, held] of luts)
        if (frameNo - held.used > 120) {
          gl.deleteTexture(held.tex)
          luts.delete(key)
        }
    },
    dispose() {
      for (const t of targets.values()) {
        gl.deleteTexture(t.tex)
        gl.deleteFramebuffer(t.fb)
      }
      for (const held of [...pictures.values(), ...luts.values()]) gl.deleteTexture(held.tex)
      targets.clear()
      pictures.clear()
      luts.clear()
      for (const p of programs) gl.deleteProgram(p)
      gl.deleteBuffer(buffer)
      gl.deleteVertexArray(vao)
    },
  }
}
