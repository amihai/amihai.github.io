#!/bin/bash
# Raw data for tools/build_city.py, into tools/raw/ (not committed):
#   OpenStreetMap, 9 small tiles around the old town (the same endpoint as "Export" on openstreetmap.org)
#   Copernicus DEM GLO-30, read directly from the public COG on AWS
# needs: curl, python3 with numpy + rasterio (and scipy + shapely for build_city.py)
set -e
cd "$(dirname "$0")"; mkdir -p raw; cd raw
W=25.5700; E=25.6060; S=45.6290; N=45.6540
for i in 0 1 2; do for j in 0 1 2; do
  f=osm_${i}_${j}.xml
  if [ -s $f ] && grep -q "</osm>" $f; then continue; fi
  b=$(python3 -c "W,E,S,N=$W,$E,$S,$N;i,j=$i,$j;dx=(E-W)/3;dy=(N-S)/3;print(f'{W+i*dx:.6f},{S+j*dy:.6f},{W+(i+1)*dx:.6f},{S+(j+1)*dy:.6f}')")
  curl -s -m 120 -A "brasov-3d-presentation/1.0" -o $f "https://api.openstreetmap.org/api/0.6/map?bbox=$b"
  echo "$f $(wc -c < $f)"; sleep 2
done; done
python3 - <<'EOF'
import numpy as np, rasterio
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from rasterio.merge import merge
url = lambda lat, lon: f'https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N{lat}_00_E0{lon}_00_DEM/Copernicus_DSM_COG_10_N{lat}_00_E0{lon}_00_DEM.tif'
with rasterio.open(url(45, 25)) as s:
    w = from_bounds(25.545, 45.615, 25.632, 45.668, s.transform)
    np.savez('dem.npz', a=s.read(1, window=w), t=np.array(s.window_transform(w))[:6])
with rasterio.open(url(45, 25)) as s:                     # the mountains around, about 90 m cells
    w = from_bounds(25.33, 45.46, 25.85, 45.82, s.transform)
    h, k = int(w.height // 3), int(w.width // 3)
    a = s.read(1, window=w, out_shape=(h, k), resampling=Resampling.average)
    t = s.window_transform(w) * s.window_transform(w).scale(w.width / k, w.height / h)
    np.savez('dem_far.npz', a=a, t=np.array(t)[:6])
print('dem ok')
EOF
