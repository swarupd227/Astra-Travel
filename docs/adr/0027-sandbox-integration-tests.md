# ADR 0027: Integration tests in the sandbox

Status: accepted (2026-12-01). Story: E14-F03-S06. Builds on [ADR 0014](0014-accounts.md).

## Context

Each launch account must complete integration testing in the sandbox. Until now "tested" meant that the sandbox had
bound one policy, however it was bound. No launch account, contract or test script has been supplied.

## Decisions

1. **A test passes only on the platform's own evidence**: an audit record of a call made by a partner principal of the
   sandbox account, or an event its webhook endpoint accepted. Staff doing the same thing in the workbench does not
   count, and nothing is ticked by hand.
2. **What an account must pass follows from how it integrates**: API and MuleSoft accounts price, sell, change, cancel
   and retrieve a document; widget accounts price and sell; file accounts send a booking file with an accepted
   booking; card issuers and banks deliver an eligibility feed. An account with a webhook subscription must also have
   accepted a delivery in the sandbox.
3. **Go-live is refused until every required test has passed.** The onboarding checklist names the ones still open.
4. The report is available to staff and to the account's developer (`GET /v1/accounts/{id}/sandbox/tests`), with the
   time and correlation ID of each first pass.

## Consequences

- An account that went live under the earlier rule stays live. Its report shows what it has done.
- The sample data loader runs each synthetic account's tests as that account's own partner principal.

## To confirm

- Assurant's list of scenarios per integration method, including refusals and retries they want proven.
- Issuing sandbox credentials needs the identity provider's admin access, which the Azure development environment is
  not yet configured with.
