import io
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from source_reader import digest
from verify_market import benchmark_plan, check_file, compare_case, expected_receipt


DAY = "2026-12-18"
NAME = "BhavCopy_NSE_CM_0_0_0_20261218_F_0000.csv"
CSV_HEADER = "TradDt,BizDt,Sgmt,Src,FinInstrmTp,FinInstrmId,ISIN,TckrSymb,SctySrs,FinInstrmNm,OpnPric,HghPric,LwPric,ClsPric,PrvsClsgPric,TtlTradgVol"
SOURCE_ROW = f"{DAY},{DAY},CM,NSE,STK,40001,INE000A01017,IRB4TEST,EQ,Designed control,100,110,99,104.0000000000000000001,101,5"
DATA = f"{CSV_HEADER}\n{SOURCE_ROW}\n".encode()
IDENTITY = {"venue": "NSE", "code": "IRB4TEST", "series": "EQ", "security_id": "40001", "isin": "INE000A01017"}


def claim(data):
    return {"bytes": len(data), "sha256": digest(data)}


def entry(name=NAME, data=DATA, decoded=DATA, member=NAME):
    return {"id": "H01", "path": name, "profile": "UDIFF_CM_FINAL", "provider": "NSE", "report_date": DAY,
            "currency": "INR", "timezone": "Asia/Kolkata", "encoding": "utf-8-sig",
            "schema_reference": "Designed control for supported final report dialect", "original": claim(data),
            "decoded": {"member": member, **claim(decoded)},
            "custody": {"method": "designed locally", "reference": "unit test", "acquired_at": DAY + "T20:00:00+05:30",
                        "classification": "DESIGNED_CONTROL", "origin": "REPORTED"},
            "permissions": {"reference": "designed unit control", "inspect": True, "local_compare": True,
                            "ephemeral_browser": True, "share_aggregate": True}}


def zipper(member):
    content = io.BytesIO()
    with zipfile.ZipFile(content, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr(member, DATA)
    return content.getvalue()


class VerifierTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_missing_and_unauthorized_do_not_open_reports(self):
        with patch("verify_market.read_profile") as read:
            denied = entry()
            denied["permissions"]["inspect"] = False
            self.assertEqual(check_file(str(self.root), denied, DAY)[0]["status"], "NOT_AUTHORIZED")
            absent = {"id": "H01", "availability": "NOT_RECEIVED"}
            self.assertEqual(check_file(str(self.root), absent, DAY)[0]["status"], "NOT_RECEIVED")
            read.assert_not_called()

    def test_relative_escape_denied_before_the_report_is_read(self):
        report, parsed = check_file(str(self.root), entry(name="../" + NAME), DAY)
        self.assertEqual(report["status"], "NOT_AUTHORIZED")
        self.assertIsNone(parsed)

    def test_same_length_corruption_does_not_produce_a_reference(self):
        modified = DATA.replace(b",110,", b",111,")
        self.assertEqual(len(modified), len(DATA))
        (self.root / NAME).write_bytes(modified)
        report, parsed = check_file(str(self.root), entry(), DAY)
        self.assertEqual(report["reason"], "ORIGINAL_FINGERPRINT_MISMATCH")
        self.assertIsNone(parsed)

    def test_zip_receipts_distinguish_original_bytes_and_expanded_member(self):
        package = zipper(NAME)
        name = NAME + ".zip"
        (self.root / name).write_bytes(package)
        report, _ = check_file(str(self.root), entry(name, package), DAY)
        self.assertEqual(report["status"], "PASS")
        self.assertNotEqual(report["original"]["sha256"], report["decoded"]["sha256"])
        nested = zipper("not-selected/" + NAME)
        (self.root / name).write_bytes(nested)
        report, _ = check_file(str(self.root), entry(name, nested), DAY)
        self.assertEqual(report["reason"], "ZIP_MEMBER_OUTSIDE_PROFILE")

    def test_comparison_checks_the_exact_identity_and_decimal(self):
        (self.root / NAME).write_bytes(DATA)
        source = entry()
        receipt, reference = check_file(str(self.root), source, DAY, {2})
        self.assertEqual(receipt["status"], "PASS")
        case = {"id": "M01", "file": "H01", "kind": "OBSERVATION", "ordinal": 2, "identity": IDENTITY, "date": DAY}
        pending = compare_case(case, source, reference, receipt, None, "APP_OBSERVATION_NOT_RECEIVED")
        self.assertEqual((pending["status"], pending["reference"]), ("NOT_RUN", "DERIVED"))
        actual = {"file": "H01", "ordinal": 2, "identity": IDENTITY, "date": DAY, "currency": "INR", "profile": "UDIFF_CM_FINAL",
                  "original_sha256": digest(DATA), "decoded_sha256": digest(DATA),
                  "values": {"open": 100, "high": 110, "low": 99, "close": "104.0000000000000000001", "previousClose": 101, "volume": 5}}
        self.assertEqual(compare_case(case, source, reference, receipt, {"M01": actual}, "")["status"], "PASS")
        for change in ({"identity": {**IDENTITY, "security_id": "40002"}}, {"values": {**actual["values"], "close": 104}}):
            self.assertEqual(compare_case(case, source, reference, receipt, {"M01": {**actual, **change}}, "")["status"], "FAIL")
        receipt_case = {"id": "R01", "file": "H01", "kind": "RECEIPT"}
        subject = {"R01": expected_receipt(source, {"received": 1, "eligible": 1, "invalid": 0, "excluded": 0, "duplicates": 0})}
        self.assertEqual(compare_case(receipt_case, source, reference, receipt, subject, "")["status"], "PASS")

    def test_amfi_roles_and_physical_ordinal_are_kept_separately(self):
        data = ("Scheme Code;ISIN Div Payout / ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date\n"
                "Category heading\n123456;INE000A01017;INE000A01025;Designed Fund;12.3000;18-Dec-2026\n").encode()
        name = "designed-nav.txt"
        (self.root / name).write_bytes(data)
        source = {**entry(name, data, data, name), "profile": "AMFI_NAVALL", "provider": "AMFI"}
        report, parsed = check_file(str(self.root), source, DAY, {3})
        self.assertEqual(report["status"], "PASS")
        row = parsed[2][3]
        self.assertEqual(row.values, {"nav": "12.3"})
        self.assertEqual(row.lexical["nav"], "12.3000")
        self.assertEqual((row.identity["primary_isin"], row.identity["reinvestment_isin"]), ("INE000A01017", "INE000A01025"))

    def test_directory_field_master_preserves_series_and_limits_disclosure(self):
        data = ("Symbol,Series,ISIN Number,Name of Company\n"
                "IRB4TEST,EQ,INE000A01017,Designed Listing\nIRB4TEST,BE,INE000A01017,Designed Listing\n").encode()
        name = "designed-directory.csv"
        (self.root / name).write_bytes(data)
        source = {**entry(name, data, data, name), "profile": "LISTING_DIRECTORY", "directory_scope": "ETF",
                  "columns": {"code": "Symbol", "series": "Series", "isin": "ISIN Number", "name": "Name of Company"}}
        source["permissions"]["share_aggregate"] = False
        report, parsed = check_file(str(self.root), source, DAY, {2, 3})
        self.assertEqual(report["status"], "PASS")
        self.assertNotIn("counts", report)
        self.assertNotIn("original", report)
        self.assertEqual(parsed[1]["eligible"], 2)
        self.assertEqual(parsed[2][2].identity["classification"], "ETF")
        self.assertEqual(parsed[2][3].identity["series"], "BE")

    def test_designed_or_unpermissioned_inputs_never_start_the_timing_run(self):
        source = entry()
        config = {"scope_root": str(self.root), "benchmark": {
            "workload_reference": "designed control", "files": ["H01"], "identity": IDENTITY, "from": DAY, "to": DAY}}
        with patch("verify_market.read_profile") as read:
            blocked = benchmark_plan(config, {"H01": source}, DAY)
            self.assertEqual(blocked["pairs_completed"], 0)
            self.assertEqual(blocked["blocked_inputs"], {"H01": "NOT_RUN"})
            source["permissions"]["ephemeral_browser"] = False
            self.assertEqual(benchmark_plan(config, {"H01": source}, DAY)["blocked_inputs"], {"H01": "NOT_AUTHORIZED"})
            read.assert_not_called()


if __name__ == "__main__":
    unittest.main()
