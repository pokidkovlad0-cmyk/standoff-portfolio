#!/usr/bin/env python3
"""Build a bundled, offline enrichment layer for the 1,900-item catalog.

Source is a public, unofficial Standoff 2 fan catalog. Game assets remain
property of their respective rights holders. The base catalog is retained if
the upstream source is unavailable.
"""
import json
import mimetypes
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "app/src/main/assets"
CATALOG = ASSETS / "catalog.js"
OUT_JS = ASSETS / "catalog-database.js"
IMAGE_DIR = ASSETS / "catalog-database-images"
API = "https://standoff-2.com/skins-new.php?command=getModelInfo"
UA = "SkinPortfolioCatalogBuilder/1.0 (offline catalog enrichment)"

def norm(value):
    return re.sub(r"(stattrack|stattrack)$", "", re.sub(r"[^a-z0-9]", "", str(value or "").lower()))

def read_catalog():
    source = CATALOG.read_text(encoding="utf-8")
    payload = source.split("=", 1)[1].strip().rstrip(";")
    return json.loads(payload)

def fetch_source():
    req = urllib.request.Request(API, headers={"User-Agent": UA, "Accept": "application/json", "Referer": "https://standoff-2.com/shop/"})
    with urllib.request.urlopen(req, timeout=35) as response:
        raw = response.read()
    data = json.loads(raw.decode("utf-8-sig"))
    if isinstance(data, dict):
        for key in ("items", "data", "result", "skins"):
            if isinstance(data.get(key), list):
                data = data[key]
                break
    if not isinstance(data, list) or len(data) < 100:
        raise ValueError("Upstream catalog response is not a usable item list")
    return data

def pick(item, *keys):
    for key in keys:
        value = item.get(key)
        if value is not None and value != "":
            return value
    lower = {str(k).lower(): v for k, v in item.items()}
    for key in keys:
        value = lower.get(key.lower())
        if value is not None and value != "":
            return value
    return None

def image_url(item):
    value = pick(item, "image", "imageUrl", "image_url", "imageURL", "img", "icon", "picture", "preview", "imagePath", "imgUrl", "img_url", "iconUrl", "icon_url", "imageLink", "image_link", "previewUrl", "thumbnail", "texture", "id_Img", "idImg")
    if isinstance(value, dict):
        value = value.get("url") or value.get("src")
    if not isinstance(value, str) or not value.strip():
        # Some catalog revisions use a less predictable image field name.
        for key, candidate in item.items():
            if "image" in str(key).lower() and isinstance(candidate, str) and candidate.strip():
                value = candidate
                break
    if not isinstance(value, str) or not value.strip():
        return ""
    return urllib.parse.urljoin("https://standoff-2.com/", value.strip())

def download_one(job):
    item_id, url = job
    if not url.startswith(("https://", "http://")):
        return item_id, ""
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Referer": "https://standoff-2.com/shop/"})
    try:
        with urllib.request.urlopen(req, timeout=8) as response:
            content_type = response.headers.get("Content-Type", "").split(";")[0].lower()
            data = response.read(4 * 1024 * 1024 + 1)
        if len(data) > 4 * 1024 * 1024 or len(data) < 128:
            return item_id, ""
        if data.startswith(b"\x89PNG\r\n\x1a\n"):
            ext = ".png"
        elif data.startswith(b"\xff\xd8"):
            ext = ".jpg"
        elif data[:4] == b"RIFF" and data[8:12] == b"WEBP":
            ext = ".webp"
        else:
            return item_id, ""
        path = IMAGE_DIR / (str(item_id) + ext)
        path.write_bytes(data)
        return item_id, "catalog-database-images/" + path.name
    except Exception:
        return item_id, ""

def main():
    catalog = read_catalog()
    IMAGE_DIR.mkdir(parents=True, exist_ok=True)
    try:
        source = fetch_source()
    except Exception as exc:
        # Keep the last known-good offline metadata and image manifest when
        # the upstream service is temporarily unavailable. The CI cache may
        # contain a complete catalog from a previous successful build.
        if OUT_JS.is_file():
            try:
                previous_text = OUT_JS.read_text(encoding="utf-8")
                previous_payload = previous_text.split("=", 1)[1].strip().rstrip(";")
                previous_details = json.loads(previous_payload)
                if isinstance(previous_details, dict) and previous_details:
                    print("Catalog enrichment source unavailable; preserving cached offline catalog:",
                          len(previous_details), "records;", str(exc)[:180])
                    return 0
            except Exception as cache_error:
                print("Cached catalog could not be preserved:", str(cache_error)[:180])
        OUT_JS.write_text("window.SO2_CATALOG_DETAILS = {};\\n", encoding="utf-8")
        print("Catalog enrichment skipped; bundled base catalog retained:", str(exc)[:240])
        return 0

    print("Upstream item count:", len(source))
    print("Upstream sample keys:", list(source[0].keys()) if source and isinstance(source[0], dict) else "not-object")
    by_name = {}
    by_image_id = {}
    for item in source:
        url = image_url(item)
        image_id = Path(urllib.parse.urlparse(url).path).stem if url else ""
        if image_id.isdigit():
            by_image_id.setdefault(int(image_id), []).append(item)
        name = pick(item, "name", "Name", "skinName", "title")
        if name:
            by_name.setdefault(norm(name), []).append(item)

    previous_details = {}
    if OUT_JS.is_file():
        try:
            previous_text = OUT_JS.read_text(encoding="utf-8")
            previous_payload = previous_text.split("=", 1)[1].strip().rstrip(";")
            parsed_previous = json.loads(previous_payload)
            if isinstance(parsed_previous, dict):
                previous_details = parsed_previous
        except Exception as exc:
            print("Previous enrichment cache could not be read:", str(exc)[:160])

    def cached_image(code):
        old = previous_details.get(code, {})
        path = old.get("image") if isinstance(old, dict) else ""
        if isinstance(path, str) and path.startswith("catalog-database-images/"):
            candidate = ASSETS / path
            if candidate.is_file() and candidate.stat().st_size >= 128:
                return path
        return ""

    details = {}
    download_jobs = []
    matched = 0
    matched_by_category = {}
    unmatched_by_category = {}
    unmatched_samples = []
    for entry in catalog:
        candidates = by_image_id.get(int(entry.get("id", -1)), [])
        if not candidates:
            candidates = by_name.get(norm(entry.get("name")), [])
        if not candidates:
            # Try code-like labels after removing common separators.
            candidates = by_name.get(norm(entry.get("code")), [])
        if not candidates:
            unmatched_by_category[entry.get("category", "unknown")] = unmatched_by_category.get(entry.get("category", "unknown"), 0) + 1
            if len(unmatched_samples) < 30:
                unmatched_samples.append(entry.get("name", ""))
            # Try the site's predictable image-by-game-ID path even when its
            # metadata API does not list this item.
            fallback_url = f"https://standoff-2.com/wp-content/themes/overworld/assets/img/skins/{entry['id']}.png"
            record = {}
            cached = cached_image(entry["code"])
            if cached:
                record["image"] = cached
                details[entry["code"]] = record
            else:
                download_jobs.append((entry["id"], fallback_url))
            continue
        item = next((candidate for candidate in candidates if image_url(candidate)), candidates[0])
        category = entry.get("category", "unknown")
        matched_by_category[category] = matched_by_category.get(category, 0) + 1
        record = {}
        for dest, keys in {
            "rarity": ("rarity", "Rarity", "rare", "quality"),
            "collection": ("Collection", "collection", "collectionName"),
            "type": ("type", "Type"),
            "subtype": ("subtype", "subType", "Subtype"),
            "category": ("Category", "category"),
        }.items():
            value = pick(item, *keys)
            if value is not None and not isinstance(value, (dict, list)):
                record[dest] = str(value)
        url = image_url(item)
        if url:
            record["sourceImage"] = url
            cached = cached_image(entry["code"])
            if cached:
                record["image"] = cached
            else:
                download_jobs.append((entry["id"], url))
        if record:
            details[entry["code"]] = record
            matched += 1

    sample = next((x for x in source if isinstance(x, dict) and pick(x, "name", "Name", "skinName", "title")), {})
    print("Sample source item:", json.dumps(sample, ensure_ascii=False)[:2200])
    print("Image-like fields:", {k: (str(v)[:220] if not isinstance(v, (dict, list)) else type(v).__name__) for k, v in sample.items() if any(token in str(k).lower() for token in ("image", "img", "icon", "photo", "preview", "thumb", "texture", "url"))})
    print("Matched by category:", matched_by_category)
    print("Unmatched by category:", unmatched_by_category)
    print("Unmatched name samples:", unmatched_samples)
    print("Reused cached offline images:", sum(1 for entry in catalog if cached_image(entry["code"])))
    downloaded = 0
    if download_jobs:
        with ThreadPoolExecutor(max_workers=32) as pool:
            futures = [pool.submit(download_one, job) for job in download_jobs]
            for future in as_completed(futures):
                item_id, local_path = future.result()
                if local_path:
                    entry = next((x for x in catalog if x["id"] == item_id), None)
                    if entry:
                        details.setdefault(entry["code"], {})["image"] = local_path
                        downloaded += 1

    OUT_JS.write_text("window.SO2_CATALOG_DETAILS = " + json.dumps(details, ensure_ascii=False, separators=(",", ":")) + ";\n", encoding="utf-8")
    print(f"Catalog enrichment: {len(catalog)} base items; {matched} metadata matches; {downloaded} offline images downloaded from {len(download_jobs)} image links including ID fallbacks.")
    print("Details generated:", OUT_JS)
    return 0

if __name__ == "__main__":
    sys.exit(main())
