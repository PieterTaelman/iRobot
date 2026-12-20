using Irb.Core.Contracts.Schedules;
using Irb.Core.Domain.Schedules;

namespace Irb.Core.Application.Mappings;

public static class ScheduleMappings
{
    public static ScheduleResponse ToResponse(this Schedule schedule) =>
        new(
            schedule.Id,
            schedule.RobotId,
            schedule.Name,
            schedule.DaysMask,
            schedule.TimeOfDay.ToString("HH:mm", System.Globalization.CultureInfo.InvariantCulture),
            schedule.AreaIds,
            schedule.CleaningMotors,
            schedule.Enabled,
            schedule.LastTriggeredAt,
            Convert.ToBase64String(schedule.RowVersion));
}
