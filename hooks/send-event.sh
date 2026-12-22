#!/bin/sh
# Hook Claude Code: przekazuje JSON ze stdin do Agentholm.
# Zawsze kończy się kodem 0 i niczego nie wypisuje, bo stdout hooka może trafić
# do kontekstu Claude, a kod 2 zablokowałby narzędzie.
curl --silent --output /dev/null --max-time 1 \
  --header 'Content-Type: application/json' \
  --data-binary @- \
  "${AGENTHOLM_URL:-http://localhost:4040}/event" 2>/dev/null
exit 0
