#!/usr/bin/env python3
"""Reconcile the pinned published UpAhead notices in a separate shadow receipt."""
import argparse
import hashlib
import json
from pathlib import Path

from upahead_identity.alert_notices import compare_alert_observations
from upahead_identity.resolver import binding_alias

DEFAULT = "benchmarks/upahead/alert-notices/chennai-december-2026.json"


def replay(fixture_path, source_path):
    fixture = json.loads(Path(fixture_path).read_text(encoding="utf8"))
    source_bytes = Path(source_path).read_bytes()
    if hashlib.sha256(source_bytes).hexdigest() != fixture["sourceSha256"]:
        raise ValueError("Original snapshot bytes did not match source custody pin")
    raw = json.loads(source_bytes)
    original = {r["id"]: r for r in raw["items"]}
    baseline = fixture["rawPublishedObservations"]
    if not all(original.get(r["id"]) == r for r in baseline):
        raise ValueError("A frozen source observation is not byte-semantically present")
    rows = baseline + fixture["sourceDerivedComparators"]
    by_id = {r["id"]: binding_alias(r) for r in rows}
    pairs = [(by_id[p["ids"][0]], by_id[p["ids"][1]]) for p in fixture["comparisonPairs"]]
    scored = compare_alert_observations(rows, external_evidence=fixture["externalEvidence"],
                                       issuer_hosts=fixture["issuerHosts"], compare_pairs=pairs)
    by_pair = {tuple(x["sourceAliases"]): x for x in scored["comparisonReceipts"]}
    return {"mode": scored["mode"], "sourceCommit": fixture["sourceCommit"],
            "publishedObservationsReconciled": len(baseline), "sourceDerivedComparators": len(rows)-len(baseline),
            "publishedNoticeCountBefore": len(baseline),
            "publishedNoticeCountAfterShadow": sum(any(a in set(by_id[r["id"]] for r in baseline)
                for a in row["sourceAliases"]) for row in scored["occurrences"]),
            "comparisons": [{"label": p["label"], **by_pair[tuple(sorted(pair))]}
                            for p, pair in zip(fixture["comparisonPairs"], pairs)],
            "registryChanged": False, "plannerChanged": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixture", default=DEFAULT)
    parser.add_argument("--source", required=True)
    args = parser.parse_args()
    print(json.dumps(replay(args.fixture, args.source), indent=2))


if __name__ == "__main__":
    main()
