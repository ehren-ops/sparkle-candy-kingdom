/* Sparkle Kingdom: older browser support (for example iPad and iPhone on iOS 12 to 14).
   It checks what the browser can do. On a modern browser it does nothing at all.
   On an older one it rewrites the page styles into plain forms that browser understands and adds the few missing
   features the game needs (touch tracing, resize watching). Add ?legacy=1 to the address to test it on a modern
   browser, or ?legacy=0 to turn it off. */
(function () {
  'use strict';
  var q = location.search, forced = /[?&]legacy=[12]/.test(q), off = /[?&]legacy=0/.test(q);
  function supports(p, v) { try { return !!(window.CSS && CSS.supports && CSS.supports(p, v)); } catch (e) { return false; } }
  function flexGap() {
    try {
      var d = document.createElement('div');
      d.style.cssText = 'display:flex;flex-direction:column;row-gap:1px;position:absolute;visibility:hidden';
      d.appendChild(document.createElement('div')); d.appendChild(document.createElement('div'));
      (document.body || document.documentElement).appendChild(d);
      var ok = d.scrollHeight === 1;
      d.parentNode.removeChild(d);
      return ok;
    } catch (e) { return false; }
  }
  var gapOk = flexGap() && !/[?&]legacy=2/.test(q);
  var needs = !supports('width', 'min(1px,2px)') || !supports('width', 'clamp(1px,2px,3px)') || !supports('inset', '0') ||
    !supports('aspect-ratio', '1') || !window.PointerEvent || !window.ResizeObserver || !Element.prototype.replaceChildren ||
    !supports('selector(:has(a))') || !gapOk;
  if (off || !(needs || forced)) return;
  window.SPARKLE_LEGACY = true;
  document.documentElement.className += ' legacy';

  /* ---------- features the game needs ---------- */
  if (!Element.prototype.replaceChildren) {
    Element.prototype.replaceChildren = function () {
      while (this.firstChild) this.removeChild(this.firstChild);
      for (var i = 0; i < arguments.length; i++) {
        var a = arguments[i];
        this.appendChild(typeof a === 'string' ? document.createTextNode(a) : a);
      }
    };
  }
  if (!window.ResizeObserver) {
    window.ResizeObserver = function (cb) {
      var list = [], timer = 0;
      function tick() {
        var out = [];
        list.forEach(function (o) {
          var w = o.el.offsetWidth, h = o.el.offsetHeight;
          if (w !== o.w || h !== o.h) { o.w = w; o.h = h; out.push({ target: o.el }); }
        });
        if (out.length) { try { cb(out, this); } catch (e) { } }
      }
      this.observe = function (el) { list.push({ el: el, w: -1, h: -1 }); if (!timer) timer = setInterval(tick, 250); };
      this.unobserve = function (el) { list = list.filter(function (o) { return o.el !== el; }); };
      this.disconnect = function () { list = []; clearInterval(timer); timer = 0; };
    };
  }
  if (!window.PointerEvent) {
    var map = { pointerdown: ['touchstart', 'mousedown'], pointermove: ['touchmove', 'mousemove'], pointerup: ['touchend', 'mouseup'], pointercancel: ['touchcancel'] };
    var origAdd = EventTarget.prototype.addEventListener, origRem = EventTarget.prototype.removeEventListener, lastTouch = 0;
    EventTarget.prototype.addEventListener = function (type, fn, opts) {
      var m = map[type];
      if (!m || typeof fn !== 'function') return origAdd.call(this, type, fn, opts);
      var self = this;
      var wrap = fn.__pw || (fn.__pw = function (e) {
        var touch = e.type.indexOf('touch') === 0;
        if (touch) lastTouch = Date.now(); else if (Date.now() - lastTouch < 800) return;
        var t = touch ? ((e.changedTouches && e.changedTouches[0]) || (e.touches && e.touches[0])) : e;
        if (!t) return;
        var pe = {
          type: type, target: e.target, currentTarget: e.currentTarget, clientX: t.clientX, clientY: t.clientY,
          pageX: t.pageX, pageY: t.pageY, screenX: t.screenX, screenY: t.screenY, pointerId: touch ? (t.identifier || 0) + 1 : 1,
          pointerType: touch ? 'touch' : 'mouse', isPrimary: true, button: 0, buttons: /up|end|cancel/.test(e.type) ? 0 : 1,
          timeStamp: e.timeStamp, bubbles: e.bubbles, cancelable: e.cancelable, shiftKey: e.shiftKey, ctrlKey: e.ctrlKey,
          preventDefault: function () { if (e.cancelable !== false) e.preventDefault(); },
          stopPropagation: function () { e.stopPropagation(); }, stopImmediatePropagation: function () { e.stopImmediatePropagation(); },
          get defaultPrevented() { return e.defaultPrevented; }
        };
        fn.call(this, pe);
      });
      m.forEach(function (n) { origAdd.call(self, n, wrap, opts); });
    };
    EventTarget.prototype.removeEventListener = function (type, fn, opts) {
      var m = map[type];
      if (!m || typeof fn !== 'function' || !fn.__pw) return origRem.call(this, type, fn, opts);
      var self = this; m.forEach(function (n) { origRem.call(self, n, fn.__pw, opts); });
    };
    ['setPointerCapture', 'releasePointerCapture'].forEach(function (n) { if (!Element.prototype[n]) Element.prototype[n] = function () { }; });
    if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = function () { return false; };
    /* iOS 12 does not know touch-action:none, so stop the page from scrolling while a finger draws or pours */
    var style = document.createElement('style');
    style.textContent = 'canvas,.tracewrap,#pourBtn,.pourbtn{touch-action:manipulation}';
    document.head.appendChild(style);
  }
  /* recording a voice needs MediaRecorder, which these browsers do not have */
  if (!window.MediaRecorder) {
    var hide = document.createElement('style');
    hide.textContent = '.legacy .norec{display:none!important}';
    document.head.appendChild(hide);
    document.addEventListener('DOMContentLoaded', function () {
      var b = document.getElementById('openRec');
      if (b && b.closest('.srow')) b.closest('.srow').className += ' norec';
    });
  }

  /* ---------- style rewriting ---------- */
  function px(u, n, prop) {
    var vw = innerWidth / 100, vh = innerHeight / 100;
    switch (u) {
      case 'px': case '': return n;
      case 'vw': return n * vw;
      case 'vh': case 'dvh': case 'svh': case 'lvh': return n * vh;
      case 'vmin': return n * Math.min(vw, vh);
      case 'vmax': return n * Math.max(vw, vh);
      case 'rem': return n * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
      case '%': return n * (/height|top|bottom/.test(prop) ? vh : vw);
      default: throw new Error('unit ' + u);
    }
  }
  function splitArgs(s) {
    var out = [], d = 0, cur = '';
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '(') d++; else if (c === ')') d--;
      if (c === ',' && d === 0) { out.push(cur); cur = ''; } else cur += c;
    }
    out.push(cur); return out;
  }
  function matching(s, open) {
    var d = 0;
    for (var i = open; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (!d) return i; } }
    return -1;
  }
  /* evaluate a length expression to pixels; throws when it cannot (for example var()) */
  function ev(s, prop) {
    var pos = 0; s = s.trim();
    function ws() { while (pos < s.length && /\s/.test(s[pos])) pos++; }
    function fn(name, inner) {
      var a = splitArgs(inner).map(function (x) { return ev(x, prop); });
      if (name === 'min') return Math.min.apply(null, a);
      if (name === 'max') return Math.max.apply(null, a);
      if (name === 'clamp') return Math.max(a[0], Math.min(a[1], a[2]));
      return a[0];
    }
    function prim() {
      ws();
      var m, rest = s.slice(pos);
      if ((m = /^(calc|min|max|clamp)\(/.exec(rest))) {
        var open = pos + m[0].length - 1, close = matching(s, open);
        if (close < 0) throw new Error('paren');
        var inner = s.slice(open + 1, close); pos = close + 1;
        return m[1] === 'calc' ? ev(inner, prop) : fn(m[1], inner);
      }
      if (rest[0] === '(') {
        var c2 = matching(s, pos); if (c2 < 0) throw new Error('paren');
        var v = ev(s.slice(pos + 1, c2), prop); pos = c2 + 1; return v;
      }
      if ((m = /^(-?[0-9]*\.?[0-9]+)([a-z%]*)/i.exec(rest))) {
        pos += m[0].length; return { n: parseFloat(m[1]), u: m[2].toLowerCase() };
      }
      throw new Error('token ' + rest.slice(0, 10));
    }
    /* values are numbers (px) or unitless {n,u:''} */
    function val(x) { return typeof x === 'number' ? x : px(x.u, x.n, prop); }
    function raw(x) { return typeof x === 'number' ? { n: x, u: 'px' } : x; }
    function term() {
      var a = prim();
      for (; ;) {
        ws(); var c = s[pos];
        if (c !== '*' && c !== '/') return a;
        pos++; var b = prim();
        var ra = raw(a), rb = raw(b);
        if (c === '*') {
          if (!ra.u && !rb.u) a = { n: ra.n * rb.n, u: '' };
          else if (!ra.u) a = val(b) * ra.n; else if (!rb.u) a = val(a) * rb.n; else throw new Error('mul');
        } else { if (!rb.u) a = val(a) / rb.n; else throw new Error('div'); }
      }
    }
    function expr() {
      var a = term();
      for (; ;) {
        ws(); var c = s[pos];
        if (c !== '+' && c !== '-') return a;
        pos++; var b = term();
        a = c === '+' ? val(a) + val(b) : val(a) - val(b);
      }
    }
    var r = expr(); ws();
    if (pos < s.length) throw new Error('trailing');
    return typeof r === 'number' ? r : px(r.u, r.n, prop);
  }
  function mathFns(css) {
    var re = /(^|[^a-z0-9_-])(clamp|min|max)\(/g, out = '', last = 0, m;
    while ((m = re.exec(css))) {
      var open = m.index + m[0].length - 1, close = matching(css, open);
      if (close < 0) break;
      var before = css.slice(0, m.index + m[1].length), pm = /([a-z-]+)\s*:\s*[^;{}]*$/.exec(before), prop = pm ? pm[1] : '';
      var body = css.slice(m.index + m[1].length, close + 1), val;
      try { val = ev(body, prop); } catch (e) { val = null; }
      if (val === null || !isFinite(val)) { re.lastIndex = open + 1; continue; }
      out += css.slice(last, m.index + m[1].length) + (Math.round(val * 10) / 10) + 'px';
      last = close + 1; re.lastIndex = last;
    }
    return out + css.slice(last);
  }
  var countSel = [], ratioSel = [];
  function scanFlex(css, flexOf) {
    css.replace(/([^{}@]+)\{([^{}]*)\}/g, function (m, sel, body) {
      if (/display:\s*(inline-)?flex/.test(body)) {
        var col = /flex-direction:\s*column/.test(body), wrap = /flex-wrap:\s*wrap/.test(body);
        sel.split(',').forEach(function (s) { s = s.trim(); flexOf[s] = { col: col || (flexOf[s] && flexOf[s].col), wrap: wrap || (flexOf[s] && flexOf[s].wrap) }; });
      }
      return m;
    });
  }
  function rewrite(css, flexOf) {
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    /* newer selectors */
    css = css.replace(/:focus-visible/g, ':focus').replace(/([0-9.]+)d(vh|vw)/g, '$1$2').replace(/([0-9.]+)[sl]vh/g, '$1vh');
    css = css.replace(/(^|\})\s*:is\(([^()]*)\)([^{]*)\{/g, function (m, a, list, tail) {
      return a + list.split(',').map(function (o) { return o.trim() + tail; }).join(',') + '{';
    });
    css = css.replace(/([^{},]+?):has\(>:nth-child\((\d+)\):last-child\)/g, function (m, base, n) {
      var b = base.trim(); if (countSel.indexOf(b) < 0) countSel.push(b);
      return base + '[data-n="' + n + '"]';
    });
    /* inset shorthand */
    css = css.replace(/(^|[;{\s])inset:\s*([^;}]+)/g, function (m, p, v) {
      var a = v.trim().split(/\s+/), t = a[0], r = a[1] || t, b = a[2] || t, l = a[3] || r;
      return p + 'top:' + t + ';right:' + r + ';bottom:' + b + ';left:' + l;
    });
    /* grid centering shorthands: one centred item is the same as a centred flex box */
    css = css.replace(/([^{}@]+)\{([^{}]*)\}/g, function (m, sel, body) {
      if (!/place-items/.test(body)) return m;
      var v = /place-items:\s*([a-z-]+)/.exec(body); v = v ? v[1] : 'center';
      if (/display:\s*grid/.test(body) && !/grid-template|grid-auto|grid-column|grid-row/.test(body)) {
        body = body.replace(/display:\s*grid/, 'display:flex').replace(/place-items:\s*[a-z-]+/, 'align-items:' + v + ';justify-content:' + v);
      } else {
        body = body.replace(/place-items:\s*([a-z-]+)/, 'align-items:$1;justify-items:$1');
      }
      return sel + '{' + body + '}';
    });
    /* "as wide as the box, up to N": 100% means the box here, not the screen, so it cannot become a fixed number */
    css = css.replace(/(^|[;{\s])width:\s*min\(\s*100%\s*,\s*([0-9.]+px)\s*\)/g, '$1width:100%;max-width:$2');
    css = css.replace(/(^|[;{\s])width:\s*min\(\s*([0-9.]+px)\s*,\s*100%\s*\)/g, '$1width:100%;max-width:$2');
    css = mathFns(css);
    /* gap in flex rows, as margins */
    scanFlex(css, flexOf);
    css = css.replace(/([^{}@]+)\{([^{}]*)\}/g, function (m, sel, body) {
      var g = /(^|;)\s*gap:\s*([^;]+)/.exec(body), rg = /(^|;)\s*row-gap:\s*([^;]+)/.exec(body), cg = /(^|;)\s*column-gap:\s*([^;]+)/.exec(body);
      var extra = '';
      if (g || rg || cg) {
        var sels = sel.split(',').map(function (s) { return s.trim(); });
        var gv = g ? g[2].trim().split(/\s+/) : [], rv = rg ? rg[2].trim() : gv[0], cv = cg ? cg[2].trim() : (gv[1] || gv[0]);
        var isGrid = /display:\s*(inline-)?grid/.test(body);
        sels.forEach(function (s) {
          if (gapOk) return;
          var f = flexOf[s] || flexOf[s.replace(/\[data-n="\d+"\]$/, '')]; if (isGrid || !f) return;
          var rest = (f.col ? rv : cv);
          if (!rest || rest === '0' || rest === '0px') return;
          if (f.wrap) {
            extra += s + '>*{margin:calc(' + (rv || '0px') + ' / 2) calc(' + (cv || '0px') + ' / 2)}';
          } else if (f.col) extra += s + '>*+*{margin-top:' + rest + '}';
          else extra += s + '>*+*{margin-left:' + rest + '}';
        });
      }
      var ar = /(^|;)\s*aspect-ratio:\s*1(\s*\/\s*1)?\s*(;|$)/.exec(body);
      if (ar) {
        var w = /(^|;)\s*width:\s*([0-9.]+px)/.exec(body);
        if (w) extra += sel + '{height:' + w[2] + '}';
        else sel.split(',').forEach(function (s) { s = s.trim(); if (ratioSel.indexOf(s) < 0) ratioSel.push(s); });
      }
      if (extra && !gapOk) m = m.replace(/(^|[;{])\s*(row-|column-)?gap:\s*[^;}]+;?/g, '$1');
      return m + extra;
    });
    return css;
  }
  var originals = [];
  function styles() {
    var els = document.querySelectorAll('style');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.__orig === undefined) {
        if (/\.legacy-skip/.test(el.className)) continue;
        el.__orig = el.textContent; originals.push(el);
      }
    }
  }
  function apply() {
    styles();
    var flexOf = {};
    originals.forEach(function (el) { try { scanFlex(el.__orig.replace(/\/\*[\s\S]*?\*\//g, ''), flexOf); } catch (e) { } });
    originals.forEach(function (el) {
      var out; try { out = rewrite(el.__orig, flexOf); } catch (e) { out = el.__orig; }
      if (out !== el.textContent) el.textContent = out;
    });
    counts(); ratios();
  }

  /* :has() replacement: number of children as data-n */
  function counts() {
    if (!countSel.length) return;
    countSel.forEach(function (s) {
      var nodes; try { nodes = document.querySelectorAll(s); } catch (e) { return; }
      for (var i = 0; i < nodes.length; i++) {
        var n = String(nodes[i].children.length);
        if (nodes[i].getAttribute('data-n') !== n) nodes[i].setAttribute('data-n', n);
      }
    });
  }
  /* aspect-ratio:1 replacement: height follows width */
  function ratios() {
    ratioSel.forEach(function (s) {
      var nodes; try { nodes = document.querySelectorAll(s); } catch (e) { return; }
      for (var i = 0; i < nodes.length; i++) {
        var w = nodes[i].offsetWidth;
        if (w && nodes[i].style.height !== w + 'px') nodes[i].style.height = w + 'px';
      }
    });
  }
  var pend = 0;
  /* old Safari cannot make a button a flex or grid box, so such a button keeps one inner flex box that centres its content */
  function wrapButtons() {
    var bs = document.querySelectorAll('button');
    for (var i = 0; i < bs.length; i++) {
      var b = bs[i], st = b.__lw;
      if (/(^| )rod( |$)/.test(b.className)) continue; /* rod blocks size themselves; a wrapper would squash them to nothing */
      if (!st) {
        var cs = getComputedStyle(b), d = cs.display;
        if (!/flex|grid/.test(d)) continue;
        var grid = /grid/.test(d), col = !grid && /column/.test(cs.flexDirection);
        var jc = grid ? 'center' : cs.justifyContent, ai = cs.alignItems;
        if (jc === 'normal' || jc === 'stretch') jc = grid ? 'center' : 'flex-start';
        if (ai === 'normal' || ai === 'stretch') ai = 'center';
        var gp = parseFloat(col ? cs.rowGap : cs.columnGap) || 0;
        st = b.__lw = { col: col, jc: jc, ai: ai, wrap: !grid && cs.flexWrap === 'wrap' ? 'wrap' : 'nowrap', gp: gp, ta: cs.textAlign };
        b.style.display = 'block';
      }
      var f = b.firstChild;
      if (f && f.nodeType === 1 && f.className === 'lw' && b.childNodes.length === 1) continue;
      var w = document.createElement('span'); w.className = 'lw';
      w.style.cssText = 'display:-webkit-box;display:-webkit-flex;display:flex;width:100%;-webkit-flex-direction:' + (st.col ? 'column' : 'row') + ';flex-direction:' + (st.col ? 'column' : 'row') + ';-webkit-align-items:' + st.ai + ';align-items:' + st.ai + ';-webkit-justify-content:' + st.jc + ';justify-content:' + st.jc + ';-webkit-flex-wrap:' + st.wrap + ';flex-wrap:' + st.wrap + ';text-align:' + st.ta;
      while (b.firstChild) w.appendChild(b.firstChild);
      if (st.gp) { for (var k = 0; k < w.children.length - 1; k++) w.children[k].style[st.col ? 'marginBottom' : 'marginRight'] = st.gp + 'px'; }
      b.appendChild(w);
    }
  }
  function soon() { if (pend) return; pend = requestAnimationFrame(function () { pend = 0; wrapButtons(); counts(); ratios(); }); }
  apply();
  /* old Safari cannot lay out a button as a grid or a flex box, so each menu button holds one plain flex row: picture, then text */
  var dst = document.createElement('style');
  dst.textContent = '.legacy .door{display:block!important;text-align:left!important}' +
    '.legacy .door .drow{display:-webkit-box;display:-webkit-flex;display:flex;-webkit-flex-direction:row;flex-direction:row;-webkit-align-items:center;align-items:center;width:100%}' +
    '.legacy .door .drow .ico{display:block;-webkit-flex:none;flex:none;margin:0 16px 0 0;grid-row:auto}' +
    '.legacy .door .dtx{display:block;-webkit-flex:1 1 0px;flex:1 1 0px;min-width:0;text-align:left}' +
    '.legacy .door .dtx .dn,.legacy .door .dtx small{display:block;text-align:left}';
  document.head.appendChild(dst);
  function wrapDoors() {
    var ds = document.querySelectorAll('.door');
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      if (d.querySelector('.drow')) continue;
      var ico = d.querySelector('.ico'), dn = d.querySelector('.dn'), sm = d.querySelector('small');
      if (!ico || !dn || !sm) continue;
      var row = document.createElement('span'); row.className = 'drow';
      var w = document.createElement('span'); w.className = 'dtx';
      w.appendChild(dn); w.appendChild(sm);
      row.appendChild(ico); row.appendChild(w);
      d.appendChild(row);
    }
  }
  if (document.readyState !== 'loading') wrapDoors();
  document.addEventListener('DOMContentLoaded', function () {
    wrapDoors();
    apply();
    wrapButtons();
    try { new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); } catch (e) { }
  });
  var rt = 0;
  function again() { clearTimeout(rt); rt = setTimeout(function () { apply(); }, 150); }
  addEventListener('resize', again); addEventListener('orientationchange', again);
})();
