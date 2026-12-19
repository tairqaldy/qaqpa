# Geometry helpers for the Qaqpa monogram/wordmark exploration.
def f(v): 
    s=('%.2f'%v).rstrip('0').rstrip('.'); return s if s!='-0' else '0'
def rect(x0,y0,x1,y1): return f"M{f(x0)} {f(y0)}H{f(x1)}V{f(y1)}H{f(x0)}Z"
def arch(x0,x1,ys,yb):
    """Doorway: semicircle top on the spring line ys, straight sides, flat base yb."""
    r=(x1-x0)/2
    return f"M{f(x0)} {f(yb)}V{f(ys)}A{f(r)} {f(r)} 0 0 1 {f(x1)} {f(ys)}V{f(yb)}Z"
def arch_ring(x0,x1,ys,yb,s,sb=None):
    sb=s if sb is None else sb
    return arch(x0,x1,ys,yb)+arch(x0+s,x1-s,ys,yb-sb)
def ell(cx,cy,rx,ry):
    return f"M{f(cx-rx)} {f(cy)}A{f(rx)} {f(ry)} 0 1 0 {f(cx+rx)} {f(cy)}A{f(rx)} {f(ry)} 0 1 0 {f(cx-rx)} {f(cy)}Z"
def ring(cx,cy,ro,ri,ryo=None,ryi=None):
    return ell(cx,cy,ro,ryo or ro)+ell(cx,cy,ri,ryi or ri)
