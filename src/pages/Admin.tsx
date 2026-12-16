import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { getErrorMessage } from "@/lib/errors";
import { Navigate } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, Loader2, Mail, ShieldAlert, Users } from "lucide-react";
import { toast } from "sonner";
import DashboardPanel from "@/components/admin/DashboardPanel";
import DailyStatsPanel from "@/components/admin/DailyStatsPanel";
import FeedbackPanel from "@/components/admin/FeedbackPanel";
import HealthPanel from "@/components/admin/HealthPanel";
import EventViewsPanel from "@/components/admin/EventViewsPanel";
import ModerationPanel from "@/components/admin/ModerationPanel";
import PendingReports from "@/components/admin/PendingReports";
import UsersPanel from "@/components/admin/UsersPanel";
import PremiumInterestPanel from "@/components/admin/PremiumInterestPanel";
import ReportedCrimesPanel from "@/components/admin/ReportedCrimesPanel";
import PanelBoundary from "@/components/admin/PanelBoundary";

export default function Admin() {
  const { user, session, loading: authLoading } = useAuth();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [users, setUsers] = useState<{ email: string; created_at: string }[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [csv, setCsv] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [fetched, setFetched] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  /** Which list is shown: everyone, or only accounts without Pro (admin-export-users, filter "no_pro") */
  const [list, setList] = useState<"all" | "no_pro">("all");

  useEffect(() => {
    if (authLoading) return;
    if (!user) { setIsAdmin(false); return; }
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("role", "admin")
      .maybeSingle()
      .then(({ data }) => setIsAdmin(!!data));
  }, [user, authLoading]);

  if (authLoading || isAdmin === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user || !isAdmin) {
    return <Navigate to="/" replace />;
  }

  const fetchUsers = async (which: "all" | "no_pro" = "all") => {
    setLoading(true);
    try {
      const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-export-users`;
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
          apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
        },
        body: JSON.stringify(which === "no_pro" ? { filter: "no_pro" } : {}),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Kunde inte hämta användare");
      }

      const data = await res.json();
      setUsers(data.users);
      setTotal(data.total);
      setCsv(data.csv);
      setList(which);
      setFetched(true);
    } catch (err) {
      toast.error(getErrorMessage(err) || "Något gick fel");
    } finally {
      setLoading(false);
    }
  };

  // Every account onto the newsletter list in Resend (newsletter-backfill), a minute at a time
  const syncNewsletter = async () => {
    setSyncing(true);
    try {
      let left = Infinity;
      let added = 0;
      while (left > 0) {
        const { data, error } = await supabase.functions.invoke<{ added: number; exists: number; failed: number; remaining: number; total: number; error?: string }>('newsletter-backfill', { body: {} });
        if (error || !data || data.error) throw new Error(data?.error || 'Kunde inte synka med Resend');
        added += data.added + data.exists;
        // Nothing went through this round: stop instead of trying forever
        if (data.remaining > 0 && data.added + data.exists === 0) throw new Error(`${data.failed} gick inte att lägga till. Kontrollera nyckeln i Resend.`);
        left = data.remaining;
        setSyncNote(left > 0 ? `${added} tillagda, ${left} kvar…` : `Klart: ${data.total} kontakter i Resend.`);
      }
      toast.success('Alla användare finns nu i Resend');
    } catch (err) {
      toast.error(getErrorMessage(err) || 'Något gick fel');
    } finally {
      setSyncing(false);
    }
  };

  const downloadCsv = () => {
    if (!csv) return;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${list === "no_pro" ? "users-utan-pro" : "users"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("CSV-fil nedladdad");
  };

  return (
    <div className="min-h-screen flex flex-col bg-background">
      <Header />
      <main className="flex-1 container mx-auto px-4 py-8 max-w-5xl space-y-6">
        <PanelBoundary name="Översikten"><DashboardPanel /></PanelBoundary>
        <PanelBoundary name="Användare och rapporter"><UsersPanel /></PanelBoundary>
        <PanelBoundary name="Statistiken per dag"><DailyStatsPanel /></PanelBoundary>
        <PanelBoundary name="Mest lästa händelser"><EventViewsPanel /></PanelBoundary>
        <PanelBoundary name="Intresse för Premium"><PremiumInterestPanel /></PanelBoundary>
        <PanelBoundary name="Brottslistorna"><ReportedCrimesPanel /></PanelBoundary>
        <PanelBoundary name="Feedback"><FeedbackPanel /></PanelBoundary>
        <PanelBoundary name="Rapporter att granska"><PendingReports /></PanelBoundary>
        <PanelBoundary name="Moderering"><ModerationPanel /></PanelBoundary>
        <PanelBoundary name="Hälsan"><HealthPanel /></PanelBoundary>
        <Card>
          <CardHeader>
            <div className="flex items-center gap-3">
              <ShieldAlert className="h-6 w-6 text-destructive" />
              <div>
                <CardTitle className="text-xl">Admin – Användarexport</CardTitle>
                <CardDescription>Ladda ner alla registrerade e-postadresser som CSV, eller bara de som inte har Pro</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex flex-wrap gap-3 items-center">
              <Button onClick={() => fetchUsers("all")} disabled={loading}>
                {loading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Users className="h-4 w-4 mr-2" />}
                {fetched && list === "all" ? "Uppdatera" : "Hämta användare"}
              </Button>
              <Button variant="outline" onClick={() => fetchUsers("no_pro")} disabled={loading}>
                <Users className="h-4 w-4 mr-2" />
                Hämta användare utan Pro
              </Button>
              <Button variant="outline" onClick={syncNewsletter} disabled={syncing}>
                {syncing ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Mail className="h-4 w-4 mr-2" />}
                Lägg in alla i Resend
              </Button>
              {syncNote && <span className="text-sm text-muted-foreground">{syncNote}</span>}
              {fetched && (
                <Button variant="outline" onClick={downloadCsv}>
                  <Download className="h-4 w-4 mr-2" />
                  Ladda ner CSV{list === "no_pro" ? " utan Pro" : ""} ({total} st)
                </Button>
              )}
            </div>

            {fetched && (
              <div className="rounded-md border max-h-[400px] overflow-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>#</TableHead>
                      <TableHead>E-post</TableHead>
                      <TableHead>Registrerad</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((u, i) => (
                      <TableRow key={u.email}>
                        <TableCell className="text-muted-foreground">{i + 1}</TableCell>
                        <TableCell className="font-mono text-sm">{u.email}</TableCell>
                        <TableCell className="text-muted-foreground text-sm">
                          {new Date(u.created_at).toLocaleDateString("sv-SE")}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </main>
      <Footer />
    </div>
  );
}
