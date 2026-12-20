using Irb.Core.Application.Common.Paging;
using Irb.Core.Contracts.Runs;
using Irb.Core.Domain.Runs;

namespace Irb.Core.Application.Repositories;

public interface ICleaningRunRepository
{
    Task<CleaningRun?> GetByIdAsync(Guid id, CancellationToken cancellationToken);

    Task<GridPage<CleaningRun>> GetGridAsync(RunGridRequest request, CancellationToken cancellationToken);

    Task AddAsync(CleaningRun run, CancellationToken cancellationToken);

    Task UpdateAsync(CleaningRun run, CancellationToken cancellationToken);

    Task SaveChangesAsync(CancellationToken cancellationToken);
}
