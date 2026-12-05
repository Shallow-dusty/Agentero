import json,re
A='C:/Users/Administrator/repos/art-1331/logs/windows/'
cases={'round1':[(22800.9,40700,'01-imm-enter-commits-latin-then-plain-enter-resend'),(47990.3,53200,'02-imm-space-pick-nihao-then-enter-1075ms-resend'),(59273.9,63700,'03-imm-digit1-pick-shijie-then-enter-203ms-after-keyup-resend'),(77304.2,83900,'04-imm-mouse-pick-ceshi-in-ime-window-then-enter-154ms-resend')],
 'round2':[(166258.9,174600,'05-imm-enter-commits-latin-then-plain-enter-resend'),(181343.3,185600,'06-imm-enter-commits-hello-then-plain-enter-211ms-resend'),(195447.8,199600,'07-imm-space-pick-nihao-then-enter-154ms-after-keyup-resend'),(209998.8,214500,'08-imm-space-pick-shijie-then-enter-210ms-after-keyup-resend'),(225184.1,240300,'09-tsf-inline-mouse-pick-ceshi-enter-288ms-blocked-then-second-enter-resend')]}
lines={r:open(r+'-timeline.txt',encoding='utf-8').read().splitlines() for r in cases}
for r,cs in cases.items():
    L=json.load(open(r+'-raw.json',encoding='utf-8-sig'))
    for a,b,name in cs:
        a-=0.05
        with open(A+'raw/'+name+'.jsonl','w',encoding='utf-8') as f:
            for e in L:
                if a<=e['t']<=b: f.write(json.dumps(e,ensure_ascii=False)+'\n')
        sel=[l for l in lines[r] if l.strip() and a<=float(l.split()[0])<=b]
        open(A+'readable/'+name+'.txt','w',encoding='utf-8').write(f'# {r} {name}\n# t=performance.now() ms since probe install; modifier-only keyups and mouse/focus/beforeinput omitted (see raw)\n'+'\n'.join(sel)+'\n')
    import shutil; shutil.copy(r+'-raw.json',A+'raw/full-'+r+'.json')
