# אורז את פלט export3d.py לתיקייה public/s/maitzim/t3d: טקסטורות webp, מודל דחוס (meshopt), מסלול מצלמה ותמונות גיבוי
# הרצה: python -X utf8 pack.py <תיקיית out3d>
import sys, os, json, subprocess
import numpy as np
from PIL import Image

src = sys.argv[1]
here = os.path.dirname(os.path.abspath(__file__))
dst = os.path.join(here, '..', '..', 'public', 's', 'maitzim', 't3d')
os.makedirs(dst, exist_ok=True)

def srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)

# Blender שומר פיקסלים מהשורה התחתונה, הופכים כדי שהשורה העליונה תתאים ל-v=0 של glTF
lm = np.load(os.path.join(src, 'lightmap.npy')).astype(np.float32) ** 2
lm = np.flipud(lm)
Image.fromarray((srgb(lm) * 255 + .5).astype(np.uint8), 'RGB').resize((1024, 1024), Image.LANCZOS) \
    .save(os.path.join(dst, 'lm.webp'), 'WEBP', quality=86, method=6)
ao = np.flipud(np.load(os.path.join(src, 'ao.npy')).astype(np.float32))
Image.fromarray((np.clip(ao, 0, 1) * 255 + .5).astype(np.uint8), 'L').resize((512, 512), Image.LANCZOS).convert('RGB') \
    .save(os.path.join(dst, 'ao.webp'), 'WEBP', quality=80, method=6)

# הצל: האלפא של תופס הצל, נמוג בקצוות
a = np.array(Image.open(os.path.join(src, 'shadow.png')).convert('RGBA')).astype(np.float32)[..., 3] / 255
h, w = a.shape; R = 60
ry = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / R, 0, 1)
rx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / R, 0, 1)
a *= np.minimum(ry[:, None], rx[None, :])
Image.fromarray((a * 255 + .5).astype(np.uint8), 'L').convert('RGB') \
    .save(os.path.join(dst, 'shadow.webp'), 'WEBP', quality=80, method=6)

meta = json.load(open(os.path.join(src, 'lightmap.json')))
json.dump(meta, open(os.path.join(dst, 'lm.json'), 'w'))

# מסלול המצלמה של שתי הגרסאות בקובץ אחד
cam = {}
for k, m in (('d', 'desktop'), ('m', 'mobile')):
    c = json.load(open(os.path.join(src, f'cam_{m}.json')))
    for f in c['frames']:
        f['m'] = [round(v, 5) for v in f['m']]
    cam[k] = c
json.dump(cam, open(os.path.join(dst, 'cam.json'), 'w'), separators=(',', ':'))

# תמונות גיבוי (מכשיר חלש / הפחתת תנועה): הפריים האחרון ב-Cycles עם התמונה החדשה
def soft(im):
    a = np.array(im.convert('RGBA')).astype(np.float32); h, w = a.shape[:2]; R = 40
    ry = np.clip(np.minimum(np.arange(h), h - 1 - np.arange(h)) / R, 0, 1)
    rx = np.clip(np.minimum(np.arange(w), w - 1 - np.arange(w)) / R, 0, 1)
    ramp = np.minimum(ry[:, None], rx[None, :]); dark = a[..., :3].max(-1) < 25
    a[..., 3] = np.where(dark, a[..., 3] * ramp, a[..., 3])
    return Image.fromarray(a.astype(np.uint8), 'RGBA')
for k, m in (('d', 'desktop'), ('m', 'mobile')):
    soft(Image.open(os.path.join(src, f'still_{m}.png'))).save(os.path.join(dst, f'still_{k}.webp'), 'WEBP', quality=80, alpha_quality=100, method=6)

gp = os.path.join(here, 'node_modules', '.bin', 'gltfpack.cmd' if os.name == 'nt' else 'gltfpack')
subprocess.run([gp, '-i', os.path.join(src, 'table_raw.glb'), '-o', os.path.join(dst, 'table.glb'),
                '-cc', '-kn', '-km', '-kv', '-vtf', '-vn', '10'], check=True)
for f in sorted(os.listdir(dst)):
    print(f, os.path.getsize(os.path.join(dst, f)))
