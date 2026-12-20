using Irb.Core.Domain.Common;

namespace Irb.Core.Domain.Maps;

internal static class MapValidation
{
    public const int AuditUserMaxLength = 100;

    public static string ValidateName(string? name, int maxLength, string fieldName)
    {
        var trimmed = name?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
        {
            throw new DomainException($"{fieldName} is required.");
        }

        if (trimmed.Length > maxLength)
        {
            throw new DomainException($"{fieldName} cannot exceed {maxLength} characters.");
        }

        return trimmed;
    }

    public static string ValidateUser(string? user)
    {
        var trimmed = user?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
        {
            throw new DomainException("Audit user is required.");
        }

        return trimmed.Length > AuditUserMaxLength ? trimmed[..AuditUserMaxLength] : trimmed;
    }
}
