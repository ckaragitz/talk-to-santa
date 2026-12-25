"""Step 5 - Santa's study: a wide, lens-blurred backdrop and an HDR light probe from a CC0 Poly Haven panorama.

Source: https://polyhaven.com/a/christmas_photo_studio_01 (CC0). Put the 8k .hdr in $ROOM_HDR."""
import os, sys, cv2, numpy as np
from common import *

SRC = os.environ.get('ROOM_HDR', os.path.join(WORK, 'room8k.hdr'))
YAW, PITCH, HFOV, ASPECT, W = float(os.environ.get('YAW', 27)), float(os.environ.get('PITCH', -1)), 104, 1.45, 2048


def persp(E, yaw, pitch, hfov, w, h):
    f = w / 2 / np.tan(np.radians(hfov / 2)); x, y = np.meshgrid(np.arange(w) - w / 2 + .5, np.arange(h) - h / 2 + .5)
    d = np.stack([x / f, -y / f, np.ones_like(x)], -1); d /= np.linalg.norm(d, axis=-1, keepdims=True)
    p = np.radians(pitch); d = d @ np.array([[1, 0, 0], [0, np.cos(p), -np.sin(p)], [0, np.sin(p), np.cos(p)]])
    lon = np.arctan2(d[..., 0], d[..., 2]) + np.radians(yaw); lat = np.arcsin(d[..., 1]); H, Wd = E.shape[:2]
    u = ((lon / (2 * np.pi) + .5) % 1) * Wd; v = (.5 - lat / np.pi) * H
    return cv2.remap(E, u.astype(np.float32), v.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)


def bokeh(I, r):
    """Disc blur in linear HDR so fairy lights bloom into real lens discs."""
    k = int(np.ceil(r)) * 2 + 1; y, x = np.mgrid[:k, :k] - k // 2
    a = np.arctan2(y, x); edge = r * (1 - .035 * np.cos(7 * a)); K = np.clip(edge - np.hypot(x, y) + .5, 0, 1).astype(np.float32)
    K *= 1 + .25 * (np.hypot(x, y) / r) ** 4
    return cv2.filter2D(I, -1, K / K.sum(), borderType=cv2.BORDER_REFLECT)


def main():
    E = cv2.imread(SRC, cv2.IMREAD_UNCHANGED).astype(np.float32)
    h = int(W / ASPECT); P = persp(E, YAW, PITCH, HFOV, W, h)
    P = np.clip(np.nan_to_num(P), 0, 90)
    # evening grade: paint out the ceiling tubes, drop the overhead light, keep fire / fairy lights glowing
    L = P.max(-1); yy = np.arange(h)[:, None] / h
    m = ((L > 1.2) & (yy < .27)).astype(np.uint8); m = cv2.dilate(m, np.ones((41, 41), np.uint8))
    small = cv2.resize(np.clip(P, 0, 1.0) ** (1 / 2.2) * 255, (W // 4, h // 4)).astype(np.uint8)
    fill = cv2.inpaint(small, cv2.resize(m, (W // 4, h // 4), interpolation=cv2.INTER_NEAREST), 9, cv2.INPAINT_TELEA)
    fill = cv2.resize(cv2.GaussianBlur(fill, (0, 0), 4), (W, h)).astype(np.float32) / 255
    mm = cv2.GaussianBlur(m.astype(np.float32), (0, 0), 9)[..., None]; P = P * (1 - mm) + fill ** 2.2 * mm
    L = cv2.GaussianBlur(P, (0, 0), 1.5).max(-1, keepdims=True)
    amb = np.array([.34, .40, .50], np.float32) * (.42 + .58 * smoothstep(.02, .42, yy))[..., None]     # BGR, cooler and darker up top
    glow = smoothstep(.45, 1.6, L); P = P * (amb * (1 - glow) + np.array([.80, .95, 1.10], np.float32) * glow)
    B = bokeh(P, float(os.environ.get('BLUR', 13)))
    ex = float(os.environ.get('EXPO', 1.5)); C = np.maximum(B * ex, 0)
    # keep highlights: store with a soft shoulder, undone in the shader (x = y/(1-y))
    enc = np.clip((C / (1 + C)) ** (1 / 2.2), 0, 1)
    cv2.imwrite(os.path.join(OUT, 'room.webp'), (enc * 255 + .5).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 90])
    view = np.clip(1 - np.exp(-C * 1.3), 0, 1) ** (1 / 2.2); cv2.imwrite(os.path.join(WORK, 'room_preview.jpg'), (view * 255).astype(np.uint8))
    # light probe: panorama rotated so the backdrop sits behind Santa (-Z) and the camera side is +Z
    e = cv2.resize(np.clip(np.nan_to_num(E), 0, 400), (512, 256), interpolation=cv2.INTER_AREA)
    np.save(os.path.join(WORK, 'probe_raw.npy'), e)
    print('room', P.shape, 'mean', E.mean())


if __name__ == '__main__':
    main()
