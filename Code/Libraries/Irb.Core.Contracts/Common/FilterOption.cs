namespace Irb.Core.Contracts.Common;

/// <summary>
/// One choice in a facet filter dropdown together with the matching row count.
/// </summary>
public sealed record FilterOption(string Value, int Count);
