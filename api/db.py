from pymongo import MongoClient
from .config import get_settings

_client = None
settings = get_settings()

def get_client() -> MongoClient:
    global _client
    if _client is None:
        _client = MongoClient(
            settings.mongo_uri,
            serverSelectionTimeoutMS=5000,
            connectTimeoutMS=5000,
        )
    return _client

def get_db():
    return get_client()[settings.mongo_db]