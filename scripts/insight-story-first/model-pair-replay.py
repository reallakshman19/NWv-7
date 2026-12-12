"""Advisory model comparison on the exact retained contributor source pairs.

NLI is sentence entailment, not issue identity. Never use these outputs as a
production membership threshold or claim independent editorial correctness.
"""
import argparse
import base64
import json
import time
from pathlib import Path
import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer
from semantic_embeddings import encode_missing

MODELS = (
    ("Xenova/nli-deberta-v3-xsmall", "2a4f614a701367a02d51389039afc998faeda637"),
    ("cross-encoder/nli-MiniLM2-L6-H768", "c4d86af4493123990d7762712de9ed730c876161"),
)


def nli(pairs, name, revision, policy):
    args = {"repo_id": name, "revision": revision}
    cfg = json.loads(Path(hf_hub_download(filename="config.json", **args)).read_text())
    labels = {int(k): v.lower() for k, v in cfg["id2label"].items()}
    if set(labels.values()) != {"entailment", "neutral", "contradiction"}:
        raise ValueError(f"Unknown label mapping: {labels}")
    tokenizer = Tokenizer.from_file(hf_hub_download(filename="tokenizer.json", **args))
    tokenizer.enable_truncation(max_length=policy["maxTokens"])
    tokenizer.enable_padding()
    options = ort.SessionOptions()
    options.intra_op_num_threads = policy["threads"]
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(hf_hub_download(filename="onnx/model.onnx", **args),
                                   sess_options=options, providers=["CPUExecutionProvider"])
    names = {x.name for x in session.get_inputs()}
    output = []
    for i in range(0, len(pairs), policy["batchSize"]):
        batch = tokenizer.encode_batch(pairs[i:i + policy["batchSize"]])
        values = {"input_ids": np.asarray([x.ids for x in batch], dtype=np.int64),
                  "attention_mask": np.asarray([x.attention_mask for x in batch], dtype=np.int64),
                  "token_type_ids": np.asarray([x.type_ids for x in batch], dtype=np.int64)}
        logits = session.run(None, {k: values[k] for k in names})[0]
        if logits.ndim != 2 or logits.shape[1] != 3 or not np.isfinite(logits).all():
            raise ValueError("Invalid NLI logits")
        scores = np.exp(logits - logits.max(axis=1, keepdims=True))
        scores /= scores.sum(axis=1, keepdims=True)
        output.extend({labels[j]: float(v) for j, v in enumerate(row)} for row in scores)
    return output


def diagnostics(rows):
    # Within each contributor relation class report distributions, not an
    # issue precision estimate. Entailment and issue continuity differ.
    def distribution(values):
        return {"n": len(values), "median": float(np.median(values)),
                "p10": float(np.quantile(values, .1)),
                "p90": float(np.quantile(values, .9))} if values else {"n": 0}
    result = {}
    for relation in sorted({r["expectedRelation"] for r in rows}):
        subset = [r for r in rows if r["expectedRelation"] == relation]
        item = {"cosine": distribution([r["embeddingCosine"] for r in subset if "embeddingCosine" in r])}
        for name, _ in MODELS:
            available = [r["nli"][name] for r in subset if name in r.get("nli", {})]
            item[name] = {label: distribution([max(x["forward"][label], x["reverse"][label])
                                               for x in available])
                          for label in ("entailment", "neutral", "contradiction")}
        result[relation] = item
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("replay", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    policy = json.loads(Path("config/insight_story_first.json").read_text())["semantic"]
    source = json.loads(args.replay.read_text())
    pairs = [r for r in source["rows"] if r.get("leftSourceText") and r.get("rightSourceText")]
    texts = list(dict.fromkeys(t for r in pairs for t in (r["leftSourceText"], r["rightSourceText"])))
    results = [{"a": r["a"], "b": r["b"], "expectedRelation": r["expectedRelation"],
                "graph": r.get("predicted"), "episode": r.get("episodePrediction")} for r in pairs]
    report = {"scope": "Historical contributor pairs; not independent labels. NLI output is not story identity.",
              "pairs": len(pairs), "models": [], "rows": results}
    def save():
        args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2))
    start = time.monotonic()
    try:
        vectors = {text: np.frombuffer(base64.b64decode(v), dtype="<f4")
                   for text, v in zip(texts, encode_missing(texts, policy))}
        for r, out in zip(pairs, results):
            out["embeddingCosine"] = float(vectors[r["leftSourceText"]] @ vectors[r["rightSourceText"]])
        report["models"].append({"name": policy["model"], "revision": policy["revision"],
                                 "seconds": time.monotonic() - start, "status": "executed"})
    except Exception as exc:
        report["models"].append({"name": policy["model"], "status": "unavailable", "error": str(exc)})
    save()
    directed = [(r["leftSourceText"], r["rightSourceText"]) for r in pairs]
    for name, revision in MODELS:
        start = time.monotonic()
        try:
            forward = nli(directed, name, revision, policy)
            reverse = nli([(b, a) for a, b in directed], name, revision, policy)
            if len(forward) != len(results) or len(reverse) != len(results):
                raise ValueError("Incomplete pair inference")
            for out, x, y in zip(results, forward, reverse):
                out.setdefault("nli", {})[name] = {"forward": x, "reverse": y}
            report["models"].append({"name": name, "revision": revision,
                                     "seconds": time.monotonic() - start, "status": "executed"})
        except Exception as exc:
            report["models"].append({"name": name, "revision": revision, "status": "unavailable", "error": str(exc)})
        save()
    report["relationDiagnostics"] = diagnostics(results)
    save()
    print(json.dumps({"pairs": len(pairs), "models": report["models"], "relationDiagnostics": report["relationDiagnostics"]}))


if __name__ == "__main__":
    main()
