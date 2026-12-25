# CyberStudy বাংলা

The Bangla edition of CyberStudy: a self-hosted study site for the Bangla course
modules, with progress, notes, bookmarks and search. It is standalone (its own
containers, database, ports and copy of every picture) and can run next to the
English site.

| | |
|---|---|
| Web app | http://localhost:8090 |
| API health check | http://localhost:5050/api/health |
| MongoDB | `127.0.0.1:27018`, database `cyberstudy_bangla` |
| Content | 393 modules (359 HTB Academy, 11 OffSec OSAI, 23 OffSec OSEP) |
| Collections | 27 learning paths and 4 categories |

Menus and buttons are in English; lesson text is in Bangla.

## Start and stop

Run these inside this folder. On Linux you may need `sudo`.

```bash
docker compose up --build -d   # build and start
docker compose ps              # status
docker compose logs -f api     # API and import log
docker compose down            # stop; progress is kept
```

`docker compose down -v` also **deletes the database** (all accounts and progress).

On the first start the API imports the whole library. `.env` holds the ports and
the two sign-in secrets; if it is missing, copy `.env.example` to `.env` and set
each secret to the output of `openssl rand -hex 32`.

## Back up and restore

Progress lives in the Docker volume `cyberstudy-bangla_bangla_mongo_data`, not
in this folder.

- One account: **Settings → Export**, and **Settings → Import** to restore.
- The whole database:

```bash
docker compose exec -T mongo mongodump --db cyberstudy_bangla --archive > backup.archive
docker compose exec -T mongo mongorestore --archive --drop < backup.archive
```

Restore with `--drop` replaces the current data.

## Move to another PC

1. Export your progress or make a database backup (above).
2. Copy this whole folder, including `library/` (about 2.1 GB, not in git),
   `.env` and `.git`. `node_modules` folders can be left out.
3. Install Docker, then run `docker compose up --build -d` in the folder.
   The first build needs internet; after that the site works offline.
4. Import your progress or restore the backup.

## Update a Bangla file

Rebuild `library/` from the two source folders, then re-import. Progress is kept.

```bash
python3 -I tools/build_library.py "../Cybersecurity-study-platform" "../Bangla Modules"
docker compose exec api npm run ingest:all
```

The script only reads the two source folders: the original app (pictures) and the
Bangla modules (text). They are needed only for this update, not to run the site.
The script checks its own output and stops with an error if a check fails. If the
number of picture links changes, it prints the new total.

Progress is stored per section heading, so renaming a level-1 heading resets the
mark for that one section.

## Known problems

Eight picture references are broken in the English originals too, and are left
as they are:

| Module | Broken references |
|---|---|
| Wi-Fi Penetration Testing Tools and Techniques | 5 |
| Game Reversing & Modding | 2 |
| Shells & Payloads | 1 |

Two modules have a different number of level-1 headings (sections) from English;
the Bangla files are correct: Attacking Corporate Wi-Fi Networks (18, English 15)
and Pivoting, Tunneling, and Port Forwarding (18, English 20).

## Layout

```
docker-compose.yml   the three containers (mongo, api, client)
client/              React app, served by nginx
server/              Express API and library import
tools/               build_library.py
library/             Modules/, content/, paths.json (built, not in git)
```

## Security

For personal use on your own PC or a trusted network. Sign-in needs only a
username, and ports 8090 and 5050 are reachable from your network, so do not
expose them to the internet. `.env` contains secrets and is not in git.

## Licensing

The course material is third-party courseware (Hack The Box Academy, OffSec) for
personal study. This project grants no rights to it. Fonts (Inter, Space Grotesk,
Noto Sans Bengali) are under the SIL Open Font License; see
`client/src/assets/fonts/`.
