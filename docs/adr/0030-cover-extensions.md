# ADR 0030: Filed extensions of cover (E05-F03-S02)

## Decision
- A person applies an extension when its trigger has happened: early departure, late return, baggage in the
  carrier's custody, or hospitalisation. Agents may not.
- The plan files each with the settings `extension_early_departure`, `extension_late_return`,
  `extension_baggage` and `extension_hospitalisation`; the day limits are the filed values. A plan without a
  setting does not have that extension.
- `extendCover` moves benefit dates as the policy form words them and never shortens cover. The result is a
  `cover_extended` event; verification, the claims feed and searches read the new dates. No premium changes.
- A policy with an extension can be cancelled but not otherwise changed, because a change re-prices from the
  quote and would lose the extended dates.

## Open points
- Which covered reason qualifies is recorded as the cause in words; it is not checked against the plan's list.
- Medical expense benefits are recognised by "medical expense" in their code or name.
- The sample plans file no extension, so the sample data does not show one.
