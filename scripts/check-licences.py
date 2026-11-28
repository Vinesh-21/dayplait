#!/usr/bin/env python3
"""Fails if a package that ships with Dayplait has a licence outside the project rules.

The rules are Principle V of .specify/memory/constitution.md. Run from anywhere:

    npm ci && python3 scripts/check-licences.py

Checked: the npm packages the app is built from (package-lock.json, without development-only
packages) and the Rust crates compiled into the macOS and Windows apps.

Development-only tools are never shipped, so they are not checked here. One of them has an
exception recorded by the maintainer on 2026-11-28: the test browsers that Playwright downloads
contain LGPL parts. They are not distributed or linked.
"""
import json, os, re, subprocess, sys

ALLOWED = {'MIT', 'BSD-2-Clause', 'BSD-3-Clause', 'Apache-2.0', 'ISC', 'Zlib', 'Unicode-3.0'}

# MPL-2.0 is allowed only for packages used unmodified, and each use must be flagged. Adding a
# name here is that flag; do it only for a package that is not patched or vendored.
FLAGGED_MPL = {
    # part of Tauri's own dependencies, taken unchanged from crates.io
    'cssparser', 'cssparser-macros', 'dtoa-short', 'option-ext', 'selectors',
}

TARGETS = ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'x86_64-pc-windows-msvc']


class BadExpression(ValueError):
    pass


def allows(expression, allowed):
    """Whether a licence expression can be satisfied using only the allowed licences."""
    # crates.io also writes a choice as "MIT/Apache-2.0"
    tokens = re.findall(r'\(|\)|[^\s()]+', expression.replace('/', ' OR '))
    if not tokens:
        raise BadExpression('empty')
    position = [0]

    def peek():
        return tokens[position[0]] if position[0] < len(tokens) else None

    def take():
        token = peek()
        position[0] += 1
        return token

    def choice():
        result = both()
        while peek() == 'OR':
            take()
            other = both()
            result = result or other
        return result

    def both():
        result = one()
        while peek() == 'AND':
            take()
            other = one()
            result = result and other
        return result

    def one():
        token = take()
        if token == '(':
            result = choice()
            if take() != ')':
                raise BadExpression(expression)
            return result
        if token in (None, ')', 'AND', 'OR', 'WITH'):
            raise BadExpression(expression)
        if peek() == 'WITH':  # an exception only adds permission to the licence it follows
            take()
            if take() is None:
                raise BadExpression(expression)
        return token in allowed

    result = choice()
    if peek() is not None:
        raise BadExpression(expression)
    return result


def verdict(name, expression):
    """None when the package is acceptable, otherwise the reason it is not."""
    if not expression:
        return 'no licence named'
    try:
        if allows(expression, ALLOWED):
            return None
        if allows(expression, ALLOWED | {'MPL-2.0'}):
            return None if name in FLAGGED_MPL else '%s: MPL-2.0 package that is not flagged' % expression
    except BadExpression:
        return 'licence not understood: %s' % expression
    return '%s is not an allowed licence' % expression


def npm_packages(root='.'):
    """(name, version, licence, folder) of every package the app ships, direct and indirect."""
    with open(os.path.join(root, 'package-lock.json'), encoding='utf-8') as f:
        lock = json.load(f)
    found = []
    for path, entry in sorted(lock.get('packages', {}).items()):
        if not path or entry.get('dev') or entry.get('link'):
            continue
        name = path.split('node_modules/')[-1]
        licence = entry.get('license')
        manifest = os.path.join(root, path, 'package.json')
        if not licence and os.path.isfile(manifest):
            with open(manifest, encoding='utf-8') as f:
                licence = json.load(f).get('license')
        found.append((name, entry.get('version', '?'), licence if isinstance(licence, str) else None, path))
    return found


def rust_crates(root='.'):
    """(name, version, licence, cargo metadata) of every crate compiled into a released app."""
    env = dict(os.environ, PATH=os.path.expanduser('~/.cargo/bin') + os.pathsep + os.environ.get('PATH', ''))
    found = {}
    for target in TARGETS:
        out = subprocess.check_output(['cargo', 'metadata', '--format-version', '1', '--locked', '--filter-platform', target,
                                       '--manifest-path', os.path.join(root, 'src-tauri', 'Cargo.toml')], env=env)
        meta = json.loads(out)
        packages = {p['id']: p for p in meta['packages']}
        nodes = {n['id']: n for n in meta['resolve']['nodes']}
        todo, seen = [meta['resolve']['root']], set()
        while todo:
            current = todo.pop()
            if current in seen:
                continue
            seen.add(current)
            for dep in nodes[current]['deps']:
                if any(kind['kind'] is None for kind in dep['dep_kinds']):
                    todo.append(dep['pkg'])
        for crate in seen - {meta['resolve']['root']}:
            p = packages[crate]
            found[(p['name'], p['version'])] = p
    return [(name, version, p.get('license'), p) for (name, version), p in sorted(found.items())]


def main():
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    bad, flagged = [], []
    npm = npm_packages(root)
    crates = rust_crates(root)
    for kind, packages in (('npm', npm), ('crate', crates)):
        for name, version, licence, info in packages:
            reason = verdict(name, licence)
            if not reason and name in FLAGGED_MPL and kind == 'crate' and not str(info.get('source') or '').startswith('registry+'):
                reason = 'a flagged MPL-2.0 crate must be used unmodified, from the crate registry'
            if reason:
                bad.append('%s %s %s: %s' % (kind, name, version, reason))
            elif licence and 'MPL-2.0' in licence and name in FLAGGED_MPL:
                flagged.append('%s %s' % (name, version))
    print('Checked %d npm packages and %d Rust crates that ship with the app.' % (len(npm), len(crates)))
    if flagged:
        print('MPL-2.0, used unmodified (flagged): ' + ', '.join(flagged))
    if bad:
        print('\nNot allowed by the project rules:\n  ' + '\n  '.join(bad))
        return 1
    print('All licences are allowed.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
