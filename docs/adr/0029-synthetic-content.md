# ADR 0029: Synthetic content is labelled in the data, and sold only where sample data is expected

## Context
Filed forms, rates and filings have not been supplied. Stand-in content was loaded and recorded as filed, and
only its wording said otherwise, which the system could not read.

## Decision
- `synthetic` is a column of reference data versions, filings, form editions, rate manuals and sanctions
  lists, declared when the content is loaded. A filing of a synthetic form or manual is synthetic by trigger.
- `ALLOW_SYNTHETIC_CONTENT` (off by default) says an environment holds sample data. Where it is off, synthetic
  content cannot be loaded, and a quote resting on it cannot be bound.
- `rating.synthetic_inputs` derives what a price rests on; quotes carry it, screens show it and policy
  documents are printed with a notice on every page.
- Migration 0030 marks the content loaded earlier from its own wording.

## Replacing it
Load the real forms, rates, filings and tables without the flag, as new versions or editions. Plans built on
them carry no label; nothing in the code changes.

## Limits
Documents issued before this change keep their original text. Card programme documents are not labelled.
Plans, benefit catalogues and rule sets have no label of their own: what they price is traced to forms,
manuals, filings and tables.
