---
name: irb-architecture
description: Use when adding or modifying backend endpoints, Mediator v3 commands/queries, handlers, FluentValidation validators, domain entities, contracts or repositories in IRobot.
---

# IRobot Backend Architecture Checklist

Reference implementation: the `Robots` module (`Documentation/Robots/README.md`).

1. **Domain (`Irb.Core.Domain`)**: private ctor, `static Register/Create`, `static Restore`, behavior methods enforcing invariants via `DomainException`, `public const int` limits.
2. **Contracts (`Irb.Core.Contracts`)**: `sealed record` request/response types, `RowVersion` as base64 `string`.
3. **Application (`Irb.Core.Application`)**:
   - `UseCases/<Feature>/Commands|Queries/<UseCase>/` with `public sealed` command/query, validator (shape-only), and handler (`ValueTask<TResponse>`, pass `CancellationToken`).
   - Publish `INotification` via `IPublisher` after `SaveChangesAsync`.
   - Use `TimeProvider.GetUtcNow()` and `ICurrentUser` (never `DateTime.Now` or `HttpContext`).
4. **Infrastructure (`Irb.Core.Infrastructure`)**: `Db*` entity, `IEntityTypeConfiguration<Db*>`, `DbMapper`, `internal sealed` repository (`AsNoTracking` reads, `OriginalValue` for `RowVersion` concurrency).
5. **WebApi (`Irb.WebApi`)**: `sealed` controller injecting `ISender`, `[ApiVersion("1.0")]`, `[Route("api/v{version:apiVersion}/...")]`, SignalR notification forwarder in `Realtime/`.
6. **Tests**: domain tests, handler + validator unit tests, and one integration test per endpoint.
