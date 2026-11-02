namespace Steady.Infrastructure.Persistence;

public sealed class GarminRunningSplitsEntity
{
    public Guid Id { get; set; }
    public Guid GarminRunningActivityId { get; set; }
    public string SplitsJson { get; set; } = "[]";
}
