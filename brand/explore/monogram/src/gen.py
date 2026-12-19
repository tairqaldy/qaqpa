import sys, json, os, html
sys.path.insert(0, os.path.dirname(__file__))
from geo import *
OUT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # brand/explore/monogram
ROUND=int(sys.argv[1]) if len(sys.argv)>1 else 1
FONTS="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Geist:wght@400;500;600&display=swap"
FONTS2="https://fonts.googleapis.com/css2?family=Noto+Serif+Display:wdth,wght@62.5..100,400&display=swap"

BBOX={}
def center(bbox, cx=256, cy=256, k=1.0):
    x0,y0,x1,y1=bbox
    return f'translate({f(cx)} {f(cy)}) scale({f(k) if k!=1 else 1}) translate({f(-(x0+x1)/2)} {f(-(y0+y1)/2)})'
def cbox(bbox,k=1.0):
    x0,y0,x1,y1=bbox; w=(x1-x0)*k; h=(y1-y0)*k; return (256-w/2,256-h/2,w,h)
EO=' fill-rule="evenodd"'
def P(d, eo=False): return f'<path d="{d}"{EO if eo else ""}/>'

MARKS={}   # id -> dict(title, note, body)
def mark(mid, title, note, body): MARKS[mid]=dict(title=title, note=note, body=body)

# ---------- C-1 arch Q, threshold tail ----------
b = P(arch_ring(0,212,106,242,50),True)+P(rect(200,192,276,242))
mark('C-1','Arch Q, threshold tail','Counter and outline are a doorway; the floor runs out to the right as the Q tail.',
     f'<g transform="{center((0,0,276,242))}">{b}</g>')
# ---------- C-2 coin Q ----------
b = (P(ell(0,0,170,170)+arch(-60,60,-24,80),True)+P(rect(124,80,196,118)))
mark('C-2','Coin Q','Solid disc, doorway counter, a flat tail leaving the rim.',
     f'<g transform="{center((-170,-170,196,170))}">{b}</g>')
# ---------- C-3 arch q with key bit ----------
b = P(arch_ring(0,176,88,206,48),True)+P(rect(128,88,176,310))+P(rect(176,266,220,310))
mark('C-3','Arch q, key bit','Lowercase q: the bowl is a doorway, the descender ends in a short bit.',
     f'<g transform="{center((0,0,220,310))}">{b}</g>')
# ---------- C-4 stencil q ----------
b = (f'<clipPath id="c4"><rect x="-200" y="-200" width="242" height="400"/></clipPath>'
     f'<path clip-path="url(#c4)" fill-rule="evenodd" d="{ring(0,0,104,56)}"/>'+P(rect(56,-104,104,200)))
mark('C-4','Seam q','Stencil q: a hairline of light between bowl and stem, the gap of a gate.',
     f'<g transform="{center((-104,-104,104,200))}">{b}</g>')
# ---------- C-5 qp doors ----------
half = P(ring(-94,0,88,44),True)+P(rect(-50,-88,-6,180))
b = half + f'<g transform="scale(-1 1)">{half}</g>'
mark('C-5','qp doors','The q and p of qaqpa are mirror images: two doors with a seam between them.',
     f'<g transform="{center((-182,-88,182,180))}">{b}</g>')
# ---------- C-6 arch gate qp ----------
R,s=150,44
yo=-(R*R-36)**.5; yi=-((R-s)**2-50**2)**.5
door=(f'<path fill-rule="evenodd" d="M-6 120H-150V0A{R} {R} 0 0 1 -6 {f(yo)}Z'
      f'M-106 76V0A{R-s} {R-s} 0 0 1 -50 {f(yi)}V76Z"/>'+P(rect(-50,76,-6,190)))
b = door + f'<g transform="scale(-1 1)">{door}</g>'
mark('C-6','Gate qp','One arch split by a seam; each leaf is a letter (q, p), the descenders are the posts.',
     f'<g transform="{center((-150,-150,150,190))}">{b}</g>')
# ---------- C-7 Q/q (Kazakh Q = Қ) ----------
b = P(ring(0,0,130,80),True)+P(rect(80,10,130,200))
mark('C-7','Q with a қ drop','Latin Q is the Kazakh Қ. Its tail is the straight drop of қ.',
     f'<g transform="{center((-130,-130,130,200))}">{b}</g>')
# ---------- C-8 door ajar ----------
b = (f'<clipPath id="c8"><rect x="-300" y="-300" width="346" height="600"/></clipPath>'
     f'<path clip-path="url(#c8)" fill-rule="evenodd" d="{arch_ring(-108,108,0,136,48)}"/>'
     +P(rect(76,24,124,196)))
mark('C-8','Door ajar','The right side of the doorway has swung out and down: that leaf is the Q tail.',
     f'<g transform="{center((-108,-108,124,196))}">{b}</g>')

# ---------- drawn wordmark module ----------
def drawn_word(style='round', s=16, gaps=(14,14,22,10)):
    """q a q p a from one bowl module. y: 0 x-height top, 100 baseline, 145 descender."""
    out=[]; x=0
    def bowl(cx):
        if style=='round': return P(ring(cx,50,46,46-s,51,51-s),True)
        return P(arch_ring(cx-46,cx+46,46,100,s,s-2),True)
    def q(x0,desc=True):
        cx=x0+46; out.append(bowl(cx)); out.append(P(rect(cx+46-s,0 if style=='round' else 46,cx+46,145 if desc else 100)))
        return x0+92
    def p(x0):
        cx=x0+46; out.append(bowl(cx)); out.append(P(rect(x0,0 if style=='round' else 46,x0+s,145)))
        return x0+92
    x=q(0); x=q(x+gaps[0],False); x=q(x+gaps[1]); x=p(x+gaps[2]); x=q(x+gaps[3],False)
    return ''.join(out), x

WORDS={}
def word(wid,title,note,vb,body,font=None):
    WORDS[wid]=dict(title=title,note=note,vb=vb,body=body,font=font)
IS="font-family:'Instrument Serif',serif"
word('D-1','Instrument Serif, Qaqpa','Plain set, tracked -1%.','-4 0 222 98',
     f'<text x="0" y="74" style="{IS};font-size:100px;letter-spacing:-1px">Qaqpa</text>','is')
# D-2 mirrored pair: p replaced by a mirrored q, the pair pulled together
t=3
word('D-2','Instrument Serif, mirrored qp','The p is the q mirrored, so q|p is an exact pair of doors.','-4 0 216 98',
     f'<text x="0" y="74" style="{IS};font-size:100px">qaq</text>'
     f'<text transform="translate({f(172.7-t)} 0) scale(-1 1)" x="0" y="74" style="{IS};font-size:100px">q</text>'
     f'<text x="{f(172.7-t)}" y="74" style="{IS};font-size:100px">a</text>','is')
word('D-3','Instrument Serif Italic','For comparison: the italic is warmer, less institutional.','-4 0 222 98',
     f'<text x="0" y="74" style="{IS};font-style:italic;font-size:100px;letter-spacing:-1px">Qaqpa</text>','is')
word('D-4','Geist 500','UI font, for comparison.','-6 0 290 92',
     f'<text x="0" y="56" style="font-family:Geist,sans-serif;font-weight:500;font-size:100px;letter-spacing:-4px">qaqpa</text>','g')
body,w=drawn_word('round'); word('D-5','Drawn: one round module','q, a, p from one bowl and one stem.',f'-4 -6 {w+8} 157',body)
body,w=drawn_word('arch');  word('D-6','Drawn: one doorway module','The bowl is a doorway; every letter is a gate.',f'-4 -6 {w+8} 157',body)

CYR=[('Instrument Serif',f'<text x="0" y="70" style="{IS};font-size:100px">Қақпа</text>','-4 0 270 92','Instrument Serif has no Cyrillic: this is the fallback serif.'),
     ('Geist 500','<text x="0" y="74" style="font-family:Geist,sans-serif;font-weight:500;font-size:100px;letter-spacing:-4px">Қақпа</text>','-10 0 300 94','Geist has Cyrillic.')]

LOCKUPS=[]
def lockup(lid, mid, wid, gap=0.55, scale=1.0, title=''):
    LOCKUPS.append((lid,mid,wid,gap,scale,title))
lockup('L-1','C-3','D-5',title='C-3 + drawn round')
lockup('L-2','C-1','D-1',title='C-1 + Instrument Serif')

# extra hooks from later rounds
EXTRA_HTML=''
if os.path.exists(os.path.join(os.path.dirname(__file__),f'round{ROUND}.py')):
    exec(open(os.path.join(os.path.dirname(__file__),f'round{ROUND}.py')).read())

# ---------- write files ----------
def svg_mark(mid, color='currentColor', extra=''):
    m=MARKS[mid]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" role="img" aria-label="Qaqpa">'
            f'<title>Qaqpa {mid}: {m["title"]}</title>{extra}<g fill="{color}">{m["body"]}</g></svg>')
def font_style(font):
    if not font: return ''
    return f'<style>@import url(\'{FONTS}\');</style>'
def svg_word(wid, color='currentColor'):
    w=WORDS[wid]
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{w["vb"]}" role="img" aria-label="Qaqpa">'
            f'<title>Qaqpa {wid}: {w["title"]}</title>{font_style(w["font"])}<g fill="{color}">{w["body"]}</g></svg>')
for mid in MARKS: open(f'{OUT}/{mid}.svg','w').write(svg_mark(mid)+'\n')
for wid in WORDS: open(f'{OUT}/{wid}.svg','w').write(svg_word(wid)+'\n')


SHOW=globals().get('SHOW_MARKS', list(MARKS))
SHOWW=globals().get('SHOW_WORDS', list(WORDS))

def inline_mark(mid, cls=''):
    m=MARKS[mid]
    body=m['body'].replace('id="c','id="'+cls+'c').replace('url(#c','url(#'+cls+'c')
    return f'<svg viewBox="0 0 512 512"><g fill="currentColor">{body}</g></svg>'
uid=[0]
def im(mid):
    uid[0]+=1; return inline_mark(mid, f'u{uid[0]}')
rows=[]
for mid in SHOW:
    m=MARKS[mid]
    rows.append(f'''<div class="row"><div class="lab"><b>{mid}</b><span>{html.escape(m["title"])}</span><i>{html.escape(m["note"])}</i></div>
 <div class="t b s128">{im(mid)}</div><div class="t w s128">{im(mid)}</div>
 <div class="t b s128 circ">{im(mid)}</div><div class="t w s128 circ">{im(mid)}</div>
 <div class="sm b"><div style="width:64px">{im(mid)}</div><div style="width:32px">{im(mid)}</div><div style="width:16px">{im(mid)}</div></div>
 <div class="sm w"><div style="width:64px">{im(mid)}</div><div style="width:32px">{im(mid)}</div><div style="width:16px">{im(mid)}</div></div>
 <div class="px"><canvas data-m="{mid}" data-bg="#0a0a0a" data-fg="#f5f5f4" data-n="16"></canvas><canvas data-m="{mid}" data-bg="#fafaf9" data-fg="#0a0a0a" data-n="16"></canvas></div></div>''')
wrows=[]
for wid in SHOWW:
    w=WORDS[wid]; inner=f'<svg viewBox="{w["vb"]}"><g fill="currentColor">{w["body"]}</g></svg>'
    wrows.append(f'''<div class="wrow"><div class="lab"><b>{wid}</b><span>{html.escape(w["title"])}</span><i>{html.escape(w["note"])}</i></div>
 <div class="wt b"><div class="wl">{inner}</div><div class="ws">{inner}</div></div><div class="wt w"><div class="wl">{inner}</div><div class="ws">{inner}</div></div></div>''')
crows=[]
for name,body,vb,note in CYR:
    inner=f'<svg viewBox="{vb}"><g fill="currentColor">{body}</g></svg>'
    crows.append(f'<div class="wrow"><div class="lab"><b>Қақпа</b><span>{name}</span><i>{note}</i></div><div class="wt b"><div class="wl">{inner}</div></div><div class="wt w"><div class="wl">{inner}</div></div></div>')
lrows=[]
for lid,mid,wid,gap,scale,title in LOCKUPS:
    w=WORDS[wid]; x0,y0,ww,hh=map(float,w['vb'].split())
    bx=BBOX.get(mid,(64,64,384,384))
    mh=0.76*scale*bx[3]/max(bx[3],1)
    def inner():
        uid[0]+=1; body=MARKS[mid]['body'].replace('id="c','id="L'+str(uid[0])+'c').replace('url(#c','url(#L'+str(uid[0])+'c')
        return (f'<svg class="lm" viewBox="{f(bx[0])} {f(bx[1])} {f(bx[2])} {f(bx[3])}" style="height:{f(mh)}em;width:auto;align-self:flex-start;margin-top:{f(0.5-0.0)}em"><g fill="currentColor">{body}</g></svg>'
                f'<svg class="lw" viewBox="{w["vb"]}" style="height:{f(hh/100)}em;margin-left:{gap}em"><g fill="currentColor">{w["body"]}</g></svg>')
    lrows.append(f'<div class="wrow"><div class="lab"><b>{lid}</b><span>{title}</span></div><div class="lt b">{inner()}</div><div class="lt w">{inner()}</div></div>')

SRC=json.dumps({mid:svg_mark(mid) for mid in MARKS})
page=f'''<!doctype html><html><head><meta charset="utf-8"><title>Qaqpa monogram and wordmark, round {ROUND}</title>
<link href="{FONTS}" rel="stylesheet"><link href="{FONTS2}" rel="stylesheet">
<style>
*{{box-sizing:border-box}} body{{margin:0;background:#151515;color:#d6d3d1;font:13px/1.35 Geist,system-ui,sans-serif;padding:22px 26px}}
h1{{font:400 38px/1 'Instrument Serif',serif;color:#f5f5f4;margin:0 0 4px}} h2{{font:500 12px Geist;letter-spacing:.14em;text-transform:uppercase;color:#a8a29e;margin:20px 0 8px}}
.meta{{color:#78716c;margin-bottom:6px}}
.row,.wrow{{display:flex;align-items:center;gap:10px;margin:0 0 8px}}
.lab{{width:190px;flex:none;display:flex;flex-direction:column;gap:2px}} .lab b{{color:#f5f5f4;font-weight:600}} .lab span{{color:#d6d3d1}} .lab i{{font-style:normal;color:#78716c;font-size:11.5px}}
.b{{background:#0a0a0a;color:#f5f5f4}} .w{{background:#fafaf9;color:#0a0a0a}}
.t{{flex:none;border-radius:12px;display:grid;place-items:center;overflow:hidden}} .s128{{width:128px;height:128px}} .t svg{{width:128px;height:128px;display:block}}
.circ{{border-radius:50%;outline:1px solid #333}} .w.circ{{background:#fafaf9}} .b.circ{{background:#000}}
.sm{{flex:none;height:128px;width:150px;border-radius:12px;display:flex;align-items:center;justify-content:center;gap:12px}} .sm svg{{display:block;width:100%;height:auto}}
.px{{display:flex;flex-direction:column;gap:6px}} .px canvas{{width:58px;height:58px;image-rendering:pixelated;border-radius:6px;display:block}}
.wt{{flex:1;height:118px;border-radius:12px;display:flex;align-items:center;justify-content:space-around;padding:0 18px}} .wl svg{{height:64px;width:auto;display:block}} .ws svg{{height:20px;width:auto;display:block}}
.lt{{flex:1;height:130px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:56px}} .lt svg{{display:block}} .lt .lw{{width:auto}}
</style></head><body>
<h1>Qaqpa: monogram (C) and wordmark (D), round {ROUND}</h1>
<div class="meta">Tiles: 128 on black and white, circle crop (Telegram), 64/32/16 px, then the 16 px raster enlarged. One colour (currentColor).</div>
{EXTRA_HTML}
<h2>Monograms</h2>{''.join(rows)}
<h2>Wordmarks (display 64 px and 20 px)</h2>{''.join(wrows)}
<h2>Cyrillic check</h2>{''.join(crows)}
<h2>Lockups</h2>{''.join(lrows)}
<script>
const SRC={SRC};
document.querySelectorAll('canvas[data-m]').forEach(cv=>{{
  const n=+cv.dataset.n; cv.width=n; cv.height=n; const ctx=cv.getContext('2d');
  ctx.fillStyle=cv.dataset.bg; ctx.fillRect(0,0,n,n);
  const img=new Image(); img.onload=()=>ctx.drawImage(img,0,0,n,n);
  img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(SRC[cv.dataset.m].replace(/currentColor/g,cv.dataset.fg));
}});
</script></body></html>'''
open(f'{OUT}/sheet.html','w').write(page)
print('marks',list(MARKS),'words',list(WORDS))
