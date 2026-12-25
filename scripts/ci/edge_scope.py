# Adapted from FlacFlow for Cashflow, 2026-12-25. See docs/licenses/README.md.
"""Compare with the last published Edge, including pushes superseded while building."""

import os
import subprocess
from http.client import HTTPException

from channel import SHA, Registry, verify_platforms


def baseline(repo):
    registry = Registry(repo)
    _, index = registry.read("manifests/edge")
    image = verify_platforms(index)[0]
    _, manifest = registry.read("manifests/" + image["digest"])
    _, config = registry.read("blobs/" + manifest["config"]["digest"])
    env = dict(s.split("=", 1) for s in config["config"]["Env"] if "=" in s)
    sha = env["CASHFLOW_COMMIT"]
    if not SHA.fullmatch(sha):
        raise ValueError("Invalid Edge revision")
    registry.verify("edge", sha)
    return sha


def required(repo, head):
    try:
        base = baseline(repo)
    except (HTTPException, KeyError, TypeError, ValueError, OSError):
        print("No verified Edge baseline. Building the current revision.")
        return True
    diff = subprocess.run(
        ["git", "diff", "--no-renames", "--name-only", "-z", base, head],
        capture_output=True,
        text=True,
        check=False,
    )
    if diff.returncode or not diff.stdout:
        return True
    paths = diff.stdout.rstrip("\0").split("\0")
    return any(
        not (
            path.startswith(("docs/", ".agents/"))
            or ("/" not in path and path.endswith(".md"))
        )
        for path in paths
    )


if __name__ == "__main__":
    build = os.environ["GITHUB_EVENT_NAME"] != "push" or required(
        os.environ["GITHUB_REPOSITORY"].lower(), os.environ["GITHUB_SHA"]
    )
    with open(os.environ["GITHUB_OUTPUT"], "a") as out:
        print(f"app={str(build).lower()}", file=out)
    if not build:
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
            print(
                "No container inputs changed since the verified Edge image.",
                file=summary,
            )
