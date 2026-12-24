using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text.Json;
using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Contracts.Robots;
using Irb.Core.Domain.Common;
using Irb.Core.Domain.Robots;

namespace Irb.WebApi.Gateway;

/// <summary>
/// Uses the update page of the M5Stack (GET and POST /update, see Firmware/src/net/WifiUpdate.h).
/// It has its own HttpClient, because the shared defaults retry requests. <see cref="FirmwareUpload"/> sends the file.
/// </summary>
public sealed class RobotFirmwareClient(RobotGateway gateway, ILogger<RobotFirmwareClient> logger)
    : IRobotFirmwareClient, IDisposable
{
    private const string UpdatePath = "/update";
    private const int MaxAnswerBytes = 4096;

    private static readonly TimeSpan InfoTimeout = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan InstallTimeout = TimeSpan.FromMinutes(2);

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    private readonly ConcurrentDictionary<Guid, KnownFirmware> _known = new();

    private readonly HttpClient _http = new(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        UseProxy = false,
        UseCookies = false,
        // The M5Stack only accepts small request headers.
        ActivityHeadersPropagator = null,
        ConnectTimeout = InfoTimeout,
    })
    {
        Timeout = Timeout.InfiniteTimeSpan,
        MaxResponseContentBufferSize = MaxAnswerBytes,
    };

    public async ValueTask<RobotFirmwareResponse> GetFirmwareAsync(Robot robot, CancellationToken cancellationToken)
    {
        _known.TryRemove(robot.Id, out _);
        var noUpdatePage = false;

        foreach (var address in GetAddresses(robot))
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(InfoTimeout);
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, address);
                request.Headers.ConnectionClose = true;
                using var response = await _http.SendAsync(request, timeout.Token);
                if (!response.IsSuccessStatusCode)
                {
                    noUpdatePage = true;
                    continue;
                }

                var json = await response.Content.ReadAsStringAsync(timeout.Token);
                var firmware = JsonSerializer.Deserialize<RobotFirmwareResponse>(json, JsonOptions);
                if (string.IsNullOrEmpty(firmware?.Nonce) || string.IsNullOrEmpty(firmware.Partition))
                {
                    noUpdatePage = true;
                    continue;
                }

                _known[robot.Id] = new KnownFirmware(address, firmware.Confirmed);
                return firmware;
            }
            catch (JsonException)
            {
                noUpdatePage = true;
            }
            catch (Exception exception) when (IsConnectionProblem(exception, cancellationToken))
            {
                logger.LogDebug(exception, "No update page for robot {RobotId} on {Address}.", robot.Id, address);
            }
        }

        throw new DomainException(noUpdatePage
            ? "The M5Stack cannot be updated from the app yet. Install the software once with the USB cable first."
            : "The server cannot reach the M5Stack. Check that it is on the home Wi-Fi, or fill in its IP address.");
    }

    public async ValueTask InstallAsync(
        Robot robot,
        FirmwareImage image,
        string signature,
        CancellationToken cancellationToken)
    {
        // The nonce works once, so the address and the signature are used up together.
        if (!_known.TryRemove(robot.Id, out var known))
        {
            throw new DomainException("The update was not prepared. Try again.");
        }

        if (!known.Confirmed)
        {
            // Installing now would overwrite the previous version, which is the way back when this one fails.
            throw new DomainException("The current version is still on trial. Try again in a minute.");
        }

        using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        timeout.CancelAfter(InstallTimeout);
        try
        {
            var (status, text) = await FirmwareUpload.SendAsync(known.Address, image, signature, timeout.Token);
            if (status == HttpStatusCode.OK)
            {
                logger.LogInformation(
                    "Sent firmware {Sha256} ({Size} bytes) to robot {RobotId}.", image.Sha256, image.Content.Length, robot.Id);
                return;
            }

            logger.LogWarning("Robot {RobotId} refused firmware: {Status} {Text}", robot.Id, (int)status, text);
            throw new DomainException(status switch
            {
                HttpStatusCode.Forbidden =>
                    "The M5Stack refused the update: the update password is wrong, or sending took longer than a minute.",
                HttpStatusCode.Conflict =>
                    "The M5Stack refused the update: the robot is moving or busy. Let it stand still and try again.",
                _ => $"The M5Stack did not install the update: {text}",
            });
        }
        catch (Exception exception) when (IsConnectionProblem(exception, cancellationToken))
        {
            logger.LogWarning(exception, "Firmware upload to robot {RobotId} was interrupted.", robot.Id);
            throw new DomainException(
                "The connection with the M5Stack was lost during the update. It keeps its current version. Try again.");
        }
    }

    public void Dispose() => _http.Dispose();

    /// <summary>The address the robot connects from comes first, because names like irobot.local do not work in Docker.</summary>
    private IEnumerable<Uri> GetAddresses(Robot robot)
    {
        var hosts = new List<string>();
        if (gateway.GetRemoteAddress(robot.Id) is { } remote)
        {
            hosts.Add(remote.ToString());
        }

        if (robot.DirectHost is { } directHost)
        {
            hosts.Add(directHost);
        }

        return hosts
            .Select(host => Uri.TryCreate($"http://{host}", UriKind.Absolute, out var uri) ? uri : null)
            .OfType<Uri>()
            .Select(uri => new Uri(uri, UpdatePath))
            .Distinct();
    }

    private static bool IsConnectionProblem(Exception exception, CancellationToken cancellationToken) =>
        exception is HttpRequestException or IOException or SocketException
        || (exception is OperationCanceledException && !cancellationToken.IsCancellationRequested);

    private sealed record KnownFirmware(Uri Address, bool Confirmed);
}
