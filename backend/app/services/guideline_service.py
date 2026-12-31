from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional
import uuid
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.llm import generate_grounded_json
from app.core.logging import get_logger
from app.database.models import (
    Grant,
    GrantGuideline,
    GuidelineChunk,
    Requirement,
    RequirementCondition,
)
from app.rag.pipeline import index_guideline_chunks, retrieve_guideline_passages
from app.services.extraction import chunk_extracted_pages, extract_document_text
from app.services.storage import StorageService

logger = get_logger(__name__)


# Deterministic evidence-backed requirement patterns extracted when parsing official guidelines
CANDIDATE_REQUIREMENT_PATTERNS = [
    {
        "keywords": ("venue permission", "permission letter", "landlord consent", "owner permission", "private or rented", "rented venue", "private venue"),
        "name": "Venue Permission Letter",
        "document_type_code": "venue_permission_letter",
        "category": "conditional",
        "description": "Signed authorization letter or lease agreement from the property owner or landlord permitting project activities.",
        "condition": {"venue_type": ["private", "rented"]},
        "condition_desc": "Required when venue_type is private or rented",
    },
    {
        "keywords": ("municipal permit", "city permit", "public park", "public space", "public venue"),
        "name": "Municipal Event / Public Space Permit",
        "document_type_code": "municipal_permit",
        "category": "conditional",
        "description": "Local government or municipal authorization for projects hosted in public spaces.",
        "condition": {"venue_type": ["public"]},
        "condition_desc": "Required when venue_type is public",
    },
    {
        "keywords": ("safeguarding", "child protection", "minors", "youth", "under 18"),
        "name": "Youth & Vulnerable Persons Safeguarding Policy",
        "document_type_code": "safeguarding_policy",
        "category": "conditional",
        "description": "Organization safeguarding policy and background screening protocol when serving minors.",
        "condition": {"involves_minors": True},
        "condition_desc": "Required when project involves minors",
    },
    {
        "keywords": ("501(c)(3)", "tax-exempt", "tax exempt", "charity registration", "nonprofit registration", "incorporation"),
        "name": "Tax-Exempt / Nonprofit Registration Certificate",
        "document_type_code": "tax_exempt_certificate",
        "category": "mandatory",
        "description": "Official nonprofit registration certificate or IRS 501(c)(3) / charity determination letter.",
        "condition": {},
        "condition_desc": "Mandatory for all eligible applicant organizations",
    },
    {
        "keywords": ("project budget", "itemized budget", "detailed budget", "budget breakdown"),
        "name": "Itemized Project Budget",
        "document_type_code": "project_budget",
        "category": "mandatory",
        "description": "Line-item project budget matching requested grant funding and allowable expense categories.",
        "condition": {},
        "condition_desc": "Mandatory for all applications",
    },
    {
        "keywords": ("certificate of insurance", "liability insurance", "general liability"),
        "name": "Certificate of General Liability Insurance",
        "document_type_code": "insurance_certificate",
        "category": "conditional",
        "description": "Active general liability insurance certificate covering project operations and venue activities.",
        "condition": {"or": [{"field": "venue_type", "op": "in", "value": ["private", "rented", "public", "community_center"]}, {"field": "funding_requested", "op": "gt", "value": 10000}]},
        "condition_desc": "Required for physical community venues or funding requested above 10,000",
    },
    {
        "keywords": ("audited financial", "financial statement", "annual financial"),
        "name": "Annual Financial Statements",
        "document_type_code": "financial_statement",
        "category": "conditional",
        "description": "Recent financial statement or audit report for grants exceeding threshold funding.",
        "condition": {"funding_requested": {"gt": 25000}},
        "condition_desc": "Required when funding_requested > 25,000",
    },
    {
        "keywords": ("board resolution", "governing board"),
        "name": "Board Authorization Resolution",
        "document_type_code": "board_resolution",
        "category": "optional",
        "description": "Signed board resolution endorsing the grant application.",
        "condition": {},
        "condition_desc": "Recommended / optional supporting governance attachment",
    },
]


def _extract_candidate_requirements_from_chunks(
    chunks: List[GuidelineChunk],
    *,
    grant: Grant,
    guideline: GrantGuideline,
) -> List[Dict[str, Any]]:
    """
    Extract AI-proposed candidate requirements backed by explicit chunk citations.
    Never creates uncited requirements.
    """
    proposals: List[Dict[str, Any]] = []
    seen_codes: set[str] = set()

    # 1. Try OpenAI grounded extraction when configured
    sample_passages = [
        {
            "page_number": c.page_number,
            "section": c.section,
            "chunk_id": c.chunk_id,
            "original_text": c.content,
        }
        for c in chunks[:10]
    ]
    llm_res = generate_grounded_json(
        system_prompt=(
            "You extract grant supporting document requirements from official guideline passages. "
            "Return JSON: {\"requirements\": [{\"name\": str, \"document_type_code\": str, "
            "\"category\": \"mandatory\"|\"conditional\"|\"optional\", \"description\": str, "
            "\"page_number\": int, \"section\": str, \"source_excerpt\": str, "
            "\"condition_expression\": dict}]}. "
            "Only include requirements explicitly stated in the passages."
        ),
        user_prompt=f"Extract document requirements for grant '{grant.title}' (guideline v{guideline.version}).",
        evidence_passages=sample_passages,
    )
    if llm_res and isinstance(llm_res.get("requirements"), list):
        for item in llm_res["requirements"]:
            code = re.sub(r"[^a-z0-9_]", "_", str(item.get("document_type_code") or item.get("name", "")).lower()).strip("_")
            if not code or code in seen_codes:
                continue
            page_num = item.get("page_number")
            if not isinstance(page_num, int):
                continue
            seen_codes.add(code)
            proposals.append(
                {
                    "name": str(item.get("name", code))[:255],
                    "document_type_code": code[:100],
                    "category": item.get("category") if item.get("category") in ("mandatory", "conditional", "optional") else "conditional",
                    "description": str(item.get("description", ""))[:2000],
                    "source_page": page_num,
                    "source_reference": f"Page {page_num}, {item.get('section', 'Guideline')}",
                    "source_excerpt": str(item.get("source_excerpt", ""))[:600],
                    "condition_expression": item.get("condition_expression") if isinstance(item.get("condition_expression"), dict) else {},
                    "condition_desc": "Extracted from official guideline passage",
                }
            )

    # 2. Deterministic citation-backed pattern matching across all chunks
    for ch in chunks:
        low = ch.content.lower()
        for pat in CANDIDATE_REQUIREMENT_PATTERNS:
            code = pat["document_type_code"]
            if code in seen_codes:
                continue
            if any(kw in low for kw in pat["keywords"]):
                seen_codes.add(code)
                proposals.append(
                    {
                        "name": pat["name"],
                        "document_type_code": code,
                        "category": pat["category"],
                        "description": pat["description"],
                        "source_page": ch.page_number,
                        "source_reference": f"Page {ch.page_number}, {ch.section}",
                        "source_excerpt": ch.content[:450],
                        "condition_expression": pat["condition"],
                        "condition_desc": pat["condition_desc"],
                    }
                )

    return proposals


def process_guideline_document(db: Session, guideline_id: uuid.UUID) -> GrantGuideline:
    """
    Full guideline ingestion pipeline:
    Read from private storage -> Extract text (PyMuPDF/DOCX/Tesseract OCR) ->
    Chunk (~700 tokens, 100 overlap, preserve page & section) ->
    Index into PostgreSQL + ChromaDB -> Propose cited candidate requirements (pending admin approval).
    """
    guideline = db.scalar(select(GrantGuideline).where(GrantGuideline.id == guideline_id))
    if not guideline:
        raise ValueError(f"Guideline {guideline_id} not found.")

    grant = db.scalar(select(Grant).where(Grant.id == guideline.grant_id))
    if not grant:
        raise ValueError(f"Parent grant {guideline.grant_id} not found.")

    guideline.processing_status = "processing"
    guideline.processing_error = None
    db.commit()

    storage = StorageService()
    try:
        raw_bytes = storage.read_bytes(guideline.file_path)
        extraction = extract_document_text(raw_bytes, guideline.file_name)
        chunks = chunk_extracted_pages(extraction.pages, target_tokens=700, overlap_tokens=100)

        # Remove prior chunks only for this exact guideline_id if reprocessed
        existing_chunks = list(
            db.scalars(select(GuidelineChunk).where(GuidelineChunk.guideline_id == guideline.id)).all()
        )
        for old in existing_chunks:
            db.delete(old)
        db.flush()

        db_chunks = index_guideline_chunks(
            db,
            grant_id=grant.id,
            guideline_id=guideline.id,
            guideline_version=guideline.version,
            chunks=chunks,
        )

        guideline.page_count = extraction.page_count
        guideline.ocr_used = extraction.ocr_used
        guideline.processing_status = "indexed"

        # Generate AI-proposed requirements (marked pending for admin approval; never overwrite approved rules)
        existing_codes = {
            r.document_type_code
            for r in db.scalars(
                select(Requirement).where(
                    Requirement.guideline_id == guideline.id,
                )
            ).all()
        }
        proposals = _extract_candidate_requirements_from_chunks(
            db_chunks, grant=grant, guideline=guideline
        )
        for prop in proposals:
            if prop["document_type_code"] in existing_codes:
                continue
            req = Requirement(
                grant_id=grant.id,
                guideline_id=guideline.id,
                guideline_version=guideline.version,
                name=prop["name"],
                description=prop["description"],
                document_type_code=prop["document_type_code"],
                category=prop["category"],
                origin="ai_proposed",
                approval_status="pending",
                source_reference=prop["source_reference"],
                source_page=prop["source_page"],
                source_excerpt=prop["source_excerpt"],
                rule_version=1,
                is_active=True,
            )
            db.add(req)
            db.flush()
            if prop["condition_expression"]:
                cond = RequirementCondition(
                    requirement_id=req.id,
                    rule_version=1,
                    logic_operator="AND",
                    condition_expression=prop["condition_expression"],
                    description=prop["condition_desc"],
                )
                db.add(cond)

        db.commit()
        db.refresh(guideline)
        return guideline
    except Exception as exc:
        logger.error("guideline_processing_failed", guideline_id=str(guideline_id), error=str(exc))
        guideline.processing_status = "failed"
        guideline.processing_error = str(exc)
        db.commit()
        raise
