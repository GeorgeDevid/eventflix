#!/usr/bin/env bash
# EF-123: turn one uploaded video into a poster frame + HLS streams (720p and 480p, never upscaled).
# Usage: transcode.sh <input-file> <output-dir>
# Output: poster.jpg, hls/master.m3u8, hls/{0,1}/index.m3u8 + segments, meta.json
# Used by AWS CodeBuild (embedded in the buildspec by infra/video/deploy) and by local development.
set -euo pipefail
IN="$1"; OUT="$2"
mkdir -p "$OUT/hls"

probe() { ffprobe -v error "$@" "$IN"; }
DURATION=$(probe -show_entries format=duration -of default=nw=1:nk=1 | head -1)
HAS_AUDIO=$(probe -select_streams a -show_entries stream=index -of csv=p=0 | head -1)
# Display size after rotation (phones record sideways and tag a rotation).
W=$(probe -select_streams v:0 -show_entries stream=width -of default=nw=1:nk=1 | head -1)
H=$(probe -select_streams v:0 -show_entries stream=height -of default=nw=1:nk=1 | head -1)
# Newer ffmpeg reports rotation as side data, older versions as a "rotate" tag.
ROT=$(probe -select_streams v:0 -show_entries stream_side_data=rotation -of default=nw=1:nk=1 | head -1)
[ -z "$ROT" ] && ROT=$(probe -select_streams v:0 -show_entries stream_tags=rotate -of default=nw=1:nk=1 | head -1)
ROT=${ROT:-0}
if [ "${ROT#-}" = "90" ] || [ "${ROT#-}" = "270" ]; then T=$W; W=$H; H=$T; fi

# Poster: a frame 1 s in (or the first frame for very short clips), max 1280 wide.
SEEK=$(awk -v d="$DURATION" 'BEGIN{print (d>2)?1:0}')
ffmpeg -v error -y -ss "$SEEK" -i "$IN" -frames:v 1 -vf "scale='min(1280,iw)':-2" -q:v 3 "$OUT/poster.jpg"

COMMON=(-c:v libx264 -preset veryfast -profile:v main -pix_fmt yuv420p -crf 23 -g 48 -keyint_min 48 -sc_threshold 0
        -f hls -hls_time 6 -hls_playlist_type vod -hls_flags independent_segments
        -hls_segment_filename "$OUT/hls/%v/seg_%04d.ts" -master_pl_name master.m3u8)
FILTER="[0:v]split=2[a][b];[a]scale=-2:'min(720,ih)'[v720];[b]scale=-2:'min(480,ih)'[v480]"
if [ -n "$HAS_AUDIO" ]; then
  ffmpeg -v error -y -i "$IN" -filter_complex "$FILTER" \
    -map "[v720]" -map 0:a:0 -map "[v480]" -map 0:a:0 -c:a aac -b:a 128k -ac 2 \
    -maxrate:v:0 3000k -bufsize:v:0 6000k -maxrate:v:1 1200k -bufsize:v:1 2400k \
    "${COMMON[@]}" -var_stream_map "v:0,a:0 v:1,a:1" "$OUT/hls/%v/index.m3u8"
else
  ffmpeg -v error -y -i "$IN" -filter_complex "$FILTER" \
    -map "[v720]" -map "[v480]" \
    -maxrate:v:0 3000k -bufsize:v:0 6000k -maxrate:v:1 1200k -bufsize:v:1 2400k \
    "${COMMON[@]}" -var_stream_map "v:0 v:1" "$OUT/hls/%v/index.m3u8"
fi

printf '{"durationSec":%s,"width":%s,"height":%s,"hasAudio":%s}\n' \
  "$DURATION" "$W" "$H" "$([ -n "$HAS_AUDIO" ] && echo true || echo false)" > "$OUT/meta.json"
echo "transcoded: $(cat "$OUT/meta.json")"
