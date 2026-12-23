// Shared helpers for human-readable description snapshots. They keep every
// fragment check while letting a test express one description in one line.
import assert from "node:assert/strict";

export function assertIncludesAll(text, fragments, label = "text") {
  for (const fragment of fragments) {
    assert.ok(text.includes(fragment), `${label}: missing ${JSON.stringify(fragment)} in ${JSON.stringify(text)}`);
  }
}
