# Modern Mac frontend. The 1998 CodeWarrior projects in cmd/macfe cannot
# target current macOS; this directory puts the Netscape 7.02 window around
# Chromium. The artwork and icon are checked in, so a build needs only npm.

APP := $(CURDIR)/dist/Netscape Navigator.app

.PHONY: all start pack run theme

all: pack

node_modules/electron: package.json
	npm install
	touch node_modules/electron

start: node_modules/electron
	npx electron .

pack: node_modules/electron
	bash tools/package-mac.sh

run: pack
	open "$(APP)"

# Re-extract the artwork: make theme INSTALLER=~/Downloads/netscape702.bin
theme:
	python3 tools/extract-theme.py "$(INSTALLER)"
	python3 tools/make-icon.py
