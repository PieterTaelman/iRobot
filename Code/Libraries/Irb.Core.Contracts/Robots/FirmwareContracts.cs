namespace Irb.Core.Contracts.Robots;

/// <summary>
/// What the M5Stack answers before an update. The nonce works once, for 60 seconds, and must be part of the signature.
/// </summary>
/// <param name="Nonce">One-time number to sign.</param>
/// <param name="Partition">Where the running version lives. It changes when a new version starts.</param>
/// <param name="Confirmed">False while a new version is still on trial.</param>
public sealed record RobotFirmwareResponse(string Nonce, string Partition, bool Confirmed);

/// <summary>The firmware that came with the server, compared with what the robot runs.</summary>
/// <param name="Version">Null when this server was built without firmware.</param>
/// <param name="InstalledVersion">What the robot reported when it last connected.</param>
/// <param name="UpdateAvailable">True when <paramref name="Version"/> is newer than the installed one.</param>
public sealed record RobotFirmwareReleaseResponse(string? Version, string? InstalledVersion, bool UpdateAvailable);
