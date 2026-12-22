using Asp.Versioning;
using Irb.Core.Application.UseCases.Runs.Commands.StartCleaningRun;
using Irb.Core.Application.UseCases.Runs.Commands.StopCleaningRun;
using Irb.Core.Application.UseCases.Runs.Queries.GetRunById;
using Irb.Core.Application.UseCases.Runs.Queries.GetRuns;
using Irb.Core.Contracts.Common;
using Irb.Core.Contracts.Runs;
using Mediator;
using Microsoft.AspNetCore.Mvc;

namespace Irb.WebApi.Controllers;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/runs")]
[Produces("application/json")]
public sealed class RunsController(ISender sender) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<PagedResult<CleaningRunSummaryResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<PagedResult<CleaningRunSummaryResponse>>> GetRuns(
        [FromQuery] RunGridRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetRunsQuery(request), cancellationToken));

    [HttpGet("{id:guid}")]
    [ProducesResponseType<CleaningRunDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CleaningRunDetailResponse>> GetRun(Guid id, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetRunByIdQuery(id), cancellationToken));

    [HttpPost]
    [ProducesResponseType<CleaningRunDetailResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CleaningRunDetailResponse>> StartRun(
        [FromBody] StartCleaningRunRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(
            new StartCleaningRunCommand(request.RobotId, request.AreaIds, request.CleaningMotors),
            cancellationToken);
        return CreatedAtAction(nameof(GetRun), new { id = result.Id }, result);
    }

    [HttpPost("{id:guid}/stop")]
    [ProducesResponseType<CleaningRunDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<CleaningRunDetailResponse>> StopRun(
        Guid id,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new StopCleaningRunCommand(id), cancellationToken));
}
