#!/usr/bin/env python3
"""Build the two-language library/ from the original app and the Bangla modules.

Usage: python3 tools/build_library.py <original app folder> <Bangla modules folder>

Each module folder gets module.en.md (English text), module.bn.md (Bangla text)
and one images/ folder used by both languages.

Only reads the two sources and only writes to library/ next to this script's folder.
Safe to run again: unchanged files are left alone and stale files are removed.
The library folders are updated in place so that Docker bind mounts stay valid.
"""
import filecmp
import json
import os
import re
import shutil
import sys
import unicodedata
from pathlib import Path
from urllib.parse import unquote

NEW = Path(__file__).resolve().parent.parent
LIB = NEW / 'library'
CATEGORIES = ['Defensive', 'General', 'Offensive', 'Purple']
COURSES = ['OSAI', 'OSEP']
PATHS_PARENT = 'Job Role & Skill Learning Paths'
EXPECTED = {'Defensive': 198, 'General': 57, 'Offensive': 100, 'Purple': 4, 'OSAI': 11, 'OSEP': 23}
EXPECTED_LINKS = 13024
EXPECTED_PATHS = 25
SUFFIX = ' (Bangla).md'
ORIGINAL_NAME = 'Cybersecurity-study-platform'

# Only the path text up to and including /images/ is replaced.
LINK = re.compile(r'(?:\.\./)+' + ORIGINAL_NAME + r'/[^\n]*?/images/')
# A relative picture link in Markdown or HTML.
IMAGE_REF = re.compile(r'''(?:\]\(\s*<?|\bsrc\s*=\s*["'])(?:\./)?(images/[^\s"'<>)]+)''')
# Every picture address, wherever it points. Alt text may hold one level of [ ].
PICTURE = re.compile(r'''!\[(?:[^\[\]]|\[[^\[\]]*\])*\]\(\s*<?([^)\s>]*)|<img\b[^>]*?\ssrc\s*=\s*["']([^"']*)''', re.I)
MARKER = re.compile(r'^<!--\s*htb-academy-module:\s*([0-9]+)\s*-->')

# Two English files have a broken closing code fence. Only the copy in library/
# is repaired: the lines in `before` must be found exactly once.
FENCE_FIXES = {
    ('Offensive', 'Attacking Corporate Wi-Fi Networks'): (
        ['Decrypted password: <REDACTED>', '``'],
        ['Decrypted password: <REDACTED>', '```'],
    ),
    ('Offensive', 'Pivoting, Tunneling, and Port Forwarding'): (
        ['C:\\Windows\\system32>', 'exec (OFFICEMANAGER) 1>', '', '', '# SOCKS5 Tunneling with Chisel'],
        ['C:\\Windows\\system32>', 'exec (OFFICEMANAGER) 1>', '```', '', '', '# SOCKS5 Tunneling with Chisel'],
    ),
}

# Two modules have wrong code fences in both languages. Each repair changes one
# fence line and is applied to module.en.md and module.bn.md. The lines around it
# are code, so they are the same in both.
def _drop_fence(before, *after):
    return [before, '```', *after], [before, *after]


_TIP = 'Metasploit tip: Use sessions -1 to interact with the last opened session'
BOTH_FIXES = {
    ('Offensive', 'Web Service & API Attacks'): [
        _drop_fence('\t  </wsdl:definitions>', '* `Data Types`'),
        _drop_fence('\t  </wsdl:types>', '* `Messages`'),
        _drop_fence('\t  </wsdl:message>', '* `Operation`'),
        _drop_fence('\t  </wsdl:portType>', '* `Binding`'),
        _drop_fence('\t\t  </wsdl:service>'),
    ],
    # The banner has a line starting with three backticks, so this block uses ~~~.
    ('Offensive', 'Using the Metasploit Framework'): [
        (['```shell', 'msfconsole'], ['~~~shell', 'msfconsole']),
        ([_TIP, '', 'msf6 > ', '```'], [_TIP, '', 'msf6 > ', '~~~']),
    ],
}
REPAIRED_SECTIONS = {'Web Service & API Attacks': 12, 'Using the Metasploit Framework': 15}
FENCE_LINE = re.compile(r'(```|~~~)[A-Za-z]*')

# The only section whose Bangla anchor may equal the English anchor of another
# section: (group, module, Bangla section, anchor, English section).
ANCHOR_EXCEPTIONS = {('General', 'Introduction to PowerShell', 6, 'introduction-to-powershell', 0)}

# Picture addresses that are already broken in the originals.
KNOWN_MISSING = {
    'Wi-Fi Penetration Testing Tools and Techniques': 5,
    'Game Reversing & Modding': 2,
    'Shells & Payloads': 1,
}

LANGS = ('en', 'bn')

written = set()  # every file that belongs in library/


def fail(message):
    sys.exit(f'ERROR: {message}')


def natural(name):
    return [int(p) if p.isdigit() else p.lower() for p in re.split(r'(\d+)', name)]


def subdirs(path):
    return sorted((p.name for p in path.iterdir() if p.is_dir() and not p.name.startswith('.')), key=natural)


def put_bytes(dest, data):
    written.add(dest)
    if dest.is_file() and not dest.is_symlink() and dest.stat().st_nlink == 1 and dest.read_bytes() == data:
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Overwrite a normal file in place: Docker mounts paths.json as a single
    # file, and a replaced file would not be seen by the running container.
    if dest.is_symlink() or (dest.is_file() and dest.stat().st_nlink > 1):
        dest.unlink()
    dest.write_bytes(data)


def put_copy(source, dest):
    """A real copy of the bytes: never a link to the original."""
    written.add(dest)
    if (dest.is_file() and not dest.is_symlink() and dest.stat().st_nlink == 1
            and filecmp.cmp(source, dest, shallow=False)):
        return
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.is_symlink() or dest.is_file():
        dest.unlink()
    shutil.copyfile(source, dest)


def copy_images(source_dir, dest_dir):
    images = source_dir / 'images'
    if not images.is_dir():
        return
    for root, _, files in os.walk(images):
        for name in files:
            source = Path(root) / name
            put_copy(source, dest_dir / source.relative_to(source_dir))


def slugify(text):
    """Same rule as slugify in server/src/utils/slug.js."""
    s = re.sub('[\u0300-\u036f]', '', unicodedata.normalize('NFKD', text)).lower()
    s = re.sub(r'[^a-z0-9]+', '-', s.replace('&', ' and ')).strip('-')
    return s[:120] or 'section'


def split_sections(raw):
    """Same rule as splitSections in server/src/utils/markdown.js: (title, anchor)."""
    lines = raw.split('\n')
    if MARKER.match(lines[0]):
        lines.pop(0)
    fence, titles, preamble = None, [], False
    for line in '\n'.join(lines).lstrip().split('\n'):
        m = re.match(r'^\s*(```+|~~~+)', line)
        if m:
            marker = m.group(1)[0] * 3
            if not fence:
                fence = marker
            elif line.strip().startswith(fence):
                fence = None
        if not fence and re.match(r'^#\s+\S', line):
            titles.append(re.sub(r'^#\s+', '', line).strip())
        elif not titles and line.strip():
            preamble = True
    seen, sections = set(), []
    for title in titles or (['Overview'] if preamble else []):
        base = anchor = slugify(title)
        n = 2
        while anchor in seen:
            anchor = f'{base}-{n}'
            n += 1
        seen.add(anchor)
        sections.append((title, anchor))
    return sections


def pairing_errors(group, name, english, bangla):
    """The three rules that allow sections to be paired by position."""
    en, bn = split_sections(english), split_sections(bangla)
    where = f'{group}/{name}'
    if len(en) != len(bn):
        return [f'{where}: {len(en)} English sections, {len(bn)} Bangla sections']
    norm = lambda t: re.sub(r'[^a-z0-9]', '', t.lower())
    index = {anchor: i for i, (_, anchor) in enumerate(en)}
    errors = []
    for i, ((en_title, _), (bn_title, bn_anchor)) in enumerate(zip(en, bn)):
        if not norm(bn_title).startswith(norm(en_title)):
            errors.append(f'{where} section {i}: titles differ: "{en_title}" / "{bn_title}"')
        other = index.get(bn_anchor, i)
        if other != i and (group, name, i, bn_anchor, other) not in ANCHOR_EXCEPTIONS:
            errors.append(f'{where} section {i}: Bangla anchor "{bn_anchor}" is English section {other}')
    return errors


def outside_code(text):
    """The text without code blocks and code spans, where pictures are not shown."""
    kept, fence = [], None
    for line in text.split('\n'):
        m = re.match(r'^\s*(```+|~~~+)', line)
        if m:
            marker = m.group(1)[0] * 3
            if not fence:
                fence = marker
            elif line.strip().startswith(fence):
                fence = None
        elif not fence:
            kept.append(re.sub(r'`[^`\n]*`', '', line))
    return '\n'.join(kept)


def broken_pictures(folder, text):
    """Local picture addresses in one lesson that lead to no file in library/."""
    broken = set()
    for groups in PICTURE.findall(outside_code(text)):
        ref = groups[0] or groups[1]
        if not ref or re.match(r'(?:https?:|data:|//)', ref):
            continue
        rel = ref.split('#')[0].split('?')[0]
        # An address starting with "/" is never served from the module folder.
        if rel.startswith('/') or not any((folder / c).is_file() for c in (rel, unquote(rel))):
            broken.add(ref)
    return broken


def fix_fence(text, name, fix):
    before, after = ('\n'.join([''] + lines + ['']) for lines in fix)
    if text.count(before) != 1:
        fail(f'fence fix for "{name}": the expected lines were found {text.count(before)} times')
    return text.replace(before, after)


def repair_both(text, key, lang):
    """Apply BOTH_FIXES and check that only fence lines changed."""
    fixed = text
    for fix in BOTH_FIXES[key]:
        fixed = fix_fence(fixed, key[1], fix)
    keep = lambda t: [line for line in t.split('\n') if not FENCE_LINE.fullmatch(line)]
    if keep(fixed) != keep(text):
        fail(f'fence repair for "{key[1]}" ({lang}) changed more than fence lines')
    found, expected = len(split_sections(fixed)), REPAIRED_SECTIONS[key[1]]
    if found != expected:
        fail(f'"{key[1]}" ({lang}) has {found} sections after repair, expected {expected}')
    return fixed


def main():
    if len(sys.argv) != 3:
        fail('usage: build_library.py <original app folder> <Bangla modules folder>')
    app, bangla = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
    for source in (app, bangla):
        if not source.is_dir():
            fail(f'not a folder: {source}')
        if LIB == source or source in LIB.parents:
            fail(f'refusing to write inside a source folder: {source}')
    os.umask(0o022)  # the API container must be able to read the files
    if LIB.is_symlink():
        fail('library/ is a symlink')

    # (group, Bangla file, original folder, destination folder, English file)
    jobs = []
    for cat in CATEGORIES:
        for f in sorted((bangla / cat).glob('*' + SUFFIX)):
            name = f.name[:-len(SUFFIX)]
            source = app / 'Modules' / cat / name
            jobs.append((cat, f, source, LIB / 'Modules' / cat / name, source / f'{name}.md'))
    for course in COURSES:
        rel = Path(PATHS_PARENT) / f'OffSec {course}'
        for f in sorted((bangla / 'OffSec' / course).glob('*' + SUFFIX)):
            name = f.name[:-len(SUFFIX)]
            source = app / 'content' / rel / name
            jobs.append((course, f, source, LIB / 'content' / rel / name, source / 'module.md'))

    counts = {key: 0 for key in EXPECTED}
    links = 0
    refs = []  # (language, module folder in library, original folder, picture link)
    pairing = []
    sections = 0
    for group, f, source, dest, english in jobs:
        if not source.is_dir():
            fail(f'no original folder for {f}: {source}')
        text = unicodedata.normalize('NFC', f.read_text(encoding='utf-8'))
        text, n = LINK.subn('images/', text)
        links += n
        counts[group] += 1
        if not english.is_file():
            fail(f'no English file: {english}')
        english_bytes = english.read_bytes()
        english_text = english_bytes.decode('utf-8')
        if (group, source.name) in FENCE_FIXES:
            english_text = fix_fence(english_text, source.name, FENCE_FIXES[(group, source.name)])
            english_bytes = english_text.encode('utf-8')
        if (group, source.name) in BOTH_FIXES:
            english_text = repair_both(english_text, (group, source.name), 'en')
            english_bytes = english_text.encode('utf-8')
            text = repair_both(text, (group, source.name), 'bn')
        put_bytes(dest / 'module.en.md', english_bytes)
        put_bytes(dest / 'module.bn.md', text.encode('utf-8'))
        copy_images(source, dest)
        if group in COURSES:
            put_copy(source / 'module.json', dest / 'module.json')
        refs += [('en', dest, source, ref) for ref in IMAGE_REF.findall(english_text)]
        refs += [('bn', dest, source, ref) for ref in IMAGE_REF.findall(text)]
        pairing += pairing_errors(group, source.name, english_text, text)
        sections += len(split_sections(english_text))

    for course in COURSES:
        rel = Path(PATHS_PARENT) / f'OffSec {course}'
        put_copy(app / 'content' / rel / 'path.json', LIB / 'content' / rel / 'path.json')

    # Learning paths are lists of category modules; their files are not copied again.
    owners = {}
    for cat in CATEGORIES:
        for name in subdirs(app / 'Modules' / cat):
            owners.setdefault(name, []).append(cat)
    paths = []
    original_sizes = {}
    for title in subdirs(app / 'Modules' / PATHS_PARENT):
        modules = []
        folders = subdirs(app / 'Modules' / PATHS_PARENT / title)
        for folder in folders:
            m = re.match(r'^\d+ - (.+)$', folder)
            if not m:
                fail(f'path "{title}": unexpected folder "{folder}"')
            name = m.group(1)
            found = owners.get(name, [])
            if len(found) != 1:
                fail(f'path "{title}": "{name}" matches {len(found)} modules {found}')
            if any(LIB / 'Modules' / found[0] / name / f'module.{lang}.md' not in written for lang in LANGS):
                fail(f'path "{title}": no text in both languages for "{found[0]}/{name}"')
            modules.append({'category': found[0], 'module': name})
        original_sizes[title] = len(folders)
        paths.append({'title': title, 'modules': modules})
    put_bytes(LIB / 'paths.json', (json.dumps(paths, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))

    # Remove anything left over from an earlier run.
    for root, dirs, files in os.walk(LIB, topdown=False):
        for name in files + [d for d in dirs if (Path(root) / d).is_symlink()]:
            p = Path(root) / name
            if p not in written:
                p.unlink()
        if Path(root) != LIB and not os.listdir(root):
            os.rmdir(root)

    # ---- check our own output ----
    errors, warnings = list(pairing), []
    for lang in LANGS:
        found = {key: 0 for key in EXPECTED}
        for p in LIB.rglob(f'module.{lang}.md'):
            parts = p.relative_to(LIB).parts
            found[parts[1] if parts[0] == 'Modules' else parts[2].removeprefix('OffSec ')] += 1
        if found != EXPECTED or counts != EXPECTED:
            errors.append(f'{lang} module counts are {found}, expected {EXPECTED}')
    if list(LIB.rglob('module.md')):
        errors.append('old module.md files are still in library/')

    for lang, dest, source, ref in refs:
        rel = ref.split('#')[0].split('?')[0]
        candidates = [rel, unquote(rel)]
        if any((dest / c).is_file() for c in candidates):
            continue
        if any((source / c).is_file() for c in candidates):
            errors.append(f'picture not copied ({lang}): {dest.relative_to(LIB)}: {ref}')

    for lang in LANGS:
        per_module = {}
        for p in LIB.rglob(f'module.{lang}.md'):
            for ref in sorted(broken_pictures(p.parent, p.read_text(encoding='utf-8'))):
                per_module[p.parent.name] = per_module.get(p.parent.name, 0) + 1
                warnings.append(f'broken picture address ({lang}): {p.parent.relative_to(LIB)}: {ref}')
        if per_module != KNOWN_MISSING:
            errors.append(f'{lang} broken picture addresses are {per_module}, expected {KNOWN_MISSING}')

    for p in LIB.rglob('*'):
        if p.is_symlink():
            errors.append(f'symlink: {p}')
        elif p.is_file():
            if p.stat().st_nlink > 1:
                errors.append(f'hard link: {p}')
            if ORIGINAL_NAME.encode() in p.read_bytes():
                errors.append(f'mentions the original folder: {p.relative_to(LIB)}')

    built = json.loads((LIB / 'paths.json').read_text(encoding='utf-8'))
    if len(built) != EXPECTED_PATHS:
        errors.append(f'{len(built)} learning paths, expected {EXPECTED_PATHS}')
    for p in built:
        if len(p['modules']) != original_sizes.get(p['title']):
            errors.append(f'path "{p["title"]}" has the wrong number of modules')

    pictures = sum(1 for p in written if 'images' in p.relative_to(LIB).parts)
    print(f'modules per language: {found} total={sum(found.values())}   sections: {sections}')
    print(f'picture links rewritten: {links}   relative picture links checked: {len(refs)}')
    print(f'picture files: {pictures}   learning paths: {len(built)}   '
          f'path entries: {sum(len(p["modules"]) for p in built)}')
    if links != EXPECTED_LINKS:
        print(f'NOTE: the picture link total changed: {links} (was {EXPECTED_LINKS})')
    for w in warnings:
        print(f'WARNING: {w}')
    print(f'warnings: {len(warnings)} broken picture addresses, {len(pairing)} pairing errors')
    if errors:
        for e in errors[:40]:
            print(f'FAIL: {e}')
        fail(f'{len(errors)} check(s) failed')
    print('all checks passed')


if __name__ == '__main__':
    main()
