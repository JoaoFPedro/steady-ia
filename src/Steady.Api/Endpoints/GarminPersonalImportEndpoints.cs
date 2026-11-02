using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using Steady.Api.Auth;
using Steady.Infrastructure.Persistence;

namespace Steady.Api.Endpoints;

public sealed record GarminPersonalImport(int Version, List<GarminPersonalActivity?>? Activities);
public sealed record GarminPersonalActivity(string? GarminActivityId, string? StartTimeLocal,
    double? DistanceKm, double? DurationSeconds, double? AveragePaceMinPerKm, double? AverageHeartRate);

public static class GarminPersonalImportEndpoints
{
    private const int MaxActivities = 100;

    public static RouteGroupBuilder MapGarminPersonalImportEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/garmin-personal-imports", async (GarminPersonalImport input,
            CurrentCorredor runner, SteadyDbContext db, CancellationToken cancellationToken) =>
        {
            if (input.Version != 1 || input.Activities is null || input.Activities.Count > MaxActivities ||
                input.Activities.Any(item => !Valid(item)))
                return Results.BadRequest(new { error = "Dados de importação inválidos ou limite excedido." });

            var imported = 0;
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            foreach (var item in input.Activities.OfType<GarminPersonalActivity>())
            {
                var start = DateTime.Parse(item.StartTimeLocal!, CultureInfo.InvariantCulture, DateTimeStyles.None);
                var id = Guid.NewGuid();
                var startParameter = new NpgsqlParameter { NpgsqlDbType = NpgsqlDbType.Timestamp, Value = start };
                imported += await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO garmin_running_activities
                    ("Id", "CorredorId", "GarminActivityId", "StartTimeLocal", "DistanceKm", "DurationSeconds", "AveragePaceMinPerKm", "AverageHeartRate")
                    VALUES ({id}, {runner.Id}, {item.GarminActivityId}, {startParameter}, {item.DistanceKm}, {item.DurationSeconds}, {item.AveragePaceMinPerKm}, {item.AverageHeartRate})
                    ON CONFLICT ("CorredorId", "GarminActivityId") DO NOTHING
                    """, cancellationToken);
            }
            await transaction.CommitAsync(cancellationToken);
            return Results.Ok(new { imported, existing = input.Activities.Count - imported });
        });
        return group;
    }

    private static bool Valid(GarminPersonalActivity? item)
    {
        if (item is null || string.IsNullOrWhiteSpace(item.GarminActivityId) || item.GarminActivityId.Length > 128 ||
            !DateTime.TryParseExact(item.StartTimeLocal, new[] { "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss" },
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _) ||
            !ValidMetric(item.DistanceKm) || !ValidMetric(item.DurationSeconds) ||
            !ValidMetric(item.AveragePaceMinPerKm) || !ValidMetric(item.AverageHeartRate)) return false;
        return true;
    }

    private static bool ValidMetric(double? value) => value is null || (double.IsFinite(value.Value) && value.Value > 0);
}
