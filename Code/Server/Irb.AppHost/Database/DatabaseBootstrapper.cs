using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging;

namespace Irb.AppHost.Database;

/// <summary>
/// Keeps the local database in line with the .sqlproj: rebuild when the scripts changed, then seed.
/// </summary>
internal sealed class DatabaseBootstrapper(string databaseFolder)
{
    private const int DatabaseAlreadyExists = 1801;

    private readonly TaskCompletionSource _ready = new(TaskCreationOptions.RunContinuationsAsynchronously);

    public bool IsReady => _ready.Task.IsCompletedSuccessfully;

    public async Task EnsureAsync(
        string serverConnectionString,
        string databaseName,
        bool forceRebuild,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        try
        {
            await CreateDatabaseIfMissingAsync(serverConnectionString, databaseName, cancellationToken);

            var databaseConnectionString = new SqlConnectionStringBuilder(serverConnectionString)
            {
                InitialCatalog = databaseName,
            }.ConnectionString;

            var schemaScript = DatabaseSchemaScript.BuildSchemaScript(databaseFolder);
            var expectedHash = DatabaseSchemaScript.ComputeHash(schemaScript);
            var storedHash = await DatabaseSchemaScript.ReadStoredHashAsync(databaseConnectionString, cancellationToken);

            if (forceRebuild || !string.Equals(storedHash, expectedHash, StringComparison.Ordinal))
            {
                logger.LogInformation("Schema changed (or rebuild requested): dropping and rebuilding {Database}.", databaseName);
                await DatabaseSchemaScript.RebuildAsync(databaseConnectionString, schemaScript, cancellationToken);
            }
            else
            {
                logger.LogInformation("Schema unchanged: keeping the data in {Database}.", databaseName);
            }

            await DatabaseSchemaScript.RunScriptAsync(
                databaseConnectionString,
                DatabaseSchemaScript.ReadSeedScript(databaseFolder),
                cancellationToken);

            _ready.TrySetResult();
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Preparing database {Database} failed.", databaseName);
            throw;
        }
    }

    public async Task SeedAsync(
        string serverConnectionString,
        string databaseName,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        var databaseConnectionString = new SqlConnectionStringBuilder(serverConnectionString)
        {
            InitialCatalog = databaseName,
        }.ConnectionString;

        logger.LogInformation("Running the seed script on {Database}.", databaseName);
        await DatabaseSchemaScript.RunScriptAsync(
            databaseConnectionString,
            DatabaseSchemaScript.ReadSeedScript(databaseFolder),
            cancellationToken);
        logger.LogInformation("Seed script finished on {Database}.", databaseName);
    }

    private static async Task CreateDatabaseIfMissingAsync(string serverConnectionString, string databaseName, CancellationToken cancellationToken)
    {
        await using var connection = new SqlConnection(serverConnectionString);
        await connection.OpenAsync(cancellationToken);

        await using var command = connection.CreateCommand();
        command.CommandText = $"IF DB_ID(@name) IS NULL CREATE DATABASE {new SqlCommandBuilder().QuoteIdentifier(databaseName)};";
        command.Parameters.AddWithValue("@name", databaseName);

        try
        {
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
        catch (SqlException exception) when (exception.Number == DatabaseAlreadyExists)
        {
            // Aspire may have created it a moment earlier; that is fine.
        }
    }
}
