# CyberStudy (English + বাংলা)

A self-hosted study site with every lesson in English and Bangla, with progress,
notes, bookmarks and search. Switch language with **EN / বাংলা**; you stay on the
same paragraph. Menus and buttons are in English. English lessons have a
**Listen** button that reads the section aloud. It is standalone (its own
containers, database, ports and copy of every picture) and can run next to the
English and Bangla sites.

| | |
|---|---|
| Web app | http://localhost:8100 |
| API health check | http://localhost:5070/api/health |
| MongoDB | `127.0.0.1:27019`, database `cyberstudy_bilingual` |
| Content | 393 modules (359 HTB Academy, 11 OffSec OSAI, 23 OffSec OSEP) |
| Collections | 27 learning paths and 4 categories |

## Start and stop

Run these inside this folder. On Linux you may need `sudo`.

```bash
docker compose up --build -d   # build and start
docker compose ps              # status
docker compose logs -f api     # API and import log
docker compose down            # stop; progress is kept
```

`docker compose down -v` also **deletes the database** (all accounts and progress).

On the first start the API imports the whole library. The site is ready when the
log says `listening on :5000`. The first start also needs internet to download
the voice image (about 1.5 GB, several GB unpacked).

## Settings and ports

`.env` holds the ports and the two sign-in secrets. If it is missing, copy
`.env.example` to `.env` and set each secret to the output of
`openssl rand -hex 32`.

| Setting | Default |
|---|---|
| `CLIENT_PORT` (web app) | 8100 |
| `API_PORT` | 5070 |
| `MONGO_PORT` (this PC only) | 27019 |
| `TTS_CACHE_MB` (disk space for saved speech) | 5120 |

If you change `API_PORT`, change `VITE_API_BASE` to match, then run
`docker compose up --build -d`. Do not use port 5060: browsers block it.

## Listen (read aloud)

Press **Listen** next to a section title. Click a paragraph to start from it. The
button is in English lessons only.

The voice runs on this PC in its own container, `tts-en`. That container has no
internet access and no open port, so no lesson text leaves the PC. It uses about
1.1 GB of memory.

Sound is made while you wait. On a PC without a graphics card this is only a
little faster than normal speed: expect about half a minute before a new section
starts, and pauses at faster speeds. Sound you have heard before is saved and
starts at once. When the saved sound passes `TTS_CACHE_MB`, the files not played
for the longest time are deleted. It is kept in the volume
`cyberstudy-bilingual_tts_cache` and needs no backup, because it can be made
again.

- **A word is said badly:** add it to `server/src/tts/pronounce.en.json` as
  `"written": "how to say it"`. Upper and lower case matter. Then run
  `docker compose up --build -d api`.
- **Turn the voice off:** `docker compose stop tts-en`. Lessons work as before and
  saved sound still plays; new sound shows a message. `docker compose up -d`
  starts it again.

## Bring progress over from the English and Bangla sites

1. On the old site, sign in and use **Settings → Export progress**.
2. On this site, sign in (or create an account) and use
   **Settings → Import progress** with that file.
3. Do the same for the other old site.

The import brings over finished sections, completed modules, bookmarks, notes,
reading positions and daily activity. It adds to what you already have:

- A section finished on either site is finished here.
- Two different notes for one module are both kept.
- Activity from the same day on both sites adds up.
- Importing the same file again changes nothing.
- Modules that the old sites divided into different sections are matched
  automatically.

If a file does not show which site it came from, the page asks you. Nothing is
imported until you answer.

## Back up and restore

Progress lives in the Docker volume `cyberstudy-bilingual_bilingual_mongo_data`,
not in this folder.

- One account: **Settings → Export progress**, and **Import progress** to
  restore. If you reset a whole learning path, the separate progress inside that
  path is not in the export; use a database backup to keep it.
- The whole database:

```bash
docker exec cyberstudy-bilingual-mongo mongodump --db cyberstudy_bilingual --archive > ~/cyberstudy-backup-$(date +%F-%H%M).archive
docker exec -i cyberstudy-bilingual-mongo mongorestore --archive --drop < ~/BACKUP-FILE.archive
```

The first command makes a backup in your home folder. The second restores one:
put its file name in place of `BACKUP-FILE`.

Restoring replaces the current data, so **any progress made after the backup is
lost**. The database also holds the lesson text: after restoring a backup older
than the last lesson update, run the re-import command again
(`docker compose exec api npm run ingest:all`, see
[Update when an English or Bangla file changes](#update-when-an-english-or-bangla-file-changes)).
The backup file holds every account, so keep it private.

## Move to another PC

1. Export your progress or make a database backup (above).
2. Copy this whole folder, including `library/` (about 2.2 GB, not in git),
   `.env` and `.git`. The `node_modules`, `client/dist` and `.build` folders can
   be left out.
3. Install Docker, then run `docker compose up --build -d` in the folder.
   The first build needs internet; after that the site works offline.
4. Import your progress or restore the backup.

## Update when an English or Bangla file changes

The update reads two source folders: the original English app (English text and
all pictures) and the Bangla modules (Bangla text). They are needed only for
updating, not for running the site. The script only reads them.

1. Rebuild `library/`:

```bash
python3 -I tools/build_library.py "../Cybersecurity-study-platform" "../Bangla Modules"
```

2. Only if it ends with `all checks passed`, re-import. The site must be running:

```bash
docker compose exec api npm run ingest:all
```

3. Reload the page. A replaced picture with the same name may need a reload
   without the browser cache.

If the script stops with `FAIL` or `ERROR`, do not run step 2. `library/` may
already be partly updated, so fix the cause and run step 1 again.

What to keep the same when you edit a lesson:

- **Sections** are the level-1 (`#`) headings. Both languages need the same
  number, in the same order.
- **Bangla headings** must start with the English title.
- **Renaming an English level-1 heading** removes the finished mark from that one
  section. **Renaming a module folder** loses that module's progress.
- **Code fence repairs.** The script repairs broken code fences in four modules
  (the source files are left alone). If you fix one of them at the source, the
  script stops and names it; remove that entry from `FENCE_FIXES` or
  `BOTH_FIXES` in `tools/build_library.py`.
- **Adding or removing a module** changes the expected counts (`EXPECTED` in the
  script).

## Known gaps in the source material

- "Malicious Excel Macro Analysis" (section 12, counting from 0, of Malicious
  Document Analysis) is only a heading; the next section holds its text.

## Layout

```
docker-compose.yml   the four containers (mongo, api, client, tts-en)
client/              React app, served by nginx
server/              Express API and library import
tools/               build_library.py
library/             Modules/, content/, paths.json (built, not in git)
```

## Security

For personal use on your own PC or a trusted network. Sign-in needs only a
username, and ports 8100 and 5070 are reachable from your network, so do not
expose them to the internet. `.env` contains secrets and is not in git.

## Licensing

The course material is third-party courseware (Hack The Box Academy, OffSec) for
personal study. This project grants no rights to it. Fonts (Inter, Space Grotesk,
Noto Sans Bengali) are under the SIL Open Font License; see
`client/src/assets/fonts/`. The voice model Kokoro-82M and its server
Kokoro-FastAPI are under the Apache License 2.0.
