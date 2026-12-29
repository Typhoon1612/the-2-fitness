-- What was done on a day. Exercises are copied from a plan or an earlier day, then changed freely,
-- so editing a plan never rewrites a past workout. A day with no rows had no workout.
CREATE TABLE day_exercises (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  day      date NOT NULL,
  name     text NOT NULL,
  category text NOT NULL CHECK (category IN ('cardio', 'strength', 'core')),
  sets     text NOT NULL DEFAULT '',
  reps     text NOT NULL DEFAULT '',
  focus    text NOT NULL DEFAULT '',
  note     text NOT NULL DEFAULT '',
  position integer NOT NULL
);
CREATE INDEX day_exercises_day ON day_exercises (day);
