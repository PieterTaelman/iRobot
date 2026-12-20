using Irb.Core.Domain.Common;
using Irb.Core.Domain.Common.Geometry;
using Irb.Core.Domain.Maps;

namespace Irb.Core.Domain.Runs;

/// <summary>
/// A cleaning run executed (or requested) on a robot. Enforces the lifecycle:
/// Requested -> Running -> Finished / Aborted (or Requested -> Aborted).
/// </summary>
public sealed class CleaningRun
{
    public const int AbortReasonMaxLength = 255;

    private CleaningRun(
        Guid id,
        Guid robotId,
        Guid mapId,
        int mapVersion,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        CleaningRunStatus status,
        DateTimeOffset startedAt,
        DateTimeOffset? endedAt,
        double distanceMm,
        int bumps,
        double coveragePercent,
        IReadOnlyList<GeoPoint>? trail,
        string? abortReason,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion)
    {
        Id = id;
        RobotId = robotId;
        MapId = mapId;
        MapVersion = mapVersion;
        AreaIds = areaIds;
        CleaningMotors = cleaningMotors;
        Status = status;
        StartedAt = startedAt;
        EndedAt = endedAt;
        DistanceMm = distanceMm;
        Bumps = bumps;
        CoveragePercent = coveragePercent;
        Trail = trail;
        AbortReason = abortReason;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
        ModifiedAt = modifiedAt;
        ModifiedBy = modifiedBy;
        RowVersion = rowVersion;
    }

    public Guid Id { get; }

    public Guid RobotId { get; }

    public Guid MapId { get; }

    public int MapVersion { get; }

    public IReadOnlyList<Guid> AreaIds { get; }

    public bool CleaningMotors { get; }

    public CleaningRunStatus Status { get; private set; }

    public DateTimeOffset StartedAt { get; }

    public DateTimeOffset? EndedAt { get; private set; }

    public double DistanceMm { get; private set; }

    public int Bumps { get; private set; }

    public double CoveragePercent { get; private set; }

    public IReadOnlyList<GeoPoint>? Trail { get; private set; }

    public string? AbortReason { get; private set; }

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static CleaningRun Request(
        Guid robotId,
        Guid mapId,
        int mapVersion,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        DateTimeOffset now,
        string createdBy)
    {
        if (robotId == Guid.Empty)
        {
            throw new DomainException("Robot ID is required.");
        }

        if (mapId == Guid.Empty)
        {
            throw new DomainException("Map ID is required.");
        }

        if (mapVersion < 1)
        {
            throw new DomainException("Map version must be at least 1.");
        }

        if (areaIds is null || areaIds.Count == 0)
        {
            throw new DomainException("Select at least one work area to clean.");
        }

        return new CleaningRun(
            Guid.CreateVersion7(),
            robotId,
            mapId,
            mapVersion,
            areaIds.Distinct().ToArray(),
            cleaningMotors,
            CleaningRunStatus.Requested,
            startedAt: now,
            endedAt: null,
            distanceMm: 0,
            bumps: 0,
            coveragePercent: 0,
            trail: null,
            abortReason: null,
            createdAt: now,
            createdBy: MapValidation.ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    public static CleaningRun Restore(
        Guid id,
        Guid robotId,
        Guid mapId,
        int mapVersion,
        IReadOnlyList<Guid> areaIds,
        bool cleaningMotors,
        CleaningRunStatus status,
        DateTimeOffset startedAt,
        DateTimeOffset? endedAt,
        double distanceMm,
        int bumps,
        double coveragePercent,
        IReadOnlyList<GeoPoint>? trail,
        string? abortReason,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion) =>
        new(
            id,
            robotId,
            mapId,
            mapVersion,
            areaIds,
            cleaningMotors,
            status,
            startedAt,
            endedAt,
            distanceMm,
            bumps,
            coveragePercent,
            trail,
            abortReason,
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy,
            rowVersion);

    public void MarkRunning(DateTimeOffset now, string modifiedBy)
    {
        if (Status == CleaningRunStatus.Running)
        {
            return;
        }

        if (Status != CleaningRunStatus.Requested)
        {
            throw new DomainException($"Cannot start a cleaning run in status '{Status}'.");
        }

        Status = CleaningRunStatus.Running;
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    public void Finish(
        double distanceMm,
        int bumps,
        double coveragePercent,
        IReadOnlyList<GeoPoint>? trail,
        DateTimeOffset now,
        string modifiedBy)
    {
        if (Status is CleaningRunStatus.Finished or CleaningRunStatus.Aborted)
        {
            throw new DomainException($"Cleaning run is already completed with status '{Status}'.");
        }

        Status = CleaningRunStatus.Finished;
        EndedAt = now;
        DistanceMm = Math.Max(0, distanceMm);
        Bumps = Math.Max(0, bumps);
        CoveragePercent = Math.Clamp(coveragePercent, 0, 100);
        Trail = trail?.ToArray();
        AbortReason = null;
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }

    public void Abort(
        string? reason,
        double distanceMm,
        int bumps,
        double coveragePercent,
        IReadOnlyList<GeoPoint>? trail,
        DateTimeOffset now,
        string modifiedBy)
    {
        if (Status is CleaningRunStatus.Finished or CleaningRunStatus.Aborted)
        {
            throw new DomainException($"Cleaning run is already completed with status '{Status}'.");
        }

        Status = CleaningRunStatus.Aborted;
        EndedAt = now;
        DistanceMm = Math.Max(0, distanceMm);
        Bumps = Math.Max(0, bumps);
        CoveragePercent = Math.Clamp(coveragePercent, 0, 100);
        Trail = trail?.ToArray();
        AbortReason = string.IsNullOrWhiteSpace(reason)
            ? null
            : reason.Trim().Length > AbortReasonMaxLength
                ? reason.Trim()[..AbortReasonMaxLength]
                : reason.Trim();
        ModifiedAt = now;
        ModifiedBy = MapValidation.ValidateUser(modifiedBy);
    }
}
