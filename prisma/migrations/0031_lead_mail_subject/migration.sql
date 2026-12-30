-- Subject and sign-off of the FrostBase lead mail that hold all year; edited texts stay
UPDATE "lead_scenarios" SET
  "mail_subject" = replace("mail_subject", 'FrostBase: demo i spotkanie po Nowym Roku', 'FrostBase: demo i spotkanie online'),
  "mail_body" = replace("mail_body", 'Dobrego Nowego Roku', 'Pozdrawiam'),
  "mail_html" = replace(replace("mail_html", 'FrostBase: demo i spotkanie po Nowym Roku', 'FrostBase: demo i spotkanie online'), 'Dobrego Nowego Roku', 'Pozdrawiam')
WHERE "source_prefix" = 'Reklama na Facebooku - FrostBase';
