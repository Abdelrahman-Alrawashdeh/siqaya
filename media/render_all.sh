#!/usr/bin/env bash
# Renders films 02–05 one at a time (a single GPU is faster serially). Frames already on disk are kept, so it resumes.
cd "$(dirname "$0")"
BLENDER="/c/Program Files/Blender Foundation/Blender 4.5/blender.exe"
S=0.667
for spec in "roots film02_roots.py 40" "irrigation film03_irrigation.py 40" "connected film04_connected.py 40" "showcase film05_showcase.py 32"; do
  set -- $spec; mkdir -p out/$1
  "$BLENDER" -b -P $2 -- --scale $S --samples $3 >> out/$1/render.log 2>&1
done
bash encode.sh
