"""What Dayplait ships or fetches besides npm packages and Rust crates: source kept in the
repository, and the speech model. Used by check-licences.py and third_party_notices.py.
"""
import hashlib, os, re

# Source kept in the repository and compiled into the app, unmodified.
VENDORED = [{
    'name': 'whisper.cpp and ggml (speech engine)',
    'folder': 'src-tauri/voice/vendor/whisper.cpp',
    'manifest': 'src-tauri/voice/vendor/whisper.cpp.sha256',
    'licence': 'MIT',
    'licence_file': 'LICENSE',
    # the holder named in that file; other holders named in the source are listed separately
    'main_holder': 'The ggml authors',
}]

# Downloaded by the user's app after they agree (constitution II). One of these will be offered.
SPEECH_MODEL = {
    'name': 'Whisper English speech model, in the format of whisper.cpp',
    'source': 'https://huggingface.co/ggerganov/whisper.cpp',
    'revision': '5359861c739e955e79d9a303bcbc70fb988958b1',
    'files': [
        ('ggml-base.en.bin', 147964211, 'a03779c86df3323075f5e796cb2ce5029f00ec8869eee3fdfb897afe36c6d002'),
        ('ggml-small.en.bin', 487614201, 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d'),
    ],
    'licence': 'MIT',
    'licence_file': 'licenses/whisper-model.txt',
}

# Words that mean a file in kept source is under some other licence than the one declared.
OTHER_LICENCES = re.compile(
    r'GNU (General|Lesser|Affero)|Apache License|Mozilla Public License|Creative Commons|\bL?GPL\b')
SPDX = re.compile(r'SPDX-License-Identifier:\s*([^\s*]+(?:\s+(?:AND|OR|WITH)\s+[^\s*]+)*)')
HOLDER = re.compile(r'(Copyright\s*(?:\([cC]\)\s*)?(?:\d{4}(?:\s*-\s*\d{4})?)\s+[^*\n]+)')


def files_of(folder):
    """Every file below a folder, as sorted paths with forward slashes."""
    found = []
    for parent, _, names in os.walk(folder):
        for name in names:
            if name != '.DS_Store':
                found.append(os.path.relpath(os.path.join(parent, name), folder).replace(os.sep, '/'))
    return sorted(found)


def digest(path):
    with open(path, 'rb') as f:
        return hashlib.sha256(f.read()).hexdigest()


def write_manifest(root, entry):
    folder = os.path.join(root, entry['folder'])
    lines = ['%s  %s\n' % (digest(os.path.join(folder, name)), name) for name in files_of(folder)]
    with open(os.path.join(root, entry['manifest']), 'w', encoding='utf-8', newline='\n') as f:
        f.writelines(lines)


def problems(root, entry):
    """Reasons why kept source is not what was reviewed, or names another licence."""
    folder = os.path.join(root, entry['folder'])
    try:
        with open(os.path.join(root, entry['manifest']), encoding='utf-8') as f:
            listed = dict(reversed(line.rstrip('\n').split('  ', 1)) for line in f if line.strip())
    except OSError:
        return ['%s: no list of reviewed files (%s)' % (entry['name'], entry['manifest'])]
    present = files_of(folder)
    found = []
    if entry['licence_file'] not in present:
        found.append('%s: licence file missing' % entry['name'])
    found += ['%s: not in the reviewed list: %s' % (entry['name'], n) for n in present if n not in listed]
    found += ['%s: missing: %s' % (entry['name'], n) for n in sorted(listed) if n not in present]
    for name in present:
        path = os.path.join(folder, name)
        if name in listed and digest(path) != listed[name]:
            found.append('%s: changed: %s' % (entry['name'], name))
        with open(path, encoding='utf-8', errors='replace') as f:
            text = f.read()
        if OTHER_LICENCES.search(text):
            found.append('%s: names another licence: %s' % (entry['name'], name))
        for identifier in SPDX.findall(text):
            if identifier != entry['licence']:
                found.append('%s: %s is marked %s' % (entry['name'], name, identifier))
    return found


def other_holders(root, entry):
    """{copyright line: [files]} for holders other than the one in the main licence file."""
    folder = os.path.join(root, entry['folder'])
    found = {}
    for name in files_of(folder):
        if name == entry['licence_file']:
            continue
        with open(os.path.join(folder, name), encoding='utf-8', errors='replace') as f:
            for line in HOLDER.findall(f.read()):
                line = ' '.join(line.split()).rstrip('.')
                if entry['main_holder'] not in line and name not in found.setdefault(line, []):
                    found[line].append(name)
    return found


def version_of(root, entry):
    with open(os.path.join(root, entry['folder'], 'VERSION'), encoding='utf-8') as f:
        return f.readline().strip()
