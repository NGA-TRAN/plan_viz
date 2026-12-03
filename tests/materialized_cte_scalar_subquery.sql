-- Source: datafusion-cli 56.0.0 (7e7ae72), target_partitions=4, p = generate_series(1, 1000); scalar-subquery scan shape as in cte_materialized.slt:1300-1329 at Apache DataFusion main (5184bdd)
EXPLAIN WITH c AS MATERIALIZED (SELECT g, count(*) AS n FROM p GROUP BY g) SELECT (SELECT count(*) FROM (SELECT g FROM c GROUP BY g)), max(n) FROM c
;
+---------------+-------------------------------------------------------------------------------------------+
| plan_type     | plan                                                                                      |
+---------------+-------------------------------------------------------------------------------------------+
| physical_plan | ScalarSubqueryExec: subqueries=1                                                          |
|               |   MaterializedCteExec: name=c                                                             |
|               |     ProjectionExec: expr=[g@0 as g, count(Int64(1))@1 as n]                               |
|               |       AggregateExec: mode=FinalPartitioned, gby=[g@0 as g], aggr=[count(Int64(1))]        |
|               |         RepartitionExec: partitioning=Hash([g@0], 4), input_partitions=4                  |
|               |           AggregateExec: mode=Partial, gby=[g@0 as g], aggr=[count(Int64(1))]             |
|               |             DataSourceExec: partitions=4, partition_sizes=[1, 0, 0, 0]                    |
|               |     ProjectionExec: expr=[scalar_subquery(<pending>) as count(*), max(c.n)@0 as max(c.n)] |
|               |       AggregateExec: mode=Final, gby=[], aggr=[max(c.n)]                                  |
|               |         CoalescePartitionsExec                                                            |
|               |           AggregateExec: mode=Partial, gby=[], aggr=[max(c.n)]                            |
|               |             ProjectionExec: expr=[n@1 as n]                                               |
|               |               MaterializedCteScanExec: name=c                                             |
|               |   ProjectionExec: expr=[count(Int64(1))@0 as count(*)]                                    |
|               |     AggregateExec: mode=Final, gby=[], aggr=[count(Int64(1))]                             |
|               |       CoalescePartitionsExec                                                              |
|               |         AggregateExec: mode=Partial, gby=[], aggr=[count(Int64(1))]                       |
|               |           ProjectionExec: expr=[]                                                         |
|               |             AggregateExec: mode=FinalPartitioned, gby=[g@0 as g], aggr=[]                 |
|               |               RepartitionExec: partitioning=Hash([g@0], 4), input_partitions=4            |
|               |                 AggregateExec: mode=Partial, gby=[g@0 as g], aggr=[]                      |
|               |                   ProjectionExec: expr=[g@0 as g]                                         |
|               |                     MaterializedCteScanExec: name=c                                       |
|               |                                                                                           |
+---------------+-------------------------------------------------------------------------------------------+
