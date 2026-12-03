#:package Npgsql@9.0.3

// Aplica scripts/supabase-lockdown.sql sem psql nem Docker (o Windows não tem nenhum dos dois).
// Uso: dotnet run scripts/supabase-lockdown.cs   (lê ConnectionStrings__SteadyDb do ambiente)
using Npgsql;

var conn = Environment.GetEnvironmentVariable("ConnectionStrings__SteadyDb");
if (string.IsNullOrWhiteSpace(conn))
{
    Console.Error.WriteLine("ConnectionStrings__SteadyDb não definida");
    return 1;
}

var sqlPath = Path.Combine(AppContext.GetData("EntryPointFileDirectoryPath") as string ?? "scripts", "supabase-lockdown.sql");
var sql = File.ReadAllText(sqlPath);

await using var db = new NpgsqlConnection(conn);
db.Notice += (_, e) => Console.WriteLine($"  {e.Notice.MessageText}");
await db.OpenAsync();
await using var cmd = new NpgsqlCommand(sql, db);
await cmd.ExecuteNonQueryAsync();
return 0;
