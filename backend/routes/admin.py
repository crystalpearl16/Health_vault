"""
Admin Document Management & Knowledge Base Administration Route
Supports:
1. Uploading medical reference PDFs
2. Adding approved medical reference URLs
3. PDF text extraction & chunking
4. Embedding generation & ChromaDB vector storage
5. Provenance metadata tracking (no invented dates/pages)
6. Listing, viewing, deleting, and re-indexing medical reference documents
7. MedlinePlus sync
"""

import os
import shutil
import tempfile
import datetime
from typing import List, Dict, Any, Optional
from fastapi import APIRouter, HTTPException, UploadFile, File, Form, Header, Depends
from pydantic import BaseModel, HttpUrl

import rag_service
import document_ingest
import medlineplus

import security

router = APIRouter(prefix="/api/admin", tags=["Knowledge Base Administration"])

ADMIN_TOKEN = os.getenv("ADMIN_TOKEN", "healthvault-admin-secret")
_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if os.getenv("VERCEL") or not os.access(_BACKEND_DIR, os.W_OK):
    UPLOADS_DIR = os.getenv("UPLOADS_DIR", "/tmp/uploaded_docs")
else:
    UPLOADS_DIR = os.getenv("UPLOADS_DIR", os.path.join(_BACKEND_DIR, "uploaded_docs"))

try:
    os.makedirs(UPLOADS_DIR, exist_ok=True)
except Exception:
    UPLOADS_DIR = "/tmp/uploaded_docs"
    os.makedirs(UPLOADS_DIR, exist_ok=True)


def verify_admin(x_admin_token: Optional[str] = Header(None)):
    """Verifies that the request provides the required administrative authorization token via constant-time comparison."""
    expected = ADMIN_TOKEN
    if not x_admin_token or not security.secure_compare(x_admin_token, expected):
        raise HTTPException(
            status_code=403,
            detail="Forbidden: Invalid or missing X-Admin-Token header. Unauthorized access to medical reference management."
        )
    return True


class UrlIngestIn(BaseModel):
    url: str
    title: Optional[str] = None
    publisher: Optional[str] = None
    publicationDate: Optional[str] = None
    version: Optional[str] = "1.0"


@router.get("/docs", dependencies=[Depends(verify_admin)])
def list_indexed_documents():
    """List all verified medical reference documents and chunks currently stored in ChromaDB."""
    return {
        "status": "success",
        "documents": rag_service.list_documents(),
        "total": len(rag_service.list_documents()),
        "total_chunks": rag_service.get_status()["total_chunks"]
    }


@router.get("/status")
def get_admin_status():
    """Public read-only summary of the medical knowledge base for status banners."""
    status = rag_service.get_status()
    return {
        "status": "ready",
        "total_documents": status["total_documents"],
        "total_chunks": status["total_chunks"],
        "embedding_model": status["embedding_model"],
        "collection": status["collection_name"]
    }


@router.post("/docs/upload", dependencies=[Depends(verify_admin)])
async def upload_medical_pdf(
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    publisher: Optional[str] = Form(None),
    publicationDate: Optional[str] = Form(None),
    version: Optional[str] = Form("1.0"),
    sourceUrl: Optional[str] = Form(None)
):
    """
    Uploads a clinical reference PDF, extracts pages using PyMuPDF, chunks semantically,
    generates embeddings, and stores in persistent ChromaDB with provenance metadata.
    """
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF medical reference documents are supported.")

    # Save to local storage
    saved_filename = f"{datetime.datetime.utcnow().strftime('%Y%m%d%H%M%S')}_{file.filename}"
    saved_path = os.path.join(UPLOADS_DIR, saved_filename)

    with open(saved_path, "wb") as buffer:
        shutil.copyfileobj(file.file, buffer)

    try:
        doc_meta, chunks = document_ingest.extract_pdf_document(
            file_path=saved_path,
            title=title or file.filename.replace(".pdf", ""),
            publisher=publisher or "Clinical Reference",
            source_url=sourceUrl or f"file://{file.filename}",
            publication_date=publicationDate or "Unknown",
            version=version or "1.0"
        )

        result = rag_service.add_document(doc_meta, chunks)
        return {
            "status": "success",
            "message": f"Successfully ingested '{doc_meta['title']}'",
            "documentId": result["document_id"],
            "chunksAdded": result["chunks_added"],
            "totalPages": doc_meta["total_pages"],
            "metadata": doc_meta
        }
    except Exception as exc:
        if os.path.exists(saved_path):
            os.remove(saved_path)
        raise HTTPException(status_code=500, detail=f"Failed to process and index PDF: {str(exc)}")


@router.post("/docs/url", dependencies=[Depends(verify_admin)])
async def ingest_medical_url(payload: UrlIngestIn):
    """
    Fetches an approved medical URL, parses content, generates chunks and vector embeddings.
    """
    try:
        doc_meta, chunks = await document_ingest.extract_url_document(
            url=payload.url,
            publisher=payload.publisher
        )
        if payload.title:
            doc_meta["title"] = payload.title
        if payload.publicationDate:
            doc_meta["publication_date"] = payload.publicationDate
        if payload.version:
            doc_meta["version"] = payload.version

        result = rag_service.add_document(doc_meta, chunks)
        return {
            "status": "success",
            "message": f"Successfully indexed web resource '{doc_meta['title']}'",
            "documentId": result["document_id"],
            "chunksAdded": result["chunks_added"],
            "metadata": doc_meta
        }
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to extract and index URL: {str(exc)}")


@router.delete("/docs/{document_id}", dependencies=[Depends(verify_admin)])
def remove_medical_document(document_id: str):
    """Deletes all chunks and vector embeddings associated with the specified document_id."""
    deleted_chunks = rag_service.delete_document(document_id)
    if deleted_chunks == 0:
        raise HTTPException(status_code=404, detail=f"Document with ID '{document_id}' not found.")
    return {
        "status": "success",
        "message": f"Removed document '{document_id}' ({deleted_chunks} chunks deleted)."
    }


@router.post("/medlineplus/sync", dependencies=[Depends(verify_admin)])
async def sync_medlineplus():
    """
    Triggers refresh of MedlinePlus symptoms knowledge base.
    Fetches latest index, extracts topic articles, and indexes into ChromaDB.
    """
    seeded_curated = medlineplus.seed_curated_medlineplus_knowledge()
    clinical_guidelines = medlineplus.seed_clinical_guidelines()

    # Try live crawl of top symptom links
    live_links = await medlineplus.fetch_medlineplus_index(limit=5)
    live_indexed = 0
    for link in live_links:
        try:
            meta, chunks = await document_ingest.extract_url_document(
                url=link["url"],
                publisher="U.S. National Library of Medicine / MedlinePlus"
            )
            rag_service.add_document(meta, chunks)
            live_indexed += 1
        except Exception as e:
            print(f"Sync warning for {link['url']}: {e}")

    return {
        "status": "success",
        "message": "MedlinePlus and Clinical Guidelines synced successfully.",
        "curatedTopicsSeeded": seeded_curated,
        "clinicalGuidelinesSeeded": clinical_guidelines,
        "liveArticlesIndexed": live_indexed,
        "totalChunks": rag_service.get_status()["total_chunks"]
    }
