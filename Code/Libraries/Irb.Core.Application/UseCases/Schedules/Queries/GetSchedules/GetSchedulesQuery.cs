using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Schedules;
using Mediator;

namespace Irb.Core.Application.UseCases.Schedules.Queries.GetSchedules;

public sealed record GetSchedulesQuery(Guid? RobotId = null) : IQuery<IReadOnlyList<ScheduleResponse>>;

public sealed class GetSchedulesHandler(IScheduleRepository repository)
    : IQueryHandler<GetSchedulesQuery, IReadOnlyList<ScheduleResponse>>
{
    public async ValueTask<IReadOnlyList<ScheduleResponse>> Handle(
        GetSchedulesQuery query,
        CancellationToken cancellationToken)
    {
        var schedules = await repository.GetByRobotIdAsync(query.RobotId, cancellationToken);
        return schedules.Select(s => s.ToResponse()).ToList();
    }
}
