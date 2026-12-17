"""Ensure the superseded procedural draft cannot overwrite the active asset."""

import os
import subprocess
import tempfile


repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
generator = os.path.join(repo_root, "scripts", "make_static_snake.py")

with tempfile.TemporaryDirectory(prefix="slink-generator-guard-", dir="/tmp/opencode") as temp:
    result = subprocess.run(
        ["blender", "--background", "--python-exit-code", "1", "--python", generator],
        cwd=temp,
        capture_output=True,
        text=True,
        timeout=120,
    )
    expected_output = os.path.join(temp, "src", "assets", "models", "staticRattlesnake.glb")
    assert result.returncode != 0, "legacy generator unexpectedly ran with its dangerous default output"
    assert "explicit output path" in result.stdout + result.stderr
    assert not os.path.exists(expected_output), "legacy generator created/overwrote the default final asset"

print("legacy generator guard: passed")
