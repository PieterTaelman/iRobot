using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;

namespace Irb.Core.Application.Common.Abstractions;

/// <summary>
/// Talks to the update page of the M5Stack on the home network. Problems the user can act on are thrown as
/// <see cref="Domain.Common.DomainException"/>.
/// </summary>
public interface IRobotFirmwareClient
{
    ValueTask<RobotFirmwareResponse> GetFirmwareAsync(Robot robot, CancellationToken cancellationToken);

    /// <summary>
    /// Sends the image to the address that gave the last nonce. The M5Stack itself checks the signature.
    /// False when the M5Stack refused it because the robot moves or is busy; a new try needs a new nonce.
    /// </summary>
    ValueTask<bool> InstallAsync(Robot robot, FirmwareImage image, string signature, CancellationToken cancellationToken);
}
