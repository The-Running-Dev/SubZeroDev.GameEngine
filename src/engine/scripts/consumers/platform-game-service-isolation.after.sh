# S154.2: the isolation proof's verdict, then the guard's removal — both from Platform's
# `game-service-isolation` job. Runs whether or not the suite's command failed, so an attempted
# connection is visible even when the code under test swallowed the socket error or the suite
# stopped first. Fails the entry when the guard was missing, counted a rejected packet, saw no
# loopback traffic (so never matched the suite), or when any test in the report did not pass —
# a skipped test is not evidence. Fails too if the guard could not be removed.

set -uo pipefail
. build/outbound-guard.sh

failed=0
installed=1
for family in 4 6; do
  tool=$(guard_tool "$family")
  if ! sudo "$tool" -L "$GUARD_CHAIN" -n >/dev/null 2>&1; then
    echo "the IPv$family outbound guard was not installed" >&2
    installed=0
    failed=1
    continue
  fi
  echo "IPv$family chain after the suite:"
  sudo "$tool" -L "$GUARD_CHAIN" -v -x -n
done

if [ "$installed" -eq 1 ]; then
  for family in 4 6; do
    rejected=$(guard_total "$family" REJECT)
    if [ "$rejected" -ne 0 ]; then
      echo "the composition attempted $rejected outbound IPv$family packet(s)" >&2
      failed=1
    fi
  done
  returned=$(guard_total 4 RETURN)
  if [ "$returned" -eq 0 ]; then
    echo "the guard saw no loopback traffic from the suite, so it proves nothing" >&2
    failed=1
  fi
fi

report=/tmp/platform-s3-offline/vitest.json
if [ ! -s "$report" ]; then
  echo "the suite wrote no report" >&2
  failed=1
else
  notpassed=$(jq '[.testResults[].assertionResults[] | select(.status != "passed")] | length' "$report")
  total=$(jq '[.testResults[].assertionResults[]] | length' "$report")
  echo "suite: $total test(s), $notpassed not passed"
  if [ "$total" -eq 0 ] || [ "$notpassed" -ne 0 ]; then
    echo "every test in the isolated run must pass; none may be skipped" >&2
    failed=1
  fi
fi

guard_uid=$(id -u "$GUARD_USER" 2>/dev/null || true)
for family in 4 6; do
  tool=$(guard_tool "$family")
  if [ -n "$guard_uid" ]; then
    sudo "$tool" -D OUTPUT -m owner --uid-owner "$guard_uid" -j "$GUARD_CHAIN" 2>/dev/null || true
  fi
  sudo "$tool" -F "$GUARD_CHAIN" 2>/dev/null || true
  sudo "$tool" -X "$GUARD_CHAIN" 2>/dev/null || true
done
sudo pkill -KILL -u "$GUARD_USER" 2>/dev/null || true
sudo ip link del s3-guard0 2>/dev/null || true
sudo userdel "$GUARD_USER" 2>/dev/null || true
(cd workloads/game-service && docker compose down -v)

for family in 4 6; do
  if sudo "$(guard_tool "$family")" -S 2>/dev/null | grep -q "$GUARD_CHAIN"; then
    echo "the IPv$family guard is still installed" >&2
    failed=1
  fi
done
if ip link show s3-guard0 >/dev/null 2>&1; then
  echo "the guard's dummy interface is still present" >&2
  failed=1
fi

if [ "$failed" -ne 0 ]; then exit 1; fi
echo "the composition attempted no outbound connections (loopback packets seen: $returned)"
