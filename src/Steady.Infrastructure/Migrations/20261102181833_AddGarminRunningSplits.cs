using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Steady.Infrastructure.Migrations
{
    /// <inheritdoc />
    public partial class AddGarminRunningSplits : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "garmin_running_splits",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    GarminRunningActivityId = table.Column<Guid>(type: "uuid", nullable: false),
                    SplitsJson = table.Column<string>(type: "jsonb", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_garmin_running_splits", x => x.Id);
                    table.ForeignKey(
                        name: "FK_garmin_running_splits_garmin_running_activities_GarminRunni~",
                        column: x => x.GarminRunningActivityId,
                        principalTable: "garmin_running_activities",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_garmin_running_splits_GarminRunningActivityId",
                table: "garmin_running_splits",
                column: "GarminRunningActivityId",
                unique: true);
            migrationBuilder.Sql("ALTER TABLE garmin_running_splits ENABLE ROW LEVEL SECURITY;");
            migrationBuilder.Sql("REVOKE ALL ON garmin_running_splits FROM PUBLIC;");
            migrationBuilder.Sql("""
                DO $$ BEGIN
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
                    REVOKE ALL ON garmin_running_splits FROM anon;
                  END IF;
                  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
                    REVOKE ALL ON garmin_running_splits FROM authenticated;
                  END IF;
                END $$;
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "garmin_running_splits");
        }
    }
}
