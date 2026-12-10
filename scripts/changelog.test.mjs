import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { extractChangelogSection } from "./changelog.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const raw = fs.readFileSync(path.join(here, "..", "CHANGELOG.md"), "utf8");

describe("extractChangelogSection", () => {
  it("returns only the requested version's text, stopping before the next header", () => {
    const section = extractChangelogSection(raw, "v1.3.0");
    assert.ok(section.includes("Looking for a Family"));
    assert.equal(section.includes("## [v1.2.0]"), false);
    assert.equal(section.includes("## [v1.3.0]"), false);
    assert.equal(section, section.trim());
  });

  it("accepts the version with or without a leading v", () => {
    assert.equal(extractChangelogSection(raw, "1.3.0"), extractChangelogSection(raw, "v1.3.0"));
  });

  it("returns an empty string for an unknown version", () => {
    assert.equal(extractChangelogSection(raw, "v9.9.9"), "");
  });

  it("returns the last section in the file in full", () => {
    const section = extractChangelogSection(raw, "v1.0.0");
    assert.ok(section.startsWith("### Launched"));
    assert.ok(section.includes("AGPL-3.0 open-source release."));
  });

  it("does not treat a version as a prefix of a longer one", () => {
    const text = "## [v1.3.10] - x\nten\n\n## [v1.3.1] - y\none\n";
    assert.equal(extractChangelogSection(text, "1.3.1"), "one");
  });
});
