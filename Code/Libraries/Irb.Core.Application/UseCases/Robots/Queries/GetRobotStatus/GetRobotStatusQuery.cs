using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Remote;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Queries.GetRobotStatus;

public sealed record GetRobotStatusQuery(Guid RobotId) : IQuery<RobotStatusResponse>;

public sealed class GetRobotStatusValidator : AbstractValidator<GetRobotStatusQuery>
{
    public GetRobotStatusValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class GetRobotStatusHandler(
    IRobotRepository robotRepository,
    IRobotStateCache stateCache)
    : IQueryHandler<GetRobotStatusQuery, RobotStatusResponse>
{
    public async ValueTask<RobotStatusResponse> Handle(GetRobotStatusQuery query, CancellationToken cancellationToken)
    {
        _ = await robotRepository.GetByIdAsync(query.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{query.RobotId}' was not found.");

        return stateCache.GetStatus(query.RobotId);
    }
}
