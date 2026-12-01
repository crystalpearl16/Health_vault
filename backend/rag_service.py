"""
Medical Knowledge Base RAG Service
Vector store powered by persistent ChromaDB and local Sentence Transformers (all-MiniLM-L6-v2).
Provides semantic search, document ingestion, deduplication, and metadata tracking.
"""

import os
import re
import math
import hashlib
import uuid
import datetime
from typing import List, Dict, Any, Optional
import chromadb

# Try importing SentenceTransformer; if not installed, use the lightweight embedding function
try:
    from sentence_transformers import SentenceTransformer
    _has_st = True
except ImportError:
    _has_st = False
    SentenceTransformer = None

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))

# Adapt storage path for serverless environments (e.g. Vercel read-only filesystem)
if os.getenv("VERCEL") or not os.access(BACKEND_DIR, os.W_OK):
    CHROMA_DIR = os.getenv("CHROMA_PATH", "/tmp/chroma_db")
else:
    CHROMA_DIR = os.getenv("CHROMA_PATH", os.path.join(BACKEND_DIR, "chroma_db"))

try:
    os.makedirs(CHROMA_DIR, exist_ok=True)
except Exception:
    pass

# Initialize Chroma Client (PersistentClient with fallback to EphemeralClient)
try:
    _client = chromadb.PersistentClient(path=CHROMA_DIR)
except Exception:
    _client = chromadb.EphemeralClient()

COLLECTION_NAME = os.getenv("CHROMA_COLLECTION", "medical_knowledge")
_collection = _client.get_or_create_collection(
    name=COLLECTION_NAME,
    metadata={"description": "HealthVault verified medical reference knowledge base"}
)

# Load embedding model if SentenceTransformer is available
EMBED_MODEL_NAME = os.getenv("EMBED_MODEL", "all-MiniLM-L6-v2")
_embedder = None
if _has_st and SentenceTransformer is not None:
    try:
        _embedder = SentenceTransformer(EMBED_MODEL_NAME)
    except Exception:
        _embedder = None


def embed_texts(texts: List[str]) -> List[List[float]]:
    """Generates normalized vector embeddings for a list of texts."""
    if _embedder is not None:
        try:
            embeddings = _embedder.encode(texts, show_progress_bar=False, normalize_embeddings=True)
            return embeddings.tolist()
        except Exception:
            pass

    # Lightweight deterministic 384-dim semantic embedding for serverless / non-torch environments
    results = []
    dim = 384
    for text in texts:
        vec = [0.0] * dim
        words = re.findall(r"\w+", text.lower())
        if not words:
            results.append(vec)
            continue
        for i, w in enumerate(words):
            h = int(hashlib.md5(w.encode("utf-8")).hexdigest(), 16)
            idx = h % dim
            sign = 1.0 if ((h >> 8) & 1) else -1.0
            vec[idx] += sign * (1.0 + 1.0 / (i + 1))
            for j in range(len(w) - 2):
                tri = w[j:j+3]
                htri = int(hashlib.md5(tri.encode("utf-8")).hexdigest(), 16)
                tidx = htri % dim
                tsign = 1.0 if ((htri >> 8) & 1) else -1.0
                vec[tidx] += tsign * 0.5
        norm = math.sqrt(sum(x * x for x in vec))
        if norm > 0:
            vec = [x / norm for x in vec]
        results.append(vec)
    return results


def add_document(meta: Dict[str, Any], chunks: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Ingests document metadata and chunked passages into ChromaDB.
    Preserves all provenance attributes (title, publisher, URL, page, section, timestamps).
    """
    if not chunks:
        return {"document_id": meta.get("document_id"), "chunks_added": 0}

    doc_id = meta.get("document_id") or f"doc-{uuid.uuid4().hex[:12]}"
    ids: List[str] = []
    documents: List[str] = []
    metadatas: List[Dict[str, Any]] = []

    for idx, chunk in enumerate(chunks):
        chunk_id = chunk.get("id") or f"{doc_id}-c{idx}"
        ids.append(chunk_id)
        documents.append(chunk["text"])

        # Flatten metadata for ChromaDB compatibility (primitive types only)
        item_meta = {
            "document_id": str(doc_id),
            "title": str(meta.get("title") or "Medical Reference"),
            "publisher": str(meta.get("publisher") or "Clinical Reference"),
            "source_url": str(meta.get("source_url") or ""),
            "publication_date": str(meta.get("publication_date") or "Unknown"),
            "version": str(meta.get("version") or "1.0"),
            "doc_type": str(meta.get("doc_type") or "pdf"),
            "review_status": str(meta.get("review_status") or "approved"),
            "added_at": str(meta.get("added_at") or datetime.datetime.utcnow().isoformat()),
            "page": int(chunk.get("page") or 1),
            "section": str(chunk.get("section") or "General"),
            "chunk_index": int(idx)
        }
        metadatas.append(item_meta)

    # Idempotent indexing: replace existing chunks for this document_id if already present
    delete_document(str(doc_id))

    # Compute embeddings
    embeddings = embed_texts(documents)

    _collection.add(
        ids=ids,
        documents=documents,
        embeddings=embeddings,
        metadatas=metadatas
    )

    return {
        "document_id": doc_id,
        "title": meta.get("title"),
        "chunks_added": len(chunks),
        "total_collection_count": _collection.count()
    }


_STOPWORDS = {
    "i", "me", "my", "the", "a", "an", "and", "or", "is", "am", "are", "was", "were",
    "in", "on", "at", "to", "for", "of", "with", "from", "since", "have", "has", "had",
    "been", "feeling", "experiencing", "today", "mild", "severe", "moderate", "what", "how"
}


def _lexical_overlap(query: str, text: str, title: str = "", section: str = "") -> float:
    q_tokens = {
        t for t in re.findall(r"[a-z0-9]+", query.lower())
        if len(t) > 2 and t not in _STOPWORDS
    }
    if not q_tokens:
        return 0.0
    body_tokens = set(re.findall(r"[a-z0-9]+", text.lower()))
    title_tokens = set(re.findall(r"[a-z0-9]+", f"{title} {section}".lower()))
    body_hits = sum(1 for t in q_tokens if t in body_tokens)
    title_hits = sum(1 for t in q_tokens if t in title_tokens)
    body_ratio = body_hits / len(q_tokens)
    title_bonus = min(0.35, (title_hits / len(q_tokens)) * 0.35)
    return min(1.0, body_ratio * 0.75 + title_bonus)


def search(query: str, top_k: int = 4, relevance_threshold: float = 0.14) -> List[Dict[str, Any]]:
    """
    Retrieves the most semantically relevant medical knowledge passages.
    Combines vector cosine similarity with lexical/title matching and enforces a relevance floor.
    Returns structured results including snippet text, citations, and source metadata.
    """
    total = _collection.count()
    if total == 0:
        return []

    candidate_k = min(max(top_k * 4, 12), total)
    query_vec = embed_texts([query])[0]
    results = _collection.query(
        query_embeddings=[query_vec],
        n_results=candidate_k,
        include=["documents", "metadatas", "distances"]
    )

    hits: List[Dict[str, Any]] = []
    if not results or not results["documents"] or not results["documents"][0]:
        return hits

    for doc, metadata, distance in zip(results["documents"][0], results["metadatas"][0], results["distances"][0]):
        if not doc or not isinstance(metadata, dict):
            continue
        similarity = max(0.0, 1.0 - (float(distance) / 2.0))
        lexical = _lexical_overlap(
            query,
            doc,
            str(metadata.get("title") or ""),
            str(metadata.get("section") or ""),
        )
        combined_score = (0.65 * similarity) + (0.35 * lexical)

        if combined_score < relevance_threshold and similarity < 0.28:
            continue

        hits.append({
            "text": doc,
            "metadata": metadata,
            "distance": round(float(distance), 4),
            "similarity": round(float(similarity), 4),
            "relevance_score": round(float(combined_score), 4),
            "source_label": f"{metadata.get('title')} ({metadata.get('publisher')})",
            "citation": {
                "title": metadata.get("title"),
                "publisher": metadata.get("publisher"),
                "url": metadata.get("source_url"),
                "page": metadata.get("page"),
                "section": metadata.get("section"),
                "doc_type": metadata.get("doc_type"),
                "publication_date": metadata.get("publication_date")
            }
        })

    hits.sort(key=lambda item: item["relevance_score"], reverse=True)
    return hits[:top_k]


def list_documents() -> List[Dict[str, Any]]:
    """
    Returns unique documents currently indexed in ChromaDB with their metadata and chunk counts.
    """
    total = _collection.count()
    if total == 0:
        return []

    # Get all entries
    all_data = _collection.get(include=["metadatas"])
    metadatas = all_data.get("metadatas") or []

    docs_map: Dict[str, Dict[str, Any]] = {}
    for meta in metadatas:
        doc_id = meta.get("document_id")
        if not doc_id:
            continue
        if doc_id not in docs_map:
            docs_map[doc_id] = {
                "document_id": doc_id,
                "title": meta.get("title"),
                "publisher": meta.get("publisher"),
                "source_url": meta.get("source_url"),
                "publication_date": meta.get("publication_date"),
                "version": meta.get("version"),
                "doc_type": meta.get("doc_type"),
                "review_status": meta.get("review_status"),
                "added_at": meta.get("added_at"),
                "chunks": 0
            }
        docs_map[doc_id]["chunks"] += 1

    return list(docs_map.values())


def delete_document(document_id: str) -> int:
    """Removes all chunks associated with a specific document_id."""
    all_data = _collection.get(include=["metadatas"])
    ids = all_data.get("ids") or []
    metas = all_data.get("metadatas") or []

    ids_to_delete = [
        item_id for item_id, meta in zip(ids, metas)
        if meta.get("document_id") == document_id
    ]

    if ids_to_delete:
        _collection.delete(ids=ids_to_delete)

    return len(ids_to_delete)


def get_status() -> Dict[str, Any]:
    """Returns vector database indexing status and statistics."""
    docs = list_documents()
    return {
        "status": "ready",
        "total_chunks": _collection.count(),
        "total_documents": len(docs),
        "embedding_model": EMBED_MODEL_NAME,
        "storage_path": CHROMA_DIR,
        "collection_name": COLLECTION_NAME,
        "documents": docs
    }
