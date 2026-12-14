#!/bin/bash
# Haalt de laatste code van GitHub en herbouwt de container. Bij een mislukte health-check wordt teruggezet.
set -u
cd "$(dirname "$0")"
git fetch -q origin main || { echo "fetch mislukt"; exit 1; }
prev=$(git rev-parse HEAD)
new=$(git rev-parse origin/main)
if [ "$prev" = "$new" ] && [ "${1:-}" != "--force" ]; then echo "Al up-to-date ($prev)"; exit 0; fi

healthy() { for _ in $(seq 1 30); do curl -fs -o /dev/null http://127.0.0.1:3400/ && return 0; sleep 2; done; return 1; }

git reset -q --hard "$new"
docker compose up -d --build
if healthy; then echo "Gedeployd: $new"; exit 0; fi

echo "Health-check mislukt, terugzetten naar $prev"
git reset -q --hard "$prev"
docker compose up -d --build
healthy && echo "Teruggezet" || echo "LET OP: ook de vorige versie reageert niet"
exit 1
