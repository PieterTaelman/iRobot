using Irb.Core.Contracts.Maps;

namespace Irb.Core.Contracts.Runs;

public sealed record RunGridRequest(
    Guid? RobotId = null,
    int Page = 1,
    int PageSize = 25);

public sealed record CleaningRunSummaryResponse(
    Guid Id,
    Guid RobotId,
    Guid MapId,
    int MapVersion,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors,
    string Status,
    DateTimeOffset StartedAt,
    DateTimeOffset? EndedAt,
    double DistanceMm,
    int Bumps,
    double CoveragePercent,
    string? AbortReason,
    string RowVersion);

public sealed record CleaningRunDetailResponse(
    Guid Id,
    Guid RobotId,
    Guid MapId,
    int MapVersion,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors,
    string Status,
    DateTimeOffset StartedAt,
    DateTimeOffset? EndedAt,
    double DistanceMm,
    int Bumps,
    double CoveragePercent,
    IReadOnlyList<PointDto> Trail,
    string? AbortReason,
    string RowVersion);

public sealed record StartCleaningRunRequest(
    Guid RobotId,
    IReadOnlyList<Guid> AreaIds,
    bool CleaningMotors = true);
