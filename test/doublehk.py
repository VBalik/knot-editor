# Brief for outside review (2026-12-05): double Haken unknot = connected sum of two Gordian unknots, 282 crossings.
# Run: python3 doublehk.py fixtures/hard/gordian.json fixtures/hard/double_gordian.json   (pip: spherogram)
import json, sys, spherogram
from spherogram.links.orthogonal import OrthogonalLinkDiagram
g=json.load(open(sys.argv[1]))
K=spherogram.Link([tuple(t) for t in g['pd']])
D=K.connected_sum(K.copy())
pd=D.PD_code()
print('crossings',len(D.crossings),'components',len(D.link_components))
verts, arrows, cross = OrthogonalLinkDiagram(D).plink_data()
rec={'name':'double_gordian','crossings':len(pd),'verts':[list(v) for v in verts],'arrows':[list(a) for a in arrows],'cross':[[c[0],c[1]] for c in cross],'pd':[list(t) for t in pd],
 'note':'connected sum of two copies of Haken Gordian unknot (Regina ExampleLink.gordian); trivial knot, 282 crossings; built by spherogram connected_sum'}
json.dump(rec, open(sys.argv[2],'w'))
