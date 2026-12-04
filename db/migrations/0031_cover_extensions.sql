-- Filed extensions of cover, applied when their trigger happens, are events of the policy (E05-F03-S02).
ALTER TABLE policies.policy_events DROP CONSTRAINT policy_events_type_check;
ALTER TABLE policies.policy_events ADD CONSTRAINT policy_events_type_check
  CHECK (type IN ('bound', 'status_changed', 'details_changed', 'cover_extended'));
