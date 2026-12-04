# Packs YAMNet's weights and settings into one JS line the page can carry: YAM_INIT = {...}
# Run extract.py first. Writes ../../listener/src/yam_payload.js (and copies labels.json there).
import numpy as np, json, base64, gzip, sys
D = json.load(open('layers.json'))
w = open('weights.bin', 'rb').read()
def f32(a): return base64.b64encode(np.ascontiguousarray(a, '<f4').tobytes()).decode()
layers = [{k: l[k] for k in ('type', 'wshape', 'stride', 'act', 'woff')} |
          {'wscale': [float(np.float32(v)) for v in l['wscale']], 'bias': [round(float(v), 7) for v in l['bias']]}
          for l in D['layers']]
gz = gzip.compress(w, 9, mtime=0)
init = {'weightsGz': base64.b64encode(gz).decode(), 'mel': f32(np.load('fe_mel.npy')),
        'melb': f32(np.load('fe_melbias.npy')), 'win': f32(np.load('fe_window.npy')), 'layers': layers}
txt = 'const YAM_INIT = ' + json.dumps(init, separators=(',', ':')) + ';\n'
import os, shutil
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../listener/src/yam_payload.js')
open(out, 'w').write(txt)
shutil.copy('labels.json', os.path.join(os.path.dirname(out), 'labels.json'))
print('weights', len(w), 'gz', len(gz), 'payload chars', len(txt))
