#!/usr/bin/env python3
"""Build library/ from the original app (pictures) and the Bangla modules (text).

Usage: python3 tools/build_library.py <original app folder> <Bangla modules folder>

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
MARKER = re.compile(r'^<!--\s*htb-academy-module:\s*([0-9]+)\s*-->')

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


def count_h1(raw):
    """Same rule as splitSections in server/src/utils/markdown.js."""
    lines = raw.split('\n')
    if MARKER.match(lines[0]):
        lines.pop(0)
    body = '\n'.join(lines).lstrip()
    fence, count = None, 0
    for line in body.split('\n'):
        m = re.match(r'^\s*(```+|~~~+)', line)
        if m:
            marker = m.group(1)[0] * 3
            if not fence:
                fence = marker
            elif line.strip().startswith(fence):
                fence = None
        if not fence and re.match(r'^#\s+\S', line):
            count += 1
    return count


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
    refs = []  # (module folder in library, original folder, picture link)
    headings = []
    for group, f, source, dest, english in jobs:
        if not source.is_dir():
            fail(f'no original folder for {f}: {source}')
        text = unicodedata.normalize('NFC', f.read_text(encoding='utf-8'))
        text, n = LINK.subn('images/', text)
        links += n
        counts[group] += 1
        put_bytes(dest / 'module.md', text.encode('utf-8'))
        copy_images(source, dest)
        if group in COURSES:
            put_copy(source / 'module.json', dest / 'module.json')
        refs += [(dest, source, ref) for ref in IMAGE_REF.findall(text)]
        if english.is_file():
            ours, theirs = count_h1(text), count_h1(english.read_text(encoding='utf-8', errors='replace'))
            if ours != theirs:
                headings.append(f'{group}/{source.name}: {ours} level-1 headings, English has {theirs}')
        else:
            headings.append(f'{group}/{source.name}: English file not found, headings not compared')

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
            if not (LIB / 'Modules' / found[0] / name / 'module.md') in written:
                fail(f'path "{title}": no Bangla text for "{found[0]}/{name}"')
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
    errors, warnings = [], []
    found = {key: 0 for key in EXPECTED}
    for p in LIB.rglob('module.md'):
        parts = p.relative_to(LIB).parts
        found[parts[1] if parts[0] == 'Modules' else parts[2].removeprefix('OffSec ')] += 1
    if found != EXPECTED or counts != EXPECTED:
        errors.append(f'module counts are {found}, expected {EXPECTED}')

    for dest, source, ref in refs:
        rel = ref.split('#')[0].split('?')[0]
        candidates = [rel, unquote(rel)]
        if any((dest / c).is_file() for c in candidates):
            continue
        where = f'{dest.relative_to(LIB)}: {ref}'
        if any((source / c).is_file() for c in candidates):
            errors.append(f'picture not copied: {where}')
        else:
            warnings.append(f'picture also missing in the original: {where}')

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
    print(f'modules: {found} total={sum(found.values())}')
    print(f'picture links rewritten: {links}   relative picture links checked: {len(refs)}')
    print(f'picture files: {pictures}   learning paths: {len(built)}   '
          f'path entries: {sum(len(p["modules"]) for p in built)}')
    if links != EXPECTED_LINKS:
        print(f'NOTE: the picture link total changed: {links} (was {EXPECTED_LINKS})')
    for w in warnings:
        print(f'WARNING: {w}')
    for h in headings:
        print(f'WARNING (headings): {h}')
    print(f'warnings: {len(warnings)} missing pictures, {len(headings)} heading differences')
    if errors:
        for e in errors[:40]:
            print(f'FAIL: {e}')
        fail(f'{len(errors)} check(s) failed')
    print('all checks passed')


if __name__ == '__main__':
    main()
