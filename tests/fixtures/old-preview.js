// A frozen copy of how the note preview up to version 0.4.0 read a note (segs and mdBlocks from
// store.js, unchanged). The tests compare the new reading with it. Do not edit the functions.
  function segs(text) {
    var out = [];
    var re = /(\*\*[^*]+\*\*|`[^`]+`|\[\[[^\]]+\]\]|#TASK-\d+)/g;
    var last = 0;
    var m;
    var s = text || '';
    while ((m = re.exec(s)) !== null) {
      if (m.index > last) out.push({ kind: 'text', text: s.slice(last, m.index) });
      var tok = m[0];
      if (tok.indexOf('**') === 0) out.push({ kind: 'bold', text: tok.slice(2, -2) });
      else if (tok.charAt(0) === '`') out.push({ kind: 'code', text: tok.slice(1, -1) });
      else if (tok.indexOf('[[') === 0) out.push({ kind: 'note', text: tok.slice(2, -2), ref: tok.slice(2, -2) });
      else out.push({ kind: 'task', text: tok.slice(1), ref: tok.slice(1) });
      last = m.index + tok.length;
    }
    if (last < s.length) out.push({ kind: 'text', text: s.slice(last) });
    if (!out.length) out.push({ kind: 'text', text: '' });
    return out;
  }

  function mdBlocks(text) {
    var lines = (text || '').split('\n');
    var out = [];
    var i = 0;
    while (i < lines.length) {
      var ln = lines[i];
      if (/^```/.test(ln)) {
        var buf = [];
        i++;
        while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push({ kind: 'code', text: buf.join('\n') });
        continue;
      }
      var h = /^(#{1,3}) (.+)$/.exec(ln);
      var c = /^\s*[-*] \[( |x|X)\] (.*)$/.exec(ln);
      var b = /^\s*[-*] (.*)$/.exec(ln);
      var o = /^\s*(\d+)\. (.*)$/.exec(ln);
      var q = /^> ?(.*)$/.exec(ln);
      if (h) out.push({ kind: 'h' + h[1].length, segs: segs(h[2]) });
      else if (c) out.push({ kind: 'check', checked: c[1] !== ' ', segs: segs(c[2]), line: i });
      else if (b) out.push({ kind: 'li', segs: segs(b[1]) });
      else if (o) out.push({ kind: 'oli', num: o[1], segs: segs(o[2]) });
      else if (q) out.push({ kind: 'quote', segs: segs(q[1]) });
      else if (ln.trim() !== '') out.push({ kind: 'p', segs: segs(ln) });
      i++;
    }
    return out;
  }

module.exports = { segs, mdBlocks };
