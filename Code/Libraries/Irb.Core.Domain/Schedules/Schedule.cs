using Irb.Core.Domain.Common;
using Irb.Core.Domain.Maps;

namespace Irb.Core.Domain.Schedules;

/// <summary>
/// Weekly cleaning schedule evaluated in Belgian time (Europe/Brussels).
/// <see cref="DaysMask"/> uses <c>1 &lt;&lt; (int)DayOfWeek</c> (Sunday = 1, Monday = 2, ..., Saturday = 64).
/// </summary>
public sealed class Schedule
{
    public const int NameMaxLength = 100;
    public const int AllDaysMask = 0b111_1111;

    private Schedule(
        Guid id,
        Guid robotId,
        string name,
        int daysMask,
        TimeOnly timeOfDay,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        bool enabled,
        DateTimeOffset? lastTriggeredAt,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion)
    {
        Id = id;
        RobotId = robotId;
        Name = name;
        DaysMask = daysMask;
        TimeOfDay = timeOfDay;
        AreaIds = areaIds;
        CleaningMotors = cleaningMotors;
        Enabled = enabled;
        LastTriggeredAt = lastTriggeredAt;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
        ModifiedAt = modifiedAt;
        ModifiedBy = modifiedBy;
        RowVersion = rowVersion;
    }

    public Guid Id { get; }

    public Guid RobotId { get; }

    public string Name { get; private set; }

    public int DaysMask { get; private set; }

    public TimeOnly TimeOfDay { get; private set; }

    public IReadOnlyList<Guid> AreaIds { get; private set; }

    public bool CleaningMotors { get; private set; }

    public bool Enabled { get; private set; }

    public DateTimeOffset? LastTriggeredAt { get; private set; }

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static Schedule Create(
        Guid robotId,
        string name,
        int daysMask,
        TimeOnly timeOfDay,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        bool enabled,
        DateTimeOffset now,
        string createdBy)
    {
        if (robotId == Guid.Empty)
        {
            throw new DomainException("Robot ID is required.");
        }

        ValidateDays(daysMask);
        var cleanAreas = ValidateAreas(areaIds);

        return new Schedule(
            Guid.CreateVersion7(),
            robotId,
            MapValidation.ValidateName(name, NameMaxLength, "Schedule name"),
            daysMask,
            new TimeOnly(timeOfDay.Hour, timeOfDay.Minute),
            cleanAreas,
            cleaningMotors,
            enabled,
            lastTriggeredAt: null,
            now,
            MapValidation.ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    public static Schedule Restore(
        Guid id,
        Guid robotId,
        string name,
        int daysMask,
        TimeOnly timeOfDay,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        bool enabled,
        DateTimeOffset? lastTriggeredAt,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion) =>
        new(
            id,
            robotId,
            name,
            daysMask,
            timeOfDay,
            areaIds,
            cleaningMotors,
            enabled,
            lastTriggeredAt,
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy,
            rowVersion);

    public void Update(
        string name,
        int daysMask,
        TimeOnly timeOfDay,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        bool enabled,
        DateTimeOffset now,
        string modifiedBy)
    {
        ValidateDays(daysMask);
        var cleanAreas = ValidateAreas(areaIds);

        Name = MapValidation.ValidateName(name, NameMaxLength, "Schedule name");
        DaysMask = daysMask;
        TimeOfDay = new TimeOnly(timeOfDay.Hour, timeOfDay.Minute);
        AreaIds = cleanAreas;
        CleaningMotors = cleaningMotors;
        Enabled = enabled;
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    public bool IsDueAt(DateTimeOffset utcNow, TimeZoneInfo timeZone)
    {
        if (!Enabled)
        {
            return false;
        }

        var localNow = TimeZoneInfo.ConvertTime(utcNow, timeZone);
        var dayBit = 1 << (int)localNow.DayOfWeek;
        if ((DaysMask & dayBit) == 0)
        {
            return false;
        }

        if (localNow.Hour != TimeOfDay.Hour || localNow.Minute != TimeOfDay.Minute)
        {
            return false;
        }

        if (LastTriggeredAt is not null)
        {
            var lastLocal = TimeZoneInfo.ConvertTime(LastTriggeredAt.Value, timeZone);
            if (lastLocal.Year == localNow.Year
                && lastLocal.Month == localNow.Month
                && lastLocal.Day == localNow.Day
                && lastLocal.Hour == localNow.Hour
                && lastLocal.Minute == localNow.Minute)
            {
                return false;
            }
        }

        return true;
    }

    public void MarkTriggered(DateTimeOffset utcNow)
    {
        LastTriggeredAt = utcNow;
    }

    private static void ValidateDays(int daysMask)
    {
        if (daysMask <= 0 || (daysMask & ~AllDaysMask) != 0)
        {
            throw new DomainException("Select at least one valid day of the week.");
        }
    }

    private static IReadOnlyList<Guid> ValidateAreas(IReadOnlyList<Guid> areaIds)
    {
        if (areaIds is null || areaIds.Count == 0 || areaIds.Any(id => id == Guid.Empty))
        {
            throw new DomainException("Select at least one work area for the schedule.");
        }

        return areaIds.Distinct().ToArray();
    }
}
