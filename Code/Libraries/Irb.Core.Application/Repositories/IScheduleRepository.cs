using Irb.Core.Domain.Schedules;

namespace Irb.Core.Application.Repositories;

public interface IScheduleRepository
{
    Task<Schedule?> GetByIdAsync(Guid id, CancellationToken cancellationToken);

    Task<IReadOnlyList<Schedule>> GetByRobotIdAsync(Guid? robotId, CancellationToken cancellationToken);

    Task<IReadOnlyList<Schedule>> GetEnabledAsync(CancellationToken cancellationToken);

    Task AddAsync(Schedule schedule, CancellationToken cancellationToken);

    Task UpdateAsync(Schedule schedule, CancellationToken cancellationToken);

    Task DeleteAsync(Guid id, CancellationToken cancellationToken);

    Task SaveChangesAsync(CancellationToken cancellationToken);
}
