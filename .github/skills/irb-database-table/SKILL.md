---
name: irb-database-table
description: Use when adding or modifying SQL tables, columns, indexes, foreign keys, Seed.sql or EF configurations in IRobot.
---

# IRobot Database Table Checklist

1. Create `Code/Database/Irb.Database/dbo/Tables/<Table>.sql` (singular name, `UNIQUEIDENTIFIER` PK `PK_<Table>`, audit columns `CreatedAt`/`CreatedBy`/`ModifiedAt`/`ModifiedBy`, `[RowVersion] ROWVERSION`, `GO` between statements).
2. Register `<Build Include="dbo\Tables\<Table>.sql" />` in `Irb.Database.sqlproj`.
3. Add `dbo/Tables/<Table>.sql` in dependency order (parents before children) in `Code/Database/Scripts_Core.txt` (before `dbo/Tables/Quartz.sql`).
4. Keep `Seed/Seed.sql` idempotent (`MERGE ... WHEN NOT MATCHED BY TARGET` with fixed GUIDs).
5. Add `Db<Entity>`, `Db<Entity>Configuration`, `<Entity>DbMapper` and `DbSet` in `Irb.Core.Infrastructure`.
6. Update `SqlServerContainer.ResetAsync` (children before parents) in `Irb.Core.IntegrationTests`.
