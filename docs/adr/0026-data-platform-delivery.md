# ADR 0026: Delivering loads to the data platform

Status: accepted (2026-12-01). Story: E14-F03-S05. Builds on [ADR 0018](0018-data-model-loads-claims-feed.md).

## Context

The story asks that policy and premium data reach Assurant's enterprise data platform daily or faster. No platform,
ingestion interface or credentials have been supplied, and none will be for now. The platform already builds checked
loads every five minutes without personal data, and kept them in its own file store.

## Decisions

1. **The hand-over point is a storage container the data platform reads.** The specification names lakehouse sharing,
   and Assurant is assumed to use Azure, so the Azure destination is Blob Storage or Data Lake Storage Gen2. A
   `file:` directory is the second destination, for hosts that exchange files that way.
2. **Which destination is configuration** (`DATA_PLATFORM_URL`). Moving to the real platform means giving its
   container's address and granting the application's identity write access to it. No code changes.
3. **Identity only.** The worker signs in with its managed identity. An address carrying a key, signature or user name
   is refused. The development lake has key access switched off and is reachable only privately.
4. **A reader takes what a manifest lists.** Files are written first and the load's manifest last, with the rows,
   size and SHA-256 of each file. Writing a load again puts the same files in the same places.
5. **In order, recorded per destination.** A refused load is retried at the next interval and later loads wait behind
   it, so a reader never sees a gap. A destination that has received nothing is sent every load from the first.
6. **Delivery is reported with the loads** (`GET /v1/data-loads`): what is waiting, for how long against the daily
   target, the last load delivered, and why the next one has not been.

The Blob REST interface is called directly, which keeps the one operation used (write a block blob) free of a new
dependency.

## Assumed, to confirm with Assurant

- That a storage container is how their platform takes data, rather than event streaming or an ingestion API.
- The layout and format (`astra.dataplatform.v1`), the mapping to their model, and retention.
- Who alerts when delivery is late. The status is reported; no alert rule is set.
