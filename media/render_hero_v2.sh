#!/usr/bin/env bash
# Re-renders the hero after the other films finish (one GPU: serial is faster), then encodes it without trimming.
cd "$(dirname "$0")"
while [ ! -f ../apps/web/public/videos/siqaya-platform-showcase.mp4 ]; do sleep 60; done
mkdir -p out/hero
"/c/Program Files/Blender Foundation/Blender 4.5/blender.exe" -b -P film01_hero.py -- --scale 0.667 --samples 56 >> out/hero/render.log 2>&1
bash encode.sh hero
