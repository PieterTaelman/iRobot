using Asp.Versioning;
using Irb.Core.Application.UseCases.Remote.Commands.SeekDock;
using Irb.Core.Application.UseCases.Remote.Commands.SendDrive;
using Irb.Core.Application.UseCases.Remote.Commands.SendMapping;
using Irb.Core.Application.UseCases.Remote.Commands.SetSleepSettings;
using Irb.Core.Application.UseCases.Remote.Commands.SetTagScan;
using Irb.Core.Application.UseCases.Remote.Commands.StopRobot;
using Irb.Core.Contracts.Remote;
using Mediator;
using Microsoft.AspNetCore.Mvc;

namespace Irb.WebApi.Controllers;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/robots/{robotId:guid}/remote")]
[Produces("application/json")]
public sealed class RemoteController(ISender sender) : ControllerBase
{
    [HttpPost("drive")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Drive(
        Guid robotId,
        [FromBody] DriveCommandRequest request,
        CancellationToken cancellationToken)
    {
        await sender.Send(new SendDriveCommand(robotId, request.Left, request.Right, request.Seq), cancellationToken);
        return NoContent();
    }

    [HttpPost("stop")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Stop(Guid robotId, CancellationToken cancellationToken)
    {
        await sender.Send(new StopRobotCommand(robotId), cancellationToken);
        return NoContent();
    }

    [HttpPost("dock")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Dock(Guid robotId, CancellationToken cancellationToken)
    {
        await sender.Send(new SeekDockCommand(robotId), cancellationToken);
        return NoContent();
    }

    [HttpPut("sleep")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Sleep(
        Guid robotId,
        [FromBody] RobotSleepSettingsDto request,
        CancellationToken cancellationToken)
    {
        await sender.Send(
            new SetSleepSettingsCommand(robotId, request.AwakeMinutes, request.MinBatteryPercent),
            cancellationToken);
        return NoContent();
    }

    [HttpPut("tag-scan")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> TagScan(
        Guid robotId,
        [FromBody] TagScanRequest request,
        CancellationToken cancellationToken)
    {
        await sender.Send(new SetTagScanCommand(robotId, request.On), cancellationToken);
        return NoContent();
    }

    [HttpPost("mapping")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> Mapping(
        Guid robotId,
        [FromBody] MappingCommandRequest request,
        CancellationToken cancellationToken)
    {
        await sender.Send(
            new SendMappingCommand(robotId, request.Command, request.Kind, request.On),
            cancellationToken);
        return NoContent();
    }
}
