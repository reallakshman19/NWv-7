"""Local verification and private preflight for the matched history benchmark."""

import argparse
import json
import os
import re
import sys
import zipfile
from datetime import datetime
from decimal import Decimal
from pathlib import Path

from source_reader import (EOD_VALUES, READERS, SHA, VerificationError, canonical_decimal, digest,
                           fingerprint_claim, iso_day, read_profile, read_scoped, require)


MAX_PACKET_BYTES = 2 * 1024 * 1024
OPAQUE_ID = re.compile(r"[A-Z][A-Z0-9_-]{0,39}\Z")
HISTORY_FIELDS = tuple(EOD_VALUES)


def json_object(items):
    result = dict(items)
    require(len(result) == len(items), "DUPLICATE_JSON_KEY")
    return result


def illegal_constant(_):
    raise VerificationError("NONFINITE_JSON_VALUE")


def decode_json(data):
    return json.loads(data.decode("utf-8-sig"), object_pairs_hook=json_object, parse_float=Decimal, parse_constant=illegal_constant)


def packed(data):
    return json.dumps(data, ensure_ascii=True, separators=(",", ":")).encode("ascii")


def ids(rows):
    require(isinstance(rows, list) and len(rows) <= 10000, "INVALID_PACKET_REGISTER")
    result = {}
    for row in rows:
        key = row.get("id") if isinstance(row, dict) else None
        require(isinstance(key, str) and OPAQUE_ID.fullmatch(key) and key not in result, "INVALID_OR_DUPLICATE_EVIDENCE_ID")
        result[key] = row
    return result


def reference(value):
    return isinstance(value, str) and bool(value.strip()) and len(value) <= 4000


def authorized(entry, operation):
    permission = entry.get("permissions")
    return isinstance(permission, dict) and permission.get(operation) is True and reference(permission.get("reference"))


def declared_input(entry, cutoff):
    profile, provider = entry.get("profile"), entry.get("provider")
    require(profile in READERS, "UNSUPPORTED_SOURCE_PROFILE")
    supported = {"UDIFF_CM_FINAL": {"NSE", "BSE"}, "AMFI_NAVALL": {"AMFI"}, "LISTING_DIRECTORY": {"NSE", "BSE"}}
    require(provider in supported[profile] and entry.get("encoding") in {"utf-8", "utf-8-sig"} and
            entry.get("timezone") == "Asia/Kolkata" and entry.get("currency") == "INR" and
            reference(entry.get("schema_reference")), "SOURCE_PROFILE_DOCUMENTATION_REQUIRED")
    require(iso_day(entry.get("report_date")) <= cutoff, "FUTURE_REPORT_DATE")
    custody = entry.get("custody")
    require(isinstance(custody, dict) and all(reference(custody.get(field)) for field in ("reference", "method", "acquired_at")) and
            custody.get("origin") in {"REPORTED", "REVIEWER_WITNESSED"} and
            custody.get("classification") in {"HELD_OUT", "DEVELOPMENT_REPLAY", "DESIGNED_CONTROL"}, "CUSTODY_RECORD_REQUIRED")
    try:
        acquired = datetime.fromisoformat(custody["acquired_at"])
        require(acquired.utcoffset() is not None, "CUSTODY_CLOCK_OFFSET_REQUIRED")
    except ValueError as exc:
        raise VerificationError("INVALID_CUSTODY_CLOCK") from exc


def check_file(root, entry, cutoff, selected=(), identity=None):
    result = {"id": entry["id"]}
    if entry.get("availability") == "NOT_RECEIVED" or not entry.get("path"):
        return dict(result, status="NOT_RECEIVED", reason="ORIGINAL_BYTES_ABSENT"), None
    if not authorized(entry, "inspect"):
        return dict(result, status="NOT_AUTHORIZED", reason="LOCAL_INSPECTION_PERMISSION_REQUIRED"), None
    try:
        declared_input(entry, cutoff)
        parsed = read_profile(root, entry, selected, identity)
    except FileNotFoundError:
        return dict(result, status="NOT_RECEIVED", reason="ORIGINAL_BYTES_ABSENT"), None
    except VerificationError as exc:
        code = str(exc)
        state = "NOT_AUTHORIZED" if code in {"PATH_OUTSIDE_AUTHORIZED_SCOPE", "REMOTE_PATH_NOT_AUTHORIZED"} else (
            "NOT_RUN" if code in {"UNSUPPORTED_SOURCE_PROFILE", "SOURCE_PROFILE_DOCUMENTATION_REQUIRED", "CUSTODY_RECORD_REQUIRED",
                                  "CUSTODY_CLOCK_OFFSET_REQUIRED", "INVALID_CUSTODY_CLOCK", "DIRECTORY_FIELD_MASTER_REQUIRED",
                                  "DIRECTORY_SCOPE_REQUIRED", "RECEIPT_FINGERPRINT_REQUIRED"} else "FAIL")
        return dict(result, status=state, reason=code), None
    except (OSError, TypeError, ValueError, KeyError, zipfile.BadZipFile, NotImplementedError):
        return dict(result, status="FAIL", reason="INPUT_COULD_NOT_BE_INSPECTED"), None
    _, counts, _, _ = parsed
    result.update(status="PASS", origin_declaration=entry["custody"]["origin"], classification=entry["custody"]["classification"])
    if authorized(entry, "share_aggregate"):
        result.update(provider=entry["provider"], profile=entry["profile"], report_date=entry["report_date"],
                      original={field: entry["original"][field] for field in ("bytes", "sha256")},
                      decoded={field: entry["decoded"][field] for field in ("bytes", "sha256")}, counts=counts)
    return result, parsed


def normalized_values(fields):
    if not isinstance(fields, dict):
        return None
    result = {}
    for name, value in fields.items():
        if value is None:
            result[name] = None
            continue
        if isinstance(value, bool) or not isinstance(value, (int, str, Decimal)) or len(str(value)) > 100:
            return None
        try:
            amount = Decimal(str(value))
        except ArithmeticError:
            return None
        if not amount.is_finite() or abs(amount.as_tuple().exponent) > 80:
            return None
        result[name] = canonical_decimal(amount)
    return result


def expected_receipt(entry, counts):
    return {"file": entry["id"], "provider": entry["provider"], "profile": entry["profile"], "report_date": entry["report_date"],
            "original_sha256": entry["original"]["sha256"], "decoded_sha256": entry["decoded"]["sha256"],
            "counts": counts, "currency": entry["currency"]}


def compare_case(case, entry, parsed, file_result, observed, observation_status):
    result = {"id": case["id"], "file": entry["id"], "status": "NOT_RUN", "reference": "NOT_RUN"}
    if parsed is None:
        return dict(result, reason=file_result["status"])
    _, counts, selected, _ = parsed
    if case["kind"] == "OBSERVATION":
        ordinal = case.get("ordinal")
        require(type(ordinal) is int and ordinal >= 2 and isinstance(case.get("identity"), dict), "EXACT_OBSERVATION_CASE_REQUIRED")
        item = selected.get(ordinal)
        if authorized(entry, "share_aggregate"):
            result["ordinal"] = ordinal
        if item is None or item.identity != case["identity"] or item.day != case.get("date"):
            return dict(result, status="FAIL", reason="SOURCE_ORDINAL_OR_IDENTITY_MISMATCH")
    result["reference"] = "DERIVED"
    if not authorized(entry, "local_compare"):
        return dict(result, reason="COMPARISON_PERMISSION_REQUIRED")
    if not isinstance(observed, dict):
        return dict(result, reason=observation_status)
    actual = observed.get(case["id"])
    if not isinstance(actual, dict):
        return dict(result, reason="APP_OBSERVATION_NOT_RECEIVED")
    expected_state = case.get("expected_state")
    require(expected_state is None or isinstance(expected_state, str) and OPAQUE_ID.fullmatch(expected_state), "INVALID_EXPECTED_APP_STATE")
    if case["kind"] == "RECEIPT":
        expected = expected_receipt(entry, counts)
        if expected_state is not None:
            expected["state"] = expected_state
        matches = actual == expected and all(type(number) is int for number in actual["counts"].values())
    else:
        matches = (actual.get("file") == entry["id"] and type(actual.get("ordinal")) is int and
                   actual["ordinal"] == item.ordinal and actual.get("identity") == item.identity and actual.get("date") == item.day and
                   actual.get("profile") == entry["profile"] and actual.get("currency") == entry["currency"] and
                   actual.get("original_sha256") == entry["original"]["sha256"] and
                   actual.get("decoded_sha256") == entry["decoded"]["sha256"] and normalized_values(actual.get("values")) == item.values)
        if case.get("compare_lexical") is True:
            matches = matches and actual.get("lexical") == item.lexical
        if expected_state is not None:
            matches = matches and actual.get("state") == expected_state
    return dict(result, status="PASS" if matches else "FAIL", reason="APP_MATCHES_REFERENCE" if matches else "APP_REFERENCE_MISMATCH")


def read_observed(packet, permitted):
    claim = packet.get("observed")
    if claim is None or not permitted:
        return None, "APP_OBSERVATION_NOT_RECEIVED" if permitted else "COMPARISON_PERMISSION_REQUIRED"
    require(isinstance(claim, dict) and authorized(claim, "inspect"), "OBSERVED_ARTIFACT_PERMISSION_REQUIRED")
    try:
        _, data = read_scoped(packet.get("scope_root"), claim.get("path"), MAX_PACKET_BYTES)
    except FileNotFoundError:
        return None, "APP_OBSERVATION_NOT_RECEIVED"
    require(fingerprint_claim(data, claim), "OBSERVED_ARTIFACT_FINGERPRINT_MISMATCH")
    app = decode_json(data)
    require(isinstance(app, dict) and app.get("version") == 1 and isinstance(app.get("cases"), dict), "INVALID_APP_OBSERVATION_FORMAT")
    return app["cases"], "APP_OBSERVATION_NOT_RECEIVED"


def verify(packet, files, cutoff):
    cases = ids(packet.get("cases", []))
    wanted = {key: set() for key in files}
    for case in cases.values():
        require(case.get("file") in files and case.get("kind") in {"RECEIPT", "OBSERVATION"}, "INVALID_VERIFICATION_CASE")
        if case["kind"] == "OBSERVATION":
            require(type(case.get("ordinal")) is int and case["ordinal"] >= 2, "EXACT_OBSERVATION_CASE_REQUIRED")
            wanted[case["file"]].add(case["ordinal"])
    reports = {key: check_file(packet.get("scope_root"), entry, cutoff, wanted[key]) for key, entry in files.items()}
    permitted = any(parsed is not None and authorized(files[key], "local_compare") for key, (_, parsed) in reports.items())
    observed, status = read_observed(packet, permitted)
    return {"files": [result for result, _ in reports.values()], "cases": [
        compare_case(case, files[case["file"]], reports[case["file"]][1], reports[case["file"]][0], observed, status)
        for case in cases.values()]}


def history_projection(row):
    fields = row.identity
    return [row.day, fields["venue"] + ":" + fields["code"], fields["series"], fields["security_id"], fields["isin"],
            row.ordinal, *(row.values[field] for field in HISTORY_FIELDS)]


def benchmark_plan(packet, files, cutoff):
    config = packet.get("benchmark")
    missing = [key for key, entry in files.items() if entry.get("availability") == "NOT_RECEIVED" or not entry.get("path")]
    if not config:
        return {"status": "NOT_RUN", "reason": "MISSING_ORIGINALS" if missing else "BENCHMARK_SCOPE_NOT_PREREGISTERED",
                "missing_originals": missing, "pairs_required": 60, "pairs_completed": 0}
    require(isinstance(config, dict) and reference(config.get("workload_reference")), "BENCHMARK_SCOPE_NOT_PREREGISTERED")
    keys, identity = config.get("files"), config.get("identity")
    require(isinstance(keys, list) and keys and all(isinstance(key, str) and key in files for key in keys) and
            len(set(keys)) == len(keys) and isinstance(identity, dict) and
            set(identity) == {"venue", "code", "series", "security_id", "isin"} and all(reference(x) for x in identity.values()),
            "INVALID_BENCHMARK_SCOPE")
    first, last = iso_day(config.get("from")), iso_day(config.get("to"))
    require(first <= last <= cutoff, "INVALID_BENCHMARK_SCOPE")
    ineligible = {}
    sources, rows, sessions = [], [], set()
    for key in keys:
        entry = files[key]
        if key in missing:
            ineligible[key] = "NOT_RECEIVED"
            continue
        if not all(authorized(entry, operation) for operation in ("inspect", "local_compare", "ephemeral_browser", "share_aggregate")):
            ineligible[key] = "NOT_AUTHORIZED"
            continue
        if (entry.get("profile") != "UDIFF_CM_FINAL" or entry.get("provider") != identity["venue"] or
                not isinstance(entry.get("custody"), dict) or entry["custody"].get("classification") == "DESIGNED_CONTROL"):
            ineligible[key] = "NOT_RUN"
            continue
        report, parsed = check_file(packet.get("scope_root"), entry, cutoff, identity=identity)
        if parsed is None:
            ineligible[key] = report["status"]
            continue
        path, counts, _, matches = parsed
        require(entry["report_date"] not in sessions, "BENCHMARK_REPORT_REVISION_AMBIGUOUS")
        sessions.add(entry["report_date"])
        sources.append({"id": key, "path": str(path), "provider": entry["provider"], "date": entry["report_date"],
                        "original_sha256": entry["original"]["sha256"], "original_bytes": entry["original"]["bytes"],
                        "decoded_sha256": entry["decoded"]["sha256"], "decoded_bytes": entry["decoded"]["bytes"],
                        "counts": counts, "classification": entry["custody"]["classification"], "origin": entry["custody"]["origin"]})
        rows.extend(history_projection(row) for row in matches if first <= row.day <= last)
    if ineligible or not rows:
        return {"status": "NOT_RUN", "reason": "BENCHMARK_INPUTS_UNAVAILABLE" if ineligible else "NO_REFERENCE_OBSERVATIONS",
                "blocked_inputs": ineligible, "pairs_required": 60, "pairs_completed": 0}
    rows.sort(key=lambda row: row[0])
    witnessed = all(row["classification"] == "HELD_OUT" and row["origin"] == "REVIEWER_WITNESSED" for row in sources)
    return {"status": "READY", "sources": sources, "identity": identity, "from": first, "to": last,
            "expected_rows": len(rows), "private_projection_digest": digest(packed(rows)),
            "evidence_class": "WITNESSED_HELD_OUT" if witnessed else "AUTHORIZED_REPLAY_OR_REPORTED_ORIGIN"}


def main():
    arguments = argparse.ArgumentParser(description=__doc__)
    arguments.add_argument("operation", choices=("verify", "benchmark-plan"))
    arguments.add_argument("manifest", type=Path)
    args = arguments.parse_args()
    try:
        # The control packet is an explicitly selected file. All other reads are
        # relative to its authorized scope, with individual permission checks.
        with args.manifest.open("rb") as file:
            raw = file.read(MAX_PACKET_BYTES + 1)
        require(len(raw) <= MAX_PACKET_BYTES, "CONTROL_PACKET_TOO_LARGE")
        packet = decode_json(raw)
        require(isinstance(packet, dict) and packet.get("version") == 1, "INVALID_CONTROL_PACKET_VERSION")
        cutoff = iso_day(packet.get("as_of"))
        files = ids(packet.get("files"))
        if args.operation == "verify":
            output = verify(packet, files, cutoff)
            bad = any(row["status"] == "FAIL" for group in ("files", "cases") for row in output[group])
        else:
            output = benchmark_plan(packet, files, cutoff)
            if output["status"] == "READY" and os.environ.get("NW_MARKET_PRIVATE_BENCHMARK") != "local-child-process":
                output = {"status": "READY", "reason": "USE_LOCAL_MATCHED_QUERY_RUNNER", "pairs_required": 60, "pairs_completed": 0}
            bad = False
        print(json.dumps({"manifest_sha256": digest(raw), **output}, indent=2))
        return 1 if bad else 0
    except (VerificationError, OSError, TypeError, ValueError, KeyError, ArithmeticError) as exc:
        code = str(exc) if isinstance(exc, VerificationError) else "CONTROL_PACKET_COULD_NOT_BE_READ"
        print(json.dumps({"status": "FAIL", "reason": code}))
        return 1


if __name__ == "__main__":
    sys.exit(main())
