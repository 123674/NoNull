from functools import lru_cache

from supabase import create_client

from constants import SUPABASE_SECRET_KEY, SUPABASE_STORAGE_BUCKET, SUPABASE_URL


@lru_cache(maxsize=1)
def storage_bucket():
    if not SUPABASE_URL or not SUPABASE_SECRET_KEY:
        raise RuntimeError(
            "Supabase storage is not configured. Set SUPABASE_URL and "
            "SUPABASE_SECRET_KEY on the backend."
        )
    if not SUPABASE_STORAGE_BUCKET:
        raise RuntimeError("SUPABASE_STORAGE_BUCKET must not be empty.")

    client = create_client(SUPABASE_URL, SUPABASE_SECRET_KEY)
    return client.storage.from_(SUPABASE_STORAGE_BUCKET)


def upload_csv_object(path: str, contents: bytes, *, upsert: bool = False) -> None:
    storage_bucket().upload(
        path=path,
        file=contents,
        file_options={"content-type": "text/csv", "upsert": str(upsert).lower()},
    )


def download_object(path: str) -> bytes:
    return storage_bucket().download(path)


def input_object_path(file_id: str) -> str:
    return f"uploads/{file_id}.csv"


def cleaned_object_path(file_id: str) -> str:
    return f"cleaned/{file_id}.csv"
