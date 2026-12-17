from PIL import Image, ImageDraw, ImageFont

W, H = 1200, 630
BG = "#F6F1E7"
CARD = "#FFFCF4"
INK = "#1A1917"
INK2 = "#3B3730"
MUTED = "#746B5A"
FAINT = "#9C9280"
LINE = "#E1D6C0"
RED = "#D9381E"
INDIGO = "#1D3557"
BRASS = "#B58938"

REG = "/usr/share/fonts/pickle-hwp/NotoSansCJKkr-Regular.ttf"
SERIF = "/usr/share/fonts/pickle-hwp/NotoSerifCJKkr-Regular.ttf"


def f(size, path=REG):
    return ImageFont.truetype(path, size)


def hex2rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def mix(c1, c2, t):
    a, b = hex2rgb(c1), hex2rgb(c2)
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def spaced(d, xy, text, font, fill, gap=3, sw=0):
    x, y = xy
    for ch in text:
        d.text((x, y), ch, font=font, fill=fill, stroke_width=sw, stroke_fill=fill)
        x += d.textlength(ch, font=font) + gap
    return x


def spaced_width(d, text, font, gap=3):
    return sum(d.textlength(ch, font=font) + gap for ch in text) - gap


img = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(img)

# ---- 세이가이하 물결 (아주 옅게, 아래쪽)
wave = mix(BG, INDIGO, 0.05)
r = 26
step = 52
row = 0
y = 528
while y < H + step:
    off = (row % 2) * (step // 2)
    x = -step + off
    while x < W + step:
        for k in (1.0, 0.72, 0.45, 0.2):
            rr = r * k
            d.arc([x - rr, y - rr, x + rr, y + rr], 180, 360, fill=wave, width=1)
        x += step
    row += 1
    y += r

# ---- 로고 / 낙관
d.rounded_rectangle([72, 68, 118, 114], radius=4, fill=RED)
d.text((80, 73), "旅", font=f(30, SERIF), fill="#FFF9F0")
spaced(d, (134, 78), "TABI CART", f(22), INK, gap=5, sw=1)
spaced(d, (134, 106), "日本の買い物 · 免税計算機", f(15, SERIF), MUTED, gap=2)

# ---- 헤드라인
d.text((70, 158), "일본 쇼핑은", font=f(62), fill=INK, stroke_width=2, stroke_fill=INK)

hy = 236
x = 70
bx0 = x
d.text((x, hy), "免税", font=f(52, SERIF), fill="#FFF9F0")
tw = d.textlength("免税", font=f(52, SERIF))
d.rounded_rectangle([bx0 - 2, hy + 4, bx0 + tw + 14, hy + 68], radius=4, fill=RED)
d.text((bx0 + 5, hy + 6), "免税", font=f(52, SERIF), fill="#FFF9F0")
x = bx0 + tw + 26
d.text((x, hy), "까지 한 번에.", font=f(62), fill=INK, stroke_width=2, stroke_fill=INK)

# ---- 서브 문구
d.text((72, 342), "돈키호테·편의점 인기 품목을 탭으로 담으면", font=f(23), fill=MUTED)
d.text((72, 378), "엔화 결제 금액과 면세까지 남은 금액이 바로 나옵니다.", font=f(23), fill=MUTED)

# ---- 팩트
d.line([72, 442, 660, 442], fill=LINE, width=1)
fx = 72
for big, small in (("5,000엔", "면세 기준(세전)"), ("1탭", "인기 품목 담기"), ("무료", "가입 없이")):
    d.text((fx, 462), big, font=f(27), fill=INK, stroke_width=1, stroke_fill=INK)
    d.text((fx, 502), small, font=f(16), fill=MUTED)
    fx += 198

# ---- 승차권 카드
cx, cy, cw, ch = 706, 96, 424, 322
rgt = cx + cw - 30
d.rounded_rectangle([cx, cy, cx + cw, cy + ch], radius=14, fill=CARD, outline="#DCCFB6", width=1)
# 상단 인디고 띠
d.rounded_rectangle([cx, cy, cx + cw, cy + 42], radius=14, fill=INDIGO)
d.rectangle([cx, cy + 28, cx + cw, cy + 42], fill=INDIGO)
spaced(d, (cx + 26, cy + 13), "TABI CART 旅券", f(12, SERIF), "#F1EBDD", gap=2)
no = "No. 2026.12.17"
d.text((rgt - d.textlength(no, font=f(12)), cy + 13), no, font=f(12), fill="#F1EBDD")

d.text((cx + 26, cy + 66), "今日の円相場", font=f(17, SERIF), fill=INDIGO)

d.text((cx + 24, cy + 100), "100円 =", font=f(15, SERIF), fill=MUTED)
d.text((cx + 96, cy + 92), "834.9", font=f(54, SERIF), fill=INK)
d.text((cx + 96 + d.textlength("834.9", font=f(54, SERIF)) + 8, cy + 130), "원", font=f(18), fill=INK2)
d.text((cx + 26, cy + 162), "1엔 8.349원  ·  12/17 20:41 갱신", font=f(13), fill=MUTED)

# 절취선 + 펀치 구멍
py = cy + 186
xx = cx + 20
while xx < cx + cw - 20:
    d.line([xx, py, xx + 8, py], fill="#CBBC9E", width=2)
    xx += 16
d.ellipse([cx - 9, py - 9, cx + 9, py + 9], fill=BG, outline="#DCCFB6", width=1)
d.ellipse([cx + cw - 9, py - 9, cx + cw + 9, py + 9], fill=BG, outline="#DCCFB6", width=1)

d.text((cx + 26, py + 22), "내 카드 환율로 바꾸기", font=f(13), fill=INK2)
d.rounded_rectangle([cx + 26, py + 46, cx + cw - 108, py + 84], radius=8, fill="#FFFEF9", outline=LINE, width=1)
d.text((cx + 38, py + 57), "예: 8.52", font=f(14), fill="#B7AD99")
d.rounded_rectangle([cx + cw - 100, py + 46, cx + cw - 26, py + 84], radius=8, fill=INDIGO)
d.text((cx + cw - 88, py + 57), "적용", font=f(14), fill="#FBF6E9")

# 免税 낙관
sx, sy, sr = cx + cw - 64, cy + 132, 52
d.ellipse([sx - sr, sy - sr, sx + sr, sy + sr], outline=RED, width=2)
d.ellipse([sx - sr + 7, sy - sr + 7, sx + sr - 7, sy + sr - 7], outline=RED, width=1)
for i, ch in enumerate("免税"):
    d.text((sx - 13, sy - 34 + i * 30), ch, font=f(26, SERIF), fill=RED)

# ---- 푸터
d.line([72, 566, 1128, 566], fill=LINE, width=1)
d.text((72, 584), "channe9079-lab.github.io/japan-cart", font=f(17), fill=FAINT)
jp = "いい旅を。"
d.text((1128 - d.textlength(jp, font=f(17, SERIF)), 583), jp, font=f(17, SERIF), fill=mix(BG, RED, 0.5))

img.save("work/japan-cart-web/assets/og.png", optimize=True)
print("saved", img.size)
