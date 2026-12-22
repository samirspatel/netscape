#!/usr/bin/env python3
"""Pull the original Netscape 7.02 for Mac artwork out of its installer.

    python3 tools/extract-theme.py ~/Downloads/netscape702.bin

The .bin is a MacBinary StuffIt archive whose components are stored
uncompressed, so each one can be read as a plain zip where it lies. Files are
written to assets/modern unmodified; nothing here is redrawn.
"""
import io
import re
import struct
import sys
import zipfile
import zlib
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "assets" / "modern"
SKIN = "skin/modern/"
MODERN = """
communicator/brand/throbber-anim communicator/brand/throbber-single
navigator/icons/btn1 communicator/icons/btn1:print
navigator/keyword-btn navigator/keyword-btn-hov navigator/keyword-btn-act
navigator/sbar-open navigator/sbar-open-hov navigator/sbar-open-act
navigator/sbar-close navigator/sbar-close-hov navigator/sbar-close-act
navigator/mynetscape-btn navigator/radio-btn navigator/search-btn
navigator/toolbar/ubhist-arrow navigator/toolbar/ubhist-arrow-act navigator/toolbar/urlbar-mid
communicator/bookmarks/home communicator/bookmarks/bookmark-item
communicator/bookmarks/bookmark-item-dis communicator/bookmarks/bookmark-folder-closed
communicator/icons/loading communicator/icons/online communicator/icons/offline communicator/icons/search
communicator/icons/lock-secure communicator/icons/lock-insecure communicator/icons/lock-broken
communicator/taskbar/navigator communicator/taskbar/navigator-act communicator/taskbar/navigator-16
communicator/taskbar/mail communicator/taskbar/mail-act communicator/taskbar/mail-16
communicator/taskbar/composer communicator/taskbar/composer-act
communicator/taskbar/addressbook communicator/taskbar/addressbook-act
communicator/taskbar/aim-16 communicator/taskbar/aim-offline communicator/taskbar/aim-offline-act
communicator/toolbar/prtb-bg-noline communicator/toolbar/prtb-grip-top communicator/toolbar/prtb-grip-mid
communicator/toolbar/prtb-grip-btm communicator/toolbar/prtb-grip-top-act
communicator/toolbar/prtb-grip-mid-act communicator/toolbar/prtb-grip-btm-act
communicator/sidebar/sbar-top communicator/sidebar/sbpicker-arrow
communicator/sidebar/sbtab-lft communicator/sidebar/sbtab-lft-act communicator/sidebar/sbtab-lft-sel
communicator/sidebar/sbtab-mid communicator/sidebar/sbtab-mid-act communicator/sidebar/sbtab-mid-sel
communicator/sidebar/sbtab-rit-top communicator/sidebar/sbtab-rit-top-act
communicator/sidebar/sbtab-rit-top-hov communicator/sidebar/sbtab-rit-top-sel
global/toolbar/tb-mid global/toolbar/tbgrip-arrow global/toolbar/tbgrip-arrow-act
global/toolbar/tbgrip-arrow-clps global/toolbar/tbgrip-arrow-clps-act
global/icons/tab-new global/icons/tab-new-hov global/icons/tab-new-act
global/icons/close global/icons/close-hov global/icons/close-act global/icons/closebox
global/icons/alert-exclam global/icons/alert-security
global/scrollbar/btn-up global/scrollbar/btn-dn global/scrollbar/btn-lft global/scrollbar/btn-rit
global/scrollbar/slider-vrt global/scrollbar/slider-hrz
global/scrollbar/thumb-vrt-grip global/scrollbar/thumb-hrz-grip
global/splitter/grip-vrt-before global/splitter/grip-vrt-before-act
global/button/tbmbtn-arrow global/button/tbmbtn-arrow-hov global/button/tbmbtn-arrow-act
global/progressmeter/progress-busy
""".split()
LOGOS = "logo javalogo macromedialogo supportdotcomlogo viewpointlogo".split()


def members(blob):
    """Yield (name, bytes) for every file, checking each CRC."""
    archive = zipfile.ZipFile(io.BytesIO(blob))
    for info in archive.infolist():
        if info.is_dir():
            continue
        name_len, extra_len = struct.unpack("<HH", blob[info.header_offset + 26:info.header_offset + 30])
        start = info.header_offset + 30 + name_len + extra_len
        data = blob[start:start + info.compress_size]
        if info.compress_type == zipfile.ZIP_DEFLATED:
            data = zlib.decompressobj(-15).decompress(data)
        if zlib.crc32(data) == info.CRC:
            yield info.filename, data


def components(installer):
    for match in re.finditer(b"PK\x05\x06", installer):
        end = match.start()
        count, size, offset, comment = struct.unpack("<HIIH", installer[end + 10:end + 22])
        start = end - size - offset
        if start >= 0 and count and installer[start:start + 2] == b"PK":
            yield installer[start:end + 22 + comment]


def app_icon(apple_double):
    """The icns resource from the application's resource fork."""
    for i in range(struct.unpack(">H", apple_double[24:26])[0]):
        kind, offset, length = struct.unpack(">III", apple_double[26 + 12 * i:38 + 12 * i])
        if kind == 2:
            fork = apple_double[offset:offset + length]
            at = fork.find(b"icnsics#")
            at = at if at >= 0 else re.search(rb"icns....(ics#|ICN#|is32)", fork, re.S).start()
            return fork[at:at + struct.unpack(">I", fork[at + 4:at + 8])[0]]
    raise SystemExit("no icon in the application")


def main():
    installer = Path(sys.argv[1]).expanduser().read_bytes()
    files = {}
    for blob in components(installer):
        files.update({name: data for name, data in members(blob)})
    modern = dict(members(files["viewer/chrome/modern.jar"]))
    toolkit = dict(members(files["viewer/chrome/toolkit.jar"]))

    OUT.mkdir(parents=True, exist_ok=True)
    for item in MODERN:
        source, _, rename = item.partition(":")
        (OUT / ((rename or source.rsplit("/", 1)[1]) + ".gif")).write_bytes(modern[SKIN + source + ".gif"])
    for logo in LOGOS:
        (OUT / (logo + ".gif")).write_bytes(toolkit["content/global/" + logo + ".gif"])
    (OUT / "netscape-7.02.icns").write_bytes(app_icon(files["viewer/Netscape"]))
    print(f"wrote {len(MODERN) + len(LOGOS) + 1} files to {OUT}")


if __name__ == "__main__":
    main()
