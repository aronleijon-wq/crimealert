-- A citizen report waiting for review ('pending') could be set back to 'open' by its own author,
-- through the old "Users can update own reports" rule, and so be shown without an admin's yes.
-- Nobody edits a report after sending it (the app has no such thing): only admins change reports
-- ("Admins can update reports", 20261130090000_report_review), and the server with its own key.
DROP POLICY IF EXISTS "Users can update own reports" ON public.community_reports;
