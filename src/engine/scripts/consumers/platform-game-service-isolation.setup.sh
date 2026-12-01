# S154.2: what Platform's `game-service-isolation` job brings up before its suite, beyond the shared
# steps in platform-common.sh — the outbound guard (Platform G3 S3.8), transcribed from that job.
#
# An owner-match rule sends every packet of one dedicated user into a chain that rejects and counts
# everything but loopback, over IPv4 and IPv6, with DNS rejected ahead of loopback so a lookup
# through the runner's resolver is counted. The guard is then proved: each probe, made as the
# guarded user, must fail and must be counted, and a loopback connection must be seen. The counters
# are zeroed last, so anything counted afterwards came from the suite. The entry's command runs the
# suite as that user; the after hook asserts the counters and removes the guard.
#
# Dependencies are installed and PostgreSQL is started before the guard exists.

set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/platform-common.sh"
. build/outbound-guard.sh

sudo useradd --system --no-create-home --shell /usr/sbin/nologin "$GUARD_USER"

# The guarded user must reach the checkout and the collector, which sit under the runner's own
# home: every ancestor needs search permission for others.
for path in "$CONSUMER_CHECKOUT" "$CONSUMER_TOOLS"; do
  while [ "$path" != "/" ]; do
    sudo chmod o+x "$path"
    path=$(dirname "$path")
  done
done
sudo -u "$GUARD_USER" test -r "$CONSUMER_CHECKOUT/workloads/game-service/package.json"
sudo -u "$GUARD_USER" test -x "$CONSUMER_TOOLS/otelcol-contrib"
sudo install -d -o "$GUARD_USER" -g "$GUARD_USER" /tmp/platform-s3-offline
# Vite writes its cache and bundled config under node_modules, and the bundled
# `vitest.config.ts.timestamp-*.mjs` beside the config; the guarded user owns neither.
mkdir -p workloads/game-service/node_modules/.vite workloads/game-service/node_modules/.vite-temp
chmod -R a+rwX workloads/game-service/node_modules/.vite workloads/game-service/node_modules/.vite-temp
chmod o+w workloads/game-service

# Documentation-range addresses (RFC 5737, RFC 3849) on a dummy interface give the probes a route
# that is not loopback, so their packets reach the OUTPUT chain.
sudo ip link add s3-guard0 type dummy
sudo ip link set s3-guard0 up
sudo ip addr add 192.0.2.1/24 dev s3-guard0
sudo ip -6 addr add 2001:db8::1/64 dev s3-guard0 nodad

guard_uid=$(id -u "$GUARD_USER")
for family in 4 6; do
  tool=$(guard_tool "$family")
  sudo "$tool" -N "$GUARD_CHAIN"
  sudo "$tool" -A "$GUARD_CHAIN" -p udp --dport 53 -j REJECT
  sudo "$tool" -A "$GUARD_CHAIN" -p tcp --dport 53 -j REJECT
  sudo "$tool" -A "$GUARD_CHAIN" -o lo -j RETURN
  sudo "$tool" -A "$GUARD_CHAIN" -j REJECT
  sudo "$tool" -I OUTPUT 1 -m owner --uid-owner "$guard_uid" -j "$GUARD_CHAIN"
done

# A guard that has never rejected anything is not known to constrain anything.
as_guarded() {
  sudo -u "$GUARD_USER" env HOME=/tmp/platform-s3-offline PATH="$PATH" \
    HTTP_PROXY= HTTPS_PROXY= ALL_PROXY= http_proxy= https_proxy= all_proxy= "$@"
}
expect_refused() {
  family=$1; label=$2; shift 2
  before=$(guard_total "$family" REJECT)
  set +e
  as_guarded "$@" >/dev/null 2>&1
  status=$?
  set -e
  after=$(guard_total "$family" REJECT)
  if [ "$status" -eq 0 ] || [ "$after" -le "$before" ]; then
    echo "the guard did not refuse and count the $label probe (exit $status, rejects $before -> $after)" >&2
    exit 1
  fi
  echo "$label: refused and counted (rejects $before -> $after)"
}

expect_refused 4 "IPv4 connection" curl --connect-timeout 3 --max-time 5 http://192.0.2.2/
expect_refused 6 "IPv6 connection" curl --connect-timeout 3 --max-time 5 "http://[2001:db8::2]/"
expect_refused 4 "DNS query" timeout 30 node -e \
  "require('node:dns').resolve4('s3-control.invalid', (error) => process.exit(error ? 1 : 0))"

# The permitted path works for the guarded user: PostgreSQL answers on loopback.
as_guarded node -e \
  "require('node:net').connect(5432, '127.0.0.1').once('connect', () => process.exit(0)).once('error', () => process.exit(1))"
if [ "$(guard_total 4 RETURN)" -eq 0 ]; then
  echo "a loopback connection by the guarded user was not seen by the guard" >&2
  exit 1
fi

sudo iptables -Z "$GUARD_CHAIN"
sudo ip6tables -Z "$GUARD_CHAIN"
