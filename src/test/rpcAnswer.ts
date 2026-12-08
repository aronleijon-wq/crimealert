/**
 * What supabase.rpc gives in tests: the answer, which can also be ordered and fetched a page at a
 * time like the real one (reportedRpcAll).
 */
export function rpcAnswer<T>(answer: { data: T | null; error: { message: string } | null }) {
  const builder = Object.assign(Promise.resolve(answer), {
    order: () => builder,
    range: (from: number, to: number) =>
      Promise.resolve(Array.isArray(answer.data) ? { ...answer, data: answer.data.slice(from, to + 1) } : answer),
  });
  return builder;
}
