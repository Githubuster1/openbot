#!/usr/bin/env python3
# OpenBot (Linux): list interactive UI elements of the focused window via AT-SPI. Prints JSON.
import json, sys
try:
    import gi
    gi.require_version('Atspi', '2.0')
    from gi.repository import Atspi
except Exception as e:
    print(json.dumps({"error": "AT-SPI not available (install python3-gi + gir1.2-atspi-2.0): %s" % e})); sys.exit(0)
MAX = int(sys.argv[1]) if len(sys.argv) > 1 else 160
ROLES = {'push button':'Button','toggle button':'Button','entry':'Edit','password text':'Edit','text':'Edit','link':'Hyperlink','menu item':'MenuItem','check menu item':'MenuItem','list item':'ListItem','page tab':'TabItem','check box':'CheckBox','radio button':'RadioButton','combo box':'ComboBox','tree item':'TreeItem','table cell':'DataItem','slider':'Slider','spin button':'Spinner','label':'Text','heading':'Text','document web':'Document','document frame':'Document'}
desk = Atspi.get_desktop(0)
win = None
for i in range(desk.get_child_count()):
    app = desk.get_child_at_index(i)
    if not app: continue
    for j in range(app.get_child_count()):
        w = app.get_child_at_index(j)
        try:
            if w and w.get_state_set().contains(Atspi.StateType.ACTIVE): win = w; break
        except Exception: pass
    if win: break
out = []
def walk(node, depth=0):
    if len(out) >= MAX or depth > 40 or node is None: return
    try:
        role = node.get_role_name(); name = (node.get_name() or '').strip()
        st = node.get_state_set()
        if role in ROLES and st.contains(Atspi.StateType.SHOWING) and st.contains(Atspi.StateType.VISIBLE):
            ext = node.get_extents(Atspi.CoordType.SCREEN)
            if ext.width > 2 and ext.height > 2 and (name or ROLES[role] in ('Edit','Document')):
                val = ''
                try:
                    t = node.get_text_iface()
                    if t and ROLES[role] == 'Edit': val = t.get_text(0, min(60, t.get_character_count()))
                except Exception: pass
                out.append({"type": ROLES[role], "name": name[:80], "value": val, "enabled": st.contains(Atspi.StateType.ENABLED), "x": ext.x, "y": ext.y, "w": ext.width, "h": ext.height})
        for k in range(min(node.get_child_count(), 400)):
            walk(node.get_child_at_index(k), depth + 1)
    except Exception: pass
if win: walk(win)
print(json.dumps({"window": (win.get_name() if win else ''), "elements": out}))
