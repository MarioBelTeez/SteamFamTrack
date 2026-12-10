/**
 * Shared CHANGELOG.md helpers for the release scripts.
 */

/**
 * Text under `## [vX.Y.Z]` up to the next `## [` header, trimmed.
 * `version` may have a leading `v`. Returns "" when the version is absent.
 */
export function extractChangelogSection(raw, version) {
  const cleanVer = String(version).replace(/^v/i, "");
  const escaped = cleanVer.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const headerRe = new RegExp(`^##\\s+\\[v?${escaped}\\].*$`, "m");
  const match = raw.match(headerRe);
  if (!match || match.index === undefined) return "";
  const after = raw.slice(match.index + match[0].length);
  const nextIdx = after.search(/^##\s+\[/m);
  return (nextIdx >= 0 ? after.slice(0, nextIdx) : after).trim();
}
