namespace Steady.Infrastructure.Persistence;

public sealed class GarminRunningActivityEntity
{
    public Guid Id { get; set; }
    public Guid CorredorId { get; set; }
    public string GarminActivityId { get; set; } = "";
    public DateTime StartTimeLocal { get; set; }
    public double? DistanceKm { get; set; }
    public double? DurationSeconds { get; set; }
    public double? AveragePaceMinPerKm { get; set; }
    public double? AverageHeartRate { get; set; }
}
