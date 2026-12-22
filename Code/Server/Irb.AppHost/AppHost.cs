using Aspire.Hosting.ApplicationModel;
using Irb.AppHost.Database;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Logging;

var builder = DistributedApplication.CreateBuilder(args);

const string DatabaseName = "IRobotDatabase";

// Set once with: dotnet user-secrets set "Parameters:sql-password" "<strong password>" --project Code/Server/Irb.AppHost
var sqlPassword = builder.AddParameter("sql-password", secret: true);

var sql = builder.AddSqlServer("sql", password: sqlPassword, port: 14331)
    .WithDataVolume()
    .WithLifetime(ContainerLifetime.Persistent)
    .WithDbx();

var bootstrapper = new DatabaseBootstrapper(DatabaseSchemaScript.FindDatabaseFolder(builder.AppHostDirectory));

builder.Services.AddHealthChecks().AddCheck(
    "database-schema",
    () => bootstrapper.IsReady ? HealthCheckResult.Healthy() : HealthCheckResult.Unhealthy("Schema not applied yet."));

var database = sql.AddDatabase(DatabaseName)
    .WithHealthCheck("database-schema")
    .WithCommand(
        "rebuild-database",
        "Rebuild database",
        async context =>
        {
            var logger = context.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseBootstrapper");
            var serverConnectionString = await sql.Resource.GetConnectionStringAsync(context.CancellationToken);
            await bootstrapper.EnsureAsync(serverConnectionString!, DatabaseName, forceRebuild: true, logger, context.CancellationToken);
            return CommandResults.Success();
        })
    .WithCommand(
        "run-seed",
        "Run seed script",
        async context =>
        {
            var logger = context.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseBootstrapper");
            var serverConnectionString = await sql.Resource.GetConnectionStringAsync(context.CancellationToken);
            await bootstrapper.SeedAsync(serverConnectionString!, DatabaseName, logger, context.CancellationToken);
            return CommandResults.Success();
        });

// Subscribe on the SQL server resource, not the database (subscribing on the database would deadlock with its health check).
builder.Eventing.Subscribe<ResourceReadyEvent>(sql.Resource, async (@event, cancellationToken) =>
{
    var logger = @event.Services.GetRequiredService<ILoggerFactory>().CreateLogger("DatabaseBootstrapper");
    var serverConnectionString = await sql.Resource.GetConnectionStringAsync(cancellationToken);

    logger.LogInformation("Preparing database {Database}.", DatabaseName);
    await bootstrapper.EnsureAsync(serverConnectionString!, DatabaseName, forceRebuild: false, logger, cancellationToken);
    logger.LogInformation("Database {Database} is ready.", DatabaseName);
});

var mailpit = builder.AddMailPit("mailpit")
    .WithImageTag("v1.31.6");

var api = builder.AddProject<Projects.Irb_WebApi>("api")
    .WithReference(database)
    .WithReference(mailpit)
    .WaitFor(database)
    .WaitFor(mailpit)
    .WithHttpHealthCheck("/health/ready")
    .WithUrlForEndpoint("https", _ => new ResourceUrlAnnotation { Url = "/scalar", DisplayText = "Scalar (API docs)" });

// Fixed port 3000 and not proxied, so the browser origin matches the API CORS setting.
builder.AddJavaScriptApp("client-web", "../../../Client-Web", runScriptName: "start")
    .WithHttpEndpoint(port: 3000, env: "PORT", isProxied: false)
    .WithHttpHealthCheck("/")
    .WithReference(api)
    .WaitForStart(api);

// Opt-in robot simulator for developing without physical hardware.
// Enable via: "RobotSimulator:Enabled": true and "RobotSimulator:ApiKey": "irb_..." in user-secrets/appsettings.
if (builder.Configuration["RobotSimulator:Enabled"] is "true" or "True")
{
    var simApiKey = builder.Configuration["RobotSimulator:ApiKey"] ?? string.Empty;
    var simRobotId = builder.Configuration["RobotSimulator:RobotId"] ?? "0192b100-0000-7000-8000-000000000001";
    var simWsUrl = builder.Configuration["RobotSimulator:ServerWsUrl"] ?? "wss://localhost:7101/ws/robot";

    builder.AddProject<Projects.Irb_RobotSimulator>("robot-simulator")
        .WithEnvironment("RobotSimulator__ServerWsUrl", simWsUrl)
        .WithEnvironment("RobotSimulator__RobotId", simRobotId)
        .WithEnvironment("RobotSimulator__ApiKey", simApiKey)
        .WaitFor(api);
}

await builder.Build().RunAsync();
