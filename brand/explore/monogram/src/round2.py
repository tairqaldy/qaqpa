# Round 2: narrow to four, refine counters, tails and small sizes.
# C-2 coin Q: even ring around a doorway counter; the doorway floor runs out as the tail
bb=(-168,-168,214,168); k=0.92
tail=P(rect(60,92,214,136))
b=P(ell(0,0,168,168)+arch(-84,84,-4,92),True)+tail
MARKS['C-2']=dict(title='Coin Q, threshold tail',note='Doorway counter in a solid coin; the door floor runs out through the rim as the Q tail.',
    body=f'<g transform="{center(bb,k=k)}">{b}</g>'); BBOX['C-2']=cbox(bb,k)
# C-6 gate qp: taller leaves, wider seam, longer posts
R,s,g,base,leg=150,42,10,132,214
yo=-(R*R-g*g)**.5; yi=-((R-s)**2-(g+s)**2)**.5
door=(f'<path fill-rule="evenodd" d="M{-g} {base}H{-R}V0A{R} {R} 0 0 1 {-g} {f(yo)}Z'
      f'M{-R+s} {base-s}V0A{R-s} {R-s} 0 0 1 {-g-s} {f(yi)}V{base-s}Z"/>'+P(rect(-g-s,base-s,-g,leg)))
bb=(-150,-150,150,leg); k=0.98
MARKS['C-6']=dict(title='Gate qp',note='One arch, two leaves: q on the left, p on the right. The seam is the gap of an opening gate; the descenders are its posts.',
    body=f'<g transform="{center(bb,k=k)}">{door}<g transform="scale(-1 1)">{door}</g></g>'); BBOX['C-6']=cbox(bb,k)
# C-9 doorway seam q (C-3 + C-4)
x1,r,sw,gap=196,98,50,18
bb=(0,0,x1,340); k=1.0
b=(f'<clipPath id="c9"><rect x="-10" y="-10" width="{x1-sw-gap+10}" height="400"/></clipPath>'
   f'<path clip-path="url(#c9)" fill-rule="evenodd" d="{arch_ring(0,x1,r,236,sw)}"/>'+P(rect(x1-sw,0,x1,340)))
MARKS['C-9']=dict(title='Doorway q, seam',note='C-3 and C-4 merged: a doorway bowl, a post for the stem, light between them.',
    body=f'<g transform="{center(bb,k=k)}">{b}</g>'); BBOX['C-9']=cbox(bb,k)
# C-10 serif Q: condensed oval around a doorway counter, flat threshold tail; contrast like Instrument Serif
bb=(-132,-176,190,176); k=0.96
b=P(ell(0,0,132,176)+arch(-62,62,-52,124),True)+P(rect(40,124,190,152))
MARKS['C-10']=dict(title='Serif Q, threshold tail',note='Instrument Serif proportions: tall oval, doorway counter, thin top and thick sides, hairline-flat tail.',
    body=f'<g transform="{center(bb,k=k)}">{b}</g>'); BBOX['C-10']=cbox(bb,k)
SHOW_MARKS=['C-2','C-6','C-9','C-10']

# ---------- wordmarks ----------
IS="font-family:'Instrument Serif',serif"
def thresh(x0,x1,th=2.6,y=95.5):
    return P(rect(x0,y-th,x1,y))
word('D-7','Qaqpa, threshold','Custom detail: the Q tail runs on as a hairline threshold; q, q and p stand on it.','-4 0 216 100',
     f'<text x="0" y="74" style="{IS};font-size:100px;letter-spacing:-1px">Qaqpa</text>'+thresh(44,212))
word('D-8','Qaqpa, threshold under the gate','Same, but the line stops under the p: it spans only the q-q-p gate.','-4 0 216 100',
     f'<text x="0" y="74" style="{IS};font-size:100px;letter-spacing:-1px">Qaqpa</text>'+thresh(44,156))
WORDS['D-3']['vb']='-4 0 232 98'
SHOW_WORDS=['D-1','D-7','D-8','D-3','D-4']

NSD="font-family:'Noto Serif Display',serif;font-stretch:72%"
CYR=[('Instrument Serif',f'<text x="0" y="70" style="{IS};font-size:100px">Қақпа</text>','-4 0 270 92','No Cyrillic in Instrument Serif: fallback serif, wrong.'),
     ('Noto Serif Display, 72% width',f'<text x="0" y="74" style="{NSD};font-size:100px;letter-spacing:-1px">Қақпа</text>'+thresh(60,212,2.6,96),'-4 0 230 100','Closest free Cyrillic match: condensed, high contrast. Threshold added.'),
     ('Geist 500','<text x="0" y="74" style="font-family:Geist,sans-serif;font-weight:500;font-size:100px;letter-spacing:-4px">Қақпа</text>','-10 0 300 94','Geist has Cyrillic.')]

LOCKUPS.clear()
LOCKUPS+= [('L-1','C-2','D-7',.32,1.0,'C-2 + D-7'),('L-2','C-6','D-7',.32,1.0,'C-6 + D-7'),('L-3','C-10','D-8',.30,1.0,'C-10 + D-8')]
