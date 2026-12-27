from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from constants import CLEANED_DIR

router = APIRouter()


@router.get("/downloads/{filename}")
async def download_cleaned_csv(filename: str):
    # Restrict downloads to CSV files directly inside the cleaned output folder.
    if Path(filename).name != filename or not filename.endswith(".csv"):
        raise HTTPException(status_code=404, detail="File not found")
    path = CLEANED_DIR / filename
    if not path.is_file():
        raise HTTPException(status_code=404, detail="File not found")
    return FileResponse(path, media_type="text/csv", filename=filename)
