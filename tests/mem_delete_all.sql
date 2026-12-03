-- Source: Apache DataFusion 56.0.0 datafusion/sqllogictest/test_files/delete.slt:10-26
create table t1(a int, b varchar, c double, d int);
set datafusion.optimizer.max_passes = 0;
explain delete from t1;
+---------------+-----------------+
| plan_type     | plan            |
+---------------+-----------------+
| physical_plan | CooperativeExec |
|               |   MemDeleteExec |
+---------------+-----------------+
