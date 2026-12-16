"""Render the SimplySay SVG masters with ImageMagick 7 and package both downloads."""

from pathlib import Path
from subprocess import run
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


BRAND = Path(__file__).resolve().parents[1] / "docs" / "brand"


def render(source, output, size, *, opaque=False):
    # Render each target directly from its source so the favicon keeps its small-size cut.
    format_name = "PNG24" if opaque else "PNG32"
    run(
        [
            "magick", "-background", "none", "-size", size, f"RSVG:{source}",
            "-strip", f"{format_name}:{output}",
        ],
        cwd=BRAND,
        check=True,
    )


def archive(filename, entries):
    output = BRAND / "downloads" / filename
    output.parent.mkdir(exist_ok=True)
    with ZipFile(output, "w") as bundle:
        for name, data in sorted(entries.items()):
            # Fixed timestamps and permissions keep repeat exports stable.
            item = ZipInfo(name)
            item.create_system = 3
            item.external_attr = 0o100644 << 16
            bundle.writestr(item, data, compress_type=ZIP_DEFLATED)


def downloads():
    def assets(*patterns):
        files = {}
        for pattern in patterns:
            for path in BRAND.glob(pattern):
                data = path.read_bytes()
                if path.suffix in {".svg", ".html", ".webmanifest", ".txt", ".md"}:
                    data = data.replace(b"\r\n", b"\n")
                files[path.relative_to(BRAND).as_posix()] = data
        return files

    web = assets("apple-touch-icon.png", "favicon.ico", "favicon.svg",
                 "site.webmanifest", "icons/*.svg", "icons/*.png")
    full = web | assets("index.html", "preview.png", "applications.png",
                        "SimplySay-imagegen.txt", "artwork/*.svg", "artwork/*.png", "output/pdf/*.pdf")
    # The public page sits one level up, so its links lose the brand/ prefix inside the kit.
    page = (BRAND.parent / "brand.md").read_bytes().replace(b"\r\n", b"\n")
    for prefix in (b"](", b'src="', b'srcset="'):
        page = page.replace(prefix + b"brand/", prefix)
    full["README.md"] = page.replace(b"](../", b"](https://github.com/Shilo/SimplySay/blob/main/")
    archive("SimplySay-brand.zip", {f"SimplySay/{name}": data for name, data in full.items()})

    public = {f"SimplySay-web/public/{name}": data for name, data in web.items()}
    public["SimplySay-web/head.html"] = b"<link rel=\"icon\"" + full["README.md"].split(b"```html\n<link rel=\"icon\"", 1)[1].split(b"```", 1)[0]
    public["SimplySay-web/README.txt"] = (
        b"Copy the contents of public to your web root. Adjust the paths in head.html for nested pages.\n"
        b"For an existing PWA, merge only the icons array into your manifest. Keep the app ID, "
        b"start URL, scope and manifest link.\n"
    )
    archive("SimplySay-web-icons.zip", public)


def main():
    for name, size in [
        ("logo", "2714x512"),
        ("logo-dark", "2714x512"),
        ("stacked", "1540x1024"),
        ("symbol", "1024x1024"),
    ]:
        render(f"artwork/{name}.svg", f"artwork/{name}.png", size)

    favicons = []
    for size in (16, 32, 48):
        target = f"icons/favicon-{size}.png"
        render("favicon.svg", target, f"{size}x{size}")
        favicons.append(target)
    run(["magick", *favicons, "favicon.ico"], cwd=BRAND, check=True)

    render("icons/icon.svg", "apple-touch-icon.png", "180x180", opaque=True)
    for size in (192, 512, 1024):
        render("icons/icon.svg", f"icons/icon-{size}.png", f"{size}x{size}", opaque=True)
    for size in (192, 512):
        render("icons/maskable.svg", f"icons/maskable-{size}.png", f"{size}x{size}", opaque=True)
    downloads()


if __name__ == "__main__":
    main()
