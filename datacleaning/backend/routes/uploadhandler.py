import shutil
import uuid
from pathlib import Path
from fastapi import APIRouter, HTTPException, File, UploadFile
from pydantic import BaseModel
from constants import UPLOAD_DIR
from loadingdata import splitUrlAndFile, loadDataViaKaggle
router = APIRouter(
    prefix="/uploads",
    tags=["upload"],
)

MAX_SIZE = 5 * 1024 * 1024

@router.post("/csv")
async def upload_csv(file : UploadFile = File(...)): # and this
    if not file.filename.lower().endswith(".csv"):
        raise HTTPException(400, "Only .csv files are allowed")

    contents = await file.read()
    if len(contents) > MAX_SIZE:
        raise HTTPException(400, "Invalid CSV file")

    file_id = uuid.uuid4().hex

    (UPLOAD_DIR / f"{file_id}.csv").write_bytes(contents)

    return {"file_id" : file_id,"method" : "csv", "original_name":file.filename}

class PathRes(BaseModel):
    path : str

@router.post("/kaggle")
async def load_kaggle(pathData : PathRes):
    print("Recived File Path : ",pathData.path)
    if(not pathData.path.endswith(".csv")):
        raise HTTPException(400, "Only .csv files are allowed")
    splitRes = splitUrlAndFile(pathData.path)
    if(not splitRes["success"]):
        raise HTTPException(400, splitRes["error"])
    pathLoc,file = splitRes["data"]
    fileRes = loadDataViaKaggle(pathLoc,file)
    if(not fileRes["success"]):
        raise HTTPException(400, fileRes["error"])

    source_path = Path(fileRes["data"])
    if not source_path.is_file():
        raise HTTPException(400, f"The selected CSV was not found in the Kaggle dataset: {file}")

    file_id = uuid.uuid4().hex
    destination_path = UPLOAD_DIR / f"{file_id}.csv"
    try:
        shutil.copyfile(source_path, destination_path)
    except OSError as error:
        raise HTTPException(500, "Could not save the Kaggle CSV to server storage.") from error

    return {"file_id" : file_id,"method" : "kaggle", "original_name":pathData.path}
