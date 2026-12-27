import re

from fastapi import APIRouter, HTTPException
from fastapi.responses import Response
from storage import cleaned_object_path, download_object

router = APIRouter()


@router.get("/downloads/{filename}")
async def download_cleaned_csv(filename: str):
    match = re.fullmatch(r"cleaned_([A-Fa-f0-9]{32})\.csv", filename)
    if not match:
        raise HTTPException(status_code=404, detail="File not found")

    try:
        contents = download_object(cleaned_object_path(match.group(1)))
    except Exception:
        raise HTTPException(status_code=404, detail="File not found")
    return Response(
        content=contents,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
