namespace Irb.Core.Infrastructure.Persistence.Entities;

public sealed class DbMap
{
    public Guid Id { get; set; }

    public Guid RobotId { get; set; }

    public string Name { get; set; } = string.Empty;

    public int Version { get; set; }

    public double DockX { get; set; }

    public double DockY { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];

    public List<DbWorkArea> WorkAreas { get; set; } = [];

    public List<DbNoGoZone> NoGoZones { get; set; } = [];

    public List<DbChannel> Channels { get; set; } = [];
}

public sealed class DbWorkArea
{
    public Guid Id { get; set; }

    public Guid MapId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string PolygonJson { get; set; } = "[]";

    public string Source { get; set; } = "Driven";

    public bool CleanByDefault { get; set; } = true;

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];
}

public sealed class DbNoGoZone
{
    public Guid Id { get; set; }

    public Guid MapId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string PolygonJson { get; set; } = "[]";

    public string Source { get; set; } = "Drawn";

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];
}

public sealed class DbChannel
{
    public Guid Id { get; set; }

    public Guid MapId { get; set; }

    public string Name { get; set; } = string.Empty;

    public string PolylineJson { get; set; } = "[]";

    public int WidthMm { get; set; } = 400;

    public DateTimeOffset CreatedAt { get; set; }

    public string CreatedBy { get; set; } = string.Empty;

    public DateTimeOffset? ModifiedAt { get; set; }

    public string? ModifiedBy { get; set; }

    public byte[] RowVersion { get; set; } = [];
}
