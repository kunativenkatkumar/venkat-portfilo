from dataclasses import dataclass
from typing import Any, Dict, List
import uuid
from sqlalchemy.orm import Session

from app.rag.pipeline import retrieve_guideline_passages


@dataclass
class RAGEvalCase:
    query: str
    expected_keywords: List[str]
    expected_page: int | None = None


def evaluate_grant_rag(
    db: Session,
    *,
    grant_id: uuid.UUID,
    cases: List[RAGEvalCase],
    top_k: int = 5,
) -> Dict[str, Any]:
    """
    Evaluate RAG retrieval quality for a grant:
    - Keyword hit rate@k
    - Page citation accuracy@k
    - Cross-grant isolation check (all returned passages belong strictly to grant_id)
    """
    total = len(cases)
    if total == 0:
        return {"total_cases": 0, "keyword_recall_at_k": 0.0, "page_hit_rate": 0.0, "grant_isolation_passed": True, "details": []}

    keyword_hits = 0
    page_hits = 0
    page_checked = 0
    isolation_ok = True
    details: List[Dict[str, Any]] = []

    for case in cases:
        passages = retrieve_guideline_passages(db, grant_id=grant_id, query=case.query, top_k=top_k)
        for p in passages:
            if p["grant_id"] != grant_id:
                isolation_ok = False
        combined_text = " ".join(p["original_text"].lower() for p in passages)
        kw_matched = all(kw.lower() in combined_text for kw in case.expected_keywords)
        if kw_matched:
            keyword_hits += 1

        page_matched = None
        if case.expected_page is not None:
            page_checked += 1
            page_matched = any(p["page_number"] == case.expected_page for p in passages)
            if page_matched:
                page_hits += 1

        details.append(
            {
                "query": case.query,
                "retrieved_count": len(passages),
                "keyword_matched": kw_matched,
                "page_matched": page_matched,
                "top_pages": [p["page_number"] for p in passages],
            }
        )

    return {
        "total_cases": total,
        "keyword_recall_at_k": round(keyword_hits / total, 4),
        "page_hit_rate": round(page_hits / page_checked, 4) if page_checked else None,
        "grant_isolation_passed": isolation_ok,
        "details": details,
    }
