#!/usr/bin/env node
// Check that a release tag matches package.json and has a CHANGELOG entry.
// Prints the version on success.
//
// Usage: node tools/check-release-tag.mjs v0.1.0

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function fail(message) {
  console.error(message);
  process.exit(1);
}

const tag = process.argv[2];
if (!tag) {
  fail("usage: node tools/check-release-tag.mjs <tag>");
}
if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(tag)) {
  fail(`release tag must look like v<major>.<minor>.<patch> (got ${tag})`);
}
const version = tag.slice(1);

const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (manifest.version !== version) {
  fail(
    `package.json version ${manifest.version} does not match tag ${tag} (expected ${version})`,
  );
}

const changelog = readFileSync(join(root, "CHANGELOG.md"), "utf8");
const escaped = version.replaceAll(".", "\\.");
const heading = new RegExp(`^##\\s+(?:\\[)?v?${escaped}(?:\\])?(?:\\s|$)`, "m");
if (!heading.test(changelog)) {
  fail(
    `CHANGELOG.md has no "## ${version}" entry; add the release notes before tagging ${tag}`,
  );
}

console.log(version);
