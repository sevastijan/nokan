-- Replies inbox of a mailing space (NG-113).
-- outreach_messages keeps the whole text of a message and, for a reply, when
-- and how it was handled (consent | question | refusal).
ALTER TABLE "outreach_messages"
     ADD COLUMN "body_text" TEXT,
     ADD COLUMN "handled_at" TIMESTAMPTZ(6),
     ADD COLUMN "outcome" TEXT;

-- A notification that is not about a task can lead to a path inside the app
-- (a reply opens its conversation).
ALTER TABLE "notifications" ADD COLUMN "link" TEXT;

ALTER TABLE "outreach_messages"
     ADD CONSTRAINT "outreach_messages_outcome_check" CHECK ("outcome" IN ('consent', 'question', 'refusal'));

-- Replies that came before the inbox existed: when the consent or the refusal
-- of the contact was stored after the reply, the reply was handled by hand, so
-- it does not show up as waiting. A reply newer than the stored decision keeps
-- waiting. The consent lives on the contact, not on a space, so this covers
-- the contact's replies in every space.
UPDATE "outreach_messages" m
SET "handled_at" = COALESCE(c."consent_at", now()),
    "outcome" = CASE c."consent_status" WHEN 'granted' THEN 'consent' ELSE 'refusal' END
FROM "outreach_enrollments" e
JOIN "crm_contacts" c ON c."id" = e."contact_id"
WHERE m."enrollment_id" = e."id"
  AND m."direction" = 'in'
  AND m."kind" = 'reply'
  AND m."handled_at" IS NULL
  AND c."consent_status" IN ('granted', 'refused')
  AND (c."consent_at" IS NULL OR m."created_at" <= c."consent_at");

-- An address on the block list of the space or of all spaces (unsubscribed or
-- blocked by hand,
-- not a bounce) has given its answer too: replies older than the entry do not wait.
UPDATE "outreach_messages" m
SET "handled_at" = s."created_at",
    "outcome" = 'refusal'
FROM "outreach_enrollments" e
JOIN "crm_contacts" c ON c."id" = e."contact_id"
JOIN "outreach_sequences" q ON q."id" = e."sequence_id"
JOIN "outreach_suppressions" s ON (s."workspace_id" IS NULL OR s."workspace_id" = q."workspace_id") AND s."kind" = 'email' AND lower(s."value") = lower(c."email")
WHERE m."enrollment_id" = e."id"
  AND m."direction" = 'in'
  AND m."kind" = 'reply'
  AND m."handled_at" IS NULL
  AND s."reason" <> 'bounced'
  AND m."created_at" <= s."created_at";
