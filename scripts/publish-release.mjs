#!/usr/bin/env node
/**
 * Publish a GitHub release for the version in package.json, using its
 * CHANGELOG.md section as the notes. Publishing the release is what fires
 * .github/workflows/discord-release.yml; a version bump or a tag alone
 * announces nothing.
 *
 * Usage:
 *   npm run release              publish v{package.json version}
 *   npm run release -- --dry-run print tag, title, notes and any blocking reason; create nothing
 *
 * Refuses when: the changelog section is empty, the tag or release already
 * exists, the working tree is dirty, or HEAD is not origin/main.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractChangelogSection } from "./changelog.mjs";

const dryRun = process.argv.slice(2).includes("--dry-run");
const root = process.cwd();

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], ...opts }).trim();
}

function succeeds(cmd, args) {
  try {
    run(cmd, args);
    return true;
  } catch {
    return false;
  }
}

const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const tag = `v${pkg.version}`;
const title = `SteamFamTrack ${tag}`;
const notes = extractChangelogSection(fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8"), tag);

const problems = [];
if (!notes) problems.push(`CHANGELOG.md has no "## [${tag}]" section. Add release notes first.`);

if (run("git", ["status", "--porcelain"])) {
  problems.push("The working tree has uncommitted changes. Commit or stash them first.");
}

try {
  run("git", ["fetch", "--quiet", "origin", "main", "--tags"]);
} catch (err) {
  problems.push(`Could not fetch origin: ${err.stderr?.toString().trim() || err.message}`);
}

const head = run("git", ["rev-parse", "HEAD"]);
let originMain = "";
try {
  originMain = run("git", ["rev-parse", "origin/main"]);
} catch {
  problems.push("origin/main was not found.");
}
if (originMain && head !== originMain) {
  problems.push(`HEAD (${head.slice(0, 7)}) is not origin/main (${originMain.slice(0, 7)}). Push to main and check out main first.`);
}

if (succeeds("git", ["rev-parse", "--verify", "--quiet", `refs/tags/${tag}`])) {
  problems.push(`Tag ${tag} already exists. Bump the version in package.json first.`);
}
if (succeeds("gh", ["release", "view", tag])) {
  problems.push(`A GitHub release for ${tag} already exists.`);
}

if (dryRun) {
  console.log(`Tag:   ${tag}`);
  console.log(`Title: ${title}`);
  console.log("Notes:");
  console.log(notes || "(empty)");
  if (problems.length > 0) {
    console.log("\nA real run would refuse:");
    for (const p of problems) console.log(`- ${p}`);
  } else {
    console.log("\nA real run would publish this release.");
  }
  process.exit(0);
}

if (problems.length > 0) {
  console.error(`Not publishing ${tag}:`);
  for (const p of problems) console.error(`- ${p}`);
  process.exit(1);
}

const notesFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "sft-release-")), "notes.md");
fs.writeFileSync(notesFile, notes + "\n", "utf8");
try {
  const url = run("gh", [
    "release",
    "create",
    tag,
    "--target",
    "main",
    "--title",
    title,
    "--notes-file",
    notesFile,
  ]);
  console.log(`Published ${tag}: ${url}`);
  console.log('The "Discord Release Announcement" workflow should start now: gh run list --workflow "Discord Release Announcement" --limit 1');
} catch (err) {
  console.error(`gh release create failed: ${err.stderr?.toString().trim() || err.message}`);
  process.exit(1);
} finally {
  fs.rmSync(path.dirname(notesFile), { recursive: true, force: true });
}
