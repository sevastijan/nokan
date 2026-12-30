-- A ready HTML design of the automatic e-mail, used instead of the built-in card layout
ALTER TABLE "lead_scenarios" ADD COLUMN "mail_html" TEXT;

-- The HTML as filled in for one lead: a repeated attempt must carry the same content
ALTER TABLE "lead_messages" ADD COLUMN "body_html" TEXT;
