-- The original plan from data.js, loaded once. After this, the website is where it changes.

INSERT INTO plans (name, label, summary, minutes, guidance, position) VALUES
  ('Plan A', 'Main workout', 'Strength + cardio', '45–60', 'Start with manageable weights and prioritize technique. Rest around 60–120 seconds between strength sets. During Hollow Body Hold, keep the lower back gently pressed into the mat. Raise the legs higher or bend the knees if the back arches.', 1),
  ('Plan B', 'Lighter session', 'Cardio only', '30', 'Moderate intensity: you should be able to talk, but singing should be difficult. Adjust the incline and speed to your fitness level.', 2);

INSERT INTO exercises (plan_id, name, category, sets, reps, focus, note, position)
SELECT plans.id, e.name, e.category, e.sets, e.reps, e.focus, e.note, e.position
FROM plans JOIN (VALUES
  ('Plan A', 'Incline Treadmill', 'cardio', '', '30 min', 'Cardio · warm-up', 'Walk at a moderate, sustainable incline. Adjust speed and incline to your fitness level.', 1),
  ('Plan A', 'Goblet Squat', 'strength', '3', '10 reps', 'Thighs · glutes', 'Hold one dumbbell close to your chest. Keep your feet stable and knees tracking in line with your toes.', 2),
  ('Plan A', 'Deadlift', 'strength', '3', '10 reps', 'Glutes · hamstrings · back', 'Brace your trunk, hinge at the hips and keep the weight close to your body. Learn the technique with light weight first.', 3),
  ('Plan A', 'Lat Pulldown', 'strength', '2', '12 reps', 'Back · arms', 'Pull the bar toward your upper chest without leaning far backwards.', 4),
  ('Plan A', 'Seated Row', 'strength', '2', '12 reps', 'Mid-back', 'Pull toward your torso. Avoid shrugging your shoulders or swinging your body.', 5),
  ('Plan A', 'Hollow Body Hold', 'core', '2', '15 sec', 'Core · pelvic control', 'Brace your abs and keep your lower back gently pressed into the mat. Bend your knees or raise your legs if your back arches.', 6),
  ('Plan A', 'Plank', 'core', '2', '30 sec', 'Core stability', 'Keep your head, shoulders, hips and heels aligned. Brace your core and breathe normally.', 7),
  ('Plan B', 'Incline Treadmill', 'cardio', '', '30 min', 'Cardio', '', 1)
) AS e (plan, name, category, sets, reps, focus, note, position) ON plans.name = e.plan;

INSERT INTO weekly_schedule (weekday, activity, is_rest) VALUES
  (1, 'Cardio/Gym', false),
  (2, 'Rest/Replacement', true),
  (3, 'Yoga', false),
  (4, 'Rest/Replacement', true),
  (5, 'Rest/Replacement', true),
  (6, 'Cardio/Gym', false),
  (7, 'Cardio/Gym', false);

INSERT INTO site_texts (key, body) VALUES
  ('priorities', 'Keep the routine sustainable. Good technique and consistency matter more than rushing to increase weights.

For the first two weeks, use 2 sets for weighted movements if needed. Rest 60–120 seconds between sets. If the treadmill leaves your legs tired, rest before squats and deadlifts.

Core training can support pelvic control, but no single exercise guarantees correction of anterior pelvic tilt. Stop if you feel sharp pain, dizziness or unusual symptoms.');
