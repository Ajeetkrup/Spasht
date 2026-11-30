"""Bootstrap bundled 64-bit Python 3.13 dependencies inside the NVDA add-on package."""

from __future__ import annotations

import os
import sys
from pathlib import Path

_BOOTSTRAPPED = False
_DLL_HANDLES: list[object] = []


def package_dir() -> Path:
    return Path(__file__).resolve().parent


def ensure_vendor_libs() -> Path:
    """Append the add-on's private `lib/` directory to `sys.path` and Windows DLL search dirs."""
    global _BOOTSTRAPPED
    lib_dir = package_dir() / "lib"
    if _BOOTSTRAPPED:
        return lib_dir

    if lib_dir.is_dir():
        lib_str = str(lib_dir)
        if lib_str not in sys.path:
            # Append so NVDA's own stdlib/packages always take precedence.
            sys.path.append(lib_str)

        add_dll_dir = getattr(os, "add_dll_directory", None)
        if add_dll_dir is not None:
            for candidate in (
                lib_dir,
                lib_dir / "onnxruntime" / "capi",
                lib_dir / "numpy.libs",
            ):
                if candidate.is_dir():
                    try:
                        _DLL_HANDLES.append(add_dll_dir(str(candidate)))
                    except OSError:
                        pass

    _BOOTSTRAPPED = True
    return lib_dir
