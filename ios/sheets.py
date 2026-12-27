"""sheets.py <run> <height> <name>...  Lays screenshots from a test run side by side in build/<run>.png"""
import json, shutil, subprocess, sys
from PIL import Image
run, h, names = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
d = f'build/shots-{run}'; shutil.rmtree(d, ignore_errors=True)
subprocess.run(['xcrun', 'xcresulttool', 'export', 'attachments', '--path', f'build/{run}.xcresult', '--output-path', d], check=True, capture_output=True)
at = {a['suggestedHumanReadableName'].split('_')[0]: a['exportedFileName'] for t in json.load(open(f'{d}/manifest.json')) for a in t['attachments']}
ims = [Image.open(f'{d}/{at[n]}').convert('RGB') for n in names if n in at]
ims = [i.resize((i.width * h // i.height, h)) for i in ims]
out = Image.new('RGB', (sum(i.width + 16 for i in ims), h), 'white'); x = 0
for i in ims: out.paste(i, (x, 0)); x += i.width + 16
out.save(f'build/{run}.png')
