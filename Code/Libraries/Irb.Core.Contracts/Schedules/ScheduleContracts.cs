namespace Irb.Core.Contracts.Schedules;

public sealed record ScheduleResponse(
    Guid Id,
    Guid RobotId,
    string Name,
    int DaysMask,
    string TimeOfDay,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors,
    bool Enabled,
    DateTimeOffset? LastTriggeredAt,
    string RowVersion);

public sealed record CreateScheduleRequest(
    Guid RobotId,
    string Name,
    int DaysMask,
    string TimeOfDay,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors = true,
    bool Enabled = true);

public sealed record UpdateScheduleRequest(
    string Name,
    int DaysMask,
    string TimeOfDay,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors,
    bool Enabled,
    string RowVersion);
