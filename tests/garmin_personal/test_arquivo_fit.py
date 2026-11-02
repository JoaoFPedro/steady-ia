import importlib.util
import io
import unittest
import zipfile
from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from tools.garmin_personal import consulta

from tools.garmin_personal.arquivo_fit import decode_activity_zip


@unittest.skipUnless(importlib.util.find_spec('garmin_fit_sdk'), 'SDK FIT não instalado')
class FitTests(unittest.TestCase):
    def test_decodifica_fit_real_sintetico(self):
        from garmin_fit_sdk import Encoder
        base = datetime(2026, 1, 1, tzinfo=timezone.utc)
        encoder = Encoder()
        for message in [
            {'mesg_num': 0, 'type': 'activity'},
            {'mesg_num': 21, 'timestamp': base, 'event': 'timer', 'event_type': 'start'},
            {'mesg_num': 20, 'timestamp': base, 'distance': 0},
            {'mesg_num': 20, 'timestamp': base + timedelta(seconds=360), 'distance': 1000},
            {'mesg_num': 21, 'timestamp': base + timedelta(seconds=360), 'event': 'timer', 'event_type': 'stop_all'},
        ]:
            encoder.write_mesg(message)
        memory = io.BytesIO()
        with zipfile.ZipFile(memory, 'w') as archive:
            archive.writestr('atividade.fit', encoder.close())
        result = decode_activity_zip(memory.getvalue())
        self.assertEqual(result[0]['durationSeconds'], 360)
        self.assertEqual(result[0]['distanceMeters'], 1000)
        with patch.object(consulta, 'download_fit', return_value=memory.getvalue()):
            details = consulta.get_split_details('token', [{'activityId': 1}])
        self.assertEqual(details['1']['status'], 'available')
        self.assertEqual(details['1']['splits'][0]['durationSeconds'], 360)

    def test_arquivo_corrompido_nao_gera_parciais(self):
        with self.assertRaises(ValueError):
            decode_activity_zip(b'dados corrompidos')
