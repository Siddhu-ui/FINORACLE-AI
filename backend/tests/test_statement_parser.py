"""Unit & integration tests for Google Pay / Bank Statement PDF & CSV parsing,
exact transaction totals, full-ledger summary, and auto-budget generation.
"""
from __future__ import annotations

import uuid
from fastapi.testclient import TestClient

from backend.main import app
from backend.services.statement_parser import (
    build_statement_analysis,
    parse_csv_bytes,
    parse_gpay_text,
    parse_statement_file,
)


SAMPLE_GPAY_TEXT = """
Transaction statement
9042347386, sprsiddhu@gmail.com
Note: This statement reflects payments made by you on the Google Pay app. Self transfer payments are not included in the total money paid and
received. Any payments transactions and activity deleted from your Google Account will not show up in this statement.
Page 1 of 28
Transaction statement period
01 September 2026 - 30 November 2026
Sent
₹1,500.35
Received
₹1,546
Date & time Transaction details Amount
01 Sep, 2026
07:19 PM
Paid to Muthulakshmi P
UPI Transaction ID: 661038700780
Paid by Bank of Baroda 5794
₹40
02 Sep, 2026
02:18 PM
Paid to Meesho Technologies Private Limited
UPI Transaction ID: 661123764001
Paid by Bank of Baroda 5794
₹273
04 Sep, 2026
06:58 PM
Received from EZHIL SUBRAMANIAN
UPI Transaction ID: 624704815142
Paid to Bank of Baroda 5794
₹400
04 Sep, 2026
11:26 PM
Paid to District Movies
UPI Transaction ID: 661348971656
Paid by Bank of Baroda 5794
₹438.40
04 Sep, 2026
11:30 PM
Received from Shrinidhi
UPI Transaction ID: 661354672718
Paid to Bank of Baroda 5794
₹146
Page 2 of 28
Date & time Transaction details Amount
05 Sep, 2026
01:48 PM
Self transfer to Airtel Payments Bank 7386
UPI Transaction ID: 624849815649
Paid by Bank of Baroda 5794
₹400
05 Sep, 2026
07:06 PM
Paid to POPEYES
UPI Transaction ID: 624898626720
Paid by Airtel Payments Bank 7386
₹82.95
07 Sep, 2026
08:45 PM
Received from EZHIL SUBRAMANIAN
UPI Transaction ID: 625092022606
Paid to Bank of Baroda 5794
₹1,000
03 Oct, 2026
11:20 PM
Paid to Blinkit
UPI Transaction ID: 664244727859
Paid by Bank of Baroda 5794
₹322
10 Oct, 2026
05:27 PM
Paid to ROPPEN TRANSPORTATION SERVICES PRIVATE LIMITED
UPI Transaction ID: 664986917861
Paid by Bank of Baroda 5794
₹48
25 Oct, 2026
07:04 PM
Paid to VODAFONE IDEA LIMITED
UPI Transaction ID: 626819911534
Paid by Bank of Baroda 5794
₹230
17 Nov, 2026
09:12 AM
Paid to ANGEL ONE LIMITED
UPI Transaction ID: 104493653684
Paid by Bank of Baroda 5794
₹66
"""


def _build_minimal_pdf_bytes(lines: list[str]) -> bytes:
    """Create a real, valid, pypdf-readable PDF binary containing the given lines."""
    escaped = []
    for ln in lines:
        safe = ln.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        # Replace ₹ with Rs. for WinAnsi Helvetica encoding in minimal PDF
        safe = safe.replace("₹", "Rs.")
        escaped.append(safe)

    stream_parts = ["BT", "/F1 10 Tf", "40 780 Td", "14 TL"]
    for i, text in enumerate(escaped):
        if i == 0:
            stream_parts.append(f"({text}) Tj")
        else:
            stream_parts.append(f"T* ({text}) Tj")
    stream_parts.append("ET")
    stream_bytes = "\n".join(stream_parts).encode("latin-1")

    objs: list[bytes] = []
    objs.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    objs.append(b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n")
    objs.append(
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
        b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
    )
    objs.append(b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")
    objs.append(
        f"5 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("latin-1")
        + stream_bytes
        + b"\nendstream\nendobj\n"
    )

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(out))
        out.extend(obj)
    xref_pos = len(out)
    out.extend(f"xref\n0 {len(objs) + 1}\n".encode("latin-1"))
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    out.extend(
        f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode("latin-1")
    )
    return bytes(out)


def test_parse_gpay_text_exact_totals_and_categories():
    txs, meta = parse_gpay_text(SAMPLE_GPAY_TEXT)
    analysis = build_statement_analysis(txs, meta)

    # 11 real transactions (3 income + 8 expenses), 1 self transfer excluded
    assert analysis["summary"]["transaction_count"] == 11
    assert analysis["summary"]["income_count"] == 3
    assert analysis["summary"]["expense_count"] == 8
    assert analysis["summary"]["self_transfers_skipped"] == 1
    assert analysis["summary"]["self_transfers_total"] == 400.0

    # Exact totals matching statement header
    assert analysis["summary"]["total_income"] == 1546.0
    assert analysis["summary"]["total_expenses"] == 1500.35
    assert analysis["summary"]["net_balance"] == 45.65
    assert analysis["months_covered"] == 3
    assert analysis["distinct_months"] == ["2026-09", "2026-10", "2026-11"]

    by_merchant = {t["merchant"]: t for t in txs}
    assert by_merchant["Meesho Technologies Private Limited"]["category"] == "Shopping"
    assert by_merchant["District Movies"]["category"] == "Entertainment"
    assert by_merchant["POPEYES"]["category"] == "Food"
    assert by_merchant["Blinkit"]["category"] == "Groceries"
    assert by_merchant["ROPPEN TRANSPORTATION SERVICES PRIVATE LIMITED"]["category"] == "Transportation"
    assert by_merchant["VODAFONE IDEA LIMITED"]["category"] == "Utilities"
    assert by_merchant["ANGEL ONE LIMITED"]["category"] == "Investments"
    assert by_merchant["EZHIL SUBRAMANIAN"]["type"] == "income"

    budget = analysis["recommended_budget"]
    assert budget["month"] == "2026-11"
    assert budget["total_limit"] > 0
    assert len(budget["categories"]) >= 6


def test_parse_flexible_bank_csv():
    csv_text = (
        "Date,Narration,Debit,Credit\n"
        "01/09/2026,Paid to Swiggy,₹250.50,\n"
        '02/09/2026,Received from Salary Credit,,"₹25,000"\n'
        '03/09/2026,Self transfer to HDFC,"₹1,000",\n'
        "04/09/2026,Paid to Blinkit,₹420,\n"
    )
    txs, meta = parse_csv_bytes(csv_text.encode("utf-8"))
    analysis = build_statement_analysis(txs, meta)
    assert analysis["summary"]["transaction_count"] == 3
    assert analysis["summary"]["self_transfers_skipped"] == 1
    assert analysis["summary"]["total_income"] == 25000.0
    assert analysis["summary"]["total_expenses"] == 670.5
    assert analysis["summary"]["net_balance"] == 24329.5


def test_parse_real_pdf_and_full_api_flow():
    pdf_bytes = _build_minimal_pdf_bytes(
        [
            "Transaction statement",
            "Transaction statement period",
            "01 September 2026 - 30 November 2026",
            "Sent Rs.711.40",
            "Received Rs.1,400",
            "Date & time Transaction details Amount",
            "02 Sep, 2026",
            "02:18 PM",
            "Paid to Meesho Technologies Private Limited",
            "UPI Transaction ID: 661123764001",
            "Paid by Bank of Baroda 5794",
            "Rs.273",
            "04 Sep, 2026",
            "06:58 PM",
            "Received from EZHIL SUBRAMANIAN",
            "UPI Transaction ID: 624704815142",
            "Paid to Bank of Baroda 5794",
            "Rs.1,400",
            "04 Sep, 2026",
            "11:26 PM",
            "Paid to District Movies",
            "UPI Transaction ID: 661348971656",
            "Paid by Bank of Baroda 5794",
            "Rs.438.40",
            "05 Sep, 2026",
            "01:48 PM",
            "Self transfer to Airtel Payments Bank 7386",
            "UPI Transaction ID: 624849815649",
            "Paid by Bank of Baroda 5794",
            "Rs.400",
        ]
    )

    # Direct parser check
    parsed = parse_statement_file(pdf_bytes, "gpay_statement.pdf")
    assert parsed["summary"]["total_income"] == 1400.0
    assert parsed["summary"]["total_expenses"] == 711.4
    assert parsed["summary"]["net_balance"] == 688.6
    assert parsed["summary"]["self_transfers_skipped"] == 1

    # End-to-end API flow check
    client = TestClient(app)
    email = f"stmt_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/auth/register",
        json={"full_name": "Test User", "email": email, "password": "Password123!"},
    )
    assert reg.status_code == 200, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Load sample data first to verify import replaces it cleanly
    load_res = client.post("/api/sample-data/load", headers=headers)
    assert load_res.status_code == 200

    # Parse PDF via multipart endpoint
    parse_res = client.post(
        "/api/transactions/parse-statement",
        headers=headers,
        files={"file": ("gpay_statement.pdf", pdf_bytes, "application/pdf")},
    )
    assert parse_res.status_code == 200, parse_res.text
    body = parse_res.json()
    assert body["summary"]["total_expenses"] == 711.4
    assert body["summary"]["total_income"] == 1400.0
    assert body["recommended_budget"]["total_limit"] > 0

    # Confirm import & auto-create budget + replace sample data
    imp_res = client.post(
        "/api/transactions/import-statement",
        headers=headers,
        json={
            "transactions": body["transactions"],
            "clear_sample_data": True,
            "create_budget": True,
            "budget": {
                "name": body["recommended_budget"]["name"],
                "month": body["recommended_budget"]["month"],
                "planned_income": body["recommended_budget"]["planned_income"],
                "total_limit": body["recommended_budget"]["total_limit"],
                "categories": [
                    {"category": c["category"], "limit_amount": c["limit_amount"]}
                    for c in body["recommended_budget"]["categories"]
                ],
            },
            "update_income_baseline": True,
        },
    )
    assert imp_res.status_code == 200, imp_res.text
    imp_data = imp_res.json()
    assert imp_data["imported_count"] == 3
    assert imp_data["sample_removed"] > 0
    assert imp_data["summary"]["total_expenses"] == 711.4
    assert imp_data["budget"] is not None

    # Verify paginated transactions returns FULL-LEDGER summary even when per_page=1!
    tx_list = client.get("/api/transactions?page=1&per_page=1", headers=headers)
    assert tx_list.status_code == 200
    tx_json = tx_list.json()
    assert len(tx_json["data"]) == 1
    assert tx_json["total"] == 3
    assert tx_json["summary"]["total_income"] == 1400.0
    assert tx_json["summary"]["total_expenses"] == 711.4
    assert tx_json["summary"]["net_balance"] == 688.6

    # Verify dashboard all_time returns exact statement calculations and weekly bars for single-month statement
    dash = client.get("/api/dashboard?start_date=2000-01-01&end_date=2099-12-31", headers=headers)
    assert dash.status_code == 200
    dash_json = dash.json()
    assert dash_json["total_income"] == 1400.0
    assert dash_json["total_expenses"] == 711.4
    assert dash_json["net_cash_flow"] == 688.6
    assert dash_json["total_budget_allocated"] > 0
    assert len(dash_json["spending_by_category"]) == 2
    assert dash_json["income_vs_expenses_granularity"] == "weekly"
    assert len(dash_json["income_vs_expenses"]) == 4

    # Re-uploading the SAME statement with replace_existing=False MUST skip duplicates (never double totals)
    reimp_append = client.post(
        "/api/transactions/import-statement",
        headers=headers,
        json={
            "transactions": body["transactions"],
            "replace_existing": False,
            "create_budget": False,
        },
    )
    assert reimp_append.status_code == 200
    reimp_data = reimp_append.json()
    assert reimp_data["imported_count"] == 0
    assert reimp_data["duplicates_skipped"] == 3
    assert reimp_data["summary"]["total_expenses"] == 711.4

    # Re-uploading with replace_existing=True replaces cleanly with exact totals
    reimp_replace = client.post(
        "/api/transactions/import-statement",
        headers=headers,
        json={
            "transactions": body["transactions"],
            "replace_existing": True,
            "create_budget": True,
            "budget": {
                "name": body["recommended_budget"]["name"],
                "month": body["recommended_budget"]["month"],
                "planned_income": body["recommended_budget"]["planned_income"],
                "total_limit": body["recommended_budget"]["total_limit"],
                "categories": [
                    {"category": c["category"], "limit_amount": c["limit_amount"]}
                    for c in body["recommended_budget"]["categories"]
                ],
            },
        },
    )
    assert reimp_replace.status_code == 200
    assert reimp_replace.json()["imported_count"] == 3
    assert reimp_replace.json()["existing_removed"] == 3
    assert reimp_replace.json()["summary"]["total_expenses"] == 711.4

    # Verify per-user savings_rate_target persistence and negative savings rate support
    prof_res = client.put("/api/profile", headers=headers, json={"savings_rate_target": 32})
    assert prof_res.status_code == 200
    assert prof_res.json()["savings_rate_target"] == 32.0

    # Add an expense exceeding income to verify negative savings rate is NOT clamped to 0.0
    client.post(
        "/api/transactions",
        headers=headers,
        json={
            "type": "expense",
            "amount": 1000.0,
            "category": "Shopping",
            "description": "Large purchase",
            "date": "2026-09-10",
        },
    )
    deficit_dash = client.get("/api/dashboard?start_date=2000-01-01&end_date=2099-12-31", headers=headers).json()
    assert deficit_dash["savings_rate_target"] == 32.0
    assert deficit_dash["savings_rate"] < 0
    assert deficit_dash["has_income"] is True

    # Reset Ledger endpoint clears all transactions and budgets cleanly
    reset_res = client.delete("/api/transactions/reset?clear_budgets=true", headers=headers)
    assert reset_res.status_code == 200
    assert reset_res.json()["transactions_removed"] == 4
    after_reset = client.get("/api/transactions", headers=headers).json()
    assert after_reset["total"] == 0
    assert after_reset["summary"]["total_expenses"] == 0.0
