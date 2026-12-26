import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import {
  buildSitemapXml,
  canonicalUrlFor,
  normalizePublicPath,
  routeFileToPath,
} from "../src/lib/sitemap.ts";

function collectRoutePageFiles(dir: string, relBase = "src/routes"): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = `${relBase}/${entry.name}`;
    if (entry.isDirectory()) {
      results.push(...collectRoutePageFiles(full, rel));
    } else if (entry.name === "+page.md" || entry.name === "+page.svelte") {
      results.push(`/${rel}`);
    }
  }
  return results;
}

test("normalizePublicPath strips trailing slashes except root", () => {
  assert.equal(normalizePublicPath("/"), "/");
  assert.equal(normalizePublicPath("/governance/governing-documents/"), "/governance/governing-documents");
  assert.equal(normalizePublicPath("/governance/governing-documents"), "/governance/governing-documents");
  assert.equal(normalizePublicPath("realtors/"), "/realtors");
});

test("canonicalUrlFor returns absolute URLs only for public routes", () => {
  assert.equal(canonicalUrlFor("/"), "https://fallscreekranch.org/");
  assert.equal(
    canonicalUrlFor("/governance/governing-documents/"),
    "https://fallscreekranch.org/governance/governing-documents",
  );
  assert.equal(canonicalUrlFor("/login"), null);
  assert.equal(canonicalUrlFor("/login/"), null);
  assert.equal(canonicalUrlFor("/members"), null);
  assert.equal(canonicalUrlFor("/members/directory"), null);
  assert.equal(canonicalUrlFor("/api/auth/verify"), null);
});

test("routeFileToPath maps public pages and excludes private or dynamic routes", () => {
  assert.equal(routeFileToPath("/src/routes/+page.svelte"), "/");
  assert.equal(
    routeFileToPath("/src/routes/governance/governing-documents/+page.md"),
    "/governance/governing-documents",
  );
  assert.equal(
    routeFileToPath("/src/routes/(public)/about/+page.md"),
    "/about",
  );
  assert.equal(routeFileToPath("/src/routes/login/+page.svelte"), null);
  assert.equal(routeFileToPath("/src/routes/members/+page.svelte"), null);
  assert.equal(routeFileToPath("/src/routes/members/maps/+page.svelte"), null);
  assert.equal(routeFileToPath("/src/routes/items/[slug]/+page.svelte"), null);
  assert.equal(routeFileToPath("/src/routes/sitemap.xml/+server.ts"), null);
});

test("buildSitemapXml produces sorted, deduplicated XML with root first", () => {
  const xml = buildSitemapXml([
    "/realtors/",
    "/governance/governing-documents",
    "/",
    "/realtors",
    "/members/directory",
    "/login",
  ]);

  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));

  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(locs, [
    "https://fallscreekranch.org/",
    "https://fallscreekranch.org/governance/governing-documents",
    "https://fallscreekranch.org/realtors",
  ]);
});

test("repository routes produce expected public sitemap entries", () => {
  const routeFiles = collectRoutePageFiles(path.resolve("src/routes"));
  const paths = routeFiles
    .map((file) => routeFileToPath(file))
    .filter((p): p is string => p !== null);

  assert.ok(paths.includes("/"));
  assert.ok(paths.includes("/governance/governing-documents"));
  assert.ok(paths.includes("/governance/governance-policies"));
  assert.ok(paths.includes("/governance/minutes"));
  assert.ok(paths.includes("/committees"));
  assert.ok(paths.includes("/fire_safety"));

  for (const p of paths) {
    assert.ok(!p.startsWith("/members"), `private route leaked: ${p}`);
    assert.ok(!p.startsWith("/login"), `login route leaked: ${p}`);
    assert.ok(!p.startsWith("/api"), `api route leaked: ${p}`);
  }
});

test("static/robots.txt points to /sitemap.xml and allows Google-Extended", () => {
  const robots = readFileSync(path.resolve("static/robots.txt"), "utf8");

  assert.match(robots, /^Sitemap: https:\/\/fallscreekranch\.org\/sitemap\.xml$/m);
  assert.doesNotMatch(robots, /sitemap-index\.xml/);
  assert.match(
    robots,
    /User-agent: Google-Extended[\s\S]*?Allow: \//,
    "Google-Extended must be explicitly allowed",
  );
  assert.match(robots, /User-agent: ClaudeBot\nDisallow: \//);
  assert.match(robots, /User-agent: Claude-SearchBot\nDisallow: \//);
  assert.match(robots, /User-agent: Claude-User\nDisallow: \//);
});
