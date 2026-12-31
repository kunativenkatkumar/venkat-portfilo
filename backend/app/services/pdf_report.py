import io
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.schemas.application import ReadinessReportOut


NAVY = colors.HexColor("#172554")
ACCENT = colors.HexColor("#4F46E5")
SLATE = colors.HexColor("#64748B")
TEXT = colors.HexColor("#0F172A")
BORDER = colors.HexColor("#E2E8F0")
BG_LIGHT = colors.HexColor("#F8FAFC")


def generate_readiness_pdf(report: ReadinessReportOut) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=0.65 * inch,
        rightMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.65 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "GRTitle", parent=styles["Heading1"], textColor=NAVY, fontSize=18, spaceAfter=6
    )
    h2_style = ParagraphStyle(
        "GRH2", parent=styles["Heading2"], textColor=NAVY, fontSize=12, spaceBefore=12, spaceAfter=6
    )
    body_style = ParagraphStyle(
        "GRBody", parent=styles["BodyText"], textColor=TEXT, fontSize=9.5, leading=13
    )
    muted_style = ParagraphStyle(
        "GRMuted", parent=styles["BodyText"], textColor=SLATE, fontSize=8.5, leading=11
    )

    elements = []
    elements.append(Paragraph("GrantReady AI — Application Readiness Report", title_style))
    elements.append(
        Paragraph(
            f"<b>Application:</b> {report.application_title} &nbsp;|&nbsp; "
            f"<b>Organization:</b> {report.organization_name}<br/>"
            f"<b>Grant Program:</b> {report.grant_title} &nbsp;|&nbsp; "
            f"<b>Guideline Version:</b> {report.guideline_version or 'N/A'}<br/>"
            f"<b>Generated:</b> {report.generated_at.strftime('%Y-%m-%d %H:%M UTC')}",
            muted_style,
        )
    )
    elements.append(Spacer(1, 14))

    summary_data = [
        ["Readiness Status", "Eligibility", "Mandatory Completion", "Missing", "Under Review", "Unresolved"],
        [
            report.readiness_status.replace("_", " ").title(),
            report.eligibility_status.replace("_", " ").title(),
            f"{report.completion_percentage:.1f}%",
            str(report.missing_documents_count),
            str(report.under_review_count),
            str(report.unresolved_conditions_count),
        ],
    ]
    summary_table = Table(summary_data, colWidths=[1.35 * inch, 1.15 * inch, 1.35 * inch, 0.9 * inch, 1.0 * inch, 0.95 * inch])
    summary_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), NAVY),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("BACKGROUND", (0, 1), (-1, 1), BG_LIGHT),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(summary_table)

    elements.append(Paragraph("Eligibility Findings", h2_style))
    if report.eligibility_findings:
        for finding in report.eligibility_findings:
            elements.append(
                Paragraph(
                    f"• <b>{finding.get('criterion', 'Criterion')}</b> [{finding.get('status', '').upper()}]: {finding.get('detail', '')}",
                    body_style,
                )
            )
    else:
        elements.append(Paragraph("No eligibility evaluation records available.", muted_style))

    elements.append(Paragraph("Document Compliance Checklist", h2_style))
    rows = [["Requirement", "Category", "Applicability", "Doc Status", "Citation"]]
    for item in report.checklist:
        rows.append(
            [
                Paragraph(item.requirement_name or "Requirement", body_style),
                (item.requirement_category or "mandatory").title(),
                item.applicability.replace("_", " ").title(),
                item.document_status.replace("_", " ").title(),
                Paragraph(
                    f"{item.source_reference or 'Guideline'} (v{item.guideline_version})"
                    + (" [AI Suggestion]" if item.is_ai_suggestion else ""),
                    muted_style,
                ),
            ]
        )
    if len(rows) == 1:
        rows.append(["No evaluated checklist items", "-", "-", "-", "-"])

    checklist_table = Table(rows, colWidths=[1.8 * inch, 0.9 * inch, 1.15 * inch, 1.0 * inch, 2.05 * inch])
    checklist_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), ACCENT),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    elements.append(checklist_table)

    if report.citations:
        elements.append(Paragraph("Official Guideline Evidence Citations", h2_style))
        for cit in report.citations[:10]:
            elements.append(
                Paragraph(
                    f"• <b>Page {cit.get('page_number', '?')} — {cit.get('section', 'Guideline')} (v{cit.get('guideline_version', '1.0')})</b>: {cit.get('finding', '')}",
                    muted_style,
                )
            )

    doc.build(elements)
    return buffer.getvalue()
