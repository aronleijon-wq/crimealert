import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BACKUP_TABLES } from '../../supabase/functions/backup-export/tables';

describe('the weekly backup', () => {
  it('copies every table there is, but the signing token', () => {
    const types = readFileSync('src/integrations/supabase/types.ts', 'utf8');
    const tables = types.slice(types.indexOf('Tables: {'), types.indexOf('Views: {'));
    const names = [...tables.matchAll(/\n {6}(\w+): \{\n {8}Row: \{/g)].map((m) => m[1]).filter((n) => n !== 'apns_provider_token');
    expect(Object.keys(BACKUP_TABLES).sort()).toEqual(names.sort());
    expect(BACKUP_TABLES).not.toHaveProperty('apns_provider_token');
    for (const order of Object.values(BACKUP_TABLES)) expect(order.length).toBeGreaterThan(0);
  });
});
