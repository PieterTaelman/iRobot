namespace Irb.Core.Contracts.Common;

/// <summary>
/// A page of items returned by a grid query.
/// </summary>
public sealed record PagedResult<T>(
    IReadOnlyList<T> Items,
    int TotalCount,
    int Page,
    int PageSize);
