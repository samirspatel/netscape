# Modern Mac frontend. The 1998 CodeWarrior projects in cmd/macfe cannot
# target current macOS; this directory puts the Netscape 7.02 window around
# Chromium. The artwork and icon are checked in, so a build needs only npm.

APP := $(CURDIR)/dist/Netscape Navigator.app
ELECTRON := node_modules/electron/dist/Electron.app

.PHONY: all start pack run theme

all: pack

# npm installs only a launcher for Electron; the second step downloads the app.
$(ELECTRON): package.json
	npm install
	npx --no install-electron
	touch $(ELECTRON)

start: $(ELECTRON)
	npx electron .

pack: $(ELECTRON)
	bash tools/package-mac.sh

run: pack
	open "$(APP)"

# Re-extract the artwork: make theme INSTALLER=~/Downloads/netscape702.bin
theme:
	python3 tools/extract-theme.py "$(INSTALLER)"
	python3 tools/make-icon.py
