using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Robots;

namespace Irb.Core.Application.Mappings;

public static class RobotMappings
{
    public static RobotResponse ToResponse(this Robot robot) =>
        new(
            robot.Id,
            robot.Name,
            robot.FirmwareVersion,
            robot.LastSeenAt,
            robot.ActiveMapId,
            robot.DirectHost,
            robot.MaxDriveSpeedMmPerSec,
            robot.MaxRecordSpeedMmPerSec,
            robot.CreatedAt,
            robot.CreatedBy,
            robot.ModifiedAt,
            robot.ModifiedBy,
            Convert.ToBase64String(robot.RowVersion));
}
