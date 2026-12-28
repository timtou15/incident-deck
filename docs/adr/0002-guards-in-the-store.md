# 2. Guards live in the store

**Status:** accepted, 2026-12-28

## Context

The same action can come from a button, a shortcut or the command line. If the rules lived in the interface, each path would need its own copy and one would be forgotten.

## Decision

Store actions call pure guard functions and throw a `GuardError` with a code. Interfaces only translate the code.

## Consequences

- The command line cannot skip an approval. The smoke test tries.
- Every rule is tested without a browser.
- The interface must handle a refusal everywhere, which one helper (`attempt`) does.
