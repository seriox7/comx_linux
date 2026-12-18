#!/usr/bin/env python3
"""Checksum generation is explicitly separate from read-only verification."""
import argparse
from pathlib import Path
from runtime import digest

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--output', required=True)
    p.add_argument('files', nargs='+')
    args = p.parse_args()
    output = Path(args.output).resolve()
    files = [Path(name).resolve() for name in args.files]
    if any(f.parent != output.parent for f in files):
        p.error('Files and checksum manifest must share a directory')
    content = ''.join(f'{digest(f)}  {f.name}\n' for f in files)
    output.write_text(content)
    print(content, end='')
