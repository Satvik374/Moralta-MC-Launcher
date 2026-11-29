from PIL import Image, ImageDraw
import os

OUT = "build"
os.makedirs(OUT, exist_ok=True)

def render(size):
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # rounded dark square
    r = int(size * 0.1914)  # ~196/1024
    d.rounded_rectangle((0, 0, size - 1, size - 1), radius=r, fill=(20, 17, 15, 255))
    # M stroke
    stroke = max(2, int(size * 0.127))  # 130/1024
    # coordinates scaled from 1024 design
    s = size / 1024.0
    pts = [(250*s, 722*s), (250*s, 302*s), (512*s, 566*s), (774*s, 302*s), (774*s, 722*s)]
    # draw as polyline with round caps via line segments
    for a, b in zip(pts, pts[1:]):
        d.line([a, b], fill=(200, 123, 74, 255), width=stroke, joint="miter")
    # butt caps: trim by drawing nothing extra; acceptable
    return img

base = render(1024)
base.save(os.path.join(OUT, "icon.png"))

# ICO with standard Windows sizes
ico_sizes = [16, 24, 32, 48, 64, 128, 256]
ico_img = render(256)
ico_img.save(os.path.join(OUT, "icon.ico"), format="ICO", sizes=[(x, x) for x in ico_sizes])

# extra pngs
render(512).save(os.path.join(OUT, "icon-512.png"))
print("done", os.listdir(OUT))