#!/usr/bin/env python3
"""Revisa que la app dividida esté completa. Uso (desde la carpeta de la app):  python3 tools/verificar.py
Comprueba: 1) cada css/js que usa index.html existe, 2) ningún archivo css/js sobra,
3) sw.js guarda todos los archivos, 4) la sintaxis de cada archivo js (necesita Node.js; si no hay, lo omite)."""
import os, re, subprocess, shutil, sys
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ok = True
def mal(m):
    global ok; ok = False; print('  ✗', m)
html = open(os.path.join(R, 'index.html'), encoding='utf-8').read()
usados = re.findall(r'(?:href|src)="((?:css|js)/[^"]+)"', html)
for u in usados:
    if not os.path.exists(os.path.join(R, u)): mal('index.html pide ' + u + ' y no existe')
for d in ('css', 'js'):
    for f in sorted(os.listdir(os.path.join(R, d))):
        if d + '/' + f not in usados: mal(d + '/' + f + ' existe pero index.html no lo carga')
sw = open(os.path.join(R, 'sw.js'), encoding='utf-8').read()
for u in usados:
    if './' + u not in sw: mal('sw.js no guarda ' + u)
if shutil.which('node'):
    for u in usados:
        if u.endswith('.js'):
            r = subprocess.run(['node', '--check', os.path.join(R, u)], capture_output=True, text=True)
            if r.returncode: mal('error de sintaxis en ' + u + ':\n' + r.stderr[:300])
else:
    print('  (Node.js no está instalado: se omite la revisión de sintaxis)')
print('TODO BIEN ✔  (%d archivos css/js)' % len(usados) if ok else 'HAY PROBLEMAS ✗')
sys.exit(0 if ok else 1)
