import os
import sys
import tempfile

# Keep pytest ChromaDB and SQLite isolated from the live development server's workspace data
if "CHROMA_PATH" not in os.environ:
    os.environ["CHROMA_PATH"] = tempfile.mkdtemp(prefix="hv_pytest_chroma_")
if "HEALTHVAULT_DB_PATH" not in os.environ:
    os.environ["HEALTHVAULT_DB_PATH"] = os.path.join(
        tempfile.mkdtemp(prefix="hv_pytest_db_"),
        "healthvault_test.db",
    )

BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)


def pytest_sessionstart(session):
    import medlineplus
    import rag_service
    if rag_service.get_status().get("total_documents", 0) == 0:
        medlineplus.seed_curated_medlineplus_knowledge()
        medlineplus.seed_clinical_guidelines()
