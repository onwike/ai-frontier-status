-- How many emails of a class may go out in a day.
CREATE TABLE email_budgets (
  class TEXT PRIMARY KEY,
  daily INTEGER NOT NULL
) STRICT;
