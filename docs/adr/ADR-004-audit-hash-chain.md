# ADR-004: Tamper-Evident Audit Log via Hash Chain

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Security-relevant events (auth failures, key lifecycle changes, crypto
operations) must be auditable and their history must be tamper-evident.
An "immutable" table is not enough: a database-level actor (compromised
credential, SQL injection, insider) can silently UPDATE or DELETE rows.

## Decision

Each audit event is chained cryptographically:

```
event_hash(n) = SHA-256( event_hash(n-1) || "|" || canonical_json(event_n) )
```

- `canonical_json` fixes the field order (event_id, tenant_id, actor_id,
  action, resource_id, outcome, source_ip, user_agent, timestamp, details)
  so hashes are reproducible.
- The chain is verified with `auditVerifyChain()`, which recomputes the full
  chain and reports the first broken link.
- Columns `event_hash` / `prev_hash` are part of the schema migration
  (`src/lib/db.ts`).

## Limitations (explicitly accepted for v1)

- **Single-writer semantics:** under concurrent writers two events may link
  to the same predecessor, forking the chain. Production deployments at
  scale must either serialize writes (single audit writer / queue) or
  upgrade to a Merkle-tree design with periodic anchoring.
- Anchoring the head hash externally (SIEM, WORM storage, or a public
  transparency log) is the recommended next step to protect the whole
  history against a full-table rewrite.

## Consequences

- Any deletion or modification of a historical event is detectable.
- Verification is O(n) over the log; periodic snapshots of the head hash
  should be exported for external comparison.
