using FluentValidation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Runs;
using Mediator;

namespace Irb.Core.Application.UseCases.Runs.Queries.GetRunById;

public sealed record GetRunByIdQuery(Guid Id) : IQuery<CleaningRunDetailResponse>;

public sealed class GetRunByIdValidator : AbstractValidator<GetRunByIdQuery>
{
    public GetRunByIdValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class GetRunByIdHandler(ICleaningRunRepository repository)
    : IQueryHandler<GetRunByIdQuery, CleaningRunDetailResponse>
{
    public async ValueTask<CleaningRunDetailResponse> Handle(GetRunByIdQuery query, CancellationToken cancellationToken)
    {
        var run = await repository.GetByIdAsync(query.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Cleaning run '{query.Id}' was not found.");

        return run.ToDetail();
    }
}
