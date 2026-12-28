# 3. Synthetic alerts carry their cause

**Status:** accepted, 2026-12-28

## Context

"Fewer alerts" is easy to achieve and dangerous to celebrate: silence everything and the number is perfect.

## Decision

The generator labels each alert with the failure that caused it. The lab uses the label to count split, mixed, missed and false groups. The triage engine never reads it.

## Consequences

- A setting that hides real failures is flagged, however quiet it is.
- The scores describe this dataset, not a real platform. The page says so.
