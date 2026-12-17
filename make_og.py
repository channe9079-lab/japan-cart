from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG = "#F7F5F0"
INK = "#141414"
MUTED = "#6F6A60"
LINE = "#E2DBCC"
RED = "#D9381E"
CARD = "#FFFDF9"

REG = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
MONO = "/usr/share/fonts/pickle-hwp/NotoSansMonoCJKkr-Regular.ttf"


def f(size, path=REG):
    return ImageFont.truetype(path, size)


def spaced(d, xy, text, font, fill, gap=3, sw=0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill, stroke_width=sw, stroke_fill=fill)
        x += d.textlength(ch, font=font) + gap
    return x


img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

# ---- seal / brand
d.rounded_rectangle([80, 74, 122, 116], radius=8, outline=RED, width=2)
d.text((93, 82), "旅", font=f(24), fill=RED)
spaced(d, (134, 88), "TABI CART", f(21), INK, gap=4, sw=1)

# ---- headline
d.text((78, 170), "일본 쇼핑은", font=f(64), fill=INK, stroke_width=2, stroke_fill=INK)
d.text((78, 246), "면세까지 한 번에.", font=f(64), fill=INK, stroke_width=2, stroke_fill=INK)
tw = d.textlength("면세", font=f(64))
d.rectangle([80, 318, 80 + 128, 322], fill=RED)

# ---- sub
d.text((80, 360), "돈키호테·편의점 인기 품목을 탭으로 담으면", font=f(24), fill=MUTED)
d.text((80, 398), "엔화 결제 금액과 면세까지 남은 금액이 바로 나옵니다.", font=f(24), fill=MUTED)

# ---- facts
d.line([80, 470, 660, 470], fill=LINE, width=1)
fx = 80
for big, small in (("5,000엔", "면세 기준(세전)"), ("1탭", "인기 품목 담기"), ("무료", "가입 없이")):
    d.text((fx, 492), big, font=f(28), fill=INK, stroke_width=1, stroke_fill=INK)
    d.text((fx, 532), small, font=f(17), fill=MUTED)
    fx += 196

# ---- card mock
cx, cy, cw, ch = 712, 96, 408, 432
r = cx + cw - 28
d.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=18, fill=CARD, outline=LINE, width=1)
lx = cx + 26
d.text((lx, cy + 22), "내 리스트", font=f(21), fill=INK, stroke_width=1, stroke_fill=INK)
d.text((r - d.textlength("3개", font=f(16)), cy + 27), "3개", font=f(16), fill=MUTED)

rows = [("동전파스", "¥2,988"), ("카베진 α", "¥3,240"), ("휴족시간 18매", "¥1,794")]
ry = cy + 70
for name, price in rows:
    d.text((lx, ry), name, font=f(19), fill=INK)
    d.text((r - d.textlength(price, font=f(19)), ry), price, font=f(19), fill=INK)
    d.line([lx, ry + 32, r, ry + 32], fill="#EDE7DA", width=1)
    ry += 50

# total
d.text((lx, ry + 4), "세전 합계", font=f(17), fill=MUTED)
d.text((r - d.textlength("¥7,293", font=f(18)), ry + 4), "¥7,293", font=f(18), fill="#3A362F")

# gauge
gy = ry + 40
d.text((lx, gy), "면세 조건 달성", font=f(17), fill=RED, stroke_width=1, stroke_fill=RED)
d.text((r - d.textlength("100%", font=f(15)), gy + 2), "100%", font=f(15), fill=MUTED)
d.rounded_rectangle([lx, gy + 28, r, gy + 35], radius=4, fill="#E3DCCB")
d.rounded_rectangle([lx, gy + 28, r, gy + 35], radius=4, fill=RED)

# pay block
by = gy + 54
d.rounded_rectangle([lx, by, r, by + 92], radius=14, fill=INK)
d.text((lx + 20, by + 15), "면세 적용 시 결제", font=f(15), fill="#A9A395")
d.text((lx + 20, by + 38), "¥7,293", font=f(32), fill="#FBF8F1", stroke_width=1, stroke_fill="#FBF8F1")
d.text((lx + 20 + d.textlength("¥7,293", font=f(32)) + 10, by + 54), "약 60,900원", font=f(15), fill="#CFC9BA")

label = "4,900원 절약"
bw = d.textlength(label, font=f(15)) + 26
d.rounded_rectangle([r - 18 - bw, by + 10, r - 18, by + 42], radius=16, fill=RED)
d.text((r - 18 - bw + 13, by + 16), label, font=f(15), fill="#FFFFFF")

# ---- footer
d.line([80, 566, 1120, 566], fill=LINE, width=1)
d.text((80, 584), "channe9079-lab.github.io/japan-cart", font=f(18), fill="#96907F")
rt = "엔화 환율 자동 · 세전/세후 전환 · 리스트 저장·공유"
d.text((1120 - d.textlength(rt, font=f(18)), 584), rt, font=f(18), fill="#96907F")

img.save("work/japan-cart-web/assets/og.png", optimize=True)
print("saved", img.size)
