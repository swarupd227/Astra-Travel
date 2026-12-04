# Data platform delivery: `astra.dataplatform.v1`

How an enterprise data platform reads Astra Travel's policy and premium data. This is the platform's proposal; nothing
has been agreed with Assurant.

## Where

A container the application can write to, in Azure Blob Storage or Data Lake Storage Gen2 (or a directory). Changes
are loaded every five minutes and delivered as they are loaded.

```
astra/v1/_catalogue/v1.json                                    what every field means
astra/v1/<entity>/load_date=YYYY-MM-DD/load-00000001.ndjson    one JSON object per line
astra/v1/_rejects/load_date=YYYY-MM-DD/load-00000001.ndjson    rows that failed a check, with the reason
astra/v1/_manifests/load-00000001.json                         written last
```

Entities: `plans`, `accounts`, `policies`, `travellers`, `trips`, `benefits`, `premiums`, `transactions`. A load has a
file only for the entities that changed.

## Reading

1. List `_manifests` and take the numbers you have not processed, in order. Numbers only rise; one may be skipped if a
   load was abandoned before it was recorded, so do not require them to be consecutive.
2. Read only the files a manifest lists, and check each file's `sha256`.
3. Upsert by the entity's key from the catalogue. A row is the record as it stood when the load was made, so a later
   load replaces an earlier one. `premiums` appear again when billing changes their status.

A manifest:

```json
{
  "format": "astra.dataplatform.v1",
  "load": 1,
  "loadId": "…",
  "startedAt": "2026-12-01T03:05:00.000Z",
  "catalogueVersion": 1,
  "rejected": 0,
  "checks": [{ "name": "required_fields", "passed": true, "detail": "Every required field has a value" }],
  "files": [{ "entity": "policies", "path": "astra/v1/policies/load_date=2026-12-01/load-00000001.ndjson", "rows": 1, "bytes": 312, "sha256": "…" }]
}
```

## What is not sent

Fields the catalogue marks personal (traveller names and dates of birth) and sandbox accounts.

## Replacing the development lake with the real platform

1. Grant the application's managed identity **Storage Blob Data Contributor** on the target container.
2. Make the container reachable from the application's network.
3. Deploy with `ASTRA_DATA_PLATFORM_URL=https://<account>.blob.core.windows.net/<container>`.

The new destination receives every load from the first. Without that variable, an environment with
`createDataLake = true` (development) writes to a private lake of its own.
