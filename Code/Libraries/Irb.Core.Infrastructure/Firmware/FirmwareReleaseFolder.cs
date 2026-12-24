using Irb.Core.Application.Common.Abstractions;
using Irb.Core.Domain.Robots;
using Microsoft.Extensions.Configuration;

namespace Irb.Core.Infrastructure.Firmware;

/// <summary>
/// Reads the firmware from the folder that the container image is built with (see deploy/docker/Containerfile).
/// </summary>
internal sealed class FirmwareReleaseFolder(IConfiguration configuration) : IFirmwareReleaseSource
{
    private const string ImageFile = "firmware.bin";
    private const string VersionFile = "version.txt";
    private const string PasswordFile = "ota_password.txt";

    private readonly string _folder =
        configuration["Firmware:ReleasePath"] ?? Path.Combine(AppContext.BaseDirectory, "firmware");

    public async ValueTask<string?> GetVersionAsync(CancellationToken cancellationToken)
    {
        if (!File.Exists(PathOf(ImageFile)) || !File.Exists(PathOf(VersionFile)) || !File.Exists(PathOf(PasswordFile)))
        {
            return null;
        }

        return (await File.ReadAllTextAsync(PathOf(VersionFile), cancellationToken)).Trim();
    }

    public async ValueTask<FirmwareRelease?> GetAsync(CancellationToken cancellationToken)
    {
        if (await GetVersionAsync(cancellationToken) is not { } version)
        {
            return null;
        }

        var content = await File.ReadAllBytesAsync(PathOf(ImageFile), cancellationToken);
        var password = (await File.ReadAllTextAsync(PathOf(PasswordFile), cancellationToken)).Trim();
        return FirmwareRelease.Create(version, content, password);
    }

    private string PathOf(string file) => Path.Combine(_folder, file);
}
