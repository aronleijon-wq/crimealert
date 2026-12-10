# Backup av databasen

Varje söndag natt kopierar GitHub hela databasen (alla tabeller och alla konton), krypterar kopian och sparar den i 90 dagar. Körningen heter **Backup** under fliken Actions på GitHub (`.github/workflows/backup.yml`).

## Det här behövs (en gång)

Under **Settings → Secrets and variables → Actions → New repository secret** på GitHub:

| Namn | Värde |
|---|---|
| `DATABASE_URL` | Databasens anslutningsadress (Postgres connection string), från Lovable. Börjar med `postgresql://`. Ta **Session pooler**-adressen (värden slutar på `pooler.supabase.com`, port 5432), inte den direkta `db.….supabase.co`: GitHub når inte den. |
| `BACKUP_PASSPHRASE` | Ett långt lösenord du hittar på själv, minst 16 tecken. **Spara det i din lösenordshanterare.** Utan det går kopiorna inte att öppna. |

Klistra aldrig in de här i en chatt.

Testa direkt: **Actions → Backup → Run workflow**. Efter några minuter ska körningen vara grön och ha en fil under *Artifacts*.

## Hämta en kopia

**Actions → Backup →** välj en körning **→ Artifacts → crimealert-backup**. Du får en zip med `crimealert-ÅÅÅÅ-MM-DD.dump.gpg`.

## Återställa (om något hänt)

Gör det med hjälp av Claude eller en utvecklare. Stegen:

1. Packa upp zip-filen.
2. Öppna kopian med lösenordet:
   `gpg --decrypt crimealert-ÅÅÅÅ-MM-DD.dump.gpg > crimealert.dump`
3. Läs in den i en ny, tom databas:
   `pg_restore --no-owner --no-privileges --dbname "<ny DATABASE_URL>" crimealert.dump`

Kopian innehåller tabellerna i `public` (händelser, kommentarer, rapporter, inställningar, Pro-status med mera) och `auth` (konton). Filer i lagringen (bilder i rapporter) och nycklar ingår inte.
