-- Source: Apache DataFusion 56.0.0 (7e7ae72) datafusion/sqllogictest/test_files/cte_materialized.slt:288-332; plan from datafusion-cli 56.0.0
EXPLAIN WITH RECURSIVE r AS MATERIALIZED (
  SELECT 1 AS n UNION ALL SELECT n + 1 FROM r WHERE n < 3
)
SELECT count(*) FROM r a, r b
;
+---------------+----------------------------------------------------------------------------------+
| plan_type     | plan                                                                             |
+---------------+----------------------------------------------------------------------------------+
| physical_plan | MaterializedCteExec: name=r                                                      |
|               |   RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1           |
|               |     RecursiveQueryExec: name=r, is_distinct=false                                |
|               |       ProjectionExec: expr=[CAST(1 AS Int64;N) as n]                             |
|               |         PlaceholderRowExec                                                       |
|               |       CoalescePartitionsExec                                                     |
|               |         ProjectionExec: expr=[n@0 + 1 as n]                                      |
|               |           FilterExec: n@0 < 3                                                    |
|               |             RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1 |
|               |               WorkTableExec: name=r                                              |
|               |   ProjectionExec: expr=[count(Int64(1))@0 as count(*)]                           |
|               |     AggregateExec: mode=Final, gby=[], aggr=[count(Int64(1))]                    |
|               |       CoalescePartitionsExec                                                     |
|               |         AggregateExec: mode=Partial, gby=[], aggr=[count(Int64(1))]              |
|               |           CrossJoinExec                                                          |
|               |             CoalescePartitionsExec                                               |
|               |               ProjectionExec: expr=[]                                            |
|               |                 MaterializedCteScanExec: name=r                                  |
|               |             ProjectionExec: expr=[]                                              |
|               |               MaterializedCteScanExec: name=r                                    |
|               |                                                                                  |
+---------------+----------------------------------------------------------------------------------+
