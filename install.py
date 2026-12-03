#!/usr/bin/env python3
"""Install, update, migrate or uninstall Herdr Mod Atlas without changing other mods."""
import argparse
from contextlib import contextmanager
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parent
NAME = "mod-atlas"
PACKAGE = "herdr-mod-atlas"
MARKER = ".mod-atlas-install.json"
LEGACY_NAME = "mod-inspector"
LEGACY_PACKAGE = "herdr-mod-inspector"
LEGACY_MARKER = ".mod-inspector-install.json"
SHORTCUT = "ctrl-shift-m"
_UNSET = object()


def read_bytes(path):
    if path.is_symlink():
        raise ValueError(f"Refusing a symbolic link: {path}")
    return path.read_bytes() if path.exists() else None


def write_json(path, value, expected=_UNSET):
    """Atomically replace JSON; an optional optimistic guard preserves newer edits."""
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                         prefix=".mod-atlas-", delete=False) as output:
            temp = Path(output.name)
            json.dump(value, output, ensure_ascii=False, indent=2)
            output.write("\n")
            output.flush()
            os.fsync(output.fileno())
        temp.chmod(path.stat().st_mode & 0o777 if path.exists() else 0o600)
        if expected is not _UNSET and read_bytes(path) != expected:
            raise ValueError("keys.json changed during installation; retry to merge the latest file.")
        temp.replace(path)
    finally:
        if temp is not None and temp.exists():
            temp.unlink()


def generated_file(path):
    """Herdr owns these editor support files and may rewrite them at any time."""
    name = Path(path).name
    return name == "jsconfig.json" or name.endswith(".d.ts")


def ignore_generated(folder, names):
    return {name for name in names if generated_file(name) and (Path(folder) / name).is_file()}


def file_hashes(folder, exclude_marker=False):
    result = {}
    if folder.is_symlink():
        raise ValueError(f"Refusing a symbolic-link mod directory: {folder}")
    for path in sorted(folder.rglob("*")):
        if path.is_symlink():
            raise ValueError(f"Refusing a symbolic link inside a mod: {path}")
        if path.is_file():
            relative = path.relative_to(folder).as_posix()
            if generated_file(path):
                continue
            if exclude_marker and relative == MARKER:
                continue
            result[relative] = hashlib.sha256(path.read_bytes()).hexdigest()
    return result


def owned_mod(folder, package, marker_name, *, required=False, force=False):
    if folder.is_symlink():
        raise ValueError(f"Refusing a symbolic-link mod directory: {folder}")
    if not folder.exists():
        return None
    marker_path = folder / marker_name
    try:
        marker = json.loads(read_bytes(marker_path) or b"null")
    except (ValueError, OSError):
        marker = None
    if not isinstance(marker, dict) or marker.get("package") != package:
        if required:
            raise ValueError(f"Existing directory is not owned by {PACKAGE}: {folder}")
        return None
    hashes = file_hashes(folder)
    expected = marker.get("files")
    if isinstance(expected, dict):
        # Tolerate markers written by earlier installers that included host files.
        expected = {name: digest for name, digest in expected.items() if not generated_file(name)}
        actual = {key: value for key, value in hashes.items() if key != marker_name}
        if expected != actual and not force:
            raise ValueError(f"Local modifications found in {folder}. Back up your changes or use --force.")
    return {"path": folder, "snapshot": hashes, "unverified": not isinstance(expected, dict)}


def target_name(action):
    if isinstance(action, str) and action.startswith("mod.open:"):
        return action[len("mod.open:"):]
    if isinstance(action, dict) and action.get("command") == "mod.open":
        args = action.get("args")
        name = args.get("name") if isinstance(args, dict) else None
        return name if isinstance(name, str) else None
    return None


def changed_keys(original, *, uninstall, no_shortcut, migrate):
    keys = json.loads(original) if original is not None else {}
    if not isinstance(keys, dict) or any(not isinstance(section, dict) for section in keys.values()):
        raise ValueError("keys.json must contain an object of key-binding section objects.")
    before = json.dumps(keys, sort_keys=True)
    removed_names = {NAME, LEGACY_NAME} if migrate else {NAME}
    for bindings in keys.values():
        for chord, action in list(bindings.items()):
            target = target_name(action)
            if uninstall and target in removed_names:
                del bindings[chord]
            elif migrate and target == LEGACY_NAME:
                if isinstance(action, str):
                    bindings[chord] = f"mod.open:{NAME}"
                else:
                    action["args"]["name"] = NAME
    if not uninstall and not no_shortcut:
        for section, bindings in keys.items():
            if SHORTCUT in bindings and target_name(bindings[SHORTCUT]) != NAME:
                raise ValueError(f"Ctrl+Shift+M is already bound in {section}; use --no-shortcut to keep it.")
        keys.setdefault("global", {})[SHORTCUT] = f"mod.open:{NAME}"
    return keys, json.dumps(keys, sort_keys=True) != before


@contextmanager
def install_lock(app):
    path = app / ".mod-atlas-install.lock"
    try:
        descriptor = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError as error:
        raise ValueError(f"Another installation may be running. If it stopped, remove {path} and retry.") from error
    try:
        with os.fdopen(descriptor, "w") as lock:
            lock.write(str(os.getpid()))
        yield
    finally:
        path.unlink(missing_ok=True)


def install(app, *, uninstall=False, no_shortcut=False, force=False, root=ROOT):
    app = Path(app).expanduser().resolve()
    root = Path(root).expanduser().resolve()
    source = root / "mods" / NAME
    mods_path = app / "mods"
    resolved_source = source.resolve()
    destination = mods_path / NAME
    if (app == resolved_source or resolved_source in app.parents
            or destination == resolved_source or destination in resolved_source.parents):
        raise ValueError("Source and installation directories overlap; choose a separate --app-home.")
    if mods_path.is_symlink():
        raise ValueError(f"Refusing a symbolic-link mods directory: {mods_path}")
    legacy_path = mods_path / LEGACY_NAME
    current = owned_mod(destination, PACKAGE, MARKER, required=True, force=force)
    legacy = owned_mod(legacy_path, LEGACY_PACKAGE, LEGACY_MARKER, force=force)
    existing = [item for item in (current, legacy) if item is not None]
    keys_path = app / "keys.json"
    original = read_bytes(keys_path)
    keys, keys_changed = changed_keys(original, uninstall=uninstall, no_shortcut=no_shortcut, migrate=bool(legacy))
    if uninstall and not existing and not keys_changed:
        return {"action": "unchanged", "message": "Herdr Mod Atlas is not installed."}
    version = None
    source_hashes = None
    if not uninstall:
        version = json.loads((root / "package.json").read_text(encoding="utf-8"))["version"]
        manifest_version = json.loads((source / "mod.json").read_text(encoding="utf-8"))["version"]
        if version != manifest_version:
            raise ValueError("package.json and mod.json versions do not match.")
        source_hashes = file_hashes(source)
        if MARKER in source_hashes:
            raise ValueError("Source directory contains an installation marker; use a clean checkout.")
        subprocess.run(["herdr-app", "check", str(source)], check=True, timeout=30)
    app.mkdir(parents=True, exist_ok=True)
    mods_path.mkdir(exist_ok=True)
    with install_lock(app):
        if read_bytes(keys_path) != original:
            raise ValueError("keys.json changed during validation; retry to merge the latest file.")
        for item in existing:
            if not item["path"].exists() or file_hashes(item["path"]) != item["snapshot"]:
                raise ValueError(f"Mod changed during validation: {item['path']}; retry.")
        if current is None and (destination.exists() or destination.is_symlink()):
            raise ValueError("The installation directory appeared during validation; retry.")
        if legacy is None and legacy_path.is_symlink():
            raise ValueError("The legacy installation directory became a symbolic link; retry.")
        backup_parent = app / "backups"
        if backup_parent.is_symlink() or (backup_parent / NAME).is_symlink():
            raise ValueError("Refusing a symbolic-link backup directory.")
        backup = backup_parent / NAME / datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
        backup.mkdir(parents=True)
        if original is not None:
            shutil.copy2(keys_path, backup / "keys.json")
        for item in existing:
            shutil.copytree(item["path"], backup / item["path"].name)
        write_json(backup / "backup.json", {"package": PACKAGE, "version": version,
                   "keys_existed": original is not None, "mods": [item["path"].name for item in existing]})
        transaction = Path(tempfile.mkdtemp(prefix=".mod-atlas-stage-", dir=mods_path))
        displaced = []
        installed = False
        committed = False
        try:
            staged = transaction / NAME
            if not uninstall:
                shutil.copytree(source, staged, ignore=ignore_generated)
                if file_hashes(staged) != source_hashes or file_hashes(source) != source_hashes:
                    raise ValueError("Source files changed during installation; retry.")
                write_json(staged / MARKER, {"package": PACKAGE, "version": version, "files": source_hashes})
            if read_bytes(keys_path) != original:
                raise ValueError("keys.json changed during installation; retry to merge the latest file.")
            for item in existing:
                path = item["path"]
                if file_hashes(path) != item["snapshot"]:
                    raise ValueError(f"Mod changed during installation: {path}; retry.")
                previous = transaction / (path.name + "-previous")
                path.replace(previous)
                displaced.append((path, previous))
            if not uninstall:
                staged.replace(destination)
                installed = True
            if keys_changed:
                write_json(keys_path, keys, expected=original)
            elif read_bytes(keys_path) != original:
                raise ValueError("keys.json changed during installation; retry to merge the latest file.")
            committed = True
        finally:
            if not committed:
                if installed:
                    shutil.rmtree(destination)
                for path, previous in reversed(displaced):
                    if previous.exists():
                        previous.replace(path)
            # Keep rollback material in place if rollback itself fails.
            shutil.rmtree(transaction, ignore_errors=True)
        return {"action": "uninstalled" if uninstall else "installed", "version": version,
                "destination": str(destination), "backup": str(backup),
                "migrated": bool(legacy) and not uninstall,
                "unverified_previous": any(item["unverified"] for item in existing),
                "shortcut": target_name(keys.get("global", {}).get(SHORTCUT)) == NAME}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--app-home", type=Path, default=os.environ.get("HERDR_APP_HOME", str(Path.home() / ".config/herdr-app")),
                        help="Herdr App configuration directory (also HERDR_APP_HOME)")
    parser.add_argument("--uninstall", action="store_true", help="remove only owned Mod Atlas/legacy installs and their open bindings")
    parser.add_argument("--no-shortcut", action="store_true", help="do not add Ctrl+Shift+M; preserve unrelated bindings")
    parser.add_argument("--force", action="store_true", help="back up and replace locally edited owned files")
    args = parser.parse_args(argv)
    result = install(args.app_home, uninstall=args.uninstall, no_shortcut=args.no_shortcut, force=args.force)
    if result["action"] == "unchanged":
        print(result["message"])
        return
    print(f"Herdr Mod Atlas {result['action']}: {result['destination']}\nBackup: {result['backup']}")
    if result["migrated"]:
        print("Migrated the owned Mod Inspector installation and its open bindings.")
    if result["unverified_previous"]:
        print("Previous install has no file hashes; its original files are preserved in the backup.")
    if result["action"] == "installed":
        print("Shortcut: Ctrl+Shift+M" if result["shortcut"] else "Open from Herdr's command palette: Mod Atlas")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, KeyError, OSError, subprocess.SubprocessError) as error:
        raise SystemExit(str(error)) from error
