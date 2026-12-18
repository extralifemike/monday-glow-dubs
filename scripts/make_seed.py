"""Builds supabase/migrations/002_seed_courses.sql from a DiscGolfAPI export.
Usage: python3 -I scripts/make_seed.py <export.json> <out.sql>
Keeps courses within 45 km of downtown Knoxville. Course data supplied by DiscGolfAPI."""
import json, math, sys
src, out = sys.argv[1], sys.argv[2]
data = json.load(open(src))
KNOX = (35.9606, -83.9207)
def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (*a, *b))
    h = math.sin((la2-la1)/2)**2 + math.cos(la1)*math.cos(la2)*math.sin((lo2-lo1)/2)**2
    return 6371*2*math.asin(math.sqrt(h))
def q(v):
    return "null" if v is None else "'" + str(v).replace("'", "''") + "'"
rows, seen = [], set()
for c in data["courses"]:
    if c.get("lat") is None or c.get("region_code") != "TN": continue
    if km(KNOX, (c["lat"], c["lon"])) > 45: continue
    key = (c["name"].lower(), round(c["lat"], 3), round(c["lon"], 3))
    if key in seen: continue
    seen.add(key)
    holes = (c.get("primary_layout") or {}).get("holes") or c.get("holes")
    if not holes: continue
    rows.append(f"  ({q(c['id'])}, {q(c['name'])}, {q(c.get('locality'))}, {int(holes)}, null, 'discgolfapi', {c['lat']}, {c['lon']})")
rows.sort()
with open(out, "w") as f:
    f.write("-- Knoxville-area courses. " + data.get("attribution", "Course data supplied by DiscGolfAPI.") + "\n")
    f.write(f"-- Source export generated {data.get('generated_at')}; pars were not in the data, so they start empty.\n")
    f.write("insert into courses(id, name, locality, holes, pars, source, lat, lon) values\n")
    f.write(",\n".join(rows) + "\non conflict (id) do nothing;\n")
print(len(rows), "courses")
