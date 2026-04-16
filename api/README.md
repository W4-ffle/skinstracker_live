# CS2 Market Tracker API (read-only)

## Run locally (dev)

```bash
cd api
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt

export MONGO_URI="mongodb://127.0.0.1:27017/cs2_market"
export MONGO_DB="cs2_market"

uvicorn api:app --host 127.0.0.1 --port 8000 --reload
```
