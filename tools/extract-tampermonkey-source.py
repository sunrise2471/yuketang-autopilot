"""从 Edge 的篡改猴本地存储里提取已安装脚本的源码（只读，不改浏览器数据）。

用法：
    python tools/extract-tampermonkey-source.py <profile目录> <脚本ID> > installed.user.js

profile 目录通常是：
    <Edge 用户数据>/Default/Local Extension Settings/iikmkjmpaadaobahmlepeloendndfphd
脚本 ID 是篡改猴脚本 UUID；也可以在环境变量 TM_PROFILE / TM_SCRIPT_ID 里提供。

原理：篡改猴 v5 用 chrome.storage.local 存脚本，落在 Edge 配置目录下的
LevelDB WAL 里。WAL 记录跨 32KB 块边界时会插入 7 字节记录头，所以要按
LevelDB 日志格式重组，再按 WriteBatch 解出 key=value。

局限：只解析最新的 *.log（WAL）文件，历史版本若已被压缩进 .ldb 读不到。
"""
import glob
import json
import os
import struct
import sys

BLOCK = 32768
FULL, FIRST, MIDDLE, LAST = 1, 2, 3, 4
PROFILE = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("TM_PROFILE", "")
SCRIPT_ID = sys.argv[2] if len(sys.argv) > 2 else os.environ.get("TM_SCRIPT_ID", "")
if not PROFILE or not SCRIPT_ID:
    sys.exit("用法: python tools/extract-tampermonkey-source.py <profile目录> <脚本ID>\n"
             "或设置环境变量 TM_PROFILE / TM_SCRIPT_ID。")
TARGET_KEY = ("!extdb.@source#" + SCRIPT_ID).encode("utf-8")


def read_varint(buf, i):
    shift = 0
    result = 0
    while True:
        byte = buf[i]
        i += 1
        result |= (byte & 0x7F) << shift
        if not (byte & 0x80):
            break
        shift += 7
    return result, i


def parse_wal(data):
    """把 LevelDB WAL 还原成逻辑记录列表。"""
    records = []
    pending = bytearray()
    pos = 0
    size = len(data)
    while pos < size:
        block_end = min(((pos // BLOCK) + 1) * BLOCK, size)
        while pos + 7 <= block_end:
            length = struct.unpack_from("<H", data, pos + 4)[0]
            rtype = data[pos + 6]
            if rtype < FULL or rtype > LAST or length == 0 or pos + 7 + length > block_end:
                break
            payload = data[pos + 7:pos + 7 + length]
            pos += 7 + length
            if rtype == FULL:
                records.append(bytes(payload))
            elif rtype == FIRST:
                pending = bytearray(payload)
            elif rtype == MIDDLE:
                pending += payload
            elif rtype == LAST:
                pending += payload
                records.append(bytes(pending))
                pending = bytearray()
        pos = block_end
    return records


def parse_batch(payload):
    """把 WriteBatch 拆成 (key, value) 对。"""
    i = 12  # 8 字节序号 + 4 字节条目数
    while i < len(payload):
        tag = payload[i]
        i += 1
        key_len, i = read_varint(payload, i)
        key = payload[i:i + key_len]
        i += key_len
        if tag == 0:
            yield key, None
        else:
            value_len, i = read_varint(payload, i)
            yield key, payload[i:i + value_len]
            i += value_len


def main():
    logs = sorted(glob.glob(os.path.join(PROFILE, "*.log")), key=os.path.getmtime)
    if not logs:
        sys.exit("没找到篡改猴的 WAL 文件：" + PROFILE)
    wal = logs[-1]

    with open(wal, "rb") as fh:
        data = fh.read()

    found = []
    for record in parse_wal(data):
        for key, value in parse_batch(record):
            if key == TARGET_KEY and value:
                found.append(value)

    sys.stderr.write("WAL: %s，命中 %d 条 @source 记录\n" % (os.path.basename(wal), len(found)))
    if not found:
        sys.exit("没有取到脚本源码")

    source = json.loads(found[-1].decode("utf-8"))["value"]
    sys.stderr.write("源码 %d 字符\n" % len(source))
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    sys.stdout.write(source)


main()
