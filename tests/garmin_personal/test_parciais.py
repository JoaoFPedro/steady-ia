import unittest
from tools.garmin_personal.parciais import calculate_splits, from_messages, diagnose_messages


class ParciaisTests(unittest.TestCase):
    def test_tres_quilometros_e_ritmo_distinto(self):
        records = [(0, 0), (360, 1000), (705, 2000), (1080, 3000)]
        events = [(0, 'start'), (1080, 'stop')]
        result = calculate_splits(records, events)
        self.assertEqual([x['durationSeconds'] for x in result], [360, 345, 375])
        self.assertEqual([x['distanceMeters'] for x in result], [1000, 1000, 1000])
        self.assertTrue(all(x['available'] for x in result))

    def test_voltas_500_metros_sao_agrupadas_por_quilometro(self):
        records = [(0, 0), (180, 500), (360, 1000), (530, 1500), (700, 2000)]
        result = calculate_splits(records, [(0, 'start'), (700, 'stop')])
        self.assertEqual([(x['distanceMeters'], x['durationSeconds']) for x in result], [(1000, 360), (1000, 340)])

    def test_pausa_nao_integra_tempo_ativo(self):
        records = [(0, 0), (120, 400), (300, 400), (480, 1000)]
        events = [(0, 'start'), (120, 'stop'), (300, 'start'), (480, 'stop')]
        self.assertEqual(calculate_splits(records, events)[0]['durationSeconds'], 300)

    def test_interpolacao_ate_30_segundos_e_identificada(self):
        records = [(0, 0), (350, 980), (370, 1020), (700, 2000)]
        result = calculate_splits(records, [(0, 'start'), (700, 'stop')])
        self.assertEqual(result[0]['durationSeconds'], 360)
        self.assertEqual(result[1]['durationSeconds'], 340)
        self.assertTrue(result[0]['estimated'])
        self.assertTrue(result[1]['estimated'])

    def test_lacuna_longa_ou_pausa_na_fronteira_nao_e_interpolada(self):
        for events in [[(0, 'start'), (700, 'stop')], [(0, 'start'), (355, 'stop'), (365, 'start'), (700, 'stop')]]:
            records = [(0, 0), (340, 980), (380, 1020), (700, 2000)] if len(events) == 2 else [(0, 0), (350, 980), (370, 1020), (700, 2000)]
            result = calculate_splits(records, events)
            self.assertFalse(result[0]['available'])
            self.assertIsNone(result[0]['durationSeconds'])

    def test_ausencia_de_eventos_ou_distancia_regressiva_e_invalida(self):
        for records, events in [([(0, 0), (360, 1000)], []), ([(0, 0), (200, 800), (300, 700), (400, 1000)], [(0, 'start'), (400, 'stop')])]:
            with self.assertRaises(ValueError):
                calculate_splits(records, events)

    def test_nao_interpola_distancia_em_intervalo_pausado(self):
        records = [(0, 0), (350, 980), (370, 1020), (700, 2000)]
        events = [(0, 'start'), (350, 'stop'), (370, 'start'), (700, 'stop')]
        self.assertFalse(calculate_splits(records, events)[0]['available'])

    def test_trecho_final_400_metros(self):
        records = [(0, 0), (360, 1000), (720, 2000), (864, 2400)]
        result = calculate_splits(records, [(0, 'start'), (864, 'stop')])
        self.assertEqual(result[-1]['distanceMeters'], 400)
        self.assertEqual(result[-1]['durationSeconds'], 144)

    def test_extrai_apenas_distancia_e_eventos_cronometro(self):
        from datetime import datetime, timezone, timedelta
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        messages = {'record_mesgs': [
            {'timestamp': base, 'distance': 0, 'position_lat': -23},
            {'timestamp': base + timedelta(seconds=360), 'distance': 1000, 'position_lat': -24}],
            'event_mesgs': [
                {'timestamp': base, 'event': 'timer', 'event_type': 'start'},
                {'timestamp': base + timedelta(seconds=360), 'event': 'timer', 'event_type': 'stop_all'}]}
        result = from_messages(messages)
        self.assertEqual(result[0]['durationSeconds'], 360)
        self.assertNotIn('position_lat', str(result))

    def test_limite_de_30_segundos_para_interpolacao(self):
        events = [(0, 'start'), (700, 'stop')]
        ok = calculate_splits([(0, 0), (345, 980), (375, 1020), (700, 2000)], events)
        late = calculate_splits([(0, 0), (345, 980), (376, 1020), (700, 2000)], events)
        self.assertTrue(ok[0]['available'])
        self.assertFalse(late[0]['available'])

    def test_atividade_multiesporte_nao_mistura_sessoes(self):
        from datetime import datetime, timezone, timedelta
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        messages = {'session_mesgs': [{'sport': 'running'}, {'sport': 'cycling'}],
                    'record_mesgs': [{'timestamp': base, 'distance': 0}, {'timestamp': base + timedelta(seconds=360), 'distance': 1000}],
                    'event_mesgs': [{'timestamp': base, 'event': 'timer', 'event_type': 'start'}, {'timestamp': base + timedelta(seconds=360), 'event': 'timer', 'event_type': 'stop_all'}]}
        with self.assertRaises(ValueError):
            from_messages(messages)

    def test_primeira_amostra_poucos_metros_apos_inicio_usa_inicio_do_cronometro(self):
        records = [(5, 8.5), (360, 1000), (705, 2000)]
        result = calculate_splits(records, [(0, 'start'), (705, 'stop')])
        self.assertEqual([x['durationSeconds'] for x in result], [360, 345])
        self.assertEqual([x['distanceMeters'] for x in result], [1000, 1000])
        self.assertTrue(result[0]['estimated'])
        self.assertFalse(result[1]['estimated'])

    def test_primeira_amostra_no_mesmo_instante_do_inicio_com_poucos_metros(self):
        result = calculate_splits([(0, 1.84), (360, 1000)], [(0, 'start'), (360, 'stop')])
        self.assertEqual(result[0]['durationSeconds'], 360)
        self.assertTrue(result[0]['estimated'])

    def test_primeira_amostra_acima_de_20_metros_e_insuficiente(self):
        from tools.garmin_personal.parciais import InsufficientData
        calculate_splits([(5, 20), (360, 1000)], [(0, 'start'), (360, 'stop')])
        with self.assertRaises(InsufficientData):
            calculate_splits([(5, 20.5), (360, 1000)], [(0, 'start'), (360, 'stop')])

    def test_diagnostico_expoe_apenas_resumo_sem_gps_ou_credenciais(self):
        from datetime import datetime, timezone, timedelta
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        messages = {'record_mesgs': [{'timestamp': base, 'distance': 25, 'position_lat': 123456, 'heart_rate': 155},
                    {'timestamp': base + timedelta(seconds=60), 'distance': 1000}],
                    'event_mesgs': [{'timestamp': base, 'event': 'timer', 'event_type': 'start'},
                    {'timestamp': base + timedelta(seconds=60), 'event': 'timer', 'event_type': 'stop_all'}]}
        result = diagnose_messages(messages)
        self.assertEqual(result['primeira_distancia_m'], 25)
        self.assertEqual(result['registros_com_distancia'], 2)
        self.assertEqual(result['resultado'], 'dados_insuficientes')
        self.assertNotIn('123456', str(result))
        self.assertNotIn('155', str(result))


if __name__ == '__main__':
    unittest.main()
