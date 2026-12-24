using Irb.Core.Domain.Robots;

namespace Irb.Core.Application.Common.Abstractions;

/// <summary>
/// The firmware that was delivered with this server. There is only one: the latest.
/// </summary>
public interface IFirmwareReleaseSource
{
    /// <summary>Null when this server was built without firmware.</summary>
    ValueTask<string?> GetVersionAsync(CancellationToken cancellationToken);

    /// <summary>Null when this server was built without firmware.</summary>
    ValueTask<FirmwareRelease?> GetAsync(CancellationToken cancellationToken);
}
