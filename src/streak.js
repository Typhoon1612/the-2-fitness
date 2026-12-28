import { addDays } from "./validate.js";

// Monday = 1 … Sunday = 7, matching weekly_schedule.
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

/*
  Counts active days backwards from today. Rest days and an unfinished today are skipped;
  the first missed workout day ends the streak.
*/
export function countStreak(activeDays, restWeekdays, today) {
  const active = new Set(activeDays);
  const first = [...active].sort()[0];
  let streak = 0;
  for (let date = today; first && date >= first; date = addDays(date, -1)) {
    if (active.has(date)) streak += 1;
    else if (date !== today && !restWeekdays.has(weekdayOf(date))) break;
  }
  return streak;
}
