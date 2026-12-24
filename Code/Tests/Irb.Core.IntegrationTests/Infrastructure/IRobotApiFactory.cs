using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;

namespace Irb.Core.IntegrationTests.Infrastructure;

/// <summary>
/// Starts the real API in memory against the Testcontainers SQL Server instance.
/// </summary>
internal sealed class IRobotApiFactory(bool jobsEnabled = false, string? firmwarePath = null) : WebApplicationFactory<Program>
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.UseSetting("ConnectionStrings:IRobotDatabase", SqlServerContainer.ConnectionString);
        builder.UseSetting("Jobs:Enabled", jobsEnabled ? "true" : "false");
        // Without a folder of its own a test sees no firmware on the server.
        builder.UseSetting("Firmware:ReleasePath", firmwarePath ?? "no-firmware");
    }
}
