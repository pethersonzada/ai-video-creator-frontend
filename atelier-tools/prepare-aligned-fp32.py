"""Prepare the exact existing FP32 alignment graph, without an ORT session."""
import sys
import onnx
graph=onnx.load(sys.argv[1])
name="/encoder/Gather_output_0"
graph.graph.output.append(onnx.helper.make_tensor_value_info(name,onnx.TensorProto.INT64,["tokens"]))
onnx.save_model(graph,sys.argv[2])
