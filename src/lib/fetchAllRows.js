// Supabase (PostgREST) returns at most 1000 rows per request, so tables and views that can hold
// more are read page by page. `makeQuery` must build a fresh query each time, ordered by a unique
// key: without a total order, rows can repeat or go missing between pages.
export async function fetchAllRows(makeQuery, pageSize = 1000) {
  let rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await makeQuery().range(from, from + pageSize - 1);
    if (error) return { data: null, error };
    rows = rows.concat(data || []);
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}
