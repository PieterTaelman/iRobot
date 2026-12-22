using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Queries.GetMaps;

public sealed record GetMapsQuery(Guid? RobotId = null) : IQuery<IReadOnlyList<MapSummaryResponse>>;

public sealed class GetMapsHandler(IMapRepository repository)
    : IQueryHandler<GetMapsQuery, IReadOnlyList<MapSummaryResponse>>
{
    public async ValueTask<IReadOnlyList<MapSummaryResponse>> Handle(GetMapsQuery query, CancellationToken cancellationToken)
    {
        var maps = await repository.GetByRobotIdAsync(query.RobotId, cancellationToken);
        return maps.Select(m => m.ToSummary()).ToList();
    }
}
