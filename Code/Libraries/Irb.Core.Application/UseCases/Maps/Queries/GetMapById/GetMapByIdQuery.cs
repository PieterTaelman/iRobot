using FluentValidation;
using Irb.Core.Application.Mappings;
using Irb.Core.Application.Repositories;
using Irb.Core.Contracts.Maps;
using Mediator;

namespace Irb.Core.Application.UseCases.Maps.Queries.GetMapById;

public sealed record GetMapByIdQuery(Guid Id) : IQuery<MapDetailResponse>;

public sealed class GetMapByIdValidator : AbstractValidator<GetMapByIdQuery>
{
    public GetMapByIdValidator()
    {
        RuleFor(x => x.Id).NotEmpty();
    }
}

public sealed class GetMapByIdHandler(IMapRepository repository) : IQueryHandler<GetMapByIdQuery, MapDetailResponse>
{
    public async ValueTask<MapDetailResponse> Handle(GetMapByIdQuery query, CancellationToken cancellationToken)
    {
        var map = await repository.GetByIdAsync(query.Id, cancellationToken)
            ?? throw new KeyNotFoundException($"Map '{query.Id}' was not found.");

        return map.ToDetail();
    }
}
