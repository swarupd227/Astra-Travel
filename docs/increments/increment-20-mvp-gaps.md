# Increment 20: the remaining MVP stories, on synthetic data

Asked on 2026-12-01: build the pending MVP stories using synthetic data. Nothing from Assurant is available, so each
story is built against a real counterpart of our own that can be replaced by configuration or data. Everything in the
tests is **synthetic**.

| Story | Criterion | Status | Implementation and proof |
|---|---|---|---|
| E14-F03-S05 Enterprise data platform | Policy and premium data is shared daily or faster | Met against a development data lake; **not connected to Assurant's platform** | Loads are delivered to a configured storage container, manifest last, in order, with retries; delivery is reported against the daily target. [ADR 0026](../adr/0026-data-platform-delivery.md), [format](../integrations/data-platform-v1.md); `data-delivery.test.ts`, `data.int.test.ts` |
| E14-F03-S06 First account integrations | Each launch account completes integration testing in the sandbox | Mechanism met and proven with synthetic accounts; **no real launch account has tested** | Required tests follow the integration method, pass only on calls made with sandbox credentials, and gate go-live. [ADR 0027](../adr/0027-sandbox-integration-tests.md); `account-onboarding.int.test.ts`, `sample-data.int.test.ts` |

## To confirm with Assurant

- The data platform's ingestion method, location and format, its mapping, retention and late-delivery alerting.
