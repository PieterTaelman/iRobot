using Asp.Versioning;
using Irb.Core.Application.UseCases.Maps.Commands.AddChannel;
using Irb.Core.Application.UseCases.Maps.Commands.AddNoGoZone;
using Irb.Core.Application.UseCases.Maps.Commands.AddWorkArea;
using Irb.Core.Application.UseCases.Maps.Commands.CreateMap;
using Irb.Core.Application.UseCases.Maps.Commands.DeleteChannel;
using Irb.Core.Application.UseCases.Maps.Commands.DeleteMap;
using Irb.Core.Application.UseCases.Maps.Commands.DeleteNoGoZone;
using Irb.Core.Application.UseCases.Maps.Commands.DeleteWorkArea;
using Irb.Core.Application.UseCases.Maps.Commands.RenameMap;
using Irb.Core.Application.UseCases.Maps.Commands.UpdateChannel;
using Irb.Core.Application.UseCases.Maps.Commands.UpdateNoGoZone;
using Irb.Core.Application.UseCases.Maps.Commands.UpdateWorkArea;
using Irb.Core.Application.UseCases.Maps.Queries.GetMapById;
using Irb.Core.Application.UseCases.Maps.Queries.GetMaps;
using Irb.Core.Contracts.Maps;
using Mediator;
using Microsoft.AspNetCore.Mvc;

namespace Irb.WebApi.Controllers;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/maps")]
[Produces("application/json")]
public sealed class MapsController(ISender sender) : ControllerBase
{
    [HttpGet]
    [ProducesResponseType<IReadOnlyList<MapSummaryResponse>>(StatusCodes.Status200OK)]
    public async Task<ActionResult<IReadOnlyList<MapSummaryResponse>>> GetMaps(
        [FromQuery] Guid? robotId,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetMapsQuery(robotId), cancellationToken));

    [HttpGet("{id:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> GetMap(Guid id, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetMapByIdQuery(id), cancellationToken));

    [HttpPost]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status201Created)]
    [ProducesResponseType<ValidationProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> CreateMap(
        [FromBody] CreateMapRequest request,
        CancellationToken cancellationToken)
    {
        var result = await sender.Send(new CreateMapCommand(request.RobotId, request.Name), cancellationToken);
        return CreatedAtAction(nameof(GetMap), new { id = result.Id }, result);
    }

    [HttpPut("{id:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status409Conflict)]
    public async Task<ActionResult<MapDetailResponse>> RenameMap(
        Guid id,
        [FromBody] RenameMapRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new RenameMapCommand(id, request.Name, request.RowVersion), cancellationToken));

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DeleteMap(Guid id, CancellationToken cancellationToken)
    {
        await sender.Send(new DeleteMapCommand(id), cancellationToken);
        return NoContent();
    }

    [HttpPost("{mapId:guid}/work-areas")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> AddWorkArea(
        Guid mapId,
        [FromBody] UpsertWorkAreaRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new AddWorkAreaCommand(mapId, request.Name, request.Polygon, request.Source, request.CleanByDefault),
            cancellationToken));

    [HttpPut("{mapId:guid}/work-areas/{areaId:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> UpdateWorkArea(
        Guid mapId,
        Guid areaId,
        [FromBody] UpsertWorkAreaRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new UpdateWorkAreaCommand(mapId, areaId, request.Name, request.Polygon, request.Source, request.CleanByDefault),
            cancellationToken));

    [HttpDelete("{mapId:guid}/work-areas/{areaId:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> DeleteWorkArea(
        Guid mapId,
        Guid areaId,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new DeleteWorkAreaCommand(mapId, areaId), cancellationToken));

    [HttpPost("{mapId:guid}/no-go-zones")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> AddNoGoZone(
        Guid mapId,
        [FromBody] UpsertNoGoZoneRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new AddNoGoZoneCommand(mapId, request.Name, request.Polygon, request.Source),
            cancellationToken));

    [HttpPut("{mapId:guid}/no-go-zones/{zoneId:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> UpdateNoGoZone(
        Guid mapId,
        Guid zoneId,
        [FromBody] UpsertNoGoZoneRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new UpdateNoGoZoneCommand(mapId, zoneId, request.Name, request.Polygon, request.Source),
            cancellationToken));

    [HttpDelete("{mapId:guid}/no-go-zones/{zoneId:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> DeleteNoGoZone(
        Guid mapId,
        Guid zoneId,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new DeleteNoGoZoneCommand(mapId, zoneId), cancellationToken));

    [HttpPost("{mapId:guid}/channels")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> AddChannel(
        Guid mapId,
        [FromBody] UpsertChannelRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new AddChannelCommand(mapId, request.Name, request.Polyline, request.WidthMm),
            cancellationToken));

    [HttpPut("{mapId:guid}/channels/{channelId:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> UpdateChannel(
        Guid mapId,
        Guid channelId,
        [FromBody] UpsertChannelRequest request,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(
            new UpdateChannelCommand(mapId, channelId, request.Name, request.Polyline, request.WidthMm),
            cancellationToken));

    [HttpDelete("{mapId:guid}/channels/{channelId:guid}")]
    [ProducesResponseType<MapDetailResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<MapDetailResponse>> DeleteChannel(
        Guid mapId,
        Guid channelId,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new DeleteChannelCommand(mapId, channelId), cancellationToken));
}
