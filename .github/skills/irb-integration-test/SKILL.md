---
name: irb-integration-test
description: Use when writing backend integration tests in Irb.Core.IntegrationTests (Testcontainers SQL Server, WebApplicationFactory).
---

# IRobot Integration Test Checklist

- Reuse `SqlServerContainer` and `IRobotApiFactory` (`Jobs:Enabled=false` by default).
- Reset tables in `[TestInitialize]` via `SqlServerContainer.ResetAsync`.
- Arrange via HTTP endpoints; pass `JsonStringEnumConverter` in test `JsonSerializerOptions`.
- Always pass `TestContext.CancellationToken`. Cover 200/201/204, 400, 404 and 409 paths.
