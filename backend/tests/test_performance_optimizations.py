"""Regression & safety tests for ML caching, SQLite pagination, and user isolation optimizations."""
from __future__ import annotations

import os
import tempfile
import uuid
from unittest.mock import patch

from backend.db.database import get_connection, init_db
from backend.ml import classifier as clf
from backend.services.data_access import UserDataAccess


def test_vectorized_batch_matches_single_and_reuses_personalized_model():
    clf.invalidate_personalized_classifier()
    corrs = [
        {"description": "alpha cafe", "corrected_category": "Food"},
        {"description": "beta books", "corrected_category": "Education"},
        {"description": "gamma clinic", "corrected_category": "Healthcare"},
    ]
    items = [
        {"id": "1", "description": "alpha cafe", "category": "Other"},
        {"id": "2", "description": "Swiggy lunch biryani", "category": "Other"},
        {"id": "3", "description": "BESCOM electricity bill", "category": "Other"},
    ]

    fit_calls = 0
    orig_build = clf._build_pipeline

    def counting_build():
        nonlocal fit_calls
        fit_calls += 1
        return orig_build()

    with patch.object(clf, "_build_pipeline", side_effect=counting_build):
        res1 = clf.classify_transactions_batch(items, user_corrections=corrs, user_id="user-1")
        res2 = clf.classify_transactions_batch(items, user_corrections=corrs, user_id="user-1")

    # Personalized model should be built & fitted ONCE across both batches for unchanged corrections
    assert fit_calls == 1
    assert res1 == res2
    assert res1[0]["source"] == "user_feedback"
    assert res1[0]["category"] == "food"

    # Exact consistency with single classify_transaction
    for item, batch_pred in zip(items, res1):
        single = clf.classify_transaction(
            item["description"], user_corrections=corrs, user_id="user-1"
        )
        assert batch_pred["category"] == single["category"]
        assert batch_pred["confidence"] == single["confidence"]
        assert batch_pred["model"] == single["model"]

    # Invalidation forces re-fit on next call
    clf.invalidate_personalized_classifier("user-1")
    with patch.object(clf, "_build_pipeline", side_effect=counting_build):
        clf.classify_transactions_batch(items, user_corrections=corrs, user_id="user-1")
    assert fit_calls == 2


def test_sql_paginated_query_and_summary_match_exact_totals_on_600_rows(monkeypatch):
    with tempfile.TemporaryDirectory() as td:
        monkeypatch.setenv("FINORACLE_DB_PATH", os.path.join(td, "perf.db"))
        init_db()
        uid = str(uuid.uuid4())
        with get_connection() as conn:
            conn.execute(
                "INSERT INTO users (id, email, full_name, password_hash, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                (uid, "p@example.com", "Perf User", "x", "2026-01-01", "2026-01-01"),
            )
        da = UserDataAccess(user_id=uid)
        rows = [
            {
                "date": f"2026-{(i % 6) + 1:02d}-{(i % 28) + 1:02d}",
                "type": "income" if i % 10 == 0 else "expense",
                "category": "Salary" if i % 10 == 0 else ("Food" if i % 2 == 0 else "Shopping"),
                "description": f"Merchant Entry #{i}",
                "amount": 10000.0 if i % 10 == 0 else 250.0,
            }
            for i in range(600)
        ]
        da.bulk_create_transactions(rows)

        all_res = da.query_transactions_paginated(page=1, per_page=15)
        assert all_res["total"] == 600
        assert len(all_res["data"]) == 15
        assert all_res["summary"]["income_count"] == 60
        assert all_res["summary"]["expense_count"] == 540
        assert all_res["summary"]["total_income"] == 600000.0
        assert all_res["summary"]["total_expenses"] == 135000.0
        assert all_res["summary"]["net_balance"] == 465000.0

        inflows = da.query_transactions_paginated(page=1, per_page=15, tx_type="income")
        assert inflows["total"] == 60
        assert inflows["summary"]["total_expenses"] == 0.0
        assert inflows["summary"]["total_income"] == 600000.0

        outflows = da.query_transactions_paginated(page=1, per_page=15, tx_type="expense")
        assert outflows["total"] == 540
        assert outflows["summary"]["total_income"] == 0.0
        assert outflows["summary"]["total_expenses"] == 135000.0

        period_sum = da.get_period_summary_sql("2026-01-01", "2026-12-31")
        assert period_sum["income"] == 600000.0
        assert period_sum["expenses"] == 135000.0
