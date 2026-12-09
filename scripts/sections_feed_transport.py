"""One bounded concurrent HTTP transfer per distinct publisher URL."""
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import requests

def acquisition_settings():
    policy = json.loads(Path("config/section_sources.json").read_text(encoding="utf-8"))["acquisition"]
    workers, timeout = int(policy["workers"]), float(policy["timeoutSeconds"])
    if not 1 <= workers <= 32 or not 0 < timeout <= 120:
        raise ValueError("Invalid Sections resource limits")
    return workers, timeout

def fetch_unique_feeds(section_feeds, *, workers, timeout):
    urls = list(dict.fromkeys(url for feeds in section_feeds.values() for url, _, _ in feeds))
    if not urls:
        return {}
    def fetch(url):
        try:
            response = requests.get(url, timeout=timeout)
            response.raise_for_status()
            return response.content, None
        except requests.RequestException as error:
            return None, str(error)
    with ThreadPoolExecutor(max_workers=min(workers, len(urls))) as executor:
        pending = {executor.submit(fetch, url): url for url in urls}
        return {pending[f]: f.result() for f in as_completed(pending)}
