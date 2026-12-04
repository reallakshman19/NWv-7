"""Bounded text extraction for publicly linked PDF/image notices."""
import io
import sys
import subprocess
import tempfile
from pathlib import Path

LIMIT = 12_000_000
data = sys.stdin.buffer.read(LIMIT + 1)
if len(data) > LIMIT:
    raise ValueError("Notice exceeds size limit")
mode = sys.argv[1]
lang = sys.argv[2] if len(sys.argv) > 2 else "eng"
if mode == "pdf":
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    text = "\n".join((page.extract_text() or "") for page in reader.pages[:8])
    if not text.strip():
        # OCR is optional; the JS adapter retains the original listing on failure.
        with tempfile.TemporaryDirectory() as directory:
            base = Path(directory) / "notice"
            pdf = base.with_suffix(".pdf")
            pdf.write_bytes(data)
            subprocess.run(["pdftoppm", "-f", "1", "-l", "3", "-r", "160", "-png", str(pdf), str(base)], check=True, timeout=25, capture_output=True)
            chunks = []
            for image in sorted(Path(directory).glob("notice-*.png")):
                result = subprocess.run(["tesseract", str(image), "stdout", "-l", lang], check=True, timeout=20, capture_output=True)
                chunks.append(result.stdout.decode("utf-8", errors="replace"))
            text = "\n".join(chunks)
elif mode == "image":
    result = subprocess.run(["tesseract", "stdin", "stdout", "-l", lang], input=data, check=True, timeout=25, capture_output=True)
    text = result.stdout.decode("utf-8", errors="replace")
else:
    raise ValueError("Unsupported document type")
print(text[:30000])
