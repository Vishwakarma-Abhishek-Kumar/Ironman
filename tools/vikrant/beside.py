from PIL import Image
import sys,os
SHEET,S=sys.argv[1],sys.argv[2]+'/'
s=Image.open(SHEET);o=Image.new('RGB',(1990,1200))
x=0
for n,b in (('headF',(920,24,1100,217)),('headQ',(1122,24,1302,217))):
    if not os.path.exists(S+n+'.png'): x+=860 if n[0]=='h' else 663; continue
    o.paste(s.crop(b).resize((424,454),3),(x,0));o.paste(Image.open(S+n+'.png').convert('RGB'),(x+424,0));x+=860
x=0
for n,b in (('bodyF',(154,2,482,696)),('bodyB',(430,2,758,696)),('bodyS',(660,2,988,696))):
    if not os.path.exists(S+n+'.png'): x+=860 if n[0]=='h' else 663; continue
    o.paste(s.crop(b).resize((330,700)),(x,480));o.paste(Image.open(S+n+'.png').convert('RGB'),(x+330,480));x+=663
o.save(S+'cmp.jpg',quality=93)
