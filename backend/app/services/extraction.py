from dataclasses import dataclass
import io
import re
import shutil
from typing import List, Optional
import docx
import pymupdf
from PIL import Image
import pytesseract

from app.core.config import get_settings
from app.core.logging import get_logger

logger = get_logger(__name__)


@dataclass
class ExtractedPage:
    page_number: int
    section: str
    text: str
    ocr_used: bool = False


@dataclass
class ExtractionResult:
    pages: List[ExtractedPage]
    full_text: str
    page_count: int
    ocr_used: bool
    ocr_available: bool
    warnings: List[str]


@dataclass
class ChunkRecord:
    chunk_index: int
    page_number: int
    section: str
    content: str
    token_count: int


def is_tesseract_available() -> bool:
    settings = get_settings()
    cmd = settings.tesseract_cmd
    if shutil.which(cmd):
        return True
    for candidate in (
        r"C:\Program Files\Tesseract-OCR\tesseract.exe",
        r"C:\Program Files (x86)\Tesseract-OCR\tesseract.exe",
    ):
        if shutil.which(candidate):
            pytesseract.pytesseract.tesseract_cmd = candidate
            return True
    return False


def clean_extracted_text(text: str) -> str:
    if not text:
        return ""
    text = text.replace("\x00", " ")
    text = re.sub(r"\r\n|\r", "\n", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    lines = [line.strip() for line in text.splitlines()]
    return "\n".join(lines).strip()


_HEADING_RE = re.compile(
    r"^(?:section\s+\d+(?:\.\d+)*[:.\s-]+.+|\d+(?:\.\d+)*\s+[A-Z][A-Za-z0-9\s,&/-]{3,80}|[A-Z][A-Z\s,&/-]{4,60})$"
)


def detect_section_title(page_text: str, current_section: str = "General") -> str:
    for line in page_text.splitlines()[:12]:
        stripped = line.strip()
        if len(stripped) < 4 or len(stripped) > 95:
            continue
        if _HEADING_RE.match(stripped):
            return stripped
    return current_section


def _ocr_pil_image(img: Image.Image) -> str:
    return pytesseract.image_to_string(img)


def extract_document_text(content: bytes, filename: str) -> ExtractionResult:
    ext = "." + filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    ocr_avail = is_tesseract_available()
    warnings: List[str] = []
    pages: List[ExtractedPage] = []
    ocr_used = False
    current_section = "General"

    if ext == ".pdf":
        doc = pymupdf.open(stream=content, filetype="pdf")
        try:
            for idx in range(len(doc)):
                page = doc[idx]
                page_num = idx + 1
                raw_text = clean_extracted_text(page.get_text("text") or "")
                page_ocr = False
                if len(raw_text) < 40:
                    if ocr_avail:
                        pix = page.get_pixmap(dpi=220)
                        img = Image.open(io.BytesIO(pix.tobytes("png")))
                        ocr_text = clean_extracted_text(_ocr_pil_image(img))
                        if ocr_text:
                            raw_text = ocr_text
                            page_ocr = True
                            ocr_used = True
                    else:
                        warnings.append(
                            f"Page {page_num} contains minimal embedded text and Tesseract OCR binary is unavailable."
                        )
                current_section = detect_section_title(raw_text, current_section)
                pages.append(
                    ExtractedPage(
                        page_number=page_num,
                        section=current_section,
                        text=raw_text,
                        ocr_used=page_ocr,
                    )
                )
        finally:
            doc.close()

    elif ext == ".docx":
        document = docx.Document(io.BytesIO(content))
        current_lines: List[str] = []
        virtual_page = 1
        char_budget = 0
        for para in document.paragraphs:
            text = para.text.strip()
            if not text:
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if "heading" in style_name:
                if current_lines and char_budget > 1800:
                    page_body = clean_extracted_text("\n".join(current_lines))
                    pages.append(
                        ExtractedPage(
                            page_number=virtual_page,
                            section=current_section,
                            text=page_body,
                        )
                    )
                    virtual_page += 1
                    current_lines = []
                    char_budget = 0
                current_section = text[:120]
            current_lines.append(text)
            char_budget += len(text)
            if char_budget >= 2800:
                page_body = clean_extracted_text("\n".join(current_lines))
                pages.append(
                    ExtractedPage(
                        page_number=virtual_page,
                        section=current_section,
                        text=page_body,
                    )
                )
                virtual_page += 1
                current_lines = []
                char_budget = 0

        for table in document.tables:
            for row in table.rows:
                row_text = " | ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    current_lines.append(row_text)
                    char_budget += len(row_text)

        if current_lines:
            pages.append(
                ExtractedPage(
                    page_number=virtual_page,
                    section=current_section,
                    text=clean_extracted_text("\n".join(current_lines)),
                )
            )
        if not pages:
            pages.append(ExtractedPage(page_number=1, section="General", text=""))

    elif ext == ".doc":
        # Legacy .doc binary fallback: extract printable ASCII/UTF-16 strings safely
        decoded = content.decode("latin-1", errors="ignore")
        printable = re.findall(r"[A-Za-z0-9 ,.;:()/'\"%$-]{6,}", decoded)
        cleaned = clean_extracted_text("\n".join(printable))
        pages.append(ExtractedPage(page_number=1, section="Document", text=cleaned))
        if not cleaned:
            warnings.append("Legacy .doc binary format yielded minimal readable text; convert to DOCX or PDF for full accuracy.")

    elif ext in (".jpg", ".jpeg", ".png"):
        img = Image.open(io.BytesIO(content))
        if ocr_avail:
            ocr_text = clean_extracted_text(_ocr_pil_image(img))
            ocr_used = True
            pages.append(ExtractedPage(page_number=1, section="Scanned Document", text=ocr_text, ocr_used=True))
        else:
            warnings.append("Image uploaded; Tesseract OCR binary is not installed on host, so OCR text extraction was skipped.")
            pages.append(ExtractedPage(page_number=1, section="Scanned Document", text="", ocr_used=False))
    else:
        raise ValueError(f"Unsupported extension for extraction: {ext}")

    full_text = "\n\n".join(f"[Page {p.page_number} | {p.section}]\n{p.text}" for p in pages if p.text)
    return ExtractionResult(
        pages=pages,
        full_text=full_text,
        page_count=len(pages),
        ocr_used=ocr_used,
        ocr_available=ocr_avail,
        warnings=warnings,
    )


def estimate_tokens(text: str) -> int:
    # Approximate token count (~1.3 tokens per whitespace word for English prose)
    words = text.split()
    return max(1, int(len(words) * 1.3)) if words else 0


def chunk_extracted_pages(
    pages: List[ExtractedPage],
    *,
    target_tokens: int = 700,
    overlap_tokens: int = 100,
) -> List[ChunkRecord]:
    """
    Split extracted pages into ~700-token chunks with ~100-token overlap while preserving
    page numbers and section titles.
    """
    target_words = max(120, int(target_tokens / 1.3))
    overlap_words = max(20, int(overlap_tokens / 1.3))
    chunks: List[ChunkRecord] = []
    chunk_index = 0

    for page in pages:
        text = page.text.strip()
        if not text:
            continue
        section = detect_section_title(text, page.section)
        paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
        words_pool: List[str] = []
        for para in paragraphs:
            words_pool.extend(para.split())

        if not words_pool:
            continue

        start = 0
        while start < len(words_pool):
            end = min(len(words_pool), start + target_words)
            chunk_words = words_pool[start:end]
            chunk_text = " ".join(chunk_words).strip()
            if chunk_text:
                chunks.append(
                    ChunkRecord(
                        chunk_index=chunk_index,
                        page_number=page.page_number,
                        section=section,
                        content=chunk_text,
                        token_count=estimate_tokens(chunk_text),
                    )
                )
                chunk_index += 1
            if end >= len(words_pool):
                break
            start = max(start + 1, end - overlap_words)

    return chunks
