"""로딩 화면 그림(assets/images/intro.png): 앱 아이콘의 졸라맨을 여백 없이 잘라 세로로 길쭉하게 늘린다.

아이콘을 바꾸면 다시 돌린다.
python3 scripts/make-intro.py   (apps/mobile 에서 실행, Pillow·numpy·opencv-python 필요)
"""
from pathlib import Path

import cv2
import numpy as np

IMAGES = Path(__file__).resolve().parent.parent / 'assets' / 'images'
W, STRETCH = 1050, 2.1  # 가로 픽셀, 세로가 가로의 몇 배인지 (intro.tsx의 비율은 그림에서 읽는다)
SCALE = 2  # 크게 그린 뒤 줄여서 테두리를 매끈하게

im = cv2.imread(str(IMAGES / 'icon.png'))
bg = im[0, 0].astype(int)
ys, xs = np.where(np.abs(im.astype(int) - bg).max(axis=2) > 12)
im = im[ys.min() - 8:ys.max() + 9, xs.min() - 8:xs.max() + 9]
big = cv2.resize(im, (W * SCALE, round(W * STRETCH) * SCALE), interpolation=cv2.INTER_CUBIC)

# 늘리면 흐려지는 테두리를 또렷하게: 흐린 정도를 재서 밝기 차이를 키운다
blur = cv2.GaussianBlur(big, (0, 0), 7)
lo = cv2.erode(big, np.ones((9, 9), np.uint8))
hi = cv2.dilate(big, np.ones((9, 9), np.uint8))
sharp = np.clip(big.astype(np.float32) * 3 - blur.astype(np.float32) * 2, lo, hi).astype(np.uint8)

out = cv2.resize(sharp, (W, round(W * STRETCH)), interpolation=cv2.INTER_AREA)
out[np.abs(out.astype(int) - bg).max(axis=2) <= 4] = im[0, 0]  # 배경은 화면 색과 똑같이
cv2.imwrite(str(IMAGES / 'intro.png'), out, [cv2.IMWRITE_PNG_COMPRESSION, 9])
print(out.shape, (IMAGES / 'intro.png').stat().st_size)
