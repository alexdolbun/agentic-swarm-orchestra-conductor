# Agentic Swarm Orchestra Conductor

One deterministic conductor, five players, N platform "chairs". Zero dependencies.

```bash
bun conductor.ts run                       # full pack -> out/um-atl/{pack.json,pack.md,summary.json}
bun conductor.ts run --platform x --locale ru-RU
bun conductor.ts selftest                  # 13 assertions
./scripts/refresh-fx.sh                    # refresh the FX snapshot from unicornsmap.com/api/radar/fx.json
```

The registry is data, not code: add a platform to `registry/platforms.json` and it
joins the orchestra. `verified: false` means the format limits were not checked
against the platform's docs and every variant for it is flagged
`limits-unverified` rather than trusted.

- `conductor.ts` — conductor + players (copy, fx, i18n, compliance, score)
- `registry/platforms.json` — 44 platform chairs (limits only where verified)
- `registry/locales.json` — 40 locales with currency and text direction
- `registry/fx-snapshot.json` — ECB reference snapshot, base USD, dated `asof`
- `briefs/um-atl.json` — the $UM-Radar / $ATL campaign brief, 10-language copy
- `SPEC.md` — architecture, scaling to 998+ platforms, GIS alpha loop, x402
