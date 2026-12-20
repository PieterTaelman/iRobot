---
name: irb-background-job
description: Use when adding or changing Quartz.NET 4 scheduled background jobs in Irb.Core.Infrastructure.
---

# IRobot Background Job Checklist

- One `IJob` class per job (`public sealed`, `ValueTask Execute(IJobExecutionContext context, CancellationToken cancellationToken = default)`).
- Inject `ISender` and delegate real work to a Mediator command handler.
- Register in `JobScheduling.Jobs` with Quartz cron (seconds first, Belgian time `Europe/Brussels`, explicit misfire instruction).
- Quartz validates `dbo.QRTZ_*` tables at startup; keep `Code/Database/Irb.Database/dbo/Tables/Quartz.sql` synced with the Quartz package version.
