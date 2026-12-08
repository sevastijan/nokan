-- "Send as" alias of an outreach mailbox, used as the From address.
ALTER TABLE "outreach_mailboxes" ADD COLUMN "send_as" TEXT;
