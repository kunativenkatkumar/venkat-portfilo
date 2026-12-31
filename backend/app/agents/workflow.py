from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, TypedDict
import uuid
from langgraph.graph import END, START, StateGraph
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.agents.llm import generate_grounded_json
from app.core.audit import create_notification, record_audit_log
from app.core.config import get_settings
from app.core.logging import get_logger
from app.database.models import (
    AgentEvidence,
    AgentRun,
    Application,
    ApplicationRequirement,
    DocumentReview,
    Grant,
    GrantGuideline,
    Organization,
    Project,
    Requirement,
    UploadedDocument,
    Venue,
)
from app.rag.pipeline import retrieve_guideline_passages
from app.rules.engine import (
    build_application_context,
    compute_readiness_metrics,
    evaluate_requirement_conditions,
)
from app.services.document_verifier import verify_uploaded_document_content
from app.services.storage import StorageService

logger = get_logger(__name__)


class ComplianceWorkflowState(TypedDict, total=False):
    agent_run_id: str
    application_id: str
    grant_id: str
    guideline_id: Optional[str]
    guideline_version: Optional[str]
    grant_analysis: Dict[str, Any]
    eligibility_result: Dict[str, Any]
    requirement_candidates: List[Dict[str, Any]]
    rule_evaluations: List[Dict[str, Any]]
    document_findings: List[Dict[str, Any]]
    compliance_summary: Dict[str, Any]
    human_review_required: bool
    final_report: Dict[str, Any]
    logs: List[Dict[str, Any]]
    evidences: List[Dict[str, Any]]
    errors: List[str]


def _append_log(state: ComplianceWorkflowState, node: str, message: str, details: Dict[str, Any] | None = None) -> List[Dict[str, Any]]:
    logs = list(state.get("logs") or [])
    logs.append(
        {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "node": node,
            "message": message,
            "details": details or {},
        }
    )
    return logs


def _resolve_active_guideline(db: Session, grant: Grant) -> Optional[GrantGuideline]:
    guidelines = list(
        db.scalars(
            select(GrantGuideline)
            .where(GrantGuideline.grant_id == grant.id)
            .order_by(GrantGuideline.upload_date.desc())
        ).all()
    )
    approved = [g for g in guidelines if g.approval_status == "approved" and g.processing_status == "indexed"]
    if approved:
        return approved[0]
    indexed = [g for g in guidelines if g.processing_status == "indexed"]
    return indexed[0] if indexed else (guidelines[0] if guidelines else None)


def run_compliance_workflow(db: Session, agent_run: AgentRun) -> AgentRun:
    """
    Execute the 8-node LangGraph compliance pipeline with persistent step logs,
    evidence tracking, deterministic rule evaluation, and human review gating:
    START -> Grant Analyzer -> Eligibility Agent -> Requirement Agent ->
    Deterministic Rule Engine -> Document Agent -> Compliance Agent ->
    Human Review -> Final Report -> END
    """
    settings = get_settings()
    app_id = agent_run.application_id
    if not app_id:
        raise ValueError("AgentRun requires an application_id.")

    application = db.scalar(select(Application).where(Application.id == app_id))
    if not application:
        raise ValueError(f"Application {app_id} not found.")

    organization = db.scalar(select(Organization).where(Organization.id == application.organization_id))
    grant = db.scalar(select(Grant).where(Grant.id == application.grant_id))
    project = db.scalar(select(Project).where(Project.application_id == application.id))
    venue = db.scalar(select(Venue).where(Venue.application_id == application.id))
    if not grant or not organization:
        raise ValueError("Application missing linked grant or organization.")

    guideline = (
        db.scalar(select(GrantGuideline).where(GrantGuideline.id == application.guideline_id))
        if application.guideline_id
        else _resolve_active_guideline(db, grant)
    )
    if guideline:
        application.guideline_id = guideline.id
        application.guideline_version = guideline.version

    agent_run.status = "running"
    agent_run.started_at = datetime.now(timezone.utc)
    agent_run.current_node = "grant_analyzer"
    db.commit()

    def _checkpoint(node_name: str, state: ComplianceWorkflowState) -> None:
        agent_run.current_node = node_name
        agent_run.agent_logs = state.get("logs", [])
        db.commit()

    # --- Node 1: Grant Analyzer ---
    def grant_analyzer_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        passages = retrieve_guideline_passages(
            db,
            grant_id=grant.id,
            guideline_id=guideline.id if guideline else None,
            query="funding limits eligibility criteria deadlines supporting documents conditions",
            top_k=6,
        )
        llm_analysis = generate_grounded_json(
            system_prompt=(
                "You are Grant Analyzer Agent. Summarize funding limits, eligibility conditions, "
                "deadlines, and document criteria strictly from official guideline passages."
            ),
            user_prompt=f"Analyze grant '{grant.title}' by '{grant.funding_organization}'.",
            evidence_passages=passages,
        )
        analysis = {
            "grant_title": grant.title,
            "guideline_version": guideline.version if guideline else None,
            "funding_range": {"min": grant.min_funding, "max": grant.max_funding},
            "deadline": grant.application_deadline.isoformat() if grant.application_deadline else None,
            "retrieved_passages_count": len(passages),
            "llm_used": llm_analysis is not None,
            "summary": (
                llm_analysis
                if llm_analysis
                else {
                    "note": (
                        "OpenAI API key not configured; relying on retrieved official guideline passages and structured grant metadata."
                        if not settings.is_openai_configured
                        else "Using retrieved official guideline passages."
                    )
                }
            ),
        }
        evidences = list(state.get("evidences") or [])
        for p in passages[:4]:
            evidences.append(
                {
                    "agent_name": "grant_analyzer",
                    "claim_type": "direct_requirement",
                    "finding": f"Retrieved official guideline evidence from {p['section']} (Page {p['page_number']}).",
                    "confidence": float(p.get("score") or 0.75),
                    "grant_id": grant.id,
                    "guideline_id": p["guideline_id"],
                    "guideline_version": p["guideline_version"],
                    "page_number": p["page_number"],
                    "section": p["section"],
                    "chunk_id": p["chunk_id"],
                    "source_excerpt": p["original_text"][:500],
                    "is_verified_rule": False,
                }
            )
        new_state: ComplianceWorkflowState = {
            **state,
            "grant_analysis": analysis,
            "evidences": evidences,
            "logs": _append_log(
                state,
                "grant_analyzer",
                f"Analyzed grant guideline ({len(passages)} official passages retrieved).",
                {"llm_used": llm_analysis is not None},
            ),
        }
        _checkpoint("grant_analyzer", new_state)
        return new_state

    # --- Node 2: Eligibility Agent ---
    def eligibility_agent_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        passages = retrieve_guideline_passages(
            db,
            grant_id=grant.id,
            guideline_id=guideline.id if guideline else None,
            query="eligible organization types geographic restrictions registration funding amount",
            top_k=4,
        )
        findings: List[Dict[str, Any]] = []
        status_val = "eligible"
        criteria = grant.eligibility_criteria or {}

        # 1. Organization type check
        allowed_org_types = [str(x).lower() for x in criteria.get("allowed_organization_types", [])]
        if allowed_org_types:
            org_ok = organization.organization_type.lower() in allowed_org_types
            findings.append(
                {
                    "criterion": "Organization Type",
                    "status": "passed" if org_ok else "failed",
                    "detail": f"Organization type '{organization.organization_type}' vs allowed {allowed_org_types}.",
                }
            )
            if not org_ok:
                status_val = "ineligible"

        # 2. Registration number check
        if not organization.registration_number or len(organization.registration_number.strip()) < 3:
            findings.append(
                {
                    "criterion": "Registration Number",
                    "status": "needs_clarification",
                    "detail": "Valid organization registration number is required to verify eligibility.",
                }
            )
            if status_val == "eligible":
                status_val = "needs_clarification"
        else:
            findings.append(
                {
                    "criterion": "Registration Number",
                    "status": "passed",
                    "detail": f"Provided registration number '{organization.registration_number}'.",
                }
            )

        # 3. Geographic restriction check
        geo_list = [g.lower() for g in (grant.geographic_restrictions or [])]
        if geo_list and "global" not in geo_list and "all" not in geo_list:
            country_ok = organization.country.lower() in geo_list
            findings.append(
                {
                    "criterion": "Geographic Eligibility",
                    "status": "passed" if country_ok else "failed",
                    "detail": f"Organization country '{organization.country}' vs eligible regions {grant.geographic_restrictions}.",
                }
            )
            if not country_ok:
                status_val = "ineligible"

        # 4. Funding requested bounds & category
        if project is None:
            findings.append(
                {
                    "criterion": "Project Details",
                    "status": "needs_clarification",
                    "detail": "Project funding amount and category have not been completed yet.",
                }
            )
            if status_val == "eligible":
                status_val = "needs_clarification"
        else:
            if grant.max_funding > 0 and (
                project.funding_requested < grant.min_funding
                or project.funding_requested > grant.max_funding
            ):
                findings.append(
                    {
                        "criterion": "Funding Limits",
                        "status": "failed",
                        "detail": f"Requested funding ({project.funding_requested:,.2f}) is outside allowed range [{grant.min_funding:,.2f}, {grant.max_funding:,.2f}].",
                    }
                )
                status_val = "ineligible"
            else:
                findings.append(
                    {
                        "criterion": "Funding Limits",
                        "status": "passed",
                        "detail": f"Requested funding ({project.funding_requested:,.2f}) is within grant limits.",
                    }
                )

            cats = [c.lower() for c in (grant.project_categories or [])]
            if cats:
                cat_ok = project.category.lower() in cats
                findings.append(
                    {
                        "criterion": "Project Category",
                        "status": "passed" if cat_ok else "needs_clarification",
                        "detail": f"Project category '{project.category}' vs grant categories {grant.project_categories}.",
                    }
                )
                if not cat_ok and status_val == "eligible":
                    status_val = "needs_clarification"

        # 5. Deadline check
        if grant.application_deadline:
            deadline = grant.application_deadline
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            if deadline < datetime.now(timezone.utc):
                findings.append(
                    {
                        "criterion": "Application Deadline",
                        "status": "failed",
                        "detail": f"Grant deadline ({deadline.date().isoformat()}) has passed.",
                    }
                )
                status_val = "ineligible"

        evidences = list(state.get("evidences") or [])
        top_ref = passages[0] if passages else None
        evidences.append(
            {
                "agent_name": "eligibility_agent",
                "claim_type": "eligibility_finding",
                "finding": f"Eligibility evaluated as '{status_val}' across {len(findings)} criteria.",
                "confidence": 0.9,
                "grant_id": grant.id,
                "guideline_id": top_ref["guideline_id"] if top_ref else (guideline.id if guideline else None),
                "guideline_version": top_ref["guideline_version"] if top_ref else (guideline.version if guideline else None),
                "page_number": top_ref["page_number"] if top_ref else None,
                "section": top_ref["section"] if top_ref else "Eligibility Criteria",
                "chunk_id": top_ref["chunk_id"] if top_ref else None,
                "source_excerpt": top_ref["original_text"][:400] if top_ref else None,
                "is_verified_rule": True,
            }
        )

        new_state: ComplianceWorkflowState = {
            **state,
            "eligibility_result": {"status": status_val, "findings": findings},
            "evidences": evidences,
            "logs": _append_log(
                state,
                "eligibility_agent",
                f"Eligibility status determined: {status_val}.",
                {"criteria_checked": len(findings)},
            ),
        }
        _checkpoint("eligibility_agent", new_state)
        return new_state

    # --- Node 3: Requirement Agent ---
    def requirement_agent_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        """
        Load authoritative admin-approved requirements first (agents NEVER override approved rules),
        and surface pending AI-proposed requirements clearly marked as AI suggestions.
        """
        req_stmt = select(Requirement).where(
            Requirement.grant_id == grant.id,
            Requirement.is_active.is_(True),
            Requirement.approval_status.in_(["approved", "pending"]),
        )
        if guideline:
            req_stmt = req_stmt.where(Requirement.guideline_id == guideline.id)
        reqs = list(db.scalars(req_stmt).all())

        candidates: List[Dict[str, Any]] = []
        for req in reqs:
            conds = [
                {
                    "logic_operator": c.logic_operator,
                    "condition_expression": c.condition_expression,
                    "description": c.description,
                }
                for c in req.conditions
            ]
            candidates.append(
                {
                    "requirement_id": str(req.id),
                    "name": req.name,
                    "category": req.category,
                    "document_type_code": req.document_type_code,
                    "guideline_version": req.guideline_version,
                    "source_reference": req.source_reference,
                    "is_ai_suggestion": req.approval_status != "approved",
                    "approval_status": req.approval_status,
                    "conditions": conds,
                }
            )

        new_state: ComplianceWorkflowState = {
            **state,
            "requirement_candidates": candidates,
            "logs": _append_log(
                state,
                "requirement_agent",
                f"Collected {len(candidates)} guideline requirements ({sum(1 for c in candidates if not c['is_ai_suggestion'])} admin-approved).",
            ),
        }
        _checkpoint("requirement_agent", new_state)
        return new_state

    # --- Node 4: Deterministic Rule Engine ---
    def deterministic_rule_engine_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        ctx = build_application_context(
            organization=organization,
            project=project,
            venue=venue,
            grant=grant,
        )
        existing_items = {
            str(item.requirement_id): item
            for item in db.scalars(
                select(ApplicationRequirement).where(
                    ApplicationRequirement.application_id == application.id
                )
            ).all()
        }

        rule_evals: List[Dict[str, Any]] = []
        for cand in state.get("requirement_candidates", []):
            res = evaluate_requirement_conditions(
                category=cand["category"],
                conditions=cand["conditions"],
                context=ctx,
            )
            req_uuid = uuid.UUID(cand["requirement_id"])
            item = existing_items.get(cand["requirement_id"])
            if not item:
                item = ApplicationRequirement(
                    application_id=application.id,
                    requirement_id=req_uuid,
                    guideline_version=cand["guideline_version"],
                    document_status="missing",
                )
                db.add(item)

            item.guideline_version = cand["guideline_version"]
            item.applicability = res.applicability
            item.is_mandatory_effective = res.is_mandatory_effective
            item.source_reference = cand["source_reference"]
            item.clarification_reason = res.clarification_reason
            item.rule_evaluation_trace = res.trace
            item.is_ai_suggestion = cand["is_ai_suggestion"]
            item.evidence_summary = (
                f"{cand['name']} ({'Verified Guideline Rule' if not cand['is_ai_suggestion'] else 'AI Proposed Suggestion'}) "
                f"— {res.applicability.replace('_', ' ')}."
            )
            item.evaluated_at = datetime.now(timezone.utc)

            rule_evals.append(
                {
                    "requirement_id": cand["requirement_id"],
                    "name": cand["name"],
                    "applicability": res.applicability,
                    "is_mandatory_effective": res.is_mandatory_effective,
                    "is_ai_suggestion": cand["is_ai_suggestion"],
                    "clarification_reason": res.clarification_reason,
                }
            )

        db.flush()
        new_state: ComplianceWorkflowState = {
            **state,
            "rule_evaluations": rule_evals,
            "logs": _append_log(
                state,
                "deterministic_rule_engine",
                f"Evaluated {len(rule_evals)} requirements deterministically.",
                {
                    "applicable": sum(1 for r in rule_evals if r["applicability"] == "applicable"),
                    "needs_clarification": sum(1 for r in rule_evals if r["applicability"] == "needs_clarification"),
                },
            ),
        }
        _checkpoint("deterministic_rule_engine", new_state)
        return new_state

    # --- Node 5: Document Agent ---
    def document_agent_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        storage = StorageService()
        docs = list(
            db.scalars(
                select(UploadedDocument).where(
                    UploadedDocument.application_id == application.id,
                    UploadedDocument.deleted_at.is_(None),
                    UploadedDocument.is_latest.is_(True),
                )
            ).all()
        )
        checklist = list(
            db.scalars(
                select(ApplicationRequirement).where(
                    ApplicationRequirement.application_id == application.id
                )
            ).all()
        )
        req_by_id = {item.id: item for item in checklist}
        req_by_code: Dict[str, ApplicationRequirement] = {}
        for item in checklist:
            req_obj = db.scalar(select(Requirement).where(Requirement.id == item.requirement_id))
            if req_obj:
                req_by_code[req_obj.document_type_code] = item

        doc_findings: List[Dict[str, Any]] = []
        for doc in docs:
            expected_code = None
            linked_item = req_by_id.get(doc.application_requirement_id) if doc.application_requirement_id else None
            if linked_item:
                req_obj = db.scalar(select(Requirement).where(Requirement.id == linked_item.requirement_id))
                expected_code = req_obj.document_type_code if req_obj else None

            if doc.predicted_category is None or doc.readability_score is None:
                try:
                    raw = storage.read_bytes(doc.file_path)
                    verification = verify_uploaded_document_content(
                        content=raw,
                        filename=doc.file_name,
                        expected_document_type=expected_code,
                    )
                    doc.predicted_category = verification["predicted_category"]
                    doc.classification_confidence = verification["classification_confidence"]
                    doc.extracted_text_preview = verification["extracted_text_preview"]
                    doc.readability_score = verification["readability_score"]
                    doc.detected_expiry_date = verification["detected_expiry_date"]
                    doc.needs_human_review = verification["needs_human_review"]
                    doc.verification_notes = verification["verification_notes"]
                    if doc.status == "uploaded":
                        doc.status = "under_review"

                    db.add(
                        DocumentReview(
                            document_id=doc.id,
                            reviewer_type="ai_agent",
                            decision="needs_review",
                            comments=verification["verification_notes"],
                            findings=verification["findings"],
                        )
                    )
                except Exception as exc:
                    logger.warning("document_agent_verification_error", doc_id=str(doc.id), error=str(exc))
                    doc.verification_notes = f"Automated verification error: {exc}"

            # Auto-match to checklist item if unlinked
            target_item = linked_item or req_by_code.get(doc.predicted_category or "")
            if target_item:
                if doc.application_requirement_id is None:
                    doc.application_requirement_id = target_item.id
                if doc.status == "approved":
                    target_item.document_status = "approved"
                elif doc.status == "rejected":
                    target_item.document_status = "rejected"
                elif doc.status in ("under_review", "processing"):
                    target_item.document_status = "under_review"
                else:
                    target_item.document_status = "uploaded"

            doc_findings.append(
                {
                    "document_id": str(doc.id),
                    "file_name": doc.file_name,
                    "status": doc.status,
                    "predicted_category": doc.predicted_category,
                    "readability_score": doc.readability_score,
                    "needs_human_review": doc.needs_human_review,
                }
            )

        db.flush()
        new_state: ComplianceWorkflowState = {
            **state,
            "document_findings": doc_findings,
            "logs": _append_log(
                state,
                "document_agent",
                f"Inspected {len(doc_findings)} uploaded document(s).",
            ),
        }
        _checkpoint("document_agent", new_state)
        return new_state

    # --- Node 6: Compliance Agent ---
    def compliance_agent_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        checklist = list(
            db.scalars(
                select(ApplicationRequirement).where(
                    ApplicationRequirement.application_id == application.id
                )
            ).all()
        )
        elig_status = state.get("eligibility_result", {}).get("status", "pending")
        metrics = compute_readiness_metrics(
            checklist,
            eligibility_status=elig_status,
            current_status=application.status,
        )

        conflicts: List[str] = []
        if venue and venue.lease_expires_at and grant.application_deadline:
            lease_exp = venue.lease_expires_at
            deadline = grant.application_deadline
            if lease_exp.tzinfo is None:
                lease_exp = lease_exp.replace(tzinfo=timezone.utc)
            if deadline.tzinfo is None:
                deadline = deadline.replace(tzinfo=timezone.utc)
            if lease_exp < deadline:
                conflicts.append("Venue lease expiration date precedes grant application deadline.")

        summary = {
            **metrics,
            "eligibility_status": elig_status,
            "rule_conflicts": conflicts,
        }
        new_state: ComplianceWorkflowState = {
            **state,
            "compliance_summary": summary,
            "logs": _append_log(
                state,
                "compliance_agent",
                f"Compliance metrics computed: {metrics['completion_percentage']}% complete ({metrics['readiness_status']}).",
                summary,
            ),
        }
        _checkpoint("compliance_agent", new_state)
        return new_state

    # --- Node 7: Human Review Gate ---
    def human_review_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        docs_pending = any(d.get("needs_human_review") and d.get("status") != "approved" for d in state.get("document_findings", []))
        unresolved = state.get("compliance_summary", {}).get("unresolved_conditions_count", 0) > 0
        review_needed = docs_pending or unresolved

        new_state: ComplianceWorkflowState = {
            **state,
            "human_review_required": review_needed,
            "logs": _append_log(
                state,
                "human_review",
                "Human review required for uploaded documents or unresolved conditions." if review_needed else "No pending human document review blockers.",
            ),
        }
        _checkpoint("human_review", new_state)
        return new_state

    # --- Node 8: Final Report ---
    def final_report_node(state: ComplianceWorkflowState) -> ComplianceWorkflowState:
        summary = state.get("compliance_summary", {})
        elig = state.get("eligibility_result", {})

        application.eligibility_status = elig.get("status", "pending")
        application.readiness_score = float(summary.get("completion_percentage", 0.0))
        application.total_mandatory_count = int(summary.get("total_mandatory_count", 0))
        application.approved_mandatory_count = int(summary.get("approved_mandatory_count", 0))
        application.missing_mandatory_count = int(summary.get("missing_mandatory_count", 0))
        application.under_review_count = int(summary.get("under_review_count", 0))
        application.unresolved_conditions_count = int(summary.get("unresolved_conditions_count", 0))
        if application.status != "submitted":
            application.status = summary.get("readiness_status", "in_progress")
        application.last_analyzed_at = datetime.now(timezone.utc)

        # Persist AgentEvidence entries
        for ev in state.get("evidences", []):
            db.add(
                AgentEvidence(
                    agent_run_id=agent_run.id,
                    agent_name=ev["agent_name"],
                    claim_type=ev["claim_type"],
                    finding=ev["finding"],
                    confidence=float(ev.get("confidence", 0.7)),
                    grant_id=ev.get("grant_id"),
                    guideline_id=ev.get("guideline_id"),
                    guideline_version=ev.get("guideline_version"),
                    page_number=ev.get("page_number"),
                    section=ev.get("section"),
                    chunk_id=ev.get("chunk_id"),
                    source_excerpt=ev.get("source_excerpt"),
                    is_verified_rule=bool(ev.get("is_verified_rule", False)),
                )
            )

        final_report = {
            "application_id": str(application.id),
            "grant_id": str(grant.id),
            "guideline_version": application.guideline_version,
            "eligibility": elig,
            "compliance": summary,
            "human_review_required": state.get("human_review_required", False),
            "generated_at": datetime.now(timezone.utc).isoformat(),
        }

        if application.created_by:
            create_notification(
                db,
                user_id=application.created_by,
                organization_id=application.organization_id,
                title=f"Compliance analysis complete: {application.title}",
                message=(
                    f"Readiness score is {application.readiness_score:.0f}% "
                    f"({application.missing_mandatory_count} missing, {application.under_review_count} under review)."
                ),
                category="review_required" if state.get("human_review_required") else "success",
                link=f"/applications/{application.id}/readiness",
            )

        record_audit_log(
            db,
            action="application.analyzed",
            resource_type="application",
            resource_id=application.id,
            organization_id=application.organization_id,
            details={"agent_run_id": str(agent_run.id), "readiness_score": application.readiness_score},
        )

        new_state: ComplianceWorkflowState = {
            **state,
            "final_report": final_report,
            "logs": _append_log(state, "final_report", "Compliance report persisted."),
        }
        _checkpoint("final_report", new_state)
        return new_state

    # Assemble LangGraph StateGraph
    graph_builder = StateGraph(ComplianceWorkflowState)
    graph_builder.add_node("grant_analyzer", grant_analyzer_node)
    graph_builder.add_node("eligibility_agent", eligibility_agent_node)
    graph_builder.add_node("requirement_agent", requirement_agent_node)
    graph_builder.add_node("deterministic_rule_engine", deterministic_rule_engine_node)
    graph_builder.add_node("document_agent", document_agent_node)
    graph_builder.add_node("compliance_agent", compliance_agent_node)
    graph_builder.add_node("human_review", human_review_node)
    graph_builder.add_node("final_report", final_report_node)

    graph_builder.add_edge(START, "grant_analyzer")
    graph_builder.add_edge("grant_analyzer", "eligibility_agent")
    graph_builder.add_edge("eligibility_agent", "requirement_agent")
    graph_builder.add_edge("requirement_agent", "deterministic_rule_engine")
    graph_builder.add_edge("deterministic_rule_engine", "document_agent")
    graph_builder.add_edge("document_agent", "compliance_agent")
    graph_builder.add_edge("compliance_agent", "human_review")
    graph_builder.add_edge("human_review", "final_report")
    graph_builder.add_edge("final_report", END)

    compiled_graph = graph_builder.compile()

    initial_state: ComplianceWorkflowState = {
        "agent_run_id": str(agent_run.id),
        "application_id": str(application.id),
        "grant_id": str(grant.id),
        "guideline_id": str(guideline.id) if guideline else None,
        "guideline_version": guideline.version if guideline else None,
        "logs": [],
        "evidences": [],
        "errors": [],
    }

    max_attempts = 2
    last_exc: Optional[Exception] = None
    for attempt in range(1, max_attempts + 1):
        try:
            agent_run.attempt_count = attempt
            final_state = compiled_graph.invoke(initial_state)
            agent_run.status = "waiting_human_review" if final_state.get("human_review_required") else "completed"
            agent_run.output_state = final_state.get("final_report", {})
            agent_run.agent_logs = final_state.get("logs", [])
            agent_run.completed_at = datetime.now(timezone.utc)
            db.commit()
            db.refresh(agent_run)
            return agent_run
        except Exception as exc:
            last_exc = exc
            logger.warning("langgraph_attempt_failed", attempt=attempt, error=str(exc))
            agent_run.status = "retrying" if attempt < max_attempts else "failed"
            agent_run.error_message = str(exc)
            db.commit()

    raise RuntimeError(f"Compliance workflow failed after {max_attempts} attempts: {last_exc}")
