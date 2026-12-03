#!/usr/bin/env python3
"""
產生「規格相符」的簡單佔位精靈與圖塊（色塊＋輪廓），只給前端測試用，不是正式美術。
規格見 docs/srpg-art-spec.md：
  - 圖塊 64×64（另有 @2x 128×128），透明背景 WebP；障礙物站在草地上
  - 單位 64×64（@2x 128×128）：腳底在畫布底部往上 6px（y=58）、水平置中、面向右
  - 每個兵種×陣營有 idle 與 attack 兩張；blue＝石青、ochre＝赭黃（黃巾賊只有 ochre）
用法：python3 apps/workbench/test-fixtures/generate-srpg.py
輸出：apps/workbench/test-fixtures/srpg/*.webp
開發伺服器與 vite preview 會把這個資料夾以 /__fixtures__/srpg/ 提供（見 build/serve-test-fixtures.ts），
網址加 ?srpgArt=/__fixtures__/srpg/ 就會改用這些圖。不放進 public/，不會進正式站。
"""
import os
import random
from PIL import Image, ImageDraw

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "srpg")
os.makedirs(OUT, exist_ok=True)

INK = (30, 27, 24, 255)
PAL = {
    "blue": {"main": (43, 91, 132, 255), "dark": (28, 62, 92, 255), "light": (84, 134, 178, 255)},
    "ochre": {"main": (192, 138, 46, 255), "dark": (138, 96, 28, 255), "light": (222, 178, 92, 255)},
}
SKIN = (238, 206, 170, 255)
S = 8  # 超取樣倍率（以 64px 為基準的座標，畫在 64*S 的畫布上再縮小）


def canvas():
    img = Image.new("RGBA", (64 * S, 64 * S), (0, 0, 0, 0))
    return img, ImageDraw.Draw(img)


def sc(*v):
    return [x * S for x in v]


def save(img, name):
    big = img.resize((128, 128), Image.LANCZOS)
    small = img.resize((64, 64), Image.LANCZOS)
    small.save(os.path.join(OUT, name), "WEBP", quality=85, method=6)
    big.save(os.path.join(OUT, name.replace(".webp", "@2x.webp")), "WEBP", quality=85, method=6)


# ───────── 圖塊 ─────────
GRASS_BASE = (126, 156, 82, 255)


def grass(draw, seed, tint=0):
    rnd = random.Random(seed)
    draw.rectangle(sc(0, 0, 64, 64), fill=(GRASS_BASE[0] + tint, GRASS_BASE[1] + tint, GRASS_BASE[2], 255))
    # 無縫：草葉一律畫在內側，並在對邊補畫（環繞）
    for _ in range(26):
        x, y = rnd.uniform(0, 64), rnd.uniform(0, 64)
        c = (104 + rnd.randint(-8, 8), 136 + rnd.randint(-8, 10), 70, 255)
        for dx in (-64, 0, 64):
            for dy in (-64, 0, 64):
                draw.line(sc(x + dx, y + dy, x + dx + 1.5, y + dy - 4), fill=c, width=int(1.5 * S))


def tile(name, painter, seed):
    img, d = canvas()
    grass(d, seed, tint=seed % 3 * 4)
    if painter:
        painter(d)
    save(img, name)


def mountain(d):
    d.polygon(sc(8, 52, 26, 14, 36, 34, 42, 24, 58, 52), fill=(122, 98, 67, 255), outline=INK, width=2 * S)
    d.polygon(sc(26, 14, 32, 28, 22, 26), fill=(237, 235, 229, 255))


def water(d):
    d.rectangle(sc(0, 0, 64, 64), fill=(70, 130, 170, 255))
    for y in (14, 30, 46):
        d.line(sc(6, y, 20, y - 3, 34, y, 48, y - 3, 60, y), fill=(190, 225, 240, 255), width=2 * S)


def wall(d):
    d.rectangle(sc(6, 18, 58, 54), fill=(150, 140, 126, 255), outline=INK, width=2 * S)
    for x in (8, 24, 40):
        d.rectangle(sc(x, 11, x + 10, 18), fill=(150, 140, 126, 255), outline=INK, width=2 * S)
    for y in (30, 42):
        d.line(sc(6, y, 58, y), fill=INK, width=S)
    for x in (22, 38):
        d.line(sc(x, 18, x, 30), fill=INK, width=S)


def forest(d):
    for cx, cy, r in ((20, 38, 13), (42, 34, 14), (32, 22, 12)):
        d.ellipse(sc(cx - r, cy - r, cx + r, cy + r), fill=(58, 112, 62, 255), outline=INK, width=2 * S)
    d.rectangle(sc(29, 44, 35, 56), fill=(110, 78, 50, 255))


tile("tile-grass-a.webp", None, 1)
tile("tile-grass-b.webp", None, 2)
tile("tile-grass-c.webp", None, 3)
tile("tile-mountain.webp", mountain, 4)
tile("tile-water.webp", water, 5)
tile("tile-wall.webp", wall, 6)
tile("tile-forest.webp", forest, 7)

# ───────── 單位 ─────────
FOOT = 58  # 腳底 y


def body(d, team, attack, kind):
    p = PAL[team]
    cx = 28 if attack else 30
    # 腿
    d.rectangle(sc(cx - 7, FOOT - 11, cx - 2, FOOT), fill=p["dark"], outline=INK, width=S)
    d.rectangle(sc(cx + 2, FOOT - 11, cx + 7, FOOT), fill=p["dark"], outline=INK, width=S)
    # 身體
    d.rounded_rectangle(sc(cx - 10, FOOT - 29, cx + 10, FOOT - 9), radius=4 * S, fill=p["main"], outline=INK, width=2 * S)
    # 頭
    d.ellipse(sc(cx - 8, FOOT - 43, cx + 8, FOOT - 27), fill=SKIN, outline=INK, width=2 * S)
    d.ellipse(sc(cx + 1, FOOT - 37, cx + 3.5, FOOT - 34.5), fill=INK)  # 眼睛（朝右）
    # 頭飾
    if kind == "bandit":
        d.rectangle(sc(cx - 9, FOOT - 43, cx + 9, FOOT - 38), fill=(232, 196, 60, 255), outline=INK, width=S)  # 黃巾
    else:
        d.pieslice(sc(cx - 9, FOOT - 47, cx + 9, FOOT - 31), 180, 360, fill=p["dark"], outline=INK, width=S)  # 盔
    return cx


def weapon(d, team, attack, kind, cx):
    p = PAL[team]
    if kind in ("infantry", "bandit"):
        # 刀／棍：待命斜舉，出手往前揮出
        if attack:
            d.line(sc(cx + 8, FOOT - 24, cx + 28, FOOT - 22), fill=(200, 200, 205, 255), width=4 * S)
            d.line(sc(cx + 8, FOOT - 24, cx + 28, FOOT - 22), fill=INK, width=S)
        else:
            d.line(sc(cx + 9, FOOT - 22, cx + 15, FOOT - 42), fill=(200, 200, 205, 255), width=4 * S)
    elif kind == "shield":
        w = 16 if not attack else 20
        d.rounded_rectangle(sc(cx + 6, FOOT - 36, cx + 6 + w, FOOT - 8), radius=4 * S, fill=p["light"], outline=INK, width=2 * S)
        d.line(sc(cx + 6 + w / 2, FOOT - 34, cx + 6 + w / 2, FOOT - 10), fill=INK, width=S)
    elif kind == "archer":
        d.arc(sc(cx + 4, FOOT - 42, cx + 22, FOOT - 6), 270, 90, fill=(120, 84, 48, 255), width=3 * S)
        d.line(sc(cx + 13, FOOT - 42, cx + 13, FOOT - 6), fill=INK, width=S)
        if attack:
            d.line(sc(cx + 2, FOOT - 24, cx + 34, FOOT - 24), fill=INK, width=2 * S)
            d.polygon(sc(cx + 34, FOOT - 27, cx + 40, FOOT - 24, cx + 34, FOOT - 21), fill=INK)
    elif kind == "cavalry":
        pass


def cavalry(d, team, attack):
    p = PAL[team]
    # 馬：身體＋四腿＋頭
    d.rounded_rectangle(sc(10, FOOT - 24, 46, FOOT - 8), radius=6 * S, fill=(150, 108, 70, 255), outline=INK, width=2 * S)
    for x in (13, 20, 36, 43):
        d.rectangle(sc(x, FOOT - 10, x + 4, FOOT), fill=(120, 86, 56, 255), outline=INK, width=S)
    d.polygon(sc(44, FOOT - 22, 54, FOOT - 30, 58, FOOT - 22, 46, FOOT - 12), fill=(150, 108, 70, 255), outline=INK)
    d.rectangle(sc(14, FOOT - 27, 40, FOOT - 22), fill=p["main"])  # 鞍毯
    # 騎手
    cx = 28
    d.rounded_rectangle(sc(cx - 7, FOOT - 42, cx + 7, FOOT - 22), radius=3 * S, fill=p["main"], outline=INK, width=2 * S)
    d.ellipse(sc(cx - 7, FOOT - 56, cx + 7, FOOT - 42), fill=SKIN, outline=INK, width=2 * S)
    d.pieslice(sc(cx - 8, FOOT - 59, cx + 8, FOOT - 45), 180, 360, fill=p["dark"], outline=INK, width=S)
    d.ellipse(sc(cx + 1, FOOT - 51, cx + 3.5, FOOT - 48.5), fill=INK)
    # 長槍
    if attack:
        d.line(sc(cx + 4, FOOT - 36, 62, FOOT - 36), fill=(110, 78, 50, 255), width=3 * S)
        d.polygon(sc(60, FOOT - 39, 64, FOOT - 36, 60, FOOT - 33), fill=(200, 200, 205, 255), outline=INK)
    else:
        d.line(sc(cx + 6, FOOT - 30, cx + 14, FOOT - 62), fill=(110, 78, 50, 255), width=3 * S)
        d.polygon(sc(cx + 11, FOOT - 62, cx + 15, FOOT - 66, cx + 17, FOOT - 60), fill=(200, 200, 205, 255), outline=INK)


def unit(kind, team, pose):
    img, d = canvas()
    attack = pose == "attack"
    if kind == "cavalry":
        cavalry(d, team, attack)
        # 騎兵比較高：整體縮到 85%，以腳底（y=58）為基準，才不會頂到畫布上緣
        k = 0.85
        w = int(64 * S * k)
        small = img.resize((w, w), Image.LANCZOS)
        img = Image.new("RGBA", (64 * S, 64 * S), (0, 0, 0, 0))
        img.paste(small, (int(32 * S - w / 2), int(FOOT * S - FOOT * S * k)))
    else:
        cx = body(d, team, attack, kind)
        weapon(d, team, attack, kind, cx)
    save(img, f"unit-{kind}-{team}-{pose}.webp")


for kind in ("cavalry", "archer", "infantry", "shield", "bandit"):
    for team in ("blue", "ochre"):
        if kind == "bandit" and team == "blue":
            continue
        for pose in ("idle", "attack"):
            unit(kind, team, pose)
print("done:", len(os.listdir(OUT)), "files in", OUT)
