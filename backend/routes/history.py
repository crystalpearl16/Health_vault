"""
Stateless Medical Report Text Extraction Route
Extracts plain text from an uploaded PDF or TXT/CSV/JSON report in memory and returns it
to the browser so the user's report stays strictly in local IndexedDB (zero server PHI storage).
"""

import io
from fastapi import APIRouter, File, HTTPException, UploadFile
import document_ingest

router = APIRouter(prefix="/api/history", tags=["Personal Medical History Helpers"])


@router.post("/extract-report")
async def extract_personal_report_text(file: UploadFile = File(...)):
    filename = (file.filename or "report").lower()
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded report file is empty.")
    if len(raw_bytes) > 5 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Report file exceeds 5 MB limit.")

    extracted = ""
    if filename.endswith(".pdf"):
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(raw_bytes))
            pages = [page.extract_text() or "" for page in reader.pages[:15]]
            extracted = document_ingest.clean_text("\n\n".join(pages))
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Could not extract PDF text: {exc}")
    elif filename.endswith((".txt", ".csv", ".json", ".md")):
        extracted = document_ingest.clean_text(raw_bytes.decode("utf-8", errors="ignore"))
    else:
        raise HTTPException(
            status_code=400,
            detail="Unsupported report file type. Upload .pdf, .txt, .csv, or .json.",
        )

    return {
        "success": True,
        "filename": file.filename,
        "extractedText": extracted[:8000],
        "charCount": len(extracted),
    }
