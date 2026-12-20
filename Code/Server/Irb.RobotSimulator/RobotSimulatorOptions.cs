namespace Irb.RobotSimulator;

internal sealed class RobotSimulatorOptions
{
    public const string SectionName = "RobotSimulator";

    public string ServerWsUrl { get; set; } = "ws://127.0.0.1:5180/ws/robot";

    public string? RobotId { get; set; }

    public string ApiKey { get; set; } = string.Empty;
}
