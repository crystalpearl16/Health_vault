"""
Medical Knowledge Base RAG Service
Vector store powered by persistent ChromaDB and local Sentence Transformers (all-MiniLM-L6-v2).
Provides semantic search, document ingestion, deduplication, and metadata tracking.
"""

import os
import uuid
import datetime
from typing import List, Dict, Any, Optional
import chromadb
from sentence_transformers import SentenceTransformer

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
CHROMA_DIR = os.getenv("CHROMA_PATH", os.path.join(BACKEND_DIR, "chroma_db"))
os.makedirs(CHROMA_DIR, exist_ok=True)

# Initialize Chroma PersistentClient
_client = chromadb.PersistentClient(path=CHROMA_DIR)
COLLECTION_NAME = os.getenv("CHROMA_COLLECTION", "medical_knowledge")
_collection = _client.get_or_create_collection(
    name=COLLECTION_NAME,
    metadata={"description": "HealthVault verified medical reference knowledge base"}
)

# Load embedding model
EMBED_MODEL_NAME = os.getenv("EMBED_MODEL", "all-MiniLM-L6-v2")
_embedder = SentenceTransformer(EMBED_MODEL_NAME)


def embed_texts(texts: List[str]) -> List[List[float]]:
    """Generates normalized vector embeddings for a list of texts."""
    embeddings = _embedder.encode(texts, show_progress_bar=False, normalize_embeddings=True)
    return embeddings.tolist()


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


def search(query: str, top_k: int = 4, relevance_threshold: float = 0.35) -> List[Dict[str, Any]]:
    """
    Retrieves the most semantically relevant medical knowledge passages.
    Returns structured results including snippet text, citations, and source metadata.
    """
    if _collection.count() == 0:
        return []

    query_vec = embed_texts([query])[0]
    results = _collection.query(
        query_embeddings=[query_vec],
        n_results=min(top_k, _collection.count()),
        include=["documents", "metadatas", "distances"]
    )

    hits: List[Dict[str, Any]] = []
    if not results or not results["documents"] or not results["documents"][0]:
        return hits

    for doc, metadata, distance in zip(results["documents"][0], results["metadatas"][0], results["distances"][0]):
        # In Chroma with cosine/normalized distance, distance usually ranges [0, 2] (smaller is closer)
        # Cosine similarity roughly = 1 - distance
        similarity = 1.0 - (distance / 2.0)
        
        hits.append({
            "text": doc,
            "metadata": metadata,
            "distance": round(float(distance), 4),
            "similarity": round(float(similarity), 4),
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

    return hits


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
