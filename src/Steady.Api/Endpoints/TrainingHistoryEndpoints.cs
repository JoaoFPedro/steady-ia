using Microsoft.EntityFrameworkCore;
using System.Text.Json;
using Steady.Infrastructure.Persistence;
using Steady.Api.Auth;
using Steady.Api.Contracts;
using Steady.Infrastructure.Repositories;

namespace Steady.Api.Endpoints;

public static class TrainingHistoryEndpoints
{
    public static RouteGroupBuilder MapTrainingHistoryEndpoints(this RouteGroupBuilder group)
    {
        group.MapGet("/training-sessions", async (
            SteadyDbContext db,
            IRunningSessionRepository runningRepository,
            IStrengthSessionRepository strengthRepository,
            ITrainingSheetRepository sheetRepository,
            CurrentCorredor currentCorredor,
            CancellationToken cancellationToken) =>
        {
            var runningEntities = await runningRepository.GetByCorredorIdAsync(currentCorredor.Id, cancellationToken);
            var strengthEntities = await strengthRepository.GetByCorredorIdAsync(currentCorredor.Id, cancellationToken);
            // A musculação feita pela ficha do personal vive em outra tabela
            // (`StrengthWorkoutExecution`, ADR-009) e não aparecia aqui: o
            // corredor não a via no histórico e o dia do plano nunca fechava.
            var executionEntities = await sheetRepository.GetExecutionsForRunnerAsync(
                currentCorredor.Id, cancellationToken);

            var garminEntities = await db.GarminRunningActivities.AsNoTracking()
                .Where(e => e.CorredorId == currentCorredor.Id).ToListAsync(cancellationToken);

            var sessions = runningEntities
                .Select(e => new TrainingSessionResponse(
                    e.Id, "Corrida", e.Date, e.DurationMinutes,
                    e.DistanceKm, e.AveragePaceMinPerKm, e.PerceivedEffort, null, null,
                    RegisteredAt: e.RegisteredAt))
                .Concat(strengthEntities.Select(e => new TrainingSessionResponse(
                    e.Id, "Musculacao", e.Date, e.DurationMinutes,
                    null, null, null, e.MuscleGroup.ToString(), e.Intensity.ToString(),
                    RegisteredAt: e.RegisteredAt)))
                .Concat(executionEntities.Select(e => new TrainingSessionResponse(
                    e.Id, "Musculacao", DateOnly.ParseExact(e.Date, "yyyy-MM-dd"),
                    null, null, null, null, null, null,
                    e.WorkoutType.ToString().ToLowerInvariant())))
                .Concat(garminEntities.Select(e => GarminResponse(e)))
                .OrderByDescending(s => s.Date)
                .ToList();

            return Results.Ok(sessions);
        });

        group.MapGet("/training-sessions/{id:guid}", async (
            Guid id,
            SteadyDbContext db,
            IRunningSessionRepository runningRepository,
            IStrengthSessionRepository strengthRepository,
            ITrainingSheetRepository sheetRepository,
            CurrentCorredor currentCorredor,
            CancellationToken cancellationToken) =>
        {
            var garmin = await db.GarminRunningActivities.AsNoTracking()
                .SingleOrDefaultAsync(e => e.CorredorId == currentCorredor.Id && e.Id == id, cancellationToken);
            if (garmin is not null)
            {
                var stored = await db.GarminRunningSplits.AsNoTracking()
                    .SingleOrDefaultAsync(e => e.GarminRunningActivityId == garmin.Id, cancellationToken);
                var splits = stored is null ? null : JsonSerializer.Deserialize<List<GarminSplit>>(stored.SplitsJson);
                return Results.Ok(GarminResponse(garmin) with { GarminSplits = splits });
            }

            var running = await runningRepository.GetByIdAsync(currentCorredor.Id, id, cancellationToken);
            if (running is not null)
                return Results.Ok(new TrainingSessionResponse(
                    running.Id, "Corrida", running.Date, running.DurationMinutes,
                    running.DistanceKm, running.AveragePaceMinPerKm, running.PerceivedEffort, null, null,
                    RegisteredAt: running.RegisteredAt));

            var strength = await strengthRepository.GetByIdAsync(currentCorredor.Id, id, cancellationToken);
            if (strength is not null)
                return Results.Ok(new TrainingSessionResponse(
                    strength.Id, "Musculacao", strength.Date, strength.DurationMinutes,
                    null, null, null, strength.MuscleGroup.ToString(), strength.Intensity.ToString(),
                    RegisteredAt: strength.RegisteredAt));

            var execution = await sheetRepository.GetExecutionForRunnerAsync(
                currentCorredor.Id, id, cancellationToken);
            if (execution is not null)
                return Results.Ok(new TrainingSessionResponse(
                    execution.Id, "Musculacao", DateOnly.ParseExact(execution.Date, "yyyy-MM-dd"),
                    null, null, null, null, null, null,
                    execution.WorkoutType.ToString().ToLowerInvariant(),
                    Exercises: TrainingSheetMapping.RespondExercises(execution.DetailsJson)));

            return Results.NotFound();
        });

        return group;
    }

    private static TrainingSessionResponse GarminResponse(GarminRunningActivityEntity e) =>
        new(e.Id, "Corrida", DateOnly.FromDateTime(e.StartTimeLocal), null,
            e.DistanceKm, e.AveragePaceMinPerKm, null, null, null,
            Source: "Garmin", DurationSeconds: e.DurationSeconds, AverageHeartRate: e.AverageHeartRate);
}
