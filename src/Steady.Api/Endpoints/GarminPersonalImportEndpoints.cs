using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using NpgsqlTypes;
using Steady.Api.Auth;
using Steady.Api.Contracts;
using Steady.Infrastructure.Persistence;

namespace Steady.Api.Endpoints;

public sealed record GarminPersonalImport(int Version, List<GarminPersonalActivity?>? Activities);
public sealed record GarminPersonalActivity(string? GarminActivityId, string? StartTimeLocal,
    double? DistanceKm, double? DurationSeconds, double? AveragePaceMinPerKm, double? AverageHeartRate,
    string? SplitStatus = null, List<GarminSplit?>? Splits = null);

public static class GarminPersonalImportEndpoints
{
    private const int MaxActivities = 100;
    private const int MaxSplits = 1000;

    public static RouteGroupBuilder MapGarminPersonalImportEndpoints(this RouteGroupBuilder group)
    {
        group.MapPost("/garmin-personal-imports", async (GarminPersonalImport input,
            CurrentCorredor runner, SteadyDbContext db, CancellationToken cancellationToken) =>
        {
            if (input.Version is not (1 or 2) || input.Activities is null || input.Activities.Count > MaxActivities ||
                input.Activities.Any(item => !Valid(item, input.Version)))
                return Results.BadRequest(new { error = "Dados de importação inválidos ou limite excedido." });

            var imported = 0;
            var enriched = 0;
            var conflicts = 0;
            var unavailable = 0;
            var failures = 0;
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
                if (input.Version != 2) continue;
                if (item.SplitStatus != "available")
                {
                    if (item.SplitStatus == "insufficient") unavailable++;
                    else failures++;
                    continue;
                }
                var activityId = await db.GarminRunningActivities.AsNoTracking()
                    .Where(x => x.CorredorId == runner.Id && x.GarminActivityId == item.GarminActivityId)
                    .Select(x => x.Id).SingleAsync(cancellationToken);
                var splits = item.Splits!.OfType<GarminSplit>().ToList();
                var json = JsonSerializer.Serialize(splits);
                var jsonParam = new NpgsqlParameter { NpgsqlDbType = NpgsqlDbType.Jsonb, Value = json };
                var splitId = Guid.NewGuid();
                var inserted = await db.Database.ExecuteSqlInterpolatedAsync($"""
                    INSERT INTO garmin_running_splits ("Id", "GarminRunningActivityId", "SplitsJson")
                    VALUES ({splitId}, {activityId}, {jsonParam})
                    ON CONFLICT ("GarminRunningActivityId") DO NOTHING
                    """, cancellationToken);
                if (inserted == 1) { enriched++; continue; }
                var stored = await db.GarminRunningSplits.AsNoTracking()
                    .Where(x => x.GarminRunningActivityId == activityId).Select(x => x.SplitsJson)
                    .SingleAsync(cancellationToken);
                var existing = JsonSerializer.Deserialize<List<GarminSplit>>(stored);
                if (existing is null || !existing.SequenceEqual(splits)) conflicts++;
            }
            await transaction.CommitAsync(cancellationToken);
            return Results.Ok(new { imported, existing = input.Activities.Count - imported, enriched, conflicts, unavailable, failures });
        });
        return group;
    }

    private static bool Valid(GarminPersonalActivity? item, int version)
    {
        if (item is null || string.IsNullOrWhiteSpace(item.GarminActivityId) || item.GarminActivityId.Length > 128 ||
            !DateTime.TryParseExact(item.StartTimeLocal, new[] { "yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd'T'HH:mm:ss" },
                CultureInfo.InvariantCulture, DateTimeStyles.None, out _) ||
            !ValidMetric(item.DistanceKm) || !ValidMetric(item.DurationSeconds) ||
            !ValidMetric(item.AveragePaceMinPerKm) || !ValidMetric(item.AverageHeartRate)) return false;
        if (version == 1) return true;
        if (item.SplitStatus is not ("available" or "insufficient" or "invalid" or "download_failed") ||
            item.Splits is null || item.Splits.Count > MaxSplits) return false;
        if (item.SplitStatus == "available" && !item.Splits.Any(x => x?.Available == true)) return false;
        if (item.SplitStatus is "invalid" or "download_failed" && item.Splits.Count != 0) return false;
        if (item.SplitStatus == "insufficient" && item.Splits.Any(x => x?.Available == true)) return false;
        for (var index = 0; index < item.Splits.Count; index++)
        {
            var split = item.Splits[index];
            if (split is null || !double.IsFinite(split.DistanceMeters) || split.DistanceMeters <= 0 ||
                split.DistanceMeters > 1000 || (index < item.Splits.Count - 1 && split.DistanceMeters != 1000) ||
                (split.Available ? !ValidMetric(split.DurationSeconds) || split.DurationSeconds is null : split.DurationSeconds is not null)) return false;
        }
        return true;
    }

    private static bool ValidMetric(double? value) => value is null || (double.IsFinite(value.Value) && value.Value > 0);
}
