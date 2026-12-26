# 002: PostgreSQL keeps companies apart with row-level security

**Problem.** All companies share the same tables. One forgotten `WHERE tenant_id = …` would show company A's data to company B.

**Choice.** PostgreSQL adds the filter itself, on every query. It works in three parts:

1. Each table has a policy: only rows of `current_tenant()` are visible or can be written.
2. For each request, `app/db.py` tells PostgreSQL which company is calling. `SET LOCAL` limits this to one transaction, so a reused connection can't carry it over.
3. The API connects as `fleet_app`, a role that owns no tables and can't switch the rule off.

If the company is not set, the answer is no rows, not all rows.

**Alternative.** One database per company separates them more strongly, but every change must then be repeated for each company. Checking only in Python is simpler, but one mistake is enough to leak data.

**Cost.** Every new table needs its own policy. `test_every_table_is_protected` fails if someone forgets. Jobs that serve all companies need extra care.

**In an interview.** "Tenant isolation is enforced by the database, not only by application code. I proved it by removing the policies: seven tests failed."
