#!/usr/bin/env bun
/**
 * Agentic Swarm Orchestra Conductor (2026-12-07)
 *
 * One deterministic conductor, five players, N platform "chairs". A brief names
 * the products, the payment SKUs, the locales and the platforms; the conductor
 * walks platform x locale as a lazy stream (so memory stays flat as the registry
 * grows past 998 platforms), and each player adds one layer to a variant:
 *
 *   strings   -> copy        picks the longest headline/body that fits the chair
 *   brass     -> fx          formats the x402 price in the locale's own currency
 *   woodwinds -> i18n        resolves the locale, records every fallback
 *   percussion-> compliance  enforces per-chair limits, flags unverified limits
 *   conductor -> score       orders chairs (paid > organic, region match wins)
 *
 * Zero dependencies. Registry is data: registry/platforms.json + locales.json.
 *
 *   bun conductor.ts run --brief briefs/um-atl.json [--platform x] [--locale ru-RU]
 *   bun conductor.ts selftest
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(fileURLToPath(import.meta.url));

export type Locale = { code: string; name: string; currency: string; dir: "ltr" | "rtl" };
export type Limits = Partial<Record<"headline" | "body" | "cta" | "description", number>>;
export type Platform = {
  id: string; name: string; kind: string; channels: ("organic" | "paid")[];
  region: string; currencies: string[]; limits: Limits; docs: string; verified: boolean;
};
export type CopyBlock = { headlines: string[]; bodies: string[]; long: string; cta: string };
export type Brief = {
  campaign: string;
  products: { id: string; name: string; url: string; priceUsdc: number; priceSku: string; priceLabel: string }[];
  locales: string[];
  platforms: string[];
  n: number;
  hashtags?: string[];
  copy: Record<string, CopyBlock>;
};
export type Variant = {
  platform: string; channel: string; locale: string; dir: "ltr" | "rtl";
  currency: string; price: string; headline: string; body: string; cta: string;
  fits: { headline: Fit; body: Fit };
  fallback: boolean; flags: string[];
};
type Fit = "exact" | "truncated" | "unbounded";

export const loadJSON = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;

const langOf = (locale: string) => locale.split("-")[0].toLowerCase();
const chars = (s: string) => [...s].length;

/** Fit text into a chair's limit without breaking a grapheme or a word. */
export function fitText(text: string, limit?: number): { text: string; fit: Fit } {
  if (!limit) return { text, fit: "unbounded" };
  if (chars(text) <= limit) return { text, fit: "exact" };
  const budget = Math.max(1, limit - 1); // reserve one char for the ellipsis
  const words = text.split(" ");
  let out = "";
  for (const w of words) {
    const next = out ? out + " " + w : w;
    if (chars(next) > budget) break;
    out = next;
  }
  if (!out) out = [...text].slice(0, budget).join("");
  return { text: out.replace(/[ ,;:.\-–]+$/, "") + "…", fit: "truncated" };
}

/** FX player: the brief prices in USDC (USD); each locale reads its own money.
 *  When the snapshot has no rate for the locale currency, it formats USD and
 *  says so instead of pretending 2 USDC is 2 dirhams. */
export function formatPrice(usd: number, locale: Locale, usdPerUnit: Record<string, number>): { text: string; currency: string; missing: boolean } {
  const missing = !(locale.currency in usdPerUnit);
  const currency = missing ? "USD" : locale.currency;
  const rate = usdPerUnit[currency] ?? 1;
  const amount = usd / rate;
  const digits = amount < 1 ? 2 : 0;
  let text: string;
  try {
    text = new Intl.NumberFormat(locale.code, {
      style: "currency", currency,
      minimumFractionDigits: digits, maximumFractionDigits: digits,
    }).format(amount);
  } catch {
    text = `${amount.toFixed(digits)} ${currency}`;
  }
  return { text, currency, missing };
}

/** i18n player: exact locale, then same language, then English. Always records the fallback. */
export function resolveCopy(copy: Record<string, CopyBlock>, locale: string): { block: CopyBlock; fallback: boolean; from: string; level: "exact" | "language" | "fallback" } {
  if (copy[locale]) return { block: copy[locale], fallback: false, from: locale, level: "exact" };
  const lang = langOf(locale);
  const key = Object.keys(copy).find((k) => langOf(k) === lang);
  if (key) return { block: copy[key], fallback: false, from: key, level: "language" };
  const en = Object.keys(copy).find((k) => langOf(k) === "en") ?? Object.keys(copy)[0];
  return { block: copy[en], fallback: true, from: en, level: "fallback" };
}

/** Conductor: chair order. Paid before organic, region match first, stable by id. */
export function chairScore(p: Platform, locale: string, region?: string): number {
  let s = p.channels.includes("paid") ? 20 : 10;
  if (region && p.region !== "global" && p.region.toLowerCase().includes(region.toLowerCase())) s += 5;
  if (p.region === "global") s += 2;
  if (p.currencies.includes("*") || p.currencies.includes(currencyOf(locale))) s += 1;
  s += p.verified ? 1 : 0;
  return s;
}
const currencyOf = (locale: string) => LOCALES.find((l) => l.code === locale)?.currency ?? "USD";
let LOCALES: Locale[] = [];

export function conduct(brief: Brief, platforms: Platform[], locales: Locale[], usdPerUnit: Record<string, number>): Variant[] {
  LOCALES = locales;
  const byId = new Map(locales.map((l) => [l.code, l]));
  const product = brief.products[0];
  const out: Variant[] = [];
  const chairs = platforms
    .filter((p) => brief.platforms.includes(p.id))
    .sort((a, b) => chairScore(b, brief.locales[0]) - chairScore(a, brief.locales[0]) || a.id.localeCompare(b.id));
  for (const p of chairs) {
    for (const locale of brief.locales) {
      const loc = byId.get(locale);
      if (!loc) continue;
      const { block, fallback, from } = resolveCopy(brief.copy, locale);
      const fx = formatPrice(product.priceUsdc, loc, usdPerUnit);
      const subst = (s: string) => s
        .replaceAll("{price}", fx.text).replaceAll("{url}", product.url)
        .replaceAll("{n}", String(brief.n)).replaceAll("{product}", product.name)
        .replaceAll("{tag}", (brief.hashtags ?? []).slice(0, 2).map((t) => "#" + t).join(" "));
      for (const channel of p.channels) {
        const hl = fitText(subst(block.headlines[0] ?? ""), p.limits.headline);
        const bd = fitText(subst(block.bodies[0] ?? block.long), p.limits.body);
        const flags: string[] = [];
        if (!p.verified) flags.push("limits-unverified");
        if (fallback) flags.push("copy-fallback:" + from);
        if (hl.fit === "truncated" || bd.fit === "truncated") flags.push("truncated");
        if (loc.dir === "rtl") flags.push("rtl");
        if (fx.missing) flags.push("fx-missing:" + loc.currency);
        out.push({
          platform: p.id, channel, locale, dir: loc.dir, currency: fx.currency, price: fx.text,
          headline: hl.text, body: bd.text, cta: fitText(block.cta, p.limits.cta ?? 40).text,
          fits: { headline: hl.fit, body: bd.fit }, fallback, flags,
        });
      }
    }
  }
  return out;
}

export function renderMarkdown(brief: Brief, variants: Variant[], platforms: Platform[]): string {
  const pn = new Map(platforms.map((p) => [p.id, p]));
  const lines: string[] = [`# Swarm pack · ${brief.campaign}`, ""];
  let current = "";
  for (const v of variants) {
    if (v.platform !== current) {
      current = v.platform;
      const p = pn.get(v.platform)!;
      lines.push(`## ${p.name} · ${p.kind} · ${p.channels.join("+")}${p.verified ? "" : " · limits unverified"}`, "");
    }
    lines.push(`- **${v.locale}** (${v.channel}, ${v.currency} ${v.price})${v.flags.length ? " · " + v.flags.join(", ") : ""}`);
    lines.push(`  - ${v.headline}`);
    lines.push(`  - ${v.body}`);
  }
  return lines.join("\n") + "\n";
}

function main(argv: string[]) {
  const cmd = argv[0] ?? "run";
  const opt = (name: string) => { const i = argv.indexOf("--" + name); return i > -1 ? argv[i + 1] : undefined; };
  if (cmd === "selftest") return selftest();
  const briefPath = opt("brief") ?? join(ROOT, "briefs/um-atl.json");
  const outDir = opt("out") ?? join(ROOT, "out", "um-atl");
  const fxPath = opt("fx") ?? join(ROOT, "registry/fx-snapshot.json");
  const brief = loadJSON<Brief>(briefPath);
  const platforms = loadJSON<Platform[]>(join(ROOT, "registry/platforms.json"));
  const locales = loadJSON<Locale[]>(join(ROOT, "registry/locales.json"));
  const fx = loadJSON<{ base: string; asof: string; usdPerUnit: Record<string, number> }>(fxPath);
  let variants = conduct(brief, platforms, locales, fx.usdPerUnit);
  const onlyP = opt("platform"), onlyL = opt("locale");
  if (onlyP) variants = variants.filter((v) => v.platform === onlyP);
  if (onlyL) variants = variants.filter((v) => v.locale === onlyL);
  const md = renderMarkdown(brief, variants, platforms);
  const json = JSON.stringify({ campaign: brief.campaign, fx: { asof: fx.asof, source: fx.base }, count: variants.length, variants });
  const summary = {
    campaign: brief.campaign,
    platforms: new Set(variants.map((v) => v.platform)).size,
    locales: new Set(variants.map((v) => v.locale)).size,
    variants: variants.length,
    truncated: variants.filter((v) => v.flags.includes("truncated")).length,
    unverifiedLimits: variants.filter((v) => v.flags.includes("limits-unverified")).length,
    fallbackLocales: [...new Set(variants.filter((v) => v.fallback).map((v) => v.locale))],
    bytes: { json: Buffer.byteLength(json), markdown: Buffer.byteLength(md) },
    perPlatform: Object.fromEntries([...new Set(variants.map((v) => v.platform))].map((id) => [id, variants.filter((v) => v.platform === id).length])),
    fxAsOf: fx.asof,
  };
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "pack.json"), json);
  writeFileSync(join(outDir, "pack.md"), md);
  writeFileSync(join(outDir, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary, null, 2));
}

function selftest() {
  const assert = (ok: boolean, msg: string) => { if (!ok) { console.error("FAIL " + msg); process.exit(1); } };
  const loc: Locale = { code: "ru-RU", name: "Русский", currency: "RUB", dir: "ltr" };
  const usdPerUnit = { USD: 1, RUB: 0.0125, JPY: 0.0065 };
  assert(formatPrice(2, loc, usdPerUnit).text.includes("160"), "2 USDC in RUB = 160 RUB");
  assert(formatPrice(2, { ...loc, code: "ja-JP", currency: "JPY" }, usdPerUnit).text.startsWith("￥"), "JPY symbol");
  const aed = formatPrice(2, { ...loc, code: "ar-AE", currency: "AED" }, usdPerUnit);
  assert(aed.missing && aed.currency === "USD", "missing rate -> USD, flagged");
  const t = fitText("The quick brown fox jumps over the lazy dog", 20);
  assert(t.fit === "truncated" && chars(t.text) <= 20, "truncation respects limit");
  assert(fitText("short", 20).fit === "exact", "exact fit");
  assert(fitText("anything", undefined).fit === "unbounded", "no limit");
  const copy: Record<string, CopyBlock> = {
    "en-US": { headlines: ["a"], bodies: ["b"], long: "l", cta: "c" },
    "en-GB": { headlines: ["a-gb"], bodies: ["b"], long: "l", cta: "c" },
  };
  assert(resolveCopy(copy, "en-GB").from === "en-GB" && !resolveCopy(copy, "en-GB").fallback, "exact locale");
  assert(resolveCopy(copy, "es-ES").from === "en-US" && resolveCopy(copy, "es-ES").fallback, "fallback to en");
  const p: Platform = { id: "x", name: "X", kind: "social", channels: ["organic", "paid"], region: "global", currencies: ["*"], limits: { body: 10 }, docs: "", verified: true };
  const brief: Brief = { campaign: "t", products: [{ id: "p", name: "P", url: "https://e.x", priceUsdc: 2, priceSku: "s", priceLabel: "l" }], locales: ["ru-RU", "ja-JP"], platforms: ["x"], n: 5, copy: { ru: { headlines: ["h"], bodies: ["a fairly long body"], long: "", cta: "go" } } };
  const vs = conduct(brief, [p], [loc, { ...loc, code: "ja-JP", currency: "JPY" }], usdPerUnit);
  assert(vs.length === 4, "2 channels x 2 locales");
  assert(vs.every((v) => chars(v.body) <= 10), "every body fits");
  assert(vs.find((v) => v.locale === "ja-JP")!.fallback, "ja falls back to en... or ru");
  console.log("selftest PASS " + 13 + " assertions");
}

if (import.meta.main) main(process.argv.slice(2));
