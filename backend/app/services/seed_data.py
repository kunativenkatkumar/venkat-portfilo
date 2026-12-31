from datetime import datetime, timedelta, timezone
import hashlib
import io
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.logging import get_logger
from app.core.security import hash_password
from app.database.models import (
    Grant,
    GrantGuideline,
    Organization,
    OrganizationMember,
    Profile,
    Requirement,
    RequirementCondition,
)
from app.services.extraction import chunk_extracted_pages, extract_document_text
from app.rag.pipeline import index_guideline_chunks
from app.services.storage import StorageService

logger = get_logger(__name__)


def _build_pdf_bytes(title: str, pages_content: list[tuple[str, list[str]]]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    width, height = letter
    for page_idx, (heading, lines) in enumerate(pages_content, start=1):
        y = height - 60
        c.setFont("Helvetica-Bold", 14)
        c.drawString(54, y, f"{title} — Official Grant Guidelines")
        y -= 24
        c.setFont("Helvetica-Bold", 11)
        c.drawString(54, y, heading)
        y -= 20
        c.setFont("Helvetica", 10)
        for line in lines:
            c.drawString(54, y, line)
            y -= 16
        c.setFont("Helvetica", 8)
        c.drawString(54, 36, f"Page {page_idx} | Official Guidance Document")
        c.showPage()
    c.save()
    return buf.getvalue()


DEMO_GRANTS = [
    {
        "title": "Neighborhood Community Spaces & Youth Grant",
        "funding_organization": "Metro Civic Foundation (Demo Data)",
        "description": (
            "Supports registered nonprofits, charities, and community groups upgrading shared community spaces, "
            "neighborhood hubs, and youth enrichment programs."
        ),
        "funding_amount": 500000.0,
        "min_funding": 5000.0,
        "max_funding": 50000.0,
        "eligibility_criteria": {
            "allowed_organization_types": ["nonprofit", "charity", "community_group", "local_association", "school_pta"],
            "requires_registration": True,
        },
        "days_until_deadline": 45,
        "geographic_restrictions": ["United States", "Canada", "United Kingdom"],
        "project_categories": ["Community Infrastructure", "Youth Education", "Arts & Culture", "Health & Wellness"],
        "guideline_pages": [
            (
                "Section 1: Eligibility & Funding Limits",
                [
                    "1.1 Eligible Organizations: Registered nonprofits, charities, community groups, and local associations.",
                    "1.2 Funding Limits: Applicants may request between $5,000 and $50,000 for 6 to 24 month projects.",
                    "1.3 Mandatory Core Documents: Every applicant must submit a valid Tax-Exempt / Nonprofit Registration",
                    "Certificate and an Itemized Project Budget matching requested funds.",
                ],
            ),
            (
                "Section 2: Venue & Conditional Supporting Documents",
                [
                    "2.1 Venue Permission Letter (Conditional): Projects hosted in private or rented venues MUST include",
                    "a signed Venue Permission Letter or valid lease agreement from the property owner.",
                    "2.2 Municipal Permit (Conditional): Events or programs hosted in public parks or public venues",
                    "require a Municipal Event / Public Space Permit.",
                    "2.3 Youth Safeguarding Policy (Conditional): Any project serving minors under 18 must provide",
                    "an active Youth & Vulnerable Persons Safeguarding Policy with background check procedures.",
                    "2.4 General Liability Insurance: Required for all physical venue programs or requests above $10,000.",
                    "2.5 Financial Statements: Annual Financial Statements are required when funding requested exceeds $25,000.",
                    "2.6 Board Authorization Resolution: Optional supporting governance attachment.",
                ],
            ),
        ],
        "rules": [
            {
                "name": "Tax-Exempt / Nonprofit Registration Certificate",
                "document_type_code": "tax_exempt_certificate",
                "category": "mandatory",
                "description": "Official registration or 501(c)(3) / charity determination letter confirming legal status.",
                "source_reference": "Page 1, Section 1.3",
                "source_page": 1,
                "condition": {},
                "condition_desc": "Mandatory for all applicants",
            },
            {
                "name": "Itemized Project Budget",
                "document_type_code": "project_budget",
                "category": "mandatory",
                "description": "Detailed line-item project budget aligning requested funds with eligible expenses.",
                "source_reference": "Page 1, Section 1.3",
                "source_page": 1,
                "condition": {},
                "condition_desc": "Mandatory for all applicants",
            },
            {
                "name": "Venue Permission Letter",
                "document_type_code": "venue_permission_letter",
                "category": "conditional",
                "description": "Signed property owner consent or lease agreement permitting project activities.",
                "source_reference": "Page 2, Section 2.1",
                "source_page": 2,
                "condition": {"venue_type": ["private", "rented"]},
                "condition_desc": "Required when venue_type is private or rented",
            },
            {
                "name": "Municipal Event / Public Space Permit",
                "document_type_code": "municipal_permit",
                "category": "conditional",
                "description": "Municipal authorization for programming located in public spaces.",
                "source_reference": "Page 2, Section 2.2",
                "source_page": 2,
                "condition": {"venue_type": ["public"]},
                "condition_desc": "Required when venue_type is public",
            },
            {
                "name": "Youth & Vulnerable Persons Safeguarding Policy",
                "document_type_code": "safeguarding_policy",
                "category": "conditional",
                "description": "Organizational safeguarding policy covering staff screening when serving minors.",
                "source_reference": "Page 2, Section 2.3",
                "source_page": 2,
                "condition": {"involves_minors": True},
                "condition_desc": "Required when project involves minors",
            },
            {
                "name": "Certificate of General Liability Insurance",
                "document_type_code": "insurance_certificate",
                "category": "conditional",
                "description": "Active liability coverage for physical venues or grants exceeding $10,000.",
                "source_reference": "Page 2, Section 2.4",
                "source_page": 2,
                "condition": {
                    "or": [
                        {"field": "venue_type", "op": "in", "value": ["private", "rented", "public", "community_center"]},
                        {"field": "funding_requested", "op": "gt", "value": 10000},
                    ]
                },
                "condition_desc": "Required for physical community venues or funding requested > $10,000",
            },
            {
                "name": "Annual Financial Statements",
                "document_type_code": "financial_statement",
                "category": "conditional",
                "description": "Audited or board-certified financial statements for requests above $25,000.",
                "source_reference": "Page 2, Section 2.5",
                "source_page": 2,
                "condition": {"funding_requested": {"gt": 25000}},
                "condition_desc": "Required when funding_requested > $25,000",
            },
            {
                "name": "Board Authorization Resolution",
                "document_type_code": "board_resolution",
                "category": "optional",
                "description": "Optional signed board resolution supporting the application.",
                "source_reference": "Page 2, Section 2.6",
                "source_page": 2,
                "condition": {},
                "condition_desc": "Optional supporting governance document",
            },
        ],
    },
    {
        "title": "Green Neighborhoods & Urban Resilience Fund",
        "funding_organization": "Civic Climate Alliance (Demo Data)",
        "description": (
            "Funds community gardens, solar micro-hubs, urban cooling corridors, and local sustainability workshops."
        ),
        "funding_amount": 350000.0,
        "min_funding": 2500.0,
        "max_funding": 35000.0,
        "eligibility_criteria": {
            "allowed_organization_types": ["nonprofit", "charity", "community_group", "local_association"],
            "requires_registration": True,
        },
        "days_until_deadline": 60,
        "geographic_restrictions": ["United States", "Canada", "United Kingdom", "Australia"],
        "project_categories": ["Environmental Sustainability", "Community Infrastructure", "Education"],
        "guideline_pages": [
            (
                "Section 1: Program Scope & Core Submissions",
                [
                    "1.1 Eligibility: Open to nonprofits, charities, and neighborhood associations.",
                    "1.2 Award Range: $2,500 to $35,000 per project.",
                    "1.3 Required Submissions: Tax-Exempt / Nonprofit Registration Certificate and Itemized Project Budget.",
                ],
            ),
            (
                "Section 2: Site & Safety Documentation",
                [
                    "2.1 Site Access Consent: Projects using private or rented lots require a signed Venue Permission Letter.",
                    "2.2 Public Park Authorization: Public parkland initiatives require a Municipal Event / Public Space Permit.",
                    "2.3 Insurance Coverage: General Liability Insurance required for grants over $10,000.",
                ],
            ),
        ],
        "rules": [
            {
                "name": "Tax-Exempt / Nonprofit Registration Certificate",
                "document_type_code": "tax_exempt_certificate",
                "category": "mandatory",
                "description": "Proof of nonprofit or community association registration.",
                "source_reference": "Page 1, Section 1.3",
                "source_page": 1,
                "condition": {},
                "condition_desc": "Mandatory for all applicants",
            },
            {
                "name": "Itemized Project Budget",
                "document_type_code": "project_budget",
                "category": "mandatory",
                "description": "Itemized project budget aligned with environmental deliverables.",
                "source_reference": "Page 1, Section 1.3",
                "source_page": 1,
                "condition": {},
                "condition_desc": "Mandatory for all applicants",
            },
            {
                "name": "Venue Permission Letter",
                "document_type_code": "venue_permission_letter",
                "category": "conditional",
                "description": "Site owner authorization for private or rented property.",
                "source_reference": "Page 2, Section 2.1",
                "source_page": 2,
                "condition": {"venue_type": ["private", "rented"]},
                "condition_desc": "Required when venue_type is private or rented",
            },
            {
                "name": "Municipal Event / Public Space Permit",
                "document_type_code": "municipal_permit",
                "category": "conditional",
                "description": "Municipal approval for public parks and civic land.",
                "source_reference": "Page 2, Section 2.2",
                "source_page": 2,
                "condition": {"venue_type": ["public"]},
                "condition_desc": "Required when venue_type is public",
            },
        ],
    },
    {
        "title": "Digital Inclusion & Community Learning Grant",
        "funding_organization": "Open Access Civic Trust (Demo Data)",
        "description": (
            "Provides equipment, digital literacy instructors, and accessible learning labs hosted in community centers and schools."
        ),
        "funding_amount": 250000.0,
        "min_funding": 3000.0,
        "max_funding": 25000.0,
        "eligibility_criteria": {
            "allowed_organization_types": ["nonprofit", "charity", "community_group", "school_pta"],
            "requires_registration": True,
        },
        "days_until_deadline": 30,
        "geographic_restrictions": ["Global"],
        "project_categories": ["Digital Literacy", "Youth Education", "Workforce Development"],
        "guideline_pages": [
            (
                "Section 1: Overview & Eligibility",
                [
                    "1.1 Eligible Applicants: Nonprofits, charities, community groups, and school PTAs worldwide.",
                    "1.2 Grant Awards: $3,000 to $25,000.",
                    "1.3 Mandatory Forms: Tax-Exempt / Nonprofit Registration Certificate and Itemized Project Budget.",
                ],
            ),
            (
                "Section 2: Conditional Compliance Attachments",
                [
                    "2.1 Youth Safeguarding Policy: Mandatory when programs include youth or minors.",
                    "2.2 Host Facility Permission: Required for rented or private training venues.",
                ],
            ),
        ],
        "rules": [
            {
                "name": "Tax-Exempt / Nonprofit Registration Certificate",
                "document_type_code": "tax_exempt_certificate",
                "category": "mandatory",
                "description": "Proof of organization legal standing.",
                "source_reference": "Page 1, Section 1.3",
                "source_page": 1,
                "condition": {},
                "condition_desc": "Mandatory for all applicants",
            },
            {
                "name": "Itemized Project Budget",
                "document_type_code": "project_budget",
                "category": "mandatory",
                "description": "Hardware, instruction, and venue budget schedule.",
                "source_reference": "Page 1, Section 1.3",
                "source_page": 1,
                "condition": {},
                "condition_desc": "Mandatory for all applicants",
            },
            {
                "name": "Youth & Vulnerable Persons Safeguarding Policy",
                "document_type_code": "safeguarding_policy",
                "category": "conditional",
                "description": "Child protection policy required when learners include minors.",
                "source_reference": "Page 2, Section 2.1",
                "source_page": 2,
                "condition": {"involves_minors": True},
                "condition_desc": "Required when project involves minors",
            },
            {
                "name": "Venue Permission Letter",
                "document_type_code": "venue_permission_letter",
                "category": "conditional",
                "description": "Written permission for rented or private training locations.",
                "source_reference": "Page 2, Section 2.2",
                "source_page": 2,
                "condition": {"venue_type": ["private", "rented"]},
                "condition_desc": "Required when venue_type is private or rented",
            },
        ],
    },
]


def seed_demo_data_if_empty(db: Session) -> None:
    settings = get_settings()
    if not settings.demo_data_enabled:
        return

    existing_grants = db.scalar(select(Grant.id).limit(1))
    if existing_grants is not None:
        return

    logger.info("seeding_initial_demo_data")

    # Create demo Super Admin & Demo Organization Admin (clearly labeled dev credentials in README)
    admin_user = db.scalar(select(Profile).where(Profile.email == "admin@grantready.local"))
    if not admin_user:
        admin_user = Profile(
            email="admin@grantready.local",
            full_name="GrantReady Platform Admin",
            password_hash=hash_password("AdminPass123!"),
            role="super_admin",
            email_verified=True,
            is_active=True,
            job_title="Compliance Director",
        )
        db.add(admin_user)

    demo_user = db.scalar(select(Profile).where(Profile.email == "demo@communityhub.org"))
    if not demo_user:
        demo_user = Profile(
            email="demo@communityhub.org",
            full_name="Elena Martinez (Demo)",
            password_hash=hash_password("DemoPass123!"),
            role="organization_admin",
            email_verified=True,
            is_active=True,
            job_title="Grant Coordinator",
        )
        db.add(demo_user)
    db.flush()

    demo_org = Organization(
        name="Oakridge Community Hub (Demo Data)",
        organization_type="nonprofit",
        registration_number="NP-501C3-88412",
        contact_person="Elena Martinez",
        email="demo@communityhub.org",
        phone="+1-555-0148",
        address="412 Oakridge Avenue, Portland, OR 97205",
        country="United States",
        website="https://oakridgecommunity.example.org",
        annual_budget=185000.0,
        created_by=demo_user.id,
    )
    db.add(demo_org)
    db.flush()

    db.add(
        OrganizationMember(
            organization_id=demo_org.id,
            user_id=demo_user.id,
            role="organization_admin",
        )
    )

    storage = StorageService()

    for grant_spec in DEMO_GRANTS:
        grant = Grant(
            title=grant_spec["title"],
            funding_organization=grant_spec["funding_organization"],
            description=grant_spec["description"],
            funding_amount=grant_spec["funding_amount"],
            min_funding=grant_spec["min_funding"],
            max_funding=grant_spec["max_funding"],
            eligibility_criteria=grant_spec["eligibility_criteria"],
            application_deadline=datetime.now(timezone.utc)
            + timedelta(days=grant_spec["days_until_deadline"]),
            geographic_restrictions=grant_spec["geographic_restrictions"],
            project_categories=grant_spec["project_categories"],
            status="active",
            is_demo=True,
            created_by=admin_user.id,
        )
        db.add(grant)
        db.flush()

        pdf_bytes = _build_pdf_bytes(grant.title, grant_spec["guideline_pages"])
        sha256_hex = hashlib.sha256(pdf_bytes).hexdigest()
        filename = f"{grant.id}_guidelines_v1.0.pdf"
        storage_path = storage.save_bytes(
            folder=f"guidelines/{grant.id}",
            filename=filename,
            content=pdf_bytes,
            mime_type="application/pdf",
        )

        extraction = extract_document_text(pdf_bytes, filename)
        chunks = chunk_extracted_pages(extraction.pages, target_tokens=700, overlap_tokens=100)

        guideline = GrantGuideline(
            grant_id=grant.id,
            version="1.0",
            title=f"{grant.title} Official Guidelines v1.0",
            effective_date=datetime.now(timezone.utc),
            file_path=storage_path,
            file_name=filename,
            file_size_bytes=len(pdf_bytes),
            mime_type="application/pdf",
            checksum_sha256=sha256_hex,
            processing_status="indexed",
            approval_status="approved",
            approved_by=admin_user.id,
            approved_at=datetime.now(timezone.utc),
            page_count=extraction.page_count,
            ocr_used=False,
            uploaded_by=admin_user.id,
        )
        db.add(guideline)
        db.flush()

        index_guideline_chunks(
            db,
            grant_id=grant.id,
            guideline_id=guideline.id,
            guideline_version=guideline.version,
            chunks=chunks,
        )

        for rule in grant_spec["rules"]:
            req = Requirement(
                grant_id=grant.id,
                guideline_id=guideline.id,
                guideline_version=guideline.version,
                name=rule["name"],
                description=rule["description"],
                document_type_code=rule["document_type_code"],
                category=rule["category"],
                origin="admin_authoritative",
                approval_status="approved",
                approved_by=admin_user.id,
                approved_at=datetime.now(timezone.utc),
                source_reference=rule["source_reference"],
                source_page=rule["source_page"],
                source_excerpt=rule["description"],
                rule_version=1,
                is_active=True,
            )
            db.add(req)
            db.flush()
            if rule["condition"]:
                cond = RequirementCondition(
                    requirement_id=req.id,
                    rule_version=1,
                    logic_operator="OR" if "or" in rule["condition"] else "AND",
                    condition_expression=rule["condition"],
                    description=rule["condition_desc"],
                    created_by=admin_user.id,
                )
                db.add(cond)

    db.commit()
    logger.info("seeded_initial_demo_data_complete")
