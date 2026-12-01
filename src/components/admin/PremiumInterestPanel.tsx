import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

type Untyped = { from: (table: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as Untyped;

/** How many have asked to hear when Premium opens ("Premium kommer snart", premium_interest) */
const PremiumInterestPanel = () => {
  const [count, setCount] = useState<number | null>(null);
  const [week, setWeek] = useState<number | null>(null);
  useEffect(() => {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    db.from('premium_interest').select('user_id', { count: 'exact', head: true })
      .then(({ count: n, error }: { count: number | null; error: unknown }) => setCount(error ? null : n ?? 0));
    db.from('premium_interest').select('user_id', { count: 'exact', head: true }).gte('created_at', since)
      .then(({ count: n, error }: { count: number | null; error: unknown }) => setWeek(error ? null : n ?? 0));
  }, []);
  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Sparkles className="h-6 w-6 text-[#bf5af2]" />
          <div className="min-w-0 flex-1">
            <CardTitle className="text-xl">Intresse för Premium</CardTitle>
            <CardDescription>Konton som har anmält intresse på prissidan eller i appen</CardDescription>
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold tabular-nums">{count ?? '–'}</p>
            <p className="text-xs text-muted-foreground">{week !== null ? `+${week} senaste veckan` : 'Kör migreringen först'}</p>
          </div>
        </div>
      </CardHeader>
    </Card>
  );
};

export default PremiumInterestPanel;
