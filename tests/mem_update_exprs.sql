-- Source: Apache DataFusion 56.0.0 datafusion/sqllogictest/test_files/update.slt:10-36
create table t1(a int, b varchar, c double, d int);
set datafusion.optimizer.max_passes = 0;
explain update t1 set a=c+1, b=a, c=c+1.0, d=b;
+---------------+----------------------------------------------------------------------------------------------------------------------------+
| plan_type     | plan                                                                                                                       |
+---------------+----------------------------------------------------------------------------------------------------------------------------+
| physical_plan | CooperativeExec                                                                                                            |
|               |   MemUpdateExec: set=[a=CAST(c@2 + CAST(1 AS Float64) AS Int32), b=CAST(a@0 AS Utf8View), c=c@2 + 1, d=CAST(b@1 AS Int32)] |
+---------------+----------------------------------------------------------------------------------------------------------------------------+
