"""Google Pay / UPI / Bank Statement PDF & CSV Parser + Deterministic Budget Generator.

Extracts verified inflow and outflow transactions from Google Pay transaction statement PDFs,
generic Indian bank/UPI PDFs, and flexible CSV exports, computes exact totals (excluding self
transfers just like Google Pay), auto-categorizes merchants with rules + Scikit-learn ML, and
builds a recommended monthly budget grounded strictly in the parsed statement figures.
"""
from __future__ import annotations

import csv
import io
import math
import re
from collections import defaultdict
from datetime import date, datetime
from typing import Any, Dict, List, Optional, Tuple

from pypdf import PdfReader

from backend.ml.classifier import CATEGORY_DISPLAY_MAP, classify_transaction

# ---------------------------------------------------------------------------
# Date & Amount Helpers
# ---------------------------------------------------------------------------
MONTH_MAP = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}

# Matches e.g. "01 Sep, 2026" or "1 September 2026"
GPAY_DATE_RE = re.compile(
    r"(?<!\d)(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|"
    r"Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)"
    r",?\s+(\d{4})\b",
    re.IGNORECASE,
)

TIME_RE = re.compile(r"\b\d{1,2}:\d{2}\s*(?:AM|PM)\b", re.IGNORECASE)
UPI_ID_RE = re.compile(r"UPI\s+Transaction\s+ID\s*:\s*([A-Za-z0-9]+)", re.IGNORECASE)
BANK_LINE_RE = re.compile(r"(?:Paid\s+by|Paid\s+to|Debited\s+from|Credited\s+to)\s+([^\n₹]+)", re.IGNORECASE)

# Explicit currency prefix amount
EXPLICIT_AMOUNT_RE = re.compile(
    r"(?:₹|\u20b9|Rs\.?|INR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
    re.IGNORECASE,
)

# Period header on page 1 of Google Pay statement
GPAY_PERIOD_RE = re.compile(
    r"(\d{1,2}\s+[A-Za-z]+\s+\d{4})\s*[-–—]\s*(\d{1,2}\s+[A-Za-z]+\s+\d{4})",
    re.IGNORECASE,
)


def parse_flexible_date(raw: str) -> Optional[str]:
    """Parse common Indian statement date formats into YYYY-MM-DD."""
    s = (raw or "").strip()
    if not s:
        return None

    # Already ISO YYYY-MM-DD
    m_iso = re.match(r"^(\d{4})[-/](\d{1,2})[-/](\d{1,2})", s)
    if m_iso:
        y, mo, d = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
        try:
            return date(y, mo, d).isoformat()
        except ValueError:
            return None

    # DD MMM, YYYY or DD Month YYYY
    m_named = GPAY_DATE_RE.search(s)
    if m_named:
        d = int(m_named.group(1))
        mo = MONTH_MAP.get(m_named.group(2).lower())
        y = int(m_named.group(3))
        if mo:
            try:
                return date(y, mo, d).isoformat()
            except ValueError:
                return None

    # DD/MM/YYYY or DD-MM-YYYY or DD/MM/YY
    m_dmy = re.match(r"^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})", s)
    if m_dmy:
        d, mo, y = int(m_dmy.group(1)), int(m_dmy.group(2)), int(m_dmy.group(3))
        if y < 100:
            y += 2000
        # Handle MM/DD/YYYY if month > 12 isn't valid
        if mo > 12 and d <= 12:
            d, mo = mo, d
        try:
            return date(y, mo, d).isoformat()
        except ValueError:
            return None

    return None


def parse_amount_str(raw: str) -> Optional[float]:
    """Parse Indian formatted currency string like '₹23,424.35' or '1,600' into float."""
    if raw is None:
        return None
    cleaned = re.sub(r"[₹\u20b9,\s]|Rs\.?|INR", "", str(raw), flags=re.IGNORECASE).strip()
    # Handle trailing/leading minus or CR/DR tags
    cleaned = re.sub(r"(?:CR|DR)$", "", cleaned, flags=re.IGNORECASE).strip()
    if not cleaned:
        return None
    try:
        val = abs(float(cleaned))
        return round(val, 2) if val > 0 and math.isfinite(val) else None
    except ValueError:
        return None


# ---------------------------------------------------------------------------
# Indian Merchant & UPI Categorization
# ---------------------------------------------------------------------------
INDIAN_EXPENSE_MERCHANT_RULES: List[Tuple[str, Tuple[str, ...]]] = [
    (
        "Groceries",
        (
            r"\bblinkit\b", r"\bzepto\b", r"\binstamart\b", r"\bbigbasket\b", r"\bdmart\b",
            r"\bjiomart\b", r"\bsupermarket\b", r"\bgrocer", r"\bkirana\b", r"\bmart\b",
            r"\bvegetables?\b", r"\bfruits?\b", r"\bdairy\b", r"\bmilk\b",
        ),
    ),
    (
        "Food",
        (
            r"\bswiggy\b", r"\bzomato\b", r"\bpopeyes\b", r"\bkfc\b", r"\bmcdonald",
            r"\bdomino", r"\bpizza\b", r"\bburger\b", r"\bbakery\b", r"\bmess\b",
            r"\bbriyani\b", r"\bbiryani\b", r"\btiffin\b", r"\btea\b", r"\bchai\b",
            r"\bcafe\b", r"\bcafeteria\b", r"\bcoffee\b", r"\bstarbucks\b",
            r"\bcool\s*bar\b", r"\bchat\b", r"\bchaat\b", r"\bchaap\b", r"\bcatering\b",
            r"\bchocolate\b", r"\bfood\b", r"\brestaurant\b", r"\bhotel\b", r"\bkitchen\b",
            r"\bsweets?\b", r"\bspices\b", r"\bjuice\b", r"\bice\s*cream\b", r"\bmint\s*lemon\b",
            r"\bhot\s*n\s*cool\b", r"\bdinner\b", r"\blunch\b", r"\bbreakfast\b", r"\bsnacks?\b",
        ),
    ),
    (
        "Transportation",
        (
            r"\btransport\b", r"\btransportation\b", r"\broppen\b", r"\brapido\b",
            r"\buber\b", r"\bola\b", r"\bmetro\b", r"\bmtc\b", r"\btnstc\b", r"\bbmtc\b",
            r"\bpetrol\b", r"\bdiesel\b", r"\bfuel\b", r"\bpetroleum\b", r"\bindian\s*oil\b",
            r"\bbpcl\b", r"\bhpcl\b", r"\bfastag\b", r"\btoll\b", r"\bparking\b",
            r"\bauto\b", r"\bcab\b", r"\bbus\b",
        ),
    ),
    (
        "Travel",
        (
            r"\birctc\b", r"\bindigo\b", r"\bmakemytrip\b", r"\bredbus\b", r"\bgoibibo\b",
            r"\bairbnb\b", r"\bflight\b", r"\bairlines?\b", r"\btrain\b", r"\bcleartrip\b",
            r"\boyo\b", r"\bexpedia\b",
        ),
    ),
    (
        "Entertainment",
        (
            r"\bmovies?\b", r"\bcinema\b", r"\bpvr\b", r"\binox\b", r"\bbookmyshow\b",
            r"\bnetflix\b", r"\bspotify\b", r"\bhotstar\b", r"\bprime\s*video\b",
            r"\bapple\s*media\b", r"\bgoogle\s*play\b", r"\bplaystation\b", r"\bsteam\b",
            r"\bconcert\b", r"\bgaming\b", r"\byoutube\b",
        ),
    ),
    (
        "Shopping",
        (
            r"\bmeesho\b", r"\bflipkart\b", r"\bamazon\b", r"\bmyntra\b", r"\bajio\b",
            r"\bnykaa\b", r"\bcroma\b", r"\bdecathlon\b", r"\bclothing\b", r"\bwear\b",
            r"\bfashion\b", r"\bapparel\b", r"\bshoes?\b", r"\bfootwear\b", r"\bmall\b",
            r"\bsalon\b", r"\bspa\b", r"\bbridal\b", r"\bcheap\s*&\s*best\b", r"\bgarments?\b",
            r"\btextiles?\b", r"\belectronics?\b", r"\bstore\b",
        ),
    ),
    (
        "Healthcare",
        (
            r"\bmedicals?\b", r"\bjanaushadi\b", r"\bpharmacy\b", r"\bpharmeasy\b",
            r"\bapollo\b", r"\bhospital\b", r"\bclinic\b", r"\bdoctor\b", r"\b1mg\b",
            r"\bpracto\b", r"\bpathlab", r"\bdiagnostic", r"\bhealth\b", r"\bmedicine\b",
            r"\bdental\b(?!.*hostel)",
        ),
    ),
    (
        "Utilities",
        (
            r"\bvodafone\b", r"\bvi\s+prepaid\b", r"\bairtel\b", r"\bjio\b", r"\bjiofiber\b",
            r"\bbsnl\b", r"\belectricity\b", r"\bbescom\b", r"\btangedco\b", r"\bbroadband\b",
            r"\bwifi\b", r"\bpostpaid\b", r"\bprepaid\b", r"\brecharge\b", r"\bgas\b",
            r"\bwater\s*systems?\b", r"\bwater\s*bill\b", r"\bpower\s*bill\b", r"\bbill\b",
        ),
    ),
    (
        "Housing",
        (
            r"\bhostel\b", r"\brent\b", r"\bnobroker\b", r"\bsociety\b", r"\bmaintenance\b",
            r"\bapartment\b", r"\bhome\s*loan\b", r"\bhousing\b", r"\blandlord\b", r"\bpg\b",
        ),
    ),
    (
        "Education",
        (
            r"\bsaveetha\b", r"\bcollege\b", r"\bschool\b", r"\buniversity\b", r"\btuition\b",
            r"\bcoursera\b", r"\budemy\b", r"\bexam\b", r"\bcoaching\b", r"\bbooks?\b",
            r"\bcourse\b", r"\bacademy\b", r"\bstationery\b",
        ),
    ),
    (
        "Investments",
        (
            r"\bangel\s*one\b", r"\bzerodha\b", r"\bgroww\b", r"\bupstox\b", r"\bkuvera\b",
            r"\bmutual\s*fund\b", r"\bsip\b", r"\belss\b", r"\bppf\b", r"\bnps\b",
            r"\bcoin\b", r"\bstock", r"\bsgb\b", r"\bfixed\s*deposit\b",
        ),
    ),
]

INDIAN_INCOME_RULES: List[Tuple[str, Tuple[str, ...]]] = [
    ("Salary", (r"\bsalary\b", r"\bpayroll\b", r"\bstipend\b", r"\bbonus\b")),
    ("Dividends", (r"\bdividend\b", r"\binterest\b")),
    ("Freelance", (r"\bfreelance\b", r"\binvoice\b", r"\bconsult")),
    ("Investments", (r"\bredemption\b", r"\bmaturity\b", r"\bzerodha\b", r"\bgroww\b", r"\bangel\s*one\b")),
    ("Business", (r"\bsettlement\b", r"\bmerchant\b", r"\bsales\b")),
]


def categorize_statement_transaction(
    description: str,
    tx_type: str,
    user_corrections: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[str, float]:
    """Assign a clean category from EXPENSE_CATEGORIES / INCOME_CATEGORIES."""
    clean = re.sub(r"^(?:paid\s+to|received\s+from|sent\s+to|payment\s+to)\s+", "", description, flags=re.IGNORECASE).strip()
    norm_lower = re.sub(r"[^a-z0-9&\s]", " ", clean.lower())
    norm_lower = re.sub(r"\s+", " ", norm_lower).strip()

    if tx_type == "income":
        for cat, patterns in INDIAN_INCOME_RULES:
            if any(re.search(p, norm_lower) for p in patterns):
                return cat, 0.90
        return "Other Income", 0.75

    # Expense: check user feedback overrides first if provided
    if user_corrections:
        for corr in user_corrections:
            cdesc = re.sub(r"[^a-z0-9\s]", " ", str(corr.get("description") or "").lower()).strip()
            ccat = str(corr.get("corrected_category") or "").strip()
            if cdesc and norm_lower and (cdesc == norm_lower or cdesc in norm_lower):
                return ccat, 0.99

    # Check high-precision Indian merchant rules
    for cat, patterns in INDIAN_EXPENSE_MERCHANT_RULES:
        if any(re.search(p, norm_lower) for p in patterns):
            return cat, 0.92

    # Fall back to Scikit-learn TF-IDF + LogisticRegression classifier if confident
    try:
        pred = classify_transaction(description=clean, user_corrections=user_corrections)
        conf = float(pred.get("confidence") or 0.0)
        cat_key = str(pred.get("category") or "")
        if conf >= 0.45 and cat_key != "income":
            return CATEGORY_DISPLAY_MAP.get(cat_key, pred.get("display_category") or "Other"), round(conf, 4)
    except Exception:
        pass

    # Person-to-person UPI transfer or unknown small vendor
    return "Other", 0.50


# ---------------------------------------------------------------------------
# Google Pay Statement PDF Parser
# ---------------------------------------------------------------------------
def _extract_gpay_header_metadata(full_text: str) -> Dict[str, Any]:
    meta: Dict[str, Any] = {
        "source_format": "google_pay_pdf",
        "statement_period": None,
        "reported_sent": None,
        "reported_received": None,
    }
    head = full_text[:2500]
    m_period = GPAY_PERIOD_RE.search(head)
    if m_period:
        meta["statement_period"] = f"{m_period.group(1)} - {m_period.group(2)}"

    m_sent = re.search(r"\bSent\b\s*(?:₹|\u20b9|Rs\.?|INR)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", head, re.IGNORECASE)
    if m_sent:
        meta["reported_sent"] = parse_amount_str(m_sent.group(1))

    m_recv = re.search(r"\bReceived\b\s*(?:₹|\u20b9|Rs\.?|INR)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)", head, re.IGNORECASE)
    if m_recv:
        meta["reported_received"] = parse_amount_str(m_recv.group(1))

    return meta


def _clean_page_boilerplate(text: str) -> str:
    """Strip repeating Google Pay page headers & footers without discarding rows regardless of stream order."""
    cleaned = text
    boilerplate_patterns = [
        r"Transaction\s+statement\s+period\s*\n?\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}\s*[-–—]\s*\d{1,2}\s+[A-Za-z]+\s+\d{4}",
        r"Date\s*&\s*time\s*Transaction\s*details\s*Amount",
        r"Note:\s*This\s+statement\s+reflects\s+payments\s+made\s+by\s+you.*?in\s+this\s+statement\.?",
        r"Powered\s+by\s*UPI",
        r"Page\s+\d+\s+of\s+\d+",
        r"Transaction\s+statement\s*\n?\s*\d{8,14}\s*,\s*\S+@\S+",
        r"Transaction\s+statement",
        r"Google\s+Pay",
    ]
    for pat in boilerplate_patterns:
        cleaned = re.sub(pat, "\n", cleaned, flags=re.IGNORECASE | re.DOTALL)
    return cleaned


def _extract_amount_from_gpay_block(block: str) -> Optional[float]:
    """Extract the transaction rupee amount from a single GPay block cleanly."""
    # 1. Explicit rupee/currency marker anywhere in block
    explicit_matches = EXPLICIT_AMOUNT_RE.findall(block)
    if explicit_matches:
        val = parse_amount_str(explicit_matches[-1])
        if val is not None:
            return val

    # 2. Fallback when PDF font strips or substitutes the ₹ glyph:
    # Remove known non-amount numbers (date, time, UPI ID, bank account last-4 digits)
    scrubbed = GPAY_DATE_RE.sub(" ", block)
    scrubbed = TIME_RE.sub(" ", scrubbed)
    scrubbed = UPI_ID_RE.sub(" ", scrubbed)
    scrubbed = re.sub(
        r"(?:Paid\s+by|Paid\s+to)\s+[A-Za-z0-9\s&.-]+?\b\d{4}\b",
        " ",
        scrubbed,
        flags=re.IGNORECASE,
    )

    # Look from the end of the block for a standalone currency-like number
    candidates = re.findall(r"(?<!\d)(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d{1,7}(?:\.\d{1,2})?)(?!\d)", scrubbed)
    for token in reversed(candidates):
        val = parse_amount_str(token)
        if val is not None and val < 10_000_000:
            return val
    return None


def parse_gpay_text(
    full_text: str,
    user_corrections: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """Parse Google Pay statement text (standard or layout extraction)."""
    meta = _extract_gpay_header_metadata(full_text)
    body = _clean_page_boilerplate(full_text)

    # Split into blocks starting at each date token ("01 Sep, 2026")
    matches = list(GPAY_DATE_RE.finditer(body))
    transactions: List[Dict[str, Any]] = []
    self_transfers: List[Dict[str, Any]] = []

    for idx, m in enumerate(matches):
        start = m.start()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(body)
        block = body[start:end].strip()

        iso_date = parse_flexible_date(m.group(0))
        if not iso_date:
            continue

        # Identify transaction direction & merchant/counterparty.
        # Check Self transfer & Received from FIRST so the bank line ("Paid to Bank of Baroda 5794")
        # can never shadow a Received transaction regardless of PDF text stream order.
        action_match = (
            re.search(r"\b(Self\s+transfer\s+(?:to|from))\s+([^\n]+)", block, re.IGNORECASE)
            or re.search(r"\b(Received\s+from|Refund\s+from)\s+([^\n]+)", block, re.IGNORECASE)
            or re.search(r"\b(Paid\s+to|Sent\s+to)\s+([^\n]+)", block, re.IGNORECASE)
        )
        if not action_match:
            continue

        action_raw = action_match.group(1).strip().lower()
        counterparty_line = action_match.group(2).strip()
        # In layout extraction mode, the amount may sit at the right end of the counterparty line
        counterparty = re.sub(
            r"\s+(?:₹|\u20b9|Rs\.?|INR)?\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?\s*$",
            "",
            counterparty_line,
            flags=re.IGNORECASE,
        ).strip()
        counterparty = re.sub(r"\s{2,}", " ", counterparty).strip()
        if not counterparty:
            counterparty = "UPI Transaction"

        amount = _extract_amount_from_gpay_block(block)
        if amount is None or amount <= 0:
            continue

        upi_m = UPI_ID_RE.search(block)
        upi_id = upi_m.group(1) if upi_m else ""

        # Match bank info ONLY after the UPI Transaction ID line (or specifically "Paid by ...")
        # so "Paid to <Merchant>" is never mistaken for the bank name.
        bank_search_region = block[upi_m.end():] if upi_m else block
        bank_m = (
            re.search(r"(?:Paid\s+by|Debited\s+from|Credited\s+to)\s+([^\n₹]+)", bank_search_region, re.IGNORECASE)
            or re.search(r"Paid\s+to\s+([^\n₹]+?\b\d{4}\b)", bank_search_region, re.IGNORECASE)
        )
        bank_info = bank_m.group(1).strip() if bank_m else ""
        bank_info = re.sub(
            r"\s*(?:₹|\u20b9|Rs\.?|INR)\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?.*$",
            "",
            bank_info,
            flags=re.IGNORECASE,
        ).strip()

        if action_raw.startswith("self transfer"):
            self_transfers.append(
                {
                    "date": iso_date,
                    "description": f"Self transfer to {counterparty}",
                    "amount": amount,
                    "upi_id": upi_id,
                }
            )
            continue

        if action_raw.startswith("received") or action_raw.startswith("refund"):
            tx_type = "income"
            description = f"Received from {counterparty}"
        else:
            tx_type = "expense"
            description = f"Paid to {counterparty}"

        category, confidence = categorize_statement_transaction(
            description=description,
            tx_type=tx_type,
            user_corrections=user_corrections,
        )

        notes_parts = []
        if upi_id:
            notes_parts.append(f"UPI ID: {upi_id}")
        if bank_info:
            notes_parts.append(bank_info)

        transactions.append(
            {
                "type": tx_type,
                "amount": amount,
                "category": category,
                "predicted_category": category,
                "confidence": confidence,
                "description": description,
                "title": counterparty,
                "merchant": counterparty,
                "date": iso_date,
                "payment_method": "UPI",
                "notes": " · ".join(notes_parts),
            }
        )

    meta["self_transfers_skipped"] = len(self_transfers)
    meta["self_transfers_total"] = round(sum(s["amount"] for s in self_transfers), 2)
    return transactions, meta


# ---------------------------------------------------------------------------
# Generic Indian Bank / UPI Statement PDF Fallback Parser
# ---------------------------------------------------------------------------
GENERIC_DATE_LINE_RE = re.compile(
    r"(\d{4}-\d{2}-\d{2}|\d{1,2}[-/]\d{1,2}[-/]\d{2,4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*,?\s+\d{2,4})",
    re.IGNORECASE,
)


def parse_generic_pdf_text(
    full_text: str,
    user_corrections: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """Fallback parser for PhonePe / Paytm / Bank PDF statements."""
    lines = [ln.strip() for ln in full_text.splitlines() if ln.strip()]
    transactions: List[Dict[str, Any]] = []

    for line in lines:
        m_date = GENERIC_DATE_LINE_RE.search(line)
        if not m_date:
            continue
        iso_date = parse_flexible_date(m_date.group(1))
        if not iso_date:
            continue

        # Must contain an amount
        amt_matches = EXPLICIT_AMOUNT_RE.findall(line)
        if not amt_matches:
            # Try trailing numeric amounts like 1,250.00
            amt_matches = re.findall(r"(?<!\d)(\d{1,3}(?:,\d{2,3})*\.\d{2}|\d+\.\d{2})(?!\d)", line)
        if not amt_matches:
            continue

        amount = parse_amount_str(amt_matches[0])
        if not amount or amount <= 0:
            continue

        lower = line.lower()
        if any(k in lower for k in ("self transfer", "opening balance", "closing balance", "statement period")):
            continue

        is_income = bool(re.search(r"\b(credit|cr|received|deposit|refund|cashback|salary)\b|\+", lower))
        is_expense = bool(re.search(r"\b(debit|dr|paid|sent|withdrawal|purchase|spent)\b", lower))
        tx_type = "income" if (is_income and not is_expense) else "expense"

        desc = line[m_date.end():].strip()
        desc = re.sub(r"(?:₹|\u20b9|Rs\.?|INR)\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?", "", desc, flags=re.IGNORECASE)
        desc = re.sub(r"\b(?:CR|DR|Credit|Debit)\b", "", desc, flags=re.IGNORECASE)
        desc = re.sub(r"\s{2,}", " ", desc).strip(" -|:\t")
        if not desc or len(desc) < 2:
            desc = "Bank Statement Entry"

        category, confidence = categorize_statement_transaction(
            description=desc,
            tx_type=tx_type,
            user_corrections=user_corrections,
        )
        transactions.append(
            {
                "type": tx_type,
                "amount": amount,
                "category": category,
                "predicted_category": category,
                "confidence": confidence,
                "description": desc[:200],
                "title": desc[:120],
                "merchant": desc[:120],
                "date": iso_date,
                "payment_method": "UPI" if "upi" in lower else "Bank Transfer",
                "notes": "Imported from statement PDF",
            }
        )

    return transactions, {
        "source_format": "generic_statement_pdf",
        "statement_period": None,
        "reported_sent": None,
        "reported_received": None,
        "self_transfers_skipped": 0,
        "self_transfers_total": 0.0,
    }


# ---------------------------------------------------------------------------
# Flexible CSV Parser (supports GPay/Bank/FinOracle CSV exports too)
# ---------------------------------------------------------------------------
def parse_csv_bytes(
    raw_bytes: bytes,
    user_corrections: Optional[List[Dict[str, Any]]] = None,
) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """Parse flexible CSV statements (Debit/Credit, Type/Amount, Paid to/Received from, etc.)."""
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(text))
    transactions: List[Dict[str, Any]] = []
    self_transfers = 0

    for raw_row in reader:
        # Normalize keys
        row = {str(k or "").strip().lower(): str(v or "").strip() for k, v in raw_row.items()}

        raw_date = (
            row.get("date")
            or row.get("transaction date")
            or row.get("txn date")
            or row.get("date & time")
            or row.get("value date")
            or row.get("timestamp")
            or ""
        )
        iso_date = parse_flexible_date(raw_date) or date.today().isoformat()

        desc = (
            row.get("description")
            or row.get("transaction details")
            or row.get("narration")
            or row.get("particulars")
            or row.get("merchant")
            or row.get("title")
            or row.get("remarks")
            or row.get("name")
            or ""
        )
        if "self transfer" in desc.lower():
            self_transfers += 1
            continue

        # Determine type & amount across diverse CSV schemas
        raw_type = (row.get("type") or row.get("dr/cr") or row.get("cr/dr") or row.get("transaction type") or "").lower()
        debit_val = parse_amount_str(
            row.get("debit") or row.get("withdrawal") or row.get("withdrawal amt.") or row.get("sent") or row.get("outflow") or ""
        )
        credit_val = parse_amount_str(
            row.get("credit") or row.get("deposit") or row.get("deposit amt.") or row.get("received") or row.get("inflow") or ""
        )
        amount_raw = row.get("amount") or row.get("transaction amount") or row.get("value") or ""

        tx_type: Optional[str] = None
        amount: Optional[float] = None

        if debit_val and not credit_val:
            tx_type = "expense"
            amount = debit_val
        elif credit_val and not debit_val:
            tx_type = "income"
            amount = credit_val
        else:
            # Single amount column
            is_negative = amount_raw.strip().startswith("-")
            amount = parse_amount_str(amount_raw)
            if raw_type in ("income", "credit", "cr", "received", "deposit", "inflow"):
                tx_type = "income"
            elif raw_type in ("expense", "debit", "dr", "paid", "sent", "withdrawal", "outflow"):
                tx_type = "expense"
            elif is_negative:
                tx_type = "expense"
            elif re.search(r"\b(received\s+from|credit|refund|salary|deposit)\b", desc, re.IGNORECASE):
                tx_type = "income"
            else:
                tx_type = "expense"

        if not amount or amount <= 0 or not tx_type:
            continue

        if not desc:
            desc = "Imported Transaction"

        raw_cat = (row.get("category") or "").strip()
        if raw_cat:
            category = raw_cat
            confidence = 1.0
        else:
            category, confidence = categorize_statement_transaction(
                description=desc,
                tx_type=tx_type,
                user_corrections=user_corrections,
            )

        payment_method = row.get("payment method") or row.get("payment_method") or row.get("mode") or "UPI"
        transactions.append(
            {
                "type": tx_type,
                "amount": amount,
                "category": category,
                "predicted_category": category,
                "confidence": confidence,
                "description": desc[:250],
                "title": desc[:120],
                "merchant": desc[:120],
                "date": iso_date,
                "payment_method": payment_method,
                "notes": "Imported from CSV statement",
            }
        )

    return transactions, {
        "source_format": "csv_statement",
        "statement_period": None,
        "reported_sent": None,
        "reported_received": None,
        "self_transfers_skipped": self_transfers,
        "self_transfers_total": 0.0,
    }


# ---------------------------------------------------------------------------
# Summary & Recommended Monthly Budget Engine
# ---------------------------------------------------------------------------
DISCRETIONARY_CATEGORIES = {"Food", "Entertainment", "Shopping", "Travel", "Other"}


def _round_budget_cap(value: float) -> float:
    if value <= 0:
        return 0.0
    if value < 250:
        return float(math.ceil(value / 50.0) * 50)
    if value < 2000:
        return float(round(value / 50.0) * 50)
    return float(round(value / 100.0) * 100)


def build_statement_analysis(
    transactions: List[Dict[str, Any]],
    meta: Dict[str, Any],
) -> Dict[str, Any]:
    """Compute exact statement totals, category breakdown, monthly trend, and recommended budget."""
    total_income = round(sum(t["amount"] for t in transactions if t["type"] == "income"), 2)
    total_expenses = round(sum(t["amount"] for t in transactions if t["type"] == "expense"), 2)
    net_balance = round(total_income - total_expenses, 2)
    savings_rate = round((net_balance / total_income) * 100.0, 2) if total_income > 0 else 0.0

    income_count = sum(1 for t in transactions if t["type"] == "income")
    expense_count = sum(1 for t in transactions if t["type"] == "expense")

    dates = sorted(t["date"] for t in transactions if t.get("date"))
    min_date = dates[0] if dates else date.today().isoformat()
    max_date = dates[-1] if dates else date.today().isoformat()

    distinct_months = sorted({d[:7] for d in dates if len(d) >= 7})
    months_covered = max(1, len(distinct_months))
    latest_month = distinct_months[-1] if distinct_months else date.today().strftime("%Y-%m")

    # Monthly breakdown
    monthly_map: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"income": 0.0, "expenses": 0.0, "count": 0}
    )
    for t in transactions:
        m = t["date"][:7]
        monthly_map[m]["count"] += 1
        if t["type"] == "income":
            monthly_map[m]["income"] += t["amount"]
        else:
            monthly_map[m]["expenses"] += t["amount"]

    monthly_breakdown = []
    for m in sorted(monthly_map.keys()):
        inc = round(monthly_map[m]["income"], 2)
        exp = round(monthly_map[m]["expenses"], 2)
        monthly_breakdown.append(
            {
                "month": m,
                "income": inc,
                "expenses": exp,
                "net": round(inc - exp, 2),
                "transaction_count": monthly_map[m]["count"],
            }
        )

    # Category breakdown for expenses
    cat_totals: Dict[str, float] = defaultdict(float)
    cat_counts: Dict[str, int] = defaultdict(int)
    for t in transactions:
        if t["type"] == "expense":
            cat_totals[t["category"]] += t["amount"]
            cat_counts[t["category"]] += 1

    category_breakdown = []
    for cat, amt in sorted(cat_totals.items(), key=lambda kv: kv[1], reverse=True):
        share = round((amt / total_expenses) * 100.0, 2) if total_expenses > 0 else 0.0
        category_breakdown.append(
            {
                "category": cat,
                "total_spent": round(amt, 2),
                "avg_monthly_spent": round(amt / months_covered, 2),
                "percentage": share,
                "transaction_count": cat_counts[cat],
            }
        )

    # Recommended monthly budget
    avg_monthly_income = round(total_income / months_covered, 2)
    avg_monthly_expenses = round(total_expenses / months_covered, 2)
    needs_trim = (avg_monthly_income > 0 and avg_monthly_expenses > avg_monthly_income * 0.85) or (
        avg_monthly_income == 0 and avg_monthly_expenses > 0
    )

    budget_categories = []
    for item in category_breakdown:
        avg_m = item["avg_monthly_spent"]
        if avg_m <= 0:
            continue
        factor = 0.90 if (needs_trim and item["category"] in DISCRETIONARY_CATEGORIES) else 1.0
        suggested_cap = _round_budget_cap(avg_m * factor)
        if suggested_cap <= 0:
            suggested_cap = round(avg_m, 2)
        budget_categories.append(
            {
                "category": item["category"],
                "avg_monthly_spent": avg_m,
                "total_spent": item["total_spent"],
                "limit_amount": suggested_cap,
                "share_percent": item["percentage"],
            }
        )

    recommended_total_limit = round(sum(c["limit_amount"] for c in budget_categories), 2)
    projected_savings = round(max(0.0, avg_monthly_income - recommended_total_limit), 2)
    potential_savings_vs_avg = round(max(0.0, avg_monthly_expenses - recommended_total_limit), 2)

    try:
        month_label = datetime.strptime(latest_month + "-01", "%Y-%m-%d").strftime("%b %Y")
    except ValueError:
        month_label = latest_month

    recommended_budget = {
        "name": f"Statement Budget - {month_label}",
        "month": latest_month,
        "planned_income": avg_monthly_income,
        "total_limit": recommended_total_limit,
        "avg_monthly_expenses": avg_monthly_expenses,
        "projected_monthly_savings": projected_savings,
        "potential_monthly_reduction": potential_savings_vs_avg,
        "categories": budget_categories,
    }

    period_str = meta.get("statement_period") or f"{min_date} to {max_date}"

    return {
        "source_format": meta.get("source_format", "statement_pdf"),
        "statement_period": period_str,
        "start_date": min_date,
        "end_date": max_date,
        "months_covered": months_covered,
        "distinct_months": distinct_months,
        "summary": {
            "total_income": total_income,
            "total_expenses": total_expenses,
            "net_balance": net_balance,
            "savings_rate": savings_rate,
            "avg_monthly_income": avg_monthly_income,
            "avg_monthly_expenses": avg_monthly_expenses,
            "transaction_count": len(transactions),
            "income_count": income_count,
            "expense_count": expense_count,
            "self_transfers_skipped": int(meta.get("self_transfers_skipped") or 0),
            "self_transfers_total": float(meta.get("self_transfers_total") or 0.0),
            "reported_sent": meta.get("reported_sent"),
            "reported_received": meta.get("reported_received"),
        },
        "category_breakdown": category_breakdown,
        "monthly_breakdown": monthly_breakdown,
        "recommended_budget": recommended_budget,
        "transactions": transactions,
    }


def parse_statement_file(
    file_bytes: bytes,
    filename: str,
    password: Optional[str] = None,
    user_corrections: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Entrypoint: parse a Statement PDF (Google Pay / UPI / Bank) or CSV into transactions + budget."""
    lower_name = (filename or "").lower()
    is_pdf = lower_name.endswith(".pdf") or file_bytes[:5] == b"%PDF-"

    if is_pdf:
        try:
            reader = PdfReader(io.BytesIO(file_bytes))
        except Exception as exc:
            raise ValueError(f"Could not open PDF file: {exc}") from exc

        if reader.is_encrypted:
            if password:
                dec = reader.decrypt(password)
                if not dec:
                    raise ValueError("Incorrect PDF password. Please check the password and try again.")
            else:
                # Try empty password first (some bank PDFs have owner-only encryption)
                if not reader.decrypt(""):
                    raise ValueError("This PDF statement is password-protected. Please unlock it or provide the password.")

        # Extract text in standard mode
        standard_pages = [(page.extract_text() or "") for page in reader.pages]
        standard_text = "\n".join(standard_pages)

        transactions, meta = parse_gpay_text(standard_text, user_corrections=user_corrections)

        # If standard mode extracted too few entries, try layout extraction mode
        if len(transactions) == 0:
            try:
                layout_pages = [(page.extract_text(extraction_mode="layout") or "") for page in reader.pages]
                layout_text = "\n".join(layout_pages)
                transactions, meta = parse_gpay_text(layout_text, user_corrections=user_corrections)
            except Exception:
                layout_text = standard_text
        else:
            layout_text = standard_text

        # If still 0, try generic Indian bank / UPI PDF parser
        if len(transactions) == 0:
            transactions, meta = parse_generic_pdf_text(standard_text, user_corrections=user_corrections)
            if len(transactions) == 0 and layout_text != standard_text:
                transactions, meta = parse_generic_pdf_text(layout_text, user_corrections=user_corrections)

        if len(transactions) == 0:
            raise ValueError(
                "No transactions could be extracted from this PDF. Please upload a Google Pay or bank transaction statement PDF with selectable text."
            )

        return build_statement_analysis(transactions, meta)

    # Otherwise treat as CSV
    transactions, meta = parse_csv_bytes(file_bytes, user_corrections=user_corrections)
    if len(transactions) == 0:
        raise ValueError(
            "No valid transactions were found in this file. Please upload a Google Pay statement PDF or a transaction CSV with Date, Description, and Amount columns."
        )
    return build_statement_analysis(transactions, meta)
