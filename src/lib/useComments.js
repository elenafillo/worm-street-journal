// ============================================================
// Comments — a story's thread, and the counts the broadsheet shows
// ============================================================
// Both read straight from PostgREST (supabase/comments.sql). Posting goes
// through /api/comment. Until comments.sql has run, both come back empty.

import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase.js";

/** Calls `fn` now and every `ms` while the tab is visible. */
function usePoll(fn, ms) {
  useEffect(() => {
    fn();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") fn();
    }, ms);
    return () => clearInterval(id);
  }, [fn, ms]);
}

/**
 * Map of article id → { count, last_author, last_body, last_at }. One small
 * query, so the wall screen can afford it.
 */
export function useCommentSummary(intervalMs = 10_000) {
  const [summary, setSummary] = useState(() => new Map());
  const load = useCallback(async () => {
    try {
      const rows = await supabase.query("comment_summary", { select: "*" });
      // Keep the last good map on a failed poll, as the articles do.
      if (Array.isArray(rows)) setSummary(new Map(rows.map((r) => [r.article_id, r])));
    } catch { /* keep what is on screen */ }
  }, []);
  usePoll(load, intervalMs);
  return summary;
}

/** One story's comments, oldest first. `refresh` after posting. */
export function useComments(articleId, intervalMs = 5000) {
  const [comments, setComments] = useState([]);
  const load = useCallback(async () => {
    if (!articleId) return;
    try {
      const rows = await supabase.query("comments", {
        select: "id,author_name,body,created_at",
        order: "created_at.asc",
        params: { article_id: `eq.${articleId}` },
      });
      if (Array.isArray(rows)) setComments(rows);
    } catch { /* keep what is on screen */ }
  }, [articleId]);
  usePoll(load, intervalMs);
  return { comments, refresh: load };
}
