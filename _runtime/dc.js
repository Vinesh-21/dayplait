/* Dayplait page runtime. Renders a page's template with React.
 *
 * A page provides:
 *   <div id="wd-root"></div>
 *   <script type="text/x-wd-template" id="wd-template"> ...markup... </script>
 *   <script> class Component extends DCLogic { renderVals() { return {...}; } } </script>
 *
 * Template syntax:
 *   {{ name.path }}                      a value from renderVals(), in text or in an attribute.
 *                                        An attribute that is only one {{ }} gets the value itself
 *                                        (a function, a boolean...); otherwise it becomes text.
 *   <sc-for list="{{rows}}" as="r">      repeats its content for each item
 *   <sc-if value="{{flag}}">             shows its content when the value is truthy
 *   hint-*                               ignored
 *
 * The template sits in a <script> block so that no HTML parser rewrites it (a browser would drop
 * <sc-for> inside a <select> or <table>). It is parsed here instead, so every non-void element
 * needs a closing tag (or "/>"), and attribute names are used as written (onClick, tabIndex).
 * Blank space that contains a line break is dropped; write a space on one line to keep it.
 */
(function () {
  'use strict';

  var VOID = { area: 1, br: 1, col: 1, embed: 1, hr: 1, img: 1, input: 1, link: 1, meta: 1, source: 1, track: 1, wbr: 1 };
  var ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  var RENAME = { 'class': 'className', 'for': 'htmlFor' };

  var TOKEN = /<!--[\s\S]*?-->|<\/([A-Za-z][\w-]*)\s*>|<([A-Za-z][\w-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'))?)*)\s*(\/?)>|[^<]+|</g;
  var ATTR = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g;
  var BINDING = /\{\{\s*([A-Za-z_$][\w$]*(?:\.[\w$]+)*)\s*\}\}/g;
  var ONLY_BINDING = /^\s*\{\{\s*([A-Za-z_$][\w$]*(?:\.[\w$]+)*)\s*\}\}\s*$/;

  function decode(s) {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (all, e) {
      if (e.charAt(0) !== '#') return Object.prototype.hasOwnProperty.call(ENTITIES, e) ? ENTITIES[e] : all;
      var n = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n <= 0x10ffff ? String.fromCodePoint(n) : all;
    });
  }

  /* template text -> tree of { tag, attrs: [[name, value]], children } and text strings */
  function parse(source) {
    var root = { tag: '', attrs: [], children: [] }, stack = [root], m;
    TOKEN.lastIndex = 0;
    while ((m = TOKEN.exec(source)) !== null) {
      var top = stack[stack.length - 1];
      if (m[0].indexOf('<!--') === 0) continue;
      if (m[1]) {
        if (top.tag !== m[1]) throw new Error('Template: </' + m[1] + '> does not close <' + top.tag + '>');
        stack.pop();
      } else if (m[2]) {
        var node = { tag: m[2], attrs: [], children: [] }, a;
        ATTR.lastIndex = 0;
        while ((a = ATTR.exec(m[3])) !== null) node.attrs.push([a[1], decode(a[2] !== undefined ? a[2] : a[3] !== undefined ? a[3] : '')]);
        top.children.push(node);
        if (!m[4] && !VOID[node.tag]) stack.push(node);
      } else if (m[0].trim() || m[0].indexOf('\n') < 0) {
        /* whitespace containing a line break is only source formatting, so it is dropped */
        top.children.push(decode(m[0]));
      }
    }
    if (stack.length > 1) throw new Error('Template: <' + stack[stack.length - 1].tag + '> is not closed');
    return root.children;
  }

  function lookup(scope, path) {
    var parts = path.split('.'), v = scope;
    for (var i = 0; i < parts.length; i++) {
      if (v === null || v === undefined) return undefined;
      v = v[parts[i]];
    }
    return v;
  }
  function asText(v) { return v === null || v === undefined || typeof v === 'boolean' ? '' : String(v); }
  function fill(str, scope) { return str.replace(BINDING, function (all, path) { return asText(lookup(scope, path)); }); }
  function value(str, scope) { var m = ONLY_BINDING.exec(str); return m ? lookup(scope, m[1]) : fill(str, scope); }

  /* "a: b; c-d: e" -> React style object. A repeated property moves to the end, as in CSS. */
  function styleObject(css) {
    var out = {};
    (css.match(/(?:"[^"]*"|'[^']*'|\([^)]*\)|[^;"'(])+/g) || []).forEach(function (decl) {
      var i = decl.indexOf(':');
      if (i < 0) return;
      var name = decl.slice(0, i).trim(), val = decl.slice(i + 1).trim();
      if (!name || !val) return;
      if (name.indexOf('--') !== 0) name = name.toLowerCase().replace(/^-ms-/, 'ms-').replace(/-([a-z])/g, function (all, c) { return c.toUpperCase(); });
      delete out[name];
      out[name] = val;
    });
    return out;
  }

  function propName(name) {
    if (RENAME[name]) return RENAME[name];
    /* SVG presentation attributes: stroke-width -> strokeWidth. aria-* and data-* stay as they are. */
    if (name.indexOf('-') > 0 && !/^(aria|data)-/.test(name)) return name.replace(/-([a-z])/g, function (all, c) { return c.toUpperCase(); });
    return name;
  }

  function attrOf(node, name) {
    for (var i = 0; i < node.attrs.length; i++) if (node.attrs[i][0] === name) return node.attrs[i][1];
    return '';
  }

  /* h is React.createElement, F is React.Fragment */
  function render(nodes, scope, h, F) {
    return nodes.map(function (node, index) {
      if (typeof node === 'string') return fill(node, scope);
      if (node.tag === 'sc-if') return value(attrOf(node, 'value'), scope) ? h.apply(null, [F, { key: index }].concat(render(node.children, scope, h, F))) : null;
      if (node.tag === 'sc-for') {
        var list = value(attrOf(node, 'list'), scope), as = attrOf(node, 'as');
        if (!Array.isArray(list)) return null;
        return h(F, { key: index }, list.map(function (item, i) {
          var inner = Object.create(scope);
          Object.defineProperty(inner, as, { value: item, enumerable: true });
          return h.apply(null, [F, { key: i }].concat(render(node.children, inner, h, F)));
        }));
      }
      var props = { key: index };
      node.attrs.forEach(function (a) {
        var name = a[0];
        if (name.indexOf('hint-') === 0) return;
        var v = value(a[1], scope);
        if (name === 'style') props.style = styleObject(asText(v));
        else if (/^on[A-Z]/.test(name)) { if (typeof v === 'function') props[name] = v; }
        else if (name === 'value') props.value = v === null || v === undefined ? '' : v;
        else if (name === 'checked' || name === 'disabled' || name === 'autoFocus') props[name] = !!v;
        else props[propName(name)] = v;
      });
      return h.apply(null, [node.tag, props].concat(render(node.children, scope, h, F)));
    });
  }

  if (typeof window === 'undefined') return;
  window.WDRuntime = { parse: parse, render: render, styleObject: styleObject };

  var React = window.React, template = null;

  /* base class of every page's Component: setState, forceUpdate and lifecycle methods are React's */
  window.DCLogic = class DCLogic extends React.Component {
    render() { return React.createElement.apply(null, [React.Fragment, null].concat(render(template, this.renderVals(), React.createElement, React.Fragment))); }
  };

  /* runs after the deferred module scripts (the Tauri bridge), so the store can reach the data file */
  document.addEventListener('DOMContentLoaded', function () {
    var source = document.getElementById('wd-template'), host = document.getElementById('wd-root');
    if (!source || !host) return;
    template = parse(source.textContent);
    /* "Component" is the class the page's own script declared */
    window.ReactDOM.createRoot(host).render(React.createElement(Component, {}));
  });
})();
