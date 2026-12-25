using Irb.Core.Application.UseCases.Remote.Commands.SeekDock;
using Irb.Core.Application.UseCases.Remote.Commands.SendDrive;
using Irb.Core.Application.UseCases.Remote.Commands.SendMapping;
using Irb.Core.Application.UseCases.Remote.Commands.SetSleepSettings;
using Irb.Core.Application.UseCases.Remote.Commands.SetTagScan;
using Irb.Core.Application.UseCases.Remote.Commands.StopRobot;
using Mediator;
using Microsoft.AspNetCore.SignalR;

namespace Irb.WebApi.Realtime;

/// <summary>
/// Server-to-client push hub and remote-control relay for robots, maps, telemetry and cleaning runs.
/// </summary>
public sealed class RobotHub(ISender sender) : Hub
{
    public const string Path = "/hubs/robot";
    public const string RobotChangedEvent = "robotChanged";
    public const string RobotConnectionChangedEvent = "robotConnectionChanged";
    public const string RobotTelemetryEvent = "robotTelemetry";
    public const string MapChangedEvent = "mapChanged";
    public const string RunStatusChangedEvent = "runStatusChanged";
    public const string RecordingPointsEvent = "recordingPoints";
    public const string RecordingClosedEvent = "recordingClosed";
    public const string RobotEventMessage = "robotEvent";
    public const string RobotScreenEvent = "robotScreen";
    public const string RobotTagScanEvent = "robotTagScan";

    public Task SendDrive(Guid robotId, int left, int right, int seq) =>
        sender.Send(new SendDriveCommand(robotId, left, right, seq), Context.ConnectionAborted).AsTask();

    public Task StopRobot(Guid robotId) =>
        sender.Send(new StopRobotCommand(robotId), Context.ConnectionAborted).AsTask();

    public Task SeekDock(Guid robotId) =>
        sender.Send(new SeekDockCommand(robotId), Context.ConnectionAborted).AsTask();

    public Task SendMappingCommand(Guid robotId, string command, string? kind, bool? on) =>
        sender.Send(new SendMappingCommand(robotId, command, kind, on), Context.ConnectionAborted).AsTask();

    public Task SetSleepSettings(Guid robotId, int awakeMinutes, int minBatteryPercent) =>
        sender.Send(
            new SetSleepSettingsCommand(robotId, awakeMinutes, minBatteryPercent),
            Context.ConnectionAborted).AsTask();

    public Task SetTagScan(Guid robotId, bool on) =>
        sender.Send(new SetTagScanCommand(robotId, on), Context.ConnectionAborted).AsTask();
}
