using Irb.AppHost.Database;
using Microsoft.Data.SqlClient;
using Testcontainers.MsSql;

namespace Irb.Core.IntegrationTests.Infrastructure;

/// <summary>
/// Starts one real SQL Server container for the whole test run and builds the schema from the .sqlproj scripts.
/// </summary>
[TestClass]
public sealed class SqlServerContainer
{
    private const string DatabaseName = "IRobotTests";

    private static MsSqlContainer? _container;

    public static string ConnectionString { get; private set; } = string.Empty;

    [AssemblyInitialize]
    public static async Task StartAsync(TestContext context)
    {
        _container = new MsSqlBuilder("mcr.microsoft.com/mssql/server:2022-latest").Build();
        await _container.StartAsync(context.CancellationToken);

        var serverConnectionString = _container.GetConnectionString();
        await using (var connection = new SqlConnection(serverConnectionString))
        {
            await connection.OpenAsync(context.CancellationToken);
            await using var command = connection.CreateCommand();
            command.CommandText = $"CREATE DATABASE [{DatabaseName}];";
            await command.ExecuteNonQueryAsync(context.CancellationToken);
        }

        ConnectionString = new SqlConnectionStringBuilder(serverConnectionString)
        {
            InitialCatalog = DatabaseName,
        }.ConnectionString;

        var databaseFolder = DatabaseSchemaScript.FindDatabaseFolder(AppContext.BaseDirectory);
        await DatabaseSchemaScript.RebuildAsync(
            ConnectionString,
            DatabaseSchemaScript.BuildSchemaScript(databaseFolder),
            context.CancellationToken);
    }

    [AssemblyCleanup]
    public static async Task StopAsync()
    {
        if (_container is not null)
        {
            await _container.DisposeAsync();
        }
    }

    public static async Task ResetAsync(CancellationToken cancellationToken)
    {
        const string script = """
            DELETE FROM [dbo].[Schedule];
            DELETE FROM [dbo].[CleaningRun];
            DELETE FROM [dbo].[Channel];
            DELETE FROM [dbo].[NoGoZone];
            DELETE FROM [dbo].[WorkArea];
            DELETE FROM [dbo].[Map];
            DELETE FROM [dbo].[Robot];
            """;

        await DatabaseSchemaScript.RunScriptAsync(ConnectionString, script, cancellationToken);
    }
}
