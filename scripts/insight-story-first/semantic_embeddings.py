"""Producer-only pinned ONNX sentence embeddings. No inference service or browser model."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import numpy as np
import onnxruntime as ort
from huggingface_hub import hf_hub_download
from tokenizers import Tokenizer


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def fingerprint(value):
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def atomic(path, obj):
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def encode_missing(texts, model):
    args = dict(repo_id=model["model"], revision=model["revision"])
    tokenizer = Tokenizer.from_file(hf_hub_download(filename=model["tokenizerFile"], **args))
    tokenizer.enable_truncation(max_length=model["maxTokens"])
    tokenizer.enable_padding()
    options = ort.SessionOptions()
    options.intra_op_num_threads = model["threads"]
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(hf_hub_download(filename=model["modelFile"], **args),
                                   sess_options=options, providers=["CPUExecutionProvider"])
    names = {v.name for v in session.get_inputs()}
    for start in range(0, len(texts), model["batchSize"]):
        batch = tokenizer.encode_batch(texts[start:start + model["batchSize"]])
        mask = np.asarray([v.attention_mask for v in batch], dtype=np.int64)
        candidates = {
            "input_ids": np.asarray([v.ids for v in batch], dtype=np.int64),
            "attention_mask": mask,
            "token_type_ids": np.asarray([v.type_ids for v in batch], dtype=np.int64),
        }
        hidden = session.run(None, {name: candidates[name] for name in names})[0]
        if hidden.ndim != 3 or hidden.shape[-1] != model["dimension"]:
            raise ValueError("Unexpected ONNX token embedding shape")
        weight = mask[..., None].astype(np.float32)
        pooled = (hidden * weight).sum(axis=1) / np.maximum(weight.sum(axis=1), 1)
        norms = np.linalg.norm(pooled, axis=1, keepdims=True)
        if np.any(norms == 0) or not np.all(np.isfinite(norms)):
            raise ValueError("Invalid semantic vector")
        for vector in pooled / norms:
            yield base64.b64encode(vector.astype("<f4").tobytes()).decode("ascii")


def publish(root, policy):
    model = policy["semantic"]
    model_key = json.dumps(model, sort_keys=True, separators=(",", ":"))
    manifest = read(root / "manifest.json")
    path = root / "semantic-index.json"
    try:
        prior = read(path)
    except (FileNotFoundError, ValueError):
        prior = {}
    cache = prior.get("vectors", {}) if prior.get("modelKey") == model_key else {}
    records = [r for name in manifest["shards"] for r in read(root / name)]
    documents = {}
    texts = {}
    for record in records:
        version = record["versions"][-1]
        # Retain distinct versions in ledger; only latest text is indexed.
        key = fingerprint(version["content"])
        documents[record["url"]] = key
        texts[key] = version["title"] + "\n" + version.get("summary", "")
    vectors = {}
    for key in texts:
        encoded = cache.get(key)
        if not isinstance(encoded, str):
            continue
        try:
            vector = np.frombuffer(base64.b64decode(encoded, validate=True), dtype="<f4")
            if len(vector) == model["dimension"] and np.all(np.isfinite(vector)) and abs(np.linalg.norm(vector) - 1) < 0.001:
                vectors[key] = encoded
        except (ValueError, TypeError):
            pass
    missing = [key for key in texts if key not in vectors]
    for key, vector in zip(missing, encode_missing([texts[key] for key in missing], model) if missing else []):
        vectors[key] = vector
    if set(vectors) != set(texts):
        raise ValueError("Incomplete semantic index")
    result = {"version": 1, "modelKey": model_key, "model": model,
              "ledgerIndex": manifest["index"], "referenceMs": manifest["referenceMs"],
              "documents": documents, "vectors": vectors}
    atomic(path, result)
    print(json.dumps({"documents": len(documents), "uniqueContent": len(texts),
                      "reused": len(texts) - len(missing), "computed": len(missing)}))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--store", default="data/insight-story-first")
    parser.add_argument("--policy", default="config/insight_story_first.json")
    args = parser.parse_args()
    publish(Path(args.store), read(Path(args.policy)))
