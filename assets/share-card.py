"""Produce the social image from the recorded oblique view, using Pillow."""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageFilter
import numpy as np
root=Path(__file__).resolve().parents[1]
src=Image.open(root/'docs/validation/model-views/oblique.jpg').convert('RGB')
w,h=1200,630
bg=Image.new('RGB',(w,h),(19,32,36))
view=src.resize((880,660),Image.Resampling.LANCZOS)
bg.paste(view,(385,-15))
a=np.array(bg).astype(float);x=np.arange(w)
t=np.clip((x-320)/500,0,1);t=t*t*(3-2*t)
base=np.array([19,32,36]);a=base[None,None,:]*(1-t[None,:,None])+a*t[None,:,None]
im=Image.fromarray(a.astype('uint8'));draw=ImageDraw.Draw(im)
fontpath='/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
font=ImageFont.truetype(fontpath,89,index=0)
draw.rectangle((69,170,143,176),fill=(243,168,78))
draw.text((59,202),'エレベーター',font=font,fill=(243,241,229),anchor='lt',stroke_width=1)
draw.text((59,324),'ジャンプ',font=font,fill=(243,241,229),anchor='lt',stroke_width=1)
dst=root/'public/images/share.jpg';dst.parent.mkdir(exist_ok=True);im.save(dst,quality=92,optimize=True)
