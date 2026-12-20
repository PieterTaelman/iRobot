using Irb.Core.Domain.Robots;

namespace Irb.Core.UnitTests.TestHelpers;

internal static class RobotTestData
{
    public static readonly DateTimeOffset FixedNow = new(2026, 12, 20, 8, 0, 0, TimeSpan.Zero);
    public const string ValidHash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    public const string SecondHash = "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";
    public static readonly byte[] DefaultRowVersion = [0, 0, 0, 0, 0, 0, 0, 1];
    public static readonly string DefaultRowVersionBase64 = Convert.ToBase64String(DefaultRowVersion);

    public static Robot CreateRobot(
        Guid? id = null,
        string name = "Roomba 965",
        string? directHost = "irobot.local",
        int maxDriveSpeed = 250,
        int maxRecordSpeed = 150,
        byte[]? rowVersion = null) =>
        Robot.Restore(
            id ?? Guid.CreateVersion7(),
            name,
            ValidHash,
            firmwareVersion: "0.1.0",
            lastSeenAt: null,
            activeMapId: null,
            directHost,
            maxDriveSpeed,
            maxRecordSpeed,
            FixedNow,
            "tester",
            modifiedAt: null,
            modifiedBy: null,
            rowVersion ?? DefaultRowVersion);
}
