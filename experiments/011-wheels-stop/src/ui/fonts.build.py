# How the "WS Sans" part of fonts.css was made. Not part of the build; kept so that it can be repeated.
#   fonttools varLib.instancer "Archivo[wdth,wght].ttf" wght=400:800 wdth=75:100 -o part.ttf
#   python fonts.build.py part.ttf closed.ttf          then pyftsubset, see docs/LICENSES.md
# Archivo draws an open 4, and a large open 4 in a score reads as a mistake.
# Redraw it (same stem, bar, height, widths in every master) as a closed 4. Allowed by the OFL; no Reserved Font Name.
import sys, math
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer, models
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.ttLib.tables._g_l_y_f import Glyph, GlyphCoordinates
from fontTools.pens.ttGlyphPen import TTGlyphPen
src,out=sys.argv[1:3]; f=TTFont(src); gl=f['glyf']
locs=[(w,d) for w in (600,400,800) for d in (100,75)]; norm=[{'wght':(w-600)/200,'wdth':(d-100)/25} for w,d in locs]
inst=[instancer.instantiateVariableFont(TTFont(src),{'wght':w,'wdth':d}) for w,d in locs]
def shape(c):
    p=[tuple(q) for q in c]; x0=p[0][0]; y0=p[1][1]; xL=p[2][0]; tip=p[3][1]; y1=p[14][1]; H=p[7][1]; xR=p[24][0]; x1=p[-1][0]; stem=x1-x0
    xT=x1-1.14*stem; dx=xT-xL; dy=H-tip; w=0.9*stem*math.hypot(dx,dy)/dy; at=lambda y: xL+dx*(y-tip)/dy+w
    top=tip+(x0-w-xL)*dy/dx
    return [(x0,0),(x0,y0),(xL,y0),(xL,tip),(xT,H),(x1,H),(x1,y1),(xR,y1),(xR,y0),(x1,y0),(x1,0),(x0,y1),(x0,top),(at(y1),y1)]
model=models.VariationModel(norm,axisOrder=['wght','wdth'])
for name in ('four','four.tf','four.lf'):
    if name not in gl.glyphs: continue
    sets=[shape(i['glyf'][name].coordinates) for i in inst]; adv=[i['hmtx'][name][0] for i in inst]
    pen=TTGlyphPen(None); b=[(round(x),round(y)) for x,y in sets[0]]
    for part in (b[:11],b[11:]):
        pen.moveTo(part[0]); [pen.lineTo(q) for q in part[1:]]; pen.closePath()
    g=pen.glyph(); gl[name]=g; g.recalcBounds(gl)
    f['hmtx'][name]=(f['hmtx'][name][0],g.xMin)
    vals=[GlyphCoordinates([(round(x),round(y)) for x,y in s]+[(0,0),(a,0),(0,0),(0,0)]) for s,a in zip(sets,adv)]
    deltas=model.getDeltas(vals)
    f['gvar'].variations[name]=[TupleVariation(sup,[(round(x),round(y)) for x,y in dl]) for sup,dl in zip(model.supports[1:],deltas[1:])]
f.save(out)
