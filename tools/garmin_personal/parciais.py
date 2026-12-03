"""Cálculo de parciais a partir de distância e tempo da atividade."""
import math
from datetime import datetime, timezone

# O relógio pode gravar a primeira amostra alguns metros após o início do cronômetro.
MAX_START_OFFSET_METERS = 20


class InsufficientData(ValueError):
    pass


def boundary(records, events, target):
    for timestamp, distance in records:
        if distance == target:
            return timestamp, False
    for (t1, d1), (t2, d2) in zip(records, records[1:]):
        if (d1 < target < d2 and t2 - t1 <= 30 and
                not any(t1 < at < t2 for at, _ in events) and
                active_seconds(t1, t2, events) == t2 - t1):
            return t1 + (target - d1) / (d2 - d1) * (t2 - t1), True
    return None, False


def calculate_splits(records, events):
    if (len(records) < 2 or not events or events[0][1] != 'start' or
            events[0][0] > records[0][0] or events[-1][0] < records[-1][0] or
            events[-1][1] != 'stop' or not 0 <= records[0][1] <= MAX_START_OFFSET_METERS):
        raise InsufficientData('Dados insuficientes de cronômetro ou distância.')
    if any(not math.isfinite(t) or not math.isfinite(d) or d < 0 for t, d in records):
        raise ValueError('Dados inválidos de distância.')
    if any(t2 <= t1 or d2 < d1 for (t1, d1), (t2, d2) in zip(records, records[1:])):
        raise ValueError('Dados inconsistentes de distância ou tempo.')
    if any(kind not in ('start', 'stop') for _, kind in events) or any(
        t2 < t1 or k1 == k2 for (t1, k1), (t2, k2) in zip(events, events[1:])
    ):
        raise ValueError('Eventos inválidos do cronômetro.')
    total = records[-1][1]
    if total <= 0 or total > 1000000:
        raise ValueError('Distância fora do limite.')
    targets = list(range(1000, int(total) + 1, 1000))
    if total % 1000:
        targets.append(total)
    offset = records[0][1] > 0
    boundaries = [(events[0][0], True, 0) if offset else (records[0][0], False, 0)]
    boundaries += [(*boundary(records, events, target), target) for target in targets]
    result = []
    for a, b in zip(boundaries, boundaries[1:]):
        duration = active_seconds(a[0], b[0], events) if a[0] is not None and b[0] is not None else None
        if duration is not None and duration <= 0:
            duration = None
        result.append({'distanceMeters': b[2] - a[2], 'durationSeconds': duration,
                       'available': duration is not None and duration > 0, 'estimated': a[1] or b[1]})
    return result


def active_seconds(first, last, events):
    active = False
    cursor = first
    total = 0
    for timestamp, kind in events:
        if timestamp <= first:
            active = kind == 'start'
            continue
        if timestamp >= last:
            break
        if active:
            total += timestamp - cursor
        cursor = timestamp
        active = kind == 'start'
    return total + (last - cursor if active else 0)


def timestamp_seconds(value):
    if not isinstance(value, datetime):
        raise ValueError('Horário inválido no arquivo FIT.')
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    try:
        return value.timestamp()
    except (ValueError, OverflowError, OSError):
        raise ValueError('Horário inválido no arquivo FIT.') from None


def from_messages(messages):
    if len(messages.get('session_mesgs', [])) > 1:
        raise ValueError('Atividade com múltiplas sessões não suportada.')
    records = []
    for item in messages.get('record_mesgs', []):
        if item.get('distance') is None:
            continue
        timestamp = item.get('timestamp')
        if timestamp is None:
            raise ValueError('Registro sem horário.')
        records.append((timestamp_seconds(timestamp), item['distance']))
    events = []
    for item in messages.get('event_mesgs', []):
        if item.get('event') != 'timer':
            continue
        kind = item.get('event_type')
        if kind == 'start':
            state = 'start'
        elif kind in ('stop', 'stop_all', 'stop_disable', 'stop_disable_all'):
            state = 'stop'
        else:
            continue
        timestamp = item.get('timestamp')
        if timestamp is None:
            raise ValueError('Evento sem horário.')
        events.append((timestamp_seconds(timestamp), state))
    return calculate_splits(records, events)


def diagnose_messages(messages):
    """Resume somente o necessário para diagnosticar a leitura, sem GPS ou biometria."""
    raw_records = messages.get('record_mesgs', [])
    records = [item for item in raw_records if isinstance(item, dict) and item.get('distance') is not None]
    events = [item for item in messages.get('event_mesgs', []) if isinstance(item, dict) and item.get('event') == 'timer']
    kinds = [item.get('event_type') for item in events]
    allowed_kinds = {'start', 'stop', 'stop_all', 'stop_disable', 'stop_disable_all'}
    first_distance = records[0].get('distance') if records else None
    if not isinstance(first_distance, (int, float)) or isinstance(first_distance, bool) or not math.isfinite(first_distance):
        first_distance = None
    result = {
        'sessoes': len(messages.get('session_mesgs', [])),
        'registros_com_distancia': len(records),
        'primeira_distancia_m': first_distance,
        'eventos_cronometro': len(events),
        'tipos_evento': sorted({kind if kind in allowed_kinds else 'outro' for kind in kinds if isinstance(kind, str)}),
        'resultado': 'indisponivel',
    }
    if records and events:
        first_record, last_record = records[0].get('timestamp'), records[-1].get('timestamp')
        first_event, last_event = events[0].get('timestamp'), events[-1].get('timestamp')
        if all(isinstance(value, datetime) for value in (first_record, last_record, first_event, last_event)):
            result['evento_inicial_depois_do_primeiro_registro'] = timestamp_seconds(first_event) > timestamp_seconds(first_record)
            result['evento_final_antes_do_ultimo_registro'] = timestamp_seconds(last_event) < timestamp_seconds(last_record)
    try:
        distances = [float(item['distance']) for item in records]
        timestamps = [timestamp_seconds(item.get('timestamp')) for item in records]
        result['distancias_regressivas'] = sum(right < left for left, right in zip(distances, distances[1:]))
        result['horarios_nao_crescentes'] = sum(right <= left for left, right in zip(timestamps, timestamps[1:]))
        states = ['start' if kind == 'start' else 'stop' for kind in kinds if kind in ('start', 'stop', 'stop_all', 'stop_disable', 'stop_disable_all')]
        result['eventos_repetidos'] = sum(left == right for left, right in zip(states, states[1:]))
    except (TypeError, ValueError, OverflowError):
        result['falha_leitura_registros'] = True
    try:
        splits = from_messages(messages)
        result['resultado'] = 'calculado' if any(split['available'] for split in splits) else 'sem_parciais_validos'
        result['parciais_calculados'] = sum(split['available'] for split in splits)
        result['parciais_indisponiveis'] = sum(not split['available'] for split in splits)
    except InsufficientData:
        result['resultado'] = 'dados_insuficientes'
    except (ValueError, TypeError, ArithmeticError):
        result['resultado'] = 'dados_invalidos'
    return result
