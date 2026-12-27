-- The emails get a class for test alarms.
CREATE TABLE new_sends (
  day TEXT NOT NULL,
  class TEXT NOT NULL CHECK (class IN ('alarm', 'catalog', 'log scan', 'held contact', 'contact', 'test alarm')),
  count INTEGER NOT NULL,
  PRIMARY KEY (day, class)
) STRICT;
INSERT INTO new_sends SELECT day, class, count FROM sends;
DROP TABLE sends;
ALTER TABLE new_sends RENAME TO sends;
