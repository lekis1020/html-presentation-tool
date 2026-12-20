#!/usr/bin/env python3
"""Build an offline presentation HTML file from a deck fragment."""

from __future__ import annotations

import argparse
import base64
import html
from html.parser import HTMLParser
import os
from pathlib import Path
import re
import sys
import tempfile
from urllib.parse import urlsplit


TOOL_DIR = Path(__file__).resolve().parent
SOURCE_DIR = TOOL_DIR / "src"
PLACEHOLDERS = {
    "<!-- DECK -->": "shell.html",
    "/* THEME */": "theme.css",
    "/* FONTS */": "fonts.css",
    "/* RUNTIME */": "presenter.js",
}
VOID_ELEMENTS = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}


class BuildError(Exception):
    """An input cannot produce a self-contained presentation."""


def text_file(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except OSError as error:
        raise BuildError(f"Cannot read {path}: {error.strerror}") from error


def raster_mime(path: Path, content: bytes) -> str:
    extension_mimes = {
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".gif": "image/gif",
        ".webp": "image/webp",
        ".bmp": "image/bmp",
    }
    mime = extension_mimes.get(path.suffix.lower())
    if mime is None:
        raise BuildError(
            f"Image must be a supported raster file (.png, .jpg, .jpeg, .gif, .webp, .bmp): {path}"
        )
    valid = {
        "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg": content.startswith(b"\xff\xd8\xff"),
        "image/gif": content.startswith((b"GIF87a", b"GIF89a")),
        "image/webp": len(content) >= 12 and content.startswith(b"RIFF") and content[8:12] == b"WEBP",
        "image/bmp": content.startswith(b"BM"),
    }
    if not valid[mime]:
        raise BuildError(f"Image contents do not match its raster file type: {path}")
    return mime


def data_url(image_path: Path) -> str:
    try:
        content = image_path.read_bytes()
    except OSError as error:
        raise BuildError(f"Cannot read image {image_path}: {error.strerror}") from error
    mime = raster_mime(image_path, content)
    encoded = base64.b64encode(content).decode("ascii")
    return f"data:{mime};base64,{encoded}"


def local_image_data_url(source: str, deck_directory: Path) -> str:
    if source.startswith("data:"):
        return source
    parts = urlsplit(source)
    if parts.scheme or parts.netloc:
        raise BuildError(f"External image source is not allowed in an offline deck: {source}")
    if parts.query or parts.fragment:
        raise BuildError(f"Image source must be a plain local path without query or fragment: {source}")
    if not parts.path or Path(parts.path).is_absolute():
        raise BuildError(f"Image source must be a relative local path: {source}")
    asset_path = (deck_directory / parts.path).resolve()
    return data_url(asset_path)


class DeckParser(HTMLParser):
    """Validate a deck fragment while rewriting only parsed img elements."""

    def __init__(self, document: str, deck_directory: Path) -> None:
        super().__init__(convert_charrefs=False)
        self.document = document
        self.deck_directory = deck_directory
        self.line_offsets = [0]
        self.line_offsets.extend(index + 1 for index, char in enumerate(document) if char == "\n")
        self.cursor = 0
        self.parts: list[str] = []
        self.stack: list[str] = []
        self.slide_ids: set[str] = set()
        self.slide_count = 0

    def _offset(self) -> int:
        line, column = self.getpos()
        return self.line_offsets[line - 1] + column

    def _validate_slide(self, attrs: list[tuple[str, str | None]]) -> None:
        identifier = dict(attrs).get("id")
        if identifier is None or not identifier.strip():
            raise BuildError("Each top-level <article class=\"slide\"> needs a nonempty id attribute.")
        if identifier in self.slide_ids:
            raise BuildError(f"Duplicate top-level slide id: {identifier}")
        self.slide_ids.add(identifier)
        self.slide_count += 1

    def _rewrite_image(self, raw: str, attrs: list[tuple[str, str | None]]) -> str:
        names = [name.lower() for name, _ in attrs]
        if "srcset" in names:
            raise BuildError("img srcset is unsupported. Use one local raster image per <img> for offline output.")
        source_positions = [index for index, name in enumerate(names) if name == "src"]
        if not source_positions:
            return raw
        if len(source_positions) > 1:
            raise BuildError("img must have only one src attribute.")
        source_index = source_positions[0]
        source = attrs[source_index][1]
        if source is None or not source:
            raise BuildError("img src must be a nonempty local raster path or data URL.")
        replacement = local_image_data_url(source, self.deck_directory)
        if replacement == source:
            return raw
        elements = ["<img"]
        for index, (name, value) in enumerate(attrs):
            if value is None:
                elements.append(f" {name}")
            else:
                if index == source_index:
                    value = replacement
                elements.append(f' {name}="{html.escape(value, quote=True)}"')
        elements.append(" />" if raw.rstrip().endswith("/>") else ">")
        return "".join(elements)

    def _handle_start(self, tag: str, attrs: list[tuple[str, str | None]], self_closing: bool) -> None:
        start = self._offset()
        raw = self.get_starttag_text()
        if raw is None:
            return
        self.parts.append(self.document[self.cursor:start])
        if tag.lower() == "img":
            raw = self._rewrite_image(raw, attrs)
        self.parts.append(raw)
        self.cursor = start + len(self.get_starttag_text())
        if tag.lower() == "article" and not self.stack and "slide" in (dict(attrs).get("class") or "").split():
            self._validate_slide(attrs)
        tag = tag.lower()
        if not self_closing and tag not in VOID_ELEMENTS:
            self.stack.append(tag)

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._handle_start(tag, attrs, False)

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self._handle_start(tag, attrs, True)

    def handle_endtag(self, tag: str) -> None:
        tag = tag.lower()
        for index in range(len(self.stack) - 1, -1, -1):
            if self.stack[index] == tag:
                del self.stack[index:]
                return

    def transformed(self) -> str:
        self.feed(self.document)
        self.close()
        self.parts.append(self.document[self.cursor:])
        if self.slide_count == 0:
            raise BuildError("Deck needs at least one top-level <article class=\"slide\">.")
        return "".join(self.parts)


def inline_images(deck: str, deck_path: Path) -> str:
    return DeckParser(deck, deck_path.parent).transformed()


def build(deck_path: Path, output_path: Path) -> None:
    if deck_path == output_path:
        raise BuildError("Input deck and output presentation must be different files.")
    if output_path == Path(__file__).resolve() or SOURCE_DIR in output_path.parents:
        raise BuildError("Output must not overwrite the presentation tool source files.")
    deck = text_file(deck_path)
    replacements = {
        "<!-- DECK -->": inline_images(deck, deck_path),
        "/* THEME */": text_file(SOURCE_DIR / "theme.css"),
        "/* FONTS */": text_file(SOURCE_DIR / "fonts.css"),
        "/* RUNTIME */": text_file(SOURCE_DIR / "presenter.js"),
    }
    template = text_file(SOURCE_DIR / "shell.html")
    for placeholder in PLACEHOLDERS:
        if template.count(placeholder) != 1:
            raise BuildError(f"Template must contain exactly one {placeholder}")
    pattern = re.compile("|".join(re.escape(placeholder) for placeholder in PLACEHOLDERS))
    result = pattern.sub(lambda match: replacements[match.group(0)], template)

    output_path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary_name = tempfile.mkstemp(prefix=".presentation-", suffix=".html", dir=output_path.parent)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="") as temporary:
            temporary.write(result)
        Path(temporary_name).replace(output_path)
    except OSError as error:
        Path(temporary_name).unlink(missing_ok=True)
        raise BuildError(f"Cannot write {output_path}: {error.strerror}") from error


def main() -> int:
    parser = argparse.ArgumentParser(description="Build an offline presentation from a deck fragment.")
    parser.add_argument("deck", type=Path, help="HTML fragment containing article.slide elements")
    parser.add_argument("output", type=Path, help="Generated standalone presentation HTML")
    arguments = parser.parse_args()
    try:
        build(arguments.deck.resolve(), arguments.output.resolve())
    except BuildError as error:
        print(f"build.py: error: {error}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
