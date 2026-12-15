#!/bin/sh
# Moves event photos saved from LinkedIn (~/Downloads/asoc-event-*.jpg) into the site.
# Usage (from this folder):  sh scripts/import-downloaded-photos.sh
set -e
dest="public/images/events"
n=0
for f in "$HOME"/Downloads/asoc-event-*.jpg; do
  [ -e "$f" ] || continue
  name=$(basename "$f" | sed 's/^asoc-event-//')
  cp "$f" "$dest/$name" && n=$((n+1)) && echo "added $dest/$name"
done
echo "$n photo(s) imported. Run 'npm run build' or push to publish."
