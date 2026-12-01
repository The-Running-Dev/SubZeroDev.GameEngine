# Sourced by the Platform consumer hooks (S154.2). What both of Platform's game-service jobs
# bring up before their suites, transcribed from that repository's `.github/workflows/build.yml`
# at the recorded revision (`game-service` and `game-service-isolation`): the .NET edge, the
# pinned OpenTelemetry Collector, and the durable store's PostgreSQL. The workflow installs .NET
# 10 for these entries; the runner owns the checkout and the dependency install.
#
# Writes GAME_EDGE_DLL and OTEL_COLLECTOR_BIN to CONSUMER_ENV, which the later commands receive.

set -euo pipefail

edge_project=workloads/game-edge/SubZeroDev.Platform.GameEdge/SubZeroDev.Platform.GameEdge.csproj
edge_dll="$CONSUMER_CHECKOUT/workloads/game-edge/SubZeroDev.Platform.GameEdge/bin/Release/net10.0/SubZeroDev.Platform.GameEdge.dll"

dotnet build "$edge_project" --configuration Release

# Pinned and checksum-verified, as Platform pins it. Installed outside the checkout, so it cannot
# show up as a change the commands made.
otelcol_version=0.158.0
otelcol_sha256=7623348c295ec7b00d86c30040a30730f7e3537e813b34c880c1d5abb9bbe8d5
(
  cd "$CONSUMER_TOOLS"
  curl -sSfL -o otelcol-contrib.tar.gz \
    "https://github.com/open-telemetry/opentelemetry-collector-releases/releases/download/v${otelcol_version}/otelcol-contrib_${otelcol_version}_linux_amd64.tar.gz"
  echo "${otelcol_sha256}  otelcol-contrib.tar.gz" | sha256sum -c -
  tar xzf otelcol-contrib.tar.gz otelcol-contrib
  chmod a+rx otelcol-contrib
)

# A fresh volume makes the postgres image start a temporary server for initdb and then restart,
# so one `pg_isready` success is not proof: two in a row, a second apart, is.
(
  cd workloads/game-service
  docker compose up -d
  consecutive=0
  for _ in $(seq 1 60); do
    if docker compose exec -T postgres pg_isready -U game_service -d game_service; then
      consecutive=$((consecutive + 1))
      [ "$consecutive" -ge 2 ] && break
    else
      consecutive=0
    fi
    sleep 1
  done
  if [ "$consecutive" -lt 2 ]; then
    echo "postgres did not report ready twice in a row" >&2
    exit 1
  fi
)

{
  echo "GAME_EDGE_DLL=$edge_dll"
  echo "OTEL_COLLECTOR_BIN=$CONSUMER_TOOLS/otelcol-contrib"
} >> "$CONSUMER_ENV"
