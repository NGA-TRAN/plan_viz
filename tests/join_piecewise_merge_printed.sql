SortPreservingMergeExec: [t1_id@0 ASC NULLS LAST]
  SortExec: expr=[t1_id@0 ASC NULLS LAST], preserve_partitioning=[true]
    PiecewiseMergeJoin: operator=Gt, join_type=Inner, on=(t1_id > t2_id)
      SortExec: expr=[t1_id@0 ASC], preserve_partitioning=[false]
        FilterExec: t1_id@0 > 10
          DataSourceExec: partitions=1, partition_sizes=[1]
      RepartitionExec: partitioning=RoundRobinBatch(4), input_partitions=1
        FilterExec: t2_int@1 > 1, projection=[t2_id@0]
          DataSourceExec: partitions=1, partition_sizes=[1]
