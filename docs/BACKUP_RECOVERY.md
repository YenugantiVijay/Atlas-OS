# Encrypted Atlas OS backups

`scripts/backup.mjs` exports a consistent PostgreSQL custom archive for an explicitly selected Supabase project. It encrypts `pg_dump` stdout directly with AES-256-GCM; it does not write a plaintext production archive. The key is a separate 32-byte local file. An existing archive directory is never overwritten.

## Create and verify

Install a PostgreSQL client compatible with the remote server, authenticate the Supabase CLI, and set `SUPABASE_CLI` to the executable if it is not on PATH. `PG_DUMP` can specify the native pg_dump executable.

```text
node scripts/backup.mjs create <project-ref> <absolute-new-archive-directory> <absolute-key-file>
node scripts/backup.mjs verify <archive-directory>/manifest.json <key-file>
```

For an IPv4 session pooler, set `ATLAS_BACKUP_POOLER_URL_FILE` to a CLI-generated pooler URL file from a separately linked workspace for the same project. The exporter validates the project suffix, Supabase pooler host and session port 5432. Never use a transaction pooler for backup or guess another project's target. Never print or commit generated connection credentials.

## Archive custody

Keep keys outside the archive directory and keep an independent secured copy of the key. Anyone with both the archive and key can read the records. Losing the key loses access to the archive. Local copies do not protect against computer/disk loss; off-site storage was deliberately not configured because the user selected local preparation.

A successful archive has `manifest.json` and verified encrypted files. A failed export without a manifest is not a backup. Copy integrity checks and decryption are necessary, but only a successful restore into a compatible isolated Supabase environment establishes recoverability. Never rehearse by overwriting production.

The archive does not contain Storage API object bytes, external secrets, provider configuration, global role definitions or role passwords. Provision compatible Supabase roles/extensions before restoring. Archive the deployed migrations and application revision alongside it. Retain records according to the actual business/legal schedule; do not treat the provider's short backup window as statutory record retention.

## Verification in this repository

`node --test scripts/backup.test.mjs` checks encryption, authentication/checksums, wrong-key and corruption rejection, process-stream export and shell-assignment parsing without evaluation. The database acceptance suite separately restores the entire synthetic database and compares every application/auth/storage table by count and checksum, then tests MFA on the restored owner console.

## Production status on 29 November 2026

The provider reported no available backup list entries and PITR disabled. Initial short export attempts failed; the final longer, project-validated session-pooler export completed. Its encrypted archive and manifest are stored locally in C:/Users/VIJAY/Documents/Codex/2026-11-26/ch/outputs/atlas-backup-20261129-v6/. Decryption and source checksums passed. No full production-archive restore has been performed; the 101-table disposable synthetic restore is separate evidence.

The backup key is stored outside the archive folder. Initial inspection found inherited Everyone/Users read rules. After automatic review blocked the initial ACL replacement, the user explicitly approved a restricted ACL retaining their account, SYSTEM and Administrators. The folder and key file now have only those three full-control grants, verified after applying the change. Decryption/checksums passed again with the protected key. The archive and key together are readable data; do not share them together. Keep a separate secured recovery copy before relying on this machine as the only key holder.

Exports default to a ten-minute deadline; ATLAS_BACKUP_TIMEOUT_MS can select 1,000 to 3,600,000 milliseconds. A failed/incomplete directory without a valid manifest is not a backup. No paid provider recovery or external storage was enabled in this run.
