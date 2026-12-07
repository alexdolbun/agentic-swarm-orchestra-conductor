#!/usr/bin/env bash
# Refresh registry/fx-snapshot.json from the live $UM-Radar FX feed.
# Source: https://unicornsmap.com/api/radar/fx.json (ECB reference rates +
# crypto + metals, base USD). Run from the swarm-conductor directory.
set -euo pipefail
cd "$(dirname "$0")/.."
curl -fsS --max-time 25 https://unicornsmap.com/api/radar/fx.json \
  | python3 -c '
import json, sys
d = json.load(sys.stdin)
out = {
    "base": d.get("base", "USD"),
    "asof": d.get("fiat", {}).get("asof") or d.get("updated", "")[:10],
    "source": d.get("fiat", {}).get("source", ""),
    "sourceUrl": d.get("fiat", {}).get("sourceUrl", ""),
    "fetchedAt": d.get("updated", ""),
    "usdPerUnit": d.get("fiat", {}).get("usdPerUnit", {}),
}
json.dump(out, open("registry/fx-snapshot.json", "w"), indent=2, sort_keys=True)
open("registry/fx-snapshot.json", "a").write("\n")
print("fx snapshot", out["asof"], len(out["usdPerUnit"]), "currencies")
'
