/* Custom scene widget sandbox bootstrap. The ONLY script that runs in the frame.
 *
 * Scene widget custom code is HTML and CSS with fields, never code: the markup is parsed
 * into an inert document, stripped of anything that runs, navigates or fetches, and only then
 * are the widget tokens and field values written in as text (never as markup). Unlike the
 * one-shot alert sandbox, live scene widgets stay mounted and re-render cleanly whenever the
 * widget state, countdown, music or editor test sliders change.
 */
;(function () {
  'use strict'
  var root = document.getElementById('fc-custom-root')
  var styleEl = document.getElementById('fc-custom-style')
  var PARENT = (function () {
    var a = document.documentElement.getAttribute('data-parent') || ''
    if (!a) a = new URLSearchParams(location.search).get('origin') || ''
    return /^https?:\/\/[^/?#\\]+$/.test(a) ? a : ''
  })()
  if (!PARENT || !root || !styleEl) return

  var MAX_HTML = 80000
  var MAX_CSS = 80000
  var MAX_EXPANDED = 200000
  var BANNED_TAGS = {
    script: 1,
    meta: 1,
    base: 1,
    form: 1,
    iframe: 1,
    frame: 1,
    frameset: 1,
    object: 1,
    embed: 1,
    link: 1,
    applet: 1,
    noscript: 1,
    noembed: 1,
    noframes: 1,
    xmp: 1,
    plaintext: 1,
    textarea: 1,
    title: 1,
    template: 1,
    math: 1,
    foreignobject: 1,
    use: 1,
    animate: 1,
    set: 1,
    animatemotion: 1,
    animatetransform: 1,
    input: 1,
    button: 1,
    select: 1,
    audio: 1,
    video: 1,
    source: 1,
    track: 1,
  }
  var BANNED_ATTRS = { srcdoc: 1, formaction: 1, action: 1, 'http-equiv': 1, ping: 1 }
  var URL_ATTRS = {
    href: 1,
    src: 1,
    'xlink:href': 1,
    poster: 1,
    data: 1,
    background: 1,
    srcset: 1,
    cite: 1,
    longdesc: 1,
    manifest: 1,
    icon: 1,
  }
  var HOSTS = [
    'static-cdn.jtvnw.net',
    'yt3.ggpht.com',
    'files.kick.com',
    'cdn.ferrocast.com',
    'cdn.discordapp.com',
  ]
  var appliedFieldKeys = Object.create(null)

  function isObj(v) {
    return typeof v === 'object' && v !== null && !Array.isArray(v)
  }
  function validFieldKey(k) {
    return typeof k === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(k)
  }
  function tokenAttrOk(n) {
    return (
      n === 'alt' ||
      n === 'title' ||
      n === 'aria-label' ||
      n === 'aria-description' ||
      n === 'aria-valuetext' ||
      n.indexOf('data-') === 0
    )
  }

  function isIdentPrev(src, idx) {
    if (idx <= 0) return false
    var code = src.charCodeAt(idx - 1)
    return (
      (code >= 48 && code <= 57) ||
      (code >= 65 && code <= 90) ||
      (code >= 97 && code <= 122) ||
      code === 95 ||
      code === 45 ||
      code >= 128
    )
  }
  function decodeCp(hex) {
    var cp = parseInt(hex, 16)
    return cp > 0 && cp <= 0x10ffff && (cp < 0xd800 || cp > 0xdfff)
      ? String.fromCodePoint(cp)
      : '\ufffd'
  }
  function matchUnquotedUrlStart(src, idx) {
    if (isIdentPrev(src, idx)) return null
    var p = idx
    var ident = ''
    for (var n = 0; n < 3; n++) {
      if (p >= src.length) return null
      var c = src.charAt(p)
      if (c === '\\') {
        if (p + 1 >= src.length || src.charAt(p + 1) === '\n') return null
        p += 1
        var hex = ''
        while (hex.length < 6 && p < src.length && /[0-9a-fA-F]/.test(src.charAt(p))) {
          hex += src.charAt(p)
          p += 1
        }
        if (!hex) {
          ident += src.charAt(p)
          p += 1
        } else {
          if (
            p < src.length &&
            (src.charAt(p) === ' ' || src.charAt(p) === '\t' || src.charAt(p) === '\n')
          )
            p += 1
          ident += decodeCp(hex)
        }
      } else {
        ident += c
        p += 1
      }
    }
    if (ident.toLowerCase() !== 'url') return null
    if (p >= src.length || src.charAt(p) !== '(') return null
    var q = p + 1
    while (
      q < src.length &&
      (src.charAt(q) === ' ' || src.charAt(q) === '\t' || src.charAt(q) === '\n')
    )
      q += 1
    if (q < src.length && (src.charAt(q) === '"' || src.charAt(q) === "'")) return null
    return p
  }
  function readUrlBody(afterOpen) {
    var quote = null
    for (var i = 0; i < afterOpen.length; i++) {
      var c = afterOpen.charAt(i)
      if (quote) {
        if (c === quote) quote = null
        continue
      }
      if (c === '"' || c === "'") {
        quote = c
        continue
      }
      if (c === ')') return afterOpen.slice(0, i)
    }
    return afterOpen
  }
  function normCss(css) {
    var src = css.replace(/\r\n|\r|\f/g, '\n')
    var noComments = ''
    var quote = null
    var inUrl = false
    var i
    for (i = 0; i < src.length; i++) {
      var c = src.charAt(i)
      if (quote) {
        noComments += c
        if (c === '\\') noComments += src.charAt(++i)
        else if (c === quote || c === '\n') quote = null
      } else if (inUrl) {
        noComments += c
        if (c === '\\') noComments += src.charAt(++i)
        else if (c === ')') inUrl = false
      } else if (c === '"' || c === "'") {
        quote = c
        noComments += c
      } else if (c === '/' && src.charAt(i + 1) === '*') {
        var end = src.indexOf('*/', i + 2)
        i = end === -1 ? src.length : end + 1
      } else {
        var urlOpen = matchUnquotedUrlStart(src, i)
        if (urlOpen !== null) {
          noComments += src.slice(i, urlOpen + 1)
          i = urlOpen
          inUrl = true
        } else if (c === '\\') {
          noComments += c
          if (i + 1 < src.length && src.charAt(i + 1) !== '\n') noComments += src.charAt(++i)
        } else {
          noComments += c
        }
      }
    }
    var out = ''
    for (i = 0; i < noComments.length; i++) {
      var ch = noComments.charAt(i)
      if (ch !== '\\') {
        out += ch
        continue
      }
      var hex = ''
      while (
        hex.length < 6 &&
        i + 1 < noComments.length &&
        /[0-9a-fA-F]/.test(noComments.charAt(i + 1))
      )
        hex += noComments.charAt(++i)
      if (!hex) {
        if (i + 1 < noComments.length) {
          var next = noComments.charAt(++i)
          if (next !== '\n') out += next
        }
        continue
      }
      if (i + 1 < noComments.length && /[ \t\n]/.test(noComments.charAt(i + 1))) i += 1
      out += decodeCp(hex)
    }
    return out.toLowerCase()
  }
  function cssOk(css) {
    if (css.length > MAX_CSS) return false
    var l = normCss(css)
    var bad = [
      '@import',
      'expression(',
      'javascript:',
      '-moz-binding',
      'behavior:',
      'image-set(',
      'src(',
    ]
    for (var i = 0; i < bad.length; i++) if (l.indexOf(bad[i]) !== -1) return false
    var at = l.indexOf('url(')
    while (at !== -1) {
      var afterOpen = l.slice(at + 4)
      if (readUrlBody(afterOpen).indexOf('/*') !== -1) return false
      var inner = afterOpen.replace(/^\s+/, '').replace(/^["']+/, '')
      if (inner.indexOf('data:image/') !== 0) return false
      at = l.indexOf('url(', at + 4)
    }
    return true
  }
  function urlOk(value) {
    var v = String(value).trim().toLowerCase()
    // eslint-disable-next-line no-control-regex
    if (/[\s\u0000-\u001f\u007f\\]/.test(v)) return false
    if (v.indexOf('&') !== -1 && v.indexOf('https://') !== 0) return false
    if (v.charAt(0) === '#') return true
    var m = /^data:image\/(png|jpeg|gif|webp|avif);/.exec(v)
    if (m) return true
    if (v.indexOf('https://') === 0) {
      var host = v.slice(8).split(/[/?#]/)[0]
      return HOSTS.indexOf(host) !== -1
    }
    return false
  }

  function sanitize(node) {
    var kids = Array.prototype.slice.call(node.childNodes)
    for (var i = 0; i < kids.length; i++) {
      var c = kids[i]
      if (c.nodeType === 8) {
        node.removeChild(c)
        continue
      }
      if (c.nodeType !== 1) continue
      var name = (c.localName || '').toLowerCase()
      if (BANNED_TAGS[name]) {
        node.removeChild(c)
        continue
      }
      if (name === 'style') {
        var rawCss = c.textContent || ''
        if (rawCss.indexOf('<') !== -1 || !cssOk(rawCss)) {
          node.removeChild(c)
          continue
        }
      }
      var attrs = Array.prototype.slice.call(c.attributes)
      for (var j = 0; j < attrs.length; j++) {
        var an = attrs[j].name.toLowerCase()
        var av = attrs[j].value
        var drop = false
        if (an.indexOf('on') === 0 || BANNED_ATTRS[an]) drop = true
        else if (URL_ATTRS[an]) drop = !urlOk(av)
        else if (an === 'style') drop = !cssOk('x{' + av + '}')
        if (drop) c.removeAttribute(attrs[j].name)
      }
      sanitize(c)
    }
  }

  function fillTokens(text, map, budget) {
    return text.replace(/\{\{?([a-zA-Z0-9_:]+)(?:\|([^}]*))?\}?\}/g, function (full, nm, filt) {
      if (full.indexOf('{{') === 0) return full.slice(1, -1)
      var out = ''
      if (Object.prototype.hasOwnProperty.call(map, nm) && map[nm] !== '') out = map[nm]
      else if (filt && filt.indexOf('default:') === 0)
        out = filt.slice(8).replace(/^["']|["']$/g, '')
      if (out.length > budget.left) out = out.slice(0, Math.max(0, budget.left))
      budget.left -= out.length
      return out
    })
  }
  function substitute(node, map, budget, inStyle) {
    for (var c = node.firstChild; c; c = c.nextSibling) {
      if (c.nodeType === 3) {
        if (!inStyle) c.nodeValue = fillTokens(c.nodeValue || '', map, budget)
      } else if (c.nodeType === 1) {
        var name = (c.localName || '').toLowerCase()
        var attrs = Array.prototype.slice.call(c.attributes)
        for (var j = 0; j < attrs.length; j++) {
          var an = attrs[j].name.toLowerCase()
          if (tokenAttrOk(an))
            c.setAttribute(attrs[j].name, fillTokens(attrs[j].value, map, budget))
        }
        substitute(c, map, budget, name === 'style')
      }
    }
  }

  function safeCssVal(v) {
    var s = String(v == null ? '' : v)
    if (s.length > 500 || /[\\/*;{}<>()"'`\n\r]/.test(s)) return ''
    if (/url|image-set|src|expression|@import|javascript/i.test(s)) return ''
    return s
  }

  function validate(msg) {
    if (!isObj(msg) || msg.type !== 'ferro-custom-widget') return null
    var p = msg.payload
    if (!isObj(p) || typeof p.html !== 'string' || p.html.length > MAX_HTML) return null
    if (typeof p.css !== 'string' || p.css.length > MAX_CSS || !isObj(p.vars) || !isObj(p.fields))
      return null
    return p
  }

  function render(p) {
    if (!cssOk(p.css)) return false
    var map = Object.create(null)
    var k
    for (k in p.vars)
      if (Object.prototype.hasOwnProperty.call(p.vars, k) && typeof p.vars[k] === 'string')
        map[k] = p.vars[k]

    var docStyle = document.documentElement.style
    var nextKeys = Object.create(null)
    for (k in p.fields) {
      if (!Object.prototype.hasOwnProperty.call(p.fields, k) || !validFieldKey(k)) continue
      var fv = p.fields[k]
      if (typeof fv !== 'string' && typeof fv !== 'number' && typeof fv !== 'boolean') continue
      if (!Object.prototype.hasOwnProperty.call(map, k)) map[k] = String(fv)
      var sv = safeCssVal(fv)
      if (sv !== '') {
        docStyle.setProperty('--field-' + k, sv)
        nextKeys[k] = 1
      }
    }
    for (k in appliedFieldKeys) {
      if (!Object.prototype.hasOwnProperty.call(nextKeys, k)) {
        docStyle.removeProperty('--field-' + k)
      }
    }
    appliedFieldKeys = nextKeys

    styleEl.textContent = p.css
    var body = new DOMParser().parseFromString('<!doctype html><body>' + p.html, 'text/html').body
    sanitize(body)
    substitute(body, map, { left: MAX_EXPANDED }, false)
    while (root.firstChild) root.removeChild(root.firstChild)
    while (body.firstChild) {
      var n = body.firstChild
      body.removeChild(n)
      root.appendChild(document.importNode(n, true))
    }
    return true
  }

  function onMessage(ev) {
    if (ev.source !== window.parent || ev.origin !== PARENT) return
    if (!isObj(ev.data) || ev.data.type !== 'ferro-custom-widget') return
    var p = validate(ev.data)
    if (!p) {
      var badId = isObj(ev.data.payload) ? String(ev.data.payload.widget_id || '') : ''
      window.parent.postMessage({ type: 'ferro-custom-widget-error', id: badId }, PARENT)
      return
    }
    try {
      if (!render(p)) {
        window.parent.postMessage(
          { type: 'ferro-custom-widget-error', id: String(p.widget_id || '') },
          PARENT,
        )
        return
      }
      window.parent.postMessage(
        { type: 'ferro-custom-widget-rendered', id: String(p.widget_id || '') },
        PARENT,
      )
    } catch {
      window.parent.postMessage(
        { type: 'ferro-custom-widget-error', id: String(p.widget_id || '') },
        PARENT,
      )
    }
  }

  window.addEventListener('message', onMessage)
  window.parent.postMessage({ type: 'ferro-custom-widget-ready' }, PARENT)
})()
