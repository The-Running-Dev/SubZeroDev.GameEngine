# S154.2: what Platform's `game-service` job brings up before its suite, beyond the shared steps
# in platform-common.sh.
#
# - The OTLP ports are rejected for every process, so a workload with no endpoint configured that
#   still dials one fails rather than going unobserved (Platform S3.13). Loopback stays open.
# - The member identity provider: `tests/keycloak-through-edge.test.ts` signs a member in through
#   the edge and fails, never skips, without it. Its admin password is generated for this run,
#   masked in the log, and handed to the later commands through CONSUMER_ENV — the one route the
#   runner's credential strip exempts.

set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/platform-common.sh"

sudo iptables -A OUTPUT -o lo -j ACCEPT
sudo iptables -A OUTPUT -p tcp --dport 4317 -j REJECT
sudo iptables -A OUTPUT -p tcp --dport 4318 -j REJECT

password="$(openssl rand -hex 24)"
echo "::add-mask::$password"
(
  cd workloads/identity-provider
  KC_BOOTSTRAP_ADMIN_PASSWORD="$password" docker compose -p identity-provider up -d --wait --wait-timeout 240
  KC_BOOTSTRAP_ADMIN_PASSWORD="$password" node src/cli.ts configure
)
echo "KC_BOOTSTRAP_ADMIN_PASSWORD=$password" >> "$CONSUMER_ENV"
