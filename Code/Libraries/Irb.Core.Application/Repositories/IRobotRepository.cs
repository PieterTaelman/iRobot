using Irb.Core.Application.Common.Paging;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;

namespace Irb.Core.Application.Repositories;

public interface IRobotRepository
{
    Task<Robot?> GetByIdAsync(Guid id, CancellationToken cancellationToken);

    Task<Robot?> GetByApiKeyHashAsync(string apiKeyHash, CancellationToken cancellationToken);

    Task<GridPage<Robot>> GetGridAsync(RobotGridRequest request, CancellationToken cancellationToken);

    Task<int> CountAsync(CancellationToken cancellationToken);

    Task AddAsync(Robot robot, CancellationToken cancellationToken);

    Task UpdateAsync(Robot robot, CancellationToken cancellationToken);

    Task DeleteAsync(Guid id, CancellationToken cancellationToken);

    Task SaveChangesAsync(CancellationToken cancellationToken);
}
