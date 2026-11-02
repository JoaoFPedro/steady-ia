"""Leitura limitada do arquivo original da Garmin, sem extração em disco."""
import io
import zipfile

if __package__:
    from .parciais import from_messages
else:
    from parciais import from_messages

MAX_FIT_BYTES = 25 * 1024 * 1024


def decode_activity_messages(content):
    from garmin_fit_sdk import Decoder, Stream

    try:
        with zipfile.ZipFile(io.BytesIO(content)) as archive:
            files = [entry for entry in archive.infolist() if entry.filename.lower().endswith('.fit') and not entry.is_dir()]
            if len(files) != 1 or files[0].file_size > MAX_FIT_BYTES:
                raise ValueError('Arquivo FIT ausente ou maior que o limite.')
            with archive.open(files[0]) as fit:
                data = fit.read(MAX_FIT_BYTES + 1)
            if len(data) > MAX_FIT_BYTES:
                raise ValueError('Arquivo FIT maior que o limite.')
        messages, errors = Decoder(Stream.from_byte_array(bytearray(data))).read()
        if errors:
            raise ValueError('Arquivo FIT corrompido.')
        return messages
    except (zipfile.BadZipFile, EOFError, OSError, RuntimeError, TypeError, KeyError) as exc:
        raise ValueError('Arquivo de atividade inválido ou não suportado.') from exc


def decode_activity_zip(content):
    return from_messages(decode_activity_messages(content))
