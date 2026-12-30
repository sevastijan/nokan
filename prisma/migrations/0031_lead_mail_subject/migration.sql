-- Subject and sign-off of the FrostBase lead mail that hold all year; edited texts stay
UPDATE "lead_scenarios" SET
  "mail_subject" = replace("mail_subject", 'FrostBase: demo i spotkanie po Nowym Roku', 'FrostBase: demo i spotkanie online'),
  "mail_body" = replace("mail_body", 'Dobrego Nowego Roku', 'Pozdrawiam'),
  "mail_html" = regexp_replace(replace("mail_html", 'Dobrego Nowego Roku', 'Pozdrawiam'), '<title>[^<]*</title>', '<title>FrostBase: demo i spotkanie online</title>')
WHERE "source_prefix" = 'Reklama na Facebooku - FrostBase';
