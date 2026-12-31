#!/usr/bin/env python3
"""Packs a packaged Knarstrap folder into a release archive.

Usage: archive_release.py <built-dir> <output-archive> <target>

Windows and macOS get a .zip. Linux gets a .tar.gz with Unix permissions.
Symlinks and executable bits are kept in macOS and Linux archives.
"""

import os
import stat
import sys
import tarfile
import time
import zipfile

built_dir, archive, target = sys.argv[1:4]
root_name = "Knarstrap"


def archive_time():
    return time.localtime()[:6]


def walk_top_down(top):
    for folder, dirs, files in os.walk(top):
        dirs.sort()
        files.sort()
        yield folder, dirs, files


def rel_posix(path, base):
    rel = os.path.relpath(path, base)
    return "" if rel == "." else rel.replace(os.sep, "/")


def zip_add_file(zf, full_path, arc_name, mode):
    zi = zipfile.ZipInfo.from_file(full_path, arc_name)
    zi.create_system = 3
    zi.compress_type = zipfile.ZIP_DEFLATED
    zi.external_attr = ((stat.S_IFREG | mode) & 0xFFFF) << 16
    with open(full_path, "rb") as src, zf.open(zi, "w") as dst:
        while True:
            chunk = src.read(1024 * 1024)
            if not chunk:
                break
            dst.write(chunk)


def zip_add_dir(zf, arc_name):
    zi = zipfile.ZipInfo(arc_name.rstrip("/") + "/", date_time=archive_time())
    zi.create_system = 3
    zi.compress_type = zipfile.ZIP_STORED
    zi.external_attr = ((stat.S_IFDIR | 0o755) << 16) | 0x10
    zf.writestr(zi, b"")


def zip_add_symlink(zf, link_target, arc_name):
    zi = zipfile.ZipInfo(arc_name, date_time=archive_time())
    zi.create_system = 3
    zi.compress_type = zipfile.ZIP_STORED
    zi.external_attr = (stat.S_IFLNK | 0o777) << 16
    zf.writestr(zi, link_target.encode("utf-8"))


def build_zip_windows():
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zip_add_dir(zf, root_name)
        for folder, dirs, files in walk_top_down(built_dir):
            rel = rel_posix(folder, built_dir)
            base = root_name if not rel else f"{root_name}/{rel}"
            for name in dirs:
                zip_add_dir(zf, f"{base}/{name}")
            for name in files:
                zip_add_file(zf, os.path.join(folder, name), f"{base}/{name}", 0o644)


def build_zip_macos():
    with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        zip_add_dir(zf, root_name)
        for folder, dirs, files in walk_top_down(built_dir):
            rel = rel_posix(folder, built_dir)
            base = root_name if not rel else f"{root_name}/{rel}"
            for name in dirs:
                full = os.path.join(folder, name)
                if os.path.islink(full):
                    zip_add_symlink(zf, os.readlink(full), f"{base}/{name}")
                else:
                    zip_add_dir(zf, f"{base}/{name}")
            for name in files:
                full = os.path.join(folder, name)
                arc = f"{base}/{name}"
                if os.path.islink(full):
                    zip_add_symlink(zf, os.readlink(full), arc)
                    continue
                # Everything inside MacOS and Frameworks is a binary or helper.
                # Mark those files executable. Data files stay 0644.
                arc_inside = arc[len(root_name) + 1:]
                executable = "/Contents/MacOS/" in f"/{arc_inside}" or "/Contents/Frameworks/" in f"/{arc_inside}"
                zip_add_file(zf, full, arc, 0o755 if executable else 0o644)


def is_executable(full_path):
    try:
        with open(full_path, "rb") as f:
            head = f.read(4)
        return head.startswith(b"\x7fELF") or head.startswith(b"#!")
    except OSError:
        return False


def build_tar_linux():
    with tarfile.open(archive, "w:gz", compresslevel=6) as tf:
        root_info = tarfile.TarInfo(root_name)
        root_info.type = tarfile.DIRTYPE
        root_info.mode = 0o755
        root_info.mtime = int(time.time())
        tf.addfile(root_info)
        for folder, dirs, files in walk_top_down(built_dir):
            rel = rel_posix(folder, built_dir)
            base = root_name if not rel else f"{root_name}/{rel}"
            for name in dirs:
                full = os.path.join(folder, name)
                info = tf.gettarinfo(full, arcname=f"{base}/{name}")
                info.mode = 0o755
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                if info.isreg():
                    with open(full, "rb") as f:
                        tf.addfile(info, f)
                else:
                    tf.addfile(info)
            for name in files:
                full = os.path.join(folder, name)
                info = tf.gettarinfo(full, arcname=f"{base}/{name}")
                info.uid = info.gid = 0
                info.uname = info.gname = ""
                if info.issym() or info.islnk():
                    tf.addfile(info)
                elif info.isreg():
                    info.mode = 0o755 if is_executable(full) else 0o644
                    with open(full, "rb") as f:
                        tf.addfile(info, f)
                else:
                    tf.addfile(info)


if target == "win32-x64":
    build_zip_windows()
elif target.startswith("darwin-"):
    build_zip_macos()
elif target == "linux-x64":
    build_tar_linux()
else:
    raise SystemExit(f"Unknown target: {target}")

print(f"Archived {built_dir} -> {archive} ({os.path.getsize(archive) / 1048576:.1f} MB)")
