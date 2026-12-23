using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmware;

public sealed record GetRobotFirmwareQuery(Guid RobotId) : IQuery<RobotFirmwareResponse>;

public sealed class GetRobotFirmwareValidator : AbstractValidator<GetRobotFirmwareQuery>
{
    public GetRobotFirmwareValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class GetRobotFirmwareHandler(IRobotRepository repository, IRobotFirmwareClient firmwareClient)
    : IQueryHandler<GetRobotFirmwareQuery, RobotFirmwareResponse>
{
    public async ValueTask<RobotFirmwareResponse> Handle(
        GetRobotFirmwareQuery query,
        CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(query.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{query.RobotId}' was not found.");

        return await firmwareClient.GetFirmwareAsync(robot, cancellationToken);
    }
}
