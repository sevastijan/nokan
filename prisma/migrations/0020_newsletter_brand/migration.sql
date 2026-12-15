-- Brand look of newsletter lists: logo above the mail card, accent colour for
-- headings and buttons, background colour. All optional; empty keeps the neutral look.
ALTER TABLE "newsletter_lists" ADD COLUMN "brand_logo_url" TEXT;
ALTER TABLE "newsletter_lists" ADD COLUMN "brand_color" TEXT;
ALTER TABLE "newsletter_lists" ADD COLUMN "brand_background" TEXT;
