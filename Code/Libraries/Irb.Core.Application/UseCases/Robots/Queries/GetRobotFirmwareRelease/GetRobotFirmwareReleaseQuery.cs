using FluentValidation;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;
using Mediator;

namespace Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmwareRelease;

public sealed record GetRobotFirmwareReleaseQuery(Guid RobotId) : IQuery<RobotFirmwareReleaseResponse>;

public sealed class GetRobotFirmwareReleaseValidator : AbstractValidator<GetRobotFirmwareReleaseQuery>
{
    public GetRobotFirmwareReleaseValidator()
    {
        RuleFor(x => x.RobotId).NotEmpty();
    }
}

public sealed class GetRobotFirmwareReleaseHandler(IRobotRepository repository, IFirmwareReleaseSource releases)
    : IQueryHandler<GetRobotFirmwareReleaseQuery, RobotFirmwareReleaseResponse>
{
    public async ValueTask<RobotFirmwareReleaseResponse> Handle(
        GetRobotFirmwareReleaseQuery query,
        CancellationToken cancellationToken)
    {
        var robot = await repository.GetByIdAsync(query.RobotId, cancellationToken)
            ?? throw new KeyNotFoundException($"Robot '{query.RobotId}' was not found.");

        var version = await releases.GetVersionAsync(cancellationToken);
        return new RobotFirmwareReleaseResponse(
            version,
            robot.FirmwareVersion,
            FirmwareRelease.IsNewer(version, robot.FirmwareVersion));
    }
}
