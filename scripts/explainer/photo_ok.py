# PHOTO OU PAS ? (miniatures du Faceless) — refuse ce qui n'est pas une vraie photo : logo, capture d'écran de site,
# image de la vidéo elle-même (écran animé avec du texte). Ces images-là donnaient des miniatures « sans aucun sens ».
# Mesure : part de l'image faite d'aplats (zones sans aucun détail). Une photo réelle a du grain partout ; un logo,
# une capture ou un écran animé sont faits de grands aplats. Usage : python3 photo_ok.py image.jpg → imprime « oui » ou « non ».
import sys
import cv2
import numpy as np

def score(p):
    im = cv2.imread(p)
    if im is None:
        return 1.0, 0.0
    h, w = im.shape[:2]
    if min(h, w) < 300:                       # trop petite pour une miniature 1280×720
        return 1.0, 0.0
    im = cv2.resize(im, (320, max(1, round(320 * h / w))), interpolation=cv2.INTER_AREA)
    g = cv2.cvtColor(im, cv2.COLOR_BGR2GRAY)
    gx = cv2.Sobel(g, cv2.CV_16S, 1, 0); gy = cv2.Sobel(g, cv2.CV_16S, 0, 1)
    mag = cv2.convertScaleAbs(gx) // 2 + cv2.convertScaleAbs(gy) // 2
    plat = float((mag < 5).mean())
    hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV)
    sat = float(hsv[..., 1].mean())
    return plat, sat

if __name__ == "__main__":
    plat, sat = score(sys.argv[1])
    ok = plat < 0.42
    print("oui" if ok else "non", f"{plat:.2f}", f"{sat:.0f}")
