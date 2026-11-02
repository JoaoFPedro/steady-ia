import io
import json
from datetime import date
import unittest
from urllib.error import HTTPError
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import patch

from tools.garmin_personal import consulta


class ConsultaTests(unittest.TestCase):
    def test_chave_ausente_nao_acessa_rede(self):
        output = io.StringIO()
        with patch.dict('os.environ', {}, clear=True), patch.object(consulta, 'request') as request, redirect_stderr(output):
            self.assertEqual(consulta.main(), 1)
        request.assert_not_called()
        self.assertIn('GARMIN_PERSONAL_API_KEY', output.getvalue())

    def test_corrida_com_metricas(self):
        item = {'activityId': 7, 'startTimeLocal': '2026-11-02 08:00:00', 'activityType': {'typeKey': 'running'}, 'distance': 5000, 'duration': 1800, 'averageHR': 150}
        result = consulta.format_run(item)
        self.assertIn('5.00 km', result)
        self.assertIn('30:00', result)
        self.assertIn('6:00 min/km', result)
        self.assertIn('150 bpm', result)

    def test_metricas_ausentes_nao_sao_zero(self):
        item = {'startTimeLocal': '2026-11-02 08:00:00', 'distance': None, 'duration': 0, 'averageHR': None}
        result = consulta.format_run(item)
        self.assertEqual(result.count('indisponível'), 4)

    def test_paginas_e_filtro(self):
        def item(id, day, kind='running'):
            return {'activityId': id, 'startTimeLocal': day + ' 08:00:00', 'activityType': {'typeKey': kind}}
        pages = [[item(1, '2026-11-02'), item(2, '2026-10-19', 'trail_running')], [item(1, '2026-11-02'), item(3, '2026-10-18'), item(4, '2026-11-01', 'cycling')], []]
        with patch.object(consulta, 'PAGE_SIZE', 2), patch.object(consulta, 'fetch_page', side_effect=pages) as fetch:
            result = consulta.get_runs('token', date(2026, 11, 2))
        self.assertEqual([r['activityId'] for r in result], [1, 2])
        self.assertEqual(fetch.call_count, 3)

    def test_chave_rejeitada_sem_exibir_segredo(self):
        output = io.StringIO()
        with patch.dict('os.environ', {'GARMIN_PERSONAL_API_KEY': 'segredo'}), patch.object(consulta, 'call', side_effect=consulta.ConsultaError('Autenticação Garmin rejeitada.')), redirect_stderr(output):
            self.assertEqual(consulta.main(), 1)
        self.assertNotIn('segredo', output.getvalue())
        self.assertIn('Autenticação', output.getvalue())

    def test_resposta_token_invalida(self):
        with patch.object(consulta, 'call', return_value='not a token'):
            with self.assertRaises(consulta.ConsultaError):
                consulta.authenticate('secret')

    def test_vazio(self):
        output = io.StringIO()
        with patch.dict('os.environ', {'GARMIN_PERSONAL_API_KEY': 'key'}), patch.object(consulta, 'authenticate', return_value='token'), patch.object(consulta, 'get_runs', return_value=[]), redirect_stdout(output):
            self.assertEqual(consulta.main(), 0)
        self.assertIn('Nenhuma corrida', output.getvalue())

    def test_falha_pagina_nao_mostra_resultado_parcial(self):
        item = {'activityId': 1, 'startTimeLocal': '2026-11-02 08:00:00', 'activityType': {'typeKey': 'running'}}
        output, errors = io.StringIO(), io.StringIO()
        with patch.dict('os.environ', {'GARMIN_PERSONAL_API_KEY': 'key'}), patch.object(consulta, 'authenticate', return_value='token'), patch.object(consulta, 'PAGE_SIZE', 1), patch.object(consulta, 'fetch_page', side_effect=[[item], consulta.ConsultaError('Falha de rede')]), redirect_stdout(output), redirect_stderr(errors):
            self.assertEqual(consulta.main(), 1)
        self.assertEqual(output.getvalue(), '')
        self.assertIn('Falha de rede', errors.getvalue())

    def test_resposta_atividades_invalida(self):
        with patch.object(consulta, 'call', return_value='{"erro":"token"}'):
            with self.assertRaises(consulta.ConsultaError):
                consulta.fetch_page('token', 0, date.today(), date.today())

    def test_chamadas_oficiais_e_periodo(self):
        with patch.object(consulta, 'call', side_effect=['a.b.c', '[]']) as call:
            token = consulta.authenticate('key')
            consulta.fetch_page(token, 0, date(2026, 10, 19), date(2026, 11, 2))
        self.assertEqual(call.call_args_list[0].args[1:], ('ApiKey key', 'POST'))
        self.assertIn('startDate=2026-10-19', call.call_args_list[1].args[0])
        self.assertIn('endDate=2026-11-02', call.call_args_list[1].args[0])
        self.assertEqual(call.call_args_list[1].args[1], 'Bearer a.b.c')

    def test_fluxo_completo_sem_segredos_na_saida(self):
        payload = [{'activityId': 23, 'startTimeLocal': '2026-11-02 08:00:00', 'activityType': {'typeKey': 'running'}, 'distance': 5000, 'duration': 1800, 'averageHR': 140}]
        class Response:
            def __init__(self, body): self.body = body
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self): return self.body
        opener = unittest.mock.Mock()
        opener.open.side_effect = [Response(b'a.b.c'), Response(json.dumps(payload).encode())]
        output = io.StringIO()
        fake_date = unittest.mock.Mock(wraps=date)
        fake_date.today.return_value = date(2026, 11, 2)
        with patch.dict('os.environ', {'GARMIN_PERSONAL_API_KEY': 'minha-chave'}), patch.object(consulta.request, 'build_opener', return_value=opener), patch.object(consulta, 'date', fake_date), redirect_stdout(output):
            self.assertEqual(consulta.main(), 0)
        self.assertIn('5.00 km', output.getvalue())
        self.assertNotIn('minha-chave', output.getvalue())
        self.assertNotIn('a.b.c', output.getvalue())
        self.assertEqual(opener.open.call_count, 2)

    def test_token_solicita_resposta_textual_como_cliente_oficial(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self): return b'a.b.c'
        opener = unittest.mock.Mock()
        opener.open.return_value = Response()
        with patch.object(consulta.request, 'build_opener', return_value=opener):
            consulta.authenticate('key')
        req = opener.open.call_args.args[0]
        self.assertEqual(req.get_header('Accept'), '*/*')

    def test_erro_http_inclui_status_sem_expor_resposta(self):
        opener = unittest.mock.Mock()
        opener.open.side_effect = HTTPError('https://example.invalid', 406, 'secret', {}, None)
        with patch.object(consulta.request, 'build_opener', return_value=opener):
            with self.assertRaises(consulta.ConsultaError) as ctx:
                consulta.authenticate('segredo')
        self.assertIn('406', str(ctx.exception))
        self.assertNotIn('secret', str(ctx.exception))
        self.assertNotIn('segredo', str(ctx.exception))

    def test_prepara_importacao_sem_credenciais_ou_gps(self):
        item = {'activityId': 7, 'startTimeLocal': '2026-11-02 08:00:00', 'activityType': {'typeKey': 'running'}, 'distance': 5070, 'duration': 1824, 'averageHR': 164, 'latitude': -23, 'token': 'segredo'}
        result = json.loads(consulta.prepare_import([item]))
        self.assertEqual(result['version'], 1)
        self.assertEqual(result['activities'][0]['garminActivityId'], '7')
        self.assertEqual(result['activities'][0]['durationSeconds'], 1824)
        self.assertNotIn('segredo', json.dumps(result))
        self.assertNotIn('latitude', json.dumps(result))

    def test_preparar_importacao_com_parciais_nao_contem_gps(self):
        run = {'activityId': 7, 'startTimeLocal': '2026-11-02 08:00:00', 'distance': 1000, 'duration': 360}
        details = {'7': {'status': 'available', 'splits': [{'distanceMeters': 1000, 'durationSeconds': 360, 'available': True, 'estimated': False}]}}
        result = json.loads(consulta.prepare_import([run], details))
        self.assertEqual(result['version'], 2)
        self.assertEqual(result['activities'][0]['splits'][0]['durationSeconds'], 360)
        self.assertNotIn('position_lat', json.dumps(result))

    def test_falha_de_uma_atividade_preserva_outras(self):
        runs = [{'activityId': 1}, {'activityId': 2}]
        with patch.object(consulta, 'download_fit', side_effect=[consulta.ConsultaError('falha'), b'zip']), patch.object(consulta, 'decode_fit_zip', return_value=[{'distanceMeters': 1000, 'durationSeconds': 300, 'available': True, 'estimated': False}]):
            details = consulta.get_split_details('token', runs)
        self.assertEqual(details['1']['status'], 'download_failed')
        self.assertEqual(details['2']['status'], 'available')

    def test_diagnostico_nao_imprime_chave_token_ou_gps(self):
        output = io.StringIO()
        run = {'activityId': 123, 'startTimeLocal': '2026-11-02 08:00:00', 'distance': 1000, 'duration': 360}
        with patch.dict('os.environ', {'GARMIN_PERSONAL_API_KEY': 'minha-chave'}), patch('sys.argv', ['consulta.py', '--diagnosticar']), patch.object(consulta, 'authenticate', return_value='token-secreto'), patch.object(consulta, 'get_runs', return_value=[run]), patch.object(consulta, 'download_fit', return_value=b'zip'), patch.object(consulta, 'decode_activity_messages', return_value={'record_mesgs': [], 'position_lat': 'gps-secreto'}), redirect_stdout(output):
            self.assertEqual(consulta.main(), 0)
        self.assertIn('dados_insuficientes', output.getvalue())
        self.assertNotIn('minha-chave', output.getvalue())
        self.assertNotIn('token-secreto', output.getvalue())
        self.assertNotIn('gps-secreto', output.getvalue())
        self.assertNotIn('2026-11-02', output.getvalue())

    def test_download_usa_formatos_oficiais_aceitos(self):
        class Response:
            def __enter__(self): return self
            def __exit__(self, *args): pass
            def read(self, size): return b'zip'
        opener = unittest.mock.Mock()
        opener.open.return_value = Response()
        with patch.object(consulta.request, 'build_opener', return_value=opener):
            self.assertEqual(consulta.download_fit('token', 123), b'zip')
        req = opener.open.call_args.args[0]
        self.assertEqual(req.get_header('Accept'), 'application/zip, application/x-zip-compressed, application/octet-stream')

    def test_diagnostico_informa_codigo_http_sem_mensagem_da_garmin(self):
        output = io.StringIO()
        run = {'activityId': 123, 'startTimeLocal': '2026-11-02 08:00:00', 'distance': 1000, 'duration': 360}
        opener = unittest.mock.Mock()
        opener.open.side_effect = HTTPError('https://example.invalid', 406, 'mensagem-secreta', {}, None)
        with patch.dict('os.environ', {'GARMIN_PERSONAL_API_KEY': 'minha-chave'}), patch('sys.argv', ['consulta.py', '--diagnosticar']), patch.object(consulta, 'authenticate', return_value='token'), patch.object(consulta, 'get_runs', return_value=[run]), patch.object(consulta.request, 'build_opener', return_value=opener), redirect_stdout(output):
            self.assertEqual(consulta.main(), 0)
        self.assertIn('406', output.getvalue())
        self.assertNotIn('mensagem-secreta', output.getvalue())
        self.assertNotIn('minha-chave', output.getvalue())


if __name__ == '__main__':
    unittest.main()
