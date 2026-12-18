"""The runner the raw pictures of gale-wood were painted with: Z-Image Turbo, text to image, over the
HTTP API of the local ComfyUI. Curation only; `pnpm lookbook:assets` never runs it.

Usage: comfy-t2i.py zimage <seed> <W>x<H> <out.png> "<prompt>"  (the engine "sdxl" was only tried)
"""
import json, sys, time, urllib.request, urllib.parse, uuid, os
URL = "http://127.0.0.1:8188"
engine, seed, size, out, prompt = sys.argv[1:6]
neg = sys.argv[6] if len(sys.argv) > 6 else "photo, photograph, 3d render, text, watermark, signature, frame, blurry"
w, h = map(int, size.split("x")); seed = int(seed)
prefix = "gale-wood/" + uuid.uuid4().hex[:8]
if engine == "sdxl":
    g = {
     "4": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": "sd_xl_base_1.0.safetensors"}},
     "5": {"class_type": "EmptyLatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
     "6": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["4", 1]}},
     "7": {"class_type": "CLIPTextEncode", "inputs": {"text": neg, "clip": ["4", 1]}},
     "3": {"class_type": "KSampler", "inputs": {"seed": seed, "steps": 30, "cfg": 7.0, "sampler_name": "dpmpp_2m", "scheduler": "karras", "denoise": 1.0, "model": ["4", 0], "positive": ["6", 0], "negative": ["7", 0], "latent_image": ["5", 0]}},
     "8": {"class_type": "VAEDecode", "inputs": {"samples": ["3", 0], "vae": ["4", 2]}},
     "9": {"class_type": "SaveImage", "inputs": {"filename_prefix": prefix, "images": ["8", 0]}}}
else:
    g = {
     "1": {"class_type": "UNETLoader", "inputs": {"unet_name": "z_image_turbo_int8_convrot.safetensors", "weight_dtype": "default"}},
     "2": {"class_type": "ModelSamplingAuraFlow", "inputs": {"shift": 3, "model": ["1", 0]}},
     "3": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b_fp8_mixed.safetensors", "type": "lumina2", "device": "default"}},
     "4": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["3", 0]}},
     "5": {"class_type": "CLIPTextEncode", "inputs": {"text": neg, "clip": ["3", 0]}},
     "6": {"class_type": "EmptySD3LatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
     "7": {"class_type": "KSampler", "inputs": {"seed": seed, "steps": 9, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple", "denoise": 1.0, "model": ["2", 0], "positive": ["4", 0], "negative": ["5", 0], "latent_image": ["6", 0]}},
     "8": {"class_type": "VAELoader", "inputs": {"vae_name": "ae.safetensors"}},
     "9": {"class_type": "VAEDecode", "inputs": {"samples": ["7", 0], "vae": ["8", 0]}},
     "10": {"class_type": "SaveImage", "inputs": {"filename_prefix": prefix, "images": ["9", 0]}}}
req = urllib.request.Request(URL + "/prompt", json.dumps({"prompt": g}).encode(), {"Content-Type": "application/json"})
pid = json.load(urllib.request.urlopen(req))["prompt_id"]
t0 = time.time()
while True:
    hist = json.load(urllib.request.urlopen(f"{URL}/history/{pid}"))
    if pid in hist:
        st = hist[pid]["status"]
        if st.get("status_str") == "error": sys.exit(json.dumps(st)[:2000])
        imgs = [i for o in hist[pid]["outputs"].values() for i in o.get("images", [])]
        if imgs: break
    if time.time() - t0 > 600: sys.exit("timeout")
    time.sleep(1)
i = imgs[0]
q = urllib.parse.urlencode({"filename": i["filename"], "subfolder": i["subfolder"], "type": i["type"]})
with urllib.request.urlopen(f"{URL}/view?{q}") as r, open(out, "wb") as f: f.write(r.read())
print(out, round(time.time() - t0, 1), "s")
