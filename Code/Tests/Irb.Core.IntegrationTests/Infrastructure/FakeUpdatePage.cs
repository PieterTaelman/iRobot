using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;

namespace Irb.Core.IntegrationTests.Infrastructure;

/// <summary>
/// Behaves like the update page in Firmware/src/net/WifiUpdate.cpp, down to the raw socket: it never answers
/// "100 Continue", looks at a POST only once the first byte of the file is there (so does the ESP32 web server), and
/// closes the connection after a refusal without reading the rest.
/// </summary>
internal sealed class FakeUpdatePage : IDisposable
{
    public const string Password = "0123456789abcdef";

    // Default header limit of the ESP32 web server.
    private const int MaxHeaderBytes = 512;

    private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
    private readonly CancellationTokenSource _stop = new();
    private string _nonce = string.Empty;

    public FakeUpdatePage()
    {
        _listener.Start();
        Host = _listener.LocalEndpoint.ToString()!;
        _ = Task.Run(RunAsync);
    }

    public string Host { get; }

    public bool Moving { get; set; }

    /// <summary>How many uploads are refused before the robot stands still.</summary>
    public int BusyAnswers { get; set; }

    public bool Confirmed { get; set; } = true;

    public byte[]? Installed { get; private set; }

    public static string Sign(string password, string nonce, string sha256) => Convert.ToHexStringLower(
        HMACSHA256.HashData(Encoding.UTF8.GetBytes(password), Encoding.UTF8.GetBytes(nonce + sha256)));

    public void Dispose()
    {
        _stop.Cancel();
        _listener.Dispose();
        _stop.Dispose();
    }

    private async Task RunAsync()
    {
        while (!_stop.IsCancellationRequested)
        {
            using var client = await _listener.AcceptTcpClientAsync(_stop.Token);
            await AnswerAsync(client.GetStream());
        }
    }

    private async Task AnswerAsync(NetworkStream stream)
    {
        var head = new StringBuilder();
        var one = new byte[1];
        while (!head.ToString().EndsWith("\r\n\r\n", StringComparison.Ordinal))
        {
            await stream.ReadExactlyAsync(one);
            head.Append((char)one[0]);
        }

        if (head.Length > MaxHeaderBytes)
        {
            await WriteAsync(stream, "431 Request Header Fields Too Large", "Header fields are too long");
            return;
        }

        var lines = head.ToString().Split("\r\n");
        var headers = lines.Skip(1)
            .Where(line => line.Contains(':', StringComparison.Ordinal))
            .Select(line => line.Split(':', 2))
            .ToDictionary(parts => parts[0], parts => parts[1].Trim(), StringComparer.OrdinalIgnoreCase);

        if (lines[0].StartsWith("GET", StringComparison.Ordinal))
        {
            _nonce = Guid.NewGuid().ToString("N");
            var confirmed = Confirmed ? "true" : "false";
            await WriteAsync(
                stream, "200 OK", $$"""{"nonce":"{{_nonce}}","partition":"app0","confirmed":{{confirmed}}}""");
            return;
        }

        var body = new byte[int.Parse(headers["Content-Length"], System.Globalization.CultureInfo.InvariantCulture)];
        await stream.ReadExactlyAsync(body.AsMemory(0, 1));

        if (headers["X-Auth"] != Sign(Password, _nonce, headers["X-Sha256"]))
        {
            await Task.Delay(500);
            await WriteAsync(stream, "403 Forbidden", "Wrong update password");
            return;
        }

        if (Moving || BusyAnswers-- > 0)
        {
            await WriteAsync(stream, "409 Conflict", "The robot is busy or moving");
            return;
        }

        await stream.ReadExactlyAsync(body.AsMemory(1));
        Installed = body;
        await WriteAsync(stream, "200 OK", "Update received, restarting");
    }

    private static async Task WriteAsync(NetworkStream stream, string status, string body) =>
        await stream.WriteAsync(Encoding.UTF8.GetBytes(
            $"HTTP/1.1 {status}\r\nContent-Length: {body.Length}\r\nConnection: close\r\n\r\n{body}"));
}
