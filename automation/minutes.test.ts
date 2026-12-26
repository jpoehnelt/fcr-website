import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { minutes } from "../src/lib/data/minutes.ts";

const staticRoot = path.resolve("static");

test("every minute entry URL points to an existing file under static/uploads/", () => {
  for (const entry of minutes) {
    if (!entry.url) continue;
    assert.ok(
      entry.url.startsWith("/uploads/"),
      `${entry.label} URL must start with /uploads/: ${entry.url}`,
    );
    const diskPath = path.join(staticRoot, entry.url.slice(1));
    assert.ok(
      fs.existsSync(diskPath),
      `Missing static file for "${entry.label}": ${diskPath}`,
    );
  }
});
