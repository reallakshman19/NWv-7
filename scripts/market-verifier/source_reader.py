"""Independent, local-only readers for explicitly identified market source profiles."""

import csv
import hashlib
import io
import os
import re
import stat
import zipfile
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from pathlib import Path


MAX_SOURCE_BYTES = 16 * 1024 * 1024
SHA = re.compile(r"[a-f0-9]{64}\Z")
ISIN = re.compile(r"[A-Z]{2}[A-Z0-9]{9}[0-9]\Z")
DECIMAL = re.compile(r"[0-9]{1,30}(?:\.[0-9]{1,30})?\Z")
EOD_NAME = re.compile(r"BhavCopy_(NSE|BSE)_CM_0_0_0_(\d{8})_F_0000\.csv", re.I)
MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split()
EOD_VALUES = {"open": "OpnPric", "high": "HghPric", "low": "LwPric", "close": "ClsPric",
              "previousClose": "PrvsClsgPric", "volume": "TtlTradgVol"}


class VerificationError(Exception):
    """Use fixed diagnostic codes. Do not include user paths, cells, or references."""


def require(condition, code):
    if not condition:
        raise VerificationError(code)


def digest(data):
    return hashlib.sha256(data).hexdigest()


def fingerprint_claim(data, claim):
    require(isinstance(claim, dict) and type(claim.get("bytes")) is int and
            isinstance(claim.get("sha256"), str) and SHA.fullmatch(claim["sha256"]), "RECEIPT_FINGERPRINT_REQUIRED")
    return len(data) == claim["bytes"] and digest(data) == claim["sha256"]


def ordinary_path(path):
    entry = path.lstat()
    reparse = getattr(entry, "st_file_attributes", 0) & getattr(stat, "FILE_ATTRIBUTE_REPARSE_POINT", 0)
    require(not (stat.S_ISLNK(entry.st_mode) or reparse), "PATH_OUTSIDE_AUTHORIZED_SCOPE")
    return entry


def local_volume(path):
    drive = path.drive
    require(not drive.startswith(("\\\\", "//")), "REMOTE_PATH_NOT_AUTHORIZED")
    if os.name == "nt":
        import ctypes

        require(ctypes.windll.kernel32.GetDriveTypeW(str(path.anchor)) in {2, 3, 5, 6}, "REMOTE_PATH_NOT_AUTHORIZED")


def scoped_file(root_text, relative):
    require(isinstance(root_text, str) and isinstance(relative, str) and relative, "EXPLICIT_LOCAL_PATH_REQUIRED")
    root, subpath = Path(root_text), Path(relative)
    require(root.is_absolute() and ".." not in root.parts and not subpath.anchor and subpath.parts and
            all(part not in {"..", "."} and ":" not in part for part in subpath.parts), "PATH_OUTSIDE_AUTHORIZED_SCOPE")
    local_volume(root)
    for parent in reversed(root.parents):
        require(stat.S_ISDIR(ordinary_path(parent).st_mode), "PATH_OUTSIDE_AUTHORIZED_SCOPE")
    require(stat.S_ISDIR(ordinary_path(root).st_mode), "PATH_OUTSIDE_AUTHORIZED_SCOPE")
    cursor = root
    for component in subpath.parts[:-1]:
        cursor /= component
        require(stat.S_ISDIR(ordinary_path(cursor).st_mode), "PATH_OUTSIDE_AUTHORIZED_SCOPE")
    candidate = cursor / subpath.name
    require(stat.S_ISREG(ordinary_path(candidate).st_mode), "REGULAR_FILE_REQUIRED")
    require(candidate.resolve(strict=True).is_relative_to(root.resolve(strict=True)), "PATH_OUTSIDE_AUTHORIZED_SCOPE")
    return candidate


def read_scoped(root, relative, limit=MAX_SOURCE_BYTES):
    path = scoped_file(root, relative)
    before = ordinary_path(path)
    require(0 < before.st_size <= limit, "FILE_SIZE_OUTSIDE_PROFILE")
    flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    with os.fdopen(os.open(path, flags), "rb") as file:
        opened = os.fstat(file.fileno())
        require(stat.S_ISREG(opened.st_mode) and os.path.samestat(before, opened), "FILE_CHANGED_DURING_INSPECTION")
        data = file.read(limit + 1)
        after = os.fstat(file.fileno())
    scoped_file(root, relative)
    require(len(data) == opened.st_size == after.st_size and opened.st_mtime_ns == after.st_mtime_ns and
            os.path.samestat(after, ordinary_path(path)), "FILE_CHANGED_DURING_INSPECTION")
    return path, data


def decoded_report(name, original, entry):
    if name.lower().endswith(".zip"):
        require(entry["profile"] == "UDIFF_CM_FINAL", "CONTAINER_OUTSIDE_PROFILE")
        with zipfile.ZipFile(io.BytesIO(original)) as archive:
            members = archive.infolist()
            require(len(members) == 1, "ZIP_MEMBER_COUNT")
            member = members[0]
            mode = member.external_attr >> 16
            require(not member.is_dir() and not stat.S_ISLNK(mode) and not member.flag_bits & 1 and
                    member.compress_type in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED} and
                    0 < member.file_size <= MAX_SOURCE_BYTES and
                    EOD_NAME.fullmatch(member.filename) and member.filename.lower() == name[:-4].lower(), "ZIP_MEMBER_OUTSIDE_PROFILE")
            with archive.open(member) as file:
                decoded = file.read(MAX_SOURCE_BYTES + 1)
            require(len(decoded) == member.file_size, "DECODED_MEMBER_SIZE_MISMATCH")
            return member.filename, decoded
    require(not original.startswith(b"PK\x03\x04"), "CONTAINER_OUTSIDE_PROFILE")
    return name, original


def iso_day(text):
    require(isinstance(text, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", text), "INVALID_SOURCE_DATE")
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError as exc:
        raise VerificationError("INVALID_SOURCE_DATE") from exc


def nav_day(text):
    match = re.fullmatch(r"(\d{1,2})-([A-Za-z]{3})-(\d{4})", text)
    if match:
        day, month, year = match.groups()
        require(month.lower() in MONTHS, "INVALID_SOURCE_DATE")
        text = f"{year}-{MONTHS.index(month.lower()) + 1:02d}-{int(day):02d}"
    return iso_day(text)


def decimal_text(text):
    require(isinstance(text, str) and DECIMAL.fullmatch(text), "INVALID_DECIMAL_FIELD")
    return Decimal(text)


def canonical_decimal(value):
    fixed = format(value, "f")
    return fixed.rstrip("0").rstrip(".") if "." in fixed else fixed


def csv_entries(text):
    reader = csv.reader(io.StringIO(text, newline=""), strict=True)
    try:
        columns = next(reader, [])
        labels = [label.strip().casefold() for label in columns]
        require(labels and all(labels) and len(labels) == len(set(labels)), "SCHEMA_HEADER_MISMATCH")
        yield labels
        while True:
            ordinal = reader.line_num + 1
            row = next(reader, None)
            if row is None:
                break
            if not any(value.strip() for value in row):
                continue
            require(len(row) == len(labels), "SCHEMA_ROW_WIDTH_MISMATCH")
            yield ordinal, dict(zip(labels, (value.strip() for value in row)))
    except csv.Error as exc:
        raise VerificationError("MALFORMED_CSV") from exc


@dataclass(frozen=True)
class Observation:
    ordinal: int
    day: str
    identity: dict
    values: dict
    lexical: dict


def eod_rows(text, entry):
    rows = csv_entries(text)
    fields = {"TradDt", "BizDt", "Sgmt", "Src", "FinInstrmTp", "FinInstrmId", "ISIN", "TckrSymb", "SctySrs", "FinInstrmNm"}
    require({name.casefold() for name in fields | set(EOD_VALUES.values())} <= set(next(rows)), "SCHEMA_HEADER_MISMATCH")
    for ordinal, row in rows:
        day, venue = row["traddt"], entry["provider"]
        require(day == entry["report_date"] and row["bizdt"] == day and row["src"] == venue and row["sgmt"] == "CM",
                "REPORT_DATE_OR_SCOPE_MISMATCH")
        series, security = row["sctysrs"], row["fininstrmid"]
        if row["fininstrmtp"] != "STK" or venue == "NSE" and series != "EQ":
            yield "excluded", None
            continue
        code, isin = security if venue == "BSE" else row["tckrsymb"], row["isin"]
        try:
            require(re.fullmatch(r"[A-Z0-9&._-]{1,24}", code) and re.fullmatch(r"\d+", security) and
                    ISIN.fullmatch(isin) and series and row["fininstrmnm"], "INVALID_LISTING_IDENTITY")
            lexical = {field: row[label.casefold()] for field, label in EOD_VALUES.items()}
            amounts = {field: decimal_text(value) if value else None for field, value in lexical.items() if field != "volume"}
            o, h, low, c = (amounts[x] for x in ("open", "high", "low", "close"))
            require(all(value is not None and value > 0 for value in (o, h, low, c)) and low <= min(o, c) <= max(o, c) <= h,
                    "OUTSIDE_POSITIVE_OHLC_PROFILE")
            require(amounts["previousClose"] is None or amounts["previousClose"] > 0, "INVALID_PREVIOUS_CLOSE")
            volume = lexical["volume"]
            require(not volume or re.fullmatch(r"\d{1,30}", volume), "INVALID_VOLUME")
            values = {field: canonical_decimal(value) if value is not None else None for field, value in amounts.items()}
            values["volume"] = str(int(volume)) if volume else None
        except VerificationError:
            yield "invalid", None
            continue
        identity = dict(venue=venue, code=code, series=series, security_id=security, isin=isin)
        yield "eligible", Observation(ordinal, day, identity, values, {**lexical, "name": row["fininstrmnm"], "ticker": row["tckrsymb"]})


def amfi_rows(text, entry):
    lines = iter(enumerate(text.splitlines(), 1))
    _, header = next(lines, (0, ""))
    labels = [re.sub(r"\s+", " ", cell.strip().casefold()) for cell in header.split(";")]
    primary = [label for label in labels if label.startswith("isin") and "growth" in label]
    reinvestment = [label for label in labels if label.startswith("isin") and "reinvestment" in label]
    require(labels[0] == "scheme code" and len(set(labels)) == len(labels) and len(primary) == len(reinvestment) == 1 and
            {"date", "scheme name", "net asset value"} <= set(labels), "SCHEMA_HEADER_MISMATCH")
    for ordinal, line in lines:
        if ";" not in line:
            continue
        fields = [value.strip() for value in line.split(";")]
        require(len(fields) == len(labels), "SCHEMA_ROW_WIDTH_MISMATCH")
        row = dict(zip(labels, fields))
        try:
            day = nav_day(row["date"])
            code = row["scheme code"]
            roles = [row[primary[0]], row[reinvestment[0]]]
            roles = [value if value.upper() not in {"", "-", "NA", "N/A"} else None for value in roles]
            amount = decimal_text(row["net asset value"])
            require(re.fullmatch(r"[0-9]{5,8}", code) and row["scheme name"] and
                    all(value is None or ISIN.fullmatch(value) for value in roles) and amount > 0 and day <= entry["report_date"],
                    "INVALID_NAV_OBSERVATION")
        except VerificationError:
            yield "invalid", None
            continue
        identity = dict(venue="AMFI", code=code, primary_isin=roles[0], reinvestment_isin=roles[1])
        if "plan" in row:
            identity["plan"] = row["plan"] or None
        if "option" in row:
            identity["option"] = row["option"] or None
        yield "eligible", Observation(ordinal, day, identity, {"nav": canonical_decimal(amount)}, {"nav": row["net asset value"], "name": row["scheme name"]})


def directory_rows(text, entry):
    rows = csv_entries(text)
    mapping = entry.get("columns")
    require(isinstance(mapping, dict) and {"code", "name", "isin"} <= mapping.keys() <= {"code", "name", "isin", "series"} and
            all(isinstance(label, str) for label in mapping.values()), "DIRECTORY_FIELD_MASTER_REQUIRED")
    labels = set(next(rows))
    columns = {field: label.strip().casefold() for field, label in mapping.items()}
    require(len(set(columns.values())) == len(columns) and set(columns.values()) <= labels, "SCHEMA_HEADER_MISMATCH")
    require(entry.get("directory_scope") in {"EQUITY", "ETF", "UNCLASSIFIED"}, "DIRECTORY_SCOPE_REQUIRED")
    day, venue = entry["report_date"], entry["provider"]
    for ordinal, row in rows:
        values = {field: row[label] for field, label in columns.items()}
        if not values["code"] or not values["name"] or not ISIN.fullmatch(values["isin"]):
            yield "invalid", None
            continue
        identity = dict(venue=venue, code=values["code"], isin=values["isin"], series=values.get("series") or None,
                        classification=entry["directory_scope"])
        yield "eligible", Observation(ordinal, day, identity, {}, {"name": values["name"]})


READERS = {"UDIFF_CM_FINAL": eod_rows, "AMFI_NAVALL": amfi_rows, "LISTING_DIRECTORY": directory_rows}


def read_profile(root, entry, selected_ordinals, benchmark_identity):
    path, original = read_scoped(root, entry["path"])
    require(fingerprint_claim(original, entry.get("original")), "ORIGINAL_FINGERPRINT_MISMATCH")
    member, decoded = decoded_report(path.name, original, entry)
    expected = entry.get("decoded")
    require(isinstance(expected, dict) and expected.get("member") == member and fingerprint_claim(decoded, expected),
            "DECODED_FINGERPRINT_MISMATCH")
    if entry["profile"] == "UDIFF_CM_FINAL":
        name = EOD_NAME.fullmatch(member)
        require(name and name[1].upper() == entry["provider"] and name[2] == entry["report_date"].replace("-", ""),
                "FINAL_REPORT_NAME_OR_DATE_MISMATCH")
    try:
        text = decoded.decode(entry["encoding"], errors="strict")
    except UnicodeError as exc:
        raise VerificationError("SOURCE_ENCODING_MISMATCH") from exc
    counts = dict(received=0, eligible=0, invalid=0, excluded=0, duplicates=0)
    selected, benchmark, seen = {}, [], {}
    for outcome, item in READERS[entry["profile"]](text, entry):
        counts["received"] += 1
        if item is not None:
            key = (item.day, tuple(item.identity.items()))
            if key in seen:
                require(seen[key] == (item.values, item.lexical), "CONFLICTING_OBSERVATIONS")
                outcome = "duplicates"
            else:
                seen[key] = (item.values, item.lexical)
                if item.ordinal in selected_ordinals:
                    selected[item.ordinal] = item
                if item.identity == benchmark_identity:
                    benchmark.append(item)
        counts[outcome] += 1
    require(counts["eligible"] > 0, "NO_ELIGIBLE_OBSERVATIONS")
    return path, counts, selected, benchmark
