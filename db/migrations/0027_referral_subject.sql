-- A referral is keyed by the caller's case reference. For the platform's own cases that is a record identifier,
-- which tells an underwriter nothing, so staff are shown who the case is about. The reference itself is unchanged.
-- Runs with the caller's rights: row security on quotes and policies still applies, and a caller who cannot see the
-- record gets the reference.
CREATE FUNCTION underwriting.case_subject(case_ref text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT coalesce(
    -- A quote or a bind: the reference is the quote.
    (SELECT string_agg(concat_ws(' ', t.traveller ->> 'firstName', t.traveller ->> 'lastName'), ', ' ORDER BY t.position)
       FROM policies.quotes q,
            jsonb_array_elements(q.request -> 'travellers') WITH ORDINALITY AS t (traveller, position)
      WHERE q.id = CASE WHEN case_ref ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN case_ref::uuid END),
    -- A change or a refund held by screening: "stage:policy:match".
    (SELECT p.number || ' · ' || string_agg(t.first_name || ' ' || t.last_name, ', ' ORDER BY t.traveller_id)
       FROM policies.policies p
       JOIN policies.policy_travellers t ON t.policy_id = p.id
      WHERE p.id = CASE WHEN case_ref ~ '^[a-z]+:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}:'
                        THEN split_part(case_ref, ':', 2)::uuid END
      GROUP BY p.number),
    -- Anyone else's reference is their own name for the case.
    case_ref)
$$;

CREATE OR REPLACE VIEW workbench.queue WITH (security_invoker = true) AS
  SELECT w.source_type, w.source_id, w.title, w.summary, w.account_id, w.created_at, w.link,
         s.priority, w.created_at + make_interval(hours => s.target_hours) AS due_at, s.target_hours,
         a.owner, a.owner_name, a.assigned_at
    FROM (
      SELECT CASE WHEN r.kind = 'sanctions' THEN 'sanctions_hold' ELSE 'referral' END AS source_type,
             r.id AS source_id,
             CASE WHEN r.kind = 'sanctions' THEN 'Sanctions hold: ' ELSE 'Referral: ' END
               || underwriting.case_subject(r.case_ref) AS title,
             r.summary, NULL::uuid AS account_id, r.created_at, '/underwriting/referrals/' || r.id AS link
        FROM underwriting.referrals r WHERE r.status = 'open'
      UNION ALL
      SELECT 'agent_proposal', p.id, 'Agent proposal: ' || replace(p.kind, '_', ' '), p.summary, NULL, p.created_at, '/proposals/' || p.id
        FROM agents.proposals p WHERE p.status = 'open'
      UNION ALL
      SELECT 'agent_review', v.id, 'Agent needs review: ' || replace(v.kind, '_', ' '), v.summary, NULL, v.created_at, '/agents/reviews'
        FROM agents.reviews v WHERE v.status = 'open'
      UNION ALL
      SELECT 'delivery_failure', d.id, 'Not delivered: ' || doc.title, coalesce(d.last_error, 'Delivery failed'), d.account_id, d.updated_at, '/documents/' || doc.id
        FROM documents.deliveries d JOIN documents.documents doc ON doc.id = d.document_id WHERE d.status = 'failed'
      UNION ALL
      -- An event delivery has no single identifier: one is made from the event and the subscriber, with the version
      -- and variant digits a well-formed identifier carries.
      SELECT 'event_delivery', overlay(overlay(md5(e.event_id::text || ':' || e.subscriber) placing '8' from 13 for 1) placing '8' from 17 for 1)::uuid, 'Event not delivered: ' || e.event_type,
             'To ' || e.subscriber || ' after ' || e.attempts || ' attempts. ' || coalesce(e.last_error, ''), e.account_id, e.updated_at, '/operations/events'
        FROM platform.event_deliveries e WHERE e.status = 'dead'
    ) w
    JOIN workbench.sla_policies s ON s.source_type = w.source_type
    LEFT JOIN workbench.assignments a ON a.source_type = w.source_type AND a.source_id = w.source_id;
