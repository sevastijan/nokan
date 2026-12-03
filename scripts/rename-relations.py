"""One-off: give Prisma's introspected relation fields readable names.

Introspection names a relation field after the constraint, e.g.
`users_tasks_user_idTousers`. Forward fields are renamed after their column
(`user_id` -> `user`), back-relations after the table and column
(`tasks_by_user`). Only field names change; the database is untouched.
"""
import re, sys

path = 'prisma/schema.prisma'
src = open(path).read()
out = []
model = None
fields = set()
lines = src.split('\n')
# collect scalar field names per model for collision checks
scalars = {}
cur = None
for l in lines:
    m = re.match(r'^model (\w+) \{', l)
    if m: cur = m.group(1); scalars[cur] = set(); continue
    if l.startswith('}'): cur = None; continue
    if cur and l.strip() and not l.strip().startswith('@@'):
        scalars[cur].add(l.split()[0])

renames = {}
for l in lines:
    m = re.match(r'^model (\w+) \{', l)
    if m:
        model = m.group(1); used = set(scalars[model]); out.append(l); continue
    if l.startswith('}'):
        model = None; out.append(l); continue
    if model and '@relation("' in l:
        name = l.split()[0]
        rel = re.search(r'@relation\("([^"]+)"', l).group(1)
        fm = re.search(r'fields: \[([^\]]+)\]', l)
        if fm:
            col = fm.group(1).split(',')[0].strip()
            new = 'parent' if rel == 'tasksTotasks' else re.sub(r'_id$', '', col)
            if new in scalars[model] or new in used:
                new = col + '_user' if 'users' in l.split()[1] else col + '_ref'
        else:
            if rel == 'tasksTotasks':
                new = 'subtasks'
            else:
                left = rel.rsplit('To', 1)[0]
                table = l.split()[1].replace('[]', '').replace('?', '')
                col = left[len(table) + 1:] if left.startswith(table + '_') else left
                new = f"{table}_by_{re.sub(r'_id$', '', col)}"
        used.add(new)
        renames[(model, name)] = new
        l = l.replace(name, new, 1)
    out.append(l)
open(path, 'w').write('\n'.join(out))
for (m, o), n in sorted(renames.items()):
    print(f'{m}.{o} -> {n}')
