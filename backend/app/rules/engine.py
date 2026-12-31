from dataclasses import dataclass, field
from datetime import date, datetime
from typing import Any, Dict, List, Optional


TRI_TRUE = "applicable"
TRI_FALSE = "not_applicable"
TRI_UNKNOWN = "needs_clarification"


@dataclass
class RuleEvaluationResult:
    applicability: str
    is_mandatory_effective: bool
    clarification_reason: Optional[str] = None
    trace: Dict[str, Any] = field(default_factory=dict)


def _is_missing(value: Any) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    if isinstance(value, (list, dict, set, tuple)) and len(value) == 0:
        return True
    return False


def _parse_date(value: Any) -> Optional[date]:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if isinstance(value, str):
        raw = value.strip()
        if not raw:
            return None
        try:
            return datetime.fromisoformat(raw.replace("Z", "+00:00")).date()
        except ValueError:
            try:
                return date.fromisoformat(raw[:10])
            except ValueError:
                return None
    return None


def _to_float(value: Any) -> Optional[float]:
    if isinstance(value, bool) or value is None:
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def _eval_predicate(field_name: str, op: str, expected: Any, context: Dict[str, Any]) -> tuple[str, Dict[str, Any]]:
    actual = context.get(field_name)
    op_norm = op.lower().strip()

    if op_norm in ("missing", "is_missing", "is_null"):
        matched = _is_missing(actual)
        return (TRI_TRUE if matched else TRI_FALSE), {
            "field": field_name,
            "op": op_norm,
            "actual": actual,
            "expected": expected,
            "result": TRI_TRUE if matched else TRI_FALSE,
        }

    if op_norm in ("present", "is_present", "not_missing"):
        matched = not _is_missing(actual)
        return (TRI_TRUE if matched else TRI_FALSE), {
            "field": field_name,
            "op": op_norm,
            "actual": actual,
            "expected": expected,
            "result": TRI_TRUE if matched else TRI_FALSE,
        }

    if _is_missing(actual):
        return TRI_UNKNOWN, {
            "field": field_name,
            "op": op_norm,
            "actual": None,
            "expected": expected,
            "result": TRI_UNKNOWN,
            "reason": f"Missing required context field '{field_name}' to evaluate condition.",
        }

    result = False
    if op_norm in ("eq", "equals", "=="):
        if isinstance(actual, str) and isinstance(expected, str):
            result = actual.strip().lower() == expected.strip().lower()
        else:
            result = actual == expected
    elif op_norm in ("neq", "not_equals", "!="):
        if isinstance(actual, str) and isinstance(expected, str):
            result = actual.strip().lower() != expected.strip().lower()
        else:
            result = actual != expected
    elif op_norm in ("in", "in_list"):
        expected_list = expected if isinstance(expected, (list, tuple, set)) else [expected]
        if isinstance(actual, str):
            norm_expected = [str(x).strip().lower() for x in expected_list]
            result = actual.strip().lower() in norm_expected
        else:
            result = actual in expected_list
    elif op_norm in ("not_in", "not_in_list"):
        expected_list = expected if isinstance(expected, (list, tuple, set)) else [expected]
        if isinstance(actual, str):
            norm_expected = [str(x).strip().lower() for x in expected_list]
            result = actual.strip().lower() not in norm_expected
        else:
            result = actual not in expected_list
    elif op_norm == "contains":
        if isinstance(actual, str):
            result = str(expected).lower() in actual.lower()
        elif isinstance(actual, (list, tuple, set)):
            norm_actual = [str(x).strip().lower() for x in actual]
            result = str(expected).strip().lower() in norm_actual
        else:
            result = False
    elif op_norm in ("gt", "greater_than", ">"):
        a_num, e_num = _to_float(actual), _to_float(expected)
        if a_num is None or e_num is None:
            return TRI_UNKNOWN, {
                "field": field_name,
                "op": op_norm,
                "actual": actual,
                "expected": expected,
                "result": TRI_UNKNOWN,
                "reason": f"Non-numeric comparison for '{field_name}'.",
            }
        result = a_num > e_num
    elif op_norm in ("gte", ">="):
        a_num, e_num = _to_float(actual), _to_float(expected)
        if a_num is None or e_num is None:
            return TRI_UNKNOWN, {"field": field_name, "op": op_norm, "result": TRI_UNKNOWN}
        result = a_num >= e_num
    elif op_norm in ("lt", "less_than", "<"):
        a_num, e_num = _to_float(actual), _to_float(expected)
        if a_num is None or e_num is None:
            return TRI_UNKNOWN, {
                "field": field_name,
                "op": op_norm,
                "actual": actual,
                "expected": expected,
                "result": TRI_UNKNOWN,
                "reason": f"Non-numeric comparison for '{field_name}'.",
            }
        result = a_num < e_num
    elif op_norm in ("lte", "<="):
        a_num, e_num = _to_float(actual), _to_float(expected)
        if a_num is None or e_num is None:
            return TRI_UNKNOWN, {"field": field_name, "op": op_norm, "result": TRI_UNKNOWN}
        result = a_num <= e_num
    elif op_norm in ("date_gt", "date_after"):
        a_dt, e_dt = _parse_date(actual), _parse_date(expected)
        if a_dt is None or e_dt is None:
            return TRI_UNKNOWN, {
                "field": field_name,
                "op": op_norm,
                "actual": actual,
                "expected": expected,
                "result": TRI_UNKNOWN,
                "reason": f"Invalid or missing date value for '{field_name}'.",
            }
        result = a_dt > e_dt
    elif op_norm in ("date_lt", "date_before"):
        a_dt, e_dt = _parse_date(actual), _parse_date(expected)
        if a_dt is None or e_dt is None:
            return TRI_UNKNOWN, {
                "field": field_name,
                "op": op_norm,
                "actual": actual,
                "expected": expected,
                "result": TRI_UNKNOWN,
                "reason": f"Invalid or missing date value for '{field_name}'.",
            }
        result = a_dt < e_dt
    else:
        return TRI_UNKNOWN, {
            "field": field_name,
            "op": op_norm,
            "result": TRI_UNKNOWN,
            "reason": f"Unsupported operator '{op_norm}'.",
        }

    status = TRI_TRUE if result else TRI_FALSE
    return status, {
        "field": field_name,
        "op": op_norm,
        "actual": actual,
        "expected": expected,
        "result": status,
    }


def _combine_and(outcomes: List[tuple[str, Dict[str, Any]]]) -> tuple[str, Dict[str, Any]]:
    results = [o[0] for o in outcomes]
    traces = [o[1] for o in outcomes]
    if TRI_FALSE in results:
        return TRI_FALSE, {"logic": "AND", "result": TRI_FALSE, "branches": traces}
    if TRI_UNKNOWN in results:
        reasons = [t.get("reason") for t in traces if t.get("reason")]
        return TRI_UNKNOWN, {
            "logic": "AND",
            "result": TRI_UNKNOWN,
            "reasons": reasons,
            "branches": traces,
        }
    return TRI_TRUE, {"logic": "AND", "result": TRI_TRUE, "branches": traces}


def _combine_or(outcomes: List[tuple[str, Dict[str, Any]]]) -> tuple[str, Dict[str, Any]]:
    results = [o[0] for o in outcomes]
    traces = [o[1] for o in outcomes]
    if TRI_TRUE in results:
        return TRI_TRUE, {"logic": "OR", "result": TRI_TRUE, "branches": traces}
    if TRI_UNKNOWN in results:
        reasons = [t.get("reason") for t in traces if t.get("reason")]
        return TRI_UNKNOWN, {
            "logic": "OR",
            "result": TRI_UNKNOWN,
            "reasons": reasons,
            "branches": traces,
        }
    return TRI_FALSE, {"logic": "OR", "result": TRI_FALSE, "branches": traces}


def evaluate_expression(expr: Any, context: Dict[str, Any]) -> tuple[str, Dict[str, Any]]:
    """
    Evaluate deterministic rule AST against application context.
    Supports:
    - {"and": [expr1, expr2]} / {"or": [expr1, expr2]}
    - {"logic_operator": "AND"|"OR", "rules": [...]}
    - {"field": "venue_type", "op": "in", "value": ["private", "rented"]}
    - Shorthand: {"venue_type": ["private", "rented"], "funding_requested": {"gt": 10000}}
    """
    if not expr:
        return TRI_TRUE, {"logic": "UNCONDITIONAL", "result": TRI_TRUE}

    if isinstance(expr, dict):
        if "and" in expr and isinstance(expr["and"], list):
            return _combine_and([evaluate_expression(item, context) for item in expr["and"]])
        if "or" in expr and isinstance(expr["or"], list):
            return _combine_or([evaluate_expression(item, context) for item in expr["or"]])
        if "rules" in expr and isinstance(expr["rules"], list):
            logic = str(expr.get("logic_operator", "AND")).upper()
            outcomes = [evaluate_expression(item, context) for item in expr["rules"]]
            return _combine_or(outcomes) if logic == "OR" else _combine_and(outcomes)
        if "field" in expr and "op" in expr:
            return _eval_predicate(expr["field"], expr["op"], expr.get("value"), context)

        # Shorthand dict syntax: each key is a field name
        outcomes: List[tuple[str, Dict[str, Any]]] = []
        for field_name, spec in expr.items():
            if isinstance(spec, list):
                outcomes.append(_eval_predicate(field_name, "in", spec, context))
            elif isinstance(spec, dict):
                for op_key, op_val in spec.items():
                    outcomes.append(_eval_predicate(field_name, op_key, op_val, context))
            else:
                outcomes.append(_eval_predicate(field_name, "eq", spec, context))
        return _combine_and(outcomes) if outcomes else (TRI_TRUE, {"result": TRI_TRUE})

    return TRI_UNKNOWN, {"result": TRI_UNKNOWN, "reason": "Malformed condition expression."}


def _extract_reasons(trace: Dict[str, Any]) -> List[str]:
    reasons: List[str] = []
    if trace.get("reason"):
        reasons.append(str(trace["reason"]))
    if isinstance(trace.get("reasons"), list):
        reasons.extend(str(r) for r in trace["reasons"])
    for branch in trace.get("branches", []):
        if isinstance(branch, dict):
            reasons.extend(_extract_reasons(branch))
    return list(dict.fromkeys(reasons))


def evaluate_requirement_conditions(
    *,
    category: str,
    conditions: List[Dict[str, Any]],
    context: Dict[str, Any],
) -> RuleEvaluationResult:
    """
    Evaluate all conditions attached to a requirement.
    Each condition entry has {"logic_operator": "AND"|"OR", "condition_expression": {...}}.
    Multiple conditions on a requirement default to AND across condition blocks unless
    any block specifies OR at top level.
    """
    if not conditions:
        is_mandatory = category == "mandatory"
        return RuleEvaluationResult(
            applicability=TRI_TRUE,
            is_mandatory_effective=is_mandatory,
            trace={"logic": "NO_CONDITIONS", "category": category, "result": TRI_TRUE},
        )

    outcomes: List[tuple[str, Dict[str, Any]]] = []
    top_logic = "AND"
    for cond in conditions:
        logic = str(cond.get("logic_operator", "AND")).upper()
        if logic == "OR":
            top_logic = "OR"
        expr = cond.get("condition_expression") or {}
        outcomes.append(evaluate_expression(expr, context))

    final_status, trace = (
        _combine_or(outcomes) if top_logic == "OR" else _combine_and(outcomes)
    )
    reasons = _extract_reasons(trace)
    clarification = "; ".join(reasons) if final_status == TRI_UNKNOWN and reasons else None

    is_mandatory_effective = (
        category in ("mandatory", "conditional") and final_status == TRI_TRUE
    )
    if category == "optional":
        is_mandatory_effective = False

    return RuleEvaluationResult(
        applicability=final_status,
        is_mandatory_effective=is_mandatory_effective,
        clarification_reason=clarification,
        trace=trace,
    )


def build_application_context(
    *,
    organization: Any | None = None,
    project: Any | None = None,
    venue: Any | None = None,
    grant: Any | None = None,
) -> Dict[str, Any]:
    ctx: Dict[str, Any] = {}
    if organization is not None:
        ctx.update(
            {
                "organization_type": getattr(organization, "organization_type", None),
                "country": getattr(organization, "country", None),
                "registration_number": getattr(organization, "registration_number", None),
                "annual_budget": getattr(organization, "annual_budget", None),
            }
        )
    if project is not None:
        ctx.update(
            {
                "project_category": getattr(project, "category", None),
                "funding_requested": getattr(project, "funding_requested", None),
                "duration_months": getattr(project, "duration_months", None),
                "estimated_beneficiary_count": getattr(project, "estimated_beneficiary_count", None),
                "involves_minors": getattr(project, "involves_minors", None),
                "involves_food_or_health": getattr(project, "involves_food_or_health", None),
                "involves_construction_or_renovation": getattr(
                    project, "involves_construction_or_renovation", None
                ),
            }
        )
        extra = getattr(project, "extra_attributes", None) or {}
        if isinstance(extra, dict):
            ctx.update(extra)
    if venue is not None:
        ctx.update(
            {
                "venue_type": getattr(venue, "venue_type", None),
                "has_written_permission": getattr(venue, "has_written_permission", None),
                "lease_expires_at": getattr(venue, "lease_expires_at", None),
                "venue_capacity": getattr(venue, "capacity", None),
                "requires_municipal_permit": getattr(venue, "requires_municipal_permit", None),
            }
        )
        extra_v = getattr(venue, "extra_attributes", None) or {}
        if isinstance(extra_v, dict):
            ctx.update(extra_v)
    if grant is not None:
        ctx["grant_deadline"] = getattr(grant, "application_deadline", None)
    return ctx


def compute_readiness_metrics(
    checklist_items: List[Any],
    *,
    eligibility_status: str = "pending",
    current_status: str = "draft",
) -> Dict[str, Any]:
    """
    Compute deterministic readiness metrics:
    Completion % = Approved applicable mandatory requirements / Total applicable mandatory requirements * 100
    Optional requirements never penalize mandatory completion percentage.
    """
    applicable_mandatory = [
        item
        for item in checklist_items
        if getattr(item, "applicability", None) == TRI_TRUE
        and bool(getattr(item, "is_mandatory_effective", False))
    ]
    unresolved = [
        item
        for item in checklist_items
        if getattr(item, "applicability", None) == TRI_UNKNOWN
    ]
    optional_items = [
        item
        for item in checklist_items
        if getattr(item, "applicability", None) == TRI_TRUE
        and not bool(getattr(item, "is_mandatory_effective", False))
    ]

    total_mandatory = len(applicable_mandatory)
    approved_mandatory = sum(
        1 for item in applicable_mandatory if getattr(item, "document_status", None) == "approved"
    )
    missing_mandatory = sum(
        1
        for item in applicable_mandatory
        if getattr(item, "document_status", None) in ("missing", "rejected")
    )
    under_review_mandatory = sum(
        1
        for item in applicable_mandatory
        if getattr(item, "document_status", None) in ("uploaded", "under_review")
    )
    uploaded_any = sum(
        1
        for item in checklist_items
        if getattr(item, "document_status", None) in ("uploaded", "under_review", "approved")
    )

    if total_mandatory == 0:
        if len(checklist_items) == 0:
            completion_pct = 0.0
        else:
            completion_pct = 100.0 if len(unresolved) == 0 else 0.0
    else:
        completion_pct = round((approved_mandatory / total_mandatory) * 100.0, 2)

    if current_status == "submitted":
        readiness_status = "submitted"
    elif len(checklist_items) == 0:
        readiness_status = "draft"
    elif eligibility_status in ("ineligible", "needs_clarification") or len(unresolved) > 0:
        readiness_status = "incomplete"
    elif missing_mandatory > 0:
        readiness_status = "in_progress" if uploaded_any > 0 else "incomplete"
    elif under_review_mandatory > 0:
        readiness_status = "needs_review"
    elif total_mandatory > 0 and approved_mandatory == total_mandatory:
        readiness_status = "ready_for_submission"
    elif total_mandatory == 0 and len(checklist_items) > 0 and len(unresolved) == 0:
        readiness_status = "ready_for_submission"
    else:
        readiness_status = "in_progress"

    return {
        "completion_percentage": completion_pct,
        "readiness_status": readiness_status,
        "total_mandatory_count": total_mandatory,
        "approved_mandatory_count": approved_mandatory,
        "missing_mandatory_count": missing_mandatory,
        "under_review_count": under_review_mandatory,
        "uploaded_documents_count": uploaded_any,
        "unresolved_conditions_count": len(unresolved),
        "optional_requirements_count": len(optional_items),
    }
