"""Archive official US government observations for use during FRED outages."""
import csv
import datetime as dt
import io
import json
from pathlib import Path
import math
from urllib.request import urlopen

IDS = ("DGS10", "DGS3MO", "DFF", "CPIAUCSL", "PCEPI", "UNRATE")
today = dt.datetime.now(dt.timezone.utc).date()
start = today.replace(year=today.year - 6, day=1)
destination = Path(__file__).resolve().parents[1] / "server/fred/observations.json"
archive = {}
for identifier in IDS:
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={identifier}&cosd={start.isoformat()}"
    with urlopen(url, timeout=30) as response:
        rows = csv.DictReader(io.StringIO(response.read().decode("utf-8-sig")))
        observations = []
        for row in rows:
            if row[identifier] in ("", "."):
                continue
            date = dt.date.fromisoformat(row["observation_date"])
            value = float(row[identifier])
            if start <= date <= today and math.isfinite(value):
                observations.append([date.isoformat(), value])
    if not observations:
        raise ValueError(f"No observations for {identifier}")
    archive[identifier] = observations
    print(identifier, len(observations), observations[-1][0])
data = {"retrievedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "series": archive}
staging = destination.with_suffix(".tmp")
staging.write_text(json.dumps(data, separators=(",", ":"), allow_nan=False) + "\n")
staging.replace(destination)
