using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Steady.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddGarminRunningActivities : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "garmin_running_activities",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    CorredorId = table.Column<Guid>(type: "uuid", nullable: false),
                    GarminActivityId = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: false),
                    StartTimeLocal = table.Column<DateTime>(type: "timestamp without time zone", nullable: false),
                    DistanceKm = table.Column<double>(type: "double precision", nullable: true),
                    DurationSeconds = table.Column<double>(type: "double precision", nullable: true),
                    AveragePaceMinPerKm = table.Column<double>(type: "double precision", nullable: true),
                    AverageHeartRate = table.Column<double>(type: "double precision", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_garmin_running_activities", x => x.Id);
                    table.ForeignKey(
                        name: "FK_garmin_running_activities_corredores_CorredorId",
                        column: x => x.CorredorId,
                        principalTable: "corredores",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_garmin_running_activities_CorredorId_GarminActivityId",
                table: "garmin_running_activities",
                columns: new[] { "CorredorId", "GarminActivityId" },
                unique: true);

            migrationBuilder.Sql("ALTER TABLE garmin_running_activities ENABLE ROW LEVEL SECURITY;");
            migrationBuilder.Sql("REVOKE ALL ON garmin_running_activities FROM PUBLIC;");
            migrationBuilder.Sql("""
                DO $$ BEGIN
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                    REVOKE ALL ON garmin_running_activities FROM anon;
                  END IF;
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                    REVOKE ALL ON garmin_running_activities FROM authenticated;
                  END IF;
                END $$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "garmin_running_activities");
        }
    }
}
