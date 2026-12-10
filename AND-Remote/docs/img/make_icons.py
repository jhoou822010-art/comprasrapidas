"""Gera os ícones do AND Remote (Windows .ico e logo PNG). Uso: python3 docs/img/make_icons.py"""
from PIL import Image, ImageDraw

def icon(size, dot=None):
    S = size * 4
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        t = y / (S - 1)
        gd.line([(0, y), (S, y)], fill=(int(0x30 * (1 - t)), int(0x3F + (0xA8 - 0x3F) * t), int(0x9F + (0x96 - 0x9F) * t), 255))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * 0.22), fill=255)
    img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)
    u = S / 100
    d.polygon([(28*u, 26*u), (28*u, 80*u), (41*u, 67*u), (50*u, 86*u), (59*u, 82*u), (50*u, 63*u), (68*u, 63*u)], fill="white")
    for r in (13, 25):
        d.arc([62*u - r*u, 40*u - r*u, 62*u + r*u, 40*u + r*u], start=-90, end=0, fill=(255, 255, 255, 235), width=int(6*u))
    if dot:
        d.ellipse([S*0.66, S*0.66, S*0.98, S*0.98], fill=dot, outline="white", width=int(4*u))
    return img.resize((size, size), Image.LANCZOS)

if __name__ == "__main__":
    res = "windows/src/AndRemote.Desktop/Resources/"
    icon(256).save(res + "app.ico", sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64, 128, 256)])
    icon(256, (46, 204, 113, 255)).save(res + "connected.ico", sizes=[(s, s) for s in (16, 20, 24, 32, 40, 48, 64)])
    icon(512).save("docs/img/logo.png")
    icon(150).save("windows/installer/logo150.png")
