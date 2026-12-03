-- Source: Apache DataFusion 55.3.0 datafusion/sqllogictest/test_files/delete.slt:23-39
create table t1(a int, b varchar, c double, d int);
set datafusion.optimizer.max_passes = 0;
explain delete from t1;
+---------------+----------------------------------+
| plan_type     | plan                             |
+---------------+----------------------------------+
| physical_plan | CooperativeExec                  |
|               |   DmlResultExec: rows_affected=0 |
+---------------+----------------------------------+
