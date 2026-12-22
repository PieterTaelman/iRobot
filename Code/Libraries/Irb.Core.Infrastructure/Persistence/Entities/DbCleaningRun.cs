namespace Irb.Core.Infrastructure.Persistence.Entities;

public sealed class DbCleaningRun
{
    public Guid Id { get; set; }

    public Guid RobotId { get; set; }

    public Guid MapId { get; set; }

    public int MapVersion { get; set; }

    public string AreaIdsJson { get; set; } = "[]";

    public bool CleaningMotors { get; set; }

    public string Status { get; set; } = "Requested";

    public DateTimeOffset StartedAt { get; set; }

    public DateTimeOffset? EndedAt { get; set; }

    public double DistanceMm { get; set; }

    public int Bumps { get; set; }

    public double CoveragePercent { get; set; }

    public string? TrailJson { get; set; }

    public string? AbortReason { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
