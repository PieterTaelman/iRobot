using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Common.Paging;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;
using Irb.Core.Infrastructure.Persistence;
using Irb.Core.Infrastructure.Persistence.Mappers;
using Microsoft.EntityFrameworkCore;

namespace Irb.Core.Infrastructure.Repositories;

internal sealed class RobotRepository(IRobotDbContext context) : IRobotRepository
{
    public async Task<Robot?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.Robots
            .AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

        return row is null ? null : RobotDbMapper.ToDomain(row);
    }

    public async Task<Robot?> GetByApiKeyHashAsync(string apiKeyHash, CancellationToken cancellationToken)
    {
        var row = await context.Robots
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.ApiKeyHash == apiKeyHash, cancellationToken);

        return row is null ? null : RobotDbMapper.ToDomain(row);
    }

    public async Task<GridPage<Robot>> GetGridAsync(RobotGridRequest request, CancellationToken cancellationToken)
    {
        var query = context.Robots.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(request.Search))
        {
            var term = request.Search.Trim();
            query = query.Where(x =>
                x.Name.Contains(term) ||
                (x.DirectHost != null && x.DirectHost.Contains(term)) ||
                (x.FirmwareVersion != null && x.FirmwareVersion.Contains(term)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        query = (request.SortBy, request.SortDescending) switch
        {
            (RobotSortField.LastSeenAt, false) => query.OrderBy(x => x.LastSeenAt).ThenBy(x => x.Name),
            (RobotSortField.LastSeenAt, true) => query.OrderByDescending(x => x.LastSeenAt).ThenBy(x => x.Name),
            (RobotSortField.CreatedAt, false) => query.OrderBy(x => x.CreatedAt).ThenBy(x => x.Name),
            (RobotSortField.CreatedAt, true) => query.OrderByDescending(x => x.CreatedAt).ThenBy(x => x.Name),
            (_, true) => query.OrderByDescending(x => x.Name),
            _ => query.OrderBy(x => x.Name),
        };

        var rows = await query
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        return new GridPage<Robot>(rows.Select(RobotDbMapper.ToDomain).ToList(), totalCount);
    }

    public Task<int> CountAsync(CancellationToken cancellationToken) =>
        context.Robots.AsNoTracking().CountAsync(cancellationToken);

    public async Task AddAsync(Robot robot, CancellationToken cancellationToken)
    {
        await context.Robots.AddAsync(RobotDbMapper.ToDb(robot), cancellationToken);
    }

    public async Task UpdateAsync(Robot robot, CancellationToken cancellationToken)
    {
        var row = await context.Robots.SingleOrDefaultAsync(x => x.Id == robot.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{robot.Id}' was not found.");

        RobotDbMapper.CopyChangesTo(robot, row);
        // Set OriginalValue so SQL Server rejects the UPDATE when another writer changed the row first.
        context.Entry(row).Property(x => x.RowVersion).OriginalValue = robot.RowVersion;
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.Robots.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (row is not null)
        {
            context.Robots.Remove(row);
        }
    }

    public async Task SaveChangesAsync(CancellationToken cancellationToken)
    {
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConcurrencyException(
                $"The robot was changed by another request: {exception.Message}");
        }
    }
}
