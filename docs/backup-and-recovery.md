# Backup & Recovery

- **PostgreSQL Backups:** Schedule `pg_dump -Fc` against the `kottravai_pgdata` database to encrypted off-host storage.
- **Restore Verification:** Periodically restore dumps into an isolated staging database and run `GET /api/v1/ready`.
- **Data Integrity:** Business records use `onDelete: Restrict` and `AuditLog` is append-only.
