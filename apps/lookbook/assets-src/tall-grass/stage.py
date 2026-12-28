"""Sets the kit of ash-drift, which every script of tall-grass builds with, onto the raw files of this directory."""

import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'ash-drift'))
import kit  # noqa: E402

kit.RAW = os.path.join(HERE, 'raw')
