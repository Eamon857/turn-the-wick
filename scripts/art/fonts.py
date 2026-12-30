"""为正文和题签裁出本项目用字。其余人名由系统字库回退。"""
from pathlib import Path
from shutil import copyfile
from fontTools import subset
from fontTools.ttLib import TTFont

root=Path(__file__).resolve().parents[2]
client=root/'apps/client'
out=client/'public/fonts'
out.mkdir(exist_ok=True)
chars=set('拨灯见鬼壹贰叁肆伍陆柒㊣～。；「」《》（）！？：、，—…·')
for folder in ['apps/client/src','apps/server/src','packages/rule-engine','packages/protocol/src']:
    for f in (root/folder).rglob('*'):
        if f.suffix in ('.tsx','.ts','.json') and not {'node_modules','dist','test'}.intersection(f.parts):
            chars.update(c for c in f.read_text() if ord(c)>127)
for family,filename,label in [
 ('@fontsource/ma-shan-zheng','ma-shan-zheng-chinese-simplified-400-normal','seal'),
 ('@fontsource-variable/noto-serif-sc','noto-serif-sc-chinese-simplified-wght-normal','book')
]:
    base=client/'node_modules'/family
    copyfile(base/'LICENSE',out/(label+'-OFL.txt'))
    font=TTFont(base/'files'/(filename+'.woff2'))
    included={ord(c) for c in chars}.intersection(font.getBestCmap())
    opts=subset.Options()
    opts.hinting=True
    compact=subset.Subsetter(options=opts)
    compact.populate(unicodes=included)
    compact.subset(font)
    asset=out/(label+'.woff2')
    font.save(asset)
    print(label, len(included), asset.stat().st_size, 'bytes')
copyfile(client/'node_modules/@fontsource/cormorant-garamond/LICENSE',out/'numbers-OFL.txt')
copyfile(client/'node_modules/@fontsource-variable/noto-serif-sc/files/noto-serif-sc-latin-wght-normal.woff2',out/'latin.woff2')
title=TTFont(out/'seal.woff2')
subset_title=subset.Subsetter()
subset_title.populate(text='拨灯见鬼壹贰叁肆伍陆守灯人赎罪师刻印师铸币匠锁匠搬运工')
subset_title.subset(title)
title.save(out/'title.woff2')
