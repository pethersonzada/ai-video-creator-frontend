"""Quantized vs FP32 log-magnitude probe. Synthetic CI only; no change to model math."""
from kokoro_precision import *
from collections import deque
plan,out=map(Path,sys.argv[1:]);out.mkdir(parents=True,exist_ok=True)
shot=json.loads(plan.read_text())["shots"][2]
report={"cpu":platform.processor(),"ort":ort.__version__,"limit_float32_exp":float(np.log(np.finfo(np.float32).max)),"models":[]}
def describe(a):
    a=np.asarray(a);valid=a[np.isfinite(a)]
    r=stats(a)
    r['sha256']=hashlib.sha256(a.tobytes()).hexdigest()
    if valid.size:
        r.update(min=float(valid.min()),max=float(valid.max()),above_exp_limit=int((valid.astype(np.float64)>np.log(float(np.finfo(np.float32).max))).sum()),p99=float(np.percentile(valid,99)))
    return r
for name in ("quantized","fp32"):
    g=model(name)
    original=ort.InferenceSession(g.SerializeToString(),sess_options=options(),providers=["CPUExecutionProvider"])
    feed=inputs(shot,name);original_wav=original.run(None,feed)[0]
    del original
    try:g=onnx.shape_inference.infer_shapes(g,strict_mode=False)
    except Exception:pass
    types={v.name:v for v in list(g.graph.value_info)+list(g.graph.input)+list(g.graph.output) if v.type.HasField("tensor_type") and v.type.tensor_type.elem_type}
    nodes={x:n for n in g.graph.node for x in n.output if x}
    exp=next(n for n in g.graph.node if n.name=="/decoder/decoder/generator/Exp")
    wanted=[exp.input[0],exp.output[0]]
    queue=deque([(exp.input[0],0)]);seen=set();ancestry=[]
    while queue and len(ancestry)<180:
        value,depth=queue.popleft()
        if value in seen or value not in nodes:continue
        seen.add(value);n=nodes[value]
        ancestry.append({"name":n.name,"op":n.op_type,"depth":depth,"output":value,"domain":n.domain})
        if depth<7 or any(s in n.op_type.lower() for s in ("quant","matmulinteger","convinteger")):
            if value in types and types[value].type.tensor_type.elem_type in (onnx.TensorProto.FLOAT,onnx.TensorProto.DOUBLE,onnx.TensorProto.FLOAT16,onnx.TensorProto.INT32,onnx.TensorProto.INT8,onnx.TensorProto.UINT8):wanted.append(value)
        if depth<15:queue.extend((x,depth+1) for x in n.input if x in nodes)
    # Follow the shared residual input, rather than assuming that the observed
    # ConvInteger divergence is itself the first corrupt kernel.
    shared_names={
      "/decoder/decoder/generator/Add_5",
      "/decoder/decoder/generator/ups.1/ConvTranspose",
      "/decoder/decoder/generator/noise_res.1/Add_8",
      "/decoder/decoder/generator/noise_res.1/Add_5",
      "/decoder/decoder/generator/noise_res.1/Add_2",
      "/decoder/decoder/generator/Div_2",
      "/decoder/decoder/generator/noise_convs.1/Conv",
      "/decoder/decoder/generator/noise_convs.1/Conv_quant_output_scale_mul",
      "/decoder/decoder/generator/noise_res.1/convs2.0/Conv_quant_output_scale_mul",
      "/decoder/decoder/generator/noise_res.1/convs2.1/Conv_quant_output_scale_mul",
      "/decoder/decoder/generator/noise_res.1/convs2.2/Conv_quant_output_scale_mul",
    }
    shared_nodes=[n for n in g.graph.node if n.name in shared_names]
    for n in shared_nodes:
        for value in list(n.input)+list(n.output):
            if value in types and value in nodes and types[value].type.tensor_type.elem_type in (onnx.TensorProto.FLOAT,onnx.TensorProto.INT32,onnx.TensorProto.UINT8,onnx.TensorProto.INT8):
                wanted.append(value)
    original_names=[v.name for v in g.graph.output]
    for x in dict.fromkeys(wanted):
        if x in original_names:continue
        g.graph.output.append(types.get(x,onnx.helper.make_tensor_value_info(x,onnx.TensorProto.FLOAT,None)))
    sess=ort.InferenceSession(g.SerializeToString(),sess_options=options("disabled"),providers=["CPUExecutionProvider"])
    result=dict(zip([v.name for v in sess.get_outputs()],sess.run(None,feed)))
    x=result[exp.input[0]];actual=result[exp.output[0]]
    with np.errstate(over="ignore",invalid="ignore"):reference=np.exp(x.astype(np.float64)).astype(np.float32)
    # Execute the exact same input through a one-node ONNX graph.
    node=onnx.helper.make_node("Exp",["x"],["y"])
    single=onnx.helper.make_model(onnx.helper.make_graph([node],"exp-only",[onnx.helper.make_tensor_value_info("x",onnx.TensorProto.FLOAT,list(x.shape))],[onnx.helper.make_tensor_value_info("y",onnx.TensorProto.FLOAT,list(x.shape))]),opset_imports=[onnx.helper.make_opsetid("",17)])
    single.ir_version=10
    isolated=ort.InferenceSession(single.SerializeToString(),sess_options=options("disabled"),providers=["CPUExecutionProvider"]).run(None,{"x":x})[0]
    row={"model":name,"original_wave":describe(original_wav),"instrumented_wave":describe(result[original_names[0]]),"exp_input":describe(x),"exp_output":describe(actual),"numpy_exp":describe(reference),"isolated_ort_exp":describe(isolated),"overflow_mask_numpy_matches":bool(np.array_equal(np.isinf(actual),np.isinf(reference))),"overflow_mask_ort_matches":bool(np.array_equal(np.isinf(actual),np.isinf(isolated))),"ancestry":ancestry,"shared_branch":[{"name":n.name,"op":n.op_type,"inputs":list(n.input),"outputs":list(n.output)} for n in shared_nodes],"activation_ranges":{n:describe(result[n]) for n in dict.fromkeys(wanted) if n in result}}
    report["models"].append(row)
    (out/"exp-frontier.json").write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in row.items() if k not in ("ancestry","activation_ranges")}),flush=True)
