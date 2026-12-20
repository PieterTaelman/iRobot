using FluentValidation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Common;
using Irb.Core.Contracts.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Queries.GetRobots;

public sealed record GetRobotsQuery(RobotGridRequest Request) : IQuery<PagedResult<RobotResponse>>;

public sealed class GetRobotsValidator : AbstractValidator<GetRobotsQuery>
{
    public GetRobotsValidator()
    {
        RuleFor(x => x.Request).NotNull();
        RuleFor(x => x.Request.Page).GreaterThanOrEqualTo(1);
        RuleFor(x => x.Request.PageSize).InclusiveBetween(1, 100);
        RuleFor(x => x.Request.Search).MaximumLength(100).When(x => x.Request.Search is not null);
    }
}

public sealed class GetRobotsHandler(IRobotRepository repository)
    : IQueryHandler<GetRobotsQuery, PagedResult<RobotResponse>>
{
    public async ValueTask<PagedResult<RobotResponse>> Handle(
        GetRobotsQuery query,
        CancellationToken cancellationToken)
    {
        var page = await repository.GetGridAsync(query.Request, cancellationToken);
        var items = page.Items.Select(robot => robot.ToResponse()).ToList();

        return new PagedResult<RobotResponse>(items, page.TotalCount, query.Request.Page, query.Request.PageSize);
    }
}
