#!/usr/bin/env python3
"""Writes THIRD-PARTY-NOTICES.md. Run after adding or upgrading a dependency, font or library:

    npm install && python3 scripts/third_party_notices.py
"""
import json, os, glob, re, subprocess, collections
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
read = lambda p: open(p, encoding='utf-8', errors='replace').read().replace('\r\n', '\n').strip('\n')
env = dict(os.environ, PATH=os.path.expanduser('~/.cargo/bin') + ':' + os.environ['PATH'])
# ---- Rust crates that end up in the released apps (normal dependencies, release targets)
crates = {}
for target in ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'x86_64-pc-windows-msvc']:
    m = json.loads(subprocess.check_output(['cargo', 'metadata', '--format-version', '1', '--locked', '--filter-platform', target, '--manifest-path', 'src-tauri/Cargo.toml'], env=env))
    pk = {p['id']: p for p in m['packages']}; nodes = {n['id']: n for n in m['resolve']['nodes']}
    todo, seen = [m['resolve']['root']], set()
    while todo:
        i = todo.pop()
        if i in seen: continue
        seen.add(i)
        for d in nodes[i]['deps']:
            if any(k['kind'] is None for k in d['dep_kinds']): todo.append(d['pkg'])
    for i in seen - {m['resolve']['root']}: crates[(pk[i]['name'], pk[i]['version'])] = pk[i]
def license_files(d):
    return sorted(f for f in glob.glob(d + '/*') if os.path.isfile(f) and re.match(r'(?i)(licen[cs]e|copying|notice|unlicense|copyright)', os.path.basename(f)))
rows, texts, nofile = [], collections.OrderedDict(), []
def add_texts(label, files):
    for f in files:
        t = read(f)
        if t: texts.setdefault(t, []).append(label)
for (name, ver), p in sorted(crates.items()):
    d = os.path.dirname(p['manifest_path']); lic = p['license'] or 'see licence file'
    rows.append((name, ver, lic, 'https://crates.io/crates/%s/%s' % (name, ver)))
    files = license_files(d)
    if files: add_texts('%s %s' % (name, ver), files)
    else: nofile.append((name, ver, lic, p.get('authors') or []))
npm = []
for name in ['@tauri-apps/api', '@tauri-apps/plugin-dialog']:
    j = json.load(open('node_modules/%s/package.json' % name))
    npm.append((name, j['version'], j.get('license', 'MIT OR Apache-2.0'), 'https://www.npmjs.com/package/%s/v/%s' % (name, j['version'])))
lic = 'licenses/'
block = lambda t: '````text\n' + t + '\n````'
out = ['# Third-party notices', '',
 'Dayplait is released under the MIT License (see `LICENSE`). That licence covers Dayplait\'s own code. The components below belong to their authors and stay under their own licences.', '',
 'Product names and logos that may appear in third-party content are trademarks of their owners.', '',
 '## Bundled interface code', '',
 '### React, ReactDOM and Scheduler 18.3.1', 'Files: `_runtime/react.js`, `_runtime/react-dom.js`. MIT License.', '', block(read(lic + 'react.txt')), '',
 '`react-dom.js` includes a custom build of Modernizr 3.0.0pre, also MIT licensed.', '',
 '## Fonts', '', 'The fonts in `fonts/` are under the SIL Open Font License 1.1. The copyright notices and the licence text are in `fonts/OFL.txt`:', '', block(read('fonts/OFL.txt')), '',
 'The font files were taken from the Excalidraw project, which is distributed under this licence:', '', block(read('fonts/LICENSE-excalidraw-MIT.txt')), '',
 '## Canvas libraries', '',
 'The drawings in `libraries/` come from [excalidraw-libraries](https://github.com/excalidraw/excalidraw-libraries), published under the MIT License. The coloured "Google" lettering was removed from the web application drawing in System Design.', '',
 '| File | Library | Author |', '|---|---|---|']
for x in json.load(open('libraries/index.json')):
    out.append('| `%s` | %s | %s |' % (x['file'], x['name'], x['author']))
out += ['', block(read(lic + 'excalidraw-libraries.txt')), '',
 '## Development tooling (not part of the app)', '', 'The files in `.specify/` and `.claude/skills/speckit-*` come from [GitHub Spec Kit](https://github.com/github/spec-kit).', '', block(read(lic + 'spec-kit.txt')), '',
 '## JavaScript packages compiled into the app', '', '| Package | Version | Licence |', '|---|---|---|']
out += ['| [%s](%s) | %s | %s |' % (n, u, v, l) for n, v, l, u in npm]
api = 'node_modules/@tauri-apps/api/'
out += ['', 'These are part of the Tauri project. Its licence files:', '', block(read(api + 'LICENSE-MIT')), '',
 '## Rust crates compiled into the app', '',
 'Where a crate offers a choice of licences, any one of them applies. Crates under the Mozilla Public License 2.0 are used unmodified; their source code is available at the linked page.', '',
 '| Crate | Version | Licence |', '|---|---|---|']
out += ['| [%s](%s) | %s | %s |' % (n, u, v, l) for n, v, l, u in rows]
if nofile:
    out += ['', '### Crates that ship no licence file', '', 'Their licence is the one named in the table above; the standard texts appear below.', '']
    out += ['- %s %s (%s)%s' % (n, v, l, ': ' + ', '.join(a) if a else '') for n, v, l, a in nofile]
out += ['', '### Licence texts', '']
for t, who in texts.items():
    out += ['#### ' + ', '.join(sorted(set(who))), '', block(t), '']
open('THIRD-PARTY-NOTICES.md', 'w').write('\n'.join(out).rstrip() + '\n')
have = '\n'.join(texts)
print('crates:', len(rows), '| distinct licence texts:', len(texts), '| without licence file:', [(n, l) for n, v, l, a in nofile])
print('licence ids:', collections.Counter(r[2] for r in rows).most_common())
print('standard texts present: apache', 'Apache License' in have, '| mpl', 'Mozilla Public License Version 2.0' in have, '| mit', 'Permission is hereby granted' in have, '| unicode', 'UNICODE LICENSE' in have.upper())
