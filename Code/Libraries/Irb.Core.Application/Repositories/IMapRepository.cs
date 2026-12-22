using Irb.Core.Domain.Maps;

namespace Irb.Core.Application.Repositories;

public interface IMapRepository
{
    Task<Map?> GetByIdAsync(Guid id, CancellationToken cancellationToken);

    Task<IReadOnlyList<Map>> GetByRobotIdAsync(Guid? robotId, CancellationToken cancellationToken);

    Task AddAsync(Map map, CancellationToken cancellationToken);

    Task UpdateAsync(Map map, CancellationToken cancellationToken);

    Task DeleteAsync(Guid id, CancellationToken cancellationToken);

    Task SaveChangesAsync(CancellationToken cancellationToken);
}
