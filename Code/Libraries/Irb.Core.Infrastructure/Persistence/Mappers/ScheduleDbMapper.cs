using System.Text.Json;
using Irb.Core.Domain.Schedules;
using Irb.Core.Infrastructure.Persistence.Entities;

namespace Irb.Core.Infrastructure.Persistence.Mappers;

internal static class ScheduleDbMapper
{
    public static Schedule ToDomain(DbSchedule row) =>
        Schedule.Restore(
            row.Id,
            row.RobotId,
            row.Name,
            row.DaysMask,
            row.TimeOfDay,
            JsonSerializer.Deserialize<Guid[]>(row.AreaIdsJson) ?? [],
            row.CleaningMotors,
            row.Enabled,
            row.LastTriggeredAt,
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    public static DbSchedule ToDb(Schedule schedule) =>
        new()
        {
            Id = schedule.Id,
            RobotId = schedule.RobotId,
            Name = schedule.Name,
            DaysMask = schedule.DaysMask,
            TimeOfDay = schedule.TimeOfDay,
            AreaIdsJson = JsonSerializer.Serialize(schedule.AreaIds),
            CleaningMotors = schedule.CleaningMotors,
            Enabled = schedule.Enabled,
            LastTriggeredAt = schedule.LastTriggeredAt,
            CreatedAt = schedule.CreatedAt,
            CreatedBy = schedule.CreatedBy,
            ModifiedAt = schedule.ModifiedAt,
            ModifiedBy = schedule.ModifiedBy,
        };

    public static void CopyChangesTo(Schedule schedule, DbSchedule row)
    {
        row.Name = schedule.Name;
        row.DaysMask = schedule.DaysMask;
        row.TimeOfDay = schedule.TimeOfDay;
        row.AreaIdsJson = JsonSerializer.Serialize(schedule.AreaIds);
        row.CleaningMotors = schedule.CleaningMotors;
        row.Enabled = schedule.Enabled;
        row.LastTriggeredAt = schedule.LastTriggeredAt;
        row.ModifiedAt = schedule.ModifiedAt;
        row.ModifiedBy = schedule.ModifiedBy;
    }
}
