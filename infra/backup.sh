#!/usr/bin/env bash
# Encrypted SQLite backups for the compose stack (compose.yaml). Run on the Docker host, from the repo root.
#   infra/backup.sh                 take one: VACUUM INTO inside the server container, integrity check, zstd, gpg
#   infra/backup.sh restore FILE    put FILE back (stops the server, keeps the replaced database aside, starts it)
#
# Needs on the host: docker compose, gpg, zstd. Nothing is installed; the server image does the SQLite work.
# Settings (environment):
#   BACKUP_DIR       where backups go           default ~/backups/qaqpa (outside ~/projects: not in the code archive)
#   BACKUP_PASSFILE  gpg passphrase file, 600   default ~/.config/qaqpa/backup-passphrase (never in the project dir)
#   BACKUP_KEEP      newest backups kept        default 14
#   QAQPA_COMPOSE    compose command            default `docker compose` (./compose.yaml); for the demo override:
#                    QAQPA_COMPOSE="docker compose -f compose.yaml -f infra/compose.demo.yaml" (else restore writes
#                    to the base file's server-data volume, not the demo server's demo-data)
#   COMPOSE_PROJECT_NAME and the other COMPOSE_* variables work as usual.
#
# Create the passphrase once, and keep a copy in the password manager (without it the backups cannot be read):
#   install -d -m 700 ~/.config/qaqpa && (umask 077; openssl rand -base64 32 > ~/.config/qaqpa/backup-passphrase)
#
# Restore by hand (what `restore` does):
#   gpg --batch --pinentry-mode loopback --passphrase-file ~/.config/qaqpa/backup-passphrase -d FILE | zstd -d > qaqpa.db
#   sqlite3 qaqpa.db 'PRAGMA integrity_check'                     # ok
#   stop the server, replace /data/qaqpa.db (and drop its -wal and -shm), start the server.
# The database and the wallets belong together: restoring an older database is a rollback against live wallets.
# Read docs/deploy.md, section 5, first; `restore` refuses to run unless CONFIRM=rollback is set.
set -euo pipefail
umask 077

BACKUP_DIR=${BACKUP_DIR:-$HOME/backups/qaqpa}
BACKUP_PASSFILE=${BACKUP_PASSFILE:-$HOME/.config/qaqpa/backup-passphrase}
BACKUP_KEEP=${BACKUP_KEEP:-14}
if [ -n "${QAQPA_COMPOSE:-}" ]; then read -r -a C <<<"$QAQPA_COMPOSE"
elif [ -f compose.yaml ]; then C=(docker compose)
else echo "run from the repo root (no compose.yaml here)" >&2; exit 2; fi

die() { echo "backup: $*" >&2; exit 1; }
need() { command -v "$1" >/dev/null || die "$1 is missing on this host"; }
need gpg; need zstd
[ -r "$BACKUP_PASSFILE" ] || die "no passphrase file at $BACKUP_PASSFILE (see the header of this script)"
[ "$(stat -c %a "$BACKUP_PASSFILE" 2>/dev/null || stat -f %Lp "$BACKUP_PASSFILE")" = 600 ] || die "$BACKUP_PASSFILE must be mode 600"
gpg_args=(--batch --yes --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file "$BACKUP_PASSFILE")

# Runs a command in the server container: exec when it is up, else a one-off container on the same volume.
in_server() {
  if [ -n "$("${C[@]}" ps -q --status running server 2>/dev/null)" ]; then "${C[@]}" exec -T server "$@"
  else "${C[@]}" run --rm --no-deps -T server "$@"; fi
}

backup() {
  mkdir -p "$BACKUP_DIR"
  local ts out tmp
  ts=$(date -u +%Y%m%dT%H%M%SZ); out="$BACKUP_DIR/qaqpa-$ts.db.zst.gpg"; tmp="/tmp/qaqpa-backup-$ts-$$.db"
  [ ! -e "$out" ] || die "$out exists already (two backups in one second?); run it again"
  # VACUUM INTO gives a consistent copy while the server keeps running; the source is opened read-only, so a wrong
  # path fails instead of creating an empty database. Copy, check and stream happen in ONE container call: a one-off
  # container (server down) has its own /tmp, so a second call would not find the copy. The JSON line goes to stderr,
  # the database to stdout. The server's /tmp is in memory and counts against its mem_limit (512m): fine for a database
  # of a few MB; near 300 MB, point $tmp at /data instead.
  local js='
    const { DatabaseSync } = require("node:sqlite");
    const [src, dst] = process.argv.slice(1);
    require("node:fs").rmSync(dst, { force: true });
    new DatabaseSync(src, { readOnly: true }).exec(`VACUUM INTO '"'"'${dst}'"'"'`);
    const c = new DatabaseSync(dst, { readOnly: true });
    const ok = c.prepare("PRAGMA integrity_check").get().integrity_check;
    const n = (t) => { try { return c.prepare(`SELECT count(*) AS n FROM ${t}`).get().n; } catch { return "-"; } };
    console.error(JSON.stringify({ integrity: ok, plans: n("plans"), passes: n("passes"), deals: n("deals") }));
    if (ok !== "ok") process.exit(1);'
  # shellcheck disable=SC2016  # $1 and $2 expand inside the container's sh
  in_server sh -c 'node --no-warnings -e "$1" /data/qaqpa.db "$2" && cat "$2"; rc=$?; rm -f "$2"; exit $rc' sh "$js" "$tmp" \
    | zstd -q -19 | gpg "${gpg_args[@]}" --symmetric --cipher-algo AES256 -o "$out.part" \
    || { rm -f "$out.part"; die "backup failed (nothing written)"; }
  mv "$out.part" "$out"
  (cd "$BACKUP_DIR" && sha256sum "$(basename "$out")" >> SHA256SUMS)
  # The file must decrypt and decompress before we call it a backup.
  gpg "${gpg_args[@]}" -d "$out" | zstd -q -d -c >/dev/null || die "written but does not decrypt: $out"
  echo "backup: $out ($(du -h "$out" | cut -f1))"
  # Keep the newest BACKUP_KEEP.
  local old; old=$(ls -1t "$BACKUP_DIR"/qaqpa-*.db.zst.gpg 2>/dev/null | tail -n +"$((BACKUP_KEEP + 1))")
  [ -z "$old" ] || { echo "$old" | xargs rm -f; echo "backup: removed $(echo "$old" | wc -l) old file(s)"; }
  # SHA256SUMS keeps only files that still exist, so `sha256sum -c SHA256SUMS` passes.
  (cd "$BACKUP_DIR" && while read -r sum f; do [ ! -e "$f" ] || printf '%s  %s\n' "$sum" "$f"; done < SHA256SUMS > SHA256SUMS.new \
    && mv SHA256SUMS.new SHA256SUMS)
}

restore() {
  local file=${1:?usage: infra/backup.sh restore FILE}
  [ -f "$file" ] || die "no such file: $file"
  [ "${CONFIRM:-}" = rollback ] || die "restoring rolls the database back against the live wallets (docs/deploy.md §5). Set CONFIRM=rollback to go on."
  # EXIT, not RETURN: die and set -e leave through exit, and the decrypted database must not stay in /tmp.
  work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
  gpg "${gpg_args[@]}" -d "$file" | zstd -q -d -c > "$work/qaqpa.db"
  if command -v sqlite3 >/dev/null; then
    [ "$(sqlite3 -readonly "$work/qaqpa.db" 'PRAGMA integrity_check')" = ok ] || die "the backup fails its integrity check"
  fi
  local ts; ts=$(date -u +%Y%m%dT%H%M%SZ)
  "${C[@]}" stop server
  # From here on, a failure must not leave the server stopped: start it again on the way out.
  trap 'rm -rf "$work"; "${C[@]}" start server >/dev/null 2>&1 || true' EXIT
  # Streamed in through stdin, written by the container's own user: no host mounts, no chown.
  "${C[@]}" run --rm --no-deps -T --entrypoint sh server -c '
    set -e; cat > /data/.restore.tmp
    for f in qaqpa.db qaqpa.db-wal qaqpa.db-shm; do [ ! -e "/data/$f" ] || mv "/data/$f" "/data/$f.before-'"$ts"'"; done
    mv /data/.restore.tmp /data/qaqpa.db' < "$work/qaqpa.db"
  "${C[@]}" start server
  trap 'rm -rf "$work"' EXIT
  echo "restore: done. The replaced database is /data/qaqpa.db.before-$ts in the server's /data volume."
}

case "${1:-backup}" in
  backup) backup ;;
  restore) shift; restore "$@" ;;
  *) echo "usage: infra/backup.sh [backup | restore FILE]" >&2; exit 2 ;;
esac
