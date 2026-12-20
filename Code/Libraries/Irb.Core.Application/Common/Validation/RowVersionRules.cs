namespace Irb.Core.Application.Common.Validation;

public static class RowVersionRules
{
    public static bool IsValidBase64(string? value) =>
        !string.IsNullOrWhiteSpace(value) && Convert.TryFromBase64String(value, new byte[64], out _);
}
