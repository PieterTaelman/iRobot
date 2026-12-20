namespace Irb.Core.Infrastructure.Persistence.Entities;

public sealed class DbRobot
{
    public Guid Id { get; set; }

    public string Name { get; set; } = string.Empty;

    public string ApiKeyHash { get; set; } = string.Empty;

    public string? FirmwareVersion { get; set; }

    public DateTimeOffset? LastSeenAt { get; set; }

    public Guid? ActiveMapId { get; set; }

    public string? DirectHost { get; set; }

    public int MaxDriveSpeedMmPerSec { get; set; }

    public int MaxRecordSpeedMmPerSec { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
