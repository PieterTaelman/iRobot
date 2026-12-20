using System.Diagnostics;

namespace Irb.Core.Application.Common.Telemetry;

/// <summary>
/// Trace source for Mediator pipeline spans; registered in ServiceDefaults.
/// </summary>
public static class ApplicationTelemetry
{
    public const string SourceName = "IRobot.Application";

    public static readonly ActivitySource ActivitySource = new(SourceName);
}
