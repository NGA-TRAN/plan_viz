-- Source: Apache DataFusion 56.0.0 (7e7ae72) datafusion/sqllogictest/test_files/cte_materialized.slt:40-66; plan from datafusion-cli 56.0.0
EXPLAIN WITH c AS MATERIALIZED (SELECT k, v * 2 AS v2 FROM t)
SELECT k FROM c WHERE v2 > 30
UNION ALL
SELECT k FROM c WHERE v2 < 30
;
+---------------+-----------------------------------------------------------------+
| plan_type     | plan                                                            |
+---------------+-----------------------------------------------------------------+
| physical_plan | MaterializedCteExec: name=c                                     |
|               |   ProjectionExec: expr=[k@0 as k, CAST(v@1 AS Int64) * 2 as v2] |
|               |     DataSourceExec: partitions=1, partition_sizes=[1]           |
|               |   UnionExec                                                     |
|               |     FilterExec: v2@1 > 30, projection=[k@0]                     |
|               |       MaterializedCteScanExec: name=c                           |
|               |     FilterExec: v2@1 < 30, projection=[k@0]                     |
|               |       MaterializedCteScanExec: name=c                           |
|               |                                                                 |
+---------------+-----------------------------------------------------------------+
