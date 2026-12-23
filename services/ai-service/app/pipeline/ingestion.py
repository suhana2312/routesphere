from __future__ import annotations

import hashlib
import math
import re
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class KnowledgeDocInput(BaseModel):
    doc_id: str
    tenant_id: str
    source_type: str
    source_ref: str
    title: str
    content: str
    allowed_roles: List[str] = Field(default_factory=lambda: ["DISPATCHER", "FLEET_ADMIN"])
    revoked: bool = False


class KnowledgeChunk(BaseModel):
    chunk_id: str
    doc_id: str
    tenant_id: str
    source_ref: str
    chunk_index: int
    chunk_text: str
    content_hash: str
    allowed_roles: List[str]
    embedding: List[float]
    revoked: bool = False


def deterministic_embedding(text: str, dim: int = 256) -> List[float]:
    """Deterministic unit-norm bag-of-trigrams embedding for reproducible CI and offline retrieval."""
    vec = [0.0] * dim
    norm_text = re.sub(r"\s+", " ", text.lower()).strip()
    if not norm_text:
        return vec
    for i in range(max(1, len(norm_text) - 2)):
        trigram = norm_text[i : i + 3]
        h = int(hashlib.md5(trigram.encode("utf-8")).hexdigest(), 16)
        vec[h % dim] += 1.0
    mag = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [round(x / mag, 6) for x in vec]


def cosine_similarity(a: List[float], b: List[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    return sum(x * y for x, y in zip(a, b))


class KnowledgePipeline:
    def __init__(self):
        self.chunks: Dict[str, KnowledgeChunk] = {}
        self.seen_hashes: Dict[str, str] = {}
        self.failed_docs: List[Dict[str, Any]] = []

    def ingest_batch(self, docs: List[KnowledgeDocInput], chunk_size: int = 300) -> Dict[str, Any]:
        ingested = 0
        deduplicated = 0
        skipped = 0

        for doc in docs:
            clean = doc.content.strip()
            if not clean:
                skipped += 1
                self.failed_docs.append({"doc_id": doc.doc_id, "reason": "EMPTY_CONTENT"})
                continue

            doc_hash = hashlib.sha256(f"{doc.tenant_id}:{doc.source_ref}:{clean}".encode("utf-8")).hexdigest()
            if self.seen_hashes.get(doc.doc_id) == doc_hash and not doc.revoked:
                deduplicated += 1
                continue

            # Remove old chunks on re-index
            to_del = [cid for cid, ch in self.chunks.items() if ch.doc_id == doc.doc_id]
            for cid in to_del:
                del self.chunks[cid]

            words = clean.split()
            for idx in range(0, len(words), chunk_size):
                chunk_text = " ".join(words[idx : idx + chunk_size])
                c_hash = hashlib.sha256(chunk_text.encode("utf-8")).hexdigest()
                cid = f"{doc.doc_id}:{idx // chunk_size}"
                self.chunks[cid] = KnowledgeChunk(
                    chunk_id=cid,
                    doc_id=doc.doc_id,
                    tenant_id=doc.tenant_id,
                    source_ref=doc.source_ref,
                    chunk_index=idx // chunk_size,
                    chunk_text=chunk_text,
                    content_hash=c_hash,
                    allowed_roles=doc.allowed_roles,
                    embedding=deterministic_embedding(chunk_text),
                    revoked=doc.revoked,
                )
            self.seen_hashes[doc.doc_id] = doc_hash
            ingested += 1

        return {"ingested": ingested, "deduplicated": deduplicated, "skipped": skipped, "total_chunks": len(self.chunks)}

    def retrieve(self, tenant_id: str, role: str, query: str, top_k: int = 3, min_score: float = 0.30) -> List[Dict[str, Any]]:
        q_vec = deterministic_embedding(query)
        q_words = {w.rstrip("s") for w in re.findall(r"[a-z0-9]{4,}", query.lower())}
        scored = []
        for ch in self.chunks.values():
            # Strict tenant isolation + role filtering + revocation exclusion
            if ch.tenant_id != tenant_id or ch.revoked or role not in ch.allowed_roles:
                continue
            vec_score = cosine_similarity(q_vec, ch.embedding)
            c_words = {w.rstrip("s") for w in re.findall(r"[a-z0-9]{4,}", ch.chunk_text.lower())}
            lex_score = len(q_words & c_words) / max(1, len(q_words))
            score = 0.5 * vec_score + 0.5 * lex_score
            if score >= min_score:
                scored.append((score, ch))
        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            {
                "chunk_id": ch.chunk_id,
                "source_ref": ch.source_ref,
                "chunk_text": ch.chunk_text,
                "score": round(score, 4),
            }
            for score, ch in scored[:top_k]
        ]
