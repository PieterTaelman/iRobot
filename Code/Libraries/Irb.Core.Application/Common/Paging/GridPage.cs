namespace Irb.Core.Application.Common.Paging;

public sealed record GridPage<T>(IReadOnlyList<T> Items, int TotalCount);
