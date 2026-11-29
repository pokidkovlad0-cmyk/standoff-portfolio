#!/usr/bin/env python3
"""Regression tests for the offline catalog builder's source-failure fallback."""
import importlib.util
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPT = Path(__file__).with_name("build_catalog_database.py")
SPEC = importlib.util.spec_from_file_location("catalog_builder", SCRIPT)
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)


class CatalogFallbackTests(unittest.TestCase):
    def run_builder_with_source_failure(self, cached_text):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        output = Path(temp.name) / "catalog-database.js"
        image_dir = Path(temp.name) / "images"
        if cached_text is not None:
            output.write_text(cached_text, encoding="utf-8")
        with patch.object(BUILDER, "read_catalog", return_value=[{"id": 1, "code": "AKR", "name": "AKR"}]), \\
             patch.object(BUILDER, "OUT_JS", output), \\
             patch.object(BUILDER, "IMAGE_DIR", image_dir), \\
             patch.object(BUILDER, "fetch_source", side_effect=RuntimeError("upstream offline")):
            self.assertEqual(BUILDER.main(), 0)
        return output.read_text(encoding="utf-8")

    def test_preserves_last_known_good_catalog(self):
        cached = {"AKR": {"rarity": "Legendary", "image": "catalog-database-images/1.png"}}
        original = "window.SO2_CATALOG_DETAILS = " + json.dumps(cached) + ";\\n"
        result = self.run_builder_with_source_failure(original)
        self.assertEqual(result, original)

    def test_writes_valid_empty_catalog_when_no_cache_exists(self):
        result = self.run_builder_with_source_failure(None)
        prefix = "window.SO2_CATALOG_DETAILS = "
        self.assertTrue(result.startswith(prefix))
        self.assertEqual(json.loads(result[len(prefix):].strip().rstrip(";")), {})

    def test_replaces_corrupt_cache_with_valid_empty_catalog(self):
        result = self.run_builder_with_source_failure("not valid javascript")
        prefix = "window.SO2_CATALOG_DETAILS = "
        self.assertTrue(result.startswith(prefix))
        self.assertEqual(json.loads(result[len(prefix):].strip().rstrip(";")), {})


if __name__ == "__main__":
    unittest.main()
