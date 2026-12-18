#!/usr/bin/env bash
# Renders every PNG/ICO icon from the SVGs (needs librsvg + ImageMagick).
set -e; cd "$(dirname "$0")"
for s in 16 32 48 64 128 256 512 1024; do rsvg-convert -w $s -h $s icon-dark.svg -o icon-dark-$s.png; rsvg-convert -w $s -h $s icon-light.svg -o icon-light-$s.png; done
cp icon-dark-1024.png icon.png
convert icon-dark-16.png icon-dark-32.png icon-dark-48.png icon-dark-64.png icon-dark-128.png icon-dark-256.png icon.ico
rsvg-convert -w 1024 -h 1024 -b '#15171D' icon-ios.svg -o icon-ios-1024.png
echo icons done
