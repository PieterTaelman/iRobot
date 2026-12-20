using Irb.Core.Domain.Robots;
using Irb.Core.Infrastructure.Persistence.Entities;

namespace Irb.Core.Infrastructure.Persistence.Mappers;

internal static class RobotDbMapper
{
    public static Robot ToDomain(DbRobot row) =>
        Robot.Restore(
            row.Id,
            row.Name,
            row.ApiKeyHash,
            row.FirmwareVersion,
            row.LastSeenAt,
            row.ActiveMapId,
            row.DirectHost,
            row.MaxDriveSpeedMmPerSec,
            row.MaxRecordSpeedMmPerSec,
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    public static DbRobot ToDb(Robot robot) =>
        new()
        {
            Id = robot.Id,
            Name = robot.Name,
            ApiKeyHash = robot.ApiKeyHash,
            FirmwareVersion = robot.FirmwareVersion,
            LastSeenAt = robot.LastSeenAt,
            ActiveMapId = robot.ActiveMapId,
            DirectHost = robot.DirectHost,
            MaxDriveSpeedMmPerSec = robot.MaxDriveSpeedMmPerSec,
            MaxRecordSpeedMmPerSec = robot.MaxRecordSpeedMmPerSec,
            CreatedAt = robot.CreatedAt,
            CreatedBy = robot.CreatedBy,
            ModifiedAt = robot.ModifiedAt,
            ModifiedBy = robot.ModifiedBy,
            RowVersion = robot.RowVersion,
        };

    public static void CopyChangesTo(Robot robot, DbRobot target)
    {
        target.Name = robot.Name;
        target.ApiKeyHash = robot.ApiKeyHash;
        target.FirmwareVersion = robot.FirmwareVersion;
        target.LastSeenAt = robot.LastSeenAt;
        target.ActiveMapId = robot.ActiveMapId;
        target.DirectHost = robot.DirectHost;
        target.MaxDriveSpeedMmPerSec = robot.MaxDriveSpeedMmPerSec;
        target.MaxRecordSpeedMmPerSec = robot.MaxRecordSpeedMmPerSec;
        target.ModifiedAt = robot.ModifiedAt;
        target.ModifiedBy = robot.ModifiedBy;
    }
}
