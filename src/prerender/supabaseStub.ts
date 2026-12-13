// Stands in for the Supabase client when the build writes the finished pages (vite.config,
// prerenderPages): those pages only need text, and the real client wants a browser.
export const supabase = {} as never;
