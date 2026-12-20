# Modern Mac frontend. The 1998 Mozilla makefile cannot build on current macOS.
# `make` packs cmd/navigator-mac and opens Netscape Navigator.app.

.PHONY: all pack start run assets

all: run

pack:
	$(MAKE) -C cmd/navigator-mac pack

start:
	$(MAKE) -C cmd/navigator-mac start

assets:
	$(MAKE) -C cmd/navigator-mac assets

run: pack
	open "cmd/navigator-mac/dist/Netscape Navigator.app"
