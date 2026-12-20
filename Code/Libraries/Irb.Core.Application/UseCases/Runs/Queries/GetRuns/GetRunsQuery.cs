using FluentValidation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Common;
using Irb.Core.Contracts.Runs;
using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Queries.GetRuns;

public sealed record GetRunsQuery(RunGridRequest Request) : IQuery<PagedResult<CleaningRunSummaryResponse>>;

public sealed class GetRunsValidator : AbstractValidator<GetRunsQuery>
{
    public GetRunsValidator()
    {
        RuleFor(x => x.Request.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.Request.PageSize).InclusiveBetween(1, 100);
    }
}

public sealed class GetRunsHandler(ICleaningRunRepository repository)
    : IQueryHandler<GetRunsQuery, PagedResult<CleaningRunSummaryResponse>>
{
    public async ValueTask<PagedResult<CleaningRunSummaryResponse>> Handle(
        GetRunsQuery query,
        CancellationToken cancellationToken)
    {
        var page = await repository.GetGridAsync(query.Request, cancellationToken);
        return new PagedResult<CleaningRunSummaryResponse>(
            page.Items.Select(r => r.ToSummary()).ToList(),
            page.TotalCount,
            query.Request.Page,
            query.Request.PageSize);
    }
}
