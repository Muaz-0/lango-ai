#!/usr/bin/env bash
# Keeps the agent answering: restarts it whenever it stops, and on a Mac keeps the computer from idle-sleeping
# while it runs. Closing a MacBook's lid still puts it to sleep, and a sleeping Mac answers nobody.
#
#   cd performance-agent && ./scripts/run_forever.sh
#
# Stop it with Ctrl+C. Each start and stop is also written to agent-runs.log.
cd "$(dirname "$0")/.." || exit 1
if [ ! -f .venv/bin/activate ]; then
  echo "No .venv here. Follow START_HERE.md step 2 first." >&2
  exit 1
fi
# shellcheck disable=SC1091
source .venv/bin/activate
trap 'echo "Stopped by you at $(date)." | tee -a agent-runs.log; exit 0' INT TERM
awake=()
command -v caffeinate >/dev/null 2>&1 && awake=(caffeinate -i)
while true; do
  echo "Agent started at $(date)." | tee -a agent-runs.log
  "${awake[@]}" python agent.py
  code=$?
  if [ "$code" -eq 3 ]; then
    echo "Not started: another copy of the agent is already running on this computer. Stop it, then run this again." \
      | tee -a agent-runs.log
    exit 3
  fi
  echo "Agent stopped at $(date) (exit code $code). Restarting in 5 seconds; Ctrl+C to stop for good." \
    | tee -a agent-runs.log
  sleep 5
done
