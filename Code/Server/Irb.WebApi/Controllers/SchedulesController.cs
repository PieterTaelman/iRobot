using Asp.Versioning;
using Irb.Core.Application.UseCases.Schedules.Commands.CreateSchedule;
using Irb.Core.Application.UseCases.Schedules.Commands.DeleteSchedule;
using Irb.Core.Application.UseCases.Schedules.Commands.UpdateSchedule;
using Irb.Core.Application.UseCases.Schedules.Queries.GetSchedules;
using Irb.Core.Contracts.Schedules;
using Mediator;
using Microsoft.AspNetCore.Mvc;

namespace Irb.WebApi.Controllers;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/schedules")]
[Produces("application/json")]
public sealed class SchedulesController(ISender sender) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<ScheduleResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<ScheduleResponse>>> GetSchedules(
        [FromQuery] Guid? robotId,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetSchedulesQuery(robotId), cancellationToken));

    [HttpPost]
    [ProducesResponseType<ScheduleResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<ScheduleResponse>> CreateSchedule(
        [FromBody] CreateScheduleRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(
            new CreateScheduleCommand(
                request.RobotId,
                request.Name,
                request.DaysMask,
                request.TimeOfDay,
                request.AreaIds,
                request.CleaningMotors,
                request.Enabled),
            cancellationToken);

        return StatusCode(StatusCodes.Status201Created, result);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<ScheduleResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<ScheduleResponse>> UpdateSchedule(
        Guid id,
        [FromBody] UpdateScheduleRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new UpdateScheduleCommand(
                id,
                request.Name,
                request.DaysMask,
                request.TimeOfDay,
                request.AreaIds,
                request.CleaningMotors,
                request.Enabled,
                request.RowVersion),
            cancellationToken));

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteSchedule(Guid id, CancellationToken cancellationToken)
    {
        await sender.Send(new DeleteScheduleCommand(id), cancellationToken);
        return NoContent();
    }
}
