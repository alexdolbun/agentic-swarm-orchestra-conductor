# Agentic Swarm Orchestra Conductor (ASOC) — spec

A deterministic conductor that turns one campaign brief into platform-native,
multilingual, multicurrency ad variants for as many "chairs" as the registry
declares. It is the advertising arm of the $UM-Radar GIS OSINT stack: the same
public-record graph that prices an alpha feed also decides who gets which
message, in which language, at which local price.

## Why a conductor and not a generator

998+ platforms cannot be one prompt. They are a **registry** (data) and a fixed
set of **players** (pure functions). Adding a platform is one JSON row; adding a
capability is one player. Nothing in the engine knows any platform by name.

```
brief.json ─┬─> conductor (chair order: paid > organic, region match, verified)
            │
            ├─> strings    copy        pick longest headline/body that fits
            ├─> brass      fx          USDC -> locale currency, or USD + flag
            ├─> woodwinds  i18n        exact locale > same language > en
            ├─> percussion compliance  limits, truncation, unverified flags, RTL
            └─> conductor  score       deterministic ordering, stable by id
                        │
                        v
            out/<campaign>/{pack.json, pack.md, summary.json}
```

Every player is exported and unit-tested (`bun conductor.ts selftest`), so a
variant can be reproduced byte-for-byte from the brief + registry + FX snapshot.

## Registry as the scaling surface

- `registry/platforms.json` — one row per platform: `id, name, kind,
  channels[organic|paid], region, currencies, limits{headline,body,cta,
  description}, docs, verified`. `limits` is present **only when verified**;
  otherwise the chair is unbounded and every variant carries
  `limits-unverified`. Current file: 44 real platforms, Arctic/UM/marketplace/
  messaging/agent-rails included.
- `registry/locales.json` — 40 locales with native name, currency and direction.
  RTL locales (`ar-*`, `he-IL`, `fa-IR`, `ur-PK`) propagate `dir:"rtl"`.
- `registry/fx-snapshot.json` — ECB reference rates + crypto + metals as served
  by `https://unicornsmap.com/api/radar/fx.json` (see refresh script). The
  snapshot is dated and sourced; a locale whose currency has no rate is
  formatted as USD and flagged `fx-missing:<CCY>` instead of inventing a rate.

Growing to 998+: append rows. The conductor walks platform x locale x channel
in one pass and the summary keeps counters only, so output grows linearly in
variants (platforms x locales x channels), never quadratically.

## Multilingual and multicurrency rules

1. Copy is authored per language; a locale inherits its language, never another
   language, except the explicit English fallback (`copy-fallback:en`).
2. Prices are always converted from the USDC list price through `usdPerUnit`;
   formatting uses `Intl.NumberFormat(locale, {style:"currency"})` so symbol
   placement, grouping and RTL marks come from CLDR, not from string templates.
3. Every variant records `currency`, `price`, `dir` and `flags`, so a reviewer
   can audit any row without re-running the conductor.

## Byte management

- `pack.json` is written compact (no indentation): one row per variant, no
  repeated boilerplate.
- `pack.md` is grouped per chair, two lines per variant; `summary.json` reports
  both byte sizes next to the variant and truncation counters.
- Platform limits truncate at a word boundary with a single ellipsis and a
  `truncated` flag; nothing silently overflows a chair.

## Commerce and onchain upside

The brief prices the products (x402 SKUs, USDC). The conductor does not sign
transactions; it produces the copy and the price display that sit in front of
the existing x402 rails (`/x402/pay`, `/v1/x402/alpha/feed`,
`/api/intel/request`, `/api/offer`) on UnicornsMap.com and ArcticTradeLanes.com.
Revenue capture stays where it already is: the rail settles before the work
runs, and the pack only advertises what the rail can settle.

## Commands

```bash
bun conductor.ts selftest                     # 13 assertions, no network
bun conductor.ts run                         # briefs/um-atl.json -> out/um-atl/
bun conductor.ts run --platform x --locale ru-RU
```

`--fx <path>` swaps the snapshot; `--out <dir>` changes the pack location.
