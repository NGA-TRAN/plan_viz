-- Source: Apache DataFusion 56.0.0 datafusion/sqllogictest/test_files/delete.slt:10-39
create table t1(a int, b varchar, c double, d int);
set datafusion.optimizer.max_passes = 0;
explain delete from t1 where a = 1 and b = 2 and c > 3 and d != 4;
+---------------+--------------------------------------------------------------------------------------------------------------------------------+
| plan_type     | plan                                                                                                                           |
+---------------+--------------------------------------------------------------------------------------------------------------------------------+
| physical_plan | CooperativeExec                                                                                                                |
|               |   MemDeleteExec: predicate=[CAST(a@0 AS Int64) = 1, CAST(b@1 AS Int64) = 2, c@2 > CAST(3 AS Float64), CAST(d@3 AS Int64) != 4] |
+---------------+--------------------------------------------------------------------------------------------------------------------------------+
