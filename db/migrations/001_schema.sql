CREATE TABLE users (
  id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username      text NOT NULL UNIQUE CHECK (username = lower(username)),
  display_name  text NOT NULL,
  password_hash text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- Only a hash of the cookie's token is stored, so a leaked table cannot be used to log in.
CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  mime_type  text NOT NULL,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

/* ---------- Workout ---------- */

CREATE TABLE plans (
  id       integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  name     text NOT NULL,
  label    text NOT NULL DEFAULT '',
  summary  text NOT NULL DEFAULT '',
  minutes  text NOT NULL DEFAULT '',
  guidance text NOT NULL DEFAULT '',
  position integer NOT NULL
);

-- Deleting sets archived_at instead of removing the row, so past workouts still count.
CREATE TABLE exercises (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  plan_id     integer NOT NULL REFERENCES plans ON DELETE CASCADE,
  name        text NOT NULL,
  category    text NOT NULL CHECK (category IN ('cardio', 'strength', 'core')),
  sets        text NOT NULL DEFAULT '',
  reps        text NOT NULL DEFAULT '',
  focus       text NOT NULL DEFAULT '',
  note        text NOT NULL DEFAULT '',
  position    integer NOT NULL,
  archived_at timestamptz
);

CREATE TABLE exercise_logs (
  user_id     integer NOT NULL REFERENCES users ON DELETE CASCADE,
  exercise_id integer NOT NULL REFERENCES exercises ON DELETE CASCADE,
  day         date NOT NULL,
  PRIMARY KEY (user_id, day, exercise_id)
);

CREATE TABLE weekly_schedule (
  weekday  integer PRIMARY KEY CHECK (weekday BETWEEN 1 AND 7), -- 1 = Monday
  activity text NOT NULL,
  is_rest  boolean NOT NULL DEFAULT false
);

-- For days whose activity is not in a plan, such as yoga.
CREATE TABLE checkins (
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  day     date NOT NULL,
  PRIMARY KEY (user_id, day)
);

CREATE TABLE site_texts (
  key  text PRIMARY KEY,
  body text NOT NULL
);

-- A day counts as active after one ticked exercise or a check-in.
CREATE VIEW active_days AS
  SELECT user_id, day FROM exercise_logs
  UNION
  SELECT user_id, day FROM checkins;

/* ---------- Meals ---------- */

CREATE TABLE meals (
  id          integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slot        text NOT NULL CHECK (slot IN ('breakfast', 'lunch', 'dinner', 'snack')),
  name        text NOT NULL,
  portion     text NOT NULL DEFAULT '',
  calories    integer NOT NULL CHECK (calories >= 0),
  protein     integer NOT NULL CHECK (protein >= 0),
  photo_id    uuid REFERENCES photos ON DELETE SET NULL,
  only_on     date, -- NULL = every day
  position    integer NOT NULL,
  archived_at timestamptz
);

-- Calories and protein are copied in when ticked, so editing a meal later does not rewrite history.
CREATE TABLE meal_logs (
  user_id  integer NOT NULL REFERENCES users ON DELETE CASCADE,
  meal_id  integer NOT NULL REFERENCES meals ON DELETE CASCADE,
  day      date NOT NULL,
  calories integer NOT NULL,
  protein  integer NOT NULL,
  PRIMARY KEY (user_id, day, meal_id)
);

/* ---------- Posts ---------- */

CREATE TABLE posts (
  id           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id      integer NOT NULL REFERENCES users ON DELETE CASCADE,
  caption      text NOT NULL DEFAULT '',
  photo_id     uuid REFERENCES photos ON DELETE SET NULL,
  workout_note text NOT NULL DEFAULT '',
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE post_likes (
  post_id integer NOT NULL REFERENCES posts ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users ON DELETE CASCADE,
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE post_comments (
  id         integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  post_id    integer NOT NULL REFERENCES posts ON DELETE CASCADE,
  user_id    integer NOT NULL REFERENCES users ON DELETE CASCADE,
  body       text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_comments_post_id ON post_comments (post_id);

/* ---------- Challenges ---------- */

CREATE TABLE challenges (
  id        integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title     text NOT NULL,
  metric    text NOT NULL CHECK (metric IN ('active_days', 'exercises', 'meals')),
  target    integer NOT NULL CHECK (target > 0),
  starts_on date NOT NULL,
  ends_on   date NOT NULL,
  CHECK (ends_on >= starts_on)
);
