import React, { useState, useEffect } from 'react';
import {
  X,
  Database,
  Upload,
  Globe,
  RefreshCw,
  Trash2,
  FileText,
  CheckCircle2,
  AlertCircle,
  Shield,
  Layers,
  BookOpen
} from 'lucide-react';
import { sanitizeInput, isValidMedicalUrl } from '../utils/sanitize';

interface IndexedDoc {
  document_id: string;
  title: string;
  publisher: string;
  source_url: string;
  publication_date: string;
  version: string;
  doc_type: string;
  review_status: string;
  added_at: string;
  chunks: number;
}

interface MedicalKnowledgeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRefreshKb?: () => void;
}

export const MedicalKnowledgeModal: React.FC<MedicalKnowledgeModalProps> = ({
  isOpen,
  onClose,
  onRefreshKb,
}) => {
  const [adminToken, setAdminToken] = useState('healthvault-admin-secret');
  const [docs, setDocs] = useState<IndexedDoc[]>([]);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Upload state
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docPublisher, setDocPublisher] = useState('');
  const [uploading, setUploading] = useState(false);

  // URL Ingest state
  const [urlInput, setUrlInput] = useState('');
  const [urlPublisher, setUrlPublisher] = useState('');
  const [ingestingUrl, setIngestingUrl] = useState(false);

  const fetchDocs = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/admin/docs', {
        headers: {
          'X-Admin-Token': adminToken,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setDocs(data.documents || []);
      } else {
        setErrorMsg('Admin authorization failed. Please check X-Admin-Token.');
      }
    } catch (err: any) {
      setErrorMsg(`Failed to connect to backend: ${err.message}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      fetchDocs();
    }
  }, [isOpen]);

  const handleSyncMedline = async () => {
    setSyncing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/medlineplus/sync', {
        method: 'POST',
        headers: {
          'X-Admin-Token': adminToken,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setSuccessMsg(`MedlinePlus synced! ${data.curatedTopicsSeeded} topics & guidelines indexed.`);
        fetchDocs();
        onRefreshKb?.();
      } else {
        setErrorMsg('Sync failed. Unauthorized or server error.');
      }
    } catch (err: any) {
      setErrorMsg(`Sync request error: ${err.message}`);
    } finally {
      setSyncing(false);
    }
  };

  const handleUploadPdf = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;

    setUploading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    const cleanTitle = sanitizeInput(docTitle);
    const cleanPublisher = sanitizeInput(docPublisher);

    const formData = new FormData();
    formData.append('file', uploadFile);
    if (cleanTitle) formData.append('title', cleanTitle);
    if (cleanPublisher) formData.append('publisher', cleanPublisher);

    try {
      const res = await fetch('/api/admin/docs/upload', {
        method: 'POST',
        headers: {
          'X-Admin-Token': adminToken,
        },
        body: formData,
      });

      if (res.ok) {
        const data = await res.json();
        setSuccessMsg(`PDF '${data.metadata.title}' indexed into ${data.chunksAdded} chunks!`);
        setUploadFile(null);
        setDocTitle('');
        setDocPublisher('');
        fetchDocs();
        onRefreshKb?.();
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.detail || 'Upload failed.');
      }
    } catch (err: any) {
      setErrorMsg(`Upload error: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  const handleIngestUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUrl = urlInput.trim();
    if (!cleanUrl) return;

    if (!isValidMedicalUrl(cleanUrl)) {
      setErrorMsg('Invalid URL format. Please provide a valid HTTP/HTTPS web address.');
      return;
    }

    setIngestingUrl(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/admin/docs/url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Admin-Token': adminToken,
        },
        body: JSON.stringify({
          url: cleanUrl,
          publisher: sanitizeInput(urlPublisher) || 'Medical Reference',
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setSuccessMsg(`Indexed URL into ${data.chunksAdded} chunks!`);
        setUrlInput('');
        setUrlPublisher('');
        fetchDocs();
        onRefreshKb?.();
      } else {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err.detail || 'URL ingestion failed.');
      }
    } catch (err: any) {
      setErrorMsg(`URL error: ${err.message}`);
    } finally {
      setIngestingUrl(false);
    }
  };

  const handleDelete = async (docId: string) => {
    if (!confirm('Are you sure you want to remove this medical document from ChromaDB?')) return;
    try {
      const res = await fetch(`/api/admin/docs/${docId}`, {
        method: 'DELETE',
        headers: {
          'X-Admin-Token': adminToken,
        },
      });
      if (res.ok) {
        setSuccessMsg('Document removed from vector database.');
        fetchDocs();
        onRefreshKb?.();
      }
    } catch (err: any) {
      setErrorMsg(`Delete failed: ${err.message}`);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-charcoal-900/60 backdrop-blur-xs animate-fade-in">
      <div className="bg-surface w-full max-w-4xl max-h-[90vh] rounded-3xl border border-charcoal-100 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-charcoal-100 bg-emerald-950 text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-800 text-emerald-200 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold flex items-center space-x-2">
                <span>Medical Knowledge Base (RAG) Management</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-800/80 text-[10px] text-emerald-300 font-mono">
                  ChromaDB + SentenceTransformers
                </span>
              </h2>
              <p className="text-xs text-emerald-300/80">
                Grounding medical dialogue in verified MedlinePlus, ICMR & WHO references.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full hover:bg-emerald-900/60 flex items-center justify-center text-emerald-300 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Status / Notices */}
        {errorMsg && (
          <div className="px-6 py-2.5 bg-rose-50 border-b border-rose-200 text-rose-800 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="px-6 py-2.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Action Row: Sync & Token */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-charcoal-50 border border-charcoal-100">
            <div className="flex items-center space-x-2">
              <Shield className="w-4 h-4 text-emerald-700" />
              <span className="text-xs font-semibold text-charcoal-700">Admin Token:</span>
              <input
                type="password"
                value={adminToken}
                onChange={e => setAdminToken(e.target.value)}
                className="px-2 py-1 rounded-lg border border-charcoal-200 text-xs bg-white focus:ring-1 focus:ring-emerald-600 focus:outline-hidden font-mono"
              />
              <button
                type="button"
                onClick={fetchDocs}
                className="px-3 py-1 rounded-lg bg-white border border-charcoal-200 text-xs font-semibold text-charcoal-700 hover:bg-charcoal-100"
              >
                Authenticate
              </button>
            </div>

            <button
              type="button"
              onClick={handleSyncMedline}
              disabled={syncing}
              className="px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-900 text-white text-xs font-bold flex items-center space-x-2 shadow-xs transition-all disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? 'Syncing MedlinePlus...' : 'Sync MedlinePlus Knowledge'}</span>
            </button>
          </div>

          {/* 2 Form Tabs: Upload PDF & Ingest URL */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Upload PDF */}
            <form onSubmit={handleUploadPdf} className="p-4 rounded-2xl bg-surface border border-charcoal-100 space-y-3">
              <h3 className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                <Upload className="w-4 h-4 text-emerald-700" />
                <span>Upload Medical Reference PDF</span>
              </h3>
              <p className="text-[11px] text-charcoal-500">
                Extracts text with PyMuPDF, chunks by section, and generates vector embeddings.
              </p>
              <input
                type="file"
                accept=".pdf"
                onChange={e => setUploadFile(e.target.files?.[0] || null)}
                className="w-full text-xs text-charcoal-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-800 hover:file:bg-emerald-100"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Document Title"
                  value={docTitle}
                  onChange={e => setDocTitle(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-charcoal-200 text-xs bg-white"
                />
                <input
                  type="text"
                  placeholder="Publisher (e.g. ICMR, WHO)"
                  value={docPublisher}
                  onChange={e => setDocPublisher(e.target.value)}
                  className="px-3 py-1.5 rounded-xl border border-charcoal-200 text-xs bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={!uploadFile || uploading}
                className="w-full py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-all disabled:opacity-50"
              >
                {uploading ? 'Extracting & Indexing PDF...' : 'Index PDF Document'}
              </button>
            </form>

            {/* Ingest URL */}
            <form onSubmit={handleIngestUrl} className="p-4 rounded-2xl bg-surface border border-charcoal-100 space-y-3">
              <h3 className="text-xs font-bold text-charcoal-900 flex items-center space-x-1.5">
                <Globe className="w-4 h-4 text-emerald-700" />
                <span>Add Approved Medical Reference URL</span>
              </h3>
              <p className="text-[11px] text-charcoal-500">
                Extracts clean clinical article body, strips boilerplate, and stores provenance.
              </p>
              <input
                type="url"
                placeholder="https://medlineplus.gov/..."
                value={urlInput}
                onChange={e => setUrlInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-charcoal-200 text-xs bg-white focus:ring-1 focus:ring-emerald-600 focus:outline-hidden"
              />
              <input
                type="text"
                placeholder="Publisher / Organization (optional)"
                value={urlPublisher}
                onChange={e => setUrlPublisher(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl border border-charcoal-200 text-xs bg-white"
              />
              <button
                type="submit"
                disabled={!urlInput.trim() || ingestingUrl}
                className="w-full py-2 rounded-xl bg-charcoal-900 hover:bg-charcoal-800 text-white text-xs font-bold transition-all disabled:opacity-50"
              >
                {ingestingUrl ? 'Crawling & Embedding...' : 'Index Medical URL'}
              </button>
            </form>
          </div>

          {/* Currently Indexed Documents List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-charcoal-900 uppercase tracking-wider flex items-center space-x-2">
                <BookOpen className="w-4 h-4 text-emerald-700" />
                <span>Indexed Medical References ({docs.length})</span>
              </h3>
              <span className="text-xs text-charcoal-500">
                Total Chunks: {docs.reduce((acc, d) => acc + d.chunks, 0)}
              </span>
            </div>

            {loading ? (
              <p className="text-xs text-charcoal-500 py-4 text-center">Loading indexed documents...</p>
            ) : docs.length === 0 ? (
              <div className="p-6 rounded-2xl bg-charcoal-50 border border-charcoal-100 text-center text-xs text-charcoal-500">
                No documents found. Click "Sync MedlinePlus Knowledge" above to seed standard clinical guidelines.
              </div>
            ) : (
              <div className="space-y-2">
                {docs.map(doc => (
                  <div
                    key={doc.document_id}
                    className="p-3.5 rounded-2xl bg-white border border-charcoal-100 flex items-center justify-between shadow-2xs hover:border-emerald-200 transition-colors"
                  >
                    <div className="space-y-1 max-w-[80%]">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-xs text-charcoal-900">{doc.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                          {doc.doc_type.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-charcoal-400">
                          {doc.chunks} chunks
                        </span>
                      </div>
                      <p className="text-[11px] text-charcoal-500 truncate">
                        Publisher: <strong className="text-charcoal-700">{doc.publisher}</strong> · URL:{' '}
                        <a
                          href={doc.source_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 hover:underline"
                        >
                          {doc.source_url}
                        </a>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDelete(doc.document_id)}
                      className="p-2 rounded-xl text-charcoal-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      title="Remove from ChromaDB"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-charcoal-100 bg-charcoal-50 flex items-center justify-between text-[11px] text-charcoal-500">
          <span>Storage: Local Persistent DuckDB / Parquet Vector Store</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-charcoal-800 text-white font-semibold hover:bg-charcoal-900"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
