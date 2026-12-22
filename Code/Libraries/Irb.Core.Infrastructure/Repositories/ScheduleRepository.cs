using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Repositories;
using Irb.Core.Domain.Schedules;
using Irb.Core.Infrastructure.Persistence;
using Irb.Core.Infrastructure.Persistence.Mappers;
using Microsoft.EntityFrameworkCore;

namespace Irb.Core.Infrastructure.Repositories;

internal sealed class ScheduleRepository(IRobotDbContext context) : IScheduleRepository
{
    public async Task<Schedule?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.Schedules
            .AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

        return row is null ? null : ScheduleDbMapper.ToDomain(row);
    }

    public async Task<IReadOnlyList<Schedule>> GetByRobotIdAsync(Guid? robotId, CancellationToken cancellationToken)
    {
        var query = context.Schedules.AsNoTracking();
        if (robotId is not null)
        {
            query = query.Where(x => x.RobotId == robotId.Value);
        }

        var rows = await query.OrderBy(x => x.TimeOfDay).ThenBy(x => x.Name).ToListAsync(cancellationToken);
        return rows.Select(ScheduleDbMapper.ToDomain).ToList();
    }

    public async Task<IReadOnlyList<Schedule>> GetEnabledAsync(CancellationToken cancellationToken)
    {
        var rows = await context.Schedules
            .AsNoTracking()
            .Where(x => x.Enabled)
            .ToListAsync(cancellationToken);

        return rows.Select(ScheduleDbMapper.ToDomain).ToList();
    }

    public async Task AddAsync(Schedule schedule, CancellationToken cancellationToken)
    {
        await context.Schedules.AddAsync(ScheduleDbMapper.ToDb(schedule), cancellationToken);
    }

    public async Task UpdateAsync(Schedule schedule, CancellationToken cancellationToken)
    {
        var row = await context.Schedules.SingleOrDefaultAsync(x => x.Id == schedule.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Schedule '{schedule.Id}' was not found.");

        ScheduleDbMapper.CopyChangesTo(schedule, row);
        context.Entry(row).Property(x => x.RowVersion).OriginalValue = schedule.RowVersion;
    }

    public async Task DeleteAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.Schedules.SingleOrDefaultAsync(x => x.Id == id, cancellationToken);
        if (row is not null)
        {
            context.Schedules.Remove(row);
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
            throw new ConcurrencyException($"The schedule was changed by another request: {exception.Message}");
        }
    }
}
