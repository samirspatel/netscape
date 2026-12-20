# Modern Mac frontend. The 1998 CodeWarrior projects in cmd/macfe cannot
# target current macOS; this directory rebuilds Navigator chrome on Chromium.

ROOT := $(abspath ../..)
APP  := $(CURDIR)/dist/Netscape Navigator.app

.PHONY: all assets start pack run clean-hint

all: pack

assets:
	python3 tools/extract_assets.py
	@if [ -d assets/Navigator.iconset ]; then \
	  iconutil -c icns assets/Navigator.iconset -o assets/Navigator.icns; \
	fi

node_modules/electron:
	npm install

start: assets node_modules/electron
	npx electron .

pack: assets node_modules/electron
	bash tools/package-mac.sh

run: pack
	open "$(APP)"
