# Adapted from FlacFlow for Cashflow, 2026-12-25. See docs/licenses/README.md.
import os
import unittest
from unittest.mock import patch

import channel
import edge_scope


class Channels(unittest.TestCase):
    def test_version(self):
        with patch.object(channel, "git", side_effect=["v2.0.0-beta\nv1.0.0", "7"]):
            self.assertEqual(
                channel.development_version("a" * 40), "1.0.0-dev.7+aaaaaaaaaaaa"
            )

    def test_first_edge_without_stable_tags(self):
        with patch.object(channel, "git", side_effect=["", "1"]):
            self.assertEqual(
                channel.development_version("a" * 40), "0.0.0-dev.1+aaaaaaaaaaaa"
            )

    @patch.object(edge_scope, "baseline", return_value="a" * 40)
    @patch.object(edge_scope.subprocess, "run")
    def test_docs_only(self, run, baseline):
        diff = run.return_value
        diff.returncode = 0
        diff.stdout = "docs/PRODUCT.md\0README.md\0"
        self.assertFalse(edge_scope.required("owner/app", "b" * 40))
        diff.stdout += "src/model.ts\0"
        self.assertTrue(edge_scope.required("owner/app", "b" * 40))
        diff.returncode = 1
        self.assertTrue(edge_scope.required("owner/app", "b" * 40))

    @patch.dict(os.environ, GITHUB_SHA="a" * 40, GITHUB_REPOSITORY="owner/app")
    @patch.object(channel, "Registry")
    @patch.object(channel, "git", return_value="a" * 40)
    def test_candidate_requires_same_manifest(self, git, registry):
        registry.return_value.verify.side_effect = ["digest-a", "digest-b"]
        with (
            patch("sys.argv", ["channel", "candidate"]),
            self.assertRaisesRegex(SystemExit, "Edge no longer points"),
        ):
            channel.main()

    def test_platforms(self):
        def index(*arches):
            return {
                "manifests": [
                    {"platform": {"os": "linux", "architecture": arch}}
                    for arch in arches
                ]
            }

        self.assertEqual(len(channel.verify_platforms(index("amd64", "arm64"))), 2)
        for arches in [("amd64",), ("amd64", "amd64")]:
            with self.assertRaises(ValueError):
                channel.verify_platforms(index(*arches))

    @patch.dict(os.environ, GITHUB_SHA="a" * 40, GITHUB_REPOSITORY="owner/app")
    @patch.object(channel, "Registry")
    @patch.object(channel, "git")
    @patch.object(channel.subprocess, "run")
    def test_stale_edge(self, run, git, registry):
        git.side_effect = ["a" * 40, "v1.0.0", "7", "b" * 40]
        with patch(
            "sys.argv", ["channel", "publish", "--version", "1.0.0-dev.7+aaaaaaaaaaaa"]
        ):
            channel.main()
        run.assert_not_called()

    @patch.dict(os.environ, GITHUB_SHA="a" * 40, GITHUB_REPOSITORY="owner/app")
    @patch.object(channel, "Registry")
    @patch.object(channel, "git")
    def test_wrong_tag(self, git, registry):
        git.side_effect = ["a" * 40, "b" * 40]
        with (
            patch("sys.argv", ["channel", "publish", "--version", "1.0.0"]),
            self.assertRaisesRegex(SystemExit, "tag mismatch"),
        ):
            channel.main()
        registry.return_value.verify.assert_not_called()

    @patch.dict(
        os.environ,
        GITHUB_SHA="a" * 40,
        GITHUB_REPOSITORY="owner/app",
        GITHUB_STEP_SUMMARY=os.devnull,
    )
    @patch.object(channel, "Registry")
    @patch.object(channel, "git")
    @patch.object(channel.subprocess, "run")
    def test_stable_aliases_keep_edge_separate(self, run, git, registry):
        git.side_effect = ["a" * 40, "a" * 40, "v1.2.3\nv1.0.0"]
        registry.return_value.verify.return_value = "sha256:digest"
        registry.return_value.read.return_value = ("sha256:digest", {})
        with patch("sys.argv", ["channel", "publish", "--version", "1.2.3"]):
            channel.main()
        registry.return_value.verify.assert_called_once_with("1.2.3", "a" * 40, "1.2.3")
        command = run.call_args.args[0]
        self.assertEqual(
            [arg for arg in command if arg.startswith("ghcr.io/")],
            ["ghcr.io/owner/app:" + tag for tag in ("stable", "latest", "1.2", "1")]
            + ["ghcr.io/owner/app@sha256:digest"],
        )
        self.assertEqual(registry.return_value.read.call_count, 4)

    @patch.dict(os.environ, GITHUB_SHA="a" * 40, GITHUB_REPOSITORY="owner/app")
    @patch.object(channel, "Registry")
    @patch.object(channel, "git")
    def test_older_stable_cannot_replace_newer(self, git, registry):
        git.side_effect = ["a" * 40, "a" * 40, "v1.2.4\nv1.2.3"]
        with (
            patch("sys.argv", ["channel", "publish", "--version", "1.2.3"]),
            self.assertRaisesRegex(SystemExit, "newer Stable"),
        ):
            channel.main()
        registry.return_value.verify.assert_not_called()
