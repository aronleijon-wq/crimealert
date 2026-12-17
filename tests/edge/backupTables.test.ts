import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_TABLES } from '../../supabase/functions/backup-export/tables';

// A signing token, and the day's secret and hashes that count visitors (deleted each night)
// The Värmekarta's month sums are made again from the reported crimes, so a copy adds nothing
const NOT_COPIED = ['apns_provider_token', 'visitor_salts', 'visitor_hashes', 'heatmap_month_sums'];

describe('the weekly backup', () => {
  it('copies every table there is, but the signing token, the visitor secrets and the heat map cache', () => {
    const types = readFileSync('src/integrations/supabase/types.ts', 'utf8');
    const tables = types.slice(types.indexOf('Tables: {'), types.indexOf('Views: {'));
    const names = [...tables.matchAll(/\n {6}(\w+): \{\n {8}Row: \{/g)].map((m) => m[1]).filter((n) => !NOT_COPIED.includes(n));
    expect(Object.keys(BACKUP_TABLES).sort()).toEqual(names.sort());
    for (const name of NOT_COPIED) expect(BACKUP_TABLES).not.toHaveProperty(name);
    for (const order of Object.values(BACKUP_TABLES)) expect(order.length).toBeGreaterThan(0);
  });
});
