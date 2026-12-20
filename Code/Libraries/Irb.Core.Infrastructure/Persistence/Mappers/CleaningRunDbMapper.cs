using System.Text.Json;
using Irb.Core.Domain.Common.Geometry;
using Irb.Core.Domain.Runs;
using Irb.Core.Infrastructure.Persistence.Entities;

namespace Irb.Core.Infrastructure.Persistence.Mappers;

internal static class CleaningRunDbMapper
{
    public static CleaningRun ToDomain(DbCleaningRun row) =>
        CleaningRun.Restore(
            row.Id,
            row.RobotId,
            row.MapId,
            row.MapVersion,
            JsonSerializer.Deserialize<Guid[]>(row.AreaIdsJson) ?? [],
            row.CleaningMotors,
            Enum.Parse<CleaningRunStatus>(row.Status, ignoreCase: true),
            row.StartedAt,
            row.EndedAt,
            row.DistanceMm,
            row.Bumps,
            row.CoveragePercent,
            string.IsNullOrWhiteSpace(row.TrailJson) ? null : PolygonGeometry.DeserializePoints(row.TrailJson),
            row.AbortReason,
            row.CreatedAt,
            row.CreatedBy,
            row.ModifiedAt,
            row.ModifiedBy,
            row.RowVersion);

    public static DbCleaningRun ToDb(CleaningRun run) =>
        new()
        {
            Id = run.Id,
            RobotId = run.RobotId,
            MapId = run.MapId,
            MapVersion = run.MapVersion,
            AreaIdsJson = JsonSerializer.Serialize(run.AreaIds),
            CleaningMotors = run.CleaningMotors,
            Status = run.Status.ToString(),
            StartedAt = run.StartedAt,
            EndedAt = run.EndedAt,
            DistanceMm = run.DistanceMm,
            Bumps = run.Bumps,
            CoveragePercent = run.CoveragePercent,
            TrailJson = run.Trail is null ? null : PolygonGeometry.SerializePoints(run.Trail),
            AbortReason = run.AbortReason,
            CreatedAt = run.CreatedAt,
            CreatedBy = run.CreatedBy,
            ModifiedAt = run.ModifiedAt,
            ModifiedBy = run.ModifiedBy,
        };

    public static void CopyChangesTo(CleaningRun run, DbCleaningRun row)
    {
        row.Status = run.Status.ToString();
        row.EndedAt = run.EndedAt;
        row.DistanceMm = run.DistanceMm;
        row.Bumps = run.Bumps;
        row.CoveragePercent = run.CoveragePercent;
        row.TrailJson = run.Trail is null ? null : PolygonGeometry.SerializePoints(run.Trail);
        row.AbortReason = run.AbortReason;
        row.ModifiedAt = run.ModifiedAt;
        row.ModifiedBy = run.ModifiedBy;
    }
}
