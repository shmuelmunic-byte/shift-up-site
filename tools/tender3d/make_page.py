# מרכיב את tender3d.html: הראש והעיצוב של הדף החי (index.html) + הסקשן החדש מ-page_body.html
import os, re
here = os.path.dirname(os.path.abspath(__file__))
site = os.path.join(here, '..', '..', 'public', 's', 'maitzim')
idx = open(os.path.join(site, 'index.html'), encoding='utf-8').read()
head = idx[:idx.index('</style>') + len('</style>')]
head = re.sub(r'<title>.*?</title>', '<title>מאיצים | אב-טיפוס: המכרז בתלת-ממד</title>', head, count=1)
mk = re.search(r'^var MK=.*?;$', idx, re.M).group(0)
body = open(os.path.join(here, 'page_body.html'), encoding='utf-8').read().replace('/*MK*/', mk)
open(os.path.join(site, 'tender3d.html'), 'w', encoding='utf-8', newline='\n').write(head + '\n' + body)
print('ok', len(head + body))
