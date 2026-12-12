import { Router } from "express";
import { requireAuth } from "../middleware/auth.js";

const r = Router();
r.use(requireAuth);

function indiaDate() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

r.get("/overview", async (req, res, next) => {
  try {
    const today = indiaDate();
    const db = req.supabase!;
    const [entries, progress, tests, streak] = await Promise.all([
      db.from("user_timetable_entries")
        .select("id,title,start_time,status,slot,entry_date")
        .eq("user_id", req.user!.id)
        .eq("entry_date", today)
        .order("start_time", { ascending: true }),
      db.from("topic_progress")
        .select("status,first_pass_done")
        .eq("user_id", req.user!.id),
      db.from("test_schedules")
        .select("id,label,test_date,kind")
        .gte("test_date", today)
        .order("test_date", { ascending: true })
        .limit(5),
      db.from("study_streaks")
        .select("current_streak,best_streak")
        .eq("user_id", req.user!.id)
        .maybeSingle(),
    ]);

    const failed = [entries, progress, tests, streak].find((x) => x.error);
    if (failed?.error) {
      return res.status(400).json({
        error: { code: "DASHBOARD_QUERY_FAILED", message: failed.error.message },
      });
    }

    res.json({
      data: {
        today,
        todayEntries: entries.data ?? [],
        topicProgress: progress.data ?? [],
        upcomingTests: tests.data ?? [],
        streak: streak.data ?? { current_streak: 0, best_streak: 0 },
      },
    });
  } catch (error) {
    next(error);
  }
});

export default r;
