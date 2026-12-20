using FluentValidation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Queries.GetRobotById;

public sealed record GetRobotByIdQuery(Guid Id) : IQuery<RobotResponse>;

public sealed class GetRobotByIdValidator : AbstractValidator<GetRobotByIdQuery>
{
    public GetRobotByIdValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class GetRobotByIdHandler(IRobotRepository repository)
    : IQueryHandler<GetRobotByIdQuery, RobotResponse>
{
    public async ValueTask<RobotResponse> Handle(GetRobotByIdQuery query, CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(query.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{query.Id}' was not found.");

        return robot.ToResponse();
    }
}
