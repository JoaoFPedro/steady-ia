"""Baixa a versão fixada do SDK FIT oficial, verificando o SHA-256."""
import hashlib
from pathlib import Path
from urllib.request import urlopen

URL = 'https://files.pythonhosted.org/packages/d6/82/2d2c84c316186bb0cd055d96068395705e8d4d70eeb0085943b5cffd8895/garmin_fit_sdk-21.218.0-py3-none-any.whl'
SHA256 = '7b912cde3b0b8f4acd7b543c202d15ac94f6b37b58eab5bad2186ca787b9ab37'
DESTINATION = Path(__file__).with_name('.garmin-fit-sdk.whl')


def main():
    try:
        with urlopen(URL, timeout=30) as response:
            data = response.read(20 * 1024 * 1024 + 1)
        if len(data) > 20 * 1024 * 1024 or hashlib.sha256(data).hexdigest() != SHA256:
            raise ValueError('Pacote FIT não passou na verificação de integridade.')
        DESTINATION.write_bytes(data)
    except (OSError, ValueError) as error:
        print(f'Não foi possível instalar o SDK FIT: {error}')
        return 1
    print('SDK FIT da Garmin instalado para a consulta pessoal.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
