# S154.2: takes down what platform-game-service.setup.sh brought up. Runs whether or not a
# command failed; prints the identity provider's log so a failed sign-in is diagnosable.

set -uo pipefail

(cd workloads/identity-provider && docker compose -p identity-provider logs keycloak 2>/dev/null | tail -100)
(cd workloads/identity-provider && docker compose -p identity-provider down -v)
(cd workloads/game-service && docker compose down -v)

sudo iptables -D OUTPUT -p tcp --dport 4318 -j REJECT 2>/dev/null || true
sudo iptables -D OUTPUT -p tcp --dport 4317 -j REJECT 2>/dev/null || true
sudo iptables -D OUTPUT -o lo -j ACCEPT 2>/dev/null || true
exit 0
