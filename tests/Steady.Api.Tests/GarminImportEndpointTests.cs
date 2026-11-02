using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Steady.Api.Tests.Infrastructure;

namespace Steady.Api.Tests;

[Collection(ApiTestCollection.Name)]
public sealed class GarminImportEndpointTests(CustomWebApplicationFactory factory)
{
    [Fact]
    public async Task Importacao_e_idempotente_e_aparece_no_historico_do_titular()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var payload = new { version = 1, activities = new[] { new { garminActivityId = "12345", startTimeLocal = "2026-10-25T09:30:42", distanceKm = 5.07, durationSeconds = 1824, averagePaceMinPerKm = 5.996, averageHeartRate = 164 } } };
        var first = await client.PostAsJsonAsync("/api/garmin-personal-imports", payload);
        first.EnsureSuccessStatusCode();
        var second = await client.PostAsJsonAsync("/api/garmin-personal-imports", payload);
        second.EnsureSuccessStatusCode();
        var history = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        history.GetArrayLength().Should().Be(1);
        history[0].GetProperty("source").GetString().Should().Be("Garmin");
        history[0].GetProperty("durationSeconds").GetDouble().Should().Be(1824);
        history[0].GetProperty("perceivedEffort").ValueKind.Should().Be(JsonValueKind.Null);
    }

    [Fact]
    public async Task Concorrencia_e_isolamento_por_corredor()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        await client.GetAsync("/api/training-sessions");
        var other = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var payload = new { version = 1, activities = new[] { new { garminActivityId = "abc", startTimeLocal = "2026-10-25T09:30:42" } } };
        var responses = await Task.WhenAll(Enumerable.Range(0, 3).Select(_ => client.PostAsJsonAsync("/api/garmin-personal-imports", payload)));
        responses.Should().OnlyContain(r => r.IsSuccessStatusCode);
        var history = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        history.GetArrayLength().Should().Be(1);
        var otherHistory = await other.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        otherHistory.GetArrayLength().Should().Be(0);
        var response = await other.GetAsync("/api/training-sessions/" + history[0].GetProperty("id").GetString());
        response.StatusCode.Should().Be(System.Net.HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Dados_invalidos_nao_sao_gravados()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var payload = new { version = 1, activities = new[] { new { garminActivityId = "abc", startTimeLocal = "2026-10-25T09:30:42", distanceKm = -5 } } };
        var response = await client.PostAsJsonAsync("/api/garmin-personal-imports", payload);
        response.StatusCode.Should().Be(System.Net.HttpStatusCode.BadRequest);
        var history = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        history.GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Importar_sem_sessao_e_rejeitado()
    {
        var client = factory.CreateClient();
        var response = await client.PostAsJsonAsync("/api/garmin-personal-imports", new { version = 1, activities = Array.Empty<object>() });
        response.StatusCode.Should().Be(System.Net.HttpStatusCode.Unauthorized);
    }

    [Fact]
    public async Task Importacao_sem_esforco_nao_altera_avaliacao_de_sobrecarga()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var before = await client.GetStringAsync("/api/overload-assessment");
        var payload = new { version = 1, activities = new[] { new { garminActivityId = "sem-esforco", startTimeLocal = "2026-10-25T09:30:42", distanceKm = 5.07, durationSeconds = 1824 } } };
        (await client.PostAsJsonAsync("/api/garmin-personal-imports", payload)).EnsureSuccessStatusCode();
        var after = await client.GetStringAsync("/api/overload-assessment");
        after.Should().Be(before);
        var history = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        var id = history[0].GetProperty("id").GetString();
        var detail = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions/" + id);
        detail.GetProperty("source").GetString().Should().Be("Garmin");
        detail.GetProperty("perceivedEffort").ValueKind.Should().Be(JsonValueKind.Null);
        detail.GetProperty("durationSeconds").GetDouble().Should().Be(1824);
    }

    [Fact]
    public async Task Lote_acima_do_limite_nao_grava_nada()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var activities = Enumerable.Range(1, 101).Select(i => new { garminActivityId = i.ToString(), startTimeLocal = "2026-10-25T09:30:42" }).ToArray();
        var response = await client.PostAsJsonAsync("/api/garmin-personal-imports", new { version = 1, activities });
        response.StatusCode.Should().Be(System.Net.HttpStatusCode.BadRequest);
        (await client.GetFromJsonAsync<JsonElement>("/api/training-sessions")).GetArrayLength().Should().Be(0);
    }

    [Fact]
    public async Task Corrida_manual_semelhante_continua_separada()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var manual = new { date = "2026-10-25", distanceKm = 5.07, durationMinutes = 30, averagePaceMinPerKm = 5.996, perceivedEffort = 5 };
        (await client.PostRegistroAsync("/api/running-sessions", manual)).EnsureSuccessStatusCode();
        var import = new { version = 1, activities = new[] { new { garminActivityId = "manual-check", startTimeLocal = "2026-10-25T09:30:42", distanceKm = 5.07, durationSeconds = 1824 } } };
        (await client.PostAsJsonAsync("/api/garmin-personal-imports", import)).EnsureSuccessStatusCode();
        var history = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        history.GetArrayLength().Should().Be(2);
        history.EnumerateArray().Count(x => x.GetProperty("source").ValueKind == JsonValueKind.String).Should().Be(1);
    }

    [Fact]
    public async Task Parciais_complementam_corrida_existente_e_conflito_nao_sobrescreve()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var old = new { version = 1, activities = new[] { new { garminActivityId = "split-1", startTimeLocal = "2026-10-25T09:30:42", distanceKm = 1.4, durationSeconds = 504 } } };
        (await client.PostAsJsonAsync("/api/garmin-personal-imports", old)).EnsureSuccessStatusCode();
        object payload(double duration) => new { version = 2, activities = new[] { new {
            garminActivityId = "split-1", startTimeLocal = "2026-10-25T09:30:42", distanceKm = 1.4, durationSeconds = 504,
            splitStatus = "available", splits = new[] {
                new { distanceMeters = 1000d, durationSeconds = duration, available = true, estimated = false },
                new { distanceMeters = 400d, durationSeconds = 144d, available = true, estimated = false }
            }
        } } };
        var first = await client.PostAsJsonAsync("/api/garmin-personal-imports", payload(360));
        first.EnsureSuccessStatusCode();
        var second = await client.PostAsJsonAsync("/api/garmin-personal-imports", payload(360));
        second.EnsureSuccessStatusCode();
        (await second.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("conflicts").GetInt32().Should().Be(0);
        var conflict = await client.PostAsJsonAsync("/api/garmin-personal-imports", payload(350));
        conflict.EnsureSuccessStatusCode();
        (await conflict.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("conflicts").GetInt32().Should().Be(1);
        var history = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions");
        history.GetArrayLength().Should().Be(1);
        var detail = await client.GetFromJsonAsync<JsonElement>("/api/training-sessions/" + history[0].GetProperty("id").GetString());
        var splits = detail.GetProperty("garminSplits");
        splits.GetArrayLength().Should().Be(2);
        splits[0].GetProperty("durationSeconds").GetDouble().Should().Be(360);
        splits[1].GetProperty("distanceMeters").GetDouble().Should().Be(400);
        var other = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var protectedDetail = await other.GetAsync("/api/training-sessions/" + history[0].GetProperty("id").GetString());
        protectedDetail.StatusCode.Should().Be(System.Net.HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task Parciais_adulterados_sao_rejeitados_sem_gravar_corrida()
    {
        var client = factory.CreateClient().AsCorredor($"garmin-{Guid.NewGuid()}");
        var invalid = new { version = 2, activities = new[] { new {
            garminActivityId = "bad", startTimeLocal = "2026-10-25T09:30:42", splitStatus = "available",
            splits = new[] { new { distanceMeters = 500d, durationSeconds = 300d, available = true, estimated = false },
                             new { distanceMeters = 1000d, durationSeconds = 300d, available = true, estimated = false } }
        } } };
        var response = await client.PostAsJsonAsync("/api/garmin-personal-imports", invalid);
        response.StatusCode.Should().Be(System.Net.HttpStatusCode.BadRequest);
        (await client.GetFromJsonAsync<JsonElement>("/api/training-sessions")).GetArrayLength().Should().Be(0);
    }
}
