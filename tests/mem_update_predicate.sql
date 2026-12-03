-- Source: datafusion-cli 56.0.0 (SET datafusion.explain.format = 'indent')
CREATE TABLE t (a INT, b VARCHAR) AS VALUES (1, 'x'), (2, 'y');
EXPLAIN UPDATE t SET b = 'z' WHERE a > 1;
+---------------+-------------------------------------------------+
| plan_type     | plan                                            |
+---------------+-------------------------------------------------+
| logical_plan  | Dml: op=[Update] table=[t]                      |
|               |   Projection: t.a AS a, Utf8View("z") AS b      |
|               |     Filter: t.a > Int32(1)                      |
|               |       TableScan: t projection=[a]               |
| physical_plan | CooperativeExec                                 |
|               |   MemUpdateExec: set=[b=z], predicate=[a@0 > 1] |
|               |                                                 |
+---------------+-------------------------------------------------+
