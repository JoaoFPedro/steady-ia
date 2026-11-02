namespace Steady.Api.Contracts;

public sealed record GarminSplit(double DistanceMeters, double? DurationSeconds, bool Available, bool Estimated);
