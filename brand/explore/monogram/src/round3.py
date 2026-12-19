# Round 3: polish C-2 and C-6, wordmark D-9, chrome, lockups.
exec(open(os.path.join(os.path.dirname(__file__),'round2.py')).read())
LOCAL={}
def localmark(mid,title,note,bb,body,k):
    LOCAL[mid]=(bb,body)
    MARKS[mid]=dict(title=title,note=note,body=f'<g transform="{center(bb,k=k)}">{body}</g>'); BBOX[mid]=cbox(bb,k)
# C-2: tail as heavy as the thinnest part of the rim, counter opened for 16 px
b=P(ell(0,0,168,168)+arch(-88,88,-8,90),True)+P(rect(64,90,212,146))
localmark('C-2','Coin Q, threshold tail','A doorway cut in a coin; its floor runs out through the rim as the Q tail. Round 3: tail 56 (was 44), counter wider.',
          (-168,-168,212,168),b,0.92)
# C-6: wider seam so it never closes into a Cyrillic Ф, taller leaves, posts reach descender depth
R,s,g,base,leg=150,44,14,128,206
yo=-(R*R-g*g)**.5; yi=-((R-s)**2-(g+s)**2)**.5
door=(f'<path fill-rule="evenodd" d="M{-g} {base}H{-R}V0A{R} {R} 0 0 1 {-g} {f(yo)}Z'
      f'M{-R+s} {base-s}V0A{R-s} {R-s} 0 0 1 {-g-s} {f(yi)}V{base-s}Z"/>'+P(rect(-g-s,base-s,-g,leg)))
localmark('C-6','Gate qp','One arch, two leaves (q and p, mirrored). Round 3: seam 28 (was 20) so it stays two leaves at 32 px and never reads as Ф.',
          (-150,-150,150,leg),door+f'<g transform="scale(-1 1)">{door}</g>',0.98)
GATE_BASE=base

# D-9: the Q tail swashes on and joins the foot of the first q (Q…q, the double-q rhythm)
word('D-9','Qaqpa, Q joined to q','Custom detail: the Q tail runs under the a and lands in the foot of the first q. The two q sounds of the name, joined by a threshold.','-4 0 216 100',
     f'<text x="0" y="74" style="{IS};font-size:100px;letter-spacing:-1px">Qaqpa</text>'+P(rect(44,92.4,121,95)),'is')
SHOW_MARKS=['C-2','C-6','C-10','C-9','C-1','C-3','C-4','C-5','C-7','C-8']
SHOW_WORDS=['D-9','D-1','D-7','D-8','D-2','D-3','D-4','D-5','D-6']
CYR[1]=('Noto Serif Display, 72% width',f'<text x="0" y="74" style="{NSD};font-size:100px;letter-spacing:-1px">Қақпа</text>','-4 0 246 98','Pairing for Cyrillic: condensed, high contrast, free. Detail left out until drawn by hand.')

# ---------- single-SVG lockups ----------
def lockup_svg(mid, wid, color='currentColor', gap=13, extra_defs='', mark_fill=None):
    bb,body=LOCAL[mid]; w=WORDS[wid]; vx,vy,vw,vh=map(float,w['vb'].split())
    x0,y0,x1,y1=bb
    if mid=='C-6':   # arch top on cap height, leaf base on the baseline: the posts become descenders
        sc=(74.6-(-0.6))/(GATE_BASE-y0); ty=-0.6
    else:            # coin: cap height plus round overshoot
        sc=(75.6-(-1.2))/(y1-y0); ty=-1.2
    mw=(x1-x0)*sc; mx=vx-gap-mw
    mf=(' fill="'+mark_fill+'"') if mark_fill else ''
    g=f'<g transform="translate({f(mx)} {f(ty)}) scale({f(sc)}) translate({f(-x0)} {f(-y0)})"{mf}>{body}</g>'
    vb=f'{f(mx-2)} {f(vy)} {f(vx+vw-(mx-2))} {f(max(vh, (y1-y0)*sc+ty+2))}'
    return vb, g+w['body']
LOCKUPS.clear()
for lid,mid,wid in [('L-1','C-2','D-9'),('L-2','C-6','D-9'),('L-3','C-2','D-4')]:
    vb,body=lockup_svg(mid,wid)
    WORDS['lockup-'+lid]=dict(title=f'{mid} + {wid}',note='',vb=vb,body=body,font=WORDS[wid]['font'])
SHOW_WORDS+= ['lockup-L-1','lockup-L-2','lockup-L-3']

# ---------- chrome ----------
CHN=[0]
def chrome_svg(mid, bg=True, size=512, scale=1.0, light=True):
    m=MARKS[mid]; bx=BBOX[mid]
    cx=bx[0]+bx[2]/2; cy=bx[1]+bx[3]/2
    T=f'translate({f(256-scale*cx)} {f(256-scale*cy)}) scale({f(scale)}) translate(0 0)'
    T=f'translate(256 256) scale({f(scale)}) translate({f(-cx)} {f(-cy)})'
    defs=f'''<defs>
<radialGradient id="bgl" cx="50%" cy="-8%" r="85%"><stop offset="0" stop-color="#2e2e2e"/><stop offset=".55" stop-color="#121212"/><stop offset="1" stop-color="#0a0a0a"/></radialGradient>
<linearGradient id="chr" gradientUnits="userSpaceOnUse" x1="0" y1="{f(bx[1])}" x2="0" y2="{f(bx[1]+bx[3])}">
 <stop offset="0" stop-color="#fbfbfb"/><stop offset=".30" stop-color="#d9d9d9"/><stop offset=".47" stop-color="#8c8c8c"/>
 <stop offset=".53" stop-color="#3b3b3b"/><stop offset=".60" stop-color="#5a5a5a"/><stop offset=".80" stop-color="#b5b5b5"/><stop offset="1" stop-color="#e6e6e6"/></linearGradient>
<linearGradient id="sheen" gradientUnits="userSpaceOnUse" x1="{f(bx[0])}" y1="0" x2="{f(bx[0]+bx[2])}" y2="0">
 <stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".26" stop-color="#fff" stop-opacity=".35"/><stop offset=".36" stop-color="#fff" stop-opacity="0"/>
 <stop offset=".70" stop-color="#000" stop-opacity="0"/><stop offset=".86" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<linearGradient id="edge" gradientUnits="userSpaceOnUse" x1="0" y1="{f(bx[1])}" x2="0" y2="{f(bx[1]+bx[3])}">
 <stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".45" stop-color="#fff" stop-opacity=".15"/><stop offset=".55" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity=".55"/></linearGradient>
<mask id="mk" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><g fill="#fff">{m["body"].replace('id="c','id="mkc').replace('url(#c','url(#mkc')}</g></mask>
<filter id="rim" x="-5%" y="-5%" width="110%" height="110%"><feMorphology in="SourceAlpha" operator="erode" radius="5" result="er"/><feComposite in="SourceAlpha" in2="er" operator="out" result="ring"/><feFlood flood-color="#fff"/><feComposite in2="ring" operator="in"/></filter>
<mask id="rm" maskUnits="userSpaceOnUse" x="0" y="0" width="512" height="512"><g filter="url(#rim)"><g fill="#fff">{m["body"].replace('id="c','id="rmc').replace('url(#c','url(#rmc')}</g></g></mask>
<filter id="soft" x="-20%" y="-20%" width="140%" height="160%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>'''
    bgsvg=(f'<rect width="512" height="512" fill="url(#bgl)"/>' if bg else '')
    shape=m["body"]
    shp=shape.replace('id="c','id="shc').replace('url(#c','url(#shc')
    edg=shape.replace('id="c','id="edc').replace('url(#c','url(#edc')
    art=(f'<g opacity=".55" transform="translate(0 16)" filter="url(#soft)"><g fill="#000">{shp}</g></g>'
         f'<g mask="url(#mk)"><rect x="{f(bx[0]-4)}" y="{f(bx[1]-4)}" width="{f(bx[2]+8)}" height="{f(bx[3]+8)}" fill="url(#chr)"/>'
         f'<rect x="{f(bx[0]-4)}" y="{f(bx[1]-4)}" width="{f(bx[2]+8)}" height="{f(bx[3]+8)}" fill="url(#sheen)"/>'
         f'<rect x="{f(bx[0]-4)}" y="{f(bx[1]-4)}" width="{f(bx[2]+8)}" height="{f(bx[3]+8)}" fill="url(#edge)" mask="url(#rm)"/></g>')
    out=(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}" role="img" aria-label="Qaqpa">'
            f'<title>Qaqpa {mid}, chrome on black</title>{defs}{bgsvg}<g transform="{T}">{art}</g></svg>')
    CHN[0]+=1; k='k'+str(CHN[0])
    for i in ['bgl','chr','sheen','edge','mk','rim','rm','soft']:
        out=out.replace(f'id="{i}"',f'id="{i}{k}"').replace(f'url(#{i})',f'url(#{i}{k})')
    return out
for mid in ['C-2','C-6']:
    open(f'{OUT}/{mid}-chrome.svg','w').write(chrome_svg(mid)+'\n')
    open(os.path.join(os.path.dirname(__file__),f'avatar-{mid}.html'),'w').write(
        '<!doctype html><html><body style="margin:0;background:#0a0a0a">'+chrome_svg(mid,size=512,scale=0.80)+'</body></html>')
for lid in ['L-1','L-2']:
    w=WORDS['lockup-'+lid]; open(f'{OUT}/lockup-{lid}.svg','w').write(
      f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{w["vb"]}" role="img" aria-label="Qaqpa"><title>Qaqpa lockup {lid}: {w["title"]}</title><style>@import url({FONTS});</style><g fill="currentColor">{w["body"]}</g></svg>\n')

# banner: chrome C-2 + white D-9
bb,body=LOCAL['C-2']; wd=WORDS['D-9']
ban=f'''<!doctype html><html><head><meta charset="utf-8"><link href="{FONTS}" rel="stylesheet"><style>
body{{margin:0;width:1280px;height:640px;background:radial-gradient(120% 90% at 50% -10%,#2b2b2b 0%,#131313 45%,#0a0a0a 75%);display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f5f5f4;font-family:Geist,sans-serif;overflow:hidden}}
.row{{display:flex;align-items:center;gap:34px}} .tag{{margin-top:46px;font-size:22px;letter-spacing:.01em;color:#a8a29e}}
.grain{{position:fixed;inset:0;opacity:.035;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/></filter><rect width='160' height='160' filter='url(%23n)'/></svg>")}}
</style></head><body><div class="row">{chrome_svg('C-2',bg=False,size=196,scale=1.18)}
<svg viewBox="{wd['vb']}" style="height:164px;margin-top:38px"><g fill="#f5f5f4">{wd['body']}</g></svg></div>
<div class="tag">Private Telegram channels, paid in shielded Zcash</div><div class="grain"></div></body></html>'''
open(os.path.join(os.path.dirname(__file__),'banner.html'),'w').write(ban)

# ---------- extra rows at the top of the sheet ----------
def big(wid,h=150):
    w=WORDS[wid]; return f'<svg viewBox="{w["vb"]}" style="height:{h}px;width:auto;display:block"><g fill="currentColor">{w["body"]}</g></svg>'
EXTRA_HTML=f'''<h2>Round 3: top two, chrome on black, and the wordmark</h2>
<div class="row">
 <div class="lab"><b>Chrome</b><span>C-2 and C-6</span><i>Greys only. Mask-filled gradient, sheen, edge light.</i></div>
 <div style="width:210px;height:210px;border-radius:16px;overflow:hidden">{chrome_svg('C-2',size=210)}</div>
 <div style="width:210px;height:210px;border-radius:50%;overflow:hidden">{chrome_svg('C-2',size=210,scale=.8)}</div>
 <div style="width:210px;height:210px;border-radius:16px;overflow:hidden">{chrome_svg('C-6',size=210)}</div>
 <div style="width:210px;height:210px;border-radius:50%;overflow:hidden">{chrome_svg('C-6',size=210,scale=.8)}</div>
</div>
<div class="wrow"><div class="lab"><b>D-9 large</b><span>Check the joins</span></div><div class="wt b" style="height:200px">{big('D-9',170)}</div><div class="wt w" style="height:200px">{big('D-9',170)}</div></div>
<div class="wrow"><div class="lab"><b>Lockups</b><span>L-1 C-2 + D-9, L-2 C-6 + D-9</span><i>One SVG each; the gate's posts drop to descender depth.</i></div><div class="wt b" style="height:150px;flex-direction:column;gap:14px">{big('lockup-L-1',56)}{big('lockup-L-2',56)}</div><div class="wt w" style="height:150px;flex-direction:column;gap:14px">{big('lockup-L-1',56)}{big('lockup-L-2',56)}</div></div>
'''
