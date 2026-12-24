using Asp.Versioning;
using Irb.Core.Application.UseCases.Robots.Commands.InstallFirmwareRelease;
using Irb.Core.Application.UseCases.Robots.Commands.InstallRobotFirmware;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmware;
using Irb.Core.Application.UseCases.Robots.Queries.GetRobotFirmwareRelease;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;
using Mediator;
using Microsoft.AspNetCore.Mvc;

namespace Irb.WebApi.Controllers;

[ApiController]
[ApiVersion("1.0")]
[Route("api/v{version:apiVersion}/robots/{robotId:guid}/firmware")]
[Produces("application/json")]
public sealed class RobotFirmwareController(ISender sender) : ControllerBase
{
    /// <summary>Asks the M5Stack for its state and a new one-time number to sign.</summary>
    [HttpGet]
    [ProducesResponseType<RobotFirmwareResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RobotFirmwareResponse>> Get(Guid robotId, CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetRobotFirmwareQuery(robotId), cancellationToken));

    /// <summary>
    /// Sends firmware.bin (the raw request body) to the M5Stack, which restarts with it.
    /// X-Auth is HMAC-SHA256(update password, nonce + X-Sha256), both in lowercase hex.
    /// </summary>
    [HttpPost]
    [Consumes("application/octet-stream")]
    [RequestSizeLimit(FirmwareImage.MaxBytes)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> Install(
        Guid robotId,
        [FromHeader(Name = "X-Sha256")] string sha256,
        [FromHeader(Name = "X-Auth")] string signature,
        CancellationToken cancellationToken)
    {
        using var image = new MemoryStream();
        await Request.Body.CopyToAsync(image, cancellationToken);
        await sender.Send(
            new InstallRobotFirmwareCommand(robotId, image.ToArray(), sha256, signature),
            cancellationToken);
        return NoContent();
    }

    /// <summary>Tells whether the server has a newer version than the M5Stack. Does not contact the M5Stack.</summary>
    [HttpGet("release")]
    [ProducesResponseType<RobotFirmwareReleaseResponse>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<ActionResult<RobotFirmwareReleaseResponse>> GetRelease(
        Guid robotId,
        CancellationToken cancellationToken) =>
        Ok(await sender.Send(new GetRobotFirmwareReleaseQuery(robotId), cancellationToken));

    /// <summary>Installs the version from the server. Answers once the M5Stack has it and restarts.</summary>
    [HttpPost("release")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> InstallRelease(Guid robotId, CancellationToken cancellationToken)
    {
        await sender.Send(new InstallFirmwareReleaseCommand(robotId), cancellationToken);
        return NoContent();
    }
}
