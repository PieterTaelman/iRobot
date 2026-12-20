using Asp.Versioning;
using Irb.Core.Application.UseCases.Robots.Commands.DeleteRobot;
using Irb.Core.Application.UseCases.Robots.Commands.RegisterRobot;
using Irb.Core.Application.UseCases.Robots.Commands.RotateRobotApiKey;
using Irb.Core.Application.UseCases.Robots.Commands.SetActiveMap;
using Irb.Core.Application.UseCases.Robots.Commands.UpdateRobot;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotById;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobots;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotStatus;
using Irb.Core.Contracts.Common;
using Irb.Core.Contracts.Remote;
using Irb.Core.Contracts.Robots;
using Mediator;
using Microsoft.AspNetCore.Mvc;

namespace Irb.WebApi.Controllers;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/robots")]
[Produces("application/json")]
public sealed class RobotsController(ISender sender) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<PagedResult<RobotResponse>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<PagedResult<RobotResponse>>> GetRobots(
        [FromQuery] RobotGridRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(new GetRobotsQuery(request), cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:guid}")]
    [ProducesResponseType<RobotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RobotResponse>> GetRobot(Guid id, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new GetRobotByIdQuery(id), cancellationToken);
        return Ok(result);
    }

    [HttpGet("{id:guid}/status")]
    [ProducesResponseType<RobotStatusResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RobotStatusResponse>> GetRobotStatus(Guid id, CancellationToken cancellationToken)
    {
        var result = await sender.Send(new GetRobotStatusQuery(id), cancellationToken);
        return Ok(result);
    }

    [HttpPost]
    [ProducesResponseType<RegisterRobotResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult<RegisterRobotResponse>> RegisterRobot(
        [FromBody] RegisterRobotRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(
            new RegisterRobotCommand(
                request.Name,
                request.DirectHost,
                request.MaxDriveSpeedMmPerSec,
                request.MaxRecordSpeedMmPerSec),
            cancellationToken);

        return CreatedAtAction(nameof(GetRobot), new { id = result.Robot.Id }, result);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<RobotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<RobotResponse>> UpdateRobot(
        Guid id,
        [FromBody] UpdateRobotRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(
            new UpdateRobotCommand(
                id,
                request.Name,
                request.DirectHost,
                request.MaxDriveSpeedMmPerSec,
                request.MaxRecordSpeedMmPerSec,
                request.RowVersion),
            cancellationToken);

        return Ok(result);
    }

    [HttpPost("{id:guid}/rotate-api-key")]
    [ProducesResponseType<RotateRobotApiKeyResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RotateRobotApiKeyResponse>> RotateApiKey(
        Guid id,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(new RotateRobotApiKeyCommand(id), cancellationToken);
        return Ok(result);
    }

    [HttpPut("{id:guid}/active-map")]
    [ProducesResponseType<RobotResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<RobotResponse>> SetActiveMap(
        Guid id,
        [FromBody] SetActiveMapRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(
            new SetActiveMapCommand(id, request.ActiveMapId, request.RowVersion),
            cancellationToken);

        return Ok(result);
    }

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteRobot(Guid id, CancellationToken cancellationToken)
    {
        await sender.Send(new DeleteRobotCommand(id), cancellationToken);
        return NoContent();
    }
}
