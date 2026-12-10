# Backup av databasen

Varje söndag natt hämtar GitHub alla tabeller och alla konton, krypterar kopian och sparar den i 90 dagar. Körningen heter **Backup** under fliken Actions på GitHub (`.github/workflows/backup.yml`).

Lovable Cloud har ingen extern anslutningsadress till databasen. Därför lämnar funktionen `backup-export` ut raderna, sida för sida, men bara till den som har den hemliga nyckeln `BACKUP_TOKEN`.

## Det här behövs (en gång)

1. **Hitta på en nyckel**, minst 24 tecken, till exempel från din lösenordshanterare. Samma nyckel ska in på två ställen:
   - **Lovable:** lägg in den som hemlighet (secret) med namnet `BACKUP_TOKEN`.
   - **GitHub:** under **Settings → Secrets and variables → Actions → New repository secret**, med namnet `BACKUP_TOKEN`.
2. **Hitta på ett lösenord för kopiorna**, minst 16 tecken, och lägg det på GitHub som `BACKUP_PASSPHRASE`. **Spara det i din lösenordshanterare.** Utan det går kopiorna aldrig att öppna.
3. **Deploya** funktionen `backup-export` i Lovable.

Klistra aldrig in nyckeln eller lösenordet i en chatt.

Testa direkt: **Actions → Backup → Run workflow**. Efter några minuter ska körningen vara grön, med antal rader per tabell i loggen och en fil under *Artifacts*.

## Hämta en kopia

**Actions → Backup →** välj en körning **→ Artifacts → crimealert-backup**. Du får en zip med `crimealert-ÅÅÅÅ-MM-DD.tar.gz.gpg`.

## Återställa (om något hänt)

Gör det med hjälp av Claude eller en utvecklare.

1. Packa upp zip-filen och öppna kopian med lösenordet:
   `gpg --decrypt crimealert-ÅÅÅÅ-MM-DD.tar.gz.gpg | tar -xz`
2. Mappen `backup/` har en fil per tabell (`<tabell>.jsonl`, en rad per rad i tabellen) och `auth_users.jsonl` med kontona.
3. Tabellernas uppbyggnad finns i `supabase/migrations/`. Kör dem i en ny databas och läs sedan in raderna tabell för tabell.

Bilder i rapporter (lagringen) och hemliga nycklar ingår inte. Inte heller lösenord: användare får välja nytt lösenord efter en återställning.
