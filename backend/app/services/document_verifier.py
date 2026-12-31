from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional, Tuple

from app.core.security import sanitize_untrusted_text
from app.services.extraction import extract_document_text


CATEGORY_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "venue_permission_letter": (
        "permission",
        "venue",
        "consent",
        "owner",
        "landlord",
        "lease",
        "premises",
        "facility use",
        "authorization to use",
    ),
    "tax_exempt_certificate": (
        "501(c)(3)",
        "tax exempt",
        "irs determination",
        "charity registration",
        "nonprofit status",
        "ein",
        "charitable status",
    ),
    "insurance_certificate": (
        "certificate of insurance",
        "general liability",
        "policy number",
        "coverage",
        "insured",
        "expiration date",
        "acord",
    ),
    "project_budget": (
        "budget",
        "line item",
        "personnel",
        "equipment",
        "operating cost",
        "total requested",
        "expenditure",
    ),
    "safeguarding_policy": (
        "safeguarding",
        "child protection",
        "background check",
        "vulnerable",
        "youth",
        "minor",
        "code of conduct",
    ),
    "board_resolution": (
        "board resolution",
        "board of directors",
        "resolved that",
        "quorum",
        "secretary",
        "minutes",
    ),
    "financial_statement": (
        "balance sheet",
        "income statement",
        "audited financial",
        "revenue",
        "assets",
        "liabilities",
        "fiscal year",
    ),
    "municipal_permit": (
        "municipal permit",
        "city permit",
        "fire marshal",
        "occupancy permit",
        "event permit",
        "zoning",
    ),
}

_EXPIRY_RE = re.compile(
    r"(?i)(?:expir(?:es|ation|y)|valid\s+through|valid\s+until|term\s+ends?)[:\s-]*(\d{4}-\d{2}-\d{2}|\d{1,2}/\d{1,2}/\d{4})"
)


def parse_detected_expiry(text: str) -> Optional[datetime]:
    match = _EXPIRY_RE.search(text or "")
    if not match:
        return None
    raw = match.group(1).strip()
    for fmt in ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y"):
        try:
            dt = datetime.strptime(raw, fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def classify_document_text(text: str, filename: str) -> Tuple[str, float, Dict[str, int]]:
    haystack = f"{filename} {text}".lower()
    scores: Dict[str, int] = {}
    for category, kws in CATEGORY_KEYWORDS.items():
        score = sum(1 for kw in kws if kw in haystack)
        if score > 0:
            scores[category] = score

    if not scores:
        return "supporting_document", 0.35, {}

    best_cat = max(scores, key=lambda k: scores[k])
    hits = scores[best_cat]
    confidence = min(0.96, round(0.45 + 0.12 * hits, 2))
    return best_cat, confidence, scores


def verify_uploaded_document_content(
    *,
    content: bytes,
    filename: str,
    expected_document_type: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Analyze uploaded document readability, text completeness, classification, and expiry date.
    Explicitly states that authenticity is NOT cryptographically verified and recommends human review.
    """
    extraction = extract_document_text(content, filename)
    safe_preview = sanitize_untrusted_text(extraction.full_text, max_chars=2000)
    char_count = len(extraction.full_text.strip())

    # Readability score heuristic based on extracted text density and OCR availability
    if char_count >= 250:
        readability_score = 0.92
    elif char_count >= 60:
        readability_score = 0.72
    elif char_count > 0:
        readability_score = 0.45
    else:
        readability_score = 0.15

    predicted_category, confidence, keyword_hits = classify_document_text(
        extraction.full_text, filename
    )
    expiry_dt = parse_detected_expiry(extraction.full_text)
    now = datetime.now(timezone.utc)
    is_expired = bool(expiry_dt and expiry_dt < now)

    matches_expected = True
    mismatch_reason = None
    if expected_document_type and predicted_category != "supporting_document":
        if expected_document_type != predicted_category and confidence >= 0.65:
            matches_expected = False
            mismatch_reason = (
                f"Document appears to be '{predicted_category}' rather than expected '{expected_document_type}'."
            )

    issues: List[str] = []
    if readability_score < 0.5:
        issues.append("Low extractable text volume; verify file scan clarity or upload searchable PDF/DOCX.")
    if is_expired and expiry_dt:
        issues.append(f"Detected expiration date ({expiry_dt.date().isoformat()}) is in the past.")
    if mismatch_reason:
        issues.append(mismatch_reason)
    issues.extend(extraction.warnings)

    decision = "needs_review"
    notes_parts = [
        f"Classified as '{predicted_category}' (confidence {int(confidence * 100)}%).",
        f"Readability score: {int(readability_score * 100)}% ({extraction.page_count} page(s)).",
        "Automated check does not verify legal authenticity or signatures; human reviewer sign-off required.",
    ]
    if issues:
        notes_parts.append("Flags: " + " | ".join(issues))

    return {
        "predicted_category": predicted_category,
        "classification_confidence": confidence,
        "extracted_text_preview": safe_preview,
        "readability_score": readability_score,
        "detected_expiry_date": expiry_dt,
        "is_expired": is_expired,
        "matches_expected": matches_expected,
        "needs_human_review": True,
        "decision": decision,
        "issues": issues,
        "verification_notes": " ".join(notes_parts),
        "findings": {
            "page_count": extraction.page_count,
            "ocr_used": extraction.ocr_used,
            "ocr_available": extraction.ocr_available,
            "keyword_hits": keyword_hits,
            "authenticity_verified": False,
            "issues": issues,
        },
    }
