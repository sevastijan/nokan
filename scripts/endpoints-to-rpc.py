"""One-off codemod: turn RTK Query endpoints that ran Supabase queries in the
browser (`async queryFn(...) { ... }`) into `query: (args) => rpc('name', args)`.

Usage: python3 scripts/endpoints-to-rpc.py <file> [endpointToKeep ...]
Endpoints listed after the file keep their queryFn (they call other HTTP routes).
"""
import re, sys

path = sys.argv[1]
keep = set(sys.argv[2:])
src = open(path).read()

def match_brace(s, i):
    """Index of the brace closing the one at s[i], skipping strings, templates and comments."""
    depth = 0; j = i; n = len(s)
    while j < n:
        c = s[j]
        if c in '"\'`':
            q = c; j += 1
            while j < n and s[j] != q:
                if s[j] == '\\': j += 1
                elif q == '`' and s[j] == '$' and j + 1 < n and s[j+1] == '{':
                    j = match_brace(s, j + 1)
                j += 1
        elif s.startswith('//', j):
            j = s.index('\n', j)
        elif s.startswith('/*', j):
            j = s.index('*/', j) + 1
        elif c == '{': depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0: return j
        j += 1
    raise ValueError('unbalanced')

out = []; pos = 0; converted = []
for m in re.finditer(r'async queryFn\s*\(', src):
    if m.start() < pos: continue
    head = src[:m.start()]
    names = re.findall(r'(\w+)\s*:\s*builder\.(?:query|mutation)\s*<', head)
    name = names[-1]
    if name in keep: continue
    # parameter list
    k = m.end(); depth = 1
    while depth:
        if src[k] == '(': depth += 1
        elif src[k] == ')': depth -= 1
        k += 1
    params = src[m.end():k-1].strip()
    body_start = src.index('{', k)
    body_end = match_brace(src, body_start)
    arg = 'args' if params else 'undefined'
    lam = '(args)' if params else '()'
    out.append(src[pos:m.start()])
    out.append(f"query: {lam} => rpc('{name}', {arg})")
    pos = body_end + 1
    converted.append(name)
out.append(src[pos:])
res = ''.join(out)
res = re.sub(r"import \{ getSupabase \} from '@/app/lib/supabase';\n", '', res)
if converted and "from '../rpcBaseQuery'" not in res:
    res = res.replace("import { EndpointBuilder", "import { rpc } from '../rpcBaseQuery';\nimport { EndpointBuilder", 1)
open(path, 'w').write(res)
print(path, len(converted), 'converted;', 'kept:', sorted(keep))
