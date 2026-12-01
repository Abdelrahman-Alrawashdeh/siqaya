#!/usr/bin/env bash
# Encodes rendered frame sequences into web-ready MP4 / WebM / mobile MP4 and a poster each.
cd "$(dirname "$0")"
FF="${FFMPEG:-ffmpeg}"
V=../apps/web/public/videos; P=../apps/web/public/posters
mkdir -p $V $P
enc() {  # name  sequence-dir  final-name
  n=$(ls out/$2/frame_*.png 2>/dev/null | wc -l); [ "$n" -ge "${4:-300}" ] || { echo "skip $3 (frames incomplete: $n)"; return; }
  if [ -n "$LOOP_FROM" ]; then   # trim the start and cross-fade the tail into the head so the loop is seamless
    D=$(python -c "print(round(10-$LOOP_FROM,3))")
    VF="trim=$LOOP_FROM:10,setpts=PTS-STARTPTS,split=3[h][b][t];[h]trim=0:1,setpts=PTS-STARTPTS[head];[b]trim=1:$(python -c "print($D-1)"),setpts=PTS-STARTPTS[body];[t]trim=$(python -c "print($D-1)"):$D,setpts=PTS-STARTPTS[tail];[tail][head]xfade=transition=fade:duration=1:offset=0,setsar=1[x];[body]setsar=1[bd];[bd][x]concat=n=2:v=1,setsar=1,vignette=PI/6,format=yuv420p"
    "$FF" -y -loglevel error -framerate 30 -i out/$2/frame_%04d.png -filter_complex "$VF" -c:v libx264 -preset slow -crf 20 -movflags +faststart -an $V/$3.mp4
  else
    "$FF" -y -loglevel error -framerate 30 -i out/$2/frame_%04d.png -vf "vignette=PI/6,format=yuv420p" -c:v libx264 -preset slow -crf 20 -movflags +faststart -an $V/$3.mp4
  fi
  "$FF" -y -loglevel error -i $V/$3.mp4 -c:v libvpx-vp9 -crf 34 -b:v 0 -an $V/$3.webm
  "$FF" -y -loglevel error -i $V/$3.mp4 -vf scale=-2:480 -c:v libx264 -preset slow -crf 27 -movflags +faststart -an $V/$3-mobile.mp4
  "$FF" -y -loglevel error -ss 2 -i $V/$3.mp4 -frames:v 1 -q:v 3 $P/$3.jpg
  echo "encoded $3"
}
want="${*:-hero roots irrigation connected showcase}"
for k in $want; do
  case $k in
    hero) enc x hero siqaya-hero-cinematic;;
    roots) enc x roots siqaya-root-system;;
    irrigation) enc x irrigation siqaya-irrigation-system;;
    connected) enc x connected siqaya-connected-intelligence;;
    showcase) enc x showcase siqaya-platform-showcase;;
  esac
done
