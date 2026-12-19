#!/bin/sh
# Startar om den körande ting-tjänsten utan sudo. Processen ägs av samma
# användare, och systemd startar en ny när den avslutas med felkod.
set -eu
PORT="${TING_PORT:-8195}"
GAMMAL="$(systemctl show ting -p MainPID --value)"
[ "$GAMMAL" -gt 0 ] || { echo "ting körs inte"; exit 1; }
kill -USR2 "$GAMMAL"
for i in $(seq 1 30); do
  sleep 1
  NY="$(systemctl show ting -p MainPID --value)"
  if [ "$NY" -gt 0 ] && [ "$NY" != "$GAMMAL" ] && curl -fsS -o /dev/null "http://127.0.0.1:$PORT/inloggning"; then
    echo "ting omstartad (pid $GAMMAL -> $NY) och svarar på port $PORT"
    exit 0
  fi
done
echo "ting kom inte upp inom 30 s — se: journalctl -u ting -n 30"
exit 1
