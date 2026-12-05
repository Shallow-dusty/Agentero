import json,sys
for f in sys.argv[1:]:
    print("==",f.split('/')[-1])
    for l in open(f):
        r=json.loads(l)
        if r.get('key') in ('Meta','Shift','Control','Alt'): continue
        if r['type'] in ('compositionupdate','beforeinput','input') and r.get('inputType','').startswith('insertComposition'): continue
        print(r['t'], r['type'], {k:v for k,v in r.items() if k not in('t','type','dtPrev')})
