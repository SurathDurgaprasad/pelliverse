"""Parse every SQL file with the real PostgreSQL parser (pglast / libpg_query). No database needed."""
import pathlib, sys
import pglast

root = pathlib.Path(__file__).resolve().parent.parent / "supabase"
files = sorted(root.glob("migrations/*.sql")) + [root / "seed.sql"]
failed = 0
for f in files:
    try:
        stmts = pglast.parse_sql(f.read_text(encoding="utf-8"))
        print(f"OK   {f.relative_to(root.parent)}  ({len(stmts)} statements)")
    except pglast.parser.ParseError as e:
        failed += 1
        print(f"FAIL {f.relative_to(root.parent)}: {e}")
sys.exit(1 if failed else 0)
