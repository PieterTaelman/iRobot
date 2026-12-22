using Irb.Core.Application.Common.Exceptions;
using Irb.Core.Application.Common.Paging;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Runs;
using Irb.Core.Domain.Runs;
using Irb.Core.Infrastructure.Persistence;
using Irb.Core.Infrastructure.Persistence.Mappers;
using Microsoft.EntityFrameworkCore;

namespace Irb.Core.Infrastructure.Repositories;

internal sealed class CleaningRunRepository(IRobotDbContext context) : ICleaningRunRepository
{
    public async Task<CleaningRun?> GetByIdAsync(Guid id, CancellationToken cancellationToken)
    {
        var row = await context.CleaningRuns
            .AsNoTracking()
            .SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

        return row is null ? null : CleaningRunDbMapper.ToDomain(row);
    }

    public async Task<GridPage<CleaningRun>> GetGridAsync(RunGridRequest request, CancellationToken cancellationToken)
    {
        var query = context.CleaningRuns.AsNoTracking();
        if (request.RobotId is not null)
        {
            query = query.Where(x => x.RobotId == request.RobotId.Value);
        }

        var total = await query.CountAsync(cancellationToken);
        var rows = await query
            .OrderByDescending(x => x.StartedAt)
            .Skip((request.Page - 1) * request.PageSize)
            .Take(request.PageSize)
            .ToListAsync(cancellationToken);

        return new GridPage<CleaningRun>(rows.Select(CleaningRunDbMapper.ToDomain).ToList(), total);
    }

    public async Task AddAsync(CleaningRun run, CancellationToken cancellationToken)
    {
        await context.CleaningRuns.AddAsync(CleaningRunDbMapper.ToDb(run), cancellationToken);
    }

    public async Task UpdateAsync(CleaningRun run, CancellationToken cancellationToken)
    {
        var row = await context.CleaningRuns.SingleOrDefaultAsync(x => x.Id == run.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Cleaning run '{run.Id}' was not found.");

        CleaningRunDbMapper.CopyChangesTo(run, row);
        context.Entry(row).Property(x => x.RowVersion).OriginalValue = run.RowVersion;
    }

    public async Task SaveChangesAsync(CancellationToken cancellationToken)
    {
        try
        {
            await context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException exception)
        {
            throw new ConcurrencyException($"The cleaning run was changed by another request: {exception.Message}");
        }
    }
}
