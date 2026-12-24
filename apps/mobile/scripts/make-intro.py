"""로딩 화면 그림(assets/images/intro.png): 앱 아이콘의 졸라맨이 제자리에서 뛰는 16장.

머리·땀·몸통은 아이콘 그대로 가만히 있고 팔다리만 움직인다. 첫 장이 아이콘과 같은 자세다.
8칸 × 2줄로 붙여 한 장으로 만들고, intro.tsx가 한 칸씩 넘긴다. 아이콘을 바꾸면 관절 위치도 다시 맞춘다.
python3 scripts/make-intro.py   (apps/mobile 에서 실행, numpy·opencv-python 필요)
"""
from pathlib import Path

import cv2
import numpy as np

IMAGES = Path(__file__).resolve().parent.parent / 'assets' / 'images'
FRAMES, COLS = 16, 8
CELL = 320  # 한 칸 픽셀
VIEW = 1070  # 한 칸에 담는 범위 (아이콘 1024 기준, 아이콘 한가운데가 칸 한가운데)
SS = 4  # 크게 그린 뒤 줄여서 테두리를 매끈하게

# 아이콘에서 잰 관절 위치와 길이
SHOULDER, HIP = (574, 412), (472, 640)
SPINE = [(574, 412), (538, 458), (508, 512), (486, 572), (474, 640)]
THIGH, SHIN, UPPER, FORE = 172, 168, 143, 145
HEAD = [(540, 60), (900, 60), (900, 280), (815, 330), (775, 430), (740, 465), (690, 465), (604, 422), (566, 398), (546, 384), (515, 352), (480, 320), (250, 330), (250, 90)]  # 머리와 땀이 든 범위

icon = cv2.imread(str(IMAGES / 'icon.png')).astype(np.float32)
bg = icon[0, 0].copy()
alpha = np.clip(np.abs(icon - bg).max(axis=2) / 200, 0, 1)
alpha *= cv2.fillPoly(np.zeros(icon.shape[:2], np.float32), [np.array(HEAD)], 1.0)
# 테두리 안쪽(혀처럼 배경과 비슷한 색도)은 꽉 채운다
outline, _ = cv2.findContours((alpha > 0.6).astype(np.uint8), cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)
alpha = np.maximum(alpha, cv2.drawContours(np.zeros_like(alpha), outline, -1, 1.0, -1))

scale = CELL * SS / VIEW
at = lambda p: (np.array(p, np.float64) - 512) * scale + CELL * SS / 2
A = np.float32([[scale, 0, (CELL * SS) / 2 - 512 * scale], [0, scale, (CELL * SS) / 2 - 512 * scale]])
size = (CELL * SS, CELL * SS)
head = cv2.warpAffine(icon, A, size, flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
head_a = np.clip(cv2.warpAffine(alpha, A, size, flags=cv2.INTER_LINEAR), 0, 1)[..., None]


def toward(p, deg, length):
    """p에서 length만큼. 0도 = 아래, +90도 = 앞(오른쪽)"""
    r = np.radians(deg)
    return (p[0] + np.sin(r) * length, p[1] + np.cos(r) * length)


def line(im, pts, width):
    pts = [tuple(int(round(v)) for v in at(p)) for p in pts]
    for a, b in zip(pts, pts[1:]):
        cv2.line(im, a, b, (0, 0, 0), int(round(width * scale)))
    for p in pts:
        cv2.circle(im, p, int(round(width * scale / 2)), (0, 0, 0), -1)


def blob(im, c, axes, deg):
    c = tuple(int(round(v)) for v in at(c))
    cv2.ellipse(im, c, tuple(int(round(v * scale)) for v in axes), 90 - deg, 0, 360, (0, 0, 0), -1)


def leg(im, phase):
    s, c = np.sin(phase), np.cos(phase)
    thigh = 12 + 52 * s
    shin = thigh - (59 + 36 * c - 20 * s)
    knee = toward(HIP, thigh, THIGH)
    ankle = toward(knee, shin, SHIN)
    line(im, [HIP, knee, ankle], 38)
    foot = shin + 80 + 14 * s
    blob(im, toward(ankle, foot, 42), (62, 27), foot)


def arm(im, phase):
    s = np.sin(phase)
    upper = -30 + 78 * s
    fore = upper + 65 + 5 * s
    elbow = toward(SHOULDER, upper, UPPER)
    hand = toward(elbow, fore, FORE)
    line(im, [SHOULDER, elbow, hand], 34)
    blob(im, toward(hand, fore, 14), (43, 38), fore)
    blob(im, toward(hand, fore + 90, 26), (24, 18), fore)


sheet = np.zeros((CELL * (FRAMES // COLS), CELL * COLS, 3), np.uint8)
for i in range(FRAMES):
    ph = np.pi / 2 + 2 * np.pi * i / FRAMES
    im = np.full((CELL * SS, CELL * SS, 3), bg, np.uint8)
    leg(im, ph), leg(im, ph + np.pi), arm(im, ph), arm(im, ph + np.pi)
    line(im, SPINE, 42)
    out = im.astype(np.float32) * (1 - head_a) + head * head_a
    out = cv2.resize(np.clip(out, 0, 255).astype(np.uint8), (CELL, CELL), interpolation=cv2.INTER_AREA)
    out[np.abs(out.astype(int) - bg.astype(int)).max(axis=2) <= 4] = bg.astype(np.uint8)  # 배경은 화면 색과 똑같이
    y, x = i // COLS * CELL, i % COLS * CELL
    sheet[y:y + CELL, x:x + CELL] = out
cv2.imwrite(str(IMAGES / 'intro.png'), sheet, [cv2.IMWRITE_PNG_COMPRESSION, 9])
print(sheet.shape, (IMAGES / 'intro.png').stat().st_size)
