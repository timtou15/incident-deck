# 1. Correlate alerts by time and dependency

**Status:** accepted, 2026-12-28

## Context

Grouping by time alone merges unrelated failures during a busy hour. Grouping by service alone splits one failure into one page per layer.

## Decision

Two signals share a group only if they are close in time and one service depends on the other within a few calls. The direction matters: services that merely share a dependency are not linked. Each link keeps its reason and shows it.

## Consequences

- A person can check why alerts are together, and disagree.
- It needs a service graph. A wrong graph gives wrong groups.
- A failure that crosses services with no declared dependency is split. The lab measures how often.
