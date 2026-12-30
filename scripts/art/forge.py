"""Rebuild the original tabletop props with Blender 4.5, Cycles and Basis Universal.

Run in Python 3.11 with bpy 4.5.9. No source art, models or network are needed.
Geometry authored in local mm. Blender Z-up becomes glTF Y-up on export.
"""
import argparse
import json
import math
import os
import re
import shutil
import struct
import subprocess
import tempfile
from math import cos, sin, tau, pi, sqrt
from pathlib import Path

import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
ART = ROOT / "specs" / "tech-art"
S = json.loads((ART / "table_metrics.json").read_text())
WOOD, FELT, AMBER, BLUE, WAX = re.findall(
    r"#[0-9a-fA-F]{6}", (ART / "shader_specs.md").read_text()
)

def pigment(code, scale=1, desaturate=0):
    rgb = [int(code[i:i+2], 16) / 255 for i in (1, 3, 5)]
    linear = [c/12.92 if c < .04045 else ((c+.055)/1.055)**2.4 for c in rgb]
    return tuple(min(.96, scale * (c + desaturate * (max(linear) - c))) for c in linear)

# Albedo, roughness, metalness and translucency. These names are stable PBR slots in models.tsx.
TONES = {
    "Porcelain":(pigment(AMBER, 1.12, .73), .54, .01, 1),
    "Glaze":    (pigment(AMBER, .74, .61), .63, .01, 1),
    "Lacquer":  (pigment(WAX, 1.41, .021), .46, .053, 1),
    "Gaze":     ((.99,.99,.99), .28, .05, 1),
    "Rouge":    (pigment(WAX, 1.27, .035), .48, .06, 1),
    "Ivory":    (pigment(AMBER, 1.135, .695), .49, .015, 1),
    "Brass":    (pigment(AMBER, .89, .12), .43, .78, 1),
    "Chased":   (pigment(AMBER, 1.26, .24), .31, .78, 1),
    "Bronze":   (pigment(AMBER, .42), .55, .73, 1),
    "Walnut":   (pigment(WOOD, 7.6), .69, .07, 1),
    "Ebony":    (pigment(WOOD, 1.49), .62, .15, 1),
    "Turquoise":(pigment(BLUE, .28), .29, .25, 1),
    "Felt":     (pigment(FELT, 1.45), .98, 0, 1),
    "Seal":     (pigment(WAX, 1.17), .43, .04, 1),
    "Black":    (pigment(WOOD, .17), .53, .18, 1),
    "Glass":    (pigment(AMBER, 1, .69), .16, .32, .165),
}

def material(name):
    rgb, rough, metal, alpha = TONES[name]
    mat = bpy.data.materials.new("Vigil." + name)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get("Principled BSDF").inputs
    p['Base Color'].default_value = (*rgb,1)
    p['Roughness'].default_value = rough
    p['Metallic'].default_value = metal
    if alpha < 1:
        p['Alpha'].default_value = alpha
        mat.surface_render_method = 'BLENDED'
    mat.use_backface_culling = alpha >= 1
    return mat

def circle(a, r, h, base=(0,0,0)):
    return (base[0] + sin(a)*r, base[1] - cos(a)*r, base[2]+h)

def smooth(points,steps=5):
    pts = [Vector(p) for p in points]
    result=[pts[0]]
    for i in range(1,len(pts)):
        a,b,c,d = pts[max(0,i-2)],pts[i-1],pts[i],pts[min(i+1,len(pts)-1)]
        for j in range(1,steps+1):
            u=j/steps
            result.append(.5*(2*b+(c-a)*u+(2*a-5*b+4*c-d)*u*u+(-a+3*b-3*c+d)*u**3))
    return result

class Forge:
    def __init__(self):
        self.verts=[]
        self.faces=[]
        self.paints=[]
        self.smooth=[]
        self.eye_paint={}

    def sheet(self, rows, paint, closed=False, cap=False, rounded=True):
        n=len(rows[0])
        start=len(self.verts)
        for row in rows:
            self.verts.extend(tuple(v) for v in row)
        def polygon(ids,rounding=rounded):
            self.faces.append(tuple(start+i for i in ids))
            self.paints.append(paint)
            self.smooth.append(rounding)
        for j in range(len(rows)-1+int(closed)):
            a=j*n
            b=(j+1)%len(rows)*n
            for i in range(n):
                ii=(i+1)%n
                polygon([a+i,a+ii,b+ii,b+i])
        if cap:
            polygon(reversed(range(n)),False)
            polygon(range((len(rows)-1)*n,len(rows)*n),False)

    def turn(self, profile, paint, origin=(0,0,0), n=48, capped=True, flute=None):
        rings=[]
        for j,(r,z) in enumerate(profile):
            rings.append([circle(i*tau/n,r if flute is None else flute(r,z,i*tau/n,j),z,origin) for i in range(n)])
        self.sheet(rings,paint,cap=capped)

    def rod(self, path, width, paint, n=7, curve=False, closed=False):
        pts=smooth(path) if curve else [Vector(k) for k in path]
        if closed and (pts[0]-pts[-1]).length<.00001:
            pts.pop()
        rows=[]
        u=None
        for j,p in enumerate(pts):
            before=pts[j-1] if closed or j else p
            after=pts[(j+1)%len(pts)] if closed or j<len(pts)-1 else p
            t=(after-before).normalized()
            if u is None:
                u=t.orthogonal().normalized()
            v=t.cross(u).normalized()
            u=v.cross(t).normalized()
            r=width(j/(len(pts)-1)) if callable(width) else width
            rows.append([p+r*(u*cos(i*tau/n)+v*sin(i*tau/n)) for i in range(n)])
        self.sheet(rows,paint,closed=closed,cap=not closed)

    def ring(self, r, z, wire, paint, n=48, tube=6, pos=(0,0,0)):
        self.rod([circle(i*tau/n,r,z,pos) for i in range(n)],wire,paint,n=tube,closed=True)

    def bead(self,center,r,paint,n=9,k=5):
        scale=r if isinstance(r,tuple) else (r,r,r)
        rows=[]
        for j in range(k+1):
            a=pi*(j/k-.5)*.992
            rows.append([(center[0]+sin(i*tau/n)*cos(a)*scale[0],center[1]-cos(i*tau/n)*cos(a)*scale[1],
                         center[2]+sin(a)*scale[2]) for i in range(n)])
        self.sheet(rows,paint,cap=True)

    def box(self,pos,dims,paint,bevel=.8,angle=0):
        x,y,z=pos
        w,d,h=(k/2 for k in dims)
        b=min(bevel,min(w,d,h)*.68)
        faces=[]
        for inset,elev in ((b,-h),(.22*b,-h+.26*b),(0,-h+b),(0,h-b),(.22*b,h-.26*b),(b,h)):
            px,py=w-inset,d-inset
            points=[]
            a=min(b,px*.45,py*.45)
            for u,v in ((px-a,-py),(px,-py+a),(px,py-a),(px-a,py),(-px+a,py),(-px,py-a),(-px,-py+a),(-px+a,-py)):
                points.append((x+u*cos(angle)-v*sin(angle),y+v*cos(angle)+u*sin(angle),z+elev))
            faces.append(points)
        self.sheet(faces,paint,cap=True,rounded=False)

    def object(self, name):
        mesh=bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(x*.001 for x in v) for v in self.verts],[],self.faces)
        names=list(dict.fromkeys(self.paints))
        for slot in names:
            mesh.materials.append(material(slot))
        for poly,paint,shade in zip(mesh.polygons,self.paints,self.smooth):
            poly.material_index=names.index(paint)
            poly.use_smooth=shade
        mesh.update()
        mesh.validate()
        obj=bpy.data.objects.new(name,mesh)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active=obj
        obj.select_set(True)
        # Slightly different brightness on every ridge and oxidised corners.
        attr=mesh.color_attributes.new(name="Patina",type='BYTE_COLOR',domain='POINT')
        mesh.color_attributes.active_color=attr
        for v in mesh.vertices:
            x,y,z=v.co*1000
            tarnish=.83+.081*sin(z*3.3+x*.7)+.072*sin(y*.4-z*.52)
            age=max(0,sin(x*.09+z*.17+cos(y*.23))-.55)
            if name=='mask':
                grain=sin(x*1.82+z*3.11)*sin(y*.86-x*.24)
                shade=.94+.026*grain+.015*cos(z*.28+sin(x*.36))
                tea=max(0,age+abs(x)/218-.26)
                blush=math.exp(-((abs(x)-46)/19)**2-((z+22)/13)**2)
                attr.data[v.index].color=(*self.eye_paint.get(v.index,(
                    shade-tea*.12,shade-tea*.21-blush*.42,shade-tea*.31-blush*.46)),1)
            else:
                attr.data[v.index].color=(tarnish-age*.68,tarnish-age*.27,tarnish-age*.12,1)
        return obj

def coin(f):
    # The square perforation and raised rim cast real shadows on the stack below.
    r=S['tray']['chipRadius']*1000
    h=S['tray']['chipHeight']*500
    n=32
    profile=[(.258,-.70),(.295,-.84),(.86,-.84),(.88,-1),(.964,-1),(1,-.68),(1,.68),
             (.964,1),(.88,1),(.86,.84),(.295,.84),(.258,.70)]
    rows=[]
    for radius,z in profile:
        row=[]
        for i in range(n):
            a=i*tau/n
            scale=1/max(abs(cos(a)),abs(sin(a))) if radius<.3 else 1
            row.append(circle(a,r*scale*radius,h*z))
        rows.append(row)
    f.sheet(rows,'Brass',closed=True)
    f.ring(r*.794,h*.88,h*.092,'Chased',n=32,tube=4)
    f.ring(r*.951,h*1.02,h*.093,'Chased',n=40,tube=4)
    for i in range(8):
        a=i*pi/4
        size=2.83 if i%2==0 else 1.82
        f.turn([(size,.0),(size*.95,.48),(size*.72,.83)],'Bronze',circle(a,r*.567,h*.815),n=4)

def lamp(f):
    # Bell-footed hurricane lantern with repoussé lotus reservoir.
    f.turn([(74,0),(83,1),(88,4),(88,7),(82,10),(80,10.3),(72,13),(62,15),(54,17),
        (44,23),(39,27),(38,32),(34,35),(33,40),(36,45),(43,50),(47,54),(48,60),
        (51,65),(61,71),(65,78),(66,90),(64,97),(58,104),(50,109),(42,114),
        (36,116),(29,122),(27,125),(26,133)],'Bronze',n=72)
    for r,z,w in [(86,4,2.2),(82,10,1.31),(57,16,1.51),(42,24,1.4),(37,37,2.6),
                  (48,55,1.47),(47,61,2.3),(67,85,1.36),(67,91,1.36),
                  (55,108,1.2),(36,117,1.6),(27,123,1.2),(27,132,1.6)]:
        f.ring(r,z,w,'Chased' if z not in (10,37,85,117) else 'Brass',n=56)
    f.turn([(39,25),(42,28),(43,30),(40,34),(37,35)],'Brass')
    f.turn([(48,57),(55,64),(66,71),(72,81),(72,89),(68,98),(60,103),(45,112),(32,116)],
           'Brass',n=128,flute=lambda r,z,a,j:r+(cos(16*a)*2.8-1)*sin(j*pi/8))
    f.turn([(70,80),(73,82),(73,92),(70,94)],'Ebony',n=64)
    f.ring(73,82,1.4,'Chased',n=64)
    f.ring(73,92,1.4,'Chased',n=64)
    for i in range(16):
        a=i*tau/16
        f.rod([circle(a+offset,r,z) for offset,r,z in [(-.17,61,71),(-.075,70,74),(0,72,80),(.075,70,74),(.17,61,71)]],
              1.25,'Chased',n=5)
        f.rod([circle(a+offset,r,z) for offset,r,z in [(-.17,69,94),(-.11,61,103),(0,43,114),(.11,61,103),(.17,69,94)]],
              1.22,'Chased',n=5)
        f.bead(circle(a,73,87),(2.7,2.7,3.34),'Turquoise' if i%2==0 else 'Chased',n=7,k=3)
        f.rod([circle(a,78,11),circle(a+.06,68,15),circle(a,55,17.5)],1.06,'Chased',n=4)
    # Perforated crown around the wick and lightly tinted blown glass.
    f.turn([(28,130),(34,134),(34,138),(30,142),(34,148),(34,156)],'Black')
    f.turn([(32,132),(39,133),(42,137),(43,143)],'Brass',n=48,capped=False)
    f.ring(43,143,1.7,'Chased')
    f.turn([(14,154),(15,162),(13,168),(11,171),(8,173),(6,184)],'Ebony',n=24)
    f.ring(14,165,1.7,'Chased',n=24)
    for i in range(24):
        a=i*pi/12
        f.rod([circle(a-.104,43,142),circle(a,44,156),circle(a+.104,43,142)],1.87,'Brass',n=5)
        if not i%2:f.bead(circle(a,44,157),2.35,'Chased',n=6,k=3)
    f.turn([(36,138),(40,150),(45,161),(51,172),(55,184),(57,196),(57,207),(56,219),(52,234),
           (48,245),(43,259),(40,274),(39,286),(40,296),(42,304)],'Glass',capped=False,n=48)
    f.turn([(42,297),(46,298),(49,300),(48,304),(44,306),(39,308),(36,312),(29,315),(23,316),(18,319),
        (11,321),(6,325)],'Brass')
    f.ring(47.5,302,1.71,'Chased');f.ring(32,314,1.55,'Chased')
    f.turn([(8.4,320),(9,325),(6.3,329)],'Bronze',n=16)
    for j in range(12):f.bead(circle(j*pi/6,40,308),(2.7,2.7,1.6),'Ebony',n=6,k=3)
    for side in (-1,1):
        def knot(path,w,metal='Brass',n=8):
            f.rod([(side*x,y,z) for x,y,z in path],w,metal,n=n,curve=True)
        knot([(55,5,75),(78,6,119),(78,4,149),(70,3,210),(61,2,264),(58,2,289),(39,4,305)],3.66)
        knot([(60,6,99),(66,6,121),(68,5,134),(66,4,147),(60,4,163),(51,3,169)],1.77,'Chased',6)
        knot([(47,1,302),(57,0,276),(54,0,263),(49,0,266),(52,0,270)],1.36,'Chased',5)
        knot([(71,4,154),(77,4,147),(85,4,153),(83,4,162),(72,3,168)],1.69,'Chased',5)
        for x,z in [(79,135),(68,226),(59,285)]:
            f.bead((side*x,3,z),(5.6,5.8,7.4),'Chased')
            f.bead((side*x,-2,z),(3.6,3.1,5.2),'Turquoise')
        # Two thin protective wires curve in front of the glass.
        knot([(21,-35,144),(39,-38,172),(46,-41,202),
              (38,-31,240),(24,-34,285),(21,-36,299)],1.14,'Bronze',5)


def chest(f):
    # Four raised feet below a black velvet bed and planks set into a nested frame.
    for side in (-1,1):
        for fore in (-1,1):
            f.turn([(10,0),(11.7,2),(12.4,4),(11.6,6),(8,10)],'Bronze',(side*89,fore*47,0),n=12)
    f.box((0,0,12),(215,124,11),'Ebony',2)
    f.box((0,0,17),(217,121,4),'Brass')
    f.box((0,0,20),(206,114,5),'Felt')
    for s in (-1,1):
        f.box((s*100,0,51),(10,105,68),'Walnut',1.6)
        f.box((0,s*56,51),(210,10,68),'Walnut',1.6)
        f.box((0,s*54,50),(184,3,55),'Felt')
        for z in (25,48,71):
            f.box((0,s*60.7,z),(204,3.5,22.5),'Walnut')
            f.box((s*104.3,0,z),(4,105,22.5),'Walnut')
        for z in (22,80):
            f.box((0,s*61,z),(214,5,5),'Bronze')
            f.box((s*104.7,0,z),(4,116,5),'Bronze')
            f.rod([(-101,s*64,z),(101,s*64,z)],.85,'Chased')
        f.box((0,s*56,85),(210,12,6),'Brass')
        f.box((s*100,0,85),(12,106,6),'Brass')
        f.box((s*103,0,48),(8,40,22),'Bronze',2.2)
        f.rod([(s*110,-15,49),(s*117,-15,41),(s*117,-10,35),(s*117,10,35),(s*117,15,41),(s*110,15,49)],
              2.26,'Brass',curve=True)
        for y in (-15,15):
            f.bead((s*109,y,49),4,'Chased')
        for j in (-1,1):
            for x,span in ((99,12),(78,14)):
                f.box((j*x,s*63,50),(span,5,72),'Bronze')
                f.box((j*x,s*65.4,50),(span*.5,1.2,72),'Brass')
                for z in (23,38,63,79):
                    f.bead((j*x,s*66,z),(2.24,1.8,2.24),'Chased',n=8,k=4)
            f.box((j*104,s*52,50),(5,16,68),'Brass')
            f.box((j*77,s*62,82),(22,8,8),'Brass')
            for z in (21,80):
                f.rod([(j*21,s*63,z),(j*49,s*63,z),(j*53,s*63,z-6*(1 if z>50 else -1)),
                       (j*67,s*63,z-6*(1 if z>50 else -1))],1.2,'Chased')
    # Lock escutcheon with recessed key slot above the hovering action label.
    f.box((0,-64,70),(34,6,37),'Ebony',2.75)
    f.box((0,-67,71),(29,5,33),'Brass',2.4)
    for z in (60,82):
        for x in (-10,10):f.bead((x,-69.5,z),1.9,'Chased')
    f.bead((0,-70,73),(7.9,1.4,7.9),'Bronze',n=20)
    f.bead((0,-71.6,74),(3.85,1,3.85),'Black',n=16)
    f.box((0,-72,68),(3.6,1.22,9),'Black')
    # A warm strip of contrasting lining on the inside.
    f.box((0,0,26),(188,99,7),'Felt')
    f.rod([(-91,-46,30),(91,-46,30),(91,46,30),(-91,46,30)],1.15,'Bronze',closed=True)

def lid(f):
    f.box((0,0,-4),(206,116,12),'Ebony',2.7)
    f.box((0,0,-7),(214,123,4),'Brass',1.2)
    f.box((0,0,-1),(210,122,11.5),'Walnut',2.2)
    for i in range(-2,3):
        f.box((0,i*23.7,4.4-i*i*.54),(205,23.6,5),'Walnut',1)
    for side in (-1,1):
        f.box((0,side*59,1),(212,6.32,12),'Bronze')
        f.rod([(-104,side*59,6),(104,side*59,6)],1.24,'Chased')
        f.box((side*102,0,1),(9,124,13),'Bronze')
        f.box((side*78,0,2),(16,127,15),'Brass')
        f.box((side*78,0,9),(7,114,2.2),'Ebony')
        for y in (-53,-27,0,27,53):f.bead((side*78,y,10),2.17,'Chased',n=9,k=3)
        for d in (-1,1):
            f.rod([(side*56,d*51,6),(side*50,d*39,6.8),(side*32,d*43,7),
                   (side*25,d*49,6.1),(side*12,d*36,7.1)],1.2,'Chased',curve=True)
            f.box((side*53,d*48,7),(9,9,3),'Brass',angle=pi/4)
            f.bead((side*53,d*48,8.8),2.6,'Turquoise')
    f.turn([(28,5),(30,7),(29,9),(27,10)],'Bronze',n=8)
    f.ring(24,9.86,1.43,'Chased')
    f.turn([(19,10),(21,11),(19,13.5)],'Seal',n=32,flute=lambda r,z,a,j:r+1.7*sin(7*a+.9)+.62*sin(15*a))
    f.ring(15,13.6,1.14,'Chased',n=24)
    for k in range(4):
        a=pi*k/2
        f.rod([circle(a,12,13.86),circle(a+pi/4,4,13.86),circle(a+pi/2,12,13.86)],1.3,'Brass')
    f.box((0,-63,0),(28,5,16),'Brass')
    f.box((0,0,-10),(180,96,4),'Felt')
    for r in (30,38):
        f.ring(r,-12.2,.84,'Bronze')
    for a in range(12):
        f.rod([circle(a*pi/6,30,-12.3),circle((a+1)*pi/6,13,-12.3)],.82,'Chased')
    for x in (-54,54):
        f.rod([(x-12,62,-7),(x+12,62,-7)],4.9,'Brass',n=10)

def lever(f):
    # Spindle axis is along X once turned by the transform at the end.
    r=S['lever']['handle']*1000
    w=S['lever']['socketWidth']*430
    f.turn([(r*.773,-w),(r*.951,-w*.89),(r*.949,-w*.8),(r*.921,-w*.68),
        (r*.933,-w*.52),(r*.984,-w*.28),(r,0),(r*.984,w*.28),(r*.933,w*.52),
        (r*.921,w*.68),(r*.949,w*.8),(r*.951,w*.89),(r*.773,w)],'Seal',n=36)
    for sign in (-1,1):
        for k,rad in ((.58,.92),(.67,.91),(.83,.97),(.91,.94)):
            f.ring(r*rad,w*k*sign,1.25,'Brass',n=36)
    for a in range(10):
        base=a*tau/10
        f.rod([circle(base+u,r*(1-.061*abs(h)),h*w*.57)
          for u,h in ((0,-1),(.212,0),(0,1),(-.212,0))],.66,'Bronze',n=4,closed=True)
        f.bead(circle(base,r,0),1.41,'Chased',n=6,k=3)
    f.verts=[(z,y,-x) for x,y,z in f.verts]


def die(f):
    """Six carved faces. Pips are concave and lacquered, never decals on the shell."""
    scale=S['board']['die']*1000
    h=scale/2
    bevel=.205*h
    step=h/4
    axes=[(0,0,1),(0,-1,0),(1,0,0),(-1,0,0),(0,1,0),(0,0,-1)]
    spots=[[(0,0)],[(-1,-1),(1,1)],[(-1,-1),(0,0),(1,1)],
           [(-1,-1),(-1,1),(1,1),(1,-1)],
           [(-1,-1),(-1,1),(1,1),(1,-1),(0,0)],
           [(-1,-1),(-1,0),(-1,1),(1,1),(1,0),(1,-1)]]
    # Cube face patches share their outer edge even along the rounded corners.
    def rounded(x,y):
        p=Vector((x,y,h))
        q=Vector([max(bevel-h,min(h-bevel,k)) for k in p])
        return q+(p-q).normalized()*bevel
    def disk(x,y,r,z=0,rect=False,count=24):
        boundary=[]
        for i in range(count):
            a=tau*i/count
            dx,dy=cos(a),sin(a)
            radius=r/max(abs(dx),abs(dy)) if rect else r
            boundary.append((x+dx*radius,y+dy*radius,h+z))
        return boundary
    for value,normal in enumerate(axes):
        start=len(f.verts)
        side=Vector(normal)
        tangent=Vector((0,1,0) if abs(side.x)>.1 else (1,0,0))
        up=side.cross(tangent)
        border=[]
        for k in [1,.97,.94,.91,.88,.85,.823,.795,.75]:
            border.append([rounded(x,y) for x,y,_ in disk(0,0,h*k,rect=True,count=64)])
        f.sheet(border,"Ivory")
        for a in [-1,0,1]:
            for b in [-1,0,1]:
                x,y=a*step*2,b*step*2
                start_r=disk(x,y,step,rect=True)
                if (a,b) not in spots[value]:
                    f.sheet([start_r,disk(x,y,.01)],"Ivory",rounded=False)
                    continue
                r=(.92 if value==0 else .661)*step
                rim=disk(x,y,r)
                f.sheet([start_r,rim],"Ivory",rounded=False)
                lip=disk(x,y,.88*r,-.117*r)
                f.sheet([rim,disk(x,y,.921*r,-.03*r),lip],"Chased")
                hollow=[lip]+[disk(x,y,i*r,-r*(.117+.35*(1-i*i/.7744))) for i in [.74,.5,.21,.0001]]
                f.sheet(hollow,"Seal" if value in (0,3) else "Black")
        # Tiny, dark brass chamfer on the four corners.
        for a in [-1,1]:
            for b in [-1,1]:
                f.bead((a*h*.731,b*h*.731,h),(.42,.42,.14),"Bronze",8,4)
        f.verts[start:]=[tangent*x+up*y+side*z for x,y,z in f.verts[start:]]

def mask(f):
    """A festival fox carved as one curved shell. Two pointed ears, a rounded
    muzzle and a turned gold lip share the same continuous porcelain surface.
    Distinct material islands let the client move both eyes without a skeleton.
    """
    def bell(v):
        return math.exp(-v*v)

    def width(z):
        return 83-7*bell((z-43)/36)+2*bell((z+14)/24)

    def crown(u):
        a=abs(u)
        return 76-36*a*a+62*bell((a-.855)/.202)

    def base(u):
        return -85+73*(1-sqrt(1-.997*u*u))

    def relief(u,z):
        a=abs(u)
        x=a*width(z)
        dome=68-47*(1-sqrt(max(0,1-.996*u*u)))-16*(z/94)**2
        ear=-14*bell((x-65)/16)*bell((z-85)/25)
        cheek=8.2*bell((x-43)/24)*bell((z+20)/20)
        bridge=7.8*bell(x/12)*bell((z+4)/34)
        muzzle=12*bell((x-8)/20)*bell((z+30)/15)+4*bell(x/25)*bell((z+23)/24)
        # Shallow orbital planes keep the eyes legible in both lamp colours.
        socket=-2.4*bell((x-33)/18)*bell((z-1)/14)
        return dome+ear+cheek+bridge+muzzle+socket

    def loc(u,z,lift=0):
        return (width(z)*u,-relief(u,z)-lift,z)

    def point(x,z,lift=0):
        return loc(x/width(z),z,lift)

    n,h=160,114
    def sample(i,j):
        u=2*i/n-1
        return loc(u,base(u)+(crown(u)-base(u))*j/h)
    # The edges are intentionally open. Forge.sheet wraps a closed tube.
    start=len(f.verts)
    for j in range(h+1):
        for i in range(n+1):
            f.verts.append(sample(i,j))
            if i<n and j<h:
                a=start+i+j*(n+1)
                f.faces.append((a,a+1,a+n+2,a+n+1))
                f.paints.append("Porcelain")
                f.smooth.append(True)
    border=([sample(i,0) for i in range(n)]+[sample(n,j) for j in range(h)]
            +[sample(i,h) for i in range(n,0,-1)]+[sample(0,j) for j in range(h,0,-1)])
    f.sheet([[(x,y+3.3,z) for x,y,z in border],border],"Glaze")
    f.rod(border,.95,"Chased",n=6,closed=True)

    # Lacquer brush strokes are close to the surface, wide in the tangent
    # plane, narrow in depth. Pointed ends reproduce a lifted brush.
    def brush(path,r,paint,lift=.36,power=.65):
        curve=smooth([(x,0,z) for x,z in path],8)
        rows=[]
        for i,p in enumerate(curve):
            dx,_,dz=(curve[min(i+1,len(curve)-1)]-curve[max(i-1,0)]).normalized()
            w=max(.04,r*sin(i*pi/(len(curve)-1))**power)
            row=[]
            for j in range(10):
                a=j*tau/10
                x,z=p.x-dz*w*cos(a),p.z+dx*w*cos(a)
                row.append(point(x,z,lift+min(w,.42)*sin(a)))
            rows.append(row)
        f.sheet(rows,paint,cap=True)

    # Sung-brown button nose, little smiling mouth. No human lips or teeth.
    f.bead(point(0,-22,1),(8.6,4.3,5.1),"Ebony",n=28,k=14)
    brush([(-5,-20),(-1,-19),(3,-19)],.74,"Bronze",5.1)
    brush([(0,-23),(0,-27),(0,-32)],.91,"Ebony",.91)
    for side in (-1,1):
        def pen(path,w,paint,lift=.36,power=.65):
            brush([(x*side,z) for x,z in path],w,paint,lift,power)
        # Red ear lining. Follow the silhouette into two foiled folds.
        pen([(45,51),(59,74),(68,98)],8.4,"Lacquer",.52,.93)
        pen([(41,53),(50,71),(60,89),(68,100)],1.12,"Chased",.87)
        pen([(66,93),(67,71),(64,51)],1.75,"Chased",.96)
        pen([(58,58),(63,68),(65,78)],1.82,"Rouge",1.13)
        pen([(17,61),(29,55),(45,56),(60,63)],.88,"Chased",.56)
        # A petal, a fleck of gold and a shallow arch above each glass eye.
        pen([(0,32),(10,41),(15,55)],4.45,"Lacquer",.52)
        pen([(0,28),(10,33),(17,41),(21,49)],.87,"Chased",.86)
        pen([(21,24),(30,30),(41,31),(52,26)],2.48,"Lacquer",.72)
        pen([(26,35),(35,39),(42,37)],.9,"Chased",.71)
        pen([(17,-1),(26,7.8),(36,10.1),(46,6.2),(55,8.4)],1.89,"Ebony",.81)
        # Whiskers resemble swept petals, never scars radiating from the eye.
        pen([(40,-20),(55,-17),(70,-7)],3.28,"Lacquer",.74)
        pen([(43,-27),(57,-26),(70,-21)],2.09,"Lacquer",.66)
        pen([(44,-33),(53,-35),(60,-35)],1.03,"Chased",.68)
        pen([(33,-34),(39,-43),(50,-51)],1.2,"Chased",.7)
        pen([(0,-31),(6,-35.2),(13,-35.5),(21,-29.7)],1.55,"Ebony",.89)
        pen([(0,-60),(15,-58),(25,-52)],.72,"Chased",.85)
        for x,z in [(30,-23),(34,-26),(29,-29)]:
            f.bead(point(side*x,z,.44),(1.18,.62,1.13),"Bronze")
    brush([(0,43),(0,55),(0,66)],3.56,"Lacquer",.77,1.35)
    brush([(0,15),(0,23),(0,30)],3.55,"Chased",.78,1.1)
    brush([(0,18),(0,23),(0,27)],1.83,"Rouge",1.48)
    # One material for both irises, warm translucent lower rims and matching
    # reflections. A single draw can blink and glance without any glow.
    def eye_bead(center,scale,colour,n=22,k=12):
        i=len(f.verts)
        f.bead(center,scale,"Gaze",n=n,k=k)
        for v in range(i,len(f.verts)):
            f.eye_paint[v]=colour
    for s in (-1,1):
        x=33*s
        cx,cy,cz=point(x,.5,.43)
        eye_bead((cx,cy,cz),(11.9,5.2,10.4),pigment(WOOD,.44))
        eye_bead((cx,cy-1.66,cz-.83),(9.3,4.2,8.89),pigment(AMBER,.39))
        eye_bead((cx,cy-3.61,cz+.6),(7.66,3.24,7.91),pigment(WOOD,.19))
        eye_bead((cx-3.1,cy-6.35,cz+4.3),(2.43,1.01,2.52),pigment(AMBER,1.35,.9),14,8)
        eye_bead((cx+4.1,cy-5.57,cz-4.6),(1.24,.76,1.19),pigment(AMBER,1.17,.44),12,7)

def occlusion(obj,out,size):
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.device='CPU'
    scene.cycles.samples=8
    scene.render.threads_mode='FIXED'
    scene.render.threads=4
    # islands are generated once for each prop, all materials share one lightmap.
    obj.data.uv_layers.new(name="Atlas")
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=pi*.39, island_margin=1.8/size,
                             margin_method='ADD', area_weight=.75, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')
    image=bpy.data.images.new('Contact',size,size,alpha=False)
    image.generated_color=(1,1,1,1)
    image.colorspace_settings.name='Non-Color'
    nodes=[]
    for m in obj.data.materials:
        node=m.node_tree.nodes.new('ShaderNodeTexImage')
        node.image=image
        node.select=True
        m.node_tree.nodes.active=node
        nodes.append((m,node))
    scene.render.bake.use_clear=False
    ok=bpy.ops.object.bake(type='AO',use_clear=False,margin=3,margin_type='EXTEND')
    if 'FINISHED' not in ok:raise RuntimeError("Bake failed")
    image.filepath_raw=str(out)
    image.file_format='PNG'
    image.save()
    for m,node in nodes:m.node_tree.nodes.remove(node)

def align(data,padding=b'\x00'):
    return data+padding*((4-len(data)%4)%4)

def pack(source,bake,out):
    # Blender owns all Draco geometry. Append a single linear KTX2 atlas as occlusion.
    data=source.read_bytes()
    magic,version,_,length,chunk=struct.unpack_from("<5I",data)
    assert magic==0x46546c67 and version==2 and chunk==0x4E4F534A
    doc=json.loads(data[20:20+length])
    binary=data[28+length:]
    assert 'KHR_draco_mesh_compression' in doc['extensionsUsed'], "Blender Draco codec is required"
    for prim in doc['meshes'][0]['primitives']:
        assert "TEXCOORD_0" in prim["attributes"] and "COLOR_0" in prim["attributes"], prim
    if bake:
        atlas=bake.read_bytes()
        idx=len(doc['bufferViews'])
        doc['bufferViews'].append(dict(buffer=0,byteOffset=len(binary),byteLength=len(atlas)))
        binary=align(binary+atlas)
        doc['buffers'][0]['byteLength']=len(binary)
        doc['images']=[dict(bufferView=idx,mimeType='image/ktx2',name='Contact')]
        doc['textures']=[dict(extensions=dict(KHR_texture_basisu=dict(source=0)))]
        for mat in doc['materials']:
            if mat['name']!='Vigil.Glass':
                mat['occlusionTexture']=dict(index=0,strength=.72)
        for field in ('extensionsUsed','extensionsRequired'):
            doc.setdefault(field,[]).append('KHR_texture_basisu')
    doc['asset']['generator']='拨灯见鬼 · TURN THE WICK · Blender 4.5 / Cycles'
    header=align(json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode(),b' ')
    out.write_bytes(struct.pack('<5I',magic,version,len(header)+len(binary)+28,len(header),chunk)
        +header+struct.pack('<2I',len(binary),0x004E4942)+binary)
    print('Packed',out.name,len(doc['materials']),'surfaces',out.stat().st_size,'bytes',flush=True)

def forge(key,model,dest,small):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    f=Forge()
    model(f)
    obj=f.object(key)
    print(key,len(obj.data.vertices),'vertices',len(obj.data.polygons),'polygons',flush=True)
    with tempfile.TemporaryDirectory(prefix='lantern-') as scratch:
        directory=Path(scratch)
        raw=directory/'base.glb'
        bake=directory/'ao.png'
        ktx=directory/'ao.ktx2'
        occlusion(obj,bake,256 if small else 512)
        basis=os.getenv('BASISU') or shutil.which('basisu')
        if not basis: raise RuntimeError("Set BASISU to the encoder path")
        subprocess.run([basis,'-ktx2','-uastc','-uastc_level','1','-linear','-mipmap',
                        '-output_file',str(ktx),str(bake)],check=True,cwd=scratch,stdout=subprocess.DEVNULL)
        bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',use_selection=True,
              export_texcoords=True,export_normals=True,export_vertex_color='ACTIVE',
              export_animations=False,export_yup=True,export_draco_mesh_compression_enable=True,
              export_draco_mesh_compression_level=6,export_draco_position_quantization=14,
              export_draco_texcoord_quantization=12,export_draco_normal_quantization=10,
              export_draco_color_quantization=8)
        dest.mkdir(parents=True,exist_ok=True)
        pack(raw,ktx,dest/(key+'.glb'))

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=ROOT/'apps/client/public/models')
    parser.add_argument('props',nargs='*')
    args=parser.parse_args()
    constructors={'chip':coin,'lamp':lamp,'lever':lever,'chest':chest,'lid':lid,'die':die,'mask':mask}
    for prop in args.props or constructors:
        forge(prop,constructors[prop],args.out,prop in ('chip','lever','die'))
