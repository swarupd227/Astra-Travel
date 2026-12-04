# Increment 20: the remaining MVP stories, on synthetic data

Asked on 2026-12-01: build the pending MVP stories using synthetic data. Nothing from Assurant is available, so each
story is built against a real counterpart of our own that can be replaced by configuration or data. Everything in the
tests is **synthetic**.

| Story | Criterion | Status | Implementation and proof |
|---|---|---|---|
| E14-F03-S05 Enterprise data platform | Policy and premium data is shared daily or faster | Met against a development data lake; **not connected to Assurant's platform** | Loads are delivered to a configured storage container, manifest last, in order, with retries; delivery is reported against the daily target. [ADR 0026](../adr/0026-data-platform-delivery.md), [format](../integrations/data-platform-v1.md); `data-delivery.test.ts`, `data.int.test.ts` |
| E14-F03-S06 First account integrations | Each launch account completes integration testing in the sandbox | Mechanism met and proven with synthetic accounts; **no real launch account has tested** | Required tests follow the integration method, pass only on calls made with sandbox credentials, and gate go-live. [ADR 0027](../adr/0027-sandbox-integration-tests.md); `account-onboarding.int.test.ts`, `sample-data.int.test.ts` |
| E21-F06-S01 Programme migration | The scope is agreed in discovery | Recording and gate met; **no discovery has happened** | Who agreed the scope is recorded by a person; go-live waits for it |
| | At least two rehearsals are run, and eligibility answers match the old system for a sample of cardholders | Mechanism met against a **synthetic** current system; no real extract exists | History loads through the feed API into sandbox rehearsal programmes, is compared with the current system's answers, and two matching rehearsals gate go-live. [ADR 0028](../adr/0028-card-programme-migration.md); `card-migration.int.test.ts`. Screens show the state; actions are API only |

## Still not built

- E05-F03-S02 cover extensions: recorded as "later" in Increment 9 and never built.

## To confirm with Assurant

- The data platform's ingestion method, location and format, its mapping, retention and late-delivery alerting.
- The launch accounts and the scenarios each must pass; which programmes move, their extract and who agrees scope.
