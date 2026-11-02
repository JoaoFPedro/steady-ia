"""Consulta local de corridas pela Garmin Connect Personal API."""
import json
import math
import os
import re
import sys
from datetime import date, datetime, timedelta
from urllib import error, parse, request

BASE = 'https://personal.connectapi.garmin.com'
PAGE_SIZE = 50
MAX_PAGES = 100

class ConsultaError(Exception):
    pass


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def call(path, authorization, method='GET'):
    try:
        req = request.Request(BASE + path, method=method, headers={'Authorization': authorization, 'Accept': '*/*' if method == 'POST' else 'application/json'})
        with request.build_opener(NoRedirect).open(req, timeout=20) as response:
            return response.read().decode('utf-8')
    except error.HTTPError as exc:
        if exc.code in (401, 403):
            raise ConsultaError(f'Autenticação Garmin rejeitada (HTTP {exc.code}). Verifique sua chave pessoal.') from None
        stage = 'obter token' if method == 'POST' else 'consultar atividades'
        raise ConsultaError(f'Falha ao {stage} na Garmin (HTTP {exc.code}).') from None
    except UnicodeError:
        raise ConsultaError('Resposta inválida da Garmin.') from None
    except (error.URLError, TimeoutError, OSError, ValueError):
        raise ConsultaError('Falha de rede ou serviço Garmin. Tente novamente.') from None


def authenticate(key):
    token = call('/personalapitoken-service/personal-api/personal-api-key/token', 'ApiKey ' + key, 'POST').strip()
    if not re.fullmatch(r'[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', token):
        raise ConsultaError('Resposta inválida da Garmin ao obter token.')
    return token


def fetch_page(token, start, first, last):
    query = parse.urlencode({'start': start, 'limit': PAGE_SIZE, 'startDate': first.isoformat(), 'endDate': last.isoformat(), 'activityType': 'running'})
    try:
        page = json.loads(call('/activitylist-service/activities/search/activities?' + query, 'Bearer ' + token))
    except (ValueError, TypeError):
        raise ConsultaError('Resposta inválida da Garmin ao consultar atividades.') from None
    if not isinstance(page, list):
        raise ConsultaError('Resposta inválida da Garmin ao consultar atividades.')
    return page


def get_runs(token, today):
    first = today - timedelta(days=14)
    runs, seen = [], set()
    for index in range(MAX_PAGES):
        page = fetch_page(token, index * PAGE_SIZE, first, today)
        for item in page:
            if not isinstance(item, dict) or not isinstance(item.get('activityType'), dict):
                raise ConsultaError('Resposta inválida da Garmin ao consultar atividades.')
            kind = item['activityType']
            if kind.get('typeKey') != 'running' and kind.get('parentTypeId') != 1 and not str(kind.get('typeKey', '')).endswith('_running'):
                continue
            try:
                day = datetime.fromisoformat(item['startTimeLocal']).date()
                identifier = item['activityId']
                if isinstance(identifier, bool) or not isinstance(identifier, (int, str)) or not str(identifier).strip():
                    raise ValueError()
            except (KeyError, TypeError, ValueError):
                raise ConsultaError('Resposta inválida da Garmin ao consultar atividades.') from None
            if first <= day <= today and str(identifier) not in seen:
                seen.add(str(identifier))
                runs.append(item)
        if len(page) < PAGE_SIZE:
            return runs
    raise ConsultaError('Limite de páginas atingido; consulta incompleta.')


def positive(value):
    return value if isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value > 0 else None


def clock(seconds):
    seconds = round(seconds)
    return f'{seconds // 60}:{seconds % 60:02}'


def format_run(item):
    meters = positive(item.get('distance'))
    seconds = positive(item.get('duration'))
    heart = positive(item.get('averageHR'))
    distance = f'{meters / 1000:.2f} km' if meters else 'indisponível'
    duration = clock(seconds) if seconds else 'indisponível'
    pace = f'{clock(seconds * 1000 / meters)} min/km' if meters and seconds else 'indisponível'
    rate = f'{heart:g} bpm' if heart else 'indisponível'
    timestamp = datetime.fromisoformat(item['startTimeLocal']).strftime('%Y-%m-%d %H:%M:%S')
    return f"{timestamp} | {distance} | {duration} | {pace} | {rate}"


def prepare_import(runs):
    activities = []
    for run in runs:
        meters = positive(run.get('distance'))
        seconds = positive(run.get('duration'))
        activities.append({
            'garminActivityId': str(run['activityId']),
            'startTimeLocal': run['startTimeLocal'],
            'distanceKm': meters / 1000 if meters else None,
            'durationSeconds': seconds,
            'averagePaceMinPerKm': seconds * 1000 / meters / 60 if meters and seconds else None,
            'averageHeartRate': positive(run.get('averageHR')),
        })
    return json.dumps({'version': 1, 'activities': activities}, ensure_ascii=False, allow_nan=False, separators=(',', ':'))


def main():
    key = os.environ.get('GARMIN_PERSONAL_API_KEY', '').strip()
    if not key:
        print('Configure GARMIN_PERSONAL_API_KEY no ambiente.', file=sys.stderr)
        return 1
    try:
        token = authenticate(key)
        runs = get_runs(token, date.today())
        lines = [format_run(run) for run in runs]
    except ConsultaError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    if sys.argv[1:] == ['--importar']:
        print(prepare_import(runs))
        return 0
    print('Garmin — corridas dos últimos 15 dias')
    print('\n'.join(lines) if lines else 'Nenhuma corrida encontrada nos últimos 15 dias.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
