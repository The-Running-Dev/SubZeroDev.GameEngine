# S154.3: removes the PostgreSQL container adventures.setup.sh started.

set -uo pipefail
docker rm -f consumer-adventures-postgres >/dev/null 2>&1 || true
exit 0
