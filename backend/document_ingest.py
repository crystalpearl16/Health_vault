"""
Document Ingestion & Chunking Pipeline for Medical Knowledge Base
Extracts, cleans, chunks, and prepares metadata for PDFs and Web URLs.
Uses PyMuPDF (fitz) for PDF extraction and BeautifulSoup for web extraction.
"""

import os
import re
import uuid
import datetime
from typing import List, Dict, Any, Tuple, Optional
import httpx
from bs4 import BeautifulSoup

# Try importing pypdf first (lightweight, ~400KB), with fallback to PyMuPDF (fitz)
try:
    import pypdf
    _has_pypdf = True
except ImportError:
    _has_pypdf = False

try:
    import fitz
    _has_fitz = True
except ImportError:
    _has_fitz = False


def clean_text(text: str) -> str:
    """Removes null bytes, excess formatting artifacts, and normalizes whitespace."""
    if not text:
        return ""
    # Strip null bytes & control chars (except newline/tab)
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", text)
    # Normalize horizontal whitespace per line while preserving paragraph blank lines
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in text.split("\n")]
    # Collapse 3+ consecutive newlines down to 2 (preserve paragraph boundaries)
    cleaned = re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()
    return cleaned


def chunk_text(
    full_text: str,
    chunk_size: int = 600,
    chunk_overlap: int = 120,
    page: Optional[int] = None,
    section: Optional[str] = None
) -> List[Dict[str, Any]]:
    """
    Splits text into meaningful semantic chunks with overlap.
    Preserves paragraph or sentence boundaries where possible.
    """
    cleaned = clean_text(full_text)
    if not cleaned:
        return []

    # Split by double newline (paragraphs) first, or by sentences
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", cleaned) if p.strip()]
    
    chunks: List[Dict[str, Any]] = []
    current_chunk = ""
    current_page = page
    current_section = section

    for para in paragraphs:
        # Detect section headers (standalone short lines or lines ending with ':')
        first_line = para.split("\n", 1)[0].strip()
        next_section = current_section
        if not first_line.startswith(("-", "*", "•")):
            if first_line.endswith(":") and len(first_line) <= 110:
                next_section = first_line.rstrip(":").strip()
            elif len(para) < 60 and not para.endswith((".", ";")):
                next_section = para.strip()

        if len(current_chunk) + len(para) + 1 <= chunk_size:
            current_chunk = f"{current_chunk}\n\n{para}".strip()
            if next_section and current_section in (None, "General"):
                current_section = next_section
        else:
            if current_chunk:
                chunks.append({
                    "id": str(uuid.uuid4()),
                    "text": current_chunk,
                    "page": current_page,
                    "section": current_section or "General"
                })
                current_section = next_section
                # Overlap: keep the tail of the current chunk
                tail = current_chunk[-chunk_overlap:] if len(current_chunk) > chunk_overlap else ""
                current_chunk = f"{tail}\n\n{para}".strip() if tail else para
            else:
                current_section = next_section
                # The paragraph itself is bigger than chunk_size, split by sentences
                sentences = re.split(r"(?<=[.!?])\s+", para)
                sub_chunk = ""
                for sent in sentences:
                    if len(sub_chunk) + len(sent) + 1 <= chunk_size:
                        sub_chunk = f"{sub_chunk} {sent}".strip()
                    else:
                        if sub_chunk:
                            chunks.append({
                                "id": str(uuid.uuid4()),
                                "text": sub_chunk,
                                "page": current_page,
                                "section": current_section or "General"
                            })
                            tail = sub_chunk[-chunk_overlap:] if len(sub_chunk) > chunk_overlap else ""
                            sub_chunk = f"{tail} {sent}".strip() if tail else sent
                        else:
                            # Single sentence exceeds chunk size, split by length
                            chunks.append({
                                "id": str(uuid.uuid4()),
                                "text": sent[:chunk_size],
                                "page": current_page,
                                "section": current_section or "General"
                            })
                            sub_chunk = sent[chunk_size:]
                if sub_chunk:
                    current_chunk = sub_chunk

    if current_chunk:
        chunks.append({
            "id": str(uuid.uuid4()),
            "text": current_chunk,
            "page": current_page,
            "section": current_section or "General"
        })

    return chunks


def extract_pdf_document(
    file_path: str,
    title: Optional[str] = None,
    publisher: Optional[str] = None,
    source_url: Optional[str] = None,
    publication_date: Optional[str] = None,
    version: Optional[str] = None,
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """
    Extracts text from a local PDF file page-by-page using pypdf or PyMuPDF.
    Returns (document_metadata, list_of_chunks).
    """
    if not os.path.exists(file_path):
        raise FileNotFoundError(f"PDF file not found: {file_path}")

    doc_id = f"pdf-{uuid.uuid4().hex[:12]}"
    all_chunks: List[Dict[str, Any]] = []
    total_pages = 0
    doc_title = title or os.path.basename(file_path)
    doc_publisher = publisher or "Clinical Reference"
    doc_date = publication_date or "Unknown"

    if _has_pypdf:
        reader = pypdf.PdfReader(file_path)
        total_pages = len(reader.pages)
        meta = reader.metadata or {}
        if not title and hasattr(meta, "title") and meta.title:
            doc_title = str(meta.title)
        if not publisher and hasattr(meta, "author") and meta.author:
            doc_publisher = str(meta.author)

        for page_idx in range(total_pages):
            page_num = page_idx + 1
            try:
                page_text = reader.pages[page_idx].extract_text() or ""
            except Exception:
                page_text = ""
            
            page_chunks = chunk_text(
                full_text=page_text,
                chunk_size=600,
                chunk_overlap=120,
                page=page_num,
                section=f"Page {page_num}"
            )
            all_chunks.extend(page_chunks)

    elif _has_fitz:
        doc = fitz.open(file_path)
        meta = doc.metadata or {}
        doc_title = title or meta.get("title") or os.path.basename(file_path)
        doc_publisher = publisher or meta.get("author") or "Clinical Reference"
        doc_date = publication_date or meta.get("creationDate") or "Unknown"
        total_pages = len(doc)

        for page_idx in range(total_pages):
            page = doc[page_idx]
            page_num = page_idx + 1
            page_text = page.get_text("text")
            
            page_chunks = chunk_text(
                full_text=page_text,
                chunk_size=600,
                chunk_overlap=120,
                page=page_num,
                section=f"Page {page_num}"
            )
            all_chunks.extend(page_chunks)
        doc.close()
    else:
        raise RuntimeError("No PDF extraction library available (install pypdf or pymupdf).")

    document_meta = {
        "document_id": doc_id,
        "title": doc_title,
        "publisher": doc_publisher,
        "source_url": source_url or file_path,
        "publication_date": doc_date,
        "version": version or "1.0",
        "added_at": datetime.datetime.utcnow().isoformat(),
        "doc_type": "pdf",
        "review_status": "approved",
        "total_pages": total_pages,
        "chunk_count": len(all_chunks)
    }

    return document_meta, all_chunks


async def extract_url_document(
    url: str,
    publisher: Optional[str] = None,
    timeout: float = 15.0
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """
    Fetches an approved medical URL, parses content with BeautifulSoup,
    cleans HTML boilerplate, and extracts chunks.
    """
    headers = {
        "User-Agent": "HealthVaultBot/1.0 (Medical Research & Education; privacy-first prototype)",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    }

    async with httpx.AsyncClient(timeout=timeout, follow_redirects=True) as client:
        response = await client.get(url, headers=headers)
        response.raise_for_status()
        html = response.text

    soup = BeautifulSoup(html, "html.parser")

    # Remove script, style, nav, footer, ads
    for tag in soup(["script", "style", "nav", "footer", "aside", "header", "noscript"]):
        tag.decompose()

    # Extract Title
    title = ""
    if soup.title and soup.title.string:
        title = soup.title.string.strip()
    elif soup.find("h1"):
        title = soup.find("h1").get_text().strip()
    else:
        title = url

    # Try to find main content element
    main_elem = (
        soup.find("main") or 
        soup.find("article") or 
        soup.find("div", {"id": re.compile(r"content|main|article|body", re.I)}) or
        soup.find("body")
    )

    body_text = main_elem.get_text(separator="\n\n") if main_elem else soup.get_text(separator="\n\n")
    
    # Extract metadata like modified date
    modified_date = None
    meta_date = (
        soup.find("meta", {"property": "article:modified_time"}) or
        soup.find("meta", {"name": "dcterms.date"}) or
        soup.find("meta", {"name": "date"}) or
        soup.find("meta", {"name": "last-modified"})
    )
    if meta_date and meta_date.get("content"):
        modified_date = meta_date["content"]

    doc_id = f"url-{uuid.uuid4().hex[:12]}"
    chunks = chunk_text(body_text, chunk_size=600, chunk_overlap=120)

    document_meta = {
        "document_id": doc_id,
        "title": title,
        "publisher": publisher or "Medical Knowledge Source",
        "source_url": url,
        "publication_date": modified_date or "Unknown",
        "version": "web-live",
        "added_at": datetime.datetime.utcnow().isoformat(),
        "doc_type": "web",
        "review_status": "approved",
        "chunk_count": len(chunks)
    }

    return document_meta, chunks
