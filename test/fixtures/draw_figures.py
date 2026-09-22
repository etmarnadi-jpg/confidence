"""Synthetic test figures for the physique, posture and outfit scans.

No real person is in any of these: every figure is drawn from shapes by this
script (Python + PIL). Run:  python3 test/fixtures/draw_figures.py
Writes physique-1..5.jpg, posture-1..5.jpg, outfit-4..5.jpg next to itself,
each at most 1024 px on the long side, JPEG quality 80.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter
import math, random

HERE = Path(__file__).resolve().parent
S = 2  # supersample, then downscale for smooth edges
W, H = 640 * S, 1024 * S

SKIN = [(224, 172, 136), (198, 134, 96), (141, 85, 56), (241, 194, 160), (170, 110, 75)]


def background(seed, floor=(150, 120, 90), wall=(220, 222, 226)):
    rnd = random.Random(seed)
    im = Image.new("RGB", (W, H), wall)
    d = ImageDraw.Draw(im)
    # wall gradient
    for y in range(int(H * 0.82)):
        k = y / H
        c = tuple(int(v * (0.92 + 0.08 * k)) for v in wall)
        d.line([(0, y), (W, y)], fill=c)
    # floor
    d.rectangle([0, int(H * 0.82), W, H], fill=floor)
    for x in range(0, W, 90 * S):
        d.line([(x, int(H * 0.82)), (x - 120 * S, H)], fill=tuple(max(0, v - 18) for v in floor), width=2 * S)
    # a gym-ish prop: wall bars or a mirror frame
    if rnd.random() < 0.5:
        for x in range(int(W * 0.78), int(W * 0.98), 22 * S):
            d.rectangle([x, int(H * 0.2), x + 6 * S, int(H * 0.82)], fill=(160, 120, 80))
        for y in range(int(H * 0.22), int(H * 0.82), 40 * S):
            d.rectangle([int(W * 0.78), y, int(W * 0.98), y + 5 * S], fill=(140, 100, 65))
    else:
        d.rectangle([int(W * 0.04), int(H * 0.15), int(W * 0.22), int(H * 0.7)], outline=(120, 120, 130), width=6 * S, fill=(200, 210, 220))
    return im, d


def limb(d, a, b, w1, w2, fill):
    """A tapered limb from point a (width w1) to b (width w2), with round ends."""
    (x1, y1), (x2, y2) = a, b
    ang = math.atan2(y2 - y1, x2 - x1) + math.pi / 2
    dx1, dy1 = math.cos(ang) * w1 / 2, math.sin(ang) * w1 / 2
    dx2, dy2 = math.cos(ang) * w2 / 2, math.sin(ang) * w2 / 2
    d.polygon([(x1 + dx1, y1 + dy1), (x2 + dx2, y2 + dy2), (x2 - dx2, y2 - dy2), (x1 - dx1, y1 - dy1)], fill=fill)
    d.ellipse([x1 - w1 / 2, y1 - w1 / 2, x1 + w1 / 2, y1 + w1 / 2], fill=fill)
    d.ellipse([x2 - w2 / 2, y2 - w2 / 2, x2 + w2 / 2, y2 + w2 / 2], fill=fill)


def face_front(d, cx, cy, r, skin, hair):
    d.ellipse([cx - r * 0.82, cy - r, cx + r * 0.82, cy + r], fill=skin)
    d.chord([cx - r * 0.86, cy - r * 1.08, cx + r * 0.86, cy + r * 0.3], 180, 360, fill=hair)
    for sx in (-1, 1):
        ex = cx + sx * r * 0.32
        d.ellipse([ex - r * 0.1, cy - r * 0.05, ex + r * 0.1, cy + r * 0.09], fill=(250, 250, 250))
        d.ellipse([ex - r * 0.05, cy - r * 0.01, ex + r * 0.05, cy + r * 0.07], fill=(60, 40, 30))
        d.line([(ex - r * 0.14, cy - r * 0.16), (ex + r * 0.14, cy - r * 0.18)], fill=hair, width=int(r * 0.06))
    d.line([(cx, cy + r * 0.05), (cx - r * 0.06, cy + r * 0.35), (cx + r * 0.04, cy + r * 0.38)], fill=tuple(v - 30 for v in skin), width=int(r * 0.04))
    d.arc([cx - r * 0.28, cy + r * 0.35, cx + r * 0.28, cy + r * 0.62], 20, 160, fill=(150, 70, 70), width=int(r * 0.06))
    d.ellipse([cx - r * 0.95, cy - r * 0.05, cx - r * 0.75, cy + r * 0.3], fill=skin)
    d.ellipse([cx + r * 0.75, cy - r * 0.05, cx + r * 0.95, cy + r * 0.3], fill=skin)


def front_figure(seed, build, top, bottom, shoes, skin, hair, sleeveless=False, long_legs=False, jacket=None):
    """Standing front view. build: 0 slim .. 1 broad/heavier."""
    im, d = background(seed)
    cx = W * 0.48
    head_r = 58 * S
    top_y = 110 * S
    head_cy = top_y + head_r
    sh_y = head_cy + head_r + 34 * S
    sh_w = (150 + 50 * build) * S
    waist_w = (105 + 70 * build) * S
    hip_y = sh_y + 300 * S
    hip_w = (120 + 55 * build) * S
    knee_y = hip_y + 190 * S
    foot_y = knee_y + 200 * S
    # neck
    limb(d, (cx, head_cy + head_r * 0.6), (cx, sh_y + 10 * S), 44 * S + 10 * S * build, 50 * S + 12 * S * build, skin)
    # legs (skin below the shorts/trousers)
    leg_fill = skin if bottom[1] == "shorts" else bottom[0]
    for sx in (-1, 1):
        hx = cx + sx * hip_w * 0.45
        kx = cx + sx * hip_w * 0.5
        fx = cx + sx * hip_w * 0.55
        limb(d, (hx, hip_y), (kx, knee_y), 70 * S + 20 * S * build, 52 * S + 12 * S * build, leg_fill)
        limb(d, (kx, knee_y), (fx, foot_y), 52 * S + 12 * S * build, 34 * S, leg_fill)
        d.rounded_rectangle([fx - 34 * S + sx * 10 * S, foot_y - 12 * S, fx + 34 * S + sx * 10 * S, foot_y + 26 * S], radius=14 * S, fill=shoes)
        d.line([(fx - 24 * S + sx * 10 * S, foot_y + 22 * S), (fx + 30 * S + sx * 10 * S, foot_y + 22 * S)], fill=(245, 245, 245), width=5 * S)
    # shorts / trousers top part
    if bottom[1] == "shorts":
        d.polygon([(cx - hip_w * 0.62, hip_y - 30 * S), (cx + hip_w * 0.62, hip_y - 30 * S), (cx + hip_w * 0.78, hip_y + 150 * S),
                   (cx + 8 * S, hip_y + 150 * S), (cx, hip_y + 70 * S), (cx - 8 * S, hip_y + 150 * S), (cx - hip_w * 0.78, hip_y + 150 * S)], fill=bottom[0])
    else:
        d.polygon([(cx - hip_w * 0.62, hip_y - 30 * S), (cx + hip_w * 0.62, hip_y - 30 * S), (cx + hip_w * 0.72, hip_y + 60 * S), (cx - hip_w * 0.72, hip_y + 60 * S)], fill=bottom[0])
    # arms
    arm_fill_upper = skin if sleeveless else top
    for sx in (-1, 1):
        s = (cx + sx * sh_w * 0.62, sh_y + 22 * S)
        e = (cx + sx * (sh_w * 0.78), sh_y + 170 * S)
        w_ = (cx + sx * (sh_w * 0.8), sh_y + 320 * S)
        limb(d, s, e, 58 * S + 22 * S * build, 46 * S + 14 * S * build, skin)
        limb(d, e, w_, 44 * S + 12 * S * build, 34 * S, skin)
        d.ellipse([w_[0] - 22 * S, w_[1] - 10 * S, w_[0] + 22 * S, w_[1] + 38 * S], fill=skin)
        if not sleeveless:
            limb(d, s, (s[0] + (e[0] - s[0]) * 0.55, s[1] + (e[1] - s[1]) * 0.55), 66 * S + 22 * S * build, 60 * S + 18 * S * build, arm_fill_upper)
    # torso
    d.polygon([(cx - sh_w * 0.7, sh_y), (cx + sh_w * 0.7, sh_y), (cx + waist_w * 0.62, sh_y + 190 * S), (cx + hip_w * 0.64, hip_y - 20 * S),
               (cx - hip_w * 0.64, hip_y - 20 * S), (cx - waist_w * 0.62, sh_y + 190 * S)], fill=top)
    if sleeveless:
        d.polygon([(cx - sh_w * 0.3, sh_y - 4 * S), (cx + sh_w * 0.3, sh_y - 4 * S), (cx + sh_w * 0.22, sh_y + 40 * S), (cx - sh_w * 0.22, sh_y + 40 * S)], fill=skin)
    else:
        d.chord([cx - 48 * S, sh_y - 34 * S, cx + 48 * S, sh_y + 40 * S], 0, 180, fill=skin)
    if jacket:
        for sx in (-1, 1):
            d.polygon([(cx + sx * sh_w * 0.72, sh_y - 2 * S), (cx + sx * 20 * S, sh_y + 10 * S), (cx + sx * 34 * S, hip_y - 10 * S), (cx + sx * hip_w * 0.7, hip_y - 10 * S)], fill=jacket)
            limb(d, (cx + sx * sh_w * 0.62, sh_y + 22 * S), (cx + sx * sh_w * 0.8, sh_y + 300 * S), 70 * S, 54 * S, jacket)
    face_front(d, cx, head_cy, head_r, skin, hair)
    return im


def side_figure(seed, head_fwd, rounding, pelvis, knee_lock, top, bottom, shoes, skin, hair):
    """Standing side view, facing right. head_fwd: how far the head sits ahead of the shoulders;
    rounding 0..1: upper-back curve; pelvis: anterior tilt; knee_lock 0/1: knees pushed back."""
    im, d = background(seed)
    u = 0.78 * S
    g = H * 0.92
    ax = W * 0.45
    ankle = (ax, g - 34 * u)
    knee = (ax + (12 - 26 * knee_lock) * u, g - 250 * u)
    hip = (ax + pelvis * 0.15 * u, g - 480 * u)
    waist = (hip[0] + (4 + pelvis * 0.35) * u, g - 610 * u)
    back = (ax - 55 * rounding * u, g - 760 * u)
    neck = (back[0] + (25 + 45 * rounding) * u, g - 865 * u + 25 * rounding * u)
    head = (neck[0] + (20 + head_fwd) * u, neck[1] - 80 * u + head_fwd * 0.25 * u)
    leg = bottom[0] if bottom[1] == "long" else skin
    limb(d, hip, knee, 100 * u, 66 * u, leg)
    limb(d, knee, ankle, 66 * u, 42 * u, leg)
    d.rounded_rectangle([ankle[0] - 34 * u, g - 46 * u, ankle[0] + 96 * u, g], radius=16 * u, fill=shoes)
    d.line([(ankle[0] - 26 * u, g - 7 * u), (ankle[0] + 90 * u, g - 7 * u)], fill=(240, 240, 240), width=int(6 * u))
    # pelvis: seat behind, belly in front (both grow with anterior tilt)
    d.ellipse([hip[0] - (95 + pelvis * 0.5) * u, hip[1] - 70 * u, hip[0] + 20 * u, hip[1] + 60 * u], fill=bottom[0])
    limb(d, (hip[0], hip[1] + 10 * u), (hip[0] + (knee[0] - hip[0]) * 0.5, hip[1] + (knee[1] - hip[1]) * 0.5) if bottom[1] == "shorts" else (hip[0], hip[1] + 40 * u), 118 * u, 96 * u, bottom[0])
    limb(d, hip, waist, 150 * u, 140 * u, bottom[0])
    limb(d, waist, back, 140 * u, 160 * u, top)
    d.ellipse([waist[0] - 10 * u, waist[1] - 70 * u, waist[0] + (75 + pelvis * 0.6) * u, waist[1] + 60 * u], fill=top)
    limb(d, back, neck, 150 * u, 70 * u, top)
    # arm hanging from the shoulder, forward with rounding
    sh = (back[0] + (20 + 25 * rounding) * u, back[1] - 60 * u + 20 * rounding * u)
    elbow = (sh[0] + (10 + 45 * rounding) * u, sh[1] + 250 * u)
    wrist = (elbow[0] + (35 + 35 * rounding) * u, elbow[1] + 215 * u)
    limb(d, sh, elbow, 70 * u, 54 * u, skin)
    limb(d, elbow, wrist, 54 * u, 40 * u, skin)
    limb(d, sh, (sh[0] + (elbow[0] - sh[0]) * 0.5, sh[1] + (elbow[1] - sh[1]) * 0.5), 86 * u, 76 * u, top)
    d.ellipse([wrist[0] - 22 * u, wrist[1] - 10 * u, wrist[0] + 24 * u, wrist[1] + 44 * u], fill=skin)
    # neck and head in profile
    limb(d, neck, (head[0] - 12 * u, head[1] + 38 * u), 60 * u, 54 * u, skin)
    r = 62 * u
    d.ellipse([head[0] - r, head[1] - r * 1.05, head[0] + r * 0.9, head[1] + r], fill=skin)
    d.polygon([(head[0] + r * 0.85, head[1] - r * 0.1), (head[0] + r * 1.14, head[1] + r * 0.25), (head[0] + r * 0.82, head[1] + r * 0.32)], fill=skin)
    d.chord([head[0] - r * 1.05, head[1] - r * 1.12, head[0] + r * 0.92, head[1] + r * 0.2], 170, 350, fill=hair)
    d.pieslice([head[0] - r * 1.05, head[1] - r * 1.0, head[0] + r * 0.3, head[1] + r * 0.7], 100, 250, fill=hair)
    d.ellipse([head[0] + r * 0.42, head[1] - r * 0.12, head[0] + r * 0.6, head[1] + r * 0.04], fill=(60, 40, 30))
    d.ellipse([head[0] - r * 0.2, head[1] - r * 0.05, head[0] + r * 0.05, head[1] + r * 0.3], fill=tuple(v - 25 for v in skin))
    d.line([(head[0] + r * 0.55, head[1] + r * 0.55), (head[0] + r * 0.8, head[1] + r * 0.52)], fill=(150, 70, 70), width=int(5 * u))
    return im


def save(im, name):
    im = im.resize((W // S, H // S), Image.LANCZOS).filter(ImageFilter.SMOOTH)
    im.thumbnail((1024, 1024))
    im.save(HERE / name, "JPEG", quality=80, optimize=True)
    print(name, im.size, (HERE / name).stat().st_size, "bytes")


if __name__ == "__main__":
    # Physique: front view, fitness wear, five builds.
    phys = [
        (0.1, (40, 90, 170), ((30, 30, 35), "shorts"), (220, 60, 50), SKIN[0], (60, 40, 25), True),
        (0.5, (70, 70, 75), ((20, 40, 90), "shorts"), (30, 30, 30), SKIN[1], (25, 20, 15), False),
        (0.9, (200, 50, 60), ((40, 40, 45), "shorts"), (250, 250, 250), SKIN[2], (15, 10, 10), False),
        (0.3, (30, 140, 110), ((50, 50, 55), "long"), (90, 90, 200), SKIN[3], (150, 90, 40), True),
        (0.7, (240, 170, 40), ((25, 25, 30), "shorts"), (200, 30, 30), SKIN[4], (35, 25, 20), False),
    ]
    for i, (b, top, bottom, shoes, skin, hair, sl) in enumerate(phys, 1):
        save(front_figure(100 + i, b, top, bottom, shoes, skin, hair, sleeveless=sl), f"physique-{i}.jpg")
    # Posture: side view, five postures (good, forward head, rounded upper back, anterior pelvic tilt, all three).
    post = [
        (0, 0.0, 0, 0), (55, 0.2, 5, 0), (30, 0.9, 0, 0), (10, 0.2, 45, 1), (60, 0.9, 35, 1),
    ]
    for i, (hf, rd, pv, kl) in enumerate(post, 1):
        save(side_figure(200 + i, hf, rd, pv, kl, [(40, 90, 170), (70, 70, 75), (200, 50, 60), (30, 140, 110), (240, 170, 40)][i - 1],
                         ((30, 30, 35), "shorts" if i % 2 else "long"), (30, 30, 30), SKIN[i - 1], (40, 30, 20)), f"posture-{i}.jpg")
    # Outfit: two drawn outfits (the other three are CC0 mannequin photos, see SOURCES.md).
    save(front_figure(301, 0.3, (240, 240, 235), ((45, 55, 80), "long"), (110, 60, 30), SKIN[0], (50, 35, 20), jacket=(30, 45, 80)), "outfit-4.jpg")
    save(front_figure(302, 0.5, (150, 30, 40), ((200, 180, 140), "long"), (240, 240, 240), SKIN[2], (15, 10, 10)), "outfit-5.jpg")
