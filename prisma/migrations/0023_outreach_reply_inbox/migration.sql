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

-- Replies that came before the inbox existed: when the consent or the refusal
-- of the contact is already stored, the reply was handled by hand, so it does
-- not show up as waiting. Everything else stays to be handled.
UPDATE "outreach_messages" m
SET "handled_at" = now(),
    "outcome" = CASE c."consent_status" WHEN 'granted' THEN 'consent' ELSE 'refusal' END
FROM "outreach_enrollments" e
JOIN "crm_contacts" c ON c."id" = e."contact_id"
WHERE m."enrollment_id" = e."id"
  AND m."direction" = 'in'
  AND m."kind" = 'reply'
  AND c."consent_status" IN ('granted', 'refused');
