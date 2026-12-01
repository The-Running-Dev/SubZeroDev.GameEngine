# S154.3: the PostgreSQL 17 that Adventures' `server` job runs as a service container, started
# here as a plain container because a matrix job cannot vary its services per entry. Same image,
# user, password and database as that job, so the server's own migrate and test commands run
# unchanged. The URL holds no credential worth guarding — the database is this run's alone — but
# it reaches the commands through CONSUMER_ENV like any other value a hook hands on.

set -euo pipefail

docker run -d --name consumer-adventures-postgres \
  -e POSTGRES_USER=adventures -e POSTGRES_PASSWORD=adventures -e POSTGRES_DB=adventures \
  -p 127.0.0.1:5432:5432 postgres:17

# Two consecutive successes: the image restarts once after initdb on a fresh data directory.
consecutive=0
for _ in $(seq 1 60); do
  if docker exec consumer-adventures-postgres pg_isready -U adventures -d adventures >/dev/null 2>&1; then
    consecutive=$((consecutive + 1))
    [ "$consecutive" -ge 2 ] && break
  else
    consecutive=0
  fi
  sleep 1
done
if [ "$consecutive" -lt 2 ]; then
  echo "postgres did not report ready twice in a row" >&2
  docker logs consumer-adventures-postgres >&2 || true
  exit 1
fi

echo "DATABASE_URL=postgres://adventures:adventures@localhost:5432/adventures" >> "$CONSUMER_ENV"
