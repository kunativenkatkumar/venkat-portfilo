from datetime import datetime, timedelta, timezone
import io
import jwt
from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas


def _sample_pdf(text: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=letter)
    c.drawString(54, 720, text)
    c.showPage()
    c.save()
    return buf.getvalue()


def test_tampered_and_expired_jwt_rejected(client):
    assert client.get("/api/v1/auth/me").status_code == 401
    assert (
        client.get("/api/v1/auth/me", headers={"Authorization": "Bearer invalid.jwt.token"}).status_code
        == 401
    )

    expired = jwt.encode(
        {
            "sub": "11111111-1111-1111-1111-111111111111",
            "exp": int((datetime.now(timezone.utc) - timedelta(minutes=5)).timestamp()),
        },
        "test-jwt-secret-key-at-least-32-characters-long",
        algorithm="HS256",
    )
    assert client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401


def test_rbac_blocks_non_admin_from_admin_and_grant_endpoints(client):
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "member@charity.org", "password": "Password123!", "full_name": "Regular Member"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    assert client.get("/api/v1/admin/overview", headers=headers).status_code == 403
    assert client.get("/api/v1/admin/audit-logs", headers=headers).status_code == 403
    assert (
        client.post(
            "/api/v1/grants",
            headers=headers,
            json={
                "title": "Unauthorized Grant",
                "funding_organization": "Test",
                "description": "Should fail because user is not admin",
                "funding_amount": 10000,
                "min_funding": 1000,
                "max_funding": 5000,
            },
        ).status_code
        == 403
    )


def test_forgot_reset_password_and_document_versioning_and_submit_guard(client, db_session):
    from app.core.security import hash_password
    from app.database.models import Profile

    admin = Profile(
        email="admin2@test.org",
        full_name="Admin Two",
        password_hash=hash_password("AdminPass123!"),
        role="super_admin",
        email_verified=True,
        is_active=True,
    )
    db_session.add(admin)
    db_session.commit()

    # Password reset flow
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "resetuser@org.org", "password": "OldPassword123!", "full_name": "Reset User"},
    )
    assert reg.status_code == 201
    fp = client.post("/api/v1/auth/forgot-password", json={"email": "resetuser@org.org"})
    assert fp.status_code == 200
    token_str = fp.json()["detail"].split(": ")[1]

    rp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": token_str, "new_password": "NewPassword123!"},
    )
    assert rp.status_code == 200

    assert client.post("/api/v1/auth/login", json={"email": "resetuser@org.org", "password": "OldPassword123!"}).status_code == 401
    new_login = client.post("/api/v1/auth/login", json={"email": "resetuser@org.org", "password": "NewPassword123!"})
    assert new_login.status_code == 200
    headers = {"Authorization": f"Bearer {new_login.json()['access_token']}"}
    admin_headers = {
        "Authorization": f"Bearer {client.post('/api/v1/auth/login', json={'email': 'admin2@test.org', 'password': 'AdminPass123!'}).json()['access_token']}"
    }

    grant_id = client.post(
        "/api/v1/grants",
        headers=admin_headers,
        json={
            "title": "Civic Resilience Grant",
            "funding_organization": "Civic Fund",
            "description": "Supports neighborhood readiness.",
            "funding_amount": 50000,
            "min_funding": 1000,
            "max_funding": 10000,
            "status": "active",
        },
    ).json()["id"]

    gl = client.post(
        f"/api/v1/grants/{grant_id}/guidelines",
        headers=admin_headers,
        data={"title": "Guidelines", "version": "1.0"},
        files={"file": ("g.pdf", _sample_pdf("Every applicant must submit an itemized project budget."), "application/pdf")},
    )
    assert gl.status_code == 201
    req_id = client.get(f"/api/v1/grants/{grant_id}", headers=admin_headers).json()["requirements"][0]["id"]
    client.put(f"/api/v1/requirements/{req_id}", headers=admin_headers, json={"approval_status": "approved"})

    org_id = client.post(
        "/api/v1/organizations",
        headers=headers,
        json={
            "name": "Resilience Org",
            "organization_type": "nonprofit",
            "registration_number": "NP-22",
            "contact_person": "Reset User",
            "email": "resetuser@org.org",
            "phone": "555-0000",
            "address": "10 Main St",
            "country": "United States",
        },
    ).json()["id"]

    app_id = client.post(
        "/api/v1/applications",
        headers=headers,
        json={
            "organization_id": org_id,
            "grant_id": grant_id,
            "title": "Emergency Hub",
            "project": {
                "title": "Emergency Hub",
                "description": "Community backup power and supply depot.",
                "category": "Community Infrastructure",
                "funding_requested": 5000,
                "duration_months": 6,
                "target_beneficiaries": "Residents",
            },
            "venue": {"venue_type": "community_center", "venue_name": "Hub", "address": "10 Main St"},
        },
    ).json()["id"]

    client.post(f"/api/v1/applications/{app_id}/analyze", headers=headers)
    checklist = client.get(f"/api/v1/applications/{app_id}/requirements", headers=headers).json()
    item_id = checklist[0]["id"]

    # Cannot submit while mandatory document is missing
    submit_fail = client.post(
        f"/api/v1/applications/{app_id}/review",
        headers=headers,
        json={"decision": "submit", "notes": "Premature submit"},
    )
    assert submit_fail.status_code == 400

    # Upload v1 and then replace with v2
    up1 = client.post(
        f"/api/v1/applications/{app_id}/documents",
        headers=headers,
        data={"application_requirement_id": item_id},
        files={"file": ("budget_v1.pdf", _sample_pdf("Itemized project budget v1"), "application/pdf")},
    )
    assert up1.status_code == 201
    assert up1.json()["version"] == 1

    up2 = client.post(
        f"/api/v1/applications/{app_id}/documents",
        headers=headers,
        data={"application_requirement_id": item_id},
        files={"file": ("budget_v2.pdf", _sample_pdf("Itemized project budget v2"), "application/pdf")},
    )
    assert up2.status_code == 201
    assert up2.json()["version"] == 2
    doc2_id = up2.json()["id"]

    # Deleting v2 restores v1 or updates checklist cleanly
    del_resp = client.delete(f"/api/v1/documents/{doc2_id}", headers=headers)
    assert del_resp.status_code == 200
    docs_latest = client.get(f"/api/v1/documents", headers=headers).json()
    assert len(docs_latest) == 1
    assert docs_latest[0]["version"] == 1
