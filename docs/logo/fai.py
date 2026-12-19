"""Rifa' il marchio: i tracciati dentro logo.js, le icone, il font.

    py -m pip install numpy opencv-python pillow fonttools
    py fai.py

Serve Chrome per disegnare le icone. Niente di questa cartella gira nell'app.
"""
import os, re, subprocess, tempfile, textwrap
from PIL import Image
import lettere
from vettori import R
QUI = os.path.dirname(os.path.abspath(__file__)); APP = os.path.join(QUI, '..', '..'); JS = os.path.join(APP, 'logo.js')
CHROME = os.environ.get('CHROME', 'C:/Program Files/Google/Chrome/Application/chrome.exe')

def pezzi(d):
    r = textwrap.wrap(d, 96, break_long_words=False)
    return "\n    + ".join("'" + x + (' ' if i < len(r) - 1 else '') + "'" for i, x in enumerate(r))
s = open(JS, encoding='utf8').read()
def blocco(nome, corpo):
    global s
    s, n = re.subn(r'const %s = \{.*?\};' % nome, lambda m: 'const %s = %s;' % (nome, corpo), s, count=1, flags=re.S)
    assert n == 1, nome
blocco('LOGO', '{\n  w: %d, h: %d,\n  sagoma: %s,\n  mezzo: %s,\n  luce: %s\n}' % (R['w'], R['h'], *(pezzi(R[k]) for k in ('sagoma', 'mezzo', 'luce'))))
blocco('LOGO_LETTERE', '{\n' + ',\n'.join(f"  {k}: [{w}, " + ', '.join("'" + ' '.join(map(str, p)) + "'" for p in c) + ']' for k, (w, *c) in lettere.G.items()) + '\n}')
blocco('LOGO_STRETTE', textwrap.fill('{ ' + ', '.join(f'{k}: {v}' for k, v in lettere.STRETTE.items()) + ' }', 90, subsequent_indent='  '))
open(JS, 'w', encoding='utf8', newline='\n').write(s)
lettere.font(os.path.join(QUI, 'DietaMarmo.ttf'))

def icona(k, x, y):
    tx = (1000 - R['w'] * k) / 2 + x
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="#0E1513"/>'
            f'<g transform="translate({tx:.1f} {y}) scale({k})" fill-rule="evenodd"><path fill="#6F827B" d="{R["mezzo"]}"/><path fill="#F4F1EA" d="{R["luce"]}"/></g></svg>')
k, x, y = map(float, re.search(r'LOGO_ICONA = \{ k: ([\d.]+), x: ([\d.-]+), y: ([\d.-]+)', s).groups())
intera, tonda = icona(k, x, y), icona(.8, 18, 140)      # `tonda` sta nel cerchio sicuro di Android
open(os.path.join(APP, 'icons', 'busto.svg'), 'w', newline='\n').write(intera)
with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as t:
    for nome, svg, lato in (('busto-180', intera, 180), ('busto-192', intera, 192), ('busto-512', intera, 512), ('busto-maskable-512', tonda, 512)):
        # disegnata a 1024 e rimpicciolita: sotto i 200 px i ricci si impastano meno
        open(t + '/i.html', 'w').write('<body style="margin:0">' + svg.replace('<svg ', '<svg width="1024" height="1024" style="display:block" '))
        subprocess.run([CHROME, '--headless=new', '--hide-scrollbars', f'--user-data-dir={t}/cr', '--window-size=1024,1024',
                        f'--screenshot={t}/i.png', 'file:///' + t.replace('\\', '/') + '/i.html'], stdin=subprocess.DEVNULL, capture_output=True, timeout=60)
        im = Image.open(t + '/i.png').convert('RGB').resize((lato, lato), Image.LANCZOS)
        im.quantize(48, dither=Image.Dither.NONE).save(os.path.join(APP, 'icons', nome + '.png'), optimize=True)
        print(nome, os.path.getsize(os.path.join(APP, 'icons', nome + '.png')))
print('logo.js', os.path.getsize(JS))
