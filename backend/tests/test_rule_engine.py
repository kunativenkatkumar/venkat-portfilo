from types import SimpleNamespace
from app.rules.engine import (
    TRI_FALSE,
    TRI_TRUE,
    TRI_UNKNOWN,
    compute_readiness_metrics,
    evaluate_expression,
    evaluate_requirement_conditions,
)


def test_shorthand_in_list_and_equals():
    ctx = {"venue_type": "rented", "involves_minors": True}
    res_rented = evaluate_requirement_conditions(
        category="conditional",
        conditions=[{"logic_operator": "AND", "condition_expression": {"venue_type": ["private", "rented"]}}],
        context=ctx,
    )
    assert res_rented.applicability == TRI_TRUE
    assert res_rented.is_mandatory_effective is True

    res_public = evaluate_requirement_conditions(
        category="conditional",
        conditions=[{"logic_operator": "AND", "condition_expression": {"venue_type": ["private", "rented"]}}],
        context={"venue_type": "public"},
    )
    assert res_public.applicability == TRI_FALSE
    assert res_public.is_mandatory_effective is False


def test_and_or_numeric_contains_and_date_operators():
    ctx = {
        "venue_type": "community_center",
        "funding_requested": 32000,
        "project_category": "Youth Education & Literacy",
        "lease_expires_at": "2027-08-01",
    }
    expr = {
        "and": [
            {"field": "funding_requested", "op": "gt", "value": 25000},
            {"field": "funding_requested", "op": "lt", "value": 50000},
            {"field": "project_category", "op": "contains", "value": "Youth"},
            {"field": "lease_expires_at", "op": "date_gt", "value": "2026-01-01"},
            {
                "or": [
                    {"field": "venue_type", "op": "eq", "value": "private"},
                    {"field": "venue_type", "op": "neq", "value": "public"},
                ]
            },
        ]
    }
    status, _ = evaluate_expression(expr, ctx)
    assert status == TRI_TRUE


def test_missing_information_returns_needs_clarification():
    res = evaluate_requirement_conditions(
        category="conditional",
        conditions=[{"logic_operator": "AND", "condition_expression": {"field": "annual_budget", "op": "gt", "value": 100000}}],
        context={"venue_type": "public"},
    )
    assert res.applicability == TRI_UNKNOWN
    assert res.clarification_reason is not None
    assert "annual_budget" in res.clarification_reason

    missing_pred, _ = evaluate_expression({"field": "annual_budget", "op": "missing"}, {})
    assert missing_pred == TRI_TRUE


def test_readiness_metrics_separates_optional_and_handles_zero_mandatory():
    # Zero applicable mandatory with optional items
    optional_only = [
        SimpleNamespace(applicability=TRI_TRUE, is_mandatory_effective=False, document_status="missing")
    ]
    metrics_zero = compute_readiness_metrics(optional_only, eligibility_status="eligible")
    assert metrics_zero["completion_percentage"] == 100.0
    assert metrics_zero["readiness_status"] == "ready_for_submission"

    # Empty checklist
    metrics_empty = compute_readiness_metrics([], eligibility_status="pending")
    assert metrics_empty["completion_percentage"] == 0.0
    assert metrics_empty["readiness_status"] == "draft"

    # Optional missing item must NOT lower mandatory completion percentage
    items = [
        SimpleNamespace(applicability=TRI_TRUE, is_mandatory_effective=True, document_status="approved"),
        SimpleNamespace(applicability=TRI_TRUE, is_mandatory_effective=True, document_status="under_review"),
        SimpleNamespace(applicability=TRI_TRUE, is_mandatory_effective=False, document_status="missing"),
    ]
    metrics = compute_readiness_metrics(items, eligibility_status="eligible")
    assert metrics["total_mandatory_count"] == 2
    assert metrics["approved_mandatory_count"] == 1
    assert metrics["completion_percentage"] == 50.0
    assert metrics["readiness_status"] == "needs_review"

    # Unresolved condition prevents ready_for_submission even if uploaded items are approved
    unresolved_items = [
        SimpleNamespace(applicability=TRI_TRUE, is_mandatory_effective=True, document_status="approved"),
        SimpleNamespace(applicability=TRI_UNKNOWN, is_mandatory_effective=False, document_status="missing"),
    ]
    metrics_unres = compute_readiness_metrics(unresolved_items, eligibility_status="eligible")
    assert metrics_unres["readiness_status"] == "incomplete"
