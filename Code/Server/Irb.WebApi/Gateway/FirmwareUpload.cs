using System.Globalization;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Irb.Core.Domain.Robots;

namespace Irb.WebApi.Gateway;

/// <summary>
/// POST /update to the M5Stack over a plain socket. Its web server looks at the request only after the first byte of the
/// file, and closes the connection when it refuses. HttpClient would still be sending the file then and lose the answer.
/// So this sends one byte, gives the M5Stack time to refuse, and only then sends the rest.
/// </summary>
internal static class FirmwareUpload
{
    private const int MaxAnswerBytes = 4096;

    // Refusing takes the M5Stack up to 2 seconds, and it waits 5 seconds for the next part of the file.
    private static readonly TimeSpan RefusalWait = TimeSpan.FromSeconds(3);

    public static async Task<(HttpStatusCode Status, string Text)> SendAsync(
        Uri address,
        FirmwareImage image,
        string signature,
        CancellationToken cancellationToken)
    {
        using var tcp = new TcpClient();
        await tcp.ConnectAsync(address.DnsSafeHost, address.Port, cancellationToken);
        var stream = tcp.GetStream();

        // The M5Stack only accepts small request headers, so send no more than it needs.
        var head = string.Create(CultureInfo.InvariantCulture, $"""
            POST {address.AbsolutePath} HTTP/1.1
            Host: {address.Authority}
            Content-Type: application/octet-stream
            Content-Length: {image.Content.Length}
            X-Sha256: {image.Sha256}
            X-Auth: {signature}
            Connection: close


            """).ReplaceLineEndings("\r\n");
        await stream.WriteAsync(Encoding.ASCII.GetBytes(head), cancellationToken);
        await stream.WriteAsync(image.Content[..1], cancellationToken);

        var answer = ReadAnswerAsync(stream, cancellationToken);
        if (await Task.WhenAny(answer, Task.Delay(RefusalWait, cancellationToken)) != answer)
        {
            try
            {
                await stream.WriteAsync(image.Content[1..], cancellationToken);
            }
            catch (IOException) when (answer.IsCompletedSuccessfully)
            {
                // It stopped halfway and said why.
            }
            catch
            {
                // Nobody will look at the answer any more; closing the socket ends the reading.
                _ = answer.ContinueWith(
                    static task => task.Exception,
                    CancellationToken.None,
                    TaskContinuationOptions.OnlyOnFaulted,
                    TaskScheduler.Default);
                throw;
            }
        }

        return await answer;
    }

    private static async Task<(HttpStatusCode Status, string Text)> ReadAnswerAsync(
        NetworkStream stream,
        CancellationToken cancellationToken)
    {
        var buffer = new byte[MaxAnswerBytes];
        var length = 0;
        while (length < buffer.Length)
        {
            var read = await stream.ReadAsync(buffer.AsMemory(length), cancellationToken);
            if (read == 0)
            {
                break;
            }

            length += read;
            // Do not wait for the end of the connection: after an update the M5Stack restarts without closing it.
            if (Parse(Encoding.UTF8.GetString(buffer, 0, length)) is { } answer)
            {
                return answer;
            }
        }

        throw new IOException("The M5Stack closed the connection without a complete answer.");
    }

    /// <summary>Null while the answer is not complete.</summary>
    private static (HttpStatusCode Status, string Text)? Parse(string answer)
    {
        const string LengthHeader = "Content-Length:";

        var parts = answer.Split("\r\n\r\n", 2);
        if (parts.Length < 2)
        {
            return null;
        }

        var lines = parts[0].Split("\r\n");
        var length = lines.FirstOrDefault(line => line.StartsWith(LengthHeader, StringComparison.OrdinalIgnoreCase));
        if (!int.TryParse(lines[0].Split(' ').ElementAtOrDefault(1), CultureInfo.InvariantCulture, out var status)
            || !int.TryParse(length?[LengthHeader.Length..], CultureInfo.InvariantCulture, out var expected))
        {
            throw new IOException("The M5Stack gave an answer that is not HTTP.");
        }

        return Encoding.UTF8.GetByteCount(parts[1]) < expected ? null : ((HttpStatusCode)status, parts[1]);
    }
}
