using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace Irb.AppHost.Database;

/// <summary>
/// Builds the schema from the .sqlproj table scripts listed in Scripts_Core.txt and applies it.
/// Shared with the integration tests (linked file), so keep it free of Aspire types.
/// </summary>
internal static partial class DatabaseSchemaScript
{
    public const string HashTable = "[dbo].[__SchemaHash]";

    public static string FindDatabaseFolder(string startDirectory)
    {
        var directory = new DirectoryInfo(startDirectory);

        while (directory is not null)
        {
            var candidate = Path.Combine(directory.FullName, "Code", "Database");
            if (File.Exists(Path.Combine(candidate, "Scripts_Core.txt")))
            {
                return candidate;
            }

            directory = directory.Parent;
        }

        throw new DirectoryNotFoundException($"Could not find Code/Database/Scripts_Core.txt above '{startDirectory}'.");
    }

    public static string BuildSchemaScript(string databaseFolder)
    {
        var projectFolder = Path.Combine(databaseFolder, "Irb.Database");
        var builder = new StringBuilder();

        foreach (var line in File.ReadAllLines(Path.Combine(databaseFolder, "Scripts_Core.txt")))
        {
            var relativePath = line.Trim();
            if (relativePath.Length == 0 || relativePath.StartsWith('#'))
            {
                continue;
            }

            builder.AppendLine(File.ReadAllText(Path.Combine(projectFolder, relativePath)));
            builder.AppendLine("GO");
        }

        // Normalize line endings so the hash is the same on Windows and Linux checkouts.
        return builder.ToString().Replace("\r\n", "\n", StringComparison.Ordinal);
    }

    public static string ReadSeedScript(string databaseFolder) =>
        File.ReadAllText(Path.Combine(databaseFolder, "Irb.Database", "Seed", "Seed.sql"));

    public static string ComputeHash(string script) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(script)));

    public static async Task<string?> ReadStoredHashAsync(string connectionString, CancellationToken cancellationToken)
    {
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);

        await using var command = connection.CreateCommand();
        command.CommandText = $"IF OBJECT_ID(N'{HashTable}') IS NOT NULL SELECT TOP (1) [Hash] FROM {HashTable};";

        return await command.ExecuteScalarAsync(cancellationToken) as string;
    }

    public static async Task RebuildAsync(string connectionString, string schemaScript, CancellationToken cancellationToken)
    {
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);

        await ExecuteBatchesAsync(connection, DropAllTablesScript, cancellationToken);
        await ExecuteBatchesAsync(connection, schemaScript, cancellationToken);

        var hash = ComputeHash(schemaScript);
        await ExecuteBatchesAsync(
            connection,
            $"CREATE TABLE {HashTable} ([Hash] NVARCHAR(64) NOT NULL);\nGO\nINSERT INTO {HashTable} ([Hash]) VALUES (N'{hash}');",
            cancellationToken);
    }

    public static async Task RunScriptAsync(string connectionString, string script, CancellationToken cancellationToken)
    {
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);

        await ExecuteBatchesAsync(connection, script, cancellationToken);
    }

    private static async Task ExecuteBatchesAsync(SqlConnection connection, string script, CancellationToken cancellationToken)
    {
        foreach (var batch in GoSeparator().Split(script))
        {
            if (string.IsNullOrWhiteSpace(batch))
            {
                continue;
            }

            await using var command = connection.CreateCommand();
            command.CommandText = batch;
            command.CommandTimeout = 120;
            await command.ExecuteNonQueryAsync(cancellationToken);
        }
    }

    private const string DropAllTablesScript = """
        DECLARE @sql NVARCHAR(MAX) = N'';
        SELECT @sql += N'ALTER TABLE ' + QUOTENAME(OBJECT_SCHEMA_NAME(parent_object_id)) + N'.' + QUOTENAME(OBJECT_NAME(parent_object_id))
                     + N' DROP CONSTRAINT ' + QUOTENAME(name) + N';'
        FROM sys.foreign_keys;
        EXEC sp_executesql @sql;
        GO
        DECLARE @sql NVARCHAR(MAX) = N'';
        SELECT @sql += N'DROP TABLE ' + QUOTENAME(SCHEMA_NAME(schema_id)) + N'.' + QUOTENAME(name) + N';'
        FROM sys.tables WHERE is_ms_shipped = 0;
        EXEC sp_executesql @sql;
        GO
        """;

    [GeneratedRegex(@"^\s*GO\s*;?\s*$", RegexOptions.Multiline | RegexOptions.IgnoreCase)]
    private static partial Regex GoSeparator();
}
