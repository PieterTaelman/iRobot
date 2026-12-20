using Irb.Core.Domain.Common;

namespace Irb.Core.Domain.Robots;

/// <summary>
/// A registered Roomba robot and its configuration, speed limits and API key hash.
/// </summary>
public sealed class Robot
{
    public const int NameMaxLength = 100;
    public const int ApiKeyHashLength = 64;
    public const int FirmwareVersionMaxLength = 50;
    public const int DirectHostMaxLength = 255;
    public const int AuditUserMaxLength = 100;
    public const int MinSpeedMmPerSec = 50;
    public const int MaxDriveSpeedLimit = 300;
    public const int MaxRecordSpeedLimit = 200;
    public const int DefaultMaxDriveSpeed = 250;
    public const int DefaultMaxRecordSpeed = 150;

    private Robot(
        Guid id,
        string name,
        string apiKeyHash,
        string? firmwareVersion,
        DateTimeOffset? lastSeenAt,
        Guid? activeMapId,
        string? directHost,
        int maxDriveSpeedMmPerSec,
        int maxRecordSpeedMmPerSec,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion)
    {
        Id = id;
        Name = name;
        ApiKeyHash = apiKeyHash;
        FirmwareVersion = firmwareVersion;
        LastSeenAt = lastSeenAt;
        ActiveMapId = activeMapId;
        DirectHost = directHost;
        MaxDriveSpeedMmPerSec = maxDriveSpeedMmPerSec;
        MaxRecordSpeedMmPerSec = maxRecordSpeedMmPerSec;
        CreatedAt = createdAt;
        CreatedBy = createdBy;
        ModifiedAt = modifiedAt;
        ModifiedBy = modifiedBy;
        RowVersion = rowVersion;
    }

    public Guid Id { get; }

    public string Name { get; private set; }

    public string ApiKeyHash { get; private set; }

    public string? FirmwareVersion { get; private set; }

    public DateTimeOffset? LastSeenAt { get; private set; }

    public Guid? ActiveMapId { get; private set; }

    public string? DirectHost { get; private set; }

    public int MaxDriveSpeedMmPerSec { get; private set; }

    public int MaxRecordSpeedMmPerSec { get; private set; }

    public DateTimeOffset CreatedAt { get; }

    public string CreatedBy { get; }

    public DateTimeOffset? ModifiedAt { get; private set; }

    public string? ModifiedBy { get; private set; }

    public byte[] RowVersion { get; }

    public static Robot Register(
        string name,
        string apiKeyHash,
        string? directHost,
        int? maxDriveSpeedMmPerSec,
        int? maxRecordSpeedMmPerSec,
        DateTimeOffset now,
        string createdBy)
    {
        var cleanName = ValidateName(name);
        var cleanHash = ValidateApiKeyHash(apiKeyHash);
        var cleanHost = ValidateOptionalText(directHost, DirectHostMaxLength, "Direct host");
        var driveSpeed = maxDriveSpeedMmPerSec ?? DefaultMaxDriveSpeed;
        var recordSpeed = maxRecordSpeedMmPerSec ?? DefaultMaxRecordSpeed;
        ValidateSpeeds(driveSpeed, recordSpeed);

        return new Robot(
            Guid.CreateVersion7(),
            cleanName,
            cleanHash,
            firmwareVersion: null,
            lastSeenAt: null,
            activeMapId: null,
            cleanHost,
            driveSpeed,
            recordSpeed,
            now,
            ValidateUser(createdBy),
            modifiedAt: null,
            modifiedBy: null,
            rowVersion: []);
    }

    /// <summary>
    /// Rehydrates a robot from persistence without re-running creation defaults.
    /// </summary>
    public static Robot Restore(
        Guid id,
        string name,
        string apiKeyHash,
        string? firmwareVersion,
        DateTimeOffset? lastSeenAt,
        Guid? activeMapId,
        string? directHost,
        int maxDriveSpeedMmPerSec,
        int maxRecordSpeedMmPerSec,
        DateTimeOffset createdAt,
        string createdBy,
        DateTimeOffset? modifiedAt,
        string? modifiedBy,
        byte[] rowVersion) =>
        new(
            id,
            name,
            apiKeyHash,
            firmwareVersion,
            lastSeenAt,
            activeMapId,
            directHost,
            maxDriveSpeedMmPerSec,
            maxRecordSpeedMmPerSec,
            createdAt,
            createdBy,
            modifiedAt,
            modifiedBy,
            rowVersion);

    public void Update(
        string name,
        string? directHost,
        int maxDriveSpeedMmPerSec,
        int maxRecordSpeedMmPerSec,
        DateTimeOffset now,
        string modifiedBy)
    {
        var cleanName = ValidateName(name);
        var cleanHost = ValidateOptionalText(directHost, DirectHostMaxLength, "Direct host");
        ValidateSpeeds(maxDriveSpeedMmPerSec, maxRecordSpeedMmPerSec);

        Name = cleanName;
        DirectHost = cleanHost;
        MaxDriveSpeedMmPerSec = maxDriveSpeedMmPerSec;
        MaxRecordSpeedMmPerSec = maxRecordSpeedMmPerSec;
        ModifiedAt = now;
        ModifiedBy = ValidateUser(modifiedBy);
    }

    public void RotateApiKey(string newApiKeyHash, DateTimeOffset now, string modifiedBy)
    {
        ApiKeyHash = ValidateApiKeyHash(newApiKeyHash);
        ModifiedAt = now;
        ModifiedBy = ValidateUser(modifiedBy);
    }

    public void SetActiveMap(Guid? activeMapId, DateTimeOffset now, string modifiedBy)
    {
        ActiveMapId = activeMapId;
        ModifiedAt = now;
        ModifiedBy = ValidateUser(modifiedBy);
    }

    public void MarkSeen(string? firmwareVersion, DateTimeOffset now)
    {
        FirmwareVersion = ValidateOptionalText(firmwareVersion, FirmwareVersionMaxLength, "Firmware version")
            ?? FirmwareVersion;
        LastSeenAt = now;
    }

    private static string ValidateName(string name)
    {
        var trimmed = name?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
        {
            throw new DomainException("Robot name is required.");
        }

        if (trimmed.Length > NameMaxLength)
        {
            throw new DomainException($"Robot name cannot exceed {NameMaxLength} characters.");
        }

        return trimmed;
    }

    private static string ValidateApiKeyHash(string hash)
    {
        var trimmed = hash?.Trim() ?? string.Empty;
        if (trimmed.Length != ApiKeyHashLength)
        {
            throw new DomainException($"API key hash must be {ApiKeyHashLength} hex characters.");
        }

        return trimmed;
    }

    private static string? ValidateOptionalText(string? value, int maxLength, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();
        if (trimmed.Length > maxLength)
        {
            throw new DomainException($"{fieldName} cannot exceed {maxLength} characters.");
        }

        return trimmed;
    }

    private static void ValidateSpeeds(int maxDriveSpeedMmPerSec, int maxRecordSpeedMmPerSec)
    {
        if (maxDriveSpeedMmPerSec < MinSpeedMmPerSec || maxDriveSpeedMmPerSec > MaxDriveSpeedLimit)
        {
            throw new DomainException(
                $"Max drive speed must be between {MinSpeedMmPerSec} and {MaxDriveSpeedLimit} mm/s.");
        }

        if (maxRecordSpeedMmPerSec < MinSpeedMmPerSec || maxRecordSpeedMmPerSec > MaxRecordSpeedLimit)
        {
            throw new DomainException(
                $"Max record speed must be between {MinSpeedMmPerSec} and {MaxRecordSpeedLimit} mm/s.");
        }

        if (maxRecordSpeedMmPerSec > maxDriveSpeedMmPerSec)
        {
            throw new DomainException("Max record speed cannot exceed max drive speed.");
        }
    }

    private static string ValidateUser(string user)
    {
        var trimmed = user?.Trim() ?? string.Empty;
        if (trimmed.Length == 0)
        {
            throw new DomainException("Audit user is required.");
        }

        return trimmed.Length > AuditUserMaxLength ? trimmed[..AuditUserMaxLength] : trimmed;
    }
}
