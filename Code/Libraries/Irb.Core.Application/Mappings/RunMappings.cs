using Irb.Core.Contracts.Runs;
using Irb.Core.Domain.Runs;

namespace Irb.Core.Application.Mappings;

public static class RunMappings
{
    public static CleaningRunSummaryResponse ToSummary(this CleaningRun run) =>
        new(
            run.Id,
            run.RobotId,
            run.MapId,
            run.MapVersion,
            run.AreaIds,
            run.CleaningMotors,
            run.Status.ToString(),
            run.StartedAt,
            run.EndedAt,
            Math.Round(run.DistanceMm, 1),
            run.Bumps,
            Math.Round(run.CoveragePercent, 1),
            run.AbortReason,
            Convert.ToBase64String(run.RowVersion));

    public static CleaningRunDetailResponse ToDetail(this CleaningRun run) =>
        new(
            run.Id,
            run.RobotId,
            run.MapId,
            run.MapVersion,
            run.AreaIds,
            run.CleaningMotors,
            run.Status.ToString(),
            run.StartedAt,
            run.EndedAt,
            Math.Round(run.DistanceMm, 1),
            run.Bumps,
            Math.Round(run.CoveragePercent, 1),
            run.Trail is null ? [] : run.Trail.ToDtos(),
            run.AbortReason,
            Convert.ToBase64String(run.RowVersion));
}
