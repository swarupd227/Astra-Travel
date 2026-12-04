# ADR 0028: Moving card programmes from the current system

Status: accepted (2026-12-01). Story: E21-F06-S01. Builds on the eligibility ledger and the sandbox of [ADR 0014](0014-accounts.md).

## Context

Programmes may move from an existing system. Its extract, interface and answers have not been supplied, and the scope
has not been discussed.

## Decisions

1. **History arrives as ordinary eligibility feeds**, a full feed and then changes, headed with the programme's code.
   There is no second load path to trust. An extract in another shape is brought to it by the issuer file mapping or a
   conversion outside the platform.
2. **A rehearsal loads those files into a rehearsal programme in the issuer's sandbox**, which accepts the real
   programme's code. Sandbox data reaches no claims feed, bill or data load, so a rehearsal can be repeated freely.
3. **The comparison is with the current system's own answers**: a CSV of cardholder, date, eligible and product. Every
   difference is counted, the first hundred are listed, and each result is kept unchangeable with the file's hash.
4. **A programme with a declared migration goes live only** when a person has recorded who agreed its scope and two
   separate rehearsal loads have matched. A changed scope must be agreed again.
5. **At cut-over** the same files load the live programme and the same comparison runs against it.
6. The current system in tests and rehearsals is **synthetic** (`scripts/synthetic-card-extract.ts`): it keeps its
   own record and answers from that, never from the platform.

## Consequences and open points

- The workbench shows a migration's state. Declaring, agreeing, opening rehearsals and comparing are done through the
  API; screens for them are not built.
- Between go-live and the cut-over load the current system must still answer. The cut-over plan is for the programme.
- To confirm with Assurant: which programmes move, the extract and its answers, the sample size, and who agrees scope.
