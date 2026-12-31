from datetime import datetime, timedelta, timezone
import io
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas


def _pdf_bytes(lines: list[str]) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    y = 730
    for line in lines:
        c.drawString(54, y, line)
        y -= 18
    c.showPage()
    c.save()
    return buf.getvalue()


def test_end_to_end_api_auth_tenant_isolation_langgraph_and_pdf_report(client, db_session):
    from app.core.security import hash_password
    from app.database.models import Profile

    # 1. Create Super Admin in DB and log in via API
    admin = Profile(
        email="superadmin@test.org",
        full_name="Super Admin",
        password_hash=hash_password("AdminPass123!"),
        role="super_admin",
        email_verified=True,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()

    admin_login = client.post("/api/v1/auth/login", json={"email": "superadmin@test.org", "password": "AdminPass123!"})
    assert admin_login.status_code == 200
    admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

    # 2. Register Applicant A and Applicant B (tenant isolation test)
    reg_a = client.post(
        "/api/v1/auth/register",
        json={"email": "alice@org-a.org", "password": "Password123!", "full_name": "Alice Org A"},
    )
    assert reg_a.status_code == 201
    headers_a = {"Authorization": f"Bearer {reg_a.json()['access_token']}"}

    reg_b = client.post(
        "/api/v1/auth/register",
        json={"email": "bob@org-b.org", "password": "Password123!", "full_name": "Bob Org B"},
    )
    assert reg_b.status_code == 201
    headers_b = {"Authorization": f"Bearer {reg_b.json()['access_token']}"}

    # 3. Admin creates Grant Program and uploads PDF guideline v1.0
    deadline = (datetime.now(timezone.utc) + timedelta(days=30)).isoformat()
    grant_resp = client.post(
        "/api/v1/grants",
        headers=admin_headers,
        json={
            "title": "Community Youth Spaces Grant",
            "funding_organization": "Civic Trust",
            "description": "Supports community centers and youth spaces.",
            "funding_amount": 200000,
            "min_funding": 2000,
            "max_funding": 30000,
            "eligibility_criteria": {"allowed_organization_types": ["nonprofit", "charity"]},
            "application_deadline": deadline,
            "geographic_restrictions": ["United States"],
            "project_categories": ["Youth Education"],
            "status": "active",
        },
    )
    assert grant_resp.status_code == 201
    grant_id = grant_resp.json()["id"]

    guideline_pdf = _pdf_bytes(
        [
            "Section 1: Core Requirements",
            "Every applicant must upload a 501(c)(3) tax-exempt registration certificate.",
            "Section 2: Conditional Attachments",
            "Projects using a private or rented venue require a signed Venue Permission Letter.",
            "Projects serving minors under 18 require a Youth Safeguarding Policy.",
        ]
    )
    gl_upload = client.post(
        f"/api/v1/grants/{grant_id}/guidelines",
        headers=admin_headers,
        data={"title": "Official Guidance", "version": "1.0"},
        files={"file": ("guidelines_v1.pdf", guideline_pdf, "application/pdf")},
    )
    assert gl_upload.status_code == 201
    gl_data = gl_upload.json()
    assert gl_data["processing_status"] == "indexed"
    assert gl_data["version"] == "1.0"

    # Duplicate version must be rejected (preserve history)
    dup_gl = client.post(
        f"/api/v1/grants/{grant_id}/guidelines",
        headers=admin_headers,
        data={"title": "Duplicate", "version": "1.0"},
        files={"file": ("guidelines_dup.pdf", guideline_pdf, "application/pdf")},
    )
    assert dup_gl.status_code == 409

    # Admin approves extracted candidate requirements
    grant_detail = client.get(f"/api/v1/grants/{grant_id}", headers=admin_headers).json()
    assert len(grant_detail["requirements"]) >= 2
    for req in grant_detail["requirements"]:
        upd = client.put(
            f"/api/v1/requirements/{req['id']}",
            headers=admin_headers,
            json={"approval_status": "approved"},
        )
        assert upd.status_code == 200

    # 4. Applicant A creates Organization A
    org_a = client.post(
        "/api/v1/organizations",
        headers=headers_a,
        json={
            "name": "Org A Nonprofit",
            "organization_type": "nonprofit",
            "registration_number": "501C3-991",
            "contact_person": "Alice",
            "email": "alice@org-a.org",
            "phone": "555-1234",
            "address": "100 Elm St",
            "country": "United States",
        },
    )
    assert org_a.status_code == 201
    org_a_id = org_a.json()["id"]

    # Applicant B cannot access Org A
    assert client.get(f"/api/v1/organizations/{org_a_id}", headers=headers_b).status_code == 403

    # 5. Applicant A creates Application with rented venue & involves_minors=True
    app_resp = client.post(
        "/api/v1/applications",
        headers=headers_a,
        json={
            "organization_id": org_a_id,
            "grant_id": grant_id,
            "title": "Youth Coding Club",
            "current_step": 4,
            "project": {
                "title": "Youth Coding Club",
                "description": "Weekly coding classes for local youth ages 12-17.",
                "category": "Youth Education",
                "funding_requested": 12000,
                "duration_months": 12,
                "target_beneficiaries": "Middle and high school youth",
                "involves_minors": True,
            },
            "venue": {
                "venue_type": "rented",
                "venue_name": "Main St Studio",
                "address": "200 Main St",
                "owner_name": "Main St LLC",
                "has_written_permission": True,
            },
        },
    )
    assert app_resp.status_code == 201
    app_id = app_resp.json()["id"]

    # Applicant B is blocked from reading or analyzing Org A's application
    assert client.get(f"/api/v1/applications/{app_id}", headers=headers_b).status_code == 403
    assert client.post(f"/api/v1/applications/{app_id}/analyze", headers=headers_b).status_code == 403

    # 6. Trigger LangGraph compliance analysis
    analyze_resp = client.post(f"/api/v1/applications/{app_id}/analyze", headers=headers_a)
    assert analyze_resp.status_code == 200
    run_id = analyze_resp.json()["agent_run_id"]
    run_detail = client.get(f"/api/v1/agent-runs/{run_id}", headers=headers_a).json()
    assert run_detail["status"] in ("completed", "waiting_human_review")
    assert len(run_detail["agent_logs"]) >= 7

    # Verify conditional checklist includes Venue Permission Letter & Safeguarding Policy
    checklist = client.get(f"/api/v1/applications/{app_id}/requirements", headers=headers_a).json()
    applicable_codes = {item["document_type_code"] for item in checklist if item["applicability"] == "applicable"}
    assert "venue_permission_letter" in applicable_codes
    assert "safeguarding_policy" in applicable_codes

    # 7. Reject invalid executable disguised as .pdf
    bad_upload = client.post(
        f"/api/v1/applications/{app_id}/documents",
        headers=headers_a,
        files={"file": ("malware.pdf", b"MZ\x90\x00not_a_pdf", "application/pdf")},
    )
    assert bad_upload.status_code == 400

    # 8. Upload valid supporting PDFs for every mandatory applicable item and approve them
    applicable_mandatory = [
        item for item in checklist if item["applicability"] == "applicable" and item["is_mandatory_effective"]
    ]
    for item in applicable_mandatory:
        doc_pdf = _pdf_bytes([f"Official supporting document for {item['requirement_name']}. Valid through 2028-12-31."])
        up = client.post(
            f"/api/v1/applications/{app_id}/documents",
            headers=headers_a,
            data={"application_requirement_id": item["id"]},
            files={"file": (f"{item['document_type_code']}.pdf", doc_pdf, "application/pdf")},
        )
        assert up.status_code == 201
        doc_id = up.json()["id"]

        # While under review, application MUST NOT be ready_for_submission
        mid_readiness = client.get(f"/api/v1/applications/{app_id}/readiness", headers=headers_a).json()
        assert mid_readiness["readiness_status"] != "ready_for_submission"

        # Signed download URL works
        dl_meta = client.get(f"/api/v1/documents/{doc_id}/download-url", headers=headers_a).json()
        assert "download" in dl_meta["download_url"]

        # Approve document
        rev = client.post(
            f"/api/v1/documents/{doc_id}/review",
            headers=admin_headers,
            json={"decision": "approved", "comments": "Verified supporting attachment"},
        )
        assert rev.status_code == 200

    # 9. Readiness score must now be 100% and ready_for_submission; PDF downloads cleanly
    final_readiness = client.get(f"/api/v1/applications/{app_id}/readiness", headers=headers_a).json()
    assert final_readiness["completion_percentage"] == 100.0
    assert final_readiness["readiness_status"] == "ready_for_submission"

    pdf_report_resp = client.get(f"/api/v1/applications/{app_id}/readiness/pdf", headers=headers_a)
    assert pdf_report_resp.status_code == 200
    assert pdf_report_resp.content.startswith(b"%PDF-")

    # 10. AI Assistant returns cited passages strictly for this grant
    chat_resp = client.post(
        "/api/v1/assistant/chat",
        headers=headers_a,
        json={
            "grant_id": grant_id,
            "application_id": app_id,
            "message": "Why is the Venue Permission Letter required?",
            "history": [],
        },
    )
    assert chat_resp.status_code == 200
    chat_data = chat_resp.json()
    assert len(chat_data["citations"]) >= 1
    assert chat_data["citations"][0]["grant_id"] == grant_id
