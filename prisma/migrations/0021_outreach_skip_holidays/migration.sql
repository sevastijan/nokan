-- Campaigns skip Polish public holidays by default (NG-111). Existing campaigns
-- get the default too, so nothing goes out on 1 and 6 January.
ALTER TABLE "outreach_sequences" ADD COLUMN "skip_holidays" BOOLEAN NOT NULL DEFAULT true;
