/** Remove characters that have a special meaning inside a Supabase filter string. */
export function cleanQuery(q: string): string {
  return q.replace(/[,()*%\\"']/g, " ").replace(/\s+/g, " ").trim();
}

/**
 * Build the filter for "developments whose title or source contains the text,
 * or that belong to one of these stories".
 */
export function developmentSearchFilter(q: string, storyIds: string[]): string {
  const text = cleanQuery(q);
  const parts = [`title.ilike.*${text}*`, `source_name.ilike.*${text}*`];
  if (storyIds.length) parts.push(`story_id.in.(${storyIds.join(",")})`);
  return parts.join(",");
}
