# A .blend compressed the way Blender saves a compressed file, losslessly: the uncompressed .blend in independent zstd
# frames of 1 MiB at level 3, then the seek table of zstd's seekable format (Blender 3.0+ reads it, and seeks in it).
# Ported from Blender's ZstdWriteWrap (source/blender/blenloader/intern/writefile.cc: ZSTD_CHUNK_SIZE,
# ZSTD_COMPRESSION_LEVEL, write_seekable_frames). Run it with the Python inside Blender, which has zstandard:
#
#   <Blender>/Contents/Resources/<version>/python/bin/python3.x -I scripts/sample-assets/blend-zstd.py <in.blend> <out.blend>
#
# The input may be an uncompressed .blend, a gzip one (Blender before 3.0) or a zstd one: a zstd .blend that already
# has a seek table is copied as it is (it is already Blender's format); anything else is decompressed and compressed.
# The output is checked: decompressed, it is the same bytes as the input's uncompressed .blend (sha256 printed).
import gzip
import hashlib
import json
import shutil
import struct
import sys

import zstandard

CHUNK = 1 << 20  # ZSTD_CHUNK_SIZE
LEVEL = 3  # ZSTD_COMPRESSION_LEVEL
ZSTD_MAGIC = b'\x28\xb5\x2f\xfd'
SEEKABLE_MAGIC = 0x8F92EAB1


def raw_of(data):
    if data[:4] == ZSTD_MAGIC:
        return zstandard.ZstdDecompressor().stream_reader(data, read_across_frames=True).read()
    if data[:2] == b'\x1f\x8b':
        return gzip.decompress(data)
    return data


def has_seek_table(data):
    return data[:4] == ZSTD_MAGIC and len(data) > 9 and struct.unpack('<I', data[-4:])[0] == SEEKABLE_MAGIC


def compress(raw):
    c = zstandard.ZstdCompressor(level=LEVEL, write_content_size=True, write_checksum=False)
    frames, table = [], []
    for i in range(0, len(raw), CHUNK):
        chunk = raw[i:i + CHUNK]
        frame = c.compress(chunk)
        frames.append(frame)
        table.append((len(frame), len(chunk)))
    seek = struct.pack('<II', 0x184D2A5E, len(table) * 8 + 9)
    seek += b''.join(struct.pack('<II', cs, us) for cs, us in table)
    seek += struct.pack('<IBI', len(table), 0, SEEKABLE_MAGIC)
    return b''.join(frames) + seek


def main(src, dst):
    data = open(src, 'rb').read()
    raw = raw_of(data)
    if raw[:7] != b'BLENDER':
        raise SystemExit(f'{src}: not a .blend')
    if has_seek_table(data):
        shutil.copyfile(src, dst)
        how = 'copied: already zstd with a seek table'
    else:
        open(dst, 'wb').write(compress(raw))
        how = ('gzip decompressed, zstd compressed' if data[:2] == b'\x1f\x8b' else
               'zstd without a seek table, recompressed' if data[:4] == ZSTD_MAGIC else 'zstd compressed')
    out = open(dst, 'rb').read()
    back = raw_of(out)
    same = back == raw
    print(json.dumps({'in': src, 'out': dst, 'how': how, 'in_size': len(data), 'raw_size': len(raw), 'out_size': len(out),
                      'raw_sha256': hashlib.sha256(raw).hexdigest(), 'same_bytes': same, 'seek_table': has_seek_table(out),
                      'header': raw[:12].decode('latin1')}))
    if not same:
        raise SystemExit('decompressed output differs from the input')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
