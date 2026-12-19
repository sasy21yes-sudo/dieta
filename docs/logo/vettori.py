"""busto.png diventa tre strati annidati (buio, mezzo, luce), fatti solo di M C Z."""
import os, numpy as np, cv2
def vett(f, grigi, eps):
    im = cv2.imread(f, cv2.IMREAD_GRAYSCALE); S = 2
    g = cv2.resize(im, None, fx=S, fy=S, interpolation=cv2.INTER_CUBIC); g = cv2.GaussianBlur(g, (0,0), 1.2)
    H, W = g.shape
    # fuori: quello che si raggiunge dal bordo senza attraversare il nero
    # (si stringe prima di cercare: dal contorno dei ricci, dove si assottiglia, il bianco di fuori entrava)
    pieno = (g > 150).astype(np.uint8); ch = cv2.copyMakeBorder(pieno, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=1)
    ch = cv2.erode(ch, cv2.getStructuringElement(2, (13, 13)), borderValue=1)[1:-1, 1:-1]
    n, lab, st, _ = cv2.connectedComponentsWithStats(ch, connectivity=4)
    bordo = set(np.unique(np.r_[lab[0], lab[-1], lab[:,0], lab[:,-1]]))-{0}
    fuori = np.isin(lab, list(bordo)).astype(np.uint8)
    sag = 1-(cv2.dilate(fuori, cv2.getStructuringElement(2, (15, 15))) & pieno)
    sag = cv2.morphologyEx(sag, cv2.MORPH_OPEN, cv2.getStructuringElement(2, (7,7)))
    n, lab, st, _ = cv2.connectedComponentsWithStats(sag); sag = (lab == 1+st[1:,4].argmax()).astype(np.uint8)
    k = lambda r: cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2*r+1, 2*r+1))
    chiaro = (g > 128) & (sag > 0)
    if grigi:
        gr = ((g > 62) & (g < 205) & (sag > 0)).astype(np.uint8); gr = cv2.morphologyEx(gr, cv2.MORPH_OPEN, k(4))
        gr = cv2.dilate(gr, k(2)) & ((g > 50) & (g < 226)).astype(np.uint8)
        mezzo, luce = chiaro | (gr > 0), chiaro & (gr == 0)
    else: mezzo = luce = chiaro
    ys, xs = np.nonzero(sag); m0 = np.array([xs.min(), ys.min()]); R = {'w': int(np.ceil((xs.max()-m0[0])/S)), 'h': int(np.ceil((ys.max()-m0[1])/S))}
    def pul(b):
        b = (cv2.GaussianBlur(b.astype(np.float32), (0,0), 1.6) > .5).astype(np.uint8)
        for v, a in ((1, 40*S*S), (0, 24*S*S)):
            n, lab, st, _ = cv2.connectedComponentsWithStats((b == v).astype(np.uint8), connectivity=4)
            p = np.nonzero(st[:,4] < a)[0]; b[np.isin(lab, p[p > 0])] = 1-v
        return b
    def curve(b):
        out, tot = [], 0
        for c in cv2.findContours(b, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)[0]:
            c = (cv2.approxPolyDP(c, eps*S, True)[:,0,:].astype(float)-m0)/S; n = len(c)
            if n < 4: continue
            def tang(a, q, e):
                u, w = q-a, e-q; nu, nw = np.linalg.norm(u)+1e-6, np.linalg.norm(w)+1e-6
                d = u/nu*nw+w/nw*nu; d /= np.linalg.norm(d)+1e-6
                return d*max(0., min(1., ((u@w)/(nu*nw)-.15)/.45))
            d = f'M {c[0][0]:.0f} {c[0][1]:.0f}'
            for i in range(n):
                p0, p1, p2, p3 = c[i-1], c[i], c[(i+1)%n], c[(i+2)%n]; l = np.linalg.norm(p2-p1)/3
                a, e = p1+tang(p0,p1,p2)*l, p2-tang(p1,p2,p3)*l
                d += f' C {a[0]:.0f} {a[1]:.0f} {e[0]:.0f} {e[1]:.0f} {p2[0]:.0f} {p2[1]:.0f}'
            out.append(d+' Z'); tot += n
        return ' '.join(out)
    for nome, b in (('sagoma', sag), ('mezzo', mezzo), ('luce', luce)): R[nome] = curve(pul(b))
    return R
# 1.1: quanto si semplifica, in pixel; piu' alto, file piu' leggero
R = vett(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'busto.png'), True, 1.1)
