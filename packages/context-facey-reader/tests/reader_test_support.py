# SPDX-License-Identifier: MIT
# Copyright (c) 2026 David Thomason
# Modified from tests/reader_test_support.py of the herdr-context-facey mod (https://github.com/no-complect/herdr-context-facey): paths fit this package.
"""Import the copyable mod package without installing it into the test environment."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parents[1]))
