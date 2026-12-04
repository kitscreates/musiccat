# Pull YAMNet's layers out of the TFLite file: weights (int8 + per-channel scale), strides, padding, activations.
import numpy as np, json, tflite
from tflite.BuiltinOperator import BuiltinOperator
from tflite.BuiltinOptions import BuiltinOptions
from tflite.Conv2DOptions import Conv2DOptions
from tflite.DepthwiseConv2DOptions import DepthwiseConv2DOptions
from tflite.FullyConnectedOptions import FullyConnectedOptions
buf = open('yamnet.tflite', 'rb').read()
m = tflite.Model.GetRootAsModel(buf, 0)
g = m.Subgraphs(0)
opnames = {v: k for k, v in BuiltinOperator.__dict__.items() if not k.startswith('_')}
def tensor(i):
    t = g.Tensors(i); b = m.Buffers(t.Buffer()); q = t.Quantization()
    data = b.DataAsNumpy() if b.DataLength() else None
    tp = t.Type()  # 0 f32, 2 i32, 9 i8
    dt = {0: np.float32, 2: np.int32, 9: np.int8, 4: np.int64}.get(tp)
    arr = None
    if data is not None and not isinstance(data, int):
        arr = np.frombuffer(data.tobytes(), dtype=dt).reshape(t.ShapeAsNumpy()) if t.ShapeLength() else np.frombuffer(data.tobytes(), dtype=dt)
    sc = q.ScaleAsNumpy() if q and q.ScaleLength() else None
    zp = q.ZeroPointAsNumpy() if q and q.ZeroPointLength() else None
    return dict(name=t.Name().decode(), shape=list(t.ShapeAsNumpy()) if t.ShapeLength() else [], arr=arr, scale=sc, zp=zp, qdim=q.QuantizedDimension() if q else 0)
layers = []
blob = bytearray()
def add(arr, dtype):
    global blob
    off = len(blob); a = np.ascontiguousarray(arr.astype(dtype)); blob += a.tobytes(); return off, a.size
fe = {}
for oi in range(g.OperatorsLength()):
    op = g.Operators(oi); code = m.OperatorCodes(op.OpcodeIndex())
    name = opnames.get(max(code.BuiltinCode(), code.DeprecatedBuiltinCode()))
    ins = [op.Inputs(j) for j in range(op.InputsLength())]; outs = [op.Outputs(j) for j in range(op.OutputsLength())]
    if name == 'MUL': fe['window'] = tensor(ins[1])['arr'].astype(np.float32)
    if name == 'FULLY_CONNECTED' and tensor(ins[1])['arr'].dtype == np.float32:
        fe['mel'] = tensor(ins[1])['arr']; fe['mel_bias'] = tensor(ins[2])['arr']
    if name == 'GATHER': fe['gather'] = tensor(ins[1])['arr']
    if name in ('CONV_2D', 'DEPTHWISE_CONV_2D') or (name == 'FULLY_CONNECTED' and tensor(ins[1])['arr'].dtype == np.int8):
        W = tensor(ins[1]); B = tensor(ins[2]); I = tensor(ins[0]); O = tensor(outs[0])
        o = op.BuiltinOptions()
        if name == 'CONV_2D':
            opt = Conv2DOptions(); opt.Init(o.Bytes, o.Pos); stride = [opt.StrideH(), opt.StrideW()]; pad = opt.Padding(); act = opt.FusedActivationFunction()
        elif name == 'DEPTHWISE_CONV_2D':
            opt = DepthwiseConv2DOptions(); opt.Init(o.Bytes, o.Pos); stride = [opt.StrideH(), opt.StrideW()]; pad = opt.Padding(); act = opt.FusedActivationFunction()
        else:
            opt = FullyConnectedOptions(); opt.Init(o.Bytes, o.Pos); stride = [1, 1]; pad = 0; act = opt.FusedActivationFunction()
        wq = W['arr'].astype(np.float32); ws = W['scale'].astype(np.float32); wz = W['zp']
        layers.append(dict(type=name, wshape=[int(v) for v in W['shape']], stride=stride, pad=int(pad), act=int(act),
                           wscale=ws.tolist(), wzp=[int(z) for z in wz], qdim=W['qdim'],
                           bias=(B['arr'].astype(np.float64) * B['scale'].astype(np.float64)).astype(np.float32).tolist(),
                           in_q=[float(I['scale'][0]), int(I['zp'][0])], out_q=[float(O['scale'][0]), int(O['zp'][0])],
                           woff=[int(v) for v in add(W['arr'], np.int8)]))
    if name == 'QUANTIZE':
        O = tensor(outs[0]); fe['in_q'] = [float(O['scale'][0]), int(O['zp'][0])]
print(len(layers), 'layers;', [ (l['type'][:4], l['wshape'], l['stride'], l['pad'], l['act'], len(l['wscale'])) for l in layers][:4])
print('acts', set(l['act'] for l in layers), 'pads', set(l['pad'] for l in layers), 'zps', set(z for l in layers for z in l['wzp']))
print('mel', fe['mel'].shape, 'bias', fe['mel_bias'][:3], 'window', fe['window'].shape, 'gather', fe['gather'].shape, fe['gather'][:2])
print('input quant', fe['in_q'], 'out q last', layers[-1]['out_q'])
np.save('fe_window.npy', fe['window']); np.save('fe_mel.npy', fe['mel']); np.save('fe_melbias.npy', fe['mel_bias'])
open('weights.bin', 'wb').write(blob)
json.dump(dict(layers=layers, in_q=fe['in_q']), open('layers.json', 'w'))
import zipfile; labels = zipfile.ZipFile('yamnet.tflite').read('yamnet_label_list.txt').decode().splitlines()
json.dump(labels, open('labels.json', 'w')); print(len(labels), labels[:3], labels[132:134])
print('weights.bin', len(blob))
