-- Source: Apache DataFusion 56.0.0 datafusion/sqllogictest/test_files/update.slt:10-25
create table t1(a int, b varchar, c double, d int);
set datafusion.optimizer.max_passes = 0;
explain update t1 set a=1, b=2, c=3.0, d=NULL;
+---------------+----------------------------------------------------------------------------------------------+
| plan_type     | plan                                                                                         |
+---------------+----------------------------------------------------------------------------------------------+
| physical_plan | CooperativeExec                                                                              |
|               |   MemUpdateExec: set=[a=CAST(1 AS Int32), b=CAST(2 AS Utf8View), c=3, d=CAST(NULL AS Int32)] |
+---------------+----------------------------------------------------------------------------------------------+
