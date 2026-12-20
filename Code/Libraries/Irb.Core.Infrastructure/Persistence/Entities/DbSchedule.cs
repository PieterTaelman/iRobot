namespace Irb.Core.Infrastructure.Persistence.Entities;

public sealed class DbSchedule
{
    public Guid Id { get; set; }

    public Guid RobotId { get; set; }

    public string Name { get; set; } = string.Empty;

    public int DaysMask { get; set; }

    public TimeOnly TimeOfDay { get; set; }

    public string AreaIdsJson { get; set; } = "[]";

    public bool CleaningMotors { get; set; } = true;

    public bool Enabled { get; set; } = true;

    public DateTimeOffset? LastTriggeredAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
