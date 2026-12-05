import json,sys
MOD={'Shift','Control','Alt','AltGraph','Meta'}
def fmt(r):
    t=r['type']
    s=f"{r['t']:>9.1f}  {t:<20}"
    if 'key' in r: s+=f" key={r.get('key')!r} code={r.get('code','')} keyCode={r.get('keyCode')} isComposing={r.get('isComposing')}"
    if 'data' in r and r.get('data') is not None: s+=f" data={r['data']!r}"
    if 'inputType' in r: s+=f" inputType={r['inputType']}"
    if t.startswith('keydown') or t=='keyup': s+=f" defaultPrevented={r.get('defaultPrevented')}"
    if 'cmd' in r: s+=f" cmd={r['cmd']}"
    return s
def run(src,dst):
    L=json.load(open(src,encoding='utf-8-sig'))
    out=[];cases=[];cur=None
    for r in L:
        t=r['type']
        if t in('mousedown','mouseup','focusin','focusout','beforeinput'): continue
        if t=='keyup' and r.get('key') in MOD: continue  # harness-injected modifier releases
        if t=='keydown:after-react' and r.get('keyCode')!=13: continue
        out.append(fmt(r))
        if t=='edit-editor-open': cur={'open':r['t'],'cs':[],'ce':[],'enters':[],'closed':None,'lastKeyupBeforeEnter':None,'text':''};cases.append(cur);lastku=None
        if cur is None: continue
        if t=='compositionstart': cur['cs'].append(r['t'])
        if t=='compositionend': cur['ce'].append((r['t'],r.get('data')))
        if t=='input' and r.get('data'): cur['text']+=r['data'] if r.get('inputType')=='insertText' else ''
        if t=='keyup' and r.get('key')!='Enter': lastku=r['t']
        if t=='keydown' and r.get('key') in('Enter','Process') and r.get('code')=='Enter': cur['enters'].append({'t':r['t'],'key':r['key'],'keyCode':r['keyCode'],'isComposing':r['isComposing'],'sinceCE':(r['t']-cur['ce'][-1][0]) if cur['ce'] else None,'lastNonEnterKeyupBefore':lastku})
        if t=='keydown:after-react' and cur['enters']: cur['enters'][-1]['defaultPrevented']=r['defaultPrevented']
        if t=='keyup' and r.get('code')=='Enter': lastku=None
        if t=='edit-editor-closed': cur['closed']=r['t']
    open(dst,'w',encoding='utf-8').write('\n'.join(out)+'\n')
    return cases
for name in sys.argv[1:]:
    cs=run(name+'-raw.json',name+'-timeline.txt')
    print('==',name)
    for i,c in enumerate(cs):
        print(i+1,'open',c['open'],'compstart',c['cs'],'compend',c['ce'],'closed',c['closed'])
        for e in c['enters']: print('   enter',e)
